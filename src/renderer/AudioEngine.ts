import { AmbienceMixer } from './ambience';
import { takeLoop } from './soundShelf';
import { cowbellLoop, crowdLoop, pinkLoop } from './soundSynth';

export type SoundLevel = 'low' | 'normal' | 'loud';
const LEVEL_GAIN: Record<SoundLevel, number> = { low: 0.85, normal: 1.9, loud: 2.8 };
const LEVEL_KEY = 'peloton-race-sound';

/** Straight up to 0.8, then ever flatter, so that nothing reaches the loudspeaker above 1. */
export function softCeiling(): Float32Array<ArrayBuffer> {
  const FROM = 0.8;
  const REACH = 1 - FROM;
  // The shaper reads -1 to 1 and holds its ends, so the bend has to be over by then
  return Float32Array.from({ length: 2001 }, (_, i) => {
    const x = i / 1000 - 1;
    const over = Math.abs(x) - FROM;
    return over <= 0 ? x : Math.sign(x) * (FROM + (REACH * over) / (over + REACH));
  });
}

const LOOP_RATE = 24000;
/** The loops every race needs. */
export const RACE_LOOPS = {
  noise: () => pinkLoop(LOOP_RATE, 5, 71),
  crowd1: () => crowdLoop(LOOP_RATE, 6.7, 17),
  crowd2: () => crowdLoop(LOOP_RATE, 7.4, 34),
};

export function getSoundLevel(): SoundLevel {
  try {
    const v = localStorage.getItem(LEVEL_KEY);
    return v === 'low' || v === 'loud' ? v : 'normal';
  } catch {
    return 'normal';
  }
}

export function saveSoundLevel(level: SoundLevel) {
  try {
    localStorage.setItem(LEVEL_KEY, level);
  } catch {
    // Not remembered then
  }
}

/**
 * Procedural Web Audio soundscape: wind rush, road hum vs cobble rumble,
 * freehub ratchet clicks when coasting, crowd cheers near climbs/finish, and interval chimes.
 */
export class AudioEngine {
  private ctx: BaseAudioContext | null = null;
  private masterGain: GainNode | null = null;
  private windGain: GainNode | null = null;
  private windFilter: BiquadFilterNode | null = null;
  private roadGain: GainNode | null = null;
  private roadFilter: BiquadFilterNode | null = null;
  /** Cobbles beat on the tyres: the road's own noise, pulsed. */
  private roadPulse: GainNode | null = null;
  private pulseOsc: OscillatorNode | null = null;
  private pulseDepth: GainNode | null = null;
  private crowdGain: GainNode | null = null;
  private crowdLeft: GainNode | null = null;
  private crowdRight: GainNode | null = null;
  private swellLeftSec = 0;
  private cheerLeftSec = 0;
  private rainGain: GainNode | null = null;
  private wetGain: GainNode | null = null;
  /** Rain on the road and on the helmet. */
  isRaining = false;
  private packGain: GainNode | null = null;
  private bellGain: GainNode | null = null;
  private motorGain: GainNode | null = null;
  private motorPan: StereoPannerNode | null = null;
  private motorOscs: OscillatorNode[] = [];
  private driveGain: GainNode | null = null;
  private driveFilter: BiquadFilterNode | null = null;
  private noise: AudioBuffer | null = null;
  private lastPassSec = -1;
  private level: SoundLevel = getSoundLevel();
  private isDucked = false;
  /** Spectators bring cowbells to the climbs. */
  hasCowbells = false;
  private country: AmbienceMixer | null = null;
  private freehubAccum = 0;
  private enabled = false;
  muted = false;

