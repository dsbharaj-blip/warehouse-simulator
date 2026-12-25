import React from 'react';
import { ArrowRight, FlaskConical, Play } from 'lucide-react';
import baselineExp from '../data/baselineExperiment.json';
import { StrategyExperimentReport } from '../sim/types';

export const CaseStudyPage: React.FC<{
  experimentReport?: StrategyExperimentReport | null;
  onOpenExperiment: () => void;
  onStartDemo: () => void;
  onOpenSimulator: () => void;
}> = ({ experimentReport, onOpenExperiment, onStartDemo, onOpenSimulator }) => {
  const report = experimentReport ?? (baselineExp as unknown as StrategyExperimentReport);
  const isCustomRun = Boolean(experimentReport);
  const fifo = report.summaries[0];
  const cutoff = report.summaries[1];

  const pctDelta = (val: number, base: number) =>
    base > 0 ? `${val >= base ? '+' : ''}${(((val - base) / base) * 100).toFixed(1)}%` : '0.0%';

  return (
    <article className="mx-auto max-w-4xl space-y-12 py-4 text-slate-200">
      <header className="space-y-4 border-b border-[#1d2b40] pb-8">
        <div className="text-xs text-slate-400">
          Operations &amp; Fulfillment Analytics Case Study · Simulated Data Only
        </div>
        <h1 className="text-balance text-3xl font-semibold tracking-tight text-slate-50 md:text-4xl">
          Reducing Deadline Delays in a Robotic Goods-to-Person Warehouse
        </h1>
        <p className="max-w-2xl text-sm leading-relaxed text-slate-300 md:text-base">
          An interactive, deterministic simulation study comparing first-in, first-out (FIFO) dispatching against deadline-based prioritization under Holiday Peak demand using identical paired seeds.
        </p>
        <div className="flex flex-wrap gap-3 pt-1">
          <button
            onClick={onStartDemo}
            className="flex items-center gap-1.5 rounded-md bg-sky-500 px-4 py-2 text-xs font-semibold text-slate-950 hover:bg-sky-400"
          >
            <Play className="h-3.5 w-3.5" /> Run Guided Demo
          </button>
          <button
            onClick={onOpenExperiment}
            className="flex items-center gap-1.5 rounded-md border border-[#2a3b56] bg-[#121c2c] px-4 py-2 text-xs font-medium text-slate-100 hover:bg-[#192840]"
          >
            <FlaskConical className="h-3.5 w-3.5" /> Re-run 10-Seed Experiment
          </button>
          <button
            onClick={onOpenSimulator}
            className="flex items-center gap-1.5 rounded-md px-3 py-2 text-xs font-medium text-sky-300 hover:bg-[#121c2c]"
          >
            Open Live Floor <ArrowRight className="h-3.5 w-3.5" />
          </button>
        </div>
      </header>

      {/* 01. Problem */}
      <section className="space-y-3">
        <h2 className="text-xl font-semibold text-slate-100">01. Problem</h2>
        <p className="text-sm leading-relaxed text-slate-300">
          In goods-to-person fulfillment centers, orders share a finite fleet of mobile robots, storage racks, and pick stations. During peak order surges, FIFO task sequencing treats a 6-hour Standard order the same as a 45-minute Same-Day order. Long rack round-trip times (waiting for a robot, travel, congestion, station queues, and worker handling) crowd out urgent work and drive missed shipping cut-offs.
        </p>
      </section>

      {/* 02. Approach */}
      <section className="space-y-3">
        <h2 className="text-xl font-semibold text-slate-100">02. Approach</h2>
        <p className="text-sm leading-relaxed text-slate-300">
          I built a browser-based discrete-tick simulator (Web Worker engine, HTML5 Canvas rendering) modeling a generic 160 × 100 cell facility with one-way lanes, cell reservation (preventing overlaps and head-on swaps), deadlock detection, battery charging, and strict inventory conservation across inbound, storage, totes, staging, and shipped buckets. Every trip is decomposed into seven additive delay buckets that sum strictly to total trip time, and all tables export as Tableau-ready CSVs paired with KPI-reproducing SQL queries.
        </p>
      </section>

      {/* 03. Material Flow Diagram */}
      <section className="space-y-4">
        <h2 className="text-xl font-semibold text-slate-100">03. Material Flow Diagram</h2>
        <div className="rounded-md border border-[#223047] bg-[#0e1623] p-5">
          <svg viewBox="0 0 760 150" className="w-full" role="img" aria-label="Six stage warehouse material flow diagram">
            {[
              { x: 10, title: '1. Inbound', sub: 'Dock doors & SKUs', color: '#2563eb' },
              { x: 136, title: '2. Stow', sub: 'Load rack sections', color: '#2563eb' },
              { x: 262, title: '3. Storage', sub: '4×4 rack pods', color: '#475569' },
              { x: 388, title: '4. Pick & Sort', sub: 'Items → order totes', color: '#9333ea' },
              { x: 514, title: '5. Tote Rack', sub: 'Stage full totes', color: '#9333ea' },
              { x: 640, title: '6. Outbound', sub: 'Carrier & truck ship', color: '#ea580c' },
            ].map((b, i) => (
              <g key={b.title}>
                <rect x={b.x} y={24} width={108} height={74} rx={5} fill="#0b1320" stroke={b.color} strokeWidth="1.5" />
                <text x={b.x + 54} y={54} textAnchor="middle" fill="#f1f5f9" fontSize="11" fontWeight="600">{b.title}</text>
                <text x={b.x + 54} y={72} textAnchor="middle" fill="#94a3b8" fontSize="9">{b.sub}</text>
                {i < 5 && (
                  <g stroke="#38bdf8" strokeWidth="1.6" fill="none">
                    <line x1={b.x + 110} y1={61} x2={b.x + 123} y2={61} />
                    <path d={`M ${b.x + 119} 57 L ${b.x + 124} 61 L ${b.x + 119} 65`} />
                  </g>
                )}
              </g>
            ))}
            <text x="380" y="130" textAnchor="middle" fill="#64748b" fontSize="10" className="font-mono">
              Invariant: inboundDock + inStorage + inTotes + awaitingShipment + shipped === initialTotal + inboundReceivedTotal
            </text>
          </svg>
        </div>
      </section>

      {/* 04. Key Assumptions */}
      <section className="space-y-3">
        <h2 className="text-xl font-semibold text-slate-100">04. Key Assumptions</h2>
        <ul className="list-disc space-y-1.5 pl-5 text-sm leading-relaxed text-slate-300">
          <li>Each grid cell approximates 1 m × 1 m; empty robots move at 2 cells/s and may travel beneath stored racks, while carrying robots move at ~1.33 cells/s strictly on one-way lanes.</li>
          <li>Each storage rack holds 16 single-SKU sections (4 × 4); tote racks carry up to 16 full order totes.</li>
          <li>Workers exhibit configurable random handling time variation (±25% default).</li>
          <li>Cut-off offsets are 45 min (Same-Day), 2 hr (Expedited), and 6 hr (Standard) from order arrival.</li>
          <li>All layouts, SKUs, carrier names, and demand streams are synthetic; full assumptions are documented in <span className="font-mono text-slate-200">ASSUMPTIONS.md</span>.</li>
        </ul>
      </section>

      {/* 05. Experiment Design */}
      <section className="space-y-3">
        <h2 className="text-xl font-semibold text-slate-100">05. Experiment Design</h2>
        <p className="text-sm leading-relaxed text-slate-300">
          Controlled A/B/C experiment comparing <strong>FIFO</strong>, <strong>Earliest Cut-Off</strong>, and <strong>Highest Priority</strong> under identical Holiday Peak demand across <strong>{report.seeds.length} paired seeds</strong> ({report.seeds.join(', ')}). Every run used the exact same configuration: {report.robotCount} robots, {report.orderArrivalRatePerMin} orders/min arrival rate, {Math.round(report.sameDayShare * 100)}% Same-Day / {Math.round(report.expeditedShare * 100)}% Expedited mix, and {report.ticksPerRun} fixed ticks ({report.simDurationSec.toFixed(0)}s simulated time per run).
        </p>
      </section>

      {/* 06. Results (Strictly from actual simulation run) */}
      <section className="space-y-4">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="text-xl font-semibold text-slate-100">06. Results (Measured Simulation Output)</h2>
          <span className="font-mono text-[11px] text-slate-400">
            {isCustomRun ? 'Live run' : 'Baseline engine run'} · {report.runId} · {report.completedAtIso.slice(0, 10)}
          </span>
        </div>

        <div className="overflow-x-auto rounded-md border border-[#223047] bg-[#101928]">
          <table className="w-full border-collapse text-left text-xs">
            <thead className="border-b border-[#223047] bg-[#131e30] text-[11px] text-slate-400">
              <tr>
                <th className="px-3 py-2.5">Strategy</th>
                <th className="px-3 py-2.5 text-right">Avg Rack Trip</th>
                <th className="px-3 py-2.5 text-right">P95 Rack Trip</th>
                <th className="px-3 py-2.5 text-right">On-Time %</th>
                <th className="px-3 py-2.5 text-right">Shipped u/hr</th>
                <th className="px-3 py-2.5 text-right">Distance (cells)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#1b273a] font-mono tabular-nums">
              {report.summaries.map((s) => (
                <tr key={s.strategyId}>
                  <td className="px-3 py-2.5 font-sans font-medium text-slate-100">{s.strategyName}</td>
                  <td className="px-3 py-2.5 text-right text-slate-200">
                    {s.avgRackTripSec.mean.toFixed(1)}s
                    <div className="text-[10px] text-slate-400">
                      [{s.avgRackTripSec.min.toFixed(1)}–{s.avgRackTripSec.max.toFixed(1)}s] · {s.strategyName === 'FIFO' ? 'baseline' : `won ${s.avgRackTripSec.beatsFifoCount}/${s.runs.length}`}
                    </div>
                  </td>
                  <td className="px-3 py-2.5 text-right text-slate-200">
                    {s.p95RackTripSec.mean.toFixed(1)}s
                    <div className="text-[10px] text-slate-400">
                      [{s.p95RackTripSec.min.toFixed(1)}–{s.p95RackTripSec.max.toFixed(1)}s] · {s.strategyName === 'FIFO' ? 'baseline' : `won ${s.p95RackTripSec.beatsFifoCount}/${s.runs.length}`}
                    </div>
                  </td>
                  <td className="px-3 py-2.5 text-right text-slate-200">
                    {s.onTimePct.mean.toFixed(1)}%
                    <div className="text-[10px] text-slate-400">
                      {s.strategyName === 'FIFO' ? 'baseline' : `won ${s.onTimePct.beatsFifoCount}/${s.runs.length}, tied ${s.onTimePct.tiesFifoCount}`}
                    </div>
                  </td>
                  <td className="px-3 py-2.5 text-right text-emerald-300">
                    {s.shippedPerHour.mean.toFixed(1)}
                    <div className="text-[10px] text-slate-400">
                      [{s.shippedPerHour.min.toFixed(0)}–{s.shippedPerHour.max.toFixed(0)}] · {s.strategyName === 'FIFO' ? 'baseline' : `won ${s.shippedPerHour.beatsFifoCount}/${s.runs.length}`}
                    </div>
                  </td>
                  <td className="px-3 py-2.5 text-right text-slate-200">
                    {Math.round(s.totalDistanceCells.mean).toLocaleString()}
                    <div className="text-[10px] text-slate-400">
                      {s.strategyName === 'FIFO' ? 'baseline' : `won ${s.totalDistanceCells.beatsFifoCount}/${s.runs.length}`}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {fifo && cutoff && (
          <p className="text-sm leading-relaxed text-slate-300">
            In this {report.simDurationSec.toFixed(0)}s Holiday Peak run, <strong>Earliest Cut-Off</strong> changed shipped throughput by{' '}
            <span className="font-mono text-slate-100">{pctDelta(cutoff.shippedPerHour.mean, fifo.shippedPerHour.mean)}</span>{' '}
            ({fifo.shippedPerHour.mean.toFixed(1)} → {cutoff.shippedPerHour.mean.toFixed(1)} u/hr, beating FIFO in {cutoff.shippedPerHour.beatsFifoCount}/{cutoff.runs.length} seeds), reduced mean rack trip time by{' '}
            <span className="font-mono text-slate-100">{pctDelta(cutoff.avgRackTripSec.mean, fifo.avgRackTripSec.mean)}</span>{' '}
            ({fifo.avgRackTripSec.mean.toFixed(1)}s → {cutoff.avgRackTripSec.mean.toFixed(1)}s, beating FIFO in {cutoff.avgRackTripSec.beatsFifoCount}/{cutoff.runs.length} seeds), and cut total robot travel by{' '}
            <span className="font-mono text-slate-100">{pctDelta(cutoff.totalDistanceCells.mean, fifo.totalDistanceCells.mean)}</span>. On-time percentage tied at 100.0% because the {report.simDurationSec.toFixed(0)}s simulation window is shorter than the 45-minute Same-Day cut-off horizon—no orders actually reached their deadline inside this window.
          </p>
        )}
      </section>

      {/* 07. What I Would Test Next */}
      <section className="space-y-3">
        <h2 className="text-xl font-semibold text-slate-100">07. What I Would Test Next</h2>
        <ul className="list-disc space-y-1.5 pl-5 text-sm leading-relaxed text-slate-300">
          <li>Longer 60–120 simulated minute windows to capture actual deadline misses and test cut-off separation between Earliest Cut-Off and Highest Priority (which tied in the 5-minute window because Same-Day orders share a fixed 45-min offset).</li>
          <li>Dynamic slotting sensitivity (ABC fast-mover placement vs. random placement) and its impact on congestion in central cross-aisles.</li>
          <li>Mixed robot-fleet sizing and charging-threshold sweeps during sustained Same-Day surges with scheduled station outages.</li>
        </ul>
      </section>

      {/* 08. Limits */}
      <section className="space-y-3 border-t border-[#1d2b40] pt-6">
        <h2 className="text-xl font-semibold text-slate-100">08. Limitations</h2>
        <ul className="list-disc space-y-1.5 pl-5 text-sm leading-relaxed text-slate-300">
          <li>Synthetic demand and idealized kinematic movement (no acceleration curves, human walking delays, or sensor calibration noise).</li>
          <li>Short default experiment horizons (300s simulated) are tuned for fast browser execution; multi-hour peak behavior requires longer runs.</li>
          <li>Baseline 10-seed run uses 160 robots / 280 racks to complete reproducibly in ~20 seconds; full 1,000-robot fleet runs behave differently under aisle congestion.</li>
        </ul>
      </section>
    </article>
  );
};
