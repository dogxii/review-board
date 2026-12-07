import { escapeHtml, parseSectionMarkdown, renderInline } from "./parser.mjs";
import { isSoundEnabled, playSound, setSoundEnabled } from "./sounds.mjs";

const appEl = document.getElementById("app");
const toastsEl = document.getElementById("toasts");

// ── Bilingual UI Copy (auto-detected, toggleable in ⌘K) ───────────────────────

const DICT = {
	zh: {
		boardTitle: "评审板",
		sessionsHeading: "评审列表",
		sessionsSub: "当前工作区的本地架构与决策评审。",
		emptySessionsTitle: "还没有评审会话",
		emptySessionsBody: "让 Agent 初始化一个评审板，或运行",
		waitingTitle: "等待写入章节",
		waitingBody: "sections/ 目录下暂无内容，Agent 写入后会自动出现。",
		decided: "已拍板",
		openNotes: "未解决评论",
		sections: "章节",
		planned: "待写",
		exportDecisions: "导出决策记录 decisions.md",
		offlineSnapshot: "下载离线 HTML 快照",
		saved: "已保存",
		recommended: "推荐",
		selected: "已选",
		singleChoice: "单选",
		multiSelect: "多选",
		current: "现状",
		problem: "问题",
		you: "你",
		agent: "Agent",
		send: "发送",
		delete: "删除",
		resolve: "解决",
		reopen: "重开",
		show: "展开",
		resolved: "已解决",
		comment: "评论",
		commentPropPlaceholder: "意见、补充或别的方案… (⌘↩)",
		commentBlockPlaceholder: "写一条评论… (⌘↩)",
		doneTitle: "这块看完了？",
		reviewedTitle: "已标记看完 — 可回终端告知 Agent",
		doneBtn: "这块看完了 · 复制给 Agent",
		reviewedBtn: "✓ 这块看完了",
		nextPrefix: "下一块：",
		cmdPlaceholder: "跳转到章节、提议或操作…",
		cmdGroups: { sections: "章节", proposals: "提议", actions: "操作" },
		cmdTitle: "命令面板 (⌘K)",
		soundTitle: "触感微音效 (m)",
		themeTitle: "切换亮暗主题 (d)",
		langTitle: "切换中英文",
		liveTooltip: "实时同步中 (SSE)",
		pollTooltip: "轮询同步中",
		revLabel: (n) => `第 ${n} 版`,
		noMatches: "没有匹配项",
		switchLang: "切换语言 → English",
		switchThemeLight: "切换到亮色模式",
		switchThemeDark: "切换到暗色模式",
		soundOn: "已开启触感微音效",
		soundOff: "已静音",
		enableSound: "开启触感微音效",
		muteSound: "静音触感微音效",
		allSessions: "全部评审会话",
		copiedHandoff: "已标记看完 · 交接提示已复制",
		markedOpen: "已恢复为待评审",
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
		waitingTitle: "Waiting for sections",
		waitingBody: "No Markdown files in sections/ yet. They appear live as your agent writes them.",
		decided: "Decided",
		openNotes: "Open notes",
		sections: "sections",
		planned: "Planned",
		exportDecisions: "Export decisions.md",
		offlineSnapshot: "Offline HTML snapshot",
		saved: "Saved",
		recommended: "Recommended",
		selected: "Selected",
		singleChoice: "Single choice",
		multiSelect: "Multi-select",
		current: "Current",
		problem: "Problem",
		you: "You",
		agent: "Agent",
		send: "Send",
		delete: "Delete",
		resolve: "Resolve",
		reopen: "Reopen",
		show: "Show",
		resolved: "Resolved",
		comment: "Comment",
		commentPropPlaceholder: "Notes, caveats, or another idea… (⌘↩)",
		commentBlockPlaceholder: "Add a comment… (⌘↩)",
		doneTitle: "Done with this section?",
		reviewedTitle: "Reviewed — ready for agent",
		doneBtn: "Done · Copy for Agent",
		reviewedBtn: "✓ Reviewed",
		nextPrefix: "Next: ",
		cmdPlaceholder: "Jump to section, proposal, or action…",
		cmdGroups: { sections: "Sections", proposals: "Proposals", actions: "Actions" },
		cmdTitle: "Command palette (⌘K)",
		soundTitle: "Tactile sound (m)",
		themeTitle: "Toggle theme (d)",
		langTitle: "Switch language",
		liveTooltip: "Live SSE sync",
		pollTooltip: "Polling sync",
		revLabel: (n) => `rev ${n}`,
		noMatches: "No matches",
		switchLang: "Switch language → 中文",
		switchThemeLight: "Switch to Light mode",
		switchThemeDark: "Switch to Dark mode",
		soundOn: "Tactile sound on",
		soundOff: "Sound muted",
		enableSound: "Enable tactile sounds",
		muteSound: "Mute tactile sounds",
		allSessions: "All sessions",
		copiedHandoff: "Marked reviewed · Agent prompt copied",
		markedOpen: "Marked open for review",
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

async function toggleLang() {
	lang = lang === "zh" ? "en" : "zh";
	manualLangOverride = true;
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

const ICONS = {
	menu: `<svg width="16" height="16" viewBox="0 0 16 16" fill="none"><path d="M2.5 4.5h11M2.5 8h11M2.5 11.5h11" stroke="currentColor" stroke-width="1.4" stroke-linecap="round"/></svg>`,
	search: `<svg width="14" height="14" viewBox="0 0 16 16" fill="none"><circle cx="7.2" cy="7.2" r="4.7" stroke="currentColor" stroke-width="1.4"/><path d="M10.8 10.8l3 3" stroke="currentColor" stroke-width="1.4" stroke-linecap="round"/></svg>`,
	sun: `<svg width="15" height="15" viewBox="0 0 16 16" fill="none"><circle cx="8" cy="8" r="3" stroke="currentColor" stroke-width="1.4"/><path d="M8 1.5v1.6M8 12.9v1.6M1.5 8h1.6M12.9 8h1.6M3.4 3.4l1.1 1.1M11.5 11.5l1.1 1.1M12.6 3.4l-1.1 1.1M4.5 11.5l-1.1 1.1" stroke="currentColor" stroke-width="1.4" stroke-linecap="round"/></svg>`,
	moon: `<svg width="15" height="15" viewBox="0 0 16 16" fill="none"><path d="M13 9.7A5.2 5.2 0 0 1 6.3 3a5.4 5.4 0 1 0 6.7 6.7Z" stroke="currentColor" stroke-width="1.4" stroke-linejoin="round"/></svg>`,
	soundOn: `<svg width="15" height="15" viewBox="0 0 16 16" fill="none"><path d="M3 6.2h2.6L9 3.4v9.2L5.6 9.8H3V6.2Z" stroke="currentColor" stroke-width="1.35" stroke-linejoin="round"/><path d="M11.3 5.7a3.2 3.2 0 0 1 0 4.6M13 4a5.6 5.6 0 0 1 0 8" stroke="currentColor" stroke-width="1.35" stroke-linecap="round"/></svg>`,
	soundOff: `<svg width="15" height="15" viewBox="0 0 16 16" fill="none"><path d="M3 6.2h2.6L9 3.4v9.2L5.6 9.8H3V6.2Z" stroke="currentColor" stroke-width="1.35" stroke-linejoin="round"/><path d="M11.5 6.2l3 3.6M14.5 6.2l-3 3.6" stroke="currentColor" stroke-width="1.35" stroke-linecap="round"/></svg>`,
	comment: `<svg width="14" height="14" viewBox="0 0 16 16" fill="none"><path d="M3 3.5h10a1 1 0 0 1 1 1v6.2a1 1 0 0 1-1 1H6.3L3.2 14v-2.3H3a1 1 0 0 1-1-1V4.5a1 1 0 0 1 1-1Z" stroke="currentColor" stroke-width="1.35" stroke-linejoin="round"/></svg>`,
	check: `<svg width="14" height="14" viewBox="0 0 16 16" fill="none"><path d="M3.2 8.4l3.1 3.1L13 4.8" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg>`,
	download: `<svg width="14" height="14" viewBox="0 0 16 16" fill="none"><path d="M8 2.5v7.8M5 7.7l3 3 3-3M2.8 12.8h10.4" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"/></svg>`,
	copy: `<svg width="14" height="14" viewBox="0 0 16 16" fill="none"><rect x="5.2" y="5.2" width="8.3" height="8.3" rx="1.8" stroke="currentColor" stroke-width="1.35"/><path d="M10.8 5.2V3.8A1.3 1.3 0 0 0 9.5 2.5H3.8a1.3 1.3 0 0 0-1.3 1.3v5.7a1.3 1.3 0 0 0 1.3 1.3h1.4" stroke="currentColor" stroke-width="1.35"/></svg>`,
};

const state = {
	sessions: [],
	sessionId: null,
	session: null,
	activeSectionId: null,
	openComposers: new Set(),
	drafts: new Map(),
	expandedResolved: new Set(),
	focusedProposalIdx: -1,
	drawerOpen: false,
	cmdOpen: false,
	cmdQuery: "",
	cmdIndex: 0,
	liveConnected: false,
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
	const el = document.getElementById("rb-sync-whisper");
	if (!el) return;
	el.textContent = text;
	el.classList.add("is-shown");
	clearTimeout(whisperTimer);
	whisperTimer = setTimeout(() => el.classList.remove("is-shown"), 2000);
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

function isDark() {
	return document.documentElement.classList.contains("dark");
}

function toggleTheme() {
	const next = !isDark();
	document.documentElement.classList.toggle("dark", next);
	try {
		localStorage.setItem("rb-theme", next ? "dark" : "light");
	} catch {}
	playSound(next ? "toggleOff" : "toggleOn");
	render();
}

function toggleSound() {
	const next = !isSoundEnabled();
	setSoundEnabled(next);
	toast(next ? t("soundOn") : t("soundOff"));
	render();
}

// ── API Layer ─────────────────────────────────────────────────────────────────

async function api(path, opts = {}) {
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
					newlyArrived.push({ label: th.anchorLabel || th.anchorId, sectionId: th.sectionId });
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
		const dot = document.querySelector(".rb-live-dot");
		if (dot) {
			dot.classList.add("is-pulse");
			setTimeout(() => dot.classList.remove("is-pulse"), 450);
		}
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
	// For single-language sessions, align UI chrome automatically to the document's language to prevent mixed-language UI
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
		state.openComposers.clear();
		state.focusedProposalIdx = -1;
	}
	detectNewAgentReplies(session);

	const hashSec = location.hash ? decodeURIComponent(location.hash.slice(1)) : null;
	if (!state.activeSectionId || switching || !session.sections.some((s) => s.id === state.activeSectionId && s.ready !== false)) {
		if (hashSec && session.sections.some((s) => s.id === hashSec && s.ready !== false)) {
			state.activeSectionId = hashSec;
		} else {
			state.activeSectionId = (session.sections.find((s) => s.ready !== false) || session.sections[0])?.id || null;
		}
	}
	document.title = `${session.board.title || session.id} — ${t("boardTitle")}`;

	const nextSec = getActiveSection();
	if (silent && !switching && prevSecId === nextSec?.id && prevMarkdown === nextSec?.markdown) {
		// Surgical update: patch nav, votes, threads & footer without wiping the reading column!
		patchLiveUpdates();
	} else if (silent) {
		renderPreservingFocus();
	} else {
		render();
	}
}

/**
 * Surgical live DOM patch: updates nav, progress, vote highlights, and unfocused comment threads
 * without touching SVG diagrams, scroll position, or active textareas.
 */
function patchLiveUpdates() {
	const session = state.session;
	const sec = getActiveSection();
	if (!session || !sec) return;

	// 1. Sidebar progress numbers
	const progDecided = document.getElementById("rb-prog-decided");
	const progNotes = document.getElementById("rb-prog-notes");
	if (progDecided) progDecided.textContent = `${session.summary.decidedProposals}/${session.summary.totalProposals}`;
	if (progNotes) progNotes.textContent = String(session.summary.openThreads);

	// 2. Sidebar nav items
	const nav = document.getElementById("rb-nav-list");
	if (nav) {
		nav.innerHTML = `<div class="rb-fluid-pill" id="rb-fluid-pill"></div>${renderNavItems(session, sec)}`;
		attachFluidHover();
	}

	// 3. Proposal vote selection highlights
	const voteMap = session.votes?.votes || {};
	for (const prop of sec.parsed?.proposals || []) {
		const card = document.getElementById(prop.id);
		if (!card) continue;
		const selected = voteMap[prop.id]?.selected || [];
		card.classList.toggle("is-decided", selected.length > 0);
		card.querySelectorAll(".rb-opt[data-opt]").forEach((optBtn) => {
			const isSel = selected.includes(optBtn.dataset.opt);
			optBtn.classList.toggle("is-selected", isSel);
			const head = optBtn.querySelector(".rb-opt-head");
			if (head) {
				let chosen = head.querySelector(".rb-chosen");
				if (isSel && !chosen) {
					chosen = document.createElement("span");
					chosen.className = "rb-chosen";
					chosen.textContent = t("selected");
					head.appendChild(chosen);
				} else if (!isSel && chosen) {
					chosen.remove();
				}
			}
		});
	}

	// 4. Thread hosts (skip any host where the user is actively typing!)
	document.querySelectorAll("[data-thread-host]").forEach((host) => {
		if (host.contains(document.activeElement)) return;
		const secId = host.dataset.sec;
		const anchorId = host.dataset.anchor;
		const label = host.dataset.label || anchorId;
		const embedded = host.dataset.embedded === "1";
		host.innerHTML = renderThreadInner(secId, anchorId, label, { embedded });
	});

	// 5. Section footer
	const footerHost = document.getElementById("rb-section-footer-host");
	if (footerHost) {
		footerHost.innerHTML = renderSectionFooter(session, sec);
	}
}

// ── Actions ───────────────────────────────────────────────────────────────────

async function toggleVote(proposal, optionKey) {
	if (!state.session) return;
	const sec = getActiveSection();
	const voteMap = state.session.votes?.votes || {};
	const current = Array.isArray(voteMap[proposal.id]?.selected) ? [...voteMap[proposal.id].selected] : [];
	let next;
	if (proposal.select === "multi") {
		next = current.includes(optionKey) ? current.filter((k) => k !== optionKey) : [...current, optionKey];
	} else {
		next = current.includes(optionKey) ? [] : [optionKey];
	}

	// Optimistic surgical update (zero flicker)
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
		toast(`Vote failed: ${err.message}`);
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
		// Force update even if focus was inside the form we just submitted
		document.activeElement?.blur?.();
		await loadSession(state.sessionId, { silent: true });
	} catch (err) {
		state.drafts.set(key, trimmed);
		state.openComposers.add(key);
		toast(`Comment failed: ${err.message}`);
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
		toast(`Update failed: ${err.message}`);
	}
}

async function markSectionDoneAndCopy(sec) {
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
			toast(copied ? t("copiedHandoff") : t("reviewedBtn"));
		} else {
			playSound("tick");
			toast(t("markedOpen"));
		}
	} catch (err) {
		toast(`Failed: ${err.message}`);
	}
}

