import {
  DIAGNOSTIC_TEST_DEFS,
  EXPERIMENT_SEEDS_10,
  getExperimentStrategies,
  runComparisonSimulation,
  runDiagnosticTestById,
} from '../sim/diagnostics';
import {
  ComparisonRunResult,
  MetricStats,
  SimConfig,
  StrategyBundle,
  StrategyExperimentReport,
  StrategyExperimentStrategySummary,
} from '../sim/types';

let experimentCancelled = false;

function calcStats(
  values: number[],
  fifoValues: number[],
  lowerIsBetter: boolean,
  eps = 1e-4,
): MetricStats {
  const n = values.length;
  const mean = n > 0 ? values.reduce((a, b) => a + b, 0) / n : 0;
  const min = n > 0 ? Math.min(...values) : 0;
  const max = n > 0 ? Math.max(...values) : 0;
  let beats = 0;
  let ties = 0;
  let worse = 0;
  for (let i = 0; i < n; i++) {
    const diff = values[i] - (fifoValues[i] ?? values[i]);
    if (Math.abs(diff) <= eps) ties++;
    else if ((lowerIsBetter && diff < -eps) || (!lowerIsBetter && diff > eps)) beats++;
    else worse++;
  }
  return { mean, min, max, beatsFifoCount: beats, tiesFifoCount: ties, worseThanFifoCount: worse };
}

self.onmessage = async (ev: MessageEvent) => {
  const msg = ev.data as {
    type: string;
    payload?: {
      testIds?: string[];
      seed?: number;
      config?: SimConfig;
      bundles?: StrategyBundle[];
      ticks?: number;
      seeds?: number[];
      ticksPerRun?: number;
    };
  };

  if (msg.type === 'CANCEL_EXPERIMENT') {
    experimentCancelled = true;
    return;
  }

  if (msg.type === 'RUN_TESTS') {
    const ids = msg.payload?.testIds ?? DIAGNOSTIC_TEST_DEFS.map((d) => d.id);
    const seed = msg.payload?.seed ?? 133742;

    for (const id of ids) {
      if (id === 'sandbox_fallback') continue;

      const def = DIAGNOSTIC_TEST_DEFS.find((d) => d.id === id);
      self.postMessage({
        type: 'TEST_UPDATE',
        payload: {
          id,
          name: def?.name ?? id,
          description: def?.description ?? '',
          status: 'Running',
          expected: '',
          actual: 'Running…',
          durationMs: 0,
          seed,
        },
      });

      const res = await runDiagnosticTestById(id, seed);
      self.postMessage({ type: 'TEST_UPDATE', payload: res });
    }
    self.postMessage({ type: 'TESTS_DONE' });
  } else if (msg.type === 'RUN_COMPARISON') {
    const config = msg.payload?.config;
    const bundles = msg.payload?.bundles ?? [];
    const ticks = msg.payload?.ticks ?? 1400;
    if (!config || bundles.length === 0) return;

    const results = [];
    for (let i = 0; i < bundles.length; i++) {
      self.postMessage({
        type: 'COMPARISON_PROGRESS',
        payload: { index: i, total: bundles.length, name: bundles[i].name },
      });
      const r = runComparisonSimulation(config, bundles[i], ticks);
      results.push(r);
    }
    self.postMessage({ type: 'COMPARISON_DONE', payload: results });
  } else if (msg.type === 'RUN_EXPERIMENT_10') {
    experimentCancelled = false;
    const baseConfig = msg.payload?.config;
    const seeds = msg.payload?.seeds ?? EXPERIMENT_SEEDS_10;
    const ticksPerRun = msg.payload?.ticksPerRun ?? 900;
    if (!baseConfig) return;

    const t0 = performance.now();
    const strategies = getExperimentStrategies();
    const runsByStrategy: ComparisonRunResult[][] = strategies.map(() => []);
    const total = seeds.length * strategies.length;
    let done = 0;

    for (let si = 0; si < seeds.length; si++) {
      const seed = seeds[si];
      for (let bi = 0; bi < strategies.length; bi++) {
        // Yield briefly so CANCEL_EXPERIMENT message can be processed
        await new Promise((res) => setTimeout(res, 0));
        if (experimentCancelled) {
          self.postMessage({
            type: 'EXPERIMENT_CANCELLED',
            payload: { done, total },
          });
          return;
        }
        const strat = strategies[bi];
        self.postMessage({
          type: 'EXPERIMENT_PROGRESS',
          payload: { done, total, seed, strategyName: strat.name },
        });
        const r = runComparisonSimulation({ ...baseConfig, seed }, strat, ticksPerRun);
        runsByStrategy[bi].push(r);
        done++;
      }
    }

    const fifoRuns = runsByStrategy[0] ?? [];
    const summaries: StrategyExperimentStrategySummary[] = strategies.map((strat, bi) => {
      const runs = runsByStrategy[bi] ?? [];
      return {
        strategyId: strat.id,
        strategyName: strat.name,
        runs,
        avgRackTripSec: calcStats(runs.map((r) => r.avgRackTripSec), fifoRuns.map((r) => r.avgRackTripSec), true, 0.05),
        p95RackTripSec: calcStats(runs.map((r) => r.p95RackTripSec), fifoRuns.map((r) => r.p95RackTripSec), true, 0.05),
        onTimePct: calcStats(runs.map((r) => r.onTimePct), fifoRuns.map((r) => r.onTimePct), false, 0.05),
        shippedPerHour: calcStats(runs.map((r) => r.shippedPerHour), fifoRuns.map((r) => r.shippedPerHour), false, 0.5),
        totalDistanceCells: calcStats(runs.map((r) => r.totalDistanceCells ?? 0), fifoRuns.map((r) => r.totalDistanceCells ?? 0), true, 1),
      };
    });

    const report: StrategyExperimentReport = {
      runId: `EXP-${baseConfig.scenarioId.toUpperCase()}-${seeds.length}S-${Date.now().toString(36).slice(-5)}`,
      scenarioId: baseConfig.scenarioId,
      seeds,
      ticksPerRun,
      simDurationSec: ticksPerRun * baseConfig.tickSeconds,
      completedAtIso: new Date().toISOString(),
      elapsedTotalMs: performance.now() - t0,
      robotCount: baseConfig.robotCount,
      orderArrivalRatePerMin: baseConfig.orderArrivalRatePerMin,
      sameDayShare: baseConfig.sameDayShare,
      expeditedShare: baseConfig.expeditedShare,
      summaries,
    };
    self.postMessage({ type: 'EXPERIMENT_DONE', payload: report });
  }
};
