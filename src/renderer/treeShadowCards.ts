import * as THREE from 'three';

/** One mesh of the tree as it stands unturned at its natural size, with the cut-out it is drawn through. */
export interface ShadowPart {
  geo: THREE.BufferGeometry;
  /** Red, green, blue and cover, from the bottom row up. */
  map?: { data: ArrayLike<number>; size: number };
}

export interface ShadowCard {
  geo: THREE.BufferGeometry;
  map: THREE.Texture;
}

const SIZE = 512;
const EDGE = 4;
/** The cover at which leaves are cut out, also in the picture itself. */
export const LEAF_CUT = 0.42;

/** Two directions across the sunlight, the first of them level. */
export function acrossSun(sunDir: THREE.Vector3): { right: THREE.Vector3; up: THREE.Vector3 } {
  const right = new THREE.Vector3(0, 1, 0).cross(sunDir).normalize();
  return { right, up: new THREE.Vector3().copy(sunDir).cross(right).normalize() };
}

function cutOut(map: NonNullable<ShadowPart['map']>): HTMLCanvasElement {
  const { data, size } = map;
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const g = c.getContext('2d')!;
  const img = g.createImageData(size, size);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) img.data[((size - 1 - y) * size + x) * 4 + 3] = data[(y * size + x) * 4 + 3] > LEAF_CUT * 255 ? 255 : 0;
  }
  g.putImageData(img, 0, 0);
  return c;
}

interface Tri {
  /** Across the sunlight: right and up for each corner. */
  p: number[];
  uv: number[];
  map: HTMLCanvasElement | null;
}

/** Where light and shade meet on a crown of this shape: a slanted cut through a round one, an upright one through a poplar. */
export function edgeOfLight(crown: THREE.Box3, sunDir: THREE.Vector3): THREE.Plane {
  const size = crown.getSize(new THREE.Vector3());
  const wide = (size.x + size.z) / 2;
  const normal = new THREE.Vector3(sunDir.x / wide ** 2, sunDir.y / size.y ** 2, sunDir.z / wide ** 2).normalize();
  return new THREE.Plane().setFromNormalAndCoplanarPoint(normal, crown.getCenter(new THREE.Vector3()));
}

/**
 * The outline of a tree as the sun sees it, on one card. A shadow is nothing more than that, while the hundred cards
 * of the tree itself lie five deep in the shadow map. The card stands where the shaded side of the crown begins, so the
 * leaves on the sunny side stay lit. The first part is the crown.
 */
export function shadowCard(parts: ShadowPart[], sunDir: THREE.Vector3): ShadowCard {
  const { right, up } = acrossSun(sunDir);
  const tris: Tri[] = [];
  const v = new THREE.Vector3();
  for (const { geo, map } of parts) {
    const pos = geo.getAttribute('position');
    const uv = geo.getAttribute('uv');
    const cut = map ? cutOut(map) : null;
    for (let i = 0; i < pos.count; i += 3) {
      const t: Tri = { p: [], uv: [], map: cut };
      for (let k = 0; k < 3; k++) {
        v.fromBufferAttribute(pos, i + k);
        t.p.push(v.dot(right), v.dot(up));
        if (cut) t.uv.push(uv.getX(i + k), uv.getY(i + k));
      }
      tris.push(t);
    }
  }
  const xs = tris.flatMap((t) => [t.p[0], t.p[2], t.p[4]]);
  const ys = tris.flatMap((t) => [t.p[1], t.p[3], t.p[5]]);
  const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];

  const c = document.createElement('canvas');
  c.width = c.height = SIZE;
  const g = c.getContext('2d')!;
  const room = SIZE - EDGE * 2;
  g.translate(EDGE, SIZE - EDGE);
  for (const t of tris) drawTri(g, t, t.p.map((n, i) => (i % 2 ? (-(n - y0) / (y1 - y0)) * room : ((n - x0) / (x1 - x0)) * room)));

  parts[0].geo.computeBoundingBox();
  const cut = edgeOfLight(parts[0].geo.boundingBox!, sunDir);
  const corners: number[] = [];
  const uvs: number[] = [];
  for (const [a, b] of [[0, 0], [1, 0], [1, 1], [0, 0], [1, 1], [0, 1]]) {
    v.copy(right).multiplyScalar(a ? x1 : x0).addScaledVector(up, b ? y1 : y0);
    v.addScaledVector(sunDir, -cut.distanceToPoint(v) / cut.normal.dot(sunDir));
    corners.push(v.x, v.y, v.z);
    uvs.push((a ? SIZE - EDGE : EDGE) / SIZE, (b ? SIZE - EDGE : EDGE) / SIZE);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(corners, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  return { geo, map: new THREE.CanvasTexture(c) };
}

function drawTri(g: CanvasRenderingContext2D, t: Tri, q: number[]) {
  g.save();
  g.beginPath();
  g.moveTo(q[0], q[1]);
  g.lineTo(q[2], q[3]);
  g.lineTo(q[4], q[5]);
  g.closePath();
  if (!t.map) g.fill();
  else {
    const size = t.map.width;
    const s = t.uv.map((n, i) => (i % 2 ? 1 - n : n) * size);
    const [ax, ay, bx, by] = [s[2] - s[0], s[3] - s[1], s[4] - s[0], s[5] - s[1]];
    const det = ax * by - bx * ay;
    if (Math.abs(det) > 1e-6) {
      g.clip();
      const [dx1, dy1, dx2, dy2] = [q[2] - q[0], q[3] - q[1], q[4] - q[0], q[5] - q[1]];
      const a = (dx1 * by - dx2 * ay) / det;
      const c = (dx2 * ax - dx1 * bx) / det;
      const b = (dy1 * by - dy2 * ay) / det;
      const d = (dy2 * ax - dy1 * bx) / det;
      g.transform(a, b, c, d, q[0] - a * s[0] - c * s[1], q[1] - b * s[0] - d * s[1]);
      g.drawImage(t.map, 0, 0);
    }
  }
  g.restore();
}
