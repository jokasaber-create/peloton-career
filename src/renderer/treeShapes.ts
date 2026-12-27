import * as THREE from 'three';
import { landRand as rand } from '../engine/landscape';
import { merge, tinted } from './worldDetails';

export type Species =
  | 'poplar' | 'plane' | 'beech' | 'birch' | 'pine' | 'spruce' | 'snowSpruce' | 'bush'
  | 'cypress' | 'olive' | 'umbrella' | 'palm' | 'vine' | 'oleander' | 'scrub' | 'agave' | 'goldBeech' | 'goldBirch';

class Cards {
  private pos: number[] = [];
  private nor: number[] = [];
  private uv: number[] = [];
  private col: number[] = [];
  private readonly q = new THREE.Quaternion();
  private readonly v = new THREE.Vector3();

  quad(center: THREE.Vector3, rot: THREE.Euler, w: number, h: number, normal: THREE.Vector3, color: THREE.Color) {
    this.q.setFromEuler(rot);
    const corners = [[-0.5, -0.5], [0.5, -0.5], [0.5, 0.5], [-0.5, -0.5], [0.5, 0.5], [-0.5, 0.5]];
    for (const [x, y] of corners) {
      this.v.set(x * w, y * h, 0).applyQuaternion(this.q).add(center);
      this.pos.push(this.v.x, this.v.y, this.v.z);
      this.nor.push(normal.x, normal.y, normal.z);
      this.uv.push(x + 0.5, y + 0.5);
      this.col.push(color.r, color.g, color.b);
    }
  }

  build(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    return g;
  }
}

interface Lobe {
  at: [number, number, number];
  r: [number, number, number];
  n: number;
}
interface Shape {
  lobes: Lobe[];
  card: number;
  low: string;
  high: string;
  trunk: string;
  trunkR: number;
  trunkH: number;
  limbs?: number;
  /** Colour of the flowers scattered over the crown */
  bloom?: string;
}

