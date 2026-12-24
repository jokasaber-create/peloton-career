import React, { useMemo } from 'react';
import { ArrowLeft } from 'lucide-react';
import { CareerState, DistanceScale, StageDefinition } from '../types/game';
import { getDistanceScaleFactor } from '../data/stages';
import { getEquipmentById } from '../data/equipmentAndSkills';
import { getRiderById, getTeamById } from '../data/teamsAndRiders';
import { getTourJerseyForRider, selectStartListEntries } from '../engine/pelotonAI';
import { formatFormEffect, formEffectPct } from '../engine/condition';
import { compareSetups, estimateMinutes, getCourse, getRaceKind, planRider, RACE_KIND_TEXT, racePlan } from '../engine/courseInsight';
import { objectiveReward, racePrep } from '../engine/career';
import { bigFiveLine } from '../engine/trophies';
import { raceMemory } from '../engine/raceMemory';
import { RECON_TEXT } from '../engine/racePlot';
import { planStageObjectives } from '../engine/objectives';
import { seasonLeaderId } from '../engine/seasonGoals';
import { raceStakes } from '../engine/stakes';
import { sprintGoDistanceM, TYPICAL_RUN_IN_MS } from '../engine/sprintCoach';
import { formatSurname, formatTierLabel } from '../utils/format';
import { CourseProfile } from './CourseProfile';
import { getStageWeather, WEATHER_LABEL } from '../data/weather';
import { cx, formatEuro, Page, Panel, Stakes, TeamBadge, Tip, useEnterKey } from './ui';

interface BriefingViewProps {
  stage: StageDefinition;
  career: CareerState;
  trainerName: string | null;
  onOpenTrainer: () => void;
  onChangeScale: (scale: DistanceScale) => void;
  onSwitchPreset: (preset: 'aero' | 'climbing') => void;
  onBack: () => void;
  onStartRace: () => void;
}

const DISTANCES: { key: DistanceScale; label: string }[] = [
  { key: 'quick', label: 'Quick' },
  { key: 'standard', label: 'Standard' },
  { key: 'extended', label: 'Extended' },
];

/** For riders without a trainer. The same keys as in the race. */
const KEYS: [string[], string][] = [
  [['W', 'S'], 'power'],
  [['Space'], 'sprint'],
  [['A', 'D'], 'steer'],
  [['P'], 'pause'],
];

