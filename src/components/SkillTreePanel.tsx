import React, { useMemo, useState } from 'react';
import { Flame, Gauge, Lock, Mountain, Star, Wind, Zap } from 'lucide-react';
import { AbilityKey, CareerState, RiderTypeId } from '../types/game';
import { ABILITY_META, MAX_ABILITY } from '../data/equipmentAndSkills';
import { OPEN_CAP, SIGNATURE_BONUS, skillCap, typeDef } from '../engine/riderType';
import { skillEffectText } from '../engine/courseInsight';
import { xpForNextLevel } from '../engine/upgrades';
import { RiderTypePanel } from './RiderTypePanel';
import { cx, Panel } from './ui';

interface SkillTreePanelProps {
  career: CareerState;
  freshSkill?: { key: AbilityKey; seq: number } | null;
  onUpgradeAbility: (key: AbilityKey) => void;
  onChooseType: (type: RiderTypeId) => void;
  onRaiseSignature: () => void;
}

const ICONS: Record<AbilityKey, React.FC<{ className?: string; 'aria-hidden'?: boolean }>> = {
  sprintExplosiveness: Zap,
  enduranceTank: Flame,
  climbingEfficiency: Mountain,
  pelotonDrafting: Wind,
  aeroDescending: Gauge,
};

const RADAR_SHORT: Record<AbilityKey, string> = {
  sprintExplosiveness: 'Sprint',
  enduranceTank: 'Threshold',
  climbingEfficiency: 'Climb',
  pelotonDrafting: 'Draft',
  aeroDescending: 'Aero',
};

/** 5-axis SVG Rider Radar comparing current skills against the Lv 5 Open Cap and Lv 8 Pro Mastery ring. */
const SkillRadarChart: React.FC<{
  career: CareerState;
  hoveredKey: AbilityKey | null;
  onHover: (key: AbilityKey | null) => void;
}> = ({ career, hoveredKey, onHover }) => {
  const cxPt = 150;
  const cyPt = 104;
  const radius = 60;
  const axes = ABILITY_META;

  const pointAt = (index: number, level: number) => {
    const angle = -Math.PI / 2 + (index * Math.PI * 2) / axes.length;
    const r = (Math.max(0, level) / MAX_ABILITY) * radius;
    return {
      x: cxPt + Math.cos(angle) * r,
      y: cyPt + Math.sin(angle) * r,
      angle,
    };
  };

  const polyPoints = (levelFn: (i: number) => number) =>
    axes
      .map((_, i) => {
        const p = pointAt(i, levelFn(i));
        return `${p.x.toFixed(1)},${p.y.toFixed(1)}`;
      })
      .join(' ');

  return (
    <svg
      viewBox="0 0 300 206"
      className="w-full max-w-[300px] h-auto block mx-auto select-none"
      role="img"
      aria-label="Five-axis rider skill radar chart"
    >
      <defs>
        <radialGradient id="skill-radar-glow" cx="50%" cy="50%" r="55%">
          <stop offset="0%" stopColor="#ffd21a" stopOpacity="0.34" />
          <stop offset="100%" stopColor="#ffd21a" stopOpacity="0.1" />
        </radialGradient>
      </defs>

      {/* Outer Lv 8 Pro Mastery ring */}
      <polygon
        points={polyPoints(() => MAX_ABILITY)}
        fill="rgba(7, 23, 30, 0.55)"
        stroke="rgba(114, 178, 196, 0.35)"
        strokeWidth="1.25"
      />
      {/* Lv 5 Open Cap ring (dashed) */}
      <polygon
        points={polyPoints(() => OPEN_CAP)}
        fill="none"
        stroke="rgba(183, 205, 209, 0.42)"
        strokeWidth="1.2"
        strokeDasharray="4 3"
      />
      {/* Inner Lv 2 reference ring */}
      <polygon
        points={polyPoints(() => 2)}
        fill="none"
        stroke="rgba(114, 178, 196, 0.18)"
        strokeWidth="1"
      />

      {/* Spokes */}
      {axes.map((ab, i) => {
        const outer = pointAt(i, MAX_ABILITY);
        const active = hoveredKey === ab.key;
        return (
          <line
            key={ab.key}
            x1={cxPt}
            y1={cyPt}
            x2={outer.x}
            y2={outer.y}
            stroke={active ? ab.accentColor : 'rgba(114, 178, 196, 0.28)'}
            strokeWidth={active ? 2 : 1}
          />
        );
      })}

      {/* Rider capability polygon */}
      <polygon
        points={polyPoints((i) => career.abilities[axes[i].key])}
        fill="url(#skill-radar-glow)"
        stroke="#ffd21a"
        strokeWidth="2.2"
        strokeLinejoin="round"
      />

      {/* Vertices & outer labels */}
      {axes.map((ab, i) => {
        const lvl = career.abilities[ab.key];
        const pt = pointAt(i, lvl);
        const lbl = pointAt(i, MAX_ABILITY + 2.2);
        const active = hoveredKey === ab.key;
        const cap = skillCap(career, ab.key);
        const isMastery = cap === MAX_ABILITY;
        const anchor = Math.cos(lbl.angle) > 0.28 ? 'start' : Math.cos(lbl.angle) < -0.28 ? 'end' : 'middle';
        const dx = anchor === 'start' ? -2 : anchor === 'end' ? 2 : 0;
        const dy = Math.sin(lbl.angle) < -0.5 ? -2 : Math.sin(lbl.angle) > 0.5 ? 6 : 2;
        return (
          <g
            key={ab.key}
            onMouseEnter={() => onHover(ab.key)}
            onMouseLeave={() => onHover(null)}
            className="cursor-default"
          >
            {active && (
              <circle cx={pt.x} cy={pt.y} r="9" fill={ab.accentColor} opacity="0.28" />
            )}
            <circle
              cx={pt.x}
              cy={pt.y}
              r={active ? 5.2 : 4}
              fill={ab.accentColor}
              stroke="#081820"
              strokeWidth="1.5"
            />
            <text
              x={lbl.x + dx}
              y={lbl.y + dy}
              textAnchor={anchor}
              fill={active ? '#f2f7f5' : '#b7cdd1'}
              fontSize="11.5"
              fontWeight={active || isMastery ? '700' : '600'}
              fontFamily="var(--font-menu)"
            >
              {RADAR_SHORT[ab.key]}
            </text>
            <text
              x={lbl.x + dx}
              y={lbl.y + dy + 13}
              textAnchor={anchor}
              fill={isMastery ? '#ffd21a' : ab.accentColor}
              fontSize="11"
              fontWeight="700"
              fontFamily="var(--font-mono)"
            >
              Lv {lvl}
            </text>
          </g>
        );
      })}
    </svg>
  );
};