const SHAPES: Record<Exclude<Species, 'spruce' | 'snowSpruce' | 'palm' | 'agave' | 'cypress'>, Shape> = {
  poplar: { lobes: [{ at: [0, 4.4, 0], r: [1.15, 2.7, 1.15], n: 34 }, { at: [0, 8.6, 0], r: [1.3, 3.6, 1.3], n: 44 }, { at: [0, 13, 0], r: [0.75, 2.7, 0.75], n: 24 }], card: 1.75, low: '#61773c', high: '#93ac52', trunk: '#75695a', trunkR: 0.24, trunkH: 9 },
  plane: { lobes: [{ at: [0, 7.4, 0], r: [3, 2.5, 3], n: 56 }, { at: [1.6, 6.2, 0.9], r: [1.9, 1.5, 1.9], n: 22 }, { at: [-1.5, 6.4, -1.1], r: [1.9, 1.6, 1.9], n: 22 }, { at: [0.2, 9.4, -0.2], r: [1.9, 1.5, 1.9], n: 20 }], card: 2.3, low: '#647d41', high: '#a3bb5f', trunk: '#a39a84', trunkR: 0.34, trunkH: 6.6, limbs: 4 },
  beech: { lobes: [{ at: [0, 6.6, 0], r: [3.4, 3, 3.4], n: 58 }, { at: [2, 5, 1.2], r: [2.2, 1.8, 2.2], n: 24 }, { at: [-2, 5.4, -0.8], r: [2.2, 1.9, 2.2], n: 24 }, { at: [0.3, 9.4, 0.2], r: [2.3, 1.9, 2.3], n: 26 }], card: 2.6, low: '#526b32', high: '#9ab857', trunk: '#6f6a5e', trunkR: 0.36, trunkH: 6, limbs: 4 },
  birch: { lobes: [{ at: [0, 5, 0], r: [1.7, 2.1, 1.7], n: 34 }, { at: [0.2, 7.9, 0], r: [1.3, 2, 1.3], n: 26 }], card: 1.7, low: '#6f8846', high: '#b2c56b', trunk: '#dcd9d0', trunkR: 0.15, trunkH: 7.4 },
  pine: { lobes: [{ at: [0.6, 6.6, 0], r: [2.3, 0.95, 2.1], n: 34 }, { at: [-0.9, 7.8, 0.5], r: [1.8, 0.85, 1.7], n: 26 }, { at: [0.5, 8.8, -0.3], r: [1.3, 0.75, 1.3], n: 16 }], card: 1.8, low: '#4d653c', high: '#7b9054', trunk: '#96694a', trunkR: 0.22, trunkH: 7.8, limbs: 3 },
  bush: { lobes: [{ at: [0, 0.75, 0], r: [1, 0.75, 1], n: 20 }, { at: [0.7, 0.55, 0.2], r: [0.7, 0.5, 0.7], n: 9 }], card: 1.05, low: '#566e36', high: '#93ad52', trunk: '#5b4a38', trunkR: 0.05, trunkH: 0.5 },
  olive: { lobes: [{ at: [0.5, 3.3, 0.2], r: [1.75, 1.15, 1.6], n: 28 }, { at: [-0.9, 2.9, -0.3], r: [1.35, 0.95, 1.4], n: 18 }, { at: [0.1, 4.1, -0.1], r: [1.2, 0.8, 1.2], n: 12 }], card: 1.35, low: '#5c6647', high: '#8f9a72', trunk: '#7d7263', trunkR: 0.27, trunkH: 2.7, limbs: 3 },
  umbrella: { lobes: [{ at: [0, 9.3, 0], r: [4.1, 0.95, 3.9], n: 58 }, { at: [0.7, 10.2, 0.3], r: [2.8, 0.75, 2.7], n: 26 }], card: 2.15, low: '#3f5730', high: '#7c9549', trunk: '#8f6a50', trunkR: 0.3, trunkH: 9.2, limbs: 5 },
  vine: { lobes: [{ at: [-0.75, 1.1, 0], r: [0.8, 0.5, 0.32], n: 8 }, { at: [0.75, 1.1, 0], r: [0.8, 0.5, 0.32], n: 8 }], card: 0.95, low: '#52652a', high: '#84943f', trunk: '#5f4b36', trunkR: 0.06, trunkH: 1 },
  scrub: { lobes: [{ at: [0, 0.45, 0], r: [0.85, 0.5, 0.85], n: 13 }, { at: [0.6, 0.3, 0.2], r: [0.5, 0.32, 0.5], n: 6 }], card: 0.78, low: '#6a6b41', high: '#a5a169', trunk: '#6b5a42', trunkR: 0.04, trunkH: 0.3 },
  oleander: { lobes: [{ at: [0, 1, 0], r: [1.05, 0.95, 1.05], n: 32 }, { at: [0.7, 0.7, 0.2], r: [0.7, 0.6, 0.7], n: 9 }], card: 0.78, low: '#4d6632', high: '#7b9448', trunk: '#5b4a38', trunkR: 0.05, trunkH: 0.5, bloom: '#e58aa8' },
  goldBeech: { lobes: [{ at: [0, 6.6, 0], r: [3.4, 3, 3.4], n: 58 }, { at: [2, 5, 1.2], r: [2.2, 1.8, 2.2], n: 24 }, { at: [-2, 5.4, -0.8], r: [2.2, 1.9, 2.2], n: 24 }, { at: [0.3, 9.4, 0.2], r: [2.3, 1.9, 2.3], n: 26 }], card: 2.6, low: '#98602f', high: '#cf9a48', trunk: '#5d564d', trunkR: 0.36, trunkH: 6, limbs: 4 },
  goldBirch: { lobes: [{ at: [0, 5, 0], r: [1.7, 2.1, 1.7], n: 34 }, { at: [0.2, 7.9, 0], r: [1.3, 2, 1.3], n: 26 }], card: 1.7, low: '#b98a32', high: '#e6c45e', trunk: '#dcd9d0', trunkR: 0.15, trunkH: 7.4 },
};

