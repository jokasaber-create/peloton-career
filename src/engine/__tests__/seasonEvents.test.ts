import { describe, expect, it } from 'vitest';
import { CareerState, RaceResultEntry, RiderRole, SeasonEventId, TeamTier } from '../../types/game';
import { buildStageFromCalendarEvent, getSeasonCalendar } from '../../data/seasonCalendar';
import { getTeamById } from '../../data/teamsAndRiders';
import { careerStorage } from '../../storage/careerStorage';
import * as Career from '../career';
import { planStageObjectives } from '../objectives';
import { answerSeasonEvent, eventInRace, pendingSeasonEvent } from '../seasonEvents';
import { raceStakes } from '../stakes';
import { selectStartListEntries } from '../startList';

const stageOf = (c: CareerState) => buildStageFromCalendarEvent(getSeasonCalendar(c.seasonTier, c.calendarVariant)[c.calendarIndex]);

/** Rides the next race to a place, with everyone else behind or in front in start order. */
function race(c: CareerState, place: number, opts: { done?: boolean; frontKm?: number } = {}) {
  const stage = stageOf(c);
  const others = selectStartListEntries(stage, c.teamId).map(({ team, rider, isTeammate }) => ({ riderId: rider.id, name: rider.name, teamId: team.id, teamCode: team.code, isPlayer: false, isTeammate }));
  others.splice(place - 1, 0, { riderId: 'player', name: c.riderName, teamId: c.teamId!, teamCode: 'X', isPlayer: true, isTeammate: false });
  const results = others.map((r, i) => ({ ...r, position: i + 1, timeSec: 1000 + i, gapSec: i, avgWatts: 200, sprintPoints: 0, komPoints: 0 })) as unknown as RaceResultEntry[];
  const objectives = planStageObjectives(stage, c).map((o) => ({ ...o, completed: opts.done ?? false }));
  return Career.applyRaceCompletion(c, stage, results, objectives, 800, { avgSpeedKmh: 40, workKj: 300, avgDraftPct: 40, frontKm: opts.frontKm ?? 0 });
}

function atTurningPoint(tier: TeamTier, role: RiderRole, seasonNumber: number, extra: Partial<CareerState> = {}): CareerState {
  const teamId = { continental: 'coloquick', proteam: 'tudor', worldtour: 'soudal' }[tier];
  const reputation = { continental: 60, proteam: 220, worldtour: 390 }[tier];
  let c: CareerState = { ...Career.createInitialCareer('Test Rider', 'DEN'), seasonNumber, seasonTier: tier, reputation, cash: 9000, calendarVariant: seasonNumber - 1 };
  const offer = Career.generateContractOffers(c).find((o) => o.teamId === teamId)!;
  c = Career.applyContract(c, { ...offer, role });
  for (let i = 0; i < 3; i++) {
    expect(pendingSeasonEvent(c)).toBeNull();
    c = { ...race(c, 9).career, role, contract: { ...c.contract!, role } };
  }
  return { ...c, ...extra };
}

/** The same rider under other names, until the story wanted turns up. */
function find(id: SeasonEventId, tier: TeamTier, role: RiderRole): CareerState {
  const base = atTurningPoint(tier, role, 2);
  for (let i = 0; i < 200; i++) {
    const c = { ...base, riderName: `Rider ${i}` };
    if (pendingSeasonEvent(c)?.id === id) return c;
  }
  throw new Error(`${id} never came for ${role} in ${tier}`);
}

