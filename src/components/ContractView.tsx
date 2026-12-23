import React, { useEffect, useMemo, useState } from 'react';
import { CareerState, ContractOffer } from '../types/game';
import { generateContractOffers, getSeasonYear, negotiateContractOffer } from '../engine/career';
import { goalReputation } from '../engine/careerDepth';
import { generateSeasonGoals } from '../engine/seasonGoals';
import { getRidersByTeam, getTeamById } from '../data/teamsAndRiders';
import { formatRole, formatTierLabel } from '../utils/format';
import { GoalList, goalRewardText } from './GoalList';
import { SetupSteps } from './SetupSteps';
import { cx, formatEuro, Page, Panel, TeamBadge } from './ui';

interface ContractViewProps {
  career: CareerState;
  onSignContract: (offer: ContractOffer) => void;
}

const ROLE_TEXT: Record<string, string> = {
  leader: 'Teammates ride for you. More is expected.',
  free_role: 'You may ride for your own result, and help when asked.',
  puncheur: 'You are the rider for short, steep finishes.',
  domestique: 'You help the leader first.',
};

export const ContractView: React.FC<ContractViewProps> = ({ career, onSignContract }) =>
  career.contract ? <SignedContract career={career} contract={career.contract} /> : <Offers career={career} onSignContract={onSignContract} />;

const Squad: React.FC<{ teamId: string }> = ({ teamId }) => (
  <ul className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-1">
    {getRidersByTeam(teamId).slice(0, 6).map((r) => (
      <li key={r.id}>
        <span className={r.isStar ? 'font-semibold' : ''}>{r.name}</span>
        <span className="text-meta text-mid">, {formatRole(r.role).toLowerCase()}</span>
      </li>
    ))}
  </ul>
);

const Terms: React.FC<{ role: string; fee: number; bonus: number }> = ({ role, fee, bonus }) => (
  <dl className="grid grid-cols-3 gap-5">
    {[
      ['Your role', formatRole(role)],
      ['Fee per race', formatEuro(fee)],
      ['Extra prize for a win', `${bonus}%`],
    ].map(([k, v]) => (
      <div key={k}>
        <dt className="text-meta text-mid">{k}</dt>
        <dd className="font-display text-title font-bold">{v}</dd>
      </div>
    ))}
  </dl>
);

const SignedContract: React.FC<{ career: CareerState; contract: ContractOffer }> = ({ career, contract }) => {
  const team = getTeamById(contract.teamId);
  return (
    <Page narrow>
      <div className="flex items-center gap-5">
        <TeamBadge team={team} large />
        <div>
          <h1 className="font-display text-hero font-extrabold">{team.name}</h1>
          <p className="text-mid text-lead">
            Signed for {getSeasonYear(career.seasonNumber)}, {formatTierLabel(team.tier)}. New offers come when the season is over.
          </p>
        </div>
      </div>
      <Panel>
        <Terms role={career.role} fee={contract.salaryPerRace} bonus={contract.winBonusPct} />
        <p className="text-mid mt-3">{ROLE_TEXT[career.role] ?? ''}</p>
      </Panel>
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 items-start">
        <Panel title="Goals for the season" aside="Set by the manager when you signed">
          {career.seasonGoals.length > 0 ? <GoalList career={career} showRewards /> : <p className="text-mid">No goals were set for this season.</p>}
        </Panel>
        <Panel title="Teammates">
          <Squad teamId={team.id} />
        </Panel>
      </div>
    </Page>
  );
};

