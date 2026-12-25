import React, { useMemo, useState } from 'react';
import { ArrowLeft, Play } from 'lucide-react';
import { CareerState, DistanceScale, StageDefinition, TeamTier } from '../types/game';
import { getDistanceScaleFactor, STAGES } from '../data/stages';
import { StageWeather, WEATHER_LABEL } from '../data/weather';
import { estimateMinutes, getCourse } from '../engine/courseInsight';
import { formatTierLabel } from '../utils/format';
import { CourseProfile } from './CourseProfile';
import { cx, Page, Panel } from './ui';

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
  { id: 'quick', label: 'Quick' },
  { id: 'standard', label: 'Standard' },
  { id: 'extended', label: 'Extended' },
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

interface QuickRaceViewProps {
  career: CareerState;
  onBack: () => void;
  onStartQuickRace: (stage: StageDefinition, scale: DistanceScale, weatherOverride?: StageWeather) => void;
}

/** Pick any of the 12 stages, field tier, distance, and weather for a standalone exhibition race (.FIT recorded, career untouched). */
export const QuickRaceView: React.FC<QuickRaceViewProps> = ({ career, onBack, onStartQuickRace }) => {
  const [filter, setFilter] = useState<TerrainFilter>('all');
  const [selectedId, setSelectedId] = useState<string>(STAGES[0].id);
  const [tier, setTier] = useState<TeamTier>(career.contract ? career.seasonTier : 'continental');
  const [scale, setScale] = useState<DistanceScale>(career.distanceScale);
  const [weather, setWeather] = useState<StageWeather | 'auto'>('auto');

  const visibleStages = useMemo(() => STAGES.filter((s) => matchesFilter(s, filter)), [filter]);
  const selected = useMemo(
    () => STAGES.find((s) => s.id === selectedId) ?? STAGES[0],
    [selectedId]
  );
  const configuredStage = useMemo<StageDefinition>(() => ({ ...selected, tier }), [selected, tier]);
  const factor = getDistanceScaleFactor(scale);
  const course = useMemo(() => getCourse(configuredStage, factor), [configuredStage, factor]);
  const mins = useMemo(() => estimateMinutes(configuredStage, scale, career), [configuredStage, scale, career]);

  const handleLaunch = () => {
    onStartQuickRace(configuredStage, scale, weather === 'auto' ? undefined : weather);
  };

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
            Ride any of the 12 courses immediately. Raw power and .FIT telemetry are saved; career standings stay untouched.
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
              'min-h-11 px-4 rounded-md border-2 font-semibold',
              filter === f.id ? 'bg-hi text-print border-hi' : 'bg-panel border-rule text-mid hover:text-hi'
            )}
          >
            {f.label}
          </button>
        ))}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-[1.15fr_1fr] gap-5 items-start">
        {/* Stage list */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          {visibleStages.map((s) => {
            const active = s.id === selected.id;
            return (
              <button
                key={s.id}
                type="button"
                aria-pressed={active}
                onClick={() => setSelectedId(s.id)}
                className={cx(
                  'rounded-md border-2 px-4 py-3.5 text-left transition',
                  active ? 'bg-raised border-maillot' : 'bg-panel border-rule/70 hover:border-mid'
                )}
              >
                <div className="flex items-center justify-between gap-2 text-[12px] font-mono uppercase text-mid">
                  <span>{s.format === 'tt' ? 'Time Trial' : s.biome}</span>
                  <span>{formatTierLabel(s.tier)}</span>
                </div>
                <div className="font-display text-title font-bold leading-tight mt-1">{s.name}</div>
                <div className="text-meta text-mid mt-1 truncate">{s.region}</div>
                <div className="text-meta font-mono tabular-nums mt-2 text-hi">
                  {(s.baseDistanceKm * factor).toFixed(1)} km · {Math.round(s.elevationGainM * factor)} m climbing
                </div>
              </button>
            );
          })}
        </div>

        {/* Configuration & Launch */}
        <Panel className="space-y-5 lg:sticky lg:top-20">
          <div className="paper on-paper px-5 py-4">
            <div className="flex flex-wrap items-center justify-between gap-2 text-meta font-semibold text-print-mid">
              <span>{selected.region}</span>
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
          </div>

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
                    'min-h-11 px-2 rounded border-2 font-semibold text-meta',
                    tier === t.id ? 'bg-hi text-print border-hi' : 'border-rule hover:border-mid'
                  )}
                >
                  {t.label}
                </button>
              ))}
            </div>
          </fieldset>

          <fieldset>
            <legend className="font-semibold mb-2">Distance</legend>
            <div className="grid grid-cols-3 gap-2">
              {SCALES.map((sc) => (
                <button
                  key={sc.id}
                  type="button"
                  aria-pressed={scale === sc.id}
                  onClick={() => setScale(sc.id)}
                  className={cx(
                    'min-h-11 px-2 rounded border-2 font-semibold text-meta',
                    scale === sc.id ? 'bg-hi text-print border-hi' : 'border-rule hover:border-mid'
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
                    'min-h-10 px-3 rounded border-2 font-semibold text-meta',
                    weather === w.id ? 'bg-hi text-print border-hi' : 'border-rule hover:border-mid'
                  )}
                >
                  {w.label}
                </button>
              ))}
            </div>
          </fieldset>

          <button type="button" onClick={handleLaunch} className="btn btn-primary w-full !min-h-16">
            <Play className="w-5 h-5 fill-current" aria-hidden /> Start Quick Race
          </button>
        </Panel>
      </div>
    </Page>
  );
};
