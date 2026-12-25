export type RobotState =
  | 'idle'
  | 'empty_travel'
  | 'carrying'
  | 'queued'
  | 'at_station'
  | 'charging'
  | 'blocked'
  | 'broken';

export const ROBOT_STATES: readonly RobotState[] = [
  'idle',
  'empty_travel',
  'carrying',
  'queued',
  'at_station',
  'charging',
  'blocked',
  'broken',
] as const;

export const ROBOT_STATE_INDEX: Record<RobotState, number> = {
  idle: 0,
  empty_travel: 1,
  carrying: 2,
  queued: 3,
  at_station: 4,
  charging: 5,
  blocked: 6,
  broken: 7,
};

export const ROBOT_STATE_META: Record<
  RobotState,
  { label: string; short: string; color: string }
> = {
  idle: { label: 'Idle', short: 'IDL', color: '#64748b' },
  empty_travel: { label: 'Empty Travel', short: 'EMP', color: '#38bdf8' },
  carrying: { label: 'Carrying Rack', short: 'CRY', color: '#22c55e' },
  queued: { label: 'Queued', short: 'QUE', color: '#f59e0b' },
  at_station: { label: 'At Station', short: 'STN', color: '#a78bfa' },
  charging: { label: 'Charging', short: 'CHG', color: '#06b6d4' },
  blocked: { label: 'Blocked', short: 'BLK', color: '#fb923c' },
  broken: { label: 'Broken', short: 'BRK', color: '#ef4444' },
};

export type PriorityLevel = 'Same-Day' | 'Expedited' | 'Standard';
export const PRIORITY_LEVELS: readonly PriorityLevel[] = [
  'Same-Day',
  'Expedited',
  'Standard',
] as const;

export type VelocityClass = 'fast' | 'medium' | 'slow';
export type StationKind = 'inbound' | 'pick' | 'outbound';
export type StationHealthState = 'running' | 'busy' | 'problem' | 'idle';
export type RackKind = 'storage' | 'tote';

/** Accessible station type colors — distinct from robot state colors. */
export const STATION_TYPE_META: Record<
  StationKind,
  { label: string; short: string; prefix: string; color: string; bgClass: string; textClass: string; borderClass: string }
> = {
  inbound: {
    label: 'Inbound',
    short: 'IN',
    prefix: 'IN',
    color: '#2563eb',
    bgClass: 'bg-blue-600/20',
    textClass: 'text-blue-300',
    borderClass: 'border-blue-500/50',
  },
  pick: {
    label: 'Pick',
    short: 'PK',
    prefix: 'PK',
    color: '#9333ea',
    bgClass: 'bg-purple-600/20',
    textClass: 'text-purple-300',
    borderClass: 'border-purple-500/50',
  },
  outbound: {
    label: 'Outbound',
    short: 'OUT',
    prefix: 'OB',
    color: '#ea580c',
    bgClass: 'bg-orange-600/20',
    textClass: 'text-orange-300',
    borderClass: 'border-orange-500/50',
  },
};

/** Separate station health badge colors, always paired with icon & text label. */
export const STATION_HEALTH_META: Record<
  StationHealthState,
  { label: string; short: string; color: string; textClass: string; bgClass: string; borderClass: string; rank: number }
> = {
  problem: {
    label: 'Alert',
    short: 'ALT',
    color: '#dc2626',
    textClass: 'text-red-300',
    bgClass: 'bg-red-600/20',
    borderClass: 'border-red-500/60',
    rank: 0,
  },
  busy: {
    label: 'Busy',
    short: 'BSY',
    color: '#eab308',
    textClass: 'text-yellow-300',
    bgClass: 'bg-yellow-500/20',
    borderClass: 'border-yellow-500/60',
    rank: 1,
  },
  running: {
    label: 'Running',
    short: 'RUN',
    color: '#16a34a',
    textClass: 'text-emerald-300',
    bgClass: 'bg-emerald-600/20',
    borderClass: 'border-emerald-500/60',
    rank: 2,
  },
  idle: {
    label: 'Idle',
    short: 'IDL',
    color: '#64748b',
    textClass: 'text-slate-300',
    bgClass: 'bg-slate-600/20',
    borderClass: 'border-slate-500/50',
    rank: 3,
  },
};

export type StowRuleId =
  | 'priority'
  | 'fast_near_stations'
  | 'group_same_sku'
  | 'spread_sku'
  | 'group_destination'
  | 'emptiest_first';

export type StrategySlot =
  | 'orderRelease'
  | 'rackSelection'
  | 'robotAssignment'
  | 'stationAssignment'
  | 'stowLocation'
  | 'outboundSequencing';

