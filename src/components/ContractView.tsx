import React, { useEffect, useMemo, useState } from 'react';
import { Award, CheckCircle2, Handshake, Lock, Shield, TrendingUp } from 'lucide-react';
import { CareerState, ContractOffer } from '../types/game';
import { generateContractOffers, negotiateContractOffer } from '../engine/career';
import { getRidersByTeam, getTeamById } from '../data/teamsAndRiders';
import { formatRole, formatTierLabel } from '../utils/format';

interface ContractViewProps {
  career: CareerState;
  onSignContract: (offer: ContractOffer) => void;
}

export const ContractView: React.FC<ContractViewProps> = ({ career, onSignContract }) => {
  const managerTrust = career.managerTrust ?? 55;
  const initialOffers = useMemo(
    () => generateContractOffers(career),
    [career.reputation, career.seasonNumber, managerTrust]
  );
  const [offers, setOffers] = useState<ContractOffer[]>(initialOffers);
  const [feedback, setFeedback] = useState<Record<string, { accepted: boolean; message: string }>>({});

  useEffect(() => {
    setOffers(initialOffers);
    setFeedback({});
  }, [initialOffers]);

  const handleNegotiate = (offerId: string, demand: 'higher_bonus' | 'leader_role') => {
    const target = offers.find((o) => o.id === offerId);
    if (!target) return;
    const res = negotiateContractOffer(target, demand, career.reputation, managerTrust);
    setOffers((prev) => prev.map((o) => (o.id === offerId ? res.offer : o)));
    setFeedback((f) => ({ ...f, [offerId]: { accepted: res.accepted, message: res.message } }));
  };

  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-6 py-8 space-y-6">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div>
          <div className="inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-yellow-400 mb-1">
            <Handshake className="w-4 h-4" /> Team Negotiations · 2026 Season
          </div>
          <h1 className="font-display text-4xl font-extrabold text-white tracking-wide">
            CHOOSE YOUR SQUAD & ROLE
          </h1>
          <p className="text-slate-400 text-sm mt-1">
            Start as a 19-year-old neo-pro on a UCI Continental team. Earn Reputation to unlock ProTeam and WorldTour offers — all the way to the Tour de France.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3 px-4 py-2.5 rounded-xl bg-slate-900 border border-slate-800 text-sm tabular-nums">
          <div>
            <span className="text-slate-400 mr-1.5">Current Rep:</span>
            <span className="font-mono font-bold text-yellow-400">{career.reputation}</span>
          </div>
          <div className="w-px h-4 bg-slate-700" />
          <div>
            <span className="text-slate-400 mr-1.5">Trust:</span>
            <span className="font-mono font-bold text-sky-400">{managerTrust}/100</span>
          </div>
          <div className="w-px h-4 bg-slate-700" />
          <div>
            <span className="text-slate-400 mr-1.5">Active Team:</span>
            <span className="font-semibold text-white">{getTeamById(career.teamId).shortName}</span>
          </div>
        </div>
      </div>

      {/* Offer Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {offers.map((offer) => {
          const team = getTeamById(offer.teamId);
          const squad = getRidersByTeam(team.id);
          const eligible = career.reputation >= team.minReputation;
          const isCurrent = career.teamId === team.id && career.contract !== null;
          const fb = feedback[offer.id];

          return (
            <div
              key={offer.id}
              className={`rounded-2xl border p-5 flex flex-col gap-4 transition-all ${
                isCurrent
                  ? 'bg-slate-900/90 border-yellow-400/60 shadow-lg shadow-yellow-400/5'
                  : eligible
                  ? 'bg-[#0e1522] border-slate-800 hover:border-slate-700'
                  : 'bg-[#0b1019] border-slate-800/60 opacity-65'
              }`}
            >
              {/* Team Header */}
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-center gap-3">
                  <div
                    className="w-12 h-12 rounded-xl flex items-center justify-center font-display text-lg font-extrabold border border-white/10 shadow-inner"
                    style={{ backgroundColor: team.kit.primary, color: team.kit.secondary === '#f8fafc' && team.kit.primary === '#f8fafc' ? '#0f172a' : team.kit.secondary }}
                  >
                    {team.code}
                  </div>
                  <div>
                    <div className="flex items-center gap-2">
                      <h2 className="font-display text-2xl font-bold text-white leading-tight">
                        {team.name}
                      </h2>
                    </div>
                    <div className="flex items-center gap-2 text-xs text-slate-400 mt-0.5">
                      <span
                        className={`px-2 py-0.5 rounded font-semibold uppercase tracking-wide text-[10px] ${
                          team.tier === 'worldtour'
                            ? 'bg-yellow-400/20 text-yellow-300'
                            : team.tier === 'proteam'
                            ? 'bg-sky-400/20 text-sky-300'
                            : 'bg-emerald-400/20 text-emerald-300'
                        }`}
                      >
                        {formatTierLabel(team.tier)}
                      </span>
                      <span>{team.country}</span>
                      <span>·</span>
                      <span>{team.bikeBrand}</span>
                    </div>
                  </div>
                </div>
                {isCurrent && (
                  <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-yellow-400/20 text-yellow-300 text-xs font-semibold">
                    <CheckCircle2 className="w-3.5 h-3.5" /> Signed
                  </span>
                )}
              </div>

              {/* Terms */}
              <div className="grid grid-cols-3 gap-2 text-center">
                <div className="p-2.5 rounded-xl bg-slate-950 border border-slate-800/80">
                  <div className="text-[10px] uppercase text-slate-500">Role</div>
                  <div className="text-xs font-semibold text-white mt-0.5">{formatRole(offer.role)}</div>
                </div>
                <div className="p-2.5 rounded-xl bg-slate-950 border border-slate-800/80">
                  <div className="text-[10px] uppercase text-slate-500">Race Fee</div>
                  <div className="text-xs font-mono font-bold text-emerald-400 mt-0.5">€{offer.salaryPerRace}</div>
                </div>
                <div className="p-2.5 rounded-xl bg-slate-950 border border-slate-800/80">
                  <div className="text-[10px] uppercase text-slate-500">Win Bonus</div>
                  <div className="text-xs font-mono font-bold text-yellow-400 mt-0.5">+{offer.winBonusPct}%</div>
                </div>
              </div>

              {/* Key Teammates */}
              <div className="text-xs text-slate-400">
                <span className="text-slate-500 uppercase font-semibold tracking-wider text-[10px] block mb-1">
                  2026 Teammates
                </span>
                <div className="flex flex-wrap gap-1.5">
                  {squad.slice(0, 5).map((r) => (
                    <span
                      key={r.id}
                      className={`px-2 py-0.5 rounded-md border text-[11px] ${
                        r.isStar
                          ? 'bg-slate-800 border-yellow-500/40 text-yellow-200 font-medium'
                          : 'bg-slate-900 border-slate-800 text-slate-300'
                      }`}
                    >
                      {r.name}
                    </span>
                  ))}
                </div>
              </div>

              {fb && (
                <div
                  className={`text-xs px-3 py-2 rounded-lg border ${
                    fb.accepted
                      ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-300'
                      : 'bg-amber-500/10 border-amber-500/30 text-amber-200'
                  }`}
                >
                  {fb.message}
                </div>
              )}

              {/* Actions */}
              <div className="mt-auto pt-2 flex flex-wrap gap-2">
                {eligible ? (
                  <>
                    <button
                      onClick={() => handleNegotiate(offer.id, 'higher_bonus')}
                      disabled={Boolean(offer.negotiatedBonus)}
                      className="flex-1 py-2 px-3 rounded-lg bg-slate-800 hover:bg-slate-700 disabled:opacity-40 text-xs font-semibold text-slate-200 border border-slate-700 flex items-center justify-center gap-1.5"
                    >
                      <TrendingUp className="w-3.5 h-3.5 text-emerald-400" /> Ask Bonus
                    </button>
                    <button
                      onClick={() => handleNegotiate(offer.id, 'leader_role')}
                      disabled={Boolean(offer.negotiatedRole) || offer.role === 'leader'}
                      className="flex-1 py-2 px-3 rounded-lg bg-slate-800 hover:bg-slate-700 disabled:opacity-40 text-xs font-semibold text-slate-200 border border-slate-700 flex items-center justify-center gap-1.5"
                    >
                      <Award className="w-3.5 h-3.5 text-yellow-400" /> Ask Leader
                    </button>
                    <button
                      onClick={() => onSignContract(offer)}
                      className="w-full py-2.5 px-4 rounded-xl bg-yellow-400 hover:bg-yellow-300 text-slate-950 font-display text-lg font-extrabold tracking-wide transition-colors flex items-center justify-center gap-2"
                    >
                      <Shield className="w-4 h-4" />
                      {isCurrent ? 'CONFIRM CONTRACT & ENTER SEASON' : `SIGN WITH ${team.shortName.toUpperCase()}`}
                    </button>
                  </>
                ) : (
                  <div className="w-full py-2.5 px-4 rounded-xl bg-slate-900 border border-slate-800 text-slate-400 text-xs flex items-center justify-center gap-2">
                    <Lock className="w-3.5 h-3.5" />
                    Requires {team.minReputation} UCI Reputation ({team.minReputation - career.reputation} more needed)
                  </div>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};
