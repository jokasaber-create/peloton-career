import { RiderRole } from '../../types/game';
import { scratch } from './scratch';

/** Mates who answer a call to chase: a leader gets the whole team, a helper has to do most of it himself. */
export const CHASE_CREW: Partial<Record<RiderRole, number>> = { sprinter: 3, climber: 3, free_role: 3, domestique: 2, breakaway: 2 };
export const CHASE_CREW_ALL = 9;

/** Whether the coach holds men back from 2 Chase for this job. */
export const hasSmallChaseCrew = (role: RiderRole) => CHASE_CREW[role] !== undefined;

export function isOnDuty(riderIdx: number): boolean {
  return riderIdx >= 0 && scratch.leadoutSlots[riderIdx] >= 0;
}
