import * as THREE from 'three';
import { Leanness, setLeanness } from './leanShading';

interface Entry {
  mat: THREE.Material;
  /** One of every way it is drawn: each needs a shader of its own. */
  kinds: Map<string, THREE.Object3D>;
  programs: Program[];
}
interface Program {
  isReady: () => boolean;
}

/** No more than this many materials wait for their shaders at a time, so the driver never gets them in one heap. */
const MAX_WAITING = 6;
/** A driver that never says it is ready. */
const PATIENCE_TICKS = 600;

const kindOf = (o: THREE.Object3D) => {
  const inst = o as THREE.InstancedMesh;
  return [Boolean(inst.isInstancedMesh), Boolean(inst.instanceColor), Boolean((o as THREE.SkinnedMesh).isSkinnedMesh)].join();
};

/**
 * Makes the surfaces plainer or richer in the middle of a race. Every new shader is ordered first and used once the
 * driver has it ready, one shader a frame, so the picture never stops for it.
 */
export class LeanSwap {
  private readonly queue: Entry[] = [];
  private waiting: Entry[] = [];
  private stuckTicks = 0;

  constructor(private readonly renderer: THREE.WebGLRenderer, private readonly scene: THREE.Scene, private readonly camera: THREE.Camera, private readonly to: Leanness) {
    const byMat = new Map<THREE.Material, Entry>();
    scene.traverse((o) => {
      const own = (o as THREE.Mesh).material;
      if (!own) return;
      for (const mat of Array.isArray(own) ? own : [own]) {
        let entry = byMat.get(mat);
        if (!entry) byMat.set(mat, (entry = { mat, kinds: new Map(), programs: [] }));
        if (!entry.kinds.has(kindOf(o))) entry.kinds.set(kindOf(o), o);
      }
    });
    this.queue.push(...byMat.values());
  }

  /** Once per frame, before it is drawn. True when all is done. */
  tick(): boolean {
    const at = this.waiting.findIndex((e) => this.stuckTicks > PATIENCE_TICKS || e.programs.every((p) => p.isReady()));
    if (at >= 0) {
      this.stuckTicks = 0;
      const { programs } = this.waiting[at];
      // Whatever shares these shaders costs nothing more
      this.waiting = this.waiting.filter((e) => {
        if (e !== this.waiting[at] && !e.programs.every((p) => programs.includes(p))) return true;
        setLeanness(e.mat, this.to);
        return false;
      });
    } else this.stuckTicks++;
    // Materials that stay as they are are passed over at once
    while (this.queue.length > 0 && this.waiting.length < MAX_WAITING) if (this.order(this.queue.shift()!)) break;
    return this.queue.length === 0 && this.waiting.length === 0;
  }

  /** Orders the shaders without using them yet. False when there is nothing to change. */
  private order(entry: Entry): boolean {
    const { mat } = entry;
    const from: Leanness = mat.userData.lean ?? 0;
    setLeanness(mat, this.to);
    if ((mat.userData.lean ?? 0) === from) return false;
    for (const o of entry.kinds.values()) {
      this.renderer.compile(o, this.camera, this.scene);
      const { currentProgram } = this.renderer.properties.get(mat) as { currentProgram?: Program };
      if (currentProgram) entry.programs.push(currentProgram);
    }
    setLeanness(mat, from);
    this.waiting.push(entry);
    return true;
  }
}
