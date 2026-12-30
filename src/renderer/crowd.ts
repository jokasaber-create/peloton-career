import * as THREE from 'three';
import type { FanSupport } from '../engine/fans';
import { assetUrl } from '../utils/assetUrl';
import { PEOPLE_MESHES, RIGHT_HAND } from './peopleMeshes';
import { flagFor } from './raceDress';
import type { DetailContext } from './worldDetails';

type Pose = keyof typeof RIGHT_HAND;
type Level = 'near' | 'far' | 'close';

/** One spectator: where, which way he faces, and whether he is there for the player. */
export interface Spectator {
  distM: number;
  matrix: THREE.Matrix4;
  /** 0 to 1, decides pose and clothes. */
  luck: number;
  /** Close enough to the road to hold something up. */
  isFront: boolean;
  /** On the player's own stand, where everyone is there for him. */
  isFan?: boolean;
}

interface PartIndex {
  n: number;
  lo: number[];
  size: number;
  tris: number;
  pos: number;
  nor: number;
  index: number;
  kind: number;
  arm: number;
}

function modelFile(name: string): () => Promise<ArrayBuffer | null> {
  let loading: Promise<ArrayBuffer | null> | null = null;
  return () =>
    (loading ??= fetch(assetUrl(`assets/models/${name}`))
      .then((r) => (r.ok ? r.arrayBuffer() : null))
      .catch(() => null)
      .then((data) => {
        if (!data) loading = null;
        return data;
      }));
}

/** The spectators are a separate file. Without it the race goes on, with empty roadsides. */
export const loadCrowdModel = modelFile('people.bin');
/** The larger half: faces and hands for the few beside the finish camera, so the start does not wait for them. */
const loadCloseModel = modelFile('people-close.bin');

function unpack(data: ArrayBuffer, m: PartIndex): THREE.BufferGeometry {
  const g = new THREE.BufferGeometry();
  const q = new Uint16Array(data, m.pos, m.n * 3);
  const pos = new Float32Array(m.n * 3);
  for (let i = 0; i < pos.length; i++) pos[i] = m.lo[i % 3] + (q[i] / 65535) * m.size;
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  const packed = new THREE.InterleavedBuffer(new Int8Array(data, m.nor, m.n * 4), 4);
  g.setAttribute('normal', new THREE.InterleavedBufferAttribute(packed, 3, 0, true));
  g.setAttribute('aOpen', new THREE.InterleavedBufferAttribute(packed, 1, 3, true));
  // Kind and arm share a buffer: how many attributes a shader may have is limited
  const extra = new Float32Array(m.n * 2);
  const kind = new Uint8Array(data, m.kind, m.n);
  const arm = new Int8Array(data, m.arm, m.n);
  for (let i = 0; i < m.n; i++) {
    extra[i * 2] = kind[i];
    extra[i * 2 + 1] = arm[i] / 127;
  }
  g.setAttribute('aPart', new THREE.BufferAttribute(extra, 2));
  g.setIndex(new THREE.BufferAttribute(new Uint16Array(data, m.index, m.tris * 3), 1));
  return g;
}

/** Pose, how often it is seen, and how the arms and the body move. `arm` runs from 0 at the shoulder to 1 in the hand. */
const POSES: Record<Pose, { weight: number; far: Pose; move: string }> = {
  cheer: { weight: 0.2, far: 'cheer', move: 'transformed.x += sin(cT * 8.0) * 0.15 * arm * arm; transformed.y += hop * 0.16;' },
  fist: { weight: 0.14, far: 'cheer', move: 'if (aPart.y > 0.0) { transformed.y -= (0.5 + 0.5 * sin(cT * 10.0)) * 0.2 * arm * arm; transformed.z += sin(cT * 10.0) * 0.12 * arm * arm; } transformed.y += hop * 0.1;' },
  clap: { weight: 0.24, far: 'clap', move: 'transformed.x += sign(aPart.y) * (0.5 + 0.5 * sin(cT * 14.0)) * 0.085 * arm * arm; transformed.y += hop * 0.03;' },
  shout: { weight: 0.13, far: 'clap', move: 'transformed.z += sin(cT * 4.0) * 0.045 * max(0.0, transformed.y - 0.9);' },
  phone: { weight: 0.11, far: 'watch', move: '' },
  watch: { weight: 0.1, far: 'watch', move: '' },
  bell: { weight: 0.08, far: 'clap', move: 'if (aPart.y > 0.0) transformed.y += sin(cT * 17.0) * 0.09 * arm * arm; transformed.y += hop * 0.05;' },
  pole: { weight: 0, far: 'watch', move: '' },
  sign: { weight: 0, far: 'cheer', move: 'transformed.y += sin(cT * 6.0) * 0.05 * arm; transformed.y += hop * 0.06;' },
};
const RANDOM_POSES = (Object.keys(POSES) as Pose[]).filter((p) => POSES[p].weight > 0);

