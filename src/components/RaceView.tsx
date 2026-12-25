import { createSignature } from '../engine/signature';
import { typeDef } from '../engine/riderType';
import React, { useEffect, useRef, useState } from 'react';
import {
  CameraMode,
  CareerState,
  CoachObjective,
  LiveRiderSimState,
  RaceResultEntry,
  RaceStory,
  StageDefinition,
  TeamOrder,
  WorkoutDefinition,
} from '../types/game';
import { getDistanceScaleFactor } from '../data/stages';
import { getIntervalTargetFtpPct, isWorkBlock, lastRoundIdx } from '../data/workouts';
import { BlockLog, ergResumeFactor, RiddenBlock } from '../engine/blockLog';
import { CourseSpline } from '../engine/CourseSpline';
import { buildStartList, escortUntilM, findEscort, paveRaceSectors, PelotonStepContext, PelotonStepMetrics, stepPelotonSimulation } from '../engine/pelotonAI';
import { freeRideLive, getWorkoutPlannedSec, racePrep } from '../engine/career';
import { hasGoldCuffs } from '../engine/seasonGoals';
import { GapClock } from '../engine/gapClock';
import { GapTrend } from '../engine/gapTrend';
import { isSoundMuted, setSoundMuted } from '../renderer/uiSound';
import { fanSupport } from '../engine/fans';
import { evaluateObjectives, planStageObjectives } from '../engine/objectives';
import { buildRaceResults } from '../engine/raceResults';
import {
  COACH_COMPANY_M,
  createSprintCoach,
  createWheelState,
  sprintGoDistanceM,
  SprintCoachInput,
  SprintCue,
  updateSprintCoach,
  updateWheel,
  WHEEL_FROM_M,
} from '../engine/sprintCoach';
import {
  computeAbilityMultipliers,
  computeEquipmentStats,
} from '../engine/physiology';
import { bleTrainer } from '../hardware/bleTrainer';
import { VirtualTrainerState } from '../hardware/virtualTrainer';
import { getGraphicsQuality, GraphicsQuality, NAMEPLATE_POOL_SIZE, RaceSceneController, saveGraphicsQuality } from '../renderer/RaceScene';
import { AudioEngine, getSoundLevel, saveSoundLevel } from '../renderer/AudioEngine';
import { RaceCenter } from './race/RaceCenter';
import { RaceDock } from './race/RaceDock';
import { RaceLeftColumn } from './race/RaceLeftColumn';
import { RaceRightColumn } from './race/RaceRightColumn';
import { RaceTopBar } from './race/RaceTopBar';
import { PauseOverlay } from './race/PauseOverlay';
import { HudState, NearbyRider, PaceHud } from './race/hudState';
import { createPlayerGroups, readGroups } from '../engine/groups';
import { MessageQueue, MessageTone, RaceMessage } from '../engine/messageQueue';
import { PaceState, paceState, PaceTarget, planCoursePacing, planSolo, terrainShiftPct } from '../engine/pacing';
import {
  createNextActionInput,
  describeClimb,
  describeDropped,
  describeFinale,
  FINALE_GROUPS_M,
  findOpenMove,
  isBridgingToBreak,
  isLooseOnRoad,
  NextActionInput,
  pickNextAction,
  RoadSpot,
  Situation,
  spotPlayer,
} from '../engine/raceHud';
import { ChaserHold, ContactHold, CueHold } from '../engine/cueHold';
import {
  createPowerTestMoment,
  POWER_TEST_PHASES,
  POWER_TEST_SEC,
  PowerTestRecorder,
  PowerTestResult,
  powerTestResult,
  readPowerTest,
} from '../engine/powerTest';
import { RaceStoryRecorder } from '../engine/raceTracker';
import { createReaderInput, isAttackOutOfReach, RaceReader, RoadFeature } from '../engine/raceReader';
import { hasTrain } from '../engine/rivalTrains';
import { sectorText, TT_ORDER_FROM_SEC, TtDuel } from '../engine/ttDuel';
import { ActivityRecorder, DEFAULT_GEO_ANCHOR, RecordedActivityData } from '../engine/activityRecorder';
import { CrackWatch } from '../engine/crackWatch';
import { coachRead, crackLine, isBunchNews, isPersonalNews, isResultFocusedRace, MISSED_LINE, SESSION_DONE, spokenBlock, spokenBriefing, spokenClimb, spokenDistance, spokenRadio, spokenReminder, spokenSprintCue, spokenTtPlace, spokenWheel } from '../engine/coachVoice';
import { placeLine, welcomeLine, winnerLine } from '../engine/announcer';
import { getStageWeather, StageWeather, WEATHER_LABEL } from '../data/weather';
import { CoachSpeaker, isCoachVoiceOn, setCoachVoiceOn } from '../renderer/CoachSpeaker';
import { TEAMS_2026 } from '../data/teamsAndRiders';
import { findClimbs } from '../engine/pacing';
import { getCourse } from '../engine/courseInsight';
import { getHudLayout } from '../utils/hudLayout';
import { attackText, getRaceDirector, isAtSprint, MOVE_ATTACK } from '../engine/raceDirector';
import { overallNote } from '../engine/tourPlay';
import { createStaggeredField, updateStaggeredField } from '../engine/ttStart';
import { energyState, riderEnergyPct, shortReservePct, teammateJob } from '../engine/teamEnergy';
import { buildStartBoxBriefing, createStartBox, stepStartBox } from '../engine/startBox';
import { computeLiveNp, formatRole, formatSurname, formatOrdinal, formatTierLabel } from '../utils/format';
import { CourseProfile } from './CourseProfile';
import { WorkoutProfileSvg } from './WorkoutProfileSvg';

// Keys the browser would otherwise use to re-click a focused button, nudge the slider or scroll
const isCapturedRaceKey = (key: string) => key === ' ' || key.startsWith('Arrow');

export interface RecordedRidePayload {
  data: RecordedActivityData;
  source: 'ble' | 'virtual';
  trainerName?: string;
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
  onKeepRide: (ride: RecordedRidePayload) => void;
  onOpenTrainer: () => void;
  onFinishRace: (
    results: RaceResultEntry[],
    objectives: CoachObjective[],
    maxWatts: number,
    rideSummary?: { avgSpeedKmh: number; workKj: number; avgDraftPct: number; frontKm?: number; story?: RaceStory },
    recorded?: RecordedRidePayload
  ) => void;
  onFinishWorkout: (
    avgWatts: number,
    compliancePct: number,
    durationSec: number,
    recorded?: RecordedRidePayload,
    inZoneSec?: number,
    blocks?: RiddenBlock[]
  ) => void;
  onFinishCalibration: (result: PowerTestResult, recorded?: RecordedRidePayload) => void;
}

/** The bunch starts to fight for position this far before an open sector. */
/** A job to be well placed at a point: said this far before it, while there is still time to move up. */
const PLACE_WARN_M = 700;
/** So far past an intermediate sprint the rider still rolls out of it. */
const SPRINT_COAST_M = 350;
/** Own lead-out man this close ahead: the player is in the train. */
const TRAIN_WHEEL_M = 9;
const CROSSWIND_WARN_M = 400;
const COBBLES_WARN_M = 250;
/** Seconds between two spoken words about wheels before a sprint. */
const WAIT_CUE_VOICE_SEC = 12;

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

/** Why the ride stands still although nobody paused it. */
type TrainerHold = 'pedal' | 'lost' | null;

/** On a Free Ride every part is free; one harder than this is an optional sprint. */
const FREE_SPRINT_FROM_PCT = 1.2;

