import { describe, expect, it } from 'vitest';
import { buildStageFromCalendarEvent, EDITION_COUNT, getCalendarEdition, getSeasonCalendar, SEASON_CALENDARS } from '../../data/seasonCalendar';
import { getDistanceScaleFactor, getStageById, STAGES } from '../../data/stages';
import { careerStorage } from '../../storage/careerStorage';
import { CareerState, TeamTier } from '../../types/game';
import * as Career from '../career';
import { getCourse, getRaceKind, planRider, racePlan } from '../courseInsight';
import { CourseSpline } from '../CourseSpline';
import { buildStartBoxBriefing } from '../startBox';
import { trophyShelf } from '../trophies';

const TIERS: TeamTier[] = ['continental', 'proteam', 'worldtour'];
const NEW_COURSES = ['white-roads', 'riviera-capes', 'fjord-road', 'sierra-summit', 'autumn-lakes', 'green-walls', 'sunflower-sprint', 'two-passes'];
const editions = Array.from({ length: EDITION_COUNT }, (_, i) => i);
const coursesOf = (tier: TeamTier, variant: number) => getSeasonCalendar(tier, variant).map((e) => e.baseStageId);

describe('new courses', () => {
  it('never bend enough to brake for', () => {
    for (const id of NEW_COURSES)
      for (const scale of ['short', 'long'] as const) {
        const spline = new CourseSpline(getStageById(id), getDistanceScaleFactor(scale));
        // Riders start to slow at 0.015
        for (let d = 0; d <= spline.totalLengthM; d += 5) expect(Math.abs(spline.sampleAtDistance(d).curvature), `${id} ${scale} ${d}`).toBeLessThan(0.0075);
      }
  });

  it('states the metres it climbs, and puts every line on the road it is named after', () => {
    for (const id of NEW_COURSES) {
      const stage = getStageById(id);
      const up = stage.waypoints.reduce((sum, w, i, all) => sum + (i > 0 ? Math.max(0, w.y - all[i - 1].y) : 0), 0);
      expect(stage.elevationGainM, id).toBe(Math.round(up));
      for (const l of stage.lines) if (l.type !== 'flamme') expect(stage.waypoints.find((w) => w.distKm === l.distKm)?.landmark, `${id} ${l.label}`).toContain(l.label);
    }
  });

  it('are the kind of race they are meant to be', () => {
    const kinds = Object.fromEntries(NEW_COURSES.map((id) => [id, getRaceKind(getStageById(id), getCourse(getStageById(id), 0.56))]));
    expect(kinds).toEqual({
      'white-roads': 'white_road', 'riviera-capes': 'bunch_sprint', 'fjord-road': 'crosswind', 'sierra-summit': 'summit',
      'autumn-lakes': 'late_climb', 'green-walls': 'hills', 'sunflower-sprint': 'bunch_sprint', 'two-passes': 'summit',
    });
  });

  it('never calls a white road cobbles', () => {
    const stage = getStageById('white-roads');
    const plan = racePlan(stage, getCourse(stage, 0.56), planRider(Career.createInitialCareer()), null);
    const { tactic, bullets } = buildStartBoxBriefing(stage, [], 'Alex');
    const text = JSON.stringify([plan, tactic, bullets, stage]).replace(/"surface":"cobbles"/g, '');
    expect(text).toContain('white road');
    expect(text).not.toMatch(/cobble|stones|pavé/i);
  });
});

