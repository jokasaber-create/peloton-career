import { afterEach, describe, expect, it } from 'vitest';
import { CareerState, RaceResultEntry } from '../../types/game';
import { buildStageFromCalendarEvent, getSeasonCalendar } from '../../data/seasonCalendar';
import { applyTransfersOf, getRiderById, getRidersByTeam, getTeamById, RIDERS_2026, TEAMS_2026 } from '../../data/teamsAndRiders';
import { careerStorage } from '../../storage/careerStorage';
import * as Career from '../career';
import { duelLine, isDuelRace } from '../rival';
import { selectStartListEntries } from '../startList';

const stageOf = (c: CareerState) => buildStageFromCalendarEvent(getSeasonCalendar(c.seasonTier, c.calendarVariant)[c.calendarIndex]);

function race(c: CareerState, place: number, rivalPlace?: number) {
  applyTransfersOf(c);
  const stage = stageOf(c);
  const entries = selectStartListEntries(stage, c.teamId).map(({ team, rider }) => ({ riderId: rider.id, name: rider.name, teamId: team.id, teamCode: team.code, isPlayer: false }));
  const rival = rivalPlace === undefined ? undefined : entries.find((r) => r.riderId === c.rival!.riderId)!;
  const order = entries.filter((r) => r !== rival);
  const put = [{ at: place, r: { riderId: 'player', name: c.riderName, teamId: c.teamId!, teamCode: 'X', isPlayer: true } }, ...(rival ? [{ at: rivalPlace!, r: rival }] : [])].sort((a, b) => a.at - b.at);
  for (const { at, r } of put) order.splice(at - 1, 0, r);
  const results = order.map((r, i) => ({ ...r, position: i + 1, timeSec: 1000 + i, gapSec: i, avgWatts: 200, sprintPoints: 0, komPoints: 0 })) as unknown as RaceResultEntry[];
  return Career.applyRaceCompletion(c, stage, results, [], 800);
}

function sign(c: CareerState, teamId?: string): CareerState {
  const offers = Career.generateContractOffers(c).filter((o) => c.reputation >= o.minReputation);
  return Career.applyContract(c, offers.find((o) => o.teamId === teamId) ?? offers[0]);
}

/** A season with a rival on level terms. */
function season(): CareerState {
  let c = sign(Career.createInitialCareer('Test Rider', 'DEN'), 'coloquick');
  c = race(race(c, 8).career, 8).career;
  expect(c.rival).not.toBeNull();
  c = race(c, 8, 12).career;
  return c;
}

afterEach(() => applyTransfersOf({ rival: null }));

describe('the rival', () => {
  it('has one duel a season, told before the start and settled after it', () => {
    const c = season();
    const stage = stageOf(c);
    expect(isDuelRace(c, stage.id)).toBe(true);
    expect(duelLine(c, stage.id)).toContain(c.rival!.name);
    const won = race(c, 5, 9);
    const lost = race(c, 9, 5);
    expect(won.record.duel).toMatchObject({ isWon: true });
    expect(won.record.duel!.sp).toBeGreaterThan(0);
    expect(lost.record.duel).toEqual({ isWon: false, rep: 0, sp: 0 });
    // Nothing is paid twice, and there is no second duel this season
    expect(won.career.skillPoints - c.skillPoints).toBeGreaterThanOrEqual(won.record.earnedSp + won.record.duel!.sp);
    expect(duelLine(won.career, stageOf(won.career).id)).toBeNull();
    expect(won.career.news.some((n) => n.headline.includes('wins the duel'))).toBe(true);
    const next = race(won.career, 8, 9);
    expect(next.record.duel).toBeUndefined();
  });

  it('follows a level up, starts there in every race, and keeps the score', () => {
    let c = season();
    c = race(race(c, 5, 9).career, 9, 5).career;
    const rival = c.rival!;
    const up = sign(Career.startNextSeason({ ...c, reputation: 200 }));
    expect(up.seasonTier).toBe('proteam');
    expect(up.rival).toMatchObject({ riderId: rival.riderId, wins: rival.wins, losses: rival.losses });
    expect(up.rival!.teamId).not.toBe(up.teamId);
    expect(up.news.some((n) => n.kind === 'transfer' && n.headline.includes(rival.name))).toBe(true);
    applyTransfersOf(up);
    const calendar = getSeasonCalendar(up.seasonTier, up.calendarVariant);
    for (const ev of calendar) {
      const starters = selectStartListEntries(buildStageFromCalendarEvent(ev), up.teamId).map((s) => s.rider);
      const him = starters.find((r) => r.id === rival.riderId)!;
      expect(him.name).toBe(rival.name);
      expect(getTeamById(him.teamId).tier).toBe('proteam');
      expect(new Set(starters.map((r) => r.id)).size).toBe(starters.length);
    }
    expect(calendar.filter((ev) => isDuelRace(up, ev.id))).toHaveLength(1);
    // The save keeps him, and he races on
    const loaded = careerStorage.importJson(JSON.stringify(up));
    expect(loaded.rival).toEqual(up.rival);
    expect(race(loaded, 6, 7).record.rivalMeeting).toMatchObject({ riderId: rival.riderId });
  });

  it('leaves every other team as it was, and goes home when another career is opened', () => {
    const c = season();
    const up = sign(Career.startNextSeason({ ...c, calendarIndex: 4, reputation: 200, rival: { ...c.rival!, wins: 1, losses: 1 } }));
    applyTransfersOf(up);
    for (const t of TEAMS_2026) expect(getRidersByTeam(t.id)).toHaveLength(RIDERS_2026.filter((r) => r.teamId === t.id).length);
    expect(getRiderById(up.rival!.riderId)!.teamId).toBe(up.rival!.teamId);
    applyTransfersOf({ rival: null });
    expect(getRiderById(up.rival!.riderId)!.teamId).toBe(c.rival!.teamId);
  });

  it('is no rival any more on the same team, or when it never was a contest', () => {
    const c = season();
    const winter = { ...Career.startNextSeason({ ...c, reputation: 200 }) };
    expect(sign({ ...winter, rival: { ...winter.rival!, wins: 9, losses: 0 } }).rival).toBeNull();
    const offer = Career.generateContractOffers({ ...winter, seasonTier: 'continental' }).find((o) => o.teamId !== winter.rival!.teamId)!;
    expect(Career.applyContract({ ...winter, seasonTier: 'continental', rival: { ...winter.rival!, teamId: offer.teamId } }, offer).rival).toBeNull();
  });
});
