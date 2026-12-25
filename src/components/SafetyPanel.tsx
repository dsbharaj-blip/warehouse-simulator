import React, { useState } from 'react';
import { Lock, OctagonAlert, RefreshCw, ShieldAlert, ShieldCheck, Unlock } from 'lucide-react';
import { SafetyStateSnapshot, StationMonitorRow } from '../sim/types';
import { fmtClock } from '../utils/format';

type ConfirmTarget =
  | { kind: 'zone'; id: string; label: string }
  | { kind: 'station'; id: string; label: string }
  | { kind: 'robot'; id: string; label: string }
  | null;

export const SafetyPanel: React.FC<{
  safety: SafetyStateSnapshot | null;
  stations: StationMonitorRow[];
  onRefresh: () => void;
  onAddZone: (name: string, x1: number, y1: number, x2: number, y2: number, reason: string) => void;
  onRemoveZone: (zoneId: string, confirmed: boolean) => void;
  onLockStation: (stationId: string, reason: string) => void;
  onUnlockStation: (stationId: string, confirmed: boolean) => void;
  onStopRobot: (robotId: string, reason: string) => void;
  onRestartRobot: (robotId: string, confirmed: boolean) => void;
  onEmergencyStopAll: (stopped: boolean) => void;
}> = ({
  safety,
  stations,
  onRefresh,
  onAddZone,
  onRemoveZone,
  onLockStation,
  onUnlockStation,
  onStopRobot,
  onRestartRobot,
  onEmergencyStopAll,
}) => {
  const [zoneName, setZoneName] = useState('Maintenance Aisle');
  const [x1, setX1] = useState(60);
  const [y1, setY1] = useState(40);
  const [x2, setX2] = useState(70);
  const [y2, setY2] = useState(46);
  const [zoneReason, setZoneReason] = useState('Spill / floor inspection');

  const [stationId, setStationId] = useState(stations[0]?.id ?? 'PK-01');
  const [stationReason, setStationReason] = useState('Scheduled LOTO maintenance');

  const [robotId, setRobotId] = useState('RB-0001');
  const [robotReason, setRobotReason] = useState('Drive fault / obstacle alarm');

  const [confirmTarget, setConfirmTarget] = useState<ConfirmTarget>(null);

  const activeZones = (safety?.zones ?? []).filter((z) => z.active);
  const lockedStations = safety?.lockedStationIds ?? [];
  const stoppedRobots = safety?.stoppedRobotIds ?? [];

  const handleConfirm = () => {
    if (!confirmTarget) return;
    if (confirmTarget.kind === 'zone') onRemoveZone(confirmTarget.id, true);
    else if (confirmTarget.kind === 'station') onUnlockStation(confirmTarget.id, true);
    else if (confirmTarget.kind === 'robot') onRestartRobot(confirmTarget.id, true);
    setConfirmTarget(null);
  };

  return (
    <div className="space-y-5">
      {/* Header bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-[#223047] bg-[#101928] px-4 py-3">
        <div className="flex items-center gap-2.5">
          {safety?.emergencyStopAll ? (
            <OctagonAlert className="h-5 w-5 text-red-400" />
          ) : (
            <ShieldCheck className="h-5 w-5 text-emerald-400" />
          )}
          <div>
            <h2 className="text-sm font-semibold text-slate-100">Safety Controls &amp; Incident Log</h2>
            <p className="text-xs text-slate-400">
              {activeZones.length} restricted zone(s) · {lockedStations.length} locked station(s) · {stoppedRobots.length} stopped robot(s). Locks reject both manual and automatic commands.
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <button
            onClick={onRefresh}
            className="flex items-center gap-1 rounded border border-[#223047] bg-[#152236] px-3 py-1.5 text-xs text-slate-200 hover:bg-[#1d2e48]"
          >
            <RefreshCw className="h-3.5 w-3.5" /> Refresh
          </button>
          <button
            onClick={() => onEmergencyStopAll(!(safety?.emergencyStopAll ?? false))}
            className={`rounded px-3.5 py-1.5 text-xs font-semibold ${
              safety?.emergencyStopAll
                ? 'bg-emerald-500 text-slate-950 hover:bg-emerald-400'
                : 'bg-red-600 text-white hover:bg-red-500'
            }`}
          >
            {safety?.emergencyStopAll ? 'Resume All Robots' : 'E-Stop All Robots'}
          </button>
        </div>
      </div>

      {/* Explicit Confirmation Banner */}
      {confirmTarget && (
        <div
          className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-amber-500/60 bg-amber-950/50 px-4 py-3 text-xs text-amber-100"
          role="alertdialog"
          aria-label="Confirm safety lock release"
        >
          <div>
            <span className="font-semibold">Explicit confirmation required:</span> Are you sure the hazard is cleared and you want to release <strong>{confirmTarget.label}</strong>?
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={() => setConfirmTarget(null)}
              className="rounded border border-amber-400/40 px-3 py-1 text-amber-200 hover:bg-amber-900/40"
            >
              Cancel
            </button>
            <button
              onClick={handleConfirm}
              className="rounded bg-amber-400 px-3 py-1 font-semibold text-slate-950 hover:bg-amber-300"
            >
              Confirm Release / Restart
            </button>
          </div>
        </div>
      )}

      {/* 3 Control Columns */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        {/* Restricted Zones */}
        <div className="space-y-3 rounded-md border border-[#223047] bg-[#101928] p-4">
          <h3 className="flex items-center gap-1.5 text-sm font-semibold text-slate-100">
            <ShieldAlert className="h-4 w-4 text-amber-400" /> Restricted Zones
          </h3>
          <div className="space-y-2 text-xs">
            <input
              value={zoneName}
              onChange={(e) => setZoneName(e.target.value)}
              placeholder="Zone name"
              className="w-full rounded border border-[#223047] bg-[#0b1320] px-2.5 py-1.5 text-slate-100"
            />
            <div className="grid grid-cols-4 gap-1.5 font-mono">
              <label className="text-[10px] text-slate-400">
                X1
                <input type="number" value={x1} onChange={(e) => setX1(Number(e.target.value))} className="mt-0.5 w-full rounded border border-[#223047] bg-[#0b1320] px-1.5 py-1 text-slate-100" />
              </label>
              <label className="text-[10px] text-slate-400">
                Y1
                <input type="number" value={y1} onChange={(e) => setY1(Number(e.target.value))} className="mt-0.5 w-full rounded border border-[#223047] bg-[#0b1320] px-1.5 py-1 text-slate-100" />
              </label>
              <label className="text-[10px] text-slate-400">
                X2
                <input type="number" value={x2} onChange={(e) => setX2(Number(e.target.value))} className="mt-0.5 w-full rounded border border-[#223047] bg-[#0b1320] px-1.5 py-1 text-slate-100" />
              </label>
              <label className="text-[10px] text-slate-400">
                Y2
                <input type="number" value={y2} onChange={(e) => setY2(Number(e.target.value))} className="mt-0.5 w-full rounded border border-[#223047] bg-[#0b1320] px-1.5 py-1 text-slate-100" />
              </label>
            </div>
            <input
              value={zoneReason}
              onChange={(e) => setZoneReason(e.target.value)}
              placeholder="Reason"
              className="w-full rounded border border-[#223047] bg-[#0b1320] px-2.5 py-1.5 text-slate-100"
            />
            <button
              onClick={() => onAddZone(zoneName, x1, y1, x2, y2, zoneReason)}
              className="w-full rounded bg-amber-500 px-3 py-1.5 font-semibold text-slate-950 hover:bg-amber-400"
            >
              Create Restricted Zone
            </button>
          </div>
          <div className="space-y-1.5 border-t border-[#1d2b40] pt-2 text-xs">
            {activeZones.length === 0 ? (
              <div className="text-slate-500">No active restricted zones.</div>
            ) : (
              activeZones.map((z) => (
                <div key={z.id} className="flex items-center justify-between gap-2 rounded border border-[#223047] bg-[#0b1320] px-2.5 py-1.5">
                  <div className="min-w-0">
                    <div className="truncate font-medium text-slate-200">{z.id}: {z.name}</div>
                    <div className="font-mono text-[10px] text-slate-400">({z.x1},{z.y1})–({z.x2},{z.y2})</div>
                  </div>
                  <button
                    onClick={() => setConfirmTarget({ kind: 'zone', id: z.id, label: `${z.id} (${z.name})` })}
                    className="shrink-0 rounded border border-amber-500/50 px-2 py-0.5 text-[11px] text-amber-300 hover:bg-amber-500/15"
                  >
                    Clear…
                  </button>
                </div>
              ))
            )}
          </div>
        </div>

        {/* Station Lockout */}
        <div className="space-y-3 rounded-md border border-[#223047] bg-[#101928] p-4">
          <h3 className="flex items-center gap-1.5 text-sm font-semibold text-slate-100">
            <Lock className="h-4 w-4 text-red-400" /> Station Lockout (LOTO)
          </h3>
          <div className="space-y-2 text-xs">
            <select
              value={stationId}
              onChange={(e) => setStationId(e.target.value)}
              className="w-full rounded border border-[#223047] bg-[#0b1320] px-2.5 py-1.5 text-slate-100"
            >
              {stations.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.id} ({s.kind})
                </option>
              ))}
            </select>
            <input
              value={stationReason}
              onChange={(e) => setStationReason(e.target.value)}
              placeholder="Lockout reason"
              className="w-full rounded border border-[#223047] bg-[#0b1320] px-2.5 py-1.5 text-slate-100"
            />
            <button
              onClick={() => onLockStation(stationId, stationReason)}
              className="w-full rounded bg-red-600 px-3 py-1.5 font-semibold text-white hover:bg-red-500"
            >
              Lock Out &amp; Reroute Station
            </button>
          </div>
          <div className="space-y-1.5 border-t border-[#1d2b40] pt-2 text-xs">
            {lockedStations.length === 0 ? (
              <div className="text-slate-500">No stations locked out.</div>
            ) : (
              lockedStations.map((sid) => (
                <div key={sid} className="flex items-center justify-between gap-2 rounded border border-red-500/40 bg-[#0b1320] px-2.5 py-1.5">
                  <span className="font-mono text-red-300">{sid} — LOCKED</span>
                  <button
                    onClick={() => setConfirmTarget({ kind: 'station', id: sid, label: `station lockout ${sid}` })}
                    className="flex items-center gap-1 rounded border border-emerald-500/50 px-2 py-0.5 text-[11px] text-emerald-300 hover:bg-emerald-500/15"
                  >
                    <Unlock className="h-3 w-3" /> Unlock…
                  </button>
                </div>
              ))
            )}
          </div>
        </div>

        {/* Faulty Robot Stop */}
        <div className="space-y-3 rounded-md border border-[#223047] bg-[#101928] p-4">
          <h3 className="flex items-center gap-1.5 text-sm font-semibold text-slate-100">
            <OctagonAlert className="h-4 w-4 text-orange-400" /> Faulty Robot Stop
          </h3>
          <div className="space-y-2 text-xs">
            <input
              value={robotId}
              onChange={(e) => setRobotId(e.target.value.toUpperCase())}
              placeholder="Robot ID (e.g. RB-0001)"
              className="w-full rounded border border-[#223047] bg-[#0b1320] px-2.5 py-1.5 font-mono text-slate-100"
            />
            <input
              value={robotReason}
              onChange={(e) => setRobotReason(e.target.value)}
              placeholder="Fault description"
              className="w-full rounded border border-[#223047] bg-[#0b1320] px-2.5 py-1.5 text-slate-100"
            />
            <button
              onClick={() => onStopRobot(robotId, robotReason)}
              className="w-full rounded bg-orange-600 px-3 py-1.5 font-semibold text-white hover:bg-orange-500"
            >
              Stop Robot &amp; Release Task
            </button>
          </div>
          <div className="max-h-36 space-y-1.5 overflow-y-auto border-t border-[#1d2b40] pt-2 text-xs">
            {stoppedRobots.length === 0 ? (
              <div className="text-slate-500">No stopped/faulted robots.</div>
            ) : (
              stoppedRobots.slice(0, 20).map((rid) => (
                <div key={rid} className="flex items-center justify-between gap-2 rounded border border-orange-500/40 bg-[#0b1320] px-2.5 py-1.5">
                  <span className="font-mono text-orange-300">{rid}</span>
                  <button
                    onClick={() => setConfirmTarget({ kind: 'robot', id: rid, label: `stopped robot ${rid}` })}
                    className="rounded border border-emerald-500/50 px-2 py-0.5 text-[11px] text-emerald-300 hover:bg-emerald-500/15"
                  >
                    Restart…
                  </button>
                </div>
              ))
            )}
          </div>
        </div>
      </div>

      {/* Incident Log */}
      <div className="overflow-hidden rounded-md border border-[#223047] bg-[#101928]">
        <div className="border-b border-[#1d2b40] px-4 py-2.5 text-sm font-semibold text-slate-100">
          Safety Incident Log ({safety?.incidents.length ?? 0})
        </div>
        <div className="max-h-80 overflow-auto">
          <table className="w-full border-collapse text-left text-xs">
            <thead className="sticky top-0 bg-[#131e30] text-[11px] text-slate-400">
              <tr>
                <th className="px-3 py-2">Time</th>
                <th className="px-3 py-2">Type</th>
                <th className="px-3 py-2">Target</th>
                <th className="px-3 py-2">Cause</th>
                <th className="px-3 py-2">Action</th>
                <th className="px-3 py-2">Resolution</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#1b273a]">
              {(safety?.incidents ?? []).map((inc) => (
                <tr key={inc.id} className="hover:bg-[#152135]">
                  <td className="px-3 py-2 font-mono tabular-nums text-slate-400 whitespace-nowrap">
                    {fmtClock(inc.simTimeSec)}
                  </td>
                  <td className="px-3 py-2 whitespace-nowrap font-medium text-slate-200">
                    {inc.kind.replace('_', ' ')}
                  </td>
                  <td className="px-3 py-2 font-mono text-sky-300">{inc.targetId}</td>
                  <td className="px-3 py-2 text-slate-300">{inc.cause}</td>
                  <td className="px-3 py-2 text-slate-300">{inc.action}</td>
                  <td className={`px-3 py-2 ${inc.active ? 'text-amber-300 font-medium' : 'text-emerald-400'}`}>
                    {inc.resolution}
                  </td>
                </tr>
              ))}
              {(safety?.incidents.length ?? 0) === 0 && (
                <tr>
                  <td colSpan={6} className="px-4 py-6 text-center text-slate-500">
                    No safety incidents recorded in this session.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
