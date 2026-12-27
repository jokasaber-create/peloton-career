import { CareerState, CoachObjective, RaceResultEntry, RaceResultRecord, RiderRole, SeasonEventId, SeasonEventState, StageDefinition, Team, TeamTier } from '../types/game';
import { getDistanceScaleFactor } from '../data/stages';
import { buildStageFromCalendarEvent, CalendarEvent, getSeasonCalendar } from '../data/seasonCalendar';
import { getTeamById, getTeamsByTier } from '../data/teamsAndRiders';
import { formatOrdinal, formatSurname } from '../utils/format';
import { MAX_LESSONS } from './club';
import { addNews } from './news';
import { firstName, MAX_PROTEGE, talentOf } from './protege';
import { isOneSided } from './rival';
import { rankLevel } from './standing';
import { getSeasonRank } from './seasonGoals';

/** The turning point of a season comes when this many races are done, with races left to feel the choice in. */
export const EVENT_AFTER_RACES = 3;
/** A team this far above the rider's reputation is not one he reaches this season by racing alone. */
const OUT_OF_REACH_REP = 50;
/** Metres in front of the bunch, as a share of the race, that pay a sponsor's bet in full. */
const BREAK_SHARE = 0.12;
const MIN_BREAK_KM = 0.4;

const PAY: Record<TeamTier, number> = { continental: 1, proteam: 1.6, worldtour: 2.4 };
const LEAD_TOP: Record<TeamTier, number> = { continental: 6, proteam: 8, worldtour: 10 };
const TIERS: TeamTier[] = ['continental', 'proteam', 'worldtour'];

interface Gain {
  cash?: number;
  rep?: number;
  sp?: number;
  trust?: number;
  form?: number;
  /** Races of experience for the young teammate. */
  mateRaces?: number;
  /** Lessons for his own youth team. */
  lessons?: number;
}

interface Choice {
  label: string;
  /** What it costs and what it can give, as the rider reads it before he decides. */
  text: string;
  /** Changes the moment he chooses. The cost is always here, so the race can only give something back. */
  now?: Gain;
  /** Settled in a race. Without one the story ends with the choice. */
  raceId?: string;
  /** The job he rides that race in. */
  role?: RiderRole;
  /** Uses up the days off the bike before the next race. */
  usesDays?: boolean;
  after?: string;
}

export interface SeasonEventDef {
  id: SeasonEventId;
  title: string;
  text: string;
  choices: [Choice, Choice];
  teamId?: string;
}

interface Scene {
  career: CareerState;
  next: CalendarEvent;
  last: CalendarEvent;
  team: Team;
  tier: TeamTier;
  fee: number;
  pay: (n: number) => number;
}

const euro = (n: number) => `€${n.toLocaleString('en-US')}`;
const isHelperRole = (role: RiderRole) => role === 'domestique';

const breakTargetKm = (career: Pick<CareerState, 'distanceScale'>, courseKm: number) =>
  Math.max(MIN_BREAK_KM, Math.round(courseKm * getDistanceScaleFactor(career.distanceScale) * BREAK_SHARE * 10) / 10);

/** The nearest team that would not take him yet, at his level of racing or the one above. */
function biggerTeam(career: CareerState): Team | undefined {
  const at = TIERS.indexOf(career.seasonTier);
  return TIERS.slice(at, at + 2)
    .flatMap(getTeamsByTier)
    .filter((t) => t.id !== career.teamId && t.minReputation > career.reputation + OUT_OF_REACH_REP)
    .sort((a, b) => a.minReputation - b.minReputation)[0];
}

/** Some things only happen to a rider who has been around for a while. */
const SETTLED = 4;
/** Meetings before anyone talks about a rivalry. */
const REAL_RIVALRY = 5;
const hasRivalry = ({ rival }: CareerState) => rival !== null && rival.wins + rival.losses >= REAL_RIVALRY && !isOneSided(rival);
const isProvenLeader = (career: CareerState) => career.role === 'leader' && career.seasonHistory.some((s) => s.role === 'leader' && s.goalsTotal > 0 && s.goalsMet >= s.goalsTotal);
const hasDays = (career: CareerState) => career.trainingDaysLeft > 0;

