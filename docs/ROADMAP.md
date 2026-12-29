# Minecraft Replica — Roadmap & Baselines

Living document: tracks the phase plan, performance baselines, and the
verification matrix. Update the baseline numbers whenever a phase gate lands.

## Current state (baseline: commit 8d0d1a6 + Phase 0)

| Metric | Value | Notes |
|---|---|---|
| Bundle (production JS) | ~747 KB raw / ~191 KB gzip | single chunk, Vite 8 + Three.js r187 |
| Logic tests | 47/47 pass (~4–7 s) | scripts/logic/*.test.ts via node --test + tsx |
| CDP scenarios | survival, combat, save, nether, end | sequential runs only; per-scenario CDP ports 9222–9226 |
| Save format | v1 (localStorage, single slot) | edits + block entities + player snapshot |
| Test scratch | `.test-tmp/` (repo drive, gitignored) | override with TEST_TMP_ROOT; keeps C: free |

## Phase plan

### Phase 0 — Guardrails ✅
- `npm run verify` (build + logic tests) + GitHub Actions `verify.yml` (push/PR)
  and manual `e2e.yml` (workflow_dispatch, per-scenario matrix).
- Harness scratch moved to D:\`.test-tmp\` (Chrome profiles, screenshots, reports).
- CHROME_PATH override; reserved ports loop 9228 / menu 9229 / mobile 9230.
- Fixed regression found by the gate: Vercel analytics/speed-insights SDKs now
  inject only on *.vercel.app hosts (localhost vitals POSTs 404'd and broke
  scenario error gates).

### Phase 1 — Close the survival loop
1.1 Input intent seam (keyboard/mouse behind an InputSource interface)
1.2 Item registry + tool durability (+ Unbreaking)
1.3 Armor equipment, damage mitigation, Save v2 migration
1.4 Block-state layer + bed / sleep / spawn point
1.5 Doors + ladders (state-aware collision, shape rendering)
1.6 Swimming + buckets
1.7 Light propagation (sky/block channels) + lit rendering + light-gated spawns
1.8 Integrated `test:loop` scenario + phase gate

### Phase 2 — Presentable, playable anywhere
2.1 Title screen / New World / Continue / real dispose + lazy engine boot
2.2 Touch controls (Pointer Events, multi-touch, safe areas)
2.3 Responsive UI + mobile performance profile
2.4 Guided first-run tutorial
2.5 Audio & settings polish

### Phase 3 — Fast and reliable
3.1 Perf harness + budgets (frame times, long tasks, bundle sizes)
3.2 Pure mesh builder + Web Worker pool (revision-token jobs)
3.3 Bundle splitting (three vendor chunk, lazy engine from title)
3.4 Save backup/recovery + error UX + telemetry

### Phase 4 — Content depth
Farming/breeding → progression (anvil, Mending, shields) → biomes/structures →
automation/transport (rails, minecarts, boats). Multiplayer explicitly out of
scope (single-player, localStorage).

## Verification matrix (run before every merge)

```
npm run verify            # build + 47 logic tests (must be green)
npm run test:survival     # full survival loop, fresh world
npm run test:combat       # combat balance + food
npm run test:save         # save/load/autosave/quit
npm run test:nether       # portal travel + blazes
npm run test:end          # stronghold + dragon
```

Rules: run scenarios **sequentially** (shared Vite preview on :3011); each owns
its Chrome/CDP port and profile; reports land in `.test-tmp/minecraft-<name>-playtest/report.json`.

## Baseline history

- 2026-12-30 — Phase 0 baseline: 47/47 logic tests, bundle 746.6 KB (index-gAkrLBWx.js),
  save scenario green after analytics-host gating fix.
