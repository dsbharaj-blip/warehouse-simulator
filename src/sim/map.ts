import { GRID_HEIGHT, GRID_WIDTH } from './types';

/**
 * Cell type encoding stored in Uint8Array for fast pathfinding and rendering.
 */
export const CELL_LANE = 0;
export const CELL_STORAGE = 1;
export const CELL_STATION = 2;
export const CELL_QUEUE = 3;
export const CELL_CHARGER = 4;
export const CELL_WALL = 5;
export const CELL_DOCK = 6;

/**
 * One-way lane direction encoding (bitmask-compatible or enum values).
 * 0 = blocked/non-lane, 1 = North, 2 = East, 3 = South, 4 = West, 5 = Any direction
 */
export const DIR_NONE = 0;
export const DIR_N = 1;
export const DIR_E = 2;
export const DIR_S = 3;
export const DIR_W = 4;
export const DIR_ANY = 5;

export interface MapStationSlot {
  index: number;
  kind: 'inbound' | 'pick' | 'outbound';
  x: number;
  y: number;
  queueCells: number[]; // ordered farthest -> closest to station
  stationGroup: number;
}

export interface MapRackSlot {
  x: number;
  y: number;
  laneEntryX: number;
  laneEntryY: number;
  distToPick: number;
  distToInbound: number;
}

export interface WarehouseMap {
  width: number;
  height: number;
  size: number;
  cellType: Uint8Array;
  laneDir: Uint8Array;
  blocked: Uint8Array; // dynamic blocked aisle mask (0 = open, 1 = blocked)
  storageSlots: MapRackSlot[];
  inboundSlots: MapStationSlot[];
  pickSlots: MapStationSlot[];
  outboundSlots: MapStationSlot[];
  dockDoorCells: number[];
  chargerCells: number[];
  laneSpawnCells: number[];
  outboundStagingCells: number[];
}

export function cellIdx(x: number, y: number, w = GRID_WIDTH): number {
  return y * w + x;
}

export function cellX(idx: number, w = GRID_WIDTH): number {
  return idx % w;
}

export function cellY(idx: number, w = GRID_WIDTH): number {
  return Math.floor(idx / w);
}

/**
 * Generates a deterministic 160x100 robotic goods-to-person warehouse floor:
 * - West wall (x=1..2): 10 inbound dock doors
 * - West band (x=6..21): up to 20 inbound stations with bounded queues
 * - Central storage field (x=28..119, y=8..89): 2-deep storage rack pods
 *   separated by alternating one-way horizontal highways and paired N/S cross-aisles
 * - East band (x=126..143): up to 30 pick stations with bounded queues
 * - Far east wall (x=150..158): up to 10 outbound dock stations & truck doors
 * - North (y=2..3) & South (y=96..97) strips: charging pads
 */
