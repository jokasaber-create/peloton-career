import * as THREE from 'three';
import {
  CameraMode,
  LiveRiderSimState,
  StageDefinition,
} from '../types/game';
import { getTeamById } from '../data/teamsAndRiders';
import { CourseSpline } from '../engine/CourseSpline';
import { CyclistRig } from './CyclistRig';
import { buildRaceWorld, BuiltWorld } from './WorldBuilder';
import { assetManager } from './AssetManager';

export interface NameplateEntry {
  id: string;
  name: string;
  teamCode: string;
  x: number;
  y: number;
  isStar: boolean;
  isTeammate: boolean;
  isPlayer: boolean;
  gapLabel: string;
}

export class RaceSceneController {
  readonly renderer: THREE.WebGLRenderer;
  readonly scene = new THREE.Scene();
  readonly camera: THREE.PerspectiveCamera;
  private world: BuiltWorld | null = null;
  private rigs = new Map<string, CyclistRig>();
  private spline: CourseSpline | null = null;
  private camPos = new THREE.Vector3(0, 4, 8);
  private camLook = new THREE.Vector3(0, 1, -10);
  private cameraMode: CameraMode = 'chase';
  private elapsed = 0;
  private lastSamplePos = new THREE.Vector3();

  constructor(canvas: HTMLCanvasElement) {
    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      powerPreference: 'high-performance',
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.05;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    this.camera = new THREE.PerspectiveCamera(58, 16 / 9, 0.25, 2800);
    this.resize(canvas.clientWidth || 1280, canvas.clientHeight || 720);
  }

  resize(w: number, h: number) {
    if (w <= 0 || h <= 0) return;
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }

  setCameraMode(mode: CameraMode) {
    this.cameraMode = mode;
  }

  cycleCameraMode(): CameraMode {
    const order: CameraMode[] = ['chase', 'peloton', 'heli', 'moto', 'fpv'];
    const idx = order.indexOf(this.cameraMode);
    this.cameraMode = order[(idx + 1) % order.length];
    return this.cameraMode;
  }

  async loadStage(
    stage: StageDefinition,
    spline: CourseSpline,
    riders: LiveRiderSimState[],
    onProgress?: (pct: number, label: string) => void
  ) {
    this.clearRigs();
    if (this.world) {
      this.world.dispose();
      this.world = null;
    }
    this.spline = spline;
    this.world = await buildRaceWorld(this.renderer, this.scene, stage, spline, onProgress);

    for (const r of riders) {
      const team = getTeamById(r.teamId);
      const rig = new CyclistRig(
        team.kit,
        r.bibNumber,
        r.jerseyOverride,
        r.bikeColor,
        r.rimDepthMm,
        r.helmetColor,
        r.isPlayer
      );
      this.scene.add(rig.root);
      this.rigs.set(r.id, rig);
    }

    // Snap camera behind player immediately
    const p = riders.find((x) => x.isPlayer) ?? riders[0];
    if (p) {
      const s = spline.sampleAtDistance(p.distanceM);
      this.camPos.copy(s.position).addScaledVector(s.tangent, -8.5).add(new THREE.Vector3(0, 3.8, 0));
      this.camLook.copy(s.position).addScaledVector(s.tangent, 12).add(new THREE.Vector3(0, 1.3, 0));
      this.camera.position.copy(this.camPos);
      this.camera.lookAt(this.camLook);
    }
  }