const CROWD_CHUNK_M = 60;
/** From here on the simple model is enough. */
const NEAR_M = 48;
const VISIBLE_M = 620;
/** Those on this stretch round the line stand beside the finish camera, and get real faces and hands. */
const CLOSE_FROM_M = 2;
const CLOSE_TO_M = 6;
/** Shown once the player is this close to the line. */
const CLOSE_WHEN_M = 14;

interface Dressed {
  matrix: THREE.Matrix4;
  color: THREE.Color;
  isClose: boolean;
}

const SHIRTS = ['#e8b91f', '#c93a35', '#2d62b5', '#2b8a61', '#e0722a', '#eef0ec', '#eef0ec', '#c9527f', '#1f2a3a', '#8ba33a', '#5aa3cc', '#d8c9a9', '#6d7480', '#7b2f3d', '#30506b'].map((h) => new THREE.Color(h));

/** What every person has in common: excitement as the rider comes by, and a head that follows him. */
const PERSON_VERTEX = /* glsl */ `
  float seed = fract(sin(dot(instanceMatrix[3].xz, vec2(12.9898, 78.233))) * 43758.5453);
  vec3 toRider = wdRider - instanceMatrix[3].xyz;
  float near = exp(-dot(toRider, toRider) / 2600.0);
  float cT = wdTime * (0.75 + 0.3 * seed + 0.25 * near) + seed * 40.0;
  float hop = max(0.0, sin(cT * 6.5)) * (0.25 + near) * step(0.35, seed);
  float arm = abs(aPart.y);
  vKind = aPart.x; vRest = position; vOpen = aOpen * 0.5 + 0.5; vSeed = seed;
`;
const PERSON_HEAD = /* glsl */ `
  vec2 face = vec2(dot(instanceMatrix[0].xyz, toRider), dot(instanceMatrix[2].xyz, toRider));
  float turn = clamp(atan(face.x, face.y), -1.15, 1.15);
  // The chest follows a third of the way, the head all of it
  float share = mix(0.3 * smoothstep(0.9, 1.35, position.y), 1.0, smoothstep(1.44, 1.52, position.y) * (1.0 - step(0.02, arm)));
  float a = turn * share, sA = sin(a), cA = cos(a);
  transformed.xz = vec2(transformed.x * cA + transformed.z * sA, -transformed.x * sA + transformed.z * cA);
  transformed.x += sin(cT * 1.1) * transformed.y * 0.012;
`;

const FAR_FACE = /* glsl */ `
  vec2 e = vec2(abs(vRest.x) - 0.03, vRest.y - 1.632);
  if (vRest.z > 0.07) {
    diffuseColor.rgb *= 1.0 - 0.85 * smoothstep(0.011, 0.007, length(e * vec2(0.8, 1.3)));
    float mouth = length(vec2(vRest.x, (vRest.y - 1.562) * (vSeed > 0.4 ? 1.1 : 2.6)));
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.16, 0.03, 0.03), smoothstep(0.021, 0.016, mouth));
  }`;
