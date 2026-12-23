import React, { useEffect, useRef, useState } from 'react';
import {
  Camera,
  ChevronDown,
  ChevronUp,
  Flag,
  Pause,
  Play,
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
  WorkoutDefinition,
} from '../types/game';
import { getDistanceScaleFactor } from '../data/stages';
import { CourseSpline } from '../engine/CourseSpline';
import { buildStartList, stepPelotonSimulation } from '../engine/pelotonAI';
import { evaluateObjectives, generateStageObjectives } from '../engine/objectives';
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
import { formatGap, formatKm, formatTime } from '../utils/format';

interface RaceViewProps {
  mode: 'race' | 'workout' | 'calibration';
  stage: StageDefinition;
  career: CareerState;
  workout?: WorkoutDefinition;
  useVirtualTrainer: boolean;
  onExit: () => void;
  onOpenTrainer: () => void;
  onFinishRace: (results: RaceResultEntry[], objectives: CoachObjective[], maxWatts: number) => void;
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

export const RaceView: React.FC<RaceViewProps> = ({
  mode,
  stage,
  career,
  workout,
  useVirtualTrainer,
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
  const [showSimBar, setShowSimBar] = useState(true);
  const nameplateElsRef = useRef<Array<HTMLDivElement | null>>(
    Array(NAMEPLATE_POOL_SIZE).fill(null)
  );
  const [simWatts, setSimWatts] = useState(Math.round(career.calibration.ftp * 0.82));
  const [ergFollow, setErgFollow] = useState(mode !== 'race');
  const [banner, setBanner] = useState<string | null>(null);

  // Live HUD state pushed ~8 Hz from game loop
  const [hud, setHud] = useState<{
    elapsedSec: number;
    distanceTotalM: number;
    player: LiveRiderSimState;
    riders: LiveRiderSimState[];
    objectives: CoachObjective[];
    gapToBreakSec: number;
    nextLineLabel: string | null;
    nextLineDistM: number;
    woInfo?: {
      label: string;
      cue: string;
      leftSec: number;
      targetWatts: number;
      targetCadence: number;
      idx: number;
      count: number;
      compliancePct: number;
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
  const useVirtualRef = useRef(useVirtualTrainer);
  useVirtualRef.current = useVirtualTrainer;
  const ergFollowRef = useRef(ergFollow);
  ergFollowRef.current = ergFollow;

  // Refs for finish callback triggers from HUD buttons
  const finishWorkoutNowRef = useRef<(() => void) | null>(null);
  const finishCalNowRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    let alive = true;
    let raf = 0;

    const scaleFactor = mode === 'race' ? getDistanceScaleFactor(career.distanceScale) : 1.0;
    const spline = new CourseSpline(stage, scaleFactor);
    const riders = buildStartList({ stage, career, spline });
    // In workout / calibration mode, keep just player + a couple pacers for immersive 3D feel
    const activeRiders =
      mode === 'race'
        ? riders
        : riders.filter((r, i) => r.isPlayer || i <= 4);

    let objectives: CoachObjective[] =
      mode === 'race'
        ? generateStageObjectives(stage, career.role, career.teamId, activeRiders)
        : [];

    const abilitiesMult = computeAbilityMultipliers(career.abilities);
    const equipmentStats = computeEquipmentStats(career.equipped);
    const linesCrossed = new Set<string>();
    const lineCrossCounts: Record<string, number> = {};
    let komBestRank: number | null = null;
    let sprintBestRank: number | null = null;
    let breakawayFormed = false;
    let minBreakGapAfterFormed = 999;

    const getBreakawayContext = (player: LiveRiderSimState) => {
      const sorted = [...activeRiders].sort((a, b) => b.distanceM - a.distanceM);
      const pelotonAnchor = sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * 0.42))] ?? player;
      const breakRiders = activeRiders.filter((r) => r.groupLabel === 'Breakaway' && !r.isPlayer);
      if (breakRiders.length === 0) {
        return {
          formed: breakawayFormed,
          currentGapSec: 0,
          minGapAfterFormedSec: breakawayFormed ? minBreakGapAfterFormed : 999,
        };
      }
      const maxBreakDist = Math.max(...breakRiders.map((b) => b.distanceM));
      const chaseRefDist = Math.max(pelotonAnchor.distanceM, player.distanceM);
      const refSpeed = Math.max(5, pelotonAnchor.speedMs);
      const gapSec = Math.max(0, (maxBreakDist - chaseRefDist) / refSpeed);
      if (gapSec >= 11) breakawayFormed = true;
      if (breakawayFormed) {
        minBreakGapAfterFormed = Math.min(minBreakGapAfterFormed, gapSec);
      }
      return {
        formed: breakawayFormed,
        currentGapSec: gapSec,
        minGapAfterFormedSec: minBreakGapAfterFormed,
      };
    };

    let elapsedSec = 0;
    let wattSum = 0;
    let wattSamples = 0;
    let maxPlayerWatts = 0;
    let inZoneSamples = 0;
    let lastBannerClear = 0;
    let lastUiPush = 0;
    let lastPhaseIdx = -1;
    let calPeak6s = 0;
    let cal20mSum = 0;
    let cal20mCount = 0;
    let cal6sBuffer: number[] = [];
    let ended = false;

    virtualRef.current.setWatts(Math.round(career.calibration.ftp * 0.82));

    const audio = new AudioEngine();
    audioRef.current = audio;

    const sceneCtrl = new RaceSceneController(canvas);
    sceneRef.current = sceneCtrl;

    const showToast = (msg: string) => {
      setBanner(msg);
      lastBannerClear = elapsedSec + 3.8;
    };

    const onResize = () => {
      if (!canvasRef.current) return;
      sceneCtrl.resize(canvasRef.current.clientWidth, canvasRef.current.clientHeight);
    };
    window.addEventListener('resize', onResize);

    const onKey = (e: KeyboardEvent) => {
      const k = e.key.toLowerCase();
      if (k === 'c') {
        const next = sceneCtrl.cycleCameraMode();
        setCameraMode(next);
      } else if (k === 'p' || k === 'escape') {
        setPaused((p) => !p);
      }
      virtualRef.current.onKeyDown(e);
    };
    const onKeyUp = (e: KeyboardEvent) => virtualRef.current.onKeyUp(e);
    window.addEventListener('keydown', onKey);
    window.addEventListener('keyup', onKeyUp);

    const handleCompleteRace = () => {
      if (ended) return;
      ended = true;
      const ranked = [...activeRiders].sort((a, b) => a.position - b.position);
      const results: RaceResultEntry[] = ranked.map((r) => ({
        riderId: r.id,
        name: r.name,
        teamId: r.teamId,
        teamCode: r.teamCode,
        nationality: r.isPlayer ? career.nationality : 'PRO',
        position: r.position,
        timeSec: r.finished ? r.finishTimeSec : elapsedSec + r.gapToLeaderSec,
        gapSec: r.gapToLeaderSec,
        avgWatts: r.isPlayer ? Math.round(wattSum / Math.max(1, wattSamples)) : r.powerW,
        sprintPoints: r.sprintPoints,
        komPoints: r.komPoints,
        isPlayer: r.isPlayer,
        isTeammate: r.isTeammate,
      }));
      const playerObj = activeRiders.find((x) => x.isPlayer)!;
      const finalObj = evaluateObjectives(
        objectives,
        playerObj,
        activeRiders,
        true,
        komBestRank,
        sprintBestRank,
        getBreakawayContext(playerObj),
        (playerObj.distanceM / Math.max(1, spline.totalLengthM)) * 100
      );
      onFinishRace(results, finalObj, maxPlayerWatts);
    };

    const handleCompleteWorkout = () => {
      if (ended) return;
      ended = true;
      const avg = wattSamples > 0 ? wattSum / wattSamples : career.calibration.ftp * 0.7;
      const comp = wattSamples > 0 ? (inZoneSamples / wattSamples) * 100 : 85;
      onFinishWorkout(avg, Math.min(100, Math.round(comp)), elapsedSec);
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

      let lastTime = performance.now();
      let accumulator = 0;
      const FIXED_DT = 0.05; // 20 Hz physics

      const loop = (now: number) => {
        if (!alive) return;
        raf = requestAnimationFrame(loop);
        const frameDt = Math.min(0.1, (now - lastTime) / 1000);
        lastTime = now;

        const player = activeRiders.find((x) => x.isPlayer)!;

        if (!pausedRef.current && !ended) {
          accumulator += frameDt;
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
              const totalWoDur = workout.intervals.reduce((a, b) => a + b.durationSec, 0);
              if (elapsedSec >= totalWoDur) {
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
            if (rawWatts > maxPlayerWatts) maxPlayerWatts = rawWatts;

            if (mode === 'workout' && targetErgWatts > 0) {
              if (Math.abs(rawWatts - targetErgWatts) <= Math.max(25, targetErgWatts * 0.12)) {
                inZoneSamples += 1;
              }
            }
            if (mode === 'calibration') {
              cal6sBuffer.push(rawWatts);
              if (cal6sBuffer.length > 120) cal6sBuffer.shift(); // 6s @ 20Hz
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
              elapsedSec,
              dtSec: FIXED_DT,
              playerRawWatts: rawWatts,
              playerCadenceRpm: cadenceRpm,
              playerHrBpm: hrBpm,
              playerLateralSteer: steer,
              linesCrossed,
              lineCrossCounts,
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
                    showToast('FLAMME ROUGE — 1 KM TO GO!');
                    audio.playBeep(660, 0.35, 0.24);
                  } else if (type === 'split') {
                    showToast(`TIME CHECK ${label} — P${rank}`);
                  }
                }
              },
            });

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
                getBreakawayContext(player),
                (player.distanceM / Math.max(1, spline.totalLengthM)) * 100
              );
              if (player.finished) {
                handleCompleteRace();
                break;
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
        const { crowdIntensity } = sceneCtrl.renderFrame(
          activeRiders,
          frameDt,
          accumulator / FIXED_DT,
          nameplateElsRef.current
        );
        if (!pausedRef.current) {
          audio.update(player.speedMs, player.surface === 'cobbles', player.powerW < 20, crowdIntensity, frameDt);
        }

        // Push HUD React snapshot at ~6 Hz
        if (now - lastUiPush > 160) {
          lastUiPush = now;
          const nextLineObj = stage.lines.find(
            (l) => l.distKm * 1000 * spline.scaleFactor > player.distanceM
          );
          const breakRiders = activeRiders.filter((r) => r.groupLabel === 'Breakaway');
          const gapBreak = breakRiders.length > 0 ? Math.max(0, player.gapToLeaderSec) : 0;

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
            const totalDur = workout.intervals.reduce((a, b) => a + b.durationSec, 0);
            woInfo = {
              label: iv.label,
              cue: iv.cue,
              leftSec: Math.max(0, tCursor + iv.durationSec - elapsedSec),
              targetWatts: tw,
              targetCadence: iv.targetCadence,
              idx,
              count: workout.intervals.length,
              compliancePct: wattSamples > 0 ? Math.round((inZoneSamples / wattSamples) * 100) : 100,
              inZone: Math.abs(player.powerW - tw) <= Math.max(25, tw * 0.12),
              progressPct: Math.min(100, (elapsedSec / totalDur) * 100),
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

          setHud({
            elapsedSec,
            distanceTotalM: spline.totalLengthM,
            player: { ...player },
            riders: activeRiders.map((r) => ({ ...r })),
            objectives: objectives.map((o) => ({ ...o })),
            gapToBreakSec: gapBreak,
            nextLineLabel: nextLineObj?.label ?? null,
            nextLineDistM: nextLineObj ? nextLineObj.distKm * 1000 * spline.scaleFactor - player.distanceM : 0,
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
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('keyup', onKeyUp);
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

  const wPrimePct = hud
    ? Math.max(0, Math.min(100, Math.round((hud.player.wPrimeJ / Math.max(1, hud.player.wPrimeMaxJ)) * 100)))
    : 100;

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
            style={{ display: 'none' }}
            className="fixed top-0 left-0 pointer-events-none px-2 py-0.5 rounded-md text-[10px] font-bold tracking-wide shadow-md whitespace-nowrap items-center gap-1 will-change-transform data-[tone=mate]:bg-sky-500/85 data-[tone=mate]:text-slate-950 data-[tone=star]:bg-yellow-400/90 data-[tone=star]:text-slate-950 data-[tone=pack]:bg-slate-950/75 data-[tone=pack]:text-slate-100 data-[tone=pack]:border data-[tone=pack]:border-slate-700/70"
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

      {/* Event Banner Toast */}
      {banner && !loading && (
        <div className="absolute top-20 left-1/2 -translate-x-1/2 z-30 px-6 py-2 rounded-full bg-yellow-400 text-slate-950 font-display text-2xl font-extrabold tracking-wide shadow-2xl">
          {banner}
        </div>
      )}

      {/* Top Left: Broadcast Position & Gaps + Coach Objectives */}
      {!loading && hud && (
        <div className="absolute top-4 left-4 z-20 flex flex-col gap-2.5 max-w-xs">
          <div className="rounded-xl bg-slate-950/80 backdrop-blur-md border border-slate-700/70 p-3 tabular-nums shadow-xl">
            <div className="flex items-baseline justify-between gap-4">
              {mode === 'race' ? (
                <>
                  <div>
                    <span className="text-[10px] uppercase text-slate-400 block">Position</span>
                    <span className="font-display text-4xl font-extrabold text-yellow-400 leading-none">
                      P{hud.player.position}
                    </span>
                    <span className="text-xs text-slate-400 ml-1">/ {hud.riders.length}</span>
                  </div>
                  <div className="text-right">
                    <span className="text-[10px] uppercase text-slate-400 block">To Finish</span>
                    <span className="font-mono text-2xl font-bold text-white leading-none">
                      {formatKm(hud.distanceTotalM - hud.player.distanceM)}
                      <span className="text-xs text-slate-400 ml-0.5">km</span>
                    </span>
                  </div>
                </>
              ) : (
                <div>
                  <span className="text-[10px] uppercase text-emerald-400 block font-semibold">
                    {mode === 'workout' ? workout?.name : '20m + 6s CP Calibration'}
                  </span>
                  <span className="font-mono text-2xl font-bold text-white">{formatTime(hud.elapsedSec)}</span>
                </div>
              )}
            </div>

            {mode === 'race' && (
              <div className="mt-2 pt-2 border-t border-slate-800/80 flex items-center justify-between text-[11px] font-mono">
                <span className="px-1.5 py-0.5 rounded bg-slate-800 text-slate-200">{hud.player.groupLabel}</span>
                <span className="text-yellow-300">Gap: {formatGap(hud.player.gapToLeaderSec)}</span>
                <span className="text-slate-400">{formatTime(hud.elapsedSec)}</span>
              </div>
            )}

            {hud.nextLineLabel && mode === 'race' && (
              <div className="mt-1.5 text-[10px] text-emerald-300 font-semibold flex items-center justify-between">
                <span>Next: {hud.nextLineLabel}</span>
                <span className="font-mono">{formatKm(hud.nextLineDistM)} km</span>
              </div>
            )}
          </div>

          {/* Live Objectives */}
          {mode === 'race' && hud.objectives.length > 0 && (
            <div className="rounded-xl bg-slate-950/75 backdrop-blur-md border border-slate-800 p-2.5 space-y-2">
              {hud.objectives.map((o) => (
                <div key={o.id} className="space-y-1">
                  <div className="flex items-center justify-between gap-3 text-[11px]">
                    <span className="font-semibold text-white flex items-center gap-1 min-w-0 truncate">
                      <Target className={`w-3 h-3 shrink-0 ${o.completed ? 'text-emerald-400' : 'text-yellow-400'}`} />
                      <span className="truncate">{o.title}</span>
                    </span>
                    <span className="font-mono text-[10px] text-slate-300 shrink-0 whitespace-nowrap">{o.currentDisplay}</span>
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
        </div>
      )}

      {/* Top Center: Workout / Calibration Interval HUD */}
      {!loading && hud?.woInfo && (
        <div className="absolute top-4 left-1/2 -translate-x-1/2 z-20 w-[92%] max-w-lg rounded-2xl bg-slate-950/85 backdrop-blur-md border border-emerald-500/40 p-3.5 shadow-2xl">
          <div className="flex items-center justify-between gap-4">
            <div>
              <div className="text-[10px] uppercase font-bold text-emerald-400">
                Block {hud.woInfo.idx + 1} / {hud.woInfo.count} · {hud.woInfo.label}
              </div>
              <div className="text-xs text-slate-300">{hud.woInfo.cue}</div>
            </div>
            <div className="text-right font-mono shrink-0">
              <div className={`text-2xl font-bold ${hud.woInfo.inZone ? 'text-emerald-400' : 'text-amber-400'}`}>
                {hud.woInfo.targetWatts} W
              </div>
              <div className="text-[11px] text-slate-400">{formatTime(hud.woInfo.leftSec)} left · {hud.woInfo.targetCadence} rpm</div>
            </div>
          </div>
          <div className="mt-2 h-1.5 rounded-full bg-slate-800 overflow-hidden">
            <div className="h-full bg-emerald-400 transition-all" style={{ width: `${hud.woInfo.progressPct}%` }} />
          </div>
          <div className="mt-2 flex items-center justify-between text-[11px]">
            <span className="text-slate-400 font-mono">Compliance: {hud.woInfo.compliancePct}%</span>
            <button
              onClick={() => finishWorkoutNowRef.current?.()}
              className="text-emerald-300 hover:underline font-semibold"
            >
              Finish & Save Workout
            </button>
          </div>
        </div>
      )}

      {!loading && hud?.calInfo && (
        <div className="absolute top-4 left-1/2 -translate-x-1/2 z-20 w-[92%] max-w-lg rounded-2xl bg-slate-950/85 backdrop-blur-md border border-yellow-400/50 p-3.5 shadow-2xl">
          <div className="flex items-center justify-between gap-4">
            <div>
              <div className="text-[10px] uppercase font-bold text-yellow-400">
                Phase {hud.calInfo.phaseIdx + 1} / {CALIBRATION_PHASES.length} · {hud.calInfo.label}
              </div>
              <div className="text-xs text-slate-200">{hud.calInfo.cue}</div>
            </div>
            <div className="text-right font-mono shrink-0">
              <div className="text-2xl font-bold text-yellow-400">{formatTime(hud.calInfo.leftSec)}</div>
              <div className="text-[11px] text-slate-400">Target {hud.calInfo.targetWatts} W</div>
            </div>
          </div>
          <div className="mt-2 flex items-center justify-between text-[11px] font-mono">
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

      {/* Top Right: Elevation Profile & Controls */}
      {!loading && hud && (
        <div className="absolute top-4 right-4 z-20 flex flex-col items-end gap-2">
          <div className="flex items-center gap-1.5">
            <button
              onClick={() => {
                if (sceneRef.current) setCameraMode(sceneRef.current.cycleCameraMode());
              }}
              className="px-2.5 py-1.5 rounded-lg bg-slate-950/80 border border-slate-700 text-xs font-semibold text-white hover:border-yellow-400 flex items-center gap-1"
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
            <div className="hidden sm:block w-64 rounded-xl bg-slate-950/75 backdrop-blur-md border border-slate-800 p-2">
              <ElevationProfile
                stage={stage}
                scaleFactor={getDistanceScaleFactor(career.distanceScale)}
                height={68}
                compact
                playerDistM={hud.player.distanceM}
                riders={hud.riders}
              />
              <div className="flex justify-between text-[10px] font-mono text-slate-400 px-1">
                <span className="text-yellow-400 font-bold">{stage.biome.toUpperCase()}</span>
                <span className="flex items-center gap-1">
                  <Wind className="w-3 h-3" /> {stage.windSpeedMs.toFixed(1)} m/s
                </span>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Bottom Broadcast Telemetry Dock + Collapsible Simulator Bar */}
      {!loading && hud && (
        <div className="absolute bottom-3 left-1/2 -translate-x-1/2 z-20 w-[96%] max-w-4xl flex flex-col gap-2">
          {/* Simulator Controls */}
          {useVirtualTrainer && (
            <div className="rounded-xl bg-slate-950/85 backdrop-blur-md border border-slate-800 px-3 py-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[10px] font-bold uppercase tracking-wider text-yellow-400">
                  Virtual Trainer Simulator
                </span>
                <button
                  onClick={() => setShowSimBar((v) => !v)}
                  className="text-slate-400 hover:text-white flex items-center gap-1 text-[10px]"
                >
                  {showSimBar ? 'Hide' : 'Show'} {showSimBar ? <ChevronDown className="w-3 h-3" /> : <ChevronUp className="w-3 h-3" />}
                </button>
              </div>
              {showSimBar && (
                <div className="mt-2 flex flex-wrap items-center gap-2">
                  <input
                    type="range"
                    min={0}
                    max={Math.max(600, Math.round(career.calibration.ftp * 2.2))}
                    value={simWatts}
                    onChange={(e) => {
                      const val = Number(e.target.value);
                      setErgFollow(false);
                      setSimWatts(val);
                      virtualRef.current.setWatts(val);
                    }}
                    className="flex-1 min-w-[140px] accent-yellow-400"
                  />
                  <div className="flex gap-1">
                    {([
                      ['Z2', 0.65],
                      ['Z3', 0.85],
                      ['FTP', 1.0],
                      ['VO2', 1.18],
                    ] as const).map(([lbl, pct]) => (
                      <button
                        key={lbl}
                        onClick={() => setZoneWatts(pct)}
                        className="px-2 py-1 rounded bg-slate-800 hover:bg-slate-700 text-[10px] font-mono font-bold text-slate-200 border border-slate-700"
                      >
                        {lbl}
                      </button>
                    ))}
                    <button
                      onClick={() => virtualRef.current.triggerSprint(6)}
                      className="px-2.5 py-1 rounded bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-[10px] font-extrabold flex items-center gap-1"
                    >
                      <Zap className="w-3 h-3" /> 6S SPRINT
                    </button>
                    {mode !== 'race' && (
                      <button
                        onClick={() => setErgFollow((f) => !f)}
                        className={`px-2 py-1 rounded text-[10px] font-bold border ${
                          ergFollow
                            ? 'bg-emerald-500/20 border-emerald-400 text-emerald-300'
                            : 'bg-slate-800 border-slate-700 text-slate-400'
                        }`}
                      >
                        ERG
                      </button>
                    )}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Main Telemetry Bar */}
          <div className="rounded-2xl bg-slate-950/88 backdrop-blur-md border border-slate-700/80 px-4 py-2.5 shadow-2xl grid grid-cols-4 sm:grid-cols-7 items-center gap-3 tabular-nums">
            <div>
              <div className="text-[10px] uppercase text-slate-400">Power</div>
              <div className="font-mono text-2xl font-extrabold text-yellow-400 leading-none">
                {hud.player.powerW}<span className="text-xs text-slate-400 ml-0.5">W</span>
              </div>
              <div className="text-[10px] font-mono text-slate-300">
                {(hud.player.powerW / career.calibration.weightKg).toFixed(1)} W/kg
              </div>
            </div>

            <div>
              <div className="text-[10px] uppercase text-slate-400">Speed</div>
              <div className="font-mono text-2xl font-bold text-white leading-none">
                {(hud.player.speedMs * 3.6).toFixed(1)}
              </div>
              <div className="text-[10px] text-slate-400">km/h</div>
            </div>

            <div>
              <div className="text-[10px] uppercase text-slate-400">Grade</div>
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
              <div className="text-[10px] uppercase text-slate-400">{hud.player.surface}</div>
            </div>

            <div>
              <div className="text-[10px] uppercase text-slate-400">Cadence</div>
              <div className="font-mono text-xl font-bold text-white leading-none">{Math.round(hud.player.cadenceRpm)}</div>
              <div className="text-[10px] text-slate-400">rpm</div>
            </div>

            <div className="hidden sm:block">
              <div className="text-[10px] uppercase text-slate-400">Heart Rate</div>
              <div className="font-mono text-xl font-bold text-rose-400 leading-none">{Math.round(hud.player.hrBpm)}</div>
              <div className="text-[10px] text-slate-400">bpm</div>
            </div>

            <div className="hidden sm:block">
              <div className="text-[10px] uppercase text-slate-400">Draft Saved</div>
              <div className="font-mono text-xl font-bold text-sky-400 leading-none">
                -{hud.player.draftWattsSaved}<span className="text-xs ml-0.5">W</span>
              </div>
              <div className="text-[10px] text-slate-400">{Math.round(hud.player.draftFactor * 100)}% slip</div>
            </div>

            <div className="hidden sm:block">
              <div className="flex justify-between text-[10px] uppercase text-slate-400 mb-1">
                <span>W’ Tank</span>
                <span className="font-mono text-emerald-300">{wPrimePct}%</span>
              </div>
              <div className="h-2.5 rounded-full bg-slate-800 overflow-hidden">
                <div
                  className={`h-full transition-all ${
                    wPrimePct > 45 ? 'bg-emerald-400' : wPrimePct > 20 ? 'bg-amber-400' : 'bg-rose-500'
                  }`}
                  style={{ width: `${wPrimePct}%` }}
                />
              </div>
              <div className="text-[9px] text-slate-500 mt-0.5 uppercase">{hud.player.effortState}</div>
            </div>
          </div>
        </div>
      )}

      {/* Pause Overlay */}
      {paused && !loading && (
        <div className="absolute inset-0 z-40 bg-black/60 backdrop-blur-sm flex items-center justify-center">
          <div className="rounded-2xl bg-[#0e1522] border border-slate-700 p-8 text-center space-y-4 w-80 shadow-2xl">
            <Flag className="w-8 h-8 text-yellow-400 mx-auto" />
            <h2 className="font-display text-3xl font-extrabold text-white">PAUSED</h2>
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
        </div>
      )}
    </div>
  );
};
