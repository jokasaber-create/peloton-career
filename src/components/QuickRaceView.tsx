import React, { useMemo, useState } from 'react';
import { AlertTriangle, ArrowLeft, Play } from 'lucide-react';
import { CareerState, DistanceScale, StageDefinition, TeamTier } from '../types/game';
import { getEquipmentById } from '../data/equipmentAndSkills';
import { DISTANCE_SCALE_META, getDistanceScaleFactor, LANDSCAPE_LABEL, STAGES } from '../data/stages';
import { getRiderById } from '../data/teamsAndRiders';
import { StageWeather, WEATHER_LABEL } from '../data/weather';
import { compareSetups, estimateMinutes, getCourse } from '../engine/courseInsight';
import { formatTierLabel } from '../utils/format';
import { CourseProfile } from './CourseProfile';
import { cx, Page, Panel, useEnterKey, useEscapeKey } from './ui';

type TerrainFilter = 'all' | 'flat' | 'hills' | 'alpine' | 'tt';

const FILTERS: ReadonlyArray<{ id: TerrainFilter; label: string }> = [
  { id: 'all', label: 'All stages' },
  { id: 'flat', label: 'Flat & Cobbles' },
  { id: 'hills', label: 'Hills' },
  { id: 'alpine', label: 'Alpine' },
  { id: 'tt', label: 'Time Trial' },
];

const TIERS: ReadonlyArray<{ id: TeamTier; label: string }> = [
  { id: 'continental', label: 'Continental' },
  { id: 'proteam', label: 'ProTeam' },
  { id: 'worldtour', label: 'WorldTour' },
];

const SCALES: ReadonlyArray<{ id: DistanceScale; label: string }> = [
  { id: 'short', label: `Short (${DISTANCE_SCALE_META.short.rangeLabel})` },
  { id: 'long', label: `Long (${DISTANCE_SCALE_META.long.rangeLabel})` },
];

const WEATHER_OPTIONS: ReadonlyArray<{ id: StageWeather | 'auto'; label: string }> = [
  { id: 'auto', label: 'Auto' },
  { id: 'sunny', label: 'Sunny' },
  { id: 'golden', label: 'Golden' },
  { id: 'overcast', label: 'Overcast' },
  { id: 'rain', label: 'Rain' },
];

function matchesFilter(stage: StageDefinition, filter: TerrainFilter): boolean {
  if (filter === 'all') return true;
  if (filter === 'tt') return stage.format === 'tt';
  if (stage.format === 'tt') return false;
  if (filter === 'flat') return stage.biome === 'coastal' || stage.biome === 'boulevard';
  return stage.biome === filter;
}

