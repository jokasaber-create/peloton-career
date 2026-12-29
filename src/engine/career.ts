import {
  AbilityKey,
  CampKind,
  CareerState,
  CoachObjective,
  ContractOffer,
  EquippedLoadout,
  MateReport,
  MiniTourState,
  OffDayKind,
  PlotKind,
  ProjectId,
  RaceResultEntry,
  RaceResultRecord,
  RiderCalibration,
  RiderRole,
  StageDefinition,
  Team,
  TeamTier,
  TourStandingEntry,
  WorkoutDefinition,
  WorkoutLogRecord,
} from '../types/game';
import { DEFAULT_LOOK } from '../data/riderLook';
import { DEFAULT_STYLE } from '../data/style';
import { getTeamById, getTeamsByTier } from '../data/teamsAndRiders';
import { ABILITY_META, getEquipmentById } from '../data/equipmentAndSkills';
import { TDF_MINI_TOUR_STAGES } from '../data/stages';
import { buildStageFromCalendarEvent, CalendarEvent, EDITION_COUNT } from '../data/seasonCalendar';
import { buildCalibration, FORM_NEUTRAL } from './physiology';
import { drawPlotKind } from './racePlot';
import { applyRaceDepth, closeSeason, goalReputation, newSeasonGoals, withAchievements } from './careerDepth';
import { closeClubYear, HOUSE_FORM, houseOfRoute, NO_CLUB } from './club';
import { projectFee, signProject, stepProject, teamTable } from './project';
import { moveCrew, NO_CREW } from './crew';
import { addNews, previewNews, transferNews } from './news';
import { EMPTY_TOTALS } from './palmares';
import { rivalAfterSigning, rivalForSeason } from './rival';
import { pendingSeasonEvent, promisedTeamId, settleSeasonEvent } from './seasonEvents';
import { demandFor, leaderGoal, seasonLeadChange, seasonLeaderId, sortStandings } from './seasonGoals';
import { BUDGET_FEE, hasPerk, LOYAL_YEARS, partPrice, perkOf, TRAINERS_GAIN } from './teamPerks';
import { hasDrilledMates, hasFreeCamp, isTrustedAtOnce, rankFee } from './standing';
import { xpForNextLevel } from './upgrades';
import { skillCap, trainedSkill } from './riderType';
import { hasOwnJob, teamOpenRoles } from './roles';
import { formatRole, wholeGapSec } from '../utils/format';
import { careerCalendar, freezeSeason } from './seasonRaces';

/** Max bonus SP earnable via unlimited Free Rides between two career races. */
export const FREE_RIDE_SP_BLOCK_CAP = 6;

/** Riding only ever adds form, and days off the bike take none away. */
const RACE_FORM = 2;
const WORKOUT_FORM = 6;
const EASY_RIDE_FORM = 4;
const LEAST_WORKOUT_FORM = 3;
/** Average speed below which a Free Ride counts as standing still. */
const LEAST_FREE_RIDE_KMH = 5;
const FORM_CEILING = 100;
/** With this much room left a workout gives its full form; closer to the ceiling it gives less. */
const FULL_GAIN_ROOM = 40;
const SPONSOR_FEE_SHARE = 0.25;
export const SPONSOR_REPUTATION = 4;

/** From here on, a top-10 finish makes the rider protected leader. */
export const LEADER_TRUST = 75;
/** A place this good makes up for a job that was not done. */
export const FORGIVEN_PLACE = 5;
const TRUST = { primaryDone: 5, primaryMissed: -4, primaryMissedByLeader: -6, bonusDone: 2, podium: 2 };
/** Where trust starts with a manager who has not seen the rider race. */
export const NEW_TEAM_TRUST = 55;
/** And with one who has watched him for years. */
const KNOWN_TRUST = 70;

export const TIER_THRESHOLDS: Record<TeamTier, number> = {
  continental: 0,
  proteam: 120,
  worldtour: 335,
};

const TIER_ORDER: TeamTier[] = ['continental', 'proteam', 'worldtour'];

export function createInitialCareer(riderName = 'Alex Mercer', nationality = 'DEN'): CareerState {
  const starterLoadout: EquippedLoadout = {
    frame: 'frame-alu-starter',
    wheels: 'wheels-alloy-25',
    helmet: 'helmet-standard',
    drivetrain: 'drive-mech',
  };

  return {
    version: 1,
    riderName,
    nationality,
    age: 19,
    seasonDay: 1,
    seasonNumber: 1,
    seasonTier: 'continental',
    calendarIndex: 0,
    trainingDaysLeft: 2,
    freeRideSpThisBlock: 0,
    routesRidden: {},
    calendarResults: {},
    seasonCompleted: false,
    calibrated: false,
    calibration: buildCalibration(265, 920, 74),
    teamId: 'coloquick',
    contract: null,
    role: 'free_role',
    reputation: 0,
    skillPoints: 0,
    cash: 600,
    fitness: 62,
    calendarVariant: 0,
    calendarEditions: EDITION_COUNT,
    raceRecords: {},
    tourRecord: null,
    savingFor: null,
    protege: null,
    crew: NO_CREW,
    titleHolder: null,
    camp: null,
    bigRaceId: null,
    demandLevel: 0,
    recon: null,
    daysOff: null,
    managerTrust: 55,
    seasonStandings: {},
    seasonPlaces: {},
    abilities: {
      sprintExplosiveness: 1,
      enduranceTank: 1,
      climbingEfficiency: 1,
      pelotonDrafting: 1,
      aeroDescending: 1,
    },
    skillXp: {
      sprintExplosiveness: 0,
      enduranceTank: 0,
      climbingEfficiency: 0,
      pelotonDrafting: 0,
      aeroDescending: 0,
    },
    specialty: null,
    ownedEquipment: [
      'frame-alu-starter',
      'wheels-alloy-25',
      'helmet-standard',
      'drive-mech',
    ],
    equipped: { ...starterLoadout },
    climbingPreset: { ...starterLoadout },
    aeroPreset: { ...starterLoadout },
    activePreset: 'aero',
    trainerDifficulty: 50,
    distanceScale: 'long',
    leaderOffer: 'none',
    challenges: {},
    look: { ...DEFAULT_LOOK },
    style: { ...DEFAULT_STYLE },
    ownedStyle: [],
    fanGear: [],
    framePaint: null,
    ownedPaints: [],
    miniTour: null,
    history: [],
    workoutLogs: [],
    wins: 0,
    podiums: 0,
    top10s: 0,
    seasonGoals: [],
    seasonStartReputation: 0,
    seasonHistory: [],
    personalBests: {},
    achievements: {},
    totals: { ...EMPTY_TOTALS },
    rival: null,
    seasonEvent: null,
    news: [],
    club: NO_CLUB,
    rankTold: 0,
    legacy: {},
    winWays: [],
    title: null,
    seenTips: [],
  };
}

