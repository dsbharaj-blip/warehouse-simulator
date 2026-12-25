import React from 'react';
import { ArrowDownRight, ArrowUpRight, Minus, Play, Square } from 'lucide-react';
import baselineExp from '../data/baselineExperiment.json';
import { StrategyExperimentReport } from '../sim/types';

export const ExperimentPanel: React.FC<{
  report: StrategyExperimentReport | null;
  running: boolean;
  progressDone: number;
  progressTotal: number;
  progressText: string;
  onRun: () => void;
  onCancel: () => void;
}> = ({
  report,
  running,
  progressDone,
  progressTotal,
  progressText,
  onRun,
  onCancel,
}) => {
  const active = report ?? (baselineExp as unknown as StrategyExperimentReport);
  const isBaseline = !report;
  const pct = progressTotal > 0 ? Math.round((progressDone / progressTotal) * 100) : 0;

  const badge = (beats: number, ties: number, worse: number, total: number, isFifo: boolean) => {
    if (isFifo) return <span className="text-[10px] text-slate-500">baseline</span>;
    if (beats > worse) {
      return (
        <span className="inline-flex items-center gap-0.5 text-[10px] text-emerald-400">
          <ArrowUpRight className="h-3 w-3" /> won {beats}/{total}
        </span>
      );
    }
    if (worse > beats) {
      return (
        <span className="inline-flex items-center gap-0.5 text-[10px] text-red-400">
          <ArrowDownRight className="h-3 w-3" /> lost {worse}/{total}
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-0.5 text-[10px] text-slate-400">
        <Minus className="h-3 w-3" /> tied {ties}/{total}
      </span>
    );
  };

  return (
    <div className="space-y-4 rounded-md border border-[#223047] bg-[#101928] p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-sm font-semibold text-slate-100">
            10-Seed Controlled Experiment (FIFO vs. Earliest Cut-Off vs. Highest Priority)
          </h3>
          <p className="mt-0.5 text-xs text-slate-400">
            Runs identical demand across 10 paired seeds and reports mean, min–max range, and win/tie/loss counts honestly—including ties or regressions.
          </p>
        </div>
        <div className="flex items-center gap-2">
          {running ? (
            <button
              onClick={onCancel}
              className="flex items-center gap-1.5 rounded bg-red-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-red-500"
            >
              <Square className="h-3.5 w-3.5" /> Cancel
            </button>
          ) : (
            <button
              onClick={onRun}
              className="flex items-center gap-1.5 rounded bg-sky-500 px-4 py-1.5 text-xs font-semibold text-slate-950 hover:bg-sky-400"
            >
              <Play className="h-3.5 w-3.5" /> Run 10-Seed Experiment
            </button>
          )}
        </div>
      </div>

      {running && (
        <div className="space-y-1.5 rounded border border-sky-500/40 bg-[#0b1320] p-3">
          <div className="flex items-center justify-between text-xs">
            <span className="text-sky-300">{progressText || 'Running paired seed simulations…'}</span>
            <span className="font-mono tabular-nums text-slate-300">
              {progressDone}/{progressTotal} ({pct}%)
            </span>
          </div>
          <div className="h-2 w-full overflow-hidden rounded-xs bg-[#182334]">
            <div className="h-full bg-sky-400 transition-all duration-150" style={{ width: `${pct}%` }} />
          </div>
        </div>
      )}

      <div className="text-[11px] font-mono text-slate-400">
        {isBaseline ? 'Baseline verified engine run' : 'Latest live worker run'} · {active.runId} · {active.seeds.length} seeds · {active.ticksPerRun} ticks ({active.simDurationSec.toFixed(0)}s) · {active.robotCount} robots
      </div>

      <div className="overflow-x-auto rounded border border-[#1d2b40]">
        <table className="w-full border-collapse text-left text-xs">
          <thead className="border-b border-[#223047] bg-[#131e30] text-[11px] text-slate-400">
            <tr>
              <th className="px-3 py-2.5">Strategy</th>
              <th className="px-3 py-2.5 text-right">Avg Rack Time</th>
              <th className="px-3 py-2.5 text-right">P95 Rack Time</th>
              <th className="px-3 py-2.5 text-right">On-Time %</th>
              <th className="px-3 py-2.5 text-right">Units / Hour</th>
              <th className="px-3 py-2.5 text-right">Distance (cells)</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#1b273a] font-mono tabular-nums">
            {active.summaries.map((s) => {
              const isFifo = s.strategyName === 'FIFO';
              const n = s.runs.length;
              return (
                <tr key={s.strategyId} className="hover:bg-[#152135]">
                  <td className="px-3 py-2.5 font-sans font-medium text-slate-100">{s.strategyName}</td>
                  <td className="px-3 py-2.5 text-right text-slate-200">
                    <div>{s.avgRackTripSec.mean.toFixed(1)}s</div>
                    <div className="text-[10px] text-slate-400">[{s.avgRackTripSec.min.toFixed(1)}–{s.avgRackTripSec.max.toFixed(1)}]</div>
                    <div>{badge(s.avgRackTripSec.beatsFifoCount, s.avgRackTripSec.tiesFifoCount, s.avgRackTripSec.worseThanFifoCount, n, isFifo)}</div>
                  </td>
                  <td className="px-3 py-2.5 text-right text-slate-200">
                    <div>{s.p95RackTripSec.mean.toFixed(1)}s</div>
                    <div className="text-[10px] text-slate-400">[{s.p95RackTripSec.min.toFixed(1)}–{s.p95RackTripSec.max.toFixed(1)}]</div>
                    <div>{badge(s.p95RackTripSec.beatsFifoCount, s.p95RackTripSec.tiesFifoCount, s.p95RackTripSec.worseThanFifoCount, n, isFifo)}</div>
                  </td>
                  <td className="px-3 py-2.5 text-right text-slate-200">
                    <div>{s.onTimePct.mean.toFixed(1)}%</div>
                    <div className="text-[10px] text-slate-400">[{s.onTimePct.min.toFixed(1)}–{s.onTimePct.max.toFixed(1)}]</div>
                    <div>{badge(s.onTimePct.beatsFifoCount, s.onTimePct.tiesFifoCount, s.onTimePct.worseThanFifoCount, n, isFifo)}</div>
                  </td>
                  <td className="px-3 py-2.5 text-right text-sky-300">
                    <div>{s.shippedPerHour.mean.toFixed(1)}</div>
                    <div className="text-[10px] text-slate-400">[{s.shippedPerHour.min.toFixed(0)}–{s.shippedPerHour.max.toFixed(0)}]</div>
                    <div>{badge(s.shippedPerHour.beatsFifoCount, s.shippedPerHour.tiesFifoCount, s.shippedPerHour.worseThanFifoCount, n, isFifo)}</div>
                  </td>
                  <td className="px-3 py-2.5 text-right text-slate-200">
                    <div>{Math.round(s.totalDistanceCells.mean).toLocaleString()}</div>
                    <div className="text-[10px] text-slate-400">[{Math.round(s.totalDistanceCells.min).toLocaleString()}–{Math.round(s.totalDistanceCells.max).toLocaleString()}]</div>
                    <div>{badge(s.totalDistanceCells.beatsFifoCount, s.totalDistanceCells.tiesFifoCount, s.totalDistanceCells.worseThanFifoCount, n, isFifo)}</div>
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
