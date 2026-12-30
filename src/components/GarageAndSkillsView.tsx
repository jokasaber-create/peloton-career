import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AbilityKey, CareerState, EquipmentItem, EquipmentSlot, RiderTypeId, SavingTarget } from '../types/game';
import { OWN_PAINT } from '../engine/club';
import { ALL_PAINTS, FRAME_PAINTS, PRIZE_PAINTS, EQUIPMENT_CATALOG, EQUIPMENT_SLOTS, getEquipmentById } from '../data/equipmentAndSkills';
import { getTeamById } from '../data/teamsAndRiders';
import { BikeSetup, presetOf } from '../engine/career';
import { bestPart, frameColor, olderParts, partGains } from '../engine/upgrades';
import { hasGoldCuffs } from '../engine/seasonGoals';
import { hasPerk, partPrice } from '../engine/teamPerks';
import { uiSound } from '../renderer/uiSound';
import { useTween } from './useTween';
import { REFERENCE_TEXT, referenceTimes } from '../engine/courseInsight';
import { computeEquipmentStats } from '../engine/physiology';
import { RiderStudio } from '../renderer/RiderStudio';
import { formatTime } from '../utils/format';
import { Check } from 'lucide-react';
import { cx, formatEuro, Page, Panel } from './ui';

type GarageTab = EquipmentSlot | 'paint';

