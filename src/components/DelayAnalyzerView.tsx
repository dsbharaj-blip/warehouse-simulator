import React, { useMemo, useState } from 'react';
import { RefreshCw, ShieldCheck, AlertTriangle } from 'lucide-react';
import { DelayAnalysisResult, DelayCauseKey } from '../sim/types';
import { fmtDuration } from '../utils/format';

const CAUSE_COLORS: Record<DelayCauseKey, string> = {
  waitRobotSec: '#f59e0b',
  travelSec: '#38bdf8',
  congestionSec: '#fb923c',
  queueSec: '#a78bfa',
  handlingSec: '#22c55e',
  chargingSec: '#06b6d4',
  faultSec: '#ef4444',
};

export const DelayAnalyzerView: React.FC<{
  analysis: DelayAnalysisResult | null;
  onRefresh: () => void;
  onInspectEntity: (kind: 'rack' | 'robot' | 'station', id: string) => void;
}> = ({ analysis, onRefresh, onInspectEntity }) => {
  const [filterCause, setFilterCause] = useState<'all' | DelayCauseKey>('all');
  const [onlyLate, setOnlyLate] = useState(false);

  const filteredRows = useMemo(() => {
    if (!analysis) return [];
    return analysis.rows.filter((r) => {
      if (onlyLate && !r.late) return false;
      if (filterCause !== 'all' && r.topCause !== filterCause) return false;
      return true;
    });
  }, [analysis, filterCause, onlyLate]);

  if (!analysis || analysis.totalTripsAnalyzed === 0) {
    return (
      <div className="space-y-4">
        <div className="flex items-center justify-between rounded-md border border-[#223047] bg-[#101928] p-4">
          <div>
            <h2 className="text-sm font-semibold text-slate-100">Delay Analyzer</h2>
            <p className="mt-0.5 text-xs text-slate-400">
              Splits late or slow rack trips into 7 additive components summing strictly to total time.
            </p>
          </div>
          <button
            onClick={onRefresh}
            className="flex items-center gap-1.5 rounded border border-[#223047] bg-[#152236] px-3 py-1.5 text-xs text-slate-200 hover:bg-[#1d2e48]"
          >
            <RefreshCw className="h-3.5 w-3.5" /> Refresh
          </button>
        </div>
        <div className="rounded-md border border-[#223047] bg-[#101928] p-8 text-center text-xs text-slate-400">
          Waiting for completed rack trips to decompose. Let the simulation run a few minutes (or switch speed to 20×).
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {/* Header & balance check */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-[#223047] bg-[#101928] px-4 py-3">
        <div>
          <h2 className="text-sm font-semibold text-slate-100">Delay Analyzer (7-Part Additive Decomposition)</h2>
          <p className="mt-0.5 text-xs text-slate-400">
            Analyzed {analysis.totalTripsAnalyzed} completed trips · {analysis.lateOrSlowCount} late/slow trips · Median {fmtDuration(analysis.medianTotalSec)} · P90 {fmtDuration(analysis.p90TotalSec)}
          </p>
        </div>
        <div className="flex items-center gap-3">
          <span
            className={`flex items-center gap-1.5 text-xs font-medium ${
              analysis.allBalanced ? 'text-emerald-400' : 'text-red-400'
            }`}
          >
            {analysis.allBalanced ? (
              <ShieldCheck className="h-4 w-4" />
            ) : (
              <AlertTriangle className="h-4 w-4" />
            )}
            {analysis.allBalanced
              ? `Parts sum = total (max diff ${analysis.maxRoundingDiffSec.toFixed(4)}s)`
              : `Rounding drift ${analysis.maxRoundingDiffSec.toFixed(3)}s`}
          </span>
          <button
            onClick={onRefresh}
            className="flex items-center gap-1.5 rounded border border-[#223047] bg-[#152236] px-3 py-1.5 text-xs text-slate-200 hover:bg-[#1d2e48]"
          >
            <RefreshCw className="h-3.5 w-3.5" /> Refresh
          </button>
        </div>
      </div>

      {/* Ranked Causes */}
      <div className="rounded-md border border-[#223047] bg-[#101928] p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-sm font-semibold text-slate-100">Ranked Delay Causes Across Late &amp; Slow Trips</h3>
          <div className="flex items-center gap-2 text-xs">
            <label className="flex items-center gap-1.5 text-slate-300 cursor-pointer">
              <input
                type="checkbox"
                checked={onlyLate}
                onChange={(e) => setOnlyLate(e.target.checked)}
                className="accent-sky-400"
              />
              Late orders only
            </label>
          </div>
        </div>

        <div className="space-y-2.5">
          {analysis.ranks.map((rk, i) => (
            <button
              key={rk.key}
              onClick={() => setFilterCause((cur) => (cur === rk.key ? 'all' : rk.key))}
              className={`w-full rounded border px-3 py-2 text-left transition-colors ${
                filterCause === rk.key
                  ? 'border-sky-500/70 bg-sky-500/10'
                  : 'border-[#1d2b40] bg-[#0b1320] hover:border-[#2e4363]'
              }`}
            >
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <div className="flex items-center gap-2">
                  <span className="font-mono text-slate-500">#{i + 1}</span>
                  <span
                    className="inline-block h-2.5 w-2.5 rounded-xs shrink-0"
                    style={{ backgroundColor: CAUSE_COLORS[rk.key] }}
                    aria-hidden="true"
                  />
                  <span className="font-medium text-slate-100">{rk.label}</span>
                  <span className="text-[11px] text-slate-400">({rk.tripCount} trips)</span>
                </div>
                <div className="font-mono tabular-nums text-slate-200">
                  {rk.sharePct.toFixed(1)}% · avg {fmtDuration(rk.avgSec)}
                </div>
              </div>
              <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-xs bg-[#182334]">
                <div
                  className="h-full"
                  style={{ width: `${Math.max(0.5, rk.sharePct)}%`, backgroundColor: CAUSE_COLORS[rk.key] }}
                />
              </div>
              <div className="mt-1 text-[11px] text-sky-300/90">
                Action: {rk.suggestedAction}
              </div>
            </button>
          ))}
        </div>
      </div>

      {/* Trip-level breakdown table with entity links */}
      <div className="rounded-md border border-[#223047] bg-[#101928] overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#1d2b40] px-4 py-2.5">
          <h3 className="text-sm font-semibold text-slate-100">
            Trip Breakdown ({filteredRows.length} shown{filterCause !== 'all' ? ` · filtered by ${filterCause}` : ''})
          </h3>
          {filterCause !== 'all' && (
            <button
              onClick={() => setFilterCause('all')}
              className="text-xs text-sky-300 hover:underline"
            >
              Clear filter
            </button>
          )}
        </div>
        <div className="max-h-96 overflow-auto">
          <table className="w-full border-collapse text-left text-xs">
            <thead className="sticky top-0 bg-[#131e30] text-[11px] text-slate-400">
              <tr>
                <th className="px-3 py-2">Trip &amp; Entities</th>
                <th className="px-3 py-2">Top Cause</th>
                <th className="px-3 py-2">Stacked Share</th>
                <th className="px-2 py-2 text-right">Wait</th>
                <th className="px-2 py-2 text-right">Travel</th>
                <th className="px-2 py-2 text-right">Cong.</th>
                <th className="px-2 py-2 text-right">Queue</th>
                <th className="px-2 py-2 text-right">Handle</th>
                <th className="px-2 py-2 text-right">Chg</th>
                <th className="px-2 py-2 text-right">Fault</th>
                <th className="px-3 py-2 text-right">Total</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#1b273a] font-mono tabular-nums">
              {filteredRows.map((row) => {
                const den = Math.max(0.01, row.totalSec);
                const segs: { key: DelayCauseKey; val: number }[] = [
                  { key: 'waitRobotSec', val: row.waitRobotSec },
                  { key: 'travelSec', val: row.travelSec },
                  { key: 'congestionSec', val: row.congestionSec },
                  { key: 'queueSec', val: row.queueSec },
                  { key: 'handlingSec', val: row.handlingSec },
                  { key: 'chargingSec', val: row.chargingSec },
                  { key: 'faultSec', val: row.faultSec },
                ];
                return (
                  <tr key={row.tripId} className="hover:bg-[#152135]">
                    <td className="px-3 py-2">
                      <div className="flex flex-wrap items-center gap-1.5 font-sans">
                        <button
                          onClick={() => onInspectEntity('rack', row.rackId)}
                          className="font-mono text-sky-300 hover:underline"
                        >
                          {row.rackId}
                        </button>
                        {row.robotId && (
                          <button
                            onClick={() => onInspectEntity('robot', row.robotId!)}
                            className="font-mono text-slate-300 hover:underline"
                          >
                            {row.robotId}
                          </button>
                        )}
                        {row.stationId && (
                          <button
                            onClick={() => onInspectEntity('station', row.stationId!)}
                            className="font-mono text-purple-300 hover:underline"
                          >
                            {row.stationId}
                          </button>
                        )}
                        {row.late && (
                          <span className="text-[10px] font-semibold text-red-400">LATE</span>
                        )}
                      </div>
                      <div className="text-[10px] font-sans text-slate-400">{row.suggestedAction}</div>
                    </td>
                    <td className="px-3 py-2 font-sans text-slate-200 whitespace-nowrap">
                      <span
                        className="mr-1.5 inline-block h-2 w-2 rounded-xs"
                        style={{ backgroundColor: CAUSE_COLORS[row.topCause] }}
                        aria-hidden="true"
                      />
                      {row.topCauseLabel}
                    </td>
                    <td className="px-3 py-2">
                      <div className="flex h-2.5 w-28 overflow-hidden rounded-xs bg-[#182334]">
                        {segs.map((sg) =>
                          sg.val > 0.01 ? (
                            <div
                              key={sg.key}
                              style={{
                                width: `${(sg.val / den) * 100}%`,
                                backgroundColor: CAUSE_COLORS[sg.key],
                              }}
                              title={`${sg.key}: ${sg.val.toFixed(1)}s`}
                            />
                          ) : null,
                        )}
                      </div>
                    </td>
                    <td className="px-2 py-2 text-right text-slate-300">{row.waitRobotSec.toFixed(1)}</td>
                    <td className="px-2 py-2 text-right text-slate-300">{row.travelSec.toFixed(1)}</td>
                    <td className="px-2 py-2 text-right text-slate-300">{row.congestionSec.toFixed(1)}</td>
                    <td className="px-2 py-2 text-right text-slate-300">{row.queueSec.toFixed(1)}</td>
                    <td className="px-2 py-2 text-right text-slate-300">{row.handlingSec.toFixed(1)}</td>
                    <td className="px-2 py-2 text-right text-slate-300">{row.chargingSec.toFixed(1)}</td>
                    <td className="px-2 py-2 text-right text-slate-300">{row.faultSec.toFixed(1)}</td>
                    <td className="px-3 py-2 text-right font-semibold text-slate-100">{row.totalSec.toFixed(1)}s</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
