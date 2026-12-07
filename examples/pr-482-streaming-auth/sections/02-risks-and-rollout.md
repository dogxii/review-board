# Risks & Rollout Gates

Here are the three sharpest edge cases in this PR and the rollout safety gates to confirm before merging.

## Risk & Rollback Matrix

<!-- #risk-matrix -->
| Risk | Trigger | Mitigation Included | Rollback |
| :--- | :--- | :--- | :--- |
| JWKS rotation cache miss | Auth issuer rolls new `kid` | Single-flight refresh on unknown `kid` (10s cooldown) | Env flag back to legacy middleware (< 30s) |
| Revocation Pub/Sub drop | Brief Redis blip | Re-syncs last 15m revocation set on reconnect | Self-healing |
| Legacy mobile custom header | `X-Legacy-Token` | 2-week shim with version telemetry | Zero impact |

## Rollout Gates

```proposal
id: p-rollout-gates
title: Which rollout gates should be required before 100% traffic?
select: multi
current: Standard merge rollout goes 10% → 50% → 100%.
problem: Auth middleware sits in front of every route; we should align on automatic safety guards upfront.
recommended: A, B
options:
  - key: A
    title: Shadow-diff new vs legacy auth at 10% canary
    summary: Log mismatches without blocking; advance to 50% only after 24h at 0% diff rate.
    pros: Catches subtle scope regressions with zero user impact
    cons: Adds ~2ms async comparison overhead during canary
  - key: B
    title: Auto-rollback flag if 401/403 spikes > 0.2%
    summary: Hooks into existing gateway alert webhook to flip the middleware flag automatically.
    pros: Safe even for off-hours deploys
    cons: Requires one alert rule update
  - key: C
    title: Run 2x peak load test in staging before merge
    summary: 30-minute soak test simulating 2x concurrent SSE/WS connections.
    pros: Validates bloom-filter memory ceiling upfront
    cons: Delays merge by ~half a day
```