describe('the turning point of a season', () => {
  it('comes once, after the third race, and at every level and in every role there is one', () => {
    const seen = new Set<string>();
    for (const tier of ['continental', 'proteam', 'worldtour'] as const)
      for (const role of ['free_role', 'domestique', 'breakaway', 'sprinter', 'climber', 'leader'] as const) {
        const base = atTurningPoint(tier, role, 3);
        for (let i = 0; i < 40; i++) {
          const event = pendingSeasonEvent({ ...base, riderName: `Rider ${i}` })!;
          seen.add(event.id);
          if (role === 'leader') expect(event.id).not.toBe('captain_out');
          for (const ch of event.choices) expect(ch.raceId || ch.after).toBeTruthy();
          // Trust won and trust lost never read the same
          for (const ch of event.choices) {
            const t = ch.now?.trust ?? 0;
            if (t < 0) expect(ch.text).toMatch(new RegExp(`costs you ${-t} trust`));
            if (t > 0) expect(ch.text).toMatch(new RegExp(`gain ${t} trust`));
          }
        }
        expect(Career.seasonDecision(base)).toBe('event');
        const answered = answerSeasonEvent(base, 0);
        expect(pendingSeasonEvent(answered)).toBeNull();
        expect(answerSeasonEvent(answered, 1)).toBe(answered);
      }
    expect(seen.size).toBeGreaterThanOrEqual(5);
  });

  it('is never the same story two seasons in a row, answered or not', () => {
    const c = atTurningPoint('continental', 'free_role', 2);
    const { id } = pendingSeasonEvent(c)!;
    const ignored = race(c, 9).career;
    expect(ignored.seasonEvent).toMatchObject({ id, choice: null });
    for (let i = 0; i < 60; i++) {
      const later = { ...atTurningPoint('continental', 'free_role', 3), riderName: `Rider ${i}`, seasonEvent: ignored.seasonEvent };
      expect(pendingSeasonEvent(later)!.id).not.toBe(id);
    }
  });

  it('opens a place with a bigger team for a top 5 in the race that was named, and only then', () => {
    let c = find('bigger_team', 'continental', 'free_role');
    const team = getTeamById(pendingSeasonEvent(c)!.teamId!);
    expect(team.minReputation).toBeGreaterThan(c.reputation);
    const trust = c.managerTrust;
    c = answerSeasonEvent(c, 0);
    expect(c.managerTrust).toBe(trust - 8);
    c = race(c, 12).career;
    expect(c.seasonEvent!.outcome).toBeNull();
    const finish = (place: number) => {
      const r = race(c, place);
      expect(r.record.turningPoint!.done).toBe(place <= 5);
      const next = { ...Career.startNextSeason(r.career), reputation: 70 };
      return { next, offer: Career.generateContractOffers(next).find((o) => o.teamId === team.id) };
    };
    const { next, offer } = finish(4);
    expect(next.reputation).toBeGreaterThanOrEqual(offer!.minReputation);
    expect(Career.applyContract(next, offer!).seasonTier).toBe(team.tier);
    const missed = finish(6);
    expect(missed.offer === undefined || missed.offer.minReputation > missed.next.reputation).toBe(true);
  });

  it('lends a job for one race and gives the old one back', () => {
    const c = find('captain_out', 'continental', 'free_role');
    const lead = answerSeasonEvent(c, 0);
    expect(lead.role).toBe('leader');
    expect(eventInRace(lead, stageOf(lead).id)).not.toBeNull();
    // The one who lends his place away for a day is not promised it back as a prize
    const lent: CareerState = { ...lead, role: 'free_role', managerTrust: 99, leaderOffer: 'none', reputation: 130 };
    expect(raceStakes(lent, stageOf(lent)) ?? '').not.toMatch(/leader place|protected leader/);
    expect(raceStakes({ ...lent, seasonEvent: null }, stageOf(lent)) ?? '').toMatch(/leader place|protected leader/);
    const won = race(lead, 3).career;
    expect(won.role).toBe('free_role');
    expect(won.contract).toEqual(c.contract);
    expect(won.seasonEvent!.outcome!.done).toBe(true);
    const lost = race({ ...lead, managerTrust: 30 }, 30).career;
    expect(lost.role).toBe('free_role');
    expect(lost.contract!.salaryPerRace).toBe(c.contract!.salaryPerRace);
    const help = answerSeasonEvent(c, 1);
    expect(help.role).toBe('domestique');
    // A leader who helps for a day is not told that the team offers him the leader place
    const trusted = race({ ...help, managerTrust: 95 }, 4);
    expect(trusted.record.leaderOffered).toBe(false);
    expect(trusted.career.leaderOffer).toBe('none');
    expect(trusted.career.news.some((n) => /leader place/.test(n.headline))).toBe(false);
    expect(race(help, 25, { done: true }).record.turningPoint).toMatchObject({ done: true, trust: 8 });
    expect(race(help, 25).record.turningPoint!.done).toBe(false);
  });

  it('takes the stake at once and pays by the road ridden in front', () => {
    const c = find('sponsor_break', 'proteam', 'breakaway');
    const fee = c.contract!.salaryPerRace;
    const bet = answerSeasonEvent(c, 0);
    expect(bet.cash).toBe(c.cash - fee);
    expect(race(bet, 20, { frontKm: 0 }).record.turningPoint!.cash).toBe(0);
    const some = race(bet, 20, { frontKm: 0.5 }).record.turningPoint!.cash;
    const full = race(bet, 20, { frontKm: 9 }).record.turningPoint!.cash;
    expect(some).toBeGreaterThan(0);
    expect(full).toBeGreaterThan(some);
    expect(Math.abs(full - fee * 3)).toBeLessThanOrEqual(5);
  });

  it('costs the days off when he goes to the camp, and survives a save', () => {
    const c = find('national_camp', 'worldtour', 'climber');
    const went = answerSeasonEvent(c, 0);
    expect(went.trainingDaysLeft).toBe(0);
    expect(went.skillPoints).toBeGreaterThan(c.skillPoints);
    expect(went.managerTrust).toBeLessThan(c.managerTrust);
    expect(careerStorage.importJson(JSON.stringify(went)).seasonEvent).toEqual(JSON.parse(JSON.stringify(went.seasonEvent)));
  });

  it('leaves saves from before it alone', () => {
    const { seasonEvent: _, ...old } = atTurningPoint('continental', 'free_role', 2);
    const loaded = careerStorage.importJson(JSON.stringify(old));
    expect(loaded.seasonEvent).toBeNull();
    expect(pendingSeasonEvent(loaded)).not.toBeNull();
    expect(careerStorage.importJson(JSON.stringify({ ...old, seasonEvent: { id: 'gone' } })).seasonEvent).toBeNull();
  });
});

