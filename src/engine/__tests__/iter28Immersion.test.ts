import { describe, expect, it } from 'vitest';
import {
  apparentAirSpeedMs,
  computeLiveNp,
  formatHrDisplay,
  formatWindKmh,
  getPowerZone,
} from '../../utils/format';

describe('iteration 28 immersion and telemetry helpers', () => {
  it('returns consistent hex colors across all Coggan power zones', () => {
    const ftp = 250;
    expect(getPowerZone(100, ftp)).toMatchObject({ zone: 'Z1', hexColor: '#94a3b8' });
    expect(getPowerZone(165, ftp)).toMatchObject({ zone: 'Z2', hexColor: '#38bdf8' });
    expect(getPowerZone(210, ftp)).toMatchObject({ zone: 'Z3', hexColor: '#34d399' });
    expect(getPowerZone(250, ftp)).toMatchObject({ zone: 'Z4', hexColor: '#facc15' });
    expect(getPowerZone(285, ftp)).toMatchObject({ zone: 'Z5', hexColor: '#fb923c' });
    expect(getPowerZone(350, ftp)).toMatchObject({ zone: 'Z6', hexColor: '#f43f5e' });
  });

  it('converts wind speed to cycling-standard km/h', () => {
    expect(formatWindKmh(0)).toBe('0 km/h');
    expect(formatWindKmh(2.2)).toBe('8 km/h');
    expect(formatWindKmh(8.5)).toBe('31 km/h');
    expect(formatWindKmh(-3)).toBe('0 km/h');
  });

  it('computes non-negative apparent airspeed from ground speed and headwind', () => {
    expect(apparentAirSpeedMs(10, 5)).toBe(15);
    expect(apparentAirSpeedMs(10, -4)).toBe(6);
    expect(apparentAirSpeedMs(3, -8)).toBe(0);
  });

  it('guards heart rate display against zero and waiting states', () => {
    expect(formatHrDisplay(0, false)).toBe('–');
    expect(formatHrDisplay(-5, false)).toBe('–');
    expect(formatHrDisplay(162, true)).toBe('–');
    expect(formatHrDisplay(162.4, false)).toBe('162');
  });

  it('computes rolling 30s Normalized Power accurately', () => {
    expect(computeLiveNp(0, 0)).toBeNull();
    // Constant 250 W => NP equals 250 W
    const constSum = 10 * Math.pow(250, 4);
    expect(computeLiveNp(constSum, 10)).toBe(250);
    // Alternating 150 W and 350 W => NP > avg 250 W
    const varSum = 5 * Math.pow(150, 4) + 5 * Math.pow(350, 4);
    const np = computeLiveNp(varSum, 10)!;
    expect(np).toBeGreaterThan(250);
    expect(np).toBeLessThan(350);
  });
});
