import { CareerState, RaceResultRecord, SeasonHistoryEntry } from '../types/game';
import { getTeamById } from '../data/teamsAndRiders';
import { formatOrdinal, formatSurname, listNames as list, startLine } from '../utils/format';
import { talentOf } from './protege';
import { terrainOf } from './raceCatalog';
import { yearsWith } from './teamPerks';

/** The season told in a few lines. Facts of the career only, with the words changing from year to year. */

const LAND_TEXT = { coastal: 'by the sea', hills: 'in the hills', boulevard: 'on fast roads', alpine: 'in the high mountains' } as const;

/** Moves on one step every season, so two seasons in a row never use the same words. */
const turn = <T,>(season: number, texts: T[]): T => texts[season % texts.length];

const ofSeason = (career: CareerState) => career.history.filter((h) => h.seasonNumber === career.seasonNumber);

export function seasonHeadline(entry: SeasonHistoryEntry, last: SeasonHistoryEntry | undefined): string {
  const n = entry.seasonNumber;
  if (entry.rank === 1) return last?.rank === 1 ? turn(n, ['The jersey stays yours', 'You won the season again', 'Still nobody above you']) : turn(n, ['You won the season', 'The season was yours', 'Top of the table']);
  if (entry.rank === null) return turn(n, ['Season finished, points still to come', 'No points this year, but a season richer']);
  const place = formatOrdinal(entry.rank);
  if (last?.rank && last.tier === entry.tier && last.rank - entry.rank >= 3) return turn(n, [`Up to ${place} in the season standings`, `From ${formatOrdinal(last.rank)} to ${place} in a year`]);
  if (entry.rank <= 3) return turn(n, [`${place} overall, among the best three`, `On the final podium, in ${place}`]);
  return turn(n, [`${place} in the season standings`, `You finish the season ${place}`, `${place} overall when it was all counted`]);
}

/** What kind of year it was. */
function opening(e: SeasonHistoryEntry, races: RaceResultRecord[], last: SeasonHistoryEntry | undefined): string {
  const n = e.seasonNumber;
  const wins = races.filter((r) => r.position === 1);
  const names = [...new Set(wins.map((r) => r.stageName))];
  if (last && last.wins > 0 && e.wins > last.wins) return turn(n, [`More wins than the year before: ${list(names)}.`, `You won ${e.wins} races this time, against ${last.wins} last year.`]);
  if (e.wins >= 2) return turn(n, [`You won ${list(names)}.`, `${e.wins === 2 ? 'Twice' : `${e.wins} times`} you were first across the line: ${list(names)}.`, `It was a year of wins, in ${list(names)}.`]);
  if (e.wins === 1) {
    const land = terrainOf(names[0]);
    return turn(n, [`The day to remember is ${names[0]}, which you won.`, `One win, ${land ? `${LAND_TEXT[land]}: ` : ''}${names[0]}.`, `You kept ${names[0]} for yourself.`]);
  }
  const best = [...races].sort((a, b) => a.position - b.position)[0];
  if (!best) return 'The results of this season are in the table below.';
  const place = formatOrdinal(best.position);
  if (e.podiums > 0) return turn(n, [`No win, but ${place} in ${best.stageName} was close.`, `Your best day was ${best.stageName}, where you were ${place}.`, `The podium of ${best.stageName} had you on it, in ${place}.`]);
  if (e.top10s > 0) return turn(n, [`Your best place was ${place}, in ${best.stageName}.`, `${best.stageName} went best: ${place}.`, `You were in the mix ${e.top10s === 1 ? 'once' : `${e.top10s} times`}, and best in ${best.stageName}, ${place}.`]);
  return turn(n, [`It was a hard year. ${place} in ${best.stageName} was the best of it.`, `The top 10 stayed out of reach, with ${place} in ${best.stageName} as the closest.`, `A year to learn from. Your best was ${place}, in ${best.stageName}.`]);
}

/** Things that made this year different, the rarest first. */
function moments(career: CareerState, e: SeasonHistoryEntry, races: RaceResultRecord[]): string[] {
  const n = e.seasonNumber;
  const out: string[] = [];
  const team = getTeamById(e.teamId).shortName;
  const { rival, club } = career;
  if (races.some((r) => r.newTrophies?.some((t) => t.grade === 'gold'))) out.push(turn(n, ['There is new gold on your shelf.', 'One of the Big Five is yours, in gold.']));
  if (races.some((r) => r.newLegacy?.length)) out.push(turn(n, ['A goal you worked on for years is reached.', 'Something you began long ago is finished.']));
  if (rival?.duel?.seasonNumber === n && rival.duel.isWon !== undefined) {
    const him = formatSurname(rival.name);
    out.push(rival.duel.isWon ? turn(n, [`You won the duel with ${him}.`, `When it counted, you were in front of ${him}.`, `${him} had to follow you in the duel race.`]) : turn(n, [`The duel went to ${him} this time.`, `${him} was in front in the duel race.`, `You still have something to settle with ${him}.`]));
  }
  if (career.protege && races.some((r) => r.protege?.isBest)) {
    const name = talentOf(career.protege).name;
    out.push(turn(n, [`${name} had his best result yet, ${formatOrdinal(career.protege.best!)}.`, `${name} got further than ever: ${formatOrdinal(career.protege.best!)}.`]));
  }
  const lands = new Set(races.filter((r) => r.position <= 10).map((r) => terrainOf(r.stageName)));
  if (lands.size >= 3) out.push(turn(n, ['You were in the top 10 on every kind of road you raced.', 'Flat or steep, you were there.']));
  const wasBig = races.find((r) => r.isBigRace);
  if (wasBig) out.push(wasBig.position <= 3 ? turn(n, [`Your big race, ${wasBig.stageName}, gave you ${formatOrdinal(wasBig.position)}.`, `You had picked ${wasBig.stageName}, and were ${formatOrdinal(wasBig.position)}.`]) : turn(n, [`${wasBig.stageName}, your big race, ended in ${formatOrdinal(wasBig.position)}.`, `You had hoped for more than ${formatOrdinal(wasBig.position)} in ${wasBig.stageName}.`]));
  const years = yearsWith(career, e.teamId);
  if (years === 0 && career.seasonHistory.some((s) => s.teamId === e.teamId)) out.push(turn(n, [`You were back with ${team}.`, `Old friends again: this year you rode for ${team}, as you did before.`]));
  else if (years === 0 && career.seasonHistory.length > 0) out.push(turn(n, [`It was your first year with ${team}.`, `New colours, those of ${team}.`]));
  else if (years >= 2) out.push(turn(n, [`${team} have had you for ${years + 1} years now.`, `That makes ${years + 1} seasons in a row with ${team}.`]));
  if (club.youth.stage > 0) out.push(turn(n, ['Your youth team finished its season too.', 'Six young riders wore your name all year.']));
  const front = races.reduce((s, r) => s + (r.frontKm ?? 0), 0);
  if (front >= 3) out.push(turn(n, [`You rode ${Math.round(front)} km in front of the bunch.`, `${Math.round(front)} km of road in front of everyone else.`]));
  return out;
}

/** Up to four lines. Which moments are told also moves on with the seasons. */
export function seasonStory(career: CareerState, entry: SeasonHistoryEntry): string[] {
  const races = ofSeason(career);
  const all = moments(career, entry, races);
  // The two rarest always, and one more from the rest
  const rest = all.slice(2);
  return [opening(entry, races, career.seasonHistory[0]), ...all.slice(0, 2), ...(rest.length > 0 ? [rest[entry.seasonNumber % rest.length]] : [])].map(startLine);
}