/** Every story, with how well it fits this rider (0 when it does not) and what he reads. Nobody real is quoted or judged. */
const EVENTS: Record<SeasonEventId, { fits: (s: Scene) => number; make: (s: Scene) => Omit<SeasonEventDef, 'id'> }> = {
  bigger_team: {
    fits: ({ career }) => (biggerTeam(career) ? (career.managerTrust >= 40 ? 3 : 2) : 0),
    make: ({ career, last, team }) => {
      const big = biggerTeam(career)!;
      return {
        teamId: big.id,
        title: `${big.shortName} are watching you`,
        text: `They are above your reputation, but they have a place for next year if you finish in the top 5 of ${last.name}. Your own manager will hear about it.`,
        choices: [
          { label: 'Ride for the offer', text: `Top 5 in ${last.name} gives you a contract offer from ${big.shortName}. It costs you 8 trust now.`, now: { trust: -8 }, raceId: last.id },
          { label: `Stay loyal to ${team.shortName}`, text: 'You turn them down. You gain 6 trust.', now: { trust: 6 }, after: `You turned down ${big.shortName}, and your manager noticed.` },
        ],
      };
    },
  },
  captain_out: {
    fits: ({ career }) => (career.role === 'leader' ? 0 : isHelperRole(career.role) ? 4 : 3),
    make: ({ next, tier, pay }) => ({
      title: 'No captain for the next race',
      text: `Your captain is not at his best and takes it easy in ${next.name}. The team needs someone to ride for.`,
      choices: [
        { label: 'Take the lead', text: `The team rides for you in ${next.name}. Top ${LEAD_TOP[tier]} gives you 12 trust and ${pay(10)} reputation. It costs you 6 trust now.`, now: { trust: -6 }, raceId: next.id, role: 'leader' },
        { label: 'Work for a teammate', text: `You ride ${next.name} as a helper and give up your own chance. Do the main job and you gain 8 trust and ${euro(pay(250))}.`, raceId: next.id, role: 'domestique' },
      ],
    }),
  },
  give_lead: {
    fits: ({ career }) => (career.role === 'leader' ? 4 : 0),
    make: ({ next, tier, pay }) => ({
      title: 'A teammate needs a result',
      text: `One of your helpers has no contract for next year. He asks to be the captain in ${next.name}.`,
      choices: [
        { label: 'Give him the day', text: `You ride ${next.name} as a helper. If a teammate finishes in the top ${LEAD_TOP[tier]}, you gain 10 trust and ${pay(4)} skill points.`, raceId: next.id, role: 'domestique' },
        { label: 'Keep the lead', text: `The team rides for you, but the others do not like it. It costs you 5 trust now. Finish in the top 3 and you gain ${pay(14)} reputation.`, now: { trust: -5 }, raceId: next.id },
      ],
    }),
  },
  sponsor_break: {
    fits: ({ career, fee }) => (career.cash < fee ? 0 : career.role === 'breakaway' ? 5 : career.role === 'leader' ? 1 : 3),
    make: ({ career, next, fee }) => {
      const km = breakTargetKm(career, buildStageFromCalendarEvent(next).baseDistanceKm);
      return {
        title: 'A sponsor wants to be seen',
        text: `The sponsor pays double for time in front of the bunch in ${next.name}, where the cameras are.`,
        choices: [
          { label: 'Take the bet', text: `Put your race fee of ${euro(fee)} on it now. ${km} km in front of the bunch pays ${euro(fee * 3)}, and less pays a share.`, now: { cash: -fee }, raceId: next.id },
          { label: 'Ride your own race', text: 'No bet. The manager likes that you keep to the plan. You gain 3 trust.', now: { trust: 3 }, after: 'You kept to the plan and left the sponsor’s bet alone.' },
        ],
      };
    },
  },
  national_camp: {
    fits: ({ career }) => (career.trainingDaysLeft > 0 && career.fitness < 95 ? 2 : 0),
    make: ({ next, pay }) => ({
      title: 'The national team calls',
      text: `They have a place for you at a camp in the days before ${next.name}.`,
      choices: [
        { label: 'Go to the camp', text: `You gain ${pay(5)} skill points, 6 form and ${pay(6)} reputation. It uses all your prep days and costs you 4 trust, because your team would rather have you home.`, now: { sp: pay(5), form: 6, rep: pay(6), trust: -4 }, usesDays: true, after: 'You spent the week with the national team and came back stronger.' },
        { label: 'Stay with the team', text: 'You keep your prep days and gain 4 trust.', now: { trust: 4 }, after: 'You stayed at home and prepared with your team.' },
      ],
    }),
  },
  pay_swap: {
    fits: ({ career, fee }) => ((getSeasonRank(career) ?? 99) <= 15 && career.cash >= fee ? 2 : 0),
    make: ({ career, last, fee }) => {
      const target = rankTarget(career);
      return {
        title: 'A deal on the standings',
        text: `You are ${formatOrdinal(getSeasonRank(career)!)} in the season standings. The team offers a bonus for the final result instead of a sure fee.`,
        choices: [
          { label: 'Sign the bonus deal', text: `It costs you ${euro(fee)} now. End the season in the top ${target} and you get ${euro(fee * 4)}.`, now: { cash: -fee }, raceId: last.id },
          { label: 'Keep the sure money', text: `You get a small thank you of ${euro(Math.round(fee / 40) * 10)}, with nothing at stake.`, now: { cash: Math.round(fee / 40) * 10 }, after: 'You kept your sure money and left the bonus deal.' },
        ],
      };
    },
  },
  young_gun: {
    fits: ({ career }) => (career.protege && career.protege.level < MAX_PROTEGE ? 5 : 0),
    make: ({ career, next, tier }) => {
      const name = firstName(talentOf(career.protege!).name);
      return {
        title: `${name} asks for a day of his own`,
        text: `He has worked for you in ${career.protege!.races} races. In ${next.name} he would like to see how far he gets himself.`,
        choices: [
          { label: `Ride for ${name}`, text: `You ride ${next.name} as a helper. If he finishes in the top ${LEAD_TOP[tier] + 5}, he learns as much as in 6 races and you gain 8 trust.`, raceId: next.id, role: 'domestique' },
          { label: 'Ask him to wait', text: `He stays at your side, but the team had hoped for more from you. It costs you 3 trust now. Finish in the top 5 and he learns as much as in 3 races.`, now: { trust: -3 }, raceId: next.id },
        ],
      };
    },
  },
  rival_prize: {
    fits: ({ career, fee }) => (hasRivalry(career) && career.cash >= fee ? 5 : 0),
    make: ({ career, last, fee, pay }) => {
      const rival = career.rival!;
      return {
        title: `You against ${rival.name}`,
        text: `It is ${rival.wins}–${rival.losses} between the two of you. The organiser of ${last.name} puts up a prize for the one who finishes in front.`,
        choices: [
          { label: 'Put your name down', text: `It costs you your race fee of ${euro(fee)} now. Finish in front of ${formatSurname(rival.name)} in ${last.name} and you get ${euro(fee * 3)} and ${pay(8)} reputation.`, now: { cash: -fee }, raceId: last.id },
          { label: 'Leave it', text: 'It stays a race like any other. The manager is glad of the calm. You gain 4 trust.', now: { trust: 4 }, after: `You left the prize alone and let the season decide between you and ${formatSurname(rival.name)}.` },
        ],
      };
    },
  },
  farewell: {
    fits: ({ career, fee }) => (career.seasonNumber >= SETTLED && career.cash >= fee * 2 ? 2 : 0),
    make: ({ fee, pay }) => ({
      title: 'An old helper stops',
      text: 'The oldest rider on the team ends his career this winter. He has pulled more kilometres for others than anyone can count.',
      choices: [
        { label: 'Give him a proper farewell', text: `A dinner for the whole team costs you ${euro(fee)}. You gain 12 trust.`, now: { cash: -fee, trust: 12 }, after: 'It was a long evening, and the team has talked about it since.' },
        { label: 'Ask him to coach you', text: `He knows every trick. A winter of lessons costs you ${euro(fee * 2)}, and you gain ${pay(10)} skill points.`, now: { cash: -fee * 2, sp: pay(10) }, after: 'He stayed on for the winter and taught you what he knows.' },
      ],
    }),
  },
  bike_test: {
    fits: ({ career }) => (hasDays(career) && career.role !== 'domestique' ? 2 : 0),
    make: ({ next, pay }) => ({
      title: 'A new bike needs a race',
      text: `The team’s bike maker wants to see a prototype in ${next.name}. It is as fast as yours, but it has to be set up for you.`,
      choices: [
        { label: 'Ride the prototype', text: `Setting it up takes all your prep days. A top 10 on it in ${next.name} pays ${euro(pay(900))}.`, usesDays: true, raceId: next.id },
        { label: 'Ride what you know', text: `You keep your prep days, and get ${euro(pay(100))} for a few test laps.`, now: { cash: pay(100) }, after: 'You did a few laps on the prototype and raced your own bike.' },
      ],
    }),
  },
  home_town: {
    fits: ({ career }) => (career.seasonNumber >= SETTLED && hasDays(career) ? 2 : 0),
    make: ({ next, pay }) => ({
      title: 'Your home town asks for you',
      text: `They name the road you used to train on after you, just before ${next.name}.`,
      choices: [
        { label: 'Be there', text: `You gain ${pay(12)} reputation. It uses all your prep days.`, now: { rep: pay(12) }, usesDays: true, after: 'The whole town was out, and there is a road with your name on it now.' },
        { label: 'Send a jersey', text: 'You keep your prep days, and your own team is glad to have you there. You gain 4 trust.', now: { trust: 4 }, after: 'Your jersey hangs in the town hall, next to the road sign.' },
      ],
    }),
  },
  one_day: {
    fits: ({ career }) => (career.seasonNumber >= SETTLED && isProvenLeader(career) ? 5 : 0),
    make: ({ last, fee, pay }) => ({
      title: 'Everything on one day',
      text: `You have delivered as leader before. The team offers to build the rest of the season around you in ${last.name}.`,
      choices: [
        { label: 'Take the whole team', text: `Everyone else gives up his own plans. It costs you 10 trust now. A podium in ${last.name} gives you 18 trust, ${pay(8)} skill points and ${euro(fee * 2)}.`, now: { trust: -10 }, raceId: last.id },
        { label: 'Share the days', text: 'Others get their chances too. You gain 5 trust.', now: { trust: 5 }, after: 'You shared the days, and two teammates got a chance they had waited for.' },
      ],
    }),
  },
  early_deal: {
    fits: ({ career, fee }) => (career.seasonNumber >= SETTLED && rankLevel(career) >= 1 && career.cash >= fee ? 3 : 0),
    make: ({ last, fee }) => ({
      title: 'The talks start early',
      text: 'With your name, sponsors want to know now what you do next year. There are two ways to play it.',
      choices: [
        { label: 'Take the sure bonus', text: `You get ${euro(fee)} now, and the matter is closed. Your manager would have liked to be asked first. It costs you 3 trust.`, now: { cash: fee, trust: -3 }, after: 'You took the bonus and had the rest of the season in peace.' },
        { label: 'Let the last race talk', text: `An agent costs you ${euro(Math.round(fee / 20) * 10)} now. A top 5 in ${last.name} pays you ${euro(fee * 3)}.`, now: { cash: -Math.round(fee / 20) * 10 }, raceId: last.id },
      ],
    }),
  },
  teammate_job: {
    fits: ({ career }) => (career.managerTrust >= 30 ? 2 : 0),
    make: ({ next, pay }) => ({
      title: 'A teammate may lose his place',
      text: 'The team wants to let one of the helpers go before the season is over. He has asked if you would say something.',
      choices: [
        { label: 'Speak up for him', text: `It costs you 6 trust now. Do your main job in ${next.name} and he stays, and you gain 12 trust and ${pay(5)} skill points.`, now: { trust: -6 }, raceId: next.id },
        { label: 'Stay out of it', text: 'The manager decides alone, and likes it that way. You gain 3 trust.', now: { trust: 3 }, after: 'You stayed out of it. The helper left the team a week later.' },
      ],
    }),
  },
  junior_cup: {
    fits: ({ career }) => (career.club.youth.stage > 0 && career.club.youth.lessons < MAX_LESSONS && hasDays(career) ? 4 : 0),
    make: ({ next }) => ({
      title: 'Your youth team has its big week',
      text: `Six young riders with your name on the jersey ride the Junior Cup, just before ${next.name}.`,
      choices: [
        { label: 'Stand by the road', text: 'You see every stage and talk with them each evening. It counts as a lesson for the team, and uses all your prep days.', now: { lessons: 1 }, usesDays: true, after: 'You were there all week, and they rode with their heads up.' },
        { label: 'Call them instead', text: 'You keep your prep days, and you gain 2 form from an evening of stories.', now: { form: 2 }, after: 'They put you on the loudspeaker and asked about every race you ever won.' },
      ],
    }),
  },
  keep_jersey: {
    fits: ({ career }) => (career.seasonNumber >= SETTLED && getSeasonRank(career) === 1 ? 5 : 0),
    make: ({ last, fee }) => ({
      title: 'What is the jersey worth?',
      text: `You lead the season standings with two races to go. The team asks what you want to do with it.`,
      choices: [
        { label: 'Promise to bring it home', text: `The others work for the jersey alone. It costs you 8 trust now. Lead after ${last.name} and you gain ${euro(fee * 3)} and 14 trust.`, now: { trust: -8 }, raceId: last.id },
        { label: 'Take it race by race', text: 'No promises. You gain 3 trust.', now: { trust: 3 }, after: 'You made no promises, and nobody held you to one.' },
      ],
    }),
  },
};

