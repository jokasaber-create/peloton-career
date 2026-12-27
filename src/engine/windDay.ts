import { RoadSector, StageDefinition } from '../types/game';
import { CourseSpline } from './CourseSpline';
import { paveRaceSectors } from './peloton/roadConditions';

/**
 * Wind that turns during the race, on some days. It changes slowly over a stretch of road, the radio tells about it
 * some minutes before it matters, and the race rides on `stage`, a copy of the course that carries the wind of now.
 */
export type WindTurn = 'rise' | 'fade' | 'turn';

export interface WindDay {
  kind: WindTurn;
  /** The course with the wind and the crosswind sectors of this moment. Everything that shows wind reads it. */
  readonly stage: StageDefinition;
  readonly text: string;
  /** Metres from the start: when it is told and begins to change, when it has changed, and when a rising wind drops again. */
  readonly fromM: number;
  readonly toM: number;
  readonly dropFromM: number;
  readonly dropToM: number;
  readonly before: Wind;
  readonly after: Wind;
  readonly late: Wind;
  readonly sectorsAfter: RoadSector[] | undefined;
  isTold: boolean;
}

interface Wind {
  ms: number;
  deg: number;
}

/** How often it happens: a crosswind that comes up on a flat course, one that dies on a windy course, or a harmless turn. */
const RISE_CHANCE = 0.18;
const FADE_CHANCE = 0.4;
const TURN_CHANCE = 0.22;
/** The radio is this far ahead of the change, about two and a half minutes. */
const TELL_BEFORE_M = 1700;
/** A side wind needs a road that keeps its direction, and no climb, where the hill already decides. */
const STRAIGHT_RAD = 0.5;
const LEVEL_PCT = 2.5;
const LEVEL_BEFORE_M = 300;
const DROP_OVER_M = 900;
const DEG = 180 / Math.PI;

/** Mean direction of a stretch, and how far the road turns away from it. */
function headingOf(spline: CourseSpline, fromM: number, toM: number): { rad: number; spread: number } {
  const headings: number[] = [];
  let x = 0;
  let y = 0;
  for (let i = 0; i <= 12; i++) {
    const h = spline.sampleAtDistance(fromM + ((toM - fromM) * i) / 12).headingRad;
    headings.push(h);
    x += Math.cos(h);
    y += Math.sin(h);
  }
  const rad = Math.atan2(y, x);
  const spread = Math.max(...headings.map((h) => Math.abs(Math.atan2(Math.sin(h - rad), Math.cos(h - rad)))));
  return { rad, spread };
}

/** The steepest place of a stretch, up or down, in percent. */
function steepestOf(spline: CourseSpline, fromM: number, toM: number): number {
  let steepest = 0;
  for (let i = 0; i <= 16; i++) steepest = Math.max(steepest, Math.abs(spline.sampleAtDistance(Math.max(0, fromM + ((toM - fromM) * i) / 16)).gradePct));
  return steepest;
}

/** The same direction, written so that the wind takes the short way round. */
function nearestDeg(deg: number, fromDeg: number): number {
  return fromDeg + ((((deg - fromDeg) % 360) + 540) % 360) - 180;
}

