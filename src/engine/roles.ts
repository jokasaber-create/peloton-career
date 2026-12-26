import { CareerState, ContractOffer, RiderRole } from '../types/game';
import { getRidersByTeam, getTeamById } from '../data/teamsAndRiders';
import { negotiateContractOffer, trustAtTable } from './career';
import { LOYAL_YEARS, yearsWith } from './teamPerks';

/** The jobs a rider can ask for when signing, from the most to the least shared. */
export const CONTRACT_ROLES = ['domestique', 'free_role', 'breakaway', 'sprinter', 'climber', 'leader'] as const;

const TEAM_OPEN_ROLES: Record<string, RiderRole[]> = {
  // Continental squads — distinct recruitment needs so team choice matters
  coloquick: ['domestique', 'free_role', 'breakaway', 'sprinter'],
  'bhs-bornholm': ['domestique', 'sprinter', 'breakaway'],
  'airtox-carl-ras': ['breakaway', 'free_role', 'domestique'],
  'give-steel': ['domestique', 'breakaway'],
  'visma-dev': ['domestique', 'climber'],
  'lotto-dev': ['domestique', 'sprinter', 'free_role'],
  'coop-repsol': ['domestique', 'climber', 'breakaway'],
  'rembe-radnet': ['domestique', 'breakaway', 'sprinter'],
  'groupama-conti': ['domestique', 'climber', 'free_role'],
  // ProTeam squads
  tudor: ['domestique', 'sprinter', 'breakaway'],
  q365: ['domestique', 'climber', 'free_role'],
  'unibet-rose': ['breakaway', 'free_role', 'sprinter'],
  totalenergies: ['domestique', 'breakaway', 'climber'],
  'flanders-baloise': ['domestique', 'breakaway'],
  cofidis: ['domestique', 'climber', 'sprinter'],
};

const DEFAULT_OPEN_ROLES: RiderRole[] = ['domestique', 'breakaway', 'free_role'];

/** Open roles recruited by a specific team (leader is shown separately once reputation allows). */
export function teamOpenRoles(teamId: string): RiderRole[] {
  return [...(TEAM_OPEN_ROLES[teamId] ?? DEFAULT_OPEN_ROLES)];
}

/** True if this team currently recruits for the given role (or if it is the offer's role / leader). */
export function isRoleOfferedByTeam(teamId: string, role: RiderRole, offerRole?: RiderRole): boolean {
  if (role === offerRole || role === 'leader') return true;
  return teamOpenRoles(teamId).includes(role);
}

export const ROLE_TEXT: Record<RiderRole, string> = {
  domestique: 'You work for the captain: pull on the front, stay close, bring back breaks. Best fee, small win bonus.',
  free_role: 'You may ride for your own result, and help when asked.',
  breakaway: 'Your job is to get up the road. What counts is time in front of the bunch, not your place on the line.',
  sprinter: 'You are there for the sprints and the fast finishes. On mountain days you look after the captain.',
  climber: 'You ride for the climbs and the summit finishes. On flat days you look after the captain.',
  leader: 'Teammates ride for you. More is expected.',
  puncheur: 'You are the rider for short, steep finishes.',
  tt_specialist: 'You are the rider for the races against the clock.',
};

/** Extra prize for a win that goes with each job, before any raise. */
const ROLE_BONUS: Record<RiderRole, number> = {
  domestique: 15, free_role: 25, breakaway: 25, sprinter: 30, climber: 30, leader: 32, puncheur: 15, tt_specialist: 25,
};
const HELPER_FEE = 1.1;
/** What a team pays while the rider still has to prove he is right for the job. */
const UNPROVEN_FEE = 0.88;
/** Reputation above the team’s minimum that beats having someone else in the job already. */
const CLEAR_MARGIN = 40;

export type RoleStance = 'open' | 'likely' | 'unproven' | 'unlikely';

type Applicant = Pick<CareerState, 'calibration' | 'abilities' | 'totals' | 'reputation' | 'teamId' | 'managerTrust'> & Partial<Pick<CareerState, 'seasonHistory'>>;

/** Whether the numbers or results point to this job. */
export function suitsRole(career: Pick<Applicant, 'calibration' | 'abilities' | 'totals'>, role: 'sprinter' | 'climber'): boolean {
  const { power6s, power20m, ftp, weightKg } = career.calibration;
  const terrain = career.totals.terrainTop10s;
  if (role === 'sprinter') {
    return (
      power6s / Math.max(1, power20m) >= 3.55 ||
      career.abilities.sprintExplosiveness >= 3 ||
      terrain.some((t) => t !== 'tt' && t !== 'hills' && t !== 'alpine')
    );
  }
  return ftp / weightKg >= 3.7 || career.abilities.climbingEfficiency >= 3 || terrain.includes('alpine') || terrain.includes('hills');
}

const teamStar = (teamId: string, role: RiderRole) => getRidersByTeam(teamId).find((r) => r.isStar && r.role === role);

