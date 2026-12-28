import * as THREE from 'three';
import { landRand as rand, Places } from '../engine/landscape';
import type { SceneryLandmark } from '../types/game';
import * as course from './courseLandmarks';
import { createWallMaterial, houseLookOf, HouseLook } from './houses';
import { block, buildSailingBoat, createBoatMaterial, SEA_Y } from './landscapeExtras';
import { DetailContext, merge, Placed, placeChunked, standAt, tinted } from './worldDetails';

const DARK = '#38352f';
const STONE = '#a59b88';

const box = (w: number, h: number, d: number, x: number, y: number, z: number, c: string) => tinted(new THREE.BoxGeometry(w, h, d).translate(x, y, z), c);
const tube = (top: number, foot: number, h: number, y: number, c: string, sides = 18) => tinted(new THREE.CylinderGeometry(top, foot, h, sides).translate(0, y + h / 2, 0), c);
const pyramid = (r: number, h: number, y: number, c: string) => tinted(new THREE.ConeGeometry(r, h, 4).rotateY(Math.PI / 4).translate(0, y + h / 2, 0), c);
const crossOn = (y: number, z: number) => [box(0.12, 1.5, 0.12, 0, y + 0.75, z, DARK), box(0.8, 0.12, 0.12, 0, y + 1.05, z, DARK)];

/** Small white church with a bell in its gable; the door is at the origin, towards +Z. */
function buildChapel(look: HouseLook): THREE.BufferGeometry {
  const wall = '#f3eee2';
  const roof = look.roofs[0];
  return merge([
    ...block(10.5, 4.6, 6, 0, 0, -5.4, wall, roof, 0.42, Math.PI / 2),
    // The front stands up above the roof and carries the bell
    box(6.4, 9.2, 0.6, 0, 1.6, 0, wall),
    box(3, 3.6, 0.6, 0, 8, 0, wall),
    pyramid(2.1, 1.2, 9.8, roof),
    box(1.1, 1.7, 0.66, 0, 8, 0, DARK),
    tinted(new THREE.CylinderGeometry(0.22, 0.42, 0.7, 10).translate(0, 7.95, 0.1), '#b08a3e'),
    ...crossOn(10.8, 0),
    box(1.7, 2.8, 0.7, 0, 1.4, 0, STONE),
    box(1.3, 2.5, 0.76, 0, 1.25, 0, '#5c4030'),
    tinted(new THREE.CylinderGeometry(0.65, 0.65, 0.7, 14).rotateX(Math.PI / 2).translate(0, 4.6, 0), DARK),
    box(7.4, 1, 3.4, 0, -0.35, 1, STONE),
  ]);
}

function buildLighthouse(look: HouseLook): THREE.BufferGeometry {
  const r = (y: number) => 2.6 - (y / 18) * 0.9;
  const parts = [tube(3.6, 4.4, 6, -5, STONE)];
  for (let i = 0; i < 5; i++) parts.push(tube(r(i * 3.6 + 3.6), r(i * 3.6), 3.6, 1 + i * 3.6, i % 2 ? '#c23a2e' : '#f7f5ef', 20));
  parts.push(tube(2.7, 2.3, 0.5, 19, '#3b4148'), tube(1.25, 1.25, 2.3, 19.5, '#ffe9a8', 10), tube(0.2, 1.8, 1.4, 21.8, '#c23a2e'));
  for (let i = 0; i < 10; i++) parts.push(box(0.08, 1, 0.08, Math.cos(i * 0.628) * 2.55, 20, Math.sin(i * 0.628) * 2.55, '#e5e7eb'));
  for (const y of [5, 12]) parts.push(box(0.8, 1.3, 5, 0, y, 0, DARK));
  parts.push(...block(8, 3.6, 5.6, 7.6, 0.6, 0, '#f7f5ef', look.roofs[0], 0.4, 0));
  return merge(parts);
}

