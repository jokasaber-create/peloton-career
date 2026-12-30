import { spokenSprintCue, spokenWheel } from '../../engine/coachVoice';
import { CourseSpline } from '../../engine/CourseSpline';
import { ContactHold } from '../../engine/cueHold';
import { PlayerGroups, raceGapSec, readBunchBehind, readGroups } from '../../engine/groups';
import { isTrainMan } from '../../engine/peloton/leadout';
import { PelotonStepMetrics } from '../../engine/pelotonAI';
import { MOVE_ATTACK, RaceDirector } from '../../engine/raceDirector';
import { RaceStoryRecorder } from '../../engine/raceTracker';
import { hasTrain } from '../../engine/rivalTrains';
import {
  COACH_COMPANY_M,
  SprintCoachInput,
  SprintCoachState,
  SprintCue,
  sprintGoDistanceM,
  updateSprintCoach,
  updateWheel,
  followTrain,
  WheelState,
  WHEEL_FROM_M,
} from '../../engine/sprintCoach';
import { AudioEngine } from '../../renderer/AudioEngine';
import { RaceSceneController } from '../../renderer/RaceScene';
import { LiveRiderSimState, StageDefinition, TeamOrder } from '../../types/game';
import { formatSurname } from '../../utils/format';
import { RaceRadio } from './raceRadio';
import { RaceSession } from './raceSession';

/** A first rider of the bunch this far up the road is not somebody to move up to. */
const FRONT_GONE_M = 60;
/** On the last metres there is no road left to pass a whole line of riders either. */
const LATE_MOVE_UP_M = 800;
/** Own lead-out man this close ahead: the player is in the train. */
const TRAIN_WHEEL_M = 9;
/** Seconds between two spoken words about wheels before a sprint. */
const WAIT_CUE_VOICE_SEC = 30;

/** Nobody is sent to another wheel this short before the GO. */
const WHEEL_BEFORE_GO_SEC = 12;

interface SprintCueDeps {
  session: RaceSession;
  radio: Pick<RaceRadio, 'say' | 'sayRadio'>;
  audio: Pick<AudioEngine, 'playBeep'>;
  scene: Pick<RaceSceneController, 'wheelRiderId'>;
  story: Pick<RaceStoryRecorder, 'go'>;
  spline: CourseSpline;
  activeRiders: LiveRiderSimState[];
  stepMetrics: PelotonStepMetrics;
  director: RaceDirector | undefined;
  /** Shared with the radio, which keeps quiet in the sprint. */
  sprintCoach: SprintCoachState;
  /** Filled in here, read by the rest of the race screen. */
  groups: PlayerGroups;
  wheel: WheelState;
  ftp: number;
  getOrder: () => TeamOrder;
}

