"""Sculpts the rider and the bike as smooth distance fields and writes public/assets/models/rider.bin
with its index in src/renderer/riderMeshes.ts.

    pip install numpy scikit-image fast-simplification
    python3 tools/bake-rider/bake.py

Axes: +Y up, -Z forward, +X the rider's right. Metres. The rest pose is the riding pose, with both feet at the
middle of the crank circle, so the skin only has to bend a little either way.
"""
import json, os, sys
import numpy as np
from skimage.measure import marching_cubes
import fast_simplification

F = np.float32
V = lambda *a: np.array(a, F)

# ---------- distance field toolbox ----------
def smin(a, b, k):
    if k <= 0: return np.minimum(a, b)
    h = np.clip(0.5 + 0.5 * (b - a) / k, 0, 1)
    return b + (a - b) * h - k * h * (1 - h)

def smax(a, b, k): return -smin(-a, -b, k)

def rc(p, a, b, r1, r2, sq=None):
    """Round cone; sq = (axis, factor) squeezes the section along an axis (factor < 1 is thinner)."""
    a, b = V(*a), V(*b)
    q = p - a
    ab = b - a
    s = 1.0
    if sq is not None:
        ax, f = V(*sq[0]), sq[1]
        ax = ax / np.linalg.norm(ax)
        q = q + ax * ((q @ ax)[..., None] * (1 / f - 1))
        ab = ab + ax * ((ab @ ax) * (1 / f - 1))
        s = min(f, 1.0) if f < 1 else 1.0
        if f > 1: s = 1.0
    t = np.clip((q @ ab) / max(1e-9, float(ab @ ab)), 0, 1)
    d = np.linalg.norm(q - t[..., None] * ab, axis=-1) - (r1 + (r2 - r1) * t)
    return d * (s if s < 1 else 1.0)

def ell(p, c, r):
    r = V(*r); q = (p - V(*c))
    k0 = np.linalg.norm(q / r, axis=-1); k1 = np.linalg.norm(q / (r * r), axis=-1)
    return np.where(k1 > 1e-6, k0 * (k0 - 1) / np.maximum(k1, 1e-6), -float(r.min()))

def path(p, pts, rs, k=0.0, sq=None):
    d = None
    for i in range(len(pts) - 1):
        e = rc(p, pts[i], pts[i + 1], rs[i], rs[i + 1], sq)
        d = e if d is None else smin(d, e, k)
    return d

def spline(pts, n):
    pts = np.array(pts, float); P = np.vstack([2 * pts[0] - pts[1], pts, 2 * pts[-1] - pts[-2]]); out = []
    m = len(pts) - 1
    for i in range(n + 1):
        u = i / n * m; j = min(m - 1, int(u)); t = u - j
        a, b, c, d = P[j], P[j + 1], P[j + 2], P[j + 3]
        out.append(0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t ** 3))
    return out

def half(p):
    q = p.copy(); q[..., 0] = np.abs(q[..., 0]); return q

# ---------- joints ----------
HIP = V(0.09, 1.03, 0.215)
LEAN = 1.0
UP = V(0, np.cos(LEAN), -np.sin(LEAN))     # along the spine
BACK = V(0, np.sin(LEAN), np.cos(LEAN))    # out of the back
SP = lambda s, h=0.0, x=0.0: V(x, 1.03, 0.215) + UP * s + BACK * h
SHOULDER = SP(0.475, 0.0, 0.172)
WRIST = V(0.2, 0.918, -0.542)
L_UP, L_FORE, L_THIGH, L_SHIN = 0.295, 0.27, 0.435, 0.425
ANKLE = V(0.108, 0.37, 0.172)
NECK = SP(0.50, 0.045)
HEAD = V(0, 1.452, -0.300)

def joint(a, b, la, lb, pole):
    d = b - a; L = float(np.linalg.norm(d)); d /= L
    L = min(L, la + lb - 1e-4)
    x = (la * la + L * L - lb * lb) / (2 * L)
    h = np.sqrt(max(0, la * la - x * x))
    pole = V(*pole); pole = pole - d * (pole @ d); pole /= np.linalg.norm(pole)
    return a + d * x + pole * h

ELBOW = joint(SHOULDER, WRIST, L_UP, L_FORE, (0.55, -0.6, 0.5))
FORE = (ELBOW - WRIST) / np.linalg.norm(ELBOW - WRIST)
KNEE = joint(HIP, ANKLE, L_THIGH, L_SHIN, (0.03, 0.2, -1))

def frame(a, b, pole):
    y = (b - a) / np.linalg.norm(b - a)
    z = V(*pole); z = z - y * (z @ y); z /= np.linalg.norm(z)
    return y, z, np.cross(y, z)     # along, towards the pole, sideways

def on(a, b, pole, t, off=0.0, side=0.0):
    y, z, x = frame(a, b, pole)
    return a + (b - a) * t + z * off + x * side

# ---------- body ----------
KP = (0, 0.25, -1)      # the way the knee points
EP = tuple(ELBOW - (SHOULDER + WRIST) / 2)

