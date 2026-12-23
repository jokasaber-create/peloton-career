import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowUp,
  Camera,
  ChevronDown,
  ChevronUp,
  Flag,
  Pause,
  Play,
  Radio,
  Sliders,
  Target,
  Volume2,
  VolumeX,
  Wind,
  X,
  Zap,
} from 'lucide-react';
import {
  CameraMode,
  CareerState,
  CoachObjective,
  LiveRiderSimState,
  RaceResultEntry,
  RiderCalibration,
  StageDefinition,
  TeamOrder,
  WorkoutDefinition,
} from '../types/game';
import { getDistanceScaleFactor } from '../data/stages';
import { CourseSpline } from '../engine/CourseSpline';
import { buildStartList, PelotonStepMetrics, stepPelotonSimulation } from '../engine/pelotonAI';
import { computeWorkoutRewards, getWorkoutPlannedSec } from '../engine/career';
import { GapClock } from '../engine/gapClock';
import { GapTrend } from '../engine/gapTrend';
import { evaluateObjectives, planStageObjectives } from '../engine/objectives';
import { buildRaceResults } from '../engine/raceResults';
import {
  COACH_COMPANY_M,
  createSprintCoach,
  SPRINT_CUE_TEXT,
  SprintCoachInput,
  SprintCue,
  updateSprintCoach,
} from '../engine/sprintCoach';
import {
  buildCalibration,
  computeAbilityMultipliers,
  computeEquipmentStats,
} from '../engine/physiology';
import { bleTrainer } from '../hardware/bleTrainer';
import { VirtualTrainerState } from '../hardware/virtualTrainer';
import { NAMEPLATE_POOL_SIZE, RaceSceneController } from '../renderer/RaceScene';
import { AudioEngine } from '../renderer/AudioEngine';
import { ElevationProfile } from './ElevationProfile';
import { getHudLayout } from '../utils/hudLayout';
import { getRaceDirector } from '../engine/raceDirector';
import { energyState, EnergyState, riderEnergyPct, teammateJob, TeammateJob } from '../engine/teamEnergy';
import { formatClockGap, formatGap, formatKm, formatSurname, formatTime, getPowerZone } from '../utils/format';

// Keys the browser would otherwise use to re-click a focused button, nudge the slider or scroll
const isCapturedRaceKey = (key: string) => key === ' ' || key.startsWith('Arrow');

const formatClosingRate = (secPerKm: number): string =>
  Math.abs(secPerKm) < 0.5
    ? 'HOLDING'
    : `${secPerKm > 0 ? 'CLOSING' : 'GROWING'} ${Math.abs(secPerKm).toFixed(1)} s/km`;

interface RaceViewProps {
  mode: 'race' | 'workout' | 'calibration';
  stage: StageDefinition;
  career: CareerState;
  workout?: WorkoutDefinition;
  useVirtualTrainer: boolean;
  controlsDisabled?: boolean;
  onExit: () => void;
  onOpenTrainer: () => void;
  onFinishRace: (
    results: RaceResultEntry[],
    objectives: CoachObjective[],
    maxWatts: number,
    rideSummary?: { avgSpeedKmh: number; workKj: number; avgDraftPct: number }
  ) => void;
  onFinishWorkout: (avgWatts: number, compliancePct: number, durationSec: number) => void;
  onFinishCalibration: (cal: RiderCalibration) => void;
}

const CALIBRATION_PHASES = [
  { label: 'Easy Warmup', durationSec: 120, targetPct: 0.58, cue: 'Spin smoothly and warm up your legs.' },
  { label: 'Max 6s Sprint #1', durationSec: 6, targetPct: 2.6, cue: 'ALL OUT! Push maximum 6-second sprint power!' },
  { label: 'Recovery Spin', durationSec: 90, targetPct: 0.5, cue: 'Easy recovery spin before sprint #2.' },
  { label: 'Max 6s Sprint #2', durationSec: 6, targetPct: 2.6, cue: 'ALL OUT! Beat your first 6-second peak!' },
  { label: 'Prep Recovery', durationSec: 120, targetPct: 0.52, cue: 'Deep breaths, prepare for 20-minute effort.' },
  { label: '20-Min Threshold Effort', durationSec: 1200, targetPct: 1.04, cue: 'Hold highest sustainable power for 20 minutes.' },
];

const ENERGY_BAR_CLS: Record<EnergyState, string> = {
  FRESH: 'bg-emerald-400',
  OK: 'bg-lime-300',
  TIRED: 'bg-amber-400',
  EMPTY: 'bg-rose-500',
};
const ENERGY_TEXT_CLS: Record<EnergyState, string> = {
  FRESH: 'text-emerald-300',
  OK: 'text-lime-200',
  TIRED: 'text-amber-300',
  EMPTY: 'text-rose-400',
};

