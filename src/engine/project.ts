import { getSeasonCalendar } from '../data/seasonCalendar';
import { getStageById } from '../data/stages';
import { getTeamById } from '../data/teamsAndRiders';
import { CareerState, CoachObjective, Project, ProjectId, RaceResultEntry, RaceResultRecord, RiderRole, SeasonGoal, StageDefinition, Team, TeamTableRow, TeamTier } from '../types/game';
import { formatOrdinal, listNames } from '../utils/format';
import { SEASON_POINTS_TABLE } from './career';
import { addNews } from './news';
import { tell } from './newsText';
import { PROJECT_DONE, PROJECT_HIT, PROJECT_LEFT, PROJECT_MISSED, PROJECT_SIGNED, ProjectScene, sceneNote } from './projectText';
import { talentOf } from './protege';
import { terrainOf } from './raceCatalog';
import { goalPay } from './seasonGoals';
import { textRoll } from '../utils/textRoll';

/**
 * The two-season aim. From the third season on the manager offers three when a contract is signed, and the one that is
 * picked takes the place of a goal for the season. How much is asked follows from the rider's own results, so that it
 * is about as likely to work out as not, whoever he is.
 */
export const PROJECT_FROM_SEASON = 3;
const PROJECT_SEASONS = 2;
const OFFERED = 3;
/** Which of the three yearly goals makes room: the second is always the big result. */
const REPLACED_GOAL = 1;

const PAY_WEIGHT = 5;
export const PROJECT_TRUST = 15;
/** On top of the fee in the next contract with the team it was reached with. */
export const PROJECT_FEE = 1.1;

type Land = StageDefinition['biome'];
const LANDS: Record<Land, string> = { coastal: 'the coast', hills: 'the hills', boulevard: 'the boulevards', alpine: 'the high mountains' };
const HOME: Record<'flat' | 'hilly', Land[]> = { flat: ['coastal', 'boulevard'], hilly: ['hills', 'alpine'] };
const isFlatRider = (career: Pick<CareerState, 'specialty'>) => career.specialty?.type === 'sprinter' || career.specialty?.type === 'rouleur';
const CLASSICS = ['wt-1-classic', 'wt-2-liege'];

// --- How likely something is

/** Places that can be asked for, the best first. */
const PLACES = [1, 3, 5, 10, 15, 20];
const TIERS: TeamTier[] = ['continental', 'proteam', 'worldtour'];
/** What a level up does to a place, and how much a first guess weighs against the results there are. */
const LEVEL_UP = Math.log(1.4);
const GUESS = { place: Math.log(12), spread: 0.8, weight: 1 };
const FORM_RACES = 10;

export interface RiderForm {
  mean: number;
  spread: number;
}

/** The rider's places as a bell curve over the logarithm, read from his last races. */
export function riderForm(history: Pick<RaceResultRecord, 'position' | 'tier'>[], tier: TeamTier): RiderForm {
  const places = history.slice(0, FORM_RACES).map((h) => Math.log(h.position) + (TIERS.indexOf(tier) - TIERS.indexOf(h.tier ?? 'continental')) * LEVEL_UP);
  const n = places.length + GUESS.weight;
  const mean = (places.reduce((a, b) => a + b, 0) + GUESS.weight * GUESS.place) / n;
  const spread = Math.sqrt((places.reduce((a, b) => a + (b - mean) ** 2, 0) + GUESS.weight * GUESS.spread ** 2) / n);
  return { mean, spread };
}

/** The normal distribution, by the logistic curve that lies closest to it. */
const normal = (z: number) => 1 / (1 + Math.exp(-1.702 * z));
export const chanceOfPlace = (form: RiderForm, place: number) => normal((Math.log(place + 0.5) - form.mean) / form.spread);

/** At least `count` times in `n` races with chance `p` in each. */
export function chanceOfCount(n: number, p: number, count: number): number {
  let below = 0;
  let term = (1 - p) ** n;
  for (let k = 0; k < count && k <= n; k++) {
    below += term;
    term *= ((n - k) / (k + 1)) * (p / (1 - p));
  }
  return 1 - below;
}

