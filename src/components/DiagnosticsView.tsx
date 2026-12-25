import React from 'react';
import { Download, Play, ShieldAlert, ShieldCheck } from 'lucide-react';
import { DashboardSummary, HealthStatus, TestCaseResult } from '../sim/types';
import { downloadJson, fmtNum } from '../utils/format';

export const DiagnosticsView: React.FC<{
  health: HealthStatus;
  fps: number;
  summary: DashboardSummary | null;
  testResults: TestCaseResult[];
  testsRunning: boolean;
  errorLog: string[];
  onRunFullTests: () => void;
  onRunQuickTests: () => void;
}> = ({
  health,
  fps,
  summary,
  testResults,
  testsRunning,
  errorLog,
  onRunFullTests,
  onRunQuickTests,
}) => {
  // Chrome/Edge memory API where supported
  const perfMem = (performance as unknown as { memory?: { usedJSHeapSize: number; jsHeapSizeLimit: number } }).memory;
  const memLabel = perfMem
    ? `${(perfMem.usedJSHeapSize / 1048576).toFixed(0)} / ${(perfMem.jsHeapSizeLimit / 1048576).toFixed(0)} MB`
    : 'Not exposed by browser';

  const passCount = testResults.filter((t) => t.status === 'Pass').length;
  const failCount = testResults.filter((t) => t.status === 'Fail').length;

  const handleExportReport = () => {
    downloadJson('warehouse-diagnostics-report.json', {
      generatedAt: new Date().toISOString(),
      health,
      liveMetrics: {
        fps,
        avgTickMs: summary?.tickMsAvg ?? 0,
        lastTickMs: summary?.tickMsLast ?? 0,
        simLagMs: summary?.simLagMs ?? 0,
        memory: memLabel,
        stuckRobots: summary?.stuckRobotCount ?? 0,
        deadlocks: summary?.deadlockCount ?? 0,
        collisions: (summary?.collisionCount ?? 0) + (summary?.swapCollisionCount ?? 0),
        inventoryBalanced: summary?.inventory.balanced ?? true,
        inventoryDiscrepancy: summary?.inventory.discrepancy ?? 0,
        workerRestarts: summary?.workerRestartCount ?? 0,
      },
      tests: testResults,
      errorLog,
    });
  };

  return (
    <div className="space-y-5">
      {/* Header status banner */}
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-md border border-[#223047] bg-[#101928] p-4">
        <div className="flex items-center gap-3">
          {health === 'Healthy' ? (
            <ShieldCheck className="h-7 w-7 text-emerald-400" />
          ) : (
            <ShieldAlert className={`h-7 w-7 ${health === 'Failing' ? 'text-red-400' : 'text-amber-400'}`} />
          )}
          <div>
            <div className="text-sm font-semibold text-slate-100">
              System Status:{' '}
              <span
                className={
                  health === 'Healthy'
                    ? 'text-emerald-400'
                    : health === 'Warning'
                      ? 'text-amber-400'
                      : 'text-red-400'
                }
              >
                {health}
              </span>
            </div>
            <div className="text-xs text-slate-400">
              {passCount} passed · {failCount} failed · {testResults.length} total checks (run in an isolated worker copy)
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            disabled={testsRunning}
            onClick={onRunQuickTests}
            className="rounded border border-[#223047] bg-[#162337] px-3 py-1.5 text-xs text-slate-200 hover:bg-[#1f304a] disabled:opacity-50"
          >
            Run Quick Self-Test
          </button>
          <button
            disabled={testsRunning}
            onClick={onRunFullTests}
            className="flex items-center gap-1.5 rounded bg-sky-500 px-3.5 py-1.5 text-xs font-semibold text-slate-950 hover:bg-sky-400 disabled:opacity-50"
          >
            <Play className="h-3.5 w-3.5" />
            {testsRunning ? 'Running Tests…' : 'Run Full Tests'}
          </button>
          <button
            onClick={handleExportReport}
            className="flex items-center gap-1.5 rounded border border-[#223047] bg-[#162337] px-3 py-1.5 text-xs text-slate-200 hover:bg-[#1f304a]"
          >
            <Download className="h-3.5 w-3.5" /> Export JSON
          </button>
        </div>
      </div>

      {/* Live Health Metrics */}
      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 lg:grid-cols-5">
        {[
          { label: 'Frame Rate', value: `${fps} fps`, warn: fps > 0 && fps < 30 },
          { label: 'Engine Tick (Avg)', value: `${(summary?.tickMsAvg ?? 0).toFixed(2)} ms`, warn: (summary?.tickMsAvg ?? 0) > 25 },
          { label: 'Simulation Lag', value: `${(summary?.simLagMs ?? 0).toFixed(1)} ms`, warn: (summary?.simLagMs ?? 0) > 50 },
          { label: 'Heap Memory', value: memLabel, warn: false },
          { label: 'Inventory Balance', value: summary?.inventory.balanced ? 'Balanced' : `Diff ${summary?.inventory.discrepancy ?? 0}`, warn: !(summary?.inventory.balanced ?? true) },
          { label: 'Stuck Robots', value: fmtNum(summary?.stuckRobotCount ?? 0), warn: (summary?.stuckRobotCount ?? 0) > 0 },
          { label: 'Deadlocks Recovered', value: fmtNum(summary?.deadlockCount ?? 0), warn: false },
          { label: 'Collisions / Swaps', value: fmtNum((summary?.collisionCount ?? 0) + (summary?.swapCollisionCount ?? 0)), warn: ((summary?.collisionCount ?? 0) + (summary?.swapCollisionCount ?? 0)) > 0 },
          { label: 'Strategy Fallbacks', value: fmtNum(summary?.strategyFallbackCount ?? 0), warn: (summary?.strategyFallbackCount ?? 0) > 0 },
          { label: 'Worker Restarts', value: fmtNum(summary?.workerRestartCount ?? 0), warn: (summary?.workerRestartCount ?? 0) > 0 },
        ].map((m) => (
          <div key={m.label} className="rounded-md border border-[#223047] bg-[#101928] px-3.5 py-2.5">
            <div className="text-[11px] text-slate-400">{m.label}</div>
            <div className={`mt-1 font-mono text-sm font-semibold tabular-nums ${m.warn ? 'text-amber-400' : 'text-slate-100'}`}>
              {m.value}
            </div>
          </div>
        ))}
      </div>

      {/* Automated Verification Suite Table */}
      <div className="overflow-hidden rounded-md border border-[#223047] bg-[#101928]">
        <div className="border-b border-[#1d2b40] px-4 py-2.5 text-sm font-semibold text-slate-100">
          Automated Verification Suite (Isolated Test Worker)
        </div>
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-left text-xs">
            <thead className="border-b border-[#223047] bg-[#131e30] text-[11px] text-slate-400">
              <tr>
                <th className="px-3 py-2.5">Test</th>
                <th className="px-3 py-2.5">Status</th>
                <th className="px-3 py-2.5">Expected</th>
                <th className="px-3 py-2.5">Actual</th>
                <th className="px-3 py-2.5 text-right">Duration</th>
                <th className="px-3 py-2.5 text-right">Seed</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#1b273a]">
              {testResults.map((t) => (
                <tr key={t.id} className="align-top hover:bg-[#152135]">
                  <td className="px-3 py-2.5">
                    <div className="font-medium text-slate-100">{t.name}</div>
                    <div className="mt-0.5 text-[11px] text-slate-400">{t.description}</div>
                    {t.details && (
                      <div className="mt-1 whitespace-pre-wrap font-mono text-[10px] text-slate-400">
                        {t.details}
                      </div>
                    )}
                    {t.error && (
                      <div className="mt-1 font-mono text-[10px] text-red-400">
                        Error: {t.error}
                      </div>
                    )}
                  </td>
                  <td
                    className={`px-3 py-2.5 font-semibold whitespace-nowrap ${
                      t.status === 'Pass'
                        ? 'text-emerald-400'
                        : t.status === 'Fail'
                          ? 'text-red-400'
                          : t.status === 'Running'
                            ? 'text-sky-400'
                            : 'text-slate-500'
                    }`}
                  >
                    {t.status}
                  </td>
                  <td className="px-3 py-2.5 text-[11px] text-slate-300">{t.expected || '—'}</td>
                  <td className="px-3 py-2.5 font-mono text-[11px] text-slate-200">{t.actual || '—'}</td>
                  <td className="px-3 py-2.5 text-right font-mono tabular-nums text-slate-300">
                    {t.durationMs > 0 ? `${t.durationMs.toFixed(0)} ms` : '—'}
                  </td>
                  <td className="px-3 py-2.5 text-right font-mono tabular-nums text-slate-400">
                    {t.seed}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Traced Item Lifecycle + Error Log */}
      <div className="grid grid-cols-1 gap-5 xl:grid-cols-2">
        <div className="rounded-md border border-[#223047] bg-[#101928] p-4">
          <h3 className="text-sm font-semibold text-slate-100">Live Traced Unit Lifecycle</h3>
          <div className="mt-2.5 space-y-1.5 font-mono text-[11px]">
            {(summary?.tracedFlow.stages ?? []).map((st, idx) => (
              <div key={idx} className="flex gap-2 rounded border border-[#1d2b40] bg-[#0b1320] px-2.5 py-1.5">
                <span className="shrink-0 tabular-nums text-slate-500">{st.simTimeSec.toFixed(1)}s</span>
                <span className="shrink-0 text-sky-400">{st.stage}</span>
                <span className="text-slate-300">{st.detail}</span>
              </div>
            ))}
            {(summary?.tracedFlow.stages.length ?? 0) === 0 && (
              <div className="text-xs text-slate-500">Waiting for traced inbound shipment…</div>
            )}
          </div>
        </div>

        <div className="rounded-md border border-[#223047] bg-[#101928] p-4">
          <h3 className="text-sm font-semibold text-slate-100">Worker &amp; Runtime Error Log</h3>
          <div className="mt-2.5 max-h-52 space-y-1 overflow-y-auto rounded border border-[#1d2b40] bg-[#0b1320] p-3 font-mono text-[11px]">
            {errorLog.length > 0 ? (
              errorLog.map((line, i) => (
                <div key={i} className="text-amber-300">{line}</div>
              ))
            ) : (
              <div className="text-emerald-400/80">No worker errors or runtime faults recorded.</div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
