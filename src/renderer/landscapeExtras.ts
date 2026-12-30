import * as THREE from 'three';
import { landRand as rand, StageCrop, Stretch } from '../engine/landscape';
import type { StageLandscape } from '../types/game';
import { createWallMaterial, HouseLook } from './houses';
import { addLavender } from './lavender';
import { addSunflowers } from './sunflowers';
import { animate, DetailContext, groundColumns, merge, NOISE_GLSL, Placed, placeChunked, standAt, standOnSlope, tinted } from './worldDetails';

export const SEA_Y = -1.6;

const box = (w: number, h: number, d: number, x: number, y: number, z: number, c: string) => tinted(new THREE.BoxGeometry(w, h, d).translate(x, y, z), c);
const DARK = '#3b3a3a';

/** A gabled block with a few window holes, simple enough to be seen by the dozen from far away. */
export function block(w: number, h: number, d: number, x: number, y: number, z: number, wall: string, roof: string, pitch: number, yaw: number): THREE.BufferGeometry[] {
  const parts = [box(w, h + 9, d, 0, h / 2 - 4.5, 0, wall)];
  const rh = d * pitch;
  const gable = new THREE.BufferGeometry();
  const [a, b] = [w / 2, d / 2];
  const e = 0.35;
  gable.setAttribute(
    'position',
    new THREE.Float32BufferAttribute([-a, h, b + e, a, h, b + e, a, h + rh, 0, -a, h, b + e, a, h + rh, 0, -a, h + rh, 0, a, h, -b - e, -a, h, -b - e, -a, h + rh, 0, a, h, -b - e, -a, h + rh, 0, a, h + rh, 0], 3)
  );
  gable.computeVertexNormals();
  const ends = new THREE.BufferGeometry();
  ends.setAttribute('position', new THREE.Float32BufferAttribute([a, h, b, a, h, -b, a, h + rh, 0, -a, h, -b, -a, h, b, -a, h + rh, 0], 3));
  ends.computeVertexNormals();
  parts.push(tinted(gable, roof), tinted(ends, wall));
  for (const sx of [-0.25, 0.25]) for (let s = 0; s < Math.floor(h / 3); s++) parts.push(box(0.9, 1.3, d + 0.12, sx * w, 1.8 + s * 2.9, 0, DARK));
  return parts.map((g) => g.rotateY(yaw).translate(x, y, z));
}

interface TownPlan {
  houses: number;
  towers: number;
  towerH: number;
  hill: string;
  hillH: number;
}

/** A town packed round the top of its own hill, stepping down towards the edge. */
function buildHillTown(look: HouseLook, plan: TownPlan): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const top = plan.hillH;
  const heightAt = (r: number) => top * (1 - THREE.MathUtils.smoothstep(r, 12, 74));
  const rings = new THREE.RingGeometry(0.5, 92, 26, 8).rotateX(-Math.PI / 2);
  const p = rings.getAttribute('position');
  for (let i = 0; i < p.count; i++) {
    const r = Math.hypot(p.getX(i), p.getZ(i));
    p.setY(i, heightAt(r) - 46 * THREE.MathUtils.smoothstep(r, 30, 92) + (rand(i) - 0.5) * 1.4);
  }
  const land = rings.toNonIndexed();
  land.computeVertexNormals();
  parts.push(tinted(land, (x, _y, z) => new THREE.Color(plan.hill).multiplyScalar(0.82 + rand(Math.round(x / 9) + Math.round(z / 9) * 7) * 0.32)));
  for (let i = 0; i < plan.houses; i++) {
    const a = i * 2.39996;
    const r = 5.5 * Math.sqrt(i + 0.6);
    const w = 7 + rand(i + 2) * 4;
    parts.push(...block(w, 5.5 + rand(i + 5) * 4, 6 + rand(i + 8) * 2, Math.cos(a) * r, heightAt(r) - 0.6, Math.sin(a) * r, look.walls[i % look.walls.length], look.roofs[i % look.roofs.length], 0.3, Math.round(rand(i + 11) * 4) * 0.4 - 0.8));
  }
  for (let i = 0; i < plan.towers; i++) {
    const a = i * 2.1 + 0.5;
    const r = 3 + i * 4.2;
    const h = plan.towerH * (0.72 + rand(i + 30) * 0.4);
    const w = 3.6 + rand(i + 31) * 1.2;
    const [x, z] = [Math.cos(a) * r, Math.sin(a) * r];
    const y = heightAt(r);
    const wall = look.walls[(i + 1) % look.walls.length];
    parts.push(box(w, h + 6, w, x, y + h / 2 - 3, z, wall), box(w + 0.6, 0.9, w + 0.6, x, y + h, z, wall), box(1, 2, w + 0.1, x, y + h - 3, z, DARK));
    if (i % 2 === 0) parts.push(tinted(new THREE.ConeGeometry(w * 0.78, 2.6, 4).rotateY(Math.PI / 4).translate(x, y + h + 1.7, z), look.roofs[0]));
  }
  return merge(parts);
}

