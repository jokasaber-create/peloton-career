import React, { useEffect, useRef } from 'react';
import { Check, ShoppingBag, Sparkles, Wrench } from 'lucide-react';
import { AbilityKey, CareerState } from '../types/game';
import { ABILITY_META, EQUIPMENT_CATALOG, EQUIPMENT_SLOTS } from '../data/equipmentAndSkills';
import { getTeamById } from '../data/teamsAndRiders';
import { computeEquipmentStats } from '../engine/physiology';
import { GarageTurntableController } from '../renderer/RaceScene';

interface GarageAndSkillsViewProps {
  career: CareerState;
  onBuyOrEquip: (itemId: string) => void;
  onUpgradeAbility: (key: AbilityKey) => void;
}

export const GarageAndSkillsView: React.FC<GarageAndSkillsViewProps> = ({
  career,
  onBuyOrEquip,
  onUpgradeAbility,
}) => {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const ctrlRef = useRef<GarageTurntableController | null>(null);
  const team = getTeamById(career.teamId);
  const eqStats = computeEquipmentStats(career.equipped);

  useEffect(() => {
    if (!canvasRef.current) return;
    const ctrl = new GarageTurntableController(
      canvasRef.current,
      team.kit.primary,
      team.kit.secondary,
      team.kit.accent,
      eqStats.frameColorHex,
      eqStats.rimDepthMm,
      eqStats.helmetColorHex
    );
    ctrlRef.current = ctrl;
    return () => {
      ctrl.dispose();
      ctrlRef.current = null;
    };
  }, [team.id]);

  useEffect(() => {
    ctrlRef.current?.updateVisuals(eqStats.frameColorHex, eqStats.rimDepthMm, eqStats.helmetColorHex);
  }, [eqStats.frameColorHex, eqStats.rimDepthMm, eqStats.helmetColorHex]);

  return (
    <div className="max-w-[1440px] mx-auto px-4 sm:px-6 py-6 space-y-6">
      {/* 3D Garage Showcase + Current Stats */}
      <div className="grid grid-cols-1 lg:grid-cols-5 gap-6">
        <div className="lg:col-span-3 rounded-2xl bg-gradient-to-b from-[#131d2e] to-[#0a0f18] border border-slate-800 relative overflow-hidden">
          <div className="absolute top-3 left-5 z-10 pointer-events-none">
            <div className="text-[10px] font-bold uppercase tracking-wider text-yellow-400">
              3D Team Garage · Drag to Rotate
            </div>
            <h1 className="font-display text-2xl font-extrabold text-white tracking-wide leading-tight">
              {career.riderName.toUpperCase()} — {team.shortName.toUpperCase()}
            </h1>
          </div>
          <canvas ref={canvasRef} className="w-full h-[380px] cursor-grab active:cursor-grabbing block" />
          <div className="grid grid-cols-3 border-t border-slate-800/80 bg-slate-950/70 px-5 py-3 text-center tabular-nums text-xs">
            <div>
              <span className="text-slate-500 block">Bike Weight</span>
              <span className="font-mono text-base font-bold text-white">{eqStats.bikeWeightKg} kg</span>
            </div>
            <div>
              <span className="text-slate-500 block">Aero Delta</span>
              <span className="font-mono text-base font-bold text-sky-400">
                {(eqStats.totalCdaDelta * 1000).toFixed(0)} mm² CdA
              </span>
            </div>
            <div>
              <span className="text-slate-500 block">Rolling Crr</span>
              <span className="font-mono text-base font-bold text-emerald-400">{eqStats.crr.toFixed(4)}</span>
            </div>
          </div>
        </div>

        {/* 5-Track Rider Ability Upgrades */}
        <div className="lg:col-span-2 rounded-2xl bg-[#0e1522] border border-slate-800 p-5 flex flex-col gap-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Sparkles className="w-5 h-5 text-sky-400" />
              <h2 className="font-display text-2xl font-bold text-white">RIDER ABILITIES</h2>
            </div>
            <span className="px-2.5 py-1 rounded-full bg-sky-500/20 text-sky-300 font-mono text-xs font-bold">
              {career.skillPoints} SP Available
            </span>
          </div>

          <div className="space-y-2.5 flex-1">
            {ABILITY_META.map((ab) => {
              const lvl = career.abilities[ab.key];
              const xp = career.skillXp[ab.key] ?? 0;
              const isMax = lvl >= 5;
              const cost = isMax ? 0 : ab.costs[lvl - 1];
              const canBuy = !isMax && career.skillPoints >= cost;
              return (
                <div key={ab.key} className="p-3 rounded-xl bg-slate-950 border border-slate-800 space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <div className="text-sm font-semibold text-white">{ab.name}</div>
                      <div className="text-[11px] text-slate-400">{ab.perLevelBonus}</div>
                    </div>
                    <button
                      onClick={() => onUpgradeAbility(ab.key)}
                      disabled={!canBuy}
                      className={`px-3 py-1.5 rounded-lg text-xs font-mono font-bold transition-colors shrink-0 ${
                        isMax
                          ? 'bg-emerald-500/20 text-emerald-300 cursor-default'
                          : canBuy
                          ? 'bg-sky-500 hover:bg-sky-400 text-slate-950'
                          : 'bg-slate-800 text-slate-500 cursor-not-allowed'
                      }`}
                    >
                      {isMax ? 'MAX' : `LVL ${lvl + 1} (${cost} SP)`}
                    </button>
                  </div>
                  <div className="flex items-center gap-1">
                    {[1, 2, 3, 4, 5].map((pip) => (
                      <div
                        key={pip}
                        className="h-1.5 flex-1 rounded-full"
                        style={{
                          backgroundColor: pip <= lvl ? ab.accentColor : 'rgba(30, 41, 59, 0.9)',
                        }}
                      />
                    ))}
                  </div>
                  {!isMax && xp > 0 && (
                    <div className="text-[10px] text-slate-500">Workout XP progress: {xp}/100</div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* Equipment Shop */}
      <section className="space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="font-display text-3xl font-bold text-white flex items-center gap-2">
            <Wrench className="w-5 h-5 text-yellow-400" /> EQUIPMENT & MARGINAL GAINS
          </h2>
          <div className="px-3.5 py-1.5 rounded-xl bg-emerald-500/15 border border-emerald-500/30 text-emerald-300 font-mono text-sm font-bold">
            Budget: €{career.cash.toLocaleString()}
          </div>
        </div>

        <div className="space-y-5">
          {EQUIPMENT_SLOTS.map(({ slot, label }) => {
            const items = EQUIPMENT_CATALOG.filter((e) => e.slot === slot);
            return (
              <div key={slot} className="space-y-2">
                <h3 className="text-xs font-bold uppercase tracking-wider text-slate-400">{label}</h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                  {items.map((item) => {
                    const owned = career.ownedEquipment.includes(item.id);
                    const equipped = career.equipped[slot] === item.id;
                    const canAfford = career.cash >= item.price;

                    return (
                      <div
                        key={item.id}
                        className={`rounded-xl border p-4 flex flex-col gap-2.5 transition-all ${
                          equipped
                            ? 'bg-slate-900 border-yellow-400/70'
                            : 'bg-[#0e1522] border-slate-800 hover:border-slate-700'
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <div className="text-[10px] uppercase font-semibold text-slate-500">
                              {item.brand} · Tier {item.tier}
                            </div>
                            <div className="text-sm font-bold text-white">{item.name}</div>
                          </div>
                          {item.colorHex && (
                            <span
                              className="w-5 h-5 rounded-full border border-white/20 shrink-0"
                              style={{ backgroundColor: item.colorHex }}
                            />
                          )}
                        </div>
                        <p className="text-[11px] text-slate-400 leading-snug">{item.description}</p>
                        <div className="flex flex-wrap gap-2 text-[10px] font-mono text-slate-300">
                          <span className="px-1.5 py-0.5 rounded bg-slate-950">{item.weightKg >= 0 ? `${item.weightKg}kg` : `${item.weightKg}kg`}</span>
                          {item.cdaDelta !== 0 && (
                            <span className="px-1.5 py-0.5 rounded bg-slate-950 text-sky-400">
                              {Math.round(item.cdaDelta * 1000)} mm²
                            </span>
                          )}
                          {item.rimDepthMm && (
                            <span className="px-1.5 py-0.5 rounded bg-slate-950 text-amber-300">
                              {item.rimDepthMm}mm
                            </span>
                          )}
                        </div>
                        <button
                          onClick={() => onBuyOrEquip(item.id)}
                          disabled={!owned && !canAfford}
                          className={`mt-auto w-full py-2 rounded-lg text-xs font-bold flex items-center justify-center gap-1.5 transition-colors ${
                            equipped
                              ? 'bg-yellow-400/20 text-yellow-300 border border-yellow-400/40'
                              : owned
                              ? 'bg-slate-800 hover:bg-slate-700 text-white'
                              : canAfford
                              ? 'bg-emerald-500 hover:bg-emerald-400 text-slate-950'
                              : 'bg-slate-900 text-slate-600 cursor-not-allowed'
                          }`}
                        >
                          {equipped ? (
                            <>
                              <Check className="w-3.5 h-3.5" /> Equipped
                            </>
                          ) : owned ? (
                            'Equip'
                          ) : (
                            <>
                              <ShoppingBag className="w-3.5 h-3.5" /> Buy €{item.price.toLocaleString()}
                            </>
                          )}
                        </button>
                      </div>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
};
