import {
  CareerState,
  NewsItem,
  RaceResultEntry,
  RaceResultRecord,
  StageDefinition,
  TeamTier,
} from '../types/game';
import { buildStageFromCalendarEvent } from '../data/seasonCalendar';
import { getRiderById, getTeamById, getTeamsByTier } from '../data/teamsAndRiders';
import { formatOrdinal, formatSeconds, formatSurname, startLine, wholeGapSec } from '../utils/format';
import { selectStartListEntries } from './startList';
import { generateContractOffers } from './career';
import { DUEL_WON, MATE_BEST, MATE_WINS, MOVES_UP, NewsDraft, OTHER_WINS, PREVIEW, raceScene, RIVAL_AHEAD, RIVAL_BEHIND, TAKES_LEAD, tell, usedThisSeason, YOU_WIN } from './newsText';
import { terrainOf } from './raceCatalog';
import { getSeasonRank } from './seasonGoals';
import { careerCalendar } from './seasonRaces';

const MAX_NEWS = 30;

/** Headlines state results and game facts only. Real riders and teams are never quoted or given opinions. */
export function addNews(
  career: CareerState,
  items: NewsDraft[]
): CareerState {
  if (items.length === 0) return career;
  const first = (career.news[0] ? Number(career.news[0].id.slice(2)) || 0 : 0) + 1;
  const fresh: NewsItem[] = items
    .map((it, i) => ({ ...it, headline: startLine(it.headline), id: `n-${first + i}`, seasonNumber: career.seasonNumber, day: career.seasonDay }))
    .reverse();
  const texts = items.flatMap((it) => it.tpl ?? []);
  return {
    ...career,
    news: [...fresh, ...career.news].slice(0, MAX_NEWS),
    newsUsed: texts.length > 0 ? { seasonNumber: career.seasonNumber, ids: [...usedThisSeason(career), ...texts] } : career.newsUsed,
  };
}

function nextTierOf(tier: TeamTier): TeamTier {
  return tier === 'continental' ? 'proteam' : 'worldtour';
}

/** Where the rival went over the winter, when he moved. */
export function transferNews(before: CareerState, rival: CareerState['rival']): NewsDraft[] {
  if (!rival || !before.rival || rival.teamId === before.rival.teamId) return [];
  const team = getTeamById(rival.teamId);
  const isUp = team.tier !== getTeamById(before.rival.teamId).tier;
  const wantedYou = generateContractOffers(before).some((o) => o.teamId === team.id && before.reputation >= o.minReputation);
  return [
    {
      kind: 'transfer',
      headline: `Your rival ${rival.name} signs with ${team.shortName}`,
      body: `${wantedYou ? 'It is a team that had an offer out for you too. ' : isUp ? 'He moves up a level as well. ' : ''}So far it is ${rival.wins}–${rival.losses} between you.`,
    },
  ];
}

