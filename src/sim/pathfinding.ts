import {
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
  WarehouseMap,
  cellIdx,
  cellX,
  cellY,
} from './map';

const DX = [0, 1, 0, -1];
const DY = [-1, 0, 1, 0];
const MOVE_DIR = [DIR_N, DIR_E, DIR_S, DIR_W];

/**
 * Reusable zero-allocation A* pathfinder over the 160x100 warehouse grid.
 * Uses a monotonically increasing stamp to avoid clearing arrays every search.
 */
export class GridPathfinder {
  private readonly w: number;
  private readonly h: number;
  private readonly size: number;
  private readonly gScore: Float32Array;
  private readonly fScore: Float32Array;
  private readonly parent: Int32Array;
  private readonly closedStamp: Uint32Array;
  private readonly openStamp: Uint32Array;
  private readonly heapNode: Int32Array;
  private readonly heapF: Float32Array;
  private stamp = 1;

  constructor(private readonly map: WarehouseMap) {
    this.w = map.width;
    this.h = map.height;
    this.size = map.size;
    this.gScore = new Float32Array(this.size);
    this.fScore = new Float32Array(this.size);
    this.parent = new Int32Array(this.size);
    this.closedStamp = new Uint32Array(this.size);
    this.openStamp = new Uint32Array(this.size);
    this.heapNode = new Int32Array(this.size);
    this.heapF = new Float32Array(this.size);
  }

