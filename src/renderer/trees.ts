import * as THREE from 'three';
import { landRand as rand, Stretch } from '../engine/landscape';
import { animate, DetailContext, merge, Placed, placeChunked, standAt, tinted } from './worldDetails';

const FULL_DETAIL_M = 460;

type Species = 'poplar' | 'plane' | 'beech' | 'birch' | 'pine' | 'spruce' | 'snowSpruce' | 'bush';

/** Leaf sprays as an alpha map. Colour is kept under the transparent pixels, so edges never turn black. */
function leafTexture(needles: boolean): THREE.DataTexture {
  const S = 256;
  const c = document.createElement('canvas');
  c.width = c.height = S;
  const g = c.getContext('2d', { willReadFrequently: true })!;
  const n = needles ? 420 : 230;
  for (let i = 0; i < n; i++) {
    const a = rand(i + 0.3) * Math.PI * 2;
    const r = Math.pow(rand(i + 77), 0.62) * S * 0.41;
    const lum = Math.round(150 + (i / n) * 70 + rand(i + 9) * 35);
    g.save();
    if (needles) {
      // A drooping branch seen from the side: twigs hang from a horizontal spine
      const x = rand(i + 0.3) * S;
      const taper = 1 - x / S;
      const y = S * 0.32 + (x / S) * S * 0.16 + (rand(i + 77) - 0.3) * S * 0.5 * (0.25 + taper * 0.75);
      g.translate(x, y);
      g.rotate(0.55 + rand(i + 5) * 0.9);
      g.fillStyle = `rgb(${lum - 12},${lum},${lum - 14})`;
      g.fillRect(-13, -2.2, 26, 4.4);
    } else {
      g.translate(S / 2 + Math.cos(a) * r, S / 2 + Math.sin(a) * r);
      g.rotate(rand(i + 5) * Math.PI);
      g.fillStyle = `rgb(${lum - 8},${lum},${lum - 30})`;
      g.beginPath();
      g.ellipse(0, 0, 13 + rand(i + 21) * 6, 7 + rand(i + 31) * 3, 0, 0, Math.PI * 2);
      g.fill();
    }
    g.restore();
  }
  const src = g.getImageData(0, 0, S, S).data;
  const data = new Uint8Array(S * S * 4);
  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) {
      const from = ((S - 1 - y) * S + x) * 4;
      const to = (y * S + x) * 4;
      const solid = src[from + 3] > 30;
      data[to] = solid ? src[from] : 176;
      data[to + 1] = solid ? src[from + 1] : 184;
      data[to + 2] = solid ? src[from + 2] : 164;
      data[to + 3] = src[from + 3];
    }
  }
  const t = new THREE.DataTexture(data, S, S);
  t.colorSpace = THREE.SRGBColorSpace;
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.anisotropy = 4;
  t.needsUpdate = true;
  return t;
}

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
}

