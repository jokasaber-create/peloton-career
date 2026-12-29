import * as THREE from 'three';
import { StageWeather } from '../data/weather';
import { StageBiome } from '../types/game';
import type { LandLook } from './landscapeLooks';

export interface AtmosphereTargets {
  scene: THREE.Scene;
  sun: THREE.DirectionalLight;
  hemi: THREE.HemisphereLight;
  roadMats: THREE.MeshStandardMaterial[];
}

const LOOK: Record<StageWeather, { sun: string; sunI: number; hemiI: number; env: number; sky: number; fogMul: number; fogTint: string; fogMix: number }> = {
  sunny: { sun: '#fff6e0', sunI: 1.08, hemiI: 1, env: 1, sky: 1, fogMul: 1, fogTint: '#ffffff', fogMix: 0 },
  golden: { sun: '#ffb566', sunI: 1.3, hemiI: 0.8, env: 0.78, sky: 0.86, fogMul: 1.25, fogTint: '#efc7a0', fogMix: 0.7 },
  overcast: { sun: '#e6edf5', sunI: 0.85, hemiI: 1.15, env: 1.5, sky: 1.1, fogMul: 1.7, fogTint: '#bcc7d1', fogMix: 0.75 },
  rain: { sun: '#dfe7f0', sunI: 0.6, hemiI: 1.6, env: 2.2, sky: 1.15, fogMul: 2.6, fogTint: '#97a5b2', fogMix: 0.92 },
  mist: { sun: '#e9eef3', sunI: 0.7, hemiI: 1.15, env: 1.45, sky: 1.12, fogMul: 1, fogTint: '#a3abb5', fogMix: 0.9 },
};

/** Share of the haze that thins out towards the tops of the far hills. On a fair day it lies evenly. */
export const RIDGE_CLEARING: Record<StageWeather, number> = { sunny: 0, golden: 0.25, overcast: 0.45, rain: 0.42, mist: 0.5 };

/** Normalized direction toward the sun for a given weather preset. */
export function sunDirectionForWeather(weather: StageWeather): THREE.Vector3 {
  return getSunOffset(weather).normalize();
}

/** Directional sun disc, atmospheric Mie halo, and cloud silver-lining intensity for a view angle cosine. */
export function computeSunGlow(cosAngle: number, isGolden: boolean): { disc: number; halo: number; rim: number } {
  const c = Math.max(0, cosAngle);
  if (c <= 0) return { disc: 0, halo: 0, rim: 0 };
  const disc = Math.pow(c, isGolden ? 260 : 380);
  const halo = Math.pow(c, isGolden ? 7 : 22) * (isGolden ? 0.5 : 0.3);
  const rim = Math.pow(c, isGolden ? 3.5 : 5) * (isGolden ? 0.42 : 0.25);
  return { disc, halo, rim };
}

