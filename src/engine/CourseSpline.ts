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
  curvature: number;  // unsigned rad/m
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
  }

  sampleAtDistance(distM: number, outPos?: THREE.Vector3): CourseSample {
    const d = THREE.MathUtils.clamp(distM, 0, this.totalLengthM);
    const ratio = d / this.totalLengthM;

    // Binary search on lutDistances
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

    const p0 = this.lutPoints[lo];
    const p1 = this.lutPoints[hi];
    const position = outPos ?? new THREE.Vector3();
    position.lerpVectors(p0, p1, alpha);

    // Smooth tangent using neighboring vertices
    const t0 = this.lutPoints[Math.max(0, lo - 1)];
    const t1 = this.lutPoints[Math.min(this.samplesCount, hi + 1)];
    const tangent = new THREE.Vector3().subVectors(t1, t0).normalize();
    if (tangent.lengthSq() < 0.001) tangent.set(0, 0, -1);

    const up = new THREE.Vector3(0, 1, 0);
    const right = new THREE.Vector3().crossVectors(tangent, up).normalize();
    if (right.lengthSq() < 0.001) right.set(1, 0, 0);
    const normal = new THREE.Vector3().crossVectors(right, tangent).normalize();

    const g0 = this.lutGrades[lo];
    const g1 = this.lutGrades[hi];
    const grade = g0 + (g1 - g0) * alpha;

    // Curvature estimation
    const prev = this.lutPoints[Math.max(0, lo - 3)];
    const curr = this.lutPoints[lo];
    const next = this.lutPoints[Math.min(this.samplesCount, hi + 3)];
    const vA = new THREE.Vector3().subVectors(curr, prev).setY(0);
    const vB = new THREE.Vector3().subVectors(next, curr).setY(0);
    const lenSum = vA.length() + vB.length();
    let curvature = 0;
    if (vA.length() > 0.1 && vB.length() > 0.1 && lenSum > 0.1) {
      const ang = vA.angleTo(vB);
      curvature = ang / (lenSum * 0.5);
    }

    const headingRad = Math.atan2(tangent.x, -tangent.z);
    const surface = this.lutSurfaces[Math.round(ratio * this.samplesCount)] ?? 'asphalt';

    return {
      position,
      tangent,
      right,
      normal,
      grade,
      gradePct: grade * 100,
      surface,
      curvature,
      headingRad,
      distanceM: d,
    };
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