export const BriefingView: React.FC<BriefingViewProps> = ({
  stage,
  career,
  trainerName,
  onOpenTrainer,
  onChangeScale,
  onSwitchPreset,
  onBack,
  onStartRace,
}) => {
  useEnterKey(onStartRace);
  const scaleFactor = getDistanceScaleFactor(career.distanceScale);
  const { course, kind, plan } = useMemo(() => {
    const c = getCourse(stage, scaleFactor);
    const k = getRaceKind(stage, c);
    // Rounded to what a rider can judge on the road
    const goM = k === 'bunch_sprint' || k === 'crosswind' ? Math.round(sprintGoDistanceM(TYPICAL_RUN_IN_MS, c.finalKmGradePct) / 10) * 10 : null;
    return { course: c, kind: k, plan: racePlan(stage, c, planRider(career), goM) };
  }, [stage, scaleFactor, career.calibration, career.equipped]);
  const objectives = useMemo(() => planStageObjectives(stage, career), [stage, career.role, career.teamId, career.distanceScale]);
  const starters = useMemo(() => selectStartListEntries(stage, career.teamId, career.protege), [stage, career.teamId, career.protege]);
  const setups = useMemo(() => compareSetups(stage, scaleFactor, career), [stage, scaleFactor, career]);

  const favourites = stage.featuredRivals
    .filter((id) => starters.some((s) => s.rider.id === id))
    .map((id) => getRiderById(id)!)
    .filter((r) => r.teamId !== career.teamId);
  const rivalStarts = career.rival && starters.some((s) => s.rider.id === career.rival!.riderId) ? career.rival : null;
  const stakes = raceStakes(career, stage);
  const leaderId = seasonLeaderId(career);
  const inJersey =
    !leaderId || getTourJerseyForRider(leaderId, career) !== 'leader' ? null
      : leaderId === 'player' ? 'You start in the leader’s jersey.'
      : starters.some((s) => s.rider.id === leaderId) ? `${formatSurname(starters.find((s) => s.rider.id === leaderId)!.rider.name)} starts in the leader’s jersey.`
      : null;
  const bigFive = bigFiveLine(career, stage);
  const memory = raceMemory(career, stage.name);
  const plot = racePrep(career, stage.id).plot;
  const reconText = plot && RECON_TEXT[plot];
  const kindText = RACE_KIND_TEXT[kind];
  const wrongSetup = setups.faster !== 'same' && setups.faster !== career.activePreset;

  return (
    <Page>
      <button type="button" onClick={onBack} className="inline-flex items-center gap-2 font-semibold min-h-11 -my-2 hover:underline underline-offset-4">
        <ArrowLeft className="w-5 h-5" aria-hidden /> Back to the season
      </button>

      <section className="paper on-paper px-6 sm:px-8 py-6">
        <div className="flex flex-wrap items-start justify-between gap-x-8 gap-y-4">
          <div className="flex-1 min-w-80">
            <p className="font-semibold text-print-mid">{formatTierLabel(stage.tier)}, {stage.region}. {WEATHER_LABEL[getStageWeather(stage, career.seasonNumber)]}.</p>
            <h1 className="font-display text-hero font-extrabold mt-1">{stage.name}</h1>
            <p className="text-lead mt-2 max-w-[70ch]"><b>{kindText.label}.</b> {kindText.summary}</p>
            {bigFive && <p className="mt-2 max-w-[70ch] font-semibold">{bigFive}</p>}
            {memory && <p className="mt-2 max-w-[70ch]">{memory}</p>}
            {reconText && <p className="mt-2 max-w-[70ch]"><b>We drove the course.</b> {reconText}</p>}
            {inJersey && <p className="mt-2 max-w-[70ch]">{inJersey}</p>}
            {stakes && <Stakes text={stakes} />}
          </div>
          <div className="w-full sm:w-72">
            <button type="button" onClick={onStartRace} className="btn btn-primary w-full !min-h-18 !text-head border-2 border-print">
              Start race
            </button>
            <p className="text-meta text-print-mid mt-2">
              {trainerName ? (
                <>Riding with {trainerName}.</>
              ) : (
                <>
                  No trainer connected, so you ride with the keyboard.{' '}
                  <button type="button" className="font-semibold text-print underline underline-offset-2" onClick={onOpenTrainer}>
                    Connect a trainer
                  </button>
                </>
              )}
            </p>
            {!trainerName && (
              <ul aria-label="Keyboard controls" className="mt-2.5 grid grid-cols-2 gap-x-4 gap-y-1.5 text-meta">
                {KEYS.map(([keys, what]) => (
                  <li key={what} className="flex items-center gap-1.5">
                    {keys.map((k) => (
                      <kbd key={k} className="font-menu min-w-7 px-1.5 rounded border-2 border-b-4 border-print font-semibold text-center">{k}</kbd>
                    ))}
                    <span className="text-print-mid">{what}</span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>

        <div className="mt-4">
          <CourseProfile stage={stage} course={course} height={232} detailed />
        </div>

        <fieldset className="mt-5 pt-4 border-t-2 border-print">
          <legend className="sr-only">Race distance</legend>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            {DISTANCES.map(({ key, label }) => {
              const m = estimateMinutes(stage, key, career);
              const active = career.distanceScale === key;
              return (
                <button
                  key={key}
                  type="button"
                  aria-pressed={active}
                  onClick={() => onChangeScale(key)}
                  className={cx(
                    'text-left rounded px-4 py-2.5 border-2 border-print',
                    active ? 'bg-print text-paper' : 'hover:bg-paper-2'
                  )}
                >
                  <span className="font-display text-title font-bold block">{label}</span>
                  <span className={active ? 'text-paper' : 'text-print-mid'}>
                    {(stage.baseDistanceKm * getDistanceScaleFactor(key)).toFixed(1)} km, {m.low} to {m.high} min
                  </span>
                </button>
              );
            })}
          </div>
          <p className="text-meta text-print-mid mt-2">
            Times are worked out from your FTP of {career.calibration.ftp} W and this course. Every distance pays the same.
          </p>
        </fieldset>
      </section>

      {!career.seenTips.includes('radio') && stage.format !== 'tt' && (
        <Tip title="You can call your team on the radio">
          <p>
            During the race, press <b className="text-hi">1</b> to sit in the bunch, <b className="text-hi">2</b> to have teammates chase a
            breakaway, <b className="text-hi">3</b> to have them lead you out for the sprint, and <b className="text-hi">4</b> to send one of them on the attack. For a first race, stay on 1 and keep close to a wheel.
          </p>
        </Tip>
      )}

      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5 items-start">
        <Panel title="Your plan">
          <ol className="space-y-4">
            {plan.map((p, i) => (
              <li key={p.when} className="flex gap-3.5">
                <span className="font-display text-head font-extrabold leading-none text-mid w-6">{i + 1}</span>
                <span>
                  <span className="block font-semibold">{p.when}</span>
                  <span className="text-mid">{p.what}</span>
                </span>
              </li>
            ))}
          </ol>
        </Panel>

        <Panel title="What the coach wants">
          <ul className="space-y-4">
            {objectives.map((o) => (
              <li key={o.id}>
                <div className="flex items-baseline justify-between gap-3">
                  <span className="font-display text-lead font-bold">{o.title}</span>
                  <span className="text-meta text-mid shrink-0">{o.kind === 'primary' ? 'Main' : 'Bonus'}</span>
                </div>
                <p className="text-mid">{o.description}</p>
                <p className="text-meta mt-0.5">
                  {formatEuro(objectiveReward(o).cash)}, {objectiveReward(o).sp} skill points, {objectiveReward(o).rep} reputation
                </p>
              </li>
            ))}
          </ul>
        </Panel>

        <Panel title="Your bike" className="md:col-span-2 xl:col-span-1">
          <p className={wrongSetup ? 'text-warn font-semibold' : 'text-mid'}>
            {setups.faster === 'same'
              ? 'Both setups are equally fast here. New parts in the garage will make them differ.'
              : `The ${setups.faster} setup is about ${setups.seconds < 1 ? 1 : setups.seconds} s faster on this course.`}
          </p>
          <div className="grid grid-cols-2 gap-3 mt-3">
            {(['aero', 'climbing'] as const).map((preset) => {
              const active = career.activePreset === preset;
              const parts = preset === 'aero' ? career.aeroPreset : career.climbingPreset;
              return (
                <button
                  key={preset}
                  type="button"
                  aria-pressed={active}
                  onClick={() => onSwitchPreset(preset)}
                  className={cx('rounded border-2 px-3.5 py-2.5 text-left', active ? 'border-hi bg-raised' : 'border-rule hover:border-mid')}
                >
                  <span className="font-display text-lead font-bold block">{preset === 'aero' ? 'Aero setup' : 'Climbing setup'}</span>
                  <span className="text-meta text-mid block">{getEquipmentById(parts.wheels).name}</span>
                  <span className="text-meta font-semibold">{active ? 'On the bike' : 'Switch to this'}</span>
                </button>
              );
            })}
          </div>
          <p className="text-meta text-mid mt-3">
            Form {Math.round(career.fitness)}. {formatFormEffect(formEffectPct(career.fitness))}.
          </p>
        </Panel>
      </div>

      <Panel title="Riders to watch" aside={`${starters.length + 1} at the start`}>
        <ul className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-x-8 gap-y-3">
          {(() => {
            const rivalRider = rivalStarts ? getRiderById(rivalStarts.riderId) : undefined;
            const watchList = [
              ...(rivalRider && !favourites.some((f) => f.id === rivalRider.id) ? [rivalRider] : []),
              ...favourites,
            ];
            const roleTag = (role: (typeof watchList)[number]['role']) =>
              role === 'climber' ? 'CLM'
                : role === 'sprinter' ? 'SPR'
                : role === 'puncheur' ? 'PUN'
                : role === 'tt_specialist' ? 'TT'
                : role === 'domestique' ? 'DOM'
                : role === 'breakaway' ? 'BRK'
                : role === 'leader' ? 'GC'
                : 'ROU';
            const courseStats = (r: (typeof watchList)[number]) => {
              if (stage.format === 'tt') return `TT ${r.ratings.tt} · FLT ${r.ratings.flat}`;
              if (stage.biome === 'alpine' || stage.biome === 'hills') return `MTN ${r.ratings.mountain} · HIL ${r.ratings.hills}`;
              if (stage.biome === 'boulevard') return `SPR ${r.ratings.sprint} · FLT ${r.ratings.flat}`;
              return `COB ${r.ratings.cobbles} · FLT ${r.ratings.flat}`;
            };
            return watchList.map((r) => {
              const t = getTeamById(r.teamId);
              return (
                <li key={r.id} className="flex items-center gap-3">
                  <TeamBadge team={t} />
                  <span className="min-w-0 flex-1">
                    <span className="flex items-center gap-1.5 min-w-0">
                      <span className="font-semibold truncate">{r.name}</span>
                      {r.isStar && <span className="text-hi text-[11px] leading-none shrink-0" title="Key rider">★</span>}
                      <span className="text-[10px] font-mono font-bold px-1.5 py-0.5 rounded bg-raised text-mid shrink-0">
                        {roleTag(r.role)}
                      </span>
                    </span>
                    <span className="block text-meta text-mid truncate tabular-nums">
                      {rivalStarts?.riderId === r.id ? `Your rival, ${rivalStarts.wins}–${rivalStarts.losses} so far` : t.shortName}
                      {' · '}
                      {courseStats(r)}
                    </span>
                  </span>
                </li>
              );
            });
          })()}
        </ul>
      </Panel>
    </Page>
  );
};
