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
  uSockArt: { value: number };
  /** Band on the shorts, and the sleeves. */
  uPanel: { value: THREE.Color };
  uSleeve: { value: THREE.Color };
  uSleeveAmt: { value: number };
  /** How far the zip is down, 0 to 1. */
  uZip: { value: number };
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
    uSockArt: { value: 0 },
    uPanel: { value: color(shorts) },
    uSleeve: { value: new THREE.Color() },
    uSleeveAmt: { value: 0 },
    uZip: { value: 0 },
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

const { hip, knee, head, elbow, wrist, ankle, shoulder, lean } = RIDER_REST;
/** From the wrist towards the elbow, and how far up it a glove reaches. */
const foreDir = [0, 1, 2].map((i) => (elbow[i] - wrist[i]) / Math.hypot(...elbow.map((e, k) => e - wrist[k])));
const CUFF_M = 0.026;
/** GLSL: how far a point is back along the forearm from the wrist. */
const pastWrist = (p: string) => `dot(${p} - vec3(sign(${p}.x) * ${f(wrist[0])}, ${f(wrist[1])}, ${f(wrist[2])}), vec3(sign(${p}.x) * ${f(foreDir[0])}, ${f(foreDir[1])}, ${f(foreDir[2])}))`;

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
        uniform float uBuild, uGloves;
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
        } else if (aKind > 1.5 && aKind < 2.5 && uGloves < 0.5) {
          // A bare wrist runs on into the forearm
          transformed -= objectNormal * 0.005 * smoothstep(-0.005, 0.02, ${pastWrist('position')});
        }`
      );
    s.fragmentShader = s.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform sampler2D uJersey;
        uniform vec3 uPanel, uSleeve; uniform float uSleeveAmt; uniform vec3 uSkin, uShorts, uTrim, uSock, uShoe, uGlove, uHair, uEyes;
        uniform float uSockTop, uGloves, uScalp, uNoHead, uSockArt, uZip; uniform vec2 uBeard;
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
        // How big a pixel is on the body: fine grain fades out before it can shimmer
        float rNear = 1.0 - smoothstep(0.0009, 0.003, fwidth(vRest.x) + fwidth(vRest.y) + fwidth(vRest.z));
        float rGrain = rNear > 0.0 ? rNoise(vRest * 620.0) - 0.5 : 0.0;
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
          // The jersey hangs open from the collar, over a bare chest
          // (switched per point and not inside rEdge, where a jump draws a dotted line of skin down the flank)
          float zip = uZip * 0.05 * clamp((along - 0.2) / 0.2, 0.0, 1.0) - abs(q.x);
          float isOpen = step(0.001, uZip) * step(back, 0.0);
          jersey *= 1.0 - rEdge(zip) * isOpen;
          shorts *= 1.0 - rEdge(zip) * isOpen;
          // Front and back of the print meet under the chest: take the derivatives from whichever side is continuous
          float ang = atan(q.x, back - 0.015) / 6.2831853;
          vec2 uvA = vec2(fract(ang + 0.5), along / 0.5);
          float duA = fwidth(uvA.x), duB = fwidth(fract(ang + 1.0));
          vec2 d = vec2(min(duA, duB), fwidth(uvA.y));
          if (vLimb.x > 0.07) { uvA = vec2(0.42 + (vRest.z - ${f(shoulder[2])}) * 0.7, 0.86 - vLimb.x * 0.32); d = fwidth(uvA); }
          vec3 print = textureGrad(uJersey, vec2(uvA.x, min(uvA.y, 0.985)), vec2(d.x * 0.6, 0.0), vec2(0.0, d.y * 0.6)).rgb;
          print = mix(print, uSleeve, uSleeveAmt * rEdge(vLimb.x - 0.11));
          print = mix(print, uTrim, max(rEdge(vLimb.x - 0.5), max(rEdge(0.016 - collar), rEdge(zip + 0.006) * step(0.02, uZip) * isOpen)));
          vec3 lycra = uShorts;
          // A broad band of the second colour above the knee, with a slim edge that rises towards the outside
          float band = vLimb.y - 0.47 + (abs(vRest.x) - ${f(hip[0])}) * 0.9;
          lycra = mix(lycra, uTrim, rEdge(band + 0.022));
          lycra = mix(lycra, uPanel, rEdge(band));
          lycra = mix(lycra, uTrim, rEdge(vLimb.y - 0.62) * 0.9);
          rCol = mix(rCol, lycra, shorts);
          // The jersey ends over the shorts and shades them a little
          rCol *= 1.0 - 0.35 * smoothstep(-0.012, 0.0, hem) * step(hem, 0.0) * shorts;
          rCol = mix(rCol, print, jersey);
          shorts *= 1.0 - jersey;
          float sock = rEdge(vLimb.y - uSockTop) * (1.0 - shorts);
          vec3 knit = uSock * (0.94 + 0.06 * step(0.5, fract(vLimb.y * 150.0)) * rNear);
          if (uSockArt > 0.5) {
            vec3 mid = mix(vec3(${knee.map(f).join(',')}), vec3(${ankle.map(f).join(',')}), clamp(vLimb.y - 1.0, 0.0, 1.0));
            vec2 g = vec2(atan(abs(vRest.x) - mid.x, vRest.z - mid.z) * 0.95493, (vLimb.y - 1.0) * 15.0);
            vec3 art = dot(uSock, vec3(0.33)) > 0.5 && dot(uTrim, vec3(0.33)) > 0.5 ? vec3(0.02) : uTrim;
            float on1 = 0.0;
            if (uSockArt < 1.5) on1 = rEdge(0.24 - abs(fract(g.y * 0.75) - 0.5));
            else if (uSockArt < 2.5) { vec2 c = vec2(g.x + 0.5 * mod(floor(g.y), 2.0), g.y); on1 = rEdge(0.27 - length(fract(c) - 0.5)); }
            else { vec2 c = fract(vec2(g.x * 0.6667, g.y * 0.4)) - 0.5; on1 = rEdge(0.34 - abs(c.x) - abs(c.y)); knit = mix(knit, mix(uSock, art, 0.5), rEdge(0.022 - abs(abs(c.x - c.y) - 0.0)) * (1.0 - on1)); }
            knit = mix(knit, art, on1);
          } else knit = mix(knit, uTrim, rEdge(vLimb.y - uSockTop - 0.055) * rEdge(uSockTop + 0.085 - vLimb.y));
          rCol = mix(rCol, knit, sock);
          rCloth = max(max(jersey, shorts), sock);
          // Every hem casts a hint of shadow on what is under it
          float under = smoothstep(0.03, 0.0, -(sleeve * 0.29 - 0.0)) * step(sleeve, 0.0) + smoothstep(0.045, 0.0, vLimb.y - 0.7) * step(0.7, vLimb.y)
                      + smoothstep(0.03, 0.0, uSockTop - vLimb.y) * step(vLimb.y, uSockTop);
          rCol *= 1.0 - 0.28 * clamp(under, 0.0, 1.0) * (1.0 - rCloth) * step(0.02, vLimb.x + vLimb.y);
          rRough = mix(rRough, mix(0.86, 0.8, shorts), rCloth);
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
          // Back along the forearm from the wrist
          float cuff = ${pastWrist('vRest')} - ${f(CUFF_M)};
          if (cuff > 0.0 && uGloves > 0.5) discard;
          float tips = vRest.z - ${f(wrist[2] - 0.079)};
          float cloth = uGloves < 0.5 ? 0.0 : uGloves < 1.5 ? rEdge(tips) * max(rEdge(abs(vRest.x) - ${f(wrist[0] - 0.012)}), rEdge(cuff + 0.042)) : 1.0;
          rCol = mix(rSkin * mix(vec3(1.0, 0.93, 0.9), vec3(1.0), smoothstep(-0.03, 0.0, cuff)), uGlove * (0.9 + 0.2 * rGrain * rNear), cloth);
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
          normal = normalize(normal + (viewMatrix * vec4(nx - n0, ny - n0, nz - n0, 0.0)).xyz * 0.32 * rCloth * rNear);
        }
        #ifndef WD_PLAIN
        if (rCloth > 0.0 && vKind < 0.5) {
          // Folds where a bent body gathers the cloth: across the small of the back, at the hips and in the sleeves
          float gather = max(smoothstep(0.2, 0.02, abs(vRest.y - 1.03)), max(smoothstep(0.1, 0.3, vLimb.x), smoothstep(0.42, 0.62, vLimb.y) * 0.5));
          // Shorts are stretched tight, so they hardly fold
          float fit = mix(0.22, 1.0, smoothstep(0.94, 1.02, vRest.y));
          vec3 fp = vRest * vec3(7.0, 34.0, 26.0) + vec3(0.0, rNoise(vRest * 9.0) * 3.0, 0.0);
          float f0 = rNoise(fp), fy = rNoise(fp + vec3(0.0, 0.3, 0.0)), fz = rNoise(fp + vec3(0.0, 0.0, 0.3));
          normal = normalize(normal + (viewMatrix * vec4(0.0, fy - f0, fz - f0, 0.0)).xyz * (0.35 + 1.1 * gather) * fit * rCloth);
        }
        #endif`
      )
      .replace(
        '#include <aomap_fragment>',
        /* glsl */ `
        // Where skin shades itself the light that gets through is red
        vec3 rAo = mix(vec3(vOpen), pow(vec3(vOpen), vec3(0.72, 1.08, 1.18)), rSkinAmt);
        reflectedLight.indirectDiffuse *= rAo;
        reflectedLight.directDiffuse *= mix(vec3(1.0), rAo, 0.45);
        reflectedLight.indirectSpecular *= vOpen;
        reflectedLight.directSpecular *= vOpen;
        // Light caught in the nap of the cloth and at the edge of the skin, which lifts a rider off the road behind
        float rRim = pow(1.0 - clamp(abs(dot(normal, normalize(vViewPosition))), 0.0, 1.0), 3.0) * vOpen;
        reflectedLight.indirectDiffuse += rRim * (reflectedLight.indirectDiffuse * 1.6 + 0.035) * mix(0.6, 1.0, rCloth);`
      );
  };
  return mat;
}