function buildBellTower(look: HouseLook): THREE.BufferGeometry {
  const wall = look.walls[0];
  const parts = [box(5, 24, 5, 0, 9, 0, wall), box(5.6, 0.5, 5.6, 0, 15.2, 0, look.trim), box(5.6, 0.5, 5.6, 0, 21, 0, look.trim), pyramid(4, 6, 21.2, look.roofs[0]), ...crossOn(27, 0)];
  for (const x of [-1, 1]) parts.push(box(1.2, 3.2, 5.1, x, 18, 0, DARK), box(5.1, 3.2, 1.2, 0, 18, x, DARK));
  parts.push(tinted(new THREE.CylinderGeometry(1.3, 1.3, 5.2, 20).rotateX(Math.PI / 2).translate(0, 12.6, 0), '#f4f0e4'), box(0.14, 1.1, 5.3, 0, 13.1, 0, DARK), box(0.8, 0.14, 5.3, 0.35, 12.6, 0, DARK));
  return merge(parts);
}

function buildWaterTower(): THREE.BufferGeometry {
  const pale = '#ddd8cc';
  return merge([tube(2, 2.7, 22, -4, pale), tube(6.4, 2, 4.4, 18, pale, 24), tube(6.4, 6.4, 3.4, 22.4, '#e8e4da', 24), tube(0.6, 6.7, 1.7, 25.8, '#b9b3a6', 24), box(1.1, 2.2, 5.3, 0, 1.1, 0, DARK)]);
}

/** Wayside cross on steps. */
const buildCross = () => merge([box(3.4, 1.4, 3.4, 0, -0.4, 0, STONE), box(2.4, 0.45, 2.4, 0, 0.5, 0, STONE), box(1.2, 0.9, 1.2, 0, 1.1, 0, STONE), box(0.5, 5, 0.42, 0, 3.8, 0, STONE), box(2.3, 0.5, 0.42, 0, 5, 0, STONE)]);

const FALL_H = 34;

/** A crag with two falls of white water down its face, which looks towards +Z. */
function buildWaterfall(): THREE.BufferGeometry {
  const rough = (x: number, y: number) => Math.sin(x * 0.31 + y * 0.2) * 1.7 + Math.sin(x * 0.83 - y * 0.47) * 1.1 + Math.sin(y * 0.9 + x * 0.1) * 0.7;
  const height = (x: number) => FALL_H * (1 - Math.abs(x / 46) ** 2.6) + Math.sin(x * 0.4) * 1.5;
  const front = (x: number, t: number) => (1 - t) * 8 + rough(x, t * FALL_H) - (x / 46) ** 2 * 15;
  const [nx, ny, back] = [34, 13, 4];
  const g = new THREE.PlaneGeometry(1, 1, nx, ny + back);
  const p = g.getAttribute('position');
  for (let i = 0; i < p.count; i++) {
    const x = ((i % (nx + 1)) / nx - 0.5) * 92;
    const row = ny + back - Math.floor(i / (nx + 1));
    const t = Math.min(1, row / ny);
    // Behind the edge the hill runs back and down
    const behind = Math.max(0, row - ny);
    p.setXYZ(i, x, -5 + (height(x) + 5) * t - behind ** 2 * 1.6, front(x, t) - behind * 9);
  }
  const land = g.toNonIndexed();
  land.computeVertexNormals();
  const [rock, moss] = [new THREE.Color('#59626a'), new THREE.Color('#4d6a3a')];
  const parts = [
    tinted(land, (x, y) => {
      // Moss at the foot, along the ledges and over the top
      const grown = THREE.MathUtils.clamp(THREE.MathUtils.smoothstep(y, height(x) - 5, height(x)) + 1 - THREE.MathUtils.smoothstep(y, 0, 9) + Math.sin(y * 0.8 + x * 0.12) * 0.25, 0, 1);
      return rock.clone().lerp(moss, grown).multiplyScalar(0.88 + Math.sin(x * 0.7 + y * 0.25) * 0.12);
    }),
  ];
  for (const [cx, w] of [[-3, 1.7], [5.5, 0.8]]) {
    const pos: number[] = [];
    const y = (t: number) => -5 + (height(cx) + 5) * t + 0.3;
    for (let i = 0; i < 16; i++) {
      const [a, b] = [i / 16, (i + 1) / 16];
      const half = (t: number) => w * (1.5 - t * 0.8) * (0.85 + rand(Math.round(t * 16) + cx) * 0.3);
      const z = (t: number) => Math.max(front(cx - w, t), front(cx, t), front(cx + w, t)) + 0.5;
      const [l0, r0, l1, r1] = [cx - half(a), cx + half(a), cx - half(b), cx + half(b)];
      pos.push(l0, y(a), z(a), r0, y(a), z(a), r1, y(b), z(b), l0, y(a), z(a), r1, y(b), z(b), l1, y(b), z(b));
    }
    const fall = new THREE.BufferGeometry();
    fall.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    // One even light all the way down, or it would show its joints
    fall.setAttribute('normal', new THREE.Float32BufferAttribute(pos.map((_, i) => [0, 0.6, 0.8][i % 3]), 3));
    parts.push(tinted(fall, (x) => new THREE.Color('#f4f9fb').multiplyScalar(0.86 + rand(Math.round(x * 3)) * 0.14)));
    for (let i = 0; i < 5; i++) parts.push(tinted(new THREE.SphereGeometry(0.9 + rand(i + cx) * 0.9, 8, 6).scale(1.2, 0.8, 1).translate(cx + (i - 2) * w * 0.7, -0.4 + rand(i) * 0.8, front(cx, 0) + 0.8), '#eef5f7'));
  }
  return merge(parts);
}