function broadleaf(s: Shape, share: number): { leaves: THREE.BufferGeometry; wood: THREE.BufferGeometry } {
  const cards = new Cards();
  const low = new THREE.Color(s.low);
  const high = new THREE.Color(s.high);
  const minY = Math.min(...s.lobes.map((l) => l.at[1] - l.r[1]));
  const maxY = Math.max(...s.lobes.map((l) => l.at[1] + l.r[1]));
  const mid = new THREE.Vector3(0, (minY + maxY) / 2 - (maxY - minY) * 0.12, 0);
  const at = new THREE.Vector3();
  const nor = new THREE.Vector3();
  const col = new THREE.Color();
  const bloom = new THREE.Color();
  let k = 0;
  s.lobes.forEach((l, li) => {
    const n = Math.max(5, Math.round(l.n * share));
    for (let i = 0; i < n; i++) {
      k++;
      // Even spread over the lobe's skin
      const y = 1 - (2 * (i + 0.5)) / n;
      const ring = Math.sqrt(1 - y * y);
      const a = i * 2.39996 + li;
      const inset = 0.72 + rand(k + 3) * 0.26;
      at.set(l.at[0] + Math.cos(a) * ring * l.r[0] * inset, l.at[1] + y * l.r[1] * inset, l.at[2] + Math.sin(a) * ring * l.r[2] * inset);
      nor.set(Math.cos(a) * ring, y, Math.sin(a) * ring).multiplyScalar(0.55).add(at.clone().sub(mid).normalize()).normalize();
      // Light filters down through a crown: its underside is never as dark as a solid ball's
      nor.y += 0.45;
      nor.normalize();
      const up = (at.y - minY) / (maxY - minY);
      col.copy(low).lerp(high, Math.min(1, Math.max(0, up * 0.72 + y * 0.2 + (rand(k + 11) - 0.5) * 0.28 + 0.1)));
      if (s.bloom && rand(k + 67) > 0.74) col.lerp(bloom.set(s.bloom), 0.75);
      const size = (s.card * (0.8 + rand(k + 19) * 0.45)) / Math.sqrt(Math.min(1, share * 1.15));
      cards.quad(at, new THREE.Euler((rand(k + 31) - 0.5) * 1.5 - y * 0.6, -a + Math.PI / 2 + (rand(k + 41) - 0.5) * 1.3, rand(k + 53) * 6.28), size, size, nor, col);
    }
  });
  const bark = (p: THREE.BufferGeometry) => tinted(p, (x, y, z) => new THREE.Color(s.trunk).multiplyScalar(0.78 + rand(Math.round(y * 3) + Math.round((x + z) * 9)) * 0.34));
  const wood = [bark(new THREE.CylinderGeometry(s.trunkR * 0.45, s.trunkR, s.trunkH, share < 1 ? 4 : 7, 3).translate(0, s.trunkH / 2 - 0.15, 0))];
  if (share === 1) {
    for (let i = 0; i < (s.limbs ?? 0); i++) {
      const len = s.trunkH * 0.5;
      wood.push(bark(new THREE.CylinderGeometry(s.trunkR * 0.18, s.trunkR * 0.42, len, 5).translate(0, len / 2, 0).rotateZ(0.75).rotateY(i * ((Math.PI * 2) / (s.limbs ?? 1)) + 0.4).translate(0, s.trunkH * 0.58, 0)));
    }
  }
  return { leaves: cards.build(), wood: merge(wood) };
}

function conifer(snow: boolean, share: number): { leaves: THREE.BufferGeometry; wood: THREE.BufferGeometry } {
  const cards = new Cards();
  const low = new THREE.Color('#3a5434');
  const high = new THREE.Color('#76955a');
  const white = new THREE.Color('#e4ebf2');
  const H = 13;
  const tiers = share < 1 ? 7 : 13;
  const at = new THREE.Vector3();
  const nor = new THREE.Vector3();
  const col = new THREE.Color();
  let k = 0;
  for (let t = 0; t < tiers; t++) {
    const u = t / (tiers - 1);
    const y = 1.3 + u * (H - 2.1);
    const len = 0.45 + Math.pow(1 - u, 0.85) * 2.9;
    const n = share < 1 ? 4 : u > 0.8 ? 5 : 7;
    for (let i = 0; i < n; i++) {
      k++;
      const a = (i / n) * Math.PI * 2 + t * 0.9 + rand(k) * 0.4;
      const l = len * (0.82 + rand(k + 7) * 0.32);
      at.set((Math.cos(a) * l) / 2, y - l * 0.16 + (rand(k + 13) - 0.5) * 0.3, (Math.sin(a) * l) / 2);
      nor.set(Math.cos(a) * 0.8, 0.75, Math.sin(a) * 0.8).normalize();
      col.copy(low).lerp(high, 0.18 + u * 0.4 + rand(k + 17) * 0.36);
      if (snow) col.lerp(white, 0.3 + rand(k + 23) * 0.4);
      const h = Math.min(2.3, l * 0.95 + 0.55) * (share < 1 ? 1.4 : 1);
      // A hanging branch, tilted out from the trunk so it also closes the tree from above
      cards.quad(at, new THREE.Euler(-0.62 + rand(k + 29) * 0.24, -a, -0.26, 'YXZ'), l, h, nor, col);
    }
  }
  for (const a of [0, 1.05, 2.1]) cards.quad(at.set(0, H - 0.55, 0), new THREE.Euler(0, a, Math.PI / 2), 1.5, 0.75, nor.set(0, 1, 0), col.copy(snow ? white : high));
  const wood = tinted(new THREE.CylinderGeometry(0.05, 0.24, H - 0.8, share < 1 ? 4 : 6).translate(0, (H - 0.8) / 2 - 0.15, 0), '#5d4a3a');
  return { leaves: cards.build(), wood };
}

