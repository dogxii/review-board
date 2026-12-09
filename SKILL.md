---
name: review-board
description: Local interactive visual review, decision, and codebase-tour board (127.0.0.1) with live SSE sync, inline anchored comments, A/B/C proposal voting, layer diagrams, local screenshots, and interactive explorers. Use whenever the user asks for an architecture review, codebase/system/plugin tour or walkthrough, large PR guide, technical RFC, option trade-off, or design critique (架构评审、系统导览、代码走查、PR 导读、方案选型、页面评审) where the agent prepares structured blocks and the human reads, comments, or decides. Do NOT use for trivial edits or quick Q&A.
---

# Review Board

Use this skill's built-in local server and CLI — **never write a throwaway `/tmp/.../server.ts`**.
You research the codebase and write plain Markdown + JSON under `.review-board/<session-slug>/`; the human reads clean cards, votes A/B/C, and comments inline (`127.0.0.1`). Replies appear live via SSE (< 50ms).

## Core Principles (Keep Strict)

1. **Measure before claiming.** Inspect real code first. Cite concrete files, routes, and measured numbers (`catalog.json`, `45s`, `129 tools ~24k tokens`). Cut vague adjectives and filler.
2. **Low cognitive load.** Match the user's language, write short direct sentences, and use plain headings instead of buzzwords. When offering choices, prefer single-line `- A: ...` options and avoid repeating the same fact across `current`, `problem`, and `options`.
3. **Chunk the pacing.** Outline all planned blocks in `board.json` up front (mark upcoming ones `"ready": false`), write **Block 1** deeply, then pause for human feedback before drafting the next.
4. **Append-only & direct replies.** Answer human comments in order, conclusion first, backed by code evidence. Promote newly discovered trade-offs into a new proposal card at the bottom. Never overwrite or delete human comments, and keep everything `127.0.0.1`-only (suggest adding `.review-board/` to `.gitignore`).

## Structure Freely (Adapt to the Topic)

Do **not** force every review into a rigid template. Choose whatever headings, depth, and visual mix explain this specific codebase or decision best — omit anything that doesn't earn its space, and feel free to craft custom inline `<svg>` diagrams or clean HTML blocks when they clarify things better than prose.

Common patterns you can mix or skip as needed:
- **Architecture / Refactor**: measured facts, layer diagram (` ```layers `), request/data flow, state table, what to keep as-is, and A/B/C proposals.
- **System / Plugin Tour**: verdict, local screenshots (`img/`), file tree (` ```tree `), clickable `.rb-explorer` panels, grades (`.rb-grade`), coverage matrices — 0 proposals is completely fine.
- **PR Walkthrough / RFC / Critique**: diff facts, core path, side-by-side comparisons (`.rb-two`), risk/rollback table, and focused trade-off cards.

## Workflow

Resolve `<SKILL_DIR>` to the directory containing this `SKILL.md`.
- Primary runtime (Node >= 18 or Bun): `node <SKILL_DIR>/scripts/cli.mjs ...`
- Fallback runtime (Python 3 only): `python3 <SKILL_DIR>/scripts/server.py --root .review-board`

### 1. Research, Initialize & Launch
```bash
node <SKILL_DIR>/scripts/cli.mjs init <session-slug> \
  --title "Title" \
  --subtitle "One-line scope" \
  --mode architecture

node <SKILL_DIR>/scripts/cli.mjs serve --daemon --open <session-slug>
```

### 2. Outline & Draft Block 1
Read `<SKILL_DIR>/references/authoring-guide.md` for available block syntax (`metrics`, `layers`, `tree`, `img/` screenshots, `.rb-explorer`, `proposal`, inline `<svg>`).
1. List planned blocks in `.review-board/<session-slug>/board.json` (unwritten blocks `"ready": false`).
2. Write `.review-board/<session-slug>/sections/01-<topic>.md` (optional local screenshots go in `img/`).
3. Share the local URL and wait for the human's review.

### 3. Read Feedback & Reply Live
```bash
node <SKILL_DIR>/scripts/cli.mjs status <session-slug> --json
node <SKILL_DIR>/scripts/cli.mjs reply <session-slug> "<sectionId>::<anchorId>" "Direct answer + evidence." --resolve
```
Omit `--resolve` if awaiting follow-up. If you revised the section (or added a new proposal), run:
```bash
node <SKILL_DIR>/scripts/cli.mjs mark <session-slug> <sectionId> revised
```

### 4. Advance or Finalize
Draft the next block once aligned. When done, export the ADR log (and optional offline HTML snapshot) and break finalized decisions into small, reviewable PRs:
```bash
node <SKILL_DIR>/scripts/cli.mjs export <session-slug> --snapshot
```