/** Square tower with battlements beside the road, seen past the finish. */
function buildGateTower(look: HouseLook): THREE.BufferGeometry {
  const wall = look.walls[look.walls.length - 1];
  const parts = [box(7, 32, 7, 0, 9, 0, wall), box(7.8, 0.6, 7.8, 0, 21.4, 0, look.trim), box(7.8, 2.6, 7.8, 0, 26, 0, wall), box(7.2, 1.2, 7.2, 0, 24.4, 0, wall)];
  for (const x of [-3.4, -1.13, 1.13, 3.4]) for (const z of [-3.55, 3.55]) parts.push(box(1.1, 1.4, 0.7, x, 28, z, wall), box(0.7, 1.4, 1.1, z, 28, x, wall));
  for (const y of [6, 19]) parts.push(box(0.8, 2.2, 7.1, 0, y, 0, DARK), box(7.1, 2.2, 0.8, 0, y, 0, DARK));
  // A long banner on the side the riders see
  parts.push(box(2.2, 8, 0.16, 0, 13, 3.56, '#a32f28'), box(2.2, 0.8, 0.18, 0, 13, 3.57, '#ecd9a0'));
  return merge(parts);
}

const WALL_M = 7;
function buildTownWall(look: HouseLook): THREE.BufferGeometry {
  const wall = look.walls[look.walls.length - 1];
  const parts = [box(WALL_M + 0.1, 14, 1.6, 0, 1, 0, wall)];
  for (let x = -WALL_M / 2 + 0.9; x < WALL_M / 2; x += 1.75) parts.push(box(1, 1.1, 1.7, x, 8.5, 0, wall));
  return merge(parts);
}

/** How far past the line the gate stands: clear of stands and riders slowing down. */
const GATE_PAST_M = 72;

/** Two towers with walls beside them and the old town behind. Nothing spans the road, so no camera can meet it. */
function addGate(ctx: DetailContext, atM: number, mat: THREE.Material) {
  const look = houseLookOf(ctx);
  const d = atM + GATE_PAST_M;
  const towers: Placed[] = [];
  const walls: Placed[] = [];
  const homes: Placed[][] = [[], [], []];
  for (const side of [-1, 1]) {
    towers.push({ distM: d, matrix: standAt(ctx, d, side * 12, 0) });
    for (let lat = 19; lat < 90; lat += WALL_M) walls.push({ distM: d, matrix: standAt(ctx, d, side * lat, 0) });
    let k = side * 3;
    for (let row = 0; row < 4; row++) {
      for (let lat = 13 + row * 1.5; lat < 82 - row * 6; lat += 9 + rand(k) * 3) {
        k += 1.7;
        homes[Math.floor(rand(k + 4) * 3)].push({ distM: d, matrix: standAt(ctx, d + 13 + row * 13, side * lat, (rand(k + 8) - 0.5) * 0.3, 1, row * 2.6) });
      }
    }
  }
  placeChunked(ctx, buildGateTower(look), mat, towers);
  placeChunked(ctx, buildTownWall(look), mat, walls);
  homes.forEach((list, v) => placeChunked(ctx, merge(block(8 + v * 1.4, 8 + v * 2, 8, 0, 0, 0, look.walls[v % look.walls.length], look.roofs[v % look.roofs.length], 0.34, 0)), mat, list));
}

