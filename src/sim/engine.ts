import {
  CELL_CHARGER,
  CELL_DOCK,
  CELL_QUEUE,
  CELL_STATION,
  CELL_STORAGE,
  CELL_WALL,
  DIR_ANY,
  DIR_E,
  DIR_N,
  DIR_S,
  DIR_W,
  MASK_E,
  MASK_N,
  MASK_S,
  MASK_W,
  WarehouseMap,
  buildWarehouseMap,
  cellIdx,
  cellX,
  cellY,
} from './map';
import { GridPathfinder } from './pathfinding';
import { SeededRng } from './rng';
import {
  BUILTIN_BUNDLES,
  PRIORITY_SCORE,
  StrategyCandidate,
  cloneBundle,
  selectByStrategy,
} from './strategies';
import {
  BottleneckInfo,
  BulkTaskProposal,
  CARRIERS,
  CommandResult,
  CompactFloorSnapshot,
  ControlMode,
  DashboardSummary,
  DelayAnalysisResult,
  DelayAnalysisRow,
  DelayCauseKey,
  DelayCauseRank,
  EndOfRunReport,
  EventLogEntry,
  ExportDatasetBundle,
  InboundShipment,
  InventoryLedger,
  ManagedTask,
  ManualActionLog,
  ManualTaskType,
  OrderEntity,
  OrderLine,
  PRIORITY_LEVELS,
  PriorityLevel,
  PriorityMetrics,
  ROBOT_STATES,
  ROBOT_STATE_INDEX,
  RackEntity,
  RackFillCheckResult,
  RackFinderItem,
  RackLoadItem,
  RackSection,
  RackTableRow,
  RackTimeSummary,
  RackTripRecord,
  RestrictedZone,
  RobotEntity,
  RobotState,
  RouteStop,
  SafetyIncident,
  SafetyStateSnapshot,
  ScenarioId,
  SimConfig,
  SkuDef,
  SkuInventoryRow,
  STATION_HEALTH_META,
  StationEntity,
  StationHealthState,
  StationIncomingRack,
  StationMonitorDetail,
  StationMonitorRow,
  StowRuleId,
  StrategyBundle,
  TaskSuggestion,
  ThroughputPoint,
  ToteEntity,
  TracedUnitFlow,
} from './types';

type InventoryBucket =
  | 'inboundDock'
  | 'inStorage'
  | 'inTotes'
  | 'awaitingShipment'
  | 'shipped';

const SKU_ADJECTIVES = [
  'Compact',
  'Precision',
  'Heavy-Duty',
  'Modular',
  'Thermal',
  'Acoustic',
  'Wireless',
  'Insulated',
  'Braided',
  'Anodized',
];
const SKU_NOUNS = [
  'Valve Kit',
  'Sensor Pack',
  'Adapter Set',
  'Filter Cartridge',
  'Drive Belt',
  'Power Module',
  'Bearing Unit',
  'Latch Assembly',
  'Seal Ring',
  'Cable Harness',
  'Bracket Pair',
  'Control Relay',
  'Nozzle Head',
  'Pump Impeller',
  'Optical Lens',
];

const DX = [0, 1, 0, -1];
const DY = [-1, 0, 1, 0];
const MOVE_MASK = [MASK_N, MASK_E, MASK_S, MASK_W];
const ST_HORIZON = 4;

function percentile(values: number[], p: number): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const idx = Math.min(
    sorted.length - 1,
    Math.max(0, Math.floor((p / 100) * sorted.length)),
  );
  return sorted[idx];
}

export class WarehouseEngine {
  public config: SimConfig;
  public strategy: StrategyBundle;
  public map: WarehouseMap;
  public pathfinder: GridPathfinder;
  private rng: SeededRng;

  public simTimeSec = 0;
  public tickCount = 0;
  public pausedOnError: string | null = null;

  public skus: SkuDef[] = [];
  public racks: RackEntity[] = [];
  public rackById = new Map<string, RackEntity>();
  public storageRacks: RackEntity[] = [];
  public toteRacks: RackEntity[] = [];

  public robots: RobotEntity[] = [];
  public robotById = new Map<string, RobotEntity>();

  public inboundStations: StationEntity[] = [];
  public pickStations: StationEntity[] = [];
  public outboundDocks: StationEntity[] = [];
  public allStations: StationEntity[] = [];
  public stationById = new Map<string, StationEntity>();

  public shipments: InboundShipment[] = [];
  public orders: OrderEntity[] = [];
  public orderById = new Map<string, OrderEntity>();
  public totes = new Map<string, ToteEntity>();

  // Per-SKU strict inventory buckets
  private skuInboundDock!: Int32Array;
  private skuInStorage!: Int32Array;
  private skuInTotes!: Int32Array;
  private skuAwaitingShipment!: Int32Array;
  private skuShipped!: Int32Array;
  private skuInitialTotal!: Int32Array;
  private skuInboundReceived!: Int32Array;

  // Occupancy & reservation arrays (robot index or -1)
  private occupancy!: Int32Array;
  private chargerOccupiedBy!: Int32Array;
  private heatmap!: Uint16Array;
  private cellLoad!: Float32Array;
  private spaceTimeRes!: Int32Array;

  // Counters & telemetry
  private nextShipmentSeq = 1;
  private nextOrderSeq = 1;
  private nextToteSeq = 1;
  private nextTripSeq = 1;
  private nextEventId = 1;
  private nextInboundArrivalSec = 8;
  private orderArrivalAccum = 0;
  private lastHistorySampleSec = 0;

  public unitsStowedTotal = 0;
  public unitsPickedTotal = 0;
  public unitsShippedTotal = 0;
  public rackPickVisits = 0;
  public totalPicksOnVisits = 0;

  public deadlockCount = 0;
  public briefWaitCount = 0;
  public onDeadlockRecord?: (rec: {
    simTimeSec: number;
    tick: number;
    kind: 'cycle' | 'stall';
    x: number;
    y: number;
    cellType: number;
    cause: 'head_on' | 'intersection' | 'station_entry' | 'station_exit' | 'parking' | 'charging';
    resolved: boolean;
    robotIds: string[];
    states: string[];
    carrying: boolean[];
    routes: { id: string; x: number; y: number; nextX: number; nextY: number; targetX: number; targetY: number; taskKind: string }[];
  }) => void;
  public collisionCount = 0;
  public swapCollisionCount = 0;
  public rerouteCount = 0;
  public strategyFallbackCount = 0;
  public workerRestartCount = 0;
  public blockedAisleCount = 0;

  // Event-log mirrored totals for Diagnostic Test 7 cross-check
  public eventLogStowedUnits = 0;
  public eventLogPickedUnits = 0;
  public eventLogShippedUnits = 0;
  public eventLogInboundUnits = 0;
  public eventLogShippedOrders = 0;

  public tickMsLast = 0;
  public tickMsAvg = 0;
  private tickMsSamples = 0;

  public events: EventLogEntry[] = [];
  public tripRecords: RackTripRecord[] = [];
  public history: ThroughputPoint[] = [];

  public tracedFlow: TracedUnitFlow = {
    orderId: null,
    skuId: null,
    toteId: null,
    stages: [],
  };

  // Manual control, task queue, and audit logging state
  public controlMode: ControlMode = 'automatic';
  public readyToDispatchPct = 90;
  public autoUnderfillAssign = false;
  public emergencyStopAll = false;
  public manualAutoDispatches = 0;
  public managedTasks: ManagedTask[] = [];
  public manualActionLog: ManualActionLog[] = [];
  private nextManagedTaskSeq = 1;
  private nextManualLogId = 1;
  private previewRouteCells: Int32Array | null = null;
  private highlightedRackIndex: number | null = null;
  private highlightedStationIndex: number | null = null;
  private autoUnderfillCooldownSec = 0;

  // Safety management state (restricted zones, station lockouts, faulty robot stops, incidents)
  private aisleBlockedMask!: Uint8Array;
  private restrictedMask!: Uint8Array;
  public restrictedZones: RestrictedZone[] = [];
  public safetyIncidents: SafetyIncident[] = [];
  private nextZoneSeq = 1;
  private nextIncidentId = 1;

  // Cached typed-array buffers for low-GC snapshots
  private snapRobotX!: Float32Array;
  private snapRobotY!: Float32Array;
  private snapRobotPrevX!: Float32Array;
  private snapRobotPrevY!: Float32Array;
  private snapRobotState!: Uint8Array;
  private snapRobotBattery!: Uint8Array;
  private snapRobotCarrying!: Uint8Array;
  private snapRobotPriority!: Uint8Array;

  private snapRackX!: Float32Array;
  private snapRackY!: Float32Array;
  private snapRackKind!: Uint8Array;
  private snapRackFill!: Uint8Array;
  private snapRackPriority!: Uint8Array;
  private snapRackStatus!: Uint8Array;

  private snapStationStatus!: Uint8Array;
  private snapStationHealth!: Uint8Array;
  private snapStationQueue!: Uint8Array;

  // Active task queues & pending SKU picks
  private pendingOrders = new Set<string>();
  private openOrders = new Set<string>();
  private activeStowShipments = new Set<string>();

  // Lightweight index of SKUs -> storage rack indices for O(1) lookup
  private skuToRacks: Set<number>[] = [];

  constructor(
    config: Partial<SimConfig> = {},
    strategy?: StrategyBundle,
  ) {
    this.config = { ...DEFAULT_ENGINE_CONFIG, ...config };
    this.strategy = strategy ? cloneBundle(strategy) : cloneBundle(BUILTIN_BUNDLES[0]);
    this.rng = new SeededRng(this.config.seed);
    this.map = buildWarehouseMap(
      this.config.inboundStations,
      this.config.pickStations,
      this.config.outboundDocks,
      this.config.maxQueueLength,
    );
    this.pathfinder = new GridPathfinder(this.map);
    this.initEntities();
  }

  private initEntities(): void {
    const c = this.config;
    const skuCount = Math.max(50, Math.min(2000, c.skuCount));

    // Allocate SKU inventory arrays
    this.skuInboundDock = new Int32Array(skuCount);
    this.skuInStorage = new Int32Array(skuCount);
    this.skuInTotes = new Int32Array(skuCount);
    this.skuAwaitingShipment = new Int32Array(skuCount);
    this.skuShipped = new Int32Array(skuCount);
    this.skuInitialTotal = new Int32Array(skuCount);
    this.skuInboundReceived = new Int32Array(skuCount);
    this.skuToRacks = Array.from({ length: skuCount }, () => new Set<number>());

    // Build SKUs with fast (15%), medium (35%), slow (50%) velocity tiers
    this.skus = [];
    for (let i = 0; i < skuCount; i++) {
      const frac = i / skuCount;
      const velocity = frac < 0.15 ? 'fast' : frac < 0.5 ? 'medium' : 'slow';
      const demandWeight =
        velocity === 'fast'
          ? this.rng.range(4.5, 9.0)
          : velocity === 'medium'
            ? this.rng.range(1.2, 3.0)
            : this.rng.range(0.2, 0.8);
      const adj = SKU_ADJECTIVES[i % SKU_ADJECTIVES.length];
      const noun = SKU_NOUNS[Math.floor(i / 2) % SKU_NOUNS.length];
      this.skus.push({
        id: i,
        code: `SKU-${String(i + 1).padStart(4, '0')}`,
        name: `${adj} ${noun} #${i + 1}`,
        velocity,
        demandWeight,
        reorderPoint: velocity === 'fast' ? 60 : velocity === 'medium' ? 30 : 12,
        preferredStationGroup: i % 3,
      });
    }

    // Build racks from deterministic map storage slots
    const maxSlots = this.map.storageSlots.length;
    const rackCount = Math.max(100, Math.min(maxSlots, c.rackCount));
    const storageRackTarget = Math.floor(rackCount * 0.82);

    // Sort slot indices so fast movers can naturally occupy slots closer to pick stations
    const slotIndices = Array.from({ length: maxSlots }, (_, i) => i);
    slotIndices.sort(
      (a, b) => this.map.storageSlots[a].distToPick - this.map.storageSlots[b].distToPick,
    );

    this.racks = [];
    this.rackById.clear();
    this.storageRacks = [];
    this.toteRacks = [];

    for (let i = 0; i < rackCount; i++) {
      const slot = this.map.storageSlots[slotIndices[i]];
      const isStorage = i < storageRackTarget;
      const kind = isStorage ? 'storage' : 'tote';
      const sections: RackSection[] = [];
      const cap = isStorage ? Math.max(1, c.sectionCapacity) : 1;
      for (let s = 0; s < 16; s++) {
        sections.push({
          index: s,
          row: Math.floor(s / 4),
          col: s % 4,
          kind: 'empty',
          capacity: cap,
          skuId: null,
          qty: 0,
          toteId: null,
          status: 'empty',
        });
      }
      const rack: RackEntity = {
        id: `R-${String(i + 1).padStart(4, '0')}`,
        index: i,
        kind,
        homeX: slot.x,
        homeY: slot.y,
        x: slot.x,
        y: slot.y,
        laneEntryX: slot.laneEntryX,
        laneEntryY: slot.laneEntryY,
        status: 'stored',
        carriedByRobotId: null,
        reservedByTask: false,
        priorityHint: null,
        sections,
        totalUnits: 0,
        totalCapacity: 16 * cap,
        tripCount: 0,
        totalWaitSec: 0,
        totalTravelSec: 0,
        totalQueueSec: 0,
        totalStationSec: 0,
        totalReturnSec: 0,
        currentTrip: null,
      };
      this.racks.push(rack);
      this.rackById.set(rack.id, rack);
      if (isStorage) this.storageRacks.push(rack);
      else this.toteRacks.push(rack);
    }

    // Seed initial inventory into storage racks (~55% fill, fast SKUs biased near pick stations)
    const fastSkus = this.skus.filter((s) => s.velocity === 'fast');
    const medSkus = this.skus.filter((s) => s.velocity === 'medium');
    const slowSkus = this.skus.filter((s) => s.velocity === 'slow');

    // Guarantee every SKU exists in at least 1 rack section for prompt picking
    for (let sId = 0; sId < skuCount; sId++) {
      const rack = this.storageRacks[sId % this.storageRacks.length];
      const emptySec = rack.sections.find((sec) => sec.kind === 'empty');
      if (emptySec) {
        const qty = this.rng.int(
          Math.max(4, Math.floor(c.sectionCapacity * 0.45)),
          Math.max(6, Math.floor(c.sectionCapacity * 0.85)),
        );
        this.seedSection(rack, emptySec, sId, qty);
      }
    }

    // Populate additional sections across storage racks (~45% remaining filled)
    for (let ri = 0; ri < this.storageRacks.length; ri++) {
      const rack = this.storageRacks[ri];
      const nearPick = ri < this.storageRacks.length * 0.35;
      for (let s = 0; s < 16; s++) {
        const sec = rack.sections[s];
        if (sec.kind !== 'empty') continue;
        if (this.rng.next() > 0.42) continue;
        const pool = nearPick
          ? this.rng.next() < 0.65
            ? fastSkus
            : medSkus
          : this.rng.next() < 0.55
            ? slowSkus
            : medSkus;
        const sku = this.rng.pick(pool);
        const qty = this.rng.int(
          Math.max(2, Math.floor(c.sectionCapacity * 0.3)),
          c.sectionCapacity,
        );
        this.seedSection(rack, sec, sku.id, qty);
      }
    }

    // Build stations
    this.inboundStations = this.map.inboundSlots.map((slot) => ({
      id: `IN-${String(slot.index + 1).padStart(2, '0')}`,
      index: slot.index,
      kind: 'inbound',
      x: slot.x,
      y: slot.y,
      queueCells: slot.queueCells,
      queueRackIds: [],
      currentRackId: null,
      workerState: 'idle',
      workerTimer: 0,
      workerTaskSummary: 'Waiting for rack',
      closed: false,
      activeToteIds: [],
      completedUnits: 0,
      completedRacks: 0,
      completedTotes: 0,
      busySec: 0,
      queueWaitSumSec: 0,
      queueSamples: 0,
      stationGroup: slot.stationGroup,
    }));

    this.pickStations = this.map.pickSlots.map((slot) => ({
      id: `PK-${String(slot.index + 1).padStart(2, '0')}`,
      index: slot.index,
      kind: 'pick',
      x: slot.x,
      y: slot.y,
      queueCells: slot.queueCells,
      queueRackIds: [],
      currentRackId: null,
      workerState: 'idle',
      workerTimer: 0,
      workerTaskSummary: 'Waiting for rack',
      closed: false,
      activeToteIds: [],
      completedUnits: 0,
      completedRacks: 0,
      completedTotes: 0,
      busySec: 0,
      queueWaitSumSec: 0,
      queueSamples: 0,
      stationGroup: slot.stationGroup,
    }));

    this.outboundDocks = this.map.outboundSlots.map((slot, i) => ({
      id: `OB-${String(slot.index + 1).padStart(2, '0')}`,
      index: slot.index,
      kind: 'outbound',
      x: slot.x,
      y: slot.y,
      queueCells: slot.queueCells,
      queueRackIds: [],
      currentRackId: null,
      workerState: 'idle',
      workerTimer: 0,
      workerTaskSummary: 'Awaiting tote rack',
      closed: false,
      activeToteIds: [],
      completedUnits: 0,
      completedRacks: 0,
      completedTotes: 0,
      busySec: 0,
      queueWaitSumSec: 0,
      queueSamples: 0,
      carrier: CARRIERS[i % CARRIERS.length],
      nextTruckDepartureSec: c.truckDispatchIntervalSec * (0.6 + (i % 4) * 0.2),
      truckDelaySec: 0,
      stagedToteIds: [],
      dispatchedTrucks: 0,
      stationGroup: slot.stationGroup,
    }));

    this.allStations = [
      ...this.inboundStations,
      ...this.pickStations,
      ...this.outboundDocks,
    ];
    this.stationById.clear();
    for (const st of this.allStations) this.stationById.set(st.id, st);

    // Initialize occupancy & heatmap
    this.occupancy = new Int32Array(this.map.size);
    this.occupancy.fill(-1);
    this.chargerOccupiedBy = new Int32Array(this.map.chargerCells.length);
    this.chargerOccupiedBy.fill(-1);
    this.heatmap = new Uint16Array(this.map.size);
    this.cellLoad = new Float32Array(this.map.size);
    this.spaceTimeRes = new Int32Array(this.map.size * ST_HORIZON);
    this.aisleBlockedMask = new Uint8Array(this.map.size);
    this.restrictedMask = new Uint8Array(this.map.size);
    this.restrictedZones = [];
    this.safetyIncidents = [];

    // Spawn robots uniquely on open lane cells (guaranteed zero collisions at t=0)
    const robotCount = Math.max(50, Math.min(2000, c.robotCount));
    const spawnPool = [...this.map.laneSpawnCells];
    // Deterministic Fisher-Yates shuffle
    for (let i = spawnPool.length - 1; i > 0; i--) {
      const j = this.rng.int(0, i);
      const tmp = spawnPool[i];
      spawnPool[i] = spawnPool[j];
      spawnPool[j] = tmp;
    }

    this.robots = [];
    this.robotById.clear();
    for (let i = 0; i < robotCount; i++) {
      const spawnIdx = spawnPool[i % spawnPool.length];
      let x = cellX(spawnIdx, this.map.width);
      let y = cellY(spawnIdx, this.map.width);
      // Ensure unique cell even if robotCount ever exceeded spawnPool
      if (this.occupancy[cellIdx(x, y, this.map.width)] !== -1) {
        const free = this.findNearestFreeCell(x, y);
        x = free.x;
        y = free.y;
      }
      this.occupancy[cellIdx(x, y, this.map.width)] = i;
      const robot: RobotEntity = {
        id: `AMR-${String(i + 1).padStart(4, '0')}`,
        index: i,
        x,
        y,
        prevX: x,
        prevY: y,
        moveProgress: 1,
        moveCooldown: 0,
        state: 'idle',
        battery: this.rng.range(45, 100),
        carryingRackId: null,
        task: null,
        route: [],
        routeIdx: 0,
        blockedSec: 0,
        stuckSec: 0,
        lastProgressX: x,
        lastProgressY: y,
        reroutes: 0,
        completedTasks: 0,
        totalCellsMoved: 0,
        activeSec: 0,
        idleSec: 0,
        chargingSec: 0,
        blockedTotalSec: 0,
        chargerIdx: null,
        brokenUntilSec: null,
      };
      this.robots.push(robot);
      this.robotById.set(robot.id, robot);
    }

    // Allocate snapshot typed arrays
    this.snapRobotX = new Float32Array(robotCount);
    this.snapRobotY = new Float32Array(robotCount);
    this.snapRobotPrevX = new Float32Array(robotCount);
    this.snapRobotPrevY = new Float32Array(robotCount);
    this.snapRobotState = new Uint8Array(robotCount);
    this.snapRobotBattery = new Uint8Array(robotCount);
    this.snapRobotCarrying = new Uint8Array(robotCount);
    this.snapRobotPriority = new Uint8Array(robotCount);

    this.snapRackX = new Float32Array(rackCount);
    this.snapRackY = new Float32Array(rackCount);
    this.snapRackKind = new Uint8Array(rackCount);
    this.snapRackFill = new Uint8Array(rackCount);
    this.snapRackPriority = new Uint8Array(rackCount);
    this.snapRackStatus = new Uint8Array(rackCount);

    this.snapStationStatus = new Uint8Array(this.allStations.length);
    this.snapStationHealth = new Uint8Array(this.allStations.length);
    this.snapStationQueue = new Uint8Array(this.allStations.length);

    // Seed initial inbound shipment + small starter order wave so warehouse starts active immediately
    this.spawnInboundShipment(true);
    for (let i = 0; i < 16; i++) {
      this.spawnOrder(i === 0);
    }

    this.logEvent(
      'info',
      'inventory',
      `Warehouse initialized with ${robotCount} robots, ${rackCount} racks, ${skuCount} SKUs, ${this.getInventoryLedger().initialTotal.toLocaleString()} initial units.`,
    );
  }

  private seedSection(
    rack: RackEntity,
    sec: RackSection,
    skuId: number,
    qty: number,
  ): void {
    sec.kind = 'sku';
    sec.skuId = skuId;
    sec.qty = qty;
    sec.status = qty >= sec.capacity ? 'full' : 'partial';
    rack.totalUnits += qty;
    this.skuInStorage[skuId] += qty;
    this.skuInitialTotal[skuId] += qty;
    this.skuToRacks[skuId].add(rack.index);
  }

  private findNearestFreeCell(cx: number, cy: number): { x: number; y: number } {
    for (let r = 1; r < 20; r++) {
      for (let dy = -r; dy <= r; dy++) {
        for (let dx = -r; dx <= r; dx++) {
          const nx = cx + dx;
          const ny = cy + dy;
          if (nx <= 1 || ny <= 1 || nx >= this.map.width - 2 || ny >= this.map.height - 2) {
            continue;
          }
          const idx = cellIdx(nx, ny, this.map.width);
          const t = this.map.cellType[idx];
          if (t !== CELL_WALL && t !== CELL_DOCK && this.occupancy[idx] === -1) {
            return { x: nx, y: ny };
          }
        }
      }
    }
    return { x: cx, y: cy };
  }

  private logEvent(
    level: EventLogEntry['level'],
    category: EventLogEntry['category'],
    message: string,
    extra: Partial<EventLogEntry> = {},
  ): void {
    const entry: EventLogEntry = {
      id: this.nextEventId++,
      simTimeSec: this.simTimeSec,
      level,
      category,
      message,
      ...extra,
    };
    this.events.push(entry);
    if (this.events.length > 4000) {
      this.events.splice(0, this.events.length - 4000);
    }
  }

  /**
   * Single atomic unit transfer enforcing non-negativity and conservation.
   */
  private transferUnits(
    skuId: number,
    from: InventoryBucket,
    to: InventoryBucket,
    qty: number,
  ): boolean {
    if (qty <= 0 || skuId < 0 || skuId >= this.skus.length) return false;
    const fromArr = this.bucketArray(from);
    const toArr = this.bucketArray(to);
    if (fromArr[skuId] < qty) {
      this.logEvent(
        'error',
        'inventory',
        `Rejected invalid transfer for ${this.skus[skuId].code}: requested ${qty} from ${from} (available ${fromArr[skuId]}).`,
        { skuId, qty },
      );
      return false;
    }
    fromArr[skuId] -= qty;
    toArr[skuId] += qty;
    return true;
  }

  private bucketArray(bucket: InventoryBucket): Int32Array {
    switch (bucket) {
      case 'inboundDock':
        return this.skuInboundDock;
      case 'inStorage':
        return this.skuInStorage;
      case 'inTotes':
        return this.skuInTotes;
      case 'awaitingShipment':
        return this.skuAwaitingShipment;
      case 'shipped':
        return this.skuShipped;
    }
  }

  /**
   * Deliberate fault-injection hooks ONLY for Diagnostic self-tests.
   */
  public debugInjectInventoryError(delta = 5): void {
    this.skuInStorage[0] = Math.max(0, this.skuInStorage[0] - delta);
    this.logEvent('warn', 'inventory', `Test fault injected: removed ${delta} phantom units from storage.`);
  }

  public debugInjectCollision(): void {
    if (this.robots.length >= 2) {
      const a = this.robots[0];
      const b = this.robots[1];
      b.x = a.x;
      b.y = a.y;
      b.prevX = a.x;
      b.prevY = a.y;
      this.logEvent('warn', 'robot', `Test fault injected: forced ${a.id} and ${b.id} onto (${a.x}, ${a.y}).`);
    }
  }

  public checkInventoryIntegrity(): InventoryLedger {
    let inboundDock = 0;
    let inStorage = 0;
    let inTotes = 0;
    let awaitingShipment = 0;
    let shipped = 0;
    let initialTotal = 0;
    let inboundReceivedTotal = 0;
    let negativeCount = 0;

    for (let i = 0; i < this.skus.length; i++) {
      const a = this.skuInboundDock[i];
      const b = this.skuInStorage[i];
      const c = this.skuInTotes[i];
      const d = this.skuAwaitingShipment[i];
      const e = this.skuShipped[i];
      if (a < 0 || b < 0 || c < 0 || d < 0 || e < 0) negativeCount++;
      inboundDock += a;
      inStorage += b;
      inTotes += c;
      awaitingShipment += d;
      shipped += e;
      initialTotal += this.skuInitialTotal[i];
      inboundReceivedTotal += this.skuInboundReceived[i];
    }

    const expectedTotal = initialTotal + inboundReceivedTotal;
    const actualTotal = inboundDock + inStorage + inTotes + awaitingShipment + shipped;
    const discrepancy = actualTotal - expectedTotal;
    return {
      inboundDock,
      inStorage,
      inTotes,
      awaitingShipment,
      shipped,
      initialTotal,
      inboundReceivedTotal,
      expectedTotal,
      actualTotal,
      balanced: discrepancy === 0 && negativeCount === 0,
      discrepancy,
      negativeCount,
    };
  }

  public checkCollisions(): { overlaps: number; swaps: number } {
    const seen = new Map<number, number>();
    let overlaps = 0;
    let swaps = 0;
    const w = this.map.width;
    for (let i = 0; i < this.robots.length; i++) {
      const r = this.robots[i];
      const key = cellIdx(r.x, r.y, w);
      if (seen.has(key)) overlaps++;
      else seen.set(key, i);
    }
    // Check head-on swaps from prev -> cur within last tick
    for (let i = 0; i < this.robots.length; i++) {
      const a = this.robots[i];
      if (a.x === a.prevX && a.y === a.prevY) continue;
      const otherIdx = seen.get(cellIdx(a.prevX, a.prevY, w));
      if (otherIdx !== undefined && otherIdx > i) {
        const b = this.robots[otherIdx];
        if (b.prevX === a.x && b.prevY === a.y) {
          swaps++;
        }
      }
    }
    return { overlaps, swaps };
  }

  /**
   * Advances simulation by one fixed discrete time step.
   */
  public step(): void {
    if (this.pausedOnError) return;

    const tStart = performance.now();
    const dt = this.config.tickSeconds;
    this.simTimeSec += dt;
    this.tickCount++;

    // Periodically decay heatmap slightly so live congestion stays visible
    if (this.tickCount % 80 === 0) {
      for (let i = 0; i < this.heatmap.length; i++) {
        if (this.heatmap[i] > 0) this.heatmap[i] = Math.floor(this.heatmap[i] * 0.92);
      }
    }

    // 1. Spawn new inbound shipments & orders
    this.updateArrivals(dt);

    // 2. Update stations (stow, pick, tote load, outbound unload, truck dispatch)
    this.updateStations(dt);

    // 3. Release open orders to pick stations
    this.releaseOrders();

    // 4. Dispatch tasks to idle robots (stow, pick, outbound, charging)
    this.dispatchTasks();

    // 5. Advance robot movement with strict cell reservation, no swaps, and deadlock recovery
    this.updateRobots(dt);

    // 6. Verify strict inventory conservation after every tick
    const ledger = this.checkInventoryIntegrity();
    if (!ledger.balanced) {
      const msg = `Inventory imbalance detected at t=${this.simTimeSec.toFixed(1)}s: expected ${ledger.expectedTotal}, actual ${ledger.actualTotal} (diff ${ledger.discrepancy}, negatives ${ledger.negativeCount}). Simulation paused.`;
      this.pausedOnError = msg;
      this.logEvent('error', 'inventory', msg);
    }

    // 7. Verify robot collisions
    const col = this.checkCollisions();
    if (col.overlaps > 0 || col.swaps > 0) {
      this.collisionCount += col.overlaps;
      this.swapCollisionCount += col.swaps;
    }

    // 8. Sample dashboard history every 15 simulated seconds
    if (this.simTimeSec - this.lastHistorySampleSec >= 15) {
      this.lastHistorySampleSec = this.simTimeSec;
      this.recordHistoryPoint();
    }

    const elapsed = performance.now() - tStart;
    this.tickMsLast = elapsed;
    this.tickMsSamples++;
    this.tickMsAvg =
      this.tickMsSamples === 1
        ? elapsed
        : this.tickMsAvg * 0.92 + elapsed * 0.08;
  }

  private updateArrivals(dt: number): void {
    // Inbound shipments
    if (this.simTimeSec >= this.nextInboundArrivalSec) {
      this.spawnInboundShipment(false);
      this.nextInboundArrivalSec =
        this.simTimeSec +
        this.rng.jitter(this.config.inboundArrivalIntervalSec, 0.25);
    }

    // Order arrivals
    const ratePerSec = this.config.orderArrivalRatePerMin / 60;
    this.orderArrivalAccum += ratePerSec * dt;
    while (this.orderArrivalAccum >= 1) {
      this.orderArrivalAccum -= 1;
      // Cap open+active orders reasonably so long stress tests stay crisp
      if (this.orders.length - this.eventLogShippedOrders < 450) {
        this.spawnOrder(false);
      }
    }
  }

