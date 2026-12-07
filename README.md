# Review Board

**Stop aligning architecture in a linear chat box.**

Your coding agent researches the codebase and writes structured proposals locally. You read calm paper-flat cards, click **A / B / C** decisions, and comment inline in a local web UI. Your agent reads your JSON, replies in-thread (< 50ms live SSE), and turns finalized decisions into small PRs.

```text
  Coding Agent (Terminal / IDE)                  You (Local Browser · 127.0.0.1)
  ──────────────────────────────                 ───────────────────────────────
  1. Inspect code & measure facts   ── .md ──▶   Read calm cards, layers & metrics
  2. Propose A / B / C options                   Click an option & comment inline
  3. Read votes.json & comments.json ◀─ JSON ──  Click "Done with this section"
  4. Reply inline + draft next block ── SSE ──▶  Replies appear live (< 50ms)
  5. Export decisions.md → small PRs
```

- **100% Local & Private** — binds strictly to `127.0.0.1`, zero external requests, zero accounts, local-origin CSRF protection.
- **Zero Dependencies** — runs natively on Node.js (`>= 18`), Bun, or Python 3 (stdlib fallback). No `npm install`, no bundler.
- **Works with Every Coding Agent** — Claude Code, Cursor, Codex, Antigravity, Gemini CLI. Plain Markdown + JSON on disk is the protocol.
- **Quiet, Low-Friction Reading UI** — weightless top step progress, section-card flow, 0-click proposal comments, **Light / Paper / Dark** themes, bilingual **ZH / EN** support, `⌘K` palette, keyboard shortcuts, and opt-in WebAudio micro-sounds.

---

## Try It in 3 Seconds

### Local Interactive Demo (2 Bilingual Scenarios Included)

```bash
git clone https://github.com/dogxi/review-board.git
cd review-board
node scripts/cli.mjs serve --root examples --open
```

Includes two full bilingual (`ZH / EN`) showcase boards:
1. **Architecture Review**: *PocketNote Sync Engine Redesign* (metrics, SVG topology, declarative `layers`, single/multi proposals, planned `ready: false` roadmap)
2. **PR Walkthrough**: *PR #482 Streaming Auth Middleware* (38-file diff overview, request lifecycle, risk/rollback matrix, revised section dot)

### GitHub Pages Static Interactive Demo

Publish `./docs` directly via GitHub Pages (**Settings → Pages → Deploy from branch `main` / `/docs`**). Visitors can vote, post comments, receive simulated live Agent replies, switch `Light / Paper / Dark` themes, and toggle `ZH / EN` — all stored locally in `localStorage` with zero backend.

Rebuild `./docs` anytime after editing `examples/` or `assets/`:

```bash
node scripts/build-demo.mjs
```

---

## Install as an Agent Skill

Symlink or copy this repository into your coding agent's skills directory:

```bash
# Universal (~/.agents/skills)
ln -s /path/to/review-board ~/.agents/skills/review-board

# Or Claude Code / project-local
ln -s /path/to/review-board .claude/skills/review-board
```

Then ask your agent:
> "Use review-board to review our auth refactor before writing code."
> "用 review-board 帮我导读一下这个 PR 再看 diff。"

---

## Why This Feels Different

| vs. | The Friction | Review Board |
| :--- | :--- | :--- |
| **Chat / Artifacts** | One-way preview; you describe edits linearly and lose track of 10 decisions | **Two-way, anchored, stateful**: click A/B/C and comment in-place; agent replies inside the thread |
| **Google Docs / Notion** | Cloud SaaS, auth/sync overhead, private code sent to third-party servers | **Local-first & file-native**: plain Markdown + JSON right next to your repo |
| **GitHub PR Review** | Happens *after* code is written, when changing direction is expensive | **Shift-left alignment** before code is written (or high-level PR walkthroughs) |

---

## Authoring Primitives

Sections are standard Markdown (`.md`) with 4 lightweight extensions documented in [references/authoring-guide.md](references/authoring-guide.md):

- ```` ```metrics ```` — compact measured facts strip (*measure before claiming*)
- ```` ```layers ```` — zero-coordinate responsive architecture layer diagram (`!hot`, `!accent`, `!good`)
- ```` ```callout ```` — `keep` / `note` / `warn` / `risk` callouts (*state what works well*)
- ```` ```proposal ```` — structured `A / B / C` decision card (`single` or `multi`, with `recommended`)
- Inline `<svg>` pass-through using CSS variables (`var(--pk-fg)`, `var(--pk-accent)`, `var(--pk-surface)`) — auto-adapts across Light, Paper, and Dark themes.

---

## Keyboard Shortcuts

| Key | Action |
| :--- | :--- |
| `⌘K` / `Ctrl+K` | Command palette (sections, proposals, exports, themes, language) |
| `j` / `k` | Focus next / previous proposal |
| `1` – `5` | Pick option A – E on focused proposal |
| `c` | Focus comment box on focused proposal |
| `⌘ Enter` | Post comment |
| `d` | Cycle theme (**Light → Paper → Dark**) |
| `m` | Toggle quiet WebAudio tactile sounds (off by default) |

---

## CLI Reference

```bash
# Initialize a session inside .review-board/<slug>/
node scripts/cli.mjs init my-rfc --title "Sync Engine Redesign" --mode architecture

# Start (or reuse) the local server
node scripts/cli.mjs serve --daemon --open my-rfc

# Agent checks votes & comments awaiting reply
node scripts/cli.mjs status my-rfc --json

# Agent replies inline to a thread (updates browser live via SSE)
node scripts/cli.mjs reply my-rfc "01-overview::p-transport" "Verified nginx config..." --resolve

# Mark a section revised (shows subtle update dot in top bar)
node scripts/cli.mjs mark my-rfc 01-overview revised

# Export ADR decisions.md + standalone offline HTML snapshot
node scripts/cli.mjs export my-rfc --snapshot

# Stop background server
node scripts/cli.mjs stop
```

No Node.js installed? Run the zero-dependency Python 3 fallback:

```bash
python3 scripts/server.py --root .review-board
```

---

## Project Layout

```text
review-board/
├── SKILL.md                  # Cross-agent skill protocol & evidence-first writing rules
├── scripts/
│   ├── server.mjs            # Zero-dep Node/Bun HTTP + SSE server (127.0.0.1 only)
│   ├── server.py             # Zero-dep Python 3 stdlib fallback server
│   ├── store.mjs             # Atomic JSON storage, i18n, ADR & HTML snapshot exporters
│   ├── cli.mjs               # Agent & human CLI helper
│   └── build-demo.mjs        # Builds zero-backend GitHub Pages demo into ./docs
├── assets/
│   ├── parser.mjs            # Shared Markdown + metrics/layers/callout/proposal parser
│   ├── index.html            # Zero-build SPA shell
│   ├── app.js                # Quiet UI, SSE live patch, static demo mode, ⌘K, shortcuts
│   ├── style.css             # Light / Paper / Dark paper-flat visual system
│   └── sounds.mjs            # Synthesized WebAudio tactile sounds (off by default)
├── references/
│   └── authoring-guide.md    # Authoring spec for agents
├── examples/
│   ├── pocketnote-sync-engine/   # Architecture Review showcase (ZH / EN)
│   └── pr-482-streaming-auth/    # PR Walkthrough showcase (ZH / EN)
├── docs/                     # Pre-built GitHub Pages interactive static demo
└── tests/
    └── review-board.test.mjs # Automated parser, API, i18n, CLI & export tests
```

## License

MIT © 2026 Dogxi
