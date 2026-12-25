import React, { useState } from 'react';
import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  BatteryCharging,
  ChevronDown,
  ChevronUp,
  Crosshair,
  Navigation,
  OctagonAlert,
  Pause,
  Play,
  RotateCcw,
  Trash2,
  Undo2,
  X,
} from 'lucide-react';
import {
  ControlMode,
  ManagedTask,
  ManualActionLog,
  ManualTaskType,
  PriorityLevel,
  RouteStop,
} from '../sim/types';
import { fmtClock, fmtDuration } from '../utils/format';

export interface ManualControlSnapshot {
  controlMode: ControlMode;
  readyToDispatchPct: number;
  autoUnderfillAssign: boolean;
  emergencyStopAll: boolean;
  managedTasks: ManagedTask[];
  manualActionLog: ManualActionLog[];
}

export interface StationChoice {
  id: string;
  kind: 'inbound' | 'pick' | 'outbound';
  x: number;
  y: number;
  carrier?: string;
}

type SubTab = 'control' | 'route' | 'tasks' | 'log';

export const ManualControlPanel: React.FC<{
  open: boolean;
  onToggleOpen: () => void;
  snapshot: ManualControlSnapshot | null;
  selectedRobotId: string | null;
  selectedRackId: string | null;
  stations: StationChoice[];
  routeStops: RouteStop[];
  pickStopMode: boolean;
  routePreviewMeta: { etaSec: number; steps: number; ok: boolean; reason?: string } | null;
  onSetMode: (mode: ControlMode) => void;
  onSetReadyThreshold: (pct: number) => void;
  onSetEstopAll: (stopped: boolean) => void;
  onDriveStep: (robotId: string, dx: number, dy: number) => void;
  onLiftRack: (robotId: string) => void;
  onSetDownRack: (robotId: string) => void;
  onPauseRobot: (robotId: string, paused: boolean) => void;
  onEstopRobot: (robotId: string) => void;
  onResumeEstopRobot: (robotId: string) => void;
  onSendToCharger: (robotId: string) => void;
  onSendRackStorage: (rackId: string) => void;
  onAssignTask: (payload: {
    rackId: string;
    taskType: ManualTaskType;
    robotId: string | null;
    inboundStationId: string | null;
    pickStationId: string | null;
    outboundStationId: string | null;
    priority: PriorityLevel;
    stops?: RouteStop[];
  }) => void;
  onTogglePickStopMode: () => void;
  onAddRouteStop: (stop: RouteStop) => void;
  onMoveRouteStop: (idx: number, dir: 'up' | 'down') => void;
  onRemoveRouteStop: (idx: number) => void;
  onClearRouteStops: () => void;
  onPreviewRoute: (robotId: string, stops: RouteStop[]) => void;
  onRerouteRobot: (robotId: string, gx: number, gy: number) => void;
  onCancelTask: (taskId: string) => void;
  onUndoTask: (taskId: string) => void;
  onRetryTask: (taskId: string) => void;
  onReorderTask: (taskId: string, dir: 'up' | 'down') => void;
}> = ({
  open,
  onToggleOpen,
  snapshot,
  selectedRobotId,
  selectedRackId,
  stations,
  routeStops,
  pickStopMode,
  routePreviewMeta,
  onSetMode,
  onSetReadyThreshold,
  onSetEstopAll,
  onDriveStep,
  onLiftRack,
  onSetDownRack,
  onPauseRobot,
  onEstopRobot,
  onResumeEstopRobot,
  onSendToCharger,
  onSendRackStorage,
  onAssignTask,
  onTogglePickStopMode,
  onAddRouteStop,
  onMoveRouteStop,
  onRemoveRouteStop,
  onClearRouteStops,
  onPreviewRoute,
  onRerouteRobot,
  onCancelTask,
  onUndoTask,
  onRetryTask,
  onReorderTask,
}) => {
  const [subTab, setSubTab] = useState<SubTab>('control');
  const [taskFilter, setTaskFilter] = useState<'all' | 'queued' | 'active' | 'completed' | 'cancelled' | 'failed'>('all');

  // Manual assign form state
  const [formRackId, setFormRackId] = useState('');
  const [formRobotId, setFormRobotId] = useState('');
  const [formType, setFormType] = useState<ManualTaskType>('pick');
  const [formPriority, setFormPriority] = useState<PriorityLevel>('Expedited');
  const [formInbound, setFormInbound] = useState('');
  const [formPick, setFormPick] = useState('');
  const [formOutbound, setFormOutbound] = useState('');
  const [stationPickId, setStationPickId] = useState('');

  const mode = snapshot?.controlMode ?? 'automatic';
  const estopAll = snapshot?.emergencyStopAll ?? false;
  const tasks = snapshot?.managedTasks ?? [];
  const logs = snapshot?.manualActionLog ?? [];

  const filteredTasks = tasks.filter((t) => taskFilter === 'all' || t.status === taskFilter);
  const inboundStations = stations.filter((s) => s.kind === 'inbound');
  const pickStations = stations.filter((s) => s.kind === 'pick');
  const outboundStations = stations.filter((s) => s.kind === 'outbound');

  const activeRackId = formRackId.trim() || selectedRackId || '';
  const activeRobotId = formRobotId.trim() || selectedRobotId || '';

  return (
    <div className="rounded-md border border-[#223047] bg-[#101928]">
      {/* Always-visible compact control bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 text-xs">
        <div className="flex flex-wrap items-center gap-3">
          <button
            onClick={onToggleOpen}
            className="flex items-center gap-1.5 font-semibold text-slate-100 hover:text-sky-300"
          >
            {open ? <ChevronDown className="h-4 w-4" /> : <ChevronUp className="h-4 w-4" />}
            Manual Control &amp; Task Queue
          </button>

          {/* Mode selector */}
          <div className="flex items-center gap-0.5 rounded border border-[#223047] bg-[#0b1320] p-0.5 text-[11px]">
            {(['automatic', 'assisted', 'manual'] as ControlMode[]).map((m) => (
              <button
                key={m}
                onClick={() => onSetMode(m)}
                className={`rounded px-2 py-0.5 capitalize transition-colors ${
                  mode === m
                    ? m === 'manual'
                      ? 'bg-amber-500/25 text-amber-300'
                      : 'bg-sky-500/25 text-sky-300'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                {m}
              </button>
            ))}
          </div>

          <span className="font-mono text-[11px] tabular-nums text-slate-400">
            Tasks: <span className="text-slate-200">{tasks.filter((t) => t.status === 'active' || t.status === 'queued').length}</span> active
          </span>
        </div>

        <div className="flex items-center gap-2">
          <label className="hidden items-center gap-1.5 text-[11px] text-slate-400 sm:flex">
            <span>Dispatch ≥</span>
            <input
              type="number"
              min={10}
              max={100}
              value={snapshot?.readyToDispatchPct ?? 90}
              onChange={(e) => onSetReadyThreshold(Number(e.target.value))}
              className="w-12 rounded border border-[#223047] bg-[#0b1320] px-1.5 py-0.5 font-mono text-[11px] tabular-nums text-slate-100"
            />
            <span>%</span>
          </label>

          <button
            onClick={() => onSetEstopAll(!estopAll)}
            className={`flex items-center gap-1 rounded px-2.5 py-1 text-[11px] font-semibold transition-colors ${
              estopAll
                ? 'bg-emerald-500 text-slate-950 hover:bg-emerald-400'
                : 'bg-red-600/90 text-white hover:bg-red-500'
            }`}
          >
            <OctagonAlert className="h-3.5 w-3.5" />
            {estopAll ? 'Resume All' : 'E-Stop All'}
          </button>
        </div>
      </div>

      {open && (
        <div className="border-t border-[#1d2b40]">
          {/* Sub-tabs */}
          <div className="flex items-center gap-1 border-b border-[#1d2b40] bg-[#0c1420] px-3">
            {(
              [
                ['control', 'Drive & Assign'],
                ['route', `Route Builder (${routeStops.length})`],
                ['tasks', `Task Queue (${tasks.length})`],
                ['log', `Audit Log (${logs.length})`],
              ] as [SubTab, string][]
            ).map(([id, lbl]) => (
              <button
                key={id}
                onClick={() => setSubTab(id)}
                className={`border-b-2 px-3 py-1.5 text-[11px] font-medium transition-colors ${
                  subTab === id
                    ? 'border-sky-400 text-sky-300'
                    : 'border-transparent text-slate-400 hover:text-slate-200'
                }`}
              >
                {lbl}
              </button>
            ))}
          </div>

          <div className="max-h-56 overflow-y-auto p-3 text-xs">
            {/* SUB-TAB 1: Drive & Assign */}
            {subTab === 'control' && (
              <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
                {/* D-Pad & Robot Actions */}
                <div className="flex flex-wrap items-start gap-4 lg:col-span-5">
                  <div>
                    <div className="mb-1.5 text-[11px] text-slate-400">
                      Drive robot: <span className="font-mono text-slate-200">{selectedRobotId ?? 'Select a robot'}</span>
                    </div>
                    <div className="grid grid-cols-3 gap-1">
                      <div />
                      <button
                        disabled={!selectedRobotId}
                        onClick={() => selectedRobotId && onDriveStep(selectedRobotId, 0, -1)}
                        className="flex h-8 w-8 items-center justify-center rounded border border-[#223047] bg-[#0b1320] text-slate-200 hover:bg-[#1c2b44] disabled:opacity-40"
                        title="Up (ArrowUp)"
                      >
                        <ArrowUp className="h-3.5 w-3.5" />
                      </button>
                      <div />
                      <button
                        disabled={!selectedRobotId}
                        onClick={() => selectedRobotId && onDriveStep(selectedRobotId, -1, 0)}
                        className="flex h-8 w-8 items-center justify-center rounded border border-[#223047] bg-[#0b1320] text-slate-200 hover:bg-[#1c2b44] disabled:opacity-40"
                        title="Left (ArrowLeft)"
                      >
                        <ArrowLeft className="h-3.5 w-3.5" />
                      </button>
                      <button
                        disabled={!selectedRobotId}
                        onClick={() => selectedRobotId && onDriveStep(selectedRobotId, 0, 1)}
                        className="flex h-8 w-8 items-center justify-center rounded border border-[#223047] bg-[#0b1320] text-slate-200 hover:bg-[#1c2b44] disabled:opacity-40"
                        title="Down (ArrowDown)"
                      >
                        <ArrowDown className="h-3.5 w-3.5" />
                      </button>
                      <button
                        disabled={!selectedRobotId}
                        onClick={() => selectedRobotId && onDriveStep(selectedRobotId, 1, 0)}
                        className="flex h-8 w-8 items-center justify-center rounded border border-[#223047] bg-[#0b1320] text-slate-200 hover:bg-[#1c2b44] disabled:opacity-40"
                        title="Right (ArrowRight)"
                      >
                        <ArrowRight className="h-3.5 w-3.5" />
                      </button>
                    </div>
                    <div className="mt-1 text-[10px] text-slate-500">Arrow keys drive selected robot</div>
                  </div>

                  <div className="grid grid-cols-2 gap-1.5 text-[11px]">
                    <button
                      disabled={!selectedRobotId}
                      onClick={() => selectedRobotId && onLiftRack(selectedRobotId)}
                      className="rounded border border-[#223047] bg-[#131e30] px-2.5 py-1 text-slate-200 hover:bg-[#1c2b44] disabled:opacity-40"
                    >
                      Lift Rack
                    </button>
                    <button
                      disabled={!selectedRobotId}
                      onClick={() => selectedRobotId && onSetDownRack(selectedRobotId)}
                      className="rounded border border-[#223047] bg-[#131e30] px-2.5 py-1 text-slate-200 hover:bg-[#1c2b44] disabled:opacity-40"
                    >
                      Set Down
                    </button>
                    <button
                      disabled={!selectedRobotId}
                      onClick={() => selectedRobotId && onPauseRobot(selectedRobotId, true)}
                      className="flex items-center justify-center gap-1 rounded border border-[#223047] bg-[#131e30] px-2.5 py-1 text-slate-200 hover:bg-[#1c2b44] disabled:opacity-40"
                    >
                      <Pause className="h-3 w-3" /> Pause
                    </button>
                    <button
                      disabled={!selectedRobotId}
                      onClick={() => selectedRobotId && onPauseRobot(selectedRobotId, false)}
                      className="flex items-center justify-center gap-1 rounded border border-[#223047] bg-[#131e30] px-2.5 py-1 text-slate-200 hover:bg-[#1c2b44] disabled:opacity-40"
                    >
                      <Play className="h-3 w-3" /> Resume
                    </button>
                    <button
                      disabled={!selectedRobotId}
                      onClick={() => selectedRobotId && onSendToCharger(selectedRobotId)}
                      className="flex items-center justify-center gap-1 rounded border border-[#223047] bg-[#131e30] px-2.5 py-1 text-cyan-300 hover:bg-[#1c2b44] disabled:opacity-40"
                    >
                      <BatteryCharging className="h-3 w-3" /> Charge
                    </button>
                    <button
                      disabled={!selectedRackId}
                      onClick={() => selectedRackId && onSendRackStorage(selectedRackId)}
                      className="rounded border border-[#223047] bg-[#131e30] px-2.5 py-1 text-slate-200 hover:bg-[#1c2b44] disabled:opacity-40"
                    >
                      To Storage
                    </button>
                    <button
                      disabled={!selectedRobotId}
                      onClick={() => selectedRobotId && onEstopRobot(selectedRobotId)}
                      className="rounded border border-red-500/40 bg-red-950/50 px-2.5 py-1 text-red-300 hover:bg-red-900/60 disabled:opacity-40"
                    >
                      E-Stop One
                    </button>
                    <button
                      disabled={!selectedRobotId}
                      onClick={() => selectedRobotId && onResumeEstopRobot(selectedRobotId)}
                      className="rounded border border-emerald-500/40 bg-emerald-950/40 px-2.5 py-1 text-emerald-300 hover:bg-emerald-900/50 disabled:opacity-40"
                    >
                      Resume One
                    </button>
                  </div>
                </div>

                {/* Manual Task Assignment Form */}
                <div className="space-y-2 border-t border-[#1d2b40] pt-3 lg:col-span-7 lg:border-t-0 lg:border-l lg:pt-0 lg:pl-4">
                  <div className="text-[11px] font-medium text-slate-300">Assign Task / Override</div>
                  <div className="grid grid-cols-2 gap-2 text-[11px] sm:grid-cols-4">
                    <input
                      value={formRackId}
                      onChange={(e) => setFormRackId(e.target.value)}
                      placeholder={selectedRackId ?? 'Rack (e.g. R-0001)'}
                      className="rounded border border-[#223047] bg-[#0b1320] px-2 py-1 font-mono text-slate-100 placeholder-slate-500"
                    />
                    <input
                      value={formRobotId}
                      onChange={(e) => setFormRobotId(e.target.value)}
                      placeholder={selectedRobotId ?? 'Robot (auto)'}
                      className="rounded border border-[#223047] bg-[#0b1320] px-2 py-1 font-mono text-slate-100 placeholder-slate-500"
                    />
                    <select
                      value={formType}
                      onChange={(e) => setFormType(e.target.value as ManualTaskType)}
                      className="rounded border border-[#223047] bg-[#0b1320] px-2 py-1 text-slate-100"
                    >
                      <option value="pick">Pick (→ storage)</option>
                      <option value="stow">Stow (inbound)</option>
                      <option value="fill_and_ship">Fill &amp; Ship</option>
                      <option value="outbound">Outbound</option>
                      <option value="return_storage">Return Storage</option>
                    </select>
                    <select
                      value={formPriority}
                      onChange={(e) => setFormPriority(e.target.value as PriorityLevel)}
                      className="rounded border border-[#223047] bg-[#0b1320] px-2 py-1 text-slate-100"
                    >
                      <option value="Same-Day">Same-Day</option>
                      <option value="Expedited">Expedited</option>
                      <option value="Standard">Standard</option>
                    </select>
                  </div>
                  <div className="grid grid-cols-1 gap-2 text-[11px] sm:grid-cols-4">
                    <select
                      value={formInbound}
                      onChange={(e) => setFormInbound(e.target.value)}
                      className="rounded border border-[#223047] bg-[#0b1320] px-2 py-1 text-slate-200"
                    >
                      <option value="">Inbound: Auto</option>
                      {inboundStations.map((s) => (
                        <option key={s.id} value={s.id}>{s.id}</option>
                      ))}
                    </select>
                    <select
                      value={formPick}
                      onChange={(e) => setFormPick(e.target.value)}
                      className="rounded border border-[#223047] bg-[#0b1320] px-2 py-1 text-slate-200"
                    >
                      <option value="">Pick: Auto</option>
                      {pickStations.map((s) => (
                        <option key={s.id} value={s.id}>{s.id}</option>
                      ))}
                    </select>
                    <select
                      value={formOutbound}
                      onChange={(e) => setFormOutbound(e.target.value)}
                      className="rounded border border-[#223047] bg-[#0b1320] px-2 py-1 text-slate-200"
                    >
                      <option value="">Outbound: Auto</option>
                      {outboundStations.map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.id} {s.carrier ? `(${s.carrier})` : ''}
                        </option>
                      ))}
                    </select>
                    <button
                      disabled={!activeRackId}
                      onClick={() =>
                        onAssignTask({
                          rackId: activeRackId,
                          taskType: formType,
                          robotId: formRobotId.trim() || null,
                          inboundStationId: formInbound || null,
                          pickStationId: formPick || null,
                          outboundStationId: formOutbound || null,
                          priority: formPriority,
                        })
                      }
                      className="rounded bg-sky-500 px-3 py-1 font-semibold text-slate-950 hover:bg-sky-400 disabled:opacity-40"
                    >
                      Assign Task
                    </button>
                  </div>
                </div>
              </div>
            )}

            {/* SUB-TAB 2: Multi-stop Route Builder */}
            {subTab === 'route' && (
              <div className="space-y-2.5 text-[11px]">
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    onClick={onTogglePickStopMode}
                    className={`flex items-center gap-1.5 rounded border px-2.5 py-1 font-medium transition-colors ${
                      pickStopMode
                        ? 'border-amber-500 bg-amber-500/20 text-amber-200'
                        : 'border-[#223047] bg-[#131e30] text-slate-200 hover:bg-[#1c2b44]'
                    }`}
                  >
                    <Crosshair className="h-3.5 w-3.5" />
                    {pickStopMode ? 'Picking on Floor (click to stop)' : 'Click Floor to Add Stops'}
                  </button>

                  <select
                    value={stationPickId}
                    onChange={(e) => setStationPickId(e.target.value)}
                    className="rounded border border-[#223047] bg-[#0b1320] px-2 py-1 text-slate-200"
                  >
                    <option value="">Quick-add station…</option>
                    {stations.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.id} ({s.kind}{s.carrier ? ` · ${s.carrier}` : ''})
                      </option>
                    ))}
                  </select>
                  <button
                    disabled={!stationPickId}
                    onClick={() => {
                      const st = stations.find((s) => s.id === stationPickId);
                      if (st) {
                        onAddRouteStop({
                          id: `stop-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
                          kind: st.kind,
                          label: st.id,
                          x: st.x,
                          y: st.y,
                          stationId: st.id,
                        });
                      }
                    }}
                    className="rounded border border-[#223047] bg-[#131e30] px-2 py-1 text-slate-200 hover:bg-[#1c2b44] disabled:opacity-40"
                  >
                    Add Stop
                  </button>

                  <button
                    disabled={!activeRobotId || routeStops.length === 0}
                    onClick={() => activeRobotId && onPreviewRoute(activeRobotId, routeStops)}
                    className="flex items-center gap-1 rounded border border-amber-500/50 bg-amber-500/15 px-2.5 py-1 text-amber-200 hover:bg-amber-500/25 disabled:opacity-40"
                  >
                    <Navigation className="h-3 w-3" /> Preview Path &amp; ETA
                  </button>

                  <button
                    disabled={!activeRobotId || routeStops.length === 0}
                    onClick={() => {
                      if (activeRobotId && routeStops.length > 0) {
                        const first = routeStops[0];
                        onRerouteRobot(activeRobotId, first.x, first.y);
                      }
                    }}
                    className="rounded border border-[#223047] bg-[#131e30] px-2.5 py-1 text-sky-300 hover:bg-[#1c2b44] disabled:opacity-40"
                  >
                    Mid-Route Reroute → Stop 1
                  </button>

                  <button
                    disabled={!activeRackId || routeStops.length === 0}
                    onClick={() =>
                      onAssignTask({
                        rackId: activeRackId,
                        taskType: 'multi_stop',
                        robotId: formRobotId.trim() || selectedRobotId || null,
                        inboundStationId: null,
                        pickStationId: null,
                        outboundStationId: null,
                        priority: formPriority,
                        stops: routeStops,
                      })
                    }
                    className="rounded bg-sky-500 px-2.5 py-1 font-semibold text-slate-950 hover:bg-sky-400 disabled:opacity-40"
                  >
                    Dispatch Multi-Stop
                  </button>

                  {routeStops.length > 0 && (
                    <button onClick={onClearRouteStops} className="text-slate-400 hover:text-white">
                      Clear
                    </button>
                  )}
                </div>

                {routePreviewMeta && (
                  <div
                    className={`rounded border px-2.5 py-1 font-mono text-[11px] ${
                      routePreviewMeta.ok
                        ? 'border-amber-500/40 bg-amber-950/30 text-amber-200'
                        : 'border-red-500/40 bg-red-950/30 text-red-200'
                    }`}
                  >
                    {routePreviewMeta.ok
                      ? `Preview: ${routePreviewMeta.steps} cells · ETA ~${fmtDuration(routePreviewMeta.etaSec)}`
                      : routePreviewMeta.reason}
                  </div>
                )}

                {routeStops.length === 0 ? (
                  <div className="text-slate-500">
                    No stops queued. Enable &ldquo;Click Floor to Add Stops&rdquo; or choose a station above.
                  </div>
                ) : (
                  <div className="flex flex-wrap gap-2">
                    {routeStops.map((s, idx) => (
                      <div
                        key={s.id}
                        className="flex items-center gap-1.5 rounded border border-[#223047] bg-[#0b1320] px-2 py-1"
                      >
                        <span className="font-mono text-amber-400">{idx + 1}.</span>
                        <span className="font-mono text-slate-200">{s.label}</span>
                        <button onClick={() => onMoveRouteStop(idx, 'up')} disabled={idx === 0} className="text-slate-400 hover:text-white disabled:opacity-30">
                          <ArrowUp className="h-3 w-3" />
                        </button>
                        <button onClick={() => onMoveRouteStop(idx, 'down')} disabled={idx === routeStops.length - 1} className="text-slate-400 hover:text-white disabled:opacity-30">
                          <ArrowDown className="h-3 w-3" />
                        </button>
                        <button onClick={() => onRemoveRouteStop(idx)} className="text-slate-400 hover:text-red-400">
                          <Trash2 className="h-3 w-3" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* SUB-TAB 3: Task Queue */}
            {subTab === 'tasks' && (
              <div className="space-y-2 text-[11px]">
                <div className="flex items-center gap-1">
                  {(['all', 'queued', 'active', 'completed', 'cancelled', 'failed'] as const).map((st) => (
                    <button
                      key={st}
                      onClick={() => setTaskFilter(st)}
                      className={`rounded border px-2 py-0.5 capitalize ${
                        taskFilter === st
                          ? 'border-sky-500/60 bg-sky-500/15 text-sky-200'
                          : 'border-[#223047] bg-[#0b1320] text-slate-400 hover:text-slate-200'
                      }`}
                    >
                      {st}
                    </button>
                  ))}
                </div>
                {filteredTasks.length === 0 ? (
                  <div className="text-slate-500">No tasks in this view.</div>
                ) : (
                  <table className="w-full text-left">
                    <thead className="border-b border-[#1d2b40] text-[10px] text-slate-400">
                      <tr>
                        <th className="py-1 pr-2">Task</th>
                        <th className="py-1 pr-2">Rack / Robot</th>
                        <th className="py-1 pr-2">Type</th>
                        <th className="py-1 pr-2">Stops / Progress</th>
                        <th className="py-1 pr-2">Status</th>
                        <th className="py-1 pr-2">ETA</th>
                        <th className="py-1 text-right">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#182334] font-mono tabular-nums">
                      {filteredTasks.slice(0, 40).map((t) => (
                        <tr key={t.id} className="hover:bg-[#152236]">
                          <td className="py-1.5 pr-2 text-slate-200">{t.id}</td>
                          <td className="py-1.5 pr-2 text-slate-300">
                            {t.rackId ?? '—'} / {t.robotId ?? 'queued'}
                          </td>
                          <td className="py-1.5 pr-2 font-sans text-slate-300">{t.type.replace(/_/g, ' ')}</td>
                          <td className="py-1.5 pr-2 font-sans text-slate-400">
                            {t.currentStopIdx}/{t.stops.length} · {t.stops.map((s) => s.label).join(' → ')}
                          </td>
                          <td className="py-1.5 pr-2 font-sans capitalize">
                            <span
                              className={
                                t.status === 'active'
                                  ? 'text-sky-300'
                                  : t.status === 'completed'
                                    ? 'text-emerald-400'
                                    : t.status === 'failed'
                                      ? 'text-red-400'
                                      : t.status === 'cancelled'
                                        ? 'text-slate-500'
                                        : 'text-amber-300'
                              }
                            >
                              {t.status}
                            </span>
                          </td>
                          <td className="py-1.5 pr-2 text-slate-300">{fmtDuration(t.etaSec)}</td>
                          <td className="py-1.5 text-right">
                            <div className="inline-flex items-center gap-1 font-sans">
                              <button
                                onClick={() => onReorderTask(t.id, 'up')}
                                className="rounded p-0.5 text-slate-400 hover:bg-[#1e2c42] hover:text-white"
                                title="Move up"
                              >
                                <ArrowUp className="h-3 w-3" />
                              </button>
                              <button
                                onClick={() => onReorderTask(t.id, 'down')}
                                className="rounded p-0.5 text-slate-400 hover:bg-[#1e2c42] hover:text-white"
                                title="Move down"
                              >
                                <ArrowDown className="h-3 w-3" />
                              </button>
                              {t.canUndo && (t.status === 'queued' || t.status === 'active') && (
                                <button
                                  onClick={() => onUndoTask(t.id)}
                                  className="rounded p-0.5 text-amber-300 hover:bg-[#1e2c42]"
                                  title="Undo task (not yet moved)"
                                >
                                  <Undo2 className="h-3 w-3" />
                                </button>
                              )}
                              {(t.status === 'queued' || t.status === 'active') && (
                                <button
                                  onClick={() => onCancelTask(t.id)}
                                  className="rounded p-0.5 text-red-400 hover:bg-[#1e2c42]"
                                  title="Cancel task (returns rack safely)"
                                >
                                  <X className="h-3 w-3" />
                                </button>
                              )}
                              {(t.status === 'cancelled' || t.status === 'failed') && (
                                <button
                                  onClick={() => onRetryTask(t.id)}
                                  className="rounded p-0.5 text-sky-400 hover:bg-[#1e2c42]"
                                  title="Retry task"
                                >
                                  <RotateCcw className="h-3 w-3" />
                                </button>
                              )}
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </div>
            )}

            {/* SUB-TAB 4: Manual Action Audit Log */}
            {subTab === 'log' && (
              <div className="text-[11px]">
                {logs.length === 0 ? (
                  <div className="text-slate-500">No manual actions logged yet.</div>
                ) : (
                  <table className="w-full text-left">
                    <thead className="border-b border-[#1d2b40] text-[10px] text-slate-400">
                      <tr>
                        <th className="py-1 pr-2">Time</th>
                        <th className="py-1 pr-2">Object</th>
                        <th className="py-1 pr-2">Action</th>
                        <th className="py-1 pr-2">Before → After</th>
                        <th className="py-1">Result</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#182334] font-mono tabular-nums">
                      {logs.slice(0, 60).map((entry) => (
                        <tr key={entry.id}>
                          <td className="py-1 pr-2 text-slate-400">{fmtClock(entry.simTimeSec)}</td>
                          <td className="py-1 pr-2 text-slate-200">{entry.objectId}</td>
                          <td className="py-1 pr-2 font-sans text-slate-300">{entry.action}</td>
                          <td className="py-1 pr-2 font-sans text-slate-400">
                            {entry.before} → {entry.after}
                          </td>
                          <td className="py-1 font-sans">
                            {entry.ok ? (
                              <span className="text-emerald-400">OK</span>
                            ) : (
                              <span className="text-red-400">Rejected: {entry.reason}</span>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
