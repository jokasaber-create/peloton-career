import { CareerState, ContractOffer, RaceResultEntry, RivalMeeting, RivalState } from '../types/game';
import { buildStageFromCalendarEvent } from '../data/seasonCalendar';
import { getRiderById, getRiderOverall, getRidersByTeam, getTeamById, getTeamsByTier, isOnFirstTeam } from '../data/teamsAndRiders';
import { selectStartListEntries } from './startList';
import { careerCalendar } from './seasonRaces';

/** Races of the season to wait for, so one lucky or bad day does not choose the rival. */
const RACES_BEFORE_PICK = 2;
/** Meetings before a duel can be called one-sided, and the smaller share of wins that keeps it alive. */
const MIN_MEETINGS = 3;
const MIN_SHARE = 0.25;
/** A new rival has to be clearly closer than the old one, in places. */
const CLEARLY_CLOSER = 1.5;

/** The rival still races against the player: same level, other team. Anyone else is let go. */
export function rivalForSeason(career: Pick<CareerState, 'rival' | 'teamId' | 'seasonTier'>): RivalState | null {
  const { rival } = career;
  return rival && rival.teamId !== career.teamId && getTeamById(rival.teamId).tier === career.seasonTier ? rival : null;
}

/** Teams that line up for every race whichever team the player is in. */
const ALWAYS_STARTING = 6;
/** How often a rival at the same level takes a place the player turned down. */
const TAKES_YOUR_PLACE = 0.5;
/** The duel comes late enough for both to have something to settle. */
const DUEL_FROM_RACE = 4;

function chance(text: string): number {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  return ((Math.imul(h ^ (h >>> 15), 2246822507) >>> 8) % 1000) / 1000;
}

/**
 * What the rival does over the winter, once the player has signed. He follows a level up as long as it is a contest,
 * and he likes the teams that wanted the player. On the same team they are no rivals any more.
 */
export function rivalAfterSigning(
  before: Pick<CareerState, 'rival' | 'reputation'>,
  signed: Pick<CareerState, 'rival' | 'teamId' | 'seasonTier' | 'seasonNumber' | 'calendarIndex' | 'calendarVariant' | 'seasonRaces' | 'seasonCompleted'>,
  offers: ContractOffer[]
): RivalState | null {
  const { rival } = before;
  if (!rival || rival.teamId === signed.teamId) return null;
  const isSameLevel = getTeamById(rival.teamId).tier === signed.seasonTier;
  if (!isSameLevel && isOneSided(rival)) return null;
  const wanted = new Set(offers.filter((o) => o.teamId !== signed.teamId && before.reputation >= o.minReputation && !o.withdrawn).map((o) => o.teamId));
  const open = getTeamsByTier(signed.seasonTier).slice(0, ALWAYS_STARTING).filter((t) => t.id !== signed.teamId && t.id !== rival.teamId);
  const choices = open.filter((t) => wanted.has(t.id));
  const roll = chance(`${rival.riderId}|${signed.seasonNumber}`);
  // A second move at the same level would put a third rider on the road, so he stays where he is
  if (isSameLevel && (rival.transfer || choices.length === 0 || roll >= TAKES_YOUR_PLACE)) return withDuel(rival, signed);
  const from = choices.length > 0 ? choices : open;
  const team = from[Math.floor(chance(`${rival.riderId}|${signed.seasonNumber}|team`) * from.length)];
  const role = getRiderById(rival.riderId)?.role;
  const [replaced] = getRidersByTeam(team.id)
    .slice(0, 5)
    .filter((r) => !r.isStar && r.id !== rival.riderId && isOnFirstTeam(r))
    .sort((a, b) => Number(b.role === role) - Number(a.role === role) || getRiderOverall(b) - getRiderOverall(a));
  if (!replaced) return isSameLevel ? withDuel(rival, signed) : null;
  return withDuel({ ...rival, teamId: team.id, transfer: { riderId: rival.riderId, teamId: team.id, replacesId: replaced.id } }, signed);
}

/** Marks the race of the season that the two of them settle it in, if there is one left. */
function withDuel(rival: RivalState, career: Pick<CareerState, 'seasonNumber' | 'seasonTier' | 'calendarVariant' | 'seasonRaces' | 'calendarIndex' | 'seasonCompleted'>): RivalState {
  if (rival.duel?.seasonNumber === career.seasonNumber) return rival;
  const calendar = careerCalendar(career);
  const event = career.seasonCompleted ? undefined : calendar[Math.max(career.calendarIndex, DUEL_FROM_RACE - 1)];
  return { ...rival, duel: event && { seasonNumber: career.seasonNumber, eventId: event.id } };
}

const DUEL_PAY = { rep: 3, sp: 4 };
const DUEL_TIER = { continental: 1, proteam: 1.6, worldtour: 2.4 };
export const duelPay = (tier: CareerState['seasonTier']) => ({ rep: Math.round(DUEL_PAY.rep * DUEL_TIER[tier]), sp: Math.round(DUEL_PAY.sp * DUEL_TIER[tier]) });

