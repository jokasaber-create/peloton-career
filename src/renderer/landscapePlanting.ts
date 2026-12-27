import { landRand as rand, Stretch } from '../engine/landscape';
import type { Species } from './treeShapes';
import type { DetailContext } from './worldDetails';

/** Plants one tree; an orderly one keeps its size and `yaw`, a wild one turns and grows as it likes. */
export type PutTree = (sp: Species, distM: number, lat: number, size?: number, orderly?: boolean, yaw?: number) => void;

type Mix = Array<[Species, number]>;

/** What grows where, for each kind of country the plan of a landscape can hold. */
export interface Planting {
  /** Woods stand wild; a grove stands in rows. */
  wood: { mix: Mix; stepM: number; rows: number; rowGapM: number; edgeM: number; size: number; fill: number; isGrove?: boolean; under?: Mix };
  avenue: { species: Species[]; stepM: number; latM: number };
  /** Rows alongside the road: a hedge is one row, a vineyard many. */
  rows: { species: Species; stepM: number; latM: number; rows: number; rowGapM: number; size: number; lone: Mix; loneEveryM: number };
  village: Mix;
  open: { clump: Mix; everyM: number; size: number; shrubs: Mix; shrubEveryM: number; shrubChance: number };
  far: { row: Mix; copse: Mix; copseSize: number; scatter?: { mix: Mix; everyM: number; perStep: number; chance: number } };
  /** May stand between the road and the sea. */
  seaside: Species[];
  /** Above this share of the climb only the undergrowth is left. */
  treelineShare?: number;
  /** Colours the crowns are multiplied by, so a wood is never one colour. */
  tints?: Partial<Record<Species, string[]>>;
}

export function pickFrom(mix: Mix, r: number): Species {
  const sum = mix.reduce((a, [, w]) => a + w, 0);
  let acc = 0;
  for (const [sp, w] of mix) {
    acc += w / sum;
    if (r < acc) return sp;
  }
  return mix[mix.length - 1][0];
}

