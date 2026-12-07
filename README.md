<div align="center">

# Review Board

**Stop aligning architecture in a linear chat box.**

Visual, local-first alignment & decision boards for coding agents.<br/>
Your agent writes structured proposals on disk. You click **A / B / C** and comment inline. Your agent replies live (< 50ms) and turns decisions into small PRs.

<p>
  <a href="https://github.com/dogxii/review-board/stargazers"><img src="https://img.shields.io/github/stars/dogxii/review-board?style=flat-square&color=0a7cff&labelColor=18181b" alt="GitHub Stars" /></a>
  <a href="./LICENSE"><img src="https://img.shields.io/badge/license-MIT-30c25a?style=flat-square&labelColor=18181b" alt="MIT License" /></a>
  <img src="https://img.shields.io/badge/dependencies-0-111113?style=flat-square&labelColor=18181b" alt="Zero Dependencies" />
  <img src="https://img.shields.io/badge/network-127.0.0.1%20only-111113?style=flat-square&labelColor=18181b" alt="Local Only" />
  <img src="https://img.shields.io/badge/runtime-Node%20%7C%20Bun%20%7C%20Python3-111113?style=flat-square&labelColor=18181b" alt="Node, Bun, or Python 3" />
</p>

<p>
  <strong>English</strong> ·
  <a href="./README.zh-CN.md">简体中文</a> ·
  <a href="https://dogxii.github.io/review-board/">Live Demo ↗</a> ·
  <a href="./SKILL.md">SKILL.md</a>
</p>

</div>

<br/>

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="./.github/assets/preview-dark.svg" />
  <img src="./.github/assets/preview-light.svg" alt="Review Board — Agent terminal and local decision board side by side" width="100%" />
</picture>

<br/>

## Why Review Board

Chat is built for Q&A, not for reviewing a multi-part architecture and making 10 structured decisions without losing track. Review Board splits the medium cleanly: **humans decide in a calm local page; agents read and write plain Markdown + JSON.**

| vs. | The Friction | Review Board |
| :--- | :--- | :--- |
| **Chat & Artifacts** | One-way preview — you explain edits linearly and lose track of decisions | **Two-way & anchored** — click A/B/C and comment in-place; replies land in-thread |
| **Google Docs / Notion** | Cloud accounts, sync overhead, private code sent to third-party servers | **Local-first & file-native** — plain files beside your repo, `127.0.0.1` only |
| **GitHub PR Review** | Happens *after* code is written, when changing direction is expensive | **Shift-left alignment** before coding — or high-level PR walkthroughs before diffing |

---

## Highlights

- **Zero dependencies, instant start** — Runs natively on Node.js (`>= 18`), Bun, or Python 3 (stdlib fallback). No `npm install`, no bundler, < 30ms cold start.
- **Works with every coding agent** — Claude Code, Cursor, Codex, Antigravity, Gemini CLI. The filesystem (`sections/*.md`, `votes.json`, `comments.json`) is the entire contract.
- **Surgical live sync (< 50ms)** — Server-Sent Events (`fs.watch`) patch replies and votes in place without reloading or wiping your unsent comment draft.
- **Quiet, low-friction reading UI** — Flat editorial cards, weightless top step progress, 0-click proposal comments, **Light / Paper / Dark** themes, bilingual **EN / 中文**, `⌘K` palette, and opt-in WebAudio micro-sounds.
- **Evidence-first discipline** — Built-in ```` ```metrics ```` strips, zero-coordinate ```` ```layers ```` diagrams, ```` ```callout ```` keep-as-is cards, and structured ```` ```proposal ```` blocks.
- **Clean handoff & exports** — One click marks a section done and copies a concise handoff prompt; export ADR **`decisions.md`** or a **single-file offline HTML snapshot** to share safely.

---

## Quick Start

### 1. Try the interactive demo (3 seconds)

```bash
git clone https://github.com/dogxii/review-board.git
cd review-board
node scripts/cli.mjs serve --root examples --open
```