/** Road races, at the pace of the screen: who is around the player, the sprint coach and the wheel to follow. */
export function createSprintCueReader({ session, radio, audio, scene, story, spline, activeRiders, stepMetrics, director, sprintCoach, groups, wheel, ftp, getOrder }: SprintCueDeps) {
  const { say, sayRadio } = radio;
  const contact = new ContactHold();
  const coachInput: SprintCoachInput = {
    elapsedSec: 0,
    finishM: Infinity,
    intermediateM: Infinity,
    speedMs: 0,
    gradePct: 0,
    powerW: 0,
    ftp,
    companyCount: 0,
    groupPlace: 1,
    hasWheelAhead: false,
  };
  let announcedLeadoutGo = false;
  let waitCueSaidSec = -Infinity;
  const isTrainSprinter = (i: number) => !!director && hasTrain(director.rivalTrains, i);
  const isOwnTrainMan = (i: number) => isTrainMan(activeRiders[i], director, i);
  const isMovingRider = (i: number) => director?.move[i] === MOVE_ATTACK;

  return (player: LiveRiderSimState, nextLine: StageDefinition['lines'][number] | undefined, hasWheelAhead: boolean): SprintCue | null => {
    readGroups(activeRiders, groups, raceGapSec);
    if (director) readBunchBehind(activeRiders, player, director.bunchFrontM, groups);
    const isDropped = contact.update(player.groupLabel === 'Dropped' && groups.headM < stepMetrics.pelotonDist, session.elapsedSec);
    session.isPlayerDropped = isDropped;
    let company = 0;
    let ahead = 0;
    let isServed = false;
    let isBehindMate = false;
    for (let i = 0; i < activeRiders.length; i++) {
      const o = activeRiders[i];
      const dx = o.distanceM - player.distanceM;
      if (o.isPlayer || Math.abs(dx) > COACH_COMPANY_M) continue;
      company++;
      if (dx > 0) ahead++;
      if (o.leadoutPeelSide !== undefined) isServed = true;
      else if (o.isTeammate && !o.isStar && !o.isBreakawayRider && dx > 0 && dx < TRAIN_WHEEL_M) isBehindMate = true;
    }
    const prevCue = sprintCoach.cue;
    coachInput.elapsedSec = session.elapsedSec;
    coachInput.finishM = spline.totalLengthM - player.distanceM;
    coachInput.intermediateM =
      nextLine?.type === 'sprint'
        ? nextLine.distKm * 1000 * spline.scaleFactor - player.distanceM
        : Infinity;
    coachInput.speedMs = player.speedMs;
    coachInput.gradePct = player.gradePct;
    coachInput.powerW = player.powerW;
    coachInput.companyCount = company;
    coachInput.groupPlace = ahead + 1;
    coachInput.hasWheelAhead = hasWheelAhead;
    coachInput.isDropped = isDropped;
    coachInput.isFrontGone = !!director && director.bunchFrontM - player.distanceM > FRONT_GONE_M && (groups.groupNumber > 1 || coachInput.finishM < LATE_MOVE_UP_M);
    coachInput.isInTrain = isBehindMate && getOrder() === 'leadout';
    const sprintCue = updateSprintCoach(sprintCoach, coachInput);
    // From the GO on there is no wheel to look for
    const isOpen =
      !!director?.isFlat &&
      coachInput.finishM <= WHEEL_FROM_M &&
      coachInput.finishM > sprintGoDistanceM(player.speedMs, player.gradePct) &&
      sprintCue !== 'wind_up' && sprintCue !== 'go' && sprintCue !== 'keep_pushing' && sprintCue !== 'to_the_line' &&
      !isDropped && !director.playerInBreak && !director.playerInMove && !stepMetrics.isPlayerInGutter &&
      groups.finishedCount === 0;
    const canPickWheel = coachInput.finishM > sprintGoDistanceM(player.speedMs, player.gradePct) + player.speedMs * WHEEL_BEFORE_GO_SEC;
    // His own men first; once they are spent, the best wheel that is left
    const hasOwnTrain = isOpen && getOrder() === 'leadout' && followTrain(wheel, activeRiders, player, isOwnTrainMan);
    if (!hasOwnTrain && updateWheel(wheel, activeRiders, player, isTrainSprinter, isMovingRider, isOpen, session.elapsedSec, canPickWheel)) {
      say(spokenWheel(formatSurname(activeRiders[wheel.target].name)), 3);
    }
    scene.wheelRiderId = wheel.target >= 0 ? activeRiders[wheel.target].id : null;
    if (sprintCoach.target === 'finish' && (sprintCue === 'go' || sprintCue === 'keep_pushing')) story.go(sprintCue === 'go' ? coachInput.finishM : sprintGoDistanceM(player.speedMs, player.gradePct));
    const isWaitCue = sprintCue === 'move_up' || sprintCue === 'find_wheel' || sprintCue === 'hold_wheel';
    // The place in a nervous bunch changes all the time; the screen follows it, the voice does not
    const isTooSoon = isWaitCue && sprintCue !== 'move_up' && session.elapsedSec - waitCueSaidSec < WAIT_CUE_VOICE_SEC;
    const isTrainGo = sprintCue === 'go' && prevCue !== 'go' && !announcedLeadoutGo && isServed && sprintCoach.target === 'finish' && getOrder() === 'leadout';
    if (sprintCue !== null && sprintCue !== prevCue && !isTooSoon && !(isWaitCue && wheel.target >= 0 && wheel.aheadM > 0.5)) {
      if (isWaitCue) waitCueSaidSec = session.elapsedSec;
      // The train has its own word for it
      if (!isTrainGo) say(spokenSprintCue(sprintCue, sprintCoach.target === 'finish', Math.random(), player.position <= 12), sprintCue === 'go' ? 5 : 3);
    }
    if (sprintCue === 'go' && prevCue !== 'go') {
      audio.playBeep(980, 0.3, 0.24);
      if (isTrainGo) {
        announcedLeadoutGo = true;
        sayRadio('Your turn, GO!', 'good', 5);
      }
    }
    return sprintCue;
  };
}
