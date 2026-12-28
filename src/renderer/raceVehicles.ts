import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { CourseSpline } from '../engine/CourseSpline';

function paint(geo: THREE.BufferGeometry, color: string): THREE.BufferGeometry {
  const g = geo.index ? geo.toNonIndexed() : geo;
  g.deleteAttribute('uv');
  const n = g.getAttribute('position').count;
  const c = new THREE.Color(color);
  const arr = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) c.toArray(arr, i * 3);
  g.setAttribute('color', new THREE.BufferAttribute(arr, 3));
  return g;
}
const box = (w: number, h: number, d: number, x: number, y: number, z: number, c: string) => paint(new THREE.BoxGeometry(w, h, d).translate(x, y, z), c);
const wheel = (r: number, w: number, x: number, z: number) => [
  paint(new THREE.CylinderGeometry(r, r, w, 18).rotateZ(Math.PI / 2).translate(x, r, z), '#15171b'),
  paint(new THREE.CylinderGeometry(r * 0.6, r * 0.6, w + 0.02, 12).rotateZ(Math.PI / 2).translate(x, r, z), '#aab2bd'),
];

/** Side profile extruded across the car's width; z runs front (-) to back (+). */
function extrude(profile: Array<[number, number]>, width: number, color: string) {
  const shape = new THREE.Shape(profile.map(([z, y]) => new THREE.Vector2(z, y)));
  const g = new THREE.ExtrudeGeometry(shape, { depth: width - 0.12, bevelEnabled: true, bevelSize: 0.06, bevelThickness: 0.06, bevelSegments: 2 });
  g.translate(0, 0, -(width - 0.12) / 2).rotateY(-Math.PI / 2);
  return paint(g, color);
}

function roofBike(x: number, frameHex: string, barHex: string): THREE.BufferGeometry[] {
  const wheelY = 1.98;
  const r = 0.27;
  const zF = 1.2;
  const zR = 1.88;
  return [
    // Rack rail holding the bike upright on the car roof
    box(0.05, 0.04, 0.92, x, 1.66, 1.54, '#334155'),
    paint(new THREE.TorusGeometry(r, 0.022, 6, 16).rotateY(Math.PI / 2).translate(x, wheelY, zF), '#131519'),
    paint(new THREE.TorusGeometry(r, 0.022, 6, 16).rotateY(Math.PI / 2).translate(x, wheelY, zR), '#131519'),
    paint(new THREE.CylinderGeometry(r * 0.65, r * 0.65, 0.02, 10).rotateZ(Math.PI / 2).translate(x, wheelY, zF), '#8a929d'),
    paint(new THREE.CylinderGeometry(r * 0.65, r * 0.65, 0.02, 10).rotateZ(Math.PI / 2).translate(x, wheelY, zR), '#8a929d'),
    // Main frame diamond + saddle + drop bar silhouette
    box(0.032, 0.045, 0.44, x, 2.22, 1.52, frameHex),
    box(0.032, 0.28, 0.045, x, 2.1, 1.68, frameHex),
    box(0.032, 0.34, 0.045, x, 2.09, 1.33, frameHex),
    box(0.04, 0.03, 0.14, x, 2.34, 1.72, '#15171b'),
    box(0.22, 0.026, 0.035, x, 2.3, 1.24, barHex),
  ];
}