def torso(p):
    W = ((1, 0, 0), 1.5)
    prof = [(-0.005, 0.01, 0.1, 1.5), (0.1, 0.02, 0.089, 1.46), (0.21, 0.034, 0.1, 1.46), (0.33, 0.03, 0.108, 1.52), (0.425, 0.012, 0.086, 1.68)]
    d = None
    for (s0, h0, r0, w0), (s1, h1, r1, w1) in zip(prof, prof[1:]):
        e = rc(p, SP(s0, h0), SP(s1, h1), r0, r1, ((1, 0, 0), (w0 + w1) / 2))
        d = e if d is None else smin(d, e, 0.05)
    # A hollow along the spine between two long back muscles, and shoulder blades
    d = smin(d, rc(p, SP(0.05, 0.075, 0.035), SP(0.3, 0.1, 0.045), 0.03, 0.03), 0.045)
    d = smin(d, rc(p, SP(0.3, 0.09, 0.075), SP(0.42, 0.055, 0.125), 0.034, 0.03), 0.05)
    d = smin(d, rc(p, SP(0.16, 0.02, 0.1), SP(0.4, 0.0, 0.14), 0.04, 0.045), 0.06)       # lats
    d = smin(d, ell(p, SP(0.36, -0.062, 0.07), (0.07, 0.045, 0.055)), 0.05)              # chest
    d = smin(d, rc(p, SP(0.5, 0.055, 0.03), SP(0.455, 0.02, 0.15), 0.04, 0.036), 0.05)   # trapezius
    d = smin(d, ell(p, HIP + V(-0.018, -0.008, 0.05), (0.09, 0.092, 0.088)), 0.045)      # glutes
    return d

def neck(p):
    d = rc(p, SP(0.46, 0.03), HEAD + V(0, -0.02, 0.022), 0.06, 0.055, ((1, 0, 0), 0.98))
    return smin(d, rc(p, SP(0.5, -0.02, 0.03), HEAD + V(0.05, -0.05, 0.02), 0.017, 0.016), 0.03)

def leg(p):
    O = lambda t, off=0.0, side=0.0: on(HIP, KNEE, KP, t, off, side)
    d = rc(p, O(0.0), O(1.0), 0.088, 0.047)
    d = smin(d, rc(p, O(0.14, 0.03), O(0.72, 0.03), 0.063, 0.04), 0.04)                    # rectus femoris
    d = smin(d, rc(p, O(0.3, 0.012, 0.034), O(0.86, 0.016, 0.024), 0.05, 0.025), 0.03)     # vastus, one each side
    d = smin(d, rc(p, O(0.4, 0.012, -0.03), O(0.9, 0.018, -0.024), 0.046, 0.026), 0.028)
    d = smin(d, rc(p, O(0.12, -0.032), O(0.8, -0.018), 0.06, 0.032), 0.04)                 # hamstrings
    d = smin(d, ell(p, O(0.99, 0.015), (0.03, 0.038, 0.029)), 0.03)                         # kneecap
    S = lambda t, off=0.0, side=0.0: on(KNEE, ANKLE, KP, t, off, side)
    e = rc(p, S(0.0), S(1.0), 0.046, 0.0285)
    e = smin(e, rc(p, S(0.03, 0.012), S(0.8, 0.012), 0.031, 0.02), 0.02)                   # shin bone
    e = smin(e, rc(p, S(0.12, -0.024, 0.017), S(0.42, -0.022, 0.014), 0.04, 0.024), 0.028) # calf, two heads
    e = smin(e, rc(p, S(0.12, -0.022, -0.02), S(0.47, -0.018, -0.014), 0.039, 0.023), 0.026)
    e = smin(e, rc(p, S(0.5, -0.02), S(1.0, -0.024), 0.018, 0.013), 0.025)                 # achilles
    e = smin(e, ell(p, S(0.985, 0.0), (0.035, 0.02, 0.022)), 0.012)
    return smin(d, e, 0.022)

def arm(p):
    U = lambda t, off=0.0, side=0.0: on(SHOULDER, ELBOW, EP, t, off, side)
    d = rc(p, U(0.0), U(1.0), 0.05, 0.034)
    d = smin(d, rc(p, U(-0.02, 0.004), U(0.38, 0.004), 0.058, 0.04), 0.03)                 # deltoid
    d = smin(d, rc(p, U(0.3, -0.017), U(0.78, -0.012), 0.035, 0.027), 0.025)               # biceps
    d = smin(d, rc(p, U(0.22, 0.017), U(0.75, 0.013), 0.037, 0.026), 0.025)                # triceps
    W = lambda t, off=0.0, side=0.0: on(ELBOW, WRIST, EP, t, off, side)
    e = rc(p, W(0.0), W(1.0), 0.0305, 0.0225, ((1, 0, 0), 1.0))
    e = smin(e, rc(p, W(0.06, 0.004, 0.012), W(0.48, 0.0, 0.007), 0.0295, 0.023), 0.022)
    e = smin(e, rc(p, W(0.06, -0.006, -0.012), W(0.42, 0.0, -0.007), 0.0285, 0.022), 0.022)
    e = smin(e, rc(p, W(-0.02, 0.012), W(0.05, 0.01), 0.022, 0.024), 0.015)                # elbow
    return smin(d, e, 0.018)

def folds(p):
    """Cloth: the jersey bunches at the waist and in the armpit, and hangs off the chest a little."""
    q = p - V(0, 1.03, 0.215)
    s = q @ UP; h = q @ BACK
    w = np.exp(-((s - 0.09) / 0.055) ** 2) * np.clip(-h * 14 + 0.35, 0, 1)
    w = w * ss(0.85, 0.95, p[..., 1])          # the knees lie at the same height along the spine
    a = np.sin(s * 210 + np.abs(p[..., 0]) * 26 + h * 22) * 0.0019 * w
    w2 = np.exp(-((s - 0.4) / 0.06) ** 2) * np.exp(-((np.abs(p[..., 0]) - 0.13) / 0.045) ** 2)
    return a + np.sin(s * 120 - np.abs(p[..., 0]) * 190) * 0.0014 * w2

def body(p):
    q = half(p)
    d = smin(torso(q), arm(q), 0.045)
    d = smin(d, leg(q), 0.05)
    d = smin(d, neck(q), 0.03)
    return d + folds(p)

