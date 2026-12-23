import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

/** One cross-section of a lofted body part. `back` is +Z, `front` is -Z. */
interface LoftRing {
  y: number;
  rx: number;
  front: number;
  back?: number;
  z?: number;
}

type RGB = readonly [number, number, number];
const WHITE: RGB = [1, 1, 1];
/** Vertex tint that turns any team colour into near-black carbon, so one material covers both. */
const CARBON: RGB = [0.025, 0.026, 0.03];

const smooth = (a: number, b: number, c: number, d: number, t: number) =>
  0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t * t * t);

/**
 * Skins a closed smooth surface over elliptical rings (bottom to top). The seam runs down the front,
 * so u = 0.5 is the middle of the back and prints read correctly from behind.
 */
function loft(rings: LoftRing[], around: number, stepsPerRing: number, tint?: (y: number) => RGB): THREE.BufferGeometry {
  const at = (i: number) => rings[Math.max(0, Math.min(rings.length - 1, i))];
  const rows: Required<LoftRing>[] = [];
  for (let i = 0; i < rings.length - 1; i++) {
    const [p, a, b, n] = [at(i - 1), at(i), at(i + 1), at(i + 2)];
    const last = i === rings.length - 2;
    for (let s = 0; s < stepsPerRing + (last ? 1 : 0); s++) {
      const t = s / stepsPerRing;
      const mix = (f: (r: LoftRing) => number) => smooth(f(p), f(a), f(b), f(n), t);
      rows.push({
        y: a.y + (b.y - a.y) * t,
        rx: Math.max(0.0005, mix((r) => r.rx)),
        front: Math.max(0.0005, mix((r) => r.front)),
        back: Math.max(0.0005, mix((r) => r.back ?? r.front)),
        z: mix((r) => r.z ?? 0),
      });
    }
  }
  const y0 = rows[0].y;
  const y1 = rows[rows.length - 1].y;
  const pos: number[] = [];
  const uv: number[] = [];
  const col: number[] = [];
  const index: number[] = [];
  for (const r of rows) {
    const c = tint?.(r.y);
    for (let k = 0; k <= around; k++) {
      const phi = (k / around) * Math.PI * 2;
      const cz = Math.cos(phi);
      pos.push(-Math.sin(phi) * r.rx, r.y, r.z - cz * (cz > 0 ? r.front : r.back));
      uv.push(k / around, (r.y - y0) / (y1 - y0));
      if (c) col.push(c[0], c[1], c[2]);
    }
  }
  const w = around + 1;
  for (let j = 0; j < rows.length - 1; j++) {
    for (let k = 0; k < around; k++) {
      const a = j * w + k;
      index.push(a, a + w, a + 1, a + 1, a + w, a + w + 1);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  if (tint) g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setIndex(index);
  g.computeVertexNormals();
  // Weld shading across the seam
  const n = g.getAttribute('normal');
  for (let j = 0; j < rows.length; j++) {
    const a = j * w;
    const b = a + around;
    const v = new THREE.Vector3(n.getX(a) + n.getX(b), n.getY(a) + n.getY(b), n.getZ(a) + n.getZ(b)).normalize();
    n.setXYZ(a, v.x, v.y, v.z);
    n.setXYZ(b, v.x, v.y, v.z);
  }
  return g;
}

/** Strips a part to position/normal/colour so parts of different origin can share one draw call. */
function part(geo: THREE.BufferGeometry, tint: RGB = WHITE): THREE.BufferGeometry {
  const g = geo.index ? geo.toNonIndexed() : geo.clone();
  if (!g.getAttribute('normal')) g.computeVertexNormals();
  g.deleteAttribute('uv');
  if (!g.getAttribute('color')) {
    const n = g.getAttribute('position').count;
    const c = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) c.set(tint, i * 3);
    g.setAttribute('color', new THREE.BufferAttribute(c, 3));
  }
  return g;
}

const merge = (parts: THREE.BufferGeometry[]) => mergeGeometries(parts, false)!;
const v3 = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

/** Tapered tube; `flat` squeezes it sideways into an aero profile. */
function tube(a: THREE.Vector3, b: THREE.Vector3, ra: number, rb: number, segs: number, tint?: RGB, flat = 1) {
  const dir = new THREE.Vector3().subVectors(b, a);
  const g = new THREE.CylinderGeometry(rb, ra, dir.length(), segs);
  g.scale(flat, 1, 1);
  g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(v3(0, 1, 0), dir.clone().normalize()));
  g.translate((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2);
  return part(g, tint);
}

function bentTube(points: THREE.Vector3[], radius: number, steps: number, segs: number, tint?: RGB) {
  return part(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points), steps, radius, segs), tint);
}