async function exportDecisions() {
	if (!state.sessionId) return;
	try {
		const res = await api(`/api/sessions/${encodeURIComponent(state.sessionId)}/export/decisions?lang=${encodeURIComponent(lang)}`, {
			method: "POST",
		});
		playSound("success");
		await copyText(res.markdown || "");
		toast(t("exportedDecisions"));
	} catch (err) {
		toast(`Export failed: ${err.message}`);
	}
}

function downloadSnapshot() {
	if (!state.sessionId) return;
	playSound("tick");
	window.location.href = `/api/sessions/${encodeURIComponent(state.sessionId)}/export/snapshot?lang=${encodeURIComponent(lang)}`;
	toast(t("downloadingSnapshot"));
}

function selectSection(sectionId) {
	const target = state.session?.sections?.find((s) => s.id === sectionId);
	if (!target || target.ready === false) return;
	if (state.activeSectionId === sectionId) {
		state.drawerOpen = false;
		render();
		return;
	}
	state.activeSectionId = sectionId;
	state.focusedProposalIdx = -1;
	state.drawerOpen = false;
	history.replaceState(null, "", `/${encodeURIComponent(state.sessionId)}#${encodeURIComponent(sectionId)}`);
	playSound("tick");
	render();
	window.scrollTo({ top: 0, behavior: "smooth" });
}