# ---------- head, in its own space: origin between the ears, face towards -Z ----------
EYE = (0.0315, 0.004, -0.0735)
def head(p):
    q = half(p)
    d = ell(q, (0, 0.036, 0.012), (0.076, 0.09, 0.097))
    d = smin(d, ell(q, (0, -0.02, -0.03), (0.061, 0.082, 0.06)), 0.03)
    d = smin(d, rc(q, (0.053, -0.045, 0.004), (0.02, -0.095, -0.066), 0.017, 0.016), 0.028)
    d = smin(d, ell(q, (0, -0.101, -0.0765), (0.022, 0.017, 0.017)), 0.018)
    d = smin(d, ell(q, (0.045, -0.024, -0.054), (0.023, 0.019, 0.022)), 0.026)
    d = smin(d, ell(q, (0.031, -0.052, -0.05), (0.02, 0.028, 0.023)), 0.024)
    d = smin(d, rc(q, (0.01, 0.021, -0.084), (0.047, 0.021, -0.064), 0.011, 0.009), 0.014)
    d = smax(d, -ell(q, (0.032, 0.0, -0.099), (0.021, 0.0135, 0.022)), 0.012)
    d = smin(d, rc(q, (0, 0.012, -0.0885), (0, -0.026, -0.109), 0.0065, 0.0095), 0.012)
    d = smin(d, ell(q, (0, -0.031, -0.1085), (0.0105, 0.0085, 0.0095)), 0.006)
    d = smin(d, ell(q, (0.0105, -0.034, -0.0965), (0.0055, 0.006, 0.0085)), 0.008)
    d = smax(d, -ell(q, (0.006, -0.0415, -0.1035), (0.0032, 0.003, 0.0045)), 0.003)
    d = smin(d, ell(q, (0, -0.062, -0.0765), (0.031, 0.022, 0.0165)), 0.012)
    d = smin(d, rc(q, (0.004, -0.0585, -0.0915), (0.0235, -0.063, -0.0795), 0.0046, 0.0022), 0.004)
    d = smin(d, rc(q, (0.0, -0.0705, -0.0905), (0.021, -0.067, -0.0805), 0.0056, 0.0026), 0.004)
    d = smax(d, -rc(q, (0.0, -0.0645, -0.0985), (0.025, -0.0648, -0.0835), 0.0016, 0.001), 0.003)
    d = smin(d, ell(q, EYE, (0.0122, 0.0122, 0.0122)), 0.0015)                           # eyeball
    lid = smax(ell(q, EYE, (0.0137, 0.0137, 0.0137)), -(q[..., 1] - EYE[1] - 0.0042 + (q[..., 0] - EYE[0]) ** 2 * 12), 0.001)
    d = smin(d, lid, 0.002)
    lid = smax(ell(q, EYE, (0.0134, 0.0134, 0.0134)), (q[..., 1] - EYE[1] + 0.0052 - (q[..., 0] - EYE[0]) ** 2 * 10), 0.001)
    d = smin(d, lid, 0.002)
    ear = ell(q, (0.078, 0.0, 0.016), (0.009, 0.031, 0.019))
    ear = smax(ear, -ell(q, (0.087, 0.003, 0.013), (0.0075, 0.021, 0.0115)), 0.004)
    d = smin(d, ear, 0.006)
    return smin(d, rc(q, (0, -0.05, 0.03), (0, -0.085, 0.052), 0.058, 0.056), 0.03)

# ---------- hair pieces, in head space ----------
def hair_long(p):
    """Tucked under the helmet, out at the neck."""
    q = half(p)
    d = ell(q, (0, 0.004, 0.026), (0.0845, 0.1, 0.09))
    d = smin(d, ell(q, (0.028, -0.082, 0.07), (0.046, 0.055, 0.024)), 0.035)
    d = smax(d, -(p[..., 2] - 0.02 - np.clip(-p[..., 1], 0, 1) * 0.25), 0.006)
    return d + np.sin(p[..., 0] * 420 + p[..., 1] * 40) * 0.0012

def hair_tail(p):
    pts = spline([(0, -0.005, 0.105), (0.004, -0.03, 0.135), (0.0, -0.09, 0.155), (-0.004, -0.16, 0.16), (0, -0.215, 0.152)], 14)
    r = [0.013, 0.012, 0.015, 0.018, 0.02, 0.021, 0.021, 0.02, 0.019, 0.018, 0.016, 0.013, 0.01, 0.006, 0.002]
    a = np.arctan2(p[..., 0], p[..., 2] - 0.15)
    return path(p, pts, r, 0.008) + np.sin(a * 9 + p[..., 1] * 60) * 0.001

def hair_short(p):
    q = half(p)
    d = ell(q, (0, 0.038, 0.0135), (0.0815, 0.0955, 0.1025))
    line = p[..., 1] - 0.07 + ss(-0.075, -0.02, p[..., 2]) * 0.052 + ss(-0.02, 0.06, p[..., 2]) * 0.07
    line = line - 0.05 * ss(0.064, 0.074, q[..., 0]) * ss(-0.03, -0.01, p[..., 2]) * ss(0.055, 0.035, p[..., 2])
    d = smax(d, -line, 0.012)
    d = smin(d, ell(q, (0.012, 0.108, -0.035), (0.045, 0.024, 0.05)), 0.02)
    return d + (np.sin(p[..., 0] * 300 + p[..., 1] * 90) + np.sin(p[..., 2] * 260 - p[..., 0] * 80)) * 0.0009

