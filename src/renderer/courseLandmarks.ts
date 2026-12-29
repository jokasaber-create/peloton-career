import * as THREE from 'three';
import { landRand as rand } from '../engine/landscape';
import type { HouseLook } from './houses';
import { block } from './landscapeExtras';
import { animate, DetailContext, farmAnimal, merge, Placed, placeChunked, standAt, standOnSlope, tinted } from './worldDetails';

const DARK = '#38352f';
const GLASS = '#33434f';

const box = (w: number, h: number, d: number, x: number, y: number, z: number, c: string) => tinted(new THREE.BoxGeometry(w, h, d).translate(x, y, z), c);
const tubeAt = (top: number, foot: number, h: number, x: number, y: number, z: number, c: string, sides = 12) => tinted(new THREE.CylinderGeometry(top, foot, h, sides).translate(x, y + h / 2, z), c);
/** A straight bar between two points. */
function bar(a: THREE.Vector3Tuple, b: THREE.Vector3Tuple, thick: number, c: string): THREE.BufferGeometry {
  const [from, to] = [new THREE.Vector3(...a), new THREE.Vector3(...b)];
  const len = from.distanceTo(to);
  const g = new THREE.BoxGeometry(thick, len, thick);
  g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), to.clone().sub(from).normalize()));
  return tinted(g.translate((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2), c);
}

const HUB_Y = 14.6;

/** The mill without its sails; they turn, so they are drawn apart. */
export function buildWindmill(look: HouseLook): THREE.BufferGeometry {
  const wall = look.walls[0];
  const parts = [tubeAt(3.9, 4.5, 6.5, 0, -2, 0, wall, 10), tubeAt(2.5, 3.8, 9, 0, 4.5, 0, wall, 10), tubeAt(5.4, 5.4, 0.25, 0, 4.4, 0, '#7a6347', 10)];
  for (let i = 0; i < 10; i++) {
    const a = i * 0.628;
    parts.push(box(0.12, 1.1, 0.12, Math.cos(a) * 5.2, 5.1, Math.sin(a) * 5.2, '#f1ede2'));
  }
  parts.push(tinted(new THREE.SphereGeometry(2.9, 10, 5, 0, Math.PI * 2, 0, Math.PI / 2).scale(1, 0.95, 1.15).translate(0, 13.3, 0), '#4b4238'), box(0.6, 0.6, 2.6, 0, HUB_Y, 3.3, DARK));
  for (const y of [7.4, 10.6]) parts.push(box(0.9, 1.3, 7.2 - (y - 7) * 0.32, 0, y, 0, GLASS));
  parts.push(box(1.5, 2.6, 8.8, 0, 1.2, 0, '#3f6048'));
  return merge(parts);
}

function buildSails(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  for (let i = 0; i < 4; i++) {
    const arm = [box(0.3, 10.6, 0.3, 0, 5.3, 0, '#5a4433'), box(1.9, 8.4, 0.08, 0.95, 6.1, 0, '#efe6d2')];
    for (let r = 0; r < 6; r++) arm.push(box(2, 0.13, 0.2, 0.95, 2.1 + r * 1.6, 0, '#7a6047'));
    parts.push(...arm.map((g) => g.rotateZ((i * Math.PI) / 2 + 0.35)));
  }
  return merge(parts).translate(0, HUB_Y, 4.6);
}

export function addSails(ctx: DetailContext, at: Placed) {
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, side: THREE.DoubleSide });
  animate(mat, ctx.time, `float wdTurn = wdTime * 0.7 + wdPhase * 6.28; vec2 wdArm = transformed.xy - vec2(0.0, ${HUB_Y.toFixed(1)}); transformed.xy = vec2(wdArm.x * cos(wdTurn) - wdArm.y * sin(wdTurn), wdArm.x * sin(wdTurn) + wdArm.y * cos(wdTurn)) + vec2(0.0, ${HUB_Y.toFixed(1)});`, 'mill-sails');
  placeChunked(ctx, buildSails(), mat, [at]);
}

/** A long house with round towers at its corners, its front towards +Z. */
export function buildChateau(): THREE.BufferGeometry {
  const [wall, slate, trim] = ['#e9dfc6', '#4a5564', '#f7f1e2'];
  const parts = [...block(30, 9, 11, 0, 0, 0, wall, slate, 0.5, 0), ...block(9, 11.5, 13, 0, 0, 0.6, wall, slate, 0.55, 0), box(30.4, 0.4, 11.4, 0, 4.7, 0, trim), box(30.4, 0.4, 11.4, 0, 9, 0, trim)];
  for (const x of [-15, 15]) {
    parts.push(tubeAt(3, 3.2, 16, x, -4, 4.4, wall, 14), tubeAt(3.3, 3.3, 0.4, x, 11.8, 4.4, trim, 14), tinted(new THREE.ConeGeometry(3.6, 6.8, 14).translate(x, 15.6, 4.4), slate));
    for (const y of [3, 7.6]) parts.push(box(0.9, 1.9, 6.6, x, y, 4.4, GLASS));
  }
  for (let i = -5; i <= 5; i++) if (Math.abs(i) > 1) for (const y of [2.4, 7]) parts.push(box(1.7, 2.7, 0.3, i * 2.5, y, 5.5, trim), box(1.2, 2.2, 0.36, i * 2.5, y, 5.54, GLASS));
  for (const x of [-9, 9]) parts.push(box(1.2, 5, 1.2, x, 13, -1, '#b0624a'));
  parts.push(box(2.6, 3.8, 0.4, 0, 1.9, 7.2, '#5c4030'), box(15, 0.7, 4, 0, -0.1, 8.6, '#cfc4a8'));
  for (const x of [-7, 7]) for (const z of [13, 19]) parts.push(tinted(new THREE.ConeGeometry(1.2, 3.6, 8).translate(x, 1.7, z), '#3d5a34'));
  return merge(parts);
}