function openSession(slug) {
	state.activeSectionId = null;
	history.pushState(null, "", `/${encodeURIComponent(slug)}`);
	loadSession(slug);
}

function goHome() {
	state.sessionId = null;
	state.session = null;
	state.activeSectionId = null;
	history.pushState(null, "", "/");
	document.title = t("boardTitle");
	loadSessionsList().then(() => render());
}

// ── Renderers ─────────────────────────────────────────────────────────────────

function renderThreadInner(sectionId, anchorId, anchorLabel, { embedded = false } = {}) {
	const key = `${sectionId}::${anchorId}`;
	const thread = state.session?.comments?.threads?.[key];
	const hasMessages = Boolean(thread?.messages?.length);
	// Proposals always show the compact composer (0-click to comment!); regular blocks show when opened or has messages
	const showThread = embedded || hasMessages || state.openComposers.has(key);
	if (!showThread) return "";

	const isResolved = thread?.status === "resolved";
	const expanded = !isResolved || state.expandedResolved.has(key) || state.openComposers.has(key);
	const draft = state.drafts.get(key) || "";

	if (hasMessages && isResolved && !expanded) {
		return `
      <div class="rb-thread${embedded ? " is-embedded" : ""} is-resolved" data-thread="${escapeHtml(key)}">
        <div class="rb-thread-bar">
          <span>${t("resolved")} · ${thread.messages.length}</span>
          <div class="rb-thread-bar-actions">
            <button type="button" class="rb-btn rb-btn-ghost" style="height:24px;padding:0 8px;font-size:12px" data-action="expand-thread" data-key="${escapeHtml(key)}">${t("show")}</button>
            <button type="button" class="rb-btn rb-btn-ghost" style="height:24px;padding:0 8px;font-size:12px" data-action="reopen-thread" data-key="${escapeHtml(key)}">${t("reopen")}</button>
          </div>
        </div>
      </div>`;
	}

	const barHtml = hasMessages
		? `<div class="rb-thread-bar">
        <span>${isResolved ? t("resolved") : `${thread.messages.length}`}</span>
        <div class="rb-thread-bar-actions">
          <button type="button" class="rb-btn rb-btn-ghost" style="height:24px;padding:0 8px;font-size:12px" data-action="${isResolved ? "reopen-thread" : "resolve-thread"}" data-key="${escapeHtml(key)}">${isResolved ? t("reopen") : t("resolve")}</button>
        </div>
      </div>`
		: "";

	const msgsHtml = hasMessages
		? `<div class="rb-msgs">${thread.messages
				.map(
					(m) => `
      <div class="rb-msg rb-msg-${escapeHtml(m.author)}">
        <div class="rb-msg-meta">
          <span class="rb-msg-author">${m.author === "agent" ? t("agent") : t("you")}</span>
          <div style="display:flex;align-items:center;gap:8px">
            <span class="rb-msg-time">${formatTime(m.createdAt)}</span>
            ${
							m.author === "human"
								? `<button type="button" class="rb-hint" style="font-size:11px" data-action="delete-msg" data-key="${escapeHtml(key)}" data-msg="${escapeHtml(m.id)}">${t("delete")}</button>`
								: ""
						}
          </div>
        </div>
        <div class="rb-msg-body">${renderInline(m.body).replace(/\n/g, "<br>")}</div>
      </div>`,
				)
				.join("")}</div>`
		: "";

	const placeholder = embedded ? t("commentPropPlaceholder") : t("commentBlockPlaceholder");
	const composerHtml = `<form class="rb-composer" data-composer-key="${escapeHtml(key)}" data-sec="${escapeHtml(sectionId)}" data-anchor="${escapeHtml(anchorId)}" data-label="${escapeHtml(anchorLabel)}">
      <textarea class="rb-textarea" rows="1" placeholder="${escapeHtml(placeholder)}" data-draft-key="${escapeHtml(key)}">${escapeHtml(draft)}</textarea>
      <button type="submit" class="rb-btn rb-btn-primary rb-composer-send">${t("send")}</button>
    </form>`;

	return `<div class="rb-thread${embedded ? " is-embedded" : ""}${isResolved ? " is-resolved" : ""}" data-thread="${escapeHtml(key)}">${barHtml}${msgsHtml}${composerHtml}</div>`;
}

