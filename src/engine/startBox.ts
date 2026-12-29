import { roughRoadWord } from '../data/stages';
import { CoachObjective, RiderRole, StageDefinition } from '../types/game';
import { formatRole, sentenceCase } from '../utils/format';
import { isResultFocusedRace, spokenBriefing } from './coachVoice';

export const START_BOX_DURATION_SEC = 25;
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
  spokenTactic: boolean;
  lastBeepSec: number | null;
}

export interface StartBoxStepResult {
  triggerIntro: boolean;
  triggerTactic: boolean;
  countdownBeep: number | null;
  flagDropped: boolean;
}

export interface StartBoxBriefing {
  intro: string;
  tactic: string;
  bullets: string[];
}

export function createStartBox(enabled: boolean): StartBoxState {
  return {
    active: enabled,
    leftSec: enabled ? START_BOX_DURATION_SEC : 0,
    totalSec: START_BOX_DURATION_SEC,
    spokenIntro: false,
    spokenTactic: false,
    lastBeepSec: null,
  };
}

export function stepStartBox(state: StartBoxState, dtSec: number): StartBoxStepResult {
  const out: StartBoxStepResult = {
    triggerIntro: false,
    triggerTactic: false,
    countdownBeep: null,
    flagDropped: false,
  };
  if (!state.active) return out;

  state.leftSec = Math.max(0, state.leftSec - Math.max(0, dtSec));

  if (!state.spokenIntro && state.leftSec <= START_BOX_DURATION_SEC - 1) {
    state.spokenIntro = true;
    out.triggerIntro = true;
  }
  if (!state.spokenTactic && state.leftSec <= 12) {
    state.spokenTactic = true;
    out.triggerTactic = true;
  }

  if (state.leftSec > 0 && state.leftSec <= 5) {
    const beep = Math.ceil(state.leftSec);
    if (beep >= 1 && beep <= 5 && state.lastBeepSec !== beep) {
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
  roll = 0
): StartBoxBriefing {
  // The speaker says welcome, so the coach goes straight to the job
  const intro = spokenBriefing(objectives, firstName, roll, role);

  const rough = roughRoadWord(stage);
  const hasCobbles = stage.waypoints.some((w) => w.surface === 'cobbles');
  const windKmh = Math.round(stage.windSpeedMs * 3.6);
  const isWindy = windKmh >= 16;
  const isClimbStage = stage.profile === 'late_climb' || stage.biome === 'alpine';
  const resultFocused = isResultFocusedRace(objectives, role);

  let tactic: string;
  let courseCue: string;
  if (isWindy) {
    tactic = `Watch the wind today, ${windKmh} kilometres an hour. Stay sheltered near the front before any open stretch.`;
    courseCue = `Wind ${windKmh} km/h. Stay in the first 15, out of the wind, on open roads`;
  } else if (hasCobbles) {
    tactic = stage.roughWord
      ? `Keep your position near the front before the ${rough} and let your legs stay smooth over it.`
      : 'Keep your position near the front before the cobbles and let your legs stay smooth over the stones.';
    courseCue = `${stage.roughWord ? sentenceCase(stage.roughWord) : 'Cobbled'} sectors. Move forward early and ride smoothly`;
  } else if (isClimbStage) {
    tactic = 'Save matches on the flat roll-in. Ride a steady tempo on the climb and respond only when it counts.';
    courseCue = 'A climb decides it. Save your legs early and ride the slopes at an even effort';
  } else if (role === 'leader' || resultFocused) {
    tactic = 'Keep it easy in the draft during the opening kilometres and let the team control the pace for you.';
    courseCue = 'Stay on a wheel and save your legs for the finish';
  } else if (role === 'breakaway') {
    tactic = 'Be alert straight from the flag drop. If a group snaps off the front, jump across cleanly.';
    courseCue = 'Watch early attacks once the flag drops';
  } else {
    tactic = 'Stay calm in the bunch off the start line, keep your cadence loose, and listen for team orders.';
    courseCue = 'Roll out smoothly and stay ready on team radio (Q/W/E/R)';
  }

  const primary = objectives.find((o) => o.kind === 'primary') ?? objectives[0];
  const bullets: string[] = [
    `Role: ${role ? formatRole(role) : 'Free role'}`,
    primary ? `Target: ${primary.title}` : 'Target: Ride smart and contest the finish',
    courseCue,
  ];

  return { intro, tactic, bullets };
}
