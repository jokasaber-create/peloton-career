import * as THREE from 'three';
import {
  CameraMode,
  LiveRiderSimState,
  StageDefinition,
} from '../types/game';
import { getTeamById } from '../data/teamsAndRiders';
import { CourseSample, CourseSpline } from '../engine/CourseSpline';
import { CyclistRig } from './CyclistRig';
import { buildRaceWorld, BuiltWorld } from './WorldBuilder';
import { assetManager } from './AssetManager';

export const NAMEPLATE_POOL_SIZE = 6;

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

  // Reusable zero-GC scratch objects for 60–144 FPS smoothness
  private sampleScratch: CourseSample = {
    position: new THREE.Vector3(),
    tangent: new THREE.Vector3(),
    right: new THREE.Vector3(),
    normal: new THREE.Vector3(),
    grade: 0,
    gradePct: 0,
    surface: 'asphalt',
    curvature: 0,
    headingRad: 0,
    distanceM: 0,
  };
  private playerSampleScratch: CourseSample = {
    position: new THREE.Vector3(),
    tangent: new THREE.Vector3(),
    right: new THREE.Vector3(),
    normal: new THREE.Vector3(),
    grade: 0,
    gradePct: 0,
    surface: 'asphalt',
    curvature: 0,
    headingRad: 0,
    distanceM: 0,
  };
  private pPos = new THREE.Vector3();
  private desiredPos = new THREE.Vector3();
  private desiredLook = new THREE.Vector3();
  private projScratch = new THREE.Vector3();
  private placedPlateX = new Float32Array(NAMEPLATE_POOL_SIZE);
  private placedPlateY = new Float32Array(NAMEPLATE_POOL_SIZE);

  constructor(canvas: HTMLCanvasElement) {
    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      powerPreference: 'high-performance',
    });
    // Capped at 1.5x pixelRatio so 4K/HiDPI screens stay silky smooth
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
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

    const p = riders.find((x) => x.isPlayer) ?? riders[0];
    if (p) {
      const s = spline.sampleAtDistanceInto(p.distanceM, this.playerSampleScratch);
      this.camPos.copy(s.position).addScaledVector(s.tangent, -7.2).add(new THREE.Vector3(0, 2.8, 0));
      this.camLook.copy(s.position).addScaledVector(s.tangent, 16).add(new THREE.Vector3(0, 1.3, 0));
      this.camera.position.copy(this.camPos);
      this.camera.lookAt(this.camLook);
    }
  }

  /**
   * Renders one silky-smooth interpolated frame using pooled DOM refs for nameplates (0 React re-renders per frame!).
   */
  renderFrame(
    riders: LiveRiderSimState[],
    dtSec: number,
    interpAlpha: number,
    nameplateEls?: Array<HTMLDivElement | null>
  ): { crowdIntensity: number } {
    this.elapsed += dtSec;
    if (!this.spline) return { crowdIntensity: 0 };

    const a = Math.max(0, Math.min(1, interpAlpha));
    const player = riders.find((r) => r.isPlayer) ?? riders[0];
    const playerDist = player
      ? (player.prevDistanceM ?? player.distanceM) + (player.distanceM - (player.prevDistanceM ?? player.distanceM)) * a
      : 0;
    const playerLat = player
      ? (player.prevLateralOffsetM ?? player.lateralOffsetM) + (player.lateralOffsetM - (player.prevLateralOffsetM ?? player.lateralOffsetM)) * a
      : 0;

    let crowdIntensity = 0;

    for (let i = 0; i < riders.length; i++) {
      const r = riders[i];
      const rig = this.rigs.get(r.id);
      if (!rig) continue;

      const rDist = (r.prevDistanceM ?? r.distanceM) + (r.distanceM - (r.prevDistanceM ?? r.distanceM)) * a;
      const rLat = (r.prevLateralOffsetM ?? r.lateralOffsetM) + (r.lateralOffsetM - (r.prevLateralOffsetM ?? r.lateralOffsetM)) * a;
      const s = this.spline.sampleAtDistanceInto(rDist, this.sampleScratch);

      rig.root.position.copy(s.position).addScaledVector(s.right, rLat);
      rig.root.rotation.set(Math.atan(s.grade), s.headingRad, 0, 'YXZ');
      rig.updatePose(r.crankAngleRad, r.speedMs, r.effortState, dtSec);
      // Only cast dynamic directional shadows for riders within 30 m of player
      rig.setCastShadow(r.isPlayer || Math.abs(rDist - playerDist) < 30);
    }

    if (player) {
      const ps = this.spline.sampleAtDistanceInto(playerDist, this.playerSampleScratch);
      this.pPos.copy(ps.position).addScaledVector(ps.right, playerLat);

      if (this.world) {
        this.world.sunLight.position.set(this.pPos.x + 55, this.pPos.y + 85, this.pPos.z + 35);
        this.world.sunLight.target.position.copy(this.pPos);
        this.world.sunLight.target.updateMatrixWorld();

        for (let i = 0; i < this.world.crowdLineDists.length; i++) {
          const dist = Math.abs(playerDist - this.world.crowdLineDists[i]);
          if (dist < 220) {
            crowdIntensity = Math.max(crowdIntensity, 1 - dist / 220);
          }
        }
        // Animate coastal windmills every frame and crowd near finish
        for (let i = 0; i < this.world.spectatorAnimators.length; i++) {
          this.world.spectatorAnimators[i](this.elapsed);
        }
      }

      const cobbleShake =
        player.surface === 'cobbles' && player.speedMs > 5
          ? Math.sin(this.elapsed * 42) * 0.04
          : 0;

      if (this.cameraMode === 'chase') {
        this.desiredPos
          .copy(this.pPos)
          .addScaledVector(ps.tangent, -6.8)
          .addScaledVector(ps.right, 0.25);
        this.desiredPos.y += 2.75 + cobbleShake;
        this.desiredLook.copy(this.pPos).addScaledVector(ps.tangent, 16);
        this.desiredLook.y += 1.32;
      } else if (this.cameraMode === 'peloton') {
        this.desiredPos
          .copy(this.pPos)
          .addScaledVector(ps.tangent, -3.7)
          .addScaledVector(ps.right, 0.8);
        this.desiredPos.y += 1.9 + cobbleShake;
        this.desiredLook.copy(this.pPos).addScaledVector(ps.tangent, 14);
        this.desiredLook.y += 1.25;
      } else if (this.cameraMode === 'heli') {
        this.desiredPos
          .copy(this.pPos)
          .addScaledVector(ps.tangent, -24)
          .addScaledVector(ps.right, 26);
        this.desiredPos.y += 24;
        this.desiredLook.copy(this.pPos).addScaledVector(ps.tangent, 10);
      } else if (this.cameraMode === 'moto') {
        this.desiredPos
          .copy(this.pPos)
          .addScaledVector(ps.tangent, 5.2)
          .addScaledVector(ps.right, 4.2);
        this.desiredPos.y += 1.85 + cobbleShake;
        this.desiredLook.copy(this.pPos);
        this.desiredLook.y += 1.15;
      } else {
        this.desiredPos.copy(this.pPos).addScaledVector(ps.tangent, -0.15);
        this.desiredPos.y += 1.48 + cobbleShake * 1.4;
        this.desiredLook.copy(this.pPos).addScaledVector(ps.tangent, 25);
        this.desiredLook.y += 1.15;
      }

      const smooth = this.cameraMode === 'fpv' ? Math.min(1, dtSec * 14) : Math.min(1, dtSec * 6.5);
      this.camPos.lerp(this.desiredPos, smooth);
      this.camLook.lerp(this.desiredLook, smooth);
      this.camera.position.copy(this.camPos);
      this.camera.lookAt(this.camLook);

      const targetFov = this.cameraMode === 'fpv' ? 68 : 54 + Math.min(12, player.speedMs * 0.55);
      if (Math.abs(this.camera.fov - targetFov) > 0.1) {
        this.camera.fov += (targetFov - this.camera.fov) * Math.min(1, dtSec * 4);
        this.camera.updateProjectionMatrix();
      }

      // Update pooled nameplate DOM elements directly (0 React state calls per frame!)
      if (nameplateEls && nameplateEls.length > 0) {
        let used = 0;
        if (this.cameraMode !== 'fpv') {
          const w = this.renderer.domElement.clientWidth || 1280;
          const h = this.renderer.domElement.clientHeight || 720;

          for (let i = 0; i < riders.length && used < nameplateEls.length; i++) {
            const r = riders[i];
            if (r.isPlayer) continue;
            const distDiff = r.distanceM - player.distanceM;
            if (distDiff < -4 || distDiff > 38) continue;
            if (!r.isStar && !r.isTeammate && r.position > 6 && distDiff > 14) continue;

            const rig = this.rigs.get(r.id);
            if (!rig) continue;
            this.projScratch.set(rig.root.position.x, rig.root.position.y + 2.05, rig.root.position.z);
            this.projScratch.project(this.camera);
            if (this.projScratch.z < 0 || this.projScratch.z > 1) continue;
            const sx = (this.projScratch.x * 0.5 + 0.5) * w;
            const sy = (-this.projScratch.y * 0.5 + 0.5) * h;
            if (sx < 40 || sx > w - 40 || sy < 40 || sy > h - 120) continue;

            let overlaps = false;
            for (let p = 0; p < used; p++) {
              if (
                Math.abs(sx - this.placedPlateX[p]) < 115 &&
                Math.abs(sy - this.placedPlateY[p]) < 24
              ) {
                overlaps = true;
                break;
              }
            }
            if (overlaps) continue;
            this.placedPlateX[used] = sx;
            this.placedPlateY[used] = sy;

            const el = nameplateEls[used];
            if (el) {
              el.style.display = 'flex';
              el.style.transform = `translate3d(${sx.toFixed(1)}px, ${sy.toFixed(1)}px, 0) translate(-50%, -100%)`;
              el.dataset.tone = r.isTeammate ? 'mate' : r.isStar ? 'star' : 'pack';
              const lastName = r.name.split(' ').slice(-1)[0];
              const nextTxt = `${r.teamCode} ${lastName} ${distDiff >= 0 ? '+' : ''}${Math.round(distDiff)}m`;
              if (el.textContent !== nextTxt) el.textContent = nextTxt;
            }
            used++;
          }
        }
        for (let k = used; k < nameplateEls.length; k++) {
          const el = nameplateEls[k];
          if (el && el.style.display !== 'none') el.style.display = 'none';
        }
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
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.shadowMap.enabled = true;
    this.renderer.setSize(canvas.clientWidth || 520, canvas.clientHeight || 380, false);

    this.camera = new THREE.PerspectiveCamera(
      36,
      (canvas.clientWidth || 520) / (canvas.clientHeight || 380),
      0.1,
      50
    );
    this.camera.position.set(3.2, 1.55, 3.05);
    this.camera.lookAt(0, 0.96, 0);

    const hemi = new THREE.HemisphereLight('#f8fafc', '#1e293b', 0.9);
    const key = new THREE.DirectionalLight('#fffbeb', 2.4);
    key.position.set(3, 5, 4);
    key.castShadow = true;
    const rim = new THREE.DirectionalLight('#38bdf8', 1.4);
    rim.position.set(-4, 2, -3);
    this.scene.add(hemi, key, rim);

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
    this.rig.setCastShadow(true);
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