# ---------- hand on the brake hood, shoe ----------
def hand(p):
    w = WRIST
    d = rc(p, w + V(0, 0.002, 0.02), w + V(0.004, -0.004, -0.018), 0.024, 0.024, ((1, 0, 0), 0.8))
    d = smin(d, rc(p, w + V(0.006, 0.004, -0.015), w + V(0.021, 0.004, -0.06), 0.02, 0.0145, ((1, 0, 0), 0.72)), 0.012)
    d = smin(d, rc(p, w + V(0.004, -0.02, -0.012), w + V(0.021, -0.034, -0.052), 0.018, 0.0135, ((1, 0, 0), 0.72)), 0.014)
    for i in range(4):
        y = 0.008 - i * 0.0175
        k = w + V(0.021, y, -0.058 + i * 0.004)
        r = [0.0092, 0.0095, 0.0092, 0.008][i]
        m1 = k + V(0.006, -0.004, -0.027); m2 = m1 + V(-0.02, -0.005, -0.014); m3 = m2 + V(-0.019, -0.002, 0.007)
        d = smin(d, path(p, [k, m1, m2, m3], [r * 1.05, r, r * 0.94, r * 0.86], 0.003), 0.006)
    # Glove cuff: a little proud of the forearm where the glove ends, and into it further up
    d = smin(d, path(p, [w + FORE * 0.002, w + FORE * 0.03, w + FORE * 0.052], [0.0245, 0.0262, 0.019]), 0.012)
    t0 = w + V(-0.008, 0.012, -0.02); t1 = w + V(-0.022, 0.008, -0.05); t2 = w + V(-0.024, -0.008, -0.074)
    return smin(d, path(p, [t0, t1, t2], [0.0135, 0.0105, 0.0085], 0.004), 0.01)

def pedal(p):
    # Clipped to the sole, round the axle at the end of the crank
    c = BB + V(0.113, 0, 0)
    q = np.abs(p - c - V(0, 0.001, 0)) - V(0.021, 0.004, 0.027)
    d = np.linalg.norm(np.maximum(q, 0), axis=-1) + np.minimum(q.max(-1), 0) - 0.004
    return smin(d, rc(p, c + V(0, 0.006, -0.02), c + V(0, 0.01, 0.02), 0.013, 0.013, ((0, 1, 0), 0.8)), 0.004)

def shoe(p):
    a = ANKLE
    d = rc(p, a + V(0, -0.045, 0.034), a + V(0.002, -0.055, -0.07), 0.036, 0.037, ((0, 1, 0), 0.86))
    d = smin(d, rc(p, a + V(0.002, -0.055, -0.07), a + V(-0.002, -0.06, -0.135), 0.037, 0.026, ((0, 1, 0), 0.74)), 0.02)
    d = smin(d, rc(p, a + V(0, 0.004, 0.006), a + V(0, -0.03, -0.045), 0.0385, 0.034), 0.03)
    d = smin(d, rc(p, a + V(0, 0.0, 0.022), a + V(0, -0.045, 0.045), 0.03, 0.031), 0.02)
    d = smax(d, p[..., 1] - (a[1] + 0.018), 0.004)                                          # collar
    d = smax(d, -(p[..., 1] - (a[1] - 0.081 - (p[..., 2] - a[2]) * 0.06)), 0.004)             # flat sole
    d = smin(d, rc(p, a + V(0.03, -0.022, -0.052), a + V(0.036, -0.02, -0.053), 0.0075, 0.0075), 0.001)   # dial
    return np.minimum(d, pedal(p))

# ---------- bike ----------
BB = V(0, 0.275, 0.085); AXF = V(0, 0.34, -0.5); AXR = V(0, 0.34, 0.5)
HT_B = V(0, 0.705, -0.398); HT_T = V(0, 0.815, -0.36); ST_T = V(0, 0.752, 0.226)
X = (1, 0, 0)
def frame_paint(p):
    q = half(p)
    d = rc(q, BB + V(0, 0.012, -0.012), HT_B + V(0, -0.008, 0.03), 0.037, 0.034, (X, 0.62))
    d = smin(d, rc(q, BB, ST_T, 0.0285, 0.024, (X, 0.58)), 0.022)
    d = smin(d, rc(q, ST_T + V(0, -0.025, -0.004), HT_T + V(0, -0.022, 0.018), 0.0185, 0.023, (X, 0.86)), 0.02)
    d = smin(d, rc(q, HT_B, HT_T, 0.034, 0.029, (X, 0.72)), 0.018)
    d = smin(d, rc(q, BB + V(-0.03, 0, 0), BB + V(0.036, 0, 0), 0.033, 0.033), 0.016)
    d = smin(d, path(q, [BB + V(0.022, 0.0, 0.03), V(0.03, 0.283, 0.19), V(0.062, 0.336, 0.478)], [0.022, 0.0145, 0.0125], 0.01, (X, 0.72)), 0.014)
    d = smin(d, path(q, [V(0.006, 0.565, 0.178), V(0.034, 0.548, 0.235), V(0.0615, 0.352, 0.49)], [0.014, 0.0105, 0.009], 0.012), 0.012)
    d = smin(d, rc(q, V(0.062, 0.34, 0.49), V(0.062, 0.34, 0.506), 0.0165, 0.0165, (X, 0.55)), 0.01)
    # Fork: deep blades from a wide crown
    d = smin(d, path(q, [V(0.014, 0.698, -0.402), V(0.041, 0.655, -0.416), V(0.052, 0.5, -0.456), V(0.0555, 0.345, -0.497)], [0.028, 0.0255, 0.021, 0.013], 0.012, (X, 0.5)), 0.012)
    # Room for the tyres
    d = smax(d, -wheel_room(p, AXF), 0.004)
    return smax(d, -wheel_room(p, AXR), 0.004)

def wheel_room(p, c):
    q = p - c; r = np.hypot(q[..., 1], q[..., 2]) - 0.318
    return np.hypot(r, q[..., 0]) - 0.0245

