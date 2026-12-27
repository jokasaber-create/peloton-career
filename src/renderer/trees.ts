import * as THREE from 'three';
import { landRand as rand, Stretch } from '../engine/landscape';
import { plantLandscape, PutTree } from './landscapePlanting';
import { buildTree, Foliage, foliageOf, isLow, Species } from './treeShapes';
import { animate, DetailContext, Placed, placeChunked, standAt } from './worldDetails';

const FULL_DETAIL_M = 460;

/** Leaf sprays as an alpha map. Colour is kept under the transparent pixels, so edges never turn black. */
function leafTexture(kind: Foliage): THREE.DataTexture {
  const S = 256;
  const c = document.createElement('canvas');
  c.width = c.height = S;
  const g = c.getContext('2d', { willReadFrequently: true })!;
  const n = { leaves: 230, branches: 420, sprays: 1700 }[kind];
  for (let i = 0; i < n; i++) {
    const a = rand(i + 0.3) * Math.PI * 2;
    const r = Math.pow(rand(i + 77), 0.62) * S * 0.41;
    const lum = Math.round(150 + (i / n) * 70 + rand(i + 9) * 35);
    g.save();
    if (kind === 'sprays') {
      // A tuft of fine scales, all growing upwards: closed in the middle, ragged at the rim, pointed at the top
      const y = 1 - Math.pow(rand(i + 77), 0.8);
      const x = rand(i + 0.3) * 2 - 1;
      const wide = 0.4 * Math.min(1, 0.4 + (1 - y) * 2) * Math.min(1, y * 1.3 + 0.02);
      const shine = Math.round(48 + (i / n) * 40 + Math.pow(rand(i + 9), 1.6) * 150);
      g.translate(S * (0.5 + x * wide), S * (0.09 + y * 0.8));
      g.rotate(x * 0.4 + (rand(i + 5) - 0.5) * 0.7);
      g.fillStyle = `rgb(${Math.round(shine * 0.97)},${shine},${Math.round(shine * 0.86)})`;
      g.beginPath();
      g.ellipse(0, 0, 1.7 + rand(i + 21) * 1.5, 9 + rand(i + 31) * 10, 0, 0, Math.PI * 2);
      g.fill();
    } else if (kind === 'branches') {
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
      const dim = kind === 'sprays' ? 0.6 : 1;
      data[to] = solid ? src[from] : 176 * dim;
      data[to + 1] = solid ? src[from + 1] : 184 * dim;
      data[to + 2] = solid ? src[from + 2] : 164 * dim;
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

/** Woods, avenues, hedges and lone trees along the course, following the plan of its landscape. */
export function addTrees(ctx: DetailContext, plan: Stretch[]): (playerDistM: number) => void {
  const { biome, spline, land } = ctx;
  const L = spline.totalLengthM;
  const tint = new THREE.Color();
  const near = new Map<Species, Placed[]>();
  const far = new Map<Species, Placed[]>();
  let k = 0;
  const highest = Math.max(1, ...Array.from({ length: 40 }, (_, i) => spline.sampleAtDistance((i / 39) * L).position.y));

  const put: PutTree = (sp, d, lat, size = 1, orderly = false, yaw) => {
    k++;
    const abs = Math.abs(lat);
    if (d < 6 || d > L - 6 || abs > ctx.reach(d, lat) - 1 || ctx.isWater?.(d, lat)) return;
    // The streets of the finish and the city belong to houses and crowds; keep the view to the sea
    if ((d > L - 290 && abs < 40) || (d > ctx.cityFromM - 12 && abs < 62)) return;
    if (biome === 'coastal' && lat > 0 && (abs > 15 || !(land ? land.planting.seaside.includes(sp) : sp === 'bush'))) return;
    const wild = orderly ? 0.08 : 0.34;
    const s = size * (1 - wild / 2 + rand(k + 0.7) * wild);
    const shade = 0.82 + rand(k + 91) * 0.3;
    const warm = (rand(k + 57) - 0.4) * 0.2;
    const item: Placed = {
      distM: d,
      matrix: standAt(ctx, d, lat, yaw ?? rand(k + 33) * 6.28, new THREE.Vector3(s, s * (sp === 'cypress' ? 0.76 + rand(k + 3) * 0.34 : 0.94 + rand(k + 3) * 0.14), s), -0.12),
      color: new THREE.Color(shade * (1 + warm), shade, shade * (1 - warm * 0.6)),
    };
    const tints = land?.planting.tints?.[sp];
    if (tints) item.color!.multiply(tint.set(tints[Math.floor(rand(k + 19) * tints.length)]));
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

  const usual = (s: Stretch, si: number) => {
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
  };
  if (land) plantLandscape(ctx, land.planting, plan, put);
  else plan.forEach(usual);

  const bark = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95 });
  const leafMats = new Map<Foliage, THREE.MeshStandardMaterial>();
  const leafMat = (kind: Foliage) => {
    const made = leafMats.get(kind);
    if (made) return made;
    const map = leafTexture(kind);
    ctx.track.texs.add(map);
    const mat = new THREE.MeshStandardMaterial({ map, vertexColors: true, alphaTest: 0.42, side: THREE.DoubleSide, roughness: 0.9, envMapIntensity: 1.15 });
    animate(mat, ctx.time, 'float wdSway = sin(wdTime * 1.3 + wdPhase * 25.0 + transformed.y * 0.35) * max(0.0, transformed.y - 1.0) * 0.012; transformed.x += wdSway; transformed.z += wdSway * 0.7;', `leaf-${kind}`);
    const sway = mat.onBeforeCompile;
    mat.onBeforeCompile = (shader, renderer) => {
      sway.call(mat, shader, renderer);
      shader.fragmentShader = shader.fragmentShader
        // The crown is lit as one round volume, whichever way a spray of leaves happens to face
        .replace('#include <normal_fragment_begin>', 'vec3 normal = normalize(vNormal);\nvec3 nonPerturbedNormal = normal;')
        // Smaller mip levels thin the leaves out: give the cover back, or far trees vanish
        .replace('#include <alphatest_fragment>', 'vec2 wdPx = vMapUv * 256.0;\nfloat wdMip = max(0.0, 0.5 * log2(max(dot(dFdx(wdPx), dFdx(wdPx)), dot(dFdy(wdPx), dFdy(wdPx)))));\ndiffuseColor.a *= 1.0 + wdMip * 0.22;\n#include <alphatest_fragment>');
    };
    leafMats.set(kind, mat);
    return mat;
  };
  const full: THREE.InstancedMesh[] = [];
  const light: THREE.InstancedMesh[] = [];
  const plant = (sp: Species, items: Placed[], share: number, shadow: boolean): THREE.InstancedMesh[] => {
    const { leaves, wood } = buildTree(sp, share);
    const made = leaves ? placeChunked(ctx, leaves, leafMat(foliageOf(sp)), items, false, shadow) : [];
    // Bark keeps its own colour
    if (wood) made.push(...placeChunked(ctx, wood, bark, items.map((i) => ({ distM: i.distM, matrix: i.matrix })), false, shadow));
    return made;
  };
  for (const [sp, items] of near) {
    full.push(...plant(sp, items, 1, !isLow(sp)));
    light.push(...plant(sp, items, 0.34, false));
  }
  for (const [sp, items] of far) plant(sp, items, 0.34, false);
  // Roadside trees are drawn in full only around the rider
  return (playerDistM) => {
    for (const m of full) m.visible = Math.abs(m.userData.midM - playerDistM) < FULL_DETAIL_M;
    for (const m of light) m.visible = Math.abs(m.userData.midM - playerDistM) >= FULL_DETAIL_M;
  };
}