/** An iron tower on four splayed legs, high above the roofs. */
export function buildIronTower(): THREE.BufferGeometry {
  const iron = '#77604c';
  const half = (y: number) => 1.1 + 15 * Math.pow(1 - y / 100, 2.6);
  const parts: THREE.BufferGeometry[] = [];
  const levels = [0, 9, 19, 30, 42, 55, 70, 86, 100];
  for (let i = 0; i + 1 < levels.length; i++) {
    const [y0, y1] = [levels[i], levels[i + 1]];
    const [a, b] = [half(y0), half(y1)];
    const thick = i < 3 ? 2.2 - i * 0.4 : 1;
    for (const [sx, sz] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) parts.push(bar([sx * a, y0, sz * a], [sx * b, y1, sz * b], thick, iron));
    // Bracing on each face; the foot stays open under its arches
    if (i > 1) {
      for (const s of [1, -1]) {
        parts.push(bar([-a, y0, s * a], [b, y1, s * b], 0.45, iron), bar([a, y0, s * a], [-b, y1, s * b], 0.45, iron));
        parts.push(bar([s * a, y0, -a], [s * b, y1, b], 0.45, iron), bar([s * a, y0, a], [s * b, y1, -b], 0.45, iron));
      }
    }
  }
  for (const s of [1, -1]) {
    for (const side of [0, 1]) {
      const arch = new THREE.TorusGeometry(half(6) - 1, 0.7, 5, 12, Math.PI).translate(0, 5, s * half(10)).rotateY((side * Math.PI) / 2);
      parts.push(tinted(arch, iron));
    }
  }
  for (const [y, h] of [[19, 2.4], [42, 1.8], [94, 2]]) parts.push(box(half(y) * 2 + 2.4, h, half(y) * 2 + 2.4, 0, y, 0, '#8a725b'));
  parts.push(tubeAt(0.15, 0.5, 14, 0, 100, 0, iron, 6));
  return merge(parts);
}

/** A great church with a gilded dome. */
export function buildDome(): THREE.BufferGeometry {
  const [stone, trim, gold] = ['#ddd2b8', '#efe7d2', '#c9a23c'];
  const parts = [box(24, 24, 24, 0, 8, 0, stone), box(25, 1, 25, 0, 20, 0, trim), box(12, 28, 27, 0, 8, 0, stone), tubeAt(8, 8, 11, 0, 20, 0, stone, 20), tubeAt(8.6, 8.6, 0.9, 0, 31, 0, trim, 20)];
  parts.push(tinted(new THREE.SphereGeometry(8, 20, 9, 0, Math.PI * 2, 0, Math.PI / 2).scale(1, 1.25, 1).translate(0, 31.6, 0), gold), tubeAt(1.5, 1.7, 3.6, 0, 41, 0, trim, 10), tubeAt(0.05, 1.5, 6, 0, 44.6, 0, gold, 8));
  for (let i = 0; i < 14; i++) {
    const a = (i / 14) * Math.PI * 2;
    parts.push(tubeAt(0.5, 0.5, 9, Math.cos(a) * 8.2, 21.4, Math.sin(a) * 8.2, trim, 6));
  }
  for (const x of [-9, 9]) for (const y of [5, 14]) parts.push(box(2.4, 5, 24.4, x, y, 0, GLASS));
  for (const x of [-4.5, -1.5, 1.5, 4.5]) parts.push(tubeAt(0.6, 0.6, 14, x, 0, 13.8, trim, 8));
  return merge(parts);
}

/** Low bastions on a rock over the town. */
export function buildFort(): THREE.BufferGeometry {
  const [stone, trim] = ['#8d877b', '#aaa396'];
  const rock = new THREE.CylinderGeometry(22, 34, 26, 26, 5).translate(0, 5, 0);
  const p = rock.getAttribute('position');
  for (let i = 0; i < p.count; i++) {
    const a = Math.atan2(p.getZ(i), p.getX(i));
    const k = 1 + Math.sin(a * 7 + p.getY(i) * 0.3) * 0.06 + Math.sin(a * 13 - p.getY(i) * 0.6) * 0.04;
    p.setXYZ(i, p.getX(i) * k * 1.35, p.getY(i), p.getZ(i) * k);
  }
  const land = rock.toNonIndexed();
  land.computeVertexNormals();
  const parts = [tinted(land, (x, y, z) => new THREE.Color(Math.sin(x * 0.4 + y * 0.7) + Math.sin(z * 0.5) > 0.5 ? '#66774a' : '#817d74').multiplyScalar(0.85 + rand(Math.round(x + z)) * 0.2))];
  parts.push(box(48, 9, 28, 0, 21, 0, stone), box(49, 0.7, 29, 0, 24.4, 0, trim));
  for (const x of [-23, 23]) for (const z of [-13, 13]) parts.push(tinted(new THREE.CylinderGeometry(6, 7, 11, 5).rotateY(0.6).translate(x, 21.5, z), stone), tinted(new THREE.CylinderGeometry(6.4, 6.4, 0.7, 5).rotateY(0.6).translate(x, 26, z), trim));
  for (let i = -3; i <= 3; i++) parts.push(box(1.6, 1.6, 28.5, i * 5.4, 21.5, 0, DARK));
  parts.push(...block(30, 6, 8, 0, 25.5, -4, '#d8cfba', '#454b55', 0.55, 0), tubeAt(0.12, 0.16, 13, 9, 25, 10, '#e5e7eb', 6), box(4.6, 2.8, 0.1, 11.4, 36, 10, '#c0392b'));
  return merge(parts);
}