def frame_black(p):
    q = half(p)
    d = rc(q, ST_T + V(0, -0.01, -0.003), V(0, 0.93, 0.279), 0.0205, 0.019, (X, 0.55))          # seat post
    d = np.minimum(d, rc(q, HT_T + V(0, 0.006, -0.002), V(0, 0.848, -0.35), 0.027, 0.024, (X, 0.8)))  # spacers
    d = np.minimum(d, smin(rc(q, V(0, 0.852, -0.352), V(0, 0.852, -0.468), 0.021, 0.0165, (X, 0.95)),
        path(q, [V(0, 0.852, -0.474), V(0.09, 0.854, -0.478), V(0.158, 0.853, -0.482)], [0.019, 0.019, 0.0155], 0.01, ((0, 1, 0), 0.52)), 0.016))
    # Clamp under the saddle, flat-mount calipers, computer mount
    d = np.minimum(d, rc(q, V(0, 0.934, 0.262), V(0, 0.934, 0.3), 0.013, 0.013))
    left = p * V(-1, 1, 1)
    d = np.minimum(d, rc(left, V(0.034, 0.385, 0.425), V(0.034, 0.35, 0.395), 0.0155, 0.013))
    d = np.minimum(d, rc(left, V(0.036, 0.415, -0.452), V(0.036, 0.445, -0.445), 0.0155, 0.014))
    d = np.minimum(d, rc(q, V(0, 0.86, -0.49), V(0, 0.872, -0.53), 0.006, 0.006))
    return d

DROP = spline([(0.15, 0.853, -0.482), (0.185, 0.852, -0.5), (0.196, 0.852, -0.548), (0.2, 0.822, -0.584), (0.203, 0.768, -0.572), (0.205, 0.734, -0.52), (0.206, 0.728, -0.455)], 20)
def tape(p):
    q = half(p)
    d = path(q, DROP, [0.0155] * 21, 0.004)
    t = np.sin((p[..., 2] * 0.55 + p[..., 1] * 0.45 + np.abs(p[..., 0]) * 0.8) * 420)
    return d + np.clip(t, 0.75, 1) * 0.0022
def hoods(p):
    q = half(p)
    d = rc(q, V(0.197, 0.858, -0.538), V(0.2, 0.876, -0.61), 0.0175, 0.0165, (X, 0.86))
    d = smin(d, rc(q, V(0.2, 0.876, -0.608), V(0.2, 0.905, -0.626), 0.0165, 0.0115, (X, 0.86)), 0.012)
    return d
def levers(p):
    q = half(p)
    return path(q, [V(0.2, 0.882, -0.634), V(0.201, 0.83, -0.638), V(0.204, 0.772, -0.616)], [0.0105, 0.0095, 0.007], 0.006, ((0.3, 0, 1), 0.5))

def saddle(p):
    q = half(p); c = V(0, 0.952, 0.0)
    d = path(q, [c + V(0, 0, 0.15), c + V(0, 0, 0.24), c + V(0.026, 0.002, 0.31), c + V(0.045, 0.005, 0.385)], [0.0165, 0.0195, 0.028, 0.026], 0.03, ((0, 1, 0), 0.5))
    d = smin(d, path(q, [c + V(0, 0.002, 0.29), c + V(0, 0.004, 0.385)], [0.03, 0.028], 0.02, ((0, 1, 0), 0.5)), 0.02)
    d = smax(d, -rc(p, c + V(0, 0.012, 0.215), c + V(0, 0.014, 0.33), 0.0075, 0.009, ((0, 1, 0), 0.7)), 0.006)
    return np.minimum(d, path(q, [V(0.008, 0.94, 0.17), V(0.022, 0.93, 0.24), V(0.022, 0.93, 0.31), V(0.03, 0.944, 0.37)], [0.0035] * 4, 0.003))

def cyl(p, a, y, t0, t1, r, rnd):
    q = p - a; t = q @ y; rad = np.linalg.norm(q - t[..., None] * y, axis=-1)
    dx = rad - (r - rnd); dy = np.abs(t - (t0 + t1) / 2) - ((t1 - t0) / 2 - rnd)
    return np.minimum(np.maximum(dx, dy), 0) + np.hypot(np.maximum(dx, 0), np.maximum(dy, 0)) - rnd

DT_Y, DT_N = V(0, 0.679, -0.734), V(0, 0.734, 0.679)
SEAT_Y, SEAT_N = V(0, 0.959, 0.283), V(0, 0.283, -0.959)
B1 = BB + DT_Y * 0.18 + DT_N * 0.071; B2 = BB + SEAT_Y * 0.2 + SEAT_N * 0.062
def bottles(p):
    d = None
    for a, y in ((B1, DT_Y), (B2, SEAT_Y)):
        e = smin(cyl(p, a, y, 0.0, 0.075, 0.0365, 0.006), cyl(p, a, y, 0.084, 0.142, 0.0365, 0.008), 0.004)
        e = np.minimum(e, cyl(p, a, y, 0.06, 0.1, 0.0338, 0.003))
        d = e if d is None else np.minimum(d, e)
    return d
def caps(p):
    d = None
    for a, y, n in ((B1, DT_Y, DT_N), (B2, SEAT_Y, SEAT_N)):
        e = smin(cyl(p, a, y, 0.143, 0.16, 0.034, 0.004), cyl(p, a, y, 0.156, 0.182, 0.0125, 0.003), 0.006)
        # Cage: a spine on the frame, a foot, and two arms round the bottle
        e = np.minimum(e, rc(p, a - n * 0.041 + y * 0.002, a - n * 0.041 + y * 0.12, 0.0055, 0.0055))
        e = np.minimum(e, rc(p, a - n * 0.04 - y * 0.004, a + n * 0.02 - y * 0.004, 0.005, 0.004))
        x = V(1, 0, 0)
        for sx in (-1, 1):
            e = np.minimum(e, path(p, [a - n * 0.038 + y * 0.03, a - n * 0.012 + x * sx * 0.0385 + y * 0.045, a + n * 0.022 + x * sx * 0.032 + y * 0.075, a + n * 0.036 + x * sx * 0.016 + y * 0.09], [0.0045] * 4, 0.002))
        d = e if d is None else np.minimum(d, e)
    return d

