import { describe, expect, it } from 'vitest';
import { buildStageFromCalendarEvent, getSeasonCalendar } from '../../data/seasonCalendar';
import { RiderRole } from '../../types/game';
import { createInitialCareer } from '../career';
import { raceRoll, spokenDistance, spokenBriefing, spokenClimb, spokenRadio, spokenReminder, spokenSprintCue } from '../coachVoice';
import { evaluateObjectives, planStageObjectives } from '../objectives';
import { pickVoice } from '../../renderer/CoachSpeaker';

const ROLES: RiderRole[] = ['domestique', 'free_role', 'breakaway', 'sprinter', 'climber', 'leader'];
const TIERS = [['continental', 'coloquick'], ['proteam', 'tudor'], ['worldtour', 'uae']] as const;
const plans = (tier: (typeof TIERS)[number][0], teamId: string, role: RiderRole, seasonNumber: number) =>
  getSeasonCalendar(tier).map((ev) => planStageObjectives(buildStageFromCalendarEvent(ev), { ...createInitialCareer(), role, teamId, seasonNumber }));

describe('the jobs a coach hands out', () => {
  it('change from race to race and from season to season', () => {
    for (const [tier, team] of TIERS) for (const role of ROLES) {
      const [a, b] = [1, 2].map((s) => plans(tier, team, role, s));
      const kinds = new Set([...a, ...b].flat().map((o) => o.type));
      expect(kinds.size).toBeGreaterThanOrEqual(6);
      expect(a.some((objs, i) => objs.map((o) => o.type).join() !== b[i].map((o) => o.type).join())).toBe(true);
      expect(plans(tier, team, role, 1)).toEqual(a); // the same on every screen
      for (const [main, extra] of [...a, ...b]) expect(main.type).not.toBe(extra.type);
    }
  });

  it('fit the role without repeating it all year', () => {
    const share = (role: RiderRole, types: string[]) => {
      const all = [1, 2, 3, 4, 5, 6].flatMap((s) => TIERS.flatMap(([t, team]) => plans(t, team, role, s))).map((o) => o[0]).filter((o) => !o.id.includes('tt') && !o.id.includes('chrono'));
      return all.filter((o) => types.includes(o.type)).length / all.length;
    };
    const speed = ['sprint_top', 'finish_top', 'place_at', 'finish_gap'];
    expect(share('sprinter', speed)).toBeGreaterThan(0.5);
    expect(share('sprinter', speed)).toBeLessThan(0.95);
    expect(share('breakaway', ['breakaway_time', 'join_attack'])).toBeGreaterThan(0.6);
    expect(share('domestique', ['pull_front', 'protect_captain', 'chase_breakaway', 'team_top'])).toBeGreaterThan(0.6);
  });

  it('are judged once where they have a moment, and stay judged', () => {
    const base = { ...planStageObjectives(buildStageFromCalendarEvent(getSeasonCalendar('continental')[0]), { role: 'leader', teamId: 'coloquick' })[0] };
    const me = (position: number) => ({ position, distanceM: 0, gapToLeaderSec: 4 }) as never;
    const place = { ...base, type: 'place_at' as const, targetValue: 12, atPct: 80 };
    let o = evaluateObjectives([place], me(20), [], false, null, null, undefined, 50);
    expect(o[0].isSettled).toBeFalsy();
    o = evaluateObjectives(o, me(20), [], false, null, null, undefined, 81);
    o = evaluateObjectives(o, me(2), [], true, null, null, undefined, 100);
    expect(o[0].completed).toBe(false);
    const ctx = { formed: false, currentGapSec: 0, minGapAfterFormedSec: 999, avgPowerPct: 70, behindBunchM: 4 };
    const save = { ...base, type: 'save_legs' as const, targetValue: 78, atPct: 40 };
    expect(evaluateObjectives([save], me(9), [], false, null, null, ctx, 41)[0].completed).toBe(true);
    expect(evaluateObjectives([save], me(9), [], false, null, null, { ...ctx, behindBunchM: 300 }, 41)[0].completed).toBe(false);
    const gap = { ...base, type: 'finish_gap' as const, targetValue: 10 };
    expect(evaluateObjectives([gap], me(30), [], true, null, null)[0].completed).toBe(true);
  });
});

describe('the voice of the coach', () => {
  const team = (c: string) => ({ TCR: 'Copenhagen', LDD: 'Lidl' })[c];
  it('turns the radio into speech, without codes, keys or symbols', () => {
    for (const roll of [0, 0.5, 0.99])
      for (const t of ['Ingebrigtsen (TCR) attacks with 1 more on the wheel!', 'Hansen (TCR) attacks!', 'Counter-attack by Hansen (TCR)!', 'LDD closes it down for Hansen',
        'Kockelmann (LDD) comes past and jumps after them!', 'Pogacar attacks, 120 m up the road!', 'BREAK ESTABLISHED: 3 riders, 3 teams. You are in it, our team stops chasing',
        'You are losing the bunch. Press Q and one of us drops back for you', 'The break is caught with 1.8 km to go', 'Crosswind on the Coast Road. The bunch will split, so be in the first 15']) {
        const s = spokenRadio(t, team, roll)!;
        expect(s.length).toBeGreaterThan(8);
        expect(s).not.toMatch(/TCR|LDD|[()·]|Press|undefined/);
      }
    expect(spokenRadio('Hansen (TCR) attacks!', team, 0)).toBe('Attack! Hansen from Copenhagen.');
    expect(spokenRadio('LDD controls the pace', team)).toBeNull();
  });

  it('has words for every job, the sprint and the climbs', () => {
    for (const [tier, t] of TIERS) for (const role of ROLES) for (const objs of plans(tier, t, role, 1)) {
      const s = spokenBriefing(objs, 'Jonas');
      expect(s).toContain('And if you can');
      expect(s).not.toContain('undefined');
      objs.forEach((o) => spokenReminder(o));
    }
    expect(spokenSprintCue('go', true)).toBe('Go! Go! Go!');
    expect(spokenSprintCue('move_up', true)).toContain('sprint');
    expect(spokenClimb(2400, 6.8)).toContain('2 point 5 kilometres at 7 percent');
    expect(spokenClimb(1000, 5)).toContain('One kilometre at');
  });

  it('takes the most natural English voice, and none at all rather than a foreign one', () => {
    const v = (name: string, lang: string) => ({ name, lang });
    expect(pickVoice([v('Helle', 'da-DK'), v('Microsoft Zira', 'en-US'), v('Microsoft Ryan Online (Natural)', 'en-GB')])!.name).toContain('Ryan');
    expect(pickVoice([v('Helle', 'da-DK')])).toBeNull();
  });
});

describe('a season does not sound like one race five times', () => {
  it('has other words for the last kilometre and the climb in at least three of five races', () => {
    const races = [5, 6, 7, 8, 9];
    expect(new Set(races.map((r) => spokenDistance(1, false, 'bunch', raceRoll(r)))).size).toBeGreaterThanOrEqual(3);
    expect(new Set(races.map((r) => spokenDistance(3, true, 'bunch', raceRoll(r)))).size).toBe(3);
    expect(new Set(races.map((r) => spokenClimb(800, 6, false, raceRoll(r)))).size).toBeGreaterThanOrEqual(3);
  });
});