function ball(p: THREE.Vector3, r: number, segs: number, tint?: RGB, scale = v3(1, 1, 1)) {
  const g = new THREE.SphereGeometry(r, segs, Math.max(4, Math.round(segs * 0.7)));
  g.scale(scale.x, scale.y, scale.z);
  g.translate(p.x, p.y, p.z);
  return part(g, tint);
}

const WHEEL_R = 0.34;

function buildWheel(rimDepth: number, hi: boolean) {
  const seg = hi ? 40 : 18;
  // Rim profile as a lathe: tyre crown, brake track, then the aero section narrowing to the spokes
  const inner = WHEEL_R - 0.024 - rimDepth;
  const profile = hi
    ? [
        [inner, 0], [inner + 0.004, 0.007], [WHEEL_R - 0.034, 0.0135], [WHEEL_R - 0.022, 0.013],
        [WHEEL_R - 0.018, 0.0145], [WHEEL_R - 0.006, 0.011], [WHEEL_R, 0],
        [WHEEL_R - 0.006, -0.011], [WHEEL_R - 0.018, -0.0145], [WHEEL_R - 0.022, -0.013],
        [WHEEL_R - 0.034, -0.0135], [inner + 0.004, -0.007], [inner, 0],
      ]
    : [[inner, 0], [WHEEL_R - 0.022, 0.014], [WHEEL_R, 0], [WHEEL_R - 0.022, -0.014], [inner, 0]];
  const g = new THREE.LatheGeometry(profile.map(([r, y]) => new THREE.Vector2(r, y)), seg);
  const p = g.getAttribute('position');
  const col = new Float32Array(p.count * 3);
  for (let i = 0; i < p.count; i++) {
    const r = Math.hypot(p.getX(i), p.getZ(i));
    // Matt rubber outside, glossier dark carbon inside
    const c = r > WHEEL_R - 0.02 ? 0.35 : r > WHEEL_R - 0.03 ? 1.9 : 1;
    col.fill(c, i * 3, i * 3 + 3);
  }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  g.rotateZ(Math.PI / 2);
  return { rim: g, spokes: buildSpokes(inner) };
}

function buildSpokes(rimInner: number) {
  const parts: THREE.BufferGeometry[] = [];
  const hub = new THREE.CylinderGeometry(0.017, 0.017, 0.085, 10);
  hub.rotateZ(Math.PI / 2);
  parts.push(part(hub, [0.35, 0.35, 0.38]));
  for (const x of [-0.028, 0.028]) {
    const flange = new THREE.CylinderGeometry(0.026, 0.026, 0.006, 12);
    flange.rotateZ(Math.PI / 2);
    flange.translate(x, 0, 0);
    parts.push(part(flange, [0.35, 0.35, 0.38]));
  }
  for (let s = 0; s < 20; s++) {
    const ang = (s / 20) * Math.PI * 2;
    const side = s % 2 ? 0.026 : -0.026;
    parts.push(
      tube(
        v3(side, Math.cos(ang + 0.35) * 0.022, Math.sin(ang + 0.35) * 0.022),
        v3(0, Math.cos(ang) * (rimInner + 0.004), Math.sin(ang) * (rimInner + 0.004)),
        0.0014, 0.0014, 3
      )
    );
  }
  return merge(parts);
}

