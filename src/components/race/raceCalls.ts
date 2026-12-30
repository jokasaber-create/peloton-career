import { CourseSpline } from '../../engine/CourseSpline';
import { PelotonStepMetrics } from '../../engine/pelotonAI';
import { missedLine, raceRoll, spokenBriefing, spokenClimb, spokenDistance, spokenJobDone, spokenReminder } from '../../engine/coachVoice';
import { attackText, MOVE_ATTACK, RaceDirector } from '../../engine/raceDirector';
import { isAttackOutOfReach } from '../../engine/raceReader';
import { overallNote } from '../../engine/tourPlay';
import { AudioEngine } from '../../renderer/AudioEngine';
import { CareerState, LiveRiderSimState, StageDefinition, TeamOrder } from '../../types/game';
import { formatSurname } from '../../utils/format';
import { RaceRadio } from './raceRadio';
import { RaceSession } from './raceSession';

/** A job to be well placed at a point: said this far before it, while there is still time to move up. */
const PLACE_WARN_M = 700;
export const CROSSWIND_WARN_M = 400;
/** Shelter for everybody from here to the front. */
const WELL_PLACED = 12;
const SAME_ATTACK_SEC = 8;

interface CallDeps {
  session: RaceSession;
  radio: RaceRadio;
  audio: Pick<AudioEngine, 'playBell' | 'playObjectiveChime'>;
  career: Pick<CareerState, 'riderName' | 'role' | 'seasonNumber' | 'calendarIndex' | 'rival'>;
  stage: StageDefinition;
  spline: CourseSpline;
  activeRiders: LiveRiderSimState[];
  stepMetrics: PelotonStepMetrics;
  director: RaceDirector | undefined;
  /** Climbs that are called as they come, each once. */
  climbCalls: Array<{ startM: number; endM: number; avgGradePct: number; isCalled: boolean }>;
  getOrder: () => TeamOrder;
  resetOrder: () => void;
}

