/** Short sounds for the menus. Made on the spot, so nothing has to be loaded. */
let ctx: AudioContext | null = null;
let out: GainNode | null = null;

const MUTE_KEY = 'peloton-muted';

export function isSoundMuted(): boolean {
  try {
    return localStorage.getItem(MUTE_KEY) === '1';
  } catch {
    return false;
  }
}

export function setSoundMuted(muted: boolean) {
  try {
    localStorage.setItem(MUTE_KEY, muted ? '1' : '0');
  } catch {
    // Not remembered then
  }
}

function ready(): { ctx: AudioContext; out: GainNode } | null {
  if (isSoundMuted() || typeof window === 'undefined' || !window.AudioContext) return null;
  try {
    if (!ctx || !out) {
      ctx = new AudioContext();
      out = ctx.createGain();
      out.gain.value = 0.4;
      out.connect(ctx.destination);
    }
    void ctx.resume().catch(() => {});
    return { ctx, out };
  } catch {
    return null;
  }
}

function tone(freq: number, delay: number, length: number, vol: number, type: OscillatorType = 'sine', slideTo?: number) {
  const a = ready();
  if (!a) return;
  const at = a.ctx.currentTime + delay;
  const osc = a.ctx.createOscillator();
  const g = a.ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, at);
  if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, at + length);
  g.gain.setValueAtTime(0, at);
  g.gain.linearRampToValueAtTime(vol, at + 0.006);
  g.gain.exponentialRampToValueAtTime(0.001, at + length);
  osc.connect(g).connect(a.out);
  osc.start(at);
  osc.stop(at + length + 0.02);
}

function noise(delay: number, length: number, vol: number, cutoff: number) {
  const a = ready();
  if (!a) return;
  const at = a.ctx.currentTime + delay;
  const buf = a.ctx.createBuffer(1, Math.ceil(a.ctx.sampleRate * length), a.ctx.sampleRate);
  const d = buf.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / d.length) ** 2;
  const src = a.ctx.createBufferSource();
  src.buffer = buf;
  const f = a.ctx.createBiquadFilter();
  f.type = 'lowpass';
  f.frequency.value = cutoff;
  const g = a.ctx.createGain();
  g.gain.value = vol;
  src.connect(f).connect(g).connect(a.out);
  src.start(at);
}

const MAJOR = [523.25, 659.25, 783.99, 1046.5];

export const uiSound = {
  /** The place lands on the page. */
  slam() {
    tone(120, 0, 0.45, 0.7, 'sine', 42);
    noise(0, 0.16, 0.5, 900);
  },
  /** One line of earnings; `step` moves the pitch up as the total grows. */
  coin(step = 0) {
    const f = 880 * 2 ** (Math.min(step, 9) / 12);
    tone(f, 0, 0.09, 0.14, 'triangle');
    tone(f * 1.5, 0.06, 0.22, 0.12, 'triangle');
  },
  fanfare(win: boolean) {
    const notes = win ? [0, 0, 0, 1, 2, 3] : [0, 1, 2];
    const when = win ? [0, 0.13, 0.26, 0.42, 0.58, 0.74] : [0, 0.14, 0.28];
    notes.forEach((k, i) => {
      const len = i === notes.length - 1 ? 1.1 : 0.2;
      tone(MAJOR[k], when[i], len, 0.16, 'triangle');
      tone(MAJOR[k] / 2, when[i], len, 0.12, 'square');
    });
  },
  /** A rewarding ascending crystalline chime when earning or spending skill points. */
  skillPoint(step = 0) {
    const mult = 2 ** (Math.min(Math.max(0, step), 6) / 12);
    const notes = [1046.5, 1318.51, 1567.98];
    notes.forEach((f, i) => {
      tone(f * mult, i * 0.055, 0.28, 0.13, 'triangle');
      tone(f * 2 * mult, i * 0.055 + 0.015, 0.34, 0.05, 'sine');
    });
  },
  /** A challenge or skill level is reached. */
  unlock() {
    MAJOR.forEach((f, i) => tone(f, i * 0.07, 0.5, 0.14));
    tone(2093, 0.3, 0.7, 0.05);
  },
  /** Ratchet, click, ring: a new part on the bike. */
  fit() {
    for (let i = 0; i < 7; i++) noise(i * 0.05, 0.02, 0.35, 5200);
    noise(0.4, 0.09, 0.8, 1400);
    tone(180, 0.4, 0.18, 0.4, 'sine', 80);
    tone(1318.5, 0.48, 0.8, 0.1);
    tone(1975.5, 0.52, 0.9, 0.07);
  },
};
