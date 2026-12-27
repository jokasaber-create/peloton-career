import * as THREE from 'three';
import { landRand as rand, Stretch } from '../engine/landscape';
import { alphaTexture } from './alphaTexture';
import { animate, DetailContext, merge, Placed, placeChunked, standAt, tinted } from './worldDetails';

const S = 512;
/** Places in the texture, as u0, v0, u1, v1. */
const HEAD: Uv = [0.01, 0.01, 0.49, 0.49];
const LEAVES: Uv = [0.51, 0.01, 0.99, 0.49];
const BAND: Uv = [0.005, 0.505, 0.995, 0.99];
type Uv = [number, number, number, number];

const NEAR_LAT = 9.4;
const NEAR_ROWS = 5;
const ROW_GAP_M = 0.95;
const PATCH_M = 3.2;
/** From here on whole bands of flowers stand on one card each. */
const BANDS_FROM_M = 24;
const BANDS_GAP_M = 5.5;

function paintHead(g: CanvasRenderingContext2D, x: number, y: number, r: number, seed: number) {
  for (let ring = 0; ring < 2; ring++) {
    for (let i = 0; i < 17; i++) {
      const a = ((i + ring * 0.5) / 17) * Math.PI * 2 + seed;
      const l = 0.86 + rand(seed * 9 + i + ring * 31) * 0.14;
      g.save();
      g.translate(x, y);
      g.rotate(a);
      g.fillStyle = `rgb(${ring ? 255 : 236},${Math.round((ring ? 178 : 138) + rand(i + seed) * 22)},${ring ? 6 : 0})`;
      g.beginPath();
      g.ellipse(r * 0.68 * l, 0, r * 0.34, r * 0.13, 0, 0, Math.PI * 2);
      g.fill();
      g.restore();
    }
  }
  for (const [size, color] of [[0.5, '#6b3f16'], [0.42, '#3d2410'], [0.2, '#6a5320']] as const) {
    g.fillStyle = color;
    g.beginPath();
    g.arc(x, y, r * size, 0, Math.PI * 2);
    g.fill();
  }
}

function paintLeaf(g: CanvasRenderingContext2D, x: number, y: number, l: number, turn: number, seed: number) {
  const lum = 78 + rand(seed) * 62;
  g.save();
  g.translate(x, y);
  g.rotate(turn);
  g.fillStyle = `rgb(${Math.round(lum * 0.74)},${Math.round(lum)},${Math.round(lum * 0.36)})`;
  g.beginPath();
  g.moveTo(0, 0);
  g.quadraticCurveTo(l * 0.3, -l * 0.5, l, 0);
  g.quadraticCurveTo(l * 0.3, l * 0.5, 0, 0);
  g.fill();
  g.restore();
}

/** One head, one leafy stalk, and a wide band of many plants for the distance. */
function flowerTexture(): THREE.DataTexture {
  const c = document.createElement('canvas');
  c.width = c.height = S;
  const g = c.getContext('2d', { willReadFrequently: true })!;
  const H = S / 2;
  for (let i = 0; i < 150; i++) paintLeaf(g, rand(i) * S, H * (0.4 + rand(i + 40) * 0.6), 30, rand(i + 80) * 6.28, i);
  for (let i = 0; i < 46; i++) paintHead(g, 14 + ((i * 0.618) % 1) * (S - 28), H * (0.56 - (i / 46) * 0.42 + rand(i + 5) * 0.06), 17 + rand(i + 9) * 4, i);
  paintHead(g, S * 0.25, S * 0.75, S * 0.228, 1);
  g.fillStyle = '#5f7a30';
  g.fillRect(S * 0.745, S * 0.51, S * 0.014, S * 0.48);
  for (let i = 0; i < 9; i++) paintLeaf(g, S * 0.752, S * (0.56 + i * 0.045), S * (0.17 + rand(i) * 0.05), (i % 2 ? Math.PI - 0.35 : 0.35) + (rand(i + 7) - 0.5) * 0.5, i + 200);
  return alphaTexture(g, S, [120, 118, 34]);
}

/** An upright card facing +Z, lit like the open field whichever way it is seen. */
function card(w: number, h: number, x: number, y: number, z: number, yaw: number, tilt: number, uv: Uv, shade = 1): THREE.BufferGeometry {
  const g = new THREE.PlaneGeometry(w, h).rotateX(tilt).rotateY(yaw).translate(x, y, z).toNonIndexed();
  const at = g.getAttribute('uv');
  const nor = g.getAttribute('normal');
  for (let i = 0; i < at.count; i++) {
    at.setXY(i, uv[0] + at.getX(i) * (uv[2] - uv[0]), uv[1] + at.getY(i) * (uv[3] - uv[1]));
    nor.setXYZ(i, 0, 0.9, 0.43);
  }
  const uvs = at.clone();
  // Little light reaches down between the stalks
  tinted(g, (_x, py) => new THREE.Color().setScalar(shade * (0.34 + 0.66 * THREE.MathUtils.smoothstep(py, 0, 1.5))));
  g.setAttribute('uv', uvs);
  return g;
}

function plant(): THREE.BufferGeometry {
  return merge([card(0.5, 0.5, 0, 1.52, 0.07, 0, -0.22, HEAD), card(0.8, 1.5, 0, 0.74, 0, 0.5, 0, LEAVES), card(0.8, 1.45, 0, 0.72, 0, 2.1, 0, LEAVES, 0.86)]);
}

