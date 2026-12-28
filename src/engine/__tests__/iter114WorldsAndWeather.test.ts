import { describe, expect, it } from 'vitest';
import { EDITION_COUNT, getSeasonCalendar } from '../../data/seasonCalendar';
import { getStageById, LANDSCAPE_LABEL } from '../../data/stages';
import { getStageWeather } from '../../data/weather';
import { StageLandscape } from '../../types/game';
import { getCourse, getRaceKind } from '../courseInsight';

const ALL_LANDSCAPES: StageLandscape[] = [
  'tuscany',
  'riviera',
  'fjord',
  'sierra',
  'autumn',
  'basque',
  'provence',
  'dolomites',
  'highlands',
  'flanders',
  'pyrenees',
];

describe('Iteration 114 — Career calendar integration, weather tuning, and world labels', () => {
  it('rotates all 4 new worlds through the 4 calendar editions with expected race kinds', () => {
    const used = new Set(
      (['continental', 'proteam', 'worldtour'] as const).flatMap((tier) =>
        Array.from({ length: EDITION_COUNT }, (_, v) => getSeasonCalendar(tier, v).map((e) => e.baseStageId)).flat()
      )
    );
    const expected: Record<string, string> = {
      'provence-lavender': 'rolling',
      'ventoux-giant': 'summit',
      'dolomites-pass': 'summit',
      'highland-lochs': 'rolling',
    };
    for (const [id, kind] of Object.entries(expected)) {
      expect(used.has(id), `${id} missing from calendar rotation`).toBe(true);
      const stage = getStageById(id);
      expect(getRaceKind(stage, getCourse(stage, 0.56)), id).toBe(kind);
    }
  });

  it('uses authentic regional weather pools while preserving opener and fallback rules', () => {
    expect(getStageWeather({ id: 'conti-1-skagen', biome: 'coastal', landscape: 'highlands' }, 1)).toBe('sunny');

    const provencePool = new Set(
      [1, 2, 3, 4, 5, 6, 7, 8].map((s) => getStageWeather({ id: 'provence-lavender', biome: 'hills', landscape: 'provence' }, s))
    );
    for (const w of provencePool) expect(['sunny', 'golden', 'overcast']).toContain(w);

    const dolomitesPool = new Set(
      [1, 2, 3, 4, 5, 6, 7, 8].map((s) => getStageWeather({ id: 'dolomites-pass', biome: 'alpine', landscape: 'dolomites' }, s))
    );
    for (const w of dolomitesPool) expect(['sunny', 'golden', 'mist', 'overcast']).toContain(w);

    const highlandsPool = new Set(
      [1, 2, 3, 4, 5, 6, 7, 8].map((s) => getStageWeather({ id: 'highland-lochs', biome: 'hills', landscape: 'highlands' }, s))
    );
    for (const w of highlandsPool) expect(['overcast', 'mist', 'rain', 'sunny']).toContain(w);

    // Fallback when landscape is omitted
    const fallback = getStageWeather({ id: 'two-passes', biome: 'alpine' }, 2);
    expect(['sunny', 'golden', 'mist', 'rain']).toContain(fallback);
  });

  it('provides non-empty English labels for all 9 bespoke landscapes', () => {
    expect(Object.keys(LANDSCAPE_LABEL).sort()).toEqual([...ALL_LANDSCAPES].sort());
    for (const key of ALL_LANDSCAPES) {
      expect(LANDSCAPE_LABEL[key].length).toBeGreaterThan(2);
    }
  });
});