describe('four editions of the calendar', () => {
  it('has five road races on five courses in every season, with the same ids', () => {
    for (const tier of TIERS)
      for (const v of editions) {
        const season = getSeasonCalendar(tier, v);
        expect(season.map((e) => e.id)).toEqual(SEASON_CALENDARS[tier].map((e) => e.id));
        expect(new Set(season.map((e) => e.baseStageId)).size, `${tier} ${v}`).toBe(5);
        for (const e of season) {
          expect(STAGES.some((s) => s.id === e.baseStageId)).toBe(true);
          expect(buildStageFromCalendarEvent(e).format).toBe('road');
        }
      }
  });

  it('gives every season a sprint, a climb, and a day for stones, wind or a break', () => {
    for (const tier of TIERS)
      for (const v of editions) {
        const kinds = getSeasonCalendar(tier, v).map((e) => {
          const stage = buildStageFromCalendarEvent(e);
          return getRaceKind(stage, getCourse(stage, 0.56));
        });
        const has = (...k: string[]) => kinds.some((x) => k.includes(x));
        const label = `${tier} ${v}: ${kinds}`;
        expect(has('bunch_sprint', 'rolling'), label).toBe(true);
        expect(has('summit', 'late_climb', 'hills'), label).toBe(true);
        expect(has('pave', 'white_road', 'crosswind'), label).toBe(true);
        expect(new Set(kinds).size, label).toBeGreaterThanOrEqual(v < 2 ? 3 : 4);
      }
  });

  it('brings new courses in each of the first four seasons, at every level', () => {
    for (const tier of TIERS) {
      const seen = new Set<string>();
      for (const v of editions) {
        const fresh = coursesOf(tier, v).filter((id) => !seen.has(id));
        expect(fresh.length, `${tier} ${v}`).toBeGreaterThanOrEqual(v < 2 ? 1 : 2);
        fresh.forEach((id) => seen.add(id));
      }
    }
    const used = new Set(TIERS.flatMap((t) => editions.flatMap((v) => coursesOf(t, v))));
    for (const id of NEW_COURSES) expect(used.has(id), id).toBe(true);
  });

  it('gives one name one course within a level, because the record of a race follows its name', () => {
    for (const tier of TIERS) {
      const courseOf = new Map<string, string>();
      for (const v of editions)
        for (const e of getSeasonCalendar(tier, v)) {
          expect(courseOf.get(e.name) ?? e.baseStageId, e.name).toBe(e.baseStageId);
          courseOf.set(e.name, e.baseStageId);
        }
    }
  });

  it('keeps the trophy classics in turns, and says the right year', () => {
    for (let v = 0; v < 16; v++) {
      expect(getCalendarEdition(v) % 2).toBe(v % 2);
      const names = getSeasonCalendar('worldtour', v).map((e) => e.name);
      const shelf = trophyShelf({ ...Career.createInitialCareer(), seasonTier: 'worldtour', seasonNumber: v + 1, calendarVariant: v });
      for (const t of shelf) if (t.def.id !== 'tour') expect(names.includes(t.def.name), `${t.def.name} ${v}`).toBe(t.nextYear === 2025 + v + 1);
    }
  });
});

describe('a career from before there were four editions', () => {
  const saved = (change: Partial<CareerState>): CareerState => {
    const { calendarEditions: _, ...old } = { ...Career.createInitialCareer('Old Rider', 'DEN'), ...change };
    return careerStorage.importJson(JSON.stringify(old));
  };
  const signed = () => {
    const c = Career.createInitialCareer('Old Rider', 'DEN');
    return Career.applyContract(c, Career.generateContractOffers(c)[0]);
  };

  it('keeps its races in the middle of a season, and gets new ones after it', () => {
    for (const calendarVariant of [2, 3, 4, 5, 6, 7])
      for (const tier of TIERS) {
        const c = saved({ ...signed(), seasonTier: tier, seasonNumber: calendarVariant + 1, calendarVariant, calendarIndex: 2 });
        expect(coursesOf(tier, c.calendarVariant), `${tier} ${calendarVariant}`).toEqual(coursesOf(tier, calendarVariant % 2));
        const nextEdition = getCalendarEdition(c.calendarVariant + 1);
        expect(nextEdition).toBeGreaterThanOrEqual(2);
      }
  });

  it('keeps them too when only the contract is signed or the season is over', () => {
    expect(saved({ ...signed(), calendarVariant: 2, calendarIndex: 0 }).calendarVariant).toBe(4);
    expect(saved({ contract: null, calendarVariant: 3, seasonCompleted: true }).calendarVariant).toBe(1);
  });

  it('starts on a new edition when nothing is signed yet', () => {
    expect(getCalendarEdition(saved({ contract: null, calendarVariant: 2 }).calendarVariant)).toBe(2);
    expect(getCalendarEdition(saved({ contract: null, calendarVariant: 5 }).calendarVariant)).toBe(3);
  });

  it('is only moved once', () => {
    const once = saved({ ...signed(), calendarVariant: 2, calendarIndex: 2 });
    const twice = careerStorage.importJson(careerStorage.exportJson(once));
    expect(twice.calendarVariant).toBe(once.calendarVariant);
    const later = { ...once, calendarVariant: 6, calendarIndex: 1 };
    expect(careerStorage.importJson(careerStorage.exportJson(later)).calendarVariant).toBe(6);
  });
});
