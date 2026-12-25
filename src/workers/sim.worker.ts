import { WarehouseEngine } from '../sim/engine';
import {
  BulkTaskProposal,
  ControlMode,
  DEFAULT_CONFIG,
  ManualTaskType,
  PriorityLevel,
  RouteStop,
  ScenarioId,
  SimConfig,
  StowRuleId,
  StrategyBundle,
} from '../sim/types';

let engine = new WarehouseEngine(DEFAULT_CONFIG);
let running = true;
let speed = 1; // 1 | 5 | 20 | 100
let selectedRobotId: string | null = null;
let lastFrameWall = performance.now();
let simAccumSec = 0;
let lastSnapshotWall = 0;
let lastSummaryWall = 0;

function sendMapMeta() {
  self.postMessage({
    type: 'MAP_META',
    payload: {
      width: engine.map.width,
      height: engine.map.height,
      cellType: engine.map.cellType,
      laneDir: engine.map.laneDir,
      stations: engine.allStations.map((s) => ({
        id: s.id,
        kind: s.kind,
        x: s.x,
        y: s.y,
        queueCells: s.queueCells,
        carrier: s.carrier,
      })),
      chargerCells: engine.map.chargerCells,
      dockDoorCells: engine.map.dockDoorCells,
      config: engine.config,
      strategy: engine.strategy,
    },
  });
}

function sendFloorSnapshot() {
  const snap = engine.getFloorSnapshot(selectedRobotId);
  const transfers: Transferable[] = [
    snap.robotX.buffer,
    snap.robotY.buffer,
    snap.robotPrevX.buffer,
    snap.robotPrevY.buffer,
    snap.robotState.buffer,
    snap.robotBattery.buffer,
    snap.robotCarrying.buffer,
    snap.robotHasPriority.buffer,
    snap.rackX.buffer,
    snap.rackY.buffer,
    snap.rackKind.buffer,
    snap.rackFillPct.buffer,
    snap.rackPriority.buffer,
    snap.rackStatus.buffer,
    snap.heatmap.buffer,
    snap.blockedCells.buffer,
    snap.restrictedCells.buffer,
    snap.stationStatus.buffer,
    snap.stationHealth.buffer,
    snap.stationQueueLen.buffer,
  ];
  if (snap.previewRoute) transfers.push(snap.previewRoute.buffer);
  if (snap.highlightedRackIndices) transfers.push(snap.highlightedRackIndices.buffer);
  if (snap.highlightedRobotIndices) transfers.push(snap.highlightedRobotIndices.buffer);
  const workerSelf = self as unknown as {
    postMessage: (msg: unknown, transfer?: Transferable[]) => void;
  };
  workerSelf.postMessage(
    {
      type: 'SNAPSHOT',
      payload: snap,
    },
    transfers,
  );
}

function sendRackFinder() {
  self.postMessage({
    type: 'DATA_RACK_FINDER',
    payload: engine.getRackFinderItems(),
  });
}

function sendManualSnapshot() {
  self.postMessage({
    type: 'DATA_MANUAL_SNAPSHOT',
    payload: engine.getManualControlSnapshot(),
  });
}

function sendStationMonitor() {
  self.postMessage({
    type: 'DATA_STATION_MONITOR',
    payload: engine.getStationMonitorRows(),
  });
}

function refreshControlState(rackId?: string | null, stationId?: string | null) {
  sendFloorSnapshot();
  sendSummary();
  sendManualSnapshot();
  sendRackFinder();
  sendStationMonitor();
  if (rackId) sendInspection('rack', rackId);
  if (stationId) sendInspection('station', stationId);
}

function sendSummary() {
  self.postMessage({
    type: 'SUMMARY',
    payload: engine.getDashboardSummary(),
  });
}

