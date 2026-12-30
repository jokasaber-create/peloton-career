import React, { useMemo, useState } from 'react';
import { Flame, Gauge, Lock, Mountain, Star, Wind, Zap } from 'lucide-react';
import { AbilityKey, CareerState, RiderTypeId } from '../types/game';
import { ABILITY_META, MAX_ABILITY } from '../data/equipmentAndSkills';
import { canChooseType, LEVELS_IN_REACH, OPEN_CAP, SIGNATURE_BONUS, skillCap, typeDef } from '../engine/riderType';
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

/** 5-axis SVG Rider Radar with +1 ghost preview polygon on hover. */
const SkillRadarChart: React.FC<{
  career: CareerState;
  hoveredKey: AbilityKey | null;
  onHover: (key: AbilityKey | null) => void;
}> = ({ career, hoveredKey, onHover }) => {
  const cxPt = 170;
  const cyPt = 120;
  const radius = 74;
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

  const canGhostPreview = hoveredKey !== null && career.abilities[hoveredKey] < skillCap(career, hoveredKey);

  return (
    <svg
      viewBox="0 0 340 240"
      className="w-full max-w-[340px] h-auto block mx-auto select-none"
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

      {/* +1 Ghost Preview Polygon when hovering an upgradable branch */}
      {canGhostPreview && hoveredKey && (
        <polygon
          points={polyPoints((i) => {
            const key = axes[i].key;
            return career.abilities[key] + (key === hoveredKey ? 1 : 0);
          })}
          fill="rgba(255, 210, 26, 0.12)"
          stroke="#ffd21a"
          strokeWidth="1.8"
          strokeDasharray="4 3"
          strokeLinejoin="round"
        />
      )}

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
        const lbl = pointAt(i, MAX_ABILITY + 2.35);
        const active = hoveredKey === ab.key;
        const cap = skillCap(career, ab.key);
        const isMastery = cap === MAX_ABILITY;
        const anchor = Math.cos(lbl.angle) > 0.28 ? 'start' : Math.cos(lbl.angle) < -0.28 ? 'end' : 'middle';
        const dx = anchor === 'start' ? -2 : anchor === 'end' ? 2 : 0;
        const dy = Math.sin(lbl.angle) < -0.5 ? -4 : Math.sin(lbl.angle) > 0.5 ? 6 : 2;
        return (
          <g
            key={ab.key}
            onMouseEnter={() => onHover(ab.key)}
            onMouseLeave={() => onHover(null)}
            className="cursor-default"
          >
            {active && (
              <circle cx={pt.x} cy={pt.y} r="10" fill={ab.accentColor} opacity="0.28" />
            )}
            <circle
              cx={pt.x}
              cy={pt.y}
              r={active ? 5.5 : 4.2}
              fill={ab.accentColor}
              stroke="#081820"
              strokeWidth="1.5"
            />
            <text
              x={lbl.x + dx}
              y={lbl.y + dy}
              textAnchor={anchor}
              fill={active ? '#f2f7f5' : '#b7cdd1'}
              fontSize="13.5"
              fontWeight={active || isMastery ? '700' : '600'}
              fontFamily="var(--font-menu)"
            >
              {RADAR_SHORT[ab.key]}
            </text>
            <text
              x={lbl.x + dx}
              y={lbl.y + dy + 15}
              textAnchor={anchor}
              fill={isMastery ? '#ffd21a' : ab.accentColor}
              fontSize="13"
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
  const maxTotal = LEVELS_IN_REACH;
  /** Short of the cheapest next level; 0 when one can be bought, or none is left. */
  const nextCosts = ABILITY_META.filter((ab) => career.abilities[ab.key] < skillCap(career, ab.key)).map((ab) => ab.costs[career.abilities[ab.key] - 1]);
  const savingFor = nextCosts.length > 0 ? Math.max(0, Math.min(...nextCosts) - career.skillPoints) : 0;
  const canPickType = canChooseType(career);
  const activeType = career.specialty ? typeDef(career.specialty.type) : null;
  const sigPct = career.specialty ? Math.round(SIGNATURE_BONUS[career.specialty.signature] * 100) : 0;

  return (
    <div className="grid grid-cols-1 xl:grid-cols-[24rem_1fr] gap-5 items-start">
      {/* Left sticky Radar & Specialization Column */}
      <div className="xl:sticky xl:top-20 space-y-4">
        <Panel title="Skill radar">
          <SkillRadarChart career={career} hoveredKey={hoveredKey} onHover={setHoveredKey} />

          <dl className="grid grid-cols-3 gap-2 mt-3">
            <div className="rounded-lg bg-well border border-maillot/45 px-2.5 py-2 text-center">
              <dt className="text-[13px] text-mid">Skill points</dt>
              <dd className="font-display text-title font-extrabold text-maillot leading-tight tabular-nums">{career.skillPoints}</dd>
            </div>
            <div className="rounded-lg bg-well border border-rule/50 px-2.5 py-2 text-center">
              <dt className="text-[13px] text-mid">Levels</dt>
              <dd className="font-display text-title font-bold text-hi leading-tight tabular-nums">{totalLevels}/{maxTotal}</dd>
            </div>
            <div className="rounded-lg bg-well border border-rule/50 px-2.5 py-2 text-center min-w-0" title={activeType ? `${activeType.name} (+${sigPct}%)` : canPickType ? 'Pick a type below' : 'Opens after Season 1'}>
              <dt className="text-[13px] text-mid">Type</dt>
              <dd className="font-display text-[17px] font-bold text-hi leading-snug truncate mt-0.5">
                {activeType ? activeType.name : canPickType ? 'Choose now' : 'After S1'}
              </dd>
            </div>
          </dl>

          {savingFor > 0 && (
            <p className="text-[13.5px] text-hi leading-snug mt-3">
              {savingFor} more {savingFor === 1 ? 'point' : 'points'} for the next level. Points add up, so nothing is lost by saving.
            </p>
          )}
          <p className="text-[13.5px] text-mid leading-snug mt-3">
            Every skill goes to level {OPEN_CAP}. {activeType || canPickType ? `The two of your rider type go to ${MAX_ABILITY}.` : `After season 1 you pick a rider type, and its two skills go to ${MAX_ABILITY}.`}
          </p>
        </Panel>

        <RiderTypePanel
          career={career}
          onChoose={onChooseType}
          onRaiseSignature={onRaiseSignature}
        />
      </div>

      {/* Right Column: 5 Connected Skill Branches */}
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
                'rounded-xl border p-4 transition-[border-color,background-color,box-shadow] duration-150',
                isFresh && 'flash-buy',
                isHovered
                  ? 'bg-card-hover border-mid/65 shadow-[0_10px_24px_-12px_rgba(0,0,0,0.7)]'
                  : canBuy
                    ? 'bg-card border-maillot/45'
                    : 'bg-card/90 border-rule/55'
              )}
              style={{ borderLeftWidth: '4px', borderLeftColor: isMasteryBranch ? '#ffd21a' : ab.accentColor }}
            >
              <div className="flex flex-wrap sm:flex-nowrap items-start justify-between gap-4">
                <div className="min-w-0 flex-1 space-y-2.5">
                  {/* Branch Header */}
                  <div className="flex items-center gap-3 min-w-0">
                    <span
                      className="w-10 h-10 rounded-lg shrink-0 inline-flex items-center justify-center border"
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
                        <span className="font-display text-title font-bold leading-tight text-hi">{ab.name}</span>
                        <span className="rounded px-2 py-0.5 text-[13.5px] font-mono font-bold bg-raised text-hi tabular-nums">
                          LV {lvl}/{Math.max(cap, lvl)}
                        </span>
                        {isMasteryBranch && (
                          <span className="inline-flex items-center gap-1 rounded px-2 py-0.5 text-[13px] font-bold uppercase tracking-wide bg-maillot/20 border border-maillot/60 text-maillot">
                            <Star className="w-3.5 h-3.5 fill-current" aria-hidden /> Mastery · Lv 8
                          </span>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* 8-Node Connected Skill Tree Track */}
                  <div
                    key={isFresh ? freshSkill!.seq : 'still'}
                    className="flex items-center gap-1 py-1 overflow-x-auto"
                    role="group"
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
                              className="mx-1 shrink-0 inline-flex items-center justify-center text-maillot/85"
                              title="Pro Mastery tier (Lv 6–8): unlocked by your rider specialty"
                              aria-hidden
                            >
                              <Star className="w-4 h-4 fill-current" />
                            </span>
                          )}
                          {i > 0 && i !== OPEN_CAP && (
                            <span
                              className="h-1 flex-1 min-w-[6px] max-w-[20px] rounded-full"
                              style={{
                                backgroundColor: i < lvl ? nodeColor : 'rgba(47, 88, 102, 0.5)',
                                boxShadow: i < lvl ? `0 0 8px ${nodeColor}55` : undefined,
                              }}
                              aria-hidden
                            />
                          )}
                          {isNext && canBuy ? (
                            <button
                              type="button"
                              onClick={() => onUpgradeAbility(ab.key)}
                              aria-label={`Upgrade ${ab.name} to level ${nodeNum} for ${cost} SP`}
                              title={`Upgrade to level ${nodeNum} (${cost} SP)`}
                              className="w-8 h-8 rounded-full shrink-0 inline-flex items-center justify-center text-[13px] font-mono font-extrabold border-2 border-maillot text-maillot bg-maillot/15 hover:bg-maillot hover:text-print skill-node-ready cursor-pointer transition-colors"
                            >
                              {nodeNum}
                            </button>
                          ) : (
                            <span
                              className={cx(
                                'w-7 h-7 sm:w-8 sm:h-8 rounded-full shrink-0 inline-flex items-center justify-center text-[13px] font-mono font-extrabold border transition-transform',
                                unlocked && 'text-print border-transparent',
                                isNext && !canBuy && 'border-2 border-mid/55 text-hi bg-raised/70',
                                !unlocked && !isNext && !isLockedMastery && 'border-rule/70 bg-well text-mid/70',
                                isLockedMastery && 'border-dashed border-rule/55 bg-well/50 text-mid/45',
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
                              {isLockedMastery ? <Lock className="w-3.5 h-3.5" aria-hidden /> : nodeNum}
                            </span>
                          )}
                        </React.Fragment>
                      );
                    })}
                  </div>

                  {/* Now -> Next Effects */}
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[14.5px]">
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
                      <div className="flex items-center justify-between text-[13.5px] text-mid">
                        <span>Training XP toward free level</span>
                        <span className="font-mono font-semibold text-good tabular-nums">
                          {xp} / {xpNeed}
                        </span>
                      </div>
                      <div className="h-2 rounded-full bg-well overflow-hidden ring-1 ring-inset ring-rule/40">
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
                    'btn btn-md shrink-0 min-w-[8.25rem] self-center sm:self-start',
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
                      ? `${cost} SP, ${short} short`
                      : `Raise · ${cost} SP`}
                </button>
              </div>
            </li>
          );
        })}
      </ul>
    </div>
  );
};