function buildLeadCar() {
  const red = '#c81e1e';
  const glass = '#0b1220';
  return mergeGeometries([
    extrude([[-2.2, 0.38], [-2.25, 0.72], [-1.95, 0.88], [-0.95, 0.98], [2.05, 1.0], [2.2, 0.75], [2.15, 0.38]], 1.84, red),
    extrude([[-0.95, 0.98], [-0.2, 1.48], [1.65, 1.5], [2.0, 1.0]], 1.56, glass),
    extrude([[-0.12, 1.47], [-0.05, 1.54], [1.55, 1.55], [1.6, 1.49]], 1.5, red),
    ...[-0.8, 0.8].flatMap((x) => [...wheel(0.33, 0.2, x, -1.4), ...wheel(0.33, 0.2, x, 1.35)]),
    ...[-0.7, 0.7].map((x) => box(0.34, 0.13, 0.05, x, 0.8, 2.2, '#ef4444')),
    box(1.0, 0.26, 0.03, 0, 0.62, 2.23, '#f8fafc'),
    // Roof sign, amber beacon bar, rack crossbars, 2 spare pro bikes & antennas
    box(1.3, 0.34, 0.22, 0, 1.76, 0.5, '#f8fafc'),
    box(1.1, 0.2, 0.24, 0, 1.76, 0.5, '#facc15'),
    box(1.38, 0.045, 0.07, 0, 1.61, 1.18, '#334155'),
    box(1.38, 0.045, 0.07, 0, 1.61, 1.86, '#334155'),
    ...roofBike(-0.38, '#2563eb', '#15171b'),
    ...roofBike(0.38, '#facc15', '#15171b'),
    ...[-0.5, 0.5].map((x) => paint(new THREE.CylinderGeometry(0.008, 0.008, 1.3, 4).translate(x, 2.15, 1.4), '#334155')),
  ])!;
}

