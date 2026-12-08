# Risks & Rollout Gates

Three sharpest edge cases in this PR and the rollout gates to confirm before merging.

## Risks & Rollback

<!-- #risk-matrix -->
| Risk | Trigger | Mitigation | Rollback |
| :--- | :--- | :--- | :--- |
| JWKS key rotation miss | Issuer rolls new `kid` | Single-flight refresh on unknown `kid` (10s cooldown) | Env flag (< 30s) |
| Revocation Pub/Sub drop | Brief Redis blip | Re-syncs last 15m revocations on reconnect | Auto-recovers |
| Legacy custom header | `X-Legacy-Token` | 2-week shim with version telemetry | Zero impact |

## Problems & Proposals

```proposal
id: p-rollout-gates
title: P2. Rollout gates required before 100% traffic
select: multi
current: Standard merge rollout goes 10% → 50% → 100%.
problem: Auth sits in front of every route; align on automatic safety thresholds upfront.
recommended: A, B
options:
  - key: A
    title: Shadow-diff new vs legacy auth at 10% canary
    summary: Log mismatches without blocking; advance to 50% after 24h at 0% diff (~2ms async cost).
  - key: B
    title: Auto-rollback flag if 401/403 spikes > 0.2%
    summary: Hooks into gateway alert webhook to revert automatically even off-hours.
  - key: C
    title: Run 30m 2x-peak soak test before merge
    summary: Validates Bloom filter memory ceiling upfront, but delays merge by ~half a day.
```
