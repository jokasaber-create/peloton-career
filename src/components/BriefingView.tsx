import React, { useMemo } from 'react';
import {
  ArrowLeft,
  Compass,
  Flag,
  Mountain,
  Play,
  Shield,
  Target,
  Wind,
} from 'lucide-react';
import {
  CareerState,
  DistanceScale,
  StageDefinition,
} from '../types/game';
import { getDistanceScaleFactor } from '../data/stages';
import { getRiderById, getTeamById } from '../data/teamsAndRiders';
import { buildStartList } from '../engine/pelotonAI';
import { CourseSpline } from '../engine/CourseSpline';
import { planStageObjectives } from '../engine/objectives';
import { isBunchSprintStage, sprintGoDistanceM, TYPICAL_RUN_IN_MS } from '../engine/sprintCoach';
import { computeEquipmentStats } from '../engine/physiology';
import { ElevationProfile } from './ElevationProfile';
import { formatRole, formatTierLabel } from '../utils/format';

interface BriefingViewProps {
  stage: StageDefinition;
  career: CareerState;
  onChangeScale: (scale: DistanceScale) => void;
  onSwitchPreset: (preset: 'aero' | 'climbing') => void;
  onBack: () => void;
  onStartRace: () => void;
}

export const BriefingView: React.FC<BriefingViewProps> = ({
  stage,
  career,
  onChangeScale,
  onSwitchPreset,
  onBack,
  onStartRace,
}) => {
  const scaleFactor = getDistanceScaleFactor(career.distanceScale);

  const preview = useMemo(() => {
    const spline = new CourseSpline(stage, scaleFactor);
    const list = buildStartList({ stage, career, spline });
    const objs = planStageObjectives(stage, career);
    const endM = spline.totalLengthM;
    const runInM = Math.min(1000, endM);
    const rise = spline.sampleAtDistance(endM).position.y - spline.sampleAtDistance(endM - runInM).position.y;
    const gradePct = (rise / runInM) * 100;
    // Rounded to what a rider can judge on the road
    const sprintGoM = isBunchSprintStage(stage, gradePct)
      ? Math.round(sprintGoDistanceM(TYPICAL_RUN_IN_MS, gradePct) / 10) * 10
      : null;
    return { list, objs, sprintGoM };
  }, [stage, career.teamId, career.role, career.calibration.ftp, scaleFactor]);

  const eq = computeEquipmentStats(career.equipped);
  const recommendedPreset: 'aero' | 'climbing' =
    stage.format !== 'tt' && (stage.biome === 'alpine' || stage.biome === 'hills') ? 'climbing' : 'aero';
  const favorites = stage.featuredRivals
    .map((id) => getRiderById(id))
    .filter((r): r is NonNullable<typeof r> => preview.list.some((s) => s.id === r?.id));

  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-6 py-6 space-y-6">
      <button
        onClick={onBack}
        className="inline-flex items-center gap-1.5 text-sm text-slate-400 hover:text-white transition-colors"
      >
        <ArrowLeft className="w-4 h-4" /> Back to Calendar
      </button>

      {/* Hero Stage Card */}
      <div className="rounded-2xl bg-[#0e1522] border border-slate-800 p-6 space-y-5">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
          <div className="space-y-1.5">
            <div className="flex items-center gap-2">
              <span className="px-2.5 py-0.5 rounded text-xs font-bold uppercase bg-yellow-400/20 text-yellow-300">
                {formatTierLabel(stage.tier)}
              </span>
              <span className="text-xs text-slate-400">{stage.region}</span>
            </div>
            <h1 className="font-display text-4xl sm:text-5xl font-extrabold text-white tracking-wide">
              {stage.name.toUpperCase()}
            </h1>
            <p className="text-sm text-slate-300 max-w-2xl">{stage.description}</p>
          </div>

          <button
            onClick={onStartRace}
            className="shrink-0 px-7 py-4 rounded-xl bg-yellow-400 hover:bg-yellow-300 text-slate-950 font-display text-2xl font-extrabold tracking-wide flex items-center justify-center gap-2.5 shadow-xl shadow-yellow-400/20 transition-all"
          >
            <Play className="w-5 h-5 fill-slate-950" />
            START STAGE
          </button>
        </div>

        {/* Elevation Profile */}
        <div className="rounded-xl bg-slate-950 border border-slate-800 p-4">
          <ElevationProfile stage={stage} scaleFactor={scaleFactor} height={140} />
        </div>

        {/* Stage Quick Facts */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-sm tabular-nums">
          <div className="p-3 rounded-xl bg-slate-900/70 border border-slate-800">
            <div className="text-[11px] uppercase text-slate-500 flex items-center gap-1">
              <Compass className="w-3.5 h-3.5" /> Distance
            </div>
            <div className="font-mono text-xl font-bold text-white mt-0.5">
              {(stage.baseDistanceKm * scaleFactor).toFixed(1)} km
            </div>
          </div>
          <div className="p-3 rounded-xl bg-slate-900/70 border border-slate-800">
            <div className="text-[11px] uppercase text-slate-500 flex items-center gap-1">
              <Mountain className="w-3.5 h-3.5" /> Climbing
            </div>
            <div className="font-mono text-xl font-bold text-white mt-0.5">
              +{Math.round(stage.elevationGainM * scaleFactor)} m
            </div>
          </div>
          <div className="p-3 rounded-xl bg-slate-900/70 border border-slate-800">
            <div className="text-[11px] uppercase text-slate-500 flex items-center gap-1">
              <Wind className="w-3.5 h-3.5" /> Wind
            </div>
            <div className="font-mono text-xl font-bold text-sky-300 mt-0.5">
              {stage.windSpeedMs.toFixed(1)} m/s
            </div>
          </div>
          <div className="p-3 rounded-xl bg-slate-900/70 border border-slate-800">
            <div className="text-[11px] uppercase text-slate-500 flex items-center gap-1">
              <Flag className="w-3.5 h-3.5" /> Peloton Size
            </div>
            <div className="font-mono text-xl font-bold text-white mt-0.5">
              {preview.list.length} riders
            </div>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Sports Director Objectives */}
        <div className="lg:col-span-2 rounded-2xl bg-[#0e1522] border border-slate-800 p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Target className="w-5 h-5 text-yellow-400" />
              <h2 className="font-display text-2xl font-bold text-white">SPORTS DIRECTOR BRIEFING</h2>
            </div>
            <span className="px-2.5 py-1 rounded-full bg-slate-950 border border-sky-500/35 text-[11px] text-slate-300">
              <span className="font-bold text-sky-300">{formatRole(career.role)}</span>
              {' · '}
              {career.role === 'leader'
                ? 'Teammates respond immediately to 2 Chase & 3 Leadout.'
                : career.role === 'free_role'
                ? 'Hit daily goals to raise Manager Trust toward Leadership.'
                : 'Ride smart in the draft and earn trust for promotions.'}
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {preview.objs.map((obj) => (
              <div
                key={obj.id}
                className="p-4 rounded-xl bg-slate-950 border border-slate-800 space-y-2"
              >
                <span
                  className={`inline-block text-[10px] font-bold uppercase px-2 py-0.5 rounded ${
                    obj.kind === 'primary'
                      ? 'bg-yellow-400/20 text-yellow-300'
                      : 'bg-emerald-400/20 text-emerald-300'
                  }`}
                >
                  {obj.kind === 'primary' ? 'Primary Goal' : 'Bonus Goal'}
                </span>
                <div className="font-display text-xl font-bold text-white">{obj.title}</div>
                <p className="text-xs text-slate-400 leading-relaxed">{obj.description}</p>
                <div className="flex gap-3 pt-2 border-t border-slate-800 text-[11px] font-mono">
                  <span className="text-sky-400">+{obj.rewardSp} SP</span>
                  <span className="text-emerald-400">+€{obj.rewardCash}</span>
                  <span className="text-yellow-400">+{obj.rewardRep} REP</span>
                </div>
              </div>
            ))}
          </div>

          {preview.sprintGoM !== null && (
            <div className="rounded-xl bg-slate-950 border border-slate-800 p-3 space-y-2">
              <div className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                Sprint plan · Bunch finish likely
              </div>
              <ol className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs text-slate-400">
                {([
                  ['1.5 km to go', 'Move up into the top 8. Call 3 Leadout for a fast wheel.'],
                  ['Final kilometre', 'Hold the wheel and save your legs.'],
                  [`About ${preview.sprintGoM} m`, 'GO! All out, and keep pushing to the line.'],
                ] as const).map(([when, what], i) => (
                  <li key={when} className="flex gap-2">
                    <span className="font-display text-2xl leading-none font-extrabold text-yellow-400">{i + 1}</span>
                    <span>
                      <span className="block font-bold text-white">{when}</span>
                      {what}
                    </span>
                  </li>
                ))}
              </ol>
            </div>
          )}

          {/* Race Length & Equipment Preset */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-3 border-t border-slate-800">
            <div>
              <div className="text-xs font-semibold uppercase tracking-wider text-slate-400 mb-2">
                Stage Duration Preset
              </div>
              <div className="flex gap-1.5">
                {([
                  ['quick', 'Quick (~6m)'],
                  ['standard', 'Standard'],
                  ['extended', 'Extended'],
                ] as const).map(([key, label]) => (
                  <button
                    key={key}
                    onClick={() => onChangeScale(key)}
                    className={`flex-1 py-2 rounded-lg text-xs font-semibold border transition-colors ${
                      career.distanceScale === key
                        ? 'bg-yellow-400 text-slate-950 border-yellow-400'
                        : 'bg-slate-900 text-slate-300 border-slate-700 hover:border-slate-500'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <div className="text-xs font-semibold uppercase tracking-wider text-slate-400 mb-2">
                Bike Setup Preset ({eq.bikeWeightKg} kg · {eq.rimDepthMm}mm rims)
              </div>
              <div className="flex gap-1.5">
                <button
                  onClick={() => onSwitchPreset('aero')}
                  className={`flex-1 py-2 px-2 rounded-lg text-xs font-semibold border transition-colors flex flex-col items-center justify-center gap-0.5 ${
                    career.activePreset === 'aero'
                      ? 'bg-sky-500 text-slate-950 border-sky-500'
                      : recommendedPreset === 'aero'
                      ? 'bg-slate-900 text-slate-200 border-sky-500/60 hover:border-sky-400'
                      : 'bg-slate-900 text-slate-300 border-slate-700'
                  }`}
                >
                  <span>Aero Setup</span>
                  {recommendedPreset === 'aero' && (
                    <span
                      className={`text-[9px] font-bold uppercase tracking-wider px-1.5 py-px rounded leading-tight ${
                        career.activePreset === 'aero'
                          ? 'bg-slate-950/20 text-slate-950'
                          : 'bg-sky-500/20 text-sky-300'
                      }`}
                    >
                      Recommended
                    </span>
                  )}
                </button>
                <button
                  onClick={() => onSwitchPreset('climbing')}
                  className={`flex-1 py-2 px-2 rounded-lg text-xs font-semibold border transition-colors flex flex-col items-center justify-center gap-0.5 ${
                    career.activePreset === 'climbing'
                      ? 'bg-rose-500 text-white border-rose-500'
                      : recommendedPreset === 'climbing'
                      ? 'bg-slate-900 text-slate-200 border-rose-500/60 hover:border-rose-400'
                      : 'bg-slate-900 text-slate-300 border-slate-700'
                  }`}
                >
                  <span>Climbing Setup</span>
                  {recommendedPreset === 'climbing' && (
                    <span
                      className={`text-[9px] font-bold uppercase tracking-wider px-1.5 py-px rounded leading-tight ${
                        career.activePreset === 'climbing'
                          ? 'bg-white/25 text-white'
                          : 'bg-rose-500/20 text-rose-300'
                      }`}
                    >
                      Recommended
                    </span>
                  )}
                </button>
              </div>
            </div>
          </div>
        </div>

        {/* Key Favorites Startlist */}
        <div className="rounded-2xl bg-[#0e1522] border border-slate-800 p-5 space-y-3">
          <div className="flex items-center gap-2">
            <Shield className="w-5 h-5 text-sky-400" />
            <h2 className="font-display text-2xl font-bold text-white">STARTLIST FAVORITES</h2>
          </div>

          <div className="space-y-2">
            {favorites.map((r) => {
              const t = getTeamById(r.teamId);
              const keyStat =
                stage.format === 'tt'
                  ? r.ratings.tt
                  : stage.biome === 'alpine'
                  ? r.ratings.mountain
                  : stage.biome === 'hills'
                  ? r.ratings.hills
                  : r.ratings.sprint;
              return (
                <div
                  key={r.id}
                  className="p-3 rounded-xl bg-slate-950 border border-slate-800/80 flex items-center justify-between gap-2"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span
                      className="w-2.5 h-7 rounded-full shrink-0"
                      style={{ backgroundColor: t.kit.primary }}
                    />
                    <div className="min-w-0">
                      <div className="text-sm font-semibold text-white truncate">{r.name}</div>
                      <div className="text-[11px] text-slate-400 truncate">
                        {t.shortName} · {r.weightKg} kg
                      </div>
                    </div>
                  </div>
                  <div className="text-right shrink-0">
                    <div className="font-mono text-sm font-bold text-yellow-400">{keyStat}</div>
                    <div className="text-[10px] text-slate-500 uppercase">
                      {stage.format === 'tt' ? 'TT' : stage.biome === 'alpine' ? 'MTN' : stage.biome === 'hills' ? 'HLL' : 'SPR'}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
};