/** How the manager looks at the request, and why. The answer in `requestRole` follows from this. */
export function roleStance(career: Applicant, offer: ContractOffer, role: RiderRole): { stance: RoleStance; reason: string } {
  const team = getTeamById(offer.teamId);
  if (role === 'domestique') return { stance: 'open', reason: 'Every team needs helpers, and pays 10% more per race for one.' };
  if (role === 'free_role') return { stance: 'open', reason: 'The team is happy to let you find your place.' };
  if (role === 'breakaway') return { stance: 'open', reason: 'A rider who goes in breaks saves the others from chasing.' };
  if (role === 'sprinter' || role === 'climber') {
    const noun = role === 'sprinter' ? 'sprinter' : 'climber';
    const star = teamStar(offer.teamId, role);
    const isTaken = star !== undefined && career.reputation - team.minReputation < CLEAR_MARGIN;
    const fits = suitsRole(career, role);
    if (fits && !isTaken) return { stance: 'likely', reason: `Your numbers or results are those of a ${noun}.` };
    if (fits) return { stance: 'unproven', reason: `${star!.name} already has that job here.` };
    if (isTaken && team.tier !== 'continental') return { stance: 'unlikely', reason: `${star!.name} has that job, and you have not shown you are a ${noun}.` };
    return {
      stance: 'unproven',
      reason: `You have not shown you are a ${noun} yet. ${role === 'sprinter' ? 'A stronger sprint or a top 10 on the flat' : 'More climbing power or a top 10 in the hills'} would.`,
    };
  }
  if (offer.hasCaptain) return { stance: 'unlikely', reason: 'They already have a captain and want you to ride for him.' };
  if (yearsWith({ seasonHistory: career.seasonHistory ?? [] }, offer.teamId) >= LOYAL_YEARS) {
    return { stance: 'likely', reason: 'You have been here long enough to lead.' };
  }
  const wouldAgree = negotiateContractOffer({ ...offer, negotiatedRole: false }, 'leader_role', career.reputation, trustAtTable(career, offer.teamId)).accepted;
  return wouldAgree
    ? { stance: 'likely', reason: 'Your reputation is good enough to lead this team.' }
    : { stance: 'unlikely', reason: 'They want to see more results before the team rides for you.' };
}

function termsFor(offer: ContractOffer, role: RiderRole, feeMult: number): ContractOffer {
  return {
    ...offer,
    role,
    salaryPerRace: Math.round((offer.salaryPerRace / (offer.roleFeeMult ?? 1)) * feeMult),
    roleFeeMult: feeMult,
    winBonusPct: ROLE_BONUS[role] + (offer.bonusRaisePct ?? 0),
  };
}

/** Whether the rider can switch to this job without using the one request he has. */
export function isRoleSettled(offer: ContractOffer, role: RiderRole): boolean {
  return role === 'domestique' || role === 'free_role' || role === 'breakaway' || Boolean(offer.agreedRoles?.some((a) => a.role === role));
}

/**
 * Asks for a job on the team. Jobs that every team hands out, and those already agreed, can be switched between freely.
 * Sprinter, climber and leader have to be asked for, once per offer. A no leaves the offer as it was.
 */
export function requestRole(
  career: Applicant,
  current: ContractOffer,
  role: RiderRole
): { offer: ContractOffer; accepted: boolean; message: string } {
  const team = getTeamById(current.teamId);
  // What the team came with stays on the table
  const offer: ContractOffer = current.agreedRoles
    ? current
    : { ...current, agreedRoles: [{ role: current.role, feeMult: current.roleFeeMult ?? 1, winBonusPct: current.winBonusPct - (current.bonusRaisePct ?? 0) }] };
  const agreed = offer.agreedRoles!.find((a) => a.role === role);
  if (agreed) {
    const next = termsFor(offer, role, agreed.feeMult);
    return { offer: { ...next, winBonusPct: agreed.winBonusPct + (offer.bonusRaisePct ?? 0) }, accepted: true, message: `You are back to the terms you agreed for this job.` };
  }
  if (isRoleSettled(offer, role)) {
    return {
      offer: termsFor(offer, role, role === 'domestique' ? HELPER_FEE : 1),
      accepted: true,
      message: `${team.shortName} agreed.${role === 'domestique' ? ' Your race fee goes up 10%.' : ''}`,
    };
  }
  if (offer.negotiatedRole) {
    return { offer, accepted: false, message: 'You have already asked this team for a bigger role.' };
  }
  const { stance, reason } = roleStance(career, offer, role);
  const asked = { ...offer, negotiatedRole: true, negotiated: Boolean(offer.negotiatedBonus) };
  if (stance === 'unlikely') return { offer: asked, accepted: false, message: `${team.shortName} said no. ${reason}` };
  const feeMult = stance === 'unproven' ? UNPROVEN_FEE : 1;
  const next = termsFor(asked, role, feeMult);
  return {
    offer: { ...next, agreedRoles: [...offer.agreedRoles!, { role, feeMult, winBonusPct: ROLE_BONUS[role] }] },
    accepted: true,
    message:
      stance === 'unproven'
        ? `${team.shortName} agreed, for a 12% lower race fee this season.`
        : `${team.shortName} agreed.`,
  };
}

/** Jobs the rider chose himself. With these a promotion to leader is offered, not imposed. */
export function hasOwnJob(role: RiderRole): boolean {
  return role === 'sprinter' || role === 'climber' || role === 'breakaway' || role === 'domestique';
}
