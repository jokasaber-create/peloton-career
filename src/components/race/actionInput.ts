import { escortUntilM, findEscort, PelotonStepMetrics } from '../../engine/pelotonAI';
import { ContactHold, MoveQuestion } from '../../engine/cueHold';
import { CourseSpline } from '../../engine/CourseSpline';
import { PlayerGroups } from '../../engine/groups';
import { planSolo } from '../../engine/pacing';
import { secondEchelonSec } from '../../engine/peloton/echelon';
import { isAtSprint, MOVE_ATTACK, RaceDirector } from '../../engine/raceDirector';
import {
  createNextActionInput,
  findOpenMove,
  isBridgingToBreak,
  isLooseOnRoad,
  NextActionInput,
  RoadSpot,
  spotPlayer,
} from '../../engine/raceHud';
import { SprintCoachState, SprintCue, WheelState } from '../../engine/sprintCoach';
import { LiveRiderSimState, TeamOrder } from '../../types/game';
import { formatSurname } from '../../utils/format';
import { PaceHud } from './hudState';
import { CROSSWIND_WARN_M } from './raceCalls';
import { RaceSession } from './raceSession';

/** So far past an intermediate sprint the rider still rolls out of it. */
const SPRINT_COAST_M = 350;
const COBBLES_WARN_M = 250;
const SURGE_SEC = 2;
const BUNCH_SPOT: RoadSpot = { kind: 'bunch' };
const DROPPED_SPOT: RoadSpot = { kind: 'dropped' };
const round5 = (w: number) => Math.round(w / 5) * 5;

interface ActionInputDeps {
  session: RaceSession;
  director: RaceDirector;
  activeRiders: LiveRiderSimState[];
  spline: CourseSpline;
  stepMetrics: PelotonStepMetrics;
  groups: PlayerGroups;
  wheel: WheelState;
  sprintCoach: Pick<SprintCoachState, 'target'>;
  cobbles: Array<{ startM: number; endM: number }>;
  roughWord: string | undefined;
  ftp: number;
  getOrder: () => TeamOrder;
  wantsAway: () => boolean;
}

