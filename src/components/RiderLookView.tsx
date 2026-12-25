import React, { useEffect, useMemo, useRef, useState } from 'react';
import { CareerState } from '../types/game';
import { DEFAULT_LOOK, EYE_COLORS, GEAR_COLORS, HAIR_COLORS, LENS_COLORS, RiderLook, SKIN_TONES } from '../data/riderLook';
import { getTeamById } from '../data/teamsAndRiders';
import { FAN_GEAR, FanGearId, RiderStyle, STYLE_ITEMS, STYLE_SLOTS, StyleItem, StyleSlot } from '../data/style';
import { countFans, ownsStyle, styleLock } from '../engine/fans';
import { uiSound } from '../renderer/uiSound';
import { computeEquipmentStats } from '../engine/physiology';
import { frameColor } from '../engine/upgrades';
import { hasGoldCuffs } from '../engine/seasonGoals';
import { RiderStudio, StudioView } from '../renderer/RiderStudio';
import { cx, DoneMark, formatEuro, Page, ProgressLine } from './ui';

type Group = 'face' | 'body' | 'kit' | 'celebrations' | 'shop' | 'fans';

const GROUPS: { id: Group; label: string; view: StudioView }[] = [
  { id: 'face', label: 'Face and hair', view: 'face' },
  { id: 'body', label: 'Body', view: 'all' },
  { id: 'kit', label: 'Clothes', view: 'all' },
  { id: 'celebrations', label: 'Celebrations', view: 'win' },
  { id: 'shop', label: 'Style shop', view: 'all' },
  { id: 'fans', label: 'Fan club', view: 'all' },
];

const Swatches: React.FC<{ label: string; colors: string[]; names: string[]; value: string; onPick: (hex: string) => void }> = ({ label, colors, names, value, onPick }) => (
  <fieldset>
    <legend className="font-semibold mb-2">{label}</legend>
    <div className="flex flex-wrap gap-2.5">
      {colors.map((hex, i) => (
        <button
          key={hex}
          type="button"
          aria-label={names[i]}
          aria-pressed={value === hex}
          title={names[i]}
          onClick={() => onPick(hex)}
          className={cx('w-12 h-12 rounded-full border-4', value === hex ? 'border-maillot' : 'border-raised hover:border-mid')}
          style={{ backgroundColor: hex }}
        />
      ))}
    </div>
  </fieldset>
);

function Choices<T extends string>({ label, options, value, onPick }: { label: string; options: [T, string][]; value: T; onPick: (v: T) => void }) {
  return (
    <fieldset>
      <legend className="font-semibold mb-2">{label}</legend>
      <div className="flex flex-wrap gap-2">
        {options.map(([id, text]) => (
          <button
            key={id}
            type="button"
            aria-pressed={value === id}
            onClick={() => onPick(id)}
            className={cx('min-h-11 px-4 rounded-md border-2 font-semibold', value === id ? 'bg-hi text-print border-hi' : 'border-rule hover:border-mid')}
          >
            {text}
          </button>
        ))}
      </div>
    </fieldset>
  );
}

const SKIN_NAMES = ['Fair', 'Light', 'Light tan', 'Tan', 'Brown', 'Dark brown', 'Deep brown'];
const HAIR_NAMES = ['Black', 'Dark brown', 'Brown', 'Light brown', 'Blond', 'Red', 'Grey', 'White'];
const EYE_NAMES = ['Brown', 'Hazel', 'Green', 'Blue', 'Grey'];
const GEAR_NAMES = ['White', 'Black', 'Yellow', 'Red', 'Blue', 'Green', 'Orange', 'Pink', 'Violet'];
const LENS_NAMES = ['Orange', 'Blue', 'Green', 'Violet', 'Gold'];

const any = <T,>(list: readonly T[]): T => list[Math.floor(Math.random() * list.length)];

/** Which way the camera turns for each kind of thing. */
const SLOT_VIEW: Record<StyleSlot, StudioView> = {
  helmet: 'face', frames: 'face', socks: 'legs', victory: 'win', finish: 'frame', pattern: 'frame', wheels: 'wheels', chain: 'chain',
};

