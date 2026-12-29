/** Everything on a post along the road: bend chevrons, bunting, lamps, sector signs, the feed zone and the climb boards. */
import * as THREE from 'three';
import { CourseSpline } from '../engine/CourseSpline';
import type { ClimbMarkerSpec, FeedZoneSpec, SectorSignSpec } from '../engine/routeMarkers';
import { LoadedModelAsset } from './AssetManager';
import { animate, box, DetailContext, DisposeTrack, merge, Placed, placeChunked, placeSmall, standAt, standOnSlope, tinted } from './worldDetails';

export interface BendChevron {
  distM: number;
  side: 1 | -1;
  turnSign: 1 | -1;
}

/** Places chevron warning signs on the outside of sharp bends outside city limits. */
export function planBendChevrons(
  spline: CourseSpline,
  cityFromM: number,
  reach: (d: number, side: number) => number,
  isWater?: (d: number, lat: number) => boolean,
  isTaken?: (d: number, lat: number) => boolean,
  roadHalfWidth = 4.6
): BendChevron[] {
  const out: BendChevron[] = [];
  const endM = Math.min(spline.totalLengthM - 320, cityFromM - 20);
  let runCount = 0;
  let lastTurnSign: 1 | -1 | 0 = 0;
  let d = 45;
  while (d < endM) {
    const h0 = spline.sampleAtDistance(Math.max(0, d - 15)).headingRad;
    const h1 = spline.sampleAtDistance(Math.min(spline.totalLengthM, d + 15)).headingRad;
    const turn = Math.atan2(Math.sin(h1 - h0), Math.cos(h1 - h0)); // positive = left
    if (Math.abs(turn) > 0.042) {
      const turnSign: 1 | -1 = turn > 0 ? 1 : -1;
      const side: 1 | -1 = turnSign;
      if (turnSign !== lastTurnSign) runCount = 0;
      const lat = side * (roadHalfWidth + 1.4);
      const clear =
        Math.abs(lat) < reach(d, side) - 1 &&
        !isWater?.(d, lat) &&
        !isTaken?.(d, lat);
      if (clear) {
        out.push({ distM: d, side, turnSign });
        runCount++;
        lastTurnSign = turnSign;
        if (runCount >= 3) {
          runCount = 0;
          lastTurnSign = 0;
          d += 40;
          continue;
        }
        d += 18;
        continue;
      }
    } else {
      runCount = 0;
      lastTurnSign = 0;
    }
    d += 24;
  }
  return out;
}

function createChevronTexture(direction: 'left' | 'right', isAlpine: boolean): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const g = c.getContext('2d')!;
  const bg = isAlpine ? '#f8fafc' : '#facc15';
  const fg = isAlpine ? '#dc2626' : '#0f172a';
  g.fillStyle = bg;
  g.fillRect(0, 0, 128, 128);
  g.strokeStyle = fg;
  g.lineWidth = 6;
  g.strokeRect(3, 3, 122, 122);
  g.fillStyle = fg;
  g.beginPath();
  if (direction === 'left') {
    g.moveTo(92, 18);
    g.lineTo(54, 18);
    g.lineTo(22, 64);
    g.lineTo(54, 110);
    g.lineTo(92, 110);
    g.lineTo(60, 64);
  } else {
    g.moveTo(36, 18);
    g.lineTo(74, 18);
    g.lineTo(106, 64);
    g.lineTo(74, 110);
    g.lineTo(36, 110);
    g.lineTo(68, 64);
  }
  g.closePath();
  g.fill();
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** High-visibility chevron warning boards on the outside of sharp bends. */
export function addBendChevrons(ctx: DetailContext) {
  const spots = planBendChevrons(ctx.spline, ctx.cityFromM, ctx.reach, ctx.isWater, ctx.isTaken, ctx.roadHalfWidth);
  if (spots.length === 0) return;
  const isAlpine = ctx.biome === 'alpine';
  const postGeo = merge([
    tinted(box(0.08, 1.55, 0.08, 0, 0.72, -0.05), '#64748b'),
    tinted(box(0.76, 0.76, 0.05, 0, 1.38, -0.02), '#334155'),
  ]);
  const postMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.45, metalness: 0.4 });
  const faceGeo = new THREE.PlaneGeometry(0.7, 0.7).translate(0, 1.38, 0.015);
  const leftTex = createChevronTexture('left', isAlpine);
  const rightTex = createChevronTexture('right', isAlpine);
  ctx.track.texs.add(leftTex).add(rightTex);
  const leftMat = new THREE.MeshStandardMaterial({ map: leftTex, roughness: 0.4 });
  const rightMat = new THREE.MeshStandardMaterial({ map: rightTex, roughness: 0.4 });

  const allPosts: Placed[] = [];
  const leftSigns: Placed[] = [];
  const rightSigns: Placed[] = [];
  for (const spot of spots) {
    const mat = standAt(ctx, spot.distM, spot.side * (ctx.roadHalfWidth + 1.4), spot.side * 0.25);
    allPosts.push({ distM: spot.distM, matrix: mat });
    (spot.turnSign > 0 ? leftSigns : rightSigns).push({ distM: spot.distM, matrix: mat });
  }
  placeSmall(ctx, postGeo, postMat, allPosts);
  if (leftSigns.length > 0) placeSmall(ctx, faceGeo, leftMat, leftSigns);
  if (rightSigns.length > 0) placeSmall(ctx, faceGeo, rightMat, rightSigns);
}

