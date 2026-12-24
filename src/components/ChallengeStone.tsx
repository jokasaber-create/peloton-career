import React from 'react';
import { ChallengeId } from '../types/game';
import { challengePay, getChallenge } from '../engine/challenges';
import { cx, formatEuro } from './ui';

const CAP = ['#c98a4b', '#c3ccd0', '#ffd21a', '#7a3fd0'];

/** A kilometre stone at the roadside for a challenge level: bronze, silver, gold and violet caps. */
export const ChallengeStone: React.FC<{ id: ChallengeId; level: number; small?: boolean }> = ({ id, level, small }) => {
  const def = getChallenge(id);
  const pay = challengePay(def, level);
  return (
    <div className={cx('stone text-center pb-3', small ? 'w-34' : 'w-44')}>
      <div className="stone-cap !h-9 flex items-end justify-center font-display font-extrabold text-lead leading-none pb-1" style={{ backgroundColor: CAP[level - 1], color: level === 4 ? '#fff' : undefined }}>
        {level}
      </div>
      <div className={cx('pt-2', small ? 'px-1.5' : 'px-3')}>
        <div className={cx('font-display font-extrabold leading-none', small ? 'text-lead' : 'text-title')}>{def.title}</div>
        <div className="text-meta text-print-mid mt-1 leading-tight">{def.task(def.levels[level - 1])}</div>
        <div className="font-semibold mt-1">{pay.sp > 0 ? `${pay.sp} skill points` : formatEuro(pay.cash)}</div>
      </div>
    </div>
  );
};

export const STONE_CAP = CAP;