const StyleShop: React.FC<{
  career: CareerState;
  onTry: (item: StyleItem | null) => void;
  onPick: (item: StyleItem) => void;
}> = ({ career, onTry, onPick }) => (
  <div className="space-y-6" onMouseLeave={() => onTry(null)}>
    <p className="text-mid">
      Hold the pointer over something to try it on. None of it makes you faster. You have <b className="text-hi">{formatEuro(career.cash)}</b>.
    </p>
    {STYLE_SLOTS.filter((s) => s.slot !== 'victory').map(({ slot, label }) => (
      <fieldset key={slot}>
        <legend className="font-semibold mb-2">{label}</legend>
        <div className="grid grid-cols-2 gap-2">
          {STYLE_ITEMS.filter((i) => i.slot === slot).map((i) => {
            const isOn = career.style[slot] === i.id;
            const owned = ownsStyle(career, i);
            const lock = owned ? null : styleLock(career, i);
            const isShort = !owned && !lock && career.cash < i.price;
            return (
              <button
                key={i.id}
                type="button"
                aria-pressed={isOn}
                aria-disabled={Boolean(lock) || isShort}
                onMouseEnter={() => onTry(i)}
                onFocus={() => onTry(i)}
                onClick={() => (lock || isShort ? onTry(i) : onPick(i))}
                className={cx(
                  'min-h-16 rounded-md border-2 px-3.5 py-2 text-left leading-tight',
                  isOn ? 'bg-raised border-hi' : 'border-raised hover:border-mid',
                  (lock || isShort) && 'cursor-default'
                )}
              >
                <span className="block font-semibold">{i.name}</span>
                <span className={cx('block text-meta', isOn ? 'text-good' : lock || isShort ? 'text-mid' : owned ? 'text-mid' : 'text-maillot')}>
                  {isOn ? 'Wearing it' : owned ? 'Yours' : lock ? `${formatEuro(i.price)}. First: ${lock.charAt(0).toLowerCase()}${lock.slice(1)}` : isShort ? `${formatEuro(i.price)}, ${formatEuro(i.price - career.cash)} short` : `Buy for ${formatEuro(i.price)}`}
                </span>
              </button>
            );
          })}
        </div>
      </fieldset>
    ))}
  </div>
);

const CelebrationsShop: React.FC<{
  career: CareerState;
  onTry: (item: StyleItem | null) => void;
  onPick: (item: StyleItem) => void;
}> = ({ career, onTry, onPick }) => (
  <div className="space-y-4" onMouseLeave={() => onTry(null)}>
    <p className="text-mid">
      Plays live in 3D when you win or finish on the podium. Hover any move to preview it. You have <b className="text-hi">{formatEuro(career.cash)}</b>.
    </p>
    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
      {STYLE_ITEMS.filter((i) => i.slot === 'victory').map((i) => {
        const isOn = career.style.victory === i.id;
        const owned = ownsStyle(career, i);
        const lock = owned ? null : styleLock(career, i);
        const isShort = !owned && !lock && career.cash < i.price;
        return (
          <button
            key={i.id}
            type="button"
            aria-pressed={isOn}
            aria-disabled={Boolean(lock) || isShort}
            onMouseEnter={() => onTry(i)}
            onFocus={() => onTry(i)}
            onClick={() => (lock || isShort ? onTry(i) : onPick(i))}
            className={cx(
              'rounded-lg border-2 px-3.5 py-3 text-left leading-snug transition-colors flex flex-col gap-1',
              isOn ? 'bg-raised border-maillot' : 'border-raised hover:border-mid',
              (lock || isShort) ? 'cursor-default' : 'cursor-pointer'
            )}
          >
            <div className="flex items-start justify-between gap-2">
              <span className="font-display font-bold text-hi">{i.name}</span>
              <span className={cx('text-[12px] font-semibold shrink-0', isOn ? 'text-good' : owned ? 'text-mid' : lock || isShort ? 'text-mid' : 'text-maillot')}>
                {isOn ? 'Equipped' : owned ? 'Equip' : lock ? formatEuro(i.price) : `Buy ${formatEuro(i.price)}`}
              </span>
            </div>
            {i.flavor && <span className="text-[12.5px] text-mid">{i.flavor}</span>}
            {!owned && (lock || isShort) && (
              <span className="text-[11.5px] text-warn mt-0.5">
                {lock ? `Unlock: ${lock}` : `${formatEuro(i.price - career.cash)} short`}
              </span>
            )}
          </button>
        );
      })}
    </div>
  </div>
);