/** At least `count` kinds of course, with this many races of each. */
function chanceOfLands(races: number[], p: number, count: number): number {
  let spread = [1];
  for (const n of races) {
    const hit = 1 - (1 - p) ** n;
    spread = [...spread, 0].map((x, k) => x * (1 - hit) + (k > 0 ? spread[k - 1] * hit : 0));
  }
  return spread.slice(count).reduce((a, b) => a + b, 0);
}

/** An aim has to be about as likely as not. */
interface Fair {
  from: number;
  to: number;
}
const FAIR: Fair = { from: 0.36, to: 0.64 };
/** For a rider with few fair aims in reach. */
const NEARLY_FAIR: Fair = { from: 0.2, to: 0.8 };
interface Ask {
  place: number;
  count: number;
}

/** The best place that is fair to ask for, and how often. */
function fairAsk(fair: Fair, chance: (a: Ask) => number, counts: number[]): Ask | null {
  for (const place of PLACES) {
    const [best] = counts.map((count) => ({ place, count, off: Math.abs(chance({ place, count }) - 0.5) })).sort((a, b) => a.off - b.off);
    const c = chance(best);
    if (c >= fair.from && c <= fair.to) return { place: best.place, count: best.count };
  }
  return null;
}

const upTo = (n: number) => Array.from({ length: n }, (_, i) => i + 1);

// --- The team standings

/** The season points of all riders, added up by team, best first. */
export function teamTable(career: Pick<CareerState, 'seasonStandings'>): TeamTableRow[] {
  const rows = new Map<string, TeamTableRow>();
  for (const s of Object.values(career.seasonStandings)) {
    const row = rows.get(s.teamCode) ?? { teamCode: s.teamCode, points: 0, own: 0 };
    rows.set(s.teamCode, { ...row, points: row.points + s.points, own: row.own + (s.isPlayer ? s.points : 0) });
  }
  return [...rows.values()].sort((a, b) => b.points - a.points || a.teamCode.localeCompare(b.teamCode));
}

const rankIn = (table: TeamTableRow[], teamId: string) => table.findIndex((r) => r.teamCode === getTeamById(teamId).code) + 1;

/** A strong team stays strong, with better and worse years: how much of last season's lead lasts, and how many points are luck. */
const TEAM_LASTS = 0.95;
const TEAM_LUCK = 35;
/** The lowest place worth aiming for. */
const TEAM_AIM = 5;

/** The chance of each place in the team standings two years on, with the player's points on top. */
function teamChances(table: TeamTableRow[], teamId: string, form: RiderForm): number[] {
  const expected = 5 * SEASON_POINTS_TABLE.reduce((s, pts, i) => s + pts * (chanceOfPlace(form, i + 1) - (i > 0 ? chanceOfPlace(form, i) : 0)), 0);
  const rest = table.map((r) => r.points - r.own);
  const mean = rest.reduce((a, b) => a + b, 0) / rest.length;
  const strength = table.map((r, i) => mean + (rest[i] - mean) * TEAM_LASTS + (r.teamCode === getTeamById(teamId).code ? expected : 0));
  const own = strength[rankIn(table, teamId) - 1];
  // How many of the others end in front, each on his own
  let ahead = [1];
  strength.forEach((s, i) => {
    if (i === rankIn(table, teamId) - 1) return;
    const p = normal((s - own) / (TEAM_LUCK * Math.SQRT2));
    ahead = [...ahead, 0].map((x, k) => x * (1 - p) + (k > 0 ? ahead[k - 1] * p : 0));
  });
  let sum = 0;
  return ahead.map((x) => (sum += x));
}

// --- What a manager can ask for

interface Scene {
  career: CareerState;
  team: Team;
  role: RiderRole;
  form: RiderForm;
  lands: Land[];
  fair: Fair;
}

type Draft = Ask & Pick<Project, 'who' | 'fromRank' | 'isFlat'>;

