import { CareerState, ClubState, TeamTier } from '../types/game';
import { TRAINING_ROUTES } from '../data/trainingRoutes';
import { formatOrdinal, formatSurname } from '../utils/format';
import { makeRoomForYoung, releaseMate } from './crew';
import { addNews } from './news';
import { firstName, MAX_PROTEGE, PROTEGE_STEPS, talentOf, YOUTH_TALENT } from './protege';

/** Things with the rider's name on them, bought once. They change what surrounds him, and hardly how fast he is. */

export const NO_CLUB: ClubState = { youth: { stage: 0, lessons: 0, rider: null, graduates: [], results: [] }, houses: [], bikeHex: null, fanDays: 0, lastFanDay: null };

/** The frame paint that is his own colour. */
export const OWN_PAINT = 'own';
const OWN_PAINT_PRICE = 15000;

export const YOUTH_STAGES: { price: number; title: string; text: string }[] = [
  { price: 4000, title: 'Six bikes and a van', text: 'A youth team with your name rides its first races. You hear how its season went.' },
  { price: 12000, title: 'A real race calendar', text: 'The best of them stands out, and you give him his name.' },
  { price: 24000, title: 'A coach of their own', text: 'Your best young rider can turn pro and ride next to you, from level 2.' },
  { price: 40000, title: 'A house and a school', text: 'They live and train together. Your best young rider now turns pro at level 3.' },
];
const TURNS_PRO_FROM = 3;

/** Invented names for the riders of the youth team. */
export const YOUTH_NAMES = ['Noah Lindegaard', 'Mats Verhoeven', 'Elio Santerre', 'Kasper Rosholm', 'Tobias Fjelde', 'Ruben Calderone', 'Oskar Tvedt', 'Milan Dubrecq', 'Jonas Havrebjerg', 'Teo Marchetto', 'Finn Oosterveld', 'Hugo Belcastel'];

/** Names to choose between: three at a time, and nobody twice. */
export function youthNames(club: ClubState): string[] {
  const { graduates, rider } = club.youth;
  const free = YOUTH_NAMES.filter((n) => !graduates.includes(n) && n !== rider);
  const from = (graduates.length * 3) % Math.max(1, free.length);
  return [...free.slice(from), ...free.slice(0, from)].slice(0, 3);
}

export interface House {
  id: string;
  name: string;
  text: string;
  lat: number;
  lon: number;
}

const HOUSE_PRICE = 9000;
/** Form at the start of every season from each house, and from the first finish of each route near it. */
export const HOUSE_FORM = 2;

export const HOUSES: House[] = [
  { id: 'house-north', name: 'House by the North Sea', text: 'Wind, sea and short hills, and a ferry to the fjords.', lat: 56.6, lon: 9.4 },
  { id: 'house-low', name: 'House in the Low Countries', text: 'Dykes and cobbles from the front door.', lat: 51.6, lon: 4 },
  { id: 'house-ardennes', name: 'House in the Ardennes', text: 'A climb in every direction.', lat: 50.2, lon: 5.9 },
  { id: 'house-west', name: 'House on the Loire', text: 'Vineyards, chapels, and the roads to Paris and the ocean.', lat: 47.5, lon: -0.6 },
  { id: 'house-alps', name: 'House in the Alps', text: 'The hairpins start at the end of the street.', lat: 45.3, lon: 6.3 },
  { id: 'house-italy', name: 'House in Tuscany', text: 'White roads between the hills, and the sea an hour away.', lat: 43.5, lon: 10.4 },
  { id: 'house-pyrenees', name: 'House in the Pyrenees', text: 'Sunflowers to the north, passes to the south.', lat: 43, lon: -0.4 },
];

/** The house a route belongs to is simply the nearest one, so new routes on the map find theirs. */
export function houseOfRoute(routeId: string): House | undefined {
  const route = TRAINING_ROUTES.find((r) => r.id === routeId);
  if (!route) return undefined;
  const away = (h: House) => (h.lat - route.lat) ** 2 + ((h.lon - route.lon) * Math.cos((route.lat * Math.PI) / 180)) ** 2;
  return HOUSES.reduce((best, h) => (away(h) < away(best) ? h : best));
}

export interface ClubItem {
  id: string;
  name: string;
  price: number;
}

/** Nothing here is within reach of a new rider, so it is not shown before it could be. */
export const isClubOpen = (career: Pick<CareerState, 'seasonNumber' | 'cash' | 'club' | 'savingFor'>): boolean =>
  career.seasonNumber > 1 || career.cash >= YOUTH_STAGES[0].price || career.club.youth.stage > 0 || career.savingFor?.kind === 'club';

