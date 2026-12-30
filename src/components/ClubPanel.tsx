import React from 'react';
import { CareerState } from '../types/game';
import { TRAINING_ROUTES } from '../data/trainingRoutes';
import {
  buyClubItem, clubItem, fanDay, giveLesson, holdFanDay, HOUSE_FORM, houseOfRoute, HOUSES, lessonCost, MAX_LESSONS, mixColour, nameYouthRider,
  turnPro, turnProBlock, YOUTH_STAGES, youthNames,
} from '../engine/club';
import { countFans, FAN_DAY_FANS, isRoadFull } from '../engine/fans';
import { firstName } from '../engine/protege';
import { saveFor } from '../engine/upgrades';
import { formatOrdinal } from '../utils/format';
import { cx, DoneMark, formatEuro, Panel } from './ui';

const COLOURS = ['#0fa3b1', '#e63946', '#ffb703', '#3a86ff', '#8ac926', '#c77dff', '#f4a6b8', '#264653', '#e0e0e0', '#7f5539'];

type Props = { career: CareerState; onChange: (next: CareerState) => void };

/** Buy it now, or keep it in sight as the thing to save for. */
const Buy: React.FC<Props & { id: string; label?: string }> = ({ career, onChange, id, label }) => {
  const item = clubItem(career, id);
  if (!item) return null;
  const short = item.price - career.cash;
  const isTarget = career.savingFor?.id === id;
  return (
    <div className="flex flex-wrap items-center gap-x-5 gap-y-1">
      <button type="button" className="btn btn-secondary" aria-label={`${label ?? item.name}, ${formatEuro(item.price)}`} disabled={short > 0} onClick={() => onChange(buyClubItem(career, id))}>
        {short > 0 ? `${formatEuro(item.price)}, ${formatEuro(short)} short` : `${label ?? 'Buy'} for ${formatEuro(item.price)}`}
      </button>
      {short > 0 && (
        <button type="button" aria-pressed={isTarget} aria-label={`Save for ${item.name}`} onClick={() => onChange(saveFor(career, { kind: 'club', id }))}
          className={cx('min-h-9 text-meta underline-offset-4', isTarget ? 'text-maillot font-semibold' : 'text-mid underline hover:text-hi')}>
          {isTarget ? 'Saving for this' : 'Save for this'}
        </button>
      )}
    </div>
  );
};