export function buildWarehouseMap(
  inboundCount = 20,
  pickCount = 30,
  outboundCount = 10,
  maxQueueLength = 4,
): WarehouseMap {
  const width = GRID_WIDTH;
  const height = GRID_HEIGHT;
  const size = width * height;
  const cellType = new Uint8Array(size);
  const laneDir = new Uint8Array(size);
  const blocked = new Uint8Array(size);

  // Default all interior floor cells to bidirectional lane
  cellType.fill(CELL_LANE);
  laneDir.fill(DIR_ANY);

  // Outer perimeter walls
  for (let x = 0; x < width; x++) {
    cellType[cellIdx(x, 0, width)] = CELL_WALL;
    laneDir[cellIdx(x, 0, width)] = DIR_NONE;
    cellType[cellIdx(x, height - 1, width)] = CELL_WALL;
    laneDir[cellIdx(x, height - 1, width)] = DIR_NONE;
  }
  for (let y = 0; y < height; y++) {
    cellType[cellIdx(0, y, width)] = CELL_WALL;
    laneDir[cellIdx(0, y, width)] = DIR_NONE;
    cellType[cellIdx(width - 1, y, width)] = CELL_WALL;
    laneDir[cellIdx(width - 1, y, width)] = DIR_NONE;
  }

  // Paired North/South express highways across major vertical axes
  const verticalHighways: { northX: number; southX: number }[] = [
    { northX: 4, southX: 5 },
    { northX: 23, southX: 24 },
    { northX: 123, southX: 124 },
    { northX: 146, southX: 147 },
  ];
  for (const h of verticalHighways) {
    for (let y = 5; y < height - 5; y++) {
      laneDir[cellIdx(h.northX, y, width)] = DIR_N;
      laneDir[cellIdx(h.southX, y, width)] = DIR_S;
    }
  }

  // Express perimeter East/West highways
  for (let x = 4; x <= 148; x++) {
    laneDir[cellIdx(x, 6, width)] = DIR_E;
    laneDir[cellIdx(x, 7, width)] = DIR_W;
    laneDir[cellIdx(x, 92, width)] = DIR_E;
    laneDir[cellIdx(x, 93, width)] = DIR_W;
  }

  // Charging strips along North (y=2..3) and South (y=96..97)
  const chargerCells: number[] = [];
  for (let x = 14; x <= 144; x += 4) {
    const ny = 2;
    const sy = height - 3;
    cellType[cellIdx(x, ny, width)] = CELL_CHARGER;
    laneDir[cellIdx(x, ny, width)] = DIR_ANY;
    chargerCells.push(cellIdx(x, ny, width));

    cellType[cellIdx(x, sy, width)] = CELL_CHARGER;
    laneDir[cellIdx(x, sy, width)] = DIR_ANY;
    chargerCells.push(cellIdx(x, sy, width));
  }

  // Inbound dock doors on West wall (x=1)
  const dockDoorCells: number[] = [];
  for (let i = 0; i < 10; i++) {
    const y = 12 + i * 8;
    cellType[cellIdx(1, y, width)] = CELL_DOCK;
    cellType[cellIdx(1, y + 1, width)] = CELL_DOCK;
    dockDoorCells.push(cellIdx(1, y, width));
  }

  // Central storage field: 9 bays wide x 27 pod blocks tall (8x2 pods -> 3,888 slots)
  // Vertical cross-aisles between bays are 2-cell N/S pairs so carrying traffic never jams head-on.
  const storageStartX = 28;
  const bayWidth = 8;
  const bayAisle = 2; // paired N/S
  const numBays = 9; // ends at 28 + 9*10 - 2 = 116
  const storageStartY = 9;
  const podHeight = 2;
  const rowAisle = 1; // alternating E/W lane
  const numPodRows = 27; // 9 + 27*3 - 1 = 89

  // Mark interior vertical cross-aisles between bays
  for (let b = 0; b <= numBays; b++) {
    const ax = storageStartX - 2 + b * (bayWidth + bayAisle);
    if (ax >= 25 && ax + 1 <= 122) {
      for (let y = 8; y <= 91; y++) {
        laneDir[cellIdx(ax, y, width)] = DIR_N;
        laneDir[cellIdx(ax + 1, y, width)] = DIR_S;
      }
    }
  }

  // Mark horizontal one-way lanes between pods (alternating East / West)
  for (let pr = 0; pr <= numPodRows; pr++) {
    const ly = storageStartY - 1 + pr * (podHeight + rowAisle);
    const dir = pr % 2 === 0 ? DIR_E : DIR_W;
    for (let x = 25; x <= 122; x++) {
      // Keep vertical highway junctions bidirectional so turns are always legal
      if (cellType[cellIdx(x, ly, width)] === CELL_LANE) {
        const isVertJunction =
          ((x - (storageStartX - 2)) % (bayWidth + bayAisle) === 0 ||
            (x - (storageStartX - 1)) % (bayWidth + bayAisle) === 0) &&
          x >= storageStartX - 2 &&
          x <= storageStartX - 1 + numBays * (bayWidth + bayAisle);
        laneDir[cellIdx(x, ly, width)] = isVertJunction ? DIR_ANY : dir;
      }
    }
  }

  const storageSlots: MapRackSlot[] = [];
  for (let pr = 0; pr < numPodRows; pr++) {
    const topY = storageStartY + pr * (podHeight + rowAisle);
    const botY = topY + 1;
    const northLaneY = topY - 1;
    const southLaneY = botY + 1;
    for (let b = 0; b < numBays; b++) {
      const bx = storageStartX + b * (bayWidth + bayAisle);
      for (let c = 0; c < bayWidth; c++) {
        const rx = bx + c;
        // Top row of pod touches northLaneY directly
        cellType[cellIdx(rx, topY, width)] = CELL_STORAGE;
        laneDir[cellIdx(rx, topY, width)] = DIR_ANY;
        storageSlots.push({
          x: rx,
          y: topY,
          laneEntryX: rx,
          laneEntryY: northLaneY,
          distToPick: Math.abs(126 - rx) + Math.abs(50 - topY) * 0.35,
          distToInbound: Math.abs(rx - 18) + Math.abs(50 - topY) * 0.35,
        });

        // Bottom row of pod touches southLaneY directly
        cellType[cellIdx(rx, botY, width)] = CELL_STORAGE;
        laneDir[cellIdx(rx, botY, width)] = DIR_ANY;
        storageSlots.push({
          x: rx,
          y: botY,
          laneEntryX: rx,
          laneEntryY: southLaneY,
          distToPick: Math.abs(126 - rx) + Math.abs(50 - botY) * 0.35,
          distToInbound: Math.abs(rx - 18) + Math.abs(50 - botY) * 0.35,
        });
      }
    }
  }

  // Inbound stations: up to 20 stations in 2 columns (x=10 and x=19)
  const inboundSlots: MapStationSlot[] = [];
  const actualInbound = Math.max(2, Math.min(20, inboundCount));
  const inCol0 = Math.ceil(actualInbound / 2);
  const inCol1 = actualInbound - inCol0;
  for (let i = 0; i < inCol0; i++) {
    const y = Math.round(11 + (i * 78) / Math.max(1, inCol0 - 1 || 1));
    const sx = 10;
    const queueCells: number[] = [];
    for (let q = maxQueueLength; q >= 1; q--) {
      const qx = sx + q;
      if (qx < 16) {
        cellType[cellIdx(qx, y, width)] = CELL_QUEUE;
        laneDir[cellIdx(qx, y, width)] = DIR_ANY;
        queueCells.push(cellIdx(qx, y, width));
      }
    }
    cellType[cellIdx(sx, y, width)] = CELL_STATION;
    laneDir[cellIdx(sx, y, width)] = DIR_ANY;
    inboundSlots.push({
      index: inboundSlots.length,
      kind: 'inbound',
      x: sx,
      y,
      queueCells,
      stationGroup: Math.min(2, Math.floor((y / height) * 3)),
    });
  }
  for (let i = 0; i < inCol1; i++) {
    const y = Math.round(13 + (i * 74) / Math.max(1, inCol1 - 1 || 1));
    const sx = 17;
    const queueCells: number[] = [];
    for (let q = maxQueueLength; q >= 1; q--) {
      const qx = sx + q;
      if (qx <= 22) {
        cellType[cellIdx(qx, y, width)] = CELL_QUEUE;
        laneDir[cellIdx(qx, y, width)] = DIR_ANY;
        queueCells.push(cellIdx(qx, y, width));
      }
    }
    cellType[cellIdx(sx, y, width)] = CELL_STATION;
    laneDir[cellIdx(sx, y, width)] = DIR_ANY;
    inboundSlots.push({
      index: inboundSlots.length,
      kind: 'inbound',
      x: sx,
      y,
      queueCells,
      stationGroup: Math.min(2, Math.floor((y / height) * 3)),
    });
  }

  // Pick stations: up to 30 stations in 2 vertical banks (x=131 and x=141)
  const pickSlots: MapStationSlot[] = [];
  const actualPick = Math.max(4, Math.min(30, pickCount));
  const pkCol0 = Math.ceil(actualPick / 2);
  const pkCol1 = actualPick - pkCol0;
  for (let i = 0; i < pkCol0; i++) {
    const y = Math.round(10 + (i * 78) / Math.max(1, pkCol0 - 1 || 1));
    const sx = 131;
    const queueCells: number[] = [];
    for (let q = maxQueueLength; q >= 1; q--) {
      const qx = sx - q;
      if (qx >= 126) {
        cellType[cellIdx(qx, y, width)] = CELL_QUEUE;
        laneDir[cellIdx(qx, y, width)] = DIR_ANY;
        queueCells.push(cellIdx(qx, y, width));
      }
    }
    cellType[cellIdx(sx, y, width)] = CELL_STATION;
    laneDir[cellIdx(sx, y, width)] = DIR_ANY;
    pickSlots.push({
      index: pickSlots.length,
      kind: 'pick',
      x: sx,
      y,
      queueCells,
      stationGroup: Math.min(2, Math.floor((y / height) * 3)),
    });
  }
  for (let i = 0; i < pkCol1; i++) {
    const y = Math.round(12 + (i * 74) / Math.max(1, pkCol1 - 1 || 1));
    const sx = 141;
    const queueCells: number[] = [];
    for (let q = maxQueueLength; q >= 1; q--) {
      const qx = sx - q;
      if (qx >= 135) {
        cellType[cellIdx(qx, y, width)] = CELL_QUEUE;
        laneDir[cellIdx(qx, y, width)] = DIR_ANY;
        queueCells.push(cellIdx(qx, y, width));
      }
    }
    cellType[cellIdx(sx, y, width)] = CELL_STATION;
    laneDir[cellIdx(sx, y, width)] = DIR_ANY;
    pickSlots.push({
      index: pickSlots.length,
      kind: 'pick',
      x: sx,
      y,
      queueCells,
      stationGroup: Math.min(2, Math.floor((y / height) * 3)),
    });
  }

  // Outbound docks along East side (x=154 station pad, x=158 dock door)
  const outboundSlots: MapStationSlot[] = [];
  const outboundStagingCells: number[] = [];
  const actualOut = Math.max(2, Math.min(12, outboundCount));
  for (let i = 0; i < actualOut; i++) {
    const y = Math.round(12 + (i * 76) / Math.max(1, actualOut - 1 || 1));
    const sx = 154;
    const queueCells: number[] = [];
    for (let q = maxQueueLength; q >= 1; q--) {
      const qx = sx - q;
      if (qx >= 149) {
        cellType[cellIdx(qx, y, width)] = CELL_QUEUE;
        laneDir[cellIdx(qx, y, width)] = DIR_ANY;
        queueCells.push(cellIdx(qx, y, width));
      }
    }
    cellType[cellIdx(sx, y, width)] = CELL_STATION;
    laneDir[cellIdx(sx, y, width)] = DIR_ANY;
    cellType[cellIdx(158, y, width)] = CELL_DOCK;
    cellType[cellIdx(158, Math.min(height - 2, y + 1), width)] = CELL_DOCK;
    outboundStagingCells.push(cellIdx(156, y, width));
    outboundSlots.push({
      index: outboundSlots.length,
      kind: 'outbound',
      x: sx,
      y,
      queueCells,
      stationGroup: i % 4,
    });
  }

  // Collect safe open lane cells for spawning robots
  const laneSpawnCells: number[] = [];
  for (let y = 5; y < height - 5; y++) {
    for (let x = 2; x < width - 2; x++) {
      const idx = cellIdx(x, y, width);
      if (cellType[idx] === CELL_LANE) {
        laneSpawnCells.push(idx);
      }
    }
  }

  return {
    width,
    height,
    size,
    cellType,
    laneDir,
    blocked,
    storageSlots,
    inboundSlots,
    pickSlots,
    outboundSlots,
    dockDoorCells,
    chargerCells,
    laneSpawnCells,
    outboundStagingCells,
  };
}
