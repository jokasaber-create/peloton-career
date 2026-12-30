/**
 * The sprint coach: one short instruction at a time on the way to a sprint line.
 * Pure logic on a small mutable state, evaluated with the HUD (~6 Hz) rather than per physics tick.
 */
import type { LiveRiderSimState } from '../types/game';

export type SprintCue = 'move_up' | 'find_wheel' | 'hold_wheel' | 'get_ready' | 'wind_up' | 'go' | 'keep_pushing' | 'to_the_line';

export const SPRINT_CUE_TEXT: Record<SprintCue, string> = {
  move_up: 'MOVE UP · BE TOP 8',
  find_wheel: 'FIND A WHEEL',
  hold_wheel: 'HOLD THE WHEEL',
  get_ready: 'GET READY…',
  wind_up: 'BUILD TO THE LINE',
  go: 'GO!',
  keep_pushing: 'KEEP PUSHING',
  to_the_line: 'STRONG TO THE LINE',
};

export const FINISH_COACH_M = 1500;
export const INTERMEDIATE_COACH_M = 600;
/** How far around the player another rider still counts as company to sprint against. */
export const COACH_COMPANY_M = 30;
/** Bunch speed on a flat run-in, for plans made before the race. */
export const TYPICAL_RUN_IN_MS = 12.5;

/** An effort of about 15 s wins most: later is too late to come round, earlier and the sprinters go along. */
const MAX_EFFORT_SEC = 15;
/** From the word to the watts, on a trainer. */
const REACTION_SEC = 1.5;
/** Warned this long before the GO. */
const READY_SEC = 4;
/** Average speed gained over the effort on a flat road. A bunch climbs slowly for its legs, so uphill the jump gains nearly as much. */
const FLAT_GAIN_MS = 3.2;
/** Uphill the all-out effort starts late, but from here on nobody gains by waiting: a wheel gives little at that speed. */
const WIND_UP_M = 200;
const GO_MIN_M = 60;
const GO_MAX_M = 400;
const BUNCH_MIN_COMPANY = 5;
const NO_WHEELS_PCT = 4;
/** Asked to move up beyond the first, satisfied at the second: the gap stops the cue from flickering. */
const MOVE_UP_ABOVE_PLACE = 10;
const MOVE_UP_DONE_PLACE = 8;
const MIN_CUE_SEC = 5;
/** An all-out effort this close to the line is the sprint itself, even if it came before the GO. */
const EARLY_JUMP_FACTOR = 1.4;
const SPRINTING_FTP = 1.9;

/** Metres from the line where a maximal effort should start at this speed and gradient. */
export function sprintLaunchDistanceM(speedMs: number, gradePct: number): number {
  const gain = FLAT_GAIN_MS * Math.max(0.8, Math.min(1, 1 - (gradePct - 1) / 20));
  return Math.max(GO_MIN_M, Math.min(GO_MAX_M, (speedMs + gain) * MAX_EFFORT_SEC));
}

/** Metres from the line where the GO comes, with time to react to it. */
export const sprintGoDistanceM = (speedMs: number, gradePct: number): number => sprintLaunchDistanceM(speedMs, gradePct) + speedMs * REACTION_SEC;

export interface SprintCoachInput {
  elapsedSec: number;
  finishM: number;
  /** Metres to the next intermediate sprint; Infinity when there is none. */
  intermediateM: number;
  speedMs: number;
  gradePct: number;
  powerW: number;
  ftp: number;
  /** Riders within COACH_COMPANY_M, ahead or behind. */
  companyCount: number;
  /** Place among the riders around the player, not counting a breakaway up the road. */
  groupPlace: number;
  hasWheelAhead: boolean;
  /** The front of the race for the bunch is out of reach, so the places in this group are all there is. */
  isFrontGone?: boolean;
  /** Lost the bunch: there is no sprint to move up for, only a line to reach. */
  isDropped?: boolean;
  /** Behind his own lead-out man, who does the moving up. */
  isInTrain?: boolean;
}

export interface SprintCoachState {
  cue: SprintCue | null;
  cueSinceSec: number;
  target: 'finish' | 'intermediate' | null;
}

export function createSprintCoach(): SprintCoachState {
  return { cue: null, cueSinceSec: 0, target: null };
}

