import { describe, expect, it } from 'vitest';
import { buildStageFromCalendarEvent, getSeasonCalendar } from '../../data/seasonCalendar';
import { createInitialCareer } from '../career';
import { CourseSpline } from '../CourseSpline';
import { boxedSpeedMs } from '../pelotonAI';
import { buildStartList } from '../startList';
import { getRaceDirector, isAtSprint } from '../raceDirector';

describe('coming through a packed bunch', () => {
  it('holds a rider behind the wheel in front of him, but never slower than that wheel', () => {
    for (let ahead = 0.3; ahead <= 3; ahead += 0.1) expect(boxedSpeedMs(ahead, 0, 17)).toBeGreaterThan(17);
    expect(boxedSpeedMs(1.5, 0.2, 17)).toBeLessThan(18.5);
  });

  it('costs nothing once he has come round it, or has room', () => {
    expect(boxedSpeedMs(1.5, 0.8, 17)).toBe(Infinity);
    expect(boxedSpeedMs(5, 0, 17)).toBe(Infinity);
    expect(boxedSpeedMs(-1, 0, 17)).toBe(Infinity);
  });
});

describe('an intermediate sprint', () => {
  it('is known where the line is, and is no attack until well after it', () => {
    const career = { ...createInitialCareer(), teamId: 'coloquick' };
    const stage = buildStageFromCalendarEvent(getSeasonCalendar('continental')[0]);
    for (const scale of [0.25, 1]) {
      const spline = new CourseSpline(stage, scale);
      const director = getRaceDirector(buildStartList({ stage, career, spline, seed: 3 }))!;
      const lineM = stage.lines.find((l) => l.type === 'sprint')!.distKm * 1000 * scale;
      expect(Math.abs(director.sprintsM[0] - lineM)).toBeLessThan(lineM * 0.03);
      expect(isAtSprint(director, lineM - 100)).toBe(true);
      expect(isAtSprint(director, lineM + 60)).toBe(true);
      expect(isAtSprint(director, lineM + 400)).toBe(false);
      expect(isAtSprint(director, lineM - 900)).toBe(false);
    }
  });
});
