import React, { useState } from 'react';
import { ChevronDown } from 'lucide-react';
import { ProRider, RivalState } from '../types/game';
import { getTeamById } from '../data/teamsAndRiders';
import { Champion } from '../engine/champion';
import { formatRole, formatSurname } from '../utils/format';
import { cx, Panel, TeamBadge } from './ui';

interface RidersToWatchProps {
  riders: ProRider[];
  badgesOf: (r: ProRider) => [string, number][];
  champion: Champion | null;
  rival: RivalState | null;
  starters: number;
  /** What is worth knowing but changes nothing. Shown here on a phone only. */
  notes: string[];
}

/** Who to look out for. On a phone only their names, until it is opened. */
export const RidersToWatch: React.FC<RidersToWatchProps> = ({ riders, badgesOf, champion, rival, starters, notes }) => {
  const [isOpen, setIsOpen] = useState(false);
  return (
    // On a phone the button is the heading
    <Panel title="Riders to watch" aside={`${starters} at the start`} compact className="max-sm:[&>div:first-child]:hidden">
      <button type="button" aria-expanded={isOpen} onClick={() => setIsOpen((o) => !o)} className="sm:hidden w-full min-h-11 flex items-center justify-between gap-3 text-left text-meta text-mid cursor-pointer">
        <span><b className="font-display text-lead font-bold text-hi">Riders to watch</b> <br />{isOpen ? 'Show less' : riders.map((r) => formatSurname(r.name)).join(', ')}</span>
        <ChevronDown className={cx('w-5 h-5 shrink-0', isOpen && 'rotate-180')} aria-hidden />
      </button>
      {isOpen && notes.length > 0 && <div className="sm:hidden mb-3 space-y-1 text-meta">{notes.map((n) => <p key={n}>{n}</p>)}</div>}
      <ul className={cx('grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-x-8 gap-y-3', !isOpen && 'max-sm:hidden')}>
        {riders.map((r) => {
          const team = getTeamById(r.teamId);
          return (
            <li key={r.id} className="flex flex-wrap items-center gap-x-3 gap-y-1">
              <TeamBadge team={team} />
              <span className="min-w-[12rem] flex-1">
                <span className="font-semibold">{r.name}</span>
                {r.isStar && <span className="text-maillot text-[14px] leading-none ml-1.5" title="Key rider">★</span>}
                {/* On a line of its own: there is no room for the team beside it */}
                {r.id === champion?.riderId && <b className="block text-[14px] text-hi">{champion.of === 'tour' ? 'Tour champion' : 'Defending champion'}, number 1</b>}
                <span className="block text-[14px] text-mid">{rival?.riderId === r.id ? `Your rival (${rival.wins}–${rival.losses})` : `${team.shortName} · ${formatRole(r.role)}`}</span>
              </span>
              <span className="flex items-center gap-1.5 shrink-0">
                {badgesOf(r).map(([code, val]) => (
                  <span key={code} className="rounded bg-well border border-rule/60 px-2 py-0.5 font-mono text-[14px] font-bold text-hi tabular-nums">
                    {code} <span className="text-maillot">{val}</span>
                  </span>
                ))}
              </span>
            </li>
          );
        })}
      </ul>
    </Panel>
  );
};
