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
  golden: { sun: '#ffb566', sunI: 1.3, hemiI: 0.8, env: 0.78, sky: 0.86, fogMul: 1.25, fogTint: '#f7c795', fogMix: 0.7 },
  overcast: { sun: '#e6edf5', sunI: 0.85, hemiI: 1.15, env: 1.5, sky: 1.1, fogMul: 1.7, fogTint: '#bcc7d1', fogMix: 0.75 },
  rain: { sun: '#d5e0ec', sunI: 0.62, hemiI: 1.0, env: 1.7, sky: 1.05, fogMul: 2.6, fogTint: '#98a5b2', fogMix: 0.9 },
  mist: { sun: '#e9eef3', sunI: 0.7, hemiI: 1.15, env: 1.45, sky: 1.12, fogMul: 1, fogTint: '#a3abb5', fogMix: 0.9 },
};

/** Normalized direction toward the sun for a given weather preset. */
export function sunDirectionForWeather(weather: StageWeather): THREE.Vector3 {
  return getSunOffset(weather).normalize();
}

/** Directional sun disc, atmospheric Mie halo, and cloud silver-lining intensity for a view angle cosine. */
export function computeSunGlow(cosAngle: number, isGolden: boolean): { disc: number; halo: number; rim: number } {
  const c = Math.max(0, cosAngle);
  if (c <= 0) return { disc: 0, halo: 0, rim: 0 };
  const disc = Math.pow(c, isGolden ? 260 : 380);
  const halo = Math.pow(c, isGolden ? 6 : 9) * (isGolden ? 0.55 : 0.34);
  const rim = Math.pow(c, isGolden ? 3.5 : 5) * (isGolden ? 0.42 : 0.25);
  return { disc, halo, rim };
}

/** Painted sky panorama: scattered clouds in fair weather, a closed layered deck otherwise. */
function createCloudSky(kind: StageWeather, fair?: LandLook['sky']): THREE.CanvasTexture {
  const W = 1024;
  const H = 512;
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const ctx = c.getContext('2d')!;
  const img = ctx.createImageData(W, H);
  const N = 64;
  const grid = new Float32Array(N * N);
  const dark = kind === 'rain';
  const isGolden = kind === 'golden';
  const closed = dark || kind === 'overcast' || kind === 'mist';
  const [zenith, mid, horizon, cloudLit, cloudShade] =
    isGolden
      ? [[70, 104, 158], [150, 160, 182], [250, 205, 150], [255, 226, 190], [176, 150, 156]]
      : [fair?.zenith ?? [42, 98, 176], fair?.mid ?? [110, 164, 218], fair?.horizon ?? [205, 225, 240], [255, 255, 255], [186, 200, 216]];
  const sunTint = isGolden ? [255, 196, 128] : [255, 248, 224];
  const sunDir = sunDirectionForWeather(kind);
  const cloudFrom = (kind === 'sunny' && fair?.cloudFrom) || 0.53;
  let seed = dark ? 11 : 29;
  for (let i = 0; i < grid.length; i++) {
    seed = (seed * 16807) % 2147483647;
    grid[i] = seed / 2147483647;
  }
  const noise = (x: number, y: number, period: number) => {
    const xi = Math.floor(x);
    const yi = Math.floor(y);
    const fx = x - xi;
    const fy = y - yi;
    const sx = fx * fx * (3 - 2 * fx);
    const sy = fy * fy * (3 - 2 * fy);
    const g = (a: number, b: number) => grid[((b % N) + N) % N * N + (((a % period) + period) % period)];
    return (g(xi, yi) * (1 - sx) + g(xi + 1, yi) * sx) * (1 - sy) + (g(xi, yi + 1) * (1 - sx) + g(xi + 1, yi + 1) * sx) * sy;
  };
  for (let y = 0; y < H; y++) {
    const up = Math.max(0, 1 - y / (H * 0.5)); // 1 straight up, 0 at the horizon
    const down = Math.max(0, y / (H * 0.5) - 1);
    const theta = (0.5 - y / H) * Math.PI;
    const cosTheta = Math.cos(theta);
    const dirY = Math.sin(theta);
    for (let x = 0; x < W; x++) {
      const u = x / W;
      const phi = (u - 0.5) * Math.PI * 2;
      const dirX = cosTheta * Math.cos(phi);
      const dirZ = cosTheta * Math.sin(phi);
      const cosAngle = dirX * sunDir.x + dirY * sunDir.y + dirZ * sunDir.z;
      // Clouds flatten into bands near the horizon
      const v = 7 / (up * 3 + 0.9);
      const n = noise(u * 8, v * 1.1, 8) * 0.5 + noise(u * 16, v * 2.3 + 7, 16) * 0.28 + noise(u * 32, v * 4.7 + 3, 32) * 0.15 + noise(u * 64, v * 9 + 5, 64) * 0.07;
      const i = (y * W + x) * 4;
      if (closed) {
        const diffGlow = Math.pow(Math.max(0, cosAngle), 4) * (dark ? 10 : 18) * Math.min(1, up * 4);
        const lum = (dark ? 96 : 150) + (n - 0.5) * (dark ? 95 : 105) + (1 - up) ** 3 * (dark ? 44 : 50) + diffGlow;
        const seam = 1 - down * 0.16;
        img.data[i] = lum * 0.95 * seam;
        img.data[i + 1] = lum * 0.99 * seam;
        img.data[i + 2] = lum * 1.06 * seam;
      } else {
        const cover = Math.max(0, Math.min(1, (n - cloudFrom) * 6.5)) * Math.min(1, up * 9);
        const body = Math.max(0, Math.min(1, (n - cloudFrom - 0.03) * 5));
        const t = Math.pow(1 - up, 3.2);
        const glow = computeSunGlow(cosAngle, isGolden);
        const above = up > 0.01 ? 1 : 0;
        const seam = 1 - down * 0.16;
        const horizonWarmth = Math.pow(1 - up, 2.2) * glow.halo * 0.8;
        const rimBoost = glow.rim * cover * (1 - body * 0.65);
        for (let ch = 0; ch < 3; ch++) {
          const base = up > 0.45 ? zenith[ch] + (mid[ch] - zenith[ch]) * ((1 - up) / 0.55) : mid[ch] + (horizon[ch] - mid[ch]) * ((0.45 - up) / 0.45);
          const cloud = cloudShade[ch] + (cloudLit[ch] - cloudShade[ch]) * (1 - body * 0.55);
          let col = base + (cloud - base) * cover * (1 - t * 0.35);
          col += (sunTint[ch] - col) * (Math.min(1, (glow.halo * 0.65 + horizonWarmth) * above + rimBoost));
          col += (255 - col) * Math.min(1, glow.disc * above * 1.15);
          img.data[i + ch] = Math.min(255, col * seam);
        }
      }
      img.data[i + 3] = 255;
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
    m.color.multiplyScalar(0.55);
    m.roughness = 0.34;
    m.metalness = 0.12;
    m.envMapIntensity = 1.3;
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