  private spawnInboundShipment(initialTrace: boolean): void {
    const lineCount = this.rng.int(4, 8);
    const items: InboundShipment['items'] = [];
    let total = 0;

    for (let i = 0; i < lineCount; i++) {
      // Bias toward fast movers & low-stock SKUs
      const skuId =
        initialTrace && i === 0
          ? 0
          : this.rng.next() < 0.55
            ? this.rng.int(0, Math.max(0, Math.floor(this.skus.length * 0.25)))
            : this.rng.int(0, this.skus.length - 1);
      const qty = initialTrace && i === 0 ? 12 : this.rng.int(10, 28);
      items.push({ skuId, qtyReceived: qty, qtyRemaining: qty });
      this.skuInboundDock[skuId] += qty;
      this.skuInboundReceived[skuId] += qty;
      total += qty;
      this.eventLogInboundUnits += qty;
    }

    const shipment: InboundShipment = {
      id: `INB-${String(this.nextShipmentSeq++).padStart(4, '0')}`,
      dockId: this.rng.int(1, 10),
      arrivedAtSec: this.simTimeSec,
      items,
      totalReceived: total,
      totalRemaining: total,
      status: 'pending',
    };
    this.shipments.push(shipment);
    this.activeStowShipments.add(shipment.id);
    if (this.shipments.length > 200) {
      // Only trim completed shipments
      const idx = this.shipments.findIndex((s) => s.status === 'completed');
      if (idx !== -1) this.shipments.splice(idx, 1);
    }

    if (initialTrace && this.tracedFlow.stages.length === 0) {
      this.tracedFlow.skuId = items[0].skuId;
      this.tracedFlow.stages.push({
        stage: 'inbound_dock',
        simTimeSec: this.simTimeSec,
        detail: `${shipment.id} arrived at Dock ${shipment.dockId} with ${items[0].qtyReceived} units of ${this.skus[items[0].skuId].code}`,
      });
    }

    this.logEvent(
      'info',
      'inbound',
      `Shipment ${shipment.id} arrived at Dock ${shipment.dockId} (${total} units across ${lineCount} SKUs).`,
      { qty: total },
    );
  }

  private pickDemandSku(): number {
    // Fast-biased sampling without full table scan
    const r = this.rng.next();
    const n = this.skus.length;
    if (r < 0.55) {
      return this.rng.int(0, Math.max(0, Math.floor(n * 0.15) - 1));
    }
    if (r < 0.85) {
      return this.rng.int(
        Math.floor(n * 0.15),
        Math.max(Math.floor(n * 0.15), Math.floor(n * 0.5) - 1),
      );
    }
    return this.rng.int(Math.floor(n * 0.5), n - 1);
  }

  private spawnOrder(markTraced: boolean, forcedPriority?: PriorityLevel): OrderEntity {
    let priority: PriorityLevel = forcedPriority ?? 'Standard';
    if (!forcedPriority) {
      const r = this.rng.next();
      if (r < this.config.sameDayShare) priority = 'Same-Day';
      else if (r < this.config.sameDayShare + this.config.expeditedShare)
        priority = 'Expedited';
      else priority = 'Standard';
    }

    const lineCount = markTraced ? 1 : this.rng.int(1, 3);
    const lines: OrderLine[] = [];
    const usedSkus = new Set<number>();
    let totalUnits = 0;

    for (let i = 0; i < lineCount; i++) {
      let skuId = markTraced ? 0 : this.pickDemandSku();
      let tries = 0;
      while (usedSkus.has(skuId) && tries < 6) {
        skuId = this.pickDemandSku();
        tries++;
      }
      if (usedSkus.has(skuId)) continue;
      usedSkus.add(skuId);
      const qty = markTraced ? 2 : this.rng.int(1, 3);
      lines.push({
        skuId,
        qtyOrdered: qty,
        qtyAssigned: 0,
        qtyPicked: 0,
        qtyShipped: 0,
      });
      totalUnits += qty;
    }

    const isTight = this.config.cutoffProfile === 'tight' || this.config.scenarioId === 'tight_cutoff';
    // Standard profile: non-overlapping realistic horizons (Same-Day 15–25m, Expedited 40–60m, Standard 90–130m).
    // Tight profile (synthetic stress): overlapping 3–12m horizons so late orders occur within 5–15m runs
    // and Earliest Cut-Off genuinely diverges from Highest Priority.
    const cutoffOffset = isTight
      ? priority === 'Same-Day'
        ? 180 + this.rng.range(0, 240)
        : priority === 'Expedited'
          ? 240 + this.rng.range(0, 300)
          : 360 + this.rng.range(0, 360)
      : priority === 'Same-Day'
        ? 900 + this.rng.range(0, 600)
        : priority === 'Expedited'
          ? 2400 + this.rng.range(0, 1200)
          : 5400 + this.rng.range(0, 2400);

    const order: OrderEntity = {
      id: `ORD-${String(this.nextOrderSeq++).padStart(5, '0')}`,
      priority,
      carrier: this.rng.pick(CARRIERS),
      createdAtSec: this.simTimeSec,
      cutoffSec: this.simTimeSec + cutoffOffset,
      releasedAtSec: null,
      completedAtSec: null,
      shippedAtSec: null,
      status: 'open',
      lines,
      toteId: null,
      assignedStationId: null,
      totalUnits,
      pickedUnits: 0,
      late: false,
      atRisk: false,
      isTraced: markTraced,
    };

    this.orders.push(order);
    this.orderById.set(order.id, order);
    this.openOrders.add(order.id);

    if (markTraced) {
      this.tracedFlow.orderId = order.id;
      this.tracedFlow.skuId = lines[0].skuId;
    }

    if (this.orders.length > 2200) {
      const idx = this.orders.findIndex((o) => o.status === 'shipped');
      if (idx !== -1) {
        const removed = this.orders.splice(idx, 1)[0];
        this.orderById.delete(removed.id);
      }
    }

    return order;
  }

  private releaseOrders(): void {
    if (this.openOrders.size === 0) return;

    // Collect open pick stations with room for another active tote (max 6 totes per station)
    const openPickStations = this.pickStations.filter(
      (st) => !st.closed && st.activeToteIds.length < 6,
    );
    if (openPickStations.length === 0) return;

    // Sample up to 24 open orders for strategy scoring
    const pool: OrderEntity[] = [];
    for (const id of this.openOrders) {
      const o = this.orderById.get(id);
      if (o && o.status === 'open') {
        pool.push(o);
        if (pool.length >= 24) break;
      }
    }
    if (pool.length === 0) return;

    const releasesThisTick = Math.min(3, openPickStations.length, pool.length);
    for (let r = 0; r < releasesThisTick; r++) {
      if (pool.length === 0) break;
      const candidates: StrategyCandidate[] = pool.map((o) => {
        const orderNum = Number(o.id.replace('ORD-', '')) || 0;
        return {
          id: o.id,
          priorityScore: PRIORITY_SCORE[o.priority],
          timeToCutoffSec: o.cutoffSec - this.simTimeSec,
          ageSec: this.simTimeSec - o.createdAtSec,
          picksPossible: o.totalUnits,
          seqIndex: orderNum,
        };
      });
      const pickedIdx = selectByStrategy(
        'orderRelease',
        this.strategy.slots.orderRelease,
        candidates,
      );
      const order = pool.splice(pickedIdx, 1)[0];

      // Pick best station using strategy.stationAssignment
      const validStations = this.pickStations.filter(
        (st) => !st.closed && st.activeToteIds.length < 6,
      );
      if (validStations.length === 0) break;
      const stCandidates: StrategyCandidate[] = validStations.map((st) => ({
        id: st.id,
        queueLen: st.queueRackIds.length + st.activeToteIds.length * 0.5,
        dist: 0,
        seqIndex: st.index,
      }));
      const stIdx = selectByStrategy(
        'stationAssignment',
        this.strategy.slots.stationAssignment,
        stCandidates,
      );
      const station = validStations[stIdx];

      const toteId = `TOT-${String(this.nextToteSeq++).padStart(5, '0')}`;
      const tote: ToteEntity = {
        id: toteId,
        orderId: order.id,
        priority: order.priority,
        carrier: order.carrier,
        items: {},
        totalUnits: 0,
        expectedUnits: order.totalUnits,
        status: 'filling',
        stationId: station.id,
        toteRackId: null,
        toteSectionIdx: null,
        outboundDockId: null,
        createdAtSec: this.simTimeSec,
        filledAtSec: null,
        stagedAtSec: null,
        shippedAtSec: null,
      };
      this.totes.set(toteId, tote);
      station.activeToteIds.push(toteId);

      order.toteId = toteId;
      order.assignedStationId = station.id;
      order.releasedAtSec = this.simTimeSec;
      order.status = 'released';
      this.openOrders.delete(order.id);
      this.pendingOrders.add(order.id);

      if (order.isTraced) {
        this.tracedFlow.toteId = toteId;
        this.tracedFlow.stages.push({
          stage: 'pick_released',
          simTimeSec: this.simTimeSec,
          detail: `${order.id} assigned to ${station.id} (${toteId})`,
        });
      }

      this.logEvent(
        'info',
        'order',
        `Released ${order.id} (${order.priority}) to ${station.id} as ${toteId}.`,
        { orderId: order.id, stationId: station.id },
      );
    }

    // Flag at-risk / late flags for open/active orders
    for (const o of this.orders) {
      if (o.status === 'shipped') continue;
      const rem = o.cutoffSec - this.simTimeSec;
      o.late = rem < 0;
      o.atRisk = !o.late && rem < 420;
    }
  }

  private updateStations(dt: number): void {
    // Inbound stations
    for (const st of this.inboundStations) {
      if (st.closed) {
        st.workerState = 'closed';
        st.workerTaskSummary = 'Station closed';
        continue;
      }
      if (st.paused) {
        st.workerTaskSummary = 'Paused by operator';
        st.queueWaitSumSec += st.queueRackIds.length * dt;
        st.queueSamples += dt;
        continue;
      }
      if (st.currentRackId) {
        st.busySec += dt;
        st.workerTimer -= dt;
        if (st.workerTimer <= 0) {
          st.handlingTimeSumSec = (st.handlingTimeSumSec ?? 0) + (st.workerTimerTotal ?? this.config.workerStowSec);
          st.handlingSamples = (st.handlingSamples ?? 0) + 1;
          this.completeInboundStationWork(st);
        }
      } else {
        if (st.queueRackIds.length > 0) this.advanceStationQueue(st);
        st.workerState = 'idle';
        st.workerTaskSummary =
          st.queueRackIds.length > 0 ? 'Pulling queued rack' : 'Waiting for rack';
      }
      st.queueWaitSumSec += st.queueRackIds.length * dt;
      st.queueSamples += dt;
    }

    // Pick stations
    for (const st of this.pickStations) {
      if (st.closed) {
        st.workerState = 'closed';
        st.workerTaskSummary = 'Station closed';
        continue;
      }
      if (st.paused) {
        st.workerTaskSummary = 'Paused by operator';
        st.queueWaitSumSec += st.queueRackIds.length * dt;
        st.queueSamples += dt;
        continue;
      }
      // Try loading any full totes at station onto available tote racks
      this.tryLoadFullTotesAtStation(st);

      if (st.currentRackId) {
        st.busySec += dt;
        st.workerTimer -= dt;
        if (st.workerTimer <= 0) {
          st.handlingTimeSumSec = (st.handlingTimeSumSec ?? 0) + (st.workerTimerTotal ?? this.config.workerPickSec);
          st.handlingSamples = (st.handlingSamples ?? 0) + 1;
          this.completePickStationWork(st);
        }
      } else {
        if (st.queueRackIds.length > 0) this.advanceStationQueue(st);
        st.workerState = 'idle';
        st.workerTaskSummary =
          st.activeToteIds.length > 0
            ? `${st.activeToteIds.length} active tote(s)`
            : 'Waiting for order';
      }
      st.queueWaitSumSec += st.queueRackIds.length * dt;
      st.queueSamples += dt;
    }

    // Outbound docks
    for (const dock of this.outboundDocks) {
      if (dock.closed) {
        dock.workerState = 'closed';
        dock.workerTaskSummary = 'Dock closed';
        continue;
      }
      if (dock.paused) {
        dock.workerTaskSummary = 'Paused by operator';
        dock.queueWaitSumSec += dock.queueRackIds.length * dt;
        dock.queueSamples += dt;
        continue;
      }
      if (dock.currentRackId) {
        dock.busySec += dt;
        dock.workerTimer -= dt;
        if (dock.workerTimer <= 0) {
          dock.handlingTimeSumSec = (dock.handlingTimeSumSec ?? 0) + (dock.workerTimerTotal ?? this.config.workerToteSec);
          dock.handlingSamples = (dock.handlingSamples ?? 0) + 1;
          this.completeOutboundDockWork(dock);
        }
      } else {
        if (dock.queueRackIds.length > 0) this.advanceStationQueue(dock);
        dock.workerState = 'idle';
        dock.workerTaskSummary = `Staging: ${dock.stagedToteIds?.length ?? 0} tote(s)`;
      }
      dock.queueWaitSumSec += dock.queueRackIds.length * dt;
      dock.queueSamples += dt;

      // Truck departure check
      const depSec = (dock.nextTruckDepartureSec ?? 180) + (dock.truckDelaySec ?? 0);
      if (this.simTimeSec >= depSec) {
        this.dispatchTruck(dock);
        dock.truckDelaySec = 0;
        dock.nextTruckDepartureSec =
          this.simTimeSec + this.config.truckDispatchIntervalSec;
      }
    }
  }

  private completeInboundStationWork(st: StationEntity): void {
    const rack = st.currentRackId ? this.rackById.get(st.currentRackId) : null;
    if (!rack) {
      st.currentRackId = null;
      return;
    }
    const robot = rack.carriedByRobotId ? this.robotById.get(rack.carriedByRobotId) : null;
    const task = robot?.task;

    let stowed = 0;
    if (task && task.skuId !== null && task.qty > 0) {
      const skuId = task.skuId;
      const available = this.skuInboundDock[skuId];
      const targetQty = Math.min(task.qty, available);
      if (targetQty > 0) {
        // Place into matching partial section first, then empty section
        let rem = targetQty;
        for (const sec of rack.sections) {
          if (rem <= 0) break;
          if (sec.kind === 'sku' && sec.skuId === skuId && sec.qty < sec.capacity) {
            const add = Math.min(rem, sec.capacity - sec.qty);
            if (this.transferUnits(skuId, 'inboundDock', 'inStorage', add)) {
              sec.qty += add;
              sec.status = sec.qty >= sec.capacity ? 'full' : 'partial';
              rack.totalUnits += add;
              rem -= add;
              stowed += add;
            }
          }
        }
        for (const sec of rack.sections) {
          if (rem <= 0) break;
          if (sec.kind === 'empty') {
            const add = Math.min(rem, sec.capacity);
            if (this.transferUnits(skuId, 'inboundDock', 'inStorage', add)) {
              sec.kind = 'sku';
              sec.skuId = skuId;
              sec.qty = add;
              sec.status = sec.qty >= sec.capacity ? 'full' : 'partial';
              rack.totalUnits += add;
              this.skuToRacks[skuId].add(rack.index);
              rem -= add;
              stowed += add;
            }
          }
        }

        // Decrement shipment remaining tracker
        let toMark = stowed;
        for (const shId of this.activeStowShipments) {
          const sh = this.shipments.find((s) => s.id === shId);
          if (!sh) continue;
          for (const it of sh.items) {
            if (toMark <= 0) break;
            if (it.skuId === skuId && it.qtyRemaining > 0) {
              const d = Math.min(toMark, it.qtyRemaining);
              it.qtyRemaining -= d;
              sh.totalRemaining -= d;
              toMark -= d;
            }
          }
          if (sh.totalRemaining <= 0) {
            sh.status = 'completed';
            this.activeStowShipments.delete(sh.id);
          }
        }

        if (stowed > 0) {
          this.unitsStowedTotal += stowed;
          this.eventLogStowedUnits += stowed;
          st.completedUnits += stowed;
          st.completedRacks++;
          this.logEvent(
            'info',
            'stow',
            `Stowed ${stowed} units of ${this.skus[skuId].code} onto ${rack.id} at ${st.id}.`,
            { rackId: rack.id, stationId: st.id, skuId, qty: stowed },
          );
          if (
            this.tracedFlow.skuId === skuId &&
            !this.tracedFlow.stages.some((s) => s.stage === 'stowed_in_rack')
          ) {
            this.tracedFlow.stages.push({
              stage: 'stowed_in_rack',
              simTimeSec: this.simTimeSec,
              detail: `${stowed} units stowed on ${rack.id} at ${st.id}`,
            });
          }
        }
      }
    }

    // Release station and send robot to return rack to storage
    st.currentRackId = null;
    st.queueRackIds = st.queueRackIds.filter((id) => id !== rack.id);
    st.workerState = 'idle';
    if (rack.currentTrip) {
      rack.currentTrip.leftStationAtSec = this.simTimeSec;
    }
    rack.status = 'returning';
    if (robot) {
      this.assignReturnTask(robot, rack, 'stow_return');
    } else {
      rack.reservedByTask = false;
    }
    this.advanceStationQueue(st);
  }

  private completePickStationWork(st: StationEntity): void {
    const rack = st.currentRackId ? this.rackById.get(st.currentRackId) : null;
    if (!rack) {
      st.currentRackId = null;
      return;
    }
    const robot = rack.carriedByRobotId ? this.robotById.get(rack.carriedByRobotId) : null;
    let totalPickedOnRack = 0;

    // Fulfill all matching active totes at this pick station from this rack!
    for (const toteId of [...st.activeToteIds]) {
      const tote = this.totes.get(toteId);
      if (!tote || tote.status !== 'filling') continue;
      const order = this.orderById.get(tote.orderId);
      if (!order) continue;

      for (const line of order.lines) {
        let need = line.qtyOrdered - line.qtyPicked;
        if (need <= 0) continue;

        for (const sec of rack.sections) {
          if (need <= 0) break;
          if (sec.kind === 'sku' && sec.skuId === line.skuId && sec.qty > 0) {
            const take = Math.min(need, sec.qty);
            if (this.transferUnits(line.skuId, 'inStorage', 'inTotes', take)) {
              sec.qty -= take;
              rack.totalUnits -= take;
              if (sec.qty === 0) {
                sec.kind = 'empty';
                sec.skuId = null;
                sec.status = 'empty';
                // Update index if rack no longer has this SKU
                if (!rack.sections.some((s) => s.kind === 'sku' && s.skuId === line.skuId)) {
                  this.skuToRacks[line.skuId].delete(rack.index);
                }
              } else {
                sec.status = 'partial';
              }
              line.qtyPicked += take;
              order.pickedUnits += take;
              tote.items[line.skuId] = (tote.items[line.skuId] ?? 0) + take;
              tote.totalUnits += take;
              totalPickedOnRack += take;
              need -= take;

              if (order.isTraced && !this.tracedFlow.stages.some((s) => s.stage === 'picked_into_tote')) {
                this.tracedFlow.stages.push({
                  stage: 'picked_into_tote',
                  simTimeSec: this.simTimeSec,
                  detail: `Picked ${take}x ${this.skus[line.skuId].code} from ${rack.id} into ${tote.id}`,
                });
              }
            }
          }
        }
      }

      if (order.pickedUnits > 0 && order.status === 'released') {
        order.status = 'picking';
      }

      if (tote.totalUnits >= tote.expectedUnits) {
        tote.status = 'full_at_station';
        tote.filledAtSec = this.simTimeSec;
        order.status = 'packed';
        order.completedAtSec = this.simTimeSec;
        this.pendingOrders.delete(order.id);
        this.logEvent(
          'info',
          'pick',
          `Order ${order.id} picked completely into ${tote.id} at ${st.id}.`,
          { orderId: order.id, stationId: st.id, rackId: rack.id, qty: tote.totalUnits },
        );
      }
    }

    if (totalPickedOnRack > 0) {
      this.unitsPickedTotal += totalPickedOnRack;
      this.eventLogPickedUnits += totalPickedOnRack;
      this.rackPickVisits++;
      this.totalPicksOnVisits += totalPickedOnRack;
      st.completedUnits += totalPickedOnRack;
      st.completedRacks++;
      if (rack.currentTrip) rack.currentTrip.picksCount += totalPickedOnRack;
      this.logEvent(
        'info',
        'pick',
        `Picked ${totalPickedOnRack} units from ${rack.id} at ${st.id}.`,
        { rackId: rack.id, stationId: st.id, qty: totalPickedOnRack },
      );
    }

    this.tryLoadFullTotesAtStation(st);

    // If this rack is executing a managed fill_and_ship task, route it directly to outbound dock with compatible totes!
    const activeManaged = robot?.task?.managedTaskId
      ? this.managedTasks.find((mt) => mt.id === robot.task?.managedTaskId)
      : undefined;
    if (
      activeManaged &&
      activeManaged.type === 'fill_and_ship' &&
      rack.kind === 'tote' &&
      robot?.task
    ) {
      // Load compatible full totes at this pick station matching rack carrier (or adopting first tote's carrier)
      this.loadCompatibleTotesOntoRackAtStation(rack, st);
      st.currentRackId = null;
      st.queueRackIds = st.queueRackIds.filter((id) => id !== rack.id);
      st.workerState = 'idle';
      this.advanceStationQueue(st);

      const carrier = this.getToteRackCarrier(rack);
      const outDock =
        (robot.task.outboundStationId
          ? this.stationById.get(robot.task.outboundStationId)
          : undefined) ??
        this.outboundDocks.find((d) => !d.closed && (!carrier || d.carrier === carrier)) ??
        this.outboundDocks.find((d) => !d.closed);
      if (outDock) {
        if (!outDock.queueRackIds.includes(rack.id)) outDock.queueRackIds.push(rack.id);
        const slotPos = this.getStationSlotTarget(outDock, rack.id);
        robot.task.kind = 'outbound_deliver';
        robot.task.stationId = outDock.id;
        robot.task.targetX = slotPos.x;
        robot.task.targetY = slotPos.y;
        robot.state = 'carrying';
        robot.route = [];
        robot.routeIdx = 0;
        rack.status = 'moving';
        activeManaged.currentStopIdx = Math.min(activeManaged.stops.length - 1, 1);
        this.logEvent(
          'info',
          'tote',
          `Fill-and-ship ${rack.id} departing ${st.id} for outbound dock ${outDock.id} (${rack.totalUnits}/16 totes).`,
          { rackId: rack.id, robotId: robot.id, stationId: outDock.id },
        );
        return;
      }
    }

    st.currentRackId = null;
    st.queueRackIds = st.queueRackIds.filter((id) => id !== rack.id);
    st.workerState = 'idle';
    if (rack.currentTrip) rack.currentTrip.leftStationAtSec = this.simTimeSec;
    rack.status = 'returning';
    if (robot) {
      this.assignReturnTask(robot, rack, 'pick_return');
    } else {
      rack.reservedByTask = false;
    }
    this.advanceStationQueue(st);
  }

  private tryLoadFullTotesAtStation(st: StationEntity): void {
    const fullIds = st.activeToteIds.filter((id) => {
      const t = this.totes.get(id);
      return t && t.status === 'full_at_station';
    });
    if (fullIds.length === 0) return;

    for (const toteId of fullIds) {
      const tote = this.totes.get(toteId);
      if (!tote) continue;
      // Find a stored tote rack with an empty section (prefer tote racks already carrying totes for the same carrier)
      let targetRack =
        this.toteRacks.find(
          (r) =>
            !r.reservedByTask &&
            r.status === 'stored' &&
            r.totalUnits > 0 &&
            r.totalUnits < 16 &&
            r.priorityHint === tote.priority,
        ) ??
        this.toteRacks.find(
          (r) => !r.reservedByTask && r.status === 'stored' && r.totalUnits < 16,
        );
      if (!targetRack) continue;
      const emptySec = targetRack.sections.find((s) => s.kind === 'empty');
      if (!emptySec) continue;

      emptySec.kind = 'tote';
      emptySec.toteId = tote.id;
      emptySec.qty = tote.totalUnits;
      emptySec.status = 'full';
      targetRack.totalUnits += 1; // counts totes loaded on tote rack
      if (
        !targetRack.priorityHint ||
        PRIORITY_SCORE[tote.priority] > PRIORITY_SCORE[targetRack.priorityHint]
      ) {
        targetRack.priorityHint = tote.priority;
      }

      tote.status = 'on_tote_rack';
      tote.toteRackId = targetRack.id;
      tote.toteSectionIdx = emptySec.index;
      st.activeToteIds = st.activeToteIds.filter((id) => id !== toteId);
      st.completedTotes++;

      const order = this.orderById.get(tote.orderId);
      if (order?.isTraced && !this.tracedFlow.stages.some((s) => s.stage === 'loaded_on_tote_rack')) {
        this.tracedFlow.stages.push({
          stage: 'loaded_on_tote_rack',
          simTimeSec: this.simTimeSec,
          detail: `${tote.id} loaded into ${targetRack.id} section [${emptySec.row + 1},${emptySec.col + 1}]`,
        });
      }

      this.logEvent(
        'info',
        'tote',
        `Loaded full tote ${tote.id} (${tote.totalUnits}u) onto tote rack ${targetRack.id} section ${emptySec.index + 1}.`,
        { rackId: targetRack.id, orderId: tote.orderId, stationId: st.id },
      );
    }
  }

  private completeOutboundDockWork(dock: StationEntity): void {
    const rack = dock.currentRackId ? this.rackById.get(dock.currentRackId) : null;
    if (!rack) {
      dock.currentRackId = null;
      return;
    }
    const robot = rack.carriedByRobotId ? this.robotById.get(rack.carriedByRobotId) : null;
    let unloadedTotes = 0;
    let unloadedUnits = 0;

    for (const sec of rack.sections) {
      if (sec.kind !== 'tote' || !sec.toteId) continue;
      const tote = this.totes.get(sec.toteId);
      if (!tote) continue;

      for (const [skuStr, qty] of Object.entries(tote.items)) {
        const skuId = Number(skuStr);
        if (qty > 0 && this.transferUnits(skuId, 'inTotes', 'awaitingShipment', qty)) {
          unloadedUnits += qty;
        }
      }

      tote.status = 'staged';
      tote.outboundDockId = dock.id;
      tote.stagedAtSec = this.simTimeSec;
      tote.toteRackId = null;
      tote.toteSectionIdx = null;
      if (!dock.stagedToteIds) dock.stagedToteIds = [];
      dock.stagedToteIds.push(tote.id);

      const order = this.orderById.get(tote.orderId);
      if (order) {
        order.status = 'staged';
        if (order.isTraced && !this.tracedFlow.stages.some((s) => s.stage === 'awaiting_shipment')) {
          this.tracedFlow.stages.push({
            stage: 'awaiting_shipment',
            simTimeSec: this.simTimeSec,
            detail: `${tote.id} staged at ${dock.id} (${dock.carrier}) awaiting truck`,
          });
        }
      }

      sec.kind = 'empty';
      sec.toteId = null;
      sec.qty = 0;
      sec.status = 'empty';
      unloadedTotes++;
    }

    rack.totalUnits = 0;
    rack.priorityHint = null;
    dock.completedTotes += unloadedTotes;
    dock.completedRacks++;
    dock.completedUnits += unloadedUnits;

    if (unloadedTotes > 0) {
      this.logEvent(
        'info',
        'outbound',
        `Unloaded ${unloadedTotes} tote(s) (${unloadedUnits} units) from ${rack.id} at ${dock.id} (${dock.carrier}).`,
        { rackId: rack.id, stationId: dock.id, qty: unloadedUnits },
      );
    }

    dock.currentRackId = null;
    dock.queueRackIds = dock.queueRackIds.filter((id) => id !== rack.id);
    dock.workerState = 'idle';
    if (rack.currentTrip) rack.currentTrip.leftStationAtSec = this.simTimeSec;
    rack.status = 'returning';
    if (robot) {
      this.assignReturnTask(robot, rack, 'outbound_return');
    } else {
      rack.reservedByTask = false;
    }
    this.advanceStationQueue(dock);
  }

  private advanceStationQueue(st: StationEntity): void {
    const w = this.map.width;
    // In a strict one-way single-file station corridor, robots physically inside the
    // queue/station lane cannot pass each other. Order physically-present racks
    // closest-to-station first so a rack cannot block another rack that was logically
    // enqueued earlier but has not yet entered the lane. Strategy order is preserved
    // for all racks still traveling in the aisles.
    if (st.queueRackIds.length > 1) {
      const laneSet = new Set<number>(st.queueCells);
      laneSet.add(cellIdx(st.x, st.y, w));
      const inLane: { rid: string; dist: number; origIdx: number }[] = [];
      const enRoute: string[] = [];
      for (let i = 0; i < st.queueRackIds.length; i++) {
        const rid = st.queueRackIds[i];
        const rk = this.rackById.get(rid);
        const rb = rk?.carriedByRobotId ? this.robotById.get(rk.carriedByRobotId) : null;
        if (rb && laneSet.has(cellIdx(rb.x, rb.y, w))) {
          const dist = Math.abs(rb.x - st.x) + Math.abs(rb.y - st.y);
          inLane.push({ rid, dist, origIdx: i });
        } else {
          enRoute.push(rid);
        }
      }
      if (inLane.length > 0) {
        inLane.sort((a, b) => (a.dist !== b.dist ? a.dist - b.dist : a.origIdx - b.origIdx));
        st.queueRackIds = [...inLane.map((e) => e.rid), ...enRoute];
      }
    }

    for (let i = 0; i < st.queueRackIds.length; i++) {
      const rid = st.queueRackIds[i];
      const rk = this.rackById.get(rid);
      if (!rk || !rk.carriedByRobotId) continue;
      const rb = this.robotById.get(rk.carriedByRobotId);
      if (!rb || !rb.task) continue;
      if (
        rb.task.kind !== 'stow_deliver' &&
        rb.task.kind !== 'pick_deliver' &&
        rb.task.kind !== 'outbound_deliver'
      ) {
        continue;
      }
      if (i === 0 && !st.currentRackId) {
        rb.task.targetX = st.x;
        rb.task.targetY = st.y;
      } else {
        const qOffset = st.currentRackId ? i : Math.max(0, i - 1);
        const qIdx = Math.max(0, st.queueCells.length - 1 - qOffset);
        const qCell = st.queueCells[qIdx];
        if (qCell !== undefined) {
          rb.task.targetX = cellX(qCell, w);
          rb.task.targetY = cellY(qCell, w);
        }
      }
      if (rb.state === 'queued' && (rb.x !== rb.task.targetX || rb.y !== rb.task.targetY)) {
        rb.state = 'carrying';
        rb.route = [];
        rb.routeIdx = 0;
        rb.stuckSec = 0;
      }
    }
  }

  private getStationSlotTarget(st: StationEntity, rackId: string): { x: number; y: number } {
    let pos = st.queueRackIds.indexOf(rackId);
    if (pos === -1) {
      st.queueRackIds.push(rackId);
      pos = st.queueRackIds.length - 1;
    }
    if (pos === 0 && !st.currentRackId) {
      return { x: st.x, y: st.y };
    }
    const qIdx = Math.max(0, st.queueCells.length - 1 - Math.max(0, pos - 1));
    const qCell = st.queueCells[qIdx];
    if (qCell !== undefined) {
      return { x: cellX(qCell, this.map.width), y: cellY(qCell, this.map.width) };
    }
    return { x: st.x, y: st.y };
  }

  private dispatchTruck(dock: StationEntity): void {
    const staged = dock.stagedToteIds ?? [];
    if (staged.length === 0) return;

    let shippedUnits = 0;
    let shippedOrders = 0;
    for (const toteId of staged) {
      const tote = this.totes.get(toteId);
      if (!tote) continue;
      for (const [skuStr, qty] of Object.entries(tote.items)) {
        const skuId = Number(skuStr);
        if (qty > 0 && this.transferUnits(skuId, 'awaitingShipment', 'shipped', qty)) {
          shippedUnits += qty;
        }
      }
      tote.status = 'shipped';
      tote.shippedAtSec = this.simTimeSec;
      const order = this.orderById.get(tote.orderId);
      if (order) {
        order.status = 'shipped';
        order.shippedAtSec = this.simTimeSec;
        order.late = this.simTimeSec > order.cutoffSec;
        order.atRisk = false;
        for (const l of order.lines) l.qtyShipped = l.qtyPicked;
        shippedOrders++;
        this.eventLogShippedOrders++;
        if (order.isTraced && !this.tracedFlow.stages.some((s) => s.stage === 'shipped')) {
          this.tracedFlow.stages.push({
            stage: 'shipped',
            simTimeSec: this.simTimeSec,
            detail: `${order.id} shipped on ${dock.carrier} from ${dock.id} (${order.late ? 'Late' : 'On Time'})`,
          });
        }
      }
      this.totes.delete(toteId);
    }

    dock.stagedToteIds = [];
    dock.dispatchedTrucks = (dock.dispatchedTrucks ?? 0) + 1;
    this.unitsShippedTotal += shippedUnits;
    this.eventLogShippedUnits += shippedUnits;

    this.logEvent(
      'info',
      'ship',
      `Truck departed ${dock.id} (${dock.carrier}) with ${shippedOrders} order(s), ${shippedUnits} units.`,
      { stationId: dock.id, qty: shippedUnits },
    );
  }

