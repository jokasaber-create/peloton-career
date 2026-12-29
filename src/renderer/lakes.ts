import * as THREE from 'three';
import type { CourseSpline } from '../engine/CourseSpline';
import { landRand as rand, Places, Stretch } from '../engine/landscape';
import { DRAW_ORDER } from './drawOrder';
import { DisposeTrack, NOISE_GLSL, SURFGRAD_BUMP_GLSL } from './worldDetails';

const LENGTH_M = 250;
const NEAR_M = 24;
const FAR_M = 128;
/** Water stands this far below the lowest point of the road along it. */
const BELOW_M = 2.4;
const MAX_RISE_M = 9;

export interface Lake {
  fromM: number;
  toM: number;
  side: number;
  levelY: number;
  farM: number;
  /** The open sea already lies at this level, so it needs no surface of its own. */
  isSea?: boolean;
}

const ramp = (a: number, b: number, x: number) => THREE.MathUtils.smoothstep(x, a, b);

/** Finds open places where the road runs level enough, and straight enough, for a lake beside it. */
export function planLakes(spline: CourseSpline, plan: Stretch[], reach: (distM: number, side: number) => number): Lake[] {
  const out: Lake[] = [];
  let next = 120;
  plan.forEach((s, i) => {
    if (s.kind === 'village' || s.kind === 'wood') return;
    const mid = (s.fromM + s.toM) / 2;
    const fromM = mid - LENGTH_M / 2;
    const toM = mid + LENGTH_M / 2;
    if (fromM < next || toM > spline.totalLengthM - 420) return;
    const at = Array.from({ length: 11 }, (_, k) => fromM + (k / 10) * LENGTH_M);
    const heights = at.map((d) => spline.sampleAtDistance(d).position.y);
    const lowest = Math.min(...heights);
    if (Math.max(...heights) - lowest > MAX_RISE_M) return;
    const wanted = rand(i + 4) > 0.5 ? 1 : -1;
    const side = [wanted, -wanted].find((sd) => at.every((d) => reach(d, sd) > FAR_M + 12));
    if (side === undefined) return;
    out.push({ fromM, toM, side, levelY: lowest - BELOW_M, farM: FAR_M });
    next = toM + 500;
  });
  return out;
}

/** Water where a course has named it. By the coast it is the sea itself, let in on the landward side too. */
export function namedLakes(spline: CourseSpline, wanted: Places['lakes'], reach: (distM: number, side: number) => number, seaY?: number): Lake[] {
  return wanted.map((w) => {
    // Water by the finish lies on past the line
    const toM = w.toM > spline.totalLengthM - 5 ? spline.totalLengthM + 150 : w.toM;
    if (seaY !== undefined) return { fromM: w.fromM, toM, side: -1, levelY: seaY, farM: 1000, isSea: true };
    const at = Array.from({ length: 21 }, (_, k) => w.fromM + (k / 20) * (toM - w.fromM));
    const room = (side: number) => Math.min(...at.map((d) => reach(d, side)));
    const side = w.side ?? (room(1) >= room(-1) ? 1 : -1);
    return { fromM: w.fromM, toM, side, levelY: Math.min(...at.map((d) => spline.sampleAtDistance(d).position.y)) - BELOW_M, farM: Math.max(60, Math.min(FAR_M, room(side) - 12)) };
  });
}

/** 0 on dry land, 1 out on the water. */
function share(lake: Lake, distM: number, lat: number): number {
  const abs = lat * lake.side;
  if (abs < 14 || distM < lake.fromM || distM > lake.toM) return 0;
  const wave = Math.sin(distM * 0.045) * 5 + Math.sin(distM * 0.11) * 2;
  return ramp(14, NEAR_M + 9 + wave, abs) * (1 - ramp(lake.farM - 30 + wave * 2, lake.farM + 12, abs)) * ramp(lake.fromM, lake.fromM + 45, distM) * (1 - ramp(lake.toM - 45, lake.toM, distM));
}

/** Height of the ground relative to the road, with the bed of a lake let into it. */
export function sinkLakes(lakes: Lake[], offsetY: number, lat: number, distM: number, roadElevM: number): number {
  for (const l of lakes) {
    const s = share(l, distM, lat);
    if (s > 0) return offsetY + (Math.min(offsetY, l.levelY - 1.8 - roadElevM) - offsetY) * s;
  }
  return offsetY;
}

export const isOnLake = (lakes: Lake[], distM: number, lat: number) => lakes.some((l) => share(l, distM, lat) > 0.3);

