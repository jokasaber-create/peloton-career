import { describe, expect, it } from 'vitest';
import { toMap } from '../../data/routeMapLand';
import { buildStageFromCalendarEvent, EDITION_COUNT, getSeasonCalendar } from '../../data/seasonCalendar';
import { getDistanceScaleFactor, getStageById, STAGES } from '../../data/stages';
import { TRAINING_ROUTES } from '../../data/trainingRoutes';
import { TeamTier } from '../../types/game';
import { formatFinishMargin } from '../../utils/format';
import { getCourse, getRaceKind } from '../courseInsight';
import { CourseSpline } from '../CourseSpline';
import { FREE_RIDE_SEGMENTS, FreeRideSegmentTracker, resolveCourseSegments, segmentBests, SPRINT_M } from '../freeRideSegments';
import { findClimbs } from '../pacing';
import { createInitialCareer } from '../career';
import { planStageObjectives } from '../objectives';
import { terrainOf } from '../raceCatalog';
import { peakPowers } from '../rideAnalytics';

const COURSES = ['provence-lavender', 'ventoux-giant', 'dolomites-pass', 'highland-lochs', 'flanders-bergs', 'pyrenees-tourmalet'];
const TIERS: TeamTier[] = ['continental', 'proteam', 'worldtour'];
/** The six are written without long dashes, on the road and in every text about it. */
const LONG_DASH = /—/;

describe('the six courses of iterations 112 to 123', () => {
  it('climb as much as they say, without spikes or bends to brake for', () => {
    for (const id of COURSES) {
      const stage = getStageById(id);
      const profile = new CourseSpline(stage, 1).sampleElevationProfile(800);
      const climbed = profile.reduce((sum, p, i) => sum + (i > 0 ? Math.max(0, p.elevM - profile[i - 1].elevM) : 0), 0);
      expect(Math.abs(climbed - stage.elevationGainM), id).toBeLessThan(3);
      for (const p of profile) expect(Math.abs(p.gradePct), id).toBeLessThan(12);
      for (const scale of ['short', 'long'] as const) {
        const spline = new CourseSpline(stage, getDistanceScaleFactor(scale));
        for (let d = 0; d <= spline.totalLengthM; d += 5) expect(Math.abs(spline.sampleAtDistance(d).curvature), `${id} ${scale} ${d}`).toBeLessThan(0.0075);
      }
      expect(JSON.stringify(stage)).not.toMatch(LONG_DASH);
    }
  });

  it('have their mountain lines at the top of a hill, or on the way up a summit finish', () => {
    for (const id of COURSES) {
      const stage = getStageById(id);
      const spline = new CourseSpline(stage, 1);
      const at = (m: number) => spline.sampleAtDistance(m).position.y;
      for (const l of stage.lines.filter((x) => x.type === 'kom')) {
        const m = l.distKm * 1000;
        expect(stage.waypoints.find((w) => w.distKm === l.distKm)?.landmark, l.label).toContain(l.label);
        expect(at(m) - at(m - 1000), l.label).toBeGreaterThan(25);
        if (stage.biome !== 'alpine') expect(Math.max(at(m - 400), at(m + 400)), l.label).toBeLessThan(at(m));
      }
    }
  });

  it('finish uphill where the race is about the last climb', () => {
    for (const id of ['ventoux-giant', 'dolomites-pass', 'pyrenees-tourmalet', 'flanders-bergs'])
      for (const factor of [0.28, 0.56]) expect(findClimbs(new CourseSpline(getStageById(id), factor)).some((c) => c.isToFinish), `${id} ${factor}`).toBe(true);
  });
});

describe('the calendar with new courses in it', () => {
  it('has one summit finish and at most two races on stones in a season', () => {
    for (const tier of TIERS)
      for (let v = 0; v < EDITION_COUNT; v++) {
        const kinds = getSeasonCalendar(tier, v).map((e) => {
          const stage = buildStageFromCalendarEvent(e);
          return getRaceKind(stage, getCourse(stage, 0.56));
        });
        expect(kinds.filter((k) => k === 'summit').length, `${tier} ${v}`).toBeLessThanOrEqual(1);
        expect(kinds.filter((k) => k === 'pave' || k === 'white_road').length, `${tier} ${v}: ${kinds}`).toBeLessThanOrEqual(2);
      }
  });

  it('still knows the land of races that have left it', () => {
    expect(terrainOf('Vineyard Pro Race')).toBe('boulevard');
    expect(terrainOf('Canal Classic Pro')).toBe('boulevard');
  });
});

