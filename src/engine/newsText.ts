import { CareerState, NewsKind, RaceResultEntry, RaceResultRecord, StageDefinition } from '../types/game';
import { getTeamById } from '../data/teamsAndRiders';
import { formatOrdinal, formatSurname } from '../utils/format';
import { terrainOf } from './raceCatalog';
import { rankOf } from './standing';

/** The words of the news. Facts of the game only: real riders and teams are never quoted or given opinions. */
export interface NewsDraft {
  kind: NewsKind;
  headline: string;
  body?: string;
  /** Which text this is, so that it is not used again the same season. */
  tpl?: string;
}

export interface Text<C> {
  id: string;
  /** Only true of some days. Those come before the ones that always fit. */
  when?: (c: C) => boolean;
  text: (c: C) => string;
}

function roll(text: string): number {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  return ((Math.imul(h ^ (h >>> 15), 2246822507) >>> 8) % 1000) / 1000;
}

type Teller = Pick<CareerState, 'newsUsed' | 'seasonNumber' | 'riderName' | 'totals'>;

export const usedThisSeason = (c: Pick<CareerState, 'newsUsed' | 'seasonNumber'>): string[] => (c.newsUsed?.seasonNumber === c.seasonNumber ? c.newsUsed.ids : []);

/** One text of the group that has not been read this season. The same one every time it is asked. */
export function tell<C>(career: Teller, group: string, texts: Text<C>[], c: C): { headline: string; tpl: string } {
  const used = usedThisSeason(career);
  const fresh = texts.filter((t) => (!t.when || t.when(c)) && !used.includes(`${group}:${t.id}`));
  const special = fresh.filter((t) => t.when);
  const from = special.length > 0 ? special : fresh.length > 0 ? fresh : texts.filter((t) => !t.when);
  const picked = from[Math.floor(roll(`${career.riderName}|${career.seasonNumber}|${career.totals.races}|${group}`) * from.length)];
  return { headline: picked.text(c), tpl: `${group}:${picked.id}` };
}

/** What the texts after a race can use. */
export interface RaceScene {
  you: string;
  race: string;
  land: StageDefinition['biome'] | null;
  team: string;
  place: string;
  position: number;
  winner: string;
  winnerFull: string;
  winnerWins: number;
  gapSec: number;
  before: CareerState;
  after: CareerState;
  record: RaceResultRecord;
}

export function raceScene(before: CareerState, after: CareerState, stage: StageDefinition, results: RaceResultEntry[], record: RaceResultRecord, gapSec: number): RaceScene {
  const winner = results.find((r) => r.position === 1);
  return {
    you: formatSurname(after.riderName), race: stage.name, land: terrainOf(stage.name) ?? stage.biome, team: getTeamById(before.teamId).shortName,
    place: formatOrdinal(record.position), position: record.position, winner: formatSurname(winner?.name ?? ''), winnerFull: winner?.name ?? '',
    winnerWins: winner ? after.seasonStandings[winner.riderId]?.wins ?? 0 : 0, gapSec, before, after, record,
  };
}

const rankName = (s: RaceScene) => rankOf(s.after)!.name;

export const YOU_WIN: Text<RaceScene>[] = [
  { id: 'title', when: (s) => s.record.defence === 'race', text: (s) => `Defending champion ${s.you} wins ${s.race} again` },
  { id: 'first', when: (s) => s.before.wins === 0, text: (s) => `${s.you} wins ${s.race}` },
  { id: 'again', when: (s) => (s.before.raceRecords[s.race]?.wins ?? 0) > 0, text: (s) => `${s.race} belongs to ${s.you} again` },
  { id: 'big', when: (s) => Boolean(s.record.isBigRace), text: (s) => `${s.you} picked ${s.race}, and wins it` },
  { id: 'solo', when: (s) => s.gapSec >= 15, text: (s) => `${s.you} wins ${s.race} alone` },
  { id: 'streak', when: (s) => s.before.history[0]?.position === 1, text: (s) => `Two in a row: ${s.you} wins ${s.race} as well` },
  { id: 'rank', when: (s) => rankOf(s.after) !== null, text: (s) => `${rankName(s)} ${s.you} wins ${s.race}` },
  { id: 'round', when: (s) => s.after.wins % 10 === 0, text: (s) => `${s.race} is win number ${s.after.wins} for ${s.you}` },
  { id: 'mountain', when: (s) => s.land === 'alpine', text: (s) => `Nobody follows ${s.you} to the top of ${s.race}` },
  { id: 'plain', text: (s) => `${s.you} takes ${s.race}` },
  { id: 'team', text: (s) => `${s.team} celebrate: ${s.you} wins ${s.race}` },
  { id: 'line', text: (s) => `${s.you} is first across the line in ${s.race}` },
  { id: 'nobody', text: (s) => `No one gets past ${s.you} in ${s.race}` },
  { id: 'day', text: (s) => `The day of ${s.you} in ${s.race}` },
  { id: 'top', text: (s) => `${s.you} on the top step after ${s.race}` },
];

