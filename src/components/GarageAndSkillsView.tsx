import React, { useEffect, useMemo, useRef } from 'react';
import { AbilityKey, CareerState, EquipmentItem } from '../types/game';
import { ABILITY_META, EQUIPMENT_CATALOG, EQUIPMENT_SLOTS, getEquipmentById } from '../data/equipmentAndSkills';
import { getTeamById } from '../data/teamsAndRiders';
import { BikeSetup, presetOf } from '../engine/career';
import { REFERENCE_TEXT, referenceTimes, skillEffectText } from '../engine/courseInsight';
import { computeEquipmentStats } from '../engine/physiology';
import { GarageTurntableController } from '../renderer/RaceScene';
import { formatTime } from '../utils/format';
import { Check } from 'lucide-react';
import { cx, formatEuro, Page, Panel } from './ui';

interface GarageAndSkillsViewProps {
  career: CareerState;
  onBuy: (itemId: string) => void;
  onFit: (itemId: string, setup: BikeSetup) => void;
  onUpgradeAbility: (key: AbilityKey) => void;
  onSwitchPreset: (preset: 'aero' | 'climbing') => void;
}

/** Seconds won or lost, in words that do not depend on the colour. */
const Seconds: React.FC<{ label: string; delta: number }> = ({ label, delta }) => {
  const s = Math.round(delta);
  return (
    <span className="whitespace-nowrap">
      <span className="text-mid">{label} </span>
      <span className={cx('font-semibold', s < 0 ? 'text-good' : s > 0 ? 'text-warn' : '')}>
        {s === 0 ? 'no change' : `${Math.abs(s)} s ${s < 0 ? 'faster' : 'slower'}`}
      </span>
    </span>
  );
};

