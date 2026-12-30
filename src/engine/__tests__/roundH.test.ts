import { describe, expect, it } from 'vitest';
import { CareerState, LiveRiderSimState, MiniTourState, RaceResultEntry, RiderRole, TourStandingEntry } from '../../types/game';
import { buildStageFromCalendarEvent, getSeasonCalendar } from '../../data/seasonCalendar';
import { createInitialCareer, rankTourGc, stageGcTimes } from '../career';
import { isBunchNews, spokenRadio } from '../coachVoice';
import { CourseSpline } from '../CourseSpline';
import { planStageObjectives } from '../objectives';
import { PelotonStepMetrics, stepPelotonSimulation } from '../pelotonAI';
import { buildStartList } from '../startList';
import { computeAbilityMultipliers, computeEquipmentStats } from '../physiology';
import { directRace, getRaceDirector, MOVE_ATTACK } from '../raceDirector';
import { drawTeamPlans } from '../teamPlan';
import { createTourPlay, overallAtStart, overallNote } from '../tourPlay';
import { TOUR_TT } from './timeTrials';

const TIERS = ['continental', 'proteam', 'worldtour'] as const;

function start(tier: (typeof TIERS)[number], event: number, seed: number, extra: Partial<CareerState> = {}) {
  const career: CareerState = { ...createInitialCareer(), teamId: { continental: 'coloquick', proteam: 'tudor', worldtour: 'uae' }[tier], ...extra };
  const stage = buildStageFromCalendarEvent(getSeasonCalendar(tier)[event]);
  const spline = new CourseSpline(stage, 0.25);
  const riders = buildStartList({ stage, career, spline, seed });
  return { career, stage, spline, riders, player: riders.find((r) => r.isPlayer)!, director: getRaceDirector(riders)! };
}

/** A tour after its first stage, with these gaps in start-list order. */
function tourWith(riders: LiveRiderSimState[], gapOf: (r: LiveRiderSimState, i: number) => number): MiniTourState {
  const standings: Record<string, TourStandingEntry> = {};
  riders.forEach((r, i) => {
    standings[r.id] = { riderId: r.id, name: r.name, teamId: r.teamId, teamCode: r.teamCode, isPlayer: r.isPlayer, gcTimeSec: 1000 + gapOf(r, i), sprintPoints: 0, komPoints: 0, stagesDone: 1 };
  });
  return { active: true, name: 'Tour', stageIds: ['a', 'b'], currentStageIdx: 1, standings };
}

describe('teams with a plan', () => {
  it('has two teams for the finish, half of them for the break, and the best finishers mostly in the first', () => {
    let best = 0;
    const field = start('worldtour', 3, 1);
    const skill = (r: LiveRiderSimState) => r.ratings.sprint;
    const top = Math.max(...field.riders.filter((r) => !r.isPlayer && !r.isTeammate).map(skill));
    for (let seed = 1; seed <= 20; seed++) {
      const { riders, director } = start('worldtour', 3, seed);
      const rivals = director.plans.filter((_, t) => t !== director.playerTeamIdx);
      const wishes = rivals.map((p) => p.wish);
      expect(wishes.filter((w) => w === 'finish')).toHaveLength(2);
      expect(wishes.filter((w) => w === 'break')).toHaveLength(Math.floor(rivals.length / 2));
      if (rivals.some((p) => p.wish === 'finish' && skill(riders[p.captain]) === top)) best++;
    }
    expect(best).toBeGreaterThanOrEqual(15);
  });

  it('always rides for the finish with the overall leader on board', () => {
    const { riders, director } = start('worldtour', 3, 1);
    const weakest = riders.findIndex((r) => r.teamId === director.teamIds[director.plans.findIndex((p) => p.wish === 'break')]);
    for (let k = 0; k < 10; k++) {
      const plans = drawTeamPlans(riders, director.teamIds, director.playerTeamIdx, (r) => r.ratings.sprint, weakest, () => k / 10);
      const plan = plans[director.teamIds.indexOf(riders[weakest].teamId)];
      expect(plan.wish).toBe('finish');
      expect(plan.captain).toBe(weakest);
    }
  });

  it('leaves the attacks to the small teams and the closing down to the big ones', () => {
    let attacksByFinishers = 0;
    let attacks = 0;
    for (let seed = 1; seed <= 6; seed++) {
      const { riders, player, director } = start('worldtour', 3, seed);
      riders.forEach((r) => (r.isBreakawayRider = false));
      // The bunch stays where it is, so only the choice of teams is looked at
      for (let t = 0; t < 200; t += 0.5) directRace(director, riders, player, t, player.distanceM, 20000, 0, 'sit_in', Infinity, 0.5);
      director.teamAttacks.forEach((n, t) => {
        attacks += n;
        if (director.plans[t].wish === 'finish') attacksByFinishers += n;
      });
    }
    expect(attacks).toBeGreaterThan(10);
    expect(attacksByFinishers / attacks).toBeLessThan(0.15);
  });
});

