import * as THREE from 'three';
import type { CourseSpline } from '../engine/CourseSpline';
import { landRand as rand, Places, Stretch } from '../engine/landscape';
import { DisposeTrack, NOISE_GLSL } from './worldDetails';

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

/** Still or rippling water that mirrors the sky; its edge is wherever the ground rises through it. */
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
  const mat = new THREE.MeshStandardMaterial({
    color: waterTint ?? '#4d6068',
    roughness: 0.12,
    metalness: 0.55,
    envMapIntensity: 1.5,
  });
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.wdTime = time;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 wdPos;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nwdPos = (modelMatrix * vec4(transformed, 1.0)).xyz;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\nvarying vec3 wdPos;\nuniform float wdTime;\n${NOISE_GLSL}`)
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        float wdW1 = wdNoise(wdPos.xz * 0.22 + vec2(wdTime * 0.34, wdTime * 0.17));
        float wdW2 = wdNoise(wdPos.xz * 0.58 - vec2(wdTime * 0.26, -wdTime * 0.21));
        float wdWave = wdW1 * 0.6 + wdW2 * 0.4;
        diffuseColor.rgb *= 0.88 + wdWave * 0.28;
        diffuseColor.rgb += vec3(0.06, 0.08, 0.10) * smoothstep(0.68, 0.92, wdWave);`
      )
      .replace(
        '#include <roughnessmap_fragment>',
        `#include <roughnessmap_fragment>
        roughnessFactor = clamp(roughnessFactor + (wdWave - 0.5) * 0.14, 0.06, 0.26);`
      );
  };
  mat.customProgramCacheKey = () => 'lake-water';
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
    root.add(new THREE.Mesh(geo, mat));
  }
}
