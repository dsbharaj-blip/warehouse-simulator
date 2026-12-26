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

/**
 * Explicit allowed movement direction bitmask per cell (for directed graph enforcement).
 * bit 0 = N, bit 1 = E, bit 2 = S, bit 3 = W
 */
export const MASK_N = 1;
export const MASK_E = 2;
export const MASK_S = 4;
export const MASK_W = 8;
export const MASK_ALL = 15;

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
  allowedDirs: Uint8Array; // bitmask MASK_N | MASK_E | MASK_S | MASK_W
  isIntersection: Uint8Array; // 1 if cell allows both horizontal and vertical motion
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
 * - Strict checkerboard directed graph: every column has ONE vertical direction (N or S),
 *   and every row within each zone has ONE horizontal direction (E or W), with seam
 *   agreement required across zone borders so two-cell head-on edges never exist.
 * - Separated one-way station entry queues and opposite-side exit highways.
 * - West wall (x=1..2): 10 inbound dock doors
 * - West band (x=6..21): up to 20 inbound stations (enter W, exit W to N/S chutes)
 * - Central storage field (x=28..115, y=9..89): 2-deep storage rack pods
 * - East band (x=126..143): up to 30 pick stations (enter E, exit E to N/S chutes)
 * - Far east wall (x=150..158): up to 10 outbound docks (enter E, exit E to N/S chutes)
 * - North (y=2) & South (y=97) strips: charging pads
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
  const allowedDirs = new Uint8Array(size);
  const isIntersection = new Uint8Array(size);
  const blocked = new Uint8Array(size);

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

  // Charging strips along North (y=2) and South (y=97)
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
  const storageStartX = 28;
  const bayWidth = 8;
  const bayAisle = 2; // paired N/S
  const numBays = 9; // ends at 28 + 9*10 - 2 = 116
  const storageStartY = 9;
  const podHeight = 2;
  const rowAisle = 1; // alternating E/W lane
  const numPodRows = 27; // 9 + 27*3 - 1 = 89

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

  // Inbound stations: up to 20 stations in 2 columns (x=10 and x=17)
  // Entry from East (W-bound queue) -> station pad -> exit West onto dedicated N/S highway (8/9 or 15/16)
  const inboundSlots: MapStationSlot[] = [];
  const inboundRowSet = new Set<number>();
  const actualInbound = Math.max(2, Math.min(20, inboundCount));
  const inCol0 = Math.ceil(actualInbound / 2);
  const inCol1 = actualInbound - inCol0;
  for (let i = 0; i < inCol0; i++) {
    const y = Math.round(11 + (i * 78) / Math.max(1, inCol0 - 1 || 1));
    inboundRowSet.add(y);
    const sx = 10;
    const queueCells: number[] = [];
    for (let q = maxQueueLength; q >= 1; q--) {
      const qx = sx + q;
      if (qx < 15) {
        cellType[cellIdx(qx, y, width)] = CELL_QUEUE;
        laneDir[cellIdx(qx, y, width)] = DIR_W;
        queueCells.push(cellIdx(qx, y, width));
      }
    }
    cellType[cellIdx(sx, y, width)] = CELL_STATION;
    laneDir[cellIdx(sx, y, width)] = DIR_W;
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
    inboundRowSet.add(y);
    const sx = 17;
    const queueCells: number[] = [];
    for (let q = maxQueueLength; q >= 1; q--) {
      const qx = sx + q;
      if (qx <= 21) {
        cellType[cellIdx(qx, y, width)] = CELL_QUEUE;
        laneDir[cellIdx(qx, y, width)] = DIR_W;
        queueCells.push(cellIdx(qx, y, width));
      }
    }
    cellType[cellIdx(sx, y, width)] = CELL_STATION;
    laneDir[cellIdx(sx, y, width)] = DIR_W;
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
  // Entry from West (E-bound queue) -> station pad -> exit East onto dedicated N/S highway (132/133 or 142/143)
  const pickSlots: MapStationSlot[] = [];
  const pickRowSet = new Set<number>();
  const actualPick = Math.max(4, Math.min(30, pickCount));
  const pkCol0 = Math.ceil(actualPick / 2);
  const pkCol1 = actualPick - pkCol0;
  for (let i = 0; i < pkCol0; i++) {
    const y = Math.round(10 + (i * 78) / Math.max(1, pkCol0 - 1 || 1));
    pickRowSet.add(y);
    const sx = 131;
    const queueCells: number[] = [];
    for (let q = maxQueueLength; q >= 1; q--) {
      const qx = sx - q;
      if (qx >= 127) {
        cellType[cellIdx(qx, y, width)] = CELL_QUEUE;
        laneDir[cellIdx(qx, y, width)] = DIR_E;
        queueCells.push(cellIdx(qx, y, width));
      }
    }
    cellType[cellIdx(sx, y, width)] = CELL_STATION;
    laneDir[cellIdx(sx, y, width)] = DIR_E;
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
    pickRowSet.add(y);
    const sx = 141;
    const queueCells: number[] = [];
    for (let q = maxQueueLength; q >= 1; q--) {
      const qx = sx - q;
      if (qx >= 137) {
        cellType[cellIdx(qx, y, width)] = CELL_QUEUE;
        laneDir[cellIdx(qx, y, width)] = DIR_E;
        queueCells.push(cellIdx(qx, y, width));
      }
    }
    cellType[cellIdx(sx, y, width)] = CELL_STATION;
    laneDir[cellIdx(sx, y, width)] = DIR_E;
    pickSlots.push({
      index: pickSlots.length,
      kind: 'pick',
      x: sx,
      y,
      queueCells,
      stationGroup: Math.min(2, Math.floor((y / height) * 3)),
    });
  }

  // Outbound docks along East side (x=154 station pad, exit East to 155/156, dock door at 158)
  const outboundSlots: MapStationSlot[] = [];
  const outboundRowSet = new Set<number>();
  const outboundStagingCells: number[] = [];
  const actualOut = Math.max(2, Math.min(12, outboundCount));
  for (let i = 0; i < actualOut; i++) {
    const y = Math.round(12 + (i * 76) / Math.max(1, actualOut - 1 || 1));
    outboundRowSet.add(y);
    const sx = 154;
    const queueCells: number[] = [];
    for (let q = maxQueueLength; q >= 1; q--) {
      const qx = sx - q;
      if (qx >= 150) {
        cellType[cellIdx(qx, y, width)] = CELL_QUEUE;
        laneDir[cellIdx(qx, y, width)] = DIR_E;
        queueCells.push(cellIdx(qx, y, width));
      }
    }
    cellType[cellIdx(sx, y, width)] = CELL_STATION;
    laneDir[cellIdx(sx, y, width)] = DIR_E;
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

  // =========================================================================
  // Strict Checkerboard Directed Traffic Graph (ZERO 2-cell head-on edges)
  // Every column x has strictly ONE vertical direction (N or S).
  // Every row y within each zone has strictly ONE horizontal direction (E or W).
  // =========================================================================
  const colDir = new Uint8Array(width);
  for (let x = 0; x < width; x++) {
    colDir[x] = x % 2 === 0 ? DIR_N : DIR_S;
  }
  const verticalPairs: [number, number][] = [
    [4, 5],   // West perimeter express
    [8, 9],   // Inbound col 0 exit highway
    [15, 16], // Inbound col 1 exit highway
    [23, 24], // West main express (separates Inbound & Storage)
    [116, 117],
    [120, 121], // Extra storage express
    [123, 124], // Pick main express (separates Storage & Pick)
    [132, 133], // Pick col 0 exit highway
    [142, 143], // Pick col 1 exit highway
    [146, 147], // Outbound main express (separates Pick & Outbound)
    [155, 156], // Outbound exit highway
  ];
  for (const [nx, sx] of verticalPairs) {
    colDir[nx] = DIR_N;
    colDir[sx] = DIR_S;
  }
  for (let b = 0; b <= numBays; b++) {
    const ax = storageStartX - 2 + b * (bayWidth + bayAisle);
    if (ax >= 25 && ax + 1 <= 122) {
      colDir[ax] = DIR_N;
      colDir[ax + 1] = DIR_S;
    }
  }

  // Zone-specific horizontal direction per row (station rows enforce entry direction; adjacent non-station rows return opposite)
  const getHorizDir = (x: number, y: number): number => {
    // Express perimeter highways stay uniform across entire width
    if (y === 6 || y === 92) return DIR_E;
    if (y === 7 || y === 93) return DIR_W;
    if (y === 3 || y === 5 || y === 95) return DIR_W;
    if (y === 4 || y === 94 || y === 96) return DIR_E;
    // Storage band uses alternating E/W matching pod aisles (8:E, 11:W, 14:E, ...)
    if (x >= 25 && x <= 122) {
      return y % 2 === 0 ? DIR_E : DIR_W;
    }
    // Inbound band (x < 25): stations enter W, exit W onto N/S lanes, return E on adjacent rows
    if (x < 25) {
      if (inboundRowSet.has(y)) return DIR_W;
      if (inboundRowSet.has(y - 1) || inboundRowSet.has(y + 1)) return DIR_E;
      return y % 2 === 0 ? DIR_E : DIR_W;
    }
    // Pick band (123..145): stations enter E, exit E onto N/S lanes, return W on adjacent rows
    if (x <= 145) {
      if (pickRowSet.has(y)) return DIR_E;
      if (pickRowSet.has(y - 1) || pickRowSet.has(y + 1)) return DIR_W;
      return y % 2 === 0 ? DIR_E : DIR_W;
    }
    // Outbound band (x >= 146): stations enter E, exit E onto N/S lanes, return W on adjacent rows
    if (outboundRowSet.has(y)) return DIR_E;
    if (outboundRowSet.has(y - 1) || outboundRowSet.has(y + 1)) return DIR_W;
    return y % 2 === 0 ? DIR_E : DIR_W;
  };

  // Populate allowedDirs, isIntersection, and visual laneDir
  const dirToMask = (d: number) =>
    d === DIR_N ? MASK_N : d === DIR_E ? MASK_E : d === DIR_S ? MASK_S : d === DIR_W ? MASK_W : 0;

  for (let y = 1; y < height - 1; y++) {
    for (let x = 1; x < width - 1; x++) {
      const idx = y * width + x;
      const t = cellType[idx];
      if (t === CELL_WALL || t === CELL_DOCK) {
        allowedDirs[idx] = 0;
        laneDir[idx] = DIR_NONE;
        continue;
      }

      if (t === CELL_CHARGER) {
        // Chargers sit at y=2 (exit S) and y=97 (exit N)
        allowedDirs[idx] = y < height / 2 ? MASK_S : MASK_N;
        laneDir[idx] = y < height / 2 ? DIR_S : DIR_N;
        continue;
      }

      if (t === CELL_QUEUE || t === CELL_STATION) {
        // Strict single-direction entry -> service -> exit straight out the far side
        const d = x < 25 ? DIR_W : DIR_E;
        allowedDirs[idx] = dirToMask(d);
        laneDir[idx] = d;
        continue;
      }

      const hDir = getHorizDir(x, y);
      const vDir = colDir[x];
      let mask = dirToMask(hDir) | dirToMask(vDir);

      // Keep narrow 1-cell horizontal storage aisles strictly horizontal EXCEPT on vertical aisle columns
      const isStorageFieldX = x >= 25 && x <= 117;
      const isVertAisleX =
        x === 4 || x === 5 || x === 8 || x === 9 || x === 15 || x === 16 ||
        x === 23 || x === 24 || x === 120 || x === 121 || x === 123 || x === 124 ||
        x === 132 || x === 133 || x === 142 || x === 143 || x === 146 || x === 147 ||
        x === 155 || x === 156 ||
        (x >= 26 && x <= 117 && ((x - 26) % 10 === 0 || (x - 27) % 10 === 0));

      if (t === CELL_LANE && isStorageFieldX && y >= 8 && y <= 90 && !isVertAisleX) {
        // Pure horizontal aisle segment between rack pods
        mask = dirToMask(hDir);
        laneDir[idx] = hDir;
      } else if (t === CELL_LANE && isVertAisleX) {
        // Vertical express/cross-aisle (intersection if row permits crossing)
        laneDir[idx] = vDir;
        if (y >= 8 && y <= 90 && isStorageFieldX) {
          // Cross horizontal aisles freely, still never opposite of vDir or hDir
          mask = dirToMask(vDir) | dirToMask(hDir);
        }
      } else if (t === CELL_STORAGE) {
        // Under-rack empty transit also follows strict checkerboard directions (no head-on swaps under racks)
        mask = dirToMask(hDir) | dirToMask(vDir);
        laneDir[idx] = DIR_ANY;
      } else {
        laneDir[idx] = hDir;
      }

      // Disallow crossing seam into opposite-direction horizontal neighbor (eliminates seam head-on edges)
      if (mask & MASK_E) {
        const rightX = x + 1;
        if (rightX < width - 1) {
          const rt = cellType[y * width + rightX];
          if (rt === CELL_LANE && getHorizDir(rightX, y) !== DIR_E) {
            mask &= ~MASK_E;
          }
          if ((rt === CELL_QUEUE || rt === CELL_STATION) && laneDir[y * width + rightX] !== DIR_E) {
            mask &= ~MASK_E;
          }
        }
      }
      if (mask & MASK_W) {
        const leftX = x - 1;
        if (leftX > 0) {
          const lt = cellType[y * width + leftX];
          if (lt === CELL_LANE && getHorizDir(leftX, y) !== DIR_W) {
            mask &= ~MASK_W;
          }
          if ((lt === CELL_QUEUE || lt === CELL_STATION) && laneDir[y * width + leftX] !== DIR_W) {
            mask &= ~MASK_W;
          }
        }
      }

      // Ensure access into North/South charger pads directly north/south
      if (y === 3 && cellType[(y - 1) * width + x] === CELL_CHARGER) {
        mask |= MASK_N;
      }
      if (y === height - 4 && cellType[(y + 1) * width + x] === CELL_CHARGER) {
        mask |= MASK_S;
      }

      allowedDirs[idx] = mask;
      const horizOk = (mask & (MASK_E | MASK_W)) !== 0;
      const vertOk = (mask & (MASK_N | MASK_S)) !== 0;
      if (t === CELL_LANE && horizOk && vertOk && isVertAisleX) {
        isIntersection[idx] = 1;
      }
    }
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
    allowedDirs,
    isIntersection,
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
