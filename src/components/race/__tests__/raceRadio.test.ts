import { describe, expect, it } from 'vitest';
import { STAGES } from '../../../data/stages';
import { CourseSpline } from '../../../engine/CourseSpline';
import { GapClock } from '../../../engine/gapClock';
import { PelotonStepContext } from '../../../engine/pelotonAI';
import { createStartBox } from '../../../engine/startBox';
import { VirtualTrainerState } from '../../../hardware/virtualTrainer';
import { CareerState, LiveRiderSimState } from '../../../types/game';
import { createRaceRadio } from '../raceRadio';
import { createRaceSession } from '../raceSession';
import { createStartBoxStep } from '../startBoxStep';

function setup() {
  const said: string[] = [];
  const shown: string[] = [];
  const session = createRaceSession([], undefined);
  const sprintCoach: { cue: 'go' | null } = { cue: null };
  const radio = createRaceRadio({
    session,
    reader: { noteMessage: () => {} },
    messages: { push: (text) => void shown.push(text) },
    speaker: { say: (text) => void (text && said.push(text)) },
    audio: { playRadio: () => {} },
    sprintCoach,
    teamNames: new Map(),
    role: 'free_role',
  });
  return { said, shown, session, sprintCoach, radio };
}

describe('race radio', () => {
  it('shows every line, but keeps the voice for the sprint once it is on', () => {
    const { said, shown, sprintCoach, radio } = setup();
    radio.sayRadio('Everyone saves their legs');
    expect(said).toHaveLength(1);
    sprintCoach.cue = 'go';
    radio.sayRadio('You are in front', 'info', 3);
    radio.sayRadio('Your turn, GO!', 'good', 5);
    expect(shown).toHaveLength(3);
    expect(said).toHaveLength(2);
  });

  it('sees objectives that were replaced after it was made', () => {
    const { session, radio } = setup();
    expect(radio.wantsAway()).toBe(false);
    session.objectives = [{ id: 'a', type: 'join_attack', title: '', description: '', targetValue: 1, currentValue: 0, completed: false } as never];
    expect(radio.wantsAway()).toBe(true);
  });

  it('starts a new gap clock for everybody at the flag drop', () => {
    const { shown, session, radio } = setup();
    const spline = new CourseSpline(STAGES[0], 1);
    const player = { id: 'p', isPlayer: true, distanceM: 40, lateralOffsetM: 0, crankAngleRad: 0 } as LiveRiderSimState;
    const old = new GapClock([player], spline.totalLengthM);
    session.gapClock = old;
    const stepContext = { gapClock: old } as PelotonStepContext;
    const startBox = createStartBox(true);
    const step = createStartBoxStep({
      session, startBox, brief: { intro: 'Intro', tactic: 'Tactic', bullets: [] }, radio,
      audio: { playRadio: () => {}, playCountdownTick: () => {}, playBeep: () => {} },
      trainer: { powerW: 0, cadenceRpm: 0, steerInput: 0, sendSimGrade: () => {} }, virtual: new VirtualTrainerState(),
      useVirtualRef: { current: false }, controlsDisabledRef: { current: false },
      calibration: { ftp: 250, power6s: 700 } as CareerState['calibration'], spline, activeRiders: [player], stepContext,
    });
    for (let i = 0; i < 26 * 60 && startBox.active; i++) step(player, 1 / 60);
    expect(startBox.active).toBe(false);
    expect(session.gapClock).not.toBe(old);
    expect(stepContext.gapClock).toBe(session.gapClock);
    expect(session.startBoxRadioLine).toBe('Tactic');
    expect(player.distanceM).toBeGreaterThan(80);
    expect(shown).toContain('FLAG DROPPED — RACING!');
  });
});
