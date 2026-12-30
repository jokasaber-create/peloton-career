import { TEAMS_2026 } from '../../../data/teamsAndRiders';
import { applyEffectivePower, computeAbilityMultipliers, computeEquipmentStats } from '../../../engine/physiology';
import { racePrep } from '../../../engine/career';
import { CourseSpline } from '../../../engine/CourseSpline';
import { ChaserHold, CueHold, SituationHold } from '../../../engine/cueHold';
import { GapClock } from '../../../engine/gapClock';
import { GapTrend } from '../../../engine/gapTrend';
import { createPlayerGroups, PlayerGroups } from '../../../engine/groups';
import { MessageQueue, RaceMessage } from '../../../engine/messageQueue';
import { evaluateObjectives, planStageObjectives } from '../../../engine/objectives';
import { AdvicePlace, PLACE_WINDOW_M } from '../../../engine/orderAdvice';
import { findClimbs, planCoursePacing } from '../../../engine/pacing';
import { paveRaceSectors, PelotonStepContext, PelotonStepMetrics, stepPelotonSimulation } from '../../../engine/pelotonAI';
import { getRaceDirector, RaceDirector, stageNow } from '../../../engine/raceDirector';
import { NextAction, pickNextAction, RoadSpot, Situation } from '../../../engine/raceHud';
import { RaceReader, RoadFeature } from '../../../engine/raceReader';
import { RaceStoryRecorder } from '../../../engine/raceTracker';
import { createSprintCoach, createWheelState, SprintCue } from '../../../engine/sprintCoach';
import { buildStartList, fieldProgressIn } from '../../../engine/startList';
import { CoachSpeaker } from '../../../renderer/CoachSpeaker';
import { CareerState, LiveRiderSimState, StageDefinition, TeamOrder } from '../../../types/game';
import { createActionReader } from '../actionInput';
import { createBreakawayLog } from '../breakawayLog';
import { HudState } from '../hudState';
import { readChasers, readMarkerDots, readNearbyRiders, readNearestAhead } from '../hudSnapshot';
import { createLineCalls } from '../lineCalls';
import { createQuietRadio } from '../quietRadio';
import { createRaceCalls } from '../raceCalls';
import { createPaceReader } from '../racePace';
import { createRaceRadio } from '../raceRadio';
import { createRaceSession } from '../raceSession';
import { RideMeters } from '../rideMeters';
import { readSituation } from '../roadSituation';
import { createSprintCueReader } from '../sprintCue';

/** Everything a rider reads and hears at one moment, next to the race it is about. */
export interface ScreenFrame {
  nowSec: number;
  leftM: number;
  player: LiveRiderSimState;
  riders: LiveRiderSimState[];
  director: RaceDirector;
  metrics: PelotonStepMetrics;
  groups: PlayerGroups;
  spot: RoadSpot;
  isDropped: boolean;
  situation: Situation | null;
  action: NextAction | null;
  sprintCue: SprintCue | null;
  message: RaceMessage | null;
  nearby: HudState['nearbyRiders'];
  chasers: HudState['chaserSummary'];
  dots: HudState['markerDots'];
}

/** How the rider rides: sits in the bunch, tries to get up the road, or goes with whatever the screen asks. */
export type RideStyle = 'sit' | 'attack' | 'coach';

export interface ScreenRaceOptions {
  stage: StageDefinition;
  career: CareerState;
  scale: number;
  seed: number;
  style: RideStyle;
  /** Hardest he can go outside a sprint, as a share of FTP. Below 1 he will lose the bunch. */
  maxPct: number;
  /** What the team is asked to do at this distance from the line. */
  order?: (leftM: number) => TeamOrder;
  /** Where in the bunch he rides, in metres ahead of its middle. */
  offsetM?: number;
  /** Changes the field before the start, for tired helpers and the like. */
  prepare?: (riders: LiveRiderSimState[]) => void;
  onFrame: (f: ScreenFrame) => void;
  /** Every line on screen, shown or not. */
  onMessage?: (text: string, nowSec: number, priority: number) => void;
  /** Every line meant for the ear, heard or not. */
  onSay?: (text: string, nowSec: number, priority: number) => void;
  onSpoken?: (text: string, nowSec: number) => void;
}

const DT = 1 / 20;
const HUD_STEPS = 4;
const quiet = new Proxy({}, { get: () => () => undefined }) as never;