function buildTvMoto() {
  type V = [number, number, number];
  /** Tapered limb between two points. */
  const limb = (a: V, b: V, ra: number, rb: number, c: string) => {
    const from = new THREE.Vector3(...a);
    const to = new THREE.Vector3(...b);
    const len = from.distanceTo(to);
    const g = mergeGeometries([
      new THREE.CylinderGeometry(rb, ra, len, 9, 1, true).translate(0, len / 2, 0),
      new THREE.SphereGeometry(ra, 9, 6),
      new THREE.SphereGeometry(rb, 9, 6).translate(0, len, 0),
    ])!;
    g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), to.sub(from).normalize())).translate(...a);
    return paint(g, c);
  };
  const ball = (r: number, sx: number, sy: number, sz: number, at: V, c: string) => paint(new THREE.SphereGeometry(r, 16, 11).scale(sx, sy, sz).translate(...at), c);
  const both = (f: (s: number) => THREE.BufferGeometry[]) => [-1, 1].flatMap(f);
  const tyre = (z: number, r: number, w: number) => [
    paint(new THREE.TorusGeometry(r - w * 0.5, w * 0.55, 9, 24).rotateY(Math.PI / 2).translate(0, r, z), '#131519'),
    paint(new THREE.CylinderGeometry(r * 0.52, r * 0.52, 0.05, 20).rotateZ(Math.PI / 2).translate(0, r, z), '#8a929d'),
    ...Array.from({ length: 5 }, (_, i) => paint(new THREE.BoxGeometry(0.05, r * 1.35, 0.045).rotateX((i / 5) * Math.PI).translate(0, r, z), '#3a4049')),
  ];
  const white = '#e9edf2';
  const dark = '#1b2028';
  const person = (hipZ: number, jacket: string, helmet: string, looksBack: boolean) => {
    const f = looksBack ? 1 : -1;
    const lean = looksBack ? 0.05 : -0.1;
    const chest: V = [0, 1.36, hipZ + lean];
    return [
      limb([0, 0.96, hipZ], chest, 0.165, 0.2, jacket),
      limb([-0.15, 1.42, hipZ + lean], [0.15, 1.42, hipZ + lean], 0.085, 0.085, jacket),
      ball(0.145, 0.95, 1.05, 1.12, [0, 1.71, hipZ + lean * 1.2], helmet),
      ball(0.125, 0.96, 0.52, 0.8, [0, 1.71, hipZ + lean * 1.2 + f * 0.062], '#0b0f16'),
      ...both((s) => [
        limb([s * 0.11, 0.95, hipZ], [s * 0.27, 0.86, hipZ - 0.4], 0.095, 0.07, dark),
        limb([s * 0.27, 0.86, hipZ - 0.4], [s * 0.25, 0.42, hipZ - 0.16], 0.068, 0.05, dark),
        ball(0.075, 0.75, 0.6, 1.7, [s * 0.25, 0.37, hipZ - 0.2], '#0f1216'),
      ]),
      ...(looksBack
        ? [
            limb([0.21, 1.42, hipZ + lean], [0.36, 1.32, hipZ + 0.2], 0.062, 0.05, jacket),
            limb([0.36, 1.32, hipZ + 0.2], [0.2, 1.56, hipZ + 0.36], 0.05, 0.042, jacket),
            limb([-0.21, 1.42, hipZ + lean], [-0.26, 1.27, hipZ + 0.24], 0.062, 0.05, jacket),
            limb([-0.26, 1.27, hipZ + 0.24], [0.06, 1.55, hipZ + 0.4], 0.05, 0.042, jacket),
          ]
        : both((s) => [
            limb([s * 0.21, 1.42, hipZ + lean], [s * 0.35, 1.2, hipZ - 0.24], 0.062, 0.05, jacket),
            limb([s * 0.35, 1.2, hipZ - 0.24], [s * 0.34, 1.11, hipZ - 0.52], 0.05, 0.042, jacket),
          ])),
    ];
  };
  return mergeGeometries([
    ...tyre(-0.8, 0.33, 0.13),
    ...tyre(0.74, 0.33, 0.18),
    // Fairing, tank, seat and tail
    ball(0.3, 0.86, 0.82, 1.15, [0, 0.93, -0.62], white),
    ball(0.27, 0.95, 0.7, 1.35, [0, 0.98, -0.3], white),
    limb([0, 0.62, -0.42], [0, 0.6, 0.34], 0.23, 0.17, '#2a3038'),
    limb([0, 0.86, 0.02], [0, 0.88, 0.8], 0.15, 0.13, dark),
    limb([0, 0.74, 0.4], [0, 0.8, 1.02], 0.12, 0.07, white),
    ball(0.17, 1, 0.32, 1.9, [0, 0.67, -0.82], white),
    ball(0.11, 1.35, 0.6, 0.5, [0, 0.93, -0.93], '#f4f7fb'),
    paint(new THREE.CylinderGeometry(0.29, 0.36, 0.36, 14, 1, true, Math.PI * 0.62, Math.PI * 0.76).rotateX(-0.42).translate(0, 1.23, -0.58), '#5b6876'),
    ...both((s) => [
      limb([s * 0.1, 0.33, -0.8], [s * 0.12, 0.98, -0.55], 0.032, 0.036, '#9aa3ae'),
      limb([s * 0.1, 0.33, 0.74], [s * 0.1, 0.5, 0.16], 0.036, 0.045, '#5b6370'),
      limb([0, 1.08, -0.46], [s * 0.36, 1.1, -0.44], 0.018, 0.022, dark),
      limb([s * 0.2, 1.1, -0.55], [s * 0.38, 1.24, -0.58], 0.01, 0.01, dark),
      ball(0.07, 1.1, 0.7, 0.3, [s * 0.41, 1.26, -0.58], dark),
      limb([s * 0.21, 0.4, 0.2], [s * 0.23, 0.47, 0.88], 0.045, 0.062, '#a7afb9'),
      // Hard cases with rounded corners
      ball(0.24, 0.52, 0.85, 1.25, [s * 0.36, 0.72, 0.72], '#2b323c'),
      box(0.012, 0.05, 0.4, s * 0.486, 0.76, 0.72, '#facc15'),
    ]),
    box(0.2, 0.05, 0.03, 0, 0.84, 1.07, '#ef4444'),
    box(0.17, 0.12, 0.015, 0, 0.7, 1.05, '#e8c93a'),
    ...person(0.02, '#2563a8', '#f1f5f9', false),
    ...person(0.5, '#d9a514', '#20262f', true),
    // Shoulder camera pointing back at the race
    limb([0.17, 1.62, 0.5], [0.17, 1.62, 0.84], 0.075, 0.07, '#20252d'),
    paint(new THREE.CylinderGeometry(0.07, 0.055, 0.2, 14).rotateX(Math.PI / 2).translate(0.17, 1.62, 0.97), '#0b0f16'),
  ])!;
}

function linVec3(hex: string): string {
  const c = new THREE.Color(hex);
  return `vec3(${c.r.toFixed(4)}, ${c.g.toFixed(4)}, ${c.b.toFixed(4)})`;
}