/** A slim, pointed flame: a closed dark body, feathered by upright sprays pressed against it. */
function cypress(share: number): TreeGeometry {
  const H = 12.8;
  const FOOT = 0.35;
  const isLight = share < 1;
  // Fullest low down, then drawn out to a point
  const radius = (t: number) => 0.92 * Math.min(1, 0.5 + t * 3.2) * Math.pow(1 - t, 0.72);
  const low = new THREE.Color('#24351f');
  const high = new THREE.Color('#43592f');
  const col = new THREE.Color();
  const sides = isLight ? 6 : 8;
  const rings = isLight ? 5 : 10;
  const pos: number[] = [];
  const nor: number[] = [];
  const uv: number[] = [];
  const tint: number[] = [];
  const corner = (r: number, i: number) => {
    const t = r / rings;
    const a = (i / sides) * Math.PI * 2 + r * 0.35;
    // Grown a little uneven, so the outline is never turned on a lathe
    const wide = radius(t) * (0.86 + rand(r * 13 + (i % sides) * 5) * 0.28);
    pos.push(Math.cos(a) * wide, FOOT + t * (H - FOOT), Math.sin(a) * wide);
    const n = new THREE.Vector3(Math.cos(a), 0.4, Math.sin(a)).normalize();
    nor.push(n.x, n.y, n.z);
    // The closed middle of the spray texture, mirrored back and forth up the tree
    uv.push(0.3 + 0.4 * (i % 2), 0.2 + 0.45 * (r % 2));
    col.copy(low).lerp(high, t * 0.35 + rand(r * 7 + (i % sides)) * 0.2);
    tint.push(col.r, col.g, col.b);
  };
  for (let r = 0; r < rings; r++) {
    for (let i = 0; i < sides; i++) {
      for (const [dr, di] of [[0, 0], [1, 0], [1, 1], [0, 0], [1, 1], [0, 1]]) corner(r + dr, i + di);
    }
  }
  const body = new THREE.BufferGeometry();
  body.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  body.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  body.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  body.setAttribute('color', new THREE.Float32BufferAttribute(tint, 3));

  const cards = new Cards();
  const at = new THREE.Vector3();
  const out = new THREE.Vector3();
  const n = isLight ? 12 : 72;
  for (let i = 0; i < n; i++) {
    const t = 0.02 + ((i + 0.5) / n) * 0.93;
    const a = i * 2.39996;
    const h = (isLight ? 3 : 2.1) * (1 - t * 0.3) * (0.85 + rand(i + 3) * 0.3);
    const w = (isLight ? 1.5 : 0.9) * (1 - t * 0.5) * (0.85 + rand(i + 19) * 0.3);
    const r = radius(Math.min(1, t)) * 0.9;
    out.set(Math.cos(a), 0.4, Math.sin(a)).normalize();
    at.set(Math.cos(a) * r, Math.min(H + 0.25 - h / 2, FOOT + t * (H - FOOT) + h * 0.1), Math.sin(a) * r);
    col.copy(low).lerp(high, 0.15 + t * 0.4 + rand(i + 11) * 0.45);
    // Leaning in with the slope of the tree, and turned a little so the edges stand off it
    cards.quad(at, new THREE.Euler(-0.1, -a + Math.PI / 2 + (rand(i + 41) - 0.5) * 1.5, (rand(i + 53) - 0.5) * 0.16, 'YXZ'), w, h, out, col);
  }
  const wood = tinted(new THREE.CylinderGeometry(0.13, 0.17, 1.2, isLight ? 4 : 6).translate(0, 0.45, 0), '#6b5b48');
  return { leaves: merge([body, cards.build()]), wood };
}