export function getUnlockedTier(reputation: number): TeamTier {
  if (reputation >= TIER_THRESHOLDS.worldtour) return 'worldtour';
  if (reputation >= TIER_THRESHOLDS.proteam) return 'proteam';
  return 'continental';
}

/** Marks the roadbook tour of this season as seen. */
export const roadbookTip = (career: CareerState) => `roadbook-${career.seasonNumber}`;

/** The coach opens the roadbook by himself once a season, with a contract signed and nothing raced yet. */
export function isRoadbookTourDue(career: CareerState): boolean {
  return (
    career.contract !== null &&
    !career.seasonCompleted &&
    career.calendarIndex === 0 &&
    Object.keys(career.calendarResults).length === 0 &&
    career.leaderOffer !== 'open' &&
    !career.seenTips.includes(roadbookTip(career))
  );
}

/** Tier the rider can race next season: reputation decides, but only one step up at a time. */
export function getNextSeasonTier(career: Pick<CareerState, 'reputation' | 'seasonTier'>): TeamTier {
  const current = TIER_ORDER.indexOf(career.seasonTier);
  const unlocked = TIER_ORDER.indexOf(getUnlockedTier(career.reputation));
  return TIER_ORDER[Math.max(current, Math.min(unlocked, current + 1))];
}

/** Calendar year of a season. Season 1 is 2026. */
export function getSeasonYear(seasonNumber: number): number {
  return 2025 + seasonNumber;
}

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

/** Signs for the season. A signed contract is binding until the next season starts. */
export function applyContract(before: CareerState, offer: ContractOffer, projectId?: ProjectId): CareerState {
  if (before.contract) return before;
  const career = moveCrew(before, offer.teamId);
  const isFreshSeason =
    (career.calendarIndex ?? 0) === 0 &&
    Object.keys(career.calendarResults ?? {}).length === 0;
  const team = getTeamById(offer.teamId);
  const terms: CareerState = {
    ...career,
    teamId: offer.teamId,
    role: offer.role,
    managerTrust: isFreshSeason && offer.teamId !== career.teamId ? (isTrustedAtOnce(career) ? KNOWN_TRUST : NEW_TEAM_TRUST) : career.managerTrust,
    contract: { ...offer, signedRole: offer.role },
    offerTalks: undefined,
    leaderOffer: 'none',
    seasonTier: isFreshSeason ? team.tier : career.seasonTier,
    seasonStartReputation: isFreshSeason ? career.reputation : career.seasonStartReputation,
  };
  const signed = isFreshSeason ? signProject(career, freezeSeason(terms), projectId) : terms;
  if (isFreshSeason && hasPerk(signed, 'time')) signed.trainingDaysLeft = prepDaysFor(signed, nextEventOf(signed)?.id);
  const withGoals = { ...signed, seasonGoals: newSeasonGoals(signed), demandLevel: demandFor(career, signed.seasonTier), rival: isFreshSeason ? rivalAfterSigning(career, signed, generateContractOffers(career)) : rivalForSeason(signed) };
  return withAchievements(
    addNews(withScouting(withGoals), [
      ...transferNews(career, withGoals.rival),
      { kind: 'team', headline: `${career.riderName} signs with ${team.shortName} for ${getSeasonYear(career.seasonNumber)}` },
    ])
  ).career;
}

/**
 * Repairs the contract of a loaded save. A season under way always has one (older saves may lack it),
 * and a contract from an earlier season has run out if the new season has not been raced yet.
 */
export function normalizeSeasonContract(career: CareerState): CareerState {
  const seasonUnderWay =
    career.calendarIndex > 0 || Object.keys(career.calendarResults).length > 0 || career.seasonCompleted;
  const contract = career.contract?.teamId ? career.contract : null;

  if (seasonUnderWay) {
    if (contract) return career;
    const team = getTeamById(career.teamId);
    return {
      ...career,
      teamId: team.id,
      contract: {
        id: `offer-${team.id}-s${career.seasonNumber}`,
        teamId: team.id,
        role: career.role,
        winBonusPct: 15,
        salaryPerRace: team.baseSalary,
        racesPerSeason: 5,
        minReputation: team.minReputation,
        summary: `${team.shortName} (${team.country}) season contract.`,
        negotiated: false,
      },
    };
  }

  const signedSeason = Number(contract?.id?.match(/-s(\d+)$/)?.[1] ?? career.seasonNumber);
  return { ...career, contract: signedSeason < career.seasonNumber ? null : contract };
}

export function applyCalibration(career: CareerState, cal: RiderCalibration): CareerState {
  return {
    ...career,
    calibrated: true,
    calibration: cal,
  };
}

export function purchaseEquipment(career: CareerState, itemId: string): CareerState {
  if (career.ownedEquipment.includes(itemId)) return equipItem(career, itemId);
  const item = getEquipmentById(itemId);
  const price = partPrice(career, item);
  if (career.cash < price) return career;
  const next: CareerState = {
    ...career,
    cash: career.cash - price,
    ownedEquipment: [...career.ownedEquipment, itemId],
    savingFor: career.savingFor?.id === itemId ? null : career.savingFor,
  };
  // The other setup gets it too when it still has the starter part there
  const other = career.activePreset === 'aero' ? 'climbing' : 'aero';
  const otherPart = getEquipmentById(presetOf(career, other)[item.slot]);
  return withAchievements(equipItem(otherPart.tier === 1 ? fitToSetup(next, itemId, other) : next, itemId)).career;
}

export type BikeSetup = CareerState['activePreset'];

export function presetOf(career: Pick<CareerState, 'aeroPreset' | 'climbingPreset'>, setup: BikeSetup): EquippedLoadout {
  return setup === 'aero' ? career.aeroPreset : career.climbingPreset;
}

/** Puts an owned part on one of the two setups, whether or not that setup is on the bike now. */
export function fitToSetup(career: CareerState, itemId: string, setup: BikeSetup): CareerState {
  if (!career.ownedEquipment.includes(itemId)) return career;
  const preset = { ...presetOf(career, setup), [getEquipmentById(itemId).slot]: itemId };
  return {
    ...career,
    aeroPreset: setup === 'aero' ? preset : career.aeroPreset,
    climbingPreset: setup === 'climbing' ? preset : career.climbingPreset,
    equipped: setup === career.activePreset ? { ...preset } : career.equipped,
  };
}

export function equipItem(career: CareerState, itemId: string): CareerState {
  if (!career.ownedEquipment.includes(itemId)) return career;
  const item = getEquipmentById(itemId);
  const equipped = { ...career.equipped, [item.slot]: itemId };
  return {
    ...career,
    equipped,
    aeroPreset: career.activePreset === 'aero' ? { ...equipped } : career.aeroPreset,
    climbingPreset: career.activePreset === 'climbing' ? { ...equipped } : career.climbingPreset,
  };
}

export function switchLoadoutPreset(career: CareerState, preset: 'aero' | 'climbing'): CareerState {
  const target = preset === 'aero' ? career.aeroPreset : career.climbingPreset;
  return {
    ...career,
    activePreset: preset,
    equipped: { ...target },
  };
}

