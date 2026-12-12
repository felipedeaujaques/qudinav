/** Douglas-Peucker, iterativ, damit lange Pfade den Stack nicht sprengen. */
export function simplify(points: [number, number][], tolerance = 1.5): [number, number][] {
  if (points.length <= 2) return points.slice();

  const keep = new Uint8Array(points.length);
  keep[0] = 1;
  keep[points.length - 1] = 1;
  const tol2 = tolerance * tolerance;
  const stack: [number, number][] = [[0, points.length - 1]];

  while (stack.length > 0) {
    const [a, b] = stack.pop()!;
    let maxD2 = 0;
    let idx = -1;
    for (let i = a + 1; i < b; i++) {
      const d2 = segDist2(points[i], points[a], points[b]);
      if (d2 > maxD2) {
        maxD2 = d2;
        idx = i;
      }
    }
    if (idx !== -1 && maxD2 > tol2) {
      keep[idx] = 1;
      stack.push([a, idx], [idx, b]);
    }
  }

  return points.filter((_, i) => keep[i] === 1);
}

function segDist2(p: [number, number], a: [number, number], b: [number, number]): number {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const len2 = dx * dx + dy * dy;
  let t = len2 === 0 ? 0 : ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / len2;
  t = Math.max(0, Math.min(1, t));
  const ex = a[0] + t * dx - p[0];
  const ey = a[1] + t * dy - p[1];
  return ex * ex + ey * ey;
}
