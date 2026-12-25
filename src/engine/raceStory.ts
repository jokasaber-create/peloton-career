import {
  CareerState,
  RaceResultEntry,
  RaceResultRecord,
  RaceStory as RideLog,
  StageDefinition,
} from '../types/game';
import { getDistanceScaleFactor } from '../data/stages';
import { formatOrdinal, formatSeconds as secs, wholeGapSec } from '../utils/format';

export interface StoryPoint {
  title: string;
  text: string;
}

export interface RaceStory {
  headline: string;
  summary: string;
  points: StoryPoint[]; // what decided it, most telling first
}

/** This close behind the winner is together with the winner; further back, this close to the next rider is one string. */
const SAME_GROUP_SEC = 3;
/** A group this big is the main group of the race. */
const MAIN_GROUP_SIZE = 5;
/** From this long ahead of the bunch it counts as having been in the breakaway. */
const IN_BREAK_SEC = 45;
/** Behind the main group by this much, contact was lost and not just the sprint. */
const DROPPED_SEC = 15;

type StoryStage = Pick<StageDefinition, 'format' | 'biome' | 'name'> & Partial<Pick<StageDefinition, 'waypoints' | 'baseDistanceKm'>>;

/** "at km 4.1, Côte de Kiddesvej". The place is named when a landmark of the course is close enough. */
function placeOnCourse(stage: StoryStage, record: RaceResultRecord, distM: number): string {
  const waypoints = stage.waypoints ?? [];
  const courseKm = waypoints[waypoints.length - 1]?.distKm ?? 1;
  const scale = getDistanceScaleFactor(record.distanceScale) * ((stage.baseDistanceKm ?? courseKm) / courseKm);
  const near = waypoints
    .filter((w) => w.landmark && !/^(Start|Finish)/.test(w.landmark))
    .map((w) => ({ name: w.landmark!, off: Math.abs(w.distKm * 1000 * scale - distM) }))
    .sort((a, b) => a.off - b.off)[0];
  const km = `km ${(distM / 1000).toFixed(1)}`;
  return near && near.off <= 900 * scale ? `at ${km}, near ${near.name.replace(/\s*\(.*\)$/, '')}` : `at ${km}`;
}

/** What the player did, as logged during the ride. Most decisive first. */
function rideMoments(ride: RideLog, place: number, wasAlone: boolean): StoryPoint[] {
  const out: StoryPoint[] = [];
  if (ride.timeInBreakSec >= IN_BREAK_SEC) {
    // Riding alone there are no turns to take
    const turns =
      wasAlone
        ? ''
        : ride.breakTurnsTaken > 0
        ? ` and took ${ride.breakTurnsTaken} ${ride.breakTurnsTaken === 1 ? 'turn' : 'turns'} on the front`
        : ' without taking a turn on the front';
    out.push({ title: 'You were in the breakaway', text: `You spent ${secs(ride.timeInBreakSec)} ahead of the bunch${turns}.` });
  } else if (ride.attacksLaunched + ride.attacksFollowed > 0) {
    const did = [
      ride.attacksLaunched > 0 && `attacked ${ride.attacksLaunched === 1 ? 'once' : `${ride.attacksLaunched} times`}`,
      ride.attacksFollowed > 0 && `followed ${ride.attacksFollowed === 1 ? 'one move' : `${ride.attacksFollowed} moves`}`,
    ].filter(Boolean);
    out.push({
      title: 'You rode aggressively',
      text: `You ${did.join(' and ')}${wasAlone ? '.' : ', but no break of yours lasted.'}`,
    });
  }
  return out;
}

/** Riders who finished in one string, each within a few seconds of the one in front. */
function finishGroups(results: RaceResultEntry[]): RaceResultEntry[][] {
  const groups: RaceResultEntry[][] = [];
  for (const r of results) {
    const group = groups[groups.length - 1];
    if (group && r.timeSec - group[group.length - 1].timeSec <= SAME_GROUP_SEC) group.push(r);
    else groups.push([r]);
  }
  return groups;
}

function effortPoint(player: RaceResultEntry, ftp: number): StoryPoint {
  const share = Math.round((player.avgWatts / Math.max(1, ftp)) * 100);
  return {
    title: 'Your effort',
    text: `You averaged ${player.avgWatts} W, ${share}% of your FTP.`,
  };
}