export function upgradeAbility(career: CareerState, key: AbilityKey): CareerState {
  const meta = ABILITY_META.find((a) => a.key === key);
  if (!meta) return career;
  const lvl = career.abilities[key];
  if (lvl >= skillCap(career, key)) return career;
  const cost = meta.costs[lvl - 1];
  if (career.skillPoints < cost) return career;
  return withAchievements({
    ...career,
    skillPoints: career.skillPoints - cost,
    abilities: { ...career.abilities, [key]: lvl + 1 },
  }).career;
}

const nextEventOf = (career: CareerState) =>
  career.seasonCompleted ? undefined : careerCalendar(career)[career.calendarIndex];

/** Days off the bike already taken before the next race. */
export function offDaysUsed(career: CareerState): OffDayKind[] {
  const event = nextEventOf(career);
  return event && career.daysOff?.eventId === event.id ? career.daysOff.used : [];
}

/** What can be done off the bike before the next race. Teams and tactics play no part in a time trial. What the team already gives is left out. */
export function offDaysFor(stage: Pick<StageDefinition, 'format'>, teamId?: string | null, reputation = 0): OffDayKind[] {
  if (stage.format === 'tt') return ['sponsor'];
  const perk = perkOf(teamId);
  return (['recon', 'team', 'sponsor'] as const).filter((k) => !(k === 'recon' && perk === 'scouts') && !(k === 'team' && (perk === 'drilled' || hasDrilledMates({ reputation }))));
}

/** A team with scouts has always seen the course of the next road race. */
export function withScouting(career: CareerState, rng: () => number = Math.random): CareerState {
  const event = nextEventOf(career);
  if (!career.contract || !hasPerk(career, 'scouts') || !event || event.format === 'tt' || career.recon?.eventId === event.id) return career;
  return { ...career, recon: { eventId: event.id, plot: drawPlotKind(buildStageFromCalendarEvent(event), rng) } };
}

export function sponsorPay(career: CareerState): number {
  const fee = career.contract?.salaryPerRace ?? getTeamById(career.teamId).baseSalary;
  return Math.round((fee * SPONSOR_FEE_SHARE) / 10) * 10;
}

/** A day off the bike. Each kind can be used once before every race. */
export function applyOffDay(career: CareerState, kind: OffDayKind, rng: () => number = Math.random): CareerState {
  const event = nextEventOf(career);
  if (!event || (career.trainingDaysLeft ?? 0) <= 0) return career;
  const used = offDaysUsed(career);
  const stage = buildStageFromCalendarEvent(event);
  if (used.includes(kind) || !offDaysFor(stage, career.teamId, career.reputation).includes(kind)) return career;
  return withAchievements(
    endPrepDay({
      ...career,
      seasonDay: career.seasonDay + 1,
      trainingDaysLeft: career.trainingDaysLeft - 1,
      daysOff: { eventId: event.id, used: [...used, kind] },
      recon: kind === 'recon' ? { eventId: event.id, plot: drawPlotKind(stage, rng) } : career.recon,
      cash: career.cash + (kind === 'sponsor' ? sponsorPay(career) : 0),
      reputation: career.reputation + (kind === 'sponsor' ? SPONSOR_REPUTATION : 0),
    })
  ).career;
}

/** What the preparation changes in this race. Kept until the race is finished, so a restart rides the same kind of day. */
export function racePrep(career: CareerState, stageId: string): { plot?: PlotKind; teamDay: boolean } {
  return {
    plot: career.recon?.eventId === stageId ? career.recon.plot : undefined,
    teamDay: hasPerk(career, 'drilled') || hasDrilledMates(career) || (career.daysOff?.eventId === stageId && career.daysOff.used.includes('team')),
  };
}

function endPrepDay(career: CareerState): CareerState {
  return career.trainingDaysLeft === 0 ? addNews(career, previewNews(career)) : career;
}

/** Length of the workout as ridden, i.e. the sum of its blocks. */
export function getWorkoutPlannedSec(workout: WorkoutDefinition): number {
  return workout.intervals.reduce((sum, iv) => sum + iv.durationSec, 0);
}

export interface WorkoutRewards {
  completedPct: number;
  skillXp: number;
  skillPoints: number;
  fitnessDelta: number;
  leveledUp: boolean;
}

/** What the rider banks if the workout stops after `durationSec`. Everything scales with the share ridden. */
export function computeWorkoutRewards(
  career: CareerState,
  workout: WorkoutDefinition,
  compliancePct: number,
  durationSec: number
): WorkoutRewards {
  const share = Math.max(0, Math.min(1, durationSec / Math.max(1, getWorkoutPlannedSec(workout))));
  const fitness = career.fitness ?? 62;
  const gain = hasPerk(career, 'trainers') ? TRAINERS_GAIN : 1;
  const skillXp = Math.round(Math.max(8, workout.skillXp * Math.max(0.4, compliancePct / 100)) * share * gain);
  const skill = trainedSkill(career, workout.targetSkill);
  const leveledUp =
    career.skillXp[skill] + skillXp >= xpForNextLevel(career.abilities[skill]) && career.abilities[skill] < skillCap(career, skill);
  const room = Math.min(1, Math.max(0, FORM_CEILING - fitness) / FULL_GAIN_ROOM);
  const fullGain = Math.max(LEAST_WORKOUT_FORM, (workout.category === 'recovery' ? EASY_RIDE_FORM : WORKOUT_FORM) * room);
  return {
    completedPct: Math.floor(share * 100),
    skillXp,
    skillPoints: Math.round(Math.max(1, (compliancePct / 100) * 3) * share * gain),
    fitnessDelta: Math.min(FORM_CEILING, fitness + Math.round(fullGain * share)) - fitness,
    leveledUp,
  };
}

export function applyWorkoutCompletion(
  career: CareerState,
  workout: WorkoutDefinition,
  avgWatts: number,
  compliancePct: number,
  durationSec: number
): { career: CareerState; log: WorkoutLogRecord; leveledUp: boolean } {
  if ((career.trainingDaysLeft ?? 0) <= 0) {
    return {
      career,
      leveledUp: false,
      log: {
        id: `wo-${Date.now()}`,
        date: new Date().toISOString(),
        workoutId: workout.id,
        workoutName: workout.name,
        targetSkill: workout.targetSkill,
        avgWatts: Math.round(avgWatts),
        compliancePct: Math.round(compliancePct),
        skillXpGained: 0,
        durationSec: Math.round(durationSec),
      },
    };
  }

  const rewards = computeWorkoutRewards(career, workout, compliancePct, durationSec);
  const { leveledUp } = rewards;
  const skill = trainedSkill(career, workout.targetSkill);
  const nextLevel = career.abilities[skill] + (leveledUp ? 1 : 0);
  const remXp = career.skillXp[skill] + rewards.skillXp - (leveledUp ? xpForNextLevel(career.abilities[skill]) : 0);

  const log: WorkoutLogRecord = {
    id: `wo-${Date.now()}`,
    date: new Date().toISOString(),
    workoutId: workout.id,
    workoutName: workout.name,
    targetSkill: workout.targetSkill,
    avgWatts: Math.round(avgWatts),
    compliancePct: Math.round(compliancePct),
    skillXpGained: rewards.skillXp,
    durationSec: Math.round(durationSec),
  };

  return {
    log,
    leveledUp,
    career: withAchievements(endPrepDay({
      ...career,
      seasonDay: career.seasonDay + 1,
      trainingDaysLeft: Math.max(0, (career.trainingDaysLeft ?? 0) - 1),
      fitness: (career.fitness ?? 62) + rewards.fitnessDelta,
      skillPoints: career.skillPoints + rewards.skillPoints,
      abilities: { ...career.abilities, [skill]: nextLevel },
      skillXp: { ...career.skillXp, [skill]: remXp },
      workoutLogs: [log, ...career.workoutLogs].slice(0, 40),
      totals: { ...career.totals, workouts: career.totals.workouts + 1 },
    })).career,
  };
}

