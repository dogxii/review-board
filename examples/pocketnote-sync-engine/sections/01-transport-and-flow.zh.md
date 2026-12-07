# 传输层与数据流

PocketNote 当前每 5 秒轮询 14 个 REST 接口来同步笔记。在重写同步层之前，本块先给出现网基线测量数据、目标拓扑结构，并聚焦两个核心架构拍板点。

```metrics
- label: 轮询请求量
  value: 180 / min
  delta: "单活跃客户端"
  tone: warning
- label: 待机耗电占比
  value: 42%
  delta: "iOS 18 实测"
  tone: danger
- label: 平均同步延迟
  value: 2.8s
  delta: "目标 < 150ms"
  tone: success
- label: 本地写入吞吐
  value: 4,200 / s
  delta: "SQLite WAL 余量"
```

## 目标同步拓扑

<!-- #sync-topology-diagram -->
<svg viewBox="0 0 680 210" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="目标同步架构图">
  <defs>
    <marker id="rb-arrow" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
      <path d="M 0 1.5 L 8.5 5 L 0 8.5 z" fill="var(--pk-fg-3)" />
    </marker>
    <marker id="rb-arrow-accent" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
      <path d="M 0 1.5 L 8.5 5 L 0 8.5 z" fill="var(--pk-accent)" />
    </marker>
  </defs>

  <rect x="16" y="34" width="166" height="142" rx="14" fill="var(--pk-bg)" stroke="var(--pk-hairline)" />
  <text x="32" y="60" fill="var(--pk-fg)" font-family="var(--pk-font-sans)" font-size="13" font-weight="600">客户端（本地优先）</text>
  <rect x="30" y="74" width="138" height="36" rx="9" fill="var(--pk-surface)" stroke="var(--pk-hairline)" />
  <text x="99" y="96" text-anchor="middle" fill="var(--pk-fg-2)" font-family="var(--pk-font-sans)" font-size="12">SQLite WAL 存储</text>
  <rect x="30" y="122" width="138" height="36" rx="9" fill="var(--pk-fill)" />
  <text x="99" y="144" text-anchor="middle" fill="var(--pk-fg-2)" font-family="var(--pk-font-sans)" font-size="12">本地 Outbox 队列</text>

  <rect x="256" y="34" width="176" height="142" rx="14" fill="var(--pk-accent-soft)" stroke="var(--pk-accent)" stroke-width="1" />
  <text x="272" y="60" fill="var(--pk-accent)" font-family="var(--pk-font-sans)" font-size="13" font-weight="600">同步网关</text>
  <rect x="270" y="74" width="148" height="36" rx="9" fill="var(--pk-surface)" />
  <text x="344" y="96" text-anchor="middle" fill="var(--pk-fg)" font-family="var(--pk-font-sans)" font-size="12">POST /v2/sync/push</text>
  <rect x="270" y="122" width="148" height="36" rx="9" fill="var(--pk-surface)" />
  <text x="344" y="144" text-anchor="middle" fill="var(--pk-fg)" font-family="var(--pk-font-sans)" font-size="12">GET /v2/sync/stream</text>

  <rect x="506" y="34" width="158" height="142" rx="14" fill="var(--pk-bg)" stroke="var(--pk-hairline)" />
  <text x="522" y="60" fill="var(--pk-fg)" font-family="var(--pk-font-sans)" font-size="13" font-weight="600">状态权威层</text>
  <rect x="520" y="74" width="130" height="36" rx="9" fill="var(--pk-surface)" stroke="var(--pk-hairline)" />
  <text x="585" y="96" text-anchor="middle" fill="var(--pk-fg-2)" font-family="var(--pk-font-sans)" font-size="12">Postgres 操作日志</text>
  <rect x="520" y="122" width="130" height="36" rx="9" fill="var(--pk-fill)" />
  <text x="585" y="144" text-anchor="middle" fill="var(--pk-fg-2)" font-family="var(--pk-font-sans)" font-size="12">LISTEN / NOTIFY</text>

  <line x1="184" y1="92" x2="252" y2="92" stroke="var(--pk-accent)" stroke-width="1.5" marker-end="url(#rb-arrow-accent)" />
  <text x="218" y="84" text-anchor="middle" fill="var(--pk-fg-3)" font-family="var(--pk-font-sans)" font-size="10.5">批量上行</text>

  <line x1="252" y1="140" x2="184" y2="140" stroke="var(--pk-fg-3)" stroke-width="1.5" marker-end="url(#rb-arrow)" />
  <text x="218" y="156" text-anchor="middle" fill="var(--pk-fg-3)" font-family="var(--pk-font-sans)" font-size="10.5">SSE 增量下行</text>

  <line x1="434" y1="92" x2="502" y2="92" stroke="var(--pk-fg-3)" stroke-width="1.5" marker-end="url(#rb-arrow)" />
  <line x1="502" y1="140" x2="434" y2="140" stroke="var(--pk-fg-3)" stroke-width="1.5" marker-end="url(#rb-arrow)" />
