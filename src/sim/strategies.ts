import {
  BuiltinStrategyId,
  DecisionStrategyConfig,
  PriorityLevel,
  StrategyBundle,
  StrategySlot,
  StrategyWeights,
} from './types';

export const PRIORITY_SCORE: Record<PriorityLevel, number> = {
  'Same-Day': 3,
  Expedited: 2,
  Standard: 1,
};

export const STRATEGY_SLOT_META: Record<
  StrategySlot,
  {
    label: string;
    description: string;
    inputDoc: string;
    outputDoc: string;
    exampleCode: string;
  }
> = {
  orderRelease: {
    label: 'Order Release',
    description: 'Scores which open orders are released to pick stations next.',
    inputDoc:
      'candidates: Array<{ id, priorityScore (1..3), timeToCutoffSec, ageSec, totalUnits, lineCount }>\nctx: { simTimeSec, openCount, activePickCount }',
    outputDoc: 'Return the index (0..candidates.length-1) of the best candidate order.',
    exampleCode: `// Prioritize urgent Same-Day orders approaching cut-off
function select(candidates, ctx) {
  let bestIdx = 0;
  let bestScore = -Infinity;
  for (let i = 0; i < candidates.length; i++) {
    const c = candidates[i];
    const urgency = 1000 / Math.max(60, c.timeToCutoffSec);
    const score = c.priorityScore * 20 + urgency * 15 + c.ageSec * 0.05;
    if (score > bestScore) {
      bestScore = score;
      bestIdx = i;
    }
  }
  return bestIdx;
}`,
  },
  rackSelection: {
    label: 'Rack Selection',
    description: 'Selects which storage rack should be fetched to satisfy pending SKU picks.',
    inputDoc:
      'candidates: Array<{ id, distToStation, picksPossible, fillPct, priorityScore, tripCount }>\nctx: { simTimeSec, targetSkuId }',
    outputDoc: 'Return the index (0..candidates.length-1) of the rack to summon.',
    exampleCode: `// Maximize picks per rack visit while favoring nearby racks
function select(candidates, ctx) {
  let bestIdx = 0;
  let bestScore = -Infinity;
  for (let i = 0; i < candidates.length; i++) {
    const c = candidates[i];
    const score = c.picksPossible * 18 - c.distToStation * 0.45 + c.priorityScore * 4;
    if (score > bestScore) {
      bestScore = score;
      bestIdx = i;
    }
  }
  return bestIdx;
}`,
  },
  robotAssignment: {
    label: 'Robot Assignment',
    description: 'Picks which idle robot handles a queued rack movement task.',
    inputDoc:
      'candidates: Array<{ id, distToRack, batteryPct, completedTasks, priorityScore }>\nctx: { simTimeSec, taskKind }',
    outputDoc: 'Return the index (0..candidates.length-1) of the robot to dispatch.',
    exampleCode: `// Nearest healthy-battery robot
function select(candidates, ctx) {
  let bestIdx = 0;
  let bestScore = -Infinity;
  for (let i = 0; i < candidates.length; i++) {
    const c = candidates[i];
    const score = -c.distToRack * 1.2 + c.batteryPct * 0.15;
    if (score > bestScore) {
      bestScore = score;
      bestIdx = i;
    }
  }
  return bestIdx;
}`,
  },
  stationAssignment: {
    label: 'Station Assignment',
    description: 'Assigns orders and arriving racks to an open inbound, pick, or outbound station.',
    inputDoc:
      'candidates: Array<{ id, queueLen, activeTotes, distToRack, busy, stationGroup }>\nctx: { simTimeSec, kind }',
    outputDoc: 'Return the index (0..candidates.length-1) of the target station.',
    exampleCode: `// Balance workload by shortest queue + active totes
function select(candidates, ctx) {
  let bestIdx = 0;
  let bestScore = -Infinity;
  for (let i = 0; i < candidates.length; i++) {
    const c = candidates[i];
    const score = -(c.queueLen * 8 + c.activeTotes * 2.5 + c.distToRack * 0.12);
    if (score > bestScore) {
      bestScore = score;
      bestIdx = i;
    }
  }
  return bestIdx;
}`,
  },
  stowLocation: {
    label: 'Stow Location',
    description: 'Chooses the destination storage rack for inbound SKU stowage.',
    inputDoc:
      'candidates: Array<{ id, distToPick, fillPct, hasSameSku, emptySections, priorityScore }>\nctx: { simTimeSec, skuVelocity }',
    outputDoc: 'Return the index (0..candidates.length-1) of the rack to load.',
    exampleCode: `// Place fast-moving SKUs near pick stations, group matching SKUs
function select(candidates, ctx) {
  let bestIdx = 0;
  let bestScore = -Infinity;
  for (let i = 0; i < candidates.length; i++) {
    const c = candidates[i];
    const fastBonus = ctx.skuVelocity === 'fast' ? -c.distToPick * 0.8 : -c.distToPick * 0.15;
    const sameSkuBonus = c.hasSameSku ? 22 : 0;
    const score = fastBonus + sameSkuBonus + c.emptySections * 1.4;
    if (score > bestScore) {
      bestScore = score;
      bestIdx = i;
    }
  }
  return bestIdx;
}`,
  },
  outboundSequencing: {
    label: 'Outbound Sequencing',
    description: 'Prioritizes which full tote rack is dispatched to outbound docks first.',
    inputDoc:
      'candidates: Array<{ id, priorityScore, timeToCutoffSec, toteCount, distToDock }>\nctx: { simTimeSec, carrier }',
    outputDoc: 'Return the index (0..candidates.length-1) of the tote rack to ship first.',
    exampleCode: `// Dispatch racks containing urgent totes closest to truck cut-off
function select(candidates, ctx) {
  let bestIdx = 0;
  let bestScore = -Infinity;
  for (let i = 0; i < candidates.length; i++) {
    const c = candidates[i];
    const urgency = 1200 / Math.max(30, c.timeToCutoffSec);
    const score = c.priorityScore * 25 + urgency * 12 + c.toteCount * 4 - c.distToDock * 0.15;
    if (score > bestScore) {
      bestScore = score;
      bestIdx = i;
    }
  }
  return bestIdx;
}`,
  },
};

