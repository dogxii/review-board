import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { parseSectionMarkdown, escapeHtml, renderInline } from "../assets/parser.mjs";

export const DEFAULT_ROOT_NAME = ".review-board";

export function isValidSlug(slug) {
	return typeof slug === "string" && /^[a-zA-Z0-9][a-zA-Z0-9._-]{0,79}$/.test(slug) && !slug.includes("..");
}

export function resolveSessionDir(rootDir, slug) {
	if (!isValidSlug(slug)) {
		throw new Error(`Invalid session id: ${slug}`);
	}
	const resolvedRoot = path.resolve(rootDir);
	const resolvedSession = path.resolve(resolvedRoot, slug);
	if (!resolvedSession.startsWith(resolvedRoot + path.sep)) {
		throw new Error(`Path traversal rejected: ${slug}`);
	}
	return resolvedSession;
}

export function readJsonSafe(filePath, fallback) {
	try {
		if (!fs.existsSync(filePath)) return structuredClone(fallback);
		const raw = fs.readFileSync(filePath, "utf8");
		if (!raw.trim()) return structuredClone(fallback);
		return JSON.parse(raw);
	} catch {
		return structuredClone(fallback);
	}
}

export function writeJsonAtomic(filePath, data) {
	const dir = path.dirname(filePath);
	fs.mkdirSync(dir, { recursive: true });
	const tmp = `${filePath}.${process.pid}.${crypto.randomBytes(4).toString("hex")}.tmp`;
	fs.writeFileSync(tmp, `${JSON.stringify(data, null, 2)}\n`, "utf8");
	fs.renameSync(tmp, filePath);
}

export function ensureSessionFiles(sessionDir, meta = {}) {
	fs.mkdirSync(path.join(sessionDir, "sections"), { recursive: true });
	const slug = path.basename(sessionDir);

	const boardPath = path.join(sessionDir, "board.json");
	if (!fs.existsSync(boardPath)) {
		writeJsonAtomic(boardPath, {
			version: 1,
			id: slug,
			title: meta.title || slug.replace(/[-_]+/g, " "),
			subtitle: meta.subtitle || "",
			mode: meta.mode || "architecture",
			createdAt: new Date().toISOString(),
			sections: [],
		});
	}

	const commentsPath = path.join(sessionDir, "comments.json");
	if (!fs.existsSync(commentsPath)) {
		writeJsonAtomic(commentsPath, { version: 1, threads: {} });
	}

	const votesPath = path.join(sessionDir, "votes.json");
	if (!fs.existsSync(votesPath)) {
		writeJsonAtomic(votesPath, { version: 1, votes: {} });
	}

	const statePath = path.join(sessionDir, "state.json");
	if (!fs.existsSync(statePath)) {
		writeJsonAtomic(statePath, { version: 1, sections: {} });
	}
}

export function pickLocalized(val, lang, fallbackLang = "en") {
	if (typeof val === "string") return val;
	if (val && typeof val === "object" && !Array.isArray(val)) {
		if (lang && typeof val[lang] === "string") return val[lang];
		if (fallbackLang && typeof val[fallbackLang] === "string") return val[fallbackLang];
		for (const v of Object.values(val)) {
			if (typeof v === "string") return v;
		}
	}
	return "";
}

function detectCjkLang(text = "") {
	const cjk = (String(text).match(/[\u4e00-\u9fff]/g) || []).length;
	return cjk >= 4 ? "zh" : "en";
}

function resolveLocalizedFile(sessionDir, entry, lang, defaultLang) {
	const resolvedSession = path.resolve(sessionDir);
	const safeAbs = (rel) => {
		const abs = path.resolve(sessionDir, rel);
		return abs.startsWith(resolvedSession + path.sep) ? abs : null;
	};

	if (entry.file && typeof entry.file === "object") {
		const candidates = [lang, defaultLang, ...Object.keys(entry.file)].filter(Boolean);
		for (const k of candidates) {
			const rel = entry.file[k];
			if (typeof rel !== "string") continue;
			const abs = safeAbs(rel);
			if (abs && fs.existsSync(abs)) return { rel, abs, exists: true };
		}
		const fallbackRel = pickLocalized(entry.file, lang, defaultLang) || `sections/${entry.id}.md`;
		return { rel: fallbackRel, abs: safeAbs(fallbackRel), exists: false };
	}

	const baseRel = typeof entry.file === "string" && entry.file ? entry.file : `sections/${entry.id}.md`;
	if (lang) {
		const ext = path.extname(baseRel);
		const stem = baseRel.slice(0, -ext.length);
		const localizedRel = `${stem}.${lang}${ext}`;
		const localizedAbs = safeAbs(localizedRel);
		if (localizedAbs && fs.existsSync(localizedAbs)) {
			return { rel: localizedRel, abs: localizedAbs, exists: true };
		}
	}
	const baseAbs = safeAbs(baseRel);
	return { rel: baseRel, abs: baseAbs, exists: Boolean(baseAbs && fs.existsSync(baseAbs)) };
}

