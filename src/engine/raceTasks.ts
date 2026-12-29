import { CareerState, CoachObjective, LiveRiderSimState, RiderRole, StageDefinition, TeamTier } from '../types/game';
import { getStageHazards } from '../data/stages';
import { buildStageFromCalendarEvent } from '../data/seasonCalendar';
import { suitsRole } from './roles';
import { careerCalendar } from './seasonRaces';

export type TaskRival = Pick<LiveRiderSimState, 'id' | 'name' | 'teamId' | 'teamCode' | 'isPlayer' | 'isTeammate' | 'isStar' | 'ratings'>;

/** Every job a coach can hand out. Which ones he picks depends on the road, the role and the rider. */
export type TaskKey =
  | 'finish' | 'gap' | 'sprint' | 'kom' | 'rival' | 'best_mate' | 'stay' | 'pull' | 'chase' | 'away' | 'join' | 'team' | 'place' | 'save';

export type TaskCareer = Pick<CareerState, 'role' | 'teamId'> &
  Partial<Pick<CareerState, 'distanceScale' | 'seasonNumber' | 'calibration' | 'abilities' | 'totals' | 'calendarVariant' | 'seasonRaces'>>;

type Weights = Partial<Record<TaskKey, number>>;
type Ground = 'summit' | 'hills' | 'flat' | 'tt';

/** A target on the shortest course and on the full one: the longer the race, the more the climbs sort the field. */
type Span = readonly [short: number, full: number];
const spanAt = ([short, full]: Span, distanceFactor: number) => short + (full - short) * Math.max(0, Math.min(1, (distanceFactor - 0.25) / 0.75));

const FINISH: Record<TeamTier, number> = { continental: 10, proteam: 12, worldtour: 15 };
const LEADER_FINISH: Record<TeamTier, number> = { continental: 6, proteam: 8, worldtour: 10 };
/** The same over the climbs: `day` when the road suits his job. */
const SUMMIT_FINISH: Record<TeamTier, { day: Span; rest: Span }> = {
  continental: { day: [10, 7], rest: [10, 10] }, proteam: { day: [10, 10], rest: [12, 12] }, worldtour: { day: [12, 10], rest: [15, 11] },
};
const HILL_FINISH: Record<TeamTier, { day: Span; rest: Span }> = {
  continental: { day: [6, 6], rest: [10, 10] }, proteam: { day: [8, 10], rest: [12, 12] }, worldtour: { day: [13, 16], rest: [15, 20] },
};
/** Against the clock: the place a rider who holds the target reaches about every other time. */
export const TT_TOP: Record<TeamTier, number> = { continental: 8, proteam: 19, worldtour: 25 };
/** Seconds behind the best that go with those places, as a share of the race. */
const TT_GAP_SHARE: Record<TeamTier, number> = { continental: 0.023, proteam: 0.05, worldtour: 0.073 };
const SUMMIT_GAP_SHARE: Record<TeamTier, Span> = { continental: [0.027, 0.045], proteam: [0.065, 0.065], worldtour: [0.065, 0.065] };
/** Metres climbed on the summit finishes these gaps were set on. On a bigger mountain the same rider keeps his place but loses more time. */
const SUMMIT_GAIN_M: Record<TeamTier, number> = { continental: 800, proteam: 800, worldtour: 1150 };
const mountainSize = (stage: Pick<StageDefinition, 'tier' | 'elevationGainM'>) => Math.max(1, stage.elevationGainM / SUMMIT_GAIN_M[stage.tier]);
const HILL_GAP: Record<TeamTier, Span> = { continental: [5, 20], proteam: [5, 20], worldtour: [5, 30] };
const round5 = (sec: number) => Math.max(5, Math.min(120, Math.round(sec / 5) * 5));
/** The same for the mountain points on a summit finish: `best` for climbers, leaders and break riders, `rest` for everyone else. */
export const SUMMIT_KOM: KomTops = {
  continental: { best: 6, rest: 7, full: { best: 5, rest: 6 } }, proteam: { best: 10, rest: 12 }, worldtour: { best: 22, rest: 23, full: { best: 15, rest: 17 } },
};
type KomTops = Record<TeamTier, { best: number; rest: number; full?: { best: number; rest: number } }>;
/** Short steep climbs early on, where a second one gives another chance. */
const PUNCHY_KOM: KomTops = {
  continental: { best: 2, rest: 3, full: { best: 6, rest: 7 } }, proteam: { best: 2, rest: 4, full: { best: 8, rest: 9 } }, worldtour: { best: 2, rest: 3, full: { best: 15, rest: 17 } },
};
/** One long climb that the best climbers race flat out. */
const LONG_KOM: KomTops = { continental: { best: 6, rest: 8 }, proteam: { best: 10, rest: 12 }, worldtour: { best: 15, rest: 16, full: { best: 22, rest: 25 } } };
/** A bump too short for a climbing target, taken by the whole bunch at once. */
const ROLLING_KOM: KomTops = { continental: { best: 7, rest: 8, full: { best: 2, rest: 3 } }, proteam: { best: 8, rest: 9, full: { best: 6, rest: 7 } }, worldtour: { best: 9, rest: 10 } };

