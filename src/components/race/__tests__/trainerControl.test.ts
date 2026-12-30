import { describe, expect, it } from 'vitest';
import { STAGES } from '../../../data/stages';
import { CourseSpline } from '../../../engine/CourseSpline';
import { createStartBox } from '../../../engine/startBox';
import { LiveRiderSimState } from '../../../types/game';
import { createRaceSession } from '../raceSession';
import { createTrainerControl, TrainerHold } from '../trainerControl';

const stage = STAGES[0];
const spline = new CourseSpline(stage, 1);
const player = { distanceM: 500, gradePct: 4, draftFactor: 0.2, surface: 'asphalt' } as LiveRiderSimState;

function setup(mode: 'race' | 'workout' | 'calibration', hasStartBox = false) {
  const calls: string[] = [];
  const trainer = {
    link: 'connected' as 'none' | 'connected' | 'reconnecting',
    powerW: 0,
    hasControlPoint: true,
    sendSimGrade: (grade: number, difficulty: number, opts?: { immediate?: boolean }) => void calls.push(`grade ${grade} ${difficulty}${opts?.immediate ? ' now' : ''}`),
    sendErgTarget: (watts: number) => void calls.push(`erg ${watts}`),
  };
  const session = createRaceSession([], undefined);
  const holds: unknown[] = [];
  const holdRef = { current: null as TrainerHold };
  const refs = { useVirtualRef: { current: false }, pausedRef: { current: false }, ergFollowRef: { current: true }, trainerDifficultyRef: { current: 50 } };
  const control = createTrainerControl({
    session, trainer, mode, isFreeRide: false, startBox: createStartBox(hasStartBox), spline, windStage: stage, crr: 0.004,
    ...refs, holdRef, setHold: (h) => void holds.push(h),
  });
  const take = () => calls.splice(0);
  return { trainer, session, holds, holdRef, refs, control, take };
}

describe('trainer control', () => {
  it('waits for the first watts, and again when the trainer drops out', () => {
    const { trainer, holds, holdRef, control, take } = setup('race');
    control.hold(false);
    control.hold(false);
    expect(holdRef.current).toBe('pedal');
    expect(take()).toEqual(['grade 0 100', 'grade 0 100']);
    trainer.powerW = 25;
    control.hold(false);
    expect(take()).toEqual([]);
    trainer.powerW = 0; // freewheeling later on is no reason to stop
    control.hold(false);
    expect(holdRef.current).toBeNull();
    trainer.link = 'reconnecting';
    control.hold(false);
    expect(take()).toEqual(['grade 0 100']);
    expect(holds).toEqual(['pedal', null, 'lost']);
  });

  it('never waits for watts in the start box, and lets go once the ride is over or virtual', () => {
    const box = setup('race', true);
    box.control.hold(false);
    expect(box.holdRef.current).toBeNull();
    const { trainer, refs, holdRef, control, take } = setup('race');
    trainer.link = 'none';
    control.hold(false);
    expect(holdRef.current).toBe('lost');
    refs.useVirtualRef.current = true;
    control.hold(false);
    expect(holdRef.current).toBeNull();
    expect(take()).toEqual(['grade 0 100']);
  });

  it('keeps light watts on in a paused ERG block', () => {
    const { trainer, session, refs, control, take } = setup('workout');
    trainer.powerW = 200;
    refs.pausedRef.current = true;
    session.lastTargetErgWatts = 260;
    control.hold(false);
    session.lastTargetErgWatts = 70;
    control.hold(false);
    session.lastActiveIvMode = 'free';
    control.hold(false);
    expect(take()).toEqual(['erg 90', 'erg 70', 'grade 0 100']);
  });

  it('follows the road in a race, at once after a pause', () => {
    const { session, control, take } = setup('race');
    session.justResumedBle = true;
    control.load(player, 0, 'erg', null);
    control.load(player, 0, 'erg', null);
    expect(take()).toEqual(['grade 4 50 now', 'grade 4 50']);
  });

  it('holds the target in a workout, or a set slope when ERG is off', () => {
    const { trainer, session, refs, control, take } = setup('workout');
    session.elapsedSec = 100;
    control.load(player, 250, 'erg', null);
    control.load(player, 250, 'free', null);
    refs.ergFollowRef.current = false;
    session.justResumedBle = true;
    control.load(player, 250, 'erg', null);
    expect(take()).toEqual(['erg 250', 'grade 2.5 100', 'grade 0.8 100 now']);
    trainer.hasControlPoint = false;
    control.load(player, 250, 'erg', null);
    expect(take()).toEqual([]);
  });

  it('goes up to a harder block over a few seconds, and down at once', () => {
    const { session, control, take } = setup('workout');
    session.elapsedSec = 100;
    control.load(player, 190, 'erg', null);
    session.elapsedSec = 101;
    control.load(player, 400, 'erg', null);
    session.elapsedSec = 105;
    control.load(player, 400, 'erg', null);
    control.load(player, 190, 'erg', null);
    expect(take()).toEqual(['erg 190', 'erg 250', 'erg 400', 'erg 190']);
  });

  it('starts from the watts being pushed when ERG comes back on', () => {
    const { session, refs, control, take } = setup('workout');
    session.elapsedSec = 100;
    session.lastRawWatts = 240;
    refs.ergFollowRef.current = false;
    control.load(player, 400, 'erg', null);
    refs.ergFollowRef.current = true;
    control.load(player, 400, 'erg', null);
    session.elapsedSec = 101;
    control.load(player, 400, 'erg', null);
    expect(take()).toEqual(['grade 0.8 100', 'erg 240', 'erg 300']);
  });

  it('goes flat once when any ride ends', () => {
    for (const mode of ['race', 'workout', 'calibration'] as const) {
      const { session, control, take } = setup(mode);
      session.lastTargetErgWatts = 300;
      control.hold(true);
      control.hold(true);
      expect(take()).toEqual(['grade 0 100 now']);
    }
  });

  it('gives the self-paced blocks of the power test a slope and the others their watts', () => {
    const { session, control, take } = setup('calibration');
    control.load(player, 150, 'erg', null);
    control.load(player, 150, 'erg', 'sprint');
    control.load(player, 150, 'erg', 'steady');
    session.lastTargetErgWatts = 150;
    session.lastSelfPaced = true;
    control.hold(false);
    expect(take()).toEqual(['erg 150', 'grade 2.5 100', 'grade 1.5 100', 'grade 0 100']);
  });
});
