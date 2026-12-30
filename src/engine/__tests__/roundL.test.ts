import { describe, expect, it } from 'vitest';
import { buildStageFromCalendarEvent, getSeasonCalendar } from '../../data/seasonCalendar';
import { LiveRiderSimState, TeamOrder } from '../../types/game';
import { createInitialCareer } from '../career';
import { coachRead, crackLine, spokenRadio } from '../coachVoice';
import { CourseSpline } from '../CourseSpline';
import { CrackWatch } from '../crackWatch';
import { ESCORT_PLACE, escortUntilM, PelotonStepMetrics, stepPelotonSimulation } from '../pelotonAI';
import { buildStartList } from '../startList';
import { computeAbilityMultipliers, computeEquipmentStats } from '../physiology';
import { getRaceDirector, RaceDirector } from '../raceDirector';
import { createNextActionInput, pickNextAction } from '../raceHud';
import { createReaderInput, RaceReader } from '../raceReader';
import { buildRideReport } from '../raceStory';
import { RaceStoryRecorder } from '../raceTracker';
import { teammateJob } from '../teamEnergy';

const DT = 1 / 20;

function race(event = 0, seed = 3, scale = 0.5) {
  const career = { ...createInitialCareer(), teamId: 'coloquick' };
  const stage = buildStageFromCalendarEvent(getSeasonCalendar('continental')[event]);
  const spline = new CourseSpline(stage, scale);
  const riders = buildStartList({ stage, career, spline, seed });
  const metrics = { breakawayCount: 0, breakawayGapSec: 0, pelotonDist: 0, pelotonSpeedMs: 10, maxBreakDist: 0 } as PelotonStepMetrics;
  const player = riders.find((r) => r.isPlayer)!;
  const director = getRaceDirector(riders)!;
  let t = 0;
  const step = (watts: number, teamOrder: TeamOrder = 'sit_in') => {
    t += DT;
    stepPelotonSimulation({
      riders, spline, stage, calibration: career.calibration, dtSec: DT, elapsedSec: t, teamOrder,
      abilitiesMult: computeAbilityMultipliers(career.abilities), equipmentStats: computeEquipmentStats(career.equipped),
      playerCadenceRpm: 90, playerHrBpm: 140, playerLateralSteer: 0, playerRawWatts: watts, linesCrossed: new Set(), lineCrossCounts: {}, outMetrics: metrics,
    });
  };
  const ftp = career.calibration.ftp;
  /** Rides at the back of the bunch to this far into the race. */
  const sitAtBack = (toM: number) => {
    while (player.distanceM < toM) step(ftp * Math.max(0.35, Math.min(1.1, 0.66 - (player.distanceM - metrics.pelotonDist + 13) * 0.03)));
  };
  const escort = () => (director.escort >= 0 ? riders[director.escort] : null);
  const followEscort = () => {
    const m = escort();
    if (!m) return ftp * 0.75;
    const gapM = m.distanceM - player.distanceM - 2.6;
    return gapM < -3 ? ftp * 0.6 : ftp * Math.max(0.35, Math.min(1.25, 0.75 + gapM * 0.08 + (m.speedMs - player.speedMs) * 0.4));
  };
  return { riders, player, metrics, step, spline, director, ftp, sitAtBack, escort, followEscort, now: () => t };
}

/** Shelter of the player in place `linePlace`, with the line stretched or not. Nobody moves but by one tick. */
function shelterAt(o: { back: boolean; elastic: number; atM?: number; passMs?: number }) {
  const r = race();
  r.sitAtBack(900);
  const atM = o.atM ?? r.player.distanceM;
  // One long line, two abreast, with the player near one of its ends
  const line = r.riders.filter((x) => !x.isPlayer);
  r.riders.forEach((x) => { x.isBreakawayRider = false; });
  line.splice(o.back ? 34 : 6, 0, r.player);
  line.forEach((x, k) => {
    x.distanceM = atM - k * 1.4;
    x.lateralOffsetM = x.targetLateralM = k % 2 ? 0.5 : -0.5;
    x.speedMs = 11;
  });
  if (o.passMs) r.player.speedMs = 11 + o.passMs;
  r.director.bunchNowMs = r.director.bunchSlowMs = 11;
  r.director.elastic = o.elastic;
  r.step(r.ftp * 0.66);
  return { draft: r.player.draftFactor, stretch: r.metrics.playerStretch ?? 0 };
}