export interface FreeRideRewards extends WorkoutRewards {
  cash: number;
  challengeHit: boolean;
  spCapRemaining: number;
  /** Part of `skillPoints` that comes from finishing a route, on top of what a Free Ride may give. */
  routePoints: number;
  distanceKm: number;
  elevationGainM: number;
  segmentBonusCash?: number;
}

/**
 * Rewards for unlimited Free Rides between races.
 * Pays € per km & climbing, skill XP, gentle form bump, and bonus SP up to FREE_RIDE_SP_BLOCK_CAP per race block.
 */
export function computeFreeRideRewards(
  career: CareerState,
  workout: WorkoutDefinition,
  distanceKm: number,
  elevationGainM: number,
  durationSec: number,
  segmentBonusCash = 0
): FreeRideRewards {
  const safeKm = Math.max(0, distanceKm);
  const safeElev = Math.max(0, elevationGainM);
  const safeDur = Math.max(0, durationSec);
  const safeSegBonus = Math.max(0, Math.round(segmentBonusCash));
  const ch = workout.freeRideChallenge;
  // Time only counts while the bike moves: standing still pays nothing
  const isRolling = safeKm * 3600 >= safeDur * LEAST_FREE_RIDE_KMH;
  const challengeHit = ch
    ? ch.kind === 'distance_km'
      ? safeKm >= ch.target
      : ch.kind === 'elevation_m'
      ? safeElev >= ch.target
      : isRolling && safeDur >= ch.target * 60
    : isRolling && safeDur >= 600;

  const pct = ch
    ? ch.kind === 'distance_km'
      ? Math.min(100, Math.round((safeKm / Math.max(0.1, ch.target)) * 100))
      : ch.kind === 'elevation_m'
      ? Math.min(100, Math.round((safeElev / Math.max(1, ch.target)) * 100))
      : Math.min(100, Math.round((safeDur / Math.max(1, ch.target * 60)) * 100))
    : Math.min(100, Math.round((safeDur / Math.max(1, getWorkoutPlannedSec(workout))) * 100));

  const baseCash = Math.round(safeKm * 18 + (safeElev / 100) * 45 + (challengeHit ? 140 : 0));
  const cash = baseCash + safeSegBonus;
  const gain = hasPerk(career, 'trainers') ? TRAINERS_GAIN : 1;
  const skillXp = Math.round(Math.min(55, safeKm * 2.5 + safeElev * 0.08 + (challengeHit ? 15 : 0)) * gain);
  const skill = trainedSkill(career, workout.targetSkill);
  const leveledUp =
    career.skillXp[skill] + skillXp >= xpForNextLevel(career.abilities[skill]) && career.abilities[skill] < skillCap(career, skill);

  // A route has points of its own for the finish
  const rawSp = Math.min(freeRideRideCap(career), Math.floor(safeKm / freeRideKmPerSp(career)) + (challengeHit && !workout.route ? 1 : 0));
  const usedSp = career.freeRideSpThisBlock ?? 0;
  const spRoom = Math.max(0, freeRideSpCap(career) - usedSp);
  const rideSp = Math.min(rawSp, spRoom);
  const { route } = workout;
  const routePoints = route && challengeHit && career.routesRidden?.[route.id] !== career.seasonNumber ? route.points : 0;

  const fitness = career.fitness ?? 62;
  const rawFormGain = !isRolling ? 0 : safeDur >= 1500 ? 3 : safeDur >= 720 ? 2 : safeDur >= 180 ? 1 : 0;
  const houseGain = route && routePoints > 0 && career.club.houses.includes(houseOfRoute(route.id)?.id ?? '') ? HOUSE_FORM : 0;
  const fitnessDelta = Math.min(FORM_CEILING, fitness + rawFormGain + houseGain) - fitness;

  return {
    completedPct: pct,
    skillXp,
    skillPoints: rideSp + routePoints,
    routePoints,
    cash,
    fitnessDelta,
    leveledUp,
    challengeHit,
    spCapRemaining: Math.max(0, spRoom - rideSp),
    distanceKm: Number(safeKm.toFixed(1)),
    elevationGainM: Math.round(safeElev),
    segmentBonusCash: safeSegBonus,
  };
}

/** Road for each skill point, and the most one ride can give. */
export const FREE_RIDE_KM_PER_SP = 5;
export const FREE_RIDE_SP_RIDE_CAP = 3;

/** Good trainers get more out of the same road, so the limits move with it. */
const trainersGain = (career: Pick<CareerState, 'teamId'>) => (hasPerk(career, 'trainers') ? TRAINERS_GAIN : 1);
const freeRideKmPerSp = (career: Pick<CareerState, 'teamId'>) => FREE_RIDE_KM_PER_SP / trainersGain(career);
const freeRideRideCap = (career: Pick<CareerState, 'teamId'>) => Math.round(FREE_RIDE_SP_RIDE_CAP * trainersGain(career));
export const freeRideSpCap = (career: Pick<CareerState, 'teamId'>) => Math.round(FREE_RIDE_SP_BLOCK_CAP * trainersGain(career));

/** Where a Free Ride stands while it is ridden. The money is exactly what finishing now would pay. */
export interface FreeRideLive {
  distanceKm: number;
  elevationM: number;
  cash: number;
  skillPoints: number;
  /** Road left to the next skill point; null once this ride can give no more. */
  kmToNextPoint: number | null;
  /** Skill points waiting at the end of a route; 0 on other rides and once they are won. */
  finishPoints: number;
  challenge: { label: string; progressText: string; pct: number; isHit: boolean } | null;
}

