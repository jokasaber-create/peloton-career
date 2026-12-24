import React, { useEffect, useState } from 'react';
import {
  AbilityKey,
  CareerState,
  CoachObjective,
  ContractOffer,
  DistanceScale,
  RaceResultEntry,
  RaceResultRecord,
  RaceStory,
  RiderCalibration,
  ScreenView,
  StageDefinition,
  WorkoutDefinition,
} from './types/game';
import { STAGES, getStageById } from './data/stages';
import { buildStageFromCalendarEvent, getSeasonCalendar } from './data/seasonCalendar';
import {
  applyCalibration,
  answerLeaderOffer,
  applyContract,
  applyRaceCompletion,
  applyRestDay,
  applyWorkoutCompletion,
  BikeSetup,
  computeWorkoutRewards,
  createInitialCareer,
  fitToSetup,
  purchaseEquipment,
  startMiniTour,
  startNextSeason,
  switchLoadoutPreset,
  upgradeAbility,
} from './engine/career';
import { getTeamById } from './data/teamsAndRiders';
import { getEquipmentById } from './data/equipmentAndSkills';
import { careerStorage } from './storage/careerStorage';
import { bleTrainer } from './hardware/bleTrainer';
import { HeaderBar } from './components/HeaderBar';
import { CalibrationView } from './components/CalibrationView';
import { buyFanGear, wearStyle } from './engine/fans';
import { buyPaint } from './engine/upgrades';
import { ContractView } from './components/ContractView';
import { CareerHubView } from './components/CareerHubView';
import { BriefingView } from './components/BriefingView';
import { GarageAndSkillsView } from './components/GarageAndSkillsView';
import { PalmaresView } from './components/PalmaresView';
import { PostRaceView } from './components/PostRaceView';
import { RiderLookView } from './components/RiderLookView';
import { RaceView } from './components/RaceView';
import { SeasonReviewView } from './components/SeasonReviewView';
import { TrainerModal } from './components/TrainerModal';
import { WorkoutResult, WorkoutResultView } from './components/WorkoutResultView';

/** The screens of the game plus the career pages that only the menus know about. */
export type AppView = ScreenView | 'rider' | 'look' | 'seasonreview' | 'workoutresult';

