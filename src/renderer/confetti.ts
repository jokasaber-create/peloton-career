import * as THREE from 'three';

const COUNT = 420;

/** Paper confetti drifting down around the winner. Animated on the GPU. */
export class Confetti {
  private mesh: THREE.InstancedMesh;
  private uniforms = { uT: { value: 0 } };

  constructor(private scene: THREE.Scene, at: THREE.Vector3) {
    const geo = new THREE.PlaneGeometry(0.07, 0.11);
    const mat = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide });
    mat.onBeforeCompile = (shader) => {
      shader.uniforms.uT = this.uniforms.uT;
      shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nuniform float uT;').replace(
        '#include <project_vertex>',
        `float seed = instanceMatrix[3].x * 3.1 + instanceMatrix[3].z * 5.7;
        float a = uT * (4.0 + fract(seed) * 5.0) + seed;
        vec3 q = transformed;
        q.yz = mat2(cos(a), -sin(a), sin(a), cos(a)) * q.yz;
        q.xy = mat2(cos(a * 0.7), -sin(a * 0.7), sin(a * 0.7), cos(a * 0.7)) * q.xy;
        // Paper right in front of the lens would hide the winner's face
        q *= smoothstep(1.1, 2.6, distance(cameraPosition, instanceMatrix[3].xyz - vec3(0.0, uT * (0.9 + fract(seed * 1.7) * 0.6), 0.0)));
        vec4 wp = instanceMatrix * vec4(q, 1.0);
        wp.y -= uT * (0.9 + fract(seed * 1.7) * 0.6);
        wp.x += sin(uT * 1.8 + seed) * 0.25;
        vec4 mvPosition = modelViewMatrix * wp;
        gl_Position = projectionMatrix * mvPosition;`
      );
    };
    this.mesh = new THREE.InstancedMesh(geo, mat, COUNT);
    this.mesh.frustumCulled = false;
    const colors = ['#facc15', '#ef4444', '#3b82f6', '#22c55e', '#f8fafc', '#ec4899'].map((c) => new THREE.Color(c));
    const m = new THREE.Matrix4();
    for (let i = 0; i < COUNT; i++) {
      const r = 0.7 + Math.random() * 5;
      const a = Math.random() * Math.PI * 2;
      m.makeTranslation(at.x + Math.cos(a) * r, at.y + 1.2 + Math.random() * 6.5, at.z + Math.sin(a) * r);
      this.mesh.setMatrixAt(i, m);
      this.mesh.setColorAt(i, colors[i % colors.length]);
    }
    scene.add(this.mesh);
  }

  update(t: number) {
    this.uniforms.uT.value = t;
  }

  dispose() {
    this.scene.remove(this.mesh);
    this.mesh.geometry.dispose();
    (this.mesh.material as THREE.Material).dispose();
    this.mesh.dispose();
  }
}