function renderThreadHost(sectionId, anchorId, anchorLabel, { embedded = false } = {}) {
	return `<div data-thread-host="1" data-sec="${escapeHtml(sectionId)}" data-anchor="${escapeHtml(anchorId)}" data-label="${escapeHtml(anchorLabel)}" data-embedded="${embedded ? "1" : "0"}">${renderThreadInner(sectionId, anchorId, anchorLabel, { embedded })}</div>`;
}

function renderBlock(secId, block, proposalCounter) {
	if (block.type === "title") {
		return `<h1 class="rb-doc-title">${renderInline(block.text)}</h1>`;
	}
	if (block.type === "hr") {
		return `<hr class="rb-hr" />`;
	}

	const key = `${secId}::${block.id}`;
	const thread = state.session?.comments?.threads?.[key];
	const count = thread?.messages?.length || 0;
	const triggerBtn = `<button type="button" class="rb-block-trigger${count ? " has-thread" : ""}" title="${escapeHtml(t("comment"))}" data-action="open-composer" data-sec="${escapeHtml(secId)}" data-anchor="${escapeHtml(block.id)}" data-label="${escapeHtml(block.label || block.id)}">${ICONS.comment}</button>`;

	let inner = "";
	let extraClass = "";
	let extraAttr = "";

	switch (block.type) {
		case "heading": {
			const tag = `h${Math.min(4, Math.max(2, block.level))}`;
			inner = `<${tag} id="${escapeHtml(block.id)}">${renderInline(block.text)}</${tag}>`;
			break;
		}
		case "paragraph":
			inner = `<p>${renderInline(block.text)}</p>`;
			break;
		case "list": {
			const tag = block.ordered ? "ol" : "ul";
			inner = `<${tag}>${block.items.map((it) => `<li>${renderInline(it)}</li>`).join("")}</${tag}>`;
			break;
		}
		case "blockquote":
			inner = `<blockquote>${renderInline(block.text).replace(/\n/g, "<br>")}</blockquote>`;
			break;
		case "code":
			inner = `<pre class="rb-code"><code>${escapeHtml(block.code)}</code></pre>`;
			break;
		case "table": {
			const th = block.headers.map((h) => `<th>${renderInline(h)}</th>`).join("");
			const rows = block.rows
				.map((r) => `<tr>${r.map((c) => `<td>${renderInline(c)}</td>`).join("")}</tr>`)
				.join("");
			inner = `<div class="rb-table-wrap"><table><thead><tr>${th}</tr></thead><tbody>${rows}</tbody></table></div>`;
			break;
		}
		case "metrics": {
			const cards = block.items
				.map(
					(m) => `
          <div class="rb-metric">
            <div class="rb-metric-label">${escapeHtml(m.label || "")}</div>
            <div class="rb-metric-value">${escapeHtml(m.value || "")}</div>
            ${m.delta ? `<div class="rb-metric-delta rb-tone-${escapeHtml(m.tone || "neutral")}">${escapeHtml(m.delta)}</div>` : ""}
          </div>`,
				)
				.join("");
			inner = `<div class="rb-metrics">${cards}</div>`;
			break;
		}
		case "callout":
			inner = `
        <div class="rb-callout rb-callout-${escapeHtml(block.tone)}">
          ${block.title ? `<div class="rb-callout-title">${escapeHtml(block.title)}</div>` : ""}
          <div class="rb-callout-body">${renderInline(block.body).replace(/\n/g, "<br>")}</div>
        </div>`;
			break;
		case "layers": {
			const entriesHtml = block.entries
				.map((e) => {
					if (e.kind === "wire") {
						return `<div class="rb-wire"><span>${escapeHtml(e.arrow)}</span>${e.label ? ` <code>${escapeHtml(e.label)}</code>` : ""}</div>`;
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
			inner = `<div class="rb-layers">${entriesHtml}</div>`;
			break;
		}
		case "html":
			inner = `<div class="rb-visual">${block.html}</div>`;
			break;
		case "proposal": {
			const p = block.proposal;
			const pIdx = proposalCounter.value++;
			const voteMap = state.session?.votes?.votes || {};
			const selected = voteMap[p.id]?.selected || [];
			const isDecided = selected.length > 0;
			if (pIdx === state.focusedProposalIdx) extraClass = " is-focused";
			extraAttr = ` data-proposal-idx="${pIdx}" data-proposal-id="${escapeHtml(p.id)}"`;

			const optsHtml = p.options
				.map((o) => {
					const isSel = selected.includes(o.key);
					const isRec = (p.recommended || []).includes(o.key);
					return `
            <button type="button" class="rb-opt${isSel ? " is-selected" : ""}" data-action="vote" data-prop="${escapeHtml(p.id)}" data-opt="${escapeHtml(o.key)}">
              <span class="rb-opt-key">${escapeHtml(o.key)}</span>
              <span class="rb-opt-main">
                <span class="rb-opt-head">
                  <span class="rb-opt-title">${renderInline(o.title)}</span>
                  ${isRec ? `<span class="rb-rec">${t("recommended")}</span>` : ""}
                  ${isSel ? `<span class="rb-chosen">${t("selected")}</span>` : ""}
                </span>
                ${o.summary ? `<span class="rb-opt-summary" style="display:block">${renderInline(o.summary)}</span>` : ""}
                ${
									o.pros || o.cons
										? `<span class="rb-opt-tradeoffs">${o.pros ? `<span class="rb-opt-pro">${renderInline(o.pros)}</span>` : ""}${o.cons ? `<span class="rb-opt-con">${renderInline(o.cons)}</span>` : ""}</span>`
										: ""
								}
              </span>
            </button>`;
				})
				.join("");

			inner = `
        <div class="rb-proposal${isDecided ? " is-decided" : ""}" id="${escapeHtml(p.id)}">
          <div class="rb-prop-head">
            <h3 class="rb-prop-title">${renderInline(p.title || p.id)}</h3>
            <span class="rb-prop-meta">${p.select === "multi" ? t("multiSelect") : t("singleChoice")}</span>
          </div>
          ${
						p.current || p.problem
							? `<div class="rb-prop-context">${p.current ? `<div><strong>${t("current")}:</strong> ${renderInline(p.current)}</div>` : ""}${p.problem ? `<div><strong>${t("problem")}:</strong> ${renderInline(p.problem)}</div>` : ""}</div>`
							: ""
					}
          <div class="rb-opts">${optsHtml}</div>
          ${renderThreadHost(secId, p.id, block.label, { embedded: true })}
        </div>`;
			return `<div class="rb-block${extraClass}"${extraAttr}><div class="rb-block-inner">${inner}</div></div>`;
		}
		default:
			return "";
	}

	return `<div class="rb-block${extraClass}"${extraAttr}><div class="rb-block-inner">${inner}${triggerBtn}</div>${renderThreadHost(secId, block.id, block.label || block.id)}</div>`;
}

function renderNavItems(session, activeSec) {
	return session.sections
		.map((s) => {
			const isPlanned = s.ready === false;
			const active = !isPlanned && s.id === activeSec?.id;
			const badge = isPlanned
				? t("planned")
				: s.proposalsCount
					? `${s.decidedCount}/${s.proposalsCount}`
					: s.openThreads
						? `${s.openThreads}`
						: "";
			return `
        <button type="button" class="rb-nav-item${active ? " is-active" : ""}${isPlanned ? " is-planned" : ""}" ${isPlanned ? "disabled" : ""} data-action="select-section" data-sec="${escapeHtml(s.id)}">
          <span class="rb-nav-dot status-${escapeHtml(s.status)}"></span>
          <span class="rb-nav-label">${escapeHtml(s.title)}</span>
          ${badge ? `<span class="rb-nav-count${s.needsReply ? " has-unread" : ""}">${escapeHtml(badge)}</span>` : ""}
        </button>`;
		})
		.join("");
}

function renderSectionFooter(session, sec) {
	if (!sec) return "";
	const secIdx = session.sections.findIndex((s) => s.id === sec.id);
	const nextSec = session.sections.slice(secIdx + 1).find((s) => s.ready !== false) || null;
	return `<footer class="rb-section-footer">
    <div class="rb-footer-info">
      <div class="rb-footer-title">${sec.status === "reviewed" ? t("reviewedTitle") : t("doneTitle")}</div>
      <div class="rb-footer-sub">${sec.decidedCount}/${sec.proposalsCount} ${t("decided")} · ${sec.openThreads} ${t("openNotes")}</div>
    </div>
    <div class="rb-footer-actions">
      <button type="button" class="rb-btn ${sec.status === "reviewed" ? "rb-btn-success" : "rb-btn-primary"}" data-action="mark-done">${sec.status === "reviewed" ? ICONS.check : ICONS.copy}<span>${sec.status === "reviewed" ? t("reviewedBtn") : t("doneBtn")}</span></button>
      ${nextSec ? `<button type="button" class="rb-btn" data-action="select-section" data-sec="${escapeHtml(nextSec.id)}">${t("nextPrefix")}${escapeHtml(nextSec.title)} →</button>` : ""}
    </div>
  </footer>`;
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
			: `<div class="rb-callout" style="margin-top:20px">
          <div class="rb-callout-title">${t("emptySessionsTitle")}</div>
          <div class="rb-callout-body">${t("emptySessionsBody")} <code>node scripts/cli.mjs init my-review</code></div>
        </div>`;

	appEl.innerHTML = `
    <header class="rb-topbar">
      <div class="rb-topbar-left">
        <span class="rb-logo-mark">R</span>
        <span style="font-weight:600;font-size:14px">${t("boardTitle")}</span>
      </div>
      <div class="rb-topbar-right">
        <button type="button" class="rb-btn rb-btn-ghost" style="height:30px;padding:0 9px;font-size:12px" data-action="toggle-lang" title="${escapeHtml(t("langTitle"))}">${lang === "zh" ? "EN" : "中文"}</button>
        <button type="button" class="rb-icon-btn${isSoundEnabled() ? " is-on" : ""}" data-action="toggle-sound" title="${escapeHtml(t("soundTitle"))}">${isSoundEnabled() ? ICONS.soundOn : ICONS.soundOff}</button>
        <button type="button" class="rb-icon-btn" data-action="toggle-theme" title="${escapeHtml(t("themeTitle"))}">${isDark() ? ICONS.sun : ICONS.moon}</button>
      </div>
    </header>
    <main class="rb-home">
      <h1 class="rb-doc-title" style="margin-bottom:6px">${t("sessionsHeading")}</h1>
      <p style="margin:0;color:var(--pk-fg-2)">${t("sessionsSub")}</p>
      ${rows}
    </main>
  `;
}

function renderCommandPalette() {
	if (!state.cmdOpen || !state.session) return "";
	const q = state.cmdQuery.trim().toLowerCase();
	const items = [];

	const g = t("cmdGroups");
	for (const sec of state.session.sections) {
		if (sec.ready === false) continue;
		items.push({
			group: g.sections,
			label: sec.title,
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

	items.push(
		{ group: g.actions, label: t("exportDecisions"), sub: "ADR", action: exportDecisions },
		{ group: g.actions, label: t("offlineSnapshot"), sub: ".html", action: downloadSnapshot },
		{ group: g.actions, label: isDark() ? t("switchThemeLight") : t("switchThemeDark"), sub: "d", action: toggleTheme },
		{ group: g.actions, label: isSoundEnabled() ? t("muteSound") : t("enableSound"), sub: "m", action: toggleSound },
		{ group: g.actions, label: t("switchLang"), sub: "ZH/EN", action: toggleLang },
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

	return `
    <div class="rb-overlay" data-action="close-cmd">
      <div class="rb-cmd" onclick="event.stopPropagation()">
        <input class="rb-cmd-input" id="rb-cmd-input" type="text" placeholder="${escapeHtml(t("cmdPlaceholder"))}" value="${escapeHtml(state.cmdQuery)}" autocomplete="off" />
        <div class="rb-cmd-list">${listHtml || `<div style="padding:18px;text-align:center;color:var(--pk-fg-3)">${t("noMatches")}</div>`}</div>
      </div>
    </div>`;
}

function render() {
	if (!state.session) {
		renderHome();
		return;
	}

	const session = state.session;
	const sec = getActiveSection();
	const proposalCounter = { value: 0 };
	const blocksHtml = sec
		? sec.parsed.blocks.map((b) => renderBlock(sec.id, b, proposalCounter)).join("\n")
		: `<div class="rb-callout"><div class="rb-callout-title">${t("waitingTitle")}</div><div class="rb-callout-body">${t("waitingBody")}</div></div>`;

	appEl.innerHTML = `
    <div class="rb-drawer-backdrop${state.drawerOpen ? " is-open" : ""}" data-action="close-drawer"></div>
    <div class="rb-shell">
      <aside class="rb-sidebar${state.drawerOpen ? " is-open" : ""}">
        <div class="rb-brand">
          <button type="button" class="rb-brand-btn" data-action="go-home" title="${t("allSessions")}">
            <span class="rb-logo-mark">R</span>
            <span class="rb-brand-meta">
              <div class="rb-brand-title">${escapeHtml(session.board.title || session.id)}</div>
              <div class="rb-brand-sub">${escapeHtml(session.id)}</div>
            </span>
          </button>
          <span class="rb-live-dot${state.liveConnected ? " is-live" : ""}" title="${escapeHtml(state.liveConnected ? t("liveTooltip") : t("pollTooltip"))}"></span>
        </div>

        <div class="rb-progress-card">
          <div class="rb-progress-stat">
            <span class="rb-progress-num" id="rb-prog-decided">${session.summary.decidedProposals}/${session.summary.totalProposals}</span>
            <span class="rb-progress-label">${t("decided")}</span>
          </div>
          <div class="rb-progress-stat" style="text-align:right">
            <span class="rb-progress-num" id="rb-prog-notes">${session.summary.openThreads}</span>
            <span class="rb-progress-label">${t("openNotes")}</span>
          </div>
        </div>

        <nav class="rb-nav-list" id="rb-nav-list">
          <div class="rb-fluid-pill" id="rb-fluid-pill"></div>
          ${renderNavItems(session, sec)}
        </nav>

        <div class="rb-sidebar-footer">
          <button type="button" class="rb-btn" style="width:100%;justify-content:flex-start" data-action="export-decisions">${ICONS.copy}<span>${t("exportDecisions")}</span></button>
          <button type="button" class="rb-btn rb-btn-ghost" style="width:100%;justify-content:flex-start" data-action="download-snapshot">${ICONS.download}<span>${t("offlineSnapshot")}</span></button>
        </div>
      </aside>

      <div class="rb-main">
        <header class="rb-topbar">
          <div class="rb-topbar-left">
            <button type="button" class="rb-icon-btn rb-menu-btn" data-action="open-drawer" aria-label="Sections">${ICONS.menu}</button>
            <span class="rb-crumb">${sec ? escapeHtml(sec.title) : escapeHtml(session.board.title)}</span>
          </div>
          <div class="rb-topbar-right">
            <span class="rb-sync-whisper" id="rb-sync-whisper"></span>
            <button type="button" class="rb-btn" data-action="open-cmd" title="${escapeHtml(t("cmdTitle"))}">
              ${ICONS.search}
              <span class="rb-kbd">⌘K</span>
            </button>
            <button type="button" class="rb-btn rb-btn-ghost" style="height:30px;padding:0 9px;font-size:12px" data-action="toggle-lang" title="${escapeHtml(t("langTitle"))}">${lang === "zh" ? "EN" : "中文"}</button>
            <button type="button" class="rb-icon-btn${isSoundEnabled() ? " is-on" : ""}" data-action="toggle-sound" title="${escapeHtml(t("soundTitle"))}">${isSoundEnabled() ? ICONS.soundOn : ICONS.soundOff}</button>
            <button type="button" class="rb-icon-btn" data-action="toggle-theme" title="${escapeHtml(t("themeTitle"))}">${isDark() ? ICONS.sun : ICONS.moon}</button>
          </div>
        </header>

        <main class="rb-content-wrap">
          ${
						sec
							? `<div class="rb-section-meta">
                  <span class="rb-status-dot status-${escapeHtml(sec.status)}">${escapeHtml(t("statusLabels")[sec.status] || sec.status)}</span>
                  <span>·</span>
                  <span>${escapeHtml(t("revLabel")(sec.revision || 1))}</span>
                </div>`
							: ""
					}
          ${blocksHtml}
          <div id="rb-section-footer-host">${renderSectionFooter(session, sec)}</div>
        </main>
      </div>
    </div>
    ${renderCommandPalette()}
  `;

	attachFluidHover();
	if (state.cmdOpen) {
		const inp = document.getElementById("rb-cmd-input");
		if (inp) {
			inp.focus();
			inp.setSelectionRange(inp.value.length, inp.value.length);
		}
	}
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

// ── PawKit Fluid Hover ────────────────────────────────────────────────────────

function attachFluidHover() {
	const nav = document.getElementById("rb-nav-list");
	const pill = document.getElementById("rb-fluid-pill");
	if (!nav || !pill) return;

	nav.addEventListener("pointermove", (e) => {
		const item = e.target.closest(".rb-nav-item");
		if (!item || item.classList.contains("is-active") || item.classList.contains("is-planned")) {
			pill.style.opacity = "0";
			return;
		}
		pill.style.opacity = "1";
		pill.style.height = `${item.offsetHeight}px`;
		pill.style.transform = `translateY(${item.offsetTop}px)`;
	});

	nav.addEventListener("pointerleave", () => {
		pill.style.opacity = "0";
	});
}

// ── Event Delegation ──────────────────────────────────────────────────────────

appEl.addEventListener("click", (e) => {
	const cmdBtn = e.target.closest("[data-cmd-idx]");
	if (cmdBtn) {
		const idx = Number(cmdBtn.dataset.cmdIdx);
		const item = state._cmdFiltered?.[idx];
		state.cmdOpen = false;
		state.cmdQuery = "";
		render();
		item?.action?.();
		return;
	}

	const btn = e.target.closest("[data-action]");
	if (!btn) return;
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
		case "open-drawer":
			state.drawerOpen = true;
			render();
			break;
		case "close-drawer":
			state.drawerOpen = false;
			render();
			break;
		case "toggle-theme":
			toggleTheme();
			break;
		case "toggle-sound":
			toggleSound();
			break;
		case "toggle-lang":
			toggleLang();
			break;
		case "open-cmd":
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
		case "mark-done":
			markSectionDoneAndCopy(getActiveSection());
			break;
		case "vote": {
			const sec = getActiveSection();
			const prop = sec?.parsed?.proposals?.find((p) => p.id === btn.dataset.prop);
			if (prop) toggleVote(prop, btn.dataset.opt);
			break;
		}
		case "open-composer": {
			const key = `${btn.dataset.sec}::${btn.dataset.anchor}`;
			state.openComposers.add(key);
			state.expandedResolved.add(key);
			patchLiveUpdates();
			const ta = document.querySelector(`textarea[data-draft-key="${CSS.escape(key)}"]`);
			ta?.focus();
			break;
		}
		case "resolve-thread":
			state.expandedResolved.delete(btn.dataset.key);
			state.openComposers.delete(btn.dataset.key);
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
		// Auto-grow single-row textarea cleanly up to 180px
		ta.style.height = "auto";
		ta.style.height = `${Math.min(180, Math.max(36, ta.scrollHeight))}px`;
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

// ── Global Keyboard Shortcuts ─────────────────────────────────────────────────

window.addEventListener("keydown", (e) => {
	if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
		if (!state.session) return;
		e.preventDefault();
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
	if (e.key === "Escape") {
		if (state.drawerOpen) {
			state.drawerOpen = false;
			render();
		}
		return;
	}
	if (inInput || e.metaKey || e.ctrlKey || e.altKey) return;

	if (e.key === "d") {
		toggleTheme();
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
	let es = null;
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
		es = new EventSource("/api/events");
		es.addEventListener("connected", () => {
			state.liveConnected = true;
			if (fallbackTimer) {
				clearInterval(fallbackTimer);
				fallbackTimer = null;
			}
			const dot = document.querySelector(".rb-live-dot");
			dot?.classList.add("is-live");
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
		es.onerror = () => {
			state.liveConnected = false;
			document.querySelector(".rb-live-dot")?.classList.remove("is-live");
			startFallback();
		};
	} catch {
		startFallback();
	}
}

// ── Boot ──────────────────────────────────────────────────────────────────────

async function boot() {
	await loadSessionsList();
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
