import { describe, it, expect } from 'vitest';
import { COMPOSITE_FRAG, getPostProcessConfig } from '../../renderer/postProcess';
import type { StageWeather } from '../../data/weather';

const WEATHERS: StageWeather[] = ['sunny', 'golden', 'overcast', 'rain', 'mist'];

describe('Iteration 115 — broadcast post-processing pipeline', () => {
  it('returns finite, bounded config values for every weather preset', () => {
    for (const w of WEATHERS) {
      const cfg = getPostProcessConfig(w);
      expect(Number.isFinite(cfg.bloomStrength)).toBe(true);
      expect(Number.isFinite(cfg.bloomThreshold)).toBe(true);
      expect(Number.isFinite(cfg.bloomRadius)).toBe(true);
      expect(Number.isFinite(cfg.contrast)).toBe(true);
      expect(Number.isFinite(cfg.saturation)).toBe(true);
      expect(Number.isFinite(cfg.vignette)).toBe(true);
      expect(Number.isFinite(cfg.warmth)).toBe(true);

      expect(cfg.bloomStrength).toBeGreaterThan(0);
      expect(cfg.bloomStrength).toBeLessThan(0.5);
      expect(cfg.bloomThreshold).toBeGreaterThanOrEqual(0.85);
      expect(cfg.bloomRadius).toBeGreaterThan(0);
      expect(cfg.contrast).toBeGreaterThanOrEqual(1.0);
      expect(cfg.vignette).toBeGreaterThanOrEqual(0);
      expect(cfg.vignette).toBeLessThan(0.35);
    }
  });

  it('gives golden hour warmer grade and stronger bloom than overcast and rain', () => {
    const golden = getPostProcessConfig('golden');
    const overcast = getPostProcessConfig('overcast');
    const rain = getPostProcessConfig('rain');
    expect(golden.bloomStrength).toBeGreaterThan(overcast.bloomStrength);
    expect(golden.bloomStrength).toBeGreaterThan(rain.bloomStrength);
    expect(golden.warmth).toBeGreaterThan(overcast.warmth);
    expect(golden.warmth).toBeGreaterThan(rain.warmth);
  });

  it('returns fresh defensive copies so callers cannot mutate presets', () => {
    const a = getPostProcessConfig('sunny');
    a.bloomStrength = 999;
    const b = getPostProcessConfig('sunny');
    expect(b.bloomStrength).not.toBe(999);
  });

  it('stays close to the plain picture, so dropping the pass on a slow machine is not seen', () => {
    for (const w of WEATHERS) {
      const cfg = getPostProcessConfig(w);
      expect(cfg.contrast).toBeLessThanOrEqual(1.02);
      expect(Math.abs(cfg.saturation - 1)).toBeLessThanOrEqual(0.03);
      expect(cfg.vignette).toBeLessThanOrEqual(0.08);
      expect(Math.abs(cfg.warmth)).toBeLessThanOrEqual(0.02);
    }
  });

  it('grades the finished picture without a second tone mapping', () => {
    for (const u of ['uContrast', 'uSaturation', 'uVignette', 'uWarmth', 'gl_FragColor']) expect(COMPOSITE_FRAG).toContain(u);
    expect(COMPOSITE_FRAG).not.toMatch(/aces|exposure/i);
  });
});
