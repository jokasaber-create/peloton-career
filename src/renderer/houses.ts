import * as THREE from 'three';
import { StageBiome } from '../types/game';
import { landRand as rand, Places, Stretch } from '../engine/landscape';
import { DetailContext, merge, NOISE_GLSL, Placed, placeChunked, standAt, tinted } from './worldDetails';

export interface HouseLook {
  walls: string[];
  roofs: string[];
  trim: string;
  shutters: string[];
  /** Roof height as a share of the depth, and how far the eaves reach out */
  pitch: number;
  eaves: number;
  storeys: [number, number];
  chalet?: boolean;
  /** Painted boards instead of masonry */
  hasBoards?: boolean;
  /** Upper floor framed in timber, painted like the shutters */
  hasTimber?: boolean;
  /** No dormers in the roof */
  isPlain?: boolean;
}

const LOOKS: Record<StageBiome, HouseLook> = {
  coastal: { walls: ['#f3efe4', '#e9c98a', '#f6f3ec', '#c9705a'], roofs: ['#a94f38', '#b65d40', '#8f4533'], trim: '#ffffff', shutters: ['#3f6f8c', '#5d7f5a'], pitch: 0.52, eaves: 0.35, storeys: [1, 1] },
  boulevard: { walls: ['#a85f48', '#b9735a', '#e6dcc6', '#96543f'], roofs: ['#4a505a', '#8c4a38', '#5a5f68'], trim: '#ece7da', shutters: ['#4f6b57', '#7d3a34', '#e6e0d0'], pitch: 0.5, eaves: 0.25, storeys: [1, 2] },
  hills: { walls: ['#9b978d', '#b3aca0', '#e4ddce', '#8c877d'], roofs: ['#454b55', '#535963', '#3d434c'], trim: '#e9e4d8', shutters: ['#7a3b32', '#3f5b6b', '#5b6b45'], pitch: 0.5, eaves: 0.25, storeys: [1, 2] },
  alpine: { walls: ['#efe9dc', '#e6dfd0'], roofs: ['#6a5445', '#5a4a3f', '#75665a'], trim: '#f3eee2', shutters: ['#8a3a2e', '#46603f'], pitch: 0.3, eaves: 1.1, storeys: [2, 2], chalet: true },
};
const GLASS = '#2a3947';
const GLASS_C = new THREE.Color(GLASS);
const GLASS_LIN = `vec3(${GLASS_C.r.toFixed(4)}, ${GLASS_C.g.toFixed(4)}, ${GLASS_C.b.toFixed(4)})`;
/** Walls carry on this far below the door, so nothing floats on a slope. */
const FOOT = 6.5;

const box = (w: number, h: number, d: number, x: number, y: number, z: number, c: string) => tinted(new THREE.BoxGeometry(w, h, d).translate(x, y, z), c);

function shade(hex: string, k: number): string {
  return `#${new THREE.Color(hex).multiplyScalar(k).getHexString()}`;
}

/** Pitched roof laid in courses of slightly different tiles; the ridge runs along X. */
function roof(w: number, d: number, h: number, y: number, eaves: number, color: string, wall: string, seed: number): THREE.BufferGeometry[] {
  const out: THREE.BufferGeometry[] = [];
  const run = d / 2 + eaves;
  const drop = (h * eaves) / (d / 2);
  const slope = Math.atan2(h + drop, run);
  const len = Math.hypot(h + drop, run);
  const rows = 6;
  for (const s of [-1, 1]) {
    for (let i = 0; i < rows; i++) {
      const t = (i + 0.5) / rows;
      out.push(
        tinted(
          new THREE.BoxGeometry(w + eaves * 2, 0.14, len / rows + 0.05).rotateX(s * (slope + 0.03)).translate(0, y + h - (h + drop) * t + 0.08, s * run * t),
          shade(color, 0.86 + rand(seed + i * 3 + s) * 0.24)
        )
      );
    }
  }
  const gable = new THREE.BufferGeometry();
  const x = w / 2;
  gable.setAttribute('position', new THREE.Float32BufferAttribute([x, y, d / 2, x, y, -d / 2, x, y + h, 0, -x, y, -d / 2, -x, y, d / 2, -x, y + h, 0], 3));
  gable.computeVertexNormals();
  out.push(tinted(gable, wall));
  return out;
}

