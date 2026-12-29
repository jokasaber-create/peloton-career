import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { StageBiome } from '../types/game';
import { CourseSpline } from '../engine/CourseSpline';
import { LoadedModelAsset } from './AssetManager';
import type { Spectator } from './crowd';
import { Stretch, stretchAt } from '../engine/landscape';
import type { ClimbMarkerSpec, FeedZoneSpec, SectorSignSpec } from '../engine/routeMarkers';
import { massifHeight, spireShare } from './horizonShapes';
import { DRAW_ORDER } from './drawOrder';
import type { GroundLook, LandLook, Relief } from './landscapeLooks';
import type { RaceDress } from './raceDress';

export interface DisposeTrack {
  geos: Set<THREE.BufferGeometry>;
  mats: Set<THREE.Material>;
  texs: Set<THREE.Texture>;
}

export interface DetailContext {
  root: THREE.Group;
  spline: CourseSpline;
  biome: StageBiome;
  /** Set when the course has a landscape of its own. */
  land?: LandLook;
  track: DisposeTrack;
  roadHalfWidth: number;
  /** Terrain height relative to the road centre. */
  offsetY: (lat: number, distM: number, roadElevM: number) => number;
  /** Shared clock for wind and crowd movement; everything animates on the GPU. */
  time: { value: number };
  /** How far the ground reaches on a side before it would fold into the next bend. */
  reach: (distM: number, side: number) => number;
  /** True out on a lake, where nothing may be planted or built. */
  isWater?: (distM: number, lat: number) => boolean;
  /** True where a landmark stands or would be hidden. */
  isTaken?: (distM: number, lat: number) => boolean;
  /** Where the course enters town; Infinity when it never does. */
  cityFromM: number;
  /** How much of the haze is gone at the tops of the far hills, 0 on a fair day. */
  ridgeClearing?: number;
  /** Colours and lay-out of this race's finish. */
  dress: RaceDress;
  /** Normalized world-space direction toward the sun, for foliage translucency and lighting cues. */
  sunDir?: THREE.Vector3;
  /** How far from the rider roadside trees keep all their leaves. */
  fullTreesM?: { value: number };
  /** Signs and birds, drawn only while the rider is near enough to see them. */
  small?: THREE.Object3D[];
}

const CHUNK_M = 300;

export const NOISE_GLSL = `
float wdHash(vec2 p) { p = fract(p * vec2(0.1031, 0.1170)); p += dot(p, p.yx + 33.33); return fract((p.x + p.y) * p.x); }
float wdNoise(vec2 x) {
  vec2 i = floor(x); vec2 f = fract(x); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(wdHash(i), wdHash(i + vec2(1,0)), f.x), mix(wdHash(i + vec2(0,1)), wdHash(i + vec2(1,1)), f.x), f.y);
}`;

/** Scale-invariant screen-space derivative normal perturbation (Mikkelsen surface gradient). */
export const SURFGRAD_BUMP_GLSL = `
vec3 wdSurfgradBump(vec3 n, vec3 viewPos, float h, float strength) {
  vec3 dpx = dFdx(viewPos);
  vec3 dpy = dFdy(viewPos);
  vec3 r1 = cross(dpy, n);
  vec3 r2 = cross(n, dpx);
  float det = dot(dpx, r1);
  if (abs(det) < 1e-6) return n;
  float sgn = det < 0.0 ? -1.0 : 1.0;
  vec3 grad = sgn * (dFdx(h) * r1 + dFdy(h) * r2);
  return normalize(abs(det) * n - strength * grad);
}`;

function rand(n: number): number {
  const x = Math.sin(n * 127.1 + 311.7) * 43758.5453123;
  return x - Math.floor(x);
}

export function tinted(geo: THREE.BufferGeometry, color: string | ((x: number, y: number, z: number) => THREE.Color)): THREE.BufferGeometry {
  const g = geo.index ? geo.toNonIndexed() : geo;
  g.deleteAttribute('uv');
  const p = g.getAttribute('position');
  const c = typeof color === 'string' ? new THREE.Color(color) : null;
  const arr = new Float32Array(p.count * 3);
  for (let i = 0; i < p.count; i++) (c ?? (color as (x: number, y: number, z: number) => THREE.Color)(p.getX(i), p.getY(i), p.getZ(i))).toArray(arr, i * 3);
  g.setAttribute('color', new THREE.BufferAttribute(arr, 3));
  return g;
}

export const merge = (parts: THREE.BufferGeometry[]) => mergeGeometries(parts, false)!;
const box = (w: number, h: number, d: number, x: number, y: number, z: number) => new THREE.BoxGeometry(w, h, d).translate(x, y, z);

export interface Placed {
  distM: number;
  matrix: THREE.Matrix4;
  color?: THREE.Color;
}

/** Instanced in chunks along the road, so whatever is behind or far ahead is culled. */
export function placeChunked(ctx: DetailContext, geo: THREE.BufferGeometry, mat: THREE.Material, items: Placed[], decoration = false, castShadow = false): THREE.InstancedMesh[] {
  const made: THREE.InstancedMesh[] = [];
  ctx.track.geos.add(geo);
  ctx.track.mats.add(mat);
  const chunks = new Map<number, Placed[]>();
  for (const it of items) {
    const id = Math.floor(it.distM / CHUNK_M);
    const list = chunks.get(id);
    if (list) list.push(it);
    else chunks.set(id, [it]);
  }
  for (const [id, list] of chunks) {
    const inst = new THREE.InstancedMesh(geo, mat, list.length);
    inst.userData.midM = (id + 0.5) * CHUNK_M;
    list.forEach((it, i) => {
      inst.setMatrixAt(i, it.matrix);
      if (it.color) inst.setColorAt(i, it.color);
    });
    inst.userData.decoration = decoration;
    inst.castShadow = castShadow;
    inst.receiveShadow = !castShadow;
    inst.computeBoundingSphere();
    ctx.root.add(inst);
    made.push(inst);
  }
  return made;
}

/** Like `placeChunked`, for things nobody can see from afar. */
function placeSmall(...args: Parameters<typeof placeChunked>) {
  const made = placeChunked(...args);
  args[0].small?.push(...made);
}

/** Where the ground mesh has its corners across the road; it runs straight from one to the next. */
export const groundColumns = (roadHalfWidth: number) => [
    -180, -135, -100, -72, -50, -34, -22, -13.5, -6.4, -roadHalfWidth + 0.4,
    roadHalfWidth - 0.4, 6.4, 13.5, 22, 34, 50, 72, 100, 135, 180,
  ];

const SMALL_M = 290;
/** Shows the small things near the rider only. */
export function showSmall(small: THREE.Object3D[], playerDistM: number) {
  for (const o of small) o.visible = !o.userData.isDropped && Math.abs(o.userData.midM - playerDistM) < SMALL_M;
}

const UP = new THREE.Vector3(0, 1, 0);

/** Transform standing on the ground at (distance, lateral offset), facing along the road plus `yaw`. */
export function standAt(ctx: DetailContext, distM: number, lat: number, yaw: number, scale: number | THREE.Vector3 = 1, lift = 0): THREE.Matrix4 {
  const s = ctx.spline.sampleAtDistance(distM);
  const pos = s.position.clone().addScaledVector(s.right, lat);
  pos.y += ctx.offsetY(lat, distM, s.position.y) + lift;
  const sc = typeof scale === 'number' ? new THREE.Vector3(scale, scale, scale) : scale;
  return new THREE.Matrix4().compose(pos, new THREE.Quaternion().setFromAxisAngle(UP, s.headingRad + yaw), sc);
}

