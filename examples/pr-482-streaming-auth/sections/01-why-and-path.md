# Why & Request Path

This PR touches 38 files with a net reduction of 348 lines. Before diving into line-by-line diffs, here is the unified request path, what was intentionally left untouched, and one expiry trade-off that needs sign-off.

```metrics
- label: Files Changed
  value: 38
  delta: "+842 / -1,190 LOC"
- label: Auth Paths
  value: 3 → 1
  delta: "REST + SSE + WS unified"
  tone: success
- label: P99 Auth Latency
  value: 4.1ms
  delta: "-31ms (was 35.2ms)"
  tone: success
- label: Test Coverage
  value: 94.2%
  delta: "+19 edge-case tests"
```

## Unified Middleware Chain

<!-- #middleware-layers -->
```layers
[Ingress Adapters]
- REST Router (/api/*)
- SSE Stream (/v2/events)
- WebSocket Upgrade (/ws)

--> build normalized AuthContext

[Unified Auth Middleware (New)]
- In-memory JWKS Verify (1.2ms) !accent
- Revocation Bloom Filter (0.3ms) !accent
- Read-only Tenant Quota Cache !good

--> attach req.principal (handlers unchanged)

[Business Layer (Untouched)]
- 27 Route Handlers (boilerplate removed)
- Audit Log Interceptor !good
```

## Streaming Request Lifecycle

<!-- #stream-lifecycle -->
1. Handshake runs `verifyAccessToken()` once to validate JWT signature and tenant scopes (`src/auth/middleware.ts`).
2. An immutable `Principal` attaches to the connection context, eliminating per-frame Redis lookups.
3. When a revocation event arrives over Pub/Sub, the gateway evicts matching active connections by `sessionId` (< 180ms measured).
4. Removes `src/auth/legacySession.ts` (412 LOC) and 3 duplicate header-parsing helpers.

```callout
tone: keep
title: Intentionally untouched
OAuth token issuance, refresh-token rotation tables, and audit log schemas are completely unchanged. This PR only unifies ingress verification and context injection.
```

## Trade-off to Sign Off

```proposal
id: p-token-expiry-midstream
title: How should active streams behave when an access token expires?
select: single
current: Legacy code polls Redis every 60s and drops the SSE socket abruptly on expiry, occasionally losing in-flight events.
problem: With handshake-only verification, we need a clear policy once a 15-minute access token expires on a live connection.
recommended: B
options:
  - key: A
    title: Hard disconnect at exact 15m expiry
    summary: Strictest security boundary; client relies on EventSource auto-reconnect with a fresh token.
    pros: Simplest semantics, zero extra server state
    cons: Periodic reconnect jitter every 15 minutes
  - key: B
    title: Send `auth:refresh` event 60s early + 90s grace window
    summary: Client silently swaps tokens and reconnects seamlessly; server closes socket if unrefreshed after grace window.
    pros: Clean security boundary with zero visible interruption (~40 LOC)
    cons: Client SDK listens to one new `auth:refresh` SSE event
  - key: C
    title: Disconnect only on explicit revocation
    summary: Live streams remain open as long as the session is not revoked.
    pros: Simplest code, zero reconnect churn
    cons: Role downgrades wait for explicit session revocation
```
