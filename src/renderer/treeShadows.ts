import * as THREE from 'three';
import type { Placed } from './worldDetails';

/** The shadow map reaches this far around the rider (see the sun in WorldBuilder). */
const REACH_M = 30;
const MOVE_M = 12;
/** A tree no taller or wider than this, seen from the sun. */
const TREE_H = 24;
const TREE_R = 7;
const AHEAD_M = 185;

interface Caster {
  mesh: THREE.InstancedMesh;
  /** In order along the road. */
  items: Placed[];
}

/**
 * Trees whose shadow can fall near the rider, picked out one by one. Whole stretches of wood went into the shadow map
 * before, hundreds of full trees of which it could hold a dozen.
 */
export class TreeShadows {
  private readonly casters: Caster[] = [];
  private readonly right = new THREE.Vector3();
  private readonly up = new THREE.Vector3();
  private filledAt = Infinity;

  constructor(private readonly root: THREE.Object3D, sunDir: THREE.Vector3) {
    this.right.set(0, 1, 0).cross(sunDir).normalize();
    this.up.copy(sunDir).cross(this.right).normalize();
  }

  add(geo: THREE.BufferGeometry, mat: THREE.Material, items: Placed[]) {
    const mesh = new THREE.InstancedMesh(geo, mat, items.length);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.frustumCulled = false;
    mesh.count = 0;
    // For the shadow map only: the trees themselves are drawn elsewhere
    let count = 0;
    mesh.onBeforeRender = () => {
      count = mesh.count;
      mesh.count = 0;
    };
    mesh.onAfterRender = () => void (mesh.count = count);
    this.root.add(mesh);
    this.casters.push({ mesh, items: [...items].sort((a, b) => a.distM - b.distM) });
  }

  update(playerDistM: number, at: THREE.Vector3) {
    if (Math.abs(playerDistM - this.filledAt) < MOVE_M) return;
    this.filledAt = playerDistM;
    for (const { mesh, items } of this.casters) {
      let n = 0;
      for (const it of items) {
        if (it.distM < playerDistM - AHEAD_M) continue;
        if (it.distM > playerDistM + AHEAD_M) break;
        if (this.canReach(it.matrix, at)) mesh.setMatrixAt(n++, it.matrix);
      }
      mesh.count = n;
      mesh.visible = n > 0;
      mesh.instanceMatrix.clearUpdateRanges();
      mesh.instanceMatrix.addUpdateRange(0, n * 16);
      mesh.instanceMatrix.needsUpdate = true;
    }
  }

  private canReach(m: THREE.Matrix4, at: THREE.Vector3): boolean {
    const e = m.elements;
    const [x, y, z] = [e[12] - at.x, e[13] - at.y, e[14] - at.z];
    const room = REACH_M + MOVE_M + TREE_R;
    if (Math.abs(x * this.right.x + y * this.right.y + z * this.right.z) > room) return false;
    const foot = x * this.up.x + y * this.up.y + z * this.up.z;
    return foot < room && foot + TREE_H * this.up.y > -room;
  }
}