export const GarageAndSkillsView: React.FC<GarageAndSkillsViewProps> = ({ career, onBuy, onFit, onUpgradeAbility, onSwitchPreset }) => {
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

  const now = useMemo(
    () => referenceTimes(career.calibration, career.equipped, career.abilities),
    [career.calibration, career.equipped, career.abilities]
  );
  const gains = useMemo(() => {
    const out: Record<string, { flat: number; climb: number }> = {};
    for (const item of EQUIPMENT_CATALOG) {
      const t = referenceTimes(career.calibration, { ...career.equipped, [item.slot]: item.id }, career.abilities);
      out[item.id] = { flat: t.flatSec - now.flatSec, climb: t.climbSec - now.climbSec };
    }
    return out;
  }, [career.calibration, career.equipped, career.abilities, now]);

  // Most seconds for the money among the parts within reach
  const saved = (i: EquipmentItem) => -(gains[i.id].flat + gains[i.id].climb);
  const best = EQUIPMENT_CATALOG.filter((i) => !career.ownedEquipment.includes(i.id) && career.cash >= i.price && saved(i) > 1).sort(
    (a, b) => saved(b) / b.price - saved(a) / a.price
  )[0];

  return (
    <Page>
      <div className="grid grid-cols-1 lg:grid-cols-[1.25fr_1fr] gap-5 items-start">
        <section className="panel !p-0 overflow-hidden">
          <canvas ref={canvasRef} aria-label="Your bike and rider. Drag to turn." className="w-full h-[320px] cursor-grab active:cursor-grabbing block bg-raised" />
          <div className="px-6 py-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h1 className="font-display text-head font-extrabold">Your bike</h1>
              <div className="flex rounded-md border-2 border-rule overflow-hidden" role="group" aria-label="Bike setup">
                {(['aero', 'climbing'] as const).map((p) => (
                  <button
                    key={p}
                    type="button"
                    aria-pressed={career.activePreset === p}
                    onClick={() => onSwitchPreset(p)}
                    className={cx('min-h-11 px-4 font-semibold -outline-offset-4', career.activePreset === p ? 'bg-hi text-print' : 'text-mid hover:text-hi')}
                  >
                    {p === 'aero' ? 'Aero setup' : 'Climbing setup'}
                  </button>
                ))}
              </div>
            </div>
            <p className="text-meta text-mid mt-1">You keep two setups. A part you own can be on both.</p>
            <dl className="grid grid-cols-3 gap-4 mt-4">
              {[
                ['10 km flat', formatTime(now.flatSec)],
                ['5 km climb at 8%', formatTime(now.climbSec)],
                ['Bike weight', `${eqStats.bikeWeightKg.toFixed(1)} kg`],
              ].map(([k, v]) => (
                <div key={k}>
                  <dt className="text-meta text-mid">{k}</dt>
                  <dd className="font-display text-title font-bold">{v}</dd>
                </div>
              ))}
            </dl>
            <p className="text-meta text-mid mt-1">{REFERENCE_TEXT}</p>
            <ul className="mt-4 pt-4 border-t-2 border-raised grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-1.5">
              {EQUIPMENT_SLOTS.map(({ slot, label }) => (
                <li key={slot}>
                  <span className="text-meta text-mid block">{label}</span>
                  {getEquipmentById(career.equipped[slot]).name}
                </li>
              ))}
            </ul>
          </div>
        </section>

        <Panel title="Skills" aside={<><b className="text-hi">{career.skillPoints}</b> skill points to spend</>}>
          <ul className="divide-y-2 divide-raised -mt-1">
            {ABILITY_META.map((ab) => {
              const lvl = career.abilities[ab.key];
              const xp = career.skillXp[ab.key] ?? 0;
              const isMax = lvl >= 5;
              const cost = isMax ? 0 : ab.costs[lvl - 1];
              const short = cost - career.skillPoints;
              return (
                <li key={ab.key} className="py-3.5">
                  <div className="flex items-start justify-between gap-4">
                    <div>
                      <div className="font-semibold">
                        {ab.name} <span className="text-mid font-normal whitespace-nowrap">level {lvl} of 5</span>
                      </div>
                      {lvl > 1 && <p className="text-meta text-mid">Now: {skillEffectText(ab.key, lvl, career.calibration.ftp)}.</p>}
                      {!isMax && <p className="text-meta">Next: {skillEffectText(ab.key, lvl + 1, career.calibration.ftp)}.</p>}
                      {!isMax && xp > 0 && <p className="text-meta text-mid">Training has earned {xp} of 100 towards a free level.</p>}
                    </div>
                    <button
                      type="button"
                      onClick={() => onUpgradeAbility(ab.key)}
                      disabled={isMax || short > 0}
                      className="btn btn-secondary shrink-0 min-w-32"
                    >
                      {isMax ? 'Complete' : short > 0 ? `${short} short` : `Raise for ${cost}`}
                    </button>
                  </div>
                </li>
              );
            })}
          </ul>
        </Panel>
      </div>

      <section>
        <div className="flex flex-wrap items-baseline justify-between gap-x-8 gap-y-1 mb-4">
          <h2 className="font-display text-head font-extrabold">Parts</h2>
          <p className="text-lead">You have <b>{formatEuro(career.cash)}</b></p>
        </div>
        <p className="text-mid mb-4 max-w-[80ch]">
          {best
            ? `Most speed for your money right now: ${best.name} for ${formatEuro(best.price)}.`
            : 'Nothing new within reach improves this setup. Prize money comes from results and objectives.'}{' '}
          Seconds are compared with what is on the bike now.
        </p>
        <div className="grid grid-cols-1 xl:grid-cols-2 gap-5 items-start">
          {EQUIPMENT_SLOTS.map(({ slot, label }) => (
            <Panel key={slot} title={label}>
              <ul className="divide-y-2 divide-raised -mt-1">
                {EQUIPMENT_CATALOG.filter((e) => e.slot === slot).map((item) => {
                  const owned = career.ownedEquipment.includes(item.id);
                  const equipped = career.equipped[slot] === item.id;
                  const short = item.price - career.cash;
                  const g = gains[item.id];
                  return (
                    <li key={item.id} className="py-3.5 grid grid-cols-1 sm:grid-cols-[1fr_12rem] gap-x-5 gap-y-2 items-center">
                      <div>
                        <div className="font-semibold">
                          {item.name}
                          {best?.id === item.id && <span className="ml-3 text-meta rounded bg-hi text-print px-2 py-0.5 whitespace-nowrap">Best value</span>}
                        </div>
                        <p className="text-meta text-mid">{item.description}</p>
                        {!equipped && (
                          <p className="text-meta flex flex-wrap gap-x-5 mt-0.5">
                            <Seconds label="10 km flat" delta={g.flat} />
                            <Seconds label="5 km climb" delta={g.climb} />
                          </p>
                        )}
                      </div>
                      {owned ? (
                        <div className="grid grid-cols-2 gap-2" role="group" aria-label={`Setups with ${item.name}`}>
                          {(['aero', 'climbing'] as const).map((setup) => {
                            const isOn = presetOf(career, setup)[slot] === item.id;
                            const name = setup === 'aero' ? 'Aero' : 'Climb';
                            return (
                              <button
                                key={setup}
                                type="button"
                                aria-pressed={isOn}
                                aria-label={isOn ? `On the ${setup} setup` : `Fit to the ${setup} setup`}
                                onClick={() => !isOn && onFit(item.id, setup)}
                                className={cx('btn !px-1 !gap-1', isOn ? 'bg-raised border-2 border-good text-good cursor-default' : 'btn-secondary')}
                              >
                                {isOn ? <Check className="w-4 h-4" aria-hidden /> : null}
                                {isOn ? name : `Fit ${name.toLowerCase()}`}
                              </button>
                            );
                          })}
                        </div>
                      ) : (
                        <button type="button" className="btn btn-secondary flex-col !gap-0" disabled={short > 0} onClick={() => onBuy(item.id)}>
                          {short > 0 ? (
                            <>
                              <span>{formatEuro(item.price)}</span>
                              <span className="text-meta font-normal">{formatEuro(short)} short</span>
                            </>
                          ) : (
                            `Buy for ${formatEuro(item.price)}`
                          )}
                        </button>
                      )}
                    </li>
                  );
                })}
              </ul>
            </Panel>
          ))}
        </div>
      </section>
    </Page>
  );
};
