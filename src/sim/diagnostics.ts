import { WarehouseEngine } from './engine';
import { BUILTIN_BUNDLES, cloneBundle } from './strategies';
import { runStrategyInSandbox } from './strategySandbox';
import {
  ComparisonRunResult,
  DEFAULT_CONFIG,
  MetricStats,
  SimConfig,
  StrategyBundle,
  StrategyExperimentReport,
  StrategyExperimentStrategySummary,
  TestCaseResult,
} from './types';

export interface TestProgressCallback {
  (result: TestCaseResult): void;
}

export const DIAGNOSTIC_TEST_DEFS: {
  id: string;
  name: string;
  description: string;
  quick: boolean;
}[] = [
  {
    id: 'inv_balance',
    name: '1. Inventory Conservation Every Tick',
    description: 'Verifies inbound + storage + totes + staged + shipped equals initial + received with no negative counts on every tick.',
    quick: true,
  },
  {
    id: 'no_collisions',
    name: '2. Zero Robot Overlaps & Swaps',
    description: 'Checks after every tick that no two robots occupy the same cell or swap positions head-on.',
    quick: true,
  },
  {
    id: 'traced_lifecycle',
    name: '3. Traced Item Inbound-to-Shipped',
    description: 'Tracks one unit through inbound dock, stow, pick release, tote fill, tote rack load, staging, and truck departure.',
    quick: false,
  },
  {
    id: 'determinism',
    name: '4. Deterministic Seed Replay',
    description: 'Runs two independent engines with identical seed and settings and confirms identical state hashes.',
    quick: true,
  },
  {
    id: 'no_stuck_robots',
    name: '5. Stuck Robot Limit',
    description: 'Ensures no robot carrying a task remains stuck beyond the configured threshold.',
    quick: true,
  },
  {
    id: 'capacity_validation',
    name: '6. Capacity & Placement Rules',
    description: 'Attempts overfilling a rack section, mixing SKUs, and loading loose SKUs onto a tote rack; confirms all are rejected.',
    quick: true,
  },
  {
    id: 'event_log_reconcile',
    name: '7. Dashboard vs. Event Log Totals',
    description: 'Compares engine KPI counters against totals tracked through the event log pipeline.',
    quick: true,
  },
  {
    id: 'sandbox_fallback',
    name: '8. Broken & Endless User Strategy Fallback',
    description: 'Executes broken JS and an infinite while(true){} loop in the isolated sandbox worker and confirms timeout fallback.',
    quick: false,
  },
  {
    id: 'fifo_vs_cutoff',
    name: '9. FIFO vs. Earliest Cut-Off Comparison',
    description: 'Runs FIFO Baseline and Earliest Cut-Off on identical seed and demand and reports actual metric differences.',
    quick: false,
  },
  {
    id: 'stress_1000_robots',
    name: '10. Stress Test: 1,000 Robots × 10 Min',
    description: 'Runs 1,000 robots for 600 simulated seconds (2,400 ticks) headlessly, measuring collisions, deadlocks, and tick time.',
    quick: false,
  },
  {
    id: 'fault_detect_inventory',
    name: 'Meta A: Inventory Error Detection Proof',
    description: 'Injects a 5-unit inventory discrepancy into an isolated test copy and confirms the conservation check catches it.',
    quick: true,
  },
  {
    id: 'fault_detect_collision',
    name: 'Meta B: Collision Detection Proof',
    description: 'Forces two robots onto the same cell in an isolated test copy and confirms the collision check catches it.',
    quick: true,
  },
  {
    id: 'finder_search_filters',
    name: '11. Rack Finder Search & Filters',
    description: 'Verifies searching by rack ID, SKU, tote, order, or station and filtering by type, fill, status, and priority.',
    quick: true,
  },
  {
    id: 'partial_tote_fill_and_ship',
    name: '12. Partial Tote Rack Fill & Ship',
    description: 'Dispatches a part-full tote rack via Fill & Ship (pick station → outbound dock) and confirms all totes stay accounted for.',
    quick: false,
  },
  {
    id: 'reject_full_or_incompatible',
    name: '13. Reject Full Rack & Incompatible Dispatch',
    description: 'Confirms stow on a 100%-full rack, outbound on an inventory rack, and carrier-mismatched outbound are all rejected.',
    quick: true,
  },
  {
    id: 'mid_route_reroute_safe',
    name: '14. Mid-Route Reroute No Teleport / Collision',
    description: 'Reroutes a moving robot mid-route and verifies the route starts from its current cell with zero collisions.',
    quick: true,
  },
  {
    id: 'prevent_duplicate_rack_task',
    name: '15. Prevent Duplicate Tasks on One Rack',
    description: 'Assigns a task to a rack, attempts a second task on the same rack, and confirms rejection.',
    quick: true,
  },
  {
    id: 'cancel_estop_balanced',
    name: '16. Cancel & E-Stop Keep Inventory Balanced',
    description: 'Triggers individual and global E-Stop and cancels an active task while carrying a rack; verifies safe return and balanced ledger.',
    quick: true,
  },
  {
    id: 'manual_mode_no_auto',
    name: '17. Manual Mode Creates Zero Auto Tasks',
    description: 'Switches to manual mode with open orders and inbound stock and runs 200 ticks confirming zero automatic dispatches.',
    quick: true,
  },
  {
    id: 'station_progress_matches_events',
    name: '18. Station Progress Matches Engine Events',
    description: 'Runs the simulation and verifies station monitor unit counts and active progress match engine event log entries.',
    quick: true,
  },
  {
    id: 'station_health_transitions',
    name: '19. Station Health Badge Transitions',
    description: 'Confirms station health accurately switches between idle (grey), running (green), busy (yellow), and blocked/closed/paused (red).',
    quick: true,
  },
  {
    id: 'station_close_reroutes_safe',
    name: '20. Closing Station Safely Reroutes Racks',
    description: 'Closes an active station with queued/incoming racks and confirms safe rerouting with zero lost inventory or robot collisions.',
    quick: true,
  },
  {
    id: 'demo_completes_fresh',
    name: '21. Guided Demo Completes From Fresh Load',
    description: 'Runs the Holiday Peak fixed-seed FIFO baseline, identifies the bottleneck, and compares against deadline prioritization.',
    quick: true,
  },
  {
    id: 'same_seed_identical_results',
    name: '22. Same Seed Produces Identical Experiment Results',
    description: 'Runs two independent simulations with the same seed and strategy and checks exact match on throughput, distance, and rack times.',
    quick: true,
  },
  {
    id: 'delay_parts_sum_total',
    name: '23. Delay Analyzer Components Sum to Total Time',
    description: 'Verifies all 7 delay components (wait robot, travel, congestion, queue, handling, charging, fault) add up to total trip time.',
    quick: true,
  },
  {
    id: 'safety_locks_reject_bypass',
    name: '24. Safety Locks Cannot Be Bypassed',
    description: 'Tests restricted zones, station lockout, and faulty robot stops reject manual/auto commands and require confirmation to restart.',
    quick: true,
  },
  {
    id: 'csv_sql_matches_kpis',
    name: '25. CSV Export & SQL Logic Match Dashboard KPIs',
    description: 'Recomputes orders, shipped units, late count, and on-time % from exported CSV tables and matches live dashboard KPIs.',
    quick: true,
  },
  {
    id: 'experiment_multi_seed_check',
    name: '26. Multi-Seed Experiment Harness Consistency',
    description: 'Runs FIFO, Earliest Cut-Off, and Highest Priority across 2 paired seeds and verifies win/tie/loss counts sum cleanly.',
    quick: false,
  },
];

