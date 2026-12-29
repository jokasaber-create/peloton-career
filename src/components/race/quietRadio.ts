import { coachRead, crackLine, isResultFocusedRace } from '../../engine/coachVoice';
import { CourseSpline } from '../../engine/CourseSpline';
import { CrackWatch } from '../../engine/crackWatch';
import { GapTrend } from '../../engine/gapTrend';
import { MessageQueue, RaceMessage } from '../../engine/messageQueue';
import { AdvicePlace, OrderAdvisor } from '../../engine/orderAdvice';
import { escortUntilM, findEscort, PelotonStepMetrics } from '../../engine/pelotonAI';
import { RaceDirector } from '../../engine/raceDirector';
import { NextAction, NextActionInput } from '../../engine/raceHud';
import { createReaderInput, RaceReader } from '../../engine/raceReader';
import { RaceStoryRecorder } from '../../engine/raceTracker';
import { StartBoxState } from '../../engine/startBox';
import { AudioEngine } from '../../renderer/AudioEngine';
import { CoachSpeaker } from '../../renderer/CoachSpeaker';
import { CareerState, LiveRiderSimState, StageDefinition, TeamOrder } from '../../types/game';
import { formatSurname } from '../../utils/format';
import { PaceHud } from './hudState';
import { RaceRadio } from './raceRadio';
import { RaceSession } from './raceSession';

interface QuietRadioDeps {
  session: RaceSession;
  radio: Pick<RaceRadio, 'say'>;
  reader: RaceReader;
  messages: MessageQueue;
  speaker: Pick<CoachSpeaker, 'say'>;
  audio: Pick<AudioEngine, 'playRadio'>;
  story: Pick<RaceStoryRecorder, 'shelter' | 'moment'>;
  startBox: Pick<StartBoxState, 'active'>;
  spline: CourseSpline;
  activeRiders: LiveRiderSimState[];
  stepMetrics: PelotonStepMetrics;
  director: RaceDirector;
  actionInput: NextActionInput;
  breakTrend: GapTrend;
  role: CareerState['role'];
  tier: StageDefinition['tier'];
  ftp: number;
  sprintMult: number;
  isUphillFinish: boolean;
  findAdvicePlace: (playerM: number) => AdvicePlace | null;
  getOrder: () => TeamOrder;
}

/** How things stand on the screen right now. */
interface ScreenRead {
  power3sW: number;
  pace: PaceHud | null;
  nextAction: NextAction | null;
  isLoose: boolean;
  isBridgingOver: boolean;
  isDropped: boolean;
  shownMessage: RaceMessage | null;
  hudDt: number;
}