export type BuiltinStrategyId =
  | 'fifo'
  | 'highest_priority'
  | 'earliest_cutoff'
  | 'nearest_robot'
  | 'max_picks_per_visit'
  | 'workload_balance';

export interface StrategyWeights {
  priority: number;
  timeToCutoff: number;
  distance: number;
  picksPerVisit: number;
  queueLength: number;
}

export interface DecisionStrategyConfig {
  mode: 'builtin' | 'weighted' | 'custom_js';
  builtinId: BuiltinStrategyId;
  weights: StrategyWeights;
  customCode: string;
}

export interface StrategyBundle {
  id: string;
  name: string;
  description: string;
  slots: Record<StrategySlot, DecisionStrategyConfig>;
}

export type ScenarioId =
  | 'normal'
  | 'holiday_peak'
  | 'inbound_surge'
  | 'same_day_rush'
  | 'tight_cutoff'
  | 'station_outage'
  | 'robot_shortage';

export type CutoffProfile = 'standard' | 'tight';

export interface SimConfig {
  seed: number;
  robotCount: number; // 50..2000, default 1000
  rackCount: number; // default 1500
  sectionCapacity: number; // default 24 units per storage section
  inboundStations: number; // default 20
  pickStations: number; // default 30
  outboundDocks: number; // default 10
  skuCount: number; // default 500
  maxQueueLength: number; // default 4
  tickSeconds: number; // fixed timestep, default 0.25s
  workerStowSec: number; // base stow time per unit batch
  workerPickSec: number; // base pick time per unit
  workerToteSec: number; // base tote load/unload time
  workerVariance: number; // 0..0.8 random variation fraction
  batteryDrainEmptyPerCell: number;
  batteryDrainCarryPerCell: number;
  batteryChargePerSec: number;
  batteryLowThreshold: number;
  orderArrivalRatePerMin: number; // base orders/min
  inboundArrivalIntervalSec: number; // shipment interval
  truckDispatchIntervalSec: number; // outbound truck departure interval
  sameDayShare: number;
  expeditedShare: number;
  stowRule: StowRuleId;
  scenarioId: ScenarioId;
  stuckThresholdSec: number;
  cutoffProfile?: CutoffProfile;
}

export const DEFAULT_CONFIG: SimConfig = {
  seed: 20261225,
  robotCount: 1000,
  rackCount: 1500,
  sectionCapacity: 24,
  inboundStations: 20,
  pickStations: 30,
  outboundDocks: 10,
  skuCount: 500,
  maxQueueLength: 4,
  tickSeconds: 0.25,
  workerStowSec: 3.0,
  workerPickSec: 2.2,
  workerToteSec: 4.0,
  workerVariance: 0.25,
  batteryDrainEmptyPerCell: 0.035,
  batteryDrainCarryPerCell: 0.07,
  batteryChargePerSec: 1.8,
  batteryLowThreshold: 22,
  orderArrivalRatePerMin: 18,
  inboundArrivalIntervalSec: 35,
  truckDispatchIntervalSec: 180,
  sameDayShare: 0.22,
  expeditedShare: 0.34,
  stowRule: 'fast_near_stations',
  scenarioId: 'normal',
  stuckThresholdSec: 25,
};

export interface SkuDef {
  id: number;
  code: string;
  name: string;
  velocity: VelocityClass;
  demandWeight: number;
  reorderPoint: number;
  preferredStationGroup: number; // 0..2
}

export interface RackSection {
  index: number; // 0..15 (row * 4 + col)
  row: number; // 0..3
  col: number; // 0..3
  kind: 'empty' | 'sku' | 'tote';
  capacity: number;
  skuId: number | null;
  qty: number;
  toteId: string | null;
  status: 'empty' | 'partial' | 'full' | 'reserved';
}

export interface ActiveRackTrip {
  taskType: 'stow' | 'pick' | 'outbound';
  orderId: string | null;
  stationId: string;
  robotId?: string | null;
  priority?: PriorityLevel;
  carrier?: string | null;
  startedAtSec: number;
  assignedRobotAtSec: number | null;
  pickedUpAtSec: number | null;
  arrivedQueueAtSec: number | null;
  enteredStationAtSec: number | null;
  leftStationAtSec: number | null;
  picksCount: number;
  congestionSec?: number;
  chargingSec?: number;
  faultSec?: number;
}

export interface RackTripRecord {
  id: number;
  rackId: string;
  taskType: 'stow' | 'pick' | 'outbound';
  orderId?: string | null;
  robotId?: string | null;
  stationId?: string | null;
  priority?: PriorityLevel | null;
  carrier?: string | null;
  late?: boolean;
  waitRobotSec: number;
  travelSec: number;
  congestionSec?: number;
  queueSec: number;
  stationSec: number;
  chargingSec?: number;
  faultSec?: number;
  returnSec: number;
  totalSec: number;
  picksCount: number;
  completedAtSec: number;
}

