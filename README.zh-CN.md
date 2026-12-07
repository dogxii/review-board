<div align="center">

# Review Board

**别再在聊天框里争论架构了。**

面向 Coding Agent 的本地可视化对齐与决策评审板。<br/>
Agent 在本地写好结构化提议，你在安静的网页里点选 **A / B / C**、原地评论；Agent 读 JSON 原地回复（< 50ms 实时呈现），并把拍板结果拆成小 PR。

<p>
  <a href="https://github.com/dogxii/review-board/stargazers"><img src="https://img.shields.io/github/stars/dogxii/review-board?style=flat-square&color=0a7cff&labelColor=18181b" alt="GitHub Stars" /></a>
  <a href="./LICENSE"><img src="https://img.shields.io/badge/license-MIT-30c25a?style=flat-square&labelColor=18181b" alt="MIT License" /></a>
  <img src="https://img.shields.io/badge/依赖-0-111113?style=flat-square&labelColor=18181b" alt="零依赖" />
  <img src="https://img.shields.io/badge/网络-仅%20127.0.0.1-111113?style=flat-square&labelColor=18181b" alt="仅本机" />
  <img src="https://img.shields.io/badge/运行时-Node%20%7C%20Bun%20%7C%20Python3-111113?style=flat-square&labelColor=18181b" alt="Node / Bun / Python 3" />
</p>

<p>
  <a href="./README.md">English</a> ·
  <strong>简体中文</strong> ·
  <a href="https://dogxii.github.io/review-board/">在线试玩 ↗</a> ·
  <a href="./SKILL.md">SKILL.md</a>
</p>

</div>

<br/>

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="./.github/assets/preview-dark.svg" />
  <img src="./.github/assets/preview-light.svg" alt="Review Board — 左侧终端 Agent 与右侧本地评审板实时联动" width="100%" />
</picture>

<br/>

## 为什么做 Review Board

线性聊天框适合问答，不适合审阅跨模块架构并连续拍板 10 个权衡决策。Review Board 把媒介彻底分工：**人在安静的本地网页里看图、点选、留言；Agent 用最顺手的 Markdown + JSON 读写状态。**

| 对比 | 原有痛点 | Review Board |
| :--- | :--- | :--- |
| **聊天框 / Artifacts** | 单向预览；改意见要口述位置，聊几轮就丢上下文 | **双向定点、有状态**：原地评论与点选，Agent 原地回复不漏项 |
| **Google Docs / Notion** | 需要账号和云端同步，私有代码细节外发第三方 | **100% 本地优先**：纯文件就在仓库旁，仅监听 `127.0.0.1` |
| **GitHub PR Review** | 发生在写完代码之后，推翻方向成本极高 | **决策左移**：写代码前把方案对齐，也适合大 PR 逐块导读 |

---

## 核心亮点

- **零依赖，一步启动** — 原生运行在 Node.js（`>= 18`）、Bun 或 Python 3（标准库兜底）上。无需 `npm install`，无需构建，< 30ms 冷启动。
- **跨所有 Coding Agent** — Claude Code、Cursor、Codex、Antigravity、Gemini CLI 通用。磁盘上的纯文件（`sections/*.md`、`votes.json`、`comments.json`）就是全部协议。
- **外科手术式实时同步（< 50ms）** — 基于 SSE（`fs.watch`），Agent 写入回复后浏览器无闪烁原地更新，绝不打断你正在打字的草稿。
- **安静、低心智负担的阅读体验** — 平面纸感卡片、轻量顶部步骤进度条、提议卡 0 点击直达输入框、**浅色 / 暖纸 / 深色**三主题、**中英双语**、`⌘K` 快速跳转与默认静音的 WebAudio 触感微音效。
- **先测量，再下结论** — 原生内置 ```` ```metrics ```` 事实条、零坐标 ```` ```layers ```` 分层架构图、```` ```callout ```` 保留项卡片与 ```` ```proposal ```` 结构化提议卡。
- **闭环沉淀与安全分享** — 点「这块看完了」自动复制交接提示词；一键导出 ADR 决策记录 **`decisions.md`**，或打包**单文件离线 HTML 快照**发给同事。

---

## 快速开始

### 1. 3 秒启动本地交互 Demo

```bash
git clone https://github.com/dogxii/review-board.git
cd review-board
node scripts/cli.mjs serve --root examples --open
```

