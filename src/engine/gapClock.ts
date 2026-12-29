import { LiveRiderSimState } from '../types/game';

/** Road resolution of the first-passage log. Times in between are interpolated. */
const CELL_M = 25;

/** When the front of a group first passed each point of the road. Preallocated, so recording is zero-GC. */
class PassageLog {
  private readonly passedAtSec: Float64Array;
  private frontDistM = 0;
  private frontTimeSec = 0;

  constructor(totalDistanceM: number, frontDistM: number, frontSpeedMs: number) {
    this.passedAtSec = new Float64Array(Math.floor(totalDistanceM / CELL_M) + 2).fill(Infinity);
    this.frontDistM = frontDistM;
    // The front starts up the road, so date the points behind it back in time at its rolling speed
    for (let k = 0; k * CELL_M <= frontDistM && k < this.passedAtSec.length; k++) {
      this.passedAtSec[k] = (k * CELL_M - frontDistM) / Math.max(5, frontSpeedMs);
    }
  }

  /** A rider moved from `fromM` at `fromSec` to `toM` at `toSec`. */
  record(fromM: number, toM: number, fromSec: number, toSec: number) {
    for (let k = Math.floor(fromM / CELL_M) + 1; k * CELL_M <= toM && k < this.passedAtSec.length; k++) {
      const t = fromSec + ((toSec - fromSec) * (k * CELL_M - fromM)) / (toM - fromM);
      if (t < this.passedAtSec[k]) this.passedAtSec[k] = t;
    }
    if (toM > this.frontDistM || (toM === this.frontDistM && toSec < this.frontTimeSec)) {
      this.frontDistM = toM;
      this.frontTimeSec = toSec;
    }
  }

  /** Seconds since the front passed `distM`; at the finish line that is the time behind the winner. */
  secondsSincePassage(distM: number, nowSec: number): number {
    if (distM >= this.frontDistM) return Math.max(0, nowSec - this.frontTimeSec);
    const k = Math.max(0, Math.floor(distM / CELL_M));
    const x0 = k * CELL_M;
    const t0 = this.passedAtSec[k];
    const nextPassed = x0 + CELL_M <= this.frontDistM;
    const x1 = nextPassed ? x0 + CELL_M : this.frontDistM;
    const t1 = nextPassed ? this.passedAtSec[k + 1] : this.frontTimeSec;
    return Math.max(0, nowSec - (t0 + ((t1 - t0) * (distM - x0)) / (x1 - x0)));
  }
}

/** Real time gaps for one race. Create a new one per race, right after the start list. */
export class GapClock {
  /** First rider on the road, whoever it is. */
  readonly lead: PassageLog;
  /** First rider other than the player, i.e. the break even when the player is ahead of it. */
  readonly rivalLead: PassageLog;

  /** `raceSpeedMs` is how fast the road behind the front was ridden, when that is not the speed of this moment. */
  constructor(riders: LiveRiderSimState[], totalDistanceM: number, raceSpeedMs?: number) {
    let first: LiveRiderSimState | undefined;
    let firstRival: LiveRiderSimState | undefined;
    for (const r of riders) {
      if (!first || r.distanceM > first.distanceM) first = r;
      if (!r.isPlayer && (!firstRival || r.distanceM > firstRival.distanceM)) firstRival = r;
    }
    this.lead = new PassageLog(totalDistanceM, first?.distanceM ?? 0, raceSpeedMs ?? first?.speedMs ?? 0);
    this.rivalLead = new PassageLog(totalDistanceM, firstRival?.distanceM ?? 0, raceSpeedMs ?? firstRival?.speedMs ?? 0);
  }

  record(rider: LiveRiderSimState, fromM: number, fromSec: number, toSec: number) {
    this.lead.record(fromM, rider.distanceM, fromSec, toSec);
    if (!rider.isPlayer) this.rivalLead.record(fromM, rider.distanceM, fromSec, toSec);
  }
}
