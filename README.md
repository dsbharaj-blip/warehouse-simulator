# Warehouse Flow Simulator

A real-time, browser-based simulation and analytics workspace for robotic goods-to-person fulfillment operations. Built entirely with **React, TypeScript, Vite, Web Workers, and HTML5 Canvas** using **100% synthetic data**—no backend, login, employer data, or external AI API calls.

> **Disclosure:** All layouts, SKUs, carrier names, orders, and metrics are simulated. Development of this application was **AI-assisted**.

## Purpose
Under peak fulfillment demand, deadline-sensitive orders miss shipping cut-offs when shared rack handling time stalls. This project lets operations and fulfillment analysts:
- Visualize material flow across inbound, stow, storage, pick, tote loading, and outbound docks.
- Decompose slow or late rack trips into 7 additive delay causes.
- Run paired, deterministic multi-seed experiments comparing FIFO vs. deadline-based prioritization.
- Enforce operational safety controls (restricted zones, station lockout/tagout, faulty robot stops) that reject manual and automatic bypass attempts.
- Export Tableau-ready CSV tables with a data dictionary and KPI-reproducing SQL queries.

## Features
- **Landing Page & Case Study:** Problem statement, synthetic-data disclosure, interactive material flow diagram, assumptions, experiment design, measured results, next tests, and honest limits.
- **Guided Demo (~2 min):** Holiday Peak scenario (fixed seed `420026`) stepping through FIFO baseline → bottleneck highlight → Earliest Cut-Off → live side-by-side comparison, with **Back / Next / Skip / Exit** (restores user settings on exit).
- **Live Floor (160 × 100 Grid):** Smooth Canvas rendering with zoom/pan, KPI trend sparklines, Rack Finder, Station Monitor (color + icon + ID labels + health badges), Manual Control panel, arrow-key driving, and multi-stop route builder.
- **Delay Analyzer:** Splits every late or slow rack trip into **waiting for robot, travel, congestion, station queue, handling, charging, and fault** (strictly summing to total time), ranks causes, links directly to affected racks/robots/stations, and suggests rule-based actions.
- **Safety Controls & Incident Log:** Restricted zones (cross-hatched on floor), station lockout (LOTO), faulty robot stops with safe task release, incident log with time/cause/action/resolution, and explicit confirmation prompts before releasing locks or restarting.
- **10-Seed Controlled Strategy Experiment:** Paired evaluation of **FIFO**, **Earliest Cut-Off**, and **Highest Priority** across 10 identical seeds with progress bar, cancel control, mean/min–max ranges, and win/tie/loss counts.
- **Tableau Data Export & SQL Kit:** 7 CSV exports (`orders`, `order_lines`, `racks`, `robots`, `tasks`, `stations`, `events`) stamped with `run_id`, `seed`, `strategy`, and `scenario_id`, plus Data Dictionary and copyable SQL queries matching live dashboard KPIs.
- **Diagnostics Suite:** 30 automated self-tests running in an isolated worker copy (including the deadlock-rate regression guard).

## Architecture
```text
┌────────────────────────────────────────────────────────────────┐
│                        Main Thread (UI)                        │
│  Landing / Case Study / Guided Demo / Live Floor / Delay /     │
│  Safety / Strategy Lab / Data Export / Diagnostics             │
│  ├─ HTML5 <canvas> Renderer (interpolated snapshots, DPR)      │
│  └─ Accessible KPI Sparklines, Station & Rack Inspectors       │
└───────────────┬────────────────────────────────┬───────────────┘
                │ Compact TypedArray Transfers   │ Messages
┌───────────────▼───────────────┐ ┌──────────────▼───────────────┐
│   Sim Worker (sim.worker.ts)  │ │ Test Worker (test.worker.ts) │
│  WarehouseEngine (0.25s tick) │ │ 30 Diagnostics & 10-Seed     │
│  • Directed Lanes & Exit Adm. │ │ Paired Strategy Experiments  │
│  • 7-Part Delay Accounting    │ │ (cancellable, zero UI stall) │
│  • Safety Mask & Lockout Gate │ └──────────────────────────────┘
│  • Inventory Conservation     │
└───────────────────────────────┘
```

## Setup
```bash
npm install      # Works cleanly without --legacy-peer-deps or --force
npm run dev      # Starts Vite dev server on http://localhost:3000
npm run lint     # TypeScript strict check (tsc --noEmit)
npm run build    # Production bundle
```

