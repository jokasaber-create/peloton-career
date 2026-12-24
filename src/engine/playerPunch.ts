/**
 * The first seconds of an acceleration by the player. A bunch reacts late and a rider leaves it with the speed of the
 * slipstream, so a real change of pace is felt at once: he picks up speed faster, and the wind bites gradually.
 * The watts are never touched, and holding the same power for long gives nothing: it takes a change of pace.
 */
export interface PunchState {
  /** What the legs have been doing lately, in watts. */
  baseW: number;
  /** Seconds since the jump, Infinity when there is none. */
  sinceSec: number;
  /** 0..1, how hard the jump is. */
  strength: number;
  /** Shelter he had when he went. */
  launchDraft: number;
  /** Seconds of easy riding since the last one. */
  restSec: number;
}

const BASE_SEC = 14;
const JUMP_FROM_FTP = 1.1;
const JUMP_OVER_BASE = 1.18;
/** Full effect this far (in FTP) above where a jump begins. */
const FULL_AT_FTP = 0.45;
const REST_SEC = 15;
const REST_BELOW_FTP = 1.02;
const ACCEL_SEC = 9;
const SLING_SEC = 7;
const FRONT_SHELTER = 0.2;
const FRONT_HOLD_SEC = 15;
const PUNCH_SEC = 25;

export const createPunch = (): PunchState => ({ baseW: -1, sinceSec: Infinity, strength: 0, launchDraft: 0, restSec: REST_SEC });

export function stepPunch(p: PunchState, watts: number, ftp: number, draft: number, dtSec: number): void {
  if (p.baseW < 0) p.baseW = watts;
  p.sinceSec += dtSec;
  if (watts < ftp * REST_BELOW_FTP) {
    p.restSec += dtSec;
    // Easing off ends it
    if (p.sinceSec > 1.5) p.sinceSec = Infinity;
  } else if (p.sinceSec === Infinity && p.restSec >= REST_SEC && watts > ftp * JUMP_FROM_FTP && watts > p.baseW * JUMP_OVER_BASE) {
    p.sinceSec = 0;
    p.restSec = 0;
    p.strength = 0;
    p.launchDraft = draft;
  }
  if (p.sinceSec < PUNCH_SEC) {
    const want = Math.max(0, Math.min(1, 0.35 + (0.65 * (watts / ftp - JUMP_FROM_FTP)) / FULL_AT_FTP));
    p.strength += (want - p.strength) * Math.min(1, dtSec * 4);
  } else {
    p.sinceSec = Infinity;
    p.strength = 0;
  }
  p.baseW += (watts - p.baseW) * Math.min(1, dtSec / BASE_SEC);
}

/** How much quicker he gains speed than his weight alone allows: 1 = nothing extra. */
export function punchAccel(p: PunchState): number {
  return p.sinceSec < ACCEL_SEC ? 1 + 0.9 * p.strength * Math.min(1, (ACCEL_SEC - p.sinceSec) / 3) : 1;
}

/** The least shelter he has: the slipstream he comes out of, then a little help while the bunch looks round. */
export function punchShelter(p: PunchState): number {
  if (p.sinceSec >= PUNCH_SEC) return 0;
  const sling = p.launchDraft * Math.max(0, 1 - p.sinceSec / SLING_SEC);
  const front = FRONT_SHELTER * Math.min(1, (PUNCH_SEC - p.sinceSec) / (PUNCH_SEC - FRONT_HOLD_SEC));
  return p.strength * Math.max(sling, front);
}
