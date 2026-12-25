import React, { useMemo, useState } from 'react';
import { Download, Search } from 'lucide-react';
import {
  DashboardSummary,
  OrderEntity,
  PriorityLevel,
  SkuInventoryRow,
  VelocityClass,
} from '../sim/types';
import { exportCsv, fmtClock, fmtNum } from '../utils/format';

export const InventoryView: React.FC<{
  summary: DashboardSummary | null;
  rows: SkuInventoryRow[];
  onRefresh: () => void;
}> = ({ summary, rows, onRefresh }) => {
  const [search, setSearch] = useState('');
  const [velocityFilter, setVelocityFilter] = useState<'all' | VelocityClass>('all');
  const [lowStockOnly, setLowStockOnly] = useState(false);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return rows.filter((r) => {
      if (velocityFilter !== 'all' && r.velocity !== velocityFilter) return false;
      if (lowStockOnly && !r.lowStock) return false;
      if (q && !r.code.toLowerCase().includes(q) && !r.name.toLowerCase().includes(q)) {
        return false;
      }
      return true;
    });
  }, [rows, search, velocityFilter, lowStockOnly]);

  const inv = summary?.inventory;

  return (
    <div className="space-y-5">
      {/* Conservation ledger summary */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-6">
        {[
          { label: 'Inbound Dock', val: inv?.inboundDock ?? 0 },
          { label: 'In Storage Racks', val: inv?.inStorage ?? 0 },
          { label: 'In Active/Loaded Totes', val: inv?.inTotes ?? 0 },
          { label: 'Awaiting Shipment', val: inv?.awaitingShipment ?? 0 },
          { label: 'Shipped', val: inv?.shipped ?? 0 },
          {
            label: inv?.balanced ? 'Conservation Balanced' : 'Discrepancy Alert',
            val: inv?.actualTotal ?? 0,
            sub: inv ? `Expected ${fmtNum(inv.expectedTotal)} · Diff ${inv.discrepancy}` : '',
            tone: inv?.balanced ? 'text-emerald-400' : 'text-red-400',
          },
        ].map((card) => (
          <div
            key={card.label}
            className="rounded-md border border-[#223047] bg-[#101928] px-4 py-3"
          >
            <div className="text-[11px] text-slate-400">{card.label}</div>
            <div className={`mt-1 font-mono text-lg font-semibold tabular-nums ${card.tone ?? 'text-slate-100'}`}>
              {fmtNum(card.val)}
            </div>
            {card.sub && (
              <div className="mt-0.5 font-mono text-[10px] tabular-nums text-slate-400">
                {card.sub}
              </div>
            )}
          </div>
        ))}
      </div>

      {/* Filters & actions */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative">
            <Search className="pointer-events-none absolute top-2.5 left-2.5 h-3.5 w-3.5 text-slate-500" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search SKU code or name…"
              className="w-60 rounded-md border border-[#223047] bg-[#0f172a] py-1.5 pr-3 pl-8 text-xs text-slate-100 placeholder:text-slate-500 focus:border-sky-500 focus:outline-none"
            />
          </div>
          <div className="flex items-center gap-1 rounded-md border border-[#223047] bg-[#0f172a] p-0.5 text-xs">
            {(['all', 'fast', 'medium', 'slow'] as const).map((v) => (
              <button
                key={v}
                onClick={() => setVelocityFilter(v)}
                className={`rounded px-2.5 py-1 capitalize transition-colors ${
                  velocityFilter === v
                    ? 'bg-[#1e324d] text-sky-300'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                {v}
              </button>
            ))}
          </div>
          <button
            onClick={() => setLowStockOnly((x) => !x)}
            className={`rounded-md border px-3 py-1.5 text-xs transition-colors ${
              lowStockOnly
                ? 'border-amber-500/50 bg-amber-500/15 text-amber-300'
                : 'border-[#223047] bg-[#0f172a] text-slate-300 hover:bg-[#172336]'
            }`}
          >
            Low stock only ({summary?.lowStockSkuCount ?? 0})
          </button>
        </div>

        <div className="flex items-center gap-2">
          <button
            onClick={onRefresh}
            className="rounded-md border border-[#223047] bg-[#101928] px-3 py-1.5 text-xs text-slate-200 hover:bg-[#1a273c]"
          >
            Refresh
          </button>
          <button
            onClick={() =>
              exportCsv(
                'warehouse-inventory.csv',
                ['SKU', 'Name', 'Velocity', 'Inbound', 'Storage', 'Totes', 'Staged', 'Shipped', 'OnHand', 'ReorderPoint', 'LowStock'],
                filtered.map((r) => [
                  r.code,
                  r.name,
                  r.velocity,
                  r.inboundDock,
                  r.inStorage,
                  r.inTotes,
                  r.awaitingShipment,
                  r.shipped,
                  r.totalOnHand,
                  r.reorderPoint,
                  r.lowStock,
                ]),
              )
            }
            className="flex items-center gap-1.5 rounded-md border border-[#223047] bg-[#101928] px-3 py-1.5 text-xs text-slate-200 hover:bg-[#1a273c]"
          >
            <Download className="h-3.5 w-3.5" /> Export CSV
          </button>
        </div>
      </div>

      {/* SKU Table */}
      <div className="overflow-hidden rounded-md border border-[#223047] bg-[#101928]">
        <div className="max-h-[540px] overflow-auto">
          <table className="w-full border-collapse text-left text-xs">
            <thead className="sticky top-0 z-10 border-b border-[#223047] bg-[#131e30] text-[11px] font-medium text-slate-400">
              <tr>
                <th className="px-3 py-2.5">SKU</th>
                <th className="px-3 py-2.5">Name</th>
                <th className="px-3 py-2.5">Velocity</th>
                <th className="px-3 py-2.5 text-right">Inbound</th>
                <th className="px-3 py-2.5 text-right">Storage</th>
                <th className="px-3 py-2.5 text-right">Totes</th>
                <th className="px-3 py-2.5 text-right">Staged</th>
                <th className="px-3 py-2.5 text-right">Shipped</th>
                <th className="px-3 py-2.5 text-right">On Hand</th>
                <th className="px-3 py-2.5">Alert</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#1b273a]">
              {filtered.slice(0, 200).map((r) => (
                <tr key={r.skuId} className="hover:bg-[#152135]">
                  <td className="px-3 py-2 font-mono text-slate-200">{r.code}</td>
                  <td className="px-3 py-2 text-slate-300">{r.name}</td>
                  <td className="px-3 py-2 capitalize text-slate-400">{r.velocity}</td>
                  <td className="px-3 py-2 text-right font-mono tabular-nums text-slate-300">{r.inboundDock}</td>
                  <td className="px-3 py-2 text-right font-mono tabular-nums text-slate-200">{r.inStorage}</td>
                  <td className="px-3 py-2 text-right font-mono tabular-nums text-sky-300">{r.inTotes}</td>
                  <td className="px-3 py-2 text-right font-mono tabular-nums text-slate-300">{r.awaitingShipment}</td>
                  <td className="px-3 py-2 text-right font-mono tabular-nums text-emerald-400">{r.shipped}</td>
                  <td className="px-3 py-2 text-right font-mono tabular-nums text-slate-100">{r.totalOnHand}</td>
                  <td className="px-3 py-2 text-[11px]">
                    {r.lowStock ? (
                      <span className="font-medium text-amber-400">Low (&lt;{r.reorderPoint})</span>
                    ) : (
                      <span className="text-slate-500">Nominal</span>
                    )}
                  </td>
                </tr>
              ))}
              {filtered.length === 0 && (
                <tr>
                  <td colSpan={10} className="px-4 py-8 text-center text-slate-400">
                    No SKUs match the active filter.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
        <div className="border-t border-[#1d2b40] px-3 py-2 text-[11px] text-slate-400">
          Showing {Math.min(200, filtered.length)} of {filtered.length} SKUs
        </div>
      </div>
    </div>
  );
};

export const OrdersView: React.FC<{
  summary: DashboardSummary | null;
  orders: OrderEntity[];
  onRefresh: () => void;
}> = ({ summary, orders, onRefresh }) => {
  const [search, setSearch] = useState('');
  const [priorityFilter, setPriorityFilter] = useState<'all' | PriorityLevel>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | 'open' | 'active' | 'shipped' | 'late'>('all');

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return orders.filter((o) => {
      if (priorityFilter !== 'all' && o.priority !== priorityFilter) return false;
      if (statusFilter === 'open' && o.status !== 'open') return false;
      if (statusFilter === 'active' && !['released', 'picking', 'packed', 'staged'].includes(o.status)) return false;
      if (statusFilter === 'shipped' && o.status !== 'shipped') return false;
      if (statusFilter === 'late' && !o.late) return false;
      if (q && !o.id.toLowerCase().includes(q) && !o.carrier.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [orders, search, priorityFilter, statusFilter]);

  return (
    <div className="space-y-5">
      {/* Priority SLA breakdown */}
      <div className="grid grid-cols-1 gap-3 md:grid-cols-4">
        <div className="rounded-md border border-[#223047] bg-[#101928] px-4 py-3">
          <div className="text-[11px] text-slate-400">Order Pipeline</div>
          <div className="mt-1 font-mono text-lg font-semibold tabular-nums text-slate-100">
            {summary?.ordersOpen ?? 0} open · {summary?.ordersInProgress ?? 0} active
          </div>
          <div className="mt-0.5 font-mono text-[11px] tabular-nums text-slate-400">
            {summary?.ordersShipped ?? 0} shipped · {summary?.ordersLate ?? 0} late · {summary?.ordersAtRisk ?? 0} at risk
          </div>
        </div>
        {(summary?.onTimeByPriority ?? []).map((pm) => (
          <div key={pm.priority} className="rounded-md border border-[#223047] bg-[#101928] px-4 py-3">
            <div className="text-[11px] text-slate-400">{pm.priority} On-Time Ship</div>
            <div className="mt-1 font-mono text-lg font-semibold tabular-nums text-slate-100">
              {pm.onTimePct.toFixed(1)}%
            </div>
            <div className="mt-0.5 font-mono text-[11px] tabular-nums text-slate-400">
              {pm.shipped} shipped · {pm.late} late · {pm.atRisk} at risk
            </div>
          </div>
        ))}
      </div>

      {/* Filters */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative">
            <Search className="pointer-events-none absolute top-2.5 left-2.5 h-3.5 w-3.5 text-slate-500" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search order ID or carrier…"
              className="w-56 rounded-md border border-[#223047] bg-[#0f172a] py-1.5 pr-3 pl-8 text-xs text-slate-100 placeholder:text-slate-500 focus:border-sky-500 focus:outline-none"
            />
          </div>
          <select
            value={priorityFilter}
            onChange={(e) => setPriorityFilter(e.target.value as 'all' | PriorityLevel)}
            className="rounded-md border border-[#223047] bg-[#0f172a] px-2.5 py-1.5 text-xs text-slate-200 focus:border-sky-500 focus:outline-none"
          >
            <option value="all">All priorities</option>
            <option value="Same-Day">Same-Day</option>
            <option value="Expedited">Expedited</option>
            <option value="Standard">Standard</option>
          </select>
          <div className="flex items-center gap-1 rounded-md border border-[#223047] bg-[#0f172a] p-0.5 text-xs">
            {(['all', 'open', 'active', 'shipped', 'late'] as const).map((st) => (
              <button
                key={st}
                onClick={() => setStatusFilter(st)}
                className={`rounded px-2.5 py-1 capitalize transition-colors ${
                  statusFilter === st
                    ? 'bg-[#1e324d] text-sky-300'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                {st}
              </button>
            ))}
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            onClick={onRefresh}
            className="rounded-md border border-[#223047] bg-[#101928] px-3 py-1.5 text-xs text-slate-200 hover:bg-[#1a273c]"
          >
            Refresh
          </button>
          <button
            onClick={() =>
              exportCsv(
                'warehouse-orders.csv',
                ['OrderID', 'Priority', 'Carrier', 'Status', 'Units', 'Picked', 'CutOffSec', 'Late', 'AtRisk', 'Station', 'Tote'],
                filtered.map((o) => [
                  o.id,
                  o.priority,
                  o.carrier,
                  o.status,
                  o.totalUnits,
                  o.pickedUnits,
                  Math.round(o.cutoffSec),
                  o.late,
                  o.atRisk,
                  o.assignedStationId ?? '',
                  o.toteId ?? '',
                ]),
              )
            }
            className="flex items-center gap-1.5 rounded-md border border-[#223047] bg-[#101928] px-3 py-1.5 text-xs text-slate-200 hover:bg-[#1a273c]"
          >
            <Download className="h-3.5 w-3.5" /> Export CSV
          </button>
        </div>
      </div>

      {/* Orders Table */}
      <div className="overflow-hidden rounded-md border border-[#223047] bg-[#101928]">
        <div className="max-h-[520px] overflow-auto">
          <table className="w-full border-collapse text-left text-xs">
            <thead className="sticky top-0 z-10 border-b border-[#223047] bg-[#131e30] text-[11px] font-medium text-slate-400">
              <tr>
                <th className="px-3 py-2.5">Order ID</th>
                <th className="px-3 py-2.5">Priority</th>
                <th className="px-3 py-2.5">Carrier</th>
                <th className="px-3 py-2.5">Status</th>
                <th className="px-3 py-2.5 text-right">Picked / Total</th>
                <th className="px-3 py-2.5 text-right">Cut-Off</th>
                <th className="px-3 py-2.5">Station</th>
                <th className="px-3 py-2.5">Tote</th>
                <th className="px-3 py-2.5">SLA</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#1b273a]">
              {filtered.slice(0, 200).map((o) => (
                <tr key={o.id} className="hover:bg-[#152135]">
                  <td className="px-3 py-2 font-mono text-slate-200">{o.id}</td>
                  <td
                    className={`px-3 py-2 font-medium ${
                      o.priority === 'Same-Day'
                        ? 'text-rose-400'
                        : o.priority === 'Expedited'
                          ? 'text-amber-400'
                          : 'text-slate-300'
                    }`}
                  >
                    {o.priority}
                  </td>
                  <td className="px-3 py-2 text-slate-300">{o.carrier}</td>
                  <td className="px-3 py-2 capitalize text-slate-200">{o.status}</td>
                  <td className="px-3 py-2 text-right font-mono tabular-nums text-slate-200">
                    {o.pickedUnits}/{o.totalUnits}
                  </td>
                  <td className="px-3 py-2 text-right font-mono tabular-nums text-slate-300">
                    {fmtClock(o.cutoffSec)}
                  </td>
                  <td className="px-3 py-2 font-mono text-slate-400">
                    {o.assignedStationId ?? '—'}
                  </td>
                  <td className="px-3 py-2 font-mono text-slate-400">{o.toteId ?? '—'}</td>
                  <td className="px-3 py-2 text-[11px]">
                    {o.late ? (
                      <span className="font-medium text-red-400">Late</span>
                    ) : o.atRisk ? (
                      <span className="font-medium text-amber-400">At risk</span>
                    ) : (
                      <span className="text-emerald-400">On track</span>
                    )}
                  </td>
                </tr>
              ))}
              {filtered.length === 0 && (
                <tr>
                  <td colSpan={9} className="px-4 py-8 text-center text-slate-400">
                    No orders match the active filter.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