  renderFrame(
    riders: LiveRiderSimState[],
    dtSec: number,
    onNameplates?: (plates: NameplateEntry[]) => void
  ): { crowdIntensity: number } {
    this.elapsed += dtSec;
    if (!this.spline) return { crowdIntensity: 0 };

    const player = riders.find((r) => r.isPlayer) ?? riders[0];
    let crowdIntensity = 0;

    for (const r of riders) {
      const rig = this.rigs.get(r.id);
      if (!rig) continue;

      const s = this.spline.sampleAtDistance(r.distanceM, this.lastSamplePos);
      rig.root.position.copy(s.position).addScaledVector(s.right, r.lateralOffsetM);

      // Align bike forward (-Z) along spline tangent
      const pitch = Math.atan(s.grade);
      rig.root.rotation.set(pitch, s.headingRad, 0, 'YXZ');
      rig.updatePose(r.crankAngleRad, r.speedMs, r.effortState, dtSec);
    }

    if (player) {
      const ps = this.spline.sampleAtDistance(player.distanceM);
      const pPos = ps.position.clone().addScaledVector(ps.right, player.lateralOffsetM);

      // Dynamic sun shadow frustum tracking player
      if (this.world) {
        this.world.sunLight.position.set(pPos.x + 70, pPos.y + 110, pPos.z + 45);
        this.world.sunLight.target.position.copy(pPos);
        this.world.sunLight.target.updateMatrixWorld();

        for (const ld of this.world.crowdLineDists) {
          const dist = Math.abs(player.distanceM - ld);
          if (dist < 220) {
            crowdIntensity = Math.max(crowdIntensity, 1 - dist / 220);
          }
        }
        // Only animate spectators near the finish when close
        if (player.distanceM > this.spline.totalLengthM - 950) {
          for (const fn of this.world.spectatorAnimators) fn(this.elapsed);
        }
      }

      // Compute camera target per broadcast mode
      const desiredPos = new THREE.Vector3();
      const desiredLook = new THREE.Vector3();
      const cobbleShake =
        player.surface === 'cobbles' && player.speedMs > 5
          ? (Math.sin(this.elapsed * 42) * 0.045)
          : 0;

      if (this.cameraMode === 'chase') {
        desiredPos
          .copy(pPos)
          .addScaledVector(ps.tangent, -7.2)
          .addScaledVector(ps.right, 0.35)
          .add(new THREE.Vector3(0, 3.05 + cobbleShake, 0));
        desiredLook
          .copy(pPos)
          .addScaledVector(ps.tangent, 16)
          .add(new THREE.Vector3(0, 1.35, 0));
      } else if (this.cameraMode === 'peloton') {
        desiredPos
          .copy(pPos)
          .addScaledVector(ps.tangent, -3.9)
          .addScaledVector(ps.right, 0.85)
          .add(new THREE.Vector3(0, 2.0 + cobbleShake, 0));
        desiredLook
          .copy(pPos)
          .addScaledVector(ps.tangent, 14)
          .add(new THREE.Vector3(0, 1.25, 0));
      } else if (this.cameraMode === 'heli') {
        desiredPos
          .copy(pPos)
          .addScaledVector(ps.tangent, -24)
          .addScaledVector(ps.right, 26)
          .add(new THREE.Vector3(0, 24, 0));
        desiredLook.copy(pPos).addScaledVector(ps.tangent, 10);
      } else if (this.cameraMode === 'moto') {
        desiredPos
          .copy(pPos)
          .addScaledVector(ps.tangent, 5.2)
          .addScaledVector(ps.right, 4.4)
          .add(new THREE.Vector3(0, 1.85 + cobbleShake, 0));
        desiredLook.copy(pPos).add(new THREE.Vector3(0, 1.15, 0));
      } else {
        // First-person stem view
        desiredPos
          .copy(pPos)
          .addScaledVector(ps.tangent, -0.15)
          .add(new THREE.Vector3(0, 1.48 + cobbleShake * 1.4, 0));
        desiredLook
          .copy(pPos)
          .addScaledVector(ps.tangent, 25)
          .add(new THREE.Vector3(0, 1.15, 0));
      }

      const smooth = this.cameraMode === 'fpv' ? Math.min(1, dtSec * 14) : Math.min(1, dtSec * 5.2);
      this.camPos.lerp(desiredPos, smooth);
      this.camLook.lerp(desiredLook, smooth);
      this.camera.position.copy(this.camPos);
      this.camera.lookAt(this.camLook);

      // Speed-reactive FOV (subtle broadcast feel)
      const targetFov = this.cameraMode === 'fpv' ? 68 : 54 + Math.min(12, player.speedMs * 0.55);
      if (Math.abs(this.camera.fov - targetFov) > 0.1) {
        this.camera.fov += (targetFov - this.camera.fov) * Math.min(1, dtSec * 4);
        this.camera.updateProjectionMatrix();
      }

      // Project crisp screen-space nameplates for close stars/teammates
      if (onNameplates && this.cameraMode !== 'fpv') {
        const w = this.renderer.domElement.clientWidth || 1280;
        const h = this.renderer.domElement.clientHeight || 720;
        const plates: NameplateEntry[] = [];
        const proj = new THREE.Vector3();

        for (const r of riders) {
          if (r.isPlayer) continue;
          const distDiff = r.distanceM - player.distanceM;
          if (distDiff < -6 || distDiff > 42) continue;
          if (!r.isStar && !r.isTeammate && r.position > 6 && distDiff > 16) continue;

          const rig = this.rigs.get(r.id);
          if (!rig) continue;
          proj.set(rig.root.position.x, rig.root.position.y + 2.05, rig.root.position.z);
          proj.project(this.camera);
          if (proj.z < 0 || proj.z > 1) continue;
          const sx = (proj.x * 0.5 + 0.5) * w;
          const sy = (-proj.y * 0.5 + 0.5) * h;
          if (sx < 40 || sx > w - 40 || sy < 40 || sy > h - 120) continue;

          plates.push({
            id: r.id,
            name: r.name.split(' ').slice(-1)[0],
            teamCode: r.teamCode,
            x: sx,
            y: sy,
            isStar: r.isStar,
            isTeammate: r.isTeammate,
            isPlayer: false,
            gapLabel: `${distDiff >= 0 ? '+' : ''}${Math.round(distDiff)}m`,
          });
          if (plates.length >= 6) break;
        }
        onNameplates(plates);
      }
    }

    this.renderer.render(this.scene, this.camera);
    return { crowdIntensity };
  }

