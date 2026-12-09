#!/usr/bin/env node
/**
 * Review Board — Zero-dependency local HTTP + SSE server.
 * Compatible with Node.js >= 18 and Bun.
 * Binds strictly to 127.0.0.1. Never sends data over the network.
 */

import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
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

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ASSETS_DIR = path.resolve(__dirname, "../assets");

const MIME = {
	".html": "text/html; charset=utf-8",
	".js": "text/javascript; charset=utf-8",
	".mjs": "text/javascript; charset=utf-8",
	".css": "text/css; charset=utf-8",
	".json": "application/json; charset=utf-8",
	".svg": "image/svg+xml",
	".png": "image/png",
	".jpg": "image/jpeg",
	".jpeg": "image/jpeg",
	".webp": "image/webp",
	".gif": "image/gif",
	".ico": "image/x-icon",
};

const SESSION_MEDIA_EXTS = new Set([".png", ".jpg", ".jpeg", ".webp", ".gif", ".svg"]);

function parseBody(req, limitBytes = 2 * 1024 * 1024) {
	return new Promise((resolve, reject) => {
		let size = 0;
		const chunks = [];
		req.on("data", (chunk) => {
			size += chunk.length;
			if (size > limitBytes) {
				reject(new Error("Payload too large"));
				req.destroy();
				return;
			}
			chunks.push(chunk);
		});
		req.on("end", () => {
			const text = Buffer.concat(chunks).toString("utf8");
			if (!text.trim()) return resolve({});
			try {
				resolve(JSON.parse(text));
			} catch {
				reject(new Error("Invalid JSON body"));
			}
		});
		req.on("error", reject);
	});
}

function sendJson(res, status, data) {
	const body = JSON.stringify(data);
	res.writeHead(status, {
		"Content-Type": "application/json; charset=utf-8",
		"Cache-Control": "no-store",
		"Content-Length": Buffer.byteLength(body),
	});
	res.end(body);
}

function isLocalOrigin(req) {
	const origin = req.headers.origin;
	if (!origin) return true; // Non-browser / same-origin CLI calls
	return /^https?:\/\/(127\.0\.0\.1|localhost)(:\d+)?$/i.test(origin);
}

