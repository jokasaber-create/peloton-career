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
import {
  applyCalibration,
  applyContract,
  applyRaceCompletion,
  applyRestDay,
  applyWorkoutCompletion,
  createInitialCareer,
  purchaseEquipment,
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
    window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
  }, [view]);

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
    setActiveWorkout(undefined);
    setRaceMode('race');
    setView('race');
  };

  const handleFinishRace = (
    results: RaceResultEntry[],
    objectives: CoachObjective[],
    maxWatts: number
  ) => {
    const { career: next, record } = applyRaceCompletion(
      career,
      selectedStage,
      results,
      objectives,
      maxWatts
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
    const { career: next, leveledUp } = applyWorkoutCompletion(
      career,
      activeWorkout,
      avgWatts,
      compliancePct,
      durationSec
    );
    updateCareer(next);
    notify(
      leveledUp
        ? `Workout complete (${compliancePct}%) — LEVEL UP!`
        : `Workout complete (${compliancePct}%) — +Skill XP saved.`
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
          activeView={view}
          bleConnectedName={bleName}
          onNavigate={(v) => setView(v)}
          onOpenTrainer={() => setTrainerModalOpen(true)}
          onExportSave={handleExportSave}
          onImportSave={handleImportSave}
        />
      )}

      <main className="flex-1">
        {view === 'hub' && (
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

        {view === 'contracts' && (
          <ContractView career={career} onSignContract={handleSignContract} />
        )}

        {view === 'briefing' && (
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
            onExit={() => setView('hub')}
            onOpenTrainer={() => setTrainerModalOpen(true)}
            onFinishRace={handleFinishRace}
            onFinishWorkout={handleFinishWorkout}
            onFinishCalibration={handleFinishCalibration}
          />
        )}

        {view === 'postrace' && postRaceData && (
          <PostRaceView
            stage={postRaceData.stage}
            career={career}
            results={postRaceData.results}
            objectives={postRaceData.objectives}
            record={postRaceData.record}
            onContinue={() => setView('hub')}
            onNextTourStage={
              career.miniTour?.active
                ? () => {
                    const nextId = career.miniTour!.stageIds[career.miniTour!.currentStageIdx];
                    setSelectedStage(getStageById(nextId));
                    setView('briefing');
                  }
                : undefined
            }
          />
        )}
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
