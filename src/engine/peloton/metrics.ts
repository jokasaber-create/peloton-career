import { LiveRiderSimState } from '../../types/game';
import { bunchAnchorIndex } from './roadConditions';
import { scratch } from './scratch';
import { Tick } from './tick';
import { PelotonStepMetrics } from './types';

/** Points at the finish line of a road stage, by finishing position. */
const FINISH_POINTS = [50, 30, 20, 18, 16, 14, 12, 10, 8, 7, 6, 5, 4, 3, 2, 1];

function compareByRank(a: LiveRiderSimState, b: LiveRiderSimState): number {
  if (a.finished && b.finished) return a.finishTimeSec - b.finishTimeSec;
  if (a.finished) return -1;
  if (b.finished) return 1;
  return b.distanceM - a.distanceM;
}

/** Metres ahead of the bunch before the player counts as bridging, and metres from the break that count as joined. */
const BRIDGE_CLEAR_M = 25;
const BRIDGE_JOINED_M = 12;

/** What the screen shows of the race as a whole. */
function writeMetrics(t: Tick, out: PelotonStepMetrics, pelAnchor: LiveRiderSimState, breakawayCount: number, maxBreakDist: number, attackerName: string | undefined): void {
  const { ctx, riders, director, playerRef, elapsedSec, isTT, pelotonPaceLabel } = t;
  const { gapClock } = ctx;
  const pelDistOut = pelAnchor?.distanceM ?? 0;
  const refSpeed = pelAnchor?.finished
    ? Math.max(9.5, pelAnchor.speedMs)
    : Math.max(2, pelAnchor?.speedMs ?? 10); // a bunch of light engines climbs a wall at 3 m/s
  out.breakawayCount = breakawayCount;
  out.maxBreakDist = maxBreakDist;
  out.pelotonDist = pelDistOut;
  out.pelotonSpeedMs = refSpeed;
  out.breakawayGapSec =
    breakawayCount > 0 && maxBreakDist > pelDistOut
      ? gapClock
        ? gapClock.lead.secondsSincePassage(pelDistOut, elapsedSec)
        : (maxBreakDist - pelDistOut) / refSpeed
      : 0;
  out.pelotonPaceLabel = pelotonPaceLabel;
  out.activeAttackerName = attackerName;
  out.isBreakEstablished = director !== undefined && director.phase === 'settled';
  out.isPlayerInBreak = director !== undefined && director.playerInBreak;
  out.chasingTeamCode = director?.chasingTeamCode;

  // Bridging: player is clear of the bunch with the break still up the road. Prefer the original
  // break riders so someone sitting on the player's wheel isn't mistaken for the break.
  let toBreakM = Infinity;
  let toOtherM = Infinity;
  if (!isTT && playerRef && !playerRef.finished && playerRef.distanceM > pelDistOut + BRIDGE_CLEAR_M) {
    for (let i = 0; i < riders.length; i++) {
      const r = riders[i];
      if (r.isPlayer || r.finished || r.groupLabel !== 'Breakaway') continue;
      const d = r.distanceM - playerRef.distanceM;
      if (d <= 0) continue;
      if (r.isBreakawayRider) toBreakM = Math.min(toBreakM, d);
      else toOtherM = Math.min(toOtherM, d);
    }
  }
  const bridgeM = toBreakM < Infinity ? toBreakM : toOtherM;
  const isBridging = bridgeM < Infinity && bridgeM > BRIDGE_JOINED_M;
  out.playerToBreakM = isBridging ? bridgeM : null;
  out.playerToBreakSec =
    isBridging && playerRef
      ? gapClock
        ? gapClock.rivalLead.secondsSincePassage(playerRef.distanceM, elapsedSec)
        : bridgeM / refSpeed
      : null;
}

/** Everybody has moved: places, gaps, points at the line and the numbers for the screen. */
export function finishTick(t: Tick, attackerName: string | undefined): void {
  const { ctx, riders, stage, director, elapsedSec, totalDist, isTT } = t;
  const { gapClock } = ctx;
  const { sorted } = scratch;
  sorted.length = riders.length;
  for (let i = 0; i < riders.length; i++) sorted[i] = riders[i];
  sorted.sort(compareByRank);

  const lead = sorted[0];
  let breakawayCount = 0;
  let maxBreakDist = 0;
  const pelAnchor = sorted[bunchAnchorIndex(riders, stage)] ?? lead;

  for (let i = 0; i < sorted.length; i++) {
    const r = sorted[i];
    r.position = i + 1;
    if (r.finished && r.prevDistanceM < totalDist && stage.format === 'road') {
      r.sprintPoints += FINISH_POINTS[i] ?? 0; // crossed the line this tick
    }
    if (i === 0) {
      r.gapToLeaderSec = 0;
    } else if (lead.finished && r.finished) {
      r.gapToLeaderSec = Math.max(0, r.finishTimeSec - lead.finishTimeSec);
    } else if (gapClock) {
      r.gapToLeaderSec = gapClock.lead.secondsSincePassage(r.distanceM, elapsedSec);
    } else {
      const refSpeed = Math.max(4.5, r.speedMs * 0.65 + lead.speedMs * 0.35);
      r.gapToLeaderSec = Math.max(0, (lead.distanceM - r.distanceM) / refSpeed);
    }
    if (!isTT && r.groupLabel === 'Breakaway') {
      breakawayCount++;
      if (r.distanceM > maxBreakDist) maxBreakDist = r.distanceM;
    }
  }

  if (director && director.phase === 'settled') {
    // Once a break is let go it is the riders in it that count, however small the gap
    breakawayCount = director.frontCount;
    maxBreakDist = 0;
    for (let i = 0; i < riders.length; i++) {
      const r = riders[i];
      if ((r.isBreakawayRider || (r.isPlayer && director.playerInBreak)) && r.distanceM > maxBreakDist) maxBreakDist = r.distanceM;
    }
  }

  if (ctx.outMetrics) writeMetrics(t, ctx.outMetrics, pelAnchor, breakawayCount, maxBreakDist, attackerName);
}