/** The lines that belong to a moment or a place in the race, each said once. Every method runs at the physics rate. */
export function createRaceCalls({ session, radio, audio, career, stage, spline, activeRiders, stepMetrics, director, climbCalls, getOrder, resetOrder }: CallDeps) {
  const { say, showToast, sayRadio } = radio;
  const race = career.seasonNumber * 5 + career.calendarIndex;
  const announcedObjectives = new Set<string>();
  const missedLines = new Set<string>();
  const announcedAttackers = new Set<string>();
  let radioSeq = 0;
  let ordersDone = 0;
  let escortsDone = 0;
  let attackRadioSec = -Infinity;
  let starRadioSec = -Infinity;
  const rivalId = career.rival?.riderId;
  let announcedBreakClosing = false;
  let announcedFlamme = false;
  let hasReminded = false;
  let hasWarnedPlace = false;
  /** Metres to the nearest attacker ahead of the player. */
  const nearestAttackM = (player: LiveRiderSimState) => {
    let m = Infinity;
    for (let i = 0; i < activeRiders.length; i++) {
      if (director?.move[i] !== MOVE_ATTACK || activeRiders[i].isPlayer) continue;
      m = Math.min(m, Math.max(0, activeRiders[i].distanceM - player.distanceM));
    }
    return m;
  };

  return {
    /** Jobs done, and lines that went by without a result. */
    objectives(player: LiveRiderSimState, isTenth: boolean) {
      for (let oi = 0; oi < session.objectives.length; oi++) {
        const o = session.objectives[oi];
        if (o.completed && !announcedObjectives.has(o.id)) {
          announcedObjectives.add(o.id);
          audio.playObjectiveChime();
          showToast(`OBJECTIVE DONE: ${o.title}`, 'good', 2, 14);
          say(spokenJobDone(raceRoll(race, oi)), 3);
        }
      }
      if (isTenth && spline.totalLengthM - player.distanceM > 700) {
        for (const o of session.objectives) {
          if ((o.type !== 'sprint_top' && o.type !== 'kom_top') || o.completed || missedLines.has(o.id)) continue;
          const lineType = o.type === 'sprint_top' ? 'sprint' : 'kom';
          if ((lineType === 'sprint' ? session.sprintBestRank : session.komBestRank) === null) continue;
          if (stage.lines.some((l) => l.type === lineType && l.distKm * 1000 * spline.scaleFactor > player.distanceM)) continue;
          missedLines.add(o.id);
          if (!session.isPlayerDropped) say(missedLine(raceRoll(race)), 3);
        }
      }
    },

    /** What the team and the race director say about attacks and breaks. */
    road(player: LiveRiderSimState) {
      if (director && director.ordersDone !== ordersDone) {
        ordersDone = director.ordersDone;
        if (getOrder() === 'attack') resetOrder();
      }
      if (director && director.escortsDone !== escortsDone) {
        escortsDone = director.escortsDone;
        if (getOrder() === 'leadout') resetOrder();
      }
      if (director && director.radioSeq !== radioSeq) {
        radioSeq = director.radioSeq;
        const isAttack = director.radio.includes('attack');
        if (isAttack) attackRadioSec = session.elapsedSec;
        const isBig = director.radio.startsWith('BREAK') || director.radio.startsWith('You ') || director.radio.startsWith('The break');
        // An attack out of sight is no news to a rider who has lost the bunch
        if (!(isAttack || / jumps after | tries to bridge /.test(director.radio)) || director.radio.startsWith('You ') || !isAttackOutOfReach(session.isPlayerDropped, nearestAttackM(player)))
          sayRadio(director.radio, isAttack ? 'alert' : isBig ? 'good' : 'info', isBig ? 3 : isAttack ? 2 : 1);
      } else if (!announcedBreakClosing && session.breakawayFormed && stepMetrics.isBreakEstablished && stepMetrics.breakawayGapSec < 10) {
        announcedBreakClosing = true;
        if (!stepMetrics.isPlayerInBreak) showToast('BREAK UNDER 10s', 'race', 2);
      }
      if (
        stepMetrics.activeAttackerName &&
        !announcedAttackers.has(stepMetrics.activeAttackerName)
      ) {
        announcedAttackers.add(stepMetrics.activeAttackerName);
        const star = activeRiders.find((r) => r.name === stepMetrics.activeAttackerName);
        const aheadM = star ? star.distanceM - player.distanceM : 0;
        // The radio may have named him a moment ago
        const isNamed = session.elapsedSec - attackRadioSec < 10 && director?.radio.includes(formatSurname(stepMetrics.activeAttackerName));
        // Three stars who go together are one attack, not three
        const isSameAttack = session.elapsedSec - starRadioSec < SAME_ATTACK_SEC && star?.id !== rivalId;
        if (!isNamed && !isSameAttack && spline.totalLengthM - player.distanceM > 400 && !isAttackOutOfReach(session.isPlayerDropped, aheadM)) {
          starRadioSec = session.elapsedSec;
          sayRadio(attackText(stepMetrics.activeAttackerName, aheadM) + (star && director ? overallNote(director.tour, activeRiders.indexOf(star)) : ''), 'alert', 3);
        }
      }
    },

    /** The briefing, the climbs and the last kilometres. */
    distance(player: LiveRiderSimState, isTenth: boolean) {
      const toGoM = spline.totalLengthM - player.distanceM;
      if (!session.hasBriefed && session.elapsedSec > 1.5) {
        session.hasBriefed = true;
        say(spokenBriefing(session.objectives, career.riderName.split(' ')[0], Math.random(), career.role), 3);
      }
      if (!session.calledThreeKm && spline.totalLengthM > 4500 && toGoM <= 3000 && stage.format === 'road') {
        session.calledThreeKm = true;
        say(spokenDistance(3, stage.biome !== 'alpine' && stage.biome !== 'hills', session.isPlayerDropped ? 'dropped' : stepMetrics.isPlayerInBreak ? 'front' : 'bunch', raceRoll(race)), 3);
      }
      if (!hasReminded && !session.isPlayerDropped && Math.abs(player.distanceM - stepMetrics.pelotonDist) < 40 && player.distanceM > spline.totalLengthM * 0.55 && player.distanceM < spline.totalLengthM * 0.8 && toGoM > 1200 && Math.abs(toGoM - 3000) > 300) {
        hasReminded = true;
        say(session.objectives.map((o) => spokenReminder(o, session.objectives, career.role)).find((x) => x !== null) ?? null, 3);
      }
      if (!hasWarnedPlace && isTenth) {
        const job = session.objectives.find((o) => o.type === 'place_at' && !o.isSettled);
        const leftM = job ? ((job.atPct ?? 80) / 100) * spline.totalLengthM - player.distanceM : Infinity;
        if (job && leftM < PLACE_WARN_M && leftM > 200 && player.position > job.targetValue && !session.isPlayerDropped && !stepMetrics.isPlayerInBreak) {
          hasWarnedPlace = true;
          sayRadio(`Move up now. The Top ${job.targetValue} counts in ${Math.round(leftM / 50) * 50} m`, 'alert', 3);
        }
      }
      for (let ci = 0; ci < climbCalls.length; ci++) {
        const c = climbCalls[ci];
        if (c.isCalled || c.startM - player.distanceM > 350) continue;
        c.isCalled = true;
        if (c.startM - player.distanceM > 60) say(spokenClimb(c.endM - c.startM, c.avgGradePct, announcedFlamme, raceRoll(race, ci)), 3);
      }
      if (!announcedFlamme && spline.totalLengthM > 1000 && spline.totalLengthM - player.distanceM <= 1000) {
        announcedFlamme = true;
        showToast('LAST KILOMETRE', 'race', 4);
        audio.playBell();
        say(spokenDistance(1, false, 'bunch', raceRoll(race)), 4);
      }
    },

    /** One warning before each crosswind sector. */
    crosswinds(player: LiveRiderSimState) {
      for (let ci = 0; ci < session.crosswinds.length; ci++) {
        const c = session.crosswinds[ci];
        if (c.isAnnounced || c.startM - player.distanceM > CROSSWIND_WARN_M) continue;
        c.isAnnounced = true;
        if (!session.isPlayerDropped) sayRadio(`Crosswind on the ${c.label}. ${(player.linePlace ?? player.position) <= WELL_PLACED ? 'You are well placed, stay there' : 'The bunch will split, so be in the first 15'}`, 'alert', 3);
      }
    },
  };
}
