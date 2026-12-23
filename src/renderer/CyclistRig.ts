import * as THREE from 'three';
import { TeamKit } from '../types/game';
import { RiderGeometryLevel, riderGeometry } from './cyclistGeometry';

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

  const S = 512;
  const c = document.createElement('canvas');
  c.width = S;
  c.height = S;
  const ctx = c.getContext('2d')!;
  // The middle of the canvas is the middle of the back; top is the collar

  if (override === 'polka') {
    ctx.fillStyle = '#f8fafc';
    ctx.fillRect(0, 0, S, S);
    ctx.fillStyle = '#dc2626';
    for (let row = 0; row < 11; row++) {
      for (let x = (row % 2) * 24; x < S + 24; x += 48) {
        ctx.beginPath();
        ctx.arc(x, 20 + row * 48, 15, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  } else {
    const [main, lower, trim] =
      override === 'yellow'
        ? ['#facc15', '#eab308', '#111827']
        : override === 'green'
        ? ['#16a34a', '#15803d', '#052e16']
        : [primary, secondary, accent];
    ctx.fillStyle = main;
    ctx.fillRect(0, 0, S, S);
    // Lower panel rises towards the flanks, edged with two trim lines
    const panel = (yMid: number, ySide: number) => {
      ctx.beginPath();
      ctx.moveTo(0, ySide);
      ctx.quadraticCurveTo(S * 0.25, ySide, S * 0.5, yMid);
      ctx.quadraticCurveTo(S * 0.75, ySide, S, ySide);
      ctx.lineTo(S, S);
      ctx.lineTo(0, S);
      ctx.closePath();
      ctx.fill();
    };
    ctx.fillStyle = trim;
    panel(268, 208);
    ctx.fillStyle = main;
    panel(286, 226);
    ctx.fillStyle = trim;
    panel(296, 236);
    ctx.fillStyle = lower;
    panel(304, 244);
    // Shoulder yoke and collar
    ctx.fillStyle = trim;
    ctx.fillRect(0, 0, S, 34);
  }

  // Rear pockets, side seams and soft shading so the fabric follows the body
  ctx.strokeStyle = 'rgba(2,6,23,0.28)';
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.moveTo(150, 372);
  ctx.lineTo(362, 372);
  for (const x of [150, 220, 292, 362]) {
    ctx.moveTo(x, 372);
    ctx.lineTo(x, 470);
  }
  for (const x of [118, 394]) {
    ctx.moveTo(x, 60);
    ctx.lineTo(x, S);
  }
  ctx.stroke();
  const shade = ctx.createLinearGradient(0, 0, S, 0);
  shade.addColorStop(0, 'rgba(2,6,23,0.35)');
  shade.addColorStop(0.24, 'rgba(2,6,23,0.2)');
  shade.addColorStop(0.42, 'rgba(255,255,255,0.05)');
  shade.addColorStop(0.5, 'rgba(2,6,23,0.07)');
  shade.addColorStop(0.58, 'rgba(255,255,255,0.05)');
  shade.addColorStop(0.76, 'rgba(2,6,23,0.2)');
  shade.addColorStop(1, 'rgba(2,6,23,0.35)');
  ctx.fillStyle = shade;
  ctx.fillRect(0, 0, S, S);

  // Race number pinned over the pockets
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(208, 312, 96, 86);
  ctx.fillStyle = '#0f172a';
  ctx.font = 'bold 62px Arial';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(String(bibNumber), S / 2, 358, 88);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  jerseyTexCache.set(fullKey, tex);
  return tex;
}

const contactShadowGeo = new THREE.PlaneGeometry(1.16, 1.16);
contactShadowGeo.rotateX(-Math.PI / 2);
contactShadowGeo.scale(0.6, 1, 1.45);
const haloGeo = new THREE.RingGeometry(0.48, 0.6, 32);

type WheelKey = 'wheelShallow' | 'wheelMid' | 'wheelDeep';
const pickWheel = (rimDepthMm: number): WheelKey =>
  rimDepthMm >= 55 ? 'wheelDeep' : rimDepthMm >= 38 ? 'wheelMid' : 'wheelShallow';

// A few natural skin tones spread over the bunch. Vertex colours add socks and gloves.
const skinMats = ['#d99e78', '#cc8c64', '#b87850', '#7a4c31', '#e0ab88'].map(
  (color) => new THREE.MeshStandardMaterial({ color, roughness: 0.58, metalness: 0, vertexColors: true })
);
const spokeMat = new THREE.MeshStandardMaterial({ color: '#cbd5e1', roughness: 0.3, metalness: 0.8, vertexColors: true });
const wheelMat = new THREE.MeshStandardMaterial({ color: '#1b1c20', roughness: 0.42, metalness: 0.15, vertexColors: true });
const visorMat = new THREE.MeshStandardMaterial({
  color: '#1e1b4b',
  roughness: 0.08,
  metalness: 0.9,
  envMapIntensity: 1.6,
  side: THREE.DoubleSide,
});
const shoeMat = new THREE.MeshStandardMaterial({ color: '#f1f5f9', roughness: 0.32, metalness: 0.05, vertexColors: true });
/** Soft-edged blob: opaque under the wheels, gone at the rim. */
function createContactShadowTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const ctx = c.getContext('2d')!;
  const g = ctx.createRadialGradient(32, 32, 2, 32, 32, 32);
  g.addColorStop(0, 'rgba(255,255,255,1)');
  g.addColorStop(0.45, 'rgba(255,255,255,0.62)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(c);
}

const contactShadowMat = new THREE.MeshBasicMaterial({
  color: '#020617',
  map: createContactShadowTexture(),
  transparent: true,
  opacity: 0.6,
  depthWrite: false,
});

/**
 * Road bike and rider built from smooth lofted parts, with analytical 2-bone IK pedalling.
 * Few meshes per rider, two geometry levels, contact shadows and zero per-frame allocations.
 */
export class CyclistRig {
  readonly root = new THREE.Group();
  readonly bikePivot = new THREE.Group();
  private frontWheel = new THREE.Group();
  private rearWheel = new THREE.Group();
  private crankPivot = new THREE.Group();
  private bodyPivot = new THREE.Group();
  private torsoGroup = new THREE.Group();
  private headGroup = new THREE.Group();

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
  private wheelKey: WheelKey;
  private lodParts: Array<{ mesh: THREE.Mesh; key: Exclude<keyof RiderGeometryLevel, WheelKey> }> = [];
  private rims: THREE.Mesh[] = [];
  private spokes: THREE.Mesh[] = [];
  private shadowMeshes: THREE.Mesh[] = [];
  private detailParts: THREE.Object3D[] = [];
  private ownedMaterials: THREE.Material[] = [];
  private isCastingShadow = false;
  private isNearDetail = true;

  private wheelAngle = 0;
  /** Metres rolled beyond the simulated position: riders coasting on after the line. */
  coastM = 0;
  /** Hands off the bars, arms in the air. */
  celebrating = false;
  private armsUp = 0;
  private lifeSec = 0;
  private lifePhase = 0;
  private tmpHip = new THREE.Vector3();
  private tmpFoot = new THREE.Vector3();
  private tmpPedal = new THREE.Vector3();
  private tmpKnee = new THREE.Vector3();
  private tmpDir = new THREE.Vector3();
  private shL = new THREE.Vector3();
  private hdL = new THREE.Vector3();
  private elL = new THREE.Vector3();
  private shR = new THREE.Vector3();
  private hdR = new THREE.Vector3();
  private elR = new THREE.Vector3();
  private raised = new THREE.Vector3();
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
    this.lifePhase = bibNumber * 1.93;

    // Lightweight grounded contact shadow disc (zero GPU shadow map cost!)
    const cShadow = new THREE.Mesh(contactShadowGeo, contactShadowMat);
    cShadow.position.set(0, 0.025, 0.02);
    this.root.add(cShadow);

    const useDedicatedMats = isPlayer || mutableMaterials;

    const frameMatCached = !useDedicatedMats ? frameMatCache.get(bikeColor) : undefined;
    if (frameMatCached) {
      this.frameMat = frameMatCached;
    } else {
      this.frameMat = new THREE.MeshStandardMaterial({
        color: bikeColor,
        roughness: 0.2,
        metalness: 0.35,
        envMapIntensity: 1.3,
        vertexColors: true,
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
        roughness: 0.55,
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
        roughness: 0.2,
        metalness: 0.1,
        envMapIntensity: 1.2,
        vertexColors: true,
      });
      if (!useDedicatedMats) helmetMatCache.set(resolvedHelmetColor, this.helmetMat);
    }
    if (useDedicatedMats) {
      this.ownedMaterials.push(this.frameMat, jerseyMat, shortsMat, this.helmetMat);
    }

    const near = riderGeometry.near;
    const lod = (key: Exclude<keyof RiderGeometryLevel, WheelKey>, mat: THREE.Material) => {
      const mesh = new THREE.Mesh(near[key], mat);
      this.lodParts.push({ mesh, key });
      return mesh;
    };
    const skinMat = skinMats[(bibNumber * 7) % skinMats.length];

    const bike = lod('bike', this.frameMat);
    this.bikePivot.add(bike);

    this.wheelKey = pickWheel(rimDepthMm);
    this.frontWheel.position.set(0, 0.34, -0.5);
    this.rearWheel.position.set(0, 0.34, 0.5);
    for (const wheel of [this.frontWheel, this.rearWheel]) {
      const rim = new THREE.Mesh(near[this.wheelKey].rim, wheelMat);
      const spokes = new THREE.Mesh(near[this.wheelKey].spokes, spokeMat);
      wheel.add(rim, spokes);
      this.rims.push(rim);
      this.spokes.push(spokes);
      this.bikePivot.add(wheel);
    }

    this.crankPivot.position.set(0, 0.29, 0.02);
    this.crankPivot.add(new THREE.Mesh(riderGeometry.cranks, spokeMat));
    this.bikePivot.add(this.crankPivot);

    // Rider
    this.bikePivot.add(this.bodyPivot);

    const pelvis = lod('pelvis', shortsMat);
    pelvis.position.set(0, 1.0, 0.17);
    this.bodyPivot.add(pelvis);

    this.torsoGroup.position.set(0, 1.02, 0.16);
    this.torsoGroup.rotation.x = -0.92;
    this.bodyPivot.add(this.torsoGroup);
    const torso = lod('torso', jerseyMat);
    this.torsoGroup.add(torso);

    this.headGroup.position.set(0, 0.565, 0.035);
    this.torsoGroup.add(this.headGroup);
    const head = lod('head', skinMat);
    const helmet = lod('helmet', this.helmetMat);
    helmet.rotation.x = -0.12;
    const visor = lod('lens', visorMat);
    this.headGroup.add(head, helmet, visor);

    const leg = () => {
      const thigh = lod('thigh', shortsMat);
      thigh.add(lod('knee', skinMat));
      return thigh;
    };
    this.thighL = leg();
    this.shinL = lod('shin', skinMat);
    this.shoeL = lod('shoe', shoeMat);
    this.thighR = leg();
    this.shinR = lod('shin', skinMat);
    this.shoeR = lod('shoe', shoeMat);

    this.armLUpper = lod('upperArm', jerseyMat);
    this.armLLower = lod('foreArm', skinMat);
    this.armRUpper = lod('upperArm', jerseyMat);
    this.armRLower = lod('foreArm', skinMat);

    this.bodyPivot.add(
      this.thighL, this.shinL, this.shoeL,
      this.thighR, this.shinR, this.shoeR,
      this.armLUpper, this.armLLower, this.armRUpper, this.armRLower
    );

    // Track primary meshes so dynamic shadow toggle stays ultra cheap
    this.shadowMeshes = [
      bike, torso, pelvis, helmet, ...this.rims,
      this.thighL, this.shinL, this.thighR, this.shinR,
      this.armLUpper, this.armLLower, this.armRUpper, this.armRLower,
    ];
    this.detailParts = [visor, this.crankPivot, ...this.spokes];
    this.setCastShadow(isPlayer);

    if (isPlayer) {
      const markerMat = new THREE.MeshBasicMaterial({
        color: '#facc15',
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.72,
        depthWrite: false,
      });
      const marker = new THREE.Mesh(haloGeo, markerMat);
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
    const level = near ? riderGeometry.near : riderGeometry.far;
    for (let i = 0; i < this.lodParts.length; i++) {
      this.lodParts[i].mesh.geometry = level[this.lodParts[i].key];
    }
    this.applyWheelGeometry();
  }

  applyEquipmentVisuals(frameColor: string, rimDepthMm: number, helmetColor: string) {
    this.frameMat.color.set(frameColor);
    this.helmetMat.color.set(helmetColor);
    this.wheelKey = pickWheel(rimDepthMm);
    this.applyWheelGeometry();
  }

  private applyWheelGeometry() {
    const wheel = (this.isNearDetail ? riderGeometry.near : riderGeometry.far)[this.wheelKey];
    for (let i = 0; i < this.rims.length; i++) {
      this.rims[i].geometry = wheel.rim;
      this.spokes[i].geometry = wheel.spokes;
    }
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

  /** Like alignSegment, but turns only about X so calves and thighs never roll. */
  private alignLeg(mesh: THREE.Mesh, a: THREE.Vector3, b: THREE.Vector3, baseLen: number) {
    const dy = b.y - a.y;
    const dz = b.z - a.z;
    mesh.position.addVectors(a, b).multiplyScalar(0.5);
    mesh.rotation.set(Math.atan2(dz, dy), 0, 0);
    mesh.scale.set(1, Math.hypot(dy, dz) / baseLen, 1);
  }

  /** `pedal` is the axle under the ball of the foot; `heel` lifts the heel through the stroke. */
  private solveLegIK(hip: THREE.Vector3, pedal: THREE.Vector3, heel: number, thigh: THREE.Mesh, shin: THREE.Mesh, shoe: THREE.Mesh) {
    const L1 = 0.42;
    const L2 = 0.41;
    // Ankle sits above and behind the pedal, further up as the heel lifts
    const ankle = this.tmpFoot.set(pedal.x, pedal.y + 0.075 + heel * 0.1, pedal.z + 0.098 - heel * 0.05);
    const dz = ankle.z - hip.z;
    const dy = ankle.y - hip.y;
    const dist = Math.max(0.25, Math.min(L1 + L2 - 0.01, Math.hypot(dz, dy)));
    const cosA = (L1 * L1 + dist * dist - L2 * L2) / (2 * L1 * dist);
    const kneeAng = Math.atan2(dy, dz) - Math.acos(Math.max(-1, Math.min(1, cosA)));
    this.tmpKnee.set(hip.x, hip.y + Math.sin(kneeAng) * L1, hip.z + Math.cos(kneeAng) * L1);

    this.alignLeg(thigh, hip, this.tmpKnee, 0.42);
    this.alignLeg(shin, this.tmpKnee, ankle, 0.41);
    shoe.position.copy(ankle);
    shoe.rotation.x = -heel;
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

    const torsoTargetLean = isTuck ? -1.22 : effort === 'sprint' ? -1.08 : effort === 'standing' ? -0.74 : -0.92;
    const lerpF = Math.min(1, dtSec * 8);
    this.torsoGroup.rotation.x += ((this.celebrating ? -0.12 : torsoTargetLean) - this.torsoGroup.rotation.x) * lerpF;
    this.bodyPivot.position.y += (standingAmt * 0.13 - this.bodyPivot.position.y) * lerpF;
    this.bodyPivot.position.z += (standingAmt * -0.14 - this.bodyPivot.position.z) * lerpF;

    const r = 0.17;
    const bbY = 0.29 - this.bodyPivot.position.y;
    const bbZ = 0.02 - this.bodyPivot.position.z;

    this.tmpHip.copy(this.hipL);
    this.tmpPedal.set(-0.112, bbY + Math.cos(crankAngleRad) * r, bbZ - Math.sin(crankAngleRad) * r);
    this.solveLegIK(this.tmpHip, this.tmpPedal, 0.2 - Math.sin(crankAngleRad) * 0.14, this.thighL, this.shinL, this.shoeL);

    this.tmpHip.copy(this.hipR);
    this.tmpPedal.set(0.112, bbY - Math.cos(crankAngleRad) * r, bbZ + Math.sin(crankAngleRad) * r);
    this.solveLegIK(this.tmpHip, this.tmpPedal, 0.2 + Math.sin(crankAngleRad) * 0.14, this.thighR, this.shinR, this.shoeR);

    const lean = this.torsoGroup.rotation.x;
    // Small habits: a glance to the side now and then, shoulders rolling with the pedals
    this.lifeSec += dtSec;
    const glance = Math.sin(this.lifeSec * 0.31 + this.lifePhase) * Math.sin(this.lifeSec * 0.83 + this.lifePhase * 2.7);
    this.headGroup.rotation.y = effort === 'sprint' ? 0 : Math.sign(glance) * Math.max(0, Math.abs(glance) - 0.55) * 1.5;
    this.headGroup.rotation.z = Math.sin(crankAngleRad) * (standingAmt ? 0.07 : 0.018);
    this.torsoGroup.rotation.z = Math.sin(crankAngleRad) * (standingAmt ? 0.05 : 0.016);
    this.headGroup.rotation.x = -lean - 0.12 + Math.sin(this.lifeSec * 0.5 + this.lifePhase) * 0.04; // eyes stay on the road
    const shY = 1.02 + Math.cos(lean) * 0.4;
    const shZ = 0.16 + Math.sin(lean) * 0.4;
    this.armsUp += ((this.celebrating ? 1 : 0) - this.armsUp) * Math.min(1, dtSec * 5);
    const up = this.armsUp;
    const handY = (isTuck || effort === 'sprint' ? 0.79 : 0.905) - this.bodyPivot.position.y;
    const handZ = -0.53 - this.bodyPivot.position.z;

    this.shL.set(-0.168, shY, shZ);
    this.hdL.set(-0.2, handY, handZ);
    this.elL.set(-0.22, (shY + handY) * 0.5 - 0.06, (shZ + handZ) * 0.5 + 0.04);
    if (up > 0.01) {
      this.hdL.lerp(this.raised.set(-0.44, shY + 0.5, shZ - 0.06), up);
      this.elL.lerp(this.raised.set(-0.36, shY + 0.22, shZ - 0.02), up);
    }
    this.alignSegment(this.armLUpper, this.shL, this.elL, 0.31);
    this.alignSegment(this.armLLower, this.elL, this.hdL, 0.29);

    this.shR.set(0.168, shY, shZ);
    this.hdR.set(0.2, handY, handZ);
    this.elR.set(0.22, (shY + handY) * 0.5 - 0.06, (shZ + handZ) * 0.5 + 0.04);
    if (up > 0.01) {
      this.hdR.lerp(this.raised.set(0.44, shY + 0.5, shZ - 0.06), up);
      this.elR.lerp(this.raised.set(0.36, shY + 0.22, shZ - 0.02), up);
    }
    this.alignSegment(this.armRUpper, this.shR, this.elR, 0.31);
    this.alignSegment(this.armRLower, this.elR, this.hdR, 0.29);
  }
}