describe('the overall in a tour', () => {
  const line = (times: number[]) => times.map((timeSec, i) => ({ riderId: `r${i}`, timeSec, position: i + 1 }) as RaceResultEntry);

  it('gives a group one time and the first three bonus seconds', () => {
    const flat = stageGcTimes(line([100, 101, 103, 105, 109, 111]), { biome: 'coastal' });
    expect([...flat.values()]).toEqual([90, 94, 96, 100, 109, 109]);
    // In the hills a second is a gap
    const hills = stageGcTimes(line([100, 100.4, 100.9, 102, 102.5]), { biome: 'hills' });
    expect([...hills.values()]).toEqual([90, 94, 96, 102, 102]);
  });

  it('pays the bonus by place, also when the times are equal, and settles equal overall times on points', () => {
    const tied = [{ riderId: 'b', timeSec: 100, position: 2 }, { riderId: 'a', timeSec: 100, position: 1 }];
    const times = stageGcTimes(tied, { biome: 'coastal' });
    expect(times.get('a')).toBe(90);
    expect(times.get('b')).toBe(94);
    const { riders } = start('worldtour', 3, 1);
    const tour = tourWith(riders, () => 0);
    tour.standings[riders[7].id].sprintPoints = 12;
    expect(rankTourGc(tour)[0].riderId).toBe(riders[7].id);
  });

  it('tells about men close to the player, and says where he stands as the stage starts', () => {
    const { riders } = start('worldtour', 3, 1);
    const tour = createTourPlay(riders, rankTourGc(tourWith(riders, (_, i) => (i === 0 ? 20 : i * 4))))!;
    expect(overallNote(tour, 3)).toBe(' He is 8 s ahead of you overall');
    expect(overallNote(tour, 7)).toBe(' He is 8 s behind you overall');
    expect(overallNote(tour, 15)).toBe('');
    expect(overallNote(null, 3)).toBe('');
    expect(overallAtStart(tour, riders)).toMatch(/^You are \d+th overall\. Next is .+/);
    const leading = createTourPlay(riders, rankTourGc(tourWith(riders, (_, i) => i * 4)))!;
    expect(leading.leader).toBe(0);
    expect(leading.threats).toHaveLength(3);
    expect(leading.threats.some((i) => riders[i].isTeammate)).toBe(false);
    expect(overallAtStart(leading, riders)).toMatch(/^You lead overall\. .+ is next, 4 s behind$/);
  });

  it('lets the team of a leading player defend the lead, until one of its own is in the break', () => {
    const plain = start('worldtour', 3, 5);
    const { riders, player, director } = start('worldtour', 3, 5, { miniTour: tourWith(plain.riders, (_, i) => i * 4) });
    expect(director.tour?.leader).toBe(director.playerIdx);
    const rival = riders.findIndex((r) => !r.isPlayer && !r.isTeammate && !r.isStar);
    riders.forEach((r, i) => (r.isBreakawayRider = i === rival));
    riders[rival].distanceM = player.distanceM + 300;
    Object.assign(director, { phase: 'settled', settledSec: 0, controlTeamIdx: director.playerTeamIdx });
    director.teamInFront.fill(false);
    directRace(director, riders, player, 60, player.distanceM, 10000, 60, 'sit_in');
    expect(director.isControlling).toBe(true);
    expect(director.controlTeamIdx).toBe(director.playerTeamIdx);
    expect(riders[director.pullerA].isTeammate).toBe(true);
    director.teamInFront[director.playerTeamIdx] = true;
    directRace(director, riders, player, 61, player.distanceM, 10000, 60, 'sit_in');
    expect(director.controlTeamIdx).not.toBe(director.playerTeamIdx);
  });
});

