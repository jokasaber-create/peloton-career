import { SceneryLandmark, SceneryPart, StageBiome, StageLandscape } from '../types/game';

export type StretchKind = 'open' | 'avenue' | 'wood' | 'hedges' | 'village';

export interface Stretch {
  kind: StretchKind;
  fromM: number;
  toM: number;
  /** 0..1, picks species and small variations so two avenues do not look alike */
  seed: number;
}

/** How often each kind of country comes by, per landscape. */
const MIX: Record<StageBiome, Array<[StretchKind, number]>> = {
  boulevard: [['avenue', 0.32], ['open', 0.28], ['hedges', 0.16], ['wood', 0.1], ['village', 0.14]],
  hills: [['wood', 0.36], ['hedges', 0.26], ['open', 0.18], ['village', 0.13], ['avenue', 0.07]],
  coastal: [['open', 0.46], ['wood', 0.24], ['hedges', 0.14], ['village', 0.16]],
  alpine: [['wood', 0.52], ['open', 0.36], ['village', 0.12]],
};
/** A landscape of its own brings its own mix: here a wood may be an olive grove, and hedges a vineyard. */
const LAND_MIX: Record<StageLandscape, Array<[StretchKind, number]>> = {
  tuscany: [['avenue', 0.26], ['hedges', 0.24], ['open', 0.22], ['wood', 0.18], ['village', 0.1]],
  riviera: [['village', 0.27], ['open', 0.26], ['wood', 0.19], ['hedges', 0.16], ['avenue', 0.12]],
  fjord: [['open', 0.36], ['wood', 0.28], ['village', 0.2], ['hedges', 0.08], ['avenue', 0.08]],
  sierra: [['open', 0.52], ['wood', 0.2], ['village', 0.16], ['hedges', 0.12]],
  basque: [['wood', 0.28], ['open', 0.32], ['hedges', 0.18], ['village', 0.16], ['avenue', 0.06]],
  autumn: [['wood', 0.4], ['avenue', 0.2], ['open', 0.18], ['village', 0.12], ['hedges', 0.1]],
  provence: [['open', 0.28], ['hedges', 0.24], ['wood', 0.2], ['avenue', 0.14], ['village', 0.14]],
  dolomites: [['wood', 0.4], ['open', 0.42], ['village', 0.12], ['hedges', 0.06]],
  highlands: [['open', 0.48], ['wood', 0.22], ['hedges', 0.16], ['village', 0.14]],
  flanders: [['open', 0.28], ['village', 0.22], ['hedges', 0.22], ['wood', 0.16], ['avenue', 0.12]],
  pyrenees: [['open', 0.44], ['wood', 0.34], ['village', 0.14], ['hedges', 0.08]],
};
/** One crop may rule the fields of a course; it is grown where hedges or vines would stand. */
export type StageCrop = 'sunflower' | 'lavender';
const COURSE_CROPS: Record<string, StageCrop> = {
  'sunflower-sprint': 'sunflower',
  'provence-lavender': 'lavender',
};
export const cropOf = (stageId: string): StageCrop | undefined => COURSE_CROPS[stageId];
const CROP_MIX: Record<StageCrop, Array<[StretchKind, number]>> = {
  sunflower: [['hedges', 0.46], ['avenue', 0.2], ['open', 0.16], ['village', 0.1], ['wood', 0.08]],
  lavender: [['hedges', 0.48], ['avenue', 0.18], ['open', 0.16], ['village', 0.1], ['wood', 0.08]],
};
const LENGTH: Record<StretchKind, [number, number]> = {
  open: [260, 520],
  avenue: [280, 560],
  wood: [240, 520],
  hedges: [220, 420],
  village: [150, 240],
};

export function landRand(n: number): number {
  const x = Math.sin(n * 127.1 + 311.7) * 43758.5453123;
  return x - Math.floor(x);
}

/** Splits a course into woods, open country, avenues and villages. The same course always looks the same. */
export function planLandscape(biome: StageBiome, totalM: number, courseSeed: number, landscape?: StageLandscape, crop?: StageCrop): Stretch[] {
  const mix = crop ? CROP_MIX[crop] : landscape ? LAND_MIX[landscape] : MIX[biome];
  const out: Stretch[] = [];
  let d = 0;
  let last: StretchKind | null = null;
  for (let i = 0; d < totalM; i++) {
    const roll = landRand(courseSeed + i * 3.7 + 1);
    // Never the same twice in a row, so there is always something new coming
    const options = mix.filter(([k]) => k !== last);
    const sum = options.reduce((a, [, w]) => a + w, 0);
    let pick = options[options.length - 1][0];
    let acc = 0;
    for (const [k, w] of options) {
      acc += w / sum;
      if (roll < acc) {
        pick = k;
        break;
      }
    }
    const [lo, hi] = LENGTH[pick];
    const len = lo + (hi - lo) * landRand(courseSeed + i * 5.3 + 2);
    out.push({ kind: pick, fromM: d, toM: Math.min(totalM, d + len), seed: landRand(courseSeed + i * 7.9 + 3) });
    d += len;
    last = pick;
  }
  return out;
}

type Side = 1 | -1;

/** The scenery of a course in metres of road: stretches for the plan, waters, towns and single landmarks. */
export interface Places {
  stretches: Stretch[];
  lakes: Array<{ fromM: number; toM: number; side?: Side }>;
  towns: Array<{ fromM: number; toM: number }>;
  landmarks: Array<{ kind: SceneryLandmark; atM: number; side?: Side }>;
}

/** Turns kilometres into metres of this length of the course, so every place keeps its spot along the profile. */
export function placesOf(scenery: SceneryPart[] | undefined, scale: number, totalM: number): Places {
  const out: Places = { stretches: [], lakes: [], towns: [], landmarks: [] };
  for (const p of scenery ?? []) {
    const fromM = Math.min(totalM, p.fromKm * 1000 * scale);
    if (!('toKm' in p)) {
      out.landmarks.push({ kind: p.kind, atM: fromM, side: p.side });
      continue;
    }
    const toM = Math.min(totalM, p.toKm * 1000 * scale);
    if (p.kind === 'lake') out.lakes.push({ fromM, toM, side: p.side });
    if (p.kind === 'town') out.towns.push({ fromM, toM });
    out.stretches.push({ kind: p.kind === 'lake' ? 'open' : p.kind === 'town' ? 'village' : p.kind, fromM, toM, seed: landRand(p.fromKm * 7.3) });
  }
  return out;
}

/** Leftovers of the random plan shorter than this go to their neighbour. */
const SLIVER_M = 60;

/** Lets the named places take over their part of the plan. */
export function withPlaces(plan: Stretch[], stretches: Stretch[]): Stretch[] {
  let out = plan;
  for (const p of stretches) {
    const before = out.filter((s) => s.fromM < p.fromM).map((s) => ({ ...s, toM: Math.min(s.toM, p.fromM) }));
    const after = out.filter((s) => s.toM > p.toM).map((s) => ({ ...s, fromM: Math.max(s.fromM, p.toM) }));
    const mid = { ...p };
    const prev = before[before.length - 1];
    if (prev && (prev.kind === p.kind || prev.toM - prev.fromM < SLIVER_M)) mid.fromM = before.pop()!.fromM;
    if (after[0] && (after[0].kind === p.kind || after[0].toM - after[0].fromM < SLIVER_M)) mid.toM = after.shift()!.toM;
    out = [...before, mid, ...after];
  }
  return out;
}

export function stretchAt(plan: Stretch[], distM: number): Stretch {
  for (const s of plan) if (distM < s.toM) return s;
  return plan[plan.length - 1];
}
