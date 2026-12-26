import React from 'react';
import { ArrowRight, FlaskConical, Play } from 'lucide-react';
import experimentsData from '../data/experiments.json';
import { StrategyExperimentReport } from '../sim/types';

interface SavedExperiments {
  headline: StrategyExperimentReport;
  short5m: StrategyExperimentReport;
  tightCutoff15m: StrategyExperimentReport;
}

const savedExperiments = experimentsData as unknown as SavedExperiments;

const formatWtl = (
  isFifo: boolean,
  beats: number,
  ties: number,
  worse: number,
  total: number,
) => {
  if (isFifo) return 'baseline';
  return `w ${beats} / t ${ties} / l ${worse} (of ${total})`;
};

const ExperimentTable: React.FC<{
  report: StrategyExperimentReport;
  subtitle?: string;
}> = ({ report, subtitle }) => {
  const measurable = Boolean(report.onTimeMeasurable);
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <div className="text-sm font-semibold text-slate-100">
          {report.label ?? `${(report.simDurationSec / 60).toFixed(0)} min`}
        </div>
        <span className="font-mono text-[11px] text-slate-400">
          {report.runId} · {report.simDurationSec}s total / {report.warmupSec ?? 0}s warm-up /{' '}
          {report.measuredDurationSec ?? report.simDurationSec}s measured · {report.completedAtIso.slice(0, 10)}
        </span>
      </div>
      {subtitle && <p className="text-xs text-slate-400">{subtitle}</p>}
      <div className="overflow-x-auto rounded-md border border-[#223047] bg-[#101928]">
        <table className="w-full border-collapse text-left text-xs">
          <thead className="border-b border-[#223047] bg-[#131e30] text-[11px] text-slate-400">
            <tr>
              <th className="px-2.5 py-2.5">Strategy</th>
              <th className="px-2.5 py-2.5 text-right">Avg Trip</th>
              <th className="px-2.5 py-2.5 text-right">P95 Trip</th>
              <th className="px-2.5 py-2.5 text-right">Shipped u/hr</th>
              <th className="px-2.5 py-2.5 text-right">Picked u/hr</th>
              <th className="px-2.5 py-2.5 text-right">Distance (cells)</th>
              <th className="px-2.5 py-2.5 text-right">On-Time %</th>
              <th className="px-2.5 py-2.5 text-right">Deadlocks</th>
              <th className="px-2.5 py-2.5 text-right">Col.</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#1b273a] font-mono tabular-nums">
            {report.summaries.map((s) => {
              const isFifo = s.strategyName === 'FIFO';
              const n = s.runs.length;
              return (
                <tr key={s.strategyId}>
                  <td className="px-2.5 py-2.5 font-sans font-medium text-slate-100 whitespace-nowrap">
                    {s.strategyName}
                  </td>
                  <td className="px-2.5 py-2.5 text-right text-slate-200 whitespace-nowrap">
                    {s.avgRackTripSec.mean.toFixed(1)}s
                    <div className="text-[10px] text-slate-400">
                      [{s.avgRackTripSec.min.toFixed(1)}–{s.avgRackTripSec.max.toFixed(1)}]
                    </div>
                    <div className="text-[10px] text-slate-500">
                      {formatWtl(isFifo, s.avgRackTripSec.beatsFifoCount, s.avgRackTripSec.tiesFifoCount, s.avgRackTripSec.worseThanFifoCount, n)}
                    </div>
                  </td>
                  <td className="px-2.5 py-2.5 text-right text-slate-200 whitespace-nowrap">
                    {s.p95RackTripSec.mean.toFixed(1)}s
                    <div className="text-[10px] text-slate-400">
                      [{s.p95RackTripSec.min.toFixed(1)}–{s.p95RackTripSec.max.toFixed(1)}]
                    </div>
                    <div className="text-[10px] text-slate-500">
                      {formatWtl(isFifo, s.p95RackTripSec.beatsFifoCount, s.p95RackTripSec.tiesFifoCount, s.p95RackTripSec.worseThanFifoCount, n)}
                    </div>
                  </td>
                  <td className="px-2.5 py-2.5 text-right text-emerald-300 whitespace-nowrap">
                    {s.shippedPerHour.mean.toFixed(1)}
                    <div className="text-[10px] text-slate-400">
                      [{s.shippedPerHour.min.toFixed(0)}–{s.shippedPerHour.max.toFixed(0)}]
                    </div>
                    <div className="text-[10px] text-slate-500">
                      {formatWtl(isFifo, s.shippedPerHour.beatsFifoCount, s.shippedPerHour.tiesFifoCount, s.shippedPerHour.worseThanFifoCount, n)}
                    </div>
                  </td>
                  <td className="px-2.5 py-2.5 text-right text-sky-300 whitespace-nowrap">
                    {s.pickedPerHour ? s.pickedPerHour.mean.toFixed(1) : '—'}
                    {s.pickedPerHour && (
                      <>
                        <div className="text-[10px] text-slate-400">
                          [{s.pickedPerHour.min.toFixed(0)}–{s.pickedPerHour.max.toFixed(0)}]
                        </div>
                        <div className="text-[10px] text-slate-500">
                          {formatWtl(isFifo, s.pickedPerHour.beatsFifoCount, s.pickedPerHour.tiesFifoCount, s.pickedPerHour.worseThanFifoCount, n)}
                        </div>
                      </>
                    )}
                  </td>
                  <td className="px-2.5 py-2.5 text-right text-slate-200 whitespace-nowrap">
                    {Math.round(s.totalDistanceCells.mean).toLocaleString()}
                    <div className="text-[10px] text-slate-400">
                      [{Math.round(s.totalDistanceCells.min).toLocaleString()}–{Math.round(s.totalDistanceCells.max).toLocaleString()}]
                    </div>
                    <div className="text-[10px] text-slate-500">
                      {formatWtl(isFifo, s.totalDistanceCells.beatsFifoCount, s.totalDistanceCells.tiesFifoCount, s.totalDistanceCells.worseThanFifoCount, n)}
                    </div>
                  </td>
                  <td className="px-2.5 py-2.5 text-right text-slate-200 whitespace-nowrap">
                    {measurable ? (
                      <>
                        {s.onTimePct.mean.toFixed(1)}%
                        <div className="text-[10px] text-slate-400">
                          [{s.onTimePct.min.toFixed(1)}–{s.onTimePct.max.toFixed(1)}]
                        </div>
                        <div className="text-[10px] text-slate-500">
                          {formatWtl(isFifo, s.onTimePct.beatsFifoCount, s.onTimePct.tiesFifoCount, s.onTimePct.worseThanFifoCount, n)}
                        </div>
                      </>
                    ) : (
                      <div className="font-sans text-[10px] text-amber-300/90 max-w-[100px] ml-auto leading-tight">
                        Not measurable in this window
                      </div>
                    )}
                  </td>
                  <td className="px-2.5 py-2.5 text-right text-slate-200 whitespace-nowrap">
                    {s.deadlocks ? s.deadlocks.mean.toFixed(1) : '—'}
                    {s.deadlocks && (
                      <>
                        <div className="text-[10px] text-slate-400">
                          [{Math.round(s.deadlocks.min)}–{Math.round(s.deadlocks.max)}]
                        </div>
                        <div className="text-[10px] text-slate-500">
                          {formatWtl(isFifo, s.deadlocks.beatsFifoCount, s.deadlocks.tiesFifoCount, s.deadlocks.worseThanFifoCount, n)}
                        </div>
                      </>
                    )}
                  </td>
                  <td className="px-2.5 py-2.5 text-right text-slate-300">
                    {s.collisionsTotal ?? 0}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
};

export const CaseStudyPage: React.FC<{
  experimentReport?: StrategyExperimentReport | null;
  onOpenExperiment: () => void;
  onStartDemo: () => void;
  onOpenSimulator: () => void;
}> = ({ experimentReport, onOpenExperiment, onStartDemo, onOpenSimulator }) => {
  const headline = savedExperiments.headline;
  const short5m = savedExperiments.short5m;
  const tight15m = savedExperiments.tightCutoff15m;

  const hFifo = headline.summaries[0];
  const hEc = headline.summaries[1];
  const hHp = headline.summaries[2];
  const sFifo = short5m.summaries[0];
  const sEc = short5m.summaries[1];
  const tFifo = tight15m.summaries[0];
  const tEc = tight15m.summaries[1];
  const tHp = tight15m.summaries[2];

  const pctDelta = (val: number, base: number) =>
    base > 0 ? `${val >= base ? '+' : ''}${(((val - base) / base) * 100).toFixed(1)}%` : '0.0%';

  return (
    <article className="mx-auto max-w-5xl space-y-12 py-4 text-slate-200">
      <header className="space-y-4 border-b border-[#1d2b40] pb-8">
        <div className="text-xs text-slate-400">
          Operations &amp; Fulfillment Analytics Case Study · Simulated Data Only
        </div>
        <h1 className="text-balance text-3xl font-semibold tracking-tight text-slate-50 md:text-4xl">
          Reducing Deadline Delays in a Robotic Goods-to-Person Warehouse
        </h1>
        <p className="max-w-3xl text-sm leading-relaxed text-slate-300 md:text-base">
          An interactive, deterministic simulation study comparing <strong>FIFO</strong>, <strong>Earliest Cut-Off</strong>, and <strong>Highest Priority</strong> across identical paired seeds under standard and synthetic tight cut-off Holiday Peak demand.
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
            <FlaskConical className="h-3.5 w-3.5" /> Run Live 10-Seed Experiment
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
          In goods-to-person fulfillment centers, orders share a finite fleet of mobile robots, storage racks, and pick stations. During peak surges, FIFO sequencing treats a 90–130 minute Standard order the same as a 15–25 minute Same-Day order. Long rack round-trip times (waiting for a robot, travel, congestion, station queues, and worker handling) crowd out urgent work and drive missed shipping cut-offs.
        </p>
      </section>

      {/* 02. Approach */}
      <section className="space-y-3">
        <h2 className="text-xl font-semibold text-slate-100">02. Approach &amp; Strategy Definitions</h2>
        <p className="text-sm leading-relaxed text-slate-300">
          A browser-based discrete-tick simulator (Web Worker engine, HTML5 Canvas rendering) models a generic 160 × 100 cell facility with a strict checkerboard directed lane graph, physical single-file station queues, multi-step space-time reservations with intersection exit admission, congestion-aware A*, wait-for-cycle deadlock detection, battery charging, and strict inventory conservation. Every trip is decomposed into seven additive delay buckets that sum strictly to total trip time, and all tables export as Tableau-ready CSVs paired with KPI-reproducing SQL queries.
        </p>
        <ul className="list-disc space-y-1 pl-5 text-sm leading-relaxed text-slate-300">
          <li><strong>FIFO:</strong> Releases orders, picks racks, and dispatches outbound totes strictly by arrival order.</li>
          <li><strong>Earliest Cut-Off:</strong> Ranks by time remaining to cut-off ascending, then priority class, then arrival time.</li>
          <li><strong>Highest Priority:</strong> Ranks strictly by priority class (Same-Day &gt; Expedited &gt; Standard), then arrival time, using cut-off only as a final tie-break across <span className="font-mono text-slate-200">orderRelease</span>, <span className="font-mono text-slate-200">rackSelection</span>, and <span className="font-mono text-slate-200">outboundSequencing</span>.</li>
        </ul>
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
          <li>Each grid cell approximates 1 m × 1 m; empty robots move at 2 cells/s and may travel beneath stored racks, while carrying robots move at ~1.33 cells/s on one-way lanes.</li>
          <li>Each storage rack holds 16 single-SKU sections (4 × 4); tote racks carry up to 16 full order totes.</li>
          <li>Workers exhibit configurable random handling time variation (±25% default).</li>
          <li><strong>Standard cut-off offsets (non-overlapping):</strong> Same-Day 15–25 min, Expedited 40–60 min, Standard 90–130 min from order arrival.</li>
          <li><strong>Synthetic Tight Cut-Off stress offsets (overlapping):</strong> Same-Day 3–7 min, Expedited 4–9 min, Standard 6–12 min so real deadline misses occur inside a 15-minute experiment.</li>
          <li><strong>Deadlock definition:</strong> Brief traffic waits (&gt; 1.0s) are tracked separately from true deadlocks, which count wait-for cycles (<span className="font-mono text-slate-200">A→B→…→A</span>) persisting ≥ 1.5s or non-station stalls ≥ 12.0s.</li>
          <li>All layouts, SKUs, carrier names, and demand streams are synthetic; full assumptions are in <span className="font-mono text-slate-200">ASSUMPTIONS.md</span>.</li>
        </ul>
      </section>

      {/* 05. Experiment Design */}
      <section className="space-y-3">
        <h2 className="text-xl font-semibold text-slate-100">05. Experiment Design</h2>
        <p className="text-sm leading-relaxed text-slate-300">
          Every experiment runs <strong>{headline.seeds.length} paired seeds</strong> ({headline.seeds.join(', ')}) with identical demand across strategies: {headline.robotCount} robots, 280 racks, 120 SKUs, 8 inbound / 12 pick / 4 outbound stations, {headline.orderArrivalRatePerMin} orders/min arrival rate, {Math.round(headline.sameDayShare * 100)}% Same-Day / {Math.round(headline.expeditedShare * 100)}% Expedited mix. The 15-minute runs exclude a 2-minute (480-tick) warm-up period from KPI accounting.
        </p>
      </section>

      {/* 06. Results (All from saved src/data/experiments.json) */}
      <section className="space-y-8">
        <h2 className="text-xl font-semibold text-slate-100">06. Results (Measured Simulation Output)</h2>

        {experimentReport && (
          <ExperimentTable
            report={experimentReport}
            subtitle="Live worker run executed in your current browser session."
          />
        )}

        <ExperimentTable
          report={headline}
          subtitle="Headline run: 15 minutes total with first 2 minutes excluded as warm-up. No orders reached their 15–25 min Same-Day cut-off during this window, so On-Time % is honestly marked Not measurable."
        />

        {hFifo && hEc && hHp && (
          <p className="text-sm leading-relaxed text-slate-300">
            In the <strong>15-minute headline run</strong>, both deadline-aware rules improved shipped throughput ({hFifo.shippedPerHour.mean.toFixed(0)} → {hEc.shippedPerHour.mean.toFixed(0)} EC [{pctDelta(hEc.shippedPerHour.mean, hFifo.shippedPerHour.mean)}], {hHp.shippedPerHour.mean.toFixed(0)} HP [{pctDelta(hHp.shippedPerHour.mean, hFifo.shippedPerHour.mean)}]) and picked throughput ({hFifo.pickedPerHour?.mean.toFixed(0)} → {hEc.pickedPerHour?.mean.toFixed(0)} EC, {hHp.pickedPerHour?.mean.toFixed(0)} HP) on 10/10 seeds. Mean rack trip improved slightly ({hFifo.avgRackTripSec.mean.toFixed(1)}s → {hEc.avgRackTripSec.mean.toFixed(1)}s EC [won {hEc.avgRackTripSec.beatsFifoCount}/10, lost {hEc.avgRackTripSec.worseThanFifoCount}/10]; {hHp.avgRackTripSec.mean.toFixed(1)}s HP [won {hHp.avgRackTripSec.beatsFifoCount}/10, tied {hHp.avgRackTripSec.tiesFifoCount}, lost {hHp.avgRackTripSec.worseThanFifoCount}]). Average deadlocks fell to {hFifo.deadlocks?.mean.toFixed(1)} (FIFO), {hEc.deadlocks?.mean.toFixed(1)} (EC), and {hHp.deadlocks?.mean.toFixed(1)} (HP) per 13-min measured window with 0 collisions.
          </p>
        )}

        <ExperimentTable
          report={tight15m}
          subtitle={`Separate synthetic stress run with overlapping 3–12 min cut-offs (${tight15m.deadlinesReachedTotal?.toLocaleString() ?? 0} total deadlines reached across strategies/seeds) so On-Time % is measurable.`}
        />

        {tFifo && tEc && tHp && (
          <p className="text-sm leading-relaxed text-slate-300">
            Under <strong>overlapping tight cut-offs</strong>, <strong>Earliest Cut-Off</strong> and <strong>Highest Priority</strong> clearly diverge: Earliest Cut-Off achieved higher on-time rate (<strong>{tEc.onTimePct.mean.toFixed(1)}%</strong> vs <strong>{tHp.onTimePct.mean.toFixed(1)}%</strong> HP and <strong>{tFifo.onTimePct.mean.toFixed(1)}%</strong> FIFO) and slightly higher shipped u/hr ({tEc.shippedPerHour.mean.toFixed(0)} vs {tHp.shippedPerHour.mean.toFixed(0)}), while Highest Priority achieved higher picked u/hr ({tHp.pickedPerHour?.mean.toFixed(0)} vs {tEc.pickedPerHour?.mean.toFixed(0)}) and slightly lower average distance ({Math.round(tHp.totalDistanceCells.mean).toLocaleString()} vs {Math.round(tEc.totalDistanceCells.mean).toLocaleString()} cells). Both beat FIFO on on-time % and throughput in 10/10 seeds.
          </p>
        )}

        <ExperimentTable
          report={short5m}
          subtitle="5-minute comparison run (no warm-up) included to show startup effects and compare directly against the pre-fix engine."
        />

        {sFifo && sEc && (
          <p className="text-sm leading-relaxed text-slate-300">
            In the <strong>5-minute window</strong>, throughput starts much lower ({sFifo.shippedPerHour.mean.toFixed(0)} → {sEc.shippedPerHour.mean.toFixed(0)} u/hr) because racks are still filling the pick/outbound pipeline. Deadlocks stay near zero ({sFifo.deadlocks?.mean.toFixed(1)} FIFO, {sEc.deadlocks?.mean.toFixed(1)} EC, {short5m.summaries[2].deadlocks?.mean.toFixed(1)} HP), with 0 collisions.
          </p>
        )}

        {/* Before vs. After Deadlock Fix */}
        <div className="space-y-2">
          <div className="text-sm font-semibold text-slate-100">
            Deadlock Prevention: Before vs. After (15-min Headline, 2-min Warm-Up Excluded, Seeds 1001–1010)
          </div>
          <p className="text-xs text-slate-400">
            Measured baseline causes across 30 full 15-min runs (29,081 total deadlocks): head-on lane conflicts (63.4%), station-exit conflicts (25.2%), storage parking (5.1%), intersections (3.4%), station entry (1.9%), and charging (1.0%). Fixes applied identically to all strategies: strict checkerboard directed graph with paired station exit highways, single-file physical station queue ordering, multi-step space-time reservations with intersection exit admission, congestion-aware A*, idle queue evacuation, and 4-hop legal yield cascades. Deadlock thresholds were unchanged (1.5s cycle / 12.0s stall).
          </p>
          <div className="overflow-x-auto rounded-md border border-[#223047] bg-[#101928]">
            <table className="w-full border-collapse text-left text-xs font-mono tabular-nums">
              <thead className="border-b border-[#223047] bg-[#131e30] font-sans text-[11px] text-slate-400">
                <tr>
                  <th className="px-3 py-2">Strategy</th>
                  <th className="px-3 py-2 text-right">Deadlocks (Before → After)</th>
                  <th className="px-3 py-2 text-right">Shipped u/hr (Before → After)</th>
                  <th className="px-3 py-2 text-right">Avg Trip (Before → After)</th>
                  <th className="px-3 py-2 text-right">Collisions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#1b273a]">
                <tr>
                  <td className="px-3 py-2 font-sans text-slate-100">FIFO</td>
                  <td className="px-3 py-2 text-right text-emerald-300">919.2 → {headline.summaries[0].deadlocks?.mean.toFixed(1)} (−{(((919.2 - (headline.summaries[0].deadlocks?.mean ?? 0)) / 919.2) * 100).toFixed(1)}%)</td>
                  <td className="px-3 py-2 text-right text-slate-200">3,801 → {Math.round(headline.summaries[0].shippedPerHour.mean).toLocaleString()}</td>
                  <td className="px-3 py-2 text-right text-slate-200">138.9s → {headline.summaries[0].avgRackTripSec.mean.toFixed(1)}s</td>
                  <td className="px-3 py-2 text-right text-slate-300">0 → {headline.summaries[0].collisionsTotal ?? 0}</td>
                </tr>
                <tr>
                  <td className="px-3 py-2 font-sans text-slate-100">Earliest Cut-Off</td>
                  <td className="px-3 py-2 text-right text-emerald-300">1,024.2 → {headline.summaries[1].deadlocks?.mean.toFixed(1)} (−{(((1024.2 - (headline.summaries[1].deadlocks?.mean ?? 0)) / 1024.2) * 100).toFixed(1)}%)</td>
                  <td className="px-3 py-2 text-right text-slate-200">5,268 → {Math.round(headline.summaries[1].shippedPerHour.mean).toLocaleString()}</td>
                  <td className="px-3 py-2 text-right text-slate-200">137.5s → {headline.summaries[1].avgRackTripSec.mean.toFixed(1)}s</td>
                  <td className="px-3 py-2 text-right text-slate-300">0 → {headline.summaries[1].collisionsTotal ?? 0}</td>
                </tr>
                <tr>
                  <td className="px-3 py-2 font-sans text-slate-100">Highest Priority</td>
                  <td className="px-3 py-2 text-right text-emerald-300">926.6 → {headline.summaries[2].deadlocks?.mean.toFixed(1)} (−{(((926.6 - (headline.summaries[2].deadlocks?.mean ?? 0)) / 926.6) * 100).toFixed(1)}%)</td>
                  <td className="px-3 py-2 text-right text-slate-200">5,319 → {Math.round(headline.summaries[2].shippedPerHour.mean).toLocaleString()}</td>
                  <td className="px-3 py-2 text-right text-slate-200">137.9s → {headline.summaries[2].avgRackTripSec.mean.toFixed(1)}s</td>
                  <td className="px-3 py-2 text-right text-slate-300">0 → {headline.summaries[2].collisionsTotal ?? 0}</td>
                </tr>
              </tbody>
            </table>
          </div>
          <p className="text-xs text-slate-400">
            Scaling check (10-min Holiday Peak, seeds 1001–1003, 0 collisions, 0 stuck &gt;30s, balanced inventory): 400 robots averaged 5.7 (FIFO), 11.0 (EC), and 13.0 (HP) deadlocks at 0.86–0.99 ms/tick; 1,000 robots averaged 15.7 (FIFO), 21.7 (EC), and 32.7 (HP) deadlocks at 1.53–1.63 ms/tick.
          </p>
        </div>
      </section>

      {/* 07. What I Would Test Next */}
      <section className="space-y-3">
        <h2 className="text-xl font-semibold text-slate-100">07. What I Would Test Next</h2>
        <ul className="list-disc space-y-1.5 pl-5 text-sm leading-relaxed text-slate-300">
          <li>60–120 simulated minute windows under standard 15–25 min cut-offs to test long-horizon backlog accumulation and battery-charging cycles.</li>
          <li>Dedicated empty-robot parking pockets near high-turnover storage rows to cut the remaining empty-on-empty storage deadlocks (58% of the residual 215 events across 30 full runs).</li>
          <li>Dynamic slotting sensitivity (ABC fast-mover placement vs. random placement) and scheduled station outage recovery.</li>
        </ul>
      </section>

      {/* 08. Limits */}
      <section className="space-y-3 border-t border-[#1d2b40] pt-6">
        <h2 className="text-xl font-semibold text-slate-100">08. Limitations</h2>
        <ul className="list-disc space-y-1.5 pl-5 text-sm leading-relaxed text-slate-300">
          <li>All data is synthetic, with idealized cell-by-cell kinematics (no acceleration curves, human walking delays, or sensor calibration noise).</li>
          <li>A small residual of deadlocks remains (~4.8–6.9 per 13-min measured run at 160 robots; ~15.7–32.7 per 10-min run at 1,000 robots), dominated by empty-robot storage parking stubs and dense 4-way intersections; all recover safely with 0 collisions.</li>
          <li>The tight cut-off stress run uses compressed 3–12 min deadlines purely to exercise deadline misses inside a 15-min benchmark—absolute on-time percentages should not be extrapolated directly to real fulfillment centers.</li>
          <li>10-seed experiments use 160 robots / 280 racks to complete reproducibly in ~60 seconds; full 1,000-robot fleet runs were checked on 3 seeds for 10 simulated minutes.</li>
        </ul>
      </section>
    </article>
  );
};
