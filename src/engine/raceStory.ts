import { CareerState, RaceResultEntry, RaceResultRecord, StageDefinition } from '../types/game';
import { formatOrdinal } from '../utils/format';

export interface StoryPoint {
  title: string;
  text: string;
}

export interface RaceStory {
  headline: string;
  summary: string;
  points: StoryPoint[]; // what decided it, most telling first
}

/** Riders this close at the line arrived together. */
const SAME_GROUP_SEC = 3;

const secs = (n: number) => {
  const s = Math.round(n);
  if (s < 60) return `${s} second${s === 1 ? '' : 's'}`;
  return `${Math.floor(s / 60)} min ${String(s % 60).padStart(2, '0')} s`;
};

/** Tells the race from the classification and the ride summary. Claims nothing those do not show. */
export function buildRaceStory(
  stage: Pick<StageDefinition, 'format' | 'biome' | 'name'>,
  results: RaceResultEntry[],
  record: RaceResultRecord,
  calibration: CareerState['calibration']
): RaceStory {
  const player = results.find((r) => r.isPlayer) ?? results[0];
  const winner = results[0];
  const second = results[1];
  const tt = stage.format === 'tt';
  const points: StoryPoint[] = [];

  const headline =
    player.position === 1
      ? 'You won'
      : player.position <= 3
      ? `${formatOrdinal(player.position)} place, on the podium`
      : `${formatOrdinal(player.position)} of ${results.length}`;

  const tenth = results[9];
  const toTop10 = tenth && player.position > 10 ? player.timeSec - tenth.timeSec : 0;
  let summary: string;
  if (player.position === 1) {
    const margin = second ? Math.round(second.timeSec) - Math.round(player.timeSec) : 0;
    summary = second
      ? margin > 0
        ? `You beat ${second.name} by ${secs(margin)}.`
        : `You beat ${second.name} on the line, in the same time.`
      : `You finished ${stage.name} first.`;
  } else {
    const gap = Math.round(player.timeSec) - Math.round(winner.timeSec);
    summary = `${winner.name} won. You finished ${gap > 0 ? `${secs(gap)} behind` : 'in the same time'}`;
    summary += toTop10 >= 1 ? `, ${secs(toTop10)} short of the top 10.` : '.';
  }

  const inGroupOf = (r: RaceResultEntry) =>
    results.filter((o) => Math.abs(o.timeSec - r.timeSec) <= SAME_GROUP_SEC).length;
  const frontSize = inGroupOf(winner);
  const playerInFront = player.timeSec - winner.timeSec <= SAME_GROUP_SEC;

  if (tt) {
    const share = Math.round((player.avgWatts / Math.max(1, calibration.ftp)) * 100);
    points.push({
      title: 'Your pacing',
      text:
        share >= 97
          ? `You averaged ${player.avgWatts} W, ${share}% of your FTP. That is a full time-trial effort.`
          : `You averaged ${player.avgWatts} W, ${share}% of your FTP. There was time to gain by riding closer to ${calibration.ftp} W.`,
    });
  } else if (frontSize >= 8) {
    points.push({
      title: 'It came down to a sprint',
      text: playerInFront
        ? `${frontSize} riders reached the line together, and you were one of them.`
        : `${frontSize} riders reached the line together. You came in ${secs(player.timeSec - winner.timeSec)} after the winner.`,
    });
  } else {
    points.push({
      title: frontSize === 1 ? 'The winner came in alone' : `A front group of ${frontSize} got clear`,
      text: playerInFront
        ? 'You were there when it mattered.'
        : second && frontSize === 1
        ? `The next rider was ${secs(second.timeSec - winner.timeSec)} behind.`
        : `The rest of the field was behind them at the line.`,
    });
  }

  if (!tt && playerInFront && frontSize >= 8 && record.maxWatts > 0) {
    const share = Math.round((record.maxWatts / Math.max(1, calibration.power6s)) * 100);
    points.push({
      title: 'Your sprint',
      text:
        share >= 90
          ? `You peaked at ${record.maxWatts} W, close to your best 6-second power.`
          : `You peaked at ${record.maxWatts} W, ${share}% of your best 6-second power. There may be more in your legs.`,
    });
  }

  if (!tt && record.avgDraftPct !== undefined) {
    const d = record.avgDraftPct;
    points.push({
      title: d >= 25 ? 'You used the bunch well' : d >= 12 ? 'You shared the wind' : 'You rode in the wind',
      text:
        d >= 25
          ? `Other riders took ${d}% of your air resistance on average.`
          : `The draft took only ${d}% of your air resistance on average.${
              stage.biome === 'alpine' ? ' That is normal on a long climb.' : ' Sitting closer to a wheel saves energy for the finish.'
            }`,
    });
  }

  if (!playerInFront && !tt) {
    const together = inGroupOf(player);
    points.push({
      title: 'Where you finished',
      text: together > 1 ? `You came in with a group of ${together}.` : 'You came in alone.',
    });
  }

  return { headline, summary, points: points.slice(0, 3) };
}