const FanClub: React.FC<{ career: CareerState; onBuy: (id: FanGearId) => void }> = ({ career, onBuy }) => {
  const fans = countFans(career);
  const next = FAN_GEAR.find((g) => g.fans > fans);
  return (
    <div className="space-y-6">
      <div>
        <div className="font-display text-hero font-extrabold text-maillot mb-2">{fans.toLocaleString('en-US')}</div>
        <p className="font-semibold">fans follow you</p>
        <p className="text-mid mt-1">Reputation, wins, podiums and kilometres in front of the bunch bring more. The bigger the club, the more of the people along the road are there for you.</p>
        {next && (
          <div className="mt-3">
            <ProgressLine pct={(fans / next.fans) * 100} label={`${fans} of ${next.fans} fans`} />
            <p className="text-meta text-mid mt-1">
              {next.fans.toLocaleString('en-US')} fans: {next.name.toLowerCase()}
            </p>
          </div>
        )}
      </div>
      <div>
        <h2 className="font-semibold mb-1">Give them something to wave</h2>
        <ul className="divide-y-2 divide-raised">
          {FAN_GEAR.map((g) => {
            const owned = career.fanGear.includes(g.id);
            const isEarly = !owned && fans < g.fans;
            const short = g.price - career.cash;
            return (
              <li key={g.id} className="py-3.5 flex items-center gap-4">
                {owned && <DoneMark done />}
                <div className="flex-1">
                  <div className="font-semibold">{g.name}</div>
                  <p className="text-meta text-mid">{g.text}</p>
                </div>
                {!owned && (
                  <button type="button" className={cx('btn shrink-0 min-w-36', isEarly || short > 0 ? 'btn-secondary' : 'bg-hi text-print hover:bg-maillot')} disabled={isEarly || short > 0} onClick={() => onBuy(g.id)}>
                    {isEarly ? `${g.fans.toLocaleString('en-US')} fans` : short > 0 ? `${formatEuro(short)} short` : `Buy for ${formatEuro(g.price)}`}
                  </button>
                )}
              </li>
            );
          })}
        </ul>
      </div>
    </div>
  );
};

