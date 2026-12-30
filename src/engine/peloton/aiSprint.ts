import { LiveRiderSimState, TeamTier } from '../../types/game';
import { RaceDirector } from '../raceDirector';
import { leadoutLegs, riderEnergyPct } from '../teamEnergy';
import { laneHash } from './aiLateral';
import {
  LEADOUT_EMPTY_SHARE, LEADOUT_FRESH_LAUNCH_SEC, LEADOUT_FRESH_SHARE, LEADOUT_HOLDS_BUNCH, LEADOUT_LAUNCH_SEC,
  LEADOUT_SIT_UP_PCT, TRAIN_LAST_PCT,
} from './leadout';
import { sprintPeakWatts, sprintPowerShare } from './sprint';
import { AiRide, Tick } from './tick';

/** The pace starts to rise this long before the line. */
const SPRINT_WINDUP_SEC = 32;
/** Seconds from the line at which he opens his own sprint, with a spread that differs from rider to rider. */
const SPRINT_LAUNCH_MIN_SEC = 7;
const SPRINT_LAUNCH_SPREAD_SEC = 7;
/** Share of a rider's peak spent on holding position once the wind-up is at full pace. */
const SPRINT_WINDUP_SHARE = 0.54;
/** Sprinters who see the player jump early open up to this much sooner themselves. */
const SPRINT_REACT_SEC = 4;
/** A jump from further out than this is seen by everybody, and each second earlier brings them out that much sooner as well. */
const LONG_SPRINT_FROM_SEC = 18.5;
const LONG_SPRINT_REACT = 2.6;
const FOLLOWS_FROM_RATING: Record<TeamTier, number> = { continental: 66, proteam: 70, worldtour: 70 };
const TOWED_SPRINT_GAIN = 0.16;
const SPRINT_SIT_UP_MIN_SEC = 26;
const SPRINT_SIT_UP_MAX_SEC = 45;

/** A team that has chased hard all day has nobody left to help its sprinter, and the bunch behind it suffers too. */
const TEAM_WORK_MAX_LOSS = 0.04;
const BUNCH_WORK_MAX_LOSS = 0.04;
/** And it arrives fresher when the player's team has done the towing. */
const FREE_RIDE_MAX_GAIN = 0.08;
/** Hard chasing, as a share of the race, that costs all of it. */
const WORK_FULL_SHARE = 0.3;

function teamWorkLoss(director: RaceDirector | undefined, teamId: string, elapsedSec: number): number {
  if (!director) return 0;
  const team = director.teamIds.indexOf(teamId);
  if (team < 0) return 0;
  const fullSec = Math.max(1, elapsedSec * WORK_FULL_SHARE);
  return (
    TEAM_WORK_MAX_LOSS * Math.min(1, director.teamWorkSec[team] / fullSec) +
    (director.teamInFront[team] ? 0 : BUNCH_WORK_MAX_LOSS * Math.min(1, director.hardChaseSec / fullSec)) -
    (team === director.playerTeamIdx ? 0 : FREE_RIDE_MAX_GAIN * Math.min(1, director.ownChaseSec / fullSec))
  );
}

/** How much sooner the sprinters open when the player goes this many seconds from the line. */
export const longSprintReactSec = (fromSec: number): number => Math.max(0, fromSec - LONG_SPRINT_FROM_SEC) * LONG_SPRINT_REACT;

