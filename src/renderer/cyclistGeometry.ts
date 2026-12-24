import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { DetailLevel } from './riderAssets';

type RGB = readonly [number, number, number];
const WHITE: RGB = [1, 1, 1];
const BLACK: RGB = [0.03, 0.03, 0.034];
const STEEL: RGB = [0.42, 0.43, 0.46];
const DARK_STEEL: RGB = [0.12, 0.12, 0.13];

const v3 = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
const merge = (parts: THREE.BufferGeometry[]) => mergeGeometries(parts, false)!;

/** Strips a part to position, normal and colour so parts of different origin share one draw call. */
function part(geo: THREE.BufferGeometry, tint: RGB = WHITE): THREE.BufferGeometry {
  const g = geo.index ? geo.toNonIndexed() : geo;
  g.deleteAttribute('uv');
  const n = g.getAttribute('position').count;
  const c = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) c.set(tint, i * 3);
  g.setAttribute('color', new THREE.BufferAttribute(c, 3));
  return g;
}

function tube(a: THREE.Vector3, b: THREE.Vector3, ra: number, rb: number, segs: number, tint?: RGB, flat = 1) {
  const dir = new THREE.Vector3().subVectors(b, a);
  const g = new THREE.CylinderGeometry(rb, ra, dir.length(), segs);
  g.scale(flat, 1, 1);
  g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(v3(0, 1, 0), dir.clone().normalize()));
  g.translate((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2);
  return part(g, tint);
}

/** A disc on an axle that runs sideways. */
function disc(at: THREE.Vector3, r: number, width: number, segs: number, tint: RGB) {
  const g = new THREE.CylinderGeometry(r, r, width, segs);
  g.rotateZ(Math.PI / 2);
  g.translate(at.x, at.y, at.z);
  return part(g, tint);
}

/** A toothed ring, or any ring with a flat face. */
function ring(at: THREE.Vector3, inner: number, outer: number, width: number, teeth: number, tint: RGB) {
  const shape = new THREE.Shape();
  const steps = teeth > 0 ? teeth * 2 : 40;
  for (let i = 0; i <= steps; i++) {
    const a = (i / steps) * Math.PI * 2;
    const r = outer - (teeth > 0 && i % 2 ? 0.0032 : 0);
    if (i === 0) shape.moveTo(Math.cos(a) * r, Math.sin(a) * r);
    else shape.lineTo(Math.cos(a) * r, Math.sin(a) * r);
  }
  const hole = new THREE.Path();
  hole.absarc(0, 0, inner, 0, Math.PI * 2, true);
  shape.holes.push(hole);
  const g = new THREE.ExtrudeGeometry(shape, { depth: width, bevelEnabled: false, curveSegments: 24 });
  g.translate(0, 0, -width / 2);
  g.rotateY(Math.PI / 2);
  g.translate(at.x, at.y, at.z);
  return part(g, tint);
}

export const WHEEL_R = 0.34;
export const CRANK = v3(0, 0.275, 0.085);
const REAR = v3(0, WHEEL_R, 0.5);
const TYRE = 0.0135;

const SIDES: Record<DetailLevel, number> = { near: 72, mid: 36, far: 20 };

function buildWheel(rimDepth: number, level: DetailLevel, isRear: boolean) {
  const seg = SIDES[level];
  const bead = WHEEL_R - 0.0265; // where the tyre meets the rim
  const inner = bead - rimDepth;
  const profile: [number, number][] = [];
  const colors: RGB[] = [];
  const add = (r: number, y: number, c: RGB) => {
    profile.push([r, y]);
    colors.push(c);
  };
  const RUBBER: RGB = [0.022, 0.022, 0.024];
  const WALL: RGB = [0.05, 0.048, 0.046];
  const RIM: RGB = [0.028, 0.029, 0.033];
  const TRACK: RGB = [0.075, 0.077, 0.085];
  const arc = level === 'near' ? 9 : level === 'mid' ? 5 : 3;
  // Half a cross-section, then the other half mirrored
  const half: [number, number, RGB][] = [];
  half.push([inner, 0.0012, RIM], [inner + rimDepth * 0.12, 0.0068, RIM], [inner + rimDepth * 0.5, 0.0128, RIM], [bead - 0.007, 0.0138, RIM], [bead - 0.0065, 0.0139, TRACK], [bead, 0.0132, TRACK]);
  for (let i = 0; i <= arc; i++) {
    const a = -0.75 + (i / arc) * (Math.PI / 2 + 0.75);
    half.push([WHEEL_R - TYRE + Math.sin(a) * TYRE, Math.cos(a) * TYRE, i / arc > 0.62 ? RUBBER : WALL]);
  }
  for (const [r, y, c] of half) add(r, y, c);
  for (const [r, y, c] of half.slice(0, -1).reverse()) add(r, -y, c);
  const lathe = new THREE.LatheGeometry(profile.map(([r, y]) => new THREE.Vector2(r, y)), seg);
  const count = lathe.getAttribute('position').count;
  const col = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) col.set(colors[i % profile.length], i * 3);
  lathe.setAttribute('color', new THREE.BufferAttribute(col, 3));
  lathe.rotateZ(Math.PI / 2);
  return { rim: lathe, spokes: buildSpokes(inner, level, isRear) };
}

