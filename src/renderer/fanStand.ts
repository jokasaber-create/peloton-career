import * as THREE from 'three';
import { FanSupport } from '../engine/fans';
import type { Spectator } from './crowd';
import { box, DetailContext, merge, placeChunked, rand, standAt, standOnSlope, tinted } from './worldDetails';

/** Between the marquees and the team buses, on the side that has room on every course. */
const BEFORE_LINE_M = 127.4;
const LAT = -9.2;
const ROWS = 5;
const SEATS = 13;

/** The board on the roof with the rider's name, in the colours of his team. */
function nameBoard(fan: FanSupport): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 1024;
  c.height = 128;
  const g = c.getContext('2d')!;
  g.fillStyle = fan.accent;
  g.fillRect(0, 0, c.width, c.height);
  g.fillStyle = fan.shirt;
  g.fillRect(0, 10, c.width, c.height - 20);
  g.font = 'italic 900 88px "Barlow Condensed", Arial, sans-serif';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.lineWidth = 10;
  g.strokeStyle = '#0b0d12';
  g.strokeText(fan.name, c.width / 2, 68, 960);
  g.fillStyle = '#ffffff';
  g.fillText(fan.name, c.width / 2, 68, 960);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

/** The player's own grandstand. Returns the fans on it. */
export function addFanStand(ctx: DetailContext, fan: FanSupport): Spectator[] {
  const d = ctx.spline.totalLengthM - BEFORE_LINE_M;
  if (d < 40) return [];
  const parts: THREE.BufferGeometry[] = [];
  for (let r = 0; r < ROWS; r++) parts.push(tinted(box(12, 0.42 * (r + 1), 0.9, 0, 0.21 * (r + 1), -r * 0.9), r % 2 ? fan.shirt : fan.accent));
  parts.push(tinted(box(12.4, 0.14, 5.2, 0, 5.1, -1.9), fan.shirt));
  for (const x of [-6, 0, 6]) parts.push(tinted(box(0.12, 5.1, 0.12, x, 2.55, -4.3), '#cbd5e1'));
  const stand = standOnSlope(ctx, d, LAT, Math.PI / 2);
  placeChunked(ctx, merge(parts), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.75 }), [{ distM: d, matrix: stand }]);

  // Both ways, so that it is read on the way in and from the finish
  const board = new THREE.MeshStandardMaterial({ map: nameBoard(fan), roughness: 0.6, side: THREE.DoubleSide });
  ctx.track.texs.add(board.map!);
  placeChunked(ctx, new THREE.PlaneGeometry(12.4, 1.55).translate(0, 5.95, 0.72), board, [{ distM: d, matrix: stand }]);
  const end = new THREE.PlaneGeometry(4.6, 0.58).rotateY(Math.PI / 2);
  placeChunked(ctx, merge([end.clone().translate(6.25, 5.5, -1.9), end.rotateY(Math.PI).translate(-6.25, 5.5, -1.9)]), board, [{ distM: d, matrix: stand }]);

  return Array.from({ length: ROWS * SEATS }, (_, i) => ({ i, row: Math.floor(i / SEATS), seat: i % SEATS }))
    .filter(({ i }) => rand(i * 3.1 + 7) > 0.05)
    .map(({ i, row, seat }) => {
      const at = d - 5.4 + seat * 0.9;
      return { distM: at, matrix: standAt(ctx, at, LAT - row * 0.9, Math.PI / 2, 0.92, 0.42 * (row + 1)), luck: rand(i + 311), isFront: seat % 3 === 1, isFan: true };
    });
}