/** A painted face for the few who are seen from two metres: whites of the eyes, brows, lips, teeth and a little colour. */
const CLOSE_FACE = /* glsl */ `
  if (vRest.z > 0.055 && vRest.y > 1.5) {
    vec2 f = vec2(abs(vRest.x), vRest.y - 1.615);
    diffuseColor.rgb *= mix(vec3(1.0), vec3(1.05, 0.82, 0.78), max(smoothstep(0.034, 0.0, length(f - vec2(0.043, -0.026))) * 0.6, smoothstep(0.022, 0.0, length(f - vec2(0.0, -0.016))) * 0.5));
    vec2 e = f - vec2(0.03, 0.016);
    float gap = 0.0058 - e.x * e.x * 34.0 - abs(e.y);
    float ball = smoothstep(-0.0004, 0.0006, gap);
    vec3 eye = mix(vec3(0.52, 0.5, 0.48), cR(8.0) < 0.6 ? vec3(0.07, 0.035, 0.02) : vec3(0.1, 0.17, 0.22), smoothstep(0.0058, 0.0048, length(e)));
    eye = mix(eye, vec3(0.008), smoothstep(0.003, 0.0022, length(e)));
    diffuseColor.rgb *= 1.0 - 0.6 * smoothstep(0.002, 0.0003, abs(gap)) * step(0.0, e.y);
    diffuseColor.rgb = mix(diffuseColor.rgb, eye, ball);
    float brow = smoothstep(0.0052, 0.0028, abs(f.y - 0.0365 - f.x * 0.08 + f.x * f.x * 1.9)) * smoothstep(0.008, 0.014, f.x) * smoothstep(0.054, 0.045, f.x);
    diffuseColor.rgb = mix(diffuseColor.rgb, hair * 0.8, brow * 0.8);
    // Most of them shout
    float isOpen = step(0.35, vSeed);
    vec2 m = vec2(f.x, f.y + 0.054 - f.x * f.x * 5.0) / vec2(0.0235, mix(0.0085, 0.0155, isOpen));
    float lips = smoothstep(1.0, 0.85, length(m));
    diffuseColor.rgb = mix(diffuseColor.rgb, skin * vec3(0.85, 0.48, 0.46), lips);
    vec2 inner = m / vec2(0.8, mix(0.12, 0.66, isOpen));
    float open = smoothstep(1.0, 0.9, length(inner));
    diffuseColor.rgb = mix(diffuseColor.rgb, inner.y > 0.35 && isOpen > 0.5 ? vec3(0.72, 0.7, 0.66) : vec3(0.09, 0.015, 0.015), open);
  }`;

