import * as THREE from 'three';
import { landRand as rand, Stretch } from '../engine/landscape';
import { alphaTexture } from './alphaTexture';
import { animate, DetailContext, merge, Placed, placeChunked, standAt, tinted } from './worldDetails';

const S = 512;
type Uv = [number, number, number, number];
const BUSH: Uv = [0.01, 0.01, 0.49, 0.49];
const LEAVES: Uv = [0.51, 0.01, 0.99, 0.49];
const BAND: Uv = [0.005, 0.505, 0.995, 0.99];

const NEAR_LAT = 9.2;
const NEAR_ROWS = 5;
const ROW_GAP_M = 1.15;
const PATCH_M = 3.4;
const BANDS_FROM_M = 25;
const BANDS_GAP_M = 5.6;

const PURPLES = ['#4a2d8f', '#5b38a8', '#7c52cc', '#9b72e8', '#6844b8'];
const FOLIAGE = ['#566e4f', '#5f7858', '#768f6e', '#4f6448'];

function paintSpike(g: CanvasRenderingContext2D, x: number, y: number, h: number, tilt: number, seed: number) {
  g.save();
  g.translate(x, y);
  g.rotate(tilt);
  // Silvery-green stem
  g.fillStyle = FOLIAGE[Math.floor(rand(seed + 1) * FOLIAGE.length)];
  g.fillRect(-1.5, -h * 0.45, 3, h * 0.5);
  // Layered purple florets tapering upward
  const puffs = 5;
  for (let i = 0; i < puffs; i++) {
    const t = i / (puffs - 1);
    const py = -h * (0.36 + t * 0.62);
    const rx = (5.2 - t * 2.2) * (0.85 + rand(seed + i * 3) * 0.3);
    const ry = 4.5 + rand(seed + i * 7) * 2.0;
    g.fillStyle = PURPLES[Math.floor(rand(seed + i * 11) * PURPLES.length)];
    g.beginPath();
    g.ellipse((rand(seed + i) - 0.5) * 2.2, py, rx, ry, 0, 0, Math.PI * 2);
    g.fill();
  }
  g.restore();
}

function paintTuft(g: CanvasRenderingContext2D, cx: number, cy: number, width: number, height: number, seed: number) {
  // Base sage mound
  for (let i = 0; i < 18; i++) {
    const ox = (rand(seed + i * 2.3) - 0.5) * width * 0.78;
    const tilt = (ox / width) * 1.1 + (rand(seed + i) - 0.5) * 0.25;
    g.save();
    g.translate(cx + ox, cy);
    g.rotate(tilt);
    g.fillStyle = FOLIAGE[i % FOLIAGE.length];
    g.fillRect(-2.5, -height * 0.44, 5, height * 0.46);
    g.restore();
  }
  // Radiating flower spikes
  for (let i = 0; i < 26; i++) {
    const frac = i / 25;
    const ox = (frac - 0.5) * width * 0.88 + (rand(seed + i * 5) - 0.5) * 6;
    const h = height * (0.72 + Math.sin(frac * Math.PI) * 0.26 + rand(seed + i * 9) * 0.14);
    const tilt = (frac - 0.5) * 0.78 + (rand(seed + i * 13) - 0.5) * 0.16;
    paintSpike(g, cx + ox, cy - height * 0.06, h, tilt, seed + i * 17);
  }
}

/** Atlas with one lavender bush mound, sage foliage stems, and a sweeping far field row band. */
function lavenderTexture(): THREE.DataTexture {
  const c = document.createElement('canvas');
  c.width = c.height = S;
  const g = c.getContext('2d', { willReadFrequently: true })!;
  const H = S / 2;
  // Distant continuous lavender row strip (bottom half of canvas => top V in GL)
  for (let i = 0; i < 26; i++) {
    paintTuft(g, 18 + (i / 25) * (S - 36), H * 0.96, 48 + rand(i) * 18, H * (0.58 + rand(i + 5) * 0.24), i * 31 + 3);
  }
  // Single close-up lavender bush (top-left => BUSH)
  paintTuft(g, S * 0.25, S * 0.95, S * 0.44, S * 0.42, 777);
  // Sage stem cluster (top-right => LEAVES)
  for (let i = 0; i < 22; i++) {
    const ox = (rand(i + 300) - 0.5) * S * 0.36;
    const h = S * (0.28 + rand(i + 320) * 0.16);
    g.save();
    g.translate(S * 0.75 + ox, S * 0.95);
    g.rotate((ox / (S * 0.22)) * 0.5 + (rand(i + 350) - 0.5) * 0.2);
    g.fillStyle = FOLIAGE[i % FOLIAGE.length];
    g.fillRect(-3.5, -h, 7, h);
    g.restore();
  }
  return alphaTexture(g, S, [110, 82, 168]);
}

function card(w: number, h: number, x: number, y: number, z: number, yaw: number, tilt: number, uv: Uv, shade = 1): THREE.BufferGeometry {
  const g = new THREE.PlaneGeometry(w, h).rotateX(tilt).rotateY(yaw).translate(x, y, z).toNonIndexed();
  const at = g.getAttribute('uv');
  const nor = g.getAttribute('normal');
  for (let i = 0; i < at.count; i++) {
    at.setXY(i, uv[0] + at.getX(i) * (uv[2] - uv[0]), uv[1] + at.getY(i) * (uv[3] - uv[1]));
    nor.setXYZ(i, 0, 0.92, 0.39);
  }
  const uvs = at.clone();
  tinted(g, (_x, py) => new THREE.Color().setScalar(shade * (0.46 + 0.54 * THREE.MathUtils.smoothstep(py, 0, 0.8))));
  g.setAttribute('uv', uvs);
  return g;
}

