import React, { useState } from 'react';
import { CareerState, RiderTypeId } from '../types/game';
import { ABILITY_META } from '../data/equipmentAndSkills';
import { canChangeType, canChooseType, MAX_SIGNATURE, refundFor, RIDER_TYPES, RiderTypeDef, SIGNATURE_BONUS, signatureCost, typeDef } from '../engine/riderType';
import { cx } from './ui';

const skillName = (key: string) => ABILITY_META.find((m) => m.key === key)!.shortName;
const pct = (level: number) => `${Math.round(SIGNATURE_BONUS[level] * 100)}%`;

/** A road profile per type, drawn in one stroke: where this rider makes the difference is the thick part. */
const PROFILE: Record<RiderTypeId, { road: string; hot: string }> = {
  sprinter: { road: 'M2 32 H78', hot: 'M78 32 H115' },
  climber: { road: 'M2 36 L30 32 L78 15', hot: 'M78 15 L108 4 L115 4' },
  puncheur: { road: 'M2 34 H34 M58 12 L72 30 H86 M104 10 L115 14', hot: 'M34 34 L58 12 M86 30 L104 10' },
  rouleur: { road: 'M2 30 Q18 22 34 30', hot: 'M34 30 Q50 36 66 28 T115 28' },
};

const Profile: React.FC<{ type: RiderTypeId; className?: string }> = ({ type, className }) => (
  <svg viewBox="0 0 120 40" className={cx('block', className)} aria-hidden fill="none" strokeLinecap="round" strokeLinejoin="round">
    <path d={PROFILE[type].road} stroke="var(--color-mid)" strokeWidth="2.5" opacity="0.65" />
    <path d={PROFILE[type].hot} stroke="var(--color-maillot)" strokeWidth="6" />
  </svg>
);

const TypeCard: React.FC<{ def: RiderTypeDef; note?: string; isCurrent?: boolean; action: string; onPick: () => void }> = ({ def, note, isCurrent, action, onPick }) => (
  <li className="rounded-xl border-2 border-rule/60 bg-card hover:border-maillot/75 p-4 flex flex-col transition-[border-color,box-shadow] hover:shadow-[0_10px_24px_-10px_rgba(255,210,26,0.2)]">
    <Profile type={def.id} className="h-9 w-28" />
    <div className="font-display text-title font-bold mt-2">{def.name}</div>
    <p className="text-[14px] text-mid">{def.text}</p>
    <p className="text-[14px] mt-2">
      <b className="text-maillot">{def.skills.map(skillName).join(' + ')}</b> up to level 8.
    </p>
    <p className="text-[14px] mt-1 mb-3 text-hi/90">Power counts {pct(1)} more {def.where}.</p>
    {note && <p className="text-[14px] text-good font-semibold mb-2">{note}</p>}
    <button type="button" className={cx('btn btn-sm mt-auto w-full', isCurrent ? 'btn-secondary' : 'btn-primary text-lead')} disabled={isCurrent} onClick={onPick}>
      {isCurrent ? 'Your type now' : action}
    </button>
  </li>
);

