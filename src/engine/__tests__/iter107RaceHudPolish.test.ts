import { describe, expect, it } from 'vitest';
import { NearbyRider } from '../../components/race/hudState';
import { buildLeaderboardItems, formatLeaderboardGap } from '../../components/race/RaceRightColumn';

function rider(pos: number, opts?: Partial<NearbyRider>): NearbyRider {
  return {
    id: `r-${pos}`,
    teamCode: 'TST',
    lastName: `Rider${pos}`,
    isPlayer: false,
    isTeammate: false,
    isPulling: false,
    relGapSec: pos * 0.2,
    distDeltaM: pos * 2,
    groupLabel: 'Peloton',
    wkg: 4.5,
    position: pos,
    ...opts,
  };
}

describe('Iteration 107 — Leaderboard polish helpers', () => {
  it('formats short and same-time gaps precisely', () => {
    expect(formatLeaderboardGap(0.1, 1)).toBe('S.T.');
    expect(formatLeaderboardGap(-0.2, -2)).toBe('S.T.');
    expect(formatLeaderboardGap(0.02, 6)).toBe('S.T.');
    expect(formatLeaderboardGap(-1.4, -14)).toBe('-1.4s');
    expect(formatLeaderboardGap(2.5, 25)).toBe('+2.5s');
    expect(formatLeaderboardGap(12, 120)).toBe('+0:12');
    expect(formatLeaderboardGap(-75, -750)).toBe('-1:15');
  });

  it('inserts group split dividers and always preserves the player row', () => {
    const field: NearbyRider[] = [
      rider(1, { groupLabel: 'Breakaway', relGapSec: -14, distDeltaM: -140 }),
      rider(2, { groupLabel: 'Breakaway', relGapSec: -13.8, distDeltaM: -138 }),
      rider(3, { groupLabel: 'Chase', relGapSec: -5.5, distDeltaM: -55 }),
      ...Array.from({ length: 12 }, (_, idx) => {
        const pos = idx + 4;
        return rider(pos, {
          isPlayer: pos === 10,
          relGapSec: (pos - 10) * 0.2,
          distDeltaM: (pos - 10) * 2,
        });
      }),
    ];
    const items = buildLeaderboardItems(field, 10);
    expect(items.some((it) => it.kind === 'rider' && it.rider.isPlayer)).toBe(true);
    expect(items.some((it) => it.kind === 'split' && it.label === 'Peloton')).toBe(true);
    // One rider after the other lost the wheel: a line at every gap, the name once
    const strung = [rider(1), rider(2, { groupLabel: 'Dropped', distDeltaM: 40 }), rider(3, { groupLabel: 'Dropped', distDeltaM: 80 })];
    expect(buildLeaderboardItems(strung).flatMap((it) => (it.kind === 'split' ? [it.label] : []))).toEqual(['Dropped', null]);
    expect(items.filter((it) => it.kind === 'rider').length).toBeLessThanOrEqual(10);
  });
});