/** Roadside pennant flagpoles fluttering near the finish and KOM approaches (never spanning the road). */
export function addRaceBunting(ctx: DetailContext, komDists: number[]) {
  const L = ctx.spline.totalLengthM;
  const dists: number[] = [];
  for (let d = Math.max(20, L - 160); d <= L - 16; d += 16) dists.push(d);
  for (const kom of komDists) {
    for (const off of [60, 40, 20]) {
      const d = kom - off;
      if (d > 20 && d < L - 20) dists.push(d);
    }
  }
  if (dists.length === 0) return;

  const poleGeo = tinted(new THREE.CylinderGeometry(0.032, 0.045, 3.2, 6).translate(0, 1.55, 0), '#cbd5e1');
  const poleMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.45, metalness: 0.4 });
  const flagGeo = new THREE.BufferGeometry();
  flagGeo.setAttribute(
    'position',
    new THREE.Float32BufferAttribute([
      0.04, 2.35, 0,
      0.04, 3.12, 0,
      0.92, 2.74, 0,
      0.04, 2.35, 0,
      0.48, 2.55, 0.03,
      0.48, 2.93, 0.03,
    ], 3)
  );
  flagGeo.computeVertexNormals();
  const flagMat = new THREE.MeshLambertMaterial({ color: '#ffffff', side: THREE.DoubleSide });
  animate(
    flagMat,
    ctx.time,
    `float wdFlex = max(0.0, transformed.x - 0.04);
     transformed.z += sin(wdTime * 6.5 + wdPhase * 17.0 + wdFlex * 4.5) * wdFlex * 0.24;
     transformed.y += cos(wdTime * 4.2 + wdPhase * 11.0) * wdFlex * 0.05;`,
    'race-bunting'
  );

  const palette = ctx.dress.bunting.map((h) => new THREE.Color(h));
  const poles: Placed[] = [];
  const flags: Placed[] = [];
  let idx = 0;
  for (const d of dists) {
    for (const side of [-1, 1] as const) {
      const lat = side * (ctx.roadHalfWidth + 1.95);
      if (Math.abs(lat) > ctx.reach(d, side) - 0.5) continue;
      const m = standAt(ctx, d, lat, side > 0 ? Math.PI : 0);
      poles.push({ distM: d, matrix: m });
      flags.push({ distM: d, matrix: m, color: palette[idx % palette.length] });
      idx++;
    }
  }
  placeSmall(ctx, poleGeo, poleMat, poles, true);
  placeSmall(ctx, flagGeo, flagMat, flags, true);
}

/** Slim street lamp; the arm points along -Z. */
export function createLampAsset(track: DisposeTrack): LoadedModelAsset {
  const geometry = merge([
    tinted(new THREE.CylinderGeometry(0.05, 0.085, 6.2, 8).translate(0, 3.1, 0), '#475569'),
    tinted(new THREE.CylinderGeometry(0.035, 0.04, 1.5, 6).rotateX(Math.PI / 2 - 0.16).translate(0, 6.28, -0.72), '#475569'),
    tinted(box(0.22, 0.09, 0.62, 0, 6.36, -1.6), '#e2e8f0'),
  ]);
  const material = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.45, metalness: 0.3 });
  track.geos.add(geometry);
  track.mats.add(material);
  return { key: 'lamp1', baseOffsetY: 0, size: new THREE.Vector3(0.3, 6.4, 1.9), parts: [{ geometry, material, localMatrix: new THREE.Matrix4() }] };
}

