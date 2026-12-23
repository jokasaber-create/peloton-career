import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { StageBiome } from '../types/game';
import { CourseSpline } from '../engine/CourseSpline';
import { LoadedModelAsset } from './AssetManager';

export interface DisposeTrack {
  geos: Set<THREE.BufferGeometry>;
  mats: Set<THREE.Material>;
  texs: Set<THREE.Texture>;
}

export interface DetailContext {
  root: THREE.Group;
  spline: CourseSpline;
  biome: StageBiome;
  track: DisposeTrack;
  roadHalfWidth: number;
  /** Terrain height relative to the road centre. */
  offsetY: (lat: number, distM: number, roadElevM: number) => number;
  /** Shared clock for wind and crowd movement; everything animates on the GPU. */
  time: { value: number };
  /** How far the ground reaches on a side before it would fold into the next bend. */
  reach: (distM: number, side: number) => number;
  /** Where the course enters town; Infinity when it never does. */
  cityFromM: number;
}

const CHUNK_M = 300;

export const NOISE_GLSL = `
float wdHash(vec2 p) { p = fract(p * vec2(0.1031, 0.1170)); p += dot(p, p.yx + 33.33); return fract((p.x + p.y) * p.x); }
float wdNoise(vec2 x) {
  vec2 i = floor(x); vec2 f = fract(x); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(wdHash(i), wdHash(i + vec2(1,0)), f.x), mix(wdHash(i + vec2(0,1)), wdHash(i + vec2(1,1)), f.x), f.y);
}`;

function rand(n: number): number {
  const x = Math.sin(n * 127.1 + 311.7) * 43758.5453123;
  return x - Math.floor(x);
}

function tinted(geo: THREE.BufferGeometry, color: string | ((x: number, y: number, z: number) => THREE.Color)): THREE.BufferGeometry {
  const g = geo.index ? geo.toNonIndexed() : geo;
  g.deleteAttribute('uv');
  const p = g.getAttribute('position');
  const c = typeof color === 'string' ? new THREE.Color(color) : null;
  const arr = new Float32Array(p.count * 3);
  for (let i = 0; i < p.count; i++) (c ?? (color as (x: number, y: number, z: number) => THREE.Color)(p.getX(i), p.getY(i), p.getZ(i))).toArray(arr, i * 3);
  g.setAttribute('color', new THREE.BufferAttribute(arr, 3));
  return g;
}

const merge = (parts: THREE.BufferGeometry[]) => mergeGeometries(parts, false)!;
const box = (w: number, h: number, d: number, x: number, y: number, z: number) => new THREE.BoxGeometry(w, h, d).translate(x, y, z);

interface Placed {
  distM: number;
  matrix: THREE.Matrix4;
  color?: THREE.Color;
}

/** Instanced in chunks along the road, so whatever is behind or far ahead is culled. */
function placeChunked(ctx: DetailContext, geo: THREE.BufferGeometry, mat: THREE.Material, items: Placed[], decoration = false) {
  ctx.track.geos.add(geo);
  ctx.track.mats.add(mat);
  const chunks = new Map<number, Placed[]>();
  for (const it of items) {
    const id = Math.floor(it.distM / CHUNK_M);
    const list = chunks.get(id);
    if (list) list.push(it);
    else chunks.set(id, [it]);
  }
  for (const list of chunks.values()) {
    const inst = new THREE.InstancedMesh(geo, mat, list.length);
    list.forEach((it, i) => {
      inst.setMatrixAt(i, it.matrix);
      if (it.color) inst.setColorAt(i, it.color);
    });
    inst.userData.decoration = decoration;
    inst.receiveShadow = true;
    inst.computeBoundingSphere();
    ctx.root.add(inst);
  }
}

const UP = new THREE.Vector3(0, 1, 0);

/** Transform standing on the ground at (distance, lateral offset), facing along the road plus `yaw`. */
function standAt(ctx: DetailContext, distM: number, lat: number, yaw: number, scale: number | THREE.Vector3 = 1, lift = 0): THREE.Matrix4 {
  const s = ctx.spline.sampleAtDistance(distM);
  const pos = s.position.clone().addScaledVector(s.right, lat);
  pos.y += ctx.offsetY(lat, distM, s.position.y) + lift;
  const sc = typeof scale === 'number' ? new THREE.Vector3(scale, scale, scale) : scale;
  return new THREE.Matrix4().compose(pos, new THREE.Quaternion().setFromAxisAngle(UP, s.headingRad + yaw), sc);
}