/**
 * Physical clearcoat metallic shader for race vehicles: classifies paint, dark
 * reflective windscreen glass, matte rubber tires, bare alloy rims, and emissive
 * LED brake lights / roof beacons directly from vertex colors.
 */
export function createVehicleMaterial(time: { value: number } = { value: 0 }): THREE.MeshPhysicalMaterial {
  const mat = new THREE.MeshPhysicalMaterial({
    vertexColors: true,
    roughness: 0.28,
    metalness: 0.22,
    clearcoat: 0.86,
    clearcoatRoughness: 0.08,
    envMapIntensity: 1.35,
  });
  const glassA = linVec3('#0b1220');
  const glassB = linVec3('#0b0f16');
  const glassC = linVec3('#5b6876');
  const tireA = linVec3('#15171b');
  const tireB = linVec3('#131519');
  const tireC = linVec3('#0f1216');
  const metalA = linVec3('#aab2bd');
  const metalB = linVec3('#8a929d');
  const metalC = linVec3('#9aa3ae');
  const metalD = linVec3('#a7afb9');
  const tailLed = linVec3('#ef4444');
  const beacon = linVec3('#facc15');

  mat.onBeforeCompile = (shader) => {
    shader.uniforms.wdTime = time;
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform float wdTime;')
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        vec3 wdVc = vColor.rgb;
        float wdMatchG = max(max(
          1.0 - smoothstep(0.010, 0.022, length(wdVc - ${glassA})),
          1.0 - smoothstep(0.010, 0.022, length(wdVc - ${glassB}))),
          1.0 - smoothstep(0.012, 0.026, length(wdVc - ${glassC})));
        float wdIsTire = max(max(
          1.0 - smoothstep(0.010, 0.022, length(wdVc - ${tireA})),
          1.0 - smoothstep(0.010, 0.022, length(wdVc - ${tireB}))),
          1.0 - smoothstep(0.010, 0.022, length(wdVc - ${tireC})));
        float wdIsMetal = max(max(
          1.0 - smoothstep(0.016, 0.032, length(wdVc - ${metalA})),
          1.0 - smoothstep(0.016, 0.032, length(wdVc - ${metalB}))),
          max(
            1.0 - smoothstep(0.016, 0.032, length(wdVc - ${metalC})),
            1.0 - smoothstep(0.016, 0.032, length(wdVc - ${metalD}))));
        float wdIsGlass = wdMatchG * (1.0 - wdIsTire);
        float wdIsTailLed = 1.0 - smoothstep(0.025, 0.055, length(wdVc - ${tailLed}));
        float wdIsBeacon = 1.0 - smoothstep(0.025, 0.055, length(wdVc - ${beacon}));`
      )
      .replace(
        '#include <roughnessmap_fragment>',
        `#include <roughnessmap_fragment>
        roughnessFactor = mix(roughnessFactor, 0.22, wdIsMetal);
        roughnessFactor = mix(roughnessFactor, 0.88, wdIsTire);
        roughnessFactor = mix(roughnessFactor, 0.05, wdIsGlass);`
      )
      .replace(
        '#include <metalnessmap_fragment>',
        `#include <metalnessmap_fragment>
        metalnessFactor = mix(metalnessFactor, 0.85, wdIsMetal);
        metalnessFactor = mix(metalnessFactor, 0.0, wdIsTire);
        metalnessFactor = mix(metalnessFactor, 0.25, wdIsGlass);`
      )
      .replace(
        '#include <emissivemap_fragment>',
        `#include <emissivemap_fragment>
        float wdPulse = 0.55 + 0.65 * (0.5 + 0.5 * sin(wdTime * 9.0));
        totalEmissiveRadiance += wdIsTailLed * vec3(2.3, 0.14, 0.10) + wdIsBeacon * vec3(1.5, 1.1, 0.12) * wdPulse;`
      )
      .replace(
        '#include <lights_physical_fragment>',
        `#include <lights_physical_fragment>
        #ifdef USE_CLEARCOAT
        material.clearcoat = saturate(mix(material.clearcoat, 0.0, wdIsTire));
        material.clearcoat = saturate(mix(material.clearcoat, 1.0, wdIsGlass));
        #endif`
      );
  };
  mat.customProgramCacheKey = () => 'race-vehicle-pbr-v1';
  return mat;
}

