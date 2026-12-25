import React, { useEffect, useRef, useState } from 'react';
import {
  CELL_CHARGER,
  CELL_DOCK,
  CELL_QUEUE,
  CELL_STATION,
  CELL_STORAGE,
  CELL_WALL,
  DIR_E,
  DIR_N,
  DIR_S,
  DIR_W,
} from '../sim/map';
import {
  CompactFloorSnapshot,
  ROBOT_STATES,
  ROBOT_STATE_META,
  RouteStop,
  STATION_HEALTH_META,
  STATION_TYPE_META,
} from '../sim/types';
import { Maximize2, Minus, Plus } from 'lucide-react';

export interface MapMetaPayload {
  width: number;
  height: number;
  cellType: Uint8Array;
  laneDir: Uint8Array;
  stations: {
    id: string;
    kind: 'inbound' | 'pick' | 'outbound';
    x: number;
    y: number;
    queueCells: number[];
    carrier?: string;
  }[];
  chargerCells: number[];
  dockDoorCells: number[];
}

export interface FloorLayers {
  heatmap: boolean;
  routes: boolean;
  priority: boolean;
  lanes: boolean;
}

const STATE_COLORS = ROBOT_STATES.map((s) => ROBOT_STATE_META[s].color);

export const FloorCanvas: React.FC<{
  mapMeta: MapMetaPayload | null;
  snapshotRef: React.MutableRefObject<CompactFloorSnapshot | null>;
  layers: FloorLayers;
  selectedEntity: { kind: 'robot' | 'rack' | 'station'; id: string } | null;
  onSelectEntity: (sel: { kind: 'robot' | 'rack' | 'station'; id: string } | null) => void;
  onFpsSample: (fps: number) => void;
  focusTarget?: { x: number; y: number; seq: number } | null;
  pickStopMode?: boolean;
  onPickStop?: (stop: RouteStop) => void;
}> = ({
  mapMeta,
  snapshotRef,
  layers,
  selectedEntity,
  onSelectEntity,
  onFpsSample,
  focusTarget,
  pickStopMode = false,
  onPickStop,
}) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const offscreenFloorRef = useRef<HTMLCanvasElement | null>(null);

  // Camera state held in refs for zero-latency 60fps pan/zoom
  const camRef = useRef({ x: 80, y: 50, zoom: 7.5 });
  const dragRef = useRef<{ active: boolean; startX: number; startY: number; camX: number; camY: number; moved: boolean }>({
    active: false,
    startX: 0,
    startY: 0,
    camX: 0,
    camY: 0,
    moved: false,
  });

  const [zoomDisplay, setZoomDisplay] = useState(100);
  const baseZoomRef = useRef(7.5);

  const fitFloor = () => {
    const el = containerRef.current;
    if (!el || !mapMeta) return;
    const cw = el.clientWidth;
    const ch = el.clientHeight;
    if (cw <= 0 || ch <= 0) return;
    const z = Math.min(cw / (mapMeta.width + 2), ch / (mapMeta.height + 2));
    baseZoomRef.current = z;
    camRef.current = { x: mapMeta.width / 2, y: mapMeta.height / 2, zoom: z };
    setZoomDisplay(100);
  };

  // Center camera on requested rack/robot whenever focusTarget.seq increments
  useEffect(() => {
    if (!focusTarget || !mapMeta) return;
    const targetZoom = Math.min(22, Math.max(camRef.current.zoom, baseZoomRef.current * 2.2));
    camRef.current = { x: focusTarget.x + 0.5, y: focusTarget.y + 0.5, zoom: targetZoom };
    setZoomDisplay(Math.round((targetZoom / Math.max(0.01, baseZoomRef.current)) * 100));
  }, [focusTarget, mapMeta]);

  // Pre-render static floor map to offscreen canvas for fast blitting
  useEffect(() => {
    if (!mapMeta) return;
    const scale = 8;
    const off = document.createElement('canvas');
    off.width = mapMeta.width * scale;
    off.height = mapMeta.height * scale;
    const ctx = off.getContext('2d');
    if (!ctx) return;

    ctx.fillStyle = '#0d1522';
    ctx.fillRect(0, 0, off.width, off.height);

    const w = mapMeta.width;
    const h = mapMeta.height;
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const idx = y * w + x;
        const t = mapMeta.cellType[idx];
        const px = x * scale;
        const py = y * scale;
        if (t === CELL_WALL) {
          ctx.fillStyle = '#1d293c';
          ctx.fillRect(px, py, scale, scale);
        } else if (t === CELL_STORAGE) {
          ctx.fillStyle = '#141f31';
          ctx.fillRect(px, py, scale, scale);
          ctx.strokeStyle = '#1d2c44';
          ctx.lineWidth = 0.5;
          ctx.strokeRect(px + 0.5, py + 0.5, scale - 1, scale - 1);
        } else if (t === CELL_QUEUE) {
          ctx.fillStyle = '#1c2638';
          ctx.fillRect(px, py, scale, scale);
        } else if (t === CELL_STATION) {
          ctx.fillStyle = '#243550';
          ctx.fillRect(px, py, scale, scale);
        } else if (t === CELL_CHARGER) {
          ctx.fillStyle = '#0e2d38';
          ctx.fillRect(px, py, scale, scale);
          ctx.fillStyle = '#06b6d4';
          ctx.fillRect(px + 2, py + 2, scale - 4, scale - 4);
        } else if (t === CELL_DOCK) {
          ctx.fillStyle = '#334155';
          ctx.fillRect(px, py, scale, scale);
        }
      }
    }

    // Subtle zone labels baked into crisp floor layer
    ctx.font = 'bold 14px "Plus Jakarta Sans", sans-serif';
    ctx.fillStyle = 'rgba(148, 163, 184, 0.5)';
    ctx.fillText('INBOUND', 5 * scale, 5.2 * scale);
    ctx.fillText('STORAGE FIELD', 62 * scale, 5.2 * scale);
    ctx.fillText('PICK STATIONS', 128 * scale, 5.2 * scale);
    ctx.fillText('OUTBOUND', 148 * scale, 5.2 * scale);

    offscreenFloorRef.current = off;
    fitFloor();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mapMeta]);

  // Resize observer (deferred via rAF to avoid ResizeObserver loop notifications)
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    let resizeRaf = 0;

    const applySize = () => {
      resizeRaf = 0;
      const canvas = canvasRef.current;
      if (!canvas) return;
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      const nextW = Math.max(1, Math.floor(el.clientWidth * dpr));
      const nextH = Math.max(1, Math.floor(el.clientHeight * dpr));
      if (canvas.width !== nextW) canvas.width = nextW;
      if (canvas.height !== nextH) canvas.height = nextH;
      if (baseZoomRef.current === 7.5 && mapMeta) {
        fitFloor();
      }
    };

    const ro = new ResizeObserver(() => {
      if (resizeRaf === 0) {
        resizeRaf = requestAnimationFrame(applySize);
      }
    });
    ro.observe(el);
    applySize();

    return () => {
      ro.disconnect();
      if (resizeRaf !== 0) cancelAnimationFrame(resizeRaf);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mapMeta]);

  // Main animation loop (60fps target, decoupled from simulation Web Worker)
  useEffect(() => {
    let raf = 0;
    let frames = 0;
    let lastFpsTs = performance.now();
    let lastSnapTick = -1;
    let snapArrivalTs = performance.now();

    const render = (now: number) => {
      raf = requestAnimationFrame(render);
      frames++;
      if (now - lastFpsTs >= 1000) {
        onFpsSample(Math.round((frames * 1000) / (now - lastFpsTs)));
        frames = 0;
        lastFpsTs = now;
      }

      const canvas = canvasRef.current;
      const el = containerRef.current;
      const floor = offscreenFloorRef.current;
      if (!canvas || !el || !floor || !mapMeta) return;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      const dpr = Math.min(2, window.devicePixelRatio || 1);
      const vw = canvas.width / dpr;
      const vh = canvas.height / dpr;

      ctx.save();
      ctx.scale(dpr, dpr);
      ctx.fillStyle = '#090f18';
      ctx.fillRect(0, 0, vw, vh);

      const cam = camRef.current;
      const z = cam.zoom;
      const ox = vw / 2 - cam.x * z;
      const oy = vh / 2 - cam.y * z;

      ctx.translate(ox, oy);
      ctx.imageSmoothingEnabled = z < 4;
      ctx.drawImage(floor, 0, 0, mapMeta.width * z, mapMeta.height * z);

      // Optional one-way lane direction arrows (drawn when zoomed in enough or toggled)
      if (layers.lanes && z >= 4.2) {
        ctx.strokeStyle = 'rgba(56, 189, 248, 0.22)';
        ctx.lineWidth = Math.max(0.8, z * 0.08);
        const w = mapMeta.width;
        const h = mapMeta.height;
        const minX = Math.max(0, Math.floor(-ox / z));
        const maxX = Math.min(w - 1, Math.ceil((vw - ox) / z));
        const minY = Math.max(0, Math.floor(-oy / z));
        const maxY = Math.min(h - 1, Math.ceil((vh - oy) / z));
        ctx.beginPath();
        for (let y = minY; y <= maxY; y += 1) {
          for (let x = minX; x <= maxX; x += 2) {
            const d = mapMeta.laneDir[y * w + x];
            if (d === 0 || d === 5) continue;
            const cx = (x + 0.5) * z;
            const cy = (y + 0.5) * z;
            const s = z * 0.22;
            if (d === DIR_E) {
              ctx.moveTo(cx - s, cy - s * 0.6);
              ctx.lineTo(cx + s, cy);
              ctx.lineTo(cx - s, cy + s * 0.6);
            } else if (d === DIR_W) {
              ctx.moveTo(cx + s, cy - s * 0.6);
              ctx.lineTo(cx - s, cy);
              ctx.lineTo(cx + s, cy + s * 0.6);
            } else if (d === DIR_N) {
              ctx.moveTo(cx - s * 0.6, cy + s);
              ctx.lineTo(cx, cy - s);
              ctx.lineTo(cx + s * 0.6, cy + s);
            } else if (d === DIR_S) {
              ctx.moveTo(cx - s * 0.6, cy - s);
              ctx.lineTo(cx, cy + s);
              ctx.lineTo(cx + s * 0.6, cy - s);
            }
          }
        }
        ctx.stroke();
      }

      const snap = snapshotRef.current;
      if (snap) {
        if (snap.tickCount !== lastSnapTick) {
          lastSnapTick = snap.tickCount;
          snapArrivalTs = now;
        }
        const alpha = Math.min(1, (now - snapArrivalTs) / 55);

        // Congestion heatmap layer
        if (layers.heatmap) {
          const w = snap.width;
          const h = snap.height;
          for (let y = 0; y < h; y++) {
            for (let x = 0; x < w; x++) {
              const v = snap.heatmap[y * w + x];
              if (v < 2) continue;
              const intensity = Math.min(1, v / 28);
              ctx.fillStyle =
                intensity > 0.65
                  ? `rgba(239, 68, 68, ${0.18 + intensity * 0.38})`
                  : intensity > 0.35
                    ? `rgba(245, 158, 11, ${0.15 + intensity * 0.28})`
                    : `rgba(56, 189, 248, ${0.1 + intensity * 0.2})`;
              ctx.fillRect(x * z, y * z, z, z);
            }
          }
        }

        // Blocked aisle markers (operational blocks)
        ctx.fillStyle = 'rgba(239, 68, 68, 0.72)';
        for (let i = 0; i < snap.blockedCells.length; i++) {
          if (snap.blockedCells[i] === 1 && (!snap.restrictedCells || snap.restrictedCells[i] !== 1)) {
            const bx = (i % snap.width) * z;
            const by = Math.floor(i / snap.width) * z;
            ctx.fillRect(bx, by, z, z);
          }
        }

        // Safety restricted zones (distinct amber-red cross-hatched look)
        if (snap.restrictedCells) {
          for (let i = 0; i < snap.restrictedCells.length; i++) {
            if (snap.restrictedCells[i] === 1) {
              const bx = (i % snap.width) * z;
              const by = Math.floor(i / snap.width) * z;
              ctx.fillStyle = 'rgba(220, 38, 38, 0.42)';
              ctx.fillRect(bx, by, z, z);
              ctx.strokeStyle = 'rgba(251, 191, 36, 0.85)';
              ctx.lineWidth = Math.max(0.6, z * 0.12);
              ctx.beginPath();
              ctx.moveTo(bx, by + z);
              ctx.lineTo(bx + z, by);
              ctx.stroke();
            }
          }
        }

        // Stations: consistent type color (Inbound=blue, Pick=purple, Outbound=orange) + separate health ring/badge
        const HEALTH_COLORS = [
          STATION_HEALTH_META.idle.color,
          STATION_HEALTH_META.running.color,
          STATION_HEALTH_META.busy.color,
          STATION_HEALTH_META.problem.color,
        ];
        for (let i = 0; i < mapMeta.stations.length; i++) {
          const st = mapMeta.stations[i];
          const typeColor = STATION_TYPE_META[st.kind].color;
          const hIdx = snap.stationHealth ? snap.stationHealth[i] : 0;
          const healthColor = HEALTH_COLORS[hIdx] ?? HEALTH_COLORS[0];
          const sx = st.x * z;
          const sy = st.y * z;
          const sw = Math.max(3, z);

          // Type fill
          ctx.fillStyle = typeColor;
          ctx.fillRect(sx + 0.3, sy + 0.3, Math.max(2.4, sw - 0.6), Math.max(2.4, sw - 0.6));

          // Health border outline (distinct badge from type color)
          ctx.strokeStyle = healthColor;
          ctx.lineWidth = Math.max(1.2, z * 0.2);
          ctx.strokeRect(sx + 0.2, sy + 0.2, Math.max(2.6, sw - 0.4), Math.max(2.6, sw - 0.4));

          // Corner health dot when large enough
          if (z >= 6) {
            ctx.fillStyle = healthColor;
            ctx.beginPath();
            ctx.arc(sx + sw - z * 0.12, sy + z * 0.12, Math.max(1.5, z * 0.18), 0, Math.PI * 2);
            ctx.fill();
          }

          // Label paired with color for accessibility when zoomed in
          if (z >= 9) {
            ctx.font = `600 ${Math.max(8, Math.min(12, z * 0.65))}px "IBM Plex Mono", monospace`;
            ctx.fillStyle = '#f8fafc';
            ctx.fillText(st.id, sx + sw + 2, sy + sw * 0.72);
          }

          // Selected / highlighted station beacon
          if (
            (selectedEntity?.kind === 'station' && selectedEntity.id === st.id) ||
            snap.highlightedStationIndex === i
          ) {
            ctx.strokeStyle = '#fef08a';
            ctx.lineWidth = Math.max(2, z * 0.28);
            ctx.strokeRect(sx - 2, sy - 2, sw + 4, sw + 4);
            ctx.strokeStyle = '#f8fafc';
            ctx.lineWidth = 1.1;
            ctx.strokeRect(sx - 4, sy - 4, sw + 8, sw + 8);
          }
        }

        // Racks (stored racks softly tinted by fill/type; moving racks follow robots)
        const rPad = z >= 5 ? 0.12 * z : 0;
        for (let i = 0; i < snap.rackCount; i++) {
          const status = snap.rackStatus[i];
          if (status === 1) continue; // carried rack drawn with robot
          const rx = snap.rackX[i] * z + rPad;
          const ry = snap.rackY[i] * z + rPad;
          const rw = Math.max(1.5, z - rPad * 2);
          const isTote = snap.rackKind[i] === 1;
          const prio = snap.rackPriority[i];
          const fill = snap.rackFillPct[i];

          if (layers.priority && prio === 3) {
            ctx.fillStyle = '#dc2626';
          } else if (layers.priority && prio === 2) {
            ctx.fillStyle = '#d97706';
          } else if (isTote) {
            ctx.fillStyle = fill > 0 ? '#0e7490' : '#1b2c3d';
          } else {
            ctx.fillStyle =
              fill > 70
                ? '#2d4e6f'
                : fill > 30
                  ? '#213a54'
                  : '#18293b';
          }
          ctx.fillRect(rx, ry, rw, rw);

          if (
            selectedEntity?.kind === 'rack' &&
            selectedEntity.id === `R-${String(i + 1).padStart(4, '0')}`
          ) {
            ctx.strokeStyle = '#f8fafc';
            ctx.lineWidth = Math.max(1.5, z * 0.2);
            ctx.strokeRect(rx - 1, ry - 1, rw + 2, rw + 2);
          }
        }

        // Selected robot planned route layer
        if (layers.routes && snap.selectedRoute && snap.selectedRoute.length > 0) {
          ctx.strokeStyle = '#38bdf8';
          ctx.lineWidth = Math.max(1.5, z * 0.26);
          ctx.beginPath();
          for (let i = 0; i < snap.selectedRoute.length; i++) {
            const idx = snap.selectedRoute[i];
            const px = ((idx % snap.width) + 0.5) * z;
            const py = (Math.floor(idx / snap.width) + 0.5) * z;
            if (i === 0) ctx.moveTo(px, py);
            else ctx.lineTo(px, py);
          }
          ctx.stroke();
        }

        // Multi-stop route preview layer (dashed amber)
        if (snap.previewRoute && snap.previewRoute.length > 0) {
          ctx.save();
          ctx.strokeStyle = '#f59e0b';
          ctx.lineWidth = Math.max(2, z * 0.3);
          ctx.setLineDash([Math.max(4, z * 0.7), Math.max(3, z * 0.45)]);
          ctx.beginPath();
          for (let i = 0; i < snap.previewRoute.length; i++) {
            const idx = snap.previewRoute[i];
            const px = ((idx % snap.width) + 0.5) * z;
            const py = (Math.floor(idx / snap.width) + 0.5) * z;
            if (i === 0) ctx.moveTo(px, py);
            else ctx.lineTo(px, py);
          }
          ctx.stroke();
          ctx.setLineDash([]);
          const lastIdx = snap.previewRoute[snap.previewRoute.length - 1];
          const lx = ((lastIdx % snap.width) + 0.5) * z;
          const ly = (Math.floor(lastIdx / snap.width) + 0.5) * z;
          ctx.fillStyle = '#f59e0b';
          ctx.beginPath();
          ctx.arc(lx, ly, Math.max(3, z * 0.42), 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
        }

        // Highlighted rack beacon (and carried robot pairing)
        const hlIdx = snap.highlightedRackIndex;
        if (hlIdx !== null && hlIdx >= 0 && hlIdx < snap.rackCount) {
          const hx = (snap.rackX[hlIdx] + 0.5) * z;
          const hy = (snap.rackY[hlIdx] + 0.5) * z;
          const hr = Math.max(6, z * 1.15);
          ctx.save();
          ctx.strokeStyle = '#f59e0b';
          ctx.lineWidth = Math.max(2, z * 0.25);
          ctx.strokeRect(hx - hr * 0.7, hy - hr * 0.7, hr * 1.4, hr * 1.4);
          ctx.strokeStyle = '#fef3c7';
          ctx.lineWidth = 1.25;
          ctx.beginPath();
          ctx.arc(hx, hy, hr * 1.1, 0, Math.PI * 2);
          ctx.stroke();
          ctx.restore();
        }

        // Highlighted queued/current racks for selected station
        if (snap.highlightedRackIndices && snap.highlightedRackIndices.length > 0) {
          ctx.save();
          ctx.strokeStyle = '#38bdf8';
          ctx.lineWidth = Math.max(1.8, z * 0.24);
          for (let k = 0; k < snap.highlightedRackIndices.length; k++) {
            const rIdx = snap.highlightedRackIndices[k];
            if (rIdx < 0 || rIdx >= snap.rackCount) continue;
            const hx = snap.rackX[rIdx] * z;
            const hy = snap.rackY[rIdx] * z;
            ctx.strokeRect(hx - 1.5, hy - 1.5, z + 3, z + 3);
          }
          ctx.restore();
        }

        // Highlighted incoming/assigned robots for selected station (and route lines)
        if (snap.highlightedRobotIndices && snap.highlightedRobotIndices.length > 0) {
          const stIdx = snap.highlightedStationIndex;
          const stTarget = stIdx !== null && mapMeta.stations[stIdx] ? mapMeta.stations[stIdx] : null;
          ctx.save();
          for (let k = 0; k < snap.highlightedRobotIndices.length; k++) {
            const rbIdx = snap.highlightedRobotIndices[k];
            if (rbIdx < 0 || rbIdx >= snap.robotCount) continue;
            const rx = (snap.robotX[rbIdx] + 0.5) * z;
            const ry = (snap.robotY[rbIdx] + 0.5) * z;
            if (stTarget) {
              ctx.strokeStyle = 'rgba(250, 204, 21, 0.45)';
              ctx.lineWidth = Math.max(1, z * 0.14);
              ctx.setLineDash([4, 4]);
              ctx.beginPath();
              ctx.moveTo(rx, ry);
              ctx.lineTo((stTarget.x + 0.5) * z, (stTarget.y + 0.5) * z);
              ctx.stroke();
              ctx.setLineDash([]);
            }
            ctx.strokeStyle = '#facc15';
            ctx.lineWidth = Math.max(1.8, z * 0.24);
            ctx.beginPath();
            ctx.arc(rx, ry, Math.max(4, z * 0.65), 0, Math.PI * 2);
            ctx.stroke();
          }
          ctx.restore();
        }

        // Robots (1,000-2,000 rendered cleanly at 60fps via batched rects/arcs)
        const robotRadius = Math.max(1.6, z * 0.34);
        for (let i = 0; i < snap.robotCount; i++) {
          const rx = snap.robotPrevX[i] + (snap.robotX[i] - snap.robotPrevX[i]) * alpha;
          const ry = snap.robotPrevY[i] + (snap.robotY[i] - snap.robotPrevY[i]) * alpha;
          const px = (rx + 0.5) * z;
          const py = (ry + 0.5) * z;

          const stateIdx = snap.robotState[i];
          const carrying = snap.robotCarrying[i] === 1;
          const prio = snap.robotHasPriority[i];

          if (carrying && z >= 4) {
            ctx.fillStyle = 'rgba(34, 197, 94, 0.28)';
            ctx.fillRect(px - z * 0.44, py - z * 0.44, z * 0.88, z * 0.88);
          }

          ctx.fillStyle =
            layers.priority && prio === 3
              ? '#f43f5e'
              : layers.priority && prio === 2
                ? '#f59e0b'
                : STATE_COLORS[stateIdx] ?? '#94a3b8';

          ctx.beginPath();
          ctx.arc(px, py, robotRadius, 0, Math.PI * 2);
          ctx.fill();

          if (snap.selectedRobotIndex === i) {
            ctx.strokeStyle = '#f8fafc';
            ctx.lineWidth = Math.max(1.5, z * 0.25);
            ctx.beginPath();
            ctx.arc(px, py, robotRadius + 2.5, 0, Math.PI * 2);
            ctx.stroke();
          }
        }
      }

      ctx.restore();
    };

    raf = requestAnimationFrame(render);
    return () => cancelAnimationFrame(raf);
  }, [mapMeta, snapshotRef, layers, selectedEntity, onFpsSample]);

  const screenToGrid = (clientX: number, clientY: number) => {
    const el = containerRef.current;
    if (!el) return null;
    const rect = el.getBoundingClientRect();
    const sx = clientX - rect.left;
    const sy = clientY - rect.top;
    const cam = camRef.current;
    const gx = (sx - rect.width / 2) / cam.zoom + cam.x;
    const gy = (sy - rect.height / 2) / cam.zoom + cam.y;
    return { x: gx, y: gy };
  };

  const handleWheel = (e: React.WheelEvent) => {
    e.preventDefault();
    const factor = e.deltaY < 0 ? 1.18 : 0.85;
    const cam = camRef.current;
    const nextZoom = Math.max(baseZoomRef.current * 0.8, Math.min(34, cam.zoom * factor));
    cam.zoom = nextZoom;
    setZoomDisplay(Math.round((nextZoom / baseZoomRef.current) * 100));
  };

  const handleMouseDown = (e: React.MouseEvent) => {
    dragRef.current = {
      active: true,
      startX: e.clientX,
      startY: e.clientY,
      camX: camRef.current.x,
      camY: camRef.current.y,
      moved: false,
    };
  };

  const handleMouseMove = (e: React.MouseEvent) => {
    const d = dragRef.current;
    if (!d.active) return;
    const dx = e.clientX - d.startX;
    const dy = e.clientY - d.startY;
    if (Math.hypot(dx, dy) > 4) d.moved = true;
    camRef.current.x = d.camX - dx / camRef.current.zoom;
    camRef.current.y = d.camY - dy / camRef.current.zoom;
  };

  const handleMouseUp = (e: React.MouseEvent) => {
    const d = dragRef.current;
    d.active = false;
    if (!d.moved && mapMeta) {
      const g = screenToGrid(e.clientX, e.clientY);
      if (!g) return;
      if (pickStopMode && onPickStop) {
        for (const st of mapMeta.stations) {
          if (Math.hypot(st.x + 0.5 - g.x, st.y + 0.5 - g.y) < 1.6) {
            onPickStop({
              id: `stop-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
              kind: st.kind,
              label: st.id,
              x: st.x,
              y: st.y,
              stationId: st.id,
            });
            return;
          }
        }
        const gx = Math.max(1, Math.min(mapMeta.width - 2, Math.floor(g.x)));
        const gy = Math.max(1, Math.min(mapMeta.height - 2, Math.floor(g.y)));
        onPickStop({
          id: `stop-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
          kind: 'cell',
          label: `Cell (${gx},${gy})`,
          x: gx,
          y: gy,
        });
        return;
      }
      const snap = snapshotRef.current;
      // 1. Prefer robot hit within 1.2 cells
      if (snap) {
        let bestRobotIdx = -1;
        let bestDist = 1.2;
        for (let i = 0; i < snap.robotCount; i++) {
          const dist = Math.hypot(snap.robotX[i] + 0.5 - g.x, snap.robotY[i] + 0.5 - g.y);
          if (dist < bestDist) {
            bestDist = dist;
            bestRobotIdx = i;
          }
        }
        if (bestRobotIdx !== -1) {
          onSelectEntity({
            kind: 'robot',
            id: `AMR-${String(bestRobotIdx + 1).padStart(4, '0')}`,
          });
          return;
        }
      }
      // 2. Station hit
      for (const st of mapMeta.stations) {
        if (Math.hypot(st.x + 0.5 - g.x, st.y + 0.5 - g.y) < 1.35) {
          onSelectEntity({ kind: 'station', id: st.id });
          return;
        }
      }
      // 3. Rack hit
      if (snap) {
        for (let i = 0; i < snap.rackCount; i++) {
          if (Math.hypot(snap.rackX[i] + 0.5 - g.x, snap.rackY[i] + 0.5 - g.y) < 1.0) {
            onSelectEntity({
              kind: 'rack',
              id: `R-${String(i + 1).padStart(4, '0')}`,
            });
            return;
          }
        }
      }
      onSelectEntity(null);
    }
  };

  const adjustZoom = (factor: number) => {
    const nextZoom = Math.max(baseZoomRef.current * 0.8, Math.min(34, camRef.current.zoom * factor));
    camRef.current.zoom = nextZoom;
    setZoomDisplay(Math.round((nextZoom / baseZoomRef.current) * 100));
  };

  return (
    <div
      ref={containerRef}
      className={`relative h-full w-full overflow-hidden rounded-md border border-[#223047] bg-[#090f18] ${
        pickStopMode ? 'cursor-crosshair' : 'cursor-grab active:cursor-grabbing'
      }`}
      onWheel={handleWheel}
      onMouseDown={handleMouseDown}
      onMouseMove={handleMouseMove}
      onMouseUp={handleMouseUp}
      onMouseLeave={() => {
        dragRef.current.active = false;
      }}
    >
      <canvas ref={canvasRef} className="absolute inset-0 block h-full w-full" />

      {pickStopMode && (
        <div className="pointer-events-none absolute top-3 left-3 rounded border border-amber-500/60 bg-amber-950/90 px-2.5 py-1 text-[11px] font-medium text-amber-200 backdrop-blur">
          Click a station or floor cell to add a route stop
        </div>
      )}

      {/* Zoom controls overlay */}
      <div className="absolute right-3 bottom-3 flex items-center gap-1 rounded-md border border-[#243247] bg-[#0f172a]/90 p-1 backdrop-blur">
        <button
          onClick={() => adjustZoom(0.8)}
          className="rounded p-1.5 text-slate-300 transition-colors hover:bg-[#1e2c42] hover:text-white"
          title="Zoom out"
        >
          <Minus className="h-3.5 w-3.5" />
        </button>
        <span className="min-w-11 text-center font-mono text-[11px] tabular-nums text-slate-300">
          {zoomDisplay}%
        </span>
        <button
          onClick={() => adjustZoom(1.25)}
          className="rounded p-1.5 text-slate-300 transition-colors hover:bg-[#1e2c42] hover:text-white"
          title="Zoom in"
        >
          <Plus className="h-3.5 w-3.5" />
        </button>
        <button
          onClick={fitFloor}
          className="rounded p-1.5 text-slate-300 transition-colors hover:bg-[#1e2c42] hover:text-white"
          title="Fit warehouse floor"
        >
          <Maximize2 className="h-3.5 w-3.5" />
        </button>
      </div>
    </div>
  );
};