## Automated Tests
Run all checks directly inside the **Diagnostics** tab, or run the Node-compatible suite from the terminal:
```bash
npm run lint && npm run build
npx tsx -e "import { DIAGNOSTIC_TEST_DEFS, runDiagnosticTestById } from './src/sim/diagnostics.ts'; (async () => { for (const d of DIAGNOSTIC_TEST_DEFS) { if (d.id === 'sandbox_fallback') continue; const r = await runDiagnosticTestById(d.id, 133742); console.log(r.status, d.id, '-', r.actual); } })();"
```

Note: `sandbox_fallback` requires a browser Blob Worker environment and is skipped when running via Node CLI.

## Strategy Definitions
- **FIFO:** Arrival order across `orderRelease`, `rackSelection`, and `outboundSequencing`.
- **Earliest Cut-Off:** Time remaining to cut-off ascending → priority class descending → arrival time ascending.
- **Highest Priority:** Priority class descending → arrival time ascending → cut-off remaining ascending (tie-break only).

## Measured Results (`src/data/experiments.json`, seeds `1001..1010`)
All experiments use identical paired demand: 160 robots, 280 racks, 120 SKUs, 8 IN / 12 PK / 4 OB stations, 36 orders/min, 28% Same-Day / 40% Expedited.

### 1. Headline: Holiday Peak · 15 min (2 min warm-up excluded, 13 min measured)
Wall time 55.1s. Standard cut-offs (15–25m Same-Day, 40–60m Expedited, 90–130m Standard); **0 deadlines reached → On-Time % is Not measurable in this window**.

| Strategy | Avg Trip (w/t/l) | P95 Trip (w/t/l) | Shipped u/hr (w/t/l) | Picked u/hr (w/t/l) | Distance (w/t/l) | On-Time % | Deadlocks (w/t/l) | Brief Waits | Col. |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| FIFO | 130.6s [129.1–131.7] | 236.3s [232.0–242.0] | 4,274.3 [3,965–4,542] | 5,283.7 [4,957–5,612] | 160,430 [159,911–160,900] | Not measurable | 5.9 [3–8] | 200.6 | 0 |
| Earliest Cut-Off | 129.3s [128.1–131.2] (9/1/0) | 231.5s [225.8–236.5] (9/0/1) | 5,743.4 [5,358–6,014] (10/0/0) | 7,046.8 [6,489–7,422] (10/0/0) | 159,934 [158,447–160,382] (9/0/1) | Not measurable | 6.9 [3–25] (6/0/4) | 205.3 | 0 |
| Highest Priority | 129.4s [127.9–130.8] (8/0/2) | 232.1s [227.3–238.3] (8/0/2) | 5,806.6 [5,368–6,065] (10/0/0) | 6,968.3 [6,526–7,288] (10/0/0) | 159,913 [159,381–160,525] (9/0/1) | Not measurable | 4.8 [1–8] (7/0/3) | 193.9 | 0 |

### 2. Tight Cut-Off Stress (Synthetic) · 15 min (2 min warm-up excluded)
Wall time 54.6s. Synthetic overlapping cut-offs (3–7m Same-Day, 4–9m Expedited, 6–12m Standard); **9,220 deadlines reached**.

| Strategy | Avg Trip (w/t/l) | P95 Trip (w/t/l) | Shipped u/hr (w/t/l) | Picked u/hr (w/t/l) | Distance (w/t/l) | On-Time % (w/t/l) | Deadlocks (w/t/l) | Brief Waits | Col. |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| FIFO | 130.6s [129.1–131.7] | 236.3s [232.0–242.0] | 4,274.3 [3,965–4,542] | 5,283.7 [4,957–5,612] | 160,430 [159,911–160,900] | 32.0% [23.8–37.8] | 5.9 [3–8] | 200.6 | 0 |
| Earliest Cut-Off | 129.5s [128.3–130.8] (10/0/0) | 231.8s [229.0–235.5] (9/1/0) | 5,802.0 [5,474–6,318] (10/0/0) | 7,010.3 [6,692–7,375] (10/0/0) | 160,037 [159,077–160,700] (9/0/1) | 58.0% [47.2–67.8] (10/0/0) | 3.7 [0–7] (6/1/3) | 197.7 | 0 |
| Highest Priority | 129.4s [128.1–130.5] (8/0/2) | 229.4s [226.5–232.8] (10/0/0) | 5,872.2 [5,317–6,406] (10/0/0) | 7,142.8 [6,503–7,611] (10/0/0) | 159,882 [159,403–160,805] (9/0/1) | 57.4% [43.6–69.9] (10/0/0) | 4.7 [1–8] (7/1/2) | 204.5 | 0 |

Earliest Cut-Off leads on on-time % (58.0% vs 57.4% HP, 32.0% FIFO), while Highest Priority leads on shipped u/hr (5,872.2 vs 5,802.0) and picked u/hr (7,142.8 vs 7,010.3).