/** Like `standAt`, but following the slope of the road: posts stay upright while long things climb with the ground. */
export function standOnSlope(ctx: DetailContext, distM: number, lat: number, yaw: number, scale: number | THREE.Vector3 = 1, lift = 0): THREE.Matrix4 {
  const m = standAt(ctx, distM, lat, yaw, scale, lift);
  const run = ctx.spline.sampleAtDistance(distM + 2.5).position.clone().sub(ctx.spline.sampleAtDistance(Math.max(0, distM - 2.5)).position);
  const flat = run.x * run.x + run.z * run.z;
  const e = m.elements;
  for (const c of [0, 4, 8]) e[c + 1] += ((e[c] * run.x + e[c + 2] * run.z) / flat) * run.y;
  return m;
}

/** Makes instances sway or hop on the GPU. `body` may use `wdPhase` (0..1 per instance), `wdTime` and `transformed`. */
export function animate(mat: THREE.Material, time: { value: number }, body: string, key: string) {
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

const glsl = (c: readonly number[]) => `vec3(${c.map((v) => v.toFixed(3)).join(', ')})`;

/** The parts of the ground shader that depend on the country. */
function groundShader(biome: StageBiome, look?: GroundLook) {
  const rock = (from: number, to: number) => `smoothstep(${from.toFixed(3)}, ${to.toFixed(3)}, wdSteep + (wdMid - 0.5) * 0.12) * smoothstep(12.0, 26.0, wdAbs)`;
  if (!look) {
    const crops = [[0.62, 0.5, 0.2], [0.68, 0.6, 0.07], [0.2, 0.33, 0.09], [0.3, 0.2, 0.13], [0.27, 0.36, 0.13]].map(glsl);
    return { crops: biome === 'alpine' ? null : crops, soil: '', rock: biome === 'alpine' ? rock(0.1, 0.26) : '0.0', stoneTint: '', top: glsl([0.86, 0.9, 0.96]), shoulder: glsl([0.25, 0.235, 0.2]) };
  }
  return {
    crops: look.crops ? look.crops.map(glsl) : null,
    soil: `float wdBare = smoothstep(0.5, 0.78, wdBig * 0.7 + wdMid * 0.45) * ${look.soilShare.toFixed(2)};\n        wdGround = mix(wdGround, ${glsl(look.soil)} * (0.4 + wdLum * 1.25), wdBare);`,
    shoulder: glsl(look.shoulder),
    rock: look.rock ? rock(look.rock.from, look.rock.to) : '0.0',
    stoneTint: look.rock ? `wdStone *= ${glsl(look.rock.tint)};` : '',
    top: look.top ? `wdStone * ${glsl(look.top.color)}` : glsl([0.86, 0.9, 0.96]),
  };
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
  cityFromM: number,
  land?: LandLook,
  time: { value: number } = { value: 0 },
  highestM = Infinity
): THREE.MeshStandardMaterial {
  const G = groundShader(biome, land?.ground);
  // What this course has none of is left out of the shader: the ground fills half the screen
  const hasCity = Number.isFinite(cityFromM);
  const hasRock = G.rock !== '0.0';
  const hasSnow = highestM + 110 > snowFromM;
  // On open slopes a later stretch of road can be seen from behind and below its own hill
  const isTwoSided = land !== undefined && !G.crops;
  const mat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    map: grass.map,
    normalMap: grass.normalMap,
    normalScale: new THREE.Vector2(0.8, 0.8),
    roughnessMap: grass.roughnessMap,
    roughness: 0.95,
    metalness: 0,
    envMapIntensity: 0.8,
    side: isTwoSided ? THREE.DoubleSide : THREE.FrontSide,
  });
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.wdCliff = { value: cliff.map };
    shader.uniforms.wdSnowFrom = { value: snowFromM };
    shader.uniforms.wdCityFrom = { value: cityFromM };
    shader.uniforms.wdTime = time;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 wdPos;\nvarying vec3 wdUpN;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nwdPos = position;\nwdUpN = normal;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\nvarying vec3 wdPos;\nvarying vec3 wdUpN;\nuniform sampler2D wdCliff;\nuniform float wdSnowFrom;\nuniform float wdCityFrom;\nuniform float wdTime;\n${NOISE_GLSL}`)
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
          !G.crops
            ? ''
            : `
        // Patchwork of crops with ragged edges and drill lines
        float wdSide = step(0.0, wdLat);
        vec2 wdCell = vec2(floor((wdAbs - 24.0 + wdMid * 1.5) / 46.0) + wdSide * 17.0, floor((wdD + wdSide * 70.0 + wdMid * 1.5) / 150.0));
        float wdPick = wdHash(wdCell + 3.0);
        vec3 wdCrop = wdPick < 0.26 ? ${G.crops[0]} : wdPick < 0.4 ? ${G.crops[1]} : wdPick < 0.62 ? ${G.crops[2]} : wdPick < 0.74 ? ${G.crops[3]} : ${G.crops[4]};
        float wdRows = 0.88 + 0.12 * sin(wdLat * 2.6 + wdD * 0.02);
        float wdField = smoothstep(23.0, 25.0, wdAbs + wdMid * 1.5) * ${biome === 'coastal' ? '(1.0 - wdSide)' : biome === 'hills' ? '0.8' : '1.0'};
        wdGround = mix(wdGround, wdCrop * wdRows * (0.42 + wdLum * 1.2), wdField * 0.85);`
        }
        float wdSteep = 1.0 - clamp(wdUpN.y, 0.0, 1.0);
        ${G.soil}
        ${
          !hasRock && !hasSnow
            ? ''
            : `float wdRock = ${G.rock};
        vec3 wdStone = texture2D(wdCliff, vMapUv * 1.3).rgb * texture2D(wdCliff, vMapUv * 0.31).rgb;
        wdStone = mix(vec3(dot(wdStone, vec3(0.333))), wdStone, 0.35) * vec3(2.2, 2.2, 2.3) + 0.04;
        ${G.stoneTint}
        wdGround = mix(wdGround, wdStone, wdRock);`
        }
        ${
          !hasSnow
            ? ''
            : `float wdSnow = smoothstep(wdSnowFrom, wdSnowFrom + 160.0, wdPos.y + (wdBig - 0.5) * 220.0) * smoothstep(7.0, 12.0, wdAbs + wdMid * 4.0);
        wdGround = mix(wdGround, ${G.top}, wdSnow * (1.0 - wdRock * 0.45));`
        }
        // Gravel shoulder
        float wdGravel = 1.0 - smoothstep(5.3, 6.6, wdAbs + (wdMid - 0.5) * 1.6);
        wdGround = mix(wdGround, ${G.shoulder} * (0.45 + wdLum * 1.5), wdGravel);
        ${
          !hasCity
            ? 'const float wdCity = 0.0;'
            : `// City streets: kerb stones, then flagstone pavement up to the house fronts
        float wdCity = smoothstep(wdCityFrom - 6.0, wdCityFrom + 6.0, wdD) * (1.0 - smoothstep(46.0, 60.0, wdAbs));
        vec2 wdFlag = abs(fract(vec2(wdLat / 1.2, wdD / 0.8 + floor(wdLat / 1.2) * 0.5)) - 0.5);
        float wdJoint = smoothstep(0.44, 0.49, max(wdFlag.x, wdFlag.y));
        vec3 wdPave = vec3(0.36, 0.35, 0.34) * (0.86 + wdHash(floor(vec2(wdLat / 1.2, wdD / 0.8 + floor(wdLat / 1.2) * 0.5))) * 0.24) * (1.0 - wdJoint * 0.4);
        wdPave = mix(wdPave, vec3(0.5, 0.49, 0.47), step(4.75, wdAbs) * step(wdAbs, 5.05));
        wdGround = mix(wdGround, wdPave, wdCity);`
        }
        #ifdef WD_PLAIN
        diffuseColor.rgb = wdGround;
        #else
        // Slow drifting macro cloud shadows over open meadows and hillsides
        float wdCloudN = wdNoise(wdPos.xz * 0.0042 + vec2(wdTime * 0.011, wdTime * 0.0065));
        float wdCloudMask = mix(1.0, mix(0.85, 1.04, smoothstep(0.28, 0.72, wdCloudN)), smoothstep(10.0, 48.0, wdAbs) * (1.0 - wdCity * 0.6));
        diffuseColor.rgb = wdGround * wdCloudMask;
        #endif`
      )
      .replace(
        '#include <roughnessmap_fragment>',
        `#include <roughnessmap_fragment>
        roughnessFactor = clamp(roughnessFactor * (0.86 + wdMid * 0.22), 0.52, 0.99);`
      );
  };
  if (isTwoSided) {
    // The back of a hill is lit like its front
    const paint = mat.onBeforeCompile;
    mat.onBeforeCompile = (shader, renderer) => {
      paint.call(mat, shader, renderer);
      shader.fragmentShader = shader.fragmentShader.replace('#include <normal_fragment_begin>', THREE.ShaderChunk.normal_fragment_begin.replace('gl_FrontFacing ? 1.0 : - 1.0', '1.0'));
    };
  }
  mat.customProgramCacheKey = () => `terrain-v2-${biome}-${land?.key ?? ''}-${land?.crop ?? ''}-${hasCity}-${hasSnow}`;
  return mat;
}

