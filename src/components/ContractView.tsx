import React, { useEffect, useMemo, useRef, useState } from 'react';
import { CareerState, ContractOffer, ProjectId, ProRider, Protege, RiderRole } from '../types/game';
import { generateContractOffers, getSeasonYear, negotiatePayWithRisk, trustAtTable } from '../engine/career';
import { rankOf } from '../engine/standing';
import { goalReputation } from '../engine/careerDepth';
import { demandFor, generateSeasonGoals } from '../engine/seasonGoals';
import { CONTRACT_ROLES, isRoleSettled, requestRole, ROLE_TEXT, roleStance, teamOpenRoles } from '../engine/roles';
import { planStageObjectives } from '../engine/objectives';
import { buildStageFromCalendarEvent, getSeasonCalendar } from '../data/seasonCalendar';
import { getRidersByTeam, getTeamById } from '../data/teamsAndRiders';
import { formatRole, formatTierLabel } from '../utils/format';
import { asRider } from '../engine/protege';
import { loyaltyText, perkOf, PERK_TEXT } from '../engine/teamPerks';
import { ProtegeActions, ProtegeCard } from './ProtegeCard';
import { besideProject, isProjectOpen, projectChoices, projectFee, projectStatus, projectTitle } from '../engine/project';
import { GoalList, goalRewardText, ProjectChoice, ProjectWorth } from './GoalList';
import { CrewMoveNote, CrewPanel } from './CrewPanel';
import { SetupSteps } from './SetupSteps';
import { cx, formatEuro, letteringOn, Modal, Page, Panel, TeamBadge } from './ui';

type OfferTab = 'terms' | 'roles' | 'goals';

const OFFER_TABS: ReadonlyArray<{ id: OfferTab; label: string }> = [
  { id: 'terms', label: 'Terms & Pay' },
  { id: 'roles', label: 'Role & Tasks' },
  { id: 'goals', label: 'Goals & Squad' },
];

const RATING_LABELS: Record<keyof ProRider['ratings'], string> = {
  flat: 'FLT',
  mountain: 'MTN',
  hills: 'HLL',
  sprint: 'SPR',
  accel: 'ACC',
  tt: 'TT',
  cobbles: 'COB',
  stamina: 'STA',
  recovery: 'REC',
};

function topRatings(r: ProRider): [string, number][] {
  return (Object.entries(r.ratings) as [keyof ProRider['ratings'], number][])
    .sort((a, b) => b[1] - a[1])
    .slice(0, 2)
    .map(([k, v]) => [RATING_LABELS[k], v]);
}

interface ContractViewProps {
  protegeActions: ProtegeActions;
  career: CareerState;
  /** Helpers taught, let go or picked to come along. */
  onCrewChange: (next: CareerState) => void;
  /** An offer that was changed at the table, to be kept until one is signed. */
  onNegotiated: (offer: ContractOffer) => void;
  onSignContract: (offer: ContractOffer, projectId?: ProjectId) => void;
}

export const ContractView: React.FC<ContractViewProps> = ({ career, onNegotiated, onSignContract, protegeActions, onCrewChange }) =>
  career.contract ? <SignedContract protegeActions={protegeActions} onCrewChange={onCrewChange} career={career} contract={career.contract} /> : <Offers career={career} onCrewChange={onCrewChange} onNegotiated={onNegotiated} onSignContract={onSignContract} />;

const Squad: React.FC<{ teamId: string; protege?: Protege | null }> = ({ teamId, protege }) => (
  <ul className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
    {getRidersByTeam(teamId).slice(0, 6).map((r, i) => (i === 4 && protege ? asRider(protege, r) : r)).map((r) => (
      <li key={r.id} className="rounded-lg bg-well border border-rule/50 px-3 py-2 flex items-center justify-between gap-2">
        <div className="min-w-0">
          <div className={cx('leading-tight', r.isStar ? 'font-bold text-hi' : 'font-semibold text-hi')}>{r.name}</div>
          <div className="text-[13.5px] text-mid">{formatRole(r.role)}</div>
        </div>
        <div className="flex items-center gap-1 shrink-0">
          {topRatings(r).map(([code, val]) => (
            <span key={code} className="rounded bg-card border border-rule/50 px-1.5 py-0.5 font-mono text-[13px] font-bold text-hi tabular-nums">
              {code} <span className="text-maillot">{val}</span>
            </span>
          ))}
        </div>
      </li>
    ))}
  </ul>
);