/**
 * Water with its own colour and moving ripples; the sky is only a sheen on top, or a sunny sea turns white.
 * Ripples fade with distance: far out they would be smaller than a pixel.
 */
function rippleWater(mat: THREE.MeshStandardMaterial, time: { value: number }, ripple: THREE.Color, waveM: number, key: string) {
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.wdTime = time;
    shader.uniforms.wdRipple = { value: ripple };
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 wdPos;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nwdPos = (modelMatrix * vec4(transformed, 1.0)).xyz;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\nvarying vec3 wdPos;\nuniform float wdTime;\nuniform vec3 wdRipple;\n${NOISE_GLSL}\n${SURFGRAD_BUMP_GLSL}`)
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        vec2 wdXz = wdPos.xz / ${waveM.toFixed(2)};
        float wdWave = wdNoise(wdXz + vec2(wdTime * 0.3, wdTime * 0.17)) * 0.6 + wdNoise(wdXz * 2.7 - vec2(wdTime * 0.4, -wdTime * 0.33)) * 0.4;
        // Long, slow bands of wind on the water stay visible far out
        float wdWind = wdNoise(vec2(wdPos.x * 0.006, wdPos.z * 0.019) + wdTime * 0.012);
        float wdNearW = 1.0 - smoothstep(40.0, 260.0, vViewPosition.z);
        diffuseColor.rgb = mix(diffuseColor.rgb, wdRipple, 0.12 + wdWind * 0.3 + (wdWave - 0.5) * 0.5 * wdNearW);
        diffuseColor.rgb += vec3(0.5, 0.56, 0.6) * smoothstep(0.76, 0.92, wdWave) * 0.16 * wdNearW;`
      )
      .replace(
        '#include <normal_fragment_maps>',
        `#include <normal_fragment_maps>
        normal = wdSurfgradBump(normal, vViewPosition, wdWave, 0.12 * wdNearW);`
      );
  };
  mat.customProgramCacheKey = () => key;
  return mat;
}

/** The sea along the coast roads. */
export function createSeaMaterial(
  time: { value: number } = { value: 0 },
  seaColor?: string,
  rippleTint?: string
): THREE.MeshStandardMaterial {
  // Deep water is the product of the two tints of the course
  const color = new THREE.Color(rippleTint ?? '#0284c7').multiply(new THREE.Color(seaColor ?? '#0ea5e9'));
  const mat = new THREE.MeshStandardMaterial({ color, roughness: 0.19, metalness: 0.22, envMapIntensity: 1.25 });
  return rippleWater(mat, time, color.clone().multiplyScalar(1.6), 9, 'coastal-sea-v2');
}

/** Lakes, whose edge is wherever the ground rises through them. */
export function addLakes(
  root: THREE.Group,
  spline: CourseSpline,
  all: Lake[],
  track: DisposeTrack,
  time: { value: number } = { value: 0 },
  waterTint?: string
) {
  const lakes = all.filter((l) => !l.isSea);
  if (lakes.length === 0) return;
  const color = new THREE.Color(waterTint ?? '#4d6068');
  const mat = new THREE.MeshStandardMaterial({ color, roughness: 0.14, metalness: 0.5, envMapIntensity: 1.3 });
  rippleWater(mat, time, color.clone().multiplyScalar(1.25), 4, 'lake-water-v2');
  track.mats.add(mat);
  for (const l of lakes) {
    const pos: number[] = [];
    const idx: number[] = [];
    const n = Math.max(12, Math.round((l.toM - l.fromM) / 20));
    for (let i = 0; i <= n; i++) {
      const s = spline.sampleAtDistance(l.fromM + (i / n) * (l.toM - l.fromM));
      for (const lat of [16, l.farM + 10]) pos.push(s.position.x + s.right.x * lat * l.side, l.levelY, s.position.z + s.right.z * lat * l.side);
      if (i < n) idx.push(...(l.side > 0 ? [i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2] : [i * 2, i * 2 + 2, i * 2 + 1, i * 2 + 1, i * 2 + 2, i * 2 + 3]));
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('normal', new THREE.Float32BufferAttribute(pos.map((_, i) => (i % 3 === 1 ? 1 : 0)), 3));
    geo.setIndex(idx);
    track.geos.add(geo);
    const lake = new THREE.Mesh(geo, mat);
    lake.renderOrder = DRAW_ORDER.water;
    root.add(lake);
  }
}