function personMaterial(ctx: DetailContext, rider: { value: THREE.Vector3 }, pose: Pose, isClose: boolean): THREE.Material {
  const mat = new THREE.MeshStandardMaterial({ roughness: 0.85 });
  mat.customProgramCacheKey = () => `crowd-${pose}${isClose ? '-close' : ''}`;
  mat.onBeforeCompile = (s) => {
    s.uniforms.wdTime = ctx.time;
    s.uniforms.wdRider = rider;
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float aOpen; attribute vec2 aPart; uniform float wdTime; uniform vec3 wdRider; varying vec3 vRest; flat varying float vKind; varying float vOpen; flat varying float vSeed;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>\n${PERSON_VERTEX}\n${POSES[pose].move}\n${PERSON_HEAD}`);
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vRest; flat varying float vKind; varying float vOpen; flat varying float vSeed;\nfloat cR(float n) { return fract(sin(vSeed * 91.7 + n * 37.3) * 4375.85); }')
      .replace(
        '#include <color_fragment>',
        /* glsl */ `
        vec3 shirt = vColor;
        float tone = cR(1.0);
        vec3 skin = tone < 0.62 ? mix(vec3(0.78, 0.53, 0.38), vec3(0.62, 0.38, 0.25), tone) : tone < 0.84 ? vec3(0.4, 0.22, 0.13) : vec3(0.17, 0.085, 0.05);
        float leg = cR(2.0);
        vec3 cloth = leg < 0.4 ? vec3(0.055, 0.085, 0.16) : leg < 0.6 ? vec3(0.03) : leg < 0.8 ? vec3(0.36, 0.29, 0.19) : vec3(0.2, 0.22, 0.24);
        float hairPick = cR(3.0);
        vec3 hair = hairPick < 0.35 ? vec3(0.02, 0.014, 0.01) : hairPick < 0.65 ? vec3(0.075, 0.04, 0.02) : hairPick < 0.85 ? vec3(0.36, 0.23, 0.09) : vec3(0.4, 0.39, 0.37);
        vec3 cap = cR(4.0) < 0.5 ? shirt * 0.7 : cR(4.0) < 0.75 ? vec3(0.75) : vec3(0.03);
        if (vKind < 0.5) {
          diffuseColor.rgb = skin;
          ${isClose ? CLOSE_FACE : FAR_FACE}
        } else if (vKind < 1.5) {
          float art = cR(5.0);
          float y = vRest.y;
          diffuseColor.rgb = shirt;
          if (art > 0.86) diffuseColor.rgb = mix(shirt, vec3(0.85), step(0.5, fract(y * 11.0)));
          else if (art > 0.72) diffuseColor.rgb = mix(shirt, shirt * 0.35, step(1.27, y));
          else if (art > 0.62) diffuseColor.rgb = mix(shirt, vec3(0.85), step(abs(y - 1.24), 0.045));
          else if (art < 0.12) diffuseColor.rgb = mix(shirt, vec3(0.9), step(length(vec2(vRest.x, y - 1.27)), 0.07) * step(0.0, vRest.z));
        } else if (vKind < 2.5) {
          // Shorts on a warm day
          diffuseColor.rgb = cR(6.0) < 0.55 && vRest.y < 0.5 ? skin : cloth;
        } else if (vKind < 3.5) diffuseColor.rgb = cR(7.0) < 0.6 ? vec3(0.72) : vec3(0.035);
        else if (vKind < 4.5) diffuseColor.rgb = hair;
        else if (vKind < 5.5) diffuseColor.rgb = vec3(0.02);
        else diffuseColor.rgb = cap;`
      )
      .replace('#include <aomap_fragment>', 'reflectedLight.indirectDiffuse *= vOpen; reflectedLight.directDiffuse *= mix(1.0, vOpen, 0.4);');
  };
  return mat;
}

const NATIONS: ((g: CanvasRenderingContext2D, w: number, h: number) => void)[] = [
  // Nordic crosses, then tricolours
  ...([['#c8102e', '#ffffff', null], ['#ba0c2f', '#ffffff', '#00205b']] as const).map(([field, cross, inner]) => (g: CanvasRenderingContext2D, w: number, h: number) => {
    g.fillStyle = field;
    g.fillRect(0, 0, w, h);
    g.fillStyle = cross;
    g.fillRect(w * 0.3, 0, w * 0.14, h);
    g.fillRect(0, h * 0.4, w, h * 0.2);
    if (inner) {
      g.fillStyle = inner;
      g.fillRect(w * 0.335, 0, w * 0.07, h);
      g.fillRect(0, h * 0.45, w, h * 0.1);
    }
  }),
  ...([['#000000', '#fdda24', '#ef3340'], ['#0055a4', '#ffffff', '#ef4135'], ['#008c45', '#f4f5f0', '#cd212a']] as const).map((c) => (g: CanvasRenderingContext2D, w: number, h: number) =>
    c.forEach((hex, i) => {
      g.fillStyle = hex;
      g.fillRect((i * w) / 3, 0, w / 3 + 1, h);
    })
  ),
  ...([['#ae1c28', '#ffffff', '#21468b'], ['#000000', '#dd0000', '#ffce00']] as const).map((c) => (g: CanvasRenderingContext2D, w: number, h: number) =>
    c.forEach((hex, i) => {
      g.fillStyle = hex;
      g.fillRect(0, (i * h) / 3, w, h / 3 + 1);
    })
  ),
];

/** Eight pictures in one texture, two across and four down. The last ones belong to the player. */
function atlas(draw: (g: CanvasRenderingContext2D, i: number, w: number, h: number) => void, w: number, h: number): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = w * 2;
  c.height = h * 4;
  const g = c.getContext('2d')!;
  for (let i = 0; i < 8; i++) {
    g.save();
    g.beginPath();
    g.rect((i % 2) * w, Math.floor(i / 2) * h, w, h);
    g.clip();
    g.translate((i % 2) * w, Math.floor(i / 2) * h);
    draw(g, i, w, h);
    g.restore();
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

export const inkOn = (hex: string) => {
  const n = parseInt(hex.slice(1), 16);
  return 0.299 * (n >> 16) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255) > 140 ? '#14181d' : '#ffffff';
};

const CHEERS = ['ALLEZ!', 'HUP HUP!', 'GO GO GO', 'KOM SÅ!', 'FORZA!', 'VAMOS!'];

function signAtlas(fan: FanSupport) {
  return atlas((g, i, w, h) => {
    const mine = i >= 6;
    g.fillStyle = mine ? '#fbfbf6' : ['#e8d9b8', '#fbfbf6', '#ffe45c', '#e8d9b8', '#fbfbf6', '#ffc2d1'][i];
    g.fillRect(0, 0, w, h);
    g.translate(w / 2, h / 2);
    g.rotate([-0.04, 0.03, -0.02, 0.05, -0.03, 0.02, -0.025, 0.03][i]);
    g.fillStyle = mine ? '#c8102e' : ['#1b1b1f', '#1d4fa8', '#1b1b1f', '#c8102e', '#167a3c', '#7a1fa0'][i];
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    if (mine) {
      g.font = '900 74px "Barlow Condensed", "Arial Narrow", Arial';
      g.fillText(i === 6 ? 'GO' : 'WE LOVE', 0, -44, w * 0.84);
      g.fillStyle = '#14181d';
      g.fillText(fan.name, 0, 34, w * 0.86);
    } else {
      g.font = '900 96px "Barlow Condensed", "Arial Narrow", Arial';
      g.fillText(CHEERS[i], 0, 4, w * 0.84);
    }
  }, 320, 200);
}

function flagAtlas(fan: FanSupport) {
  return atlas((g, i, w, h) => {
    if (i < 7) return NATIONS[i](g, w, h);
    g.fillStyle = fan.shirt;
    g.fillRect(0, 0, w, h);
    g.fillStyle = fan.accent;
    g.fillRect(0, h * 0.8, w, h * 0.2);
    g.fillStyle = inkOn(fan.shirt);
    g.font = '900 78px "Barlow Condensed", "Arial Narrow", Arial';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(fan.name, w / 2, h * 0.42, w * 0.88);
  }, 300, 200);
}

interface Held {
  distM: number;
  matrix: THREE.Matrix4;
  tile: number;
}

/** Cloth or cardboard with one of the eight pictures on it. */
function placePictures(ctx: DetailContext, geo: THREE.BufferGeometry, tex: THREE.Texture, items: Held[], move: string, key: string, group: THREE.Object3D) {
  if (!items.length) {
    geo.dispose();
    tex.dispose();
    return;
  }
  const mat = new THREE.MeshStandardMaterial({ map: tex, side: THREE.DoubleSide, roughness: 0.85 });
  mat.customProgramCacheKey = () => key;
  mat.onBeforeCompile = (s) => {
    s.uniforms.wdTime = ctx.time;
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float aTile; uniform float wdTime;')
      .replace('#include <uv_vertex>', '#include <uv_vertex>\nvMapUv = vec2((uv.x + mod(aTile, 2.0)) * 0.5, 1.0 - (1.0 - uv.y + floor(aTile * 0.5)) * 0.25);')
      .replace('#include <begin_vertex>', `#include <begin_vertex>\nfloat seed = fract(sin(dot(instanceMatrix[3].xz, vec2(12.9898, 78.233))) * 43758.5453);\n${move}`);
  };
  const chunks = new Map<number, Held[]>();
  for (const it of items) {
    const id = Math.floor(it.distM / 200);
    const list = chunks.get(id);
    if (list) list.push(it);
    else chunks.set(id, [it]);
  }
  for (const list of chunks.values()) {
    const g = geo.clone();
    g.setAttribute('aTile', new THREE.InstancedBufferAttribute(new Float32Array(list.map((i) => i.tile)), 1));
    const inst = new THREE.InstancedMesh(g, mat, list.length);
    list.forEach((it, i) => inst.setMatrixAt(i, it.matrix));
    inst.computeBoundingSphere();
    group.add(inst);
    ctx.track.geos.add(g);
  }
  geo.dispose();
  ctx.track.mats.add(mat);
  ctx.track.texs.add(tex);
}