def helmet(p):
    """Head space, tilted like it is worn. A shell, hollow inside, with vents cut right through."""
    q = half(p); y, z = p[..., 1], p[..., 2]; ax = q[..., 0]
    d = ell(q, (0, 0.041, 0.016), (0.0955, 0.0985, 0.126))
    d = smin(d, ell(q, (0, 0.048, 0.088), (0.062, 0.058, 0.074)), 0.05)
    rim = -0.004 + np.clip(z, 0, 1) * 0.1 + np.clip(-z - 0.02, 0, 1) * 0.42
    d = smax(d, rim - y, 0.009)
    d = smax(d, -ell(q, (0, 0.024, 0.012), (0.0835, 0.1, 0.108)), 0.004)
    flat = np.stack([ax, z], -1)
    for a, b, r0, r1 in [((0, -0.078), (0, -0.018), 0.0085, 0.0105), ((0.0335, -0.074), (0.037, -0.008), 0.0085, 0.0105), ((0.064, -0.052), (0.068, 0.012), 0.0065, 0.0075),
                         ((0, 0.022), (0, 0.108), 0.0105, 0.0085), ((0.034, 0.03), (0.028, 0.112), 0.0105, 0.0075), ((0.0665, 0.05), (0.053, 0.108), 0.0075, 0.006)]:
        a, b = V(*a), V(*b); ab = b - a; t = np.clip(((flat - a) @ ab) / (ab @ ab), 0, 1)
        slot = np.linalg.norm(flat - a - t[..., None] * ab, axis=-1) - (r0 + (r1 - r0) * t)
        d = smax(d, -smax(slot, 0.05 - y, 0.004), 0.0045)
    return d

def straps(p):
    q = half(p)
    d = path(q, [(0.085, 0.012, -0.03), (0.079, -0.045, -0.018), (0.062, -0.088, -0.028), (0.026, -0.117, -0.05), (0, -0.121, -0.055)], [0.0046] * 5, 0.002)
    d = np.minimum(d, path(q, [(0.082, 0.01, 0.05), (0.079, -0.045, -0.016)], [0.0044] * 2))
    return d

def glasses_frame(p):
    q = half(p)
    d = path(q, [(0.0, 0.0215, -0.1115), (0.03, 0.0225, -0.106), (0.058, 0.02, -0.088), (0.078, 0.014, -0.055)], [0.0034, 0.0034, 0.0036, 0.0036], 0.002)
    return np.minimum(d, path(q, [(0.078, 0.014, -0.055), (0.0835, 0.013, 0.01), (0.083, 0.008, 0.03)], [0.0034, 0.0028, 0.0026], 0.002))

# ---------- meshing ----------
def field(fn, lo, hi, h):
    lo, hi = V(*lo), V(*hi); n = np.ceil((hi - lo) / h).astype(int) + 1
    ax = [lo[i] + h * np.arange(n[i], dtype=F) for i in range(3)]
    out = np.empty(n, F)
    step = 8
    for i in range(0, n[0], step):
        g = np.stack(np.meshgrid(ax[0][i:i + step], ax[1], ax[2], indexing='ij'), -1).astype(F)
        out[i:i + step] = fn(g)
    return out, lo

def mesh(fn, lo, hi, h, tris):
    f, o = field(fn, lo, hi, h)
    v, t, _, _ = marching_cubes(f, 0.0, spacing=(h, h, h))
    v = v.astype(F) + o
    # marching cubes winds towards rising values with this order; make sure it faces out
    out = []
    for target in tris:
        vv, tt = (v, t)
        if len(t) > target:
            vv, tt = fast_simplification.simplify(v, t.astype(np.int32), target_reduction=1 - target / len(t), agg=4)
        n = normals(fn, vv)
        fnorm = np.cross(vv[tt[:, 1]] - vv[tt[:, 0]], vv[tt[:, 2]] - vv[tt[:, 0]])
        flip = np.einsum('ij,ij->i', fnorm, n[tt].sum(1)) < 0
        tt = tt.copy(); tt[flip] = tt[flip][:, ::-1]
        out.append((vv.astype(F), n, tt))
    return out

def normals(fn, v, e=0.0012):
    g = np.stack([fn(v + V(e, 0, 0)) - fn(v - V(e, 0, 0)), fn(v + V(0, e, 0)) - fn(v - V(0, e, 0)), fn(v + V(0, 0, e)) - fn(v - V(0, 0, e))], -1)
    return (g / np.maximum(1e-9, np.linalg.norm(g, axis=-1, keepdims=True))).astype(F)

def occlusion(fn, v, n, reach=(0.012, 0.03, 0.06, 0.11)):
    o = np.zeros(len(v), F)
    for i, h in enumerate(reach):
        o += np.clip((h - fn(v + n * h)) / h, 0, 1) * [0.2, 0.3, 0.3, 0.3][i]
    return np.clip(1 - o, 0.12, 1)

BONES = ['hips', 'chest', 'neck', 'head', 'armR', 'armL', 'foreR', 'foreL', 'handR', 'handL', 'thighR', 'thighL', 'shinR', 'shinL', 'footR', 'footL']
B = {n: i for i, n in enumerate(BONES)}
ss = lambda a, b, x: (lambda t: t * t * (3 - 2 * t))(np.clip((x - a) / (b - a), 0, 1))

