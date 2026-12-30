import { afterEach, describe, expect, it } from 'vitest';
import { buildStageFromCalendarEvent, getSeasonCalendar } from '../../data/seasonCalendar';
import { applyTransfersOf, getRidersByTeam } from '../../data/teamsAndRiders';
import { careerStorage } from '../../storage/careerStorage';
import { CareerState, HelperJob, LiveRiderSimState, RaceResultEntry } from '../../types/game';
import { applyContract, createInitialCareer, generateContractOffers } from '../career';
import { CourseSpline } from '../CourseSpline';
import {
  afterRace, candidatesFor, chooseFollower, crewMove, isCrewOpen, makeRoomForYoung, MATE_STEPS, MAX_MATE_LEVEL, NO_CREW, racePlanFor, readCrew, releaseMate, squadOf, teachMate,
} from '../crew';
import { computeAbilityMultipliers, computeEquipmentStats } from '../physiology';
import { noteMovedUp, mateReports } from '../peloton/mateDeeds';
import { captainExtraGainMs, chaseChoice, MATE_SAVES, newMate, savesNow } from '../peloton/mateJobs';
import { stepPelotonSimulation } from '../pelotonAI';
import { pickProtege, TALENTS } from '../protege';
import { selectStartListEntries, buildStartList } from '../startList';
import { riderEnergyPct } from '../teamEnergy';

const base = (over: Partial<CareerState> = {}): CareerState => {
  const c = createInitialCareer('Test Rider', 'DEN');
  return {
    ...c, teamId: 'cofidis', seasonTier: 'proteam', seasonNumber: 4, reputation: 900, skillPoints: 2000, cash: 100000,
    abilities: { sprintExplosiveness: 4, enduranceTank: 4, climbingEfficiency: 4, pelotonDrafting: 4, aeroDescending: 4 }, ...over,
  };
};
const JOB_IDS: HelperJob[] = ['leadout', 'climbs', 'flat', 'captain'];
const teachAll = (c: CareerState, level = 1) =>
  JOB_IDS.reduce((s, job) => {
    const [man] = candidatesFor(s, job);
    for (let l = 0; l < level; l++) s = teachMate(s, job, man.id);
    return s;
  }, c);
const paid = (c: CareerState) => c.crew.mates.reduce((s, m) => s + m.paid, 0);

afterEach(() => applyTransfersOf({ rival: null }));

describe('teaching a teammate', () => {
  it('opens at twenty skill levels, and never for a star or a second job', () => {
    const early = base({ abilities: { ...base().abilities, aeroDescending: 3 } });
    expect(isCrewOpen(early)).toBe(false);
    expect(teachMate(early, 'flat', candidatesFor(early, 'flat')[0].id)).toBe(early);
    const c = base();
    const star = squadOf(c).find((r) => r.isStar)!;
    expect(teachMate(c, 'flat', star.id)).toBe(c);
    const [man] = candidatesFor(c, 'flat');
    const one = teachMate(c, 'flat', man.id);
    expect(one.crew.mates).toHaveLength(1);
    expect(teachMate(one, 'captain', man.id)).toBe(one);
    expect(teachMate(one, 'flat', candidatesFor(one, 'flat')[0].id)).toBe(one);
  });

  it('costs points and money, stops at the top, and pays half the points back', () => {
    const c = base();
    const [man] = candidatesFor(c, 'climbs');
    const top = Array.from({ length: 5 }).reduce<CareerState>((s) => teachMate(s, 'climbs', man.id), c);
    const all = MATE_STEPS.reduce((s, x) => ({ points: s.points + x.points, cash: s.cash + x.cash }), { points: 0, cash: 0 });
    expect(top.crew.mates[0].level).toBe(MAX_MATE_LEVEL);
    expect(c.skillPoints - top.skillPoints).toBe(all.points);
    expect(c.cash - top.cash).toBe(all.cash);
    const gone = releaseMate(top, man.id);
    expect(gone.crew.mates).toHaveLength(0);
    // The top level gives all of it back, the ones below it half
    expect(gone.skillPoints).toBe(top.skillPoints + all.points);
    expect(gone.cash).toBe(top.cash);
    const three = Array.from({ length: 3 }).reduce<CareerState>((s) => teachMate(s, 'climbs', man.id), c);
    expect(releaseMate(three, man.id).skillPoints).toBe(three.skillPoints + three.crew.mates[0].paid / 2);
    const poor = base({ cash: MATE_STEPS[0].cash - 1 });
    expect(teachMate(poor, 'climbs', man.id)).toBe(poor);
  });

  it('teaches the young rider for half the points, and gives back all of them when he takes a place', () => {
    const c = teachMate(base(), 'flat', squadOf(base())[4].id);
    expect(c.crew.mates).toHaveLength(1);
    const made = pickProtege(makeRoomForYoung(c), TALENTS[0].id);
    expect(made.crew.mates).toHaveLength(0);
    expect(made.skillPoints).toBe(2000);
    expect(teachMate(made, 'flat', TALENTS[0].id).crew.mates[0].paid).toBe(MATE_STEPS[0].points / 2);
  });
});

