# Why & Request Path

This PR changes 38 files with a net reduction of 348 lines. Before reading file diffs, here is the unified path, what stayed untouched, and one expiry trade-off to settle.

```metrics
- label: Files Changed
  value: 38
  delta: "+842 / -1,190 LOC"
- label: Auth Paths
  value: 3 → 1
  delta: "REST + SSE + WS"
  tone: success
- label: P99 Auth
  value: 4.1ms
  delta: "was 35.2ms"
  tone: success
- label: Coverage
  value: 94.2%
  delta: "+19 edge tests"
```

## Structure

<!-- #middleware-layers -->
```layers
[Ingress]
- REST Router (/api/*)
- SSE Stream (/v2/events)
- WebSocket Upgrade (/ws)

--> build AuthContext

[Unified Auth Middleware (New)]
- Local JWKS Verify (1.2ms) !accent
- Revocation Bloom Filter (0.3ms) !accent
- Read-only Tenant Cache !good

--> attach req.principal

[Handlers (Untouched)]
- 27 Route Handlers (boilerplate removed)
- Audit Log Interceptor !good
```

## How a Stream Flows

<!-- #stream-lifecycle -->
1. Handshake runs `verifyAccessToken()` once to validate JWT signature and tenant scopes (`src/auth/middleware.ts`).
2. An immutable `Principal` attaches to the connection context, removing per-frame Redis lookups.
3. Revocation events over Pub/Sub evict matching active connections by `sessionId` (< 180ms measured).
4. Deletes `src/auth/legacySession.ts` (412 LOC) and 3 duplicate header parsers.

## Keep As-Is

- OAuth token issuance, refresh-token rotation tables, and audit log schemas are untouched.

## Problems & Proposals

```proposal
id: p-token-expiry-midstream
title: P1. Active stream behavior when access token expires
select: single
current: Legacy code polls Redis every 60s and drops SSE abruptly on expiry.
problem: With handshake-only verification, we need a clear rule once a 15m token expires mid-stream.
recommended: B
options:
  - key: A
    title: Hard disconnect at exact 15m expiry
    summary: Strictest boundary with zero server state, but triggers reconnect jitter every 15 minutes.
  - key: B
    title: Send `auth:refresh` 60s early + 90s grace window
    summary: Client swaps tokens silently with zero visible drop; server closes if unrefreshed (~40 LOC).
  - key: C
    title: Disconnect only on explicit revocation
    summary: Simplest and steadiest connections, but role downgrades wait for manual revocation.
```
