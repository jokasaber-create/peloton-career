import { describe, expect, it } from 'vitest';
import {
  readChasers,
  readFreeRideCue,
  readMarkerDots,
  readNearbyRiders,
  readNearestAhead,
  readRoadAhead,
  readTeammates,
  readWorkoutInfo,
} from '../../components/race/hudSnapshot';
import { buildLeaderboardItems } from '../../components/race/RaceRightColumn';
import { buildStageFromCalendarEvent, getSeasonCalendar } from '../../data/seasonCalendar';
import { LiveRiderSimState, WorkoutDefinition } from '../../types/game';
import { computeFreeRideRewards, createInitialCareer } from '../career';
import { CourseSpline } from '../CourseSpline';
import { PelotonStepMetrics } from '../pelotonAI';
import { buildStartList } from '../startList';

const stage = buildStageFromCalendarEvent(getSeasonCalendar('continental')[0]);
const spline = new CourseSpline(stage, 1);

/** A field in a line, 5 m apart, with the player in the given place. */
function field(place: number): { riders: LiveRiderSimState[]; player: LiveRiderSimState } {
  const riders = buildStartList({ stage, career: { ...createInitialCareer(), teamId: 'coloquick' }, spline, seed: 1 });
  const player = riders.find((r) => r.isPlayer)!;
  const order = riders.filter((r) => !r.isPlayer);
  order.splice(place - 1, 0, player);
  order.forEach((r, i) => Object.assign(r, { position: i + 1, distanceM: 3000 - i * 5, lateralOffsetM: 0, gapToLeaderSec: i * 0.5, groupLabel: 'Peloton', isChasePulling: false }));
  return { riders, player };
}

describe('race screen snapshot', () => {
  it('lists ten places around the player, in order, also at both ends of the field', () => {
    for (const place of [1, 2, 3, 4, 20, 41, 42]) {
      const { riders, player } = field(place);
      const rows = readNearbyRiders(riders, player, null, 250);
      expect(rows).toHaveLength(10);
      expect(rows.some((r) => r.isPlayer)).toBe(true);
      expect(rows.map((r) => r.position)).toEqual(rows.map((_, i) => rows[0].position + i));
    }
  });

  it('adds men who chase and a close rival once, but not a distant rival', () => {
    const { riders, player } = field(3);
    const at = (p: number) => riders.find((r) => r.position === p)!;
    at(20).isChasePulling = true;
    expect(readNearbyRiders(riders, player, at(20).id, 250).filter((r) => r.position === 20)).toHaveLength(1);
    expect(readNearbyRiders(riders, player, at(25).id, 250).at(-1)).toMatchObject({ position: 25, isRival: true });
    at(25).gapToLeaderSec = 90;
    expect(readNearbyRiders(riders, player, at(25).id, 250).some((r) => r.position === 25)).toBe(false);
  });

  it('keeps the player on the list when many men chase up the road', () => {
    const { riders, player } = field(30);
    riders.filter((r) => r.position <= 9).forEach((r) => (r.isChasePulling = true));
    const shown = buildLeaderboardItems(readNearbyRiders(riders, player, null, 250)).flatMap((i) => (i.kind === 'rider' ? [i.rider] : []));
    expect(shown).toHaveLength(10);
    expect(shown.findIndex((r) => r.isPlayer)).toBe(8);
  });

  it('finds the wheel in front, not a man on the other side of the road', () => {
    const { riders, player } = field(5);
    expect(readNearestAhead(riders, player)).toBe(5);
    riders.find((r) => r.position === 4)!.lateralOffsetM = 4;
    expect(readNearestAhead(riders, player)).toBe(10);
    expect(readNearestAhead(...Object.values(field(1)) as [LiveRiderSimState[], LiveRiderSimState])).toBeNull();
  });

  it('shows the bunch behind only when the player is clear of it', () => {
    const { riders, player } = field(1);
    const metrics = (pelotonDist: number) => ({ pelotonDist, pelotonSpeedMs: 10 }) as PelotonStepMetrics;
    expect(readChasers(riders, player, metrics(2995))).toBeUndefined();
    expect(readChasers(riders, player, metrics(2900))).toMatchObject({ distM: 100, gapSec: 10, count: riders.length - 1 });
  });

  it('puts the break first on the profile, each man once and never the player', () => {
    const { riders, player } = field(12);
    riders.filter((r) => r.position <= 2).forEach((r) => (r.groupLabel = 'Breakaway'));
    const dots = readMarkerDots(riders, riders.find((r) => r.position === 1)!.id);
    expect(dots.map((d) => d.isBreakaway)).toEqual([true, true]);
    expect(dots.some((d) => d.id === player.id)).toBe(false);
  });

  it('lists the teammates only', () => {
    const { riders } = field(12);
    expect(readTeammates(riders, 'sit_in', undefined)).toHaveLength(riders.filter((r) => r.isTeammate).length);
  });

  it('warns of a climb before it starts and not while on it', () => {
    const { player } = field(1);
    const alpine = buildStageFromCalendarEvent(getSeasonCalendar('continental')[4]);
    const road = new CourseSpline(alpine, 1);
    let warned = 0;
    for (let m = 0; m < road.totalLengthM; m += 50) {
      Object.assign(player, { distanceM: m, gradePct: road.sampleAtDistance(m).gradePct });
      const { climbAheadPct } = readRoadAhead(road, alpine, player);
      if (climbAheadPct === null) continue;
      warned++;
      expect(climbAheadPct).toBeGreaterThanOrEqual(3.5);
      expect(player.gradePct).toBeLessThan(3);
    }
    expect(warned).toBeGreaterThan(0);
  });
});

