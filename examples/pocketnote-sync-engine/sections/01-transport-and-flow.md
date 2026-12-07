# Transport & Data Flow

PocketNote currently synchronizes notes by polling 14 REST endpoints every 5 seconds. Before rewriting the sync layer, this section establishes baseline measurements, maps the target pipeline, and isolates two architectural decisions.

```metrics
- label: Polling Requests
  value: 180 / min
  delta: "per active client"
  tone: warning
- label: Idle Battery Share
  value: 42%
  delta: "measured on iOS 18"
  tone: danger
- label: Avg Sync Delay
  value: 2.8s
  delta: "target < 150ms"
  tone: success
- label: Local DB Writes
  value: 4,200 / s
  delta: "SQLite WAL headroom"
```

## Target Sync Topology

<!-- #sync-topology-diagram -->
<svg viewBox="0 0 680 210" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="Target sync architecture">
  <defs>
    <marker id="rb-arrow" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
      <path d="M 0 1.5 L 8.5 5 L 0 8.5 z" fill="var(--pk-fg-3)" />
    </marker>
    <marker id="rb-arrow-accent" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
      <path d="M 0 1.5 L 8.5 5 L 0 8.5 z" fill="var(--pk-accent)" />
    </marker>
  </defs>

  <rect x="16" y="34" width="166" height="142" rx="14" fill="var(--pk-bg)" stroke="var(--pk-hairline)" />
  <text x="32" y="60" fill="var(--pk-fg)" font-family="var(--pk-font-sans)" font-size="13" font-weight="600">Client (Local-First)</text>
  <rect x="30" y="74" width="138" height="36" rx="9" fill="var(--pk-surface)" stroke="var(--pk-hairline)" />
  <text x="99" y="96" text-anchor="middle" fill="var(--pk-fg-2)" font-family="var(--pk-font-sans)" font-size="12">SQLite WAL Store</text>
  <rect x="30" y="122" width="138" height="36" rx="9" fill="var(--pk-fill)" />
  <text x="99" y="144" text-anchor="middle" fill="var(--pk-fg-2)" font-family="var(--pk-font-sans)" font-size="12">Outbox Mutation Queue</text>

  <rect x="256" y="34" width="176" height="142" rx="14" fill="var(--pk-accent-soft)" stroke="var(--pk-accent)" stroke-width="1" />
  <text x="272" y="60" fill="var(--pk-accent)" font-family="var(--pk-font-sans)" font-size="13" font-weight="600">Sync Gateway</text>
  <rect x="270" y="74" width="148" height="36" rx="9" fill="var(--pk-surface)" />
  <text x="344" y="96" text-anchor="middle" fill="var(--pk-fg)" font-family="var(--pk-font-sans)" font-size="12">POST /v2/sync/push</text>
  <rect x="270" y="122" width="148" height="36" rx="9" fill="var(--pk-surface)" />
  <text x="344" y="144" text-anchor="middle" fill="var(--pk-fg)" font-family="var(--pk-font-sans)" font-size="12">GET /v2/sync/stream</text>

  <rect x="506" y="34" width="158" height="142" rx="14" fill="var(--pk-bg)" stroke="var(--pk-hairline)" />
  <text x="522" y="60" fill="var(--pk-fg)" font-family="var(--pk-font-sans)" font-size="13" font-weight="600">State Authority</text>
  <rect x="520" y="74" width="130" height="36" rx="9" fill="var(--pk-surface)" stroke="var(--pk-hairline)" />
  <text x="585" y="96" text-anchor="middle" fill="var(--pk-fg-2)" font-family="var(--pk-font-sans)" font-size="12">Postgres Op-Log</text>
  <rect x="520" y="122" width="130" height="36" rx="9" fill="var(--pk-fill)" />
  <text x="585" y="144" text-anchor="middle" fill="var(--pk-fg-2)" font-family="var(--pk-font-sans)" font-size="12">LISTEN / NOTIFY</text>

  <line x1="184" y1="92" x2="252" y2="92" stroke="var(--pk-accent)" stroke-width="1.5" marker-end="url(#rb-arrow-accent)" />
  <text x="218" y="84" text-anchor="middle" fill="var(--pk-fg-3)" font-family="var(--pk-font-mono)" font-size="10">batched</text>

  <line x1="252" y1="140" x2="184" y2="140" stroke="var(--pk-fg-3)" stroke-width="1.5" marker-end="url(#rb-arrow)" />
  <text x="218" y="156" text-anchor="middle" fill="var(--pk-fg-3)" font-family="var(--pk-font-mono)" font-size="10">SSE delta</text>

  <line x1="434" y1="92" x2="502" y2="92" stroke="var(--pk-fg-3)" stroke-width="1.5" marker-end="url(#rb-arrow)" />
  <line x1="502" y1="140" x2="434" y2="140" stroke="var(--pk-fg-3)" stroke-width="1.5" marker-end="url(#rb-arrow)" />
</svg>

```callout
tone: keep
title: What works well — keep as-is
The local SQLite WAL storage layer and note serialization format (`note_v3`) have zero measured bottlenecks (4,200 writes/sec locally) and 98.6% test coverage. Keep both untouched and wrap only the network sync adapter.
```

## Decisions Needed

```proposal
id: p-transport
title: Transport protocol for downstream deltas
select: single
current: Clients poll 14 REST endpoints every 5 seconds regardless of activity.
problem: Polling burns 42% of idle mobile battery and leaves up to a 5-second conflict window when editing across two devices.
recommended: B
options:
  - key: A
    title: Pure WebSocket with binary framing
    summary: Lowest wire latency (~15ms), bidirectional stream over a single socket.
    pros: Sub-20ms push, compact binary delta framing
    cons: ~3.4% enterprise proxies drop Upgrade headers; requires sticky load-balancer sessions
  - key: B
    title: SSE downstream + batched HTTP POST upstream
    summary: Runs over standard HTTP/2 & HTTP/3, survives corporate proxies, reuses existing auth middleware.
    pros: Zero proxy failures, stateless POST scaling, built-in EventSource reconnect with Last-Event-ID
    cons: Slightly higher header overhead during high-frequency typing bursts
  - key: C
    title: Adaptive polling backoff (2s to 30s)
    summary: Minimal code diff; backs off when idle, speeds up while typing.
    pros: Ships in 1 day, zero infrastructure changes
    cons: Still fails near-realtime multi-device sync
```

```proposal
id: p-outbox-guarantees
title: Outbox queue guarantees for v1
select: multi
current: Failed HTTP writes retry 3 times in memory and are lost if the app is killed.
problem: Offline subway edits on mobile account for 61% of support tickets ("my edits vanished").
recommended: A, B
options:
  - key: A
    title: Persist outbox mutations in SQLite
    summary: Survives app restarts, crashes, and OS background kills with zero data loss.
    pros: Eliminates silent edit loss across restarts
    cons: Adds one lightweight migration table
  - key: B
    title: Client-generated idempotency keys
    summary: Deduplicates retried batches on the server using `(client_id, seq)` unique index.
    pros: Safe retries on flaky cellular links
    cons: Requires keeping dedup keys for 7 days
  - key: C
    title: Attachment background resumable upload
    summary: Chunked TUS uploads for images > 5MB while offline.
    pros: Better UX for heavy image notes
    cons: Adds ~4 days scope; can safely ship in Phase 2
```
