import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { parseSectionMarkdown, renderInline } from "../assets/parser.mjs";
import { startServer } from "../scripts/server.mjs";
import { ensureSessionFiles } from "../scripts/store.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PROJECT_DIR = path.resolve(__dirname, "..");
const CLI_PATH = path.join(PROJECT_DIR, "scripts/cli.mjs");

test("parser parses metrics, callout, proposals, anchors, svg, and escapes inline HTML", () => {
	const md = `# Architecture Review

<!-- #custom-intro -->
Intro with **bold**, \`code\`, and <script>alert(1)</script>.

\`\`\`metrics
- label: Tools
  value: 129
  delta: "~24k tokens"
  tone: warning
\`\`\`

<svg viewBox="0 0 100 40"><rect width="100" height="40" rx="8"/></svg>

\`\`\`callout
tone: keep
title: Keep SQLite WAL
Zero contention measured at 4,200 writes/sec.
\`\`\`

\`\`\`proposal
id: p-sync
title: Transport choice
select: single
current: Polling every 5s.
problem: Battery drain.
recommended: B
options:
  - key: A
    title: WebSocket
    summary: Fast but proxy issues.
    pros: Low latency
    cons: Sticky sessions
  - key: B
    title: SSE + POST
    summary: Works over HTTP/2+.
\`\`\`
`;

	const parsed = parseSectionMarkdown(md);
	assert.equal(parsed.title, "Architecture Review");
	assert.equal(parsed.proposals.length, 1);
	assert.equal(parsed.proposals[0].id, "p-sync");
	assert.deepEqual(parsed.proposals[0].recommended, ["B"]);
	assert.equal(parsed.proposals[0].options.length, 2);

	const intro = parsed.blocks.find((b) => b.id === "custom-intro");
	assert.ok(intro);
	const renderedIntro = renderInline(intro.text);
	assert.ok(!renderedIntro.includes("<script>"), "inline script tag must be escaped");
	assert.ok(renderedIntro.includes("<strong>bold</strong>"));

	const metrics = parsed.blocks.find((b) => b.type === "metrics");
	assert.equal(metrics.items[0].value, "129");

	const callout = parsed.blocks.find((b) => b.type === "callout");
	assert.equal(callout.tone, "keep");

	const svg = parsed.blocks.find((b) => b.type === "html" && b.tag === "svg");
	assert.ok(svg);
});