/** A step above where he is now, so the bonus has to be ridden for. */
const rankTarget = (career: CareerState) => Math.max(1, Math.ceil((getSeasonRank(career) ?? 15) * 0.7));

function roll(text: string): number {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  h = Math.imul(h ^ (h >>> 15), 2246822507);
  h = Math.imul(h ^ (h >>> 13), 3266489909);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

function sceneOf(career: CareerState): Scene | null {
  const calendar = getSeasonCalendar(career.seasonTier, career.calendarVariant);
  const next = calendar[career.calendarIndex];
  if (!next) return null;
  const tier = career.seasonTier;
  const team = getTeamById(career.teamId);
  const pay = (n: number) => Math.round(n * PAY[tier]);
  return { career, next, last: calendar[calendar.length - 1], team, tier, fee: career.contract?.salaryPerRace ?? team.baseSalary, pay };
}

function makeEvent(id: SeasonEventId, scene: Scene): SeasonEventDef {
  return { id, ...EVENTS[id].make(scene) };
}

/** The story waiting for an answer, or null. The same one every time it is asked, and never last season's again. */
export function pendingSeasonEvent(career: CareerState): SeasonEventDef | null {
  if (career.seasonCompleted || !career.contract || career.calendarIndex !== EVENT_AFTER_RACES || career.seasonEvent?.seasonNumber === career.seasonNumber) return null;
  const scene = sceneOf(career);
  if (!scene) return null;
  const fitting = (Object.keys(EVENTS) as SeasonEventId[])
    .filter((id) => id !== career.seasonEvent?.id)
    .map((id) => ({ id, weight: EVENTS[id].fits(scene) }))
    .filter((e) => e.weight > 0);
  // Something new for as long as there is something new
  const unmet = fitting.filter((e) => !career.pastEvents?.includes(e.id));
  const pool = unmet.length > 0 ? unmet : fitting;
  let x = roll(`${career.seasonNumber}|${career.riderName}|${career.teamId}|${career.totals.races}`) * pool.reduce((s, e) => s + e.weight, 0);
  const picked = pool.find((e) => (x -= e.weight) < 0) ?? pool[pool.length - 1];
  return picked ? makeEvent(picked.id, scene) : null;
}

function withGain(career: CareerState, g: Gain): CareerState {
  return {
    ...career,
    cash: Math.max(0, career.cash + (g.cash ?? 0)),
    reputation: career.reputation + (g.rep ?? 0),
    skillPoints: career.skillPoints + (g.sp ?? 0),
    managerTrust: Math.max(0, Math.min(100, career.managerTrust + (g.trust ?? 0))),
    fitness: Math.min(100, career.fitness + (g.form ?? 0)),
    protege: career.protege && g.mateRaces ? { ...career.protege, races: career.protege.races + g.mateRaces } : career.protege,
    club: g.lessons ? { ...career.club, youth: { ...career.club.youth, lessons: Math.min(MAX_LESSONS, career.club.youth.lessons + g.lessons) } } : career.club,
  };
}

/** The list with this one at the end, once. */
const metAlso = (career: CareerState, id: SeasonEventId): SeasonEventId[] => [...(career.pastEvents ?? []).filter((e) => e !== id), id];

export function answerSeasonEvent(career: CareerState, pick: 0 | 1): CareerState {
  const event = pendingSeasonEvent(career);
  if (!event) return career;
  const choice = event.choices[pick];
  const { fee } = sceneOf(career)!;
  const state: SeasonEventState = {
    id: event.id,
    seasonNumber: career.seasonNumber,
    title: event.title,
    choice: pick,
    label: choice.label,
    task: choice.text,
    raceId: choice.raceId ?? null,
    teamId: event.teamId,
    fee,
    rankTarget: event.id === 'pay_swap' ? rankTarget(career) : undefined,
    // Lent for one race, so what he signed for has to be there again afterwards
    lentFrom: choice.role && choice.role !== career.role ? career.role : undefined,
    outcome: choice.raceId ? null : { done: true, text: choice.after! },
  };
  return {
    ...withGain(career, choice.now ?? {}),
    seasonEvent: state,
    pastEvents: metAlso(career, event.id),
    role: choice.role ?? career.role,
    trainingDaysLeft: choice.usesDays ? 0 : career.trainingDaysLeft,
  };
}

/** The choice that is settled in this race, for the pages before the start. */
export function eventInRace(career: Pick<CareerState, 'seasonEvent' | 'seasonNumber'>, stageId: string): SeasonEventState | null {
  const e = career.seasonEvent;
  return e && e.seasonNumber === career.seasonNumber && e.outcome === null && e.raceId === stageId ? e : null;
}

/** The team that gave its word last season, whatever the reputation says. */
export function promisedTeamId(career: Pick<CareerState, 'seasonEvent' | 'seasonNumber'>): string | null {
  const e = career.seasonEvent;
  return e?.id === 'bigger_team' && e.choice === 0 && e.outcome?.done && e.seasonNumber === career.seasonNumber - 1 ? e.teamId ?? null : null;
}

/** What the choice came to in this race. */
function judge(e: SeasonEventState, after: CareerState, stage: StageDefinition, results: RaceResultEntry[], objectives: CoachObjective[], record: RaceResultRecord): { done: boolean; text: string; gain: Gain } {
  const { tier } = stage;
  const pay = (n: number) => Math.round(n * PAY[tier]);
  const { position } = record;
  const place = formatOrdinal(position);
  const no = (text: string) => ({ done: false, text, gain: {} });
  switch (e.id) {
    case 'bigger_team': {
      const name = getTeamById(e.teamId ?? null).shortName;
      return position <= 5
        ? { done: true, text: `You were ${place}, and ${name} keep a place for you next season.`, gain: {} }
        : no(`You were ${place}. ${name} wanted a top 5, so the place goes to someone else.`);
    }
    case 'captain_out': {
      if (e.choice === 0)
        return position <= LEAD_TOP[tier]
          ? { done: true, text: `You led the team to ${place} place, and the manager will not forget it.`, gain: { trust: 12, rep: pay(10) } }
          : no(`You led the team and were ${place}. They had hoped for a top ${LEAD_TOP[tier]}.`);
      return objectives.some((o) => o.kind === 'primary' && o.completed)
        ? { done: true, text: 'You gave up your own chance and did the job for the team.', gain: { trust: 8, cash: pay(250) } }
        : no('You rode for the team, but the main job was not done.');
    }
    case 'give_lead': {
      if (e.choice === 1)
        return position <= 3 ? { done: true, text: `You kept the lead and were ${place}. Nobody asks any more.`, gain: { rep: pay(14) } } : no(`You kept the lead and were ${place}. The others remember who wanted the day.`);
      const best = results.filter((r) => !r.isPlayer && r.teamId === after.teamId).sort((a, b) => a.position - b.position)[0];
      return best && best.position <= LEAD_TOP[tier]
        ? { done: true, text: `Your teammate ${best.name} was ${formatOrdinal(best.position)} with your help.`, gain: { trust: 10, sp: pay(4) } }
        : no(`You gave the day away, and the best of your teammates was ${best ? formatOrdinal(best.position) : 'not there'}.`);
    }
    case 'sponsor_break': {
      const target = breakTargetKm(after, stage.baseDistanceKm);
      const km = record.frontKm ?? 0;
      const cash = Math.round((e.fee * 3 * Math.min(1, km / target)) / 10) * 10;
      return cash > 0 ? { done: km >= target, text: `${km.toFixed(1)} km in front of the bunch paid ${euro(cash)}.`, gain: { cash } } : no('You were never clear of the bunch, so the sponsor keeps the money.');
    }
    case 'pay_swap': {
      const rank = getSeasonRank(after);
      return rank !== null && rank <= (e.rankTarget ?? 1)
        ? { done: true, text: `You ended the season ${formatOrdinal(rank)}, and the bonus of ${euro(e.fee * 4)} is yours.`, gain: { cash: e.fee * 4 } }
        : no(`You needed the top ${e.rankTarget} of the standings${rank === null ? '' : ` and ended ${formatOrdinal(rank)}`}. No bonus.`);
    }
    case 'young_gun': {
      const mate = results.find((r) => r.riderId === after.protege?.id);
      const name = after.protege ? firstName(talentOf(after.protege).name) : 'He';
      if (e.choice === 1)
        return position <= 5 ? { done: true, text: `You were ${place}, and ${name} saw from close by how it is done.`, gain: { mateRaces: 3 } } : no(`You were ${place}. ${name} said nothing, but he had hoped for more.`);
      return mate && mate.position <= LEAD_TOP[tier] + 5
        ? { done: true, text: `${name} was ${formatOrdinal(mate.position)} with you at his side. He will not forget it.`, gain: { trust: 8, mateRaces: 6 } }
        : no(`${name} was ${mate ? formatOrdinal(mate.position) : 'not there'}. He thanked you for the day anyway.`);
    }
    case 'rival_prize': {
      const { rival } = after;
      const other = rival && results.find((r) => r.riderId === rival.riderId);
      if (!other) return { done: false, text: 'Your rival was not at the start, so you got your money back.', gain: { cash: e.fee } };
      const him = formatSurname(other.name);
      return position < other.position
        ? { done: true, text: `You were ${place} and ${him} ${formatOrdinal(other.position)}. The prize is yours.`, gain: { cash: e.fee * 3, rep: pay(8) } }
        : no(`${him} was ${formatOrdinal(other.position)} and you ${place}. The prize goes to him.`);
    }
    case 'bike_test':
      return position <= 10
        ? { done: true, text: `You were ${place} on the prototype, and the bike maker paid ${euro(pay(900))}.`, gain: { cash: pay(900) } }
        : no(`You were ${place} on the prototype. The bike maker had hoped for a top 10.`);
    case 'one_day':
      return position <= 3
        ? { done: true, text: `The team put everything on one day, and you were ${place}.`, gain: { trust: 18, sp: pay(8), cash: e.fee * 2 } }
        : no(`The team put everything on one day, and you were ${place}. The bus was quiet on the way home.`);
    case 'early_deal':
      return position <= 5
        ? { done: true, text: `You were ${place}, and the sponsors paid ${euro(e.fee * 3)} for your name.`, gain: { cash: e.fee * 3 } }
        : no(`You were ${place}. The sponsors signed someone else.`);
    case 'teammate_job':
      return objectives.some((o) => o.kind === 'primary' && o.completed)
        ? { done: true, text: 'You did the job, and the teammate you spoke up for keeps his.', gain: { trust: 12, sp: pay(5) } }
        : no('The job was not done, and your word was not enough. The teammate had to go.');
    case 'keep_jersey': {
      const rank = getSeasonRank(after);
      return rank === 1
        ? { done: true, text: `You promised the jersey and brought it home, for ${euro(e.fee * 3)}.`, gain: { cash: e.fee * 3, trust: 14 } }
        : no(`You promised the jersey and ended the season ${rank === null ? 'without points' : formatOrdinal(rank)}.`);
    }
    default:
      return no('');
  }
}

/** Gives a lent job back and pays what the choice came to. `before` is the career at the start line. */
export function settleSeasonEvent(
  before: CareerState,
  after: CareerState,
  stage: StageDefinition,
  results: RaceResultEntry[],
  objectives: CoachObjective[],
  record: RaceResultRecord
): { career: CareerState; record: RaceResultRecord } {
  const e = eventInRace(before, stage.id);
  // Riding on without an answer is an answer too, and it keeps the story out of the next season
  if (!e) {
    const missed = pendingSeasonEvent(before);
    if (!missed || stage.id !== sceneOf(before)?.next.id) return { career: after, record };
    const state: SeasonEventState = { id: missed.id, seasonNumber: before.seasonNumber, title: missed.title, choice: null, label: 'No answer', task: '', raceId: null, fee: 0, outcome: { done: false, text: 'You did not answer, and the chance went by.' } };
    return { career: { ...after, seasonEvent: state, pastEvents: metAlso(before, missed.id) }, record };
  }
  const { done, text, gain } = judge(e, after, stage, results, objectives, record);
  let career = withGain(after, gain);
  if (e.lentFrom) career = { ...career, role: e.lentFrom, contract: before.contract, leaderOffer: before.leaderOffer };
  const told: RaceResultRecord = { ...record, leaderOffered: e.lentFrom ? false : record.leaderOffered, turningPoint: { title: e.title, choice: e.label, done, text, cash: gain.cash ?? 0, rep: gain.rep ?? 0, sp: gain.sp ?? 0, trust: career.managerTrust - after.managerTrust } };
  return {
    record: told,
    career: addNews(
      { ...career, seasonEvent: { ...e, outcome: { done, text } }, history: career.history.map((h) => (h.id === record.id ? told : h)) },
      [{ kind: 'team', headline: e.title, body: text }]
    ),
  };
}

const IDS = Object.keys(EVENTS);

export function readSeasonEvent(v: unknown): SeasonEventState | null {
  const e = v as SeasonEventState | undefined;
  return e && IDS.includes(e.id) && typeof e.seasonNumber === 'number' && typeof e.title === 'string' ? { ...e, fee: Number(e.fee) || 0, outcome: e.outcome ?? null } : null;
}
