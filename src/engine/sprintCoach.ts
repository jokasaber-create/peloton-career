/**
 * The sprint coach: one short instruction at a time on the way to a sprint line.
 * Pure logic on a small mutable state, evaluated with the HUD (~6 Hz) rather than per physics tick.
 */
export type SprintCue = 'move_up' | 'find_wheel' | 'hold_wheel' | 'go' | 'keep_pushing' | 'to_the_line';

export const SPRINT_CUE_TEXT: Record<SprintCue, string> = {
  move_up: 'MOVE UP · BE TOP 8',
  find_wheel: 'FIND A WHEEL',
  hold_wheel: 'HOLD THE WHEEL',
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

/** A maximal effort lasts 13-15 s, so the jump is timed in seconds and turned into metres by the speed. */
const MAX_EFFORT_SEC = 14;
/** Average speed gained over the effort on a flat road; a gradient eats most of it. */
const FLAT_GAIN_MS = 3.2;
const GO_MIN_M = 60;
const GO_MAX_M = 240;
const BUNCH_MIN_COMPANY = 5;
/** Asked to move up beyond the first, satisfied at the second: the gap stops the cue from flickering. */
const MOVE_UP_ABOVE_PLACE = 10;
const MOVE_UP_DONE_PLACE = 8;
const MIN_CUE_SEC = 2;
/** An all-out effort this close to the line is the sprint itself, even if it came before the GO. */
const EARLY_JUMP_FACTOR = 1.8;
const SPRINTING_FTP = 1.9;

/** Metres from the line where a maximal effort should start at this speed and gradient. */
export function sprintGoDistanceM(speedMs: number, gradePct: number): number {
  const gain = FLAT_GAIN_MS * Math.max(0.2, Math.min(1, 1 - (gradePct - 1) / 6));
  return Math.max(GO_MIN_M, Math.min(GO_MAX_M, (speedMs + gain) * MAX_EFFORT_SEC));
}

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
  /** Lost the bunch: there is no sprint to move up for, only a line to reach. */
  isDropped?: boolean;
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
    const urgent = input.isDropped || next === 'go' || next === 'keep_pushing' || next === 'to_the_line';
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
  if (input.companyCount < BUNCH_MIN_COMPANY) return input.hasWheelAhead ? 'hold_wheel' : null;
  if (input.groupPlace > (current === 'move_up' ? MOVE_UP_DONE_PLACE : MOVE_UP_ABOVE_PLACE)) return 'move_up';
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