def bend(p, a, j, b, w):
    """0 before the joint, 1 after it, measured along the bisector of the two bones."""
    u = (j - a) / np.linalg.norm(j - a) + (b - j) / np.linalg.norm(b - j)
    return ss(-w, w, (p - j) @ (u / np.linalg.norm(u)))

def along(p, a, j, b):
    t1 = np.clip(((p - a) @ (j - a)) / ((j - a) @ (j - a)), 0, 1); t2 = np.clip(((p - j) @ (b - j)) / ((b - j) @ (b - j)), 0, 1.1)
    return t1 + t2

def skin_body(v):
    q = half(v); side = v[:, 0] >= 0
    dt, da, dl = torso(q), arm(q), leg(q)
    W = np.zeros((len(v), len(BONES)), F)
    la = ss(-0.03, 0.035, dt - da); ll = ss(-0.035, 0.04, np.minimum(dt, da) - dl)
    ll = np.where(q[:, 1] < 0.86, 1, ll)
    la = np.where(ll > 0.5, 0, la)
    q0 = q - V(0, 1.03, 0.215); s = q0 @ UP; h = q0 @ BACK
    trunk = 1 - np.maximum(la, ll)
    chest = ss(0.03, 0.27, s); nk = ss(0.475, 0.54, s) * (q[:, 0] < 0.09); 
    W[:, B['hips']] = trunk * (1 - chest); W[:, B['chest']] = trunk * chest * (1 - nk); W[:, B['neck']] = trunk * chest * nk
    fa = bend(q, SHOULDER, ELBOW, WRIST, 0.035); fl = bend(q, HIP, KNEE, ANKLE, 0.06)
    ft = ss(0.0, 0.03, (ANKLE[1] + 0.02) - q[:, 1])
    for name, w in [('arm', la * (1 - fa)), ('fore', la * fa), ('thigh', ll * (1 - fl)), ('shin', ll * fl * (1 - ft)), ('foot', ll * fl * ft)]:
        W[side, B[name + 'R']] = w[side]; W[~side, B[name + 'L']] = w[~side]
    # Rises over a few centimetres, so the seam of the sleeve is smooth on a coarse mesh
    ta = np.where(la > 0.002, along(q, SHOULDER, ELBOW, WRIST), 0) * ss(-0.028, 0.03, dt - da)
    tl = along(q, HIP, KNEE, ANKLE) * ss(0.2, 0.7, ll)
    spine = s - ll * 0.25
    return W, np.stack([ta, tl, spine], -1)

def pack(W):
    i = np.argsort(-W, 1)[:, :4]; w = np.take_along_axis(W, i, 1); w /= np.maximum(1e-6, w.sum(1, keepdims=True))
    return i.astype(np.uint8), w

def merge(parts):
    out = {}; base = 0; idx = []
    for m in parts:
        idx.append(m['index'] + base); base += len(m['pos'])
    for k in parts[0]:
        if k != 'index': out[k] = np.concatenate([m[k] for m in parts])
    out['index'] = np.concatenate(idx); return out

def rigid(m, bone, kind, ao_fn, region=(0, 0, 0)):
    v, n, t = m; W = np.zeros((len(v), len(BONES)), F); W[:, B[bone]] = 1; bi, bw = pack(W)
    return dict(pos=v, nor=n, bi=bi, bw=bw, reg=np.tile(np.array(region, F), (len(v), 1)), ao=occlusion(ao_fn, v, n), kind=np.full(len(v), kind, F), index=t)

def on_wrist(m, s):
    """The cuff follows the forearm and the hand stays on the bar."""
    out = rigid(m, 'hand' + s, 2, hand if s == 'R' else lambda p: hand(p * V(-1, 1, 1)))
    f = ss(-0.014, 0.016, (half(m[0]) - WRIST) @ FORE); W = np.zeros((len(f), len(BONES)), F)
    W[:, B['hand' + s]] = 1 - f; W[:, B['fore' + s]] = f; out['bi'], out['bw'] = pack(W); return out

def mirror(m):
    v, n, t = m; s = V(-1, 1, 1); return v * s, n * s, t[:, ::-1]

def shift(m, o): return m[0] + o, m[1], m[2]

