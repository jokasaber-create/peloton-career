import { describe, expect, it } from 'vitest';
import { CoachObjective, LiveRiderSimState } from '../../types/game';
import { spokenRadio } from '../coachVoice';
import { MoveQuestion } from '../cueHold';
import { evaluateObjectives } from '../objectives';
import { createNextActionInput, pickNextAction } from '../raceHud';
import { createSprintCoach, createWheelState, SprintCoachInput, updateSprintCoach, updateWheel } from '../sprintCoach';

const team = (code: string) => (code === 'TCQ' ? 'ColoQuick' : undefined);

describe('an attack ahead', () => {
  const move = { aheadM: 8, hasMate: false };

  it('is asked about once, not every time the gap opens again', () => {
    const q = new MoveQuestion();
    let asked = 0;
    let wasOn = false;
    for (let t = 0; t < 60; t += 0.2) {
      const isOpen = Math.floor(t / 6) % 2 === 0;
      const isOn = q.update(isOpen ? move : null, 5, false, t) !== null;
      if (isOn && !wasOn) asked++;
      wasOn = isOn;
    }
    expect(asked).toBe(1);
    q.update(move, 70, false, 70);
    expect(q.update(move, 70, false, 72)).toBe(move);
  });

  it('stays on the screen of a rider who goes for it', () => {
    const q = new MoveQuestion();
    for (let t = 0; t < 40; t++) expect(q.update(move, 5, true, t)).toBe(move);
  });
});

it('calls our own man ours', () => {
  for (const roll of [0, 0.9]) {
    const line = spokenRadio('Your teammate Haugsted (TCQ) attacks from behind you!', team, roll)!;
    expect(line).toMatch(/for us|our man/);
    expect(line).not.toMatch(/\(|from behind/);
  }
});

it('does not send a rider back to sleep when the break is his job or the finish is near', () => {
  const text = 'BREAK ESTABLISHED: 3 riders, 3 teams';
  for (const roll of [0, 0.3, 0.6, 0.9]) {
    expect(spokenRadio(text, team, roll, false, false, false, true)).toMatch(/chase/);
    expect(spokenRadio(`${text}. 2.8 km to go`, team, roll)).toMatch(/front/);
  }
});

it('says which sprint is for points', () => {
  const input = { ...createNextActionInput(), sprintCue: 'go' as const };
  expect(pickNextAction(input)?.detail).toBe('');
  expect(pickNextAction({ ...input, isForPoints: true })?.detail).toBe('for sprint points');
});

it('looks for no wheel on a climb', () => {
  const at = (gradePct: number) => {
    const input: SprintCoachInput = { elapsedSec: 0, finishM: 900, intermediateM: Infinity, speedMs: 7, gradePct, powerW: 300, ftp: 300, companyCount: 12, groupPlace: 4, hasWheelAhead: false };
    return updateSprintCoach(createSprintCoach(), input);
  };
  expect(at(0)).toBe('find_wheel');
  expect(at(7)).toBeNull();
});

it('gives up the wheel of a sprinter who is boxed in himself', () => {
  const rider = (id: number, distanceM: number, sprint = 60) => ({ id: `${id}`, distanceM, lateralOffsetM: 0, ratings: { sprint }, isPlayer: id === 0 }) as unknown as LiveRiderSimState;
  const player = rider(0, 1000);
  const star = rider(1, 1003, 75);
  const others = Array.from({ length: 14 }, (_, k) => rider(k + 2, 990 - k));
  const riders = [player, star, ...others];
  const wheel = createWheelState();
  const look = (t: number) => updateWheel(wheel, riders, player, () => false, () => false, true, t);
  look(10);
  expect(wheel.target).toBe(1);
  others.forEach((r, k) => { r.distanceM = 1005 + k; });
  look(11);
  expect(wheel.target).toBe(-1);
  others.forEach((r, k) => { r.distanceM = 990 - k; });
  updateWheel(wheel, riders, player, () => false, () => false, true, 30, false);
  expect(wheel.target).toBe(-1); // too close to the GO for another one
});

describe('the job to catch the break', () => {
  const job = { id: 'x', type: 'chase_breakaway', targetValue: 10, workSec: 20, progress: 0, completed: false } as unknown as CoachObjective;
  const player = { position: 42, distanceM: 100 } as unknown as LiveRiderSimState;
  const at = (hasBeenTold: boolean, chaseWorkSec: number) =>
    evaluateObjectives([job], player, [player], true, null, null, { formed: false, currentGapSec: 0, minGapAfterFormedSec: 999, hasBeenTold, chaseWorkSec })[0].completed;

  it('is not done by a rider who did nothing while a break he was told about came back', () => {
    expect(at(true, 0)).toBe(false);
    expect(at(true, 25)).toBe(true);
    expect(at(false, 0)).toBe(true);
  });
});