export const OTHER_WINS: Text<RaceScene>[] = [
  { id: 'twice', when: (s) => s.winnerWins === 2, text: (s) => `Second win of the season for ${s.winnerFull} in ${s.race}` },
  { id: 'more', when: (s) => s.winnerWins > 2, text: (s) => `${s.winnerFull} can not stop winning: ${s.race} too` },
  { id: 'podium', when: (s) => s.position <= 3, text: (s) => `${s.winner} wins ${s.race}, ${s.you} on the podium` },
  { id: 'close', when: (s) => s.position === 2, text: (s) => `Only ${s.winner} is faster than ${s.you} in ${s.race}` },
  { id: 'solo', when: (s) => s.gapSec >= 15, text: (s) => `${s.winnerFull} rides away from everyone in ${s.race}` },
  { id: 'mountain', when: (s) => s.land === 'alpine', text: (s) => `${s.winnerFull} is best uphill in ${s.race}` },
  { id: 'hills', when: (s) => s.land === 'hills', text: (s) => `The hills of ${s.race} suit ${s.winnerFull} best` },
  { id: 'coast', when: (s) => s.land === 'coastal', text: (s) => `${s.winnerFull} fastest along the sea in ${s.race}` },
  { id: 'wins', text: (s) => `${s.winnerFull} wins ${s.race}` },
  { id: 'takes', text: (s) => `${s.race} goes to ${s.winnerFull}` },
  { id: 'hands', text: (s) => `${s.winnerFull} has his arms in the air in ${s.race}` },
  { id: 'finish', text: (s) => `${s.winnerFull} times it right in ${s.race}` },
  { id: 'name', text: (s) => `The name on the ${s.race} trophy is ${s.winnerFull}` },
  { id: 'first', text: (s) => `${s.winnerFull} first in ${s.race}` },
  { id: 'nobody', text: (s) => `Nobody has an answer to ${s.winnerFull} in ${s.race}` },
];

export const MATE_WINS: Text<RaceScene>[] = [
  { id: 'helper', when: (s) => s.before.role === 'domestique' || s.before.role === 'leader', text: (s) => `${s.winnerFull} wins ${s.race}, and ${s.you} had a hand in it` },
  { id: 'both', when: (s) => s.position <= 5, text: (s) => `${s.winner} wins ${s.race} and ${s.you} is ${s.place}: a big day for ${s.team}` },
  { id: 'wins', text: (s) => `${s.winnerFull} wins ${s.race} for ${s.team}` },
  { id: 'colours', text: (s) => `The colours of ${s.team} in front: ${s.winnerFull} takes ${s.race}` },
  { id: 'bus', text: (s) => `Cake on the ${s.team} bus: ${s.winnerFull} wins ${s.race}` },
  { id: 'turn', text: (s) => `This time it is ${s.winnerFull} who wins for ${s.team}, in ${s.race}` },
  { id: 'home', text: (s) => `${s.team} bring ${s.race} home with ${s.winnerFull}` },
];

export interface DuelScene {
  you: string;
  him: string;
  race: string;
  wins: number;
  losses: number;
  placeYou: string;
  placeHim: string;
  gap: number;
}

export const DUEL_WON: Text<{ winner: string; race: string }>[] = [
  { id: 'wins', text: (s) => `${s.winner} wins the duel in ${s.race}` },
  { id: 'season', text: (s) => `${s.winner} wins the duel of the season in ${s.race}` },
  { id: 'settled', text: (s) => `Settled in ${s.race}: ${s.winner} wins the duel` },
];

export const RIVAL_BEHIND: Text<DuelScene>[] = [
  { id: 'level', when: (s) => s.wins === s.losses, text: (s) => `${s.you} is level with ${s.him} after ${s.race}` },
  { id: 'lead', when: (s) => s.wins === s.losses + 1, text: (s) => `${s.you} goes ahead of ${s.him} in their duel` },
  { id: 'just', when: (s) => s.gap === 1, text: (s) => `One place between ${s.you} and ${s.him} in ${s.race}` },
  { id: 'ahead', text: (s) => `${s.you} ahead of ${s.him} in ${s.race}` },
  { id: 'beats', text: (s) => `${s.you} beats ${s.him} in ${s.race}` },
  { id: 'round', text: (s) => `Another round to ${s.you} against ${s.him}` },
  { id: 'look', text: (s) => `${s.you} crosses the line before ${s.him} in ${s.race}` },
  { id: 'point', text: (s) => `${s.race} counts for ${s.you} in the duel with ${s.him}` },
];