/** Specialty preview in Season 1, picker from winter before Season 2, then dark-pro signature banner. */
export const RiderTypePanel: React.FC<{ career: CareerState; onChoose: (type: RiderTypeId) => void; onRaiseSignature: () => void }> = ({ career, onChoose, onRaiseSignature }) => {
  const [isChanging, setIsChanging] = useState(false);
  const { specialty } = career;

  if (!specialty) {
    if (!canChooseType(career)) {
      return (
        <section className="rounded-xl border border-rule/60 bg-card p-4" aria-label="Pro specialization preview">
          <div className="flex flex-wrap items-baseline justify-between gap-2 mb-2">
            <h3 className="font-display text-lead font-bold text-hi">Pro Specialization</h3>
            <span className="text-[13.5px] font-semibold uppercase tracking-wide text-maillot">After Season 1</span>
          </div>
          <p className="text-[14px] text-mid mb-3">
            Every skill reaches level 5 now. After Season 1, pick one archetype to push two branches to level 8.
          </p>
          <ul className="grid grid-cols-2 gap-2">
            {RIDER_TYPES.map((d) => (
              <li key={d.id} className="rounded-lg border border-rule/45 bg-well px-2.5 py-2 flex flex-col">
                <Profile type={d.id} className="h-7 w-full" />
                <div className="font-display text-[17px] font-bold leading-tight mt-1 text-hi">{d.name}</div>
                <div className="text-[13.5px] text-mid leading-snug mt-0.5">{d.skills.map(skillName).join(' · ')}</div>
              </li>
            ))}
          </ul>
        </section>
      );
    }
    return (
      <section className="space-y-3" aria-labelledby="rider-type">
        <div>
          <h3 id="rider-type" className="font-display text-title font-bold leading-tight">Pick your rider type</h3>
          <p className="text-[14px] text-mid mt-1">Two skills reach level 8; the others stop at 5. Change once each winter.</p>
        </div>
        <ul className="grid grid-cols-1 gap-2.5">
          {RIDER_TYPES.map((d) => <TypeCard key={d.id} def={d} action={`Be a ${d.name.toLowerCase()}`} onPick={() => onChoose(d.id)} />)}
        </ul>
      </section>
    );
  }

  const def = typeDef(specialty.type);
  const cost = signatureCost(career);
  const short = (cost ?? 0) - career.skillPoints;
  return (
    <section className="space-y-2.5" aria-label="Your rider type">
      <div className="rounded-xl bg-card border-2 border-maillot/75 px-5 py-4 space-y-3">
        <div className="flex items-center justify-between gap-4">
          <div className="min-w-0">
            <div className="text-[13px] font-bold uppercase tracking-wider text-maillot">Your specialty</div>
            <h3 className="font-display text-head font-extrabold leading-none text-hi mt-0.5">{def.name}</h3>
          </div>
          <Profile type={def.id} className="h-9 w-24 shrink-0" />
        </div>
        <p className="text-[14.5px] text-hi/90">
          <b className="text-maillot">Signature:</b> power counts {pct(specialty.signature)} more {def.where}.
        </p>
        <div className="flex flex-wrap items-center gap-1.5" role="img" aria-label={`Signature level ${specialty.signature} of ${MAX_SIGNATURE}`}>
          {Array.from({ length: MAX_SIGNATURE }, (_, i) => (
            <span
              key={i}
              className={cx(
                'px-2.5 py-0.5 rounded-sm -skew-x-12 font-mono text-[14px] font-bold border',
                i < specialty.signature
                  ? 'bg-maillot text-print border-maillot'
                  : 'bg-well text-mid border-rule/60'
              )}
            >
              +{pct(i + 1)}
            </span>
          ))}
        </div>
        {cost === null ? (
          <p className="text-[14px] font-semibold text-good">Signature complete</p>
        ) : (
          <button
            type="button"
            className={cx('btn btn-sm w-full', short > 0 ? 'btn-secondary' : 'btn-primary text-lead')}
            disabled={short > 0}
            onClick={onRaiseSignature}
          >
            {short > 0 ? `+${pct(specialty.signature + 1)} costs ${cost} SP (${short} short)` : `Raise to +${pct(specialty.signature + 1)} · ${cost} SP`}
          </button>
        )}
      </div>
      {canChangeType(career) && (
        <div>
          <button type="button" className="font-semibold min-h-10 underline underline-offset-4 text-[14.5px] cursor-pointer text-mid hover:text-hi" aria-expanded={isChanging} onClick={() => setIsChanging((v) => !v)}>
            {isChanging ? 'Keep my type' : 'Change type this winter'}
          </button>
          {isChanging && (
            <div className="mt-2 space-y-2.5">
              <p className="text-[14px] text-mid">Free once each winter. Skills outside your new type drop to Lv 5 and refund spent points.</p>
              <ul className="grid grid-cols-1 gap-2.5">
                {RIDER_TYPES.map((d) => {
                  const back = refundFor(career, d.id);
                  const isCurrent = d.id === specialty.type;
                  return (
                    <TypeCard key={d.id} def={d} isCurrent={isCurrent} note={!isCurrent && back > 0 ? `${back} skill points come back.` : undefined} action={`Become a ${d.name.toLowerCase()}`}
                      onPick={() => { onChoose(d.id); setIsChanging(false); }} />
                  );
                })}
              </ul>
            </div>
          )}
        </div>
      )}
    </section>
  );
};