/** Frame, fork, cockpit, saddle and drivetrain statics in one draw call. Team colour = vertex white. */
function buildBike(hi: boolean) {
  const s = hi ? 12 : 6;
  const bb = v3(0, 0.29, 0.02);
  const seatTop = v3(0, 0.8, 0.165);
  const headTop = v3(0, 0.81, -0.335);
  const headBot = v3(0, 0.655, -0.385);
  const saddle = v3(0, 0.925, 0.215);
  const bar = v3(0, 0.865, -0.44);
  const parts: THREE.BufferGeometry[] = [
    tube(bb, seatTop, 0.024, 0.02, s, WHITE, 0.72),
    tube(bb, v3(0, 0.685, -0.373), 0.033, 0.029, s, WHITE, 0.68),
    tube(v3(0, 0.775, 0.158), v3(0, 0.79, -0.335), 0.017, 0.022, s, WHITE, 0.85),
    tube(headBot, headTop, 0.029, 0.024, s),
    ball(bb, 0.036, s, WHITE, v3(1.05, 1, 1)),
    tube(seatTop, saddle, 0.0145, 0.0135, s, CARBON, 0.8),
    tube(headTop, v3(0, 0.845, -0.35), 0.02, 0.018, s, CARBON),
    tube(v3(0, 0.842, -0.345), bar, 0.019, 0.017, s, CARBON),
  ];
  for (const x of [-1, 1]) {
    // Stays drop to the axle; fork blades sweep forward
    parts.push(
      tube(v3(x * 0.022, 0.29, 0.05), v3(x * 0.058, WHEEL_R, 0.5), 0.0125, 0.009, s, CARBON),
      tube(v3(x * 0.012, 0.69, 0.145), v3(x * 0.056, WHEEL_R, 0.5), 0.0095, 0.0075, s),
      bentTube([v3(x * 0.016, 0.665, -0.385), v3(x * 0.042, 0.62, -0.402), v3(x * 0.05, 0.48, -0.452), v3(x * 0.05, WHEEL_R, -0.5)], 0.0125, hi ? 10 : 4, hi ? 8 : 5)
    );
    // Drop bar with hood and lever
    parts.push(
      bentTube(
        [
          v3(0, 0.865, -0.44), v3(x * 0.13, 0.866, -0.445), v3(x * 0.185, 0.866, -0.462), v3(x * 0.198, 0.862, -0.53),
          v3(x * 0.202, 0.815, -0.562), v3(x * 0.206, 0.755, -0.525), v3(x * 0.208, 0.742, -0.44),
        ],
        0.0135, hi ? 26 : 9, hi ? 8 : 5, CARBON
      ),
      ball(v3(x * 0.199, 0.888, -0.552), 0.022, hi ? 10 : 6, CARBON, v3(0.8, 1.25, 1.9)),
      tube(v3(x * 0.2, 0.885, -0.588), v3(x * 0.204, 0.785, -0.592), 0.007, 0.005, hi ? 6 : 4, CARBON)
    );
  }
  // Saddle: narrow nose, wide rear
  const sad = loft(
    [
      { y: -0.15, rx: 0.004, front: 0.004 },
      { y: -0.135, rx: 0.018, front: 0.012 },
      { y: -0.03, rx: 0.026, front: 0.013 },
      { y: 0.06, rx: 0.062, front: 0.016 },
      { y: 0.105, rx: 0.07, front: 0.018 },
      { y: 0.125, rx: 0.045, front: 0.01 },
      { y: 0.13, rx: 0.004, front: 0.003 },
    ],
    hi ? 14 : 8, hi ? 3 : 1
  );
  sad.rotateX(Math.PI / 2);
  sad.translate(0, 0.945, 0.21);
  parts.push(part(sad, CARBON));
  if (hi) {
    const ring = new THREE.TorusGeometry(0.095, 0.0055, 6, 34);
    ring.rotateY(Math.PI / 2);
    ring.translate(0.047, bb.y, bb.z);
    const spider = new THREE.CylinderGeometry(0.088, 0.088, 0.004, 26);
    spider.rotateZ(Math.PI / 2);
    spider.translate(0.047, bb.y, bb.z);
    const cassette = new THREE.CylinderGeometry(0.03, 0.054, 0.028, 18);
    cassette.rotateZ(-Math.PI / 2);
    cassette.translate(0.04, WHEEL_R, 0.5);
    const STEEL: RGB = [0.09, 0.09, 0.1];
    parts.push(
      part(ring, STEEL),
      part(spider, CARBON),
      part(cassette, STEEL),
      // Chain runs, derailleur cage and jockey wheels
      tube(v3(0.047, bb.y + 0.095, bb.z), v3(0.044, WHEEL_R + 0.042, 0.5), 0.0035, 0.0035, 4, STEEL),
      tube(v3(0.047, bb.y - 0.095, bb.z), v3(0.046, 0.2, 0.53), 0.0035, 0.0035, 4, STEEL),
      tube(v3(0.052, WHEEL_R - 0.02, 0.51), v3(0.05, 0.2, 0.53), 0.01, 0.007, 6, CARBON),
      // Bottles on the down and seat tubes, head unit out front
      tube(v3(0, 0.405, -0.058), v3(0, 0.545, -0.2), 0.034, 0.034, 14, [0.82, 0.84, 0.88]),
      tube(v3(0, 0.545, -0.2), v3(0, 0.572, -0.227), 0.03, 0.012, 12, CARBON),
      tube(v3(-0.024, 0.9, -0.5), v3(0.024, 0.9, -0.5), 0.02, 0.02, 4, CARBON)
    );
  }
  return merge(parts);
}

