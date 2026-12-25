import { CoachObjective, RiderRole, StageDefinition } from '../types/game';
import { formatRole } from '../utils/format';
import { isResultFocusedRace, spokenBriefing } from './coachVoice';

export const START_BOX_DURATION_SEC = 25;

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
  const brief = spokenBriefing(objectives, firstName, roll, role);
  const intro = `Welcome to ${stage.name}. ${brief}`;

  const hasCobbles = stage.waypoints.some((w) => w.surface === 'cobbles');
  const windKmh = Math.round(stage.windSpeedMs * 3.6);
  const isWindy = windKmh >= 16;
  const isClimbStage = stage.profile === 'late_climb' || stage.biome === 'alpine';
  const resultFocused = isResultFocusedRace(objectives, role);

  let tactic: string;
  let courseCue: string;
  if (isWindy) {
    tactic = `Watch the wind today, ${windKmh} kilometres an hour. Stay sheltered near the front before any open stretch.`;
    courseCue = `Wind ${windKmh} km/h — hold top-15 shelter on exposed sections`;
  } else if (hasCobbles) {
    tactic = 'Keep your position near the front before the cobbles and let your legs stay smooth over the stones.';
    courseCue = 'Cobbled sectors — move forward early and ride smoothly';
  } else if (isClimbStage) {
    tactic = 'Save matches on the flat roll-in. Ride a steady tempo on the climb and respond only when it counts.';
    courseCue = 'Climber test — conserve early, pace the slopes';
  } else if (role === 'leader' || resultFocused) {
    tactic = 'Keep it easy in the draft during the opening kilometres and let the team control the pace for you.';
    courseCue = 'Protected rider — surf wheels early, save legs for the finale';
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