export interface RackEntity {
  id: string;
  index: number;
  kind: RackKind;
  homeX: number;
  homeY: number;
  x: number;
  y: number;
  laneEntryX: number;
  laneEntryY: number;
  status:
    | 'stored'
    | 'awaiting_robot'
    | 'moving'
    | 'queued'
    | 'at_inbound'
    | 'at_pick'
    | 'at_outbound'
    | 'returning'
    | 'on_hold';
  carriedByRobotId: string | null;
  reservedByTask: boolean;
  priorityHint: PriorityLevel | null;
  sections: RackSection[];
  totalUnits: number;
  totalCapacity: number;
  tripCount: number;
  totalWaitSec: number;
  totalTravelSec: number;
  totalQueueSec: number;
  totalStationSec: number;
  totalReturnSec: number;
  currentTrip: ActiveRackTrip | null;
  onHold?: boolean;
  manualOverride?: boolean;
  lastActiveSec?: number;
  activeTaskId?: string | null;
  tripHistory?: RackTripRecord[];
}

export type RobotTaskKind =
  | 'stow_pickup'
  | 'stow_deliver'
  | 'stow_return'
  | 'pick_pickup'
  | 'pick_deliver'
  | 'pick_return'
  | 'outbound_pickup'
  | 'outbound_deliver'
  | 'outbound_return'
  | 'charge'
  | 'multi_stop'
  | 'fill_ship_pick'
  | 'fill_ship_outbound';

export interface RobotTask {
  kind: RobotTaskKind;
  rackId: string | null;
  stationId: string | null;
  targetX: number;
  targetY: number;
  orderId: string | null;
  skuId: number | null;
  qty: number;
  toteId: string | null;
  createdAtSec: number;
  priority: PriorityLevel;
  managedTaskId?: string | null;
  outboundStationId?: string | null;
}

export interface RobotEntity {
  id: string;
  index: number;
  x: number;
  y: number;
  prevX: number;
  prevY: number;
  moveProgress: number; // 0..1 interpolation inside current cell transition
  moveCooldown: number; // seconds until next cell step
  state: RobotState;
  battery: number; // 0..100
  carryingRackId: string | null;
  task: RobotTask | null;
  route: number[]; // packed cell indices
  routeIdx: number;
  blockedSec: number;
  stuckSec: number;
  lastProgressX: number;
  lastProgressY: number;
  reroutes: number;
  completedTasks: number;
  totalCellsMoved: number;
  activeSec: number;
  idleSec: number;
  chargingSec: number;
  blockedTotalSec: number;
  chargerIdx: number | null;
  brokenUntilSec: number | null;
  paused?: boolean;
  emergencyStopped?: boolean;
  manualOverride?: boolean;
}

export interface StationEntity {
  id: string;
  index: number;
  kind: StationKind;
  x: number;
  y: number;
  queueCells: number[]; // ordered from farthest (tail) to closest (head)
  queueRackIds: string[];
  currentRackId: string | null;
  workerState: 'idle' | 'stowing' | 'picking' | 'loading_tote' | 'unloading_tote' | 'closed';
  workerTimer: number;
  workerTaskSummary: string;
  closed: boolean;
  activeToteIds: string[];
  completedUnits: number;
  completedRacks: number;
  completedTotes: number;
  busySec: number;
  queueWaitSumSec: number;
  queueSamples: number;
  carrier?: string;
  nextTruckDepartureSec?: number;
  truckDelaySec?: number;
  stagedToteIds?: string[];
  dispatchedTrucks?: number;
  stationGroup: number;
  paused?: boolean;
  priority?: PriorityLevel;
  workerTimerTotal?: number;
  handlingTimeSumSec?: number;
  handlingSamples?: number;
  lockedOut?: boolean;
  lockoutReason?: string;
}

export interface OrderLine {
  skuId: number;
  qtyOrdered: number;
  qtyAssigned: number;
  qtyPicked: number;
  qtyShipped: number;
}

export interface OrderEntity {
  id: string;
  priority: PriorityLevel;
  carrier: string;
  createdAtSec: number;
  cutoffSec: number;
  releasedAtSec: number | null;
  completedAtSec: number | null;
  shippedAtSec: number | null;
  status:
    | 'open'
    | 'released'
    | 'picking'
    | 'packed'
    | 'staged'
    | 'shipped'
    | 'late';
  lines: OrderLine[];
  toteId: string | null;
  assignedStationId: string | null;
  totalUnits: number;
  pickedUnits: number;
  late: boolean;
  atRisk: boolean;
  isTraced?: boolean;
}

