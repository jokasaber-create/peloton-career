import { describe, expect, it } from 'vitest';
import { DISTANCE_SCALE_META, getDistanceScaleFactor, normalizeDistanceScale, STAGES } from '../../data/stages';
import { buildStageFromCalendarEvent, getSeasonCalendar, SEASON_CALENDARS } from '../../data/seasonCalendar';

describe('Iteration 83 — Short/Long length & rebalanced Conti/Pro calendars', () => {
  it('migrates legacy distance scales cleanly to short (0.28x) and long (0.56x)', () => {
    expect(normalizeDistanceScale('quick')).toBe('short');
    expect(normalizeDistanceScale('short')).toBe('short');
    expect(normalizeDistanceScale('standard')).toBe('long');
    expect(normalizeDistanceScale('extended')).toBe('long');
    expect(normalizeDistanceScale('long')).toBe('long');
    expect(normalizeDistanceScale(undefined)).toBe('long');

    expect(DISTANCE_SCALE_META.short.rangeLabel).toBe('about 8–15 min');
    expect(DISTANCE_SCALE_META.long.rangeLabel).toBe('about 17–30 min');
    expect(getDistanceScaleFactor('short')).toBe(0.28);
    expect(getDistanceScaleFactor('long')).toBe(0.56);
  });

  it('keeps time trials out of every career season, and reserves Alpe d’Huez for WorldTour', () => {
    for (const tier of ['continental', 'proteam', 'worldtour'] as const) {
      for (const variant of [0, 1, 2, 3]) {
        const season = getSeasonCalendar(tier, variant).map(buildStageFromCalendarEvent);
        expect(season).toHaveLength(5);
        expect(season.every((s) => s.format === 'road')).toBe(true);
        // No course twice in one season
        if (tier !== 'continental') expect(new Set(getSeasonCalendar(tier, variant).map((e) => e.baseStageId)).size).toBe(5);
      }
    }
    // Quick Race still has them
    expect(STAGES.filter((s) => s.format === 'tt')).toHaveLength(2);
    expect(SEASON_CALENDARS.continental.some((e) => e.baseStageId === 'tdf-alpe-dhuez')).toBe(false);

    expect(SEASON_CALENDARS.proteam.some((e) => e.baseStageId === 'tdf-alpe-dhuez')).toBe(false);

    expect(SEASON_CALENDARS.worldtour.some((e) => e.baseStageId === 'tdf-alpe-dhuez')).toBe(true);
  });
});
