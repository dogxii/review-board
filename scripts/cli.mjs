#!/usr/bin/env node
/**
 * Review Board CLI — fast, zero-dependency helper for agents & humans.
 *
 * Commands:
 *   init   <slug> [--title ...] [--subtitle ...] [--mode ...] [--root ...]
 *   serve  [--root ...] [--port 4789] [--open] [--daemon]
 *   list   [--root ...] [--json]
 *   status [slug] [--root ...] [--json]
 *   reply  <slug> <threadKey> <message> [--resolve] [--root ...]
 *   mark   <slug> <sectionId> <ready|reviewed|revised|approved> [--root ...]
 *   export <slug> [--snapshot] [--root ...]
 *   stop   [--root ...]
 */

import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import {
	DEFAULT_ROOT_NAME,
	ensureSessionFiles,
	generateDecisionsMarkdown,
	generateSnapshotHtml,
	isValidSlug,
	listSessions,
	loadSessionFull,
	readJsonSafe,
	resolveSessionDir,
	writeJsonAtomic,
} from "./store.mjs";
import { startServer } from "./server.mjs";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ASSETS_DIR = path.resolve(__dirname, "../assets");

const BOOLEAN_FLAGS = new Set(["open", "daemon", "json", "resolve", "snapshot", "help"]);

function parseArgs(argv) {
	const pos = [];
	const flags = {};
	for (let i = 0; i < argv.length; i++) {
		const a = argv[i];
		if (a.startsWith("--")) {
			const eq = a.indexOf("=");
			if (eq > 0) {
				flags[a.slice(2, eq)] = a.slice(eq + 1);
			} else {
				const k = a.slice(2);
				const next = argv[i + 1];
				if (!BOOLEAN_FLAGS.has(k) && next !== undefined && !next.startsWith("--")) {
					flags[k] = next;
					i++;
				} else {
					flags[k] = true;
				}
			}
		} else {
			pos.push(a);
		}
	}
	return { pos, flags };
}

function getRoot(flags) {
	return path.resolve(flags.root || process.env.REVIEW_BOARD_ROOT || path.join(process.cwd(), DEFAULT_ROOT_NAME));
}

async function checkExistingServer(rootDir) {
	const metaPath = path.join(rootDir, ".server.json");
	const meta = readJsonSafe(metaPath, null);
	if (!meta?.url) return null;
	try {
		const ctrl = new AbortController();
		const timer = setTimeout(() => ctrl.abort(), 800);
		const res = await fetch(`${meta.url}/api/health`, { signal: ctrl.signal });
		clearTimeout(timer);
		if (res.ok) {
			const info = await res.json();
			if (info?.ok && path.resolve(info.root || "") === path.resolve(rootDir)) {
				return { ...meta, ...info };
			}
		}
	} catch {
		// Stale metadata
	}
	return null;
}

function openBrowser(url) {
	const platform = process.platform;
	const cmd = platform === "darwin" ? "open" : platform === "win32" ? "cmd" : "xdg-open";
	const args = platform === "win32" ? ["/c", "start", "", url] : [url];
	try {
		const child = spawn(cmd, args, { stdio: "ignore", detached: true });
		child.unref();
	} catch {
		// Ignore open failure in headless environments
	}
}

function printHelp() {
	console.log(`Review Board CLI

Usage:
  node scripts/cli.mjs init   <slug> [--title "..."] [--subtitle "..."] [--mode architecture|pr|design|spec]
  node scripts/cli.mjs serve  [--root .review-board] [--port 4789] [--open] [--daemon]
  node scripts/cli.mjs list   [--root .review-board] [--json]
  node scripts/cli.mjs status [slug] [--root .review-board] [--json]
  node scripts/cli.mjs reply  <slug> <threadKey> <message> [--resolve]
  node scripts/cli.mjs mark   <slug> <sectionId> <ready|reviewed|revised|approved>
  node scripts/cli.mjs export <slug> [--snapshot]
  node scripts/cli.mjs stop   [--root .review-board]
`);
}