const SHAPES: Record<'poplar' | 'plane' | 'beech' | 'birch' | 'pine' | 'bush', Shape> = {
  poplar: { lobes: [{ at: [0, 4.4, 0], r: [1.15, 2.7, 1.15], n: 34 }, { at: [0, 8.6, 0], r: [1.3, 3.6, 1.3], n: 44 }, { at: [0, 13, 0], r: [0.75, 2.7, 0.75], n: 24 }], card: 1.75, low: '#61773c', high: '#93ac52', trunk: '#75695a', trunkR: 0.24, trunkH: 9 },
  plane: { lobes: [{ at: [0, 7.4, 0], r: [3, 2.5, 3], n: 56 }, { at: [1.6, 6.2, 0.9], r: [1.9, 1.5, 1.9], n: 22 }, { at: [-1.5, 6.4, -1.1], r: [1.9, 1.6, 1.9], n: 22 }, { at: [0.2, 9.4, -0.2], r: [1.9, 1.5, 1.9], n: 20 }], card: 2.3, low: '#647d41', high: '#a3bb5f', trunk: '#a39a84', trunkR: 0.34, trunkH: 6.6, limbs: 4 },
  beech: { lobes: [{ at: [0, 6.6, 0], r: [3.4, 3, 3.4], n: 58 }, { at: [2, 5, 1.2], r: [2.2, 1.8, 2.2], n: 24 }, { at: [-2, 5.4, -0.8], r: [2.2, 1.9, 2.2], n: 24 }, { at: [0.3, 9.4, 0.2], r: [2.3, 1.9, 2.3], n: 26 }], card: 2.6, low: '#526b32', high: '#9ab857', trunk: '#6f6a5e', trunkR: 0.36, trunkH: 6, limbs: 4 },
  birch: { lobes: [{ at: [0, 5, 0], r: [1.7, 2.1, 1.7], n: 34 }, { at: [0.2, 7.9, 0], r: [1.3, 2, 1.3], n: 26 }], card: 1.7, low: '#6f8846', high: '#b2c56b', trunk: '#dcd9d0', trunkR: 0.15, trunkH: 7.4 },
  pine: { lobes: [{ at: [0.6, 6.6, 0], r: [2.3, 0.95, 2.1], n: 34 }, { at: [-0.9, 7.8, 0.5], r: [1.8, 0.85, 1.7], n: 26 }, { at: [0.5, 8.8, -0.3], r: [1.3, 0.75, 1.3], n: 16 }], card: 1.8, low: '#4d653c', high: '#7b9054', trunk: '#96694a', trunkR: 0.22, trunkH: 7.8, limbs: 3 },
  bush: { lobes: [{ at: [0, 0.75, 0], r: [1, 0.75, 1], n: 20 }, { at: [0.7, 0.55, 0.2], r: [0.7, 0.5, 0.7], n: 9 }], card: 1.05, low: '#566e36', high: '#93ad52', trunk: '#5b4a38', trunkR: 0.05, trunkH: 0.5 },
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

/** Woods, avenues, hedges and lone trees along the course, following the plan of its landscape. */
export function addTrees(ctx: DetailContext, plan: Stretch[]): (playerDistM: number) => void {
  const { biome, spline } = ctx;
  const L = spline.totalLengthM;
  const near = new Map<Species, Placed[]>();
  const far = new Map<Species, Placed[]>();
  let k = 0;
  const highest = Math.max(1, ...Array.from({ length: 40 }, (_, i) => spline.sampleAtDistance((i / 39) * L).position.y));

  const put = (sp: Species, d: number, lat: number, size = 1, orderly = false) => {
    k++;
    const abs = Math.abs(lat);
    if (d < 6 || d > L - 6 || abs > ctx.reach(d, lat) - 1) return;
    // The streets of the finish and the city belong to houses and crowds; keep the view to the sea
    if ((d > L - 290 && abs < 40) || (d > ctx.cityFromM - 12 && abs < 62)) return;
    if (biome === 'coastal' && lat > 0 && (abs > 15 || sp !== 'bush')) return;
    const wild = orderly ? 0.08 : 0.34;
    const s = size * (1 - wild / 2 + rand(k + 0.7) * wild);
    const shade = 0.82 + rand(k + 91) * 0.3;
    const warm = (rand(k + 57) - 0.4) * 0.2;
    const item: Placed = {
      distM: d,
      matrix: standAt(ctx, d, lat, rand(k + 33) * 6.28, new THREE.Vector3(s, s * (0.94 + rand(k + 3) * 0.14), s), -0.12),
      color: new THREE.Color(shade * (1 + warm), shade, shade * (1 - warm * 0.6)),
    };
    const store = abs > 34 ? far : near;
    const list = store.get(sp);
    if (list) list.push(item);
    else store.set(sp, [item]);
  };
  const along = (s: Stretch, step: number, f: (d: number, i: number) => void) => {
    let i = 0;
    for (let d = s.fromM + step / 2; d < s.toM; d += step) {
      k++;
      f(d, i++);
    }
  };
  const treeline = (d: number): Species => (spline.sampleAtDistance(d).position.y > highest * 0.72 && biome === 'alpine' && highest > 250 ? 'snowSpruce' : 'spruce');
  const forest = (d: number, r: number): Species =>
    biome === 'alpine' ? (r > 0.93 ? 'birch' : treeline(d)) : biome === 'coastal' ? (r > 0.3 ? 'pine' : 'birch') : biome === 'hills' ? (r > 0.62 ? 'spruce' : r > 0.12 ? 'beech' : 'birch') : r > 0.2 ? 'beech' : 'birch';

  plan.forEach((s, si) => {
    const edge = biome === 'coastal' ? 12 : 9.5;
    if (s.kind === 'avenue') {
      const sp: Species = biome === 'hills' ? 'beech' : s.seed > 0.45 ? 'poplar' : 'plane';
      const step = sp === 'poplar' ? 8.5 : 13;
      along(s, step, (d) => {
        for (const side of [-1, 1]) if (rand(++k + si) > 0.05) put(sp, d + (rand(k) - 0.5) * 0.8, side * (8.6 + (rand(k + 5) - 0.5) * 0.4), 1, true);
      });
    } else if (s.kind === 'wood') {
      along(s, 7.5, (d) => {
        for (const side of [-1, 1]) {
          for (let row = 0; row < 7; row++) {
            const r = rand(k * 1.9 + row);
            if (r < 0.14 + row * 0.03) continue;
            put(forest(d, rand(k + 71)), d + (rand(k + 8) - 0.5) * 7, side * (edge + 1 + row * 6.4 + rand(k + 14) * 5), biome === 'coastal' ? 0.82 : 1.02);
          }
          if (rand(k + 2) > 0.35) put('bush', d + rand(k) * 6, side * (edge - 1.6 + rand(k + 4) * 2.6), 0.9 + rand(k + 6) * 0.7);
        }
      });
    } else if (s.kind === 'hedges') {
      const both = s.seed > 0.4;
      along(s, 1.7, (d) => {
        for (const side of both ? [-1, 1] : [s.seed > 0.2 ? 1 : -1]) if (Math.sin(d * 0.05 + si) > -0.86) put('bush', d, side * (8.9 + (rand(k) - 0.5) * 0.5), 1.05, true);
      });
      along(s, 34, (d) => {
        for (const side of [-1, 1]) if (rand(++k + 5) > 0.45) put(biome === 'coastal' ? 'birch' : 'beech', d + rand(k) * 20, side * (9.6 + rand(k + 1) * 3), 0.9);
      });
    } else if (s.kind === 'village') {
      along(s, 24, (d) => {
        for (const side of [-1, 1]) if (rand(++k + 5) > 0.4) put(biome === 'alpine' ? 'spruce' : biome === 'coastal' ? 'pine' : rand(k) > 0.5 ? 'plane' : 'birch', d + 11, side * (22 + rand(k + 1) * 9), 0.8);
      });
    } else {
      // Open country: a lone tree or a small clump here and there
      along(s, 95, (d) => {
        for (const side of [-1, 1]) {
          if (rand(k + 5) < 0.35) continue;
          const lat = side * (14 + rand(k + 1) * 26);
          const n = 1 + Math.floor(rand(k + 2) * 4);
          for (let i = 0; i < n; i++) put(forest(d, rand(k + 71)), d + i * 6 + rand(k) * 5, lat + side * rand(k + 6) * 7, 0.9);
        }
      });
      along(s, 13, (d) => {
        for (const side of [-1, 1]) if (rand(++k + 3) > 0.72) put('bush', d, side * (8 + rand(k + 1) * 5), 0.7 + rand(k) * 0.5);
      });
    }

    // Field boundaries and copses far out give the horizon some depth
    if (s.kind !== 'wood' || biome === 'alpine') {
      for (const side of [-1, 1]) {
        if (biome === 'coastal' && side > 0) continue;
        if (biome === 'alpine') {
          along(s, 9, (d) => {
            for (let row = 0; row < 3; row++) if (rand(++k + 2) > (side < 0 ? 0.25 : 0.45)) put(treeline(d), d + rand(k) * 9, side * (38 + rand(k + 9) * 90), 1);
          });
        } else {
          const lat = side * (62 + rand(si + side * 3 + 20) * 46);
          const slant = (rand(si + side * 7 + 40) - 0.5) * 0.16;
          const row: Species = biome === 'boulevard' && rand(si + side + 9) > 0.5 ? 'poplar' : biome === 'coastal' ? 'pine' : 'beech';
          along(s, 9, (d) => {
            if (rand(k + 2) > 0.18) put(row, d, lat + (d - s.fromM) * slant + rand(k) * 4, 0.95);
          });
          if (rand(si + side * 5) > 0.35) {
            const mid = s.fromM + (s.toM - s.fromM) * rand(si + 60 + side);
            for (let i = 0; i < 26; i++) put(forest(mid, rand(k + 71)), mid + (rand(k) - 0.5) * 90, side * (112 + rand(k + 8) * 52), 1.1);
          }
        }
      }
    }
  });

  const leafMaps = [leafTexture(false), leafTexture(true)];
  const bark = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95 });
  const leafMats = leafMaps.map((map, i) => {
    ctx.track.texs.add(map);
    const mat = new THREE.MeshStandardMaterial({ map, vertexColors: true, alphaTest: 0.42, side: THREE.DoubleSide, roughness: 0.9, envMapIntensity: 1.15 });
    animate(mat, ctx.time, 'float wdSway = sin(wdTime * 1.3 + wdPhase * 25.0 + transformed.y * 0.35) * max(0.0, transformed.y - 1.0) * 0.012; transformed.x += wdSway; transformed.z += wdSway * 0.7;', `leaf${i}`);
    const sway = mat.onBeforeCompile;
    mat.onBeforeCompile = (shader, renderer) => {
      sway.call(mat, shader, renderer);
      shader.fragmentShader = shader.fragmentShader
        // The crown is lit as one round volume, whichever way a spray of leaves happens to face
        .replace('#include <normal_fragment_begin>', 'vec3 normal = normalize(vNormal);\nvec3 nonPerturbedNormal = normal;')
        // Smaller mip levels thin the leaves out: give the cover back, or far trees vanish
        .replace('#include <alphatest_fragment>', 'vec2 wdPx = vMapUv * 256.0;\nfloat wdMip = max(0.0, 0.5 * log2(max(dot(dFdx(wdPx), dFdx(wdPx)), dot(dFdy(wdPx), dFdy(wdPx)))));\ndiffuseColor.a *= 1.0 + wdMip * 0.22;\n#include <alphatest_fragment>');
    };
    return mat;
  });
  const full: THREE.InstancedMesh[] = [];
  const light: THREE.InstancedMesh[] = [];
  const plant = (sp: Species, items: Placed[], share: number, shadow: boolean): THREE.InstancedMesh[] => {
    const isConifer = sp === 'spruce' || sp === 'snowSpruce';
    const { leaves, wood } = isConifer ? conifer(sp === 'snowSpruce', share) : broadleaf(SHAPES[sp], share);
    const made = placeChunked(ctx, leaves, leafMats[isConifer ? 1 : 0], items, false, shadow);
    // Bark keeps its own colour
    if (sp !== 'bush') made.push(...placeChunked(ctx, wood, bark, items.map((i) => ({ distM: i.distM, matrix: i.matrix })), false, shadow));
    return made;
  };
  for (const [sp, items] of near) {
    full.push(...plant(sp, items, 1, sp !== 'bush'));
    light.push(...plant(sp, items, 0.34, false));
  }
  for (const [sp, items] of far) plant(sp, items, 0.34, false);
  // Roadside trees are drawn in full only around the rider
  return (playerDistM) => {
    for (const m of full) m.visible = Math.abs(m.userData.midM - playerDistM) < FULL_DETAIL_M;
    for (const m of light) m.visible = Math.abs(m.userData.midM - playerDistM) >= FULL_DETAIL_M;
  };
}