export function buildSailingBoat(): THREE.BufferGeometry {
  const hull = new THREE.SphereGeometry(1, 10, 5, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2).scale(1.35, 1.3, 4.6).translate(0, 0.8, 0);
  const sail = (pts: number[]) => {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
    g.computeVertexNormals();
    return tinted(g, '#fdfcf7');
  };
  return merge([
    tinted(hull, '#f5f6f7'),
    box(2.3, 0.12, 7.4, 0, 0.82, 0, '#b98d5e'),
    box(1.3, 0.6, 2.4, 0, 1.1, -0.3, '#f5f6f7'),
    box(0.12, 11.5, 0.12, 0, 6.5, 0.9, '#d6d9dc'),
    sail([0, 1.9, 0.7, 0, 1.9, -3.9, 0.35, 11.8, 0.8]),
    sail([0, 1.5, 4.5, 0, 1.7, 1.1, 0.3, 10.4, 1.05]),
  ]);
}

/** Red shed on a stone foot with its doors to the water and a jetty in front; the water lies towards +Z. */
function buildBoathouse(): THREE.BufferGeometry {
  const parts = [box(5.4, 3.4, 8.2, 0, 0, -4.1, '#6f7274'), ...block(5, 3.1, 7.8, 0, 1.7, -4.1, '#97352a', '#3d4147', 0.62, 0)];
  parts.push(box(2.6, 2.5, 0.16, 0, 2.95, -0.1, '#f8f6f0'), box(2.2, 2.3, 0.2, 0, 2.85, -0.1, '#5a4a3c'));
  // Towards the road: a small window and white corner boards
  parts.push(box(1.3, 1.1, 0.12, 0, 3.3, -8.02, '#f8f6f0'), box(1, 0.8, 0.16, 0, 3.3, -8.02, '#2a3947'));
  for (const x of [-2.5, 2.5]) for (const z of [-8, -0.2]) parts.push(box(0.2, 3.1, 0.2, x, 3.25, z, '#f8f6f0'));
  parts.push(box(1.7, 0.16, 9.5, 3.9, 1.5, 3, '#8d8375'));
  for (const z of [-1, 2.5, 7]) for (const x of [3.15, 4.65]) parts.push(box(0.18, 4.4, 0.18, x, 0, z, '#5c5348'));
  const boat = new THREE.SphereGeometry(1, 8, 4, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2).scale(0.75, 0.6, 2.2).translate(6.1, 1.05, 4.5);
  parts.push(tinted(boat, '#f1eee6'), box(1.1, 0.08, 3, 6.1, 1, 4.5, '#8a6a48'));
  return merge(parts);
}

function softTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 64;
  const g = c.getContext('2d')!;
  const img = g.createImageData(128, 64);
  for (let y = 0; y < 64; y++) {
    for (let x = 0; x < 128; x++) {
      const dx = (x - 63.5) / 64;
      const dy = (y - 36) / (y < 36 ? 36 : 28);
      const wisp = 0.75 + Math.sin(x * 0.17 + Math.sin(y * 0.2) * 1.4) * 0.25;
      const i = (y * 128 + x) * 4;
      img.data[i] = img.data[i + 1] = img.data[i + 2] = 255;
      img.data[i + 3] = 255 * Math.max(0, 1 - dx * dx) ** 1.6 * Math.max(0, 1 - dy * dy) ** 1.5 * wisp;
    }
  }
  g.putImageData(img, 0, 0);
  return new THREE.CanvasTexture(c);
}

