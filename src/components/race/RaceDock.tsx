import React from 'react';
import { RiderAbilities, StageDefinition } from '../../types/game';
import { HudState } from './hudState';
import { PaceStrip } from './PaceStrip';
import { RideLine } from './RideLine';
import { getHudLayout, PhoneLine, ROAD_LINES_STYLE } from '../../utils/hudLayout';

interface RaceDockProps {
  hud: HudState;
  stage: StageDefinition;
  isRace: boolean;
  isFull: boolean;
  /** From `linesToShow`. */
  lines: ReadonlySet<PhoneLine>;
  ftp: number;
  peakW: number;
  weightKg: number;
  abilities: RiderAbilities;
  isVirtual: boolean;
  simWatts: number;
  ergFollow: boolean;
  steerDisabled: boolean;
  onSteer: (dir: number) => void;
  onWatts: (watts: number) => void;
  onSprint: () => void;
  /** Left out where there is no target to follow. */
  onToggleErg?: () => void;
}

function useHudLayout() {
  const [layout, setLayout] = React.useState(() => getHudLayout(window.innerWidth, window.innerHeight));
  React.useEffect(() => {
    const onResize = () => setLayout(getHudLayout(window.innerWidth, window.innerHeight));
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);
  return layout;
}

/**
 * Slim bottom dock keeping the lower road clear (Zwift-style).
 * Only shows active pace/signature strips and the collapsible virtual simulator bar when no BLE trainer is used.
 */
export const RaceDock: React.FC<RaceDockProps> = ({
  hud,
  isRace,
  lines,
  ftp,
  peakW,
  isVirtual,
  simWatts,
  ergFollow,
  onWatts,
  onSprint,
  onToggleErg,
}) => {
  const [showSimBar, setShowSimBar] = React.useState(true);
  const { narrow, short, phone } = useHudLayout();
  // The top bar is left out on narrow screens, so speed and distance to go live down here.
  // Phones and low screens show them beside the pause button (RaceRightColumn).
  const showRideLine = isRace && narrow && !short && !phone && !hud.isWaiting && !hud.startBox;

  const pace = lines.has('pace') ? hud.pace : null;
  // One more line, so on a phone it takes the place of one
  const signature = !hud.isWaiting && (!phone || lines.size < 2) ? hud.signature : null;
  if (!pace && !signature && !isVirtual && !showRideLine) return null;

  return (
    // On a phone on its side the left panel reaches the bottom edge, so the dock starts to the right of it.
    <div className={`w-full flex flex-col items-center gap-1.5 ${phone === 'side' ? '' : narrow && short ? 'sm:pl-[280px]' : 'max-w-3xl'}`}>
      {showRideLine && <RideLine hud={hud} />}
      {(pace || signature) && (
        <div className="w-full flex flex-col items-center gap-1.5" style={phone === 'side' ? ROAD_LINES_STYLE : undefined}>
          {pace && <PaceStrip pace={pace} />}
          {signature && (
            <div className="px-3.5 py-0.5 rounded-full bg-yellow-400 text-slate-950 text-sm font-extrabold tracking-wide shadow-md whitespace-nowrap">
              {signature}
            </div>
          )}
        </div>
      )}

      {isVirtual && (
        <div className={`${phone === 'side' ? 'w-[calc(100%-280px)] self-end' : 'w-full'} pointer-events-auto rounded-xl bg-slate-950/90 border border-slate-800 px-2.5 py-1 flex flex-wrap items-center gap-x-2 gap-y-1 pointer-coarse:gap-y-0`}>
          <span className="text-[11px] phone:text-[15px] font-bold uppercase tracking-wider phone:tracking-normal tabular-nums text-yellow-400 shrink-0 whitespace-nowrap">
            {simWatts} W
          </span>
          {showSimBar ? (
            <>
              <input
                type="range"
                min={0}
                max={Math.max(1000, Math.round(peakW * 1.05))}
                value={simWatts}
                onChange={(e) => onWatts(Number(e.target.value))}
                className="flex-1 min-w-[90px] phone:min-w-[56px] accent-yellow-400 h-1.5 pointer-coarse:h-9"
              />
              <div className="max-sm:order-2 flex items-center gap-1 shrink-0">
                {([
                  ['Easy', 0.65],
                  ['Steady', 0.85],
                  ['Hard', 1.0],
                  ['Max', 1.18],
                ] as const).map(([lbl, pct]) => (
                  <button
                    key={lbl}
                    type="button"
                    onClick={() => onWatts(Math.round(ftp * pct))}
                    className="py-0.5 px-1.5 pointer-coarse:min-h-11 pointer-coarse:min-w-11 rounded bg-slate-800 hover:bg-slate-700 text-[12px] phone:text-[13px] font-bold text-slate-200 border border-slate-700 cursor-pointer"
                  >
                    {lbl}
                  </button>
                ))}
                <button
                  type="button"
                  onClick={onSprint}
                  className="px-2 py-0.5 pointer-coarse:min-h-11 rounded bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-[12px] font-extrabold whitespace-nowrap cursor-pointer"
                >
                  SPRINT
                </button>
                {!isRace && onToggleErg && !(phone && hud.woInfo) && (
                  <button
                    type="button"
                    onClick={onToggleErg}
                    className={`px-1.5 py-0.5 pointer-coarse:min-h-11 pointer-coarse:min-w-11 rounded text-[12px] font-bold border cursor-pointer ${
                      ergFollow
                        ? 'bg-emerald-500/20 border-emerald-400 text-emerald-300'
                        : 'bg-slate-800 border-slate-700 text-slate-400'
                    }`}
                  >
                    ERG
                  </button>
                )}
              </div>
            </>
          ) : (
            <div className="flex-1" />
          )}
          <button
            type="button"
            onClick={() => setShowSimBar((v) => !v)}
            className="max-sm:order-1 pointer-coarse:min-h-11 pointer-coarse:min-w-11 text-slate-400 hover:text-white text-[12px] shrink-0 whitespace-nowrap cursor-pointer"
          >
            {showSimBar ? 'Hide ▾' : 'Show ▴'}
          </button>
        </div>
      )}
    </div>
  );
};
