import React from 'react';
import { CareerState, SavingTarget } from '../types/game';
import { canPickProtege, firstName, MAX_PROTEGE, nextProtegeStep, PROTEGE_STEPS, TALENTS, talentOf } from '../engine/protege';
import { formatOrdinal } from '../utils/format';
import { cx, DoneMark, formatEuro, Panel } from './ui';

export interface ProtegeActions {
  onPick: (id: string) => void;
  onRaise: () => void;
  onSaveFor: (target: SavingTarget) => void;
}

/** The young teammate the player brings up: three to pick from, then one card that grows. */
export const ProtegeCard: React.FC<{ career: CareerState } & ProtegeActions> = ({ career, onPick, onRaise, onSaveFor }) => {
  const { protege } = career;
  if (!protege) {
    if (!canPickProtege(career)) return null;
    return (
      <Panel title="Bring up a young rider">
        <p className="text-mid max-w-[75ch]">Pick one. He rides the road races with you, follows you to every team you sign for, and gets better with races and with what you spend on him.</p>
        <ul className="grid grid-cols-1 md:grid-cols-3 gap-3 mt-4">
          {TALENTS.map((t) => (
            <li key={t.id} className="rounded-md border-2 border-raised bg-road p-4 flex flex-col">
              <div className="font-display text-title font-bold leading-tight">{t.name}</div>
              <p className="text-meta text-mid">{t.nationality}, {t.age} years</p>
              <p className="mt-2 mb-4">{t.text}</p>
              <button type="button" className="btn btn-secondary w-full mt-auto" onClick={() => onPick(t.id)}>Ride with {firstName(t.name)}</button>
            </li>
          ))}
        </ul>
      </Panel>
    );
  }
  const t = talentOf(protege);
  const name = firstName(t.name);
  const step = nextProtegeStep(career);
  const racesLeft = step ? step.races - protege.races : 0;
  const short = step ? step.price - career.cash : 0;
  const isTarget = career.savingFor?.kind === 'teammate';
  return (
    <Panel title={t.name} aside={`Level ${protege.level} of ${MAX_PROTEGE}`}>
      <p className="text-mid">
        {protege.races} {protege.races === 1 ? 'race' : 'races'} together.{protege.best !== null && ` His best place: ${formatOrdinal(protege.best)}.`}
      </p>
      <ul className="mt-3 space-y-2.5">
        {PROTEGE_STEPS.map((s) => (
          <li key={s.level} className="flex gap-3">
            <DoneMark done={protege.level >= s.level} />
            <span className={cx(protege.level < s.level && s !== step && 'text-mid')}>
              {s.text}.
              {protege.level < s.level && <span className="block text-meta text-mid">{formatEuro(s.price)} and {s.races} races together</span>}
            </span>
          </li>
        ))}
      </ul>
      {step && (
        <div className="mt-4 flex flex-wrap items-center gap-x-5 gap-y-1">
          <button type="button" className="btn btn-secondary" disabled={racesLeft > 0 || short > 0} onClick={onRaise}>
            {racesLeft > 0 || short > 0 ? `Level ${step.level}: ${[racesLeft > 0 && `${racesLeft} more ${racesLeft === 1 ? 'race' : 'races'} together`, short > 0 && `${formatEuro(short)} short`].filter(Boolean).join(', ')}` : `Level ${step.level} for ${formatEuro(step.price)}`}
          </button>
          <button type="button" aria-pressed={isTarget} aria-label={`Save for ${name}`} onClick={() => onSaveFor({ kind: 'teammate', id: 'protege' })}
            className={cx('min-h-9 text-meta underline-offset-4', isTarget ? 'text-maillot font-semibold' : 'text-mid underline hover:text-hi')}>
            {isTarget ? 'Saving for this' : 'Save for this'}
          </button>
        </div>
      )}
    </Panel>
  );
};
