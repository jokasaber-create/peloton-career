import type { CourseSpline } from '../engine/CourseSpline';
import type { Places, Stretch } from '../engine/landscape';
import type { SceneryLandmark, StageDefinition } from '../types/game';
import { landLookOf } from './landscapeLooks';
import { takeLoop } from './soundShelf';
import { churchBellLoop, cicadaLoop, grazingLoop, gullLoop, gustLoop, sheepLoop, waveLoop } from './soundSynth';

export type AmbientSound = 'waves' | 'gulls' | 'cicadas' | 'church' | 'sheep' | 'cows' | 'gusts';
export type AmbientLevels = Partial<Record<AmbientSound, number>>;

/** What can be heard at a place on the course, 0 to 1 for each sound. */
export interface Ambience {
  sounds: AmbientSound[];
  at: (distM: number) => AmbientLevels;
}

/** Heard from this far before a place to this far after it. */
const NEAR_M = 160;
const WITH_BELL: SceneryLandmark[] = ['chapel', 'bellTower', 'abbey', 'dome', 'flandersChapel'];
const WITH_GULLS: SceneryLandmark[] = ['harbour', 'lighthouse'];
const WITH_SHEEP: SceneryLandmark[] = ['dyke', 'hut'];
const step = (a: number, b: number, x: number) => {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

export function planAmbience(stage: StageDefinition, spline: CourseSpline, plan: Stretch[], places: Places): Ambience {
  const land = landLookOf(stage);
  // Real metres, whatever the length ridden
  const heightAt = (distM: number) => spline.sampleAtDistance(distM).position.y / spline.scaleFactor;
  const heights = Array.from({ length: 41 }, (_, i) => heightAt((i / 40) * spline.totalLengthM));
  const [low, high] = [Math.min(...heights), Math.max(...heights)];
  const isCoast = stage.biome === 'coastal';
  const isHot = land?.key === 'tuscany' || land?.key === 'sierra' || land?.key === 'provence';
  const isMountain = stage.biome === 'alpine';
  /** Nearest first: 1 beside it, 0 out of earshot. */
  const closeTo = (kinds: SceneryLandmark[], distM: number) => Math.max(0, ...places.landmarks.filter((l) => kinds.includes(l.kind)).map((l) => 1 - step(NEAR_M * 0.4, NEAR_M, Math.abs(l.atM - distM))));
  /** How much this kind of country is around, fading over its borders. */
  const country = (kinds: Array<Stretch['kind']>, distM: number) => Math.max(0, ...plan.filter((s) => kinds.includes(s.kind)).map((s) => step(s.fromM - 60, s.fromM + 20, distM) * (1 - step(s.toM - 20, s.toM + 60, distM))));
  const at = (distM: number): AmbientLevels => {
    const y = heightAt(distM);
    const up = high - low > 25 ? (y - low) / (high - low) : 0;
    const out: AmbientLevels = {};
    if (isCoast) {
      const shore = 1 - 0.8 * step(8, 45, y);
      out.waves = shore;
      out.gulls = Math.max(0.4 * shore, closeTo(WITH_GULLS, distM));
      out.sheep = Math.max(closeTo(WITH_SHEEP, distM), stage.id === 'polder-crosswind' ? 0.35 * country(['open'], distM) : 0);
    } else {
      out.sheep = closeTo(WITH_SHEEP, distM);
      // The high open ground belongs to the wind
      if (high - low > 25) out.gusts = step(0.62, 0.9, up) * (isMountain ? 0.5 + 0.5 * country(['open'], distM) : country(['open'], distM));
    }
    if (isHot) out.cicadas = Math.max(0.5, country(['wood', 'avenue', 'hedges'], distM)) * (1 - 0.6 * country(['village'], distM)) * (isMountain ? 1 - step(0.55, 0.85, up) : 1);
    if (land?.key === 'highlands') out.sheep = Math.max(out.sheep ?? 0, 0.35 * country(['open'], distM));
    if (land?.key === 'pyrenees') out.sheep = Math.max(out.sheep ?? 0, 0.32 * country(['open'], distM));
    if (isMountain && land?.livestock !== 'sheep') out.cows = country(['open'], distM) * (1 - step(0.8, 0.95, up));
    out.church = Math.max(0.8 * country(['village'], distM), closeTo(WITH_BELL, distM));
    return out;
  };
  const heard = new Set<AmbientSound>();
  for (let d = 0; d <= spline.totalLengthM; d += 40) for (const [k, v] of Object.entries(at(d))) if (v > 0.02) heard.add(k as AmbientSound);
  return { sounds: [...heard], at };
}

/** Where the rider is, for the ears: the scene sets it with every frame and the sound engine reads it. */
export const surroundings: { ambience: Ambience | null; distM: number } = { ambience: null, distM: 0 };

interface Voice {
  make: (rate: number) => Float32Array;
  /** Gain at full level, all of them far below the coach. */
  gain: number;
  pan: number;
  /** Stays away when it rains. */
  isFairWeather?: boolean;
}
export const VOICES: Record<AmbientSound, Voice> = {
  waves: { make: (r) => waveLoop(r, 17, 31), gain: 0.075, pan: 0.45 },
  gulls: { make: (r) => gullLoop(r, 19, 47), gain: 0.065, pan: 0.35, isFairWeather: true },
  cicadas: { make: (r) => cicadaLoop(r, 7, 13), gain: 0.04, pan: 0, isFairWeather: true },
  church: { make: (r) => churchBellLoop(r, 23, 19), gain: 0.06, pan: -0.35 },
  sheep: { make: (r) => sheepLoop(r, 16, 29), gain: 0.06, pan: -0.4 },
  cows: { make: (r) => grazingLoop(r, 11, 37), gain: 0.07, pan: -0.3 },
  gusts: { make: (r) => gustLoop(r, 13, 53), gain: 0.07, pan: 0 },
};
const LOOP_RATE = 24000;
const audible = (ambience: Ambience, isRaining: boolean) => ambience.sounds.filter((s) => !(isRaining && VOICES[s].isFairWeather));
/** Seconds for a sound to come and go. */
const EASE_SEC = 1.4;
const LISTEN_EVERY_SEC = 0.25;

/** The loops of a course, for `prepareLoops`. */
export const ambientLoops = (ambience: Ambience, isRaining: boolean) =>
  audible(ambience, isRaining).map((s): [string, () => Float32Array] => [s, () => VOICES[s].make(LOOP_RATE)]);

/** Plays the sounds of the country round the rider into the race sound, whose level, mute and ducking they follow. */
export class AmbienceMixer {
  private readonly nodes = new Map<AmbientSound, { src: AudioBufferSourceNode; gain: GainNode }>();
  private ambience: Ambience | null = null;
  private listenedSec = -1;

  constructor(private readonly ctx: BaseAudioContext, private readonly out: AudioNode, private readonly isRaining: boolean) {}

  update() {
    const { ambience, distM } = surroundings;
    if (ambience !== this.ambience) {
      this.dispose();
      this.ambience = ambience;
      if (ambience) audible(ambience, this.isRaining).forEach((s) => this.add(s));
    }
    const now = this.ctx.currentTime;
    if (!ambience || now - this.listenedSec < LISTEN_EVERY_SEC) return;
    this.listenedSec = now;
    const levels = ambience.at(distM);
    for (const [sound, { gain }] of this.nodes) gain.gain.setTargetAtTime((levels[sound] ?? 0) * VOICES[sound].gain, now, EASE_SEC);
  }

  /** Quiet while the race is held; the next update brings them back. */
  fade() {
    this.listenedSec = -1;
    for (const { gain } of this.nodes.values()) gain.gain.setTargetAtTime(0, this.ctx.currentTime, 0.15);
  }

  dispose() {
    for (const { src, gain } of this.nodes.values()) {
      src.stop();
      src.disconnect();
      gain.disconnect();
    }
    this.nodes.clear();
    this.ambience = null;
  }

  private add(sound: AmbientSound) {
    const voice = VOICES[sound];
    const data = takeLoop(sound, () => voice.make(LOOP_RATE));
    const buffer = this.ctx.createBuffer(1, data.length, LOOP_RATE);
    buffer.getChannelData(0).set(data);
    const src = this.ctx.createBufferSource();
    src.buffer = buffer;
    src.loop = true;
    const gain = this.ctx.createGain();
    gain.gain.value = 0;
    const where = this.ctx.createStereoPanner();
    where.pan.value = voice.pan;
    src.connect(gain).connect(where).connect(this.out);
    src.start();
    this.nodes.set(sound, { src, gain });
  }
}