const block = (label: string, durationSec: number, targetFtpPct: number, mode?: 'erg' | 'free') => ({ id: label, label, durationSec, targetFtpPct, targetCadence: 90, mode, cue: `${label} cue` });
const workout = { intervals: [block('Easy', 60, 0.5), block('Sprint', 20, 1.4, 'free'), block('Home', 40, 0.5)] } as unknown as WorkoutDefinition;

describe('workout and Free Ride snapshot', () => {
  const at = (cursorSec: number, rawPower3sW = 100) =>
    readWorkoutInfo({ workout, intervals: [], plannedSec: 120, cursorSec, ftp: 200, biasPct: 100, rawPower3sW, isInGrace: false, compliancePct: 90, isErgOn: true });

  it('follows the blocks, counts down to the next and stays in the last', () => {
    expect(at(0)).toMatchObject({ label: 'Easy', targetWatts: 100, inZone: true, countdown: null, nextLabel: 'Sprint', nextWatts: 280, nextMode: 'free' });
    expect(at(58).countdown).toBe(2);
    expect(at(60)).toMatchObject({ label: 'Sprint', mode: 'free', leftSec: 20, inZone: false });
    expect(at(60, 500).inZone).toBe(true);
    expect(at(500)).toMatchObject({ label: 'Home', leftSec: 0, progressPct: 100, nextLabel: null });
  });

  it('points at the next optional sprint of a Free Ride', () => {
    expect(readFreeRideCue(workout, 10)).toEqual({ cue: 'Easy cue', sprint: { label: 'Sprint', sec: 50, isNow: false } });
    expect(readFreeRideCue(workout, 65)).toEqual({ cue: 'Sprint cue', sprint: { label: 'Sprint', sec: 15, isNow: true } });
    expect(readFreeRideCue(workout, 90)).toEqual({ cue: 'Home cue', sprint: null });
    expect(readFreeRideCue(workout, 900).cue).toMatch(/as long as you like/);
  });

  it('pays nothing for standing still on a Free Ride', () => {
    const ride = { ...workout, targetSkill: 'enduranceTank', freeRideChallenge: { kind: 'steady_min', target: 12, label: '12 min' } } as WorkoutDefinition;
    expect(computeFreeRideRewards(createInitialCareer(), ride, 0, 0, 3600)).toMatchObject({ cash: 0, skillPoints: 0, skillXp: 0, fitnessDelta: 0, challengeHit: false });
    expect(computeFreeRideRewards(createInitialCareer(), ride, 6, 0, 720)).toMatchObject({ challengeHit: true, cash: 248 });
  });
});
