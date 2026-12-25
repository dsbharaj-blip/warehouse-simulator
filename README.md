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
- **Diagnostics Suite:** 29 automated self-tests running in an isolated worker copy.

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
│  WarehouseEngine (0.25s tick) │ │ 29 Diagnostics & 10-Seed     │
│  • Reservation & Cycle Detect │ │ Paired Strategy Experiments  │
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
Run ID `EXP-HOLIDAY_PEAK-15M-10S-b013i` (wall time 68.1s). Standard cut-offs (15–25m Same-Day, 40–60m Expedited, 90–130m Standard); **0 deadlines reached → On-Time % is Not measurable in this window**.

| Strategy | Avg Trip (w/t/l) | P95 Trip (w/t/l) | Shipped u/hr (w/t/l) | Picked u/hr (w/t/l) | Distance (w/t/l) | On-Time % | Deadlocks (w/t/l) | Col. |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| FIFO | 138.9s [135.4–141.5] | 247.3s [236.8–257.5] | 3,801.2 [3,554–4,112] | 4,589.1 [4,338–4,915] | 143,766 [133,639–148,056] | Not measurable | 919.2 [501–1,809] | 0 |
| Earliest Cut-Off | 137.5s [134.7–140.8] (7/0/3) | 238.0s [231.5–249.8] (8/0/2) | 5,268.0 [4,666–5,871] (10/0/0) | 5,878.6 [4,878–6,674] (10/0/0) | 142,297 [130,992–147,793] (6/0/4) | Not measurable | 1,024.2 [676–1,536] (3/0/7) | 0 |
| Highest Priority | 137.9s [135.2–142.6] (6/1/3) | 238.9s [233.0–252.5] (8/0/2) | 5,319.2 [4,795–5,972] (10/0/0) | 6,015.7 [5,095–6,918] (10/0/0) | 143,412 [135,909–147,357] (6/0/4) | Not measurable | 926.6 [697–1,472] (5/0/5) | 0 |

**Trade-off:** Earliest Cut-Off shipped +38.6% more units/hr than FIFO, but averaged more deadlocks (1,024.2 vs 919.2, worse on 7/10 seeds).

### 2. Tight Cut-Off Stress (Synthetic) · 15 min (2 min warm-up excluded)
Run ID `EXP-TIGHT_CUTOFF-15M-10S-b1iqc` (wall time 69.5s). Synthetic overlapping cut-offs (3–7m Same-Day, 4–9m Expedited, 6–12m Standard); **9,134 deadlines reached**.

| Strategy | Avg Trip (w/t/l) | P95 Trip (w/t/l) | Shipped u/hr (w/t/l) | Picked u/hr (w/t/l) | Distance (w/t/l) | On-Time % (w/t/l) | Deadlocks (w/t/l) | Col. |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| FIFO | 138.9s [135.4–141.5] | 247.3s [236.8–257.5] | 3,801.2 [3,554–4,112] | 4,589.1 [4,338–4,915] | 143,766 [133,639–148,056] | 33.3% [28.6–38.7] | 919.2 [501–1,809] | 0 |
| Earliest Cut-Off | 137.6s [134.8–144.8] (7/0/3) | 240.6s [234.8–248.5] (7/0/3) | 5,441.1 [5,003–5,774] (10/0/0) | 6,042.9 [5,322–6,711] (10/0/0) | 144,554 [137,553–147,702] (6/0/4) | 64.1% [53.2–73.9] (10/0/0) | 897.0 [639–1,266] (4/0/6) | 0 |
| Highest Priority | 137.5s [135.7–138.8] (8/1/1) | 237.8s [232.5–244.8] (8/1/1) | 5,408.8 [4,865–5,958] (10/0/0) | 6,202.6 [5,414–6,923] (10/0/0) | 143,906 [137,514–146,910] (5/0/5) | 61.1% [53.4–74.4] (10/0/0) | 903.2 [681–1,404] (4/0/6) | 0 |

Earliest Cut-Off and Highest Priority now clearly diverge: EC leads on on-time % (64.1% vs 61.1%) and shipped u/hr (5,441.1 vs 5,408.8), while HP leads on picked u/hr (6,202.6 vs 6,042.9) and mean travel distance (143,906 vs 144,554 cells).

### 3. Short Window: Holiday Peak · 5 min (no warm-up)
Run ID `EXP-HOLIDAY_PEAK-5M-10S-aykjx` (wall time 18.7s). **0 deadlines reached → On-Time % is Not measurable in this window**.

| Strategy | Avg Trip (w/t/l) | P95 Trip (w/t/l) | Shipped u/hr (w/t/l) | Picked u/hr (w/t/l) | Distance (w/t/l) | On-Time % | Deadlocks (w/t/l) | Col. |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| FIFO | 149.4s [142.5–153.3] | 264.0s [251.0–273.3] | 787.2 [432–1,224] | 3,453.6 [2,796–4,044] | 44,606 [42,987–45,911] | Not measurable | 59.4 [43–110] | 0 |
| Earliest Cut-Off | 134.8s [130.7–137.8] (10/0/0) | 239.8s [229.5–253.0] (9/0/1) | 1,552.8 [1,320–1,884] (10/0/0) | 4,884.0 [4,500–5,340] (10/0/0) | 49,833 [48,870–50,630] (0/0/10) | Not measurable | 86.1 [57–116] (1/0/9) | 0 |
| Highest Priority | 136.5s [133.9–140.6] (10/0/0) | 246.0s [234.5–258.3] (10/0/0) | 1,615.2 [1,008–2,040] (10/0/0) | 4,803.6 [4,416–5,076] (10/0/0) | 49,720 [48,945–50,415] (0/0/10) | Not measurable | 79.5 [59–111] (3/0/7) | 0 |

**Trade-off:** In the 5-minute startup window, both priority rules travelled ~11–12% farther than FIFO on **10/10 seeds** and had more deadlocks.

### 4. Deadlock Fix: Before vs. After (5 min Standard, Same 10 Seeds)
| Strategy | Deadlocks Before → After | Shipped u/hr Before → After | Avg Trip Before → After | Collisions |
| --- | --- | --- | --- | --- |
| FIFO | 838.6 → 59.4 (−92.9%) | 314.4 → 787.2 | 170.9s → 149.4s | 0 → 0 |
| Earliest Cut-Off | 1,198.5 → 86.1 (−92.8%) | 613.2 → 1,552.8 | 158.2s → 134.8s | 0 → 0 |
| Highest Priority | 1,198.5 → 79.5 (−93.4%) | 613.2 → 1,615.2 | 158.2s → 136.5s | 0 → 0 |

## Known Limitations
- All data is synthetic with idealized cell-by-cell kinematics (no acceleration curves or sensor noise).
- Residual 2-robot wait-for cycles still occur under sustained 15-minute Holiday Peak congestion (~900–1,024 per run); they resolve safely with 0 collisions.
- The tight cut-off stress run uses compressed synthetic 3–12 min deadlines to exercise late orders within 15 minutes; its absolute on-time % does not represent real facility performance.
- Slow-device heuristic scales initial live fleet to 400 robots when CPU cores ≤ 4 or RAM ≤ 4 GB (adjustable up to 2,000 in Settings).

## Security & Privacy Verification
- Pure client-side execution; no backend, API keys, network telemetry, or personal data collection.
