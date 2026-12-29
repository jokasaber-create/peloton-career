import * as THREE from 'three';

const RIDERS = 8;
const PER_RIDER = 12;
const MIN_MS = 7;

/** Water off the back wheels in the rain, or dust off a gravel road: one cloud of points, moved by the graphics card. */
export class RoadSpray {
  private readonly at = Array.from({ length: RIDERS }, () => new THREE.Vector4(0, 0, 0, 0));
  private readonly uniforms = { uT: { value: 0 }, uAt: { value: this.at }, uBack: { value: new THREE.Vector3() }, uPx: { value: 700 } };
  private readonly geo = new THREE.BufferGeometry();
  private readonly mat: THREE.ShaderMaterial;
  private readonly points: THREE.Points;
  private used = 0;

  constructor(private readonly scene: THREE.Scene, readonly isDust = false) {
    const n = RIDERS * PER_RIDER;
    const seed = new Float32Array(n * 3);
    for (let i = 0; i < n * 3; i++) seed[i] = Math.random();
    const slot = new Float32Array(n);
    for (let i = 0; i < n; i++) slot[i] = Math.floor(i / PER_RIDER);
    this.geo.setAttribute('position', new THREE.BufferAttribute(seed, 3));
    this.geo.setAttribute('slot', new THREE.BufferAttribute(slot, 1));
    this.mat = new THREE.ShaderMaterial({
      uniforms: this.uniforms,
      transparent: true,
      depthWrite: false,
      // xyz is where the back wheel meets the road, w the speed; zero speed hides the slot
      defines: isDust ? { DUST: '' } : {},
      vertexShader: `
        attribute float slot; uniform float uT; uniform float uPx; uniform vec4 uAt[${RIDERS}]; uniform vec3 uBack; varying float vA;
        void main() {
          vec4 at = uAt[int(slot + 0.5)];
          #ifdef DUST
          float age = fract(uT * (0.55 + position.x * 0.35) + position.y);
          #else
          float age = fract(uT * (2.2 + position.x) + position.y);
          #endif
          float force = clamp((at.w - ${MIN_MS.toFixed(1)}) / 6.0, 0.0, 1.0);
          vec3 p = at.xyz + uBack * (0.1 + age * (0.7 + 0.6 * force));
          p.y += 0.06 + (0.35 + 0.5 * position.z) * force * age * (1.5 - age);
          p.x += (position.x - 0.5) * 0.3 * age; p.z += (position.z - 0.5) * 0.3 * age;
          #ifdef DUST
          // Hangs in the air and spreads as the rider leaves it behind
          p += uBack * age * 2.2; p.y += 0.25 * age; p.x += (position.x - 0.5) * age; p.z += (position.z - 0.5) * age;
          #endif
          vA = at.w > ${MIN_MS.toFixed(1)} ? (0.4 + 0.6 * force) * (1.0 - age) * smoothstep(0.0, 0.12, age) : 0.0;
          vec4 mv = viewMatrix * vec4(p, 1.0);
          gl_Position = vA > 0.0 ? projectionMatrix * mv : vec4(2.0, 2.0, 2.0, 1.0);
          #ifdef DUST
          gl_PointSize = min(150.0, uPx * (0.12 + 0.75 * age) / max(0.5, -mv.z));
          #else
          // Fine drops off the tyre that open into a veil
          gl_PointSize = min(110.0, uPx * (0.05 + 0.3 * age) / max(0.5, -mv.z));
          #endif
        }`,
      fragmentShader: `varying float vA; void main() { float d = length(gl_PointCoord - 0.5) * 2.0; gl_FragColor = vec4(${isDust ? '0.86, 0.81, 0.7, vA * 0.36' : '0.84, 0.88, 0.92, vA * 0.34'} * (1.0 - smoothstep(0.1, 1.0, d))); }`,
    });
    this.points = new THREE.Points(this.geo, this.mat);
    this.points.frustumCulled = false;
    scene.add(this.points);
  }

  begin() {
    this.used = 0;
  }

  /** The rider's place on the road and the way he is heading. */
  add(pos: THREE.Vector3, forward: THREE.Vector3, speedMs: number) {
    if (this.used >= RIDERS || speedMs <= MIN_MS) return;
    this.at[this.used++].set(pos.x - forward.x * 0.5, pos.y, pos.z - forward.z * 0.5, speedMs);
  }

  end(forward: THREE.Vector3, dtSec: number, viewHeightPx: number) {
    for (let i = this.used; i < RIDERS; i++) this.at[i].w = 0;
    this.uniforms.uT.value += dtSec;
    this.uniforms.uPx.value = viewHeightPx;
    this.uniforms.uBack.value.copy(forward).multiplyScalar(-1);
  }

  setLowDetail() {
    this.points.visible = false;
  }

  dispose() {
    this.scene.remove(this.points);
    this.geo.dispose();
    this.mat.dispose();
  }
}