/** Table rocks: upright walls in level bands, flat on top, with a slope of scree at the foot. Red in dry country and grey elsewhere. */
export function buildRocks(_look: HouseLook, isRed: boolean): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const bands = (isRed ? ['#a34a2c', '#c4693f', '#8f3f27', '#d28a5a', '#b2562f'] : ['#6b6861', '#827e74', '#5d5b55', '#959083', '#77736a']).map((c) => new THREE.Color(c));
  const scree = new THREE.Color(isRed ? '#94613c' : '#6f6d60');
  // Middle x and z, half length, half depth, height
  const tables = [[-14, -4, 21, 12, 36], [16, -7, 15, 11, 27], [31, 3, 8, 7, 16], [-33, 5, 7, 6, 14]];
  // Height as a share of the rock, and how far out the wall stands there: scree, wall, ledge, wall, cap.
  // The lowest ring goes deep into the ground, which may fall away under the edge
  const profile = [[-1, 1.62], [0, 1.4], [0.24, 1.14], [0.26, 1.06], [0.46, 1.01], [0.6, 0.98], [0.61, 0.88], [0.78, 0.85], [0.92, 0.82], [0.93, 0.87], [1, 0.85], [1.001, 0]];
  const SIDES = 34;
  tables.forEach(([x, z, long, deep, h], t) => {
    const g = new THREE.CylinderGeometry(1, 1, 1, SIDES, profile.length - 1, true);
    const p = g.getAttribute('position');
    for (let i = 0; i < p.count; i++) {
      const row = profile.length - 1 - Math.floor(i / (SIDES + 1));
      const side = (i % (SIDES + 1)) % SIDES;
      const [up, out] = profile[row];
      const a = (side / SIDES) * Math.PI * 2;
      // Square shoulders with clefts and buttresses that run from top to foot
      const square = 1 / Math.pow(Math.pow(Math.abs(Math.cos(a)), 3.2) + Math.pow(Math.abs(Math.sin(a)), 3.2), 1 / 3.2);
      const cleft = rand(side * 3 + t * 41) < 0.24 ? 0.8 : 0.94 + rand(side + t * 17) * 0.14;
      const k = out * square * (up < 0.1 ? 0.97 : cleft) * (1 + (rand(side * 7 + row * 13 + t) - 0.5) * 0.05);
      const rim = up >= 0.6 ? (rand(Math.floor(side / 4) + t * 9) - 0.5) * 0.09 : 0;
      p.setXYZ(i, x + Math.cos(a) * long * k, up < 0 ? -26 : (up + rim) * h, z - Math.sin(a) * deep * k);
    }
    const land = g.toNonIndexed();
    land.computeVertexNormals();
    parts.push(tinted(land, (px, y, pz) => {
      const u = y / h;
      if (u < 0.2) return scree.clone().multiplyScalar(0.88 + rand(Math.round(px * 2 + pz * 3)) * 0.2);
      return bands[Math.floor(u * 11 + t) % bands.length].clone().multiplyScalar(0.93 + rand(Math.round(px + pz * 2)) * 0.14);
    }));
  });
  return merge(parts);
}

/** Winding tower of a coal mine with its brick engine house. */
export function buildPitHead(): THREE.BufferGeometry {
  const steel = '#4a3f3a';
  const parts: THREE.BufferGeometry[] = [];
  for (const x of [-2.6, 2.6]) {
    parts.push(bar([x * 1.5, -2, 3], [x, 24, 0], 0.8, steel), bar([x * 1.5, -2, -3], [x, 24, 0], 0.8, steel), bar([x * 1.8, -2, -17], [x, 24, 0], 0.8, steel));
    for (let i = 0; i < 4; i++) parts.push(bar([-2.6 - i * 0.2, 20 - i * 5, x * 0.4], [2.6 + i * 0.2, 15 - i * 5, x * 0.4], 0.35, steel));
  }
  for (const x of [-1.3, 1.3]) {
    parts.push(tinted(new THREE.TorusGeometry(2.9, 0.26, 6, 20).rotateY(Math.PI / 2).translate(x, 25.5, 0), '#2c2725'));
    for (let i = 0; i < 4; i++) parts.push(tinted(new THREE.BoxGeometry(0.16, 5.7, 0.16).rotateX((i * Math.PI) / 4).translate(x, 25.5, 0), '#2c2725'));
  }
  parts.push(box(7.4, 0.5, 6.4, 0, 22.4, 0, steel), ...block(20, 8, 11, 2, 0, -21, '#98503d', '#454a52', 0.45, 0), ...block(9, 5, 8, -11, 0, -4, '#a85f48', '#454a52', 0.45, 0));
  for (let i = -3; i <= 3; i++) parts.push(box(1.5, 4.4, 0.3, 2 + i * 2.6, 3.8, -15.45, '#e6dcc6'), box(1.1, 4, 0.36, 2 + i * 2.6, 3.8, -15.42, GLASS));
  parts.push(tubeAt(1, 1.7, 30, 15, -2, -24, '#a05843', 14), tubeAt(1.2, 1.2, 1, 15, 27, -24, '#6d3b2e', 14));
  return merge(parts);
}

/** Brick brewery with a tall chimney and copper on the roof. */
export function buildBrewery(): THREE.BufferGeometry {
  const [brick, trim] = ['#a4553f', '#e6dcc6'];
  const parts = [...block(22, 10, 11, 0, 0, 0, brick, '#4a505a', 0.4, 0), box(9, 21, 10, -10, 6, -1, brick), box(9.8, 0.8, 10.8, -10, 16.6, -1, trim), box(22.3, 0.4, 11.3, 0, 5.6, 0, trim)];
  parts.push(tubeAt(1, 1.8, 34, 13.5, -2, -2, '#a85f48', 16), tubeAt(1.35, 1.35, 0.8, 13.5, 27, -2, trim, 16), tubeAt(1.25, 1.1, 1.4, 13.5, 30.6, -2, '#6d3b2e', 16));
  for (let i = -3; i <= 4; i++) for (const y of [2.8, 7.8]) parts.push(box(1.7, 2.7, 0.3, i * 2.5, y, 5.6, trim), box(1.3, 2.3, 0.36, i * 2.5, y, 5.62, GLASS));
  for (const x of [-12, -8]) parts.push(tinted(new THREE.SphereGeometry(1.7, 12, 6, 0, Math.PI * 2, 0, Math.PI / 2).translate(x, 17, 0), '#b8733a'), tubeAt(0.25, 0.35, 2.4, x, 18.4, 0, '#b8733a', 8));
  for (let i = 0; i < 5; i++) parts.push(tinted(new THREE.CylinderGeometry(0.6, 0.6, 1.1, 10).translate(-4 + i * 1.5, 0.4, 8), '#8a5a35'));
  return merge(parts);
}

/** Rows of standing stones on the moor. */
export function buildStones(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const stone = (x: number, z: number, h: number, w: number, seed: number) => {
    const g = new THREE.CylinderGeometry(w * 0.45, w * 0.75, h + 1.5, 7, 3).scale(1, 1, 0.65);
    const p = g.getAttribute('position');
    for (let i = 0; i < p.count; i++) p.setXYZ(i, p.getX(i) * (0.85 + Math.sin(i * 0.9 + seed * 5) * 0.18), p.getY(i), p.getZ(i) * (0.9 + Math.sin(i * 1.7 + seed) * 0.16));
    g.rotateZ((rand(seed + 3) - 0.5) * 0.22).rotateY(rand(seed) * 3).translate(x, h / 2 - 0.75, z);
    const n = g.toNonIndexed();
    n.computeVertexNormals();
    parts.push(tinted(n, (px, y) => new THREE.Color(y > h * 0.55 && Math.sin(px * 5 + y * 3 + seed) > 0.2 ? '#a7a06f' : '#8f8d86').multiplyScalar(0.85 + rand(seed + Math.round(y * 2)) * 0.2)));
  };
  for (let row = 0; row < 3; row++) for (let i = 0; i < 6; i++) stone(-13 + i * 5.2 + rand(i + row * 7), 5 - row * 5.5, 2.4 + rand(i * 3 + row) * 2.6, 1.5 + rand(i + row) * 0.7, i + row * 9);
  stone(17, 0, 7, 2.5, 41);
  return merge(parts);
}

