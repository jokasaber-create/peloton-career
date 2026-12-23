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
    // Roof sign and antennas
    box(1.3, 0.34, 0.22, 0, 1.76, 0.5, '#f8fafc'),
    box(1.1, 0.2, 0.24, 0, 1.76, 0.5, '#facc15'),
    ...[-0.5, 0.5].map((x) => paint(new THREE.CylinderGeometry(0.008, 0.008, 1.3, 4).translate(x, 2.15, 1.4), '#334155')),
  ])!;
}

function buildTvMoto() {
  const capsule = (r: number, l: number, c: string) => paint(new THREE.CapsuleGeometry(r, l, 3, 10), c);
  const person = (z: number, jacket: string, helmet: string, turned: boolean) => [
    capsule(0.17, 0.34, jacket).translate(0, 1.18, z),
    paint(new THREE.SphereGeometry(0.145, 14, 10).translate(0, 1.62, z), helmet),
    ...[-1, 1].map((s) => capsule(0.075, 0.38, '#1e293b').rotateX(-1.1).translate(s * 0.2, 0.82, z - 0.12)),
    ...[-1, 1].map((s) => capsule(0.055, 0.36, jacket).rotateX(turned ? 1.15 : -1.1).translate(s * 0.21, 1.27, z + (turned ? 0.2 : -0.22))),
  ];
  return mergeGeometries([
    ...wheel(0.32, 0.13, 0, -0.78),
    ...wheel(0.32, 0.17, 0, 0.72),
    extrude([[-0.62, 0.45], [-0.75, 0.95], [-0.45, 1.05], [0.75, 0.9], [0.85, 0.66], [0.3, 0.38]], 0.42, '#f1f5f9'),
    box(0.4, 0.1, 0.95, 0, 0.94, 0.28, '#1e293b'),
    ...[-1, 1].map((s) => box(0.22, 0.36, 0.5, s * 0.34, 0.66, 0.72, '#facc15')),
    box(0.7, 0.05, 0.05, 0, 1.12, -0.5, '#334155'),
    ...person(0.02, '#1d4ed8', '#f8fafc', false),
    ...person(0.5, '#facc15', '#0f172a', true),
    // Shoulder camera pointing back at the race
    box(0.17, 0.2, 0.46, 0.24, 1.58, 0.76, '#1f2937'),
    paint(new THREE.CylinderGeometry(0.075, 0.09, 0.16, 12).rotateX(Math.PI / 2).translate(0.24, 1.58, 1.06), '#0b1220'),
    box(0.1, 0.06, 0.03, 0, 0.86, 0.88, '#ef4444'),
  ])!;
}

/** The race director's car ahead of the leaders and the TV motorbike working along the bunch. */
export class RaceVehicles {
  private mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.32, metalness: 0.15, envMapIntensity: 1.1 });
  private car = new THREE.Mesh(buildLeadCar(), this.mat);
  private moto = new THREE.Mesh(buildTvMoto(), this.mat);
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
  }

  private place(mesh: THREE.Mesh, dist: number, lat: number) {
    const s = this.spline.sampleAtDistanceInto(dist, this.sample);
    mesh.position.copy(s.position).addScaledVector(s.right, lat);
    mesh.rotation.set(Math.atan(s.grade), s.headingRad, 0, 'YXZ');
  }

  update(leaderDistM: number, playerDistM: number, elapsed: number, dt: number) {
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
    if (this.moto.visible) this.place(this.moto, this.motoDist, 4.02);
  }

  dispose() {
    for (const m of [this.car, this.moto]) {
      this.scene.remove(m);
      m.geometry.dispose();
    }
    this.mat.dispose();
  }
}