export interface BikeUniforms {
  uFinish: { value: number };
  uPattern: { value: number };
  uAccent: { value: THREE.Color };
  uTape: { value: THREE.Color };
  uBottle: { value: THREE.Color };
  uName: { value: THREE.Texture };
}

/** Frame, bars, saddle and bottles. `color` of the material is the paint. */
export function createBikeMaterial(paint: string, accent: string, tape: string, bottle: string, isShowpiece: boolean, name: THREE.Texture): THREE.MeshStandardMaterial & { bike: BikeUniforms } {
  const bike: BikeUniforms = { uFinish: { value: 0 }, uPattern: { value: 0 }, uAccent: { value: color(accent) }, uTape: { value: color(tape) }, uBottle: { value: color(bottle) }, uName: { value: name } };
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
        uniform vec3 uAccent, uTape, uBottle; uniform float uFinish, uPattern; uniform sampler2D uName; varying vec3 vRest; varying float vOpen; varying float vKind;
        ${NOISE}
        float rEdge(float d) { float w = max(fwidth(d), 1e-5) * 0.8; return smoothstep(-w, w, d); }`
      )
      .replace(
        '#include <map_fragment>',
        /* glsl */ `
        float bPaint = 0.0;
        float bRough = roughness, bMetal = metalness; float bCoat = 1.0;
        if (vKind < 0.5) {
          // Raw carbon at the rear and the fork tips, two bands across the down tube
          float dt = dot(vRest.yz - vec2(0.275, 0.085), normalize(vec2(0.43, -0.483)));
          float onDown = step(vRest.z, 0.06) * step(-0.36, vRest.z) * step(vRest.y, 0.36 - (vRest.z - 0.06) * 0.98);
          float band = (rEdge(dt - 0.43) * rEdge(0.47 - dt) + rEdge(dt - 0.485) * rEdge(0.497 - dt)) * onDown;
          float tips = max(rEdge(0.47 - vRest.y - 0.0) * step(vRest.z, -0.4), rEdge(vRest.z - 0.33));
          float fade = max(rEdge(0.485 - vRest.y) * step(vRest.z, -0.4), rEdge(vRest.z - 0.315)) - tips;
          if (uPattern < 0.5) diffuseColor.rgb = mix(diffuseColor.rgb, uAccent, clamp(band + fade, 0.0, 1.0));
          else if (uPattern < 1.5) {
            float speck = rNoise(vRest * 420.0) * 0.16 - 0.08;
            diffuseColor.rgb = mix(uAccent, diffuseColor.rgb, smoothstep(0.38, 0.66, vRest.y + vRest.z * -0.12 + speck));
          } else if (uPattern < 2.5) {
            float s = rNoise(vRest * 34.0) * 0.62 + rNoise(vRest * 95.0) * 0.38;
            diffuseColor.rgb = mix(diffuseColor.rgb, uAccent, rEdge(s - 0.6));
            diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.9), rEdge(rNoise(vRest * 60.0 + 9.0) * 0.6 + rNoise(vRest * 170.0) * 0.4 - 0.69));
          } else {
            vec3 q = vRest * 13.0; q += vec3(rNoise(q + 3.1), rNoise(q + 7.7), rNoise(q + 1.3)) * 2.4;
            float vein = abs(rNoise(q) - 0.5) * 2.0;
            diffuseColor.rgb = mix(uAccent, diffuseColor.rgb, smoothstep(0.015, 0.09, vein));
            diffuseColor.rgb *= 0.82 + 0.36 * rNoise(q * 0.7);
          }
          // The name along the down tube, readable from both sides
          vec2 onTube = vec2((dt - 0.12) / 0.27, 0.5 + dot(vRest.yz - vec2(0.275, 0.085), normalize(vec2(0.483, 0.43))) / 0.036);
          if (vRest.x < 0.0) onTube.x = 1.0 - onTube.x;
          float inName = step(0.0, onTube.x) * step(onTube.x, 1.0) * step(0.0, onTube.y) * step(onTube.y, 1.0) * step(0.012, abs(vRest.x));
          vec3 nameInk = dot(diffuseColor.rgb, vec3(0.3, 0.6, 0.1)) > 0.32 ? vec3(0.02) : vec3(0.92);
          diffuseColor.rgb = mix(diffuseColor.rgb, nameInk, texture2D(uName, onTube).r * inName * onDown);
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.018), tips);
          bPaint = 1.0 - tips;
          if (uFinish > 0.5 && uFinish < 1.5) { bRough = 0.72; bMetal = 0.0; bCoat = 0.0; }
          else if (uFinish > 1.5) { bMetal = mix(bMetal, 0.62, bPaint); bRough = 0.34; }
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
      .replace(
        '#include <lights_physical_fragment>',
        /* glsl */ `
        if (uFinish > 1.5 && uFinish < 2.5) {
          // Flakes: tiny mirrors that each catch the light at their own angle
          vec3 cell = floor(vRest * 900.0);
          vec3 tip = vec3(rHash(cell), rHash(cell + 11.0), rHash(cell + 23.0)) - 0.5;
          float close = 1.0 - smoothstep(0.0008, 0.003, fwidth(vRest.x) + fwidth(vRest.y) + fwidth(vRest.z));
          normal = normalize(normal + tip * 0.55 * close * bPaint);
        } else if (uFinish > 2.5) {
          float edge = 1.0 - abs(dot(normal, normalize(vViewPosition)));
          vec3 shift = 0.5 + 0.5 * cos(6.28318 * (vec3(0.0, 0.33, 0.67) + edge * 1.25 + 0.42));
          diffuseColor.rgb = mix(diffuseColor.rgb, shift * 0.85, bPaint * (0.35 + 0.6 * smoothstep(0.05, 0.6, edge)));
        }
        #include <lights_physical_fragment>
        #ifdef USE_CLEARCOAT
        material.clearcoat *= bCoat;
        #endif`
      )
      .replace(
        '#include <aomap_fragment>',
        'reflectedLight.indirectDiffuse *= vOpen; reflectedLight.indirectSpecular *= vOpen; reflectedLight.directDiffuse *= mix(1.0, vOpen, 0.35);'
      );
  };
  return Object.assign(mat, { bike });
}