  private dispatchTasks(): void {
    // Advance queued managed tasks if a robot became available
    this.promoteQueuedManagedTasks();

    // Respect global Emergency Stop & Manual mode (zero new automatic assignments!)
    if (this.emergencyStopAll || this.controlMode === 'manual') {
      return;
    }

    // Optional underfilled rack auto-assign rule (OFF by default)
    if (this.autoUnderfillAssign && this.simTimeSec >= this.autoUnderfillCooldownSec) {
      this.autoUnderfillCooldownSec = this.simTimeSec + 10;
      const underfilled = this.toteRacks.find(
        (r) =>
          !r.reservedByTask &&
          !r.onHold &&
          !r.manualOverride &&
          r.status === 'stored' &&
          r.totalUnits > 0 &&
          (r.totalUnits / 16) * 100 < this.readyToDispatchPct,
      );
      if (underfilled) {
        const chk = this.checkRackFill(underfilled.id);
        if (chk && chk.hasCompatibleTotes && chk.compatiblePickStationId && chk.compatibleOutboundStationId) {
          this.assignManualTask({
            rackId: underfilled.id,
            taskType: 'fill_and_ship',
            pickStationId: chk.compatiblePickStationId,
            outboundStationId: chk.compatibleOutboundStationId,
            priority: underfilled.priorityHint ?? 'Standard',
            isManual: false,
            reason: 'Auto-assign underfilled rule',
          });
        }
      }
    }

    // 1. Collect idle robots needing charging or ready for work
    const idleRobots: RobotEntity[] = [];
    for (const r of this.robots) {
      if (r.emergencyStopped || r.paused || r.manualOverride) continue;
      if (r.state === 'broken') {
        if (r.brokenUntilSec !== null && this.simTimeSec >= r.brokenUntilSec) {
          r.state = 'idle';
          r.brokenUntilSec = null;
          this.logEvent('recovery', 'recovery', `${r.id} repaired and returned to service.`, {
            robotId: r.id,
          });
        }
        continue;
      }
      if (r.state === 'idle' && !r.task) {
        if (r.battery < this.config.batteryLowThreshold) {
          this.assignChargeTask(r);
        } else {
          idleRobots.push(r);
        }
      }
    }
    if (idleRobots.length === 0) return;

    // 2. Dispatch outbound tote racks (high priority — clears completed orders & frees tote racks!)
    const readyToteRacks = this.toteRacks.filter(
      (r) =>
        !r.reservedByTask &&
        !r.onHold &&
        !r.manualOverride &&
        r.status === 'stored' &&
        r.totalUnits > 0,
    );
    if (readyToteRacks.length > 0 && idleRobots.length > 0) {
      const openDocks = this.outboundDocks.filter(
        (d) => !d.closed && d.queueRackIds.length < this.config.maxQueueLength,
      );
      if (openDocks.length > 0) {
        const maxOut = Math.min(8, readyToteRacks.length, openDocks.length, idleRobots.length);
        for (let k = 0; k < maxOut; k++) {
          const candidates: StrategyCandidate[] = readyToteRacks.slice(0, 20).map((r) => {
            const ageInfo = this.earliestArrivalOnToteRack(r);
            return {
              id: r.id,
              priorityScore: ageInfo.maxPriorityScore,
              timeToCutoffSec: this.earliestCutoffOnToteRack(r),
              ageSec: this.simTimeSec - ageInfo.minCreatedAtSec,
              toteCount: r.totalUnits,
              dist: 154 - r.x,
              seqIndex: ageInfo.minOrderSeq,
            };
          });
          const rIdx = selectByStrategy(
            'outboundSequencing',
            this.strategy.slots.outboundSequencing,
            candidates,
          );
          const rack = readyToteRacks.splice(rIdx, 1)[0];
          const dock = openDocks[k % openDocks.length];
          const robot = this.pickRobotForRack(idleRobots, rack, 'outbound_pickup');
          if (!robot) break;
          this.startRackTrip(robot, rack, dock, 'outbound', null, null, 0);
        }
      }
    }

    // 3. Dispatch pick racks for active orders at pick stations
    const pickStationsNeedingWork = this.pickStations.filter(
      (st) =>
        !st.closed &&
        st.activeToteIds.length > 0 &&
        st.queueRackIds.length < this.config.maxQueueLength,
    );
    if (pickStationsNeedingWork.length > 0 && idleRobots.length > 0) {
      // Limit dispatches per tick for smooth pacing
      const maxPickDispatches = Math.min(
        10,
        pickStationsNeedingWork.length,
        idleRobots.length,
      );
      for (let d = 0; d < maxPickDispatches; d++) {
        if (idleRobots.length === 0) break;
        const st = pickStationsNeedingWork[
          (this.tickCount + d) % pickStationsNeedingWork.length
        ];
        // Gather needed SKUs across active filling totes at this station
        const neededSkus = new Map<number, { qty: number; priority: PriorityLevel; cutoff: number; createdAtSec: number; orderSeq: number; orderId: string }>();
        for (const toteId of st.activeToteIds) {
          const tote = this.totes.get(toteId);
          if (!tote || tote.status !== 'filling') continue;
          const order = this.orderById.get(tote.orderId);
          if (!order) continue;
          const oSeq = Number(order.id.replace('ORD-', '')) || 0;
          for (const l of order.lines) {
            const rem = l.qtyOrdered - l.qtyPicked;
            if (rem <= 0) continue;
            const prev = neededSkus.get(l.skuId);
            if (!prev) {
              neededSkus.set(l.skuId, {
                qty: rem,
                priority: order.priority,
                cutoff: order.cutoffSec,
                createdAtSec: order.createdAtSec,
                orderSeq: oSeq,
                orderId: order.id,
              });
            } else {
              prev.qty += rem;
              if (PRIORITY_SCORE[order.priority] > PRIORITY_SCORE[prev.priority]) {
                prev.priority = order.priority;
                prev.orderId = order.id;
              }
              if (order.cutoffSec < prev.cutoff) prev.cutoff = order.cutoffSec;
              if (order.createdAtSec < prev.createdAtSec) {
                prev.createdAtSec = order.createdAtSec;
                prev.orderSeq = oSeq;
              }
            }
          }
        }
        if (neededSkus.size === 0) continue;

        // Gather candidate unreserved storage racks holding any needed SKU
        const candidateRacksMap = new Map<number, { rack: RackEntity; picksPossible: number; prio: PriorityLevel; cutoff: number; createdAtSec: number; orderSeq: number; orderId: string }>();
        for (const [skuId, info] of neededSkus) {
          const rackIdxSet = this.skuToRacks[skuId];
          let checked = 0;
          for (const ri of rackIdxSet) {
            const rack = this.racks[ri];
            if (!rack || rack.reservedByTask || rack.onHold || rack.manualOverride || rack.status !== 'stored') continue;
            const avail = this.countSkuOnRack(rack, skuId);
            if (avail <= 0) continue;
            const prev = candidateRacksMap.get(ri);
            const hit = Math.min(avail, info.qty);
            if (prev) {
              prev.picksPossible += hit;
              if (PRIORITY_SCORE[info.priority] > PRIORITY_SCORE[prev.prio]) {
                prev.prio = info.priority;
              }
              if (info.cutoff < prev.cutoff) prev.cutoff = info.cutoff;
              if (info.createdAtSec < prev.createdAtSec) {
                prev.createdAtSec = info.createdAtSec;
                prev.orderSeq = info.orderSeq;
              }
            } else {
              candidateRacksMap.set(ri, {
                rack,
                picksPossible: hit,
                prio: info.priority,
                cutoff: info.cutoff,
                createdAtSec: info.createdAtSec,
                orderSeq: info.orderSeq,
                orderId: info.orderId,
              });
            }
            if (++checked >= 6) break;
          }
        }

        const candList = Array.from(candidateRacksMap.values());
        if (candList.length === 0) continue;

        const stratCands: StrategyCandidate[] = candList.map((entry) => ({
          id: entry.rack.id,
          dist: Math.abs(st.x - entry.rack.x) + Math.abs(st.y - entry.rack.y),
          picksPossible: entry.picksPossible,
          priorityScore: PRIORITY_SCORE[entry.prio],
          timeToCutoffSec: entry.cutoff - this.simTimeSec,
          ageSec: this.simTimeSec - entry.createdAtSec,
          fillPct: (entry.rack.totalUnits / Math.max(1, entry.rack.totalCapacity)) * 100,
          seqIndex: entry.orderSeq,
        }));
        const chosenIdx = selectByStrategy(
          'rackSelection',
          this.strategy.slots.rackSelection,
          stratCands,
        );
        const chosen = candList[chosenIdx];
        const robot = this.pickRobotForRack(idleRobots, chosen.rack, 'pick_pickup');
        if (!robot) break;

        this.startRackTrip(robot, chosen.rack, st, 'pick', chosen.orderId, null, chosen.picksPossible);
      }
    }

    // 4. Dispatch inbound stow racks
    if (this.activeStowShipments.size > 0 && idleRobots.length > 0) {
      const openInbound = this.inboundStations.filter(
        (st) => !st.closed && st.queueRackIds.length < this.config.maxQueueLength,
      );
      if (openInbound.length > 0) {
        const shId = this.activeStowShipments.values().next().value;
        const sh = shId ? this.shipments.find((s) => s.id === shId) : null;
        if (sh) {
          const item = sh.items.find((it) => it.qtyRemaining > 0);
          if (item) {
            const targetRack = this.chooseStowRack(item.skuId, this.config.stowRule);
            if (targetRack) {
              const st = openInbound[this.tickCount % openInbound.length];
              const robot = this.pickRobotForRack(idleRobots, targetRack, 'stow_pickup');
              if (robot) {
                const qty = Math.min(item.qtyRemaining, this.config.sectionCapacity * 2);
                this.startRackTrip(robot, targetRack, st, 'stow', null, item.skuId, qty);
              }
            }
          }
        }
      }
    }
  }

  private earliestCutoffOnToteRack(rack: RackEntity): number {
    let minCutoff = Infinity;
    for (const sec of rack.sections) {
      if (sec.kind === 'tote' && sec.toteId) {
        const t = this.totes.get(sec.toteId);
        const o = t ? this.orderById.get(t.orderId) : undefined;
        if (o && o.cutoffSec < minCutoff) minCutoff = o.cutoffSec;
      }
    }
    return minCutoff === Infinity ? 3600 : minCutoff - this.simTimeSec;
  }

  private earliestArrivalOnToteRack(rack: RackEntity): {
    minCreatedAtSec: number;
    minOrderSeq: number;
    maxPriorityScore: number;
  } {
    let minCreatedAtSec = Infinity;
    let minOrderSeq = Infinity;
    let maxPriorityScore = rack.priorityHint ? PRIORITY_SCORE[rack.priorityHint] : 1;
    for (const sec of rack.sections) {
      if (sec.kind === 'tote' && sec.toteId) {
        const t = this.totes.get(sec.toteId);
        const o = t ? this.orderById.get(t.orderId) : undefined;
        if (o) {
          if (PRIORITY_SCORE[o.priority] > maxPriorityScore) {
            maxPriorityScore = PRIORITY_SCORE[o.priority];
          }
          if (o.createdAtSec < minCreatedAtSec) {
            minCreatedAtSec = o.createdAtSec;
            minOrderSeq = Number(o.id.replace('ORD-', '')) || rack.index;
          }
        }
      }
    }
    return {
      minCreatedAtSec: minCreatedAtSec === Infinity ? this.simTimeSec : minCreatedAtSec,
      minOrderSeq: minOrderSeq === Infinity ? rack.index : minOrderSeq,
      maxPriorityScore,
    };
  }

  private countSkuOnRack(rack: RackEntity, skuId: number): number {
    let total = 0;
    for (const sec of rack.sections) {
      if (sec.kind === 'sku' && sec.skuId === skuId) total += sec.qty;
    }
    return total;
  }

  public chooseStowRack(skuId: number, rule: StowRuleId): RackEntity | null {
    const sku = this.skus[skuId];
    const pool = this.storageRacks.filter(
      (r) => !r.reservedByTask && r.status === 'stored' && r.totalUnits < r.totalCapacity,
    );
    if (pool.length === 0) return null;

    // Evaluate a deterministic sample of up to 48 candidate racks for speed
    const step = Math.max(1, Math.floor(pool.length / 48));
    const sample: RackEntity[] = [];
    for (let i = 0; i < pool.length && sample.length < 48; i += step) {
      sample.push(pool[i]);
    }

    if (rule === 'emptiest_first') {
      sample.sort((a, b) => a.totalUnits - b.totalUnits);
      return sample[0];
    }
    if (rule === 'fast_near_stations') {
      sample.sort((a, b) => {
        const scoreA = sku?.velocity === 'fast' ? a.x : -a.x;
        const scoreB = sku?.velocity === 'fast' ? b.x : -b.x;
        return scoreB - scoreA;
      });
      return sample[0];
    }
    if (rule === 'group_same_sku') {
      const match = sample.find((r) => this.countSkuOnRack(r, skuId) > 0);
      if (match) return match;
      return sample.sort((a, b) => a.totalUnits - b.totalUnits)[0];
    }
    if (rule === 'spread_sku') {
      const nonMatch = sample.find((r) => this.countSkuOnRack(r, skuId) === 0);
      if (nonMatch) return nonMatch;
      return sample[0];
    }
    if (rule === 'group_destination') {
      const targetGroup = sku?.preferredStationGroup ?? 0;
      const targetY = (targetGroup + 0.5) * (this.map.height / 3);
      sample.sort((a, b) => Math.abs(a.y - targetY) - Math.abs(b.y - targetY));
      return sample[0];
    }
    // priority rule
    const targetX = sku?.velocity === 'fast' ? 120 : sku?.velocity === 'medium' ? 80 : 40;
    sample.sort((a, b) => Math.abs(a.x - targetX) - Math.abs(b.x - targetX));
    return sample[0];
  }

  private pickRobotForRack(
    idleRobots: RobotEntity[],
    rack: RackEntity,
    taskKind: string,
  ): RobotEntity | null {
    if (idleRobots.length === 0) return null;
    // Sample up to 24 idle robots to keep assignment sub-millisecond with 1,000+ robots
    const sampleSize = Math.min(24, idleRobots.length);
    const sample: { r: RobotEntity; poolIdx: number }[] = [];
    const stride = Math.max(1, Math.floor(idleRobots.length / sampleSize));
    for (let i = 0; i < idleRobots.length && sample.length < sampleSize; i += stride) {
      sample.push({ r: idleRobots[i], poolIdx: i });
    }
    const candidates: StrategyCandidate[] = sample.map(({ r }) => ({
      id: r.id,
      dist: Math.abs(r.x - rack.x) + Math.abs(r.y - rack.y),
      batteryPct: r.battery,
      seqIndex: r.index,
      priorityScore: taskKind === 'outbound_pickup' ? 3 : 2,
    }));
    const idx = selectByStrategy(
      'robotAssignment',
      this.strategy.slots.robotAssignment,
      candidates,
    );
    const chosen = sample[idx];
    idleRobots.splice(chosen.poolIdx, 1);
    return chosen.r;
  }

  private startRackTrip(
    robot: RobotEntity,
    rack: RackEntity,
    station: StationEntity,
    taskType: 'stow' | 'pick' | 'outbound',
    orderId: string | null,
    skuId: number | null,
    qty: number,
  ): void {
    rack.reservedByTask = true;
    rack.status = 'awaiting_robot';
    if (!station.queueRackIds.includes(rack.id)) {
      station.queueRackIds.push(rack.id);
    }
    rack.currentTrip = {
      taskType,
      orderId,
      stationId: station.id,
      robotId: robot.id,
      priority: rack.priorityHint ?? 'Standard',
      carrier: station.carrier ?? (rack.kind === 'tote' ? this.getToteRackCarrier(rack) : null),
      startedAtSec: this.simTimeSec,
      assignedRobotAtSec: this.simTimeSec,
      pickedUpAtSec: null,
      arrivedQueueAtSec: null,
      enteredStationAtSec: null,
      leftStationAtSec: null,
      picksCount: 0,
      congestionSec: 0,
      chargingSec: 0,
      faultSec: 0,
    };

    const kind =
      taskType === 'stow'
        ? 'stow_pickup'
        : taskType === 'pick'
          ? 'pick_pickup'
          : 'outbound_pickup';

    robot.task = {
      kind,
      rackId: rack.id,
      stationId: station.id,
      targetX: rack.x,
      targetY: rack.y,
      orderId,
      skuId,
      qty,
      toteId: null,
      createdAtSec: this.simTimeSec,
      priority: rack.priorityHint ?? 'Standard',
    };
    robot.state = 'empty_travel';
    robot.route = [];
    robot.routeIdx = 0;
    robot.stuckSec = 0;
    robot.lastProgressX = robot.x;
    robot.lastProgressY = robot.y;
  }

  private assignReturnTask(
    robot: RobotEntity,
    rack: RackEntity,
    kind: 'stow_return' | 'pick_return' | 'outbound_return',
  ): void {
    robot.task = {
      kind,
      rackId: rack.id,
      stationId: null,
      targetX: rack.homeX,
      targetY: rack.homeY,
      orderId: null,
      skuId: null,
      qty: 0,
      toteId: null,
      createdAtSec: this.simTimeSec,
      priority: 'Standard',
    };
    robot.state = 'carrying';
    robot.route = [];
    robot.routeIdx = 0;
    robot.stuckSec = 0;
    robot.lastProgressX = robot.x;
    robot.lastProgressY = robot.y;
  }

  private assignChargeTask(robot: RobotEntity): void {
    // Pick nearest free charger
    let bestIdx = -1;
    let bestDist = Infinity;
    for (let i = 0; i < this.map.chargerCells.length; i++) {
      if (this.chargerOccupiedBy[i] !== -1) continue;
      const cell = this.map.chargerCells[i];
      const cx = cellX(cell, this.map.width);
      const cy = cellY(cell, this.map.width);
      const dist = Math.abs(robot.x - cx) + Math.abs(robot.y - cy);
      if (dist < bestDist) {
        bestDist = dist;
        bestIdx = i;
      }
    }
    if (bestIdx === -1) return;
    this.chargerOccupiedBy[bestIdx] = robot.index;
    const cell = this.map.chargerCells[bestIdx];
    robot.chargerIdx = bestIdx;
    robot.task = {
      kind: 'charge',
      rackId: null,
      stationId: null,
      targetX: cellX(cell, this.map.width),
      targetY: cellY(cell, this.map.width),
      orderId: null,
      skuId: null,
      qty: 0,
      toteId: null,
      createdAtSec: this.simTimeSec,
      priority: 'Standard',
    };
    robot.state = 'empty_travel';
    robot.route = [];
    robot.routeIdx = 0;
  }

  private isDirectedMoveAllowed(
    fromIdx: number,
    toIdx: number,
    w: number,
    targetIdx: number,
  ): boolean {
    const fx = cellX(fromIdx, w);
    const fy = cellY(fromIdx, w);
    const tx = cellX(toIdx, w);
    const ty = cellY(toIdx, w);
    const dx = tx - fx;
    const dy = ty - fy;
    let mask = 0;
    if (dx === 0 && dy === -1) mask = MASK_N;
    else if (dx === 1 && dy === 0) mask = MASK_E;
    else if (dx === 0 && dy === 1) mask = MASK_S;
    else if (dx === -1 && dy === 0) mask = MASK_W;
    else return false;
    if ((this.map.allowedDirs[fromIdx] & mask) !== 0) return true;
    const ft = this.map.cellType[fromIdx];
    const tt = this.map.cellType[toIdx];
    // Endpoint stub exception only for entering/leaving storage or charger pads
    if (ft === CELL_STORAGE || ft === CELL_CHARGER) return true;
    if (toIdx === targetIdx && (tt === CELL_STORAGE || tt === CELL_CHARGER)) return true;
    return false;
  }