export interface ToteEntity {
  id: string;
  orderId: string;
  priority: PriorityLevel;
  carrier: string;
  items: Record<number, number>; // skuId -> qty
  totalUnits: number;
  expectedUnits: number;
  status: 'filling' | 'full_at_station' | 'on_tote_rack' | 'staged' | 'shipped';
  stationId: string | null;
  toteRackId: string | null;
  toteSectionIdx: number | null;
  outboundDockId: string | null;
  createdAtSec: number;
  filledAtSec: number | null;
  stagedAtSec: number | null;
  shippedAtSec: number | null;
}

export interface InboundShipment {
  id: string;
  dockId: number;
  arrivedAtSec: number;
  items: { skuId: number; qtyReceived: number; qtyRemaining: number }[];
  totalReceived: number;
  totalRemaining: number;
  status: 'pending' | 'stowing' | 'completed';
}

export interface EventLogEntry {
  id: number;
  simTimeSec: number;
  level: 'info' | 'warn' | 'error' | 'recovery';
  category:
    | 'inbound'
    | 'stow'
    | 'order'
    | 'pick'
    | 'tote'
    | 'outbound'
    | 'ship'
    | 'robot'
    | 'deadlock'
    | 'fault'
    | 'recovery'
    | 'strategy'
    | 'inventory';
  message: string;
  robotId?: string;
  rackId?: string;
  orderId?: string;
  stationId?: string;
  skuId?: number;
  qty?: number;
}

export interface InventoryLedger {
  inboundDock: number;
  inStorage: number;
  inTotes: number;
  awaitingShipment: number;
  shipped: number;
  initialTotal: number;
  inboundReceivedTotal: number;
  expectedTotal: number;
  actualTotal: number;
  balanced: boolean;
  discrepancy: number;
  negativeCount: number;
}

export interface TracedUnitFlow {
  orderId: string | null;
  skuId: number | null;
  toteId: string | null;
  stages: {
    stage:
      | 'inbound_dock'
      | 'stowed_in_rack'
      | 'pick_released'
      | 'picked_into_tote'
      | 'loaded_on_tote_rack'
      | 'awaiting_shipment'
      | 'shipped';
    simTimeSec: number;
    detail: string;
  }[];
}

export interface BottleneckInfo {
  name: string;
  severity: 'nominal' | 'moderate' | 'high';
  utilizationPct: number;
  summary: string;
  supportingNumbers: { label: string; value: string }[];
}

export interface ThroughputPoint {
  simTimeSec: number;
  stowedPerHr: number;
  pickedPerHr: number;
  shippedPerHr: number;
  robotUtilPct: number;
  stationUtilPct: number;
  picksPerVisit: number;
  openOrders: number;
  lateOrders: number;
  blockedRobots: number;
  onTimePct?: number;
  avgRackTripSec?: number;
}

export interface PriorityMetrics {
  priority: PriorityLevel;
  total: number;
  open: number;
  inProgress: number;
  completed: number;
  shipped: number;
  late: number;
  atRisk: number;
  onTimePct: number;
}

export interface RackTimeSummary {
  tripsCount: number;
  avgWaitRobotSec: number;
  p95WaitRobotSec: number;
  avgTravelSec: number;
  p95TravelSec: number;
  avgQueueSec: number;
  p95QueueSec: number;
  avgStationSec: number;
  p95StationSec: number;
  avgReturnSec: number;
  p95ReturnSec: number;
  avgTotalSec: number;
  p95TotalSec: number;
}

export interface DashboardSummary {
  simTimeSec: number;
  tickCount: number;
  tickMsAvg: number;
  tickMsLast: number;
  simLagMs: number;
  robotStateCounts: Record<RobotState, number>;
  inventory: InventoryLedger;
  lowStockSkuCount: number;
  ordersTotal: number;
  ordersOpen: number;
  ordersInProgress: number;
  ordersCompleted: number;
  ordersShipped: number;
  ordersLate: number;
  ordersAtRisk: number;
  onTimeByPriority: PriorityMetrics[];
  unitsStowedTotal: number;
  unitsPickedTotal: number;
  unitsShippedTotal: number;
  stowedPerHour: number;
  pickedPerHour: number;
  shippedPerHour: number;
  picksPerRackVisit: number;
  robotUtilizationPct: number;
  inboundUtilPct: number;
  pickUtilPct: number;
  outboundUtilPct: number;
  dockUtilPct: number;
  chargerUtilPct: number;
  avgBatteryPct: number;
  stuckRobotCount: number;
  deadlockCount: number;
  briefWaitCount?: number;
  collisionCount: number;
  swapCollisionCount: number;
  rerouteCount: number;
  strategyFallbackCount: number;
  workerRestartCount: number;
  blockedAisleCount: number;
  rackTimeSummary: RackTimeSummary;
  bottleneck: BottleneckInfo;
  history: ThroughputPoint[];
  tracedFlow: TracedUnitFlow;
  inventoryPausedError: string | null;
  controlMode: ControlMode;
  emergencyStopAll: boolean;
  readyToDispatchPct: number;
  autoUnderfillAssign: boolean;
  manualAutoDispatches: number;
}

