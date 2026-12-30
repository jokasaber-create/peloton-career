import { describe, expect, it } from 'vitest';
import { longSprintReactSec } from '../peloton/aiSprint';
import { sprintGoDistanceM } from '../sprintCoach';

describe('a sprint from far out', () => {
  it('brings the sprinters along the sooner the earlier it is', () => {
    expect(longSprintReactSec(0)).toBe(0);
    expect(longSprintReactSec(21)).toBeGreaterThan(longSprintReactSec(19));
    expect(longSprintReactSec(24)).toBeGreaterThan(longSprintReactSec(21) + 3);
  });

  it('is not what the coach asks for: a rider who reacts to the GO brings nobody along sooner', () => {
    for (const speedMs of [12, 14, 17]) {
      const launchM = sprintGoDistanceM(speedMs, 0) - speedMs * 1.5;
      expect(longSprintReactSec(launchM / speedMs)).toBeLessThan(2);
    }
  });
});
