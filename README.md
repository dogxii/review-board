# Review Board

**Stop aligning architecture in a linear chat box.**

Your coding agent researches the codebase and writes structured proposals locally. You read crisp visuals, click **A / B / C** decisions, and comment inline in a local web UI. Your agent reads your JSON, replies in-thread (< 50ms live SSE), and turns finalized decisions into small PRs.

- **100% Local & Private** — binds strictly to `127.0.0.1`, zero external requests, zero accounts.
- **Zero Dependencies** — runs natively on Node.js (`>= 18`), Bun, or Python 3 (fallback). No `npm install`, no bundler.
- **Works with Every Coding Agent** — Claude Code, Cursor, Codex, Antigravity, Gemini CLI. The filesystem is the contract.
- **PawKit-Crafted UI** — quiet, soft, tactile design language distilled from [PawKit (`ui.dogxi.me`)](https://ui.dogxi.me), with Fluid Hover, spring physics, light/dark themes, split-screen native layout, `⌘K` palette, and opt-in WebAudio tactile sounds.

---

## Try the Demo in 3 Seconds

```bash
git clone https://github.com/dogxi/review-board.git
cd review-board
node scripts/cli.mjs serve --root examples --open
```

---

## Install as an Agent Skill

Copy or symlink this repository into your agent's skills directory:

```bash
# Claude Code / Antigravity / Codex / Cursor (user-global)
ln -s "$(pwd)" ~/.agents/skills/review-board
# or project-local:
ln -s /path/to/review-board .claude/skills/review-board
```

Then just ask your agent:
> "Use review-board to review our auth refactor before writing code."

---

## Why This Feels Different

| vs. | The Friction | Review Board |
| :--- | :--- | :--- |
| **Chat / Artifacts** | One-way preview; you still describe edits linearly and lose track of 10 decisions | **Two-way, anchored, stateful**: click A/B/C and comment in-place; agent replies inside the thread |
| **Google Docs / Notion** | Cloud SaaS, auth/sync overhead, private code sent to third-party servers | **Local-first & file-native**: plain Markdown + JSON right next to your repo |
| **GitHub PR Review** | Happens *after* code is written, when changing direction is expensive | **Shift-left alignment** before code is written (or high-level PR walkthroughs) |

---

## Keyboard Shortcuts

| Key | Action |
| :--- | :--- |
| `⌘K` / `Ctrl+K` | Command palette (jump sections, proposals, exports, settings) |
| `j` / `k` | Focus next / previous proposal |
| `1` – `5` | Pick option A – E on focused proposal |
| `c` | Comment on focused proposal |
| `⌘ Enter` | Post comment |
| `d` | Toggle light / dark mode |
| `m` | Toggle quiet WebAudio tactile sounds |

---

## CLI Reference

```bash
# Initialize a session inside .review-board/<slug>/
node scripts/cli.mjs init my-rfc --title "Sync Engine Redesign" --subtitle "Delta sync"

# Start (or reuse) the local server
node scripts/cli.mjs serve --daemon --open my-rfc

# Agent checks votes & comments awaiting reply
node scripts/cli.mjs status my-rfc --json

# Agent replies inline to a thread (updates browser live via SSE)
node scripts/cli.mjs reply my-rfc "01-overview::p-transport" "Verified nginx config..." --resolve

# Export ADR decisions.md + standalone offline HTML snapshot
node scripts/cli.mjs export my-rfc --snapshot

# Stop background server
node scripts/cli.mjs stop
```

No Node.js on the machine? Use the zero-dependency Python 3 fallback:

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
│   ├── store.mjs             # Atomic JSON storage, ADR & HTML snapshot exporters
│   └── cli.mjs               # Agent & human CLI helper
├── assets/
│   ├── parser.mjs            # Shared Markdown + metrics/callout/proposal parser
│   ├── index.html            # Zero-build SPA shell
│   ├── app.js                # Interactive UI, SSE live sync, ⌘K palette, shortcuts
│   ├── style.css             # PawKit-inspired visual system (light/dark/split-screen)
│   └── sounds.mjs            # Synthesized WebAudio tactile sounds (off by default)
├── references/
│   └── authoring-guide.md    # Authoring spec for agents (metrics, proposals, SVG)
├── examples/
│   └── pocketnote-sync-engine/
└── tests/
    └── review-board.test.mjs # Automated parser, API, SSE, CLI & export tests
```

## License

MIT © 2026 Dogxi