/** Puts everyone along the road. Returns what has to run each frame. */
export function buildCrowd(
  ctx: DetailContext,
  data: ArrayBuffer | null,
  people: Spectator[],
  fan: FanSupport,
  komDistsM: number[] = []
): (playerDistM: number) => void {
  if (!data || !people.length) return () => {};
  const rider = { value: new THREE.Vector3() };
  const group = new THREE.Group();
  ctx.root.add(group);
  const has = (id: FanSupport['gear'][number]) => fan.gear.includes(id);
  const fanShirt = new THREE.Color(fan.shirt);
  // The race hands out shirts in its own colours
  const raceShirts = [ctx.dress.board, ctx.dress.tentEdge].map((h) => new THREE.Color(h));
  const L = ctx.spline.totalLengthM;

  const signs: Held[] = [];
  const flags: Held[] = [];
  const chunks = new Map<number, Map<Pose, Dressed[]>>();
  const lift = new THREE.Matrix4();
  for (const p of people) {
    const pick = (n: number) => {
      const x = Math.sin(p.luck * 917.3 + n * 71.9) * 43758.5453;
      return x - Math.floor(x);
    };
    const isFan = p.isFan || pick(1) < fan.share;
    let pose: Pose = 'watch';
    let r = pick(2) * RANDOM_POSES.reduce((s, q) => s + POSES[q].weight, 0);
    for (const q of RANDOM_POSES) {
      pose = q;
      if ((r -= POSES[q].weight) <= 0) break;
    }
    const color = isFan && has('shirts') ? fanShirt : pick(9) < 0.25 ? raceShirts[Math.floor(pick(3) * 2)] : SHIRTS[Math.floor(pick(3) * SHIRTS.length)];
    const wantsSign = isFan && has('signs') ? 0.45 : 0.035;
    if (p.isFront && pick(4) < wantsSign) {
      pose = 'sign';
      signs.push({ distM: p.distM, matrix: p.matrix, tile: isFan && has('signs') ? 6 + Math.floor(pick(5) * 2) : Math.floor(pick(5) * 6) });
    } else if (pick(6) < 0.05 || (isFan && has('flags') && p.distM > L - 500 && pick(6) < 0.4)) {
      pose = 'pole';
      flags.push({ distM: p.distM, matrix: p.matrix, tile: isFan && has('flags') ? 7 : flagFor(ctx.land?.key, pick(8), pick(7), 7) });
    }
    const id = Math.floor(p.distM / CROWD_CHUNK_M);
    let byPose = chunks.get(id);
    if (!byPose) chunks.set(id, (byPose = new Map()));
    const list = byPose.get(pose);
    const one = { matrix: p.matrix, color, isClose: p.distM > L + CLOSE_FROM_M && p.distM < L + CLOSE_TO_M };
    if (list) list.push(one);
    else byPose.set(pose, [one]);
  }

  const mats = new Map<string, THREE.Material>();
  const geos = new Map<string, THREE.BufferGeometry>();
  const matFor = (pose: Pose, isClose: boolean) => {
    const key = `${pose}-${isClose}`;
    let m = mats.get(key);
    if (!m) {
      mats.set(key, (m = personMaterial(ctx, rider, pose, isClose)));
      ctx.track.mats.add(m);
    }
    return m;
  };
  const geoFor = (pose: Pose, level: Level) => {
    const key = `${pose}-${level}`;
    let g = geos.get(key);
    if (!g) {
      geos.set(key, (g = unpack(data, PEOPLE_MESHES[level][pose])));
      ctx.track.geos.add(g);
    }
    return g;
  };
  const make = (pose: Pose, level: Level, list: Dressed[], hasFace = false) => {
    const inst = new THREE.InstancedMesh(geoFor(pose, level), matFor(pose, hasFace), list.length);
    list.forEach((p, i) => {
      inst.setMatrixAt(i, p.matrix);
      inst.setColorAt(i, p.color);
    });
    inst.receiveShadow = level !== 'far';
    inst.computeBoundingSphere();
    inst.visible = false;
    group.add(inst);
    return inst;
  };
  const close = new Map<Pose, Dressed[]>();
  // Meshes of the ordinary kind that hold some of the close ones, always last, so they can be left out by count
  const shared: { inst: THREE.InstancedMesh; all: number; others: number }[] = [];
  const makeNear = (pose: Pose, list: Dressed[]) => {
    const others = list.filter((p) => !p.isClose);
    const closest = list.filter((p) => p.isClose);
    const inst = make(pose, 'near', [...others, ...closest]);
    if (closest.length) {
      close.set(pose, [...(close.get(pose) ?? []), ...closest]);
      shared.push({ inst, all: list.length, others: others.length });
    }
    return inst;
  };
  const blocks = [...chunks].map(([id, byPose]) => {
    const far = new Map<Pose, Dressed[]>();
    for (const [pose, list] of byPose) far.set(POSES[pose].far, [...(far.get(POSES[pose].far) ?? []), ...list]);
    return {
      from: id * CROWD_CHUNK_M,
      near: [...byPose].map(([pose, list]) => makeNear(pose, list)),
      far: [...far].map(([pose, list]) => make(pose, 'far', list)),
      shown: '' as '' | Level,
    };
  });

  // They stand in with the ordinary shape, so that everything is compiled before the start, until their own has come
  const closeMeshes = [...close].map(([pose, list]) => make(pose, 'near', list, true));
  let hasCloseShapes = false;
  if (closeMeshes.length) {
    void loadCloseModel().then((shapes) => {
      if (!shapes) return;
      [...close.keys()].forEach((pose, i) => {
        const g = unpack(shapes, PEOPLE_MESHES.close[pose]);
        closeMeshes[i].geometry = g;
        ctx.track.geos.add(g);
      });
      hasCloseShapes = true;
    });
  }
  let isCloseShown = false;

  const boardAt = lift.makeTranslation(0, RIGHT_HAND.sign[1] + 0.2, RIGHT_HAND.sign[2] + 0.045);
  placePictures(ctx, new THREE.PlaneGeometry(0.86, 0.54).applyMatrix4(boardAt), signAtlas(fan), signs, 'transformed.y += sin(wdTime * 6.0 + seed * 40.0) * 0.05;', 'crowd-sign', group);
  const [px, py, pz] = RIGHT_HAND.pole;
  placePictures(
    ctx,
    new THREE.PlaneGeometry(1.35, 0.9, 12, 2).translate(px + 0.7, py + 1.75, pz),
    flagAtlas(fan),
    flags,
    `float out1 = transformed.x - ${px.toFixed(3)}; transformed.z += sin(out1 * 5.5 - wdTime * 7.0 + seed * 20.0) * out1 * 0.13; transformed.y -= out1 * out1 * 0.08; transformed.x += sin(wdTime * 2.0 + seed * 30.0) * 0.08 * (transformed.y - ${py.toFixed(3)});`,
    'crowd-flag',
    group
  );
  if (flags.length) {
    const pole = new THREE.CylinderGeometry(0.013, 0.016, 2.7, 6).translate(px, py + 0.88, pz);
    const mat = new THREE.MeshStandardMaterial({ color: '#c9ccd0', roughness: 0.5 });
    mat.customProgramCacheKey = () => 'crowd-pole';
    mat.onBeforeCompile = (s) => {
      s.uniforms.wdTime = ctx.time;
      s.vertexShader = s.vertexShader
        .replace('#include <common>', '#include <common>\nuniform float wdTime;')
        .replace('#include <begin_vertex>', `#include <begin_vertex>\nfloat seed = fract(sin(dot(instanceMatrix[3].xz, vec2(12.9898, 78.233))) * 43758.5453);\ntransformed.x += sin(wdTime * 2.0 + seed * 30.0) * 0.08 * (transformed.y - ${py.toFixed(3)});`);
    };
    const inst = new THREE.InstancedMesh(pole, mat, flags.length);
    flags.forEach((f, i) => inst.setMatrixAt(i, f.matrix));
    inst.computeBoundingSphere();
    group.add(inst);
    ctx.track.geos.add(pole);
    ctx.track.mats.add(mat);
  }

  const smoke = has('smoke') ? addSmoke(ctx, fan.shirt, komDistsM) : null;

  const scratch = ctx.spline.sampleAtDistance(0);
  return (playerDistM) => {
    ctx.spline.sampleAtDistanceInto(Math.min(L, playerDistM + 3), scratch);
    rider.value.copy(scratch.position);
    rider.value.y += 1;
    const wantsClose = hasCloseShapes && playerDistM > L - CLOSE_WHEN_M;
    if (wantsClose !== isCloseShown) {
      isCloseShown = wantsClose;
      for (let i = 0; i < closeMeshes.length; i++) closeMeshes[i].visible = wantsClose;
      for (let i = 0; i < shared.length; i++) shared[i].inst.count = wantsClose ? shared[i].others : shared[i].all;
    }
    for (let i = 0; i < blocks.length; i++) {
      const b = blocks[i];
      const away = playerDistM < b.from ? b.from - playerDistM : Math.max(0, playerDistM - b.from - CROWD_CHUNK_M);
      const want = away > VISIBLE_M ? '' : away > NEAR_M ? 'far' : 'near';
      if (want === b.shown) continue;
      b.shown = want;
      for (let k = 0; k < b.near.length; k++) b.near[k].visible = want === 'near';
      for (let k = 0; k < b.far.length; k++) b.far[k].visible = want === 'far';
    }
    if (smoke) {
      let showSmoke = playerDistM > L - 900;
      if (!showSmoke && komDistsM.length > 0) {
        for (let k = 0; k < komDistsM.length; k++) {
          const kd = komDistsM[k];
          if (playerDistM > kd - 600 && playerDistM < kd + 180) {
            showSmoke = true;
            break;
          }
        }
      }
      smoke.visible = showSmoke;
    }
  };
}