describe('the coach on the biggest mountain', () => {
  it('allows more time to the winner than on a shorter climb, and asks for the same place', () => {
    const [sierra, tourmalet] = [2, 1].map((v) => buildStageFromCalendarEvent(getSeasonCalendar('proteam', v)[4]));
    const seen = (stage: typeof sierra, type: string) => {
      const targets = new Set<number>();
      for (let seasonNumber = 2; seasonNumber < 60; seasonNumber++)
        for (const o of planStageObjectives(stage, { ...createInitialCareer(), teamId: 'tudor', role: 'climber', seasonNumber, distanceScale: 'long' })) if (o.type === type) targets.add(o.targetValue);
      return [...targets];
    };
    expect([sierra.elevationGainM, tourmalet.elevationGainM]).toEqual([782, 1405]);
    expect(seen(sierra, 'finish_gap')).toEqual([70]);
    expect(seen(tourmalet, 'finish_gap')).toEqual([120]);
    expect(seen(tourmalet, 'finish_top')).toEqual(seen(sierra, 'finish_top'));
  });
});

describe('the route map', () => {
  it('has no pin under another one', () => {
    const pins = TRAINING_ROUTES.map((r) => ({ id: r.id, ...toMap(r.lat, r.lon) }));
    // Twice the radius of a pin
    pins.forEach((a, i) => pins.slice(i + 1).forEach((b) => expect(Math.hypot(a.x - b.x, a.y - b.y), `${a.id} ${b.id}`).toBeGreaterThan(28)));
  });
});

describe('timed segments', () => {
  it('lie on the lap that a Free Ride goes round, one after the other', () => {
    for (const stage of STAGES) {
      const total = stage.baseDistanceKm * 1000;
      let from = 350;
      for (const s of resolveCourseSegments(stage.id, total)) {
        expect(s.startM, s.id).toBeGreaterThan(from);
        from = s.endM;
        expect(s.endM, s.id).toBeLessThan(total - 250);
      }
    }
  });

  it('are a sprint for half a minute, or a climb worth the name, at every length', () => {
    for (const factor of [1, getDistanceScaleFactor('long'), getDistanceScaleFactor('short')])
      for (const stage of STAGES) {
        const total = stage.baseDistanceKm * 1000 * factor;
        let from = 0;
        for (const s of resolveCourseSegments(stage.id, total)) {
          if (s.kind === 'sprint') expect(s.lengthM, s.id).toBe(SPRINT_M);
          else expect(s.lengthM, s.id).toBeGreaterThan(1100 * factor);
          expect(s.startM, s.id).toBeGreaterThan(from);
          expect(s.endM, s.id).toBeLessThan(total - 250 * factor);
          from = s.endM;
        }
      }
  });

  it('keep a best time per length, and never read one from a road that has moved', () => {
    const ride = (length: 'full' | 'short', prs: Record<string, number>) => {
      const t = new FreeRideSegmentTracker('nordic-coastal-classic', 10000, prs, length);
      const [s] = t.segments;
      t.step(s.startM - 5, 200, 1);
      t.step(s.startM + 1, 600, 1);
      return { done: t.step(s.endM + 1, 600, 25)!, prs: t.getUpdatedPrs() };
    };
    const full = ride('full', { 'coastal-town-sprint': 300 });
    expect(full.done.prSec).toBeNull();
    const short = ride('short', full.prs);
    expect(short.done.prSec).toBeNull();
    expect(segmentBests(short.prs).map((b) => b.length)).toEqual(['full', 'short']);
  });

  it('go up when they are called a climb, and are not a descent when they are called a sprint', () => {
    for (const def of FREE_RIDE_SEGMENTS) {
      const stage = getStageById(def.stageId);
      const spline = new CourseSpline(stage, 1);
      const s = resolveCourseSegments(def.stageId, spline.totalLengthM).find((x) => x.id === def.id)!;
      const pct = ((spline.sampleAtDistance(s.endM).position.y - spline.sampleAtDistance(s.startM).position.y) / s.lengthM) * 100;
      if (def.kind === 'kom') expect(pct, s.id).toBeGreaterThan(4);
      else expect(Math.abs(pct), s.id).toBeLessThan(1.5);
    }
  });
});

describe('numbers after and during the ride', () => {
  it('reads the 5 second peak from the whole recording, second by second', () => {
    const powerW = Uint16Array.from({ length: 1800 }, (_, t) => (t === 900 ? 1200 : t >= 900 && t < 905 ? 800 : 200));
    expect(peakPowers(powerW).peak5sW).toBe(880);
    expect(peakPowers(powerW).peak5mW).toBe(211);
    expect(peakPowers([])).toEqual({ peak5sW: null, peak1mW: null, peak5mW: null });
  });

  it('never counts sixty seconds in a minute that has passed', () => {
    expect(formatFinishMargin(4, 659.7, 600)).toBe('+1:00');
    expect(formatFinishMargin(4, 719.6, 600)).toBe('+2:00');
  });
});
