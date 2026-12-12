/**
 * Schließt 1-Pixel-Lücken in Wegen (eine billige Variante von morphologischem Closing).
 * Ein blockierter Pixel wird begehbar, wenn zwei gegenüberliegende Nachbarn
 * begehbar sind (links/rechts, oben/unten oder diagonal). Er bekommt die höheren
 * Kosten der beiden. Wege werden dabei nicht breiter, und Barrieren ab 2 px
 * Breite bleiben erhalten.
 */
export function fillGaps(cost: Float32Array, width: number, height: number): Float32Array {
  const out = cost.slice();
  for (let y = 1; y < height - 1; y++) {
    const row = y * width;
    for (let x = 1; x < width - 1; x++) {
      const i = row + x;
      if (cost[i] !== Infinity) continue;

      const pairs: [number, number][] = [
        [i - 1, i + 1],
        [i - width, i + width],
        [i - width - 1, i + width + 1],
        [i - width + 1, i + width - 1],
      ];
      let best = Infinity;
      for (const [a, b] of pairs) {
        const ca = cost[a];
        const cb = cost[b];
        if (ca !== Infinity && cb !== Infinity) best = Math.min(best, Math.max(ca, cb));
      }
      out[i] = best;
    }
  }
  return out;
}

/**
 * Sucht den nächstgelegenen begehbaren Pixel um (x, y), höchstens `maxRadius` Pixel entfernt.
 * Gibt den Index zurück oder -1.
 */
export function snapToWalkable(
  cost: Float32Array,
  width: number,
  height: number,
  x: number,
  y: number,
  maxRadius = 40,
): number {
  const cx = Math.round(x);
  const cy = Math.round(y);
  let bestIdx = -1;
  let bestD2 = Infinity;

  for (let r = 0; r <= maxRadius; r++) {
    // Ring mit Chebyshev-Radius r absuchen
    for (let dy = -r; dy <= r; dy++) {
      const yy = cy + dy;
      if (yy < 0 || yy >= height) continue;
      const step = Math.abs(dy) === r ? 1 : 2 * r || 1;
      for (let dx = -r; dx <= r; dx += step) {
        const xx = cx + dx;
        if (xx < 0 || xx >= width) continue;
        const i = yy * width + xx;
        if (cost[i] === Infinity) continue;
        const d2 = dx * dx + dy * dy;
        if (d2 < bestD2) {
          bestD2 = d2;
          bestIdx = i;
        }
      }
    }
    // Ein Treffer im Ring r ist höchstens r·√2 entfernt; weiter außen kann nichts Näheres kommen.
    if (bestIdx !== -1 && Math.sqrt(bestD2) <= r + 1) break;
  }
  return bestIdx;
}
