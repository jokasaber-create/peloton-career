import * as THREE from 'three';
import { landRand as rand } from '../engine/landscape';

const TAU = Math.PI * 2;
/** Straight ahead at the start of a course, as an angle round the ring. */
const AHEAD = -Math.PI / 2;

/** One mountain standing alone above low country. */
export interface Massif {
  /** Off the first direction of the road. */
  offRad: number;
  heightM: number;
  widthRad: number;
}

/** Height a lone mountain adds at this angle: broad shoulders, longer on one side, and a clear summit. */
export function massifHeight(m: Massif, a: number): number {
  const off = Math.atan2(Math.sin(a - AHEAD - m.offRad), Math.cos(a - AHEAD - m.offRad));
  const u = Math.abs(off) / (off > 0 ? m.widthRad * 1.5 : m.widthRad);
  if (u >= 1) return 0;
  const bell = 0.5 + 0.5 * Math.cos(u * Math.PI);
  return m.heightM * (bell * 0.75 + (1 - u) ** 1.6 * 0.25);
}

const CELLS = 84;

/** Rock towers round the horizon: share of the full height at this angle. They crown long walls, with green saddles between the groups. */
export function spireShare(a: number, seed: number): number {
  const x = (((a % TAU) + TAU) % TAU) * (CELLS / TAU);
  const group = THREE.MathUtils.smoothstep(Math.sin((x / CELLS) * TAU * 5 + seed) + 0.45 * Math.sin((x / CELLS) * TAU * 11 + seed * 2), -0.55, 0.7);
  let tower = 0;
  for (let k = -1; k <= 1; k++) {
    const cell = Math.floor(x) + k;
    const i = ((cell % CELLS) + CELLS) % CELLS;
    const half = 0.42 + rand(i * 3.7 + seed) * 0.5;
    const off = Math.abs(x - cell - 0.5 - (rand(i * 1.9 + seed) - 0.5) * 0.5) / half;
    // Some end in a point, some in a flat top
    const blunt = 0.12 + rand(i * 8.1 + seed) * 0.4;
    const wall = off < blunt ? 1 - off * 0.12 : (1 - blunt * 0.12) * Math.max(0, 1 - (off - blunt) / (1 - blunt)) ** 0.7;
    tower = Math.max(tower, wall * (0.45 + rand(i * 5.3 + seed) * 0.55));
  }
  return group * (0.34 + 0.66 * tower);
}