/** The watts a rider of the field gives: his pace, and on top of it the sprint, from the wind-up to sitting up after the line. */
export function aiWattsFor(t: Tick, r: LiveRiderSimState, ride: AiRide): number {
  const { stage, director, elapsedSec, player6sWkg, pelotonDist, trainLegs, playerHasJumped } = t;
  const { grade, targetPct, baseAiFtp, sprintLineM, sprintEffort, trainDeltaM } = ride;
  const wave = Math.sin(elapsedSec * 0.35 + r.bibNumber * 1.7) * 0.025;
  let aiWatts = Math.max(60, baseAiFtp * (targetPct + wave));
  if (sprintLineM < Infinity) {
    const inTrain = trainDeltaM < Infinity;
    const energy = riderEnergyPct(r);
    // Tired legs sprint slower, and a lead-out man gives what the day has left him
    const legShare = inTrain
      ? LEADOUT_EMPTY_SHARE + (LEADOUT_FRESH_SHARE - LEADOUT_EMPTY_SHARE) * (r.leadoutLegs ?? leadoutLegs(energy))
      : (0.73 + 0.2 * Math.min(1, energy / 70)) * (1 - teamWorkLoss(director, r.teamId, elapsedSec)) +
        // Whoever was towed to the line in a break pays it back with a fresh sprint
        (r.isBreakawayRider ? TOWED_SPRINT_GAIN * Math.max(0, Math.min(1, (energy - 70) / 15)) : 0);
    const peak = sprintPeakWatts(r, player6sWkg, stage.tier, grade) * sprintEffort * legShare;
    // The pace winds up towards the launch, so an early long-range jump gets no free gap
    const secToLine = sprintLineM / Math.max(3, r.speedMs);
    if (secToLine < SPRINT_WINDUP_SEC) {
      const windup = Math.min(1, (2 * (SPRINT_WINDUP_SEC - secToLine)) / SPRINT_WINDUP_SEC);
      const held = inTrain ? 1 : 1 - LEADOUT_HOLDS_BUNCH * trainLegs;
      aiWatts = Math.max(aiWatts, peak * SPRINT_WINDUP_SHARE * (0.75 + 0.25 * windup) * held);
      // A train on its last men still rides as hard as it can, or the bunch would swallow it
      if (inTrain && trainDeltaM > -5) aiWatts = Math.max(aiWatts, baseAiFtp * (r.wPrimeJ > r.wPrimeMaxJ * 0.06 ? TRAIN_LAST_PCT : 1.1));
    }
    // Lead-out men open early and burn out in front, so the player comes off a fast wheel
    const launchSec = inTrain
      ? LEADOUT_LAUNCH_SEC + LEADOUT_FRESH_LAUNCH_SEC * (r.leadoutLegs ?? leadoutLegs(energy))
      : SPRINT_LAUNCH_MIN_SEC +
        laneHash(r.bibNumber + 31) * SPRINT_LAUNCH_SPREAD_SEC +
        (playerHasJumped && r.ratings.sprint >= 70 ? SPRINT_REACT_SEC : 0) +
        (r.ratings.sprint >= FOLLOWS_FROM_RATING[stage.tier] ? longSprintReactSec(director?.day.sprintFromSec ?? 0) : 0);
    // If the player goes early, the train goes with them
    if (r.sprintLaunchSec === undefined && (sprintLineM < launchSec * r.speedMs || (inTrain && playerHasJumped))) {
      r.sprintLaunchSec = elapsedSec;
    }
    if (r.sprintLaunchSec !== undefined && r.wPrimeJ > 400) {
      aiWatts = Math.max(aiWatts, peak * sprintPowerShare(elapsedSec - r.sprintLaunchSec));
    }
    // Do not ride the player off the wheel, but never drop below the old finishing effort either
    if (inTrain && trainDeltaM < -2) {
      const eased = Math.max(0.35, 1 + (trainDeltaM + 2) * 0.12);
      aiWatts = trainDeltaM < -9 ? baseAiFtp * 0.8 : Math.max(baseAiFtp * 1.4, aiWatts * eased);
    }
  } else if (r.sprintLaunchSec !== undefined) {
    // Over an intermediate line: sit up and drift back instead of riding away with the points
    const sinceLaunchSec = elapsedSec - r.sprintLaunchSec;
    const isBack =
      sinceLaunchSec > SPRINT_SIT_UP_MAX_SEC ||
      (sinceLaunchSec > SPRINT_SIT_UP_MIN_SEC && r.distanceM < pelotonDist + 6);
    if (isBack) r.sprintLaunchSec = undefined;
    else aiWatts = Math.min(aiWatts, baseAiFtp * 0.55);
  }
  if (r.leadoutPeelSide !== undefined) aiWatts = Math.min(aiWatts, baseAiFtp * LEADOUT_SIT_UP_PCT);
  return aiWatts;
}