describe('a place in the bunch', () => {
  it('costs shelter at the back while the pace goes up, and nothing near the front', () => {
    const calm = shelterAt({ back: true, elastic: 0 });
    const fast = shelterAt({ back: true, elastic: 1 });
    expect(fast.draft).toBeLessThan(calm.draft * 0.85);
    expect(fast.draft).toBeGreaterThan(calm.draft * 0.7);
    expect(fast.stretch).toBeGreaterThan(0.8);
    expect(shelterAt({ back: false, elastic: 1 }).draft).toBeCloseTo(shelterAt({ back: false, elastic: 0 }).draft, 5);
  }, 60_000);

  it('puts whoever rides past the others in the wind', () => {
    expect(shelterAt({ back: true, elastic: 0, passMs: 1.6 }).draft).toBeLessThan(shelterAt({ back: true, elastic: 0 }).draft * 0.65);
  }, 60_000);

  it('is all over in the last two kilometres', () => {
    const total = race().spline.totalLengthM;
    expect(shelterAt({ back: true, elastic: 1, atM: total - 1500 }).draft).toBeCloseTo(shelterAt({ back: true, elastic: 0, atM: total - 1500 }).draft, 5);
    expect(shelterAt({ back: true, elastic: 1, atM: total - 1500 }).stretch).toBe(0);
  }, 60_000);

  it('is not lost by a rider who holds a steady 66% of FTP on the flat, uneven legs and slow trainer included', () => {
    // One race says little: now and then an attack goes just as the bunch comes back together, and it takes a while to close up
    const furthest = [1, 2, 3, 4, 5, 6].map((seed) => {
      const r = race(0, seed, 0.4);
      let lag = r.ftp * 0.66;
      let furthestM = 0;
      while (r.spline.totalLengthM - r.player.distanceM > 2100) {
        lag += (r.ftp * 0.66 * (1 + 0.08 * Math.sin(r.now() * 1.3)) - lag) * DT * 2;
        r.step(lag);
        furthestM = Math.max(furthestM, r.metrics.pelotonDist - r.player.distanceM);
      }
      return furthestM;
    });
    expect(furthest.filter((m) => m >= 30).length).toBeLessThanOrEqual(1);
    expect(Math.max(...furthest)).toBeLessThan(45);
  }, 90_000);

  it('is told twice at most, far enough from the finish, and shows in the report', () => {
    const reader = new RaceReader([]);
    const said: string[] = [];
    for (let t = 0; t < 900; t += 0.5) {
      const line = reader.read({ ...createReaderInput(), nowSec: t, leftM: 6000, isQuiet: true, place: 28, stretch: t % 20 < 4 ? 0.8 : 0 });
      if (line) said.push(coachRead(line).spoken);
    }
    expect(said).toEqual(['You pay for every change of pace back here. Move up when it calms down.', 'The line stretches at the back. Ten places further up is easier.']);
    const late = new RaceReader([]);
    for (let t = 0; t < 300; t += 0.5) expect(late.read({ ...createReaderInput(), nowSec: t, leftM: 2500, isQuiet: true, place: 28, stretch: 1 })).toBeNull();

    const rows = (place: number) => {
      const story = new RaceStoryRecorder(300, 10000);
      for (let i = 0; i < 40; i++) story.tick(200, i, place, false, 1);
      for (let i = 0; i < 200; i++) story.shelter(0.4, 1, place);
      return buildRideReport({ format: 'road', tier: 'continental' }, place, 900, story.finish(place, { followed: 0, launched: 0, turns: 0 }))!.rows.map((x) => `${x.title} ${x.mark}`);
    };
    expect(rows(30)).toContain('Place in the bunch Costly');
    expect(rows(8)).not.toContain('Place in the bunch Costly');
  });
});