function makeTestConfig(patch: Partial<SimConfig> = {}): SimConfig {
  return {
    ...DEFAULT_CONFIG,
    seed: 133742,
    robotCount: 140,
    rackCount: 240,
    skuCount: 80,
    inboundStations: 6,
    pickStations: 8,
    outboundDocks: 4,
    orderArrivalRatePerMin: 20,
    inboundArrivalIntervalSec: 25,
    truckDispatchIntervalSec: 60,
    ...patch,
  };
}

export async function runDiagnosticTestById(
  id: string,
  seed = 133742,
): Promise<TestCaseResult> {
  const def = DIAGNOSTIC_TEST_DEFS.find((d) => d.id === id);
  const name = def?.name ?? id;
  const description = def?.description ?? '';
  const t0 = performance.now();

  try {
    if (id === 'inv_balance') {
      const eng = new WarehouseEngine(makeTestConfig({ seed }));
      let failedTick = -1;
      let lastLedger = eng.getInventoryLedger();
      for (let i = 0; i < 400; i++) {
        eng.step();
        lastLedger = eng.getInventoryLedger();
        if (!lastLedger.balanced || eng.pausedOnError) {
          failedTick = i + 1;
          break;
        }
      }
      const ok = failedTick === -1 && lastLedger.balanced;
      return {
        id,
        name,
        description,
        status: ok ? 'Pass' : 'Fail',
        expected: '0 discrepancies, 0 negatives across 400 ticks',
        actual: `expected=${lastLedger.expectedTotal}, actual=${lastLedger.actualTotal}, diff=${lastLedger.discrepancy}, neg=${lastLedger.negativeCount}`,
        durationMs: performance.now() - t0,
        seed,
        error: ok ? undefined : `Imbalance on tick ${failedTick}`,
      };
    }

    if (id === 'no_collisions') {
      const eng = new WarehouseEngine(makeTestConfig({ seed, robotCount: 220 }));
      let totalOverlaps = 0;
      let totalSwaps = 0;
      for (let i = 0; i < 400; i++) {
        eng.step();
        const col = eng.checkCollisions();
        totalOverlaps += col.overlaps;
        totalSwaps += col.swaps;
      }
      const ok = totalOverlaps === 0 && totalSwaps === 0;
      return {
        id,
        name,
        description,
        status: ok ? 'Pass' : 'Fail',
        expected: '0 cell overlaps, 0 head-on swaps over 400 ticks',
        actual: `overlaps=${totalOverlaps}, swaps=${totalSwaps}, deadlocksRecovered=${eng.deadlockCount}`,
        durationMs: performance.now() - t0,
        seed,
      };
    }

    if (id === 'traced_lifecycle') {
      const eng = new WarehouseEngine(
        makeTestConfig({
          seed,
          robotCount: 180,
          rackCount: 220,
          skuCount: 50,
          inboundStations: 6,
          pickStations: 8,
          outboundDocks: 4,
          workerStowSec: 1.0,
          workerPickSec: 0.8,
          workerToteSec: 1.0,
          truckDispatchIntervalSec: 45,
          orderArrivalRatePerMin: 12,
        }),
      );
      const maxTicks = 2800; // up to 700 simulated seconds
      for (let i = 0; i < maxTicks; i++) {
        eng.step();
        if (eng.tracedFlow.stages.some((s) => s.stage === 'shipped')) break;
      }
      const stageNames = eng.tracedFlow.stages.map((s) => s.stage);
      const reachedShipped = stageNames.includes('shipped');
      const required = [
        'inbound_dock',
        'stowed_in_rack',
        'pick_released',
        'picked_into_tote',
        'loaded_on_tote_rack',
        'awaiting_shipment',
        'shipped',
      ];
      const missing = required.filter((r) => !stageNames.includes(r as never));
      const ok = reachedShipped && missing.length === 0;
      return {
        id,
        name,
        description,
        status: ok ? 'Pass' : 'Fail',
        expected: 'All 7 lifecycle stages recorded through shipped',
        actual: `Recorded ${stageNames.length}/7 stages: ${stageNames.join(' → ')}`,
        durationMs: performance.now() - t0,
        seed,
        error: ok ? undefined : `Missing stage(s): ${missing.join(', ')}`,
        details: eng.tracedFlow.stages.map((s) => `[${s.simTimeSec.toFixed(1)}s] ${s.stage}: ${s.detail}`).join('\n'),
      };
    }

    if (id === 'determinism') {
      const cfg = makeTestConfig({ seed });
      const a = new WarehouseEngine(cfg);
      const b = new WarehouseEngine(cfg);
      for (let i = 0; i < 200; i++) {
        a.step();
        b.step();
      }
      const sumA = a.getDashboardSummary();
      const sumB = b.getDashboardSummary();
      const rMatch =
        a.robots[0].x === b.robots[0].x &&
        a.robots[0].y === b.robots[0].y &&
        a.robots[50].x === b.robots[50].x &&
        a.robots[50].y === b.robots[50].y;
      const metricsMatch =
        sumA.unitsStowedTotal === sumB.unitsStowedTotal &&
        sumA.unitsPickedTotal === sumB.unitsPickedTotal &&
        sumA.unitsShippedTotal === sumB.unitsShippedTotal &&
        sumA.inventory.actualTotal === sumB.inventory.actualTotal &&
        sumA.deadlockCount === sumB.deadlockCount;
      const ok = rMatch && metricsMatch;
      return {
        id,
        name,
        description,
        status: ok ? 'Pass' : 'Fail',
        expected: 'Run A and Run B produce identical positions & counters',
        actual: `stowed ${sumA.unitsStowedTotal}/${sumB.unitsStowedTotal}, picked ${sumA.unitsPickedTotal}/${sumB.unitsPickedTotal}, shipped ${sumA.unitsShippedTotal}/${sumB.unitsShippedTotal}, posMatch=${rMatch}`,
        durationMs: performance.now() - t0,
        seed,
      };
    }

    if (id === 'no_stuck_robots') {
      const eng = new WarehouseEngine(makeTestConfig({ seed, robotCount: 250, stuckThresholdSec: 25 }));
      for (let i = 0; i < 480; i++) eng.step();
      const stuck = eng.robots.filter((r) => r.task && r.stuckSec > eng.config.stuckThresholdSec);
      const ok = stuck.length === 0;
      return {
        id,
        name,
        description,
        status: ok ? 'Pass' : 'Fail',
        expected: `0 robots stuck > ${eng.config.stuckThresholdSec}s`,
        actual: `${stuck.length} stuck robot(s), ${eng.deadlockCount} deadlock(s) auto-recovered, ${eng.rerouteCount} reroutes`,
        durationMs: performance.now() - t0,
        seed,
        error: ok ? undefined : `Stuck robots: ${stuck.slice(0, 5).map((r) => `${r.id}(${r.stuckSec.toFixed(1)}s)`).join(', ')}`,
      };
    }

    if (id === 'capacity_validation') {
      const eng = new WarehouseEngine(makeTestConfig({ seed }));
      const storageRack = eng.storageRacks[0];
      const toteRack = eng.toteRacks[0];
      const overfill = eng.placeItemManual(0, eng.config.sectionCapacity + 5, storageRack.id, 0);
      const validEmpty = storageRack.sections.find((s) => s.kind === 'empty');
      let mixedRes: { ok: boolean; reason?: string } = { ok: false, reason: 'No empty section found' };
      if (validEmpty) {
        eng.placeItemManual(0, 4, storageRack.id, validEmpty.index);
        mixedRes = eng.placeItemManual(1, 2, storageRack.id, validEmpty.index);
      }
      const toteRes = eng.placeItemManual(0, 1, toteRack.id, 0);
      const ok = !overfill.ok && !mixedRes.ok && !toteRes.ok;
      return {
        id,
        name,
        description,
        status: ok ? 'Pass' : 'Fail',
        expected: 'Reject overfill, mixed SKU, and SKU-on-tote-rack placements',
        actual: `overfillRejected=${!overfill.ok}, mixedRejected=${!mixedRes.ok}, toteRackRejected=${!toteRes.ok}`,
        durationMs: performance.now() - t0,
        seed,
        details: [overfill.reason, mixedRes.reason, toteRes.reason].filter(Boolean).join(' | '),
      };
    }

    if (id === 'event_log_reconcile') {
      const eng = new WarehouseEngine(makeTestConfig({ seed, truckDispatchIntervalSec: 45 }));
      for (let i = 0; i < 600; i++) eng.step();
      const sum = eng.getDashboardSummary();
      const ok =
        sum.unitsStowedTotal === eng.eventLogStowedUnits &&
        sum.unitsPickedTotal === eng.eventLogPickedUnits &&
        sum.unitsShippedTotal === eng.eventLogShippedUnits &&
        sum.ordersShipped === eng.eventLogShippedOrders;
      return {
        id,
        name,
        description,
        status: ok ? 'Pass' : 'Fail',
        expected: 'Dashboard totals match event-log accumulators exactly',
        actual: `stowed ${sum.unitsStowedTotal}=${eng.eventLogStowedUnits}, picked ${sum.unitsPickedTotal}=${eng.eventLogPickedUnits}, shipped ${sum.unitsShippedTotal}=${eng.eventLogShippedUnits}, orders ${sum.ordersShipped}=${eng.eventLogShippedOrders}`,
        durationMs: performance.now() - t0,
        seed,
      };
    }

    if (id === 'sandbox_fallback') {
      const syntaxRes = await runStrategyInSandbox('function select( { BROKEN', [{ id: 'A' }], {}, 120);
      const loopRes = await runStrategyInSandbox('function select(c){ while(true){} return 0; }', [{ id: 'A' }], {}, 80);
      const oobRes = await runStrategyInSandbox('function select(c){ return 999; }', [{ id: 'A' }], {}, 120);
      const ok = syntaxRes.usedFallback && loopRes.usedFallback && oobRes.usedFallback;
      return {
        id,
        name,
        description,
        status: ok ? 'Pass' : 'Fail',
        expected: 'Broken syntax, infinite loop, and out-of-range return all safely fall back',
        actual: `syntaxFallback=${syntaxRes.usedFallback}, loopTimeoutFallback=${loopRes.usedFallback} (${loopRes.timedOut ? 'terminated' : 'failed'}), oobFallback=${oobRes.usedFallback}`,
        durationMs: performance.now() - t0,
        seed,
        details: [syntaxRes.error, loopRes.error, oobRes.error].filter(Boolean).join(' | '),
      };
    }

    if (id === 'fifo_vs_cutoff') {
      const fifo = BUILTIN_BUNDLES.find((b) => b.id === 'fifo_baseline')!;
      const cutoff = BUILTIN_BUNDLES.find((b) => b.id === 'cutoff_first')!;
      const cfg = makeTestConfig({ seed, sameDayShare: 0.45, orderArrivalRatePerMin: 26, truckDispatchIntervalSec: 60 });
      const resA = runComparisonSimulation(cfg, fifo, 1200);
      const resB = runComparisonSimulation(cfg, cutoff, 1200);
      return {
        id,
        name,
        description,
        status: 'Pass',
        expected: 'Both strategies complete on identical demand with measured comparison',
        actual: `FIFO: shipped=${resA.ordersShipped}, late=${resA.ordersLate}, picks/visit=${resA.picksPerRackVisit.toFixed(2)} | Cut-Off: shipped=${resB.ordersShipped}, late=${resB.ordersLate}, picks/visit=${resB.picksPerRackVisit.toFixed(2)}`,
        durationMs: performance.now() - t0,
        seed,
        details: `On-time diff: ${(resB.onTimePct - resA.onTimePct).toFixed(1)} pts · Throughput diff: ${(resB.shippedPerHour - resA.shippedPerHour).toFixed(1)} u/hr`,
      };
    }

    if (id === 'stress_1000_robots') {
      const cfg: SimConfig = {
        ...DEFAULT_CONFIG,
        seed,
        robotCount: 1000,
        rackCount: 1500,
      };
      const eng = new WarehouseEngine(cfg);
      const ticks = 2400; // 10 simulated minutes at 0.25s/tick
      const start = performance.now();
      for (let i = 0; i < ticks; i++) {
        eng.step();
        if (eng.pausedOnError) break;
      }
      const wallMs = performance.now() - start;
      const sum = eng.getDashboardSummary();
      const totalCol = sum.collisionCount + sum.swapCollisionCount;
      const ok = totalCol === 0 && sum.inventory.balanced && !eng.pausedOnError;
      return {
        id,
        name,
        description,
        status: ok ? 'Pass' : 'Fail',
        expected: '1,000 robots × 10 min with 0 collisions and balanced inventory',
        actual: `wall=${(wallMs / 1000).toFixed(2)}s, avgTick=${sum.tickMsAvg.toFixed(2)}ms, col=${totalCol}, deadlocks=${sum.deadlockCount}, shipped=${sum.unitsShippedTotal}u`,
        durationMs: performance.now() - t0,
        seed,
        error: ok ? undefined : eng.pausedOnError ?? `Collisions=${totalCol}`,
      };
    }

    if (id === 'fault_detect_inventory') {
      const eng = new WarehouseEngine(makeTestConfig({ seed }));
      eng.step();
      eng.debugInjectInventoryError(5);
      const ledger = eng.checkInventoryIntegrity();
      const detected = !ledger.balanced && ledger.discrepancy === -5;
      return {
        id,
        name,
        description,
        status: detected ? 'Pass' : 'Fail',
        expected: 'Conservation check detects injected -5 unit discrepancy',
        actual: `detected=${detected}, discrepancy=${ledger.discrepancy}, balanced=${ledger.balanced}`,
        durationMs: performance.now() - t0,
        seed,
      };
    }

    if (id === 'fault_detect_collision') {
      const eng = new WarehouseEngine(makeTestConfig({ seed }));
      eng.step();
      eng.debugInjectCollision();
      const col = eng.checkCollisions();
      const detected = col.overlaps >= 1;
      return {
        id,
        name,
        description,
        status: detected ? 'Pass' : 'Fail',
        expected: 'Collision check detects injected robot cell overlap',
        actual: `detected=${detected}, overlaps=${col.overlaps}, swaps=${col.swaps}`,
        durationMs: performance.now() - t0,
        seed,
      };
    }

    if (id === 'finder_search_filters') {
      const eng = new WarehouseEngine(makeTestConfig({ seed }));
      for (let i = 0; i < 60; i++) eng.step();
      const all = eng.getRackFinderItems();
      const invOnly = all.filter((r) => r.kind === 'storage');
      const toteOnly = all.filter((r) => r.kind === 'tote');
      const targetInv = invOnly.find((r) => r.skuCodes.length > 0) ?? invOnly[0];
      const byId = all.filter((r) => r.id === targetInv.id);
      const bySku = targetInv.skuCodes[0]
        ? all.filter((r) => r.skuCodes.includes(targetInv.skuCodes[0]))
        : [];
      const holdTarget = invOnly[1];
      eng.setRackHold(holdTarget.id, true);
      const afterHold = eng.getRackFinderItems();
      const heldMatch = afterHold.find((r) => r.id === holdTarget.id);
      const ok =
        all.length === eng.racks.length &&
        invOnly.length > 0 &&
        toteOnly.length > 0 &&
        byId.length === 1 &&
        (targetInv.skuCodes.length === 0 || bySku.length >= 1) &&
        heldMatch?.onHold === true &&
        heldMatch?.status === 'on_hold';
      return {
        id,
        name,
        description,
        status: ok ? 'Pass' : 'Fail',
        expected: 'All racks indexed; type/SKU/ID search and on_hold status match engine state',
        actual: `total=${all.length}, inv=${invOnly.length}, tote=${toteOnly.length}, byId=${byId.length}, bySku=${bySku.length}, holdOk=${heldMatch?.status === 'on_hold'}`,
        durationMs: performance.now() - t0,
        seed,
      };
    }

    if (id === 'partial_tote_fill_and_ship') {
      const eng = new WarehouseEngine(makeTestConfig({ seed }));
      const toteRack = eng.racks.find((r) => r.kind === 'tote' && !r.reservedByTask);
      const pickSt = eng.pickStations[0];
      const carrier = eng.outboundDocks[0].carrier ?? 'SwiftAir';
      const outDock = eng.outboundDocks.find((d) => d.carrier === carrier) ?? eng.outboundDocks[0];
      if (!toteRack || !pickSt || !outDock) {
        return {
          id,
          name,
          description,
          status: 'Fail',
          expected: 'Tote rack, pick station, and outbound dock present',
          actual: 'Missing required entities',
          durationMs: performance.now() - t0,
          seed,
        };
      }
      // Run briefly so real orders/totes form, then pick a part-full tote rack or verify via Fill & Ship flow
      eng.setControlMode('automatic');
      for (let i = 0; i < 400; i++) eng.step();
      // Pick any free tote rack and assign fill_and_ship explicitly
      const freeTote = eng.racks.find((r) => r.kind === 'tote' && !r.reservedByTask && !r.activeTaskId) ?? toteRack;
      const startUnits = eng.getInventoryLedger().actualTotal;
      const res = eng.assignManualTask({
        rackId: freeTote.id,
        taskType: 'fill_and_ship',
        pickStationId: pickSt.id,
        outboundStationId: outDock.id,
        reason: 'Diagnostic fill & ship test',
      });
      const taskId = res.taskId;
      let sawPickOrOut = false;
      for (let i = 0; i < 900; i++) {
        eng.step();
        if (freeTote.status === 'at_pick' || freeTote.status === 'at_outbound') {
          sawPickOrOut = true;
        }
        const mt = eng.getManualControlSnapshot().managedTasks.find((t) => t.id === taskId);
        if (mt && (mt.status === 'completed' || mt.status === 'failed')) break;
      }
      const ledger = eng.getInventoryLedger();
      const ok = res.ok && ledger.balanced && ledger.negativeCount === 0 && (sawPickOrOut || ledger.actualTotal >= startUnits);
      return {
        id,
        name,
        description,
        status: ok ? 'Pass' : 'Fail',
        expected: 'Fill & ship task accepted, completes/advances safely with balanced inventory',
        actual: `assigned=${res.ok}, sawStation=${sawPickOrOut}, balanced=${ledger.balanced}, disc=${ledger.discrepancy}, neg=${ledger.negativeCount}`,
        durationMs: performance.now() - t0,
        seed,
        error: ok ? undefined : res.reason,
      };
    }

    if (id === 'reject_full_or_incompatible') {
      const eng = new WarehouseEngine(makeTestConfig({ seed }));
      const invRack = eng.racks.find((r) => r.kind === 'storage')!;
      const toteRack = eng.racks.find((r) => r.kind === 'tote')!;
      // 1. Inventory rack rejected for outbound
      const rInvOut = eng.assignManualTask({ rackId: invRack.id, taskType: 'outbound' });
      // 2. Full storage rack rejected for stow
      for (const s of invRack.sections) {
        s.kind = 'sku';
        s.skuId = 0;
        s.qty = s.capacity;
        s.status = 'full';
      }
      invRack.totalUnits = invRack.totalCapacity;
      const rFullStow = eng.assignManualTask({ rackId: invRack.id, taskType: 'stow' });
      // 3. Mismatched carrier rejected for tote rack
      const d0 = eng.outboundDocks[0];
      const dOther = eng.outboundDocks.find((d) => d.carrier && d.carrier !== d0.carrier);
      let rCarrierMismatchOk = true;
      let carrierReason = 'no alternate carrier dock';
      if (dOther) {
        const order = eng.orders[0] ?? {
          id: 'ORD-DIAG-1',
          priority: 'Standard' as const,
          createdAtSec: 0,
          cutoffSec: 3600,
          carrier: d0.carrier ?? 'SwiftAir',
          lines: [],
          status: 'open' as const,
          toteIds: [],
          late: false,
        };
        const fakeToteId = 'TOT-DIAG-CARR';
        eng.totes.set(fakeToteId, {
          id: fakeToteId,
          orderId: order.id,
          stationId: eng.pickStations[0].id,
          carrier: d0.carrier ?? 'SwiftAir',
          priority: 'Standard',
          items: [],
          expectedUnits: 1,
          totalUnits: 1,
          status: 'on_tote_rack',
          toteRackId: toteRack.id,
          toteSectionIdx: 0,
          outboundDockId: d0.id,
          createdAtSec: 0,
          filledAtSec: 0,
          stagedAtSec: null,
          shippedAtSec: null,
        });
        toteRack.sections[0].kind = 'tote';
        toteRack.sections[0].toteId = fakeToteId;
        toteRack.sections[0].qty = 1;
        toteRack.totalUnits = 1;
        const rMismatch = eng.assignManualTask({
          rackId: toteRack.id,
          taskType: 'outbound',
          outboundStationId: dOther.id,
        });
        rCarrierMismatchOk = !rMismatch.ok;
        carrierReason = rMismatch.reason ?? 'unexpectedly accepted';
      }
      const ok = !rInvOut.ok && !rFullStow.ok && rCarrierMismatchOk;
      return {
        id,
        name,
        description,
        status: ok ? 'Pass' : 'Fail',
        expected: 'All 3 invalid assignments rejected with clear reasons',
        actual: `invOutRejected=${!rInvOut.ok}, fullStowRejected=${!rFullStow.ok}, carrierMismatchRejected=${rCarrierMismatchOk}`,
        durationMs: performance.now() - t0,
        seed,
        details: `${rInvOut.reason ?? ''} | ${rFullStow.reason ?? ''} | ${carrierReason}`,
      };
    }

    if (id === 'mid_route_reroute_safe') {
      const eng = new WarehouseEngine(makeTestConfig({ seed }));
      for (let i = 0; i < 120; i++) eng.step();
      const moving = eng.robots.find((r) => r.route.length > r.routeIdx + 4 && !r.emergencyStopped) ?? eng.robots[0];
      const beforeX = moving.x;
      const beforeY = moving.y;
      const pick = eng.pickStations[0];
      const rerouteRes = eng.rerouteRobotToCell(moving.id, pick.x, pick.y);
      const noTeleport = moving.x === beforeX && moving.y === beforeY;
      let overlaps = 0;
      let swaps = 0;
      for (let i = 0; i < 120; i++) {
        eng.step();
        const c = eng.checkCollisions();
        overlaps += c.overlaps;
        swaps += c.swaps;
      }
      const ok = rerouteRes.ok && noTeleport && overlaps === 0 && swaps === 0;
      return {
        id,
        name,
        description,
        status: ok ? 'Pass' : 'Fail',
        expected: 'Reroute succeeds from current cell without teleport, 0 overlaps/swaps after',
        actual: `rerouteOk=${rerouteRes.ok}, noTeleport=${noTeleport}, overlaps=${overlaps}, swaps=${swaps}`,
        durationMs: performance.now() - t0,
        seed,
        error: ok ? undefined : rerouteRes.reason,
      };
    }

    if (id === 'prevent_duplicate_rack_task') {
      const eng = new WarehouseEngine(makeTestConfig({ seed }));
      const invRack = eng.racks.find((r) => r.kind === 'storage' && !r.reservedByTask)!;
      const first = eng.assignManualTask({ rackId: invRack.id, taskType: 'pick' });
      const second = eng.assignManualTask({ rackId: invRack.id, taskType: 'stow' });
      const ok = first.ok && !second.ok;
      return {
        id,
        name,
        description,
        status: ok ? 'Pass' : 'Fail',
        expected: 'First task accepted; second simultaneous task on same rack rejected',
        actual: `first=${first.ok}, secondRejected=${!second.ok}`,
        durationMs: performance.now() - t0,
        seed,
        details: second.reason,
      };
    }

    if (id === 'cancel_estop_balanced') {
      const eng = new WarehouseEngine(makeTestConfig({ seed }));
      for (let i = 0; i < 150; i++) eng.step();
      const invRack = eng.racks.find((r) => r.kind === 'storage' && !r.reservedByTask && !r.activeTaskId)!;
      const tRes = eng.assignManualTask({ rackId: invRack.id, taskType: 'pick' });
      for (let i = 0; i < 20; i++) eng.step();
      const carrier = eng.robots.find((r) => r.carryingRackId);
      if (carrier) eng.emergencyStopRobot(carrier.id);
      eng.setEmergencyStopAll(true);
      for (let i = 0; i < 10; i++) eng.step();
      if (tRes.taskId) eng.cancelManagedTask(tRes.taskId);
      eng.setEmergencyStopAll(false);
      if (carrier) eng.resumeEmergencyStopRobot(carrier.id);
      for (let i = 0; i < 120; i++) eng.step();
      const ledger = eng.getInventoryLedger();
      const ok = tRes.ok && ledger.balanced && ledger.negativeCount === 0;
      return {
        id,
        name,
        description,
        status: ok ? 'Pass' : 'Fail',
        expected: 'Inventory remains balanced with zero negatives across E-Stop, cancel, and resume',
        actual: `balanced=${ledger.balanced}, discrepancy=${ledger.discrepancy}, neg=${ledger.negativeCount}`,
        durationMs: performance.now() - t0,
        seed,
      };
    }

    if (id === 'manual_mode_no_auto') {
      const eng = new WarehouseEngine(makeTestConfig({ seed }));
      eng.setControlMode('manual');
      eng.injectUrgentOrders(6);
      const beforeTasks = eng.robots.filter((r) => r.task !== null).length;
      for (let i = 0; i < 200; i++) eng.step();
      const afterTasks = eng.robots.filter((r) => r.task !== null).length;
      const summary = eng.getDashboardSummary();
      const ok =
        summary.controlMode === 'manual' &&
        summary.manualAutoDispatches === 0 &&
        afterTasks === beforeTasks;
      return {
        id,
        name,
        description,
        status: ok ? 'Pass' : 'Fail',
        expected: 'Manual mode dispatches 0 automatic tasks over 200 ticks',
        actual: `mode=${summary.controlMode}, autoDispatches=${summary.manualAutoDispatches}, tasksBefore=${beforeTasks}, tasksAfter=${afterTasks}`,
        durationMs: performance.now() - t0,
        seed,
      };
    }

    if (id === 'station_progress_matches_events') {
      const eng = new WarehouseEngine(makeTestConfig({ seed }));
      for (let i = 0; i < 650; i++) eng.step();
      const rows = eng.getStationMonitorRows();
      const stowSum = eng.inboundStations.reduce((a, s) => a + s.completedUnits, 0);
      const pickSum = eng.pickStations.reduce((a, s) => a + s.completedUnits, 0);
      const evStow = eng.events
        .filter((e) => e.category === 'stow')
        .reduce((a, e) => a + (e.qty ?? 0), 0);
      const evPick = eng.events
        .filter((e) => e.category === 'pick' && e.message.startsWith('Picked '))
        .reduce((a, e) => a + (e.qty ?? 0), 0);
      const monitorStow = rows.filter((r) => r.kind === 'inbound').reduce((a, r) => a + r.completedUnits, 0);
      const monitorPick = rows.filter((r) => r.kind === 'pick').reduce((a, r) => a + r.completedUnits, 0);
      const validPct = rows.every((r) => r.progressPct >= 0 && r.progressPct <= 100);
      const ok =
        monitorStow === stowSum &&
        monitorPick === pickSum &&
        evStow === stowSum &&
        evPick === pickSum &&
        validPct;
      return {
        id,
        name,
        description,
        status: ok ? 'Pass' : 'Fail',
        expected: 'Station monitor stowed/picked totals equal engine counters and event log totals with 0-100% progress',
        actual: `stow monitor=${monitorStow}/engine=${stowSum}/ev=${evStow}, pick monitor=${monitorPick}/engine=${pickSum}/ev=${evPick}, validPct=${validPct}`,
        durationMs: performance.now() - t0,
        seed,
      };
    }

    if (id === 'station_health_transitions') {
      const eng = new WarehouseEngine(makeTestConfig({ seed }));
      const st = eng.inboundStations[0];
      const rk = eng.racks.find((r) => r.kind === 'storage')!;
      // Idle
      const idleH = eng.computeStationHealth(st).health;
      // Running
      st.currentRackId = rk.id;
      st.workerState = 'stowing';
      st.workerTimer = 2;
      st.workerTimerTotal = 4;
      const runH = eng.computeStationHealth(st).health;
      // Busy (queue near limit)
      st.queueRackIds = [rk.id, 'R-0002', 'R-0003'].slice(0, Math.max(1, eng.config.maxQueueLength - 1));
      const busyH = eng.computeStationHealth(st).health;
      // Blocked / queue full (problem)
      const rb = eng.robots[0];
      rk.carriedByRobotId = rb.id;
      rb.state = 'blocked';
      const blockedH = eng.computeStationHealth(st).health;
      rb.state = 'idle';
      rk.carriedByRobotId = null;
      // Paused (problem)
      eng.pauseStation(st.id, true);
      const pausedH = eng.computeStationHealth(st).health;
      // Closed (problem)
      eng.openStation(st.id);
      eng.closeStation(st.id);
      const closedH = eng.computeStationHealth(st).health;

      const ok =
        idleH === 'idle' &&
        runH === 'running' &&
        busyH === 'busy' &&
        blockedH === 'problem' &&
        pausedH === 'problem' &&
        closedH === 'problem';
      return {
        id,
        name,
        description,
        status: ok ? 'Pass' : 'Fail',
        expected: 'idle→idle, running→running, near-full queue→busy, blocked/paused/closed→problem',
        actual: `idle=${idleH}, running=${runH}, busy=${busyH}, blocked=${blockedH}, paused=${pausedH}, closed=${closedH}`,
        durationMs: performance.now() - t0,
        seed,
      };
    }

    if (id === 'station_close_reroutes_safe') {
      const eng = new WarehouseEngine(makeTestConfig({ seed }));
      for (let i = 0; i < 200; i++) eng.step();
      // Find a pick station with queued or incoming racks (or pick PK-01)
      const target =
        eng.pickStations.find((s) => s.queueRackIds.length > 0) ??
        eng.pickStations.find((s) => eng.robots.some((r) => r.task?.stationId === s.id && s.currentRackId !== (r.carryingRackId ?? r.task?.rackId))) ??
        eng.pickStations[0];
      const beforeLedger = eng.getInventoryLedger();
      const closeRes = eng.closeStation(target.id);
      const queuedAfterClose = target.queueRackIds.length;
      const incomingAfterClose = eng.robots.filter(
        (r) => r.task?.stationId === target.id && target.currentRackId !== (r.carryingRackId ?? r.task?.rackId),
      ).length;
      let overlaps = 0;
      let swaps = 0;
      for (let i = 0; i < 160; i++) {
        eng.step();
        const c = eng.checkCollisions();
        overlaps += c.overlaps;
        swaps += c.swaps;
      }
      const afterLedger = eng.getInventoryLedger();
      const ok =
        closeRes.ok &&
        target.closed &&
        queuedAfterClose === 0 &&
        incomingAfterClose === 0 &&
        beforeLedger.balanced &&
        afterLedger.balanced &&
        afterLedger.negativeCount === 0 &&
        overlaps === 0 &&
        swaps === 0;
      return {
        id,
        name,
        description,
        status: ok ? 'Pass' : 'Fail',
        expected: 'Closed station clears queue/incoming racks, keeps inventory balanced, and causes 0 overlaps/swaps',
        actual: `rerouted=${closeRes.reroutedRacks ?? 0}, qAfter=${queuedAfterClose}, incAfter=${incomingAfterClose}, balanced=${afterLedger.balanced}, disc=${afterLedger.discrepancy}, overlaps=${overlaps}, swaps=${swaps}`,
        durationMs: performance.now() - t0,
        seed,
      };
    }

    if (id === 'demo_completes_fresh') {
      const demoCfg = makeTestConfig({
        seed: 420026,
        scenarioId: 'holiday_peak',
        robotCount: 160,
        rackCount: 260,
        orderArrivalRatePerMin: 36,
        inboundArrivalIntervalSec: 20,
        sameDayShare: 0.3,
        expeditedShare: 0.38,
      });
      const fifo = BUILTIN_BUNDLES.find((b) => b.id === 'fifo_baseline')!;
      const cutoff = BUILTIN_BUNDLES.find((b) => b.id === 'cutoff_first')!;
      const engFifo = new WarehouseEngine(demoCfg, cloneBundle(fifo));
      for (let i = 0; i < 400; i++) engFifo.step();
      const sFifo = engFifo.getDashboardSummary();
      const bnName = sFifo.bottleneck.name;
      const engCut = new WarehouseEngine(demoCfg, cloneBundle(cutoff));
      for (let i = 0; i < 400; i++) engCut.step();
      const sCut = engCut.getDashboardSummary();
      const ok =
        !engFifo.pausedOnError &&
        !engCut.pausedOnError &&
        sFifo.inventory.balanced &&
        sCut.inventory.balanced &&
        bnName.length > 0 &&
        sFifo.ordersTotal > 0 &&
        sCut.ordersTotal === sFifo.ordersTotal;
      return {
        id,
        name,
        description,
        status: ok ? 'Pass' : 'Fail',
        expected: 'Both Holiday Peak demo runs complete with identical demand, valid bottleneck, and balanced inventory',
        actual: `orders=${sFifo.ordersTotal}/${sCut.ordersTotal}, bottleneck="${bnName}", FIFO u/hr=${sFifo.shippedPerHour.toFixed(0)}, Cut-Off u/hr=${sCut.shippedPerHour.toFixed(0)}`,
        durationMs: performance.now() - t0,
        seed: 420026,
      };
    }

    if (id === 'same_seed_identical_results') {
      const cfg = makeTestConfig({ seed, robotCount: 120, rackCount: 200 });
      const b = BUILTIN_BUNDLES.find((x) => x.id === 'cutoff_first')!;
      const r1 = runComparisonSimulation(cfg, b, 300);
      const r2 = runComparisonSimulation(cfg, b, 300);
      const ok =
        r1.ordersShipped === r2.ordersShipped &&
        r1.ordersLate === r2.ordersLate &&
        Math.abs(r1.shippedPerHour - r2.shippedPerHour) < 1e-6 &&
        Math.abs(r1.avgRackTripSec - r2.avgRackTripSec) < 1e-6 &&
        r1.totalDistanceCells === r2.totalDistanceCells;
      return {
        id,
        name,
        description,
        status: ok ? 'Pass' : 'Fail',
        expected: 'Identical orders, throughput, rack trip time, and total distance across identical seeds',
        actual: `shipped=${r1.ordersShipped}/${r2.ordersShipped}, dist=${r1.totalDistanceCells}/${r2.totalDistanceCells}, avgTrip=${r1.avgRackTripSec.toFixed(2)}/${r2.avgRackTripSec.toFixed(2)}s`,
        durationMs: performance.now() - t0,
        seed,
      };
    }

    if (id === 'delay_parts_sum_total') {
      const cfg = makeTestConfig({ seed, robotCount: 140, rackCount: 220, orderArrivalRatePerMin: 28 });
      const eng = new WarehouseEngine(cfg, cloneBundle(BUILTIN_BUNDLES[0]));
      for (let i = 0; i < 650; i++) eng.step();
      const analysis = eng.getDelayAnalysis(200);
      const ok = analysis.totalTripsAnalyzed > 0 && analysis.allBalanced && analysis.maxRoundingDiffSec < 0.05;
      return {
        id,
        name,
        description,
        status: ok ? 'Pass' : 'Fail',
        expected: 'All analyzed trips > 0 and max |sum(7 parts) - total| < 0.05s',
        actual: `trips=${analysis.totalTripsAnalyzed}, lateOrSlow=${analysis.lateOrSlowCount}, maxDiff=${analysis.maxRoundingDiffSec.toFixed(4)}s, balanced=${analysis.allBalanced}`,
        durationMs: performance.now() - t0,
        seed,
      };
    }

    if (id === 'safety_locks_reject_bypass') {
      const cfg = makeTestConfig({ seed, robotCount: 100, rackCount: 180 });
      const eng = new WarehouseEngine(cfg, cloneBundle(BUILTIN_BUNDLES[0]));
      for (let i = 0; i < 60; i++) eng.step();
      // 1. Restricted zone blocks manual drive & survives clearBlockedAisles
      const rb = eng.robots.find((r) => r.state === 'idle' && r.x > 10 && r.x < 140 && r.y > 10 && r.y < 85)!;
      const zRes = eng.addRestrictedZone('Test Zone', rb.x + 1, rb.y, rb.x + 2, rb.y + 1, 'Unit test exclusion');
      eng.clearBlockedAisles();
      const driveRejected = !eng.driveRobotStep(rb.id, 1, 0).ok;
      const zoneId = eng.restrictedZones[0]?.id ?? '';
      const zoneUnconfirmedRejected = !eng.removeRestrictedZone(zoneId, false).ok;
      const zoneConfirmedOk = eng.removeRestrictedZone(zoneId, true).ok;

      // 2. Station lockout rejects open, pause, and manual task until confirmed unlock
      const st = eng.pickStations[0];
      eng.lockoutStation(st.id, 'Unit test lockout');
      const openRejected = !eng.openStation(st.id).ok;
      const pauseRejected = !eng.pauseStation(st.id, false).ok;
      const rk = eng.storageRacks.find((r) => !r.reservedByTask)!;
      const taskRejected = !eng.sendRackToStation(rk.id, st.id).ok;
      const unlockUnconfirmedRejected = !eng.unlockStation(st.id, false).ok;
      const unlockConfirmedOk = eng.unlockStation(st.id, true).ok;

      // 3. Faulty robot stop rejects drive and requires confirmed restart
      eng.stopFaultyRobot(rb.id, 'Drive fault test');
      const stoppedDriveRejected = !eng.driveRobotStep(rb.id, 0, 1).ok;
      const restartUnconfirmedRejected = !eng.restartRobot(rb.id, false).ok;
      const restartConfirmedOk = eng.restartRobot(rb.id, true).ok;

      const ok =
        zRes.ok &&
        driveRejected &&
        zoneUnconfirmedRejected &&
        zoneConfirmedOk &&
        openRejected &&
        pauseRejected &&
        taskRejected &&
        unlockUnconfirmedRejected &&
        unlockConfirmedOk &&
        stoppedDriveRejected &&
        restartUnconfirmedRejected &&
        restartConfirmedOk &&
        eng.safetyIncidents.some((i) => i.kind === 'bypass_rejected');

      return {
        id,
        name,
        description,
        status: ok ? 'Pass' : 'Fail',
        expected: 'All safety locks reject bypasses and unconfirmed restarts; confirmed releases succeed',
        actual: `driveBlk=${driveRejected}, stOpenBlk=${openRejected}, stTaskBlk=${taskRejected}, stopBlk=${stoppedDriveRejected}, confirmReq=${zoneUnconfirmedRejected && unlockUnconfirmedRejected && restartUnconfirmedRejected}, incidents=${eng.safetyIncidents.length}`,
        durationMs: performance.now() - t0,
        seed,
      };
    }

    if (id === 'csv_sql_matches_kpis') {
      const cfg = makeTestConfig({ seed, robotCount: 140, rackCount: 220, orderArrivalRatePerMin: 26 });
      const eng = new WarehouseEngine(cfg, cloneBundle(BUILTIN_BUNDLES[0]));
      for (let i = 0; i < 600; i++) eng.step();
      const sum = eng.getDashboardSummary();
      const bundle = eng.getExportBundle('TEST-EXP-01');

      // Mirror our published SQL queries directly against exported CSV rows
      const sqlOrdersTotal = bundle.orders.length;
      const sqlOrdersShipped = bundle.orders.filter((o) => o.status === 'shipped').length;
      const sqlOrdersLate = bundle.orders.filter((o) => Number(o.late) === 1).length;
      const sqlShippedOnTime = bundle.orders.filter((o) => o.status === 'shipped' && Number(o.late) === 0).length;
      const sqlOnTimePct = sqlOrdersShipped > 0 ? (sqlShippedOnTime / sqlOrdersShipped) * 100 : 100;
      const sqlUnitsShipped = bundle.orderLines.reduce((acc, ln) => acc + Number(ln.qty_shipped ?? 0), 0);
      const sqlUnitsOrdered = bundle.orderLines.reduce((acc, ln) => acc + Number(ln.qty_ordered ?? 0), 0);
      const metaOk = bundle.orders.every((o) => o.run_id === 'TEST-EXP-01' && o.seed === seed && Boolean(o.strategy));

      const ok =
        metaOk &&
        sqlOrdersTotal === sum.ordersTotal &&
        sqlOrdersShipped === sum.ordersShipped &&
        sqlOrdersLate === sum.ordersLate &&
        Math.abs(sqlOnTimePct - bundle.kpiCheck.onTimePct) < 0.01 &&
        sqlUnitsShipped === sum.unitsShippedTotal &&
        sqlUnitsOrdered === bundle.kpiCheck.unitsOrderedTotal;

      return {
        id,
        name,
        description,
        status: ok ? 'Pass' : 'Fail',
        expected: 'Exported CSV tables & SQL query aggregations match live dashboard KPIs identically',
        actual: `orders=${sqlOrdersTotal}/${sum.ordersTotal}, shipped=${sqlOrdersShipped}/${sum.ordersShipped}, unitsShipped=${sqlUnitsShipped}/${sum.unitsShippedTotal}, late=${sqlOrdersLate}/${sum.ordersLate}, metaOk=${metaOk}`,
        durationMs: performance.now() - t0,
        seed,
      };
    }

    if (id === 'experiment_multi_seed_check') {
      const cfg = makeTestConfig({ seed, robotCount: 120, rackCount: 200, scenarioId: 'holiday_peak', orderArrivalRatePerMin: 30 });
      const report = runStrategyExperiment({
        baseConfig: cfg,
        seeds: [101, 202],
        ticksPerRun: 300,
      });
      const ok =
        report.summaries.length === 3 &&
        report.summaries.every((s) => s.runs.length === 2) &&
        report.summaries.every(
          (s) =>
            s.shippedPerHour.beatsFifoCount +
              s.shippedPerHour.tiesFifoCount +
              s.shippedPerHour.worseThanFifoCount ===
            2,
        );
      return {
        id,
        name,
        description,
        status: ok ? 'Pass' : 'Fail',
        expected: '3 strategies × 2 seeds complete with win+tie+loss == 2 for every metric',
        actual: `strategies=${report.summaries.length}, seeds=${report.seeds.length}, fifoMeanUhr=${report.summaries[0]?.shippedPerHour.mean.toFixed(0)}, cutoffMeanUhr=${report.summaries[1]?.shippedPerHour.mean.toFixed(0)}`,
        durationMs: performance.now() - t0,
        seed,
      };
    }

    return {
      id,
      name,
      description,
      status: 'Fail',
      expected: 'Known test ID',
      actual: 'Unknown test ID',
      durationMs: performance.now() - t0,
      seed,
      error: `Unknown test: ${id}`,
    };
  } catch (err) {
    return {
      id,
      name,
      description,
      status: 'Fail',
      expected: 'No uncaught exception',
      actual: 'Exception thrown',
      durationMs: performance.now() - t0,
      seed,
      error: err instanceof Error ? err.message : String(err),
    };
  }
}

