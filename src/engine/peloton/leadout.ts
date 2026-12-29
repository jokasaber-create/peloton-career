import { LiveRiderSimState } from '../../types/game';
import { MOVE_NONE, RaceDirector } from '../raceDirector';
import { firstChoice } from './mateJobs';
import { scratch } from './scratch';
import { SPRINT_WINDUP_M } from './sprint';
import { Tick } from './tick';

/** "3 Leadout" finale: the train fights for position, then opens the sprint for the player. */
export const LEADOUT_RUN_IN_M = 1800;
export const LEADOUT_LAUNCH_SEC = 15;
/** Fresh men open the sprint this much earlier, so the player starts from real speed. */
export const LEADOUT_FRESH_LAUNCH_SEC = 12;
export const LEADOUT_RUN_IN_BOOST = 0.27;
/** What the man on the front of the train gives from the moment he is asked, far out and on the run-in. */
export const TRAIN_PULL_PCT = 1.7;
export const TRAIN_PULL_LATE_PCT = 1.9;
/** In the wind at this pace the short reserve goes this much faster than the watts alone say. */
export const TRAIN_WIND_COST = 1.1;
export const TRAIN_LAST_PCT = 1.6;
/** With this much of it left he swings off, and the next man takes over. */
export const TRAIN_EMPTY = 0.1;
/** The bunch has to ride this hard to stay on the wheels. */
const TRAIN_BUNCH_TEMPO = 1.18;
/** Share of his own peak sprint a lead-out man reaches, fresh and empty. */
export const LEADOUT_FRESH_SHARE = 0.88;
export const LEADOUT_EMPTY_SHARE = 0.66;
export const LEADOUT_TRAIN_REACH_M = 14;
/** The last man swings off this far before the player's jump, each man ahead of him this much sooner. */
export const LEADOUT_PEEL_LEAD_M = -35;
/** Tired men swing off up to this much sooner still, and leave the player in the wind. */
export const LEADOUT_TIRED_PEEL_M = 160;
export const LEADOUT_PEEL_STEP_M = 30;
/** Teammates only sacrifice their own finish for a player who is this close. */
export const LEADOUT_SERVE_REACH_M = 60;
export const LEADOUT_SIT_UP_PCT = 0.1;
/** The train stops accelerating this far ahead of the bunch's midpoint: it leads the sprint, it does not attack. */
export const LEADOUT_CLEAR_M = 15;
/** Fresh legs hold the front of the bunch, this much further up. */
export const LEADOUT_FRESH_CLEAR_M = 12;
/** Share of the usual effort to bring the player forward that is left in empty legs. */
export const LEADOUT_TIRED_PUSH = 0.15;
/** Extra shelter behind a train with fresh legs: several men in line instead of one. */
export const LEADOUT_SHELTER = 0.10;
/** A fast train strings the bunch out: this much is taken off the run at the sprint of those behind it. */
export const LEADOUT_HOLDS_BUNCH = 0.12;

/** Still in the train: a mate without another job who has not done his pull yet. */
export function isTrainMan(m: LiveRiderSimState, director: RaceDirector | undefined, i: number): boolean {
  return (
    m.isTeammate === true && !m.isStar && !m.finished && !m.isBreakawayRider && !m.isSpent && !m.isHelpingPlayer &&
    m.leadoutPeelSide === undefined && (!director || director.move[i] === MOVE_NONE)
  );
}

/** The train of the player, front man first. Whoever is furthest up goes to the front, and later comers join at the back. */
export function lineUpTrain(t: Tick): void {
  const { riders, director, playerRef, totalDist, isTT, teamOrder, pelotonDist } = t;
  scratch.train.length = 0;
  let trainGapM = 0;
  if (teamOrder === 'leadout' && playerRef && !isTT && totalDist - playerRef.distanceM >= SPRINT_WINDUP_M) {
    for (let i = 0; i < riders.length; i++) {
      if (isTrainMan(riders[i], director, i) && Math.abs(riders[i].distanceM - playerRef.distanceM) < LEADOUT_SERVE_REACH_M) scratch.train.push(i);
    }
    // The lead-out man lets the others go first
    scratch.train.sort((a, b) => firstChoice(riders[a], 'leadout') - firstChoice(riders[b], 'leadout') || riders[b].distanceM - riders[a].distanceM);
    if (scratch.train.length > 0 && director) {
      // He keeps the front until he swings off, whoever may be level with him for a moment
      const k = scratch.train.indexOf(director.trainLead);
      if (k > 0 && riders[director.trainLead].distanceM > playerRef.distanceM - 6) scratch.train.unshift(...scratch.train.splice(k, 1));
      director.trainLead = scratch.train[0];
    }
    let nearestM = Infinity;
    for (const i of scratch.train) {
      const aheadM = riders[i].distanceM - playerRef.distanceM;
      if (aheadM > 0.5) nearestM = Math.min(nearestM, aheadM);
    }
    trainGapM = nearestM < Infinity ? nearestM - 2.4 : 0;
    if (scratch.train.length > 0 && trainGapM < 5 && riders[scratch.train[0]].distanceM > pelotonDist - 2) t.pelotonTempoMult = Math.max(t.pelotonTempoMult, TRAIN_BUNCH_TEMPO);
  } else if (teamOrder !== 'leadout' && playerRef && totalDist - playerRef.distanceM > LEADOUT_RUN_IN_M) {
    // A man who pulled too early can work again once he has got his breath back
    for (let i = 0; i < riders.length; i++) {
      const m = riders[i];
      if (m.leadoutPeelSide !== undefined && m.wPrimeJ > m.wPrimeMaxJ * 0.6) m.leadoutPeelSide = undefined;
    }
  }
  t.trainGapM = trainGapM;
}
