import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import {
  AbilityKey,
  CareerState,
  CoachObjective,
  ContractOffer,
  ProjectId,
  DistanceScale,
  RaceResultEntry,
  RaceResultRecord,
  MateReport,
  RaceStory,
  RiderCalibration,
  ScreenView,
  StageDefinition,
  OffDayKind,
  WorkoutDefinition,
} from './types/game';
import { OFF_DAY_TITLE, offDayDoneText } from './engine/condition';
import { peakPowers } from './engine/rideAnalytics';
import { uiSound } from './renderer/uiSound';
import { STAGES, getStageById } from './data/stages';
import { buildStageFromCalendarEvent } from './data/seasonCalendar';
import {
  applyCalibration,
  answerLeaderOffer,
  applyContract,
  keepOfferTalks,
  applyRaceCompletion,
  applyOffDay,
  pickBigRace,
  applyWorkoutCompletion,
  applyFreeRideCompletion,
  BikeSetup,
  computeWorkoutRewards,
  createInitialCareer,
  fitToSetup,
  purchaseEquipment,
  roadbookTip,
  startMiniTour,
  startNextSeason,
  switchLoadoutPreset,
  takeCamp,
  upgradeAbility,
} from './engine/career';
import { LessonId, lessonTip } from './engine/firstLessons';
import { applyTransfersOf, getTeamById } from './data/teamsAndRiders';
import { learnSprint } from './engine/physiology';
import { getEquipmentById } from './data/equipmentAndSkills';
import {
  CAREER_SLOT_IDS,
  CareerSlotId,
  CareerSlotSummary,
  careerStorage,
  onSavedElsewhere,
  ridesInProgress,
  slotLabel,
} from './storage/careerStorage';
import { holdRide, isRidingElsewhere } from './storage/rideLock';
import { RecordedActivity, saveActivity } from './storage/activityStorage';
import { encodeFitActivity } from './engine/fitEncoder';
import { formatRideForStrava, stravaClient } from './integrations/strava';
import { bleTrainer } from './hardware/bleTrainer';
import { HeaderBar } from './components/HeaderBar';
import { CalibrationView } from './components/CalibrationView';
import { buyFanGear, wearStyle } from './engine/fans';
import { answerSeasonEvent } from './engine/seasonEvents';
import { chooseType, raiseSignature } from './engine/riderType';
import { makeRoomForYoung } from './engine/crew';
import { pickProtege, raiseProtege } from './engine/protege';
import { wearTitle } from './engine/legacy';
import { buyPaint, saveFor } from './engine/upgrades';
import { ContractView } from './components/ContractView';
import { CareerHubView } from './components/CareerHubView';
import { BriefingView } from './components/BriefingView';
import { SkillsView } from './components/SkillsView';
import { PalmaresTab, PalmaresView } from './components/PalmaresView';
import { PostRaceView } from './components/PostRaceView';
import type { FreeRideExtras, RecordedRidePayload } from './components/RaceView';
const GarageAndSkillsView = lazy(() => import('./components/GarageAndSkillsView').then((m) => ({ default: m.GarageAndSkillsView })));
const RiderLookView = lazy(() => import('./components/RiderLookView').then((m) => ({ default: m.RiderLookView })));
const RaceView = lazy(() => import('./components/RaceView').then((m) => ({ default: m.RaceView })));
import { PowerTestResult } from './engine/powerTest';
import { RiddenBlock } from './engine/blockLog';
import { PowerTestResultView, PowerTestSummary } from './components/PowerTestResultView';
import { SeasonReviewView } from './components/SeasonReviewView';
import { formatEuro } from './components/ui';
import { StravaModal } from './components/StravaModal';
import { TrainerModal } from './components/TrainerModal';
import { WelcomeView } from './components/WelcomeView';
import { QuickRaceView } from './components/QuickRaceView';
import { WorkoutResult, WorkoutResultView } from './components/WorkoutResultView';
import type { StageWeather } from './data/weather';
import { careerCalendar } from './engine/seasonRaces';

/** The screens of the game plus the career pages that only the menus know about. */
export type AppView = ScreenView | 'welcome' | 'quickrace' | 'skills' | 'rider' | 'look' | 'seasonreview' | 'workoutresult' | 'calibrationresult';

interface KeptRide {
  slotId?: CareerSlotId;
  kind: 'race' | 'workout' | 'calibration';
  stage: StageDefinition;
  workout?: WorkoutDefinition;
  ride: RecordedRidePayload;
  /** Missing on rides kept before the timed sections were saved along. */
  freeRideExtras?: FreeRideExtras;
}