function windowAt(x: number, y: number, z: number, look: HouseLook, shutter: string, w = 0.95, h = 1.2): THREE.BufferGeometry[] {
  return [
    box(w + 0.2, h + 0.2, 0.08, x, y, z, look.trim),
    box(w, h, 0.1, x, y, z + 0.015, GLASS),
    box(0.06, h, 0.12, x, y, z + 0.02, look.trim),
    box(w + 0.3, 0.09, 0.2, x, y - h / 2 - 0.1, z + 0.05, look.trim),
    ...[-1, 1].map((s) => box(0.42, h + 0.1, 0.07, x + s * (w / 2 + 0.32), y, z + 0.02, shutter)),
  ];
}

const AWNINGS = ['#a8322d', '#2f6b4f', '#2d5a8c', '#c98a2b'];

/** One house with its front towards +Z and its doorstep at the origin. */
function buildHouse(look: HouseLook, slot: number, seed: number): { geo: THREE.BufferGeometry; width: number } {
  const v = slot + seed * 5;
  // Of six in a village one turns its gable to the road, one has a lower wing and one a shop
  const isGabled = slot === 1 || (slot === 5 && look.chalet === true);
  const hasWing = slot === 3;
  const isShop = slot === 4 && !look.chalet;
  const wall = look.walls[v % look.walls.length];
  const roofC = look.roofs[(v * 2 + 1) % look.roofs.length];
  const shutter = look.shutters[v % look.shutters.length];
  const storeys = look.storeys[0] + (v % (look.storeys[1] - look.storeys[0] + 1));
  const w = isGabled ? 7.6 + rand(v + 4) * 1.2 : 8.4 + rand(v + 4) * 4.2;
  const d = isGabled ? 10 + rand(v + 8) * 2 : 6.8 + rand(v + 8) * 1.4;
  const wallH = 0.35 + storeys * 2.75;
  const rh = (isGabled ? w : d) * look.pitch;
  const parts: THREE.BufferGeometry[] = [
    box(w, wallH + FOOT, d, 0, (wallH - FOOT) / 2, -d / 2, wall),
    box(w + 0.1, 0.45 + FOOT, d + 0.1, 0, (0.45 - FOOT) / 2, -d / 2, shade(wall, 0.62)),
    ...(isGabled ? roof(d, w, rh, wallH, look.eaves, roofC, look.chalet ? '#8a6444' : wall, v).map((g) => g.rotateY(Math.PI / 2)) : roof(w, d, rh, wallH, look.eaves, roofC, look.chalet ? '#8a6444' : wall, v)).map((g) =>
      g.translate(0, 0, -d / 2)
    ),
    box(0.75, 1.7, 0.75, w * (isGabled ? 0.16 : 0.3), wallH + rh * 0.95, -d * 0.45, look.chalet ? '#d8d0c0' : shade(wall, 0.8)),
    box(0.9, 0.14, 0.9, w * (isGabled ? 0.16 : 0.3), wallH + rh * 0.95 + 0.9, -d * 0.45, '#5a5550'),
  ];
  if (look.chalet) {
    parts.push(box(w + 0.16, 2.75, d + 0.16, 0, wallH - 1.37, -d / 2, '#8a6444'));
    // Balcony with flower boxes
    parts.push(box(w * 0.92, 0.12, 1.15, 0, 3.0, 0.55, '#6d4e35'), box(w * 0.92, 0.1, 0.08, 0, 3.95, 1.08, '#6d4e35'));
    for (let x = -w * 0.44; x <= w * 0.44; x += 0.32) parts.push(box(0.1, 0.85, 0.05, x, 3.5, 1.08, '#7a583c'));
    parts.push(box(w * 0.8, 0.2, 0.24, 0, 4.08, 1.12, '#5b7d3a'), box(w * 0.78, 0.12, 0.26, 0, 4.2, 1.12, '#c4312f'));
  }
  if (hasWing) {
    // Set back a little, one floor high
    const [ww, wd] = [4.4, d * 0.72];
    const x = w / 2 + ww / 2 - 0.05;
    parts.push(box(ww, 2.9 + FOOT, wd, x, (2.9 - FOOT) / 2, -d + wd / 2, wall));
    parts.push(...roof(ww, wd, wd * look.pitch, 2.9, Math.min(0.3, look.eaves), roofC, wall, v + 3).map((g) => g.translate(x, 0, -d + wd / 2)));
    parts.push(...windowAt(x, 1.6, -d + wd + 0.02, look, shutter, 0.8, 1));
  }
  if (isShop) {
    // A striped awning over the pavement
    const stripe = AWNINGS[v % AWNINGS.length];
    for (let i = 0; i < 8; i++) parts.push(tinted(new THREE.BoxGeometry((w * 0.84) / 8, 0.05, 1.3).rotateX(0.34).translate(((i + 0.5) / 8 - 0.5) * w * 0.84, 2.72, 0.6), i % 2 ? '#f3efe6' : stripe));
  }
  if (isGabled && rh > 1.9) parts.push(...windowAt(0, wallH + Math.min(1, rh * 0.32), 0.02, look, shutter, 0.7, 0.9));
  const cols = isGabled ? 2 : w > 10.4 ? 4 : 3;
  const door = v % cols;
  for (let s = 0; s < storeys; s++) {
    for (let i = 0; i < cols; i++) {
      const x = ((i + 0.5) / cols - 0.5) * (w - 0.8);
      if (s === 0 && i === door) {
        parts.push(box(1.35, 2.3, 0.08, x, 1.15, 0.02, look.trim), box(1.08, 2.12, 0.1, x, 1.06, 0.04, shutter), box(1.7, 0.2, 0.7, x, 0.05, 0.35, '#a5a096'));
      } else parts.push(...windowAt(x, 1.75 + s * 2.75, look.chalet && s > 0 ? 0.1 : 0.02, look, shutter));
    }
  }
  if (look.hasTimber && storeys > 1) {
    const [y, h] = [3.2, wallH - 3.2];
    for (let i = 0; i <= cols * 2; i++) if (i % 2 === 0 || storeys > 2) parts.push(box(0.2, h, 0.08, (i / (cols * 2) - 0.5) * (w - 0.2), y + h / 2, 0.03, shutter));
    for (const yy of [y, y + h - 0.1]) parts.push(box(w, 0.2, 0.09, 0, yy, 0.03, shutter));
    for (const side of [-1, 1]) {
      for (const z of [0.02, 0.5, 0.98]) parts.push(box(0.08, h, 0.2, side * (w / 2 + 0.03), y + h / 2, -d * z, shutter));
      for (const yy of [y, y + h - 0.1]) parts.push(box(0.09, 0.2, d, side * (w / 2 + 0.03), yy, -d / 2, shutter));
    }
    // Corner stones on the ground floor
    for (const x of [-1, 1]) for (let q = 0; q < 4; q++) parts.push(box(q % 2 ? 0.45 : 0.7, 0.6, 0.09, x * (w / 2 - 0.25), 0.55 + q * 0.67, 0.02, look.trim));
  }
  // Windows in the gables, seen as the road approaches
  for (const side of [-1, 1]) {
    for (let s = 0; s < storeys; s++) {
      for (const z of [-0.28, -0.72]) {
        parts.push(box(0.1, 1.35, 1.1, side * (w / 2 + (look.chalet && s > 0 ? 0.08 : 0)), 1.75 + s * 2.75, d * z, look.trim), box(0.13, 1.15, 0.9, side * (w / 2 + (look.chalet && s > 0 ? 0.08 : 0)), 1.75 + s * 2.75, d * z, GLASS));
      }
    }
    if (rh > 2.6 && !isGabled) parts.push(box(0.1, 1.1, 0.95, (side * w) / 2, wallH + rh * 0.34, -d / 2, look.trim), box(0.13, 0.9, 0.75, (side * w) / 2, wallH + rh * 0.34, -d / 2, GLASS));
  }
  // Dormers on the taller roofs
  if (!look.chalet && !look.isPlain && !isGabled && v % 3 !== 1) {
    for (const x of [-w * 0.24, w * 0.12]) {
      parts.push(box(1.3, 1.25, 1.7, x, wallH + rh * 0.42, -d * 0.16 - 0.5, wall), box(0.8, 0.8, 0.1, x, wallH + rh * 0.45, -d * 0.16 + 0.36, GLASS), box(1.6, 0.12, 2.1, x, wallH + rh * 0.42 + 0.68, -d * 0.16 - 0.45, shade(roofC, 0.9)));
    }
  }
  return { geo: merge(parts), width: w + (hasWing ? 8.4 : 0) };
}

