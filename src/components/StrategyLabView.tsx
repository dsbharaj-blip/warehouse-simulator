import React, { useRef, useState } from 'react';
import { Download, Play, Save, ShieldCheck, Upload } from 'lucide-react';
import {
  BUILTIN_BUNDLES,
  BUILTIN_STRATEGY_META,
  STRATEGY_SLOT_META,
  cloneBundle,
  validateBundleJson,
} from '../sim/strategies';
import { SandboxEvalResult, runStrategyInSandbox } from '../sim/strategySandbox';
import {
  BuiltinStrategyId,
  ComparisonRunResult,
  StrategyBundle,
  StrategyExperimentReport,
  StrategySlot,
  StrategyWeights,
} from '../sim/types';
import { downloadJson } from '../utils/format';
import { MiniBarComparison } from './Charts';
import { ExperimentPanel, ExperimentRunOptions } from './ExperimentPanel';

const SLOTS: StrategySlot[] = [
  'orderRelease',
  'rackSelection',
  'robotAssignment',
  'stationAssignment',
  'stowLocation',
  'outboundSequencing',
];

const BUILTIN_IDS: BuiltinStrategyId[] = [
  'fifo',
  'highest_priority',
  'earliest_cutoff',
  'nearest_robot',
  'max_picks_per_visit',
  'workload_balance',
];

const WEIGHT_KEYS: { key: keyof StrategyWeights; label: string }[] = [
  { key: 'priority', label: 'Priority' },
  { key: 'timeToCutoff', label: 'Time to Cut-Off' },
  { key: 'distance', label: 'Distance' },
  { key: 'picksPerVisit', label: 'Picks / Visit' },
  { key: 'queueLength', label: 'Queue Length' },
];

