import { StageDefinition, TeamTier } from '../../types/game';
import { finaleDoubt } from '../chaseJudge';
import { riderEnergyPct, workingLegs } from '../teamEnergy';
import { CLIMB_FIELD } from './climbPace';
import {
  ECHELON_TEMPO, RISING_WIND_TEMPO, isOnPave, PAVE_SPLIT_FROM, PAVE_SPLIT_TEMPO, PAVE_TEMPO, PAVE_TEMPO_LATE, paveRaceSectors,
  paveSectors, SPLIT_TEMPO, windExposure,
} from './roadConditions';
import { scratch } from './scratch';
import { Tick } from './tick';

/** The finale is the last 2.5 km, or less on short races so they get a middle part too. */
function finaleLengthM(totalDistM: number): number {
  return Math.min(2500, Math.max(1500, totalDistM * 0.3));
}

/** Bunch tempo behind mates who chase: what they always reach, and what fresh legs add to it. */
const CHASE_TEMPO_FLOOR = 0.97;
const CHASE_TEMPO_BOOST = 0.075;
const CHASE_TEMPO_BOOST_LEADER = 0.095;
/** Extra bunch tempo in hill races when the player rides clear. */
const HILL_CHASE_BOOST = 0.28;
/** The same on flat roads: a rider who simply rides off the front pulls the bunch along behind. */
const FLAT_CHASE_BOOST: Record<TeamTier, number> = { continental: 0.3, proteam: 0.2, worldtour: 0.2 };
/** Metres ahead at which that extra tempo is in full. */
const HILL_CHASE_FULL_M = 45;

/** From this length on, fully at the second one, the bunch rides an easier first part and saves itself for the end. */
const LONG_RACE_FROM_M = 12000;
const LONG_RACE_FULL_M = 16000;
/** Taken off the bunch tempo of a long race while nothing happens. Gone by the time the race opens up. */
const LONG_RACE_EASE = 0.06;
const LONG_RACE_EASE_UNTIL = 0.65;
const LONG_RACE_EASE_GONE = 0.8;

/** The hard hour of a day on which the bunch gets smaller, and the two halves of one that begins as a club ride. */
const HARD_HOUR_TEMPO = 1.03;
const SLEEPY_TEMPO = 0.86;
const AWAKE_TEMPO = 0.98;

/**
 * What a long race takes off the bunch tempo. Only quiet riding on roads that are close to flat gets easier:
 * the faster the race already asks the bunch to go, the less is left of it.
 */
export function longRaceEase(totalM: number, progress: number, tempo: number, gradePct: number): number {
  const length = Math.max(0, Math.min(1, (totalM - LONG_RACE_FROM_M) / (LONG_RACE_FULL_M - LONG_RACE_FROM_M)));
  const early = Math.max(0, Math.min(1, (LONG_RACE_EASE_GONE - progress) / (LONG_RACE_EASE_GONE - LONG_RACE_EASE_UNTIL)));
  const quiet = Math.max(0, Math.min(1, (1.02 - tempo) / 0.08));
  const flat = Math.max(0, Math.min(1, (4 - gradePct) / 2));
  return LONG_RACE_EASE * length * early * quiet * flat;
}