/** The guesses for riders the player has not seen race yet. */
const YOUNG_PLACE = { mean: Math.log(15), spread: 0.8, weight: 1.5 };
const RIVAL_PLACE = Math.log(12);
const MATE_PODIUM = { share: 0.35, weight: 5 };
const TASK_DONE = { share: 0.6, weight: 3 };

const share = (hits: number, n: number, guess: { share: number; weight: number }) => (hits + guess.share * guess.weight) / (n + guess.weight);

const DRAFTS: Record<ProjectId, (s: Scene) => Draft | null> = {
  classic: ({ team, form, fair }) => (team.tier === 'worldtour' ? fairAsk(fair, ({ place, count }) => chanceOfCount(CLASSICS.length * PROJECT_SEASONS, chanceOfPlace(form, place), count), [1, 2, 3]) : null),
  tour_stage: ({ team, form, fair }) => (team.tier === 'worldtour' ? fairAsk(fair, ({ place, count }) => chanceOfCount(6, chanceOfPlace(form, place), count), [1, 2, 3, 4, 5]) : null),
  courses: ({ form, lands, fair }) => {
    const races = (Object.keys(LANDS) as Land[]).map((l) => lands.filter((x) => x === l).length).filter((n) => n > 0);
    return races.length < 3 ? null : fairAsk(fair, ({ place, count }) => chanceOfLands(races, chanceOfPlace(form, place), count), races.length > 3 ? [3, 4] : [3]);
  },
  home_roads: ({ career, role, form, lands, fair }) => {
    if (!career.specialty && fair === FAIR) return null;
    const isFlat = career.specialty ? isFlatRider(career) : role !== 'climber';
    const n = lands.filter((l) => HOME[isFlat ? 'flat' : 'hilly'].includes(l)).length;
    const ask = n < 3 ? null : fairAsk(fair, ({ place, count }) => chanceOfCount(n, chanceOfPlace(form, place), count), upTo(6).slice(fair === FAIR ? 1 : 0));
    return ask && { ...ask, isFlat };
  },
  rival: ({ career, team, form, fair }) => {
    const { rival } = career;
    if (!rival || rival.teamId === team.id || getTeamById(rival.teamId).tier !== team.tier) return null;
    // One who is close now may not be so for ever, so the rider's own form counts too
    const ahead = share(rival.wins, rival.wins + rival.losses, { share: normal((RIVAL_PLACE - form.mean) / Math.hypot(form.spread, GUESS.spread)), weight: 5 });
    const ask = fairAsk(fair, ({ count }) => chanceOfCount(10, ahead, count), [3, 4, 5, 6, 7, 8, 9]);
    return ask && { ...ask, who: { id: rival.riderId, name: rival.name } };
  },
  young_rider: ({ career, fair }) => {
    if (!career.protege) return null;
    const { id } = career.protege;
    const { name } = talentOf(career.protege);
    const places = career.history.flatMap((h) => (h.protege?.name === name ? [Math.log(h.protege.position)] : [])).slice(0, FORM_RACES);
    const n = places.length + YOUNG_PLACE.weight;
    const mean = (places.reduce((a, b) => a + b, 0) + YOUNG_PLACE.mean * YOUNG_PLACE.weight) / n;
    const spread = Math.sqrt((places.reduce((a, b) => a + (b - mean) ** 2, 0) + YOUNG_PLACE.weight * YOUNG_PLACE.spread ** 2) / n);
    const ask = fairAsk(fair, ({ place, count }) => chanceOfCount(9, chanceOfPlace({ mean, spread }, place), count), [1, 2, 3]);
    return ask && { ...ask, who: { id, name } };
  },
  helper: ({ career, role, fair }) => {
    // A leader is only asked to share when there is little else to ask
    if (role === 'leader' && fair === FAIR) return null;
    const seen = career.history.slice(0, FORM_RACES);
    const p = share(seen.filter((h) => h.teamBest !== undefined && h.teamBest < h.position && h.teamBest <= 3).length, seen.length, MATE_PODIUM) * share(seen.filter((h) => h.objectivesCompleted.length > 0).length, seen.length, TASK_DONE);
    const ask = [2, 3, 4, 5, 6].map((count) => ({ place: 3, count, off: Math.abs(chanceOfCount(10, p, count) - 0.5) })).sort((a, b) => a.off - b.off)[0];
    return { place: ask.place, count: ask.count };
  },
  team_rise: ({ career, team, form, fair }) => {
    const table = career.teamTable ?? [];
    const fromRank = rankIn(table, team.id);
    if (fromRank <= table.length / 2) return null;
    const chances = teamChances(table, team.id, form);
    const place = upTo(Math.min(TEAM_AIM, fromRank - 1)).sort((a, b) => Math.abs(chances[a - 1] - 0.5) - Math.abs(chances[b - 1] - 0.5))[0];
    return chances[place - 1] >= fair.from && chances[place - 1] <= fair.to ? { place, count: 1, fromRank } : null;
  },
};

