import React, { useState } from 'react';
import { ArrowDownRight, ArrowUpRight, Minus, Play, Square } from 'lucide-react';
import experimentsData from '../data/experiments.json';
import { CutoffProfile, ScenarioId, StrategyExperimentReport } from '../sim/types';

export interface ExperimentRunOptions {
  id: 'headline_15m' | 'short_5m' | 'tight_15m';
  label: string;
  scenarioId: ScenarioId;
  cutoffProfile: CutoffProfile;
  ticksPerRun: number;
  warmupTicks: number;
}

export const EXPERIMENT_PRESETS: ExperimentRunOptions[] = [
  {
    id: 'headline_15m',
    label: 'Holiday Peak · 15 min (2 min warm-up excluded)',
    scenarioId: 'holiday_peak',
    cutoffProfile: 'standard',
    ticksPerRun: 3600,
    warmupTicks: 480,
  },
  {
    id: 'short_5m',
    label: 'Holiday Peak · 5 min (no warm-up)',
    scenarioId: 'holiday_peak',
    cutoffProfile: 'standard',
    ticksPerRun: 1200,
    warmupTicks: 0,
  },
  {
    id: 'tight_15m',
    label: 'Tight Cut-Off Stress (Synthetic) · 15 min (2 min warm-up excluded)',
    scenarioId: 'tight_cutoff',
    cutoffProfile: 'tight',
    ticksPerRun: 3600,
    warmupTicks: 480,
  },
];

interface SavedExperiments {
  headline: StrategyExperimentReport;
  short5m: StrategyExperimentReport;
  tightCutoff15m: StrategyExperimentReport;
}

const savedExperiments = experimentsData as unknown as SavedExperiments;