  private updateRobots(dt: number): void {
    const w = this.map.width;
    const h = this.map.height;
    const size = this.map.size;
    // Scale A* budget with fleet size so carrying robots stay on directed lanes
    let pathfindsLeft = Math.min(200, Math.max(64, Math.ceil(this.robots.length * 0.35)));

    // Smoothly decay congestion cost map every 4 ticks (identical for all strategies)
    if ((this.tickCount & 3) === 0) {
      for (let c = 0; c < size; c++) {
        const v = this.cellLoad[c];
        if (v > 0.01) this.cellLoad[c] = v * 0.85;
        else if (v !== 0) this.cellLoad[c] = 0;
      }
    }

    // Step 1: Collect movement intents for every active robot
    const intendedCell = new Int32Array(this.robots.length);
    intendedCell.fill(-1);

    for (let i = 0; i < this.robots.length; i++) {
      const r = this.robots[i];
      r.prevX = r.x;
      r.prevY = r.y;

      if (r.state === 'broken' || this.emergencyStopAll || r.emergencyStopped || r.paused) {
        const rkId = r.carryingRackId ?? r.task?.rackId;
        if (rkId) {
          const rk = this.rackById.get(rkId);
          if (rk?.currentTrip) rk.currentTrip.faultSec = (rk.currentTrip.faultSec ?? 0) + dt;
        }
        continue;
      }

      if (r.state === 'charging') {
        r.chargingSec += dt;
        const rkId = r.carryingRackId ?? r.task?.rackId;
        if (rkId) {
          const rk = this.rackById.get(rkId);
          if (rk?.currentTrip) rk.currentTrip.chargingSec = (rk.currentTrip.chargingSec ?? 0) + dt;
        }
        r.battery = Math.min(100, r.battery + this.config.batteryChargePerSec * dt);
        if (r.battery >= 95) {
          if (r.chargerIdx !== null) {
            this.chargerOccupiedBy[r.chargerIdx] = -1;
            r.chargerIdx = null;
          }
          r.task = null;
          r.state = 'idle';
        }
        continue;
      }

      if (r.state === 'at_station' || r.state === 'queued') {
        r.activeSec += dt;
        this.handleRobotAtOrQueued(r);
        continue;
      }

      if (!r.task) {
        r.idleSec += dt;
        r.state = 'idle';
        const curCell = cellIdx(r.x, r.y, w);
        const curType = this.map.cellType[curCell];
        if (curType === CELL_QUEUE || curType === CELL_STATION) {
          for (let d = 0; d < 4; d++) {
            const dir = (d + i + this.tickCount) % 4;
            const nx = r.x + DX[dir];
            const ny = r.y + DY[dir];
            if (nx <= 1 || ny <= 1 || nx >= w - 2 || ny >= h - 2) continue;
            const nIdx = cellIdx(nx, ny, w);
            if (
              this.occupancy[nIdx] === -1 &&
              this.map.blocked[nIdx] === 0 &&
              this.map.cellType[nIdx] !== CELL_WALL &&
              this.map.cellType[nIdx] !== CELL_DOCK &&
              this.isDirectedMoveAllowed(curCell, nIdx, w, -1)
            ) {
              intendedCell[i] = nIdx;
              break;
            }
          }
        }
        continue;
      }

      r.activeSec += dt;

      // Arrived at target?
      if (r.x === r.task.targetX && r.y === r.task.targetY) {
        this.handleRobotArrival(r);
        continue;
      }

      // Compute congestion-aware directed A* route if empty (only relax one-way if dynamic aisle blocks exist)
      if (r.routeIdx >= r.route.length) {
        if (pathfindsLeft > 0) {
          pathfindsLeft--;
          const carrying = r.carryingRackId !== null;
          const allowEmergencyRelax = this.blockedAisleCount > 0 && r.reroutes >= 8;
          r.route = this.pathfinder.findPath(
            r.x,
            r.y,
            r.task.targetX,
            r.task.targetY,
            carrying,
            allowEmergencyRelax,
            4800,
            r.reroutes >= 1 ? this.occupancy : undefined,
            i,
            this.cellLoad,
          );
          r.routeIdx = 0;
        }
      }

      // Movement cooldown (empty faster than carrying)
      r.moveCooldown -= dt;
      if (r.moveCooldown > 0) {
        r.moveProgress = Math.min(1, r.moveProgress + dt * (r.carryingRackId ? 1.4 : 2.1));
        continue;
      }

      // Determine next cell
      let nextIdx = -1;
      if (r.routeIdx < r.route.length) {
        nextIdx = r.route[r.routeIdx];
      } else {
        // Directed greedy fallback step while waiting for A* budget
        nextIdx = this.pickGreedyNextCell(r);
      }

      if (nextIdx !== -1) {
        const curIdx = cellIdx(r.x, r.y, w);
        const targetIdx = cellIdx(r.task.targetX, r.task.targetY, w);
        const nx = cellX(nextIdx, w);
        const ny = cellY(nextIdx, w);
        const dist = Math.abs(nx - r.x) + Math.abs(ny - r.y);
        const allowEmergencyRelax = this.blockedAisleCount > 0 && r.reroutes >= 8;
        if (
          dist === 1 &&
          nx > 0 &&
          ny > 0 &&
          nx < w - 1 &&
          ny < h - 1 &&
          this.map.cellType[nextIdx] !== CELL_WALL &&
          this.map.cellType[nextIdx] !== CELL_DOCK &&
          this.map.blocked[nextIdx] === 0 &&
          (allowEmergencyRelax || this.isDirectedMoveAllowed(curIdx, nextIdx, w, targetIdx)) &&
          !(
            r.carryingRackId !== null &&
            this.map.cellType[nextIdx] === CELL_STORAGE &&
            !(nx === r.task.targetX && ny === r.task.targetY)
          )
        ) {
          intendedCell[i] = nextIdx;
        } else {
          // Invalid or newly blocked cell -> force reroute
          r.route = [];
          r.routeIdx = 0;
          r.reroutes++;
          this.rerouteCount++;
        }
      }
    }

    // Step 2: Idle and empty waiting robots yield legally along allowedDirs (up to 4-hop cascade)
    // so dense fleets never stall behind a line of parked idle robots.
    const tryYieldChain = (occIdx: number, forbidCell: number, depth: number, requesterCarrying: boolean): boolean => {
      if (depth > 4) return false;
      const blocker = this.robots[occIdx];
      if (!blocker || blocker.state === 'broken' || blocker.emergencyStopped || blocker.paused || blocker.state === 'charging' || blocker.state === 'at_station' || blocker.state === 'queued') {
        return false;
      }
      const isIdle = blocker.state === 'idle' && !blocker.task && intendedCell[occIdx] === -1;
      const isEmptyBlockingCarrier =
        requesterCarrying &&
        blocker.carryingRackId === null &&
        blocker.blockedSec >= 0.75 &&
        depth === 0;
      if (!isIdle && !isEmptyBlockingCarrier) return false;

      const curBlocker = cellIdx(blocker.x, blocker.y, w);
      const blockerTarget = blocker.task ? cellIdx(blocker.task.targetX, blocker.task.targetY, w) : -1;
      // Pass 1: prefer empty non-queue/non-station cells; Pass 2: allow cascade through idle robot ahead
      for (let pass = 0; pass < 2; pass++) {
        for (let d = 0; d < 4; d++) {
          const dir = (d + occIdx + this.tickCount) % 4;
          const nx = blocker.x + DX[dir];
          const ny = blocker.y + DY[dir];
          if (nx <= 1 || ny <= 1 || nx >= w - 2 || ny >= h - 2) continue;
          const nIdx = cellIdx(nx, ny, w);
          if (
            nIdx === curBlocker ||
            nIdx === forbidCell ||
            this.map.blocked[nIdx] !== 0 ||
            this.map.cellType[nIdx] === CELL_WALL ||
            this.map.cellType[nIdx] === CELL_DOCK ||
            !this.isDirectedMoveAllowed(curBlocker, nIdx, w, blockerTarget)
          ) {
            continue;
          }
          const nextType = this.map.cellType[nIdx];
          const nextOcc = this.occupancy[nIdx];
          if (pass === 0) {
            if (nextOcc === -1 && nextType !== CELL_QUEUE && nextType !== CELL_STATION) {
              intendedCell[occIdx] = nIdx;
              if (isEmptyBlockingCarrier) {
                blocker.route = [];
                blocker.routeIdx = 0;
              }
              return true;
            }
          } else {
            if (nextOcc === -1) {
              intendedCell[occIdx] = nIdx;
              if (isEmptyBlockingCarrier) {
                blocker.route = [];
                blocker.routeIdx = 0;
              }
              return true;
            } else if (nextOcc !== occIdx && tryYieldChain(nextOcc, curBlocker, depth + 1, requesterCarrying)) {
              intendedCell[occIdx] = nIdx;
              if (isEmptyBlockingCarrier) {
                blocker.route = [];
                blocker.routeIdx = 0;
              }
              return true;
            }
          }
        }
      }
      return false;
    };

    for (let i = 0; i < this.robots.length; i++) {
      const target = intendedCell[i];
      if (target === -1) continue;
      const occ = this.occupancy[target];
      if (occ === -1) continue;
      const curReq = cellIdx(this.robots[i].x, this.robots[i].y, w);
      tryYieldChain(occ, curReq, 0, this.robots[i].carryingRackId !== null);
    }

    // Step 2.5: Multi-step Space-Time Reservation table (horizon = ST_HORIZON steps ahead)
    // Used for intersection exit admission: do not enter an intersection if the exit is blocked
    // or reserved by another robot at the corresponding future step.
    this.spaceTimeRes.fill(-1);
    for (let i = 0; i < this.robots.length; i++) {
      const r = this.robots[i];
      const cur = cellIdx(r.x, r.y, w);
      const isStationary =
        intendedCell[i] === -1 ||
        r.state === 'broken' ||
        r.state === 'charging' ||
        r.state === 'at_station' ||
        r.state === 'queued' ||
        r.emergencyStopped ||
        r.paused;
      if (isStationary) {
        for (let s = 0; s < ST_HORIZON; s++) {
          this.spaceTimeRes[s * size + cur] = i;
        }
      } else {
        // Reserve planned next ST_HORIZON cells (carrying robots reserve first in a light pass below)
        if (r.carryingRackId !== null) {
          this.spaceTimeRes[intendedCell[i]] = i;
          for (let s = 1; s < ST_HORIZON; s++) {
            const ri = r.routeIdx + s;
            if (ri < r.route.length) {
              const cell = r.route[ri];
              if (this.spaceTimeRes[s * size + cell] === -1) {
                this.spaceTimeRes[s * size + cell] = i;
              }
            }
          }
        }
      }
    }

    // Step 3: Iterative collision-free & swap-free move commitment with intersection exit admission
    const claimed = new Int32Array(size);
    claimed.fill(-1);
    const moved = new Uint8Array(this.robots.length);

    // Reserve cells of non-moving robots first
    for (let i = 0; i < this.robots.length; i++) {
      if (intendedCell[i] === -1) {
        claimed[cellIdx(this.robots[i].x, this.robots[i].y, w)] = i;
      }
    }

    // Build carrying-first evaluation order so loaded racks win intersections over empty robots
    const tryCommit = (i: number): boolean => {
      if (moved[i] || intendedCell[i] === -1) return false;
      const target = intendedCell[i];
      const r = this.robots[i];
      const cur = cellIdx(r.x, r.y, w);

      const occupant = this.occupancy[target];
      // Check swap: if occupant is moving directly into cur, forbid both
      if (occupant !== -1 && intendedCell[occupant] === cur) {
        return false;
      }
      // Check intersection exit admission ("don't block the box"):
      // If entering an intersection cell, require exit cell to not be held by a stationary/blocked robot
      // or reserved by another robot at step +1 (skip if robot has waited >= 1.25s to prevent starvation).
      if (
        this.map.isIntersection[target] === 1 &&
        r.blockedSec < 1.25 &&
        r.routeIdx + 1 < r.route.length
      ) {
        const exitCell = r.route[r.routeIdx + 1];
        const resNext = this.spaceTimeRes[size + exitCell];
        if (resNext !== -1 && resNext !== i) {
          const holder = this.robots[resNext];
          if (
            holder &&
            (holder.state === 'broken' ||
              holder.state === 'charging' ||
              holder.state === 'at_station' ||
              holder.state === 'queued' ||
              holder.emergencyStopped ||
              holder.paused ||
              holder.carryingRackId !== null)
          ) {
            return false;
          }
        }
      }

      // Only commit if target is not occupied by a stationary robot and not claimed yet
      if (
        claimed[target] === -1 &&
        (occupant === -1 || moved[occupant] === 1)
      ) {
        claimed[target] = i;
        this.occupancy[cur] = -1;
        this.occupancy[target] = i;
        moved[i] = 1;

        const nx = cellX(target, w);
        const ny = cellY(target, w);
        r.x = nx;
        r.y = ny;
        r.moveProgress = 0;
        r.moveCooldown = r.carryingRackId ? 0.65 : 0.42;
        r.totalCellsMoved++;
        if (r.routeIdx < r.route.length && r.route[r.routeIdx] === target) {
          r.routeIdx++;
        }
        if (this.heatmap[target] < 65000) this.heatmap[target]++;

        const drain = r.carryingRackId
          ? this.config.batteryDrainCarryPerCell
          : this.config.batteryDrainEmptyPerCell;
        r.battery = Math.max(0, r.battery - drain);

        r.blockedSec = 0;
        if (r.x !== r.lastProgressX || r.y !== r.lastProgressY) {
          r.stuckSec = 0;
          r.lastProgressX = r.x;
          r.lastProgressY = r.y;
        }

        if (r.carryingRackId) {
          const rack = this.rackById.get(r.carryingRackId);
          if (rack) {
            rack.x = r.x;
            rack.y = r.y;
          }
          r.state = 'carrying';
        } else {
          r.state = 'empty_travel';
        }
        return true;
      }
      return false;
    };

    let progress = true;
    let passes = 0;
    while (progress && passes < 6) {
      progress = false;
      passes++;
      // Carrying robots commit first each pass
      for (let i = 0; i < this.robots.length; i++) {
        if (this.robots[i].carryingRackId !== null && tryCommit(i)) progress = true;
      }
      for (let i = 0; i < this.robots.length; i++) {
        if (this.robots[i].carryingRackId === null && tryCommit(i)) progress = true;
      }
    }

    // Step 4: Separate brief traffic waits from true wait-for-cycle deadlocks
    const waitingFor = new Int32Array(this.robots.length);
    waitingFor.fill(-1);

    for (let i = 0; i < this.robots.length; i++) {
      const r = this.robots[i];
      if (moved[i] || intendedCell[i] === -1) continue;
      // Keep stationary occupancy consistent
      claimed[cellIdx(r.x, r.y, w)] = i;
      const prevBlocked = r.blockedSec;
      r.blockedSec += dt;
      r.blockedTotalSec += dt;
      r.stuckSec += dt;
      r.state = 'blocked';

      const curIdxWait = cellIdx(r.x, r.y, w);
      this.cellLoad[curIdxWait] = Math.min(8.0, this.cellLoad[curIdxWait] + 0.35);
      if (intendedCell[i] !== -1) {
        this.cellLoad[intendedCell[i]] = Math.min(8.0, this.cellLoad[intendedCell[i]] + 0.25);
      }

      // Count brief wait episode once when wait exceeds 1.0s
      if (prevBlocked < 1.0 && r.blockedSec >= 1.0) {
        this.briefWaitCount++;
      }

      const blkRkId = r.carryingRackId ?? r.task?.rackId;
      if (blkRkId) {
        const blkRk = this.rackById.get(blkRkId);
        if (blkRk?.currentTrip) {
          blkRk.currentTrip.congestionSec = (blkRk.currentTrip.congestionSec ?? 0) + dt;
        }
      }

      const occ = this.occupancy[intendedCell[i]];
      if (occ !== -1 && occ !== i && moved[occ] === 0) {
        waitingFor[i] = occ;
      }
    }

    // True deadlock detection: find wait-for cycles (e.g., A->B->A or A->B->C->A)
    const visited = new Uint8Array(this.robots.length);
    const trySidestep = (idx: number): boolean => {
      const r = this.robots[idx];
      if (!r || r.state === 'broken' || r.emergencyStopped || r.paused || r.state === 'at_station' || r.state === 'queued' || r.state === 'charging') {
        return false;
      }
      const cur = cellIdx(r.x, r.y, w);
      const targetIdx = r.task ? cellIdx(r.task.targetX, r.task.targetY, w) : -1;
      for (let d = 0; d < 4; d++) {
        const dir = (d + this.tickCount + idx) % 4;
        const nx = r.x + DX[dir];
        const ny = r.y + DY[dir];
        if (nx <= 1 || ny <= 1 || nx >= w - 2 || ny >= h - 2) continue;
        const nIdx = cellIdx(nx, ny, w);
        if (
          this.occupancy[nIdx] === -1 &&
          claimed[nIdx] === -1 &&
          this.map.blocked[nIdx] === 0 &&
          this.map.cellType[nIdx] !== CELL_WALL &&
          this.map.cellType[nIdx] !== CELL_DOCK &&
          this.isDirectedMoveAllowed(cur, nIdx, w, targetIdx) &&
          !(r.carryingRackId !== null && this.map.cellType[nIdx] === CELL_STORAGE)
        ) {
          this.occupancy[cur] = -1;
          this.occupancy[nIdx] = idx;
          claimed[cur] = -1;
          claimed[nIdx] = idx;
          r.x = nx;
          r.y = ny;
          r.blockedSec = 0;
          r.stuckSec = 0;
          r.lastProgressX = nx;
          r.lastProgressY = ny;
          r.route = [];
          r.routeIdx = 0;
          if (r.carryingRackId) {
            const rack = this.rackById.get(r.carryingRackId);
            if (rack) {
              rack.x = nx;
              rack.y = ny;
            }
          }
          return true;
        }
      }
      return false;
    };

    for (let i = 0; i < this.robots.length; i++) {
      if (waitingFor[i] === -1 || visited[i]) continue;
      // Follow chain with bounded hops
      const chain: number[] = [];
      let cur = i;
      let cycleStart = -1;
      for (let hop = 0; hop < 16; hop++) {
        if (cur === -1) break;
        const existing = chain.indexOf(cur);
        if (existing !== -1) {
          cycleStart = existing;
          break;
        }
        chain.push(cur);
        cur = waitingFor[cur];
      }
      if (cycleStart !== -1) {
        const cycle = chain.slice(cycleStart);
        for (const m of cycle) visited[m] = 1;
        // Require brief persistence (>= 1.5s) so single-tick contention isn't miscounted as a deadlock
        const maxBlocked = Math.max(...cycle.map((m) => this.robots[m].blockedSec));
        if (cycle.length >= 2 && maxBlocked >= 1.5) {
          this.deadlockCount++;
          // Snapshot positions before sidestep mutates robot coordinates
          const preFirst = this.robots[cycle[0]];
          const preX = preFirst.x;
          const preY = preFirst.y;
          const preCt = this.map.cellType[cellIdx(preX, preY, w)];
          const preRoutes = cycle.map((m) => {
            const mm = this.robots[m];
            const nx = intendedCell[m] !== -1 ? cellX(intendedCell[m], w) : mm.x;
            const ny = intendedCell[m] !== -1 ? cellY(intendedCell[m], w) : mm.y;
            return {
              id: mm.id,
              x: mm.x,
              y: mm.y,
              nextX: nx,
              nextY: ny,
              targetX: mm.task?.targetX ?? mm.x,
              targetY: mm.task?.targetY ?? mm.y,
              taskKind: mm.task?.kind ?? 'none',
            };
          });
          // Prefer sidestepping an empty robot in the cycle first
          const sorted = [...cycle].sort((a, b) => {
            const ea = this.robots[a].carryingRackId === null ? 0 : 1;
            const eb = this.robots[b].carryingRackId === null ? 0 : 1;
            return ea - eb;
          });
          let resolved = false;
          let resolvedRobot = this.robots[sorted[0]];
          for (const m of sorted) {
            if (trySidestep(m)) {
              resolved = true;
              resolvedRobot = this.robots[m];
              break;
            }
          }
          if (this.onDeadlockRecord) {
            const hasCharging = preRoutes.some((rt) => rt.taskKind === 'charge') || preCt === CELL_CHARGER;
            const inStationZone =
              preCt === CELL_STATION ||
              preCt === CELL_QUEUE ||
              (preX >= 125 && preX <= 143) ||
              (preX >= 10 && preX <= 22) ||
              (preX >= 149 && preX <= 156);
            const hasExit = preRoutes.some((rt) => rt.taskKind.endsWith('_return'));
            const hasEntry = preRoutes.some((rt) => rt.taskKind.endsWith('_deliver'));
            let cause: 'head_on' | 'intersection' | 'station_entry' | 'station_exit' | 'parking' | 'charging' = 'intersection';
            if (hasCharging) cause = 'charging';
            else if (inStationZone && hasExit) cause = 'station_exit';
            else if (inStationZone && hasEntry) cause = 'station_entry';
            else if (preCt === CELL_STORAGE) cause = 'parking';
            else if (cycle.length === 2) cause = 'head_on';
            this.onDeadlockRecord({
              simTimeSec: this.simTimeSec,
              tick: this.tickCount,
              kind: 'cycle',
              x: preX,
              y: preY,
              cellType: preCt,
              cause,
              resolved,
              robotIds: cycle.map((m) => this.robots[m].id),
              states: cycle.map((m) => this.robots[m].state),
              carrying: cycle.map((m) => this.robots[m].carryingRackId !== null),
              routes: preRoutes,
            });
          }
          // Reset timers across cycle members so the same cycle isn't re-counted every tick
          for (const m of cycle) {
            this.robots[m].blockedSec = 0;
            this.robots[m].stuckSec = 0;
            this.robots[m].route = [];
            this.robots[m].routeIdx = 0;
            this.robots[m].reroutes++;
            this.rerouteCount++;
          }
          if (resolved) {
            this.logEvent(
              'recovery',
              'deadlock',
              `Resolved ${cycle.length}-robot wait-for cycle via ${resolvedRobot.id} sidestep to (${resolvedRobot.x}, ${resolvedRobot.y}).`,
              { robotId: resolvedRobot.id, rackId: resolvedRobot.carryingRackId ?? undefined },
            );
          }
        }
      }
    }

    // Step 5: Handle prolonged non-cycle waits cleanly (reroute around congestion; count deadlock only if truly trapped >= 12s)
    for (let i = 0; i < this.robots.length; i++) {
      const r = this.robots[i];
      if (moved[i] || intendedCell[i] === -1 || visited[i]) continue;
      if (r.blockedSec >= 2.5) {
        r.blockedSec = 0;
        r.reroutes++;
        this.rerouteCount++;
        r.route = [];
        r.routeIdx = 0;

        if (r.stuckSec >= 12.0) {
          const occ = this.occupancy[intendedCell[i]];
          const blocker = occ !== -1 ? this.robots[occ] : null;
          const behindStationQueue =
            blocker && (blocker.state === 'queued' || blocker.state === 'at_station');
          if (trySidestep(i) || behindStationQueue) {
            if (!behindStationQueue) {
              this.deadlockCount++;
              if (this.onDeadlockRecord) {
                const ct = this.map.cellType[cellIdx(r.x, r.y, w)];
                const tk = r.task?.kind ?? 'none';
                const cause: 'head_on' | 'intersection' | 'station_entry' | 'station_exit' | 'parking' | 'charging' =
                  tk === 'charge' || ct === CELL_CHARGER
                    ? 'charging'
                    : ct === CELL_STATION || ct === CELL_QUEUE
                      ? (tk.endsWith('_return') ? 'station_exit' : 'station_entry')
                      : ct === CELL_STORAGE
                        ? 'parking'
                        : 'intersection';
                const nx = intendedCell[i] !== -1 ? cellX(intendedCell[i], w) : r.x;
                const ny = intendedCell[i] !== -1 ? cellY(intendedCell[i], w) : r.y;
                this.onDeadlockRecord({
                  simTimeSec: this.simTimeSec,
                  tick: this.tickCount,
                  kind: 'stall',
                  x: r.x,
                  y: r.y,
                  cellType: ct,
                  cause,
                  resolved: true,
                  robotIds: [r.id],
                  states: [r.state],
                  carrying: [r.carryingRackId !== null],
                  routes: [{
                    id: r.id,
                    x: r.x,
                    y: r.y,
                    nextX: nx,
                    nextY: ny,
                    targetX: r.task?.targetX ?? r.x,
                    targetY: r.task?.targetY ?? r.y,
                    taskKind: tk,
                  }],
                });
              }
              this.logEvent(
                'recovery',
                'deadlock',
                `Resolved stalled robot ${r.id} via sidestep to (${r.x}, ${r.y}).`,
                { robotId: r.id, rackId: r.carryingRackId ?? undefined },
              );
            }
            // Reset stuckSec so a single stall is never repeatedly counted
            r.stuckSec = 0;
          }
        }
      }
    }
  }

  private pickGreedyNextCell(r: RobotEntity): number {
    if (!r.task) return -1;
    const w = this.map.width;
    const h = this.map.height;
    const curIdx = cellIdx(r.x, r.y, w);
    const targetIdx = cellIdx(r.task.targetX, r.task.targetY, w);
    const allowEmergencyRelax = this.blockedAisleCount > 0 && r.reroutes >= 8;
    let bestIdx = -1;
    let bestScore = Infinity;
    for (let d = 0; d < 4; d++) {
      const nx = r.x + DX[d];
      const ny = r.y + DY[d];
      if (nx <= 0 || ny <= 0 || nx >= w - 1 || ny >= h - 1) continue;
      const nIdx = cellIdx(nx, ny, w);
      const t = this.map.cellType[nIdx];
      if (t === CELL_WALL || t === CELL_DOCK || this.map.blocked[nIdx] === 1) continue;
      if (r.carryingRackId && t === CELL_STORAGE && !(nx === r.task.targetX && ny === r.task.targetY)) {
        continue;
      }
      if (!allowEmergencyRelax && !this.isDirectedMoveAllowed(curIdx, nIdx, w, targetIdx)) {
        continue;
      }
      const dist = Math.abs(r.task.targetX - nx) + Math.abs(r.task.targetY - ny);
      const occ = this.occupancy[nIdx];
      let occPenalty = 0;
      if (occ !== -1) {
        const b = this.robots[occ];
        occPenalty =
          b && (b.state === 'queued' || b.state === 'at_station' || b.state === 'charging' || b.state === 'broken')
            ? 14
            : 5;
      }
      const loadPenalty = this.cellLoad[nIdx] * 1.2;
      const dirPenalty = (this.map.allowedDirs[curIdx] & MOVE_MASK[d]) === 0 ? 40 : 0;
      const score = dist + occPenalty + loadPenalty + dirPenalty;
      if (score < bestScore) {
        bestScore = score;
        bestIdx = nIdx;
      }
    }
    return bestIdx;
  }

  private handleRobotAtOrQueued(r: RobotEntity): void {
    const task = r.task;
    if (!task || !task.stationId || !task.rackId) return;
    const st = this.stationById.get(task.stationId);
    const rack = this.rackById.get(task.rackId);
    if (!st || !rack) {
      r.state = 'idle';
      r.task = null;
      return;
    }
    r.stuckSec = 0;
    if (r.state === 'queued' && !st.currentRackId && st.queueRackIds[0] === rack.id) {
      if (r.x !== st.x || r.y !== st.y) {
        task.targetX = st.x;
        task.targetY = st.y;
        r.state = 'carrying';
        r.route = [];
        r.routeIdx = 0;
        return;
      }
      // Promote head of queue directly into station!
      st.currentRackId = rack.id;
      rack.status =
        st.kind === 'inbound'
          ? 'at_inbound'
          : st.kind === 'pick'
            ? 'at_pick'
            : 'at_outbound';
      if (rack.currentTrip) rack.currentTrip.enteredStationAtSec = this.simTimeSec;
      r.state = 'at_station';
      const baseTime =
        st.kind === 'inbound'
          ? this.config.workerStowSec
          : st.kind === 'pick'
            ? this.config.workerPickSec * Math.max(1, task.qty * 0.45)
            : this.config.workerToteSec;
      st.workerTimer = this.rng.jitter(baseTime, this.config.workerVariance);
      st.workerTimerTotal = st.workerTimer;
      st.workerState =
        st.kind === 'inbound'
          ? 'stowing'
          : st.kind === 'pick'
            ? 'picking'
            : 'unloading_tote';
      st.workerTaskSummary = `Working on ${rack.id}`;
    }
  }

  private handleRobotArrival(r: RobotEntity): void {
    const task = r.task;
    if (!task) return;

    if (task.kind === 'charge') {
      r.state = 'charging';
      r.route = [];
      return;
    }

    const rack = task.rackId ? this.rackById.get(task.rackId) : null;
    if (!rack) {
      r.task = null;
      r.state = 'idle';
      return;
    }

    // Pickup phases
    if (
      task.kind === 'stow_pickup' ||
      task.kind === 'pick_pickup' ||
      task.kind === 'outbound_pickup'
    ) {
      r.carryingRackId = rack.id;
      rack.carriedByRobotId = r.id;
      rack.status = 'moving';
      rack.lastActiveSec = this.simTimeSec;
      if (rack.currentTrip) rack.currentTrip.pickedUpAtSec = this.simTimeSec;

      if (task.managedTaskId) {
        const mt = this.managedTasks.find((m) => m.id === task.managedTaskId);
        if (mt) {
          mt.status = 'active';
          mt.startedAtSec = mt.startedAtSec ?? this.simTimeSec;
          mt.canUndo = false;
        }
      }

      const st = task.stationId ? this.stationById.get(task.stationId) : null;
      if (!st) {
        this.assignReturnTask(r, rack, 'pick_return');
        return;
      }
      task.kind =
        task.kind === 'stow_pickup'
          ? 'stow_deliver'
          : task.kind === 'pick_pickup'
            ? 'pick_deliver'
            : 'outbound_deliver';
      const slotPos = this.getStationSlotTarget(st, rack.id);
      task.targetX = slotPos.x;
      task.targetY = slotPos.y;
      r.state = 'carrying';
      r.route = [];
      r.routeIdx = 0;
      return;
    }

    // Custom multi-stop route execution
    if (task.kind === 'multi_stop') {
      const mt = task.managedTaskId
        ? this.managedTasks.find((m) => m.id === task.managedTaskId)
        : undefined;
      if (mt && mt.currentStopIdx < mt.stops.length - 1) {
        mt.currentStopIdx++;
        const nextStop = mt.stops[mt.currentStopIdx];
        task.targetX = nextStop.x;
        task.targetY = nextStop.y;
        task.stationId = nextStop.stationId ?? null;
        r.route = [];
        r.routeIdx = 0;
        r.state = r.carryingRackId ? 'carrying' : 'empty_travel';
        return;
      }
      if (mt) {
        mt.status = 'completed';
        mt.completedAtSec = this.simTimeSec;
        mt.canUndo = false;
      }
      if (rack && r.carryingRackId) {
        this.assignReturnTask(r, rack, 'pick_return');
      } else {
        r.task = null;
        r.state = 'idle';
      }
      return;
    }

    // Delivery to station phases
    if (
      task.kind === 'stow_deliver' ||
      task.kind === 'pick_deliver' ||
      task.kind === 'outbound_deliver'
    ) {
      const st = task.stationId ? this.stationById.get(task.stationId) : null;
      if (!st) {
        this.assignReturnTask(r, rack, 'pick_return');
        return;
      }
      if (!st.queueRackIds.includes(rack.id)) {
        st.queueRackIds.push(rack.id);
      }
      this.advanceStationQueue(st);
      if (!st.currentRackId && st.queueRackIds[0] === rack.id) {
        st.currentRackId = rack.id;
        rack.status =
          st.kind === 'inbound'
            ? 'at_inbound'
            : st.kind === 'pick'
              ? 'at_pick'
              : 'at_outbound';
        if (rack.currentTrip) {
          rack.currentTrip.arrivedQueueAtSec = this.simTimeSec;
          rack.currentTrip.enteredStationAtSec = this.simTimeSec;
        }
        r.state = 'at_station';
        const baseTime =
          st.kind === 'inbound'
            ? this.config.workerStowSec
            : st.kind === 'pick'
              ? this.config.workerPickSec * Math.max(1, task.qty * 0.45)
              : this.config.workerToteSec;
        st.workerTimer = this.rng.jitter(baseTime, this.config.workerVariance);
        st.workerTimerTotal = st.workerTimer;
        st.workerState =
          st.kind === 'inbound'
            ? 'stowing'
            : st.kind === 'pick'
              ? 'picking'
              : 'unloading_tote';
        st.workerTaskSummary = `Working on ${rack.id}`;
      } else {
        rack.status = 'queued';
        if (rack.currentTrip) rack.currentTrip.arrivedQueueAtSec = this.simTimeSec;
        r.state = 'queued';
      }
      r.route = [];
      r.routeIdx = 0;
      return;
    }

    // Return rack to storage position
    if (
      task.kind === 'stow_return' ||
      task.kind === 'pick_return' ||
      task.kind === 'outbound_return'
    ) {
      rack.x = rack.homeX;
      rack.y = rack.homeY;
      rack.carriedByRobotId = null;
      rack.reservedByTask = false;
      rack.status = 'stored';

      if (rack.currentTrip) {
        const tr = rack.currentTrip;
        const waitRobotSec = Math.max(
          0,
          (tr.assignedRobotAtSec ?? tr.startedAtSec) - tr.startedAtSec,
        );
        const travelSec = Math.max(
          0,
          (tr.arrivedQueueAtSec ?? tr.enteredStationAtSec ?? this.simTimeSec) -
            (tr.pickedUpAtSec ?? tr.startedAtSec),
        );
        const queueSec = Math.max(
          0,
          (tr.enteredStationAtSec ?? this.simTimeSec) -
            (tr.arrivedQueueAtSec ?? tr.enteredStationAtSec ?? this.simTimeSec),
        );
        const stationSec = Math.max(
          0,
          (tr.leftStationAtSec ?? this.simTimeSec) -
            (tr.enteredStationAtSec ?? this.simTimeSec),
        );
        const returnSec = Math.max(
          0,
          this.simTimeSec - (tr.leftStationAtSec ?? this.simTimeSec),
        );
        const totalSec = Math.max(0, this.simTimeSec - tr.startedAtSec);
        const congestionRaw = Math.max(0, tr.congestionSec ?? 0);
        const chargingRaw = Math.max(0, tr.chargingSec ?? 0);
        const faultRaw = Math.max(0, tr.faultSec ?? 0);
        // Ensure exact additive decomposition against totalSec:
        // waitRobot + pureTravel + congestion + queue + handling + charging + fault === totalSec
        const nonTravelFixed = waitRobotSec + queueSec + stationSec;
        const rawOverhead = congestionRaw + chargingRaw + faultRaw;
        const maxOverhead = Math.max(0, totalSec - nonTravelFixed);
        const ohScale = rawOverhead > maxOverhead && rawOverhead > 0 ? maxOverhead / rawOverhead : 1;
        const congestionSec = congestionRaw * ohScale;
        const chargingSec = chargingRaw * ohScale;
        const faultSec = faultRaw * ohScale;
        const ord = tr.orderId ? this.orderById.get(tr.orderId) : null;

        rack.tripCount++;
        rack.totalWaitSec += waitRobotSec;
        rack.totalTravelSec += travelSec;
        rack.totalQueueSec += queueSec;
        rack.totalStationSec += stationSec;
        rack.totalReturnSec += returnSec;

        this.tripRecords.push({
          id: this.nextTripSeq++,
          rackId: rack.id,
          taskType: tr.taskType,
          orderId: tr.orderId,
          robotId: tr.robotId ?? r.id,
          stationId: tr.stationId,
          priority: tr.priority ?? rack.priorityHint ?? 'Standard',
          carrier: tr.carrier ?? null,
          late: Boolean(ord?.late),
          waitRobotSec,
          travelSec,
          congestionSec,
          queueSec,
          stationSec,
          chargingSec,
          faultSec,
          returnSec,
          totalSec,
          picksCount: tr.picksCount,
          completedAtSec: this.simTimeSec,
        });
        if (this.tripRecords.length > 1500) {
          this.tripRecords.splice(0, this.tripRecords.length - 1500);
        }
        rack.currentTrip = null;
      }

      if (rack.activeTaskId) {
        const mt = this.managedTasks.find((m) => m.id === rack.activeTaskId);
        if (mt && (mt.status === 'active' || mt.status === 'queued')) {
          mt.status = 'completed';
          mt.completedAtSec = this.simTimeSec;
          mt.currentStopIdx = Math.max(0, mt.stops.length - 1);
          mt.canUndo = false;
        }
        rack.activeTaskId = null;
      }
      rack.lastActiveSec = this.simTimeSec;
      if (rack.onHold) rack.status = 'on_hold';

      r.carryingRackId = null;
      r.completedTasks++;
      r.task = null;
      r.state = 'idle';
      r.route = [];
      r.routeIdx = 0;
    }
  }

  /**
   * Manual rack loading validation & execution (never allows overfill or invalid SKU mixing).
   */
  public placeItemManual(
    skuId: number,
    qty: number,
    rackId: string,
    sectionIdx: number,
  ): { ok: boolean; reason?: string } {
    const rack = this.rackById.get(rackId);
    if (!rack) return { ok: false, reason: `Rack ${rackId} not found.` };
    if (rack.kind !== 'storage') {
      return {
        ok: false,
        reason: `${rackId} is a tote rack and only accepts filled order totes, not loose SKUs.`,
      };
    }
    const sec = rack.sections[sectionIdx];
    if (!sec) return { ok: false, reason: `Section index ${sectionIdx} is out of range (0–15).` };
    if (qty <= 0 || !Number.isInteger(qty)) {
      return { ok: false, reason: `Quantity must be a positive whole number (received ${qty}).` };
    }
    const sku = this.skus[skuId];
    if (!sku) return { ok: false, reason: `SKU ID ${skuId} does not exist.` };
    if (sec.kind === 'tote') {
      return { ok: false, reason: `Section [${sec.row + 1},${sec.col + 1}] holds an order tote.` };
    }
    if (sec.kind === 'sku' && sec.skuId !== skuId) {
      const existing = sec.skuId !== null ? this.skus[sec.skuId]?.code : 'unknown';
      return {
        ok: false,
        reason: `Section [${sec.row + 1},${sec.col + 1}] already contains ${existing}. Mixed SKUs in one section are not allowed.`,
      };
    }
    if (sec.qty + qty > sec.capacity) {
      return {
        ok: false,
        reason: `Exceeds section capacity: ${sec.qty} existing + ${qty} requested = ${sec.qty + qty}, max capacity is ${sec.capacity}.`,
      };
    }

    // Move units from inboundDock if available, else seed new inventory transparently and update initialTotal
    const fromDock = Math.min(qty, this.skuInboundDock[skuId]);
    const freshSeed = qty - fromDock;
    if (fromDock > 0) {
      this.transferUnits(skuId, 'inboundDock', 'inStorage', fromDock);
      this.unitsStowedTotal += fromDock;
      this.eventLogStowedUnits += fromDock;
    }
    if (freshSeed > 0) {
      this.skuInStorage[skuId] += freshSeed;
      this.skuInitialTotal[skuId] += freshSeed;
    }

    sec.kind = 'sku';
    sec.skuId = skuId;
    sec.qty += qty;
    sec.status = sec.qty >= sec.capacity ? 'full' : 'partial';
    rack.totalUnits += qty;
    this.skuToRacks[skuId].add(rack.index);

    this.logEvent(
      'info',
      'stow',
      `Manual stow: placed ${qty}x ${sku.code} into ${rack.id} [${sec.row + 1},${sec.col + 1}] (${sec.qty}/${sec.capacity}).`,
      { rackId: rack.id, skuId, qty },
    );
    return { ok: true };
  }

  public applyAutoLoadBatch(rule: StowRuleId, count = 20): { placed: number; rejected: number; message: string } {
    let placed = 0;
    let rejected = 0;
    for (let i = 0; i < count; i++) {
      const skuId = i % this.skus.length;
      const rack = this.chooseStowRack(skuId, rule);
      if (!rack) {
        rejected++;
        continue;
      }
      const sec =
        rack.sections.find((s) => s.kind === 'sku' && s.skuId === skuId && s.qty < s.capacity) ??
        rack.sections.find((s) => s.kind === 'empty');
      if (!sec) {
        rejected++;
        continue;
      }
      const qty = Math.min(6, sec.capacity - sec.qty);
      const res = this.placeItemManual(skuId, qty, rack.id, sec.index);
      if (res.ok) placed++;
      else rejected++;
    }
    return {
      placed,
      rejected,
      message: `Auto-loaded ${placed} SKU batch(es) using rule "${rule}"${rejected > 0 ? ` (${rejected} skipped)` : ''}.`,
    };
  }

  // Live Fault & Event Injections
  public injectUrgentOrders(count = 8): void {
    for (let i = 0; i < count; i++) {
      this.spawnOrder(false, 'Same-Day');
    }
    this.logEvent('warn', 'fault', `Injected ${count} urgent Same-Day orders.`);
  }

  public injectBlockedAisle(): void {
    const aisleY = 11 + this.rng.int(0, 20) * 3;
    const startX = 36 + this.rng.int(0, 6) * 10;
    let count = 0;
    for (let dx = 0; dx < 6; dx++) {
      const idx = cellIdx(startX + dx, aisleY, this.map.width);
      if (this.map.cellType[idx] !== CELL_WALL) {
        this.aisleBlockedMask[idx] = 1;
        this.map.blocked[idx] = 1;
        count++;
      }
    }
    this.blockedAisleCount += count;
    // Clear routes of carrying robots near aisle so they reroute cleanly
    for (const r of this.robots) {
      if (Math.abs(r.y - aisleY) <= 4) {
        r.route = [];
        r.routeIdx = 0;
      }
    }
    this.logEvent('warn', 'fault', `Blocked aisle segment at y=${aisleY}, x=${startX}..${startX + 5}. Rerouting traffic.`);
  }

  public clearBlockedAisles(): void {
    this.aisleBlockedMask.fill(0);
    // Preserve active safety restricted zones when clearing operational aisle blocks
    for (let i = 0; i < this.map.size; i++) {
      this.map.blocked[i] = this.restrictedMask[i];
    }
    this.blockedAisleCount = 0;
    this.logEvent('recovery', 'recovery', 'Cleared operational blocked aisle segments (safety restricted zones preserved).');
  }

  public injectBrokenRobot(): void {
    const candidates = this.robots.filter((r) => r.state !== 'broken' && !r.carryingRackId);
    if (candidates.length === 0) return;
    const r = this.rng.pick(candidates);
    r.state = 'broken';
    r.brokenUntilSec = this.simTimeSec + 180;
    if (r.task?.rackId) {
      const rack = this.rackById.get(r.task.rackId);
      if (rack && rack.status === 'awaiting_robot') {
        rack.reservedByTask = false;
        rack.status = 'stored';
        rack.currentTrip = null;
      }
    }
    r.task = null;
    r.route = [];
    this.logEvent('warn', 'fault', `Robot ${r.id} faulted and stopped at (${r.x}, ${r.y}). Scheduled repair in 180s.`, {
      robotId: r.id,
    });
  }

