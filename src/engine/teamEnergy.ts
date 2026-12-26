import { LiveRiderSimState, TeamOrder } from '../types/game';

/** Share of the energy number that comes from the long reserve; the rest is the short, fast-refilling one. */
const LONG_RESERVE_SHARE = 0.7;
/** Part of all long-reserve work that no amount of sitting in brings back during the race. */
const PERMANENT_COST = 0.6;
/** Working in the wind for others costs this much more than the watts alone. */
export const CHASE_DUTY_COST = 3;
export const LEADOUT_DUTY_COST = 1.4;
/** Pacing one man back through the wind, as nobody relieves him. */
const HELPER_DUTY_COST = 1.7;
/** Race length that cost belongs to: a road race on the long setting. */
const HELPER_RACE_M = 13000;

/** A short race packs the same day into less road, so there a pull takes more out of him and is over sooner. */
export function helperDutyCost(raceM: number): number {
  return HELPER_DUTY_COST * Math.max(0.5, Math.min(2.5, HELPER_RACE_M / Math.max(1, raceM)));
}
const SPENT_BELOW_PCT = 20;
const TIRED_BELOW_PCT = 48;
const RECOVERED_ABOVE_PCT = 32;

/** What an AI rider has left, 0-100. The same number drives the team panel and how well he can work. */
export function riderEnergyPct(r: Pick<LiveRiderSimState, 'staminaPct' | 'wPrimeJ' | 'wPrimeMaxJ'>): number {
  const short = Math.max(0, Math.min(1, r.wPrimeJ / Math.max(1, r.wPrimeMaxJ))) * 100;
  return LONG_RESERVE_SHARE * r.staminaPct + (1 - LONG_RESERVE_SHARE) * short;
}

/** 1 for a rider with good legs, falling to 0 for an empty one. */
export function workingLegs(energyPct: number): number {
  return Math.max(0, Math.min(1, (energyPct - 20) / 60));
}

/** A lead-out is flat out, so it suffers sooner: full strength above 80, nothing left to give below 50. */
export function leadoutLegs(energyPct: number): number {
  return Math.max(0, Math.min(1, (energyPct - 48) / 34));
}

/** The short, anaerobic reserve in percent: what a lead-out, an attack or a hard pull is paid with. */
export function shortReservePct(r: Pick<LiveRiderSimState, 'wPrimeJ' | 'wPrimeMaxJ'>): number {
  return Math.max(0, Math.min(1, r.wPrimeJ / Math.max(1, r.wPrimeMaxJ))) * 100;
}

/** Legs for the last kick: a good long reserve does not help a man who has emptied the short one. */
export function kickLegs(r: Pick<LiveRiderSimState, 'staminaPct' | 'wPrimeJ' | 'wPrimeMaxJ'>): number {
  return leadoutLegs(riderEnergyPct(r)) * Math.min(1, 0.2 + shortReservePct(r) / 70);
}

/** Call after the reserve was stepped from `beforePct`: adds the cost of duty and caps the later recovery. */
export function settleReserve(r: LiveRiderSimState, beforePct: number, dutyCost: number) {
  let cap = r.staminaCapPct ?? 100;
  const spent = beforePct - r.staminaPct;
  if (spent > 0) {
    const cost = spent * dutyCost;
    r.staminaPct = Math.max(0, beforePct - cost);
    cap -= cost * PERMANENT_COST;
  }
  r.staminaCapPct = cap;
  if (r.staminaPct > cap) r.staminaPct = Math.max(0, cap);
  const energy = riderEnergyPct(r);
  if (energy < SPENT_BELOW_PCT) r.isSpent = true;
  else if (energy > RECOVERED_ABOVE_PCT) r.isSpent = false;
}

export type EnergyState = 'FRESH' | 'OK' | 'TIRED' | 'EMPTY';

export function energyState(pct: number): EnergyState {
  if (pct >= 75) return 'FRESH';
  if (pct >= TIRED_BELOW_PCT) return 'OK';
  if (pct >= SPENT_BELOW_PCT) return 'TIRED';
  return 'EMPTY';
}

export type TeammateJob =
  | 'FINISHED' | 'IN BREAK' | 'DROPPED' | 'BEHIND' | 'ATTACKING' | 'PULLING' | 'IN LINE'
  | 'LEADOUT' | 'DONE' | 'HELPING YOU' | 'BRINGS YOU UP' | 'SPRINT' | 'RESTING' | 'SITTING IN';

export function teammateJob(r: LiveRiderSimState, order: TeamOrder, isEscort = false): TeammateJob {
  if (r.finished) return 'FINISHED';
  if (r.leadoutPeelSide !== undefined) return 'DONE';
  if (r.isBreakawayRider) return 'IN BREAK';
  if (r.isHelpingPlayer) return 'HELPING YOU';
  if (isEscort) return 'BRINGS YOU UP';
  // Behind with good legs is a choice or bad luck, not a man who has cracked
  if (r.groupLabel === 'Dropped') return riderEnergyPct(r) >= TIRED_BELOW_PCT ? 'BEHIND' : 'DROPPED';
  if (r.isChasePulling) return 'PULLING';
  if (r.aiIntent === 'sprint') return order === 'leadout' && !r.isStar ? 'LEADOUT' : 'SPRINT';
  if (r.aiIntent === 'attack') return 'ATTACKING';
  if (order === 'chase' && r.aiIntent === 'chase') return 'IN LINE';
  if (order === 'leadout' && r.aiIntent === 'leadout' && !r.isSpent && !r.isStar) return 'LEADOUT';
  return r.isSpent ? 'RESTING' : 'SITTING IN';
}
