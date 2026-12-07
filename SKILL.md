---
name: review-board
description: Spin up a local, interactive visual alignment & decision board for architecture reviews, RFCs, PR walkthroughs, tech selection, and design critiques. Use whenever the agent has researched code/options and needs the human to review structured sections, vote on A/B/C proposals, and leave anchored inline comments before writing code.
---

# Review Board

Turn messy linear chat alignment into a calm, local, structured decision board.
The agent writes Markdown + JSON on disk; the human reads visuals, clicks A/B/C choices, and leaves anchored comments in a local web UI (`127.0.0.1`). Live updates stream in < 50ms via SSE.

## When to Use & Mode Skeletons

Choose the closest mental model so every section reads in 2–4 minutes:
- **Architecture Review (`mode: architecture`)**: Split by subsystem (1..N blocks). Each block covers: *How a request flows (numbered steps) → What is stored where (table) → What works well (keep) → Problems & A/B/C proposals*.
- **PR Walkthrough (`mode: pr`)**: Split by change area: *Why & measured impact → Core execution path → Risk & rollback boundaries → Trade-offs to sign off*.
- **Tech Selection / RFC (`mode: rfc`)**: *Baseline metrics → Architecture layers → Options matrix → A/B/C proposals*.
- **Design / Spec Alignment (`mode: spec`)**: *User flow → Edge cases → Open product/UX decisions as A/B/C cards*.

Skip for trivial one-line fixes or simple yes/no questions.

## Core Discipline (Non-Negotiable)

1. **Measure before claiming.** Count files, endpoints, LOC, tools, tokens, latency, or call sites before stating a problem. Never write vague adjectives ("bloated", "slow") without numbers.
2. **State what to keep.** Every review should explicitly call out what already works well and should *not* be touched.
3. **Structure every decision.** Each proposal MUST state: `current` state, `problem` (with evidence), 2–4 concrete options (`A`/`B`/`C`) with trade-offs, and a `recommended` option.
4. **Promote open questions into proposals.** When a human raises a new design trade-off in a card comment, answer directly in-thread AND append a new ` ```proposal ` card at the bottom of the section (e.g. "Added P4 below for you to pick") so decisions never get lost in prose.
5. **Chunk the pacing.** Do NOT dump 8 sections at once. Outline the full roadmap in `board.json` (`ready: false` for upcoming blocks), write **Section 1** deeply, wait for human review, reply inline to every comment, then advance to Section 2.
6. **Append-only comments.** NEVER delete or overwrite human comments in `comments.json`. Only append `author: "agent"` replies (prefer `cli.mjs reply`).
7. **100% local & private.** Never bind outside `127.0.0.1`, never fetch external CDNs, never send project data off-machine.

## Directory & Runtime

All review data lives inside the current project at `.review-board/<session-slug>/` (suggest adding `.review-board/` to `.gitignore`).

Resolve `<SKILL_DIR>` to the directory containing this `SKILL.md`.
- **Primary runtime (Node.js >= 18 or Bun)**: `node <SKILL_DIR>/scripts/cli.mjs ...` (or `bun <SKILL_DIR>/scripts/cli.mjs ...`)
- **Fallback runtime (Python 3 only)**: `python3 <SKILL_DIR>/scripts/server.py --root .review-board`

## Workflow Loop

### Step 1 — Research & Measure
Inspect the relevant codebase first. Gather hard numbers (counts, sizes, timings, dependencies) and identify the real decision points.

### Step 2 — Initialize Session & Start Server
```bash
node <SKILL_DIR>/scripts/cli.mjs init <session-slug> \
  --title "Human-Readable Review Title" \
  --subtitle "One-line scope and goal" \
  --mode architecture

node <SKILL_DIR>/scripts/cli.mjs serve --daemon --open <session-slug>
```
`serve --daemon` automatically reuses an existing healthy server for the workspace and prints the local URL (e.g. `http://127.0.0.1:4789/<session-slug>`).

### Step 3 — Write One Section at a Time
Outline all upcoming sections in `.review-board/<session-slug>/board.json` (marking unwritten blocks `"ready": false` so the human sees the full map), then write `.review-board/<session-slug>/sections/01-<topic>.md`.
Read `<SKILL_DIR>/references/authoring-guide.md` for the exact syntax of:
- ` ```metrics ` (evidence strip)
- ` ```layers ` (zero-coordinate responsive architecture layer diagram — preferred over raw SVG!)
- ` ```callout ` (`tone: keep | note | warn | risk`)
- ` ```proposal ` (`id`, `title`, `select: single|multi`, `current`, `problem`, `recommended`, `options`)
- Inline `<svg>` diagrams themed with PawKit CSS variables (`var(--pk-fg)`, `var(--pk-surface)`, `var(--pk-accent)`)
- Semantic anchors (`<!-- #anchor-id -->`)

Tell the user the URL and invite them to review Section 1, click options, leave comments, and click **Done · Copy for Agent** (or reply "看完了").

### Step 4 — Read Feedback & Reply Inline
When the human finishes reviewing a section, inspect all votes and open threads in one command:
```bash
node <SKILL_DIR>/scripts/cli.mjs status <session-slug> --json
```
For every open thread awaiting reply (`awaitingReply`), respond directly on the thread:
```bash
node <SKILL_DIR>/scripts/cli.mjs reply <session-slug> "<sectionId>::<anchorId>" "Your concrete reply here." --resolve
```
- Omit `--resolve` if you are asking a follow-up question that still needs human input.
- If you revise the section Markdown based on feedback, mark it revised so the human sees the updated revision badge:
```bash
node <SKILL_DIR>/scripts/cli.mjs mark <session-slug> <sectionId> revised
```
The browser updates live via SSE (< 50ms) without reload.

### Step 5 — Advance or Finalize
- If more sections remain, draft the next section (`02-<topic>.md`) incorporating prior decisions and notify the user.
- Once aligned, export the ADR decision log (and optional offline HTML snapshot):
```bash
node <SKILL_DIR>/scripts/cli.mjs export <session-slug> --snapshot
```
- Then translate `.review-board/<session-slug>/decisions.md` into a concrete, dependency-ordered plan of **small, reviewable PRs** (with acceptance criteria) before writing implementation code.
