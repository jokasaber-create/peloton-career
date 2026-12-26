import { LiveRiderSimState } from '../types/game';

/** A hole this long in the line of riders makes two groups of it. */
const GROUP_SPLIT_M = 18;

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
  /** Seconds to the front of the race, 0 when the player is in the front group. */
  toFrontSec: number;
  /** Seconds to the last rider of the group ahead and back to the first of the group behind; null if there is none. */
  aheadSec: number | null;
  aheadSize: number;
  behindSec: number | null;
  behindSize: number;
  /** Riders already over the line. With any of them there, no group on the road is the front of the race. */
  finishedCount: number;
  /** The player's place in the race, finished riders included. */
  place: number;
}

const _order: LiveRiderSimState[] = [];
const byDistance = (a: LiveRiderSimState, b: LiveRiderSimState) => b.distanceM - a.distanceM;

/** Where the player is among the groups on the road. Meant for the HUD rate, not the physics tick. */
export function readGroups(riders: LiveRiderSimState[], out: PlayerGroups): PlayerGroups {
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
  out.wheelGapM = 0;
  out.headM = 0;
  let player: LiveRiderSimState | null = null;
  let start = 0;
  let prevSize = 0;
  let prevTail = 0;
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
      const speed = Math.max(4, player.speedMs);
      out.groupNumber = out.groupCount;
      out.groupSize = size;
      out.headM = _order[start].distanceM;
      const k = _order.indexOf(player);
      if (k > start) out.wheelGapM = _order[k - 1].distanceM - player.distanceM;
      if (out.groupCount > 1) {
        out.aheadSize = prevSize;
        out.aheadSec = (prevTail - player.distanceM) / speed;
        out.toFrontSec = (_order[0].distanceM - player.distanceM) / speed;
      }
    } else if (player && out.behindSec === null) {
      out.behindSize = size;
      out.behindSec = (player.distanceM - _order[start].distanceM) / Math.max(4, _order[start].speedMs);
    }
    prevSize = size;
    prevTail = _order[i].distanceM;
    start = i + 1;
  }
  return out;
}

export function createPlayerGroups(): PlayerGroups {
  return {
    groupNumber: 0, groupCount: 0, groupSize: 0, headM: 0, frontSize: 0, wheelGapM: 0, toFrontSec: 0,
    aheadSec: null, aheadSize: 0, behindSec: null, behindSize: 0, finishedCount: 0, place: 0,
  };
}