/** The aim is part of this season: still open, or reached in the course of it. */
export const seasonProject = (career: Pick<CareerState, 'project' | 'teamId' | 'seasonNumber'>): Project | null => {
  const { project: p } = career;
  return p && p.teamId === career.teamId && (p.state === 'open' || (p.state !== 'left' && p.endSeason === career.seasonNumber)) ? p : null;
};

export const isProjectOpen = (career: Pick<CareerState, 'project'>, teamId = career.project?.teamId): boolean => career.project?.state === 'open' && career.project.teamId === teamId;

/** The three aims this team puts on the table, or none when an aim is running there or the time has not come. */
export function projectChoices(career: CareerState, teamId: string, role: RiderRole): Project[] {
  if (career.seasonNumber < PROJECT_FROM_SEASON || career.calendarIndex > 0 || Object.keys(career.calendarResults).length > 0 || isProjectOpen(career, teamId)) return [];
  const team = getTeamById(teamId);
  const lands = [0, 1].flatMap((ahead) => getSeasonCalendar(team.tier, career.calendarVariant + ahead).map((e) => getStageById(e.baseStageId).biome));
  const scene = { career, team, role, form: riderForm(career.history, team.tier), lands };
  const roll = (id: string) => textRoll(`${career.riderName}|${career.seasonNumber}|${teamId}|${id}`) + (id === career.project?.id ? 1 : 0);
  const aims = (fair: Fair) =>
    (Object.keys(DRAFTS) as ProjectId[])
      .flatMap((id): Project[] => {
        const draft = DRAFTS[id]({ ...scene, fair });
        return draft ? [{ id, teamId, tier: team.tier, fromSeason: career.seasonNumber, ...draft, hits: [], state: 'open' }] : [];
      })
      .sort((a, b) => roll(a.id) - roll(b.id));
  const fair = aims(FAIR);
  const more = fair.length < OFFERED ? aims(NEARLY_FAIR).filter((p) => !fair.some((f) => f.id === p.id)) : [];
  return [...fair, ...more].slice(0, OFFERED);
}

/** The yearly goals next to a two-season aim. */
export const besideProject = (goals: SeasonGoal[]): SeasonGoal[] => goals.filter((_, i) => i !== REPLACED_GOAL);

// --- How it is told