  public injectClosedStation(): void {
    const open = this.pickStations.filter((st) => !st.closed);
    if (open.length <= 2) return;
    const st = this.rng.pick(open);
    this.closeStation(st.id);
  }

  public reopenAllStations(): void {
    for (const st of this.allStations) {
      if (st.closed || st.paused) {
        st.closed = false;
        st.paused = false;
        st.workerState = st.currentRackId
          ? st.kind === 'inbound'
            ? 'stowing'
            : st.kind === 'pick'
              ? 'picking'
              : 'unloading_tote'
          : 'idle';
      }
    }
    this.logEvent('recovery', 'recovery', 'Reopened all closed stations.');
  }

  public injectLateTruck(): void {
    const dock = this.rng.pick(this.outboundDocks);
    dock.truckDelaySec = (dock.truckDelaySec ?? 0) + 300;
    this.logEvent('warn', 'fault', `Truck delayed +5 min at ${dock.id} (${dock.carrier}).`, {
      stationId: dock.id,
    });
  }

  public applyScenario(scenarioId: ScenarioId): void {
    this.config.scenarioId = scenarioId;
    this.logEvent('info', 'strategy', `Applied scenario preset: ${scenarioId}.`);
  }

  private recordHistoryPoint(): void {
    const hrs = Math.max(1 / 60, this.simTimeSec / 3600);
    const robotUtil = this.computeRobotUtilPct();
    const pickUtil = this.computeStationUtilPct(this.pickStations);
    const blocked = this.robots.filter((r) => r.state === 'blocked').length;
    const late = this.orders.filter((o) => o.late).length;
    const open = this.orders.filter((o) => o.status !== 'shipped').length;

    const shipped = this.orders.filter((o) => o.status === 'shipped').length;
    const shippedOnTime = this.orders.filter((o) => o.status === 'shipped' && !o.late).length;
    const onTimePct = shipped > 0 ? (shippedOnTime / shipped) * 100 : 100;
    const recentTrips = this.tripRecords.slice(-60);
    const avgRackTripSec =
      recentTrips.length > 0
        ? recentTrips.reduce((s, t) => s + t.totalSec, 0) / recentTrips.length
        : 0;

    this.history.push({
      simTimeSec: this.simTimeSec,
      stowedPerHr: this.unitsStowedTotal / hrs,
      pickedPerHr: this.unitsPickedTotal / hrs,
      shippedPerHr: this.unitsShippedTotal / hrs,
      robotUtilPct: robotUtil,
      stationUtilPct: pickUtil,
      picksPerVisit:
        this.rackPickVisits > 0 ? this.totalPicksOnVisits / this.rackPickVisits : 0,
      openOrders: open,
      lateOrders: late,
      blockedRobots: blocked,
      onTimePct,
      avgRackTripSec,
    });
    if (this.history.length > 160) this.history.shift();
  }

  private computeRobotUtilPct(): number {
    if (this.robots.length === 0) return 0;
    let active = 0;
    for (const r of this.robots) {
      if (
        r.state === 'carrying' ||
        r.state === 'empty_travel' ||
        r.state === 'queued' ||
        r.state === 'at_station'
      ) {
        active++;
      }
    }
    return (active / this.robots.length) * 100;
  }

  private computeStationUtilPct(list: StationEntity[]): number {
    if (list.length === 0 || this.simTimeSec <= 0) return 0;
    let sum = 0;
    let openCount = 0;
    for (const st of list) {
      if (st.closed) continue;
      openCount++;
      sum += Math.min(100, (st.busySec / this.simTimeSec) * 100);
    }
    return openCount > 0 ? sum / openCount : 0;
  }

  public getInventoryLedger(): InventoryLedger {
    return this.checkInventoryIntegrity();
  }

  public getRackTimeSummary(): RackTimeSummary {
    const n = this.tripRecords.length;
    if (n === 0) {
      return {
        tripsCount: 0,
        avgWaitRobotSec: 0,
        p95WaitRobotSec: 0,
        avgTravelSec: 0,
        p95TravelSec: 0,
        avgQueueSec: 0,
        p95QueueSec: 0,
        avgStationSec: 0,
        p95StationSec: 0,
        avgReturnSec: 0,
        p95ReturnSec: 0,
        avgTotalSec: 0,
        p95TotalSec: 0,
      };
    }
    const wait = this.tripRecords.map((t) => t.waitRobotSec);
    const travel = this.tripRecords.map((t) => t.travelSec);
    const queue = this.tripRecords.map((t) => t.queueSec);
    const station = this.tripRecords.map((t) => t.stationSec);
    const ret = this.tripRecords.map((t) => t.returnSec);
    const total = this.tripRecords.map((t) => t.totalSec);
    const avg = (arr: number[]) => arr.reduce((a, b) => a + b, 0) / arr.length;
    return {
      tripsCount: n,
      avgWaitRobotSec: avg(wait),
      p95WaitRobotSec: percentile(wait, 95),
      avgTravelSec: avg(travel),
      p95TravelSec: percentile(travel, 95),
      avgQueueSec: avg(queue),
      p95QueueSec: percentile(queue, 95),
      avgStationSec: avg(station),
      p95StationSec: percentile(station, 95),
      avgReturnSec: avg(ret),
      p95ReturnSec: percentile(ret, 95),
      avgTotalSec: avg(total),
      p95TotalSec: percentile(total, 95),
    };
  }

  public detectBottleneck(): BottleneckInfo {
    const robotUtil = this.computeRobotUtilPct();
    const pickUtil = this.computeStationUtilPct(this.pickStations);
    const inUtil = this.computeStationUtilPct(this.inboundStations);
    const outUtil = this.computeStationUtilPct(this.outboundDocks);
    const avgPickQueue =
      this.pickStations.reduce((a, s) => a + s.queueRackIds.length, 0) /
      Math.max(1, this.pickStations.length);
    const blockedCount = this.robots.filter((r) => r.state === 'blocked').length;
    const chargerCount = this.robots.filter((r) => r.state === 'charging').length;
    const chargerUtil = (chargerCount / Math.max(1, this.map.chargerCells.length)) * 100;

    const candidates: BottleneckInfo[] = [
      {
        name: 'Robot Fleet',
        severity: robotUtil > 85 ? 'high' : robotUtil > 68 ? 'moderate' : 'nominal',
        utilizationPct: robotUtil,
        summary: `${robotUtil.toFixed(1)}% of fleet active; ${blockedCount} blocked.`,
        supportingNumbers: [
          { label: 'Active Fleet', value: `${robotUtil.toFixed(1)}%` },
          { label: 'Blocked Robots', value: String(blockedCount) },
          { label: 'Deadlocks Recovered', value: String(this.deadlockCount) },
        ],
      },
      {
        name: 'Pick Stations',
        severity:
          pickUtil > 82 || avgPickQueue > 2.2
            ? 'high'
            : pickUtil > 60
              ? 'moderate'
              : 'nominal',
        utilizationPct: pickUtil,
        summary: `${pickUtil.toFixed(1)}% busy with ${avgPickQueue.toFixed(2)} avg racks queued.`,
        supportingNumbers: [
          { label: 'Station Busy', value: `${pickUtil.toFixed(1)}%` },
          { label: 'Avg Queue Depth', value: avgPickQueue.toFixed(2) },
          {
            label: 'Picks / Rack Visit',
            value:
              this.rackPickVisits > 0
                ? (this.totalPicksOnVisits / this.rackPickVisits).toFixed(2)
                : '0.00',
          },
        ],
      },
      {
        name: 'Inbound Stow',
        severity: inUtil > 82 ? 'high' : inUtil > 60 ? 'moderate' : 'nominal',
        utilizationPct: inUtil,
        summary: `${inUtil.toFixed(1)}% busy with ${this.getInventoryLedger().inboundDock} units waiting on dock.`,
        supportingNumbers: [
          { label: 'Inbound Busy', value: `${inUtil.toFixed(1)}%` },
          { label: 'Units on Dock', value: String(this.getInventoryLedger().inboundDock) },
          { label: 'Open Inbound', value: String(this.inboundStations.filter((s) => !s.closed).length) },
        ],
      },
      {
        name: 'Outbound Docks',
        severity: outUtil > 82 ? 'high' : outUtil > 60 ? 'moderate' : 'nominal',
        utilizationPct: outUtil,
        summary: `${outUtil.toFixed(1)}% busy with ${this.getInventoryLedger().awaitingShipment} units staged.`,
        supportingNumbers: [
          { label: 'Dock Busy', value: `${outUtil.toFixed(1)}%` },
          { label: 'Staged Units', value: String(this.getInventoryLedger().awaitingShipment) },
          {
            label: 'Late Orders',
            value: String(this.orders.filter((o) => o.late).length),
          },
        ],
      },
      {
        name: 'Charging Bays',
        severity: chargerUtil > 85 ? 'high' : chargerUtil > 65 ? 'moderate' : 'nominal',
        utilizationPct: chargerUtil,
        summary: `${chargerCount}/${this.map.chargerCells.length} charging pads occupied.`,
        supportingNumbers: [
          { label: 'Pad Utilization', value: `${chargerUtil.toFixed(1)}%` },
          { label: 'Robots Charging', value: String(chargerCount) },
          {
            label: 'Avg Battery',
            value: `${(this.robots.reduce((a, r) => a + r.battery, 0) / Math.max(1, this.robots.length)).toFixed(1)}%`,
          },
        ],
      },
    ];

    candidates.sort((a, b) => b.utilizationPct - a.utilizationPct);
    return candidates[0];
  }

  public getDashboardSummary(): DashboardSummary {
    const stateCounts = {} as Record<RobotState, number>;
    for (const s of ROBOT_STATES) stateCounts[s] = 0;
    let batterySum = 0;
    let stuckCount = 0;
    for (const r of this.robots) {
      stateCounts[r.state]++;
      batterySum += r.battery;
      if (r.task && r.stuckSec > this.config.stuckThresholdSec) stuckCount++;
    }

    const hrs = Math.max(1 / 60, this.simTimeSec / 3600);
    const inventory = this.getInventoryLedger();

    let lowStockSkuCount = 0;
    for (let i = 0; i < this.skus.length; i++) {
      const onHand =
        this.skuInboundDock[i] +
        this.skuInStorage[i] +
        this.skuInTotes[i] +
        this.skuAwaitingShipment[i];
      if (onHand < this.skus[i].reorderPoint) lowStockSkuCount++;
    }

    const prioMap: Record<PriorityLevel, PriorityMetrics> = {
      'Same-Day': {
        priority: 'Same-Day',
        total: 0,
        open: 0,
        inProgress: 0,
        completed: 0,
        shipped: 0,
        late: 0,
        atRisk: 0,
        onTimePct: 100,
      },
      Expedited: {
        priority: 'Expedited',
        total: 0,
        open: 0,
        inProgress: 0,
        completed: 0,
        shipped: 0,
        late: 0,
        atRisk: 0,
        onTimePct: 100,
      },
      Standard: {
        priority: 'Standard',
        total: 0,
        open: 0,
        inProgress: 0,
        completed: 0,
        shipped: 0,
        late: 0,
        atRisk: 0,
        onTimePct: 100,
      },
    };

    let ordersOpen = 0;
    let ordersInProgress = 0;
    let ordersCompleted = 0;
    let ordersShipped = 0;
    let ordersLate = 0;
    let ordersAtRisk = 0;

    for (const o of this.orders) {
      const pm = prioMap[o.priority];
      pm.total++;
      if (o.status === 'open') {
        ordersOpen++;
        pm.open++;
      } else if (o.status === 'released' || o.status === 'picking') {
        ordersInProgress++;
        pm.inProgress++;
      } else if (o.status === 'packed' || o.status === 'staged') {
        ordersCompleted++;
        pm.completed++;
      } else if (o.status === 'shipped') {
        ordersShipped++;
        pm.shipped++;
      }
      if (o.late) {
        ordersLate++;
        pm.late++;
      }
      if (o.atRisk) {
        ordersAtRisk++;
        pm.atRisk++;
      }
    }

    for (const p of PRIORITY_LEVELS) {
      const pm = prioMap[p];
      if (pm.shipped > 0) {
        const shippedLate = this.orders.filter(
          (o) => o.priority === p && o.status === 'shipped' && o.late,
        ).length;
        pm.onTimePct = ((pm.shipped - shippedLate) / pm.shipped) * 100;
      }
    }

    const chargerOccupied = this.robots.filter((r) => r.state === 'charging').length;

    return {
      simTimeSec: this.simTimeSec,
      tickCount: this.tickCount,
      tickMsAvg: this.tickMsAvg,
      tickMsLast: this.tickMsLast,
      simLagMs: Math.max(0, this.tickMsLast - this.config.tickSeconds * 1000),
      robotStateCounts: stateCounts,
      inventory,
      lowStockSkuCount,
      ordersTotal: this.orders.length,
      ordersOpen,
      ordersInProgress,
      ordersCompleted,
      ordersShipped,
      ordersLate,
      ordersAtRisk,
      onTimeByPriority: PRIORITY_LEVELS.map((p) => prioMap[p]),
      unitsStowedTotal: this.unitsStowedTotal,
      unitsPickedTotal: this.unitsPickedTotal,
      unitsShippedTotal: this.unitsShippedTotal,
      stowedPerHour: this.unitsStowedTotal / hrs,
      pickedPerHour: this.unitsPickedTotal / hrs,
      shippedPerHour: this.unitsShippedTotal / hrs,
      picksPerRackVisit:
        this.rackPickVisits > 0 ? this.totalPicksOnVisits / this.rackPickVisits : 0,
      robotUtilizationPct: this.computeRobotUtilPct(),
      inboundUtilPct: this.computeStationUtilPct(this.inboundStations),
      pickUtilPct: this.computeStationUtilPct(this.pickStations),
      outboundUtilPct: this.computeStationUtilPct(this.outboundDocks),
      dockUtilPct: this.computeStationUtilPct(this.outboundDocks),
      chargerUtilPct: (chargerOccupied / Math.max(1, this.map.chargerCells.length)) * 100,
      avgBatteryPct: batterySum / Math.max(1, this.robots.length),
      stuckRobotCount: stuckCount,
      deadlockCount: this.deadlockCount,
      briefWaitCount: this.briefWaitCount,
      collisionCount: this.collisionCount,
      swapCollisionCount: this.swapCollisionCount,
      rerouteCount: this.rerouteCount,
      strategyFallbackCount: this.strategyFallbackCount,
      workerRestartCount: this.workerRestartCount,
      blockedAisleCount: this.blockedAisleCount,
      rackTimeSummary: this.getRackTimeSummary(),
      bottleneck: this.detectBottleneck(),
      history: this.history.slice(),
      tracedFlow: {
        ...this.tracedFlow,
        stages: this.tracedFlow.stages.slice(),
      },
      inventoryPausedError: this.pausedOnError,
      controlMode: this.controlMode,
      emergencyStopAll: this.emergencyStopAll,
      readyToDispatchPct: this.readyToDispatchPct,
      autoUnderfillAssign: this.autoUnderfillAssign,
      manualAutoDispatches: this.manualAutoDispatches,
    };
  }

  public getFloorSnapshot(selectedRobotId: string | null = null): CompactFloorSnapshot {
    let selectedRobotIndex: number | null = null;
    let selectedRoute: Int32Array | null = null;

    for (let i = 0; i < this.robots.length; i++) {
      const r = this.robots[i];
      this.snapRobotX[i] = r.x;
      this.snapRobotY[i] = r.y;
      this.snapRobotPrevX[i] = r.prevX;
      this.snapRobotPrevY[i] = r.prevY;
      this.snapRobotState[i] = ROBOT_STATE_INDEX[r.state];
      this.snapRobotBattery[i] = Math.round(r.battery);
      this.snapRobotCarrying[i] = r.carryingRackId ? 1 : 0;
      this.snapRobotPriority[i] =
        r.task?.priority === 'Same-Day'
          ? 3
          : r.task?.priority === 'Expedited'
            ? 2
            : r.task
              ? 1
              : 0;
      if (selectedRobotId && r.id === selectedRobotId) {
        selectedRobotIndex = i;
        if (r.route.length > r.routeIdx) {
          selectedRoute = Int32Array.from(r.route.slice(r.routeIdx));
        }
      }
    }

    for (let i = 0; i < this.racks.length; i++) {
      const rk = this.racks[i];
      this.snapRackX[i] = rk.x;
      this.snapRackY[i] = rk.y;
      this.snapRackKind[i] = rk.kind === 'tote' ? 1 : 0;
      this.snapRackFill[i] = Math.min(
        100,
        Math.round((rk.totalUnits / Math.max(1, rk.kind === 'tote' ? 16 : rk.totalCapacity)) * 100),
      );
      this.snapRackPriority[i] =
        rk.priorityHint === 'Same-Day'
          ? 3
          : rk.priorityHint === 'Expedited'
            ? 2
            : rk.priorityHint === 'Standard'
              ? 1
              : 0;
      this.snapRackStatus[i] =
        rk.status === 'stored'
          ? 0
          : rk.status === 'moving' || rk.status === 'returning'
            ? 1
            : rk.status === 'queued'
              ? 3
              : 2;
    }

    for (let i = 0; i < this.allStations.length; i++) {
      const st = this.allStations[i];
      this.snapStationStatus[i] = st.closed ? 2 : st.currentRackId ? 1 : 0;
      this.snapStationQueue[i] = st.queueRackIds.length;
      const h = this.computeStationHealth(st).health;
      this.snapStationHealth[i] = h === 'problem' ? 3 : h === 'busy' ? 2 : h === 'running' ? 1 : 0;
    }

    let highlightedRackIndices: Int32Array | null = null;
    let highlightedRobotIndices: Int32Array | null = null;
    if (this.highlightedStationIndex !== null) {
      const st = this.allStations[this.highlightedStationIndex];
      if (st) {
        const rackSet = new Set<number>();
        const robotSet = new Set<number>();
        if (st.currentRackId) {
          const rk = this.rackById.get(st.currentRackId);
          if (rk) {
            rackSet.add(rk.index);
            if (rk.carriedByRobotId) {
              const rb = this.robotById.get(rk.carriedByRobotId);
              if (rb) robotSet.add(rb.index);
            }
          }
        }
        for (const rid of st.queueRackIds) {
          const rk = this.rackById.get(rid);
          if (rk) {
            rackSet.add(rk.index);
            if (rk.carriedByRobotId) {
              const rb = this.robotById.get(rk.carriedByRobotId);
              if (rb) robotSet.add(rb.index);
            }
          }
        }
        for (const rb of this.robots) {
          if (rb.task?.stationId === st.id) {
            robotSet.add(rb.index);
            if (rb.carryingRackId) {
              const rk = this.rackById.get(rb.carryingRackId);
              if (rk) rackSet.add(rk.index);
            } else if (rb.task.rackId) {
              const rk = this.rackById.get(rb.task.rackId);
              if (rk) rackSet.add(rk.index);
            }
          }
        }
        if (rackSet.size > 0) highlightedRackIndices = Int32Array.from(rackSet);
        if (robotSet.size > 0) highlightedRobotIndices = Int32Array.from(robotSet);
      }
    }

    return {
      width: this.map.width,
      height: this.map.height,
      simTimeSec: this.simTimeSec,
      tickCount: this.tickCount,
      robotCount: this.robots.length,
      robotX: this.snapRobotX.slice(),
      robotY: this.snapRobotY.slice(),
      robotPrevX: this.snapRobotPrevX.slice(),
      robotPrevY: this.snapRobotPrevY.slice(),
      robotState: this.snapRobotState.slice(),
      robotBattery: this.snapRobotBattery.slice(),
      robotCarrying: this.snapRobotCarrying.slice(),
      robotHasPriority: this.snapRobotPriority.slice(),
      rackCount: this.racks.length,
      rackX: this.snapRackX.slice(),
      rackY: this.snapRackY.slice(),
      rackKind: this.snapRackKind.slice(),
      rackFillPct: this.snapRackFill.slice(),
      rackPriority: this.snapRackPriority.slice(),
      rackStatus: this.snapRackStatus.slice(),
      heatmap: this.heatmap.slice(),
      blockedCells: this.map.blocked.slice(),
      restrictedCells: this.restrictedMask.slice(),
      stationStatus: this.snapStationStatus.slice(),
      stationHealth: this.snapStationHealth.slice(),
      stationQueueLen: this.snapStationQueue.slice(),
      selectedRoute,
      selectedRobotIndex,
      previewRoute: this.previewRouteCells ? this.previewRouteCells.slice() : null,
      highlightedRackIndex: this.highlightedRackIndex,
      highlightedStationIndex: this.highlightedStationIndex,
      highlightedRackIndices,
      highlightedRobotIndices,
    };
  }

  public getSkuInventoryRows(): SkuInventoryRow[] {
    return this.skus.map((s) => {
      const inboundDock = this.skuInboundDock[s.id];
      const inStorage = this.skuInStorage[s.id];
      const inTotes = this.skuInTotes[s.id];
      const awaitingShipment = this.skuAwaitingShipment[s.id];
      const shipped = this.skuShipped[s.id];
      const totalOnHand = inboundDock + inStorage + inTotes + awaitingShipment;
      return {
        skuId: s.id,
        code: s.code,
        name: s.name,
        velocity: s.velocity,
        inboundDock,
        inStorage,
        inTotes,
        awaitingShipment,
        shipped,
        totalOnHand,
        reorderPoint: s.reorderPoint,
        lowStock: totalOnHand < s.reorderPoint,
      };
    });
  }

  public getRackTableRows(): RackTableRow[] {
    return this.racks.map((rk) => {
      const t = Math.max(1, rk.tripCount);
      const cap = rk.kind === 'tote' ? 16 : rk.totalCapacity;
      return {
        id: rk.id,
        index: rk.index,
        kind: rk.kind,
        status: rk.status,
        totalUnits: rk.totalUnits,
        totalCapacity: cap,
        fillPct: Math.min(100, Math.round((rk.totalUnits / Math.max(1, cap)) * 100)),
        tripCount: rk.tripCount,
        avgWaitSec: rk.tripCount > 0 ? rk.totalWaitSec / t : 0,
        avgTravelSec: rk.tripCount > 0 ? rk.totalTravelSec / t : 0,
        avgQueueSec: rk.tripCount > 0 ? rk.totalQueueSec / t : 0,
        avgStationSec: rk.tripCount > 0 ? rk.totalStationSec / t : 0,
        avgReturnSec: rk.tripCount > 0 ? rk.totalReturnSec / t : 0,
        avgTotalSec:
          rk.tripCount > 0
            ? (rk.totalWaitSec +
                rk.totalTravelSec +
                rk.totalQueueSec +
                rk.totalStationSec +
                rk.totalReturnSec) /
              t
            : 0,
        priorityHint: rk.priorityHint,
      };
    });
  }

  public getDockLoadQueue(): RackLoadItem[] {
    const items: RackLoadItem[] = [];
    for (let i = 0; i < this.skus.length; i++) {
      const dockQty = this.skuInboundDock[i];
      if (dockQty > 0) {
        const s = this.skus[i];
        items.push({
          skuId: s.id,
          code: s.code,
          name: s.name,
          velocity: s.velocity,
          qtyAvailable: dockQty,
          priority:
            s.velocity === 'fast'
              ? 'Same-Day'
              : s.velocity === 'medium'
                ? 'Expedited'
                : 'Standard',
        });
      }
    }
    if (items.length < 16) {
      for (let i = 0; i < 20 && items.length < 20; i++) {
        const s = this.skus[i];
        if (!items.some((x) => x.skuId === s.id)) {
          items.push({
            skuId: s.id,
            code: s.code,
            name: s.name,
            velocity: s.velocity,
            qtyAvailable: Math.min(12, this.config.sectionCapacity),
            priority:
              s.velocity === 'fast'
                ? 'Same-Day'
                : s.velocity === 'medium'
                  ? 'Expedited'
                  : 'Standard',
          });
        }
      }
    }
    return items.slice(0, 40);
  }

  public generateReport(): EndOfRunReport {
    const sum = this.getDashboardSummary();
    const shippedTotal = sum.ordersShipped;
    const shippedLate = this.orders.filter((o) => o.status === 'shipped' && o.late).length;
    const onTimePct =
      shippedTotal > 0 ? ((shippedTotal - shippedLate) / shippedTotal) * 100 : 100;

    const suggestions: EndOfRunReport['suggestions'] = [];
    if (sum.robotUtilizationPct > 84) {
      suggestions.push({
        title: 'Increase robot fleet capacity',
        reason: `Robot utilization reached ${sum.robotUtilizationPct.toFixed(1)}%, causing rack wait times to average ${sum.rackTimeSummary.avgWaitRobotSec.toFixed(1)}s.`,
        action: 'Raise robot count in Settings by 15–25% or enable Nearest Robot assignment.',
      });
    }
    if (sum.pickUtilPct > 78) {
      suggestions.push({
        title: 'Relieve pick station bottleneck',
        reason: `Pick stations are ${sum.pickUtilPct.toFixed(1)}% utilized with ${sum.picksPerRackVisit.toFixed(2)} picks per rack visit.`,
        action: 'Switch rack selection to Max Picks Per Rack Visit or open additional pick stations.',
      });
    }
    if (onTimePct < 95 && shippedTotal >= 3) {
      suggestions.push({
        title: 'Improve on-time ship rate',
        reason: `On-time rate is ${onTimePct.toFixed(1)}% (${shippedLate} late shipped orders).`,
        action: 'Switch order release and outbound sequencing to Earliest Cut-Off First.',
      });
    }
    if (sum.deadlockCount > 0) {
      suggestions.push({
        title: 'Reduce aisle congestion & deadlocks',
        reason: `${sum.deadlockCount} deadlock recovery event(s) and ${sum.rerouteCount} reroute(s) occurred.`,
        action: 'Use the congestion heatmap layer on Live Floor to locate hot cross-aisles and spread fast movers across racks.',
      });
    }
    if (sum.avgBatteryPct < 45) {
      suggestions.push({
        title: 'Adjust charging threshold',
        reason: `Average fleet battery dropped to ${sum.avgBatteryPct.toFixed(1)}%.`,
        action: 'Raise battery low threshold in Settings or reduce peak travel distances via Fast Movers Near Stations stow rule.',
      });
    }
    if (suggestions.length === 0) {
      suggestions.push({
        title: 'System operating within target bounds',
        reason: `Inventory is ${sum.inventory.balanced ? 'strictly balanced' : 'imbalanced'}, robot utilization is ${sum.robotUtilizationPct.toFixed(1)}%, and collisions are zero.`,
        action: 'Run Holiday Peak or Same-Day Rush scenarios in Settings to stress-test throughput limits.',
      });
    }

    return {
      generatedAtSimSec: this.simTimeSec,
      scenarioId: this.config.scenarioId,
      strategyName: this.strategy.name,
      metrics: {
        ordersShipped: shippedTotal,
        ordersLate: sum.ordersLate,
        onTimePct,
        stowedPerHour: sum.stowedPerHour,
        pickedPerHour: sum.pickedPerHour,
        shippedPerHour: sum.shippedPerHour,
        picksPerRackVisit: sum.picksPerRackVisit,
        robotUtilPct: sum.robotUtilizationPct,
        pickUtilPct: sum.pickUtilPct,
        inboundUtilPct: sum.inboundUtilPct,
        outboundUtilPct: sum.outboundUtilPct,
        avgRackTripSec: sum.rackTimeSummary.avgTotalSec,
        p95RackTripSec: sum.rackTimeSummary.p95TotalSec,
        deadlocks: sum.deadlockCount,
        collisions: sum.collisionCount + sum.swapCollisionCount,
        inventoryBalanced: sum.inventory.balanced,
      },
      suggestions,
    };
  }

  // ============================================================
  // RACK FINDER, FILL CHECK, TASKING, MANUAL CONTROL & TASK QUEUE
  // ============================================================

  private recordManualLog(
    objectType: ManualActionLog['objectType'],
    objectId: string,
    action: string,
    before: string,
    after: string,
    ok: boolean,
    reason?: string,
  ): void {
    this.manualActionLog.unshift({
      id: this.nextManualLogId++,
      simTimeSec: this.simTimeSec,
      objectType,
      objectId,
      action,
      before,
      after,
      ok,
      reason,
    });
    if (this.manualActionLog.length > 300) {
      this.manualActionLog.length = 300;
    }
    this.logEvent(
      ok ? 'info' : 'warn',
      'strategy',
      `[Manual] ${action} on ${objectId}: ${before} → ${after}${reason ? ` (${reason})` : ''}`,
      objectType === 'rack'
        ? { rackId: objectId }
        : objectType === 'robot'
          ? { robotId: objectId }
          : undefined,
    );
  }

  public setControlMode(mode: ControlMode): void {
    const prev = this.controlMode;
    this.controlMode = mode;
    this.recordManualLog('mode', 'control_mode', 'Set control mode', prev, mode, true);
  }

  public setReadyToDispatchPct(pct: number): void {
    const prev = `${this.readyToDispatchPct}%`;
    this.readyToDispatchPct = Math.max(10, Math.min(100, Math.round(pct)));
    this.recordManualLog('system', 'threshold', 'Set ready-to-dispatch threshold', prev, `${this.readyToDispatchPct}%`, true);
  }

  public setAutoUnderfillAssign(enabled: boolean): void {
    const prev = String(this.autoUnderfillAssign);
    this.autoUnderfillAssign = enabled;
    this.recordManualLog('system', 'auto_underfill', 'Toggle auto-assign underfilled', prev, String(enabled), true);
  }

  public setHighlightedRack(rackId: string | null): void {
    if (!rackId) {
      this.highlightedRackIndex = null;
      return;
    }
    const rk = this.rackById.get(rackId);
    this.highlightedRackIndex = rk ? rk.index : null;
  }

  public setRackHold(rackId: string, hold: boolean): CommandResult {
    const rk = this.rackById.get(rackId);
    if (!rk) return { ok: false, reason: `Rack ${rackId} not found.` };
    const before = rk.onHold ? 'on_hold' : rk.status;
    rk.onHold = hold;
    if (hold && rk.status === 'stored') rk.status = 'on_hold';
    else if (!hold && rk.status === 'on_hold') rk.status = 'stored';
    this.recordManualLog('rack', rackId, hold ? 'Hold rack' : 'Release rack hold', before, rk.status, true);
    return { ok: true };
  }

  public setRackOverride(rackId: string, override: boolean): CommandResult {
    const rk = this.rackById.get(rackId);
    if (!rk) return { ok: false, reason: `Rack ${rackId} not found.` };
    const before = String(Boolean(rk.manualOverride));
    rk.manualOverride = override;
    this.recordManualLog('rack', rackId, 'Set rack manual override', before, String(override), true);
    return { ok: true };
  }

  public setRobotOverride(robotId: string, override: boolean): CommandResult {
    const rb = this.robotById.get(robotId);
    if (!rb) return { ok: false, reason: `Robot ${robotId} not found.` };
    const before = String(Boolean(rb.manualOverride));
    rb.manualOverride = override;
    this.recordManualLog('robot', robotId, 'Set robot manual override', before, String(override), true);
    return { ok: true };
  }

  private getToteRackCarrier(rack: RackEntity): string | null {
    for (const sec of rack.sections) {
      if (sec.kind === 'tote' && sec.toteId) {
        const t = this.totes.get(sec.toteId);
        if (t?.carrier) return t.carrier;
      }
    }
    return null;
  }

  private getOccupiedSectionCount(rack: RackEntity): number {
    let occ = 0;
    for (const sec of rack.sections) {
      if (sec.kind !== 'empty') occ++;
    }
    return occ;
  }