/** The coach between the big moments: reads the race, names riders who crack and advises an order. Returns the wind cue, if any. */
export function createQuietRadio({ session, radio, reader, messages, speaker, audio, story, startBox, spline, activeRiders, stepMetrics, director, actionInput, breakTrend, role, tier, ftp, sprintMult, isUphillFinish, findAdvicePlace, getOrder }: QuietRadioDeps) {
  const { say } = radio;
  const readerInput = createReaderInput();
  const crackWatch = new CrackWatch(director, activeRiders, spline.totalLengthM);
  const advisor = new OrderAdvisor();
  const advisedEscort = (player: LiveRiderSimState, leftM: number): string | null => {
    const i = leftM > escortUntilM(spline.totalLengthM) ? findEscort(director, activeRiders, player) : -1;
    return i >= 0 ? formatSurname(activeRiders[i].name) : null;
  };

  return (player: LiveRiderSimState, { power3sW, pace, nextAction, isLoose, isBridgingOver, isDropped, shownMessage, hudDt }: ScreenRead): NextAction | null => {
    const leftM = spline.totalLengthM - player.distanceM;
    const isInBunch = player.groupLabel === 'Peloton' && isLoose && actionInput.spot.kind === 'bunch' && !isBridgingOver;
    const isOffClimb = pace === null && player.gradePct < 3;
    if (isInBunch && isOffClimb && leftM > 1500) story.shelter(player.draftFactor, hudDt, player.position);
    let hasFollower = false;
    for (let i = 0; i < activeRiders.length; i++) {
      const behindM = player.distanceM - activeRiders[i].distanceM;
      if (!activeRiders[i].isPlayer && behindM > 0 && behindM < 15) hasFollower = true;
    }
    readerInput.nowSec = session.elapsedSec;
    readerInput.leftM = leftM;
    readerInput.playerM = player.distanceM;
    readerInput.isQuiet = isInBunch && !(!session.calledThreeKm && leftM > 3000 && leftM < 3250) && isOffClimb && nextAction === null && !((stepMetrics.crosswind ?? 0) > 0) && power3sW < ftp * 1.15;
    readerInput.hasFollower = hasFollower;
    readerInput.isInFrontHalf = player.distanceM >= stepMetrics.pelotonDist;
    readerInput.isWorking =
      getOrder() === 'chase' || getOrder() === 'leadout' ||
      session.objectives.some(
        (o) =>
          !o.completed &&
          ((o.type === 'pull_front' && !isResultFocusedRace(session.objectives, role)) ||
            (o.type === 'chase_breakaway' && stepMetrics.isBreakEstablished === true))
      );
    readerInput.draft = player.draftFactor;
    readerInput.draftSavedW = player.draftWattsSaved;
    readerInput.powerW = power3sW;
    readerInput.easeW = Math.round((ftp * 0.6) / 5) * 5;
    readerInput.gradePct = player.gradePct;
    readerInput.place = player.position;
    readerInput.stretch = stepMetrics.playerStretch ?? 0;
    readerInput.breakGapSec =
      stepMetrics.isBreakEstablished && director.isBreakAnnounced && !stepMetrics.isPlayerInBreak && stepMetrics.breakawayCount > 0
        ? stepMetrics.breakawayGapSec
        : null;
    const windCue = startBox.active ? null : reader.windCue(readerInput);
    const read = startBox.active ? null : reader.read(readerInput);
    if (read) {
      const line = coachRead(read);
      messages.push(line.screen, 'radio', session.elapsedSec, 1, 7);
      audio.playRadio('info');
      speaker.say(line.spoken, 2);
    }
    const crack = startBox.active ? null : crackWatch.update(session.elapsedSec);
    if (crack) {
      const line = crackLine(crack, role === 'sprinter');
      reader.noteMessage(session.elapsedSec);
      messages.push(line.screen, 'radio', session.elapsedSec, 2, 7);
      audio.playRadio('info');
      say(line.spoken, 3);
      if (crack.kind === 'dropped') story.moment(player.distanceM, `${crack.names.join(' and ')} dropped, you stayed`, 2);
    }
    const advice = startBox.active
      ? null
      : advisor.update({
          nowSec: session.elapsedSec,
          order: getOrder(),
          role,
          tier,
          objectives: session.objectives,
          riders: activeRiders,
          playerM: player.distanceM,
          leftM,
          isInBunch: isInBunch && !isDropped,
          isQuiet: nextAction === null && windCue === null && shownMessage === null && !read && !crack && isOffClimb && power3sW < ftp * 1.15,
          isUrgent: nextAction?.isUrgent === true || (shownMessage !== null && shownMessage.priority >= 3),
          breakGapSec: readerInput.breakGapSec,
          closingSecPerKm: breakTrend.closingSecPerKm(),
          isSprintFinish: director.isFlat && !isUphillFinish,
          sprintMult,
          linePlace: player.linePlace ?? 1,
          place: findAdvicePlace(player.distanceM),
          escortName: advisedEscort(player, leftM),
        });
    if (advice) {
      reader.noteMessage(session.elapsedSec);
      messages.push(advice.screen, 'radio', session.elapsedSec, 1, 7);
      audio.playRadio('info');
      say(advice.spoken, 3); // it is about now, so it must not be lost behind small talk
    }
    return windCue;
  };
}
