---
name: review-board
description: Spin up a local, interactive visual alignment & decision board for architecture reviews, RFCs, PR walkthroughs, tech selection, and design critiques. Use whenever the agent has researched code/options and needs the human to review structured sections, vote on A/B/C proposals, and leave anchored inline comments before writing code.
---

# Review Board

Turn messy linear chat alignment into a calm, local decision page (`127.0.0.1`).
The agent writes plain Markdown + JSON on disk; the human reads clean cards, clicks A/B/C choices, and leaves inline comments. Replies stream live via SSE.

## Writing Discipline (The Secret Sauce — Follow Strictly)

Your writing quality matters more than any UI feature. Write like a principal engineer walking a teammate through the real codebase on a whiteboard:

1. **Match the user's language & speak plainly.**
   - Write in the same language the user is speaking (natural Chinese if they talk in Chinese; crisp English if English).
   - Use **direct, concrete headings** — never corporate jargon:
     - Good (ZH): `结构图` / `一次调用怎么走` / `存了什么` / `该保留的` / `问题和提议`
     - Good (EN): `Structure` / `How a call flows` / `What is stored` / `Keep as-is` / `Problems & Proposals`
     - Bad: *"Systemic Architectural Overview & Persistence Paradigm"*
2. **Measure before claiming.** Count files, endpoints, tools, tokens, LOC, or latency first. Cite real filenames, routes, and numbers (`catalog.json`, `45s timeout`, `129 tools ~24k tokens`). Ban vague adjectives without numbers.
3. **Short sentences, clear causal logic.**
   - Every numbered flow step = 1 short sentence with the real entry point / file / behavior.
   - Use a compact **3-column table** (`位置 | 内容 | 谁写` or `Where | What | Writer`) for state/storage instead of prose.
   - Explicitly list **what works well and should be kept as-is** so nothing good gets over-engineered.
4. **Keep proposals razor-tight (5–6 lines total, 5-second scan).**
   - `current`: 1 concrete fact. `problem`: 1 concrete consequence with numbers. Do **not** repeat the same point across `current`, `problem`, and `options`.
   - `options` (`A` / `B` / `C`): **single-line shorthand `- A: One clear sentence stating what to do and its trade-off.`** (no multi-line title + subtitle + pros/cons stack).
   - Always mark `recommended` and make every option genuinely distinct and buildable.
5. **Chunk the pacing.** Outline all planned blocks in `board.json` up front (unwritten ones `"ready": false`), write **Block 1** deeply, stop and let the human review it. Never dump 8 blocks at once.
6. **Direct replies + promote new questions into proposals.**
   - When replying to human comments, match their numbering and **put the direct answer first** (`1. Yes. ...` / `1. 要。...`), followed by verified code evidence.
   - If a comment uncovers a new decision, append a new `proposal` card at the bottom of the section and tell the human in the reply (e.g. *"Added P4 at the bottom for you to pick."*).
   - NEVER overwrite or delete human comments — append `author: "agent"` replies only.
7. **100% local & private.** Bind `127.0.0.1` only. Never send project data off-machine.

## Mode Skeletons

Pick the cleanest block structure for the task:
- **Architecture Review (`mode: architecture`)**: Split by subsystem (1..N blocks). Each block: *1-line intro + measured facts → `结构图 / Structure` (`layers`) → `一次调用怎么走 / How a call flows` (numbered steps) → `存了什么 / What is stored` (3-col table) → `该保留的 / Keep as-is` → `问题和提议 / Proposals`*.
- **PR Walkthrough (`mode: pr`)**: *Diff facts → `改了哪条路径 / Request path` → `风险和回滚 / Risks & rollback` (table) → `待拍板 / Decisions`*.
- **Tech Selection / RFC (`mode: rfc`)**: *Baseline facts → `方案对比 / Comparison` (table) → `提议 / Proposals`*.
- **Spec / Design Alignment (`mode: spec`)**: *Flow steps → Edge cases → Open decisions as A/B/C cards*.

## Runtime & Workflow

Data lives in the current workspace at `.review-board/<session-slug>/` (suggest adding `.review-board/` to `.gitignore`).
Resolve `<SKILL_DIR>` to the directory containing this `SKILL.md`.
- **Node.js >= 18 or Bun**: `node <SKILL_DIR>/scripts/cli.mjs ...`
- **Python 3 fallback**: `python3 <SKILL_DIR>/scripts/server.py --root .review-board`

### Step 1 — Measure & Initialize
Inspect the codebase and gather real numbers first. Then initialize and launch:
```bash
node <SKILL_DIR>/scripts/cli.mjs init <session-slug> \
  --title "架构评审" \
  --subtitle "One-line scope" \
  --mode architecture

node <SKILL_DIR>/scripts/cli.mjs serve --daemon --open <session-slug>
```

### Step 2 — Outline & Draft Block 1
List all planned blocks in `.review-board/<session-slug>/board.json` (mark upcoming blocks `"ready": false`), then write `sections/01-<topic>.md` following `<SKILL_DIR>/references/authoring-guide.md`.
Share the local URL with the user and wait for them to review and reply.

### Step 3 — Read Feedback & Reply Inline
```bash
node <SKILL_DIR>/scripts/cli.mjs status <session-slug> --json
```
Reply to every open thread (`awaitingReply`):
```bash
node <SKILL_DIR>/scripts/cli.mjs reply <session-slug> "<sectionId>::<anchorId>" "Direct answer first, then facts." --resolve
```
Omit `--resolve` if you still need human input. If you edited the section Markdown (e.g., added a new proposal), run:
```bash
node <SKILL_DIR>/scripts/cli.mjs mark <session-slug> <sectionId> revised
```

### Step 4 — Advance or Finalize
Draft the next block once the current block is aligned. When done, export the ADR log and split finalized decisions into **small, reviewable PRs**:
```bash
node <SKILL_DIR>/scripts/cli.mjs export <session-slug> --snapshot
```