/** Collects what the next action is picked from. One input object is filled in again and again. */
export function createActionReader({ session, director, activeRiders, spline, stepMetrics, groups, wheel, sprintCoach, cobbles, roughWord, ftp, getOrder, wantsAway }: ActionInputDeps) {
  const actionInput: NextActionInput = { ...createNextActionInput(), roughWord };
  /** Where the player stands, for the rest of the race screen too. */
  const place = { isLoose: false, isBridgingOver: false };
  const isMovingRider = (i: number) => director.move[i] === MOVE_ATTACK;
  let wasInGutter = false;
  // One hard turn of the pedals to keep a wheel is not a wish to go with an attack
  const surge = new ContactHold(SURGE_SEC);
  const question = new MoveQuestion();

  const update = (player: LiveRiderSimState, power3sW: number, pace: PaceHud | null, sprintCue: SprintCue | null, isGapShown: boolean) => {
    const leftM = spline.totalLengthM - player.distanceM;
    // With riders home already there is no front to move up to
    actionInput.sprintCue = groups.finishedCount > 0 && sprintCue === 'move_up' ? null : sprintCue;
    actionInput.isForPoints = sprintCoach.target === 'intermediate';
    actionInput.leftM = leftM;
    actionInput.isGapShown = isGapShown;
    actionInput.breakCue = director.isPlayerBreakAnnounced ? director.playerCue : null;
    actionInput.isPaced = pace !== null;
    actionInput.breakTurnSec = director.playerTurnSec;
    actionInput.toWheelM = director.companionAheadM;
    const pullW = ftp * Math.max(0.85, Math.min(1.12, director.breakPacePct));
    actionInput.pullLowW = round5(pullW * 0.95);
    actionInput.pullHighW = round5(pullW * 1.05);
    // The wheels save about a third on the flat, much less once the road goes up
    const sitW = pullW * (player.gradePct > 3 ? 0.9 : 0.7);
    actionInput.sitLowW = round5(sitW * 0.93);
    actionInput.sitHighW = round5(sitW * 1.07);
    actionInput.easeW = round5(sitW * 0.85);
    actionInput.soloW = pace ? null : planSolo(leftM, player.speedMs, ftp);
    const attacker = director.breakAttacker >= 0 ? activeRiders[director.breakAttacker] : null;
    actionInput.breakAttackerName = attacker ? formatSurname(attacker.name) : null;
    actionInput.breakAttackerM = attacker ? attacker.distanceM - player.distanceM : 0;
    // Holding the target on a climb is not an attack
    const isSurging = surge.update(power3sW > Math.max(ftp * 1.1, pace ? pace.highW * 1.05 : 0), session.elapsedSec);
    const isLoose = isLooseOnRoad(director, activeRiders, player);
    const isBridgingOver = isBridgingToBreak(director);
    actionInput.spot = isLoose
      ? spotPlayer(director, activeRiders, player, groups.headM, stepMetrics.pelotonDist, session.wasOnBridge)
      : BUNCH_SPOT;
    // Whether he has lost the bunch is decided in one place, and the bunch behind has one gap
    const spot = actionInput.spot;
    if (spot.kind === 'bunch' && isLoose && session.isPlayerDropped) actionInput.spot = DROPPED_SPOT;
    else if (spot.kind === 'dropped' && !session.isPlayerDropped) actionInput.spot = BUNCH_SPOT;
    else if ((spot.kind === 'between' || spot.kind === 'clear') && groups.bunchBackM !== null) spot.bunchSec = groups.bunchBackSec;
    // A sprint for the intermediate line is not a wish to join the break
    if (actionInput.spot.kind === 'between' && !isSurging && !wantsAway() && isAtSprint(director, player.distanceM - SPRINT_COAST_M)) actionInput.spot.isBridgeOn = false;
    session.wasOnBridge = actionInput.spot.kind === 'between' && actionInput.spot.isBridgeOn;
    actionInput.openMove =
      director.moveActive && isLoose && !isBridgingOver && player.distanceM > stepMetrics.pelotonDist - 25
        ? findOpenMove(activeRiders, player.distanceM, isMovingRider)
        : null;
    if (actionInput.openMove?.hasMate && wantsAway()) actionInput.openMove.hasMate = false;
    // Once a team closes it down the coach says sit still, and with the train out there is another job
    if (getOrder() === 'leadout' || (director.chaseTeamIdx >= 0 && !wantsAway() && !isSurging)) actionInput.openMove = null;
    actionInput.openMove = question.update(actionInput.openMove, director.moveStartSec, isSurging, session.elapsedSec);
    actionInput.groupAheadSec = groups.aheadSec;
    actionInput.groupAheadSize = groups.aheadSize;
    actionInput.canCallHelp = director.canCallHelp;
    actionInput.isSurging = isSurging;
    actionInput.helperName = director.helper >= 0 ? formatSurname(activeRiders[director.helper].name) : null;
    actionInput.helperAheadM = director.helper >= 0 ? activeRiders[director.helper].distanceM - player.distanceM : 0;
    actionInput.linePlace = player.linePlace ?? 1;
    const escort = director.escort >= 0 ? activeRiders[director.escort] : null;
    actionInput.escort = escort ? { name: formatSurname(escort.name), aheadM: escort.distanceM - player.distanceM, sideM: escort.lateralOffsetM - player.lateralOffsetM } : null;
    actionInput.crosswindInM = null;
    for (let ci = 0; ci < session.crosswinds.length; ci++) {
      const inM = session.crosswinds[ci].startM - player.distanceM;
      if (inM > 0 && inM <= CROSSWIND_WARN_M) actionInput.crosswindInM = inM;
    }
    actionInput.cobblesInM = null;
    actionInput.isOnCobbles = false;
    for (let ci = 0; ci < cobbles.length; ci++) {
      const inM = cobbles[ci].startM - player.distanceM;
      if (inM > 0 && inM <= COBBLES_WARN_M) actionInput.cobblesInM = inM;
      else if (inM <= 0 && player.distanceM < cobbles[ci].endM) actionInput.isOnCobbles = true;
    }
    const isPlaceAsked = actionInput.crosswindInM !== null || actionInput.cobblesInM !== null;
    actionInput.canBringUp = isPlaceAsked && leftM > escortUntilM(spline.totalLengthM) && findEscort(director, activeRiders, player) >= 0;
    let gapAheadM = Infinity;
    if (actionInput.isOnCobbles) {
      for (let i = 0; i < activeRiders.length; i++) {
        const m = activeRiders[i].distanceM - player.distanceM;
        if (!activeRiders[i].isPlayer && m > 0 && m < gapAheadM) gapAheadM = m;
      }
    }
    actionInput.gapAheadM = gapAheadM;
    const isInGutter = !!stepMetrics.isPlayerInGutter && isLoose;
    actionInput.isInGutter = isInGutter && wasInGutter;
    wasInGutter = isInGutter;
    actionInput.secondEchelonSec = secondEchelonSec(director);
    const target = wheel.target >= 0 ? activeRiders[wheel.target] : null;
    actionInput.wheel = target && wheel.aheadM > 0.5 ? { name: formatSurname(target.name), aheadM: wheel.aheadM, sideM: wheel.sideM, isOn: wheel.isOn } : null;
    place.isLoose = isLoose;
    place.isBridgingOver = isBridgingOver;
    return place;
  };
  return { actionInput, update };
}