/**
 * Discover sections from board.json + sections/*.md (auto-merging any new .md files).
 */
export function loadSessionSections(sessionDir, board, lang = null) {
	const sectionsDir = path.join(sessionDir, "sections");
	const manifestList = Array.isArray(board.sections) ? board.sections : [];
	const defaultLang = board.defaultLang || board.lang || "en";
	const byId = new Map();
	const ordered = [];
	const claimedRelFiles = new Set();

	for (const entry of manifestList) {
		if (!entry || !entry.id) continue;
		const resolved = resolveLocalizedFile(sessionDir, entry, lang, defaultLang);
		if (!resolved.abs) continue;
		const ready = entry.ready === false ? false : resolved.exists;
		const item = {
			id: entry.id,
			title: pickLocalized(entry.title, lang, defaultLang),
			file: resolved.rel,
			absPath: resolved.abs,
			exists: resolved.exists,
			ready,
		};
		byId.set(entry.id, item);
		ordered.push(item);
		claimedRelFiles.add(resolved.rel);
		if (entry.file && typeof entry.file === "object") {
			for (const rel of Object.values(entry.file)) {
				if (typeof rel === "string") claimedRelFiles.add(rel);
			}
		}
	}

	if (fs.existsSync(sectionsDir)) {
		const files = fs
			.readdirSync(sectionsDir)
			.filter((f) => f.endsWith(".md") || f.endsWith(".html"))
			.sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));

		for (const fname of files) {
			const rel = `sections/${fname}`;
			if (claimedRelFiles.has(rel)) continue;
			// Strip optional .zh / .en locale suffix when deduplicating against base id
			const baseId = fname.replace(/(\.(zh|en))?\.(md|html)$/i, "");
			if (byId.has(baseId)) continue;
			const resolved = resolveLocalizedFile(sessionDir, { id: baseId, file: rel }, lang, defaultLang);
			const item = {
				id: baseId,
				title: "",
				file: resolved.rel,
				absPath: resolved.abs,
				exists: resolved.exists,
				ready: resolved.exists,
			};
			byId.set(baseId, item);
			ordered.push(item);
		}
	}

	return ordered.map((sec) => {
		if (!sec.exists || !sec.ready) {
			return {
				id: sec.id,
				title: sec.title || sec.id.replace(/^\d+[-_]/, "").replace(/[-_]+/g, " "),
				file: sec.file,
				ready: false,
				updatedAt: null,
				raw: "",
				parsed: { title: sec.title || "", headings: [], proposals: [], blocks: [] },
			};
		}
		const raw = fs.readFileSync(sec.absPath, "utf8");
		const stat = fs.statSync(sec.absPath);
		const parsed = parseSectionMarkdown(raw);
		const title = sec.title || parsed.title || sec.id.replace(/^\d+[-_]/, "").replace(/[-_]+/g, " ");
		return {
			id: sec.id,
			title,
			file: sec.file,
			ready: true,
			updatedAt: stat.mtime.toISOString(),
			raw,
			parsed,
		};
	});
}

