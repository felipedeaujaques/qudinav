import { astar } from './astar';
import { decodeCosts } from './decode';
import { fillGaps, snapToWalkable } from './morph';
import { simplify } from './simplify';
import type { RouteRequest, RouteResponse } from '../worker/protocol';

/**
 * Die komplette Pipeline ohne DOM- und Worker-Abhängigkeit:
 * dekodieren → Lücken schließen → einrasten → A* → vereinfachen.
 * Läuft im Worker, lässt sich aber auch direkt in Tests aufrufen.
 */
export function route(req: RouteRequest): RouteResponse {
  const { id, width, height, classes } = req;
  const rgba = new Uint8ClampedArray(req.rgba);

  let t = performance.now();
  const decoded = decodeCosts(rgba, classes);
  const tDecode = performance.now() - t;

  t = performance.now();
  const cost = fillGaps(decoded, width, height);
  const tFill = performance.now() - t;

  t = performance.now();
  const start = snapToWalkable(cost, width, height, req.start[0], req.start[1]);
  const goal = snapToWalkable(cost, width, height, req.goal[0], req.goal[1]);
  const timingsSoFar = { decode: tDecode, fill: tFill };

  if (start === -1) return { id, ok: false, reason: 'start-blocked', timings: { ...timingsSoFar, search: 0 } };
  if (goal === -1) return { id, ok: false, reason: 'goal-blocked', timings: { ...timingsSoFar, search: 0 } };

  const minCost = Math.min(...classes.map((c) => c.cost ?? Infinity));
  const result = astar(cost, width, height, start, goal, minCost);
  const tSearch = performance.now() - t;
  const timings = { ...timingsSoFar, search: tSearch };

  if (!result) return { id, ok: false, reason: 'no-path', timings };

  const pts: [number, number][] = Array.from(result.path, (i) => [i % width, (i / width) | 0]);
  return {
    id,
    ok: true,
    path: simplify(pts, 1.5),
    cost: result.cost,
    expanded: result.expanded,
    timings,
  };
}