function usualRelief(biome: StageBiome): Relief {
  if (biome === 'alpine')
    return {
      isCraggy: true,
      segments: 560,
      rows: 34,
      layers: [
        { r: 880, base: -190, amp: 520, min: 270, rough: 1, low: '#5c7183', high: '#eef3fb', snow: 0.66 },
        { r: 660, base: -190, amp: 230, min: 190, rough: 0.6, low: '#3d5a3a', high: '#6f7f72', snow: 2 },
      ],
    };
  const isHilly = biome === 'hills';
  return {
    isCraggy: false,
    segments: 260,
    rows: 9,
    layers: [
      { r: 880, base: -60, amp: isHilly ? 120 : 62, min: isHilly ? 74 : 60, rough: 0.35, low: '#6f8c74', high: '#86a08a', snow: 2 },
      { r: 690, base: -60, amp: isHilly ? 66 : 26, min: 58, rough: 0.25, low: '#55753f', high: '#6d8b52', snow: 2 },
    ],
  };
}

/** Mountain faces painted per pixel: woods run up the gullies, then rock, then snow or bare stone in patches. Facets keep the edges crisp. */
/**
 * In wet weather the mist lies in the valleys: a ridge is lost at its foot and stands clear at its top, so one line of
 * hills shows in front of the next. `clearing` is the share of the haze that is gone up there.
 */