function buildChurch(look: HouseLook): THREE.BufferGeometry {
  const wall = look.chalet ? '#f1ece0' : look.walls[look.walls.length > 2 ? 2 : 0];
  const top = look.roofs[0];
  const parts: THREE.BufferGeometry[] = [
    // Nave behind, tower in front
    box(7, 6 + FOOT, 15, 0, (6 - FOOT) / 2, -11.5, wall),
    ...roof(15, 7, 4.2, 6, 0.3, top, wall, 5).map((g) => g.rotateY(Math.PI / 2).translate(0, 0, -11.5)),
    box(4.4, 14 + FOOT, 4.4, 0, (14 - FOOT) / 2, -2.2, wall),
    box(4.8, 0.3, 4.8, 0, 14.1, -2.2, look.trim),
    tinted(new THREE.ConeGeometry(3.3, 8.5, 4).rotateY(Math.PI / 4).translate(0, 18.4, -2.2), top),
    box(0.1, 1.5, 0.1, 0, 23.2, -2.2, '#d6b24a'),
    box(0.75, 0.1, 0.1, 0, 23.4, -2.2, '#d6b24a'),
    box(1.9, 3, 0.1, 0, 1.5, 0.02, look.trim),
    box(1.5, 2.7, 0.14, 0, 1.35, 0.03, '#5c4030'),
  ];
  for (const s of [-1, 1]) {
    for (let i = 0; i < 4; i++) parts.push(box(0.12, 2.8, 1.1, s * 3.5, 3.4, -6.4 - i * 3.3, GLASS));
    parts.push(box(0.12, 1.9, 1.1, s * 2.2, 11.8, -2.2, '#39332d'));
  }
  parts.push(box(1.1, 1.9, 0.12, 0, 11.8, 0, '#39332d'), tinted(new THREE.CylinderGeometry(0.85, 0.85, 0.12, 20).rotateX(Math.PI / 2).translate(0, 8.9, 0.02), '#f4f0e4'));
  return merge(parts);
}