test("HTTP server API, security origin check, voting, comments, and exports work end-to-end", async () => {
	const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), "rb-test-"));
	const sessionDir = path.join(tmpRoot, "demo-rfc");
	ensureSessionFiles(sessionDir, { title: "Demo RFC", subtitle: "End-to-end test" });
	fs.writeFileSync(
		path.join(sessionDir, "sections", "01-overview.md"),
		`# Overview

\`\`\`proposal
id: p-choice
title: Cache backend
select: single
recommended: A
options:
  - key: A
    title: In-memory LRU
    summary: Zero ops.
  - key: B
    title: Redis
    summary: Shared across pods.
\`\`\`
`,
		"utf8",
	);

	const srv = await startServer({ root: tmpRoot, port: 0, writeServerMeta: false });
	try {
		// Health
		const health = await fetch(`${srv.url}/api/health`).then((r) => r.json());
		assert.equal(health.ok, true);
		assert.equal(health.host, "127.0.0.1");

		// List sessions
		const list = await fetch(`${srv.url}/api/sessions`).then((r) => r.json());
		assert.equal(list.sessions.length, 1);
		assert.equal(list.sessions[0].id, "demo-rfc");

		// Cross-origin write rejection (CSRF guard)
		const csrfRes = await fetch(`${srv.url}/api/sessions/demo-rfc/votes`, {
			method: "POST",
			headers: { "Content-Type": "application/json", Origin: "https://evil.example" },
			body: JSON.stringify({ sectionId: "01-overview", proposalId: "p-choice", selected: ["A"] }),
		});
		assert.equal(csrfRes.status, 403);

		// Vote
		const voteRes = await fetch(`${srv.url}/api/sessions/demo-rfc/votes`, {
			method: "POST",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify({ sectionId: "01-overview", proposalId: "p-choice", selected: ["A"] }),
		});
		assert.equal(voteRes.status, 200);

		// Comment + resolve
		const postRes = await fetch(`${srv.url}/api/sessions/demo-rfc/comments`, {
			method: "POST",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify({
				sectionId: "01-overview",
				anchorId: "p-choice",
				anchorLabel: "Cache backend",
				body: "LRU works if memory stays under 128MB.",
			}),
		});
		assert.equal(postRes.status, 201);
		const posted = await postRes.json();
		assert.equal(posted.threadKey, "01-overview::p-choice");

		// Section state
		const stateRes = await fetch(`${srv.url}/api/sessions/demo-rfc/state`, {
			method: "POST",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify({ sectionId: "01-overview", status: "reviewed" }),
		});
		assert.equal(stateRes.status, 200);

		// Export decisions.md
		const expRes = await fetch(`${srv.url}/api/sessions/demo-rfc/export/decisions`, { method: "POST" });
		assert.equal(expRes.status, 200);
		const exp = await expRes.json();
		assert.ok(exp.markdown.includes("A: In-memory LRU"));
		assert.ok(fs.existsSync(path.join(sessionDir, "decisions.md")));

		// Export offline HTML snapshot
		const snapRes = await fetch(`${srv.url}/api/sessions/demo-rfc/export/snapshot`);
		assert.equal(snapRes.status, 200);
		const snapHtml = await snapRes.text();
		assert.ok(snapHtml.includes("<!doctype html>"));
		assert.ok(snapHtml.includes("--pk-accent"));
		assert.ok(snapHtml.includes("In-memory LRU"));

		// Verify session-local image serving + reject non-image files via /files/
		fs.mkdirSync(path.join(sessionDir, "img"), { recursive: true });
		fs.writeFileSync(path.join(sessionDir, "img/demo.svg"), `<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"></svg>`, "utf8");
		const imgRes = await fetch(`${srv.url}/api/sessions/demo-rfc/files/img/demo.svg`);
		assert.equal(imgRes.status, 200);
		assert.ok((await imgRes.text()).includes("<svg"));

		const blockedRes = await fetch(`${srv.url}/api/sessions/demo-rfc/files/comments.json`);
		assert.equal(blockedRes.status, 404, "non-image files must never be exposed via /files/");

		// Verify parser handles ```tree and standalone ![caption](img/demo.svg)
		const tourParsed = parseSectionMarkdown("# Tour\n\n```tree\nsrc/\n└── app.ts # entry\n```\n\n![App UI](img/demo.svg)\n");
		assert.ok(tourParsed.blocks.some((b) => b.type === "tree"));
		assert.ok(tourParsed.blocks.some((b) => b.type === "image" && b.src === "img/demo.svg" && b.alt === "App UI"));

		// Verify CLI status + reply + export against same root
		const statusOut = execFileSync(process.execPath, [CLI_PATH, "status", "demo-rfc", "--root", tmpRoot, "--json"], {
			encoding: "utf8",
		});
		const statusJson = JSON.parse(statusOut);
		assert.equal(statusJson.awaitingReply.length, 1);
		assert.equal(statusJson.summary.decidedProposals, 1);

		execFileSync(
			process.execPath,
			[CLI_PATH, "reply", "demo-rfc", "01-overview::p-choice", "Capped LRU at 64MB with telemetry.", "--resolve", "--root", tmpRoot],
			{ encoding: "utf8" },
		);

		const afterOut = execFileSync(process.execPath, [CLI_PATH, "status", "demo-rfc", "--root", tmpRoot, "--json"], {
			encoding: "utf8",
		});
		const afterJson = JSON.parse(afterOut);
		assert.equal(afterJson.awaitingReply.length, 0);
	} finally {
		await srv.close();
		fs.rmSync(tmpRoot, { recursive: true, force: true });
	}
});

