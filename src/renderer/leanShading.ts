import * as THREE from 'three';

/** 0: everything. 1: soft light from the sky without looking it up per pixel. 2: no bumps in the surfaces either, and plain cloth. */
export type Leanness = 0 | 1 | 2;

/** Smoother than this and a surface mirrors the sky, which nine colours cannot stand in for: water, wet roads, lenses. */
const MIRROR_ROUGHNESS = 0.35;

const chunk = THREE.ShaderChunk;
// The sky's light in nine colours (see skyLight.ts) belongs to lean materials alone. For all others the lines are as before
chunk.lights_fragment_begin = chunk.lights_fragment_begin.replace('irradiance += getLightProbeIrradiance( lightProbe, geometryNormal );', '');
// So rough that the sky it mirrors is as blurred as the light that falls on it: one look at the sky does for both
chunk.lights_fragment_maps = chunk.lights_fragment_maps.replace(
  'radiance += getIBLRadiance( geometryViewDir, geometryNormal, material.roughness );',
  'if (material.roughness > 0.84) radiance += iblIrradiance * RECIPROCAL_PI;\n\t\telse radiance += getIBLRadiance( geometryViewDir, geometryNormal, material.roughness );'
);
chunk.lights_fragment_maps = /* glsl */ `
#if defined( WD_LEAN ) && defined( USE_LIGHT_PROBES ) && defined( USE_ENVMAP ) && defined( STANDARD )
  iblIrradiance += max(vec3(0.0), getLightProbeIrradiance(lightProbe, geometryNormal)) * envMapIntensity;
  {
    float leanRough = material.roughness * material.roughness;
    radiance += max(vec3(0.0), getLightProbeIrradiance(lightProbe, normalize(mix(reflect(-geometryViewDir, geometryNormal), geometryNormal, leanRough)))) * RECIPROCAL_PI * envMapIntensity;
  }
#else
${chunk.lights_fragment_maps}
#endif`;

interface FullLook {
  normalMap: THREE.Texture | null;
  roughnessMap: THREE.Texture | null;
  clearcoat?: number;
}

/** Can be taken back: many materials outlive a race, and the next one may be drawn in full. */
export function setLeanness(mat: THREE.Material, lean: Leanness) {
  if (!(mat instanceof THREE.MeshStandardMaterial) || mat.roughness < MIRROR_ROUGHNESS) lean = 0;
  if ((mat.userData.lean ?? 0) === lean) return;
  const std = mat as THREE.MeshPhysicalMaterial;
  const full: FullLook = (mat.userData.full ??= { normalMap: std.normalMap, roughnessMap: std.roughnessMap, clearcoat: std.clearcoat });
  std.normalMap = lean === 2 ? null : full.normalMap;
  std.roughnessMap = lean === 2 ? null : full.roughnessMap;
  if (full.clearcoat !== undefined) std.clearcoat = lean === 2 ? 0 : full.clearcoat;
  const { WD_LEAN: _a, WD_PLAIN: _b, ...defines } = mat.defines ?? {};
  if (lean > 0) defines.WD_LEAN = '';
  if (lean === 2) defines.WD_PLAIN = '';
  mat.defines = defines;
  mat.userData.lean = lean;
  mat.needsUpdate = true;
}

export function setLeannessIn(root: THREE.Object3D, lean: Leanness) {
  root.traverse((o) => {
    const mat = (o as THREE.Mesh).material;
    if (!mat) return;
    for (const m of Array.isArray(mat) ? mat : [mat]) setLeanness(m, lean);
  });
}
