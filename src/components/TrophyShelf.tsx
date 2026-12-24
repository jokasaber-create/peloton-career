import React from 'react';
import { CareerState } from '../types/game';
import { trophyShelf, TrophyView } from '../engine/trophies';
import { formatOrdinal } from '../utils/format';
import { TrophySvg } from './Trophy';
import { cx } from './ui';

const place = (t: TrophyView) => (t.best === 1 ? 'won' : t.def.id === 'tour' ? `${formatOrdinal(t.best!)} overall` : formatOrdinal(t.best!));

/** The Big Five on one lit shelf. An empty place shows the outline of what belongs there. */
export const TrophyShelf: React.FC<{ career: CareerState }> = ({ career }) => {
  const shelf = trophyShelf(career);
  const won = shelf.filter((t) => t.grade).length;
  const isAllGold = shelf.every((t) => t.grade === 'gold');
  return (
    <section className="trophy-case rounded-md overflow-hidden" aria-labelledby="big-five">
      <div className="px-5 sm:px-9 pt-6 flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1">
        <h2 id="big-five" className="font-display text-head font-extrabold">The Big Five</h2>
        <p className="text-mid">{won === 0 ? 'Top 10 is bronze, the podium silver, a win gold.' : `${won} of 5 on the shelf`}</p>
      </div>
      <ul className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 px-2 sm:px-6 pt-5">
        {shelf.map((t) => (
          <li key={t.def.id} className="flex flex-col text-center max-sm:last:col-span-2">
            <div className={cx('trophy-spot flex justify-center items-end pt-3', t.grade && 'is-lit')}>
              <TrophySvg id={t.def.id} grade={t.grade} className="h-44 relative" />
            </div>
            <div className="trophy-board h-3.5" aria-hidden />
            <div className="px-2.5 pt-3 pb-6">
              <div className="font-semibold leading-tight">{t.def.name}</div>
              {t.grade ? (
                <p className="text-meta mt-1"><b className={cx(t.grade === 'gold' && 'text-maillot')}>{t.grade[0].toUpperCase() + t.grade.slice(1)}</b>, {place(t)} in {t.bestYear}</p>
              ) : (
                <p className="text-meta text-mid mt-1">
                  {t.best && <span className="block">Best so far: {formatOrdinal(t.best)}</span>}
                  {t.nextYear ? `Next chance: ${t.nextYear}` : 'Ridden by WorldTour teams'}
                </p>
              )}
            </div>
          </li>
        ))}
      </ul>
      <p className="px-5 sm:px-9 py-3 text-meta text-mid border-t border-raised">
        {isAllGold
          ? 'All five in gold. The Legend finish is yours, under frame paint.'
          : won === 5
          ? 'The Big Five frame paint is yours. All five in gold gives the Legend finish.'
          : 'A trophy from all five gives you the Big Five frame paint, which is never for sale.'}
      </p>
    </section>
  );
};
