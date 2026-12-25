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
- **Diagnostics Suite:** 28 automated self-tests running in an isolated worker copy.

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
│  WarehouseEngine (0.25s tick) │ │ 28 Diagnostics & 10-Seed     │
│  • Reservation & Deadlock Rec │ │ Paired Strategy Experiments  │
│  • 7-Part Delay Accounting    │ │ (cancellable, zero UI stall) │
│  • Safety Mask & Lockout Gate │ └──────────────────────────────┘
│  • Inventory Conservation     │
└───────────────────────────────┘
```

## Setup
```bash
npm install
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

## Measured Performance & Experiment Snapshot
From the verified 10-seed Holiday Peak baseline run (`EXP-HOLIDAY_PEAK-10S-a8y1n`, 160 robots, 280 racks, 1,200 ticks = 300s simulated time per run, seeds `1001..1010`):
- **Total wall time (30 runs):** ~20.0 seconds in Node CLI.
- **FIFO Baseline:** 314.4 shipped u/hr · 170.92s avg rack trip · 266.23s p95 · 28,263 cells travelled · 100.0% on-time.
- **Earliest Cut-Off:** 613.2 shipped u/hr (+95.0%, won 9/10 seeds) · 158.23s avg rack trip (−7.4%, won 8/10) · 261.85s p95 · 26,844 cells (−5.0%) · 100.0% on-time (tied 10/10).
- **Highest Priority:** Identical to Earliest Cut-Off in this 300s window because Same-Day orders share a fixed 45-minute cut-off offset.
- **1,000-robot stress check (`stress_1000_robots`):** Runs cleanly with 0 collisions and balanced inventory.

## Known Limitations
- Synthetic demand and idealized cell-by-cell kinematics (no acceleration curves or sensor noise).
- Default 300s experiment horizon is shorter than the 45-minute Same-Day cut-off, so orders do not expire late inside the default window.
- Slow-device heuristic scales initial live fleet to 400 robots when CPU cores ≤ 4 or RAM ≤ 4 GB (adjustable up to 2,000 in Settings).

## Security & Privacy Verification
- Codebase scanned for API keys, credentials, emails, and secrets: **none found**.
- Pure client-side execution; no network telemetry or personal data collection.