export function updateSprintCoach(state: SprintCoachState, input: SprintCoachInput): SprintCue | null {
  const target =
    input.finishM <= 0
      ? null
      : input.finishM <= FINISH_COACH_M
      ? 'finish'
      : input.intermediateM > 0 && input.intermediateM <= INTERMEDIATE_COACH_M
      ? 'intermediate'
      : null;
  if (target !== state.target) {
    state.target = target;
    state.cue = null;
    state.cueSinceSec = input.elapsedSec;
  }
  if (!target) return null;

  const next = pickCue(state.cue, target === 'finish' ? input.finishM : input.intermediateM, target, input);
  if (next !== state.cue) {
    const urgent = input.isDropped || next === 'get_ready' || next === 'wind_up' || next === 'go' || next === 'keep_pushing' || next === 'to_the_line';
    if (urgent || state.cue === null || input.elapsedSec - state.cueSinceSec >= MIN_CUE_SEC) {
      state.cue = next;
      state.cueSinceSec = input.elapsedSec;
    }
  }
  return state.cue;
}

function pickCue(
  current: SprintCue | null,
  lineM: number,
  target: 'finish' | 'intermediate',
  input: SprintCoachInput
): SprintCue | null {
  // Once the sprint is on there is no way back to waiting
  if (current === 'keep_pushing' || current === 'to_the_line') return current;
  const goM = sprintGoDistanceM(input.speedMs, input.gradePct);
  const sprinting = input.powerW >= input.ftp * SPRINTING_FTP;
  if (current === 'go') return sprinting ? 'keep_pushing' : 'go';

  if (input.companyCount === 0 || input.isDropped) {
    return target === 'finish' && lineM <= goM ? 'to_the_line' : null;
  }
  if (lineM <= goM) return 'go';
  if (sprinting && lineM <= goM * EARLY_JUMP_FACTOR) return 'keep_pushing';
  if (target === 'finish' && lineM <= WIND_UP_M) return 'wind_up';
  if (lineM <= goM + input.speedMs * READY_SEC) return 'get_ready';
  if (input.isInTrain) return 'hold_wheel';
  if (input.companyCount < BUNCH_MIN_COMPANY) return input.hasWheelAhead ? 'hold_wheel' : null;
  if (!input.isFrontGone && input.groupPlace > (current === 'move_up' ? MOVE_UP_DONE_PLACE : MOVE_UP_ABOVE_PLACE)) return 'move_up';
  // Uphill a wheel saves next to nothing, and the climb target says what to do
  if (input.gradePct >= NO_WHEELS_PCT) return null;
  return input.hasWheelAhead ? 'hold_wheel' : 'find_wheel';
}

/** Whether the stage is likely to come down to a bunch sprint: a flat road race with a flat last kilometre. */
export function isBunchSprintStage(
  stage: { format: string; biome: string },
  finalKmGradePct: number
): boolean {
  return (
    stage.format === 'road' &&
    stage.biome !== 'alpine' &&
    stage.biome !== 'hills' &&
    Math.abs(finalKmGradePct) < 2.5
  );
}

/** The wheel to follow on a flat run-in: from here until the GO. */
export const WHEEL_FROM_M = 2000;
const TRAIN_REACH_M = 18;
/** His own men wait for him, so their wheel is worth more effort. */
const OWN_TRAIN_REACH_M = 40;
const SPRINTER_REACH_M = 15;
const WHEEL_LOST_M = 24;
/** Drawn level with him counts as passed only from here. */
const WHEEL_PASSED_M = -3;
const ON_WHEEL_M = 3.5;
const ON_WHEEL_SIDE_M = 1;
/** Slack before "on the wheel" is taken back. */
const OFF_WHEEL_M = 4.2;
const OFF_WHEEL_SIDE_M = 1.3;
/** The first choice and two changes; after that the ordinary cues are clearer than one more name. */
const MAX_WHEELS = 3;
const NEXT_WHEEL_SEC = 6;
const SAME_GROUP_M = 60;
const MAX_AHEAD_OF_WHEEL = 12;

export interface WheelState {
  /** Index into the start list, -1 for none. */
  target: number;
  picks: number;
  isOn: boolean;
  aheadM: number;
  /** Metres to the right of the player; negative is left. */
  sideM: number;
  lostSec: number;
}

export const createWheelState = (): WheelState => ({ target: -1, picks: 0, isOn: false, aheadM: 0, sideM: 0, lostSec: -Infinity });

/**
 * Chooses the wheel for the finale and keeps to it: the sprinter of the nearest rival train, else the best sprinter
 * close by. Returns true when a new man was chosen. `isOpen` is false when there is no such finale for the player.
 */
