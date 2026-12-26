import { LiveRiderSimState } from '../../types/game';
import { scratch } from './scratch';

// A place in the bunch has a price. All of it ends before the finale, which is balanced on its own
export const PLACE_UNTIL_M = 2000;
/** Everybody gets up to speed after the start. */
export const PLACE_AFTER_SEC = 40;
export const PLACE_MAX_GRADE_PCT = 3;
/** When the bunch picks up speed the line stretches: from this place back the wheels go further apart. */
export const ELASTIC_FROM_PLACE = 14;
export const ELASTIC_FULL_PLACES = 14;
export const ELASTIC_LOSS = 0.25;
export const ELASTIC_MIN_GRADE_PCT = -1.5;
/** Holding on at the back asks for a little more than easy pedalling, but never more than a steady 66 % of FTP. */
export const ELASTIC_PRESS_PCT = 0.05;
export const ELASTIC_HOLD_LOSS = 0.35;
export const ELASTIC_FROM_MS = 0.35;
export const ELASTIC_SPAN_MS = 0.9;
/** Coming past the others means riding beside their wheels, not behind them. */
export const PASS_LOSS = 0.5;
export const PASS_FROM_MS = 0.4;
export const PASS_SPAN_MS = 1;

/** Behind somebody who goes just as fast there is nothing to pay: that is a wheel, not the wind. */
export function hasWheelMovingUp(riders: LiveRiderSimState[], self: number): boolean {
  const r = riders[self];
  for (let j = 0; j < riders.length; j++) {
    const dx = scratch.distM[j] - r.distanceM;
    if (dx > 0.9 && dx < 6 && Math.abs(scratch.latM[j] - r.lateralOffsetM) < 1.2 && riders[j].speedMs > r.speedMs - 0.3) return true;
  }
  return false;
}