/** A voice that takes as long as a person, on the clock of the race, so the real speaker decides what is heard. */
function withRaceVoice<T>(run: (voice: { advance: (nowSec: number) => void; spoken: Array<{ text: string; atSec: number }> }) => T): T {
  const g = globalThis as unknown as Record<string, unknown>;
  const kept = { window: g.window, SpeechSynthesisUtterance: g.SpeechSynthesisUtterance, localStorage: g.localStorage };
  const realNow = performance.now;
  let nowSec = 0;
  let talking: { onend?: () => void } | null = null;
  let endSec = 0;
  const spoken: Array<{ text: string; atSec: number }> = [];
  g.SpeechSynthesisUtterance = class { constructor(readonly text: string) {} };
  g.window = {
    setTimeout: () => 0,
    clearTimeout: () => undefined,
    speechSynthesis: {
      getVoices: () => [{ name: 'Ryan natural', lang: 'en-GB' }],
      cancel: () => { talking = null; },
      speak: (u: { text: string; onend?: () => void }) => {
        talking = u;
        endSec = nowSec + 0.4 + u.text.length * 0.062;
        spoken.push({ text: u.text, atSec: nowSec });
      },
    },
  };
  performance.now = () => nowSec * 1000;
  try {
    return run({
      spoken,
      advance: (t) => {
        nowSec = t;
        if (!talking || t < endSec) return;
        const done = talking;
        talking = null;
        done.onend?.();
      },
    });
  } finally {
    performance.now = realNow;
    for (const k of Object.keys(kept) as Array<keyof typeof kept>) if (kept[k] === undefined) delete g[k]; else g[k] = kept[k];
  }
}

/**
 * Rides one race with the parts of the race screen wired up as RaceView does, without a canvas.
 * Returns the place in the finish and the race time.
 */