export const BUILTIN_STRATEGY_META: Record<
  BuiltinStrategyId,
  { label: string; description: string }
> = {
  fifo: {
    label: 'FIFO',
    description: 'Strict first-in, first-out arrival ordering.',
  },
  highest_priority: {
    label: 'Highest Priority First',
    description: 'Ranks by priority class (Same-Day > Expedited > Standard), then oldest arrival, with cut-off as final tie-break.',
  },
  earliest_cutoff: {
    label: 'Earliest Cut-Off First',
    description: 'Ranks strictly by earliest remaining ship cut-off, with priority and arrival as tie-breaks.',
  },
  nearest_robot: {
    label: 'Nearest Robot / Distance',
    description: 'Minimizes travel distance across floor lanes.',
  },
  max_picks_per_visit: {
    label: 'Max Picks Per Rack Visit',
    description: 'Maximizes SKU/order hits on every rack delivery.',
  },
  workload_balance: {
    label: 'Station Workload Balance',
    description: 'Routes work to the shortest queue and lowest active load.',
  },
};

export const DEFAULT_WEIGHTS: StrategyWeights = {
  priority: 0.4,
  timeToCutoff: 0.35,
  distance: 0.25,
  picksPerVisit: 0.3,
  queueLength: 0.3,
};

function makeSlotConfig(
  slot: StrategySlot,
  builtinId: BuiltinStrategyId,
): DecisionStrategyConfig {
  return {
    mode: 'builtin',
    builtinId,
    weights: { ...DEFAULT_WEIGHTS },
    customCode: STRATEGY_SLOT_META[slot].exampleCode,
  };
}

