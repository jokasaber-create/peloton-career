/**
 * How a bunch judges the chase behind a break on a flat road. It works back from the line: so many metres to close
 * with so much road left asks for a certain speed. While that is little nobody hurries; from then on the pace goes up
 * until the gap closes as fast as it has to. Some days they have a poor eye for it, or start too late, or the legs of
 * the men in front do not allow it, and then the break stays away.
 */
export interface ChaseJudge {
  /** How much of the speed that is needed they believe in: below 1 they think they have more time than they have. */
  eye: number;
  /** Hardest tempo the teams are willing to ride for it. */
  hardest: number;
  /** Closing speed at which the chase starts, m/s. */
  startMs: number;
  isOn: boolean;
  push: number;
  closingMs: number;
  lastGapM: number;
  /** Closing speed the bunch does not mind while nobody chases, m/s. */
  driftMs: number;
  /** What it takes off its tempo so as not to ride the break down by accident. */
  ease: number;
}

/** With a sharper eye than this the finale is ridden without looking round. */
const DOUBT_BELOW_EYE = 0.85;
const DOUBT_PER_EYE = 2.2;

/** They want him back this far from the line, in time to line up for the sprint. */
const CATCH_AT_M = 1100;
const CLOSING_TAU_SEC = 8;
const BASE_TEMPO = 0.9;
const PUSH_PER_SEC = 0.012;
const PUSH_BACK_PER_SEC = 0.02;
/** A full bunch is faster than a few men at the same effort, so it sits up when the gap falls before anybody chases. */
const EASE_PER_SEC = 0.006;
/** Some bunches keep it on a short string, others let it hang. Read from the day already drawn, so hill races keep theirs. */
const DRIFT_LEAST_MS = -0.1;
const DRIFT_SPAN_MS = 0.4;
const EASE_BACK_PER_SEC = 0.01;
const EASE_MAX = 0.16;

/** A strong group with favourites is up the road: their teams stop working, and those who are left misjudge it more often. */
export function weakenChase(j: ChaseJudge): void {
  j.eye *= 0.72;
  j.hardest -= 0.06;
}

/** `will` is -1 for teams that look at each other, 1 for ruthless ones; `hunt` comes from the kind of day. */
export function drawChaseJudge(will: number, hunt: number, raceM: number, rng: () => number): ChaseJudge {
  const day = rng() + rng() - 1;
  // On a short course there is little time to get organised
  const hurry = Math.max(0, Math.min(1, (12000 - raceM) / 5000));
  return {
    eye: Math.max(0.35, 0.86 + will * 0.1 + day * 0.25 + hunt * 2.5 - hurry * 0.3),
    hardest: 1.12 + will * 0.05 + day * 0.06 + hunt - hurry * 0.055,
    startMs: 0.42 - will * 0.1 + rng() * 0.25 + hurry * 0.25,
    isOn: false,
    push: 0,
    closingMs: 0,
    lastGapM: -1,
    driftMs: DRIFT_LEAST_MS + ((Math.abs(day) * 7) % 1) * DRIFT_SPAN_MS + Math.max(0, will) * 0.15,
    ease: 0,
  };
}

/** Speed at which the gap has to close from here, m/s. */
export function neededClosingMs(gapM: number, toGoM: number, bunchMs: number): number {
  return Math.max(0, gapM) / Math.max(20, (toGoM - CATCH_AT_M) / Math.max(5, bunchMs));
}

/** Back to its own tempo bit by bit: a chase, or no break left to hold off. */
export function stopEasing(j: ChaseJudge, dtSec: number): void {
  j.ease = Math.max(0, j.ease - EASE_BACK_PER_SEC * dtSec);
}

/** Bunch tempo for the catch, or null while there is no hurry. Call it in every step while the break is away. */
export function stepChaseJudge(j: ChaseJudge, gapM: number, toGoM: number, bunchMs: number, dtSec: number): number | null {
  if (j.lastGapM >= 0) {
    // A man who joins the break or drops out of it moves the gap by a jump that says nothing about the pace
    const ms = Math.max(-3, Math.min(3, (j.lastGapM - gapM) / Math.max(1e-6, dtSec)));
    j.closingMs += (ms - j.closingMs) * Math.min(1, dtSec / CLOSING_TAU_SEC);
  }
  j.lastGapM = gapM;
  const wantMs = neededClosingMs(gapM, toGoM, bunchMs) * j.eye;
  if (!j.isOn && wantMs < j.startMs) {
    j.ease = Math.max(0, Math.min(EASE_MAX, j.ease + (j.closingMs - j.driftMs) * EASE_PER_SEC * dtSec));
    return null;
  }
  j.isOn = true;
  stopEasing(j, dtSec);
  const missMs = wantMs - j.closingMs;
  j.push = Math.max(0, Math.min(j.hardest - BASE_TEMPO, j.push + missMs * (missMs > 0 ? PUSH_PER_SEC : PUSH_BACK_PER_SEC) * dtSec));
  return BASE_TEMPO + j.push;
}

/** The same poor eye shows in the finale: sprint teams that still believe in the catch wait for each other. 0 none, 1 a lot. */
export const finaleDoubt = (j: ChaseJudge): number => Math.max(0, Math.min(1, (DOUBT_BELOW_EYE - j.eye) * DOUBT_PER_EYE));
