import React, { useState } from 'react';
import { RotateCcw, Zap } from 'lucide-react';
import { DEFAULT_CONFIG, SCENARIO_PRESETS, ScenarioId, SimConfig } from '../sim/types';

export const SettingsView: React.FC<{
  config: SimConfig;
  onApplyConfig: (next: SimConfig) => void;
  onInject: (action: string) => void;
}> = ({ config, onApplyConfig, onInject }) => {
  const [draft, setDraft] = useState<SimConfig>(config);

  const setNum = (key: keyof SimConfig, val: string, min: number, max: number) => {
    const n = Number(val);
    if (!Number.isFinite(n)) return;
    setDraft((prev) => ({ ...prev, [key]: Math.max(min, Math.min(max, n)) }));
  };

  const applyScenario = (id: ScenarioId) => {
    const next: SimConfig = {
      ...draft,
      ...SCENARIO_PRESETS[id].patch,
      scenarioId: id,
    };
    setDraft(next);
    onApplyConfig(next);
  };

  return (
    <div className="space-y-6">
      {/* Scenario Presets */}
      <div className="space-y-3 rounded-md border border-[#223047] bg-[#101928] p-4">
        <div>
          <h3 className="text-sm font-semibold text-slate-100">Scenario Presets</h3>
          <p className="text-xs text-slate-400">
            Applying a preset resets the simulation with those parameters immediately.
          </p>
        </div>
        <div className="grid grid-cols-1 gap-2.5 md:grid-cols-2 lg:grid-cols-3">
          {(Object.keys(SCENARIO_PRESETS) as ScenarioId[]).map((id) => {
            const p = SCENARIO_PRESETS[id];
            const active = config.scenarioId === id;
            return (
              <button
                key={id}
                onClick={() => applyScenario(id)}
                className={`rounded-md border p-3 text-left transition-colors ${
                  active
                    ? 'border-sky-500/60 bg-sky-500/10'
                    : 'border-[#1d2b40] bg-[#0b1320] hover:border-[#324869]'
                }`}
              >
                <div className="text-xs font-semibold text-slate-100">{p.name}</div>
                <div className="mt-1 text-[11px] leading-relaxed text-slate-400">
                  {p.description}
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* Live Fault / Event Injection */}
      <div className="space-y-3 rounded-md border border-[#223047] bg-[#101928] p-4">
        <div>
          <h3 className="flex items-center gap-1.5 text-sm font-semibold text-slate-100">
            <Zap className="h-4 w-4 text-amber-400" /> Live Event Injection
          </h3>
          <p className="text-xs text-slate-400">
            Inject disruptions mid-run to watch rerouting, queueing, and SLA impact in real time.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            onClick={() => onInject('urgent_orders')}
            className="rounded border border-rose-500/40 bg-rose-500/10 px-3 py-1.5 text-xs font-medium text-rose-300 hover:bg-rose-500/20"
          >
            +8 Urgent Same-Day Orders
          </button>
          <button
            onClick={() => onInject('block_aisle')}
            className="rounded border border-amber-500/40 bg-amber-500/10 px-3 py-1.5 text-xs font-medium text-amber-300 hover:bg-amber-500/20"
          >
            Block Random Aisle
          </button>
          <button
            onClick={() => onInject('break_robot')}
            className="rounded border border-orange-500/40 bg-orange-500/10 px-3 py-1.5 text-xs font-medium text-orange-300 hover:bg-orange-500/20"
          >
            Break Random Robot
          </button>
          <button
            onClick={() => onInject('close_station')}
            className="rounded border border-red-500/40 bg-red-500/10 px-3 py-1.5 text-xs font-medium text-red-300 hover:bg-red-500/20"
          >
            Close Pick Station
          </button>
          <button
            onClick={() => onInject('late_truck')}
            className="rounded border border-amber-500/40 bg-amber-500/10 px-3 py-1.5 text-xs font-medium text-amber-300 hover:bg-amber-500/20"
          >
            Delay Outbound Truck (+5m)
          </button>
          <button
            onClick={() => onInject('clear_aisles')}
            className="rounded border border-[#223047] bg-[#152236] px-3 py-1.5 text-xs text-slate-200 hover:bg-[#1f314d]"
          >
            Clear Blocked Aisles
          </button>
          <button
            onClick={() => onInject('reopen_stations')}
            className="rounded border border-[#223047] bg-[#152236] px-3 py-1.5 text-xs text-slate-200 hover:bg-[#1f314d]"
          >
            Reopen Stations
          </button>
        </div>
      </div>

      {/* Simulation Parameters Form */}
      <div className="space-y-4 rounded-md border border-[#223047] bg-[#101928] p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-semibold text-slate-100">Warehouse &amp; Engine Parameters</h3>
            <p className="text-xs text-slate-400">
              All values are editable. Click Apply &amp; Reset to rebuild the warehouse deterministically.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={() => setDraft(DEFAULT_CONFIG)}
              className="flex items-center gap-1.5 rounded border border-[#223047] bg-[#152236] px-3 py-1.5 text-xs text-slate-200 hover:bg-[#1f314d]"
            >
              <RotateCcw className="h-3.5 w-3.5" /> Restore Defaults
            </button>
            <button
              onClick={() => onApplyConfig(draft)}
              className="rounded bg-sky-500 px-4 py-1.5 text-xs font-semibold text-slate-950 hover:bg-sky-400"
            >
              Apply &amp; Reset
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {[
            { key: 'seed', label: 'Random Seed', min: 1, max: 2147483647, step: 1 },
            { key: 'robotCount', label: 'Robots (50–2,000)', min: 50, max: 2000, step: 50 },
            { key: 'rackCount', label: 'Racks (100–3,500)', min: 100, max: 3500, step: 50 },
            { key: 'sectionCapacity', label: 'Units / Rack Section', min: 4, max: 100, step: 1 },
            { key: 'inboundStations', label: 'Inbound Stations (2–20)', min: 2, max: 20, step: 1 },
            { key: 'pickStations', label: 'Pick Stations (4–30)', min: 4, max: 30, step: 1 },
            { key: 'outboundDocks', label: 'Outbound Docks (2–12)', min: 2, max: 12, step: 1 },
            { key: 'skuCount', label: 'SKUs (50–2,000)', min: 50, max: 2000, step: 25 },
            { key: 'maxQueueLength', label: 'Max Station Queue', min: 1, max: 6, step: 1 },
            { key: 'workerStowSec', label: 'Worker Stow Time (s)', min: 0.5, max: 30, step: 0.5 },
            { key: 'workerPickSec', label: 'Worker Pick Time (s)', min: 0.5, max: 30, step: 0.5 },
            { key: 'workerToteSec', label: 'Worker Tote Time (s)', min: 0.5, max: 30, step: 0.5 },
            { key: 'workerVariance', label: 'Worker Time Variation (0–0.8)', min: 0, max: 0.8, step: 0.05 },
            { key: 'orderArrivalRatePerMin', label: 'Orders / Minute', min: 1, max: 120, step: 1 },
            { key: 'inboundArrivalIntervalSec', label: 'Inbound Interval (s)', min: 5, max: 300, step: 5 },
            { key: 'truckDispatchIntervalSec', label: 'Truck Interval (s)', min: 30, max: 900, step: 15 },
            { key: 'batteryLowThreshold', label: 'Low Battery Charge %', min: 5, max: 60, step: 1 },
            { key: 'stuckThresholdSec', label: 'Stuck Alert Limit (s)', min: 5, max: 120, step: 5 },
          ].map((f) => (
            <label key={f.key} className="space-y-1">
              <span className="text-[11px] text-slate-400">{f.label}</span>
              <input
                type="number"
                min={f.min}
                max={f.max}
                step={f.step}
                value={draft[f.key as keyof SimConfig] as number}
                onChange={(e) => setNum(f.key as keyof SimConfig, e.target.value, f.min, f.max)}
                className="w-full rounded border border-[#223047] bg-[#0b1320] px-2.5 py-1.5 font-mono text-xs tabular-nums text-slate-100 focus:border-sky-500 focus:outline-none"
              />
            </label>
          ))}
        </div>
      </div>
    </div>
  );
};