export const BUILTIN_BUNDLES: StrategyBundle[] = [
  {
    id: 'balanced_default',
    name: 'Balanced Control',
    description: 'Earliest cut-off release, max picks per visit, nearest robot, workload-balanced stations.',
    slots: {
      orderRelease: makeSlotConfig('orderRelease', 'earliest_cutoff'),
      rackSelection: makeSlotConfig('rackSelection', 'max_picks_per_visit'),
      robotAssignment: makeSlotConfig('robotAssignment', 'nearest_robot'),
      stationAssignment: makeSlotConfig('stationAssignment', 'workload_balance'),
      stowLocation: makeSlotConfig('stowLocation', 'max_picks_per_visit'),
      outboundSequencing: makeSlotConfig('outboundSequencing', 'earliest_cutoff'),
    },
  },
  {
    id: 'fifo_baseline',
    name: 'FIFO Baseline',
    description: 'Pure first-in, first-out baseline for order release, rack fetch, robot dispatch, and outbound.',
    slots: {
      orderRelease: makeSlotConfig('orderRelease', 'fifo'),
      rackSelection: makeSlotConfig('rackSelection', 'fifo'),
      robotAssignment: makeSlotConfig('robotAssignment', 'fifo'),
      stationAssignment: makeSlotConfig('stationAssignment', 'fifo'),
      stowLocation: makeSlotConfig('stowLocation', 'fifo'),
      outboundSequencing: makeSlotConfig('outboundSequencing', 'fifo'),
    },
  },
  {
    id: 'cutoff_first',
    name: 'Earliest Cut-Off',
    description: 'Aggressively prioritizes orders and outbound totes closest to shipping deadlines.',
    slots: {
      orderRelease: makeSlotConfig('orderRelease', 'earliest_cutoff'),
      rackSelection: makeSlotConfig('rackSelection', 'highest_priority'),
      robotAssignment: makeSlotConfig('robotAssignment', 'nearest_robot'),
      stationAssignment: makeSlotConfig('stationAssignment', 'workload_balance'),
      stowLocation: makeSlotConfig('stowLocation', 'nearest_robot'),
      outboundSequencing: makeSlotConfig('outboundSequencing', 'earliest_cutoff'),
    },
  },
  {
    id: 'throughput_max',
    name: 'Throughput Maximizer',
    description: 'Maximizes picks per rack visit and reduces robot travel distance across the floor.',
    slots: {
      orderRelease: makeSlotConfig('orderRelease', 'highest_priority'),
      rackSelection: makeSlotConfig('rackSelection', 'max_picks_per_visit'),
      robotAssignment: makeSlotConfig('robotAssignment', 'nearest_robot'),
      stationAssignment: makeSlotConfig('stationAssignment', 'workload_balance'),
      stowLocation: makeSlotConfig('stowLocation', 'max_picks_per_visit'),
      outboundSequencing: makeSlotConfig('outboundSequencing', 'nearest_robot'),
    },
  },
];

export function cloneBundle(bundle: StrategyBundle): StrategyBundle {
  return {
    id: bundle.id,
    name: bundle.name,
    description: bundle.description,
    slots: {
      orderRelease: { ...bundle.slots.orderRelease, weights: { ...bundle.slots.orderRelease.weights } },
      rackSelection: { ...bundle.slots.rackSelection, weights: { ...bundle.slots.rackSelection.weights } },
      robotAssignment: { ...bundle.slots.robotAssignment, weights: { ...bundle.slots.robotAssignment.weights } },
      stationAssignment: { ...bundle.slots.stationAssignment, weights: { ...bundle.slots.stationAssignment.weights } },
      stowLocation: { ...bundle.slots.stowLocation, weights: { ...bundle.slots.stowLocation.weights } },
      outboundSequencing: { ...bundle.slots.outboundSequencing, weights: { ...bundle.slots.outboundSequencing.weights } },
    },
  };
}