function buildCranks() {
  const parts: THREE.BufferGeometry[] = [];
  for (const x of [-1, 1]) {
    parts.push(
      tube(v3(x * 0.066, 0, 0), v3(x * 0.078, -x * 0.17, 0), 0.0135, 0.0095, 8, [0.12, 0.12, 0.14], 0.6),
      part(new THREE.BoxGeometry(0.07, 0.014, 0.06).translate(x * 0.112, -x * 0.17, 0), [0.2, 0.2, 0.22])
    );
  }
  return merge(parts);
}

/** Road helmet: rounded shell with a tapered tail and dark vent channels. */
function buildHelmet(hi: boolean) {
  const shell = new THREE.SphereGeometry(1, hi ? 26 : 12, hi ? 14 : 7, 0, Math.PI * 2, 0, Math.PI * 0.56);
  const shape = (x: number, y: number, z: number) => {
    const tail = Math.max(0, z);
    return v3(x * 0.107 * (1 - tail * 0.16), y * 0.118 * (1 - tail * 0.06), z * (z > 0 ? 0.168 : 0.142));
  };
  const p = shell.getAttribute('position');
  for (let i = 0; i < p.count; i++) {
    const q = shape(p.getX(i), p.getY(i), p.getZ(i));
    p.setXYZ(i, q.x, q.y, q.z);
  }
  shell.computeVertexNormals();
  const parts = [part(shell)];
  if (hi) {
    for (const lane of [-0.62, -0.32, 0, 0.32, 0.62]) {
      const front: THREE.Vector3[] = [];
      const rear: THREE.Vector3[] = [];
      for (let k = 0; k <= 5; k++) {
        const along = (pts: THREE.Vector3[], from: number, to: number) => {
          const a = from + ((to - from) * k) / 5;
          const w = Math.sqrt(1 - lane * lane);
          pts.push(shape(lane, Math.sin(a) * w, -Math.cos(a) * w).multiplyScalar(0.985));
        };
        along(front, 0.42, 1.25);
        along(rear, 1.6, 2.5);
      }
      parts.push(bentTube(front, 0.0085, 8, 5, CARBON), bentTube(rear, 0.0085, 8, 5, CARBON));
    }
  }
  const g = merge(parts);
  g.translate(0, 0.022, 0.012);
  return g;
}

const SKIN_SOCK: RGB = [1.15, 1.32, 1.5];

