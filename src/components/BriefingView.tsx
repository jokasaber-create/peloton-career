import React, { useMemo } from 'react';
import { AlertTriangle, ArrowLeft } from 'lucide-react';
import { CareerState, ProRider, StageDefinition } from '../types/game';
import { getDistanceScaleFactor, getStageHazards } from '../data/stages';
import { getEquipmentById } from '../data/equipmentAndSkills';
import { getRiderById, getTeamById } from '../data/teamsAndRiders';
import { getTourJerseyForRider, selectStartListEntries } from '../engine/startList';
import { formatFormEffect, formEffectPct } from '../engine/condition';
import { compareSetups, estimateMinutes, getCourse, getRaceKind, planRider, RACE_KIND_TEXT, racePlan, raceSummary } from '../engine/courseInsight';
import { objectiveReward, racePrep } from '../engine/career';
import { bigFiveLine } from '../engine/trophies';
import { defendingChampion, editionMemory } from '../engine/champion';
import { RECON_TEXT } from '../engine/racePlot';
import { planStageObjectives } from '../engine/objectives';
import { seasonLeaderId } from '../engine/seasonGoals';
import { eventInRace } from '../engine/seasonEvents';
import { duelLine } from '../engine/rival';
import { raceStakes } from '../engine/stakes';
import { sprintGoDistanceM, TYPICAL_RUN_IN_MS } from '../engine/sprintCoach';
import { formatRole, formatSurname, formatTierLabel } from '../utils/format';
import { CourseProfile } from './CourseProfile';
import { CrewPlan } from './CrewPanel';
import { getStageWeather, WEATHER_LABEL } from '../data/weather';
import { BikeButtonHint } from './bikeButtons';
import { cx, formatEuro, Page, Panel, TeamBadge, Tip, useEnterKey, useEscapeKey } from './ui';

/** Steeper than this over the last kilometre, and a lead-out is worth little. */
const UPHILL_FINISH_PCT = 2.5;

interface BriefingViewProps {
  stage: StageDefinition;
  career: CareerState;
  trainerName: string | null;
  onOpenTrainer: () => void;
  onSwitchPreset: (preset: 'aero' | 'climbing') => void;
  onBack: () => void;
  onStartRace: () => void;
}

/** For riders without a trainer. The same keys as in the race. */
const KEYS: [string[], string][] = [
  [['↑', '↓'], 'power'],
  [['Space'], 'sprint'],
  [['A', 'D'], 'steer'],
  [['P'], 'pause'],
];

function rivalStatBadges(stage: StageDefinition, r: ProRider): [string, number][] {
  const g = r.ratings;
  if (stage.format === 'tt') return [['TT', g.tt], ['FLT', g.flat]];
  if (stage.biome === 'alpine' || stage.biome === 'hills') return [['MTN', g.mountain], ['HLL', g.hills]];
  if (stage.biome === 'boulevard') return [['SPR', g.sprint], ['FLT', g.flat]];
  return [getStageHazards(stage).hasPave ? ['COB', g.cobbles] : ['SPR', g.sprint], ['FLT', g.flat]];
}

