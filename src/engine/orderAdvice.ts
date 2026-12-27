import type { CoachObjective, LiveRiderSimState, RiderRole, TeamOrder, TeamTier } from '../types/game';
import { formatSurname as surname } from '../utils/format';
import { riderEnergyPct, shortReservePct, workingLegs } from './teamEnergy';

/**
 * The word from the team car on whether an order is worth giving now. It only looks at the race as it is: the gap and
 * how it moves, the road that is left, what the teammates have in their legs, who is up the road and who can sprint.
 * Pure; runs with the HUD, about once a second.
 */
export type AdviceKind = 'chase' | 'leadout' | 'move_up';

export interface OrderAdvice {
  kind: AdviceKind;
  screen: string;
  spoken: string;
  /** Said again only when this has changed. */
  verdict: string;
}

type AdviceRider = Pick<
  LiveRiderSimState,
  'name' | 'isPlayer' | 'isTeammate' | 'isStar' | 'isSpent' | 'finished' | 'isBreakawayRider' | 'distanceM' | 'groupLabel' | 'ratings' | 'staminaPct' | 'wPrimeJ' | 'wPrimeMaxJ'
>;

export interface AdvicePlace {
  kind: 'crosswind' | 'cobbles' | 'climb' | 'sprint';
  /** What the place is called, where it is not simply its kind. */
  word?: string;
  inM: number;
}

export interface OrderAdviceInput {
  nowSec: number;
  order: TeamOrder;
  role: RiderRole;
  tier: TeamTier;
  objectives: readonly CoachObjective[];
  riders: readonly AdviceRider[];
  playerM: number;
  leftM: number;
  /** In the bunch: not up the road, not on the way there and not dropped. */
  isInBunch: boolean;
  /** Nothing else on the screen, and no hard effort going on. */
  isQuiet: boolean;
  /** Something that cannot wait is on the screen. */
  isUrgent: boolean;
  /** Null while no break has been let go. */
  breakGapSec: number | null;
  /** Null in the first minute of a break. */
  closingSecPerKm: number | null;
  /** A race that ends in a bunch sprint. */
  isSprintFinish: boolean;
  /** Skills and bike on top of the player's own sprint, 1 without any. */
  sprintMult: number;
  linePlace: number;
  /** The next place on the road where being far back costs, null when none is near. */
  place: AdvicePlace | null;
  /** The mate who could bring the player up now. */
  escortName: string | null;
}

const listed = (names: string[]) => names.join(' and ');

/** Rating at which a rival of this level sprints like the player: their peaks are scaled from the player's own. */
const EVEN_SPRINT: Record<TeamTier, number> = { continental: 72, proteam: 71.5, worldtour: 77.5 };
const RATING_PER_SHARE = 45;

export function playerSprintRating(tier: TeamTier, sprintMult: number): number {
  return EVEN_SPRINT[tier] + (sprintMult - 1) * RATING_PER_SHARE;
}

/** The catch has to be made before the sprint is prepared. */
const CATCH_BY_M = 1000;
/** Below this rate the bunch needs no help from anybody, in s/km. */
const EASY_RATE = 2;
/** What two fresh men on the front bring back per km, on the flat and in the hills. */
const REACH_FLAT = 6.5;
const REACH_HILLS = 4;
const CLOSE_CALL = 1.35;
const CHASE_MIN_LEFT_M = 1800;
/** A man with less than this has nothing to bring to the front. */
const MIN_LEGS = 0.25;
const FASTER_BY = 1;
/** Closer to the player than this he counts as being in the same bunch. */
const SAME_BUNCH_M = 80;

const isOpen = (i: OrderAdviceInput, ...types: Array<CoachObjective['type']>) =>
  i.objectives.some((o) => types.includes(o.type) && !o.completed && !o.isSettled);

/** Riders whose race is their own result; the others work for the captain. */
const RIDES_FOR_HIMSELF: readonly RiderRole[] = ['leader', 'sprinter', 'free_role', 'puncheur', 'climber'];

const say = (kind: AdviceKind, verdict: string, screen: string, spoken: string): OrderAdvice => ({ kind, verdict, screen, spoken });

