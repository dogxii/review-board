# 改动动机与请求链路

这个 PR 共涉及 38 个文件，净删减 348 行代码。先不用逐行看 diff——下面把核心请求路径、合并掉的重复逻辑和 1 个需要你拍板的过期策略浓缩在这里。

```metrics
- label: 改动文件
  value: 38
  delta: "+842 / -1,190 行"
- label: 鉴权路径
  value: 3 → 1
  delta: "合并 REST / SSE / WS"
  tone: success
- label: P99 鉴权耗时
  value: 4.1ms
  delta: "-31ms (原 35.2ms)"
  tone: success
- label: 单测覆盖率
  value: 94.2%
  delta: "新增 19 个边界用例"
```

## 重构后的中间件链路

<!-- #middleware-layers -->
```layers
[入口适配层]
- REST Router (/api/*)
- SSE Stream (/v2/events)
- WebSocket Upgrade (/ws)

--> 统一构造 AuthContext

[统一鉴权中间件（本次新增）]
- 本地 JWKS 内存验签 (1.2ms) !accent
- 吊销列表 Bloom 过滤器 (0.3ms) !accent
- 租户配额只读缓存 !good

--> 注入 req.principal，下游业务零改动

[下游业务层（保持不变）]
- 27 个业务 Handler (仅删重复校验)
- 审计日志拦截器 !good
```

## 一次长连接请求怎么走

<!-- #stream-lifecycle -->
1. 握手阶段只执行一次 `verifyAccessToken()`，校验 JWT 签名与租户范围（`src/auth/middleware.ts`）。
2. 通过后将不可变的 `Principal` 挂载到连接上下文，不再在每个 SSE / WS 帧里重复查 Redis。
3. 当吊销事件通过 Pub/Sub 到达网关时，按 `sessionId` 精准踢掉对应活跃连接（实测端到端断开耗时 < 180ms）。
4. 原 `src/auth/legacySession.ts`（412 行）和 3 份手写 Header 解析工具函数整体删除。

```callout
tone: keep
title: 刻意没动的部分
OAuth 登录签发流程、Refresh Token 轮换表结构和审计日志格式完全未改动；本次 PR 只重构“请求进入后的验签与上下文注入”。
```

## 待拍板取舍

```proposal
id: p-token-expiry-midstream
title: 长连接运行期间 Access Token 过期怎么处理？
select: single
current: 旧代码每 60 秒轮询一次 Redis，若 Token 过期直接断开 SSE 连接，前端偶发丢消息。
problem: 改为握手一次验签后，若用户在 15 分钟 Access Token 过期后仍挂着长连接，需要明确超时处置方式。
recommended: B
options:
  - key: A
    title: 严格按 15 分钟到期立即断开
    summary: 安全语义最直白，客户端靠 EventSource 自动重连并附带新 Token。
    pros: 权限收敛最严格，服务端零额外状态
    cons: 每 15 分钟会触发一次全量重连抖动
  - key: B
    title: 到期前 60 秒下发 refresh 事件，宽限 90 秒后断开
    summary: 客户端收到静默续期事件后后台换新 Token 重连，对用户完全无感；超宽限仍未续期则断开。
    pros: 兼顾安全边界与零断流体验，代码仅增 ~40 行
    cons: 客户端 SDK 需监听一条新的 `auth:refresh` SSE 事件
  - key: C
    title: 仅在收到吊销事件时断开，不检查连接内过期
    summary: 只要会话未被显式退出或吊销，连接可一直保持。
    pros: 实现最简单，长连接最稳
    cons: 若角色权限被降级，需等手动吊销才能生效
```