export const SkillTreePanel: React.FC<SkillTreePanelProps> = ({
  career,
  freshSkill,
  onUpgradeAbility,
  onChooseType,
  onRaiseSignature,
}) => {
  const [hoveredKey, setHoveredKey] = useState<AbilityKey | null>(null);
  const totalLevels = useMemo(
    () => ABILITY_META.reduce((sum, ab) => sum + career.abilities[ab.key], 0),
    [career.abilities]
  );
  const maxTotal = ABILITY_META.length * MAX_ABILITY;
  const activeType = career.specialty ? typeDef(career.specialty.type) : null;
  const sigPct = career.specialty ? Math.round(SIGNATURE_BONUS[career.specialty.signature] * 100) : 0;

  return (
    <Panel
      title="Skill tree"
      aside={
        <span>
          <b className="text-maillot">{career.skillPoints}</b> SP available
        </span>
      }
    >
      {/* Top Rider Profile Hub: 5-axis radar + SP economy */}
      <div className="grid grid-cols-1 sm:grid-cols-[1.08fr_0.92fr] gap-4 items-center rounded-xl bg-road/75 border border-rule/50 p-3.5 mb-5">
        <SkillRadarChart career={career} hoveredKey={hoveredKey} onHover={setHoveredKey} />
        <div className="space-y-2.5 min-w-0">
          <div className="rounded-xl bg-[#0a1d24] border border-maillot/45 px-4 py-3 shadow-[inset_0_1px_0_rgba(255,210,26,0.16)]">
            <div className="text-[12px] font-semibold uppercase tracking-wider text-mid">
              Skill points available
            </div>
            <div className="font-display text-head font-extrabold text-maillot leading-none mt-1 tabular-nums">
              {career.skillPoints} <span className="text-title text-hi/80">SP</span>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <div className="rounded-lg bg-[#0a1d24] border border-rule/50 px-3 py-2 min-w-0">
              <div className="text-[12px] text-mid">Total levels</div>
              <div className="font-display text-lead font-bold text-hi tabular-nums">
                {totalLevels} <span className="text-meta text-mid font-normal">/ {maxTotal}</span>
              </div>
            </div>
            <div className="rounded-lg bg-[#0a1d24] border border-rule/50 px-3 py-2 min-w-0" title={activeType ? `${activeType.name} (+${sigPct}%)` : 'Opens after Season 1'}>
              <div className="text-[12px] text-mid">Specialty</div>
              <div className="font-display text-[17px] leading-snug font-bold text-hi whitespace-nowrap truncate">
                {activeType ? `${activeType.name} +${sigPct}%` : 'After S1'}
              </div>
            </div>
          </div>

          <p className="text-[12.5px] text-mid leading-snug">
            Hover any branch to highlight it. Levels 1–5 are open to every rider; your specialty unlocks 6–8.
          </p>
        </div>
      </div>

      {/* Rider Archetype / Specialty section */}
      <RiderTypePanel
        career={career}
        onChoose={onChooseType}
        onRaiseSignature={onRaiseSignature}
      />

      {/* 5 Connected Skill Branches */}
      <ul className="space-y-3">
        {ABILITY_META.map((ab) => {
          const Icon = ICONS[ab.key];
          const lvl = career.abilities[ab.key];
          const xp = career.skillXp[ab.key] ?? 0;
          const xpNeed = xpForNextLevel(lvl);
          const cap = skillCap(career, ab.key);
          const isMax = lvl >= cap;
          const isMasteryBranch = cap === MAX_ABILITY;
          const isFresh = freshSkill?.key === ab.key;
          const cost = isMax ? 0 : ab.costs[lvl - 1];
          const short = cost - career.skillPoints;
          const canBuy = !isMax && short <= 0;
          const isHovered = hoveredKey === ab.key;

          return (
            <li
              key={ab.key}
              onMouseEnter={() => setHoveredKey(ab.key)}
              onMouseLeave={() => setHoveredKey(null)}
              onFocus={() => setHoveredKey(ab.key)}
              onBlur={() => setHoveredKey(null)}
              className={cx(
                'rounded-xl border p-3.5 sm:p-4 transition-[border-color,background-color,box-shadow] duration-150',
                isHovered
                  ? 'bg-[#0f2c36] border-mid/65 shadow-[0_10px_24px_-12px_rgba(0,0,0,0.7)]'
                  : canBuy
                  ? 'bg-[#0a1e26] border-maillot/40'
                  : 'bg-[#0a1e26]/90 border-rule/55'
              )}
              style={{ borderLeftWidth: '4px', borderLeftColor: isMasteryBranch ? '#ffd21a' : ab.accentColor }}
            >
              <div className="flex flex-wrap sm:flex-nowrap items-start justify-between gap-3">
                <div className="min-w-0 flex-1 space-y-2.5">
                  {/* Branch Header */}
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span
                      className="w-9 h-9 rounded-lg shrink-0 inline-flex items-center justify-center border"
                      style={{
                        backgroundColor: `${ab.accentColor}22`,
                        borderColor: `${ab.accentColor}66`,
                        color: ab.accentColor,
                      }}
                    >
                      <Icon className="w-5 h-5" aria-hidden />
                    </span>
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-display text-lead font-bold leading-tight text-hi">{ab.name}</span>
                        <span className="rounded px-1.5 py-0.5 text-[12px] font-mono font-bold bg-raised text-hi tabular-nums">
                          LV {lvl}/{Math.max(cap, lvl)}
                        </span>
                        {isMasteryBranch && (
                          <span className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[11px] font-bold uppercase tracking-wide bg-maillot/20 border border-maillot/60 text-maillot">
                            <Star className="w-3 h-3 fill-current" aria-hidden /> Mastery · Lv 8
                          </span>
                        )}
                      </div>
                      <p className="text-[12.5px] text-mid leading-snug mt-0.5">{ab.perLevelBonus}</p>
                    </div>
                  </div>

                  {/* 8-Node Connected Skill Tree Track */}
                  <div
                    key={isFresh ? freshSkill!.seq : 'still'}
                    className="flex items-center gap-0.5 sm:gap-1 py-1 overflow-x-auto"
                    role="img"
                    aria-label={`${ab.name} level ${lvl} of ${Math.max(cap, lvl)}`}
                  >
                    {Array.from({ length: MAX_ABILITY }, (_, i) => {
                      const nodeNum = i + 1;
                      const unlocked = i < lvl;
                      const isNext = i === lvl && !isMax;
                      const isLockedMastery = i >= cap;
                      const isJustUnlocked = isFresh && i === lvl - 1;
                      const nodeColor = i >= OPEN_CAP ? '#ffd21a' : ab.accentColor;

                      return (
                        <React.Fragment key={i}>
                          {i === OPEN_CAP && (
                            <span
                              className="mx-0.5 sm:mx-1 shrink-0 inline-flex items-center justify-center text-maillot/80"
                              title="Pro Mastery tier (Lv 6–8): unlocked by your rider specialty"
                              aria-hidden
                            >
                              <Star className="w-3.5 h-3.5 fill-current" />
                            </span>
                          )}
                          {i > 0 && i !== OPEN_CAP && (
                            <span
                              className="h-1 flex-1 min-w-[6px] max-w-[18px] rounded-full"
                              style={{
                                backgroundColor: i < lvl ? nodeColor : 'rgba(47, 88, 102, 0.5)',
                                boxShadow: i < lvl ? `0 0 8px ${nodeColor}55` : undefined,
                              }}
                              aria-hidden
                            />
                          )}
                          <span
                            className={cx(
                              'w-6 h-6 sm:w-7 sm:h-7 rounded-full shrink-0 inline-flex items-center justify-center text-[11px] font-mono font-extrabold border transition-transform',
                              unlocked && 'text-[#081820] border-transparent',
                              isNext && canBuy && 'skill-node-ready border-2 border-maillot text-maillot bg-maillot/15',
                              isNext && !canBuy && 'border-2 border-mid/55 text-hi bg-raised/70',
                              !unlocked && !isNext && !isLockedMastery && 'border-rule/70 bg-road text-mid/70',
                              isLockedMastery && 'border-dashed border-rule/55 bg-road/50 text-mid/45',
                              isJustUnlocked && 'pip-new'
                            )}
                            style={
                              unlocked
                                ? {
                                    backgroundColor: nodeColor,
                                    boxShadow: `0 0 12px ${nodeColor}66`,
                                  }
                                : undefined
                            }
                          >
                            {isLockedMastery ? <Lock className="w-3 h-3" aria-hidden /> : nodeNum}
                          </span>
                        </React.Fragment>
                      );
                    })}
                  </div>

                  {/* Now -> Next Effects */}
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[13.5px]">
                    {lvl > 1 && (
                      <span className="text-mid">
                        Now: <span className="text-hi font-medium">{skillEffectText(ab.key, lvl, career.calibration.ftp)}</span>
                      </span>
                    )}
                    {lvl > 1 && !isMax && <span className="text-mid/60" aria-hidden>→</span>}
                    {!isMax && (
                      <span className={canBuy ? 'text-maillot font-semibold' : 'text-hi/90'}>
                        Next: {skillEffectText(ab.key, lvl + 1, career.calibration.ftp)}
                      </span>
                    )}
                  </div>

                  {/* Training XP Progress Bar */}
                  {!isMax && xp > 0 && (
                    <div className="space-y-1 pt-0.5">
                      <div className="flex items-center justify-between text-[12px] text-mid">
                        <span>Training XP toward free level</span>
                        <span className="font-mono font-semibold text-good tabular-nums">
                          {xp} / {xpNeed}
                        </span>
                      </div>
                      <div className="h-1.5 rounded-full bg-road overflow-hidden ring-1 ring-inset ring-rule/40">
                        <div
                          className="h-full rounded-full bg-good transition-[width] duration-300"
                          style={{ width: `${Math.min(100, Math.round((xp / Math.max(1, xpNeed)) * 100))}%` }}
                        />
                      </div>
                    </div>
                  )}
                </div>

                {/* Upgrade CTA */}
                <button
                  type="button"
                  onClick={() => onUpgradeAbility(ab.key)}
                  disabled={isMax || short > 0}
                  className={cx(
                    'btn shrink-0 min-w-[7.5rem] sm:min-w-[8.25rem] self-center sm:self-start !text-[15px]',
                    isMax || short > 0
                      ? 'btn-secondary'
                      : 'bg-maillot text-print border-2 border-maillot hover:bg-maillot-hot shadow-[0_6px_18px_-6px_rgba(255,210,26,0.5)]'
                  )}
                >
                  {isMax
                    ? lvl >= MAX_ABILITY
                      ? 'Complete'
                      : career.specialty
                      ? `Full at ${OPEN_CAP}`
                      : 'Needs a type'
                    : short > 0
                    ? `${short} SP short`
                    : `Raise · ${cost} SP`}
                </button>
              </div>
            </li>
          );
        })}
      </ul>
    </Panel>
  );
};
