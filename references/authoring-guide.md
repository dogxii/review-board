# Review Board Authoring Guide

Sections are plain Markdown files in `.review-board/<session>/sections/01-<name>.md` with three structured fenced blocks and CSS-variable-aware inline SVG support.

## 1. Recommended Section Structure

Keep each section focused (readable in 2–4 minutes):
1. `# Section Title`
2. Short 2-sentence framing of what this part covers
3. ` ```metrics ` block with real measured numbers
4. Inline `<svg>` architecture / data-flow diagram (if structure matters)
5. ` ```callout ` (`tone: keep`) highlighting what already works well
6. 1–3 ` ```proposal ` blocks for concrete decisions

---

## 2. Metrics Strip (` ```metrics `)

Put hard measurements up front before making arguments:

````markdown
```metrics
- label: Registered Tools
  value: 129
  delta: "~24k tokens / turn"
  tone: warning
- label: P95 Response
  value: 3.2s
  delta: "-58% projected"
  tone: success
- label: Files Audited
  value: 47
  delta: "3 auth paths"
```
````

Valid `tone` values: `neutral` (default), `success`, `warning`, `danger`.

---

## 3. Callouts (` ```callout `)

````markdown
```callout
tone: keep
title: What works well — keep as-is
The SQLite WAL storage layer handles 4,200 writes/sec with zero lock contention. Do not touch it.
```
````

Valid `tone` values: `keep` (green), `note` (gray), `warn` (amber), `risk` (red).

---

## 4. Proposals (` ```proposal `)

````markdown
```proposal
id: p-transport
title: Transport layer for real-time sync
select: single
current: 5-second HTTP polling across 14 endpoints (~180 req/min per active client).
problem: Causes 42% of idle mobile battery drain and 5s worst-case conflict windows.
recommended: B
options:
  - key: A
    title: Pure WebSocket with binary frames
    summary: Lowest latency (~15ms), but ~3.4% enterprise proxies drop WS upgrade.
    pros: Sub-20ms push, bidirectional framing
    cons: Proxy failure rate, sticky-session infrastructure
  - key: B
    title: SSE downstream + batched HTTP POST upstream
    summary: Standard HTTP/2+, survives corporate proxies, reuses auth middleware.
    pros: Zero proxy issues, stateless POST scaling, native EventSource reconnect
    cons: Slightly higher header overhead during burst typing
  - key: C
    title: Adaptive polling backoff (2s to 30s)
    summary: Minimal diff, cuts idle traffic by 65%, still misses live collaboration.
    pros: Ship in 1 day, zero infra changes
    cons: Does not solve 5s conflict window
```
````

- Use `select: single` (default) for mutually exclusive choices, or `select: multi` when the human can pick several items.
- Always give each proposal a short, stable `id` (e.g. `p-transport`, `p-schema-v2`).

---

## 5. Semantic Comment Anchors

Headings and proposals automatically get stable comment IDs. For important paragraphs, tables, or diagrams you expect to revise, add a comment anchor directly above the block so comments stay attached even if you edit the wording:

```markdown
<!-- #sync-invariants -->
Every mutation carries a monotonic Lamport clock and a client-generated idempotency key.
```

---

## 6. Declarative Layer Diagrams (` ```layers `) — Zero Coordinate Math

Prefer ` ```layers ` for most architecture and system-boundary diagrams. It wraps cleanly on desktop, split-screen, and mobile without hand-calculating SVG coordinates:

````markdown
```layers
[Client · Local-First]
- SQLite WAL Store (4,200/s) !good
- Outbox Queue (lost on crash) !hot

--> batched POST / SSE delta

[Sync Gateway]
- POST /v2/sync/push !accent
- GET /v2/sync/stream !accent
```
````

- `[Layer Name]` opens a new horizontal layer card.
- `- Component (optional metric)` adds a chip. Optional trailing tone tags: `!hot` (amber bottleneck), `!accent` (blue proposed change), `!good` (green healthy/keep).
- `--> label`, `<-> label`, or `↓ label` draws a centered connector wire between layers.

---

## 7. Planned Roadmap Sections (`ready: false`)

When pacing a multi-part review, list the entire planned outline in `board.json` up front and mark unwritten sections `"ready": false` so the human immediately sees the full scope while focusing only on the current block:

```json
{
  "sections": [
    { "id": "01-overview", "title": "System Overview", "file": "sections/01-overview.md" },
    { "id": "02-storage", "title": "Storage Migration", "ready": false }
  ]
}
```

---

## 8. Inline SVG Diagrams (Auto Light & Dark Mode)

Use PawKit CSS variables inside inline `<svg>` so diagrams stay crisp in both themes with zero external dependencies:

- Canvas / box fill: `var(--pk-bg)` or `var(--pk-fill)`
- Highlighted box fill: `var(--pk-accent-soft)` with stroke `var(--pk-accent)`
- Primary text: `var(--pk-fg)`
- Secondary text / arrows: `var(--pk-fg-2)` and `var(--pk-fg-3)`
- Hairline border: `var(--pk-hairline)`
- Font: `var(--pk-font-sans)` and `var(--pk-font-mono)`
- Rounded corners: `rx="10"` or `rx="12"`, clean `viewBox`, no drop shadows or gradient soup.
