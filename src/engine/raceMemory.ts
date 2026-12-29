import { raceNameToday } from '../data/retiredRaces';
import { CareerState, RaceRecord, RaceResultRecord } from '../types/game';
import { formatOrdinal } from '../utils/format';

type Records = CareerState['raceRecords'];

/** Files one finished race. The winner is null when it is not known, as in results from older saves. */
export function fileRace(records: Records, name: string, position: number, year: number, winner: string | null): Records {
  const old: RaceRecord | undefined = records[name];
  const isBest = !old || position <= old.best;
  return {
    ...records,
    [name]: {
      starts: (old?.starts ?? 0) + 1,
      wins: (old?.wins ?? 0) + (position === 1 ? 1 : 0),
      best: isBest ? position : old.best,
      bestYear: isBest ? year : old.bestYear,
      lastWinner: winner,
      lastYear: year,
    },
  };
}

/** Race records for a save from before they were kept. `history` is newest first. */
export function recordsFromHistory(history: RaceResultRecord[]): Records {
  return [...history].reverse().reduce<Records>((all, h) => fileRace(all, h.stageName, h.position, 2025 + (h.seasonNumber ?? 1), null), {});
}

/** Brings the records of a race that was respelled together under its name of today. */
export function renameRecords(records: Records): Records {
  const out: Records = {};
  for (const [oldName, r] of Object.entries(records)) {
    const name = raceNameToday(oldName);
    const other = out[name];
    if (!other) {
      out[name] = r;
      continue;
    }
    const best = r.best < other.best || (r.best === other.best && r.bestYear > other.bestYear) ? r : other;
    const last = r.lastYear > other.lastYear ? r : other;
    out[name] = {
      starts: r.starts + other.starts, wins: r.wins + other.wins, best: best.best, bestYear: best.bestYear, lastWinner: last.lastWinner, lastYear: last.lastYear,
    };
  }
  return out;
}

/** What the player did here before, in one line, or null the first time. */
export function raceMemory(career: Pick<CareerState, 'raceRecords'>, name: string): string | null {
  const r = career.raceRecords[name];
  if (!r) return null;
  if (r.best === 1 && r.bestYear === r.lastYear) return `You won this race in ${r.bestYear}. Defend it.`;
  const before = r.best === 1 ? `You won this race in ${r.bestYear}.` : `Your best here: ${formatOrdinal(r.best)} in ${r.bestYear}.`;
  return r.lastWinner ? `${before} ${r.lastWinner} won last time.` : before;
}