export function adviseChase(i: OrderAdviceInput): OrderAdvice | null {
  if (!i.isInBunch || i.order !== 'sit_in' || i.breakGapSec === null || i.closingSecPerKm === null || i.leftM < CHASE_MIN_LEFT_M) return null;
  const isAskedToCatch = isOpen(i, 'chase_breakaway');
  // Somebody whose job is up the road does not want the race brought back together
  if (!isAskedToCatch && (i.role === 'breakaway' || isOpen(i, 'breakaway_time', 'join_attack'))) return null;

  const mate = i.riders.find((r) => r.isTeammate && r.isBreakawayRider && !r.finished);
  if (mate) {
    if (isAskedToCatch) return null;
    const name = surname(mate.name);
    return say('chase', 'mate', `Let it go: ${name} is in front`, `Let it go. ${name} is in front for us.`);
  }

  const needed = i.breakGapSec / ((i.leftM - CATCH_BY_M) / 1000);
  // Far from the line, or with the bunch already on its way, the race takes care of itself
  if (needed < EASY_RATE || i.closingSecPerKm >= needed) return null;

  const crew = i.riders
    .filter((r) => r.isTeammate && !r.isStar && !r.isSpent && !r.finished && r.groupLabel !== 'Dropped')
    .map((r) => ({ name: surname(r.name), legs: workingLegs(riderEnergyPct(r)) }))
    .filter((m) => m.legs >= MIN_LEGS)
    .sort((a, b) => b.legs - a.legs)
    .slice(0, 2);
  if (crew.length === 0) return say('chase', 'no legs', 'No Chase now: nobody has the legs for it', 'We cannot chase now. Nobody has the legs for it.');

  const legs = crew.reduce((sum, m) => sum + m.legs, 0) / 2;
  const reach = (i.isSprintFinish ? REACH_FLAT : REACH_HILLS) * legs;
  const gap = Math.round(i.breakGapSec);
  if (needed > reach * CLOSE_CALL) {
    return say('chase', 'unlikely', `Chase: catch unlikely, ${gap} s with ${(i.leftM / 1000).toFixed(1)} km left`, `A chase will probably not catch them. ${gap} seconds is a lot from here.`);
  }
  const isLikely = needed <= reach;
  const chance = isLikely ? 'catch likely' : 'it will be close';
  const chanceSpoken = isLikely ? 'If we chase, we should catch them' : 'If we chase, it will be close';
  const faster = i.isSprintFinish ? fasterSprinter(i) : null;
  if (faster) {
    return say('chase', `${chance} ${faster.rival}`, `Chase: ${chance}, but ${faster.rival} is faster than ${faster.ours ?? 'you'}`, `${chanceSpoken}, but ${faster.rival} is faster than ${faster.ours ?? 'you'} in a sprint.`);
  }
  const names = listed(crew.map((m) => m.name));
  return say('chase', chance, `Chase: ${chance}, and it costs ${names}`, `${chanceSpoken}. It will cost us ${names}.`);
}

/** The best sprinter in the bunch, when he beats the man our team rides for. */
function fasterSprinter(i: OrderAdviceInput): { rival: string; ours: string | null } | null {
  const inBunch = i.riders.filter((r) => !r.isPlayer && !r.isBreakawayRider && !r.finished && !r.isSpent && Math.abs(r.distanceM - i.playerM) < SAME_BUNCH_M);
  const best = (list: AdviceRider[]) => list.reduce<AdviceRider | null>((a, b) => (a && a.ratings.sprint >= b.ratings.sprint ? a : b), null);
  const rival = best(inBunch.filter((r) => !r.isTeammate));
  if (!rival) return null;
  const captain = RIDES_FOR_HIMSELF.includes(i.role) ? null : best(inBunch.filter((r) => r.isTeammate && r.isStar));
  const ours = captain ? captain.ratings.sprint : playerSprintRating(i.tier, i.sprintMult);
  // A helper without a captain in the bunch has nobody to compare with
  if (!captain && !RIDES_FOR_HIMSELF.includes(i.role)) return null;
  return rival.ratings.sprint >= ours + FASTER_BY ? { rival: surname(rival.name), ours: captain ? surname(captain.name) : null } : null;
}

const LEADOUT_FROM_M = 1900;
const LEADOUT_TO_M = 1300;
const LEADOUT_REACH_M = 60;
const LEADOUT_MIN_RESERVE_PCT = 40;
const GETS_LEADOUT: readonly RiderRole[] = ['leader', 'sprinter', 'free_role'];

