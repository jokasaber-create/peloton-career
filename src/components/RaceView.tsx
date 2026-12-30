import { createSignature } from '../engine/signature';
import { typeDef } from '../engine/riderType';
import React, { useEffect, useRef, useState } from 'react';
import {
  CameraMode,
  CareerState,
  CoachObjective,
  RaceResultEntry,
  MateReport,
  RaceStory,
  StageDefinition,
  TeamOrder,
  WorkoutDefinition,
} from '../types/game';
import { getDistanceScaleFactor } from '../data/stages';
import { getIntervalTargetFtpPct, isWorkBlock, lastRoundIdx } from '../data/workouts';
import { BlockLog, RiddenBlock } from '../engine/blockLog';
import { CourseSpline } from '../engine/CourseSpline';
import { escortUntilM, paveRaceSectors, PelotonStepContext, PelotonStepMetrics, stepPelotonSimulation } from '../engine/pelotonAI';
import { mateReports } from '../engine/peloton/mateDeeds';
import { buildStartList, fieldProgressIn } from '../engine/startList';
import { freeRideLive, getWorkoutPlannedSec, racePrep } from '../engine/career';
import { FreeRideSegmentCompletion, FreeRideSegmentTracker, resolveCourseSegments } from '../engine/freeRideSegments';
import { RouteBest, routeBestOf, RouteClock } from '../engine/routeBest';
import { ROUTE_END_M } from '../engine/trainingRoutes';
import { hasGoldCuffs } from '../engine/seasonGoals';
import { GapClock } from '../engine/gapClock';
import { GapTrend } from '../engine/gapTrend';
import { isSoundMuted, setSoundMuted } from '../renderer/uiSound';
import { fanSupport } from '../engine/fans';
import { LessonId, lessonsDue } from '../engine/firstLessons';
import { evaluateObjectives, planStageObjectives } from '../engine/objectives';
import { buildRaceResults } from '../engine/raceResults';
import { createSprintCoach, createWheelState, SprintCue } from '../engine/sprintCoach';
import {
  computeAbilityMultipliers,
  computeEquipmentStats,
} from '../engine/physiology';
import { bleTrainer } from '../hardware/bleTrainer';
import { VirtualTrainerState } from '../hardware/virtualTrainer';
import { getGraphicsQuality, GraphicsQuality, NAMEPLATE_POOL_SIZE, RaceSceneController, saveGraphicsQuality } from '../renderer/RaceScene';
import { AudioEngine, getSoundLevel, saveSoundLevel } from '../renderer/AudioEngine';
import { LoadingCard } from './race/LoadingCard';
import { RideMeters } from './race/rideMeters';
import { createRaceCalls } from './race/raceCalls';
import { createRaceRadio } from './race/raceRadio';
import { createActionReader } from './race/actionInput';
import { createMomentReader } from './race/raceMoments';
import { createPaceReader } from './race/racePace';
import { createSprintCueReader } from './race/sprintCue';
import { FreeRideCard } from './race/FreeRideCard';
import { readPowerTestInfo } from './race/powerTestInfo';
import { createQuietRadio } from './race/quietRadio';
import { createBreakawayLog } from './race/breakawayLog';
import { createLineCalls } from './race/lineCalls';
import { createRaceTv, TvShot } from './race/raceTv';
import { createStartBoxStep } from './race/startBoxStep';
import { createTrainerControl, TrainerHold } from './race/trainerControl';
import { createRaceSession } from './race/raceSession';
import { readGroupLabel, readSituation } from './race/roadSituation';
import { useRaceShell } from './race/useRaceShell';
import { linesToShow, RaceCenter, StartBoxCard, WorkoutControls } from './race/RaceCenter';
import { RaceDock } from './race/RaceDock';
import { RaceLeftColumn } from './race/RaceLeftColumn';
import { RaceRightColumn } from './race/RaceRightColumn';
import { RaceTopBar } from './race/RaceTopBar';
import { PauseOverlay } from './race/PauseOverlay';
import { HudState } from './race/hudState';
import {
  FREE_SPRINT_FROM_PCT,
  readChasers,
  readFreeRideCue,
  readMarkerDots,
  readNearbyRiders,
  readNearestAhead,
  readRivalWatch,
  readWind,
  readTeammates,
  readWorkoutInfo,
} from './race/hudSnapshot';
import { isRoadRaceReservedKey, resolveTeamOrderKey } from './race/raceKeys';
import { createPlayerGroups } from '../engine/groups';
import { MessageQueue, RaceMessage } from '../engine/messageQueue';
import { planCoursePacing } from '../engine/pacing';
import { pickNextAction, Situation } from '../engine/raceHud';
import { AdvicePlace, PLACE_WINDOW_M } from '../engine/orderAdvice';
import { ChaserHold, CueHold, SituationHold } from '../engine/cueHold';
import {
  createPowerTestMoment,
  POWER_TEST_SEC,
  PowerTestRecorder,
  PowerTestResult,
  powerTestResult,
  readPowerTest,
} from '../engine/powerTest';
import { RaceStoryRecorder } from '../engine/raceTracker';
import { RaceReader, RoadFeature } from '../engine/raceReader';
import { sectorText, TT_ORDER_FROM_SEC, TtDuel } from '../engine/ttDuel';
import { ActivityRecorder, DEFAULT_GEO_ANCHOR, RecordedActivityData } from '../engine/activityRecorder';
import { POWER_TEST_LINES, SESSION_DONE, spokenBlock, spokenTtPlace } from '../engine/coachVoice';
import { placeLine, welcomeLine, winnerLine } from '../engine/announcer';
import { getStageWeather, StageWeather } from '../data/weather';
import { CoachSpeaker, isCoachVoiceOn, setCoachVoiceOn } from '../renderer/CoachSpeaker';
import { TEAMS_2026 } from '../data/teamsAndRiders';
import { findClimbs } from '../engine/pacing';
import { getHudLayout, PhoneLine, ROAD_LINES_STYLE } from '../utils/hudLayout';
import { getRaceDirector, stageNow } from '../engine/raceDirector';
import { createStaggeredField, updateStaggeredField } from '../engine/ttStart';
import { riderEnergyPct } from '../engine/teamEnergy';
import { defendingChampion } from '../engine/champion';
import { buildStartBoxBriefing, createStartBox, START_BOX_COUNTDOWN_SEC } from '../engine/startBox';
import { formatFinishMargin, formatSurname, formatOrdinal, formatTime, sentenceCase } from '../utils/format';

/** Longer than this without a frame means the tab was away, not that the computer is slow. */
const HIDDEN_TAB_MS = 2000;
// Keys the browser would otherwise use to re-click a focused button, nudge the slider or scroll
const isCapturedRaceKey = (key: string) => key === ' ' || key.startsWith('Arrow');

export interface RecordedRidePayload {
  data: RecordedActivityData;
  source: 'ble' | 'virtual';
  trainerName?: string;
}

/** What a Free Ride earned on its timed sprints and climbs. */
export interface FreeRideExtras {
  segmentBonusCash: number;
  segmentPrs: Record<string, number>;
  segmentCompletions?: FreeRideSegmentCompletion[];
  /** The whole route, once it has been ridden to the end. */
  routeRide?: RouteBest | null;
}

interface RaceViewProps {
  mode: 'race' | 'workout' | 'calibration';
  stage: StageDefinition;
  career: CareerState;
  workout?: WorkoutDefinition;
  weatherOverride?: StageWeather;
  useVirtualTrainer: boolean;
  controlsDisabled?: boolean;
  onExit: () => void;
  /** Every half minute: the ride so far, in case it never gets to finish. */
  /** A first-race lesson has been given. Left out where none should be. */
  onLesson?: (id: LessonId) => void;
  onKeepRide: (ride: RecordedRidePayload, freeRideExtras?: FreeRideExtras) => void;
  onOpenTrainer: () => void;
  onFinishRace: (
    results: RaceResultEntry[],
    objectives: CoachObjective[],
    maxWatts: number,
    rideSummary?: { avgSpeedKmh: number; workKj: number; avgDraftPct: number; frontKm?: number; story?: RaceStory; crew?: MateReport[] },
    recorded?: RecordedRidePayload
  ) => void;
  onFinishWorkout: (
    avgWatts: number,
    compliancePct: number,
    durationSec: number,
    recorded?: RecordedRidePayload,
    inZoneSec?: number,
    blocks?: RiddenBlock[],
    freeRideExtras?: FreeRideExtras
  ) => void;
  onFinishCalibration: (result: PowerTestResult, recorded?: RecordedRidePayload) => void;
}

const FULL_VIEW_KEY = 'peloton-race-full-view';

function isFullView(): boolean {
  try {
    return localStorage.getItem(FULL_VIEW_KEY) === '1';
  } catch {
    return false;
  }
}

function setFullView(on: boolean) {
  try {
    localStorage.setItem(FULL_VIEW_KEY, on ? '1' : '0');
  } catch {
    // Not remembered then
  }
}

