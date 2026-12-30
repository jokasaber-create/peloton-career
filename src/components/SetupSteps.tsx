import React from 'react';
import { cx } from './ui';

const STEPS = ['Your power', 'Your team', 'First race'];

/** Where a new rider is on the way to the start line. */
export const SetupSteps: React.FC<{ current: 0 | 1 | 2 }> = ({ current }) => (
  <ol className="flex flex-wrap gap-x-7 max-sm:gap-x-4 gap-y-2">
    {STEPS.map((s, i) => (
      <li key={s} aria-current={i === current ? 'step' : undefined} className={cx('flex items-center gap-2.5 max-sm:gap-1.5 max-sm:text-meta', i > current && 'text-mid')}>
        <span
          className={cx(
            'w-8 h-8 max-sm:w-6 max-sm:h-6 max-sm:text-meta rounded-full inline-flex items-center justify-center font-display text-lead font-bold',
            i < current ? 'bg-good text-print' : i === current ? 'bg-hi text-print' : 'border-2 border-rule'
          )}
        >
          {i + 1}
        </span>
        <span className={i === current ? 'font-semibold' : ''}>{s}</span>
      </li>
    ))}
  </ol>
);
