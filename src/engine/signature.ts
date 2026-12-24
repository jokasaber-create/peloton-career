import { CareerState, RiderTypeId, StageDefinition } from '../types/game';
import { CourseSpline } from './CourseSpline';
import { findClimbs } from './pacing';
import { SIGNATURE_BONUS } from './riderType';

const SPRINT_FROM_M = 500;
const SPRINT_FTP_PCT = 1.2;
/** Length of the climb on the full course: a shorter race day does not turn a long climb into a short one. */
export const SHORT_CLIMB_M = 2000;
const KOM_NEAR_M = 250;
/** Alone in front from this lead on, and until it has shrunk to the second value. */
const ALONE_ON_M = 15;
const ALONE_OFF_M = 8;
/** Seconds the condition must hold before the signature starts, and must be gone before it stops. */
const HOLD: Record<RiderTypeId, { on: number; off: number }> = {
  sprinter: { on: 0, off: 1 },
  climber: { on: 0, off: 0 },
  puncheur: { on: 0, off: 0 },
  rouleur: { on: 2, off: 4 },
};

/** The signature of the player in one race. Made once, then updated in place. */
export interface SignatureState {
  type: RiderTypeId;
  bonus: number;
  isActive: boolean;
  /** Seconds the wish has differed from `isActive`. */
  pendingSec: number;
  /** Where on the road it counts, for climbers and puncheurs. */
  zones: { fromM: number; toM: number }[];
}

export interface SignatureMoment {
  distanceM: number;
  toGoM: number;
  watts: number;
  ftp: number;
  isTimeTrial: boolean;
  isInBreak: boolean;
  /** Metres to the nearest rider behind when nobody is in front, otherwise 0 or less. */
  leadM: number;
}

export function createSignature(career: Pick<CareerState, 'specialty'>, stage: StageDefinition, spline: CourseSpline): SignatureState | undefined {
  const s = career.specialty;
  if (!s) return undefined;
  // Read off the full course: on a short race day the smallest hills are too short to be found as climbs
  const f = spline.scaleFactor;
  const climbs = s.type === 'climber' || s.type === 'puncheur' ? findClimbs(f === 1 ? spline : new CourseSpline(stage, 1)) : [];
  const koms = stage.lines.filter((l) => l.type === 'kom').map((l) => l.distKm * 1000);
  const zones =
    s.type === 'climber'
      ? climbs
          // A climb with a KOM line on it, or the one the race finishes on
          .filter((c) => c.isToFinish || koms.some((k) => k > c.startM - KOM_NEAR_M && k < c.endM + KOM_NEAR_M))
          .map((c) => ({ fromM: (c.endM - (c.endM - c.startM) / 3) * f, toM: c.endM * f }))
      : s.type === 'puncheur'
      ? climbs.filter((c) => c.endM - c.startM < SHORT_CLIMB_M).map((c) => ({ fromM: c.startM * f, toM: c.endM * f }))
      : [];
  return { type: s.type, bonus: SIGNATURE_BONUS[s.signature], isActive: false, pendingSec: 0, zones };
}

function isWanted(s: SignatureState, m: SignatureMoment): boolean {
  if (s.type === 'sprinter') return m.toGoM <= SPRINT_FROM_M && m.watts > m.ftp * SPRINT_FTP_PCT;
  if (s.type === 'rouleur') return m.isTimeTrial || m.isInBreak || m.leadM >= (s.isActive ? ALONE_OFF_M : ALONE_ON_M);
  for (let i = 0; i < s.zones.length; i++) if (m.distanceM >= s.zones[i].fromM && m.distanceM < s.zones[i].toM) return true;
  return false;
}

/** Moves the signature on by one step and returns what the power is worth now. */
export function stepSignature(s: SignatureState, m: SignatureMoment, dtSec: number): number {
  if (isWanted(s, m) === s.isActive) s.pendingSec = 0;
  else {
    s.pendingSec += dtSec;
    if (s.pendingSec >= (s.isActive ? HOLD[s.type].off : HOLD[s.type].on)) {
      s.isActive = !s.isActive;
      s.pendingSec = 0;
    }
  }
  return s.isActive ? 1 + s.bonus : 1;
}
