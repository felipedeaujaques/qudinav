import type { CostClass } from '../worker/protocol';

/**
 * Wandelt RGBA-Pixel in Kosten pro Pixel um.
 * Jeder R-Wert wird auf die nächstgelegene Klasse gerundet, damit geglättete
 * Linienkanten nicht zu Fantasiewerten werden. Bei Gleichstand gewinnt
 * "blockiert" (konservativ). Unpassierbar = Infinity.
 */
export function decodeCosts(rgba: Uint8ClampedArray, classes: CostClass[]): Float32Array {
  if (classes.length === 0) throw new Error('Keine Kostenklassen definiert');

  const lut = new Float32Array(256);
  for (let v = 0; v < 256; v++) {
    let best = classes[0];
    let bestDist = Infinity;
    for (const c of classes) {
      const d = Math.abs(v - c.r);
      if (d < bestDist || (d === bestDist && c.cost === null)) {
        best = c;
        bestDist = d;
      }
    }
    lut[v] = best.cost ?? Infinity;
  }

  const n = rgba.length >> 2;
  const out = new Float32Array(n);
  for (let i = 0; i < n; i++) out[i] = lut[rgba[i << 2]];
  return out;
}
