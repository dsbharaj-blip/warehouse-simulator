import {
  DIAGNOSTIC_TEST_DEFS,
  EXPERIMENT_SEEDS_10,
  buildExperimentReport,
  getExperimentStrategies,
  runComparisonSimulation,
  runDiagnosticTestById,
} from '../sim/diagnostics';
import {
  ComparisonRunResult,
  SimConfig,
  StrategyBundle,
} from '../sim/types';

let experimentCancelled = false;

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
      warmupTicks?: number;
      label?: string;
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
    const ticksPerRun = msg.payload?.ticksPerRun ?? 3600;
    const warmupTicks = msg.payload?.warmupTicks ?? 0;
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
        const r = runComparisonSimulation(
          { ...baseConfig, seed },
          strat,
          ticksPerRun,
          warmupTicks,
        );
        runsByStrategy[bi].push(r);
        done++;
      }
    }

    const report = buildExperimentReport({
      baseConfig,
      seeds,
      ticksPerRun,
      warmupTicks,
      label: msg.payload?.label,
      runsByStrategy,
      strategies,
      elapsedTotalMs: performance.now() - t0,
    });
    self.postMessage({ type: 'EXPERIMENT_DONE', payload: report });
  }
};