/** Won with daylight behind: nobody to sprint with, no bunch to hide in. */
function soloWinPoints(stage: StoryStage, results: RaceResultEntry[], record: RaceResultRecord, ftp: number, ride?: RideLog): StoryPoint[] {
  const [player, second] = results;
  const chasers = finishGroups(results.slice(1))[0];
  const from = ride?.soloFromM;
  return [
    {
      title: 'You won alone',
      text:
        from !== undefined && from !== null
          ? `You got clear ${placeOnCourse(stage, record, from)} and stayed clear to the finish.`
          : 'Nobody could stay with you to the line.',
    },
    {
      title: chasers.length > 1 ? `${chasers.length} riders came in behind you` : 'The chase came too late',
      text:
        chasers.length > 1
          ? `They sprinted for second place, ${secs(wholeGapSec(second.timeSec, player.timeSec))} after you.`
          : `${second.name} was the closest, ${secs(wholeGapSec(second.timeSec, player.timeSec))} back.`,
    },
    ...(ride ? rideMoments(ride, 1, true) : []),
    effortPoint(player, ftp),
  ];
}

/** Lost contact with the main group: where, by how much and what the legs did. */
function droppedPoints(
  stage: StoryStage,
  player: RaceResultEntry,
  winner: RaceResultEntry,
  main: RaceResultEntry[] | null,
  own: RaceResultEntry[],
  record: RaceResultRecord,
  calibration: CareerState['calibration'],
  ride?: RideLog
): StoryPoint[] {
  const lostAt = ride?.contactLostAtM;
  const share = Math.round((player.avgWatts / Math.max(1, calibration.ftp)) * 100);
  const early = ride ? rideMoments(ride, player.position, true) : [];
  return [
    {
      title: 'You lost contact',
      text: `${
        lostAt !== undefined && lostAt !== null ? `It happened ${placeOnCourse(stage, record, lostAt)}. ` : ''
      }${
        main
          ? `The main group finished with ${main.length} riders, ${secs(wholeGapSec(player.timeSec, main[main.length - 1].timeSec))} ahead of you.`
          : `You came in ${secs(wholeGapSec(player.timeSec, winner.timeSec))} after the winner.`
      }`,
    },
    {
      title: own.length > 1 ? `You came in with ${own.length - 1} other${own.length > 2 ? 's' : ''}` : 'You came in alone',
      text: 'Behind the bunch there is little shelter.',
    },
    {
      title: share >= 92 ? 'You gave what you had' : 'There was more in your legs',
      text:
        share >= 92
          ? `You averaged ${player.avgWatts} W, ${share}% of your FTP. The others were stronger today.`
          : `You averaged ${player.avgWatts} W, ${share}% of your FTP. A short hard effort when the gap opens is cheaper than riding alone.`,
    },
    ...early,
  ];
}

