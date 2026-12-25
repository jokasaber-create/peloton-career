import React, { useMemo, useState } from 'react';
import { ArrowRight, Sparkles } from 'lucide-react';
import { AbilityKey, CareerState, RiderTypeId } from '../types/game';
import { ABILITY_META } from '../data/equipmentAndSkills';
import { referenceTimes } from '../engine/courseInsight';
import { uiSound } from '../renderer/uiSound';
import { formatTime } from '../utils/format';
import { SkillTreePanel } from './SkillTreePanel';
import { formatEuro, Page } from './ui';

interface SkillsViewProps {
  career: CareerState;
  onUpgradeAbility: (key: AbilityKey) => void;
  onChooseType: (type: RiderTypeId) => void;
  onRaiseSignature: () => void;
  onOpenGarage: () => void;
}

/** Dedicated Skill Lab page with summary metrics and the full interactive Skill Tree. */
export const SkillsView: React.FC<SkillsViewProps> = ({
  career,
  onUpgradeAbility,
  onChooseType,
  onRaiseSignature,
  onOpenGarage,
}) => {
  const [freshSkill, setFreshSkill] = useState<{ key: AbilityKey; seq: number } | null>(null);
  const [banner, setBanner] = useState<string | null>(null);

  const now = useMemo(
    () => referenceTimes(career.calibration, career.equipped, career.abilities),
    [career.calibration, career.equipped, career.abilities]
  );
  const wkg = (career.calibration.ftp / Math.max(1, career.calibration.weightKg)).toFixed(2);

  const raise = (key: AbilityKey) => {
    const meta = ABILITY_META.find((a) => a.key === key);
    const nextLvl = career.abilities[key] + 1;
    onUpgradeAbility(key);
    setFreshSkill({ key, seq: Date.now() });
    setBanner(meta ? `${meta.name} upgraded to level ${nextLvl}.` : 'Skill upgraded.');
    uiSound.skillPoint(Math.min(6, nextLvl - 1));
    uiSound.unlock();
  };

  return (
    <Page>
      <section className="panel !p-5 flex flex-wrap items-center justify-between gap-4">
        <div className="min-w-0">
          <div className="inline-flex items-center gap-1.5 text-[12px] font-bold uppercase tracking-wider text-maillot mb-1">
            <Sparkles className="w-3.5 h-3.5" aria-hidden />
            <span>Skill Lab</span>
          </div>
          <h1 className="font-display text-head font-extrabold leading-tight">
            {career.riderName}
          </h1>
          <p className="text-meta text-mid mt-0.5 tabular-nums">
            FTP {career.calibration.ftp} W · {wkg} W/kg · 10 km flat {formatTime(now.flatSec)} · 5 km climb {formatTime(now.climbSec)}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3 shrink-0">
          <div className="rounded-xl bg-[#0a1d24] border border-maillot/45 px-4 py-2 text-right">
            <div className="text-[11px] font-semibold uppercase tracking-wider text-mid">Available</div>
            <div className="font-display text-title font-extrabold text-maillot leading-none tabular-nums">
              {career.skillPoints} SP
            </div>
          </div>
          <button type="button" onClick={onOpenGarage} className="btn btn-secondary !min-h-12 !px-4 text-meta">
            <span>Bike Garage ({formatEuro(career.cash)})</span>
            <ArrowRight className="w-4 h-4" aria-hidden />
          </button>
        </div>
      </section>

      {banner && (
        <div className="rounded-xl bg-good/15 border border-good/60 px-4 py-2.5 text-good font-semibold" role="status">
          {banner}
        </div>
      )}

      <SkillTreePanel
        career={career}
        freshSkill={freshSkill}
        onUpgradeAbility={raise}
        onChooseType={(type) => {
          onChooseType(type);
          uiSound.skillPoint(4);
          uiSound.unlock();
        }}
        onRaiseSignature={() => {
          onRaiseSignature();
          uiSound.skillPoint(6);
          uiSound.unlock();
        }}
      />
    </Page>
  );
};