export function freeRideLive(
  career: CareerState,
  workout: WorkoutDefinition,
  distanceKm: number,
  elevationGainM: number,
  durationSec: number,
  segmentBonusCash = 0
): FreeRideLive {
  // The finished ride is paid for whole metres climbed
  const elevationM = Math.round(elevationGainM);
  const r = computeFreeRideRewards(career, workout, distanceKm, elevationM, durationSec, segmentBonusCash);
  const ch = workout.freeRideChallenge;
  // Rounded down, so the target is never shown as reached before it is
  const progressText = !ch
    ? ''
    : ch.kind === 'distance_km'
    ? `${(Math.floor(Math.min(distanceKm, ch.target) * 10) / 10).toFixed(1)} / ${ch.target.toFixed(1)} km`
    : ch.kind === 'elevation_m'
    ? `${Math.min(elevationM, ch.target)} / ${ch.target} m climbed`
    : `${Math.min(Math.floor(durationSec / 60), ch.target)} / ${ch.target} min`;
  return {
    distanceKm,
    elevationM,
    cash: r.cash,
    skillPoints: r.skillPoints,
    kmToNextPoint: r.skillPoints - r.routePoints >= freeRideRideCap(career) || r.spCapRemaining === 0 ? null : freeRideKmPerSp(career) - (distanceKm % freeRideKmPerSp(career)),
    finishPoints: workout.route && !r.challengeHit && career.routesRidden?.[workout.route.id] !== career.seasonNumber ? workout.route.points : 0,
    challenge: ch ? { label: ch.label, progressText, pct: r.challengeHit ? 100 : Math.min(99, r.completedPct), isHit: r.challengeHit } : null,
  };
}

/** Applies a completed Free Ride without consuming any race preparation day. */
export function applyFreeRideCompletion(
  career: CareerState,
  workout: WorkoutDefinition,
  avgWatts: number,
  durationSec: number,
  distanceKm: number,
  elevationGainM: number,
  segmentBonusCash = 0,
  segmentPrs?: Record<string, number>
): { career: CareerState; log: WorkoutLogRecord; rewards: FreeRideRewards } {
  const rewards = computeFreeRideRewards(career, workout, distanceKm, elevationGainM, durationSec, segmentBonusCash);
  const skill = trainedSkill(career, workout.targetSkill);
  const nextLevel = career.abilities[skill] + (rewards.leveledUp ? 1 : 0);
  const remXp = career.skillXp[skill] + rewards.skillXp - (rewards.leveledUp ? xpForNextLevel(career.abilities[skill]) : 0);

  const log: WorkoutLogRecord = {
    id: `fr-${Date.now()}`,
    date: new Date().toISOString(),
    workoutId: workout.id,
    workoutName: workout.name,
    targetSkill: workout.targetSkill,
    avgWatts: Math.round(avgWatts),
    compliancePct: rewards.completedPct,
    skillXpGained: rewards.skillXp,
    durationSec: Math.round(durationSec),
    cashEarned: rewards.cash,
    distanceKm: rewards.distanceKm,
    elevationGainM: rewards.elevationGainM,
    freeRide: true,
  };

  const mergedPrs = segmentPrs
    ? { ...(career.freeRideSegmentPrs ?? {}), ...segmentPrs }
    : career.freeRideSegmentPrs;

  return {
    log,
    rewards,
    career: withAchievements({
      ...career,
      cash: career.cash + rewards.cash,
      fitness: (career.fitness ?? 62) + rewards.fitnessDelta,
      skillPoints: career.skillPoints + rewards.skillPoints,
      freeRideSpThisBlock: (career.freeRideSpThisBlock ?? 0) + rewards.skillPoints - rewards.routePoints,
      freeRideSegmentPrs: mergedPrs,
      routesRidden: workout.route && rewards.challengeHit ? { ...career.routesRidden, [workout.route.id]: career.seasonNumber } : career.routesRidden,
      abilities: { ...career.abilities, [skill]: nextLevel },
      skillXp: { ...career.skillXp, [skill]: remXp },
      workoutLogs: [log, ...career.workoutLogs].slice(0, 40),
      totals: { ...career.totals, workouts: career.totals.workouts + 1 },
    }).career,
  };
}

/**
 * What an objective really pays. Objectives are written in relative worth;
 * these shares set them against results, so a season leaves something to choose between.
 */
const OBJECTIVE_PAY = { sp: 0.25, cash: 0.5, rep: 0.4 };

export function objectiveReward(o: Pick<CoachObjective, 'rewardSp' | 'rewardCash' | 'rewardRep'>): {
  sp: number;
  cash: number;
  rep: number;
} {
  return {
    sp: Math.max(1, Math.round(o.rewardSp * OBJECTIVE_PAY.sp)),
    cash: Math.round((o.rewardCash * OBJECTIVE_PAY.cash) / 10) * 10,
    rep: Math.round(o.rewardRep * OBJECTIVE_PAY.rep),
  };
}

const TIER_PAY: Record<TeamTier, { points: number; prize: number }> = {
  continental: { points: 1, prize: 1 },
  proteam: { points: 1.65, prize: 1.35 },
  worldtour: { points: 2.6, prize: 1.8 },
};

/** Pay for the place alone, down to and including `to`. */
const PLACE_PAY = [
  { to: 1, sp: 8, rep: 36, prize: 700 },
  { to: 3, sp: 6, rep: 28, prize: 480 },
  { to: 5, sp: 5, rep: 22, prize: 360 },
  { to: 10, sp: 4, rep: 15, prize: 240 },
  { to: 20, sp: 3, rep: 8, prize: 140 },
  { to: Infinity, sp: 2, rep: 5, prize: 80 },
];

const placePay = (position: number) => PLACE_PAY.find((p) => position <= p.to)!;

export function placeReputation(tier: TeamTier, position: number): number {
  return Math.round(placePay(position).rep * TIER_PAY[tier].points);
}

/** The place in the race the rider picked as his big one is worth this much more. */
const BIG_RACE_PAY = 1.5;
const BIG_RACE_TRUST = 5;
const PREP_DAYS = 2;

export const bigRaceMult = (career: Pick<CareerState, 'bigRaceId'>, stageId: string) => (career.bigRaceId === stageId ? BIG_RACE_PAY : 1);

type Preparing = Pick<CareerState, 'bigRaceId'> & Partial<Pick<CareerState, 'teamId' | 'seasonTier' | 'calendarVariant' | 'seasonRaces'>>;

/** The extra day of a quiet calendar comes before road races, where the other teams' extras count too. */
const hasQuietWeek = (career: Preparing, eventId: string | undefined) =>
  hasPerk(career, 'time') && careerCalendar(career).some((e) => e.id === eventId && e.format !== 'tt');

/** Days to prepare for a race. */
export const prepDaysFor = (career: Preparing, eventId: string | undefined) =>
  PREP_DAYS + (eventId !== undefined && career.bigRaceId === eventId ? 1 : 0) + (hasQuietWeek(career, eventId) ? 1 : 0);

/** Races that can still be picked: the extra day has to come after the race before it. */
export function bigRaceChoices(career: CareerState): CalendarEvent[] {
  const calendar = careerCalendar(career);
  const picked = calendar.findIndex((e) => e.id === career.bigRaceId);
  if (career.seasonCompleted || (picked >= 0 && picked <= career.calendarIndex)) return [];
  return calendar.slice(career.calendarIndex + 1);
}

