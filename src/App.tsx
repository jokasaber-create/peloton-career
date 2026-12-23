import React, { useEffect, useState } from 'react';
import {
  AbilityKey,
  CareerState,
  CoachObjective,
  ContractOffer,
  DistanceScale,
  RaceResultEntry,
  RaceResultRecord,
  RiderCalibration,
  ScreenView,
  StageDefinition,
  WorkoutDefinition,
} from './types/game';
import { STAGES, getStageById } from './data/stages';
import { buildStageFromCalendarEvent, getSeasonCalendar } from './data/seasonCalendar';
import {
  applyCalibration,
  applyContract,
  applyRaceCompletion,
  applyRestDay,
  applyWorkoutCompletion,
  computeWorkoutRewards,
  createInitialCareer,
  purchaseEquipment,
  startMiniTour,
  startNextSeason,
  switchLoadoutPreset,
  upgradeAbility,
} from './engine/career';
import { careerStorage } from './storage/careerStorage';
import { bleTrainer } from './hardware/bleTrainer';
import { HeaderBar } from './components/HeaderBar';
import { CalibrationView } from './components/CalibrationView';
import { ContractView } from './components/ContractView';
import { CareerHubView } from './components/CareerHubView';
import { BriefingView } from './components/BriefingView';
import { GarageAndSkillsView } from './components/GarageAndSkillsView';
import { PostRaceView } from './components/PostRaceView';
import { RaceView } from './components/RaceView';
import { TrainerModal } from './components/TrainerModal';

