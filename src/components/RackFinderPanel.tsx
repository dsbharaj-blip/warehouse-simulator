import React, { useMemo, useState } from 'react';
import {
  CheckSquare,
  ChevronLeft,
  ChevronRight,
  ListFilter,
  Search,
  Square,
  X,
} from 'lucide-react';
import {
  BulkTaskProposal,
  PriorityLevel,
  RackFinderItem,
} from '../sim/types';
import { fmtDuration } from '../utils/format';

type FillPreset = 'all' | 'empty' | '1-49' | '50-99' | 'full' | 'custom';
type SortKey = 'fill_desc' | 'fill_asc' | 'priority' | 'cutoff' | 'idle' | 'station_dist';

const PRIO_RANK: Record<PriorityLevel | 'none', number> = {
  'Same-Day': 3,
  Expedited: 2,
  Standard: 1,
  none: 0,
};

export const RackFinderPanel: React.FC<{
  open: boolean;
  onToggleOpen: () => void;
  items: RackFinderItem[];
  selectedRackId: string | null;
  readyThresholdPct: number;
  autoUnderfillAssign: boolean;
  bulkProposals: BulkTaskProposal[] | null;
  onSelectRack: (item: RackFinderItem) => void;
  onPreviewBulk: (rackIds: string[]) => void;
  onConfirmBulk: (proposals: BulkTaskProposal[]) => void;
  onClearBulk: () => void;
  onSetAutoUnderfill: (enabled: boolean) => void;
  onRefresh: () => void;
}> = ({
  open,
  onToggleOpen,
  items,
  selectedRackId,
  readyThresholdPct,
  autoUnderfillAssign,
  bulkProposals,
  onSelectRack,
  onPreviewBulk,
  onConfirmBulk,
  onClearBulk,
  onSetAutoUnderfill,
  onRefresh,
}) => {
  const [query, setQuery] = useState('');
  const [showFilters, setShowFilters] = useState(false);
  const [kindFilter, setKindFilter] = useState<'all' | 'storage' | 'tote'>('all');
  const [fillPreset, setFillPreset] = useState<FillPreset>('all');
  const [customMin, setCustomMin] = useState(0);
  const [customMax, setCustomMax] = useState(100);
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [priorityFilter, setPriorityFilter] = useState<string>('all');
  const [cutoffFilter, setCutoffFilter] = useState<'all' | '15m' | '1h' | 'at_risk'>('all');
  const [sortBy, setSortBy] = useState<SortKey>('fill_desc');
  const [checkedIds, setCheckedIds] = useState<Set<string>>(new Set());

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    const out = items.filter((rk) => {
      if (kindFilter !== 'all' && rk.kind !== kindFilter) return false;
      if (statusFilter !== 'all') {
        if (statusFilter === 'at_station') {
          if (rk.status !== 'at_inbound' && rk.status !== 'at_pick' && rk.status !== 'at_outbound') return false;
        } else if (statusFilter === 'moving') {
          if (rk.status !== 'moving' && rk.status !== 'returning') return false;
        } else if (rk.status !== statusFilter) {
          return false;
        }
      }
      if (priorityFilter !== 'all' && rk.priorityHint !== priorityFilter) return false;

      if (fillPreset === 'empty' && rk.sectionFillPct !== 0) return false;
      if (fillPreset === '1-49' && (rk.sectionFillPct < 1 || rk.sectionFillPct > 49)) return false;
      if (fillPreset === '50-99' && (rk.sectionFillPct < 50 || rk.sectionFillPct > 99)) return false;
      if (fillPreset === 'full' && rk.sectionFillPct < 100) return false;
      if (fillPreset === 'custom' && (rk.sectionFillPct < customMin || rk.sectionFillPct > customMax)) return false;

      if (cutoffFilter !== 'all') {
        if (rk.earliestCutoffSec === null) return false;
        if (cutoffFilter === '15m' && rk.earliestCutoffSec > 900) return false;
        if (cutoffFilter === '1h' && rk.earliestCutoffSec > 3600) return false;
        if (cutoffFilter === 'at_risk' && rk.earliestCutoffSec > 1200) return false;
      }

      if (q) {
        const hay =
          rk.id.toLowerCase().includes(q) ||
          (rk.stationId?.toLowerCase().includes(q) ?? false) ||
          (rk.carrier?.toLowerCase().includes(q) ?? false) ||
          rk.skuCodes.some((s) => s.toLowerCase().includes(q)) ||
          rk.toteIds.some((t) => t.toLowerCase().includes(q)) ||
          rk.orderIds.some((o) => o.toLowerCase().includes(q));
        if (!hay) return false;
      }
      return true;
    });

    out.sort((a, b) => {
      switch (sortBy) {
        case 'fill_asc':
          return a.sectionFillPct - b.sectionFillPct;
        case 'priority':
          return (PRIO_RANK[b.priorityHint ?? 'none'] - PRIO_RANK[a.priorityHint ?? 'none']) || b.sectionFillPct - a.sectionFillPct;
        case 'cutoff':
          return (a.earliestCutoffSec ?? 1e9) - (b.earliestCutoffSec ?? 1e9);
        case 'idle':
          return b.idleSec - a.idleSec;
        case 'station_dist':
          return a.nearestStationDist - b.nearestStationDist;
        case 'fill_desc':
        default:
          return b.sectionFillPct - a.sectionFillPct;
      }
    });
    return out;
  }, [items, query, kindFilter, statusFilter, priorityFilter, fillPreset, customMin, customMax, cutoffFilter, sortBy]);

  if (!open) {
    return (
      <div className="flex h-full flex-col items-center rounded-md border border-[#223047] bg-[#101928] py-2.5">
        <button
          onClick={onToggleOpen}
          className="rounded p-1.5 text-slate-300 transition-colors hover:bg-[#1e2c42] hover:text-white"
          title="Open Rack Finder"
        >
          <ChevronRight className="h-4 w-4" />
        </button>
        <div
          className="mt-3 select-none text-[10px] font-medium tracking-wider text-slate-400"
          style={{ writingMode: 'vertical-rl' }}
        >
          RACK FINDER
        </div>
      </div>
    );
  }

  const toggleCheck = (id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    setCheckedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const selectUnderfilled = () => {
    const ids = filtered
      .filter((r) => r.sectionFillPct < readyThresholdPct && !r.activeTaskId)
      .slice(0, 25)
      .map((r) => r.id);
    setCheckedIds(new Set(ids));
  };

  const visible = filtered.slice(0, 120);

  return (
    <div className="flex h-full flex-col overflow-hidden rounded-md border border-[#223047] bg-[#101928]">
      {/* Header */}
      <div className="flex items-center justify-between border-b border-[#1d2b40] px-3 py-2">
        <div className="flex items-center gap-2">
          <span className="text-xs font-semibold text-slate-100">Rack Finder</span>
          <span className="font-mono text-[11px] tabular-nums text-slate-400">
            {filtered.length}/{items.length}
          </span>
        </div>
        <div className="flex items-center gap-1">
          <button
            onClick={() => setShowFilters((v) => !v)}
            className={`rounded p-1 transition-colors ${
              showFilters ? 'bg-sky-500/20 text-sky-300' : 'text-slate-400 hover:bg-[#1e2c42] hover:text-white'
            }`}
            title="Toggle filters"
          >
            <ListFilter className="h-3.5 w-3.5" />
          </button>
          <button
            onClick={onToggleOpen}
            className="rounded p-1 text-slate-400 transition-colors hover:bg-[#1e2c42] hover:text-white"
            title="Collapse Rack Finder"
          >
            <ChevronLeft className="h-4 w-4" />
          </button>
        </div>
      </div>

      {/* Search + Sort */}
      <div className="space-y-2 border-b border-[#1d2b40] p-2.5 text-[11px]">
        <div className="relative">
          <Search className="pointer-events-none absolute top-2 left-2.5 h-3.5 w-3.5 text-slate-500" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Rack ID, SKU, tote, order, station…"
            className="w-full rounded border border-[#223047] bg-[#0b1320] py-1.5 pr-7 pl-8 text-[11px] text-slate-100 placeholder-slate-500 focus:border-sky-500 focus:outline-none"
          />
          {query && (
            <button
              onClick={() => setQuery('')}
              className="absolute top-1.5 right-2 text-slate-500 hover:text-slate-300"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
        </div>

        <div className="flex items-center gap-1.5">
          <select
            value={kindFilter}
            onChange={(e) => setKindFilter(e.target.value as 'all' | 'storage' | 'tote')}
            className="flex-1 rounded border border-[#223047] bg-[#0b1320] px-2 py-1 text-[11px] text-slate-200 focus:border-sky-500 focus:outline-none"
          >
            <option value="all">All types</option>
            <option value="storage">Inventory</option>
            <option value="tote">Tote</option>
          </select>
          <select
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as SortKey)}
            className="flex-1 rounded border border-[#223047] bg-[#0b1320] px-2 py-1 text-[11px] text-slate-200 focus:border-sky-500 focus:outline-none"
          >
            <option value="fill_desc">Fill high→low</option>
            <option value="fill_asc">Fill low→high</option>
            <option value="priority">Priority</option>
            <option value="cutoff">Cut-off soonest</option>
            <option value="idle">Idle longest</option>
            <option value="station_dist">Nearest station</option>
          </select>
        </div>

        {showFilters && (
          <div className="space-y-1.5 border-t border-[#1d2b40] pt-2">
            <div className="grid grid-cols-2 gap-1.5">
              <select
                value={fillPreset}
                onChange={(e) => setFillPreset(e.target.value as FillPreset)}
                className="rounded border border-[#223047] bg-[#0b1320] px-2 py-1 text-[11px] text-slate-200"
              >
                <option value="all">Fill: Any</option>
                <option value="empty">Empty (0%)</option>
                <option value="1-49">1–49%</option>
                <option value="50-99">50–99%</option>
                <option value="full">Full (100%)</option>
                <option value="custom">Custom range</option>
              </select>
              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
                className="rounded border border-[#223047] bg-[#0b1320] px-2 py-1 text-[11px] text-slate-200"
              >
                <option value="all">Status: Any</option>
                <option value="stored">Stored</option>
                <option value="moving">Moving</option>
                <option value="queued">Queued</option>
                <option value="at_station">At station</option>
                <option value="on_hold">On hold</option>
              </select>
              <select
                value={priorityFilter}
                onChange={(e) => setPriorityFilter(e.target.value)}
                className="rounded border border-[#223047] bg-[#0b1320] px-2 py-1 text-[11px] text-slate-200"
              >
                <option value="all">Priority: Any</option>
                <option value="Same-Day">Same-Day</option>
                <option value="Expedited">Expedited</option>
                <option value="Standard">Standard</option>
              </select>
              <select
                value={cutoffFilter}
                onChange={(e) => setCutoffFilter(e.target.value as 'all' | '15m' | '1h' | 'at_risk')}
                className="rounded border border-[#223047] bg-[#0b1320] px-2 py-1 text-[11px] text-slate-200"
              >
                <option value="all">Cut-off: Any</option>
                <option value="at_risk">At risk (&lt;20m)</option>
                <option value="15m">&lt; 15 min</option>
                <option value="1h">&lt; 1 hour</option>
              </select>
            </div>
            {fillPreset === 'custom' && (
              <div className="flex items-center gap-2 text-[10px] text-slate-400">
                <input
                  type="number"
                  min={0}
                  max={100}
                  value={customMin}
                  onChange={(e) => setCustomMin(Number(e.target.value))}
                  className="w-14 rounded border border-[#223047] bg-[#0b1320] px-1.5 py-0.5 font-mono text-slate-200"
                />
                <span>% to</span>
                <input
                  type="number"
                  min={0}
                  max={100}
                  value={customMax}
                  onChange={(e) => setCustomMax(Number(e.target.value))}
                  className="w-14 rounded border border-[#223047] bg-[#0b1320] px-1.5 py-0.5 font-mono text-slate-200"
                />
                <span>%</span>
              </div>
            )}
          </div>
        )}

        {/* Bulk selection bar */}
        <div className="flex flex-wrap items-center justify-between gap-1 border-t border-[#1d2b40] pt-2">
          <div className="flex items-center gap-1">
            <button
              onClick={selectUnderfilled}
              className="rounded border border-[#223047] bg-[#131e30] px-2 py-0.5 text-[10px] text-slate-200 hover:bg-[#1c2b44]"
            >
              Underfilled
            </button>
            {checkedIds.size > 0 && (
              <button
                onClick={() => setCheckedIds(new Set())}
                className="rounded px-1.5 py-0.5 text-[10px] text-slate-400 hover:text-slate-200"
              >
                Clear ({checkedIds.size})
              </button>
            )}
          </div>
          <button
            disabled={checkedIds.size === 0}
            onClick={() => onPreviewBulk(Array.from(checkedIds))}
            className="rounded bg-sky-500/90 px-2 py-0.5 text-[10px] font-semibold text-slate-950 transition-colors hover:bg-sky-400 disabled:cursor-not-allowed disabled:opacity-40"
          >
            Preview Bulk
          </button>
        </div>

        {/* Optional auto-assign toggle (OFF by default) */}
        <label className="flex cursor-pointer items-center justify-between pt-0.5 text-[10px] text-slate-400">
          <span>Auto-assign underfilled</span>
          <input
            type="checkbox"
            checked={autoUnderfillAssign}
            onChange={(e) => onSetAutoUnderfill(e.target.checked)}
            className="h-3.5 w-3.5 accent-sky-400"
          />
        </label>
      </div>

      {/* Bulk proposal confirmation view */}
      {bulkProposals && (
        <div className="border-b border-amber-500/40 bg-[#172030] p-2.5 text-[10px]">
          <div className="mb-1.5 flex items-center justify-between">
            <span className="font-semibold text-amber-300">
              Bulk Preview ({bulkProposals.filter((p) => p.eligible).length} eligible)
            </span>
            <button onClick={onClearBulk} className="text-slate-400 hover:text-white">
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
          <div className="max-h-36 space-y-1 overflow-y-auto pr-1">
            {bulkProposals.map((p) => (
              <div
                key={p.rackId}
                className="flex items-start justify-between gap-2 border-b border-[#223047] pb-1"
              >
                <div className="min-w-0">
                  <span className="font-mono text-slate-200">{p.rackId}</span>{' '}
                  <span className={p.eligible ? 'text-emerald-400' : 'text-slate-500'}>
                    {p.eligible ? `${p.taskType} → ${p.stationId ?? 'auto'}` : 'skip'}
                  </span>
                  <div className="truncate text-[9px] text-slate-400">{p.reason}</div>
                </div>
                <span className="shrink-0 font-mono text-slate-400">{p.sectionFillPct}%</span>
              </div>
            ))}
          </div>
          <div className="mt-2 flex items-center justify-end gap-1.5">
            <button
              onClick={onClearBulk}
              className="rounded border border-[#223047] px-2 py-1 text-slate-300 hover:bg-[#1e2c42]"
            >
              Cancel
            </button>
            <button
              onClick={() => {
                onConfirmBulk(bulkProposals);
                setCheckedIds(new Set());
              }}
              className="rounded bg-emerald-500 px-2.5 py-1 font-semibold text-slate-950 hover:bg-emerald-400"
            >
              Confirm &amp; Assign
            </button>
          </div>
        </div>
      )}

      {/* Results list */}
      <div className="flex-1 overflow-y-auto">
        {visible.length === 0 ? (
          <div className="p-4 text-center text-[11px] text-slate-500">
            No racks match filters.
            <button onClick={onRefresh} className="ml-1 text-sky-400 underline">
              Refresh
            </button>
          </div>
        ) : (
          visible.map((rk) => {
            const isSelected = selectedRackId === rk.id;
            const isChecked = checkedIds.has(rk.id);
            const barColor =
              rk.kind === 'tote'
                ? rk.sectionFillPct >= readyThresholdPct
                  ? '#10b981'
                  : '#06b6d4'
                : rk.sectionFillPct >= 90
                  ? '#f59e0b'
                  : '#38bdf8';
            return (
              <div
                key={rk.id}
                onClick={() => onSelectRack(rk)}
                className={`cursor-pointer border-b border-[#182334] px-3 py-2 text-[11px] transition-colors ${
                  isSelected ? 'bg-sky-500/15' : 'hover:bg-[#152236]'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex min-w-0 items-center gap-1.5">
                    <button
                      onClick={(e) => toggleCheck(rk.id, e)}
                      className="shrink-0 text-slate-400 hover:text-sky-300"
                      aria-label={`Select ${rk.id}`}
                    >
                      {isChecked ? (
                        <CheckSquare className="h-3.5 w-3.5 text-sky-400" />
                      ) : (
                        <Square className="h-3.5 w-3.5" />
                      )}
                    </button>
                    <span className="font-mono font-semibold text-slate-100">{rk.id}</span>
                    <span className="text-[10px] text-slate-400">
                      {rk.kind === 'tote' ? 'Tote' : 'Inv'}
                    </span>
                    {rk.onHold && (
                      <span className="text-[9px] font-semibold text-amber-400">HOLD</span>
                    )}
                  </div>
                  <span className="shrink-0 font-mono tabular-nums text-[10px] text-slate-300">
                    {rk.occupiedSections}/16
                  </span>
                </div>

                {/* Fill bar */}
                <div className="mt-1.5 flex items-center gap-2">
                  <div className="h-1.5 flex-1 overflow-hidden rounded-xs bg-[#0b1320]">
                    <div
                      className="h-full transition-all"
                      style={{ width: `${Math.min(100, rk.sectionFillPct)}%`, backgroundColor: barColor }}
                    />
                  </div>
                  <span className="w-8 text-right font-mono tabular-nums text-[10px] text-slate-400">
                    {rk.sectionFillPct}%
                  </span>
                </div>

                <div className="mt-1 flex items-center justify-between text-[10px] text-slate-400">
                  <span className="capitalize">
                    {rk.status.replace('_', ' ')}
                    {rk.stationId ? ` · ${rk.stationId}` : ''}
                  </span>
                  <span className="font-mono tabular-nums">
                    ({rk.x},{rk.y})
                    {rk.earliestCutoffSec !== null ? ` · ${fmtDuration(rk.earliestCutoffSec)}` : ''}
                  </span>
                </div>
              </div>
            );
          })
        )}
        {filtered.length > visible.length && (
          <div className="px-3 py-2 text-center text-[10px] text-slate-500">
            Showing first {visible.length} of {filtered.length} racks. Narrow filters to view more.
          </div>
        )}
      </div>
    </div>
  );
};