  private loadCompatibleTotesOntoRackAtStation(rack: RackEntity, st: StationEntity): number {
    let rackCarrier = this.getToteRackCarrier(rack);
    let loaded = 0;
    const fullIds = st.activeToteIds.filter((id) => {
      const t = this.totes.get(id);
      return t && t.status === 'full_at_station';
    });
    for (const tid of fullIds) {
      const tote = this.totes.get(tid);
      if (!tote) continue;
      if (rackCarrier && tote.carrier !== rackCarrier) continue;
      const emptySec = rack.sections.find((s) => s.kind === 'empty');
      if (!emptySec) break;
      emptySec.kind = 'tote';
      emptySec.toteId = tote.id;
      emptySec.qty = tote.totalUnits;
      emptySec.status = 'full';
      rack.totalUnits += 1;
      rackCarrier = tote.carrier;
      if (
        !rack.priorityHint ||
        PRIORITY_SCORE[tote.priority] > PRIORITY_SCORE[rack.priorityHint]
      ) {
        rack.priorityHint = tote.priority;
      }
      tote.status = 'on_tote_rack';
      tote.toteRackId = rack.id;
      tote.toteSectionIdx = emptySec.index;
      st.activeToteIds = st.activeToteIds.filter((id) => id !== tid);
      st.completedTotes++;
      loaded++;
    }
    return loaded;
  }

  public getRackFinderItems(): RackFinderItem[] {
    return this.racks.map((rk) => {
      const occ = this.getOccupiedSectionCount(rk);
      const skuCodes: string[] = [];
      const toteIds: string[] = [];
      const orderIds: string[] = [];
      let earliestCutoff: number | null = null;
      let carrier: string | null = null;

      for (const sec of rk.sections) {
        if (sec.kind === 'sku' && sec.skuId !== null) {
          const code = this.skus[sec.skuId]?.code;
          if (code && !skuCodes.includes(code)) skuCodes.push(code);
        } else if (sec.kind === 'tote' && sec.toteId) {
          toteIds.push(sec.toteId);
          const t = this.totes.get(sec.toteId);
          if (t) {
            if (!orderIds.includes(t.orderId)) orderIds.push(t.orderId);
            if (!carrier) carrier = t.carrier;
            const o = this.orderById.get(t.orderId);
            if (o && (earliestCutoff === null || o.cutoffSec < earliestCutoff)) {
              earliestCutoff = o.cutoffSec;
            }
          }
        }
      }

      const cap = rk.kind === 'tote' ? 16 : rk.totalCapacity;
      const stationId = rk.currentTrip?.stationId ?? null;
      let nearestStationDist = Infinity;
      for (const st of this.allStations) {
        const d = Math.abs(st.x - rk.x) + Math.abs(st.y - rk.y);
        if (d < nearestStationDist) nearestStationDist = d;
      }

      return {
        id: rk.id,
        index: rk.index,
        kind: rk.kind,
        status: rk.onHold ? 'on_hold' : rk.status,
        x: rk.x,
        y: rk.y,
        homeX: rk.homeX,
        homeY: rk.homeY,
        occupiedSections: occ,
        totalUnits: rk.totalUnits,
        totalCapacity: cap,
        sectionFillPct: Math.round((occ / 16) * 100),
        unitFillPct: Math.min(100, Math.round((rk.totalUnits / Math.max(1, cap)) * 100)),
        priorityHint: rk.priorityHint,
        earliestCutoffSec: earliestCutoff,
        idleSec: Math.max(0, this.simTimeSec - (rk.lastActiveSec ?? 0)),
        nearestStationDist: Number.isFinite(nearestStationDist) ? nearestStationDist : 0,
        assignedRobotId: rk.carriedByRobotId,
        activeTaskId: rk.activeTaskId ?? null,
        skuCodes,
        toteIds,
        orderIds,
        stationId,
        carrier,
        onHold: Boolean(rk.onHold),
        manualOverride: Boolean(rk.manualOverride),
      };
    });
  }

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  public getRackDetails(rackId: string): any | null {
    const rk = this.rackById.get(rackId);
    if (!rk) return null;
    const occ = this.getOccupiedSectionCount(rk);
    const cap = rk.kind === 'tote' ? 16 : rk.totalCapacity;
    const robot = rk.carriedByRobotId ? this.robotById.get(rk.carriedByRobotId) : null;
    const activeTask = rk.activeTaskId
      ? this.managedTasks.find((t) => t.id === rk.activeTaskId) ?? null
      : null;

    let etaSec = 0;
    if (robot?.task) {
      const dist = Math.abs(robot.task.targetX - robot.x) + Math.abs(robot.task.targetY - robot.y);
      etaSec = dist * (robot.carryingRackId ? 0.72 : 0.48);
    }

    return {
      ...rk,
      status: rk.onHold ? 'on_hold' : rk.status,
      occupiedSections: occ,
      sectionFillPct: Math.round((occ / 16) * 100),
      unitFillPct: Math.min(100, Math.round((rk.totalUnits / Math.max(1, cap)) * 100)),
      totalCapacity: cap,
      assignedRobot: robot
        ? {
            id: robot.id,
            state: robot.state,
            battery: robot.battery,
            x: robot.x,
            y: robot.y,
            routeLength: Math.max(0, robot.route.length - robot.routeIdx),
            paused: Boolean(robot.paused),
            emergencyStopped: Boolean(robot.emergencyStopped),
          }
        : null,
      activeTask,
      etaSec,
      carrier: rk.kind === 'tote' ? this.getToteRackCarrier(rk) : null,
      recentTrips: this.tripRecords.filter((tr) => tr.rackId === rk.id).slice(-8).reverse(),
      sections: rk.sections.map((s) => {
        const tote = s.toteId ? this.totes.get(s.toteId) : undefined;
        const order = tote ? this.orderById.get(tote.orderId) : undefined;
        return {
          ...s,
          skuCode: s.skuId !== null ? this.skus[s.skuId]?.code : null,
          skuName: s.skuId !== null ? this.skus[s.skuId]?.name : null,
          velocity: s.skuId !== null ? this.skus[s.skuId]?.velocity : null,
          orderId: tote?.orderId ?? null,
          carrier: tote?.carrier ?? null,
          priority: order?.priority ?? (s.skuId !== null && this.skus[s.skuId]?.velocity === 'fast' ? 'Same-Day' : null),
          cutoffSec: order?.cutoffSec ?? null,
        };
      }),
    };
  }

  public checkRackFill(rackId: string): RackFillCheckResult | null {
    const rk = this.rackById.get(rackId);
    if (!rk) return null;
    const occ = this.getOccupiedSectionCount(rk);
    const freeSections = 16 - occ;
    const cap = rk.kind === 'tote' ? 16 : rk.totalCapacity;
    const freeUnitCapacity = Math.max(0, cap - rk.totalUnits);
    const sectionFillPct = Math.round((occ / 16) * 100);
    const unitFillPct = Math.min(100, Math.round((rk.totalUnits / Math.max(1, cap)) * 100));
    const meetsThreshold = sectionFillPct >= this.readyToDispatchPct;
    const carrier = rk.kind === 'tote' ? this.getToteRackCarrier(rk) : null;

    let earliestCutoffSec: number | null = null;
    if (rk.kind === 'tote') {
      const c = this.earliestCutoffOnToteRack(rk);
      if (Number.isFinite(c) && occ > 0) earliestCutoffSec = this.simTimeSec + c;
    }
    const cutoffAtRisk = earliestCutoffSec !== null && earliestCutoffSec - this.simTimeSec < 480;

    // Inbound stow check
    let inboundStowUnits = 0;
    for (let i = 0; i < this.skuInboundDock.length; i++) inboundStowUnits += this.skuInboundDock[i];
    const hasInboundStow = rk.kind === 'storage' && freeSections > 0 && inboundStowUnits > 0;
    const compatInbound = this.inboundStations.find((s) => !s.closed && s.queueRackIds.length < this.config.maxQueueLength)?.id ?? null;

    // Pick demand check (storage racks only)
    let pickOrdersCount = 0;
    let compatPickForSku: string | null = null;
    if (rk.kind === 'storage' && rk.totalUnits > 0) {
      const rackSkus = new Set<number>();
      for (const sec of rk.sections) {
        if (sec.kind === 'sku' && sec.skuId !== null && sec.qty > 0) rackSkus.add(sec.skuId);
      }
      for (const st of this.pickStations) {
        if (st.closed) continue;
        for (const tid of st.activeToteIds) {
          const t = this.totes.get(tid);
          const o = t ? this.orderById.get(t.orderId) : undefined;
          if (!o || !t || t.status !== 'filling') continue;
          if (o.lines.some((l) => l.qtyOrdered > l.qtyPicked && rackSkus.has(l.skuId))) {
            pickOrdersCount++;
            if (!compatPickForSku) compatPickForSku = st.id;
          }
        }
      }
    }

    // Compatible full totes waiting at pick stations (for tote racks)
    let compatibleToteCount = 0;
    let compatPickForTotes: string | null = null;
    if (rk.kind === 'tote' && freeSections > 0) {
      for (const st of this.pickStations) {
        if (st.closed) continue;
        let stationMatch = 0;
        for (const tid of st.activeToteIds) {
          const t = this.totes.get(tid);
          if (t && t.status === 'full_at_station' && (!carrier || t.carrier === carrier)) {
            stationMatch++;
          }
        }
        if (stationMatch > 0) {
          compatibleToteCount += stationMatch;
          if (!compatPickForTotes) compatPickForTotes = st.id;
        }
      }
    }

    const compatOutbound =
      this.outboundDocks.find((d) => !d.closed && (!carrier || d.carrier === carrier) && d.queueRackIds.length < this.config.maxQueueLength)?.id ??
      this.outboundDocks.find((d) => !d.closed && d.queueRackIds.length < this.config.maxQueueLength)?.id ??
      null;

    let suggestedTaskType: ManualTaskType | null = null;
    let reason = '';
    const canPartialDispatch = rk.kind === 'tote' && occ > 0 && !meetsThreshold;

    if (rk.kind === 'tote') {
      if (meetsThreshold && compatOutbound) {
        suggestedTaskType = 'outbound';
        reason = `Tote rack is at ${sectionFillPct}% (≥ ${this.readyToDispatchPct}% threshold). Ready to dispatch directly to outbound ${compatOutbound}.`;
      } else if (cutoffAtRisk && occ > 0 && compatOutbound) {
        suggestedTaskType = 'outbound';
        reason = `Cut-off is at risk (<8 min remaining). Partial dispatch of ${occ}/16 totes to ${compatOutbound} recommended.`;
      } else if (compatibleToteCount > 0 && compatPickForTotes && compatOutbound) {
        suggestedTaskType = 'fill_and_ship';
        reason = `Below ${this.readyToDispatchPct}% threshold (${occ}/16). Found ${compatibleToteCount} compatible full tote(s)${carrier ? ` for ${carrier}` : ''} at ${compatPickForTotes}. Recommend Fill and Ship.`;
      } else if (occ > 0 && compatOutbound) {
        suggestedTaskType = null;
        reason = `Below ${this.readyToDispatchPct}% threshold (${occ}/16) and no compatible full totes waiting at pick stations right now. You may hold or force partial dispatch.`;
      } else {
        suggestedTaskType = null;
        reason = 'Tote rack is empty and no compatible full totes are currently waiting at pick stations.';
      }
    } else {
      if (pickOrdersCount > 0 && compatPickForSku) {
        suggestedTaskType = 'pick';
        reason = `Carries stock needed by ${pickOrdersCount} active order(s). Send to ${compatPickForSku}, then return to storage (never outbound).`;
      } else if (hasInboundStow && compatInbound) {
        suggestedTaskType = 'stow';
        reason = `${freeSections} free section(s) (${freeUnitCapacity} units capacity) available for ${inboundStowUnits} inbound units waiting at dock.`;
      } else if (freeSections === 0) {
        suggestedTaskType = null;
        reason = 'Inventory rack is 100% full and no active orders currently need its SKUs.';
      } else {
        suggestedTaskType = null;
        reason = 'No inbound shipments waiting to stow and no open orders need this rack’s SKUs right now.';
      }
    }

    return {
      rackId: rk.id,
      kind: rk.kind,
      occupiedSections: occ,
      freeSections,
      totalUnits: rk.totalUnits,
      totalCapacity: cap,
      freeUnitCapacity,
      sectionFillPct,
      unitFillPct,
      readyThresholdPct: this.readyToDispatchPct,
      meetsThreshold,
      hasInboundStow,
      inboundStowUnits,
      hasPickDemand: pickOrdersCount > 0,
      pickOrdersCount,
      hasCompatibleTotes: compatibleToteCount > 0,
      compatibleToteCount,
      compatiblePickStationId: rk.kind === 'tote' ? compatPickForTotes : compatPickForSku,
      compatibleOutboundStationId: compatOutbound,
      compatibleInboundStationId: compatInbound,
      carrier,
      cutoffAtRisk,
      earliestCutoffSec,
      canPartialDispatch,
      suggestedTaskType,
      reason,
    };
  }

  public suggestTaskForRack(rackId: string): TaskSuggestion {
    const chk = this.checkRackFill(rackId);
    const rk = this.rackById.get(rackId);
    if (!chk || !rk) {
      return {
        ok: false,
        rackId,
        taskType: null,
        robotId: null,
        inboundStationId: null,
        pickStationId: null,
        outboundStationId: null,
        etaSec: 0,
        carrier: null,
        reason: `Rack ${rackId} not found.`,
      };
    }

    // Pick nearest idle, non-stopped, healthy-battery robot
    let bestRobot: RobotEntity | null = null;
    let bestDist = Infinity;
    for (const r of this.robots) {
      if (r.state !== 'idle' || r.task || r.paused || r.emergencyStopped || r.battery < this.config.batteryLowThreshold) {
        continue;
      }
      const d = Math.abs(r.x - rk.x) + Math.abs(r.y - rk.y);
      if (d < bestDist) {
        bestDist = d;
        bestRobot = r;
      }
    }

    const stId =
      chk.suggestedTaskType === 'stow'
        ? chk.compatibleInboundStationId
        : chk.suggestedTaskType === 'outbound'
          ? chk.compatibleOutboundStationId
          : chk.compatiblePickStationId;
    const st = stId ? this.stationById.get(stId) : null;
    const stDist = st ? Math.abs(st.x - rk.x) + Math.abs(st.y - rk.y) : 40;
    const etaSec = (bestDist < Infinity ? bestDist * 0.48 : 30) + stDist * 0.72 + 12;

    if (!chk.suggestedTaskType) {
      return {
        ok: false,
        rackId,
        taskType: null,
        robotId: bestRobot?.id ?? null,
        inboundStationId: chk.compatibleInboundStationId,
        pickStationId: chk.compatiblePickStationId,
        outboundStationId: chk.compatibleOutboundStationId,
        etaSec: 0,
        carrier: chk.carrier,
        reason: chk.reason,
      };
    }

    return {
      ok: true,
      rackId,
      taskType: chk.suggestedTaskType,
      robotId: bestRobot?.id ?? null,
      inboundStationId: chk.compatibleInboundStationId,
      pickStationId: chk.compatiblePickStationId,
      outboundStationId: chk.compatibleOutboundStationId,
      etaSec,
      carrier: chk.carrier,
      reason: `${chk.reason}${bestRobot ? ` Assigned nearest idle robot ${bestRobot.id} (${bestDist} cells away, ${bestRobot.battery.toFixed(0)}% battery).` : ' No idle robot free — task will queue.'}`,
    };
  }

  public assignManualTask(opts: {
    rackId: string;
    taskType: ManualTaskType;
    robotId?: string | null;
    inboundStationId?: string | null;
    pickStationId?: string | null;
    outboundStationId?: string | null;
    priority?: PriorityLevel;
    stops?: RouteStop[];
    partialDispatch?: boolean;
    isManual?: boolean;
    reason?: string;
  }): CommandResult {
    const rk = this.rackById.get(opts.rackId);
    if (!rk) {
      this.recordManualLog('rack', opts.rackId, `Assign ${opts.taskType}`, 'unknown', 'rejected', false, 'Rack not found');
      return { ok: false, reason: `Rack ${opts.rackId} not found.` };
    }
    if (this.emergencyStopAll) {
      const reason = 'Global emergency stop is active. Resume all robots before assigning tasks.';
      this.recordManualLog('rack', rk.id, `Assign ${opts.taskType}`, rk.status, 'rejected', false, reason);
      return { ok: false, reason };
    }

    // Strict rule: one active/queued task per rack
    if (rk.reservedByTask || rk.activeTaskId) {
      const reason = `Rack ${rk.id} already has an active or queued task (${rk.activeTaskId ?? 'autonomous task'}). Cancel it first.`;
      this.recordManualLog('rack', rk.id, `Assign ${opts.taskType}`, rk.status, 'rejected', false, reason);
      return { ok: false, reason };
    }

    // Rule: inventory rack never goes to outbound
    if (rk.kind === 'storage' && (opts.taskType === 'outbound' || opts.taskType === 'fill_and_ship')) {
      const reason = `Inventory rack ${rk.id} cannot go to outbound docks. Assign a pick or stow task instead.`;
      this.recordManualLog('rack', rk.id, `Assign ${opts.taskType}`, rk.status, 'rejected', false, reason);
      return { ok: false, reason };
    }

    const occ = this.getOccupiedSectionCount(rk);
    if (opts.taskType === 'stow' && rk.kind === 'storage' && occ >= 16 && rk.totalUnits >= rk.totalCapacity) {
      const reason = `Rack ${rk.id} is completely full (${rk.totalUnits}/${rk.totalCapacity}).`;
      this.recordManualLog('rack', rk.id, 'Assign stow', 'full', 'rejected', false, reason);
      return { ok: false, reason };
    }

    if (opts.taskType === 'outbound' && rk.kind === 'tote' && occ === 0) {
      const reason = `Tote rack ${rk.id} is empty and cannot be dispatched outbound.`;
      this.recordManualLog('rack', rk.id, 'Assign outbound', 'empty', 'rejected', false, reason);
      return { ok: false, reason };
    }

    const carrier = rk.kind === 'tote' ? this.getToteRackCarrier(rk) : null;
    if (opts.outboundStationId && rk.kind === 'tote' && carrier) {
      const outDock = this.stationById.get(opts.outboundStationId);
      if (outDock?.carrier && outDock.carrier !== carrier) {
        const reason = `Carrier mismatch: ${rk.id} holds ${carrier} totes, but ${outDock.id} serves ${outDock.carrier}.`;
        this.recordManualLog('rack', rk.id, 'Assign outbound', rk.status, 'rejected', false, reason);
        return { ok: false, reason };
      }
    }

    // Resolve robot if specified
    let robot: RobotEntity | null = null;
    if (opts.robotId) {
      const rb = this.robotById.get(opts.robotId);
      if (!rb) return { ok: false, reason: `Robot ${opts.robotId} not found.` };
      if (rb.carryingRackId && rb.carryingRackId !== rk.id) {
        const reason = `Robot ${rb.id} is already carrying rack ${rb.carryingRackId}. A robot can carry only one rack.`;
        this.recordManualLog('robot', rb.id, 'Assign task', rb.carryingRackId, 'rejected', false, reason);
        return { ok: false, reason };
      }
      if (rb.emergencyStopped || rb.state === 'broken') {
        const reason = `Robot ${rb.id} is ${rb.emergencyStopped ? 'emergency stopped' : 'broken'}.`;
        return { ok: false, reason };
      }
      if (rb.battery < this.config.batteryLowThreshold) {
        const reason = `Robot ${rb.id} battery (${rb.battery.toFixed(0)}%) is below safe threshold (${this.config.batteryLowThreshold}%). Charge it first.`;
        return { ok: false, reason };
      }
      robot = rb;
    } else {
      let bestDist = Infinity;
      for (const r of this.robots) {
        if (r.state !== 'idle' || r.task || r.paused || r.emergencyStopped || r.battery < this.config.batteryLowThreshold) {
          continue;
        }
        const d = Math.abs(r.x - rk.x) + Math.abs(r.y - rk.y);
        if (d < bestDist) {
          bestDist = d;
          robot = r;
        }
      }
    }

    // Build stop list
    const stops: RouteStop[] = [];
    let primaryStation: StationEntity | null = null;
    if (opts.taskType === 'multi_stop' && opts.stops && opts.stops.length > 0) {
      stops.push(...opts.stops);
    } else if (opts.taskType === 'stow') {
      const st = (opts.inboundStationId ? this.stationById.get(opts.inboundStationId) : null)
        ?? this.inboundStations.find((s) => !s.closed);
      if (!st) return { ok: false, reason: 'No open inbound station available.' };
      primaryStation = st;
      stops.push({ id: `s1`, kind: 'inbound', label: st.id, x: st.x, y: st.y, stationId: st.id });
      stops.push({ id: `s2`, kind: 'storage', label: `Home (${rk.homeX},${rk.homeY})`, x: rk.homeX, y: rk.homeY });
    } else if (opts.taskType === 'pick') {
      const st = (opts.pickStationId ? this.stationById.get(opts.pickStationId) : null)
        ?? this.pickStations.find((s) => !s.closed);
      if (!st) return { ok: false, reason: 'No open pick station available.' };
      primaryStation = st;
      stops.push({ id: `s1`, kind: 'pick', label: st.id, x: st.x, y: st.y, stationId: st.id });
      stops.push({ id: `s2`, kind: 'storage', label: `Home (${rk.homeX},${rk.homeY})`, x: rk.homeX, y: rk.homeY });
    } else if (opts.taskType === 'fill_and_ship') {
      const pk = (opts.pickStationId ? this.stationById.get(opts.pickStationId) : null)
        ?? this.pickStations.find((s) => !s.closed);
      const ob = (opts.outboundStationId ? this.stationById.get(opts.outboundStationId) : null)
        ?? this.outboundDocks.find((d) => !d.closed && (!carrier || d.carrier === carrier))
        ?? this.outboundDocks.find((d) => !d.closed);
      if (!pk || !ob) return { ok: false, reason: 'Missing open pick station or outbound dock.' };
      primaryStation = pk;
      stops.push({ id: `s1`, kind: 'pick', label: pk.id, x: pk.x, y: pk.y, stationId: pk.id });
      stops.push({ id: `s2`, kind: 'outbound', label: ob.id, x: ob.x, y: ob.y, stationId: ob.id });
      stops.push({ id: `s3`, kind: 'storage', label: `Home (${rk.homeX},${rk.homeY})`, x: rk.homeX, y: rk.homeY });
    } else if (opts.taskType === 'outbound') {
      const ob = (opts.outboundStationId ? this.stationById.get(opts.outboundStationId) : null)
        ?? this.outboundDocks.find((d) => !d.closed && (!carrier || d.carrier === carrier))
        ?? this.outboundDocks.find((d) => !d.closed);
      if (!ob) return { ok: false, reason: 'No open outbound dock available.' };
      primaryStation = ob;
      stops.push({ id: `s1`, kind: 'outbound', label: ob.id, x: ob.x, y: ob.y, stationId: ob.id });
      stops.push({ id: `s2`, kind: 'storage', label: `Home (${rk.homeX},${rk.homeY})`, x: rk.homeX, y: rk.homeY });
    } else if (opts.taskType === 'return_storage') {
      stops.push({ id: `s1`, kind: 'storage', label: `Home (${rk.homeX},${rk.homeY})`, x: rk.homeX, y: rk.homeY });
    }

    // Safety check: reject any target station that is locked out
    for (const stop of stops) {
      if (stop.stationId) {
        const stCheck = this.stationById.get(stop.stationId);
        if (stCheck?.lockedOut) {
          const reason = `Safety lockout active on ${stCheck.id}: ${stCheck.lockoutReason ?? 'locked out'}. Unlock with confirmation first.`;
          this.logSafetyBypass('station_lockout', stCheck.id, `Rejected manual task targeting locked station ${stCheck.id}.`);
          this.recordManualLog('station', stCheck.id, `Assign ${opts.taskType}`, 'locked_out', 'rejected', false, reason);
          return { ok: false, reason };
        }
      } else {
        const idx = cellIdx(stop.x, stop.y, this.map.width);
        if (this.restrictedMask[idx] === 1) {
          const reason = `Safety restricted zone covers (${stop.x}, ${stop.y}). Cannot assign route through restricted area.`;
          this.logSafetyBypass('restricted_zone', `(${stop.x},${stop.y})`, `Rejected task stop inside restricted zone.`);
          this.recordManualLog('rack', rk.id, `Assign ${opts.taskType}`, rk.status, 'rejected', false, reason);
          return { ok: false, reason };
        }
      }
    }

    if (primaryStation?.lockedOut) {
      const reason = `Safety lockout active on ${primaryStation.id}.`;
      this.logSafetyBypass('station_lockout', primaryStation.id, reason);
      return { ok: false, reason };
    }

    const taskId = `TSK-${String(this.nextManagedTaskSeq++).padStart(5, '0')}`;
    const priority = opts.priority ?? rk.priorityHint ?? 'Standard';
    const managed: ManagedTask = {
      id: taskId,
      rackId: rk.id,
      robotId: robot?.id ?? null,
      type: opts.taskType,
      status: robot ? 'active' : 'queued',
      priority,
      stops,
      currentStopIdx: 0,
      createdAtSec: this.simTimeSec,
      startedAtSec: robot ? this.simTimeSec : null,
      completedAtSec: null,
      etaSec: stops.reduce((acc, s, i) => {
        const prevX = i === 0 ? rk.x : stops[i - 1].x;
        const prevY = i === 0 ? rk.y : stops[i - 1].y;
        return acc + (Math.abs(s.x - prevX) + Math.abs(s.y - prevY)) * 0.72 + 6;
      }, 0),
      carrier,
      reason: opts.reason ?? `Manual ${opts.taskType} task`,
      isManual: opts.isManual !== false,
      canUndo: !robot || rk.status === 'stored',
      partialDispatch: opts.partialDispatch,
    };

    this.managedTasks.unshift(managed);
    if (this.managedTasks.length > 250) this.managedTasks.length = 250;
    rk.activeTaskId = taskId;
    rk.reservedByTask = true;
    rk.priorityHint = priority;

    if (robot) {
      this.bindManagedTaskToRobot(managed, robot, rk, primaryStation, opts.outboundStationId ?? null);
    }

    this.recordManualLog(
      'task',
      taskId,
      `Assign ${opts.taskType}`,
      `${rk.id} (${rk.status})`,
      `${robot?.id ?? 'queued'} → ${stops.map((s) => s.label).join(' → ')}`,
      true,
    );
    return { ok: true, taskId };
  }

  private bindManagedTaskToRobot(
    mt: ManagedTask,
    robot: RobotEntity,
    rk: RackEntity,
    primaryStation: StationEntity | null,
    outboundStationId: string | null,
  ): void {
    mt.robotId = robot.id;
    mt.status = 'active';
    mt.startedAtSec = this.simTimeSec;
    if (mt.type === 'multi_stop') {
      const stop0 = mt.stops[0];
      robot.task = {
        kind: 'multi_stop',
        rackId: rk.id,
        stationId: stop0.stationId ?? null,
        targetX: stop0.x,
        targetY: stop0.y,
        orderId: null,
        skuId: null,
        qty: 0,
        toteId: null,
        createdAtSec: this.simTimeSec,
        priority: mt.priority,
        managedTaskId: mt.id,
      };
      robot.state = robot.carryingRackId === rk.id ? 'carrying' : 'empty_travel';
      robot.route = [];
      robot.routeIdx = 0;
      return;
    }

    if (mt.type === 'return_storage') {
      this.assignReturnTask(robot, rk, 'pick_return');
      if (robot.task) robot.task.managedTaskId = mt.id;
      return;
    }

    if (!primaryStation) {
      const firstId = mt.stops[0]?.stationId;
      primaryStation = firstId ? this.stationById.get(firstId) ?? null : null;
    }
    if (!primaryStation) return;

    const tripType: 'stow' | 'pick' | 'outbound' =
      mt.type === 'stow' ? 'stow' : mt.type === 'outbound' ? 'outbound' : 'pick';
    const skuId = tripType === 'stow' ? this.findAvailableDockSkuId() : null;
    this.startRackTrip(robot, rk, primaryStation, tripType, null, skuId, tripType === 'stow' ? 12 : 4);
    if (robot.task) {
      robot.task.managedTaskId = mt.id;
      robot.task.priority = mt.priority;
      robot.task.outboundStationId =
        outboundStationId ?? (mt.type === 'fill_and_ship' ? mt.stops[1]?.stationId ?? null : null);
    }
  }

  private findAvailableDockSkuId(): number | null {
    for (let i = 0; i < this.skuInboundDock.length; i++) {
      if (this.skuInboundDock[i] > 0) return i;
    }
    return null;
  }

  private promoteQueuedManagedTasks(): void {
    const queued = this.managedTasks.filter((t) => t.status === 'queued');
    for (const mt of queued) {
      if (!mt.rackId) continue;
      const rk = this.rackById.get(mt.rackId);
      if (!rk) continue;
      const robot = this.robots.find(
        (r) =>
          r.state === 'idle' &&
          !r.task &&
          !r.paused &&
          !r.emergencyStopped &&
          r.battery >= this.config.batteryLowThreshold,
      );
      if (!robot) break;
      const stId = mt.stops[0]?.stationId;
      const st = stId ? this.stationById.get(stId) ?? null : null;
      this.bindManagedTaskToRobot(mt, robot, rk, st, mt.stops[1]?.stationId ?? null);
    }
  }

  public cancelManagedTask(taskId: string): CommandResult {
    const mt = this.managedTasks.find((t) => t.id === taskId);
    if (!mt) return { ok: false, reason: `Task ${taskId} not found.` };
    const before = `${mt.status} (${mt.rackId ?? '—'})`;
    mt.status = 'cancelled';
    mt.completedAtSec = this.simTimeSec;
    mt.canUndo = false;

    const rk = mt.rackId ? this.rackById.get(mt.rackId) : null;
    const rb = mt.robotId ? this.robotById.get(mt.robotId) : null;

    // Clear station queue reservation
    if (rk) {
      for (const st of this.allStations) {
        if (st.currentRackId === rk.id) st.currentRackId = null;
        if (st.queueRackIds.includes(rk.id)) {
          st.queueRackIds = st.queueRackIds.filter((id) => id !== rk.id);
          this.advanceStationQueue(st);
        }
      }
      rk.activeTaskId = null;
    }

    // Safety: NEVER lose inventory or totes — if carrying a rack, return it safely to storage!
    if (rb && rk && rb.carryingRackId === rk.id) {
      this.assignReturnTask(rb, rk, 'pick_return');
      rk.status = 'returning';
      this.recordManualLog('task', taskId, 'Cancel task (returning rack)', before, `returning ${rk.id} safely`, true);
      return { ok: true };
    }

    if (rk) {
      rk.reservedByTask = false;
      rk.status = rk.onHold ? 'on_hold' : 'stored';
      rk.currentTrip = null;
    }
    if (rb && rb.task?.managedTaskId === taskId) {
      rb.task = null;
      rb.route = [];
      rb.routeIdx = 0;
      rb.state = 'idle';
    }
    this.recordManualLog('task', taskId, 'Cancel task', before, 'cancelled', true);
    return { ok: true };
  }

  public undoManagedTask(taskId: string): CommandResult {
    const mt = this.managedTasks.find((t) => t.id === taskId);
    if (!mt) return { ok: false, reason: `Task ${taskId} not found.` };
    if (!mt.canUndo) return { ok: false, reason: 'Task has already started moving and cannot be undone. Use Cancel instead.' };
    return this.cancelManagedTask(taskId);
  }