/** Feathered fronds hanging in a crown from a slim, ringed trunk. */
function palm(share: number): TreeGeometry {
  const cards = new Cards();
  const H = 7.6;
  const n = share < 1 ? 11 : 24;
  const at = new THREE.Vector3();
  const nor = new THREE.Vector3();
  const low = new THREE.Color('#465a2a');
  const high = new THREE.Color('#869c48');
  const col = new THREE.Color();
  for (let i = 0; i < n; i++) {
    const a = i * 2.39996;
    const rise = 0.75 - (i / n) * 1.25;
    let r = 0.1;
    let y = H;
    // Each frond is an arc of three cards, steeper towards its tip
    for (let j = 0; j < 3; j++) {
      const pitch = rise - j * 0.62;
      const len = 1.25;
      at.set(Math.cos(a) * (r + (Math.cos(pitch) * len) / 2), y + (Math.sin(pitch) * len) / 2, Math.sin(a) * (r + (Math.cos(pitch) * len) / 2));
      nor.set(Math.cos(a) * 0.4, 1, Math.sin(a) * 0.4).normalize();
      col.copy(low).lerp(high, 0.25 + rand(i + j) * 0.3 + (1 - i / n) * 0.4);
      cards.quad(at, new THREE.Euler((i % 2 ? -1 : 1) * 1.05, -a, pitch, 'YZX'), len * 1.25, 1.7 - j * 0.25, nor, col);
      r += Math.cos(pitch) * len;
      y += Math.sin(pitch) * len;
    }
  }
  const wood = tinted(new THREE.CylinderGeometry(0.15, 0.24, H, share < 1 ? 4 : 7, share < 1 ? 1 : 12).translate(0, H / 2 - 0.1, 0), (_x, y) => new THREE.Color('#8b775f').multiplyScalar(0.8 + (Math.round(y * 1.6) % 2) * 0.22));
  return { leaves: cards.build(), wood };
}

/** A rosette of thick, pale blue-green blades; solid, so it has no leaf cards. */
function agave(share: number): TreeGeometry {
  const blades: THREE.BufferGeometry[] = [];
  const n = share < 1 ? 8 : 18;
  for (let i = 0; i < n; i++) {
    const g = new THREE.ConeGeometry(0.12, 1.15, 3).scale(1, 1, 0.45).translate(0, 0.55, 0);
    blades.push(tinted(g.rotateX(0.25 + (i / n) * 1.05).rotateY(i * 2.39996), (_x, y) => new THREE.Color('#6f8a74').lerp(new THREE.Color('#a9bd9c'), Math.min(1, y))));
  }
  return { wood: merge(blades) };
}

export interface TreeGeometry {
  leaves?: THREE.BufferGeometry;
  wood?: THREE.BufferGeometry;
}

/** Which texture a crown is drawn with: single leaves, hanging branches or fine upright sprays. */
export type Foliage = 'leaves' | 'branches' | 'sprays';
export const foliageOf = (sp: Species): Foliage => (sp === 'cypress' ? 'sprays' : sp === 'spruce' || sp === 'snowSpruce' || sp === 'palm' ? 'branches' : 'leaves');

/** Low growth shows no stem worth drawing and casts no shadow map of its own. */
const LOW: Species[] = ['bush', 'scrub', 'oleander', 'vine', 'agave'];
export const isLow = (sp: Species) => LOW.includes(sp);

/** Leaf cards and wood of one tree; `share` below 1 gives the lighter version for the distance. */
export function buildTree(sp: Species, share: number): TreeGeometry {
  if (sp === 'spruce' || sp === 'snowSpruce') return conifer(sp === 'snowSpruce', share);
  if (sp === 'palm') return palm(share);
  if (sp === 'agave') return agave(share);
  if (sp === 'cypress') return cypress(share);
  const t = broadleaf(SHAPES[sp], share);
  if (!isLow(sp)) return t;
  t.wood.dispose();
  return { leaves: t.leaves };
}