function buildRiderParts(hi: boolean) {
  const n = hi ? 18 : 9;
  const st = hi ? 3 : 1;
  // Local axes: +Y runs from the hips to the neck, +Z is the back
  const torso = loft(
    [
      { y: -0.07, rx: 0.03, front: 0.03, z: 0.0 },
      { y: -0.045, rx: 0.138, front: 0.1, back: 0.11, z: 0.0 },
      { y: 0.04, rx: 0.154, front: 0.1, back: 0.112, z: 0.004 },
      { y: 0.15, rx: 0.146, front: 0.098, back: 0.102, z: 0.018 },
      { y: 0.27, rx: 0.164, front: 0.108, back: 0.108, z: 0.024 },
      { y: 0.36, rx: 0.182, front: 0.105, back: 0.105, z: 0.018 },
      { y: 0.425, rx: 0.178, front: 0.082, back: 0.088, z: 0.004 },
      { y: 0.465, rx: 0.118, front: 0.062, back: 0.068, z: -0.012 },
      { y: 0.495, rx: 0.064, front: 0.055, back: 0.058, z: -0.022 },
      { y: 0.508, rx: 0.056, front: 0.05, back: 0.052, z: -0.024 },
      { y: 0.509, rx: 0.004, front: 0.004, z: -0.024 },
    ],
    hi ? 24 : 12, st
  );
  // Hips and glutes, in bike space
  const pelvis = merge([
    ball(v3(0, 0.02, -0.02), 0.125, n, WHITE, v3(1.14, 0.9, 1.0)),
    ball(v3(-0.062, -0.018, 0.022), 0.083, n, WHITE, v3(1.02, 1.05, 1.05)),
    ball(v3(0.062, -0.018, 0.022), 0.083, n, WHITE, v3(1.02, 1.05, 1.05)),
  ]);
  // Limbs run along +Y from the upper joint; -Z of the limb faces backwards on the legs
  const thigh = loft(
    [
      { y: -0.235, rx: 0.03, front: 0.03 },
      { y: -0.2, rx: 0.076, front: 0.082 },
      { y: -0.1, rx: 0.081, front: 0.092, back: 0.084 },
      { y: 0.02, rx: 0.073, front: 0.078, back: 0.08 },
      { y: 0.115, rx: 0.059, front: 0.058, back: 0.064 },
      { y: 0.13, rx: 0.0595, front: 0.0585, back: 0.0645 },
      { y: 0.132, rx: 0.05, front: 0.05, back: 0.055 },
    ],
    n, st
  );
  const knee = loft(
    [
      { y: 0.11, rx: 0.052, front: 0.052, back: 0.057 },
      { y: 0.165, rx: 0.05, front: 0.049, back: 0.055 },
      { y: 0.205, rx: 0.05, front: 0.048, back: 0.055 },
      { y: 0.24, rx: 0.034, front: 0.034, back: 0.038 },
      { y: 0.252, rx: 0.004, front: 0.004 },
    ],
    n, hi ? 2 : 1, () => WHITE
  );
  const shin = loft(
    [
      { y: -0.24, rx: 0.02, front: 0.02 },
      { y: -0.2, rx: 0.049, front: 0.052, back: 0.048 },
      { y: -0.12, rx: 0.053, front: 0.066, back: 0.044 },
      { y: -0.05, rx: 0.049, front: 0.06, back: 0.04 },
      { y: 0.045, rx: 0.034, front: 0.038, back: 0.032 },
      { y: 0.055, rx: 0.0365, front: 0.0405, back: 0.0345 },
      { y: 0.15, rx: 0.03, front: 0.034, back: 0.029 },
      { y: 0.21, rx: 0.032, front: 0.036, back: 0.03 },
      { y: 0.225, rx: 0.01, front: 0.01 },
    ],
    n, st, (y) => (y > 0.05 ? SKIN_SOCK : WHITE)
  );
  const upperArm = loft(
    [
      { y: -0.19, rx: 0.018, front: 0.018 },
      { y: -0.165, rx: 0.056, front: 0.056 },
      { y: -0.1, rx: 0.056, front: 0.057 },
      { y: 0.0, rx: 0.045, front: 0.048 },
      { y: 0.1, rx: 0.041, front: 0.042 },
      { y: 0.155, rx: 0.036, front: 0.036 },
      { y: 0.18, rx: 0.01, front: 0.01 },
    ],
    n, st
  );
  // Sleeves sample the plain upper part of the jersey print and end on its trim line
  const sleeveUv = upperArm.getAttribute('uv');
  for (let i = 0; i < sleeveUv.count; i++) sleeveUv.setXY(i, 0.42 + sleeveUv.getX(i) * 0.16, 0.9 - sleeveUv.getY(i) * 0.44);
  const foreArm = merge([
    part(
      loft(
        [
          { y: -0.165, rx: 0.015, front: 0.015 },
          { y: -0.14, rx: 0.036, front: 0.036 },
          { y: -0.06, rx: 0.039, front: 0.037 },
          { y: 0.04, rx: 0.029, front: 0.027 },
          { y: 0.1, rx: 0.026, front: 0.022 },
          { y: 0.115, rx: 0.028, front: 0.025 },
          { y: 0.13, rx: 0.02, front: 0.018 },
        ],
        n, st, (y) => (y > 0.105 ? CARBON : WHITE)
      )
    ),
    ball(v3(0, 0.155, 0), 0.036, hi ? 12 : 6, CARBON, v3(0.8, 1.3, 0.95)),
  ]);
  const head = merge([
    ball(v3(0, 0, 0), 0.098, n, WHITE, v3(0.9, 1.08, 1.0)),
    ball(v3(0, -0.055, -0.03), 0.064, n, WHITE, v3(0.95, 1.0, 1.05)), // jaw
    ball(v3(0, -0.018, -0.1), 0.014, 6, WHITE, v3(0.8, 1.3, 1)), // nose
    tube(v3(0, -0.15, 0.1), v3(0, -0.02, 0.014), 0.06, 0.053, n), // neck
  ]);
  const lens = new THREE.SphereGeometry(0.1, hi ? 18 : 8, 6, Math.PI * 1.08, Math.PI * 0.84, Math.PI * 0.4, Math.PI * 0.2);
  lens.scale(0.98, 1.0, 1.06);
  lens.translate(0, 0.006, -0.006);
  // Shoe: rounded toe, narrow heel, carbon sole. Toe points to -Z, origin at the ankle
  const upper = loft(
    [
      { y: -0.105, rx: 0.006, front: 0.006 },
      { y: -0.09, rx: 0.034, front: 0.02, back: 0.02 },
      { y: -0.03, rx: 0.042, front: 0.03, back: 0.026 },
      { y: 0.05, rx: 0.034, front: 0.046, back: 0.026 },
      { y: 0.11, rx: 0.032, front: 0.05, back: 0.026 },
      { y: 0.14, rx: 0.026, front: 0.036, back: 0.022 },
      { y: 0.15, rx: 0.005, front: 0.006 },
    ],
    hi ? 14 : 8, hi ? 2 : 1
  );
  upper.rotateX(Math.PI / 2);
  const sole = upper.clone();
  sole.scale(1.03, 0.35, 1.02);
  sole.translate(0, -0.019, 0);
  const shoe = merge([part(upper), part(sole, CARBON)]);
  shoe.translate(0, -0.03, -0.045);
  return { torso, pelvis, thigh, knee, shin, upperArm, foreArm, head, lens, shoe, helmet: buildHelmet(hi) };
}

function buildLevel(hi: boolean) {
  return {
    ...buildRiderParts(hi),
    bike: buildBike(hi),
    wheelShallow: buildWheel(0.02, hi),
    wheelMid: buildWheel(0.042, hi),
    wheelDeep: buildWheel(0.066, hi),
  };
}

export type RiderGeometryLevel = ReturnType<typeof buildLevel>;

/** `near` is what the camera rides behind; `far` is a light stand-in for riders down the road. */
export const riderGeometry = {
  near: buildLevel(true),
  far: buildLevel(false),
  cranks: buildCranks(),
};
