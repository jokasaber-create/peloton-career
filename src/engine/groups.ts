import { LiveRiderSimState } from '../types/game';

/** A hole this long in the line of riders makes two groups of it. */
export const GROUP_SPLIT_M = 18;

/** Seconds from one rider to another who is behind him. */
export type GapReader = (ahead: LiveRiderSimState, behind: LiveRiderSimState) => number;

/** From metres and speed, for a road without passage times. */
const roadGapSec: GapReader = (ahead, behind) => (ahead.distanceM - behind.distanceM) / Math.max(4, behind.speedMs);

/** The clock of the race: how long after one another they pass the same point. Every gap on a race screen is read with this one. */
export const raceGapSec: GapReader = (ahead, behind) => Math.max(0, behind.gapToLeaderSec - ahead.gapToLeaderSec);

export interface PlayerGroups {
  /** 1 for the group at the front of the race. */
  groupNumber: number;
  groupCount: number;
  groupSize: number;
  /** Where the first rider of the player's group is on the road. */
  headM: number;
  /** Riders in the group at the front of the race. */
  frontSize: number;
  /** Metres to the next rider up the road in the same group, 0 when the player leads it. */
  wheelGapM: number;
  /** Metres to the first rider of the player's own group, 0 when that is the player. */
  toHeadM: number;
  /** Seconds to the front of the race, 0 when the player is in the front group. */
  toFrontSec: number;
  /** Seconds to the last rider of the group ahead and back to the first of the group behind; null if there is none. */
  aheadSec: number | null;
  aheadSize: number;
  behindSec: number | null;
  behindSize: number;
  /** The first rider of the bunch, when the player is clear of it: metres and seconds back, and riders in the bunch. */
  bunchBackM: number | null;
  bunchBackSec: number;
  bunchBackSize: number;
  /** Riders already over the line. With any of them there, no group on the road is the front of the race. */
  finishedCount: number;
  /** The player's place in the race, finished riders included. */
  place: number;
}

const _order: LiveRiderSimState[] = [];
const byDistance = (a: LiveRiderSimState, b: LiveRiderSimState) => b.distanceM - a.distanceM;

/** Where the player is among the groups on the road. Meant for the HUD rate, not the physics tick. */
export function readGroups(riders: LiveRiderSimState[], out: PlayerGroups, gapSec: GapReader = roadGapSec): PlayerGroups {
  _order.length = 0;
  for (let i = 0; i < riders.length; i++) if (!riders[i].finished) _order.push(riders[i]);
  _order.sort(byDistance);
  out.finishedCount = riders.length - _order.length;
  out.place = 0;

  out.groupCount = 0;
  out.groupNumber = 0;
  out.groupSize = out.frontSize = out.aheadSize = out.behindSize = 0;
  out.aheadSec = out.behindSec = null;
  out.toFrontSec = 0;
  out.wheelGapM = out.toHeadM = 0;
  out.headM = 0;
  out.bunchBackM = null;
  out.bunchBackSec = out.bunchBackSize = 0;
  let player: LiveRiderSimState | null = null;
  let start = 0;
  let prevSize = 0;
  for (let i = 0; i < _order.length; i++) {
    if (_order[i].isPlayer) {
      player = _order[i];
      out.place = out.finishedCount + i + 1;
    }
    const isLast = i === _order.length - 1;
    if (!isLast && _order[i].distanceM - _order[i + 1].distanceM <= GROUP_SPLIT_M) continue;
    const size = i - start + 1;
    out.groupCount++;
    if (out.groupCount === 1) out.frontSize = size;
    if (player && out.groupNumber === 0) {
      out.groupNumber = out.groupCount;
      out.groupSize = size;
      out.headM = _order[start].distanceM;
      out.toHeadM = out.headM - player.distanceM;
      const k = _order.indexOf(player);
      if (k > start) out.wheelGapM = _order[k - 1].distanceM - player.distanceM;
      if (out.groupCount > 1) {
        out.aheadSize = prevSize;
        out.aheadSec = gapSec(_order[start - 1], player);
        out.toFrontSec = gapSec(_order[0], player);
      }
    } else if (player && out.behindSec === null) {
      out.behindSize = size;
      out.behindSec = gapSec(player, _order[start]);
    }
    prevSize = size;
    start = i + 1;
  }
  return out;
}

/** Who is first in the bunch behind a player who has got away. `bunchFrontM` is where the race itself puts the head of it. */
export function readBunchBehind(riders: LiveRiderSimState[], player: LiveRiderSimState, bunchFrontM: number, out: PlayerGroups, gapSec: GapReader = raceGapSec): void {
  out.bunchBackM = null;
  out.bunchBackSec = out.bunchBackSize = 0;
  let head: LiveRiderSimState | null = null;
  for (let i = 0; i < riders.length; i++) {
    const r = riders[i];
    if (r.isPlayer || r.finished || r.distanceM >= player.distanceM || r.distanceM > bunchFrontM + 1) continue;
    if (r.groupLabel === 'Peloton') out.bunchBackSize++;
    if (!head || r.distanceM > head.distanceM) head = r;
  }
  if (!head || out.bunchBackSize === 0) return;
  out.bunchBackM = player.distanceM - head.distanceM;
  out.bunchBackSec = gapSec(player, head);
}

export function createPlayerGroups(): PlayerGroups {
  return {
    groupNumber: 0, groupCount: 0, groupSize: 0, headM: 0, frontSize: 0, wheelGapM: 0, toHeadM: 0, toFrontSec: 0,
    aheadSec: null, aheadSize: 0, behindSec: null, behindSize: 0, bunchBackM: null, bunchBackSec: 0, bunchBackSize: 0, finishedCount: 0, place: 0,
  };
}