/** Tells the race from the classification and the ride summary. Claims nothing those do not show. */
export function buildRaceStory(
  stage: StoryStage,
  results: RaceResultEntry[],
  record: RaceResultRecord,
  calibration: CareerState['calibration'],
  ride?: RideLog
): RaceStory {
  const player = results.find((r) => r.isPlayer) ?? results[0];
  const winner = results[0];
  const second = results[1];
  const tt = stage.format === 'tt';
  const gapToWinner = wholeGapSec(player.timeSec, winner.timeSec);

  const headline =
    player.position === 1
      ? 'You won'
      : player.position <= 3
      ? `${formatOrdinal(player.position)} place, on the podium`
      : `${formatOrdinal(player.position)} of ${results.length}`;

  const tenth = results[9];
  const toTop10 = tenth && player.position > 10 ? wholeGapSec(player.timeSec, tenth.timeSec) : 0;
  let summary: string;
  if (player.position === 1) {
    const margin = second ? wholeGapSec(second.timeSec, player.timeSec) : 0;
    summary = second
      ? margin > 0
        ? `You beat ${second.name} by ${secs(margin)}.`
        : `You beat ${second.name} on the line, in the same time.`
      : `You finished ${stage.name} first.`;
  } else {
    summary = `${winner.name} won. You finished ${gapToWinner > 0 ? `${secs(gapToWinner)} behind` : 'in the same time'}`;
    summary += toTop10 >= 1 ? `, ${secs(toTop10)} short of the top 10.` : '.';
  }

  if (tt) {
    const share = Math.round((player.avgWatts / Math.max(1, calibration.ftp)) * 100);
    return {
      headline,
      summary,
      points: [
        {
          title: 'Your pacing',
          text:
            share >= 97
              ? `You averaged ${player.avgWatts} W, ${share}% of your FTP. That is a full time-trial effort.`
              : `You averaged ${player.avgWatts} W, ${share}% of your FTP. There was time to gain by riding closer to ${calibration.ftp} W.`,
        },
      ],
    };
  }

  if (player.position === 1 && second && second.timeSec - player.timeSec > SAME_GROUP_SEC) {
    return { headline, summary, points: soloWinPoints(stage, results, record, calibration.ftp, ride).slice(0, 4) };
  }

  const groups = finishGroups(results);
  const ownIdx = groups.findIndex((g) => g.includes(player));
  const own = groups[ownIdx];
  // The main group is the biggest one, but only a group ahead can have been lost
  const main = groups.slice(0, ownIdx).reduce<RaceResultEntry[] | null>((best, g) => (!best || g.length > best.length ? g : best), null);
  const mainGroup = main && main.length >= MAIN_GROUP_SIZE && player.timeSec - main[main.length - 1].timeSec > SAME_GROUP_SEC ? main : null;
  const isFarBack = mainGroup !== null && mainGroup.length > own.length && player.timeSec - mainGroup[mainGroup.length - 1].timeSec >= DROPPED_SEC;
  // The ride itself knows best: whoever was behind the bunch at the end had lost it, whatever the groups at the line look like
  const lostContact = ride?.contactLostAtM !== undefined && ride.contactLostAtM !== null && player.timeSec - winner.timeSec > SAME_GROUP_SEC;
  if (isFarBack || lostContact) {
    return { headline, summary, points: droppedPoints(stage, player, winner, mainGroup, own, record, calibration, ride).slice(0, 4) };
  }

  const points: StoryPoint[] = [];
  const front = results.filter((r) => r.timeSec - winner.timeSec <= SAME_GROUP_SEC);
  const isInFront = front.includes(player);
  const isSprint = groups[0].length >= 8;
  if (isSprint) {
    points.push({
      title: 'It came down to a sprint',
      text: isInFront
        ? `${front.length} riders reached the line together, and you were one of them.`
        : `${front.length > 1 ? `${front.length} riders reached the line together. ` : ''}You came in ${secs(gapToWinner)} after the winner.`,
    });
  } else {
    points.push({
      title: front.length === 1 ? 'The winner came in alone' : `A front group of ${front.length} got clear`,
      text: isInFront
        ? 'You were there when it mattered.'
        : second && front.length === 1
        ? `The next rider was ${secs(wholeGapSec(second.timeSec, winner.timeSec))} behind.`
        : `The rest of the field was behind them at the line.`,
    });
  }

  if (!isInFront) {
    const company = finishGroups(results.slice(front.length)).find((g) => g.includes(player)) ?? [player];
    points.push({
      title: 'Where you finished',
      text: company.length > 1 ? `You came in with a group of ${company.length}.` : 'You came in alone.',
    });
  }

  if (ride) points.unshift(...rideMoments(ride, player.position, false));
  return { headline, summary, points: points.slice(0, 4) };
}

export type RideMark = 'Strong' | 'Fair' | 'Costly';

export interface RideRow {
  title: string;
  mark: RideMark;
  text: string;
}

export interface RideReport {
  rows: RideRow[];
  /** "km 4.1" and what happened there, in order. */
  moments: Array<{ at: string; text: string }>;
}

const MAX_MOMENTS = 6;
/** Less time than this in the bunch says nothing about how it was used. */
const MIN_BUNCH_SEC = 60;
const BACK_SHARE = 0.5;
/** The GO is hit when the sprint opens within this distance of it, and strong with this share of the best 6 seconds. */
const GO_CLOSE_M = 40;
const SPRINT_SHARE_PCT = 85;

const mark = (value: number, strong: number, costly: number): RideMark => (value >= strong ? 'Strong' : value < costly ? 'Costly' : 'Fair');

