import React, { useEffect, useRef, useSyncExternalStore } from 'react';
import { bleTrainer } from '../hardware/bleTrainer';

/** A sprint press on the bars comes a little late now and then, and must not skip the result. */
export const AFTER_RIDE_GUARD_MS = 2000;
/** One press turns one page, even when the button bounces. */
const PAGE_GUARD_MS = 400;

/** The buttons on the bars work in the menus too: the front one presses the main button, the back ones go back. */
export function useBikeButtons(onFront: (() => void) | null, onBack: (() => void) | null, guardMs = PAGE_GUARD_MS) {
  const latest = useRef({ onFront, onBack });
  latest.current = { onFront, onBack };
  useEffect(() => {
    const deafUntilMs = performance.now() + guardMs;
    return bleTrainer.subscribeBikeAction((action) => {
      if (performance.now() < deafUntilMs) return;
      if (action === 'cycle_order') latest.current.onFront?.();
      else latest.current.onBack?.();
    });
  }, []);
}

const subscribeButtons = (cb: () => void) => {
  const stops = [bleTrainer.subscribeSteering(cb), bleTrainer.subscribeLink(cb)];
  return () => stops.forEach((stop) => stop());
};

/** What the buttons do here, for riders whose trainer has them. */
export const BikeButtonHint: React.FC<{ front: string; back?: string }> = ({ front, back }) => {
  const hasButtons = useSyncExternalStore(subscribeButtons, () => bleTrainer.hasSteering);
  if (!hasButtons) return null;
  return (
    <p className="fixed bottom-3 max-sm:bottom-20 right-4 z-30 rounded-full bg-chrome text-hi border border-rule/70 px-3.5 py-1 text-[14px] shadow-lg pointer-events-none">
      On your bars: <b>front button</b> {front}
      {back && <>, <b>back button</b> {back}</>}
    </p>
  );
};