/** Makes instances sway or hop on the GPU. `body` may use `wdPhase` (0..1 per instance), `wdTime` and `transformed`. */
function animate(mat: THREE.Material, time: { value: number }, body: string, key: string) {
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.wdTime = time;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nuniform float wdTime;')
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        #ifdef USE_INSTANCING
          float wdPhase = fract(instanceMatrix[3].x * 0.137 + instanceMatrix[3].z * 0.311);
        #else
          float wdPhase = 0.0;
        #endif
        ${body}`
      );
  };
  mat.customProgramCacheKey = () => key;
}

/**
 * Ground material: brightens and varies the grass, lays out farm fields away from the road,
 * and blends in rock on steep faces and snow at altitude.
 */
export function createTerrainMaterial(
  biome: StageBiome,
  grass: { map: THREE.Texture; normalMap: THREE.Texture; roughnessMap: THREE.Texture },
  cliff: { map: THREE.Texture },
  snowFromM: number,
  cityFromM: number
): THREE.MeshStandardMaterial {
  const mat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    map: grass.map,
    normalMap: grass.normalMap,
    normalScale: new THREE.Vector2(0.8, 0.8),
    roughnessMap: grass.roughnessMap,
    roughness: 0.95,
    metalness: 0,
    envMapIntensity: 0.8,
  });
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.wdCliff = { value: cliff.map };
    shader.uniforms.wdSnowFrom = { value: snowFromM };
    shader.uniforms.wdCityFrom = { value: cityFromM };
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 wdPos;\nvarying vec3 wdUpN;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nwdPos = position;\nwdUpN = normal;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\nvarying vec3 wdPos;\nvarying vec3 wdUpN;\nuniform sampler2D wdCliff;\nuniform float wdSnowFrom;\nuniform float wdCityFrom;\n${NOISE_GLSL}`)
      .replace(
        '#include <color_fragment>',
        `
        float wdLat = vMapUv.x * 30.0 - 180.0;
        float wdD = vMapUv.y * 30.0;
        float wdAbs = abs(wdLat);
        float wdBig = wdNoise(vec2(wdLat, wdD) * 0.045);
        float wdMid = wdNoise(vec2(wdLat, wdD) * 0.27);
        // A second, much larger tile hides the repetition of the first
        vec3 wdFar = texture2D(map, vMapUv * 0.21).rgb;
        vec3 wdTex = mix(diffuseColor.rgb, wdFar, 0.45);
        float wdLum = dot(wdTex, vec3(0.3, 0.59, 0.11));
        vec3 wdGround = mix(vec3(wdLum), wdTex, 0.45) * vColor * (1.35 + wdBig * 0.85) * (0.78 + wdMid * 0.44);
        ${
          biome === 'alpine'
            ? ''
            : `
        // Patchwork of crops with ragged edges and drill lines
        float wdSide = step(0.0, wdLat);
        vec2 wdCell = vec2(floor((wdAbs - 24.0 + wdMid * 1.5) / 46.0) + wdSide * 17.0, floor((wdD + wdSide * 70.0 + wdMid * 1.5) / 150.0));
        float wdPick = wdHash(wdCell + 3.0);
        vec3 wdCrop = wdPick < 0.26 ? vec3(0.62, 0.5, 0.2) : wdPick < 0.4 ? vec3(0.68, 0.6, 0.07) : wdPick < 0.62 ? vec3(0.2, 0.33, 0.09) : wdPick < 0.74 ? vec3(0.3, 0.2, 0.13) : vec3(0.27, 0.36, 0.13);
        float wdRows = 0.88 + 0.12 * sin(wdLat * 2.6 + wdD * 0.02);
        float wdField = smoothstep(23.0, 25.0, wdAbs + wdMid * 1.5) * ${biome === 'coastal' ? '(1.0 - wdSide)' : biome === 'hills' ? '0.8' : '1.0'};
        wdGround = mix(wdGround, wdCrop * wdRows * (0.42 + wdLum * 1.2), wdField * 0.85);`
        }
        float wdSteep = 1.0 - clamp(wdUpN.y, 0.0, 1.0);
        float wdRock = ${biome === 'alpine' ? 'smoothstep(0.1, 0.26, wdSteep + (wdMid - 0.5) * 0.12) * smoothstep(12.0, 26.0, wdAbs)' : '0.0'};
        vec3 wdStone = texture2D(wdCliff, vMapUv * 1.3).rgb * texture2D(wdCliff, vMapUv * 0.31).rgb;
        wdStone = mix(vec3(dot(wdStone, vec3(0.333))), wdStone, 0.35) * vec3(2.2, 2.2, 2.3) + 0.04;
        wdGround = mix(wdGround, wdStone, wdRock);
        float wdSnow = smoothstep(wdSnowFrom, wdSnowFrom + 160.0, wdPos.y + (wdBig - 0.5) * 220.0) * smoothstep(7.0, 12.0, wdAbs + wdMid * 4.0);
        wdGround = mix(wdGround, vec3(0.86, 0.9, 0.96), wdSnow * (1.0 - wdRock * 0.45));
        // Gravel shoulder
        float wdGravel = 1.0 - smoothstep(5.3, 6.6, wdAbs + (wdMid - 0.5) * 1.6);
        wdGround = mix(wdGround, vec3(0.25, 0.235, 0.2) * (0.45 + wdLum * 1.5), wdGravel);
        // City streets: kerb stones, then flagstone pavement up to the house fronts
        float wdCity = smoothstep(wdCityFrom - 6.0, wdCityFrom + 6.0, wdD) * (1.0 - smoothstep(46.0, 60.0, wdAbs));
        vec2 wdFlag = abs(fract(vec2(wdLat / 1.2, wdD / 0.8 + floor(wdLat / 1.2) * 0.5)) - 0.5);
        float wdJoint = smoothstep(0.44, 0.49, max(wdFlag.x, wdFlag.y));
        vec3 wdPave = vec3(0.36, 0.35, 0.34) * (0.86 + wdHash(floor(vec2(wdLat / 1.2, wdD / 0.8 + floor(wdLat / 1.2) * 0.5))) * 0.24) * (1.0 - wdJoint * 0.4);
        wdPave = mix(wdPave, vec3(0.5, 0.49, 0.47), step(4.75, wdAbs) * step(wdAbs, 5.05));
        wdGround = mix(wdGround, wdPave, wdCity);
        diffuseColor.rgb = wdGround;`
      );
  };
  mat.customProgramCacheKey = () => `terrain-${biome}`;
  return mat;
}

