import React, { useMemo, useState } from 'react';
import { Download, FileBarChart2, Search } from 'lucide-react';
import {
  DashboardSummary,
  EndOfRunReport,
  EventLogEntry,
  RackTableRow,
} from '../sim/types';
import { exportCsv, fmtClock, fmtDuration } from '../utils/format';
import { LineChart, UtilBar } from './Charts';
import { Sparkline } from './Sparkline';

type SortKey = 'id' | 'tripCount' | 'fillPct' | 'avgWaitSec' | 'avgTravelSec' | 'avgQueueSec' | 'avgStationSec' | 'avgReturnSec' | 'avgTotalSec';

export const AnalyticsView: React.FC<{
  summary: DashboardSummary | null;
  rackRows: RackTableRow[];
  events: EventLogEntry[];
  report: EndOfRunReport | null;
  onRefresh: () => void;
  onGenerateReport: () => void;
}> = ({ summary, rackRows, events, report, onRefresh, onGenerateReport }) => {
  const [rackSearch, setRackSearch] = useState('');
  const [sortKey, setSortKey] = useState<SortKey>('tripCount');
  const [sortDesc, setSortDesc] = useState(true);
  const [eventFilter, setEventFilter] = useState('');

  const sortedRacks = useMemo(() => {
    const q = rackSearch.trim().toLowerCase();
    const list = rackRows.filter((r) => !q || r.id.toLowerCase().includes(q) || r.kind.includes(q));
    list.sort((a, b) => {
      const av = a[sortKey];
      const bv = b[sortKey];
      if (typeof av === 'string' && typeof bv === 'string') {
        return sortDesc ? bv.localeCompare(av) : av.localeCompare(bv);
      }
      return sortDesc ? Number(bv) - Number(av) : Number(av) - Number(bv);
    });
    return list;
  }, [rackRows, rackSearch, sortKey, sortDesc]);

  const filteredEvents = useMemo(() => {
    const q = eventFilter.trim().toLowerCase();
    if (!q) return events;
    return events.filter(
      (e) =>
        e.message.toLowerCase().includes(q) ||
        (e.robotId ?? '').toLowerCase().includes(q) ||
        (e.rackId ?? '').toLowerCase().includes(q) ||
        (e.orderId ?? '').toLowerCase().includes(q) ||
        e.category.toLowerCase().includes(q),
    );
  }, [events, eventFilter]);

  const toggleSort = (k: SortKey) => {
    if (sortKey === k) setSortDesc((d) => !d);
    else {
      setSortKey(k);
      setSortDesc(true);
    }
  };

  const history = summary?.history ?? [];
  const rt = summary?.rackTimeSummary;
  const bn = summary?.bottleneck;

  return (
    <div className="space-y-5">
      {/* KPI strip */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
        <div className="rounded-md border border-[#223047] bg-[#101928] px-4 py-3">
          <div className="flex items-center justify-between gap-2">
            <div className="text-[11px] text-slate-400">Stowed / Hour</div>
            <Sparkline label="Stowed u/hr" values={history.map((h) => h.stowedPerHr)} color="#38bdf8" width={60} height={18} />
          </div>
          <div className="mt-1 font-mono text-lg font-semibold tabular-nums text-sky-300">
            {(summary?.stowedPerHour ?? 0).toFixed(0)}
          </div>
          <div className="text-[10px] text-slate-500 font-mono tabular-nums">
            Total {summary?.unitsStowedTotal ?? 0} units
          </div>
        </div>
        <div className="rounded-md border border-[#223047] bg-[#101928] px-4 py-3">
          <div className="flex items-center justify-between gap-2">
            <div className="text-[11px] text-slate-400">Picked / Hour</div>
            <Sparkline label="Picked u/hr" values={history.map((h) => h.pickedPerHr)} color="#a78bfa" width={60} height={18} />
          </div>
          <div className="mt-1 font-mono text-lg font-semibold tabular-nums text-violet-300">
            {(summary?.pickedPerHour ?? 0).toFixed(0)}
          </div>
          <div className="text-[10px] text-slate-500 font-mono tabular-nums">
            Total {summary?.unitsPickedTotal ?? 0} units
          </div>
        </div>
        <div className="rounded-md border border-[#223047] bg-[#101928] px-4 py-3">
          <div className="flex items-center justify-between gap-2">
            <div className="text-[11px] text-slate-400">Shipped / Hour</div>
            <Sparkline label="Shipped u/hr" values={history.map((h) => h.shippedPerHr)} color="#22c55e" width={60} height={18} />
          </div>
          <div className="mt-1 font-mono text-lg font-semibold tabular-nums text-emerald-400">
            {(summary?.shippedPerHour ?? 0).toFixed(0)}
          </div>
          <div className="text-[10px] text-slate-500 font-mono tabular-nums">
            Total {summary?.unitsShippedTotal ?? 0} units
          </div>
        </div>
        <div className="rounded-md border border-[#223047] bg-[#101928] px-4 py-3">
          <div className="flex items-center justify-between gap-2">
            <div className="text-[11px] text-slate-400">Picks / Rack Visit</div>
            <Sparkline label="Picks/Visit" values={history.map((h) => h.picksPerVisit)} color="#38bdf8" width={60} height={18} format={(v) => v.toFixed(2)} />
          </div>
          <div className="mt-1 font-mono text-lg font-semibold tabular-nums text-slate-100">
            {(summary?.picksPerRackVisit ?? 0).toFixed(2)}
          </div>
          <div className="text-[10px] text-slate-500 font-mono tabular-nums">
            Avg rack trip {fmtDuration(rt?.avgTotalSec ?? 0)}
          </div>
        </div>
        <div className="rounded-md border border-[#223047] bg-[#101928] px-4 py-3">
          <div className="text-[11px] text-slate-400">Current Bottleneck</div>
          <div
            className={`mt-1 text-base font-semibold ${
              bn?.severity === 'high'
                ? 'text-red-400'
                : bn?.severity === 'moderate'
                  ? 'text-amber-300'
                  : 'text-emerald-400'
            }`}
          >
            {bn?.name ?? 'Evaluating…'}
          </div>
          <div className="text-[10px] text-slate-400 font-mono tabular-nums">
            {bn ? `${bn.utilizationPct.toFixed(1)}% utilized` : ''}
          </div>
        </div>
      </div>

      {/* Charts + Utilization & Bottleneck */}
      <div className="grid grid-cols-1 gap-5 xl:grid-cols-12">
        <div className="rounded-md border border-[#223047] bg-[#101928] p-4 xl:col-span-8">
          <div className="mb-3 flex items-center justify-between">
            <h3 className="text-sm font-semibold text-slate-100">Live Throughput (Units / Hour)</h3>
            <button
              onClick={onRefresh}
              className="rounded border border-[#223047] px-2.5 py-1 text-[11px] text-slate-300 hover:bg-[#19273d]"
            >
              Refresh tables
            </button>
          </div>
          <LineChart
            series={[
              { label: 'Stowed', color: '#38bdf8', values: history.map((h) => h.stowedPerHr) },
              { label: 'Picked', color: '#a78bfa', values: history.map((h) => h.pickedPerHr) },
              { label: 'Shipped', color: '#22c55e', values: history.map((h) => h.shippedPerHr) },
            ]}
            unit=" u/hr"
            height={190}
          />
        </div>

        <div className="space-y-4 rounded-md border border-[#223047] bg-[#101928] p-4 xl:col-span-4">
          <h3 className="text-sm font-semibold text-slate-100">Resource Utilization</h3>
          <div className="space-y-3">
            <UtilBar label="Robots" pct={summary?.robotUtilizationPct ?? 0} />
            <UtilBar label="Inbound Stations" pct={summary?.inboundUtilPct ?? 0} />
            <UtilBar label="Pick Stations" pct={summary?.pickUtilPct ?? 0} />
            <UtilBar label="Outbound Docks" pct={summary?.outboundUtilPct ?? 0} />
            <UtilBar label="Charging Bays" pct={summary?.chargerUtilPct ?? 0} color="#06b6d4" />
          </div>
          {bn && (
            <div className="border-t border-[#1d2b40] pt-3 text-xs">
              <div className="font-medium text-slate-200">Constraint: {bn.name}</div>
              <p className="mt-0.5 text-[11px] text-slate-400">{bn.summary}</p>
              <div className="mt-2 grid grid-cols-3 gap-2 font-mono text-[11px]">
                {bn.supportingNumbers.map((sn) => (
                  <div key={sn.label}>
                    <div className="text-[10px] text-slate-500">{sn.label}</div>
                    <div className="tabular-nums text-slate-200">{sn.value}</div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Rack Timing Breakdown (Avg & P95) */}
      <div className="rounded-md border border-[#223047] bg-[#101928] p-4">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-semibold text-slate-100">
              Rack Trip Timing Breakdown ({rt?.tripsCount ?? 0} completed trips)
            </h3>
          </div>
          <button
            onClick={() =>
              exportCsv(
                'rack-timing.csv',
                ['RackID', 'Kind', 'Status', 'Units', 'FillPct', 'Trips', 'AvgWaitSec', 'AvgTravelSec', 'AvgQueueSec', 'AvgStationSec', 'AvgReturnSec', 'AvgTotalSec'],
                sortedRacks.map((r) => [
                  r.id,
                  r.kind,
                  r.status,
                  r.totalUnits,
                  r.fillPct,
                  r.tripCount,
                  r.avgWaitSec.toFixed(2),
                  r.avgTravelSec.toFixed(2),
                  r.avgQueueSec.toFixed(2),
                  r.avgStationSec.toFixed(2),
                  r.avgReturnSec.toFixed(2),
                  r.avgTotalSec.toFixed(2),
                ]),
              )
            }
            className="flex items-center gap-1.5 rounded border border-[#223047] bg-[#142033] px-3 py-1 text-xs text-slate-200 hover:bg-[#1d2d46]"
          >
            <Download className="h-3.5 w-3.5" /> Export Rack CSV
          </button>
        </div>

        <div className="mb-4 grid grid-cols-2 gap-3 md:grid-cols-6">
          {[
            { label: 'Wait Robot', avg: rt?.avgWaitRobotSec ?? 0, p95: rt?.p95WaitRobotSec ?? 0 },
            { label: 'Travel to Stn', avg: rt?.avgTravelSec ?? 0, p95: rt?.p95TravelSec ?? 0 },
            { label: 'Station Queue', avg: rt?.avgQueueSec ?? 0, p95: rt?.p95QueueSec ?? 0 },
            { label: 'At Station', avg: rt?.avgStationSec ?? 0, p95: rt?.p95StationSec ?? 0 },
            { label: 'Return Home', avg: rt?.avgReturnSec ?? 0, p95: rt?.p95ReturnSec ?? 0 },
            { label: 'Total Trip', avg: rt?.avgTotalSec ?? 0, p95: rt?.p95TotalSec ?? 0 },
          ].map((m) => (
            <div key={m.label} className="rounded border border-[#1d2b40] bg-[#0b1320] px-3 py-2">
              <div className="text-[11px] text-slate-400">{m.label}</div>
              <div className="mt-1 font-mono text-sm font-semibold tabular-nums text-slate-100">
                {fmtDuration(m.avg)}
              </div>
              <div className="font-mono text-[10px] tabular-nums text-slate-400">
                p95: {fmtDuration(m.p95)}
              </div>
            </div>
          ))}
        </div>

        <div className="mb-2 flex items-center gap-2">
          <div className="relative">
            <Search className="pointer-events-none absolute top-2 left-2.5 h-3.5 w-3.5 text-slate-500" />
            <input
              value={rackSearch}
              onChange={(e) => setRackSearch(e.target.value)}
              placeholder="Filter rack ID or type…"
              className="w-52 rounded border border-[#223047] bg-[#0b1320] py-1 pr-3 pl-8 text-xs text-slate-100 placeholder:text-slate-500 focus:border-sky-500 focus:outline-none"
            />
          </div>
          <span className="text-[11px] text-slate-400">Click any column header to sort</span>
        </div>

        <div className="max-h-72 overflow-auto rounded border border-[#1d2b40]">
          <table className="w-full border-collapse text-left text-xs">
            <thead className="sticky top-0 bg-[#131e30] text-[11px] text-slate-400">
              <tr>
                {(
                  [
                    ['id', 'Rack ID'],
                    ['fillPct', 'Fill %'],
                    ['tripCount', 'Trips'],
                    ['avgWaitSec', 'Wait'],
                    ['avgTravelSec', 'Travel'],
                    ['avgQueueSec', 'Queue'],
                    ['avgStationSec', 'Station'],
                    ['avgReturnSec', 'Return'],
                    ['avgTotalSec', 'Total Avg'],
                  ] as [SortKey, string][]
                ).map(([k, lbl]) => (
                  <th
                    key={k}
                    onClick={() => toggleSort(k)}
                    className="cursor-pointer px-3 py-2 hover:text-slate-100"
                  >
                    {lbl} {sortKey === k ? (sortDesc ? '↓' : '↑') : ''}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-[#1b273a]">
              {sortedRacks.slice(0, 120).map((r) => (
                <tr key={r.id} className="hover:bg-[#152135]">
                  <td className="px-3 py-1.5 font-mono text-slate-200">{r.id} <span className="text-[10px] text-slate-500">{r.kind}</span></td>
                  <td className="px-3 py-1.5 font-mono tabular-nums text-slate-300">{r.fillPct}%</td>
                  <td className="px-3 py-1.5 font-mono tabular-nums text-slate-200">{r.tripCount}</td>
                  <td className="px-3 py-1.5 font-mono tabular-nums text-slate-300">{fmtDuration(r.avgWaitSec)}</td>
                  <td className="px-3 py-1.5 font-mono tabular-nums text-slate-300">{fmtDuration(r.avgTravelSec)}</td>
                  <td className="px-3 py-1.5 font-mono tabular-nums text-slate-300">{fmtDuration(r.avgQueueSec)}</td>
                  <td className="px-3 py-1.5 font-mono tabular-nums text-slate-300">{fmtDuration(r.avgStationSec)}</td>
                  <td className="px-3 py-1.5 font-mono tabular-nums text-slate-300">{fmtDuration(r.avgReturnSec)}</td>
                  <td className="px-3 py-1.5 font-mono tabular-nums text-sky-300">{fmtDuration(r.avgTotalSec)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* End-of-Run Report + Event Log */}
      <div className="grid grid-cols-1 gap-5 xl:grid-cols-12">
        <div className="space-y-3 rounded-md border border-[#223047] bg-[#101928] p-4 xl:col-span-5">
          <div className="flex items-center justify-between">
            <h3 className="flex items-center gap-1.5 text-sm font-semibold text-slate-100">
              <FileBarChart2 className="h-4 w-4 text-sky-400" /> End-of-Run Report
            </h3>
            <button
              onClick={onGenerateReport}
              className="rounded bg-sky-500 px-3 py-1 text-xs font-semibold text-slate-950 hover:bg-sky-400"
            >
              Generate Report
            </button>
          </div>
          {report ? (
            <div className="space-y-3 text-xs">
              <div className="text-[11px] text-slate-400">
                Generated at {fmtClock(report.generatedAtSimSec)} · Strategy: {report.strategyName} · Scenario: {report.scenarioId}
              </div>
              <div className="grid grid-cols-2 gap-2 rounded border border-[#1d2b40] bg-[#0b1320] p-3 font-mono text-[11px] tabular-nums">
                <div>On-Time: <span className="text-emerald-400">{report.metrics.onTimePct.toFixed(1)}%</span></div>
                <div>Shipped: <span className="text-slate-100">{report.metrics.ordersShipped}</span></div>
                <div>Picks/Visit: <span className="text-slate-100">{report.metrics.picksPerRackVisit.toFixed(2)}</span></div>
                <div>Collisions: <span className="text-slate-100">{report.metrics.collisions}</span></div>
              </div>
              <div className="space-y-2">
                {report.suggestions.map((sg) => (
                  <div key={sg.title} className="rounded border border-[#1d2b40] bg-[#0b1320] p-2.5">
                    <div className="font-medium text-slate-100">{sg.title}</div>
                    <div className="mt-0.5 text-[11px] text-slate-400">{sg.reason}</div>
                    <div className="mt-1 text-[11px] text-sky-300">{sg.action}</div>
                  </div>
                ))}
              </div>
            </div>
          ) : (
            <p className="py-6 text-xs text-slate-400">
              Click Generate Report to evaluate live metrics and produce rule-based improvement suggestions.
            </p>
          )}
        </div>

        <div className="space-y-3 rounded-md border border-[#223047] bg-[#101928] p-4 xl:col-span-7">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-semibold text-slate-100">Event Log</h3>
            <div className="flex items-center gap-2">
              <input
                value={eventFilter}
                onChange={(e) => setEventFilter(e.target.value)}
                placeholder="Filter robot, rack, order…"
                className="w-48 rounded border border-[#223047] bg-[#0b1320] px-2.5 py-1 text-xs text-slate-100 placeholder:text-slate-500 focus:border-sky-500 focus:outline-none"
              />
              <button
                onClick={() =>
                  exportCsv(
                    'warehouse-events.csv',
                    ['ID', 'SimTime', 'Level', 'Category', 'Message', 'RobotID', 'RackID', 'OrderID'],
                    filteredEvents.map((e) => [
                      e.id,
                      fmtClock(e.simTimeSec),
                      e.level,
                      e.category,
                      e.message,
                      e.robotId ?? '',
                      e.rackId ?? '',
                      e.orderId ?? '',
                    ]),
                  )
                }
                className="rounded border border-[#223047] px-2.5 py-1 text-[11px] text-slate-300 hover:bg-[#1a273d]"
              >
                CSV
              </button>
            </div>
          </div>

          <div className="max-h-72 overflow-y-auto rounded border border-[#1d2b40] bg-[#0b1320] font-mono text-[11px]">
            {filteredEvents.slice(0, 150).map((e) => (
              <div
                key={e.id}
                className="flex items-start gap-2.5 border-b border-[#162030] px-3 py-1.5"
              >
                <span className="shrink-0 tabular-nums text-slate-500">
                  {fmtClock(e.simTimeSec)}
                </span>
                <span
                  className={`w-14 shrink-0 uppercase ${
                    e.level === 'error'
                      ? 'text-red-400'
                      : e.level === 'warn'
                        ? 'text-amber-400'
                        : e.level === 'recovery'
                          ? 'text-cyan-400'
                          : 'text-slate-400'
                  }`}
                >
                  {e.category}
                </span>
                <span className="text-slate-300">{e.message}</span>
              </div>
            ))}
            {filteredEvents.length === 0 && (
              <div className="p-4 text-center text-slate-500">No matching events yet.</div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
