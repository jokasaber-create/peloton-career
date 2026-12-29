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
    const player = { id: 'p', isPlayer: true, distanceM: 40, speedMs: 10, lateralOffsetM: 0, crankAngleRad: 0 } as LiveRiderSimState;
    const away = { ...player, id: 'b', isPlayer: false, distanceM: 400 } as LiveRiderSimState;
    const old = new GapClock([player, away], spline.totalLengthM);
    session.gapClock = old;
    const stepContext = { gapClock: old } as PelotonStepContext;
    const startBox = createStartBox(true);
    const step = createStartBoxStep({
      session, startBox, brief: { intro: 'Intro', bullets: [] }, radio,
      audio: { playRadio: () => {}, playCountdownTick: () => {}, playBeep: () => {} },
      trainer: { powerW: 0, cadenceRpm: 0, steerInput: 0, sendSimGrade: () => {} }, virtual: new VirtualTrainerState(),
      useVirtualRef: { current: false }, controlsDisabledRef: { current: false },
      calibration: { ftp: 250, power6s: 700 } as CareerState['calibration'], spline, activeRiders: [player, away], stepContext,
    });
    for (let i = 0; i < 11 * 60 && startBox.active; i++) step(player, 1 / 60);
    expect(startBox.active).toBe(false);
    expect(session.gapClock).not.toBe(old);
    expect(stepContext.gapClock).toBe(session.gapClock);
    // The lead of a break is what it was before the slow roll-out
    expect(session.gapClock.lead.secondsSincePassage(player.distanceM, 0)).toBeCloseTo(old.lead.secondsSincePassage(40, 0), 0);
    expect(session.startBoxRadioLine).toBe('Intro');
    expect(player.distanceM).toBeGreaterThan(55);
    expect(shown).toContain('THE RACE IS ON');
  });
});