export function App() {
  const [career, setCareer] = useState<CareerState>(() => createInitialCareer());
  const [hydrated, setHydrated] = useState(false);
  const [view, setView] = useState<AppView>('hub');
  const [selectedStage, setSelectedStage] = useState<StageDefinition>(STAGES[0]);
  const [raceMode, setRaceMode] = useState<'race' | 'workout' | 'calibration'>('race');
  const [activeWorkout, setActiveWorkout] = useState<WorkoutDefinition | undefined>(undefined);
  const [postRaceData, setPostRaceData] = useState<{
    stage: StageDefinition;
    results: RaceResultEntry[];
    objectives: CoachObjective[];
    record: RaceResultRecord;
    ride?: RaceStory;
  } | null>(null);
  const [workoutResult, setWorkoutResult] = useState<WorkoutResult | null>(null);
  const [trainerModalOpen, setTrainerModalOpen] = useState(false);
  const [useVirtualTrainer, setUseVirtualTrainer] = useState(true);
  const [bleName, setBleName] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  const notify = (msg: string) => {
    setToast(msg);
    setTimeout(() => {
      setToast((prev) => (prev === msg ? null : prev));
    }, 3200);
  };

  useEffect(() => {
    careerStorage.load().then((loaded) => {
      setCareer(loaded);
      setHydrated(true);
      if (!loaded.calibrated) {
        setView('calibration');
      }
    });
  }, []);

  useEffect(() => bleTrainer.subscribe(() => setBleName(bleTrainer.connectedTrainerName)), []);

  // A new season starts unsigned: no calendar, training or racing until a contract is in place
  const needsContract = !career.contract;
  const shownView: AppView = needsContract && (view === 'hub' || view === 'briefing' || view === 'seasonreview') ? 'contracts' : view;

  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
  }, [shownView]);

  const handleNavigate = (next: AppView) => {
    if (needsContract && next === 'hub') notify('Sign with a team to open the season.');
    setView(next);
  };

  const updateCareer = (next: CareerState) => {
    setCareer(next);
    careerStorage.save(next).catch(() => {});
  };

  const handleSaveCalibration = (cal: RiderCalibration, riderName: string, nationality: string) => {
    const wasCalibrated = career.calibrated;
    const next = { ...applyCalibration(career, cal), riderName, nationality };
    updateCareer(next);
    notify(`Power profile saved. Your FTP is ${cal.ftp} W.`);
    if (!wasCalibrated && !career.contract) {
      setView('contracts');
    } else {
      setView('hub');
    }
  };

  const handleSignContract = (offer: ContractOffer) => {
    updateCareer(applyContract(career, offer));
    notify(`Signed with ${getTeamById(offer.teamId).shortName}.`);
    setView('hub');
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

  const handleRestDay = () => {
    if ((career.trainingDaysLeft ?? 0) <= 0) {
      notify('No days left. It is race day.');
      return;
    }
    const next = applyRestDay(career);
    updateCareer(next);
    notify(`Rest day taken. Freshness ${Math.round(career.freshness)} to ${Math.round(next.freshness)}.`);
  };

  const handleStartNextSeason = () => {
    const next = startNextSeason(career);
    updateCareer(next);
    setView('contracts');
  };

  const handleStartWorkout = (workout: WorkoutDefinition) => {
    if ((career.trainingDaysLeft ?? 0) <= 0) {
      notify('No days left. It is race day.');
      return;
    }
    setActiveWorkout(workout);
    setSelectedStage(getStageById('ardennes-vejle-hills'));
    setRaceMode('workout');
    setView('race');
  };

  const handleStartGuidedTest = () => {
    setActiveWorkout(undefined);
    setSelectedStage(getStageById('nordic-coastal-classic'));
    setRaceMode('calibration');
    setView('race');
  };

  const handleStartStage = () => {
    if (selectedStage.id === 'wt-3-tdf-1' && !career.miniTour?.active) {
      updateCareer(startMiniTour(career, ['wt-3-tdf-1', 'wt-4-tdf-2', 'wt-5-tdf-3']));
    }
    setActiveWorkout(undefined);
    setRaceMode('race');
    setView('race');
  };

  const handleFinishRace = (
    results: RaceResultEntry[],
    objectives: CoachObjective[],
    maxWatts: number,
    rideSummary?: { avgSpeedKmh: number; workKj: number; avgDraftPct: number; frontKm?: number; story?: RaceStory }
  ) => {
    const ride = rideSummary?.story;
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
    if (!next.seenTips.includes('radio') && selectedStage.format !== 'tt') next.seenTips = [...next.seenTips, 'radio'];
    updateCareer(next);
    setPostRaceData({ stage: selectedStage, results, objectives, record, ride });
    setView('postrace');
  };

  const handleFinishWorkout = (avgWatts: number, compliancePct: number, durationSec: number) => {
    if (!activeWorkout) {
      setView('hub');
      return;
    }
    const rewards = computeWorkoutRewards(career, activeWorkout, compliancePct, durationSec);
    const { career: next } = applyWorkoutCompletion(career, activeWorkout, avgWatts, compliancePct, durationSec);
    updateCareer(next);
    setWorkoutResult({ workout: activeWorkout, before: career, rewards, avgWatts, compliancePct, durationSec });
    setView('workoutresult');
  };

  const handleFinishCalibration = (cal: RiderCalibration) => {
    const next = applyCalibration(career, cal);
    updateCareer(next);
    notify(`Power test done. Your FTP is ${cal.ftp} W.`);
    setView(career.contract ? 'hub' : 'contracts');
  };

  const handleExportSave = () => {
    const blob = new Blob([careerStorage.exportJson(career)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `peloton-career-${career.riderName.toLowerCase().replace(/\s+/g, '-')}.json`;
    a.click();
    URL.revokeObjectURL(url);
    notify('A copy of your career was saved.');
  };

  const handleImportSave = (file: File) => {
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const imported = careerStorage.importJson(String(reader.result));
        updateCareer(imported);
        notify(`Loaded the career of ${imported.riderName}.`);
        setView('hub');
      } catch (e) {
        notify('That file is not a Peloton Career save. Your career is unchanged.');
      }
    };
    reader.readAsText(file);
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
      {view !== 'race' && (
        <HeaderBar
          career={career}
          activeView={shownView}
          bleConnectedName={bleName}
          toast={toast}
          onNavigate={handleNavigate}
          onOpenTrainer={() => setTrainerModalOpen(true)}
          onExportSave={handleExportSave}
          onImportSave={handleImportSave}
        />
      )}

      <main className="flex-1">
        {shownView === 'hub' && (
          <CareerHubView
            career={career}
            onSelectStage={(s) => {
              setSelectedStage(s);
              setView('briefing');
            }}
            onOpenSeasonReview={() => setView('seasonreview')}
            onStartWorkout={handleStartWorkout}
            onRestDay={handleRestDay}
            onOpenGarage={() => setView('garage')}
            onAnswerLeaderOffer={(accept) => updateCareer(answerLeaderOffer(career, accept))}
            onSeenTip={(id) => updateCareer({ ...career, seenTips: [...career.seenTips, id] })}
          />
        )}

        {view === 'calibration' && (
          <CalibrationView
            career={career}
            onSaveCalibration={handleSaveCalibration}
            onStartGuidedTest={handleStartGuidedTest}
          />
        )}

        {shownView === 'contracts' && (
          <ContractView career={career} onSignContract={handleSignContract} />
        )}

        {shownView === 'briefing' && (
          <BriefingView
            stage={selectedStage}
            career={career}
            trainerName={useVirtualTrainer ? null : bleName}
            onOpenTrainer={() => setTrainerModalOpen(true)}
            onChangeScale={handleChangeScale}
            onSwitchPreset={handleSwitchPreset}
            onBack={() => setView('hub')}
            onStartRace={handleStartStage}
          />
        )}

        {view === 'garage' && (
          <GarageAndSkillsView
            career={career}
            onBuy={handleBuy}
            onFit={handleFit}
            onUpgradeAbility={handleUpgradeAbility}
            onPaint={(id) => updateCareer(buyPaint(career, id))}
            onSwitchPreset={handleSwitchPreset}
          />
        )}

        {view === 'rider' && <PalmaresView career={career} />}

        {view === 'look' && <RiderLookView career={career} onChange={(look) => updateCareer({ ...career, look })} onStyle={(i) => updateCareer(wearStyle(career, i.slot, i.id))} onFanGear={(id) => updateCareer(buyFanGear(career, id))} />}

        {shownView === 'seasonreview' && <SeasonReviewView career={career} onStartNextSeason={handleStartNextSeason} />}

        {view === 'race' && (
          <RaceView
            mode={raceMode}
            stage={selectedStage}
            career={career}
            workout={activeWorkout}
            useVirtualTrainer={useVirtualTrainer}
            controlsDisabled={trainerModalOpen}
            onExit={() => setView('hub')}
            onOpenTrainer={() => setTrainerModalOpen(true)}
            onFinishRace={handleFinishRace}
            onFinishWorkout={handleFinishWorkout}
            onFinishCalibration={handleFinishCalibration}
          />
        )}

        {view === 'workoutresult' && workoutResult && (
          <WorkoutResultView
            result={workoutResult}
            career={career}
            onNext={(to) => {
              if (to === 'briefing') {
                setSelectedStage(buildStageFromCalendarEvent(getSeasonCalendar(career.seasonTier)[career.calendarIndex]));
              }
              setView(to);
            }}
          />
        )}

        {view === 'postrace' && postRaceData && (() => {
          // One way on: the next Tour stage, the season review, or back to plan the next race
          const tour = career.miniTour?.active ? career.miniTour : null;
          return (
            <PostRaceView
              stage={postRaceData.stage}
              career={career}
              results={postRaceData.results}
              objectives={postRaceData.objectives}
              record={postRaceData.record}
              ride={postRaceData.ride}
              nextLabel={
                career.seasonCompleted ? 'See the season review' : tour ? `Prepare for stage ${tour.currentStageIdx + 1}` : 'Plan the next race'
              }
              onNext={() => setView(career.seasonCompleted ? 'seasonreview' : 'hub')}
              onOpenGarage={() => setView('garage')}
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
    </div>
  );
}

export default App;
