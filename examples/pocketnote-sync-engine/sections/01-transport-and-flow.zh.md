# 传输层与数据流

现在客户端靠每 5 秒轮询 14 个 REST 接口同步笔记。这块先把实测基线、目标调用路径和本地存储讲清，再拍板两个最核心的改动。

```metrics
- label: 轮询请求
  value: 180 次/分
  delta: "单活跃客户端"
  tone: warning
- label: 待机耗电
  value: 42%
  delta: "iOS 18 实测"
  tone: danger
- label: 同步延迟
  value: 2.8s
  delta: "目标 < 150ms"
  tone: success
- label: 本地写入
  value: 4,200 次/秒
  delta: "SQLite WAL"
```

## 结构图

<!-- #sync-topology-diagram -->
```layers
[客户端 · 本地优先]
- SQLite WAL 存储 (4,200/s) !good
- 本地 Outbox 队列 (杀进程会丢) !hot

--> 批量 POST 上行 / SSE 增量下行

[同步网关]
- POST /v2/sync/push !accent
- GET /v2/sync/stream !accent

--> Postgres LISTEN / NOTIFY 唤醒

[状态权威层]
- Postgres 操作日志 (仅追加) !good
- 7 天幂等去重索引
```

## 一次同步怎么走

<!-- #sync-flow -->
1. 编辑器修改笔记后直接落本地 SQLite WAL（`local/db.ts`），界面零等待。
2. 变更同时写入本地 `outbox` 表，每 300ms 合并成一批发给 `POST /v2/sync/push`。
3. 网关按 `(client_id, seq)` 去重后写入 Postgres 操作日志，再发一条 `NOTIFY` 唤醒在线连接。
4. 其他端通过 `GET /v2/sync/stream`（SSE）收到增量；断线重连带 `Last-Event-ID` 从操作日志补齐，不丢事件。

## 存了什么

| 位置 | 内容 | 谁写 |
| :--- | :--- | :--- |
| 本地 `notes.db`（WAL） | 笔记全文与块级版本 | `local/db.ts` |
| 本地 `outbox` 表 | 待上行变更批次与幂等键 | `sync/outbox.ts` |
| 服务端 `op_log` | 按笔记递增的权威操作日志 | `gateway/push.ts` |

## 该保留的

- 本地 SQLite WAL 存储层实测 4,200 次写入/秒无锁竞争，单元测试覆盖 98.6%，原样保留。
- 笔记序列化格式 `note_v3` 已稳定运行两代版本，不动格式，只换网络同步适配层。

## 问题和提议

```proposal
id: p-transport
title: P1. 增量下行用什么传输方式
select: single
current: 客户端无论是否在编辑，每 5 秒轮询 14 个 REST 接口。
problem: 占移动端待机耗电 42%，双设备同时编辑有最高 5 秒冲突窗口。
recommended: B
options:
  - key: A
    title: 纯 WebSocket + 二进制帧
    summary: 延迟最低（约 15ms），但约 3.4% 企业代理会拦截 Upgrade，且负载均衡需维护会话粘滞。
  - key: B
    title: SSE 下行推送 + 批量 HTTP POST 上行
    summary: 走标准 HTTP/2+，穿透代理且直接复用现有鉴权，原生支持 Last-Event-ID 断线续传。
  - key: C
    title: 自适应轮询退避（2 秒到 30 秒）
    summary: 1 天能上、零基建改动，但解决不了多设备近实时同步。
```

```proposal
id: p-outbox-guarantees
title: P2. v1 离线写入队列（Outbox）要做到哪几项
select: multi
current: HTTP 写入失败后仅在内存重试 3 次，App 被杀后台直接丢稿。
problem: 地铁弱网丢稿占近期用户工单的 61%。
recommended: A, B
options:
  - key: A
    title: Outbox 持久化到 SQLite
    summary: 重启或被系统强杀后完整恢复未同步变更，彻底消除静默丢稿。
  - key: B
    title: 客户端生成幂等键 `(client_id, seq)`
    summary: 弱网重复提交在服务端自动去重（保留 7 天索引），不产生重复笔记。
  - key: C
    title: 大附件（> 5MB）后台断点续传
    summary: 接入 TUS 分片上传，但多 ~4 天工期，可安全放到二期。
```