/** Ring of distant relief that travels with the rider, like a real horizon. Returns the per-frame follower. */
export function addHorizon(ctx: DetailContext): (playerDistM: number) => void {
  const { biome } = ctx;
  const alpine = biome === 'alpine';
  const SEG = biome === 'alpine' ? 560 : 260;
  const layers = alpine
    ? [
        { r: 880, base: -190, amp: 520, min: 270, rough: 1, low: '#5c7183', high: '#eef3fb', snow: 0.66 },
        { r: 660, base: -190, amp: 230, min: 190, rough: 0.6, low: '#3d5a3a', high: '#6f7f72', snow: 2 },
      ]
    : [
        { r: 880, base: -60, amp: biome === 'hills' ? 120 : 62, min: biome === 'hills' ? 74 : 60, rough: 0.35, low: '#6f8c74', high: '#86a08a', snow: 2 },
        { r: 690, base: -60, amp: biome === 'hills' ? 66 : 26, min: 58, rough: 0.25, low: '#55753f', high: '#6d8b52', snow: 2 },
      ];
  const group = new THREE.Group();
  const mat = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide, flatShading: alpine });
  ctx.track.mats.add(mat);
  // Periodic ridged noise around the compass
  const ridge = (a: number, seed: number, rough: number) => {
    let h = 0;
    let amp = 1;
    let norm = 0;
    for (let o = 0; o < 5; o++) {
      const f = [3, 7, 13, 29, 61][o];
      const n = Math.sin(a * f + seed * (o + 1) * 1.7) * 0.6 + Math.sin(a * (f + 2) + seed * 3.1 * (o + 1)) * 0.4;
      h += (rough > 0.5 ? 1 - Math.abs(n) * 1.25 : 0.5 + n * 0.5) * amp;
      norm += amp;
      amp *= 0.35 + rough * 0.17;
    }
    return Math.max(0, h / norm);
  };
  // Smooth value noise, wrapped around the ring, for buttresses and gullies
  const crag = (x: number, y: number, seed: number) => {
    const n = Math.round(SEG / 5);
    const xi = Math.floor(x);
    const yi = Math.floor(y);
    const g = (a: number, b: number) => rand((a % n) * 17.3 + b * 91.7 + seed * 7.1) - 0.5;
    const u = THREE.MathUtils.smoothstep(x - xi, 0, 1);
    const v = THREE.MathUtils.smoothstep(y - yi, 0, 1);
    return THREE.MathUtils.lerp(THREE.MathUtils.lerp(g(xi, yi), g(xi + 1, yi), u), THREE.MathUtils.lerp(g(xi, yi + 1), g(xi + 1, yi + 1), u), v);
  };
  layers.forEach((L, li) => {
    const rows = alpine ? 34 : 9;
    const pos: number[] = [];
    const col: number[] = [];
    const idx: number[] = [];
    const low = new THREE.Color(L.low);
    const high = new THREE.Color(L.high);
    const rock = new THREE.Color('#6d7682');
    const c = new THREE.Color();
    for (let i = 0; i <= SEG; i++) {
      const a = (i / SEG) * Math.PI * 2;
      // The sea lies to the right of the coast roads: let the land sink away there
      const sea = biome === 'coastal' ? THREE.MathUtils.smoothstep(Math.cos(a), -0.25, 0.12) : 0;
      const top = (L.min + ridge(a, 2.3 + li * 4.1, L.rough) * L.amp) * (1 - sea) - sea * 40;
      for (let r = 0; r < rows; r++) {
        const t = r / (rows - 1);
        const jag = alpine && r > 0 && r < rows - 1 ? crag(i / 5, r / 3.2, li) * 46 + (rand(i * 7.7 + r * 31.1 + li) - 0.5) * 6 : 0;
        const rad = L.r - (1 - t) * 90 + jag;
        const y = L.base + top * Math.pow(t, alpine ? 1.15 : 0.8) + jag * 0.4;
        pos.push(Math.cos(a) * rad, y, Math.sin(a) * rad);
        c.copy(low).lerp(high, t);
        if (L.snow < 1) {
          const lvl = t * (top / (L.min + L.amp)) + (rand(i * 3.3 + r * 5.9) - 0.5) * 0.3;
          c.copy(lvl > L.snow ? high : lvl > L.snow * 0.5 ? rock : low);
        }
        c.multiplyScalar(0.9 + rand(i * 1.3 + r) * 0.2);
        col.push(c.r, c.g, c.b);
      }
      if (i < SEG) {
        for (let r = 0; r < rows - 1; r++) {
          const p = i * rows + r;
          idx.push(p, p + 1, p + rows, p + 1, p + rows + 1, p + rows);
        }
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    g.setIndex(idx);
    g.computeVertexNormals();
    ctx.track.geos.add(g);
    const m = new THREE.Mesh(g, mat);
    m.frustumCulled = false;
    m.renderOrder = -1;
    group.add(m);
  });
  ctx.root.add(group);
  const scratch = ctx.spline.sampleAtDistance(0);
  return (playerDistM) => {
    ctx.spline.sampleAtDistanceInto(playerDistM, scratch);
    group.position.set(scratch.position.x, biome === 'coastal' ? 0 : scratch.position.y, scratch.position.z);
  };
}

/** Grass clumps and wild flowers on the verges, swaying in the wind. */
export function addVerge(ctx: DetailContext) {
  const { biome, spline } = ctx;
  const blades: THREE.BufferGeometry[] = [];
  const blade = (x: number, z: number, h: number, yaw: number, lean: number, w = 0.02) => {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute([-w, 0, 0, w, 0, 0, 0, h, lean], 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute([0, 1, 0, 0, 1, 0, 0, 1, 0], 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 1, 0, 0.5, 1], 2));
    g.rotateY(yaw).translate(x, 0, z);
    const n = g.getAttribute('normal');
    for (let i = 0; i < 3; i++) n.setXYZ(i, 0, 1, 0);
    return g;
  };
  for (let i = 0; i < 24; i++) {
    const a = rand(i + 2) * Math.PI * 2;
    const r = rand(i + 40) * 0.5;
    blades.push(blade(Math.cos(a) * r, Math.sin(a) * r, 0.13 + rand(i + 9) * 0.24, rand(i + 70) * Math.PI, (rand(i + 5) - 0.5) * 0.24));
  }
  const root = new THREE.Color('#6b7d42');
  const tip = new THREE.Color('#dbe3a6');
  const clump = tinted(merge(blades), (_x, y) => root.clone().lerp(tip, Math.min(1, y / 0.34)));
  const heads: THREE.BufferGeometry[] = [];
  for (let i = 0; i < 9; i++) {
    const a = rand(i + 300) * Math.PI * 2;
    const r = rand(i + 340) * 0.6;
    heads.push(new THREE.OctahedronGeometry(0.035).translate(Math.cos(a) * r, 0.2 + rand(i + 360) * 0.2, Math.sin(a) * r));
  }
  const flower = tinted(merge(heads.map((h) => (h.index ? h.toNonIndexed() : h))), '#ffffff');

  const grassMat = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide });
  const flowerMat = new THREE.MeshLambertMaterial({ vertexColors: true });
  const sway = 'float wdSway = sin(wdTime * 2.1 + wdPhase * 25.0) * transformed.y * 0.22; transformed.x += wdSway; transformed.z += wdSway * 0.6;';
  animate(grassMat, ctx.time, sway, 'verge');
  animate(flowerMat, ctx.time, sway, 'verge-fl');
  // Blades are lit like the ground they stand on, whichever way they face
  const swayCompile = grassMat.onBeforeCompile;
  grassMat.onBeforeCompile = (shader, renderer) => {
    swayCompile.call(grassMat, shader, renderer);
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <normal_fragment_begin>',
      'vec3 normal = normalize(vNormal);\nvec3 nonPerturbedNormal = normal;'
    );
  };

  const tints = {
    coastal: ['#c9c98a', '#aebb74', '#d8cf9a'],
    hills: ['#8db35a', '#a5c267', '#7da04e'],
    boulevard: ['#94ad5e', '#a9b86a', '#83a055'],
    alpine: ['#94b765', '#7ea254', '#b0c47a'],
  }[biome].map((h) => new THREE.Color(h));
  const petals = (biome === 'boulevard' ? ['#dc2626', '#f8fafc', '#facc15'] : biome === 'alpine' ? ['#a78bfa', '#f8fafc', '#facc15'] : ['#f8fafc', '#facc15', '#f472b6']).map((h) => new THREE.Color(h));

  const grass: Placed[] = [];
  const flowers: Placed[] = [];
  const step = Math.max(0.42, spline.totalLengthM / 34000);
  let k = 0;
  for (let d = 5; d < spline.totalLengthM - 5; d += step) {
    k++;
    if (d > ctx.cityFromM - 4) break;
    for (const side of [-1, 1]) {
      const r = rand(k * 2 + (side > 0 ? 1 : 0));
      const lat = side * (ctx.roadHalfWidth + 0.75 + r * r * 8.5);
      if (Math.abs(lat) > ctx.reach(d, side)) continue;
      const sc = 0.65 + rand(k + 0.5) * 0.85;
      grass.push({ distM: d, matrix: standAt(ctx, d, lat, r * 40, new THREE.Vector3(sc * 1.25, sc, sc * 1.25), 0.01), color: tints[k % tints.length] });
      // Flowers gather in drifts
      if (Math.sin(d * 0.021 + side) > 0.35 && rand(k * 3.1 + side) > 0.72) {
        flowers.push({ distM: d, matrix: standAt(ctx, d, lat, r * 9, sc), color: petals[Math.floor(rand(Math.floor(d / 60) + side * 5) * petals.length)] });
      }
    }
  }
  placeChunked(ctx, clump, grassMat, grass, true);
  placeChunked(ctx, flower, flowerMat, flowers, true);
}