/** Two west towers and a long nave. */
export function buildAbbey(): THREE.BufferGeometry {
  const [stone, trim, slate] = ['#b5ab98', '#d2c9b6', '#454b55'];
  const parts = [...block(26, 12, 10, 0, 0, -16, stone, slate, 0.7, Math.PI / 2), box(8, 17, 2, 0, 6, -2, stone)];
  for (const x of [-6, 6]) {
    parts.push(box(5.4, 28, 5.4, x, 9, -2, stone), box(5.9, 0.6, 5.9, x, 14.5, -2, trim), box(5.9, 0.6, 5.9, x, 23, -2, trim));
    parts.push(tinted(new THREE.ConeGeometry(4.2, 8.5, 4).rotateY(Math.PI / 4).translate(x, 27.4, -2), slate));
    for (const y of [9, 18.8]) parts.push(box(1.5, 4.4, 5.6, x, y, -2, DARK), box(5.6, 4.4, 1.5, x, y, -2, DARK));
  }
  parts.push(tinted(new THREE.CylinderGeometry(2.3, 2.3, 0.3, 20).rotateX(Math.PI / 2).translate(0, 10.5, -0.9), trim), tinted(new THREE.CylinderGeometry(1.8, 1.8, 0.36, 20).rotateX(Math.PI / 2).translate(0, 10.5, -0.88), '#3b5068'));
  parts.push(box(3.4, 5, 0.4, 0, 2.5, -0.9, trim), box(2.5, 4.4, 0.5, 0, 2.2, -0.86, '#5c4030'));
  for (let i = 0; i < 5; i++) for (const x of [-5.2, 5.2]) parts.push(box(0.9, 11, 1, x, 4, -7 - i * 4.8, trim), box(0.3, 5, 1.6, x * 0.98, 6.6, -9.4 - i * 4.8, DARK));
  return merge(parts);
}

/** Shepherd's hut with a fold of dry stone. */
export function buildHut(): THREE.BufferGeometry {
  const parts = [...block(7, 2.8, 5, 0, 0, 0, '#b08d68', '#a5603f', 0.36, 0), box(1.2, 2.1, 5.3, 0.4, 1, 0, '#5a4030')];
  for (let i = 0; i < 26; i++) {
    const a = 0.3 + i * 0.215;
    parts.push(tinted(new THREE.DodecahedronGeometry(0.75 + rand(i) * 0.25).scale(1.2, 1, 0.8).translate(12 + Math.cos(a) * 6.5, 0.4, Math.sin(a) * 6.5), i % 3 ? '#a98f70' : '#bda586'));
  }
  const sheep = farmAnimal('#e9e4d8', '#3a3432', '#3a3432', 0.75);
  for (let i = 0; i < 8; i++) parts.push(sheep.clone().rotateY(rand(i) * 6).translate(9.5 + rand(i + 3) * 5.5, 0, -3 + rand(i + 7) * 6));
  return merge(parts);
}

/** Small brick shrines beside the wall, one after the other. */
export const buildShrine = () =>
  merge([box(2, 4.4, 1.7, 0, 0.9, 0, '#f1ece0'), box(2.3, 0.25, 2, 0, 3.1, 0, '#a4553f'), tinted(new THREE.ConeGeometry(1.65, 1.5, 4).rotateY(Math.PI / 4).translate(0, 3.95, 0), '#454b55'), box(1.1, 1.8, 1.76, 0, 1.7, 0, '#31506e'), box(0.4, 1.2, 1.84, 0, 1.6, 0, '#f3e4b0'), box(0.1, 0.8, 0.1, 0, 5, 0, DARK), box(0.5, 0.1, 0.1, 0, 5.1, 0, DARK)]);

