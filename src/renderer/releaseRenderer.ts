import type { WebGLRenderer } from 'three';

/**
 * Frees a renderer and the graphics memory behind it. Shared textures and materials outlive a race and keep the
 * old renderer alive, so dispose() alone leaves a few hundred MB per race on the graphics card.
 */
export function releaseRenderer(renderer: WebGLRenderer) {
  renderer.dispose();
  // In development React mounts twice on the same canvas, and a lost context would leave the second one black
  setTimeout(() => {
    if (!renderer.domElement.isConnected) renderer.forceContextLoss();
  }, 0);
}