function buildSpokes(rimInner: number, level: DetailLevel, isRear: boolean) {
  const isNear = level === 'near';
  const o = v3(0, 0, 0);
  const parts: THREE.BufferGeometry[] = [disc(o, 0.0125, 0.09, isNear ? 18 : 8, BLACK)];
  for (const x of [-0.03, 0.03]) parts.push(disc(v3(x, 0, 0), 0.024, 0.005, isNear ? 22 : 8, BLACK));
  // Brake rotor on the left
  if (level !== 'far') {
    parts.push(ring(v3(-0.041, 0, 0), 0.062, 0.08, 0.0018, 0, STEEL));
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      parts.push(tube(v3(-0.041, Math.cos(a) * 0.018, Math.sin(a) * 0.018), v3(-0.041, Math.cos(a + 0.5) * 0.065, Math.sin(a + 0.5) * 0.065), 0.0042, 0.0032, 4, BLACK));
    }
  }
  const n = isNear ? 24 : 16;
  for (let s = 0; s < n; s++) {
    const ang = (s / n) * Math.PI * 2;
    const side = s % 2 ? 0.029 : -0.029;
    const cross = (s % 4 < 2 ? 1 : -1) * 0.95;
    parts.push(tube(v3(side, Math.cos(ang + cross) * 0.022, Math.sin(ang + cross) * 0.022), v3(0, Math.cos(ang) * (rimInner + 0.004), Math.sin(ang) * (rimInner + 0.004)), 0.0011, 0.0011, isNear ? 4 : 3, [0.09, 0.09, 0.1], 0.7));
  }
  if (isRear && isNear) {
    [11, 12, 13, 15, 17, 19, 21, 24, 27, 30].forEach((t, i) => {
      parts.push(ring(v3(0.0485 - i * 0.0029, 0, 0), i === 9 ? 0.014 : 0.012, (t * 0.0127) / (2 * Math.PI) + 0.002, 0.0016, t, STEEL));
    });
  } else if (isRear) {
    const g = new THREE.CylinderGeometry(0.024, 0.062, 0.03, 12);
    g.rotateZ(-Math.PI / 2);
    g.translate(0.036, 0, 0);
    parts.push(part(g, STEEL));
  }
  return merge(parts);
}

/** Chain and derailleurs, which stay with the frame. */
function buildDrivetrain() {
  const chainX = 0.043;
  const top = CRANK.clone().add(v3(chainX, 0.0985, 0.012));
  const low = CRANK.clone().add(v3(chainX, -0.0985, 0.0));
  const upper = v3(chainX, WHEEL_R + 0.037, REAR.z - 0.006);
  const guide = v3(chainX + 0.001, WHEEL_R - 0.066, REAR.z + 0.022);
  const tension = v3(chainX + 0.001, WHEEL_R - 0.142, REAR.z - 0.004);
  const link = (a: THREE.Vector3, b: THREE.Vector3) => tube(a, b, 0.0042, 0.0042, 4, DARK_STEEL, 0.6);
  return merge([
    link(top, upper),
    link(low, tension.clone().add(v3(0, -0.012, 0))),
    link(tension.clone().add(v3(0, 0.0, 0.011)), guide.clone().add(v3(0, 0, -0.011))),
    link(guide.clone().add(v3(0, 0.004, 0.011)), v3(chainX, WHEEL_R - 0.024, REAR.z + 0.03)),
    disc(guide, 0.0125, 0.006, 14, BLACK),
    disc(tension, 0.0135, 0.006, 14, BLACK),
    tube(guide.clone().add(v3(0.007, 0.008, 0)), tension.clone().add(v3(0.007, -0.008, 0)), 0.0095, 0.0095, 8, BLACK, 0.35),
    tube(guide.clone().add(v3(-0.007, 0.004, 0)), tension.clone().add(v3(-0.007, -0.004, 0)), 0.0075, 0.0075, 8, BLACK, 0.35),
    tube(v3(0.058, WHEEL_R - 0.018, REAR.z + 0.012), guide.clone().add(v3(0.014, 0.012, 0)), 0.0155, 0.0135, 10, BLACK, 0.8),
    // Front derailleur, axle ends
    tube(CRANK.clone().add(v3(0.036, 0.118, 0.01)), CRANK.clone().add(v3(0.036, 0.1, 0.06)), 0.0065, 0.0055, 6, BLACK, 0.7),
    tube(CRANK.clone().add(v3(0.014, 0.13, 0.036)), CRANK.clone().add(v3(0.04, 0.118, 0.026)), 0.0095, 0.0085, 8, BLACK),
    disc(v3(0, WHEEL_R, REAR.z), 0.0072, 0.142, 10, BLACK),
    disc(v3(0, WHEEL_R, -0.5), 0.0072, 0.124, 10, BLACK),
    // Head unit
    part(new THREE.BoxGeometry(0.05, 0.013, 0.074).translate(0, 0.882, -0.535), BLACK),
    part(new THREE.BoxGeometry(0.041, 0.002, 0.057).translate(0, 0.8895, -0.538), [0.16, 0.22, 0.2]),
  ]);
}

