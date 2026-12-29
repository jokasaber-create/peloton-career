import { raceNameToday } from '../data/retiredRaces';
import { CareerState, LastEdition, RaceRecord, RaceResultRecord } from '../types/game';

type Records = CareerState['raceRecords'];

/** Files one finished race. The winner is null when it is not known, as in results from older saves. */
export function fileRace(records: Records, name: string, position: number, year: number, winner: string | null, last?: LastEdition, isDefended = false): Records {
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
      ...(last && { last }),
      ...((old?.defended || isDefended) && { defended: [...(old?.defended ?? []), ...(isDefended ? [year] : [])] }),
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
      ...(last.last && { last: last.last }),
      ...((r.defended || other.defended) && { defended: [...(other.defended ?? []), ...(r.defended ?? [])].sort() }),
    };
  }
  return out;
}