function layMist(mat: THREE.MeshLambertMaterial, clearing: number, time: { value: number }) {
  if (clearing <= 0) return;
  const paint = mat.onBeforeCompile;
  const key = mat.customProgramCacheKey();
  mat.onBeforeCompile = (shader, renderer) => {
    paint.call(mat, shader, renderer);
    shader.uniforms.wdClearing = { value: clearing };
    shader.uniforms.wdMistTime = time;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec2 mist;\nvarying vec2 wdMist;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nwdMist = mist;');
    if (!shader.fragmentShader.includes('float wdNoise(')) shader.fragmentShader = shader.fragmentShader.replace('#include <common>', `#include <common>\n${NOISE_GLSL}`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec2 wdMist;\nuniform float wdClearing;\nuniform float wdMistTime;')
      .replace(
        '#include <fog_fragment>',
        THREE.ShaderChunk.fog_fragment.replace(
          'gl_FragColor.rgb = mix(',
          `float wdBank = wdNoise(vec2(wdMist.x * 14.0 + wdMistTime * 0.02, wdMist.y * 5.0)) - 0.5;
        fogFactor *= 1.0 - wdClearing * smoothstep(0.12, 0.72, wdMist.y + wdBank * 0.42);
        gl_FragColor.rgb = mix(`
        )
      );
  };
  mat.customProgramCacheKey = () => `${key}-mist`;
}

function paintedRelief(track: DisposeTrack, low: THREE.Color, rock: THREE.Color, high: THREE.Color, highFrom: number, cliffsM = -100): THREE.MeshLambertMaterial {
  const mat = new THREE.MeshLambertMaterial({ side: THREE.DoubleSide, flatShading: true });
  track.mats.add(mat);
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.wdLow = { value: low };
    shader.uniforms.wdMidC = { value: rock };
    shader.uniforms.wdHigh = { value: high };
    shader.uniforms.wdCliffs = { value: cliffsM };
    shader.uniforms.wdHighFrom = { value: highFrom };
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec3 face;\nvarying vec3 wdFace;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nwdFace = face;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\nvarying vec3 wdFace;\nuniform vec3 wdLow;\nuniform vec3 wdMidC;\nuniform vec3 wdHigh;\nuniform float wdHighFrom;\nuniform float wdCliffs;\n${NOISE_GLSL}`)
      .replace(
        '#include <color_fragment>',
        `// Stretched down the slope, the way water and snow run
        float wdGully = wdNoise(vec2(wdFace.x * 0.07, wdFace.y * 0.016)) - 0.5;
        float wdFine = wdNoise(vec2(wdFace.x * 0.22, wdFace.y * 0.07)) - 0.5;
        float wdLvl = wdFace.z + wdGully * 0.42 + wdFine * 0.2;
        vec3 wdC = mix(wdLow, wdMidC, smoothstep(wdHighFrom * 0.42, wdHighFrom * 0.62, wdLvl));
        wdC = mix(wdC, wdHigh, smoothstep(wdHighFrom - 0.02, wdHighFrom + 0.04, wdLvl));
        wdC = mix(wdC, wdHigh, 1.0 - smoothstep(wdCliffs - 5.0, wdCliffs + 3.0, wdFace.y + wdGully * 34.0 + wdFine * 14.0));
        diffuseColor.rgb *= wdC * (0.9 + wdFine * 0.35);`
      );
  };
  mat.customProgramCacheKey = () => 'relief-painted-v3';
  return mat;
}

/** Ring of distant relief that travels with the rider, like a real horizon. Returns the per-frame follower. */
export function addHorizon(ctx: DetailContext): (playerDistM: number) => void {
  const { biome } = ctx;
  const { isCraggy, segments: SEG, rows, layers, hasFarShore, cliffsM, climbShare = 1 } = ctx.land?.relief ?? usualRelief(biome);
  const group = new THREE.Group();
  const mat = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide, flatShading: isCraggy });
  layMist(mat, ctx.ridgeClearing ?? 0, ctx.time);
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
    const pos: number[] = [];
    const col: number[] = [];
    const face: number[] = [];
    const mist: number[] = [];
    const idx: number[] = [];
    const low = new THREE.Color(L.low);
    const high = new THREE.Color(L.high);
    const rock = new THREE.Color(L.rock ?? '#6d7682');
    const c = new THREE.Color();
    for (let i = 0; i <= SEG; i++) {
      const a = (i / SEG) * Math.PI * 2;
      // The sea lies to the right of the coast roads: let the land sink away there
      let sea = biome === 'coastal' && !hasFarShore ? THREE.MathUtils.smoothstep(Math.cos(a), -0.25, 0.12) : 0;
      // On the cliff coast a headland closes the bay, ahead and to seaward
      if (cliffsM && li === 1) sea *= 1 - 0.75 * Math.exp(-(((a - 5.05) / 0.17) ** 2)) - 0.42 * Math.exp(-(((a - 5.36) / 0.09) ** 2)) - 0.12 * ridge(a * 3, 8, 0.5);
      const ridgeM = (L.min + ridge(a, 2.3 + li * 4.1, L.rough) * L.amp + (L.massif ? massifHeight(L.massif, a) : 0)) * (1 - sea) - sea * 40;
      const spireM = L.spiresM ? spireShare(a, li + 1.3) * L.spiresM * (0.9 + rand(i * 2.9) * 0.2) : 0;
      const top = ridgeM + spireM;
      const fullM = L.min + L.amp + (L.massif?.heightM ?? 0) + (L.spiresM ?? 0);
      for (let r = 0; r < rows; r++) {
        const t = r / (rows - 1);
        const jag = isCraggy && r > 0 && r < rows - 1 ? crag(i / 5, r / 3.2, li) * 46 + (rand(i * 7.7 + r * 31.1 + li) - 0.5) * 6 : 0;
        // Towers rise straight from the upper half of the slope
        const [foot, wall] = L.spiresM ? [Math.min(1, t / 0.45), Math.max(0, (t - 0.45) / 0.55)] : [t, 0];
        const rad = L.r - (1 - foot) * 90 + wall * 14 + jag * (wall > 0 ? 0.35 : 1);
        const y = L.base + ridgeM * Math.pow(foot, isCraggy ? 1.15 : 0.8) + spireM * wall + jag * (wall > 0 ? 0.1 : 0.4);
        pos.push(Math.cos(a) * rad, y, Math.sin(a) * rad);
        // The last column meets the first, and so must the banks of mist
        mist.push(Math.sin(a * 1.5) + li * 3.7, Math.max(0, y / (L.min + L.amp + L.base)));
        c.copy(low).lerp(high, t);
        if (L.snow < 1) {
          const share = L.spiresM ? (y - L.base) / fullM : t * (top / fullM);
          face.push(a * L.r, y, share);
          const lvl = share + (rand(i * 3.3 + r * 5.9) - 0.5) * 0.3;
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
    const isPainted = ctx.land !== undefined && L.snow < 1;
    if (isPainted) g.setAttribute('face', new THREE.Float32BufferAttribute(face, 3));
    let own = mat;
    if (isPainted) layMist((own = paintedRelief(ctx.track, low, rock, high, L.snow, cliffsM)), ctx.ridgeClearing ?? 0, ctx.time);
    if (ctx.ridgeClearing) g.setAttribute('mist', new THREE.Float32BufferAttribute(mist, 2));
    const m = new THREE.Mesh(g, own);
    m.frustumCulled = false;
    m.renderOrder = DRAW_ORDER.horizon;
    group.add(m);
  });
  ctx.root.add(group);
  const scratch = ctx.spline.sampleAtDistance(0);
  const startY = scratch.position.y;
  return (playerDistM) => {
    ctx.spline.sampleAtDistanceInto(playerDistM, scratch);
    const climbed = scratch.position.y - startY;
    group.position.set(scratch.position.x, biome === 'coastal' ? 0 : startY + climbed * climbShare, scratch.position.z);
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
  const root = new THREE.Color('#8a9a55');
  const tip = new THREE.Color('#f0f4c4');
  const clump = tinted(merge(blades), (_x, y) => root.clone().lerp(tip, Math.min(1, y / 0.34)));
  const heads: THREE.BufferGeometry[] = [];
  for (let i = 0; i < 9; i++) {
    const a = rand(i + 300) * Math.PI * 2;
    const r = rand(i + 340) * 0.6;
    heads.push(new THREE.OctahedronGeometry(0.035).translate(Math.cos(a) * r, 0.2 + rand(i + 360) * 0.2, Math.sin(a) * r));
  }
  const flower = tinted(merge(heads.map((h) => (h.index ? h.toNonIndexed() : h))), '#ffffff');

  const grassMat = new THREE.MeshStandardMaterial({ vertexColors: true, side: THREE.DoubleSide, roughness: 0.95 });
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

  const tints = (ctx.land?.verge.grass ?? {
    coastal: ['#c9c98a', '#aebb74', '#d8cf9a'],
    hills: ['#8db35a', '#a5c267', '#7da04e'],
    boulevard: ['#93b85c', '#adc46a', '#86aa52'],
    alpine: ['#94b765', '#7ea254', '#b0c47a'],
  }[biome]).map((h) => new THREE.Color(h));
  const petals = (ctx.land ? ctx.land.verge.flowers : biome === 'boulevard' ? ['#dc2626', '#f8fafc', '#facc15'] : biome === 'alpine' ? ['#a78bfa', '#f8fafc', '#facc15'] : ['#f8fafc', '#facc15', '#f472b6']).map((h) => new THREE.Color(h));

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
  if (!ctx.land?.verge.hasLeaves) placeChunked(ctx, flower, flowerMat, flowers, true);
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

/** Everyone standing along the road, looking towards the oncoming riders. */
export function crowdInZones(ctx: DetailContext, zones: CrowdZone[]): Spectator[] {
  const people: Spectator[] = [];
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
          const yaw = (side > 0 ? -Math.PI / 2 : Math.PI / 2) + side * (0.25 + rand(k + 90) * 0.4);
          // Now and then a child in the front row
          const size = row === 0 && rand(k + 61) < 0.09 ? 0.62 + rand(k + 7) * 0.16 : 0.93 + rand(k + 7) * 0.15;
          people.push({ distM: dd, matrix: standAt(ctx, dd, lat, yaw, size, 0.02), luck: rand(k + 21), isFront: row === 0 });
        }
      }
    }
  }
  return people;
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
  const { dress } = ctx;
  const len = 5;
  const tex = boardTexture([[raceName, dress.board, dress.boardInk], ['Peloton Career', dress.board2, dress.board2Ink]]);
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
    for (const side of [-1, 1]) items.push({ distM: d, matrix: standOnSlope(ctx, d, side * (ctx.roadHalfWidth + 0.35), side > 0 ? -Math.PI / 2 : Math.PI / 2) });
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

/** Stands, marquees and team buses around the finish line. Returns the people in the stands. */
export function addFinishVillage(ctx: DetailContext): Spectator[] {
  const L = ctx.spline.totalLengthM;
  if (L < 300) return [];
  const seaward = ctx.biome === 'coastal' || ctx.biome === 'alpine';
  const { dress } = ctx;
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.75 });

  const stand: THREE.BufferGeometry[] = [];
  for (let r = 0; r < 5; r++) stand.push(tinted(box(12, 0.42 * (r + 1), 0.9, 0, 0.21 * (r + 1), -r * 0.9), r % 2 ? '#475569' : '#64748b'));
  stand.push(tinted(box(12.4, 0.14, 5.2, 0, 5.1, -1.9), dress.canopy));
  for (const x of [-6, 0, 6]) stand.push(tinted(box(0.12, 5.1, 0.12, x, 2.55, -4.3), '#cbd5e1'));
  const stands: Placed[] = [];
  const fans: Array<{ d: number; lat: number; lift: number; side: number }> = [];
  for (const side of seaward ? [-1] : [-1, 1]) {
    for (const d of [L - 14, L - 27, L - 40]) {
      stands.push({ distM: d, matrix: standOnSlope(ctx, d, side * 9.2, side > 0 ? -Math.PI / 2 : Math.PI / 2) });
      for (let r = 0; r < 5; r++) for (let i = 0; i < 13; i++) fans.push({ d: d - 5.4 + i * 0.9, lat: side * (9.2 + r * 0.9), lift: 0.42 * (r + 1), side });
    }
  }
  placeChunked(ctx, merge(stand), mat, stands);

  const people = fans
    .map((f, i) => ({ f, i }))
    .filter(({ i }) => rand(i * 2.3) > 0.12)
    .map(({ f, i }) => ({
      distM: f.d,
      matrix: standAt(ctx, f.d, f.lat, f.side > 0 ? -Math.PI / 2 : Math.PI / 2, 0.92, f.lift),
      luck: rand(i + 5),
      isFront: i % 13 === 4,
    }));

  const tent = merge([
    tinted(new THREE.ConeGeometry(3.4, 1.7, 4).rotateY(Math.PI / 4).translate(0, 3.35, 0), dress.tentTop),
    tinted(box(4.7, 0.35, 4.7, 0, 2.45, 0), dress.tentEdge),
    ...[-1, 1].flatMap((x) => [-1, 1].map((z) => tinted(box(0.09, 2.4, 0.09, x * 2.25, 1.2, z * 2.25), '#94a3b8'))),
    tinted(box(4.4, 2.1, 0.06, 0, 1.2, -2.2), '#e2e8f0'),
  ]);
  const tentMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8, side: THREE.DoubleSide });
  const tents: Placed[] = [];
  for (let i = 0; i < 9; i++) {
    // Mostly on one side, turn and turn about, or a row on each
    const isAcross = dress.layout === 0 ? i % 3 === 2 : dress.layout === 1 ? i % 2 === 1 : i > 3;
    const side = seaward || !isAcross ? -1 : 1;
    const d = L - 62 - (dress.layout === 2 && !seaward ? (i % 4) * 8 + (i === 8 ? 32 : 0) : i * 7);
    tents.push({ distM: d, matrix: standOnSlope(ctx, d, side * 11.5, side > 0 ? -Math.PI / 2 : Math.PI / 2, 0.9) });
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
    buses.push({ distM: d, matrix: standOnSlope(ctx, d, -13.2, 0.04, 1), color: new THREE.Color(busColors[(i + dress.seed) % busColors.length]) });
  }
  placeChunked(ctx, body, busMat, buses.map((b) => ({ distM: b.distM, matrix: b.matrix })));
  placeChunked(ctx, skirt, skirtMat, buses);
  return people;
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
    for (let d = 20; d < spline.totalLengthM - 300; d += 6) items.push({ distM: d, matrix: standOnSlope(ctx, d, ctx.roadHalfWidth + 0.7, -Math.PI / 2) });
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

export const farmAnimal = (body: string, patch: string, legs: string, s: number) =>
  merge([
    tinted(new THREE.SphereGeometry(0.42, 10, 7).scale(0.72, 0.78, 1.5).translate(0, 0.95, 0), (x, y, z) => new THREE.Color(Math.sin(x * 9 + z * 5) + Math.sin(y * 8 - z * 7) > 0.7 ? patch : body)),
    tinted(new THREE.SphereGeometry(0.19, 8, 6).scale(0.8, 0.95, 1.4).translate(0, 1.12, 0.78), patch),
    ...[-1, 1].flatMap((x) => [-0.38, 0.38].map((z) => tinted(new THREE.CylinderGeometry(0.055, 0.045, 0.72, 5).translate(x * 0.17, 0.36, z), legs))),
  ]).scale(s, s, s);

/** Livestock and round bales in the fields, for life beyond the road. */
export function addFarmLife(ctx: DetailContext, plan: Stretch[]) {
  const { spline, biome } = ctx;
  const cow = farmAnimal('#f1ece4', biome === 'alpine' ? '#8a5a3a' : '#2b2523', '#d9cfc2', 1.25);
  const sheep = farmAnimal('#e9e4d8', '#3a3432', '#3a3432', 0.72);
  const bale = tinted(new THREE.CylinderGeometry(0.75, 0.75, 1.2, 14).rotateZ(Math.PI / 2).translate(0, 0.72, 0), '#d9b768');
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95 });
  const herd: Placed[] = [];
  const bales: Placed[] = [];
  let k = 0;
  for (let d = 160; d < spline.totalLengthM - 500; d += 260) {
    k++;
    const here = stretchAt(plan, d + 30).kind;
    if (here === 'wood' || here === 'village' || (ctx.land?.crop && here === 'hedges')) continue;
    const side = biome === 'coastal' || biome === 'alpine' ? -1 : rand(k) > 0.5 ? 1 : -1;
    const max = ctx.reach(d, side) - 6;
    const useBales = biome !== 'alpine' && rand(k + 11) > 0.55;
    for (let i = 0; i < 7; i++) {
      const lat = side * Math.min(max, 20 + rand(k * 9 + i) * 26);
      const dd = d + rand(k * 5 + i + 0.3) * 60;
      if (ctx.isWater?.(dd, lat)) continue;
      const item: Placed = { distM: dd, matrix: standAt(ctx, dd, lat, rand(k + i * 3) * 6.3, 1, -0.06) };
      (useBales ? bales : herd).push(item);
    }
  }
  placeChunked(ctx, (ctx.land?.livestock ?? (biome === 'coastal' ? 'sheep' : 'cow')) === 'sheep' ? sheep : cow, mat, herd);
  placeChunked(ctx, bale, mat, bales);
}

/** Lightweight GPU-animated soaring bird flocks circling above the course. */
export function addSkyBirds(ctx: DetailContext) {
  const { spline, biome } = ctx;
  const isCoastal = biome === 'coastal';
  const isAlpine = biome === 'alpine' || ctx.land?.key === 'highlands';
  const bodyColor = isCoastal ? '#f1f5f9' : isAlpine ? '#4a3728' : '#334155';
  const wingColor = isCoastal ? '#e2e8f0' : isAlpine ? '#5c4433' : '#475569';
  const tipColor = isCoastal ? '#334155' : isAlpine ? '#2b1e16' : '#f1f5f9';

  const tri = (pts: number[], color: string) => {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
    g.computeVertexNormals();
    return tinted(g, color);
  };
  const wingspan = isAlpine ? 1.55 : isCoastal ? 1.15 : 0.72;
  const half = wingspan;
  const mid = wingspan * 0.55;
  const body = tri([-0.08, 0, -0.45, 0.08, 0, -0.45, 0, 0.05, 0.52, -0.06, -0.04, -0.35, 0.06, -0.04, -0.35, 0, 0.02, 0.45], bodyColor);
  const leftInner = tri([0, 0.02, 0.14, -mid, 0.12, -0.02, 0, 0.02, -0.18], wingColor);
  const leftTip = tri([-mid, 0.12, -0.02, -half, 0.04, -0.26, -mid * 0.85, 0.1, -0.18], tipColor);
  const rightInner = tri([0, 0.02, 0.14, 0, 0.02, -0.18, mid, 0.12, -0.02], wingColor);
  const rightTip = tri([mid, 0.12, -0.02, mid * 0.85, 0.1, -0.18, half, 0.04, -0.26], tipColor);
  const geo = merge([body, leftInner, leftTip, rightInner, rightTip]);

  const birdMat = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide });
  animate(
    birdMat,
    ctx.time,
    `float wdFlapGate = smoothstep(0.1, 0.75, sin(wdTime * 0.65 + wdPhase * 11.0));
     float wdWingX = max(0.0, abs(transformed.x) - 0.12);
     transformed.y += sin(wdTime * 5.2 + wdPhase * 19.0) * wdWingX * 0.34 * wdFlapGate;
     float wdOrbitA = wdTime * (0.24 + wdPhase * 0.14) + wdPhase * 6.283185;
     float wdOrbitR = 18.0 + wdPhase * 14.0;
     float wdCa = cos(-wdOrbitA);
     float wdSa = sin(-wdOrbitA);
     vec2 wdRot = vec2(transformed.x * wdCa - transformed.z * wdSa, transformed.x * wdSa + transformed.z * wdCa);
     transformed.x = wdRot.x + cos(wdOrbitA) * wdOrbitR;
     transformed.z = wdRot.y + sin(wdOrbitA) * wdOrbitR;
     transformed.y += sin(wdOrbitA * 2.0) * 2.2;`,
    'sky-birds'
  );

  const items: Placed[] = [];
  let k = 0;
  for (let d = 120; d < spline.totalLengthM - 120; d += 280) {
    const count = 2 + (k % 2);
    for (let i = 0; i < count; i++) {
      k++;
      const dd = Math.min(spline.totalLengthM - 40, d + (rand(k * 2.1) - 0.5) * 90);
      const lat = isCoastal ? 12 + rand(k * 3.7) * 53 : (rand(k * 3.7) - 0.5) * 96;
      const lift = 24 + rand(k * 5.3) * 22;
      const sc = 0.85 + rand(k * 7.1) * 0.45;
      items.push({ distM: dd, matrix: standAt(ctx, dd, lat, rand(k) * 6.283, sc, lift) });
    }
  }
  placeSmall(ctx, geo, birdMat, items, true);
}

export interface BendChevron {
  distM: number;
  side: 1 | -1;
  turnSign: 1 | -1;
}

/** Places chevron warning signs on the outside of sharp bends outside city limits. */
export function planBendChevrons(
  spline: CourseSpline,
  cityFromM: number,
  reach: (d: number, side: number) => number,
  isWater?: (d: number, lat: number) => boolean,
  isTaken?: (d: number, lat: number) => boolean,
  roadHalfWidth = 4.6
): BendChevron[] {
  const out: BendChevron[] = [];
  const endM = Math.min(spline.totalLengthM - 320, cityFromM - 20);
  let runCount = 0;
  let lastTurnSign: 1 | -1 | 0 = 0;
  let d = 45;
  while (d < endM) {
    const h0 = spline.sampleAtDistance(Math.max(0, d - 15)).headingRad;
    const h1 = spline.sampleAtDistance(Math.min(spline.totalLengthM, d + 15)).headingRad;
    const turn = Math.atan2(Math.sin(h1 - h0), Math.cos(h1 - h0)); // positive = left
    if (Math.abs(turn) > 0.042) {
      const turnSign: 1 | -1 = turn > 0 ? 1 : -1;
      const side: 1 | -1 = turnSign;
      if (turnSign !== lastTurnSign) runCount = 0;
      const lat = side * (roadHalfWidth + 1.4);
      const clear =
        Math.abs(lat) < reach(d, side) - 1 &&
        !isWater?.(d, lat) &&
        !isTaken?.(d, lat);
      if (clear) {
        out.push({ distM: d, side, turnSign });
        runCount++;
        lastTurnSign = turnSign;
        if (runCount >= 3) {
          runCount = 0;
          lastTurnSign = 0;
          d += 40;
          continue;
        }
        d += 18;
        continue;
      }
    } else {
      runCount = 0;
      lastTurnSign = 0;
    }
    d += 24;
  }
  return out;
}

function createChevronTexture(direction: 'left' | 'right', isAlpine: boolean): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const g = c.getContext('2d')!;
  const bg = isAlpine ? '#f8fafc' : '#facc15';
  const fg = isAlpine ? '#dc2626' : '#0f172a';
  g.fillStyle = bg;
  g.fillRect(0, 0, 128, 128);
  g.strokeStyle = fg;
  g.lineWidth = 6;
  g.strokeRect(3, 3, 122, 122);
  g.fillStyle = fg;
  g.beginPath();
  if (direction === 'left') {
    g.moveTo(92, 18);
    g.lineTo(54, 18);
    g.lineTo(22, 64);
    g.lineTo(54, 110);
    g.lineTo(92, 110);
    g.lineTo(60, 64);
  } else {
    g.moveTo(36, 18);
    g.lineTo(74, 18);
    g.lineTo(106, 64);
    g.lineTo(74, 110);
    g.lineTo(36, 110);
    g.lineTo(68, 64);
  }
  g.closePath();
  g.fill();
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** High-visibility chevron warning boards on the outside of sharp bends. */
export function addBendChevrons(ctx: DetailContext) {
  const spots = planBendChevrons(ctx.spline, ctx.cityFromM, ctx.reach, ctx.isWater, ctx.isTaken, ctx.roadHalfWidth);
  if (spots.length === 0) return;
  const isAlpine = ctx.biome === 'alpine';
  const postGeo = merge([
    tinted(box(0.08, 1.55, 0.08, 0, 0.72, -0.05), '#64748b'),
    tinted(box(0.76, 0.76, 0.05, 0, 1.38, -0.02), '#334155'),
  ]);
  const postMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.45, metalness: 0.4 });
  const faceGeo = new THREE.PlaneGeometry(0.7, 0.7).translate(0, 1.38, 0.015);
  const leftTex = createChevronTexture('left', isAlpine);
  const rightTex = createChevronTexture('right', isAlpine);
  ctx.track.texs.add(leftTex).add(rightTex);
  const leftMat = new THREE.MeshStandardMaterial({ map: leftTex, roughness: 0.4 });
  const rightMat = new THREE.MeshStandardMaterial({ map: rightTex, roughness: 0.4 });

  const allPosts: Placed[] = [];
  const leftSigns: Placed[] = [];
  const rightSigns: Placed[] = [];
  for (const spot of spots) {
    const mat = standAt(ctx, spot.distM, spot.side * (ctx.roadHalfWidth + 1.4), spot.side * 0.25);
    allPosts.push({ distM: spot.distM, matrix: mat });
    (spot.turnSign > 0 ? leftSigns : rightSigns).push({ distM: spot.distM, matrix: mat });
  }
  placeSmall(ctx, postGeo, postMat, allPosts);
  if (leftSigns.length > 0) placeSmall(ctx, faceGeo, leftMat, leftSigns);
  if (rightSigns.length > 0) placeSmall(ctx, faceGeo, rightMat, rightSigns);
}

/** Roadside pennant flagpoles fluttering near the finish and KOM approaches (never spanning the road). */
export function addRaceBunting(ctx: DetailContext, komDists: number[]) {
  const L = ctx.spline.totalLengthM;
  const dists: number[] = [];
  for (let d = Math.max(20, L - 160); d <= L - 16; d += 16) dists.push(d);
  for (const kom of komDists) {
    for (const off of [60, 40, 20]) {
      const d = kom - off;
      if (d > 20 && d < L - 20) dists.push(d);
    }
  }
  if (dists.length === 0) return;

  const poleGeo = tinted(new THREE.CylinderGeometry(0.032, 0.045, 3.2, 6).translate(0, 1.55, 0), '#cbd5e1');
  const poleMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.45, metalness: 0.4 });
  const flagGeo = new THREE.BufferGeometry();
  flagGeo.setAttribute(
    'position',
    new THREE.Float32BufferAttribute([
      0.04, 2.35, 0,
      0.04, 3.12, 0,
      0.92, 2.74, 0,
      0.04, 2.35, 0,
      0.48, 2.55, 0.03,
      0.48, 2.93, 0.03,
    ], 3)
  );
  flagGeo.computeVertexNormals();
  const flagMat = new THREE.MeshLambertMaterial({ color: '#ffffff', side: THREE.DoubleSide });
  animate(
    flagMat,
    ctx.time,
    `float wdFlex = max(0.0, transformed.x - 0.04);
     transformed.z += sin(wdTime * 6.5 + wdPhase * 17.0 + wdFlex * 4.5) * wdFlex * 0.24;
     transformed.y += cos(wdTime * 4.2 + wdPhase * 11.0) * wdFlex * 0.05;`,
    'race-bunting'
  );

  const palette = ctx.dress.bunting.map((h) => new THREE.Color(h));
  const poles: Placed[] = [];
  const flags: Placed[] = [];
  let idx = 0;
  for (const d of dists) {
    for (const side of [-1, 1] as const) {
      const lat = side * (ctx.roadHalfWidth + 1.95);
      if (Math.abs(lat) > ctx.reach(d, side) - 0.5) continue;
      const m = standAt(ctx, d, lat, side > 0 ? Math.PI : 0);
      poles.push({ distM: d, matrix: m });
      flags.push({ distM: d, matrix: m, color: palette[idx % palette.length] });
      idx++;
    }
  }
  placeSmall(ctx, poleGeo, poleMat, poles, true);
  placeSmall(ctx, flagGeo, flagMat, flags, true);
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

function createSectorSignTexture(s: SectorSignSpec): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 160;
  const g = c.getContext('2d')!;
  const bg = s.isGravel ? '#f5efe2' : '#facc15';
  const hdr = s.isGravel ? '#9a3412' : '#0f172a';
  const fg = '#0f172a';
  g.fillStyle = bg;
  g.fillRect(0, 0, 256, 160);
  g.fillStyle = hdr;
  g.fillRect(0, 0, 256, 40);
  g.strokeStyle = hdr;
  g.lineWidth = 8;
  g.strokeRect(4, 4, 248, 152);
  g.fillStyle = '#f8fafc';
  g.font = 'bold 21px "Barlow Condensed", Arial, sans-serif';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText(`${s.title} ${s.number}`, 128, 21);
  g.fillStyle = fg;
  g.font = '900 40px "Barlow Condensed", Arial, sans-serif';
  g.fillText(`${s.lengthM} M`, 128, 82);
  g.fillStyle = s.isGravel ? '#b45309' : '#0f172a';
  g.font = 'bold 30px Arial, sans-serif';
  g.fillText('★'.repeat(s.stars) + '☆'.repeat(5 - s.stars), 128, 128);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** Roadside entry signboards announcing upcoming cobble or white-gravel sectors with star ratings. */
export function addSectorSigns(ctx: DetailContext, signs: SectorSignSpec[]) {
  if (signs.length === 0) return;
  const side = ctx.biome === 'coastal' ? -1 : 1;
  const postGeo = new THREE.CylinderGeometry(0.045, 0.045, 2.25, 6);
  const boardGeo = new THREE.BoxGeometry(1.5, 0.96, 0.07);
  const postMat = new THREE.MeshStandardMaterial({ color: '#475569', roughness: 0.45, metalness: 0.5 });
  ctx.track.geos.add(postGeo).add(boardGeo);
  ctx.track.mats.add(postMat);

  for (const s of signs) {
    const lat = side * (ctx.roadHalfWidth + 1.55);
    if (Math.abs(lat) > ctx.reach(s.distM, side) - 0.5) continue;
    const ms = ctx.spline.sampleAtDistance(s.distM);
    const terrY = ctx.offsetY(lat, s.distM, ms.position.y);
    const grp = new THREE.Group();
    grp.position.copy(ms.position).addScaledVector(ms.right, lat);
    grp.position.y = ms.position.y + terrY - 0.08;
    grp.rotation.y = ms.headingRad;

    const pL = new THREE.Mesh(postGeo, postMat);
    pL.position.set(-0.52, 1.1, -0.09);
    const pR = new THREE.Mesh(postGeo, postMat);
    pR.position.set(0.52, 1.1, -0.09);
    const tex = createSectorSignTexture(s);
    const faceMat = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.42, metalness: 0.06 });
    const board = new THREE.Mesh(boardGeo, faceMat);
    board.position.set(0, 2.15, 0);
    grp.add(pL, pR, board);
    grp.userData.midM = s.distM;
    ctx.small?.push(grp);
    ctx.root.add(grp);
    ctx.track.texs.add(tex);
    ctx.track.mats.add(faceMat);
  }
}

function createFeedZoneTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 160;
  const g = c.getContext('2d')!;
  g.fillStyle = '#f8fafc';
  g.fillRect(0, 0, 256, 160);
  g.fillStyle = '#15803d';
  g.fillRect(0, 0, 256, 44);
  g.strokeStyle = '#15803d';
  g.lineWidth = 8;
  g.strokeRect(4, 4, 248, 152);
  g.fillStyle = '#f8fafc';
  g.font = 'bold 22px "Barlow Condensed", Arial, sans-serif';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText('RAVITAILLEMENT', 128, 22);
  g.fillStyle = '#0f172a';
  g.font = '900 44px "Barlow Condensed", Arial, sans-serif';
  g.fillText('FEED ZONE', 128, 92);
  g.fillStyle = '#15803d';
  g.font = 'bold 20px Arial, sans-serif';
  g.fillText('MUSETTE & BIDONS', 128, 134);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** Mid-stage UCI feed zone with green entry sign and folding team musette tables stocked with bidons. */
export function addFeedZone(ctx: DetailContext, feed: FeedZoneSpec | null) {
  if (!feed) return;
  const side = ctx.biome === 'coastal' ? -1 : 1;
  const signLat = side * (ctx.roadHalfWidth + 1.8);
  if (Math.abs(signLat) <= ctx.reach(feed.distM, side) - 0.5) {
    const postGeo = new THREE.CylinderGeometry(0.045, 0.045, 2.35, 6);
    const boardGeo = new THREE.BoxGeometry(1.5, 0.96, 0.07);
    const postMat = new THREE.MeshStandardMaterial({ color: '#475569', roughness: 0.45, metalness: 0.5 });
    const tex = createFeedZoneTexture();
    const faceMat = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.44, metalness: 0.05 });
    const ms = ctx.spline.sampleAtDistance(feed.distM);
    const grp = new THREE.Group();
    grp.position.copy(ms.position).addScaledVector(ms.right, signLat);
    grp.position.y = ms.position.y + ctx.offsetY(signLat, feed.distM, ms.position.y) - 0.08;
    grp.rotation.y = ms.headingRad;
    const pL = new THREE.Mesh(postGeo, postMat);
    pL.position.set(-0.52, 1.15, -0.09);
    const pR = new THREE.Mesh(postGeo, postMat);
    pR.position.set(0.52, 1.15, -0.09);
    const board = new THREE.Mesh(boardGeo, faceMat);
    board.position.set(0, 2.2, 0);
    grp.add(pL, pR, board);
    grp.userData.midM = feed.distM;
    ctx.small?.push(grp);
    ctx.root.add(grp);
    ctx.track.geos.add(postGeo).add(boardGeo);
    ctx.track.mats.add(postMat).add(faceMat);
    ctx.track.texs.add(tex);
  }

  const cloths = ['#0284c7', '#dc2626', '#facc15', '#16a34a'];
  const tableGeo = merge([
    tinted(box(2.2, 0.08, 0.9, 0, 0.78, 0), '#f8fafc'),
    tinted(box(2.24, 0.34, 0.94, 0, 0.59, 0), '#ffffff'),
    ...[-0.95, 0.95].flatMap((x) => [-0.36, 0.36].map((z) => tinted(box(0.06, 0.78, 0.06, x, 0.39, z), '#475569'))),
    ...[-0.75, -0.45, -0.15, 0.15, 0.45, 0.75].map((x) =>
      tinted(new THREE.CylinderGeometry(0.036, 0.036, 0.22, 6).translate(x, 0.92, 0.12), '#e2e8f0')
    ),
  ]);
  const tableMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.7 });
  const placed: Placed[] = [];
  for (let i = 0; i < 4; i++) {
    const d = feed.distM + 10 + i * 10;
    const lat = side * (ctx.roadHalfWidth + 2.6);
    if (d > ctx.spline.totalLengthM - 100 || Math.abs(lat) > ctx.reach(d, side) - 1) continue;
    placed.push({ distM: d, matrix: standOnSlope(ctx, d, lat, Math.PI / 2), color: new THREE.Color(cloths[i % cloths.length]) });
  }
  if (placed.length > 0) placeChunked(ctx, tableGeo, tableMat, placed);
  else {
    tableGeo.dispose();
    tableMat.dispose();
  }
}

function createClimbKmPostTexture(m: ClimbMarkerSpec): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 192;
  c.height = 256;
  const g = c.getContext('2d')!;
  g.fillStyle = '#f8fafc';
  g.fillRect(0, 0, 192, 256);
  // Classic yellow Grand Tour cap
  g.fillStyle = '#facc15';
  g.fillRect(0, 0, 192, 68);
  g.strokeStyle = '#0f172a';
  g.lineWidth = 8;
  g.strokeRect(4, 4, 184, 248);
  g.fillStyle = '#0f172a';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.font = '900 44px "Barlow Condensed", Arial, sans-serif';
  g.fillText(`${m.kmToSummit ?? 1} KM`, 96, 36);
  // Steepness bar color scales with upcoming average grade
  const barColor = m.gradePct >= 8 ? '#b91c1c' : m.gradePct >= 6 ? '#ea580c' : '#d97706';
  g.fillStyle = barColor;
  g.fillRect(20, 88, 152, 16);
  g.fillStyle = '#0f172a';
  g.font = '900 58px "Barlow Condensed", Arial, sans-serif';
  g.fillText(`${m.gradePct.toFixed(1)}%`, 96, 156);
  g.fillStyle = '#475569';
  g.font = 'bold 22px "Barlow Condensed", Arial, sans-serif';
  g.fillText('TO SUMMIT', 96, 206);
  g.fillStyle = '#64748b';
  g.font = 'bold 18px Arial, sans-serif';
  g.fillText(`${m.elevM.toLocaleString('en-US')} M`, 96, 232);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createSummitBoardTexture(m: ClimbMarkerSpec): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 320;
  c.height = 160;
  const g = c.getContext('2d')!;
  g.fillStyle = '#f8fafc';
  g.fillRect(0, 0, 320, 160);
  g.fillStyle = '#facc15';
  g.fillRect(0, 0, 320, 44);
  g.strokeStyle = '#0f172a';
  g.lineWidth = 8;
  g.strokeRect(4, 4, 312, 152);
  g.fillStyle = '#0f172a';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.font = '900 24px "Barlow Condensed", Arial, sans-serif';
  g.fillText(`SUMMIT · ${m.gradePct.toFixed(1)}%`, 160, 23);
  const title = m.title.length > 22 ? `${m.title.slice(0, 21).trimEnd()}…` : m.title;
  g.font = '900 32px "Barlow Condensed", Arial, sans-serif';
  g.fillText(title.toUpperCase(), 160, 78, 286);
  g.fillStyle = '#b91c1c';
  g.font = '900 42px "Barlow Condensed", Arial, sans-serif';
  g.fillText(`${m.elevM.toLocaleString('en-US')} M`, 160, 126);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** Grand Tour yellow-topped climb km-to-summit gradient posts and summit altitude boards on the opposite verge from finish markers. */
export function addClimbMarkers(ctx: DetailContext, markers: ClimbMarkerSpec[]) {
  if (markers.length === 0) return;
  const side = ctx.biome === 'coastal' ? 1 : -1;
  const lat = side * (ctx.roadHalfWidth + 1.65);

  const kmBollardGeo = new THREE.BoxGeometry(0.78, 1.12, 0.14);
  const summitPostGeo = new THREE.CylinderGeometry(0.05, 0.05, 2.35, 6);
  const summitBoardGeo = new THREE.BoxGeometry(1.75, 0.92, 0.08);
  const postMat = new THREE.MeshStandardMaterial({ color: '#334155', roughness: 0.45, metalness: 0.55 });

  let usedKm = false;
  let usedSummit = false;

  for (const m of markers) {
    if (Math.abs(lat) > ctx.reach(m.distM, side) - 0.5) continue;
    const ms = ctx.spline.sampleAtDistance(m.distM);
    const terrY = ctx.offsetY(lat, m.distM, ms.position.y);
    const grp = new THREE.Group();
    grp.position.copy(ms.position).addScaledVector(ms.right, lat);
    grp.position.y = ms.position.y + terrY - 0.06;
    grp.rotation.y = ms.headingRad;

    if (m.kind === 'km_post') {
      usedKm = true;
      const tex = createClimbKmPostTexture(m);
      const faceMat = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.48, metalness: 0.05 });
      const post = new THREE.Mesh(kmBollardGeo, faceMat);
      post.position.set(0, 0.56, 0);
      grp.add(post);
      ctx.track.texs.add(tex);
      ctx.track.mats.add(faceMat);
    } else {
      usedSummit = true;
      const pL = new THREE.Mesh(summitPostGeo, postMat);
      pL.position.set(-0.6, 1.15, -0.09);
      const pR = new THREE.Mesh(summitPostGeo, postMat);
      pR.position.set(0.6, 1.15, -0.09);
      const tex = createSummitBoardTexture(m);
      const faceMat = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.44, metalness: 0.05 });
      const board = new THREE.Mesh(summitBoardGeo, faceMat);
      board.position.set(0, 2.22, 0);
      grp.add(pL, pR, board);
      ctx.track.texs.add(tex);
      ctx.track.mats.add(faceMat);
    }
    grp.userData.midM = m.distM;
    ctx.small?.push(grp);
    ctx.root.add(grp);
  }

  if (usedKm) ctx.track.geos.add(kmBollardGeo);
  else kmBollardGeo.dispose();

  if (usedSummit) {
    ctx.track.geos.add(summitPostGeo).add(summitBoardGeo);
    ctx.track.mats.add(postMat);
  } else {
    summitPostGeo.dispose();
    summitBoardGeo.dispose();
    postMat.dispose();
  }
}