export function rideRaceScreen({ stage, career, scale, seed, style, maxPct, order = () => 'sit_in', offsetM = -1, prepare, onFrame, onMessage, onSay, onSpoken }: ScreenRaceOptions): { place: number; sec: number } {
  return withRaceVoice((voice) => {
    const spline = new CourseSpline(stage, scale);
    const riders = buildStartList({ stage, career, spline, seed, ...racePrep(career, stage.id) });
    prepare?.(riders);
    const player = riders.find((r) => r.isPlayer)!;
    const session = createRaceSession(planStageObjectives(stage, career), new GapClock(riders, spline.totalLengthM));
    const director = getRaceDirector(riders)!;
    const ftp = career.calibration.ftp;
    const abilities = computeAbilityMultipliers(career.abilities);
    const equipment = computeEquipmentStats(career.equipped);
    const metrics: PelotonStepMetrics = {
      breakawayCount: 0, breakawayGapSec: 0, pelotonDist: 12, pelotonSpeedMs: 10, maxBreakDist: 0,
      playerToBreakM: null, playerToBreakSec: null, isBreakEstablished: false, isPlayerInBreak: false,
    };
    const windStage = stageNow(riders, stage);
    let wind = windStage.crosswindSectors;
    const readCrosswinds = () => (windStage.crosswindSectors ?? []).map((c) => ({ label: c.label, startM: c.fromKm * 1000 * scale, isAnnounced: false }));
    session.crosswinds = readCrosswinds();
    const climbs = findClimbs(spline).map((c) => ({ ...c, isCalled: false }));
    const cobbles = (paveRaceSectors(stage) ?? []).map((c) => ({ startM: c.fromKm * 1000 * scale, endM: c.toKm * 1000 * scale }));
    const features: RoadFeature[] = [
      ...climbs.map((c) => ({ kind: 'climb' as const, label: '', atM: c.startM })),
      ...stage.lines.filter((l) => l.type === 'sprint').map((l) => ({ kind: 'sprint' as const, label: l.label, atM: l.distKm * 1000 * scale })),
    ];
    const places = [
      ...session.crosswinds.map((c) => ({ kind: 'crosswind' as const, atM: c.startM })),
      ...cobbles.map((c) => ({ kind: 'cobbles' as const, atM: c.startM })),
      ...climbs.map((c) => ({ kind: 'climb' as const, atM: c.startM })),
    ].sort((a, b) => a.atM - b.atM);
    const findAdvicePlace = (playerM: number): AdvicePlace | null => {
      const next = places.find((p) => p.atM - playerM >= PLACE_WINDOW_M[p.kind][0]);
      return next ? { kind: next.kind, inM: next.atM - playerM } : null;
    };
    const messages = new MessageQueue();
    if (onMessage) {
      const push = messages.push.bind(messages);
      messages.push = (text, tone, nowSec, priority = 1, shelfSec = 8) => {
        onMessage(text, nowSec, priority);
        push(text, tone, nowSec, priority, shelfSec);
      };
    }
    const speaker = new CoachSpeaker(() => undefined);
    if (onSay) {
      const say = speaker.say.bind(speaker);
      speaker.say = (text, priority = 2, canRepeat = false) => {
        if (text) onSay(text, session.elapsedSec, priority);
        say(text, priority, canRepeat);
      };
    }
    const sprintCoach = createSprintCoach();
    const reader = new RaceReader(features);
    const groups = createPlayerGroups();
    const wheel = createWheelState();
    const audio = quiet as never;
    const radio = createRaceRadio({ session, reader, messages, speaker, audio, sprintCoach, teamNames: new Map(TEAMS_2026.map((t) => [t.code, t.shortName])), role: career.role });
    const getOrder = () => order(spline.totalLengthM - player.distanceM);
    const calls = createRaceCalls({ session, radio, audio, career, stage, spline, activeRiders: riders, stepMetrics: metrics, director, climbCalls: climbs, getOrder, resetOrder: () => undefined });
    const story = new RaceStoryRecorder(ftp, spline.totalLengthM);
    const breakaway = createBreakawayLog(session, metrics, director, 0);
    const readPace = createPaceReader(planCoursePacing(stage, spline, career.calibration, equipment.bikeWeightKg), false, spline.totalLengthM);
    const readSprintCue = createSprintCueReader({ session, radio, audio, scene: { wheelRiderId: null }, story, spline, activeRiders: riders, stepMetrics: metrics, director, sprintCoach, groups, wheel, ftp, getOrder });
    const actionReader = createActionReader({ session, director, activeRiders: riders, spline, stepMetrics: metrics, groups, wheel, sprintCoach, cobbles, roughWord: stage.roughWord, ftp, getOrder, wantsAway: radio.wantsAway });
    const breakTrend = GapTrend.forBreak();
    const lastM = 500 * scale;
    const isUphillFinish = ((spline.sampleAtDistance(spline.totalLengthM).position.y - spline.sampleAtDistance(spline.totalLengthM - lastM).position.y) / lastM) * 100 > 3;
    const readQuietRadio = createQuietRadio({
      session, radio, reader, messages, speaker, audio, story, startBox: { active: false }, spline, activeRiders: riders, stepMetrics: metrics, director,
      actionInput: actionReader.actionInput, breakTrend, role: career.role, tier: stage.tier, ftp, sprintMult: abilities.sprintPowerMult, isUphillFinish, findAdvicePlace, getOrder,
      lessonsLeft: new Set(), onLesson: () => undefined,
    });
    const meters = new RideMeters();
    const cueHold = new CueHold();
    const chaserHold = new ChaserHold();
    const situationHold = new SituationHold();
    const ctx: PelotonStepContext = {
      riders, spline, stage, calibration: career.calibration, abilitiesMult: abilities, equipmentStats: equipment, fitness: career.fitness ?? 62,
      elapsedSec: 0, dtSec: DT, playerRawWatts: 0, playerCadenceRpm: 92, playerHrBpm: 150, playerLateralSteer: 0, teamOrder: 'sit_in', playerRole: career.role,
      fieldProgress: fieldProgressIn(career.seasonNumber), linesCrossed: new Set(), lineCrossCounts: {}, outMetrics: metrics, gapClock: session.gapClock,
      onLineCrossed: createLineCalls({ session, radio, audio, story, activityRecorder: quiet }),
    };

    let watts = ftp * 0.6;
    let message: RaceMessage | null = null;
    let action: NextAction | null = null;
    let sum = 0;
    let spokenCount = 0;
    let lastHudSec = 0;
    const kg = career.calibration.weightKg + equipment.bikeWeightKg;
    for (let step = 1; !player.finished && step < 7000 / DT; step++) {
      session.elapsedSec += DT;
      const nowSec = session.elapsedSec;
      voice.advance(nowSec);
      const leftM = spline.totalLengthM - player.distanceM;
      // What it takes to keep his place, or to get away
      const isAway = style === 'attack' && nowSec > 60 && leftM > 1500;
      const roadTargetM = isAway && !director.playerInBreak && metrics.playerToBreakM === null ? metrics.pelotonDist + 60 : isAway && director.playerInBreak ? player.distanceM + Math.min(8, director.companionAheadM - 2) : metrics.pelotonDist + offsetM;
      const wheelMan = style === 'coach' && leftM > 250 && wheel.target >= 0 && /WHEEL/.test(action?.text ?? '') ? riders[wheel.target] : null;
      ctx.playerLateralSteer = wheelMan && Math.abs(wheel.sideM) > 0.4 ? Math.sign(wheel.sideM) : 0;
      const baseMs = wheelMan ? wheelMan.speedMs : isAway && director.playerInBreak ? Math.max(5, player.speedMs) : metrics.pelotonSpeedMs;
      const wantMs = baseMs + Math.max(-1, Math.min(1.2, ((wheelMan ? wheelMan.distanceM - 2.2 : roadTargetM) - player.distanceM) * 0.15));
      const windMs = windStage.windSpeedMs * Math.cos(spline.sampleAtDistance(player.distanceM).headingRad - (windStage.windDirectionDeg * Math.PI) / 180);
      const airMs = wantMs + windMs;
      const forceN = 0.6 * (0.295 + equipment.totalCdaDelta) * abilities.cdaMult * (1 - player.draftFactor) * airMs * Math.abs(airMs)
        + kg * 9.81 * (equipment.crr + player.gradePct / 100) + kg * Math.max(-0.6, Math.min(0.5, (wantMs - player.speedMs) * 0.8));
      const needW = Math.max(0, (forceN * wantMs) / 0.97);
      const rawW = (needW * needW) / Math.max(20, applyEffectivePower(Math.max(20, needW), ftp, player.gradePct, abilities)) || 0;
      let wantW = Math.min(ftp * maxPct, rawW);
      const cue: string = action?.text ?? '';
      if (cue === 'GO!' || cue === 'KEEP PUSHING' || cue === 'STRONG TO THE LINE') wantW = ftp * 2.6;
      else if (style === 'coach' && action?.tone === 'push') wantW = Math.max(wantW, ftp * 1.3);
      watts += (wantW - watts) * Math.min(1, DT / 0.6);
      sum += watts;
      session.lastRawWatts = watts;
      ctx.elapsedSec = nowSec;
      ctx.playerRawWatts = watts;
      ctx.teamOrder = getOrder();
      stepPelotonSimulation(ctx);
      // The meters are made for 60 Hz
      for (let k = 0; k < 3; k++) meters.applied.push(player.powerW);
      if (metrics.activeAttackerName !== session.lastAttackerName) session.lastAttackerName = metrics.activeAttackerName;
      const isTenth = step % 2 === 0;
      if (isTenth)
        session.objectives = evaluateObjectives(session.objectives, player, riders, player.finished, session.komBestRank, session.sprintBestRank,
          breakaway.context((sum / step / ftp) * 100, metrics.pelotonDist - player.distanceM), (player.distanceM / spline.totalLengthM) * 100);
      if (player.finished) break;
      calls.objectives(player, isTenth);
      breakaway.tick(player, DT);
      calls.road(player);
      calls.distance(player, isTenth);
      if (windStage.crosswindSectors !== wind) {
        wind = windStage.crosswindSectors;
        const told = new Set(session.crosswinds.filter((c) => c.isAnnounced).map((c) => c.label));
        session.crosswinds = readCrosswinds().map((c) => ({ ...c, isAnnounced: told.has(c.label) }));
      }
      calls.crosswinds(player);
      if (step % HUD_STEPS !== 0) continue;

      const nextLine = stage.lines.find((l) => l.distKm * 1000 * scale > player.distanceM);
      const nearestAheadM = readNearestAhead(riders, player);
      const sprintCue = readSprintCue(player, nextLine, nearestAheadM !== null);
      const isDropped = session.isPlayerDropped;
      const power3sW = meters.applied.read(player.powerW);
      if (metrics.breakawayCount > 0 && metrics.isBreakEstablished) breakTrend.sample(nowSec, metrics.pelotonDist, metrics.breakawayGapSec);
      else breakTrend.reset();
      const pace = readPace(player, power3sW);
      const left = spline.totalLengthM - player.distanceM;
      const situation = situationHold.update(readSituation(player, groups, metrics, left, pace !== null, isDropped), nowSec);
      const { isLoose, isBridgingOver } = actionReader.update(player, power3sW, pace, sprintCue, situation !== null);
            const nextAction = pickNextAction(actionReader.actionInput);
      const windCue = readQuietRadio(player, { power3sW, pace, nextAction, isLoose, isBridgingOver, isDropped, shownMessage: message, hudDt: nowSec - lastHudSec });
      lastHudSec = nowSec;
      action = cueHold.update(nextAction ?? windCue, nowSec, pace !== null, isDropped);
      message = messages.update(nowSec);
      chaserHold.update(metrics.chasingTeamCode ?? null, metrics.breakawayCount > 0, nowSec);
      onFrame({
        nowSec, leftM: left, player, riders, director, metrics, groups, spot: actionReader.actionInput.spot, isDropped, situation, action, sprintCue, message,
        nearby: readNearbyRiders(riders, player, career.rival?.riderId ?? null, power3sW),
        chasers: readChasers(groups),
        dots: readMarkerDots(riders, career.rival?.riderId ?? null, metrics.pelotonDist),
      });
      if (onSpoken) for (; spokenCount < voice.spoken.length; spokenCount++) onSpoken(voice.spoken[spokenCount].text, voice.spoken[spokenCount].atSec);
    }
    return { place: player.position, sec: session.elapsedSec };
  });
}
