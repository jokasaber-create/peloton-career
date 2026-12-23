import * as THREE from 'three';
import { TeamKit } from '../types/game';

const jerseyTexCache = new Map<string, THREE.CanvasTexture>();

function createJerseyTexture(
  key: string,
  primary: string,
  secondary: string,
  accent: string,
  bibNumber: number,
  override: 'none' | 'yellow' | 'green' | 'polka'
): THREE.CanvasTexture {
  const fullKey = `${key}:${override}:${override === 'none' ? bibNumber % 10 : bibNumber}`;
  const cached = jerseyTexCache.get(fullKey);
  if (cached) return cached;

  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d')!;

  if (override === 'yellow') {
    ctx.fillStyle = '#facc15';
    ctx.fillRect(0, 0, 256, 256);
    ctx.fillStyle = '#111827';
    ctx.fillRect(0, 0, 256, 26);
    ctx.fillRect(0, 210, 256, 46);
  } else if (override === 'green') {
    ctx.fillStyle = '#16a34a';
    ctx.fillRect(0, 0, 256, 256);
    ctx.fillStyle = '#052e16';
    ctx.fillRect(0, 0, 256, 24);
    ctx.fillRect(0, 198, 256, 58);
  } else if (override === 'polka') {
    ctx.fillStyle = '#f8fafc';
    ctx.fillRect(0, 0, 256, 256);
    ctx.fillStyle = '#dc2626';
    for (let y = 18; y < 245; y += 38) {
      for (let x = ((y / 38) % 2) * 19; x < 260; x += 38) {
        ctx.beginPath();
        ctx.arc(x, y, 10, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  } else {
    // Crisp modern pro team kit paneling
    ctx.fillStyle = primary;
    ctx.fillRect(0, 0, 256, 256);
    ctx.fillStyle = secondary;
    ctx.fillRect(0, 148, 256, 108);
    ctx.fillStyle = accent;
    ctx.fillRect(0, 134, 256, 14);
    // Shoulder chevron stripe
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(256, 0);
    ctx.lineTo(128, 72);
    ctx.closePath();
    ctx.fillStyle = accent;
    ctx.globalAlpha = 0.85;
    ctx.fill();
    ctx.globalAlpha = 1;
  }

  // White race bib on lower back panel
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(92, 166, 72, 46);
  ctx.strokeStyle = '#0f172a';
  ctx.lineWidth = 3;
  ctx.strokeRect(92, 166, 72, 46);
  ctx.fillStyle = '#0f172a';
  ctx.font = 'bold 28px Arial';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(String(bibNumber), 128, 190);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  jerseyTexCache.set(fullKey, tex);
  return tex;
}

// Shared lightweight geometries so 48 cyclists stay ultra smooth at 60 FPS
const sharedGeo = {
  tube: new THREE.CylinderGeometry(0.017, 0.017, 1, 7),
  thinTube: new THREE.CylinderGeometry(0.012, 0.012, 1, 6),
  tire: new THREE.TorusGeometry(0.34, 0.018, 8, 24),
  rimShallow: new THREE.TorusGeometry(0.324, 0.012, 6, 24),
  rimMid: new THREE.TorusGeometry(0.312, 0.022, 6, 24),
  rimDeep: new THREE.TorusGeometry(0.295, 0.036, 6, 24),
  spoke: new THREE.BoxGeometry(0.004, 0.62, 0.004),
  hub: new THREE.CylinderGeometry(0.024, 0.024, 0.08, 8),
  crankArm: new THREE.BoxGeometry(0.018, 0.17, 0.01),
  pedal: new THREE.BoxGeometry(0.075, 0.018, 0.05),
  saddle: new THREE.BoxGeometry(0.11, 0.032, 0.25),
  torso: new THREE.CapsuleGeometry(0.145, 0.34, 6, 12),
  pelvis: new THREE.SphereGeometry(0.145, 10, 8),
  head: new THREE.SphereGeometry(0.105, 12, 10),
  helmet: new THREE.SphereGeometry(0.122, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.62),
  helmetTail: new THREE.ConeGeometry(0.095, 0.19, 10),
  limbUpper: new THREE.CapsuleGeometry(0.068, 0.28, 5, 10),
  limbLower: new THREE.CapsuleGeometry(0.052, 0.28, 5, 10),
  armUpper: new THREE.CapsuleGeometry(0.044, 0.22, 5, 8),
  armLower: new THREE.CapsuleGeometry(0.038, 0.2, 5, 8),
  shoe: new THREE.BoxGeometry(0.082, 0.062, 0.2),
  visor: new THREE.BoxGeometry(0.145, 0.042, 0.05),
};

const skinMat = new THREE.MeshStandardMaterial({ color: '#eab696', roughness: 0.68, metalness: 0.0 });
const tireMat = new THREE.MeshStandardMaterial({ color: '#111827', roughness: 0.9, metalness: 0.05 });
const metalMat = new THREE.MeshStandardMaterial({ color: '#94a3b8', roughness: 0.28, metalness: 0.85 });
const carbonMat = new THREE.MeshStandardMaterial({ color: '#18181b', roughness: 0.26, metalness: 0.35 });
const visorMat = new THREE.MeshStandardMaterial({ color: '#0f172a', roughness: 0.12, metalness: 0.92 });
const shoeMat = new THREE.MeshStandardMaterial({ color: '#f8fafc', roughness: 0.4, metalness: 0.1 });

function placeTube(a: THREE.Vector3, b: THREE.Vector3, mat: THREE.Material, thin = false): THREE.Mesh {
  const dir = new THREE.Vector3().subVectors(b, a);
  const len = dir.length();
  const mesh = new THREE.Mesh(thin ? sharedGeo.thinTube : sharedGeo.tube, mat);
  mesh.scale.set(1, len, 1);
  mesh.position.addVectors(a, b).multiplyScalar(0.5);
  mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
  mesh.castShadow = true;
  return mesh;
}

/**
 * High-craft modular 3D road bike + cyclist with analytical 2-bone IK pedaling.
 * Local coordinates: bike faces -Z, Y is up, wheels touch y = 0.
 */
export class CyclistRig {
  readonly root = new THREE.Group();
  readonly bikePivot = new THREE.Group();
  private frontWheel = new THREE.Group();
  private rearWheel = new THREE.Group();
  private crankPivot = new THREE.Group();
  private bodyPivot = new THREE.Group();
  private torsoGroup = new THREE.Group();

  private hipL = new THREE.Vector3(-0.095, 0.94, 0.14);
  private hipR = new THREE.Vector3(0.095, 0.94, 0.14);
  private thighL: THREE.Mesh;
  private shinL: THREE.Mesh;
  private shoeL: THREE.Mesh;
  private thighR: THREE.Mesh;
  private shinR: THREE.Mesh;
  private shoeR: THREE.Mesh;
  private armLUpper: THREE.Mesh;
  private armLLower: THREE.Mesh;
  private armRUpper: THREE.Mesh;
  private armRLower: THREE.Mesh;
  private frameMat: THREE.MeshStandardMaterial;
  private helmetMat: THREE.MeshStandardMaterial;
  private rimFrontMesh: THREE.Mesh;
  private rimRearMesh: THREE.Mesh;

  private wheelAngle = 0;
  private isPlayer: boolean;
  private tmpHip = new THREE.Vector3();
  private tmpFoot = new THREE.Vector3();
  private tmpKnee = new THREE.Vector3();
  private tmpDir = new THREE.Vector3();
  private upAxis = new THREE.Vector3(0, 1, 0);

  constructor(
    kit: TeamKit,
    bibNumber: number,
    jerseyOverride: 'none' | 'yellow' | 'green' | 'polka',
    bikeColor: string,
    rimDepthMm: number,
    helmetColor: string,
    isPlayer = false
  ) {
    this.isPlayer = isPlayer;
    this.root.add(this.bikePivot);

    this.frameMat = new THREE.MeshStandardMaterial({
      color: bikeColor,
      roughness: 0.22,
      metalness: 0.55,
      envMapIntensity: 1.25,
    });

    const jerseyTex = createJerseyTexture(
      `${kit.primary}-${kit.secondary}-${kit.accent}`,
      kit.primary,
      kit.secondary,
      kit.accent,
      bibNumber,
      jerseyOverride
    );
    const jerseyMat = new THREE.MeshStandardMaterial({
      map: jerseyTex,
      roughness: 0.72,
      metalness: 0.02,
    });
    const shortsMat = new THREE.MeshStandardMaterial({
      color: jerseyOverride === 'yellow' ? '#111827' : kit.shorts,
      roughness: 0.78,
      metalness: 0.02,
    });
    this.helmetMat = new THREE.MeshStandardMaterial({
      color:
        jerseyOverride === 'yellow'
          ? '#facc15'
          : jerseyOverride === 'green'
          ? '#16a34a'
          : jerseyOverride === 'polka'
          ? '#ffffff'
          : helmetColor,
      roughness: 0.22,
      metalness: 0.35,
    });

    // --- BIKE FRAME (modern sloping geometry, facing -Z) ---
    const bb = new THREE.Vector3(0, 0.29, 0.02);
    const rearAxle = new THREE.Vector3(0, 0.34, 0.50);
    const frontAxle = new THREE.Vector3(0, 0.34, -0.50);
    const seatCluster = new THREE.Vector3(0, 0.80, 0.16);
    const headTop = new THREE.Vector3(0, 0.82, -0.34);
    const headBot = new THREE.Vector3(0, 0.67, -0.38);

    this.bikePivot.add(placeTube(bb, seatCluster, this.frameMat)); // seat tube
    this.bikePivot.add(placeTube(bb, headBot, this.frameMat)); // down tube
    this.bikePivot.add(placeTube(seatCluster, headTop, this.frameMat)); // top tube
    this.bikePivot.add(placeTube(headBot, headTop, this.frameMat)); // head tube
    this.bikePivot.add(placeTube(bb, rearAxle.clone().add(new THREE.Vector3(-0.055, 0, 0)), this.frameMat, true));
    this.bikePivot.add(placeTube(bb, rearAxle.clone().add(new THREE.Vector3(0.055, 0, 0)), this.frameMat, true));
    this.bikePivot.add(placeTube(seatCluster.clone().add(new THREE.Vector3(0, -0.05, 0)), rearAxle.clone().add(new THREE.Vector3(-0.055, 0, 0)), this.frameMat, true));
    this.bikePivot.add(placeTube(seatCluster.clone().add(new THREE.Vector3(0, -0.05, 0)), rearAxle.clone().add(new THREE.Vector3(0.055, 0, 0)), this.frameMat, true));
    // Fork blades
    this.bikePivot.add(placeTube(headBot, frontAxle.clone().add(new THREE.Vector3(-0.048, 0, 0)), this.frameMat, true));
    this.bikePivot.add(placeTube(headBot, frontAxle.clone().add(new THREE.Vector3(0.048, 0, 0)), this.frameMat, true));

    // Seatpost + saddle
    const saddlePos = new THREE.Vector3(0, 0.94, 0.21);
    this.bikePivot.add(placeTube(seatCluster, saddlePos, carbonMat, true));
    const saddle = new THREE.Mesh(sharedGeo.saddle, carbonMat);
    saddle.position.copy(saddlePos);
    this.bikePivot.add(saddle);

    // Stem + drop handlebars
    const stemEnd = new THREE.Vector3(0, 0.87, -0.46);
    this.bikePivot.add(placeTube(headTop, stemEnd, carbonMat, true));
    this.bikePivot.add(
      placeTube(
        stemEnd.clone().add(new THREE.Vector3(-0.20, 0, 0)),
        stemEnd.clone().add(new THREE.Vector3(0.20, 0, 0)),
        carbonMat,
        true
      )
    );
    // Drop hoods
    this.bikePivot.add(
      placeTube(
        stemEnd.clone().add(new THREE.Vector3(-0.20, 0, 0)),
        stemEnd.clone().add(new THREE.Vector3(-0.20, -0.06, -0.09)),
        carbonMat,
        true
      )
    );
    this.bikePivot.add(
      placeTube(
        stemEnd.clone().add(new THREE.Vector3(0.20, 0, 0)),
        stemEnd.clone().add(new THREE.Vector3(0.20, -0.06, -0.09)),
        carbonMat,
        true
      )
    );

    // Wheels (rim depth visually reflects upgrades!)
    const pickRimGeo = () =>
      rimDepthMm >= 55 ? sharedGeo.rimDeep : rimDepthMm >= 38 ? sharedGeo.rimMid : sharedGeo.rimShallow;

    const buildWheel = (wheelGroup: THREE.Group, pos: THREE.Vector3): THREE.Mesh => {
      wheelGroup.position.copy(pos);
      const tire = new THREE.Mesh(sharedGeo.tire, tireMat);
      tire.rotation.y = Math.PI / 2;
      tire.castShadow = true;
      wheelGroup.add(tire);

      const rim = new THREE.Mesh(pickRimGeo(), carbonMat);
      rim.rotation.y = Math.PI / 2;
      wheelGroup.add(rim);

      const hub = new THREE.Mesh(sharedGeo.hub, metalMat);
      hub.rotation.z = Math.PI / 2;
      wheelGroup.add(hub);

      for (let s = 0; s < 4; s++) {
        const sp = new THREE.Mesh(sharedGeo.spoke, metalMat);
        sp.rotation.x = (s * Math.PI) / 4;
        wheelGroup.add(sp);
      }
      this.bikePivot.add(wheelGroup);
      return rim;
    };
    this.rimFrontMesh = buildWheel(this.frontWheel, frontAxle);
    this.rimRearMesh = buildWheel(this.rearWheel, rearAxle);

    // Crankset
    this.crankPivot.position.copy(bb);
    const crankL = new THREE.Mesh(sharedGeo.crankArm, metalMat);
    crankL.position.set(-0.085, 0.085, 0);
    const crankR = new THREE.Mesh(sharedGeo.crankArm, metalMat);
    crankR.position.set(0.085, -0.085, 0);
    this.crankPivot.add(crankL, crankR);
    this.bikePivot.add(this.crankPivot);

    // --- ARTICULATED RIDER ---
    this.bodyPivot.position.set(0, 0, 0);
    this.bikePivot.add(this.bodyPivot);

    const pelvis = new THREE.Mesh(sharedGeo.pelvis, shortsMat);
    pelvis.position.set(0, 0.98, 0.17);
    pelvis.scale.set(1.12, 0.85, 1.0);
    pelvis.castShadow = true;
    this.bodyPivot.add(pelvis);

    this.torsoGroup.position.set(0, 1.0, 0.17);
    this.torsoGroup.rotation.x = -0.78; // athletic forward lean toward hoods
    this.bodyPivot.add(this.torsoGroup);

    const torso = new THREE.Mesh(sharedGeo.torso, jerseyMat);
    torso.position.set(0, 0.25, 0);
    torso.scale.set(1.06, 1.0, 0.78);
    torso.castShadow = true;
    this.torsoGroup.add(torso);

    // Head + aero helmet + sunglasses visor
    const headGroup = new THREE.Group();
    headGroup.position.set(0, 0.56, -0.02);
    headGroup.rotation.x = 0.68; // look straight down the road
    this.torsoGroup.add(headGroup);

    const head = new THREE.Mesh(sharedGeo.head, skinMat);
    head.castShadow = true;
    headGroup.add(head);

    const helmet = new THREE.Mesh(sharedGeo.helmet, this.helmetMat);
    helmet.position.set(0, 0.015, 0.01);
    helmet.scale.set(1.04, 1.0, 1.18);
    helmet.castShadow = true;
    headGroup.add(helmet);

    const tail = new THREE.Mesh(sharedGeo.helmetTail, this.helmetMat);
    tail.rotation.x = Math.PI * 0.44;
    tail.position.set(0, 0.02, 0.16);
    headGroup.add(tail);

    const visor = new THREE.Mesh(sharedGeo.visor, visorMat);
    visor.position.set(0, 0.01, -0.095);
    headGroup.add(visor);

    // Limbs (positioned dynamically via analytical 2-bone IK)
    this.thighL = new THREE.Mesh(sharedGeo.limbUpper, shortsMat);
    this.shinL = new THREE.Mesh(sharedGeo.limbLower, skinMat);
    this.shoeL = new THREE.Mesh(sharedGeo.shoe, shoeMat);
    this.thighR = new THREE.Mesh(sharedGeo.limbUpper, shortsMat);
    this.shinR = new THREE.Mesh(sharedGeo.limbLower, skinMat);
    this.shoeR = new THREE.Mesh(sharedGeo.shoe, shoeMat);

    this.armLUpper = new THREE.Mesh(sharedGeo.armUpper, jerseyMat);
    this.armLLower = new THREE.Mesh(sharedGeo.armLower, skinMat);
    this.armRUpper = new THREE.Mesh(sharedGeo.armUpper, jerseyMat);
    this.armRLower = new THREE.Mesh(sharedGeo.armLower, skinMat);

    for (const m of [
      this.thighL,
      this.shinL,
      this.shoeL,
      this.thighR,
      this.shinR,
      this.shoeR,
      this.armLUpper,
      this.armLLower,
      this.armRUpper,
      this.armRLower,
    ]) {
      m.castShadow = true;
      this.bodyPivot.add(m);
    }

    // Player subtle halo marker on the ground for easy peloton tracking
    if (isPlayer) {
      const markerGeo = new THREE.RingGeometry(0.46, 0.58, 28);
      const markerMat = new THREE.MeshBasicMaterial({
        color: '#facc15',
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.72,
      });
      const marker = new THREE.Mesh(markerGeo, markerMat);
      marker.rotation.x = -Math.PI / 2;
      marker.position.y = 0.03;
      this.root.add(marker);
    }

    this.updatePose(0, 0, 'seated', 0.016);
  }

  /** Updates frame, wheel depth, and helmet finish live (used in Garage & pre-race). */
  applyEquipmentVisuals(frameColor: string, rimDepthMm: number, helmetColor: string) {
    this.frameMat.color.set(frameColor);
    this.helmetMat.color.set(helmetColor);
    const geo =
      rimDepthMm >= 55 ? sharedGeo.rimDeep : rimDepthMm >= 38 ? sharedGeo.rimMid : sharedGeo.rimShallow;
    this.rimFrontMesh.geometry = geo;
    this.rimRearMesh.geometry = geo;
  }

  private alignSegment(mesh: THREE.Mesh, a: THREE.Vector3, b: THREE.Vector3, baseLen: number) {
    this.tmpDir.subVectors(b, a);
    const d = this.tmpDir.length();
    mesh.position.addVectors(a, b).multiplyScalar(0.5);
    if (d > 0.001) {
      this.tmpDir.divideScalar(d);
      mesh.quaternion.setFromUnitVectors(this.upAxis, this.tmpDir);
      mesh.scale.set(1, d / baseLen, 1);
    }
  }

  /** Analytical 2-bone leg IK in the sagittal (Y/Z) plane pointing knees forward (-Z). */
  private solveLegIK(hip: THREE.Vector3, foot: THREE.Vector3, thigh: THREE.Mesh, shin: THREE.Mesh, shoe: THREE.Mesh) {
    const L1 = 0.42;
    const L2 = 0.42;
    const dz = foot.z - hip.z;
    const dy = foot.y - hip.y;
    const dist = Math.max(0.25, Math.min(L1 + L2 - 0.01, Math.hypot(dz, dy)));
    const cosA = (L1 * L1 + dist * dist - L2 * L2) / (2 * L1 * dist);
    const angA = Math.acos(Math.max(-1, Math.min(1, cosA)));
    const baseAng = Math.atan2(dy, dz);

    // Knee bends forward toward -Z (higher Y / more negative Z)
    const kneeAng = baseAng - angA;
    this.tmpKnee.set(
      hip.x,
      hip.y + Math.sin(kneeAng) * L1,
      hip.z + Math.cos(kneeAng) * L1
    );

    this.alignSegment(thigh, hip, this.tmpKnee, 0.41);
    this.alignSegment(shin, this.tmpKnee, foot, 0.38);
    shoe.position.set(foot.x, foot.y + 0.015, foot.z - 0.03);
    shoe.rotation.x = 0.14;
  }

  updatePose(
    crankAngleRad: number,
    speedMs: number,
    effort: 'seated' | 'standing' | 'sprint' | 'tuck',
    dtSec: number
  ) {
    // Rotate wheels accurately by arc length (r = 0.34 m)
    this.wheelAngle -= (speedMs / 0.34) * dtSec;
    this.frontWheel.rotation.x = this.wheelAngle;
    this.rearWheel.rotation.x = this.wheelAngle;
    this.crankPivot.rotation.x = -crankAngleRad;

    const standingAmt = effort === 'standing' ? 1 : effort === 'sprint' ? 1 : 0;
    const isTuck = effort === 'tuck';
    const rockAmp = effort === 'sprint' ? 0.13 : effort === 'standing' ? 0.08 : 0;
    const rockAngle = Math.sin(crankAngleRad) * rockAmp;
    this.bikePivot.rotation.z = rockAngle;

    // Rider body posture shift
    const torsoTargetLean = isTuck ? -1.22 : effort === 'sprint' ? -1.04 : effort === 'standing' ? -0.68 : -0.78;
    this.torsoGroup.rotation.x += (torsoTargetLean - this.torsoGroup.rotation.x) * Math.min(1, dtSec * 8);
    const hipLiftY = standingAmt * 0.13;
    const hipShiftZ = standingAmt * -0.14;
    this.bodyPivot.position.y += (hipLiftY - this.bodyPivot.position.y) * Math.min(1, dtSec * 8);
    this.bodyPivot.position.z += (hipShiftZ - this.bodyPivot.position.z) * Math.min(1, dtSec * 8);

    // Pedal positions around BB (0, 0.29, 0.02), crank radius = 0.17 m
    const r = 0.17;
    const bbY = 0.29 - this.bodyPivot.position.y;
    const bbZ = 0.02 - this.bodyPivot.position.z;

    const pyL = bbY + Math.cos(crankAngleRad) * r;
    const pzL = bbZ - Math.sin(crankAngleRad) * r;
    const pyR = bbY - Math.cos(crankAngleRad) * r;
    const pzR = bbZ + Math.sin(crankAngleRad) * r;

    this.tmpHip.copy(this.hipL);
    this.tmpFoot.set(-0.10, pyL, pzL);
    this.solveLegIK(this.tmpHip, this.tmpFoot, this.thighL, this.shinL, this.shoeL);

    this.tmpHip.copy(this.hipR);
    this.tmpFoot.set(0.10, pyR, pzR);
    this.solveLegIK(this.tmpHip, this.tmpFoot, this.thighR, this.shinR, this.shoeR);

    // Arms reach from torso shoulders to handlebars/drops
    const shY = 1.0 + Math.cos(this.torsoGroup.rotation.x) * 0.44;
    const shZ = 0.17 + Math.sin(this.torsoGroup.rotation.x) * 0.44;
    const handY = (isTuck || effort === 'sprint' ? 0.78 : 0.87) - this.bodyPivot.position.y;
    const handZ = -0.50 - this.bodyPivot.position.z;

    const shL = new THREE.Vector3(-0.18, shY, shZ);
    const hdL = new THREE.Vector3(-0.19, handY, handZ);
    const elL = new THREE.Vector3(-0.22, (shY + handY) * 0.5 - 0.06, (shZ + handZ) * 0.5 + 0.04);
    this.alignSegment(this.armLUpper, shL, elL, 0.30);
    this.alignSegment(this.armLLower, elL, hdL, 0.27);

    const shR = new THREE.Vector3(0.18, shY, shZ);
    const hdR = new THREE.Vector3(0.19, handY, handZ);
    const elR = new THREE.Vector3(0.22, (shY + handY) * 0.5 - 0.06, (shZ + handZ) * 0.5 + 0.04);
    this.alignSegment(this.armRUpper, shR, elR, 0.30);
    this.alignSegment(this.armRLower, elR, hdR, 0.27);
  }
}
