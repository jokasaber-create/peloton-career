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

      this.enabled = true;
    } catch {
      // Ignore blocked audio contexts
    }
  }

  setMuted(m: boolean) {
    this.muted = m;
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(m ? 0 : 0.35, this.ctx.currentTime, 0.08);
    }
  }

  update(speedMs: number, isCobbles: boolean, coasting: boolean, crowdIntensity: number, dtSec: number) {
    if (!this.enabled || !this.ctx || this.muted) return;
    const t = this.ctx.currentTime;
    const spNorm = Math.min(1, speedMs / 18);

    this.windFilter?.frequency.setTargetAtTime(220 + spNorm * 680, t, 0.12);
    this.windGain?.gain.setTargetAtTime(spNorm * spNorm * 0.24, t, 0.12);

    this.roadFilter?.frequency.setTargetAtTime(isCobbles ? 260 : 115, t, 0.06);
    this.roadGain?.gain.setTargetAtTime(spNorm * (isCobbles ? 0.34 : 0.07), t, 0.08);

    this.crowdGain?.gain.setTargetAtTime(Math.max(0, Math.min(1, crowdIntensity)) * 0.22, t, 0.25);

    // Subtle freehub pawl clicks when coasting at speed
    if (coasting && speedMs > 4) {
      const clicksPerSec = Math.min(28, speedMs * 2.2);
      this.freehubAccum += dtSec * clicksPerSec;
      if (this.freehubAccum >= 1) {
        this.freehubAccum -= 1;
        this.playClick(2600 + Math.random() * 400, 0.035);
      }
    }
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