Or try it directly in your browser without cloning: **[Live Interactive Demo ↗](https://dogxii.github.io/review-board/)**

Includes two full bilingual (`EN / 中文`) showcase boards:
- **Architecture Review** — *PocketNote Sync Engine Redesign* (metrics, SVG topology, `layers` diagram, planned roadmap sections)
- **PR Walkthrough** — *PR #482 Streaming Auth Middleware* (38-file diff guide, risk/rollback matrix, revised section dot)

### 2. Install as an Agent Skill

```bash
# Universal (~/.agents/skills — Antigravity, Codex, Cursor, etc.)
ln -s /path/to/review-board ~/.agents/skills/review-board

# Or Claude Code (global or project-local)
ln -s /path/to/review-board ~/.claude/skills/review-board
```

Then just ask your agent:

> *"Use review-board to review our auth refactor before writing code."*

---

## The Alignment Loop

1. **Agent measures & drafts Section 1** — Inspects the codebase, outlines the roadmap (`ready: false` for upcoming blocks), and writes a focused 2-minute section with real numbers and A/B/C proposals.
2. **You read, vote & comment inline** — Click options, drop notes right inside any card, and hit **Done with this section**.
3. **Agent replies live & advances** — Runs `cli.mjs status --json`, replies inline (appears in your browser in < 50ms), promotes new questions into proposals, and drafts Section 2.
4. **Export & ship** — Generates `decisions.md` (ADR) and breaks finalized choices into small, reviewable PRs.

---

<details>
<summary><strong>Authoring Primitives & Syntax</strong></summary>

Sections are plain Markdown files in `.review-board/<session>/sections/` with 4 structured blocks (full spec in [references/authoring-guide.md](./references/authoring-guide.md)):

- ```` ```metrics ```` — compact measured facts strip (*measure before claiming*)
- ```` ```layers ```` — zero-coordinate responsive architecture layers (`!hot`, `!accent`, `!good`)
- ```` ```callout ```` — `keep` / `note` / `warn` / `risk` callouts
- ```` ```proposal ```` — single or multi-select A/B/C decision cards with `current`, `problem`, `recommended`, and trade-offs
- Raw inline `<svg>` using theme tokens (`var(--pk-fg)`, `var(--pk-accent)`, `var(--pk-surface)`) — auto-adapts across Light, Paper, and Dark modes.

</details>

<details>
<summary><strong>CLI & Keyboard Shortcuts</strong></summary>

```bash
node scripts/cli.mjs init my-rfc --title "Sync Engine Redesign" --mode architecture
node scripts/cli.mjs serve --daemon --open my-rfc
node scripts/cli.mjs status my-rfc --json
node scripts/cli.mjs reply my-rfc "01-overview::p-transport" "Verified nginx config." --resolve
node scripts/cli.mjs mark my-rfc 01-overview revised
node scripts/cli.mjs export my-rfc --snapshot
node scripts/cli.mjs stop

# No Node.js? Zero-dependency Python 3 fallback:
python3 scripts/server.py --root .review-board
```

| Shortcut | Action |
| :--- | :--- |
| `⌘K` / `Ctrl+K` | Command palette |
| `j` / `k` | Next / previous proposal |
| `1` – `5` | Pick option A – E on focused proposal |
| `c` | Focus comment box on focused proposal |
| `⌘ Enter` | Post comment |
| `d` | Cycle theme (**Light → Paper → Dark**) |
| `m` | Toggle quiet WebAudio tactile sounds |

</details>

<details>
<summary><strong>Project Layout</strong></summary>

```text
review-board/
├── SKILL.md                  # Cross-agent skill protocol & evidence-first writing rules
├── scripts/
│   ├── server.mjs            # Zero-dep Node/Bun HTTP + SSE server (127.0.0.1 only)
│   ├── server.py             # Zero-dep Python 3 stdlib fallback server
│   ├── store.mjs             # Atomic JSON storage, i18n, ADR & HTML snapshot exporters
│   ├── cli.mjs               # Agent & human CLI helper
│   └── build-demo.mjs        # Builds zero-backend GitHub Pages demo into ./docs
├── assets/                   # Zero-build frontend (parser, app, Light/Paper/Dark CSS, WebAudio)
├── references/               # Authoring spec for agents
├── examples/                 # Bilingual Architecture Review & PR Walkthrough demos
├── docs/                     # Pre-built GitHub Pages interactive demo
└── tests/                    # Automated parser, API, i18n, CLI & export tests
```

</details>

---

## Star History

<a href="https://www.star-history.com/#dogxii/review-board&Date">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="https://api.star-history.com/svg?repos=dogxii/review-board&type=Date&theme=dark" />
    <source media="(prefers-color-scheme: light)" srcset="https://api.star-history.com/svg?repos=dogxii/review-board&type=Date" />
    <img alt="Star History Chart" src="https://api.star-history.com/svg?repos=dogxii/review-board&type=Date" width="100%" />
  </picture>
</a>

---

## License

[MIT](./LICENSE) © 2026 [Dogxi](https://github.com/dogxii)
