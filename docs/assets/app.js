import { escapeHtml, parseSectionMarkdown, renderInline } from "./parser.mjs";
import { isSoundEnabled, playSound, setSoundEnabled } from "./sounds.mjs";

const appEl = document.getElementById("app");
const toastsEl = document.getElementById("toasts");

// ── Bilingual Copy (100% Unified ZH / EN) ─────────────────────────────────────

const DICT = {
	zh: {
		boardTitle: "评审板",
		sessionsHeading: "评审列表",
		sessionsSub: "当前工作区的本地评审会话。",
		emptySessionsTitle: "还没有评审会话",
		emptySessionsBody: "让 Agent 初始化一个评审板，或运行",
		waitingTitle: "还没有内容",
		waitingBody: "Agent 写入章节后会自动出现在这里。",
		decided: "已拍板",
		sections: "块",
		exportDecisions: "导出 decisions.md",
		offlineSnapshot: "离线 HTML 快照",
		saved: "已保存",
		recommended: "推荐",
		current: "现状",
		problem: "问题",
		you: "你",
		agent: "Agent",
		send: "发送",
		addComment: "＋ 评论",
		delete: "删除",
		resolve: "标为已解决",
		reopen: "重开",
		show: "展开",
		resolved: "已解决",
		commentPropPlaceholder: "意见、补充或别的方案… (⌘↩ 发送)",
		commentBlockPlaceholder: "评论… (⌘↩ 发送)",
		doneBtn: "这块看完了",
		reviewedBtn: "✓ 这块看完了",
		doneHint: "看完后回终端说一声，Agent 读评论并在这里回复。",
		nextPrefix: "下一块：",
		cmdPlaceholder: "跳转到章节、提议或操作…",
		cmdGroups: { sections: "章节", proposals: "提议", actions: "操作" },
		cmdOpen: "快速跳转",
		moreTitle: "更多选项",
		noMatches: "没有匹配项",
		switchLang: "切换语言",
		langBadge: "English",
		themeLabel: "切换主题",
		themeNames: { light: "浅色", paper: "暖纸", dark: "深色" },
		soundLabel: "触感微音效",
		soundStateOn: "开",
		soundStateOff: "关",
		soundOnToast: "已开启触感微音效",
		soundOffToast: "已静音",
		allSessions: "全部评审会话",
		resetDemo: "重置演示数据",
		demoResetDone: "演示数据已重置",
		revisedTip: "Agent 已修订",
		staticSimReply: (label) =>
			`（在线演示自动回复）收到你对「${label}」的意见！在实际本地模式中，coding agent 会直接读取 comments.json 并结合代码库实测数据在这里逐条回复。`,
		copiedWhisper: "已保存 · 交接提示已复制",
		exportedDecisions: "已保存 decisions.md 并复制到剪贴板",
		downloadingSnapshot: "正在下载离线 HTML 快照",
		handoffPrompt: (slug, secId, dec, tot, needs) =>
			`评审板更新 [${slug} / ${secId}]：已完成 ${dec}/${tot} 项表态，${needs} 条评论待回复。请读取 comments.json 和 votes.json 逐条回复并继续推进。`,
		agentRepliedOne: (label) => `Agent 回复了「${label}」`,
		agentRepliedMany: (n) => `Agent 新增了 ${n} 条回复`,
		statusLabels: {
			ready: "待评审",
			reviewed: "已看完",
			revised: "已修订",
			approved: "已定稿",
			planned: "待写",
			draft: "草稿",
		},
	},
	en: {
		boardTitle: "Review Board",
		sessionsHeading: "Review Sessions",
		sessionsSub: "Local alignment boards in this workspace.",
		emptySessionsTitle: "No review sessions yet",
		emptySessionsBody: "Ask your coding agent to initialize a board, or run",
		waitingTitle: "Nothing here yet",
		waitingBody: "Sections appear automatically as soon as your agent writes them.",
		decided: "decided",
		sections: "sections",
		exportDecisions: "Export decisions.md",
		offlineSnapshot: "Offline HTML snapshot",
		saved: "Saved",
		recommended: "Recommended",
		current: "Current",
		problem: "Problem",
		you: "You",
		agent: "Agent",
		send: "Send",
		addComment: "+ Comment",
		delete: "Delete",
		resolve: "Resolve",
		reopen: "Reopen",
		show: "Show",
		resolved: "Resolved",
		commentPropPlaceholder: "Notes, caveats, or another option… (⌘↩)",
		commentBlockPlaceholder: "Comment… (⌘↩)",
		doneBtn: "Done with this section",
		reviewedBtn: "✓ Done reviewing",
		doneHint: "Let your agent know in the terminal — replies appear right here.",
		nextPrefix: "Next: ",
		cmdPlaceholder: "Jump to section, proposal, or action…",
		cmdGroups: { sections: "Sections", proposals: "Proposals", actions: "Actions" },
		cmdOpen: "Quick jump",
		moreTitle: "More options",
		noMatches: "No matches",
		switchLang: "Language",
		langBadge: "中文",
		themeLabel: "Theme",
		themeNames: { light: "Light", paper: "Paper", dark: "Dark" },
		soundLabel: "Tactile sound",
		soundStateOn: "On",
		soundStateOff: "Off",
		soundOnToast: "Tactile sound on",
		soundOffToast: "Sound muted",
		allSessions: "All sessions",
		resetDemo: "Reset demo data",
		demoResetDone: "Demo data reset",
		revisedTip: "Updated by agent",
		staticSimReply: (label) =>
			`(Interactive demo reply) Got your note on "${label}"! Locally, your coding agent reads comments.json, checks the codebase, and replies right inside this thread via live SSE.`,
		copiedWhisper: "Saved · Handoff copied",
		exportedDecisions: "Saved decisions.md & copied to clipboard",
		downloadingSnapshot: "Downloading offline HTML snapshot",
		handoffPrompt: (slug, secId, dec, tot, needs) =>
			`Review Board update [${slug} / ${secId}]: ${dec}/${tot} proposals voted, ${needs} comments awaiting reply. Please read comments.json & votes.json, reply inline, and continue.`,
		agentRepliedOne: (label) => `Agent replied on "${label}"`,
		agentRepliedMany: (n) => `Agent added ${n} new replies`,
		statusLabels: {
			ready: "Ready",
			reviewed: "Reviewed",
			revised: "Revised",
			approved: "Approved",
			planned: "Planned",
			draft: "Draft",
		},
	},
};

const ICON_MORE = `<svg width="16" height="16" viewBox="0 0 16 16" fill="none"><circle cx="3.5" cy="8" r="1.2" fill="currentColor"/><circle cx="8" cy="8" r="1.2" fill="currentColor"/><circle cx="12.5" cy="8" r="1.2" fill="currentColor"/></svg>`;
const ICON_CHECK = `<svg width="15" height="15" viewBox="0 0 16 16" fill="none"><path d="M3.2 8.4l3.1 3.1L13 4.8" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>`;

function detectLang() {
	try {
		const saved = localStorage.getItem("rb-lang");
		if (saved === "zh" || saved === "en") return saved;
	} catch {}
	return (navigator.language || "").toLowerCase().startsWith("zh") ? "zh" : "en";
}

let lang = detectLang();
let manualLangOverride = false;
try {
	manualLangOverride = Boolean(localStorage.getItem("rb-lang"));
} catch {}
document.documentElement.lang = lang === "zh" ? "zh-CN" : "en";
const t = (key) => DICT[lang][key];

const state = {
	sessions: [],
	sessionId: null,
	session: null,
	activeSectionId: null,
	openThreads: new Set(),
	drafts: new Map(),
	expandedResolved: new Set(),
	focusedProposalIdx: -1,
	menuOpen: false,
	cmdOpen: false,
	cmdQuery: "",
	cmdIndex: 0,
	knownAgentMsgIds: new Set(),
	initializedMsgTracking: false,
};

let whisperTimer = null;

// ── Utilities ─────────────────────────────────────────────────────────────────