### 3. Short Window: Holiday Peak · 5 min (no warm-up)
Wall time 17.5s. **0 deadlines reached → On-Time % is Not measurable in this window**.

| Strategy | Avg Trip (w/t/l) | P95 Trip (w/t/l) | Shipped u/hr (w/t/l) | Picked u/hr (w/t/l) | Distance (w/t/l) | On-Time % | Deadlocks (w/t/l) | Brief Waits | Col. |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| FIFO | 136.4s [131.4–141.1] | 253.2s [244.5–257.8] | 500.4 [312–696] | 4,171.2 [3,780–4,776] | 51,372 [50,962–51,859] | Not measurable | 1.5 [0–2] | 49.3 | 0 |
| Earliest Cut-Off | 127.2s [124.4–129.5] (10/0/0) | 230.4s [222.5–242.0] (10/0/0) | 1,035.6 [756–1,344] (10/0/0) | 5,726.4 [4,992–6,216] (10/0/0) | 56,022 [55,274–56,665] (0/0/10) | Not measurable | 4.5 [0–31] (4/2/4) | 67.5 | 0 |
| Highest Priority | 127.1s [124.5–129.2] (10/0/0) | 233.3s [223.5–252.8] (9/0/1) | 994.8 [720–1,440] (10/0/0) | 5,541.6 [5,076–6,144] (10/0/0) | 55,802 [55,292–56,287] (0/0/10) | Not measurable | 1.5 [0–4] (4/2/4) | 53.9 | 0 |

### 4. Deadlock Prevention: Before vs. After (160 Robots, Seeds `1001..1010`)
Measured baseline across 30 full 15-min runs (29,081 total deadlocks): **head-on 63.4% (18,449)**, **station exit 25.2% (7,327)**, **parking 5.1% (1,492)**, **intersection 3.4% (993)**, **station entry 1.9% (540)**, **charging 1.0% (280)**. Deadlock thresholds were untouched (`1.5s` cycle / `12.0s` stall).

**Full 15-min run (including warm-up, 3,600 ticks):**

| Strategy | Deadlocks (Before → After) | Reduction | Shipped Units (Before → After) | Col. | Stuck >30s | Balanced |
| --- | --- | --- | --- | --- | --- | --- |
| FIFO | 923.0 → 6.0 | −99.3% | 823.6 → 926.1 (+12.4%) | 0 | 0 | Yes |
| Earliest Cut-Off | 1,040.3 → 10.4 | −99.0% | 1,141.4 → 1,244.4 (+9.0%) | 0 | 0 | Yes |
| Highest Priority | 944.8 → 5.1 | −99.5% | 1,152.5 → 1,258.1 (+9.2%) | 0 | 0 | Yes |

**Scaling check (10-min Holiday Peak, seeds `1001..1003`, 0 collisions, 0 stuck >30s, balanced inventory):**

| Scale | Strategy | Deadlocks Avg | Brief Waits Avg | Shipped u | Picked u | Avg Tick |
| --- | --- | --- | --- | --- | --- | --- |
| 400 robots | FIFO | 5.7 | 315.7 | 423.7 | 788.3 | 0.99 ms |
| 400 robots | Earliest Cut-Off | 11.0 | 354.3 | 716.7 | 1,227.3 | 0.90 ms |
| 400 robots | Highest Priority | 13.0 | 350.7 | 669.7 | 1,219.7 | 0.86 ms |
| 1,000 robots | FIFO | 15.7 | 769.3 | 310.7 | 782.7 | 1.53 ms |
| 1,000 robots | Earliest Cut-Off | 21.7 | 1,024.7 | 599.7 | 1,183.7 | 1.63 ms |
| 1,000 robots | Highest Priority | 32.7 | 1,066.3 | 609.7 | 1,211.7 | 1.63 ms |

## Known Limitations
- All data is synthetic with idealized cell-by-cell kinematics (no acceleration curves or sensor noise).
- A small residual of deadlocks remains (~4.8–6.9 per 13-min measured run at 160 robots; ~15.7–32.7 per 10-min run at 1,000 robots), dominated by empty-robot parking inside storage stubs and dense 4-way intersections; all recover safely with 0 collisions and 0 permanently stuck robots.
- The tight cut-off stress run uses compressed synthetic 3–12 min deadlines to exercise late orders within 15 minutes; its absolute on-time % does not represent real facility performance.
- Slow-device heuristic scales initial live fleet to 400 robots when CPU cores ≤ 4 or RAM ≤ 4 GB (adjustable up to 2,000 in Settings).

## Security & Privacy Verification
- Pure client-side execution; no backend, API keys, network telemetry, or personal data collection.
