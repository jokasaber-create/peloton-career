import { describe, expect, it } from 'vitest';
import { createPunch, punchAccel, punchShelter, stepPunch } from '../playerPunch';

const DT = 1 / 60;
const ride = (p: ReturnType<typeof createPunch>, watts: number, sec: number, draft = 0) => {
  for (let i = 0; i < sec / DT; i++) stepPunch(p, watts, 250, draft, DT);
};

describe('a change of pace by the player', () => {
  it('is felt at once, helps for some seconds and then is over', () => {
    const p = createPunch();
    ride(p, 170, 30, 0.45);
    expect(punchAccel(p)).toBe(1);
    ride(p, 400, 1, 0.45);
    expect(punchAccel(p)).toBeGreaterThan(1.6);
    expect(punchShelter(p)).toBeGreaterThan(0.3);
    ride(p, 400, 11);
    expect(punchAccel(p)).toBe(1);
    expect(punchShelter(p)).toBeGreaterThan(0.15);
    ride(p, 400, 60);
    expect(punchShelter(p)).toBe(0);
  });

  it('gives nothing for steady riding, small changes or jumping again without a rest', () => {
    const steady = createPunch();
    ride(steady, 320, 120);
    expect(punchShelter(steady)).toBe(0);
    const small = createPunch();
    ride(small, 180, 30);
    ride(small, 250, 3);
    expect(punchAccel(small)).toBe(1);
    const again = createPunch();
    ride(again, 170, 30);
    ride(again, 400, 5);
    ride(again, 170, 6);
    ride(again, 400, 2);
    expect(punchAccel(again)).toBe(1);
  });

  it('is bigger for a harder jump and ends when the rider eases off', () => {
    const [soft, hard] = [290, 420].map((w) => {
      const p = createPunch();
      ride(p, 170, 30, 0.4);
      ride(p, w, 2, 0.4);
      return p;
    });
    expect(punchAccel(hard)).toBeGreaterThan(punchAccel(soft));
    expect(punchAccel(soft)).toBeGreaterThan(1);
    ride(hard, 170, 1);
    expect(punchShelter(hard)).toBe(0);
  });
});