function sendDataTables(kind: 'inventory' | 'orders' | 'racks' | 'events' | 'dock_queue' | 'report') {
  if (kind === 'inventory') {
    self.postMessage({
      type: 'DATA_INVENTORY',
      payload: engine.getSkuInventoryRows(),
    });
  } else if (kind === 'orders') {
    self.postMessage({
      type: 'DATA_ORDERS',
      payload: engine.orders.slice(-400).reverse(),
    });
  } else if (kind === 'racks') {
    self.postMessage({
      type: 'DATA_RACKS',
      payload: {
        rows: engine.getRackTableRows(),
        trips: engine.tripRecords.slice(-200).reverse(),
      },
    });
  } else if (kind === 'events') {
    self.postMessage({
      type: 'DATA_EVENTS',
      payload: engine.events.slice(-600).reverse(),
    });
  } else if (kind === 'dock_queue') {
    self.postMessage({
      type: 'DATA_DOCK_QUEUE',
      payload: engine.getDockLoadQueue(),
    });
  } else if (kind === 'report') {
    self.postMessage({
      type: 'DATA_REPORT',
      payload: engine.generateReport(),
    });
  }
}

function sendInspection(kind: 'robot' | 'rack' | 'station', id: string) {
  if (kind === 'robot') {
    const r = engine.robotById.get(id);
    if (!r) return;
    self.postMessage({
      type: 'INSPECT_RESULT',
      payload: {
        kind: 'robot',
        data: {
          ...r,
          routeLength: Math.max(0, r.route.length - r.routeIdx),
        },
      },
    });
  } else if (kind === 'rack') {
    const details = engine.getRackDetails(id);
    if (!details) return;
    self.postMessage({
      type: 'INSPECT_RESULT',
      payload: {
        kind: 'rack',
        data: details,
      },
    });
  } else if (kind === 'station') {
    const detail = engine.getStationMonitorDetail(id);
    if (!detail) return;
    self.postMessage({
      type: 'INSPECT_RESULT',
      payload: {
        kind: 'station',
        data: detail,
      },
    });
  }
}

function loop() {
  const now = performance.now();
  const realDt = Math.min(0.1, (now - lastFrameWall) / 1000);
  lastFrameWall = now;

  if (running && !engine.pausedOnError) {
    simAccumSec += realDt * speed;
    const stepSec = engine.config.tickSeconds;
    const maxStepsPerCycle = speed >= 100 ? 32 : speed >= 20 ? 12 : 6;
    let stepsDone = 0;
    while (simAccumSec >= stepSec && stepsDone < maxStepsPerCycle) {
      engine.step();
      simAccumSec -= stepSec;
      stepsDone++;
      if (engine.pausedOnError) {
        running = false;
        break;
      }
    }
    if (simAccumSec > stepSec * 4) simAccumSec = 0;
  }

  if (now - lastSnapshotWall >= 50) {
    lastSnapshotWall = now;
    sendFloorSnapshot();
  }

  if (now - lastSummaryWall >= 450) {
    lastSummaryWall = now;
    sendSummary();
  }
}

setInterval(loop, 25);