export function updateWheel(
  s: WheelState,
  riders: ReadonlyArray<LiveRiderSimState>,
  player: LiveRiderSimState,
  isTrainSprinter: (i: number) => boolean,
  isMoving: (i: number) => boolean,
  isOpen: boolean,
  nowSec: number,
  /** False once there is no time left to get to another wheel; the one he has is kept. */
  canPick = true
): boolean {
  if (!isOpen) {
    s.target = -1;
    s.isOn = false;
    return false;
  }
  /** A good sprinter with a dozen men in front of him is boxed in, and so is who follows him. */
  const isBoxedIn = (i: number) => {
    let ahead = 0;
    for (let j = 0; j < riders.length; j++) {
      const m = riders[j].distanceM - riders[i].distanceM;
      if (m > 0 && m < SAME_GROUP_M) ahead++;
    }
    return ahead > MAX_AHEAD_OF_WHEEL;
  };
  const canServe = (i: number) => !riders[i].isPlayer && !riders[i].finished && !riders[i].isSpent && riders[i].leadoutPeelSide === undefined && !isBoxedIn(i);
  if (s.target >= 0) {
    const aheadM = riders[s.target].distanceM - player.distanceM;
    if (!canServe(s.target) || aheadM > WHEEL_LOST_M || aheadM < WHEEL_PASSED_M) {
      s.target = -1;
      s.isOn = false;
      s.lostSec = nowSec;
    }
  }
  let isNew = false;
  if (canPick && s.target < 0 && s.picks < MAX_WHEELS && nowSec - s.lostSec >= NEXT_WHEEL_SEC) {
    let best = -1;
    let bestAheadM = Infinity;
    for (let i = 0; i < riders.length; i++) {
      const aheadM = riders[i].distanceM - player.distanceM;
      if (aheadM < 1 || aheadM > TRAIN_REACH_M || aheadM >= bestAheadM || !canServe(i) || !isTrainSprinter(i)) continue;
      best = i;
      bestAheadM = aheadM;
    }
    if (best < 0) {
      for (let i = 0; i < riders.length; i++) {
        const aheadM = riders[i].distanceM - player.distanceM;
        if (aheadM < 1 || aheadM > SPRINTER_REACH_M || !canServe(i) || isMoving(i)) continue;
        if (best < 0 || riders[i].ratings.sprint > riders[best].ratings.sprint) best = i;
      }
    }
    if (best >= 0) {
      s.target = best;
      s.picks++;
      isNew = true;
    }
  }
  if (s.target >= 0) readWheel(s, riders, player);
  return isNew;
}

/** Behind the player's own train there is only one wheel: the last man of it who is still ahead of him. False when nobody is. */
export function followTrain(s: WheelState, riders: ReadonlyArray<LiveRiderSimState>, player: LiveRiderSimState, isTrainMan: (i: number) => boolean): boolean {
  let last = -1;
  for (let i = 0; i < riders.length; i++) {
    const aheadM = riders[i].distanceM - player.distanceM;
    if (aheadM < 0.5 || aheadM > OWN_TRAIN_REACH_M || !isTrainMan(i)) continue;
    if (last < 0 || riders[i].distanceM < riders[last].distanceM) last = i;
  }
  if (last < 0) return false;
  if (s.target !== last) s.isOn = false;
  s.target = last;
  readWheel(s, riders, player);
  return true;
}

function readWheel(s: WheelState, riders: ReadonlyArray<LiveRiderSimState>, player: LiveRiderSimState): void {
  s.aheadM = riders[s.target].distanceM - player.distanceM;
  s.sideM = riders[s.target].lateralOffsetM - player.lateralOffsetM;
  s.isOn = s.aheadM <= (s.isOn ? OFF_WHEEL_M : ON_WHEEL_M) && Math.abs(s.sideM) <= (s.isOn ? OFF_WHEEL_SIDE_M : ON_WHEEL_SIDE_M);
}

export const possessive = (name: string): string => (/s$/i.test(name) ? `${name}'` : `${name}'s`);

/** "6 m · left". Straight ahead needs no side. */
export function wheelDetail(aheadM: number, sideM: number): string {
  const side = sideM < -0.7 ? ' · left' : sideM > 0.7 ? ' · right' : '';
  return `${Math.max(1, Math.round(aheadM))} m${side}`;
}
