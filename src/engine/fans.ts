import { CareerState } from '../types/game';
import { FAN_GEAR, FanGearId, STYLE_ITEMS, StyleItem, StyleSlot } from '../data/style';
import { getTeamById } from '../data/teamsAndRiders';
import { getChallenge } from './challenges';
import { isTrustedAtOnce } from './standing';

type Known = Pick<CareerState, 'reputation' | 'wins' | 'podiums' | 'totals'> & { club?: Pick<CareerState['club'], 'fanDays' | 'youth'> };

/** A legend draws more than the usual share of the crowd. */
const LEGEND_SHARE = 0.5;
export const FAN_DAY_FANS = 900;
const YOUTH_FANS = 600;

/** Share of the crowd that is there for him, and the most it can be. */
const FIRST_SHARE = 0.015;
const FANS_FOR_ALL = 60000;
const mostOfCrowd = (c: Pick<CareerState, 'reputation'>) => (isTrustedAtOnce(c) ? LEGEND_SHARE : 0.4);
/** More fans than this change nothing along the road. */
export const isRoadFull = (c: Known): boolean => FIRST_SHARE + countFans(c) / FANS_FOR_ALL >= mostOfCrowd(c);

/** Everyone who turns up for the rider. Grows with the name he makes, never falls. */
export function countFans(c: Known): number {
  return Math.round(40 + c.reputation * 14 + c.wins * 160 + c.podiums * 60 + c.totals.frontKm * 12 + (c.club ? c.club.fanDays * FAN_DAY_FANS + c.club.youth.stage * YOUTH_FANS : 0));
}

export interface FanSupport {
  /** What goes on signs, flags and the road. */
  name: string;
  /** Share of the spectators who are there for the rider, 0 to 0.5. */
  share: number;
  shirt: string;
  accent: string;
  gear: FanGearId[];
}

export function fanSupport(c: Known & Pick<CareerState, 'riderName' | 'teamId' | 'fanGear'>): FanSupport {
  const words = c.riderName.trim().split(/\s+/);
  const { kit } = getTeamById(c.teamId);
  return {
    name: words[words.length - 1].toUpperCase().slice(0, 14),
    share: Math.min(mostOfCrowd(c), FIRST_SHARE + countFans(c) / FANS_FOR_ALL),
    shirt: kit.primary,
    accent: kit.accent,
    gear: c.fanGear,
  };
}

export function buyFanGear(career: CareerState, id: FanGearId): CareerState {
  const gear = FAN_GEAR.find((g) => g.id === id);
  if (!gear || career.fanGear.includes(id) || career.cash < gear.price || countFans(career) < gear.fans) return career;
  return { ...career, cash: career.cash - gear.price, fanGear: [...career.fanGear, id], savingFor: career.savingFor?.id === id ? null : career.savingFor };
}

export const styleKey = (i: Pick<StyleItem, 'slot' | 'id'>) => `${i.slot}:${i.id}`;

export const ownsStyle = (career: Pick<CareerState, 'ownedStyle'>, i: StyleItem) => i.price === 0 || career.ownedStyle.includes(styleKey(i));

/** What still stands between the rider and the item, or null when it is for sale. */
export function styleLock(career: Pick<CareerState, 'challenges'>, i: StyleItem): string | null {
  if (!i.needs || (career.challenges[i.needs.challenge] ?? 0) >= i.needs.level) return null;
  const def = getChallenge(i.needs.challenge);
  return def.task(def.levels[i.needs.level - 1]);
}

/** Buys the item if needed and puts it on. */
export function wearStyle(career: CareerState, slot: StyleSlot, id: string): CareerState {
  const i = STYLE_ITEMS.find((x) => x.slot === slot && x.id === id);
  if (!i) return career;
  const style = { ...career.style, [slot]: id };
  if (ownsStyle(career, i)) return { ...career, style };
  if (styleLock(career, i) || career.cash < i.price) return career;
  return { ...career, cash: career.cash - i.price, ownedStyle: [...career.ownedStyle, styleKey(i)], style };
}

/** Items that a challenge level has just put on sale. */
export function newInShop(steps: { id: string; level: number }[]): StyleItem[] {
  return STYLE_ITEMS.filter((i) => i.needs && steps.some((s) => s.id === i.needs!.challenge && s.level === i.needs!.level));
}