describe('3 early in the race', () => {
  it('sends one mate who takes the player to the first places, and leaves the others alone', () => {
    const r = race();
    r.sitAtBack(1500);
    expect(r.player.linePlace).toBeGreaterThan(ESCORT_PLACE + 5);
    const before = r.riders.map((x) => x.wPrimeJ / x.wPrimeMaxJ);
    let helper: LiveRiderSimState | null = null;
    const from = r.now();
    while (r.director.escortsDone === 0 && r.now() < from + 70) {
      r.step(r.followEscort(), 'leadout');
      helper ??= r.escort();
      const mates = r.riders.filter((x) => x.isTeammate && x !== helper);
      expect(mates.every((x) => x.aiIntent !== 'leadout')).toBe(true);
    }
    expect(helper!.isTeammate && !helper!.isStar).toBe(true);
    expect(r.player.linePlace).toBeLessThanOrEqual(ESCORT_PLACE);
    expect(r.now() - from).toBeLessThan(60);
    expect(r.director.radio).toMatch(/^You are up there\. Good work by /);
    r.riders.forEach((x, i) => {
      if (x.isTeammate && x !== helper && !x.isStar) expect(x.wPrimeJ / x.wPrimeMaxJ).toBeGreaterThan(before[i] - 0.25);
    });
    // One call is one job
    r.step(r.ftp * 0.7, 'leadout');
    expect(r.director.escort).toBe(-1);
  }, 60_000);

  it('ends after a minute, and when the mate is empty', () => {
    const r = race();
    r.sitAtBack(1200);
    r.step(r.ftp * 0.5, 'leadout');
    expect(r.director.escort).toBeGreaterThanOrEqual(0);
    r.director.escortUntilSec = r.now();
    r.step(r.ftp * 0.5, 'leadout');
    expect(r.director.escort).toBe(-1);
    expect(r.director.radio).toMatch(/cannot do more for you$/);
    r.step(r.ftp * 0.5);
    r.step(r.ftp * 0.5, 'leadout');
    r.escort()!.wPrimeJ = 0;
    r.step(r.ftp * 0.5, 'leadout');
    expect(r.director.escortsDone).toBe(2);
  }, 60_000);

  it('answers when he is well placed already, or when nobody can come', () => {
    const r = race();
    r.sitAtBack(800);
    r.riders.forEach((x) => { if (x.isTeammate) x.isSpent = true; });
    r.step(r.ftp * 0.6, 'leadout');
    expect([r.director.escort, r.director.escortsDone, r.director.radio]).toEqual([-1, 1, 'Nobody is near enough to bring you up']);
    r.step(r.ftp * 0.6);
    r.player.distanceM = r.director.bunchFrontM + 1;
    r.step(r.ftp * 0.6);
    r.step(r.ftp * 0.6, 'leadout');
    expect(r.director.radio).toBe('You are well placed already');
  }, 60_000);

  it('is the lead-out train in the finale, also when a mate was still bringing him up', () => {
    const r = race();
    r.sitAtBack(1200);
    r.step(r.ftp * 0.5, 'leadout');
    expect(r.escort()).not.toBeNull();
    const shiftM = r.spline.totalLengthM - escortUntilM(r.spline.totalLengthM) + 60 - r.player.distanceM;
    r.riders.forEach((x) => { x.distanceM += shiftM; });
    r.step(r.ftp * 0.7, 'leadout');
    expect(r.director.escort).toBe(-1);
    expect(r.director.escortsDone).toBe(1);
    expect(r.director.radio).toMatch(/From here 3 is the lead-out$/);
    r.step(r.ftp * 0.7);
    for (let i = 0; i < 5; i++) r.step(r.ftp * 0.7, 'leadout');
    expect(r.director.escort).toBe(-1);
    expect(r.riders.some((x) => x.isTeammate && x.aiIntent === 'leadout')).toBe(true);
  }, 60_000);

  it('never comes in the last 3.5 km, and on a short race not in the last third', () => {
    expect(escortUntilM(40000)).toBe(3500);
    expect(escortUntilM(5300)).toBeCloseTo(1855);
  });

  it('says what to do on screen and in the ear', () => {
    const at = (aheadM: number, sideM = 0) => pickNextAction({ ...createNextActionInput(), escort: { name: 'Rex', aheadM, sideM } })!;
    expect([at(3, 2).text, at(3, 2).detail]).toEqual(["TAKE REX'S WHEEL", '3 m ahead']);
    expect(at(-6).detail).toBe('he is coming past you');
    expect(at(2.6).text).toBe("ON REX'S WHEEL");
    const wind = (canBringUp: boolean) => pickNextAction({ ...createNextActionInput(), crosswindInM: 300, linePlace: 25, canBringUp })!.detail;
    expect([wind(true), wind(false)]).toEqual(['move up now · E for help', 'move up now']);
    expect(spokenRadio('Rex brings you up. Take his wheel', () => undefined)).toBe('Rex is coming past you. Get on his wheel.');
    expect(teammateJob({ staminaPct: 90, wPrimeJ: 1, wPrimeMaxJ: 1 } as LiveRiderSimState, 'leadout', true)).toBe('BRINGS YOU UP');
  });
});