async function main() {
	const { pos, flags } = parseArgs(process.argv.slice(2));
	const cmd = pos[0];
	if (!cmd || cmd === "help" || flags.help) {
		printHelp();
		return;
	}

	const rootDir = getRoot(flags);

	if (cmd === "init") {
		const slug = pos[1];
		if (!slug || !isValidSlug(slug)) {
			console.error("Error: provide a valid session slug (letters, numbers, -, _). Example: 2026-12-auth-refactor");
			process.exit(1);
		}
		const sessionDir = resolveSessionDir(rootDir, slug);
		ensureSessionFiles(sessionDir, {
			title: typeof flags.title === "string" ? flags.title : undefined,
			subtitle: typeof flags.subtitle === "string" ? flags.subtitle : undefined,
			mode: typeof flags.mode === "string" ? flags.mode : "architecture",
		});
		const out = { ok: true, id: slug, dir: sessionDir, sectionsDir: path.join(sessionDir, "sections") };
		console.log(flags.json ? JSON.stringify(out, null, 2) : `Initialized session "${slug}" at ${sessionDir}`);
		return;
	}

	if (cmd === "list") {
		const sessions = listSessions(rootDir);
		if (flags.json) {
			console.log(JSON.stringify({ root: rootDir, sessions }, null, 2));
			return;
		}
		if (sessions.length === 0) {
			console.log(`No review sessions found in ${rootDir}`);
			return;
		}
		for (const s of sessions) {
			const m = s.summary;
			console.log(
				`${s.id}  —  ${s.title}  (${m.decidedProposals}/${m.totalProposals} decided, ${m.needsReplyThreads} awaiting reply)`,
			);
		}
		return;
	}

	if (cmd === "status") {
		let slug = pos[1];
		if (!slug) {
			const sessions = listSessions(rootDir);
			if (sessions.length === 0) {
				console.error(`No sessions found in ${rootDir}`);
				process.exit(1);
			}
			slug = sessions[0].id;
		}
		const full = loadSessionFull(rootDir, slug);
		const threads = Object.entries(full.comments?.threads || {});
		const awaitingReply = [];
		for (const [key, t] of threads) {
			if (!t?.messages?.length || t.status === "resolved") continue;
			const last = t.messages[t.messages.length - 1];
			if (last?.author === "human") {
				awaitingReply.push({
					threadKey: key,
					sectionId: t.sectionId,
					anchorId: t.anchorId,
					anchorLabel: t.anchorLabel,
					lastMessage: last.body,
					createdAt: last.createdAt,
				});
			}
		}

		const votes = full.votes?.votes || {};
		const proposals = [];
		for (const sec of full.sections) {
			for (const p of sec.parsed.proposals) {
				proposals.push({
					sectionId: sec.id,
					id: p.id,
					title: p.title,
					recommended: p.recommended,
					selected: votes[p.id]?.selected || [],
				});
			}
		}

		const report = {
			id: full.id,
			title: full.board.title,
			summary: full.summary,
			sections: full.sections.map((s) => ({
				id: s.id,
				title: s.title,
				status: s.status,
				proposals: `${s.decidedCount}/${s.proposalsCount}`,
				needsReply: s.needsReply,
			})),
			awaitingReply,
			proposals,
		};

		if (flags.json) {
			console.log(JSON.stringify(report, null, 2));
			return;
		}

		console.log(`# ${report.title} (${report.id})`);
		console.log(
			`Progress: ${report.summary.decidedProposals}/${report.summary.totalProposals} proposals decided · ${report.summary.needsReplyThreads} threads awaiting agent reply\n`,
		);
		console.log("Sections:");
		for (const s of report.sections) {
			console.log(`  [${s.status.padEnd(8)}] ${s.id} — ${s.title} (votes ${s.proposals}, needs reply ${s.needsReply})`);
		}
		if (proposals.length) {
			console.log("\nProposals:");
			for (const p of proposals) {
				const pick = p.selected.length ? p.selected.join(", ") : "(undecided)";
				console.log(`  ${p.id}: ${pick}  — ${p.title}`);
			}
		}
		if (awaitingReply.length) {
			console.log("\nThreads awaiting agent reply:");
			for (const t of awaitingReply) {
				console.log(`  - ${t.threadKey} (${t.anchorLabel}): "${t.lastMessage}"`);
			}
		}
		return;
	}

	if (cmd === "reply") {
		const [_, slug, threadKey, ...msgParts] = pos;
		const body = msgParts.join(" ").trim();
		if (!slug || !threadKey || !body) {
			console.error("Usage: reply <slug> <threadKey> <message> [--resolve]");
			process.exit(1);
		}
		const sessionDir = resolveSessionDir(rootDir, slug);
		const commentsPath = path.join(sessionDir, "comments.json");
		const data = readJsonSafe(commentsPath, { version: 1, threads: {} });
		const thread = data.threads?.[threadKey];
		if (!thread) {
			console.error(`Thread not found: ${threadKey}`);
			process.exit(1);
		}
		const message = {
			id: `m_${Date.now()}_${crypto.randomBytes(3).toString("hex")}`,
			author: "agent",
			body,
			createdAt: new Date().toISOString(),
		};
		thread.messages.push(message);
		if (flags.resolve) thread.status = "resolved";
		writeJsonAtomic(commentsPath, data);
		console.log(flags.json ? JSON.stringify({ ok: true, threadKey, message }) : `Replied to ${threadKey}${flags.resolve ? " (resolved)" : ""}`);
		return;
	}

	if (cmd === "mark") {
		const [_, slug, sectionId, status] = pos;
		const allowed = ["draft", "ready", "reviewed", "revised", "approved"];
		if (!slug || !sectionId || !allowed.includes(status)) {
			console.error(`Usage: mark <slug> <sectionId> <${allowed.join("|")}>`);
			process.exit(1);
		}
		const sessionDir = resolveSessionDir(rootDir, slug);
		ensureSessionFiles(sessionDir);
		const statePath = path.join(sessionDir, "state.json");
		const data = readJsonSafe(statePath, { version: 1, sections: {} });
		data.sections ??= {};
		const prev = data.sections[sectionId] || { revision: 1 };
		const nextRev = status === "revised" ? (prev.revision || 1) + 1 : prev.revision || 1;
		data.sections[sectionId] = {
			...prev,
			status,
			revision: nextRev,
			updatedAt: new Date().toISOString(),
		};
		writeJsonAtomic(statePath, data);
		console.log(`Marked ${slug}/${sectionId} as ${status} (rev ${nextRev})`);
		return;
	}

	if (cmd === "export") {
		const slug = pos[1];
		if (!slug) {
			console.error("Usage: export <slug> [--snapshot]");
			process.exit(1);
		}
		const full = loadSessionFull(rootDir, slug);
		const decisionsMd = generateDecisionsMarkdown(full);
		const decisionsPath = path.join(full.dir, "decisions.md");
		fs.writeFileSync(decisionsPath, decisionsMd, "utf8");
		const result = { ok: true, decisionsPath };

		if (flags.snapshot) {
			const cssText = fs.readFileSync(path.join(ASSETS_DIR, "style.css"), "utf8");
			const html = generateSnapshotHtml(full, cssText);
			const snapPath = path.join(full.dir, `${slug}-snapshot.html`);
			fs.writeFileSync(snapPath, html, "utf8");
			result.snapshotPath = snapPath;
		}
		console.log(flags.json ? JSON.stringify(result, null, 2) : `Exported ${decisionsPath}${result.snapshotPath ? `\nExported ${result.snapshotPath}` : ""}`);
		return;
	}

	if (cmd === "stop") {
		const metaPath = path.join(rootDir, ".server.json");
		const meta = readJsonSafe(metaPath, null);
		if (!meta?.pid) {
			console.log("No running Review Board server found for this root.");
			return;
		}
		try {
			process.kill(meta.pid, "SIGTERM");
			console.log(`Stopped Review Board server (pid ${meta.pid}).`);
		} catch {
			console.log(`Server pid ${meta.pid} was not running; cleaning up stale metadata.`);
		}
		try {
			fs.unlinkSync(metaPath);
		} catch {}
		return;
	}

	if (cmd === "serve") {
		const existing = await checkExistingServer(rootDir);
		const targetSlug = typeof flags.session === "string" ? flags.session : pos[1];
		if (existing) {
			const url = targetSlug ? `${existing.url}/${encodeURIComponent(targetSlug)}` : existing.url;
			console.log(`Review Board already running at ${url} (pid ${existing.pid})`);
			if (flags.open) openBrowser(url);
			return;
		}

		if (flags.daemon) {
			const serverScript = path.join(__dirname, "server.mjs");
			const args = [serverScript, "--root", rootDir];
			if (flags.port) args.push("--port", String(flags.port));
			const child = spawn(process.execPath, args, {
				detached: true,
				stdio: "ignore",
			});
			child.unref();

			// Wait briefly for .server.json to appear and pass health check
			for (let i = 0; i < 30; i++) {
				await new Promise((r) => setTimeout(r, 80));
				const up = await checkExistingServer(rootDir);
				if (up) {
					const url = targetSlug ? `${up.url}/${encodeURIComponent(targetSlug)}` : up.url;
					console.log(`Review Board started at ${url} (pid ${up.pid}, root: ${rootDir})`);
					if (flags.open) openBrowser(url);
					return;
				}
			}
			console.error("Timed out waiting for background Review Board server.");
			process.exit(1);
		}

		const inst = await startServer({ root: rootDir, port: flags.port ? Number(flags.port) : undefined });
		const url = targetSlug ? `${inst.url}/${encodeURIComponent(targetSlug)}` : inst.url;
		console.log(`Review Board listening at ${url} (root: ${inst.rootDir})`);
		if (flags.open) openBrowser(url);
		const shutdown = () => inst.close().then(() => process.exit(0));
		process.on("SIGINT", shutdown);
		process.on("SIGTERM", shutdown);
		return;
	}

	console.error(`Unknown command: ${cmd}`);
	printHelp();
	process.exit(1);
}

main().catch((err) => {
	console.error(err?.message || err);
	process.exit(1);
});