export const RaceView: React.FC<RaceViewProps> = ({
  mode,
  stage,
  career,
  workout,
  weatherOverride,
  useVirtualTrainer,
  controlsDisabled = false,
  onExit,
  onLesson,
  onKeepRide,
  onOpenTrainer,
  onFinishRace,
  onFinishWorkout,
  onFinishCalibration,
}) => {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  // The race runs in one long effect, so it reaches the callbacks here: the ones it started with hold an old career
  const callbacksRef = useRef({ onLesson, onKeepRide, onFinishRace, onFinishWorkout, onFinishCalibration });
  callbacksRef.current = { onLesson, onKeepRide, onFinishRace, onFinishWorkout, onFinishCalibration };
  const virtualRef = useRef(new VirtualTrainerState());
  const audioRef = useRef<AudioEngine | null>(null);
  const [tvShot, setTvShot] = useState<TvShot | null>(null);
  const [isReplay, setIsReplay] = useState(false);
  const [soundLevel, setSoundLevel] = useState(getSoundLevel);
  const [graphicsQuality, setGraphicsQuality] = useState<GraphicsQuality>(getGraphicsQuality);
  const pausedFrameRenderedRef = useRef(false);
  const sceneRef = useRef<RaceSceneController | null>(null);

  const [loading, setLoading] = useState(true);
  const [loadPct, setLoadPct] = useState(0);
  const [paused, setPaused] = useState(false);
  const [finishPlace, setFinishPlace] = useState<number | null>(null);
  const [finishStats, setFinishStats] = useState<{
    timeSec: number;
    margin: string | null;
    avgWatts: number;
    objectivesDone: number;
    objectivesTotal: number;
  } | null>(null);
  const isFreeRide = mode === 'workout' && Boolean(workout?.freeRide);
  /** A route from the map has a finish; any other Free Ride goes round until the rider stops it. */
  const route = isFreeRide ? workout?.route : undefined;
  const displayScale = mode === 'race' || Boolean(route) ? getDistanceScaleFactor(career.distanceScale) : 1.0;
  const freeRideSegments = React.useMemo(
    () => (isFreeRide ? resolveCourseSegments(stage.id, stage.baseDistanceKm * 1000 * displayScale) : undefined),
    [isFreeRide, stage.id, stage.baseDistanceKm, displayScale]
  );
  const [muted, setMuted] = useState(isSoundMuted);
  const [coachVoice, setCoachVoice] = useState(isCoachVoiceOn);
  const speakerRef = useRef<CoachSpeaker | null>(null);
  const toggleCoachVoice = () => {
    const on = !isCoachVoiceOn();
    setCoachVoiceOn(on);
    setCoachVoice(on);
    const speaker = speakerRef.current;
    if (!speaker) return;
    speaker.enabled = on;
    if (on) speaker.say('Radio check. I am back in your ear.', 3);
    else speaker.stop();
  };
  const [cameraMode, setCameraMode] = useState<CameraMode>('chase');
  const [teamOrder, setTeamOrder] = useState<TeamOrder>('sit_in');
  /** Picked with a button on the bike, but not sent yet. */
  const [pendingOrder, setPendingOrder] = useState<TeamOrder | null>(null);
  const pendingOrderRef = useRef<TeamOrder | null>(null);
  const orderTimerRef = useRef<number | undefined>(undefined);
  const nameplateElsRef = useRef<Array<HTMLDivElement | null>>(
    Array(NAMEPLATE_POOL_SIZE).fill(null)
  );
  const fpsElRef = useRef<HTMLDivElement>(null);
  const liveFpsElRef = useRef<HTMLDivElement>(null);
  const [showLiveFps, setShowLiveFps] = useState(false);
  const [isFull, setIsFull] = useState(isFullView);
  const [hudLayout, setHudLayout] = useState(() => getHudLayout(window.innerWidth, window.innerHeight));
  // Panels the rider nameplates must keep clear of: left, centre, right, dock
  const hudPanelElsRef = useRef<Array<HTMLDivElement | null>>([null, null, null, null]);
  const [simWatts, setSimWatts] = useState(Math.round(career.calibration.ftp * 0.68));
  const [ergFollow, setErgFollow] = useState(mode !== 'race' && !workout?.freeRide);
  const [workoutBiasPct, setWorkoutBiasPct] = useState(100);
  const [message, setMessage] = useState<RaceMessage | null>(null);
  const [, setBleLinkTick] = useState(0);

  // Live HUD state pushed ~6 Hz from game loop
  const [hud, setHud] = useState<HudState | null>(null);

  const pausedRef = useRef(paused);
  pausedRef.current = paused;
  const loadingRef = useRef(loading);
  loadingRef.current = loading;
  const controlsDisabledRef = useRef(controlsDisabled);
  controlsDisabledRef.current = controlsDisabled;
  const [hold, setHold] = useState<TrainerHold>(null);
  const holdRef = useRef<TrainerHold>(null);
  const trainerDifficultyRef = useRef(career.trainerDifficulty);
  trainerDifficultyRef.current = career.trainerDifficulty;
  const useVirtualRef = useRef(useVirtualTrainer);
  useVirtualRef.current = useVirtualTrainer;
  const ergFollowRef = useRef(ergFollow);
  ergFollowRef.current = ergFollow;
  const workoutBiasRef = useRef(workoutBiasPct);
  workoutBiasRef.current = workoutBiasPct;
  const teamOrderRef = useRef<TeamOrder>(teamOrder);
  teamOrderRef.current = teamOrder;
  const triggerOrderToastRef = useRef<((order: TeamOrder) => void) | null>(null);

  // Refs for finish / skip callback triggers from HUD buttons
  const finishWorkoutNowRef = useRef<(() => void) | null>(null);
  const finishCalNowRef = useRef<(() => void) | null>(null);
  const skipWorkoutBlockRef = useRef<(() => void) | null>(null);

  const adjustWorkoutBias = (deltaPct: number) => {
    setWorkoutBiasPct((prev) => {
      const next = Math.max(85, Math.min(115, prev + deltaPct));
      workoutBiasRef.current = next;
      return next;
    });
  };

  const cancelPendingOrder = () => {
    window.clearTimeout(orderTimerRef.current);
    pendingOrderRef.current = null;
    setPendingOrder(null);
  };

  const changeTeamOrder = (next: TeamOrder) => {
    cancelPendingOrder();
    if (next === 'attack' && teamOrderRef.current === 'attack') return; // someone is already on the way
    setTeamOrder(next);
    teamOrderRef.current = next;
    triggerOrderToastRef.current?.(next);
  };

  useRaceShell({ canvasRef, virtualRef, audioRef, speakerRef, paused, loading, controlsDisabled, setPaused, setBleLinkTick });

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    let alive = true;
    let raf = 0;

    const scaleFactor = mode === 'race' || route ? getDistanceScaleFactor(career.distanceScale) : 1.0;
    const spline = new CourseSpline(stage, scaleFactor);
    // A new seed for every start, so no two races are ridden the same way
    const riders = buildStartList({ stage, career, spline, seed: 1 + Math.floor(Math.random() * 1_000_000), ...racePrep(career, stage.id) });
    // In workout / calibration mode, keep just player + a couple pacers for immersive 3D feel
    const activeRiders =
      mode === 'race'
        ? riders
        : riders.filter((r, i) => r.isPlayer || i <= 4);

    // Time trials: rivals are drawn a start interval apart instead of on top of each other
    const isTimeTrial = mode === 'race' && stage.format === 'tt';
    const drawnRiders = isTimeTrial ? createStaggeredField(activeRiders) : activeRiders;

    // Workout and calibration loop the road and show no gaps, so only races keep passage times
    const session = createRaceSession(
      mode === 'race' ? planStageObjectives(stage, career) : [],
      mode === 'race' ? new GapClock(activeRiders, spline.totalLengthM) : undefined
    );

    const abilitiesMult = computeAbilityMultipliers(career.abilities);
    const signature = mode === 'race' ? createSignature(career, stage, spline) : undefined;
    const equipmentStats = computeEquipmentStats(career.equipped);
    const linesCrossed = new Set<string>();
    const lineCrossCounts: Record<string, number> = {};
    const initBreakRiders = activeRiders.filter((r) => r.groupLabel === 'Breakaway' && !r.isPlayer);
    const initSorted = [...activeRiders].sort((a, b) => b.distanceM - a.distanceM);
    const initPelAnchor = initSorted[Math.min(initSorted.length - 1, Math.floor(initSorted.length * 0.42))];
    const initPelDist = initPelAnchor?.distanceM ?? 0;
    const initPelSpeed = Math.max(5, initPelAnchor?.speedMs ?? 10);
    const initMaxBreakDist = initBreakRiders.reduce((m, r) => Math.max(m, r.distanceM), 0);
    const initBreakGapSec =
      initBreakRiders.length > 0 && session.gapClock ? session.gapClock.lead.secondsSincePassage(initPelDist, 0) : 0;

    session.breakawayFormed = initBreakRiders.length > 0;
    const director = mode === 'race' && stage.format === 'road' ? getRaceDirector(activeRiders) : undefined;
    let objectiveTick = 0;

    const stepMetrics: PelotonStepMetrics = {
      breakawayCount: initBreakRiders.length,
      breakawayGapSec: initBreakGapSec,
      pelotonDist: initPelDist,
      pelotonSpeedMs: initPelSpeed,
      maxBreakDist: initMaxBreakDist,
      pelotonPaceLabel: 'Steady',
      activeAttackerName: undefined,
      playerToBreakM: null,
      playerToBreakSec: null,
      isBreakEstablished: session.breakawayFormed,
      isPlayerInBreak: false,
      chasingTeamCode: undefined,
    };
    const breakTrend = GapTrend.forBreak();
    const bridgeTrend = new GapTrend();
    const sprintCoach = createSprintCoach();

    const breakaway = createBreakawayLog(session, stepMetrics, director, initBreakGapSec);
    const getBreakawayContext = () => breakaway.context(
      wattSamples > 0 ? (wattSum / wattSamples / career.calibration.ftp) * 100 : 0,
      stepMetrics.pelotonDist - (activeRiders.find((r) => r.isPlayer)?.distanceM ?? 0)
    );

    let workoutCursorSec = 0;
    let wattSum = 0;
    let wattSamples = 0;
    let totalWorkJ = 0;
    let speedSumMs = 0;
    let draftSumPct = 0;
    let maxPlayerWatts = 0;
    let sprintPeakW = 0;
    let lastGearKey = '';
    let lastActiveSegmentId: string | null = null;
    let inZoneSamples = 0;
    let lastUiPush = 0;
    let lastFpsPush = 0;
    let lastPhaseIdx = -1;
    let lastCountdown: number | null = null;
    let testLineIdx = 0;
    let lastWorkoutCountdown: number | null = null;
    let blockStartSec = 0;
    let skipWorkoutPending = false;
    const powerTest = new PowerTestRecorder();
    const testMoment = createPowerTestMoment();
    const cueHold = new CueHold();
    const chaserHold = new ChaserHold();
    const situationHold = new SituationHold();
    const meters = new RideMeters();
    let wasAudioFaded = false;
    const audioSampleScratch = spline.sampleAtDistance(0);
    let ended = false;
    let skipFinish: (() => void) | null = null;

    virtualRef.current.setWatts(Math.round(career.calibration.ftp * 0.68));

    const audio = new AudioEngine();
    audio.muted = isSoundMuted();
    audio.isRaining = getStageWeather(stage, career.seasonNumber) === 'rain';
    audio.hasCowbells = stage.biome === 'alpine' || stage.biome === 'hills';
    audioRef.current = audio;
    const passGaps = new Float32Array(64);
    const speaker = new CoachSpeaker((isTalking) => audio.duck(isTalking));
    speaker.muted = isSoundMuted();
    speakerRef.current = speaker;
    const teamNames = new Map(TEAMS_2026.map((t) => [t.code, t.shortName]));
    const climbCalls = mode === 'race' && stage.format === 'road' ? findClimbs(spline).map((c) => ({ ...c, isCalled: false })) : [];
    const startBox = createStartBox(mode === 'race' && stage.format === 'road');
    const champion = defendingChampion(career, stage);
    const startBoxBrief = buildStartBoxBriefing(
      stage,
      session.objectives,
      career.riderName.split(' ')[0],
      career.role,
      Math.random(),
      champion?.riderId === 'player' ? champion.of : null
    );
    session.startBoxRadioLine = startBoxBrief.intro;
    // Nobody lines up a train for a wall
    const lastM = 500 * spline.scaleFactor;
    const isUphillFinish = ((spline.sampleAtDistance(spline.totalLengthM).position.y - spline.sampleAtDistance(spline.totalLengthM - lastM).position.y) / lastM) * 100 > 3;
    let hasNamedWinner = false;
    let cheeredAttacker: string | null = null;

    const sceneCtrl = new RaceSceneController(canvas);
    sceneCtrl.rivalRiderId = career.rival?.riderId ?? null;
    sceneRef.current = sceneCtrl;

    const tv = createRaceTv({ session, scene: sceneCtrl, activeRiders, stepMetrics, spline, hudPanelEls: hudPanelElsRef.current, setShot: setTvShot });

    const messages = new MessageQueue();
    let shownMessage: RaceMessage | null = null;
    // What lies ahead on a road stage, for the coach's quiet moments
    const features: RoadFeature[] = [];
    if (director) {
      for (const c of findClimbs(spline)) features.push({ kind: 'climb', label: '', atM: c.startM });
      for (const l of stage.lines) if (l.type === 'sprint') features.push({ kind: 'sprint', label: l.label, atM: l.distKm * 1000 * spline.scaleFactor });
      const at = spline.sampleAtDistance(0);
      let isRough = at.surface === 'cobbles';
      for (let d = 20; d < spline.totalLengthM; d += 20) {
        spline.sampleAtDistanceInto(d, at);
        if (at.surface === 'cobbles' && !isRough) features.push({ kind: 'cobbles', label: stage.roughWord ? sentenceCase(stage.roughWord) : '', atM: d });
        isRough = at.surface === 'cobbles';
      }
    }
    const reader = new RaceReader(features);
    const duel = isTimeTrial
      ? new TtDuel(activeRiders, spline.totalLengthM, stage.lines.filter((l) => l.type === 'split').map((l) => l.distKm * 1000 * spline.scaleFactor))
      : null;
    const wheel = createWheelState();
    const groups = createPlayerGroups();
    let lastHudSec = 0;
    const radio = createRaceRadio({ session, reader, messages, speaker, audio, sprintCoach, teamNames, role: career.role });
    const { say, showToast, sayRadio, wantsAway } = radio;
    const getOrder = () => teamOrderRef.current;
    const resetOrder = () => {
      if (teamOrderRef.current === 'sit_in') return;
      teamOrderRef.current = 'sit_in';
      setTeamOrder('sit_in');
    };
    const calls = createRaceCalls({ session, radio, audio, career, stage, spline, activeRiders, stepMetrics, director, climbCalls, getOrder, resetOrder });
    const story = new RaceStoryRecorder(career.calibration.ftp, spline.totalLengthM);
    const activityRecorder = new ActivityRecorder(stage.geo ?? DEFAULT_GEO_ANCHOR, Date.now(), career.calibration.ftp);
    const recSampleScratch = spline.sampleAtDistance(0);
    let bleSampleTicks = 0;
    let virtualSampleTicks = 0;
    let wasPausedOrHeld = false;
    let lastKeptSec = 0;
    const buildRecordedPayload = (isSoFar = false, ftpW?: number): RecordedRidePayload => {
      const totalTicks = bleSampleTicks + virtualSampleTicks;
      const source: 'ble' | 'virtual' =
        bleSampleTicks > 0 && virtualSampleTicks / Math.max(1, totalTicks) < 0.05 ? 'ble' : 'virtual';
      return {
        data: isSoFar ? activityRecorder.snapshot() : activityRecorder.finish(Date.now(), ftpW),
        source,
        trainerName: bleTrainer.connectedTrainerName ?? undefined,
      };
    };

    triggerOrderToastRef.current = (order: TeamOrder) => {
      const player = activeRiders.find((r) => r.isPlayer)!;
      story.order(order, player.distanceM);
      if (order === 'attack') return; // the team answers itself, with the name of the man it sends
      if (director?.playerInBreak && order !== 'sit_in') {
        resetOrder();
        sayRadio('You are in front, so our team only sits on', 'info', 3);
        return;
      }
      // Early in the race he is brought up, and the team says itself who comes
      if (order === 'leadout' && spline.totalLengthM - player.distanceM > escortUntilM(spline.totalLengthM)) return;
      const names = activeRiders
        .filter((r) => r.isTeammate && !r.isStar && !r.isBreakawayRider && !r.isSpent && !r.finished)
        .sort((a, b) => riderEnergyPct(b) - riderEnergyPct(a))
        .slice(0, 2)
        .map((r) => formatSurname(r.name))
        .join(' and ');
      sayRadio(
        order === 'sit_in'
          ? 'Everyone saves their legs'
          : names === ''
          ? 'Nobody has the legs for that now'
          : order === 'chase'
          ? stepMetrics.breakawayCount > 0
            ? `${names} go to the front and chase`
            : `${names} are ready to chase the next break`
          : spline.totalLengthM - player.distanceM > 2800
          ? 'The train goes now, but this is early. It may not last to the line'
          : 'The train goes now. Get on the last wheel and hold it',
        'info',
        3
      );
    };

    const onResize = () => {
      if (!canvasRef.current) return;
      const w = canvasRef.current.clientWidth;
      const h = canvasRef.current.clientHeight;
      sceneCtrl.resize(w, h);
      pausedFrameRenderedRef.current = false;
      const next = getHudLayout(w, h);
      sceneCtrl.hudScale = next.scale;
      setHudLayout((prev) =>
        prev.scale === next.scale && prev.narrow === next.narrow && prev.short === next.short && prev.phone === next.phone ? prev : next
      );
    };
    window.addEventListener('resize', onResize);
    let resizeObs: ResizeObserver | null = null;
    if (typeof ResizeObserver !== 'undefined' && canvas.parentElement) {
      resizeObs = new ResizeObserver(() => onResize());
      resizeObs.observe(canvas.parentElement);
    }

    const onKey = (e: KeyboardEvent) => {
      if (ended) {
        skipFinish?.();
        return;
      }
      const k = e.key.toLowerCase();
      if (loadingRef.current || controlsDisabledRef.current) return;
      if (k === 'p' || k === 'escape') {
        setPaused((p) => !p);
        return;
      }
      if (pausedRef.current) return;
      if (isCapturedRaceKey(e.key)) e.preventDefault();
      if (k === 'c') {
        setCameraMode(sceneCtrl.cycleCameraMode());
      } else if (k === 'v') {
        toggleCoachVoice();
      } else if (k === 'f') {
        setShowLiveFps((v) => !v);
      } else if (mode === 'race' && k === 'h' && !e.repeat) {
        setIsFull((v) => {
          setFullView(!v);
          return !v;
        });
      } else if (mode === 'workout' && !isFreeRide && k === '[') {
        adjustWorkoutBias(-5);
      } else if (mode === 'workout' && !isFreeRide && k === ']') {
        adjustWorkoutBias(5);
      } else if (mode === 'workout' && !isFreeRide && k === 'e') {
        setErgFollow((f) => !f);
      } else if (mode === 'race' && stage.format === 'road' && !e.repeat) {
        const order = resolveTeamOrderKey(k);
        if (order) changeTeamOrder(order);
      }
      // In a road race W is a team order, so the watts are on the arrows
      if (mode === 'race' && stage.format === 'road' && isRoadRaceReservedKey(k)) return;
      virtualRef.current.onKeyDown(e);
    };
    const onKeyUp = (e: KeyboardEvent) => {
      // Firefox activates a focused button on Space keyup, so it has to be stopped here too
      if (
        isCapturedRaceKey(e.key) &&
        !pausedRef.current &&
        !loadingRef.current &&
        !controlsDisabledRef.current
      ) {
        e.preventDefault();
      }
      virtualRef.current.onKeyUp(e);
    };
    // Alt-Tab swallows the keyup, which would leave steering held down
    const onBlur = () => virtualRef.current.clearInputs();
    window.addEventListener('keydown', onKey);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onBlur);
    /** Time to step on to the next order before this one is sent. */
    const ORDER_SEND_DELAY_MS = 1100;
    const ORDER_CYCLE: readonly TeamOrder[] = ['sit_in', 'chase', 'leadout', 'attack'];
    const stopBikeAction = bleTrainer.subscribeBikeAction((action) => {
      if (ended || loadingRef.current || controlsDisabledRef.current || pausedRef.current) return;
      if (action === 'cycle_camera') {
        setCameraMode(sceneCtrl.cycleCameraMode());
      } else if (mode === 'race' && stage.format === 'road') {
        const idx = ORDER_CYCLE.indexOf(pendingOrderRef.current ?? teamOrderRef.current);
        const step = action === 'cycle_order_back' ? ORDER_CYCLE.length - 1 : 1;
        const next = ORDER_CYCLE[(idx + step) % ORDER_CYCLE.length];
        // Stepping past Chase or Attack must not send it, so an order counts once the button has been left alone
        window.clearTimeout(orderTimerRef.current);
        pendingOrderRef.current = next;
        setPendingOrder(next);
        orderTimerRef.current = window.setTimeout(() => {
          if (ended || next === teamOrderRef.current) cancelPendingOrder();
          else changeTeamOrder(next);
        }, ORDER_SEND_DELAY_MS);
      }
    });

    /** Once, when the first man is over the line. A time trial has no winner before everybody is in. */
    const nameWinner = () => {
      if (hasNamedWinner || mode !== 'race' || stage.format !== 'road') return;
      const first = activeRiders.find((r) => r.finished && r.position === 1);
      if (!first || first.isPlayer) return;
      hasNamedWinner = true;
      speaker.announce(winnerLine(first.name, teamNames.get(first.teamCode)));
    };

    const handleCompleteRace = () => {
      if (ended || !session.gapClock) return;
      ended = true;
      tv.end();
      for (let sector = duel?.takeSector(); sector; sector = duel?.takeSector()) story.sector(sector.sector, sector.place, sector.gapSec);
      const results = buildRaceResults({
        riders: activeRiders,
        gapClock: session.gapClock,
        elapsedSec: session.elapsedSec,
        playerNationality: career.nationality,
        playerAvgWatts: Math.round(wattSum / Math.max(1, wattSamples)),
      });
      const playerObj = activeRiders.find((x) => x.isPlayer)!;
      const finalObj = evaluateObjectives(
        session.objectives,
        playerObj,
        activeRiders,
        true,
        session.komBestRank,
        session.sprintBestRank,
        getBreakawayContext(),
        (playerObj.distanceM / Math.max(1, spline.totalLengthM)) * 100
      );
      const rideSummary = {
        avgSpeedKmh: Number(((speedSumMs / Math.max(1, wattSamples)) * 3.6).toFixed(1)),
        workKj: Math.round(totalWorkJ / 1000),
        avgDraftPct: Math.round(draftSumPct / Math.max(1, wattSamples)),
        frontKm: (playerObj.breakawayDistM ?? 0) / 1000,
        crew: stage.format === 'tt' ? undefined : mateReports(activeRiders),
        story: story.finish(playerObj.position, {
          followed: director?.attacksFollowed ?? 0,
          launched: director?.attacksLaunched ?? 0,
          turns: director?.playerTurns ?? 0,
        }, !!director?.isFlat),
      };
      const recorded = buildRecordedPayload();
      // Hold the moment on the line before the results (play celebration on wins and road podiums)
      sceneCtrl.startFinishMoment(playerObj.position === 1, playerObj.position <= 3 && stage.format === 'road');
      setFinishPlace(playerObj.position);
      const playerRes = results.find((r) => r.isPlayer) ?? results[0];
      setFinishStats({
        timeSec: playerRes.timeSec,
        margin: formatFinishMargin(playerObj.position, playerRes.timeSec, results.find((r) => !r.isPlayer)?.timeSec),
        avgWatts: playerRes.avgWatts,
        objectivesDone: finalObj.filter((o) => o.completed).length,
        objectivesTotal: finalObj.length,
      });
      if (playerObj.position === 1) speaker.announce(winnerLine(playerObj.name, teamNames.get(playerObj.teamCode)));
      else {
        nameWinner();
        speaker.announce(placeLine(playerObj.name, playerObj.position));
      }
      let shown = false;
      const showResults = () => {
        if (shown || !alive) return;
        shown = true;
        callbacksRef.current.onFinishRace(results, finalObj, maxPlayerWatts, rideSummary, recorded);
      };
      const winnerGapSec = (results.find((r) => r.isPlayer)?.timeSec ?? 0) - (results[0]?.timeSec ?? 0);
      window.setTimeout(() => {
        if (shown || !alive) return;
        // Worth seeing again when he was in the finish, not when he came in long after
        const replayMs = stage.format === 'road' && (playerObj.position <= 10 || winnerGapSec < 4) ? sceneCtrl.startReplay() : 0;
        if (replayMs === 0) {
          showResults();
          return;
        }
        setIsReplay(true);
        window.setTimeout(showResults, replayMs);
      }, 4600);
      window.setTimeout(() => {
        skipFinish = showResults;
      }, 900);
    };

    // The lines of a race mean nothing in training on its road
    const onLineCrossed = mode === 'race' ? createLineCalls({ session, radio, audio, story, activityRecorder }) : () => {};

    const stepContext: PelotonStepContext = {
      riders: activeRiders,
      spline,
      stage,
      calibration: career.calibration,
      abilitiesMult,
      equipmentStats,
      signature,
      fitness: career.fitness ?? 62,
      elapsedSec: 0,
      dtSec: 1 / 60,
      playerRawWatts: 0,
      playerCadenceRpm: 0,
      playerHrBpm: 0,
      playerLateralSteer: 0,
      teamOrder: 'sit_in',
      playerRole: career.role,
      fieldProgress: fieldProgressIn(career.seasonNumber),
      linesCrossed,
      lineCrossCounts,
      outMetrics: stepMetrics,
      gapClock: session.gapClock,
      onLineCrossed,
    };

    const readPace = createPaceReader(
      mode === 'race' ? planCoursePacing(stage, spline, career.calibration, equipmentStats.bikeWeightKg) : null,
      stage.format === 'tt',
      spline.totalLengthM
    );
    // The next crosswind sector in race metres, with one warning each
    const windStage = stageNow(activeRiders, stage); // the wind can turn on the way
    let windSectors = windStage.crosswindSectors;
    const readCrosswinds = () => (mode === 'race' && stage.format === 'road' ? windSectors ?? [] : []).map((c) => ({
      label: c.label,
      startM: c.fromKm * 1000 * spline.scaleFactor,
      isAnnounced: false,
    }));
    session.crosswinds = readCrosswinds();
    const cobbles = (paveRaceSectors(stage) ?? []).map((c) => ({ startM: c.fromKm * 1000 * spline.scaleFactor, endM: c.toKm * 1000 * spline.scaleFactor }));
    /** Where being far back costs, in the order they come; an intermediate sprint only where the coach has asked for it. */
    const readAdvicePlaces = (): Array<{ kind: AdvicePlace['kind']; atM: number }> => [
      ...session.crosswinds.map((c) => ({ kind: 'crosswind' as const, atM: c.startM })),
      ...cobbles.map((c) => ({ kind: 'cobbles' as const, atM: c.startM })),
      ...climbCalls.map((c) => ({ kind: 'climb' as const, atM: c.startM })),
      ...(session.objectives.some((o) => o.type === 'sprint_top') ? features.filter((f) => f.kind === 'sprint').map((f) => ({ kind: 'sprint' as const, atM: f.atM })) : []),
    ].sort((a, b) => a.atM - b.atM);
    let advicePlaces = readAdvicePlaces();
    const findAdvicePlace = (playerM: number): AdvicePlace | null => {
      const next = advicePlaces.find((p) => p.atM - playerM >= PLACE_WINDOW_M[p.kind][0]);
      return next ? { kind: next.kind, inM: next.atM - playerM, word: next.kind === 'cobbles' ? stage.roughWord : undefined } : null;
    };
    const readSprintCue = createSprintCueReader({
      session, radio, audio, scene: sceneCtrl, story, spline, activeRiders, stepMetrics, director, sprintCoach, groups, wheel,
      ftp: career.calibration.ftp, getOrder,
    });
    const actionReader = director
      ? createActionReader({
          session, director, activeRiders, spline, stepMetrics, groups, wheel, sprintCoach, cobbles, roughWord: stage.roughWord,
          ftp: career.calibration.ftp, getOrder, wantsAway,
        })
      : null;
    const readQuietRadio = director && actionReader
      ? createQuietRadio({
          session, radio, reader, messages, speaker, audio, story, startBox, spline, activeRiders, stepMetrics, director,
          actionInput: actionReader.actionInput, breakTrend, role: career.role, tier: stage.tier, ftp: career.calibration.ftp,
          sprintMult: abilitiesMult.sprintPowerMult, isUphillFinish, findAdvicePlace, getOrder,
          lessonsLeft: onLesson ? lessonsDue(career) : new Set(), onLesson: (id) => callbacksRef.current.onLesson?.(id),
        })
      : null;
    const readMoments = director ? createMomentReader(session, director, story, groups) : null;

    const workoutPlannedSec = workout ? getWorkoutPlannedSec(workout) : 0;
    const workoutIntervalsSummary = workout
      ? workout.intervals.map((item) => ({
          label: item.label,
          durationSec: item.durationSec,
          pct: item.targetFtpPct,
          pctEnd: item.targetFtpPctEnd,
          mode: item.mode,
        }))
      : [];
    const blockLog = new BlockLog(workout?.intervals ?? []);
    const lastRoundAt = workout ? lastRoundIdx(workout.intervals) : -1;
    let announcedBlockIdx = -1;
    let hasSaidDone = false;
    let isChallengeHit = false;
    const getCompliancePct = () => blockLog.score();

    const freeRideTracker = isFreeRide
      ? new FreeRideSegmentTracker(stage.id, spline.totalLengthM, career.freeRideSegmentPrs, route ? career.distanceScale : 'full')
      : null;

    const routeClock = route
      ? new RouteClock(activeRiders.find((r) => r.isPlayer)!.distanceM, spline.totalLengthM - ROUTE_END_M, routeBestOf(career, route.id))
      : null;
    let routeRide: RouteBest | null = null;

    const getFreeRideExtras = (): FreeRideExtras | undefined =>
      freeRideTracker
        ? {
            segmentBonusCash: freeRideTracker.getSessionBonusCash(),
            segmentPrs: freeRideTracker.getUpdatedPrs(),
            segmentCompletions: freeRideTracker.getSessionCompletions(),
            routeRide,
          }
        : undefined;

    const FIXED_DT = 1 / 60; // 60 Hz physics
    const stepBox = createStartBoxStep({
      session, startBox, brief: startBoxBrief, radio, audio, trainer: bleTrainer, virtual: virtualRef.current, useVirtualRef, controlsDisabledRef,
      calibration: career.calibration, spline, activeRiders, stepContext,
    });
    const trainerControl = createTrainerControl({
      session, trainer: bleTrainer, mode, isFreeRide, startBox, spline, windStage, crr: equipmentStats.crr,
      useVirtualRef, pausedRef, ergFollowRef, trainerDifficultyRef, holdRef, setHold,
    });

    const handleCompleteWorkout = () => {
      if (ended) return;
      ended = true;
      const avg = wattSamples > 0 ? wattSum / wattSamples : career.calibration.ftp * 0.7;
      callbacksRef.current.onFinishWorkout(avg, getCompliancePct(), session.elapsedSec, buildRecordedPayload(), inZoneSamples * FIXED_DT, blockLog.ridden(), getFreeRideExtras());
    };

    const handleCompleteCalibration = () => {
      if (ended) return;
      ended = true;
      const res = powerTestResult(powerTest, career.calibration);
      // The ride is read against the FTP it has just measured
      callbacksRef.current.onFinishCalibration(res, buildRecordedPayload(false, res.calibration?.ftp));
    };

    finishWorkoutNowRef.current = handleCompleteWorkout;
    finishCalNowRef.current = handleCompleteCalibration;
    skipWorkoutBlockRef.current = () => {
      skipWorkoutPending = true;
    };

    (async () => {
      try {
        if (isTimeTrial) updateStaggeredField(activeRiders, drawnRiders, spline.totalLengthM);
        sceneCtrl.setQuality(getGraphicsQuality());
        await sceneCtrl.loadStage(stage, spline, drawnRiders, (pct) => {
          if (alive) setLoadPct(pct);
        }, { seasonNumber: career.seasonNumber, look: career.look, style: career.style, cuffs: hasGoldCuffs(career), fan: fanSupport(career), weatherOverride, isFreeRide: isFreeRide && !route });
      } catch (err) {
        console.warn('Stage asset load warning:', err);
      }
      if (!alive) return;
      setLoading(false);
      audio.start();
      const tellOpeningBreak = () => {
        if (mode !== 'race' || !session.breakawayFormed) return;
        const wants = (...types: string[]) => session.objectives.some((o) => types.includes(o.type));
        const advice = wants('chase_breakaway') ? 'Call Chase to bring them back' : wants('breakaway_time', 'join_attack') ? 'Look for the next attack' : 'Stay sheltered';
        sayRadio(`${initBreakRiders.length} riders are already away with ${Math.round(initBreakGapSec)} seconds. ${advice}`, 'info', 2);
      };
      // Nobody is away before the flag drops
      if (!startBox.active) tellOpeningBreak();

      // The rolling start is short, and there the coach needs the time for the job of the day
      if (mode === 'race' && !startBox.active) speaker.announce(welcomeLine(stage.name, activeRiders.length));

      let lastTime = performance.now();
      let accumulator = 0;
      let lastCrowdIntensity = 0;

      const loop = (now: number) => {
        if (!alive) return;
        raf = requestAnimationFrame(loop);
        // One last frame after the tab was hidden would bring back the sound and the load that were just taken away
        if (document.visibilityState === 'hidden') return;
        const frameDt = Math.min(0.1, (now - lastTime) / 1000);
        // Back from a hidden tab: the load comes in as it does after a pause
        if (now - lastTime > HIDDEN_TAB_MS) session.ergResumeSec = session.elapsedSec;
        lastTime = now;

        const player = activeRiders.find((x) => x.isPlayer)!;

        trainerControl.hold(ended);

        const frameWallMs = Date.now();
        const isPausedOrHeld = pausedRef.current || holdRef.current !== null;
        if (!ended && isPausedOrHeld !== wasPausedOrHeld) {
          if (!isPausedOrHeld && wasPausedOrHeld) {
            session.ergResumeSec = session.elapsedSec;
          }
          wasPausedOrHeld = isPausedOrHeld;
          activityRecorder.setPaused(isPausedOrHeld, frameWallMs);
        }

        if (!isPausedOrHeld && !ended) {
          session.simWallMs = frameWallMs;
          accumulator = Math.min(0.08, accumulator + frameDt);
          while (accumulator >= FIXED_DT) {
            accumulator -= FIXED_DT;
            if (startBox.active) {
              stepBox(player, FIXED_DT);
              if (!startBox.active) tellOpeningBreak();
              continue;
            }
            session.elapsedSec += FIXED_DT;
            workoutCursorSec += FIXED_DT;
            session.simWallMs += FIXED_DT * 1000;

            // Compute active workout or calibration phase
            let targetErgWatts = 0;
            let activeIvMode: 'erg' | 'free' = 'erg';
            let selfPaced = false;
            if (mode === 'workout' && workout) {
              if (skipWorkoutPending) {
                skipWorkoutPending = false;
                let sCursor = 0;
                for (let i = 0; i < workout.intervals.length; i++) {
                  const blockEnd = sCursor + workout.intervals[i].durationSec;
                  if (workoutCursorSec < blockEnd) {
                    if (i < workout.intervals.length - 1) {
                      workoutCursorSec = blockEnd + 0.001;
                    }
                    break;
                  }
                  sCursor = blockEnd;
                }
              }
              let tCursor = 0;
              let idx = workout.intervals.length - 1;
              for (let i = 0; i < workout.intervals.length; i++) {
                if (workoutCursorSec < tCursor + workout.intervals[i].durationSec) {
                  idx = i;
                  break;
                }
                tCursor += workout.intervals[i].durationSec;
              }
              const iv = workout.intervals[idx];
              activeIvMode = iv.mode ?? 'erg';
              const frac = Math.max(0, Math.min(1, (workoutCursorSec - tCursor) / Math.max(1, iv.durationSec)));
              targetErgWatts = Math.round(
                career.calibration.ftp * getIntervalTargetFtpPct(iv, frac) * (workoutBiasRef.current / 100)
              );
              session.lastTargetErgWatts = targetErgWatts;
              session.lastActiveIvMode = activeIvMode;

              if (idx !== lastPhaseIdx) {
                const isFirst = lastPhaseIdx < 0;
                activityRecorder.markLap(iv.label, session.simWallMs, activeIvMode === 'free' ? 0 : targetErgWatts);
                lastPhaseIdx = idx;
                blockStartSec = session.elapsedSec;
                lastWorkoutCountdown = null;
                if (isFirst) audio.playBeep(820, 0.14, 0.18);
                else audio.playCountdownTick(true);
              }
              const leftBlockSec = tCursor + iv.durationSec - workoutCursorSec;
              const nextIdx = idx + 1;
              if (leftBlockSec <= 10 && nextIdx < workout.intervals.length && announcedBlockIdx !== nextIdx) {
                announcedBlockIdx = nextIdx;
                const nextIv = workout.intervals[nextIdx];
                if (isFreeRide ? nextIv.targetFtpPct > FREE_SPRINT_FROM_PCT : isWorkBlock(nextIv)) {
                  const nextW = Math.round(career.calibration.ftp * nextIv.targetFtpPct * (workoutBiasRef.current / 100));
                  say(spokenBlock(nextIv.durationSec, nextIv.mode === 'free' ? null : nextW, !isFreeRide && nextIdx === lastRoundAt), 3, true);
                }
              }
              if (!isFreeRide && !hasSaidDone && nextIdx === workout.intervals.length && leftBlockSec <= 4) {
                hasSaidDone = true;
                say(SESSION_DONE, 3);
              }
              if (idx < workout.intervals.length - 1 && leftBlockSec > 0 && leftBlockSec <= 3.0) {
                const cd = Math.ceil(leftBlockSec);
                if (cd !== lastWorkoutCountdown) {
                  lastWorkoutCountdown = cd;
                  audio.playCountdownTick(false);
                }
              } else {
                lastWorkoutCountdown = null;
              }
              // A Free Ride goes on until the rider stops it
              if (!isFreeRide && workoutCursorSec >= workoutPlannedSec) {
                handleCompleteWorkout();
                break;
              }
            } else if (mode === 'calibration') {
              readPowerTest(session.elapsedSec, testMoment);
              targetErgWatts = Math.round(career.calibration.ftp * testMoment.phase.targetPct);
              selfPaced = testMoment.selfPaced;
              session.lastTargetErgWatts = targetErgWatts;
              session.lastSelfPaced = selfPaced;
              if (testMoment.idx !== lastPhaseIdx) {
                activityRecorder.markLap(testMoment.phase.label, session.simWallMs, selfPaced ? 0 : targetErgWatts);
                lastPhaseIdx = testMoment.idx;
                const isHard = testMoment.phase.kind !== 'easy';
                audio.playBeep(isHard ? 1180 : 740, isHard ? 0.5 : 0.16, isHard ? 0.3 : 0.2);
              }
              if (testMoment.countdown !== lastCountdown) {
                lastCountdown = testMoment.countdown;
                if (lastCountdown !== null) audio.playBeep(740, 0.14, 0.24);
              }
              const line = POWER_TEST_LINES[testLineIdx];
              if (line && session.elapsedSec >= line.atSec) {
                testLineIdx++;
                say(line.text, 3);
              }
              if (session.elapsedSec >= POWER_TEST_SEC) {
                handleCompleteCalibration();
                break;
              }
            }

            // Read input (BLE Smart Trainer vs Virtual Simulator)
            virtualRef.current.ergFollow = mode !== 'race' && ergFollowRef.current && activeIvMode !== 'free';
            virtualRef.current.ergWatts = targetErgWatts;

            let rawWatts = 0;
            let cadenceRpm = 0;
            const hrBpm = bleTrainer.hrBpm;
            const bleSteer = controlsDisabledRef.current ? 0 : bleTrainer.steerInput;
            let steer = 0;

            if (!useVirtualRef.current) {
              rawWatts = bleTrainer.powerW;
              cadenceRpm = bleTrainer.cadenceRpm;
              steer = bleSteer !== 0 ? bleSteer : virtualRef.current.lateralSteer;
              bleSampleTicks += 1;
            } else {
              const vs = virtualRef.current.step(FIXED_DT, career.calibration.ftp, career.calibration.power6s);
              rawWatts = vs.powerW;
              cadenceRpm = vs.cadenceRpm;
              steer = bleSteer !== 0 ? bleSteer : vs.lateralSteer;
              virtualSampleTicks += 1;
            }

            // Record telemetry aggregates
            session.lastRawWatts = rawWatts;
            meters.tickRaw(rawWatts, FIXED_DT);
            wattSum += rawWatts;
            wattSamples += 1;
            totalWorkJ += rawWatts * FIXED_DT;
            if (rawWatts > maxPlayerWatts) maxPlayerWatts = rawWatts;
            if (player.effortState === 'sprint') {
              if (rawWatts > sprintPeakW) sprintPeakW = rawWatts;
            } else {
              sprintPeakW = 0;
            }

            if (mode === 'workout' && targetErgWatts > 0) {
              // A sprint has no target to settle on, and five free seconds would be a third of it
              const inGrace = (activeIvMode !== 'free' && session.elapsedSec - blockStartSec < 5.0) || session.elapsedSec - session.ergResumeSec < 10;
              const hit =
                inGrace ||
                (activeIvMode === 'free'
                  ? rawWatts >= targetErgWatts * 0.85
                  : Math.abs(rawWatts - targetErgWatts) <= Math.max(25, targetErgWatts * 0.12));
              if (hit) inZoneSamples += 1;
              blockLog.tick(lastPhaseIdx, rawWatts, targetErgWatts, hit, FIXED_DT);
            }
            if (mode === 'calibration') powerTest.tick(rawWatts, testMoment.phase.kind, FIXED_DT);

            // Step 36-48 rider peloton physics & AI
            stepContext.elapsedSec = session.elapsedSec;
            stepContext.playerRawWatts = rawWatts;
            stepContext.playerCadenceRpm = cadenceRpm;
            stepContext.playerHrBpm = hrBpm;
            stepContext.playerLateralSteer = steer;
            stepContext.teamOrder = teamOrderRef.current;
            stepPelotonSimulation(stepContext);
            duel?.tick(session.elapsedSec);

            // Record raw trainer telemetry at 1 Hz (zero-GC scratch sample)
            const rs = spline.sampleAtDistanceInto(player.distanceM, recSampleScratch);
            activityRecorder.tick(
              rawWatts,
              cadenceRpm,
              hrBpm,
              player.speedMs,
              rs.position.x,
              rs.position.y,
              rs.position.z,
              rs.gradePct,
              FIXED_DT,
              session.simWallMs,
              mode === 'workout' && activeIvMode !== 'free' ? targetErgWatts : 0
            );

            speedSumMs += player.speedMs;
            draftSumPct += player.draftFactor * 100;

            // The 3 s power on screen is what reaches the road
            const appliedW = player.powerW;
            meters.applied.push(appliedW);

            if (freeRideTracker) {
              const segDone = freeRideTracker.step(player.distanceM, appliedW, FIXED_DT);
              const activeSegId = freeRideTracker.getActiveSegmentId();
              if (activeSegId !== null && activeSegId !== lastActiveSegmentId) {
                audio.playSegmentStart();
              }
              lastActiveSegmentId = activeSegId;
              if (segDone) {
                audio.playBeep(segDone.isNewPr ? 1320 : 1040, 0.25, 0.24);
                if (segDone.isNewPr) {
                  say(`New personal record on ${segDone.name}.`, 3);
                }
              }
            }

            // Loop scenic road smoothly during Workouts / Calibration
            if (routeClock) {
              routeClock.tick(player.distanceM, session.elapsedSec);
              if (player.distanceM >= spline.totalLengthM - ROUTE_END_M) {
                routeRide = routeClock.finish(session.elapsedSec);
                handleCompleteWorkout();
                break;
              }
            } else if (mode !== 'race' && player.distanceM >= spline.totalLengthM - 250) {
              const wrapDelta = spline.totalLengthM - 600;
              for (const r of activeRiders) {
                r.distanceM = Math.max(0, r.distanceM - wrapDelta);
                if (r.prevDistanceM !== undefined) r.prevDistanceM = Math.max(0, r.prevDistanceM - wrapDelta);
                r.finished = false;
              }
              activityRecorder.markWrap();
              freeRideTracker?.onWrap();
              lastActiveSegmentId = null;
            }

            if (mode === 'race') {
              // Ten times a second is plenty, and keeps this off the physics rate: every call makes new objects
              if (++objectiveTick % 6 === 0) session.objectives = evaluateObjectives(
                session.objectives,
                player,
                activeRiders,
                player.finished,
                session.komBestRank,
                session.sprintBestRank,
                getBreakawayContext(),
                (player.distanceM / Math.max(1, spline.totalLengthM)) * 100
              );
              if (player.finished) {
                handleCompleteRace();
                break;
              }
              calls.objectives(player, objectiveTick % 6 === 0);
              if (stage.format === 'road') {
                breakaway.tick(player, FIXED_DT);
                if (stepMetrics.isPlayerInBreak && (teamOrderRef.current === 'chase' || teamOrderRef.current === 'leadout')) resetOrder();
                calls.road(player);
              }
              calls.distance(player, objectiveTick % 6 === 0);
              story.tick(rawWatts, player.distanceM, player.position, !!stepMetrics.isPlayerInBreak, FIXED_DT);
            }

            if (windStage.crosswindSectors !== windSectors) {
              windSectors = windStage.crosswindSectors;
              session.crosswinds = readCrosswinds();
              for (const c of session.crosswinds) c.isAnnounced = c.startM < player.distanceM;
              advicePlaces = readAdvicePlaces();
            }
            calls.crosswinds(player);

            // Drive live FTMS smart trainer resistance
            trainerControl.load(player, targetErgWatts, activeIvMode, selfPaced ? testMoment.phase.kind : null);
          }
        }

        // Render interpolated 3D scene every frame (0 React re-renders per frame!)
        if (isTimeTrial) updateStaggeredField(activeRiders, drawnRiders, spline.totalLengthM);
        if (stepMetrics.activeAttackerName !== session.lastAttackerName) {
          session.lastAttackerName = stepMetrics.activeAttackerName;
          session.lastAttackerId = session.lastAttackerName
            ? activeRiders.find((r) => r.name === session.lastAttackerName)?.id ?? null
            : null;
        }
        sceneCtrl.activeAttackerId = session.lastAttackerId;
        if (mode === 'race' && !ended && stage.format === 'road') {
          tv.update(player);
        }
        const skipPausedRender = pausedRef.current && !ended && pausedFrameRenderedRef.current;
        if (!skipPausedRender) {
          sceneCtrl.startBoxProgress = startBox.active
            ? (startBox.totalSec - startBox.leftSec) / Math.max(1, startBox.totalSec)
            : null;
          const { crowdIntensity, fps } = sceneCtrl.renderFrame(
            drawnRiders,
            pausedRef.current && !ended ? 0 : frameDt,
            accumulator / FIXED_DT,
            nameplateElsRef.current
          );
          if (pausedRef.current && !ended) {
            pausedFrameRenderedRef.current = true;
          } else {
            pausedFrameRenderedRef.current = false;
          }
          if (now - lastFpsPush > 500) {
            lastFpsPush = now;
            const liveFpsTxt = `${fps} FPS`;
            const pauseFpsTxt = sceneCtrl.gpuRendererLabel ? `${fps} FPS · ${sceneCtrl.gpuRendererLabel}` : liveFpsTxt;
            if (fpsElRef.current && fpsElRef.current.textContent !== pauseFpsTxt) fpsElRef.current.textContent = pauseFpsTxt;
            if (liveFpsElRef.current && liveFpsElRef.current.textContent !== liveFpsTxt) liveFpsElRef.current.textContent = liveFpsTxt;
            // Measured twice a second, so the zones follow the HUD whatever its scale and content
            for (let i = 0; i < hudPanelElsRef.current.length; i++) {
              const box = hudPanelElsRef.current[i]?.getBoundingClientRect();
              sceneCtrl.hudPanels[i * 4] = box?.left ?? 0;
              sceneCtrl.hudPanels[i * 4 + 1] = box?.top ?? 0;
              sceneCtrl.hudPanels[i * 4 + 2] = box?.right ?? 0;
              sceneCtrl.hudPanels[i * 4 + 3] = box?.bottom ?? 0;
            }
          }
          lastCrowdIntensity = crowdIntensity;
        }
        const crowdIntensity = lastCrowdIntensity;
        if (pausedRef.current || holdRef.current !== null) {
          if (!wasAudioFaded) {
            wasAudioFaded = true;
            audio.fadeAmbient();
          }
        } else {
          wasAudioFaded = false;
          spline.sampleAtDistanceInto(player.distanceM, audioSampleScratch);
          const windRadNow = (windStage.windDirectionDeg * Math.PI) / 180;
          const headwindMs = windStage.windSpeedMs * Math.cos(windRadNow - audioSampleScratch.headingRad);
          let nearbyPackCount = 0;
          for (let i = 0; i < activeRiders.length; i++) {
            const r = activeRiders[i];
            const gapM = r.distanceM - player.distanceM;
            const side = r.lateralOffsetM - player.lateralOffsetM;
            const closing = Math.abs(r.speedMs - player.speedMs);
            if (!r.isPlayer && gapM * passGaps[i] < 0 && Math.abs(gapM) < 3 && Math.abs(side) < 2.6 && closing > 0.7) audio.playPass(side / 2, closing);
            passGaps[i] = gapM;
            if (!r.isPlayer && Math.abs(r.distanceM - player.distanceM) <= 12) nearbyPackCount++;
          }
          if (mode === 'race' && !ended) {
            // Loud when somebody attacks past them, and when he sprints for the win in front of them
            if (session.lastAttackerName && session.lastAttackerName !== cheeredAttacker && crowdIntensity > 0.5) {
              cheeredAttacker = session.lastAttackerName;
              audio.cheer(3);
            }
            if (stage.format === 'road' && player.position <= 3 && spline.totalLengthM - player.distanceM < 300) audio.cheer(3);
          }
          audio.update(
            player.speedMs,
            player.surface === 'cobbles',
            player.powerW < 20,
            // The noise of the finish straight carries a few hundred metres down the road
            mode === 'race' ? Math.max(crowdIntensity, 1 - (spline.totalLengthM - player.distanceM) / 450) : crowdIntensity,
            frameDt,
            player.draftFactor,
            headwindMs,
            nearbyPackCount
          );
          audio.updateNear(sceneRef.current?.motoAheadM ?? null, player.speedMs, player.powerW / Math.max(100, career.calibration.ftp), player.cadenceRpm);
        }

        if (!ended && session.elapsedSec - lastKeptSec >= 30) {
          lastKeptSec = session.elapsedSec;
          if (session.elapsedSec >= 120) callbacksRef.current.onKeepRide(buildRecordedPayload(true), getFreeRideExtras());
        }

        // Push HUD React snapshot at ~6 Hz (zero inner-loop sorts/filters!)
        if (!skipPausedRender && now - lastUiPush > 160) {
          lastUiPush = now;
          if (!ended) nameWinner();
          const nextLineObj = stage.lines.find(
            (l) => l.distKm * 1000 * spline.scaleFactor > player.distanceM
          );

          // Sync simulator slider readout on sprint and arrow keys
          if (useVirtualRef.current) {
            const syncW =
              virtualRef.current.sprintTimerSec > 0
                ? Math.round(virtualRef.current.currentWatts)
                : ergFollowRef.current
                ? Math.round(virtualRef.current.ergWatts)
                : virtualRef.current.targetWatts;
            setSimWatts(syncW);
          }

          const isRoadRace = mode === 'race' && stage.format === 'road';
          const nearestAheadM = isRoadRace ? readNearestAhead(activeRiders, player) : null;

          let sprintCue: SprintCue | null = null;
          let isDropped = false;
          if (mode === 'race' && stage.format === 'road') {
            sprintCue = readSprintCue(player, nextLineObj, nearestAheadM !== null);
            isDropped = session.isPlayerDropped;
          }

          const { windArrowDeg, windMs, windRelLabel } = readWind(spline, windStage, player);

          const power3sW = meters.applied.read(player.powerW);

          const rivalId = career.rival?.riderId ?? null;
          const nearbyRiders = readNearbyRiders(activeRiders, player, rivalId, power3sW);
          const chaserSummary = isRoadRace ? readChasers(groups) : undefined;
          const rivalWatch = isRoadRace ? readRivalWatch(activeRiders, player, rivalId, session.lastAttackerId) : null;
          const teammates = isRoadRace ? readTeammates(activeRiders, teamOrderRef.current, director?.escort) : [];

          const rawPower3sW = meters.raw.read(Math.round(session.lastRawWatts));

          let woInfo: HudState['woInfo'];
          let freeRide: HudState['freeRide'];
          if (isFreeRide && workout) {
            const live = freeRideLive(
              career,
              workout,
              activityRecorder.liveDistanceM / 1000,
              activityRecorder.liveAscentM,
              session.elapsedSec,
              freeRideTracker?.getSessionBonusCash() ?? 0
            );
            if (live.challenge?.isHit && !isChallengeHit) {
              isChallengeHit = true;
              audio.playBeep(1180, 0.4, 0.26);
              showToast(route ? 'ROUTE DONE' : 'CHALLENGE DONE', 'good', 3);
              say(route ? 'Route done. Roll over the line.' : 'Challenge done. Ride on, or stop whenever you like.', 3);
            }
            freeRide = {
              ...live,
              challenge: route ? null : live.challenge, // the top bar shows how far it is to the finish
              elapsedSec: session.elapsedSec,
              ...readFreeRideCue(workout, workoutCursorSec),
              segment: freeRideTracker?.getHudSnapshot() ?? null,
              nextSegment: freeRideTracker?.getNextSegment(player.distanceM) ?? null,
              routeGapSec: routeClock?.gapSec() ?? null,
              routeBestDistM: routeClock?.bestDistM() ?? null,
            };
          } else if (mode === 'workout' && workout) {
            woInfo = readWorkoutInfo({
              workout,
              intervals: workoutIntervalsSummary,
              plannedSec: workoutPlannedSec,
              cursorSec: workoutCursorSec,
              ftp: career.calibration.ftp,
              biasPct: workoutBiasRef.current,
              rawPower3sW,
              isInGrace: session.elapsedSec - blockStartSec < 5.0 || session.elapsedSec - session.ergResumeSec < 10,
              compliancePct: getCompliancePct(),
              isErgOn: ergFollowRef.current,
            });
          }

          const calInfo = mode === 'calibration' ? readPowerTestInfo(powerTest, career.calibration, session.elapsedSec) : undefined;

          const markerDots = readMarkerDots(activeRiders, rivalId, stepMetrics.pelotonDist);

          const playerToBreakM = stepMetrics.playerToBreakM ?? null;
          if (playerToBreakM === null) bridgeTrend.reset();
          else bridgeTrend.sample(session.elapsedSec, player.distanceM, stepMetrics.playerToBreakSec ?? 0);
          // An attack that is still being chased has no trend yet: the minute starts when the break is let go
          const isBreakOn = stepMetrics.breakawayCount > 0 && !!stepMetrics.isBreakEstablished;
          if (!isBreakOn) breakTrend.reset();
          else breakTrend.sample(session.elapsedSec, stepMetrics.pelotonDist, stepMetrics.breakawayGapSec);

          // What is going on, what to do about it and how hard to ride, in that order of importance
          let situation: Situation | null = null;
          let gapToBestSec: number | null = null;
          const pace = readPace(player, power3sW);
          const hudDt = Math.max(0, session.elapsedSec - lastHudSec);
          lastHudSec = session.elapsedSec;
          if (mode === 'race' && stage.format === 'road') {
            let nextM = -Infinity;
            for (let i = 0; i < activeRiders.length; i++) {
              if (!activeRiders[i].isPlayer && activeRiders[i].distanceM > nextM) nextM = activeRiders[i].distanceM;
            }
            // Once riders are home the bunch is no longer on the road to compare with
            if (groups.finishedCount === 0 && !player.finished) {
              const leadM = player.distanceM - nextM;
              story.company(player.distanceM, isDropped, leadM > 0 ? leadM : null);
            }
            const leftM = spline.totalLengthM - player.distanceM;
            situation = situationHold.update(readSituation(player, groups, stepMetrics, leftM, pace !== null, isDropped), session.elapsedSec);
          } else if (duel) {
            if (pace) story.target(pace.state === 'ON PACE', hudDt);
            const sector = duel.takeSector();
            if (sector) {
              story.sector(sector.sector, sector.place, sector.gapSec);
              if (!sector.isQuiet) showToast(sectorText(sector), sector.place <= 3 ? 'good' : 'race', 2);
            }
            if (session.elapsedSec > TT_ORDER_FROM_SEC) {
              const best = activeRiders.find((r) => r.position === (player.position === 1 ? 2 : 1));
              if (best) gapToBestSec = player.gapToLeaderSec - best.gapToLeaderSec;
              situation = duel.pill(player);
              const news = duel.takePlaceNews(player.position);
              if (news) {
                say(spokenTtPlace(news.place, news.isUp, Math.random()), 3);
                story.moment(player.distanceM, `${news.isUp ? 'Up' : 'Down'} to ${formatOrdinal(news.place)}`, 2);
              }
            }
          }
          let action: HudState['action'] = null;
          if (director && actionReader && readQuietRadio && readMoments) {
            const { isLoose, isBridgingOver } = actionReader.update(player, power3sW, pace, sprintCue, situation !== null);

            const nextAction = pickNextAction(actionReader.actionInput);
            const windCue = readQuietRadio(player, { power3sW, pace, nextAction, isLoose, isBridgingOver, isDropped, shownMessage, hudDt });
            action = startBox.active ? null : cueHold.update(nextAction ?? windCue, session.elapsedSec, pace !== null, isDropped);

            // The moments to read back after the race
            const isInBreakNow = !!stepMetrics.isPlayerInBreak && director.isPlayerBreakAnnounced;
            readMoments(player, isInBreakNow, isDropped);
          }
          const nextMessage = messages.update(session.elapsedSec);
          if (nextMessage !== shownMessage) {
            shownMessage = nextMessage;
            setMessage(nextMessage);
          }

          const currentGear = bleTrainer.gear;
          const gearKey = currentGear ? `${currentGear.front}-${currentGear.rear}` : '';
          if (gearKey && lastGearKey && gearKey !== lastGearKey) audio.playShiftClick();
          if (gearKey) lastGearKey = gearKey;

          setHud({
            elapsedSec: session.elapsedSec,
            distanceTotalM: spline.totalLengthM,
            player: isRoadRace ? { ...player, groupLabel: readGroupLabel(player, isDropped) } : { ...player },
            isWaiting: holdRef.current !== null,
            signature: signature?.isActive ? `${typeDef(signature.type).name.toUpperCase()} +${Math.round(signature.bonus * 100)}%` : null,
            power3sW,
            rawPowerW: Math.round(session.lastRawWatts),
            rawPower3sW,
            avgPowerW: Math.round(wattSum / Math.max(1, wattSamples)),
            liveNpW: meters.liveNpW(),
            sprintPeakW: sprintPeakW > 0 ? Math.round(sprintPeakW) : undefined,
            gear: currentGear,
            powerTrace: meters.trace(),
            workKj: Math.round(totalWorkJ / 1000),
            riderCount: activeRiders.length,
            markerDots,
            objectives: session.objectives.map((o) => ({ ...o })),
            breakawayCount: stepMetrics.breakawayCount,
            // In the break the gap that counts is the player's own, the one the list and the advice give
            gapToBreakSec: stepMetrics.isPlayerInBreak && groups.bunchBackM !== null ? groups.bunchBackSec : stepMetrics.breakawayGapSec,
            breakTrend: breakTrend.label(session.elapsedSec),
            bridgeTrend: bridgeTrend.label(session.elapsedSec),
            playerToBreakM,
            pelotonPaceLabel: stepMetrics.pelotonPaceLabel,
            nearestAheadM,
            windArrowDeg,
            windMs,
            windRelLabel,
            crosswind: stepMetrics.crosswind ?? 0,
            isInGutter: !!stepMetrics.isPlayerInGutter,
            nearbyRiders,
            teammates,
            isBreakEstablished: !!stepMetrics.isBreakEstablished && !!director?.isBreakAnnounced,
            chasingTeamCode: chaserHold.update(stepMetrics.chasingTeamCode ?? null, stepMetrics.breakawayCount > 0, session.elapsedSec),
            nextLineLabel: nextLineObj?.label ?? null,
            nextLineType: nextLineObj?.type ?? null,
            nextLineDistM: nextLineObj ? nextLineObj.distKm * 1000 * spline.scaleFactor - player.distanceM : 0,
            isPlayerInBreak: !!stepMetrics.isPlayerInBreak && !!director?.isPlayerBreakAnnounced,
            gapToBestSec,
            situation,
            action,
            pace,
            woInfo,
            freeRide,
            calInfo,
            startBox: startBox.active
              ? {
                  leftSec: startBox.leftSec,
                  totalSec: startBox.totalSec,
                  stageName: stage.name,
                  bullets: startBoxBrief.bullets,
                  radioLine: session.startBoxRadioLine,
                  countdown: startBox.leftSec > 0 && startBox.leftSec <= START_BOX_COUNTDOWN_SEC ? Math.ceil(startBox.leftSec) : null,
                }
              : undefined,
            chaserSummary,
            rivalWatch,
          });
        }
      };

      raf = requestAnimationFrame(loop);
    })();

    return () => {
      alive = false;
      cancelAnimationFrame(raf);
      window.removeEventListener('resize', onResize);
      resizeObs?.disconnect();
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onBlur);
      stopBikeAction();
      cancelPendingOrder();
      speaker.stop();
      speakerRef.current = null;
      bleTrainer.sendSimGrade(0, 100, { immediate: true }); // back to a flat road, whatever was held or climbed
      audio.dispose();
      sceneCtrl.dispose();
    };
  }, [stage.id, mode, workout?.id, career.distanceScale, weatherOverride]);

  // On a narrow screen the side panels meet in the middle, so race messages sit above the dock instead
  const centerInDock = hudLayout.narrow && mode === 'race';
  const lines: ReadonlySet<PhoneLine> = hud
    ? linesToShow(hud, message, mode === 'race', mode === 'race' && stage.format === 'road', hudLayout.phone !== null)
    : new Set<PhoneLine>(['message']);
  // An upright phone has room above the player for the start box, and none below
  const isStartBoxOnTop = hudLayout.phone === 'upright' && Boolean(hud?.startBox);
  // Training on a phone: the line beside the pause button does for the top bar, except on a route, which has a finish and a best time
  const isPhoneTraining = hudLayout.phone !== null && mode !== 'race' && !route;
  const isSideCard = hudLayout.phone === 'side' && mode !== 'race' && !isFreeRide;
  const centerColumn = (
    <RaceCenter
      hud={hud}
      showStartBox={!isStartBoxOnTop}
      isPhone={hudLayout.phone !== null}
      lines={lines}
      message={message}
      onFinishWorkout={() => finishWorkoutNowRef.current?.()}
      onFinishCalibration={() => finishCalNowRef.current?.()}
      onWorkoutBias={adjustWorkoutBias}
      onWorkoutSkip={() => skipWorkoutBlockRef.current?.()}
      onToggleErg={() => setErgFollow((f) => !f)}
    />
  );

  return (
    <div
      className={`fixed inset-0 z-40 bg-[#070b12] overflow-hidden select-none ${
        finishPlace !== null ? '[&>*:not(canvas):not([data-finish])]:invisible' : ''
      }`}
    >
      {tvShot && finishPlace === null && (
        <div
          aria-hidden
          className="absolute z-20 pointer-events-none rounded-md ring-2 ring-slate-950"
          style={{ left: tvShot.x, top: tvShot.y, width: tvShot.w, height: tvShot.h }}
        >
          <div className="absolute left-0 bottom-0 flex items-stretch text-[15px] font-bold leading-none">
            <span className="bg-red-600 text-white px-2 py-1.5">LIVE</span>
            <span className="bg-slate-950 text-white px-2.5 py-1.5">{tvShot.title}</span>
          </div>
        </div>
      )}
      {finishPlace !== null && isReplay && (
        <div data-finish className="absolute left-0 top-0 z-30 pl-[4vw] pt-[5vh] pointer-events-none">
          <div className="inline-block bg-red-600 text-white font-display font-extrabold leading-none px-5 py-3 text-[clamp(1.5rem,2.6vw,2.75rem)]">Replay</div>
          <div className="bg-slate-950 text-slate-100 text-lg px-5 py-2 w-fit">Press any key for the result</div>
        </div>
      )}
      {finishPlace !== null && !isReplay && (
        <div data-finish className="absolute left-0 bottom-0 z-30 pl-[5vw] pb-[7vh] pointer-events-none">
          <div className="inline-block bg-yellow-400 text-slate-950 font-display font-extrabold leading-none px-[2vw] py-[1.6vh] text-[clamp(3rem,7.5vw,9rem)]">
            {finishPlace === 1 ? 'Winner' : formatOrdinal(finishPlace)}
          </div>
          <div className="bg-slate-950 text-white font-display font-bold px-[2vw] py-[1.2vh] text-[clamp(1.25rem,2.4vw,2.5rem)] w-fit">
            {stage.name}
          </div>
          {finishStats && (
            <div className="bg-slate-950/95 border-t border-slate-700/80 text-slate-200 font-mono text-base sm:text-[clamp(1.1rem,1.5vw,1.75rem)] px-[2vw] py-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 w-fit tabular-nums">
              <span>{formatTime(finishStats.timeSec)}</span>
              <span className="text-slate-500" aria-hidden>·</span>
              {finishStats.margin && (
                <>
                  <span className="text-emerald-300 font-bold">{finishStats.margin}</span>
                  <span className="text-slate-500" aria-hidden>·</span>
                </>
              )}
              <span>{finishStats.avgWatts} W average</span>
              {finishStats.objectivesTotal > 0 && (
                <>
                  <span className="text-slate-500" aria-hidden>·</span>
                  <span>
                    {finishStats.objectivesDone}/{finishStats.objectivesTotal} goals
                  </span>
                </>
              )}
            </div>
          )}
        </div>
      )}
      {/* 3D WebGL2 Canvas */}
      <canvas ref={canvasRef} className="w-full h-full block" />

      {/* Projected Rider Nameplates (Pooled DOM refs — zero per-frame React re-renders) */}
      {!loading &&
        Array.from({ length: NAMEPLATE_POOL_SIZE }).map((_, i) => (
          <div
            key={i}
            ref={(el) => {
              nameplateElsRef.current[i] = el;
            }}
            style={{ display: 'none', fontSize: (hudLayout.phone ? 13 : 11) * hudLayout.scale }}
            className="fixed top-0 left-0 pointer-events-none px-2 py-0.5 rounded-md font-bold tracking-wide shadow-md whitespace-nowrap items-center gap-1 will-change-transform data-[tone=rival]:bg-rose-500/90 data-[tone=rival]:text-white data-[tone=rival]:border data-[tone=rival]:border-rose-200 data-[tone=wheel]:bg-yellow-400 data-[tone=wheel]:text-slate-950 data-[tone=attack]:bg-orange-400/95 data-[tone=attack]:text-slate-950 data-[tone=attack]:border data-[tone=attack]:border-orange-100 data-[tone=mate]:bg-sky-500/85 data-[tone=mate]:text-slate-950 data-[tone=star]:bg-slate-900/92 data-[tone=star]:text-amber-300 data-[tone=star]:border data-[tone=star]:border-amber-400/75 data-[tone=pack]:bg-slate-950/75 data-[tone=pack]:text-slate-100 data-[tone=pack]:border data-[tone=pack]:border-slate-700/70"
          />
        ))}

      {!loading && hold && !paused && finishPlace === null && (
        <div role="status" className="absolute inset-x-0 top-[32%] [@media(max-height:480px)]:top-[14%] z-30 flex justify-center px-4 pointer-events-none">
          <div className="bg-slate-950 border-2 border-yellow-400 rounded-xl px-10 py-6 phone:px-5 phone:py-4 text-center max-w-2xl shadow-2xl">
            <div className="font-display font-extrabold text-white text-5xl phone:text-3xl leading-tight">
              {hold === 'pedal' ? 'Start pedalling' : bleTrainer.link === 'reconnecting' ? 'Trainer lost, reconnecting' : 'No trainer connected'}
            </div>
            <p className="mt-2 text-xl phone:text-base text-slate-200">
              {hold === 'pedal'
                ? 'You roll out when your power comes in.'
                : 'Your ride waits here and goes on where you left it. Keep pedalling so the trainer stays awake.'}
            </p>
            {hold === 'lost' && (
              <button type="button" onClick={onOpenTrainer} className="mt-4 pointer-events-auto rounded-lg bg-yellow-400 text-slate-950 font-bold text-lg px-6 py-3">
                Trainer settings
              </button>
            )}
          </div>
        </div>
      )}

      {loading && (
        <LoadingCard mode={mode} stage={stage} career={career} workout={workout} weatherOverride={weatherOverride} pct={loadPct} />
      )}

      {/* Race HUD, scaled as one piece so it can be read from the bike */}
      <div
        className="absolute top-0 left-0 z-20 origin-top-left pointer-events-none"
        style={{
          width: `${100 / hudLayout.scale}%`,
          height: `${100 / hudLayout.scale}%`,
          transform: `scale(${hudLayout.scale})`,
        }}
      >
        {!loading && !centerInDock && (
          <div
            ref={(el) => {
              hudPanelElsRef.current[1] = el;
            }}
            className={`absolute z-20 flex flex-col items-center gap-1.5 ${isSideCard ? 'left-[56vw] right-3' : 'left-1/2 -translate-x-1/2 w-full px-3'} ${
              isSideCard ? 'top-17' : mode === 'race' ? 'top-3 max-w-[min(560px,calc(100%-640px))]' : `max-w-[540px] ${hudLayout.narrow ? 'top-24 max-sm:top-60 [@media(max-height:760px)]:max-sm:top-51' : 'top-3'}`
            }`}
          >
            {hud && !hud.startBox && !isPhoneTraining && (
              <RaceTopBar
                hud={hud}
                mode={mode}
                title={mode === 'workout' ? workout?.name ?? '' : '11-Min Calibration'}
                isTT={stage.format === 'tt' && mode === 'race'}
                isRoute={Boolean(route)}
              />
            )}
            {hud?.freeRide && (
              <div className="sm:hidden w-full pointer-events-auto">
                <FreeRideCard ride={hud.freeRide} onFinish={() => finishWorkoutNowRef.current?.()} />
              </div>
            )}
            {centerColumn}
          </div>
        )}

        {/* Top Left: Zwift-style Power Box, Zone Bar, Draft/Steer, Objectives & Team Orders */}
        {!loading && hud && (
          <div
            ref={(el) => {
              hudPanelElsRef.current[0] = el;
            }}
            className="absolute top-3 max-sm:top-16 left-3 z-20 flex flex-col gap-2 w-max pointer-events-auto"
          >
            <RaceLeftColumn
              hud={hud}
              stage={stage}
              mode={mode}
              title={mode === 'workout' ? workout?.name ?? '' : '11-Min Calibration'}
              ftp={career.calibration.ftp}
              weightKg={career.calibration.weightKg}
              abilities={career.abilities}
              isCompact={hudLayout.narrow}
              isUpright={hudLayout.phone === 'upright'}
              isFull={isFull}
              teamOrder={teamOrder}
              pendingOrder={pendingOrder}
              onFinishWorkout={() => finishWorkoutNowRef.current?.()}
              steerDisabled={paused || controlsDisabled}
              onOrder={changeTeamOrder}
              onSteer={(dir) => virtualRef.current.setPointerSteer(dir)}
            />
            {isStartBoxOnTop && hud.startBox && (
              <div className="w-[calc(100vw-24px)]"><StartBoxCard sb={hud.startBox} /></div>
            )}
          </div>
        )}

        {/* Top Right: Controls, Elevation Profile & 10-Rider Leaderboard */}
        {!loading && hud && (
          <div
            ref={(el) => {
              hudPanelElsRef.current[2] = el;
            }}
            className="absolute top-3 right-3 z-20 flex flex-col items-end gap-2 pointer-events-auto"
          >
            <RaceRightColumn
              hud={hud}
              stage={stage}
              scaleFactor={displayScale}
              isRace={mode === 'race'}
              isFreeRide={isFreeRide}
              freeRideSegments={freeRideSegments}
              isFull={isFull}
              showNearby={!(hudLayout.narrow && hudLayout.short) && !hudLayout.phone}
              showsRideLine={isPhoneTraining}
              cameraMode={cameraMode}
              muted={muted}
              coachVoice={coachVoice}
              onCoachVoice={toggleCoachVoice}
              paused={paused}
              showLiveFps={showLiveFps}
              liveFpsRef={liveFpsElRef}
              onCamera={() => {
                if (sceneRef.current) setCameraMode(sceneRef.current.cycleCameraMode());
              }}
              onMute={() => {
                setMuted(!muted);
                setSoundMuted(!muted);
                audioRef.current?.setMuted(!muted);
                if (speakerRef.current) {
                  speakerRef.current.muted = !muted;
                  if (!muted) speakerRef.current.stop();
                }
              }}
              onOpenTrainer={onOpenTrainer}
              onPause={() => setPaused((p) => !p)}
              onExit={() => {
                if ((hud?.elapsedSec ?? 0) >= 15 && finishPlace === null) setPaused(true);
                else onExit();
              }}
            />
          </div>
        )}

        {/* Bottom Broadcast Telemetry Dock + Slim Single-Row Simulator Bar */}
        {!loading && hud && (
          <div
            ref={(el) => {
              hudPanelElsRef.current[3] = el;
            }}
            className="absolute bottom-2.5 left-1/2 -translate-x-1/2 z-20 w-[96%] max-w-5xl flex flex-col items-center gap-1.5 pointer-events-none"
          >
            {/* It lies over the team orders on a phone on its side, so only the bar itself takes a tap. On a low screen the left panel reaches down to here, so the messages keep to its right */}
            {centerInDock && (
              <div
                className={hudLayout.phone === 'side' || (hudLayout.short && stage.format === 'road') ? `w-full flex flex-col items-center gap-1.5 ${hudLayout.phone ? '' : 'sm:pl-[345px]'}` : 'contents'}
                style={hudLayout.phone === 'side' ? ROAD_LINES_STYLE : undefined}
              >
                {centerColumn}
              </div>
            )}
            {hudLayout.phone && hud.woInfo && (
              <WorkoutControls
                wo={hud.woInfo}
                isPhone
                isOnSide={hudLayout.phone === 'side'}
                onFinish={() => finishWorkoutNowRef.current?.()}
                onBias={adjustWorkoutBias}
                onSkip={() => skipWorkoutBlockRef.current?.()}
                onToggleErg={() => setErgFollow((f) => !f)}
              />
            )}
            <RaceDock
              hud={hud}
              stage={stage}
              isRace={mode === 'race'}
              isFull={isFull && mode === 'race'}
              lines={lines}
              ftp={career.calibration.ftp}
              peakW={career.calibration.power6s}
              weightKg={career.calibration.weightKg}
              abilities={career.abilities}
              isVirtual={useVirtualTrainer}
              simWatts={simWatts}
              ergFollow={ergFollow}
              steerDisabled={paused || controlsDisabled}
              onSteer={(dir) => virtualRef.current.setPointerSteer(dir)}
              onWatts={(w) => {
                setErgFollow(false);
                setSimWatts(w);
                virtualRef.current.setWatts(w);
              }}
              onSprint={() => virtualRef.current.triggerSprint()}
              onToggleErg={isFreeRide ? undefined : () => setErgFollow((f) => !f)}
            />
          </div>
        )}
      </div>

      {paused && !loading && (
        <PauseOverlay
          mode={mode}
          isFreeRide={isFreeRide}
          avgPowerW={hud?.avgPowerW ?? 0}
          liveNpW={hud?.liveNpW ?? null}
          showOrders={mode === 'race' && stage.format === 'road'}
          canSavePartial={
            (mode === 'workout' && (hud?.elapsedSec ?? 0) >= 60) ||
            (mode === 'calibration' && (hud?.elapsedSec ?? 0) >= 60)
          }
          soundLevel={soundLevel}
          onSoundLevel={(level) => {
            setSoundLevel(level);
            saveSoundLevel(level);
            audioRef.current?.setLevel(level);
          }}
          graphicsQuality={graphicsQuality}
          onGraphicsQuality={(q: GraphicsQuality) => {
            setGraphicsQuality(q);
            saveGraphicsQuality(q);
            sceneRef.current?.setQuality(q);
            pausedFrameRenderedRef.current = false;
          }}
          fpsRef={fpsElRef}
          onResume={() => setPaused(false)}
          onSaveAndExit={() => {
            setPaused(false);
            if (mode === 'workout') finishWorkoutNowRef.current?.();
            else finishCalNowRef.current?.();
          }}
          onExit={onExit}
        />
      )}
    </div>
  );
};
