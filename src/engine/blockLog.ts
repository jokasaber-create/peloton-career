import { WorkoutInterval } from '../types/game';
import { isWorkBlock } from '../data/workouts';

/** One hard block as it was ridden. */
export interface RiddenBlock {
  label: string;
  avgW: number;
  /** Average target; null for a free sprint. */
  targetW: number | null;
  sec: number;
  isOnTarget: boolean;
}

/** On target for this share of the block earns the tick. */
const ON_TARGET_SHARE = 0.8;
/** The hard blocks count for at least this much of the score. */
const HARD_SHARE = 0.5;
/** Shorter than this was skipped, not ridden. */
const LEAST_SEC = 5;

/** Adds up every block while it is ridden. Ticks at the physics rate, so it makes nothing new. */
export class BlockLog {
  private readonly sec: Float64Array;
  private readonly wattSec: Float64Array;
  private readonly targetSec: Float64Array;
  private readonly hitSec: Float64Array;

  constructor(private readonly intervals: WorkoutInterval[]) {
    this.sec = new Float64Array(intervals.length);
    this.wattSec = new Float64Array(intervals.length);
    this.targetSec = new Float64Array(intervals.length);
    this.hitSec = new Float64Array(intervals.length);
  }

  tick(idx: number, watts: number, targetW: number, isHit: boolean, dtSec: number) {
    if (idx < 0 || idx >= this.sec.length) return;
    this.sec[idx] += dtSec;
    this.wattSec[idx] += watts * dtSec;
    this.targetSec[idx] += targetW * dtSec;
    if (isHit) this.hitSec[idx] += dtSec;
  }

  /**
   * How well the ride kept to the plan, in percent. The hard blocks are half of it however short they are:
   * by the clock alone somebody who missed every 15 s sprint was still told he had been on target.
   */
  score(): number {
    let hardSec = 0, hardHit = 0, easySec = 0, easyHit = 0;
    this.intervals.forEach((iv, i) => {
      if (isWorkBlock(iv)) {
        hardSec += this.sec[i];
        hardHit += this.hitSec[i];
      } else {
        easySec += this.sec[i];
        easyHit += this.hitSec[i];
      }
    });
    if (hardSec + easySec === 0) return 100;
    const byClock = (hardHit + easyHit) / (hardSec + easySec);
    if (hardSec === 0 || easySec === 0) return Math.round(byClock * 100);
    const hardShare = Math.max(HARD_SHARE, hardSec / (hardSec + easySec));
    return Math.round(((hardHit / hardSec) * hardShare + (easyHit / easySec) * (1 - hardShare)) * 100);
  }

  /** The hard blocks that were ridden. A block cut short never gets the tick. */
  ridden(): RiddenBlock[] {
    return this.intervals.flatMap((iv, i) => {
      const sec = this.sec[i];
      if (!isWorkBlock(iv) || sec < LEAST_SEC) return [];
      return {
        label: iv.label,
        avgW: Math.round(this.wattSec[i] / sec),
        targetW: iv.mode === 'free' ? null : Math.round(this.targetSec[i] / sec),
        sec: Math.round(sec),
        isOnTarget: this.hitSec[i] >= iv.durationSec * ON_TARGET_SHARE,
      };
    });
  }
}

const ERG_RESUME_FROM = 0.6;
const ERG_RESUME_SEC = 8;

/** Share of the target the trainer holds right after a pause. */
export function ergResumeFactor(secSinceResume: number): number {
  return ERG_RESUME_FROM + (1 - ERG_RESUME_FROM) * Math.min(1, Math.max(0, secSinceResume / ERG_RESUME_SEC));
}