export function App() {
  const [slots, setSlots] = useState<CareerSlotSummary[]>(() =>
    CAREER_SLOT_IDS.map((slotId) => ({ slotId, occupied: false, savedAtMs: null, career: null }))
  );
  const [activeSlotId, setActiveSlotId] = useState<CareerSlotId>('slot-1');
  const [career, setCareer] = useState<CareerState>(() => createInitialCareer());
  const [hydrated, setHydrated] = useState(false);
  const [view, setView] = useState<AppView>('welcome');
  const [selectedStage, setSelectedStage] = useState<StageDefinition>(STAGES[0]);
  /** Told to a new rider in the race that is on. Kept with the result. */
  const lessonsGivenRef = useRef(new Set<LessonId>());
  const [raceMode, setRaceMode] = useState<'race' | 'workout' | 'calibration'>('race');
  const [activeWorkout, setActiveWorkout] = useState<WorkoutDefinition | undefined>(undefined);
  const [quickRace, setQuickRace] = useState<{ active: boolean; scale: DistanceScale; weather?: StageWeather }>({
    active: false,
    scale: 'long',
  });
  const [postRaceData, setPostRaceData] = useState<{
    stage: StageDefinition;
    results: RaceResultEntry[];
    objectives: CoachObjective[];
    record: RaceResultRecord;
    ride?: RaceStory;
    activityId?: string | null;
    isExhibition?: boolean;
  } | null>(null);
  const [workoutResult, setWorkoutResult] = useState<WorkoutResult | null>(null);
  const [calibrationResult, setCalibrationResult] = useState<PowerTestSummary | null>(null);
  const [trainerModalOpen, setTrainerModalOpen] = useState(false);
  const [stravaModalOpen, setStravaModalOpen] = useState(false);
  const [useVirtualTrainer, setUseVirtualTrainer] = useState(true);
  const [bleName, setBleName] = useState<string | null>(null);
  const [stravaName, setStravaName] = useState<string | null>(() => stravaClient.getState().athlete?.name ?? null);
  /** The part the season page sent the rider to buy. */
  const [palmaresTab, setPalmaresTab] = useState<PalmaresTab>('seasons');
  const [garageFocus, setGarageFocus] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  const notify = (msg: string) => {
    setToast(msg);
    setTimeout(() => {
      setToast((prev) => (prev === msg ? null : prev));
    }, 3200);
  };

  useEffect(() => {
    Promise.all([careerStorage.listSlots(), careerStorage.getActiveSlotId()]).then(([loadedSlots, storedActive]) => {
      const storedSummary = loadedSlots.find((s) => s.slotId === storedActive && s.occupied);
      const newestOccupied = loadedSlots
        .filter((s) => s.occupied && s.career)
        .sort((a, b) => (b.savedAtMs ?? 0) - (a.savedAtMs ?? 0))[0];
      const initialSlot = storedSummary ?? newestOccupied;
      const initialSlotId: CareerSlotId = initialSlot?.slotId ?? 'slot-1';

      setSlots(loadedSlots);
      setActiveSlotId(initialSlotId);
      setCareer(initialSlot?.career ?? createInitialCareer());
      setView('welcome');
      setHydrated(true);
    });
  }, []);

  // A ride that never reached its end, because the tab was closed or the computer stopped
  useEffect(() => {
    if (!hydrated) return;
    void ridesInProgress.read<KeptRide>().then(async (kept) => {
      if (!kept?.ride?.data || !kept.stage || (await isRidingElsewhere())) return;
      const { data } = kept.ride;
      persistRecordedRide(kept.kind, kept.stage, kept.ride, { workout: kept.workout, ftp: data.ftpW, isCutShort: true });
      // A Free Ride may stop anywhere, so what was ridden still pays
      if (kept.workout?.freeRide && kept.slotId === activeSlotId) {
        const { career: next, rewards } = applyFreeRideCompletion(career, kept.workout, data.avgWatts, data.elapsedSec, data.distanceM / 1000, Math.round(data.ascentM), kept.freeRideExtras?.segmentBonusCash ?? 0, kept.freeRideExtras?.segmentPrs, kept.freeRideExtras?.routeRide);
        updateCareer(next);
        notify(`Your Free Ride was cut short. ${formatEuro(rewards.cash)} for ${rewards.distanceKm.toFixed(1)} km is in the bank.`);
        return;
      }
      notify(`Your ride on ${kept.stage.name} was cut short. The ${Math.round(kept.ride.data.elapsedSec / 60)} minutes are saved in your rides.`);
    });
  }, [hydrated]);

  const isRiding = view === 'race';
  useEffect(() => (isRiding ? holdRide() : undefined), [isRiding]);

  // The game is open in a second tab: go on from what was done there
  useEffect(() => {
    if (!hydrated) return;
    return onSavedElsewhere((slotId) => {
      void careerStorage.listSlots().then((next) => {
        setSlots(next);
        if (slotId !== activeSlotId) return;
        const summary = next.find((s) => s.slotId === slotId);
        setCareer(summary?.career ?? createInitialCareer());
        if (!summary?.occupied) setView('welcome');
      });
    });
  }, [hydrated, activeSlotId]);

  useEffect(() => bleTrainer.subscribeLink(() => setBleName(bleTrainer.connectedTrainerName)), []);

  useEffect(() => {
    const unsub = stravaClient.subscribe(() => {
      const s = stravaClient.getState();
      setStravaName(s.accessToken || s.refreshToken ? (s.athlete?.name ?? 'Connected') : null);
    });
    stravaClient.completeAuthFromUrl().then((res) => {
      if (!res) return;
      if (res.ok) notify(`Connected Strava as ${res.athleteName ?? 'athlete'}.`);
      else notify(res.error || 'Could not connect Strava.');
    });
    const isLocalHost = window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1';
    if (!stravaClient.getState().proxyUrl && isLocalHost) {
      stravaClient.probeProxy('').catch(() => {});
    }
    return unsub;
  }, []);

  // Before anything below reads a start list
  applyTransfersOf(career);

  // A new season starts unsigned: no calendar, training or racing until a contract is in place
  const needsContract = !career.contract;
  const shownView: AppView = needsContract && (view === 'hub' || view === 'briefing' || view === 'seasonreview') ? 'contracts' : view;

  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
  }, [shownView]);

  const handleNavigate = (next: AppView) => {
    setGarageFocus(null);
    if (needsContract && next === 'hub') notify('Sign with a team to open the season.');
    setView(next);
  };

  const updateCareer = (next: CareerState, targetSlotId: CareerSlotId = activeSlotId) => {
    const savedAtMs = Date.now();
    setCareer(next);
    setSlots((prev) =>
      prev.map((s) => (s.slotId === targetSlotId ? { ...s, occupied: true, savedAtMs, career: next } : s))
    );
    careerStorage.saveSlot(targetSlotId, next).catch(() => notify('This browser has no room to save. Open the menu and save a copy of your career to a file.'));
  };

  const handleSaveCalibration = (
    cal: RiderCalibration,
    riderName: string,
    nationality: string,
    distanceScale?: DistanceScale
  ) => {
    const wasCalibrated = career.calibrated;
    const next = {
      ...applyCalibration(career, cal),
      riderName,
      nationality,
      ...(distanceScale ? { distanceScale } : {}),
    };
    updateCareer(next);
    if (wasCalibrated) notify(`Power profile saved. Your FTP is ${cal.ftp} W.`);
    if (!wasCalibrated && !career.contract) {
      setView('contracts');
    } else {
      setView('hub');
    }
  };

  const handleSignContract = (offer: ContractOffer, projectId?: ProjectId) => {
    const signed = applyContract(career, offer, projectId);
    uiSound.unlock();
    notify(`Signed with ${getTeamById(offer.teamId).shortName}.`);
    // A new rider goes straight to the first race. The calendar and the tour of it wait on Base.
    const isFirstRace = signed.seasonNumber === 1 && signed.totals.races === 0;
    updateCareer(isFirstRace ? { ...signed, seenTips: [...signed.seenTips, roadbookTip(signed)] } : signed);
    if (isFirstRace) {
      setSelectedStage(buildStageFromCalendarEvent(careerCalendar(signed)[0]));
      setView('briefing');
    } else setView('hub');
  };

  const handleBuy = (itemId: string) => {
    updateCareer(purchaseEquipment(career, itemId));
  };

  const handleFit = (itemId: string, setup: BikeSetup) => {
    updateCareer(fitToSetup(career, itemId, setup));
    notify(`${getEquipmentById(itemId).name} is on the ${setup} setup.`);
  };

  const handleUpgradeAbility = (key: AbilityKey) => {
    updateCareer(upgradeAbility(career, key));
  };

  const handleChangeScale = (scale: DistanceScale) => {
    updateCareer({ ...career, distanceScale: scale });
  };

  const handleSwitchPreset = (preset: 'aero' | 'climbing') => {
    updateCareer(switchLoadoutPreset(career, preset));
  };

  const handleOffDay = (kind: OffDayKind) => {
    if ((career.trainingDaysLeft ?? 0) <= 0) {
      notify('No days left. It is race day.');
      return;
    }
    const next = applyOffDay(career, kind);
    if (next === career) return;
    updateCareer(next);
    uiSound.coin(1);
    notify(kind === 'recon' ? `We drove the course. ${offDayDoneText(next, kind)}` : `${OFF_DAY_TITLE[kind]} done. ${offDayDoneText(next, kind)}`);
  };

  const handleStartNextSeason = () => {
    const next = startNextSeason(career);
    updateCareer(next);
    setView('contracts');
  };

  const handleStartWorkout = (workout: WorkoutDefinition) => {
    if (!workout.freeRide && (career.trainingDaysLeft ?? 0) <= 0) {
      notify('No days left. It is race day.');
      return;
    }
    const stageByCategory: Record<WorkoutDefinition['category'], string> = {
      recovery: 'nordic-coastal-classic',
      sprint: 'nordic-coastal-classic',
      tt: 'coastal-chrono-tt',
      threshold: 'tdf-boulevard-sprint',
      vo2: 'ardennes-vejle-hills',
    };
    setActiveWorkout(workout);
    if (workout.freeRide) {
      setSelectedStage(getStageById(workout.route?.id ?? (workout.id === 'free-ride-hill-hunter' ? 'ardennes-vejle-hills' : 'nordic-coastal-classic')));
    } else {
      const calendar = careerCalendar(career);
      const nextStage = buildStageFromCalendarEvent(calendar[Math.min(calendar.length - 1, career.calendarIndex)]);
      setSelectedStage(workout.rehearsalStageId === nextStage.id ? nextStage : getStageById(stageByCategory[workout.category] ?? 'ardennes-vejle-hills'));
    }
    setQuickRace((prev) => (prev.active ? { ...prev, active: false } : prev));
    setRaceMode('workout');
    setView('race');
  };

  const openNextBriefing = () => {
    const cal = careerCalendar(career);
    setSelectedStage(buildStageFromCalendarEvent(cal[Math.min(cal.length - 1, career.calendarIndex)]));
    setView('briefing');
  };

  const handleStartGuidedTest = (setup?: Pick<CareerState, 'calibration' | 'riderName' | 'nationality' | 'distanceScale'>) => {
    if (setup) updateCareer({ ...career, ...setup });
    setActiveWorkout(undefined);
    setSelectedStage(getStageById('nordic-coastal-classic'));
    setQuickRace((prev) => (prev.active ? { ...prev, active: false } : prev));
    setRaceMode('calibration');
    setView('race');
  };

  const handleStartStage = () => {
    if (selectedStage.id === 'wt-3-tdf-1' && !career.miniTour?.active) {
      updateCareer(startMiniTour(career, ['wt-3-tdf-1', 'wt-4-tdf-2', 'wt-5-tdf-3']));
    }
    setActiveWorkout(undefined);
    setQuickRace((prev) => (prev.active ? { ...prev, active: false } : prev));
    setRaceMode('race');
    setView('race');
  };

  const persistRecordedRide = (
    kind: 'race' | 'workout' | 'calibration',
    stage: StageDefinition,
    recorded: RecordedRidePayload | undefined,
    extra: {
      record?: RaceResultRecord;
      objectives?: CoachObjective[];
      workout?: WorkoutDefinition;
      compliancePct?: number;
      ftp?: number;
      /** Cut short: the rider decides himself whether it goes any further. */
      isCutShort?: boolean;
    }
  ): string | null => {
    void ridesInProgress.clear();
    if (!recorded || recorded.data.sampleCount <= 0) return null;
    const id = `${kind}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    const teamName = career.contract ? getTeamById(career.teamId).shortName : undefined;
    const { title, description } = formatRideForStrava({
      kind,
      stage,
      teamName,
      record: extra.record,
      objectives: extra.objectives,
      workout: extra.workout,
      compliancePct: extra.compliancePct,
      ftp: extra.ftp,
      source: recorded.source,
    });
    const ftpW = extra.ftp ?? recorded.data.ftpW ?? career.calibration.ftp;
    const fitBytes = encodeFitActivity(recorded.data, { ftpW });
    const activity: RecordedActivity = {
      id,
      kind,
      title,
      description,
      stageId: stage.id,
      stageName: stage.name,
      workoutName: extra.workout?.name,
      startedAtMs: recorded.data.startedAtMs,
      elapsedSec: recorded.data.elapsedSec,
      movingSec: recorded.data.movingSec,
      distanceM: recorded.data.distanceM,
      elevationGainM: Math.round(recorded.data.ascentM),
      avgWatts: recorded.data.avgWatts,
      maxWatts: recorded.data.maxWatts,
      normalizedPowerW: recorded.data.normalizedPowerW ?? undefined,
      ftpW: recorded.data.ftpW ?? ftpW,
      intensityFactor: recorded.data.intensityFactor,
      trainingStressScore: recorded.data.trainingStressScore,
      workKj: Math.round(recorded.data.workKj),
      avgHrBpm: recorded.data.avgHrBpm > 0 ? recorded.data.avgHrBpm : undefined,
      maxHrBpm: recorded.data.maxHrBpm > 0 ? recorded.data.maxHrBpm : undefined,
      avgCadenceRpm: recorded.data.avgCadenceRpm > 0 ? recorded.data.avgCadenceRpm : undefined,
      maxCadenceRpm: recorded.data.maxCadenceRpm > 0 ? recorded.data.maxCadenceRpm : undefined,
      zoneSeconds: recorded.data.zoneSeconds,
      laps: recorded.data.laps,
      chartSeries: recorded.data.chartSeries,
      peaks: peakPowers(recorded.data.powerW),
      source: recorded.source,
      trainerName: recorded.trainerName,
      fitBytes,
      stravaStatus: 'unsynced',
    };
    saveActivity(activity).then(() => {
      if (!extra.isCutShort && stravaClient.shouldAutoSync(activity)) {
        stravaClient.uploadActivity(activity).catch(() => {});
      }
    }).catch(() => {});
    return id;
  };

  const handleFinishRace = (
    results: RaceResultEntry[],
    objectives: CoachObjective[],
    maxWatts: number,
    rideSummary?: { avgSpeedKmh: number; workKj: number; avgDraftPct: number; frontKm?: number; story?: RaceStory; crew?: MateReport[] },
    recorded?: RecordedRidePayload
  ) => {
    const ride = rideSummary?.story;
    // Watts from the keyboard say nothing about the legs
    const learned = career.calibrated && ride && recorded?.source === 'ble' ? learnSprint(career.calibration, ride) : null;
    if (learned) notify(`Your sprint level is now ${learned.power6s} W, from your real sprint. The field follows.`);
    if (quickRace.active) {
      const player = results.find((r) => r.isPlayer) ?? results[0];
      const record: RaceResultRecord = {
        id: `exhibition-${Date.now()}`,
        date: new Date().toISOString(),
        stageId: selectedStage.id,
        stageName: selectedStage.name,
        tier: selectedStage.tier,
        distanceScale: quickRace.scale,
        position: player.position,
        totalRiders: results.length,
        timeSec: player.timeSec,
        gapSec: player.gapSec,
        avgWatts: player.avgWatts,
        maxWatts,
        earnedSp: 0,
        earnedCash: 0,
        earnedRep: 0,
        objectivesCompleted: [],
        avgSpeedKmh: rideSummary?.avgSpeedKmh,
        workKj: rideSummary?.workKj,
        avgDraftPct: rideSummary?.avgDraftPct,
        frontKm: rideSummary?.frontKm,
        crew: rideSummary?.crew,
      };
      if (learned) updateCareer({ ...career, calibration: learned });
      const activityId = persistRecordedRide('race', selectedStage, recorded, { record });
      setPostRaceData({ stage: selectedStage, results, objectives: [], record, ride, activityId, isExhibition: true });
      setView('postrace');
      return;
    }
    const { career: next, record } = applyRaceCompletion(
      career,
      selectedStage,
      results,
      objectives,
      maxWatts,
      rideSummary && {
        ...rideSummary,
        best6sW: ride?.peak6sW,
        // Shorter races have no true 20-minute best
        best20mW: ride && ride.best20mSec >= 1199 ? ride.best20mW : undefined,
      }
    );
    const given = [...lessonsGivenRef.current].map(lessonTip);
    lessonsGivenRef.current.clear();
    if (selectedStage.format !== 'tt') next.seenTips = [...new Set([...next.seenTips, 'radio', ...given])];
    if (learned) next.calibration = learned;
    updateCareer(next);
    const activityId = persistRecordedRide('race', selectedStage, recorded, { record, objectives });
    setPostRaceData({ stage: selectedStage, results, objectives, record, ride, activityId, isExhibition: false });
    setView('postrace');
  };

  const handleFinishWorkout = (
    avgWatts: number,
    compliancePct: number,
    durationSec: number,
    recorded?: RecordedRidePayload,
    inZoneSec?: number,
    blocks?: RiddenBlock[],
    freeRideExtras?: FreeRideExtras
  ) => {
    if (!activeWorkout) {
      setView('hub');
      return;
    }
    if (activeWorkout.freeRide) {
      const distanceKm = recorded?.data?.distanceM
        ? recorded.data.distanceM / 1000
        : (avgWatts / 220) * (durationSec / 3600) * 30;
      const elevationGainM = Math.round(recorded?.data?.ascentM ?? 0);
      const { career: next, rewards: freeRide } = applyFreeRideCompletion(
        career,
        activeWorkout,
        avgWatts,
        durationSec,
        distanceKm,
        elevationGainM,
        freeRideExtras?.segmentBonusCash ?? 0,
        freeRideExtras?.segmentPrs,
        freeRideExtras?.routeRide
      );
      updateCareer(next);
      const activityId = persistRecordedRide('workout', selectedStage, recorded, {
        workout: activeWorkout,
        compliancePct: freeRide.completedPct,
      });
      setWorkoutResult({
        workout: activeWorkout,
        before: career,
        rewards: freeRide,
        freeRide,
        segmentCompletions: freeRideExtras?.segmentCompletions,
        routeSec: freeRideExtras?.routeRide?.timeSec,
        avgWatts,
        compliancePct: freeRide.completedPct,
        durationSec,
        inZoneSec,
        blocks,
        activityId,
      });
      setView('workoutresult');
      return;
    }
    const rewards = computeWorkoutRewards(career, activeWorkout, compliancePct, durationSec);
    const { career: next } = applyWorkoutCompletion(career, activeWorkout, avgWatts, compliancePct, durationSec);
    updateCareer(next);
    const activityId = persistRecordedRide('workout', selectedStage, recorded, {
      workout: activeWorkout,
      compliancePct,
    });
    setWorkoutResult({ workout: activeWorkout, before: career, rewards, avgWatts, compliancePct, durationSec, inZoneSec, blocks, activityId });
    setView('workoutresult');
  };

  const handleFinishCalibration = (testRes: PowerTestResult, recorded?: RecordedRidePayload) => {
    const before = career.calibration;
    const after = testRes.calibration ?? before;
    if (testRes.calibration) {
      updateCareer(applyCalibration(career, testRes.calibration));
    }
    const activityId = persistRecordedRide('calibration', selectedStage, recorded, { ftp: after.ftp });
    notify(
      testRes.calibration
        ? `Power test done. Your FTP is ${after.ftp} W.`
        : 'Power test saved. Previous profile kept.'
    );
    setCalibrationResult({ before, after, testRes, activityId });
    setView('calibrationresult');
  };

  const handleExportSave = () => {
    const blob = new Blob([careerStorage.exportJson(career)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `peloton-career-${career.riderName.toLowerCase().replace(/\s+/g, '-')}.json`;
    a.click();
    // Safari reads the file a moment after the click
    window.setTimeout(() => URL.revokeObjectURL(url), 10_000);
    notify('A copy of your career was saved.');
  };

  const clearTransientViews = () => {
    setQuickRace({ active: false, scale: 'long' });
    setPostRaceData(null);
    setWorkoutResult(null);
    setCalibrationResult(null);
    setGarageFocus(null);
  };

  const handleSelectSlot = (slotId: CareerSlotId) => {
    const target = slots.find((s) => s.slotId === slotId);
    setActiveSlotId(slotId);
    void careerStorage.setActiveSlotId(slotId);
    setCareer(target?.career ?? createInitialCareer());
    clearTransientViews();
  };

  const handleStartSlotCareer = (slotId: CareerSlotId) => {
    setActiveSlotId(slotId);
    void careerStorage.setActiveSlotId(slotId);
    setCareer(createInitialCareer());
    clearTransientViews();
    setView('calibration');
  };

  const handleContinueSlotCareer = (slotId: CareerSlotId) => {
    const target = slots.find((s) => s.slotId === slotId);
    setActiveSlotId(slotId);
    void careerStorage.setActiveSlotId(slotId);
    clearTransientViews();
    const loaded = target?.career ?? createInitialCareer();
    setCareer(loaded);
    if (!loaded.calibrated) setView('calibration');
    else setView(loaded.contract ? 'hub' : 'contracts');
  };

  const handleDeleteSlot = (slotId: CareerSlotId) => {
    const existing = slots.find((s) => s.slotId === slotId)?.career;
    const deletedName = existing?.riderName;
    careerStorage
      .deleteSlot(slotId)
      .then(() => careerStorage.listSlots())
      .then((nextSlots) => {
        setSlots(nextSlots);
        if (slotId === activeSlotId) {
          setCareer(createInitialCareer());
          clearTransientViews();
        }
        notify(deletedName ? `Cleared ${slotLabel(slotId)} (${deletedName}).` : `Cleared ${slotLabel(slotId)}.`);
      })
      .catch(() => {});
  };

  const handleResetActiveSlot = (goToCalibration: boolean, targetSlotId: CareerSlotId = activeSlotId) => {
    careerStorage
      .deleteSlot(targetSlotId)
      .then(() => careerStorage.listSlots())
      .then((nextSlots) => {
        setSlots(nextSlots);
        setActiveSlotId(targetSlotId);
        void careerStorage.setActiveSlotId(targetSlotId);
        setCareer(createInitialCareer());
        clearTransientViews();
        if (goToCalibration) {
          setView('calibration');
          notify(`Cleared ${slotLabel(targetSlotId)}. Ready for a new rider.`);
        } else {
          notify(`Cleared ${slotLabel(targetSlotId)}.`);
        }
      })
      .catch(() => {});
  };

  const handleSwitchSlotInApp = (slotId: CareerSlotId) => {
    const target = slots.find((s) => s.slotId === slotId);
    if (target?.occupied && target.career) {
      setActiveSlotId(slotId);
      void careerStorage.setActiveSlotId(slotId);
      clearTransientViews();
      setCareer(target.career);
      setView(target.career.calibrated ? (target.career.contract ? 'hub' : 'contracts') : 'calibration');
      notify(`Switched to ${target.career.riderName} (${slotLabel(slotId)}).`);
    } else {
      handleStartSlotCareer(slotId);
    }
  };

  const handleImportSave = (file: File, targetSlotId: CareerSlotId = activeSlotId) => {
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const imported = careerStorage.importJson(String(reader.result));
        setActiveSlotId(targetSlotId);
        updateCareer(imported, targetSlotId);
        clearTransientViews();
        notify(`Loaded ${imported.riderName} into ${slotLabel(targetSlotId)}.`);
        setView(imported.calibrated ? (imported.contract ? 'hub' : 'contracts') : 'calibration');
      } catch (e) {
        notify('That file is not a Peloton Career save. Your career is unchanged.');
      }
    };
    reader.readAsText(file);
  };

  const handleNewCareer = () => {
    handleResetActiveSlot(true, activeSlotId);
  };

  if (!hydrated) {
    return (
      <div className="menus min-h-screen flex items-center justify-center font-display text-head font-extrabold">
        Peloton Career
      </div>
    );
  }

  return (
    <div className={view === 'race' ? 'min-h-screen bg-[#090d14] text-slate-100 flex flex-col' : 'menus min-h-screen flex flex-col'}>
      {view !== 'race' && view !== 'welcome' && (
        <HeaderBar
          career={career}
          slots={slots}
          activeSlotId={activeSlotId}
          activeView={shownView}
          bleConnectedName={bleName}
          stravaConnectedName={stravaName}
          onNavigate={handleNavigate}
          onSwitchSlot={handleSwitchSlotInApp}
          onOpenWelcome={() => setView('welcome')}
          onNewCareer={handleNewCareer}
          onOpenTrainer={() => setTrainerModalOpen(true)}
          onOpenStrava={() => setStravaModalOpen(true)}
          onExportSave={handleExportSave}
          onImportSave={(file) => handleImportSave(file, activeSlotId)}
        />
      )}

      {toast && (
        <div
          className={`fixed inset-x-0 z-50 flex justify-center px-5 pointer-events-none ${view !== 'race' && view !== 'welcome' ? 'top-20' : 'top-5'}`}
          role="status"
          aria-live="polite"
        >
          <div className="px-5 py-2 rounded-md bg-hi text-print font-semibold text-center shadow-2xl border-2 border-print/15 max-w-xl">
            {toast}
          </div>
        </div>
      )}

      <main className="flex-1">
        {view === 'welcome' && (
          <WelcomeView
            slots={slots}
            activeSlotId={activeSlotId}
            career={career}
            bleConnectedName={bleName}
            onSelectSlot={handleSelectSlot}
            onStartCareer={handleStartSlotCareer}
            onContinueCareer={handleContinueSlotCareer}
            onQuickRace={() => setView('quickrace')}
            onDeleteSlot={handleDeleteSlot}
            onResetSlot={(slotId) => handleResetActiveSlot(true, slotId)}
            onOpenTrainer={() => setTrainerModalOpen(true)}
            onImportSave={handleImportSave}
          />
        )}

        {view === 'quickrace' && (
          <QuickRaceView
            career={career}
            onBack={() => setView(career.calibrated ? (needsContract ? 'contracts' : 'hub') : 'welcome')}
            onSwitchPreset={handleSwitchPreset}
            onStartQuickRace={(stage, scale, weather) => {
              setSelectedStage(stage);
              setActiveWorkout(undefined);
              setRaceMode('race');
              setQuickRace({ active: true, scale, weather });
              setView('race');
            }}
          />
        )}

        {shownView === 'hub' && (
          <CareerHubView
            career={career}
            onSelectStage={(s) => {
              setSelectedStage(s);
              setView('briefing');
            }}
            onOpenSeasonReview={() => setView('seasonreview')}
            onStartWorkout={handleStartWorkout}
            onOffDay={handleOffDay}
            onPickBigRace={(id) => {
              const next = pickBigRace(career, id);
              updateCareer(next);
              notify(`${careerCalendar(next).find((e) => e.id === id)?.name} is your big race.`);
            }}
            onOpenGarage={(target) => {
              if (target?.kind === 'club') {
                setPalmaresTab('club');
                setView('rider');
                return;
              }
              if (target?.kind === 'fan') {
                setGarageFocus('fans');
                setView('look');
                return;
              }
              setGarageFocus(target?.id ?? null);
              setView(target?.kind === 'teammate' ? 'contracts' : 'garage');
            }}
            onOpenSkills={() => setView('skills')}
            onNavigate={handleNavigate}
            onAnswerLeaderOffer={(accept) => updateCareer(answerLeaderOffer(career, accept))}
            onAnswerEvent={(pick) => {
              const next = answerSeasonEvent(career, pick);
              updateCareer(next);
              if (next.seasonEvent) notify(next.seasonEvent.outcome?.text ?? `${next.seasonEvent.label}. It is settled in the race.`);
            }}
            onCamp={(kind) => {
              updateCareer(takeCamp(career, kind));
              notify('You are back from the camp.');
            }}
            onSeenTip={(id) => updateCareer({ ...career, seenTips: [...career.seenTips, id] })}
          />
        )}

        {view === 'calibration' && (
          <CalibrationView
            career={career}
            onSaveCalibration={handleSaveCalibration}
            onStartGuidedTest={handleStartGuidedTest}
            onOpenLook={() => handleNavigate('look')}
            onBack={() => setView('welcome')}
          />
        )}

        {shownView === 'contracts' && (
          <ContractView career={career} onSignContract={handleSignContract} onNegotiated={(offer) => updateCareer(keepOfferTalks(career, offer))}
            onCrewChange={updateCareer}
            protegeActions={{ onPick: (id) => updateCareer(pickProtege(makeRoomForYoung(career), id)), onRaise: () => updateCareer(raiseProtege(career)), onSaveFor: (target) => updateCareer(saveFor(career, target)) }} />
        )}

        {shownView === 'briefing' && (
          <BriefingView
            stage={selectedStage}
            career={career}
            trainerName={useVirtualTrainer ? null : bleName}
            onOpenTrainer={() => setTrainerModalOpen(true)}
            onSwitchPreset={handleSwitchPreset}
            onBack={() => setView('hub')}
            onStartRace={handleStartStage}
          />
        )}

        <Suspense fallback={<div className="menus min-h-screen flex items-center justify-center text-mid font-mono text-meta">Loading view…</div>}>
          {view === 'garage' && (
            <GarageAndSkillsView
              focusId={garageFocus}
              career={career}
              onBuy={handleBuy}
              onFit={handleFit}
              onPaint={(id) => updateCareer(buyPaint(career, id))}
              onSaveFor={(target) => updateCareer(saveFor(career, target))}
              onSwitchPreset={handleSwitchPreset}
              onOpenSkills={() => setView('skills')}
            />
          )}

          {view === 'skills' && (
            <SkillsView
              career={career}
              onUpgradeAbility={handleUpgradeAbility}
              onChooseType={(type) => updateCareer(chooseType(career, type))}
              onRaiseSignature={() => updateCareer(raiseSignature(career))}
              onOpenGarage={() => setView('garage')}
            />
          )}

          {view === 'rider' && (
            <PalmaresView
              career={career}
              onOpenStrava={() => setStravaModalOpen(true)}
              tab={palmaresTab}
              onTab={setPalmaresTab}
              onClub={updateCareer}
              onWearTitle={(id) => updateCareer(wearTitle(career, id))}
            />
          )}

          {view === 'look' && (
            <RiderLookView
              career={career}
              onChange={(look) => updateCareer({ ...career, look })}
              onStyle={(i) => updateCareer(wearStyle(career, i.slot, i.id))}
              onFanGear={(id) => updateCareer(buyFanGear(career, id))}
              onSaveFor={(target) => updateCareer(saveFor(career, target))}
              startsAtFans={garageFocus === 'fans'}
              onOpenPower={() => setView('calibration')}
            />
          )}

          {shownView === 'seasonreview' && (
            <SeasonReviewView
              career={career}
              onChooseType={() => setView('skills')}
              onStartNextSeason={handleStartNextSeason}
              onExportSave={handleExportSave}
              onChangeScale={handleChangeScale}
            />
          )}

          {view === 'race' && (
            <RaceView
              mode={raceMode}
              stage={selectedStage}
              career={quickRace.active ? { ...career, distanceScale: quickRace.scale } : career}
              workout={activeWorkout}
              weatherOverride={quickRace.active ? quickRace.weather : undefined}
              useVirtualTrainer={useVirtualTrainer}
              controlsDisabled={trainerModalOpen || stravaModalOpen}
              onExit={() => {
                void ridesInProgress.clear();
                setView(quickRace.active ? 'quickrace' : career.calibrated ? 'hub' : 'calibration');
              }}
              onLesson={quickRace.active ? undefined : (id) => lessonsGivenRef.current.add(id)}
              onKeepRide={(ride, freeRideExtras) => void ridesInProgress.keep({ slotId: activeSlotId, kind: raceMode, stage: selectedStage, workout: activeWorkout, ride, freeRideExtras } satisfies KeptRide)}
              onOpenTrainer={() => setTrainerModalOpen(true)}
              onFinishRace={handleFinishRace}
              onFinishWorkout={handleFinishWorkout}
              onFinishCalibration={handleFinishCalibration}
            />
          )}
        </Suspense>

        {view === 'workoutresult' && workoutResult && (
          <WorkoutResultView
            result={workoutResult}
            career={career}
            onNext={(to) => {
              if (to === 'briefing') openNextBriefing();
              else setView(to);
            }}
            onOpenStrava={() => setStravaModalOpen(true)}
          />
        )}

        {view === 'calibrationresult' && calibrationResult && (
          <PowerTestResultView
            result={calibrationResult}
            career={career}
            onContinue={() => setView(career.contract ? 'hub' : career.calibrated ? 'contracts' : 'calibration')}
            onKeepOld={() => {
              updateCareer(applyCalibration(career, calibrationResult.before));
              notify(`Your FTP stays at ${calibrationResult.before.ftp} W.`);
              setView(career.contract ? 'hub' : 'contracts');
            }}
            onOpenStrava={() => setStravaModalOpen(true)}
          />
        )}

        {view === 'postrace' && postRaceData && (() => {
          // One way on: another Quick Race stage, the next Tour stage, the season review, or back to plan the next race
          const tour = career.miniTour?.active ? career.miniTour : null;
          const isExhibition = Boolean(postRaceData.isExhibition);
          return (
            <PostRaceView
              stage={postRaceData.stage}
              career={career}
              results={postRaceData.results}
              objectives={postRaceData.objectives}
              record={postRaceData.record}
              ride={postRaceData.ride}
              activityId={postRaceData.activityId}
              isExhibition={isExhibition}
              nextLabel={
                isExhibition
                  ? 'Ride another stage'
                  : career.seasonCompleted
                  ? 'See the season review'
                  : tour
                  ? `Prepare for stage ${tour.currentStageIdx + 1}`
                  : 'Plan the next race'
              }
              onNext={() => setView(isExhibition ? 'quickrace' : career.seasonCompleted ? 'seasonreview' : 'hub')}
              onSkipToBriefing={isExhibition || career.seasonCompleted ? undefined : openNextBriefing}
              onOpenGarage={() => setView('garage')}
              onOpenSkills={() => setView('skills')}
              onOpenStrava={() => setStravaModalOpen(true)}
              onApplyCalibration={(cal) => {
                updateCareer(applyCalibration(career, cal));
                notify(`Power profile updated. Your FTP is ${cal.ftp} W.`);
              }}
            />
          );
        })()}
      </main>

      <TrainerModal
        open={trainerModalOpen}
        onClose={() => setTrainerModalOpen(false)}
        trainerDifficulty={career.trainerDifficulty}
        onChangeDifficulty={(val) => updateCareer({ ...career, trainerDifficulty: val })}
        useVirtualTrainer={useVirtualTrainer}
        onToggleVirtual={(v) => setUseVirtualTrainer(v)}
      />

      <StravaModal
        open={stravaModalOpen}
        onClose={() => setStravaModalOpen(false)}
      />
    </div>
  );
}

export default App;
