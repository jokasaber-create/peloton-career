import { describe, expect, it } from 'vitest';
import { buildStageFromCalendarEvent, getEventHazards, getSeasonCalendar } from '../../data/seasonCalendar';
import { getStageById, getStageHazards } from '../../data/stages';
import { LiveRiderSimState } from '../../types/game';
import { createInitialCareer } from '../career';
import { CourseSpline } from '../CourseSpline';
import { createPlayerGroups, readGroups } from '../groups';
import { planCoursePacing, planStagePacing } from '../pacing';
import { paveRaceSectors, PelotonStepMetrics, stepPelotonSimulation } from '../pelotonAI';
import { buildStartList } from '../startList';
import { computeAbilityMultipliers, computeEquipmentStats } from '../physiology';
import { attackText, getRaceDirector } from '../raceDirector';
import {
  createNextActionInput,
  describeClimb,
  describeDropped,
  describeFinale,
  findOpenMove,
  locateRider,
  NextActionInput,
  pickNextAction,
} from '../raceHud';
import { RaceStoryRecorder } from '../raceTracker';
import { teammateJob } from '../teamEnergy';
import { createStaggeredField, staggerOffsetM, updateStaggeredField } from '../ttStart';

const road = (playerM: number, others: number[], finished = 0) =>
  [playerM, ...others, ...Array<number>(finished).fill(5000)].map((distanceM, i) => ({
    distanceM, speedMs: 10, finished: i > others.length, isPlayer: i === 0,
  })) as LiveRiderSimState[];

const act = (input: Partial<NextActionInput>) => pickNextAction({ ...createNextActionInput(), ...input });

describe('groups once riders are home', () => {
  it('never puts the player in front when someone has finished', () => {
    const inGroup = readGroups(road(4500, [4495, 4300], 31), createPlayerGroups());
    expect(inGroup).toMatchObject({ groupNumber: 1, finishedCount: 31, place: 32 });
    expect(describeFinale(inGroup)).toMatchObject({ lead: 'RIDING FOR P32', detail: 'group of 2 · next 20s back' });
    expect(describeClimb(inGroup)?.detail).not.toContain('front group');
    const alone = readGroups(road(4500, [4300], 19), createPlayerGroups());
    expect(describeFinale(alone)).toMatchObject({ lead: 'RIDING FOR P20', detail: 'on your own · next 20s back', tone: 'neutral' });
  });

  it('names the next group for a dropped rider', () => {
    const g = readGroups(road(1000, [1150, 1152, 1154]), createPlayerGroups());
    expect(describeDropped(g)).toMatchObject({ lead: 'DROPPED · ON YOUR OWN', detail: 'next: 3 riders 15s ahead' });
  });
});

