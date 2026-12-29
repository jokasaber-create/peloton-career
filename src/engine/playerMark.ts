import { LiveRiderSimState } from '../types/game';
import { MOVE_NONE, RaceDirector, say, surname } from './raceDirector';

/**
 * What the others have seen of the player today. A strong attack, or a climb he tops alone in front, and one team puts
 * a man on him by name: he answers the next jumps, and the bunch leaves such a move less room.
 */
export interface PlayerMark {
  /** 0 nobody cares, 1 everybody has seen it. From `MARKED_FROM` on he is a marked man. */
  weight: number;
  /** The man who has been told to follow him, -1 for none, and his team. */
  man: number;
  team: string | null;
  /** He is up the road by his own attack, and that has been counted. */
  isOwnMove: boolean;
  isMoveSeen: boolean;
  /** Climbs that have been read. */
  climbsSeen: number;
  quietSec: number;
  /** Attacks by companions in a break who were tired of a passenger. After the second they stop working until he takes a turn. */
  fedUpAttacks: number;
  isStrike: boolean;
  /** He won this race last time, and the others remember. */
  champion: 'race' | 'tour' | null;
}

export const createPlayerMark = (): PlayerMark => ({ weight: 0, man: -1, team: null, isOwnMove: false, isMoveSeen: false, climbsSeen: 0, quietSec: 0, fedUpAttacks: 0, isStrike: false, champion: null });

const MARKED_FROM = 0.5;
/** An attack counts once it is this far clear of the bunch, a climb with this much air behind him at the top. */
const STRONG_MOVE_M = 30;
const STRONG_MOVE = 0.6;
const TOP_ALONE_M = 10;
const TOP_ALONE = 0.5;
/** Back in the bunch for this long before anybody is put on him. */
const QUIET_SEC = 8;
/** No more words about it this close to the line. */
const LATEST_M = 2000;
const NEAR_M = 25;
/** A defending champion is a marked man from the start. Nobody is put on him before the race has found its shape. */
const CHAMPION_FROM_SEC = 60;

export function defendTitle(m: PlayerMark, title: 'race' | 'tour'): void {
  m.champion = title;
  m.weight = MARKED_FROM;
}

export const isMarked = (m: PlayerMark) => m.man >= 0;

function canMark(d: RaceDirector, r: LiveRiderSimState, i: number, playerM: number): boolean {
  return !r.isPlayer && !r.isTeammate && !r.finished && !r.isSpent && !r.isBreakawayRider && d.move[i] === MOVE_NONE && !d.day.isShed[i] && Math.abs(r.distanceM - playerM) < NEAR_M * 2;
}

/** The man on the player's wheel when he jumps: the one who was named, or a team mate of his who is nearer. */
export function markerNear(d: RaceDirector, riders: LiveRiderSimState[], player: LiveRiderSimState): number {
  const { man, team } = d.mark;
  if (man < 0) return -1;
  let best = -1;
  let bestM = NEAR_M;
  for (let i = 0; i < riders.length; i++) {
    if (riders[i].teamId !== team || !canMark(d, riders[i], i, player.distanceM)) continue;
    const m = Math.abs(riders[i].distanceM - player.distanceM) - (i === man ? 10 : 0);
    if (m < bestM) {
      bestM = m;
      best = i;
    }
  }
  return best;
}

function isLeading(riders: LiveRiderSimState[], player: LiveRiderSimState): boolean {
  for (let i = 0; i < riders.length; i++) if (riders[i].distanceM > player.distanceM) return false;
  return true;
}

export function stepPlayerMark(d: RaceDirector, riders: LiveRiderSimState[], player: LiveRiderSimState, nowSec: number, dtSec: number, toGoM: number): void {
  const m = d.mark;
  const isAway = d.playerInBreak || d.isPlayerMove || d.playerInMove;
  if (!isAway) m.isOwnMove = m.isMoveSeen = false;
  // His own attack, or a move of others that he leads
  else if (!m.isMoveSeen && (d.isPlayerMove || (player.distanceM - d.bunchFrontM > STRONG_MOVE_M && isLeading(riders, player)))) m.isOwnMove = true;
  if (m.isOwnMove && !m.isMoveSeen && player.distanceM - d.bunchFrontM > STRONG_MOVE_M) {
    m.isMoveSeen = true;
    m.weight = Math.min(1, m.weight + STRONG_MOVE);
  }
  const top = d.climbs[m.climbsSeen];
  if (top && player.distanceM > top.endM) {
    m.climbsSeen++;
    let nextM = Infinity;
    for (const r of riders) if (!r.isPlayer && !r.finished) nextM = Math.min(nextM, player.distanceM - r.distanceM);
    if (nextM > TOP_ALONE_M) m.weight = Math.min(1, m.weight + TOP_ALONE);
  }
  m.quietSec = isAway ? 0 : m.quietSec + dtSec;
  if (m.man >= 0 || m.weight < MARKED_FROM || m.quietSec < QUIET_SEC || toGoM < LATEST_M || (m.champion && nowSec < CHAMPION_FROM_SEC)) return;
  let best = -1;
  let bestScore = -Infinity;
  for (let i = 0; i < riders.length; i++) {
    const r = riders[i];
    if (!canMark(d, r, i, player.distanceM)) continue;
    const { wish } = d.plans[d.teamIds.indexOf(r.teamId)];
    const skill = d.isFlat ? r.ratings.flat : (r.ratings.mountain + r.ratings.hills) / 2;
    // Teams that ride for the finish have most to lose, and the rival wants the job himself
    const score = skill + (wish === 'finish' ? 6 : 0) + (i === d.rivalIdx ? 15 : 0) - (r.role === 'sprinter' ? 20 : 0);
    if (score > bestScore) {
      bestScore = score;
      best = i;
    }
  }
  if (best < 0) return;
  m.man = best;
  m.team = riders[best].teamId;
  say(d, nowSec, `${m.champion === 'race' ? 'You won here last time' : m.champion === 'tour' ? 'You won the last Tour' : 'They have seen how strong you are'}. ${surname(riders[best].name)} (${riders[best].teamCode}) is told to follow you`, true);
}
