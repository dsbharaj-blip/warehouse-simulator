import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowDownToLine,
  MinusCircle,
  OctagonAlert,
  PackageCheck,
  PlayCircle,
  Search,
  Truck,
  X,
} from 'lucide-react';
import {
  STATION_HEALTH_META,
  STATION_TYPE_META,
  StationHealthState,
  StationKind,
  StationMonitorRow,
} from '../sim/types';

export function StationTypeIcon({ kind, className = 'h-3 w-3' }: { kind: StationKind; className?: string }) {
  if (kind === 'inbound') return <ArrowDownToLine className={className} />;
  if (kind === 'pick') return <PackageCheck className={className} />;
  return <Truck className={className} />;
}

export function StationHealthIcon({ health, className = 'h-3 w-3' }: { health: StationHealthState; className?: string }) {
  if (health === 'problem') return <OctagonAlert className={className} />;
  if (health === 'busy') return <AlertTriangle className={className} />;
  if (health === 'running') return <PlayCircle className={className} />;
  return <MinusCircle className={className} />;
}

export const StationMonitorPanel: React.FC<{
  items: StationMonitorRow[];
  selectedStationId: string | null;
  onSelectStation: (item: StationMonitorRow) => void;
  onRefresh: () => void;
}> = ({ items, selectedStationId, onSelectStation, onRefresh }) => {
  const [query, setQuery] = useState('');
  const [kindFilter, setKindFilter] = useState<'all' | StationKind>('all');
  const [healthFilter, setHealthFilter] = useState<'all' | StationHealthState>('all');
  const [sortProblemsFirst, setSortProblemsFirst] = useState(true);

  const counts = useMemo(() => {
    const c = { problem: 0, busy: 0, running: 0, idle: 0 };
    for (const s of items) c[s.health]++;
    return c;
  }, [items]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    const out = items.filter((st) => {
      if (kindFilter !== 'all' && st.kind !== kindFilter) return false;
      if (healthFilter !== 'all' && st.health !== healthFilter) return false;
      if (q) {
        const displayAlias = st.kind === 'outbound' ? st.id.replace('OB-', 'OUT-') : st.id;
        const hit =
          st.id.toLowerCase().includes(q) ||
          displayAlias.toLowerCase().includes(q) ||
          st.kind.includes(q) ||
          (st.carrier?.toLowerCase().includes(q) ?? false);
        if (!hit) return false;
      }
      return true;
    });

    out.sort((a, b) => {
      if (sortProblemsFirst) {
        const rd = STATION_HEALTH_META[a.health].rank - STATION_HEALTH_META[b.health].rank;
        if (rd !== 0) return rd;
        if (b.queueLen !== a.queueLen) return b.queueLen - a.queueLen;
      }
      return a.id.localeCompare(b.id);
    });
    return out;
  }, [items, query, kindFilter, healthFilter, sortProblemsFirst]);

  return (
    <div className="flex h-full flex-col overflow-hidden">
      {/* Search & Filters */}
      <div className="space-y-2 border-b border-[#1d2b40] p-2.5 text-[11px]">
        <div className="relative">
          <Search className="pointer-events-none absolute top-2 left-2.5 h-3.5 w-3.5 text-slate-500" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search ID (IN-01, PK-01, OB-01)…"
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

        <div className="grid grid-cols-2 gap-1.5">
          <select
            value={kindFilter}
            onChange={(e) => setKindFilter(e.target.value as 'all' | StationKind)}
            className="rounded border border-[#223047] bg-[#0b1320] px-2 py-1 text-[11px] text-slate-200 focus:border-sky-500 focus:outline-none"
          >
            <option value="all">All types ({items.length})</option>
            <option value="inbound">Inbound (Blue)</option>
            <option value="pick">Pick (Purple)</option>
            <option value="outbound">Outbound (Orange)</option>
          </select>
          <select
            value={healthFilter}
            onChange={(e) => setHealthFilter(e.target.value as 'all' | StationHealthState)}
            className="rounded border border-[#223047] bg-[#0b1320] px-2 py-1 text-[11px] text-slate-200 focus:border-sky-500 focus:outline-none"
          >
            <option value="all">All health</option>
            <option value="problem">Alert ({counts.problem})</option>
            <option value="busy">Busy ({counts.busy})</option>
            <option value="running">Running ({counts.running})</option>
            <option value="idle">Idle ({counts.idle})</option>
          </select>
        </div>

        <label className="flex cursor-pointer items-center justify-between text-[10px] text-slate-400">
          <span>Sort problem stations first</span>
          <input
            type="checkbox"
            checked={sortProblemsFirst}
            onChange={(e) => setSortProblemsFirst(e.target.checked)}
            className="h-3.5 w-3.5 accent-red-400"
          />
        </label>
      </div>

      {/* Station list */}
      <div className="flex-1 overflow-y-auto">
        {filtered.length === 0 ? (
          <div className="p-4 text-center text-[11px] text-slate-500">
            No stations match filters.
            <button onClick={onRefresh} className="ml-1 text-sky-400 underline">
              Refresh
            </button>
          </div>
        ) : (
          filtered.map((st) => {
            const tm = STATION_TYPE_META[st.kind];
            const hm = STATION_HEALTH_META[st.health];
            const isSelected = selectedStationId === st.id;
            return (
              <div
                key={st.id}
                onClick={() => onSelectStation(st)}
                className={`cursor-pointer border-b border-[#182334] px-3 py-2 text-[11px] transition-colors ${
                  isSelected ? 'bg-sky-500/15' : 'hover:bg-[#152236]'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex min-w-0 items-center gap-1.5">
                    <span
                      className={`inline-flex items-center gap-1 rounded border px-1.5 py-0.5 text-[9px] font-semibold ${tm.bgClass} ${tm.textClass} ${tm.borderClass}`}
                    >
                      <StationTypeIcon kind={st.kind} className="h-2.5 w-2.5" />
                      {tm.short}
                    </span>
                    <span className="font-mono font-semibold text-slate-100">{st.id}</span>
                  </div>
                  <span
                    className={`inline-flex shrink-0 items-center gap-1 rounded border px-1.5 py-0.5 text-[9px] font-semibold ${hm.bgClass} ${hm.textClass} ${hm.borderClass}`}
                    title={st.healthReason}
                  >
                    <StationHealthIcon health={st.health} className="h-2.5 w-2.5" />
                    {st.healthLabel}
                  </span>
                </div>

                {/* Progress bar */}
                <div className="mt-1.5 flex items-center gap-2">
                  <div className="h-1.5 flex-1 overflow-hidden rounded-xs bg-[#0b1320]">
                    <div
                      className="h-full transition-all"
                      style={{
                        width: `${Math.min(100, st.progressPct)}%`,
                        backgroundColor: st.health === 'problem' ? hm.color : tm.color,
                      }}
                    />
                  </div>
                  <span className="w-8 text-right font-mono tabular-nums text-[10px] text-slate-400">
                    {st.progressPct}%
                  </span>
                </div>

                <div className="mt-1 flex items-center justify-between text-[10px] text-slate-400">
                  <span className="font-mono tabular-nums">
                    Q: <strong className={st.queueLen >= st.queueLimit ? 'text-red-300' : 'text-slate-200'}>{st.queueLen}/{st.queueLimit}</strong>
                    {st.incomingCount > 0 ? ` · +${st.incomingCount} in` : ''}
                  </span>
                  <span className="truncate font-mono tabular-nums text-slate-300">
                    {st.currentRackId ?? (st.carrier ?? `${Math.round(st.unitsPerHour)} u/h`)}
                  </span>
                </div>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
};