export const RaceView: React.FC<RaceViewProps> = ({
  mode,
  stage,
  career,
  workout,
  weatherOverride,
  useVirtualTrainer,
  controlsDisabled = false,
  onExit,
  onKeepRide,
  onOpenTrainer,
  onFinishRace,
  onFinishWorkout,
  onFinishCalibration,
}) => {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const virtualRef = useRef(new VirtualTrainerState());
  const audioRef = useRef<AudioEngine | null>(null);
  const [tvShot, setTvShot] = useState<{ x: number; y: number; w: number; h: number; title: string } | null>(null);
  const [isReplay, setIsReplay] = useState(false);
  const [soundLevel, setSoundLevel] = useState(getSoundLevel);
  const [graphicsQuality, setGraphicsQuality] = useState<GraphicsQuality>(getGraphicsQuality);
  const pausedFrameRenderedRef = useRef(false);
  const sceneRef = useRef<RaceSceneController | null>(null);

  const [loading, setLoading] = useState(true);
  const [loadPct, setLoadPct] = useState(0);
  const [loadLabel, setLoadLabel] = useState('Initializing 3D world...');
  const [paused, setPaused] = useState(false);
  const [finishPlace, setFinishPlace] = useState<number | null>(null);
  const isFreeRide = mode === 'workout' && Boolean(workout?.freeRide);
  const scaleFactorForLoad = mode === 'race' ? getDistanceScaleFactor(career.distanceScale) : 1;
  const loadCourse = React.useMemo(
    () => (loading && mode === 'race' ? getCourse(stage, scaleFactorForLoad) : null),
    [loading, mode, stage, scaleFactorForLoad]
  );
  const loadObjective = React.useMemo(
    () => (loading && mode === 'race' ? planStageObjectives(stage, career)[0] : null),
    [loading, mode, stage, career.role, career.teamId, career.distanceScale]
  );
  const loadTip = React.useMemo(() => {
    if (isFreeRide) return 'Tip: There is no clock and no target. Ride as long as you like, then finish to bank your euros.';
    if (mode === 'workout') return 'Tip: Press [ and ] to tweak ERG bias ±5%, or E to switch between ERG and Slope mode.';
    if (mode === 'calibration') return 'Tip: Keep the 8-minute block even and comfortably hard. You should have something left at the end.';
    if (stage.format === 'tt') return 'Tip: Aero tuck on fast descents and stay close to your target watts on every rise.';
    const tips = [
      'Tip: Sit inside the draft to save 30–40% of your power on flat roads.',
      'Tip: Use team radio 1/Q Sit In, 2/W Chase, 3/E Move up / Leadout, and 4/R Attack.',
      'Tip: Press C to cycle cameras (Chase, Peloton, Heli, Moto, First-Person).',
      'Tip: On crosswind sectors, move into the front 15 before the echelons split.',
    ];
    return tips[stage.name.length % tips.length];
  }, [mode, isFreeRide, stage.format, stage.name]);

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

  useEffect(() => {
    let lastLink = bleTrainer.link;
    return bleTrainer.subscribeLink(() => {
      if (bleTrainer.link !== lastLink) {
        lastLink = bleTrainer.link;
        setBleLinkTick((n) => n + 1);
      }
    });
  }, []);

  const changeTeamOrder = (next: TeamOrder) => {
    if (next === 'attack' && teamOrderRef.current === 'attack') return; // someone is already on the way
    setTeamOrder(next);
    teamOrderRef.current = next;
    triggerOrderToastRef.current?.(next);
  };

  // A slip on the close button must not end the ride
  useEffect(() => {
    const ask = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener('beforeunload', ask);
    return () => window.removeEventListener('beforeunload', ask);
  }, []);

  // The picture can drop out for a moment, for example when the computer switches graphics: wait for it
  useEffect(() => {
    const canvas = canvasRef.current;
    const onLost = () => setPaused(true);
    canvas?.addEventListener('webglcontextlost', onLost);
    return () => canvas?.removeEventListener('webglcontextlost', onLost);
  }, []);

  // Keep the screen awake: hands are on the bars, not on the mouse
  useEffect(() => {
    let lock: { release: () => Promise<void> } | null = null;
    let alive = true;
    const hold = async () => {
      const wl = (navigator as unknown as { wakeLock?: { request: (t: 'screen') => Promise<{ release: () => Promise<void> }> } }).wakeLock;
      if (!wl || document.visibilityState !== 'visible') return;
      try {
        const next = await wl.request('screen');
        if (alive) lock = next;
        else void next.release();
      } catch {
        // Not allowed right now, for example on low battery
      }
    };
    void hold();
    document.addEventListener('visibilitychange', hold);
    return () => {
      alive = false;
      document.removeEventListener('visibilitychange', hold);
      void lock?.release().catch(() => {});
    };
  }, []);

  useEffect(() => {
    if (paused || loading || controlsDisabled) {
      virtualRef.current.clearInputs();
    }
  }, [paused, loading, controlsDisabled]);

  useEffect(() => {
    if (paused) {
      audioRef.current?.fadeAmbient();
      speakerRef.current?.stop();
    }
  }, [paused]);

  // A hidden tab stands still, so the wind and the voice must not go on without it; the next frame brings the sound back
  useEffect(() => {
    const onHide = () => {
      if (document.visibilityState !== 'hidden') return;
      audioRef.current?.fadeAmbient();
      speakerRef.current?.stop();
    };
    document.addEventListener('visibilitychange', onHide);
    return () => document.removeEventListener('visibilitychange', onHide);
  }, []);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    let alive = true;
    let raf = 0;

    const scaleFactor = mode === 'race' ? getDistanceScaleFactor(career.distanceScale) : 1.0;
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
    const gapClock = mode === 'race' ? new GapClock(activeRiders, spline.totalLengthM) : undefined;

    let objectives: CoachObjective[] =
      mode === 'race'
        ? planStageObjectives(stage, career)
        : [];

    const abilitiesMult = computeAbilityMultipliers(career.abilities);
    const signature = mode === 'race' ? createSignature(career, stage, spline) : undefined;
    const equipmentStats = computeEquipmentStats(career.equipped);
    const linesCrossed = new Set<string>();
    const lineCrossCounts: Record<string, number> = {};
    let komBestRank: number | null = null;
    let sprintBestRank: number | null = null;
    const initBreakRiders = activeRiders.filter((r) => r.groupLabel === 'Breakaway' && !r.isPlayer);
    const initSorted = [...activeRiders].sort((a, b) => b.distanceM - a.distanceM);
    const initPelAnchor = initSorted[Math.min(initSorted.length - 1, Math.floor(initSorted.length * 0.42))];
    const initPelDist = initPelAnchor?.distanceM ?? 0;
    const initPelSpeed = Math.max(5, initPelAnchor?.speedMs ?? 10);
    const initMaxBreakDist = initBreakRiders.reduce((m, r) => Math.max(m, r.distanceM), 0);
    const initBreakGapSec =
      initBreakRiders.length > 0 && gapClock ? gapClock.lead.secondsSincePassage(initPelDist, 0) : 0;

    let breakawayFormed = initBreakRiders.length > 0;
    let minBreakGapAfterFormed = breakawayFormed ? initBreakGapSec : 999;
    const director = mode === 'race' && stage.format === 'road' ? getRaceDirector(activeRiders) : undefined;
    let radioSeq = 0;
    let playerInBreakSec = 0;
    let chaseWorkSec = 0;
    let objectiveTick = 0;
    let prevFrontSec = 0;
    let announcedBreakClosing = false;
    let announcedFlamme = false;
    const announcedAttackers = new Set<string>();
    const announcedObjectives = new Set<string>();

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
      isBreakEstablished: breakawayFormed,
      isPlayerInBreak: false,
      chasingTeamCode: undefined,
    };
    const gapTrend = new GapTrend();
    const sprintCoach = createSprintCoach();
    const coachInput: SprintCoachInput = {
      elapsedSec: 0,
      finishM: Infinity,
      intermediateM: Infinity,
      speedMs: 0,
      gradePct: 0,
      powerW: 0,
      ftp: career.calibration.ftp,
      companyCount: 0,
      groupPlace: 1,
      hasWheelAhead: false,
    };
    let announcedLeadoutGo = false;
    let attackRadioSec = -Infinity;
    const contact = new ContactHold();
    const missedLines = new Set<string>();
    let hasWarnedPlace = false;
    let wasBridging = false;

    const readBreakaway = () => {
      const isCaught = breakawayFormed && !stepMetrics.isBreakEstablished;
      if (stepMetrics.breakawayCount === 0) {
        return {
          formed: breakawayFormed,
          isAnnounced: false,
          currentGapSec: 0,
          minGapAfterFormedSec: breakawayFormed ? 0 : 999,
          playerInBreakSec,
          isCaught,
        };
      }
      const gapSec = stepMetrics.breakawayGapSec;
      // Short-lived attacks do not count: only a break the bunch has let go
      if (gapSec >= 11 && stepMetrics.isBreakEstablished) breakawayFormed = true;
      if (breakawayFormed) {
        minBreakGapAfterFormed = Math.min(minBreakGapAfterFormed, gapSec);
      }
      return {
        formed: breakawayFormed,
        isAnnounced: stepMetrics.isBreakEstablished && !!director?.isBreakAnnounced,
        currentGapSec: gapSec,
        minGapAfterFormedSec: minBreakGapAfterFormed,
        playerInBreakSec,
        isCaught,
      };
    };
    const getBreakawayContext = () => ({
      ...readBreakaway(),
      movesJoined: (director?.attacksFollowed ?? 0) + (director?.attacksLaunched ?? 0),
      chaseWorkSec,
      avgPowerPct: wattSamples > 0 ? (wattSum / wattSamples / career.calibration.ftp) * 100 : 0,
      behindBunchM: stepMetrics.pelotonDist - (activeRiders.find((r) => r.isPlayer)?.distanceM ?? 0),
    });

    let elapsedSec = 0;
    let workoutCursorSec = 0;
    let wattSum = 0;
    let wattSamples = 0;
    let totalWorkJ = 0;
    let speedSumMs = 0;
    let draftSumPct = 0;
    let maxPlayerWatts = 0;
    let inZoneSamples = 0;
    let lastUiPush = 0;
    let lastFpsPush = 0;
    let lastPhaseIdx = -1;
    let lastCountdown: number | null = null;
    let lastWorkoutCountdown: number | null = null;
    let blockStartSec = 0;
    let skipWorkoutPending = false;
    let lastTargetErgWatts = 0;
    let lastActiveIvMode: 'erg' | 'free' = 'erg';
    let lastSelfPaced = false;
    let justResumedBle = false;
    // After a pause the load comes back over a few seconds, not all at once on cold legs
    let ergResumeSec = -Infinity;
    let lastAttackerName: string | undefined;
    let lastAttackerId: string | null = null;
    const powerTest = new PowerTestRecorder();
    const testMoment = createPowerTestMoment();
    const hudTestMoment = createPowerTestMoment();
    const cueHold = new CueHold();
    const chaserHold = new ChaserHold();
    let wasOnBridge = false;
    // Zero-GC 3-second rolling power ring buffers (180 ticks @ 60 Hz)
    const powerBuf = new Float32Array(180);
    let powerBufIdx = 0;
    let powerBufCount = 0;
    let powerBufSum = 0;
    const rawBuf = new Float32Array(180);
    let rawBufIdx = 0;
    let rawBufCount = 0;
    let rawBufSum = 0;
    // Zero-GC 1 Hz raw-watt ribbon (60 s) + 30 s rolling Normalized Power accumulators
    const powerTraceBuf = new Uint16Array(60);
    let traceIdx = 0;
    let traceCount = 0;
    let traceAccumSec = 0;
    let traceBinSum = 0;
    let traceSnapshot: number[] = [];
    let traceDirty = false;
    const npBuf = new Float32Array(30);
    let npIdx = 0;
    let npCount = 0;
    let npWindowSum = 0;
    let npFourthSum = 0;
    let npWindowCount = 0;
    let lastRawWatts = 0;
    let wasAudioFaded = false;
    const audioSampleScratch = spline.sampleAtDistance(0);
    const playerSampleOut = spline.sampleAtDistance(0);
    const climbSampleScratch = spline.sampleAtDistance(0);
    let hasPedalled = false;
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
    let hasBriefed = false;
    const startBox = createStartBox(mode === 'race' && stage.format === 'road');
    const startBoxBrief = buildStartBoxBriefing(
      stage,
      objectives,
      career.riderName.split(' ')[0],
      career.role,
      Math.random()
    );
    let startBoxRadioLine = startBoxBrief.intro;
    let startBoxLastGradeSec = -1;
    let calledThreeKm = false;
    let calledTrain = false;
    // Nobody lines up a train for a wall
    const lastM = 500 * spline.scaleFactor;
    const isUphillFinish = ((spline.sampleAtDistance(spline.totalLengthM).position.y - spline.sampleAtDistance(spline.totalLengthM - lastM).position.y) / lastM) * 100 > 3;
    let hasReminded = false;
    let hasNamedWinner = false;
    let cheeredAttacker: string | null = null;
    let waitCueSaidSec = -Infinity;

    const sceneCtrl = new RaceSceneController(canvas);
    sceneCtrl.rivalRiderId = career.rival?.riderId ?? null;
    sceneRef.current = sceneCtrl;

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
        if (at.surface === 'cobbles' && !isRough) features.push({ kind: 'cobbles', label: '', atM: d });
        isRough = at.surface === 'cobbles';
      }
    }
    const reader = new RaceReader(features);
    const readerInput = createReaderInput();
    const crackWatch = director ? new CrackWatch(director, activeRiders, spline.totalLengthM) : null;
    const duel = isTimeTrial
      ? new TtDuel(activeRiders, spline.totalLengthM, stage.lines.filter((l) => l.type === 'split').map((l) => l.distKm * 1000 * spline.scaleFactor))
      : null;
    const wheel = createWheelState();
    const isTrainSprinter = (i: number) => !!director && hasTrain(director.rivalTrains, i);
    let isPlayerDropped = false;
    let lastHudSec = 0;
    let wasInBreak = false;
    let wasLost = false;
    let contactSec = 0;
    let movesLaunched = 0;
    let movesFollowed = 0;
    const say = (text: string | null, priority = 2, canRepeat = false) => {
      if (text) reader.noteMessage(elapsedSec);
      speaker.say(text, priority, canRepeat);
    };
    const showToast = (text: string, tone: MessageTone = 'race', priority = 2, shelfSec = 8) => {
      reader.noteMessage(elapsedSec);
      messages.push(text, tone, elapsedSec, priority, shelfSec);
    };
    /** Metres to the nearest attacker ahead of the player. */
    const nearestAttackM = (player: LiveRiderSimState) => {
      let m = Infinity;
      for (let i = 0; i < activeRiders.length; i++) {
        if (!isMovingRider(i) || activeRiders[i].isPlayer) continue;
        m = Math.min(m, Math.max(0, activeRiders[i].distanceM - player.distanceM));
      }
      return m;
    };
    /** The coach has asked for an attack or a break, and it is not done yet: then a teammate up the road is no reason to sit on. */
    const wantsAway = () => objectives.some((o) => !o.completed && (o.type === 'breakaway_time' || o.type === 'join_attack'));
    const sayRadio = (text: string, kind: 'info' | 'good' | 'alert' = 'info', priority = 1) => {
      reader.noteMessage(elapsedSec);
      messages.push(text, 'radio', elapsedSec, priority, 7);
      audio.playRadio(kind);
      // The bunch and what it does about the break are no longer his race once he has lost it
      if (isPlayerDropped && isBunchNews(text)) return;
      // In the sprint only the sprint counts
      if (priority < 5 && (sprintCoach.cue === 'go' || sprintCoach.cue === 'keep_pushing' || sprintCoach.cue === 'to_the_line')) return;
      say(spokenRadio(text, (code) => teamNames.get(code), Math.random(), wasOnBridge, wantsAway(), isResultFocusedRace(objectives, career.role)), priority >= 5 ? 5 : kind === 'info' && priority < 3 && !isPersonalNews(text) ? 2 : 3);
    };
    const resetOrder = () => {
      if (teamOrderRef.current === 'sit_in') return;
      teamOrderRef.current = 'sit_in';
      setTeamOrder('sit_in');
    };
    const story = new RaceStoryRecorder(career.calibration.ftp, spline.totalLengthM);
    const activityRecorder = new ActivityRecorder(stage.geo ?? DEFAULT_GEO_ANCHOR, Date.now(), career.calibration.ftp);
    const recSampleScratch = spline.sampleAtDistance(0);
    let bleSampleTicks = 0;
    let virtualSampleTicks = 0;
    let wasPausedOrHeld = false;
    let simWallMs = Date.now();
    let lastKeptSec = 0;
    const buildRecordedPayload = (isSoFar = false): RecordedRidePayload => {
      const totalTicks = bleSampleTicks + virtualSampleTicks;
      const source: 'ble' | 'virtual' =
        bleSampleTicks > 0 && virtualSampleTicks / Math.max(1, totalTicks) < 0.05 ? 'ble' : 'virtual';
      return {
        data: isSoFar ? activityRecorder.snapshot() : activityRecorder.finish(Date.now()),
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
        prev.scale === next.scale && prev.narrow === next.narrow && prev.short === next.short ? prev : next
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
        const next = sceneCtrl.cycleCameraMode();
        setCameraMode(next);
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
        if (k === '1' || k === 'q') changeTeamOrder('sit_in');
        else if (k === '2' || k === 'w') changeTeamOrder('chase');
        else if (k === '3' || k === 'e') changeTeamOrder('leadout');
        else if (k === '4' || k === 'r') changeTeamOrder('attack');
      }
      // In a road race W is a team order, so the watts are on the arrows
      if (mode === 'race' && stage.format === 'road' && (k === 'w' || k === 's')) return;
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
    const ORDER_CYCLE: readonly TeamOrder[] = ['sit_in', 'chase', 'leadout', 'attack'];
    const stopBikeAction = bleTrainer.subscribeBikeAction((action) => {
      if (ended || loadingRef.current || controlsDisabledRef.current || pausedRef.current) return;
      if (action === 'cycle_camera') {
        setCameraMode(sceneCtrl.cycleCameraMode());
      } else if (action === 'cycle_order' && mode === 'race' && stage.format === 'road') {
        const idx = ORDER_CYCLE.indexOf(teamOrderRef.current);
        const next = ORDER_CYCLE[(idx + 1) % ORDER_CYCLE.length];
        changeTeamOrder(next);
      }
    });

    /** A television picture above the dock on the right, when there is room for it and the action is out of sight. */
    let tvUntilSec = -1;
    let tvNextSec = 0;
    let tvAttackerId: string | null = null;
    let hasShownWinnerTv = false;
    let hasShownMove = false;
    const endTv = () => {
      if (!sceneCtrl.tv) return;
      sceneCtrl.tv = null;
      setTvShot(null);
    };
    const showTv = (riderId: string, title: string, isAtLine: boolean, sec: number) => {
      const right = hudPanelElsRef.current[2]?.getBoundingClientRect();
      const dock = hudPanelElsRef.current[3]?.getBoundingClientRect();
      if (!right || !dock || !sceneCtrl.hasPowerToSpare || window.innerWidth < 1000) return;
      const top = right.bottom + 12;
      const h = Math.min(dock.top - 14 - top, right.width * 0.5625);
      if (h < 110) return;
      const w = h * (16 / 9);
      const box = { x: Math.round(right.right - w), y: Math.round(top), w: Math.round(w), h: Math.round(h) };
      sceneCtrl.tv = { riderId, isAtLine, ...box };
      setTvShot({ ...box, title });
      tvUntilSec = elapsedSec + sec;
      tvNextSec = elapsedSec + 45;
    };

    /** Once, when the first man is over the line. A time trial has no winner before everybody is in. */
    const nameWinner = () => {
      if (hasNamedWinner || mode !== 'race' || stage.format !== 'road') return;
      const first = activeRiders.find((r) => r.finished && r.position === 1);
      if (!first || first.isPlayer) return;
      hasNamedWinner = true;
      speaker.announce(winnerLine(first.name, teamNames.get(first.teamCode)));
    };

    const handleCompleteRace = () => {
      if (ended || !gapClock) return;
      ended = true;
      endTv();
      for (let sector = duel?.takeSector(); sector; sector = duel?.takeSector()) story.sector(sector.sector, sector.place, sector.gapSec);
      const results = buildRaceResults({
        riders: activeRiders,
        gapClock,
        elapsedSec,
        playerNationality: career.nationality,
        playerAvgWatts: Math.round(wattSum / Math.max(1, wattSamples)),
      });
      const playerObj = activeRiders.find((x) => x.isPlayer)!;
      const finalObj = evaluateObjectives(
        objectives,
        playerObj,
        activeRiders,
        true,
        komBestRank,
        sprintBestRank,
        getBreakawayContext(),
        (playerObj.distanceM / Math.max(1, spline.totalLengthM)) * 100
      );
      const rideSummary = {
        avgSpeedKmh: Number(((speedSumMs / Math.max(1, wattSamples)) * 3.6).toFixed(1)),
        workKj: Math.round(totalWorkJ / 1000),
        avgDraftPct: Math.round(draftSumPct / Math.max(1, wattSamples)),
        frontKm: (playerObj.breakawayDistM ?? 0) / 1000,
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
      if (playerObj.position === 1) speaker.announce(winnerLine(playerObj.name, teamNames.get(playerObj.teamCode)));
      else {
        nameWinner();
        speaker.announce(placeLine(playerObj.name, playerObj.position));
      }
      let shown = false;
      const showResults = () => {
        if (shown || !alive) return;
        shown = true;
        onFinishRace(results, finalObj, maxPlayerWatts, rideSummary, recorded);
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

    // Time trials: who set the best time at each check, and the one who took it off or behind the player
    const bestAtCheck = new Map<string, { sec: number; name: string }>();
    const ledAtCheck = new Map<string, { sec: number; label: string }>();
    const onLineCrossed = (id: string, label: string, type: string, rider: LiveRiderSimState, rank: number) => {
      if (mode !== 'race') return; // the lines of a race mean nothing in training on its road
      if (type === 'split') {
        const atSec = rider.splitsSec?.[id] ?? elapsedSec;
        const name = `${formatSurname(rider.name)} (${rider.teamCode})`;
        const best = bestAtCheck.get(id);
        if (!best) bestAtCheck.set(id, { sec: atSec, name });
        const led = ledAtCheck.get(id);
        if (rider.isPlayer) {
          activityRecorder.markLap(label, simWallMs);
          const gapSec = best ? atSec - best.sec : 0;
          story.timeChecks.push({ label, place: rank, gapSec: Math.round(gapSec * 10) / 10 });
          if (best) showToast(`${label}: P${rank} · +${gapSec.toFixed(1)}s to ${best.name}`, 'race', 3);
          else {
            ledAtCheck.set(id, { sec: atSec, label });
            showToast(`${label}: P1 · BEST TIME`, 'good', 3);
          }
          audio.playBeep(700, 0.18, 0.2);
        } else if (led) {
          ledAtCheck.delete(id);
          showToast(`${led.label}: you lead ${name} by ${(atSec - led.sec).toFixed(1)}s`, 'good', 2);
        }
        return;
      }
      if (!rider.isPlayer) return;
      if (type === 'kom') {
        activityRecorder.markLap(`KOM ${label}`, simWallMs);
        komBestRank = komBestRank === null ? rank : Math.min(komBestRank, rank);
        showToast(`KOM ${label}: P${rank}`, 'race', 3);
        story.moment(rider.distanceM, `${formatOrdinal(rank)} over ${label}`, rank <= 6 ? 3 : 1);
        audio.playBeep(920, 0.2, 0.22);
      } else if (type === 'sprint') {
        activityRecorder.markLap(`Sprint ${label}`, simWallMs);
        sprintBestRank = sprintBestRank === null ? rank : Math.min(sprintBestRank, rank);
        showToast(`SPRINT ${label}: P${rank}`, 'race', 3);
        story.moment(rider.distanceM, `${formatOrdinal(rank)} at ${label}`, rank <= 6 ? 3 : 1);
        audio.playBeep(880, 0.2, 0.22);
      }
    };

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
      linesCrossed,
      lineCrossCounts,
      outMetrics: stepMetrics,
      gapClock,
      onLineCrossed,
    };

    const pacing = mode === 'race' ? planCoursePacing(stage, spline, career.calibration, equipmentStats.bikeWeightKg) : null;
    const climbs = pacing?.climbs ?? [];
    const groups = createPlayerGroups();
    let pacedClimb = -1;
    let paceTarget: PaceTarget | null = pacing && stage.format === 'tt' ? pacing.key : null;
    // The next crosswind sector in race metres, with one warning each
    const crosswinds = (mode === 'race' && stage.format === 'road' ? stage.crosswindSectors ?? [] : []).map((c) => ({
      label: c.label,
      startM: c.fromKm * 1000 * spline.scaleFactor,
      isAnnounced: false,
    }));
    const cobbles = (paveRaceSectors(stage) ?? []).map((c) => ({ startM: c.fromKm * 1000 * spline.scaleFactor, endM: c.toKm * 1000 * spline.scaleFactor }));
    let lastPace: PaceState | null = null;
    /** Target power and how the legs compare, on climbs and all through a time trial. */
    const readPace = (player: LiveRiderSimState, power3sW: number): PaceHud | null => {
      if (mode !== 'race') return null;
      const isTT = stage.format === 'tt';
      const d = player.distanceM;
      if (!isTT) {
        let idx = -1;
        for (let i = 0; i < climbs.length; i++) if (d >= climbs[i].climb.startM && d < climbs[i].climb.endM) idx = i;
        if (idx !== pacedClimb) {
          pacedClimb = idx;
          lastPace = null;
          paceTarget = idx < 0 ? null : climbs[idx].target;
        }
      }
      // The last metres are a sprint, whatever the plan said
      if (!paceTarget || spline.totalLengthM - d < 400) return null;
      const shift = isTT ? terrainShiftPct(player.gradePct) : 0;
      lastPace = paceState(power3sW, paceTarget, shift, lastPace);
      const lowW = Math.round((paceTarget.lowW * (1 + shift)) / 5) * 5;
      const highW = Math.round((paceTarget.highW * (1 + shift)) / 5) * 5;
      const climb = climbs[pacedClimb]?.climb;
      return {
        title: isTT ? 'TARGET' : `CLIMB ${((climb.endM - d) / 1000).toFixed(1)} km · ${climb.avgGradePct.toFixed(1)}%`,
        lowW,
        highW,
        state: lastPace,
        needle: Math.max(0.01, Math.min(0.99, 0.5 + ((power3sW - (lowW + highW) / 2) / Math.max(1, highW - lowW)) * 0.2)),
      };
    };

    const actionInput: NextActionInput = createNextActionInput();
    const BUNCH_SPOT: RoadSpot = { kind: 'bunch' };
    const isMovingRider = (i: number) => director?.move[i] === MOVE_ATTACK;
    let ordersDone = 0;
    let escortsDone = 0;
    let wasInGutter = false;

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
    const getCompliancePct = () => (wattSamples > 0 ? Math.round((inZoneSamples / wattSamples) * 100) : 100);

    const FIXED_DT = 1 / 60; // 60 Hz physics
    const handleCompleteWorkout = () => {
      if (ended) return;
      ended = true;
      bleTrainer.sendSimGrade(0, 100, { immediate: true }); // never leave the rider against the last target
      const avg = wattSamples > 0 ? wattSum / wattSamples : career.calibration.ftp * 0.7;
      onFinishWorkout(avg, getCompliancePct(), elapsedSec, buildRecordedPayload(), inZoneSamples * FIXED_DT, blockLog.ridden());
    };

    const handleCompleteCalibration = () => {
      if (ended) return;
      ended = true;
      const res = powerTestResult(powerTest, career.calibration);
      onFinishCalibration(res, buildRecordedPayload());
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
        await sceneCtrl.loadStage(stage, spline, drawnRiders, (pct, lbl) => {
          if (!alive) return;
          setLoadPct(pct);
          setLoadLabel(lbl);
        }, { seasonNumber: career.seasonNumber, look: career.look, style: career.style, cuffs: hasGoldCuffs(career), fan: fanSupport(career), weatherOverride });
      } catch (err) {
        console.warn('Stage asset load warning:', err);
      }
      if (!alive) return;
      setLoading(false);
      audio.start();
      if (mode === 'race' && breakawayFormed) {
        const gapTxt = `${Math.round(initBreakGapSec)} seconds`;
        if (objectives.some((o) => o.type === 'chase_breakaway')) {
          sayRadio(`${initBreakRiders.length} riders are already away with ${gapTxt}. Call Chase to bring them back`);
        } else {
          sayRadio(`${initBreakRiders.length} riders are already away with ${gapTxt}. ${objectives.some((o) => o.type === 'breakaway_time' || o.type === 'join_attack') ? 'Look for the next attack' : 'Stay sheltered'}`);
        }
      }

      if (mode === 'race') speaker.announce(welcomeLine(stage.name, activeRiders.length));

      let lastTime = performance.now();
      let accumulator = 0;
      let lastCrowdIntensity = 0;

      const loop = (now: number) => {
        if (!alive) return;
        raf = requestAnimationFrame(loop);
        const frameDt = Math.min(0.1, (now - lastTime) / 1000);
        lastTime = now;

        const player = activeRiders.find((x) => x.isPlayer)!;

        // A real rider needs a moment to clip in, and must never be moved by watts nobody pushes
        if (!useVirtualRef.current && !ended) {
          if (bleTrainer.powerW >= 25) hasPedalled = true;
          const next: TrainerHold =
            bleTrainer.link !== 'connected'
              ? 'lost'
              : !startBox.active && !hasPedalled && bleTrainer.powerW < 25
              ? 'pedal'
              : null;
          if (next === null && !startBox.active) hasPedalled = true;
          if (next !== holdRef.current) {
            holdRef.current = next;
            setHold(next);
          }
          if (next !== null || pausedRef.current) {
            if (
              (mode === 'workout' && ergFollowRef.current && lastActiveIvMode !== 'free' && lastTargetErgWatts > 0) ||
              (mode === 'calibration' && !lastSelfPaced && lastTargetErgWatts > 0)
            ) {
              bleTrainer.sendErgTarget(Math.min(90, lastTargetErgWatts));
            } else {
              bleTrainer.sendSimGrade(0, 100);
            }
          }
        } else if (holdRef.current !== null) {
          holdRef.current = null;
          setHold(null);
        }

        const frameWallMs = Date.now();
        const isPausedOrHeld = pausedRef.current || holdRef.current !== null;
        if (!ended && isPausedOrHeld !== wasPausedOrHeld) {
          if (!isPausedOrHeld && wasPausedOrHeld) {
            justResumedBle = true;
            ergResumeSec = elapsedSec;
          }
          wasPausedOrHeld = isPausedOrHeld;
          activityRecorder.setPaused(isPausedOrHeld, frameWallMs);
        }

        if (!isPausedOrHeld && !ended) {
          simWallMs = frameWallMs;
          accumulator = Math.min(0.08, accumulator + frameDt);
          while (accumulator >= FIXED_DT) {
            accumulator -= FIXED_DT;
            if (startBox.active) {
              const sb = stepStartBox(startBox, FIXED_DT);
              let rawWatts = 0;
              let cadenceRpm = 0;
              const bleSteer = controlsDisabledRef.current ? 0 : bleTrainer.steerInput;
              let steer = 0;
              if (!useVirtualRef.current) {
                rawWatts = bleTrainer.powerW;
                cadenceRpm = bleTrainer.cadenceRpm;
                steer = bleSteer !== 0 ? bleSteer : virtualRef.current.lateralSteer;
                if (Math.floor(startBox.leftSec) !== startBoxLastGradeSec) {
                  startBoxLastGradeSec = Math.floor(startBox.leftSec);
                  bleTrainer.sendSimGrade(0, 100);
                }
              } else {
                const vs = virtualRef.current.step(FIXED_DT, career.calibration.ftp, career.calibration.power6s);
                rawWatts = vs.powerW;
                cadenceRpm = vs.cadenceRpm;
                steer = bleSteer !== 0 ? bleSteer : vs.lateralSteer;
              }
              lastRawWatts = rawWatts;
              player.powerW = rawWatts;
              player.cadenceRpm = cadenceRpm;
              const spinRpm = cadenceRpm > 5 ? cadenceRpm : rawWatts > 15 ? Math.min(95, 55 + rawWatts * 0.12) : 0;
              player.prevCrankAngleRad = player.crankAngleRad;
              player.crankAngleRad = (player.crankAngleRad + ((spinRpm / 60) * Math.PI * 2) * FIXED_DT) % (Math.PI * 2);
              player.prevLateralOffsetM = player.lateralOffsetM;
              player.lateralOffsetM = Math.max(-3.2, Math.min(3.2, player.lateralOffsetM + steer * 1.8 * FIXED_DT));
              const aiCrankStep = ((75 / 60) * Math.PI * 2) * FIXED_DT;
              for (let ri = 0; ri < activeRiders.length; ri++) {
                const ar = activeRiders[ri];
                if (ar.isPlayer) continue;
                ar.prevCrankAngleRad = ar.crankAngleRad;
                ar.crankAngleRad = (ar.crankAngleRad + aiCrankStep) % (Math.PI * 2);
              }
              if (sb.triggerIntro) {
                startBoxRadioLine = startBoxBrief.intro;
                say(startBoxBrief.intro, 4, true);
                audio.playRadio('info');
              }
              if (sb.triggerTactic) {
                startBoxRadioLine = startBoxBrief.tactic;
                say(startBoxBrief.tactic, 3, true);
                audio.playRadio('info');
              }
              if (sb.countdownBeep !== null) audio.playCountdownTick(false);
              if (sb.flagDropped) {
                hasBriefed = true;
                audio.playCountdownTick(true);
                audio.playBeep(980, 0.35, 0.28);
                say('Flag is down! Racing!', 5, true);
                showToast('FLAG DROPPED — RACING!', 'good', 2);
              }
              continue;
            }
            elapsedSec += FIXED_DT;
            workoutCursorSec += FIXED_DT;
            simWallMs += FIXED_DT * 1000;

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
              lastTargetErgWatts = targetErgWatts;
              lastActiveIvMode = activeIvMode;

              if (idx !== lastPhaseIdx) {
                const isFirst = lastPhaseIdx < 0;
                activityRecorder.markLap(iv.label, simWallMs, activeIvMode === 'free' ? 0 : targetErgWatts);
                lastPhaseIdx = idx;
                blockStartSec = elapsedSec;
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
              readPowerTest(elapsedSec, testMoment);
              targetErgWatts = Math.round(career.calibration.ftp * testMoment.phase.targetPct);
              selfPaced = testMoment.selfPaced;
              lastTargetErgWatts = targetErgWatts;
              lastSelfPaced = selfPaced;
              if (testMoment.idx !== lastPhaseIdx) {
                if (lastPhaseIdx >= 0) activityRecorder.markLap(testMoment.phase.label, simWallMs, selfPaced ? 0 : targetErgWatts);
                lastPhaseIdx = testMoment.idx;
                const isHard = testMoment.phase.kind !== 'easy';
                audio.playBeep(isHard ? 1180 : 740, isHard ? 0.5 : 0.16, isHard ? 0.3 : 0.2);
              }
              if (testMoment.countdown !== lastCountdown) {
                lastCountdown = testMoment.countdown;
                if (lastCountdown !== null) audio.playBeep(740, 0.14, 0.24);
              }
              if (elapsedSec >= POWER_TEST_SEC) {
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
            lastRawWatts = rawWatts;
            if (rawBufCount < 180) {
              rawBuf[rawBufIdx] = rawWatts;
              rawBufSum += rawWatts;
              rawBufCount++;
            } else {
              rawBufSum -= rawBuf[rawBufIdx];
              rawBuf[rawBufIdx] = rawWatts;
              rawBufSum += rawWatts;
            }
            rawBufIdx = (rawBufIdx + 1) % 180;
            wattSum += rawWatts;
            wattSamples += 1;
            totalWorkJ += rawWatts * FIXED_DT;
            if (rawWatts > maxPlayerWatts) maxPlayerWatts = rawWatts;

            traceAccumSec += FIXED_DT;
            traceBinSum += rawWatts * FIXED_DT;
            if (traceAccumSec >= 0.9999) {
              const avg1s = Math.round(traceBinSum / traceAccumSec);
              powerTraceBuf[traceIdx] = avg1s;
              traceIdx = (traceIdx + 1) % 60;
              if (traceCount < 60) traceCount++;
              traceDirty = true;

              if (npCount < 30) {
                npBuf[npIdx] = avg1s;
                npWindowSum += avg1s;
                npCount++;
              } else {
                npWindowSum -= npBuf[npIdx];
                npBuf[npIdx] = avg1s;
                npWindowSum += avg1s;
              }
              npIdx = (npIdx + 1) % 30;
              if (npCount === 30) {
                const avg30 = npWindowSum / 30;
                npFourthSum += avg30 * avg30 * avg30 * avg30;
                npWindowCount++;
              }

              traceAccumSec = 0;
              traceBinSum = 0;
            }

            if (mode === 'workout' && targetErgWatts > 0) {
              const inGrace = elapsedSec - blockStartSec < 5.0 || elapsedSec - ergResumeSec < 10;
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
            stepContext.elapsedSec = elapsedSec;
            stepContext.playerRawWatts = rawWatts;
            stepContext.playerCadenceRpm = cadenceRpm;
            stepContext.playerHrBpm = hrBpm;
            stepContext.playerLateralSteer = steer;
            stepContext.teamOrder = teamOrderRef.current;
            stepPelotonSimulation(stepContext);
            duel?.tick(elapsedSec);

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
              simWallMs,
              mode === 'workout' && activeIvMode !== 'free' ? targetErgWatts : 0
            );

            speedSumMs += player.speedMs;
            draftSumPct += player.draftFactor * 100;

            // Feed honest applied player watts into 3-second ring buffer (zero GC)
            const appliedW = player.powerW;
            if (powerBufCount < 180) {
              powerBuf[powerBufIdx] = appliedW;
              powerBufSum += appliedW;
              powerBufCount++;
            } else {
              powerBufSum -= powerBuf[powerBufIdx];
              powerBuf[powerBufIdx] = appliedW;
              powerBufSum += appliedW;
            }
            powerBufIdx = (powerBufIdx + 1) % 180;

            // Loop scenic road smoothly during Workouts / Calibration
            if (mode !== 'race' && player.distanceM >= spline.totalLengthM - 250) {
              const wrapDelta = spline.totalLengthM - 600;
              for (const r of activeRiders) {
                r.distanceM = Math.max(0, r.distanceM - wrapDelta);
                if (r.prevDistanceM !== undefined) r.prevDistanceM = Math.max(0, r.prevDistanceM - wrapDelta);
                r.finished = false;
              }
              activityRecorder.markWrap();
            }

            if (mode === 'race') {
              // Ten times a second is plenty, and keeps this off the physics rate: every call makes new objects
              if (++objectiveTick % 6 === 0) objectives = evaluateObjectives(
                objectives,
                player,
                activeRiders,
                player.finished,
                komBestRank,
                sprintBestRank,
                getBreakawayContext(),
                (player.distanceM / Math.max(1, spline.totalLengthM)) * 100
              );
              if (player.finished) {
                handleCompleteRace();
                break;
              }
              for (let oi = 0; oi < objectives.length; oi++) {
                const o = objectives[oi];
                if (o.completed && !announcedObjectives.has(o.id)) {
                  announcedObjectives.add(o.id);
                  audio.playObjectiveChime();
                  showToast(`OBJECTIVE DONE: ${o.title}`, 'good', 2, 14);
                  say(['Perfect. That is your job done.', 'Exactly what I asked for. Well done.', 'Job done. Everything from here is a bonus.'][oi % 3], 3);
                }
              }
              if (objectiveTick % 6 === 0 && spline.totalLengthM - player.distanceM > 700) {
                for (const o of objectives) {
                  if ((o.type !== 'sprint_top' && o.type !== 'kom_top') || o.completed || missedLines.has(o.id)) continue;
                  const lineType = o.type === 'sprint_top' ? 'sprint' : 'kom';
                  if ((lineType === 'sprint' ? sprintBestRank : komBestRank) === null) continue;
                  if (stage.lines.some((l) => l.type === lineType && l.distKm * 1000 * spline.scaleFactor > player.distanceM)) continue;
                  missedLines.add(o.id);
                  if (!isPlayerDropped) say(MISSED_LINE, 3);
                }
              }
              if (stage.format === 'road') {
                const frontSec = player.frontTimeSec ?? 0;
                if (stepMetrics.isBreakEstablished) chaseWorkSec += frontSec - prevFrontSec;
                prevFrontSec = frontSec;
                if (stepMetrics.isPlayerInBreak) {
                  playerInBreakSec += FIXED_DT;
                  if (teamOrderRef.current === 'chase' || teamOrderRef.current === 'leadout') resetOrder();
                }
                if (director && director.ordersDone !== ordersDone) {
                  ordersDone = director.ordersDone;
                  if (teamOrderRef.current === 'attack') resetOrder();
                }
                if (director && director.escortsDone !== escortsDone) {
                  escortsDone = director.escortsDone;
                  if (teamOrderRef.current === 'leadout') resetOrder();
                }
                if (director && director.radioSeq !== radioSeq) {
                  radioSeq = director.radioSeq;
                  const isAttack = director.radio.includes('attack');
                  if (isAttack) attackRadioSec = elapsedSec;
                  const isBig = director.radio.startsWith('BREAK') || director.radio.startsWith('You ') || director.radio.startsWith('The break');
                  // An attack out of sight is no news to a rider who has lost the bunch
                  if (!(isAttack || / jumps after | tries to bridge /.test(director.radio)) || director.radio.startsWith('You ') || !isAttackOutOfReach(isPlayerDropped, nearestAttackM(player)))
                    sayRadio(director.radio, isAttack ? 'alert' : isBig ? 'good' : 'info', isBig ? 3 : isAttack ? 2 : 1);
                } else if (!announcedBreakClosing && breakawayFormed && stepMetrics.isBreakEstablished && stepMetrics.breakawayGapSec < 10) {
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
                  const isNamed = elapsedSec - attackRadioSec < 10 && director?.radio.includes(formatSurname(stepMetrics.activeAttackerName));
                  if (!isNamed && spline.totalLengthM - player.distanceM > 400 && !isAttackOutOfReach(isPlayerDropped, aheadM))
                    sayRadio(attackText(stepMetrics.activeAttackerName, aheadM) + (star && director ? overallNote(director.tour, activeRiders.indexOf(star)) : ''), 'alert', 3);
                }
              }
              const toGoM = spline.totalLengthM - player.distanceM;
              if (!hasBriefed && elapsedSec > 1.5) {
                hasBriefed = true;
                say(spokenBriefing(objectives, career.riderName.split(' ')[0], Math.random(), career.role), 3);
              }
              if (!calledThreeKm && spline.totalLengthM > 4500 && toGoM <= 3000 && stage.format === 'road') {
                calledThreeKm = true;
                say(spokenDistance(3, stage.biome !== 'alpine' && stage.biome !== 'hills', isPlayerDropped ? 'dropped' : stepMetrics.isPlayerInBreak ? 'front' : 'bunch'), 3);
              }
              if (!calledTrain && toGoM <= 1900 && stage.format === 'road' && stage.biome !== 'alpine' && !isUphillFinish) {
                calledTrain = true;
                const fresh = activeRiders.filter((r) => r.isTeammate && !r.isStar && !r.isSpent && !r.finished && Math.abs(r.distanceM - player.distanceM) < 60 && shortReservePct(r) > 40).length;
                if (fresh >= 2 && !isPlayerDropped && teamOrderRef.current === 'sit_in' && !stepMetrics.isPlayerInBreak && ['leader', 'sprinter', 'free_role'].includes(career.role)) {
                  sayRadio('This is the moment for the train. Press 3', 'info', 3);
                }
              }
              if (!hasReminded && !isPlayerDropped && Math.abs(player.distanceM - stepMetrics.pelotonDist) < 40 && player.distanceM > spline.totalLengthM * 0.55 && player.distanceM < spline.totalLengthM * 0.8 && toGoM > 1200 && Math.abs(toGoM - 3000) > 300) {
                hasReminded = true;
                say(objectives.map((o) => spokenReminder(o, objectives, career.role)).find((x) => x !== null) ?? null, 3);
              }
              if (!hasWarnedPlace && objectiveTick % 6 === 0) {
                const job = objectives.find((o) => o.type === 'place_at' && !o.isSettled);
                const leftM = job ? ((job.atPct ?? 80) / 100) * spline.totalLengthM - player.distanceM : Infinity;
                if (job && leftM < PLACE_WARN_M && leftM > 200 && player.position > job.targetValue && !isPlayerDropped && !stepMetrics.isPlayerInBreak) {
                  hasWarnedPlace = true;
                  sayRadio(`Move up now. The Top ${job.targetValue} counts in ${Math.round(leftM / 50) * 50} m`, 'alert', 3);
                }
              }
              for (let ci = 0; ci < climbCalls.length; ci++) {
                const c = climbCalls[ci];
                if (c.isCalled || c.startM - player.distanceM > 350) continue;
                c.isCalled = true;
                if (c.startM - player.distanceM > 60) say(spokenClimb(c.endM - c.startM, c.avgGradePct, announcedFlamme), 3);
              }
              if (!announcedFlamme && spline.totalLengthM > 1000 && spline.totalLengthM - player.distanceM <= 1000) {
                announcedFlamme = true;
                showToast('LAST KILOMETRE', 'race', 4);
                audio.playBell();
                say(spokenDistance(1, false), 4);
              }
              story.tick(rawWatts, player.distanceM, player.position, !!stepMetrics.isPlayerInBreak, FIXED_DT);
            }

            for (let ci = 0; ci < crosswinds.length; ci++) {
              const c = crosswinds[ci];
              if (c.isAnnounced || c.startM - player.distanceM > CROSSWIND_WARN_M) continue;
              c.isAnnounced = true;
              if (!isPlayerDropped) sayRadio(`Crosswind on the ${c.label}. The bunch will split, so be in the first 15`, 'alert', 3);
            }

            // Drive live FTMS smart trainer resistance
            if (!useVirtualRef.current && bleTrainer.hasControlPoint) {
              if (mode === 'race' || isFreeRide) {
                spline.sampleAtDistanceInto(player.distanceM, audioSampleScratch);
                const windRadRace = (stage.windDirectionDeg * Math.PI) / 180;
                const headwindMsRace = stage.windSpeedMs * Math.cos(audioSampleScratch.headingRad - windRadRace);
                bleTrainer.sendSimGrade(player.gradePct, trainerDifficultyRef.current, {
                  crr: player.surface === 'cobbles' ? 0.0082 : equipmentStats.crr,
                  draftFactor: player.draftFactor,
                  headwindMs: headwindMsRace,
                  immediate: justResumedBle,
                });
                justResumedBle = false;
              } else if (mode === 'workout') {
                if (activeIvMode === 'free') {
                  bleTrainer.sendSimGrade(2.5, 100, { immediate: justResumedBle });
                } else if (ergFollowRef.current && targetErgWatts > 0) {
                  bleTrainer.sendErgTarget(Math.round(targetErgWatts * ergResumeFactor(elapsedSec - ergResumeSec)));
                } else {
                  bleTrainer.sendSimGrade(0.8, 100, { immediate: justResumedBle });
                }
                justResumedBle = false;
              } else if (selfPaced) {
                bleTrainer.sendSimGrade(testMoment.phase.kind === 'sprint' ? 2.5 : 1.5, 100, {
                  immediate: justResumedBle,
                });
                justResumedBle = false;
              } else if (targetErgWatts > 0) {
                bleTrainer.sendErgTarget(Math.round(targetErgWatts * ergResumeFactor(elapsedSec - ergResumeSec)));
              }
            }
          }
        }

        // Render interpolated 3D scene every frame (0 React re-renders per frame!)
        if (isTimeTrial) updateStaggeredField(activeRiders, drawnRiders, spline.totalLengthM);
        if (stepMetrics.activeAttackerName !== lastAttackerName) {
          lastAttackerName = stepMetrics.activeAttackerName;
          lastAttackerId = lastAttackerName
            ? activeRiders.find((r) => r.name === lastAttackerName)?.id ?? null
            : null;
        }
        sceneCtrl.activeAttackerId = lastAttackerId;
        if (mode === 'race' && !ended && stage.format === 'road') {
          if (sceneCtrl.tv && elapsedSec > tvUntilSec) endTv();
          if (lastAttackerId && lastAttackerId !== tvAttackerId && elapsedSec > tvNextSec) {
            const attacker = activeRiders.find((r) => r.id === lastAttackerId);
            const aheadM = attacker ? attacker.distanceM - player.distanceM : 0;
            // Right in front of him he sees it himself: wait until the man has a gap
            if (attacker && aheadM > 40 && aheadM < 1500) {
              tvAttackerId = lastAttackerId;
              showTv(attacker.id, `${formatSurname(attacker.name)} attacks`, false, 6);
            }
          }
          // The break, once for each move that gets away
          if (stepMetrics.breakawayCount === 0) hasShownMove = false;
          else if (!hasShownMove && !stepMetrics.isPlayerInBreak && elapsedSec > tvNextSec && stepMetrics.maxBreakDist - player.distanceM > 60) {
            const first = activeRiders.find((r) => !r.isPlayer && r.distanceM >= stepMetrics.maxBreakDist - 0.5);
            if (first) {
              hasShownMove = true;
              const n = stepMetrics.breakawayCount;
              showTv(first.id, n > 1 ? `${n} riders in front` : `${formatSurname(first.name)} in front`, false, 6);
            }
          }
          if (!hasShownWinnerTv && spline.totalLengthM - player.distanceM > 90) {
            for (let i = 0; i < activeRiders.length; i++) {
              if (spline.totalLengthM - activeRiders[i].distanceM > 70) continue;
              hasShownWinnerTv = true;
              showTv(activeRiders[i].id, 'At the finish', true, 7);
              break;
            }
          }
        }
        const skipPausedRender = pausedRef.current && !ended && pausedFrameRenderedRef.current;
        if (!skipPausedRender) {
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
            const fpsTxt = `${fps} FPS`;
            if (fpsElRef.current && fpsElRef.current.textContent !== fpsTxt) fpsElRef.current.textContent = fpsTxt;
            if (liveFpsElRef.current && liveFpsElRef.current.textContent !== fpsTxt) liveFpsElRef.current.textContent = fpsTxt;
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
          const windRadNow = (stage.windDirectionDeg * Math.PI) / 180;
          const headwindMs = stage.windSpeedMs * Math.cos(windRadNow - audioSampleScratch.headingRad);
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
            if (lastAttackerName && lastAttackerName !== cheeredAttacker && crowdIntensity > 0.5) {
              cheeredAttacker = lastAttackerName;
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

        if (!ended && elapsedSec - lastKeptSec >= 30) {
          lastKeptSec = elapsedSec;
          if (elapsedSec >= 120) onKeepRide(buildRecordedPayload(true));
        }

        // Push HUD React snapshot at ~6 Hz (zero inner-loop sorts/filters!)
        if (!skipPausedRender && now - lastUiPush > 160) {
          lastUiPush = now;
          if (!ended) nameWinner();
          const nextLineObj = stage.lines.find(
            (l) => l.distKm * 1000 * spline.scaleFactor > player.distanceM
          );

          // Sync simulator slider readout visually on sprint / W / S / Up / Down
          if (useVirtualRef.current) {
            const syncW =
              virtualRef.current.sprintTimerSec > 0
                ? Math.round(virtualRef.current.currentWatts)
                : ergFollowRef.current
                ? Math.round(virtualRef.current.ergWatts)
                : virtualRef.current.targetWatts;
            setSimWatts(syncW);
          }

          // Nearest rider ahead (for dynamic draft cue)
          let nearestAheadM: number | null = null;
          if (mode === 'race' && stage.format === 'road') {
            for (let i = 0; i < activeRiders.length; i++) {
              const o = activeRiders[i];
              if (o.isPlayer) continue;
              const dx = o.distanceM - player.distanceM;
              if (dx > 0.6 && dx < 14 && Math.abs(o.lateralOffsetM - player.lateralOffsetM) < 2.2) {
                if (nearestAheadM === null || dx < nearestAheadM) nearestAheadM = dx;
              }
            }
          }

          let sprintCue: SprintCue | null = null;
          let isDropped = false;
          if (mode === 'race' && stage.format === 'road') {
            readGroups(activeRiders, groups);
            isDropped = contact.update(player.groupLabel === 'Dropped' && groups.headM < stepMetrics.pelotonDist, elapsedSec);
            isPlayerDropped = isDropped;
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
            coachInput.elapsedSec = elapsedSec;
            coachInput.finishM = spline.totalLengthM - player.distanceM;
            coachInput.intermediateM =
              nextLineObj?.type === 'sprint'
                ? nextLineObj.distKm * 1000 * spline.scaleFactor - player.distanceM
                : Infinity;
            coachInput.speedMs = player.speedMs;
            coachInput.gradePct = player.gradePct;
            coachInput.powerW = player.powerW;
            coachInput.companyCount = company;
            coachInput.groupPlace = ahead + 1;
            coachInput.hasWheelAhead = nearestAheadM !== null;
            coachInput.isDropped = isDropped;
            coachInput.isInTrain = isBehindMate && teamOrderRef.current === 'leadout';
            sprintCue = updateSprintCoach(sprintCoach, coachInput);
            // From the GO on, and with the player's own train in front, there is no wheel to look for
            const isWheelOpen =
              !!director?.isFlat &&
              coachInput.finishM <= WHEEL_FROM_M &&
              coachInput.finishM > sprintGoDistanceM(player.speedMs, player.gradePct) &&
              sprintCue !== 'go' && sprintCue !== 'keep_pushing' && sprintCue !== 'to_the_line' &&
              teamOrderRef.current !== 'leadout' &&
              !isDropped && !director.playerInBreak && !director.playerInMove && !stepMetrics.isPlayerInGutter &&
              groups.finishedCount === 0;
            if (updateWheel(wheel, activeRiders, player, isTrainSprinter, isMovingRider, isWheelOpen, elapsedSec)) {
              say(spokenWheel(formatSurname(activeRiders[wheel.target].name)), 3);
            }
            sceneCtrl.wheelRiderId = wheel.target >= 0 ? activeRiders[wheel.target].id : null;
            if (sprintCoach.target === 'finish' && (sprintCue === 'go' || sprintCue === 'keep_pushing')) story.go(sprintCue === 'go' ? coachInput.finishM : sprintGoDistanceM(player.speedMs, player.gradePct));
            const isWaitCue = sprintCue === 'move_up' || sprintCue === 'find_wheel' || sprintCue === 'hold_wheel';
            // The place in a nervous bunch changes all the time; the screen follows it, the voice does not
            const isTooSoon = isWaitCue && sprintCue !== 'move_up' && elapsedSec - waitCueSaidSec < WAIT_CUE_VOICE_SEC;
            const isTrainGo = sprintCue === 'go' && prevCue !== 'go' && !announcedLeadoutGo && isServed && sprintCoach.target === 'finish' && teamOrderRef.current === 'leadout';
            if (sprintCue !== null && sprintCue !== prevCue && !isTooSoon && !(isWaitCue && wheel.target >= 0 && wheel.aheadM > 0.5)) {
              if (isWaitCue) waitCueSaidSec = elapsedSec;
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
          }

          // Wind relative angle arrow & label + zero-GC climb lookahead ([120, 240, 350] m ahead)
          spline.sampleAtDistanceInto(player.distanceM, playerSampleOut);
          let maxAheadGradePct = -999;
          if (spline.totalLengthM - player.distanceM > 50) {
            const maxSampleDist = Math.max(0, spline.totalLengthM - 10);
            spline.sampleAtDistanceInto(Math.min(maxSampleDist, player.distanceM + 120), climbSampleScratch);
            if (climbSampleScratch.gradePct > maxAheadGradePct) maxAheadGradePct = climbSampleScratch.gradePct;
            spline.sampleAtDistanceInto(Math.min(maxSampleDist, player.distanceM + 240), climbSampleScratch);
            if (climbSampleScratch.gradePct > maxAheadGradePct) maxAheadGradePct = climbSampleScratch.gradePct;
            spline.sampleAtDistanceInto(Math.min(maxSampleDist, player.distanceM + 350), climbSampleScratch);
            if (climbSampleScratch.gradePct > maxAheadGradePct) maxAheadGradePct = climbSampleScratch.gradePct;
          }
          const climbAheadPct =
            maxAheadGradePct >= 3.5 &&
            player.gradePct < 3.0 &&
            player.distanceM < spline.totalLengthM - 50
              ? Math.round(maxAheadGradePct * 10) / 10
              : null;
          const windRad = (stage.windDirectionDeg * Math.PI) / 180;
          const relRad = windRad - playerSampleOut.headingRad;
          const cosRel = Math.cos(relRad);
          // 180 deg points straight down toward rider (headwind), 0 deg straight up (tailwind)
          const windArrowDeg = Math.round(180 + (relRad * 180) / Math.PI);
          const windRelLabel: 'HEAD' | 'TAIL' | 'CROSS' =
            cosRel > 0.45 ? 'HEAD' : cosRel < -0.45 ? 'TAIL' : 'CROSS';

          const power3sW = powerBufCount > 0 ? Math.round(powerBufSum / powerBufCount) : player.powerW;

          // Zwift-style 10-row nearby riders leaderboard (top 10 if P1-P3, else 3 ahead + YOU + 6 behind)
          const pPos = player.position;
          const minPos = pPos <= 3 ? 1 : Math.max(1, Math.min(activeRiders.length - 9, pPos - 3));
          const maxPos = Math.min(activeRiders.length, minPos + 9);
          const rivalId = career.rival?.riderId ?? null;
          const nearbyRiders: NearbyRider[] = [];
          const addedNearby = new Set<string>();
          let pelotonBehindCount = 0;
          for (let i = 0; i < activeRiders.length; i++) {
            const r = activeRiders[i];
            if (!r.isPlayer && r.groupLabel === 'Peloton' && r.distanceM < player.distanceM) {
              pelotonBehindCount++;
            }
            const isRival = rivalId !== null && r.id === rivalId;
            const relGapSec = r.gapToLeaderSec - player.gapToLeaderSec;
            if (
              (r.position >= minPos && r.position <= maxPos) ||
              r.isChasePulling ||
              (isRival && Math.abs(relGapSec) <= 30)
            ) {
              if (addedNearby.has(r.id)) continue;
              addedNearby.add(r.id);
              nearbyRiders.push({
                id: r.id,
                teamCode: r.teamCode,
                lastName: formatSurname(r.name),
                isPlayer: r.isPlayer,
                isTeammate: r.isTeammate,
                isPulling: !!r.isChasePulling,
                isLeadout: r.aiIntent === 'leadout' && r.leadoutPeelSide === undefined,
                isBreakaway: r.groupLabel === 'Breakaway',
                isRival,
                isStar: !!r.isStar,
                jersey: r.jerseyOverride,
                relGapSec,
                distDeltaM: Math.round(player.distanceM - r.distanceM),
                groupLabel: r.groupLabel,
                wkg: (r.isPlayer ? power3sW : r.powerW) / Math.max(1, r.weightKg),
                position: r.position,
              });
            }
          }
          nearbyRiders.sort((a, b) => a.position - b.position);
          const chaserSummary: HudState['chaserSummary'] =
            mode === 'race' &&
            stage.format === 'road' &&
            pelotonBehindCount > 0 &&
            player.distanceM > stepMetrics.pelotonDist + 10
              ? {
                  label: 'PELOTON',
                  distM: Math.round(player.distanceM - stepMetrics.pelotonDist),
                  gapSec: (player.distanceM - stepMetrics.pelotonDist) / Math.max(4, stepMetrics.pelotonSpeedMs),
                  count: pelotonBehindCount,
                }
              : undefined;

          const teammates: HudState['teammates'] = [];
          if (mode === 'race' && stage.format === 'road') {
            for (let i = 0; i < activeRiders.length; i++) {
              const r = activeRiders[i];
              if (!r.isTeammate) continue;
              const energyPct = Math.round(riderEnergyPct(r));
              teammates.push({
                id: r.id,
                lastName: formatSurname(r.name),
                energyPct,
                enginePct: Math.round(r.staminaPct),
                punchPct: Math.round(shortReservePct(r)),
                state: energyState(energyPct),
                job: teammateJob(r, teamOrderRef.current, i === director?.escort),
              });
            }
          }

          const rawPower3sW = rawBufCount > 0 ? Math.round(rawBufSum / rawBufCount) : Math.round(lastRawWatts);

          let woInfo: HudState['woInfo'];
          let freeRide: HudState['freeRide'];
          if (isFreeRide && workout) {
            const live = freeRideLive(career, workout, activityRecorder.liveDistanceM / 1000, activityRecorder.liveAscentM, elapsedSec);
            if (live.challenge?.isHit && !isChallengeHit) {
              isChallengeHit = true;
              audio.playBeep(1180, 0.4, 0.26);
              showToast('CHALLENGE DONE', 'good', 3);
              say('Challenge done. Ride on, or stop whenever you like.', 3);
            }
            let endSec = 0;
            let cue = workout.intervals[workout.intervals.length - 1].cue;
            let sprint: NonNullable<HudState['freeRide']>['sprint'] = null;
            for (const iv of workout.intervals) {
              const startSec = endSec;
              endSec += iv.durationSec;
              if (workoutCursorSec >= endSec) continue;
              const isNow = workoutCursorSec >= startSec;
              if (isNow) cue = iv.cue;
              if (iv.targetFtpPct > FREE_SPRINT_FROM_PCT) {
                sprint = { label: iv.label, sec: (isNow ? endSec : startSec) - workoutCursorSec, isNow };
                break;
              }
            }
            if (workoutCursorSec >= endSec) cue = 'Ride on for as long as you like.';
            freeRide = { ...live, elapsedSec, cue, sprint };
          } else if (mode === 'workout' && workout) {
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
            const ivMode: 'erg' | 'free' = iv.mode ?? 'erg';
            const frac = Math.max(0, Math.min(1, (workoutCursorSec - tCursor) / Math.max(1, iv.durationSec)));
            const biasPct = workoutBiasRef.current;
            const tw = Math.round(career.calibration.ftp * getIntervalTargetFtpPct(iv, frac) * (biasPct / 100));
            const leftSec = Math.max(0, tCursor + iv.durationSec - workoutCursorSec);
            const inGrace = elapsedSec - blockStartSec < 5.0 || elapsedSec - ergResumeSec < 10;
            const nextIv = idx < workout.intervals.length - 1 ? workout.intervals[idx + 1] : null;
            const nextMode: 'erg' | 'free' | null = nextIv ? nextIv.mode ?? 'erg' : null;
            const nextWatts = nextIv
              ? Math.round(career.calibration.ftp * nextIv.targetFtpPct * (biasPct / 100))
              : null;
            const compliancePct = getCompliancePct();
            woInfo = {
              label: iv.label,
              cue: iv.cue,
              leftSec,
              targetWatts: tw,
              targetCadence: iv.targetCadence,
              idx,
              count: workout.intervals.length,
              compliancePct,
              inZone:
                inGrace ||
                (ivMode === 'free'
                  ? rawPower3sW >= tw * 0.85
                  : Math.abs(rawPower3sW - tw) <= Math.max(25, tw * 0.12)),
              progressPct: Math.min(100, (workoutCursorSec / Math.max(1, workoutPlannedSec)) * 100),
              mode: ivMode,
              biasPct,
              ergEnabled: ergFollowRef.current,
              countdown: nextIv && leftSec > 0 && leftSec <= 3.0 ? Math.ceil(leftSec) : null,
              nextLabel: nextIv?.label ?? null,
              nextWatts,
              nextMode,
              nextSec: nextIv?.durationSec ?? 0,
              intervals: workoutIntervalsSummary,
            };
          }

          let calInfo;
          if (mode === 'calibration') {
            const { idx, phase, leftSec, countdown } = readPowerTest(elapsedSec, hudTestMoment);
            const ptRes = powerTestResult(powerTest, career.calibration);
            calInfo = {
              label: phase.label,
              kind: phase.kind,
              cue: phase.cue,
              leftSec,
              phaseIdx: idx,
              phaseCount: POWER_TEST_PHASES.length,
              countdown,
              nextLabel: POWER_TEST_PHASES[idx + 1]?.label ?? '',
              peak6s: Math.round(powerTest.peak6sW),
              blockAvgW: Math.round(powerTest.blockAvgW),
              blockSec: powerTest.blockSec,
              targetWatts: Math.round(career.calibration.ftp * phase.targetPct),
              finishText: elapsedSec >= 45 ? ptRes.buttonText : null,
              canSave: ptRes.calibration !== null,
            };
          }

          // Prioritize breakaway -> rival -> race leader -> pack anchor (max 6 dots)
          const markerDots: Array<{ id: string; distanceM: number; isBreakaway: boolean }> = [];
          const addedDotIds = new Set<string>();
          const pushDot = (r: LiveRiderSimState) => {
            if (markerDots.length >= 6 || r.isPlayer || addedDotIds.has(r.id)) return;
            addedDotIds.add(r.id);
            markerDots.push({ id: r.id, distanceM: r.distanceM, isBreakaway: r.groupLabel === 'Breakaway' });
          };
          for (let i = 0; i < activeRiders.length; i++) {
            if (activeRiders[i].groupLabel === 'Breakaway') pushDot(activeRiders[i]);
          }
          if (rivalId !== null) {
            const rv = activeRiders.find((r) => r.id === rivalId);
            if (rv) pushDot(rv);
          }
          for (let i = 0; i < activeRiders.length; i++) {
            if (activeRiders[i].position === 1) pushDot(activeRiders[i]);
          }
          for (let i = 0; i < activeRiders.length; i++) {
            if (activeRiders[i].position === 12) pushDot(activeRiders[i]);
          }

          // Closing rate: player → break while bridging, otherwise peloton → break
          const playerToBreakM = stepMetrics.playerToBreakM ?? null;
          const isBridging = playerToBreakM !== null;
          if (isBridging !== wasBridging || stepMetrics.breakawayCount === 0) gapTrend.reset();
          wasBridging = isBridging;
          if (stepMetrics.breakawayCount > 0) {
            gapTrend.sample(
              elapsedSec,
              isBridging ? player.distanceM : stepMetrics.pelotonDist,
              isBridging ? stepMetrics.playerToBreakSec ?? 0 : stepMetrics.breakawayGapSec
            );
          }

          // What is going on, what to do about it and how hard to ride, in that order of importance
          let situation: Situation | null = null;
          let gapToBestSec: number | null = null;
          const pace = readPace(player, power3sW);
          const hudDt = Math.max(0, elapsedSec - lastHudSec);
          lastHudSec = elapsedSec;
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
            if (leftM < FINALE_GROUPS_M) situation = describeFinale(groups);
            else if (pace && !stepMetrics.isPlayerInBreak && player.gradePct >= 4) situation = describeClimb(groups);
            else if (isDropped) situation = describeDropped(groups);
          } else if (duel) {
            if (pace) story.target(pace.state === 'ON PACE', hudDt);
            const sector = duel.takeSector();
            if (sector) {
              story.sector(sector.sector, sector.place, sector.gapSec);
              if (!sector.isQuiet) showToast(sectorText(sector), sector.place <= 3 ? 'good' : 'race', 2);
            }
            if (elapsedSec > TT_ORDER_FROM_SEC) {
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
          if (director) {
            const ftp = career.calibration.ftp;
            const round5 = (w: number) => Math.round(w / 5) * 5;
            const leftM = spline.totalLengthM - player.distanceM;
            // With riders home already there is no front to move up to
            actionInput.sprintCue = groups.finishedCount > 0 && sprintCue === 'move_up' ? null : sprintCue;
            actionInput.leftM = leftM;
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
            const isSurging = power3sW > Math.max(ftp * 1.1, pace ? pace.highW * 1.05 : 0);
            const isLoose = isLooseOnRoad(director, activeRiders, player);
            const isBridgingOver = isBridgingToBreak(director);
            actionInput.spot = isLoose
              ? spotPlayer(director, activeRiders, player, groups.headM, stepMetrics.pelotonDist, wasOnBridge)
              : BUNCH_SPOT;
            // A sprint for the intermediate line is not a wish to join the break
            if (actionInput.spot.kind === 'between' && !isSurging && !wantsAway() && isAtSprint(director, player.distanceM - SPRINT_COAST_M)) actionInput.spot.isBridgeOn = false;
            wasOnBridge = actionInput.spot.kind === 'between' && actionInput.spot.isBridgeOn;
            actionInput.openMove =
              director.moveActive && isLoose && !isBridgingOver && player.distanceM > stepMetrics.pelotonDist - 25
                ? findOpenMove(activeRiders, player.distanceM, isMovingRider)
                : null;
            if (actionInput.openMove?.hasMate && wantsAway()) actionInput.openMove.hasMate = false;
            // Once a team closes it down the coach says sit still, and with the train out there is another job
            if (teamOrderRef.current === 'leadout' || (director.chaseTeamIdx >= 0 && !wantsAway() && !isSurging)) actionInput.openMove = null;
            actionInput.groupAheadSec = groups.aheadSec;
            actionInput.groupAheadSize = groups.aheadSize;
            actionInput.canCallHelp = director.canCallHelp;
            actionInput.isSurging = isSurging;
            actionInput.helperName = director.helper >= 0 ? formatSurname(activeRiders[director.helper].name) : null;
            actionInput.linePlace = player.linePlace ?? 1;
            const escort = director.escort >= 0 ? activeRiders[director.escort] : null;
            actionInput.escort = escort ? { name: formatSurname(escort.name), aheadM: escort.distanceM - player.distanceM, sideM: escort.lateralOffsetM - player.lateralOffsetM } : null;
            actionInput.crosswindInM = null;
            for (let ci = 0; ci < crosswinds.length; ci++) {
              const inM = crosswinds[ci].startM - player.distanceM;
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
            const target = wheel.target >= 0 ? activeRiders[wheel.target] : null;
            actionInput.wheel = target && wheel.aheadM > 0.5 ? { name: formatSurname(target.name), aheadM: wheel.aheadM, sideM: wheel.sideM, isOn: wheel.isOn } : null;

            const nextAction = pickNextAction(actionInput);
            const isInBunch = player.groupLabel === 'Peloton' && isLoose && actionInput.spot.kind === 'bunch' && !isBridgingOver;
            const isOffClimb = pace === null && player.gradePct < 3;
            if (isInBunch && isOffClimb && leftM > 1500) story.shelter(player.draftFactor, hudDt, player.position);
            let hasFollower = false;
            for (let i = 0; i < activeRiders.length; i++) {
              const behindM = player.distanceM - activeRiders[i].distanceM;
              if (!activeRiders[i].isPlayer && behindM > 0 && behindM < 15) hasFollower = true;
            }
            readerInput.nowSec = elapsedSec;
            readerInput.leftM = leftM;
            readerInput.playerM = player.distanceM;
            readerInput.isQuiet = isInBunch && !(!calledThreeKm && leftM > 3000 && leftM < 3250) && isOffClimb && nextAction === null && !((stepMetrics.crosswind ?? 0) > 0) && power3sW < ftp * 1.15;
            readerInput.hasFollower = hasFollower;
            readerInput.isInFrontHalf = player.distanceM >= stepMetrics.pelotonDist;
            readerInput.isWorking =
              teamOrderRef.current === 'chase' || teamOrderRef.current === 'leadout' ||
              objectives.some(
                (o) =>
                  !o.completed &&
                  ((o.type === 'pull_front' && !isResultFocusedRace(objectives, career.role)) ||
                    (o.type === 'chase_breakaway' && stepMetrics.isBreakEstablished === true))
              );
            readerInput.draft = player.draftFactor;
            readerInput.draftSavedW = player.draftWattsSaved;
            readerInput.powerW = power3sW;
            readerInput.easeW = round5(ftp * 0.6);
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
              messages.push(line.screen, 'radio', elapsedSec, 1, 7);
              audio.playRadio('info');
              speaker.say(line.spoken, 2);
            }
            const crack = startBox.active ? null : crackWatch?.update(elapsedSec);
            if (crack) {
              const line = crackLine(crack, career.role === 'sprinter');
              reader.noteMessage(elapsedSec);
              messages.push(line.screen, 'radio', elapsedSec, 2, 7);
              audio.playRadio('info');
              say(line.spoken, 3);
              if (crack.kind === 'dropped') story.moment(player.distanceM, `${crack.names.join(' and ')} dropped, you stayed`, 2);
            }
            action = startBox.active ? null : cueHold.update(nextAction ?? windCue, elapsedSec, pace !== null, isDropped);

            // The moments to read back after the race
            const isInBreakNow = !!stepMetrics.isPlayerInBreak && director.isPlayerBreakAnnounced;
            if (director.attacksLaunched > movesLaunched) {
              movesLaunched = director.attacksLaunched;
              story.move(player.distanceM);
              story.moment(player.distanceM, 'You attacked', 3);
            }
            if (director.attacksFollowed > movesFollowed) {
              movesFollowed = director.attacksFollowed;
              story.move(player.distanceM);
              story.moment(player.distanceM, 'You went with an attack', 2);
            }
            if (isInBreakNow && !wasInBreak) {
              story.move(player.distanceM, true);
              story.moment(player.distanceM, director.radio.startsWith('You are across') ? 'You bridged to the break' : 'You were in the break', 5);
            } else if (!isInBreakNow && wasInBreak && !player.finished) {
              story.moment(player.distanceM, director.phase === 'settled' ? 'You left the break' : 'The break was caught', 4);
            }
            wasInBreak = isInBreakNow;
            if (isDropped === wasLost) contactSec = elapsedSec;
            else if (elapsedSec - contactSec > 5 && groups.finishedCount === 0) {
              wasLost = isDropped;
              story.moment(player.distanceM, isDropped ? 'You lost the bunch' : 'You got back to the bunch', 4);
            }
          }
          const nextMessage = messages.update(elapsedSec);
          if (nextMessage !== shownMessage) {
            shownMessage = nextMessage;
            setMessage(nextMessage);
          }

          if (traceDirty) {
            traceDirty = false;
            const nextTrace = new Array<number>(traceCount);
            const start = traceCount < 60 ? 0 : traceIdx;
            for (let ti = 0; ti < traceCount; ti++) {
              nextTrace[ti] = powerTraceBuf[(start + ti) % 60];
            }
            traceSnapshot = nextTrace;
          }

          setHud({
            elapsedSec,
            distanceTotalM: spline.totalLengthM,
            player: { ...player },
            isWaiting: holdRef.current !== null,
            signature: signature?.isActive ? `${typeDef(signature.type).name.toUpperCase()} +${Math.round(signature.bonus * 100)}%` : null,
            power3sW,
            rawPowerW: Math.round(lastRawWatts),
            rawPower3sW,
            avgPowerW: Math.round(wattSum / Math.max(1, wattSamples)),
            liveNpW: computeLiveNp(npFourthSum, npWindowCount),
            gear: bleTrainer.gear,
            powerTrace: traceSnapshot,
            workKj: Math.round(totalWorkJ / 1000),
            riderCount: activeRiders.length,
            markerDots,
            objectives: objectives.map((o) => ({ ...o })),
            breakawayCount: stepMetrics.breakawayCount,
            gapToBreakSec: stepMetrics.breakawayGapSec,
            closingSecPerKm: gapTrend.closingSecPerKm(),
            playerToBreakM,
            pelotonPaceLabel: stepMetrics.pelotonPaceLabel,
            nearestAheadM,
            windArrowDeg,
            windRelLabel,
            crosswind: stepMetrics.crosswind ?? 0,
            isInGutter: !!stepMetrics.isPlayerInGutter,
            nearbyRiders,
            teammates,
            isBreakEstablished: !!stepMetrics.isBreakEstablished && !!director?.isBreakAnnounced,
            chasingTeamCode: chaserHold.update(stepMetrics.chasingTeamCode ?? null, stepMetrics.breakawayCount > 0, elapsedSec),
            nextLineLabel: nextLineObj?.label ?? null,
            nextLineType: nextLineObj?.type ?? null,
            nextLineDistM: nextLineObj ? nextLineObj.distKm * 1000 * spline.scaleFactor - player.distanceM : 0,
            climbAheadPct,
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
                  roleLabel: career.role ? formatRole(career.role) : 'Free role',
                  bullets: startBoxBrief.bullets,
                  radioLine: startBoxRadioLine,
                  countdown: startBox.leftSec > 0 && startBox.leftSec <= 5 ? Math.ceil(startBox.leftSec) : null,
                  warmUpWatts: Math.round(lastRawWatts),
                  warmUpRpm: Math.round(player.cadenceRpm),
                }
              : undefined,
            chaserSummary,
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
      speaker.stop();
      speakerRef.current = null;
      bleTrainer.sendSimGrade(0, 100, { immediate: true }); // back to a flat road, whatever was held or climbed
      audio.dispose();
      sceneCtrl.dispose();
    };
  }, [stage.id, mode, workout?.id, career.distanceScale, weatherOverride]);

  // On a narrow screen the side panels meet in the middle, so race messages sit above the dock instead
  const centerInDock = hudLayout.narrow && mode === 'race';
  const centerColumn = (
    <RaceCenter
      hud={hud}
      isRace={mode === 'race'}
      isRoad={mode === 'race' && stage.format === 'road'}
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
            style={{ display: 'none', fontSize: 11 * hudLayout.scale }}
            className="fixed top-0 left-0 pointer-events-none px-2 py-0.5 rounded-md font-bold tracking-wide shadow-md whitespace-nowrap items-center gap-1 will-change-transform data-[tone=rival]:bg-rose-500/90 data-[tone=rival]:text-white data-[tone=rival]:border data-[tone=rival]:border-rose-200 data-[tone=wheel]:bg-yellow-400 data-[tone=wheel]:text-slate-950 data-[tone=attack]:bg-orange-400/95 data-[tone=attack]:text-slate-950 data-[tone=attack]:border data-[tone=attack]:border-orange-100 data-[tone=mate]:bg-sky-500/85 data-[tone=mate]:text-slate-950 data-[tone=star]:bg-slate-900/92 data-[tone=star]:text-amber-300 data-[tone=star]:border data-[tone=star]:border-amber-400/75 data-[tone=pack]:bg-slate-950/75 data-[tone=pack]:text-slate-100 data-[tone=pack]:border data-[tone=pack]:border-slate-700/70"
          />
        ))}

      {!loading && hold && !paused && finishPlace === null && (
        <div role="status" className="absolute inset-x-0 top-[32%] z-30 flex justify-center px-4 pointer-events-none">
          <div className="bg-slate-950 border-2 border-yellow-400 rounded-xl px-10 py-6 text-center max-w-2xl shadow-2xl">
            <div className="font-display font-extrabold text-white text-5xl leading-tight">
              {hold === 'pedal' ? 'Start pedalling' : bleTrainer.link === 'reconnecting' ? 'Trainer lost, reconnecting' : 'No trainer connected'}
            </div>
            <p className="mt-2 text-xl text-slate-200">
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

      {/* Broadcast Stage Loading Card */}
      {loading && (
        <div className="menus absolute inset-0 z-50 flex items-center justify-center bg-road px-5 py-6">
          <div className="w-full max-w-3xl space-y-5">
            <div className="paper on-paper px-6 sm:px-8 py-6 shadow-2xl">
              <div className="flex flex-wrap items-center justify-between gap-2 text-meta font-semibold text-print-mid">
                <span>
                  {mode === 'workout'
                    ? 'Structured Workout'
                    : mode === 'calibration'
                    ? 'Guided Power Test'
                    : `${formatTierLabel(stage.tier)} · ${stage.region}`}
                </span>
                <span>{WEATHER_LABEL[weatherOverride ?? getStageWeather(stage, career.seasonNumber)]}</span>
              </div>
              <h1 className="font-display text-[clamp(2.25rem,5vw,3.5rem)] leading-[0.96] font-extrabold mt-1">
                {mode === 'workout' && workout ? workout.name : mode === 'calibration' ? '11-Min Calibration Ride' : stage.name}
              </h1>
              {mode === 'race' && loadCourse && (
                <>
                  <div className="mt-4">
                    <CourseProfile stage={stage} course={loadCourse} height={124} />
                  </div>
                  <dl className="mt-3 pt-3 border-t-2 border-print grid grid-cols-3 gap-4">
                    <div>
                      <dt className="text-meta text-print-mid">Distance</dt>
                      <dd className="font-display text-title font-bold">{(stage.baseDistanceKm * scaleFactorForLoad).toFixed(1)} km</dd>
                    </div>
                    <div>
                      <dt className="text-meta text-print-mid">Climbing</dt>
                      <dd className="font-display text-title font-bold">{Math.round(stage.elevationGainM * scaleFactorForLoad)} m</dd>
                    </div>
                    <div>
                      <dt className="text-meta text-print-mid">Main objective</dt>
                      <dd className="font-display text-lead font-bold truncate">{loadObjective?.title ?? 'Finish strong'}</dd>
                    </div>
                  </dl>
                </>
              )}
              {isFreeRide && workout && <p className="text-lead text-print-mid mt-2">{workout.description}</p>}
              {mode === 'workout' && workout && !isFreeRide && (
                <div className="mt-4 rounded bg-road/90 px-2 py-2">
                  <WorkoutProfileSvg
                    intervals={workout.intervals.map((iv) => ({
                      durationSec: iv.durationSec,
                      pct: iv.targetFtpPct,
                      pctEnd: iv.targetFtpPctEnd,
                      mode: iv.mode,
                    }))}
                    height={56}
                  />
                </div>
              )}
              {mode === 'calibration' && (
                <p className="text-lead text-print-mid mt-2">
                  3-minute easy warm-up followed by 8 minutes comfortably hard (7/10 RPE) — leaves legs fresh to race.
                </p>
              )}
            </div>

            <div className="space-y-2 px-1">
              <div className="h-3 rounded-sm bg-panel border border-rule overflow-hidden">
                <div
                  className="h-full bg-maillot transition-all duration-200"
                  style={{ width: `${loadPct}%` }}
                />
              </div>
              <div className="flex items-center justify-between gap-4 text-meta font-mono tabular-nums text-mid">
                <span>{loadLabel}</span>
                <span className="font-bold text-hi">{loadPct}%</span>
              </div>
              <p className="text-meta text-mid text-center pt-1">{loadTip}</p>
            </div>
          </div>
        </div>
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
            className={`absolute left-1/2 -translate-x-1/2 z-20 w-full flex flex-col items-center gap-1.5 px-3 ${
              mode === 'race' ? 'top-3 max-w-[min(560px,calc(100%-640px))]' : `max-w-[540px] ${hudLayout.narrow ? 'top-24 max-sm:top-54' : 'top-3'}`
            }`}
          >
            {hud && !hud.startBox && (
              <RaceTopBar
                hud={hud}
                mode={mode}
                title={mode === 'workout' ? workout?.name ?? '' : '11-Min Calibration'}
                isTT={stage.format === 'tt' && mode === 'race'}
              />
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
              isFull={isFull}
              teamOrder={teamOrder}
              steerDisabled={paused || controlsDisabled}
              onOrder={changeTeamOrder}
              onSteer={(dir) => virtualRef.current.setPointerSteer(dir)}
            />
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
              scaleFactor={getDistanceScaleFactor(career.distanceScale)}
              isRace={mode === 'race'}
              isFull={isFull}
              showNearby={!(hudLayout.narrow && hudLayout.short)}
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
            className="absolute bottom-2.5 left-1/2 -translate-x-1/2 z-20 w-[96%] max-w-5xl flex flex-col items-center gap-1.5 pointer-events-auto"
          >
            {/* On a low screen the left panel reaches down to here, so the messages keep to its right */}
            {centerInDock && (
              <div className={hudLayout.short && stage.format === 'road' ? 'w-full flex flex-col items-center gap-1.5 sm:pl-[345px]' : 'contents'}>{centerColumn}</div>
            )}
            <RaceDock
              hud={hud}
              stage={stage}
              isRace={mode === 'race'}
              isFull={isFull && mode === 'race'}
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
