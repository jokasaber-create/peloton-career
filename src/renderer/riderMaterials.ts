import * as THREE from 'three';
import { RiderLook } from '../data/riderLook';
import { RIDER_REST } from './riderMeshes';

const color = (hex: string) => new THREE.Color(hex);
const f = (n: number) => n.toFixed(5);

/** Everything about the rider's surface that differs from one rider to the next. */
export interface BodyUniforms {
  uJersey: { value: THREE.Texture };
  uSkin: { value: THREE.Color };
  uShorts: { value: THREE.Color };
  uTrim: { value: THREE.Color };
  uSock: { value: THREE.Color };
  uShoe: { value: THREE.Color };
  uGlove: { value: THREE.Color };
  uHair: { value: THREE.Color };
  uEyes: { value: THREE.Color };
  uSockTop: { value: number };
  uGloves: { value: number };
  uBeard: { value: THREE.Vector2 }; // moustache, rest of the beard
  uScalp: { value: number };
  uBuild: { value: number };
  uNoHead: { value: number };
}

export function createBodyUniforms(jersey: THREE.Texture, shorts: string, trim: string, look: RiderLook): BodyUniforms {
  const u: BodyUniforms = {
    uJersey: { value: jersey },
    uSkin: { value: new THREE.Color() },
    uShorts: { value: color(shorts) },
    uTrim: { value: color(trim) },
    uSock: { value: new THREE.Color() },
    uShoe: { value: new THREE.Color() },
    uGlove: { value: new THREE.Color() },
    uHair: { value: new THREE.Color() },
    uEyes: { value: new THREE.Color() },
    uSockTop: { value: 1.6 },
    uGloves: { value: 1 },
    uBeard: { value: new THREE.Vector2() },
    uScalp: { value: 1 },
    uBuild: { value: 0 },
    uNoHead: { value: 0 },
  };
  applyLook(u, look);
  return u;
}

export function applyLook(u: BodyUniforms, look: RiderLook) {
  u.uSkin.value.set(look.skin);
  u.uSock.value.set(look.sockColor);
  u.uShoe.value.set(look.shoeColor);
  u.uGlove.value.set(look.gloveColor);
  u.uHair.value.set(look.hairColor);
  u.uEyes.value.set(look.eyes);
  u.uSockTop.value = look.sockHeight === 'high' ? 1.5 : look.sockHeight === 'mid' ? 1.68 : 1.85;
  u.uGloves.value = look.gloves === 'none' ? 0 : look.gloves === 'short' ? 1 : 2;
  u.uBeard.value.set(look.beard === 'none' ? 0 : look.beard === 'stubble' ? 0.38 : 0.92, look.beard === 'stubble' ? 0.38 : look.beard === 'full' ? 0.9 : 0);
  u.uScalp.value = look.hair === 'shaved' ? 0.12 : look.hair === 'buzz' ? 0.72 : 1;
  u.uBuild.value = look.build;
}

const NOISE = /* glsl */ `
float rHash(vec3 p) { p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
float rNoise(vec3 x) {
  vec3 i = floor(x), w = fract(x); w = w * w * (3.0 - 2.0 * w);
  return mix(mix(mix(rHash(i), rHash(i + vec3(1,0,0)), w.x), mix(rHash(i + vec3(0,1,0)), rHash(i + vec3(1,1,0)), w.x), w.y),
             mix(mix(rHash(i + vec3(0,0,1)), rHash(i + vec3(1,0,1)), w.x), mix(rHash(i + vec3(0,1,1)), rHash(i + vec3(1,1,1)), w.x), w.y), w.z);
}`;

const { hip, head, wrist, ankle, shoulder, lean } = RIDER_REST;

/**
 * One material for skin, face, jersey, shorts, socks, gloves and shoes. What a point is made of is worked out from
 * where it sits on the body, so hems stay sharp however coarse the mesh is.
 */