describe('what to do next', () => {
  it('gives watts for the wheels and for the way off the front', () => {
    expect(act({ breakCue: 'sit_on', breakTurnSec: 20, sitLowW: 150, sitHighW: 170 })).toMatchObject({
      text: 'SIT ON', detail: '150–170 W · your turn in 20s',
    });
    expect(act({ breakCue: 'swing_off', easeW: 140 })).toMatchObject({ text: 'SWING OFF', detail: 'ease to 140 W' });
    expect(act({ breakCue: 'close', toWheelM: 28.4 })).toMatchObject({ text: 'CLOSE THE GAP', detail: '28 m' });
    expect(act({ breakCue: 'solo', soloW: { lowW: 250, highW: 270 } })).toMatchObject({ text: 'RIDE YOUR PACE', detail: '250–270 W' });
  });

  it('only offers rival attacks between 6 and 70 m', () => {
    const field = (ahead: number, isTeammate: boolean) => [{ distanceM: 100, isTeammate: false }, { distanceM: 100 + ahead, isTeammate }];
    const find = (ahead: number, mate = false) => findOpenMove(field(ahead, mate), 100, (i) => i === 1);
    expect(find(2)).toBeNull();
    expect(find(90)).toBeNull();
    expect(act({ openMove: find(20) })?.text).toBe('GO WITH IT?');
    expect(act({ openMove: find(20, true) })?.text).toBe('LET HIM GO · SIT ON');
  });

  it('decides between bridging and sitting up', () => {
    const at = (playerM: number, breakM: number | null, groupHeadM = playerM) =>
      locateRider({ playerM, speedMs: 10, bunchFrontM: 1000, bunchMiddleM: 980, groupHeadM, breakM });
    expect(act({ spot: at(1060, 1150) })).toMatchObject({ text: 'BRIDGE', detail: '90 m' });
    expect(act({ spot: at(1040, 1300) })).toMatchObject({ text: 'SIT UP', detail: 'bunch 4s back' });
    expect(at(1060, null)).toMatchObject({ kind: 'clear' });
    expect(at(990, 1300).kind).toBe('bunch');
    expect(at(920, null).kind).toBe('dropped');
    expect(at(920, null, 1000).kind).toBe('bunch'); // last wheel of a long line, but still on it
  });

  it('helps a dropped rider with the team, the next group or a pace', () => {
    const dropped = { spot: { kind: 'dropped' } as const, groupAheadSize: 8 };
    // A helper who is still behind has no wheel to give
    expect(act({ ...dropped, helperName: 'Storer', helperAheadM: 3 })?.text).toBe('TAKE THE WHEEL');
    expect(act({ ...dropped, helperName: 'Storer', helperAheadM: -40 })?.text).not.toBe('TAKE THE WHEEL');
    expect(act({ ...dropped, groupAheadSec: 9, canCallHelp: true })?.text).toBe('PRESS Q FOR HELP');
    expect(act({ ...dropped, groupAheadSec: 9 })).toMatchObject({ text: 'CATCH THE GROUP', detail: '8 riders 9s ahead' });
    expect(act({ ...dropped, groupAheadSec: 40, soloW: { lowW: 230, highW: 250 } })).toMatchObject({
      text: 'RIDE YOUR PACE', detail: '230–250 W',
    });
  });

  it('warns before a crosswind sector and sends the back forward', () => {
    expect(act({ crosswindInM: 304, linePlace: 25 })).toMatchObject({ text: 'CROSSWIND · 300 m', detail: 'move up now', tone: 'push' });
    expect(act({ crosswindInM: 304, linePlace: 6 })).toMatchObject({ detail: 'well placed', tone: 'calm' });
  });

  it('warns before the cobbles and asks for the wheel on them', () => {
    expect(act({ cobblesInM: 248, linePlace: 20 })).toMatchObject({ text: 'COBBLES · 250 m', detail: 'move up', tone: 'push' });
    expect(act({ cobblesInM: 248, linePlace: 5 })).toMatchObject({ detail: 'well placed', tone: 'calm' });
    expect(act({ isOnCobbles: true, gapAheadM: 6 })).toMatchObject({ text: 'HOLD THE WHEEL', detail: '6 m' });
    expect(act({ isOnCobbles: true, gapAheadM: 3 })).toBeNull();
    expect(act({ isOnCobbles: true })).toBeNull();
  });

  it('counts cobbled races by their sectors, without a paved finish straight', () => {
    const names = (['continental', 'proteam', 'worldtour'] as const).flatMap((t) =>
      getSeasonCalendar(t).map(buildStageFromCalendarEvent).filter((s) => paveRaceSectors(s) !== null).map((s) => s.name)
    );
    expect(names).toEqual(["GP de l'Escaut Continental", 'North Sea WorldTour Classic']);
  });

  it('tells attacks from where the player is', () => {
    expect(attackText('Kramer', 4)).toBe('Kramer attacks!');
    expect(attackText('Kramer', -30)).toBe('Kramer attacks from behind you!');
    expect(attackText('Kramer', 143)).toBe('Kramer attacks, 140 m up the road!');
  });

  it('does not call a fresh man dropped', () => {
    const mate = { groupLabel: 'Dropped', wPrimeJ: 100, wPrimeMaxJ: 100 } as LiveRiderSimState;
    expect(teammateJob({ ...mate, staminaPct: 98 }, 'sit_in')).toBe('BEHIND');
    expect(teammateJob({ ...mate, staminaPct: 10 }, 'sit_in')).toBe('DROPPED');
  });
});

/** A race with the opening break up the road and the player set down next to it. */
function besideBreak(offsetM: number, eventIdx = 0) {
  const career = createInitialCareer();
  const stage = { ...buildStageFromCalendarEvent(getSeasonCalendar('continental')[eventIdx]), preBreakaway: true };
  const spline = new CourseSpline(stage, 0.25);
  const riders = buildStartList({ stage, career, spline, seed: 3 });
  const player = riders.find((r) => r.isPlayer)!;
  const director = getRaceDirector(riders)!;
  const inBreak = riders.filter((r) => r.isBreakawayRider);
  const metrics: PelotonStepMetrics = { breakawayCount: 0, breakawayGapSec: 0, pelotonDist: 12, pelotonSpeedMs: 10, maxBreakDist: 0 };
  let t = 0;
  const step = (watts: number) => {
    t += 1 / 60;
    stepPelotonSimulation({
      riders, spline, stage, calibration: career.calibration, dtSec: 1 / 60, elapsedSec: t, playerRawWatts: watts,
      abilitiesMult: computeAbilityMultipliers(career.abilities), equipmentStats: computeEquipmentStats(career.equipped),
      playerCadenceRpm: 90, playerHrBpm: 140, playerLateralSteer: 0, linesCrossed: new Set(), lineCrossCounts: {}, outMetrics: metrics,
    });
  };
  const edge = () => (offsetM > 0 ? Math.max : Math.min)(...inBreak.map((r) => r.distanceM));
  player.distanceM = edge() - (offsetM > 0 ? 0 : 3);
  step(252);
  return { director, metrics, player, inBreak, step, place: () => (player.distanceM = edge() + offsetM) };
}

