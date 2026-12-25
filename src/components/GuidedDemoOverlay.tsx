import React from 'react';
import { ChevronLeft, ChevronRight, FastForward, Play, X } from 'lucide-react';
import { fmtDuration } from '../utils/format';

export interface DemoMetrics {
  strategyName: string;
  simTimeSec: number;
  shippedPerHour: number;
  ordersShipped: number;
  avgRackTripSec: number;
  p95RackTripSec: number;
  bottleneckName: string;
  bottleneckUtilPct: number;
  onTimePct: number;
}

export const DEMO_STEP_COUNT = 5;

export const GuidedDemoOverlay: React.FC<{
  step: number;
  busy: boolean;
  fifoMetrics: DemoMetrics | null;
  cutoffMetrics: DemoMetrics | null;
  onBack: () => void;
  onNext: () => void;
  onSkip: () => void;
  onExit: () => void;
}> = ({ step, busy, fifoMetrics, cutoffMetrics, onBack, onNext, onSkip, onExit }) => {
  const titles = [
    '1. Holiday Peak Scenario (Fixed Seed 420026)',
    '2. Baseline Run: FIFO Dispatching',
    '3. Bottleneck Highlight',
    '4. Apply Deadline Prioritization',
    '5. Side-by-Side Comparison',
  ];

  const bodies = [
    'This 2-minute walkthrough runs a controlled Holiday Peak surge with fixed seed 420026 so every strategy faces the exact same order stream. When you exit, your own settings and live simulation are restored.',
    'FIFO serves orders strictly in arrival order regardless of ship deadline. Watch the live floor run at 20× speed while we capture baseline rack trip time, throughput, and station utilization.',
    fifoMetrics
      ? `Baseline captured at ${fmtDuration(fifoMetrics.simTimeSec)}. Current primary constraint: ${fifoMetrics.bottleneckName} (${fifoMetrics.bottleneckUtilPct.toFixed(1)}% utilized). We highlighted this area on the map so you can see where queues form.`
      : 'Evaluating the busiest constraint from the FIFO baseline run.',
    'Now we reset to the exact same seed (420026) and demand stream, switching order release and outbound sequencing to Earliest Cut-Off with workload-balanced stations.',
    'Both strategies processed the exact same synthetic demand. Numbers below come directly from the two live worker runs—no pre-recorded values.',
  ];

  const delta = (a: number, b: number) => {
    if (b === 0) return '—';
    const p = ((a - b) / b) * 100;
    return `${p >= 0 ? '+' : ''}${p.toFixed(1)}%`;
  };

  return (
    <div
      className="fixed bottom-4 right-4 left-4 z-40 mx-auto max-w-2xl rounded-lg border border-sky-500/50 bg-[#0d1624]/95 p-4 shadow-2xl backdrop-blur"
      role="dialog"
      aria-label="Guided Demo Walkthrough"
    >
      <div className="flex items-start justify-between gap-3">
        <div>
          <div className="text-[11px] font-medium text-sky-300">
            Guided Demo · Step {step + 1} of {DEMO_STEP_COUNT}
          </div>
          <h3 className="mt-0.5 text-sm font-semibold text-slate-100">{titles[step]}</h3>
        </div>
        <button
          onClick={onExit}
          className="flex items-center gap-1 rounded border border-[#223047] px-2 py-1 text-[11px] text-slate-300 hover:bg-[#19273d]"
          aria-label="Exit guided demo and restore settings"
        >
          <X className="h-3.5 w-3.5" /> Exit
        </button>
      </div>

      <p className="mt-2 text-xs leading-relaxed text-slate-300">{bodies[step]}</p>

      {/* Progress bar */}
      <div className="mt-3 flex gap-1">
        {Array.from({ length: DEMO_STEP_COUNT }).map((_, i) => (
          <div
            key={i}
            className={`h-1 flex-1 rounded-full ${i <= step ? 'bg-sky-400' : 'bg-[#1e2c42]'}`}
          />
        ))}
      </div>

      {/* Live metric summary */}
      {(step === 1 || step === 2) && fifoMetrics && (
        <div className="mt-3 grid grid-cols-3 gap-2 rounded border border-[#1d2b40] bg-[#0a121d] p-2.5 font-mono text-[11px] tabular-nums">
          <div>
            <div className="font-sans text-[10px] text-slate-400">FIFO Ship u/hr</div>
            <div className="text-slate-100">{fifoMetrics.shippedPerHour.toFixed(0)}</div>
          </div>
          <div>
            <div className="font-sans text-[10px] text-slate-400">FIFO Avg Trip</div>
            <div className="text-slate-100">{fmtDuration(fifoMetrics.avgRackTripSec)}</div>
          </div>
          <div>
            <div className="font-sans text-[10px] text-slate-400">Bottleneck</div>
            <div className="truncate text-amber-300">{fifoMetrics.bottleneckName}</div>
          </div>
        </div>
      )}

      {step === 4 && fifoMetrics && cutoffMetrics && (
        <div className="mt-3 overflow-x-auto rounded border border-[#1d2b40] bg-[#0a121d]">
          <table className="w-full text-left text-[11px] font-mono tabular-nums">
            <thead className="border-b border-[#1d2b40] text-slate-400 font-sans">
              <tr>
                <th className="px-2.5 py-1.5">Metric</th>
                <th className="px-2.5 py-1.5 text-right">FIFO</th>
                <th className="px-2.5 py-1.5 text-right">Earliest Cut-Off</th>
                <th className="px-2.5 py-1.5 text-right">Delta</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#152031]">
              <tr>
                <td className="px-2.5 py-1.5 font-sans text-slate-300">Shipped u/hr</td>
                <td className="px-2.5 py-1.5 text-right">{fifoMetrics.shippedPerHour.toFixed(1)}</td>
                <td className="px-2.5 py-1.5 text-right text-emerald-300">{cutoffMetrics.shippedPerHour.toFixed(1)}</td>
                <td className="px-2.5 py-1.5 text-right text-sky-300">{delta(cutoffMetrics.shippedPerHour, fifoMetrics.shippedPerHour)}</td>
              </tr>
              <tr>
                <td className="px-2.5 py-1.5 font-sans text-slate-300">Avg Rack Trip</td>
                <td className="px-2.5 py-1.5 text-right">{fmtDuration(fifoMetrics.avgRackTripSec)}</td>
                <td className="px-2.5 py-1.5 text-right text-emerald-300">{fmtDuration(cutoffMetrics.avgRackTripSec)}</td>
                <td className="px-2.5 py-1.5 text-right text-sky-300">{delta(cutoffMetrics.avgRackTripSec, fifoMetrics.avgRackTripSec)}</td>
              </tr>
              <tr>
                <td className="px-2.5 py-1.5 font-sans text-slate-300">P95 Rack Trip</td>
                <td className="px-2.5 py-1.5 text-right">{fmtDuration(fifoMetrics.p95RackTripSec)}</td>
                <td className="px-2.5 py-1.5 text-right">{fmtDuration(cutoffMetrics.p95RackTripSec)}</td>
                <td className="px-2.5 py-1.5 text-right text-sky-300">{delta(cutoffMetrics.p95RackTripSec, fifoMetrics.p95RackTripSec)}</td>
              </tr>
              <tr>
                <td className="px-2.5 py-1.5 font-sans text-slate-300">Orders Shipped</td>
                <td className="px-2.5 py-1.5 text-right">{fifoMetrics.ordersShipped}</td>
                <td className="px-2.5 py-1.5 text-right">{cutoffMetrics.ordersShipped}</td>
                <td className="px-2.5 py-1.5 text-right text-slate-400">{cutoffMetrics.ordersShipped - fifoMetrics.ordersShipped >= 0 ? '+' : ''}{cutoffMetrics.ordersShipped - fifoMetrics.ordersShipped}</td>
              </tr>
            </tbody>
          </table>
        </div>
      )}

      <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <button
            onClick={onBack}
            disabled={step === 0 || busy}
            className="flex items-center gap-1 rounded border border-[#223047] bg-[#131e30] px-2.5 py-1.5 text-xs text-slate-200 hover:bg-[#1c2b44] disabled:opacity-40"
          >
            <ChevronLeft className="h-3.5 w-3.5" /> Back
          </button>
          <button
            onClick={onSkip}
            disabled={busy || step === DEMO_STEP_COUNT - 1}
            className="flex items-center gap-1 rounded border border-[#223047] px-2.5 py-1.5 text-xs text-slate-300 hover:bg-[#19273d] disabled:opacity-40"
          >
            <FastForward className="h-3.5 w-3.5" /> Skip
          </button>
        </div>

        <button
          onClick={step === DEMO_STEP_COUNT - 1 ? onExit : onNext}
          disabled={busy}
          className="flex items-center gap-1.5 rounded bg-sky-500 px-3.5 py-1.5 text-xs font-semibold text-slate-950 hover:bg-sky-400 disabled:opacity-50"
        >
          {busy ? (
            'Simulating…'
          ) : step === DEMO_STEP_COUNT - 1 ? (
            'Finish & Restore'
          ) : (
            <>
              {step === 0 ? <Play className="h-3.5 w-3.5" /> : null}
              Next <ChevronRight className="h-3.5 w-3.5" />
            </>
          )}
        </button>
      </div>
    </div>
  );
};
