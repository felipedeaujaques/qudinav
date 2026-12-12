import { MinHeap } from './heap';

const SQRT2 = Math.SQRT2;

export interface AStarResult {
  /** Pixelindizes vom Start zum Ziel. */
  path: Int32Array;
  cost: number;
  expanded: number;
}

/**
 * A* auf einem Kostenraster mit 8 Nachbarn.
 * - Kanten kosten den Mittelwert der Pixelkosten, diagonal ×√2.
 * - Diagonalen dürfen keine Ecken schneiden (beide orthogonalen Nachbarn müssen begehbar sein),
 *   sonst schlüpft die Route durch Lücken zwischen Barrieren.
 * - Heuristik: Oktil-Distanz × kleinste Pixelkosten, damit bleibt sie zulässig.
 */
export function astar(
  cost: Float32Array,
  width: number,
  height: number,
  start: number,
  goal: number,
  minCost = 1,
): AStarResult | null {
  const n = width * height;
  if (cost[start] === Infinity || cost[goal] === Infinity) return null;

  const g = new Float32Array(n).fill(Infinity);
  const came = new Int32Array(n).fill(-1);
  const closed = new Uint8Array(n);
  const heap = new MinHeap(4096);

  const gx = goal % width;
  const gy = (goal / width) | 0;
  const h = (i: number): number => {
    const dx = Math.abs((i % width) - gx);
    const dy = Math.abs(((i / width) | 0) - gy);
    return minCost * (dx + dy + (SQRT2 - 2) * Math.min(dx, dy));
  };

  g[start] = 0;
  heap.push(h(start), start);
  let expanded = 0;

  while (heap.size > 0) {
    const cur = heap.pop();
    if (closed[cur]) continue;
    closed[cur] = 1;
    expanded++;
    if (cur === goal) break;

    const cx = cur % width;
    const cy = (cur / width) | 0;
    const cc = cost[cur];
    const gc = g[cur];

    const left = cx > 0;
    const right = cx < width - 1;
    const up = cy > 0;
    const down = cy < height - 1;

    const openL = left && cost[cur - 1] !== Infinity;
    const openR = right && cost[cur + 1] !== Infinity;
    const openU = up && cost[cur - width] !== Infinity;
    const openD = down && cost[cur + width] !== Infinity;

    // orthogonal
    if (openL) relax(cur - 1, 1);
    if (openR) relax(cur + 1, 1);
    if (openU) relax(cur - width, 1);
    if (openD) relax(cur + width, 1);
    // diagonal, ohne Ecken zu schneiden
    if (openU && openL) relax(cur - width - 1, SQRT2);
    if (openU && openR) relax(cur - width + 1, SQRT2);
    if (openD && openL) relax(cur + width - 1, SQRT2);
    if (openD && openR) relax(cur + width + 1, SQRT2);

    function relax(nb: number, dist: number): void {
      if (closed[nb]) return;
      const cn = cost[nb];
      if (cn === Infinity) return;
      const tentative = gc + dist * 0.5 * (cc + cn);
      if (tentative < g[nb]) {
        g[nb] = tentative;
        came[nb] = cur;
        heap.push(tentative + h(nb), nb);
      }
    }
  }

  if (!closed[goal]) return null;

  let len = 1;
  for (let i = goal; i !== start; i = came[i]) len++;
  const path = new Int32Array(len);
  for (let i = goal, k = len - 1; k >= 0; i = came[i], k--) path[k] = i;

  return { path, cost: g[goal], expanded };
}
