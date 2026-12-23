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
      climbs.push({ startM: start, endM: end, avgGradePct: (gain / (end - start)) * 100, isToFinish: end > total - 400 });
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