function buildBarn(look: HouseLook): THREE.BufferGeometry {
  const wall = look.chalet ? '#7a5a40' : shade(look.walls[0], 0.86);
  return merge([
    box(15, 3.6 + FOOT, 8, 0, (3.6 - FOOT) / 2, -4, wall),
    ...roof(15, 8, 3.2, 3.6, 0.4, look.roofs[1], wall, 9).map((g) => g.translate(0, 0, -4)),
    box(3.4, 3, 0.1, -2, 1.5, 0.03, '#5b4433'),
    box(0.12, 3, 0.14, -2, 1.5, 0.05, '#3b2c21'),
    ...[3, 5.4].map((x) => box(1, 0.7, 0.1, x, 2.3, 0.02, GLASS)),
  ]);
}

/** Vertex-coloured walls and roofs, softly weathered in the shader, boarded or in courses of stone; window panes catch the sky. */
export function createWallMaterial(hasBoards = false): THREE.MeshStandardMaterial {
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.82, side: THREE.DoubleSide });
  mat.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 wdObj;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nwdObj = position;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\nvarying vec3 wdObj;\n${NOISE_GLSL}`)
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        // Stained, slightly uneven walls, darker towards the ground. Only tones: relief would run across doors and shutters
        vec2 wdW = vec2(wdObj.x + wdObj.z, wdObj.y);
        vec2 wdB = ${hasBoards ? 'vec2(floor(wdW.x / 4.5), wdW.y / 0.2)' : 'vec2(wdW.x / 0.5 + step(0.5, fract(wdW.y / 0.44)) * 0.5, wdW.y / 0.22)'};
        float wdNear = 1.0 - smoothstep(18.0, 45.0, vViewPosition.z);
        float wdIsGlass = 1.0 - smoothstep(0.012, 0.026, length(vColor.rgb - ${GLASS_LIN}));
        float wdStoneV = (wdHash(floor(wdB)) - 0.5) * 0.11 * wdNear;
${hasBoards ? '        wdStoneV -= smoothstep(0.78, 0.95, fract(wdB.y)) * 0.18 * wdNear;\n' : ''}        float wdTone = 0.86 + wdNoise(wdW * vec2(0.9, 0.35)) * 0.16 + wdNoise(wdW * 5.0) * 0.07 + wdStoneV - 0.14 * (1.0 - smoothstep(0.0, 1.6, wdObj.y));
        diffuseColor.rgb *= mix(wdTone, 1.0, wdIsGlass);`
      )
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(roughnessFactor, 0.16, wdIsGlass);');
  };
  mat.customProgramCacheKey = () => (hasBoards ? 'house-boards-v2' : 'house-v2');
  return mat;
}