function buildCranks(isNear: boolean) {
  const o = v3(0, 0, 0);
  const parts: THREE.BufferGeometry[] = [disc(o, 0.0125, 0.128, 14, BLACK)];
  for (const x of [-1, 1]) {
    const a = v3(x * 0.064, 0, 0);
    const b = v3(x * 0.077, -x * 0.17, 0);
    parts.push(tube(a, b, 0.0155, 0.0115, 10, BLACK, 0.55), disc(a, 0.0165, 0.014, 14, BLACK), disc(b, 0.012, 0.014, 12, BLACK));
    // Clipless pedal
    parts.push(
      disc(v3(x * 0.1, -x * 0.17, 0), 0.0065, 0.05, 8, STEEL),
      part(new THREE.BoxGeometry(0.05, 0.011, 0.062).translate(x * 0.113, -x * 0.17, 0.0), BLACK),
      part(new THREE.BoxGeometry(0.036, 0.006, 0.016).translate(x * 0.113, -x * 0.17 + 0.006, 0.036), DARK_STEEL)
    );
  }
  if (isNear) {
    parts.push(ring(v3(0.0455, 0, 0), 0.084, 0.1035, 0.003, 52, DARK_STEEL), ring(v3(0.037, 0, 0), 0.062, 0.0735, 0.003, 36, DARK_STEEL));
    for (let i = 0; i < 4; i++) {
      const a = Math.PI + (i - 1.5) * 1.35;
      parts.push(tube(v3(0.049, 0, 0), v3(0.046, Math.cos(a) * 0.09, Math.sin(a) * 0.09), 0.0135, 0.0085, 6, BLACK, 0.4));
    }
  } else {
    parts.push(ring(v3(0.0455, 0, 0), 0.07, 0.1, 0.004, 0, DARK_STEEL));
  }
  return merge(parts);
}

/** One wide lens around the face, slightly bulged. Head space. */
function buildLens() {
  const nx = 24;
  const ny = 6;
  const pos: number[] = [];
  const index: number[] = [];
  for (let j = 0; j <= ny; j++) {
    for (let i = 0; i <= nx; i++) {
      const u = (i / nx) * 2 - 1;
      const t = j / ny;
      const a = u * 1.16;
      const ax = Math.abs(u);
      const top = 0.0215 - ax ** 3 * 0.008;
      const nose = Math.exp(-((u / 0.13) ** 2)) * 0.0155;
      const bottom = -0.0285 + nose + ax ** 4 * 0.022;
      const y = bottom + (top - bottom) * t;
      const bulge = Math.sin(t * Math.PI) * 0.0025;
      pos.push(Math.sin(a) * (0.082 + bulge), y, -0.0265 - Math.cos(a) * (0.0835 + bulge) - (1 - t) * 0.0015);
    }
  }
  for (let j = 0; j < ny; j++)
    for (let i = 0; i < nx; i++) {
      const a = j * (nx + 1) + i;
      index.push(a, a + nx + 1, a + 1, a + 1, a + nx + 1, a + nx + 2);
    }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(index);
  g.computeVertexNormals();
  return g;
}

const RIM_DEPTHS = { shallow: 0.026, mid: 0.045, deep: 0.066 } as const;
export type RimKey = keyof typeof RIM_DEPTHS;
type Wheel = ReturnType<typeof buildWheel>;

const wheelCache = new Map<string, Wheel>();
export function wheelGeometry(rim: RimKey, level: DetailLevel, isRear: boolean): Wheel {
  const key = `${rim}-${level}-${isRear}`;
  let w = wheelCache.get(key);
  if (!w) wheelCache.set(key, (w = buildWheel(RIM_DEPTHS[rim], level, isRear)));
  return w;
}

export const drivetrainGeometry = buildDrivetrain();
export const crankGeometry = { near: buildCranks(true), mid: buildCranks(false), far: buildCranks(false) };
export const lensGeometry = buildLens();