  private clearRigs() {
    for (const rig of this.rigs.values()) {
      this.scene.remove(rig.root);
    }
    this.rigs.clear();
  }

  dispose() {
    this.clearRigs();
    this.world?.dispose();
    this.renderer.dispose();
  }
}

/**
 * Interactive 3D Bike Turntable Controller for the Garage view.
 */
export class GarageTurntableController {
  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera: THREE.PerspectiveCamera;
  private rig: CyclistRig | null = null;
  private raf = 0;
  private angle = 0.65;
  private dragging = false;
  private lastX = 0;

  constructor(
    canvas: HTMLCanvasElement,
    primaryColor: string,
    secondaryColor: string,
    accentColor: string,
    frameColor: string,
    rimDepthMm: number,
    helmetColor: string
  ) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.shadowMap.enabled = true;
    this.renderer.setSize(canvas.clientWidth || 520, canvas.clientHeight || 360, false);

    this.camera = new THREE.PerspectiveCamera(
      36,
      (canvas.clientWidth || 520) / (canvas.clientHeight || 360),
      0.1,
      50
    );
    this.camera.position.set(3.2, 1.55, 3.05);
    this.camera.lookAt(0, 0.96, 0);

    // Studio lights + Poly Haven HDRI reflections
    const hemi = new THREE.HemisphereLight('#f8fafc', '#1e293b', 0.9);
    const key = new THREE.DirectionalLight('#fffbeb', 2.4);
    key.position.set(3, 5, 4);
    key.castShadow = true;
    const rim = new THREE.DirectionalLight('#38bdf8', 1.4);
    rim.position.set(-4, 2, -3);
    this.scene.add(hemi, key, rim);

    // Sleek studio turntable plinth
    const plinth = new THREE.Mesh(
      new THREE.CylinderGeometry(1.42, 1.5, 0.14, 48),
      new THREE.MeshStandardMaterial({ color: '#111827', roughness: 0.35, metalness: 0.55 })
    );
    plinth.position.y = -0.07;
    plinth.receiveShadow = true;
    this.scene.add(plinth);

    const ring = new THREE.Mesh(
      new THREE.TorusGeometry(1.42, 0.015, 8, 64),
      new THREE.MeshBasicMaterial({ color: '#facc15' })
    );
    ring.rotation.x = Math.PI / 2;
    ring.position.y = 0.005;
    this.scene.add(ring);

    this.rig = new CyclistRig(
      { primary: primaryColor, secondary: secondaryColor, accent: accentColor, shorts: '#0f172a', helmet: helmetColor, bike: frameColor },
      1,
      'none',
      frameColor,
      rimDepthMm,
      helmetColor,
      false
    );
    this.scene.add(this.rig.root);

    assetManager.loadHdri(this.renderer, 'assets/hdri/alps_field_1k.hdr').then((h) => {
      this.scene.environment = h.envMap;
    });

    canvas.addEventListener('pointerdown', (e) => {
      this.dragging = true;
      this.lastX = e.clientX;
    });
    window.addEventListener('pointerup', this.onUp);
    window.addEventListener('pointermove', this.onMove);

    let last = performance.now();
    const tick = (now: number) => {
      this.raf = requestAnimationFrame(tick);
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      if (!this.dragging) this.angle += dt * 0.42;
      if (this.rig) {
        this.rig.root.rotation.y = this.angle;
        this.rig.updatePose(now * 0.005, 8, 'seated', dt);
      }
      this.renderer.render(this.scene, this.camera);
    };
    this.raf = requestAnimationFrame(tick);
  }

  private onUp = () => {
    this.dragging = false;
  };
  private onMove = (e: PointerEvent) => {
    if (!this.dragging) return;
    this.angle += (e.clientX - this.lastX) * 0.012;
    this.lastX = e.clientX;
  };

  updateVisuals(frameColor: string, rimDepthMm: number, helmetColor: string) {
    this.rig?.applyEquipmentVisuals(frameColor, rimDepthMm, helmetColor);
  }

  dispose() {
    cancelAnimationFrame(this.raf);
    window.removeEventListener('pointerup', this.onUp);
    window.removeEventListener('pointermove', this.onMove);
    this.renderer.dispose();
  }
}
