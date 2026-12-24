import * as THREE from 'three';
import { CourseWaypoint, StageDefinition, SurfaceType } from '../types/game';

export interface CourseSample {
  position: THREE.Vector3;
  tangent: THREE.Vector3;
  right: THREE.Vector3;
  normal: THREE.Vector3;
  grade: number;      // decimal rise/run, e.g. 0.08 = 8%
  gradePct: number;   // percent, e.g. 8.0
  surface: SurfaceType;
  curvature: number;  // rad/m, + = right turn, - = left turn
  headingRad: number; // angle around Y
  distanceM: number;
}

/**
 * Smooth Catmull-Rom 3D course spline parameterized by true physical race distance (meters).
 * Supports distance scaling (Standard / Extended / Quick Race) seamlessly.
 */
export class CourseSpline {
  readonly totalLengthM: number;
  readonly scaleFactor: number;
  private curve: THREE.CatmullRomCurve3;
  private lutPoints: THREE.Vector3[];
  private lutDistances: number[];
  private lutSurfaces: SurfaceType[];
  private lutGrades: number[];
  private lutTangents: THREE.Vector3[];
  private lutCurvatures: number[];
  private samplesCount = 1200;

  constructor(stage: StageDefinition, scaleFactor = 1.0) {
    this.scaleFactor = scaleFactor;
    const wps: CourseWaypoint[] = stage.waypoints;
    const scaledPts = wps.map(
      (w) => new THREE.Vector3(w.x * scaleFactor, w.y * scaleFactor, w.z * scaleFactor)
    );
    this.curve = new THREE.CatmullRomCurve3(scaledPts, false, 'catmullrom', 0.45);
    this.totalLengthM = stage.baseDistanceKm * 1000 * scaleFactor;

    this.lutPoints = [];
    this.lutDistances = [];
    this.lutSurfaces = [];
    this.lutGrades = [];
    this.lutTangents = [];
    this.lutCurvatures = [];

    let accDist = 0;
    const rawPts: THREE.Vector3[] = [];
    for (let i = 0; i <= this.samplesCount; i++) {
      const t = i / this.samplesCount;
      rawPts.push(this.curve.getPoint(t));
    }

    // Re-normalize cumulative horizontal distance to exact totalLengthM
    const rawDists: number[] = [0];
    for (let i = 1; i <= this.samplesCount; i++) {
      const d = rawPts[i].distanceTo(rawPts[i - 1]);
      accDist += d;
      rawDists.push(accDist);
    }

    const ratio = accDist > 0 ? this.totalLengthM / accDist : 1;
    for (let i = 0; i <= this.samplesCount; i++) {
      this.lutPoints.push(rawPts[i]);
      this.lutDistances.push(rawDists[i] * ratio);
    }

    // Map surface types from waypoints by progress fraction
    for (let i = 0; i <= this.samplesCount; i++) {
      const dKm = (this.lutDistances[i] / 1000) / Math.max(scaleFactor, 0.01);
      let surface: SurfaceType = 'asphalt';
      for (let w = 0; w < wps.length - 1; w++) {
        if (dKm >= wps[w].distKm && dKm <= wps[w + 1].distKm) {
          surface = wps[w].surface;
          break;
        }
      }
      this.lutSurfaces.push(surface);
    }

    // Smooth grade calculation over ~100m window
    for (let i = 0; i <= this.samplesCount; i++) {
      const i0 = Math.max(0, i - 3);
      const i1 = Math.min(this.samplesCount, i + 3);
      const dy = this.lutPoints[i1].y - this.lutPoints[i0].y;
      const dx = Math.hypot(
        this.lutPoints[i1].x - this.lutPoints[i0].x,
        this.lutPoints[i1].z - this.lutPoints[i0].z
      );
      const g = dx > 1 ? THREE.MathUtils.clamp(dy / dx, -0.18, 0.18) : 0;
      this.lutGrades.push(g);
    }

    // Precompute smooth tangents and signed curvature (+ = right turn, - = left turn) along LUT once
    for (let i = 0; i <= this.samplesCount; i++) {
      const t0 = this.lutPoints[Math.max(0, i - 1)];
      const t1 = this.lutPoints[Math.min(this.samplesCount, i + 1)];
      const tan = new THREE.Vector3().subVectors(t1, t0).normalize();
      if (tan.lengthSq() < 0.001) tan.set(0, 0, -1);
      this.lutTangents.push(tan);
    }

    const vA = new THREE.Vector3();
    const vB = new THREE.Vector3();
    for (let i = 0; i <= this.samplesCount; i++) {
      const prev = this.lutPoints[Math.max(0, i - 3)];
      const curr = this.lutPoints[i];
      const next = this.lutPoints[Math.min(this.samplesCount, i + 3)];
      vA.subVectors(curr, prev).setY(0);
      vB.subVectors(next, curr).setY(0);
      const lenA = vA.length();
      const lenB = vB.length();
      let curvature = 0;
      if (lenA > 0.1 && lenB > 0.1) {
        const crossY = vA.x * vB.z - vA.z * vB.x; // > 0 for right turn in -Z forward, +X right space
        const sign = crossY >= 0 ? 1 : -1;
        curvature = sign * (vA.angleTo(vB) / ((lenA + lenB) * 0.5));
      }
      this.lutCurvatures.push(curvature);
    }
  }

