import * as THREE from 'three';
import { assetUrl } from '../utils/assetUrl';
import { RIDER_MESHES } from './riderMeshes';

export type DetailLevel = keyof typeof RIDER_MESHES;
type PartName = keyof (typeof RIDER_MESHES)['near'];
export type RiderParts = Record<PartName, THREE.BufferGeometry>;

interface PartIndex {
  n: number;
  lo: number[];
  size: number;
  tris: number;
  pos: number;
  nor: number;
  index: number;
  kind: number;
  bi?: number;
  bw?: number;
  reg?: number;
}

function unpack(data: ArrayBuffer, m: PartIndex): THREE.BufferGeometry {
  const g = new THREE.BufferGeometry();
  const q = new Uint16Array(data, m.pos, m.n * 3);
  const pos = new Float32Array(m.n * 3);
  for (let i = 0; i < pos.length; i++) pos[i] = m.lo[i % 3] + (q[i] / 65535) * m.size;
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  const packed = new THREE.InterleavedBuffer(new Int8Array(data, m.nor, m.n * 4), 4);
  g.setAttribute('normal', new THREE.InterleavedBufferAttribute(packed, 3, 0, true));
  // How much of the sky a point sees, -1 to 1
  g.setAttribute('aOpen', new THREE.InterleavedBufferAttribute(packed, 1, 3, true));
  g.setAttribute('aKind', new THREE.BufferAttribute(new Uint8Array(data, m.kind, m.n), 1));
  if (m.bi !== undefined && m.bw !== undefined && m.reg !== undefined) {
    g.setAttribute('skinIndex', new THREE.BufferAttribute(new Uint8Array(data, m.bi, m.n * 4), 4));
    g.setAttribute('skinWeight', new THREE.BufferAttribute(new Uint8Array(data, m.bw, m.n * 4), 4, true));
    g.setAttribute('aLimb', new THREE.BufferAttribute(new Int16Array(data, m.reg, m.n * 3), 3, true));
  }
  g.setIndex(new THREE.BufferAttribute(new Uint16Array(data, m.index, m.tris * 3), 1));
  g.computeBoundingSphere();
  return g;
}

let loaded: Record<DetailLevel, RiderParts> | null = null;
let loading: Promise<Record<DetailLevel, RiderParts>> | null = null;

async function download(): Promise<ArrayBuffer> {
  const r = await fetch(assetUrl('assets/models/rider.bin'));
  if (!r.ok) throw new Error(`Rider model: ${r.status}`);
  return r.arrayBuffer();
}

/** Fetches the sculpted rider and bike once. Has to be done before the first rig is made. */
export function loadRiderAssets(): Promise<Record<DetailLevel, RiderParts>> {
  loading ??= download()
    .catch(download) // one more try, nobody wants a race without riders
    .then((data) => {
      const level = (l: DetailLevel) =>
        Object.fromEntries(Object.entries(RIDER_MESHES[l]).map(([name, m]) => [name, unpack(data, m)])) as RiderParts;
      loaded = { near: level('near'), mid: level('mid'), far: level('far') };
      return loaded;
    })
    .catch((e) => {
      loading = null; // so the next screen can try again
      throw e;
    });
  return loading;
}

export function riderParts(): Record<DetailLevel, RiderParts> {
  if (!loaded) throw new Error('Rider model is not loaded yet');
  return loaded;
}
