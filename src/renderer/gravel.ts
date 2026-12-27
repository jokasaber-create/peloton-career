import * as THREE from 'three';
import { NOISE_GLSL } from './worldDetails';

/** White gravel road: pale even when wet; dry and dusty, with two swept wheel tracks and loose stones between and beside them. */
export function createGravelMaterial(normalMap: THREE.Texture, isWet: boolean): THREE.MeshStandardMaterial {
  const mat = new THREE.MeshStandardMaterial({ color: isWet ? '#e6dfd0' : '#ffffff', normalMap, normalScale: new THREE.Vector2(0.7, 0.7), roughness: isWet ? 0.6 : 0.97, metalness: 0 });
  mat.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace('#include <common>', `#include <common>\n${NOISE_GLSL}`).replace(
      '#include <color_fragment>',
      `#include <color_fragment>
      // u runs 0..3 across the road, v along it; both in the scale of the stones
      vec2 gvP = vec2(vNormalMapUv.x * 3.0, vNormalMapUv.y * 5.0);
      float gvAcross = vNormalMapUv.x / 3.0 + (wdNoise(vec2(1.0, gvP.y * 0.06)) - 0.5) * 0.05;
      float gvTrack = 1.0 - smoothstep(0.045, 0.12, min(abs(gvAcross - 0.3), abs(gvAcross - 0.7)));
      float gvFade = 1.0 - smoothstep(12.0, 45.0, vViewPosition.z);
      float gvStone = wdNoise(gvP * 13.0) * 0.45 + wdNoise(gvP * 34.0) * 0.55;
      vec3 gvPale = mix(vec3(0.34, 0.29, 0.21), vec3(0.42, 0.375, 0.29), wdNoise(gvP * vec2(0.6, 0.16)));
      gvPale = mix(gvPale * (1.0 + (gvStone - 0.5) * 0.95 * gvFade), vec3(0.52, 0.48, 0.39) * (0.97 + (gvStone - 0.5) * 0.18 * gvFade), gvTrack * 0.85);
      gvPale = mix(gvPale, vec3(0.25, 0.2, 0.1), smoothstep(0.42, 0.5, abs(vNormalMapUv.x / 3.0 - 0.5) + (wdNoise(gvP * 0.8) - 0.5) * 0.07) * 0.6);
      diffuseColor.rgb *= gvPale;`
    );
  };
  mat.customProgramCacheKey = () => 'gravel';
  return mat;
}
