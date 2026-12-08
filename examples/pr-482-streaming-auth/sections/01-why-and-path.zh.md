# 改动动机与请求链路

这个 PR 改了 38 个文件，净删 348 行代码。先不用逐行翻 diff——这里把合并后的链路、刻意没动的部分，以及 1 个需要拍板的过期策略浓缩出来。

```metrics
- label: 改动文件
  value: 38
  delta: "+842 / -1,190 行"
- label: 鉴权路径
  value: 3 → 1
  delta: "合并 REST / SSE / WS"
  tone: success
- label: P99 鉴权
  value: 4.1ms
  delta: "原 35.2ms"
  tone: success
- label: 单测覆盖
  value: 94.2%
  delta: "新增 19 条边界用例"
```

## 结构图

<!-- #middleware-layers -->
```layers
[入口适配层]
- REST Router (/api/*)
- SSE Stream (/v2/events)
- WebSocket Upgrade (/ws)

--> 统一构造 AuthContext

[统一鉴权中间件（新增）]
- 本地 JWKS 验签 (1.2ms) !accent
- 吊销 Bloom 过滤器 (0.3ms) !accent
- 租户配额只读缓存 !good

--> 注入 req.principal，下游零改动

[下游业务层（不变）]
- 27 个业务 Handler (仅删重复校验)
- 审计日志拦截器 !good
```

## 一次长连接怎么走

<!-- #stream-lifecycle -->
1. 握手阶段只调一次 `verifyAccessToken()` 校验 JWT 签名和租户范围（`src/auth/middleware.ts`）。
2. 通过后将不可变 `Principal` 挂到连接上下文，不再在每个 SSE / WS 帧里查 Redis。
3. 收到 Pub/Sub 吊销事件时，按 `sessionId` 精准踢掉活跃连接（实测断开 < 180ms）。
4. 删掉旧 `src/auth/legacySession.ts`（412 行）和 3 份重复 Header 解析函数。

## 该保留的

- OAuth 签发流程、Refresh Token 轮换表和审计日志格式完全未动，只重构入口验签。

## 问题和提议

```proposal
id: p-token-expiry-midstream
title: P1. 长连接运行期间 Access Token 过期怎么处理
select: single
current: 旧代码每 60 秒轮询 Redis，过期直接断 SSE，前端偶发丢消息。
problem: 改为握手一次验签后，15 分钟 Access Token 过期时需明确处置边界。
recommended: B
options:
  - key: A
    title: 到期立即断开
    summary: 安全语义最直白、服务端零状态，但每 15 分钟会触发一次全量重连抖动。
  - key: B
    title: 到期前 60 秒发 `auth:refresh`，宽限 90 秒后断开
    summary: 客户端静默换 Token 无感重连，兼顾安全与不断流，仅增约 40 行代码。
  - key: C
    title: 仅收到吊销事件时断开，不查连接内过期
    summary: 实现最简单、长连接最稳，但角色降权需等手动吊销才生效。
```
