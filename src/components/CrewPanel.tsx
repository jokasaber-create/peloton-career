import React, { useState } from 'react';
import { CareerState, CrewMate, HelperJob, RaceResultRecord } from '../types/game';
import {
  candidatesFor, chooseFollower, CREW_FROM_LEVELS, crewMove, isCrewOpen, jobDef, JOBS, manOfTheWin, mateFor, mateStep, MAX_MATE_LEVEL, ownLevels,
  pointsBack, racePlanFor, releaseMate, teachMate,
} from '../engine/crew';
import { MATE_SAVES } from '../engine/peloton/mateJobs';
import { cx, formatEuro, Panel } from './ui';

type Props = { career: CareerState; onChange: (next: CareerState) => void };

const Level: React.FC<{ level: number }> = ({ level }) => (
  <span className="inline-flex gap-1" role="img" aria-label={`Level ${level} of ${MAX_MATE_LEVEL}`}>
    {Array.from({ length: MAX_MATE_LEVEL }, (_, i) => (
      <span key={i} className={cx('w-5 h-2 rounded-full', i < level ? 'bg-maillot' : 'bg-raised')} />
    ))}
  </span>
);

const percent = (job: HelperJob, level: number) => `${Math.round(MATE_SAVES[job][level] * 100)}%`;

const together = (m: CrewMate) => (m.races === 0 ? 'New to the job.' : `${m.races} ${m.races === 1 ? 'race' : 'races'} in the job${m.wins > 0 ? `, ${m.wins} won` : ''}.`);

const priceText = (step: { points: number; cash: number }) => `${step.points} points, ${formatEuro(step.cash)}`;

/** What the career is short of for a step, or null when it can be paid. */
function shortText(career: CareerState, step: { points: number; cash: number }): string | null {
  const points = step.points - career.skillPoints;
  const cash = step.cash - career.cash;
  if (points <= 0 && cash <= 0) return null;
  return `${[points > 0 && `${points} points`, cash > 0 && formatEuro(cash)].filter(Boolean).join(' and ')} short`;
}

const Job: React.FC<Props & { job: HelperJob }> = ({ career, onChange, job }) => {
  const def = jobDef(job);
  const mate = mateFor(career, job);
  const [isPicking, setIsPicking] = useState(false);
  const [isLetting, setIsLetting] = useState(false);
  const step = mate && mateStep(career, mate.riderId, mate.level);
  const short = step && shortText(career, step);
  const isYoung = mate !== undefined && career.protege?.id === mate.riderId;
  const free = mate ? [] : candidatesFor(career, job);
  return (
    <li className={cx('rounded-lg border-2 px-4 py-3.5 flex flex-col gap-3', mate ? 'border-maillot/70 bg-card-hover' : 'border-rule/50 bg-card')}>
      <div>
        <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
          <h3 className="font-display text-title font-bold leading-tight">{def.name}</h3>
          {mate && <Level level={mate.level} />}
        </div>
        {mate && <p className="font-semibold">{mate.name} <span className="text-meta text-mid font-normal">{together(mate)}</span></p>}
        <p className="text-meta text-mid">{def.what}</p>
        {mate && <p className="text-meta">This work costs him {percent(job, mate.level)} less{step ? `, and ${percent(job, mate.level + 1)} less at level ${mate.level + 1}` : ''}.</p>}
      </div>
      <div className="mt-auto">
        {mate ? (
          <div className="flex flex-wrap items-center gap-x-5 gap-y-1">
            {step ? (
              <button type="button" className="btn btn-secondary" disabled={short !== null} onClick={() => onChange(teachMate(career, job, mate.riderId))}
                aria-label={`Teach ${mate.name} level ${mate.level + 1}`}>
                <span>Level {mate.level + 1}: {priceText(step)}{short && <span className="block text-meta font-normal text-mid">{short}</span>}</span>
              </button>
            ) : (
              <span className="text-good font-semibold">Your right hand. All his points come back if you ever part</span>
            )}
            {isLetting ? (
              <span className="flex flex-wrap items-center gap-x-4 gap-y-1 text-meta">
                <span>{pointsBack([mate])} of {mate.paid} points come back, no money.</span>
                <button type="button" className="min-h-9 font-semibold underline underline-offset-4 cursor-pointer" onClick={() => { setIsLetting(false); onChange(releaseMate(career, mate.riderId)); }}>Take the job from him</button>
                <button type="button" className="min-h-9 text-mid underline underline-offset-4 cursor-pointer" onClick={() => setIsLetting(false)}>Keep him</button>
              </span>
            ) : (
              <button type="button" className="min-h-9 text-meta text-mid underline underline-offset-4 hover:text-hi cursor-pointer" onClick={() => setIsLetting(true)}>Someone else</button>
            )}
            {step && isYoung && <p className="basis-full text-meta text-mid">He is young and learns fast, so it takes half the points.</p>}
          </div>
        ) : isPicking && free.length > 0 ? (
          <ul className="space-y-2">
            {free.map((r, i) => {
              const cost = mateStep(career, r.id, 0)!;
              const lacks = shortText(career, cost);
              return (
                <li key={r.id}>
                  <button type="button" className="btn btn-secondary w-full !justify-between gap-3 text-left" disabled={lacks !== null}
                    onClick={() => { setIsPicking(false); onChange(teachMate(career, job, r.id)); }}>
                    <span>{r.name}{i === 0 && <span className="block text-meta font-normal text-mid">Best suited</span>}</span>
                    <span className="text-meta tabular-nums shrink-0 text-right">{priceText(cost)}{lacks && <span className="block font-normal text-mid">{lacks}</span>}</span>
                  </button>
                </li>
              );
            })}
          </ul>
        ) : free.length > 0 ? (
          <button type="button" className="btn btn-secondary" aria-label={`Choose your ${def.as}`} onClick={() => setIsPicking(true)}>Choose a teammate</button>
        ) : (
          <p className="text-meta text-mid">Nobody free in this team. Stars ride for themselves.</p>
        )}
      </div>
    </li>
  );
};