const Terms: React.FC<{ role: string; fee: number; bonus: number }> = ({ role, fee, bonus }) => (
  <dl className="grid grid-cols-3 gap-2 sm:gap-4">
    {[
      ['Your role', formatRole(role)],
      ['Fee per race', formatEuro(fee)],
      ['Extra prize for a win', `${bonus}%`],
    ].map(([k, v]) => (
      <div key={k} className="min-w-0 rounded-lg bg-well border border-rule/50 px-2.5 sm:px-3.5 py-2.5">
        <dt className="text-[13.5px] text-mid">{k}</dt>
        <dd className="font-display text-[19px] sm:text-title font-bold text-hi tabular-nums leading-tight mt-0.5">{v}</dd>
      </div>
    ))}
  </dl>
);

const TeamPerk: React.FC<{ teamId: string; loyalty?: string | null }> = ({ teamId, loyalty }) => {
  const perk = perkOf(teamId);
  if (!perk) return null;
  return (
    <div className="rounded-lg bg-card border border-rule/50 px-4 py-3">
      <h3 className="font-display text-lead font-bold mb-1">What this team gives you</h3>
      <p className="text-meta">{PERK_TEXT[perk].text}</p>
      {loyalty && <p className="mt-1 text-meta text-good font-semibold">{loyalty}</p>}
    </div>
  );
};

const SignedContract: React.FC<{ career: CareerState; contract: ContractOffer; protegeActions: ProtegeActions; onCrewChange: (next: CareerState) => void }> = ({ career, contract, protegeActions, onCrewChange }) => {
  const team = getTeamById(contract.teamId);
  return (
    <Page narrow>
      <div className="flex items-center gap-5">
        <TeamBadge team={team} large />
        <div>
          <h1 className="font-display text-hero font-extrabold">{team.name}</h1>
          <p className="text-mid text-lead">
            Signed for {getSeasonYear(career.seasonNumber)}, {formatTierLabel(team.tier)}. {career.seasonCompleted ? 'New offers come after the season review.' : 'New offers come when the season is over.'}
          </p>
        </div>
      </div>
      <Panel className="space-y-4">
        <Terms role={career.role} fee={contract.salaryPerRace} bonus={contract.winBonusPct} />
        <p className="text-mid">{ROLE_TEXT[career.role]}</p>
        <TeamPerk teamId={team.id} />
      </Panel>
      <CrewPanel career={career} onChange={onCrewChange} />
      <ProtegeCard career={career} {...protegeActions} />
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 items-start">
        <Panel title="Goals for the season" aside="Set by the manager when you signed">
          {career.seasonGoals.length > 0 ? <GoalList career={career} showRewards /> : <p className="text-mid">No goals were set for this season.</p>}
        </Panel>
        <Panel title="Teammates">
          <Squad teamId={team.id} protege={career.protege} />
        </Panel>
      </div>
    </Page>
  );
};

const asRole = (role: RiderRole) => (role === 'free_role' ? 'in a free role' : `as ${formatRole(role).toLowerCase()}`);

const STANCE_TEXT = { open: 'Yours if you want it', likely: 'Likely yes', unproven: 'Yes, for 12% less', unlikely: 'Likely no' } as const;

