import { NextAction, OpenMove, Situation } from './raceHud';

/** Calm instructions stay at least this long, so there is time to read them and act. */
export const CUE_HOLD_SEC = 4;
/** An urgent one gives way to another one after this. With nothing to follow it, it stays as long as the rest. */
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
    const isVoid = cur !== null && ((isPaced && cur.hasWatts) || (isDropped && cur.isBunchCue));
    const isInstant = next !== null && (next.isUrgent || next.isInstant);
    const holdSec = cur?.isUrgent && next !== null ? URGENT_HOLD_SEC : CUE_HOLD_SEC;
    if (cur && !isVoid && !isInstant && nowSec - this.sinceSec < holdSec) return cur;
    this.shown = next;
    this.sinceSec = nowSec;
    return next;
  }
}

/** An attack is a question for this long. Who has not gone by then does not want to. */
const ASK_SEC = 9;
/** A man who drifts in and out of reach is not asked about before he has been away for this long. */
const ASK_AFTER_SEC = 1.5;

/** Each attack is asked about once, or the question comes and goes with every metre the gap changes. */
export class MoveQuestion {
  private moveSec = NaN;
  private openSec = Infinity;
  private askedSec = Infinity;

  /** `moveStartSec` tells one attack from the next. A rider who goes for it hears about it for as long as it lasts. */
  update(move: OpenMove | null, moveStartSec: number, isSurging: boolean, nowSec: number): OpenMove | null {
    if (moveStartSec !== this.moveSec) {
      this.moveSec = moveStartSec;
      this.openSec = Infinity;
      this.askedSec = Infinity;
    }
    if (move === null) {
      this.openSec = Infinity;
      return null;
    }
    this.openSec = Math.min(this.openSec, nowSec);
    if (isSurging) return move;
    if (nowSec - this.openSec < ASK_AFTER_SEC) return null;
    this.askedSec = Math.min(this.askedSec, nowSec);
    return nowSec - this.askedSec < ASK_SEC ? move : null;
  }
}

/** The pill at the top keeps its words this long, so that a group that opens and closes is not told twice. */
export class SituationHold {
  private shown: Situation | null = null;
  private sinceSec = -Infinity;

  update(next: Situation | null, nowSec: number): Situation | null {
    const cur = this.shown;
    const isSame = cur?.lead.replace(/\d+/g, '#') === next?.lead.replace(/\d+/g, '#');
    if (cur && !isSame && nowSec - this.sinceSec < CUE_HOLD_SEC) return cur;
    if (!isSame) this.sinceSec = nowSec;
    this.shown = next;
    return next;
  }
}

const CONTACT_SEC = 3;

/** Whether the player has lost the bunch. A gap that opens and closes at the back of it does not count until it lasts. */
export class ContactHold {
  private isOn = false;
  private sameSec = 0;

  constructor(private readonly holdSec = CONTACT_SEC) {}

  update(isOnNow: boolean, nowSec: number): boolean {
    if (isOnNow === this.isOn) this.sameSec = nowSec;
    else if (nowSec - this.sameSec >= this.holdSec) {
      this.isOn = isOnNow;
      this.sameSec = nowSec;
    }
    return this.isOn;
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
