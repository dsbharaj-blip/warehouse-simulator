import React, { useState } from 'react';
import {
  ArrowRightLeft,
  BatteryCharging,
  CheckCircle2,
  OctagonAlert,
  Pause,
  Play,
  Sparkles,
  X,
} from 'lucide-react';
import {
  ManualTaskType,
  PriorityLevel,
  ROBOT_STATE_META,
  RackFillCheckResult,
  RobotState,
  STATION_HEALTH_META,
  STATION_TYPE_META,
  StationHealthState,
  StationKind,
  TaskSuggestion,
} from '../sim/types';
import { StationHealthIcon, StationTypeIcon } from './StationMonitorPanel';
import { fmtClock, fmtDuration } from '../utils/format';

export interface InspectedPayload {
  kind: 'robot' | 'rack' | 'station';
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  data: any;
}

export const InspectorPanel: React.FC<{
  inspected: InspectedPayload | null;
  fillCheck: RackFillCheckResult | null;
  suggestion: TaskSuggestion | null;
  onClose: () => void;
  onInspectRack: (rackId: string) => void;
  onInspectRobot?: (robotId: string) => void;
  onCheckFill?: (rackId: string) => void;
  onSuggestTask?: (rackId: string) => void;
  onAssignTask?: (opts: {
    rackId: string;
    taskType: ManualTaskType;
    robotId?: string | null;
    inboundStationId?: string | null;
    pickStationId?: string | null;
    outboundStationId?: string | null;
    priority?: PriorityLevel;
    partialDispatch?: boolean;
    reason?: string;
  }) => void;
  onCancelTask?: (taskId: string) => void;
  onSetRackHold?: (rackId: string, hold: boolean) => void;
  onSetRackOverride?: (rackId: string, override: boolean) => void;
  onSendRackStorage?: (rackId: string) => void;
  onMoveSectionItem?: (rackId: string, fromIdx: number, toIdx: number, qty: number) => void;
  onSetRobotOverride?: (robotId: string, override: boolean) => void;
  onPauseRobot?: (robotId: string, paused: boolean) => void;
  onEstopRobot?: (robotId: string) => void;
  onResumeEstopRobot?: (robotId: string) => void;
  onSendToCharger?: (robotId: string) => void;
  lastSelectedRackId?: string | null;
  onOpenStation?: (stationId: string) => void;
  onPauseStation?: (stationId: string, paused: boolean) => void;
  onCloseStation?: (stationId: string) => void;
  onSetStationPriority?: (stationId: string, priority: PriorityLevel) => void;
  onSendRackToStation?: (rackId: string, stationId: string) => void;
}> = ({
  inspected,
  fillCheck,
  suggestion,
  onClose,
  onInspectRack,
  onInspectRobot,
  onCheckFill,
  onSuggestTask,
  onAssignTask,
  onCancelTask,
  onSetRackHold,
  onSetRackOverride,
  onSendRackStorage,
  onMoveSectionItem,
  onSetRobotOverride,
  onPauseRobot,
  onEstopRobot,
  onResumeEstopRobot,
  onSendToCharger,
  lastSelectedRackId,
  onOpenStation,
  onPauseStation,
  onCloseStation,
  onSetStationPriority,
  onSendRackToStation,
}) => {
  const [fromIdx, setFromIdx] = useState(0);
  const [toIdx, setToIdx] = useState(1);
  const [moveQty, setMoveQty] = useState(1);
  const [sendRackInput, setSendRackInput] = useState('');

  if (!inspected) {
    return (
      <div className="flex h-full flex-col justify-between rounded-md border border-[#223047] bg-[#101928] p-4">
        <div>
          <h3 className="text-sm font-semibold text-slate-100">Inspector</h3>
          <p className="mt-2 text-xs leading-relaxed text-slate-400">
            Click any robot, rack, or station on the live floor — or pick a rack from Rack Finder — to inspect live state, fill checks, 4 × 4 contents, and task controls.
          </p>
        </div>
        <div className="border-t border-[#1d2b40] pt-3 text-[11px] text-slate-500">
          Empty robots travel underneath stored racks. Carrying robots use one-way travel lanes.
        </div>
      </div>
    );
  }

  return (
    <div className="flex h-full flex-col overflow-hidden rounded-md border border-[#223047] bg-[#101928]">
      <div className="flex items-center justify-between border-b border-[#1d2b40] px-3.5 py-2.5">
        <div className="min-w-0">
          <div className="text-[10px] text-slate-400 capitalize">{inspected.kind} detail</div>
          <div className="truncate font-mono text-sm font-semibold text-slate-100">
            {inspected.data.id}
          </div>
        </div>
        <button
          onClick={onClose}
          className="rounded p-1 text-slate-400 transition-colors hover:bg-[#1e2c42] hover:text-white"
          title="Close inspector"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      <div className="flex-1 space-y-3.5 overflow-y-auto p-3.5 text-xs">
        {inspected.kind === 'robot' && (() => {
          const r = inspected.data;
          const stMeta = ROBOT_STATE_META[r.state as RobotState] ?? ROBOT_STATE_META.idle;
          return (
            <>
              <div className="grid grid-cols-2 gap-2.5 border-b border-[#1d2b40] pb-3">
                <div>
                  <div className="text-[10px] text-slate-400">State</div>
                  <div className="mt-0.5 flex items-center gap-1.5 font-medium text-slate-100">
                    <span
                      className="inline-block h-2 w-2 rounded-full"
                      style={{ backgroundColor: r.emergencyStopped ? '#ef4444' : stMeta.color }}
                    />
                    {r.emergencyStopped ? 'E-STOPPED' : r.paused ? 'Paused' : stMeta.label}
                  </div>
                </div>
                <div>
                  <div className="text-[10px] text-slate-400">Battery</div>
                  <div className="mt-0.5 font-mono tabular-nums text-slate-100">
                    {Number(r.battery).toFixed(1)}%
                  </div>
                </div>
                <div>
                  <div className="text-[10px] text-slate-400">Position</div>
                  <div className="mt-0.5 font-mono tabular-nums text-slate-100">
                    ({r.x}, {r.y})
                  </div>
                </div>
                <div>
                  <div className="text-[10px] text-slate-400">Route Steps Left</div>
                  <div className="mt-0.5 font-mono tabular-nums text-slate-100">
                    {r.routeLength ?? 0}
                  </div>
                </div>
              </div>

              {/* Robot Manual Controls */}
              <div className="space-y-2 border-b border-[#1d2b40] pb-3">
                <div className="flex items-center justify-between text-[11px]">
                  <span className="font-medium text-slate-300">Controls</span>
                  {onSetRobotOverride && (
                    <label className="flex cursor-pointer items-center gap-1.5 text-[10px] text-slate-400">
                      <span>Manual override</span>
                      <input
                        type="checkbox"
                        checked={Boolean(r.manualOverride)}
                        onChange={(e) => onSetRobotOverride(r.id, e.target.checked)}
                        className="h-3 w-3 accent-amber-400"
                      />
                    </label>
                  )}
                </div>
                <div className="grid grid-cols-2 gap-1.5 text-[11px]">
                  {onPauseRobot && (
                    <button
                      onClick={() => onPauseRobot(r.id, !r.paused)}
                      className="flex items-center justify-center gap-1 rounded border border-[#223047] bg-[#131e30] py-1 text-slate-200 hover:bg-[#1c2b44]"
                    >
                      {r.paused ? <Play className="h-3 w-3" /> : <Pause className="h-3 w-3" />}
                      {r.paused ? 'Resume' : 'Pause'}
                    </button>
                  )}
                  {onSendToCharger && (
                    <button
                      onClick={() => onSendToCharger(r.id)}
                      className="flex items-center justify-center gap-1 rounded border border-[#223047] bg-[#131e30] py-1 text-cyan-300 hover:bg-[#1c2b44]"
                    >
                      <BatteryCharging className="h-3 w-3" /> Charge
                    </button>
                  )}
                  {r.emergencyStopped ? (
                    onResumeEstopRobot && (
                      <button
                        onClick={() => onResumeEstopRobot(r.id)}
                        className="col-span-2 flex items-center justify-center gap-1 rounded border border-emerald-500/40 bg-emerald-950/50 py-1 font-medium text-emerald-300 hover:bg-emerald-900/60"
                      >
                        Resume from E-Stop
                      </button>
                    )
                  ) : (
                    onEstopRobot && (
                      <button
                        onClick={() => onEstopRobot(r.id)}
                        className="col-span-2 flex items-center justify-center gap-1 rounded border border-red-500/40 bg-red-950/50 py-1 font-medium text-red-300 hover:bg-red-900/60"
                      >
                        <OctagonAlert className="h-3 w-3" /> Emergency Stop
                      </button>
                    )
                  )}
                </div>
              </div>

              <div className="space-y-2 border-b border-[#1d2b40] pb-3">
                <div className="text-[11px] font-medium text-slate-300">Current Task</div>
                {r.task ? (
                  <div className="space-y-1 font-mono text-[11px] text-slate-300">
                    <div className="flex justify-between">
                      <span className="text-slate-400">Kind</span>
                      <span>{r.task.kind}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-slate-400">Target</span>
                      <span>({r.task.targetX}, {r.task.targetY})</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-slate-400">Priority</span>
                      <span>{r.task.priority}</span>
                    </div>
                    {r.task.stationId && (
                      <div className="flex justify-between">
                        <span className="text-slate-400">Station</span>
                        <span>{r.task.stationId}</span>
                      </div>
                    )}
                    {r.carryingRackId && (
                      <div className="flex items-center justify-between pt-1">
                        <span className="text-slate-400">Carried Rack</span>
                        <button
                          onClick={() => onInspectRack(r.carryingRackId)}
                          className="text-sky-400 underline underline-offset-2 hover:text-sky-300"
                        >
                          {r.carryingRackId}
                        </button>
                      </div>
                    )}
                  </div>
                ) : (
                  <div className="text-slate-500">Idle — awaiting dispatch</div>
                )}
              </div>

              <div className="grid grid-cols-2 gap-2 text-[11px]">
                <div className="flex justify-between text-slate-400">
                  <span>Tasks Done</span>
                  <span className="font-mono tabular-nums text-slate-200">{r.completedTasks}</span>
                </div>
                <div className="flex justify-between text-slate-400">
                  <span>Cells Moved</span>
                  <span className="font-mono tabular-nums text-slate-200">{r.totalCellsMoved}</span>
                </div>
                <div className="flex justify-between text-slate-400">
                  <span>Reroutes</span>
                  <span className="font-mono tabular-nums text-slate-200">{r.reroutes}</span>
                </div>
                <div className="flex justify-between text-slate-400">
                  <span>Stuck Timer</span>
                  <span className="font-mono tabular-nums text-slate-200">{fmtDuration(r.stuckSec)}</span>
                </div>
              </div>
            </>
          );
        })()}

        {inspected.kind === 'rack' && (() => {
          const rk = inspected.data;
          const cap = rk.totalCapacity ?? (rk.kind === 'tote' ? 16 : 384);
          const occ = rk.occupiedSections ?? rk.sections.filter((s: { kind: string }) => s.kind !== 'empty').length;
          const secPct = rk.sectionFillPct ?? Math.round((occ / 16) * 100);
          const unitPct = rk.unitFillPct ?? Math.min(100, Math.round((rk.totalUnits / Math.max(1, cap)) * 100));
          const myFillCheck = fillCheck && fillCheck.rackId === rk.id ? fillCheck : null;
          const mySuggestion = suggestion && suggestion.rackId === rk.id ? suggestion : null;
          const atStation = rk.status === 'at_inbound' || rk.status === 'at_pick' || rk.status === 'at_outbound';

          return (
            <>
              {/* Summary & Two Fill Measures */}
              <div className="grid grid-cols-2 gap-2.5 border-b border-[#1d2b40] pb-3">
                <div>
                  <div className="text-[10px] text-slate-400">Type / Carrier</div>
                  <div className="mt-0.5 capitalize text-slate-100">
                    {rk.kind}{rk.carrier ? ` · ${rk.carrier}` : ''}
                  </div>
                </div>
                <div>
                  <div className="text-[10px] text-slate-400">Status</div>
                  <div className={`mt-0.5 capitalize ${rk.onHold ? 'font-semibold text-amber-300' : 'text-slate-100'}`}>
                    {String(rk.status).replace('_', ' ')}
                  </div>
                </div>
                <div>
                  <div className="text-[10px] text-slate-400">Sections Occupied</div>
                  <div className="mt-0.5 font-mono tabular-nums text-slate-100">
                    {occ} / 16 ({secPct}%)
                  </div>
                </div>
                <div>
                  <div className="text-[10px] text-slate-400">
                    {rk.kind === 'tote' ? 'Totes / Slots' : 'Units / Capacity'}
                  </div>
                  <div className="mt-0.5 font-mono tabular-nums text-slate-100">
                    {rk.totalUnits} / {cap} ({unitPct}%)
                  </div>
                </div>
                <div>
                  <div className="text-[10px] text-slate-400">Location</div>
                  <div className="mt-0.5 font-mono tabular-nums text-slate-200">
                    ({rk.x},{rk.y}) <span className="text-slate-500">home ({rk.homeX},{rk.homeY})</span>
                  </div>
                </div>
                <div>
                  <div className="text-[10px] text-slate-400">Assigned Robot / ETA</div>
                  <div className="mt-0.5 font-mono tabular-nums text-slate-200">
                    {rk.assignedRobot ? (
                      <>
                        <button
                          onClick={() => onInspectRobot?.(rk.assignedRobot.id)}
                          className="text-sky-400 underline underline-offset-2 hover:text-sky-300"
                        >
                          {rk.assignedRobot.id}
                        </button>
                        {rk.etaSec > 0 ? ` · ${fmtDuration(rk.etaSec)}` : ''}
                      </>
                    ) : (
                      <span className="text-slate-500">None</span>
                    )}
                  </div>
                </div>
              </div>

              {/* Active task & Hold/Override controls */}
              <div className="space-y-2 border-b border-[#1d2b40] pb-3 text-[11px]">
                {rk.activeTask && (
                  <div className="flex items-center justify-between rounded border border-sky-500/30 bg-sky-950/30 px-2 py-1.5">
                    <div className="min-w-0">
                      <div className="font-mono text-sky-200">
                        {rk.activeTask.id} · {String(rk.activeTask.type).replace(/_/g, ' ')}
                      </div>
                      <div className="truncate text-[10px] text-slate-400">
                        {rk.activeTask.status} · {rk.activeTask.currentStopIdx}/{rk.activeTask.stops.length} stops
                      </div>
                    </div>
                    {onCancelTask && (
                      <button
                        onClick={() => onCancelTask(rk.activeTask.id)}
                        className="shrink-0 rounded border border-red-500/40 px-2 py-0.5 text-[10px] text-red-300 hover:bg-red-900/40"
                      >
                        Cancel
                      </button>
                    )}
                  </div>
                )}

                <div className="flex flex-wrap items-center justify-between gap-2">
                  {onSetRackHold && (
                    <label className="flex cursor-pointer items-center gap-1.5 text-[10px] text-slate-300">
                      <input
                        type="checkbox"
                        checked={Boolean(rk.onHold)}
                        onChange={(e) => onSetRackHold(rk.id, e.target.checked)}
                        className="h-3 w-3 accent-amber-400"
                      />
                      Hold rack
                    </label>
                  )}
                  {onSetRackOverride && (
                    <label className="flex cursor-pointer items-center gap-1.5 text-[10px] text-slate-300">
                      <input
                        type="checkbox"
                        checked={Boolean(rk.manualOverride)}
                        onChange={(e) => onSetRackOverride(rk.id, e.target.checked)}
                        className="h-3 w-3 accent-sky-400"
                      />
                      Manual override
                    </label>
                  )}
                </div>

                {/* Fill Check & Suggest buttons */}
                <div className="grid grid-cols-2 gap-1.5">
                  {onCheckFill && (
                    <button
                      onClick={() => onCheckFill(rk.id)}
                      className="flex items-center justify-center gap-1 rounded border border-[#223047] bg-[#131e30] py-1 text-slate-200 hover:bg-[#1c2b44]"
                    >
                      <CheckCircle2 className="h-3 w-3 text-sky-400" /> Check Fill
                    </button>
                  )}
                  {onSuggestTask && (
                    <button
                      onClick={() => onSuggestTask(rk.id)}
                      className="flex items-center justify-center gap-1 rounded border border-[#223047] bg-[#131e30] py-1 text-slate-200 hover:bg-[#1c2b44]"
                    >
                      <Sparkles className="h-3 w-3 text-amber-400" /> Suggest
                    </button>
                  )}
                </div>

                {myFillCheck && (
                  <div className="space-y-1.5 rounded border border-[#223047] bg-[#0b1320] p-2 text-[10px]">
                    <div className="flex justify-between text-slate-300">
                      <span>Free sections: <strong className="font-mono">{myFillCheck.freeSections}</strong></span>
                      <span>Free cap: <strong className="font-mono">{myFillCheck.freeUnitCapacity}</strong></span>
                    </div>
                    <div className="text-slate-400">{myFillCheck.reason}</div>
                    {onAssignTask && (
                      <div className="flex flex-wrap gap-1 pt-0.5">
                        {rk.kind === 'tote' && !myFillCheck.meetsThreshold && (
                          <button
                            onClick={() =>
                              onAssignTask({
                                rackId: rk.id,
                                taskType: 'fill_and_ship',
                                pickStationId: myFillCheck.compatiblePickStationId,
                                outboundStationId: myFillCheck.compatibleOutboundStationId,
                                reason: 'Fill and ship underfilled tote rack',
                              })
                            }
                            className="rounded bg-cyan-500 px-2 py-0.5 font-semibold text-slate-950 hover:bg-cyan-400"
                          >
                            Fill &amp; Ship
                          </button>
                        )}
                        {rk.kind === 'tote' && (myFillCheck.meetsThreshold || myFillCheck.canPartialDispatch) && (
                          <button
                            onClick={() =>
                              onAssignTask({
                                rackId: rk.id,
                                taskType: 'outbound',
                                outboundStationId: myFillCheck.compatibleOutboundStationId,
                                partialDispatch: !myFillCheck.meetsThreshold,
                                reason: myFillCheck.meetsThreshold ? 'Dispatch ready tote rack' : 'Partial dispatch — cut-off at risk',
                              })
                            }
                            className="rounded bg-emerald-500 px-2 py-0.5 font-semibold text-slate-950 hover:bg-emerald-400"
                          >
                            {myFillCheck.meetsThreshold ? 'Dispatch Outbound' : 'Dispatch Partly Full'}
                          </button>
                        )}
                        {rk.kind === 'storage' && myFillCheck.hasInboundStow && (
                          <button
                            onClick={() =>
                              onAssignTask({
                                rackId: rk.id,
                                taskType: 'stow',
                                inboundStationId: myFillCheck.compatibleInboundStationId,
                                reason: 'Stow available inbound stock',
                              })
                            }
                            className="rounded bg-sky-500 px-2 py-0.5 font-semibold text-slate-950 hover:bg-sky-400"
                          >
                            Stow at Inbound
                          </button>
                        )}
                        {rk.kind === 'storage' && myFillCheck.hasPickDemand && (
                          <button
                            onClick={() =>
                              onAssignTask({
                                rackId: rk.id,
                                taskType: 'pick',
                                pickStationId: myFillCheck.compatiblePickStationId,
                                reason: 'Pick needed stock (returns to storage)',
                              })
                            }
                            className="rounded bg-violet-500 px-2 py-0.5 font-semibold text-white hover:bg-violet-400"
                          >
                            Pick Needed Stock
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                )}

                {mySuggestion && (
                  <div className={`space-y-1.5 rounded border p-2 text-[10px] ${
                    mySuggestion.ok ? 'border-amber-500/40 bg-amber-950/20' : 'border-slate-600/40 bg-[#0b1320]'
                  }`}>
                    <div className="font-medium text-amber-300">
                      {mySuggestion.ok && mySuggestion.taskType
                        ? `Suggested: ${mySuggestion.taskType.replace(/_/g, ' ')} · ETA ${fmtDuration(mySuggestion.etaSec)}`
                        : 'No compatible work'}
                    </div>
                    <div className="text-slate-300">{mySuggestion.reason}</div>
                    {mySuggestion.ok && mySuggestion.taskType && onAssignTask && (
                      <button
                        onClick={() =>
                          onAssignTask({
                            rackId: rk.id,
                            taskType: mySuggestion.taskType!,
                            robotId: mySuggestion.robotId,
                            inboundStationId: mySuggestion.inboundStationId,
                            pickStationId: mySuggestion.pickStationId,
                            outboundStationId: mySuggestion.outboundStationId,
                            reason: mySuggestion.reason,
                          })
                        }
                        className="rounded bg-amber-400 px-2.5 py-0.5 font-semibold text-slate-950 hover:bg-amber-300"
                      >
                        Accept Suggestion
                      </button>
                    )}
                  </div>
                )}

                {onSendRackStorage && rk.status !== 'stored' && (
                  <button
                    onClick={() => onSendRackStorage(rk.id)}
                    className="w-full rounded border border-[#223047] bg-[#131e30] py-1 text-slate-200 hover:bg-[#1c2b44]"
                  >
                    Return Rack to Storage
                  </button>
                )}
              </div>

              {/* 4 × 4 section grid */}
              <div>
                <div className="mb-2 flex items-center justify-between text-[11px]">
                  <span className="font-medium text-slate-300">4 × 4 Sections</span>
                  <span className="text-slate-400">{rk.priorityHint ?? 'No priority'}</span>
                </div>
                <div className="grid grid-cols-4 gap-1.5">
                  {/* eslint-disable-next-line @typescript-eslint/no-explicit-any */}
                  {rk.sections.map((sec: any) => {
                    const fillVal =
                      sec.kind === 'tote'
                        ? 100
                        : Math.min(100, Math.round((sec.qty / Math.max(1, sec.capacity)) * 100));
                    return (
                      <div
                        key={sec.index}
                        className="rounded border border-[#223047] bg-[#0b1320] p-1.5 text-[9px]"
                        title={
                          sec.kind === 'sku'
                            ? `${sec.skuCode} (${sec.skuName}): ${sec.qty}/${sec.capacity}`
                            : sec.kind === 'tote'
                              ? `Tote ${sec.toteId} · Order ${sec.orderId ?? '—'} · ${sec.carrier ?? ''} · ${sec.priority ?? ''}`
                              : `Empty (${sec.row + 1},${sec.col + 1})`
                        }
                      >
                        <div className="flex justify-between text-slate-500">
                          <span>{sec.index}</span>
                          <span className="font-mono tabular-nums">
                            {sec.kind === 'empty' ? '—' : sec.kind === 'tote' ? 'TOT' : `${sec.qty}/${sec.capacity}`}
                          </span>
                        </div>
                        <div className="mt-0.5 truncate font-mono text-slate-200">
                          {sec.kind === 'sku'
                            ? sec.skuCode
                            : sec.kind === 'tote'
                              ? sec.toteId
                              : 'Empty'}
                        </div>
                        {sec.orderId && (
                          <div className="truncate font-mono text-[8px] text-cyan-300">
                            {sec.orderId}
                          </div>
                        )}
                        {sec.priority && (
                          <div className="flex justify-between text-[8px] text-slate-400">
                            <span className={sec.priority === 'Same-Day' ? 'text-rose-400' : sec.priority === 'Expedited' ? 'text-amber-400' : ''}>
                              {sec.priority === 'Same-Day' ? 'SD' : sec.priority === 'Expedited' ? 'EXP' : 'STD'}
                            </span>
                            {sec.cutoffSec !== null && <span>{fmtDuration(sec.cutoffSec)}</span>}
                          </div>
                        )}
                        <div className="mt-1 h-1 w-full overflow-hidden rounded-xs bg-[#182334]">
                          <div
                            className="h-full"
                            style={{
                              width: `${fillVal}%`,
                              backgroundColor:
                                sec.kind === 'tote'
                                  ? '#06b6d4'
                                  : sec.velocity === 'fast'
                                    ? '#f59e0b'
                                    : '#38bdf8',
                            }}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Section-to-section transfer (station-only safety rule) */}
              {onMoveSectionItem && (
                <div className="space-y-1.5 border-t border-[#1d2b40] pt-3 text-[10px]">
                  <div className="flex items-center justify-between text-slate-300">
                    <span className="flex items-center gap-1 font-medium">
                      <ArrowRightLeft className="h-3 w-3" /> Move Between Sections
                    </span>
                    <span className={atStation ? 'text-emerald-400' : 'text-slate-500'}>
                      {atStation ? 'At station (allowed)' : 'Station required'}
                    </span>
                  </div>
                  <div className="grid grid-cols-4 gap-1">
                    <input
                      type="number"
                      min={0}
                      max={15}
                      value={fromIdx}
                      onChange={(e) => setFromIdx(Number(e.target.value))}
                      className="rounded border border-[#223047] bg-[#0b1320] px-1.5 py-0.5 font-mono text-slate-200"
                      title="From section (0-15)"
                    />
                    <input
                      type="number"
                      min={0}
                      max={15}
                      value={toIdx}
                      onChange={(e) => setToIdx(Number(e.target.value))}
                      className="rounded border border-[#223047] bg-[#0b1320] px-1.5 py-0.5 font-mono text-slate-200"
                      title="To section (0-15)"
                    />
                    <input
                      type="number"
                      min={1}
                      value={moveQty}
                      onChange={(e) => setMoveQty(Number(e.target.value))}
                      className="rounded border border-[#223047] bg-[#0b1320] px-1.5 py-0.5 font-mono text-slate-200"
                      title="Quantity"
                    />
                    <button
                      onClick={() => onMoveSectionItem(rk.id, fromIdx, toIdx, moveQty)}
                      className="rounded border border-[#223047] bg-[#131e30] font-medium text-slate-200 hover:bg-[#1c2b44]"
                    >
                      Move
                    </button>
                  </div>
                </div>
              )}

              {/* Timing & History */}
              <div className="border-t border-[#1d2b40] pt-3 text-[10px]">
                <div className="mb-1 flex justify-between text-slate-400">
                  <span>Completed Trips</span>
                  <span className="font-mono tabular-nums text-slate-200">{rk.tripCount}</span>
                </div>
                {rk.recentTrips?.length > 0 && (
                  <div className="space-y-1">
                    {/* eslint-disable-next-line @typescript-eslint/no-explicit-any */}
                    {rk.recentTrips.slice(0, 5).map((tr: any, idx: number) => (
                      <div key={idx} className="flex justify-between font-mono text-[10px] text-slate-400">
                        <span className="font-sans capitalize text-slate-300">{tr.tripType} · {tr.stationId}</span>
                        <span>{fmtDuration(tr.totalSec)}</span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </>
          );
        })()}

        {inspected.kind === 'station' && (() => {
          const st = inspected.data;
          const kind = (st.kind as StationKind) ?? 'inbound';
          const health = (st.health as StationHealthState) ?? (st.closed ? 'problem' : 'idle');
          const tm = STATION_TYPE_META[kind];
          const hm = STATION_HEALTH_META[health];
          const targetRack = sendRackInput.trim() || lastSelectedRackId || '';
          return (
            <>
              {/* Accessible type + health badges */}
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#1d2b40] pb-2.5">
                <span className={`inline-flex items-center gap-1 rounded border px-2 py-0.5 text-[10px] font-semibold ${tm.bgClass} ${tm.textClass} ${tm.borderClass}`}>
                  <StationTypeIcon kind={kind} className="h-3 w-3" />
                  {tm.label} ({tm.short})
                </span>
                <span
                  className={`inline-flex items-center gap-1 rounded border px-2 py-0.5 text-[10px] font-semibold ${hm.bgClass} ${hm.textClass} ${hm.borderClass}`}
                  title={st.healthReason}
                >
                  <StationHealthIcon health={health} className="h-3 w-3" />
                  {st.healthLabel ?? hm.label}
                </span>
              </div>

              {st.healthReason && (
                <div className="rounded border border-[#223047] bg-[#0b1320] px-2.5 py-1.5 text-[10px] text-slate-300">
                  {st.healthReason}
                </div>
              )}

              {/* Live worker task + progress bar */}
              <div className="space-y-1.5 border-b border-[#1d2b40] pb-3">
                <div className="flex items-center justify-between text-[10px]">
                  <span className="font-medium text-slate-300">Worker Task</span>
                  <span className="capitalize text-slate-400">{String(st.workerState).replace('_', ' ')}</span>
                </div>
                <div className="text-[11px] text-slate-200">{st.workerTaskSummary}</div>
                <div className="flex items-center gap-2">
                  <div className="h-1.5 flex-1 overflow-hidden rounded-xs bg-[#0b1320]">
                    <div
                      className="h-full transition-all"
                      style={{
                        width: `${Math.min(100, st.progressPct ?? 0)}%`,
                        backgroundColor: health === 'problem' ? hm.color : tm.color,
                      }}
                    />
                  </div>
                  <span className="w-8 text-right font-mono text-[10px] tabular-nums text-slate-400">
                    {st.progressPct ?? 0}%
                  </span>
                </div>
              </div>

              {/* Station actions */}
              <div className="space-y-2 border-b border-[#1d2b40] pb-3 text-[10px]">
                <div className="grid grid-cols-3 gap-1.5">
                  {onOpenStation && (
                    <button
                      disabled={!st.closed && !st.paused}
                      onClick={() => onOpenStation(st.id)}
                      className="rounded border border-emerald-500/40 bg-emerald-950/40 py-1 font-medium text-emerald-300 hover:bg-emerald-900/50 disabled:opacity-40"
                    >
                      Open
                    </button>
                  )}
                  {onPauseStation && (
                    <button
                      disabled={Boolean(st.closed)}
                      onClick={() => onPauseStation(st.id, !st.paused)}
                      className="rounded border border-yellow-500/40 bg-yellow-950/40 py-1 font-medium text-yellow-200 hover:bg-yellow-900/50 disabled:opacity-40"
                    >
                      {st.paused ? 'Resume' : 'Pause'}
                    </button>
                  )}
                  {onCloseStation && (
                    <button
                      disabled={Boolean(st.closed)}
                      onClick={() => onCloseStation(st.id)}
                      className="rounded border border-red-500/40 bg-red-950/40 py-1 font-medium text-red-300 hover:bg-red-900/50 disabled:opacity-40"
                    >
                      Close
                    </button>
                  )}
                </div>

                {onSetStationPriority && (
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-slate-400">Priority</span>
                    <select
                      value={st.priority ?? 'Standard'}
                      onChange={(e) => onSetStationPriority(st.id, e.target.value as PriorityLevel)}
                      className="rounded border border-[#223047] bg-[#0b1320] px-2 py-0.5 text-[10px] text-slate-200"
                    >
                      <option value="Same-Day">Same-Day</option>
                      <option value="Expedited">Expedited</option>
                      <option value="Standard">Standard</option>
                    </select>
                  </div>
                )}

                {onSendRackToStation && (
                  <div className="flex items-center gap-1.5">
                    <input
                      value={sendRackInput}
                      onChange={(e) => setSendRackInput(e.target.value)}
                      placeholder={lastSelectedRackId ?? 'Rack ID (e.g. R-0001)'}
                      className="min-w-0 flex-1 rounded border border-[#223047] bg-[#0b1320] px-2 py-1 font-mono text-[10px] text-slate-100 placeholder-slate-500"
                    />
                    <button
                      disabled={!targetRack}
                      onClick={() => onSendRackToStation(targetRack, st.id)}
                      className="shrink-0 rounded bg-sky-500 px-2 py-1 font-semibold text-slate-950 hover:bg-sky-400 disabled:opacity-40"
                    >
                      Send Here
                    </button>
                  </div>
                )}
              </div>

              {/* Common live KPIs */}
              <div className="grid grid-cols-2 gap-2 border-b border-[#1d2b40] pb-3 text-[10px]">
                <div>
                  <div className="text-slate-400">Units / hr</div>
                  <div className="font-mono text-xs tabular-nums text-slate-100">
                    {Math.round(st.unitsPerHour ?? 0)}
                  </div>
                </div>
                <div>
                  <div className="text-slate-400">Utilization</div>
                  <div className="font-mono text-xs tabular-nums text-slate-100">
                    {(st.utilizationPct ?? 0).toFixed(1)}%
                  </div>
                </div>
                <div>
                  <div className="text-slate-400">Avg Handling</div>
                  <div className="font-mono tabular-nums text-slate-200">
                    {fmtDuration(st.avgHandlingSec ?? 0)}
                  </div>
                </div>
                <div>
                  <div className="text-slate-400">Avg Wait</div>
                  <div className="font-mono tabular-nums text-slate-200">
                    {fmtDuration(st.avgWaitSec ?? 0)}
                  </div>
                </div>
                <div>
                  <div className="text-slate-400">Current Rack</div>
                  <div className="font-mono text-slate-200">
                    {st.currentRackId ? (
                      <button onClick={() => onInspectRack(st.currentRackId)} className="text-sky-400 underline underline-offset-2 hover:text-sky-300">
                        {st.currentRackId}
                      </button>
                    ) : 'None'}
                  </div>
                </div>
                <div>
                  <div className="text-slate-400">Queue</div>
                  <div className="font-mono tabular-nums text-slate-200">
                    {st.queueLen ?? st.queueRackIds?.length ?? 0} / {st.queueLimit ?? 4}
                  </div>
                </div>
              </div>

              {/* Inbound-specific metrics */}
              {st.inboundInfo && (
                <div className="space-y-1.5 border-b border-[#1d2b40] pb-3 text-[10px]">
                  <div className="font-medium text-blue-300">Inbound Shipment</div>
                  <div className="grid grid-cols-2 gap-1.5 font-mono tabular-nums">
                    <div className="text-slate-400">ID: <span className="text-slate-200">{st.inboundInfo.shipmentId ?? '—'}</span></div>
                    <div className="text-slate-400">Expected: <span className="text-slate-200">{st.inboundInfo.unitsExpected}</span></div>
                    <div className="text-slate-400">Received: <span className="text-slate-200">{st.inboundInfo.unitsReceived}</span></div>
                    <div className="text-slate-400">Stowed: <span className="text-emerald-300">{st.inboundInfo.unitsStowed}</span></div>
                    <div className="col-span-2 text-slate-400">Remaining: <span className="text-amber-300">{st.inboundInfo.unitsRemaining}</span></div>
                  </div>
                </div>
              )}

              {/* Pick-specific metrics */}
              {st.pickInfo && (
                <div className="space-y-2 border-b border-[#1d2b40] pb-3 text-[10px]">
                  <div className="flex items-center justify-between">
                    <span className="font-medium text-purple-300">Pick Orders ({st.pickInfo.activeOrders.length})</span>
                    <span className="font-mono tabular-nums text-slate-400">
                      {st.pickInfo.itemsPicked} picked · {st.pickInfo.itemsRemaining} left
                    </span>
                  </div>
                  {st.pickInfo.totes?.length > 0 && (
                    <div className="space-y-1">
                      {/* eslint-disable-next-line @typescript-eslint/no-explicit-any */}
                      {st.pickInfo.totes.map((t: any) => (
                        <div key={t.id} className="rounded border border-[#1d2b40] bg-[#0b1320] px-2 py-1">
                          <div className="flex justify-between font-mono text-[10px]">
                            <span className="text-slate-200">{t.id} · {t.orderId}</span>
                            <span className="text-slate-300">{t.totalUnits}/{t.expectedUnits} ({t.fillPct}%)</span>
                          </div>
                          <div className="mt-1 h-1 overflow-hidden rounded-xs bg-[#182334]">
                            <div className="h-full bg-purple-500" style={{ width: `${t.fillPct}%` }} />
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {/* Outbound-specific metrics */}
              {st.outboundInfo && (
                <div className="space-y-1.5 border-b border-[#1d2b40] pb-3 text-[10px]">
                  <div className="flex items-center justify-between">
                    <span className="font-medium text-orange-300">Outbound · {st.outboundInfo.carrier}</span>
                    <span className={`font-semibold uppercase ${
                      st.outboundInfo.projectedStatus === 'on_time'
                        ? 'text-emerald-400'
                        : st.outboundInfo.projectedStatus === 'at_risk'
                          ? 'text-yellow-300'
                          : 'text-red-400'
                    }`}>
                      {String(st.outboundInfo.projectedStatus).replace('_', ' ')}
                    </span>
                  </div>
                  <div className="grid grid-cols-2 gap-1.5 font-mono tabular-nums">
                    <div className="text-slate-400">Truck: <span className="text-slate-200">{st.outboundInfo.truckLabel}</span></div>
                    <div className="text-slate-400">Departs: <span className="text-amber-300">{fmtDuration(st.outboundInfo.departureCountdownSec)}</span></div>
                    <div className="text-slate-400">Expected: <span className="text-slate-200">{st.outboundInfo.totesExpected}</span></div>
                    <div className="text-slate-400">Arrived: <span className="text-slate-200">{st.outboundInfo.totesArrived}</span></div>
                    <div className="text-slate-400">Loaded: <span className="text-emerald-300">{st.outboundInfo.totesLoaded}</span></div>
                    <div className="text-slate-400">Missing: <span className={st.outboundInfo.totesMissing > 0 ? 'text-red-300' : 'text-slate-200'}>{st.outboundInfo.totesMissing}</span></div>
                  </div>
                </div>
              )}

              {/* Queued racks */}
              {st.queueRackIds?.length > 0 && (
                <div>
                  <div className="mb-1 text-[10px] font-medium text-slate-300">Queued Racks</div>
                  <div className="flex flex-wrap gap-1 font-mono text-[10px]">
                    {st.queueRackIds.map((rid: string) => (
                      <button
                        key={rid}
                        onClick={() => onInspectRack(rid)}
                        className="rounded border border-[#223047] bg-[#0b1320] px-2 py-0.5 text-sky-400 hover:bg-[#172336]"
                      >
                        {rid}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {/* Incoming racks with ETA */}
              {st.incomingRacks?.length > 0 && (
                <div>
                  <div className="mb-1 text-[10px] font-medium text-slate-300">
                    Incoming Racks ({st.incomingRacks.length})
                  </div>
                  <div className="space-y-1">
                    {/* eslint-disable-next-line @typescript-eslint/no-explicit-any */}
                    {st.incomingRacks.slice(0, 6).map((inc: any) => (
                      <div key={`${inc.robotId}-${inc.rackId}`} className="flex items-center justify-between rounded border border-[#1d2b40] bg-[#0b1320] px-2 py-1 font-mono text-[10px]">
                        <button onClick={() => onInspectRack(inc.rackId)} className="text-sky-400 hover:underline">
                          {inc.rackId}
                        </button>
                        <button onClick={() => onInspectRobot?.(inc.robotId)} className="text-slate-400 hover:text-slate-200">
                          {inc.robotId}
                        </button>
                        <span className="tabular-nums text-amber-300">ETA {fmtDuration(inc.etaSec)}</span>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Recent station events */}
              {st.recentEvents?.length > 0 && (
                <div className="border-t border-[#1d2b40] pt-2.5">
                  <div className="mb-1 text-[10px] font-medium text-slate-300">Recent Events</div>
                  <div className="space-y-1 text-[10px]">
                    {/* eslint-disable-next-line @typescript-eslint/no-explicit-any */}
                    {st.recentEvents.slice(0, 6).map((ev: any) => (
                      <div key={ev.id} className="text-slate-400">
                        <span className="font-mono text-slate-500">{fmtClock(ev.simTimeSec)}</span>{' '}
                        <span className={ev.level === 'warn' || ev.level === 'error' ? 'text-amber-300' : 'text-slate-300'}>
                          {ev.message}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </>
          );
        })()}
      </div>
    </div>
  );
};
