import React, { useEffect, useMemo, useRef, useState } from 'react';
import { CareerState, CoachObjective, RaceResultRecord, StageDefinition } from '../types/game';
import { formatChallengeValue, getChallenge, viewChallenge } from '../engine/challenges';
import { getNextTierProgress } from '../engine/career';
import { newInShop } from '../engine/fans';
import { lessonCost } from '../engine/club';
import { LEGACY_GOALS, paintOf } from '../engine/legacy';
import { ALL_PAINTS, LEGEND_PAINT } from '../data/equipmentAndSkills';
import { STYLE_SLOTS } from '../data/style';
import { earnings } from '../engine/rewardLines';
import { nextRank, RANKS } from '../engine/standing';
import { sortStandings } from '../engine/seasonGoals';
import { moneyTarget, nextPointsBuy } from '../engine/upgrades';
import { ACHIEVEMENTS, PERSONAL_BEST_META } from '../engine/palmares';
import { getTeamById } from '../data/teamsAndRiders';
import { nextTeaching } from '../engine/crew';
import { firstName, nextProtegeStep, raiseProtege } from '../engine/protege';
import { BIG_FIVE } from '../engine/trophies';
import { TrophySvg } from './Trophy';
import { uiSound } from '../renderer/uiSound';
import { formatGap, formatOrdinal, formatSurname, startLine, formatTierTeam, formatTime } from '../utils/format';
import { ConfettiCanvas } from './ConfettiCanvas';
import { ChallengeStone } from './ChallengeStone';
import { AFTER_RIDE_GUARD_MS, BikeButtonHint, useBikeButtons } from './bikeButtons';
import { cx, formatEuro, letteringOn } from './ui';

interface Bar {
  kind: 'skill' | 'part' | 'tier';
  label: string;
  /** What reaching the end means, said when it is reached. */
  done: string;
  from: number;
  to: number;
  target: number;
  format: (v: number) => string;
}

const SCENE_FROM = 1.3;
/** How long a trophy has the stage to itself before the money comes in. */
const TROPHY_SEC = 1.2;
const LINE_EVERY = 0.5;
const STONE_EVERY = 0.55;

const ease = (x: number) => 1 - (1 - Math.max(0, Math.min(1, x))) ** 3;