  /** `into` lets a recording be made without a sound card. */
  start(into?: BaseAudioContext) {
    if (this.enabled) {
      if (this.ctx && 'resume' in this.ctx) (this.ctx as AudioContext).resume().catch(() => {});
      return;
    }
    try {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx && !into) return;
      const ctx = into ?? new AudioCtx();
      this.ctx = ctx;

      const master = ctx.createGain();
      master.gain.value = this.masterTarget();
      // Everything at once (rain, cobbles, a full finish straight) is held together instead of distorting
      const glue = ctx.createDynamicsCompressor();
      glue.threshold.value = -16;
      glue.ratio.value = 4;
      glue.attack.value = 0.008;
      glue.release.value = 0.25;
      // A loud finish straight still ran a hair over the top: only what is above 0.8 is bent, the rest passes as it is
      const ceiling = ctx.createWaveShaper();
      ceiling.curve = softCeiling();
      master.connect(glue).connect(ceiling).connect(ctx.destination);
      this.masterGain = master;

      // White noise buffer for wind, road, and crowd
      const toBuffer = (data: Float32Array) => {
        const buf = ctx.createBuffer(1, data.length, LOOP_RATE);
        buf.getChannelData(0).set(data);
        return buf;
      };
      const noiseBuf = toBuffer(takeLoop('noise', RACE_LOOPS.noise));
      this.noise = noiseBuf;

      // Wind rush (bandpass noise)
      const windSrc = ctx.createBufferSource();
      windSrc.buffer = noiseBuf;
      windSrc.loop = true;
      const windFilter = ctx.createBiquadFilter();
      windFilter.type = 'bandpass';
      windFilter.frequency.value = 320;
      windFilter.Q.value = 0.8;
      const windGain = ctx.createGain();
      windGain.gain.value = 0;
      windSrc.connect(windFilter).connect(windGain).connect(master);
      windSrc.start();
      this.windFilter = windFilter;
      this.windGain = windGain;

      // Road / Cobble tire rumble (lowpass noise)
      const roadSrc = ctx.createBufferSource();
      roadSrc.buffer = noiseBuf;
      roadSrc.loop = true;
      const roadFilter = ctx.createBiquadFilter();
      roadFilter.type = 'lowpass';
      roadFilter.frequency.value = 140;
      const roadGain = ctx.createGain();
      roadGain.gain.value = 0;
      const roadPulse = ctx.createGain();
      const pulseOsc = ctx.createOscillator();
      pulseOsc.frequency.value = 40;
      const pulseDepth = ctx.createGain();
      pulseDepth.gain.value = 0;
      pulseOsc.connect(pulseDepth).connect(roadPulse.gain);
      pulseOsc.start();
      roadSrc.connect(roadFilter).connect(roadPulse).connect(roadGain).connect(master);
      this.roadPulse = roadPulse;
      this.pulseOsc = pulseOsc;
      this.pulseDepth = pulseDepth;
      roadSrc.start();
      this.roadFilter = roadFilter;
      this.roadGain = roadGain;

      // The crowd on either side of the road, two different ones so it is wide and never in step
      const crowdGain = ctx.createGain();
      crowdGain.gain.value = 0;
      const crowdSide = (loop: 'crowd1' | 'crowd2', pan: number) => {
        const src = ctx.createBufferSource();
        src.buffer = toBuffer(takeLoop(loop, RACE_LOOPS[loop]));
        src.loop = true;
        const swell = ctx.createGain();
        swell.gain.value = 0.8;
        const where = ctx.createStereoPanner();
        where.pan.value = pan;
        src.connect(swell).connect(where).connect(crowdGain);
        src.start();
        return swell;
      };
      this.crowdLeft = crowdSide('crowd1', -0.6);
      this.crowdRight = crowdSide('crowd2', 0.6);
      if (this.hasCowbells) {
        const bells = ctx.createBufferSource();
        bells.buffer = toBuffer(cowbellLoop(LOOP_RATE, 5.3, 23));
        bells.loop = true;
        const bellGain = ctx.createGain();
        bellGain.gain.value = 0.5;
        bells.connect(bellGain).connect(crowdGain);
        bells.start();
        this.bellGain = bellGain;
      }
      crowdGain.connect(master);
      this.crowdGain = crowdGain;

      // The TV motorbike: two detuned cylinders through an exhaust
      const motorGain = ctx.createGain();
      motorGain.gain.value = 0;
      const exhaust = ctx.createBiquadFilter();
      exhaust.type = 'lowpass';
      exhaust.frequency.value = 330;
      exhaust.Q.value = 1.4;
      const motorPan = ctx.createStereoPanner();
      this.motorOscs = [0, 1].map((i) => {
        const osc = ctx.createOscillator();
        osc.type = i ? 'square' : 'sawtooth';
        osc.frequency.value = i ? 34 : 68;
        const g = ctx.createGain();
        g.gain.value = i ? 0.35 : 0.5;
        osc.connect(g).connect(exhaust);
        osc.start();
        return osc;
      });
      exhaust.connect(motorGain).connect(motorPan).connect(master);
      this.motorGain = motorGain;
      this.motorPan = motorPan;

      // Chain and tyres of his own bike: rises with the effort
      const driveSrc = ctx.createBufferSource();
      driveSrc.buffer = noiseBuf;
      driveSrc.loop = true;
      const driveFilter = ctx.createBiquadFilter();
      driveFilter.type = 'bandpass';
      driveFilter.frequency.value = 1500;
      driveFilter.Q.value = 5;
      const driveGain = ctx.createGain();
      driveGain.gain.value = 0;
      driveSrc.connect(driveFilter).connect(driveGain).connect(master);
      driveSrc.start(0, 1.7);
      this.driveFilter = driveFilter;
      this.driveGain = driveGain;

      // Subtle peloton tire/wheel chorus when surrounded by the pack
      const packSrc = ctx.createBufferSource();
      packSrc.buffer = noiseBuf;
      packSrc.loop = true;
      const packFilter = ctx.createBiquadFilter();
      packFilter.type = 'bandpass';
      packFilter.frequency.value = 380;
      packFilter.Q.value = 1.1;
      const packGain = ctx.createGain();
      packGain.gain.value = 0;
      packSrc.connect(packFilter).connect(packGain).connect(master);
      packSrc.start();
      this.packGain = packGain;

      if (this.isRaining) {
        const wetBand = (type: BiquadFilterType, hz: number) => {
          const src = ctx.createBufferSource();
          src.buffer = noiseBuf;
          src.loop = true;
          const filter = ctx.createBiquadFilter();
          filter.type = type;
          filter.frequency.value = hz;
          const gain = ctx.createGain();
          gain.gain.value = 0;
          src.connect(filter).connect(gain).connect(master);
          src.start(0, type === 'highpass' ? 0.4 : 1.3);
          return gain;
        };
        this.rainGain = wetBand('highpass', 2500);
        this.wetGain = wetBand('bandpass', 1800);
      }

      this.country = new AmbienceMixer(ctx, master, this.isRaining);
      this.enabled = true;
    } catch {
      // Ignore blocked audio contexts
    }
  }

  private masterTarget(): number {
    return this.muted ? 0 : LEVEL_GAIN[this.level] * (this.isDucked ? 0.4 : 1);
  }

  private applyMaster(ease: number) {
    if (this.masterGain && this.ctx) this.masterGain.gain.setTargetAtTime(this.masterTarget(), this.ctx.currentTime, ease);
  }

  /** Lowers the road and the crowd while the coach talks. */
  duck(on: boolean) {
    this.isDucked = on;
    this.applyMaster(on ? 0.08 : 0.3);
  }

  setLevel(level: SoundLevel) {
    this.level = level;
    this.applyMaster(0.08);
  }

  setMuted(m: boolean) {
    this.muted = m;
    this.applyMaster(0.08);
  }

  /** The motorbike `aheadM` in front (negative: behind), and how hard he pedals as a share of his threshold. */
  updateNear(aheadM: number | null, speedMs: number, effort: number, cadence: number) {
    if (!this.enabled || !this.ctx || this.muted) return;
    const t = this.ctx.currentTime;
    const near = aheadM === null ? 0 : 1 / (1 + Math.pow(aheadM / 11, 2));
    this.motorGain?.gain.setTargetAtTime(near * 0.09, t, 0.25);
    this.motorPan?.pan.setTargetAtTime(0.25 + near * 0.4, t, 0.3);
    const revs = 58 + (speedMs % 6.5) * 6 + speedMs * 0.9;
    this.motorOscs[0]?.frequency.setTargetAtTime(revs, t, 0.35);
    this.motorOscs[1]?.frequency.setTargetAtTime(revs / 2 + 0.7, t, 0.35);
    const push = Math.max(0, Math.min(1.8, effort));
    this.driveGain?.gain.setTargetAtTime(cadence < 20 ? 0 : 0.016 + push * 0.05, t, 0.15);
    this.driveFilter?.frequency.setTargetAtTime(1000 + cadence * 5 + push * 260, t, 0.15);
  }

  /** A rider coming past, or passed: air and wheels sweeping by. `pan` is -1 for the left side. */
  playPass(pan: number, closingMs: number) {
    if (!this.enabled || !this.ctx || !this.masterGain || !this.noise || this.muted) return;
    const now = this.ctx.currentTime;
    if (now - this.lastPassSec < 0.35) return;
    this.lastPassSec = now;
    const len = Math.max(0.35, Math.min(0.9, 1.6 / Math.max(0.5, closingMs)));
    const src = this.ctx.createBufferSource();
    src.buffer = this.noise;
    const f = this.ctx.createBiquadFilter();
    f.type = 'bandpass';
    f.Q.value = 1.3;
    f.frequency.setValueAtTime(500, now);
    f.frequency.linearRampToValueAtTime(1050, now + len * 0.45);
    f.frequency.linearRampToValueAtTime(420, now + len);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0, now);
    g.gain.linearRampToValueAtTime(Math.min(0.85, 0.3 + closingMs * 0.1), now + len * 0.45);
    g.gain.linearRampToValueAtTime(0, now + len);
    const p = this.ctx.createStereoPanner();
    p.pan.value = Math.max(-0.8, Math.min(0.8, pan));
    src.connect(f).connect(g).connect(p).connect(this.masterGain);
    src.start(now, Math.random() * 3, len + 0.05);
  }

  update(
    speedMs: number,
    isCobbles: boolean,
    coasting: boolean,
    crowdIntensity: number,
    dtSec: number,
    draftFactor = 0,
    headwindMs = 0,
    nearbyRiders = 0
  ) {
    if (!this.enabled || !this.ctx || this.muted) return;
    const t = this.ctx.currentTime;
    const spNorm = Math.min(1, speedMs / 18);
    const airSpeedMs = Math.max(0, speedMs + headwindMs);
    const airNorm = Math.min(1, airSpeedMs / 20);
    const windExposure = Math.max(0.25, 1 - Math.max(0, Math.min(0.6, draftFactor)) * 1.2);

    this.windFilter?.frequency.setTargetAtTime(200 + airNorm * 680 * (0.45 + 0.55 * windExposure), t, 0.12);
    this.windGain?.gain.setTargetAtTime(airNorm * airNorm * 0.42 * windExposure, t, 0.12);

    this.roadFilter?.frequency.setTargetAtTime(isCobbles ? 260 : 115, t, 0.06);
    this.roadGain?.gain.setTargetAtTime(spNorm * (isCobbles ? 0.36 : 0.12), t, 0.08);

    this.pulseOsc?.frequency.setTargetAtTime(Math.max(25, Math.min(60, speedMs / 0.14)), t, 0.1);
    this.roadPulse?.gain.setTargetAtTime(isCobbles ? 0.75 : 1, t, 0.06);
    this.pulseDepth?.gain.setTargetAtTime(isCobbles ? 0.25 : 0, t, 0.06);

    this.rainGain?.gain.setTargetAtTime(0.17, t, 0.4);
    this.wetGain?.gain.setTargetAtTime(spNorm * 0.18, t, 0.12);

    this.cheerLeftSec = Math.max(0, this.cheerLeftSec - dtSec);
    this.crowdGain?.gain.setTargetAtTime(Math.max(0, Math.min(1, crowdIntensity)) * 0.4 * (this.cheerLeftSec > 0 ? 1.4 : 1), t, 0.25);
    this.swellLeftSec -= dtSec;
    if (this.swellLeftSec <= 0) {
      this.swellLeftSec = 2 + Math.random() * 2;
      this.crowdLeft?.gain.setTargetAtTime(0.6 + Math.random() * 0.4, t, 0.9);
      this.crowdRight?.gain.setTargetAtTime(0.6 + Math.random() * 0.4, t, 0.9);
      this.bellGain?.gain.setTargetAtTime(0.25 + Math.random() * 0.5, t, 0.6);
    }

    const packNorm = Math.min(1, Math.max(0, nearbyRiders) / 14);
    this.packGain?.gain.setTargetAtTime(packNorm * spNorm * 0.17, t, 0.2);

    this.country?.update();

    // Subtle freehub pawl clicks when coasting at speed
    if (coasting && speedMs > 4) {
      const clicksPerSec = Math.min(28, speedMs * 2.2);
      this.freehubAccum += dtSec * clicksPerSec;
      if (this.freehubAccum >= 1) {
        this.freehubAccum = Math.min(0.99, this.freehubAccum - 1);
        this.playClick(2600 + Math.random() * 400, 0.035);
      }
    }
  }

  /** The crowd shouts louder for a moment. */
  cheer(sec = 3) {
    this.cheerLeftSec = Math.max(this.cheerLeftSec, sec);
  }

  /** Eases wind, road, pack and crowd to silence while paused or held; the next update() brings them back. */
  fadeAmbient() {
    if (!this.enabled || !this.ctx) return;
    const t = this.ctx.currentTime;
    this.windGain?.gain.setTargetAtTime(0, t, 0.15);
    this.roadGain?.gain.setTargetAtTime(0, t, 0.15);
    this.crowdGain?.gain.setTargetAtTime(0, t, 0.15);
    this.packGain?.gain.setTargetAtTime(0, t, 0.15);
    this.motorGain?.gain.setTargetAtTime(0, t, 0.15);
    this.driveGain?.gain.setTargetAtTime(0, t, 0.15);
    this.rainGain?.gain.setTargetAtTime(0, t, 0.15);
    this.wetGain?.gain.setTargetAtTime(0, t, 0.15);
    this.country?.fade();
  }

  playBeep(freq = 660, duration = 0.12, gainVal = 0.16) {
    if (!this.enabled || !this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(freq, now);
    g.gain.setValueAtTime(gainVal, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + duration);
    osc.connect(g).connect(this.masterGain);
    osc.start(now);
    osc.stop(now + duration);
  }

  /** Crisp countdown beep for workout interval transitions and sprint launches. */
  playCountdownTick(isFinal = false) {
    this.playBeep(isFinal ? 1040 : 740, isFinal ? 0.24 : 0.11, isFinal ? 0.22 : 0.15);
  }

  /** Two short tones, higher and rising for good news, low and falling for bad. */
  playRadio(kind: 'info' | 'good' | 'alert') {
    const [first, second] = kind === 'good' ? [620, 830] : kind === 'alert' ? [760, 560] : [540, 540];
    this.playTone(first, 0, 0.07, 0.09);
    this.playTone(second, 0.09, 0.09, 0.09);
  }

  /** The bell for the last kilometre: three strokes that ring out. */
  playBell() {
    for (let k = 0; k < 3; k++) {
      this.playTone(1180, k * 0.42, 0.9, 0.12);
      this.playTone(1180 * 2.76, k * 0.42, 0.35, 0.04);
    }
  }

  /** Crisp mechanical derailleur click when changing gears. */
  playShiftClick() {
    if (!this.enabled || !this.ctx || !this.masterGain || this.muted) return;
    this.playClick(1950, 0.045);
    this.playTone(3200, 0.018, 0.022, 0.03);
  }

  /** Bright rising 2-note chime when entering a timed Free Ride sprint or KOM segment. */
  playSegmentStart() {
    if (!this.enabled || !this.ctx || !this.masterGain || this.muted) return;
    this.playTone(660, 0, 0.11, 0.14);
    this.playTone(990, 0.10, 0.18, 0.16);
  }

  private playTone(freq: number, delaySec: number, durationSec: number, vol: number) {
    if (!this.enabled || !this.ctx || !this.masterGain || this.muted) return;
    const at = this.ctx.currentTime + delaySec;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(freq, at);
    g.gain.setValueAtTime(0, at);
    g.gain.linearRampToValueAtTime(vol, at + 0.008);
    g.gain.exponentialRampToValueAtTime(0.001, at + durationSec);
    osc.connect(g).connect(this.masterGain);
    osc.start(at);
    osc.stop(at + durationSec + 0.02);
  }

  playObjectiveChime() {
    if (!this.enabled || !this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;

    const osc1 = this.ctx.createOscillator();
    const g1 = this.ctx.createGain();
    osc1.type = 'sine';
    osc1.frequency.setValueAtTime(660, now);
    g1.gain.setValueAtTime(0.14, now);
    g1.gain.exponentialRampToValueAtTime(0.001, now + 0.18);
    osc1.connect(g1).connect(this.masterGain);
    osc1.start(now);
    osc1.stop(now + 0.19);

    const osc2 = this.ctx.createOscillator();
    const g2 = this.ctx.createGain();
    osc2.type = 'sine';
    osc2.frequency.setValueAtTime(880, now + 0.11);
    g2.gain.setValueAtTime(0.16, now + 0.11);
    g2.gain.exponentialRampToValueAtTime(0.001, now + 0.36);
    osc2.connect(g2).connect(this.masterGain);
    osc2.start(now + 0.11);
    osc2.stop(now + 0.37);
  }

  private playClick(freq: number, vol: number) {
    if (!this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(freq, now);
    g.gain.setValueAtTime(vol, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.015);
    osc.connect(g).connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.018);
  }

  dispose() {
    this.country?.dispose();
    this.country = null;
    if (this.ctx) {
      if ('close' in this.ctx) (this.ctx as AudioContext).close().catch(() => {});
      this.ctx = null;
      this.enabled = false;
    }
  }
}
