import { CareerState } from '../types/game';

/** What a big name is worth once the top level is reached. A rank is never lost, since reputation never falls. */
export interface Rank {
  name: string;
  /** The same in the middle of a sentence. */
  as: string;
  from: number;
  /** On top of every race fee in a new contract. */
  fee: number;
  gives: string;
}

export const RANKS: Rank[] = [
  { name: 'Known rider', as: 'a known rider', from: 600, fee: 1.05, gives: 'Race fees in new contracts are 5% higher.' },
  { name: 'Star', as: 'a star', from: 1300, fee: 1.1, gives: 'Fees 10% higher. Teams without a captain let you lead if you ask.' },
  { name: 'Captain of the bunch', as: 'the captain of the bunch', from: 2300, fee: 1.15, gives: 'Fees 15% higher. Teammates train your way: every race starts as if you had a team day.' },
  { name: 'Legend', as: 'a legend', from: 4000, fee: 1.2, gives: 'Fees 20% higher. A new manager trusts you from the start, and more of the crowd is there for you.' },
  { name: 'One of the greats', as: 'one of the greats', from: 6500, fee: 1.25, gives: 'Fees 25% higher. Teams pay for your winter camp.' },
];

type Named = Pick<CareerState, 'reputation'>;

/** How many ranks he has: 0 is none, then 1 for the first. */
export const rankLevel = (career: Named): number => RANKS.filter((r) => career.reputation >= r.from).length;
export const rankOf = (career: Named): Rank | null => RANKS[rankLevel(career) - 1] ?? null;
export const nextRank = (career: Named): Rank | null => RANKS[rankLevel(career)] ?? null;

const has = (level: number) => (career: Named) => rankLevel(career) >= level;
export const leadsOnRequest = has(2);
export const hasDrilledMates = has(3);
export const isTrustedAtOnce = has(4);
export const hasFreeCamp = has(5);

export const rankFee = (career: Named) => rankOf(career)?.fee ?? 1;

/** From the rank he has to the next one. */
export function rankProgress(career: Named): { next: Rank; pct: number } | null {
  const next = nextRank(career);
  return next && { next, pct: Math.min(100, Math.round((career.reputation / next.from) * 100)) };
}