const SHIRTS = ['#facc15', '#ef4444', '#3b82f6', '#10b981', '#f97316', '#f8fafc', '#ec4899', '#1e293b', '#a3e635', '#38bdf8', '#e2d3b5'].map((h) => new THREE.Color(h));

function buildPerson(armsUp: boolean) {
  const limb = (r: number, len: number) => new THREE.CapsuleGeometry(r, len, 2, 6);
  const torso = limb(0.15, 0.36).scale(1.15, 1, 0.75).translate(0, 1.17, 0);
  const arms = [-1, 1].map((s) =>
    armsUp
      ? limb(0.045, 0.46).rotateZ(-s * 0.32).translate(s * 0.27, 1.62, 0)
      : limb(0.045, 0.4).rotateX(-0.9).rotateZ(s * 0.25).translate(s * 0.2, 1.2, 0.17)
  );
  const clothes = tinted(merge([torso, ...arms].map((g) => (g.index ? g.toNonIndexed() : g))), '#ffffff');
  const fixed = merge([
    tinted(limb(0.07, 0.68).translate(-0.085, 0.45, 0), '#27324a'),
    tinted(limb(0.07, 0.68).translate(0.085, 0.45, 0), '#27324a'),
    tinted(new THREE.SphereGeometry(0.11, 8, 6).scale(0.92, 1.12, 1).translate(0, 1.61, 0.01), '#d9a27c'),
    tinted(new THREE.SphereGeometry(0.118, 8, 5, 0, Math.PI * 2, 0, Math.PI * 0.5).translate(0, 1.64, -0.012), '#3b2a1e'),
    ...[-1, 1].map((s) => tinted(new THREE.SphereGeometry(0.05, 5, 4).translate(armsUp ? s * 0.35 : s * 0.13, armsUp ? 1.9 : 1.32, armsUp ? 0 : 0.36), '#d9a27c')),
  ]);
  return { clothes, fixed };
}