export const bigRaceTip = (career: Pick<CareerState, 'seasonNumber'>) => `bigrace-${career.seasonNumber}`;

/** The one choice for the season that is waiting for an answer. One at a time: the camp, the turning point, then the big race. */
export function seasonDecision(career: CareerState): 'camp' | 'event' | 'bigrace' | null {
  if (career.seasonCompleted || career.leaderOffer === 'open') return null;
  if (campOffer(career)) return 'camp';
  if (pendingSeasonEvent(career)) return 'event';
  const isAsked = career.totals.races === 0 || career.bigRaceId !== null || career.seenTips.includes(bigRaceTip(career));
  return !isAsked && bigRaceChoices(career).length > 0 ? 'bigrace' : null;
}

export function pickBigRace(career: CareerState, eventId: string): CareerState {
  return bigRaceChoices(career).some((e) => e.id === eventId) ? { ...career, bigRaceId: eventId } : career;
}

export function computeRaceRewards(
  stage: StageDefinition,
  position: number,
  objectives: CoachObjective[],
  career: CareerState
): { sp: number; cash: number; rep: number; objSp: number; objCash: number; objRep: number } {
  const tierPay = TIER_PAY[stage.tier];
  const { sp: baseSp, prize } = placePay(position);

  const salary = career.contract?.salaryPerRace ?? getTeamById(career.teamId).baseSalary;
  const winBonus = position === 1 ? Math.round((prize * (career.contract?.winBonusPct ?? 15)) / 100) : 0;

  let objSp = 0;
  let objCash = 0;
  let objRep = 0;
  for (const o of objectives) {
    if (o.completed) {
      const pay = objectiveReward(o);
      objSp += pay.sp;
      objCash += pay.cash;
      objRep += pay.rep;
    }
  }

  const big = bigRaceMult(career, stage.id);
  return {
    sp: Math.round(baseSp * tierPay.points * big) + objSp,
    cash: salary + Math.round((Math.round(prize * tierPay.prize) + winBonus) * big) + objCash,
    rep: Math.round(placeReputation(stage.tier, position) * big) + objRep,
    objSp,
    objCash,
    objRep,
  };
}

/** Seconds off the overall time for the first three of a road stage. */
export const TOUR_BONUS_SEC = [10, 6, 4];

/** Overall time of a road stage: everyone in one group gets the time of its first man, and the first three win bonus seconds. */
export function stageGcTimes(
  results: ReadonlyArray<Pick<RaceResultEntry, 'riderId' | 'timeSec' | 'position'>>,
  stage: Pick<StageDefinition, 'biome'>
): Map<string, number> {
  const splitSec = stage.biome === 'alpine' || stage.biome === 'hills' ? 1 : 3;
  const times = new Map<string, number>();
  let groupSec = 0;
  let lastSec = -Infinity;
  [...results].sort((a, b) => a.position - b.position).forEach((r, i) => {
    if (r.timeSec - lastSec >= splitSec) groupSec = r.timeSec;
    lastSec = r.timeSec;
    times.set(r.riderId, groupSec - (TOUR_BONUS_SEC[i] ?? 0));
  });
  return times;
}

/** Tour riders who have finished every stage so far, best time first. Anyone who missed a stage is out of the GC. */
export function rankTourGc(tour: MiniTourState): TourStandingEntry[] {
  const all = Object.values(tour.standings);
  const stagesRaced = all.reduce((most, e) => Math.max(most, e.stagesDone), 0);
  // Whole groups share a time, so equal times are settled on points
  return all
    .filter((e) => e.stagesDone === stagesRaced)
    .sort((a, b) => a.gcTimeSec - b.gcTimeSec || b.sprintPoints + b.komPoints - a.sprintPoints - a.komPoints);
}

export const SEASON_POINTS_TABLE = [50, 38, 30, 24, 20, 16, 14, 12, 10, 8, 6, 5, 4, 3, 2];

export function startMiniTour(career: CareerState, stageIds: string[] = TDF_MINI_TOUR_STAGES): CareerState {
  const miniTour: MiniTourState = {
    active: true,
    name: 'Tour de France, Mini Edition',
    stageIds: [...stageIds],
    currentStageIdx: 0,
    standings: {},
  };
  return { ...career, miniTour };
}

export function trustForRace(objectives: Pick<CoachObjective, 'kind' | 'completed'>[], position: number, role: RiderRole = 'free_role'): number {
  const missed = position <= FORGIVEN_PLACE ? 0 : role === 'leader' ? TRUST.primaryMissedByLeader : TRUST.primaryMissed;
  const forObjectives = objectives.reduce(
    (sum, o) =>
      sum + (o.kind === 'primary' ? (o.completed ? TRUST.primaryDone : missed) : o.completed ? TRUST.bonusDone : 0),
    0
  );
  return forObjectives + (position <= 3 ? TRUST.podium : 0);
}

const leaderContract = (contract: ContractOffer | null): ContractOffer | null => {
  if (!contract) return null;
  const baseSalary = contract.baseSalaryPerRace ?? contract.salaryPerRace;
  return { ...contract, role: 'leader', baseSalaryPerRace: baseSalary, salaryPerRace: Math.round(baseSalary * 1.15) };
};

/** The rider's answer to the leader place he was offered during the season. */
export function answerLeaderOffer(career: CareerState, accept: boolean): CareerState {
  if (career.leaderOffer !== 'open') return career;
  if (!accept) return { ...career, leaderOffer: 'declined' };
  const goal = leaderGoal(career, career.seasonTier);
  const next: CareerState = {
    ...career,
    leaderOffer: 'none',
    role: 'leader',
    contract: leaderContract(career.contract),
    seasonGoals: career.seasonGoals.length > 0 && !career.seasonGoals.some((g) => g.isExtra) ? [...career.seasonGoals, goal] : career.seasonGoals,
  };
  return withAchievements(
    addNews(next, [
      {
        kind: 'team',
        headline: `${getTeamById(career.teamId).shortName} make ${career.riderName} protected leader`,
        body: 'Teammates now ride for you, and your race fee goes up 15%.',
      },
    ])
  ).career;
}