function buildBroadcastHeli(): { group: THREE.Group; mainRotor: THREE.Mesh; tailRotor: THREE.Mesh; mats: THREE.Material[]; geos: THREE.BufferGeometry[] } {
  const group = new THREE.Group();
  const bodyGeo = mergeGeometries([
    // Aerodynamic white/blue TV broadcast fuselage & cabin glass bubble
    paint(new THREE.SphereGeometry(0.95, 14, 10).scale(0.88, 0.76, 1.85).translate(0, 0.15, 0), '#f1f5f9'),
    paint(new THREE.SphereGeometry(0.82, 12, 8).scale(0.82, 0.62, 1.05).translate(0, 0.22, -0.95), '#0b1220'),
    paint(new THREE.BoxGeometry(1.42, 0.22, 1.9).translate(0, -0.05, 0.15), '#0284c7'),
    // Tail boom, fin, horizontal stabilizers & skids
    paint(new THREE.CylinderGeometry(0.11, 0.24, 3.6, 8).rotateX(Math.PI / 2).translate(0, 0.34, 2.75), '#f1f5f9'),
    paint(new THREE.BoxGeometry(0.12, 1.15, 0.52).rotateX(-0.22).translate(0, 0.72, 4.42), '#0284c7'),
    paint(new THREE.BoxGeometry(1.65, 0.08, 0.34).translate(0, 0.35, 3.9), '#e2e8f0'),
    paint(new THREE.CylinderGeometry(0.045, 0.045, 2.9, 6).rotateX(Math.PI / 2).translate(-0.78, -0.78, -0.1), '#1e293b'),
    paint(new THREE.CylinderGeometry(0.045, 0.045, 2.9, 6).rotateX(Math.PI / 2).translate(0.78, -0.78, -0.1), '#1e293b'),
    paint(new THREE.BoxGeometry(0.07, 0.56, 0.07).translate(-0.78, -0.5, -0.65), '#334155'),
    paint(new THREE.BoxGeometry(0.07, 0.56, 0.07).translate(0.78, -0.5, -0.65), '#334155'),
    paint(new THREE.BoxGeometry(0.07, 0.56, 0.07).translate(-0.78, -0.5, 0.55), '#334155'),
    paint(new THREE.BoxGeometry(0.07, 0.56, 0.07).translate(0.78, -0.5, 0.55), '#334155'),
    // Nose gyro-stabilized TV camera gimbal + mast + blinking red tail beacon
    paint(new THREE.SphereGeometry(0.24, 10, 8).translate(0, -0.45, -1.55), '#1e293b'),
    paint(new THREE.CylinderGeometry(0.09, 0.14, 0.55, 8).translate(0, 1.05, 0.05), '#334155'),
    paint(new THREE.SphereGeometry(0.09, 6, 6).translate(0, 1.32, 4.46), '#ef4444'),
  ])!;
  const bodyMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.34, metalness: 0.25, envMapIntensity: 1.2 });
  const body = new THREE.Mesh(bodyGeo, bodyMat);
  group.add(body);

  const mainRotorGeo = mergeGeometries([
    paint(new THREE.BoxGeometry(7.2, 0.04, 0.24), '#111827'),
    paint(new THREE.BoxGeometry(0.24, 0.04, 7.2), '#111827'),
  ])!;
  const rotorMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.45, metalness: 0.4 });
  const mainRotor = new THREE.Mesh(mainRotorGeo, rotorMat);
  mainRotor.position.set(0, 1.32, 0.05);
  group.add(mainRotor);

  const tailRotorGeo = paint(new THREE.BoxGeometry(0.04, 1.3, 0.12), '#111827');
  const tailRotor = new THREE.Mesh(tailRotorGeo, rotorMat);
  tailRotor.position.set(0.14, 0.72, 4.42);
  group.add(tailRotor);

  return { group, mainRotor, tailRotor, mats: [bodyMat, rotorMat], geos: [bodyGeo, mainRotorGeo, tailRotorGeo] };
}

