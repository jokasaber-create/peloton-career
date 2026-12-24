/** Loops for the race soundscape, made from scratch so nothing has to be downloaded. */

function seeded(seed: number): () => number {
  let s = seed;
  return () => {
    s = (s * 16807) % 2147483647;
    return s / 2147483647;
  };
}

/** Two-pole resonator. */
function resonate(input: Float32Array, hz: number, q: number, rate: number, out: Float32Array, gain: number) {
  const w = (2 * Math.PI * hz) / rate;
  const r = Math.exp(-w / (2 * q));
  const b = 2 * r * Math.cos(w);
  const c = -r * r;
  const g = (1 - r) * gain * 2;
  let y1 = 0;
  let y2 = 0;
  for (let i = 0; i < input.length; i++) {
    const y = g * input[i] + b * y1 + c * y2;
    y2 = y1;
    y1 = y;
    out[i] += y;
  }
}

function level(buf: Float32Array, rms: number) {
  let sum = 0;
  for (let i = 0; i < buf.length; i++) sum += buf[i] * buf[i];
  const k = rms / Math.max(1e-6, Math.sqrt(sum / buf.length));
  // Soft ceiling: single loud shouts must not stick out
  for (let i = 0; i < buf.length; i++) buf[i] = Math.tanh(buf[i] * k * 1.4) / 1.4;
  return buf;
}

const VOWELS = [
  [760, 1200, 2650],
  [560, 1750, 2550],
  [520, 920, 2450],
  [420, 2100, 2800],
];

/**
 * A crowd: people calling out one over the other, clapping in between.
 * Everything wraps around the end, so the loop has no seam.
 */
export function crowdLoop(rate: number, seconds: number, seed: number, people = 95, claps = 150): Float32Array {
  const rnd = seeded(seed);
  const n = Math.floor(rate * seconds);
  const out = new Float32Array(n);
  for (let p = 0; p < people; p++) {
    const len = Math.floor(rate * (0.28 + rnd() * rnd() * 1.1));
    const at = Math.floor(rnd() * n);
    const child = rnd() > 0.85;
    const woman = rnd() > 0.55;
    const f0 = child ? 330 + rnd() * 120 : woman ? 230 + rnd() * 110 : 130 + rnd() * 90;
    const rise = rnd() * 0.35;
    const vowel = VOWELS[Math.floor(rnd() * VOWELS.length)];
    const size = child ? 1.2 : woman ? 1.1 : 0.95;
    const src = new Float32Array(len);
    let phase = rnd();
    const wob = 4.5 + rnd() * 2.5;
    for (let i = 0; i < len; i++) {
      const u = i / len;
      // A shout jumps up and sinks at the end
      const f = f0 * (1 + rise * Math.sin(Math.min(1, u * 1.6) * Math.PI) - 0.14 * u + 0.018 * Math.sin((i / rate) * wob * 6.283));
      phase += f / rate;
      if (phase >= 1) phase -= 1;
      const env = Math.min(1, u * 14) * Math.min(1, (1 - u) * 5);
      src[i] = ((1 - 2 * phase) * 0.8 + (rnd() * 2 - 1) * 0.22) * env;
    }
    const voice = new Float32Array(len);
    resonate(src, vowel[0] * size, 6, rate, voice, 1);
    resonate(src, vowel[1] * size, 9, rate, voice, 0.62);
    resonate(src, vowel[2] * size, 10, rate, voice, 0.3);
    // Some stand close, most are further back
    const near = 0.25 + rnd() * rnd() * 0.9;
    for (let i = 0; i < len; i++) out[(at + i) % n] += voice[i] * near;
  }
  for (let c = 0; c < claps; c++) {
    const at = Math.floor(rnd() * n);
    const len = Math.floor(rate * 0.022);
    const src = new Float32Array(len);
    for (let i = 0; i < len; i++) src[i] = (rnd() * 2 - 1) * Math.exp(-i / (rate * 0.0035));
    const hand = new Float32Array(len);
    resonate(src, 950 + rnd() * 900, 2.2, rate, hand, 1);
    const near = 0.1 + rnd() * rnd() * 0.45;
    for (let i = 0; i < len; i++) out[(at + i) % n] += hand[i] * near;
  }
  return level(out, 0.16);
}

/** Cowbells shaken by the roadside, each at its own pace. */
export function cowbellLoop(rate: number, seconds: number, seed: number): Float32Array {
  const rnd = seeded(seed);
  const n = Math.floor(rate * seconds);
  const out = new Float32Array(n);
  for (let b = 0; b < 4; b++) {
    const f = 560 + rnd() * 520;
    // A whole number of shakes per loop keeps it seamless
    const shakes = Math.round(seconds * (3.6 + rnd() * 2.4));
    const near = 0.3 + rnd() * 0.7;
    const offset = rnd();
    for (let s = 0; s < shakes; s++) {
      const at = Math.floor((((s + offset + (rnd() - 0.5) * 0.18) / shakes) * n + n) % n);
      const hit = near * (s % 2 ? 0.6 : 1) * (0.7 + rnd() * 0.3);
      const len = Math.floor(rate * 0.3);
      for (let i = 0; i < len; i++) {
        const t = i / rate;
        const ring = Math.sin(6.283 * f * t) * Math.exp(-t * 13) + 0.7 * Math.sin(6.283 * f * 1.49 * t) * Math.exp(-t * 18) + 0.45 * Math.sin(6.283 * f * 2.63 * t) * Math.exp(-t * 30);
        out[(at + i) % n] += ring * hit * Math.min(1, i / 12);
      }
    }
  }
  return level(out, 0.1);
}

/** Soft noise with less hiss than white noise, for wind and tyres. */
export function pinkLoop(rate: number, seconds: number, seed: number): Float32Array {
  const rnd = seeded(seed);
  const n = Math.floor(rate * seconds);
  const fade = Math.floor(rate * 0.25);
  const raw = new Float32Array(n + fade);
  let b0 = 0;
  let b1 = 0;
  let b2 = 0;
  for (let i = 0; i < raw.length; i++) {
    const w = rnd() * 2 - 1;
    b0 = 0.99765 * b0 + w * 0.099046;
    b1 = 0.963 * b1 + w * 0.2965164;
    b2 = 0.57 * b2 + w * 1.0526913;
    raw[i] = b0 + b1 + b2 + w * 0.1848;
  }
  const out = raw.slice(0, n);
  for (let i = 0; i < fade; i++) {
    const u = i / fade;
    out[i] = raw[i] * Math.sqrt(u) + raw[n + i] * Math.sqrt(1 - u);
  }
  return level(out, 0.25);
}
