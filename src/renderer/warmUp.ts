import * as THREE from 'three';
import { breathe, breather } from './breathe';
import { createSceneTarget } from './postProcess';

/** A driver that never reports a shader as ready must not keep the race from starting. */
const PATIENCE_MS = 12000;

/** Until the graphics card has caught up, without holding the page: orders it has not carried out yet pile up unseen. */
async function caughtUp(renderer: THREE.WebGLRenderer, isGone: () => boolean) {
  const gl = renderer.getContext() as WebGL2RenderingContext;
  const mark = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
  if (!mark) return;
  gl.flush();
  const from = performance.now();
  while (!isGone() && performance.now() - from < PATIENCE_MS && gl.getSyncParameter(mark, gl.SYNC_STATUS) !== gl.SIGNALED) await breathe();
  gl.deleteSync(mark);
}

function texturesOf(scene: THREE.Object3D): Set<THREE.Texture> {
  const found = new Set<THREE.Texture>();
  scene.traverse((o) => {
    const mat = (o as THREE.Mesh).material;
    if (!mat) return;
    for (const m of Array.isArray(mat) ? mat : [mat]) for (const v of Object.values(m)) if (v instanceof THREE.Texture) found.add(v);
  });
  return found;
}

/** Drawn a few at a time, so that no single step holds the page for long. */
const BATCH = 8;
const WARM_LAYER = 7;

/** One thing of every kind. Drivers finish a shader only when it is first drawn with, so each is drawn once, very small. */
async function drawOnce(renderer: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.Camera, isGone: () => boolean) {
  const one = new Map<string, THREE.Mesh>();
  scene.traverse((o) => {
    if (o instanceof THREE.Light) o.layers.enable(WARM_LAYER);
    const mesh = o as THREE.Mesh;
    if (!mesh.material || Array.isArray(mesh.material)) return;
    const m = mesh.material as THREE.MeshStandardMaterial;
    const inst = mesh as unknown as THREE.InstancedMesh;
    const key = [m.type, m.customProgramCacheKey(), Boolean(m.map), Boolean(m.normalMap), m.transparent, m.side, m.vertexColors, m.alphaTest > 0, inst.isInstancedMesh, Boolean(inst.instanceColor), Object.keys(mesh.geometry.attributes)].join();
    if (!one.has(key)) one.set(key, mesh);
  });
  const all = [...one.values()];
  // The same kind of picture as in the race, or other shaders would be made
  const target = createSceneTarget(16, 16, 4);
  const cameraLayers = camera.layers.mask;
  // The shadow map is large and has few shaders of its own: it can wait for the first frame
  const hasShadows = renderer.shadowMap.autoUpdate;
  renderer.shadowMap.autoUpdate = false;
  for (let i = 0; i < all.length && !isGone(); i += BATCH) {
    const batch = all.slice(i, i + BATCH).map((mesh) => ({ mesh, visible: mesh.visible, culled: mesh.frustumCulled }));
    for (const { mesh } of batch) {
      mesh.layers.enable(WARM_LAYER);
      mesh.visible = true;
      mesh.frustumCulled = false;
    }
    camera.layers.set(WARM_LAYER);
    renderer.setRenderTarget(target);
    renderer.render(scene, camera);
    renderer.setRenderTarget(null);
    camera.layers.mask = cameraLayers;
    for (const { mesh, visible, culled } of batch) {
      mesh.layers.disable(WARM_LAYER);
      mesh.visible = visible;
      mesh.frustumCulled = culled;
    }
    await breathe();
    await caughtUp(renderer, isGone);
  }
  renderer.shadowMap.autoUpdate = hasShadows;
  target.dispose();
}

/**
 * Hands every shader and texture of the course to the graphics card while the loading card is up. Without this the
 * first frame did it all in one go and the page stood still for seconds.
 */
export async function warmUp(renderer: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.Camera, more: Iterable<THREE.Texture>, isGone: () => boolean) {
  renderer.compile(scene, camera);
  const waiting = new Set((renderer.info.programs ?? []) as unknown as Array<{ isReady: () => boolean }>);
  const pause = breather();
  for (const tex of new Set([...texturesOf(scene), ...more])) {
    await pause();
    if (isGone()) return;
    if (tex.image && !(tex as THREE.Texture & { isRenderTargetTexture?: boolean }).isRenderTargetTexture) renderer.initTexture(tex);
  }
  await caughtUp(renderer, isGone);
  const from = performance.now();
  while (waiting.size > 0 && performance.now() - from < PATIENCE_MS) {
    if (isGone()) return;
    for (const p of waiting) if (p.isReady()) waiting.delete(p);
    if (waiting.size > 0) await breathe();
  }
  await drawOnce(renderer, scene, camera, isGone);
}
