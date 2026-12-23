import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { TeamKit } from '../types/game';

const jerseyTexCache = new Map<string, THREE.CanvasTexture>();
const jerseyMatCache = new Map<string, THREE.MeshStandardMaterial>();
const shortsMatCache = new Map<string, THREE.MeshStandardMaterial>();
const frameMatCache = new Map<string, THREE.MeshStandardMaterial>();
const helmetMatCache = new Map<string, THREE.MeshStandardMaterial>();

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
    ctx.fillStyle = primary;
    ctx.fillRect(0, 0, 256, 256);
    ctx.fillStyle = secondary;
    ctx.fillRect(0, 148, 256, 108);
    ctx.fillStyle = accent;
    ctx.fillRect(0, 134, 256, 14);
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

function normalizeForMerge(geo: THREE.BufferGeometry): THREE.BufferGeometry {
  const g = geo.index ? geo.toNonIndexed() : geo.clone();
  if (!g.getAttribute('normal')) g.computeVertexNormals();
  // Strip attributes other than position/normal so mergeGeometries never fails
  for (const attr of Object.keys(g.attributes)) {
    if (attr !== 'position' && attr !== 'normal') {
      g.deleteAttribute(attr);
    }
  }
  return g;
}

function buildTubeGeo(a: THREE.Vector3, b: THREE.Vector3, radius: number, segs = 6): THREE.BufferGeometry {
  const dir = new THREE.Vector3().subVectors(b, a);
  const len = dir.length();
  const cyl = new THREE.CylinderGeometry(radius, radius, len, segs);
  const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
  const mid = new THREE.Vector3().addVectors(a, b).multiplyScalar(0.5);
  const mat = new THREE.Matrix4().compose(mid, q, new THREE.Vector3(1, 1, 1));
  cyl.applyMatrix4(mat);
  return normalizeForMerge(cyl);
}

function createMergedWheelParts(rimRadius: number, rimTube: number) {
  const tire = new THREE.TorusGeometry(0.34, 0.018, 7, 22);
  tire.rotateY(Math.PI / 2);
  const rim = new THREE.TorusGeometry(rimRadius, rimTube, 6, 22);
  rim.rotateY(Math.PI / 2);
  const carbonGeo = mergeGeometries([normalizeForMerge(tire), normalizeForMerge(rim)], false)!;

  const metalParts: THREE.BufferGeometry[] = [];
  const hub = new THREE.CylinderGeometry(0.024, 0.024, 0.08, 7);
  hub.rotateZ(Math.PI / 2);
  metalParts.push(normalizeForMerge(hub));
  for (let s = 0; s < 4; s++) {
    const sp = new THREE.BoxGeometry(0.004, 0.62, 0.004);
    sp.rotateX((s * Math.PI) / 4);
    metalParts.push(normalizeForMerge(sp));
  }
  const metalGeo = mergeGeometries(metalParts, false)!;
  return { carbonGeo, metalGeo };
}