describe('the rival in the race', () => {
  /** The player jumps from the front with the rival this far behind him, and is clear some seconds later. */
  function attack(seed: number, behindM: number, reserve = 1, isStaying = false) {
    const field = start('worldtour', 3, seed);
    const rivalRider = field.riders.find((r) => !r.isPlayer && !r.isTeammate && r.isStar)!;
    const { riders, player, director } = start('worldtour', 3, seed, { rival: { riderId: rivalRider.id, name: rivalRider.name, teamId: rivalRider.teamId, sinceSeason: 1, wins: 0, losses: 0, lastMeeting: null } });
    riders.forEach((r) => (r.isBreakawayRider = false));
    director.phase = 'attacks';
    director.nextAttackSec = Infinity;
    const bunchM = 500;
    riders.forEach((r) => (r.distanceM = bunchM - 5));
    player.distanceM = bunchM + 5;
    player.powerW = 700;
    const rival = riders[director.rivalIdx];
    rival.distanceM = player.distanceM - behindM;
    rival.wPrimeJ = rival.wPrimeMaxJ * reserve;
    for (let t = 20; t < 28; t += 0.5) {
      directRace(director, riders, player, t, bunchM, 10000, 0, 'sit_in', 300, 0.5);
      if (t < 22) continue;
      player.distanceM = bunchM + 25;
      if (!isStaying) rival.distanceM = player.distanceM - 3;
    }
    return { isFollowing: director.move[director.rivalIdx] === MOVE_ATTACK, radio: director.radio };
  }

  it('goes with the player more often than not, though he is a star, and it is said', () => {
    const tries = Array.from({ length: 30 }, (_, k) => attack(k + 1, 10));
    const followed = tries.filter((x) => x.radio.endsWith('is on your wheel'));
    expect(followed.length).toBeGreaterThanOrEqual(11);
    expect(followed.length).toBeLessThanOrEqual(25);
    for (const x of followed) {
      expect(x.isFollowing).toBe(true);
      expect(x.radio).toMatch(/^You attack! .+ is on your wheel$/);
    }
  });

  it('cannot follow from too far back or with an empty reserve, and is not said to when he was dropped', () => {
    for (let seed = 1; seed <= 10; seed++) {
      expect(attack(seed, 24).radio).not.toContain('on your wheel');
      expect(attack(seed, 10, 0.3).radio).not.toContain('on your wheel');
      expect(attack(seed, 10, 1, true).radio).not.toContain('on your wheel');
    }
  });

  it('wants the wheel on the run-in in about half the races, and never without a rival', () => {
    const rider = start('worldtour', 3, 1).riders.find((r) => !r.isPlayer && !r.isTeammate)!;
    const rival = { riderId: rider.id, name: rider.name, teamId: rider.teamId, sinceSeason: 1, wins: 0, losses: 0, lastMeeting: null };
    let wants = 0;
    for (let seed = 1; seed <= 40; seed++) {
      if (start('worldtour', 3, seed, { rival }).director.rivalWantsWheel) wants++;
      expect(start('worldtour', 3, seed).director.rivalWantsWheel).toBe(false);
    }
    expect(wants).toBeGreaterThan(8);
    expect(wants).toBeLessThan(30);
  });

  it('sits right behind the player on the run-in', () => {
    const rider = start('continental', 0, 1).riders.find((r) => !r.isPlayer && !r.isTeammate && r.role === 'domestique')!;
    const rival = { riderId: rider.id, name: rider.name, teamId: rider.teamId, sinceSeason: 1, wins: 0, losses: 0, lastMeeting: null };
    // He does not get there every time: some days he is caught on the wrong side of the bunch
    const isBehind = (seed: number) => {
      const { career, stage, spline, riders, player, director } = start('continental', 0, seed, { rival });
      director.rivalWantsWheel = true;
      const him = riders[director.rivalIdx];
      const metrics = { breakawayCount: 0, breakawayGapSec: 0, pelotonDist: 12, pelotonSpeedMs: 10, maxBreakDist: 0 } as PelotonStepMetrics;
      let near = 0;
      let n = 0;
      let toGoM = Infinity;
      for (let t = 0; toGoM > 500 && t < 1500; t += 0.05) {
        const watts = career.calibration.ftp * Math.max(0.4, Math.min(1.3, 0.68 - (player.distanceM - metrics.pelotonDist - 3) * 0.03));
        stepPelotonSimulation({
          riders, spline, stage, calibration: career.calibration, dtSec: 0.05, elapsedSec: t, teamOrder: 'sit_in',
          abilitiesMult: computeAbilityMultipliers(career.abilities), equipmentStats: computeEquipmentStats(career.equipped),
          playerCadenceRpm: 90, playerHrBpm: 140, playerLateralSteer: 0, playerRawWatts: watts, linesCrossed: new Set(), lineCrossCounts: {}, outMetrics: metrics,
        });
        toGoM = spline.totalLengthM - player.distanceM;
        if (toGoM > 1300) continue;
        n++;
        const behindM = player.distanceM - him.distanceM;
        if (behindM > 0 && behindM < 6) near++;
      }
      return director.isRivalWheelTold && near / n > 0.6;
    };
    expect([60, 61, 62, 63, 64, 65, 66, 67].filter(isBehind).length).toBeGreaterThanOrEqual(4);
  }, 60_000);
});

