# Review Board Authoring Guide

Each block is a plain Markdown file in `.review-board/<session>/sections/01-<name>.md`.
Every `##` heading automatically renders as a clean paper card with its own inline comment area at the bottom. Every ```` ```proposal ```` block renders as a dedicated decision card with an always-ready comment input.

## 1. Ideal Block Rhythm (Readable in 2–3 Minutes)

```markdown
# 1. 引擎核心

一句话说清这块负责什么、边界在哪。

```metrics
- label: 工具数
  value: 129
  delta: "约 24k token"
  tone: warning
```

## 结构图
```layers
...
```

## 一次调用怎么走
1. `cli` 读缓存目录 `catalog.json`，没引擎就先拉起一个。
2. `POST /v1/call/<tool>` 带当前目录和会话头。
3. ...

## 存了什么
| 位置 | 内容 | 谁写 |
| :--- | :--- | :--- |
| `run/endpoint.json` | 地址与令牌 | `engine.ts` |

## 该保留的
- 哪些设计已经很稳，不要动。

## 问题和提议
```proposal
...
```
```

---

## 2. Measured Facts (` ```metrics `)

````markdown
```metrics
- label: 工具数
  value: 129
  delta: "约 24k token"
  tone: warning
- label: P95 延迟
  value: 3.2s
  delta: "目标 < 1s"
  tone: success
```
````
Tones: `neutral` (default), `success`, `warning`, `danger`.

---

## 3. Declarative Layer Diagram (` ```layers `)

Zero coordinate math — wraps cleanly on any screen width:

````markdown
```layers
[入口层]
- CLI (Rust)
- Web / 桌面端

--> HTTP POST + SSE 事件流

[核心引擎]
- 鉴权与路由 !accent
- 任务调度 (最多等 45s) !hot
- 本地存储 !good
```
````
Optional trailing tones on any box: `!hot` (bottleneck), `!accent` (proposed change), `!good` (healthy / keep).

---

## 4. Proposals (` ```proposal `) — Keep Tight!

Prefer **1 short title + 1 clear sentence per option** (skip verbose `pros`/`cons` lines unless a complex trade-off truly requires them):

````markdown
```proposal
id: p1-transport
title: P1. 增量下行用什么传输方式
select: single
current: 每 5 秒轮询 14 个接口（单客户端 180 次/分钟）。
problem: 占移动端待机耗电 42%，双端编辑有 5 秒冲突窗口。
recommended: B
options:
  - key: A
    title: 纯 WebSocket
    summary: 延迟最低（15ms），但约 3.4% 企业代理会拦截 Upgrade，且需有状态负载均衡。
  - key: B
    title: SSE 下行 + 批量 POST 上行
    summary: 走标准 HTTP/2+，不挑代理、复用现有鉴权，原生支持 Last-Event-ID 断线续传。
  - key: C
    title: 自适应轮询退避（2s–30s）
    summary: 1 天能上、零基建改动，但解决不了多端近实时同步。
```
````

- Use `select: multi` when the reviewer can pick multiple items.
- Give each proposal a short stable `id` (e.g., `p1-transport`, `p2-outbox`).

---

## 5. Callouts & Semantic Anchors

````markdown
```callout
tone: keep
title: 原样保留
SQLite WAL 实测 4,200 次写入/秒无锁竞争，不动存储层，只换同步适配层。
```
````

Add `<!-- #stable-id -->` above a section body if you plan to rename the heading later without breaking existing comment links.

---

## 6. Planned Roadmap Sections (`ready: false`)

List all blocks up front in `board.json` so the top progress bar shows the whole map while keeping unwritten blocks dimmed:

```json
{
  "sections": [
    { "id": "01-core", "title": "引擎核心", "file": "sections/01-core.md" },
    { "id": "02-chat", "title": "聊天和 agent", "ready": false }
  ]
}
```