/** Boats at a stone quay, on the sea side of a coast road. */
function addHarbour(ctx: DetailContext, atM: number, mat: THREE.Material) {
  const boats: Placed[] = [];
  const quay: Placed[] = [];
  const onSea = (d: number, lat: number, yaw: number, y: number): Placed => {
    const m = standAt(ctx, d, lat, yaw);
    m.elements[13] = y;
    return { distM: d, matrix: m };
  };
  for (let i = -4; i <= 4; i++) {
    const d = atM + i * 9;
    if (d < 0) continue;
    quay.push(onSea(d, 37, Math.PI / 2, SEA_Y));
    boats.push(onSea(d + rand(i + 20) * 2, 45.5 + rand(i + 9), Math.PI / 2 + (rand(i + 30) - 0.5) * 0.12, SEA_Y));
  }
  placeChunked(ctx, merge([box(9.2, 5, 6, 0, 0, 0, '#8f8b82'), box(9.2, 0.3, 6.3, 0, 2.6, 0, '#b5afa3'), tube(0.22, 0.28, 0.7, 2.75, DARK, 8), box(1.2, 0.8, 1, 2.6, 3.1, -1.4, '#b2703a'), box(1, 0.6, 1, 2.4, 3.8, -1.3, '#4c7f94')]), mat, quay);
  placeChunked(ctx, buildSailingBoat(), createBoatMaterial(ctx.time), boats);
}

interface Site {
  /** Distance from the middle of the road, and how much room it takes. */
  lat: number;
  roomM: number;
  build: (look: HouseLook, isRed: boolean) => THREE.BufferGeometry;
  /** Turned towards the oncoming riders by this much; a right angle faces the road. */
  yaw: number;
  side: 1 | -1;
  /** Further on than usual, for things too large to stand at the line. */
  pastM?: number;
  /** From how far it has to be seen, where houses stand close to the road. */
  viewM?: number;
}

/** Laid along the road instead of standing at one spot. */
type Run = 'canal' | 'lock' | 'liftBridge' | 'dyke' | 'cableCar' | 'rockGallery';
const RUNS: Record<Run, { side: 1 | -1; nearM: number; farM: number; halfM: number }> = {
  canal: { side: 1, nearM: 11, farM: 36, halfM: course.RUN_M },
  lock: { side: 1, nearM: 11, farM: 44, halfM: course.RUN_M },
  liftBridge: { side: 1, nearM: 11, farM: 38, halfM: course.RUN_M },
  dyke: { side: -1, nearM: 12, farM: 40, halfM: course.RUN_M },
  cableCar: { side: -1, nearM: 12, farM: 130, halfM: 48 },
  rockGallery: { side: -1, nearM: 5.5, farM: 18, halfM: 48 },
};
const isRun = (kind: SceneryLandmark): kind is Run => kind in RUNS;