/** The place at the mountain points that a rider who holds the coach's target reaches about every other time. */
export function komTarget(stage: Pick<StageDefinition, 'tier' | 'biome' | 'profile' | 'lines'>, isBest: boolean, distanceFactor = 1): number {
  const tops =
    stage.biome === 'alpine' ? SUMMIT_KOM
      : stage.profile === 'rolling' ? ROLLING_KOM
      : stage.lines.filter((l) => l.type === 'kom').length > 1 ? PUNCHY_KOM
      : LONG_KOM;
  const key = isBest ? 'best' : 'rest';
  const { full, ...short } = tops[stage.tier];
  return Math.round(spanAt([short[key], (full ?? short)[key]], distanceFactor));
}

const PAY: Record<TeamTier, number> = { continental: 1, proteam: 1.55, worldtour: 2.4 };
const BUNCH_MS = 11;
const PULL_SHARE: Record<TeamTier, number> = { continental: 0.14, proteam: 0.12, worldtour: 0.07 };
const AWAY_SHARE = 0.12;
const SAVE_PCT = 78;
const SAVE_UNTIL_PCT = 40;

/** The first task: what the rider is there for. The role shows most here, but never decides alone. */
const MAIN: Record<'helper' | 'sprinter' | 'climber' | 'breakaway' | 'free' | 'leader', Record<Exclude<Ground, 'tt'>, Weights>> = {
  helper: {
    flat: { pull: 5, chase: 4, stay: 2, team: 1.5, join: 1 },
    hills: { stay: 4, pull: 3, chase: 3, join: 1.5 },
    summit: { stay: 5, pull: 3 },
  },
  sprinter: {
    flat: { finish: 5, sprint: 4, place: 2, rival: 1.5 },
    hills: { sprint: 4, gap: 3, finish: 2, best_mate: 1 },
    summit: { sprint: 4, stay: 3, pull: 1.5 },
  },
  climber: {
    flat: { stay: 3, pull: 2, join: 2, gap: 1.5 },
    hills: { kom: 5, finish: 3, gap: 2, join: 1.5 },
    summit: { finish: 5, kom: 3, gap: 2, rival: 2 },
  },
  breakaway: {
    flat: { away: 6, join: 3, sprint: 1 },
    hills: { away: 6, join: 3, kom: 2 },
    summit: { away: 5, join: 3, kom: 3 },
  },
  free: {
    flat: { finish: 3, sprint: 3, away: 1.5, best_mate: 2, rival: 1.5, chase: 1.5 },
    hills: { finish: 3, kom: 2, best_mate: 2, away: 1.5, rival: 1.5, chase: 1.5 },
    summit: { finish: 4, best_mate: 2, rival: 1.5, kom: 1.5 },
  },
  leader: {
    flat: { finish: 5, gap: 2, sprint: 2, rival: 1.5 },
    hills: { finish: 5, gap: 2.5, rival: 2 },
    summit: { finish: 5, gap: 2, rival: 2.5 },
  },
};