export function startServer(options = {}) {
	const host = "127.0.0.1";
	const preferredPort = Number(options.port ?? process.env.REVIEW_BOARD_PORT ?? 4789);
	const rootDir = path.resolve(options.root || process.env.REVIEW_BOARD_ROOT || path.join(process.cwd(), DEFAULT_ROOT_NAME));
	const writeServerMeta = options.writeServerMeta !== false;

	fs.mkdirSync(rootDir, { recursive: true });

	// Connected SSE clients
	const sseClients = new Set();
	let watchTimer = null;
	let watcher = null;
	let pendingChanged = new Set();

	function broadcast(event, payload) {
		const msg = `event: ${event}\ndata: ${JSON.stringify(payload)}\n\n`;
		for (const client of sseClients) {
			try {
				client.write(msg);
			} catch {
				sseClients.delete(client);
			}
		}
	}

	function scheduleWatchBroadcast(filename) {
		if (filename) pendingChanged.add(String(filename));
		clearTimeout(watchTimer);
		watchTimer = setTimeout(() => {
			const files = [...pendingChanged];
			pendingChanged = new Set();
			const sessionIds = new Set();
			for (const f of files) {
				const top = f.split(/[\\/]/)[0];
				if (top && !top.startsWith(".")) sessionIds.add(top);
			}
			broadcast("change", {
				sessions: [...sessionIds],
				files: files.slice(0, 20),
				ts: Date.now(),
			});
		}, 65);
	}

	try {
		watcher = fs.watch(rootDir, { recursive: true }, (_eventType, filename) => {
			if (!filename || filename.endsWith(".tmp") || filename.includes(".server.json")) return;
			scheduleWatchBroadcast(filename);
		});
	} catch {
		// Recursive fs.watch fallback (e.g., older Linux kernels) — client falls back to gentle polling
	}

	const heartbeat = setInterval(() => {
		for (const client of sseClients) {
			try {
				client.write(": ping\n\n");
			} catch {
				sseClients.delete(client);
			}
		}
	}, 20000);
	heartbeat.unref?.();

	const server = http.createServer(async (req, res) => {
		try {
			const url = new URL(req.url || "/", `http://${host}`);
			const pathname = decodeURIComponent(url.pathname);
			const method = req.method || "GET";

			// Reject cross-site write attempts to localhost
			if (method !== "GET" && method !== "HEAD" && !isLocalOrigin(req)) {
				return sendJson(res, 403, { error: "Cross-origin write rejected" });
			}

			// Health check
			if (method === "GET" && pathname === "/api/health") {
				const addr = server.address();
				return sendJson(res, 200, {
					ok: true,
					pid: process.pid,
					host,
					port: typeof addr === "object" && addr ? addr.port : preferredPort,
					root: rootDir,
					sessionsCount: listSessions(rootDir).length,
				});
			}

			// SSE stream
			if (method === "GET" && pathname === "/api/events") {
				res.writeHead(200, {
					"Content-Type": "text/event-stream; charset=utf-8",
					"Cache-Control": "no-cache, no-transform",
					Connection: "keep-alive",
					"X-Accel-Buffering": "no",
				});
				res.write(`event: connected\ndata: ${JSON.stringify({ ok: true, ts: Date.now() })}\n\n`);
				sseClients.add(res);
				req.on("close", () => sseClients.delete(res));
				return;
			}

			// List sessions
			if (method === "GET" && pathname === "/api/sessions") {
				const reqLang = url.searchParams.get("lang") || null;
				return sendJson(res, 200, {
					root: rootDir,
					sessions: listSessions(rootDir, reqLang),
				});
			}

			// Session-scoped API routes
			const sessionMatch = pathname.match(/^\/api\/sessions\/([^/]+)(\/.*)?$/);
			if (sessionMatch) {
				const slug = sessionMatch[1];
				const sub = sessionMatch[2] || "";
				if (!isValidSlug(slug)) {
					return sendJson(res, 400, { error: "Invalid session id" });
				}

				const sessionDir = resolveSessionDir(rootDir, slug);
				if (!fs.existsSync(sessionDir)) {
					return sendJson(res, 404, { error: `Session not found: ${slug}` });
				}

				// GET /api/sessions/:id
				if (method === "GET" && (sub === "" || sub === "/")) {
					const reqLang = url.searchParams.get("lang") || null;
					const full = loadSessionFull(rootDir, slug, reqLang);
					return sendJson(res, 200, full);
				}

				// POST /api/sessions/:id/comments
				if (method === "POST" && sub === "/comments") {
					const body = await parseBody(req);
					const { sectionId, anchorId, anchorLabel = "", body: text, author = "human" } = body;
					if (!sectionId || !anchorId || !text || !String(text).trim()) {
						return sendJson(res, 400, { error: "sectionId, anchorId, and non-empty body are required" });
					}
					ensureSessionFiles(sessionDir);
					const commentsPath = path.join(sessionDir, "comments.json");
					const data = readJsonSafe(commentsPath, { version: 1, threads: {} });
					data.threads ??= {};
					const key = `${sectionId}::${anchorId}`;
					const thread = data.threads[key] || {
						sectionId,
						anchorId,
						anchorLabel: anchorLabel || anchorId,
						status: "open",
						messages: [],
					};
					if (anchorLabel && typeof thread.anchorLabel === "string") thread.anchorLabel = anchorLabel;
					thread.status = "open";
					const message = {
						id: `m_${Date.now()}_${crypto.randomBytes(3).toString("hex")}`,
						author: author === "agent" ? "agent" : "human",
						body: String(text).trim(),
						createdAt: new Date().toISOString(),
					};
					thread.messages.push(message);
					data.threads[key] = thread;
					writeJsonAtomic(commentsPath, data);
					broadcast("change", { sessions: [slug], kind: "comments", ts: Date.now() });
					return sendJson(res, 201, { threadKey: key, thread, message });
				}

				// PATCH /api/sessions/:id/comments
				if (method === "PATCH" && sub === "/comments") {
					const body = await parseBody(req);
					const { threadKey, status, deleteMessageId, editMessageId, body: newText } = body;
					if (!threadKey) return sendJson(res, 400, { error: "threadKey required" });
					const commentsPath = path.join(sessionDir, "comments.json");
					const data = readJsonSafe(commentsPath, { version: 1, threads: {} });
					const thread = data.threads?.[threadKey];
					if (!thread) return sendJson(res, 404, { error: "Thread not found" });

					if (status === "open" || status === "resolved") {
						thread.status = status;
					}
					if (deleteMessageId) {
						thread.messages = thread.messages.filter((m) => m.id !== deleteMessageId);
						if (thread.messages.length === 0) {
							delete data.threads[threadKey];
						}
					}
					if (editMessageId && typeof newText === "string" && newText.trim()) {
						const msg = thread.messages.find((m) => m.id === editMessageId);
						if (msg) {
							msg.body = newText.trim();
							msg.editedAt = new Date().toISOString();
						}
					}
					writeJsonAtomic(commentsPath, data);
					broadcast("change", { sessions: [slug], kind: "comments", ts: Date.now() });
					return sendJson(res, 200, { ok: true, thread: data.threads[threadKey] || null });
				}

				// POST /api/sessions/:id/votes
				if (method === "POST" && sub === "/votes") {
					const body = await parseBody(req);
					const { sectionId = "", proposalId, selected } = body;
					if (!proposalId || !Array.isArray(selected)) {
						return sendJson(res, 400, { error: "proposalId and selected[] required" });
					}
					ensureSessionFiles(sessionDir);
					const votesPath = path.join(sessionDir, "votes.json");
					const data = readJsonSafe(votesPath, { version: 1, votes: {} });
					data.votes ??= {};
					const clean = selected.map((s) => String(s).trim()).filter(Boolean);
					if (clean.length === 0) {
						delete data.votes[proposalId];
					} else {
						data.votes[proposalId] = {
							sectionId,
							selected: clean,
							updatedAt: new Date().toISOString(),
						};
					}
					writeJsonAtomic(votesPath, data);
					broadcast("change", { sessions: [slug], kind: "votes", ts: Date.now() });
					return sendJson(res, 200, { ok: true, proposalId, vote: data.votes[proposalId] || null });
				}

				// POST /api/sessions/:id/state
				if (method === "POST" && sub === "/state") {
					const body = await parseBody(req);
					const { sectionId, status } = body;
					const allowed = ["draft", "ready", "reviewed", "revised", "approved"];
					if (!sectionId || !allowed.includes(status)) {
						return sendJson(res, 400, { error: `sectionId and status (${allowed.join("|")}) required` });
					}
					ensureSessionFiles(sessionDir);
					const statePath = path.join(sessionDir, "state.json");
					const data = readJsonSafe(statePath, { version: 1, sections: {} });
					data.sections ??= {};
					const prev = data.sections[sectionId] || { revision: 1 };
					data.sections[sectionId] = {
						...prev,
						status,
						updatedAt: new Date().toISOString(),
					};
					writeJsonAtomic(statePath, data);
					broadcast("change", { sessions: [slug], kind: "state", ts: Date.now() });
					return sendJson(res, 200, { ok: true, sectionId, state: data.sections[sectionId] });
				}

				// POST /api/sessions/:id/export/decisions
				if (method === "POST" && sub === "/export/decisions") {
					const reqLang = url.searchParams.get("lang") || null;
					const full = loadSessionFull(rootDir, slug, reqLang);
					const markdown = generateDecisionsMarkdown(full);
					const outPath = path.join(sessionDir, "decisions.md");
					fs.writeFileSync(outPath, markdown, "utf8");
					return sendJson(res, 200, { ok: true, path: outPath, markdown });
				}

				// GET /api/sessions/:id/files/* (safe session-local images only)
				if (method === "GET" && sub.startsWith("/files/")) {
					const rel = sub.slice("/files/".length);
					const filePath = path.resolve(sessionDir, rel);
					const ext = path.extname(filePath).toLowerCase();
					if (
						!filePath.startsWith(path.resolve(sessionDir) + path.sep) ||
						!SESSION_MEDIA_EXTS.has(ext) ||
						!fs.existsSync(filePath)
					) {
						res.writeHead(404);
						return res.end("Not found");
					}
					const content = fs.readFileSync(filePath);
					res.writeHead(200, {
						"Content-Type": MIME[ext] || "application/octet-stream",
						"Cache-Control": "no-cache",
						"Content-Length": content.length,
					});
					return res.end(content);
				}

				// GET /api/sessions/:id/export/snapshot
				if (method === "GET" && sub === "/export/snapshot") {
					const reqLang = url.searchParams.get("lang") || null;
					const full = loadSessionFull(rootDir, slug, reqLang);
					const cssText = fs.readFileSync(path.join(ASSETS_DIR, "style.css"), "utf8");
					const html = generateSnapshotHtml(full, cssText);
					res.writeHead(200, {
						"Content-Type": "text/html; charset=utf-8",
						"Content-Disposition": `attachment; filename="${slug}-snapshot.html"`,
						"Cache-Control": "no-store",
					});
					return res.end(html);
				}

				return sendJson(res, 404, { error: "Unknown API route" });
			}

			// Static UI assets (/assets/*)
			if (method === "GET" && pathname.startsWith("/assets/")) {
				const rel = pathname.slice("/assets/".length);
				const filePath = path.resolve(ASSETS_DIR, rel);
				if (!filePath.startsWith(ASSETS_DIR + path.sep) || !fs.existsSync(filePath)) {
					res.writeHead(404);
					return res.end("Not found");
				}
				const ext = path.extname(filePath).toLowerCase();
				const content = fs.readFileSync(filePath);
				res.writeHead(200, {
					"Content-Type": MIME[ext] || "application/octet-stream",
					"Cache-Control": "no-cache",
				});
				return res.end(content);
			}

			// SPA shell for / and /:sessionId
			if (method === "GET" && !pathname.startsWith("/api/")) {
				const html = fs.readFileSync(path.join(ASSETS_DIR, "index.html"));
				res.writeHead(200, {
					"Content-Type": "text/html; charset=utf-8",
					"Cache-Control": "no-cache",
				});
				return res.end(html);
			}

			sendJson(res, 404, { error: "Not found" });
		} catch (err) {
			sendJson(res, 500, { error: err?.message || "Internal server error" });
		}
	});

	const serverMetaPath = path.join(rootDir, ".server.json");

	function cleanup() {
		clearInterval(heartbeat);
		watcher?.close();
		for (const client of sseClients) {
			try {
				client.end();
			} catch {}
		}
		sseClients.clear();
		if (writeServerMeta) {
			try {
				const cur = readJsonSafe(serverMetaPath, null);
				if (cur && cur.pid === process.pid) {
					fs.unlinkSync(serverMetaPath);
				}
			} catch {}
		}
	}

	return new Promise((resolve, reject) => {
		let port = preferredPort;
		let attempts = 0;

		const tryListen = () => {
			server.once("error", (err) => {
				if (err.code === "EADDRINUSE" && attempts < 25) {
					attempts++;
					port++;
					tryListen();
				} else {
					cleanup();
					reject(err);
				}
			});

			server.listen(port, host, () => {
				const addr = server.address();
				const actualPort = typeof addr === "object" && addr ? addr.port : port;
				const url = `http://${host}:${actualPort}`;
				if (writeServerMeta) {
					writeJsonAtomic(serverMetaPath, {
						pid: process.pid,
						host,
						port: actualPort,
						url,
						root: rootDir,
						startedAt: new Date().toISOString(),
					});
				}
				resolve({
					server,
					host,
					port: actualPort,
					url,
					rootDir,
					close: () =>
						new Promise((done) => {
							cleanup();
							server.close(() => done());
						}),
				});
			});
		};

		tryListen();
	});
}

// Direct invocation: node scripts/server.mjs [--root dir] [--port 4789]
if (process.argv[1] && path.resolve(process.argv[1]) === __filename) {
	const args = process.argv.slice(2);
	let root;
	let port;
	for (let i = 0; i < args.length; i++) {
		if (args[i] === "--root" && args[i + 1]) root = args[++i];
		else if (args[i] === "--port" && args[i + 1]) port = Number(args[++i]);
	}

	startServer({ root, port })
		.then((inst) => {
			console.log(`Review Board listening at ${inst.url} (root: ${inst.rootDir})`);
			const shutdown = () => {
				inst.close().then(() => process.exit(0));
			};
			process.on("SIGINT", shutdown);
			process.on("SIGTERM", shutdown);
		})
		.catch((err) => {
			console.error(`Failed to start Review Board server: ${err.message}`);
			process.exit(1);
		});
}