export interface HeadwearUniforms {
  uArt: { value: number };
  uAccent: { value: THREE.Color };
}

/** Helmet shell with its straps, or a head of hair. */
export function createHeadwearMaterial(hex: string, kind: 'helmet' | 'hair', accent = '#ffffff'): THREE.MeshStandardMaterial & { art: HeadwearUniforms } {
  const mat = new THREE.MeshStandardMaterial({ color: hex, roughness: kind === 'helmet' ? 0.24 : 0.82, metalness: 0.02, envMapIntensity: kind === 'helmet' ? 1.1 : 0.7 });
  const art: HeadwearUniforms = { uArt: { value: 0 }, uAccent: { value: color(accent) } };
  mat.customProgramCacheKey = () => `rider-${kind}`;
  mat.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, art);
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float aOpen; attribute float aKind; varying float vOpen; varying float vKind; varying vec3 vRest;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvOpen = aOpen * 0.5 + 0.5; vKind = aKind; vRest = position;');
    s.fragmentShader = s.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>\nvarying float vOpen; varying float vKind; varying vec3 vRest; uniform float uArt; uniform vec3 uAccent;\n${NOISE}
        float rEdge(float d) { float w = max(fwidth(d), 1e-5) * 0.8; return smoothstep(-w, w, d); }`
      )
      .replace(
        '#include <map_fragment>',
        kind === 'helmet'
          ? /* glsl */ `float hMetal = metalness, hRough = roughness;
        if (vKind > 0.5) diffuseColor.rgb = vec3(0.02);
        else {
          vec3 q = vRest; float ax = abs(q.x);
          // Never the shell's own colour again
          vec3 ink = distance(uAccent, diffuseColor.rgb) > 0.22 ? uAccent : dot(diffuseColor.rgb, vec3(0.3, 0.6, 0.1)) > 0.3 ? vec3(0.02) : vec3(0.85);
          if (uArt > 0.5 && uArt < 1.5) diffuseColor.rgb = mix(diffuseColor.rgb, ink, max(rEdge(0.017 - ax), rEdge(0.0035 - abs(ax - 0.024))) * step(0.03, q.y));
          else if (uArt > 1.5 && uArt < 2.5) diffuseColor.rgb = mix(diffuseColor.rgb, ink, rEdge(q.z * 0.9 - q.y * 0.55 + ax * 0.35 + 0.012));
          else if (uArt > 2.5 && uArt < 3.5) {
            vec3 n = normalize(q - vec3(0.0, 0.01, 0.02));
            vec2 g = vec2(atan(n.x, n.z) * 3.1831, n.y * 6.5); g.x += 0.5 * mod(floor(g.y), 2.0);
            vec2 c = (fract(g) - 0.5) * vec2(max(0.25, sqrt(1.0 - n.y * n.y)), 0.95);
            diffuseColor.rgb = mix(vec3(0.93), vec3(0.72, 0.02, 0.035), rEdge(0.28 - length(c)));
          } else if (uArt > 3.5 && uArt < 4.5) {
            vec2 g = floor(vec2(q.x * 46.0 + 0.5, (q.z + q.y * 0.4) * 46.0));
            diffuseColor.rgb = mix(diffuseColor.rgb, ink, step(0.5, mod(g.x + g.y, 2.0)));
          } else if (uArt > 4.5) { diffuseColor.rgb = vec3(0.95, 0.62, 0.16); hMetal = 1.0; hRough = 0.2; }
          // Down in the vents and inside there is dark foam; the tail of a time trial helmet is all shell
          float shell = vKind < -0.5 ? 1.0 : smoothstep(0.985, 1.02, length((vRest - vec3(0.0, 0.026, 0.012)) / vec3(0.0875, 0.1015, 0.113)));
          diffuseColor.rgb = mix(vec3(0.014), diffuseColor.rgb, shell); hMetal *= shell; hRough = mix(0.8, hRough, shell);
        }`
          : `float hMetal = metalness, hRough = roughness;
        diffuseColor.rgb *= 0.55 + 0.85 * rNoise(vec3(vRest.x * 800.0, vRest.y * 120.0, vRest.z * 420.0));`
      )
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = hRough;')
      .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = hMetal;')
      .replace('#include <aomap_fragment>', 'reflectedLight.indirectDiffuse *= vOpen; reflectedLight.indirectSpecular *= vOpen; reflectedLight.directDiffuse *= mix(1.0, vOpen, 0.5); reflectedLight.directSpecular *= vOpen;');
  };
  return Object.assign(mat, { art });
}

export interface WheelUniforms {
  uWheel: { value: number };
  uAccent: { value: THREE.Color };
}

/** Tyres and rims: black, tan side walls, white lettering or coloured rims. */
export function createWheelMaterial(accent: string): THREE.MeshStandardMaterial & { wheel: WheelUniforms } {
  const mat = new THREE.MeshStandardMaterial({ roughness: 0.55, metalness: 0.05, vertexColors: true });
  const wheel: WheelUniforms = { uWheel: { value: 0 }, uAccent: { value: color(accent) } };
  mat.customProgramCacheKey = () => 'rider-wheel';
  mat.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, wheel);
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vRest;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvRest = position;');
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vRest; uniform float uWheel; uniform vec3 uAccent;\nfloat rEdge(float d) { float w = max(fwidth(d), 1e-5) * 0.8; return smoothstep(-w, w, d); }')
      .replace(
        '#include <color_fragment>',
        /* glsl */ `#include <color_fragment>
        float r = length(vRest.yz);
        if (uWheel > 0.5 && uWheel < 1.5) diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.52, 0.3, 0.13), rEdge(r - 0.3155) * rEdge(0.3345 - r));
        else if (uWheel > 1.5 && uWheel < 2.5) {
          // Three words that nobody can read at speed
          float a = atan(vRest.y, vRest.z) / 6.2831853 * 3.0;
          float word = fract(a); float cell = word * 13.0; float at = floor(cell);
          float glyph = rEdge(0.36 - abs(fract(cell) - 0.5)) * step(2.0, at) * step(at, 9.0) * step(0.5, mod(at * 7.0 + 3.0, 5.0));
          float up = (r - 0.2885) / 0.0125;
          glyph *= 1.0 - step(abs(fract(cell) - 0.5), 0.17) * step(abs(up - 0.5 - 0.22 * mod(at, 2.0) + 0.11), 0.17);
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.85), glyph * rEdge(r - 0.2885) * rEdge(0.301 - r));
        } else if (uWheel > 2.5) diffuseColor.rgb = mix(diffuseColor.rgb, uAccent * 0.9, rEdge(0.3055 - r));`
      );
  };
  return Object.assign(mat, { wheel });
}

/** Derailleurs and chain; only the chain changes. */
export function createDrivetrainMaterial(): THREE.MeshStandardMaterial & { chain: { value: number } } {
  const mat = new THREE.MeshStandardMaterial({ roughness: 0.34, metalness: 0.75, vertexColors: true });
  const chain = { value: 0 };
  mat.customProgramCacheKey = () => 'rider-chain';
  mat.onBeforeCompile = (s) => {
    s.uniforms.uChain = chain;
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vRest;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvRest = position;');
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform float uChain; varying vec3 vRest;')
      .replace(
        '#include <color_fragment>',
        /* glsl */ `#include <color_fragment>
        if (uChain > 0.5 && vColor.r > 0.1 && vColor.r < 0.14) {
          diffuseColor.rgb = uChain < 1.5 ? vec3(1.0, 0.66, 0.2) : 0.5 + 0.5 * cos(6.28318 * (vec3(0.0, 0.33, 0.67) + vRest.z * 9.0 + vRest.y * 7.0));
        }`
      );
  };
  return Object.assign(mat, { chain });
}