  public retryManagedTask(taskId: string): CommandResult {
    const mt = this.managedTasks.find((t) => t.id === taskId);
    if (!mt || !mt.rackId) return { ok: false, reason: `Task ${taskId} cannot be retried.` };
    return this.assignManualTask({
      rackId: mt.rackId,
      taskType: mt.type,
      priority: mt.priority,
      stops: mt.stops,
      pickStationId: mt.stops.find((s) => s.kind === 'pick')?.stationId ?? null,
      outboundStationId: mt.stops.find((s) => s.kind === 'outbound')?.stationId ?? null,
      inboundStationId: mt.stops.find((s) => s.kind === 'inbound')?.stationId ?? null,
      reason: `Retry of ${taskId}`,
    });
  }

  public reorderManagedTask(taskId: string, direction: 'up' | 'down'): CommandResult {
    const idx = this.managedTasks.findIndex((t) => t.id === taskId);
    if (idx === -1) return { ok: false, reason: 'Task not found.' };
    const swapIdx = direction === 'up' ? idx - 1 : idx + 1;
    if (swapIdx < 0 || swapIdx >= this.managedTasks.length) return { ok: false, reason: 'Already at boundary.' };
    const tmp = this.managedTasks[idx];
    this.managedTasks[idx] = this.managedTasks[swapIdx];
    this.managedTasks[swapIdx] = tmp;
    this.recordManualLog('task', taskId, `Reorder ${direction}`, `pos ${idx + 1}`, `pos ${swapIdx + 1}`, true);
    return { ok: true };
  }

  public previewBulkTasks(rackIds: string[]): BulkTaskProposal[] {
    return rackIds.map((rid) => {
      const chk = this.checkRackFill(rid);
      const sug = this.suggestTaskForRack(rid);
      if (!chk) {
        return {
          rackId: rid,
          kind: 'storage',
          sectionFillPct: 0,
          occupiedSections: 0,
          taskType: null,
          eligible: false,
          reason: 'Rack not found',
          stationId: null,
          outboundStationId: null,
          robotId: null,
        };
      }
      const rk = this.rackById.get(rid)!;
      const busy = Boolean(rk.reservedByTask || rk.activeTaskId);
      return {
        rackId: rid,
        kind: rk.kind,
        sectionFillPct: chk.sectionFillPct,
        occupiedSections: chk.occupiedSections,
        taskType: sug.taskType,
        eligible: !busy && sug.ok && sug.taskType !== null,
        reason: busy ? 'Already has an active task' : sug.reason,
        stationId: sug.pickStationId ?? sug.inboundStationId ?? sug.outboundStationId,
        outboundStationId: sug.outboundStationId,
        robotId: sug.robotId,
      };
    });
  }

  public executeBulkTasks(proposals: BulkTaskProposal[]): { created: number; rejected: number; messages: string[] } {
    let created = 0;
    let rejected = 0;
    const messages: string[] = [];
    for (const p of proposals) {
      if (!p.eligible || !p.taskType) {
        rejected++;
        continue;
      }
      const res = this.assignManualTask({
        rackId: p.rackId,
        taskType: p.taskType,
        robotId: p.robotId,
        pickStationId: p.taskType === 'pick' || p.taskType === 'fill_and_ship' ? p.stationId : null,
        inboundStationId: p.taskType === 'stow' ? p.stationId : null,
        outboundStationId: p.outboundStationId,
        reason: 'Bulk task assignment',
      });
      if (res.ok) created++;
      else {
        rejected++;
        if (res.reason) messages.push(`${p.rackId}: ${res.reason}`);
      }
    }
    return { created, rejected, messages };
  }

  public previewMultiStopRoute(robotId: string, stops: RouteStop[]): { path: number[]; etaSec: number; ok: boolean; reason?: string } {
    const rb = this.robotById.get(robotId);
    if (!rb) return { path: [], etaSec: 0, ok: false, reason: 'Select a valid robot first.' };
    if (stops.length === 0) {
      this.previewRouteCells = null;
      return { path: [], etaSec: 0, ok: true };
    }
    const fullPath: number[] = [];
    let cx = rb.x;
    let cy = rb.y;
    const carrying = Boolean(rb.carryingRackId);
    for (const s of stops) {
      const seg = this.pathfinder.findPath(cx, cy, s.x, s.y, carrying, true);
      if (seg.length === 0 && (cx !== s.x || cy !== s.y)) {
        return { path: [], etaSec: 0, ok: false, reason: `No valid route segment to ${s.label} (${s.x},${s.y}).` };
      }
      for (const c of seg) fullPath.push(c);
      cx = s.x;
      cy = s.y;
    }
    this.previewRouteCells = Int32Array.from(fullPath);
    const etaSec = fullPath.length * (carrying ? 0.72 : 0.48) + stops.length * 6;
    return { path: fullPath, etaSec, ok: true };
  }

  public clearPreviewRoute(): void {
    this.previewRouteCells = null;
  }

  /**
   * Manual one-cell robot drive (arrow keys or on-screen D-pad).
   * Strictly enforces walls, blocked aisles, occupancy collisions, lane/rack rules, and battery.
   */
  public driveRobotStep(robotId: string, dx: number, dy: number): CommandResult {
    const rb = this.robotById.get(robotId);
    if (!rb) return { ok: false, reason: `Robot ${robotId} not found.` };
    if (this.emergencyStopAll || rb.emergencyStopped) {
      const reason = 'Robot is emergency stopped. Resume explicitly before driving.';
      this.recordManualLog('robot', robotId, 'Drive step', `(${rb.x},${rb.y})`, 'blocked', false, reason);
      return { ok: false, reason };
    }
    if (rb.state === 'broken') return { ok: false, reason: `${robotId} is broken.` };
    if (rb.battery <= 0) return { ok: false, reason: `${robotId} battery depleted.` };
    if (Math.abs(dx) + Math.abs(dy) !== 1) return { ok: false, reason: 'Step must be exactly 1 cell N/E/S/W.' };

    const nx = rb.x + dx;
    const ny = rb.y + dy;
    const w = this.map.width;
    const h = this.map.height;
    if (nx <= 0 || ny <= 0 || nx >= w - 1 || ny >= h - 1) {
      const reason = `Boundary reached at (${nx}, ${ny}).`;
      this.recordManualLog('robot', robotId, 'Drive step', `(${rb.x},${rb.y})`, 'rejected', false, reason);
      return { ok: false, reason };
    }
    const nextIdx = cellIdx(nx, ny, w);
    if (this.map.cellType[nextIdx] === CELL_WALL || this.map.cellType[nextIdx] === CELL_DOCK) {
      const reason = `Cannot drive into wall or dock door at (${nx}, ${ny}).`;
      this.recordManualLog('robot', robotId, 'Drive step', `(${rb.x},${rb.y})`, 'rejected', false, reason);
      return { ok: false, reason };
    }
    if (this.restrictedMask[nextIdx] === 1) {
      const reason = `Safety restricted zone blocks cell (${nx}, ${ny}). Manual entry rejected.`;
      this.logSafetyBypass('restricted_zone', robotId, `Rejected manual drive step into restricted cell (${nx}, ${ny}).`);
      this.recordManualLog('robot', robotId, 'Drive step', `(${rb.x},${rb.y})`, 'safety_rejected', false, reason);
      return { ok: false, reason };
    }
    if (this.map.blocked[nextIdx] === 1) {
      const reason = `Aisle cell (${nx}, ${ny}) is blocked.`;
      this.recordManualLog('robot', robotId, 'Drive step', `(${rb.x},${rb.y})`, 'rejected', false, reason);
      return { ok: false, reason };
    }
    if (this.occupancy[nextIdx] !== -1) {
      const other = this.robots[this.occupancy[nextIdx]];
      const reason = `Collision prevented: cell (${nx}, ${ny}) is occupied by ${other?.id ?? 'another robot'}.`;
      this.recordManualLog('robot', robotId, 'Drive step', `(${rb.x},${rb.y})`, 'rejected', false, reason);
      return { ok: false, reason };
    }
    if (rb.carryingRackId && this.map.cellType[nextIdx] === CELL_STORAGE) {
      const rk = this.rackById.get(rb.carryingRackId);
      const isHome = rk && rk.homeX === nx && rk.homeY === ny;
      if (!isHome) {
        const reason = `Carrying robot cannot drive over stored rack slot (${nx}, ${ny}). Use travel lanes.`;
        this.recordManualLog('robot', robotId, 'Drive step', `(${rb.x},${rb.y})`, 'rejected', false, reason);
        return { ok: false, reason };
      }
    }

    const before = `(${rb.x},${rb.y})`;
    const curIdx = cellIdx(rb.x, rb.y, w);
    this.occupancy[curIdx] = -1;
    this.occupancy[nextIdx] = rb.index;
    rb.prevX = rb.x;
    rb.prevY = rb.y;
    rb.x = nx;
    rb.y = ny;
    rb.manualOverride = true;
    rb.route = [];
    rb.routeIdx = 0;
    rb.totalCellsMoved++;
    rb.battery = Math.max(0, rb.battery - (rb.carryingRackId ? this.config.batteryDrainCarryPerCell : this.config.batteryDrainEmptyPerCell));
    if (rb.carryingRackId) {
      const rk = this.rackById.get(rb.carryingRackId);
      if (rk) {
        rk.x = nx;
        rk.y = ny;
      }
    }
    this.recordManualLog('robot', robotId, 'Drive step', before, `(${nx},${ny})`, true);
    return { ok: true };
  }

  public liftRack(robotId: string): CommandResult {
    const rb = this.robotById.get(robotId);
    if (!rb) return { ok: false, reason: 'Robot not found.' };
    if (rb.carryingRackId) return { ok: false, reason: `${robotId} is already carrying ${rb.carryingRackId}.` };
    const rk = this.racks.find((r) => r.x === rb.x && r.y === rb.y && !r.carriedByRobotId);
    if (!rk) return { ok: false, reason: `No rack available at (${rb.x}, ${rb.y}) to lift.` };
    rb.carryingRackId = rk.id;
    rk.carriedByRobotId = rb.id;
    rk.status = 'moving';
    rb.state = 'carrying';
    this.recordManualLog('robot', robotId, 'Lift rack', 'empty', `carrying ${rk.id}`, true);
    return { ok: true };
  }

  public setDownRack(robotId: string): CommandResult {
    const rb = this.robotById.get(robotId);
    if (!rb) return { ok: false, reason: 'Robot not found.' };
    if (!rb.carryingRackId) return { ok: false, reason: `${robotId} is not carrying a rack.` };
    const cellT = this.map.cellType[cellIdx(rb.x, rb.y, this.map.width)];
    if (cellT !== CELL_STORAGE) {
      const reason = `Cannot set down rack in a travel lane (${rb.x},${rb.y}). Move to a storage slot first.`;
      this.recordManualLog('robot', robotId, 'Set down rack', rb.carryingRackId, 'rejected', false, reason);
      return { ok: false, reason };
    }
    const rk = this.rackById.get(rb.carryingRackId);
    rb.carryingRackId = null;
    rb.state = 'idle';
    if (rk) {
      rk.carriedByRobotId = null;
      rk.reservedByTask = false;
      rk.homeX = rb.x;
      rk.homeY = rb.y;
      rk.status = rk.onHold ? 'on_hold' : 'stored';
    }
    this.recordManualLog('robot', robotId, 'Set down rack', rk?.id ?? 'rack', `stored at (${rb.x},${rb.y})`, true);
    return { ok: true };
  }

  public pauseRobot(robotId: string, paused: boolean): CommandResult {
    const rb = this.robotById.get(robotId);
    if (!rb) return { ok: false, reason: 'Robot not found.' };
    const before = rb.paused ? 'paused' : rb.state;
    rb.paused = paused;
    this.recordManualLog('robot', robotId, paused ? 'Pause robot' : 'Resume robot', before, paused ? 'paused' : rb.state, true);
    return { ok: true };
  }

  public emergencyStopRobot(robotId: string): CommandResult {
    const rb = this.robotById.get(robotId);
    if (!rb) return { ok: false, reason: 'Robot not found.' };
    const before = rb.state;
    rb.emergencyStopped = true;
    rb.paused = true;
    this.recordManualLog('robot', robotId, 'EMERGENCY STOP', before, 'E-STOPPED', true);
    return { ok: true };
  }

  public resumeEmergencyStopRobot(robotId: string): CommandResult {
    const rb = this.robotById.get(robotId);
    if (!rb) return { ok: false, reason: 'Robot not found.' };
    rb.emergencyStopped = false;
    rb.paused = false;
    this.recordManualLog('robot', robotId, 'Resume from E-Stop', 'E-STOPPED', rb.state, true);
    return { ok: true };
  }

  public setEmergencyStopAll(stopped: boolean): void {
    const prev = this.emergencyStopAll ? 'E-STOPPED ALL' : 'active';
    this.emergencyStopAll = stopped;
    if (!stopped) {
      for (const r of this.robots) {
        r.emergencyStopped = false;
        r.paused = false;
      }
    }
    this.recordManualLog('system', 'ALL_ROBOTS', stopped ? 'EMERGENCY STOP ALL' : 'Resume All', prev, stopped ? 'E-STOPPED ALL' : 'active', true);
  }

  /**
   * Mid-route reroute: strictly starts from robot's current cell (never teleports!).
   */
  public rerouteRobotToCell(robotId: string, gx: number, gy: number): CommandResult {
    const rb = this.robotById.get(robotId);
    if (!rb) return { ok: false, reason: 'Robot not found.' };
    const w = this.map.width;
    const h = this.map.height;
    if (gx <= 0 || gy <= 0 || gx >= w - 1 || gy >= h - 1) return { ok: false, reason: 'Target outside grid.' };
    const tIdx = cellIdx(gx, gy, w);
    if (this.restrictedMask[tIdx] === 1) {
      const reason = `Safety restricted zone covers (${gx},${gy}). Reroute rejected.`;
      this.logSafetyBypass('restricted_zone', robotId, reason);
      return { ok: false, reason };
    }
    if (this.map.cellType[tIdx] === CELL_WALL || this.map.cellType[tIdx] === CELL_DOCK || this.map.blocked[tIdx] === 1) {
      return { ok: false, reason: `Target (${gx},${gy}) is blocked or invalid.` };
    }
    const carrying = Boolean(rb.carryingRackId);
    const route = this.pathfinder.findPath(rb.x, rb.y, gx, gy, carrying, true);
    if (route.length === 0 && (rb.x !== gx || rb.y !== gy)) {
      return { ok: false, reason: `No valid path from (${rb.x},${rb.y}) to (${gx},${gy}).` };
    }
    const before = rb.task ? `(${rb.task.targetX},${rb.task.targetY})` : `idle@(${rb.x},${rb.y})`;
    if (!rb.task) {
      rb.task = {
        kind: 'multi_stop',
        rackId: rb.carryingRackId,
        stationId: null,
        targetX: gx,
        targetY: gy,
        orderId: null,
        skuId: null,
        qty: 0,
        toteId: null,
        createdAtSec: this.simTimeSec,
        priority: 'Standard',
      };
    } else {
      rb.task.targetX = gx;
      rb.task.targetY = gy;
    }
    rb.route = route;
    rb.routeIdx = 0;
    rb.reroutes++;
    this.rerouteCount++;
    rb.state = carrying ? 'carrying' : 'empty_travel';
    this.recordManualLog('robot', robotId, 'Mid-route reroute', before, `from (${rb.x},${rb.y}) → (${gx},${gy})`, true);
    return { ok: true };
  }

  public sendRobotToCharger(robotId: string): CommandResult {
    const rb = this.robotById.get(robotId);
    if (!rb) return { ok: false, reason: 'Robot not found.' };
    if (rb.carryingRackId) return { ok: false, reason: `Robot is carrying ${rb.carryingRackId}. Return rack to storage before charging.` };
    this.assignChargeTask(rb);
    this.recordManualLog('robot', robotId, 'Send to charger', 'manual', rb.task ? `(${rb.task.targetX},${rb.task.targetY})` : 'no free charger', Boolean(rb.task));
    return rb.task ? { ok: true } : { ok: false, reason: 'No charging pad is currently free.' };
  }

  public sendRackToStorage(rackId: string): CommandResult {
    const rk = this.rackById.get(rackId);
    if (!rk) return { ok: false, reason: 'Rack not found.' };
    if (rk.carriedByRobotId) {
      const rb = this.robotById.get(rk.carriedByRobotId);
      if (rb) {
        this.assignReturnTask(rb, rk, 'pick_return');
        rk.status = 'returning';
        this.recordManualLog('rack', rackId, 'Return to storage', rk.status, `home (${rk.homeX},${rk.homeY})`, true);
        return { ok: true };
      }
    }
    return this.assignManualTask({ rackId, taskType: 'return_storage', reason: 'Manual return to storage' });
  }

  /**
   * Moves SKU units or a tote between two sections of the same rack.
   * Strictly permitted ONLY when the rack is at a station!
   */
  public moveSectionItem(rackId: string, fromIdx: number, toIdx: number, qty: number): CommandResult {
    const rk = this.rackById.get(rackId);
    if (!rk) return { ok: false, reason: 'Rack not found.' };
    if (rk.status !== 'at_inbound' && rk.status !== 'at_pick' && rk.status !== 'at_outbound') {
      const reason = `Section transfers are only allowed while ${rackId} is at a station (current status: ${rk.status}).`;
      this.recordManualLog('rack', rackId, 'Move section item', `${fromIdx}→${toIdx}`, 'rejected', false, reason);
      return { ok: false, reason };
    }
    const from = rk.sections[fromIdx];
    const to = rk.sections[toIdx];
    if (!from || !to || fromIdx === toIdx) return { ok: false, reason: 'Select two distinct valid sections (0–15).' };
    if (from.kind === 'empty') return { ok: false, reason: 'Source section is empty.' };

    if (from.kind === 'tote') {
      if (to.kind !== 'empty') return { ok: false, reason: 'Target section is occupied; tote requires an empty section.' };
      to.kind = 'tote';
      to.toteId = from.toteId;
      to.qty = from.qty;
      to.status = 'full';
      const tote = from.toteId ? this.totes.get(from.toteId) : undefined;
      if (tote) tote.toteSectionIdx = to.index;
      from.kind = 'empty';
      from.toteId = null;
      from.qty = 0;
      from.status = 'empty';
      this.recordManualLog('rack', rackId, 'Move tote between sections', `[${from.row + 1},${from.col + 1}]`, `[${to.row + 1},${to.col + 1}]`, true);
      return { ok: true };
    }

    const moveQty = Math.min(from.qty, Math.max(1, Math.floor(qty)));
    if (to.kind === 'sku' && to.skuId !== from.skuId) {
      return { ok: false, reason: 'Cannot mix different SKUs in the same section.' };
    }
    if (to.qty + moveQty > to.capacity) {
      return { ok: false, reason: `Exceeds target section capacity (${to.qty + moveQty}/${to.capacity}).` };
    }
    to.kind = 'sku';
    to.skuId = from.skuId;
    to.qty += moveQty;
    to.status = to.qty >= to.capacity ? 'full' : 'partial';
    from.qty -= moveQty;
    if (from.qty === 0) {
      from.kind = 'empty';
      from.skuId = null;
      from.status = 'empty';
    } else {
      from.status = 'partial';
    }
    this.recordManualLog('rack', rackId, 'Move SKU between sections', `[${from.row + 1},${from.col + 1}] (${moveQty}u)`, `[${to.row + 1},${to.col + 1}]`, true);
    return { ok: true };
  }

  public getManualControlSnapshot() {
    return {
      controlMode: this.controlMode,
      readyToDispatchPct: this.readyToDispatchPct,
      autoUnderfillAssign: this.autoUnderfillAssign,
      emergencyStopAll: this.emergencyStopAll,
      managedTasks: this.managedTasks.slice(0, 80),
      manualActionLog: this.manualActionLog.slice(0, 80),
    };
  }

  // ==================== STATION MONITOR & ACTIONS ====================

  public setHighlightedStation(stationId: string | null): void {
    if (!stationId) {
      this.highlightedStationIndex = null;
      return;
    }
    const idx = this.allStations.findIndex((s) => s.id === stationId);
    this.highlightedStationIndex = idx >= 0 ? idx : null;
  }

  private getOutboundProjection(dock: StationEntity): {
    totesExpected: number;
    totesArrived: number;
    totesLoaded: number;
    totesMissing: number;
    departureCountdownSec: number;
    projectedStatus: 'on_time' | 'at_risk' | 'late';
    truckLabel: string;
  } {
    const depSec = (dock.nextTruckDepartureSec ?? this.config.truckDispatchIntervalSec) + (dock.truckDelaySec ?? 0);
    const countdown = Math.max(0, depSec - this.simTimeSec);
    const stagedIds = dock.stagedToteIds ?? [];
    const totesLoaded = stagedIds.length;
    const carrierTotes: ToteEntity[] = [];
    for (const t of this.totes.values()) {
      if (t.status !== 'shipped' && (t.outboundDockId === dock.id || t.carrier === dock.carrier)) {
        carrierTotes.push(t);
      }
    }
    const totesArrived = stagedIds.length + carrierTotes.filter((t) => t.status === 'on_tote_rack').length;
    const totesExpected = Math.max(totesArrived, carrierTotes.length);
    const totesMissing = Math.max(0, totesExpected - totesLoaded);
    const delayed = (dock.truckDelaySec ?? 0) > 0;
    let projectedStatus: 'on_time' | 'at_risk' | 'late' = 'on_time';
    if (dock.closed || delayed || (totesMissing > 0 && countdown < 45)) {
      projectedStatus = 'late';
    } else if (totesMissing > 0 && countdown < 120) {
      projectedStatus = 'at_risk';
    }
    const truckNum = (dock.dispatchedTrucks ?? 0) + 1;
    return {
      totesExpected,
      totesArrived,
      totesLoaded,
      totesMissing,
      departureCountdownSec: countdown,
      projectedStatus,
      truckLabel: `${dock.carrier ?? 'Carrier'} #${truckNum}`,
    };
  }

  public computeStationHealth(st: StationEntity): {
    health: StationHealthState;
    label: string;
    reason: string;
  } {
    if (st.closed) {
      return { health: 'problem', label: 'Closed', reason: 'Station closed by operator' };
    }
    if (st.paused) {
      return { health: 'problem', label: 'Paused', reason: 'Station paused by operator' };
    }
    if (st.currentRackId) {
      const rk = this.rackById.get(st.currentRackId);
      const rb = rk?.carriedByRobotId ? this.robotById.get(rk.carriedByRobotId) : null;
      if (rb && (rb.state === 'blocked' || rb.state === 'broken' || rb.emergencyStopped)) {
        return {
          health: 'problem',
          label: 'Blocked',
          reason: `Robot ${rb.id} at station is ${rb.emergencyStopped ? 'E-stopped' : rb.state}`,
        };
      }
    }
    if (st.queueRackIds.length >= this.config.maxQueueLength) {
      return {
        health: 'problem',
        label: 'Queue Full',
        reason: `Queue at limit (${st.queueRackIds.length}/${this.config.maxQueueLength})`,
      };
    }
    if (st.kind === 'outbound') {
      const proj = this.getOutboundProjection(st);
      if (proj.projectedStatus === 'late') {
        return { health: 'problem', label: 'Cut-off Risk', reason: `Truck ${proj.truckLabel} projected late (${proj.totesMissing} missing)` };
      }
      if (proj.projectedStatus === 'at_risk') {
        return { health: 'busy', label: 'At Risk', reason: `${proj.totesMissing} tote(s) pending before departure` };
      }
    }
    if (st.kind === 'pick') {
      for (const tid of st.activeToteIds) {
        const tote = this.totes.get(tid);
        const ord = tote ? this.orderById.get(tote.orderId) : null;
        if (ord && (ord.late || (ord.cutoffSec - this.simTimeSec < 900 && ord.status !== 'shipped'))) {
          return { health: 'problem', label: 'Cut-off Risk', reason: `Order ${ord.id} cut-off at risk` };
        }
      }
    }
    const nearLimit = Math.max(1, this.config.maxQueueLength - 1);
    if (st.queueRackIds.length >= nearLimit || (st.currentRackId && st.queueRackIds.length > 0)) {
      return {
        health: 'busy',
        label: 'Busy',
        reason: `Active with ${st.queueRackIds.length}/${this.config.maxQueueLength} queued`,
      };
    }
    if (st.currentRackId || st.workerState !== 'idle' || st.activeToteIds.length > 0) {
      return { health: 'running', label: 'Running', reason: st.workerTaskSummary };
    }
    return { health: 'idle', label: 'Idle', reason: 'Awaiting work' };
  }

  private buildStationProgressPct(st: StationEntity): number {
    if (st.closed || !st.currentRackId) return 0;
    const total = Math.max(0.1, st.workerTimerTotal ?? 1);
    const rem = Math.max(0, st.workerTimer);
    return Math.max(0, Math.min(100, Math.round(((total - rem) / total) * 100)));
  }

  private getIncomingRacksForStation(st: StationEntity): StationIncomingRack[] {
    const out: StationIncomingRack[] = [];
    for (const rb of this.robots) {
      if (rb.task?.stationId !== st.id) continue;
      const rkId = rb.carryingRackId ?? rb.task.rackId;
      if (!rkId) continue;
      if (st.currentRackId === rkId) continue;
      const dist = Math.abs(st.x - rb.x) + Math.abs(st.y - rb.y);
      const etaSec = dist * (rb.carryingRackId ? 0.72 : 0.48);
      out.push({
        rackId: rkId,
        robotId: rb.id,
        taskKind: rb.task.kind,
        priority: rb.task.priority,
        distanceCells: dist,
        etaSec,
        queued: st.queueRackIds.includes(rkId),
      });
    }
    out.sort((a, b) => a.etaSec - b.etaSec);
    return out;
  }

  public getStationMonitorRows(): StationMonitorRow[] {
    const hrs = Math.max(1 / 3600, this.simTimeSec / 3600);
    const rows: StationMonitorRow[] = this.allStations.map((st) => {
      const h = this.computeStationHealth(st);
      const incomingCount = this.robots.reduce(
        (acc, rb) => acc + (rb.task?.stationId === st.id && (rb.carryingRackId ?? rb.task.rackId) !== st.currentRackId ? 1 : 0),
        0,
      );
      const utilPct = this.simTimeSec > 0 ? Math.min(100, (st.busySec / this.simTimeSec) * 100) : 0;
      const row: StationMonitorRow = {
        id: st.id,
        index: st.index,
        kind: st.kind,
        x: st.x,
        y: st.y,
        health: h.health,
        healthLabel: h.label,
        healthReason: h.reason,
        closed: st.closed,
        paused: Boolean(st.paused),
        priority: st.priority ?? 'Standard',
        workerState: st.paused ? 'paused' : st.workerState,
        currentRackId: st.currentRackId,
        queueLen: st.queueRackIds.length,
        queueLimit: this.config.maxQueueLength,
        incomingCount,
        progressPct: this.buildStationProgressPct(st),
        unitsPerHour: st.completedUnits / hrs,
        utilizationPct: utilPct,
        completedUnits: st.completedUnits,
        completedRacks: st.completedRacks,
        completedTotes: st.completedTotes,
        carrier: st.carrier,
      };
      if (st.kind === 'outbound') {
        const proj = this.getOutboundProjection(st);
        row.projectedStatus = proj.projectedStatus;
        row.departureCountdownSec = proj.departureCountdownSec;
      }
      return row;
    });

    rows.sort((a, b) => {
      const rankDiff = STATION_HEALTH_META[a.health].rank - STATION_HEALTH_META[b.health].rank;
      if (rankDiff !== 0) return rankDiff;
      if (b.queueLen !== a.queueLen) return b.queueLen - a.queueLen;
      return a.id.localeCompare(b.id);
    });
    return rows;
  }

  public getStationMonitorDetail(stationId: string): StationMonitorDetail | null {
    const st = this.stationById.get(stationId);
    if (!st) return null;
    const hrs = Math.max(1 / 3600, this.simTimeSec / 3600);
    const h = this.computeStationHealth(st);
    const incomingRacks = this.getIncomingRacksForStation(st);
    const avgWaitSec = st.queueSamples > 0 ? st.queueWaitSumSec / st.queueSamples : 0;
    const avgHandlingSec =
      (st.handlingSamples ?? 0) > 0 ? (st.handlingTimeSumSec ?? 0) / (st.handlingSamples ?? 1) : 0;
    const utilPct = this.simTimeSec > 0 ? Math.min(100, (st.busySec / this.simTimeSec) * 100) : 0;
    const recentEvents = this.events.filter((e) => e.stationId === st.id).slice(-20).reverse();

    const detail: StationMonitorDetail = {
      id: st.id,
      index: st.index,
      kind: st.kind,
      x: st.x,
      y: st.y,
      health: h.health,
      healthLabel: h.label,
      healthReason: h.reason,
      closed: st.closed,
      paused: Boolean(st.paused),
      priority: st.priority ?? 'Standard',
      workerState: st.paused ? 'paused' : st.workerState,
      workerTaskSummary: st.workerTaskSummary,
      currentRackId: st.currentRackId,
      queueLen: st.queueRackIds.length,
      queueLimit: this.config.maxQueueLength,
      queueRackIds: [...st.queueRackIds],
      incomingCount: incomingRacks.length,
      incomingRacks,
      progressPct: this.buildStationProgressPct(st),
      unitsPerHour: st.completedUnits / hrs,
      avgHandlingSec,
      avgWaitSec,
      utilizationPct: utilPct,
      completedUnits: st.completedUnits,
      completedRacks: st.completedRacks,
      completedTotes: st.completedTotes,
      carrier: st.carrier,
      recentEvents,
    };

    if (st.kind === 'inbound') {
      const activeShip =
        this.shipments.find((s) => s.status === 'stowing' || s.status === 'pending') ??
        this.shipments[this.shipments.length - 1] ??
        null;
      const totalRec = this.shipments.reduce((a, s) => a + s.totalReceived, 0);
      const totalRem = this.shipments.reduce((a, s) => a + s.totalRemaining, 0);
      detail.inboundInfo = {
        shipmentId: activeShip?.id ?? null,
        unitsExpected: activeShip?.totalReceived ?? totalRec,
        unitsReceived: totalRec,
        unitsStowed: st.completedUnits,
        unitsRemaining: totalRem,
      };
    } else if (st.kind === 'pick') {
      const activeTotes = st.activeToteIds
        .map((tid) => this.totes.get(tid))
        .filter((t): t is ToteEntity => Boolean(t));
      const orderIds = new Set(activeTotes.map((t) => t.orderId));
      const activeOrders = Array.from(orderIds)
        .map((oid) => this.orderById.get(oid))
        .filter((o): o is OrderEntity => Boolean(o))
        .map((o) => ({
          orderId: o.id,
          priority: o.priority,
          totalUnits: o.totalUnits,
          pickedUnits: o.pickedUnits,
          remainingUnits: Math.max(0, o.totalUnits - o.pickedUnits),
          status: o.status,
          cutoffSec: o.cutoffSec,
        }));
      const itemsPicked = activeOrders.reduce((a, o) => a + o.pickedUnits, 0);
      const itemsRemaining = activeOrders.reduce((a, o) => a + o.remainingUnits, 0);
      detail.pickInfo = {
        activeOrders,
        itemsPicked,
        itemsRemaining,
        totes: activeTotes.map((t) => ({
          id: t.id,
          orderId: t.orderId,
          priority: t.priority,
          totalUnits: t.totalUnits,
          expectedUnits: t.expectedUnits,
          fillPct: Math.min(100, Math.round((t.totalUnits / Math.max(1, t.expectedUnits)) * 100)),
          status: t.status,
        })),
      };
    } else if (st.kind === 'outbound') {
      const proj = this.getOutboundProjection(st);
      detail.outboundInfo = {
        carrier: st.carrier ?? 'Carrier',
        truckLabel: proj.truckLabel,
        totesExpected: proj.totesExpected,
        totesArrived: proj.totesArrived,
        totesLoaded: proj.totesLoaded,
        totesMissing: proj.totesMissing,
        departureCountdownSec: proj.departureCountdownSec,
        projectedStatus: proj.projectedStatus,
        dispatchedTrucks: st.dispatchedTrucks ?? 0,
      };
      detail.projectedStatus = proj.projectedStatus;
      detail.departureCountdownSec = proj.departureCountdownSec;
    }
    return detail;
  }