export interface CompactFloorSnapshot {
  width: number;
  height: number;
  simTimeSec: number;
  tickCount: number;
  robotCount: number;
  robotX: Float32Array;
  robotY: Float32Array;
  robotPrevX: Float32Array;
  robotPrevY: Float32Array;
  robotState: Uint8Array;
  robotBattery: Uint8Array;
  robotCarrying: Uint8Array;
  robotHasPriority: Uint8Array; // 0=none, 1=Standard, 2=Expedited, 3=Same-Day
  rackCount: number;
  rackX: Float32Array;
  rackY: Float32Array;
  rackKind: Uint8Array; // 0=storage, 1=tote
  rackFillPct: Uint8Array; // 0..100
  rackPriority: Uint8Array; // 0..3
  rackStatus: Uint8Array; // 0=stored, 1=moving, 2=at_station, 3=queued
  heatmap: Uint16Array; // per-cell cumulative robot traversals (decayed)
  blockedCells: Uint8Array; // 0/1 live blocked aisle mask
  restrictedCells: Uint8Array; // 0/1 safety restricted zone mask
  stationStatus: Uint8Array; // per station: 0=idle, 1=busy, 2=closed
  stationHealth: Uint8Array; // per station: 0=idle, 1=running, 2=busy, 3=problem
  stationQueueLen: Uint8Array;
  selectedRoute: Int32Array | null;
  selectedRobotIndex: number | null;
  previewRoute: Int32Array | null;
  highlightedRackIndex: number | null;
  highlightedStationIndex: number | null;
  highlightedRackIndices: Int32Array | null;
  highlightedRobotIndices: Int32Array | null;
}

export type ControlMode = 'automatic' | 'assisted' | 'manual';

export type ManualTaskType =
  | 'stow'
  | 'pick'
  | 'fill_and_ship'
  | 'outbound'
  | 'multi_stop'
  | 'return_storage'
  | 'charge';

export interface RouteStop {
  id: string;
  kind: 'inbound' | 'pick' | 'outbound' | 'cell' | 'storage' | 'charger';
  label: string;
  x: number;
  y: number;
  stationId?: string;
}

export interface ManagedTask {
  id: string;
  rackId: string | null;
  robotId: string | null;
  type: ManualTaskType;
  status: 'queued' | 'active' | 'completed' | 'failed' | 'cancelled';
  priority: PriorityLevel;
  stops: RouteStop[];
  currentStopIdx: number;
  createdAtSec: number;
  startedAtSec: number | null;
  completedAtSec: number | null;
  etaSec: number;
  carrier: string | null;
  reason: string;
  error?: string;
  isManual: boolean;
  canUndo: boolean;
  partialDispatch?: boolean;
}

export interface RackFinderItem {
  id: string;
  index: number;
  kind: RackKind;
  status: string;
  x: number;
  y: number;
  homeX: number;
  homeY: number;
  occupiedSections: number;
  totalUnits: number;
  totalCapacity: number;
  sectionFillPct: number;
  unitFillPct: number;
  priorityHint: PriorityLevel | null;
  earliestCutoffSec: number | null;
  idleSec: number;
  nearestStationDist: number;
  assignedRobotId: string | null;
  activeTaskId: string | null;
  skuCodes: string[];
  toteIds: string[];
  orderIds: string[];
  stationId: string | null;
  carrier: string | null;
  onHold: boolean;
  manualOverride: boolean;
}

export interface RackFillCheckResult {
  rackId: string;
  kind: RackKind;
  occupiedSections: number;
  freeSections: number;
  totalUnits: number;
  totalCapacity: number;
  freeUnitCapacity: number;
  sectionFillPct: number;
  unitFillPct: number;
  readyThresholdPct: number;
  meetsThreshold: boolean;
  hasInboundStow: boolean;
  inboundStowUnits: number;
  hasPickDemand: boolean;
  pickOrdersCount: number;
  hasCompatibleTotes: boolean;
  compatibleToteCount: number;
  compatiblePickStationId: string | null;
  compatibleOutboundStationId: string | null;
  compatibleInboundStationId: string | null;
  carrier: string | null;
  cutoffAtRisk: boolean;
  earliestCutoffSec: number | null;
  canPartialDispatch: boolean;
  suggestedTaskType: ManualTaskType | null;
  reason: string;
}

