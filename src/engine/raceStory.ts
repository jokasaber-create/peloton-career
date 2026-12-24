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
  if (wasAlone) return out; // nobody around to sprint against
  if (ride.sprintOpenedAtM !== null && ride.sprintOpenedFromPlace !== null) {
    const won = ride.sprintOpenedFromPlace - place;
    out.push({
      title: won > 0 ? `Your sprint won ${won} ${won === 1 ? 'place' : 'places'}` : won === 0 ? 'Your sprint held your place' : 'Riders came past in the sprint',
      text: `You opened ${Math.round(ride.sprintOpenedAtM / 10) * 10} m from the line in ${formatOrdinal(ride.sprintOpenedFromPlace)} place. Your best 6 seconds were ${Math.round(ride.peak6sW)} W.`,
    });
  } else if (ride.placeAt1km !== null && Math.abs(ride.placesGainedLastKm) >= 3) {
    const n = Math.abs(ride.placesGainedLastKm);
    out.push({
      title: ride.placesGainedLastKm > 0 ? `You moved up ${n} places in the last kilometre` : `You lost ${n} places in the last kilometre`,
      text: `You were ${formatOrdinal(ride.placeAt1km)} with one kilometre to go.`,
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
      text:
        record.avgDraftPct !== undefined
          ? `Over the whole race, other riders took ${record.avgDraftPct}% of your air resistance. Behind the bunch that shelter is gone.`
          : 'Behind the bunch there is little shelter.',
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

  if (isInFront && isSprint && record.maxWatts > 0) {
    const share = Math.round((record.maxWatts / Math.max(1, calibration.power6s)) * 100);
    points.push({
      title: 'Your sprint',
      text:
        share >= 90
          ? `You peaked at ${record.maxWatts} W, close to your best 6-second power.`
          : `You peaked at ${record.maxWatts} W, ${share}% of your best 6-second power. There may be more in your legs.`,
    });
  }

  if (record.avgDraftPct !== undefined) {
    const d = record.avgDraftPct;
    points.push({
      title: d >= 25 ? (ride && ride.timeInBreakSec >= IN_BREAK_SEC ? 'You found shelter' : 'You used the bunch well') : d >= 12 ? 'You shared the wind' : 'You rode in the wind',
      text:
        d >= 25
          ? `Other riders took ${d}% of your air resistance on average.`
          : `The draft took only ${d}% of your air resistance on average.${
              stage.biome === 'alpine' ? ' That is normal on a long climb.' : ' Sitting closer to a wheel saves energy for the finish.'
            }`,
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