/** Flares behind the barriers and on KOM climbs: puffs that rise, spread and thin out, all on the GPU. */
function addSmoke(ctx: DetailContext, hex: string, komDistsM: number[] = []): THREE.Points {
  const L = ctx.spline.totalLengthM;
  const puffs = 70;
  const base: number[] = [];
  const age: number[] = [];
  const spots: Array<[number, number]> = [];
  const finishOffsets: Array<[number, number]> = [
    [70, 1], [82, -1], [165, -1], [180, 1], [290, 1], [310, -1],
  ];
  for (const [back, side] of finishOffsets) {
    if (back < L * 0.4) spots.push([L - back, side]);
  }
  for (const komD of komDistsM) {
    spots.push([Math.max(40, komD - 85), -1]);
    spots.push([Math.max(40, komD - 35), 1]);
    spots.push([Math.max(40, komD - 12), -1]);
  }
  for (const [distM, side] of spots) {
    const s = ctx.spline.sampleAtDistance(distM);
    const lat = side * 7.6;
    const at = s.position.clone().addScaledVector(s.right, lat);
    at.y += ctx.offsetY(lat, distM, s.position.y) + 1.7;
    for (let i = 0; i < puffs; i++) {
      base.push(at.x, at.y, at.z);
      age.push(i / puffs + Math.random() * 0.01, Math.random());
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(base, 3));
  g.setAttribute('aAge', new THREE.Float32BufferAttribute(age, 2));
  const mat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: { wdTime: ctx.time, uColor: { value: new THREE.Color(hex) }, uScale: { value: 900 } },
    vertexShader: /* glsl */ `
      attribute vec2 aAge; uniform float wdTime, uScale; varying float vLife; varying float vSeed;
      void main() {
        float life = fract(aAge.x + wdTime * 0.13); vLife = life; vSeed = aAge.y;
        vec3 p = position;
        float up = 1.0 - pow(1.0 - life, 1.7);
        p.y += up * 5.2;
        p.x += (sin(aAge.y * 40.0 + life * 5.0) * 0.7 + 1.5) * life * 1.5;
        p.z += cos(aAge.y * 57.0 + life * 4.0) * life * 1.5;
        vec4 mv = modelViewMatrix * vec4(p, 1.0);
        gl_Position = projectionMatrix * mv;
        gl_PointSize = min(420.0, uScale * (0.35 + life * 2.6) / max(1.0, -mv.z));
      }`,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor; varying float vLife; varying float vSeed;
      void main() {
        vec2 q = gl_PointCoord * 2.0 - 1.0;
        float r = length(q + 0.16 * vec2(sin(q.y * 6.0 + vSeed * 30.0), cos(q.x * 5.0 + vSeed * 50.0)));
        float a = smoothstep(1.0, 0.1, r) * smoothstep(0.0, 0.06, vLife) * pow(1.0 - vLife, 1.4) * 0.5;
        gl_FragColor = vec4(mix(uColor, vec3(1.0), 0.18 + 0.2 * (1.0 - r)) * (0.75 + 0.25 * q.y * -1.0), a);
        #include <colorspace_fragment>
      }`,
  });
  const pts = new THREE.Points(g, mat);
  pts.frustumCulled = false;
  pts.renderOrder = 3;
  pts.visible = false;
  ctx.root.add(pts);
  ctx.track.geos.add(g);
  ctx.track.mats.add(mat);
  return pts;
}