export function loadSessionFull(rootDir, slug, requestedLang = null) {
	const sessionDir = resolveSessionDir(rootDir, slug);
	if (!fs.existsSync(sessionDir)) {
		throw new Error(`Session not found: ${slug}`);
	}
	const rawBoard = readJsonSafe(path.join(sessionDir, "board.json"), {
		version: 1,
		id: slug,
		title: slug,
		subtitle: "",
		mode: "architecture",
		sections: [],
	});
	const locales = Array.isArray(rawBoard.locales) && rawBoard.locales.length ? rawBoard.locales : null;
	const defaultLang = rawBoard.defaultLang || rawBoard.lang || (locales ? locales[0] : null);
	const effectiveLang =
		locales && requestedLang && locales.includes(requestedLang) ? requestedLang : defaultLang || requestedLang || null;

	const rawComments = readJsonSafe(path.join(sessionDir, "comments.json"), { version: 1, threads: {} });
	const votes = readJsonSafe(path.join(sessionDir, "votes.json"), { version: 1, votes: {} });
	const state = readJsonSafe(path.join(sessionDir, "state.json"), { version: 1, sections: {} });
	const sections = loadSessionSections(sessionDir, rawBoard, effectiveLang);

	const resolvedTitle = pickLocalized(rawBoard.title, effectiveLang, defaultLang || "en") || slug;
	const resolvedSubtitle = pickLocalized(rawBoard.subtitle, effectiveLang, defaultLang || "en");
	const firstReadyText = sections.find((s) => s.ready)?.raw || "";
	const contentLang =
		locales && effectiveLang
			? effectiveLang
			: rawBoard.lang || detectCjkLang(`${resolvedTitle} ${resolvedSubtitle} ${firstReadyText.slice(0, 600)}`);

	const board = {
		...rawBoard,
		id: slug,
		title: resolvedTitle,
		subtitle: resolvedSubtitle,
		lang: contentLang,
		locales: locales || [contentLang],
	};

	// Resolve optional localized demo comments while preserving plain string comments untouched
	const resolvedThreads = {};
	for (const [k, th] of Object.entries(rawComments.threads || {})) {
		if (!th) continue;
		resolvedThreads[k] = {
			...th,
			anchorLabel: pickLocalized(th.anchorLabel, contentLang, defaultLang || "en") || th.anchorId,
			messages: (th.messages || []).map((m) => ({
				...m,
				body: pickLocalized(m.body, contentLang, defaultLang || "en"),
			})),
		};
	}
	const comments = { ...rawComments, threads: resolvedThreads };

	const threads = comments.threads || {};
	const voteMap = votes.votes || {};
	const sectionStates = state.sections || {};

	// Compute summary metrics across sections
	let totalProposals = 0;
	let decidedProposals = 0;
	let openThreads = 0;
	let needsReplyThreads = 0;

	for (const sec of sections) {
		for (const prop of sec.parsed.proposals) {
			totalProposals++;
			const v = voteMap[prop.id];
			if (v && Array.isArray(v.selected) && v.selected.length > 0) {
				decidedProposals++;
			}
		}
	}

	for (const thread of Object.values(threads)) {
		if (!thread || !Array.isArray(thread.messages) || thread.messages.length === 0) continue;
		if (thread.status !== "resolved") {
			openThreads++;
			const last = thread.messages[thread.messages.length - 1];
			if (last?.author === "human") needsReplyThreads++;
		}
	}

	return {
		id: slug,
		dir: sessionDir,
		board: { ...board, id: slug },
		sections: sections.map((s) => {
			const st = sectionStates[s.id] || {};
			const secThreads = Object.values(threads).filter((t) => t.sectionId === s.id);
			const secOpen = secThreads.filter((t) => t.status !== "resolved" && t.messages?.length > 0).length;
			const secNeedsReply = secThreads.filter(
				(t) => t.status !== "resolved" && t.messages?.length > 0 && t.messages[t.messages.length - 1]?.author === "human",
			).length;
			const secDecided = s.parsed.proposals.filter((p) => (voteMap[p.id]?.selected || []).length > 0).length;
			return {
				id: s.id,
				title: s.title,
				file: s.file,
				ready: s.ready,
				updatedAt: s.updatedAt,
				status: s.ready ? st.status || "ready" : "planned",
				revision: st.revision || 1,
				proposalsCount: s.parsed.proposals.length,
				decidedCount: secDecided,
				openThreads: secOpen,
				needsReply: secNeedsReply,
				markdown: s.raw,
				parsed: s.parsed,
			};
		}),
		comments,
		votes,
		state,
		summary: {
			sectionsCount: sections.length,
			totalProposals,
			decidedProposals,
			openThreads,
			needsReplyThreads,
		},
	};
}