/** The race director's car ahead of the leaders, the TV motorbike along the bunch, and the overhead TV helicopter. */
export class RaceVehicles {
  private readonly time = { value: 0 };
  private mat = createVehicleMaterial(this.time);
  private car = new THREE.Mesh(buildLeadCar(), this.mat);
  private moto = new THREE.Mesh(buildTvMoto(), this.mat);
  private readonly heliParts = buildBroadcastHeli();
  private carDist = -1;
  private motoDist = -1;
  private sample;

  constructor(private scene: THREE.Scene, private spline: CourseSpline) {
    this.sample = spline.sampleAtDistance(0);
    for (const m of [this.car, this.moto]) {
      m.castShadow = true;
      m.frustumCulled = true;
      scene.add(m);
    }
    scene.add(this.heliParts.group);
  }

  /** Metres from the rider to the motorbike, or null when it is not on the road. */
  motoAheadM: number | null = null;

  private place(mesh: THREE.Mesh, dist: number, lat: number) {
    const s = this.spline.sampleAtDistanceInto(dist, this.sample);
    mesh.position.copy(s.position).addScaledVector(s.right, lat);
    mesh.rotation.set(Math.atan(s.grade), s.headingRad, 0, 'YXZ');
  }

  update(leaderDistM: number, playerDistM: number, elapsed: number, dt: number) {
    this.time.value = elapsed;
    const total = this.spline.totalLengthM;
    const ease = 1 - Math.exp(-1.4 * dt);
    const carTarget = leaderDistM + 58 + Math.sin(elapsed * 0.13) * 8;
    this.carDist = this.carDist < 0 || Math.abs(carTarget - this.carDist) > 120 ? carTarget : this.carDist + (carTarget - this.carDist) * ease;
    // Both leave the course before the finishing straight
    this.car.visible = this.carDist < total - 260;
    if (this.car.visible) this.place(this.car, this.carDist, -0.4);

    const motoTarget = playerDistM + 27 + Math.sin(elapsed * 0.085) * 21;
    this.motoDist = this.motoDist < 0 || Math.abs(motoTarget - this.motoDist) > 90 ? motoTarget : this.motoDist + (motoTarget - this.motoDist) * ease;
    this.moto.visible = this.motoDist > 3 && this.motoDist < total - 260 && this.motoDist < this.carDist - 12;
    if (this.moto.visible) this.place(this.moto, this.motoDist, 3.8);
    this.motoAheadM = this.moto.visible ? this.motoDist - playerDistM : null;

    // Overhead broadcast TV helicopter orbiting gently ahead of the peloton
    const heliOn = total >= 1200 && playerDistM < total - 220;
    this.heliParts.group.visible = heliOn;
    if (heliOn) {
      const hDist = Math.min(total - 80, playerDistM + 65 + Math.sin(elapsed * 0.17) * 20);
      const hLat = Math.sin(elapsed * 0.21) * 28;
      const hAlt = 36 + Math.sin(elapsed * 0.25) * 8;
      const hs = this.spline.sampleAtDistanceInto(hDist, this.sample);
      this.heliParts.group.position.copy(hs.position).addScaledVector(hs.right, hLat);
      this.heliParts.group.position.y += hAlt;
      const sweepVel = Math.cos(elapsed * 0.21);
      this.heliParts.group.rotation.set(-0.08, hs.headingRad + sweepVel * 0.35, -sweepVel * 0.18, 'YXZ');
      this.heliParts.mainRotor.rotation.y += dt * 26;
      this.heliParts.tailRotor.rotation.x += dt * 42;
    }
  }

  dispose() {
    for (const m of [this.car, this.moto]) {
      this.scene.remove(m);
      m.geometry.dispose();
    }
    this.scene.remove(this.heliParts.group);
    for (const g of this.heliParts.geos) g.dispose();
    for (const m of this.heliParts.mats) m.dispose();
    this.mat.dispose();
  }
}
