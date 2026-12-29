import { afterEach, describe, expect, it, vi } from 'vitest';
import { getStageById, STAGES } from '../../data/stages';
import { AmbienceMixer, AmbientSound, planAmbience, surroundings } from '../../renderer/ambience';
import { CourseSpline } from '../CourseSpline';
import { placesOf, planLandscape, withPlaces } from '../landscape';

const ambienceOf = (id: string, scale: number) => {
  const stage = getStageById(id);
  const spline = new CourseSpline(stage, scale);
  const places = placesOf(stage.scenery, scale, spline.totalLengthM);
  const plan = withPlaces(planLandscape(stage.biome, spline.totalLengthM, 5, stage.landscape), places.stretches);
  const { at, sounds } = planAmbience(stage, spline, plan, places);
  return { at: (km: number) => at(km * 1000 * scale), sounds };
};

describe('what the country sounds like', () => {
  it.each([0.28, 0.56])('ties each sound to its place at scale %s', (scale) => {
    const polder = ambienceOf('polder-crosswind', scale);
    expect(polder.at(4).sheep).toBe(1);
    expect(polder.at(4).waves).toBeGreaterThan(0.7);
    expect(polder.at(12.6).church).toBeGreaterThan(0.7);
    expect(polder.at(4).church).toBe(0);
    const sierra = ambienceOf('sierra-summit', scale);
    expect(sierra.at(5).cicadas).toBeGreaterThan(0.3);
    expect(sierra.at(21).cicadas).toBe(0);
    expect(sierra.at(21).gusts).toBeGreaterThan(0.4);
    expect(sierra.at(5).gusts).toBe(0);
    expect(sierra.sounds).not.toContain('gulls');
    expect(ambienceOf('white-roads', scale).sounds).toContain('cicadas');
  });

  it('stays between silent and full on every course, without jumps', () => {
    for (const s of STAGES) {
      const { at } = ambienceOf(s.id, 0.28);
      let last = at(0);
      // The extremes of the whole course, checked once: hundreds of thousands of checks took longer than the sounds
      let [low, high, jump] = [0, 0, 0];
      for (let km = 0; km <= s.baseDistanceKm; km += 0.05) {
        const now = at(km);
        for (const [k, v] of Object.entries(now)) {
          low = Math.min(low, v);
          high = Math.max(high, v);
          jump = Math.max(jump, Math.abs(v - last[k as AmbientSound]!));
        }
        last = now;
      }
      expect(low, s.id).toBeGreaterThanOrEqual(0);
      expect(high, s.id).toBeLessThanOrEqual(1);
      expect(high, s.id).toBeGreaterThan(0);
      expect(jump, s.id).toBeLessThan(0.45);
    }
  });
});

describe('playing them', () => {
  afterEach(() => {
    surroundings.ambience = null;
  });

  it('makes only what the course needs, leaves the gulls at home in the rain and lets go of everything', () => {
    const started: Array<{ stop: ReturnType<typeof vi.fn> }> = [];
    const node = () => ({ connect: (n: unknown) => n, disconnect: vi.fn(), gain: { value: 0, setTargetAtTime: vi.fn() }, pan: { value: 0 } });
    const ctx = {
      currentTime: 0,
      createBuffer: (_c: number, n: number) => ({ getChannelData: () => new Float32Array(n) }),
      createGain: node,
      createStereoPanner: node,
      createBufferSource: () => {
        const src = { ...node(), start: vi.fn(), stop: vi.fn() };
        started.push(src);
        return src;
      },
    } as unknown as BaseAudioContext;
    surroundings.ambience = { sounds: ['gulls', 'sheep'], at: () => ({ gulls: 1, sheep: 1 }) };
    const wet = new AmbienceMixer(ctx, node() as unknown as AudioNode, true);
    wet.update();
    expect(started).toHaveLength(1);
    wet.dispose();
    expect(started[0].stop).toHaveBeenCalled();
  });
});