export function createBodyMaterial(uniforms: BodyUniforms): THREE.MeshStandardMaterial {
  const mat = new THREE.MeshStandardMaterial({ roughness: 0.7, metalness: 0 });
  mat.customProgramCacheKey = () => 'rider-body';
  mat.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, uniforms);
    s.vertexShader = s.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        attribute float aOpen; attribute float aKind; attribute vec3 aLimb;
        uniform float uBuild;
        varying vec3 vRest; varying vec3 vLimb; varying float vOpen; varying float vKind;`
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        vRest = position; vLimb = aLimb * 2.5; vOpen = aOpen * 0.5 + 0.5; vKind = aKind;
        if (aKind < 0.5) {
          // Joints stay as they are, the muscle between them grows or shrinks
          float flesh = 0.0065;
          flesh *= 1.0 - 0.75 * smoothstep(0.75, 1.0, vLimb.x) * smoothstep(1.3, 1.0, vLimb.x);
          flesh *= 1.0 - 0.8 * smoothstep(1.55, 1.9, max(vLimb.x, vLimb.y));
          flesh *= 1.0 - 0.7 * smoothstep(0.8, 1.0, vLimb.y) * smoothstep(1.25, 1.0, vLimb.y);
          flesh *= 1.0 - smoothstep(0.46, 0.52, vLimb.z);
          transformed += objectNormal * uBuild * flesh;
        }`
      );
    s.fragmentShader = s.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform sampler2D uJersey;
        uniform vec3 uSkin, uShorts, uTrim, uSock, uShoe, uGlove, uHair, uEyes;
        uniform float uSockTop, uGloves, uScalp, uNoHead; uniform vec2 uBeard;
        varying vec3 vRest; varying vec3 vLimb; varying float vOpen; varying float vKind;
        ${NOISE}
        float rEdge(float d) { float w = max(fwidth(d), 1e-5) * 0.8; return smoothstep(-w, w, d); }`
      )
      .replace(
        '#include <map_fragment>',
        /* glsl */ `
        // Seen through the rider's own eyes: no head, and no neck to look down into
        if (uNoHead > 0.5 && ((vKind > 0.5 && vKind < 1.5) || (vKind < 0.5 && vLimb.z > 0.4 && vLimb.x < 0.05))) discard;
        vec3 rSkin = uSkin; float rRough = 0.52; float rSkinAmt = 1.0; vec3 rCol; float rCloth = 0.0;
        float rGrain = rNoise(vRest * 620.0) - 0.5;
        // How big a pixel is on the body: fine grain fades out before it can shimmer
        float rNear = 1.0 - smoothstep(0.0009, 0.003, fwidth(vRest.x) + fwidth(vRest.y) + fwidth(vRest.z));
        if (vKind < 0.5) {
          rCol = rSkin * (1.0 + 0.05 * rGrain * rNear);
          // Knees and elbows a little redder
          float joint = smoothstep(0.16, 0.0, abs(vLimb.y - 1.0)) + 0.7 * smoothstep(0.12, 0.0, abs(vLimb.x - 1.0));
          rCol *= mix(vec3(1.0), vec3(1.04, 0.9, 0.87), clamp(joint, 0.0, 1.0) * 0.8);
          vec3 q = vRest - vec3(${hip.map(f).join(',')}) * vec3(0.0, 1.0, 1.0);
          float along = q.y * ${f(Math.cos(lean))} - q.z * ${f(Math.sin(lean))};
          float back = q.y * ${f(Math.sin(lean))} + q.z * ${f(Math.cos(lean))};
          float hem = min(along - 0.035, vLimb.z + 0.03);
          vec3 nk = vRest - vec3(0.0, 1.338, -0.18);
          float collar = 0.034 - (nk.y * 0.68 - nk.z * 0.73) + max(0.0, abs(nk.x) - 0.062) * 1.6;
          float sleeve = 0.56 - vLimb.x;
          float jersey = rEdge(min(min(hem, collar), sleeve * 0.29));
          float shorts = rEdge(min(0.7 - vLimb.y, collar)) * step(vLimb.x, 0.05);
          // Front and back of the print meet under the chest: take the derivatives from whichever side is continuous
          float ang = atan(q.x, back - 0.015) / 6.2831853;
          vec2 uvA = vec2(fract(ang + 0.5), along / 0.5);
          float duA = fwidth(uvA.x), duB = fwidth(fract(ang + 1.0));
          vec2 d = vec2(min(duA, duB), fwidth(uvA.y));
          if (vLimb.x > 0.07) { uvA = vec2(0.42 + (vRest.z - ${f(shoulder[2])}) * 0.7, 0.86 - vLimb.x * 0.32); d = fwidth(uvA); }
          vec3 print = textureGrad(uJersey, vec2(uvA.x, min(uvA.y, 0.985)), vec2(d.x * 0.6, 0.0), vec2(0.0, d.y * 0.6)).rgb;
          print = mix(print, uTrim, max(rEdge(vLimb.x - 0.5), rEdge(0.016 - collar)));
          vec3 lycra = uShorts;
          lycra = mix(lycra, uTrim, rEdge(vLimb.y - 0.62) * 0.9);
          rCol = mix(rCol, lycra, shorts);
          // The jersey ends over the shorts and shades them a little
          rCol *= 1.0 - 0.35 * smoothstep(-0.012, 0.0, hem) * step(hem, 0.0) * shorts;
          rCol = mix(rCol, print, jersey);
          shorts *= 1.0 - jersey;
          float sock = rEdge(vLimb.y - uSockTop) * (1.0 - shorts);
          vec3 knit = uSock * (0.94 + 0.06 * step(0.5, fract(vLimb.y * 150.0)) * rNear);
          knit = mix(knit, uTrim, rEdge(vLimb.y - uSockTop - 0.055) * rEdge(uSockTop + 0.085 - vLimb.y));
          rCol = mix(rCol, knit, sock);
          rCloth = max(max(jersey, shorts), sock);
          // Every hem casts a hint of shadow on what is under it
          float under = smoothstep(0.03, 0.0, -(sleeve * 0.29 - 0.0)) * step(sleeve, 0.0) + smoothstep(0.045, 0.0, vLimb.y - 0.7) * step(0.7, vLimb.y)
                      + smoothstep(0.03, 0.0, uSockTop - vLimb.y) * step(vLimb.y, uSockTop);
          rCol *= 1.0 - 0.28 * clamp(under, 0.0, 1.0) * (1.0 - rCloth) * step(0.02, vLimb.x + vLimb.y);
          rRough = mix(rRough, mix(0.8, 0.74, shorts), rCloth);
          rCol *= 1.0 + rCloth * rGrain * 0.1 * rNear;
          rSkinAmt = 1.0 - rCloth;
        } else if (vKind < 1.5) {
          vec3 h = vRest - vec3(${head.map(f).join(',')});
          vec3 a = vec3(abs(h.x), h.yz);
          rCol = rSkin * (1.0 + 0.07 * rGrain * rNear);
          // Blood under the skin: cheeks, nose, ears, lips
          float warm = smoothstep(0.034, 0.0, length((a - vec3(0.044, -0.024, -0.07)) * vec3(1.0, 1.1, 0.8))) * 0.55
                     + smoothstep(0.02, 0.0, length(h - vec3(0.0, -0.03, -0.112))) * 0.6 + smoothstep(0.074, 0.084, a.x) * 0.55;
          rCol *= mix(vec3(1.0), vec3(1.05, 0.8, 0.76), clamp(warm, 0.0, 1.0));
          vec2 m = vec2(a.x, h.y + 0.0645 + a.x * a.x * 4.0);
          float lips = smoothstep(1.0, 0.75, length(m / vec2(0.0245, m.y > 0.0 ? 0.0085 : 0.0095))) * step(h.z, -0.07);
          rCol = mix(rCol, rSkin * vec3(0.86, 0.55, 0.52), lips * 0.75);
          rRough = mix(rRough, 0.36, lips);
          rCol *= 1.0 - 0.55 * smoothstep(0.0022, 0.0, abs(m.y)) * smoothstep(0.022, 0.017, a.x) * step(h.z, -0.075);
          // Hair that is part of the skin: brows, scalp and beard
          float strands = 0.72 + 0.5 * rNoise(vec3(h.x * 900.0, h.y * 260.0, h.z * 500.0)) * rNear;
          float browY = 0.0235 + a.x * 0.09 - a.x * a.x * 1.7;
          float brow = smoothstep(0.0048, 0.002, abs(h.y - browY) + smoothstep(0.036, 0.05, a.x) * 0.003) * smoothstep(0.008, 0.014, a.x) * smoothstep(0.053, 0.044, a.x) * step(h.z, -0.05);
          rCol = mix(rCol, uHair * strands, brow * 0.85);
          float line = h.y - 0.072 + smoothstep(-0.075, -0.02, h.z) * 0.052 + smoothstep(-0.02, 0.06, h.z) * 0.07;
          float ear = smoothstep(0.075, 0.079, a.x) * step(-0.02, h.z) * step(h.z, 0.04);
          float scalp = smoothstep(-0.004, 0.006, line) * (1.0 - ear);
          rCol = mix(rCol, uHair * strands, scalp * uScalp * 0.94);
          float jaw = smoothstep(0.0, -0.022, h.y + 0.036 + smoothstep(0.035, 0.07, a.x) * -0.03 - smoothstep(-0.07, -0.02, h.z) * 0.012) * smoothstep(0.012, -0.012, h.z) * smoothstep(-0.135, -0.118, h.y);
          float tache = smoothstep(0.0055, 0.0025, abs(h.y + 0.0525 + a.x * 0.12)) * smoothstep(0.029, 0.022, a.x) * step(h.z, -0.07);
          float chin = jaw * (1.0 - smoothstep(1.35, 1.05, length(m / vec2(0.0245, 0.0095))));
          float beard = max(tache * uBeard.x, chin * uBeard.y) * (1.0 - lips);
          rCol = mix(rCol, mix(uHair, rCol, 0.12) * strands, beard);
          rRough = mix(rRough, 0.85, max(scalp * uScalp, beard));
          // Eyes
          vec3 e = a - vec3(0.0315, 0.004, -0.0735);
          float gap = 0.0044 - e.x * e.x * 24.0 - abs(e.y + 0.0004);
          float ball = step(length(e), 0.0131) * step(e.z, -0.002) * smoothstep(-0.0002, 0.0003, gap);
          float r = length(e.xy + vec2(0.0008, 0.0));
          vec3 eye = mix(vec3(0.86, 0.84, 0.82), uEyes, smoothstep(0.0058, 0.0052, r));
          eye = mix(eye, uEyes * 0.35, smoothstep(0.0047, 0.0056, r) * smoothstep(0.0062, 0.0056, r));
          eye = mix(eye, vec3(0.01), smoothstep(0.0026, 0.0021, r));
          eye *= 1.0 - 0.5 * smoothstep(0.0022, 0.0, gap) * step(0.0, e.y);
          rCol *= 1.0 - 0.6 * smoothstep(0.0011, 0.0002, abs(gap)) * step(0.0, e.y) * step(length(e), 0.0145);
          rCol = mix(rCol, eye, ball); rRough = mix(rRough, 0.12, ball); rSkinAmt = 1.0 - ball;
        } else if (vKind < 2.5) {
          float cuff = vRest.z - ${f(wrist[2] + 0.012)};
          float tips = vRest.z - ${f(wrist[2] - 0.079)};
          float cloth = uGloves < 0.5 ? 0.0 : rEdge(-cuff) * (uGloves < 1.5 ? rEdge(tips) * rEdge(abs(vRest.x) - ${f(wrist[0] - 0.012)}) : 1.0);
          rCol = mix(rSkin * vec3(1.0, 0.93, 0.9), uGlove * (0.9 + 0.2 * rGrain * rNear), cloth);
          rRough = mix(0.52, 0.8, cloth); rSkinAmt = 1.0 - cloth;
        } else {
          float sole = ${f(ankle[1] - 0.0695)} - (vRest.z - ${f(ankle[2])}) * 0.06 - vRest.y;
          rCol = uShoe; rRough = 0.34;
          float dial = step(length(vRest.yz - vec2(${f(ankle[1] - 0.021)}, ${f(ankle[2] - 0.0525)})), 0.0085) * step(${f(ankle[0] + 0.026)}, abs(vRest.x));
          rCol = mix(rCol, vec3(0.03), max(rEdge(sole), dial));
          rCol = mix(rCol, rCol * 0.72, rEdge(0.0012 - abs(vRest.y - ${f(ankle[1] - 0.04)} - (vRest.z - ${f(ankle[2])}) * 0.35)) * rNear);
          float tongue = rEdge(vRest.y - ${f(ankle[1] + 0.012)});
          rCol = mix(rCol, vec3(0.05), tongue); rSkinAmt = 0.0;
        }
        diffuseColor.rgb = rCol;`
      )
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = rRough;')
      .replace(
        '#include <normal_fragment_maps>',
        /* glsl */ `#include <normal_fragment_maps>
        if (rCloth > 0.0 && rNear > 0.0) {
          // Fabric that is not quite flat
          vec3 np = vRest * vec3(38.0, 30.0, 30.0);
          float n0 = rNoise(np), nx = rNoise(np + vec3(0.35, 0.0, 0.0)), ny = rNoise(np + vec3(0.0, 0.35, 0.0)), nz = rNoise(np + vec3(0.0, 0.0, 0.35));
          normal = normalize(normal + (viewMatrix * vec4(nx - n0, ny - n0, nz - n0, 0.0)).xyz * 0.32 * rCloth);
        }`
      )
      .replace(
        '#include <aomap_fragment>',
        /* glsl */ `
        // Where skin shades itself the light that gets through is red
        vec3 rAo = mix(vec3(vOpen), pow(vec3(vOpen), vec3(0.72, 1.08, 1.18)), rSkinAmt);
        reflectedLight.indirectDiffuse *= rAo;
        reflectedLight.directDiffuse *= mix(vec3(1.0), rAo, 0.45);
        reflectedLight.indirectSpecular *= vOpen;
        reflectedLight.directSpecular *= vOpen;`
      );
  };
  return mat;
}

export interface BikeUniforms {
  uAccent: { value: THREE.Color };
  uTape: { value: THREE.Color };
  uBottle: { value: THREE.Color };
}

/** Frame, bars, saddle and bottles. `color` of the material is the paint. */
export function createBikeMaterial(paint: string, accent: string, tape: string, bottle: string, isShowpiece: boolean): THREE.MeshStandardMaterial & { bike: BikeUniforms } {
  const bike: BikeUniforms = { uAccent: { value: color(accent) }, uTape: { value: color(tape) }, uBottle: { value: color(bottle) } };
  const base = { color: paint, roughness: 0.32, metalness: 0.25, envMapIntensity: 1.15 };
  const mat = isShowpiece ? new THREE.MeshPhysicalMaterial({ ...base, clearcoat: 1, clearcoatRoughness: 0.06 }) : new THREE.MeshStandardMaterial(base);
  mat.customProgramCacheKey = () => 'rider-bike';
  mat.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, bike);
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float aOpen; attribute float aKind; varying vec3 vRest; varying float vOpen; varying float vKind;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvRest = position; vOpen = aOpen * 0.5 + 0.5; vKind = aKind;');
    s.fragmentShader = s.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform vec3 uAccent, uTape, uBottle; varying vec3 vRest; varying float vOpen; varying float vKind;
        float rEdge(float d) { float w = max(fwidth(d), 1e-5) * 0.8; return smoothstep(-w, w, d); }`
      )
      .replace(
        '#include <map_fragment>',
        /* glsl */ `
        float bRough = roughness, bMetal = metalness; float bCoat = 1.0;
        if (vKind < 0.5) {
          // Raw carbon at the rear and the fork tips, two bands across the down tube
          float dt = dot(vRest.yz - vec2(0.275, 0.085), normalize(vec2(0.43, -0.483)));
          float onDown = step(vRest.z, 0.06) * step(-0.36, vRest.z) * step(vRest.y, 0.36 - (vRest.z - 0.06) * 0.98);
          float band = (rEdge(dt - 0.43) * rEdge(0.47 - dt) + rEdge(dt - 0.485) * rEdge(0.497 - dt)) * onDown;
          float tips = max(rEdge(0.47 - vRest.y - 0.0) * step(vRest.z, -0.4), rEdge(vRest.z - 0.33));
          float fade = max(rEdge(0.485 - vRest.y) * step(vRest.z, -0.4), rEdge(vRest.z - 0.315)) - tips;
          diffuseColor.rgb = mix(diffuseColor.rgb, uAccent, clamp(band + fade, 0.0, 1.0));
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.018), tips);
        } else if (vKind < 1.5) { diffuseColor.rgb = vec3(0.016); bRough = 0.42; bMetal = 0.1; bCoat = 0.35; }
        else if (vKind < 2.5) { diffuseColor.rgb = uTape; bRough = 0.88; bMetal = 0.0; bCoat = 0.0; }
        else if (vKind < 3.5) { diffuseColor.rgb = vec3(0.014); bRough = 0.74; bMetal = 0.0; bCoat = 0.0; }
        else {
          float up = vRest.y;
          diffuseColor.rgb = uBottle; bRough = 0.45; bMetal = 0.0; bCoat = 0.0;
        }`
      )
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = bRough;')
      .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = bMetal;')
      .replace('#include <clearcoat_normal_fragment_maps>', '#include <clearcoat_normal_fragment_maps>')
      .replace('#include <lights_physical_fragment>', '#include <lights_physical_fragment>\n#ifdef USE_CLEARCOAT\nmaterial.clearcoat *= bCoat;\n#endif')
      .replace(
        '#include <aomap_fragment>',
        'reflectedLight.indirectDiffuse *= vOpen; reflectedLight.indirectSpecular *= vOpen; reflectedLight.directDiffuse *= mix(1.0, vOpen, 0.35);'
      );
  };
  return Object.assign(mat, { bike });
}