type Extra = (ctx: DetailContext, plan: Stretch[]) => void;

const towns = (plan: TownPlan, everyM: number, latM: number, seed: number): Extra => (ctx) => {
  const L = ctx.spline.totalLengthM;
  const items: Placed[] = [];
  for (let i = 0, d = everyM * 0.42; d < L - 120; i++, d += everyM * (0.85 + rand(i + seed) * 0.4)) {
    const isSeaSide = ctx.biome === 'coastal' || ctx.biome === 'alpine';
    const wanted = isSeaSide || rand(i * 3 + seed) > 0.5 ? -1 : 1;
    // Where the road turns towards it there is no room for a town
    const side = [wanted, isSeaSide ? wanted : -wanted].find((s) => ctx.reach(d, s) > latM + 25);
    if (side === undefined) continue;
    items.push({ distM: d, matrix: standAt(ctx, d, side * latM, rand(i + 7) * 6, 0.92 + rand(i + 9) * 0.25, -2) });
  }
  placeChunked(ctx, buildHillTown(ctx.land!.houses, plan), createWallMaterial(), items);
};

/** A white village spread over the hillside, every house on its own piece of the slope. */
const slopeVillages = (everyM: number, latM: number): Extra => (ctx) => {
  const look = ctx.land!.houses;
  const shapes = [0, 1, 2].map((v) => merge(block(8 + v * 1.6, 4.6 + (v % 2) * 2.6, 6.6, 0, 0, 0, look.walls[v % look.walls.length], look.roofs[v % look.roofs.length], 0.3, 0)));
  const tower = merge([box(4, 25, 4, 0, 4.5, 0, look.walls[0]), box(4.6, 0.5, 4.6, 0, 17, 0, look.trim), box(1.2, 2.4, 4.1, 0, 14.4, 0, DARK), tinted(new THREE.ConeGeometry(3, 3, 4).rotateY(Math.PI / 4).translate(0, 18.7, 0), look.roofs[0])]);
  const homes: Placed[][] = shapes.map(() => []);
  const towers: Placed[] = [];
  let k = 0;
  for (let mid = everyM * 0.35; mid < ctx.spline.totalLengthM - 150; mid += everyM) {
    // Streets run along the slope, one above the other
    for (let row = 0; row < 5; row++) {
      const half = 44 - Math.abs(row - 2) * 9;
      for (let along = -half; along < half; along += 10.5 + rand(k + 2) * 4) {
        k++;
        const d = mid + along;
        const lat = -(latM + row * 11.5 + (rand(k + 5) - 0.5) * 3);
        if (rand(k) < 0.12 || -lat > ctx.reach(d, -1) - 8) continue;
        homes[k % shapes.length].push({ distM: d, matrix: standAt(ctx, d, lat, Math.PI / 2 + (rand(k + 7) - 0.5) * 0.35, 0.92 + rand(k + 9) * 0.25) });
      }
    }
    const lat = latM + 29;
    if (lat < ctx.reach(mid, -1) - 8) towers.push({ distM: mid, matrix: standAt(ctx, mid + 5, -lat, Math.PI / 2) });
  }
  const mat = createWallMaterial();
  shapes.forEach((g, i) => placeChunked(ctx, g, mat, homes[i]));
  placeChunked(ctx, tower, mat, towers);
};

/** Dry stone walls that hold the slope in steps. */
/** A low wall of stones laid without mortar, no two alike. */
function dryWall(len: number, color: string): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const stone = new THREE.Color(color);
  for (let row = 0; row < 3; row++) {
    for (let x = -len / 2, i = row * 20; x < len / 2; i++) {
      const w = Math.min(0.85 + rand(i) * 0.75, len / 2 - x + 0.08);
      const h = row === 0 ? 1.6 : 0.36 + rand(i + 5) * 0.12;
      parts.push(box(w, h, 0.5 + rand(i + 9) * 0.16, x + w / 2, row === 0 ? -0.5 : 0.12 + row * 0.34, 0, `#${stone.clone().multiplyScalar(0.72 + rand(i + 3) * 0.6).getHexString()}`));
      x += w;
    }
  }
  return merge(parts);
}