/** The second task widens the day: a sprinter may be asked to pull, a climber to take an intermediate sprint. */
const EXTRA: Record<Exclude<Ground, 'tt'>, Weights> = {
  flat: { sprint: 2, chase: 2, pull: 1.5, join: 1.5, place: 2, save: 1.5, team: 1.2, best_mate: 1.2, stay: 1, gap: 1 },
  hills: { kom: 2, chase: 1.5, join: 1.5, save: 1.5, gap: 1.5, sprint: 1, best_mate: 1.2, team: 1.2, stay: 1.2, pull: 1 },
  // No saving of legs: the long climb starts too early for that
  summit: { kom: 2, stay: 1.5, sprint: 1, team: 1.2, best_mate: 1.2, pull: 1, gap: 1 },
};
const EXTRA_ROLE: Record<keyof typeof MAIN, Weights> = {
  helper: { team: 2, pull: 1.5, stay: 1.5, best_mate: 0 },
  sprinter: { sprint: 2, place: 1.8, save: 1.5 },
  climber: { kom: 2, save: 1.5, join: 1.3 },
  breakaway: { join: 2, kom: 1.5, sprint: 1.5, save: 0.3, stay: 0.3, chase: 0 },
  free: {},
  leader: { pull: 0, stay: 0, team: 0, chase: 0.5, save: 1.5, place: 1.5 },
};
/** Asking for both at once would be the same job twice, or two jobs that rule each other out. */
const CLASH: ReadonlyArray<readonly [TaskKey, TaskKey]> = [
  ['finish', 'gap'], ['away', 'join'], ['away', 'chase'], ['away', 'stay'], ['away', 'save'], ['away', 'pull'], ['pull', 'save'],
  ['join', 'save'], ['join', 'stay'], ['finish', 'best_mate'], ['rival', 'gap'], ['away', 'place'],
  ['finish', 'pull'], ['sprint', 'pull'], ['kom', 'pull'], ['rival', 'pull'], ['gap', 'pull'],
];
const clashes = (a: TaskKey, b: TaskKey) => a === b || CLASH.some(([x, y]) => (x === a && y === b) || (x === b && y === a));