/** Teammates who are taught a job. Shown with the team, once the player's own skills are well on their way. */
export const CrewPanel: React.FC<Props> = (props) => {
  const { career } = props;
  if (!isCrewOpen(career)) {
    const levels = ownLevels(career);
    // No word of it while it is still far away
    if (levels < CREW_FROM_LEVELS - 6) return null;
    return (
      <Panel title="Your helpers">
        <p className="text-mid max-w-[75ch]">Your own legs come first. With {CREW_FROM_LEVELS} skill levels in all you can also teach teammates a job. You have {levels}.</p>
      </Panel>
    );
  }
  return (
    <Panel title="Your helpers" aside={`${career.skillPoints} points, ${formatEuro(career.cash)}`}>
      <p className="text-mid max-w-[75ch]">Teach a teammate a job, one man for each. Nobody gets stronger, but the work costs him less, so he lasts longer. If a helper leaves the job, half the points in him come back, and all of them from level {MAX_MATE_LEVEL}.</p>
      <ul className="mt-4 grid grid-cols-1 md:grid-cols-2 gap-3">
        {JOBS.map((j) => <Job key={`${j.id}-${mateFor(career, j.id)?.riderId}`} {...props} job={j.id} />)}
      </ul>
    </Panel>
  );
};

/** What signing here means for the helpers, said before the signature. */
export const CrewMoveNote: React.FC<Props & { teamId: string; teamName: string }> = ({ career, onChange, teamId, teamName }) => {
  const move = crewMove(career, teamId);
  if (!move) return null;
  const isPick = move.choices.length > 1;
  const atTop = move.stays.filter((m) => m.level >= MAX_MATE_LEVEL).length;
  const isAllBack = atTop === move.stays.length;
  const isMixed = atTop > 0 && !isAllBack;
  const name = (m: CrewMate) => `${m.name}, ${jobDef(m.job).as}`;
  return (
    <div className="rounded-lg bg-card border border-rule/50 px-4 py-3">
      <h3 className="font-display text-lead font-bold mb-1">Your helpers if you go to {teamName}</h3>
      <p className="text-meta">
        With you: {move.comes.map(name).join('; ')}.
        {move.stays.length > 0 && ` Staying behind: ${move.stays.map(name).join('; ')}. You get ${move.points} points back for ${move.stays.length === 1 ? 'him' : 'them'}, ${isAllBack ? 'all' : 'half'} of what you put in${isMixed ? ' and all of it for those at level ' + MAX_MATE_LEVEL : ''}, and no money.`}
      </p>
      {isPick && (
        <div className="mt-2 flex flex-wrap items-center gap-2" role="group" aria-label="Who comes with you">
          <span className="text-meta text-mid">One can come with you:</span>
          {move.choices.map((m) => (
            <button key={m.riderId} type="button" aria-pressed={move.comes.includes(m)} onClick={() => onChange(chooseFollower(career, m.riderId))}
              className={cx('min-h-10 px-3 rounded-lg border-2 text-meta font-semibold cursor-pointer', move.comes.includes(m) ? 'border-maillot bg-raised' : 'border-rule/50 hover:border-mid')}>
              {m.name}
            </button>
          ))}
        </div>
      )}
    </div>
  );
};

/** Before the race: who does what. */
export const CrewPlan: React.FC<{ career: CareerState; hasClimbs: boolean; isUphillFinish: boolean }> = ({ career, ...course }) => {
  const plan = racePlanFor(career, course);
  if (plan.length === 0) return null;
  return (
    <Panel title="Who rides for you" compact>
      <CrewLines rows={plan.map(({ mate, text }) => ({ ...mate, text }))} />
    </Panel>
  );
};

/** After it: what they did. */
export const CrewReport: React.FC<{ record: Pick<RaceResultRecord, 'position' | 'crew'> }> = ({ record }) => {
  const him = manOfTheWin(record);
  return record.crew && record.crew.length > 0 ? (
    <Panel title="What your helpers did">
      {him && <p className="mb-3 text-good font-semibold">You won, and {him.name} was the first one you thanked.</p>}
      <CrewLines rows={record.crew} />
    </Panel>
  ) : null;
};

const CrewLines: React.FC<{ rows: { riderId: string; name: string; job: HelperJob; text: string }[] }> = ({ rows }) => (
  <ul className="grid grid-cols-1 md:grid-cols-2 gap-x-8 gap-y-3 max-sm:gap-y-2">
    {rows.map((r) => (
      <li key={r.riderId} className="max-sm:text-meta">
        <span className="font-semibold">{r.name}</span><span className="sm:hidden">, {jobDef(r.job).as}. </span> <span className="max-sm:hidden text-meta text-mid">{jobDef(r.job).name}</span>
        <p className="text-mid max-sm:inline">{r.text}</p>
      </li>
    ))}
  </ul>
);