const terraces = (color: string, lats: number[], isDry = false): Extra => (ctx, plan) => {
  const len = 5;
  const wall = isDry ? dryWall(len, color) : merge([box(len + 0.15, 2.9, 0.6, 0, -0.4, 0, color), box(len + 0.15, 0.14, 0.7, 0, 1.08, 0, `#${new THREE.Color(color).multiplyScalar(1.12).getHexString()}`)]);
  const from = new THREE.Vector3();
  const to = new THREE.Vector3();
  const items: Placed[] = [];
  plan.forEach((s, si) => {
    if (s.kind === 'village' || (isDry && s.kind === 'wood')) return;
    for (const side of ctx.biome === 'coastal' ? [-1] : [-1, 1]) {
      if (rand(si * 3 + side) < 0.25) continue;
      lats.forEach((lat, li) => {
        const end = Math.min(s.toM - rand(si + li * 7 + 2) * 60, ctx.spline.totalLengthM - 300);
        const at = (d: number) => side * (lat + Math.sin(d * 0.018 + li + si) * 2.2);
        for (let d = s.fromM + rand(si + li * 5) * 60; d < end; d += len) {
          if (Math.abs(at(d)) > ctx.reach(d, side) - 2 || Math.abs(at(d + len)) > ctx.reach(d + len, side) - 2) continue;
          // Laid from post to post, so it follows both the bend and the slope
          from.setFromMatrixPosition(standAt(ctx, d, at(d), 0));
          to.setFromMatrixPosition(standAt(ctx, d + len, at(d + len), 0));
          const run = to.clone().sub(from);
          const turn = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, Math.atan2(-run.z, run.x), Math.atan2(run.y, Math.hypot(run.x, run.z)), 'YXZ'));
          items.push({ distM: d, matrix: new THREE.Matrix4().compose(from.clone().add(to).multiplyScalar(0.5), turn, new THREE.Vector3(run.length() / len, 1, 1)) });
        }
      });
    }
  });
  placeChunked(ctx, wall, createWallMaterial(), items);
};

