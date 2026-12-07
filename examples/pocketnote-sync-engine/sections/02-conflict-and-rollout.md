# Conflict Resolution & Rollout

Once delta transport is settled, we need a predictable conflict policy and a low-risk migration path for existing clients running `v2.x`.

## Measured Conflict Profile

<!-- #conflict-table -->
| Conflict Type | Share of Prod Conflicts | Current Outcome | User Impact |
| :--- | :--- | :--- | :--- |
| Same note, different paragraphs | 74% | Whole-note last-write-wins | Silent paragraph loss |
| Title / tag metadata edits | 19% | Last-write-wins | Minor annoyance |
| Same sentence concurrent edits | 7% | Last-write-wins | High frustration |

```proposal
id: p-conflict-strategy
title: Merge strategy for concurrent note edits
select: single
current: Whole-note last-write-wins (LWW) based on server receive timestamp.
problem: 74% of real conflicts touch disjoint paragraphs in the same note, yet LWW overwrites the entire document.
recommended: B
options:
  - key: A
    title: Full Yjs / Automerge text CRDT
    summary: Character-level automatic merging with live multi-cursor collaboration.
    pros: Handles simultaneous typing on the same sentence seamlessly
    cons: 4.5x storage bloat on history, rewrites editor state model (~3 weeks)
  - key: B
    title: Block-level LWW + conflict copy fallback
    summary: Track per-block HLC timestamps; disjoint blocks merge cleanly, true same-block collisions keep a side-by-side copy.
    pros: Solves 93% of real conflicts with zero editor rewrite and < 8% storage overhead
    cons: Same-sentence collisions still surface a manual merge banner (7% of cases)
  - key: C
    title: Keep whole-note LWW with optimistic lock warning
    summary: Reject stale writes with HTTP 409 and prompt user to pick mine vs theirs.
    pros: Smallest implementation
    cons: Interrupts flow frequently on mobile reconnects
```

```callout
tone: warn
title: Rollout constraint — old mobile clients stay active for ~6 weeks
Telemetry shows 28% of iOS users take 4–6 weeks to update. The server must keep legacy `/v1/notes` polling read/write compatible behind the same op-log until legacy traffic drops below 2%.
```