export function listSessions(rootDir, requestedLang = null) {
	const resolvedRoot = path.resolve(rootDir);
	if (!fs.existsSync(resolvedRoot)) return [];
	const entries = fs.readdirSync(resolvedRoot, { withFileTypes: true });
	const sessions = [];
	for (const entry of entries) {
		if (!entry.isDirectory() || entry.name.startsWith(".")) continue;
		if (!isValidSlug(entry.name)) continue;
		const sessionDir = path.join(resolvedRoot, entry.name);
		const hasBoard = fs.existsSync(path.join(sessionDir, "board.json"));
		const hasSections = fs.existsSync(path.join(sessionDir, "sections"));
		if (!hasBoard && !hasSections) continue;
		try {
			const full = loadSessionFull(resolvedRoot, entry.name, requestedLang);
			sessions.push({
				id: full.id,
				title: full.board.title || full.id,
				subtitle: full.board.subtitle || "",
				mode: full.board.mode || "architecture",
				lang: full.board.lang,
				locales: full.board.locales,
				createdAt: full.board.createdAt || null,
				summary: full.summary,
			});
		} catch {
			// Skip malformed folder
		}
	}
	sessions.sort((a, b) => (b.createdAt || "").localeCompare(a.createdAt || "") || a.id.localeCompare(b.id));
	return sessions;
}

/**
 * Generate clean ADR-style decisions.md from a session.
 */
export function generateDecisionsMarkdown(session) {
	const lines = [];
	const now = new Date().toISOString().slice(0, 10);
	lines.push(`# Decisions — ${session.board.title || session.id}`);
	lines.push("");
	if (session.board.subtitle) {
		lines.push(`> ${session.board.subtitle}`);
		lines.push("");
	}
	lines.push(
		`- **Session**: \`${session.id}\``,
		`- **Exported**: ${now}`,
		`- **Progress**: ${session.summary.decidedProposals}/${session.summary.totalProposals} proposals decided · ${session.summary.openThreads} open comment threads`,
		"",
	);

	const voteMap = session.votes?.votes || {};
	const threads = session.comments?.threads || {};

	for (const sec of session.sections) {
		lines.push(`## ${sec.title}`);
		lines.push("");

		if (sec.parsed.proposals.length === 0) {
			lines.push("_No formal proposals in this section._");
			lines.push("");
		}

		for (const prop of sec.parsed.proposals) {
			const vote = voteMap[prop.id];
			const selectedKeys = Array.isArray(vote?.selected) ? vote.selected : [];
			const selectedOpts = prop.options.filter((o) => selectedKeys.includes(o.key));
			const statusLabel = selectedOpts.length > 0 ? selectedOpts.map((o) => `${o.key}: ${o.title}`).join("; ") : "Undecided";

			lines.push(`### ${prop.title || prop.id} (\`${prop.id}\`)`);
			lines.push("");
			lines.push(`- **Decision**: **${statusLabel}**`);
			if (prop.recommended?.length) {
				lines.push(`- **Agent Recommendation**: ${prop.recommended.join(", ")}`);
			}
			if (prop.current) lines.push(`- **Current State**: ${prop.current}`);
			if (prop.problem) lines.push(`- **Problem**: ${prop.problem}`);

			const rejected = prop.options.filter((o) => !selectedKeys.includes(o.key));
			if (selectedOpts.length > 0 && rejected.length > 0) {
				lines.push(`- **Alternatives Not Chosen**: ${rejected.map((o) => `${o.key} (${o.title})`).join(", ")}`);
			}

			const thread = threads[`${sec.id}::${prop.id}`];
			if (thread && thread.messages?.length) {
				lines.push("");
				lines.push("**Discussion notes:**");
				for (const msg of thread.messages) {
					const who = msg.author === "agent" ? "Agent" : "Reviewer";
					lines.push(`- **${who}**: ${msg.body.replace(/\n+/g, " ")}`);
				}
			}
			lines.push("");
		}

		// Non-proposal comment threads in this section
		const otherThreads = Object.values(threads).filter(
			(t) => t.sectionId === sec.id && t.messages?.length > 0 && !sec.parsed.proposals.some((p) => p.id === t.anchorId),
		);
		if (otherThreads.length > 0) {
			lines.push("### Section Notes");
			lines.push("");
			for (const t of otherThreads) {
				const tag = t.status === "resolved" ? "resolved" : "open";
				lines.push(`- **${t.anchorLabel || t.anchorId}** _(${tag})_`);
				for (const msg of t.messages) {
					const who = msg.author === "agent" ? "Agent" : "Reviewer";
					lines.push(`  - **${who}**: ${msg.body.replace(/\n+/g, " ")}`);
				}
			}
			lines.push("");
		}
	}

	return `${lines.join("\n").trim()}\n`;
}

/**
 * Generate a 100% self-contained, offline HTML snapshot of a session (safe to share).
 */