describe('the coach in the ear and his jobs', () => {
  const team = (code: string) => (code === 'LTK' ? 'Lidl' : 'Tudor');

  it('says the new lines as a person would', () => {
    expect(spokenRadio('LTK closes it down for Milan', team)).toBe('Lidl are chasing for Milan. Let them do the work.');
    expect(spokenRadio('LTK controls the pace for Milan', team)).toBeNull();
    expect(isBunchNews('LTK closes it down for Milan')).toBe(true);
    expect(isBunchNews('Our team controls the pace to defend your lead')).toBe(true);
    expect(spokenRadio('Jorgenson (TVL) attacks on the climb! He is 8 s ahead of you overall', team)).toBe('Attack! Jorgenson from Tudor. Overall, that is a rider 8 seconds ahead of you.');
    expect(spokenRadio('Your rival Hobolth (TCR) attacks!', team)).toBe('Your rival attacks! Hobolth is going.');
    expect(spokenRadio('Counter-attack by your rival Hobolth (TCR)!', team)).toBe('Your rival attacks! Hobolth is going.');
    expect(spokenRadio('You attack! Hobolth is on your wheel', team)).toBe('You are clear, but Hobolth is on your wheel.');
    expect(spokenRadio('You are 14th overall. Next is Almeida, 6 s ahead', team)).toBe('You are 14th overall. Almeida is next, 6 seconds ahead of you.');
  });

  it('asks for places a rider on target can reach against the clock and on a summit finish', () => {
    const plansOf = (event: number, role: RiderRole, stage = buildStageFromCalendarEvent(getSeasonCalendar('worldtour')[event])) =>
      Array.from({ length: 12 }, (_, k) => planStageObjectives(stage, { ...createInitialCareer(), role, seasonNumber: k + 1 })).flat();
    expect(plansOf(2, 'free_role', TOUR_TT).find((o) => o.type === 'finish_top')!.targetValue).toBe(25);
    const kom = plansOf(4, 'climber').filter((o) => o.type === 'kom_top');
    expect(kom.length).toBeGreaterThan(0);
    for (const o of kom) expect(o).toMatchObject({ targetValue: 19, title: expect.stringMatching(/^Top 19 at /) });
  });

  it('rarely asks for the best place in the team on flat Continental races', () => {
    let asked = 0;
    let races = 0;
    for (const ev of getSeasonCalendar('continental')) {
      const stage = buildStageFromCalendarEvent(ev);
      if (stage.format === 'tt' || stage.biome === 'alpine' || stage.biome === 'hills' || stage.profile !== undefined) continue;
      for (const role of ['free_role', 'sprinter', 'domestique'] as RiderRole[])
        for (let seasonNumber = 1; seasonNumber <= 30; seasonNumber++) {
          races++;
          if (planStageObjectives(stage, { ...createInitialCareer(), role, seasonNumber }).some((o) => o.type === 'best_teammate')) asked++;
        }
    }
    expect(races).toBeGreaterThan(80);
    expect(asked / races).toBeLessThan(0.06);
  });
});