export const RIVAL_AHEAD: Text<DuelScene>[] = [
  { id: 'level', when: (s) => s.wins === s.losses, text: (s) => `${s.him} draws level with ${s.you} after ${s.race}` },
  { id: 'lead', when: (s) => s.losses === s.wins + 1, text: (s) => `${s.him} goes ahead of ${s.you} in their duel` },
  { id: 'just', when: (s) => s.gap === 1, text: (s) => `${s.him} just in front of ${s.you} in ${s.race}` },
  { id: 'behind', text: (s) => `${s.you} behind ${s.him} in ${s.race}` },
  { id: 'best', text: (s) => `${s.him} has the better day in ${s.race}` },
  { id: 'round', text: (s) => `This round goes to ${s.him}` },
  { id: 'answer', text: (s) => `${s.you} owes ${s.him} an answer after ${s.race}` },
  { id: 'point', text: (s) => `${s.race} counts for ${s.him} in the duel with ${s.you}` },
];

export interface MoveScene {
  you: string;
  rank: string;
  race: string;
}

export const TAKES_LEAD: Text<MoveScene>[] = [
  { id: 'leads', text: (s) => `${s.you} leads the season standings` },
  { id: 'jersey', text: (s) => `The leader’s jersey goes to ${s.you}` },
  { id: 'top', text: (s) => `Nobody has more points than ${s.you} after ${s.race}` },
];

export const MOVES_UP: Text<MoveScene>[] = [
  { id: 'up', text: (s) => `${s.you} up to ${s.rank} in the season standings` },
  { id: 'points', text: (s) => `The points from ${s.race} bring ${s.you} to ${s.rank} overall` },
  { id: 'close', text: (s) => `${s.you} is ${s.rank} overall and closing in` },
];

export const MATE_BEST: Text<{ name: string; place: string; race: string }>[] = [
  { id: 'best', text: (s) => `Best result yet for ${s.name}: ${s.place} in ${s.race}` },
  { id: 'grows', text: (s) => `${s.name} keeps growing, and is ${s.place} in ${s.race}` },
  { id: 'notice', text: (s) => `${s.place} in ${s.race}: people learn the name ${s.name}` },
  { id: 'step', text: (s) => `Another step for ${s.name}, ${s.place} in ${s.race}` },
  { id: 'young', text: (s) => `Young ${s.name} is ${s.place} in ${s.race}` },
];

export interface PreviewScene {
  race: string;
  you: string;
  land: StageDefinition['biome'] | null;
  best: number | null;
  isDuel: boolean;
  rival: string;
  isBig: boolean;
  isLast: boolean;
  leads: boolean;
}

export const PREVIEW: Text<PreviewScene>[] = [
  { id: 'defend', when: (s) => s.best === 1, text: (s) => `${s.race}: ${s.you} comes back as a winner` },
  { id: 'duel', when: (s) => s.isDuel, text: (s) => `${s.race}: ${s.you} against ${s.rival}` },
  { id: 'big', when: (s) => s.isBig, text: (s) => `${s.race}: the day ${s.you} has waited for` },
  { id: 'last', when: (s) => s.isLast, text: (s) => `${s.race} closes the season` },
  { id: 'jersey', when: (s) => s.leads, text: (s) => `${s.race}: ${s.you} starts in the leader’s jersey` },
  { id: 'mountain', when: (s) => s.land === 'alpine', text: (s) => `${s.race}: a day for the climbers` },
  { id: 'list', text: (s) => `${s.race}: start list is out` },
  { id: 'tomorrow', text: (s) => `${s.race} is next, and the bikes are ready` },
  { id: 'numbers', text: (s) => `Numbers handed out for ${s.race}` },
  { id: 'town', text: (s) => `Team buses arrive for ${s.race}` },
  { id: 'who', text: (s) => `Who lines up for ${s.race}` },
  { id: 'eve', text: (s) => `The evening before ${s.race}` },
];

export const SEASON_CLOSED: Text<{ year: number; met: string; you: string; team: string }>[] = [
  { id: 'closed', text: (s) => `${s.year} season closed: ${s.met}` },
  { id: 'books', text: (s) => `${s.team} close the books on ${s.year}: ${s.met}` },
  { id: 'winter', text: (s) => `Winter for ${s.you} after ${s.year}: ${s.met}` },
  { id: 'bikes', text: (s) => `The bikes are hung up for ${s.year}: ${s.met}` },
];