/** How hard the bunch rides: its own rhythm, then the race situation, the lines on the way, a chase and the road. */
export function setBunchTempo(t: Tick): void {
  const {
    ctx, riders, spline, stage, director, playerRef, elapsedSec, dtSec, totalDist, isTT, teamOrder, playerIsAway,
    leaderDist, pelotonAnchorIdx, pelotonDist, raceProgress, breakawayCountPre,
  } = t;
  const { calibration } = ctx;
  const { sorted } = scratch;
  // Dynamic Peloton Tempo Director (zero-GC scalar math)
  let pelotonTempoMult =
    0.89 +
    Math.sin(elapsedSec * 0.045) * 0.065 +
    0.12 * Math.pow(Math.max(0, Math.sin(elapsedSec * 0.028 - 0.6)), 4);

  if (director && director.tempo !== null) {
    // Keep a hint of the natural rhythm on top of what the race situation asks for
    pelotonTempoMult = director.tempo + (pelotonTempoMult - 0.89) * 0.25;
  }

  let upcomingLine: StageDefinition['lines'][number] | undefined;
  // On a short race the run-in to an intermediate sprint must not swallow the whole middle part
  const lineRampM = Math.min(750, Math.max(300, totalDist * 0.06));
  let distToNextActiveLine = Infinity;
  let justCrossedLine = false;
  for (let lIdx = 0; lIdx < stage.lines.length; lIdx++) {
    const l = stage.lines[lIdx];
    if (l.type !== 'sprint' && l.type !== 'kom') continue;
    const lineDistM = l.distKm * 1000 * spline.scaleFactor;
    if (!upcomingLine && lineDistM > leaderDist - 50 && lineDistM - leaderDist < 420) {
      upcomingLine = l;
    }
    const deltaAhead = lineDistM - pelotonDist;
    if (deltaAhead > 0 && deltaAhead < lineRampM && deltaAhead < distToNextActiveLine) {
      distToNextActiveLine = deltaAhead;
    } else if (deltaAhead <= 0 && deltaAhead >= -180) {
      justCrossedLine = true;
    }
  }
  if (!isTT) {
    if (distToNextActiveLine < lineRampM) {
      const rampT = 1 - distToNextActiveLine / lineRampM;
      pelotonTempoMult = Math.max(pelotonTempoMult, 0.92 + rampT * 0.24);
    } else if (justCrossedLine) {
      pelotonTempoMult = Math.min(pelotonTempoMult, 0.82);
    }
  }

  if (director && !playerIsAway) {
    const { hardFrom, hardTo, wakeAt } = director.plot;
    if (raceProgress > hardFrom && raceProgress < hardTo) pelotonTempoMult = Math.max(pelotonTempoMult, HARD_HOUR_TEMPO);
    if (wakeAt > 0) pelotonTempoMult = raceProgress < wakeAt ? Math.min(pelotonTempoMult, SLEEPY_TEMPO) : Math.max(pelotonTempoMult, AWAKE_TEMPO);
  }

  const isPlayerOrderedChase = !isTT && teamOrder === 'chase' && breakawayCountPre > 0;
  const isChasing = isPlayerOrderedChase || (director !== undefined && director.isChasing);
  if (isPlayerOrderedChase) {
    if (director) director.ownChaseSec += dtSec;
    // The bunch follows the pace our teammates set, so the boost lasts only while they have legs left
    let bestLegs = 0;
    let secondLegs = 0;
    for (let i = 0; i < riders.length; i++) {
      const r = riders[i];
      if (!r.isTeammate || r.isStar || r.finished || r.isBreakawayRider || r.isSpent) continue;
      if (r.distanceM < pelotonDist - 42 || (director && director.chaseCrew.length > 0 && !director.chaseCrew.includes(i))) continue;
      const legs = workingLegs(riderEnergyPct(r));
      if (legs > bestLegs) {
        secondLegs = bestLegs;
        bestLegs = legs;
      } else if (legs > secondLegs) {
        secondLegs = legs;
      }
    }
    const strength = (bestLegs + secondLegs) / 2;
    if (strength > 0) {
      const boost = ctx.playerRole === 'leader' ? CHASE_TEMPO_BOOST_LEADER : CHASE_TEMPO_BOOST;
      pelotonTempoMult = Math.max(pelotonTempoMult, CHASE_TEMPO_FLOOR + boost * strength - 0.05 * (1 - strength));
    }
  }

  const distToFinish = totalDist - pelotonDist;
  const finaleM = finaleLengthM(totalDist);
  const isFinale = !isTT && distToFinish < finaleM;
  if (isFinale) {
    const finT = Math.max(0, Math.min(1, 1 - distToFinish / finaleM));
    // With the break still away, a badly organised bunch looks at each other instead of riding flat out
    const hesitation = director && director.phase === 'settled' && !isPlayerOrderedChase ? Math.max(0, -director.chaseWill, director.isFlat ? finaleDoubt(director.judge) : 0, director.plot.kind === 'nobody_chases' ? 1.6 : 0) : 0;
    pelotonTempoMult = Math.max(pelotonTempoMult, 1.02 - hesitation * 0.05 + finT * 0.16 * (1 - hesitation * 0.5));
  }

  if (!isTT && !isFinale && !isChasing && !playerIsAway) {
    pelotonTempoMult -= longRaceEase(totalDist, raceProgress, pelotonTempoMult, sorted[pelotonAnchorIdx]?.gradePct ?? 0);
  }

  // On Continental the hard sectors wore out the sprint trains and made a weak sprint win too often
  const pave = stage.tier === 'continental' ? null : paveRaceSectors(stage);
  const stones = paveSectors(stage);
  const isOnOpenRoad = stage.crosswindSectors !== undefined && windExposure(stage, pelotonDist, spline.scaleFactor) === 1;
  if (isOnOpenRoad) pelotonTempoMult = Math.max(pelotonTempoMult, director?.wind?.kind === 'rise' ? RISING_WIND_TEMPO : ECHELON_TEMPO);
  else if (pave !== null) {
    if (isOnPave(pave, pelotonDist, spline.scaleFactor)) pelotonTempoMult = Math.max(pelotonTempoMult, PAVE_TEMPO + PAVE_TEMPO_LATE * raceProgress);
    else if (raceProgress > PAVE_SPLIT_FROM) pelotonTempoMult = Math.max(pelotonTempoMult, PAVE_SPLIT_TEMPO);
  } else if (stage.crosswindSectors && (director?.wind?.kind !== 'rise' || director.second.isOn) && pelotonDist > stage.crosswindSectors[0].fromKm * 1000 * spline.scaleFactor) {
    pelotonTempoMult = Math.max(pelotonTempoMult, director?.second.isOn ? director.second.frontTempo : SPLIT_TEMPO);
  }

  if (!isTT && !isFinale && !isChasing && totalDist < 12000 && stage.tier === 'continental') {
    pelotonTempoMult -= 0.04;
  }
  if (
    !isTT &&
    !justCrossedLine &&
    stage.tier === 'continental' &&
    ((!stage.profile && (stage.biome === 'boulevard' || stage.biome === 'coastal')) || stage.id === 'canal-cobbles')
  ) {
    pelotonTempoMult = Math.max(pelotonTempoMult, 0.87);
  }
  // Nobody chases yet: the bunch sits up rather than swallow the break by accident
  if (director && !isTT && !isFinale && !isChasing && !playerIsAway && director.phase === 'settled') pelotonTempoMult -= director.judge.ease;

  if (
    !isTT &&
    playerRef &&
    !playerIsAway &&
    playerRef.distanceM > pelotonDist + 5 &&
    ctx.playerRawWatts >= calibration.ftp * 0.88
  ) {
    pelotonTempoMult += 0.05;
  }
  t.pelotonTempoMult = pelotonTempoMult;
  t.upcomingLine = upcomingLine;
  t.isPlayerOrderedChase = isPlayerOrderedChase;
  t.isChasing = isChasing;
  t.isFinale = isFinale;
  t.distToFinish = distToFinish;
  t.finaleM = finaleM;
  t.pave = pave;
  t.stones = stones;
  t.isOnOpenRoad = isOnOpenRoad;
}

