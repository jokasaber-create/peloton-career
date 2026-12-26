import { describe, expect, it } from 'vitest';
import { STAGES } from '../../data/stages';
import { WorkoutDefinition } from '../../types/game';
import { computeFreeRideRewards, createInitialCareer, freeRideLive } from '../career';
import { createNextActionInput, pickNextAction } from '../raceHud';
import { buildStartBoxBriefing } from '../startBox';

const ride = { targetSkill: 'enduranceTank', freeRide: true, freeRideChallenge: { kind: 'distance_km', target: 40, label: '40 km' } } as WorkoutDefinition;

describe('Iteration 88 — notes from the pro season', () => {
  it('pays a Free Ride from the first kilometre and counts down to the next skill point', () => {
    const career = createInitialCareer();
    expect(computeFreeRideRewards(career, ride, 0.5, 0, 60).cash).toBe(9);
    expect(freeRideLive(career, ride, 1, 0, 100)).toMatchObject({ cash: 18, skillPoints: 0, kmToNextPoint: 4 });
    expect(freeRideLive(career, ride, 7, 0, 800)).toMatchObject({ skillPoints: 1, kmToNextPoint: 3 });
    expect(freeRideLive(career, ride, 26, 0, 3000)).toMatchObject({ skillPoints: 3, kmToNextPoint: null });
    expect(freeRideLive({ ...career, freeRideSpThisBlock: 6 }, ride, 2, 0, 300)).toMatchObject({ skillPoints: 0, kmToNextPoint: null });
  });

  it('leaves the welcome to the speaker', () => {
    for (const stage of STAGES) expect(buildStartBoxBriefing(stage, [], 'Alex').intro).not.toMatch(/welcome/i);
  });

  it('starts new careers at half trainer difficulty', () => {
    expect(createInitialCareer().trainerDifficulty).toBe(50);
  });
});

describe('the call to a helper', () => {
  it('says that he waits until his wheel can be taken', () => {
    const near = pickNextAction({ ...createNextActionInput(), helperName: 'Storer', helperAheadM: 4 });
    const far = pickNextAction({ ...createNextActionInput(), helperName: 'Storer', helperAheadM: 32 });
    expect(near?.text).toBe('TAKE THE WHEEL');
    expect(far?.text).toBe('RIDE UP TO YOUR HELPER');
    expect(far?.detail).toContain('Storer');
  });
});