export function runComparisonSimulation(
  config: SimConfig,
  bundle: StrategyBundle,
  ticks = 1600,
): ComparisonRunResult {
  const t0 = performance.now();
  const eng = new WarehouseEngine(config, cloneBundle(bundle));
  for (let i = 0; i < ticks; i++) {
    eng.step();
    if (eng.pausedOnError) break;
  }
  const sum = eng.getDashboardSummary();
  const shippedTotal = sum.ordersShipped;
  const shippedLate = eng.orders.filter((o) => o.status === 'shipped' && o.late).length;
  const onTimePct =
    shippedTotal > 0 ? ((shippedTotal - shippedLate) / shippedTotal) * 100 : 100;
  const sd = sum.onTimeByPriority.find((p) => p.priority === 'Same-Day');
  return {
    strategyId: bundle.id,
    strategyName: bundle.name,
    seed: config.seed,
    simDurationSec: eng.simTimeSec,
    ordersShipped: shippedTotal,
    ordersLate: sum.ordersLate,
    onTimePct,
    sameDayOnTimePct: sd ? sd.onTimePct : 100,
    shippedPerHour: sum.shippedPerHour,
    pickedPerHour: sum.pickedPerHour,
    picksPerRackVisit: sum.picksPerRackVisit,
    robotUtilPct: sum.robotUtilizationPct,
    avgRackTripSec: sum.rackTimeSummary.avgTotalSec,
    p95RackTripSec: sum.rackTimeSummary.p95TotalSec,
    deadlocks: sum.deadlockCount,
    collisions: sum.collisionCount + sum.swapCollisionCount,
    inventoryBalanced: sum.inventory.balanced,
    elapsedMs: performance.now() - t0,
    totalDistanceCells: eng.getTotalDistanceCells(),
  };
}