function bush(): THREE.BufferGeometry {
  return merge([
    card(0.95, 0.78, 0, 0.38, 0, 0, 0, BUSH),
    card(0.92, 0.76, 0, 0.37, 0, Math.PI * 0.38, 0, BUSH, 0.92),
    card(0.84, 0.55, 0, 0.27, 0, Math.PI * 0.75, 0, LEAVES, 0.86),
  ]);
}

function patch(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  for (let r = 0; r < 3; r++) {
    const z = (r - 1) * 1.1;
    parts.push(card(3.4, 0.82, 0, 0.4, z, 0, 0, BAND, 0.9 + r * 0.04));
  }
  return merge(parts);
}

function bands(): THREE.BufferGeometry {
  return merge([-2.0, 0, 2.0].map((z, i) => card(6.2, 0.88, (rand(i + 5) - 0.5) * 0.8, 0.42, z, 0, 0, BAND)));
}

/** Parallel purple lavender rows swaying softly in the Provençal breeze. */
export function addLavender(ctx: DetailContext, plan: Stretch[]) {
  const { spline } = ctx;
  const L = spline.totalLengthM;
  const near: Placed[] = [];
  const mid: Placed[] = [];
  const far: Placed[] = [];
  let k = 0;

  const put = (list: Placed[], d: number, lat: number, size: number) => {
    k++;
    const abs = Math.abs(lat);
    if (d < 25 || d > L - 280 || abs > ctx.reach(d, lat) - 4) return;
    if (ctx.isWater?.(d, lat) || ctx.isTaken?.(d, lat)) return;
    const tall = size * (0.9 + rand(k) * 0.22);
    const shade = 0.86 + rand(k + 9) * 0.24;
    const color = new THREE.Color(shade * (0.95 + rand(k + 3) * 0.1), shade * 0.92, shade * (1.02 + rand(k + 5) * 0.08));
    list.push({
      distM: d,
      matrix: standAt(ctx, d, lat, Math.PI / 2 + (rand(k + 7) - 0.5) * 0.08, new THREE.Vector3(size, tall, size), -0.04),
      color,
    });
  };

  const field = (s: Stretch, side: number, fromLat: number, toLat: number) => {
    for (let d = s.fromM + 6; d < s.toM - 6; d += BANDS_GAP_M) {
      for (let lat = fromLat; lat < toLat; lat += BANDS_GAP_M) {
        put(far, d + (rand(k) - 0.5) * 1.4, side * (lat + (rand(k + 2) - 0.5) * 1.2), 1);
      }
    }
  };

  plan.forEach((s, si) => {
    for (const side of [-1, 1]) {
      if (s.kind !== 'hedges') {
        if ((s.kind === 'avenue' || s.kind === 'open') && side === (s.seed > 0.5 ? 1 : -1)) {
          field(s, side, s.kind === 'avenue' ? 17 : 40, s.kind === 'avenue' ? 60 : 68);
        }
        continue;
      }
      const isTrack = (d: number) => Math.sin(d * 0.045 + si + side) < -0.985;
      for (let row = 0; row < NEAR_ROWS; row++) {
        for (let d = s.fromM + 4; d < s.toM - 4; d += 0.9) {
          if (!isTrack(d)) put(near, d + (rand(k + 2) - 0.5) * 0.16, side * (NEAR_LAT + row * ROW_GAP_M), 1);
        }
      }
      for (let d = s.fromM + 5; d < s.toM - 5; d += PATCH_M) {
        for (let lat = NEAR_LAT + NEAR_ROWS * ROW_GAP_M + 1.2; lat < BANDS_FROM_M; lat += PATCH_M) {
          if (!isTrack(d)) put(mid, d, side * lat, 1);
        }
      }
      field(s, side, BANDS_FROM_M + 1, 62);
    }
  });

  const tex = lavenderTexture();
  ctx.track.texs.add(tex);
  const mat = new THREE.MeshStandardMaterial({ map: tex, vertexColors: true, alphaTest: 0.38, side: THREE.DoubleSide, roughness: 0.92 });
  animate(mat, ctx.time, 'float wdSway = sin(wdTime * 1.8 + wdPhase * 23.0) * transformed.y * 0.028; transformed.x += wdSway; transformed.z += wdSway * 0.5;', 'lavender');
  const sway = mat.onBeforeCompile;
  mat.onBeforeCompile = (shader, renderer) => {
    sway.call(mat, shader, renderer);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <normal_fragment_begin>', 'vec3 normal = normalize(vNormal);\nvec3 nonPerturbedNormal = normal;')
      .replace(
        '#include <alphatest_fragment>',
        `vec2 wdPx = vMapUv * ${S}.0;\nfloat wdMip = max(0.0, 0.5 * log2(max(dot(dFdx(wdPx), dFdx(wdPx)), dot(dFdy(wdPx), dFdy(wdPx)))));\ndiffuseColor.a *= 1.0 + wdMip * 0.25;\n#include <alphatest_fragment>`
      );
  };
  placeChunked(ctx, bush(), mat, near);
  placeChunked(ctx, patch(), mat, mid);
  placeChunked(ctx, bands(), mat, far);
}
