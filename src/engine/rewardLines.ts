import { CareerState, CoachObjective, RaceResultRecord } from '../types/game';
import { formatOrdinal } from '../utils/format';
import { objectiveReward } from './career';
import { challengePay, getChallenge } from './challenges';
import { LEGACY_GOALS } from './legacy';

interface Line {
  label: string;
  cash: number;
  sp: number;
  rep: number;
}

/** What a race paid, line by line. The lines add up to what the record says was earned, plus challenge levels. */
export function earnings(career: CareerState, objectives: CoachObjective[], record: RaceResultRecord): Line[] {
  const fee = Math.min(record.earnedCash - (record.objCash ?? 0), career.contract?.salaryPerRace ?? 0);
  const lines: Line[] = [
    { label: 'Race fee', cash: fee, sp: 0, rep: 0 },
    {
      label: `${formatOrdinal(record.position)} place${record.isBigRace ? ' in your big race' : ''}`,
      cash: record.earnedCash - (record.objCash ?? 0) - fee,
      sp: record.earnedSp - (record.objSp ?? 0),
      rep: record.earnedRep - (record.objRep ?? 0),
    },
  ];
  for (const o of objectives) if (o.completed) lines.push({ label: o.title, ...objectiveReward(o) });
  const turn = record.turningPoint;
  if (turn && (turn.cash || turn.sp || turn.rep)) lines.push({ label: turn.title, cash: turn.cash, sp: turn.sp, rep: turn.rep });
  if (record.project?.isDone) lines.push({ label: 'Two-season aim reached', cash: record.project.cash, sp: record.project.sp, rep: record.project.rep });
  if (record.duel?.isWon) lines.push({ label: 'Duel won', cash: 0, sp: record.duel.sp, rep: record.duel.rep });
  const steps = record.challengeSteps ?? [];
  const paid = steps.reduce(
    (s, x) => {
      const p = challengePay(getChallenge(x.id), x.level);
      return { cash: s.cash + p.cash, sp: s.sp + p.sp };
    },
    { cash: 0, sp: 0 }
  );
  if (steps.length > 0) lines.push({ label: steps.length === 1 ? 'Challenge completed' : `${steps.length} challenge levels`, ...paid, rep: 0 });
  for (const g of LEGACY_GOALS) if (g.sp && record.newLegacy?.includes(g.id)) lines.push({ label: `Legacy: ${g.title}`, cash: 0, sp: g.sp, rep: 0 });
  return lines;
}
