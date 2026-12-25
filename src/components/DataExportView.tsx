import React, { useState } from 'react';
import { Copy, Check, Download, RefreshCw, ShieldCheck } from 'lucide-react';
import { ExportDatasetBundle } from '../sim/types';
import {
  DATA_DICTIONARY,
  EXPORT_TABLE_META,
  SAMPLE_SQL_QUERIES,
  downloadExportTable,
} from '../utils/dataExport';
import { fmtClock } from '../utils/format';

export const DataExportView: React.FC<{
  bundle: ExportDatasetBundle | null;
  onRefresh: () => void;
}> = ({ bundle, onRefresh }) => {
  const [copiedIdx, setCopiedIdx] = useState<number | null>(null);

  const handleCopySql = (idx: number, sql: string) => {
    navigator.clipboard?.writeText(sql).catch(() => {});
    setCopiedIdx(idx);
    setTimeout(() => setCopiedIdx((c) => (c === idx ? null : c)), 1500);
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-[#223047] bg-[#101928] px-4 py-3">
        <div>
          <h2 className="text-sm font-semibold text-slate-100">Tableau-Ready Data Export &amp; SQL Kit</h2>
          <p className="mt-0.5 text-xs text-slate-400">
            {bundle
              ? `Snapshot ${bundle.runId} · Seed ${bundle.seed} · Strategy "${bundle.strategyName}" · Sim time ${fmtClock(bundle.simTimeSec)}`
              : 'Requesting snapshot from live simulation worker…'}
          </p>
        </div>
        <button
          onClick={onRefresh}
          className="flex items-center gap-1.5 rounded bg-sky-500 px-3.5 py-1.5 text-xs font-semibold text-slate-950 hover:bg-sky-400"
        >
          <RefreshCw className="h-3.5 w-3.5" /> Refresh Snapshot
        </button>
      </div>

      {bundle && (
        <div className="flex flex-wrap items-center gap-x-6 gap-y-2 rounded-md border border-emerald-500/30 bg-emerald-950/20 px-4 py-2.5 text-xs font-mono tabular-nums text-emerald-200">
          <span className="flex items-center gap-1.5 font-sans font-medium text-emerald-300">
            <ShieldCheck className="h-4 w-4" /> KPI Reconciliation:
          </span>
          <span>Orders: {bundle.kpiCheck.ordersTotal}</span>
          <span>Shipped: {bundle.kpiCheck.ordersShipped}</span>
          <span>Late: {bundle.kpiCheck.ordersLate}</span>
          <span>On-Time: {bundle.kpiCheck.onTimePct.toFixed(1)}%</span>
          <span>Units Shipped: {bundle.kpiCheck.unitsShippedTotal}</span>
        </div>
      )}

      {/* 7 CSV tables */}
      <div className="grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
        {EXPORT_TABLE_META.map((tbl) => {
          const count = bundle ? bundle[tbl.key].length : 0;
          return (
            <div
              key={tbl.key}
              className="flex flex-col justify-between rounded-md border border-[#223047] bg-[#101928] p-4"
            >
              <div>
                <div className="flex items-baseline justify-between gap-2">
                  <h3 className="text-sm font-semibold text-slate-100">{tbl.label}</h3>
                  <span className="font-mono text-[11px] tabular-nums text-slate-400">
                    {count.toLocaleString()} rows
                  </span>
                </div>
                <p className="mt-1 text-xs leading-relaxed text-slate-400">{tbl.description}</p>
              </div>
              <button
                disabled={!bundle}
                onClick={() => bundle && downloadExportTable(bundle, tbl.key)}
                className="mt-3 flex items-center justify-center gap-1.5 rounded border border-[#2a3b56] bg-[#142033] px-3 py-1.5 text-xs font-medium text-slate-100 hover:bg-[#1c2d47] disabled:opacity-40"
              >
                <Download className="h-3.5 w-3.5" /> {tbl.filename}
              </button>
            </div>
          );
        })}
      </div>

      {/* Data Dictionary */}
      <div className="overflow-hidden rounded-md border border-[#223047] bg-[#101928]">
        <div className="border-b border-[#1d2b40] px-4 py-2.5 text-sm font-semibold text-slate-100">
          Data Dictionary (Consistent IDs, Timestamps &amp; Run Metadata)
        </div>
        <div className="max-h-72 overflow-auto">
          <table className="w-full border-collapse text-left text-xs">
            <thead className="sticky top-0 bg-[#131e30] text-[11px] text-slate-400">
              <tr>
                <th className="px-3 py-2">Table</th>
                <th className="px-3 py-2">Column</th>
                <th className="px-3 py-2">Type</th>
                <th className="px-3 py-2">Description</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#1b273a]">
              {DATA_DICTIONARY.map((d) => (
                <tr key={`${d.table}-${d.column}`} className="hover:bg-[#152135]">
                  <td className="px-3 py-1.5 font-mono text-sky-300 whitespace-nowrap">{d.table}</td>
                  <td className="px-3 py-1.5 font-mono text-slate-200 whitespace-nowrap">{d.column}</td>
                  <td className="px-3 py-1.5 font-mono text-slate-400 whitespace-nowrap">{d.type}</td>
                  <td className="px-3 py-1.5 text-slate-300">{d.description}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Sample SQL Queries */}
      <div className="space-y-3 rounded-md border border-[#223047] bg-[#101928] p-4">
        <h3 className="text-sm font-semibold text-slate-100">Sample SQL Queries (Reproduce Dashboard KPIs)</h3>
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          {SAMPLE_SQL_QUERIES.map((q, idx) => (
            <div key={q.title} className="overflow-hidden rounded border border-[#1d2b40] bg-[#0b1320]">
              <div className="flex items-center justify-between border-b border-[#1d2b40] px-3 py-2 text-xs">
                <span className="font-medium text-slate-200">{q.title}</span>
                <button
                  onClick={() => handleCopySql(idx, q.sql)}
                  className="flex items-center gap-1 rounded border border-[#223047] px-2 py-0.5 text-[11px] text-slate-300 hover:bg-[#18263b]"
                >
                  {copiedIdx === idx ? <Check className="h-3 w-3 text-emerald-400" /> : <Copy className="h-3 w-3" />}
                  {copiedIdx === idx ? 'Copied' : 'Copy'}
                </button>
              </div>
              <pre className="overflow-x-auto p-3 font-mono text-[11px] leading-relaxed text-slate-300">
                {q.sql}
              </pre>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};