test("example demo session loads cleanly with layers diagram and planned section", async () => {
	const examplesRoot = path.join(PROJECT_DIR, "examples");
	const srv = await startServer({ root: examplesRoot, port: 0, writeServerMeta: false });
	try {
		const res = await fetch(`${srv.url}/api/sessions/pocketnote-sync-engine`);
		assert.equal(res.status, 200);
		const data = await res.json();
		assert.equal(data.sections.length, 3);
		assert.equal(data.sections[0].ready, true);
		assert.equal(data.sections[1].ready, true);
		assert.equal(data.sections[2].ready, false);
		assert.equal(data.sections[2].status, "planned");
		assert.equal(data.summary.totalProposals, 3);
		assert.ok(data.summary.decidedProposals >= 1);

		const layersBlock = data.sections[1].parsed.blocks.find((b) => b.type === "layers");
		assert.ok(layersBlock, "section 2 should parse declarative layers block");
		assert.ok(layersBlock.entries.some((e) => e.kind === "wire"));
		const firstLayer = layersBlock.entries.find((e) => e.kind === "layer");
		assert.ok(firstLayer.boxes.some((b) => b.tone === "hot"));
		assert.ok(firstLayer.boxes.some((b) => b.tone === "accent"));

		// Verify offline snapshot includes rendered layers diagram
		const snap = await fetch(`${srv.url}/api/sessions/pocketnote-sync-engine/export/snapshot`).then((r) => r.text());
		assert.ok(snap.includes("rb-layers"));
		assert.ok(snap.includes("rb-wire"));

		// Verify full bilingual showcase switching (?lang=zh vs ?lang=en)
		const zhData = await fetch(`${srv.url}/api/sessions/pocketnote-sync-engine?lang=zh`).then((r) => r.json());
		assert.equal(zhData.board.lang, "zh");
		assert.equal(zhData.board.title, "PocketNote 同步引擎重构评审");
		assert.equal(zhData.sections[0].title, "传输层与数据流");
		assert.ok(zhData.sections[0].markdown.includes("轮询请求"));
		assert.equal(zhData.sections[0].parsed.proposals[0].options[1].key, "B");
		assert.ok(zhData.sections[0].parsed.proposals[0].options[1].title.includes("SSE"));
		assert.ok(zhData.comments.threads["01-transport-and-flow::p-transport"].messages[0].body.includes("Nginx"));

		const enData = await fetch(`${srv.url}/api/sessions/pocketnote-sync-engine?lang=en`).then((r) => r.json());
		assert.equal(enData.board.lang, "en");
		assert.equal(enData.board.title, "PocketNote Sync Engine Redesign");
		assert.equal(enData.sections[0].title, "Transport & Data Flow");
		assert.ok(enData.sections[0].markdown.includes("Polling Requests"));
		assert.ok(enData.comments.threads["01-transport-and-flow::p-transport"].messages[0].body.includes("Option B looks right"));

		// Verify second showcase (PR Walkthrough) in both locales
		const prZh = await fetch(`${srv.url}/api/sessions/pr-482-streaming-auth?lang=zh`).then((r) => r.json());
		assert.equal(prZh.sections.length, 2);
		assert.equal(prZh.sections[1].status, "revised");
		assert.equal(prZh.sections[1].revision, 2);
		assert.equal(prZh.summary.totalProposals, 2);

		const prEn = await fetch(`${srv.url}/api/sessions/pr-482-streaming-auth?lang=en`).then((r) => r.json());
		assert.equal(prEn.board.title, "PR #482 Walkthrough: Streaming Auth Middleware");

		// Verify generated GitHub Pages static bundle
		const demoBundle = JSON.parse(fs.readFileSync(path.join(PROJECT_DIR, "docs/demo-data.json"), "utf8"));
		assert.deepEqual(demoBundle.order.sort(), ["pocketnote-sync-engine", "pr-482-streaming-auth"]);
		assert.ok(demoBundle.sessions["pocketnote-sync-engine"].zh);
		assert.ok(demoBundle.sessions["pocketnote-sync-engine"].en);
		assert.ok(demoBundle.sessions["pr-482-streaming-auth"].zh);
		assert.ok(demoBundle.sessions["pr-482-streaming-auth"].en);
		assert.ok(!JSON.stringify(demoBundle).includes("/Users/"), "static bundle must not leak local machine paths");

		// Regression guard: delegated click handlers on #app must never be blocked by inline stopPropagation
		const appJs = fs.readFileSync(path.join(PROJECT_DIR, "assets/app.js"), "utf8");
		assert.ok(!appJs.includes('onclick="event.stopPropagation()"'), "inline stopPropagation blocks #app event delegation");
		const docsAppJs = fs.readFileSync(path.join(PROJECT_DIR, "docs/assets/app.js"), "utf8");
		assert.equal(docsAppJs, appJs, "docs/assets/app.js must stay in sync with assets/app.js");
	} finally {
		await srv.close();
	}
});
