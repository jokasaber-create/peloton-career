import React, { useEffect, useRef } from 'react';

/** Two bursts from the lower corners that fall and are gone. `power` 0 to 1 sets how much paper there is. */
export const ConfettiCanvas: React.FC<{ colors: string[]; power: number }> = ({ colors, power }) => {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const canvas = ref.current;
    const g = canvas?.getContext('2d');
    if (!canvas || !g || power <= 0 || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const w = (canvas.width = window.innerWidth);
    const h = (canvas.height = window.innerHeight);
    const bits = Array.from({ length: Math.round(260 * power) }, (_, i) => {
      const left = i % 2 === 0;
      const speed = h * (0.75 + Math.random() * 0.85);
      const angle = (left ? -1 : -2.14) + (Math.random() - 0.5) * 0.75;
      return {
        x: left ? -10 : w + 10, y: h * 0.86, vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed, delay: Math.random() * 0.45,
        size: 6 + Math.random() * 8, spin: Math.random() * 6, turn: 4 + Math.random() * 8, color: colors[i % colors.length],
      };
    });
    let raf = 0;
    let last = performance.now();
    let t = 0;
    const tick = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      t += dt;
      g.clearRect(0, 0, w, h);
      let alive = false;
      for (const b of bits) {
        if (t < b.delay) {
          alive = true;
          continue;
        }
        // Paper: thrown hard, then it floats
        b.vx *= 1 - 1.5 * dt;
        b.vy = Math.min(b.vy * (1 - 1.1 * dt) + h * 1.15 * dt, h * 0.3);
        b.x += (b.vx + Math.sin(t * 3 + b.spin) * 30) * dt;
        b.y += b.vy * dt;
        if (b.y > h + 20) continue;
        alive = true;
        g.save();
        g.translate(b.x, b.y);
        g.rotate(b.spin + t * b.turn * 0.4);
        g.scale(1, Math.cos(t * b.turn));
        g.fillStyle = b.color;
        g.fillRect(-b.size / 2, -b.size / 3, b.size, b.size * 0.66);
        g.restore();
      }
      if (alive) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, []);
  return <canvas ref={ref} aria-hidden className="fixed inset-0 pointer-events-none z-10" />;
};