/** Helmet shell with its straps, or a head of hair. */
export function createHeadwearMaterial(hex: string, kind: 'helmet' | 'hair'): THREE.MeshStandardMaterial {
  const mat = new THREE.MeshStandardMaterial({ color: hex, roughness: kind === 'helmet' ? 0.24 : 0.82, metalness: 0.02, envMapIntensity: kind === 'helmet' ? 1.1 : 0.7 });
  mat.customProgramCacheKey = () => `rider-${kind}`;
  mat.onBeforeCompile = (s) => {
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float aOpen; attribute float aKind; varying float vOpen; varying float vKind; varying vec3 vRest;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvOpen = aOpen * 0.5 + 0.5; vKind = aKind; vRest = position;');
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', `#include <common>\nvarying float vOpen; varying float vKind; varying vec3 vRest;\n${NOISE}`)
      .replace(
        '#include <map_fragment>',
        kind === 'helmet'
          ? /* glsl */ `if (vKind > 0.5) diffuseColor.rgb = vec3(0.02);
        // Down in the vents and inside there is dark foam
        else diffuseColor.rgb = mix(vec3(0.014), diffuseColor.rgb, smoothstep(0.985, 1.02, length((vRest - vec3(0.0, 0.026, 0.012)) / vec3(0.0875, 0.1015, 0.113))));`
          : `diffuseColor.rgb *= 0.55 + 0.85 * rNoise(vec3(vRest.x * 800.0, vRest.y * 120.0, vRest.z * 420.0));`
      )
      .replace('#include <aomap_fragment>', 'reflectedLight.indirectDiffuse *= vOpen; reflectedLight.indirectSpecular *= vOpen; reflectedLight.directDiffuse *= mix(1.0, vOpen, 0.5); reflectedLight.directSpecular *= vOpen;');
  };
  return mat;
}
