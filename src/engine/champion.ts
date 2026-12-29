import { getSeasonCalendar } from '../data/seasonCalendar';
import { RIDERS_2026 } from '../data/teamsAndRiders';
import { CareerState, LastEdition, LiveRiderSimState, RaceRecord, RaceResultEntry, StageDefinition, TourRecord, WinWay } from '../types/game';
import { formatOrdinal, formatSeconds, formatSurname, wholeGapSec } from '../utils/format';
import { careerCalendar } from './seasonRaces';

/** The winner of a race comes back as champion, with number 1, the next time it is on the calendar. */
export interface Champion {
  riderId: string;
  name: string;
  year: number;
  /** The Tour has one champion for all its stages. */
  of: 'race' | 'tour';
}

type Rider = Pick<CareerState, 'riderName' | 'raceRecords' | 'tourRecord' | 'seasonNumber' | 'seasonTier' | 'calendarVariant' | 'seasonRaces' | 'calendarIndex'>;
type Race = Pick<StageDefinition, 'id' | 'name' | 'isTourStage'>;

const yearOf = (career: Pick<CareerState, 'seasonNumber'>) => 2025 + career.seasonNumber;

/** Races take turns over several years, and a rider who spent a year at another level has missed what was held there. */
function wasHeldSince(career: Rider, race: Race, year: number): boolean {
  for (let back = 1; yearOf(career) - back > year && back <= career.calendarVariant; back++)
    if (getSeasonCalendar(career.seasonTier, career.calendarVariant - back).some((e) => e.name === race.name)) return true;
  return false;
}

/** Who won last time. Records from before the winner was kept in full have only his name. */
function winnerOf(career: Rider, r: RaceRecord): { riderId: string; name: string } | null {
  if (r.last) return { riderId: r.last.winnerId, name: r.last.winnerId === 'player' ? career.riderName : r.lastWinner ?? '' };
  if (r.best === 1 && r.bestYear === r.lastYear) return { riderId: 'player', name: career.riderName };
  const rider = r.lastWinner && RIDERS_2026.find((x) => x.name === r.lastWinner);
  return rider ? { riderId: rider.id, name: rider.name } : null;
}

/** Who won the last Tour. Older records know it only when it was the player. */
export function tourChampion(r: TourRecord | null): NonNullable<TourRecord['champion']> | null {
  return r?.champion ?? (r?.best === 1 ? { riderId: 'player', name: '', year: r.bestYear } : null);
}

/** The defending champion of a race on this season's calendar, or null when it has none that anyone knows of. */
export function defendingChampion(career: Rider, race: Race): Champion | null {
  if (!careerCalendar(career).some((e) => e.id === race.id && e.name === race.name)) return null;
  if (race.isTourStage) {
    const c = tourChampion(career.tourRecord);
    return c && c.year === yearOf(career) - 1 ? { ...c, name: c.riderId === 'player' ? career.riderName : c.name, of: 'tour' } : null;
  }
  const r = career.raceRecords[race.name];
  const winner = r && r.lastYear < yearOf(career) && !wasHeldSince(career, race, r.lastYear) ? winnerOf(career, r) : null;
  return winner && { ...winner, year: r.lastYear, of: 'race' };
}

/** Number 1 goes to the champion. Whoever had it gets his, or the one after the last when nobody defends. */
export function dealRaceNumbers(riders: LiveRiderSimState[], championId: string | undefined): void {
  const champion = riders.find((r) => r.id === championId);
  const first = riders.find((r) => r.bibNumber === 1);
  if (!first || first === champion) return;
  first.raceNumber = champion?.bibNumber ?? riders.length + 1;
  if (champion) champion.raceNumber = 1;
}

const isLevel = (r: RaceRecord) => r.last!.gapSec < 1;

/** A surname at the start of a sentence: "Van der Poel". */
const surnameFirst = (name: string) => formatSurname(name).replace(/^./, (l) => l.toUpperCase());

/** The last time the player rode this race, in one sentence. */
function lastTime(r: RaceRecord, isLatest: boolean): string {
  const when = isLatest ? `in ${r.lastYear}` : `in ${r.lastYear}, when you last rode it`;
  if (!r.last) {
    if (r.best === 1 && r.bestYear === r.lastYear) return `You won this race ${when}.`;
    return r.lastWinner ? `${r.lastWinner} won this race ${when}.` : `You last rode this race in ${r.lastYear}.`;
  }
  const { winnerId, runnerUp, gapSec, way, place } = r.last;
  const how = way === 'bunch' ? ' in a bunch sprint' : way === 'climb' ? ' on the climb to the line' : '';
  const by = (other: string) => (isLevel(r) ? `, just ahead of ${other}` : `, ${formatSeconds(gapSec)} ahead of ${other}`);
  if (winnerId === 'player') return `You won this race ${when}${how}${runnerUp ? by(runnerUp) : ''}.`;
  return place === 2 ? `${r.lastWinner} won this race ${when}${how}${by('you')}.` : `${r.lastWinner} won this race ${when}${how}, and you were ${formatOrdinal(place)}.`;
}

/**
 * What the player did here before, in one or two sentences, or null the first time. The champion is named with his
 * number. `starterIds` tells whether he is there at all; without it nothing is said about that.
 */
export function editionMemory(career: Rider, race: Race, starterIds?: ReadonlySet<string>): string | null {
  const r = career.raceRecords[race.name];
  const champion = defendingChampion(career, race);
  const isTour = champion?.of === 'tour';
  const lines: string[] = [];
  if (r) lines.push(lastTime(r, !wasHeldSince(career, race, r.lastYear)));
  if (champion?.riderId === 'player') lines.push(isTour ? `You won the Tour in ${champion.year} and start with number 1.` : 'You start with number 1.');
  else if (champion && starterIds && !starterIds.has(champion.riderId)) {
    if (!isTour) lines.push(`${surnameFirst(champion.name)} is not at the start this time.`);
  } else if (champion) lines.push(isTour ? `${champion.name} won the Tour in ${champion.year} and starts with number 1.` : `${surnameFirst(champion.name)} is back with number 1.`);
  if (r && lines.length < 2 && r.best < (r.last?.place ?? Infinity) && r.bestYear !== r.lastYear) lines.push(`Your best here is ${formatOrdinal(r.best)}, in ${r.bestYear}.`);
  return lines.length > 0 ? lines.join(' ') : null;
}

/** The winner and what is worth knowing about how he did it. */
export function editionOf(results: Pick<RaceResultEntry, 'riderId' | 'isPlayer' | 'name' | 'position' | 'timeSec'>[], way?: WinWay): LastEdition | undefined {
  const [first, second] = [1, 2].map((p) => results.find((x) => x.position === p));
  const player = results.find((x) => x.isPlayer);
  if (!first || !player) return undefined;
  return { winnerId: first.isPlayer ? 'player' : first.riderId, runnerUp: second?.name ?? null, gapSec: second ? wholeGapSec(second.timeSec, first.timeSec) : 0, way, place: player.position };
}