const times = (n: number) => (n === 1 ? 'once' : n === 2 ? 'twice' : `${NUMBERS[n]} times`);
const NUMBERS = ['no', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine'];

function placed(place: number, count: number, one: string, many: string): string {
  if (place === 1) return count === 1 ? `Win ${one}` : `Win ${NUMBERS[count]} ${many}`;
  const top = place === 3 ? 'Reach the podium' : `Finish in the top ${place}`;
  return count === 1 ? `${top} in ${one}` : `${top} in ${NUMBERS[count]} ${many}`;
}

export function projectTitle(p: Project): string {
  switch (p.id) {
    case 'classic': return placed(p.place, p.count, 'a big classic', 'big classics');
    case 'tour_stage': return placed(p.place, p.count, 'a stage of the Tour', 'stages of the Tour');
    case 'courses': return `${p.place === 1 ? 'Win' : p.place === 3 ? 'Reach the podium' : `Finish in the top ${p.place}`} on ${NUMBERS[p.count]} kinds of course`;
    case 'home_roads': return `${placed(p.place, p.count, 'a race', 'races')} ${p.isFlat ? 'on flat roads' : 'in the hills and mountains'}`;
    case 'rival': return `Finish ahead of ${p.who!.name} in ${NUMBERS[p.count]} races`;
    case 'young_rider': return `Bring ${p.who!.name} ${p.place === 1 ? 'to a win' : p.place === 3 ? 'to the podium' : `into the top ${p.place}`}${p.count > 1 ? ` ${times(p.count)}` : ''}`;
    case 'helper': return `Help a teammate onto the podium ${times(p.count)}`;
    case 'team_rise': return `Take ${getTeamById(p.teamId).shortName} from ${formatOrdinal(p.fromRank!)} to ${p.place === 1 ? 'first' : `the top ${p.place}`}`;
  }
}

export const projectLastYear = (p: Project) => 2025 + p.fromSeason + PROJECT_SEASONS - 1;

const isLastSeason = (career: Pick<CareerState, 'seasonNumber'>, p: Project) => career.seasonNumber >= p.fromSeason + PROJECT_SEASONS - 1;

/** What counts towards the aim. */
export function projectRule(p: Project): string {
  switch (p.id) {
    case 'classic': return `The first two races of each season count.`;
    case 'tour_stage': return `All three stages count, every season.`;
    case 'courses': return `The kinds are ${listNames((p.tier === 'continental' ? (['coastal', 'hills', 'boulevard'] as Land[]) : (Object.keys(LANDS) as Land[])).map((l) => LANDS[l]))}. Each counts once.`;
    case 'home_roads': return `Every race ${p.isFlat ? 'by the coast or on the boulevards' : 'in the hills or the high mountains'} counts.`;
    case 'rival': return `Every race you both finish counts.`;
    case 'young_rider': return `Counts when you finish behind him, or do one of the coach’s tasks that day.`;
    case 'helper': return `Counts when a teammate is in the top 3 and you do one of the coach’s tasks that day.`;
    case 'team_rise': return `The team standings add up the season points of all your riders. The place at the end of ${projectLastYear(p)} counts.`;
  }
}

/** The same with the time there is, for the choice when signing. */
export const projectDetail = (p: Project): string =>
  p.id === 'team_rise' ? projectRule(p) : `${projectRule(p)} You have until the end of ${projectLastYear(p)}.`;

export function projectPay(p: Pick<Project, 'tier'>): { cash: number; sp: number; rep: number } {
  const pay = goalPay(p.tier, PAY_WEIGHT);
  return { cash: pay.rewardCash, sp: pay.rewardSp, rep: pay.rewardRep };
}

/** Where the aim stands, in a few words. */
export function projectStatus(career: CareerState, p: Project): string {
  if (p.state === 'done') return 'Done';
  if (p.id !== 'team_rise') return p.id === 'courses' && p.hits.length > 0 ? `${p.hits.length} of ${p.count}: ${listNames(p.hits.map((l) => LANDS[l as Land]))}` : `${p.hits.length} of ${p.count}`;
  const rank = rankIn(teamTable(career), p.teamId);
  return rank > 0 ? `Now ${formatOrdinal(rank)}` : 'No points yet this season';
}

export function projectPct(career: CareerState, p: Project): number {
  if (p.state === 'done') return 100;
  if (p.id !== 'team_rise') return Math.round((p.hits.length / p.count) * 100);
  const rank = rankIn(teamTable(career), p.teamId);
  return rank > 0 ? Math.min(100, Math.round((p.place / rank) * 100)) : 0;
}

function sceneOf(career: CareerState, p: Project): ProjectScene {
  const races = Object.keys(career.calendarResults).length;
  const rank = rankIn(teamTable(career), p.teamId);
  return {
    title: projectTitle(p), team: getTeamById(p.teamId).shortName, year: projectLastYear(p), last: p.hits[p.hits.length - 1] ?? '',
    left: p.count - p.hits.length, hits: p.hits.length, isTeam: p.id === 'team_rise', isOnTrack: rank > 0 && rank <= p.place,
    isFirstYear: !isLastSeason(career, p), races, isOver: career.seasonCompleted, season: career.seasonNumber,
  };
}

/** What the manager has to say about it now. */
export const projectNote = (career: CareerState, p: Project): string => sceneNote(p.state, sceneOf(career, p));

// --- How it runs

/** Signing: an aim with the old team ends, one with the same team goes on, and a new one may begin. */
export function signProject(before: CareerState, signed: CareerState, id: ProjectId | undefined): CareerState {
  const teamId = signed.teamId!;
  const { project } = before;
  if (project?.state === 'open' && project.teamId === teamId) return signed;
  const left = project?.state === 'open' ? { ...project, state: 'left' as const, endSeason: before.seasonNumber - 1 } : null;
  const told = left ? addNews({ ...signed, project: left }, [{ kind: 'team', ...tell(signed, 'aim-left', PROJECT_LEFT, sceneOf(before, left)), body: 'Nothing is held against you.' }]) : signed;
  const next = id && projectChoices(before, teamId, signed.role).find((p) => p.id === id);
  if (!next) return told;
  return addNews({ ...told, project: next }, [{ kind: 'team', ...tell(told, 'aim-new', PROJECT_SIGNED, sceneOf(told, next)), body: projectDetail(next) }]);
}

/** Said before a race that can count, when not every race does. */
export function projectChance(career: CareerState, stage: Pick<StageDefinition, 'id' | 'name' | 'biome' | 'isTourStage'>): string | null {
  const p = seasonProject(career);
  if (p?.state !== 'open') return null;
  const land = terrainOf(stage.name) ?? stage.biome;
  const counts =
    p.id === 'classic' ? CLASSICS.includes(stage.id)
      : p.id === 'tour_stage' ? Boolean(stage.isTourStage)
      : p.id === 'courses' ? !p.hits.includes(land)
      : p.id === 'home_roads' && HOME[p.isFlat ? 'flat' : 'hilly'].includes(land);
  return counts ? `Counts for your two-season aim: ${projectTitle(p)}. ${projectStatus(career, p)}.` : null;
}

/** What this race added, or null. */
function hitIn(p: Project, stage: StageDefinition, results: RaceResultEntry[], objectives: Pick<CoachObjective, 'completed'>[], place: number): string | null {
  const land = terrainOf(stage.name) ?? stage.biome;
  const hasWorked = objectives.some((o) => o.completed);
  const placeOf = (id: string) => results.find((r) => r.riderId === id)?.position;
  const isIn = (() => {
    switch (p.id) {
      case 'classic': return CLASSICS.includes(stage.id) && place <= p.place;
      case 'tour_stage': return Boolean(stage.isTourStage) && place <= p.place;
      case 'courses': return place <= p.place && !p.hits.includes(land);
      case 'home_roads': return place <= p.place && HOME[p.isFlat ? 'flat' : 'hilly'].includes(land);
      case 'rival': return place < (placeOf(p.who!.id) ?? 0);
      case 'young_rider': {
        const his = placeOf(p.who!.id);
        return his !== undefined && his <= p.place && (hasWorked || place > his);
      }
      case 'helper': return hasWorked && results.some((r) => !r.isPlayer && r.teamId === p.teamId && r.position <= p.place);
      case 'team_rise': return false;
    }
  })();
  return isIn ? (p.id === 'courses' ? land : stage.name) : null;
}

const reward = (career: CareerState, p: Project): CareerState => {
  const pay = projectPay(p);
  return { ...career, cash: career.cash + pay.cash, skillPoints: career.skillPoints + pay.sp, reputation: career.reputation + pay.rep, managerTrust: Math.min(100, career.managerTrust + PROJECT_TRUST) };
};

const DONE_BODY = `The manager trusts you more, and the next contract with the team pays ${Math.round((PROJECT_FEE - 1) * 100)}% extra.`;

/** One more race towards the aim. It is paid the moment it is reached. */
export function stepProject(career: CareerState, stage: StageDefinition, results: RaceResultEntry[], objectives: Pick<CoachObjective, 'completed'>[], record: RaceResultRecord): { career: CareerState; record: RaceResultRecord } {
  const { project } = career;
  if (!project || !isProjectOpen(career, career.teamId!)) return { career, record };
  const hit = hitIn(project, stage, results, objectives, record.position);
  if (!hit) return { career, record };
  const isDone = project.hits.length + 1 >= project.count;
  const next: Project = { ...project, hits: [...project.hits, hit], ...(isDone && { state: 'done' as const, endSeason: career.seasonNumber }) };
  const pay = isDone ? projectPay(next) : { cash: 0, sp: 0, rep: 0 };
  const moved: CareerState = { ...(isDone ? reward(career, next) : career), project: next };
  const scene = sceneOf(moved, next);
  const told: RaceResultRecord = { ...record, project: { title: projectTitle(next), text: isDone ? DONE_BODY : `${projectStatus(moved, next)}. ${projectNote(moved, next)}`, isDone, ...pay } };
  return {
    record: told,
    career: addNews({ ...moved, history: moved.history.map((h) => (h.id === record.id ? told : h)) }, [
      { kind: 'team', ...(isDone ? tell(moved, 'aim-done', PROJECT_DONE, scene) : tell(moved, 'aim-hit', PROJECT_HIT, scene)), body: isDone ? DONE_BODY : `${scene.title}: ${projectStatus(moved, next)}.` },
    ]),
  };
}

/** The end of a season. After the second one an open aim is judged, and missing it costs nothing. */
export function closeProject(career: CareerState): CareerState {
  const { project } = career;
  if (!project || project.state !== 'open' || !isLastSeason(career, project)) return career;
  const rank = rankIn(teamTable(career), project.teamId);
  const isDone = project.id === 'team_rise' && rank > 0 && rank <= project.place;
  const next: Project = { ...project, state: isDone ? 'done' : 'missed', endSeason: career.seasonNumber };
  const scene = sceneOf(career, next);
  return addNews({ ...(isDone ? reward(career, next) : career), project: next }, [
    { kind: 'team', ...(isDone ? tell(career, 'aim-done', PROJECT_DONE, scene) : tell(career, 'aim-missed', PROJECT_MISSED, scene)), body: isDone ? DONE_BODY : 'It costs you nothing, and a new aim comes with the next contract.' },
  ]);
}

/** A team that got what it wanted pays more to keep the rider. */
export const projectFee = (career: Pick<CareerState, 'project' | 'seasonNumber'>, teamId: string): number =>
  career.project?.state === 'done' && career.project.teamId === teamId && (career.project.endSeason ?? 0) >= career.seasonNumber - 1 ? PROJECT_FEE : 1;

const STATES: readonly unknown[] = ['open', 'done', 'missed', 'left'] satisfies Project['state'][];

/** An aim from a save, or null when it is too damaged to be told or judged. */
export function readProject(v: unknown): Project | null {
  const p = v as Project | null | undefined;
  if (!p || !Object.hasOwn(DRAFTS, p.id) || !STATES.includes(p.state) || !Array.isArray(p.hits)) return null;
  const team = getTeamById(p.teamId);
  if (team.id !== p.teamId || !Number.isInteger(p.fromSeason) || !(p.place >= 1) || !(p.count >= 1)) return null;
  if ((p.id === 'rival' || p.id === 'young_rider') && !(p.who?.id && p.who.name)) return null;
  if (p.id === 'team_rise' && !p.fromRank) return null;
  const isHit = (h: unknown) => typeof h === 'string' && (p.id !== 'courses' || Object.hasOwn(LANDS, h));
  return { ...p, tier: TIERS.includes(p.tier) ? p.tier : team.tier, hits: p.hits.filter(isHit) };
}

export function readTeamTable(v: unknown): TeamTableRow[] | undefined {
  return Array.isArray(v) ? v.filter((r) => typeof r?.teamCode === 'string' && Number.isFinite(r.points) && Number.isFinite(r.own)) : undefined;
}
