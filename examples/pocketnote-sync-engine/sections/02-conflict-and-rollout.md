# Conflict Resolution & Rollout

With transport settled, this block locks down two launch-critical choices: how concurrent edits merge, and how legacy `v2.x` mobile clients stay compatible.

## Compatibility Pipeline

<!-- #rollout-layers -->
```layers
[Clients]
- Web & Desktop (v3 delta) !accent
- Mobile v2 Legacy (polling · 28% share) !hot

--> unified write boundary

[API Compatibility Layer]
- POST /v2/sync/push (block HLC) !accent
- Legacy /v1/notes adapter (keep ~6w)

--> serialized per-note op-log

[Storage & Merge]
- Postgres Op-Log !good
- Block HLC Merger (93% auto-merge)
- Conflict Copy Fallback (7% same-line)
```

## Measured Conflict Profile

<!-- #conflict-table -->
| Conflict Type | Prod Share | Current Outcome | Impact |
| :--- | :--- | :--- | :--- |
| Same note, different paragraphs | 74% | Whole-note LWW | Silent paragraph loss |
| Title or tag metadata | 19% | Whole-note LWW | Occasional revert |
| Same sentence edited concurrently | 7% | Whole-note LWW | High user frustration |

## Rollout Constraint

- 28% of iOS users take 4–6 weeks to update. Keep `/v1/notes` backed by the same `op_log` until legacy traffic drops below 2%.

## Problems & Proposals

```proposal
id: p-conflict-strategy
title: P3. Merge strategy for concurrent edits
select: single
current: Whole-note last-write-wins (LWW) based on server receive time.
problem: 74% of real conflicts touch different paragraphs, yet LWW overwrites the entire note.
recommended: B
options:
  - key: A
    title: Full Yjs / Automerge text CRDT
    summary: Auto-merges same-sentence typing seamlessly, but bloats history 4.5x and rewrites editor state (~3 weeks).
  - key: B
    title: Block-level HLC merge + conflict copy fallback
    summary: Solves 93% of real conflicts with zero editor rewrite and < 8% storage overhead; only 7% same-line edits show a side-by-side copy.
  - key: C
    title: Keep whole-note LWW with HTTP 409 prompt
    summary: Smallest code diff, but interrupts mobile writers on flaky reconnects.
```