export const BriefingView: React.FC<BriefingViewProps> = ({
  stage,
  career,
  trainerName,
  onOpenTrainer,
  onSwitchPreset,
  onBack,
  onStartRace,
}) => {
  useEnterKey(onStartRace);
  useEscapeKey(onBack);
  const scaleFactor = getDistanceScaleFactor(career.distanceScale);
  const objectives = useMemo(() => planStageObjectives(stage, career), [stage, career.role, career.teamId, career.distanceScale]);
  const { course, kind, plan } = useMemo(() => {
    const c = getCourse(stage, scaleFactor);
    const k = getRaceKind(stage, c);
    // Rounded to what a rider can judge on the road
    const goM = k === 'bunch_sprint' || k === 'crosswind' ? Math.round(sprintGoDistanceM(TYPICAL_RUN_IN_MS, c.finalKmGradePct) / 10) * 10 : null;
    return { course: c, kind: k, plan: racePlan(stage, c, planRider(career), goM, objectives[0]) };
  }, [stage, scaleFactor, career.calibration, career.equipped, objectives]);
  const starters = useMemo(() => selectStartListEntries(stage, career.teamId, career.protege), [stage, career.teamId, career.protege]);
  const setups = useMemo(() => compareSetups(stage, scaleFactor, career), [stage, scaleFactor, career]);

  const favourites = stage.featuredRivals
    .filter((id) => starters.some((s) => s.rider.id === id))
    .map((id) => getRiderById(id)!)
    .filter((r) => r.teamId !== career.teamId);
  const rivalStarts = career.rival && starters.some((s) => s.rider.id === career.rival!.riderId) ? career.rival : null;
  const stakes = raceStakes(career, stage);
  const duel = rivalStarts ? duelLine(career, stage.id) : null;
  const atStake = eventInRace(career, stage.id);
  const leaderId = seasonLeaderId(career);
  const inJersey =
    !leaderId || getTourJerseyForRider(leaderId, career) !== 'leader' ? null
      : leaderId === 'player' ? 'You start in the leader’s jersey'
      : starters.some((s) => s.rider.id === leaderId) ? `${formatSurname(starters.find((s) => s.rider.id === leaderId)!.rider.name)} wears the leader’s jersey`
      : null;
  const bigFive = bigFiveLine(career, stage);
  const memory = editionMemory(career, stage, new Set(starters.map((s) => s.rider.id)));
  const champion = defendingChampion(career, stage);
  const plot = racePrep(career, stage.id).plot;
  const reconText = plot && RECON_TEXT[plot];
  const kindText = RACE_KIND_TEXT[kind];
  const wrongSetup = setups.faster !== 'same' && setups.faster !== career.activePreset;
  const est = estimateMinutes(stage, career.distanceScale, career);

  const intelChips: { text: string; accent?: boolean }[] = [
    ...(stakes ? [{ text: stakes, accent: true }] : []),
    ...(duel ? [{ text: duel, accent: true }] : []),
    ...(atStake ? [{ text: `${atStake.label}: ${atStake.task}`, accent: true }] : []),
    ...(inJersey ? [{ text: inJersey, accent: true }] : []),
    ...(bigFive ? [{ text: bigFive }] : []),
    ...(memory ? [{ text: memory }] : []),
    ...(champion?.riderId === 'player' ? [{ text: 'Your rivals will watch your attacks more closely than usual.' }] : []),
    ...(reconText ? [{ text: `Course recon: ${reconText}` }] : []),
  ];

  return (
    <Page>
      <BikeButtonHint front="starts the race" back="goes back to Base" />
      <button type="button" onClick={onBack} className="inline-flex items-center gap-2 font-semibold min-h-11 -my-2 hover:underline underline-offset-4">
        <ArrowLeft className="w-5 h-5" aria-hidden /> Back to the season
      </button>

      <section className="paper on-paper px-6 sm:px-8 py-6">
        <div className="flex flex-wrap items-start justify-between gap-x-8 gap-y-5">
          <div className="max-sm:basis-full sm:flex-1 min-w-0 sm:min-w-80">
            <p className="font-semibold text-print-mid">{formatTierLabel(stage.tier)}, {stage.region} · {WEATHER_LABEL[getStageWeather(stage, career.seasonNumber)]}</p>
            <h1 className="font-display text-hero font-extrabold mt-1">{stage.name}</h1>
            <p className="text-lead mt-1.5 max-w-[68ch]"><b>{kindText.label}.</b> {raceSummary(kind, objectives[0], course)}</p>
            {intelChips.length > 0 && (
              <div className="flex flex-wrap gap-2 mt-3" aria-label="Race intel">
                {intelChips.map((chip) => (
                  <span
                    key={chip.text}
                    className={cx(
                      'inline-flex items-center rounded-md px-2.5 py-1 text-[14px] font-semibold leading-snug',
                      chip.accent
                        ? 'bg-maillot/45 border border-print/30 text-print'
                        : 'bg-print/10 border border-print/15 text-print'
                    )}
                  >
                    {chip.text}
                  </span>
                ))}
              </div>
            )}
          </div>

          <div className="w-full sm:w-80 shrink-0 space-y-3">
            <button type="button" onClick={onStartRace} className="btn btn-primary btn-hero w-full border-2 border-print">
              Start race
            </button>

            {/* Promoted Aero vs Climbing Bike Setup selector right under launch CTA */}
            <div className="rounded-lg border border-print/20 bg-paper-2/75 p-3 space-y-2">
              <div className="flex items-center justify-between gap-2 text-[14px]">
                <span className="font-bold text-print">Bike setup</span>
                <span className="text-print-mid tabular-nums">Form {Math.round(career.fitness)} ({formatFormEffect(formEffectPct(career.fitness))})</span>
              </div>
              {wrongSetup && (
                <div className="flex items-start gap-2 rounded-md border-2 border-warn bg-warn/30 px-2.5 py-1.5 text-[14px] font-semibold text-print" role="status">
                  <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden />
                  <span>
                    {setups.faster === 'aero' ? 'Aero' : 'Climbing'} setup is ~{setups.seconds < 1 ? 1 : setups.seconds} s faster here.
                  </span>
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
                        'rounded-md border-2 px-2.5 py-2 text-left cursor-pointer transition-colors',
                        active
                          ? 'border-print bg-print text-paper'
                          : 'border-print/30 bg-paper text-print hover:border-print'
                      )}
                    >
                      <span className="font-display text-[17px] font-bold block leading-tight">
                        {preset === 'aero' ? 'Aero' : 'Climbing'}
                      </span>
                      <span className={cx('text-[13.5px] block truncate', active ? 'text-paper/80' : 'text-print-mid')}>
                        {getEquipmentById(parts.wheels).name}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            <p className="text-[14px] text-print-mid">
              {trainerName ? (
                <>Riding with <b className="text-print">{trainerName}</b>.</>
              ) : (
                <>
                  Keyboard mode.{' '}
                  <button type="button" className="font-semibold text-print underline underline-offset-2 cursor-pointer" onClick={onOpenTrainer}>
                    Connect a trainer
                  </button>
                </>
              )}
            </p>
            {!trainerName && (
              <ul aria-label="Keyboard controls" className="pointer-coarse:hidden grid grid-cols-2 gap-x-4 gap-y-1.5 text-[14px]">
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
          <CourseProfile stage={stage} course={course} height={224} detailed />
        </div>

        <div className="mt-4 pt-3.5 border-t-2 border-print flex flex-wrap items-baseline justify-between gap-2">
          <div>
            <span className="font-display text-title font-bold">
              {career.distanceScale === 'short' ? 'Short race length' : 'Long race length'}
            </span>
            <span className="ml-3 text-print-mid">
              {(stage.baseDistanceKm * scaleFactor).toFixed(1)} km · est. {est.low} to {est.high} min
            </span>
          </div>
          <p className="text-meta text-print-mid">
            Set for this season (adjustable between seasons). Times use your {career.calibration.ftp} W FTP.
          </p>
        </div>
      </section>

      {!career.seenTips.includes('radio') && stage.format !== 'tt' && (
        <Tip title="You can call your team on the radio">
          <p>
            During the race, press <b className="text-hi">Q</b> (Sit In) to stay in the bunch, <b className="text-hi">W</b> (Chase) to have teammates chase a
            breakaway, <b className="text-hi">E</b> (Move up, later Leadout) to have a teammate bring you to the front, or lead you out in the finale, and <b className="text-hi">R</b> (Attack) to send one of them on the attack. For a first race, stay on Sit In and keep close to a wheel.
          </p>
        </Tip>
      )}

      <div className="grid grid-cols-1 md:grid-cols-2 gap-5 items-start">
        <Panel title="Your plan">
          <ol className="space-y-4">
            {plan.map((p, i) => (
              <li key={p.when} className="flex gap-3.5">
                <span className="font-display text-head font-extrabold leading-none text-maillot w-6 shrink-0">{i + 1}</span>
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
                <p className="text-meta mt-0.5 tabular-nums">
                  {formatEuro(objectiveReward(o).cash)}, {objectiveReward(o).sp} skill points, {objectiveReward(o).rep} reputation
                </p>
              </li>
            ))}
          </ul>
        </Panel>
      </div>

      {stage.format !== 'tt' && <CrewPlan career={career} hasClimbs={course.climbs.length > 0} isUphillFinish={course.finalKmGradePct >= UPHILL_FINISH_PCT} />}

      <Panel title="Riders to watch" aside={`${starters.length + 1} at the start`}>
        <ul className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-x-8 gap-y-3">
          {(() => {
            const rivalRider = rivalStarts ? getRiderById(rivalStarts.riderId) : undefined;
            const championRider = champion && starters.find((s) => s.rider.id === champion.riderId)?.rider;
            const watchList = [
              ...(championRider && championRider.id !== rivalRider?.id && !favourites.some((f) => f.id === championRider.id) ? [championRider] : []),
              ...(rivalRider && !favourites.some((f) => f.id === rivalRider.id) ? [rivalRider] : []),
              ...favourites,
            ];
            return watchList.map((r) => {
              const t = getTeamById(r.teamId);
              const badges = rivalStatBadges(stage, r);
              return (
                <li key={r.id} className="flex flex-wrap items-center gap-x-3 gap-y-1">
                  <TeamBadge team={t} />
                  <span className="min-w-[12rem] flex-1">
                    <span className="flex items-center gap-1.5 min-w-0">
                      <span className="font-semibold truncate">{r.name}</span>
                      {r.isStar && <span className="text-maillot text-[14px] leading-none shrink-0" title="Key rider">★</span>}
                    </span>
                    <span className="block text-[14px] text-mid truncate">
                      {r.id === champion?.riderId && <b className="text-hi">{champion.of === 'tour' ? 'Tour champion' : 'Defending champion'}, number 1 · </b>}
                      {rivalStarts?.riderId === r.id ? `Your rival (${rivalStarts.wins}–${rivalStarts.losses})` : `${t.shortName} · ${r.role === 'tt_specialist' ? 'TT specialist' : formatRole(r.role)}`}
                    </span>
                  </span>
                  <span className="flex items-center gap-1.5 shrink-0">
                    {badges.map(([code, val]) => (
                      <span key={code} className="rounded bg-well border border-rule/60 px-2 py-0.5 font-mono text-[14px] font-bold text-hi tabular-nums">
                        {code} <span className="text-maillot">{val}</span>
                      </span>
                    ))}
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