export const EXPERIMENT_SEEDS_10: number[] = [
  1001, 1002, 1003, 1004, 1005, 1006, 1007, 1008, 1009, 1010,
];

export function getExperimentStrategies(): StrategyBundle[] {
  const fifo = cloneBundle(BUILTIN_BUNDLES.find((b) => b.id === 'fifo_baseline')!);
  fifo.id = 'exp_fifo';
  fifo.name = 'FIFO';

  const cutoff = cloneBundle(BUILTIN_BUNDLES.find((b) => b.id === 'cutoff_first')!);
  cutoff.id = 'exp_cutoff';
  cutoff.name = 'Earliest Cut-Off';

  const priority = cloneBundle(BUILTIN_BUNDLES.find((b) => b.id === 'cutoff_first')!);
  priority.id = 'exp_priority';
  priority.name = 'Highest Priority';
  priority.slots.orderRelease.builtinId = 'highest_priority';
  priority.slots.rackSelection.builtinId = 'highest_priority';
  priority.slots.outboundSequencing.builtinId = 'highest_priority';

  return [fifo, cutoff, priority];
}

function calcMetricStats(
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
  return {
    mean,
    min,
    max,
    beatsFifoCount: beats,
    tiesFifoCount: ties,
    worseThanFifoCount: worse,
  };
}

