/** What the teams put on the table between two seasons, and how it can be talked up. */
import { getTeamById, getTeamsByTier } from '../data/teamsAndRiders';
import { CareerState, ContractOffer, RiderRole, Team } from '../types/game';
import { formatRole } from '../utils/format';
import { NEW_TEAM_TRUST, TIER_ORDER } from './career';
import { goalReputation } from './careerDepth';
import { projectFee } from './project';
import { teamOpenRoles } from './roles';
import { promisedTeamId } from './seasonEvents';
import { rankFee } from './standing';
import { BUDGET_FEE, LOYAL_YEARS, perkOf } from './teamPerks';

const leaderFeeMult = (team: Team) => (team.baseSalary + 140) / team.baseSalary;
/** Teams that hand a proven leader the captaincy, and how much more the richest one pays him to give it up. */
const LEADER_SEATS = 3;
const RICH_HELPER_FEE = 1.25;

/**
 * What teams of one level come with for a rider who met every goal: a few let him lead, while the richest one pays
 * more than any of them for a helper. Teams left out make their usual offer.
 */
function termsForProvenLeader(teams: Team[], feeOf: (t: Team) => number, ownTeamId: string | null, hasRichHelper: boolean): Map<string, { role: RiderRole; fee: number }> {
  const byFee = [...teams].sort((a, b) => feeOf(b) - feeOf(a));
  // A team down a level, or the only one that wants him, has nobody better to ride for
  const rich = hasRichHelper ? byFee.find((t) => t.id !== ownTeamId && teams.length > 1) : undefined;
  const leading = byFee.filter((t) => t !== rich).sort((a, b) => Number(b.id === ownTeamId) - Number(a.id === ownTeamId)).slice(0, LEADER_SEATS);
  const terms = new Map(leading.map((t) => [t.id, { role: 'leader' as RiderRole, fee: feeOf(t) * leaderFeeMult(t) }]));
  if (rich) terms.set(rich.id, { role: 'domestique', fee: Math.max(feeOf(rich), ...[...terms.values()].map((t) => t.fee)) * RICH_HELPER_FEE });
  return terms;
}

/**
 * Offers for an unsigned rider, highest tier first. `seasonTier` is the ceiling until a contract is signed.
 */
