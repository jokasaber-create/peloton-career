import type { LiveRiderSimState } from '../../types/game';
import { createRoom } from '../roadSpace';

/**
 * Working memory of one tick, reused so that a frame allocates nothing. The arrays are replaced when a bigger field
 * lines up, so read them from here in every tick and never keep one for the next.
 */
export const scratch = {
  sorted: [] as LiveRiderSimState[],
  /** Place in the player's team of every rider who can work for him, -1 for the others. */
  leadoutSlots: new Int16Array(64),
  /** Place in the break, -1 for everybody behind it. */
  breakSlots: new Int16Array(64),
  /** Positions of the field as flat arrays, kept in step with the riders through the tick. */
  distM: new Float64Array(64),
  latM: new Float64Array(64),
  speedMs: new Float64Array(64),
  /** The train of the player, front man first. */
  train: [] as number[],
  room: createRoom(),
  /** What the steering help of the player holds on to, so that it does not change its mind every tick. */
  passDir: 0,
  passBlockerId: null as string | null,
  draftTargetId: null as string | null,
};
