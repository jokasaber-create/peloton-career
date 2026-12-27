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

/** Sets the loudest moment; for sounds with silence in between. */
function peakTo(buf: Float32Array, peak: number): Float32Array {
  let top = 1e-6;
  for (let i = 0; i < buf.length; i++) top = Math.max(top, Math.abs(buf[i]));
  for (let i = 0; i < buf.length; i++) buf[i] *= peak / top;
  return buf;
}

const TAU = Math.PI * 2;

/** Waves running up a beach: each one swells, breaks into hiss and draws back. */
export function waveLoop(rate: number, seconds: number, seed: number): Float32Array {
  const rnd = seeded(seed);
  const out = pinkLoop(rate, seconds, seed + 5);
  const n = out.length;
  const env = new Float32Array(n).fill(0.16);
  const waves = Math.round(seconds / 4.6);
  for (let w = 0; w < waves; w++) {
    const at = Math.floor(((w + rnd() * 0.35) / waves) * n);
    const size = 0.55 + rnd() * 0.45;
    const len = Math.floor(rate * (4 + rnd() * 1.5));
    for (let i = 0; i < len; i++) {
      const u = i / len;
      env[(at + i) % n] += size * (u < 0.3 ? Math.pow(Math.sin((u / 0.3) * (Math.PI / 2)), 2) : Math.pow(1 - (u - 0.3) / 0.7, 2));
    }
  }
  // Small waves are dull, a breaking one is bright. Two rounds, so the filter joins up at the seam
  let y = 0;
  for (let round = 0; round < 2; round++) {
    let last = 0;
    for (let i = 0; i < n; i++) {
      const k = 0.05 + 0.4 * Math.min(1, env[i]);
      y += k * (out[i] - y);
      last = y;
      if (round) out[i] = last * env[i];
    }
  }
  return level(out, 0.1);
}

/** A few gulls calling at a distance, each a run of falling cries. */
export function gullLoop(rate: number, seconds: number, seed: number): Float32Array {
  const rnd = seeded(seed);
  const n = Math.floor(rate * seconds);
  const out = new Float32Array(n);
  const birds = Math.round(seconds / 3.2);
  for (let b = 0; b < birds; b++) {
    let at = ((b + rnd() * 0.6) / birds) * seconds;
    const f0 = 780 + rnd() * 260;
    const near = 0.3 + rnd() * 0.7;
    const cries = 2 + Math.floor(rnd() * 4);
    for (let c = 0; c < cries; c++) {
      const sec = (c === 0 ? 0.42 : 0.22) + rnd() * 0.08;
      const len = Math.floor(rate * sec);
      const start = Math.floor(at * rate);
      let phase = 0;
      for (let i = 0; i < len; i++) {
        const u = i / len;
        const f = f0 * (1 + 0.55 * Math.sin(Math.min(1, u * 2.4) * Math.PI * 0.62) - 0.35 * u);
        phase += (f / rate) * TAU;
        const env = Math.min(1, u * 9) * Math.pow(1 - u, 0.7);
        out[(start + i) % n] += near * env * (0.6 * Math.sin(phase) + 0.42 * Math.sin(2 * phase + 0.6) + 0.22 * Math.sin(3 * phase) + 0.08 * Math.sin(4 * phase)) * (0.92 + rnd() * 0.08);
      }
      at += sec + 0.07 + rnd() * 0.1;
    }
  }
  return peakTo(out, 0.4);
}

/** Cicadas in the heat: several rasping trills that rise and die away one over the other. */
export function cicadaLoop(rate: number, seconds: number, seed: number): Float32Array {
  const rnd = seeded(seed);
  const n = Math.floor(rate * seconds);
  const out = new Float32Array(n);
  for (let b = 0; b < 7; b++) {
    const src = new Float32Array(n);
    // Whole numbers of clicks and swells per loop keep it seamless
    const clicks = Math.round(seconds * (62 + rnd() * 50));
    const swells = 1 + Math.floor(rnd() * 3);
    const [p, q] = [rnd(), rnd() * TAU];
    for (let i = 0; i < n; i++) {
      const beat = ((i / n) * clicks + p) % 1;
      src[i] = (rnd() * 2 - 1) * Math.exp(-beat * 5) * (0.5 + 0.5 * Math.sin((i / n) * swells * TAU + q));
    }
    resonate(src, 3900 + rnd() * 2100, 16, rate, out, 0.4 + rnd() * 0.6);
  }
  return level(out, 0.1);
}

