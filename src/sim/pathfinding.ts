import {
  CELL_CHARGER,
  CELL_DOCK,
  CELL_QUEUE,
  CELL_STATION,
  CELL_STORAGE,
  CELL_WALL,
  MASK_E,
  MASK_N,
  MASK_S,
  MASK_W,
  WarehouseMap,
  cellIdx,
  cellX,
  cellY,
} from './map';

const DX = [0, 1, 0, -1];
const DY = [-1, 0, 1, 0];
const MOVE_MASK = [MASK_N, MASK_E, MASK_S, MASK_W];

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
   * Computes a route from (sx, sy) to (gx, gy) on the directed traffic graph.
   * - Enforces map.allowedDirs strictly for BOTH carrying and empty robots so
   *   two-robot head-on swaps cannot occur on lanes, intersections, or queues.
   * - Only allows leaving start/entering goal against allowedDirs when that
   *   endpoint is a CELL_STORAGE or CELL_CHARGER dead-end stub.
   * - Carrying robots stay off storage slots except start/goal.
   * - Applies optional congestionCost (smoothed per-cell load) and occupancy
   *   penalties identically for every strategy.
   */
  findPath(
    sx: number,
    sy: number,
    gx: number,
    gy: number,
    carrying: boolean,
    relaxOneWay = false,
    maxExpansions = 4800,
    occupancy?: Int32Array,
    ignoreRobotIdx = -1,
    congestionCost?: Float32Array,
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

    const { cellType, allowedDirs, blocked } = this.map;
    const w = this.w;
    const h = this.h;
    const startIsStub = cellType[start] === CELL_STORAGE || cellType[start] === CELL_CHARGER;
    const goalIsStub = cellType[goal] === CELL_STORAGE || cellType[goal] === CELL_CHARGER;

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
      const curMask = allowedDirs[cur];
      const curIsStartStub = cur === start && startIsStub;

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

        // Strict directed-graph edge check (only bypass for storage/charger endpoint stubs or emergency blocked aisles)
        const dirOk = (curMask & MOVE_MASK[d]) !== 0;
        const stubException =
          curIsStartStub || (nIdx === goal && goalIsStub);
        if (!dirOk && !stubException && !relaxOneWay) {
          continue;
        }

        let stepCost = 1.0;
        if (!dirOk && !stubException) {
          // Emergency relaxation when a dynamic aisle block isolates a region
          stepCost += 40.0;
        }
        if (!carrying && cType === CELL_STORAGE && nIdx !== goal) {
          stepCost += 0.25; // slight preference for open lanes over under-rack transit
        }
        // Keep passing/returning robots out of station queues and other station pads
        if (nIdx !== goal) {
          if (cType === CELL_QUEUE) {
            stepCost += carrying ? 24.0 : 8.0;
          } else if (cType === CELL_STATION) {
            stepCost += carrying ? 32.0 : 12.0;
          }
        }
        // Congestion-aware routing: smoothed historical/active load across lanes
        if (congestionCost && nIdx !== goal) {
          const load = congestionCost[nIdx];
          if (load > 0.05) {
            stepCost += Math.min(8.0, load * 1.4);
          }
        }
        // Immediate occupancy avoidance around congested neighbors
        if (occupancy && nIdx !== goal) {
          const occ = occupancy[nIdx];
          if (occ !== -1 && occ !== ignoreRobotIdx) {
            const distFromStart = Math.abs(nx - sx) + Math.abs(ny - sy);
            stepCost += distFromStart <= 6 ? 6.0 : 1.5;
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
