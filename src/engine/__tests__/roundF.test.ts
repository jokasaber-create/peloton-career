import { describe, expect, it } from 'vitest';
import { CareerState, CoachObjective, LiveRiderSimState, RaceResultEntry, RiderRole, TeamTier } from '../../types/game';
import { applyRaceCompletion, createInitialCareer } from '../career';
import { isBunchNews, spokenDistance, spokenRadio, spokenReminder } from '../coachVoice';
import { CourseSpline } from '../CourseSpline';
import { evaluateObjectives, planStageObjectives } from '../objectives';
import { createSignature } from '../signature';
import { BIG_FIVE, trophyShelf } from '../trophies';
import { buildStageFromCalendarEvent, getSeasonCalendar } from '../../data/seasonCalendar';
import { getStageHazards } from '../../data/stages';

const objective = (o: Partial<CoachObjective>) => ({ id: 'x', kind: 'primary', title: '', description: '', progress: 0, completed: false, ...o }) as CoachObjective;
const me = { id: 'me', isPlayer: true, position: 5, distanceM: 3000, gapToLeaderSec: 0 } as LiveRiderSimState;

describe('jobs that can be done', () => {
  it('counts the chase of a rider who was in the break for a moment before it was caught', () => {
    const chase = objective({ type: 'chase_breakaway', targetValue: 10, workSec: 20 });
    const ctx = { formed: true, currentGapSec: 0, minGapAfterFormedSec: 0, playerInBreakSec: 12, isCaught: true, chaseWorkSec: 25 };
    expect(evaluateObjectives([chase], me, [me], false, null, null, ctx, 60)[0].completed).toBe(true);
    const open = evaluateObjectives([chase], me, [me], false, null, null, { ...ctx, chaseWorkSec: 5 }, 60)[0];
    expect(open.completed).toBe(false);
    expect(open.currentDisplay).toContain('you pulled 5/20 s');
  });

  it('never asks for an easy start on a summit finish, over early climbs or in side wind', () => {
    for (const tier of ['continental', 'proteam', 'worldtour'] as TeamTier[])
      for (const calendarVariant of [0, 1, 2, 3])
        for (const ev of getSeasonCalendar(tier, calendarVariant)) {
          const stage = buildStageFromCalendarEvent(ev);
          if (stage.biome !== 'alpine' && !['ardennes-vejle-hills', 'high-fens', 'green-walls'].includes(ev.baseStageId) && !getStageHazards(stage).hasCrosswind) continue;
          for (const role of ['domestique', 'sprinter', 'climber', 'breakaway', 'free_role', 'leader'] as RiderRole[])
            for (let seasonNumber = 1; seasonNumber <= 12; seasonNumber++) {
              const career = { ...createInitialCareer(), role, seasonNumber, calendarVariant } as CareerState;
              expect(planStageObjectives(stage, career).map((o) => o.type)).not.toContain('save_legs');
            }
        }
  });
});

describe('the coach in the ear', () => {
  it('never reads a team code out loud', () => {
    for (const text of ['Wæhre (TCR) attacks from behind you!', 'Hansen (BPC) attacks, 120 m up the road!', 'Hansen (BPC) attacks!'])
      expect(spokenRadio(text, () => undefined, 0)).not.toMatch(/\(|BPC|TCR/);
  });

  it('names the team that lines up its train', () => {
    expect(spokenRadio('APT lines up its train on the left', () => 'Alpecin-PT')).toBe('Alpecin-PT line up their train on the left.');
  });

  it('does not talk to a dropped rider as if he were in the bunch', () => {
    expect(isBunchNews('The break is caught with 1.5 km to go')).toBe(true);
    expect(isBunchNews('LTK closes it down for Milan')).toBe(true);
    expect(isBunchNews('BREAK ESTABLISHED: 4 riders, 4 teams. You are in it')).toBe(false);
    expect(isBunchNews('Wellens drops back for you. Take the wheel!')).toBe(false);
    expect(spokenDistance(3, true, 'dropped')).not.toMatch(/sprint/);
  });

  it('does not send a rider forward who is there already, and lets a bridge be a bridge', () => {
    expect(spokenReminder(objective({ type: 'place_at', targetValue: 12, progress: 1 }))).toBeNull();
    expect(spokenReminder(objective({ type: 'place_at', targetValue: 12, progress: 0.4 }))).toContain('moving up');
    const text = 'BREAK ESTABLISHED: 4 riders, 4 teams. We have a man in front';
    expect(spokenRadio(text, () => undefined)).toContain('sit back');
    expect(spokenRadio(text, () => undefined, 0, true)).toContain('Get across');
    // The coach who asked for an attack does not tell the rider to sit back
    expect(spokenRadio(text, () => undefined, 0, false, true)).toContain('next move');
  });
});

describe('signature and trophies', () => {
  it('gives the Puncheur the same hills on every race length', () => {
    const ev = getSeasonCalendar('continental', 1).find((e) => e.baseStageId === 'vineyard-rolling')!;
    const stage = buildStageFromCalendarEvent(ev);
    const zones = [0.25, 1, 1.32].map((f) => createSignature({ specialty: { type: 'puncheur', signature: 1, changedFor: null } }, stage, new CourseSpline(stage, f))!.zones);
    expect(zones.map((z) => z.length)).toEqual([5, 5, 5]);
    expect(zones[0][0].fromM).toBeCloseTo(zones[1][0].fromM / 4, 3);
  });

  it('tells about the paint in the race that completes the shelf, and only there', () => {
    const last = BIG_FIVE[0];
    const base = createInitialCareer();
    const raceRecords = Object.fromEntries(BIG_FIVE.slice(1, 4).map((t) => [t.name, { starts: 1, wins: 0, best: 8, bestYear: 2027, lastWinner: null, lastYear: 2027 }]));
    const career = { ...base, seasonTier: 'worldtour', seasonNumber: 3, raceRecords, tourRecord: { starts: 1, best: 9, bestYear: 2027 } } as CareerState;
    const stage = buildStageFromCalendarEvent(getSeasonCalendar('worldtour', 0)[0]);
    expect(stage.name).toBe(last.name);
    const result = { riderId: 'player', name: 'Me', teamId: 'uae', teamCode: 'UAD', nationality: 'DEN', position: 5, timeSec: 900, gapSec: 3, avgWatts: 250, sprintPoints: 0, komPoints: 0, isPlayer: true, isTeammate: false } as RaceResultEntry;
    const first = applyRaceCompletion(career, stage, [result], [], 800);
    expect(first.record.newPaints).toEqual(['big-five']);
    expect(first.career.history[0].newPaints).toEqual(['big-five']);
    expect(applyRaceCompletion(first.career, stage, [result], [], 800).record.newPaints).toBeUndefined();
  });

  it('keeps the Tour open until its last stage', () => {
    const at = (calendarIndex: number) =>
      trophyShelf({ ...createInitialCareer(), seasonTier: 'worldtour', seasonNumber: 3, calendarIndex }).find((t) => t.def.id === 'tour')!.nextYear;
    expect([at(2), at(4), at(5)]).toEqual([2028, 2028, 2029]);
  });
});