LEVELS = ['near', 'mid', 'far']
FAST = '--fast' in sys.argv
def main():
    k = 1.6 if FAST else 1.0
    print('body'); bo = mesh(body, (-0.32, 0.36, -0.6), (0.32, 1.5, 0.4), 0.005 * k, [12000, 2900, 900])
    print('head'); he = mesh(head, (-0.1, -0.16, -0.13), (0.1, 0.14, 0.13), 0.0021 * k, [6000, 1200, 300])
    print('hand'); ha = mesh(hand, (0.14, 0.83, -0.66), (0.27, 1.0, -0.45), 0.002 * k, [1700, 620, 80])
    print('shoe'); sh = mesh(shoe, (0.04, 0.25, 0.0), (0.18, 0.41, 0.26), 0.0025 * k, [1300, 420, 100])
    every = lambda p: np.minimum(body(p), head(p - HEAD))
    out = {l: {} for l in LEVELS}
    for li, lv in enumerate(LEVELS):
        v, n, t = bo[li]; W, reg = skin_body(v); bi, bw = pack(W)
        ps = [dict(pos=v, nor=n, bi=bi, bw=bw, reg=reg, ao=occlusion(every, v, n), kind=np.zeros(len(v), F), index=t)]
        ps.append(rigid(shift(he[li], HEAD), 'head', 1, every))
        ps.append(on_wrist(ha[li], 'R')); ps.append(on_wrist(mirror(ha[li]), 'L'))
        ps.append(rigid(sh[li], 'footR', 3, shoe)); ps.append(rigid(mirror(sh[li]), 'footL', 3, lambda p: shoe(p * V(-1, 1, 1))))
        out[lv]['body'] = merge(ps)
    # Things worn on the head, and the bike: rigid, one tint class per part
    def simple(parts, ao_fn=None):
        r = [], [], []
        for li in range(3):
            ms = []
            for fn, lo, hi, h, tris, kind in parts:
                key = (fn.__name__, h)
                if key not in cache: print(fn.__name__); cache[key] = mesh(fn, lo, hi, h * k, tris)
                v, n, t = cache[key][li]; f = ao_fn or fn
                ms.append(dict(pos=v, nor=n, ao=occlusion(f, v, n, (0.006, 0.014, 0.03, 0.05)), kind=np.full(len(v), kind, F), index=t))
            r[li].append(merge(ms))
        return [x[0] for x in r]
    cache = {}
    hb = ((-0.12, -0.14, -0.14), (0.12, 0.17, 0.19))
    sets = {
        'helmet': [(helmet, *hb, 0.0021, [4600, 800, 200], 0), (straps, (-0.1, -0.135, -0.07), (0.1, 0.03, 0.07), 0.0022, [600, 200, 40], 1)],
        'glasses': [(glasses_frame, (-0.1, -0.01, -0.13), (0.1, 0.04, 0.05), 0.0013, [600, 160, 40], 0)],
        'hairShort': [(hair_short, *hb, 0.0025, [2400, 700, 160], 0)],
        'hairLong': [(hair_long, *hb, 0.0028, [2000, 600, 160], 0)],
        'hairTail': [(hair_tail, (-0.05, -0.24, 0.07), (0.05, 0.03, 0.2), 0.0025, [900, 300, 90], 0)],
        'bike': [
            (frame_paint, (-0.09, 0.22, -0.54), (0.09, 0.86, 0.54), 0.0032, [7500, 1800, 480], 0),
            (frame_black, (-0.18, 0.32, -0.55), (0.18, 0.96, 0.45), 0.0032, [2200, 700, 200], 1),
            (tape, (-0.24, 0.7, -0.62), (0.24, 0.89, -0.44), 0.0026, [2600, 420, 110], 2),
            (hoods, (-0.23, 0.83, -0.65), (0.23, 0.93, -0.51), 0.0026, [900, 300, 80], 3),
            (levers, (-0.23, 0.75, -0.66), (0.23, 0.9, -0.59), 0.0022, [500, 160, 50], 1),
            (saddle, (-0.09, 0.9, 0.12), (0.09, 0.99, 0.43), 0.0024, [1700, 500, 140], 3),
            (bottles, (-0.05, 0.36, -0.28), (0.05, 0.76, 0.2), 0.0024, [1500, 480, 140], 4),
            (caps, (-0.05, 0.36, -0.28), (0.05, 0.76, 0.2), 0.0022, [1700, 350, 90], 1),
        ],
    }
    bike_all = lambda p: np.minimum(np.minimum(frame_paint(p), frame_black(p)), np.minimum(saddle(p), bottles(p)))
    for name, parts in sets.items():
        for l, m in zip(LEVELS, simple(parts, bike_all if name == 'bike' else None)): out[l][name] = m

    blob = bytearray(); meta = {l: {} for l in LEVELS}
    def put(a):
        while len(blob) % 4: blob.append(0)
        o = len(blob); blob.extend(a.tobytes()); return o
    for lv in out:
        for name, m in out[lv].items():
            p = m['pos']; lo = p.min(0); size = float((p.max(0) - lo).max())
            # cache-friendly order: sort triangles by first vertex use
            d = {'n': len(p), 'lo': [round(float(x), 5) for x in lo], 'size': round(size, 5), 'tris': len(m['index'])}
            d['pos'] = put(np.round((p - lo) / size * 65535).astype(np.uint16))
            nn = np.concatenate([m['nor'], m['ao'][:, None] * 2 - 1], 1); d['nor'] = put(np.round(np.clip(nn, -1, 1) * 127).astype(np.int8))
            d['index'] = put(m['index'].astype(np.uint16)); assert len(p) < 65536
            d['kind'] = put(np.round(m['kind']).astype(np.uint8))
            if 'bi' in m:
                d['bi'] = put(m['bi'])
                w = np.round(m['bw'] * 255).astype(int); w[:, 0] += 255 - w.sum(1); d['bw'] = put(w.astype(np.uint8))
                d['reg'] = put(np.round(np.clip(m['reg'] / 2.5, -1, 1) * 32767).astype(np.int16))
            meta[lv][name] = d; print(lv, name, d['n'], d['tris'])
    r = lambda v: [round(float(x), 5) for x in v]
    rest = dict(hip=r(HIP), knee=r(KNEE), ankle=r(ANKLE), shoulder=r(SHOULDER), elbow=r(ELBOW), wrist=r(WRIST), neck=r(NECK), head=r(HEAD), lean=LEAN)
    dst = os.path.join(os.path.dirname(os.path.abspath(__file__)), '../../src/renderer/riderMeshes.ts')
    with open(dst, 'w') as f:
        f.write('// Made by tools/bake-rider/bake.py. Do not edit by hand.\n')
        f.write('export const RIDER_REST = %s as const;\n' % json.dumps(rest))
        f.write('export const RIDER_MESHES = %s;\n' % json.dumps(meta, separators=(',', ':')))
    with open(os.path.join(os.path.dirname(dst), '../../public/assets/models/rider.bin'), 'wb') as f: f.write(bytes(blob))
    print(len(blob) // 1024, 'KB')
if __name__ == '__main__': main()