export function generateContractOffers(career: CareerState): ContractOffer[] {
  const offers: ContractOffer[] = [];
  const standing = goalReputation(career);
  // A place earned last season stands, also with a team one level up
  const promisedId = promisedTeamId(career);
  const top = TIER_ORDER.indexOf(career.seasonTier);
  // Teams two levels down are no real choice any more, unless nobody else wants the rider
  const isWanted = getTeamsByTier(TIER_ORDER[Math.max(0, top - 1)]).some((t) => career.reputation >= t.minReputation);
  const reach = promisedId ? Math.max(top, TIER_ORDER.indexOf(getTeamById(promisedId).tier)) : top;
  const tiers = TIER_ORDER.slice(isWanted ? Math.max(0, top - 1) : 0, reach + 1).reverse();

  for (const tier of tiers) {
    const teams = getTeamsByTier(tier);
    const isOpen = (t: Team) => career.reputation >= t.minReputation || t.id === promisedId;
    // Continental: a diverse mix of Danish, Norwegian, German, Dutch, Belgian, and French teams.
    // Above that: every team at the top level that wants the rider and the nearest one out of reach, and two from the level below.
    const pickIds =
      tier === 'continental' && tiers.length === 1
        ? ['coloquick', 'coop-repsol', 'rembe-radnet', 'groupama-conti', 'visma-dev', 'bhs-bornholm']
        : [
            ...teams.filter(isOpen).sort((a, b) => b.minReputation - a.minReputation).slice(0, tier === career.seasonTier ? undefined : 2),
            ...teams.filter((t) => !isOpen(t)).sort((a, b) => a.minReputation - b.minReputation).slice(0, tier === career.seasonTier ? 1 : 0),
          ].map((t) => t.id);
    // The current team can always be renewed
    if (career.teamId && !pickIds.includes(career.teamId) && teams.some((t) => t.id === career.teamId)) {
      pickIds.push(career.teamId);
    }

    const feeOf = (t: Team) => t.baseSalary * (perkOf(t.id) === 'budget' ? BUDGET_FEE : 1);
    const wanting = pickIds.flatMap((id) => teams.find((t) => t.id === id && career.reputation >= t.minReputation) ?? []);
    const proven = standing.provenLeader ? termsForProvenLeader(wanting, feeOf, career.teamId, tier === career.seasonTier) : null;
    for (const id of pickIds) {
      const team = teams.find((t) => t.id === id) ?? getTeamById(id);
      if (!team) continue;
      const eligible = isOpen(team);
      const terms = proven?.get(id);
      const openRoles = teamOpenRoles(team.id);
      const defaultRole: RiderRole = openRoles.includes('free_role')
        ? 'free_role'
        : openRoles.find((r) => r !== 'domestique') ?? openRoles[0] ?? 'domestique';
      const role: RiderRole =
        !eligible
          ? 'domestique'
          : terms
          ? terms.role
          : tier === 'continental' && career.reputation > 90
          ? 'leader'
          : tier === 'proteam' && career.reputation > 260 && openRoles.includes('breakaway')
          ? 'breakaway'
          : defaultRole;
      offers.push({
        id: `offer-${team.id}-s${career.seasonNumber}`,
        teamId: team.id,
        role,
        winBonusPct: role === 'leader' ? 35 : role === 'free_role' ? 25 : 15,
        salaryPerRace: Math.round((terms?.fee ?? feeOf(team) * (role === 'leader' ? leaderFeeMult(team) : 1)) * standing.payMult * rankFee(career) * projectFee(career, team.id)),
        hasBudgetFee: perkOf(team.id) === 'budget' || undefined,
        racesPerSeason: 5,
        minReputation: id === promisedId ? Math.min(career.reputation, team.minReputation) : team.minReputation,
        hasCaptain: terms?.role === 'domestique' || undefined,
        summary: terms?.role === 'domestique'
          ? `${team.shortName} (${team.country}) have their captain and pay the most of all. You would be a helper.`
          : eligible
          ? `${team.shortName} (${team.country}) offers a ${formatRole(role).toLowerCase()} slot on ${team.bikeBrand} bikes.`
          : `Requires ${team.minReputation} UCI Reputation to unlock this seat.`,
        negotiated: false,
        roleFeeMult: terms?.role === 'domestique' ? terms.fee / feeOf(team) : role === 'leader' ? leaderFeeMult(team) : 1,
      });
    }
  }
  // What was said at the table stands, also after a look at another page
  return offers.map((o) => career.offerTalks?.[o.id] ?? o);
}

/** Keeps the outcome of a negotiation until a contract is signed. */
export const keepOfferTalks = (career: CareerState, offer: ContractOffer): CareerState => ({
  ...career,
  offerTalks: { ...career.offerTalks, [offer.id]: offer },
});

/** How far a manager trusts the rider at the negotiating table. Only his own manager knows what he is worth. */
export const trustAtTable = (career: Pick<CareerState, 'teamId' | 'managerTrust'>, teamId: string): number =>
  career.teamId === teamId ? career.managerTrust : NEW_TEAM_TRUST;

/**
 * Simple realistic negotiation counter-offer: push for a higher role or bonus.
 */
export function negotiateContractOffer(
  offer: ContractOffer,
  demand: 'higher_bonus' | 'leader_role',
  reputation: number,
  managerTrust = 55,
  yearsTogether = 0
): { offer: ContractOffer; accepted: boolean; message: string } {
  const team = getTeamById(offer.teamId);
  const margin = reputation - team.minReputation;

  if (demand === 'higher_bonus') {
    if (offer.negotiatedBonus) {
      return { offer, accepted: false, message: 'Bonus terms are already closed on this offer.' };
    }
    if (margin >= 15 || team.tier === 'continental') {
      return {
        offer: {
          ...offer,
          winBonusPct: offer.winBonusPct + 12,
          salaryPerRace: Math.round(offer.salaryPerRace * 1.12),
          bonusRaisePct: 12,
          negotiatedBonus: true,
          negotiated: Boolean(offer.negotiatedRole),
          acceptedCounter: true,
        },
        accepted: true,
        message: `${team.shortName} accepted! +12% win bonus and higher race fee.`,
      };
    }
    return {
      offer: {
        ...offer,
        negotiatedBonus: true,
        negotiated: Boolean(offer.negotiatedRole),
        acceptedCounter: false,
      },
      accepted: false,
      message: `${team.shortName} held firm: earn more reputation before demanding extra cash.`,
    };
  }

  // Leader role demand
  if (offer.hasCaptain) return { offer, accepted: false, message: `${team.shortName} already have a captain.` };
  if (offer.negotiatedRole) {
    return { offer, accepted: false, message: 'Team leadership terms are already closed on this offer.' };
  }
  if (margin >= 50 || yearsTogether >= LOYAL_YEARS || (team.tier === 'continental' && (reputation >= 60 || managerTrust >= 70))) {
    return {
      offer: {
        ...offer,
        role: 'leader',
        winBonusPct: Math.max(offer.winBonusPct, 32),
        negotiatedRole: true,
        negotiated: Boolean(offer.negotiatedBonus),
        acceptedCounter: true,
      },
      accepted: true,
      message: `${team.shortName} promoted you to Protected Leader!`,
    };
  }
  return {
    offer: {
      ...offer,
      negotiatedRole: true,
      negotiated: Boolean(offer.negotiatedBonus),
      acceptedCounter: false,
    },
    accepted: false,
    message: `${team.shortName} wants to see more results before handing you team leadership.`,
  };
}