export function plantLandscape(ctx: DetailContext, p: Planting, plan: Stretch[], put: PutTree) {
  const { spline, biome } = ctx;
  let k = 0;
  const along = (s: Stretch, step: number, f: (d: number, side: number) => void) => {
    for (let d = s.fromM + step / 2; d < s.toM; d += step) {
      for (const side of [-1, 1]) {
        k++;
        f(d, side);
      }
    }
  };
  let highest = -Infinity;
  let lowest = Infinity;
  for (let i = 0; i < 40; i++) {
    const y = spline.sampleAtDistance((i / 39) * spline.totalLengthM).position.y;
    highest = Math.max(highest, y);
    lowest = Math.min(lowest, y);
  }
  const lineM = lowest + (highest - lowest) * (p.treelineShare ?? 2);
  // Near the top a tree gives way to low growth, and only here and there
  const grow: PutTree = (sp, d, lat, size, orderly, yaw) => {
    const above = p.treelineShare !== undefined && spline.sampleAtDistance(d).position.y > lineM;
    if (!above) put(sp, d, lat, size, orderly, yaw);
    else if (rand(k * 1.3 + lat) > 0.4) put(pickFrom(p.open.shrubs, rand(k + 5.5)), d, lat, 0.9);
  };

  plan.forEach((s, si) => {
    if (s.kind === 'avenue') {
      const sp = p.avenue.species[Math.floor(s.seed * p.avenue.species.length)];
      along(s, p.avenue.stepM, (d, side) => {
        if (rand(k + si) > 0.06) grow(sp, d + (rand(k) - 0.5) * 0.9, side * (p.avenue.latM + (rand(k + 5) - 0.5) * 0.5), 1, true);
      });
    } else if (s.kind === 'wood') {
      const w = p.wood;
      along(s, w.stepM, (d, side) => {
        for (let row = 0; row < w.rows; row++) {
          if (rand(k * 1.9 + row) > w.fill) continue;
          const loose = w.isGrove ? 0.9 : 5;
          grow(pickFrom(w.mix, rand(k * 1.3 + row * 7.1)), d + (rand(k + row * 3 + 8) - 0.5) * loose * 1.4, side * (w.edgeM + row * w.rowGapM + rand(k + row * 5 + 14) * loose), w.size);
        }
        if (w.under && rand(k + 2) > 0.45) grow(pickFrom(w.under, rand(k + 3)), d + rand(k) * 6, side * (w.edgeM - 1.8 + rand(k + 4) * 2.4), 0.9 + rand(k + 6) * 0.5);
      });
    } else if (s.kind === 'hedges') {
      const r = p.rows;
      along(s, r.stepM, (d, side) => {
        // Now and then a gap in all the rows at once: the way in for the tractor
        if (Math.sin(d * 0.045 + si + side) < -0.93) return;
        for (let row = 0; row < r.rows; row++) grow(r.species, d, side * (r.latM + row * r.rowGapM), r.size, true, Math.PI / 2);
      });
      along(s, r.loneEveryM, (d, side) => {
        if (rand(k + 5) > 0.45) grow(pickFrom(r.lone, rand(k + 9)), d + rand(k) * 20, side * (r.latM - 0.6 + (r.rows > 1 ? r.rows * r.rowGapM + 3 : 0) + rand(k + 1) * 3), 0.95);
      });
    } else if (s.kind === 'village') {
      along(s, 24, (d, side) => {
        if (rand(k + 5) > 0.4) grow(pickFrom(p.village, rand(k + 3)), d + 11, side * (22 + rand(k + 1) * 9), 0.85);
      });
      // Out by the pavement on the side where no houses stand
      if (biome === 'coastal') along(s, 15, (d, side) => side > 0 && grow(p.avenue.species[0], d, 7.6, 1, true));
    } else {
      const o = p.open;
      along(s, o.everyM, (d, side) => {
        if (rand(k + 5) < 0.3) return;
        const lat = side * (14 + rand(k + 1) * 24);
        const n = 1 + Math.floor(rand(k + 2) * 4);
        for (let i = 0; i < n; i++) grow(pickFrom(o.clump, rand(k + i * 3 + 71)), d + i * 6 + rand(k + i) * 5, lat + side * rand(k + i + 6) * 7, o.size);
      });
    }
    // Low growth wanders over the open verges of every stretch without rows or houses
    if (s.kind === 'open' || s.kind === 'avenue') {
      along(s, p.open.shrubEveryM, (d, side) => {
        if (rand(k + 3) < p.open.shrubChance) grow(pickFrom(p.open.shrubs, rand(k + 13)), d + rand(k) * 5, side * (8 + rand(k + 1) * 6), 0.7 + rand(k + 2) * 0.6);
      });
    }

    // Beyond the first field: a line of trees, a copse, or loose growth over the slopes
    const f = p.far;
    if (f.scatter) {
      const c = f.scatter;
      along(s, c.everyM, (d, side) => {
        for (let i = 0; i < c.perStep; i++) if (rand(k * 1.7 + i) < c.chance) grow(pickFrom(c.mix, rand(k + i * 9 + 4)), d + rand(k + i) * c.everyM, side * (36 + rand(k + i * 5 + 9) * 105), 1);
      });
    }
    if (s.kind === 'wood' || f.row.length === 0) return;
    for (const side of [-1, 1]) {
      const lat = side * (62 + rand(si + side * 3 + 20) * 46);
      const slant = (rand(si + side * 7 + 40) - 0.5) * 0.16;
      const row = pickFrom(f.row, rand(si + side + 9));
      along(s, 9, (d, sd) => {
        if (sd === side && rand(k + 2) > 0.2) grow(row, d, lat + (d - s.fromM) * slant + rand(k) * 4, 0.95);
      });
      if (rand(si + side * 5) > 0.35) {
        const mid = s.fromM + (s.toM - s.fromM) * rand(si + 60 + side);
        for (let i = 0; i < 22; i++) {
          k++;
          grow(pickFrom(f.copse, rand(k + 71)), mid + (rand(k) - 0.5) * 90, side * (112 + rand(k + 8) * 52), f.copseSize);
        }
      }
    }
  });
}
