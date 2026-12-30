import { CareerState, DistanceScale } from '../types/game';

/** The best ride over a whole route: when each twentieth of the road was passed, the finish last. */
export interface RouteBest {
  timeSec: number;
  marksSec: number[];
}

const MARKS = 20;
/** The gap says nothing yet this close to the start. */
const GAP_FROM_M = 250;

/** A short route is another road than a long one, so each length has its own best. */
export const routeBestKey = (routeId: string, scale: DistanceScale): string => `${routeId}@${scale}`;

export const routeBestOf = (career: Pick<CareerState, 'routeBests' | 'distanceScale'>, routeId: string): RouteBest | null =>
  career.routeBests?.[routeBestKey(routeId, career.distanceScale)] ?? null;

/** Keeps what a save holds, as long as it can be ridden against. */
export function readRouteBests(saved: unknown): Record<string, RouteBest> {
  if (!saved || typeof saved !== 'object') return {};
  return Object.fromEntries(
    Object.entries(saved as Record<string, RouteBest>).filter(([, b]) => {
      const marks = b?.marksSec;
      return (
        Array.isArray(marks) &&
        marks.length === MARKS &&
        marks.every((sec, i) => Number.isFinite(sec) && sec > (i > 0 ? marks[i - 1] : 0)) &&
        b.timeSec === marks[MARKS - 1]
      );
    })
  );
}

/** Times a ride over a route and says where the rider's own best ride would be now. Makes nothing new while it ticks. */
export class RouteClock {
  private readonly marksSec: number[] = [];
  private readonly startM: number;
  private readonly stepM: number;
  private distM: number;
  private sec = 0;

  constructor(startM: number, endM: number, readonly best: RouteBest | null) {
    this.startM = startM;
    this.distM = startM;
    this.stepM = Math.max(1, endM - startM) / MARKS;
  }

  tick(distanceM: number, elapsedSec: number) {
    this.distM = distanceM;
    this.sec = elapsedSec;
    // The finish is taken by finish(), so a ride that stops just short never counts
    if (this.marksSec.length < MARKS - 1 && distanceM - this.startM >= (this.marksSec.length + 1) * this.stepM) this.marksSec.push(elapsedSec);
  }

  /** Seconds behind the best ride at this point of the road; below zero is ahead. Null without one, and near the start. */
  gapSec(): number | null {
    const doneM = this.distM - this.startM;
    if (!this.best || doneM < GAP_FROM_M) return null;
    const at = Math.min(MARKS, doneM / this.stepM);
    const i = Math.min(MARKS - 1, Math.floor(at));
    const from = i > 0 ? this.best.marksSec[i - 1] : 0;
    return this.sec - (from + (this.best.marksSec[i] - from) * (at - i));
  }

  /** Where the best ride was after the same time. */
  bestDistM(): number | null {
    if (!this.best) return null;
    const { marksSec } = this.best;
    const i = marksSec.findIndex((sec) => sec > this.sec);
    if (i < 0) return this.startM + MARKS * this.stepM;
    const from = i > 0 ? marksSec[i - 1] : 0;
    return this.startM + (i + (this.sec - from) / (marksSec[i] - from)) * this.stepM;
  }

  /** The whole ride, once the finish is reached. Null when some of the road was not ridden. */
  finish(elapsedSec: number): RouteBest | null {
    if (this.marksSec.length < MARKS - 1 || elapsedSec <= this.marksSec[MARKS - 2]) return null;
    return { timeSec: elapsedSec, marksSec: [...this.marksSec, elapsedSec] };
  }
}

/** "8 s ahead of your best". Whole seconds, so the line stands still while the legs do the same. */
export function routeGapText(gapSec: number): string {
  const s = Math.round(Math.abs(gapSec));
  if (s === 0) return 'Level with your best';
  return `${s} s ${gapSec < 0 ? 'ahead of' : 'behind'} your best`;
}