describe('who is cracking', () => {
  const names = ['Player Me', 'A One', 'B Two', 'C Three', 'D Four', 'Jonathan Milan', 'Jasper Philipsen', 'Own Mate', 'E Five'];
  function climb(o: { climbs?: number } = {}) {
    const riders = names.map((name, i) => ({
      name, isPlayer: i === 0, isTeammate: name === 'Own Mate', isStar: i >= 5 && i <= 7, distanceM: 1000, gradePct: 6, finished: false, isBreakawayRider: false,
    })) as LiveRiderSimState[];
    const climbs = Array.from({ length: o.climbs ?? 1 }, (_, k) => ({ startM: 900 + k * 3000, endM: 2500 + k * 3000, effort: 1, isToFinish: false }));
    const d = { climbs, playerIdx: 0, playerInBreak: false, rivalIdx: -1, tour: null, frontCount: 0, plans: [{ wish: 'finish', captain: 5 }] } as unknown as RaceDirector;
    const watch = new CrackWatch(d, riders, 12000);
    let t = 0;
    /** Rides on for some seconds and collects what is said. */
    const ride = (sec: number, back: Record<string, number> = {}, headMs = 5) => {
      const said: string[] = [];
      for (let s = 0; s < sec; s++) {
        t++;
        riders.forEach((r) => { r.distanceM += headMs - (back[r.name] ?? 0); });
        const n = watch.update(t);
        if (n) said.push(crackLine(n, false).screen);
      }
      return said;
    };
    return { d, riders, ride };
  }

  it('names the big ones who lose the front, once each, two in one line', () => {
    const c = climb();
    expect(c.ride(5)).toEqual([]);
    expect(c.ride(30, { 'Jonathan Milan': 2, 'Jasper Philipsen': 2, 'Own Mate': 2, 'E Five': 2 })).toEqual(['Milan and Philipsen are dropped!']);
    expect(c.ride(40, { 'Jonathan Milan': 2 })).toEqual([]);
  });

  it('says nothing to a player who is dropped himself, or about a man of the break who is passed', () => {
    const c = climb();
    c.ride(3);
    expect(c.ride(30, { 'Player Me': 2, 'Jonathan Milan': 2 })).toEqual([]);
    const b = climb();
    b.riders[5].isBreakawayRider = true;
    b.riders[5].distanceM += 200;
    b.ride(3);
    b.riders[5].isBreakawayRider = false;
    b.riders[5].distanceM = b.riders[1].distanceM;
    expect(b.ride(30, { 'Jonathan Milan': 2 })).toEqual([]);
  });

  it('names the rival and the leader of the race for what they are', () => {
    const c = climb();
    c.d.rivalIdx = 5;
    c.ride(3);
    expect(c.ride(30, { 'Jonathan Milan': 2 })).toEqual(['Your rival Milan is dropped!']);
    expect(crackLine({ kind: 'dropped', names: ['Evenepoel'], isRival: false, isLeader: true }, false).screen).toBe('Evenepoel is dropped! He leads the race overall');
  });

  it('tells over the top who is missing, once', () => {
    const c = climb();
    c.ride(3);
    const said = [...c.ride(60, { 'Jonathan Milan': 2 }), ...c.ride(280)];
    expect(said).toEqual(['Milan is dropped!', '8 riders left in front, and Milan is not here. Keep the pace up']);
    expect(crackLine({ kind: 'over', names: ['Milan'], groupSize: 14, isBreakAhead: false }, true).screen).toBe('14 riders left in front, and Milan is not here. Good for your sprint');
  });
});