export interface TaskSuggestion {
  ok: boolean;
  rackId: string;
  taskType: ManualTaskType | null;
  robotId: string | null;
  inboundStationId: string | null;
  pickStationId: string | null;
  outboundStationId: string | null;
  etaSec: number;
  carrier: string | null;
  reason: string;
}

export interface BulkTaskProposal {
  rackId: string;
  kind: RackKind;
  sectionFillPct: number;
  occupiedSections: number;
  taskType: ManualTaskType | null;
  eligible: boolean;
  reason: string;
  stationId: string | null;
  outboundStationId: string | null;
  robotId: string | null;
}

export interface ManualActionLog {
  id: number;
  simTimeSec: number;
  objectType: 'rack' | 'robot' | 'station' | 'task' | 'mode' | 'system';
  objectId: string;
  action: string;
  before: string;
  after: string;
  ok: boolean;
  reason?: string;
}

export interface CommandResult {
  ok: boolean;
  reason?: string;
  taskId?: string;
  suggestion?: TaskSuggestion;
  reroutedRacks?: number;
}

export interface StationIncomingRack {
  rackId: string;
  robotId: string;
  taskKind: string;
  priority: PriorityLevel;
  distanceCells: number;
  etaSec: number;
  queued: boolean;
}

export interface StationMonitorRow {
  id: string;
  index: number;
  kind: StationKind;
  x: number;
  y: number;
  health: StationHealthState;
  healthLabel: string;
  healthReason: string;
  closed: boolean;
  paused: boolean;
  priority: PriorityLevel;
  workerState: string;
  currentRackId: string | null;
  queueLen: number;
  queueLimit: number;
  incomingCount: number;
  progressPct: number;
  unitsPerHour: number;
  utilizationPct: number;
  completedUnits: number;
  completedRacks: number;
  completedTotes: number;
  carrier?: string;
  projectedStatus?: 'on_time' | 'at_risk' | 'late';
  departureCountdownSec?: number;
}

export interface StationMonitorDetail extends StationMonitorRow {
  workerTaskSummary: string;
  queueRackIds: string[];
  incomingRacks: StationIncomingRack[];
  avgHandlingSec: number;
  avgWaitSec: number;
  recentEvents: EventLogEntry[];
  // Inbound metrics
  inboundInfo?: {
    shipmentId: string | null;
    unitsExpected: number;
    unitsReceived: number;
    unitsStowed: number;
    unitsRemaining: number;
  };
  // Pick metrics
  pickInfo?: {
    activeOrders: {
      orderId: string;
      priority: PriorityLevel;
      totalUnits: number;
      pickedUnits: number;
      remainingUnits: number;
      status: string;
      cutoffSec: number;
    }[];
    itemsPicked: number;
    itemsRemaining: number;
    totes: {
      id: string;
      orderId: string;
      priority: PriorityLevel;
      totalUnits: number;
      expectedUnits: number;
      fillPct: number;
      status: string;
    }[];
  };
  // Outbound metrics
  outboundInfo?: {
    carrier: string;
    truckLabel: string;
    totesExpected: number;
    totesArrived: number;
    totesLoaded: number;
    totesMissing: number;
    departureCountdownSec: number;
    projectedStatus: 'on_time' | 'at_risk' | 'late';
    dispatchedTrucks: number;
  };
}

export interface SkuInventoryRow {
  skuId: number;
  code: string;
  name: string;
  velocity: VelocityClass;
  inboundDock: number;
  inStorage: number;
  inTotes: number;
  awaitingShipment: number;
  shipped: number;
  totalOnHand: number;
  reorderPoint: number;
  lowStock: boolean;
}

export interface RackTableRow {
  id: string;
  index: number;
  kind: RackKind;
  status: string;
  totalUnits: number;
  totalCapacity: number;
  fillPct: number;
  tripCount: number;
  avgWaitSec: number;
  avgTravelSec: number;
  avgQueueSec: number;
  avgStationSec: number;
  avgReturnSec: number;
  avgTotalSec: number;
  priorityHint: PriorityLevel | null;
}

export interface RackLoadItem {
  skuId: number;
  code: string;
  name: string;
  velocity: VelocityClass;
  qtyAvailable: number;
  priority: PriorityLevel;
}

export type HealthStatus = 'Healthy' | 'Warning' | 'Failing';

