import { CoachObjective, RiderRole, StageDefinition } from '../types/game';
import { formatRole, sentenceCase } from '../utils/format';
import { isResultFocusedRace, spokenBriefing } from './coachVoice';

export const START_BOX_DURATION_SEC = 10;
/** The last seconds are counted down aloud. */
export const START_BOX_COUNTDOWN_SEC = 3;
/** Gentle neutral rollout speed (m/s) so the pack rolls visibly under the start arch without altering gaps. */
export const START_BOX_ROLLOUT_MS = 2.0;

export interface StartBoxCameraPose {
  forwardM: number;
  rightM: number;
  upM: number;
  lookForwardM: number;
  lookUpM: number;
  blendToChase: number;
}

const CHASE_POSE: StartBoxCameraPose = {
  forwardM: -7.4,
  rightM: 0.25,
  upM: 3.5,
  lookForwardM: 16,
  lookUpM: -0.25,
  blendToChase: 1,
};

/**
 * Pure camera sweep for the rolling Start Box (0..1):
 * - 0.0 -> 0.6: low TV front-to-side sweep showcasing the start arch and peloton.
 * - 0.6 -> 1.0: smoothstep blend directly into the chase camera right before flag drop.
 */
export function computeStartBoxCameraPose(progress: number): StartBoxCameraPose {
  const t = Math.max(0, Math.min(1, progress));
  if (t < 0.6) {
    const s = t / 0.6;
    const ease = s * s * (3 - 2 * s);
    return {
      forwardM: 13.5 + (2.0 - 13.5) * ease,
      rightM: 6.2 + (4.6 - 6.2) * ease,
      upM: 5.4 + (3.6 - 5.4) * ease,
      lookForwardM: 2.0 + (4.0 - 2.0) * ease,
      lookUpM: 1.2,
      blendToChase: 0,
    };
  }
  const k = (t - 0.6) / 0.4;
  const ease = k * k * (3 - 2 * k);
  return {
    forwardM: 2.0 + (CHASE_POSE.forwardM - 2.0) * ease,
    rightM: 4.6 + (CHASE_POSE.rightM - 4.6) * ease,
    upM: 3.6 + (CHASE_POSE.upM - 3.6) * ease,
    lookForwardM: 4.0 + (CHASE_POSE.lookForwardM - 4.0) * ease,
    lookUpM: 1.2 + (CHASE_POSE.lookUpM - 1.2) * ease,
    blendToChase: ease,
  };
}

export interface StartBoxState {
  active: boolean;
  leftSec: number;
  totalSec: number;
  spokenIntro: boolean;
  lastBeepSec: number | null;
}

export interface StartBoxStepResult {
  triggerIntro: boolean;
  countdownBeep: number | null;
  flagDropped: boolean;
}

export interface StartBoxBriefing {
  intro: string;
  bullets: string[];
}

export function createStartBox(enabled: boolean): StartBoxState {
  return {
    active: enabled,
    leftSec: enabled ? START_BOX_DURATION_SEC : 0,
    totalSec: START_BOX_DURATION_SEC,
    spokenIntro: false,
    lastBeepSec: null,
  };
}

export function stepStartBox(state: StartBoxState, dtSec: number): StartBoxStepResult {
  const out: StartBoxStepResult = {
    triggerIntro: false,
    countdownBeep: null,
    flagDropped: false,
  };
  if (!state.active) return out;

  state.leftSec = Math.max(0, state.leftSec - Math.max(0, dtSec));

  // At once: the job of the day has to be said before the flag drops
  if (!state.spokenIntro) {
    state.spokenIntro = true;
    out.triggerIntro = true;
  }

  if (state.leftSec > 0 && state.leftSec <= START_BOX_COUNTDOWN_SEC) {
    const beep = Math.ceil(state.leftSec);
    if (state.lastBeepSec !== beep) {
      state.lastBeepSec = beep;
      out.countdownBeep = beep;
    }
  }

  if (state.leftSec <= 0) {
    state.active = false;
    state.leftSec = 0;
    out.flagDropped = true;
  }
  return out;
}

export function buildStartBoxBriefing(
  stage: StageDefinition,
  objectives: CoachObjective[],
  firstName: string,
  role?: RiderRole,
  roll = 0,
  /** What the player won here last time, when he is back as champion */
  defends: 'race' | 'tour' | null = null
): StartBoxBriefing {
  // The coach goes straight to the job; how to ride the course stands on the card
  const intro = spokenBriefing(objectives, firstName, roll, role);

  const hasCobbles = stage.waypoints.some((w) => w.surface === 'cobbles');
  const windKmh = Math.round(stage.windSpeedMs * 3.6);
  const isWindy = windKmh >= 16;
  const isClimbStage = stage.profile === 'late_climb' || stage.biome === 'alpine';
  const resultFocused = isResultFocusedRace(objectives, role);

  let courseCue: string;
  if (isWindy) {
    courseCue = `Wind ${windKmh} km/h. Stay in the first 15, out of the wind, on open roads`;
  } else if (hasCobbles) {
    courseCue = `${stage.roughWord ? sentenceCase(stage.roughWord) : 'Cobbled'} sectors. Move forward early and ride smoothly`;
  } else if (isClimbStage) {
    courseCue = 'A climb decides it. Save your legs early and ride the slopes at an even effort';
  } else if (role === 'leader' || resultFocused) {
    courseCue = 'Stay on a wheel and save your legs for the finish';
  } else if (role === 'breakaway') {
    courseCue = 'Watch early attacks once the flag drops';
  } else {
    courseCue = 'Roll out smoothly and stay ready on team radio (Q/W/E/R)';
  }

  // The job of the day is in the coach's line, and ten seconds are too short to read it twice
  const bullets: string[] = [`Role: ${role ? formatRole(role) : 'Free role'}`, courseCue];
  if (defends) bullets.push(`Number 1: you won ${defends === 'tour' ? 'the last Tour' : 'the last edition'}, so they will watch your attacks`);

  return { intro, bullets };
}