/** Right after the line: the place, what it paid and what it moved. Everything is driven by one clock, so a tap can jump to the end. */
export const RewardScene: React.FC<{
  stage: StageDefinition;
  career: CareerState;
  objectives: CoachObjective[];
  record: RaceResultRecord;
  summary: string;
  onReport: () => void;
}> = ({ stage, career, objectives, record, summary, onReport }) => {
  const team = getTeamById(career.teamId);
  const lines = useMemo(() => earnings(career, objectives, record), [career, objectives, record]);
  const steps = record.challengeSteps ?? [];
  // The highest level of each challenge is the one to celebrate
  const stones = useMemo(
    () => steps.filter((s) => !steps.some((o) => o.id === s.id && o.level > s.level)).sort((a, b) => b.level - a.level),
    [steps]
  );
  const extras = [
    ...(record.seasonLead ? [record.seasonLead === 'lost' ? `${startLine(formatSurname(sortStandings(career)[0].name))} takes the leader’s jersey from you` : `You ${record.seasonLead === 'taken' ? 'take' : 'keep'} the leader’s jersey`] : []),
    ...(record.protege ? [`${firstName(record.protege.name)} was ${formatOrdinal(record.protege.position)}${record.protege.isBest ? ', his best yet' : ''}`] : []),
    ...(record.newBests ?? []).map((b) => `Personal best: ${b.value} W, ${PERSONAL_BEST_META.find((m) => m.key === b.key)!.label.toLowerCase()}`),
    ...newInShop(steps).map((i) => `New in the shop: ${i.name}, ${STYLE_SLOTS.find((s) => s.slot === i.slot)!.label.toLowerCase()}`),
    ...LEGACY_GOALS.filter((g) => record.newLegacy?.includes(g.id)).map((g) => `Legacy: they call you ${g.name}${g.paint ? `, and the ${paintOf(g)!.name} paint is yours` : ''}`),
    ...ACHIEVEMENTS.filter((a) => record.newAchievements?.includes(a.id)).map((a) => `Milestone: ${a.title}`),
  ];

  const total = lines.reduce((s, l) => ({ cash: s.cash + l.cash, sp: s.sp + l.sp, rep: s.rep + l.rep }), { cash: 0, sp: 0, rep: 0 });
  const bars = useMemo(() => {
    const out: Bar[] = [];
    const lesson = lessonCost(career.club);
    const teaching = nextTeaching(career);
    const skill = nextPointsBuy(career) ?? (teaching && { name: teaching.name, level: teaching.level, cost: teaching.points, done: `You can teach a teammate: ${teaching.name.toLowerCase()}, level ${teaching.level}` }) ?? (lesson === null ? undefined : { name: 'Youth team lessons,', level: career.club.youth.lessons + 1, cost: lesson });
    if (skill)
      out.push({
        kind: 'skill',
        label: `${skill.name} level ${skill.level}`, done: 'done' in skill ? skill.done : `You can raise ${skill.name} to level ${skill.level}`,
        from: career.skillPoints - total.sp, to: career.skillPoints, target: skill.cost, format: (v) => (v >= skill.cost ? `It costs ${skill.cost}, you have ${Math.floor(v)}` : `${Math.floor(v)} of ${skill.cost} skill points`),
      });
    const part = moneyTarget(career);
    if (part)
      out.push({
        kind: 'part',
        label: part.isPicked ? `Saving for: ${part.name}` : part.name, done: part.isPicked || part.isDream ? `You have saved enough: ${part.name}` : `You can buy the ${part.name}`,
        from: career.cash - total.cash, to: career.cash, target: part.price, format: (v) => (v >= part.price ? `It costs ${formatEuro(part.price)}, you have ${formatEuro(v)}` : `${formatEuro(v)} of ${formatEuro(part.price)}`),
      });
    const { nextTier, nextReq } = getNextTierProgress(career);
    if (nextTier)
      out.push({
        kind: 'tier',
        label: `${formatTierTeam(nextTier)} contract`, done: `${formatTierTeam(nextTier)} contracts are open next season`,
        from: career.reputation - total.rep, to: career.reputation, target: nextReq, format: (v) => `${Math.floor(v)} of ${nextReq} reputation`,
      });
    // At the top level the name is what still grows. A rank reached today is the one to show.
    const rank = nextTier ? null : record.newRank ? RANKS[record.newRank - 1] : nextRank(career);
    if (rank)
      out.push({
        kind: 'tier',
        label: rank.name, done: `They see you as ${rank.as} now`,
        from: career.reputation - total.rep, to: career.reputation, target: rank.from, format: (v) => `${Math.floor(v)} of ${rank.from} reputation`,
      });
    return out;
  }, [career, record.newRank, total.sp, total.cash, total.rep]);

  // Challenges that moved without finishing a level, the closest ones first
  const moves = useMemo(
    () =>
      (record.challengeMoves ?? [])
        .filter((m) => !stones.some((s) => s.id === m.id))
        .map((m) => ({ ...m, view: viewChallenge(getChallenge(m.id), m.to) }))
        .filter((m) => m.view.target !== null)
        .sort((a, b) => b.view.pct - a.view.pct)
        .slice(0, stones.length > 3 ? 0 : stones.length > 0 ? 2 : 4),
    [record.challengeMoves, stones]
  );

  const trophies = record.newTrophies ?? [];
  const lineFrom = SCENE_FROM + (trophies.length > 0 ? TROPHY_SEC : 0);
  const barsAt = lineFrom + lines.length * LINE_EVERY + 0.2;
  const stonesAt = barsAt + 1.1;
  const movesAt = stonesAt + stones.length * STONE_EVERY;
  const endAt = movesAt + 1.2;

  const [t, setT] = useState(() => (window.matchMedia('(prefers-reduced-motion: reduce)').matches ? endAt : 0));
  const isDone = t >= endAt;
  const skipped = useRef(false);
  const skipGuardUntilRef = useRef(0);
  const pointerDownRef = useRef<{ x: number; y: number } | null>(null);
  const finishRef = useRef<HTMLButtonElement>(null);

  const triggerSkip = () => {
    if (skipped.current || isDone) return;
    skipped.current = true;
    skipGuardUntilRef.current = performance.now() + 260;
    setT(endAt);
  };
  const goOn = () => {
    if (performance.now() >= skipGuardUntilRef.current) onReport();
  };
  useBikeButtons(() => (isDone ? goOn() : triggerSkip()), null, AFTER_RIDE_GUARD_MS);

  useEffect(() => {
    if (isDone) {
      finishRef.current?.focus({ preventScroll: true });
      return;
    }
    let raf = 0;
    let last = performance.now();
    const tick = (now: number) => {
      const dt = Math.min(0.1, (now - last) / 1000);
      last = now;
      setT((v) => Math.min(endAt, v + dt));
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    const onKey = (e: KeyboardEvent) => {
      if (e.repeat || e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.key === 'Escape' || e.key === ' ' || e.key === 'Enter') {
        e.preventDefault();
        triggerSkip();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener('keydown', onKey);
    };
  }, [isDone, endAt]);

  // Sounds follow the clock: each cue plays once, when its moment passes
  const played = useRef(0);
  const cues = useMemo(() => {
    const list: [number, () => void][] = [[0.42, uiSound.slam]];
    if (record.position <= 3) list.push([0.62, () => uiSound.fanfare(record.position === 1)]);
    if (trophies.length > 0) list.push([SCENE_FROM + 0.25, uiSound.unlock]);
    lines.forEach((line, i) => list.push([lineFrom + i * LINE_EVERY, () => (line.sp > 0 ? uiSound.skillPoint(i) : uiSound.coin(i))]));
    stones.forEach((_, i) => list.push([stonesAt + i * STONE_EVERY, uiSound.unlock]));
    return list.sort((a, b) => a[0] - b[0]);
  }, [lines, stones, record.position, stonesAt, lineFrom, trophies.length]);
  useEffect(() => {
    if (skipped.current) {
      if (played.current < cues.length && stones.length > 0) uiSound.unlock();
      played.current = cues.length;
      return;
    }
    while (played.current < cues.length && t >= cues[played.current][0]) cues[played.current++][1]();
  }, [t, cues, stones.length]);

  const shown = (i: number) => ease((t - (lineFrom + i * LINE_EVERY)) / 0.45);
  const running = lines.reduce(
    (s, l, i) => ({ cash: s.cash + l.cash * shown(i), sp: s.sp + l.sp * shown(i), rep: s.rep + l.rep * shown(i) }),
    { cash: 0, sp: 0, rep: 0 }
  );
  const barPart = ease((t - barsAt) / 0.9);
  // Money saved for the young teammate is spent on the team page, once he has ridden enough races for the next level
  const isForMate = career.savingFor?.kind === 'teammate' && Boolean(nextProtegeStep(career));
  const canRaiseMate = isForMate && raiseProtege(career) !== career;
  const canUpgrade = canRaiseMate || bars.some((b) => (b.kind === 'skill' || (b.kind === 'part' && !isForMate)) && b.to >= b.target);
  const slam = ease((t - 0.18) / 0.26);
  const ink = letteringOn(team.kit.primary);
  const power = record.position === 1 ? 1 : record.position <= 3 ? 0.6 : steps.some((s) => s.level >= 3) ? 0.4 : 0;

  return (
    <div
      className="fixed inset-0 z-40 overflow-y-auto bg-road"
      onPointerDown={(e) => {
        if (isDone) return;
        if (e.clientX >= e.currentTarget.clientWidth) return;
        pointerDownRef.current = { x: e.clientX, y: e.clientY };
      }}
      onPointerUp={(e) => {
        if (isDone || !pointerDownRef.current) return;
        const start = pointerDownRef.current;
        pointerDownRef.current = null;
        if (Math.hypot(e.clientX - start.x, e.clientY - start.y) > 8) return;
        const target = e.target as HTMLElement | null;
        if (target?.closest('button, a')) return;
        triggerSkip();
      }}
    >
      {t > 0.4 && power > 0 && <ConfettiCanvas power={power} colors={[team.kit.primary, team.kit.accent, team.kit.secondary, '#ffd21a', '#f1f4ea']} />}
      <div className="min-h-full grid grid-cols-1 split:grid-cols-[minmax(20rem,2fr)_3fr]">
        <section className="relative overflow-hidden split:sticky split:top-0 split:h-screen px-7 sm:px-10 py-8 [@media(max-height:480px)]:py-4 flex flex-col justify-between gap-6 [@media(max-height:480px)]:gap-3" style={{ backgroundColor: team.kit.primary, color: ink }}>
          <div aria-hidden className="absolute inset-y-0 -right-6 w-28 flex -skew-x-12" style={{ transform: `skewX(-12deg) translateY(${(1 - slam) * 100}%)` }}>
            <span className="flex-1" style={{ backgroundColor: team.kit.secondary }} />
            <span className="flex-1" style={{ backgroundColor: team.kit.accent }} />
          </div>
          <p className="relative font-semibold text-lead max-w-[80%]">{stage.name}</p>
          <div className="relative">
            <h1
              className="font-display font-extrabold leading-[0.8] text-[clamp(8rem,19vw,17rem)] [@media(max-height:480px)]:text-[6.5rem] -ml-1 origin-bottom-left"
              style={{ transform: `scale(${1 + (1 - slam) * 1.6})`, opacity: slam }}
              aria-label={`${formatOrdinal(record.position)} of ${record.totalRiders}`}
            >
              {record.position}
              <span className="text-[0.32em] align-top leading-none ml-1">{formatOrdinal(record.position).replace(/\d+/, '')}</span>
            </h1>
            <p className="font-display text-head font-bold mt-4" style={{ opacity: ease((t - 0.6) / 0.3) }}>
              {record.position === 1 ? 'You won' : record.position <= 3 ? 'On the podium' : `of ${record.totalRiders} riders`}
            </p>
          </div>
          <div className="relative space-y-3" style={{ opacity: ease((t - 0.9) / 0.4) }}>
            <div className="flex flex-wrap gap-2 font-mono text-[14px] font-bold tabular-nums">
              <span className="rounded-md px-2.5 py-1 bg-black/20">{formatTime(record.timeSec)}</span>
              {record.gapSec > 0 && (
                <span className="rounded-md px-2.5 py-1 bg-black/20">{formatGap(record.gapSec)}</span>
              )}
              <span className="rounded-md px-2.5 py-1 bg-black/20">{record.avgWatts} W avg</span>
            </div>
            <p className="text-lead max-w-[72%]">{summary}</p>
          </div>
        </section>

        <section className="px-6 sm:px-10 pt-7 flex flex-col gap-5 min-h-screen">
          {trophies.map((w) => {
            const v = (t - SCENE_FROM) / 0.45;
            const def = BIG_FIVE.find((b) => b.id === w.id)!;
            return (
              <div key={w.id} className="trophy-case rounded-md flex items-end gap-5 px-5 pt-3 overflow-hidden" style={{ opacity: ease(v * 2) }}>
                <div className="trophy-spot is-lit shrink-0 px-2">
                  <div style={{ transform: `translateY(${(1 - ease(v)) * -70}px) scale(${1 + Math.max(0, Math.sin(Math.min(1, Math.max(0, v)) * Math.PI)) * 0.06})` }}>
                    <TrophySvg id={w.id} grade={w.grade} className="h-32" />
                  </div>
                </div>
                <div className="pb-4 self-center" style={{ opacity: ease((t - SCENE_FROM - 0.35) / 0.3) }}>
                  <p className="font-display text-head font-extrabold leading-tight">{w.from ? `From ${w.from} to ${w.grade}` : `${w.grade[0].toUpperCase()}${w.grade.slice(1)} for your shelf`}</p>
                  <p className="text-mid">{def.name}{w.id === 'tour' ? ' overall' : ''}, one of the Big Five</p>
                  {ALL_PAINTS.filter((p) => record.newPaints?.includes(p.id)).map((p) => (
                    <p key={p.id} className="mt-1.5 flex items-center gap-2 font-semibold">
                      <span aria-hidden className="w-5 h-5 shrink-0 rounded-full border-2 border-hi" style={{ backgroundColor: p.hex }} />
                      {p.id === LEGEND_PAINT.id ? 'Gold in all five' : 'All five on your shelf'}: the {p.name} paint is yours
                    </p>
                  ))}
                </div>
              </div>
            );
          })}

          <dl className="flex flex-wrap justify-between gap-x-10 gap-y-3 split:mt-auto">
            {(
              [
                [formatEuro(running.cash), 'Earned'],
                [Math.round(running.sp), 'Skill points'],
                [Math.round(running.rep), 'Reputation'],
              ] as const
            ).map(([v, k]) => (
              <div key={k} className="flex flex-col-reverse justify-end min-w-28">
                <dt className="text-mid">{k}</dt>
                <dd className="font-display text-hero font-extrabold text-maillot leading-none">{v}</dd>
              </div>
            ))}
          </dl>

          <ul className="border-t-2 border-raised">
            {lines.map((l, i) => {
              const v = shown(i);
              return (
                <li
                  key={i}
                  className="grid grid-cols-[1fr_auto] gap-4 py-1 border-b border-raised"
                  style={{ opacity: v, transform: `translateX(${(1 - v) * 40}px)` }}
                >
                  <span className="font-semibold truncate">{l.label}</span>
                  <span className="text-right">
                    {[l.cash > 0 && formatEuro(l.cash), l.sp > 0 && `${l.sp} skill points`, l.rep > 0 && `${l.rep} reputation`].filter(Boolean).join(', ')}
                  </span>
                </li>
              );
            })}
          </ul>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-x-6 gap-y-3" style={{ opacity: ease((t - barsAt + 0.2) / 0.3) }}>
            {bars.map((b) => {
              const v = b.from + (b.to - b.from) * barPart;
              const isFull = v >= b.target;
              return (
                <div key={b.label}>
                  <div className={cx('font-semibold leading-tight min-h-[2.6em] flex items-end', isFull && 'text-good')}>{isFull ? b.done : b.label}</div>
                  <GainBar from={b.from} now={v} target={b.target} label={b.format(b.to)} />
                  <div className="text-meta text-mid">{b.format(v)}</div>
                </div>
              );
            })}
          </div>

          {(stones.length > 0 || moves.length > 0) && (
            <div className="flex flex-wrap items-end gap-3">
              {stones.map((s, i) => {
                const v = (t - (stonesAt + i * STONE_EVERY)) / 0.5;
                return (
                  <div key={s.id} style={{ opacity: v > 0 ? 1 : 0, transform: `translateY(${(1 - ease(v)) * 60}px) scale(${1 + Math.max(0, Math.sin(Math.min(1, Math.max(0, v)) * Math.PI)) * 0.08})` }}>
                    <ChallengeStone id={s.id} level={s.level} small={stones.length > 3} />
                  </div>
                );
              })}
              {moves.length > 0 && (
                <ul className={cx('flex-1 min-w-64 grid gap-x-6 gap-y-2', stones.length === 0 && 'sm:grid-cols-2')} style={{ opacity: ease((t - movesAt) / 0.3) }}>
                  {moves.map((m) => {
                    const v = m.from + (m.to - m.from) * ease((t - movesAt) / 0.9);
                    return (
                      <li key={m.id}>
                        <div className="flex justify-between gap-3">
                          <span className="font-semibold">{m.view.def.task(m.view.target!)}</span>
                          <span className="text-mid whitespace-nowrap">{formatChallengeValue(m.view.def, v)} of {m.view.target!.toLocaleString('en-US')}</span>
                        </div>
                        <GainBar from={m.from} now={v} target={m.view.target!} label={`${formatChallengeValue(m.view.def, m.to)} of ${m.view.target}`} />
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
          )}

          {extras.length > 0 && (
            <ul className="flex flex-wrap gap-2" style={{ opacity: ease((t - movesAt) / 0.4) }}>
              {extras.map((e) => (
                <li key={e} className="rounded bg-good text-print text-meta font-semibold px-2.5 py-0.5">{e}</li>
              ))}
            </ul>
          )}

          <div className="sticky bottom-0 mt-auto bg-road border-t border-rule/60 py-4 grid grid-cols-1 gap-2 min-h-23 z-20">
            {isDone ? (
              <>
                <button
                  ref={finishRef}
                  type="button"
                  className="btn btn-primary w-full"
                  onClick={goOn}
                >
                  Continue to Ride Report
                </button>
                {canUpgrade && (
                  <p className="text-center text-meta text-maillot font-semibold">
                    {canRaiseMate ? 'Teammate upgrade ready next' : 'You have enough for an upgrade, right after the report'}
                  </p>
                )}
              </>
            ) : (
              <div className="flex items-center justify-between gap-4">
                <BikeButtonHint front="goes on" />
                <button type="button" onClick={triggerSkip} className="btn btn-secondary btn-sm">
                  Skip
                </button>
              </div>
            )}
          </div>
        </section>
      </div>
    </div>
  );
};

/** What was there before in white, what this race added in yellow. */
const GainBar: React.FC<{ from: number; now: number; target: number; label: string }> = ({ from, now, target, label }) => {
  const pct = (v: number) => Math.max(0, Math.min(100, (v / target) * 100));
  return (
    <div className="h-3 my-1 rounded-sm bg-raised overflow-hidden relative" role="img" aria-label={label}>
      <div className={cx('absolute inset-y-0 left-0', now >= target ? 'bg-good' : 'bg-maillot')} style={{ width: `${pct(now)}%` }} />
      {now < target && <div className="absolute inset-y-0 left-0 bg-mid" style={{ width: `${pct(from)}%` }} />}
    </div>
  );
};
