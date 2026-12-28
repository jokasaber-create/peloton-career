import { describe, it, expect } from 'vitest';
import { CINEMATIC_GRADE_SHADER, getPostProcessConfig } from '../../renderer/postProcess';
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

  it('exposes CINEMATIC_GRADE_SHADER with required uniforms and GLSL stages', () => {
    expect(CINEMATIC_GRADE_SHADER.uniforms).toHaveProperty('tDiffuse');
    expect(CINEMATIC_GRADE_SHADER.uniforms).toHaveProperty('uContrast');
    expect(CINEMATIC_GRADE_SHADER.uniforms).toHaveProperty('uSaturation');
    expect(CINEMATIC_GRADE_SHADER.uniforms).toHaveProperty('uVignette');
    expect(CINEMATIC_GRADE_SHADER.uniforms).toHaveProperty('uWarmth');
    expect(CINEMATIC_GRADE_SHADER.vertexShader).toContain('vUv = uv');
    expect(CINEMATIC_GRADE_SHADER.fragmentShader).toContain('uContrast');
    expect(CINEMATIC_GRADE_SHADER.fragmentShader).toContain('uVignette');
    expect(CINEMATIC_GRADE_SHADER.fragmentShader).toContain('gl_FragColor');
  });
});