export const isDuelRace = (career: Pick<CareerState, 'rival' | 'seasonNumber'>, eventId: string) =>
  career.rival?.duel?.seasonNumber === career.seasonNumber && career.rival.duel.eventId === eventId;

/** What the pages before the start say about the duel, in facts and numbers. */
export function duelLine(career: Pick<CareerState, 'rival' | 'seasonNumber' | 'seasonTier'>, eventId: string): string | null {
  const { rival } = career;
  if (!rival || rival.duel?.isWon !== undefined || !isDuelRace(career, eventId)) return null;
  const score = rival.wins === rival.losses ? `It is ${rival.wins}–${rival.losses} between you` : `${rival.wins > rival.losses ? 'You lead' : 'He leads'} ${Math.max(rival.wins, rival.losses)}–${Math.min(rival.wins, rival.losses)}`;
  const pay = duelPay(career.seasonTier);
  return `Duel race: you against ${rival.name}. ${score}. Finish in front of him for ${pay.rep} reputation and ${pay.sp} skill points.`;
}

export function isOneSided(rival: Pick<RivalState, 'wins' | 'losses'>): boolean {
  const met = rival.wins + rival.losses;
  return met >= MIN_MEETINGS && Math.min(rival.wins, rival.losses) / met < MIN_SHARE;
}

/** How far apart two riders have been this season: places per race, and season points per race on top. */
function distance(career: CareerState, results: RaceResultEntry[], riderId: string, playerId: string): number {
  const mine = career.seasonPlaces?.[playerId] ?? {};
  const theirs = career.seasonPlaces?.[riderId] ?? {};
  let gaps = Object.keys(mine).filter((ev) => theirs[ev] !== undefined).map((ev) => Math.abs(mine[ev] - theirs[ev]));
  if (gaps.length === 0) {
    const place = (id: string) => results.find((r) => r.riderId === id)?.position ?? results.length;
    gaps = [Math.abs(place(riderId) - place(playerId))];
  }
  const points = (id: string) => career.seasonStandings[id]?.points ?? 0;
  const races = Math.max(1, Object.keys(career.calendarResults).length);
  return gaps.reduce((a, b) => a + b, 0) / gaps.length + Math.abs(points(riderId) - points(playerId)) / races;
}

/** The opponent closest to the player in results and points who lines up for nearly every race of the season. */
export function pickRival(career: CareerState, results: RaceResultEntry[], notRiderId?: string): RivalState | null {
  const player = results.find((r) => r.isPlayer);
  if (!player || Object.keys(career.calendarResults).length < RACES_BEFORE_PICK) return null;
  const starts = new Map<string, number>();
  const calendar = careerCalendar(career);
  for (const ev of calendar) {
    for (const { rider } of selectStartListEntries(buildStageFromCalendarEvent(ev), career.teamId)) {
      starts.set(rider.id, (starts.get(rider.id) ?? 0) + 1);
    }
  }
  const best = results
    .filter(
      (r) =>
        !r.isPlayer &&
        r.riderId !== notRiderId &&
        r.teamId !== career.teamId &&
        (starts.get(r.riderId) ?? 0) >= calendar.length - 1
    )
    .map((r) => ({ r, d: distance(career, results, r.riderId, player.riderId) }))
    .sort((a, b) => a.d - b.d)[0]?.r;
  if (!best) return null;
  return {
    riderId: best.riderId,
    name: best.name,
    teamId: best.teamId,
    sinceSeason: career.seasonNumber,
    wins: 0,
    losses: 0,
    lastMeeting: null,
  };
}

/** Keeps the rival while it is a contest at the same level, and adds today's result to the head-to-head. */
export function updateRival(
  career: CareerState,
  results: RaceResultEntry[],
  stageName: string,
  stageId?: string
): { rival: RivalState | null; meeting?: RivalMeeting } {
  const player = results.find((r) => r.isPlayer);
  let rival = rivalForSeason(career);
  const isDuel = stageId !== undefined && isDuelRace(career, stageId);
  // Nobody walks away from the duel before it is ridden
  if (rival && player && !isDuel && isOneSided(rival)) {
    const closer = pickRival(career, results, rival.riderId);
    const d = (id: string) => distance(career, results, id, player.riderId);
    if (closer && d(closer.riderId) + CLEARLY_CLOSER <= d(rival.riderId)) rival = { ...closer, duel: rival.duel?.isWon === undefined ? undefined : rival.duel };
  }
  rival = rival ?? pickRival(career, results);
  const other = rival && results.find((r) => r.riderId === rival!.riderId);
  if (!rival || !player || !other) return { rival: rival && withDuel(rival, career) };
  const meeting: RivalMeeting = {
    riderId: rival.riderId,
    name: rival.name,
    stageName,
    playerPosition: player.position,
    rivalPosition: other.position,
  };
  const ahead = player.position < other.position;
  return {
    meeting,
    rival: withDuel(
      {
        ...rival,
        wins: rival.wins + (ahead ? 1 : 0),
        losses: rival.losses + (ahead ? 0 : 1),
        lastMeeting: meeting,
        duel: isDuel ? { ...rival.duel!, isWon: ahead } : rival.duel,
      },
      career
    ),
  };
}