/** How the player rode, one fact for each part of the race. Null for rides from before this was logged. */
export function buildRideReport(
  stage: Pick<StageDefinition, 'format' | 'tier'>,
  place: number,
  power6sW: number,
  ride?: RideLog
): RideReport | null {
  if (!ride || ride.bunchSec === undefined) return null;
  const rows: RideRow[] = [];
  const sectors = ride.sectors ?? [];
  if (stage.format === 'tt') {
    const pct = ride.onTargetPct;
    if (pct !== undefined && pct !== null) rows.push({ title: 'Pacing', mark: mark(pct, 75, 50), text: `On your target power ${pct}% of the time.` });
    if (sectors.length > 0) {
      const best = sectors.reduce((a, b) => (b.place < a.place || (b.place === a.place && b.gapSec < a.gapSec) ? b : a));
      rows.push({
        title: 'Best sector',
        mark: best.place <= 3 ? 'Strong' : best.place <= 10 ? 'Fair' : 'Costly',
        text: `Sector ${best.sector} of 6: ${best.place === 1 ? 'the fastest of all' : `${formatOrdinal(best.place)} fastest`}.`,
      });
    }
  } else {
    const isWt = stage.tier === 'worldtour';
    if (ride.bunchSec >= MIN_BUNCH_SEC) {
      const pct = Math.round(((ride.shelteredSec ?? 0) / ride.bunchSec) * 100);
      rows.push({ title: 'Shelter', mark: mark(pct, isWt ? 90 : 75, isWt ? 75 : 50), text: `In the wheels ${pct}% of the time in the bunch.` });
      if ((ride.backSec ?? 0) / ride.bunchSec > BACK_SHARE) rows.push({ title: 'Place in the bunch', mark: 'Costly', text: 'You rode mostly at the back, where every change of pace costs extra.' });
    }
    const lostAt = ride.contactLostAtM ?? null;
    const moveAt = ride.lastMoveAtM ?? null;
    if (moveAt !== null) {
      if (lostAt !== null && lostAt >= moveAt) rows.push({ title: 'Moves', mark: 'Costly', text: 'You went up the road and were dropped afterwards.' });
      else if (ride.soloFromM) rows.push({ title: 'Moves', mark: 'Strong', text: 'You rode away and stayed clear to the line.' });
      else if (ride.hasReachedBreak) rows.push({ title: 'Moves', mark: 'Strong', text: `You reached the break and spent ${secs(ride.timeInBreakSec)} in front.` });
      else rows.push({ title: 'Moves', mark: 'Fair', text: 'You went up the road, and the bunch came back.' });
    }
    // Whoever has lost the bunch is not placed for its sprint
    if (ride.isFlatFinish && lostAt === null) {
      const at300 = ride.placeAt300m ?? null;
      if (at300 !== null) rows.push({ title: 'Position', mark: at300 <= 8 ? 'Strong' : at300 <= 15 ? 'Fair' : 'Costly', text: `${formatOrdinal(at300)} with 300 m to go.` });
      if (ride.sprintOpenedAtM !== null && ride.goAtM !== undefined && ride.goAtM !== null) {
        const share = Math.round(((ride.sprintPeak6sW ?? 0) / Math.max(1, power6sW)) * 100);
        const off = Math.round(ride.sprintOpenedAtM - ride.goAtM);
        const hits = (Math.abs(off) <= GO_CLOSE_M ? 1 : 0) + (share >= SPRINT_SHARE_PCT ? 1 : 0);
        const when = Math.abs(off) <= GO_CLOSE_M ? 'Opened on the GO' : off > 0 ? `Opened ${off} m before the GO` : `Opened ${-off} m after the GO`;
        rows.push({ title: 'Sprint', mark: hits === 2 ? 'Strong' : hits === 1 ? 'Fair' : 'Costly', text: `${when}, hitting ${Math.round(ride.sprintPeak6sW ?? 0)} W.` });
      }
    }
  }

  const isLastKmTold = ride.placeAt1km !== null;
  const kept = [...(ride.moments ?? [])]
    .sort((a, b) => b.weight - a.weight || a.atM - b.atM)
    .slice(0, MAX_MOMENTS - (isLastKmTold ? 1 : 0))
    .sort((a, b) => a.atM - b.atM)
    .map((m) => ({ at: `km ${(m.atM / 1000).toFixed(1)}`, text: m.text }));
  if (isLastKmTold) {
    const from = ride.placeAt1km!;
    kept.push({ at: 'Last km', text: from === place ? `Stayed ${formatOrdinal(place)}` : `${formatOrdinal(from)} to ${formatOrdinal(place)}` });
  }
  return { rows, moments: kept };
}