/** Pick a job on the team and see what it means in this season's races before asking for it. */
const RoleTalks: React.FC<{
  career: CareerState;
  offer: ContractOffer;
  answer?: { accepted: boolean; message: string };
  onAsk: (role: RiderRole) => void;
}> = ({ career, offer, answer, onAsk }) => {
  const [viewed, setViewed] = useState<RiderRole>(offer.role);
  useEffect(() => setViewed(offer.role), [offer.id, offer.role]);
  const team = getTeamById(offer.teamId);
  const openSet = new Set<RiderRole>([...teamOpenRoles(team.id), offer.role, 'leader']);
  const roles: RiderRole[] = CONTRACT_ROLES.filter((r) => openSet.has(r));
  const closedRoles = CONTRACT_ROLES.filter((r) => !openSet.has(r));
  const races = useMemo(
    () =>
      getSeasonCalendar(team.tier, career.calendarVariant).map((ev) => ({
        id: ev.id,
        name: ev.name,
        task: planStageObjectives(buildStageFromCalendarEvent(ev), { ...career, role: viewed, teamId: team.id })[0].title,
      })),
    [team, viewed, career]
  );
  const isCurrent = viewed === offer.role;
  const isFree = isRoleSettled(offer, viewed) || (!offer.agreedRoles && isCurrent);
  const isShut = !isFree && Boolean(offer.negotiatedRole);
  const { stance, reason } = roleStance(career, offer, viewed);
  return (
    <div className="space-y-3">
      <h3 className="font-display text-lead font-bold">Open roles at {team.shortName}</h3>
      <div role="group" aria-label="Roles" className="grid grid-cols-2 sm:grid-cols-3 gap-2">
        {roles.map((role) => (
          <button
            key={role}
            type="button"
            aria-pressed={role === viewed}
            onClick={() => setViewed(role)}
            className={cx(
              'rounded-lg px-3 py-2.5 text-left border-2 cursor-pointer transition-colors',
              role === viewed ? 'bg-raised border-maillot' : 'bg-card border-rule/50 hover:border-mid'
            )}
          >
            <span className="block font-semibold">{formatRole(role)}</span>
            <span className={cx('block text-[13.5px]', role === offer.role ? 'text-good font-semibold' : 'text-mid')}>
              {role === offer.role
                ? 'In your offer'
                : isRoleSettled(offer, role)
                  ? 'Yours if you want it'
                  : offer.negotiatedRole
                    ? 'Not on the table'
                    : STANCE_TEXT[roleStance(career, offer, role).stance]}
            </span>
          </button>
        ))}
      </div>
      {closedRoles.length > 0 && (
        <p className="text-[14px] text-mid">
          Not hiring for: {closedRoles.map((r) => formatRole(r).toLowerCase()).join(', ')}.
        </p>
      )}
      <p className="text-meta">{ROLE_TEXT[viewed]}</p>
      <div>
        <h4 className="font-semibold mb-1.5">The coach’s main task in each race</h4>
        <ul className="divide-y divide-rule/35 rounded-lg bg-well border border-rule/45 px-3.5">
          {races.map((r) => (
            <li key={r.id} className="flex flex-wrap justify-between gap-x-4 py-2 text-meta">
              <span className="text-mid">{r.name}</span>
              <span className="font-semibold text-hi">{r.task}</span>
            </li>
          ))}
        </ul>
      </div>
      {!isCurrent && (
        <div>
          <button type="button" className="btn btn-secondary btn-md w-full" disabled={isShut} onClick={() => onAsk(viewed)}>
            {isShut ? 'You have used your request here' : isFree ? `Take the ${formatRole(viewed).toLowerCase()} role` : `Ask to be ${formatRole(viewed).toLowerCase()}`}
          </button>
          {!isShut && (
            <p className="text-meta text-mid mt-2">
              {isFree ? '' : `${STANCE_TEXT[stance]}. `}
              {isRoleSettled(offer, viewed) && offer.agreedRoles?.some((a) => a.role === viewed) ? 'You have already agreed on this.' : reason}
              {!isFree && ' You can ask each team once for a role like this. A no does not cost you the offer.'}
            </p>
          )}
        </div>
      )}
      {answer && (isCurrent || !answer.accepted) && (
        <p className={cx('text-meta', answer.accepted ? 'text-good font-semibold' : 'text-warn font-semibold')} role="status">
          {answer.message}
        </p>
      )}
    </div>
  );
};