export interface CrowdZone {
  fromM: number;
  toM: number;
  /** People per metre of road and side. */
  density: number;
  /** Closest standing line, from the road centre. */
  lat: number;
  rows?: number;
}

/** Spectators facing the road, some cheering with raised arms, some waving flags. */
export function addCrowd(ctx: DetailContext, zones: CrowdZone[]) {
  const up: Placed[] = [];
  const calm: Placed[] = [];
  const flags: Placed[] = [];
  let k = 0;
  for (const z of zones) {
    const from = Math.max(3, z.fromM);
    const to = Math.min(ctx.spline.totalLengthM + 60, z.toM);
    for (let row = 0; row < (z.rows ?? 1); row++) {
      for (let d = from; d < to; d += 1 / z.density) {
        for (const side of [-1, 1]) {
          k++;
          if (rand(k * 1.7) < 0.16 + row * 0.18) continue;
          const dd = Math.min(to, d + rand(k) * 0.7);
          const lat = side * (z.lat + row * 0.85 + rand(k + 50) * 0.45);
          // Heads turn towards the oncoming riders
          const yaw = (side > 0 ? -Math.PI / 2 : Math.PI / 2) + side * (0.35 + rand(k + 90) * 0.5);
          const item: Placed = {
            distM: dd,
            matrix: standAt(ctx, dd, lat, yaw, 0.94 + rand(k + 7) * 0.16, 0.02),
            color: SHIRTS[Math.floor(rand(k + 21) * SHIRTS.length)],
          };
          (rand(k + 33) > 0.45 ? up : calm).push(item);
          if (rand(k + 77) > 0.93) flags.push({ distM: dd, matrix: standAt(ctx, dd, lat + side * 0.25, yaw, 1), color: SHIRTS[k % 7] });
        }
      }
    }
  }
  if (up.length + calm.length === 0) return;
  const hop = 'transformed.y += max(0.0, sin(wdTime * (6.0 + wdPhase * 2.5) + wdPhase * 40.0)) * 0.13;';
  const wave = 'if (transformed.y > 1.35) transformed.x += sin(wdTime * 7.0 + wdPhase * 30.0) * (transformed.y - 1.35) * 0.3;';
  for (const [list, armsUp] of [[up, true], [calm, false]] as const) {
    if (!list.length) continue;
    const g = buildPerson(armsUp);
    const move = armsUp ? hop + wave : 'transformed.x += sin(wdTime * 1.3 + wdPhase * 30.0) * transformed.y * 0.012;';
    const clothes = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85 });
    const fixed = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8 });
    animate(clothes, ctx.time, move, `crowd-${armsUp}`);
    animate(fixed, ctx.time, move, `crowd-${armsUp}`);
    placeChunked(ctx, g.clothes, clothes, list);
    placeChunked(ctx, g.fixed, fixed, list.map((i) => ({ distM: i.distM, matrix: i.matrix })));
  }
  if (flags.length) {
    const cloth = tinted(new THREE.PlaneGeometry(0.9, 0.58, 8, 2).translate(0.47, 2.72, 0), '#ffffff');
    const pole = tinted(new THREE.CylinderGeometry(0.014, 0.014, 2.0, 4).translate(0, 2.02, 0), '#d6d3d1');
    const mat = new THREE.MeshStandardMaterial({ vertexColors: true, side: THREE.DoubleSide, roughness: 0.8 });
    animate(mat, ctx.time, 'if (transformed.x > 0.03) transformed.z += sin(transformed.x * 7.0 - wdTime * 9.0 + wdPhase * 20.0) * transformed.x * 0.16;', 'flag');
    placeChunked(ctx, merge([cloth, pole]), mat, flags);
  }
}