/** Painted sky panorama (2K): wispy cirrus + sunlit cumulus in fair weather, a layered deck otherwise. */
function createCloudSky(kind: StageWeather, fair?: LandLook['sky']): THREE.CanvasTexture {
  const W = 2048;
  const H = 1024;
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const ctx = c.getContext('2d')!;
  const img = ctx.createImageData(W, H);
  const data = img.data;
  const N = 64;
  const grid = new Float32Array(N * N);
  const dark = kind === 'rain';
  const isGolden = kind === 'golden';
  const closed = dark || kind === 'overcast' || kind === 'mist';
  const [zenith, mid, horizon, cloudLit, cloudShade] =
    isGolden
      ? [[62, 98, 156], [148, 158, 182], [250, 200, 142], [255, 224, 182], [162, 138, 148]]
      : [fair?.zenith ?? [36, 92, 174], fair?.mid ?? [106, 162, 218], fair?.horizon ?? [206, 226, 242], [255, 255, 255], [176, 192, 210]];
  const sunTint = isGolden ? [255, 196, 124] : [255, 248, 224];
  const sunDir = sunDirectionForWeather(kind);
  const sunX = sunDir.x;
  const sunY = sunDir.y;
  const sunZ = sunDir.z;
  const cloudFrom = (kind === 'sunny' && fair?.cloudFrom) || 0.53;
  let seed = dark ? 11 : 29;
  for (let i = 0; i < grid.length; i++) {
    seed = (seed * 16807) % 2147483647;
    grid[i] = seed / 2147483647;
  }

  // Precompute horizontal trig LUTs once outside the 2M-pixel loop
  const cosPhiLut = new Float32Array(W);
  const sinPhiLut = new Float32Array(W);
  const uLut = new Float32Array(W);
  for (let x = 0; x < W; x++) {
    const u = x / W;
    const phi = (u - 0.5) * Math.PI * 2;
    uLut[x] = u;
    cosPhiLut[x] = Math.cos(phi);
    sinPhiLut[x] = Math.sin(phi);
  }

  // Inline periodic bilinear value-noise helper (zero closure allocations)
  const pNoise = (x: number, y: number, period: number): number => {
    const xi = Math.floor(x);
    const yi = Math.floor(y);
    const fx = x - xi;
    const fy = y - yi;
    const sx = fx * fx * (3 - 2 * fx);
    const sy = fy * fy * (3 - 2 * fy);
    const x0 = ((xi % period) + period) % period;
    const x1 = x0 + 1 === period ? 0 : x0 + 1;
    const y0 = ((yi % N) + N) % N;
    const y1 = y0 + 1 === N ? 0 : y0 + 1;
    const r0 = y0 * N;
    const r1 = y1 * N;
    const v0 = grid[r0 + x0] + (grid[r0 + x1] - grid[r0 + x0]) * sx;
    const v1 = grid[r1 + x0] + (grid[r1 + x1] - grid[r1 + x0]) * sx;
    return v0 + (v1 - v0) * sy;
  };

  for (let y = 0; y < H; y++) {
    const up = Math.max(0, 1 - y / (H * 0.5)); // 1 straight up, 0 at the horizon
    const down = Math.max(0, y / (H * 0.5) - 1);
    const theta = (0.5 - y / H) * Math.PI;
    const cosTheta = Math.cos(theta);
    const dirY = Math.sin(theta);
    const v = 7 / (up * 3 + 0.9);
    const v1 = v * 1.1;
    const v2 = v * 2.3 + 7;
    const v3 = v * 4.7 + 3;
    const v4 = v * 9 + 5;
    const cv1 = v * 2.8 + 13;
    const cv2 = v * 6.4 + 19;
    const horizonPow = Math.pow(1 - up, 3.2);
    const horizonPow3 = (1 - up) * (1 - up) * (1 - up);
    const horizonWarmPow = Math.pow(1 - up, 2.2);
    const horizonFade = Math.min(1, up * 9);
    const cirrusFade = Math.max(0, Math.min(1, (up - 0.1) * 4.5));
    const seam = 1 - down * 0.16;
    const above = up > 0.01 ? 1 : 0;
    // In the evening the warm light lies low over the land, under a sky that is still blue
    const low = isGolden ? Math.pow(Math.max(0, (0.45 - up) / 0.45), 1.9) : (0.45 - up) / 0.45;
    const baseR = up > 0.45 ? zenith[0] + (mid[0] - zenith[0]) * ((1 - up) / 0.55) : mid[0] + (horizon[0] - mid[0]) * low;
    const baseG = up > 0.45 ? zenith[1] + (mid[1] - zenith[1]) * ((1 - up) / 0.55) : mid[1] + (horizon[1] - mid[1]) * low;
    const baseB = up > 0.45 ? zenith[2] + (mid[2] - zenith[2]) * ((1 - up) / 0.55) : mid[2] + (horizon[2] - mid[2]) * low;
    const sunYTerm = dirY * sunY;

    for (let x = 0; x < W; x++) {
      const u = uLut[x];
      const cosAngle = cosTheta * (cosPhiLut[x] * sunX + sinPhiLut[x] * sunZ) + sunYTerm;
      // Clouds flatten into bands near the horizon
      const n =
        pNoise(u * 8, v1, 8) * 0.5 +
        pNoise(u * 16, v2, 16) * 0.28 +
        pNoise(u * 32, v3, 32) * 0.15 +
        pNoise(u * 64, v4, 64) * 0.07;
      const i = (y * W + x) * 4;
      if (closed) {
        const diffGlow = Math.pow(Math.max(0, cosAngle), 4) * (dark ? 10 : 18) * Math.min(1, up * 4);
        const lum = (dark ? 96 : 150) + (n - 0.5) * (dark ? 95 : 105) + horizonPow3 * (dark ? 62 : 50) + diffGlow;
        // The deck glows a little warmer where the sun stands behind it, and is cooler away from it
        const warm = Math.pow(Math.max(0, cosAngle), 3) * 0.07;
        data[i] = lum * (0.95 + warm) * seam;
        data[i + 1] = lum * (0.99 + warm * 0.4) * seam;
        data[i + 2] = lum * (1.06 - warm * 0.7) * seam;
      } else {
        // High-altitude wispy cirrus streaks above the main horizon haze
        let cR = baseR;
        let cG = baseG;
        let cB = baseB;
        if (isGolden) {
          // Rose and mauve on the side away from the sun
          const away = Math.max(0, 0.55 - 0.8 * (cosPhiLut[x] * sunX + sinPhiLut[x] * sunZ)) * Math.max(0, low);
          cR -= 18 * away;
          cG -= 12 * away;
          cB += 20 * away;
        }
        if (cirrusFade > 0) {
          const streak = pNoise(u * 24 + v1 * 0.35, cv1, 24) * 0.65 + pNoise(u * 48 - v2 * 0.2, cv2, 48) * 0.35;
          const cirrus = Math.max(0, Math.min(1, (streak - 0.61) * 3.8)) * cirrusFade * 0.28;
          cR += (cloudLit[0] - cR) * cirrus;
          cG += (cloudLit[1] - cG) * cirrus;
          cB += (cloudLit[2] - cB) * cirrus;
        }
        const cover = Math.max(0, Math.min(1, (n - cloudFrom) * 7.0)) * horizonFade;
        const body = Math.max(0, Math.min(1, (n - cloudFrom - 0.025) * 5.2));
        const glow = computeSunGlow(cosAngle, isGolden);
        const horizonWarmth = horizonWarmPow * glow.halo * 0.8;
        const rimBoost = glow.rim * cover * (1 - body * 0.68);
        const litShare = Math.max(0.08, Math.min(1, 1 - body * 0.66 + glow.rim * 0.22));
        const mixCov = cover * (1 - horizonPow * 0.35);
        const clR = cloudShade[0] + (cloudLit[0] - cloudShade[0]) * litShare;
        const clG = cloudShade[1] + (cloudLit[1] - cloudShade[1]) * litShare;
        const clB = cloudShade[2] + (cloudLit[2] - cloudShade[2]) * litShare;
        const sunMix = Math.min(1, (glow.halo * 0.65 + horizonWarmth) * above + rimBoost);
        const discMix = Math.min(1, glow.disc * above * 1.15);

        let r = cR + (clR - cR) * mixCov;
        let g = cG + (clG - cG) * mixCov;
        let b = cB + (clB - cB) * mixCov;
        r += (sunTint[0] - r) * sunMix;
        g += (sunTint[1] - g) * sunMix;
        b += (sunTint[2] - b) * sunMix;
        r += (255 - r) * discMix;
        g += (255 - g) * discMix;
        b += (255 - b) * discMix;
        data[i] = Math.min(255, r * seam);
        data[i + 1] = Math.min(255, g * seam);
        data[i + 2] = Math.min(255, b * seam);
      }
      data[i + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  const tex = new THREE.CanvasTexture(c);
  tex.mapping = THREE.EquirectangularReflectionMapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** Where the sun stands relative to the rider, shared with the shadow camera. */
export function getSunOffset(weather: StageWeather): THREE.Vector3 {
  return weather === 'golden' ? new THREE.Vector3(74, 40, 30) : new THREE.Vector3(55, 85, 35);
}

export interface Weather {
  /** Once per frame. `heightShare` is how far up the course the rider is, 0 at its lowest and 1 at its highest point. */
  update: (camera: THREE.Camera, elapsed: number, heightShare: number) => void;
  /** Half the rain on slow graphics hardware. */
  setLowDetail: () => void;
  dispose: () => void;
}

/** Clear in the valley, four times the haze near the top. */
export function mistFactor(heightShare: number): number {
  const t = Math.max(0, Math.min(1, (heightShare - 0.5) / 0.4));
  return 1 + 3 * t * t * (3 - 2 * t);
}

/** Tunes light, haze and road surface to the weather. Returns a per-frame updater for falling rain, if any. */
export function applyWeather(weather: StageWeather, biome: StageBiome, t: AtmosphereTargets, land?: LandLook): Weather {
  const L = LOOK[weather];
  const isFair = weather === 'sunny';
  t.sun.color.set(land && isFair ? land.sun.color : L.sun);
  t.sun.intensity *= L.sunI * (land && isFair ? land.sun.strength : 1);
  t.hemi.intensity *= L.hemiI;
  t.scene.environmentIntensity = L.env;
  t.scene.backgroundIntensity = L.sky;
  if (t.scene.fog instanceof THREE.FogExp2) {
    t.scene.fog.density *= L.fogMul;
    t.scene.fog.color.lerp(new THREE.Color(L.fogTint), L.fogMix);
  }
  let sky: THREE.CanvasTexture | null = null;
  const closed = weather === 'overcast' || weather === 'rain' || weather === 'mist';
  // The hill and city photo skies carry blurred trees and haze on the horizon, so those biomes get a painted one;
  // so do the mountains in the evening, whose photo sky is blue, and every landscape with a light of its own
  if (closed || land || biome === 'hills' || biome === 'boulevard' || (biome === 'alpine' && weather === 'golden')) {
    sky = createCloudSky(weather, land?.sky);
    t.scene.background = sky;
    t.scene.backgroundIntensity = closed ? L.sky : 1;
    if (closed || biome === 'boulevard') t.scene.environment = sky;
    if (!closed && biome === 'boulevard') t.scene.environmentIntensity = 1.5;
  }
  if (weather === 'mist' && t.scene.fog instanceof THREE.FogExp2) {
    const fog = t.scene.fog;
    const base = fog.density;
    return { update: (_camera, _elapsed, heightShare) => void (fog.density = base * mistFactor(heightShare)), setLowDetail: () => {}, dispose: () => sky?.dispose() };
  }
  if (weather !== 'rain') return { update: () => {}, setLowDetail: () => {}, dispose: () => sky?.dispose() };

  for (const m of t.roadMats) {
    // Wet asphalt: darker, and glossy enough to mirror the sky
    m.defines = { ...m.defines, WD_WET: '' };
    m.color.multiplyScalar(0.62);
    m.roughness = 0.34;
    m.metalness = 0.12;
    m.envMapIntensity = 1.5;
    m.normalScale.multiplyScalar(0.45);
  }
  const COUNT = 1700;
  const pos = new Float32Array(COUNT * 6);
  const end = new Float32Array(COUNT * 2);
  for (let i = 0; i < COUNT; i++) {
    const x = Math.random() * 40 - 20;
    const y = Math.random() * 16;
    const z = Math.random() * 40 - 20;
    pos.set([x, y, z, x, y, z], i * 6);
    end.set([0, 1], i * 2);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('tail', new THREE.BufferAttribute(end, 1));
  const uniforms = { uT: { value: 0 }, uCam: { value: new THREE.Vector3() } };
  const mat = new THREE.ShaderMaterial({
    uniforms,
    transparent: true,
    depthWrite: false,
    vertexShader: `
      attribute float tail; uniform float uT; uniform vec3 uCam; varying float vA;
      void main() {
        vec3 p = position;
        p.y -= uT * 13.0; p.x += uT * 1.6;
        // Wrap the drops in a box that follows the camera
        p.xz = mod(p.xz - uCam.xz + 20.0, 40.0) - 20.0;
        p.y = mod(p.y - uCam.y + 8.0, 16.0) - 8.0;
        vA = (1.0 - tail) * smoothstep(20.0, 8.0, length(p.xz)) * smoothstep(1.0, 3.5, length(p));
        p += uCam + vec3(-0.07, 0.62, 0.0) * tail;
        gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
      }`,
    fragmentShader: 'varying float vA; void main() { gl_FragColor = vec4(0.82, 0.88, 0.95, vA * 0.6); }',
  });
  const rain = new THREE.LineSegments(geo, mat);
  rain.frustumCulled = false;
  t.scene.add(rain);
  return {
    update: (camera, elapsed) => {
      uniforms.uT.value = elapsed;
      uniforms.uCam.value.copy(camera.position);
    },
    setLowDetail: () => geo.setDrawRange(0, COUNT),
    dispose: () => {
      sky?.dispose();
      t.scene.remove(rain);
      geo.dispose();
      mat.dispose();
    },
  };
}
