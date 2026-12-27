import React from 'react';
import { CareerState } from '../types/game';
import { rankLevel, rankProgress, RANKS } from '../engine/standing';
import { DoneMark, Panel, ProgressLine, cx } from './ui';

/** The ranks that reputation leads to once every team is open. */
export const StandingPanel: React.FC<{ career: CareerState }> = ({ career }) => {
  const level = rankLevel(career);
  const progress = rankProgress(career);
  // In the first season the rank after this one says enough
  const shown = career.seasonNumber === 1 ? RANKS.slice(Math.max(0, level - 1), level + 1) : RANKS;
  return (
    <Panel title="Your name in the bunch" aside={`${career.reputation.toLocaleString('en-US')} reputation`}>
      <ol className={cx('grid grid-cols-1 sm:grid-cols-2 gap-3', shown.length > 2 && 'xl:grid-cols-5')}>
        {shown.map((r) => ({ r, i: RANKS.indexOf(r) })).map(({ r, i }) => (
          <li key={r.name} className={cx('rounded-lg border-2 px-4 py-3 flex gap-3', i === level - 1 ? 'border-maillot bg-card-hover' : i < level ? 'border-rule/60 bg-card' : 'border-rule/40 bg-well')}>
            <DoneMark done={i < level} />
            <div>
              <h3 className="font-display text-lead font-bold leading-tight">{r.name}</h3>
              <p className="text-meta text-mid">{i >= level && <span className="block tabular-nums">From {r.from.toLocaleString('en-US')} reputation</span>}{r.gives}</p>
            </div>
          </li>
        ))}
      </ol>
      {progress && (
        <div className="mt-4 max-w-xl">
          <ProgressLine pct={progress.pct} label={`${career.reputation} of ${progress.next.from} reputation`} />
          <p className="text-meta text-mid mt-1.5">{(progress.next.from - career.reputation).toLocaleString('en-US')} more reputation makes you {progress.next.as}.</p>
        </div>
      )}
    </Panel>
  );
};