export function drawWindDay(stage: StageDefinition, spline: CourseSpline, rng: () => number, forced?: WindTurn | 'steady'): WindDay | null {
  if (stage.format === 'tt' || forced === 'steady') return null;
  const roll = rng();
  const totalM = spline.totalLengthM;
  const kmToM = 1000 * spline.scaleFactor;
  const before: Wind = { ms: stage.windSpeedMs, deg: stage.windDirectionDeg };
  const isFlat = stage.biome === 'coastal' || stage.biome === 'boulevard';
  const make = (w: Pick<WindDay, 'kind' | 'text' | 'fromM' | 'toM' | 'after' | 'sectorsAfter'> & Partial<WindDay>): WindDay => ({
    stage: { ...stage }, before, late: w.after, dropFromM: Infinity, dropToM: Infinity, isTold: false, ...w,
  });

  const sectors = stage.crosswindSectors;
  if (sectors) {
    if (sectors.length < 2 || (forced ? forced !== 'fade' : roll > FADE_CHANCE)) return null;
    const last = sectors[sectors.length - 1];
    const toM = last.fromKm * kmToM;
    const fromM = Math.max(sectors[sectors.length - 2].toKm * kmToM, toM - TELL_BEFORE_M);
    const road = headingOf(spline, toM, last.toKm * kmToM).rad * DEG;
    const isHead = rng() < 0.5;
    return make({
      kind: 'fade', fromM, toM, sectorsAfter: sectors.slice(0, -1),
      after: { ms: 4.5, deg: nearestDeg(isHead ? road : road + 180, before.deg) },
      text: `The wind is turning. No crosswind on the ${last.label}, it comes from ${isHead ? 'the front' : 'behind'} there`,
    });
  }

  if (isFlat && stage.profile === undefined && !paveRaceSectors(stage) && (forced ? forced === 'rise' : roll < RISE_CHANCE)) {
    let best: { a: number; b: number; rad: number; spread: number } | null = null;
    for (let k = 0; k < 8; k++) {
      const a = totalM * (0.46 + rng() * 0.18);
      const b = a + totalM * (0.08 + rng() * 0.03);
      const h = headingOf(spline, a, b);
      if (steepestOf(spline, a - LEVEL_BEFORE_M, b) > LEVEL_PCT) continue;
      if (!best || h.spread < best.spread) best = { a, b, ...h };
    }
    if (best && best.spread < STRAIGHT_RAD) {
      const right = nearestDeg(best.rad * DEG + 90, before.deg);
      const left = nearestDeg(best.rad * DEG - 90, before.deg);
      const after = { ms: 6.6 + rng() * 1.1, deg: Math.abs(right - before.deg) < Math.abs(left - before.deg) ? right : left };
      const fromM = Math.max(totalM * 0.12, best.a - TELL_BEFORE_M);
      return make({
        kind: 'rise', fromM, toM: best.a, after, late: { ms: 3.5, deg: after.deg }, dropFromM: best.b, dropToM: Math.min(totalM, best.b + DROP_OVER_M),
        sectorsAfter: [{ label: 'open road', fromKm: best.a / kmToM, toKm: best.b / kmToM }],
        text: `The wind is getting up and turning. Crosswind in ${((best.a - fromM) / 1000).toFixed(1)} km, be in the first 15 by then`,
      });
    }
  }
  if (forced ? forced !== 'turn' : roll < RISE_CHANCE || roll > RISE_CHANCE + TURN_CHANCE) return null;
  const toM = totalM * (0.5 + rng() * 0.25);
  const road = headingOf(spline, totalM * 0.88, totalM).rad * DEG;
  const isHead = rng() < 0.5;
  return make({
    kind: 'turn', fromM: Math.max(totalM * 0.12, toM - TELL_BEFORE_M), toM, sectorsAfter: undefined,
    after: { ms: 4 + rng(), deg: nearestDeg(isHead ? road : road + 180, before.deg) },
    text: `The wind is turning. ${isHead ? 'Headwind' : 'Tailwind'} on the run-in`,
  });
}

const blend = (a: Wind, b: Wind, x: number, out: StageDefinition) => {
  const s = Math.max(0, Math.min(1, x));
  out.windSpeedMs = a.ms + (b.ms - a.ms) * s;
  out.windDirectionDeg = a.deg + (b.deg - a.deg) * s;
};

/** Sets the wind of now, by where the bunch is. Returns the radio message once. */
export function stepWindDay(w: WindDay, bunchM: number): string | null {
  if (bunchM < w.fromM) return null;
  if (bunchM > w.dropFromM) blend(w.after, w.late, (bunchM - w.dropFromM) / Math.max(1, w.dropToM - w.dropFromM), w.stage);
  else blend(w.before, w.after, (bunchM - w.fromM) / Math.max(1, w.toM - w.fromM), w.stage);
  if (w.isTold) return null;
  w.isTold = true;
  w.stage.crosswindSectors = w.sectorsAfter;
  return w.text;
}

/** A wind that came up and dropped again leaves an ordinary flat race behind, once the bunch is one again. */
export function endWindDay(w: WindDay, bunchM: number, isTogether: boolean): void {
  if (w.kind === 'rise' && isTogether && bunchM > w.dropToM) w.stage.crosswindSectors = undefined;
}