type Owner = { club: ClubState };

const itemIds = ['youth', 'bike', ...HOUSES.map((h) => h.id)];

/** What a thing costs now, or nothing when there is no more of it to buy. */
export function clubItem({ club }: Owner, id: string): ClubItem | undefined {
  if (id === 'youth') {
    const step = YOUTH_STAGES[club.youth.stage];
    return step && { id, name: club.youth.stage === 0 ? 'Your youth team' : `Your youth team, step ${club.youth.stage + 1}`, price: step.price };
  }
  if (id === 'bike') return club.bikeHex ? undefined : { id, name: 'Your own bike colour', price: OWN_PAINT_PRICE };
  const house = HOUSES.find((h) => h.id === id);
  return house && !club.houses.includes(id) ? { id, name: house.name, price: HOUSE_PRICE } : undefined;
}

/** The cheapest thing still to have. */
export function nextClubItem(owner: Owner): ClubItem | undefined {
  return itemIds.flatMap((id) => clubItem(owner, id) ?? []).sort((a, b) => a.price - b.price)[0];
}

const FIRST_COLOUR = '#0fa3b1';

export function buyClubItem(career: CareerState, id: string): CareerState {
  const item = clubItem(career, id);
  if (!item || career.cash < item.price) return career;
  const { club } = career;
  const paid: CareerState = { ...career, cash: career.cash - item.price, savingFor: career.savingFor?.id === id ? null : career.savingFor };
  if (id === 'youth') {
    const stage = club.youth.stage + 1;
    const next = { ...paid, club: { ...club, youth: { ...club.youth, stage } } };
    return stage === 1 ? addNews(next, [{ kind: 'team', headline: `${formatSurname(career.riderName)} starts a youth team`, body: 'Six young riders, one van, and your name on the jersey.' }]) : next;
  }
  if (id === 'bike') return { ...paid, framePaint: OWN_PAINT, ownedPaints: [...career.ownedPaints, OWN_PAINT], club: { ...club, bikeHex: FIRST_COLOUR } };
  return { ...paid, club: { ...club, houses: [...club.houses, id] } };
}