export const ExperimentPanel: React.FC<{
  report: StrategyExperimentReport | null;
  running: boolean;
  progressDone: number;
  progressTotal: number;
  progressText: string;
  onRun: (opts: ExperimentRunOptions) => void;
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
  const [selectedPresetId, setSelectedPresetId] = useState<ExperimentRunOptions['id']>('headline_15m');
  const selectedPreset =
    EXPERIMENT_PRESETS.find((p) => p.id === selectedPresetId) ?? EXPERIMENT_PRESETS[0];

  const savedForPreset =
    selectedPresetId === 'short_5m'
      ? savedExperiments.short5m
      : selectedPresetId === 'tight_15m'
        ? savedExperiments.tightCutoff15m
        : savedExperiments.headline;

  const active = report ?? savedForPreset;
  const isBaseline = !report;
  const pct = progressTotal > 0 ? Math.round((progressDone / progressTotal) * 100) : 0;

  const badge = (beats: number, ties: number, worse: number, total: number, isFifo: boolean) => {
    if (isFifo) return <span className="text-[10px] text-slate-500">baseline</span>;
    if (beats > worse) {
      return (
        <span className="inline-flex items-center gap-0.5 text-[10px] text-emerald-400">
          <ArrowUpRight className="h-3 w-3" /> w {beats}/t {ties}/l {worse}
        </span>
      );
    }
    if (worse > beats) {
      return (
        <span className="inline-flex items-center gap-0.5 text-[10px] text-red-400">
          <ArrowDownRight className="h-3 w-3" /> w {beats}/t {ties}/l {worse}
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-0.5 text-[10px] text-slate-400">
        <Minus className="h-3 w-3" /> w {beats}/t {ties}/l {worse}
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
            Runs identical demand across 10 paired seeds and reports mean, min–max range, and win/tie/loss counts—including ties, regressions, and residual deadlocks.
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
              onClick={() => onRun(selectedPreset)}
              className="flex items-center gap-1.5 rounded bg-sky-500 px-4 py-1.5 text-xs font-semibold text-slate-950 hover:bg-sky-400"
            >
              <Play className="h-3.5 w-3.5" /> Run Selected Preset
            </button>
          )}
        </div>
      </div>

      {/* Preset selector */}
      <div className="flex flex-wrap gap-2">
        {EXPERIMENT_PRESETS.map((p) => {
          const activeBtn = selectedPresetId === p.id;
          return (
            <button
              key={p.id}
              disabled={running}
              onClick={() => setSelectedPresetId(p.id)}
              className={`rounded border px-3 py-1.5 text-xs transition-colors ${
                activeBtn
                  ? 'border-sky-500/70 bg-sky-500/15 text-sky-200'
                  : 'border-[#223047] bg-[#0b1320] text-slate-400 hover:text-slate-200'
              } disabled:opacity-50`}
            >
              {p.label}
              {p.id === 'headline_15m' && (
                <span className="ml-1.5 rounded bg-sky-500/20 px-1 py-0.5 text-[10px] text-sky-300">
                  Headline
                </span>
              )}
            </button>
          );
        })}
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
        {isBaseline ? 'Saved verified engine run' : 'Latest live worker run'} · {active.runId} · {active.seeds.length} seeds · {active.simDurationSec.toFixed(0)}s total / {active.warmupSec ?? 0}s warm-up / {active.measuredDurationSec ?? active.simDurationSec}s measured · {active.robotCount} robots
      </div>

      <div className="overflow-x-auto rounded border border-[#1d2b40]">
        <table className="w-full border-collapse text-left text-xs">
          <thead className="border-b border-[#223047] bg-[#131e30] text-[11px] text-slate-400">
            <tr>
              <th className="px-2.5 py-2.5">Strategy</th>
              <th className="px-2.5 py-2.5 text-right">Avg Trip</th>
              <th className="px-2.5 py-2.5 text-right">P95 Trip</th>
              <th className="px-2.5 py-2.5 text-right">Shipped u/hr</th>
              <th className="px-2.5 py-2.5 text-right">Picked u/hr</th>
              <th className="px-2.5 py-2.5 text-right">Distance</th>
              <th className="px-2.5 py-2.5 text-right">On-Time %</th>
              <th className="px-2.5 py-2.5 text-right">Deadlocks</th>
              <th className="px-2.5 py-2.5 text-right">Brief Waits</th>
              <th className="px-2.5 py-2.5 text-right">Col.</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#1b273a] font-mono tabular-nums">
            {active.summaries.map((s) => {
              const isFifo = s.strategyName === 'FIFO';
              const n = s.runs.length;
              const measurable = Boolean(active.onTimeMeasurable ?? s.onTimeMeasurable);
              return (
                <tr key={s.strategyId} className="hover:bg-[#152135]">
                  <td className="px-2.5 py-2.5 font-sans font-medium text-slate-100 whitespace-nowrap">{s.strategyName}</td>
                  <td className="px-2.5 py-2.5 text-right text-slate-200 whitespace-nowrap">
                    <div>{s.avgRackTripSec.mean.toFixed(1)}s</div>
                    <div className="text-[10px] text-slate-400">[{s.avgRackTripSec.min.toFixed(1)}–{s.avgRackTripSec.max.toFixed(1)}]</div>
                    <div>{badge(s.avgRackTripSec.beatsFifoCount, s.avgRackTripSec.tiesFifoCount, s.avgRackTripSec.worseThanFifoCount, n, isFifo)}</div>
                  </td>
                  <td className="px-2.5 py-2.5 text-right text-slate-200 whitespace-nowrap">
                    <div>{s.p95RackTripSec.mean.toFixed(1)}s</div>
                    <div className="text-[10px] text-slate-400">[{s.p95RackTripSec.min.toFixed(1)}–{s.p95RackTripSec.max.toFixed(1)}]</div>
                    <div>{badge(s.p95RackTripSec.beatsFifoCount, s.p95RackTripSec.tiesFifoCount, s.p95RackTripSec.worseThanFifoCount, n, isFifo)}</div>
                  </td>
                  <td className="px-2.5 py-2.5 text-right text-emerald-300 whitespace-nowrap">
                    <div>{s.shippedPerHour.mean.toFixed(1)}</div>
                    <div className="text-[10px] text-slate-400">[{s.shippedPerHour.min.toFixed(0)}–{s.shippedPerHour.max.toFixed(0)}]</div>
                    <div>{badge(s.shippedPerHour.beatsFifoCount, s.shippedPerHour.tiesFifoCount, s.shippedPerHour.worseThanFifoCount, n, isFifo)}</div>
                  </td>
                  <td className="px-2.5 py-2.5 text-right text-sky-300 whitespace-nowrap">
                    {s.pickedPerHour ? (
                      <>
                        <div>{s.pickedPerHour.mean.toFixed(1)}</div>
                        <div className="text-[10px] text-slate-400">[{s.pickedPerHour.min.toFixed(0)}–{s.pickedPerHour.max.toFixed(0)}]</div>
                        <div>{badge(s.pickedPerHour.beatsFifoCount, s.pickedPerHour.tiesFifoCount, s.pickedPerHour.worseThanFifoCount, n, isFifo)}</div>
                      </>
                    ) : (
                      '—'
                    )}
                  </td>
                  <td className="px-2.5 py-2.5 text-right text-slate-200 whitespace-nowrap">
                    <div>{Math.round(s.totalDistanceCells.mean).toLocaleString()}</div>
                    <div className="text-[10px] text-slate-400">[{Math.round(s.totalDistanceCells.min).toLocaleString()}–{Math.round(s.totalDistanceCells.max).toLocaleString()}]</div>
                    <div>{badge(s.totalDistanceCells.beatsFifoCount, s.totalDistanceCells.tiesFifoCount, s.totalDistanceCells.worseThanFifoCount, n, isFifo)}</div>
                  </td>
                  <td className="px-2.5 py-2.5 text-right text-slate-200 whitespace-nowrap">
                    {measurable ? (
                      <>
                        <div>{s.onTimePct.mean.toFixed(1)}%</div>
                        <div className="text-[10px] text-slate-400">[{s.onTimePct.min.toFixed(1)}–{s.onTimePct.max.toFixed(1)}]</div>
                        <div>{badge(s.onTimePct.beatsFifoCount, s.onTimePct.tiesFifoCount, s.onTimePct.worseThanFifoCount, n, isFifo)}</div>
                      </>
                    ) : (
                      <div className="font-sans text-[10px] text-amber-300/90 max-w-[100px] ml-auto leading-tight">
                        Not measurable in this window
                      </div>
                    )}
                  </td>
                  <td className="px-2.5 py-2.5 text-right text-slate-200 whitespace-nowrap">
                    {s.deadlocks ? (
                      <>
                        <div>{s.deadlocks.mean.toFixed(1)}</div>
                        <div className="text-[10px] text-slate-400">[{Math.round(s.deadlocks.min)}–{Math.round(s.deadlocks.max)}]</div>
                        <div>{badge(s.deadlocks.beatsFifoCount, s.deadlocks.tiesFifoCount, s.deadlocks.worseThanFifoCount, n, isFifo)}</div>
                      </>
                    ) : (
                      '—'
                    )}
                  </td>
                  <td className="px-2.5 py-2.5 text-right text-slate-300 whitespace-nowrap">
                    {s.briefWaits ? (
                      <>
                        <div>{s.briefWaits.mean.toFixed(1)}</div>
                        <div className="text-[10px] text-slate-400">[{Math.round(s.briefWaits.min)}–{Math.round(s.briefWaits.max)}]</div>
                      </>
                    ) : (
                      '—'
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