export interface TestCaseResult {
  id: string;
  name: string;
  description: string;
  status: 'Not run' | 'Running' | 'Pass' | 'Fail';
  expected: string;
  actual: string;
  durationMs: number;
  seed: number;
  error?: string;
  details?: string;
}

export interface ComparisonRunResult {
  strategyId: string;
  strategyName: string;
  seed: number;
  simDurationSec: number;
  warmupSec?: number;
  measuredDurationSec?: number;
  ordersShipped: number;
  ordersLate: number;
  deadlinesReachedCount?: number;
  onTimeMeasurable?: boolean;
  onTimePct: number | null;
  sameDayOnTimePct: number | null;
  shippedPerHour: number;
  pickedPerHour: number;
  picksPerRackVisit: number;
  robotUtilPct: number;
  avgRackTripSec: number;
  p95RackTripSec: number;
  deadlocks: number;
  briefWaits?: number;
  collisions: number;
  inventoryBalanced: boolean;
  elapsedMs: number;
  totalDistanceCells?: number;
}

export type DelayCauseKey =
  | 'waitRobotSec'
  | 'travelSec'
  | 'congestionSec'
  | 'queueSec'
  | 'handlingSec'
  | 'chargingSec'
  | 'faultSec';

export interface DelayAnalysisRow {
  tripId: number;
  rackId: string;
  robotId: string | null;
  stationId: string | null;
  orderId: string | null;
  taskType: 'stow' | 'pick' | 'outbound';
  priority: PriorityLevel;
  late: boolean;
  slow: boolean;
  completedAtSec: number;
  waitRobotSec: number;
  travelSec: number;
  congestionSec: number;
  queueSec: number;
  handlingSec: number;
  chargingSec: number;
  faultSec: number;
  totalSec: number;
  partsSumSec: number;
  topCause: DelayCauseKey;
  topCauseLabel: string;
  suggestedAction: string;
}

export interface DelayCauseRank {
  key: DelayCauseKey;
  label: string;
  totalSec: number;
  sharePct: number;
  avgSec: number;
  tripCount: number;
  suggestedAction: string;
}

export interface DelayAnalysisResult {
  totalTripsAnalyzed: number;
  lateOrSlowCount: number;
  medianTotalSec: number;
  p90TotalSec: number;
  allBalanced: boolean;
  maxRoundingDiffSec: number;
  ranks: DelayCauseRank[];
  rows: DelayAnalysisRow[];
}

export interface RestrictedZone {
  id: string;
  name: string;
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  reason: string;
  active: boolean;
  createdAtSec: number;
  clearedAtSec: number | null;
}

export interface SafetyIncident {
  id: number;
  simTimeSec: number;
  kind: 'restricted_zone' | 'station_lockout' | 'robot_stop' | 'bypass_rejected' | 'restart_confirmed';
  targetId: string;
  cause: string;
  action: string;
  resolution: string;
  active: boolean;
  resolvedAtSec: number | null;
}

export interface SafetyStateSnapshot {
  zones: RestrictedZone[];
  lockedStationIds: string[];
  stoppedRobotIds: string[];
  incidents: SafetyIncident[];
  emergencyStopAll: boolean;
}

export interface MetricStats {
  mean: number;
  min: number;
  max: number;
  beatsFifoCount: number;
  tiesFifoCount: number;
  worseThanFifoCount: number;
}

export interface StrategyExperimentStrategySummary {
  strategyId: string;
  strategyName: string;
  runs: ComparisonRunResult[];
  avgRackTripSec: MetricStats;
  p95RackTripSec: MetricStats;
  onTimePct: MetricStats;
  onTimeMeasurable?: boolean;
  shippedPerHour: MetricStats;
  pickedPerHour?: MetricStats;
  totalDistanceCells: MetricStats;
  deadlocks?: MetricStats;
  briefWaits?: MetricStats;
  collisionsTotal?: number;
}

export interface StrategyExperimentReport {
  runId: string;
  label?: string;
  scenarioId: ScenarioId;
  cutoffProfile?: CutoffProfile;
  seeds: number[];
  ticksPerRun: number;
  warmupTicks?: number;
  simDurationSec: number;
  warmupSec?: number;
  measuredDurationSec?: number;
  onTimeMeasurable?: boolean;
  deadlinesReachedTotal?: number;
  completedAtIso: string;
  elapsedTotalMs: number;
  robotCount: number;
  orderArrivalRatePerMin: number;
  sameDayShare: number;
  expeditedShare: number;
  summaries: StrategyExperimentStrategySummary[];
}