function createSectorSignTexture(s: SectorSignSpec): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 160;
  const g = c.getContext('2d')!;
  const bg = s.isGravel ? '#f5efe2' : '#facc15';
  const hdr = s.isGravel ? '#9a3412' : '#0f172a';
  const fg = '#0f172a';
  g.fillStyle = bg;
  g.fillRect(0, 0, 256, 160);
  g.fillStyle = hdr;
  g.fillRect(0, 0, 256, 40);
  g.strokeStyle = hdr;
  g.lineWidth = 8;
  g.strokeRect(4, 4, 248, 152);
  g.fillStyle = '#f8fafc';
  g.font = 'bold 21px "Barlow Condensed", Arial, sans-serif';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText(`${s.title} ${s.number}`, 128, 21);
  g.fillStyle = fg;
  g.font = '900 40px "Barlow Condensed", Arial, sans-serif';
  g.fillText(`${s.lengthM} M`, 128, 82);
  g.fillStyle = s.isGravel ? '#b45309' : '#0f172a';
  g.font = 'bold 30px Arial, sans-serif';
  g.fillText('★'.repeat(s.stars) + '☆'.repeat(5 - s.stars), 128, 128);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** Roadside entry signboards announcing upcoming cobble or white-gravel sectors with star ratings. */
export function addSectorSigns(ctx: DetailContext, signs: SectorSignSpec[]) {
  if (signs.length === 0) return;
  const side = ctx.biome === 'coastal' ? -1 : 1;
  const postGeo = new THREE.CylinderGeometry(0.045, 0.045, 2.25, 6);
  const boardGeo = new THREE.BoxGeometry(1.5, 0.96, 0.07);
  const postMat = new THREE.MeshStandardMaterial({ color: '#475569', roughness: 0.45, metalness: 0.5 });
  ctx.track.geos.add(postGeo).add(boardGeo);
  ctx.track.mats.add(postMat);

  for (const s of signs) {
    const lat = side * (ctx.roadHalfWidth + 1.55);
    if (Math.abs(lat) > ctx.reach(s.distM, side) - 0.5) continue;
    const ms = ctx.spline.sampleAtDistance(s.distM);
    const terrY = ctx.offsetY(lat, s.distM, ms.position.y);
    const grp = new THREE.Group();
    grp.position.copy(ms.position).addScaledVector(ms.right, lat);
    grp.position.y = ms.position.y + terrY - 0.08;
    grp.rotation.y = ms.headingRad;

    const pL = new THREE.Mesh(postGeo, postMat);
    pL.position.set(-0.52, 1.1, -0.09);
    const pR = new THREE.Mesh(postGeo, postMat);
    pR.position.set(0.52, 1.1, -0.09);
    const tex = createSectorSignTexture(s);
    const faceMat = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.42, metalness: 0.06 });
    const board = new THREE.Mesh(boardGeo, faceMat);
    board.position.set(0, 2.15, 0);
    grp.add(pL, pR, board);
    grp.userData.midM = s.distM;
    ctx.small?.push(grp);
    ctx.root.add(grp);
    ctx.track.texs.add(tex);
    ctx.track.mats.add(faceMat);
  }
}

function createFeedZoneTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 160;
  const g = c.getContext('2d')!;
  g.fillStyle = '#f8fafc';
  g.fillRect(0, 0, 256, 160);
  g.fillStyle = '#15803d';
  g.fillRect(0, 0, 256, 44);
  g.strokeStyle = '#15803d';
  g.lineWidth = 8;
  g.strokeRect(4, 4, 248, 152);
  g.fillStyle = '#f8fafc';
  g.font = 'bold 22px "Barlow Condensed", Arial, sans-serif';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText('RAVITAILLEMENT', 128, 22);
  g.fillStyle = '#0f172a';
  g.font = '900 44px "Barlow Condensed", Arial, sans-serif';
  g.fillText('FEED ZONE', 128, 92);
  g.fillStyle = '#15803d';
  g.font = 'bold 20px Arial, sans-serif';
  g.fillText('MUSETTE & BIDONS', 128, 134);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** Mid-stage UCI feed zone with green entry sign and folding team musette tables stocked with bidons. */