/** A village church ringing slowly far away, then silent for a while. */
export function churchBellLoop(rate: number, seconds: number, seed: number): Float32Array {
  const rnd = seeded(seed);
  const n = Math.floor(rate * seconds);
  const out = new Float32Array(n);
  const f = 372 + rnd() * 60;
  const partials = [[0.5, 0.5, 0.45], [1, 1, 0.7], [1.19, 0.6, 0.9], [1.5, 0.35, 1.3], [2, 0.7, 1.2], [2.52, 0.22, 2.2], [3.01, 0.18, 2.8]];
  const strokes = Math.max(3, Math.floor((seconds - 7) / 2.3));
  const stroke = Float32Array.from({ length: rate * 6 }, (_, i) => {
    const t = i / rate;
    return partials.reduce((y, [ratio, gain, fade]) => y + gain * Math.sin(TAU * f * ratio * t) * Math.exp(-t * fade), 0) * Math.min(1, t / 0.012) * Math.min(1, 6 - t);
  });
  for (let s = 0; s < strokes; s++) {
    const at = Math.floor((0.2 + s * 2.3 + rnd() * 0.05) * rate);
    const hit = 0.8 + rnd() * 0.2;
    for (let i = 0; i < stroke.length; i++) out[(at + i) % n] += stroke[i] * hit;
  }
  return peakTo(out, 0.4);
}

/** Sheep and lambs answering each other. */
export function sheepLoop(rate: number, seconds: number, seed: number): Float32Array {
  const rnd = seeded(seed);
  const n = Math.floor(rate * seconds);
  const out = new Float32Array(n);
  const calls = Math.round(seconds / 2.1);
  for (let c = 0; c < calls; c++) {
    const isLamb = rnd() > 0.6;
    const len = Math.floor(rate * (0.55 + rnd() * 0.5));
    const at = Math.floor(((c + rnd() * 0.7) / calls) * n);
    const f0 = isLamb ? 330 + rnd() * 90 : 165 + rnd() * 60;
    const shake = 7.5 + rnd() * 3;
    const src = new Float32Array(len);
    let phase = 0;
    for (let i = 0; i < len; i++) {
      const u = i / len;
      const wob = Math.sin((i / rate) * shake * TAU);
      phase = (phase + (f0 * (1 + 0.05 * wob + 0.1 * Math.sin(u * Math.PI) - 0.12 * u)) / rate) % 1;
      src[i] = ((1 - 2 * phase) * 0.8 + (rnd() * 2 - 1) * 0.2) * (0.62 + 0.38 * wob) * Math.min(1, u * 10) * Math.min(1, (1 - u) * 4);
    }
    const voice = new Float32Array(len);
    const size = isLamb ? 1.25 : 1;
    resonate(src, 620 * size, 5, rate, voice, 1);
    resonate(src, 1350 * size, 8, rate, voice, 0.7);
    resonate(src, 2500 * size, 9, rate, voice, 0.3);
    const near = 0.25 + rnd() * 0.75;
    for (let i = 0; i < len; i++) out[(at + i) % n] += voice[i] * near;
  }
  return peakTo(out, 0.4);
}

/** Bells on grazing cows: single hollow knocks, never in step. */
export function grazingLoop(rate: number, seconds: number, seed: number): Float32Array {
  const rnd = seeded(seed);
  const n = Math.floor(rate * seconds);
  const out = new Float32Array(n);
  for (let k = 0; k < seconds * 2.2; k++) {
    const f = [410, 470, 560, 640][Math.floor(rnd() * 4)];
    const at = Math.floor(rnd() * n);
    const hit = 0.25 + rnd() * rnd() * 0.75;
    for (let i = 0; i < rate * 0.6; i++) {
      const t = i / rate;
      out[(at + i) % n] += hit * Math.min(1, i / 30) * (Math.sin(TAU * f * t) * Math.exp(-t * 9) + 0.5 * Math.sin(TAU * f * 1.52 * t) * Math.exp(-t * 14) + 0.25 * Math.sin(TAU * f * 2.7 * t) * Math.exp(-t * 24));
    }
  }
  return peakTo(out, 0.4);
}

/** Wind over open high ground: gusts whose pitch wanders. */
export function gustLoop(rate: number, seconds: number, seed: number): Float32Array {
  const src = pinkLoop(rate, seconds, seed);
  const n = src.length;
  const out = new Float32Array(n);
  let low = 0;
  let band = 0;
  for (let i = 0; i < n * 2; i++) {
    const w = ((i % n) / n) * TAU;
    const gust = 0.5 + 0.28 * Math.sin(w * 2 + 1) + 0.22 * Math.sin(w * 5 + 2.4);
    const f = 2 * Math.sin((Math.PI * (300 + 420 * gust)) / rate);
    low += f * band;
    band += f * (src[i % n] - low - 0.32 * band);
    if (i >= n) out[i - n] = band * (0.25 + gust * 0.75);
  }
  return level(out, 0.1);
}