export function applyRaceCompletion(
  career: CareerState,
  stage: StageDefinition,
  results: RaceResultEntry[],
  objectives: CoachObjective[],
  maxWatts: number,
  rideSummary?: { avgSpeedKmh: number; workKj: number; avgDraftPct: number; best6sW?: number; best20mW?: number; frontKm?: number; crew?: MateReport[] }
): { career: CareerState; record: RaceResultRecord } {
  const player = results.find((r) => r.isPlayer) ?? results[0];
  const rewards = computeRaceRewards(stage, player.position, objectives, career);

  // Update Mini-Tour standings if active
  // A finished tour stays only until the next race outside it
  const isTourRace = Boolean(career.miniTour?.stageIds.includes(stage.id));
  let nextMiniTour = career.miniTour?.active || isTourRace ? career.miniTour : null;
  let jerseyEarned: 'yellow' | 'green' | 'polka' | undefined;

  if (nextMiniTour?.active && nextMiniTour.stageIds[nextMiniTour.currentStageIdx] === stage.id) {
    const standings = { ...nextMiniTour.standings };
    const gcTimes = stage.format === 'tt' ? new Map<string, number>() : stageGcTimes(results, stage);
    for (const r of results) {
      const prev = standings[r.riderId];
      standings[r.riderId] = {
        riderId: r.riderId,
        name: r.name,
        teamId: r.teamId,
        teamCode: r.teamCode,
        isPlayer: r.isPlayer,
        gcTimeSec: (prev?.gcTimeSec ?? 0) + (gcTimes.get(r.riderId) ?? r.timeSec),
        sprintPoints: (prev?.sprintPoints ?? 0) + r.sprintPoints,
        komPoints: (prev?.komPoints ?? 0) + r.komPoints,
        stagesDone: (prev?.stagesDone ?? 0) + 1,
      };
    }

    const list = rankTourGc({ ...nextMiniTour, standings });
    const yellow = list[0];
    const green = [...list].sort((a, b) => b.sprintPoints - a.sprintPoints)[0];
    const polka = [...list].sort((a, b) => b.komPoints - a.komPoints)[0];
    if (yellow?.isPlayer) jerseyEarned = 'yellow';
    else if (green?.isPlayer && green.sprintPoints > 0) jerseyEarned = 'green';
    else if (polka?.isPlayer && polka.komPoints > 0) jerseyEarned = 'polka';

    const doneTour = nextMiniTour.currentStageIdx + 1 >= nextMiniTour.stageIds.length;
    nextMiniTour = {
      ...nextMiniTour,
      standings,
      currentStageIdx: doneTour ? nextMiniTour.currentStageIdx : nextMiniTour.currentStageIdx + 1,
      active: !doneTour,
    };
  }

  // Update Season UCI Standings (top 15 finishers)
  const nextStandings = { ...(career.seasonStandings ?? {}) };
  let seasonPointsEarned = 0;
  const sortedResults = [...results].sort((a, b) => a.position - b.position);
  for (let i = 0; i < Math.min(15, sortedResults.length); i++) {
    const r = sortedResults[i];
    const pts = SEASON_POINTS_TABLE[r.position - 1] ?? 0;
    if (pts <= 0) continue;
    if (r.isPlayer) seasonPointsEarned = pts;
    const prev = nextStandings[r.riderId];
    nextStandings[r.riderId] = {
      riderId: r.riderId,
      name: r.name,
      teamCode: r.teamCode,
      points: (prev?.points ?? 0) + pts,
      wins: (prev?.wins ?? 0) + (r.position === 1 ? 1 : 0),
      isPlayer: Boolean(r.isPlayer || prev?.isPlayer),
    };
  }

  // Manager Trust & Mid-Season Leadership Promotion / Demotion
  const prevTrust = career.managerTrust ?? 55;
  const isBigRace = career.bigRaceId === stage.id;
  const rawTrustDelta = trustForRace(objectives, player.position, career.role) + (isBigRace && player.position <= 3 ? BIG_RACE_TRUST : 0);
  const nextTrust = Math.max(0, Math.min(100, prevTrust + rawTrustDelta));
  const trustDelta = nextTrust - prevTrust;

  let nextRole: RiderRole = career.role;
  let nextContract = career.contract;
  let promotedToLeader = false;
  let leaderOffer = career.leaderOffer;
  const isLastRace = career.calendarIndex + 1 >= careerCalendar(career).length;
  if (nextTrust >= LEADER_TRUST && player.position <= 10 && hasOwnJob(career.role)) {
    // Someone who picked his job is asked first, and only once a season
    if (leaderOffer === 'none' && !isLastRace) leaderOffer = 'open';
  } else if (
    nextTrust >= LEADER_TRUST &&
    player.position <= 10 && // trust opens the door, a result takes the rider through it
    (career.role === 'free_role' || career.role === 'puncheur')
  ) {
    nextRole = 'leader';
    promotedToLeader = true;
    nextContract = leaderContract(nextContract);
  } else if (nextTrust < 35 && career.role === 'leader') {
    const signedRole = nextContract?.signedRole;
    nextRole = signedRole && signedRole !== 'leader' ? signedRole : 'free_role';
    if (nextContract) {
      const revertedSalary =
        nextContract.baseSalaryPerRace ?? Math.round(nextContract.salaryPerRace / 1.15);
      nextContract = {
        ...nextContract,
        role: nextRole,
        salaryPerRace: revertedSalary,
      };
    }
  }

  const prevFitness = career.fitness ?? 62;
  const nextFitness = Math.min(FORM_CEILING, prevFitness + RACE_FORM);
  const fitnessDelta = nextFitness - prevFitness;

  const teamBest = results
    .filter((r) => r.isPlayer || r.teamId === career.teamId)
    .reduce((best, r) => Math.min(best, r.position), player.position);

  const record: RaceResultRecord = {
    id: `race-${Date.now()}`,
    date: new Date().toISOString(),
    stageId: stage.id,
    stageName: stage.name,
    tier: stage.tier,
    distanceScale: career.distanceScale,
    position: player.position,
    totalRiders: results.length,
    timeSec: Math.round(player.timeSec),
    gapSec: wholeGapSec(player.timeSec, results.reduce((t, r) => Math.min(t, r.timeSec), player.timeSec)),
    avgWatts: Math.round(player.avgWatts),
    maxWatts: Math.round(maxWatts),
    earnedSp: rewards.sp,
    earnedCash: rewards.cash,
    earnedRep: rewards.rep,
    objectivesCompleted: objectives.filter((o) => o.completed).map((o) => o.title),
    jerseyEarned,
    objSp: rewards.objSp,
    objCash: rewards.objCash,
    objRep: rewards.objRep,
    trustDelta,
    seasonPointsEarned,
    fitnessDelta,
    promotedToLeader,
    isBigRace,
    leaderOffered: leaderOffer === 'open' && career.leaderOffer === 'none',
    seasonNumber: career.seasonNumber,
    teamBest,
    ...(rideSummary
      ? {
          avgSpeedKmh: rideSummary.avgSpeedKmh,
          workKj: rideSummary.workKj,
          avgDraftPct: rideSummary.avgDraftPct,
          best6sW: rideSummary.best6sW,
          best20mW: rideSummary.best20mW,
          frontKm: rideSummary.frontKm,
          crew: rideSummary.crew,
        }
      : {}),
  };

  const cal = careerCalendar(career);
  const activeEv = cal[career.calendarIndex ?? 0];
  let nextCalIdx = career.calendarIndex ?? 0;
  let nextCalResults = { ...(career.calendarResults ?? {}) };
  let nextSeasonDone = career.seasonCompleted ?? false;

  if (activeEv && activeEv.id === stage.id) {
    nextCalResults[activeEv.id] = {
      eventId: activeEv.id,
      position: player.position,
      completedAt: new Date().toISOString(),
      objectivesCompleted: record.objectivesCompleted,
      teamBest,
    };
    if (nextCalIdx + 1 >= cal.length) {
      nextSeasonDone = true;
    } else {
      nextCalIdx += 1;
    }
  }

  const seasonPlaces = { ...(career.seasonPlaces ?? {}) };
  for (const r of results) seasonPlaces[r.riderId] = { ...seasonPlaces[r.riderId], [stage.id]: r.position };

  // The top step of trust comes with a bigger ask, if there are races left to do it in
  const racesLeft = nextSeasonDone ? 0 : cal.length - nextCalIdx;
  const extraGoal =
    promotedToLeader && racesLeft > 0 && career.seasonGoals.length > 0
      ? leaderGoal({ ...career, calendarResults: nextCalResults }, stage.tier)
      : null;

  const next: CareerState = {
    ...career,
    seasonGoals:
      extraGoal && !career.seasonGoals.some((g) => g.isExtra) ? [...career.seasonGoals, extraGoal] : career.seasonGoals,
    seasonPlaces,
    seasonDay: career.seasonDay + 1,
    calendarIndex: nextCalIdx,
    trainingDaysLeft: prepDaysFor(career, nextSeasonDone ? undefined : cal[nextCalIdx].id),
    freeRideSpThisBlock: 0,
    calendarResults: nextCalResults,
    seasonCompleted: nextSeasonDone,
    role: nextRole,
    contract: nextContract,
    leaderOffer: nextSeasonDone ? 'none' : leaderOffer,
    fitness: nextFitness,
    recon: null,
    daysOff: null,
    managerTrust: nextTrust,
    seasonStandings: nextStandings,
    reputation: career.reputation + rewards.rep,
    skillPoints: career.skillPoints + rewards.sp,
    cash: career.cash + rewards.cash,
    wins: career.wins + (player.position === 1 ? 1 : 0),
    podiums: career.podiums + (player.position <= 3 ? 1 : 0),
    top10s: career.top10s + (player.position <= 10 ? 1 : 0),
    miniTour: nextMiniTour,
    history: [record, ...career.history].slice(0, 50),
  };
  record.seasonLead = seasonLeadChange(seasonLeaderId(career), seasonLeaderId(next));
  const told = applyRaceDepth(career, withScouting(next), stage, results, objectives, record);
  const settled = settleSeasonEvent(career, told.career, stage, results, objectives, told.record);
  return stepProject(settled.career, stage, results, objectives, settled.record);
}