export function addFeedZone(ctx: DetailContext, feed: FeedZoneSpec | null) {
  if (!feed) return;
  const side = ctx.biome === 'coastal' ? -1 : 1;
  const signLat = side * (ctx.roadHalfWidth + 1.8);
  if (Math.abs(signLat) <= ctx.reach(feed.distM, side) - 0.5) {
    const postGeo = new THREE.CylinderGeometry(0.045, 0.045, 2.35, 6);
    const boardGeo = new THREE.BoxGeometry(1.5, 0.96, 0.07);
    const postMat = new THREE.MeshStandardMaterial({ color: '#475569', roughness: 0.45, metalness: 0.5 });
    const tex = createFeedZoneTexture();
    const faceMat = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.44, metalness: 0.05 });
    const ms = ctx.spline.sampleAtDistance(feed.distM);
    const grp = new THREE.Group();
    grp.position.copy(ms.position).addScaledVector(ms.right, signLat);
    grp.position.y = ms.position.y + ctx.offsetY(signLat, feed.distM, ms.position.y) - 0.08;
    grp.rotation.y = ms.headingRad;
    const pL = new THREE.Mesh(postGeo, postMat);
    pL.position.set(-0.52, 1.15, -0.09);
    const pR = new THREE.Mesh(postGeo, postMat);
    pR.position.set(0.52, 1.15, -0.09);
    const board = new THREE.Mesh(boardGeo, faceMat);
    board.position.set(0, 2.2, 0);
    grp.add(pL, pR, board);
    grp.userData.midM = feed.distM;
    ctx.small?.push(grp);
    ctx.root.add(grp);
    ctx.track.geos.add(postGeo).add(boardGeo);
    ctx.track.mats.add(postMat).add(faceMat);
    ctx.track.texs.add(tex);
  }

  const cloths = ['#0284c7', '#dc2626', '#facc15', '#16a34a'];
  const tableGeo = merge([
    tinted(box(2.2, 0.08, 0.9, 0, 0.78, 0), '#f8fafc'),
    tinted(box(2.24, 0.34, 0.94, 0, 0.59, 0), '#ffffff'),
    ...[-0.95, 0.95].flatMap((x) => [-0.36, 0.36].map((z) => tinted(box(0.06, 0.78, 0.06, x, 0.39, z), '#475569'))),
    ...[-0.75, -0.45, -0.15, 0.15, 0.45, 0.75].map((x) =>
      tinted(new THREE.CylinderGeometry(0.036, 0.036, 0.22, 6).translate(x, 0.92, 0.12), '#e2e8f0')
    ),
  ]);
  const tableMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.7 });
  const placed: Placed[] = [];
  for (let i = 0; i < 4; i++) {
    const d = feed.distM + 10 + i * 10;
    const lat = side * (ctx.roadHalfWidth + 2.6);
    if (d > ctx.spline.totalLengthM - 100 || Math.abs(lat) > ctx.reach(d, side) - 1) continue;
    placed.push({ distM: d, matrix: standOnSlope(ctx, d, lat, Math.PI / 2), color: new THREE.Color(cloths[i % cloths.length]) });
  }
  if (placed.length > 0) placeChunked(ctx, tableGeo, tableMat, placed);
  else {
    tableGeo.dispose();
    tableMat.dispose();
  }
}

