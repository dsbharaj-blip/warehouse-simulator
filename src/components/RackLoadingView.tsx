import React, { useState } from 'react';
import { PackagePlus, RefreshCw, Wand2 } from 'lucide-react';
import { RackLoadItem, StowRuleId } from '../sim/types';

const STOW_RULES: { id: StowRuleId; label: string; desc: string }[] = [
  { id: 'priority', label: 'By Priority', desc: 'Places fast/high-priority SKUs in forward zones.' },
  { id: 'fast_near_stations', label: 'Fast Movers Near Stations', desc: 'Minimizes pick travel for top-velocity SKUs.' },
  { id: 'group_same_sku', label: 'Group Same SKU', desc: 'Consolidates matching SKUs onto existing racks.' },
  { id: 'spread_sku', label: 'Spread SKU Across Racks', desc: 'Reduces contention by distributing SKU copies.' },
  { id: 'group_destination', label: 'Group by Destination Station', desc: 'Aligns SKUs with preferred pick station bank.' },
  { id: 'emptiest_first', label: 'Emptiest Rack First', desc: 'Balances total unit fill evenly across the field.' },
];

export const RackLoadingView: React.FC<{
  dockItems: RackLoadItem[];
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  activeRack: any | null;
  activeStowRule: StowRuleId;
  lastFeedback: { ok: boolean; reason?: string } | null;
  onSelectRackId: (rackId: string) => void;
  onManualPlace: (skuId: number, qty: number, rackId: string, sectionIdx: number) => void;
  onSetStowRule: (rule: StowRuleId) => void;
  onAutoLoadBatch: (rule: StowRuleId, count: number) => void;
  onRefresh: () => void;
}> = ({
  dockItems,
  activeRack,
  activeStowRule,
  lastFeedback,
  onSelectRackId,
  onManualPlace,
  onSetStowRule,
  onAutoLoadBatch,
  onRefresh,
}) => {
  const [rackInput, setRackInput] = useState(activeRack?.id ?? 'R-0001');
  const [dragSkuId, setDragSkuId] = useState<number | null>(null);
  const [placeQty, setPlaceQty] = useState(6);
  const [hoverSec, setHoverSec] = useState<number | null>(null);

  const loadRack = (id: string) => {
    const formatted = id.trim().toUpperCase();
    setRackInput(formatted);
    onSelectRackId(formatted);
  };

  const handleDrop = (sectionIdx: number) => {
    setHoverSec(null);
    if (dragSkuId === null || !activeRack) return;
    onManualPlace(dragSkuId, placeQty, activeRack.id, sectionIdx);
    setDragSkuId(null);
  };

  return (
    <div className="grid grid-cols-1 gap-5 xl:grid-cols-12">
      {/* Left: Dock Queue (Draggable SKU items) */}
      <div className="space-y-3 rounded-md border border-[#223047] bg-[#101928] p-4 xl:col-span-4">
        <div className="flex items-center justify-between">
          <div>
            <h3 className="text-sm font-semibold text-slate-100">Inbound Items to Stow</h3>
            <p className="text-[11px] text-slate-400">Drag any SKU into a 4 × 4 rack section.</p>
          </div>
          <button
            onClick={onRefresh}
            className="rounded border border-[#223047] p-1.5 text-slate-300 hover:bg-[#1a273c]"
            title="Refresh queue"
          >
            <RefreshCw className="h-3.5 w-3.5" />
          </button>
        </div>

        <label className="flex items-center justify-between rounded border border-[#1d2b40] bg-[#0b1320] px-3 py-2 text-xs">
          <span className="text-slate-400">Units per drop</span>
          <input
            type="number"
            min={1}
            max={60}
            value={placeQty}
            onChange={(e) => setPlaceQty(Math.max(1, Number(e.target.value) || 1))}
            className="w-16 rounded border border-[#223047] bg-[#101928] px-2 py-0.5 text-right font-mono tabular-nums text-slate-100 focus:border-sky-500 focus:outline-none"
          />
        </label>

        <div className="max-h-[470px] space-y-1.5 overflow-y-auto pr-1">
          {dockItems.map((item) => (
            <div
              key={item.skuId}
              draggable
              onDragStart={() => setDragSkuId(item.skuId)}
              onClick={() => setDragSkuId(item.skuId)}
              className={`cursor-grab rounded border px-3 py-2 text-xs transition-colors active:cursor-grabbing ${
                dragSkuId === item.skuId
                  ? 'border-sky-500 bg-sky-500/10'
                  : 'border-[#1d2b40] bg-[#0c1421] hover:border-[#304566]'
              }`}
            >
              <div className="flex items-center justify-between">
                <span className="font-mono font-medium text-slate-100">{item.code}</span>
                <span className="font-mono text-[11px] tabular-nums text-sky-300">
                  {item.qtyAvailable} avail
                </span>
              </div>
              <div className="mt-0.5 flex items-center justify-between text-[11px] text-slate-400">
                <span className="truncate">{item.name}</span>
                <span className="ml-2 capitalize">{item.velocity}</span>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Center: Target Rack 4x4 Interactive Grid */}
      <div className="space-y-4 rounded-md border border-[#223047] bg-[#101928] p-4 xl:col-span-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-semibold text-slate-100">Manual Rack Grid (4 × 4)</h3>
            <p className="text-[11px] text-slate-400">
              Drop an item or click a section after selecting a SKU to place.
            </p>
          </div>
          <div className="flex items-center gap-1.5">
            <input
              value={rackInput}
              onChange={(e) => setRackInput(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && loadRack(rackInput)}
              className="w-24 rounded border border-[#223047] bg-[#0b1320] px-2 py-1 font-mono text-xs text-slate-100 focus:border-sky-500 focus:outline-none"
              placeholder="R-0001"
            />
            <button
              onClick={() => loadRack(rackInput)}
              className="rounded border border-[#223047] bg-[#18253a] px-2.5 py-1 text-xs text-slate-200 hover:bg-[#22334f]"
            >
              Load
            </button>
          </div>
        </div>

        {/* Quick test rack buttons including a tote rack to demonstrate rejection */}
        <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
          <span className="text-slate-500">Quick select:</span>
          {['R-0001', 'R-0002', 'R-0010', 'R-1400'].map((rid) => (
            <button
              key={rid}
              onClick={() => loadRack(rid)}
              className="rounded border border-[#223047] bg-[#0b1320] px-2 py-0.5 font-mono text-slate-300 hover:bg-[#19283f]"
            >
              {rid}
            </button>
          ))}
        </div>

        {lastFeedback && (
          <div
            className={`rounded-md border px-3 py-2 text-xs ${
              lastFeedback.ok
                ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-300'
                : 'border-red-500/40 bg-red-500/10 text-red-300'
            }`}
          >
            {lastFeedback.ok
              ? 'Placement accepted and added to rack inventory.'
              : `Rejected: ${lastFeedback.reason}`}
          </div>
        )}

        {activeRack ? (
          <>
            <div className="flex items-center justify-between text-xs text-slate-300">
              <span>
                <span className="font-mono font-semibold text-slate-100">{activeRack.id}</span>
                {' · '}
                <span className="capitalize">{activeRack.kind} rack</span>
              </span>
              <span className="font-mono tabular-nums text-slate-400">
                {activeRack.totalUnits}/{activeRack.kind === 'tote' ? 16 : activeRack.totalCapacity} units
              </span>
            </div>

            <div className="grid grid-cols-4 gap-2">
              {/* eslint-disable-next-line @typescript-eslint/no-explicit-any */}
              {activeRack.sections.map((sec: any) => {
                const fillPct =
                  sec.kind === 'tote'
                    ? 100
                    : Math.min(100, Math.round((sec.qty / Math.max(1, sec.capacity)) * 100));
                const isHover = hoverSec === sec.index;
                return (
                  <button
                    key={sec.index}
                    type="button"
                    onDragOver={(e) => {
                      e.preventDefault();
                      setHoverSec(sec.index);
                    }}
                    onDragLeave={() => setHoverSec(null)}
                    onDrop={(e) => {
                      e.preventDefault();
                      handleDrop(sec.index);
                    }}
                    onClick={() => {
                      if (dragSkuId !== null) {
                        onManualPlace(dragSkuId, placeQty, activeRack.id, sec.index);
                      }
                    }}
                    className={`flex h-24 flex-col justify-between rounded-md border p-2 text-left transition-colors ${
                      isHover
                        ? 'border-sky-400 bg-sky-500/15'
                        : 'border-[#223047] bg-[#0b1320] hover:border-[#344b6d]'
                    }`}
                  >
                    <div className="flex w-full items-center justify-between text-[10px] text-slate-500">
                      <span>[{sec.row + 1},{sec.col + 1}]</span>
                      <span className="font-mono tabular-nums">
                        {sec.kind === 'empty'
                          ? `0/${sec.capacity}`
                          : sec.kind === 'tote'
                            ? 'TOTE'
                            : `${sec.qty}/${sec.capacity}`}
                      </span>
                    </div>
                    <div className="truncate font-mono text-[11px] font-medium text-slate-100">
                      {sec.kind === 'sku'
                        ? sec.skuCode
                        : sec.kind === 'tote'
                          ? sec.toteId
                          : 'Empty'}
                    </div>
                    <div className="h-1.5 w-full overflow-hidden rounded-xs bg-[#182334]">
                      <div
                        className="h-full"
                        style={{
                          width: `${fillPct}%`,
                          backgroundColor:
                            sec.kind === 'tote'
                              ? '#06b6d4'
                              : fillPct >= 100
                                ? '#22c55e'
                                : '#38bdf8',
                        }}
                      />
                    </div>
                  </button>
                );
              })}
            </div>
          </>
        ) : (
          <div className="py-12 text-center text-xs text-slate-400">
            Select a rack ID above to view its 4 × 4 section layout.
          </div>
        )}
      </div>

      {/* Right: Auto Stow Rules */}
      <div className="space-y-4 rounded-md border border-[#223047] bg-[#101928] p-4 xl:col-span-3">
        <div>
          <h3 className="flex items-center gap-1.5 text-sm font-semibold text-slate-100">
            <Wand2 className="h-4 w-4 text-sky-400" /> Auto Stow Rules
          </h3>
          <p className="mt-0.5 text-[11px] text-slate-400">
            Controls both live simulation stowage and manual batch loading.
          </p>
        </div>

        <div className="space-y-1.5">
          {STOW_RULES.map((rule) => (
            <button
              key={rule.id}
              onClick={() => onSetStowRule(rule.id)}
              className={`w-full rounded-md border px-3 py-2 text-left transition-colors ${
                activeStowRule === rule.id
                  ? 'border-sky-500/60 bg-sky-500/10'
                  : 'border-[#1d2b40] bg-[#0b1320] hover:border-[#304566]'
              }`}
            >
              <div className="text-xs font-medium text-slate-100">{rule.label}</div>
              <div className="mt-0.5 text-[11px] text-slate-400">{rule.desc}</div>
            </button>
          ))}
        </div>

        <button
          onClick={() => onAutoLoadBatch(activeStowRule, 20)}
          className="flex w-full items-center justify-center gap-1.5 rounded-md bg-sky-500 px-3 py-2 text-xs font-semibold text-slate-950 transition-colors hover:bg-sky-400"
        >
          <PackagePlus className="h-4 w-4" /> Auto-load 20 batches now
        </button>
      </div>
    </div>
  );
};