const Offers: React.FC<{
  career: CareerState;
  onCrewChange: (next: CareerState) => void;
  onNegotiated: (offer: ContractOffer) => void;
  onSignContract: (offer: ContractOffer, projectId?: ProjectId) => void;
}> = ({ career, onCrewChange, onNegotiated, onSignContract }) => {
  const offers = useMemo(() => generateContractOffers(career), [career]);
  const termsRef = useRef<HTMLElement>(null);
  const [selectedId, setSelectedId] = useState(() => (offers.find((o) => career.reputation >= o.minReputation && !o.withdrawn) ?? offers[0]).id);
  const [tab, setTab] = useState<OfferTab>('terms');
  const [answers, setAnswers] = useState<Record<string, { accepted: boolean; message: string }>>({});

  /** The very first team: a pick between four, with the talks a tap away for who wants them. */
  const isFirst = career.seasonNumber === 1 && career.totals.races === 0;
  const [isTalking, setIsTalking] = useState(!isFirst);

  const isOpen = (o: ContractOffer) => career.reputation >= o.minReputation;
  const open = offers.filter(isOpen);
  const closed = offers.filter((o) => !isOpen(o));
  const offer = offers.find((o) => o.id === selectedId) ?? open[0];
  const team = getTeamById(offer.teamId);
  const bannerInk = letteringOn(team.kit.primary);
  const year = getSeasonYear(career.seasonNumber);
  const outlook = goalReputation(career);
  const rank = rankOf(career);
  const aims = useMemo(() => projectChoices(career, team.id, offer.role), [career, team.id, offer.role]);
  const running = isProjectOpen(career) ? career.project! : null;
  const goesOn = running?.teamId === team.id;
  const yearly = generateSeasonGoals(career, team, offer.role);
  const goals = aims.length > 0 || goesOn ? besideProject(yearly) : yearly;
  const [isPicking, setIsPicking] = useState(false);
  const demand = demandFor(career, team.tier);
  const last = career.seasonHistory[0];
  const hasDelivered = Boolean(last && last.goalsTotal > 0 && last.goalsMet === last.goalsTotal);
  const roleAnswer = answers[`${offer.id}-role`];
  const payAnswer = answers[`${offer.id}-pay`];

  const settle = (topic: 'role' | 'pay', res: { offer: ContractOffer; accepted: boolean; message: string }) => {
    onNegotiated(res.offer);
    setAnswers((a) => ({ ...a, [`${offer.id}-${topic}`]: { accepted: res.accepted, message: res.message } }));
  };

  return (
    <Page>
      {career.seasonNumber === 1 && <SetupSteps current={1} />}
      <div>
        <h1 className="font-display text-hero font-extrabold">Choose your team for {year}</h1>
        <p className="text-lead text-mid mt-2 max-w-[75ch]">
          {career.seasonNumber === 1
            ? 'Four small teams want you for five races. Each gives you something else. You can change team after the season.'
            : outlook.text ?? `Your reputation is ${career.reputation}. The calendar opens when you sign.`}
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-[1fr_1.45fr] gap-5 items-start">
        <div className="space-y-5">
          <div role="group" aria-label="Offers" className="space-y-2">
            {open.map((o) => {
              const t = getTeamById(o.teamId);
              const active = o.id === offer.id;
              const openRoles = teamOpenRoles(t.id);
              return (
                <button
                  key={o.id}
                  type="button"
                  aria-pressed={active}
                  onClick={() => {
                    setSelectedId(o.id);
                    // On a narrow screen the terms are below the whole list
                    if (window.innerWidth < 1024) termsRef.current?.scrollIntoView({ block: 'start', behavior: 'smooth' });
                  }}
                  className={cx(
                    'w-full flex items-center gap-4 rounded-xl px-4 py-3 text-left border-2 cursor-pointer transition-colors overflow-hidden',
                    active ? 'bg-card-hover border-maillot' : 'bg-card border-rule/50 hover:border-mid',
                    o.withdrawn && 'opacity-70'
                  )}
                  style={{ borderLeftWidth: '5px', borderLeftColor: t.kit.primary }}
                >
                  <TeamBadge team={t} />
                  <span className="flex-1 min-w-0">
                    <span className="flex items-center gap-2">
                      <span className="font-semibold truncate text-hi">{t.name}</span>
                      {o.withdrawn && (
                        <span className="px-1.5 py-0.5 rounded bg-bad/20 border border-bad/50 text-bad text-[13px] font-bold uppercase tracking-wider shrink-0">
                          Withdrawn
                        </span>
                      )}
                    </span>
                    <span className="block text-[14px] text-mid">
                      {formatTierLabel(t.tier)}, {t.country}
                      {career.seasonNumber > 1 && t.id === career.teamId ? ', your team last season' : ''}
                    </span>
                    {!isFirst && <span className="block text-[13.5px] text-mid/90 mt-0.5">
                      {o.role === 'leader' ? 'Wants you as leader' : o.hasCaptain ? 'Wants you as a helper, for the most money' : null}
                      {o.role !== 'leader' && !o.hasCaptain && openRoles.map((r) => formatRole(r)).join(' · ')}
                    </span>}
                    {perkOf(t.id) && <span className="block text-[13.5px] text-maillot font-semibold">{PERK_TEXT[perkOf(t.id)!].short}</span>}
                  </span>
                  <span className={cx('font-mono font-bold tabular-nums', o.withdrawn ? 'line-through text-mid' : 'text-hi')}>{formatEuro(o.salaryPerRace)}</span>
                </button>
              );
            })}
          </div>
          {closed.length > 0 && !isFirst && (
            <div>
              <h2 className="font-semibold mb-1.5">Not within reach yet</h2>
              <ul className="space-y-1 text-mid">
                {closed.map((o) => (
                  <li key={o.id} className="flex justify-between gap-4 text-meta">
                    <span>{getTeamById(o.teamId).shortName}</span>
                    <span className="tabular-nums">{o.minReputation - career.reputation} more reputation</span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>

        <section ref={termsRef} className="panel !p-0 overflow-hidden flex flex-col scroll-mt-28">
          {/* Team Kit Banner */}
          <div
            className="relative px-6 py-5 flex items-center gap-4 overflow-hidden"
            style={{ backgroundColor: team.kit.primary, color: bannerInk }}
          >
            <div aria-hidden className="absolute inset-y-0 -right-5 w-28 flex -skew-x-12 opacity-90">
              <span className="flex-1" style={{ backgroundColor: team.kit.secondary }} />
              <span className="flex-1" style={{ backgroundColor: team.kit.accent }} />
            </div>
            <div className="relative flex items-center gap-4 min-w-0">
              <TeamBadge team={team} large />
              <div className="min-w-0">
                <h2 className="font-display text-head font-extrabold leading-tight sm:truncate">{team.name}</h2>
                <p className="font-semibold opacity-85 sm:truncate">
                  {formatTierLabel(team.tier)} · {team.country} · {team.bikeBrand}
                </p>
              </div>
            </div>
          </div>

          <div className="p-5 sm:p-6 space-y-5 flex-1">
            {offer.withdrawn && (
              <div className="rounded-lg bg-bad/15 border-2 border-bad/60 px-4 py-3 text-bad font-semibold" role="alert">
                {team.shortName} withdrew this offer after aggressive pay talks. Select another squad to sign for {year}.
              </div>
            )}

            {!isTalking && (
              <div className="space-y-4">
                <p>{ROLE_TEXT[offer.role]} The team pays you {formatEuro(offer.salaryPerRace)} for each race.</p>
                <TeamPerk teamId={team.id} />
                <button type="button" className="font-semibold min-h-11 underline underline-offset-4 decoration-2 cursor-pointer" onClick={() => setIsTalking(true)}>
                  Ask for another role or more pay
                </button>
              </div>
            )}

            {/* 3 Segmented Tabs */}
            {isTalking && <div role="tablist" aria-label="Contract offer details" className="grid grid-cols-3 gap-1 rounded-lg bg-well border border-rule/50 p-1">
              {OFFER_TABS.map((t) => (
                <button
                  key={t.id}
                  type="button"
                  role="tab"
                  aria-selected={tab === t.id}
                  onClick={() => setTab(t.id)}
                  className={cx(
                    'min-h-10 px-2 rounded-md font-semibold text-meta transition-colors cursor-pointer',
                    tab === t.id ? 'bg-hi text-print shadow-sm' : 'text-mid hover:text-hi'
                  )}
                >
                  {t.label}
                </button>
              ))}
            </div>}

            {isTalking && tab === 'terms' && (
              <div className="space-y-5" role="tabpanel">
                <Terms role={offer.role} fee={offer.salaryPerRace} bonus={offer.winBonusPct} />
                {rank && (
                  <p className="text-mid">
                    Your rank, {rank.name}, adds {Math.round((rank.fee - 1) * 100)}% to every offer. Here that is about {formatEuro(offer.salaryPerRace - offer.salaryPerRace / rank.fee)} a race.
                  </p>
                )}
                {projectFee(career, team.id) > 1 && (
                  <p className="text-good font-semibold">You reached the two-season aim here, so the fee is {Math.round((projectFee(career, team.id) - 1) * 100)}% higher.</p>
                )}
                {running && (
                  <p className="text-mid">
                    {goesOn ? 'Your two-season aim goes on here' : `Your two-season aim with ${getTeamById(running.teamId).shortName} ends if you leave, and nothing is held against you`}: {projectTitle(running)} ({projectStatus(career, running)}).
                  </p>
                )}
                {career.seasonNumber > 1 && offer.teamId !== career.teamId && (
                  <p className="text-mid">A new manager has to get to know you, so trust starts again.</p>
                )}
                {(() => {
                  const canWithdraw = open.filter((o) => !o.withdrawn && o.id !== offer.id).length > 0;
                  const locked = Boolean(offer.negotiatedBonus || offer.withdrawn);
                  return (
                    <div className="space-y-2.5">
                      <div className="flex flex-wrap gap-2.5">
                        <button
                          type="button"
                          className="btn btn-secondary btn-md"
                          disabled={locked}
                          onClick={() => settle('pay', negotiatePayWithRisk(offer, 'modest', career.reputation, trustAtTable(career, team.id), canWithdraw))}
                        >
                          {offer.withdrawn ? 'Offer withdrawn' : offer.negotiatedBonus ? 'Pay is settled' : 'Ask +10% pay (Low risk)'}
                        </button>
                        {!locked && (
                          <button
                            type="button"
                            className="btn btn-secondary btn-md border-warn/70 text-warn hover:bg-warn/10"
                            onClick={() => settle('pay', negotiatePayWithRisk(offer, 'bold', career.reputation, trustAtTable(career, team.id), canWithdraw))}
                          >
                            Push +24% pay (High risk)
                          </button>
                        )}
                      </div>
                      <p className={cx('text-meta', payAnswer ? (payAnswer.accepted ? 'text-good font-semibold' : 'text-bad font-semibold') : 'text-mid')} role="status">
                        {payAnswer
                          ? payAnswer.message
                          : canWithdraw
                          ? 'One pay ask per team. Pushing hard risks losing this offer entirely.'
                          : 'This is your last open offer. A bold ask risks a 5% pay cut, but the offer stays.'}
                      </p>
                    </div>
                  );
                })()}
                <TeamPerk teamId={team.id} loyalty={offer.role === 'leader' ? null : loyaltyText(career, team.id)} />
              </div>
            )}

            {isTalking && tab === 'roles' && (
              <div role="tabpanel">
                <RoleTalks career={career} offer={offer} answer={roleAnswer} onAsk={(role) => settle('role', requestRole(career, offer, role))} />
              </div>
            )}

            {isTalking && tab === 'goals' && (
              <div className="space-y-5" role="tabpanel">
                <div>
                  <h3 className="font-display text-lead font-bold mb-2">The manager’s goals for you {asRole(offer.role)}</h3>
                  {demand > 0 && (
                    <p className="text-mid mb-2">
                      {hasDelivered ? 'You delivered last year, so the team asks for more.' : 'The team still asks for more than from a newcomer.'} Goals pay {demand * 25}% extra.
                    </p>
                  )}
                  <ul className="space-y-2">
                    {(aims.length > 0 || goesOn) && (
                      <li className="rounded-lg bg-well border border-rule/50 px-3.5 py-2.5">
                        <span className="font-semibold text-hi">{goesOn ? projectTitle(running!) : 'An aim for two seasons'}</span>
                        <span className="block text-meta text-mid">{goesOn ? `Two-season aim, ${projectStatus(career, running!)}` : 'You pick one of three when you sign.'}</span>
                      </li>
                    )}
                    {goals.map((g) => (
                      <li key={g.id} className="rounded-lg bg-well border border-rule/50 px-3.5 py-2.5">
                        <span className="font-semibold text-hi">{g.title}</span>
                        <span className="block text-meta text-mid">{goalRewardText(g)}</span>
                      </li>
                    ))}
                  </ul>
                </div>
                <div>
                  <h3 className="font-display text-lead font-bold mb-2">Teammates</h3>
                  <Squad teamId={team.id} />
                </div>
              </div>
            )}
          </div>

          {/* Sticky Sign Footer */}
          <div className="px-5 sm:px-6 pb-5 empty:hidden"><CrewMoveNote career={career} onChange={onCrewChange} teamId={team.id} teamName={team.shortName} /></div>
          <div className="sticky bottom-0 px-5 sm:px-6 py-4 bg-chrome border-t border-rule/60">
            <button
              type="button"
              disabled={Boolean(offer.withdrawn)}
              className="btn btn-primary w-full disabled:opacity-45 disabled:cursor-not-allowed"
              onClick={() => (aims.length > 0 ? setIsPicking(true) : onSignContract(offer))}
            >
              {offer.withdrawn ? 'Offer withdrawn. Choose another team' : isFirst && !isTalking ? `Sign with ${team.shortName}` : `Sign with ${team.shortName} ${asRole(offer.role)}`}
            </button>
          </div>
        </section>
      </div>

      {isPicking && (
        <Modal onClose={() => setIsPicking(false)} title="Pick your aim" subtitle={team.shortName} ariaLabel="Pick a two-season aim" maxWidth="md">
          <p>The manager looks two seasons ahead with you. What do you want to go for together? Your pick signs the contract.</p>
          <ul className="space-y-2.5">
            {aims.map((p) => (
              <li key={p.id}><ProjectChoice project={p} onPick={() => onSignContract(offer, p.id)} /></li>
            ))}
          </ul>
          <ProjectWorth project={aims[0]} />
        </Modal>
      )}
    </Page>
  );
};
