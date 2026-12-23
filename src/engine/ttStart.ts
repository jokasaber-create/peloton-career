import { LiveRiderSimState } from '../types/game';

/**
 * In a time trial everyone rides the same clock, but nobody shares the road: each rival is drawn as if he
 * had started a fixed interval before or after the player. Only the picture moves, times and gaps do not.
 */
const START_INTERVAL_M = 170;
/** Parked out of sight behind the start once a rival has reached the end of the road. */
const OUT_OF_SIGHT_M = -1000;

/** Rider states for drawing only, in start-list order. The player keeps his own state object. */
export function createStaggeredField(riders: LiveRiderSimState[]): LiveRiderSimState[] {
  return riders.map((r) => (r.isPlayer ? r : { ...r }));
}

/** Metres the rider at this place on the start list is drawn ahead (+) or behind (-) of where the clock has him. */
export function staggerOffsetM(slot: number): number {
  return Math.ceil(slot / 2) * (slot % 2 === 1 ? 1 : -1) * START_INTERVAL_M;
}

/** Copies what the picture needs. Call once per frame; allocates nothing. */
export function updateStaggeredField(riders: LiveRiderSimState[], drawn: LiveRiderSimState[], totalM: number) {
  let slot = 0;
  for (let i = 0; i < riders.length; i++) {
    const from = riders[i];
    const to = drawn[i];
    if (from === to) continue;
    const offset = staggerOffsetM(++slot);
    const at = from.distanceM + offset;
    const isOnRoad = at < totalM && at > 0 && !from.finished;
    to.distanceM = isOnRoad ? at : OUT_OF_SIGHT_M;
    to.prevDistanceM = isOnRoad ? from.prevDistanceM + offset : OUT_OF_SIGHT_M;
    to.lateralOffsetM = to.prevLateralOffsetM = from.lateralOffsetM;
    to.crankAngleRad = from.crankAngleRad;
    to.prevCrankAngleRad = from.prevCrankAngleRad;
    to.speedMs = from.speedMs;
    to.effortState = from.effortState;
    to.position = from.position;
  }
}