const SITES: Record<Exclude<SceneryLandmark, 'gate' | 'harbour' | 'roadNames' | Run>, Site> = {
  chapel: { lat: 17, roomM: 12, build: buildChapel, yaw: 0.75, side: 1 },
  lighthouse: { lat: 18, roomM: 12, build: buildLighthouse, yaw: Math.PI / 2, side: 1 },
  bellTower: { lat: 17, roomM: 8, build: buildBellTower, yaw: 0.3, side: -1 },
  waterTower: { lat: 32, roomM: 10, build: buildWaterTower, yaw: 0, side: 1 },
  waterfall: { lat: 58, roomM: 24, build: buildWaterfall, yaw: 0.9, side: -1 },
  cross: { lat: 11, roomM: 5, build: buildCross, yaw: 0.4, side: 1 },
  windmill: { lat: 21, roomM: 12, build: course.buildWindmill, yaw: 0.45, side: -1 },
  chateau: { lat: 44, roomM: 22, build: course.buildChateau, yaw: 0.85, side: -1, pastM: 30 },
  ironTower: { lat: 62, roomM: 20, build: course.buildIronTower, yaw: 0.5, side: -1, pastM: 150 },
  dome: { lat: 44, roomM: 18, build: course.buildDome, yaw: 0.7, side: 1, pastM: 60, viewM: 120 },
  fort: { lat: 66, roomM: 40, build: course.buildFort, yaw: 0.6, side: -1, pastM: 90 },
  rocks: { lat: 52, roomM: 34, build: course.buildRocks, yaw: 0.7, side: -1, pastM: 40 },
  pitHead: { lat: 34, roomM: 22, build: course.buildPitHead, yaw: 0.6, side: 1, pastM: 24 },
  brewery: { lat: 27, roomM: 17, build: course.buildBrewery, yaw: 1.1, side: 1, pastM: 20 },
  stones: { lat: 24, roomM: 17, build: course.buildStones, yaw: 0.9, side: 1 },
  abbey: { lat: 32, roomM: 20, build: course.buildAbbey, yaw: 0.7, side: 1, pastM: 45 },
  hut: { lat: 19, roomM: 14, build: course.buildHut, yaw: 1.1, side: -1 },
  shrine: { lat: 8.6, roomM: 3, build: course.buildShrine, yaw: 0.6, side: -1 },
  viaduct: { lat: 54, roomM: 28, build: course.buildViaduct, yaw: 0.55, side: -1, pastM: 34, viewM: 90 },
  observatory: { lat: 26, roomM: 16, build: course.buildObservatory, yaw: 0.45, side: -1, pastM: 18, viewM: 110 },
  castle: { lat: 36, roomM: 22, build: course.buildCastle, yaw: 0.72, side: 1, pastM: 28, viewM: 95 },
  flandersChapel: { lat: 16, roomM: 12, build: course.buildFlandersChapel, yaw: 0.72, side: 1, viewM: 85 },
  passMonument: { lat: 14, roomM: 10, build: course.buildPassMonument, yaw: 0.65, side: -1, viewM: 80 },
};
/** Just past the line it is named after, so the arch does not hide it. */
const PAST_M = 14;
const VIEW_M = 55;

type Landmarks = Places['landmarks'];
const siteOf = (l: Landmarks[number]) => (l.kind === 'gate' || l.kind === 'harbour' || l.kind === 'roadNames' || isRun(l.kind) ? undefined : SITES[l.kind]);

/** Keeps the ground of a landmark free, and the view to it from the road. */
export function takenBy(landmarks: Landmarks): DetailContext['isTaken'] {
  if (landmarks.length === 0) return undefined;
  return (distM, lat) =>
    landmarks.some((l) => {
      if (isRun(l.kind)) {
        const run = RUNS[l.kind];
        const out = lat * (l.side ?? run.side);
        return out > run.nearM - 4 && out < run.farM + 6 && Math.abs(distM - l.atM) < run.halfM + 6;
      }
      const site = siteOf(l);
      if (!site || lat * (l.side ?? site.side) < 0) return false;
      const ahead = l.atM + (site.pastM ?? PAST_M) - distM;
      return ahead > -site.roomM && ahead < (site.viewM ?? VIEW_M) && Math.abs(lat) < site.lat + site.roomM;
    });
}

/** The chapels, mills, canals and harbours that places along a course are named after. */
export function addLandmarks(ctx: DetailContext, landmarks: Landmarks) {
  if (landmarks.length === 0) return;
  const mat = createWallMaterial();
  for (const l of landmarks) {
    const site = siteOf(l);
    if (l.kind === 'gate') addGate(ctx, l.atM, mat);
    else if (l.kind === 'harbour') addHarbour(ctx, l.atM, mat);
    else if (isRun(l.kind)) {
      const side = l.side ?? RUNS[l.kind].side;
      if (l.kind === 'dyke') course.addDyke(ctx, l.atM, side, mat);
      else if (l.kind === 'cableCar') course.addCableCar(ctx, l.atM, side, mat);
      else if (l.kind === 'rockGallery') course.addRockGallery(ctx, l.atM, side, mat);
      else course.addCanal(ctx, l.atM, side, mat, l.kind === 'canal' ? undefined : l.kind);
    } else if (site) {
      const side = l.side ?? site.side;
      const d = l.atM + (site.pastM ?? PAST_M);
      const lat = side * Math.min(site.lat, ctx.reach(d, side) - 4);
      const at: Placed = { distM: d, matrix: standAt(ctx, d, lat, -side * site.yaw) };
      placeChunked(ctx, site.build(houseLookOf(ctx), ctx.land?.key === 'sierra'), mat, [at]);
      if (l.kind === 'windmill') course.addSails(ctx, at);
    }
  }
}