const Offers: React.FC<{ career: CareerState; onSignContract: (offer: ContractOffer) => void }> = ({ career, onSignContract }) => {
  const managerTrust = career.managerTrust;
  const initial = useMemo(() => generateContractOffers(career), [career]);
  const [offers, setOffers] = useState<ContractOffer[]>(initial);
  const [selectedId, setSelectedId] = useState(() => (initial.find((o) => career.reputation >= o.minReputation) ?? initial[0]).id);
  const [answers, setAnswers] = useState<Record<string, { accepted: boolean; message: string }>>({});

  useEffect(() => {
    setOffers(initial);
    setAnswers({});
  }, [initial]);

  const isOpen = (o: ContractOffer) => career.reputation >= o.minReputation;
  const open = offers.filter(isOpen);
  const closed = offers.filter((o) => !isOpen(o));
  const offer = offers.find((o) => o.id === selectedId) ?? open[0];
  const team = getTeamById(offer.teamId);
  const year = getSeasonYear(career.seasonNumber);
  const outlook = goalReputation(career);
  const goals = generateSeasonGoals(career, team, offer.role);
  const answer = answers[offer.id];

  const ask = (demand: 'higher_bonus' | 'leader_role') => {
    const res = negotiateContractOffer(offer, demand, career.reputation, managerTrust);
    setOffers((prev) => prev.map((o) => (o.id === offer.id ? res.offer : o)));
    setAnswers((a) => ({ ...a, [offer.id]: { accepted: res.accepted, message: res.message } }));
  };

  return (
    <Page>
      {career.seasonNumber === 1 && <SetupSteps current={1} />}
      <div>
        <h1 className="font-display text-hero font-extrabold">Choose your team for {year}</h1>
        <p className="text-lead text-mid mt-2 max-w-[75ch]">
          {career.seasonNumber === 1
            ? `You are ${career.age} and new to the sport. A Continental team gives you five races to show what you can do.`
            : outlook.text ?? `Your reputation is ${career.reputation}. The calendar opens when you sign.`}
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-[1fr_1.45fr] gap-5 items-start">
        <div className="space-y-5">
          <div role="group" aria-label="Offers" className="space-y-2">
            {open.map((o) => {
              const t = getTeamById(o.teamId);
              const active = o.id === offer.id;
              return (
                <button
                  key={o.id}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setSelectedId(o.id)}
                  className={cx(
                    'w-full flex items-center gap-4 rounded-md px-4 py-3 text-left border-2',
                    active ? 'bg-raised border-hi' : 'bg-panel border-panel hover:border-rule'
                  )}
                >
                  <TeamBadge team={t} />
                  <span className="flex-1 min-w-0">
                    <span className="block font-semibold truncate">{t.name}</span>
                    <span className="block text-meta text-mid">
                      {formatTierLabel(t.tier)}, {t.country}
                      {career.seasonNumber > 1 && t.id === career.teamId ? ', your team last season' : ''}
                    </span>
                  </span>
                  <span className="font-semibold">{formatEuro(o.salaryPerRace)}</span>
                </button>
              );
            })}
          </div>
          {closed.length > 0 && (
            <div>
              <h2 className="font-semibold mb-1.5">Not within reach yet</h2>
              <ul className="space-y-1 text-mid">
                {closed.map((o) => (
                  <li key={o.id} className="flex justify-between gap-4">
                    <span>{getTeamById(o.teamId).shortName}</span>
                    <span>{o.minReputation - career.reputation} more reputation</span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>

        <Panel className="space-y-6">
          <div className="flex items-center gap-4">
            <TeamBadge team={team} large />
            <div>
              <h2 className="font-display text-head font-extrabold">{team.name}</h2>
              <p className="text-mid">{formatTierLabel(team.tier)}, {team.country}, rides {team.bikeBrand}</p>
            </div>
          </div>
          <div>
            <Terms role={offer.role} fee={offer.salaryPerRace} bonus={offer.winBonusPct} />
            <p className="text-mid mt-2">
              {ROLE_TEXT[offer.role] ?? ''}
              {career.seasonNumber > 1 && offer.teamId !== career.teamId && ' A new manager has to get to know you, so trust starts again.'}
            </p>
          </div>
          <div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <button type="button" className="btn btn-secondary" disabled={Boolean(offer.negotiatedBonus)} onClick={() => ask('higher_bonus')}>
                {offer.negotiatedBonus ? 'Pay is settled' : 'Ask for better pay'}
              </button>
              <button
                type="button"
                className="btn btn-secondary"
                disabled={Boolean(offer.negotiatedRole) || offer.role === 'leader'}
                onClick={() => ask('leader_role')}
              >
                {offer.role === 'leader' ? 'You are leader' : offer.negotiatedRole ? 'Role is settled' : 'Ask to be leader'}
              </button>
            </div>
            <p className={cx('text-meta mt-2', answer ? (answer.accepted ? 'text-good' : 'text-warn') : 'text-mid')} role="status">
              {answer ? answer.message : 'You can ask for each once. A no does not cost you the offer.'}
            </p>
          </div>
          <div>
            <h3 className="font-display text-lead font-bold mb-2">The manager’s goals for you</h3>
            <ul className="space-y-2">
              {goals.map((g) => (
                <li key={g.id}>
                  <span className="font-semibold">{g.title}</span>
                  <span className="block text-meta text-mid">{goalRewardText(g)}</span>
                </li>
              ))}
            </ul>
          </div>
          <div>
            <h3 className="font-display text-lead font-bold mb-2">Teammates</h3>
            <Squad teamId={team.id} />
          </div>
          <button type="button" className="btn btn-primary w-full" onClick={() => onSignContract(offer)}>
            Sign with {team.shortName}
          </button>
        </Panel>
      </div>
    </Page>
  );
};
