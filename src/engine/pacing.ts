import { getDistanceScaleFactor } from '../data/stages';
import { DistanceScale, RiderCalibration, StageDefinition } from '../types/game';
import { CourseSpline } from './CourseSpline';

/** Share of FTP a rider can hold for a given time, from experience rather than from a personal model. */
const CURVE: ReadonlyArray<readonly [number, number]> = [
  [60, 1.45], [120, 1.25], [180, 1.19], [300, 1.13], [480, 1.09], [720, 1.06], [1200, 1.03], [1800, 1.0], [3600, 0.95],
];

export function sustainableFtpPct(durationSec: number): number {
  if (durationSec <= CURVE[0][0]) return CURVE[0][1];
  for (let i = 1; i < CURVE.length; i++) {
    const [t1, p1] = CURVE[i];
    if (durationSec > t1) continue;
    const [t0, p0] = CURVE[i - 1];
    // Straight in log time, which is close to how power falls off
    return p0 + ((p1 - p0) * Math.log(durationSec / t0)) / Math.log(t1 / t0);
  }
  return CURVE[CURVE.length - 1][1];
}

export interface Climb {
  startM: number;
  endM: number;
  avgGradePct: number;
  /** The climb takes the riders all the way to the finish. */
  isToFinish: boolean;
}

const CLIMB_STEP_M = 20;
const CLIMB_MIN_GRADE_PCT = 3;
/** Shorter flat spots than this belong to the climb. */
const CLIMB_BRIDGE_M = 120;
const CLIMB_MIN_GAIN_M = 12;
const CLIMB_MIN_LENGTH_M = 250;

/** A flat resort road after the top does not change what the climb is: the last effort of the day. */
const SUMMIT_RUN_IN_M = 400;
const SUMMIT_RUN_IN_SHARE = 0.12;

/** All climbs worth pacing on a course, found once before the race. */
export function findClimbs(spline: CourseSpline): Climb[] {
  const climbs: Climb[] = [];
  const total = spline.totalLengthM;
  const sample = spline.sampleAtDistance(0);
  let start = -1;
  let end = 0;
  const close = () => {
    if (start < 0) return;
    const gain = spline.sampleAtDistance(end).position.y - spline.sampleAtDistance(start).position.y;
    if (end - start >= CLIMB_MIN_LENGTH_M && gain >= CLIMB_MIN_GAIN_M) {
      climbs.push({ startM: start, endM: end, avgGradePct: (gain / (end - start)) * 100, isToFinish: end > total - Math.max(SUMMIT_RUN_IN_M, total * SUMMIT_RUN_IN_SHARE) });
    }
    start = -1;
  };
  for (let d = 0; d <= total; d += CLIMB_STEP_M) {
    spline.sampleAtDistanceInto(d, sample);
    if (sample.gradePct >= CLIMB_MIN_GRADE_PCT) {
      if (start < 0) start = d;
      end = d + CLIMB_STEP_M;
    } else if (start >= 0 && d - end > CLIMB_BRIDGE_M) {
      close();
    }
  }
  end = Math.min(end, total);
  close();
  return climbs;
}

/** Speed on a steady gradient at this power, by weighing drag, rolling and gravity against it. */
export function steadySpeedMs(powerW: number, massKg: number, gradePct: number, cda = 0.3): number {
  let lo = 1;
  let hi = 25;
  for (let i = 0; i < 24; i++) {
    const v = (lo + hi) / 2;
    const need = v * (massKg * 9.81 * (gradePct / 100 + 0.004) + 0.6 * cda * v * v);
    if (need > powerW * 0.97) hi = v;
    else lo = v;
  }
  return lo;
}

export type PaceState = 'UNDER' | 'ON PACE' | 'OVER';

export interface PaceTarget {
  kind: 'climb' | 'tt';
  lowW: number;
  highW: number;
  /** Planned time for the whole effort. */
  durationSec: number;
}

/** Keeps something for the rest of the race when the climb is not the end of it. */
const NOT_TO_FINISH_PCT = 0.95;

export function planClimb(climb: Climb, ftp: number, riderKg: number, bikeKg: number): PaceTarget {
  const lengthM = climb.endM - climb.startM;
  let durationSec = 300;
  let pct = 1;
  for (let i = 0; i < 4; i++) {
    pct = sustainableFtpPct(durationSec) * (climb.isToFinish ? 1 : NOT_TO_FINISH_PCT);
    durationSec = lengthM / steadySpeedMs(ftp * pct, riderKg + bikeKg, climb.avgGradePct);
  }
  return band('climb', ftp * pct, durationSec);
}