  /**
   * Computes a route from (sx, sy) to (gx, gy).
   * - If carrying === true: robots MUST stay off storage slots (except start/goal),
   *   strongly avoid passing through station queues/pads, and obey one-way travel lanes.
   * - If carrying === false: robots may drive under stored racks freely.
   * - Never enters CELL_WALL, CELL_DOCK, or dynamically blocked aisle cells (except start).
   */
  findPath(
    sx: number,
    sy: number,
    gx: number,
    gy: number,
    carrying: boolean,
    relaxOneWay = false,
    maxExpansions = 4200,
    occupancy?: Int32Array,
    ignoreRobotIdx = -1,
  ): number[] {
    const start = cellIdx(sx, sy, this.w);
    const goal = cellIdx(gx, gy, this.w);
    if (start === goal) return [];

    this.stamp++;
    if (this.stamp >= 0xfffffff0) {
      this.closedStamp.fill(0);
      this.openStamp.fill(0);
      this.stamp = 1;
    }
    const s = this.stamp;

    const { cellType, laneDir, blocked } = this.map;
    const w = this.w;
    const h = this.h;

    let heapSize = 0;
    const push = (node: number, f: number) => {
      let i = heapSize++;
      this.heapNode[i] = node;
      this.heapF[i] = f;
      while (i > 0) {
        const p = (i - 1) >> 1;
        if (this.heapF[p] <= this.heapF[i]) break;
        const tn = this.heapNode[p];
        const tf = this.heapF[p];
        this.heapNode[p] = this.heapNode[i];
        this.heapF[p] = this.heapF[i];
        this.heapNode[i] = tn;
        this.heapF[i] = tf;
        i = p;
      }
    };

    const pop = (): number => {
      const top = this.heapNode[0];
      heapSize--;
      if (heapSize > 0) {
        this.heapNode[0] = this.heapNode[heapSize];
        this.heapF[0] = this.heapF[heapSize];
        let i = 0;
        while (true) {
          let smallest = i;
          const l = (i << 1) + 1;
          const r = l + 1;
          if (l < heapSize && this.heapF[l] < this.heapF[smallest]) smallest = l;
          if (r < heapSize && this.heapF[r] < this.heapF[smallest]) smallest = r;
          if (smallest === i) break;
          const tn = this.heapNode[i];
          const tf = this.heapF[i];
          this.heapNode[i] = this.heapNode[smallest];
          this.heapF[i] = this.heapF[smallest];
          this.heapNode[smallest] = tn;
          this.heapF[smallest] = tf;
          i = smallest;
        }
      }
      return top;
    };

    this.gScore[start] = 0;
    const h0 = Math.abs(gx - sx) + Math.abs(gy - sy);
    this.fScore[start] = h0;
    this.openStamp[start] = s;
    this.parent[start] = -1;
    push(start, h0);

    let bestFallback = start;
    let bestFallbackDist = h0;
    let expansions = 0;

    while (heapSize > 0 && expansions < maxExpansions) {
      const cur = pop();
      if (cur === goal) {
        return this.reconstruct(goal, start);
      }
      if (this.closedStamp[cur] === s) continue;
      this.closedStamp[cur] = s;
      expansions++;

      const cx = cellX(cur, w);
      const cy = cellY(cur, w);
      const distGoal = Math.abs(gx - cx) + Math.abs(gy - cy);
      if (distGoal < bestFallbackDist) {
        bestFallbackDist = distGoal;
        bestFallback = cur;
      }

      const curG = this.gScore[cur];

      for (let d = 0; d < 4; d++) {
        const nx = cx + DX[d];
        const ny = cy + DY[d];
        if (nx <= 0 || ny <= 0 || nx >= w - 1 || ny >= h - 1) continue;
        const nIdx = ny * w + nx;
        if (this.closedStamp[nIdx] === s) continue;

        const cType = cellType[nIdx];
        if (cType === CELL_WALL || cType === CELL_DOCK) continue;
        if (blocked[nIdx] === 1 && nIdx !== goal) continue;

        // Carrying robots must NOT travel through stored rack slots (except exiting start / entering goal)
        if (carrying && cType === CELL_STORAGE && nIdx !== goal) {
          continue;
        }

        let stepCost = 1.0;
        if (!carrying && cType === CELL_STORAGE) {
          stepCost = 1.05; // empty robots can freely drive under stored racks
        }
        // Keep passing/returning robots out of station queues and other station pads
        if (nIdx !== goal) {
          if (cType === CELL_QUEUE) {
            stepCost += carrying ? 20.0 : 4.0;
          } else if (cType === CELL_STATION) {
            stepCost += carrying ? 26.0 : 6.0;
          }
        }
        // When rerouting around congestion, steer around occupied cells
        if (occupancy && nIdx !== goal) {
          const occ = occupancy[nIdx];
          if (occ !== -1 && occ !== ignoreRobotIdx) {
            const distFromStart = Math.abs(nx - sx) + Math.abs(ny - sy);
            stepCost += distFromStart <= 6 ? 12.0 : 3.0;
          }
        }

        const dir = laneDir[nIdx];
        const moveD = MOVE_DIR[d];
        if (dir !== DIR_ANY && dir !== 0 && dir !== moveD) {
          if (carrying && !relaxOneWay) {
            // Check if opposite direction: strongly discourage / disallow on one-way lanes
            const opposite =
              (dir === DIR_N && moveD === DIR_S) ||
              (dir === DIR_S && moveD === DIR_N) ||
              (dir === DIR_E && moveD === DIR_W) ||
              (dir === DIR_W && moveD === DIR_E);
            if (opposite) {
              stepCost += 24.0; // allows rare exit if surrounded, prefers legal lane loop
            } else {
              stepCost += 1.6; // crossing lane perpendicular
            }
          } else {
            stepCost += 0.35;
          }
        }

        const tentativeG = curG + stepCost;
        if (this.openStamp[nIdx] !== s || tentativeG < this.gScore[nIdx]) {
          this.parent[nIdx] = cur;
          this.gScore[nIdx] = tentativeG;
          const f = tentativeG + Math.abs(gx - nx) + Math.abs(gy - ny);
          this.fScore[nIdx] = f;
          this.openStamp[nIdx] = s;
          push(nIdx, f);
        }
      }
    }

    // Fallback to closest reachable cell if goal was temporarily isolated by blocked aisles
    if (bestFallback !== start) {
      return this.reconstruct(bestFallback, start);
    }
    return [];
  }

  private reconstruct(goal: number, start: number): number[] {
    const out: number[] = [];
    let cur = goal;
    let guard = 0;
    while (cur !== -1 && cur !== start && guard < 4000) {
      out.push(cur);
      cur = this.parent[cur];
      guard++;
    }
    out.reverse();
    return out;
  }
}