describe('cues inside the break follow the position on the road', () => {
  it.each([
    [30, 'solo'],
    [-28, 'close'],
  ] as const)('%i m off the break there are no turns', (offsetM, cue) => {
    const race = besideBreak(offsetM);
    expect(race.director.playerInBreak).toBe(true);
    for (let i = 0; i < 60 * 25; i++) {
      race.place();
      race.step(260);
      if (i > 5) expect(race.director.playerCue).toBe(cue);
    }
    expect(race.director).toMatchObject({ playerTurns: 0, playerSkips: 0 });
  });

  it('counts the player in the one number for the break', () => {
    const race = besideBreak(-3);
    race.step(252);
    expect(race.director.frontCount).toBe(race.inBreak.length + 1);
    expect(race.metrics.breakawayCount).toBe(race.director.frontCount);
  });

  it('stops talking about turns in the last kilometre', () => {
    const race = besideBreak(-3);
    const total = 5250;
    const shift = total - 700 - race.player.distanceM;
    for (const r of race.inBreak) r.distanceM += shift;
    race.player.distanceM += shift;
    const seq = race.director.radioSeq;
    for (let i = 0; i < 60 * 20; i++) {
      race.step(200);
      expect(['pull', 'next', 'swing_off', 'sit_on', 'finale']).not.toContain(race.director.playerCue);
    }
    expect(race.director.playerSkips).toBe(0);
    expect(race.director.radioSeq === seq || !race.director.radio.includes('turn')).toBe(true);
  });
});

describe('time trial start', () => {
  it('draws nobody within reach of the player and leaves the clock alone', () => {
    const career = createInitialCareer();
    const stage = buildStageFromCalendarEvent(getSeasonCalendar('continental')[2]);
    const spline = new CourseSpline(stage, 0.25);
    const riders = buildStartList({ stage, career, spline, seed: 3 });
    for (const r of riders) r.distanceM = r.prevDistanceM = 900;
    const drawn = createStaggeredField(riders);
    updateStaggeredField(riders, drawn, spline.totalLengthM);
    const spots = drawn.filter((r) => r.distanceM > 0).map((r) => r.distanceM).sort((a, b) => a - b);
    expect(spots.length).toBeGreaterThan(5);
    for (let i = 1; i < spots.length; i++) expect(spots[i] - spots[i - 1]).toBeGreaterThan(100);
    expect(drawn.find((r) => r.isPlayer)).toBe(riders.find((r) => r.isPlayer));
    expect(riders.every((r) => r.distanceM === 900)).toBe(true);
    expect(staggerOffsetM(1)).toBe(-staggerOffsetM(2));
  });
});

describe('plans shared with the briefing', () => {
  const cal = { ftp: 252, weightKg: 74 };

  it('gives the same targets before and during the race', () => {
    const stage = getStageById('ardennes-vejle-hills');
    const before = planStagePacing(stage, 'short', cal, 8.2);
    expect(before).toEqual(planCoursePacing(stage, new CourseSpline(stage, 0.28), cal, 8.2));
    expect(before.climbs.length).toBeGreaterThanOrEqual(3);
    expect(before.climbs.map((c) => c.target)).toContain(before.key);
    expect(before.bunch).toEqual({ lowW: 150, highW: 170 });
    // Twice the distance, so a lower share of FTP
    expect(planStagePacing(stage, 'long', cal, 8.2).key!.highW).toBeLessThanOrEqual(before.key!.highW);
    expect(planStagePacing(getStageById('coastal-chrono-tt'), 'short', cal)).toMatchObject({ climbs: [], bunch: null, key: { kind: 'tt' } });
    expect(planStagePacing(getStageById('polder-crosswind'), 'short', cal).key).toBeNull();
  });

  it('flags crosswind and pavé on stages and events', () => {
    expect(getStageHazards(getStageById('polder-crosswind'))).toMatchObject({ hasCrosswind: true, hasPave: false });
    expect(getStageHazards(getStageById('pave-classic')).pave).toHaveLength(5);
    expect(getEventHazards(getSeasonCalendar('proteam')[0]).crosswind).toHaveLength(3);
    expect(getEventHazards(getSeasonCalendar('continental')[4])).toMatchObject({ hasCrosswind: false, hasPave: false });
  });
});

describe('race story: company on the road', () => {
  it('remembers the last time contact was lost and where a solo win began', () => {
    const story = new RaceStoryRecorder(250, 5000);
    const moves = { followed: 0, launched: 0, turns: 0 };
    story.company(1000, true, null);
    story.company(1400, false, null); // came back
    story.company(2100, true, null);
    story.company(2600, true, null);
    expect(story.finish(30, moves)).toMatchObject({ contactLostAtM: 2100, soloFromM: null });
    story.company(3000, false, 25);
    story.company(3100, false, 4); // caught
    story.company(3600, false, 22);
    story.company(4000, false, 12);
    expect(story.finish(1, moves)).toMatchObject({ contactLostAtM: null, soloFromM: 3600 });
    expect(story.finish(2, moves).soloFromM).toBeNull();
  });
});