export function planTimeTrial(lengthM: number, avgGradePct: number, ftp: number, riderKg: number, bikeKg: number): PaceTarget {
  let durationSec = 1200;
  let pct = 1;
  for (let i = 0; i < 4; i++) {
    pct = sustainableFtpPct(durationSec);
    durationSec = lengthM / steadySpeedMs(ftp * pct, riderKg + bikeKg, avgGradePct, 0.24);
  }
  return band('tt', ftp * pct, durationSec);
}

function band(kind: PaceTarget['kind'], centreW: number, durationSec: number): PaceTarget {
  const round5 = (w: number) => Math.round(w / 5) * 5;
  return { kind, lowW: round5(centreW * 0.96), highW: round5(centreW * 1.04), durationSec };
}

/** A time trial is won by pushing a little into the hills and resting a little on the way down. */
export function terrainShiftPct(gradePct: number): number {
  return Math.max(-0.12, Math.min(0.08, gradePct * 0.02));
}

/** `previous` widens the band it came from, so the word does not flicker at the edge. */
export function paceState(powerW: number, target: PaceTarget, shiftPct: number, previous: PaceState | null): PaceState {
  const low = target.lowW * (1 + shiftPct);
  const high = target.highW * (1 + shiftPct);
  const slack = previous === 'ON PACE' ? 0.015 * low : 0;
  if (powerW < low - slack) return 'UNDER';
  if (powerW > high + slack) return 'OVER';
  return 'ON PACE';
}

/** Flat riding in the bunch, and what a rider alone in the wind can hold to the line. */
const BUNCH_LOW_PCT = 0.6;
const BUNCH_HIGH_PCT = 0.68;
const DEFAULT_BIKE_KG = 8;

export interface StagePacing {
  /** Every climb worth pacing with its target, in race metres. Empty in a time trial. */
  climbs: Array<{ climb: Climb; target: PaceTarget }>;
  /** The effort that decides the day: the whole time trial or the hardest climb. Null on a flat road race. */
  key: PaceTarget | null;
  /** Watts for sitting in the bunch on calm flat roads; null in a time trial. */
  bunch: { lowW: number; highW: number } | null;
}

/** The targets the race HUD will show, worked out before the start. Pure: same input, same answer. */
export function planStagePacing(
  stage: StageDefinition,
  distanceScale: DistanceScale,
  calibration: Pick<RiderCalibration, 'ftp' | 'weightKg'>,
  bikeKg = DEFAULT_BIKE_KG
): StagePacing {
  return planCoursePacing(stage, new CourseSpline(stage, getDistanceScaleFactor(distanceScale)), calibration, bikeKg);
}

/** The same on a course that is already built. */
export function planCoursePacing(
  stage: Pick<StageDefinition, 'format'>,
  spline: CourseSpline,
  calibration: Pick<RiderCalibration, 'ftp' | 'weightKg'>,
  bikeKg = DEFAULT_BIKE_KG
): StagePacing {
  const { ftp, weightKg } = calibration;
  if (stage.format === 'tt') {
    const total = spline.totalLengthM;
    const rise = spline.sampleAtDistance(total).position.y - spline.sampleAtDistance(0).position.y;
    return { climbs: [], key: planTimeTrial(total, (rise / total) * 100, ftp, weightKg, bikeKg), bunch: null };
  }
  const climbs = findClimbs(spline).map((climb) => ({ climb, target: planClimb(climb, ftp, weightKg, bikeKg) }));
  let key: PaceTarget | null = null;
  let hardest = 0;
  for (const { climb, target } of climbs) {
    const load = (climb.endM - climb.startM) * climb.avgGradePct * (climb.isToFinish ? 2 : 1);
    if (load > hardest) {
      hardest = load;
      key = target;
    }
  }
  const round5 = (w: number) => Math.round(w / 5) * 5;
  return { climbs, key, bunch: { lowW: round5(ftp * BUNCH_LOW_PCT), highW: round5(ftp * BUNCH_HIGH_PCT) } };
}

/** What a rider alone can hold from here to the line, as a band. */
export function planSolo(leftM: number, speedMs: number, ftp: number): { lowW: number; highW: number } {
  const target = band('tt', ftp * sustainableFtpPct(Math.max(60, leftM / Math.max(6, speedMs))) * 0.98, 0);
  return { lowW: target.lowW, highW: target.highW };
}
