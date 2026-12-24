import { useEffect, useRef, useState } from 'react';

/** Follows a number to its new value in `sec` seconds, so a change can be seen. */
export function useTween(value: number, sec = 0.9): number {
  const [shown, setShown] = useState(value);
  const shownRef = useRef(value);
  useEffect(() => {
    const from = shownRef.current;
    if (from === value) return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      shownRef.current = value;
      setShown(value);
      return;
    }
    const start = performance.now();
    let raf = requestAnimationFrame(function tick(now) {
      const x = Math.min(1, Math.max(0, (now - start) / 1000 / sec));
      const v = x === 1 ? value : from + (value - from) * (1 - (1 - x) ** 3);
      shownRef.current = v;
      setShown(v);
      if (x < 1) raf = requestAnimationFrame(tick);
    });
    return () => cancelAnimationFrame(raf);
  }, [value, sec]);
  return shown;
}
