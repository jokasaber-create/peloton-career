/**
 * Procedural Web Audio soundscape: wind rush, road hum vs cobble rumble,
 * freehub ratchet clicks when coasting, crowd cheers near climbs/finish, and interval chimes.
 */
export class AudioEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private windGain: GainNode | null = null;
  private windFilter: BiquadFilterNode | null = null;
  private roadGain: GainNode | null = null;
  private roadFilter: BiquadFilterNode | null = null;
  private crowdGain: GainNode | null = null;
  private packGain: GainNode | null = null;
  private freehubAccum = 0;
  private enabled = false;
  muted = false;

  start() {
    if (this.enabled) {
      this.ctx?.resume().catch(() => {});
      return;
    }
    try {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;
      const ctx = new AudioCtx();
      this.ctx = ctx;

      const master = ctx.createGain();
      master.gain.value = this.muted ? 0 : 0.35;
      master.connect(ctx.destination);
      this.masterGain = master;

      // White noise buffer for wind, road, and crowd
      const bufSize = ctx.sampleRate * 2;
      const noiseBuf = ctx.createBuffer(1, bufSize, ctx.sampleRate);
      const data = noiseBuf.getChannelData(0);
      for (let i = 0; i < bufSize; i++) data[i] = Math.random() * 2 - 1;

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
      roadSrc.connect(roadFilter).connect(roadGain).connect(master);
      roadSrc.start();
      this.roadFilter = roadFilter;
      this.roadGain = roadGain;

      // Crowd ambience near arches / finish
      const crowdSrc = ctx.createBufferSource();
      crowdSrc.buffer = noiseBuf;
      crowdSrc.loop = true;
      const crowdFilter = ctx.createBiquadFilter();
      crowdFilter.type = 'bandpass';
      crowdFilter.frequency.value = 720;
      crowdFilter.Q.value = 1.6;
      const crowdGain = ctx.createGain();
      crowdGain.gain.value = 0;
      crowdSrc.connect(crowdFilter).connect(crowdGain).connect(master);
      crowdSrc.start();
      this.crowdGain = crowdGain;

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

      this.enabled = true;
    } catch {
      // Ignore blocked audio contexts
    }
  }

  /** Lowers the road and the crowd while the coach talks. */
  duck(on: boolean) {
    if (this.masterGain && this.ctx && !this.muted) this.masterGain.gain.setTargetAtTime(on ? 0.13 : 0.35, this.ctx.currentTime, on ? 0.08 : 0.3);
  }

  setMuted(m: boolean) {
    this.muted = m;
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(m ? 0 : 0.35, this.ctx.currentTime, 0.08);
    }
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
    this.windGain?.gain.setTargetAtTime(airNorm * airNorm * 0.26 * windExposure, t, 0.12);

    this.roadFilter?.frequency.setTargetAtTime(isCobbles ? 260 : 115, t, 0.06);
    this.roadGain?.gain.setTargetAtTime(spNorm * (isCobbles ? 0.34 : 0.07), t, 0.08);

    this.crowdGain?.gain.setTargetAtTime(Math.max(0, Math.min(1, crowdIntensity)) * 0.22, t, 0.25);

    const packNorm = Math.min(1, Math.max(0, nearbyRiders) / 14);
    this.packGain?.gain.setTargetAtTime(packNorm * spNorm * 0.085, t, 0.2);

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

  /** Eases wind, road, pack and crowd to silence while paused or held; the next update() brings them back. */
  fadeAmbient() {
    if (!this.enabled || !this.ctx) return;
    const t = this.ctx.currentTime;
    this.windGain?.gain.setTargetAtTime(0, t, 0.15);
    this.roadGain?.gain.setTargetAtTime(0, t, 0.15);
    this.crowdGain?.gain.setTargetAtTime(0, t, 0.15);
    this.packGain?.gain.setTargetAtTime(0, t, 0.15);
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
    if (this.ctx) {
      this.ctx.close().catch(() => {});
      this.ctx = null;
      this.enabled = false;
    }
  }
}
