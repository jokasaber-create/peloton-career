import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AbilityKey, CareerState, EquipmentItem, RiderTypeId, SavingTarget } from '../types/game';
import { ABILITY_META, ALL_PAINTS, BIG_FIVE_PAINT, FRAME_PAINTS, LEGEND_PAINT, MAX_ABILITY, EQUIPMENT_CATALOG, EQUIPMENT_SLOTS, getEquipmentById } from '../data/equipmentAndSkills';
import { getTeamById } from '../data/teamsAndRiders';
import { BikeSetup, presetOf } from '../engine/career';
import { bestPart, frameColor, olderParts, partGains, xpForNextLevel } from '../engine/upgrades';
import { hasGoldCuffs } from '../engine/seasonGoals';
import { hasPerk, partPrice } from '../engine/teamPerks';
import { uiSound } from '../renderer/uiSound';
import { useTween } from './useTween';
import { REFERENCE_TEXT, referenceTimes, skillEffectText } from '../engine/courseInsight';
import { computeEquipmentStats } from '../engine/physiology';
import { RiderStudio } from '../renderer/RiderStudio';
import { formatTime } from '../utils/format';
import { Check } from 'lucide-react';
import { RiderTypePanel } from './RiderTypePanel';
import { OPEN_CAP, skillCap } from '../engine/riderType';
import { cx, formatEuro, Page, Panel } from './ui';