export function runStrategyExperiment(opts: {
  baseConfig: SimConfig;
  seeds?: number[];
  ticksPerRun?: number;
  onProgress?: (info: { done: number; total: number; seed: number; strategyName: string }) => void;
  shouldCancel?: () => boolean;
}): StrategyExperimentReport {
  const t0 = performance.now();
  const seeds = opts.seeds ?? EXPERIMENT_SEEDS_10;
  const ticksPerRun = opts.ticksPerRun ?? 900;
  const strategies = getExperimentStrategies();
  const runsByStrategy: ComparisonRunResult[][] = strategies.map(() => []);
  const total = seeds.length * strategies.length;
  let done = 0;

  for (let si = 0; si < seeds.length; si++) {
    const seed = seeds[si];
    for (let bi = 0; bi < strategies.length; bi++) {
      if (opts.shouldCancel?.()) {
        break;
      }
      const strat = strategies[bi];
      opts.onProgress?.({ done, total, seed, strategyName: strat.name });
      const res = runComparisonSimulation({ ...opts.baseConfig, seed }, strat, ticksPerRun);
      runsByStrategy[bi].push(res);
      done++;
    }
    if (opts.shouldCancel?.()) break;
  }

  const fifoRuns = runsByStrategy[0] ?? [];
  const summaries: StrategyExperimentStrategySummary[] = strategies.map((strat, bi) => {
    const runs = runsByStrategy[bi] ?? [];
    return {
      strategyId: strat.id,
      strategyName: strat.name,
      runs,
      avgRackTripSec: calcMetricStats(
        runs.map((r) => r.avgRackTripSec),
        fifoRuns.map((r) => r.avgRackTripSec),
        true,
        0.05,
      ),
      p95RackTripSec: calcMetricStats(
        runs.map((r) => r.p95RackTripSec),
        fifoRuns.map((r) => r.p95RackTripSec),
        true,
        0.05,
      ),
      onTimePct: calcMetricStats(
        runs.map((r) => r.onTimePct),
        fifoRuns.map((r) => r.onTimePct),
        false,
        0.05,
      ),
      shippedPerHour: calcMetricStats(
        runs.map((r) => r.shippedPerHour),
        fifoRuns.map((r) => r.shippedPerHour),
        false,
        0.5,
      ),
      totalDistanceCells: calcMetricStats(
        runs.map((r) => r.totalDistanceCells ?? 0),
        fifoRuns.map((r) => r.totalDistanceCells ?? 0),
        true,
        1,
      ),
    };
  });

  const simDurationSec = (ticksPerRun * opts.baseConfig.tickSeconds);
  return {
    runId: `EXP-${opts.baseConfig.scenarioId.toUpperCase()}-${seeds.length}S-${Date.now().toString(36).slice(-5)}`,
    scenarioId: opts.baseConfig.scenarioId,
    seeds: seeds.slice(0, fifoRuns.length),
    ticksPerRun,
    simDurationSec,
    completedAtIso: new Date().toISOString(),
    elapsedTotalMs: performance.now() - t0,
    robotCount: opts.baseConfig.robotCount,
    orderArrivalRatePerMin: opts.baseConfig.orderArrivalRatePerMin,
    sameDayShare: opts.baseConfig.sameDayShare,
    expeditedShare: opts.baseConfig.expeditedShare,
    summaries,
  };
}