function hash(text: string): number {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  h = Math.imul(h ^ (h >>> 15), 2246822507);
  h = Math.imul(h ^ (h >>> 13), 3266489909);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

function kindOf(role: RiderRole): keyof typeof MAIN {
  if (role === 'domestique') return 'helper';
  if (role === 'sprinter' || role === 'climber' || role === 'breakaway' || role === 'leader') return role;
  return 'free';
}

function groundOf(stage: StageDefinition): Ground {
  if (stage.format === 'tt') return 'tt';
  if (stage.biome === 'alpine') return 'summit';
  return stage.biome === 'hills' || stage.profile !== undefined ? 'hills' : 'flat';
}

/** Climbing metres per 100 m of road over the part where the legs should be saved: from here on the bunch leaves no room for it. */
const EARLY_CLIMB_PCT = 1.5;
function climbsEarly(stage: StageDefinition): boolean {
  const untilKm = (stage.waypoints[stage.waypoints.length - 1].distKm * SAVE_UNTIL_PCT) / 100;
  let upM = 0;
  for (let i = 1; i < stage.waypoints.length; i++) {
    const a = stage.waypoints[i - 1];
    const b = stage.waypoints[i];
    if (a.distKm >= untilKm) break;
    upM += Math.max(0, b.y - a.y) * Math.min(1, (untilKm - a.distKm) / (b.distKm - a.distKm));
  }
  return upM / (untilKm * 10) > EARLY_CLIMB_PCT;
}

function weigh(stage: StageDefinition, career: TaskCareer, base: Weights, mult: Weights = {}): Weights {
  const w: Weights = {};
  for (const k of Object.keys(base) as TaskKey[]) w[k] = base[k]! * (mult[k] ?? 1);
  if (!stage.lines.some((l) => l.type === 'sprint')) delete w.sprint;
  if (!stage.lines.some((l) => l.type === 'kom')) delete w.kom;
  const hazards = getStageHazards(stage);
  // Where the wind or the stones split the race, being in front matters more than anything
  if (hazards.hasCrosswind || hazards.hasPave) {
    if (w.place) w.place *= 1.8;
    if (w.gap) w.gap *= 1.6;
  }
  // Holding a place in the echelon costs more than an easy start allows
  if (hazards.hasCrosswind || climbsEarly(stage)) delete w.save;
  // On the flat his own sprinters are hard to beat in a small field
  if (w.best_mate && stage.tier === 'continental' && groundOf(stage) === 'flat') w.best_mate *= 0.2;
  if (stage.profile === 'rolling') for (const k of ['chase', 'join', 'away'] as const) if (w[k]) w[k] = w[k]! * 1.6;
  // What the legs are good at counts too, whatever the contract says
  if (career.calibration && career.abilities && career.totals) {
    const rider = career as Pick<CareerState, 'calibration' | 'abilities' | 'totals'>;
    if (suitsRole(rider, 'sprinter')) {
      if (w.sprint) w.sprint *= 1.4;
      if (w.place) w.place *= 1.3;
    }
    if (suitsRole(rider, 'climber')) {
      if (w.kom) w.kom *= 1.4;
      if (w.gap) w.gap *= 1.2;
    }
  }
  return w;
}

function draw(weights: Weights, roll: number): TaskKey | null {
  const keys = Object.keys(weights) as TaskKey[];
  const sum = keys.reduce((s, k) => s + weights[k]!, 0);
  if (sum <= 0) return null;
  let x = roll * sum;
  for (const k of keys) {
    x -= weights[k]!;
    if (x < 0) return k;
  }
  return keys[keys.length - 1];
}

/** Nobody starts a career with a job that works against the plan for the race: the first one is ridden for a place. */
const FIRST_MAIN: TaskKey[] = ['finish', 'sprint'];
const NOT_FIRST: TaskKey[] = ['away', 'join', 'pull', 'chase'];

function pickTasks(stage: StageDefinition, career: TaskCareer, seed: string, recent: TaskKey[][], isFirstRace: boolean): [TaskKey, TaskKey] {
  const ground = groundOf(stage);
  // On a team with the big names nobody has to beat them all
  const isSmallTeam = stage.tier === 'continental' || career.role === 'leader';
  if (ground === 'tt') {
    const jobs: TaskKey[] = stage.tier === 'continental' ? ['rival', 'gap', 'best_mate'] : ['rival', 'gap'];
    return ['finish', jobs[((career.seasonNumber ?? 1) - 1 + Math.floor(hash(`${career.role}${stage.id}`) * jobs.length)) % jobs.length]];
  }
  const kind = kindOf(career.role);
  const tire = (w: Weights, slot: 0 | 1) => {
    // Nor over the climbs, where a WorldTour team has one of the favourites
    if (!isSmallTeam || (stage.tier === 'worldtour' && ground !== 'flat')) delete w.best_mate;
    recent.forEach((tasks, i) => {
      const age = recent.length - i;
      for (const k of tasks) if (w[k]) w[k] = w[k]! * (tasks[slot] === k ? (age === 1 ? 0.12 : age === 2 ? 0.4 : 0.7) : age === 1 ? 0.5 : 0.85);
    });
    return w;
  };
  const mains = tire(weigh(stage, career, MAIN[kind][ground]), 0);
  const extras = tire(weigh(stage, career, EXTRA[ground], EXTRA_ROLE[kind]), 1);
  if (isFirstRace) {
    for (const k of Object.keys(mains) as TaskKey[]) if (!FIRST_MAIN.includes(k)) delete mains[k];
    for (const k of NOT_FIRST) delete extras[k];
  }
  const main = draw(mains, hash(`${seed}main`)) ?? 'finish';
  for (const k of Object.keys(extras) as TaskKey[]) if (clashes(main, k)) delete extras[k];
  return [main, draw(extras, hash(`${seed}extra`)) ?? (extras.save === undefined ? 'finish' : 'save')];
}

/** The coach remembers what he asked for in the last races of the season, so he does not say the same thing every week. */
function keysFor(stage: StageDefinition, career: TaskCareer): [TaskKey, TaskKey] {
  const seedOf = (id: string) => `${career.seasonNumber}|${career.role}|${career.teamId}|${id}`;
  const recent: TaskKey[][] = [];
  const calendar = careerCalendar({ ...career, seasonTier: stage.tier });
  const isFirst = (id: string) => career.seasonNumber === 1 && id === calendar[0].id;
  for (const ev of calendar) {
    if (ev.id === stage.id) break;
    recent.push(pickTasks(buildStageFromCalendarEvent(ev), career, seedOf(ev.id), recent, isFirst(ev.id)));
    if (recent.length > 3) recent.shift();
  }
  return pickTasks(stage, career, seedOf(stage.id), recent, isFirst(stage.id));
}

const round10 = (sec: number, min: number, max: number) => Math.max(min, Math.min(max, Math.round(sec / 10) * 10));

type Task = Pick<CoachObjective, 'type' | 'title' | 'description' | 'targetValue' | 'currentDisplay'> &
  Partial<Pick<CoachObjective, 'rivalId' | 'rivalName' | 'atPct' | 'workSec'>>;

function buildTask(key: TaskKey, stage: StageDefinition, career: TaskCareer, starters: TaskRival[], distanceFactor: number, seed: string, isMain: boolean): Task {
  const ground = groundOf(stage);
  const { tier } = stage;
  const isLeader = career.role === 'leader';
  const isSprinter = career.role === 'sprinter';
  const totalM = stage.baseDistanceKm * 1000 * distanceFactor;
  const raceSec = totalM / BUNCH_MS;
  const line = (type: 'sprint' | 'kom') => stage.lines.find((l) => l.type === type);
  const terrain = ground === 'tt' ? 'tt' : ground === 'summit' ? 'mountain' : ground;
  const top = (type: Task['type'], n: number, title: string, description: string): Task => ({ type, title, description, targetValue: n, currentDisplay: `Target Top ${n}` });

  switch (key) {
    case 'finish': {
      if (ground === 'tt') return top('finish_top', TT_TOP[tier], `Finish Top ${TT_TOP[tier]}`, `Ride an even pace. Your time has to be among the ${TT_TOP[tier]} best.`);
      const isDay = isLeader || (isSprinter && ground === 'flat') || (career.role === 'climber' && ground === 'summit');
      const span: Span =
        ground === 'summit' ? SUMMIT_FINISH[tier][isDay ? 'day' : 'rest']
          : ground === 'hills' && stage.profile !== 'rolling' ? HILL_FINISH[tier][isDay ? 'day' : 'rest']
          : isDay ? [LEADER_FINISH[tier], LEADER_FINISH[tier]] : [FINISH[tier], FINISH[tier]];
      const n = Math.round(spanAt(span, distanceFactor));
      const how =
        ground === 'summit' ? 'Ride your own pace on the last climb'
          : ground === 'hills' ? 'Get over the climbs with the best'
          : isSprinter ? 'This is your kind of finish. Save your legs in the draft'
          : 'Stay sheltered and be in place for the sprint';
      return top('finish_top', n, `Finish Top ${n}`, `${how} and finish in the first ${n}.`);
    }
    case 'gap': {
      const sec = ground === 'summit' ? round5(raceSec * spanAt(SUMMIT_GAP_SHARE[tier], distanceFactor) * mountainSize(stage)) : ground === 'tt' ? round5(raceSec * TT_GAP_SHARE[tier]) : ground === 'hills' && stage.profile !== 'rolling' ? round5(spanAt(HILL_GAP[tier], distanceFactor)) : 10;
      return {
        type: 'finish_gap', title: `Finish within ${sec} s of the winner`, targetValue: sec, currentDisplay: `Target ${sec} s`,
        description: ground === 'tt' ? `Lose no more than ${sec} seconds to the fastest rider.` : 'The place does not matter today. Be there when the race is decided and lose no time.',
      };
    }
    case 'sprint': {
      const l = line('sprint')!;
      const n = isSprinter || isLeader ? 6 : career.role === 'breakaway' ? 5 : 10;
      return top('sprint_top', n, `Top ${n} at ${l.label}`, `Move up in time and cross ${l.label} in the first ${n}.`);
    }
    case 'kom': {
      const l = line('kom')!;
      const isBest = career.role === 'climber' || career.role === 'breakaway' || isLeader;
      const n = komTarget(stage, isBest, distanceFactor);
      return top('kom_top', n, `Top ${n} at ${l.label}`, stage.lines.filter((x) => x.type === 'kom').length > 1 ? `Be among the first ${n} over ${l.label}. If it goes wrong there, the next KOM counts too.` : `Be among the first ${n} over ${l.label}.`);
    }
    case 'rival': {
      const others = starters.filter((r) => !r.isTeammate && !r.isPlayer).sort((a, b) => b.ratings[terrain] - a.ratings[terrain]);
      const featured = others.filter((r) => stage.featuredRivals.includes(r.id));
      // Against the clock the strongest name, on the road somebody he can really beat
      const r = ground === 'tt' ? (featured[0] ?? others[0]) : others[Math.min(others.length - 1, (isLeader ? 1 : 5) + Math.floor(hash(`${seed}rival`) * (isLeader ? 4 : 8)))];
      return {
        type: 'beat_rival', title: `Beat ${r.name}`, targetValue: 1, rivalId: r.id, rivalName: r.name, currentDisplay: 'Upcoming',
        description: ground === 'tt' ? `Set a better time than ${r.name} (${r.teamCode}).` : `Keep an eye on ${r.name} (${r.teamCode}) all day and cross the line in front.`,
      };
    }
    case 'best_mate':
      return { type: 'best_teammate', title: 'Be the best of our team', description: 'Finish ahead of all your teammates and show who we should ride for.', targetValue: 1, currentDisplay: 'Upcoming' };
    case 'stay': {
      const mates = starters.filter((r) => r.isTeammate);
      const cap = mates.reduce((best, r) => (r.ratings[terrain] > best.ratings[terrain] ? r : best), mates[0]);
      const pct = ground === 'summit' ? 50 : isMain ? 75 : 60;
      return {
        type: 'protect_captain', title: `Stay with ${cap.name}`, targetValue: pct, rivalId: cap.id, rivalName: cap.name, currentDisplay: 'Stay close',
        description: `Be within 18 m of your captain with ${pct}% of the race done, or at any point after that.`,
      };
    }
    case 'pull': {
      const sec = round10(raceSec * PULL_SHARE[tier] * (isMain ? 1 : 0.6), 20, 180);
      return { type: 'pull_front', title: `Pull on the front for ${sec} s`, description: `Take the wind at the head of the bunch for ${sec} seconds in all. It does not have to be in one go.`, targetValue: sec, currentDisplay: `0 of ${sec} s` };
    }
    case 'away': {
      const sec = round10(raceSec * AWAY_SHARE * (career.role === 'breakaway' ? 1 : 0.7), 30, 180);
      return { type: 'breakaway_time', title: `Ride ${sec} s in front of the bunch`, description: `Go with an attack or make your own, and stay clear of the bunch for ${sec} seconds in all.`, targetValue: sec, currentDisplay: `0 of ${sec} s` };
    }
    case 'join':
      return { type: 'join_attack', title: 'Get into an attack', description: 'Follow a move or start one yourself, and get clear of the bunch. It need not last.', targetValue: 1, currentDisplay: 'Not yet' };
    case 'chase': {
      const workSec = round10(raceSec * 0.045, 20, 60);
      return {
        type: 'chase_breakaway', title: 'Catch the break or ride in it', targetValue: 10, workSec, currentDisplay: 'Waiting for break',
        description: `Bring the break back under 10 seconds, with at least ${workSec} s of your own work on the front. Teammates may help. Riding in the break for a minute counts too.`,
      };
    }
    case 'team': {
      const n = LEADER_FINISH[tier] + (ground === 'flat' ? 0 : 3);
      return top('team_top', n, `Get a teammate in the Top ${n}`, `Any of your teammates finishing in the first ${n} counts.`);
    }
    case 'place': {
      const toGoM = Math.min(2000, Math.round((totalM * 0.2) / 500) * 500 || 500);
      const n = 12;
      return {
        type: 'place_at', title: `Be Top ${n} with ${toGoM / 1000} km to go`, targetValue: n, atPct: (1 - toGoM / totalM) * 100, currentDisplay: `Target Top ${n}`,
        description: `The fight for position starts early. Be in the first ${n} when there are ${toGoM / 1000} km left.`,
      };
    }
    case 'save':
      return {
        type: 'save_legs', title: 'Save your legs early', targetValue: SAVE_PCT, atPct: SAVE_UNTIL_PCT, currentDisplay: `Target under ${SAVE_PCT}%`,
        description: `Keep your average under ${SAVE_PCT}% of FTP for the first ${SAVE_UNTIL_PCT}% of the race, and still be with the bunch.`,
      };
  }
}

export function planVariedObjectives(stage: StageDefinition, career: TaskCareer, starters: TaskRival[], distanceFactor: number): CoachObjective[] {
  const pay = PAY[stage.tier];
  const seed = `${career.seasonNumber}|${stage.id}`;
  return keysFor(stage, career).map((key, i) => {
    const isMain = i === 0;
    const [sp, cash, rep] = isMain ? [12, 520, 31] : [9, 340, 18];
    return {
      id: `obj-${isMain ? 'primary' : 'bonus'}-${stage.id}`,
      kind: isMain ? 'primary' : 'bonus',
      ...buildTask(key, stage, career, starters, distanceFactor, seed, isMain),
      rewardSp: Math.round(sp * pay), rewardCash: Math.round(cash * pay), rewardRep: Math.round(rep * pay), progress: 0, completed: false,
    };
  });
}