function patch(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  for (let i = 0; i < 16; i++) {
    const x = ((i % 4) - 1.5 + (rand(i) - 0.5) * 0.6) * (PATCH_M / 4);
    const z = (Math.floor(i / 4) - 1.5 + (rand(i + 20) - 0.5) * 0.6) * (PATCH_M / 4);
    const y = 1.46 + rand(i + 40) * 0.2;
    parts.push(card(0.52, 0.52, x, y, z, (rand(i + 60) - 0.5) * 0.3, -0.22, HEAD, 0.9 + rand(i + 70) * 0.1));
    if (i % 2 === 0) parts.push(card(1.3, 1.45, x, 0.72, z - 0.08, (rand(i + 80) - 0.5) * 0.8, 0, LEAVES, 0.8));
  }
  return merge(parts);
}

/** Bands one behind the other, so a far field keeps its depth for a dozen triangles. */
function bands(): THREE.BufferGeometry {
  return merge([-1.8, 0, 1.8].map((z, i) => card(7, 1.75, (rand(i + 3) - 0.5) * 1.5, 0.86, z, (rand(i) - 0.5) * 0.12, 0, BAND)));
}

/** Fields of sunflowers: rows of single plants by the road, a dense mass behind them and wide fields beyond. */
export function addSunflowers(ctx: DetailContext, plan: Stretch[]) {
  const { spline } = ctx;
  const L = spline.totalLengthM;
  // They all look one way: back along the course, so the riders come towards their faces
  let [x, z] = [0, 0];
  for (let i = 0; i <= 60; i++) {
    const h = spline.sampleAtDistance((i / 60) * L).headingRad;
    x += Math.cos(h);
    z += Math.sin(h);
  }
  const faceRad = Math.atan2(z, x) + 0.3;
  const near: Placed[] = [];
  const mid: Placed[] = [];
  const far: Placed[] = [];
  let k = 0;
  const put = (list: Placed[], d: number, lat: number, size: number) => {
    k++;
    const abs = Math.abs(lat);
    if (d < 25 || d > L - 300 || abs > ctx.reach(d, lat) - 4) return;
    const turn = faceRad - spline.sampleAtDistance(d).headingRad + (rand(k + 5) - 0.5) * 0.3;
    const tall = size * (0.9 + rand(k) * 0.2);
    const shade = 0.88 + rand(k + 9) * 0.16;
    list.push({ distM: d, matrix: standAt(ctx, d, lat, turn, new THREE.Vector3(size, tall, size), -0.04), color: new THREE.Color(shade, shade, shade) });
  };
  const field = (s: Stretch, side: number, fromLat: number, toLat: number) => {
    for (let d = s.fromM + 8; d < s.toM - 8; d += BANDS_GAP_M) {
      for (let lat = fromLat; lat < toLat; lat += BANDS_GAP_M) put(far, d + (rand(k) - 0.5) * 2, side * (lat + (rand(k + 3) - 0.5) * 2), 1);
    }
  };
  plan.forEach((s, si) => {
    for (const side of [-1, 1]) {
      if (s.kind !== 'hedges') {
        // Next to an avenue or open land a field begins further out, on one side
        if ((s.kind === 'avenue' || s.kind === 'open') && side === (s.seed > 0.5 ? 1 : -1)) field(s, side, s.kind === 'avenue' ? 17 : 44, s.kind === 'avenue' ? 58 : 68);
        continue;
      }
      // A way in for the tractor here and there
      const isTrack = (d: number) => Math.sin(d * 0.045 + si + side) < -0.985;
      for (let row = 0; row < NEAR_ROWS; row++) {
        for (let d = s.fromM + 4; d < s.toM - 4; d += 0.78) if (!isTrack(d)) put(near, d + (rand(k + 2) - 0.5) * 0.3, side * (NEAR_LAT + row * ROW_GAP_M), 1);
      }
      for (let d = s.fromM + 5; d < s.toM - 5; d += PATCH_M) {
        for (let lat = NEAR_LAT + NEAR_ROWS * ROW_GAP_M + 1.1; lat < BANDS_FROM_M; lat += PATCH_M) if (!isTrack(d)) put(mid, d, side * lat, 1);
      }
      field(s, side, BANDS_FROM_M + 1, 58);
    }
  });

  const tex = flowerTexture();
  ctx.track.texs.add(tex);
  const mat = new THREE.MeshStandardMaterial({ map: tex, vertexColors: true, alphaTest: 0.4, side: THREE.DoubleSide, roughness: 0.9 });
  animate(mat, ctx.time, 'float wdSway = sin(wdTime * 1.5 + wdPhase * 25.0) * transformed.y * 0.018; transformed.x += wdSway; transformed.z += wdSway * 0.7;', 'sunflower');
  const sway = mat.onBeforeCompile;
  mat.onBeforeCompile = (shader, renderer) => {
    sway.call(mat, shader, renderer);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <normal_fragment_begin>', 'vec3 normal = normalize(vNormal);\nvec3 nonPerturbedNormal = normal;')
      // From behind only the green of the calyx shows
      .replace('#include <map_fragment>', '#include <map_fragment>\nif (!gl_FrontFacing) diffuseColor.rgb *= vec3(0.42, 0.62, 0.4);')
      // Far away the smaller mip levels would thin the field out
      .replace('#include <alphatest_fragment>', `vec2 wdPx = vMapUv * ${S}.0;\nfloat wdMip = max(0.0, 0.5 * log2(max(dot(dFdx(wdPx), dFdx(wdPx)), dot(dFdy(wdPx), dFdy(wdPx)))));\ndiffuseColor.a *= 1.0 + wdMip * 0.25;\n#include <alphatest_fragment>`);
  };
  placeChunked(ctx, plant(), mat, near);
  placeChunked(ctx, patch(), mat, mid);
  placeChunked(ctx, bands(), mat, far);
}
