# Transport & Data Flow

Clients currently sync by polling 14 REST endpoints every 5 seconds. This block establishes baseline numbers, the target call path, what is stored where, and two decisions to lock down first.

```metrics
- label: Polling Requests
  value: 180 / min
  delta: "per active client"
  tone: warning
- label: Idle Battery
  value: 42%
  delta: "iOS 18 measured"
  tone: danger
- label: Sync Delay
  value: 2.8s
  delta: "target < 150ms"
  tone: success
- label: Local Writes
  value: 4,200 / s
  delta: "SQLite WAL"
```

## Structure

<!-- #sync-topology-diagram -->
```layers
[Client · Local-First]
- SQLite WAL Store (4,200/s) !good
- Outbox Queue (lost on kill) !hot

--> batched POST upstream / SSE delta downstream

[Sync Gateway]
- POST /v2/sync/push !accent
- GET /v2/sync/stream !accent

--> Postgres LISTEN / NOTIFY wake-up

[State Authority]
- Postgres Op-Log (append-only) !good
- 7d Idempotency Index
```

## How a Sync Flows

<!-- #sync-flow -->
1. Edits commit straight to local SQLite WAL (`local/db.ts`) with zero UI wait.
2. Each edit appends to the local `outbox` table and batches every 300ms to `POST /v2/sync/push`.
3. Gateway deduplicates by `(client_id, seq)`, writes to Postgres `op_log`, and fires `NOTIFY` to wake active streams.
4. Other devices receive deltas over `GET /v2/sync/stream` (SSE); reconnects pass `Last-Event-ID` to replay missed rows directly from `op_log`.

## What Is Stored

| Where | What | Writer |
| :--- | :--- | :--- |
| Local `notes.db` (WAL) | Note content & per-block versions | `local/db.ts` |
| Local `outbox` table | Pending mutation batches & idempotency keys | `sync/outbox.ts` |
| Server `op_log` | Authoritative append-only per-note log | `gateway/push.ts` |

## Keep As-Is

- Local SQLite WAL handles 4,200 writes/sec with zero lock contention and 98.6% test coverage — keep untouched.
- Note wire format `note_v3` has been stable for two releases — swap only the network sync adapter.

## Problems & Proposals

```proposal
id: p-transport
title: P1. Transport protocol for downstream deltas
select: single
current: Clients poll 14 REST endpoints every 5 seconds regardless of activity.
problem: Burns 42% of idle mobile battery and leaves a 5s conflict window across devices.
recommended: B
options:
  - key: A
    title: Pure WebSocket with binary frames
    summary: Lowest latency (~15ms), but ~3.4% enterprise proxies drop Upgrade and LBs need sticky sessions.
  - key: B
    title: SSE downstream + batched HTTP POST upstream
    summary: Runs over standard HTTP/2+, survives proxies, reuses auth middleware, and reconnects via Last-Event-ID.
  - key: C
    title: Adaptive polling backoff (2s to 30s)
    summary: Ships in 1 day with zero infra changes, but still misses near-realtime multi-device sync.
```

```proposal
id: p-outbox-guarantees
title: P2. Outbox queue guarantees for v1
select: multi
current: Failed writes retry 3 times in memory and vanish if the OS kills the app.
problem: Offline subway edits account for 61% of recent support tickets.
recommended: A, B
options:
  - key: A
    title: Persist outbox in SQLite
    summary: Survives restarts, crashes, and OS kills — eliminates silent edit loss.
  - key: B
    title: Client idempotency keys `(client_id, seq)`
    summary: Deduplicates retried batches safely on flaky cellular links (7-day server index).
  - key: C
    title: Resumable uploads for > 5MB attachments
    summary: Adds TUS chunked uploads, but adds ~4 days scope and fits cleanly in Phase 2.
```
