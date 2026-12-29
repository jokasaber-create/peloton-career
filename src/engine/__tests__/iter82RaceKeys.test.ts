import { describe, expect, it } from 'vitest';
import { isRoadRaceReservedKey, resolveTeamOrderKey } from '../../components/race/raceKeys';

describe('Iteration 82 — raceKeys', () => {
  it('maps 1/2/3/4 and Q/W/E/R case-insensitively to team orders', () => {
    expect(resolveTeamOrderKey('1')).toBe('sit_in');
    expect(resolveTeamOrderKey('q')).toBe('sit_in');
    expect(resolveTeamOrderKey('Q')).toBe('sit_in');
    expect(resolveTeamOrderKey('2')).toBe('chase');
    expect(resolveTeamOrderKey('W')).toBe('chase');
    expect(resolveTeamOrderKey('3')).toBe('leadout');
    expect(resolveTeamOrderKey('e')).toBe('leadout');
    expect(resolveTeamOrderKey('4')).toBe('attack');
    expect(resolveTeamOrderKey('R')).toBe('attack');
    expect(resolveTeamOrderKey('x')).toBeNull();
    expect(resolveTeamOrderKey(' ')).toBeNull();
  });

  it('recognizes road-race reserved keys case-insensitively', () => {
    expect(isRoadRaceReservedKey('w')).toBe(true);
    expect(isRoadRaceReservedKey('S')).toBe(true);
    expect(isRoadRaceReservedKey('ArrowUp')).toBe(false);
  });
});