describe('a new team', () => {
  it('takes one helper of the player’s choice along, and pays back exactly what the offer said', () => {
    const c = teachAll(base(), 1);
    expect(crewMove(c, 'cofidis')).toBeNull();
    const pick = c.crew.mates[2];
    const chosen = chooseFollower(c, pick.riderId);
    const move = crewMove(chosen, 'q365')!;
    expect(move.comes.map((m) => m.riderId)).toEqual([pick.riderId]);
    expect(move.points).toBe(Math.ceil((paid(c) - pick.paid) / 2));
    const offer = { ...generateContractOffers(chosen)[0], teamId: 'q365' };
    const signed = applyContract(chosen, offer);
    expect(signed.crew).toEqual({ mates: [pick], follower: pick.riderId, comesAlong: null });
    // Milestones may pay something of their own on the same day
    expect(signed.skillPoints).toBeGreaterThanOrEqual(chosen.skillPoints + move.points);
    applyTransfersOf(signed);
    expect(squadOf(signed).map((r) => r.id)).toContain(pick.riderId);
  });

  it('puts the follower on one team only, keeps the size of every team, and sends him home when he is left behind', () => {
    const before = ['cofidis', 'q365', 'lidl-trek'].map((t) => getRidersByTeam(t).length);
    const stage = buildStageFromCalendarEvent(getSeasonCalendar('proteam')[0]);
    for (const teamId of ['q365', 'lidl-trek']) {
      const man = candidatesFor(base(), 'flat')[0];
      applyTransfersOf({ rival: null, teamId, crew: { follower: man.id } });
      expect(['cofidis', 'q365', 'lidl-trek'].map((t) => getRidersByTeam(t).length)).toEqual(before);
      const ids = selectStartListEntries({ ...stage, tier: teamId === 'q365' ? 'proteam' : 'worldtour' }, teamId, null).map((e) => e.rider.id);
      expect(new Set(ids).size).toBe(ids.length);
      expect(ids).toContain(man.id);
      expect(getRidersByTeam(teamId).filter((r) => r.isStar).length).toBeGreaterThan(0);
      applyTransfersOf({ rival: null, teamId: 'cofidis', crew: { follower: null } });
      expect(getRidersByTeam('cofidis').map((r) => r.id)).toContain(man.id);
    }
  });

  it('keeps the helpers and the points of someone who stays', () => {
    const c = teachAll(base());
    const signed = applyContract(c, { ...generateContractOffers(c)[0], teamId: 'cofidis' });
    expect(signed.crew).toEqual(c.crew);
  });
});

describe('saves', () => {
  it('reads one from before there were helpers, and drops what makes no sense', () => {
    const old = JSON.parse(careerStorage.exportJson(base())) as Record<string, unknown>;
    const inner = (old.career ?? old) as Record<string, unknown>;
    delete inner.crew;
    expect(careerStorage.importJson(JSON.stringify(old)).crew).toEqual(NO_CREW);
    const m = { riderId: 'a', name: 'A', job: 'flat', level: 9, paid: 60, races: 1, wins: 0 };
    expect(readCrew({ mates: [m, m, { ...m, riderId: 'b' }, { ...m, riderId: 'c', job: 'cook' }, null] }).mates).toEqual([{ ...m, level: MAX_MATE_LEVEL }]);
    // One who had learned all there was to learn keeps it, and can now go a step further
    expect(readCrew({ mates: [{ ...m, level: 3, paid: 340 }] }).mates[0]).toMatchObject({ level: 3, paid: 340 });
  });
});

/** One flat race with a chase from the first minute on. */
function chaseRace(level: number) {
  const c = base();
  const [man] = candidatesFor(c, 'flat');
  if (level > 0) c.crew = { ...NO_CREW, mates: [{ riderId: man.id, name: man.name, job: 'flat', level, paid: 0, races: 0, wins: 0 }] };
  const stage = buildStageFromCalendarEvent(getSeasonCalendar('proteam')[3]);
  const spline = new CourseSpline(stage, 0.3);
  const riders = buildStartList({ stage, career: c, spline, seed: 11 });
  const player = riders.find((r) => r.isPlayer)!;
  const helper = riders.find((r) => r.id === man.id)!;
  let spent = 0;
  let pulledSec = 0;
  for (let t = 0.05; t < 240; t += 0.05) {
    const before = helper.staminaPct;
    stepPelotonSimulation({
      riders, spline, stage, calibration: c.calibration, dtSec: 0.05, elapsedSec: t, teamOrder: t > 30 ? 'chase' : 'sit_in', playerRole: 'leader',
      abilitiesMult: computeAbilityMultipliers(c.abilities), equipmentStats: computeEquipmentStats(c.equipped),
      playerCadenceRpm: 90, playerHrBpm: 140, playerLateralSteer: 0, playerRawWatts: c.calibration.ftp * 0.7, linesCrossed: new Set(), lineCrossCounts: {},
    });
    if (helper.isChasePulling) {
      pulledSec += 0.05;
      spent += Math.max(0, before - helper.staminaPct);
    }
  }
  return { riders, player, helper, perMin: (spent / Math.max(1, pulledSec)) * 60, pulledSec };
}