function buildSharedGeometries() {
  // Frame (1 single draw call instead of 10!)
  const bb = new THREE.Vector3(0, 0.29, 0.02);
  const rearAxle = new THREE.Vector3(0, 0.34, 0.50);
  const frontAxle = new THREE.Vector3(0, 0.34, -0.50);
  const seatCluster = new THREE.Vector3(0, 0.80, 0.16);
  const headTop = new THREE.Vector3(0, 0.82, -0.34);
  const headBot = new THREE.Vector3(0, 0.67, -0.38);

  const frameGeo = mergeGeometries([
    buildTubeGeo(bb, seatCluster, 0.018),
    buildTubeGeo(bb, headBot, 0.02),
    buildTubeGeo(seatCluster, headTop, 0.017),
    buildTubeGeo(headBot, headTop, 0.019),
    buildTubeGeo(bb, rearAxle.clone().add(new THREE.Vector3(-0.055, 0, 0)), 0.012),
    buildTubeGeo(bb, rearAxle.clone().add(new THREE.Vector3(0.055, 0, 0)), 0.012),
    buildTubeGeo(seatCluster.clone().add(new THREE.Vector3(0, -0.05, 0)), rearAxle.clone().add(new THREE.Vector3(-0.055, 0, 0)), 0.011),
    buildTubeGeo(seatCluster.clone().add(new THREE.Vector3(0, -0.05, 0)), rearAxle.clone().add(new THREE.Vector3(0.055, 0, 0)), 0.011),
    buildTubeGeo(headBot, frontAxle.clone().add(new THREE.Vector3(-0.048, 0, 0)), 0.013),
    buildTubeGeo(headBot, frontAxle.clone().add(new THREE.Vector3(0.048, 0, 0)), 0.013),
  ], false)!;

  // Cockpit (seatpost + saddle + stem + drop bars -> 1 single draw call instead of 6!)
  const saddlePos = new THREE.Vector3(0, 0.94, 0.21);
  const stemEnd = new THREE.Vector3(0, 0.87, -0.46);
  const saddle = new THREE.BoxGeometry(0.11, 0.032, 0.25);
  saddle.translate(saddlePos.x, saddlePos.y, saddlePos.z);

  const cockpitGeo = mergeGeometries([
    buildTubeGeo(seatCluster, saddlePos, 0.012),
    normalizeForMerge(saddle),
    buildTubeGeo(headTop, stemEnd, 0.012),
    buildTubeGeo(stemEnd.clone().add(new THREE.Vector3(-0.20, 0, 0)), stemEnd.clone().add(new THREE.Vector3(0.20, 0, 0)), 0.012),
    buildTubeGeo(stemEnd.clone().add(new THREE.Vector3(-0.20, 0, 0)), stemEnd.clone().add(new THREE.Vector3(-0.20, -0.06, -0.09)), 0.012),
    buildTubeGeo(stemEnd.clone().add(new THREE.Vector3(0.20, 0, 0)), stemEnd.clone().add(new THREE.Vector3(0.20, -0.06, -0.09)), 0.012),
  ], false)!;

  // Merged crank arms (1 draw call)
  const cL = new THREE.BoxGeometry(0.018, 0.17, 0.01);
  cL.translate(-0.085, 0.085, 0);
  const cR = new THREE.BoxGeometry(0.018, 0.17, 0.01);
  cR.translate(0.085, -0.085, 0);
  const crankGeo = mergeGeometries([normalizeForMerge(cL), normalizeForMerge(cR)], false)!;

  // Merged helmet + tail (1 draw call)
  const hShell = new THREE.SphereGeometry(0.122, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.62);
  hShell.scale(1.04, 1.0, 1.18);
  hShell.translate(0, 0.015, 0.01);
  const hTail = new THREE.ConeGeometry(0.095, 0.19, 8);
  hTail.rotateX(Math.PI * 0.44);
  hTail.translate(0, 0.02, 0.16);
  const helmetGeo = mergeGeometries([normalizeForMerge(hShell), normalizeForMerge(hTail)], false)!;

  const contactShadowGeo = new THREE.CircleGeometry(0.58, 16);
  contactShadowGeo.rotateX(-Math.PI / 2);
  contactShadowGeo.scale(0.68, 1, 1.48);

  return {
    frameGeo,
    cockpitGeo,
    crankGeo,
    helmetGeo,
    contactShadowGeo,
    wheelShallow: createMergedWheelParts(0.324, 0.012),
    wheelMid: createMergedWheelParts(0.312, 0.022),
    wheelDeep: createMergedWheelParts(0.295, 0.036),
    torso: new THREE.CapsuleGeometry(0.145, 0.34, 5, 10),
    pelvis: new THREE.SphereGeometry(0.145, 9, 7),
    head: new THREE.SphereGeometry(0.105, 10, 8),
    limbUpper: new THREE.CapsuleGeometry(0.068, 0.28, 4, 8),
    limbLower: new THREE.CapsuleGeometry(0.052, 0.28, 4, 8),
    armUpper: new THREE.CapsuleGeometry(0.044, 0.22, 4, 7),
    armLower: new THREE.CapsuleGeometry(0.038, 0.2, 4, 7),
    shoe: new THREE.BoxGeometry(0.082, 0.062, 0.2),
    visor: new THREE.BoxGeometry(0.145, 0.042, 0.05),
    halo: new THREE.RingGeometry(0.48, 0.60, 24),
  };
}

const sharedGeo = buildSharedGeometries();

const skinMat = new THREE.MeshStandardMaterial({ color: '#eab696', roughness: 0.68, metalness: 0.0 });
const metalMat = new THREE.MeshStandardMaterial({ color: '#94a3b8', roughness: 0.28, metalness: 0.85 });
const carbonMat = new THREE.MeshStandardMaterial({ color: '#18181b', roughness: 0.3, metalness: 0.3 });
const visorMat = new THREE.MeshStandardMaterial({ color: '#0f172a', roughness: 0.12, metalness: 0.92 });
const shoeMat = new THREE.MeshStandardMaterial({ color: '#f8fafc', roughness: 0.4, metalness: 0.1 });
const contactShadowMat = new THREE.MeshBasicMaterial({
  color: '#020617',
  transparent: true,
  opacity: 0.32,
  depthWrite: false,
});

