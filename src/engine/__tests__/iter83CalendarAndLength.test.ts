import { describe, expect, it } from 'vitest';
import { DISTANCE_SCALE_META, getDistanceScaleFactor, normalizeDistanceScale } from '../../data/stages';
import { SEASON_CALENDARS } from '../../data/seasonCalendar';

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

  it('removes TT from Continental, gives ProTeam a flat shorter prologue TT, and reserves Alpe d’Huez for WorldTour', () => {
    expect(SEASON_CALENDARS.continental.some((e) => e.format === 'tt')).toBe(false);
    expect(SEASON_CALENDARS.continental.some((e) => e.baseStageId === 'tdf-alpe-dhuez')).toBe(false);

    const proTt = SEASON_CALENDARS.proteam.find((e) => e.format === 'tt');
    expect(proTt).toBeDefined();
    expect(proTt!.baseStageId).toBe('coastal-chrono-tt');
    expect(proTt!.distanceKmOverride).toBeLessThanOrEqual(11);
    expect(SEASON_CALENDARS.proteam.some((e) => e.baseStageId === 'tdf-alpe-dhuez')).toBe(false);

    expect(SEASON_CALENDARS.worldtour.some((e) => e.baseStageId === 'tdf-alpe-dhuez')).toBe(true);
  });
});
