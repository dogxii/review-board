# Review Board Authoring Guide

Every section is a plain Markdown file in `.review-board/<session>/sections/01-<name>.md`.
Each `##` heading automatically wraps its content into a clean card with an embedded inline comment area at the bottom. Each ```` ```proposal ```` renders as its own decision card with a 0-click comment bar.

## 1. Block Templates

### Architecture / Review Block (2–3 min read)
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

### Tour / Walkthrough Block (0 proposals allowed)
Use when walking a human through an existing system, plugin architecture, or UI:
- Lead with a 1-sentence verdict + measured `metrics`
- Put local screenshots in `.review-board/<session>/img/` and embed via `![caption](img/demo.png)`
- Show directory structure with ` ```tree ` and architecture with ` ```layers `
- Use `.rb-explorer` for clickable master-detail inspection (e.g., 10 hooks or endpoints without long vertical scroll)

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
  tone: success
```
````
Tones: `neutral` (default), `success`, `warning`, `danger`.

---

## 3. Declarative Layer Diagram (` ```layers `)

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
Box tones: `!hot` (bottleneck), `!accent` (proposed change), `!good` (healthy / keep).

---

## 4. File Tree (` ```tree `) & Local Screenshots

````markdown
```tree
plugins/
├── manifest.json     # 声明权限与入口
├── hooks/            # 生命周期钩子
└── ui/panel.tsx      # 侧边栏面板
```

![主界面插件入口与运行态](img/plugin-panel.png)
````
Place images inside `.review-board/<session>/img/`. They are served automatically at `/api/sessions/<slug>/files/img/...` and auto-inlined as base64 in offline HTML snapshots.

---

## 5. Single-Line Proposals (` ```proposal `)

Always prefer single-line `- A: ...` options (no multi-line title/subtitle/pros/cons stack). Do not repeat the same fact across `current`, `problem`, and `options`:

````markdown
```proposal
id: p1-transport
title: P1. 增量下行用什么传输方式
select: single
current: 每 5 秒轮询 14 个接口（单客户端 180 次/分钟）。
problem: 占移动端待机耗电 42%，双端编辑有 5 秒冲突窗口。
recommended: B
options:
  - A: 纯 WebSocket，延迟最低（15ms），但约 3.4% 企业代理拦截 Upgrade，需维护会话粘滞。
  - B: SSE 下行 + 批量 POST 上行，走标准 HTTP/2+、穿透代理，原生支持 Last-Event-ID 断线续传。
  - C: 自适应轮询退避（2s–30s），1 天能上、零基建改动，但解决不了近实时同步。
```
````
Use `select: multi` for multi-select decisions.

---

## 6. Interactive Tour Primitives (Optional HTML Pass-Through)

When a tour or audit needs richer layout inside a card, these built-in classes work out of the box (auto Light / Paper / Dark):

- **Interactive Explorer** (clickable left list → right detail panel, auto-wired by `app.js`):
```html
<div class="rb-explorer">
  <div class="keys">
    <div class="group">生命周期</div>
    <button data-pick="init"><code>onInit</code><small>启动</small></button>
    <button data-pick="call"><code>onCall</code><small>调用</small></button>
  </div>
  <div>
    <div data-show="init"><p>启动时校验 manifest 并注册工具。</p></div>
    <div data-show="call"><p>每次调用前检查权限与配额。</p></div>
  </div>
</div>
```
- **Two-column comparison**: `<div class="rb-two"><div class="rb-card plus"><h3>做得好</h3>...</div><div class="rb-card minus"><h3>短板</h3>...</div></div>`
- **Score grades**: `<span class="rb-grade g-a">A</span>` (`g-a`, `g-b`, `g-c`, `g-d`)
- **Horizontal 3-step cards**: `<div class="rb-steps-h"><div><h3>步骤名</h3><p>说明</p></div>...</div>`
- **Coverage matrix**: `<table class="rb-matrix">...<td class="y"></td>...</table>`
- **Comparison indicators**: `<span class="yes">支持</span>` / `<span class="part">部分</span>` / `<span class="no">无</span>`

---

## 7. Planned Roadmap Sections (`ready: false`)

Declare the full block outline in `board.json` up front so the top bar shows total scope while unwritten blocks remain dimmed:

```json
{
  "sections": [
    { "id": "01-core", "title": "引擎核心", "file": "sections/01-core.md" },
    { "id": "02-chat", "title": "聊天和 agent", "ready": false }
  ]
}
```