也可以免克隆直接在浏览器里点选试玩：**[在线交互 Demo ↗](https://dogxii.github.io/review-board/)**

内置两套完整中英双语场景范例：
- **架构评审** — *PocketNote 同步引擎重构评审*（实测事实条、SVG 拓扑图、`layers` 分层图、待写路线图）
- **大 PR 导读** — *PR #482 流式鉴权中间件重构*（38 文件改动导读、风险回滚矩阵、修订小蓝点提示）

### 2. 安装为 Agent Skill

```bash
# 通用路径（~/.agents/skills — Antigravity / Codex / Cursor 等）
ln -s /path/to/review-board ~/.agents/skills/review-board

# 或 Claude Code（全局或项目级）
ln -s /path/to/review-board ~/.claude/skills/review-board
```

装好后直接对你的 Agent 说：

> “写代码前，先用 review-board 帮我评审一下鉴权模块的重构方案。”

---

## 四步对齐节奏

1. **Agent 实测并起草第 1 块** — 先读代码拿数据，在 `board.json` 列出全貌路线图（待写块标 `ready: false`），先只深挖第 1 块并给出带推荐项的 A/B/C 提议。
2. **你在网页里点选与评论** — 点一下选项即表态，有疑虑直接在卡片底下留言，看完点 **这块看完了**。
3. **Agent 原地回复并推进** — 跑一条 `cli.mjs status --json` 读完所有表态与评论，逐条原地回复（浏览器 < 50ms 浮现），有新分歧直接追加提议卡，再推进第 2 块。
4. **定稿拆 PR** — 一键导出 `decisions.md`，把拍板结论拆成按依赖排序的小 PR 清单。

---

<details>
<summary><strong>写作语法与内置组件</strong></summary>

每个章节都是标准 Markdown（`.review-board/<session>/sections/`），支持 4 种结构化围栏块（完整规范见 [references/authoring-guide.md](./references/authoring-guide.md)）：

- ```` ```metrics ```` — 轻量横排实测事实条（先测量再下结论）
- ```` ```layers ```` — 零坐标响应式系统分层图（支持 `!hot`、`!accent`、`!good`）
- ```` ```callout ```` — `keep`（保留项）/ `note` / `warn` / `risk` 提示卡
- ```` ```proposal ```` — 单选 / 多选 A/B/C 提议卡，含现状、问题、推荐项与优缺点
- 原生透传内联 `<svg>`，使用主题 CSS 变量（`var(--pk-fg)`、`var(--pk-accent)`、`var(--pk-surface)`）即可自动适配浅色、暖纸与深色模式。

</details>

<details>
<summary><strong>CLI 命令与键盘快捷键</strong></summary>

```bash
node scripts/cli.mjs init my-rfc --title "同步引擎重构评审" --mode architecture
node scripts/cli.mjs serve --daemon --open my-rfc
node scripts/cli.mjs status my-rfc --json
node scripts/cli.mjs reply my-rfc "01-overview::p-transport" "已核对 Nginx 配置。" --resolve
node scripts/cli.mjs mark my-rfc 01-overview revised
node scripts/cli.mjs export my-rfc --snapshot
node scripts/cli.mjs stop

# 机器上没装 Node.js？用纯标准库 Python 3 兜底：
python3 scripts/server.py --root .review-board
```

| 快捷键 | 功能 |
| :--- | :--- |
| `⌘K` / `Ctrl+K` | 快速跳转与命令面板 |
| `j` / `k` | 切换到下一条 / 上一条提议 |
| `1` – `5` | 为当前聚焦提议选择 A – E |
| `c` | 聚焦当前提议评论框 |
| `⌘ Enter` | 发送评论 |
| `d` | 循环切换主题（**浅色 → 暖纸 → 深色**） |
| `m` | 开关静音触感微音效 |

</details>

<details>
<summary><strong>目录结构</strong></summary>

```text
review-board/
├── SKILL.md                  # 跨 Agent 技能协议与先测后论写作纪律
├── scripts/
│   ├── server.mjs            # 零依赖 Node/Bun 本地 HTTP + SSE 服务（仅 127.0.0.1）
│   ├── server.py             # 零依赖 Python 3 标准库兜底服务
│   ├── store.mjs             # 原子 JSON 存储、多语言解析、ADR 与离线快照导出
│   ├── cli.mjs               # Agent 与人通用的高速 CLI
│   └── build-demo.mjs        # 生成零后端 GitHub Pages 静态演示到 ./docs
├── assets/                   # 零构建前端（解析器、交互引擎、浅/暖纸/深三主题、微音效）
├── references/               # Agent 写作规范参考
├── examples/                 # 中英双语「架构评审」与「大 PR 导读」范例
├── docs/                     # 已构建好的 GitHub Pages 在线演示
└── tests/                    # 解析器、接口、多语言、CLI 与导出自动化测试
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