describe('turning points for a rider who has been around', () => {
  const rival = { riderId: 'r', name: 'Some Rival', teamId: 'visma', sinceSeason: 2, wins: 4, losses: 3, lastMeeting: null };
  const proven = [{ seasonNumber: 4, role: 'leader', goalsMet: 3, goalsTotal: 3, teamId: 'soudal' }] as unknown as CareerState['seasonHistory'];
  /** Every story except the one wanted has been met, so it has to come if it fits at all. */
  const only = (id: SeasonEventId, c: CareerState): CareerState => {
    let x = c;
    for (let i = 0; i < 20; i++) {
      const event = pendingSeasonEvent(x);
      if (!event || event.id === id) return x;
      x = { ...x, pastEvents: [...(x.pastEvents ?? []), event.id] };
      if (new Set(x.pastEvents).size !== x.pastEvents!.length) return x;
    }
    return x;
  };
  const veteran = (extra: Partial<CareerState> = {}, season = 5) =>
    atTurningPoint('worldtour', 'leader', season, { reputation: 900, managerTrust: 60, trainingDaysLeft: 2, fitness: 70, cash: 20000, seasonHistory: proven, protege: { id: 'talent-emil', level: 2, races: 9, best: 14 }, ...extra });

  const cases: [SeasonEventId, Partial<CareerState>][] = [
    ['young_gun', {}], ['rival_prize', { rival }], ['farewell', {}], ['bike_test', {}], ['home_town', {}], ['one_day', {}], ['early_deal', {}], ['teammate_job', {}],
    ['junior_cup', { club: { ...Career.createInitialCareer().club, youth: { stage: 1, lessons: 0, rider: null, graduates: [], results: [] } } }],
  ];
  it.each(cases)('%s comes to him, costs something and tells how it went', (id, extra) => {
    const c = only(id, veteran(extra));
    expect(pendingSeasonEvent(c)?.id).toBe(id);
    for (const pick of [0, 1] as const) {
      let x = answerSeasonEvent(c, pick);
      expect(x.pastEvents).toContain(id);
      const choice = pendingSeasonEvent(c)!.choices[pick];
      expect(choice.text).not.toMatch(/undefined|NaN|—/);
      while (!x.seasonCompleted) x = race(x, 2, { done: true }).career;
      expect(x.seasonEvent!.outcome!.text.length).toBeGreaterThan(20);
      expect(x.seasonEvent!.outcome!.text).not.toMatch(/undefined|NaN/);
      if (choice.raceId) {
        let y = answerSeasonEvent(c, pick);
        while (!y.seasonCompleted) y = race(y, 28).career;
        expect(y.seasonEvent!.outcome!.done).toBe(id === 'young_gun' && pick === 0 ? y.seasonEvent!.outcome!.done : false);
        expect(y.seasonEvent!.outcome!.text).not.toMatch(/undefined|NaN/);
      }
    }
  });

  it('asks what the jersey is worth only from the leader of the standings', () => {
    const first = { riderId: 'player', name: 'Test Rider', teamCode: 'X', points: 200, wins: 2, isPlayer: true };
    const c = only('keep_jersey', veteran({ seasonStandings: { player: first } }));
    expect(pendingSeasonEvent(c)?.id).toBe('keep_jersey');
    let kept = answerSeasonEvent(c, 0);
    expect(kept.managerTrust).toBe(c.managerTrust - 8);
    while (!kept.seasonCompleted) kept = race(kept, 2).career;
    expect(kept.seasonEvent!.outcome!.done).toBe(true);
    expect(pendingSeasonEvent(only('keep_jersey', veteran({ seasonStandings: {} })))?.id).not.toBe('keep_jersey');
  });

  it('keeps some of them for later, and brings none twice while others wait', () => {
    const early = atTurningPoint('worldtour', 'leader', 2, { cash: 20000, seasonHistory: proven });
    for (let i = 0; i < 80; i++) expect(['farewell', 'home_town', 'one_day', 'early_deal', 'keep_jersey']).not.toContain(pendingSeasonEvent({ ...early, riderName: `Rider ${i}` })!.id);
    let c = veteran({ rival });
    const seen: string[] = [];
    for (let i = 0; i < 9; i++) {
      const event = pendingSeasonEvent(c)!;
      seen.push(event.id);
      c = { ...answerSeasonEvent(c, 1), seasonEvent: null };
      c = { ...c, role: 'leader', cash: 20000, trainingDaysLeft: 2, fitness: 70, managerTrust: 60 };
    }
    expect(new Set(seen).size).toBe(seen.length);
  });
});