export function App() {
  const [career, setCareer] = useState<CareerState>(() => createInitialCareer());
  const [hydrated, setHydrated] = useState(false);
  const [view, setView] = useState<ScreenView>('hub');
  const [selectedStage, setSelectedStage] = useState<StageDefinition>(STAGES[0]);
  const [raceMode, setRaceMode] = useState<'race' | 'workout' | 'calibration'>('race');
  const [activeWorkout, setActiveWorkout] = useState<WorkoutDefinition | undefined>(undefined);
  const [postRaceData, setPostRaceData] = useState<{
    stage: StageDefinition;
    results: RaceResultEntry[];
    objectives: CoachObjective[];
    record: RaceResultRecord;
  } | null>(null);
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
    bleTrainer.setListener(() => {
      setBleName(bleTrainer.connectedTrainerName);
    });
    careerStorage.load().then((loaded) => {
      setCareer(loaded);
      setHydrated(true);
      if (!loaded.calibrated) {
        setView('calibration');
      }
    });
  }, []);

  // A new season starts unsigned: no calendar, training or racing until a contract is in place
  const needsContract = !career.contract;
  const shownView: ScreenView = needsContract && (view === 'hub' || view === 'briefing') ? 'contracts' : view;

  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
  }, [shownView]);

  const handleNavigate = (next: ScreenView) => {
    if (needsContract && next === 'hub') notify('Sign a contract to open the season calendar.');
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
    notify(`Profile saved — FTP ${cal.ftp} W · Peak 6s ${cal.power6s} W`);
    if (!wasCalibrated && !career.contract) {
      setView('contracts');
    } else {
      setView('hub');
    }
  };

  const handleSignContract = (offer: ContractOffer) => {
    updateCareer(applyContract(career, offer));
    notify('Contract signed! Ready for the season.');
    setView('hub');
  };

  const handleBuyOrEquip = (itemId: string) => {
    updateCareer(purchaseEquipment(career, itemId));
    notify('Garage setup updated.');
  };

  const handleUpgradeAbility = (key: AbilityKey) => {
    updateCareer(upgradeAbility(career, key));
    notify('Ability upgraded!');
  };

  const handleChangeScale = (scale: DistanceScale) => {
    updateCareer({ ...career, distanceScale: scale });
  };

  const handleSwitchPreset = (preset: 'aero' | 'climbing') => {
    updateCareer(switchLoadoutPreset(career, preset));
  };

  const handleRestDay = () => {
    if ((career.trainingDaysLeft ?? 0) <= 0) {
      notify('Race Day — enter briefing to race!');
      return;
    }
    updateCareer(applyRestDay(career));
    notify('Rest day completed: +22% Freshness.');
  };

  const handleStartNextSeason = () => {
    const next = startNextSeason(career);
    updateCareer(next);
    notify(`Season ${next.seasonNumber} started! Negotiate your contract.`);
    setView('contracts');
  };

  const handleStartWorkout = (workout: WorkoutDefinition) => {
    if ((career.trainingDaysLeft ?? 0) <= 0) {
      notify('No training days left — Race Day!');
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
    rideSummary?: { avgSpeedKmh: number; workKj: number; avgDraftPct: number }
  ) => {
    const { career: next, record } = applyRaceCompletion(
      career,
      selectedStage,
      results,
      objectives,
      maxWatts,
      rideSummary
    );
    updateCareer(next);
    setPostRaceData({ stage: selectedStage, results, objectives, record });
    setView('postrace');
  };

  const handleFinishWorkout = (avgWatts: number, compliancePct: number, durationSec: number) => {
    if (!activeWorkout) {
      setView('hub');
      return;
    }
    const { completedPct, skillXp, skillPoints, leveledUp } = computeWorkoutRewards(
      career,
      activeWorkout,
      compliancePct,
      durationSec
    );
    const { career: next } = applyWorkoutCompletion(career, activeWorkout, avgWatts, compliancePct, durationSec);
    updateCareer(next);
    notify(
      `${completedPct >= 100 ? 'Workout complete' : `Workout stopped at ${completedPct}%`} — +${skillXp} XP · +${skillPoints} SP${
        leveledUp ? ' · LEVEL UP!' : ''
      }`
    );
    setView('hub');
  };

  const handleFinishCalibration = (cal: RiderCalibration) => {
    const next = applyCalibration(career, cal);
    updateCareer(next);
    notify(`CP Test complete! FTP ${cal.ftp} W · Peak 6s ${cal.power6s} W`);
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
    notify('Career save exported as JSON.');
  };

  const handleImportSave = (file: File) => {
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const imported = careerStorage.importJson(String(reader.result));
        updateCareer(imported);
        notify(`Imported career: ${imported.riderName}`);
        setView('hub');
      } catch (e) {
        notify(`Import failed: ${e instanceof Error ? e.message : 'Invalid file'}`);
      }
    };
    reader.readAsText(file);
  };

  if (!hydrated) {
    return (
      <div className="min-h-screen bg-[#090d14] flex items-center justify-center text-slate-400 font-display text-2xl">
        LOADING PELOTON CAREER...
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#090d14] text-slate-100 flex flex-col">
      {view !== 'race' && (
        <HeaderBar
          career={career}
          activeView={shownView}
          bleConnectedName={bleName}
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
            onStartNextSeason={handleStartNextSeason}
            onStartWorkout={handleStartWorkout}
            onRestDay={handleRestDay}
            onNavigate={(v) => setView(v)}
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
            onChangeScale={handleChangeScale}
            onSwitchPreset={handleSwitchPreset}
            onBack={() => setView('hub')}
            onStartRace={handleStartStage}
          />
        )}

        {view === 'garage' && (
          <GarageAndSkillsView
            career={career}
            onBuyOrEquip={handleBuyOrEquip}
            onUpgradeAbility={handleUpgradeAbility}
          />
        )}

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

        {view === 'postrace' && postRaceData && (() => {
          const resolveStage = (id: string) => {
            const wtEv = getSeasonCalendar('worldtour').find((ev) => ev.id === id);
            return wtEv ? buildStageFromCalendarEvent(wtEv) : getStageById(id);
          };
          const handleNextTour = career.miniTour?.active
            ? () => {
                const nextId = career.miniTour!.stageIds[career.miniTour!.currentStageIdx];
                setSelectedStage(resolveStage(nextId));
                setView('briefing');
              }
            : undefined;
          const activeCal = getSeasonCalendar(career.seasonTier ?? 'continental');
          const nextEv = activeCal[Math.min(activeCal.length - 1, career.calendarIndex ?? 0)];
          const nextActionLabel = career.miniTour?.active
            ? 'NEXT TOUR STAGE'
            : career.seasonCompleted
            ? `START SEASON ${career.seasonNumber + 1}`
            : nextEv
            ? `NEXT: ${nextEv.name.toUpperCase()}`
            : undefined;
          const onNextAction = career.miniTour?.active
            ? handleNextTour
            : career.seasonCompleted
            ? handleStartNextSeason
            : nextEv
            ? () => {
                setSelectedStage(buildStageFromCalendarEvent(nextEv));
                setView('briefing');
              }
            : undefined;

          return (
            <PostRaceView
              stage={postRaceData.stage}
              career={career}
              results={postRaceData.results}
              objectives={postRaceData.objectives}
              record={postRaceData.record}
              onContinue={() => setView('hub')}
              onNextTourStage={handleNextTour}
              onOpenGarage={() => setView('garage')}
              nextActionLabel={nextActionLabel}
              onNextAction={onNextAction}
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

      {toast && (
        <div className="fixed bottom-5 right-5 z-50 px-4 py-2.5 rounded-xl bg-slate-900 border border-yellow-400/50 text-white text-xs font-semibold shadow-2xl">
          {toast}
        </div>
      )}
    </div>
  );
}

export default App;
