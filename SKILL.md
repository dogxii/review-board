---
name: review-board
description: Local interactive visual review, decision, and codebase-tour board (127.0.0.1) with live SSE sync, inline anchored comments, A/B/C proposal voting, layer diagrams, local screenshots, and interactive explorers. Use whenever the user asks for an architecture review, codebase/system/plugin tour or walkthrough, large PR guide, technical RFC, option trade-off, or design critique (架构评审、系统导览、代码走查、PR 导读、方案选型、页面评审) where the agent prepares structured blocks and the human reads, comments, or decides. Do NOT use for trivial edits or quick Q&A.
---

# Review Board

Always use this skill's built-in local server and CLI — **never write a throwaway `/tmp/.../server.ts`**.
The agent reads the codebase and writes plain Markdown + JSON under `.review-board/<session-slug>/`; the human reads clean cards, clicks A/B/C options, and comments inline in the browser (`127.0.0.1`). Replies appear live via SSE (< 50ms).

## Hard Rules (Non-Negotiable)

1. **Match the user's language and speak plainly.**
   - Use direct, human headings — never corporate buzzwords:
     - ZH: `结构图` / `一次调用怎么走` / `存了什么` / `该保留的` / `问题和提议`
     - EN: `Structure` / `How a call flows` / `What is stored` / `Keep as-is` / `Problems & Proposals`
2. **Measure before claiming.** Inspect real code first. Cite real filenames, routes, and measured numbers (`catalog.json`, `45s`, `129 tools ~24k tokens`). No vague adjectives without numbers.
3. **Short sentences, zero fluff.**
   - Flow steps: 1 short sentence per step with the concrete file/endpoint.
   - State/storage: 3-column table (`位置 | 内容 | 谁写` or `Where | What | Writer`), not paragraphs.
   - Always call out what works well and should be kept as-is.
4. **Single-line proposals (5-second scan).**
   - `current` = 1 fact, `problem` = 1 consequence, `options` = single-line `- A: What to do + trade-off.`
   - Never repeat the same point across `current`, `problem`, and `options`. Never stack multi-line title/subtitle/pros/cons unless explicitly asked.
5. **Chunk the pacing.** List all planned blocks in `board.json` up front (unwritten blocks `"ready": false`), write **Block 1** deeply, then stop and wait for the human.
6. **Direct replies + promote new trade-offs.**
   - Answer human questions in order, **conclusion first** (`1. 要。...` / `1. Yes. ...`), then verified code evidence.
   - If a comment uncovers a new decision, append a new proposal (`P4`) at the bottom of the section and note it in your reply.
   - **Append-only**: never delete or overwrite human comments in `comments.json`.
7. **Local-only privacy.** Bind `127.0.0.1` only. Suggest adding `.review-board/` to `.gitignore`.

## Choose the Right Mode

- **`architecture` (架构评审)**: Split by subsystem (1..N blocks). Each block: *1-line intro + measured facts → `结构图` → `一次调用怎么走` → `存了什么` → `该保留的` → `问题和提议`*.
- **`tour` (系统/模块导览)**: Explain how an unfamiliar subsystem works (0 proposals is totally fine!). Use screenshots (`img/`), ` ```tree `, ` ```layers `, interactive `.rb-explorer` panels, grades (`.rb-grade`), and inline Q&A.
- **`pr` (大 PR 导读)**: *Diff facts → `改了哪条路径` → `风险和回滚` table → `待拍板`*.
- **`rfc` / `spec` (方案选型 / 需求对齐)**: *Baseline facts → comparison table → A/B/C proposals*.

## Workflow

Resolve `<SKILL_DIR>` to the directory containing this `SKILL.md`.
- Primary runtime (Node >= 18 or Bun): `node <SKILL_DIR>/scripts/cli.mjs ...`
- Fallback runtime (Python 3 only): `python3 <SKILL_DIR>/scripts/server.py --root .review-board`

### 1. Research, Initialize & Start
Gather hard code measurements first, then initialize and launch (reuses any running server for the repo):
```bash
node <SKILL_DIR>/scripts/cli.mjs init <session-slug> \
  --title "评审或导览标题" \
  --subtitle "一句话范围说明" \
  --mode architecture

node <SKILL_DIR>/scripts/cli.mjs serve --daemon --open <session-slug>
```

### 2. Outline & Write Block 1
Read `<SKILL_DIR>/references/authoring-guide.md` for exact block syntax (`metrics`, `layers`, `tree`, `img/` screenshots, `.rb-explorer`, `proposal`).
1. List all planned sections in `.review-board/<session-slug>/board.json` (upcoming ones `"ready": false`).
2. Write `.review-board/<session-slug>/sections/01-<topic>.md`.
3. Place any local screenshots in `.review-board/<session-slug>/img/` and reference as `![说明](img/shot.png)`.
4. Give the user the URL and wait for their review.

### 3. Read Feedback & Reply Live
When the user says they finished reviewing a block:
```bash
node <SKILL_DIR>/scripts/cli.mjs status <session-slug> --json
```
Reply inline to every open thread (`awaitingReply`):
```bash
node <SKILL_DIR>/scripts/cli.mjs reply <session-slug> "<sectionId>::<anchorId>" "结论先行，附实测依据。" --resolve
```
Omit `--resolve` if waiting on follow-up. If you revised the section Markdown (or appended a new proposal), mark it revised so the top bar shows the update dot:
```bash
node <SKILL_DIR>/scripts/cli.mjs mark <session-slug> <sectionId> revised
```

### 4. Advance or Finalize
Draft the next block once the current block is aligned. When finished, export the ADR log and offline HTML snapshot, then break finalized decisions into small, reviewable PRs:
```bash
node <SKILL_DIR>/scripts/cli.mjs export <session-slug> --snapshot
```
