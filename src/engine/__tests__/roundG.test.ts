import { describe, expect, it } from 'vitest';
import { chooseEffort, isAeroPosition, isUpOnClimb } from '../../renderer/riderPose';

describe('what the riders show', () => {
  it('an attack is made standing for eight seconds, on any road', () => {
    expect(chooseEffort('seated', true, 0.1, 0, 7, 0)).toBe('standing');
    expect(chooseEffort('seated', true, 7.9, 0, 7, 0)).toBe('standing');
    expect(chooseEffort('seated', true, 8.1, 0, 7, 0)).toBe('seated');
    expect(chooseEffort('sprint', true, 1, 0, 7, 0)).toBe('sprint');
    expect(chooseEffort('tuck', false, 0, -7, 7, 0)).toBe('tuck');
  });

  it('on a climb 15 to 30 per cent of the bunch is out of the saddle, in turns', () => {
    let sum = 0;
    let samples = 0;
    for (let sec = 0; sec < 600; sec += 5) {
      let up = 0;
      for (let bib = 1; bib <= 60; bib++) if (chooseEffort('seated', false, 0, 7, bib, sec) === 'standing') up++;
      expect(up).toBeGreaterThan(2);
      expect(up).toBeLessThan(27);
      sum += up / 60;
      samples++;
    }
    expect(sum / samples).toBeGreaterThan(0.15);
    expect(sum / samples).toBeLessThan(0.3);
    expect(chooseEffort('seated', false, 0, 4, 3, 0)).toBe('seated');
  });

  it('each spell out of the saddle lasts 8 to 14 seconds', () => {
    for (let bib = 1; bib <= 30; bib++) {
      let run = 0;
      let sawStart = false;
      for (let sec = 0; sec < 200; sec += 0.25) {
        const isUp = isUpOnClimb(bib, sec);
        if (!isUp && run > 0) {
          if (sawStart) expect(run >= 7.5 && run <= 14.5).toBe(true);
          run = 0;
        }
        if (!isUp) sawStart = true;
        if (isUp) run += 0.25;
      }
    }
  });

  it('nobody lies on the extensions standing, slow, on a steep climb or in a road race', () => {
    expect(isAeroPosition(true, 'seated', 12, 0)).toBe(true);
    expect(isAeroPosition(true, 'standing', 12, 0)).toBe(false);
    expect(isAeroPosition(true, 'seated', 5, 0)).toBe(false);
    expect(isAeroPosition(true, 'seated', 7, 6.5)).toBe(false);
    expect(isAeroPosition(false, 'seated', 12, 0)).toBe(false);
  });
});