/** Where the player makes the rider his own. Every choice is saved at once and shows in the races. */
export const RiderLookView: React.FC<{ career: CareerState; onChange: (look: RiderLook) => void; onStyle: (item: StyleItem) => void; onFanGear: (id: FanGearId) => void; onOpenPower?: () => void }> = ({ career, onChange, onStyle, onFanGear, onOpenPower }) => {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const studioRef = useRef<RiderStudio | null>(null);
  const [group, setGroup] = useState<Group>('face');
  const [view, setView] = useState<StudioView>('all');
  const [hasHelmet, setHasHelmet] = useState(true);
  const [confirmReset, setConfirmReset] = useState(false);
  const [tried, setTried] = useState<StyleItem | null>(null);
  const { look } = career;
  const style = useMemo<RiderStyle>(() => (tried ? { ...career.style, [tried.slot]: tried.id } : career.style), [career.style, tried]);
  const team = getTeamById(career.teamId);
  const gear = computeEquipmentStats(career.equipped);

  useEffect(() => {
    if (!confirmReset) return;
    const t = window.setTimeout(() => setConfirmReset(false), 4000);
    return () => window.clearTimeout(t);
  }, [confirmReset]);

  useEffect(() => {
    if (!canvasRef.current) return;
    const studio = new RiderStudio(canvasRef.current, {
      kit: team.kit,
      label: team.shortName,
      frameColor: frameColor(career, gear.frameColorHex),
      rimDepthMm: gear.rimDepthMm,
      helmetColor: gear.helmetColorHex,
      look,
      style: career.style,
      cuffs: hasGoldCuffs(career),
      view: 'all',
    });
    studioRef.current = studio;
    return () => {
      studio.dispose();
      studioRef.current = null;
    };
  }, [team.id]);

  useEffect(() => studioRef.current?.setLook(look, hasHelmet), [look, hasHelmet]);
  useEffect(() => studioRef.current?.setView(view), [view]);
  useEffect(() => studioRef.current?.setStyle(style), [style]);
  useEffect(() => studioRef.current?.setCelebrating(group === 'celebrations' || tried?.slot === 'victory'), [group, tried]);

  const tryOn = (item: StyleItem | null) => {
    setTried(item);
    if (item) setView(SLOT_VIEW[item.slot]);
    else if (group === 'celebrations') setView('win');
  };
  const pick = (item: StyleItem) => {
    if (!ownsStyle(career, item)) {
      if (item.slot === 'victory') uiSound.skillPoint(2);
      else uiSound.fit();
    }
    onStyle(item);
    setView(SLOT_VIEW[item.slot]);
  };

  /** Changes something and brings the camera to it. */
  const set = (change: Partial<RiderLook>, at: StudioView = view) => {
    setView(at);
    onChange({ ...look, ...change });
  };
  const open = (id: Group) => {
    setGroup(id);
    setView(GROUPS.find((g) => g.id === id)!.view);
    setHasHelmet(id !== 'face');
    setTried(null);
  };
  const surprise = () => {
    const glasses = any(['mirror', 'mirror', 'dark', 'clear', 'none'] as const);
    onChange({
      skin: any(SKIN_TONES),
      build: Math.round((Math.random() * 2 - 1) * 10) / 10,
      hair: any(['short', 'buzz', 'shaved', 'long', 'ponytail'] as const),
      hairColor: any(HAIR_COLORS),
      beard: any(['none', 'none', 'stubble', 'moustache', 'full'] as const),
      eyes: any(EYE_COLORS),
      glasses,
      lensColor: any(LENS_COLORS),
      gloves: any(['none', 'short', 'full'] as const),
      gloveColor: any(GEAR_COLORS),
      sockHeight: any(['low', 'mid', 'high'] as const),
      sockColor: any(GEAR_COLORS),
      shoeColor: any(GEAR_COLORS),
      tapeColor: any(GEAR_COLORS),
    });
    setView('all');
  };

  return (
    <Page>
      {onOpenPower && (
        <div className="inline-flex rounded-lg border-2 border-rule bg-road/80 p-0.5 self-start" role="tablist" aria-label="Rider sections">
          <button type="button" role="tab" aria-selected className="min-h-10 px-4 rounded-md bg-hi text-print font-semibold cursor-default">
            Appearance &amp; Style
          </button>
          <button type="button" role="tab" aria-selected={false} onClick={onOpenPower} className="min-h-10 px-4 rounded-md text-mid hover:text-hi font-semibold cursor-pointer">
            Power &amp; FTP ({career.calibration.ftp} W)
          </button>
        </div>
      )}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <h1 className="font-display text-hero font-extrabold">{career.riderName}</h1>
        <div className="flex flex-wrap items-center gap-4">
          <button type="button" className="btn btn-secondary" onClick={surprise}>Surprise me</button>
          <span className="h-7 w-px bg-raised hidden sm:block" aria-hidden />
          {confirmReset ? (
            <button
              type="button"
              className="btn btn-secondary border-bad text-bad"
              onClick={() => {
                setConfirmReset(false);
                onChange(DEFAULT_LOOK);
              }}
            >
              Confirm reset?
            </button>
          ) : (
            <button
              type="button"
              className="text-meta font-semibold text-mid hover:text-bad underline underline-offset-4 min-h-11 px-2"
              onClick={() => setConfirmReset(true)}
            >
              Reset look
            </button>
          )}
        </div>
      </div>
      <div className="grid grid-cols-1 lg:grid-cols-[1.25fr_1fr] gap-5 items-start">
        <section className="panel !p-0 overflow-hidden relative lg:sticky lg:top-20">
          {tried && career.style[tried.slot] !== tried.id && (
            <p className="absolute left-5 top-4 rounded bg-hi text-print font-semibold px-3 py-1 z-10">Trying on: {tried.name}</p>
          )}
          <canvas
            ref={canvasRef}
            aria-label="Your rider. Drag to turn."
            className="w-full h-[min(62vh,640px)] min-h-90 cursor-grab active:cursor-grabbing block bg-raised touch-none"
          />
          <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-3">
            <div role="group" aria-label="Camera" className="flex flex-wrap gap-2">
              {([['all', 'Whole rider'], ['face', 'Face'], ['body', 'Back'], ['legs', 'Legs'], ['bars', 'Hands']] as [StudioView, string][]).map(([id, text]) => (
                <button
                  key={id}
                  type="button"
                  aria-pressed={view === id}
                  onClick={() => setView(id)}
                  className={cx('min-h-10 px-3 rounded-md font-semibold', view === id ? 'bg-raised text-hi' : 'text-mid hover:text-hi')}
                >
                  {text}
                </button>
              ))}
            </div>
            <label className="flex items-center gap-2.5 font-semibold min-h-10 cursor-pointer">
              <input type="checkbox" className="w-5 h-5 accent-[#ffd21a]" checked={hasHelmet} onChange={(e) => setHasHelmet(e.target.checked)} />
              Helmet on
            </label>
          </div>
        </section>

        <section className="panel">
          <div role="group" aria-label="What to change" className="grid grid-cols-2 sm:grid-cols-3 gap-1 rounded-md bg-road p-1 mb-6">
            {GROUPS.map((g) => (
              <button
                key={g.id}
                type="button"
                aria-pressed={group === g.id}
                onClick={() => open(g.id)}
                className={cx('min-h-11 px-2 rounded font-semibold leading-tight text-sm', group === g.id ? 'bg-hi text-print' : 'text-mid hover:text-hi')}
              >
                {g.label}
              </button>
            ))}
          </div>

          <div className="space-y-6">
            {group === 'face' && (
              <>
                <Swatches label="Skin" colors={SKIN_TONES} names={SKIN_NAMES} value={look.skin} onPick={(skin) => set({ skin })} />
                <Choices
                  label="Hair"
                  options={[['short', 'Short'], ['buzz', 'Buzz cut'], ['shaved', 'Shaved'], ['long', 'Long'], ['ponytail', 'Ponytail']]}
                  value={look.hair}
                  onPick={(hair) => {
                    setHasHelmet(false);
                    set({ hair }, 'face');
                  }}
                />
                <Swatches label="Hair colour" colors={HAIR_COLORS} names={HAIR_NAMES} value={look.hairColor} onPick={(hairColor) => set({ hairColor })} />
                <Choices
                  label="Beard"
                  options={[['none', 'None'], ['stubble', 'Stubble'], ['moustache', 'Moustache'], ['full', 'Full beard']]}
                  value={look.beard}
                  onPick={(beard) => set({ beard }, 'face')}
                />
                <Choices
                  label="Glasses"
                  options={[['mirror', 'Mirrored'], ['dark', 'Dark'], ['clear', 'Clear'], ['none', 'None']]}
                  value={look.glasses}
                  onPick={(glasses) => set({ glasses }, 'face')}
                />
                {look.glasses === 'mirror' && (
                  <Swatches label="Lens" colors={LENS_COLORS} names={LENS_NAMES} value={look.lensColor} onPick={(lensColor) => set({ lensColor }, 'face')} />
                )}
                {(look.glasses === 'none' || look.glasses === 'clear') && (
                  <Swatches label="Eyes" colors={EYE_COLORS} names={EYE_NAMES} value={look.eyes} onPick={(eyes) => set({ eyes }, 'face')} />
                )}
              </>
            )}

            {group === 'body' && (
              <>
                <div>
                  <label htmlFor="build" className="font-semibold block mb-2">Build</label>
                  <input
                    id="build"
                    type="range"
                    min={-1}
                    max={1}
                    step={0.1}
                    value={look.build}
                    onChange={(e) => set({ build: Number(e.target.value) })}
                    className="w-full accent-[#ffd21a]"
                  />
                  <div className="flex justify-between text-meta text-mid">
                    <span>Slight climber</span>
                    <span>Powerful sprinter</span>
                  </div>
                  <p className="text-meta text-mid mt-3">For looks only. Your watts and your weight decide how fast you are.</p>
                </div>
                <Swatches label="Skin" colors={SKIN_TONES} names={SKIN_NAMES} value={look.skin} onPick={(skin) => set({ skin })} />
              </>
            )}

            {group === 'celebrations' && <CelebrationsShop career={career} onTry={tryOn} onPick={pick} />}
            {group === 'shop' && <StyleShop career={career} onTry={tryOn} onPick={pick} />}
            {group === 'fans' && (
              <FanClub
                career={career}
                onBuy={(id) => {
                  uiSound.unlock();
                  onFanGear(id);
                }}
              />
            )}

            {group === 'kit' && (
              <>
                <p className="text-mid">Your jersey and shorts come from {team.shortName}. The rest is up to you.</p>
                <Choices label="Socks" options={[['low', 'Low'], ['mid', 'Medium'], ['high', 'High']]} value={look.sockHeight} onPick={(sockHeight) => set({ sockHeight }, 'legs')} />
                <Swatches label="Sock colour" colors={GEAR_COLORS} names={GEAR_NAMES} value={look.sockColor} onPick={(sockColor) => set({ sockColor }, 'legs')} />
                <Swatches label="Shoes" colors={GEAR_COLORS} names={GEAR_NAMES} value={look.shoeColor} onPick={(shoeColor) => set({ shoeColor }, 'legs')} />
                <Choices label="Gloves" options={[['short', 'Short'], ['full', 'Long'], ['none', 'None']]} value={look.gloves} onPick={(gloves) => set({ gloves }, 'bars')} />
                {look.gloves !== 'none' && (
                  <Swatches label="Glove colour" colors={GEAR_COLORS} names={GEAR_NAMES} value={look.gloveColor} onPick={(gloveColor) => set({ gloveColor }, 'bars')} />
                )}
                <Swatches label="Bar tape" colors={GEAR_COLORS} names={GEAR_NAMES} value={look.tapeColor} onPick={(tapeColor) => set({ tapeColor }, 'bars')} />
              </>
            )}
          </div>
        </section>
      </div>
    </Page>
  );
};