export interface ExportDatasetBundle {
  runId: string;
  seed: number;
  strategyName: string;
  scenarioId: ScenarioId;
  simTimeSec: number;
  orders: Record<string, string | number | boolean | null>[];
  orderLines: Record<string, string | number | boolean | null>[];
  racks: Record<string, string | number | boolean | null>[];
  robots: Record<string, string | number | boolean | null>[];
  tasks: Record<string, string | number | boolean | null>[];
  stations: Record<string, string | number | boolean | null>[];
  events: Record<string, string | number | boolean | null>[];
  kpiCheck: {
    ordersTotal: number;
    ordersShipped: number;
    ordersLate: number;
    onTimePct: number;
    unitsShippedTotal: number;
    unitsOrderedTotal: number;
    unitsPickedTotal: number;
  };
}

export interface EndOfRunReport {
  generatedAtSimSec: number;
  scenarioId: ScenarioId;
  strategyName: string;
  metrics: {
    ordersShipped: number;
    ordersLate: number;
    onTimePct: number;
    stowedPerHour: number;
    pickedPerHour: number;
    shippedPerHour: number;
    picksPerRackVisit: number;
    robotUtilPct: number;
    pickUtilPct: number;
    inboundUtilPct: number;
    outboundUtilPct: number;
    avgRackTripSec: number;
    p95RackTripSec: number;
    deadlocks: number;
    collisions: number;
    inventoryBalanced: boolean;
  };
  suggestions: { title: string; reason: string; action: string }[];
}

export const CARRIERS = [
  'SwiftAir',
  'NorthLine',
  'MetroFreight',
  'PacificCargo',
] as const;

export const SCENARIO_PRESETS: Record<
  ScenarioId,
  { name: string; description: string; patch: Partial<SimConfig> }
> = {
  normal: {
    name: 'Normal Day',
    description: 'Balanced inbound replenishment and steady multi-priority demand.',
    patch: {
      robotCount: 1000,
      inboundStations: 20,
      pickStations: 30,
      outboundDocks: 10,
      orderArrivalRatePerMin: 18,
      inboundArrivalIntervalSec: 35,
      sameDayShare: 0.22,
      expeditedShare: 0.34,
      workerPickSec: 2.2,
      workerStowSec: 3.0,
    },
  },
  holiday_peak: {
    name: 'Holiday Peak',
    description: 'High order arrival rate (2.3× normal) with faster inbound replenishment.',
    patch: {
      robotCount: 1200,
      orderArrivalRatePerMin: 42,
      inboundArrivalIntervalSec: 22,
      sameDayShare: 0.28,
      expeditedShare: 0.4,
      workerPickSec: 2.0,
    },
  },
  inbound_surge: {
    name: 'Inbound Surge',
    description: 'Heavy dock arrivals stressing stow stations and rack storage capacity.',
    patch: {
      robotCount: 1000,
      orderArrivalRatePerMin: 14,
      inboundArrivalIntervalSec: 12,
      workerStowSec: 3.8,
      stowRule: 'emptiest_first',
    },
  },
  same_day_rush: {
    name: 'Same-Day Rush',
    description: 'Over 60% urgent Same-Day orders with high peak arrival pressure.',
    patch: {
      robotCount: 1000,
      orderArrivalRatePerMin: 26,
      sameDayShare: 0.62,
      expeditedShare: 0.25,
      inboundArrivalIntervalSec: 32,
      cutoffProfile: 'standard',
    },
  },
  tight_cutoff: {
    name: 'Tight Cut-Off Stress (Synthetic)',
    description: 'Overlapping 3–12 min cut-offs so late orders occur within 5–15 min windows and priorities diverge from deadlines.',
    patch: {
      robotCount: 160,
      rackCount: 280,
      skuCount: 120,
      inboundStations: 8,
      pickStations: 12,
      outboundDocks: 4,
      orderArrivalRatePerMin: 36,
      inboundArrivalIntervalSec: 20,
      truckDispatchIntervalSec: 60,
      sameDayShare: 0.28,
      expeditedShare: 0.4,
      workerPickSec: 2.0,
      cutoffProfile: 'tight',
    },
  },
  station_outage: {
    name: 'Station Outage',
    description: 'Reduced pick station capacity forcing queues and rerouting across remaining stations.',
    patch: {
      robotCount: 1000,
      pickStations: 16,
      inboundStations: 14,
      orderArrivalRatePerMin: 20,
    },
  },
  robot_shortage: {
    name: 'Robot Shortage',
    description: 'Constrained fleet (350 robots) testing task prioritization and rack wait times.',
    patch: {
      robotCount: 350,
      orderArrivalRatePerMin: 18,
      inboundArrivalIntervalSec: 35,
    },
  },
};

export const GRID_WIDTH = 160;
export const GRID_HEIGHT = 100;
