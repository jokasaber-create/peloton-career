import { LiveRiderSimState } from '../types/game';

/**
 * Room on the road. Two riders are never in the same place: side by side there is a shoulder's width between them,
 * and whoever comes up behind somebody in his own lane stays on the wheel until there is a way round.
 * All of it is done with speeds that fade out as the room runs out, so nobody jumps sideways or stops dead.
 */

/** Closer than this lengthwise two riders are side by side; the room next to a rider starts to count a little earlier. */
const BESIDE_M = 1.85;
const BESIDE_EASE_M = 0.6;
/** Between two handlebars. */
export const SHOULDER_M = 0.52;
/** How fast somebody may still come closer per metre of room, and how fast he gives way per metre that is missing. */
const CLOSE_IN_PER_M = 1.8;
const GIVE_WAY_PER_M = 2.6;
const GIVE_WAY_MAX_MS = 0.8;
/** A rider in this lane, this far ahead, is the wheel to stay behind. */
const LANE_M = 0.46;
const WHEEL_FROM_M = 0.3;
const WHEEL_REACH_M = 6;
/** Wheel to wheel, and how much faster he may come up per metre that is left. */
export const WHEEL_GAP_M = 1.9;
const CLOSING_PER_M = 0.8;

/** What one rider has around him, reused for everybody. Sideways speeds are positive to the right. */
export interface RoomAround {
  /** Fastest he may move to the left (a negative number, positive when he has to give way) and to the right. */
  leftMs: number;
  rightMs: number;
  /** Speed the wheel in front allows, Infinity on a free road. */
  wheelMs: number;
  /** Rider on that wheel, -1 for none. */
  wheel: number;
  /** Metres to the next rider on the road in any lane, and who he is. */
  nextM: number;
  next: number;
}

export const createRoom = (): RoomAround => ({ leftMs: -Infinity, rightMs: Infinity, wheelMs: Infinity, wheel: -1, nextM: Infinity, next: -1 });

/** How far ahead he looks for the next rider. */
const LOOK_AHEAD_M = 45;
const LOOK_BEHIND_M = BESIDE_M + BESIDE_EASE_M;
/** Wider apart than this two riders never meet within a moment. */
const LOOK_ASIDE_M = 1.3;

/** Looks round from rider `me`. Flat arrays, as this is done for everybody in every step; a speed below 0 is a rider who has finished. */
export function lookAround(room: RoomAround, me: number, count: number, distM: Float64Array, latM: Float64Array, speedMs: Float64Array) {
  room.leftMs = -Infinity;
  room.rightMs = Infinity;
  room.wheelMs = Infinity;
  room.wheel = -1;
  const myDistM = distM[me];
  const myLatM = latM[me];
  let nextM = LOOK_AHEAD_M;
  let next = -1;
  for (let j = 0; j < count; j++) {
    const aheadM = distM[j] - myDistM;
    if (aheadM > LOOK_AHEAD_M || aheadM < -LOOK_BEHIND_M || j === me) continue;
    if (aheadM > 0 && aheadM < nextM && speedMs[j] >= 0) {
      nextM = aheadM;
      next = j;
    }
    if (aheadM > WHEEL_REACH_M) continue;
    const rightM = latM[j] - myLatM;
    if (rightM > LOOK_ASIDE_M || rightM < -LOOK_ASIDE_M || speedMs[j] < 0) continue;
    addNeighbour(room, me, j, aheadM, rightM, speedMs[j]);
  }
  room.nextM = next < 0 ? Infinity : nextM;
  room.next = next;
}

/** Takes one other rider into account. `aheadM` and `rightM` say where he is, seen from `me`. */
function addNeighbour(room: RoomAround, me: number, other: number, aheadM: number, rightM: number, otherMs: number) {
  const longM = Math.abs(aheadM);
  const sideM = Math.abs(rightM);
  if (longM < BESIDE_M + BESIDE_EASE_M) {
    const spareM = sideM - SHOULDER_M;
    if (spareM > 0 || longM < BESIDE_M) {
      const ms = spareM > 0 ? spareM * CLOSE_IN_PER_M + Math.max(0, longM - BESIDE_M) * 1.5 : Math.max(-GIVE_WAY_MAX_MS, spareM * GIVE_WAY_PER_M);
      if (rightM > 0 || (rightM === 0 && me < other)) room.rightMs = Math.min(room.rightMs, ms);
      else room.leftMs = Math.max(room.leftMs, -ms);
    }
  }
  if (aheadM > WHEEL_FROM_M && aheadM < WHEEL_REACH_M && sideM < LANE_M) {
    const ms = otherMs + (aheadM - WHEEL_GAP_M) * CLOSING_PER_M;
    if (ms < room.wheelMs) {
      room.wheelMs = ms;
      room.wheel = other;
    }
  }
}

/** The sideways speed that is left of what he wants. Boxed in from both sides he shares the room that is missing. */
export function sidewaysMs(room: RoomAround, wantMs: number): number {
  if (room.leftMs > room.rightMs) return (room.leftMs + room.rightMs) / 2;
  return Math.max(room.leftMs, Math.min(room.rightMs, wantMs));
}

/** Lanes a rider looks at when he wants to get round somebody. */
const LANE_STEP_M = 0.5;
const WAY_ROUND_LANES = 5;
const WAY_BEHIND_M = 2.2;
const WAY_AHEAD_M = 5;

/**
 * The nearest lane he can ride up in, or null when the road is full. `leanTo` is where he would rather be.
 */
export function wayRound(
  me: number,
  riders: LiveRiderSimState[],
  distM: Float64Array,
  latM: Float64Array,
  leanTo: number,
  edgeM: number
): number | null {
  const myLat = latM[me];
  const first = leanTo >= myLat ? 1 : -1;
  for (let k = 1; k <= WAY_ROUND_LANES; k++) {
    for (let s = 0; s < 2; s++) {
      const lane = myLat + (s === 0 ? first : -first) * k * LANE_STEP_M;
      if (lane < -edgeM || lane > edgeM) continue;
      let isFree = true;
      for (let j = 0; j < riders.length; j++) {
        if (j === me || riders[j].finished) continue;
        const dx = distM[j] - distM[me];
        if (dx < -WAY_BEHIND_M || dx > WAY_AHEAD_M) continue;
        // Somebody who rides away in that lane is no obstacle
        if (dx > WHEEL_GAP_M && riders[j].speedMs > riders[me].speedMs + 0.5) continue;
        if (Math.abs(latM[j] - lane) < SHOULDER_M) {
          isFree = false;
          break;
        }
      }
      if (isFree) return lane;
    }
  }
  return null;
}