/**
 * High-performance merged 3D road bike + cyclist with analytical 2-bone IK pedaling.
 * Reduced from ~46 meshes/rider to ~18 meshes/rider with contact shadows & zero per-frame allocations.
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
  private frontCarbonMesh: THREE.Mesh;
  private rearCarbonMesh: THREE.Mesh;
  private shadowMeshes: THREE.Mesh[] = [];
  private detailParts: THREE.Object3D[] = [];
  private ownedMaterials: THREE.Material[] = [];
  private isCastingShadow = false;
  private isNearDetail = true;

  private wheelAngle = 0;
  private tmpHip = new THREE.Vector3();
  private tmpFoot = new THREE.Vector3();
  private tmpKnee = new THREE.Vector3();
  private tmpDir = new THREE.Vector3();
  private shL = new THREE.Vector3();
  private hdL = new THREE.Vector3();
  private elL = new THREE.Vector3();
  private shR = new THREE.Vector3();
  private hdR = new THREE.Vector3();
  private elR = new THREE.Vector3();
  private upAxis = new THREE.Vector3(0, 1, 0);

  constructor(
    kit: TeamKit,
    bibNumber: number,
    jerseyOverride: 'none' | 'yellow' | 'green' | 'polka',
    bikeColor: string,
    rimDepthMm: number,
    helmetColor: string,
    isPlayer = false,
    mutableMaterials = false
  ) {
    this.root.add(this.bikePivot);

    // Lightweight grounded contact shadow disc (zero GPU shadow map cost!)
    const cShadow = new THREE.Mesh(sharedGeo.contactShadowGeo, contactShadowMat);
    cShadow.position.set(0, 0.025, 0.02);
    this.root.add(cShadow);

    const useDedicatedMats = isPlayer || mutableMaterials;

    const frameMatCached = !useDedicatedMats ? frameMatCache.get(bikeColor) : undefined;
    if (frameMatCached) {
      this.frameMat = frameMatCached;
    } else {
      this.frameMat = new THREE.MeshStandardMaterial({
        color: bikeColor,
        roughness: 0.24,
        metalness: 0.52,
        envMapIntensity: 1.15,
      });
      if (!useDedicatedMats) frameMatCache.set(bikeColor, this.frameMat);
    }

    const jerseyKey = `${kit.primary}-${kit.secondary}-${kit.accent}`;
    const jerseyFullKey = `${jerseyKey}:${jerseyOverride}:${jerseyOverride === 'none' ? bibNumber % 10 : bibNumber}`;
    let jerseyMat = !useDedicatedMats ? jerseyMatCache.get(jerseyFullKey) : undefined;
    if (!jerseyMat) {
      const jerseyTex = createJerseyTexture(
        jerseyKey,
        kit.primary,
        kit.secondary,
        kit.accent,
        bibNumber,
        jerseyOverride
      );
      jerseyMat = new THREE.MeshStandardMaterial({
        map: jerseyTex,
        roughness: 0.72,
        metalness: 0.02,
      });
      if (!useDedicatedMats) jerseyMatCache.set(jerseyFullKey, jerseyMat);
    }

    const resolvedShortsColor = jerseyOverride === 'yellow' ? '#111827' : kit.shorts;
    let shortsMat = !useDedicatedMats ? shortsMatCache.get(resolvedShortsColor) : undefined;
    if (!shortsMat) {
      shortsMat = new THREE.MeshStandardMaterial({
        color: resolvedShortsColor,
        roughness: 0.78,
        metalness: 0.02,
      });
      if (!useDedicatedMats) shortsMatCache.set(resolvedShortsColor, shortsMat);
    }

    const resolvedHelmetColor =
      jerseyOverride === 'yellow'
        ? '#facc15'
        : jerseyOverride === 'green'
        ? '#16a34a'
        : jerseyOverride === 'polka'
        ? '#ffffff'
        : helmetColor;
    const helmetMatCached = !useDedicatedMats ? helmetMatCache.get(resolvedHelmetColor) : undefined;
    if (helmetMatCached) {
      this.helmetMat = helmetMatCached;
    } else {
      this.helmetMat = new THREE.MeshStandardMaterial({
        color: resolvedHelmetColor,
        roughness: 0.22,
        metalness: 0.35,
      });
      if (!useDedicatedMats) helmetMatCache.set(resolvedHelmetColor, this.helmetMat);
    }
    if (useDedicatedMats) {
      this.ownedMaterials.push(this.frameMat, jerseyMat, shortsMat, this.helmetMat);
    }

    const frameMesh = new THREE.Mesh(sharedGeo.frameGeo, this.frameMat);
    const cockpitMesh = new THREE.Mesh(sharedGeo.cockpitGeo, carbonMat);
    this.bikePivot.add(frameMesh, cockpitMesh);

    const pickWheelSet = (mm: number) =>
      mm >= 55 ? sharedGeo.wheelDeep : mm >= 38 ? sharedGeo.wheelMid : sharedGeo.wheelShallow;

    const wSet = pickWheelSet(rimDepthMm);
    const fCarbon = new THREE.Mesh(wSet.carbonGeo, carbonMat);
    const fMetal = new THREE.Mesh(wSet.metalGeo, metalMat);
    this.frontWheel.position.set(0, 0.34, -0.50);
    this.frontWheel.add(fCarbon, fMetal);
    this.frontCarbonMesh = fCarbon;

    const rCarbon = new THREE.Mesh(wSet.carbonGeo, carbonMat);
    const rMetal = new THREE.Mesh(wSet.metalGeo, metalMat);
    this.rearWheel.position.set(0, 0.34, 0.50);
    this.rearWheel.add(rCarbon, rMetal);
    this.rearCarbonMesh = rCarbon;

    this.bikePivot.add(this.frontWheel, this.rearWheel);

    this.crankPivot.position.set(0, 0.29, 0.02);
    this.crankPivot.add(new THREE.Mesh(sharedGeo.crankGeo, metalMat));
    this.bikePivot.add(this.crankPivot);

    // Rider
    this.bikePivot.add(this.bodyPivot);

    const pelvis = new THREE.Mesh(sharedGeo.pelvis, shortsMat);
    pelvis.position.set(0, 0.98, 0.17);
    pelvis.scale.set(1.12, 0.85, 1.0);
    this.bodyPivot.add(pelvis);

    this.torsoGroup.position.set(0, 1.0, 0.17);
    this.torsoGroup.rotation.x = -0.78;
    this.bodyPivot.add(this.torsoGroup);

    const torso = new THREE.Mesh(sharedGeo.torso, jerseyMat);
    torso.position.set(0, 0.25, 0);
    torso.scale.set(1.06, 1.0, 0.78);
    this.torsoGroup.add(torso);

    const headGroup = new THREE.Group();
    headGroup.position.set(0, 0.56, -0.02);
    headGroup.rotation.x = 0.68;
    this.torsoGroup.add(headGroup);

    const head = new THREE.Mesh(sharedGeo.head, skinMat);
    const helmet = new THREE.Mesh(sharedGeo.helmetGeo, this.helmetMat);
    const visor = new THREE.Mesh(sharedGeo.visor, visorMat);
    visor.position.set(0, 0.01, -0.095);
    headGroup.add(head, helmet, visor);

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

    this.bodyPivot.add(
      this.thighL, this.shinL, this.shoeL,
      this.thighR, this.shinR, this.shoeR,
      this.armLUpper, this.armLLower, this.armRUpper, this.armRLower
    );

    // Track primary meshes so dynamic shadow toggle stays ultra cheap
    this.shadowMeshes = [
      frameMesh, torso, pelvis, helmet,
      this.thighL, this.shinL, this.thighR, this.shinR,
    ];
    this.detailParts = [visor, this.shoeL, this.shoeR, this.crankPivot, fMetal, rMetal];
    this.setCastShadow(isPlayer);

    if (isPlayer) {
      const markerMat = new THREE.MeshBasicMaterial({
        color: '#facc15',
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.72,
        depthWrite: false,
      });
      const marker = new THREE.Mesh(sharedGeo.halo, markerMat);
      marker.rotation.x = -Math.PI / 2;
      marker.position.y = 0.032;
      this.root.add(marker);
      this.ownedMaterials.push(markerMat);
    }

    this.updatePose(0, 0, 'seated', 0.016);
  }

  setCastShadow(enabled: boolean) {
    if (this.isCastingShadow === enabled) return;
    this.isCastingShadow = enabled;
    for (let i = 0; i < this.shadowMeshes.length; i++) {
      this.shadowMeshes[i].castShadow = enabled;
    }
  }

  setDetailLevel(near: boolean) {
    if (this.isNearDetail === near) return;
    this.isNearDetail = near;
    for (let i = 0; i < this.detailParts.length; i++) {
      this.detailParts[i].visible = near;
    }
  }

  applyEquipmentVisuals(frameColor: string, rimDepthMm: number, helmetColor: string) {
    this.frameMat.color.set(frameColor);
    this.helmetMat.color.set(helmetColor);
    const wSet =
      rimDepthMm >= 55 ? sharedGeo.wheelDeep : rimDepthMm >= 38 ? sharedGeo.wheelMid : sharedGeo.wheelShallow;
    this.frontCarbonMesh.geometry = wSet.carbonGeo;
    this.rearCarbonMesh.geometry = wSet.carbonGeo;
  }

  disposeMutableMaterials() {
    for (let i = 0; i < this.ownedMaterials.length; i++) {
      this.ownedMaterials[i].dispose();
    }
    this.ownedMaterials.length = 0;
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

  private solveLegIK(hip: THREE.Vector3, foot: THREE.Vector3, thigh: THREE.Mesh, shin: THREE.Mesh, shoe: THREE.Mesh) {
    const L1 = 0.42;
    const L2 = 0.42;
    const dz = foot.z - hip.z;
    const dy = foot.y - hip.y;
    const dist = Math.max(0.25, Math.min(L1 + L2 - 0.01, Math.hypot(dz, dy)));
    const cosA = (L1 * L1 + dist * dist - L2 * L2) / (2 * L1 * dist);
    const angA = Math.acos(Math.max(-1, Math.min(1, cosA)));
    const baseAng = Math.atan2(dy, dz);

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
    this.wheelAngle -= (speedMs / 0.34) * dtSec;
    this.frontWheel.rotation.x = this.wheelAngle;
    this.rearWheel.rotation.x = this.wheelAngle;
    this.crankPivot.rotation.x = -crankAngleRad;

    const standingAmt = effort === 'standing' || effort === 'sprint' ? 1 : 0;
    const isTuck = effort === 'tuck';
    const rockAmp = effort === 'sprint' ? 0.13 : effort === 'standing' ? 0.08 : 0;
    this.bikePivot.rotation.z = Math.sin(crankAngleRad) * rockAmp;

    const torsoTargetLean = isTuck ? -1.22 : effort === 'sprint' ? -1.04 : effort === 'standing' ? -0.68 : -0.78;
    const lerpF = Math.min(1, dtSec * 8);
    this.torsoGroup.rotation.x += (torsoTargetLean - this.torsoGroup.rotation.x) * lerpF;
    this.bodyPivot.position.y += (standingAmt * 0.13 - this.bodyPivot.position.y) * lerpF;
    this.bodyPivot.position.z += (standingAmt * -0.14 - this.bodyPivot.position.z) * lerpF;

    const r = 0.17;
    const bbY = 0.29 - this.bodyPivot.position.y;
    const bbZ = 0.02 - this.bodyPivot.position.z;

    this.tmpHip.copy(this.hipL);
    this.tmpFoot.set(-0.10, bbY + Math.cos(crankAngleRad) * r, bbZ - Math.sin(crankAngleRad) * r);
    this.solveLegIK(this.tmpHip, this.tmpFoot, this.thighL, this.shinL, this.shoeL);

    this.tmpHip.copy(this.hipR);
    this.tmpFoot.set(0.10, bbY - Math.cos(crankAngleRad) * r, bbZ + Math.sin(crankAngleRad) * r);
    this.solveLegIK(this.tmpHip, this.tmpFoot, this.thighR, this.shinR, this.shoeR);

    const shY = 1.0 + Math.cos(this.torsoGroup.rotation.x) * 0.44;
    const shZ = 0.17 + Math.sin(this.torsoGroup.rotation.x) * 0.44;
    const handY = (isTuck || effort === 'sprint' ? 0.78 : 0.87) - this.bodyPivot.position.y;
    const handZ = -0.50 - this.bodyPivot.position.z;

    this.shL.set(-0.18, shY, shZ);
    this.hdL.set(-0.19, handY, handZ);
    this.elL.set(-0.22, (shY + handY) * 0.5 - 0.06, (shZ + handZ) * 0.5 + 0.04);
    this.alignSegment(this.armLUpper, this.shL, this.elL, 0.30);
    this.alignSegment(this.armLLower, this.elL, this.hdL, 0.27);

    this.shR.set(0.18, shY, shZ);
    this.hdR.set(0.19, handY, handZ);
    this.elR.set(0.22, (shY + handY) * 0.5 - 0.06, (shZ + handZ) * 0.5 + 0.04);
    this.alignSegment(this.armRUpper, this.shR, this.elR, 0.30);
    this.alignSegment(this.armRLower, this.elR, this.hdR, 0.27);
  }
}