export const StrategyLabView: React.FC<{
  activeStrategy: StrategyBundle;
  savedBundles: StrategyBundle[];
  comparisonResults: ComparisonRunResult[];
  comparisonRunning: boolean;
  comparisonProgressText: string;
  onApplyStrategy: (bundle: StrategyBundle) => void;
  onSaveBundle: (bundle: StrategyBundle) => void;
  onRunComparison: (bundles: StrategyBundle[]) => void;
  onRecordFallback: () => void;
  experimentReport?: StrategyExperimentReport | null;
  experimentRunning?: boolean;
  experimentDone?: number;
  experimentTotal?: number;
  experimentProgressText?: string;
  onRunExperiment10?: (opts: ExperimentRunOptions) => void;
  onCancelExperiment10?: () => void;
}> = ({
  activeStrategy,
  savedBundles,
  comparisonResults,
  comparisonRunning,
  comparisonProgressText,
  onApplyStrategy,
  onSaveBundle,
  onRunComparison,
  onRecordFallback,
  experimentReport = null,
  experimentRunning = false,
  experimentDone = 0,
  experimentTotal = 0,
  experimentProgressText = '',
  onRunExperiment10 = () => {},
  onCancelExperiment10 = () => {},
}) => {
  const [draft, setDraft] = useState<StrategyBundle>(() => cloneBundle(activeStrategy));
  const [selectedSlot, setSelectedSlot] = useState<StrategySlot>('orderRelease');
  const [sandboxStatus, setSandboxStatus] = useState<SandboxEvalResult | null>(null);
  const [importError, setImportError] = useState<string | null>(null);
  const [selectedCompareIds, setSelectedCompareIds] = useState<string[]>([
    'fifo_baseline',
    'cutoff_first',
    'throughput_max',
  ]);
  const fileRef = useRef<HTMLInputElement>(null);

  const slotCfg = draft.slots[selectedSlot];
  const slotMeta = STRATEGY_SLOT_META[selectedSlot];

  const updateSlot = (patch: Partial<typeof slotCfg>) => {
    setDraft((prev) => ({
      ...prev,
      slots: {
        ...prev.slots,
        [selectedSlot]: { ...prev.slots[selectedSlot], ...patch },
      },
    }));
  };

  const handleTestCode = async () => {
    const sampleCandidates = [
      { id: 'A', priorityScore: 1, timeToCutoffSec: 5400, ageSec: 120, distToStation: 85, distToRack: 40, picksPossible: 2, queueLen: 3, activeTotes: 4, distToPick: 75, fillPct: 60, hasSameSku: false, emptySections: 4, toteCount: 2, distToDock: 90, batteryPct: 82 },
      { id: 'B', priorityScore: 3, timeToCutoffSec: 600, ageSec: 45, distToStation: 30, distToRack: 12, picksPossible: 5, queueLen: 1, activeTotes: 1, distToPick: 22, fillPct: 35, hasSameSku: true, emptySections: 9, toteCount: 4, distToDock: 40, batteryPct: 91 },
      { id: 'C', priorityScore: 2, timeToCutoffSec: 2100, ageSec: 300, distToStation: 50, distToRack: 28, picksPossible: 3, queueLen: 2, activeTotes: 2, distToPick: 48, fillPct: 80, hasSameSku: false, emptySections: 2, toteCount: 1, distToDock: 55, batteryPct: 48 },
    ];
    const res = await runStrategyInSandbox(
      slotCfg.customCode,
      sampleCandidates,
      { simTimeSec: 420, skuVelocity: 'fast', kind: 'pick', carrier: 'SwiftAir' },
      120,
    );
    if (res.usedFallback) onRecordFallback();
    setSandboxStatus(res);
  };

  const handleImport = (e: React.ChangeEvent<HTMLInputElement>) => {
    setImportError(null);
    const file = e.target.files?.[0];
    if (!file) return;
    file.text().then((txt) => {
      try {
        const parsed = JSON.parse(txt);
        const res = validateBundleJson(parsed);
        if (!res.ok || !res.bundle) {
          setImportError(res.error ?? 'Invalid strategy JSON.');
          return;
        }
        setDraft(res.bundle);
        onSaveBundle(res.bundle);
      } catch (err) {
        setImportError(err instanceof Error ? err.message : 'Failed to parse JSON.');
      }
    });
    e.target.value = '';
  };

  const allBundles = [...BUILTIN_BUNDLES, ...savedBundles];

  const toggleCompare = (id: string) => {
    setSelectedCompareIds((prev) => {
      if (prev.includes(id)) return prev.length > 2 ? prev.filter((x) => x !== id) : prev;
      if (prev.length >= 4) return [...prev.slice(1), id];
      return [...prev, id];
    });
  };

  return (
    <div className="space-y-6">
      {/* Top bundle bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-[#223047] bg-[#101928] px-4 py-3">
        <div className="flex flex-wrap items-center gap-2">
          <input
            value={draft.name}
            onChange={(e) => setDraft({ ...draft, name: e.target.value })}
            className="w-52 rounded border border-[#223047] bg-[#0b1320] px-2.5 py-1.5 text-xs font-medium text-slate-100 focus:border-sky-500 focus:outline-none"
            placeholder="Strategy bundle name"
          />
          <select
            value=""
            onChange={(e) => {
              const b = allBundles.find((x) => x.id === e.target.value);
              if (b) setDraft(cloneBundle(b));
            }}
            className="rounded border border-[#223047] bg-[#0b1320] px-2.5 py-1.5 text-xs text-slate-200 focus:border-sky-500 focus:outline-none"
          >
            <option value="">Load preset / saved…</option>
            {allBundles.map((b) => (
              <option key={b.id} value={b.id}>
                {b.name}
              </option>
            ))}
          </select>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={() => onSaveBundle({ ...cloneBundle(draft), id: `custom_${Date.now()}` })}
            className="flex items-center gap-1.5 rounded border border-[#223047] bg-[#152236] px-3 py-1.5 text-xs text-slate-200 hover:bg-[#1e2f48]"
          >
            <Save className="h-3.5 w-3.5" /> Save
          </button>
          <button
            onClick={() => downloadJson(`${draft.name.toLowerCase().replace(/\s+/g, '-')}.json`, draft)}
            className="flex items-center gap-1.5 rounded border border-[#223047] bg-[#152236] px-3 py-1.5 text-xs text-slate-200 hover:bg-[#1e2f48]"
          >
            <Download className="h-3.5 w-3.5" /> Export JSON
          </button>
          <button
            onClick={() => fileRef.current?.click()}
            className="flex items-center gap-1.5 rounded border border-[#223047] bg-[#152236] px-3 py-1.5 text-xs text-slate-200 hover:bg-[#1e2f48]"
          >
            <Upload className="h-3.5 w-3.5" /> Import JSON
          </button>
          <input ref={fileRef} type="file" accept=".json,application/json" className="hidden" onChange={handleImport} />
          <button
            onClick={() => onApplyStrategy(cloneBundle(draft))}
            className="rounded bg-sky-500 px-3.5 py-1.5 text-xs font-semibold text-slate-950 hover:bg-sky-400"
          >
            Apply to Live Sim
          </button>
        </div>
      </div>

      {importError && (
        <div className="rounded border border-red-500/40 bg-red-500/10 px-3 py-2 text-xs text-red-300">
          Import error: {importError}
        </div>
      )}

      {/* Decision editor split */}
      <div className="grid grid-cols-1 gap-5 xl:grid-cols-12">
        <div className="space-y-1.5 rounded-md border border-[#223047] bg-[#101928] p-3 xl:col-span-3">
          <div className="px-2 pb-1 text-[11px] font-medium text-slate-400">
            Decision Points (6)
          </div>
          {SLOTS.map((s) => {
            const cfg = draft.slots[s];
            return (
              <button
                key={s}
                onClick={() => {
                  setSelectedSlot(s);
                  setSandboxStatus(null);
                }}
                className={`w-full rounded-md border px-3 py-2.5 text-left transition-colors ${
                  selectedSlot === s
                    ? 'border-sky-500/60 bg-sky-500/10'
                    : 'border-transparent hover:bg-[#162235]'
                }`}
              >
                <div className="text-xs font-medium text-slate-100">
                  {STRATEGY_SLOT_META[s].label}
                </div>
                <div className="mt-0.5 text-[11px] text-slate-400">
                  {cfg.mode === 'builtin'
                    ? BUILTIN_STRATEGY_META[cfg.builtinId].label
                    : cfg.mode === 'weighted'
                      ? 'Weighted factors'
                      : 'Custom JavaScript'}
                </div>
              </button>
            );
          })}
        </div>

        <div className="space-y-4 rounded-md border border-[#223047] bg-[#101928] p-5 xl:col-span-9">
          <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[#1d2b40] pb-3">
            <div>
              <h3 className="text-sm font-semibold text-slate-100">{slotMeta.label}</h3>
              <p className="mt-0.5 text-xs text-slate-400">{slotMeta.description}</p>
            </div>
            <div className="flex items-center gap-1 rounded-md border border-[#223047] bg-[#0b1320] p-0.5 text-xs">
              {(
                [
                  { id: 'builtin', label: 'Built-in' },
                  { id: 'weighted', label: 'Rule Builder' },
                  { id: 'custom_js', label: 'JS Editor' },
                ] as const
              ).map((m) => (
                <button
                  key={m.id}
                  onClick={() => updateSlot({ mode: m.id })}
                  className={`rounded px-3 py-1 transition-colors ${
                    slotCfg.mode === m.id
                      ? 'bg-[#1e324d] text-sky-300'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  {m.label}
                </button>
              ))}
            </div>
          </div>

          {slotCfg.mode === 'builtin' && (
            <div className="grid grid-cols-1 gap-2.5 md:grid-cols-2 lg:grid-cols-3">
              {BUILTIN_IDS.map((bid) => (
                <button
                  key={bid}
                  onClick={() => updateSlot({ builtinId: bid })}
                  className={`rounded-md border p-3 text-left transition-colors ${
                    slotCfg.builtinId === bid
                      ? 'border-sky-500/60 bg-sky-500/10'
                      : 'border-[#1d2b40] bg-[#0b1320] hover:border-[#304566]'
                  }`}
                >
                  <div className="text-xs font-semibold text-slate-100">
                    {BUILTIN_STRATEGY_META[bid].label}
                  </div>
                  <div className="mt-1 text-[11px] leading-relaxed text-slate-400">
                    {BUILTIN_STRATEGY_META[bid].description}
                  </div>
                </button>
              ))}
            </div>
          )}

          {slotCfg.mode === 'weighted' && (
            <div className="space-y-4">
              <p className="text-xs text-slate-400">
                Adjust factor weights to score every candidate decision dynamically.
              </p>
              <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                {WEIGHT_KEYS.map(({ key, label }) => (
                  <label key={key} className="space-y-1.5">
                    <div className="flex items-center justify-between text-xs">
                      <span className="text-slate-300">{label}</span>
                      <span className="font-mono tabular-nums text-sky-300">
                        {slotCfg.weights[key].toFixed(2)}
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={1}
                      step={0.05}
                      value={slotCfg.weights[key]}
                      onChange={(e) =>
                        updateSlot({
                          weights: {
                            ...slotCfg.weights,
                            [key]: Number(e.target.value),
                          },
                        })
                      }
                      className="w-full accent-sky-400"
                    />
                  </label>
                ))}
              </div>
            </div>
          )}

          {slotCfg.mode === 'custom_js' && (
            <div className="space-y-3">
              <div className="rounded border border-[#1d2b40] bg-[#0b1320] p-3 font-mono text-[11px] text-slate-400">
                <div><span className="text-slate-200">Inputs:</span> {slotMeta.inputDoc}</div>
                <div className="mt-1"><span className="text-slate-200">Output:</span> {slotMeta.outputDoc}</div>
              </div>

              <textarea
                value={slotCfg.customCode}
                onChange={(e) => updateSlot({ customCode: e.target.value })}
                rows={12}
                spellCheck={false}
                className="w-full rounded-md border border-[#223047] bg-[#090f18] p-3 font-mono text-xs leading-relaxed text-slate-100 focus:border-sky-500 focus:outline-none"
              />

              <div className="flex flex-wrap items-center justify-between gap-2">
                <button
                  onClick={() => updateSlot({ customCode: slotMeta.exampleCode })}
                  className="rounded border border-[#223047] bg-[#152236] px-3 py-1.5 text-xs text-slate-300 hover:bg-[#1e2f48]"
                >
                  Restore Example
                </button>
                <button
                  onClick={handleTestCode}
                  className="flex items-center gap-1.5 rounded bg-emerald-500 px-3.5 py-1.5 text-xs font-semibold text-slate-950 hover:bg-emerald-400"
                >
                  <ShieldCheck className="h-3.5 w-3.5" /> Validate in Isolated Sandbox
                </button>
              </div>

              {sandboxStatus && (
                <div
                  className={`rounded border px-3 py-2 text-xs ${
                    sandboxStatus.ok
                      ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-300'
                      : 'border-amber-500/40 bg-amber-500/10 text-amber-200'
                  }`}
                >
                  {sandboxStatus.ok
                    ? `Passed in ${sandboxStatus.durationMs.toFixed(1)}ms · Returned candidate index ${sandboxStatus.selectedIndex}.`
                    : `Fell back to default (${sandboxStatus.durationMs.toFixed(1)}ms): ${sandboxStatus.error}`}
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Headless Strategy Comparison Mode */}
      <div className="space-y-4 rounded-md border border-[#223047] bg-[#101928] p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-semibold text-slate-100">
              Headless Strategy Comparison (Same Seed &amp; Identical Demand)
            </h3>
            <p className="mt-0.5 text-xs text-slate-400">
              Select 2 to 4 strategies to simulate in a separate worker without rendering overhead.
            </p>
          </div>
          <button
            disabled={comparisonRunning}
            onClick={() => {
              const selected = allBundles.filter((b) => selectedCompareIds.includes(b.id));
              onRunComparison(selected);
            }}
            className="flex items-center gap-1.5 rounded bg-sky-500 px-4 py-1.5 text-xs font-semibold text-slate-950 transition-colors hover:bg-sky-400 disabled:opacity-50"
          >
            <Play className="h-3.5 w-3.5" />
            {comparisonRunning ? comparisonProgressText || 'Running…' : 'Run Comparison'}
          </button>
        </div>

        <div className="flex flex-wrap gap-2">
          {allBundles.map((b) => {
            const checked = selectedCompareIds.includes(b.id);
            return (
              <button
                key={b.id}
                onClick={() => toggleCompare(b.id)}
                className={`rounded border px-3 py-1.5 text-xs transition-colors ${
                  checked
                    ? 'border-sky-500/60 bg-sky-500/15 text-sky-200'
                    : 'border-[#223047] bg-[#0b1320] text-slate-400 hover:text-slate-200'
                }`}
              >
                {b.name}
              </button>
            );
          })}
        </div>

        {comparisonResults.length > 0 && (
          <div className="grid grid-cols-1 gap-5 pt-2 lg:grid-cols-12">
            <div className="overflow-x-auto lg:col-span-8">
              <table className="w-full border-collapse text-left text-xs">
                <thead className="border-b border-[#223047] text-[11px] text-slate-400">
                  <tr>
                    <th className="py-2 pr-3">Strategy</th>
                    <th className="px-2 py-2 text-right">Shipped</th>
                    <th className="px-2 py-2 text-right">Late</th>
                    <th className="px-2 py-2 text-right">On-Time %</th>
                    <th className="px-2 py-2 text-right">Ship u/hr</th>
                    <th className="px-2 py-2 text-right">Picks/Visit</th>
                    <th className="px-2 py-2 text-right">Avg Trip</th>
                    <th className="px-2 py-2 text-right">Deadlocks</th>
                    <th className="px-2 py-2 text-right">Balanced</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#1b273a]">
                  {comparisonResults.map((r) => (
                    <tr key={r.strategyId}>
                      <td className="py-2 pr-3 font-medium text-slate-100">{r.strategyName}</td>
                      <td className="px-2 py-2 text-right font-mono tabular-nums text-slate-200">{r.ordersShipped}</td>
                      <td className="px-2 py-2 text-right font-mono tabular-nums text-slate-300">{r.ordersLate}</td>
                      <td className="px-2 py-2 text-right font-mono tabular-nums text-emerald-400">
                        {r.onTimePct !== null ? `${r.onTimePct.toFixed(1)}%` : <span className="font-sans text-[10px] text-amber-300">Not measurable</span>}
                      </td>
                      <td className="px-2 py-2 text-right font-mono tabular-nums text-sky-300">{r.shippedPerHour.toFixed(1)}</td>
                      <td className="px-2 py-2 text-right font-mono tabular-nums text-slate-200">{r.picksPerRackVisit.toFixed(2)}</td>
                      <td className="px-2 py-2 text-right font-mono tabular-nums text-slate-300">{r.avgRackTripSec.toFixed(1)}s</td>
                      <td className="px-2 py-2 text-right font-mono tabular-nums text-slate-300">{r.deadlocks}</td>
                      <td className="px-2 py-2 text-right font-mono text-slate-200">{r.inventoryBalanced ? 'Yes' : 'No'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="lg:col-span-4">
              <div className="mb-2 text-[11px] font-medium text-slate-400">Shipped Units / Hour</div>
              <MiniBarComparison
                items={comparisonResults.map((r, i) => ({
                  label: r.strategyName,
                  value: r.shippedPerHour,
                  color: ['#38bdf8', '#22c55e', '#f59e0b', '#a78bfa'][i % 4],
                  display: `${r.shippedPerHour.toFixed(0)} u/hr`,
                }))}
              />
            </div>
          </div>
        )}
      </div>

      {/* 10-Seed Controlled Strategy Experiment */}
      <ExperimentPanel
        report={experimentReport}
        running={experimentRunning}
        progressDone={experimentDone}
        progressTotal={experimentTotal}
        progressText={experimentProgressText}
        onRun={onRunExperiment10}
        onCancel={onCancelExperiment10}
      />
    </div>
  );
};