function boardTexture(texts: Array<[string, string, string]>, w = 1024, h = 128): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d')!;
  const cw = w / texts.length;
  texts.forEach(([t, bg, fg], i) => {
    ctx.fillStyle = bg;
    ctx.fillRect(i * cw, 0, cw, h);
    ctx.fillStyle = fg;
    ctx.font = `italic 900 ${Math.round(h * 0.52)}px Arial, sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(t.toUpperCase(), (i + 0.5) * cw, h * 0.54, cw * 0.88);
  });
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

/** Continuous printed barriers along both sides of the finishing straight. */
export function addBarriers(ctx: DetailContext, fromM: number, toM: number, raceName: string) {
  const len = 5;
  const tex = boardTexture([[raceName, '#0f172a', '#facc15'], ['Peloton Career', '#facc15', '#0f172a']]);
  ctx.track.texs.add(tex);
  const face = new THREE.PlaneGeometry(len, 0.92).translate(0, 0.62, 0);
  const faceMat = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.6, side: THREE.DoubleSide });
  const frame = merge([
    tinted(box(len, 0.05, 0.05, 0, 1.12, 0), '#cbd5e1'),
    tinted(box(0.05, 1.1, 0.05, -len / 2, 0.56, 0), '#cbd5e1'),
    tinted(box(0.05, 0.05, 0.75, -len / 2 + 0.3, 0.05, 0), '#94a3b8'),
  ]);
  const frameMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.4, metalness: 0.5 });
  const items: Placed[] = [];
  for (let d = Math.max(4, fromM); d < toM - len / 2; d += len) {
    for (const side of [-1, 1]) items.push({ distM: d, matrix: standAt(ctx, d, side * (ctx.roadHalfWidth + 0.35), side > 0 ? -Math.PI / 2 : Math.PI / 2) });
  }
  placeChunked(ctx, face, faceMat, items);
  placeChunked(ctx, frame, frameMat, items.map((i) => ({ ...i })));
}

/** Truss gantry with a two-sided banner, used for the start, sprints, climbs and the finish. */
export function createGantry(opts: {
  banner: THREE.Texture;
  roadHalfWidth: number;
  isFinish: boolean;
  color: string;
  track: DisposeTrack;
}): THREE.Group {
  const { isFinish, track } = opts;
  const g = new THREE.Group();
  const span = opts.roadHalfWidth * 2 + 2.2;
  const h = isFinish ? 6.6 : 5.3;
  const depth = isFinish ? 1.5 : 0.8;
  const steel = '#aab4c2';
  const parts: THREE.BufferGeometry[] = [];
  for (const s of [-1, 1]) {
    const x = (s * span) / 2;
    for (const ox of [-0.22, 0.22]) for (const oz of [-depth / 2, depth / 2]) parts.push(tinted(new THREE.CylinderGeometry(0.045, 0.045, h, 6).translate(x + ox, h / 2, oz), steel));
    for (let y = 0.4; y < h - 0.4; y += 0.8) {
      parts.push(tinted(new THREE.CylinderGeometry(0.02, 0.02, depth * 1.12, 4).rotateX(Math.PI / 2 + 0.5).translate(x - 0.22, y, 0), steel));
      parts.push(tinted(new THREE.CylinderGeometry(0.02, 0.02, depth * 1.12, 4).rotateX(Math.PI / 2 - 0.5).translate(x + 0.22, y, 0), steel));
    }
    // Padded foot in race colours
    parts.push(tinted(box(0.75, 1.5, depth + 0.35, x, 0.75, 0), opts.color));
  }
  const frameGeo = merge(parts);
  const frameMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.4, metalness: 0.35 });
  g.add(new THREE.Mesh(frameGeo, frameMat));
  const bh = isFinish ? 1.9 : 1.35;
  const bannerMat = new THREE.MeshStandardMaterial({ map: opts.banner, roughness: 0.55 });
  const sideMat = new THREE.MeshStandardMaterial({ color: opts.color, roughness: 0.6 });
  const bannerGeo = new THREE.BoxGeometry(span + 0.7, bh, depth + 0.1);
  const banner = new THREE.Mesh(bannerGeo, [sideMat, sideMat, sideMat, sideMat, bannerMat, bannerMat]);
  banner.position.y = h - bh / 2;
  banner.castShadow = true;
  g.add(banner);
  track.geos.add(frameGeo).add(bannerGeo);
  track.mats.add(frameMat).add(bannerMat).add(sideMat);
  track.texs.add(opts.banner);
  return g;
}

/** Stands, marquees and team buses around the finish line. */
export function addFinishVillage(ctx: DetailContext) {
  const L = ctx.spline.totalLengthM;
  if (L < 300) return;
  const seaward = ctx.biome === 'coastal' || ctx.biome === 'alpine';
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.75 });

  const stand: THREE.BufferGeometry[] = [];
  for (let r = 0; r < 5; r++) stand.push(tinted(box(12, 0.42 * (r + 1), 0.9, 0, 0.21 * (r + 1), -r * 0.9), r % 2 ? '#475569' : '#64748b'));
  stand.push(tinted(box(12.4, 0.14, 5.2, 0, 5.1, -1.9), '#f8fafc'));
  for (const x of [-6, 0, 6]) stand.push(tinted(box(0.12, 5.1, 0.12, x, 2.55, -4.3), '#cbd5e1'));
  const stands: Placed[] = [];
  const fans: Array<{ d: number; lat: number; lift: number; side: number }> = [];
  for (const side of seaward ? [-1] : [-1, 1]) {
    for (const d of [L - 14, L - 27, L - 40]) {
      stands.push({ distM: d, matrix: standAt(ctx, d, side * 9.2, side > 0 ? -Math.PI / 2 : Math.PI / 2) });
      for (let r = 0; r < 5; r++) for (let i = 0; i < 13; i++) fans.push({ d: d - 5.4 + i * 0.9, lat: side * (9.2 + r * 0.9), lift: 0.42 * (r + 1), side });
    }
  }
  placeChunked(ctx, merge(stand), mat, stands);

  const seated = buildPerson(true);
  const clothes = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85 });
  const skin = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8 });
  const wave = 'transformed.y += max(0.0, sin(wdTime * 5.0 - instanceMatrix[3].z * 0.35)) * 0.16;';
  animate(clothes, ctx.time, wave, 'stand');
  animate(skin, ctx.time, wave, 'stand');
  const people = fans
    .filter((_, i) => rand(i * 2.3) > 0.12)
    .map((f, i) => ({ distM: f.d, matrix: standAt(ctx, f.d, f.lat, f.side > 0 ? -Math.PI / 2 : Math.PI / 2, 0.92, f.lift), color: SHIRTS[Math.floor(rand(i + 5) * SHIRTS.length)] }));
  placeChunked(ctx, seated.clothes, clothes, people);
  placeChunked(ctx, seated.fixed, skin, people.map((p) => ({ distM: p.distM, matrix: p.matrix })));

  const tent = merge([
    tinted(new THREE.ConeGeometry(3.4, 1.7, 4).rotateY(Math.PI / 4).translate(0, 3.35, 0), '#f8fafc'),
    tinted(box(4.7, 0.35, 4.7, 0, 2.45, 0), '#facc15'),
    ...[-1, 1].flatMap((x) => [-1, 1].map((z) => tinted(box(0.09, 2.4, 0.09, x * 2.25, 1.2, z * 2.25), '#94a3b8'))),
    tinted(box(4.4, 2.1, 0.06, 0, 1.2, -2.2), '#e2e8f0'),
  ]);
  const tentMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8, side: THREE.DoubleSide });
  const tents: Placed[] = [];
  for (let i = 0; i < 9; i++) {
    const side = seaward || i % 3 !== 2 ? -1 : 1;
    const d = L - 62 - i * 7;
    tents.push({ distM: d, matrix: standAt(ctx, d, side * 11.5, side > 0 ? -Math.PI / 2 : Math.PI / 2, 0.9) });
  }
  placeChunked(ctx, tent, tentMat, tents);

  // White-bodied coaches; the skirt takes the team colour
  const body = merge([
    tinted(box(2.5, 2.6, 11, 0, 1.95, 0), '#f1f5f9'),
    tinted(box(2.54, 0.95, 9.4, 0, 2.35, 0.3), '#0f172a'),
    tinted(box(2.3, 1.25, 0.06, 0, 2.2, 5.52), '#0f172a'),
    ...[-1, 1].flatMap((x) => [-3.6, 3.4].map((z) => tinted(new THREE.CylinderGeometry(0.5, 0.5, 0.3, 12).rotateZ(Math.PI / 2).translate(x * 1.12, 0.5, z), '#1e293b'))),
  ]);
  const skirt = tinted(box(2.56, 0.7, 11.04, 0, 1.1, 0), '#ffffff');
  const busMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.3, metalness: 0.1 });
  const skirtMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.35 });
  const buses: Placed[] = [];
  const busColors = ['#dc2626', '#0ea5e9', '#facc15', '#16a34a', '#db2777', '#1d4ed8'];
  for (let i = 0; i < 6; i++) {
    const d = L - 140 - i * 15;
    if (d < 40) break;
    buses.push({ distM: d, matrix: standAt(ctx, d, -13.2, 0.04, 1), color: new THREE.Color(busColors[i]) });
  }
  placeChunked(ctx, body, busMat, buses.map((b) => ({ distM: b.distM, matrix: b.matrix })));
  placeChunked(ctx, skirt, skirtMat, buses);
}

/** Crash barrier on the drop side of mountain roads and marker posts everywhere. */
export function addRoadFurniture(ctx: DetailContext) {
  const { spline, biome } = ctx;
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.45, metalness: 0.25 });
  if (biome === 'alpine') {
    const rail = merge([
      tinted(box(6.1, 0.13, 0.05, 0, 0.72, 0.03), '#cbd5e1'),
      tinted(box(6.1, 0.13, 0.05, 0, 0.54, 0.03), '#b6c1cf'),
      tinted(box(0.1, 0.8, 0.1, -3, 0.36, -0.05), '#8794a6'),
      tinted(box(0.1, 0.8, 0.1, 0, 0.36, -0.05), '#8794a6'),
    ]);
    const items: Placed[] = [];
    for (let d = 20; d < spline.totalLengthM - 300; d += 6) items.push({ distM: d, matrix: standAt(ctx, d, ctx.roadHalfWidth + 0.7, -Math.PI / 2) });
    placeChunked(ctx, rail, mat, items);
  }
  const post = merge([
    tinted(box(0.11, 0.95, 0.09, 0, 0.45, 0), '#f1f5f9'),
    tinted(box(0.115, 0.17, 0.095, 0, 0.74, 0), '#0f172a'),
    tinted(box(0.05, 0.09, 0.1, 0, 0.74, 0), '#fb923c'),
  ]);
  const posts: Placed[] = [];
  for (let d = 30; d < spline.totalLengthM - 300; d += 50) {
    for (const side of biome === 'alpine' ? [-1] : [-1, 1]) posts.push({ distM: d, matrix: standAt(ctx, d, side * (ctx.roadHalfWidth + 0.85), 0) });
  }
  placeChunked(ctx, post, mat, posts);
}

/** Livestock and round bales in the fields, for life beyond the road. */
export function addFarmLife(ctx: DetailContext) {
  const { spline, biome } = ctx;
  const animal = (body: string, patch: string, legs: string, s: number) =>
    merge([
      tinted(new THREE.SphereGeometry(0.42, 10, 7).scale(0.72, 0.78, 1.5).translate(0, 0.95, 0), (x, y, z) => new THREE.Color(Math.sin(x * 9 + z * 5) + Math.sin(y * 8 - z * 7) > 0.7 ? patch : body)),
      tinted(new THREE.SphereGeometry(0.19, 8, 6).scale(0.8, 0.95, 1.4).translate(0, 1.12, 0.78), patch),
      ...[-1, 1].flatMap((x) => [-0.38, 0.38].map((z) => tinted(new THREE.CylinderGeometry(0.055, 0.045, 0.72, 5).translate(x * 0.17, 0.36, z), legs))),
    ]).scale(s, s, s);
  const cow = animal('#f1ece4', biome === 'alpine' ? '#8a5a3a' : '#2b2523', '#d9cfc2', 1.25);
  const sheep = animal('#e9e4d8', '#3a3432', '#3a3432', 0.72);
  const bale = tinted(new THREE.CylinderGeometry(0.75, 0.75, 1.2, 14).rotateZ(Math.PI / 2).translate(0, 0.72, 0), '#d9b768');
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95 });
  const herd: Placed[] = [];
  const bales: Placed[] = [];
  let k = 0;
  for (let d = 160; d < spline.totalLengthM - 500; d += 260) {
    k++;
    const side = biome === 'coastal' || biome === 'alpine' ? -1 : rand(k) > 0.5 ? 1 : -1;
    const max = ctx.reach(d, side) - 6;
    const useBales = biome !== 'alpine' && rand(k + 11) > 0.55;
    for (let i = 0; i < 7; i++) {
      const lat = side * Math.min(max, 20 + rand(k * 9 + i) * 26);
      const dd = d + rand(k * 5 + i + 0.3) * 60;
      const item: Placed = { distM: dd, matrix: standAt(ctx, dd, lat, rand(k + i * 3) * 6.3, 1, -0.06) };
      (useBales ? bales : herd).push(item);
    }
  }
  placeChunked(ctx, biome === 'coastal' ? sheep : cow, mat, herd);
  placeChunked(ctx, bale, mat, bales);
}

/** Slim street lamp; the arm points along -Z. */
export function createLampAsset(track: DisposeTrack): LoadedModelAsset {
  const geometry = merge([
    tinted(new THREE.CylinderGeometry(0.05, 0.085, 6.2, 8).translate(0, 3.1, 0), '#475569'),
    tinted(new THREE.CylinderGeometry(0.035, 0.04, 1.5, 6).rotateX(Math.PI / 2 - 0.16).translate(0, 6.28, -0.72), '#475569'),
    tinted(box(0.22, 0.09, 0.62, 0, 6.36, -1.6), '#e2e8f0'),
  ]);
  const material = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.45, metalness: 0.3 });
  track.geos.add(geometry);
  track.mats.add(material);
  return { key: 'lamp1', baseOffsetY: 0, size: new THREE.Vector3(0.3, 6.4, 1.9), parts: [{ geometry, material, localMatrix: new THREE.Matrix4() }] };
}