export const houseLookOf = (ctx: DetailContext): HouseLook => ctx.land?.houses ?? LOOKS[ctx.biome];

/** Villages with a church, and the odd farm out in the fields, built in the style of the region. Returns per-frame shadow caster culler. */
export function addHouses(ctx: DetailContext, plan: Stretch[], towns: Places['towns'] = []): (playerDistM: number) => void {
  const { biome, spline } = ctx;
  const L = spline.totalLengthM;
  const look = houseLookOf(ctx);
  const VARIANTS = 6;
  const houses = Array.from({ length: VARIANTS }, (_, v) => buildHouse(look, v, ctx.dress.seed));
  const nearHomes: Placed[][] = houses.map(() => []);
  const farHomes: Placed[][] = houses.map(() => []);
  const churches: Placed[] = [];
  const barns: Placed[] = [];
  const walls: Placed[] = [];
  const place = (list: Placed[], d: number, side: number, lat: number, turn = 0, room = 14) => {
    if (d < 25 || d > L - 300 || d > ctx.cityFromM - 25 || lat + room > ctx.reach(d, side) || ctx.isWater?.(d, side * lat) || ctx.isTaken?.(d, side * lat)) return false;
    list.push({ distM: d, matrix: standAt(ctx, d, side * lat, (side > 0 ? -Math.PI / 2 : Math.PI / 2) + turn) });
    return true;
  };
  const placeHome = (v: number, d: number, side: number, lat: number, turn = 0, room = 14) => {
    const bucket = Math.abs(lat) <= 18 ? nearHomes[v] : farHomes[v];
    return place(bucket, d, side, lat, turn, room);
  };
  plan.forEach((s, si) => {
    for (const side of [-1, 1]) {
      if (biome === 'coastal' && side > 0) continue;
      const key = si * 13 + side * 5;
      if (s.kind === 'village') {
        const mid = (s.fromM + s.toM) / 2;
        let i = 0;
        for (let d = s.fromM + 8 + rand(key) * 8; d < s.toM - 6; i++) {
          if (side < 0 && !churches.some((c) => c.distM > s.fromM && c.distM < s.toM) && d > mid - 12) {
            if (place(churches, d + 7, side, 13, 0, 22)) {
              d += 20;
              continue;
            }
          }
          const v = Math.floor(rand(key + i * 2.3) * VARIANTS);
          const w = houses[v].width;
          // Some stand at the pavement, others behind a small front garden
          const lat = rand(key + i * 3.1) > 0.45 ? 9.6 : 12.4 + rand(key + i) * 2.5;
          placeHome(v, d + w / 2, side, lat, (rand(key + i * 7) - 0.5) * 0.06);
          if (lat > 12) for (let x = 1; x < w; x += 2) place(walls, d + x, side, 9.4, 0, 2);
          if (rand(key + i * 5) > 0.55) placeHome((v + 2) % VARIANTS, d + w / 2, side, 31 + rand(key + i * 9) * 9, rand(key + i) * 3);
          d += w + 1.5 + Math.pow(rand(key + i * 11), 2) * 11;
        }
      } else if (s.kind !== 'wood' && rand(key + 3) > 0.45) {
        const d = s.fromM + (s.toM - s.fromM) * (0.3 + rand(key + 6) * 0.4);
        // A farm stands behind its crop, not in it
        const lat = (ctx.land?.crop ? 66 : 27) + rand(key + 9) * 16;
        const v = Math.floor(rand(key + 12) * VARIANTS);
        if (placeHome(v, d, side, lat, 0.2)) place(barns, d + 17, side, lat + 5, -0.9);
      }
    }
  });
  // A finish in town: streets of houses rise behind the stands
  for (const t of towns) {
    for (const side of biome === 'coastal' ? [-1] : [-1, 1]) {
      [23, 38].forEach((street, row) => {
        for (let d = Math.max(t.fromM, L - 300) + row * 6, i = 0; d < Math.min(t.toM, L - 8); i++) {
          const v = Math.floor(rand(i * 2.3 + side * 7 + row * 31) * VARIANTS);
          const w = houses[v].width;
          const lat = side * (street + rand(i + row * 9 + side) * 3);
          if (Math.abs(lat) + 10 < ctx.reach(d + w / 2, side) && !ctx.isWater?.(d, lat)) {
            farHomes[v].push({ distM: d + w / 2, matrix: standAt(ctx, d + w / 2, lat, side > 0 ? -Math.PI / 2 : Math.PI / 2) });
          }
          d += w + 0.6 + rand(i * 3 + side) ** 3 * 9 + row * 5;
        }
      });
    }
  }
  const mat = createWallMaterial(look.hasBoards);
  const shadowCasters: THREE.InstancedMesh[] = [];
  houses.forEach((h, v) => {
    if (nearHomes[v].length > 0) shadowCasters.push(...placeChunked(ctx, h.geo, mat, nearHomes[v], false, false));
    if (farHomes[v].length > 0) placeChunked(ctx, h.geo, mat, farHomes[v], false, false);
  });
  if (churches.length > 0) shadowCasters.push(...placeChunked(ctx, buildChurch(look), mat, churches, false, false));
  placeChunked(ctx, buildBarn(look), mat, barns);
  placeChunked(ctx, merge([box(2.05, 0.8 + FOOT, 0.3, 0, (0.8 - FOOT) / 2, 0, shade(look.walls[0], 0.8)), box(2.05, 0.1, 0.4, 0, 0.84, 0, '#b5afa3')]), mat, walls);
  return (playerDistM: number) => {
    for (let i = 0; i < shadowCasters.length; i++) {
      shadowCasters[i].castShadow = Math.abs(shadowCasters[i].userData.midM - playerDistM) < 185;
    }
  };
}