  private _up = new THREE.Vector3(0, 1, 0);

  sampleAtDistanceInto(distM: number, out: CourseSample): CourseSample {
    const d = THREE.MathUtils.clamp(distM, 0, this.totalLengthM);

    let lo = 0;
    let hi = this.samplesCount;
    while (lo < hi - 1) {
      const mid = (lo + hi) >> 1;
      if (this.lutDistances[mid] <= d) lo = mid;
      else hi = mid;
    }

    const d0 = this.lutDistances[lo];
    const d1 = this.lutDistances[hi];
    const alpha = d1 > d0 ? (d - d0) / (d1 - d0) : 0;

    out.position.lerpVectors(this.lutPoints[lo], this.lutPoints[hi], alpha);

    out.tangent.lerpVectors(this.lutTangents[lo], this.lutTangents[hi], alpha).normalize();
    if (out.tangent.lengthSq() < 0.001) out.tangent.set(0, 0, -1);

    out.right.crossVectors(out.tangent, this._up).normalize();
    if (out.right.lengthSq() < 0.001) out.right.set(1, 0, 0);
    out.normal.crossVectors(out.right, out.tangent).normalize();

    const g0 = this.lutGrades[lo];
    const g1 = this.lutGrades[hi];
    out.grade = g0 + (g1 - g0) * alpha;
    out.gradePct = out.grade * 100;

    const c0 = this.lutCurvatures[lo];
    const c1 = this.lutCurvatures[hi];
    out.curvature = c0 + (c1 - c0) * alpha;

    out.headingRad = Math.atan2(-out.tangent.x, -out.tangent.z);
    out.surface = this.lutSurfaces[alpha < 0.5 ? lo : hi] ?? 'asphalt';
    out.distanceM = d;
    // Past the line the road runs straight on, for riders rolling out
    if (distM > this.totalLengthM) out.position.addScaledVector(out.tangent, distM - this.totalLengthM);
    return out;
  }

  sampleAtDistance(distM: number, outPos?: THREE.Vector3): CourseSample {
    const out: CourseSample = {
      position: outPos ?? new THREE.Vector3(),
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
    return this.sampleAtDistanceInto(distM, out);
  }

  sampleElevationProfile(points = 120): Array<{ distM: number; elevM: number; gradePct: number; surface: SurfaceType }> {
    const out = [];
    for (let i = 0; i <= points; i++) {
      const d = (i / points) * this.totalLengthM;
      const s = this.sampleAtDistance(d);
      out.push({ distM: d, elevM: s.position.y, gradePct: s.gradePct, surface: s.surface });
    }
    return out;
  }
}