/** The colour can be mixed again as often as he likes. */
export function mixColour(career: CareerState, hex: string): CareerState {
  if (!career.club.bikeHex || !/^#[0-9a-f]{6}$/i.test(hex)) return career;
  return { ...career, framePaint: OWN_PAINT, club: { ...career.club, bikeHex: hex } };
}

export function nameYouthRider(career: CareerState, name: string): CareerState {
  const { club } = career;
  if (club.youth.stage < 2 || club.youth.rider || !youthNames(club).includes(name)) return career;
  return { ...career, club: { ...club, youth: { ...club.youth, rider: name } } };
}

export const MAX_LESSONS = 10;
/** Races of experience a young rider brings along for each lesson. */
const LESSON_RACES = 1;

/** Skill points can be passed on. Each lesson costs a little more than the last. */
export function lessonCost(club: ClubState): number | null {
  return club.youth.stage < 1 || club.youth.lessons >= MAX_LESSONS ? null : 40 + club.youth.lessons * 20;
}

export function giveLesson(career: CareerState): CareerState {
  const cost = lessonCost(career.club);
  if (cost === null || career.skillPoints < cost) return career;
  const { youth } = career.club;
  return { ...career, skillPoints: career.skillPoints - cost, club: { ...career.club, youth: { ...youth, lessons: youth.lessons + 1 } } };
}

const turnsProAt = (club: ClubState) => (club.youth.stage >= 4 ? 3 : 2);

/** Why the best young rider can not turn pro yet, or null when he can. */
export function turnProBlock(career: Pick<CareerState, 'club' | 'protege' | 'miniTour'>): string | null {
  const { youth } = career.club;
  if (youth.stage < TURNS_PRO_FROM) return 'He needs a coach first. That is step 3.';
  if (!youth.rider) return 'Give him a name first.';
  if (career.miniTour?.active) return 'Not in the middle of the Tour.';
  if (career.protege && career.protege.level < MAX_PROTEGE) return `${firstName(talentOf(career.protege).name)} is still learning. The place is free when he reaches level ${MAX_PROTEGE}.`;
  return null;
}

/** The young rider takes the place next to the player. The one before him is ready to lead a team of his own. */
export function turnPro(before: CareerState): CareerState {
  if (turnProBlock(before) !== null) return before;
  const career = before.protege ? releaseMate(before, before.protege.id) : makeRoomForYoung(before);
  const { youth } = career.club;
  const name = youth.rider!;
  const level = turnsProAt(career.club);
  const old = career.protege && talentOf(career.protege).name;
  const races = PROTEGE_STEPS.find((s) => s.level === level)!.races + youth.lessons * LESSON_RACES;
  return addNews(
    {
      ...career,
      protege: { id: YOUTH_TALENT, name, level, races, best: null },
      savingFor: career.savingFor?.kind === 'teammate' ? null : career.savingFor,
      club: { ...career.club, youth: { ...youth, rider: null, graduates: [...youth.graduates, name] } },
    },
    [{ kind: 'transfer', headline: `${name} turns pro from ${formatSurname(career.riderName)}’s youth team`, body: old ? `He takes the place of ${old}, who moves on to lead a team of his own.` : 'He rides next to you from the next race.' }]
  );
}

const FAN_DAY: Record<TeamTier, { price: number; rep: number }> = { continental: { price: 800, rep: 5 }, proteam: { price: 2000, rep: 10 }, worldtour: { price: 4000, rep: 20 } };

/** One a season. */
export const fanDay = (career: Pick<CareerState, 'seasonTier' | 'club' | 'seasonNumber'>) => ({ ...FAN_DAY[career.seasonTier], isDone: career.club.lastFanDay === career.seasonNumber });

export function holdFanDay(career: CareerState): CareerState {
  const { price, rep, isDone } = fanDay(career);
  if (isDone || career.cash < price) return career;
  return addNews({ ...career, cash: career.cash - price, reputation: career.reputation + rep, club: { ...career.club, fanDays: career.club.fanDays + 1, lastFanDay: career.seasonNumber } }, [
    { kind: 'team', headline: `Full house at the ${formatSurname(career.riderName)} fan day`, body: 'A short ride together, a long queue for signatures, and more signs along the road from now on.' },
  ]);
}

function roll(text: string): number {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  return ((Math.imul(h ^ (h >>> 15), 2246822507) >>> 8) % 1000) / 1000;
}

/** How the youth team did in its big race of the year. Better with every step and every lesson, and never the same twice. */
export function youthPlace(career: Pick<CareerState, 'club' | 'seasonNumber' | 'riderName'>): number {
  const { stage, lessons } = career.club.youth;
  return Math.max(1, Math.round(23 - stage * 3 - lessons * 1.1 + (roll(`${career.riderName}|${career.seasonNumber}|youth`) - 0.5) * 9));
}

export function youthLine(club: ClubState, place: number): string {
  const who = club.youth.rider ? `${club.youth.rider} was` : 'Your best rider was';
  return place === 1 ? `${club.youth.rider ?? 'One of your riders'} won the Junior Cup for your youth team.` : `${who} ${formatOrdinal(place)} in the Junior Cup for your youth team.`;
}

/** Files the youth team's season when the player's own ends. */
export function closeClubYear(career: CareerState): CareerState {
  const { club } = career;
  if (club.youth.stage === 0 || club.youth.results[0]?.seasonNumber === career.seasonNumber) return career;
  const place = youthPlace(career);
  const results = [{ seasonNumber: career.seasonNumber, place }, ...club.youth.results].slice(0, 12);
  return addNews({ ...career, club: { ...club, youth: { ...club.youth, results } } }, [{ kind: 'team', headline: youthLine(club, place) }]);
}

export function readClub(v: unknown): ClubState {
  const c = (typeof v === 'object' && v !== null ? v : {}) as Partial<ClubState>;
  const y: Partial<ClubState['youth']> = c.youth ?? {};
  const whole = (n: unknown, max: number) => Math.max(0, Math.min(max, Math.round(Number(n)) || 0));
  return {
    youth: {
      stage: whole(y.stage, YOUTH_STAGES.length),
      lessons: whole(y.lessons, MAX_LESSONS),
      rider: typeof y.rider === 'string' ? y.rider : null,
      graduates: Array.isArray(y.graduates) ? y.graduates : [],
      results: Array.isArray(y.results) ? y.results : [],
    },
    houses: Array.isArray(c.houses) ? c.houses.filter((id) => HOUSES.some((h) => h.id === id)) : [],
    bikeHex: typeof c.bikeHex === 'string' ? c.bikeHex : null,
    fanDays: whole(c.fanDays, 999),
    lastFanDay: typeof c.lastFanDay === 'number' ? c.lastFanDay : null,
  };
}