describe('in the race', () => {
  it('spares a helper only at his own job', () => {
    const r = { mate: newMate('climbs', 3), gradePct: 6, isHelpingPlayer: true } as LiveRiderSimState;
    expect(savesNow(r, 'sit_in', false)).toBeGreaterThan(0.3);
    expect(savesNow({ ...r, gradePct: 0 }, 'sit_in', false)).toBe(0);
    expect(savesNow({ ...r, isHelpingPlayer: false }, 'leadout', false)).toBe(0);
    expect(savesNow({ gradePct: 6, isHelpingPlayer: true } as LiveRiderSimState, 'sit_in', false)).toBe(0);
    for (const job of JOB_IDS) for (let l = 1; l <= MAX_MATE_LEVEL; l++) expect(MATE_SAVES[job][l]).toBeGreaterThan(MATE_SAVES[job][l - 1]);
    // The best road captain is no quicker than the one before him, so the player can still hold his wheel
    expect(captainExtraGainMs({ mate: newMate('captain', 4) })).toBe(captainExtraGainMs({ mate: newMate('captain', 3) }));
    expect(chaseChoice({ mate: newMate('flat', 1) })).toBeGreaterThan(0);
    expect(chaseChoice({ mate: newMate('leadout', 1) })).toBeLessThan(0);
  });

  it('lets a taught engine pull for more of the chase, at a lower price a minute', () => {
    const plain = chaseRace(0);
    const taught = chaseRace(3);
    const best = chaseRace(4);
    expect(best.perMin).toBeLessThan(taught.perMin);
    expect(riderEnergyPct(best.helper)).toBeLessThan(100);
    expect(plain.pulledSec).toBeGreaterThan(20);
    expect(taught.pulledSec).toBeGreaterThan(plain.pulledSec);
    expect(taught.perMin).toBeLessThan(plain.perMin * 0.8);
    expect(riderEnergyPct(taught.helper)).toBeGreaterThan(0);
    const [report] = mateReports(taught.riders);
    expect(report.hasWorked).toBe(true);
    expect(report.text).toMatch(/Pulled for .* in your chase\./);
    expect(mateReports(plain.riders)).toEqual([]);
  }, 60_000);

  it('tells only what happened', () => {
    const r = { id: 'x', name: 'X', mate: newMate('captain', 1) } as LiveRiderSimState;
    expect(mateReports([r])[0]).toMatchObject({ hasWorked: false, text: 'Had no work to do for you today.' });
    noteMovedUp(r, 20, 6);
    noteMovedUp(r, 9, 7);
    expect(mateReports([r])[0].text).toBe('Took you from 20th to 6th place in the bunch.');
    r.mate = { ...newMate('climbs', 2), paceSec: 42 };
    expect(mateReports([r])[0].text).toBe('Paced you for 42 seconds, but not all the way back to the bunch.');
  });
});

describe('the people', () => {
  it('counts races and wins together, and thanks a helper only when he worked for the win', () => {
    const c = teachMate(base({ news: [] }), 'flat', candidatesFor(base(), 'flat')[0].id);
    const [m] = c.crew.mates;
    const results = [{ riderId: m.riderId, isTeammate: true }] as RaceResultEntry[];
    const report = { riderId: m.riderId, name: m.name, job: m.job, hasWorked: true, text: 'Pulled.' };
    const won = afterRace(c, results, { position: 1, crew: [report] });
    expect(won.crew.mates[0]).toMatchObject({ races: 1, wins: 1 });
    expect(won.news[0].headline).toContain(m.name);
    expect(afterRace(c, results, { position: 1, crew: [{ ...report, hasWorked: false }] }).news).toHaveLength(0);
    expect(afterRace(c, results, { position: 2, crew: [report] }).news).toHaveLength(0);
  });

  it('plans only for those at the start', () => {
    const c = teachAll(base());
    expect(racePlanFor(c, { hasClimbs: true, isUphillFinish: false })).toHaveLength(4);
    expect(racePlanFor({ ...c, teamId: 'q365' }, { hasClimbs: true, isUphillFinish: false })).toHaveLength(0);
  });
});