function toast(text) {
	const el = document.createElement("div");
	el.className = "rb-toast";
	el.textContent = text;
	toastsEl.appendChild(el);
	setTimeout(() => {
		el.style.transition = "opacity 160ms ease, transform 160ms ease";
		el.style.opacity = "0";
		el.style.transform = "translateY(8px) scale(0.97)";
		setTimeout(() => el.remove(), 180);
	}, 2800);
}

function whisper(text = t("saved")) {
	const el = document.getElementById("rb-whisper");
	if (!el) return;
	el.textContent = text;
	el.classList.add("is-shown");
	clearTimeout(whisperTimer);
	whisperTimer = setTimeout(() => el.classList.remove("is-shown"), 2200);
}

function formatTime(iso) {
	if (!iso) return "";
	try {
		const d = new Date(iso);
		return `${d.getMonth() + 1}/${d.getDate()} ${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
	} catch {
		return "";
	}
}

async function copyText(text) {
	try {
		await navigator.clipboard.writeText(text);
		return true;
	} catch {
		const ta = document.createElement("textarea");
		ta.value = text;
		ta.style.position = "fixed";
		ta.style.opacity = "0";
		document.body.appendChild(ta);
		ta.select();
		const ok = document.execCommand("copy");
		ta.remove();
		return ok;
	}
}

const THEMES = ["light", "paper", "dark"];

function getTheme() {
	if (document.documentElement.classList.contains("dark")) return "dark";
	if (document.documentElement.classList.contains("paper")) return "paper";
	return "light";
}

function setTheme(next) {
	if (!THEMES.includes(next)) return;
	document.documentElement.classList.remove("dark", "paper");
	if (next !== "light") document.documentElement.classList.add(next);
	try {
		localStorage.setItem("rb-theme", next);
	} catch {}
	playSound(next === "dark" ? "toggleOff" : "toggleOn");
	render();
}

function cycleTheme() {
	const idx = THEMES.indexOf(getTheme());
	setTheme(THEMES[(idx + 1) % THEMES.length]);
}

function toggleSound() {
	const next = !isSoundEnabled();
	setSoundEnabled(next);
	state.menuOpen = false;
	toast(next ? t("soundOnToast") : t("soundOffToast"));
	render();
}

async function toggleLang() {
	lang = lang === "zh" ? "en" : "zh";
	manualLangOverride = true;
	state.menuOpen = false;
	document.documentElement.lang = lang === "zh" ? "zh-CN" : "en";
	try {
		localStorage.setItem("rb-lang", lang);
	} catch {}
	playSound("tick");
	if (state.sessionId) {
		await loadSession(state.sessionId);
	} else {
		await loadSessionsList();
		render();
	}
}

// ── Seen Revisions (Quiet Revised Dot Tracking) ───────────────────────────────

function getSeenRevs(slug) {
	try {
		return JSON.parse(localStorage.getItem(`rb-seen-rev:${slug}`) || "{}");
	} catch {
		return {};
	}
}

function markSectionSeen(slug, sec) {
	if (!slug || !sec) return;
	try {
		const map = getSeenRevs(slug);
		if (map[sec.id] !== (sec.revision || 1)) {
			map[sec.id] = sec.revision || 1;
			localStorage.setItem(`rb-seen-rev:${slug}`, JSON.stringify(map));
		}
	} catch {}
}

function isSectionUnreadRevised(slug, sec, activeSecId) {
	if (!sec || sec.ready === false || sec.id === activeSecId) return false;
	if (sec.status !== "revised") return false;
	const seen = getSeenRevs(slug)[sec.id] || 0;
	return (sec.revision || 1) > seen;
}

// ── Static / GitHub Pages Interactive Mode (Zero Backend Needed) ──────────────

const STATIC_URL = typeof window !== "undefined" ? window.__RB_STATIC__ : null;
const IS_STATIC = Boolean(STATIC_URL);
let staticBundlePromise = null;

function staticOverlayKey(slug) {
	return `rb-static-v1:${slug}`;
}

function readStaticOverlay(slug) {
	try {
		return JSON.parse(localStorage.getItem(staticOverlayKey(slug)) || "null") || { votes: {}, threads: {}, sections: {} };
	} catch {
		return { votes: {}, threads: {}, sections: {} };
	}
}

function writeStaticOverlay(slug, data) {
	try {
		localStorage.setItem(staticOverlayKey(slug), JSON.stringify(data));
	} catch {}
}

async function loadStaticBundle() {
	if (!staticBundlePromise) {
		staticBundlePromise = fetch(STATIC_URL, { cache: "no-store" }).then((r) => {
			if (!r.ok) throw new Error(`Failed to load ${STATIC_URL}`);
			return r.json();
		});
	}
	return staticBundlePromise;
}

function mergeStaticSession(base, slug) {
	const clone = structuredClone(base);
	const ov = readStaticOverlay(slug);
	clone.votes ??= { version: 1, votes: {} };
	for (const [pid, v] of Object.entries(ov.votes || {})) {
		if (v === null) delete clone.votes.votes[pid];
		else clone.votes.votes[pid] = v;
	}
	clone.comments ??= { version: 1, threads: {} };
	for (const [k, th] of Object.entries(ov.threads || {})) {
		if (th === null) delete clone.comments.threads[k];
		else clone.comments.threads[k] = th;
	}
	clone.state ??= { version: 1, sections: {} };
	for (const [sid, st] of Object.entries(ov.sections || {})) {
		clone.state.sections[sid] = st;
		const sec = clone.sections.find((s) => s.id === sid);
		if (sec && st?.status) sec.status = st.status;
	}
	return hydrateSession(clone);
}

function buildStaticDecisionsMd(session) {
	const voteMap = session.votes?.votes || {};
	const lines = [`# Decisions — ${session.board.title || session.id}`, ""];
	for (const sec of session.sections.filter((s) => s.ready !== false)) {
		lines.push(`## ${sec.title}`, "");
		for (const p of sec.parsed?.proposals || []) {
			const sel = voteMap[p.id]?.selected || [];
			const picked = p.options.filter((o) => sel.includes(o.key)).map((o) => `${o.key}: ${o.title}`).join("; ") || "Undecided";
			lines.push(`### ${p.title || p.id}`, `- **Decision**: ${picked}`, "");
		}
	}
	return `${lines.join("\n").trim()}\n`;
}

async function staticApi(reqPath, opts = {}) {
	const bundle = await loadStaticBundle();
	const url = new URL(reqPath, "http://local");
	const pathname = decodeURIComponent(url.pathname);
	const reqLang = url.searchParams.get("lang") || lang || "zh";
	const method = (opts.method || "GET").toUpperCase();
	const body = opts.body || {};

	const pickLocaleSession = (slug) => {
		const entry = bundle.sessions?.[slug];
		if (!entry) throw new Error(`Session not found: ${slug}`);
		const base = entry[reqLang] || entry[Object.keys(entry)[0]];
		return mergeStaticSession(base, slug);
	};

	if (method === "GET" && pathname === "/api/sessions") {
		const list = (bundle.order || Object.keys(bundle.sessions || {})).map((slug) => {
			const s = pickLocaleSession(slug);
			return {
				id: s.id,
				title: s.board.title,
				subtitle: s.board.subtitle,
				mode: s.board.mode,
				lang: s.board.lang,
				locales: s.board.locales,
				summary: s.summary,
			};
		});
		return { root: "demo", sessions: list };
	}

	const m = pathname.match(/^\/api\/sessions\/([^/]+)(\/.*)?$/);
	if (!m) throw new Error("Unknown static route");
	const slug = m[1];
	const sub = m[2] || "";

	if (method === "GET" && (sub === "" || sub === "/")) {
		return pickLocaleSession(slug);
	}

	const ov = readStaticOverlay(slug);
	const current = pickLocaleSession(slug);

	if (method === "POST" && sub === "/votes") {
		const clean = (body.selected || []).filter(Boolean);
		ov.votes[body.proposalId] = clean.length ? { sectionId: body.sectionId || "", selected: clean, updatedAt: new Date().toISOString() } : null;
		writeStaticOverlay(slug, ov);
		return { ok: true };
	}

	if (method === "POST" && sub === "/state") {
		ov.sections[body.sectionId] = { status: body.status, revision: 1, updatedAt: new Date().toISOString() };
		writeStaticOverlay(slug, ov);
		return { ok: true };
	}

	if (method === "POST" && sub === "/comments") {
		const key = `${body.sectionId}::${body.anchorId}`;
		const baseThread = structuredClone(
			current.comments.threads[key] || {
				sectionId: body.sectionId,
				anchorId: body.anchorId,
				anchorLabel: body.anchorLabel || body.anchorId,
				status: "open",
				messages: [],
			},
		);
		baseThread.status = "open";
		const msg = {
			id: `m_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
			author: body.author === "agent" ? "agent" : "human",
			body: String(body.body || "").trim(),
			createdAt: new Date().toISOString(),
		};
		baseThread.messages.push(msg);
		ov.threads[key] = baseThread;
		writeStaticOverlay(slug, ov);

		// Simulate a realistic live Agent reply 900ms later in online static demo!
		if (msg.author === "human") {
			setTimeout(() => {
				const ov2 = readStaticOverlay(slug);
				const th = ov2.threads[key];
				if (!th) return;
				th.messages.push({
					id: `m_sim_${Date.now()}`,
					author: "agent",
					body: t("staticSimReply")(th.anchorLabel || body.anchorId),
					createdAt: new Date().toISOString(),
				});
				writeStaticOverlay(slug, ov2);
				if (state.sessionId === slug) loadSession(slug, { silent: true });
			}, 900);
		}
		return { threadKey: key, thread: baseThread, message: msg };
	}

	if (method === "PATCH" && sub === "/comments") {
		const key = body.threadKey;
		const th = structuredClone(current.comments.threads[key]);
		if (!th) return { ok: false };
		if (body.status === "open" || body.status === "resolved") th.status = body.status;
		if (body.deleteMessageId) th.messages = th.messages.filter((x) => x.id !== body.deleteMessageId);
		ov.threads[key] = th.messages.length ? th : null;
		writeStaticOverlay(slug, ov);
		return { ok: true };
	}

	if (method === "POST" && sub === "/export/decisions") {
		return { ok: true, markdown: buildStaticDecisionsMd(current) };
	}

	throw new Error("Unsupported static action");
}

// ── API Layer ─────────────────────────────────────────────────────────────────

async function api(path, opts = {}) {
	if (IS_STATIC) return staticApi(path, opts);
	const res = await fetch(path, {
		headers: opts.body ? { "Content-Type": "application/json" } : undefined,
		cache: "no-store",
		...opts,
		body: opts.body ? JSON.stringify(opts.body) : undefined,
	});
	if (!res.ok) {
		const err = await res.json().catch(() => ({ error: res.statusText }));
		throw new Error(err.error || `HTTP ${res.status}`);
	}
	return res.json();
}

function hydrateSession(raw) {
	const voteMap = raw.votes?.votes || {};
	const threads = raw.comments?.threads || {};
	let totalProposals = 0;
	let decidedProposals = 0;
	let openThreads = 0;

	for (const sec of raw.sections || []) {
		if (sec.ready === undefined) sec.ready = true;
		if (!sec.parsed) {
			sec.parsed = sec.ready ? parseSectionMarkdown(sec.markdown || "") : { title: sec.title, headings: [], proposals: [], blocks: [] };
		}
		const props = sec.parsed.proposals || [];
		sec.proposalsCount = props.length;
		sec.decidedCount = props.filter((p) => (voteMap[p.id]?.selected || []).length > 0).length;
		totalProposals += sec.proposalsCount;
		decidedProposals += sec.decidedCount;

		const secThreads = Object.values(threads).filter((th) => th.sectionId === sec.id && th.messages?.length > 0);
		sec.openThreads = secThreads.filter((th) => th.status !== "resolved").length;
		sec.needsReply = secThreads.filter(
			(th) => th.status !== "resolved" && th.messages[th.messages.length - 1]?.author === "human",
		).length;
	}

	for (const th of Object.values(threads)) {
		if (th?.messages?.length > 0 && th.status !== "resolved") openThreads++;
	}

	raw.summary = {
		...(raw.summary || {}),
		sectionsCount: (raw.sections || []).length,
		totalProposals,
		decidedProposals,
		openThreads,
	};
	return raw;
}

function detectNewAgentReplies(session) {
	const threads = Object.values(session.comments?.threads || {});
	const newlyArrived = [];
	for (const th of threads) {
		for (const m of th.messages || []) {
			if (m.author === "agent" && !state.knownAgentMsgIds.has(m.id)) {
				state.knownAgentMsgIds.add(m.id);
				if (state.initializedMsgTracking) {
					newlyArrived.push({ label: th.anchorLabel || th.anchorId });
				}
			}
		}
	}
	state.initializedMsgTracking = true;
	if (newlyArrived.length > 0) {
		playSound("notify");
		toast(
			newlyArrived.length === 1
				? t("agentRepliedOne")(newlyArrived[0].label)
				: t("agentRepliedMany")(newlyArrived.length),
		);
	}
}

async function loadSessionsList() {
	const data = await api(`/api/sessions?lang=${encodeURIComponent(lang)}`);
	state.sessions = data.sessions || [];
}

function getActiveSection(session = state.session) {
	if (!session) return null;
	const exact = session.sections.find((s) => s.id === state.activeSectionId && s.ready !== false);
	return exact || session.sections.find((s) => s.ready !== false) || session.sections[0] || null;
}

async function loadSession(slug, { silent = false } = {}) {
	const prevSec = getActiveSection();
	const prevMarkdown = prevSec?.markdown;
	const prevSecId = prevSec?.id;

	const raw = await api(`/api/sessions/${encodeURIComponent(slug)}?lang=${encodeURIComponent(lang)}`);
	const session = hydrateSession(raw);
	const supported = session.board?.locales || [];
	if (supported.length === 1 && (supported[0] === "zh" || supported[0] === "en") && !manualLangOverride) {
		lang = supported[0];
		document.documentElement.lang = lang === "zh" ? "zh-CN" : "en";
	}
	const switching = state.sessionId !== slug;
	state.sessionId = slug;
	state.session = session;
	if (switching) {
		state.knownAgentMsgIds.clear();
		state.initializedMsgTracking = false;
		state.openThreads.clear();
		state.focusedProposalIdx = -1;
	}
	detectNewAgentReplies(session);

	const hashRaw = location.hash ? decodeURIComponent(location.hash.slice(1)) : "";
	const hashSec = IS_STATIC ? hashRaw.split("/")[1] || null : hashRaw || null;
	if (!state.activeSectionId || switching || !session.sections.some((s) => s.id === state.activeSectionId && s.ready !== false)) {
		if (hashSec && session.sections.some((s) => s.id === hashSec && s.ready !== false)) {
			state.activeSectionId = hashSec;
		} else {
			state.activeSectionId = (session.sections.find((s) => s.ready !== false) || session.sections[0])?.id || null;
		}
	}
	const activeSec = getActiveSection();
	if (activeSec) markSectionSeen(slug, activeSec);
	document.title = `${session.board.title || session.id} · ${t("boardTitle")}`;

	const nextSec = getActiveSection();
	if (silent && !switching && prevSecId === nextSec?.id && prevMarkdown === nextSec?.markdown) {
		patchLiveUpdates();
	} else if (silent) {
		renderPreservingFocus();
	} else {
		render();
	}
}

/**
 * Surgical live DOM patch — zero page flash, preserves active typing & scroll.
 */
function patchLiveUpdates() {
	const session = state.session;
	const sec = getActiveSection();
	if (!session || !sec) return;

	const stepsHost = document.getElementById("rb-steps");
	if (stepsHost) stepsHost.innerHTML = renderStepPills(session, sec);

	const voteMap = session.votes?.votes || {};
	for (const prop of sec.parsed?.proposals || []) {
		const card = document.getElementById(prop.id);
		if (!card) continue;
		const selected = voteMap[prop.id]?.selected || [];
		card.querySelectorAll(".rb-opt[data-opt]").forEach((optBtn) => {
			optBtn.classList.toggle("is-selected", selected.includes(optBtn.dataset.opt));
		});
	}

	document.querySelectorAll("[data-thread-host]").forEach((host) => {
		if (host.contains(document.activeElement)) return;
		host.innerHTML = renderThreadInner(host.dataset.sec, host.dataset.anchor, host.dataset.label, {
			alwaysOpen: host.dataset.alwaysOpen === "1",
		});
	});

	const footHost = document.getElementById("rb-foot-host");
	if (footHost) footHost.innerHTML = renderSectionFooter(session, sec);
}

// ── Actions ───────────────────────────────────────────────────────────────────

async function toggleVote(proposal, optionKey) {
	if (!state.session) return;
	const sec = getActiveSection();
	const voteMap = state.session.votes?.votes || {};
	const current = Array.isArray(voteMap[proposal.id]?.selected) ? [...voteMap[proposal.id].selected] : [];
	const next =
		proposal.select === "multi"
			? current.includes(optionKey)
				? current.filter((k) => k !== optionKey)
				: [...current, optionKey]
			: current.includes(optionKey)
				? []
				: [optionKey];

	state.session.votes ??= { version: 1, votes: {} };
	if (next.length === 0) delete state.session.votes.votes[proposal.id];
	else state.session.votes.votes[proposal.id] = { sectionId: sec.id, selected: next, updatedAt: new Date().toISOString() };
	hydrateSession(state.session);
	playSound(next.length ? "pop" : "tick");
	patchLiveUpdates();

	try {
		await api(`/api/sessions/${encodeURIComponent(state.sessionId)}/votes`, {
			method: "POST",
			body: { sectionId: sec.id, proposalId: proposal.id, selected: next },
		});
		whisper();
	} catch (err) {
		toast(err.message);
		await loadSession(state.sessionId, { silent: true });
	}
}

async function submitComment(sectionId, anchorId, anchorLabel, body) {
	const trimmed = String(body || "").trim();
	if (!trimmed) return;
	const key = `${sectionId}::${anchorId}`;
	state.drafts.delete(key);
	playSound("pop");

	try {
		await api(`/api/sessions/${encodeURIComponent(state.sessionId)}/comments`, {
			method: "POST",
			body: { sectionId, anchorId, anchorLabel, body: trimmed, author: "human" },
		});
		whisper();
		document.activeElement?.blur?.();
		await loadSession(state.sessionId, { silent: true });
	} catch (err) {
		state.drafts.set(key, trimmed);
		state.openThreads.add(key);
		toast(err.message);
		patchLiveUpdates();
	}
}

async function patchThread(threadKey, patch) {
	playSound("tick");
	try {
		await api(`/api/sessions/${encodeURIComponent(state.sessionId)}/comments`, {
			method: "PATCH",
			body: { threadKey, ...patch },
		});
		whisper();
		await loadSession(state.sessionId, { silent: true });
	} catch (err) {
		toast(err.message);
	}
}

async function toggleSectionDone(sec) {
	if (!state.session || !sec) return;
	const nextStatus = sec.status === "reviewed" ? "ready" : "reviewed";
	try {
		await api(`/api/sessions/${encodeURIComponent(state.sessionId)}/state`, {
			method: "POST",
			body: { sectionId: sec.id, status: nextStatus },
		});
		await loadSession(state.sessionId, { silent: true });

		if (nextStatus === "reviewed") {
			playSound("success");
			const updated = getActiveSection();
			const prompt = t("handoffPrompt")(
				state.sessionId,
				updated.id,
				updated.decidedCount,
				updated.proposalsCount,
				updated.needsReply,
			);
			const copied = await copyText(prompt);
			whisper(copied ? t("copiedWhisper") : t("saved"));
		} else {
			playSound("tick");
			whisper();
		}
	} catch (err) {
		toast(err.message);
	}
}

async function exportDecisions() {
	state.menuOpen = false;
	if (!state.sessionId) return;
	try {
		const res = await api(`/api/sessions/${encodeURIComponent(state.sessionId)}/export/decisions?lang=${encodeURIComponent(lang)}`, {
			method: "POST",
		});
		playSound("success");
		await copyText(res.markdown || "");
		toast(t("exportedDecisions"));
		render();
	} catch (err) {
		toast(err.message);
	}
}

function downloadSnapshot() {
	state.menuOpen = false;
	if (!state.sessionId) return;
	playSound("tick");
	window.location.href = `/api/sessions/${encodeURIComponent(state.sessionId)}/export/snapshot?lang=${encodeURIComponent(lang)}`;
	toast(t("downloadingSnapshot"));
	render();
}

function selectSection(sectionId) {
	const target = state.session?.sections?.find((s) => s.id === sectionId);
	if (!target || target.ready === false) return;
	if (state.activeSectionId === sectionId) return;
	state.activeSectionId = sectionId;
	state.focusedProposalIdx = -1;
	state.menuOpen = false;
	markSectionSeen(state.sessionId, target);
	if (IS_STATIC) {
		history.replaceState(null, "", `#${encodeURIComponent(state.sessionId)}/${encodeURIComponent(sectionId)}`);
	} else {
		history.replaceState(null, "", `/${encodeURIComponent(state.sessionId)}#${encodeURIComponent(sectionId)}`);
	}
	playSound("tick");
	render();
	window.scrollTo({ top: 0, behavior: "smooth" });
}

function openSession(slug) {
	state.activeSectionId = null;
	state.menuOpen = false;
	if (IS_STATIC) {
		history.pushState(null, "", `#${encodeURIComponent(slug)}`);
	} else {
		history.pushState(null, "", `/${encodeURIComponent(slug)}`);
	}
	loadSession(slug);
}

function goHome() {
	state.sessionId = null;
	state.session = null;
	state.activeSectionId = null;
	state.menuOpen = false;
	if (IS_STATIC) {
		history.pushState(null, "", "#");
	} else {
		history.pushState(null, "", "/");
	}
	document.title = t("boardTitle");
	loadSessionsList().then(() => render());
}

function resetStaticDemo() {
	state.menuOpen = false;
	if (!IS_STATIC) return;
	try {
		for (const s of state.sessions) {
			localStorage.removeItem(staticOverlayKey(s.id));
		}
		if (state.sessionId) localStorage.removeItem(staticOverlayKey(state.sessionId));
	} catch {}
	toast(t("demoResetDone"));
	if (state.sessionId) loadSession(state.sessionId);
	else loadSessionsList().then(() => render());
}

// ── Group Markdown Blocks Into Clean Paper Cards (Claude Prototype Ergonomics) ─

function groupSectionBlocks(blocks = []) {
	const groups = [];
	let currentCard = null;
	let seenHeading = false;

	const flushCard = () => {
		if (currentCard && currentCard.blocks.length > 0) {
			groups.push(currentCard);
		}
		currentCard = null;
	};

	for (const b of blocks) {
		if (b.type === "title") {
			flushCard();
			groups.push({ kind: "title", block: b });
			continue;
		}
		if (b.type === "hr") {
			flushCard();
			continue;
		}
		if (b.type === "heading" && b.level === 2) {
			flushCard();
			seenHeading = true;
			groups.push({ kind: "heading", block: b });
			currentCard = { kind: "card", id: b.id, label: b.text, blocks: [], explicitAnchor: false };
			continue;
		}
		if (b.type === "proposal") {
			flushCard();
			groups.push({ kind: "proposal", block: b });
			continue;
		}
		if (!seenHeading && b.type === "paragraph") {
			groups.push({ kind: "lede", block: b });
			continue;
		}
		if (!seenHeading && b.type === "metrics") {
			groups.push({ kind: "facts", block: b });
			continue;
		}

		// Attach block to current section card (or create a standalone card if before any ##)
		if (!currentCard) {
			currentCard = { kind: "card", id: b.id, label: b.label || b.id, blocks: [], explicitAnchor: true };
		} else if (!currentCard.explicitAnchor && b.id && !b.id.startsWith("b-") && !b.id.startsWith("h-")) {
			// Prefer explicit semantic anchor (e.g. <!-- #sync-topology-diagram -->) for card thread stability
			currentCard.id = b.id;
			currentCard.explicitAnchor = true;
		}
		currentCard.blocks.push(b);
	}

	flushCard();
	return groups;
}

// ── Renderers ─────────────────────────────────────────────────────────────────

function renderInnerBlock(b) {
	switch (b.type) {
		case "heading": {
			const tag = `h${Math.min(4, Math.max(3, b.level))}`;
			return `<${tag}>${renderInline(b.text)}</${tag}>`;
		}
		case "paragraph":
			return `<p>${renderInline(b.text)}</p>`;
		case "list": {
			const tag = b.ordered ? "ol" : "ul";
			return `<${tag}>${b.items.map((it) => `<li>${renderInline(it)}</li>`).join("")}</${tag}>`;
		}
		case "blockquote":
			return `<blockquote>${renderInline(b.text).replace(/\n/g, "<br>")}</blockquote>`;
		case "code":
			return `<pre class="rb-code"><code>${escapeHtml(b.code)}</code></pre>`;
		case "table": {
			const th = b.headers.map((h) => `<th>${renderInline(h)}</th>`).join("");
			const rows = b.rows.map((r) => `<tr>${r.map((c) => `<td>${renderInline(c)}</td>`).join("")}</tr>`).join("");
			return `<div class="rb-table-wrap"><table><thead><tr>${th}</tr></thead><tbody>${rows}</tbody></table></div>`;
		}
		case "metrics":
			return renderFactsStrip(b.items);
		case "callout":
			return `<div class="rb-callout rb-callout-${escapeHtml(b.tone)}">${b.title ? `<div class="rb-callout-title">${escapeHtml(b.title)}</div>` : ""}<div class="rb-callout-body">${renderInline(b.body).replace(/\n/g, "<br>")}</div></div>`;
		case "layers": {
			const html = b.entries
				.map((e) => {
					if (e.kind === "wire") {
						return `<div class="rb-wire">${escapeHtml(e.arrow)}${e.label ? ` <code>${escapeHtml(e.label)}</code>` : ""}</div>`;
					}
					const boxes = e.boxes
						.map(
							(bx) =>
								`<span class="rb-layer-box tone-${escapeHtml(bx.tone)}">${escapeHtml(bx.label)}${bx.meta ? `<small>${escapeHtml(bx.meta)}</small>` : ""}</span>`,
						)
						.join("");
					return `<div class="rb-layer">${e.name ? `<div class="rb-layer-name">${escapeHtml(e.name)}</div>` : ""}<div class="rb-layer-boxes">${boxes}</div></div>`;
				})
				.join("");
			return `<div class="rb-layers">${html}</div>`;
		}
		case "tree": {
			const lines = escapeHtml(b.text)
				.split("\n")
				.map((l) => l.replace(/(\s+#\s+.*)$/, "<em>$1</em>"))
				.join("\n");
			return `<pre class="rb-tree">${lines}</pre>`;
		}
		case "image": {
			let src = b.src;
			if (!/^(https?:|data:|\/)/i.test(src) && state.sessionId && !IS_STATIC) {
				src = `/api/sessions/${encodeURIComponent(state.sessionId)}/files/${src.replace(/^\.?\//, "")}`;
			}
			return `<figure class="rb-shot"><img src="${escapeHtml(src)}" alt="${escapeHtml(b.alt)}" loading="lazy" />${b.alt ? `<figcaption>${escapeHtml(b.alt)}</figcaption>` : ""}</figure>`;
		}
		case "html":
			return `<div class="rb-visual">${b.html}</div>`;
		default:
			return "";
	}
}

function renderFactsStrip(items = []) {
	return `<div class="rb-facts">${items
		.map((m) => {
			const valPart = m.delta ? `${escapeHtml(m.value || "")}（${escapeHtml(m.delta)}）` : escapeHtml(m.value || "");
			return `<span class="rb-fact tone-${escapeHtml(m.tone || "neutral")}">${m.label ? `<span class="rb-fact-label">${escapeHtml(m.label)}</span>` : ""}<b class="rb-fact-val">${valPart}</b></span>`;
		})
		.join("")}</div>`;
}

function renderThreadInner(sectionId, anchorId, anchorLabel, { alwaysOpen = false } = {}) {
	const key = `${sectionId}::${anchorId}`;
	const thread = state.session?.comments?.threads?.[key];
	const hasMessages = Boolean(thread?.messages?.length);
	const isResolved = thread?.status === "resolved";
	const expanded = !isResolved || state.expandedResolved.has(key) || state.openThreads.has(key);

	if (hasMessages && isResolved && !expanded) {
		return `<div class="rb-thread">
      <div class="rb-resolved-bar">
        <span>${t("resolved")} · ${thread.messages.length}</span>
        <div class="rb-resolved-actions">
          <button type="button" class="rb-link-btn" data-action="expand-thread" data-key="${escapeHtml(key)}">${t("show")}</button>
          <button type="button" class="rb-link-btn" data-action="reopen-thread" data-key="${escapeHtml(key)}">${t("reopen")}</button>
        </div>
      </div>
    </div>`;
	}

	const shown = alwaysOpen || hasMessages || state.openThreads.has(key);
	if (!shown) {
		return `<div class="rb-thread">
      <button type="button" class="rb-thread-toggle" data-action="open-thread" data-key="${escapeHtml(key)}">${t("addComment")}</button>
    </div>`;
	}

	const draft = state.drafts.get(key) || "";
	const resolveAction = hasMessages
		? `<button type="button" class="rb-thread-resolve rb-link-btn" data-action="${isResolved ? "reopen-thread" : "resolve-thread"}" data-key="${escapeHtml(key)}">${isResolved ? t("reopen") : t("resolve")}</button>`
		: "";
	const msgsHtml = hasMessages
		? `<div class="rb-msgs">${thread.messages
				.map(
					(m) =>
						`<div class="rb-msg rb-msg-${escapeHtml(m.author)}">${
							m.author === "human"
								? `<button type="button" class="rb-msg-del" data-action="delete-msg" data-key="${escapeHtml(key)}" data-msg="${escapeHtml(m.id)}">${t("delete")}</button>`
								: ""
						}<span class="rb-msg-who">${m.author === "agent" ? t("agent") : t("you")} · ${formatTime(m.createdAt)}</span>${renderInline(m.body).replace(/\n/g, "<br>")}</div>`,
				)
				.join("")}</div>`
		: "";

	const placeholder = alwaysOpen ? t("commentPropPlaceholder") : t("commentBlockPlaceholder");

	return `<div class="rb-thread">${resolveAction}${msgsHtml}<form class="rb-composer" data-composer-key="${escapeHtml(key)}" data-sec="${escapeHtml(sectionId)}" data-anchor="${escapeHtml(anchorId)}" data-label="${escapeHtml(anchorLabel)}"><textarea class="rb-textarea" rows="1" placeholder="${escapeHtml(placeholder)}" data-draft-key="${escapeHtml(key)}">${escapeHtml(draft)}</textarea><button type="submit" class="rb-send-btn${draft.trim() ? " is-ready" : ""}">${t("send")}</button></form></div>`;
}

function renderThreadHost(sectionId, anchorId, anchorLabel, { alwaysOpen = false } = {}) {
	return `<div data-thread-host="1" data-sec="${escapeHtml(sectionId)}" data-anchor="${escapeHtml(anchorId)}" data-label="${escapeHtml(anchorLabel)}" data-always-open="${alwaysOpen ? "1" : "0"}">${renderThreadInner(sectionId, anchorId, anchorLabel, { alwaysOpen })}</div>`;
}

function renderProposalCard(secId, block, pIdx) {
	const p = block.proposal;
	const selected = state.session?.votes?.votes?.[p.id]?.selected || [];
	const focused = pIdx === state.focusedProposalIdx;

	// Extract optional leading P1/P2 tag so it sits cleanly in indigo without duplicating
	const rawTitle = p.title || p.id;
	const tagMatch = rawTitle.match(/^(P\d+)\s*[.、:：\s]\s*(.+)$/i);
	const propTag = tagMatch ? tagMatch[1].toUpperCase() : `P${pIdx + 1}`;
	const cleanTitle = tagMatch ? tagMatch[2] : rawTitle;

	const dlRows =
		p.current || p.problem
			? `<dl class="rb-prop-dl">
          ${p.current ? `<dt>${t("current")}</dt><dd>${renderInline(p.current)}</dd>` : ""}
          ${p.problem ? `<dt>${t("problem")}</dt><dd>${renderInline(p.problem)}</dd>` : ""}
        </dl>`
			: "";

	const sep = lang === "zh" ? "：" : " — ";
	const optsHtml = p.options
		.map((o) => {
			const isSel = selected.includes(o.key);
			const isRec = (p.recommended || []).includes(o.key);
			const line = o.summary
				? `<strong class="rb-opt-lead">${renderInline(o.title)}</strong>${sep}${renderInline(o.summary)}`
				: renderInline(o.title);
			return `<button type="button" class="rb-opt${isSel ? " is-selected" : ""}" data-action="vote" data-prop="${escapeHtml(p.id)}" data-opt="${escapeHtml(o.key)}"><span class="rb-opt-key">${escapeHtml(o.key)}</span><span class="rb-opt-text">${line}${isRec ? ` <span class="rb-rec">${t("recommended")}</span>` : ""}</span></button>`;
		})
		.join("");

	return `<section class="rb-card rb-prop${focused ? " is-focused" : ""}" id="${escapeHtml(p.id)}" data-proposal-idx="${pIdx}">
    <h3 class="rb-prop-title"><span class="rb-prop-tag">${escapeHtml(propTag)}</span>${renderInline(cleanTitle)}</h3>
    ${dlRows}
    <div class="rb-opts">${optsHtml}</div>
    ${renderThreadHost(secId, p.id, block.label, { alwaysOpen: true })}
  </section>`;
}

function renderStepPills(session, activeSec) {
	return session.sections
		.map((s, idx) => {
			const planned = s.ready === false;
			const active = !planned && s.id === activeSec?.id;
			const done = !planned && (s.status === "reviewed" || s.status === "approved");
			const revised = isSectionUnreadRevised(session.id, s, activeSec?.id);
			return `<button type="button" class="rb-step${active ? " is-active" : ""}${done ? " is-done" : ""}${planned ? " is-planned" : ""}" ${planned ? "disabled" : ""} data-action="select-section" data-sec="${escapeHtml(s.id)}"${revised ? ` title="${escapeHtml(t("revisedTip"))}"` : ""}>
        <span>${idx + 1}. ${escapeHtml(s.title)}</span>
        ${revised ? `<span class="rb-step-dot" aria-label="${escapeHtml(t("revisedTip"))}"></span>` : ""}
        ${done ? `<span class="rb-step-check">✓</span>` : ""}
      </button>`;
		})
		.join("");
}

function renderSectionFooter(session, sec) {
	if (!sec) return "";
	const isDone = sec.status === "reviewed" || sec.status === "approved";
	const idx = session.sections.findIndex((s) => s.id === sec.id);
	const nextSec = session.sections.slice(idx + 1).find((s) => s.ready !== false) || null;
	return `<footer class="rb-foot">
    <button type="button" class="rb-done-btn${isDone ? " is-done" : ""}" data-action="toggle-done">${isDone ? t("reviewedBtn") : t("doneBtn")}</button>
    <span>${t("doneHint")}</span>
    ${nextSec ? `<button type="button" class="rb-next-link" data-action="select-section" data-sec="${escapeHtml(nextSec.id)}">${t("nextPrefix")}${escapeHtml(nextSec.title)} →</button>` : ""}
  </footer>`;
}

function renderOverflowMenu() {
	if (!state.menuOpen) return "";
	const curTheme = getTheme();
	const tn = t("themeNames");
	return `<div class="rb-menu">
    <div class="rb-theme-row" role="radiogroup" aria-label="${escapeHtml(t("themeLabel"))}">
      ${THEMES.map((th) => `<button type="button" class="rb-theme-opt${curTheme === th ? " is-active" : ""}" data-action="set-theme" data-theme="${th}">${escapeHtml(tn[th])}</button>`).join("")}
    </div>
    ${
			state.session
				? `<button type="button" class="rb-menu-item" data-action="open-cmd"><span>${t("cmdOpen")}</span><span class="rb-menu-sub">⌘K</span></button>
           <button type="button" class="rb-menu-item" data-action="export-decisions"><span>${t("exportDecisions")}</span><span class="rb-menu-sub">ADR</span></button>
           ${!IS_STATIC ? `<button type="button" class="rb-menu-item" data-action="download-snapshot"><span>${t("offlineSnapshot")}</span><span class="rb-menu-sub">.html</span></button>` : ""}
           <div class="rb-menu-sep"></div>`
				: ""
		}
    <button type="button" class="rb-menu-item" data-action="toggle-lang"><span>${t("switchLang")}</span><span class="rb-menu-sub">${t("langBadge")}</span></button>
    <button type="button" class="rb-menu-item" data-action="toggle-sound"><span>${t("soundLabel")}</span><span class="rb-menu-sub">${isSoundEnabled() ? t("soundStateOn") : t("soundStateOff")}</span></button>
    ${IS_STATIC ? `<button type="button" class="rb-menu-item" data-action="reset-demo"><span>${t("resetDemo")}</span></button>` : ""}
    ${
			state.session
				? `<div class="rb-menu-sep"></div>
           <button type="button" class="rb-menu-item" data-action="go-home"><span>${t("allSessions")}</span></button>`
				: ""
		}
  </div>`;
}

function renderCommandPalette() {
	if (!state.cmdOpen || !state.session) return "";
	const q = state.cmdQuery.trim().toLowerCase();
	const g = t("cmdGroups");
	const items = [];

	for (const [idx, sec] of state.session.sections.entries()) {
		if (sec.ready === false) continue;
		items.push({
			group: g.sections,
			label: `${idx + 1}. ${sec.title}`,
			sub: t("statusLabels")[sec.status] || sec.status,
			action: () => selectSection(sec.id),
		});
		for (const p of sec.parsed.proposals || []) {
			const sel = state.session.votes?.votes?.[p.id]?.selected || [];
			items.push({
				group: g.proposals,
				label: p.title || p.id,
				sub: sel.length ? sel.join(", ") : "—",
				action: () => {
					selectSection(sec.id);
					setTimeout(() => document.getElementById(p.id)?.scrollIntoView({ behavior: "smooth", block: "center" }), 60);
				},
			});
		}
	}

	const tn = t("themeNames");
	items.push(
		{ group: g.actions, label: t("exportDecisions"), sub: "ADR", action: exportDecisions },
		{ group: g.actions, label: t("offlineSnapshot"), sub: ".html", action: downloadSnapshot },
		{ group: g.actions, label: `${t("switchLang")} → ${t("langBadge")}`, sub: "ZH/EN", action: toggleLang },
		...THEMES.map((th) => ({
			group: g.actions,
			label: `${t("themeLabel")}: ${tn[th]}`,
			sub: th === getTheme() ? "✓" : "d",
			action: () => setTheme(th),
		})),
		{ group: g.actions, label: t("soundLabel"), sub: isSoundEnabled() ? t("soundStateOn") : t("soundStateOff"), action: toggleSound },
		{ group: g.actions, label: t("allSessions"), sub: "/", action: goHome },
	);

	const filtered = q
		? items.filter((it) => it.label.toLowerCase().includes(q) || it.group.toLowerCase().includes(q) || it.sub.toLowerCase().includes(q))
		: items;

	state._cmdFiltered = filtered;
	if (state.cmdIndex >= filtered.length) state.cmdIndex = Math.max(0, filtered.length - 1);

	let lastGroup = "";
	const listHtml = filtered
		.map((it, idx) => {
			const groupHdr = it.group !== lastGroup ? `<div class="rb-cmd-group">${escapeHtml(it.group)}</div>` : "";
			lastGroup = it.group;
			return `${groupHdr}<button type="button" class="rb-cmd-item${idx === state.cmdIndex ? " is-active" : ""}" data-cmd-idx="${idx}"><span>${escapeHtml(it.label)}</span><span class="rb-cmd-sub">${escapeHtml(it.sub)}</span></button>`;
		})
		.join("");

	return `<div class="rb-overlay" data-action="close-cmd">
    <div class="rb-cmd">
      <input class="rb-cmd-input" id="rb-cmd-input" type="text" placeholder="${escapeHtml(t("cmdPlaceholder"))}" value="${escapeHtml(state.cmdQuery)}" autocomplete="off" />
      <div class="rb-cmd-list">${listHtml || `<div style="padding:18px;text-align:center;color:var(--pk-fg-3)">${t("noMatches")}</div>`}</div>
    </div>
  </div>`;
}

function renderHome() {
	const rows =
		state.sessions.length > 0
			? `<div class="rb-session-list">${state.sessions
					.map(
						(s) => `
          <button type="button" class="rb-session-row" data-action="open-session" data-slug="${escapeHtml(s.id)}">
            <div>
              <div class="rb-session-title">${escapeHtml(s.title)}</div>
              ${s.subtitle ? `<div class="rb-session-sub">${escapeHtml(s.subtitle)}</div>` : ""}
            </div>
            <div class="rb-session-stats">
              <div>${s.summary.decidedProposals}/${s.summary.totalProposals} ${t("decided")}</div>
              <div style="color:var(--pk-fg-3)">${s.summary.sectionsCount} ${t("sections")}</div>
            </div>
          </button>`,
					)
					.join("")}</div>`
			: `<div class="rb-card" style="margin-top:18px">
          <div style="font-weight:600;margin-bottom:4px">${t("emptySessionsTitle")}</div>
          <div style="color:var(--pk-fg-2);font-size:14px">${t("emptySessionsBody")} <code>node scripts/cli.mjs init my-review</code></div>
        </div>`;

	appEl.innerHTML = `
    <header class="rb-top">
      <div class="rb-top-inner">
        <span class="rb-brand">${t("boardTitle")}</span>
        <div style="flex:1"></div>
        <div class="rb-top-right">
          <div class="rb-more-wrap">
            <button type="button" class="rb-icon-btn" data-action="toggle-menu" title="${escapeHtml(t("moreTitle"))}">${ICON_MORE}</button>
            ${renderOverflowMenu()}
          </div>
        </div>
      </div>
    </header>
    <main class="rb-main">
      <div class="rb-page">
        <h1 class="rb-doc-title">${t("sessionsHeading")}</h1>
        <p class="rb-lede">${t("sessionsSub")}</p>
        ${rows}
      </div>
    </main>
  `;
}

function render() {
	if (!state.session) {
		renderHome();
		return;
	}

	const session = state.session;
	const sec = getActiveSection();
	let propSeq = 0;

	const bodyHtml = sec
		? groupSectionBlocks(sec.parsed.blocks)
				.map((g) => {
					if (g.kind === "title") return `<h1 class="rb-doc-title">${renderInline(g.block.text)}</h1>`;
					if (g.kind === "lede") return `<p class="rb-lede">${renderInline(g.block.text)}</p>`;
					if (g.kind === "facts") return renderFactsStrip(g.block.items);
					if (g.kind === "heading") return `<h2 class="rb-sec-heading" id="${escapeHtml(g.block.id)}">${renderInline(g.block.text)}</h2>`;
					if (g.kind === "proposal") return renderProposalCard(sec.id, g.block, propSeq++);
					if (g.kind === "card") {
						return `<section class="rb-card" id="${escapeHtml(g.id)}">
              <div class="rb-card-body">${g.blocks.map(renderInnerBlock).join("\n")}</div>
              ${renderThreadHost(sec.id, g.id, g.label, { alwaysOpen: false })}
            </section>`;
					}
					return "";
				})
				.join("\n")
		: `<div class="rb-card"><div style="font-weight:600;margin-bottom:4px">${t("waitingTitle")}</div><div style="color:var(--pk-fg-2)">${t("waitingBody")}</div></div>`;

	appEl.innerHTML = `
    <header class="rb-top">
      <div class="rb-top-inner">
        <button type="button" class="rb-brand" data-action="go-home" title="${escapeHtml(t("allSessions"))}">${escapeHtml(session.board.title || session.id)}</button>
        <div class="rb-steps-scroll">
          <nav class="rb-steps" id="rb-steps">${renderStepPills(session, sec)}</nav>
        </div>
        <div class="rb-top-right">
          <span class="rb-whisper" id="rb-whisper"></span>
          <div class="rb-more-wrap">
            <button type="button" class="rb-icon-btn" data-action="toggle-menu" title="${escapeHtml(t("moreTitle"))}">${ICON_MORE}</button>
            ${renderOverflowMenu()}
          </div>
        </div>
      </div>
    </header>
    <main class="rb-main">
      <div class="rb-page">
        ${bodyHtml}
        <div id="rb-foot-host">${renderSectionFooter(session, sec)}</div>
      </div>
    </main>
    ${renderCommandPalette()}
  `;

	wireExplorers();

	if (state.cmdOpen) {
		const inp = document.getElementById("rb-cmd-input");
		if (inp) {
			inp.focus();
			inp.setSelectionRange(inp.value.length, inp.value.length);
		}
	}
}

function wireExplorers() {
	document.querySelectorAll(".rb-explorer, .explorer").forEach((ex) => {
		const buttons = [...ex.querySelectorAll("[data-pick]")];
		const panels = [...ex.querySelectorAll("[data-show]")];
		if (!buttons.length) return;
		const pick = (key) => {
			buttons.forEach((b) => b.classList.toggle("on", b.dataset.pick === key));
			panels.forEach((p) => (p.hidden = p.dataset.show !== key));
		};
		const active = buttons.find((b) => b.classList.contains("on")) || buttons[0];
		pick(active.dataset.pick);
	});
}

function renderPreservingFocus() {
	const active = document.activeElement;
	const draftKey = active?.dataset?.draftKey;
	const selStart = active?.selectionStart;
	const selEnd = active?.selectionEnd;
	render();
	if (draftKey) {
		const el = document.querySelector(`textarea[data-draft-key="${CSS.escape(draftKey)}"]`);
		if (el) {
			el.focus();
			if (typeof selStart === "number") el.setSelectionRange(selStart, selEnd);
		}
	}
}

// ── Event Delegation ──────────────────────────────────────────────────────────

document.addEventListener("click", (e) => {
	if (state.menuOpen && !e.target.closest(".rb-more-wrap")) {
		state.menuOpen = false;
		render();
	}
});

appEl.addEventListener("click", (e) => {
	const pickBtn = e.target.closest("[data-pick]");
	if (pickBtn) {
		const ex = pickBtn.closest(".rb-explorer, .explorer");
		if (ex) {
			const key = pickBtn.dataset.pick;
			ex.querySelectorAll("[data-pick]").forEach((b) => b.classList.toggle("on", b.dataset.pick === key));
			ex.querySelectorAll("[data-show]").forEach((p) => (p.hidden = p.dataset.show !== key));
			playSound("tick");
			return;
		}
	}

	const cmdBtn = e.target.closest("[data-cmd-idx]");
	if (cmdBtn) {
		e.stopPropagation();
		const idx = Number(cmdBtn.dataset.cmdIdx);
		const item = state._cmdFiltered?.[idx];
		state.cmdOpen = false;
		state.cmdQuery = "";
		render();
		item?.action?.();
		return;
	}

	const btn = e.target.closest("[data-action]");
	if (!btn) {
		if (e.target.closest(".rb-menu") || e.target.closest(".rb-cmd")) {
			e.stopPropagation();
		}
		return;
	}

	// Clicking inside the command palette body should not trigger backdrop close-cmd
	if (btn.dataset.action === "close-cmd" && e.target.closest(".rb-cmd")) {
		return;
	}

	if (e.target.closest(".rb-more-wrap")) {
		e.stopPropagation();
	}

	const action = btn.dataset.action;

	switch (action) {
		case "go-home":
			goHome();
			break;
		case "open-session":
			openSession(btn.dataset.slug);
			break;
		case "select-section":
			selectSection(btn.dataset.sec);
			break;
		case "toggle-menu":
			e.stopPropagation();
			state.menuOpen = !state.menuOpen;
			render();
			break;
		case "set-theme":
			setTheme(btn.dataset.theme);
			break;
		case "toggle-sound":
			toggleSound();
			break;
		case "toggle-lang":
			toggleLang();
			break;
		case "open-cmd":
			state.menuOpen = false;
			state.cmdOpen = true;
			state.cmdQuery = "";
			state.cmdIndex = 0;
			render();
			break;
		case "close-cmd":
			state.cmdOpen = false;
			render();
			break;
		case "export-decisions":
			exportDecisions();
			break;
		case "download-snapshot":
			downloadSnapshot();
			break;
		case "reset-demo":
			resetStaticDemo();
			break;
		case "toggle-done":
			toggleSectionDone(getActiveSection());
			break;
		case "vote": {
			const sec = getActiveSection();
			const prop = sec?.parsed?.proposals?.find((p) => p.id === btn.dataset.prop);
			if (prop) toggleVote(prop, btn.dataset.opt);
			break;
		}
		case "open-thread": {
			const key = btn.dataset.key;
			state.openThreads.add(key);
			state.expandedResolved.add(key);
			patchLiveUpdates();
			document.querySelector(`textarea[data-draft-key="${CSS.escape(key)}"]`)?.focus();
			break;
		}
		case "resolve-thread":
			state.expandedResolved.delete(btn.dataset.key);
			state.openThreads.delete(btn.dataset.key);
			patchThread(btn.dataset.key, { status: "resolved" });
			break;
		case "reopen-thread":
			state.expandedResolved.add(btn.dataset.key);
			patchThread(btn.dataset.key, { status: "open" });
			break;
		case "expand-thread":
			state.expandedResolved.add(btn.dataset.key);
			patchLiveUpdates();
			break;
		case "delete-msg":
			patchThread(btn.dataset.key, { deleteMessageId: btn.dataset.msg });
			break;
	}
});

appEl.addEventListener("input", (e) => {
	const ta = e.target.closest("textarea[data-draft-key]");
	if (ta) {
		state.drafts.set(ta.dataset.draftKey, ta.value);
		ta.style.height = "auto";
		ta.style.height = `${Math.min(180, Math.max(36, ta.scrollHeight))}px`;
		const sendBtn = ta.closest("form")?.querySelector(".rb-send-btn");
		if (sendBtn) sendBtn.classList.toggle("is-ready", Boolean(ta.value.trim()));
		return;
	}
	if (e.target.id === "rb-cmd-input") {
		state.cmdQuery = e.target.value;
		state.cmdIndex = 0;
		render();
	}
});

appEl.addEventListener("submit", (e) => {
	const form = e.target.closest("form[data-composer-key]");
	if (!form) return;
	e.preventDefault();
	const key = form.dataset.composerKey;
	const text = state.drafts.get(key) ?? form.querySelector("textarea")?.value ?? "";
	submitComment(form.dataset.sec, form.dataset.anchor, form.dataset.label, text);
});

appEl.addEventListener("keydown", (e) => {
	const ta = e.target.closest("textarea[data-draft-key]");
	if (ta && (e.metaKey || e.ctrlKey) && e.key === "Enter") {
		e.preventDefault();
		ta.closest("form")?.requestSubmit();
	}
});

// ── Keyboard Shortcuts (Invisible Power) ──────────────────────────────────────

window.addEventListener("keydown", (e) => {
	if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
		if (!state.session) return;
		e.preventDefault();
		state.menuOpen = false;
		state.cmdOpen = !state.cmdOpen;
		state.cmdQuery = "";
		state.cmdIndex = 0;
		render();
		return;
	}

	if (state.cmdOpen) {
		const list = state._cmdFiltered || [];
		if (e.key === "Escape") {
			state.cmdOpen = false;
			render();
		} else if (e.key === "ArrowDown") {
			e.preventDefault();
			state.cmdIndex = list.length ? (state.cmdIndex + 1) % list.length : 0;
			render();
		} else if (e.key === "ArrowUp") {
			e.preventDefault();
			state.cmdIndex = list.length ? (state.cmdIndex - 1 + list.length) % list.length : 0;
			render();
		} else if (e.key === "Enter" && list[state.cmdIndex]) {
			e.preventDefault();
			const act = list[state.cmdIndex].action;
			state.cmdOpen = false;
			state.cmdQuery = "";
			render();
			act?.();
		}
		return;
	}

	const inInput = ["INPUT", "TEXTAREA", "SELECT"].includes(document.activeElement?.tagName);
	if (e.key === "Escape" && state.menuOpen) {
		state.menuOpen = false;
		render();
		return;
	}
	if (inInput || e.metaKey || e.ctrlKey || e.altKey) return;

	if (e.key === "d") {
		cycleTheme();
		return;
	}
	if (e.key === "m") {
		toggleSound();
		return;
	}

	const sec = getActiveSection();
	const props = sec?.parsed?.proposals || [];
	if (!props.length) return;

	if (e.key === "j" || e.key === "k") {
		e.preventDefault();
		const dir = e.key === "j" ? 1 : -1;
		state.focusedProposalIdx =
			state.focusedProposalIdx < 0
				? dir > 0
					? 0
					: props.length - 1
				: (state.focusedProposalIdx + dir + props.length) % props.length;
		document.querySelectorAll("[data-proposal-idx]").forEach((el) => {
			el.classList.toggle("is-focused", Number(el.dataset.proposalIdx) === state.focusedProposalIdx);
		});
		const el = document.querySelector(`[data-proposal-idx="${state.focusedProposalIdx}"]`);
		el?.scrollIntoView({ behavior: "smooth", block: "center" });
		playSound("tick");
		return;
	}

	if (state.focusedProposalIdx >= 0 && props[state.focusedProposalIdx]) {
		const p = props[state.focusedProposalIdx];
		if (/^[1-5]$/.test(e.key)) {
			const opt = p.options[Number(e.key) - 1];
			if (opt) toggleVote(p, opt.key);
		} else if (e.key === "c") {
			e.preventDefault();
			const key = `${sec.id}::${p.id}`;
			document.querySelector(`textarea[data-draft-key="${CSS.escape(key)}"]`)?.focus();
		}
	}
});

// ── Live Sync (SSE + Gentle Fallback) ─────────────────────────────────────────

function connectLiveSync() {
	if (IS_STATIC) return;
	let fallbackTimer = null;

	const refreshNow = () => {
		if (state.sessionId) loadSession(state.sessionId, { silent: true }).catch(() => {});
		else loadSessionsList().then(() => render()).catch(() => {});
	};

	const startFallback = () => {
		if (fallbackTimer) return;
		fallbackTimer = setInterval(refreshNow, 3500);
	};

	try {
		const es = new EventSource("/api/events");
		es.addEventListener("connected", () => {
			if (fallbackTimer) {
				clearInterval(fallbackTimer);
				fallbackTimer = null;
			}
		});
		es.addEventListener("change", (ev) => {
			try {
				const data = JSON.parse(ev.data || "{}");
				if (state.sessionId && Array.isArray(data.sessions) && data.sessions.length > 0 && !data.sessions.includes(state.sessionId)) {
					return;
				}
			} catch {}
			refreshNow();
		});
		es.onerror = () => startFallback();
	} catch {
		startFallback();
	}
}

// ── Boot ──────────────────────────────────────────────────────────────────────

async function boot() {
	await loadSessionsList();
	if (IS_STATIC) {
		const rawHash = decodeURIComponent(location.hash.replace(/^#\/?/, ""));
		const slugFromHash = rawHash.split("/")[0];
		if (slugFromHash && state.sessions.some((s) => s.id === slugFromHash)) {
			await loadSession(slugFromHash);
		} else if (!rawHash && state.sessions.length > 0) {
			const first = state.sessions[0].id;
			history.replaceState(null, "", `#${encodeURIComponent(first)}`);
			await loadSession(first);
		} else {
			render();
		}
		return;
	}

	const pathSlug = decodeURIComponent(location.pathname.replace(/^\/+|\/+$/g, ""));

	if (pathSlug && state.sessions.some((s) => s.id === pathSlug)) {
		await loadSession(pathSlug);
	} else if (!pathSlug && state.sessions.length === 1) {
		const only = state.sessions[0].id;
		history.replaceState(null, "", `/${encodeURIComponent(only)}`);
		await loadSession(only);
	} else {
		render();
	}

	connectLiveSync();
}

window.addEventListener("popstate", () => boot());
boot();