</svg>

```callout
tone: keep
title: 现状中做得好的部分 — 原样保留
本地 SQLite WAL 存储层和笔记序列化格式（`note_v3`）经压测无瓶颈（本地 4,200 次写入/秒），且单元测试覆盖率达 98.6%。这两块原样保留，仅替换网络同步适配层。
```

## 待拍板提议

```proposal
id: p-transport
title: 增量下行传输协议选型
select: single
current: 客户端无论是否有编辑动作，均每 5 秒轮询 14 个 REST 接口。
problem: 轮询占移动端待机耗电的 42%，且双设备同时编辑时存在最高 5 秒的冲突窗口。
recommended: B
options:
  - key: A
    title: 纯 WebSocket + 二进制帧
    summary: 单连接双向通信，网络延迟最低（约 15ms）。
    pros: 20ms 内推送，二进制增量载荷紧凑
    cons: 约 3.4% 企业代理会拦截 Upgrade 头；负载均衡需维护有状态会话粘滞
  - key: B
    title: SSE 下行推送 + 批量 HTTP POST 上行
    summary: 原生运行在 HTTP/2 与 HTTP/3 之上，穿透企业代理且直接复用现有鉴权中间件。
    pros: 代理零失败、POST 完全无状态易扩容、原生支持 Last-Event-ID 断线续传
    cons: 高频连续打字时请求头开销略高于 WebSocket
  - key: C
    title: 自适应轮询退避（2 秒至 30 秒）
    summary: 代码改动最小；无操作时自动拉长间隔，编辑时缩短间隔。
    pros: 1 天即可上线，基础设施零改动
    cons: 依然无法解决多设备近实时同步与冲突窗口问题
```

```proposal
id: p-outbox-guarantees
title: v1 离线写入队列（Outbox）保障范围
select: multi
current: HTTP 写入失败后仅在内存中重试 3 次，App 被系统杀后台后直接丢失。
problem: 地铁等弱网环境下的离线编辑丢失，占近期用户工单的 61%。
recommended: A, B
options:
  - key: A
    title: 将 Outbox 变更持久化到 SQLite
    summary: 应用重启、闪退或被系统强杀后仍可完整恢复未同步变更。
    pros: 彻底消除静默丢稿问题
    cons: 新增一张轻量级本地迁移表
  - key: B
    title: 客户端生成幂等键（Idempotency Key）
    summary: 服务端通过 `(client_id, seq)` 唯一索引自动去重弱网下的重复批次提交。
    pros: 弱网重试绝对安全，不产生重复笔记或脏数据
    cons: 服务端需保留 7 天去重索引
  - key: C
    title: 离线大附件断点续传
    summary: 对大于 5MB 的图片附件接入 TUS 分片后台续传。
    pros: 重度图文笔记体验更好
    cons: 增加约 4 天工期，可安全放到二期推进
```