function createClimbKmPostTexture(m: ClimbMarkerSpec): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 192;
  c.height = 256;
  const g = c.getContext('2d')!;
  g.fillStyle = '#f8fafc';
  g.fillRect(0, 0, 192, 256);
  // Classic yellow Grand Tour cap
  g.fillStyle = '#facc15';
  g.fillRect(0, 0, 192, 68);
  g.strokeStyle = '#0f172a';
  g.lineWidth = 8;
  g.strokeRect(4, 4, 184, 248);
  g.fillStyle = '#0f172a';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.font = '900 44px "Barlow Condensed", Arial, sans-serif';
  g.fillText(`${m.kmToSummit ?? 1} KM`, 96, 36);
  // Steepness bar color scales with upcoming average grade
  const barColor = m.gradePct >= 8 ? '#b91c1c' : m.gradePct >= 6 ? '#ea580c' : '#d97706';
  g.fillStyle = barColor;
  g.fillRect(20, 88, 152, 16);
  g.fillStyle = '#0f172a';
  g.font = '900 58px "Barlow Condensed", Arial, sans-serif';
  g.fillText(`${m.gradePct.toFixed(1)}%`, 96, 156);
  g.fillStyle = '#475569';
  g.font = 'bold 22px "Barlow Condensed", Arial, sans-serif';
  g.fillText('TO SUMMIT', 96, 206);
  g.fillStyle = '#64748b';
  g.font = 'bold 18px Arial, sans-serif';
  g.fillText(`${m.elevM.toLocaleString('en-US')} M`, 96, 232);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createSummitBoardTexture(m: ClimbMarkerSpec): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 320;
  c.height = 160;
  const g = c.getContext('2d')!;
  g.fillStyle = '#f8fafc';
  g.fillRect(0, 0, 320, 160);
  g.fillStyle = '#facc15';
  g.fillRect(0, 0, 320, 44);
  g.strokeStyle = '#0f172a';
  g.lineWidth = 8;
  g.strokeRect(4, 4, 312, 152);
  g.fillStyle = '#0f172a';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.font = '900 24px "Barlow Condensed", Arial, sans-serif';
  g.fillText(`SUMMIT · ${m.gradePct.toFixed(1)}%`, 160, 23);
  const title = m.title.length > 22 ? `${m.title.slice(0, 21).trimEnd()}…` : m.title;
  g.font = '900 32px "Barlow Condensed", Arial, sans-serif';
  g.fillText(title.toUpperCase(), 160, 78, 286);
  g.fillStyle = '#b91c1c';
  g.font = '900 42px "Barlow Condensed", Arial, sans-serif';
  g.fillText(`${m.elevM.toLocaleString('en-US')} M`, 160, 126);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** Grand Tour yellow-topped climb km-to-summit gradient posts and summit altitude boards on the opposite verge from finish markers. */
export function addClimbMarkers(ctx: DetailContext, markers: ClimbMarkerSpec[]) {
  if (markers.length === 0) return;
  const side = ctx.biome === 'coastal' ? 1 : -1;
  const lat = side * (ctx.roadHalfWidth + 1.65);

  const kmBollardGeo = new THREE.BoxGeometry(0.78, 1.12, 0.14);
  const summitPostGeo = new THREE.CylinderGeometry(0.05, 0.05, 2.35, 6);
  const summitBoardGeo = new THREE.BoxGeometry(1.75, 0.92, 0.08);
  const postMat = new THREE.MeshStandardMaterial({ color: '#334155', roughness: 0.45, metalness: 0.55 });

  let usedKm = false;
  let usedSummit = false;

  for (const m of markers) {
    if (Math.abs(lat) > ctx.reach(m.distM, side) - 0.5) continue;
    const ms = ctx.spline.sampleAtDistance(m.distM);
    const terrY = ctx.offsetY(lat, m.distM, ms.position.y);
    const grp = new THREE.Group();
    grp.position.copy(ms.position).addScaledVector(ms.right, lat);
    grp.position.y = ms.position.y + terrY - 0.06;
    grp.rotation.y = ms.headingRad;

    if (m.kind === 'km_post') {
      usedKm = true;
      const tex = createClimbKmPostTexture(m);
      const faceMat = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.48, metalness: 0.05 });
      const post = new THREE.Mesh(kmBollardGeo, faceMat);
      post.position.set(0, 0.56, 0);
      grp.add(post);
      ctx.track.texs.add(tex);
      ctx.track.mats.add(faceMat);
    } else {
      usedSummit = true;
      const pL = new THREE.Mesh(summitPostGeo, postMat);
      pL.position.set(-0.6, 1.15, -0.09);
      const pR = new THREE.Mesh(summitPostGeo, postMat);
      pR.position.set(0.6, 1.15, -0.09);
      const tex = createSummitBoardTexture(m);
      const faceMat = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.44, metalness: 0.05 });
      const board = new THREE.Mesh(summitBoardGeo, faceMat);
      board.position.set(0, 2.22, 0);
      grp.add(pL, pR, board);
      ctx.track.texs.add(tex);
      ctx.track.mats.add(faceMat);
    }
    grp.userData.midM = m.distM;
    ctx.small?.push(grp);
    ctx.root.add(grp);
  }

  if (usedKm) ctx.track.geos.add(kmBollardGeo);
  else kmBollardGeo.dispose();

  if (usedSummit) {
    ctx.track.geos.add(summitPostGeo).add(summitBoardGeo);
    ctx.track.mats.add(postMat);
  } else {
    summitPostGeo.dispose();
    summitBoardGeo.dispose();
    postMat.dispose();
  }
}