/** Everyone starts the season fresh: form moves halfway back to neutral. Winters in his own houses add a little. */
export function nextSeasonForm(career: Pick<CareerState, 'fitness' | 'club'>): number {
  return Math.min(FORM_CEILING, Math.round((career.fitness + FORM_NEUTRAL) / 2) + career.club.houses.length * HOUSE_FORM);
}

/** Pays the season goals, files the season and opens the next one unsigned. */
export function startNextSeason(finished: CareerState): CareerState {
  const closed = closeSeason(finished);
  const { review } = closed;
  const career = closeClubYear(closed.career);
  const [champion] = sortStandings(finished);
  return {
    ...career,
    seasonNumber: career.seasonNumber + 1,
    seasonTier: getNextSeasonTier(career),
    contract: null, // last season's deal has run out, so a new one must be signed
    calendarIndex: 0,
    trainingDaysLeft: 2,
    freeRideSpThisBlock: 0,
    calendarResults: {},
    seasonCompleted: false,
    teamTable: teamTable(finished),
    seasonStandings: {},
    seasonPlaces: {},
    seasonGoals: [],
    seasonStartReputation: career.reputation,
    miniTour: null,
    titleHolder: champion?.points > 0 ? { riderId: champion.riderId, tier: finished.seasonTier, seasonNumber: finished.seasonNumber } : null,
    calendarVariant: career.calendarVariant + 1,
    seasonRaces: undefined, // fixed when the next contract is signed
    bigRaceId: null,
    demandLevel: review.nextDemand,
    fitness: nextSeasonForm(career),
    recon: null,
    daysOff: null,
    managerTrust: Math.round((career.managerTrust ?? 55) * 0.5 + 55 * 0.5),
    age: career.age + 1,
  };
}

const CAMP_PRICE: Record<TeamTier, number> = { continental: 1000, proteam: 2500, worldtour: 6000 };
const CAMP_POINTS: Record<TeamTier, number> = { continental: 20, proteam: 30, worldtour: 40 };
export const CAMP_FORM = 90;
export const CAMP_TRUST = 70;
export const CAMP_RACES = 5;
export const campTip = (career: Pick<CareerState, 'seasonNumber'>) => `camp-${career.seasonNumber}`;

/** The winter camps on offer: one a year from the second season, before the first race. A camp that would change nothing is not open. */
export function campOffer(career: CareerState): { price: number; points: number; open: Record<CampKind, boolean> } | null {
  const hasRaced = career.calendarIndex > 0 || Object.keys(career.calendarResults).length > 0 || career.seasonCompleted;
  if (!career.contract || career.seasonNumber < 2 || hasRaced || career.camp?.seasonNumber === career.seasonNumber) return null;
  if (career.seenTips.includes(campTip(career))) return null;
  return {
    price: hasFreeCamp(career) ? 0 : CAMP_PRICE[career.seasonTier],
    points: CAMP_POINTS[career.seasonTier],
    open: { form: career.fitness < CAMP_FORM, skills: true, team: career.managerTrust < CAMP_TRUST || career.protege !== null },
  };
}

export function takeCamp(career: CareerState, kind: CampKind): CareerState {
  const offer = campOffer(career);
  if (!offer || !offer.open[kind] || career.cash < offer.price) return career;
  const next: CareerState = { ...career, cash: career.cash - offer.price, camp: { seasonNumber: career.seasonNumber, kind } };
  if (kind === 'form') next.fitness = Math.max(career.fitness, CAMP_FORM);
  if (kind === 'skills') next.skillPoints += offer.points;
  if (kind === 'team') {
    next.managerTrust = Math.max(career.managerTrust, CAMP_TRUST);
    next.protege = career.protege && { ...career.protege, races: career.protege.races + CAMP_RACES };
  }
  return next;
}

/** Reputation progress towards the tier above the one the rider races in now. */
export function getNextTierProgress(
  career: Pick<CareerState, 'reputation' | 'seasonTier'>
): { nextTier: TeamTier | null; nextReq: number; pct: number } {
  const nextTier = TIER_ORDER[TIER_ORDER.indexOf(career.seasonTier) + 1] ?? null;
  if (!nextTier) return { nextTier, nextReq: TIER_THRESHOLDS.worldtour, pct: 100 };
  const nextReq = TIER_THRESHOLDS[nextTier];
  return { nextTier, nextReq, pct: Math.min(100, Math.round((career.reputation / nextReq) * 100)) };
}
