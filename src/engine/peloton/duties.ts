import { RiderRole } from '../../types/game';
import { MOVE_NONE, RaceDirector } from '../raceDirector';
import { riderEnergyPct } from '../teamEnergy';
import { chaseChoice, chaseTurnChoice, firstChoice } from './mateJobs';
import { scratch } from './scratch';
import { Tick } from './tick';

/** Mates who answer a call to chase: a leader gets the whole team, a helper has to do most of it himself. */
const CHASE_CREW: Partial<Record<RiderRole, number>> = { sprinter: 3, climber: 3, free_role: 3, domestique: 2, breakaway: 2 };
const CHASE_CREW_ALL = 9;

/** Whether the coach holds men back from 2 Chase for this job. */
export const hasSmallChaseCrew = (role: RiderRole) => CHASE_CREW[role] !== undefined;

function isOnDuty(riderIdx: number): boolean {
  return riderIdx >= 0 && scratch.leadoutSlots[riderIdx] >= 0;
}

/** Who answers 2 Chase. Picked once per call, the freshest first. */
export function pickChaseCrew(t: Tick, director: RaceDirector): void {
  const { ctx, riders, isPlayerOrderedChase } = t;
  if (!isPlayerOrderedChase) director.chaseCrew.length = 0;
  else if (director.chaseCrew.length === 0) {
    const crew = ((ctx.playerRole && CHASE_CREW[ctx.playerRole]) || CHASE_CREW_ALL) + director.extraChasers;
    const able: number[] = [];
    for (let i = 0; i < riders.length; i++) {
      const m = riders[i];
      if (m.isTeammate && !m.isStar && !m.isBreakawayRider && !m.isSpent && !m.finished) able.push(i);
    }
    const score = (i: number) => riderEnergyPct(riders[i]) + chaseChoice(riders[i]);
    able.sort((a, b) => score(b) - score(a));
    director.chaseCrew.push(...able.slice(0, crew));
  }
}

/** A place in the team, or in the break, for everybody who can work, and the two mates who pull now. */
export function giveDuties(t: Tick): void {
  const { riders, director, elapsedSec, pelotonDist, isPlayerOrderedChase } = t;
  const { leadoutSlots, breakSlots } = scratch;
  let nextLeadoutSlot = 0;
  let breakSlotCount = 0;
  for (let i = 0; i < riders.length; i++) {
    const ri = riders[i];
    if (
      ri.isTeammate &&
      !ri.isStar &&
      !ri.finished &&
      !ri.isBreakawayRider &&
      !ri.isSpent &&
      !ri.isHelpingPlayer &&
      (!director || director.move[i] === MOVE_NONE) &&
      // Those in the second echelon do their work there
      (!isPlayerOrderedChase || !director || (director.chaseCrew.includes(i) && !director.second.isMember[i]))
    ) {
      leadoutSlots[i] = nextLeadoutSlot++;
    } else {
      leadoutSlots[i] = -1;
    }
    if (ri.isBreakawayRider && !ri.finished && ri.distanceM >= pelotonDist + 20) {
      breakSlots[i] = breakSlotCount++;
    } else {
      breakSlots[i] = -1;
    }
  }
  if (t.teamOrder === 'leadout') {
    // The first place is the last wheel before the sprint, and that is the job of the lead-out man
    const lastMan = riders.findIndex((r, i) => leadoutSlots[i] > 0 && firstChoice(r, 'leadout') > 0);
    const first = lastMan < 0 ? -1 : leadoutSlots.indexOf(0);
    if (first >= 0) {
      leadoutSlots[first] = leadoutSlots[lastMan];
      leadoutSlots[lastMan] = 0;
    }
  }
  const chaseCount = nextLeadoutSlot;
  // Turns of 10 s in 2 Chase, taken by the two with most left. Even legs rotate in start-list order.
  const chaseTurn = Math.floor(elapsedSec / 10);
  let chaseLeadA = -1;
  let chaseLeadB = -1;
  if (isPlayerOrderedChase && chaseCount > 0) {
    if (director && director.mateTurn === chaseTurn && isOnDuty(director.matePullA) && (chaseCount < 2 || isOnDuty(director.matePullB))) {
      chaseLeadA = leadoutSlots[director.matePullA];
      chaseLeadB = chaseCount < 2 ? chaseLeadA : leadoutSlots[director.matePullB];
    } else {
      let idxA = -1;
      let idxB = -1;
      let scoreA = -Infinity;
      let scoreB = -Infinity;
      for (let i = 0; i < riders.length; i++) {
        if (leadoutSlots[i] < 0) continue;
        const turnsAway = (leadoutSlots[i] - (chaseTurn % chaseCount) + chaseCount) % chaseCount;
        const isBehind = riders[i].distanceM < pelotonDist - 42;
        const score = Math.round(riderEnergyPct(riders[i]) / 8) * 10 - turnsAway + chaseTurnChoice(riders[i]) - (isBehind ? 1000 : 0);
        if (score > scoreA) {
          idxB = idxA;
          scoreB = scoreA;
          idxA = i;
          scoreA = score;
        } else if (score > scoreB) {
          idxB = i;
          scoreB = score;
        }
      }
      chaseLeadA = leadoutSlots[idxA];
      chaseLeadB = idxB >= 0 ? leadoutSlots[idxB] : chaseLeadA;
      if (director) {
        director.mateTurn = chaseTurn;
        director.matePullA = idxA;
        director.matePullB = idxB;
      }
    }
  }
  for (let i = 0; i < riders.length; i++) {
    const slot = leadoutSlots[i];
    riders[i].isChasePulling = slot >= 0 && (slot === chaseLeadA || slot === chaseLeadB);
  }
  t.breakSlotCount = breakSlotCount;
  t.chaseCount = chaseCount;
  t.chaseLeadA = chaseLeadA;
  t.chaseLeadB = chaseLeadB;
}