export interface StrategyCandidate {
  id: string;
  priorityScore?: number;
  timeToCutoffSec?: number;
  ageSec?: number;
  dist?: number;
  picksPossible?: number;
  queueLen?: number;
  batteryPct?: number;
  fillPct?: number;
  hasSameSku?: boolean;
  toteCount?: number;
  emptySections?: number;
  seqIndex?: number;
}

/**
 * Evaluates a built-in or weighted strategy synchronously inside the simulation engine.
 * Custom JS strategies run in the isolated sandbox worker (src/workers/sandbox.worker.ts)
 * and fall back to this default if invalid, timed out, or unavailable.
 */
export function selectByStrategy(
  slot: StrategySlot,
  cfg: DecisionStrategyConfig,
  candidates: StrategyCandidate[],
): number {
  if (candidates.length <= 1) return 0;

  if (cfg.mode === 'weighted') {
    const w = cfg.weights;
    let bestIdx = 0;
    let bestScore = -Infinity;
    for (let i = 0; i < candidates.length; i++) {
      const c = candidates[i];
      const priorityNorm = (c.priorityScore ?? 1) / 3;
      const cutoffNorm =
        c.timeToCutoffSec !== undefined
          ? Math.max(0, 1 - Math.max(0, c.timeToCutoffSec) / 14400)
          : 0;
      const distNorm = c.dist !== undefined ? Math.max(0, 1 - c.dist / 220) : 0;
      const picksNorm = Math.min(1, (c.picksPossible ?? (c.toteCount ?? 0)) / 8);
      const queueNorm =
        c.queueLen !== undefined ? Math.max(0, 1 - c.queueLen / 8) : 0;
      const score =
        priorityNorm * w.priority +
        cutoffNorm * w.timeToCutoff +
        distNorm * w.distance +
        picksNorm * w.picksPerVisit +
        queueNorm * w.queueLength;
      if (score > bestScore) {
        bestScore = score;
        bestIdx = i;
      }
    }
    return bestIdx;
  }

  const mode = cfg.builtinId;
  if (mode === 'fifo') {
    let bestIdx = 0;
    let bestVal = Infinity;
    for (let i = 0; i < candidates.length; i++) {
      const val = candidates[i].seqIndex ?? -(candidates[i].ageSec ?? 0);
      if (val < bestVal) {
        bestVal = val;
        bestIdx = i;
      }
    }
    return bestIdx;
  }

  if (mode === 'highest_priority') {
    // Strict lexicographic ranking:
    // 1. Priority class (higher priorityScore first: Same-Day 3 > Expedited 2 > Standard 1)
    // 2. Arrival time (older arrival first: larger ageSec, or smaller seqIndex if ageSec omitted)
    // 3. Cut-off time (smaller timeToCutoffSec first) as final tie-break only
    let bestIdx = 0;
    for (let i = 1; i < candidates.length; i++) {
      const a = candidates[i];
      const b = candidates[bestIdx];
      const prioDiff = (a.priorityScore ?? 1) - (b.priorityScore ?? 1);
      if (prioDiff !== 0) {
        if (prioDiff > 0) bestIdx = i;
        continue;
      }
      if (a.ageSec !== undefined && b.ageSec !== undefined && Math.abs(a.ageSec - b.ageSec) > 1e-6) {
        if (a.ageSec > b.ageSec) bestIdx = i;
        continue;
      }
      if (a.seqIndex !== undefined && b.seqIndex !== undefined && Math.abs(a.seqIndex - b.seqIndex) > 1e-6) {
        if (a.seqIndex < b.seqIndex) bestIdx = i;
        continue;
      }
      const cutA = a.timeToCutoffSec ?? Infinity;
      const cutB = b.timeToCutoffSec ?? Infinity;
      if (cutA < cutB) bestIdx = i;
    }
    return bestIdx;
  }

  if (mode === 'earliest_cutoff') {
    // Strict lexicographic ranking:
    // 1. Earliest remaining ship cut-off (smaller timeToCutoffSec first)
    // 2. Priority class (higher priorityScore first) as tie-break
    // 3. Arrival time (older arrival first) as final tie-break
    let bestIdx = 0;
    for (let i = 1; i < candidates.length; i++) {
      const a = candidates[i];
      const b = candidates[bestIdx];
      const cutA = a.timeToCutoffSec ?? Infinity;
      const cutB = b.timeToCutoffSec ?? Infinity;
      if (Math.abs(cutA - cutB) > 1e-6) {
        if (cutA < cutB) bestIdx = i;
        continue;
      }
      const prioDiff = (a.priorityScore ?? 1) - (b.priorityScore ?? 1);
      if (prioDiff !== 0) {
        if (prioDiff > 0) bestIdx = i;
        continue;
      }
      const ageA = a.ageSec ?? -(a.seqIndex ?? 0);
      const ageB = b.ageSec ?? -(b.seqIndex ?? 0);
      if (ageA > ageB) bestIdx = i;
    }
    return bestIdx;
  }

  if (mode === 'nearest_robot') {
    let bestIdx = 0;
    let bestDist = Infinity;
    for (let i = 0; i < candidates.length; i++) {
      const c = candidates[i];
      const penalty = c.batteryPct !== undefined && c.batteryPct < 30 ? 40 : 0;
      const val = (c.dist ?? 9999) + penalty;
      if (val < bestDist) {
        bestDist = val;
        bestIdx = i;
      }
    }
    return bestIdx;
  }

  if (mode === 'max_picks_per_visit') {
    let bestIdx = 0;
    let bestScore = -Infinity;
    for (let i = 0; i < candidates.length; i++) {
      const c = candidates[i];
      const score =
        (c.picksPossible ?? 0) * 20 +
        (c.hasSameSku ? 18 : 0) +
        (c.emptySections ?? 0) * 0.8 +
        (c.toteCount ?? 0) * 8 -
        (c.dist ?? 0) * 0.25 +
        (c.priorityScore ?? 0) * 3;
      if (score > bestScore) {
        bestScore = score;
        bestIdx = i;
      }
    }
    return bestIdx;
  }

  // workload_balance
  let bestIdx = 0;
  let bestLoad = Infinity;
  for (let i = 0; i < candidates.length; i++) {
    const c = candidates[i];
    const load = (c.queueLen ?? 0) * 10 + (c.dist ?? 0) * 0.15 + (c.fillPct ?? 0) * 0.05;
    if (load < bestLoad) {
      bestLoad = load;
      bestIdx = i;
    }
  }
  return bestIdx;
}

