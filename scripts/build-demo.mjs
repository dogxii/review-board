#!/usr/bin/env node
/**
 * Build a zero-backend, GitHub Pages-ready interactive demo into ./docs.
 * Bundles all sessions under examples/ (both zh & en) into docs/demo-data.json
 * alongside the exact same UI assets.
 */

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { listSessions, loadSessionFull } from "./store.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PROJECT_DIR = path.resolve(__dirname, "..");
const EXAMPLES_DIR = path.join(PROJECT_DIR, "examples");
const ASSETS_DIR = path.join(PROJECT_DIR, "assets");
const DOCS_DIR = path.join(PROJECT_DIR, "docs");
const DOCS_ASSETS_DIR = path.join(DOCS_DIR, "assets");

fs.mkdirSync(DOCS_ASSETS_DIR, { recursive: true });

// 1. Copy static UI assets
for (const file of ["style.css", "app.js", "parser.mjs", "sounds.mjs"]) {
	fs.copyFileSync(path.join(ASSETS_DIR, file), path.join(DOCS_ASSETS_DIR, file));
}

// 2. Bundle all example sessions across all declared locales
const sessionsList = listSessions(EXAMPLES_DIR);
const order = [];
const sessions = {};

for (const meta of sessionsList) {
	order.push(meta.id);
	const locales = Array.isArray(meta.locales) && meta.locales.length ? meta.locales : [meta.lang || "en"];
	sessions[meta.id] = {};
	for (const loc of locales) {
		const full = loadSessionFull(EXAMPLES_DIR, meta.id, loc);
		// Strip local machine absolute dir before publishing statically
		const { dir: _ignored, ...safe } = full;
		sessions[meta.id][loc] = safe;
	}
}

fs.writeFileSync(
	path.join(DOCS_DIR, "demo-data.json"),
	`${JSON.stringify({ generatedAt: new Date().toISOString(), order, sessions }, null, 2)}\n`,
	"utf8",
);

// 3. Emit docs/index.html wired to static interactive mode
const indexHtml = `<!doctype html>
<html lang="zh-CN">
	<head>
		<meta charset="UTF-8" />
		<meta name="viewport" content="width=device-width, initial-scale=1.0" />
		<title>Review Board — Interactive Demo</title>
		<meta name="description" content="Visual alignment and decision boards for coding agents. Try clicking A/B/C proposals and commenting inline." />
		<link rel="stylesheet" href="./assets/style.css" />
		<script>
			window.__RB_STATIC__ = "./demo-data.json";
			try {
				const t = localStorage.getItem("rb-theme");
				if (t === "dark" || (!t && matchMedia("(prefers-color-scheme: dark)").matches)) {
					document.documentElement.classList.add("dark");
				} else if (t === "paper") {
					document.documentElement.classList.add("paper");
				}
			} catch {}
		</script>
	</head>
	<body>
		<div id="app"></div>
		<div id="toasts" class="rb-toasts" aria-live="polite"></div>
		<script type="module" src="./assets/app.js"></script>
	</body>
</html>
`;

fs.writeFileSync(path.join(DOCS_DIR, "index.html"), indexHtml, "utf8");
fs.writeFileSync(path.join(DOCS_DIR, ".nojekyll"), "", "utf8");

console.log(`Built GitHub Pages static demo into ${DOCS_DIR} (${order.length} sessions: ${order.join(", ")})`);