/** A strip of ground along the road; every row lists its corners as [metres from the road, height]. */
function ribbon(ctx: DetailContext, fromM: number, toM: number, side: number, profile: Array<[number, number, string]>, liftAt: (t: number) => number = () => 1): THREE.BufferGeometry {
  const pos: number[] = [];
  const col: number[] = [];
  const n = Math.max(2, Math.round((toM - fromM) / 8));
  const at = (i: number, k: number) => {
    const s = ctx.spline.sampleAtDistance(fromM + ((toM - fromM) * i) / n);
    const [lat, y] = profile[k];
    return [s.position.x + s.right.x * lat * side, s.position.y + y * liftAt(i / n) - 0.4 * (1 - liftAt(i / n)), s.position.z + s.right.z * lat * side];
  };
  const c = new THREE.Color();
  for (let i = 0; i < n; i++) {
    for (let k = 0; k + 1 < profile.length; k++) {
      const [a, b, d, e] = [at(i, k), at(i, k + 1), at(i + 1, k), at(i + 1, k + 1)];
      pos.push(...(side > 0 ? [...a, ...b, ...d, ...b, ...e, ...d] : [...a, ...d, ...b, ...b, ...d, ...e]));
      c.set(profile[k + 1][2]).multiplyScalar(0.92 + rand(Math.floor(i / 3) * 3 + k) * 0.12);
      for (let v = 0; v < 6; v++) col.push(c.r, c.g, c.b);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.computeVertexNormals();
  return g;
}

function addMesh(ctx: DetailContext, geo: THREE.BufferGeometry, mat: THREE.Material) {
  ctx.track.geos.add(geo);
  ctx.track.mats.add(mat);
  const mesh = new THREE.Mesh(geo, mat);
  mesh.receiveShadow = true;
  ctx.root.add(mesh);
}

/** Half the length of a canal or dyke beside the road. */
export const RUN_M = 130;
const WATER_Y = 0.45;
const CANAL_LAT = 22;

/** Laden barge, its bow towards -Z. */
function buildBarge(): THREE.BufferGeometry {
  const hull = '#2b3a44';
  const parts = [box(4.8, 1.9, 22, 0, 0.4, 0, hull), box(5, 0.25, 22.4, 0, 1.4, 0, '#a83c2c'), box(3.7, 0.9, 13.5, 0, 1.9, -2.4, '#7e8b8f')];
  parts.push(tinted(new THREE.CylinderGeometry(2.4, 2.1, 2, 10, 1).translate(0, 0.4, -11), hull), box(3.6, 2, 4.6, 0, 2.4, 7.6, '#f3efe4'), box(3.7, 0.8, 4.2, 0, 2.7, 7.6, GLASS), box(4.2, 0.2, 5.2, 0, 3.5, 7.6, '#3f6f8c'), tubeAt(0.06, 0.06, 2.4, 0, 1.4, -11.5, '#e5e7eb', 5), box(0.05, 0.8, 1.2, 0, 3.4, 10.6, '#c0392b'));
  for (let i = 0; i < 5; i++) parts.push(box(3.8, 0.12, 0.2, 0, 2.4, -8 + i * 2.8, '#5d686c'));
  return merge(parts);
}

function buildLock(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  for (const z of [-17, 17]) {
    for (const x of [-1, 1]) {
      parts.push(bar([x * 5.6, 0.9, z], [x * 0.1, 0.9, z - 2.2], 0.5, '#2f3a33'));
      for (let i = 0; i < 4; i++) parts.push(box(1.4, 1.9, 0.3, x * (0.8 + i * 1.4), 0.6, z - 1.9 + i * 0.55, '#3a4a40'));
      parts.push(bar([x * 0.3, 1.9, z - 2.1], [x * 10.5, 2, z + 1.9], 0.42, '#f5f3ec'));
    }
  }
  for (const x of [-5.7, 5.7]) parts.push(box(1.6, 1.8, 40, x, 0.35, 0, '#9b958a'));
  parts.push(...block(8, 3.8, 6, 13, 0.8, -4, '#f3efe4', '#a94f38', 0.55, -Math.PI / 2), box(1.1, 2.1, 0.3, 9.9, 2, -4, '#3f6f8c'));
  return merge(parts);
}

/** White timber bridge over the canal with its beam up in the air; the deck is down. */
function buildLiftBridge(): THREE.BufferGeometry {
  const white = '#f7f5ee';
  const parts = [box(15, 0.4, 4.6, 0, 2, 0, '#8a7457'), box(3, 2.4, 6, -7.2, 0.9, 0, '#a4664e'), box(3, 2.4, 6, 7.2, 0.9, 0, '#a4664e')];
  for (const z of [-2.5, 2.5]) {
    parts.push(box(0.55, 8.6, 0.55, 5.8, 6, z, white), bar([13, 11.4, z], [-3.5, 9.4, z], 0.5, white), bar([-3.2, 9.4, z], [-3.2, 2.2, z], 0.16, '#3b4148'), box(13, 0.16, 0.16, 0, 3.2, z, white));
    for (let i = -3; i <= 3; i++) parts.push(box(0.14, 1.1, 0.14, i * 2, 2.6, z, white));
  }
  parts.push(box(0.5, 0.5, 5.4, 5.8, 10.2, 0, white), box(2, 1.3, 5.6, 12.4, 11.2, 0, white), box(0.3, 0.3, 5.4, -3.2, 9.4, 0, white));
  return merge(parts);
}

/** Canal between stone quays with barges on it, and a lock or a lifting bridge in the middle. */
export function addCanal(ctx: DetailContext, atM: number, side: number, mat: THREE.Material, centre?: 'lock' | 'liftBridge') {
  const [from, to] = [Math.max(0, atM - RUN_M), Math.min(ctx.spline.totalLengthM, atM + RUN_M)];
  const [grass, stone] = ['#5d7a36', '#8f897e'];
  addMesh(ctx, ribbon(ctx, from, to, side, [[11, -0.3, grass], [14.5, 0.85, grass], [16, 0.95, stone], [16.1, -0.4, '#77736a'], [27.9, -0.4, '#4a5a50'], [28, 0.95, '#77736a'], [29.5, 0.95, stone], [36, -0.6, grass]]), mat);
  const water = new THREE.MeshStandardMaterial({ color: '#3d5148', roughness: 0.16, metalness: 0.4, envMapIntensity: 0.8 });
  const surface = ribbon(ctx, from, to, side, [[16, WATER_Y, stone], [28, WATER_Y, stone]]);
  surface.deleteAttribute('color');
  addMesh(ctx, surface, water);
  const afloat = (d: number, lat: number, yaw: number): Placed => {
    const m = standAt(ctx, d, side * lat, yaw);
    m.elements[13] = ctx.spline.sampleAtDistance(d).position.y + WATER_Y;
    return { distM: d, matrix: m };
  };
  const barges = (centre ? [-78, 70] : [-72, -8, 58]).map((dz, i) => afloat(atM + dz, CANAL_LAT + (i % 2 ? 2.4 : -2.4), i % 2 ? Math.PI : 0)).filter((b) => b.distM > from + 14 && b.distM < to - 14);
  placeChunked(ctx, buildBarge(), mat, barges);
  if (centre) placeChunked(ctx, centre === 'lock' ? buildLock() : buildLiftBridge(), mat, [afloat(atM, CANAL_LAT, side > 0 ? 0 : Math.PI)]);
}

/** Grass dyke beside the road with a flock grazing along it. */
export function addDyke(ctx: DetailContext, atM: number, side: number, mat: THREE.Material) {
  const [from, to] = [Math.max(0, atM - RUN_M), atM + RUN_M];
  const [grass, dry] = ['#6d7d3c', '#7f8a4a'];
  const ends = (t: number) => THREE.MathUtils.smoothstep(Math.min(t, 1 - t), 0, 0.12);
  addMesh(ctx, ribbon(ctx, from, to, side, [[13.5, -0.4, grass], [17, 0.9, dry], [21, 3, grass], [23, 3.8, dry], [26, 3.85, '#8d8560'], [28, 3.6, grass], [38, -0.4, grass]], ends), mat);
  const flock: Placed[] = [];
  for (let i = 0; i < 26; i++) {
    const d = atM + (Math.floor(i / 5) - 2.4) * 36 + rand(i) * 16;
    const lat = 15.6 + rand(i + 40) * 8;
    const s = ctx.spline.sampleAtDistance(d);
    const m = standAt(ctx, d, side * lat, rand(i + 80) * 6.3);
    m.elements[13] = s.position.y + THREE.MathUtils.lerp(0.35, 3.75, THREE.MathUtils.clamp((lat - 15.6) / 7.4, 0, 1));
    flock.push({ distM: d, matrix: m });
  }
  placeChunked(ctx, farmAnimal('#efeadd', '#3a3432', '#3a3432', 0.95), mat, flock);
}

/** Cabins on a cable from a station by the road up the slope. */
export function addCableCar(ctx: DetailContext, atM: number, side: number, mat: THREE.Material) {
  const far = Math.min(ctx.reach(atM, side) - 8, 125);
  const y0 = ctx.spline.sampleAtDistance(atM).position.y;
  const ground = (lat: number) => ctx.offsetY(side * lat, atM, y0);
  const [near, base] = [24, ground(24)];
  // Drawn round the station, with X leading away from the road
  const parts = [...block(10, 5.5, 9, 0, 0, 0, '#ece4d3', '#6a5445', 0.34, 0), box(5, 3, 9.4, -3.6, 4.2, 0, '#2f3b46'), box(10.6, 0.5, 9.6, 0, 2.6, 0, '#a5673c')];
  const stops = [0.36, 0.68, 1].map((t) => near + (far - near) * t);
  let last: THREE.Vector3Tuple = [2, 6.5, 0];
  for (const lat of stops) {
    const foot = ground(lat) - base;
    const x = side * (lat - near);
    const top: THREE.Vector3Tuple = [x, foot + 15, 0];
    parts.push(tubeAt(0.45, 0.8, 18, x, foot - 3, 0, '#8794a6', 8), box(0.7, 0.6, 6.4, x, foot + 15, 0, '#64748b'));
    for (const z of [-2.7, 2.7]) {
      parts.push(bar([last[0], last[1], z], [top[0], top[1], z], 0.12, '#2b2f36'));
      const u = z > 0 ? 0.36 : 0.7;
      const [cx, cy] = [last[0] + (top[0] - last[0]) * u, last[1] + (top[1] - last[1]) * u];
      parts.push(box(0.12, 1.6, 0.12, cx, cy - 0.8, z, '#2b2f36'), box(2.5, 2.1, 1.9, cx, cy - 2.6, z, z > 0 ? '#d13b2e' : '#f2b705'), box(2.56, 0.9, 1.96, cx, cy - 2.4, z, GLASS));
    }
    last = top;
  }
  placeChunked(ctx, merge(parts), mat, [{ distM: atM, matrix: standAt(ctx, atM, side * near, 0) }]);
}

/** Grand two-tier Roman stone aqueduct/viaduct inspired by Pont du Gard. */
export function buildViaduct(): THREE.BufferGeometry {
  const stone = '#d4c7ac';
  const warm = '#c9b898';
  const shade = '#bfb094';
  const parts: THREE.BufferGeometry[] = [];
  const lowerBays = 6;
  const bayW = 9.2;
  const totalW = lowerBays * bayW;
  const startX = -totalW / 2;

  // Lower tier piers & arches
  for (let i = 0; i <= lowerBays; i++) {
    const px = startX + i * bayW;
    parts.push(box(2.6, 16.5, 5.2, px, 6.25, 0, i % 2 === 0 ? stone : warm));
    parts.push(box(3.1, 0.8, 5.8, px, 12.2, 0, shade));
  }
  for (let i = 0; i < lowerBays; i++) {
    const cx = startX + (i + 0.5) * bayW;
    parts.push(tinted(new THREE.TorusGeometry(3.35, 0.9, 6, 12, Math.PI).translate(cx, 12.0, 0), stone));
    parts.push(box(bayW, 1.8, 4.8, cx, 15.1, 0, warm));
  }
  // Mid cornice ledge
  parts.push(box(totalW + 3.8, 0.9, 5.6, 0, 16.3, 0, '#ded2b8'));

  // Upper tier smaller arches (two per lower bay)
  const upperBays = lowerBays * 2;
  const uW = totalW / upperBays;
  for (let i = 0; i <= upperBays; i++) {
    const px = startX + i * uW;
    parts.push(box(1.35, 6.2, 3.6, px, 19.6, 0, i % 2 === 0 ? warm : stone));
  }
  for (let i = 0; i < upperBays; i++) {
    const cx = startX + (i + 0.5) * uW;
    parts.push(tinted(new THREE.TorusGeometry(1.65, 0.48, 5, 10, Math.PI).translate(cx, 20.6, 0), stone));
    parts.push(box(uW, 1.15, 3.4, cx, 22.6, 0, stone));
  }
  // Top channel parapet walls
  parts.push(box(totalW + 3.4, 0.65, 4.1, 0, 23.4, 0, '#e3d8c1'));
  parts.push(box(totalW + 3.4, 1.0, 0.55, 0, 24.1, 1.75, shade));
  parts.push(box(totalW + 3.4, 1.0, 0.55, 0, 24.1, -1.75, shade));
  return merge(parts);
}

/** Iconic summit weather observatory and red-and-white telecom tower (Mont Ventoux style). */
export function buildObservatory(): THREE.BufferGeometry {
  const concrete = '#c9c5bc';
  const white = '#f4f2ec';
  const red = '#d12f28';
  const parts: THREE.BufferGeometry[] = [
    // Grounded limestone terrace platform
    box(20, 6, 15, 0, -1, 0, '#b9b4aa'),
    box(16, 4.4, 10, -1.5, 4.1, 0, white),
    box(16.6, 0.5, 10.6, -1.5, 6.5, 0, concrete),
    // Observation windows
    box(2.2, 1.3, 10.2, -5.5, 4.7, 0, GLASS),
    box(2.2, 1.3, 10.2, -1.5, 4.7, 0, GLASS),
    box(2.2, 1.3, 10.2, 2.5, 4.7, 0, GLASS),
    // Radar cylinder + hemispherical radome
    tubeAt(3.1, 3.3, 6.2, -4.5, 6.5, -0.5, white, 16),
    tinted(new THREE.SphereGeometry(3.0, 16, 10, 0, Math.PI * 2, 0, Math.PI / 2).translate(-4.5, 12.6, -0.5), '#fbfaf6'),
    // Iconic red-and-white striped tower spire
    tubeAt(1.6, 2.2, 5.5, 3.5, 6.5, 0.4, white, 12),
  ];
  for (let i = 0; i < 6; i++) {
    const y = 12.0 + i * 3.2;
    const r0 = 1.55 - i * 0.16;
    const r1 = 1.55 - (i + 1) * 0.16;
    parts.push(tubeAt(r1, r0, 3.2, 3.5, y, 0.4, i % 2 === 0 ? red : white, 10));
  }
  parts.push(tubeAt(0.42, 0.62, 4.2, 3.5, 31.2, 0.4, red, 8));
  parts.push(tubeAt(0.08, 0.2, 5.5, 3.5, 35.2, 0.4, white, 6));
  // Side radar dish collar
  parts.push(tubeAt(1.85, 1.85, 0.65, 3.5, 21.8, 0.4, '#475569', 12));
  return merge(parts);
}

/** Atmospheric Scottish Highland granite castle ruin overlooking a loch. */
export function buildCastle(): THREE.BufferGeometry {
  const stone = '#81827d';
  const light = '#999992';
  const darkStone = '#5e5f5b';
  const parts: THREE.BufferGeometry[] = [];
  // Rocky knoll foundation
  const knoll = new THREE.CylinderGeometry(14, 21, 10, 18, 2).translate(0, -1, 0);
  const p = knoll.getAttribute('position');
  for (let i = 0; i < p.count; i++) {
    const a = Math.atan2(p.getZ(i), p.getX(i));
    const bump = 0.9 + Math.sin(a * 5 + p.getY(i) * 0.4) * 0.08 + Math.cos(a * 9) * 0.05;
    p.setXYZ(i, p.getX(i) * bump, p.getY(i), p.getZ(i) * bump);
  }
  const rock = knoll.toNonIndexed();
  rock.computeVertexNormals();
  parts.push(tinted(rock, (x, y, z) => new THREE.Color(y > 2.2 && Math.sin(x * 0.5 + z * 0.5) > 0.2 ? '#596b47' : '#6b6d6b').multiplyScalar(0.86 + rand(Math.round(x + z)) * 0.22)));

  // Square tower keep with battlements & corner bartizan turret
  parts.push(box(9.5, 18, 8.8, -3.2, 11.5, -1, stone));
  parts.push(box(10.1, 0.6, 9.4, -3.2, 20.5, -1, light));
  for (const dx of [-4.4, -1.5, 1.5, 4.4]) {
    for (const dz of [-4.1, 4.1]) {
      parts.push(box(1.3, 1.5, 0.85, -3.2 + dx, 21.5, -1 + dz, light));
    }
  }
  parts.push(tubeAt(1.65, 1.5, 6.2, 1.8, 17.5, 3.6, stone, 10));
  parts.push(tinted(new THREE.ConeGeometry(2.1, 3.8, 10).translate(1.8, 25.6, 3.6), '#3d444e'));
  // Arrow slits & gate portal
  for (const y of [8.5, 14.2]) {
    parts.push(box(0.85, 2.2, 9.0, -3.2, y, -1, DARK));
    parts.push(box(9.7, 2.2, 0.85, -3.2, y, -1, DARK));
  }
  // Curtain wall & ruined jagged gable overlooking the loch
  parts.push(box(18, 6.8, 1.5, 2.5, 6.8, 5.4, stone));
  parts.push(box(1.6, 7.6, 11, 10.6, 7.2, 0.6, darkStone));
  parts.push(box(13, 5.2, 1.5, 4.8, 6.0, -4.6, stone));
  parts.push(box(3.4, 4.4, 1.9, 3.2, 5.4, 5.5, DARK));
  // Ruined stepped corner fragments
  parts.push(box(3.2, 5.5, 1.8, 9.5, 11.4, -4.2, light));
  parts.push(box(2.2, 3.8, 1.8, 10.6, 12.2, 4.2, stone));
  // Highland flag
  parts.push(tubeAt(0.1, 0.14, 7.5, -5.6, 20.6, -3.4, '#e5e7eb', 6));
  parts.push(box(3.2, 1.9, 0.08, -4.0, 27.0, -3.4, '#1d4ed8'));
  return merge(parts);
}

/** Open-sided alpine avalanche rock gallery flanking the mountain wall, keeping the road lane & camera sightline clear. */
export function addRockGallery(ctx: DetailContext, atM: number, side: number, mat: THREE.Material) {
  const bayLen = 8.4;
  const half = 46;
  const concrete = '#9a968c';
  const stone = '#7d7a72';
  const beam = '#6b675f';
  // Built in local space where X runs along the road (rotated by yaw = Math.PI/2) and +Z points away from road toward mountain
  const parts: THREE.BufferGeometry[] = [
    // Retaining wall of rough stone against the mountain, on a plinth
    box(bayLen + 0.1, 7.6, 1.2, 0, 1.6, 4.6, stone),
    box(bayLen + 0.1, 0.7, 1.5, 0, 0.1, 4.4, beam),
    // One slim pillar to each bay, outside the road, with a head under the beam
    box(0.62, 6.6, 0.62, 0, 1.4, 0.85, concrete),
    box(0.62, 0.4, 1.3, 0, 4.4, 1.1, concrete),
    box(bayLen + 0.1, 0.5, 0.8, 0, 4.75, 0.9, beam),
    // The roof leans against the slope; earth and grass on it let the snow slide over
    tinted(new THREE.BoxGeometry(bayLen + 0.1, 0.4, 5.6).rotateX(-0.2).translate(0, 5.45, 3.0), concrete),
    tinted(new THREE.BoxGeometry(bayLen + 0.1, 0.35, 5.0).rotateX(-0.2).translate(0, 5.86, 3.35), '#6d7f4c'),
  ];
  const bay = merge(parts);
  const bays: Placed[] = [];
  const lat = side * (ctx.roadHalfWidth + 0.55);
  for (let d = Math.max(12, atM - half); d <= Math.min(ctx.spline.totalLengthM - 12, atM + half); d += bayLen) {
    bays.push({
      distM: d,
      matrix: standOnSlope(ctx, d, lat, side > 0 ? Math.PI / 2 : -Math.PI / 2),
    });
  }
  placeChunked(ctx, bay, mat, bays);
}

/** Muur-Kapelmuur red-brick hilltop pilgrimage chapel with stepped gable, stone retaining terrace, slate spire, and iron cross. */
export function buildFlandersChapel(_look: HouseLook): THREE.BufferGeometry {
  const brick = '#a44b38';
  const darkBrick = '#873d2e';
  const stone = '#9c968b';
  const light = '#ece6d8';
  const slate = '#323944';
  const parts: THREE.BufferGeometry[] = [
    // Tiered stone retaining terrace & front steps
    box(15.5, 4.6, 12.5, 0, -0.5, 0, stone),
    box(15.9, 0.45, 12.9, 0, 1.85, 0, light),
    box(4.6, 0.85, 1.6, 0, 0.55, 6.9, light),
    box(4.2, 0.85, 1.2, 0, 1.35, 6.3, light),
    // Red-brick nave & limestone plinth
    box(6.8, 0.8, 10.6, 0, 2.4, -0.2, stone),
    box(6.6, 5.8, 10.2, 0, 5.6, -0.2, brick),
    // Stepped Flemish front gable facing the road
    box(6.2, 1.1, 0.72, 0, 8.9, 4.85, brick),
    box(4.6, 1.1, 0.72, 0, 9.9, 4.85, brick),
    box(3.0, 1.0, 0.72, 0, 10.85, 4.85, brick),
    box(1.5, 0.9, 0.72, 0, 11.7, 4.85, brick),
    box(6.5, 0.22, 0.82, 0, 9.48, 4.85, light),
    box(4.9, 0.22, 0.82, 0, 10.48, 4.85, light),
    box(3.3, 0.22, 0.82, 0, 11.38, 4.85, light),
    // Pitched slate nave roof
    tinted(new THREE.CylinderGeometry(0.1, 4.95, 10.5, 4).rotateY(Math.PI / 4).rotateX(Math.PI / 2).scale(1.02, 0.62, 1).translate(0, 9.9, -0.2), slate),
    // Apse at rear
    tubeAt(2.4, 2.4, 5.2, 0, 2.4, -5.2, darkBrick, 10),
    tinted(new THREE.ConeGeometry(2.65, 2.6, 10).translate(0, 8.9, -5.2), slate),
    // Bellcote spire & iron cross
    box(1.65, 3.0, 1.65, 0, 11.7, 2.2, brick),
    box(1.85, 0.25, 1.85, 0, 13.25, 2.2, light),
    tinted(new THREE.ConeGeometry(1.3, 4.4, 4).rotateY(Math.PI / 4).translate(0, 15.5, 2.2), slate),
    box(0.14, 1.8, 0.14, 0, 18.4, 2.2, DARK),
    box(0.95, 0.14, 0.14, 0, 18.75, 2.2, DARK),
    // Arched limestone portal & dark oak door
    box(2.5, 3.4, 0.36, 0, 3.9, 4.92, light),
    box(1.65, 2.8, 0.42, 0, 3.6, 4.96, DARK),
    // Tall arched side windows with limestone surrounds
    ...[-2.8, 0, 2.8].flatMap((z) => [
      box(7.05, 2.7, 1.15, 0, 5.8, z, light),
      box(7.15, 2.3, 0.72, 0, 5.8, z, GLASS),
    ]),
    // Low side-wall buttresses
    ...[-3.4, -0.4, 2.6].flatMap((z) => [-3.55, 3.55].map((x) => box(0.6, 4.6, 0.7, x, 4.3, z, darkBrick))),
  ];
  return merge(parts);
}

/** High-mountain granite pass obelisk with bronze cyclist sculpture pedestal, stone retaining wall, and French col sign. */
export function buildPassMonument(_look: HouseLook): THREE.BufferGeometry {
  const granite = '#8d9096';
  const darkStone = '#636870';
  const plinth = '#a5a7ac';
  const bronze = '#6b5338';
  const colYellow = '#e6b835';
  const colWhite = '#f3f1ea';
  const parts: THREE.BufferGeometry[] = [
    // Low curved-feel stone retaining wall & terrace
    box(13.5, 3.8, 9.2, 0, -0.3, 0, darkStone),
    box(14.0, 0.42, 9.6, 0, 1.75, 0, plinth),
    // Stepped granite pedestal & obelisk shaft
    box(4.6, 1.2, 4.6, -1.6, 2.55, -0.6, darkStone),
    box(3.4, 1.6, 3.4, -1.6, 3.9, -0.6, granite),
    tinted(new THREE.CylinderGeometry(0.45, 1.15, 7.6, 4).rotateY(Math.PI / 4).translate(-1.6, 8.5, -0.6), granite),
    tinted(new THREE.ConeGeometry(0.65, 1.4, 4).rotateY(Math.PI / 4).translate(-1.6, 13.0, -0.6), plinth),
    // Bronze plaque facing road
    box(1.5, 0.9, 0.14, -1.6, 3.95, 1.14, bronze),
    // Bronze cyclist sculpture silhouette on adjacent plinth
    box(2.8, 1.3, 2.0, 2.6, 2.6, 0.4, darkStone),
    box(2.4, 0.25, 1.6, 2.6, 3.35, 0.4, plinth),
    // Wheels + frame bars + sculpted rider torso/head
    tinted(new THREE.TorusGeometry(0.55, 0.08, 6, 12).translate(1.85, 4.02, 0.4), bronze),
    tinted(new THREE.TorusGeometry(0.55, 0.08, 6, 12).translate(3.35, 4.02, 0.4), bronze),
    bar([1.85, 4.02, 0.4], [2.55, 4.02, 0.4], 0.11, bronze),
    bar([2.55, 4.02, 0.4], [3.12, 4.7, 0.4], 0.11, bronze),
    bar([3.35, 4.02, 0.4], [3.12, 4.7, 0.4], 0.11, bronze),
    bar([2.55, 4.02, 0.4], [2.32, 4.82, 0.4], 0.11, bronze),
    tinted(new THREE.BoxGeometry(1.1, 0.46, 0.42).rotateZ(-0.42).translate(2.58, 5.25, 0.4), bronze),
    tinted(new THREE.SphereGeometry(0.28, 8, 8).translate(3.15, 5.65, 0.4), bronze),
    // Classic yellow-and-white French col marker tablet facing riders
    box(0.18, 2.6, 0.18, -4.4, 3.25, 2.8, darkStone),
    box(0.18, 2.6, 0.18, -2.4, 3.25, 2.8, darkStone),
    box(2.6, 1.55, 0.16, -3.4, 4.5, 2.8, colWhite),
    box(2.6, 0.52, 0.19, -3.4, 5.02, 2.8, colYellow),
    // Roadside stone bollards
    ...[-5.8, -4.0, 0.0, 4.0, 5.8].map((x) => tubeAt(0.22, 0.28, 0.9, x, 1.95, 4.2, granite, 8)),
  ];
  return merge(parts);
}