interface GarageAndSkillsViewProps {
  career: CareerState;
  /** A part to bring into view on arrival. */
  focusId?: string | null;
  onBuy: (itemId: string) => void;
  onFit: (itemId: string, setup: BikeSetup) => void;
  onUpgradeAbility?: (key: AbilityKey) => void;
  onSwitchPreset: (preset: 'aero' | 'climbing') => void;
  onPaint: (id: string | null) => void;
  onSaveFor: (target: SavingTarget) => void;
  onChooseType?: (type: RiderTypeId) => void;
  onRaiseSignature?: () => void;
  onOpenSkills?: () => void;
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

const shortDelta = (delta: number) => {
  const s = Math.round(delta);
  if (s === 0) return '±0s';
  return `${s < 0 ? '' : '+'}${s}s`;
};

export const GarageAndSkillsView: React.FC<GarageAndSkillsViewProps> = ({ career, focusId, onBuy, onFit, onSwitchPreset, onPaint, onSaveFor }) => {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const ctrlRef = useRef<RiderStudio | null>(null);
  const team = getTeamById(career.teamId);
  /** A part or paint under the pointer, shown on the bike before it is bought. */
  const [tryOn, setTryOn] = useState<{ item?: EquipmentItem; paint?: string | null } | null>(null);
  const [upgrade, setUpgrade] = useState<{ title: string; text: string; seq: number; skill?: AbilityKey } | null>(null);
  const [activeTab, setActiveTab] = useState<GarageTab>(() => bestPart(career, partGains(career))?.slot ?? 'frame'); // where the money is best spent
  const [lastBoughtId, setLastBoughtId] = useState<string | null>(null);
  const [showOlder, setShowOlder] = useState(false);

  useEffect(() => {
    if (!lastBoughtId) return;
    const t = window.setTimeout(() => setLastBoughtId(null), 650);
    return () => window.clearTimeout(t);
  }, [lastBoughtId]);

  useEffect(() => {
    if (!focusId) return;
    const item = EQUIPMENT_CATALOG.find((e) => e.id === focusId);
    if (item) setActiveTab(item.slot);
    else if (ALL_PAINTS.some((p) => p.id === focusId)) setActiveTab('paint');
    const t = setTimeout(() => document.getElementById(`part-${focusId}`)?.scrollIntoView({ block: 'center' }), 80);
    return () => clearTimeout(t);
  }, [focusId]);

  const eqStats = computeEquipmentStats(career.equipped);
  const look = computeEquipmentStats(tryOn?.item ? { ...career.equipped, [tryOn.item.slot]: tryOn.item.id } : career.equipped);
  const lookPaint = tryOn?.paint !== undefined ? tryOn.paint : tryOn?.item?.slot === 'frame' ? null : career.framePaint;
  const lookFrame = frameColor({ ...career, framePaint: lookPaint }, look.frameColorHex);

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
    // eslint-disable-next-line react-hooks/exhaustive-deps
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
  const flatShown = useTween(now.flatSec);
  const climbShown = useTween(now.climbSec);

  const slotTabs = useMemo(
    () => [
      ...EQUIPMENT_SLOTS.map(({ slot, label }) => ({
        id: slot as GarageTab,
        label: slot === 'drivetrain' ? 'Drivetrain' : label,
        canBuy: EQUIPMENT_CATALOG.some((item) => item.slot === slot && !career.ownedEquipment.includes(item.id) && career.cash >= partPrice(career, item) && gains[item.id].flat + gains[item.id].climb < -1),
      })),
      {
        id: 'paint' as GarageTab,
        label: 'Paint',
        canBuy: FRAME_PAINTS.some((p) => !career.ownedPaints.includes(p.id) && career.cash >= p.price),
      },
    ],
    [career, gains]
  );

  const buy = (item: EquipmentItem) => {
    const g = gains[item.id];
    const won = [
      Math.round(g.flat) < 0 && `${-Math.round(g.flat)} s faster over 10 km flat`,
      Math.round(g.climb) < 0 && `${-Math.round(g.climb)} s faster up a 5 km climb`,
    ].filter(Boolean);
    onBuy(item.id);
    setTryOn(null);
    setLastBoughtId(item.id);
    setUpgrade({ title: `${item.name} is on the bike`, text: won.length > 0 ? `${won.join(', ')}.` : 'It is ready for your other setup too.', seq: Date.now() });
    uiSound.fit();
    ctrlRef.current?.showOff(item.slot);
  };

  const paint = (id: string | null) => {
    const isNew = id !== null && !career.ownedPaints.includes(id);
    onPaint(id);
    setTryOn(null);
    if (!isNew) return;
    setLastBoughtId(id);
    setUpgrade({ title: `${FRAME_PAINTS.find((p) => p.id === id)!.name} it is`, text: 'You race in this colour from now on.', seq: Date.now() });
    uiSound.fit();
    ctrlRef.current?.showOff('frame');
  };

  const activeItems = activeTab === 'paint' ? [] : EQUIPMENT_CATALOG.filter((e) => e.slot === activeTab && (showOlder || !older.includes(e.id)));
  const activeTabLabel = slotTabs.find((t) => t.id === activeTab)?.label ?? 'Parts';
  const tryGain = tryOn?.item ? gains[tryOn.item.id] : null;

  return (
    <Page>
      <div className="grid grid-cols-1 xl:grid-cols-[1.02fr_1.18fr] gap-6 items-start">
        <section className={cx('panel !p-0 overflow-hidden relative xl:sticky xl:top-20', lastBoughtId && 'flash-buy')}>
          <div className="relative studio-stage">
            {tryOn && (
              <div className="absolute left-4 top-4 rounded-lg bg-hi text-print font-semibold px-3 py-1.5 z-10 shadow-lg flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[14px]">
                <span>Trying on: {tryOn.item?.name ?? ALL_PAINTS.find((p) => p.id === tryOn.paint)?.name ?? 'Standard finish'}</span>
                {tryGain && (
                  <span className="font-mono font-bold tabular-nums text-[13.5px]">
                    10 km flat {shortDelta(tryGain.flat)} · 5 km climb {shortDelta(tryGain.climb)}
                  </span>
                )}
              </div>
            )}
            {upgrade && !upgrade.skill && !tryOn && (
              <div key={upgrade.seq} className="absolute left-4 top-4 rounded-lg bg-maillot text-print px-4 py-2.5 z-10 reveal shadow-xl" role="status">
                <div className="font-display text-title font-extrabold">{upgrade.title}</div>
                <div className="font-semibold">{upgrade.text}</div>
              </div>
            )}
            <canvas ref={canvasRef} aria-label="Your bike and rider. Drag to turn." className="w-full h-[380px] cursor-grab active:cursor-grabbing block" />
            <span className="pointer-events-none absolute right-4 bottom-3 rounded-full bg-chrome/85 border border-rule/60 px-3 py-1 text-[13.5px] font-semibold text-mid">
              Drag to rotate 360°
            </span>
          </div>
          <div className="px-5 py-4 space-y-3.5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h1 className="font-display text-head font-extrabold">Your bike</h1>
              <div className="flex rounded-lg border-2 border-rule bg-well p-0.5" role="group" aria-label="Bike setup">
                {(['aero', 'climbing'] as const).map((p) => (
                  <button
                    key={p}
                    type="button"
                    aria-pressed={career.activePreset === p}
                    onClick={() => onSwitchPreset(p)}
                    className={cx(
                      'min-h-10 px-4 rounded-md font-semibold cursor-pointer transition-colors -outline-offset-4',
                      career.activePreset === p ? 'bg-hi text-print shadow-sm' : 'text-mid hover:text-hi'
                    )}
                  >
                    {p === 'aero' ? 'Aero setup' : 'Climbing setup'}
                  </button>
                ))}
              </div>
            </div>
            <p className="text-[14px] text-mid">You keep two setups. A part you own can be on both.</p>
            <dl className="grid grid-cols-3 gap-2.5">
              {[
                ['10 km flat', formatTime(flatShown)],
                ['5 km climb at 8%', formatTime(climbShown)],
                ['Bike weight', `${eqStats.bikeWeightKg.toFixed(1)} kg`],
              ].map(([k, v]) => (
                <div key={k} className="rounded-lg bg-well border border-rule/50 px-3 py-2.5">
                  <dt className="text-[13.5px] text-mid">{k}</dt>
                  <dd className="font-display text-title font-bold tabular-nums leading-tight mt-0.5">{v}</dd>
                </div>
              ))}
            </dl>
            <p className="text-[13.5px] text-mid">{REFERENCE_TEXT}</p>
            <ul className="pt-3 border-t border-rule/45 grid grid-cols-1 sm:grid-cols-2 gap-2">
              {EQUIPMENT_SLOTS.map(({ slot, label }) => (
                <li key={slot} className="rounded-lg bg-well/75 border border-rule/40 px-3 py-2">
                  <span className="text-[13.5px] text-mid block">{label}</span>
                  <span className="font-semibold text-hi truncate block">{getEquipmentById(career.equipped[slot]).name}</span>
                </li>
              ))}
            </ul>
          </div>
        </section>

        <section className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 px-1">
            <div className="min-w-0">
              <p className="text-meta text-mid">
                {best ? (
                  <>
                    Best gain: <b className="text-hi">{best.name}</b> ({formatEuro(partPrice(career, best))})
                  </>
                ) : (
                  'Nothing new within reach improves this setup.'
                )}
                {hasPerk(career, 'workshop') && <span className="ml-2 px-2 py-0.5 rounded bg-maillot/15 border border-maillot/40 text-maillot font-semibold text-[13.5px]">20% team discount</span>}
              </p>
            </div>
            {older.length > 0 && activeTab !== 'paint' && (
              <button type="button" className="btn btn-secondary btn-sm" aria-expanded={showOlder} onClick={() => setShowOlder((v) => !v)}>
                {showOlder ? 'Hide' : 'Show'} {older.length} older
              </button>
            )}
          </div>

          {/* 5 Equipment + Paint Slot Tabs */}
          <div role="tablist" aria-label="Bike parts categories" className="grid grid-cols-2 sm:grid-cols-5 gap-1 rounded-xl bg-well border border-rule/50 p-1">
            {slotTabs.map((t) => {
              const selected = activeTab === t.id;
              return (
                <button
                  key={t.id}
                  type="button"
                  role="tab"
                  aria-selected={selected}
                  onClick={() => {
                    setActiveTab(t.id);
                    setTryOn(null);
                  }}
                  className={cx(
                    'min-h-10 px-2 rounded-lg font-semibold text-[14px] flex items-center justify-center gap-1.5 cursor-pointer transition-colors',
                    selected ? 'bg-hi text-print shadow-sm' : 'text-mid hover:text-hi'
                  )}
                >
                  <span className="truncate">{t.label}</span>
                  {t.canBuy && <span className={cx('w-2 h-2 rounded-full shrink-0', selected ? 'bg-good' : 'bg-good')} title="Something here is within reach" aria-hidden />}
                </button>
              );
            })}
          </div>

          {activeTab === 'paint' ? (
            <Panel title="Frame paint" aside="For looks only">
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3" onMouseLeave={() => setTryOn(null)}>
                {[{ id: null, name: 'Standard finish', hex: eqStats.frameColorHex, price: 0 }, ...FRAME_PAINTS, ...PRIZE_PAINTS.filter((p) => career.ownedPaints.includes(p.id)), ...(career.club.bikeHex ? [{ id: OWN_PAINT, name: 'Your own colour', hex: career.club.bikeHex, price: 0 }] : [])].map((p) => {
                  const owned = p.id === null || career.ownedPaints.includes(p.id);
                  const isOn = career.framePaint === p.id;
                  const isShort = !owned && career.cash < p.price;
                  const isTarget = p.id !== null && career.savingFor?.id === p.id;
                  return (
                    <div
                      key={p.id ?? 'standard'}
                      id={`part-${p.id ?? 'standard'}`}
                      className={cx('rounded-xl border-2 p-2.5 flex flex-col gap-2 bg-card', isOn ? 'border-maillot' : 'border-rule/50 hover:border-mid', lastBoughtId === p.id && 'flash-buy')}
                    >
                      <button
                        type="button"
                        aria-pressed={isOn}
                        aria-label={`${p.name}${owned ? '' : `, ${formatEuro(p.price)}`}`}
                        aria-disabled={isShort}
                        onMouseEnter={() => setTryOn({ paint: p.id })}
                        onFocus={() => setTryOn({ paint: p.id })}
                        onBlur={() => setTryOn(null)}
                        onClick={() => !isShort && paint(p.id)}
                        className={cx('w-full text-left cursor-pointer', isShort && 'cursor-not-allowed')}
                      >
                        <span className="block h-11 rounded-md border border-hi/15" style={{ background: `linear-gradient(135deg, ${p.hex} 55%, color-mix(in srgb, ${p.hex} 65%, white) 56% 68%, ${p.hex} 69%)` }} />
                        <span className="block font-semibold text-hi mt-2 truncate">{p.name}</span>
                        <span className={cx('block text-[14px] font-mono tabular-nums', isOn ? 'text-good font-semibold' : isShort ? 'text-mid' : 'text-maillot')}>
                          {isOn ? 'On bike' : owned ? 'Owned' : isShort ? `${formatEuro(p.price)}, ${formatEuro(p.price - career.cash)} short` : formatEuro(p.price)}
                        </span>
                      </button>
                      {isShort && p.id !== null && (
                        <button
                          type="button"
                          aria-pressed={isTarget}
                          aria-label={`Save for ${p.name}`}
                          onClick={() => onSaveFor({ kind: 'paint', id: p.id! })}
                          className={cx('w-full min-h-9 text-[14px] underline-offset-4 cursor-pointer', isTarget ? 'text-maillot font-semibold' : 'text-mid underline hover:text-hi')}
                        >
                          {isTarget ? 'Saving for this' : 'Save for this'}
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            </Panel>
          ) : (
            <Panel title={activeTabLabel} aside="Seconds vs current bike">
              <ul className="divide-y divide-rule/45 -mt-1">
                {activeItems.map((item) => {
                  const owned = career.ownedEquipment.includes(item.id);
                  const equipped = career.equipped[activeTab] === item.id;
                  const price = partPrice(career, item);
                  const short = price - career.cash;
                  const g = gains[item.id];
                  const isProto = item.tier >= 5;
                  return (
                    <li
                      key={item.id}
                      id={`part-${item.id}`}
                      onMouseEnter={() => !equipped && setTryOn({ item })}
                      onMouseLeave={() => setTryOn(null)}
                      className={cx(
                        'py-3.5 px-3 -mx-3 rounded-lg hover:bg-card-hover/70 transition-colors grid grid-cols-1 sm:grid-cols-[1fr_12.5rem] gap-x-5 gap-y-2 items-center',
                        lastBoughtId === item.id && 'flash-buy bg-maillot/10'
                      )}
                    >
                      <div>
                        <div className="flex flex-wrap items-center gap-2 font-semibold">
                          <span>{item.name}</span>
                          <span
                            className={cx(
                              'rounded px-2 py-0.5 text-[13px] font-bold uppercase tracking-wide border',
                              isProto
                                ? 'bg-maillot/20 border-maillot/60 text-maillot'
                                : 'bg-well border-rule/60 text-mid'
                            )}
                          >
                            {isProto ? 'Prototype' : `Tier ${item.tier}`}
                          </span>
                          {best?.id === item.id && (
                            <span className="text-[13.5px] font-semibold rounded bg-hi text-print px-2 py-0.5 whitespace-nowrap">Best value</span>
                          )}
                        </div>
                        <p className="text-[14px] text-mid mt-0.5">{item.description}</p>
                        {!equipped && (
                          <p className="text-[14px] flex flex-wrap gap-x-5 mt-1 tabular-nums">
                            <Seconds label="10 km flat" delta={g.flat} />
                            <Seconds label="5 km climb" delta={g.climb} />
                          </p>
                        )}
                      </div>
                      {owned ? (
                        <div className="grid grid-cols-2 gap-2" role="group" aria-label={`Setups with ${item.name}`}>
                          {(['aero', 'climbing'] as const).map((setup) => {
                            const isOn = presetOf(career, setup)[activeTab] === item.id;
                            const name = setup === 'aero' ? 'Aero' : 'Climb';
                            return (
                              <button
                                key={setup}
                                type="button"
                                aria-pressed={isOn}
                                aria-label={isOn ? `On the ${setup} setup` : `Fit to the ${setup} setup`}
                                onClick={() => !isOn && onFit(item.id, setup)}
                                className={cx('btn btn-sm !px-1 !gap-1', isOn ? 'bg-raised border-2 border-good text-good cursor-default' : 'btn-secondary')}
                              >
                                {isOn ? <Check className="w-4 h-4" aria-hidden /> : null}
                                {isOn ? name : `Fit ${name.toLowerCase()}`}
                              </button>
                            );
                          })}
                        </div>
                      ) : (
                        <div>
                          <button type="button" className="btn btn-secondary btn-md flex-col !gap-0 w-full" disabled={short > 0} onClick={() => buy(item)}>
                            {short > 0 ? (
                              <>
                                <span>{formatEuro(price)}</span>
                                <span className="text-[13.5px] font-normal text-mid">{formatEuro(short)} short</span>
                              </>
                            ) : (
                              `Buy for ${formatEuro(price)}`
                            )}
                          </button>
                          {short > 0 && (
                            <button
                              type="button"
                              aria-pressed={career.savingFor?.id === item.id}
                              aria-label={`Save for ${item.name}`}
                              onClick={() => onSaveFor({ kind: 'part', id: item.id })}
                              className={cx('w-full min-h-9 text-[14px] underline-offset-4 cursor-pointer', career.savingFor?.id === item.id ? 'text-maillot font-semibold' : 'text-mid underline hover:text-hi')}
                            >
                              {career.savingFor?.id === item.id ? 'Saving for this' : 'Save for this'}
                            </button>
                          )}
                        </div>
                      )}
                    </li>
                  );
                })}
              </ul>
            </Panel>
          )}
        </section>
      </div>
    </Page>
  );
};