self.onmessage = (ev: MessageEvent) => {
  const msg = ev.data as { type: string; payload?: Record<string, unknown> };
  try {
    switch (msg.type) {
      case 'INIT': {
        sendMapMeta();
        sendFloorSnapshot();
        sendSummary();
        break;
      }
      case 'SET_RUNNING': {
        running = Boolean(msg.payload?.running);
        lastFrameWall = performance.now();
        break;
      }
      case 'SET_SPEED': {
        speed = Number(msg.payload?.speed ?? 1);
        break;
      }
      case 'STEP_ONCE': {
        running = false;
        engine.step();
        sendFloorSnapshot();
        sendSummary();
        break;
      }
      case 'RESET': {
        const cfg = (msg.payload?.config as Partial<SimConfig>) ?? engine.config;
        const strat = (msg.payload?.strategy as StrategyBundle | undefined) ?? engine.strategy;
        engine = new WarehouseEngine(cfg, strat);
        running = Boolean(msg.payload?.autoPlay ?? true);
        simAccumSec = 0;
        lastFrameWall = performance.now();
        sendMapMeta();
        sendFloorSnapshot();
        sendSummary();
        break;
      }
      case 'UPDATE_STRATEGY': {
        const strat = msg.payload?.strategy as StrategyBundle;
        if (strat) {
          engine.strategy = strat;
          self.postMessage({ type: 'TOAST', payload: { ok: true, message: `Active strategy switched to "${strat.name}".` } });
        }
        break;
      }
      case 'SET_STOW_RULE': {
        const rule = msg.payload?.rule as StowRuleId;
        if (rule) engine.config.stowRule = rule;
        break;
      }
      case 'SELECT_ROBOT': {
        selectedRobotId = (msg.payload?.robotId as string | null) ?? null;
        sendFloorSnapshot();
        break;
      }
      case 'INSPECT': {
        sendInspection(
          msg.payload?.kind as 'robot' | 'rack' | 'station',
          String(msg.payload?.id ?? ''),
        );
        break;
      }
      case 'REQUEST_DATA': {
        sendDataTables(
          msg.payload?.kind as 'inventory' | 'orders' | 'racks' | 'events' | 'dock_queue' | 'report',
        );
        break;
      }
      case 'MANUAL_PLACE': {
        const res = engine.placeItemManual(
          Number(msg.payload?.skuId),
          Number(msg.payload?.qty),
          String(msg.payload?.rackId),
          Number(msg.payload?.sectionIdx),
        );
        self.postMessage({ type: 'MANUAL_PLACE_RESULT', payload: res });
        sendInspection('rack', String(msg.payload?.rackId));
        sendDataTables('dock_queue');
        sendSummary();
        break;
      }
      case 'AUTO_LOAD_BATCH': {
        const rule = (msg.payload?.rule as StowRuleId) ?? engine.config.stowRule;
        const res = engine.applyAutoLoadBatch(rule, Number(msg.payload?.count ?? 20));
        self.postMessage({ type: 'TOAST', payload: { ok: true, message: res.message } });
        sendDataTables('dock_queue');
        sendSummary();
        break;
      }
      case 'INJECT': {
        const action = String(msg.payload?.action);
        if (action === 'urgent_orders') engine.injectUrgentOrders(8);
        else if (action === 'block_aisle') engine.injectBlockedAisle();
        else if (action === 'clear_aisles') engine.clearBlockedAisles();
        else if (action === 'break_robot') engine.injectBrokenRobot();
        else if (action === 'close_station') engine.injectClosedStation();
        else if (action === 'reopen_stations') engine.reopenAllStations();
        else if (action === 'late_truck') engine.injectLateTruck();
        sendFloorSnapshot();
        sendSummary();
        sendDataTables('events');
        break;
      }
      case 'APPLY_SCENARIO': {
        engine.applyScenario(msg.payload?.scenarioId as ScenarioId);
        break;
      }
      case 'RECORD_FALLBACK': {
        engine.strategyFallbackCount++;
        break;
      }
      case 'RESUME_AFTER_ERROR': {
        engine.pausedOnError = null;
        running = true;
        break;
      }
      case 'REQUEST_RACK_FINDER': {
        sendRackFinder();
        break;
      }
      case 'REQUEST_MANUAL_SNAPSHOT': {
        sendManualSnapshot();
        break;
      }
      case 'SET_CONTROL_MODE': {
        const mode = msg.payload?.mode as ControlMode;
        if (mode) {
          engine.setControlMode(mode);
          self.postMessage({ type: 'COMMAND_RESULT', payload: { ok: true, action: 'mode', message: `Control mode set to ${mode}.` } });
          refreshControlState();
        }
        break;
      }
      case 'SET_READY_THRESHOLD': {
        const pct = Number(msg.payload?.pct ?? 90);
        engine.setReadyToDispatchPct(pct);
        refreshControlState();
        break;
      }
      case 'SET_AUTO_UNDERFILL': {
        engine.setAutoUnderfillAssign(Boolean(msg.payload?.enabled));
        refreshControlState();
        break;
      }
      case 'SET_HIGHLIGHTED_RACK': {
        engine.setHighlightedRack((msg.payload?.rackId as string | null) ?? null);
        sendFloorSnapshot();
        break;
      }
      case 'SET_RACK_HOLD': {
        const rackId = String(msg.payload?.rackId ?? '');
        const hold = Boolean(msg.payload?.hold);
        const res = engine.setRackHold(rackId, hold);
        self.postMessage({ type: 'COMMAND_RESULT', payload: { ...res, action: hold ? 'Hold rack' : 'Release hold' } });
        refreshControlState(rackId);
        break;
      }
      case 'SET_RACK_OVERRIDE': {
        const rackId = String(msg.payload?.rackId ?? '');
        const override = Boolean(msg.payload?.override);
        const res = engine.setRackOverride(rackId, override);
        self.postMessage({ type: 'COMMAND_RESULT', payload: { ...res, action: 'Rack override' } });
        refreshControlState(rackId);
        break;
      }
      case 'SET_ROBOT_OVERRIDE': {
        const robotId = String(msg.payload?.robotId ?? '');
        const override = Boolean(msg.payload?.override);
        const res = engine.setRobotOverride(robotId, override);
        self.postMessage({ type: 'COMMAND_RESULT', payload: { ...res, action: 'Robot override' } });
        sendInspection('robot', robotId);
        sendManualSnapshot();
        break;
      }
      case 'CHECK_FILL': {
        const rackId = String(msg.payload?.rackId ?? '');
        const res = engine.checkRackFill(rackId);
        self.postMessage({ type: 'FILL_CHECK_RESULT', payload: res });
        break;
      }
      case 'SUGGEST_TASK': {
        const rackId = String(msg.payload?.rackId ?? '');
        const res = engine.suggestTaskForRack(rackId);
        self.postMessage({ type: 'SUGGEST_TASK_RESULT', payload: res });
        break;
      }
      case 'ASSIGN_MANUAL_TASK': {
        const p = msg.payload ?? {};
        const rackId = String(p.rackId ?? '');
        const res = engine.assignManualTask({
          rackId,
          taskType: p.taskType as ManualTaskType,
          robotId: (p.robotId as string | null) ?? null,
          inboundStationId: (p.inboundStationId as string | null) ?? null,
          pickStationId: (p.pickStationId as string | null) ?? null,
          outboundStationId: (p.outboundStationId as string | null) ?? null,
          priority: (p.priority as PriorityLevel | undefined) ?? undefined,
          stops: (p.stops as RouteStop[] | undefined) ?? undefined,
          partialDispatch: Boolean(p.partialDispatch),
          isManual: true,
          reason: (p.reason as string | undefined) ?? undefined,
        });
        self.postMessage({ type: 'COMMAND_RESULT', payload: { ...res, action: `Assign ${String(p.taskType ?? 'task')}` } });
        refreshControlState(rackId);
        break;
      }
      case 'CANCEL_TASK': {
        const taskId = String(msg.payload?.taskId ?? '');
        const res = engine.cancelManagedTask(taskId);
        self.postMessage({ type: 'COMMAND_RESULT', payload: { ...res, action: 'Cancel task' } });
        refreshControlState();
        break;
      }
      case 'UNDO_TASK': {
        const taskId = String(msg.payload?.taskId ?? '');
        const res = engine.undoManagedTask(taskId);
        self.postMessage({ type: 'COMMAND_RESULT', payload: { ...res, action: 'Undo task' } });
        refreshControlState();
        break;
      }
      case 'RETRY_TASK': {
        const taskId = String(msg.payload?.taskId ?? '');
        const res = engine.retryManagedTask(taskId);
        self.postMessage({ type: 'COMMAND_RESULT', payload: { ...res, action: 'Retry task' } });
        refreshControlState();
        break;
      }
      case 'REORDER_TASK': {
        const taskId = String(msg.payload?.taskId ?? '');
        const direction = (msg.payload?.direction as 'up' | 'down') ?? 'up';
        const res = engine.reorderManagedTask(taskId, direction);
        self.postMessage({ type: 'COMMAND_RESULT', payload: { ...res, action: 'Reorder task' } });
        sendManualSnapshot();
        break;
      }
      case 'PREVIEW_BULK_TASKS': {
        const rackIds = (msg.payload?.rackIds as string[]) ?? [];
        const proposals = engine.previewBulkTasks(rackIds);
        self.postMessage({ type: 'BULK_PREVIEW_RESULT', payload: proposals });
        break;
      }
      case 'EXECUTE_BULK_TASKS': {
        const proposals = (msg.payload?.proposals as BulkTaskProposal[]) ?? [];
        const res = engine.executeBulkTasks(proposals);
        self.postMessage({
          type: 'COMMAND_RESULT',
          payload: {
            ok: res.created > 0,
            action: 'Bulk assign',
            reason:
              res.rejected > 0
                ? `Created ${res.created}, rejected ${res.rejected}. ${res.messages.slice(0, 2).join(' ')}`
                : `Created ${res.created} tasks.`,
          },
        });
        refreshControlState();
        break;
      }
      case 'PREVIEW_MULTI_STOP': {
        const robotId = String(msg.payload?.robotId ?? '');
        const stops = (msg.payload?.stops as RouteStop[]) ?? [];
        const res = engine.previewMultiStopRoute(robotId, stops);
        self.postMessage({ type: 'MULTI_STOP_PREVIEW_RESULT', payload: res });
        sendFloorSnapshot();
        break;
      }
      case 'CLEAR_PREVIEW_ROUTE': {
        engine.clearPreviewRoute();
        sendFloorSnapshot();
        break;
      }
      case 'DRIVE_ROBOT_STEP': {
        const robotId = String(msg.payload?.robotId ?? '');
        const dx = Number(msg.payload?.dx ?? 0);
        const dy = Number(msg.payload?.dy ?? 0);
        const res = engine.driveRobotStep(robotId, dx, dy);
        if (!res.ok) {
          self.postMessage({ type: 'COMMAND_RESULT', payload: { ...res, action: 'Drive step' } });
        }
        sendFloorSnapshot();
        sendInspection('robot', robotId);
        sendManualSnapshot();
        break;
      }
      case 'LIFT_RACK': {
        const robotId = String(msg.payload?.robotId ?? '');
        const res = engine.liftRack(robotId);
        self.postMessage({ type: 'COMMAND_RESULT', payload: { ...res, action: 'Lift rack' } });
        sendInspection('robot', robotId);
        refreshControlState();
        break;
      }
      case 'SET_DOWN_RACK': {
        const robotId = String(msg.payload?.robotId ?? '');
        const res = engine.setDownRack(robotId);
        self.postMessage({ type: 'COMMAND_RESULT', payload: { ...res, action: 'Set down rack' } });
        sendInspection('robot', robotId);
        refreshControlState();
        break;
      }
      case 'PAUSE_ROBOT': {
        const robotId = String(msg.payload?.robotId ?? '');
        const paused = Boolean(msg.payload?.paused);
        const res = engine.pauseRobot(robotId, paused);
        self.postMessage({ type: 'COMMAND_RESULT', payload: { ...res, action: paused ? 'Pause robot' : 'Resume robot' } });
        sendInspection('robot', robotId);
        sendManualSnapshot();
        break;
      }
      case 'ESTOP_ROBOT': {
        const robotId = String(msg.payload?.robotId ?? '');
        const res = engine.emergencyStopRobot(robotId);
        self.postMessage({ type: 'COMMAND_RESULT', payload: { ...res, action: 'Emergency stop' } });
        sendInspection('robot', robotId);
        refreshControlState();
        break;
      }
      case 'RESUME_ESTOP_ROBOT': {
        const robotId = String(msg.payload?.robotId ?? '');
        const res = engine.resumeEmergencyStopRobot(robotId);
        self.postMessage({ type: 'COMMAND_RESULT', payload: { ...res, action: 'Resume E-Stop' } });
        sendInspection('robot', robotId);
        refreshControlState();
        break;
      }
      case 'ESTOP_ALL': {
        const stopped = Boolean(msg.payload?.stopped);
        engine.setEmergencyStopAll(stopped);
        self.postMessage({
          type: 'COMMAND_RESULT',
          payload: { ok: true, action: stopped ? 'E-STOP ALL' : 'Resume All' },
        });
        refreshControlState();
        break;
      }
      case 'REROUTE_ROBOT': {
        const robotId = String(msg.payload?.robotId ?? '');
        const gx = Number(msg.payload?.gx ?? 0);
        const gy = Number(msg.payload?.gy ?? 0);
        const res = engine.rerouteRobotToCell(robotId, gx, gy);
        self.postMessage({ type: 'COMMAND_RESULT', payload: { ...res, action: 'Mid-route reroute' } });
        sendInspection('robot', robotId);
        refreshControlState();
        break;
      }
      case 'SEND_TO_CHARGER': {
        const robotId = String(msg.payload?.robotId ?? '');
        const res = engine.sendRobotToCharger(robotId);
        self.postMessage({ type: 'COMMAND_RESULT', payload: { ...res, action: 'Send to charger' } });
        sendInspection('robot', robotId);
        refreshControlState();
        break;
      }
      case 'SEND_RACK_STORAGE': {
        const rackId = String(msg.payload?.rackId ?? '');
        const res = engine.sendRackToStorage(rackId);
        self.postMessage({ type: 'COMMAND_RESULT', payload: { ...res, action: 'Send to storage' } });
        refreshControlState(rackId);
        break;
      }
      case 'MOVE_SECTION_ITEM': {
        const rackId = String(msg.payload?.rackId ?? '');
        const fromIdx = Number(msg.payload?.fromIdx ?? 0);
        const toIdx = Number(msg.payload?.toIdx ?? 0);
        const qty = Number(msg.payload?.qty ?? 1);
        const res = engine.moveSectionItem(rackId, fromIdx, toIdx, qty);
        self.postMessage({ type: 'COMMAND_RESULT', payload: { ...res, action: 'Move section item' } });
        refreshControlState(rackId);
        break;
      }
      case 'REQUEST_STATION_MONITOR': {
        sendStationMonitor();
        break;
      }
      case 'SET_HIGHLIGHTED_STATION': {
        engine.setHighlightedStation((msg.payload?.stationId as string | null) ?? null);
        sendFloorSnapshot();
        break;
      }
      case 'STATION_OPEN': {
        const stationId = String(msg.payload?.stationId ?? '');
        const res = engine.openStation(stationId);
        self.postMessage({ type: 'COMMAND_RESULT', payload: { ...res, action: `Open ${stationId}` } });
        refreshControlState(null, stationId);
        break;
      }
      case 'STATION_PAUSE': {
        const stationId = String(msg.payload?.stationId ?? '');
        const paused = Boolean(msg.payload?.paused);
        const res = engine.pauseStation(stationId, paused);
        self.postMessage({ type: 'COMMAND_RESULT', payload: { ...res, action: `${paused ? 'Pause' : 'Resume'} ${stationId}` } });
        refreshControlState(null, stationId);
        break;
      }
      case 'STATION_CLOSE': {
        const stationId = String(msg.payload?.stationId ?? '');
        const res = engine.closeStation(stationId);
        self.postMessage({
          type: 'COMMAND_RESULT',
          payload: {
            ...res,
            action: `Close ${stationId}`,
            reason: res.ok
              ? `Closed ${stationId}; rerouted ${res.reroutedRacks ?? 0} rack(s).`
              : res.reason,
          },
        });
        refreshControlState(null, stationId);
        break;
      }
      case 'STATION_SET_PRIORITY': {
        const stationId = String(msg.payload?.stationId ?? '');
        const priority = msg.payload?.priority as PriorityLevel;
        const res = engine.setStationPriority(stationId, priority);
        self.postMessage({ type: 'COMMAND_RESULT', payload: { ...res, action: `Priority ${stationId}` } });
        refreshControlState(null, stationId);
        break;
      }
      case 'SEND_RACK_TO_STATION': {
        const rackId = String(msg.payload?.rackId ?? '');
        const stationId = String(msg.payload?.stationId ?? '');
        const res = engine.sendRackToStation(rackId, stationId);
        self.postMessage({ type: 'COMMAND_RESULT', payload: { ...res, action: `Send ${rackId} → ${stationId}` } });
        refreshControlState(rackId, stationId);
        break;
      }
      case 'REQUEST_SAFETY_STATE': {
        self.postMessage({ type: 'DATA_SAFETY_STATE', payload: engine.getSafetyState() });
        break;
      }
      case 'ADD_RESTRICTED_ZONE': {
        const p = msg.payload ?? {};
        const res = engine.addRestrictedZone(
          String(p.name ?? ''),
          Number(p.x1 ?? 50),
          Number(p.y1 ?? 40),
          Number(p.x2 ?? 58),
          Number(p.y2 ?? 46),
          String(p.reason ?? 'Safety exclusion'),
        );
        self.postMessage({ type: 'COMMAND_RESULT', payload: { ...res, action: 'Add restricted zone' } });
        self.postMessage({ type: 'DATA_SAFETY_STATE', payload: engine.getSafetyState() });
        refreshControlState();
        break;
      }
      case 'REMOVE_RESTRICTED_ZONE': {
        const p = msg.payload ?? {};
        const res = engine.removeRestrictedZone(String(p.zoneId ?? ''), Boolean(p.confirmed));
        self.postMessage({ type: 'COMMAND_RESULT', payload: { ...res, action: 'Clear restricted zone' } });
        self.postMessage({ type: 'DATA_SAFETY_STATE', payload: engine.getSafetyState() });
        refreshControlState();
        break;
      }
      case 'LOCKOUT_STATION': {
        const p = msg.payload ?? {};
        const res = engine.lockoutStation(String(p.stationId ?? ''), String(p.reason ?? 'Lockout/tagout'));
        self.postMessage({ type: 'COMMAND_RESULT', payload: { ...res, action: 'Station lockout' } });
        self.postMessage({ type: 'DATA_SAFETY_STATE', payload: engine.getSafetyState() });
        refreshControlState(null, String(p.stationId ?? ''));
        break;
      }
      case 'UNLOCK_STATION': {
        const p = msg.payload ?? {};
        const res = engine.unlockStation(String(p.stationId ?? ''), Boolean(p.confirmed));
        self.postMessage({ type: 'COMMAND_RESULT', payload: { ...res, action: 'Unlock station' } });
        self.postMessage({ type: 'DATA_SAFETY_STATE', payload: engine.getSafetyState() });
        refreshControlState(null, String(p.stationId ?? ''));
        break;
      }
      case 'STOP_FAULTY_ROBOT': {
        const p = msg.payload ?? {};
        const res = engine.stopFaultyRobot(String(p.robotId ?? ''), String(p.reason ?? 'Fault alarm'));
        self.postMessage({ type: 'COMMAND_RESULT', payload: { ...res, action: 'Stop faulty robot' } });
        self.postMessage({ type: 'DATA_SAFETY_STATE', payload: engine.getSafetyState() });
        sendInspection('robot', String(p.robotId ?? ''));
        refreshControlState();
        break;
      }
      case 'RESTART_ROBOT': {
        const p = msg.payload ?? {};
        const res = engine.restartRobot(String(p.robotId ?? ''), Boolean(p.confirmed));
        self.postMessage({ type: 'COMMAND_RESULT', payload: { ...res, action: 'Restart robot' } });
        self.postMessage({ type: 'DATA_SAFETY_STATE', payload: engine.getSafetyState() });
        sendInspection('robot', String(p.robotId ?? ''));
        refreshControlState();
        break;
      }
      case 'REQUEST_DELAY_ANALYSIS': {
        self.postMessage({ type: 'DATA_DELAY_ANALYSIS', payload: engine.getDelayAnalysis(120) });
        break;
      }
      case 'REQUEST_EXPORT_BUNDLE': {
        self.postMessage({
          type: 'DATA_EXPORT_BUNDLE',
          payload: engine.getExportBundle(msg.payload?.runId as string | undefined),
        });
        break;
      }
    }
  } catch (err) {
    self.postMessage({
      type: 'WORKER_ERROR',
      payload: {
        message: err instanceof Error ? err.message : String(err),
      },
    });
  }
};