function buildSparklinePath(stage: StageDefinition): { line: string; area: string } {
  const pts = getCourse(stage, 1).points;
  const elevs = pts.map((p) => p.elevM);
  const minE = Math.min(...elevs);
  const span = Math.max(40, Math.max(...elevs) - minE);
  const step = Math.max(1, Math.floor((pts.length - 1) / 36));
  const sampled: { x: number; y: number }[] = [];
  for (let i = 0; i < pts.length; i += step) {
    const p = pts[i];
    const x = (i / Math.max(1, pts.length - 1)) * 120;
    const y = 24 - ((p.elevM - minE) / span) * 20;
    sampled.push({ x, y });
  }
  const last = pts[pts.length - 1];
  if (sampled[sampled.length - 1].x < 119.5) {
    sampled.push({ x: 120, y: 24 - ((last.elevM - minE) / span) * 20 });
  }
  const line = sampled.map((p, i) => `${i === 0 ? 'M' : 'L'}${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ');
  const area = `${line} L120,26 L0,26 Z`;
  return { line, area };
}

interface QuickRaceViewProps {
  career: CareerState;
  onBack: () => void;
  onSwitchPreset?: (preset: 'aero' | 'climbing') => void;
  onStartQuickRace: (stage: StageDefinition, scale: DistanceScale, weatherOverride?: StageWeather) => void;
}

/** Pick any stage, field tier, distance, bike setup, and weather for a standalone exhibition race (.FIT recorded, career untouched). */
export const QuickRaceView: React.FC<QuickRaceViewProps> = ({ career, onBack, onSwitchPreset, onStartQuickRace }) => {
  const [filter, setFilter] = useState<TerrainFilter>('all');
  const [selectedId, setSelectedId] = useState<string>(STAGES[0].id);
  const [tier, setTier] = useState<TeamTier>(career.contract ? career.seasonTier : 'continental');
  const [scale, setScale] = useState<DistanceScale>(career.distanceScale);
  const [weather, setWeather] = useState<StageWeather | 'auto'>('auto');

  const sparklines = useMemo(
    () => Object.fromEntries(STAGES.map((s) => [s.id, buildSparklinePath(s)])),
    []
  );
  const filterCounts = useMemo<Record<TerrainFilter, number>>(
    () => ({
      all: STAGES.length,
      flat: STAGES.filter((s) => matchesFilter(s, 'flat')).length,
      hills: STAGES.filter((s) => matchesFilter(s, 'hills')).length,
      alpine: STAGES.filter((s) => matchesFilter(s, 'alpine')).length,
      tt: STAGES.filter((s) => matchesFilter(s, 'tt')).length,
    }),
    []
  );
  const visibleStages = useMemo(() => STAGES.filter((s) => matchesFilter(s, filter)), [filter]);
  const selected = useMemo(
    () => STAGES.find((s) => s.id === selectedId) ?? STAGES[0],
    [selectedId]
  );
  const configuredStage = useMemo<StageDefinition>(() => ({ ...selected, tier }), [selected, tier]);
  const factor = getDistanceScaleFactor(scale);
  const course = useMemo(() => getCourse(configuredStage, factor), [configuredStage, factor]);
  const mins = useMemo(() => estimateMinutes(configuredStage, scale, career), [configuredStage, scale, career]);
  const setups = useMemo(() => compareSetups(configuredStage, factor, career), [configuredStage, factor, career]);
  const wrongSetup = setups.faster !== 'same' && setups.faster !== career.activePreset;
  const rivals = useMemo(
    () =>
      selected.featuredRivals
        .map((id) => getRiderById(id))
        .filter((r): r is NonNullable<typeof r> => Boolean(r))
        .slice(0, 3),
    [selected.featuredRivals]
  );

  const handleLaunch = () => {
    onStartQuickRace(configuredStage, scale, weather === 'auto' ? undefined : weather);
  };

  useEnterKey(handleLaunch);
  useEscapeKey(onBack);

  return (
    <Page>
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <button
            type="button"
            onClick={onBack}
            className="inline-flex items-center gap-2 font-semibold min-h-10 -my-1 hover:underline underline-offset-4 text-mid hover:text-hi"
          >
            <ArrowLeft className="w-4 h-4" aria-hidden /> Back
          </button>
          <h1 className="font-display text-hero font-extrabold mt-1">Quick Race</h1>
          <p className="text-lead text-mid mt-1 max-w-[65ch]">
            Ride any of the {STAGES.length} courses immediately. Raw power and .FIT telemetry are saved; career standings stay untouched.
          </p>
        </div>
      </div>

      <div role="group" aria-label="Filter stages by terrain" className="flex flex-wrap gap-2">
        {FILTERS.map((f) => (
          <button
            key={f.id}
            type="button"
            aria-pressed={filter === f.id}
            onClick={() => setFilter(f.id)}
            className={cx(
              'min-h-11 px-4 rounded-lg border-2 font-semibold cursor-pointer transition-colors',
              filter === f.id ? 'bg-hi text-print border-hi' : 'bg-card border-rule/70 text-mid hover:text-hi hover:border-mid'
            )}
          >
            {f.label} <span className="font-mono text-[13px] opacity-75">({filterCounts[f.id]})</span>
          </button>
        ))}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-[1.15fr_1fr] gap-5 items-start">
        {/* Stage list */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          {visibleStages.map((s) => {
            const active = s.id === selected.id;
            const spark = sparklines[s.id];
            return (
              <button
                key={s.id}
                type="button"
                aria-pressed={active}
                onClick={() => setSelectedId(s.id)}
                className={cx(
                  'rounded-xl border-2 px-4 py-3.5 text-left transition-colors cursor-pointer flex flex-col gap-2',
                  active ? 'bg-card-hover border-maillot' : 'bg-card border-rule/60 hover:border-mid'
                )}
              >
                <div className="flex items-center justify-between gap-2 text-[13.5px] font-mono uppercase text-mid">
                  <span className="truncate">{s.format === 'tt' ? 'Time Trial' : s.biome}</span>
                  <span>{formatTierLabel(s.tier)}</span>
                </div>
                <div>
                  <div className="font-display text-title font-bold leading-tight text-hi">{s.name}</div>
                  <div className="flex items-center gap-2 mt-0.5 min-w-0">
                    <span className="text-[14px] text-mid truncate">{s.region}</span>
                    {s.landscape && (
                      <span className="shrink-0 px-1.5 py-0.5 rounded border border-rule/70 bg-well text-[11px] font-semibold uppercase tracking-wide text-hi">
                        {LANDSCAPE_LABEL[s.landscape]}
                      </span>
                    )}
                  </div>
                </div>
                <svg viewBox="0 0 120 26" className="w-full h-7 block" aria-hidden preserveAspectRatio="none">
                  <path d={spark.area} fill={active ? 'rgba(255, 210, 26, 0.22)' : 'rgba(183, 205, 209, 0.14)'} />
                  <path d={spark.line} fill="none" stroke={active ? '#ffd21a' : '#b7cdd1'} strokeWidth="1.75" strokeLinejoin="round" />
                </svg>
                <div className="text-meta font-mono tabular-nums text-hi mt-auto">
                  {(s.baseDistanceKm * factor).toFixed(1)} km · {Math.round(s.elevationGainM * factor)} m climbing
                </div>
              </button>
            );
          })}
        </div>

        {/* Sticky preview paper + un-nested controls panel */}
        <div className="lg:sticky lg:top-20 space-y-4">
          <div className="paper on-paper px-5 py-4">
            <div className="flex flex-wrap items-center justify-between gap-2 text-meta font-semibold text-print-mid">
              <span>
                {selected.region}
                {selected.landscape ? ` · ${LANDSCAPE_LABEL[selected.landscape]}` : ''}
              </span>
              <span>{weather === 'auto' ? 'Auto weather' : WEATHER_LABEL[weather]}</span>
            </div>
            <h2 className="font-display text-head font-extrabold leading-tight mt-0.5">{selected.name}</h2>
            <div className="mt-3">
              <CourseProfile stage={configuredStage} course={course} height={116} />
            </div>
            <dl className="mt-3 pt-3 border-t-2 border-print grid grid-cols-3 gap-3 tabular-nums">
              <div>
                <dt className="text-meta text-print-mid">Distance</dt>
                <dd className="font-display text-title font-bold">{(selected.baseDistanceKm * factor).toFixed(1)} km</dd>
              </div>
              <div>
                <dt className="text-meta text-print-mid">Climbing</dt>
                <dd className="font-display text-title font-bold">{Math.round(selected.elevationGainM * factor)} m</dd>
              </div>
              <div>
                <dt className="text-meta text-print-mid">Time for you</dt>
                <dd className="font-display text-title font-bold">{mins.low}–{mins.high} min</dd>
              </div>
            </dl>
            {rivals.length > 0 && (
              <div className="mt-3 pt-2.5 border-t border-print/20 flex flex-wrap items-center gap-1.5">
                <span className="text-[13px] font-semibold text-print-mid mr-1">Featured rivals:</span>
                {rivals.map((r) => (
                  <span key={r.id} className="px-2 py-0.5 rounded bg-print/10 border border-print/15 text-[13px] font-semibold text-print">
                    {r.name}
                  </span>
                ))}
              </div>
            )}
          </div>

          <Panel className="space-y-4">
            <fieldset>
              <legend className="font-semibold mb-2">Field strength</legend>
              <div className="grid grid-cols-3 gap-2">
                {TIERS.map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    aria-pressed={tier === t.id}
                    onClick={() => setTier(t.id)}
                    className={cx(
                      'min-h-11 px-2 rounded-lg border-2 font-semibold text-meta cursor-pointer transition-colors',
                      tier === t.id ? 'bg-hi text-print border-hi' : 'bg-well border-rule text-mid hover:text-hi hover:border-mid'
                    )}
                  >
                    {t.label}
                  </button>
                ))}
              </div>
            </fieldset>

            {onSwitchPreset && (
              <fieldset>
                <legend className="font-semibold mb-2 flex items-center justify-between gap-2 w-full">
                  <span>Bike setup</span>
                  <span className="text-[13px] font-normal text-mid">
                    {setups.faster === 'same'
                      ? 'Both setups closely matched'
                      : `${setups.faster === 'aero' ? 'Aero' : 'Climbing'} ~${Math.max(1, setups.seconds)} s faster`}
                  </span>
                </legend>
                {wrongSetup && (
                  <div className="mb-2 flex items-center gap-2 rounded-md border border-warn/60 bg-warn/15 px-2.5 py-1.5 text-[13px] font-semibold text-warn" role="status">
                    <AlertTriangle className="w-4 h-4 shrink-0" aria-hidden />
                    <span>Switch to {setups.faster === 'aero' ? 'Aero' : 'Climbing'} for ~{Math.max(1, setups.seconds)} s here.</span>
                  </div>
                )}
                <div className="grid grid-cols-2 gap-2">
                  {(['aero', 'climbing'] as const).map((preset) => {
                    const active = career.activePreset === preset;
                    const parts = preset === 'aero' ? career.aeroPreset : career.climbingPreset;
                    return (
                      <button
                        key={preset}
                        type="button"
                        aria-pressed={active}
                        onClick={() => onSwitchPreset(preset)}
                        className={cx(
                          'min-h-11 px-3 py-1.5 rounded-lg border-2 text-left cursor-pointer transition-colors',
                          active ? 'bg-hi text-print border-hi' : 'bg-well border-rule text-mid hover:text-hi hover:border-mid'
                        )}
                      >
                        <span className="block font-semibold text-meta leading-tight">{preset === 'aero' ? 'Aero' : 'Climbing'}</span>
                        <span className={cx('block text-[12.5px] truncate', active ? 'text-print-mid' : 'text-mid')}>
                          {getEquipmentById(parts.wheels).name}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </fieldset>
            )}

            <fieldset>
              <legend className="font-semibold mb-2">Distance</legend>
              <div className="grid grid-cols-2 gap-2">
                {SCALES.map((sc) => (
                  <button
                    key={sc.id}
                    type="button"
                    aria-pressed={scale === sc.id}
                    onClick={() => setScale(sc.id)}
                    className={cx(
                      'min-h-11 px-3 rounded-lg border-2 font-semibold text-meta cursor-pointer transition-colors',
                      scale === sc.id ? 'bg-hi text-print border-hi' : 'bg-well border-rule text-mid hover:text-hi hover:border-mid'
                    )}
                  >
                    {sc.label}
                  </button>
                ))}
              </div>
            </fieldset>

            <fieldset>
              <legend className="font-semibold mb-2">Weather</legend>
              <div className="flex flex-wrap gap-2">
                {WEATHER_OPTIONS.map((w) => (
                  <button
                    key={w.id}
                    type="button"
                    aria-pressed={weather === w.id}
                    onClick={() => setWeather(w.id)}
                    className={cx(
                      'min-h-10 px-3 rounded-lg border-2 font-semibold text-meta cursor-pointer transition-colors',
                      weather === w.id ? 'bg-hi text-print border-hi' : 'bg-well border-rule text-mid hover:text-hi hover:border-mid'
                    )}
                  >
                    {w.label}
                  </button>
                ))}
              </div>
            </fieldset>

            <button type="button" onClick={handleLaunch} className="btn btn-primary btn-hero w-full">
              <Play className="w-5 h-5 fill-current" aria-hidden /> Start Quick Race
            </button>
          </Panel>
        </div>
      </div>
    </Page>
  );
};
