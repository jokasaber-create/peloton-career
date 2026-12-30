import * as THREE from 'three';
import { acrossSun } from './treeShadowCards';
import type { Placed } from './worldDetails';

/** The shadow map reaches this far around the rider (see the sun in WorldBuilder). */
const REACH_M = 30;
/** After this much of a move or turn the trees are picked again; until then the choice has this much room to spare. */
const MOVE_M = 4;
const TURN_COS = Math.cos(0.05);
const FOV_DEG = 2;
const SPARE_M = MOVE_M + 4;
const AHEAD_M = 185;
/** Shadows are followed down to the ground this far below the rider: it can drop steeply beside the road. */
const BELOW_M = 25;

interface Caster {
  mesh: THREE.InstancedMesh;
  /** In order along the road. */
  items: Placed[];
  /** Round the tree at its natural size. */
  middle: THREE.Vector3;
  radius: number;
}

/**
 * Trees whose shadow can fall near the rider, picked out one by one. Whole stretches of wood went into the shadow map
 * before, hundreds of full trees of which it could hold a dozen. A tree is left out as well when its shadow falls
 * where the camera does not look: half of the map lies behind the player.
 */
export class TreeShadows {
  private readonly casters: Caster[] = [];
  private readonly right: THREE.Vector3;
  private readonly up: THREE.Vector3;
  private playerDistM = 0;
  private readonly at = new THREE.Vector3();
  private filledAt = Infinity;
  private filledFov = 0;
  private readonly filledFrom = new THREE.Vector3();
  private readonly filledLook = new THREE.Vector3();
  private readonly look = new THREE.Vector3();
  private readonly view = new THREE.Frustum();
  private readonly toView = new THREE.Matrix4();
  private readonly tree = new THREE.Vector3();
  private hadView = false;

  constructor(private readonly root: THREE.Object3D, private readonly sunDir: THREE.Vector3) {
    ({ right: this.right, up: this.up } = acrossSun(sunDir));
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
    geo.computeBoundingSphere();
    const { center, radius } = geo.boundingSphere!;
    this.casters.push({ mesh, middle: center, radius, items: [...items].sort((a, b) => a.distM - b.distM) });
  }

  moveTo(playerDistM: number, at: THREE.Vector3) {
    this.playerDistM = playerDistM;
    this.at.copy(at);
  }

  /** Once the camera stands where the picture is taken from. Without one every shadow near the rider is kept. */
  update(camera: THREE.PerspectiveCamera | null) {
    if (!this.isStale(camera)) return;
    const { playerDistM } = this;
    this.filledAt = playerDistM;
    this.hadView = camera !== null;
    if (camera) {
      camera.updateMatrixWorld();
      this.filledFrom.copy(camera.position);
      this.filledLook.copy(this.look);
      this.filledFov = camera.fov;
      this.view.setFromProjectionMatrix(this.toView.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
    }
    for (const c of this.casters) {
      const { mesh, items } = c;
      let n = 0;
      for (const it of items) {
        if (it.distM < playerDistM - AHEAD_M) continue;
        if (it.distM > playerDistM + AHEAD_M) break;
        if (this.canReach(c, it.matrix)) mesh.setMatrixAt(n++, it.matrix);
      }
      mesh.count = n;
      mesh.visible = n > 0;
      mesh.instanceMatrix.clearUpdateRanges();
      mesh.instanceMatrix.addUpdateRange(0, n * 16);
      mesh.instanceMatrix.needsUpdate = true;
    }
  }

  private isStale(camera: THREE.PerspectiveCamera | null): boolean {
    if (camera) camera.getWorldDirection(this.look);
    if (Math.abs(this.playerDistM - this.filledAt) >= MOVE_M || (camera !== null) !== this.hadView) return true;
    if (!camera) return false;
    return (
      camera.position.distanceToSquared(this.filledFrom) > MOVE_M * MOVE_M ||
      this.look.dot(this.filledLook) < TURN_COS ||
      Math.abs(camera.fov - this.filledFov) > FOV_DEG
    );
  }

  private canReach(c: Caster, m: THREE.Matrix4): boolean {
    const p = this.tree.copy(c.middle).applyMatrix4(m);
    const room = c.radius * m.getMaxScaleOnAxis() + SPARE_M;
    const { at, right, up, sunDir } = this;
    const [x, y, z] = [p.x - at.x, p.y - at.y, p.z - at.z];
    if (Math.abs(x * right.x + y * right.y + z * right.z) > REACH_M + room) return false;
    if (Math.abs(x * up.x + y * up.y + z * up.z) > REACH_M + room) return false;
    if (!this.hadView) return true;
    const fallM = Math.max(0, (y + BELOW_M) / sunDir.y);
    // Out of sight when the tree and the end of its shadow lie beyond the same edge of the picture
    for (let i = 0; i < 6; i++) {
      const { normal, constant } = this.view.planes[i];
      const above = normal.dot(p) + constant;
      if (Math.max(above, above - normal.dot(sunDir) * fallM) < -room) return false;
    }
    return true;
  }
}