/** News after a race, least important first. `before` is the career as it was at the start line. */
export function raceNews(
  before: CareerState,
  after: CareerState,
  stage: StageDefinition,
  results: RaceResultEntry[],
  record: RaceResultRecord
): NewsDraft[] {
  const items: NewsDraft[] = [];
  const you = formatSurname(after.riderName);
  const winner = results.find((r) => r.position === 1);
  const team = getTeamById(before.teamId);
  const year = 2025 + after.seasonNumber + 1;

  const openTeams = getTeamsByTier(nextTierOf(after.seasonTier)).filter(
    (t) => before.reputation < t.minReputation && after.reputation >= t.minReputation
  );
  if (openTeams.length > 0) {
    items.push({
      kind: 'transfer',
      headline: `${openTeams.slice(0, 2).map((t) => t.shortName).join(' and ')} within reach for ${year}`,
      body: 'Your reputation now meets the requirement for a contract next season.',
    });
  }

  if (record.rivalMeeting && after.rival) {
    const m = record.rivalMeeting;
    const ahead = m.playerPosition < m.rivalPosition;
    const isNew = before.rival?.riderId !== after.rival.riderId;
    items.push({
      kind: 'rival',
      ...(isNew
        ? { headline: `${m.name} is your new rival` }
        : record.duel
        ? tell(after, 'duel', DUEL_WON, { winner: ahead ? you : formatSurname(m.name), race: stage.name })
        : tell(after, ahead ? 'rival-behind' : 'rival-ahead', ahead ? RIVAL_BEHIND : RIVAL_AHEAD, {
            you, him: formatSurname(m.name), race: stage.name, wins: after.rival.wins, losses: after.rival.losses,
            placeYou: formatOrdinal(m.playerPosition), placeHim: formatOrdinal(m.rivalPosition), gap: Math.abs(m.playerPosition - m.rivalPosition),
          })),
      body: isNew
        ? `Your results have been the closest this season. Today: you ${formatOrdinal(m.playerPosition)}, ${formatSurname(m.name)} ${formatOrdinal(m.rivalPosition)}.${
            before.rival ? ` Against ${formatSurname(before.rival.name)} it ended ${before.rival.wins}–${before.rival.losses}.` : ''
          }`
        : `Head to head: ${after.rival.wins} to you, ${after.rival.losses} to ${formatSurname(m.name)}.`,
    });
  }

  const rankBefore = getSeasonRank(before);
  const rankAfter = getSeasonRank(after);
  if (rankAfter !== null && rankAfter <= 3 && (rankBefore === null || rankAfter < rankBefore)) {
    items.push({
      kind: 'race',
      ...tell(after, rankAfter === 1 ? 'lead' : 'up', rankAfter === 1 ? TAKES_LEAD : MOVES_UP, { you, rank: formatOrdinal(rankAfter), race: stage.name }),
    });
  }

  if (record.promotedToLeader) {
    items.push({
      kind: 'team',
      headline: `${team.shortName} make ${you} protected leader`,
      body: after.seasonCompleted ? 'You end the season as the first man of the team.' : 'Teammates now ride for you, and your race fee goes up 15%.',
    });
  }

  if (record.leaderOffered) {
    items.push({
      kind: 'team',
      headline: `${team.shortName} offer ${you} the leader place`,
      body: 'You can take it or keep the job you signed for.',
    });
  }

  if (record.protege?.isBest) {
    items.push({ kind: 'team', ...tell(after, 'mate', MATE_BEST, { name: record.protege.name, place: formatOrdinal(record.protege.position), race: stage.name }) });
  }

  const second = results.find((r) => r.position === 2);
  const gap = second && winner ? wholeGapSec(second.timeSec, winner.timeSec) : 0;
  const scene = raceScene(before, after, stage, results, record, gap);
  if (winner?.isPlayer) {
    items.push({
      kind: 'race',
      ...tell(after, 'win', YOU_WIN, scene),
      body: second ? `${second.name} was second${gap > 0 ? `, ${formatSeconds(gap)} behind` : ' in the same time'}.` : undefined,
    });
  } else if (winner) {
    const teammateWon = winner.teamId === before.teamId;
    items.push({
      kind: teammateWon ? 'team' : 'race',
      ...(teammateWon ? tell(after, 'mate-wins', MATE_WINS, scene) : tell(after, 'other', OTHER_WINS, scene)),
      body: `${you} finished ${formatOrdinal(record.position)} of ${record.totalRiders}.`,
    });
  }
  return items;
}

/** Published when the preparation is over and only the race is left. */
export function previewNews(career: CareerState): NewsDraft[] {
  const calendar = careerCalendar(career);
  const ev = calendar[career.calendarIndex];
  if (!ev || career.seasonCompleted) return [];
  const starters = selectStartListEntries(buildStageFromCalendarEvent(ev), career.teamId);
  const ids = new Set(starters.map((s) => s.rider.id));
  const favourites = ev.featuredRivals
    .filter((id) => ids.has(id))
    .map((id) => getRiderById(id))
    .filter((r) => r && r.teamId !== career.teamId)
    .slice(0, 3)
    .map((r) => r!.name);
  return [
    {
      kind: 'preview',
      ...tell(career, 'preview', PREVIEW, {
        race: ev.name, you: formatSurname(career.riderName), land: terrainOf(ev.name), best: career.raceRecords[ev.name]?.best ?? null,
        isDuel: career.rival?.duel?.seasonNumber === career.seasonNumber && career.rival.duel.eventId === ev.id, rival: formatSurname(career.rival?.name ?? ''),
        isBig: career.bigRaceId === ev.id, isLast: career.calendarIndex === calendar.length - 1, leads: getSeasonRank(career) === 1,
      }),
      body: `${starters.length + 1} riders at the start${favourites.length > 0 ? `, among them ${favourites.join(', ')}` : ''}.`,
    },
  ];
}