export function adviseLeadout(i: OrderAdviceInput): OrderAdvice | null {
  if (!i.isInBunch || i.order !== 'sit_in' || !i.isSprintFinish || i.leftM > LEADOUT_FROM_M || i.leftM < LEADOUT_TO_M || !GETS_LEADOUT.includes(i.role)) return null;
  const fresh = i.riders.filter(
    (r) => r.isTeammate && !r.isStar && !r.isSpent && !r.finished && !r.isBreakawayRider && Math.abs(r.distanceM - i.playerM) < LEADOUT_REACH_M && shortReservePct(r) > LEADOUT_MIN_RESERVE_PCT
  );
  if (fresh.length >= 2) {
    const who = fresh.length === 2 ? listed(fresh.map((r) => surname(r.name))) : `${fresh.length} fresh men`;
    return say('leadout', 'go', `Leadout: now is the time, ${who} are close`, `This is the moment for the train. ${who} are close to you.`);
  }
  return fresh.length === 1
    ? say('leadout', 'thin', `No Leadout: only ${surname(fresh[0].name)} is fresh and close. Find a wheel`, `Forget the train. Only ${surname(fresh[0].name)} is close enough. Find a good wheel.`)
    : say('leadout', 'none', 'No Leadout: nobody fresh is close. Find a wheel', 'Forget the train. Nobody fresh is close. Find a good wheel.');
}

/** Further back than this it is worth using a teammate. */
const SAFE_PLACE: Record<AdvicePlace['kind'], number> = { crosswind: 12, cobbles: 10, climb: 15, sprint: 12 };
/** In time to get there, and before the place itself has its own cue. */
export const PLACE_WINDOW_M: Record<AdvicePlace['kind'], readonly [number, number]> = {
  crosswind: [420, 900],
  cobbles: [270, 700],
  climb: [370, 800],
  sprint: [620, 1100],
};
const PLACE_TEXT: Record<AdvicePlace['kind'], string> = { crosswind: 'crosswind', cobbles: 'cobbles', climb: 'climb', sprint: 'sprint' };

export function adviseMoveUp(i: OrderAdviceInput): OrderAdvice | null {
  if (!i.isInBunch || i.order !== 'sit_in' || !i.place || !i.escortName || i.linePlace <= SAFE_PLACE[i.place.kind]) return null;
  // A helper is there for the others, and only asks for help himself where the bunch breaks up
  if (!RIDES_FOR_HIMSELF.includes(i.role) && (i.place.kind === 'climb' || i.place.kind === 'sprint')) return null;
  const [toM, fromM] = PLACE_WINDOW_M[i.place.kind];
  if (i.place.inM < toM || i.place.inM > fromM) return null;
  const m = Math.round(i.place.inM / 50) * 50;
  const what = i.place.word ?? PLACE_TEXT[i.place.kind];
  return say('move_up', `${what} ${Math.round((i.playerM + i.place.inM) / 100)}`, `Move up: ${what} in ${m} m, ${i.escortName} can take you`, `You are too far back for the ${what}. ${i.escortName} can bring you up.`);
}

/** Places in the bunch say nothing before the field has found its order. */
const FROM_SEC = 30;
/** Two pieces of advice are at least this far apart. */
const SPACING_SEC = 75;
/** The lead-out has its one moment, so it only waits for the last words to sink in. */
const LEADOUT_SPACING_SEC = 25;
/** The gap changes all day; more words than this about it are noise. */
const MAX_CHASE = 3;

/** Decides when the advice is worth saying: once per situation, never on top of something else. */
export class OrderAdvisor {
  private lastSec = -Infinity;
  private readonly said = new Set<string>();
  private chaseVerdict: string | null = null;
  private chaseCount = 0;

  update(i: OrderAdviceInput): OrderAdvice | null {
    if (i.breakGapSec === null) this.chaseVerdict = null;
    const sinceSec = i.nowSec - this.lastSec;
    if (i.isUrgent || sinceSec < LEADOUT_SPACING_SEC) return null;
    const leadout = this.said.has('leadout') ? null : adviseLeadout(i);
    if (leadout) {
      this.said.add('leadout');
      return this.give(leadout, i.nowSec);
    }
    if (!i.isQuiet || i.nowSec < FROM_SEC || sinceSec < SPACING_SEC) return null;
    const moveUp = adviseMoveUp(i);
    if (moveUp && !this.said.has(moveUp.verdict)) {
      this.said.add(moveUp.verdict);
      return this.give(moveUp, i.nowSec);
    }
    const chase = this.chaseCount < MAX_CHASE ? adviseChase(i) : null;
    if (chase && chase.verdict !== this.chaseVerdict) {
      this.chaseVerdict = chase.verdict;
      this.chaseCount++;
      return this.give(chase, i.nowSec);
    }
    return null;
  }

  private give(advice: OrderAdvice, nowSec: number): OrderAdvice {
    this.lastSec = nowSec;
    return advice;
  }
}