/**
 * On a long flat race small gaps would add up until the bunch has crumbled. Riders without a job close them
 * again, and those who drift off the front without attacking wait. Off on short races, in full from the second.
 */
const HOLD_TOGETHER_FROM_M = 8000;
const HOLD_TOGETHER_FULL_M = 16000;
export const HOLD_TOGETHER_BACK_M = 8;
export const HOLD_TOGETHER_FRONT_M = 14;
export const HOLD_TOGETHER_CLOSE_PCT = 1.04;

/** The last word on the tempo: what the bunch does about a player who rides clear, and how well it holds together. */
export function finishBunchTempo(t: Tick): void {
  const {
    stage, director, playerRef, totalDist, isTT, isHills, playerIsAway, pelotonDist, climbGroupDist,
    isPlayerOrderedChase, isChasing, isFinale, pave, isOnOpenRoad,
  } = t;
  const climbGroupChasing = playerRef !== null && playerRef.distanceM > climbGroupDist + 20;
  const climbField = CLIMB_FIELD[stage.tier];
  const lastTopM = stage.profile === 'late_climb' && director && director.climbs.length > 0 ? director.climbs[director.climbs.length - 1].endM : 0;
  // A chase is there to bring the bunch back to the break, so on flat roads the mates tow all of it, in a crosswind as well as they can
  const isBunchTowed = isPlayerOrderedChase && !isHills && pave === null;
  const holdTogether = isBunchTowed
    ? (isOnOpenRoad ? 0.5 : 1)
    : isHills || isTT || stage.crosswindSectors !== undefined || pave !== null ? 0
    : Math.max(0, Math.min(1, (totalDist - HOLD_TOGETHER_FROM_M) / (HOLD_TOGETHER_FULL_M - HOLD_TOGETHER_FROM_M)));
  if (!isTT && playerRef && !playerIsAway && playerRef.distanceM > pelotonDist + 15) {
    // Nobody is simply let go, and on a climb the best stop waiting for each other
    t.pelotonTempoMult += (isHills ? HILL_CHASE_BOOST : FLAT_CHASE_BOOST[stage.tier]) * Math.min(1, (playerRef.distanceM - pelotonDist - 15) / HILL_CHASE_FULL_M);
  }

  t.pelotonPaceLabel = isFinale
    ? 'Finale'
    : isChasing
    ? 'Chasing'
    : t.pelotonTempoMult >= 0.96
    ? 'Tempo'
    : 'Steady';
  t.climbGroupChasing = climbGroupChasing;
  t.climbField = climbField;
  t.lastTopM = lastTopM;
  t.isBunchTowed = isBunchTowed;
  t.holdTogether = holdTogether;
}