/** Up on the capes the road is cut through pale rock, with a low wall towards the drop. */
const capes = (stone: string, wall: string): Extra => (ctx, plan) => {
  const L = ctx.spline.totalLengthM;
  const heights = Array.from({ length: 80 }, (_, i) => ctx.spline.sampleAtDistance((i / 79) * L).position.y);
  const lowest = Math.min(...heights);
  const capeY = lowest + (Math.max(...heights) - lowest) * 0.3;
  const len = 4;
  const parapet = merge([
    // Rough blocks of slightly different shades under a flat coping
    ...[-1.5, -0.5, 0.5, 1.5].flatMap((x, i) => [0, 1].map((row) => box(1.02, 0.5, 0.42 + rand(i + row * 4) * 0.08, x, row * 0.42 - 0.06, 0, `#${new THREE.Color(wall).multiplyScalar(0.8 + rand(i * 3 + row) * 0.26).getHexString()}`))),
    box(len + 0.04, 0.12, 0.6, 0, 0.66, 0, wall),
  ]);
  const crag = new THREE.IcosahedronGeometry(1, 3);
  const p = crag.getAttribute('position');
  for (let i = 0; i < p.count; i++) {
    const [x, y, z] = [p.getX(i), p.getY(i), p.getZ(i)];
    // The same corner is moved the same way in every face it belongs to
    const bump = 0.74 + rand(Math.round(x * 50) + Math.round(y * 50) * 3.1 + Math.round(z * 50) * 7.7) * 0.42;
    p.setXYZ(i, x * bump, Math.max(-0.4, y * bump), z * bump);
  }
  crag.computeVertexNormals();
  // Lighter on its shelves, darker in the clefts
  const rock = tinted(crag, (x, y, z) => new THREE.Color(stone).multiplyScalar(0.72 + Math.max(0, y) * 0.24 + rand(Math.round((x + z) * 6) + Math.round(y * 9)) * 0.16));
  const walls: Placed[] = [];
  const rocks: Placed[] = [];
  let k = 0;
  for (const s of plan) {
    const isOpen = s.kind === 'open' || s.kind === 'hedges';
    if (!isOpen && s.kind !== 'wood') continue;
    for (let d = s.fromM + 6; d < Math.min(s.toM - 6, L - 320); d += len) {
      k++;
      if (ctx.spline.sampleAtDistance(d).position.y < capeY) continue;
      walls.push({ distM: d, matrix: standOnSlope(ctx, d, 8.3, -Math.PI / 2) });
      // The rock comes and goes along the bank
      const size = Math.sin(d * 0.031) + 0.55;
      if (!isOpen || size < 0.15 || ctx.reach(d, -1) < 24) continue;
      const h = 1.5 + size * 1.5 + rand(k + 3) * 0.9;
      const shade = 0.9 + rand(k + 8) * 0.2;
      rocks.push({ distM: d, matrix: standAt(ctx, d, -(13.4 + rand(k) * 1.6), (rand(k + 5) - 0.5) * 0.9, new THREE.Vector3(2.3 + rand(k + 1), h, 3.4 + rand(k + 2) * 1.2), -0.1), color: new THREE.Color(shade, shade, shade) });
    }
  }
  placeChunked(ctx, parapet, createWallMaterial(), walls);
  const rockMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95 });
  rockMat.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 wdAt;').replace('#include <begin_vertex>', '#include <begin_vertex>\nwdAt = (modelMatrix * instanceMatrix * vec4(position, 1.0)).xyz;');
    shader.fragmentShader = shader.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec3 wdAt;\n${NOISE_GLSL}`).replace(
      '#include <color_fragment>',
      `#include <color_fragment>
      // Tilted beds of limestone, weathered in upright streaks, with scrub on the ledges
      float wdRun = wdAt.x + wdAt.z;
      float wdBed = wdNoise(vec2(wdRun * 0.35, wdAt.y * 3.6 + wdRun * 0.5));
      float wdStreak = wdNoise(vec2(wdRun * 3.1, wdAt.y * 0.8));
      float wdGrain = wdNoise(vec2(wdRun * 9.0, wdAt.y * 9.0));
      diffuseColor.rgb *= 0.46 + wdBed * 0.5 + wdStreak * 0.3 + wdGrain * 0.22;
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.17, 0.2, 0.07), smoothstep(0.6, 0.8, wdNoise(wdAt.xz * 0.9)) * 0.75);`
    );
  };
  rockMat.customProgramCacheKey = () => 'cape-rock';
  placeChunked(ctx, rock, rockMat, rocks);
};

/** Shared sailing boat material with gentle GPU wave roll and vertical heave. */
export function createBoatMaterial(time: { value: number }): THREE.MeshStandardMaterial {
  const mat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.6,
    side: THREE.DoubleSide,
    emissive: '#5c6470',
  });
  animate(
    mat,
    time,
    `float wdRoll = sin(wdTime * 1.15 + wdPhase * 12.0) * 0.045;
     float wdHeave = sin(wdTime * 1.45 + wdPhase * 9.0) * 0.14;
     float wdCr = cos(wdRoll);
     float wdSr = sin(wdRoll);
     vec2 wdBoatXY = vec2(transformed.x * wdCr - transformed.y * wdSr, transformed.x * wdSr + transformed.y * wdCr);
     transformed.x = wdBoatXY.x;
     transformed.y = wdBoatXY.y + wdHeave;`,
    'sailing-boat'
  );
  return mat;
}

const boats = (everyM: number, nearM: number, farM: number): Extra => (ctx) => {
  if (ctx.biome !== 'coastal') return;
  const { spline } = ctx;
  const road = Array.from({ length: 160 }, (_, i) => spline.sampleAtDistance((i / 159) * spline.totalLengthM).position);
  const items: Placed[] = [];
  for (let i = 0, d = 60; d < spline.totalLengthM + 200; i++, d += everyM * (0.5 + rand(i))) {
    const s = spline.sampleAtDistance(d);
    const at = s.position.clone().addScaledVector(s.right, nearM + (farM - nearM) * rand(i + 40) ** 1.5);
    // A bay may bend the road back across the spot
    if (road.some((q) => Math.hypot(q.x - at.x, q.z - at.z) < nearM * 0.8)) continue;
    at.y = SEA_Y;
    const size = 0.9 + rand(i + 5) * 0.7;
    items.push({ distM: Math.min(d, spline.totalLengthM), matrix: new THREE.Matrix4().compose(at, new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), rand(i + 9) * 6.28), new THREE.Vector3(size, size, size)) });
  }
  placeChunked(ctx, buildSailingBoat(), createBoatMaterial(ctx.time), items);
};

const boathouses: Extra = (ctx, plan) => {
  if (ctx.biome !== 'coastal') return;
  const items: Placed[] = [];
  plan.forEach((s, si) => {
    const n = s.kind === 'village' ? 4 : s.kind === 'open' ? 2 : 0;
    for (let i = 0; i < n; i++) {
      const d = s.fromM + ((i + 0.3 + rand(si * 5 + i) * 0.4) / n) * Math.min(150, s.toM - s.fromM);
      if (d > ctx.spline.totalLengthM - 60 || ctx.reach(d, 1) < 60) continue;
      const m = standAt(ctx, d, 40, Math.PI / 2 + (rand(si + i) - 0.5) * 0.3);
      m.elements[13] = SEA_Y - 0.6;
      items.push({ distM: d, matrix: m });
    }
  });
  placeChunked(ctx, buildBoathouse(), createWallMaterial(true), items);
};

const MIST_W = 80;
const MIST_H = 13;
/** Roughly what stands over the bed of a lake. */
const WATER_DEPTH_M = 2.2;

/** Low sheets of mist over the fields, seen flat on as the road leads towards them. */
const mist: Extra = (ctx) => {
  const { spline } = ctx;
  const tex = softTexture();
  const mat = new THREE.MeshBasicMaterial({ map: tex, color: '#f1ebe0', transparent: true, opacity: 0.6, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true });
  ctx.track.texs.add(tex);
  ctx.track.mats.add(mat);
  mat.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nattribute vec2 clear;\nvarying vec2 wdClear;').replace('#include <begin_vertex>', '#include <begin_vertex>\nwdClear = clear;');
    // Thinned out to nothing where it meets the ground, so a hillside never cuts it off
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec2 wdClear;')
      .replace('#include <alphamap_fragment>', '#include <alphamap_fragment>\ndiffuseColor.a *= smoothstep(0.0, wdClear.y, wdClear.x);');
  };
  mat.customProgramCacheKey = () => 'mist';

  const cols = groundColumns(ctx.roadHalfWidth);
  /** Height of the drawn ground, or of the water that covers it. */
  const surfaceY = (d: number, lat: number) => {
    const roadY = spline.sampleAtDistance(d).position.y;
    const at = THREE.MathUtils.clamp(lat, cols[0], cols[cols.length - 1]);
    const i = Math.max(1, cols.findIndex((c) => c >= at));
    const [a, b] = [cols[i - 1], cols[i]];
    const y = roadY + THREE.MathUtils.lerp(ctx.offsetY(a, d, roadY), ctx.offsetY(b, d, roadY), (at - a) / (b - a));
    return ctx.isWater?.(d, lat) ? y + WATER_DEPTH_M : y;
  };
  const chunks = new Map<number, THREE.BufferGeometry[]>();
  const v = new THREE.Vector3();
  const sheet = (distM: number, lat: number, yaw: number, scale: THREE.Vector3, lift: number, fadeM: number) => {
    const m = standAt(ctx, distM, lat, yaw, scale, lift);
    const g = new THREE.PlaneGeometry(MIST_W, MIST_H, 14, 1);
    const p = g.getAttribute('position');
    const clear: number[] = [];
    for (let i = 0; i < p.count; i++) {
      const across = p.getX(i) * scale.x;
      const d = Math.max(0, distM + across * Math.sin(yaw));
      const at = lat + across * Math.cos(yaw);
      v.fromBufferAttribute(p, i).applyMatrix4(m);
      clear.push(v.y - surfaceY(d, at) - 0.3, fadeM);
    }
    g.applyMatrix4(m);
    g.setAttribute('clear', new THREE.Float32BufferAttribute(clear, 2));
    const id = Math.floor(distM / 300);
    const list = chunks.get(id);
    if (list) list.push(g);
    else chunks.set(id, [g]);
  };
  let k = 0;
  for (let d = 30; d < spline.totalLengthM - 60; d += 26) {
    for (const side of [-1, 1]) {
      k++;
      // It gathers in drifts
      if (Math.sin(d * 0.006 + side * 1.3) < -0.25) continue;
      const lat = side * (40 + rand(k) * 75);
      if (Math.abs(lat) > ctx.reach(d, side) - 5) continue;
      sheet(d + rand(k + 4) * 20, lat, (rand(k + 2) - 0.5) * 0.5, new THREE.Vector3(1, 0.8 + rand(k + 6) * 0.7, 1), 1.5, 3.2);
    }
  }
  // Thickest just above the water
  for (let d = 10; ctx.isWater && d < spline.totalLengthM; d += 11) {
    for (const side of [-1, 1]) {
      const lat = side * (48 + rand(++k) * 66);
      if (ctx.isWater(d, lat)) sheet(d, lat, (rand(k + 2) - 0.5) * 0.9, new THREE.Vector3(0.8, 0.75, 1), 6.2, 5);
    }
  }
  for (const parts of chunks.values()) {
    const g = merge(parts);
    parts.forEach((q) => q.dispose());
    ctx.track.geos.add(g);
    const m = new THREE.Mesh(g, mat);
    m.userData.decoration = true;
    ctx.root.add(m);
  }
};

/** Fallen leaves in drifts along the edge of the road. */
const fallenLeaves: Extra = (ctx, plan) => {
  const quads: THREE.BufferGeometry[] = [];
  for (let i = 0; i < 22; i++) {
    const a = rand(i + 3) * 6.28;
    const r = Math.sqrt(rand(i + 50)) * 1.1;
    quads.push(tinted(new THREE.PlaneGeometry(0.1, 0.07).rotateX(-Math.PI / 2 + (rand(i + 9) - 0.5) * 0.7).rotateY(a * 3).translate(Math.cos(a) * r, 0.045 + rand(i) * 0.02, Math.sin(a) * r * 1.5), new THREE.Color().setScalar(0.75 + rand(i + 20) * 0.45).getStyle()));
  }
  const colors = ctx.land!.verge.flowers.map((h) => new THREE.Color(h));
  const items: Placed[] = [];
  let k = 0;
  plan.forEach((s) => {
    const step = s.kind === 'wood' || s.kind === 'avenue' ? 0.5 : 2;
    for (let d = s.fromM + 4; d < s.toM - 4; d += step) {
      const side = ++k % 2 ? 1 : -1;
      const lat = side * (4.15 + rand(k) ** 1.6 * 4.6);
      items.push({ distM: d, matrix: standAt(ctx, d, lat, rand(k + 2) * 6.28, 1, Math.abs(lat) < 4.8 ? 0.1 : 0), color: colors[Math.floor(rand(k + 8) * colors.length)] });
    }
  });
  placeChunked(ctx, merge(quads), new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide }), items, true);
};

const EXTRAS: Record<StageLandscape, Extra[]> = {
  tuscany: [towns({ houses: 30, towers: 6, towerH: 25, hill: '#98824a', hillH: 26 }, 1250, 132, 1)],
  riviera: [towns({ houses: 34, towers: 1, towerH: 19, hill: '#80804f', hillH: 24 }, 1700, 134, 5), terraces('#a4967a', [24, 33, 43]), capes('#8e7e63', '#dccba8'), boats(75, 110, 420)],
  fjord: [boathouses, boats(520, 130, 380)],
  sierra: [slopeVillages(1300, 66), terraces('#9c7a55', [22, 31])],
  autumn: [mist, fallenLeaves],
  basque: [terraces('#8c8878', [14.5, 27], true)],
  provence: [towns({ houses: 28, towers: 2, towerH: 22, hill: '#a89a78', hillH: 24 }, 1450, 134, 11), terraces('#cfc4ae', [20, 32], true)],
  dolomites: [terraces('#b8afa4', [20], true)],
  highlands: [mist, terraces('#6f7276', [14, 28], true)],
  flanders: [terraces('#8c6c56', [18], false)],
  pyrenees: [mist, terraces('#6c7178', [18], true)],
};

const CROPS: Record<StageCrop, Extra> = { sunflower: addSunflowers, lavender: addLavender };

/** What only this landscape has: its towns on the skyline, its boats, its mist, its crop. */
export function addLandscapeExtras(ctx: DetailContext, plan: Stretch[]) {
  if (!ctx.land) return;
  for (const add of EXTRAS[ctx.land.key]) add(ctx, plan);
  if (ctx.land.crop) CROPS[ctx.land.crop](ctx, plan);
}