export function generateSnapshotHtml(session, styleCssText = "") {
	const voteMap = session.votes?.votes || {};
	const threads = session.comments?.threads || {};

	const isZh = session.board?.lang === "zh";
	const renderThread = (secId, anchorId) => {
		const t = threads[`${secId}::${anchorId}`];
		if (!t || !t.messages?.length) return "";
		const items = t.messages
			.map(
				(m) =>
					`<div class="rb-msg rb-msg-${escapeHtml(m.author)}"><span class="rb-msg-who">${m.author === "agent" ? "Agent" : isZh ? "评审人" : "Reviewer"}</span>${renderInline(m.body).replace(/\n/g, "<br>")}</div>`,
			)
			.join("");
		return `<div class="rb-thread"><div class="rb-msgs">${items}</div></div>`;
	};

	const renderBlock = (secId, block) => {
		switch (block.type) {
			case "title":
				return `<h1 class="rb-doc-title">${renderInline(block.text)}</h1>`;
			case "heading": {
				const tag = `h${Math.min(4, Math.max(2, block.level))}`;
				return `<${tag} class="${block.level === 2 ? "rb-sec-heading" : ""}" id="${escapeHtml(block.id)}">${renderInline(block.text)}</${tag}>`;
			}
			case "paragraph":
				return `<p>${renderInline(block.text)}</p>${renderThread(secId, block.id)}`;
			case "list": {
				const tag = block.ordered ? "ol" : "ul";
				const items = block.items.map((it) => `<li>${renderInline(it)}</li>`).join("");
				return `<div class="rb-card"><div class="rb-card-body"><${tag}>${items}</${tag}></div>${renderThread(secId, block.id)}</div>`;
			}
			case "blockquote":
				return `<blockquote>${renderInline(block.text).replace(/\n/g, "<br>")}</blockquote>${renderThread(secId, block.id)}`;
			case "code":
				return `<div class="rb-card"><pre class="rb-code"><code>${escapeHtml(block.code)}</code></pre>${renderThread(secId, block.id)}</div>`;
			case "table": {
				const th = block.headers.map((h) => `<th>${renderInline(h)}</th>`).join("");
				const trs = block.rows
					.map((r) => `<tr>${r.map((c) => `<td>${renderInline(c)}</td>`).join("")}</tr>`)
					.join("");
				return `<div class="rb-card"><div class="rb-table-wrap"><table><thead><tr>${th}</tr></thead><tbody>${trs}</tbody></table></div>${renderThread(secId, block.id)}</div>`;
			}
			case "metrics": {
				const facts = block.items
					.map(
						(m) => `
          <span class="rb-fact tone-${escapeHtml(m.tone || "neutral")}">
            ${m.label ? `<span class="rb-fact-label">${escapeHtml(m.label)}</span>` : ""}
            <span class="rb-fact-val">${escapeHtml(m.value || "")}</span>
            ${m.delta ? `<span class="rb-fact-delta">${escapeHtml(m.delta)}</span>` : ""}
          </span>`,
					)
					.join("");
				return `<div class="rb-facts">${facts}</div>`;
			}
			case "callout":
				return `<div class="rb-card"><div class="rb-callout rb-callout-${escapeHtml(block.tone)}">${block.title ? `<div class="rb-callout-title">${escapeHtml(block.title)}</div>` : ""}<div class="rb-callout-body">${renderInline(block.body).replace(/\n/g, "<br>")}</div></div>${renderThread(secId, block.id)}</div>`;
			case "layers": {
				const entriesHtml = block.entries
					.map((e) => {
						if (e.kind === "wire") {
							return `<div class="rb-wire">${escapeHtml(e.arrow)}${e.label ? ` <code>${escapeHtml(e.label)}</code>` : ""}</div>`;
						}
						const boxes = e.boxes
							.map(
								(b) =>
									`<span class="rb-layer-box tone-${escapeHtml(b.tone)}">${escapeHtml(b.label)}${b.meta ? `<small>${escapeHtml(b.meta)}</small>` : ""}</span>`,
							)
							.join("");
						return `<div class="rb-layer">${e.name ? `<div class="rb-layer-name">${escapeHtml(e.name)}</div>` : ""}<div class="rb-layer-boxes">${boxes}</div></div>`;
					})
					.join("");
				return `<div class="rb-card"><div class="rb-layers">${entriesHtml}</div>${renderThread(secId, block.id)}</div>`;
			}
			case "tree": {
				const lines = escapeHtml(block.text)
					.split("\n")
					.map((l) => l.replace(/(\s+#\s+.*)$/, "<em>$1</em>"))
					.join("\n");
				return `<div class="rb-card"><pre class="rb-tree">${lines}</pre>${renderThread(secId, block.id)}</div>`;
			}
			case "image": {
				let src = block.src;
				if (!/^(https?:|data:|\/)/i.test(src) && session.dir) {
					const abs = path.resolve(session.dir, src);
					if (abs.startsWith(path.resolve(session.dir) + path.sep) && fs.existsSync(abs)) {
						const ext = path.extname(abs).toLowerCase();
						const mimeMap = { ".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".webp": "image/webp", ".gif": "image/gif", ".svg": "image/svg+xml" };
						if (mimeMap[ext]) {
							src = `data:${mimeMap[ext]};base64,${fs.readFileSync(abs).toString("base64")}`;
						}
					}
				}
				return `<div class="rb-card"><figure class="rb-shot"><img src="${escapeHtml(src)}" alt="${escapeHtml(block.alt)}" />${block.alt ? `<figcaption>${escapeHtml(block.alt)}</figcaption>` : ""}</figure>${renderThread(secId, block.id)}</div>`;
			}
			case "html":
				return `<div class="rb-card"><div class="rb-visual">${block.html}</div>${renderThread(secId, block.id)}</div>`;
			case "proposal": {
				const p = block.proposal;
				const selected = voteMap[p.id]?.selected || [];
				const sep = isZh ? "：" : " — ";
				const opts = p.options
					.map((o) => {
						const isSel = selected.includes(o.key);
						const isRec = p.recommended?.includes(o.key);
						const line = o.summary ? `<strong>${renderInline(o.title)}</strong>${sep}${renderInline(o.summary)}` : renderInline(o.title);
						return `<div class="rb-opt${isSel ? " is-selected" : ""}"><span class="rb-opt-key">${escapeHtml(o.key)}</span><span class="rb-opt-text">${line}${isRec ? ` <span class="rb-rec">${isZh ? "推荐" : "Recommended"}</span>` : ""}</span></div>`;
					})
					.join("");
				return `
        <section class="rb-card rb-prop">
          <h3 class="rb-prop-title">${renderInline(p.title || p.id)}</h3>
          ${p.current || p.problem ? `<dl class="rb-prop-dl">${p.current ? `<dt>${isZh ? "现状" : "Current"}</dt><dd>${renderInline(p.current)}</dd>` : ""}${p.problem ? `<dt>${isZh ? "问题" : "Problem"}</dt><dd>${renderInline(p.problem)}</dd>` : ""}</dl>` : ""}
          <div class="rb-opts">${opts}</div>
          ${renderThread(secId, p.id)}
        </section>`;
			}
			case "hr":
				return ``;
			default:
				return "";
		}
	};

	const sectionsHtml = session.sections
		.filter((s) => s.ready !== false)
		.map(
			(sec) => `
    <section class="rb-snapshot-section" id="${escapeHtml(sec.id)}">
      ${sec.parsed.blocks.map((b) => renderBlock(sec.id, b)).join("\n")}
    </section>`,
		)
		.join("\n");

	return `<!doctype html>
<html lang="${isZh ? "zh-CN" : "en"}">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${escapeHtml(session.board.title || session.id)}</title>
  <style>
${styleCssText}
body { padding: 32px 20px 80px; }
.rb-snapshot-wrap { max-width: 820px; margin: 0 auto; }
.rb-snapshot-header { margin-bottom: 28px; }
.rb-snapshot-badge { font-size: 12px; color: var(--pk-fg-3); margin-bottom: 8px; }
.rb-snapshot-section { margin-bottom: 52px; }
  </style>
</head>
<body>
  <main class="rb-snapshot-wrap">
    <header class="rb-snapshot-header">
      <div class="rb-snapshot-badge">${isZh ? "评审快照" : "Review Board Snapshot"} · ${session.summary.decidedProposals}/${session.summary.totalProposals} · ${new Date().toISOString().slice(0, 10)}</div>
      <h1 class="rb-doc-title">${escapeHtml(session.board.title || session.id)}</h1>
      ${session.board.subtitle ? `<p class="rb-lede">${escapeHtml(session.board.subtitle)}</p>` : ""}
    </header>
    ${sectionsHtml}
  </main>
</body>
</html>`;
}
