import { CareerState, EquipmentItem } from '../types/game';
import { formatOrdinal } from '../utils/format';

/** The one thing a team gives that others do not. Game attributes only. */
export type PerkId = 'drilled' | 'scouts' | 'workshop' | 'trainers' | 'time' | 'budget';

const PERK_OF: Record<string, PerkId> = {
  coloquick: 'drilled', 'lotto-dev': 'drilled', 'rembe-radnet': 'scouts', 'bhs-bornholm': 'workshop', 'give-steel': 'workshop',
  'visma-dev': 'trainers', 'coop-repsol': 'time', 'groupama-conti': 'budget', 'airtox-carl-ras': 'budget',
  'unibet-rose': 'drilled', 'flanders-baloise': 'scouts', q365: 'workshop', tudor: 'trainers', totalenergies: 'time', cofidis: 'budget',
  'lidl-trek': 'drilled', soudal: 'drilled', alpecin: 'scouts', 'redbull-bora': 'workshop', visma: 'trainers', ineos: 'trainers', unox: 'time', uae: 'budget',
};

export const WORKSHOP_PRICE = 0.8;
export const TRAINERS_GAIN = 1.5;
export const BUDGET_FEE = 1.35;

export const PERK_TEXT: Record<PerkId, { short: string; text: string }> = {
  drilled: { short: 'Teammates ready for every race', text: 'A drilled team. Your teammates start every race fresher, without spending a day on it.' },
  scouts: { short: 'You know what to expect', text: 'Scouts drive every course for you, so you know what kind of race to expect.' },
  workshop: { short: 'Parts 20% cheaper', text: 'Own workshop. Parts cost 20% less.' },
  trainers: { short: 'Skills 50% faster on Free Rides', text: 'Good trainers. On Free Rides you learn 50% more towards a skill and earn skill points 50% faster.' },
  time: { short: 'One more day to prepare', text: 'A quieter calendar. One more day to prepare for every road race.' },
  budget: { short: 'Fees 35% higher, included', text: 'Big budget. Race fees are 35% higher.' },
};

export const perkOf = (teamId: string | null | undefined): PerkId | null => (teamId ? PERK_OF[teamId] ?? null : null);

export const hasPerk = (career: Partial<Pick<CareerState, 'teamId'>>, perk: PerkId) => perkOf(career.teamId) === perk;

/** Parts only. Paint and style cost the same everywhere. */
export const partPrice = (career: Pick<CareerState, 'teamId'>, item: Pick<EquipmentItem, 'price'>): number =>
  hasPerk(career, 'workshop') ? Math.round((item.price * WORKSHOP_PRICE) / 10) * 10 : item.price;

/** Seasons in a row with this team, up to the last one finished. */
export function yearsWith(career: Pick<CareerState, 'seasonHistory'>, teamId: string): number {
  const other = career.seasonHistory.findIndex((s) => s.teamId !== teamId);
  return other < 0 ? career.seasonHistory.length : other;
}

/** From the third season in a row a rider may lead whatever his reputation. */
export const LOYAL_YEARS = 2;

const ORDINALS = ['First', 'Second', 'Third', 'Fourth', 'Fifth', 'Sixth', 'Seventh', 'Eighth', 'Ninth', 'Tenth'];

export function loyaltyText(career: Pick<CareerState, 'seasonHistory'>, teamId: string): string | null {
  const years = yearsWith(career, teamId);
  return years >= LOYAL_YEARS ? `${ORDINALS[years] ?? formatOrdinal(years + 1)} season together. They trust you to lead if you ask.` : null;
}