export const RaceView: React.FC<RaceViewProps> = ({
  mode,
  stage,
  career,
  workout,
  useVirtualTrainer,
  controlsDisabled = false,
  onExit,
  onOpenTrainer,
  onFinishRace,
  onFinishWorkout,
  onFinishCalibration,
}) => {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const virtualRef = useRef(new VirtualTrainerState());
  const audioRef = useRef<AudioEngine | null>(null);
  const sceneRef = useRef<RaceSceneController | null>(null);

  const [loading, setLoading] = useState(true);
  const [loadPct, setLoadPct] = useState(0);
  const [loadLabel, setLoadLabel] = useState('Initializing 3D world...');
  const [paused, setPaused] = useState(false);
  const [muted, setMuted] = useState(false);
  const [cameraMode, setCameraMode] = useState<CameraMode>('chase');
  const [teamOrder, setTeamOrder] = useState<TeamOrder>('sit_in');
  const [showSimBar, setShowSimBar] = useState(true);
  const nameplateElsRef = useRef<Array<HTMLDivElement | null>>(
    Array(NAMEPLATE_POOL_SIZE).fill(null)
  );
  const fpsElRef = useRef<HTMLDivElement>(null);
  const [hudLayout, setHudLayout] = useState(() => getHudLayout(window.innerWidth, window.innerHeight));
  // Panels the rider nameplates must keep clear of: left, centre, right, dock
  const hudPanelElsRef = useRef<Array<HTMLDivElement | null>>([null, null, null, null]);
  const [simWatts, setSimWatts] = useState(Math.round(career.calibration.ftp * 0.68));
  const [ergFollow, setErgFollow] = useState(mode !== 'race');
  const [banner, setBanner] = useState<string | null>(null);

  // Live HUD state pushed ~6 Hz from game loop
  const [hud, setHud] = useState<{
    elapsedSec: number;
    distanceTotalM: number;
    player: LiveRiderSimState;
    power3sW: number;
    avgPowerW: number;
    workKj: number;
    riderCount: number;
    markerDots: Array<{ id: string; distanceM: number; isBreakaway: boolean }>;
    objectives: CoachObjective[];
    breakawayCount: number;
    gapToBreakSec: number;
    closingSecPerKm: number | null;
    playerToBreakM: number | null;
    pelotonPaceLabel?: 'Steady' | 'Tempo' | 'Chasing' | 'Finale';
    nearestAheadM: number | null;
    windArrowDeg: number;
    windRelLabel: 'HEAD' | 'TAIL' | 'CROSS';
    nearbyRiders: Array<{
      id: string;
      teamCode: string;
      lastName: string;
      isPlayer: boolean;
      isTeammate: boolean;
      isPulling: boolean;
      relGapSec: number;
      wkg: number;
      position: number;
    }>;
    teammates: Array<{ id: string; lastName: string; energyPct: number; state: EnergyState; job: TeammateJob }>;
    isBreakEstablished: boolean;
    chasingTeamCode: string | null;
    nextLineLabel: string | null;
    nextLineType: 'sprint' | 'kom' | 'split' | 'flamme' | null;
    nextLineDistM: number;
    climbAheadPct: number | null;
    sprintCue: SprintCue | null;
    woInfo?: {
      label: string;
      cue: string;
      leftSec: number;
      targetWatts: number;
      targetCadence: number;
      idx: number;
      count: number;
      compliancePct: number;
      rewardText: string;
      inZone: boolean;
      progressPct: number;
    };
    calInfo?: {
      label: string;
      cue: string;
      leftSec: number;
      phaseIdx: number;
      peak6s: number;
      avg20m: number;
      targetWatts: number;
      canFinishEarly: boolean;
    };
  } | null>(null);

  const pausedRef = useRef(paused);
  pausedRef.current = paused;
  const loadingRef = useRef(loading);
  loadingRef.current = loading;
  const controlsDisabledRef = useRef(controlsDisabled);
  controlsDisabledRef.current = controlsDisabled;
  const useVirtualRef = useRef(useVirtualTrainer);
  useVirtualRef.current = useVirtualTrainer;
  const ergFollowRef = useRef(ergFollow);
  ergFollowRef.current = ergFollow;
  const teamOrderRef = useRef<TeamOrder>(teamOrder);
  teamOrderRef.current = teamOrder;
  const triggerOrderToastRef = useRef<((order: TeamOrder) => void) | null>(null);

  // Refs for finish callback triggers from HUD buttons
  const finishWorkoutNowRef = useRef<(() => void) | null>(null);
  const finishCalNowRef = useRef<(() => void) | null>(null);

  const changeTeamOrder = (next: TeamOrder) => {
    setTeamOrder(next);
    teamOrderRef.current = next;
    triggerOrderToastRef.current?.(next);
  };

  useEffect(() => {
    if (paused || loading || controlsDisabled) {
      virtualRef.current.clearInputs();
    }
  }, [paused, loading, controlsDisabled]);

  useEffect(() => {
    if (paused) audioRef.current?.fadeAmbient();
  }, [paused]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    let alive = true;
    let raf = 0;

    const scaleFactor = mode === 'race' ? getDistanceScaleFactor(career.distanceScale) : 1.0;
    const spline = new CourseSpline(stage, scaleFactor);
    // A new seed for every start, so no two races are ridden the same way
    const riders = buildStartList({ stage, career, spline, seed: 1 + Math.floor(Math.random() * 1_000_000) });
    // In workout / calibration mode, keep just player + a couple pacers for immersive 3D feel
    const activeRiders =
      mode === 'race'
        ? riders
        : riders.filter((r, i) => r.isPlayer || i <= 4);

    // Workout and calibration loop the road and show no gaps, so only races keep passage times
    const gapClock = mode === 'race' ? new GapClock(activeRiders, spline.totalLengthM) : undefined;

    let objectives: CoachObjective[] =
      mode === 'race'
        ? planStageObjectives(stage, career)
        : [];

    const abilitiesMult = computeAbilityMultipliers(career.abilities);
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
    let wasBridging = false;

    const getBreakawayContext = () => {
      if (stepMetrics.breakawayCount === 0) {
        return {
          formed: breakawayFormed,
          currentGapSec: 0,
          minGapAfterFormedSec: breakawayFormed ? 0 : 999,
          playerInBreakSec,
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
        currentGapSec: gapSec,
        minGapAfterFormedSec: minBreakGapAfterFormed,
        playerInBreakSec,
      };
    };

    let elapsedSec = 0;
    let wattSum = 0;
    let wattSamples = 0;
    let totalWorkJ = 0;
    let speedSumMs = 0;
    let draftSumPct = 0;
    let maxPlayerWatts = 0;
    let inZoneSamples = 0;
    let lastBannerClear = 0;
    let lastUiPush = 0;
    let lastFpsPush = 0;
    let lastPhaseIdx = -1;
    let calPeak6s = 0;
    let cal20mSum = 0;
    let cal20mCount = 0;
    const cal6sBuffer: number[] = [];
    // Zero-GC 3-second rolling power ring buffer (180 ticks @ 60 Hz)
    const powerBuf = new Float32Array(180);
    let powerBufIdx = 0;
    let powerBufCount = 0;
    let powerBufSum = 0;
    const playerSampleOut = spline.sampleAtDistance(0);
    const climbSampleScratch = spline.sampleAtDistance(0);
    let ended = false;

    virtualRef.current.setWatts(Math.round(career.calibration.ftp * 0.68));

    const audio = new AudioEngine();
    audioRef.current = audio;

    const sceneCtrl = new RaceSceneController(canvas);
    sceneRef.current = sceneCtrl;

    const showToast = (msg: string) => {
      setBanner(msg);
      lastBannerClear = elapsedSec + 3.4;
    };

    triggerOrderToastRef.current = (order: TeamOrder) => {
      const msg =
        order === 'chase'
          ? stepMetrics.breakawayCount > 0
            ? 'RADIO: Teammates chasing!'
            : 'RADIO: Teammates ready to chase the next break'
          : order === 'leadout'
          ? 'RADIO: Leadout train forming!'
          : 'RADIO: Teammates sitting in';
      showToast(msg);
      audio.playBeep(order === 'sit_in' ? 540 : order === 'chase' ? 760 : 880, 0.09, 0.14);
    };

    const onResize = () => {
      if (!canvasRef.current) return;
      const w = canvasRef.current.clientWidth;
      const h = canvasRef.current.clientHeight;
      sceneCtrl.resize(w, h);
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
      } else if (mode === 'race' && stage.format === 'road') {
        if (k === '1') {
          setTeamOrder('sit_in');
          teamOrderRef.current = 'sit_in';
          triggerOrderToastRef.current?.('sit_in');
        } else if (k === '2') {
          setTeamOrder('chase');
          teamOrderRef.current = 'chase';
          triggerOrderToastRef.current?.('chase');
        } else if (k === '3') {
          setTeamOrder('leadout');
          teamOrderRef.current = 'leadout';
          triggerOrderToastRef.current?.('leadout');
        }
      }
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

    const handleCompleteRace = () => {
      if (ended || !gapClock) return;
      ended = true;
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
      };
      onFinishRace(results, finalObj, maxPlayerWatts, rideSummary);
    };

    const workoutPlannedSec = workout ? getWorkoutPlannedSec(workout) : 0;
    const getCompliancePct = () => (wattSamples > 0 ? Math.round((inZoneSamples / wattSamples) * 100) : 100);

    const handleCompleteWorkout = () => {
      if (ended) return;
      ended = true;
      const avg = wattSamples > 0 ? wattSum / wattSamples : career.calibration.ftp * 0.7;
      onFinishWorkout(avg, getCompliancePct(), elapsedSec);
    };

    const handleCompleteCalibration = () => {
      if (ended) return;
      ended = true;
      const est20m = cal20mCount >= 10 ? cal20mSum / cal20mCount : career.calibration.power20m;
      const est6s = calPeak6s >= 300 ? calPeak6s : career.calibration.power6s;
      onFinishCalibration(buildCalibration(est20m, est6s, career.calibration.weightKg));
    };

    finishWorkoutNowRef.current = handleCompleteWorkout;
    finishCalNowRef.current = handleCompleteCalibration;

    (async () => {
      try {
        await sceneCtrl.loadStage(stage, spline, activeRiders, (pct, lbl) => {
          if (!alive) return;
          setLoadPct(pct);
          setLoadLabel(lbl);
        });
      } catch (err) {
        console.warn('Stage asset load warning:', err);
      }
      if (!alive) return;
      setLoading(false);
      audio.start();
      if (mode === 'race' && breakawayFormed) {
        const gapTxt = formatClockGap(initBreakGapSec);
        if (objectives.some((o) => o.type === 'chase_breakaway')) {
          showToast(`RADIO: ${initBreakRiders.length}-rider breakaway holds ${gapTxt} — use 2 Chase or pull to reel them in!`);
        } else {
          showToast(`RADIO: ${initBreakRiders.length}-rider breakaway holds ${gapTxt} — stay sheltered in the pack.`);
        }
      }

      let lastTime = performance.now();
      let accumulator = 0;
      const FIXED_DT = 1 / 60; // 60 Hz physics

      const loop = (now: number) => {
        if (!alive) return;
        raf = requestAnimationFrame(loop);
        const frameDt = Math.min(0.1, (now - lastTime) / 1000);
        lastTime = now;

        const player = activeRiders.find((x) => x.isPlayer)!;

        if (!pausedRef.current && !ended) {
          accumulator = Math.min(0.08, accumulator + frameDt);
          while (accumulator >= FIXED_DT) {
            accumulator -= FIXED_DT;
            elapsedSec += FIXED_DT;

            // Compute active workout or calibration phase
            let targetErgWatts = 0;
            if (mode === 'workout' && workout) {
              let tCursor = 0;
              let idx = workout.intervals.length - 1;
              for (let i = 0; i < workout.intervals.length; i++) {
                if (elapsedSec < tCursor + workout.intervals[i].durationSec) {
                  idx = i;
                  break;
                }
                tCursor += workout.intervals[i].durationSec;
              }
              const iv = workout.intervals[idx];
              targetErgWatts = Math.round(career.calibration.ftp * iv.targetFtpPct);
              if (idx !== lastPhaseIdx) {
                lastPhaseIdx = idx;
                audio.playBeep(820, 0.14, 0.18);
                showToast(`${iv.label} — Target ${targetErgWatts} W`);
              }
              if (elapsedSec >= workoutPlannedSec) {
                handleCompleteWorkout();
                break;
              }
            } else if (mode === 'calibration') {
              let tCursor = 0;
              let idx = CALIBRATION_PHASES.length - 1;
              for (let i = 0; i < CALIBRATION_PHASES.length; i++) {
                if (elapsedSec < tCursor + CALIBRATION_PHASES[i].durationSec) {
                  idx = i;
                  break;
                }
                tCursor += CALIBRATION_PHASES[i].durationSec;
              }
              const ph = CALIBRATION_PHASES[idx];
              targetErgWatts = Math.round(career.calibration.ftp * ph.targetPct);
              if (idx !== lastPhaseIdx) {
                lastPhaseIdx = idx;
                audio.playBeep(740, 0.16, 0.2);
                showToast(`${ph.label}`);
              }
              const totalCalDur = CALIBRATION_PHASES.reduce((a, b) => a + b.durationSec, 0);
              if (elapsedSec >= totalCalDur) {
                handleCompleteCalibration();
                break;
              }
            }

            // Read input (BLE Smart Trainer vs Virtual Simulator)
            virtualRef.current.ergFollow = mode !== 'race' && ergFollowRef.current;
            virtualRef.current.ergWatts = targetErgWatts;

            let rawWatts = 0;
            let cadenceRpm = 0;
            let hrBpm = 0;
            let steer = 0;

            if (!useVirtualRef.current && bleTrainer.connectedTrainerName) {
              rawWatts = bleTrainer.powerW;
              cadenceRpm = bleTrainer.cadenceRpm;
              hrBpm = bleTrainer.hrBpm;
              steer = virtualRef.current.lateralSteer;
            } else {
              const vs = virtualRef.current.step(FIXED_DT, career.calibration.ftp, career.calibration.power6s);
              rawWatts = vs.powerW;
              cadenceRpm = vs.cadenceRpm;
              steer = vs.lateralSteer;
            }

            // Record telemetry aggregates
            wattSum += rawWatts;
            wattSamples += 1;
            totalWorkJ += rawWatts * FIXED_DT;
            if (rawWatts > maxPlayerWatts) maxPlayerWatts = rawWatts;

            if (mode === 'workout' && targetErgWatts > 0) {
              if (Math.abs(rawWatts - targetErgWatts) <= Math.max(25, targetErgWatts * 0.12)) {
                inZoneSamples += 1;
              }
            }
            if (mode === 'calibration') {
              cal6sBuffer.push(rawWatts);
              if (cal6sBuffer.length > 360) cal6sBuffer.shift(); // 6s @ 60Hz
              const avg6 = cal6sBuffer.reduce((a, b) => a + b, 0) / cal6sBuffer.length;
              if (avg6 > calPeak6s) calPeak6s = Math.round(avg6);
              if (lastPhaseIdx === CALIBRATION_PHASES.length - 1) {
                cal20mSum += rawWatts;
                cal20mCount += 1;
              }
            }

            // Step 36-48 rider peloton physics & AI
            stepPelotonSimulation({
              riders: activeRiders,
              spline,
              stage,
              calibration: career.calibration,
              abilitiesMult,
              equipmentStats,
              freshness: career.freshness,
              fitness: career.fitness ?? 62,
              elapsedSec,
              dtSec: FIXED_DT,
              playerRawWatts: rawWatts,
              playerCadenceRpm: cadenceRpm,
              playerHrBpm: hrBpm,
              playerLateralSteer: steer,
              teamOrder: teamOrderRef.current,
              playerRole: career.role,
              linesCrossed,
              lineCrossCounts,
              outMetrics: stepMetrics,
              gapClock,
              onLineCrossed: (_id, label, type, rider, rank) => {
                if (rider.isPlayer) {
                  if (type === 'kom') {
                    komBestRank = komBestRank === null ? rank : Math.min(komBestRank, rank);
                    showToast(`KOM ${label} — Crossed P${rank}!`);
                    audio.playBeep(920, 0.2, 0.22);
                  } else if (type === 'sprint') {
                    sprintBestRank = sprintBestRank === null ? rank : Math.min(sprintBestRank, rank);
                    showToast(`SPRINT ${label} — Crossed P${rank}!`);
                    audio.playBeep(880, 0.2, 0.22);
                  } else if (type === 'flamme') {
                    announcedFlamme = true;
                    showToast('FLAMME ROUGE — 1 KM TO GO!');
                    audio.playBeep(660, 0.35, 0.24);
                  } else if (type === 'split') {
                    showToast(`TIME CHECK ${label} — P${rank}`);
                  }
                }
              },
            });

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
              for (const r of activeRiders) {
                r.distanceM = Math.max(0, r.distanceM - (spline.totalLengthM - 600));
                r.finished = false;
              }
            }

            if (mode === 'race') {
              objectives = evaluateObjectives(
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
                  showToast(`OBJECTIVE COMPLETE: ${o.title}!`);
                }
              }
              if (stage.format === 'road') {
                if (stepMetrics.isPlayerInBreak) playerInBreakSec += FIXED_DT;
                if (director && director.radioSeq !== radioSeq) {
                  radioSeq = director.radioSeq;
                  showToast(`RADIO: ${director.radio}`);
                } else if (!announcedBreakClosing && breakawayFormed && stepMetrics.isBreakEstablished && stepMetrics.breakawayGapSec < 10) {
                  announcedBreakClosing = true;
                  showToast('PELOTON CLOSING — Breakaway under 10s!');
                }
                if (
                  stepMetrics.activeAttackerName &&
                  !announcedAttackers.has(stepMetrics.activeAttackerName)
                ) {
                  announcedAttackers.add(stepMetrics.activeAttackerName);
                  audio.playBeep(760, 0.12, 0.14);
                  showToast(`RADIO: ${stepMetrics.activeAttackerName} attacks off the front!`);
                }
              }
              if (!announcedFlamme && spline.totalLengthM > 1000 && spline.totalLengthM - player.distanceM <= 1000) {
                announcedFlamme = true;
                showToast('FLAMME ROUGE — 1 KM TO GO!');
                audio.playBeep(660, 0.35, 0.24);
              }
            }

            // Drive live FTMS smart trainer resistance
            if (!useVirtualRef.current && bleTrainer.hasControlPoint) {
              if (mode === 'race') {
                bleTrainer.sendSimGrade(player.gradePct, stage.windSpeedMs * 0.5, career.trainerDifficulty);
              } else if (targetErgWatts > 0) {
                bleTrainer.sendErgTarget(targetErgWatts);
              }
            }
          }
        }

        // Clear toast banner
        if (lastBannerClear > 0 && elapsedSec > lastBannerClear) {
          lastBannerClear = 0;
          setBanner(null);
        }

        // Render interpolated 3D scene every frame (0 React re-renders per frame!)
        const { crowdIntensity, fps } = sceneCtrl.renderFrame(
          activeRiders,
          frameDt,
          accumulator / FIXED_DT,
          nameplateElsRef.current
        );
        if (now - lastFpsPush > 500) {
          lastFpsPush = now;
          if (fpsElRef.current) {
            const fpsTxt = `${fps} FPS`;
            if (fpsElRef.current.textContent !== fpsTxt) fpsElRef.current.textContent = fpsTxt;
          }
          // Measured twice a second, so the zones follow the HUD whatever its scale and content
          for (let i = 0; i < hudPanelElsRef.current.length; i++) {
            const box = hudPanelElsRef.current[i]?.getBoundingClientRect();
            sceneCtrl.hudPanels[i * 4] = box?.left ?? 0;
            sceneCtrl.hudPanels[i * 4 + 1] = box?.top ?? 0;
            sceneCtrl.hudPanels[i * 4 + 2] = box?.right ?? 0;
            sceneCtrl.hudPanels[i * 4 + 3] = box?.bottom ?? 0;
          }
        }
        if (!pausedRef.current) {
          audio.update(
            player.speedMs,
            player.surface === 'cobbles',
            player.powerW < 20,
            crowdIntensity,
            frameDt,
            player.draftFactor
          );
        }

        // Push HUD React snapshot at ~6 Hz (zero inner-loop sorts/filters!)
        if (now - lastUiPush > 160) {
          lastUiPush = now;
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
          if (mode === 'race' && stage.format === 'road') {
            let company = 0;
            let ahead = 0;
            let isServed = false;
            for (let i = 0; i < activeRiders.length; i++) {
              const o = activeRiders[i];
              const dx = o.distanceM - player.distanceM;
              if (o.isPlayer || Math.abs(dx) > COACH_COMPANY_M) continue;
              company++;
              if (dx > 0) ahead++;
              if (o.leadoutPeelSide !== undefined) isServed = true;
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
            sprintCue = updateSprintCoach(sprintCoach, coachInput);
            if (sprintCue === 'go' && prevCue !== 'go') {
              audio.playBeep(980, 0.3, 0.24);
              if (
                !announcedLeadoutGo &&
                isServed &&
                sprintCoach.target === 'finish' &&
                teamOrderRef.current === 'leadout'
              ) {
                announcedLeadoutGo = true;
                showToast('RADIO: Your turn, GO!');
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

          // Zwift-style 5-row nearby riders mini-leaderboard (2 ahead, YOU, 2 behind)
          const pPos = player.position;
          const minPos = Math.max(1, Math.min(activeRiders.length - 4, pPos - 2));
          const maxPos = Math.min(activeRiders.length, minPos + 4);
          const nearbyRiders: Array<{
            id: string;
            teamCode: string;
            lastName: string;
            isPlayer: boolean;
            isTeammate: boolean;
            isPulling: boolean;
            relGapSec: number;
            wkg: number;
            position: number;
          }> = [];
          for (let i = 0; i < activeRiders.length; i++) {
            const r = activeRiders[i];
            // Teammates pulling in 2 Chase are usually well up the road, so list them even outside the 5-row window
            if ((r.position >= minPos && r.position <= maxPos) || r.isChasePulling) {
              nearbyRiders.push({
                id: r.id,
                teamCode: r.teamCode,
                lastName: formatSurname(r.name),
                isPlayer: r.isPlayer,
                isTeammate: r.isTeammate,
                isPulling: !!r.isChasePulling,
                relGapSec: r.gapToLeaderSec - player.gapToLeaderSec,
                wkg: (r.isPlayer ? power3sW : r.powerW) / Math.max(1, r.weightKg),
                position: r.position,
              });
            }
          }
          nearbyRiders.sort((a, b) => a.position - b.position);

          const teammates: NonNullable<typeof hud>['teammates'] = [];
          if (mode === 'race' && stage.format === 'road') {
            for (let i = 0; i < activeRiders.length; i++) {
              const r = activeRiders[i];
              if (!r.isTeammate) continue;
              const energyPct = Math.round(riderEnergyPct(r));
              teammates.push({
                id: r.id,
                lastName: formatSurname(r.name),
                energyPct,
                state: energyState(energyPct),
                job: teammateJob(r, teamOrderRef.current),
              });
            }
          }

          let woInfo;
          if (mode === 'workout' && workout) {
            let tCursor = 0;
            let idx = workout.intervals.length - 1;
            for (let i = 0; i < workout.intervals.length; i++) {
              if (elapsedSec < tCursor + workout.intervals[i].durationSec) {
                idx = i;
                break;
              }
              tCursor += workout.intervals[i].durationSec;
            }
            const iv = workout.intervals[idx];
            const tw = Math.round(career.calibration.ftp * iv.targetFtpPct);
            const compliancePct = getCompliancePct();
            const rewards = computeWorkoutRewards(career, workout, compliancePct, elapsedSec);
            woInfo = {
              label: iv.label,
              cue: iv.cue,
              leftSec: Math.max(0, tCursor + iv.durationSec - elapsedSec),
              targetWatts: tw,
              targetCadence: iv.targetCadence,
              idx,
              count: workout.intervals.length,
              compliancePct,
              rewardText: `+${rewards.skillXp} XP · +${rewards.skillPoints} SP · +${rewards.fitnessDelta} Fit · ${
                rewards.freshnessDelta > 0 ? '+' : ''
              }${rewards.freshnessDelta}% Fresh`,
              inZone: Math.abs(player.powerW - tw) <= Math.max(25, tw * 0.12),
              progressPct: Math.min(100, (elapsedSec / workoutPlannedSec) * 100),
            };
          }

          let calInfo;
          if (mode === 'calibration') {
            let tCursor = 0;
            let idx = CALIBRATION_PHASES.length - 1;
            for (let i = 0; i < CALIBRATION_PHASES.length; i++) {
              if (elapsedSec < tCursor + CALIBRATION_PHASES[i].durationSec) {
                idx = i;
                break;
              }
              tCursor += CALIBRATION_PHASES[i].durationSec;
            }
            const ph = CALIBRATION_PHASES[idx];
            calInfo = {
              label: ph.label,
              cue: ph.cue,
              leftSec: Math.max(0, tCursor + ph.durationSec - elapsedSec),
              phaseIdx: idx,
              peak6s: calPeak6s,
              avg20m: cal20mCount > 0 ? Math.round(cal20mSum / cal20mCount) : 0,
              targetWatts: Math.round(career.calibration.ftp * ph.targetPct),
              canFinishEarly: elapsedSec >= 45,
            };
          }

          const markerDots: Array<{ id: string; distanceM: number; isBreakaway: boolean }> = [];
          for (let i = 0; i < activeRiders.length && markerDots.length < 6; i++) {
            const r = activeRiders[i];
            if (!r.isPlayer && (r.groupLabel === 'Breakaway' || r.position === 1 || r.position === 12)) {
              markerDots.push({
                id: r.id,
                distanceM: r.distanceM,
                isBreakaway: r.groupLabel === 'Breakaway',
              });
            }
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

          setHud({
            elapsedSec,
            distanceTotalM: spline.totalLengthM,
            player: { ...player },
            power3sW,
            avgPowerW: Math.round(wattSum / Math.max(1, wattSamples)),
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
            nearbyRiders,
            teammates,
            isBreakEstablished: !!stepMetrics.isBreakEstablished,
            chasingTeamCode: stepMetrics.chasingTeamCode ?? null,
            nextLineLabel: nextLineObj?.label ?? null,
            nextLineType: nextLineObj?.type ?? null,
            nextLineDistM: nextLineObj ? nextLineObj.distKm * 1000 * spline.scaleFactor - player.distanceM : 0,
            climbAheadPct,
            sprintCue,
            woInfo,
            calInfo,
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
      audio.dispose();
      sceneCtrl.dispose();
    };
  }, [stage.id, mode, workout?.id, career.distanceScale]);

  const setZoneWatts = (ftpPct: number) => {
    const w = Math.round(career.calibration.ftp * ftpPct);
    setErgFollow(false);
    setSimWatts(w);
    virtualRef.current.setWatts(w);
  };

  const pZone = hud ? getPowerZone(hud.power3sW, career.calibration.ftp) : getPowerZone(0, 1);
  const ftp = career.calibration.ftp;
  const rideBadge = hud
    ? hud.player.effortState === 'tuck'
      ? { label: 'AERO TUCK', cls: 'bg-indigo-500/25 border-indigo-400/50 text-indigo-300' }
      : hud.player.effortState === 'sprint' && career.abilities.sprintExplosiveness > 1
      ? { label: 'SPRINT BOOST', cls: 'bg-emerald-500/25 border-emerald-400/50 text-emerald-300' }
      : hud.player.effortState === 'sprint'
      ? { label: 'SPRINT', cls: 'bg-emerald-500/20 border-emerald-400/40 text-emerald-300' }
      : hud.player.gradePct >= 4.0 && career.abilities.climbingEfficiency > 1
      ? { label: 'CLIMB BOOST', cls: 'bg-rose-500/25 border-rose-400/50 text-rose-300' }
      : hud.player.powerW >= ftp * 0.85 &&
        hud.player.powerW <= ftp * 1.18 &&
        career.abilities.enduranceTank > 1
      ? { label: 'TEMPO BOOST', cls: 'bg-sky-500/25 border-sky-400/50 text-sky-300' }
      : hud.player.effortState === 'standing'
      ? { label: 'STANDING', cls: 'bg-amber-500/20 border-amber-400/40 text-amber-300' }
      : { label: 'SEATED', cls: 'bg-slate-800/90 border-slate-700 text-slate-300' }
    : { label: 'SEATED', cls: 'bg-slate-800/90 border-slate-700 text-slate-300' };

  const remainingM = hud ? Math.max(0, hud.distanceTotalM - hud.player.distanceM) : 0;
  const countdownPill =
    hud && mode === 'race'
      ? remainingM > 0 && remainingM <= 500
        ? {
            text: `FINISH LINE · ${Math.max(0, Math.round(remainingM))} m`,
            cls: 'bg-yellow-400 border-yellow-200 text-slate-950',
          }
        : hud.nextLineDistM > 0 &&
          hud.nextLineDistM <= 500 &&
          hud.nextLineLabel &&
          hud.nextLineType !== 'flamme' &&
          (hud.nextLineType === 'sprint' || hud.nextLineType === 'kom')
        ? hud.nextLineType === 'sprint'
          ? {
              text: `SPRINT · ${hud.nextLineLabel} · ${Math.max(0, Math.round(hud.nextLineDistM))} m`,
              cls: 'bg-emerald-400 border-emerald-200 text-slate-950',
            }
          : {
              text: `KOM · ${hud.nextLineLabel} · ${Math.max(0, Math.round(hud.nextLineDistM))} m`,
              cls: 'bg-rose-500 border-rose-200 text-white',
            }
        : null
      : null;

  // On a narrow screen the side panels meet in the middle, so race messages sit above the dock instead
  const centerInDock = hudLayout.narrow && mode === 'race';

  // Broadcast pills, interval panel and messages share one column, so they stack instead of covering each other
  const centerColumn = (
    <>
      {hud?.woInfo && (
        <div className="w-full rounded-2xl pointer-events-auto bg-slate-950/92 border border-emerald-500/40 p-3.5 shadow-2xl">
          <div className="flex items-center justify-between gap-4">
            <div>
              <div className="text-[12px] uppercase font-bold text-emerald-400">
                Block {hud.woInfo.idx + 1} / {hud.woInfo.count} · {hud.woInfo.label}
              </div>
              <div className="text-sm text-slate-300">{hud.woInfo.cue}</div>
            </div>
            <div className="text-right font-mono shrink-0">
              <div className={`text-5xl leading-none font-extrabold ${hud.woInfo.inZone ? 'text-emerald-400' : 'text-amber-400'}`}>
                {hud.woInfo.targetWatts} W
              </div>
              <div className="mt-1 text-[13px] text-slate-300">{formatTime(hud.woInfo.leftSec)} left · {hud.woInfo.targetCadence} rpm</div>
            </div>
          </div>
          <div className="mt-2 h-1.5 rounded-full bg-slate-800 overflow-hidden">
            <div className="h-full bg-emerald-400 transition-all" style={{ width: `${hud.woInfo.progressPct}%` }} />
          </div>
          <div className="mt-2 flex items-center justify-between gap-3 text-[13px]">
            <span className="text-slate-400 font-mono whitespace-nowrap">Compliance: {hud.woInfo.compliancePct}%</span>
            <button
              onClick={() => finishWorkoutNowRef.current?.()}
              className="text-emerald-300 hover:underline font-semibold text-right"
            >
              Finish now ·{' '}
              <span className="font-mono tabular-nums">{hud.woInfo.rewardText}</span>
            </button>
          </div>
        </div>
      )}

      {hud?.calInfo && (
        <div className="w-full rounded-2xl pointer-events-auto bg-slate-950/92 border border-yellow-400/50 p-3.5 shadow-2xl">
          <div className="flex items-center justify-between gap-4">
            <div>
              <div className="text-[12px] uppercase font-bold text-yellow-400">
                Phase {hud.calInfo.phaseIdx + 1} / {CALIBRATION_PHASES.length} · {hud.calInfo.label}
              </div>
              <div className="text-sm text-slate-200">{hud.calInfo.cue}</div>
            </div>
            <div className="text-right font-mono shrink-0">
              <div className="text-5xl leading-none font-extrabold text-yellow-400">{hud.calInfo.targetWatts} W</div>
              <div className="mt-1 text-[13px] text-slate-300">{formatTime(hud.calInfo.leftSec)} left</div>
            </div>
          </div>
          <div className="mt-2 flex items-center justify-between text-[13px] font-mono">
            <span className="text-emerald-400">Peak 6s: {hud.calInfo.peak6s} W</span>
            <span className="text-orange-400">20m Avg: {hud.calInfo.avg20m} W</span>
            {hud.calInfo.canFinishEarly && (
              <button
                onClick={() => finishCalNowRef.current?.()}
                className="text-yellow-300 hover:underline font-sans font-semibold"
              >
                Finish & Apply
              </button>
            )}
          </div>
        </div>
      )}
      {mode === 'race' && countdownPill && (
        <div
          className={`px-4 py-1 rounded-full border shadow-xl text-base font-mono font-extrabold tracking-wider tabular-nums whitespace-nowrap ${countdownPill.cls}`}
        >
          {countdownPill.text}
        </div>
      )}
      {hud?.sprintCue && (
        <div
          className={`px-6 py-1.5 rounded-2xl border-2 shadow-2xl font-display font-extrabold tracking-wide leading-none whitespace-nowrap ${
            hud.sprintCue === 'go'
              ? 'bg-emerald-400 border-white text-slate-950 text-7xl'
              : hud.sprintCue === 'keep_pushing' || hud.sprintCue === 'to_the_line'
              ? 'bg-emerald-400 border-emerald-200 text-slate-950 text-5xl'
              : hud.sprintCue === 'move_up'
              ? 'bg-orange-500 border-orange-200 text-slate-950 text-5xl'
              : 'bg-slate-950/92 border-slate-500 text-white text-5xl'
          }`}
        >
          {SPRINT_CUE_TEXT[hud.sprintCue]}
        </div>
      )}
      {mode === 'race' && stage.format === 'road' && hud && hud.breakawayCount > 0 && (
        <div
          className={`px-4 py-1.5 rounded-full border shadow-xl flex items-center gap-3 text-sm font-mono font-extrabold tracking-wider tabular-nums whitespace-nowrap ${
            hud.isBreakEstablished && hud.gapToBreakSec < 10
              ? 'bg-emerald-500/95 border-emerald-200 text-slate-950'
              : 'bg-slate-950/92 border-slate-700/80 text-white'
          }`}
        >
          <span className={hud.isBreakEstablished && hud.gapToBreakSec < 10 ? 'text-slate-950' : 'text-sky-400'}>
            {hud.isBreakEstablished ? 'BREAKAWAY' : 'ATTACK'} ({hud.breakawayCount})
          </span>
          <span className="text-2xl leading-none">{formatClockGap(hud.gapToBreakSec)}</span>
          <span className="opacity-70">◀</span>
          <span className={hud.isBreakEstablished && hud.gapToBreakSec < 10 ? 'text-slate-900' : 'text-yellow-400'}>
            PELOTON{hud.chasingTeamCode ? ` · ${hud.chasingTeamCode}` : ''}
          </span>
          {hud.playerToBreakM === null && hud.closingSecPerKm !== null && (
            <span className="pl-3 border-l border-current/30">
              {formatClosingRate(hud.closingSecPerKm)}
            </span>
          )}
        </div>
      )}
      {mode === 'race' && stage.format === 'road' && hud && hud.playerToBreakM !== null && (
        <div className="px-3 py-1 rounded-full border border-yellow-400/50 bg-slate-950/92 shadow-xl flex items-center gap-2 text-sm font-mono font-extrabold tracking-wider tabular-nums whitespace-nowrap text-yellow-300">
          <span>YOU ▶ BREAK {Math.round(hud.playerToBreakM)} m</span>
          {hud.closingSecPerKm !== null && (
            <span className="text-white">{formatClosingRate(hud.closingSecPerKm)}</span>
          )}
        </div>
      )}
      {banner &&
        (banner.startsWith('RADIO:') ? (
          <div className="px-4 py-1.5 rounded-full bg-slate-950/92 border border-sky-400/50 text-sky-200 font-semibold text-sm tracking-wide shadow-xl max-w-full text-center flex items-center gap-1.5">
            <Radio className="w-4 h-4 text-sky-400 shrink-0" />
            <span>{banner}</span>
          </div>
        ) : (
          <div className="px-6 py-2 rounded-full bg-yellow-400 text-slate-950 font-display text-2xl font-extrabold tracking-wide shadow-2xl max-w-full text-center">
            {banner}
          </div>
        ))}
    </>
  );

  return (
    <div className="fixed inset-0 z-40 bg-[#070b12] overflow-hidden select-none">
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
            className="fixed top-0 left-0 pointer-events-none px-2 py-0.5 rounded-md font-bold tracking-wide shadow-md whitespace-nowrap items-center gap-1 will-change-transform data-[tone=mate]:bg-sky-500/85 data-[tone=mate]:text-slate-950 data-[tone=star]:bg-slate-900/92 data-[tone=star]:text-amber-300 data-[tone=star]:border data-[tone=star]:border-amber-400/75 data-[tone=pack]:bg-slate-950/75 data-[tone=pack]:text-slate-100 data-[tone=pack]:border data-[tone=pack]:border-slate-700/70"
          />
        ))}

      {/* Loading Overlay */}
      {loading && (
        <div className="absolute inset-0 z-50 flex flex-col items-center justify-center bg-[#090d14] gap-5 px-6">
          <div className="font-display text-4xl font-extrabold text-white tracking-wider">
            {stage.name.toUpperCase()}
          </div>
          <div className="w-full max-w-md space-y-2">
            <div className="h-2.5 rounded-full bg-slate-800 overflow-hidden">
              <div
                className="h-full bg-gradient-to-r from-yellow-400 to-emerald-400 transition-all duration-200"
                style={{ width: `${loadPct}%` }}
              />
            </div>
            <div className="flex justify-between text-xs font-mono text-slate-400">
              <span>{loadLabel}</span>
              <span>{loadPct}%</span>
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
            className={`absolute left-1/2 -translate-x-1/2 z-20 w-full flex flex-col items-center gap-1.5 px-4 ${
              mode === 'race' ? 'top-4 max-w-[600px]' : `max-w-[560px] ${hudLayout.narrow ? 'top-24' : 'top-4'}`
            }`}
          >
            {centerColumn}
          </div>
        )}

        {/* Top Left: Broadcast Position & Gaps + Coach Objectives */}
        {!loading && hud && (
          <div
            ref={(el) => {
              hudPanelElsRef.current[0] = el;
            }}
            className="absolute top-4 left-4 z-20 flex flex-col gap-2.5 w-max max-w-[340px] pointer-events-auto"
          >
            <div className="rounded-xl bg-slate-950/92 border border-slate-700/70 p-3 tabular-nums shadow-xl">
              <div className="flex items-baseline justify-between gap-4">
                {mode === 'race' ? (
                  <>
                    <div>
                      <span className="text-[12px] uppercase text-slate-400 block">Position</span>
                      <span className="font-display text-4xl font-extrabold text-yellow-400 leading-none">
                        P{hud.player.position}
                      </span>
                      <span className="text-xs text-slate-400 ml-1">/ {hud.riderCount}</span>
                    </div>
                    <div className="text-right">
                      <span className="text-[12px] uppercase text-slate-400 block">To Finish</span>
                      {remainingM < 999.5 ? (
                        <span
                          className={`font-mono text-2xl font-bold leading-none ${
                            remainingM < 300 ? 'text-rose-400' : 'text-yellow-400'
                          }`}
                        >
                          {Math.max(0, Math.round(remainingM))}
                          <span className="text-xs opacity-80 ml-0.5">m</span>
                        </span>
                      ) : (
                        <span className="font-mono text-2xl font-bold text-white leading-none">
                          {formatKm(remainingM)}
                          <span className="text-xs text-slate-400 ml-0.5">km</span>
                        </span>
                      )}
                    </div>
                  </>
                ) : (
                  <div>
                    <span className="text-[12px] uppercase text-emerald-400 block font-semibold">
                      {mode === 'workout' ? workout?.name : '20m + 6s CP Calibration'}
                    </span>
                    <span className="font-mono text-2xl font-bold text-white">{formatTime(hud.elapsedSec)}</span>
                  </div>
                )}
              </div>

              {mode === 'race' && (
                <div className="mt-2 pt-2 border-t border-slate-800/80 flex items-center justify-between gap-2 text-[13px] font-mono whitespace-nowrap">
                  <span className="px-1.5 py-0.5 rounded bg-slate-800 text-slate-200">
                    {hud.player.groupLabel === 'Peloton' && hud.pelotonPaceLabel
                      ? `Peloton · ${hud.pelotonPaceLabel}`
                      : hud.player.groupLabel}
                  </span>
                  <span className="text-yellow-300 text-xl font-extrabold leading-none">
                    <span className="text-[12px] font-medium text-slate-400 mr-1">Gap</span>
                    {formatGap(hud.player.gapToLeaderSec)}
                  </span>
                  <span className="text-slate-400">{formatTime(hud.elapsedSec)}</span>
                </div>
              )}

              {hud.nextLineLabel && mode === 'race' && (
                <div className="mt-1.5 text-[12px] text-emerald-300 font-semibold flex items-center justify-between">
                  <span>Next: {hud.nextLineLabel}</span>
                  <span className="font-mono">
                    {hud.nextLineDistM < 999.5
                      ? `${Math.max(0, Math.round(hud.nextLineDistM))} m`
                      : `${formatKm(hud.nextLineDistM)} km`}
                  </span>
                </div>
              )}
            </div>

            {/* Live Objectives */}
            {mode === 'race' && hud.objectives.length > 0 && (
              <div className="rounded-xl bg-slate-950/92 border border-slate-800 p-2.5 space-y-2">
                {hud.objectives.map((o) => (
                  <div key={o.id} className="space-y-1">
                    <div className="flex items-center justify-between gap-3 text-[13px]">
                      <span className="font-semibold text-white flex items-center gap-1 min-w-0 truncate">
                        <Target className={`w-3 h-3 shrink-0 ${o.completed ? 'text-emerald-400' : 'text-yellow-400'}`} />
                        <span className="truncate">{o.title}</span>
                      </span>
                      <span className="font-mono text-[12px] text-slate-300 shrink-0 whitespace-nowrap">{o.currentDisplay}</span>
                    </div>
                    <div className="h-1 rounded-full bg-slate-800 overflow-hidden">
                      <div
                        className={`h-full transition-all ${o.completed ? 'bg-emerald-400' : 'bg-yellow-400'}`}
                        style={{ width: `${Math.round(o.progress * 100)}%` }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            )}
            {/* PCM Tactical Team Radio Pill Bar + Hold-to-Steer */}
            {mode === 'race' && stage.format === 'road' && (
              <div className="flex items-center gap-1.5">
                <div className="rounded-xl bg-slate-950/92 border border-slate-800 px-2 py-1.5 flex items-center gap-1 shadow-lg">
                  <Radio className="w-3.5 h-3.5 text-sky-400 shrink-0 mr-0.5" />
                  {([
                    ['sit_in', '1 Sit In'],
                    ['chase', '2 Chase'],
                    ['leadout', '3 Leadout'],
                  ] as const).map(([ord, lbl]) => {
                    const active = teamOrder === ord;
                    return (
                      <button
                        key={ord}
                        onClick={() => changeTeamOrder(ord)}
                        className={`px-2 py-0.5 rounded-md text-[12px] font-bold tracking-wide transition-colors whitespace-nowrap ${
                          active
                            ? ord === 'chase'
                              ? 'bg-emerald-400 text-slate-950'
                              : ord === 'leadout'
                              ? 'bg-yellow-400 text-slate-950'
                              : 'bg-sky-400 text-slate-950'
                            : 'bg-slate-800/90 text-slate-300 hover:bg-slate-700'
                        }`}
                      >
                        {lbl}
                      </button>
                    );
                  })}
                </div>
                <div className="rounded-xl bg-slate-950/92 border border-slate-800 px-1 py-1.5 flex items-center gap-0.5 shadow-lg">
                  <button
                    type="button"
                    aria-label="Steer left"
                    title="Hold to steer left (A)"
                    disabled={paused || loading || controlsDisabled}
                    onPointerDown={() => {
                      if (!paused && !loading && !controlsDisabled) {
                        virtualRef.current.setPointerSteer(-1);
                      }
                    }}
                    onPointerUp={() => virtualRef.current.setPointerSteer(0)}
                    onPointerLeave={() => virtualRef.current.setPointerSteer(0)}
                    onPointerCancel={() => virtualRef.current.setPointerSteer(0)}
                    className="px-2 py-0.5 rounded-md bg-slate-800/90 hover:bg-slate-700 active:bg-sky-400 active:text-slate-950 disabled:opacity-40 text-[12px] font-bold text-slate-200 select-none touch-none"
                  >
                    ◀
                  </button>
                  <button
                    type="button"
                    aria-label="Steer right"
                    title="Hold to steer right (D)"
                    disabled={paused || loading || controlsDisabled}
                    onPointerDown={() => {
                      if (!paused && !loading && !controlsDisabled) {
                        virtualRef.current.setPointerSteer(1);
                      }
                    }}
                    onPointerUp={() => virtualRef.current.setPointerSteer(0)}
                    onPointerLeave={() => virtualRef.current.setPointerSteer(0)}
                    onPointerCancel={() => virtualRef.current.setPointerSteer(0)}
                    className="px-2 py-0.5 rounded-md bg-slate-800/90 hover:bg-slate-700 active:bg-sky-400 active:text-slate-950 disabled:opacity-40 text-[12px] font-bold text-slate-200 select-none touch-none"
                  >
                    ▶
                  </button>
                </div>
              </div>
            )}
            {/* What each teammate has left, right under the orders that spend it */}
            {hud.teammates.length > 0 && (
              <div className="rounded-xl bg-slate-950/92 border border-slate-800 px-2 py-1.5 space-y-0.5 tabular-nums shadow-lg text-[12px] leading-tight">
                {hud.teammates.map((m) => (
                  <div key={m.id} className="flex items-center gap-1.5 whitespace-nowrap">
                    <span className="w-[86px] truncate font-semibold text-sky-200">{m.lastName}</span>
                    <span className="flex-1 min-w-[48px] h-2 rounded-full bg-slate-800 overflow-hidden">
                      <span
                        className={`block h-full rounded-full ${ENERGY_BAR_CLS[m.state]}`}
                        style={{ width: `${m.energyPct}%` }}
                      />
                    </span>
                    <span className="w-8 text-right font-mono text-slate-200">{m.energyPct}%</span>
                    <span className={`w-10 text-[11px] font-bold ${ENERGY_TEXT_CLS[m.state]}`}>{m.state}</span>
                    <span
                      className={`w-[70px] text-right text-[11px] font-bold ${
                        m.job === 'PULLING' || m.job === 'IN BREAK' || m.job === 'LEADOUT' ? 'text-white' : 'text-slate-400'
                      }`}
                    >
                      {m.job}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* Top Right: Elevation Profile & Controls */}
        {!loading && hud && (
          <div
            ref={(el) => {
              hudPanelElsRef.current[2] = el;
            }}
            className="absolute top-4 right-4 z-20 flex flex-col items-end gap-2 pointer-events-auto"
          >
            <div className="flex items-center gap-1.5">
              <button
                onClick={() => {
                  if (sceneRef.current) setCameraMode(sceneRef.current.cycleCameraMode());
                }}
                className="px-2.5 py-1.5 rounded-lg bg-slate-950/92 border border-slate-700 text-xs font-semibold text-white hover:border-yellow-400 flex items-center gap-1"
                title="Switch Camera (C)"
              >
                <Camera className="w-3.5 h-3.5 text-yellow-400" />
                <span className="uppercase">{cameraMode}</span>
              </button>
              <button
                onClick={() => {
                  const next = !muted;
                  setMuted(next);
                  audioRef.current?.setMuted(next);
                }}
                className="p-2 rounded-lg bg-slate-950/80 border border-slate-700 text-slate-200 hover:border-yellow-400"
                title="Mute / Unmute"
              >
                {muted ? <VolumeX className="w-3.5 h-3.5" /> : <Volume2 className="w-3.5 h-3.5" />}
              </button>
              <button
                onClick={onOpenTrainer}
                className="p-2 rounded-lg bg-slate-950/80 border border-slate-700 text-slate-200 hover:border-sky-400"
                title="Trainer Settings"
              >
                <Sliders className="w-3.5 h-3.5" />
              </button>
              <button
                onClick={() => setPaused((p) => !p)}
                className="p-2 rounded-lg bg-slate-950/80 border border-slate-700 text-slate-200 hover:border-yellow-400"
                title="Pause (P)"
              >
                {paused ? <Play className="w-3.5 h-3.5" /> : <Pause className="w-3.5 h-3.5" />}
              </button>
              <button
                onClick={onExit}
                className="p-2 rounded-lg bg-slate-950/80 border border-rose-500/40 text-rose-300 hover:bg-rose-500/20"
                title="Exit Stage"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>

            {mode === 'race' && (
              <>
                <div className="hidden sm:block w-72 rounded-xl bg-slate-950/92 border border-slate-800 p-2">
                  <div className="h-4 mb-1 flex items-center justify-end">
                    {hud.climbAheadPct !== null && (
                      <span className="px-1.5 py-0.5 rounded bg-amber-400/20 border border-amber-400/50 text-amber-300 text-[11px] font-mono font-bold uppercase tracking-wide leading-none">
                        CLIMB AHEAD +{hud.climbAheadPct.toFixed(1)}%
                      </span>
                    )}
                  </div>
                  <ElevationProfile
                    stage={stage}
                    scaleFactor={getDistanceScaleFactor(career.distanceScale)}
                    height={62}
                    compact
                    playerDistM={hud.player.distanceM}
                    markerDots={hud.markerDots}
                  />
                  <div className="flex justify-between items-center text-[12px] font-mono text-slate-400 px-1 mt-0.5">
                    <span className="text-yellow-400 font-bold">{stage.biome.toUpperCase()}</span>
                    <span className="flex items-center gap-1">
                      <Wind className="w-3 h-3 text-sky-400" />
                      <ArrowUp
                        className="w-3 h-3 text-slate-200"
                        style={{ transform: `rotate(${hud.windArrowDeg}deg)` }}
                      />
                      {stage.windSpeedMs.toFixed(1)} m/s
                      <span className={hud.windRelLabel === 'HEAD' ? 'text-amber-300' : hud.windRelLabel === 'TAIL' ? 'text-emerald-300' : 'text-slate-300'}>
                        {hud.windRelLabel}
                      </span>
                    </span>
                  </div>
                </div>

                {/* Zwift-Style Nearby Riders Mini-Leaderboard */}
                {hud.nearbyRiders.length > 0 && !(hudLayout.narrow && hudLayout.short) && (
                  <div className="hidden sm:block w-72 rounded-xl bg-slate-950/92 border border-slate-800 p-1.5 space-y-0.5 tabular-nums shadow-xl">
                    <div className="flex justify-between px-1.5 pb-0.5 text-[11px] font-bold uppercase tracking-wider text-slate-400">
                      <span>Nearby Riders</span>
                      <span>Gap · W/kg</span>
                    </div>
                    {hud.nearbyRiders.map((nr) => {
                      const gapStr =
                        Math.abs(Math.round(nr.relGapSec)) === 0
                          ? 'S.T.'
                          : formatClockGap(Math.abs(nr.relGapSec), nr.relGapSec < 0 ? '-' : '+');
                      return (
                        <div
                          key={nr.id}
                          className={`flex items-center justify-between gap-2 px-1.5 py-0.5 rounded-md text-[12px] font-mono ${
                            nr.isPlayer
                              ? 'bg-yellow-400/20 border border-yellow-400/50 text-yellow-200 font-bold'
                              : nr.isTeammate
                              ? 'bg-sky-500/12 text-sky-200'
                              : 'text-slate-300'
                          }`}
                        >
                          <span className="truncate min-w-0 flex items-center gap-1">
                            <span className="text-[11px] opacity-70 w-6 shrink-0">P{nr.position}</span>
                            <span className="text-[11px] font-bold opacity-85 shrink-0">{nr.teamCode}</span>
                            <span className="truncate">{nr.isPlayer ? 'YOU' : nr.lastName}</span>
                            {nr.isPulling && (
                              <span className="shrink-0 px-1 rounded bg-emerald-400 text-slate-950 text-[10px] font-extrabold leading-tight">
                                PULL
                              </span>
                            )}
                          </span>
                          <span className="flex items-center gap-2 shrink-0 whitespace-nowrap">
                            <span className={nr.relGapSec < -0.5 ? 'text-sky-300' : nr.relGapSec > 0.5 ? 'text-slate-400' : 'text-yellow-300'}>
                              {gapStr}
                            </span>
                            <span className="w-8 text-right">{nr.wkg.toFixed(1)}</span>
                          </span>
                        </div>
                      );
                    })}
                  </div>
                )}
              </>
            )}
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
            {centerInDock && centerColumn}
            {/* Dynamic Draft / Aero Tuck / Surface Cue Pill */}
            {mode === 'race' &&
              (stage.format === 'road' ||
                hud.player.effortState === 'tuck' ||
                hud.player.surface === 'cobbles') && (
              <div
                className={`px-4 py-1 rounded-full border text-base font-mono font-extrabold tracking-wide shadow-md whitespace-nowrap tabular-nums ${
                  hud.player.effortState === 'tuck'
                    ? 'bg-indigo-500/92 border-indigo-200 text-white'
                    : hud.player.draftFactor >= 0.25
                    ? 'bg-sky-500/90 border-sky-200 text-slate-950'
                    : hud.nearestAheadM !== null && hud.nearestAheadM >= 2.5 && hud.nearestAheadM <= 9.5
                    ? 'bg-amber-400/92 border-amber-200 text-slate-950'
                    : 'bg-slate-950/88 border-slate-700/80 text-slate-300'
                }`}
              >
                {hud.player.effortState === 'tuck'
                  ? 'AERO TUCK · -22% DRAG'
                  : hud.player.draftFactor >= 0.25
                  ? `IN THE DRAFT · -${hud.player.draftWattsSaved} W (${Math.round(hud.player.draftFactor * 100)}% slip)`
                  : hud.nearestAheadM !== null && hud.nearestAheadM >= 2.5 && hud.nearestAheadM <= 9.5
                  ? `CLOSE THE GAP · ${hud.nearestAheadM.toFixed(1)}m`
                  : stage.format === 'tt'
                  ? 'SOLO TT'
                  : 'IN THE WIND · A/D steer'}
                {hud.player.surface === 'cobbles' ? ' · COBBLES' : ''}
              </div>
            )}

            {/* Slim Single-Row Virtual Trainer Simulator */}
            {useVirtualTrainer && (
              <div className="w-full rounded-xl bg-slate-950/92 border border-slate-800 px-2.5 py-1 flex items-center gap-2">
                <span className="text-[11px] font-bold uppercase tracking-wider text-yellow-400 shrink-0 whitespace-nowrap">
                  Sim {simWatts}W
                </span>
                {showSimBar ? (
                  <>
                    <input
                      type="range"
                      min={0}
                      max={Math.max(1000, Math.round(career.calibration.power6s * 1.05))}
                      value={simWatts}
                      onChange={(e) => {
                        const val = Number(e.target.value);
                        setErgFollow(false);
                        setSimWatts(val);
                        virtualRef.current.setWatts(val);
                      }}
                      className="flex-1 min-w-[90px] accent-yellow-400 h-1.5"
                    />
                    <div className="flex items-center gap-1 shrink-0">
                      {([
                        ['Z2', 0.65],
                        ['Z3', 0.85],
                        ['FTP', 1.0],
                        ['VO2', 1.18],
                      ] as const).map(([lbl, pct]) => (
                        <button
                          key={lbl}
                          onClick={() => setZoneWatts(pct)}
                          className={`py-0.5 rounded bg-slate-800 hover:bg-slate-700 text-[12px] font-bold text-slate-200 border border-slate-700 ${
                            lbl === 'VO2' ? 'px-2 font-sans tracking-wide' : 'px-1.5 font-mono'
                          }`}
                        >
                          {lbl}
                        </button>
                      ))}
                      <button
                        onClick={() => {
                          virtualRef.current.triggerSprint();
                        }}
                        className="px-2 py-0.5 rounded bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-[12px] font-extrabold flex items-center gap-0.5 whitespace-nowrap"
                      >
                        <Zap className="w-3 h-3" /> 6S SPRINT
                      </button>
                      {mode !== 'race' && (
                        <button
                          onClick={() => setErgFollow((f) => !f)}
                          className={`px-1.5 py-0.5 rounded text-[12px] font-bold border ${
                            ergFollow
                              ? 'bg-emerald-500/20 border-emerald-400 text-emerald-300'
                              : 'bg-slate-800 border-slate-700 text-slate-400'
                          }`}
                        >
                          ERG
                        </button>
                      )}
                    </div>
                  </>
                ) : (
                  <div className="flex-1" />
                )}
                <button
                  onClick={() => setShowSimBar((v) => !v)}
                  className="text-slate-400 hover:text-white flex items-center gap-0.5 text-[12px] shrink-0 whitespace-nowrap"
                >
                  {showSimBar ? 'Hide' : 'Show'}
                  {showSimBar ? <ChevronDown className="w-3 h-3" /> : <ChevronUp className="w-3 h-3" />}
                </button>
              </div>
            )}

            {/* Main Slim Telemetry Bar */}
            <div className="w-full rounded-2xl bg-slate-950/92 border border-slate-700/80 px-4 py-2 shadow-2xl grid grid-cols-4 sm:grid-cols-[1.8fr_1fr_1.15fr_1.3fr_0.8fr_0.8fr_1.1fr] items-center gap-2.5 tabular-nums">
              <div className="min-w-0 overflow-hidden">
                <div className="flex items-center gap-1 text-[11px] uppercase text-slate-400 whitespace-nowrap">
                  <span>3s Pwr</span>
                  <span className={`px-1 rounded text-[11px] font-bold leading-tight ${pZone.badgeClass}`}>
                    {pZone.zone}
                  </span>
                </div>
                <div className={`font-mono text-4xl sm:text-5xl lg:text-6xl font-extrabold leading-none ${pZone.colorClass}`}>
                  {hud.power3sW}<span className="text-lg text-slate-400 ml-0.5">W</span>
                </div>
                <div className="text-[12px] font-mono text-slate-300 truncate">
                  {(hud.power3sW / career.calibration.weightKg).toFixed(1)} W/kg
                  {Math.abs(hud.player.powerW - hud.power3sW) >= 25 && (
                    <span
                      title="Live instant power"
                      className={`ml-1 font-bold ${
                        hud.player.powerW > hud.power3sW ? 'text-emerald-300' : 'text-sky-300'
                      }`}
                    >
                      · {hud.player.powerW}W
                    </span>
                  )}
                </div>
              </div>

              <div>
                <div className="text-[11px] uppercase text-slate-400">Speed</div>
                <div className="font-mono text-2xl font-bold text-white leading-none">
                  {(hud.player.speedMs * 3.6).toFixed(1)}
                </div>
                <div className="text-[12px] text-slate-400">km/h</div>
              </div>

              <div>
                <div className="text-[11px] uppercase text-slate-400">Grade</div>
                <div
                  className={`font-mono text-2xl font-bold leading-none ${
                    hud.player.gradePct >= 6
                      ? 'text-rose-400'
                      : hud.player.gradePct >= 2
                      ? 'text-amber-300'
                      : hud.player.gradePct <= -2
                      ? 'text-sky-400'
                      : 'text-emerald-300'
                  }`}
                >
                  {hud.player.gradePct >= 0 ? '+' : ''}
                  {hud.player.gradePct.toFixed(1)}%
                </div>
                <div className="text-[12px] uppercase text-slate-400">{hud.player.surface}</div>
              </div>

              <div className="hidden sm:block">
                <div className="text-[11px] uppercase text-slate-400">Draft Saved</div>
                <div className="font-mono text-3xl font-extrabold text-sky-400 leading-none">
                  {hud.player.draftWattsSaved > 0 ? '-' : ''}{hud.player.draftWattsSaved}<span className="text-xs ml-0.5">W</span>
                </div>
                <div className="text-[12px] text-slate-400">{Math.round(hud.player.draftFactor * 100)}% slip</div>
              </div>

              <div>
                <div className="text-[11px] uppercase text-slate-400">Cadence</div>
                <div className="font-mono text-xl font-bold text-white leading-none">{Math.round(hud.player.cadenceRpm)}</div>
                <div className="text-[12px] text-slate-400">rpm</div>
              </div>

              <div className="hidden sm:block">
                <div className="text-[11px] uppercase text-slate-400">Heart Rate</div>
                <div className="font-mono text-xl font-bold text-rose-400 leading-none">{Math.round(hud.player.hrBpm)}</div>
                <div className="text-[12px] text-slate-400">bpm</div>
              </div>

              {/* Bike-Computer Telemetry: AVG / WORK + Live State / Boost Badge */}
              <div className="hidden sm:flex flex-col items-end justify-center gap-0.5 min-w-0 overflow-hidden">
                <div className="text-[11px] uppercase text-slate-400 leading-none truncate max-w-full">Avg / Work</div>
                <div className="font-mono text-sm font-bold text-white leading-tight whitespace-nowrap truncate max-w-full">
                  AVG {hud.avgPowerW}<span className="text-emerald-400">W</span>
                </div>
                <div className="font-mono text-[12px] text-slate-300 leading-none whitespace-nowrap truncate max-w-full">
                  {hud.workKj} kJ
                </div>
                <span
                  className={`mt-0.5 px-1.5 py-0.5 rounded border text-[10px] font-bold uppercase tracking-wide leading-none whitespace-nowrap truncate max-w-full ${rideBadge.cls}`}
                >
                  {rideBadge.label}
                </span>
              </div>
            </div>
          </div>
        )}

        {/* Pause Overlay */}
        {paused && !loading && (
          <div className="absolute inset-0 z-40 bg-black/70 pointer-events-auto flex items-center justify-center px-4">
            <div className="rounded-2xl bg-[#0e1522] border border-slate-700 p-6 text-center space-y-4 w-80 shadow-2xl">
              <Flag className="w-8 h-8 text-yellow-400 mx-auto" />
              <h2 className="font-display text-3xl font-extrabold text-white">PAUSED</h2>
              <div className="rounded-xl bg-slate-950/90 border border-slate-800 p-3 text-left space-y-1.5">
                <div className="text-[12px] font-bold uppercase tracking-wider text-slate-400 pb-0.5">
                  Controls
                </div>
                <div className="flex items-center justify-between text-[13px] gap-2">
                  <span className="font-mono text-yellow-300 font-semibold whitespace-nowrap">A / D · ◀ / ▶</span>
                  <span className="text-slate-300">Steer</span>
                </div>
                <div className="flex items-center justify-between text-[13px] gap-2">
                  <span className="font-mono text-sky-300 font-semibold whitespace-nowrap">1 / 2 / 3</span>
                  <span className="text-slate-300">Team Radio</span>
                </div>
                <div className="flex items-center justify-between text-[13px] gap-2">
                  <span className="font-mono text-slate-200 font-semibold whitespace-nowrap">C</span>
                  <span className="text-slate-300">Camera</span>
                </div>
                <div className="flex items-center justify-between text-[13px] gap-2">
                  <span className="font-mono text-slate-200 font-semibold whitespace-nowrap">P / Esc</span>
                  <span className="text-slate-300">Pause</span>
                </div>
                <div className="flex items-center justify-between text-[13px] gap-2">
                  <span className="font-mono text-emerald-300 font-semibold whitespace-nowrap">W / S / Space</span>
                  <span className="text-slate-300">Sim Power &amp; Sprint</span>
                </div>
              </div>
              <div className="space-y-2">
                <button
                  onClick={() => setPaused(false)}
                  className="w-full py-2.5 rounded-xl bg-yellow-400 text-slate-950 font-bold"
                >
                  Resume Riding
                </button>
                <button
                  onClick={onExit}
                  className="w-full py-2.5 rounded-xl bg-slate-800 text-rose-300 font-semibold border border-slate-700"
                >
                  Exit to Calendar
                </button>
              </div>
              <div ref={fpsElRef} className="text-[11px] font-mono text-slate-500 tabular-nums" />
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
