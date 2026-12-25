import React from 'react';
import { ArrowRight, BookOpen, Play, SlidersHorizontal } from 'lucide-react';
import baselineExp from '../data/baselineExperiment.json';
import { StrategyExperimentReport } from '../sim/types';

export const LandingPage: React.FC<{
  experimentReport?: StrategyExperimentReport | null;
  onStartDemo: () => void;
  onOpenSimulator: () => void;
  onOpenCaseStudy: () => void;
}> = ({ experimentReport, onStartDemo, onOpenSimulator, onOpenCaseStudy }) => {
  const report = (experimentReport ?? (baselineExp as unknown as StrategyExperimentReport));
  const fifo = report.summaries.find((s) => s.strategyName === 'FIFO');
  const cutoff = report.summaries.find((s) => s.strategyName === 'Earliest Cut-Off');
  const throughputGainPct =
    fifo && cutoff && fifo.shippedPerHour.mean > 0
      ? ((cutoff.shippedPerHour.mean - fifo.shippedPerHour.mean) / fifo.shippedPerHour.mean) * 100
      : 0;
  const tripDeltaPct =
    fifo && cutoff && fifo.avgRackTripSec.mean > 0
      ? ((cutoff.avgRackTripSec.mean - fifo.avgRackTripSec.mean) / fifo.avgRackTripSec.mean) * 100
      : 0;

  return (
    <div className="min-h-screen bg-[#0b111a] text-slate-100">
      {/* Clean 3-zone top bar */}
      <header className="mx-auto flex max-w-6xl items-center justify-between gap-8 px-6 py-5 border-b border-[#1d2b40]">
        <span className="whitespace-nowrap shrink-0 text-base font-semibold tracking-tight text-slate-100">
          Warehouse Flow Simulator
        </span>
        <nav className="hidden md:flex items-center gap-6 text-sm text-slate-400">
          <button onClick={onStartDemo} className="whitespace-nowrap shrink-0 hover:text-slate-100 transition-colors">
            Guided Demo
          </button>
          <button onClick={onOpenCaseStudy} className="whitespace-nowrap shrink-0 hover:text-slate-100 transition-colors">
            Case Study
          </button>
          <button onClick={onOpenSimulator} className="whitespace-nowrap shrink-0 hover:text-slate-100 transition-colors">
            Simulator
          </button>
        </nav>
        <button
          onClick={onOpenSimulator}
          className="whitespace-nowrap shrink-0 rounded-md bg-sky-500 px-4 py-2 text-xs font-semibold text-slate-950 transition-colors hover:bg-sky-400"
        >
          Open Simulator
        </button>
      </header>

      <main className="mx-auto max-w-6xl px-6 py-14 md:py-20">
        <div className="grid grid-cols-1 items-stretch gap-12 lg:grid-cols-12">
          <div className="flex flex-col justify-center space-y-6 lg:col-span-7">
            <h1 className="max-w-2xl text-balance text-4xl font-semibold leading-tight tracking-tight text-slate-50 md:text-5xl">
              Robotic Goods-to-Person Warehouse Simulation
            </h1>

            <p className="max-w-xl text-base leading-relaxed text-slate-300 md:text-lg">
              Deadline orders miss shipping cut-offs when shared rack handling time stalls under peak demand; this interactive simulator lets analysts diagnose delays, enforce safety locks, and test prioritization rules on identical synthetic demand.
            </p>

            <div className="flex flex-wrap items-center gap-3 pt-2">
              <button
                onClick={onStartDemo}
                className="flex items-center gap-2 rounded-md bg-sky-500 px-5 py-2.5 text-sm font-semibold text-slate-950 transition-colors hover:bg-sky-400 whitespace-nowrap"
              >
                <Play className="h-4 w-4" />
                Guided Demo
              </button>
              <button
                onClick={onOpenSimulator}
                className="flex items-center gap-2 rounded-md border border-[#2a3b56] bg-[#121c2c] px-5 py-2.5 text-sm font-medium text-slate-100 transition-colors hover:bg-[#192840] whitespace-nowrap"
              >
                <SlidersHorizontal className="h-4 w-4" />
                Open Simulator
              </button>
              <button
                onClick={onOpenCaseStudy}
                className="flex items-center gap-2 rounded-md border border-transparent px-4 py-2.5 text-sm font-medium text-sky-300 transition-colors hover:bg-[#121c2c] whitespace-nowrap"
              >
                <BookOpen className="h-4 w-4" />
                Case Study
                <ArrowRight className="h-3.5 w-3.5" />
              </button>
            </div>

            <p className="text-xs text-slate-400">
              All data is simulated client-side using a deterministic random seed. No backend, login, employer data, or external APIs are used.
            </p>
          </div>

          {/* Crisp inline SVG schematic of the 160x100 simulated floor */}
          <div className="flex items-center lg:col-span-5">
            <div className="w-full rounded-lg border border-[#223047] bg-[#0e1623] p-5">
              <div className="mb-3 flex items-center justify-between text-xs text-slate-400">
                <span>Synthetic 160 × 100 Floor Flow</span>
                <span className="font-mono tabular-nums">No real facility data</span>
              </div>
              <svg viewBox="0 0 420 220" className="w-full" role="img" aria-label="Material flow schematic from inbound docks through storage racks and pick stations to outbound docks">
                <rect x="4" y="4" width="412" height="212" rx="6" fill="#090f18" stroke="#1d2b40" />
                {/* Charging margins */}
                <rect x="20" y="16" width="380" height="10" rx="2" fill="#0e2c3a" stroke="#0891b2" strokeOpacity="0.45" />
                <text x="210" y="24" textAnchor="middle" fill="#67e8f9" fontSize="8" className="font-mono">CHARGING BAYS</text>
                <rect x="20" y="194" width="380" height="10" rx="2" fill="#0e2c3a" stroke="#0891b2" strokeOpacity="0.45" />
                <text x="210" y="202" textAnchor="middle" fill="#67e8f9" fontSize="8" className="font-mono">CHARGING BAYS</text>

                {/* Inbound */}
                <rect x="20" y="42" width="56" height="136" rx="4" fill="#172554" stroke="#2563eb" />
                <text x="48" y="106" textAnchor="middle" fill="#93c5fd" fontSize="10" fontWeight="600">Inbound</text>
                <text x="48" y="120" textAnchor="middle" fill="#60a5fa" fontSize="8" className="font-mono">IN-01..20</text>

                {/* Storage field */}
                <rect x="104" y="42" width="144" height="136" rx="4" fill="#111b2a" stroke="#334155" />
                {[0, 1, 2, 3].map((r) =>
                  [0, 1, 2, 3].map((c) => (
                    <rect
                      key={`${r}-${c}`}
                      x={116 + c * 32}
                      y={58 + r * 26}
                      width="24"
                      height="14"
                      rx="2"
                      fill={(r + c) % 3 === 0 ? '#1e3a5f' : '#1b293d'}
                      stroke="#475569"
                      strokeWidth="0.6"
                    />
                  )),
                )}
                <text x="176" y="170" textAnchor="middle" fill="#94a3b8" fontSize="8" className="font-mono">RACK PODS (16 sections each)</text>

                {/* Pick stations */}
                <rect x="276" y="42" width="58" height="136" rx="4" fill="#3b0764" stroke="#9333ea" />
                <text x="305" y="106" textAnchor="middle" fill="#d8b4fe" fontSize="10" fontWeight="600">Pick</text>
                <text x="305" y="120" textAnchor="middle" fill="#c084fc" fontSize="8" className="font-mono">PK-01..30</text>

                {/* Outbound docks */}
                <rect x="358" y="42" width="42" height="136" rx="4" fill="#431407" stroke="#ea580c" />
                <text x="379" y="106" textAnchor="middle" fill="#fdba74" fontSize="9" fontWeight="600">Out</text>
                <text x="379" y="120" textAnchor="middle" fill="#fb923c" fontSize="7" className="font-mono">OB-01..10</text>

                {/* Flow arrows */}
                <g stroke="#38bdf8" strokeWidth="1.5" fill="none">
                  <path d="M78 110 L100 110" />
                  <path d="M96 106 L101 110 L96 114" />
                  <path d="M250 110 L272 110" />
                  <path d="M268 106 L273 110 L268 114" />
                  <path d="M336 110 L354 110" />
                  <path d="M350 106 L355 110 L350 114" />
                </g>
              </svg>
            </div>
          </div>
        </div>

        {/* Full-width measured proof strip directly from actual 10-seed simulation */}
        <section className="mt-16 grid grid-cols-2 gap-6 border-t border-[#1d2b40] pt-10 md:grid-cols-4">
          <div>
            <div className="text-xs text-slate-400">Paired seeds tested</div>
            <div className="mt-1 font-mono text-2xl font-semibold tabular-nums text-slate-100">
              {report.seeds.length}
            </div>
            <div className="mt-1 text-xs text-slate-400">Holiday Peak · {report.robotCount} robots</div>
          </div>
          <div>
            <div className="text-xs text-slate-400">Earliest Cut-Off vs FIFO</div>
            <div className="mt-1 font-mono text-2xl font-semibold tabular-nums text-emerald-400">
              {throughputGainPct >= 0 ? '+' : ''}
              {throughputGainPct.toFixed(1)}%
            </div>
            <div className="mt-1 text-xs text-slate-400">
              Shipped u/hr ({cutoff?.shippedPerHour.beatsFifoCount ?? 0}/{report.seeds.length} seeds won)
            </div>
          </div>
          <div>
            <div className="text-xs text-slate-400">Avg rack trip delta</div>
            <div className="mt-1 font-mono text-2xl font-semibold tabular-nums text-sky-300">
              {tripDeltaPct.toFixed(1)}%
            </div>
            <div className="mt-1 text-xs text-slate-400">
              {fifo?.avgRackTripSec.mean.toFixed(1)}s → {cutoff?.avgRackTripSec.mean.toFixed(1)}s mean
            </div>
          </div>
          <div>
            <div className="text-xs text-slate-400">Automated diagnostics</div>
            <div className="mt-1 font-mono text-2xl font-semibold tabular-nums text-slate-100">
              28
            </div>
            <div className="mt-1 text-xs text-slate-400">Conservation, safety, delay &amp; CSV checks</div>
          </div>
        </section>
      </main>
    </div>
  );
};