export function validateBundleJson(raw: unknown): {
  ok: boolean;
  bundle?: StrategyBundle;
  error?: string;
} {
  if (!raw || typeof raw !== 'object') {
    return { ok: false, error: 'JSON root must be an object.' };
  }
  const obj = raw as Partial<StrategyBundle>;
  if (!obj.name || typeof obj.name !== 'string') {
    return { ok: false, error: 'Missing required string field "name".' };
  }
  if (!obj.slots || typeof obj.slots !== 'object') {
    return { ok: false, error: 'Missing required object field "slots".' };
  }
  const requiredSlots: StrategySlot[] = [
    'orderRelease',
    'rackSelection',
    'robotAssignment',
    'stationAssignment',
    'stowLocation',
    'outboundSequencing',
  ];
  for (const s of requiredSlots) {
    const sc = obj.slots[s];
    if (!sc || typeof sc !== 'object') {
      return { ok: false, error: `Missing slot configuration "${s}".` };
    }
    if (!['builtin', 'weighted', 'custom_js'].includes(sc.mode)) {
      return { ok: false, error: `Invalid mode for slot "${s}".` };
    }
  }
  return {
    ok: true,
    bundle: {
      id: typeof obj.id === 'string' ? obj.id : `imported_${Date.now()}`,
      name: obj.name,
      description: typeof obj.description === 'string' ? obj.description : 'Imported strategy bundle',
      slots: obj.slots,
    },
  };
}
