import { NextAction } from './raceHud';

/** Calm instructions stay at least this long, so there is time to read them and act. */
export const CUE_HOLD_SEC = 4;
/** An urgent one gives way to a calm one after this. */
const URGENT_HOLD_SEC = 2;
export const CHASER_HOLD_SEC = 20;

/** The words without the numbers that count down in them. */
const wording = (a: NextAction) => a.text.replace(/\d+/g, '#');

/**
 * Keeps the next action on screen long enough to be read. Numbers of the same cue stay live, and anything urgent goes
 * straight through. Runs with the HUD, not with the physics.
 */
export class CueHold {
  private shown: NextAction | null = null;
  private sinceSec = -Infinity;

  /**
   * `isPaced`: a climb or time trial target is on screen, so a cue with watts of its own must go at once.
   * `isDropped`: the bunch is gone, and its sprint with it.
   */
  update(next: NextAction | null, nowSec: number, isPaced = false, isDropped = false): NextAction | null {
    const cur = this.shown;
    if (cur && next && wording(cur) === wording(next)) {
      this.shown = next;
      return next;
    }
    const isVoid = cur !== null && ((isPaced && cur.hasWatts) || (isDropped && cur.isBunchSprint));
    const isInstant = next !== null && (next.isUrgent || next.isInstant);
    const holdSec = cur?.isUrgent ? URGENT_HOLD_SEC : CUE_HOLD_SEC;
    if (cur && !isVoid && !isInstant && nowSec - this.sinceSec < holdSec) return cur;
    this.shown = next;
    this.sinceSec = nowSec;
    return next;
  }
}

const CONTACT_SEC = 3;

/** Whether the player has lost the bunch. A gap that opens and closes at the back of it does not count until it lasts. */
export class ContactHold {
  private isLost = false;
  private sameSec = 0;

  update(isLostNow: boolean, nowSec: number): boolean {
    if (isLostNow === this.isLost) this.sameSec = nowSec;
    else if (nowSec - this.sameSec >= CONTACT_SEC) {
      this.isLost = isLostNow;
      this.sameSec = nowSec;
    }
    return this.isLost;
  }
}

/** The team shown as chasing. The work at the front changes hands more often than anyone can follow. */
export class ChaserHold {
  private code: string | null = null;
  private sinceSec = -Infinity;

  update(code: string | null, isBreakOn: boolean, nowSec: number): string | null {
    if (!isBreakOn) this.code = null;
    else if (code !== this.code && (this.code === null || nowSec - this.sinceSec >= CHASER_HOLD_SEC)) {
      this.code = code;
      this.sinceSec = nowSec;
    }
    return this.code;
  }
}