  public openStation(stationId: string): CommandResult {
    const st = this.stationById.get(stationId);
    if (!st) return { ok: false, reason: `Station ${stationId} not found.` };
    if (st.lockedOut) {
      const reason = `Station ${st.id} is under Safety Lockout (${st.lockoutReason ?? 'locked'}). Use Safety Unlock with confirmation.`;
      this.logSafetyBypass('station_lockout', st.id, `Rejected open attempt on locked station ${st.id}.`);
      this.recordManualLog('station', st.id, 'Open station', 'locked_out', 'rejected', false, reason);
      return { ok: false, reason };
    }
    const before = st.closed ? 'closed' : st.paused ? 'paused' : 'open';
    st.closed = false;
    st.paused = false;
    st.workerState = st.currentRackId
      ? st.kind === 'inbound'
        ? 'stowing'
        : st.kind === 'pick'
          ? 'picking'
          : 'unloading_tote'
      : 'idle';
    st.workerTaskSummary = st.currentRackId ? `Working on ${st.currentRackId}` : 'Waiting for work';
    this.recordManualLog('station', st.id, 'Open station', before, 'open', true);
    this.logEvent('recovery', 'recovery', `Opened station ${st.id}.`, { stationId: st.id });
    return { ok: true };
  }

  public pauseStation(stationId: string, paused: boolean): CommandResult {
    const st = this.stationById.get(stationId);
    if (!st) return { ok: false, reason: `Station ${stationId} not found.` };
    if (st.lockedOut) {
      const reason = `Station ${st.id} is under Safety Lockout. Unlock with confirmation first.`;
      this.logSafetyBypass('station_lockout', st.id, `Rejected pause/resume on locked station ${st.id}.`);
      return { ok: false, reason };
    }
    if (st.closed) return { ok: false, reason: `Station ${st.id} is closed. Open it first.` };
    const before = st.paused ? 'paused' : 'running';
    st.paused = paused;
    if (paused) st.workerTaskSummary = 'Paused by operator';
    this.recordManualLog('station', st.id, paused ? 'Pause station' : 'Resume station', before, paused ? 'paused' : 'running', true);
    this.logEvent('info', 'robot', `${paused ? 'Paused' : 'Resumed'} station ${st.id}.`, { stationId: st.id });
    return { ok: true };
  }

  /**
   * Closes a station and safely reroutes all queued and incoming racks
   * to compatible open stations (or safely back to storage if none available).
   * Preserves all inventory and totes without teleporting robots.
   */
  public closeStation(stationId: string): CommandResult {
    const st = this.stationById.get(stationId);
    if (!st) return { ok: false, reason: `Station ${stationId} not found.` };
    const pool =
      st.kind === 'inbound'
        ? this.inboundStations
        : st.kind === 'pick'
          ? this.pickStations
          : this.outboundDocks;
    const openAlternatives = pool.filter((s) => s.id !== st.id && !s.closed && !s.paused);
    const before = st.closed ? 'closed' : 'open';
    st.closed = true;
    st.paused = false;
    st.workerState = 'closed';
    st.workerTaskSummary = 'Closed by operator';

    const reroutedRackIds = new Set<string>();
    const toReroute = [...st.queueRackIds];
    st.queueRackIds = [];

    // Reroute any robot heading to or queued at this station (except the one actively being unloaded if it's already parked — return it safely on completion or reroute)
    for (const rb of this.robots) {
      if (rb.task?.stationId !== st.id) continue;
      const rkId = rb.carryingRackId ?? rb.task.rackId;
      if (!rkId) {
        rb.task = null;
        rb.route = [];
        rb.routeIdx = 0;
        rb.state = 'idle';
        continue;
      }
      if (st.currentRackId === rkId) continue; // let current rack stay safe or finish separately
      const rk = this.rackById.get(rkId);
      if (!rk) continue;
      reroutedRackIds.add(rkId);

      // Pick best compatible open station
      const candidates = openAlternatives
        .filter((alt) => st.kind !== 'outbound' || !alt.carrier || alt.carrier === st.carrier)
        .sort((a, b) => a.queueRackIds.length - b.queueRackIds.length);
      const fallback = candidates[0] ?? openAlternatives.sort((a, b) => a.queueRackIds.length - b.queueRackIds.length)[0] ?? null;

      if (fallback) {
        if (!fallback.queueRackIds.includes(rk.id)) fallback.queueRackIds.push(rk.id);
        const slotPos = this.getStationSlotTarget(fallback, rk.id);
        rb.task.stationId = fallback.id;
        rb.task.targetX = slotPos.x;
        rb.task.targetY = slotPos.y;
        rb.route = [];
        rb.routeIdx = 0;
        rb.reroutes++;
        this.rerouteCount++;
        rb.state = rb.carryingRackId ? 'carrying' : 'empty_travel';
        rb.stuckSec = 0;
      } else if (rb.carryingRackId === rk.id) {
        this.assignReturnTask(rb, rk, 'pick_return');
        rk.status = 'returning';
      } else {
        rk.reservedByTask = false;
        rk.status = rk.onHold ? 'on_hold' : 'stored';
        rb.task = null;
        rb.route = [];
        rb.routeIdx = 0;
        rb.state = 'idle';
      }
    }

    // Any queued rack IDs that didn't have an active moving robot above
    for (const rid of toReroute) {
      if (reroutedRackIds.has(rid)) continue;
      const rk = this.rackById.get(rid);
      if (!rk) continue;
      if (rk.carriedByRobotId) {
        const rb = this.robotById.get(rk.carriedByRobotId);
        if (rb && st.currentRackId !== rid) {
          this.assignReturnTask(rb, rk, 'pick_return');
          rk.status = 'returning';
          reroutedRackIds.add(rid);
        }
      } else {
        rk.reservedByTask = false;
        rk.status = rk.onHold ? 'on_hold' : 'stored';
        reroutedRackIds.add(rid);
      }
    }

    const reroutedCount = reroutedRackIds.size;
    this.recordManualLog(
      'station',
      st.id,
      'Close station',
      before,
      `closed (${reroutedCount} rack(s) rerouted)`,
      true,
    );
    this.logEvent(
      'warn',
      'fault',
      `Closed station ${st.id}; safely rerouted ${reroutedCount} queued/incoming rack(s).`,
      { stationId: st.id },
    );
    return { ok: true, reroutedRacks: reroutedCount };
  }

  public setStationPriority(stationId: string, priority: PriorityLevel): CommandResult {
    const st = this.stationById.get(stationId);
    if (!st) return { ok: false, reason: `Station ${stationId} not found.` };
    const before = st.priority ?? 'Standard';
    st.priority = priority;
    this.recordManualLog('station', st.id, 'Set station priority', before, priority, true);
    return { ok: true };
  }

  public sendRackToStation(rackId: string, stationId: string): CommandResult {
    const st = this.stationById.get(stationId);
    if (!st) return { ok: false, reason: `Station ${stationId} not found.` };
    if (st.closed) return { ok: false, reason: `Station ${st.id} is closed. Open it first.` };
    const rk = this.rackById.get(rackId);
    if (!rk) return { ok: false, reason: `Rack ${rackId} not found.` };

    const taskType: ManualTaskType =
      st.kind === 'inbound' ? 'stow' : st.kind === 'pick' ? 'pick' : 'outbound';
    return this.assignManualTask({
      rackId: rk.id,
      taskType,
      inboundStationId: st.kind === 'inbound' ? st.id : null,
      pickStationId: st.kind === 'pick' ? st.id : null,
      outboundStationId: st.kind === 'outbound' ? st.id : null,
      priority: st.priority ?? rk.priorityHint ?? 'Expedited',
      reason: `Sent manually to ${st.id}`,
    });
  }

  // ==================== SAFETY MANAGEMENT ====================

  private logSafetyIncident(
    kind: SafetyIncident['kind'],
    targetId: string,
    cause: string,
    action: string,
    resolution: string,
    active: boolean,
  ): SafetyIncident {
    const inc: SafetyIncident = {
      id: this.nextIncidentId++,
      simTimeSec: this.simTimeSec,
      kind,
      targetId,
      cause,
      action,
      resolution,
      active,
      resolvedAtSec: active ? null : this.simTimeSec,
    };
    this.safetyIncidents.unshift(inc);
    if (this.safetyIncidents.length > 200) this.safetyIncidents.pop();
    return inc;
  }

  private logSafetyBypass(kind: 'restricted_zone' | 'station_lockout' | 'robot_stop', targetId: string, message: string): void {
    this.logSafetyIncident('bypass_rejected', targetId, `Blocked attempt against ${kind}`, 'Command rejected', 'Safety lock preserved', false);
    this.logEvent('warn', 'fault', `SAFETY BLOCKED: ${message}`);
  }

  private rebuildBlockedFromMasks(): void {
    this.restrictedMask.fill(0);
    for (const z of this.restrictedZones) {
      if (!z.active) continue;
      for (let y = z.y1; y <= z.y2; y++) {
        for (let x = z.x1; x <= z.x2; x++) {
          if (x > 0 && y > 0 && x < this.map.width - 1 && y < this.map.height - 1) {
            this.restrictedMask[cellIdx(x, y, this.map.width)] = 1;
          }
        }
      }
    }
    for (let i = 0; i < this.map.size; i++) {
      this.map.blocked[i] = this.restrictedMask[i] === 1 || this.aisleBlockedMask[i] === 1 ? 1 : 0;
    }
  }

  public addRestrictedZone(name: string, x1: number, y1: number, x2: number, y2: number, reason: string): CommandResult {
    const nx1 = Math.max(1, Math.min(this.map.width - 2, Math.min(x1, x2)));
    const nx2 = Math.max(1, Math.min(this.map.width - 2, Math.max(x1, x2)));
    const ny1 = Math.max(1, Math.min(this.map.height - 2, Math.min(y1, y2)));
    const ny2 = Math.max(1, Math.min(this.map.height - 2, Math.max(y1, y2)));
    const id = `ZONE-${String(this.nextZoneSeq++).padStart(2, '0')}`;
    const cleanName = name.trim() || id;
    const cleanReason = reason.trim() || 'Operator safety exclusion zone';
    this.restrictedZones.push({
      id,
      name: cleanName,
      x1: nx1,
      y1: ny1,
      x2: nx2,
      y2: ny2,
      reason: cleanReason,
      active: true,
      createdAtSec: this.simTimeSec,
      clearedAtSec: null,
    });
    this.rebuildBlockedFromMasks();

    // Reroute any robot whose route passes through the new restricted zone
    let rerouted = 0;
    for (const r of this.robots) {
      let intersects = false;
      for (let i = r.routeIdx; i < r.route.length; i++) {
        if (this.restrictedMask[r.route[i]] === 1) {
          intersects = true;
          break;
        }
      }
      if (intersects) {
        r.route = [];
        r.routeIdx = 0;
        r.reroutes++;
        this.rerouteCount++;
        rerouted++;
      }
    }

    this.logSafetyIncident(
      'restricted_zone',
      id,
      cleanReason,
      `Locked cells (${nx1},${ny1})–(${nx2},${ny2}); rerouted ${rerouted} robot(s)`,
      'Active — awaiting confirmed clear',
      true,
    );
    this.logEvent('warn', 'fault', `Created restricted zone ${id} (${cleanName}) at (${nx1},${ny1})–(${nx2},${ny2}). Rerouted ${rerouted} robot(s).`);
    return { ok: true, reroutedRacks: rerouted };
  }

  public removeRestrictedZone(zoneId: string, confirmed: boolean): CommandResult {
    const z = this.restrictedZones.find((item) => item.id === zoneId);
    if (!z) return { ok: false, reason: `Zone ${zoneId} not found.` };
    if (!confirmed) {
      return { ok: false, reason: 'Explicit confirmation is required to clear a restricted safety zone.' };
    }
    z.active = false;
    z.clearedAtSec = this.simTimeSec;
    this.rebuildBlockedFromMasks();
    for (const inc of this.safetyIncidents) {
      if (inc.active && inc.kind === 'restricted_zone' && inc.targetId === zoneId) {
        inc.active = false;
        inc.resolvedAtSec = this.simTimeSec;
        inc.resolution = 'Cleared with explicit operator confirmation';
      }
    }
    this.logSafetyIncident('restart_confirmed', zoneId, 'Operator confirmed zone release', 'Cleared restricted zone', 'Resolved', false);
    this.logEvent('recovery', 'recovery', `Confirmed and cleared restricted zone ${zoneId}.`);
    return { ok: true };
  }

  public lockoutStation(stationId: string, reason: string): CommandResult {
    const st = this.stationById.get(stationId);
    if (!st) return { ok: false, reason: `Station ${stationId} not found.` };
    const cleanReason = reason.trim() || 'Safety lockout/tagout';
    const closeRes = this.closeStation(stationId);
    st.lockedOut = true;
    st.lockoutReason = cleanReason;
    st.workerTaskSummary = `LOCKOUT: ${cleanReason}`;
    this.logSafetyIncident(
      'station_lockout',
      stationId,
      cleanReason,
      `Locked out & closed ${stationId}; rerouted ${closeRes.reroutedRacks ?? 0} rack(s)`,
      'Locked — requires confirmed unlock',
      true,
    );
    this.logEvent('warn', 'fault', `Safety lockout applied to ${stationId}: ${cleanReason}`, { stationId });
    return { ok: true, reroutedRacks: closeRes.reroutedRacks ?? 0 };
  }

  public unlockStation(stationId: string, confirmed: boolean): CommandResult {
    const st = this.stationById.get(stationId);
    if (!st) return { ok: false, reason: `Station ${stationId} not found.` };
    if (!confirmed) {
      return { ok: false, reason: 'Explicit confirmation is required to clear a station safety lockout.' };
    }
    st.lockedOut = false;
    st.lockoutReason = undefined;
    for (const inc of this.safetyIncidents) {
      if (inc.active && inc.kind === 'station_lockout' && inc.targetId === stationId) {
        inc.active = false;
        inc.resolvedAtSec = this.simTimeSec;
        inc.resolution = 'Unlocked & reopened with explicit confirmation';
      }
    }
    const openRes = this.openStation(stationId);
    this.logSafetyIncident('restart_confirmed', stationId, 'Operator confirmed lockout release', 'Reopened station', 'Resolved', false);
    return openRes;
  }

  public stopFaultyRobot(robotId: string, reason: string): CommandResult {
    const rb = this.robotById.get(robotId);
    if (!rb) return { ok: false, reason: `Robot ${robotId} not found.` };
    const cleanReason = reason.trim() || 'Faulty drive / sensor alarm';
    rb.emergencyStopped = true;
    rb.paused = true;
    rb.state = 'broken';
    rb.brokenUntilSec = null; // stay stopped until explicitly confirmed restart!
    rb.route = [];
    rb.routeIdx = 0;

    let actionDetail = `Stopped ${robotId} at (${rb.x}, ${rb.y})`;
    if (rb.task?.rackId && !rb.carryingRackId) {
      const rk = this.rackById.get(rb.task.rackId);
      if (rk) {
        rk.reservedByTask = false;
        rk.status = rk.onHold ? 'on_hold' : 'stored';
        rk.currentTrip = null;
        actionDetail += `; released rack ${rk.id} for safe reassignment`;
      }
      if (rb.task.stationId) {
        const st = this.stationById.get(rb.task.stationId);
        if (st) st.queueRackIds = st.queueRackIds.filter((id) => id !== rb.task?.rackId);
      }
      rb.task = null;
    }

    this.logSafetyIncident(
      'robot_stop',
      robotId,
      cleanReason,
      actionDetail,
      'Halted — requires confirmed restart',
      true,
    );
    this.logEvent('error', 'fault', `Safety stop on ${robotId}: ${cleanReason}`, { robotId });
    return { ok: true };
  }

  public restartRobot(robotId: string, confirmed: boolean): CommandResult {
    const rb = this.robotById.get(robotId);
    if (!rb) return { ok: false, reason: `Robot ${robotId} not found.` };
    if (!confirmed) {
      return { ok: false, reason: 'Explicit confirmation is required to restart a stopped faulty robot.' };
    }
    rb.emergencyStopped = false;
    rb.paused = false;
    rb.brokenUntilSec = null;
    rb.state = rb.carryingRackId ? 'carrying' : 'idle';
    for (const inc of this.safetyIncidents) {
      if (inc.active && inc.kind === 'robot_stop' && inc.targetId === robotId) {
        inc.active = false;
        inc.resolvedAtSec = this.simTimeSec;
        inc.resolution = 'Restarted with explicit operator confirmation';
      }
    }
    this.logSafetyIncident('restart_confirmed', robotId, 'Operator confirmed safe inspection', `Restarted ${robotId}`, 'Resolved', false);
    this.logEvent('recovery', 'recovery', `Confirmed and restarted robot ${robotId}.`, { robotId });
    return { ok: true };
  }

  public getSafetyState(): SafetyStateSnapshot {
    return {
      zones: this.restrictedZones.map((z) => ({ ...z })),
      lockedStationIds: this.allStations.filter((s) => s.lockedOut).map((s) => s.id),
      stoppedRobotIds: this.robots.filter((r) => r.emergencyStopped || r.state === 'broken').map((r) => r.id),
      incidents: this.safetyIncidents.slice(0, 120),
      emergencyStopAll: this.emergencyStopAll,
    };
  }

  // ==================== DELAY ANALYZER (ADDITIVE 7-PART BREAKDOWN) ====================

  public getDelayAnalysis(limit = 100): DelayAnalysisResult {
    const CAUSE_META: Record<DelayCauseKey, { label: string; action: string }> = {
      waitRobotSec: {
        label: 'Waiting for Robot',
        action: 'Add robots, switch robot assignment to Nearest Robot, or rebalance charging threshold.',
      },
      travelSec: {
        label: 'Travel',
        action: 'Enable Fast-Near-Stations slotting and maximize Picks Per Rack Visit to cut distance.',
      },
      congestionSec: {
        label: 'Congestion / Blocked',
        action: 'Reduce traffic density in main cross-aisles, clear blocked cells, or stagger pick waves.',
      },
      queueSec: {
        label: 'Station Queue',
        action: 'Open additional pick/inbound stations or switch station assignment to Workload Balance.',
      },
      handlingSec: {
        label: 'Handling',
        action: 'Add worker capacity, reduce variation, or batch compatible SKUs onto shared racks.',
      },
      chargingSec: {
        label: 'Charging',
        action: 'Lower battery return threshold slightly or keep reserve robots available during peak.',
      },
      faultSec: {
        label: 'Fault / Safety Stop',
        action: 'Inspect stopped robots or locked stations in Safety panel and reroute pending tasks.',
      },
    };

    const records = this.tripRecords;
    if (records.length === 0) {
      return {
        totalTripsAnalyzed: 0,
        lateOrSlowCount: 0,
        medianTotalSec: 0,
        p90TotalSec: 0,
        allBalanced: true,
        maxRoundingDiffSec: 0,
        ranks: (Object.keys(CAUSE_META) as DelayCauseKey[]).map((k) => ({
          key: k,
          label: CAUSE_META[k].label,
          totalSec: 0,
          sharePct: 0,
          avgSec: 0,
          tripCount: 0,
          suggestedAction: CAUSE_META[k].action,
        })),
        rows: [],
      };
    }

    const sortedTotals = records.map((t) => t.totalSec).sort((a, b) => a - b);
    const medianTotalSec = sortedTotals[Math.floor(sortedTotals.length * 0.5)] ?? 0;
    const p90TotalSec = sortedTotals[Math.min(sortedTotals.length - 1, Math.floor(sortedTotals.length * 0.9))] ?? 0;

    const allRows: DelayAnalysisRow[] = [];
    const totalsByCause: Record<DelayCauseKey, number> = {
      waitRobotSec: 0,
      travelSec: 0,
      congestionSec: 0,
      queueSec: 0,
      handlingSec: 0,
      chargingSec: 0,
      faultSec: 0,
    };
    const countByCause: Record<DelayCauseKey, number> = {
      waitRobotSec: 0,
      travelSec: 0,
      congestionSec: 0,
      queueSec: 0,
      handlingSec: 0,
      chargingSec: 0,
      faultSec: 0,
    };
    let maxRoundingDiffSec = 0;

    for (const tr of records) {
      const waitRobotSec = Math.max(0, tr.waitRobotSec);
      const congestionSec = Math.max(0, tr.congestionSec ?? 0);
      const queueSec = Math.max(0, tr.queueSec);
      const handlingSec = Math.max(0, tr.stationSec);
      const chargingSec = Math.max(0, tr.chargingSec ?? 0);
      const faultSec = Math.max(0, tr.faultSec ?? 0);
      const totalSec = Math.max(0, tr.totalSec);
      // Travel absorbs remaining non-overhead motion time so all 7 parts sum strictly to totalSec
      const nonTravel = waitRobotSec + congestionSec + queueSec + handlingSec + chargingSec + faultSec;
      const travelSec = Math.max(0, totalSec - nonTravel);
      const partsSumSec = waitRobotSec + travelSec + congestionSec + queueSec + handlingSec + chargingSec + faultSec;
      const diff = Math.abs(partsSumSec - totalSec);
      if (diff > maxRoundingDiffSec) maxRoundingDiffSec = diff;

      const vals: Record<DelayCauseKey, number> = {
        waitRobotSec,
        travelSec,
        congestionSec,
        queueSec,
        handlingSec,
        chargingSec,
        faultSec,
      };
      let topCause: DelayCauseKey = 'travelSec';
      let topVal = -1;
      for (const k of Object.keys(vals) as DelayCauseKey[]) {
        if (vals[k] > topVal) {
          topVal = vals[k];
          topCause = k;
        }
      }

      const slow = totalSec >= Math.max(30, p90TotalSec * 0.85);
      const late = Boolean(tr.late);
      if (late || slow) {
        for (const k of Object.keys(vals) as DelayCauseKey[]) {
          totalsByCause[k] += vals[k];
          if (vals[k] > 0.01) countByCause[k]++;
        }
        allRows.push({
          tripId: tr.id,
          rackId: tr.rackId,
          robotId: tr.robotId ?? null,
          stationId: tr.stationId ?? null,
          orderId: tr.orderId ?? null,
          taskType: tr.taskType,
          priority: tr.priority ?? 'Standard',
          late,
          slow,
          completedAtSec: tr.completedAtSec,
          waitRobotSec,
          travelSec,
          congestionSec,
          queueSec,
          handlingSec,
          chargingSec,
          faultSec,
          totalSec,
          partsSumSec,
          topCause,
          topCauseLabel: CAUSE_META[topCause].label,
          suggestedAction: CAUSE_META[topCause].action,
        });
      }
    }

    const grandTotal = (Object.values(totalsByCause) as number[]).reduce((a, b) => a + b, 0);
    const ranks: DelayCauseRank[] = (Object.keys(CAUSE_META) as DelayCauseKey[])
      .map((k) => ({
        key: k,
        label: CAUSE_META[k].label,
        totalSec: totalsByCause[k],
        sharePct: grandTotal > 0 ? (totalsByCause[k] / grandTotal) * 100 : 0,
        avgSec: allRows.length > 0 ? totalsByCause[k] / allRows.length : 0,
        tripCount: countByCause[k],
        suggestedAction: CAUSE_META[k].action,
      }))
      .sort((a, b) => b.totalSec - a.totalSec);

    allRows.sort((a, b) => (b.late ? 1 : 0) - (a.late ? 1 : 0) || b.totalSec - a.totalSec);

    return {
      totalTripsAnalyzed: records.length,
      lateOrSlowCount: allRows.length,
      medianTotalSec,
      p90TotalSec,
      allBalanced: maxRoundingDiffSec < 0.05,
      maxRoundingDiffSec,
      ranks,
      rows: allRows.slice(0, limit),
    };
  }

  public getTotalDistanceCells(): number {
    let sum = 0;
    for (const r of this.robots) sum += r.totalCellsMoved;
    return sum;
  }

  // ==================== TABLEAU DATA EXPORT BUNDLE ====================

  public getExportBundle(runId?: string): ExportDatasetBundle {
    const rid = runId ?? `RUN-${this.config.seed}-${Math.round(this.simTimeSec)}`;
    const meta = {
      run_id: rid,
      seed: this.config.seed,
      strategy: this.strategy.name,
      scenario_id: this.config.scenarioId,
    };

    const orders = this.orders.map((o) => ({
      ...meta,
      order_id: o.id,
      priority: o.priority,
      carrier: o.carrier,
      status: o.status,
      created_at_sec: Number(o.createdAtSec.toFixed(2)),
      cutoff_sec: Number(o.cutoffSec.toFixed(2)),
      released_at_sec: o.releasedAtSec !== null ? Number(o.releasedAtSec.toFixed(2)) : null,
      completed_at_sec: o.completedAtSec !== null ? Number(o.completedAtSec.toFixed(2)) : null,
      shipped_at_sec: o.shippedAtSec !== null ? Number(o.shippedAtSec.toFixed(2)) : null,
      total_units: o.totalUnits,
      picked_units: o.pickedUnits,
      late: o.late ? 1 : 0,
      at_risk: o.atRisk ? 1 : 0,
      tote_id: o.toteId,
      station_id: o.assignedStationId,
    }));

    const orderLines: Record<string, string | number | boolean | null>[] = [];
    for (const o of this.orders) {
      o.lines.forEach((ln, idx) => {
        const sku = this.skus[ln.skuId];
        orderLines.push({
          ...meta,
          order_line_id: `${o.id}-L${idx + 1}`,
          order_id: o.id,
          sku_id: ln.skuId,
          sku_code: sku?.code ?? `SKU-${ln.skuId}`,
          velocity: sku?.velocity ?? 'medium',
          qty_ordered: ln.qtyOrdered,
          qty_assigned: ln.qtyAssigned,
          qty_picked: ln.qtyPicked,
          qty_shipped: ln.qtyShipped,
        });
      });
    }

    const racks = this.racks.map((rk) => ({
      ...meta,
      rack_id: rk.id,
      kind: rk.kind,
      status: rk.status,
      home_x: rk.homeX,
      home_y: rk.homeY,
      x: rk.x,
      y: rk.y,
      occupied_sections: this.getOccupiedSectionCount(rk),
      total_units: rk.totalUnits,
      total_capacity: rk.totalCapacity,
      fill_pct: rk.totalCapacity > 0 ? Number(((rk.totalUnits / rk.totalCapacity) * 100).toFixed(1)) : 0,
      trip_count: rk.tripCount,
      avg_total_sec: rk.tripCount > 0 ? Number(((rk.totalWaitSec + rk.totalTravelSec + rk.totalQueueSec + rk.totalStationSec + rk.totalReturnSec) / rk.tripCount).toFixed(2)) : 0,
      on_hold: rk.onHold ? 1 : 0,
    }));

    const robots = this.robots.map((rb) => ({
      ...meta,
      robot_id: rb.id,
      state: rb.state,
      x: rb.x,
      y: rb.y,
      battery_pct: Number(rb.battery.toFixed(1)),
      carrying_rack_id: rb.carryingRackId,
      cells_moved: rb.totalCellsMoved,
      completed_tasks: rb.completedTasks,
      reroutes: rb.reroutes,
      active_sec: Number(rb.activeSec.toFixed(2)),
      idle_sec: Number(rb.idleSec.toFixed(2)),
      charging_sec: Number(rb.chargingSec.toFixed(2)),
      blocked_sec: Number(rb.blockedTotalSec.toFixed(2)),
      emergency_stopped: rb.emergencyStopped ? 1 : 0,
    }));

    const tasks = this.tripRecords.map((tr) => {
      const waitRobotSec = Math.max(0, tr.waitRobotSec);
      const congestionSec = Math.max(0, tr.congestionSec ?? 0);
      const queueSec = Math.max(0, tr.queueSec);
      const handlingSec = Math.max(0, tr.stationSec);
      const chargingSec = Math.max(0, tr.chargingSec ?? 0);
      const faultSec = Math.max(0, tr.faultSec ?? 0);
      const travelSec = Math.max(0, tr.totalSec - (waitRobotSec + congestionSec + queueSec + handlingSec + chargingSec + faultSec));
      return {
        ...meta,
        task_id: `TRIP-${tr.id}`,
        rack_id: tr.rackId,
        robot_id: tr.robotId ?? null,
        station_id: tr.stationId ?? null,
        order_id: tr.orderId ?? null,
        task_type: tr.taskType,
        priority: tr.priority ?? 'Standard',
        carrier: tr.carrier ?? null,
        late: tr.late ? 1 : 0,
        picks_count: tr.picksCount,
        wait_robot_sec: Number(waitRobotSec.toFixed(2)),
        travel_sec: Number(travelSec.toFixed(2)),
        congestion_sec: Number(congestionSec.toFixed(2)),
        queue_sec: Number(queueSec.toFixed(2)),
        handling_sec: Number(handlingSec.toFixed(2)),
        charging_sec: Number(chargingSec.toFixed(2)),
        fault_sec: Number(faultSec.toFixed(2)),
        total_sec: Number(tr.totalSec.toFixed(2)),
        completed_at_sec: Number(tr.completedAtSec.toFixed(2)),
      };
    });

    const stations = this.getStationMonitorRows().map((st) => ({
      ...meta,
      station_id: st.id,
      kind: st.kind,
      health: st.health,
      closed: st.closed ? 1 : 0,
      paused: st.paused ? 1 : 0,
      locked_out: this.stationById.get(st.id)?.lockedOut ? 1 : 0,
      priority: st.priority,
      queue_len: st.queueLen,
      queue_limit: st.queueLimit,
      completed_units: st.completedUnits,
      completed_racks: st.completedRacks,
      completed_totes: st.completedTotes,
      units_per_hour: Number(st.unitsPerHour.toFixed(1)),
      utilization_pct: Number(st.utilizationPct.toFixed(1)),
      carrier: st.carrier ?? null,
    }));

    const events = this.events.map((ev) => ({
      ...meta,
      event_id: ev.id,
      sim_time_sec: Number(ev.simTimeSec.toFixed(2)),
      level: ev.level,
      category: ev.category,
      message: ev.message,
      robot_id: ev.robotId ?? null,
      rack_id: ev.rackId ?? null,
      order_id: ev.orderId ?? null,
      station_id: ev.stationId ?? null,
      sku_id: ev.skuId ?? null,
      qty: ev.qty ?? null,
    }));

    const ordersShipped = this.orders.filter((o) => o.status === 'shipped').length;
    const ordersLate = this.orders.filter((o) => o.late).length;
    const shippedOnTime = this.orders.filter((o) => o.status === 'shipped' && !o.late).length;

    return {
      runId: rid,
      seed: this.config.seed,
      strategyName: this.strategy.name,
      scenarioId: this.config.scenarioId,
      simTimeSec: this.simTimeSec,
      orders,
      orderLines,
      racks,
      robots,
      tasks,
      stations,
      events,
      kpiCheck: {
        ordersTotal: this.orders.length,
        ordersShipped,
        ordersLate,
        onTimePct: ordersShipped > 0 ? (shippedOnTime / ordersShipped) * 100 : 100,
        unitsShippedTotal: this.unitsShippedTotal,
        unitsOrderedTotal: this.orders.reduce((s, o) => s + o.totalUnits, 0),
        unitsPickedTotal: this.unitsPickedTotal,
      },
    };
  }
}

export const DEFAULT_ENGINE_CONFIG: SimConfig = {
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