/** Everything that carries the rider's own name. Bought once, with no running costs. */
export const ClubPanel: React.FC<Props> = (props) => {
  const { career, onChange } = props;
  const { club } = career;
  const { youth } = club;
  const lesson = lessonCost(club);
  const block = turnProBlock(career);
  const day = fanDay(career);
  return (
    <div className="space-y-5">
      <p className="text-mid max-w-[75ch]">For money the bike no longer needs. You pay once and there are no running costs. Hardly any of it makes you faster: the houses add a little form.</p>
      <div className="grid grid-cols-1 lg:grid-cols-[1.35fr_1fr] gap-5 items-start">
        <Panel title="Your youth team" aside={youth.stage > 0 ? `Step ${youth.stage} of ${YOUTH_STAGES.length}` : undefined}>
          <ol className="space-y-3">
            {YOUTH_STAGES.map((s, i) => (
              <li key={s.title} className="flex gap-3">
                <DoneMark done={youth.stage > i} />
                <span className={cx(youth.stage < i && 'text-mid')}>
                  <span className="font-semibold">{s.title}</span>
                  {youth.stage <= i && <span className="text-meta text-mid tabular-nums"> {formatEuro(s.price)}</span>}
                  <span className="block text-meta text-mid">{s.text}</span>
                </span>
              </li>
            ))}
          </ol>
          <div className="mt-4"><Buy {...props} id="youth" label={youth.stage === 0 ? 'Start the team' : `Step ${youth.stage + 1}`} /></div>

          {youth.stage >= 2 && (
            <div className="mt-5 pt-4 border-t-2 border-raised">
              {youth.rider ? (
                <>
                  <h3 className="font-display text-title font-bold">{youth.rider}</h3>
                  <p className="text-meta text-mid">The best of your young riders.{block && ` ${block}`}</p>
                  {!block && (
                    <button type="button" className="btn btn-secondary mt-3" onClick={() => onChange(turnPro(career))}>
                      {career.protege ? `Give ${firstName(youth.rider)} the place next to you` : `${firstName(youth.rider)} turns pro next to you`}
                    </button>
                  )}
                </>
              ) : (
                <>
                  <h3 className="font-semibold">One of them stands out. What is his name?</h3>
                  <div className="mt-2 flex flex-wrap gap-2">
                    {youthNames(club).map((n) => (
                      <button key={n} type="button" className="btn btn-secondary btn-sm" onClick={() => onChange(nameYouthRider(career, n))}>{n}</button>
                    ))}
                  </div>
                </>
              )}
            </div>
          )}

          {youth.stage >= 1 && (
            <div className="mt-5 pt-4 border-t-2 border-raised">
              <h3 className="font-semibold">Pass on what you know <span className="text-meta text-mid font-normal tabular-nums">{youth.lessons} of {MAX_LESSONS} lessons</span></h3>
              <p className="text-meta text-mid">Skill points for the team. They finish higher, and whoever turns pro starts with one more race of experience for each lesson.</p>
              {lesson !== null && (
                <button type="button" className="btn btn-secondary mt-3" disabled={career.skillPoints < lesson} onClick={() => onChange(giveLesson(career))}>
                  {career.skillPoints < lesson ? `${lesson} skill points, ${lesson - career.skillPoints} short` : `Give a lesson for ${lesson} skill points`}
                </button>
              )}
            </div>
          )}

          {(youth.results.length > 0 || youth.graduates.length > 0) && (
            <div className="mt-5 pt-4 border-t-2 border-raised text-meta">
              {youth.results.length > 0 && <p>Junior Cup: {youth.results.slice(0, 5).map((r) => `${formatOrdinal(r.place)} in ${2025 + r.seasonNumber}`).join(', ')}.</p>}
              {youth.graduates.length > 0 && <p className="text-mid mt-1">Turned pro: {youth.graduates.join(', ')}.</p>}
            </div>
          )}
        </Panel>

        <div className="space-y-5">
          <Panel title="Your own bike colour" aside="For looks only">
            {club.bikeHex ? (
              <>
                <p className="text-mid">Mix it again whenever you like. It is on your bike in every race.</p>
                <div className="mt-3 flex flex-wrap items-center gap-2">
                  {COLOURS.map((hex) => (
                    <button key={hex} type="button" aria-label={`Colour ${hex}`} aria-pressed={club.bikeHex === hex} onClick={() => onChange(mixColour(career, hex))}
                      className={cx('w-10 h-10 rounded-full border-4 cursor-pointer', club.bikeHex === hex ? 'border-hi' : 'border-raised hover:border-mid')} style={{ backgroundColor: hex }} />
                  ))}
                  <label className="min-h-10 flex items-center gap-2 text-meta">
                    <input type="color" value={club.bikeHex} onChange={(e) => onChange(mixColour(career, e.target.value))} className="w-10 h-10 bg-transparent cursor-pointer" />
                    Any other
                  </label>
                </div>
              </>
            ) : (
              <>
                <p className="text-mid mb-3">A finish that no one else has. You mix the colour, and can change it as often as you like.</p>
                <Buy {...props} id="bike" />
              </>
            )}
          </Panel>
          <Panel title="Fan day" aside="Once a season">
            <p className="text-mid">A ride with everyone who wants to come. {day.rep} reputation and {FAN_DAY_FANS} new fans. You have {countFans(career).toLocaleString('en-US')}{isRoadFull(career) ? ', and as many of them stand along the road as your name can bring' : ', and the more there are, the more of them stand along the road'}.</p>
            <button type="button" className="btn btn-secondary mt-3" disabled={day.isDone || career.cash < day.price} onClick={() => onChange(holdFanDay(career))}>
              {day.isDone ? 'Held this season' : career.cash < day.price ? `${formatEuro(day.price)}, ${formatEuro(day.price - career.cash)} short` : `Hold it for ${formatEuro(day.price)}`}
            </button>
          </Panel>
        </div>
      </div>

      <Panel title="Training houses" aside={`${club.houses.length} of ${HOUSES.length}`}>
        <p className="text-mid max-w-[75ch]">Each one gives {HOUSE_FORM} more form at the start of every season, and {HOUSE_FORM} the first time each season you finish a route near it. Form stops at 100.</p>
        <ul className="mt-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3">
          {HOUSES.map((h) => {
            const isOwned = club.houses.includes(h.id);
            return (
              <li key={h.id} className={cx('rounded-lg border-2 px-4 py-3.5 flex flex-col gap-3', isOwned ? 'border-maillot/70 bg-card-hover' : 'border-rule/50 bg-card')}>
                <div>
                  <h3 className="font-display text-title font-bold leading-tight">{h.name}</h3>
                  <p className="text-meta text-mid">{h.text} Routes: {TRAINING_ROUTES.filter((r) => houseOfRoute(r.id)?.id === h.id).map((r) => r.name).join(', ')}.</p>
                </div>
                <div className="mt-auto">{isOwned ? <span className="text-good font-semibold">Yours</span> : <Buy {...props} id={h.id} />}</div>
              </li>
            );
          })}
        </ul>
      </Panel>
    </div>
  );
};