/**
 * Risk-aware pay negotiation: modest +10% (low risk) or bold +24% (high risk of offer withdrawal).
 * When `canWithdraw` is false (last available offer), a failed bold push trims pay instead of soft-locking.
 */
export function negotiatePayWithRisk(
  offer: ContractOffer,
  level: 'modest' | 'bold',
  reputation: number,
  managerTrust = 55,
  canWithdraw = true,
  roll = Math.random()
): { offer: ContractOffer; accepted: boolean; withdrawn: boolean; message: string } {
  const team = getTeamById(offer.teamId);
  if (offer.withdrawn) {
    return { offer, accepted: false, withdrawn: true, message: `${team.shortName} has already pulled this offer.` };
  }
  if (offer.negotiatedBonus) {
    return { offer, accepted: false, withdrawn: false, message: 'Pay terms are already closed on this offer.' };
  }
  const margin = reputation - team.minReputation;
  const leverage = margin + (managerTrust - 55) * 0.6;

  if (level === 'modest') {
    const ok = leverage >= 10 || (team.tier === 'continental' && roll < 0.72);
    if (ok) {
      return {
        offer: {
          ...offer,
          winBonusPct: offer.winBonusPct + 10,
          salaryPerRace: Math.round(offer.salaryPerRace * 1.1),
          bonusRaisePct: (offer.bonusRaisePct ?? 0) + 10,
          negotiatedBonus: true,
          negotiated: Boolean(offer.negotiatedRole),
          acceptedCounter: true,
        },
        accepted: true,
        withdrawn: false,
        message: `${team.shortName} accepted! +10% race fee and +10% win bonus.`,
      };
    }
    return {
      offer: {
        ...offer,
        negotiatedBonus: true,
        negotiated: Boolean(offer.negotiatedRole),
        acceptedCounter: false,
      },
      accepted: false,
      withdrawn: false,
      message: `${team.shortName} held firm: earn more reputation before asking for extra pay.`,
    };
  }

  // Bold (+24% fee, +20% win bonus) — high risk
  const boldOk = leverage >= 45 || (team.tier === 'continental' && leverage >= 15 && roll < 0.45);
  if (boldOk) {
    return {
      offer: {
        ...offer,
        winBonusPct: offer.winBonusPct + 20,
        salaryPerRace: Math.round(offer.salaryPerRace * 1.24),
        bonusRaisePct: (offer.bonusRaisePct ?? 0) + 20,
        negotiatedBonus: true,
        negotiated: Boolean(offer.negotiatedRole),
        acceptedCounter: true,
      },
      accepted: true,
      withdrawn: false,
      message: `${team.shortName} met your big demand! +24% race fee and +20% win bonus.`,
    };
  }
  if (canWithdraw && (leverage < 20 || roll >= 0.35)) {
    return {
      offer: {
        ...offer,
        withdrawn: true,
        negotiatedBonus: true,
        negotiated: true,
        acceptedCounter: false,
      },
      accepted: false,
      withdrawn: true,
      message: `${team.shortName} withdrew their offer. You asked for too much. Look at another squad.`,
    };
  }
  return {
    offer: {
      ...offer,
      salaryPerRace: Math.round(offer.salaryPerRace * 0.95),
      negotiatedBonus: true,
      negotiated: Boolean(offer.negotiatedRole),
      acceptedCounter: false,
    },
    accepted: false,
    withdrawn: false,
    message: `${team.shortName} rejected your hardball demand and trimmed the fee by 5%.`,
  };
}