interface GarageAndSkillsViewProps {
  career: CareerState;
  /** A part to bring into view on arrival. */
  focusId?: string | null;
  onBuy: (itemId: string) => void;
  onFit: (itemId: string, setup: BikeSetup) => void;
  onUpgradeAbility: (key: AbilityKey) => void;
  onSwitchPreset: (preset: 'aero' | 'climbing') => void;
  onPaint: (id: string | null) => void;
  onSaveFor: (target: SavingTarget) => void;
  onChooseType: (type: RiderTypeId) => void;
  onRaiseSignature: () => void;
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

export const GarageAndSkillsView: React.FC<GarageAndSkillsViewProps> = ({ career, focusId, onBuy, onFit, onUpgradeAbility, onSwitchPreset, onPaint, onSaveFor, onChooseType, onRaiseSignature }) => {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const ctrlRef = useRef<RiderStudio | null>(null);
  const team = getTeamById(career.teamId);
  /** A part or paint under the pointer, shown on the bike before it is bought. */
  const [tryOn, setTryOn] = useState<{ item?: EquipmentItem; paint?: string | null } | null>(null);
  const [upgrade, setUpgrade] = useState<{ title: string; text: string; seq: number; skill?: AbilityKey } | null>(null);
  useEffect(() => {
    if (!focusId) return;
    // After the page itself has gone back to the top
    const t = setTimeout(() => document.getElementById(`part-${focusId}`)?.scrollIntoView({ block: 'center' }), 60);
    return () => clearTimeout(t);
  }, [focusId]);
  const eqStats = computeEquipmentStats(career.equipped);
  const look = computeEquipmentStats(tryOn?.item ? { ...career.equipped, [tryOn.item.slot]: tryOn.item.id } : career.equipped);
  const lookPaint = tryOn?.paint !== undefined ? tryOn.paint : tryOn?.item?.slot === 'frame' ? null : career.framePaint;
  const lookFrame = frameColor({ framePaint: lookPaint }, look.frameColorHex);

  useEffect(() => {
    if (!canvasRef.current) return;
    const ctrl = new RiderStudio(canvasRef.current, {
      kit: team.kit,
      label: team.shortName,
      frameColor: lookFrame,
      rimDepthMm: eqStats.rimDepthMm,
      helmetColor: eqStats.helmetColorHex,
      look: career.look,
      style: career.style,
      cuffs: hasGoldCuffs(career),
    });
    ctrlRef.current = ctrl;
    return () => {
      ctrl.dispose();
      ctrlRef.current = null;
    };
  }, [team.id]);

  useEffect(() => {
    ctrlRef.current?.updateVisuals(lookFrame, look.rimDepthMm, look.helmetColorHex);
  }, [lookFrame, look.rimDepthMm, look.helmetColorHex]);

  const now = useMemo(
    () => referenceTimes(career.calibration, career.equipped, career.abilities),
    [career.calibration, career.equipped, career.abilities]
  );
  const gains = useMemo(() => partGains(career), [career.calibration, career.equipped, career.abilities]);
  const best = bestPart(career, gains);
  const older = olderParts(career, gains);
  const [showOlder, setShowOlder] = useState(false);
  const flatShown = useTween(now.flatSec);
  const climbShown = useTween(now.climbSec);

  const buy = (item: EquipmentItem) => {
    const g = gains[item.id];
    const won = [
      Math.round(g.flat) < 0 && `${-Math.round(g.flat)} s faster over 10 km flat`,
      Math.round(g.climb) < 0 && `${-Math.round(g.climb)} s faster up a 5 km climb`,
    ].filter(Boolean);
    onBuy(item.id);
    setTryOn(null);
    setUpgrade({ title: `${item.name} is on the bike`, text: won.length > 0 ? `${won.join(', ')}.` : 'It is ready for your other setup too.', seq: Date.now() });
    uiSound.fit();
    ctrlRef.current?.showOff(item.slot);
    canvasRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  };

  const raise = (key: AbilityKey) => {
    onUpgradeAbility(key);
    setUpgrade({ title: '', text: '', seq: Date.now(), skill: key });
    uiSound.unlock();
  };

  const paint = (id: string | null) => {
    const isNew = id !== null && !career.ownedPaints.includes(id);
    onPaint(id);
    setTryOn(null);
    if (!isNew) return;
    setUpgrade({ title: `${FRAME_PAINTS.find((p) => p.id === id)!.name} it is`, text: 'You race in this colour from now on.', seq: Date.now() });
    uiSound.fit();
    ctrlRef.current?.showOff('frame');
  };

  return (
    <Page>
      <div className="grid grid-cols-1 lg:grid-cols-[1.25fr_1fr] gap-5 items-start">
        <section className="panel !p-0 overflow-hidden relative">
          {tryOn && (
            <p className="absolute left-5 top-4 rounded bg-hi text-print font-semibold px-3 py-1 z-10">
              Trying on: {tryOn.item?.name ?? ALL_PAINTS.find((p) => p.id === tryOn.paint)?.name ?? 'Standard finish'}
            </p>
          )}
          {upgrade && !upgrade.skill && !tryOn && (
            <div key={upgrade.seq} className="absolute left-5 top-4 rounded bg-maillot text-print px-4 py-2.5 z-10 reveal" role="status">
              <div className="font-display text-title font-extrabold">{upgrade.title}</div>
              <div className="font-semibold">{upgrade.text}</div>
            </div>
          )}
          <canvas ref={canvasRef} aria-label="Your bike and rider. Drag to turn." className="w-full h-[380px] cursor-grab active:cursor-grabbing block bg-raised" />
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
                ['10 km flat', formatTime(flatShown)],
                ['5 km climb at 8%', formatTime(climbShown)],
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
            <div className="mt-4 pt-4 border-t-2 border-raised">
              <h2 className="font-semibold">Frame paint <span className="text-mid font-normal">for looks only</span></h2>
              <div className="flex flex-wrap items-start gap-2 mt-2" onMouseLeave={() => setTryOn(null)}>
                {[{ id: null, name: 'Standard finish', hex: eqStats.frameColorHex, price: 0 }, ...FRAME_PAINTS, ...[BIG_FIVE_PAINT, LEGEND_PAINT].filter((p) => career.ownedPaints.includes(p.id))].map((p) => {
                  const owned = p.id === null || career.ownedPaints.includes(p.id);
                  const isOn = career.framePaint === p.id;
                  const isShort = !owned && career.cash < p.price;
                  const isTarget = p.id !== null && career.savingFor?.id === p.id;
                  return (
                    <div key={p.id ?? 'standard'} className="w-20">
                    <button
                      type="button"
                      aria-pressed={isOn}
                      aria-label={`${p.name}${owned ? '' : `, ${formatEuro(p.price)}`}`}
                      aria-disabled={isShort}
                      onMouseEnter={() => setTryOn({ paint: p.id })}
                      onFocus={() => setTryOn({ paint: p.id })}
                      onBlur={() => setTryOn(null)}
                      onClick={() => !isShort && paint(p.id)}
                      className={cx('w-full rounded-md border-2 p-1.5 text-center', isOn ? 'border-hi' : 'border-raised hover:border-mid', isShort && 'cursor-not-allowed')}
                    >
                      <span className="block h-7 rounded-sm" style={{ background: `linear-gradient(135deg, ${p.hex} 55%, color-mix(in srgb, ${p.hex} 65%, white) 56% 68%, ${p.hex} 69%)` }} />
                      <span className={cx('block text-meta mt-1', isOn ? 'text-good' : isShort ? 'text-mid' : '')}>{isOn ? 'On' : owned ? 'Owned' : formatEuro(p.price)}</span>
                    </button>
                    {isShort && (
                      <button type="button" aria-pressed={isTarget} aria-label={`Save for ${p.name}`} onClick={() => onSaveFor({ kind: 'paint', id: p.id! })}
                        className={cx('w-full min-h-8 text-meta underline-offset-4', isTarget ? 'text-maillot font-semibold' : 'text-mid underline hover:text-hi')}>
                        {isTarget ? 'Saving' : 'Save for'}
                      </button>
                    )}
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        </section>

        <Panel title="Skills" aside={<><b className="text-hi">{career.skillPoints}</b> skill points to spend</>}>
          <RiderTypePanel
            career={career}
            onChoose={(type) => { onChooseType(type); uiSound.unlock(); }}
            onRaiseSignature={() => { onRaiseSignature(); uiSound.unlock(); }}
          />
          <ul className="divide-y-2 divide-raised -mt-1">
            {ABILITY_META.map((ab) => {
              const lvl = career.abilities[ab.key];
              const xp = career.skillXp[ab.key] ?? 0;
              const cap = skillCap(career, ab.key);
              const isMax = lvl >= cap;
              const isFresh = upgrade?.skill === ab.key;
              const cost = isMax ? 0 : ab.costs[lvl - 1];
              const short = cost - career.skillPoints;
              return (
                <li key={ab.key} className="py-3.5">
                  <div className="flex items-start justify-between gap-4">
                    <div>
                      <div className="font-semibold">
                        {ab.name} <span className="text-mid font-normal whitespace-nowrap">level {lvl}</span>
                      </div>
                      <div key={isFresh ? upgrade!.seq : 'still'} className="flex gap-1 my-1.5" role="img" aria-label={`Level ${lvl} of ${Math.max(cap, lvl)}`}>
                        {Array.from({ length: MAX_ABILITY }, (_, i) => (
                          <span key={i} className={cx('h-3 w-3.5 sm:w-8 rounded-sm -skew-x-12', i < lvl ? 'bg-maillot' : i < cap ? 'bg-road' : 'border-2 border-dashed border-raised', isFresh && i === lvl - 1 && 'pip-new')} />
                        ))}
                      </div>
                      {lvl > 1 && <p className="text-meta text-mid">Now: {skillEffectText(ab.key, lvl, career.calibration.ftp)}.</p>}
                      {!isMax && <p className="text-meta">Next: {skillEffectText(ab.key, lvl + 1, career.calibration.ftp)}.</p>}
                      {!isMax && xp > 0 && <p className="text-meta text-mid">Training has earned {xp} of {xpForNextLevel(lvl)} towards a free level.</p>}
                    </div>
                    <button
                      type="button"
                      onClick={() => raise(ab.key)}
                      disabled={isMax || short > 0}
                      className={cx('btn shrink-0 min-w-28 sm:min-w-32', isMax || short > 0 ? 'btn-secondary' : 'bg-hi text-print hover:bg-maillot')}
                    >
                      {isMax ? (lvl >= MAX_ABILITY ? 'Complete' : career.specialty ? `Full at ${OPEN_CAP}` : 'Needs a type') : short > 0 ? `${short} SP short` : `Raise · ${cost} SP`}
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
            ? `Most speed for your money right now: ${best.name} for ${formatEuro(partPrice(career, best))}.`
            : 'Nothing new within reach improves this setup. Prize money comes from results and objectives.'}{' '}
          Seconds are compared with what is on the bike now.
          {hasPerk(career, 'workshop') && <span className="text-hi font-semibold"> Your team’s workshop takes 20% off every part.</span>}
        </p>
        {older.length > 0 && (
          <button type="button" className="btn btn-secondary mb-4" aria-expanded={showOlder} onClick={() => setShowOlder((v) => !v)}>
            {showOlder ? 'Hide' : 'Show'} {older.length} older {older.length === 1 ? 'part' : 'parts'}
          </button>
        )}
        <div className="grid grid-cols-1 xl:grid-cols-2 gap-5 items-start">
          {EQUIPMENT_SLOTS.map(({ slot, label }) => (
            <Panel key={slot} title={label}>
              <ul className="divide-y-2 divide-raised -mt-1">
                {EQUIPMENT_CATALOG.filter((e) => e.slot === slot && (showOlder || !older.includes(e.id))).map((item) => {
                  const owned = career.ownedEquipment.includes(item.id);
                  const equipped = career.equipped[slot] === item.id;
                  const price = partPrice(career, item);
                  const short = price - career.cash;
                  const g = gains[item.id];
                  return (
                    <li key={item.id} id={`part-${item.id}`} onMouseEnter={() => !equipped && setTryOn({ item })} onMouseLeave={() => setTryOn(null)} className="py-3.5 grid grid-cols-1 sm:grid-cols-[1fr_12rem] gap-x-5 gap-y-2 items-center">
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
                        <div>
                        <button type="button" className="btn btn-secondary flex-col !gap-0 w-full" disabled={short > 0} onClick={() => buy(item)}>
                          {short > 0 ? (
                            <>
                              <span>{formatEuro(price)}</span>
                              <span className="text-meta font-normal">{formatEuro(short)} short</span>
                            </>
                          ) : (
                            `Buy for ${formatEuro(price)}`
                          )}
                        </button>
                        <button type="button" aria-pressed={career.savingFor?.id === item.id} aria-label={`Save for ${item.name}`} onClick={() => onSaveFor({ kind: 'part', id: item.id })}
                          className={cx('w-full min-h-9 text-meta underline-offset-4', career.savingFor?.id === item.id ? 'text-maillot font-semibold' : 'text-mid underline hover:text-hi')}>
                          {career.savingFor?.id === item.id ? 'Saving for this' : 'Save for this'}
                        </button>
                        </div>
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
