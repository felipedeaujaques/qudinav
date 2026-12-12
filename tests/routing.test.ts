import { describe, expect, it } from 'vitest';
import { astar } from '../src/routing/astar';
import { decodeCosts } from '../src/routing/decode';
import { fillGaps, snapToWalkable } from '../src/routing/morph';
import { route } from '../src/routing/route';
import { simplify } from '../src/routing/simplify';
import type { CostClass } from '../src/worker/protocol';

const CLASSES: CostClass[] = [
  { r: 0, name: 'blocked', cost: null },
  { r: 80, name: 'grass', cost: 2 },
  { r: 120, name: 'main', cost: 1.5 },
  { r: 160, name: 'minor', cost: 1.1 },
  { r: 200, name: 'foot', cost: 1 },
];

/** Baut ein Kostenraster aus ASCII: '.' Fußweg, 'g' Wiese, '#' blockiert. */
function grid(rows: string[]): { cost: Float32Array; w: number; h: number } {
  const h = rows.length;
  const w = rows[0].length;
  const cost = new Float32Array(w * h);
  rows.forEach((row, y) =>
    [...row].forEach((ch, x) => {
      cost[y * w + x] = ch === '#' ? Infinity : ch === 'g' ? 2 : 1;
    }),
  );
  return { cost, w, h };
}

describe('decodeCosts', () => {
  it('rundet R-Werte auf die nächste Klasse', () => {
    const rgba = new Uint8ClampedArray([200, 0, 0, 255, 185, 0, 0, 255, 30, 0, 0, 255, 40, 0, 0, 255]);
    const cost = decodeCosts(rgba, CLASSES);
    expect(Array.from(cost)).toEqual([1, 1, Infinity, Infinity]); // 40 = Gleichstand → blockiert
  });
});

describe('astar', () => {
  it('läuft um eine Wand herum', () => {
    const { cost, w, h } = grid([
      '.....',
      '.###.',
      '.#...',
      '.#.#.',
      '...#.',
    ]);
    const res = astar(cost, w, h, 2 * w + 2, 0, 1)!;
    expect(res).not.toBeNull();
    expect(res.path[0]).toBe(2 * w + 2);
    expect(res.path[res.path.length - 1]).toBe(0);
    for (const i of res.path) expect(cost[i]).not.toBe(Infinity);
  });

  it('schneidet keine Ecken zwischen zwei Barrieren', () => {
    const { cost, w, h } = grid([
      '.#',
      '#.',
    ]);
    expect(astar(cost, w, h, 0, 3, 1)).toBeNull();
  });

  it('bevorzugt den Fußweg vor der Abkürzung über die Wiese', () => {
    const { cost, w, h } = grid([
      '.......',
      '.ggggg.',
      '.ggggg.',
      '.ggggg.',
      '.......',
    ]);
    const res = astar(cost, w, h, 2 * w, 2 * w + 6, 1)!;
    const overGrass = Array.from(res.path).filter((i) => cost[i] === 2).length;
    expect(overGrass).toBe(0);
  });
});

describe('fillGaps', () => {
  it('schließt 1-Pixel-Lücken, aber keine 2-Pixel-Barriere', () => {
    const { cost, w, h } = grid([
      '#####',
      '..#..',
      '#####',
      '.##..',
      '#####',
    ]);
    const out = fillGaps(cost, w, h);
    expect(out[1 * w + 2]).toBe(1); // Lücke geschlossen
    expect(out[3 * w + 1]).toBe(Infinity); // 2-px-Wand bleibt
  });
});

describe('snapToWalkable', () => {
  it('findet den nächsten begehbaren Pixel', () => {
    const { cost, w, h } = grid([
      '#####',
      '#####',
      '####.',
    ]);
    expect(snapToWalkable(cost, w, h, 1, 1)).toBe(2 * w + 4);
  });
});

describe('simplify', () => {
  it('reduziert eine gerade Linie auf zwei Punkte', () => {
    const pts: [number, number][] = Array.from({ length: 50 }, (_, i) => [i, i]);
    expect(simplify(pts)).toEqual([[0, 0], [49, 49]]);
  });
});

describe('route (komplette Pipeline)', () => {
  it('findet eine Route über ein gerendertes Raster', () => {
    const w = 300;
    const h = 200;
    const rgba = new Uint8ClampedArray(w * h * 4);
    const paint = (x: number, y: number, r: number) => (rgba[(y * w + x) * 4] = r);
    // Fußweg oben quer, Nebenstraße rechts runter, Fußweg unten zurück
    for (let x = 10; x < 290; x++) for (let y = 20; y < 23; y++) paint(x, y, 200);
    for (let y = 20; y < 180; y++) for (let x = 287; x < 290; x++) paint(x, y, 160);
    for (let x = 10; x < 290; x++) for (let y = 177; y < 180; y++) paint(x, y, 200);

    const res = route({ id: 1, width: w, height: h, rgba: rgba.buffer, classes: CLASSES, start: [12, 21], goal: [12, 178] });
    expect(res.ok).toBe(true);
    if (res.ok) {
      const xs = res.path.map((p) => p[0]);
      expect(Math.max(...xs)).toBeGreaterThan(280); // muss über die rechte Straße
    }
  });

  it('meldet, wenn der Start nirgends an einem Weg liegt', () => {
    const rgba = new Uint8ClampedArray(100 * 100 * 4);
    const res = route({ id: 2, width: 100, height: 100, rgba: rgba.buffer, classes: CLASSES, start: [50, 50], goal: [10, 10] });
    expect(res.ok).toBe(false);
  });
});
