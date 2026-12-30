import { describe, expect, it } from 'vitest';
import { buildStageFromCalendarEvent, getSeasonCalendar } from '../../data/seasonCalendar';
import { CareerState, RaceResultEntry } from '../../types/game';
import * as Career from '../career';
import { buildSeasonReview } from '../careerDepth';
import { addNews } from '../news';
import * as Texts from '../newsText';
import { planStageObjectives } from '../objectives';
import { seasonHeadline, seasonStory } from '../seasonStory';
import { selectStartListEntries } from '../startList';

/** Rides whole seasons, with the player in these places and the same few riders in front of him. */
function career(placeOf: (season: number, race: number) => number, seasons: number, onSeason: (c: CareerState) => void) {
  let c = Career.createInitialCareer('Test Holm', 'DEN');
  for (let s = 1; s <= seasons; s++) {
    c = Career.applyContract(c, Career.generateContractOffers(c)[0]);
    for (let i = 0; i < 5; i++) {
      const stage = buildStageFromCalendarEvent(getSeasonCalendar(c.seasonTier, c.calendarVariant)[c.calendarIndex]);
      while (c.trainingDaysLeft > 0) c = Career.applyOffDay(c, Career.offDaysFor(stage, c.teamId, c.reputation).find((k) => !Career.offDaysUsed(c).includes(k)) ?? 'sponsor');
      const others = selectStartListEntries(stage, c.teamId, c.protege).map(({ team, rider, isTeammate }) => ({ riderId: rider.id, name: rider.name, teamId: team.id, teamCode: team.code, isPlayer: false, isTeammate }));
      others.splice(placeOf(s, i) - 1, 0, { riderId: 'player', name: c.riderName, teamId: c.teamId!, teamCode: 'X', isPlayer: true, isTeammate: false });
      const results = others.map((r, k) => ({ ...r, position: k + 1, timeSec: 1000 + k, gapSec: k, avgWatts: 200, sprintPoints: 0, komPoints: 0 })) as unknown as RaceResultEntry[];
      c = Career.applyRaceCompletion(c, stage, results, planStageObjectives(stage, c).map((o) => ({ ...o, completed: i % 2 === 0 })), 800, { avgSpeedKmh: 40, workKj: 1, avgDraftPct: 1, frontKm: i }).career;
      c = Career.answerLeaderOffer(c, true);
    }
    onSeason(c);
    c = Career.startNextSeason(c);
  }
}

const riders: Record<string, (s: number, i: number) => number> = { wins: () => 1, second: () => 2, varied: (s, i) => 1 + ((s * 7 + i * 5) % 14), last: () => 28 };

describe('news and season review', () => {
  it.each(Object.keys(riders))('never uses the same text twice in a season (%s)', (who) => {
    career(riders[who], 6, (c) => {
      const ids = Texts.usedThisSeason(c);
      expect(ids.length).toBeGreaterThanOrEqual(10);
      expect(new Set(ids).size).toBe(ids.length);
      for (const n of c.news) expect(`${n.headline} ${n.body ?? ''}`).not.toMatch(/undefined|NaN|null|—|["“”]/);
    });
  });

  it.each(Object.keys(riders))('tells every season in other words than the one before (%s)', (who) => {
    let last: string[] = [];
    career(riders[who], 8, (c) => {
      const { entry } = buildSeasonReview(c);
      const story = seasonStory(c, entry);
      expect(story.length).toBeGreaterThanOrEqual(2);
      expect(story.join(' ')).not.toMatch(/undefined|NaN|null|—/);
      expect(story.filter((l) => last.includes(l))).toEqual([]);
      const head = seasonHeadline(entry, c.seasonHistory[0]);
      expect(last).not.toContain(head);
      last = [...story, head];
    });
  });

  it('says only what is true of a run of wins and of an old team, and starts every line with a capital', () => {
    const headlines: string[] = [];
    career(riders.wins, 3, (c) => headlines.push(...c.news.map((n) => n.headline)));
    // Wins all the time: only the second one ever is two in a row
    expect(new Set(headlines.filter((h) => h.startsWith('Two in a row'))).size).toBeLessThanOrEqual(1);
    expect(addNews(Career.createInitialCareer(), [{ kind: 'race', headline: 'van Aert wins' }]).news[0].headline).toBe('Van Aert wins');

    let done: CareerState | undefined;
    career(riders.varied, 4, (c) => { done = c; });
    const other = { ...done!.seasonHistory[0], teamId: 'cofidis' };
    const back = { ...done!, history: [], seasonHistory: [other, { ...other, teamId: done!.teamId!, seasonNumber: 1 }] };
    const story = seasonStory(back, buildSeasonReview(back).entry).join(' ');
    expect(story).toMatch(/You were back with|Old friends again/);
    expect(story).not.toMatch(/first year with|New colours/);
  });

  it('has enough texts that always fit for five races', () => {
    for (const list of [Texts.YOU_WIN, Texts.OTHER_WINS, Texts.MATE_WINS, Texts.RIVAL_AHEAD, Texts.RIVAL_BEHIND, Texts.PREVIEW] as { id: string; when?: unknown }[][]) {
      expect(list.filter((t) => !t.when).length).toBeGreaterThanOrEqual(5);
      expect(new Set(list.map((t) => t.id)).size).toBe(list.length);
    }
  });
});
