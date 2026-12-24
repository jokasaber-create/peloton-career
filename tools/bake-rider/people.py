"""Sculpts the spectators with the toolbox from bake.py. Writes public/assets/models/people.bin and src/renderer/peopleMeshes.ts.

    python3 tools/bake-rider/people.py

A person stands at the origin and faces +Z. Every pose is its own mesh; the game moves arms and heads on the GPU.
"""
import json, os
import numpy as np
from bake import V, F, rc, ell, path, smin, smax, half, joint, mesh, occlusion, ss

SH, HP, UPPER, LOWER = 0.178, 0.088, 0.285, 0.255
SKIN, SHIRT, LEGS, SHOES, HAIR, DARK, CAP = range(7)

# hands (right, left), where the elbows point, lean forward, hair
POSES = {
    'cheer': dict(r=(0.44, 1.93, 0.08), l=(-0.4, 1.97, 0.05), er=(1, -0.2, 0.1), el=(-1, -0.2, 0.1), hair='short'),
    'fist': dict(r=(0.27, 1.98, 0.16), l=(-0.27, 1.2, 0.3), er=(1, 0, 0.4), el=(-1, -0.5, -0.6), lean=0.04, hair='cap'),
    'clap': dict(r=(0.035, 1.33, 0.36), l=(-0.035, 1.36, 0.37), er=(1, -0.7, -0.2), el=(-1, -0.7, -0.2), lean=0.03, hair='long'),
    'shout': dict(r=(0.085, 1.57, 0.27), l=(-0.085, 1.57, 0.27), er=(1, -0.6, 0.1), el=(-1, -0.6, 0.1), lean=0.1, hair='cap'),
    'phone': dict(r=(0.075, 1.6, 0.42), l=(-0.075, 1.59, 0.42), er=(1, -0.8, 0), el=(-1, -0.8, 0), hair='long', prop='phone'),
    'watch': dict(r=(0.11, 1.1, 0.25), l=(-0.07, 1.15, 0.27), er=(1, -0.5, -0.4), el=(-1, -0.5, -0.4), hair='short'),
    'pole': dict(r=(0.24, 1.62, 0.26), l=(0.2, 1.22, 0.28), er=(1, -0.6, 0), el=(-1, -0.6, 0.3), hair='short'),
    'sign': dict(r=(0.3, 1.86, 0.2), l=(-0.3, 1.86, 0.2), er=(1, -0.3, 0.2), el=(-1, -0.3, 0.2), hair='long'),
    'bell': dict(r=(0.3, 1.62, 0.36), l=(-0.24, 1.12, 0.2), er=(1, -0.6, 0), el=(-1, -0.4, -0.7), lean=0.05, hair='cap', prop='bell'),
}

def person(name, po):
    lean = po.get('lean', 0.0)
    fwd = lambda y: V(0, 0, max(0, y - 0.92) * lean * 1.6)
    chest = lambda x, y, z: V(x, y, z) + fwd(y)
    sr, sl = chest(SH, 1.42, -0.005), chest(-SH, 1.42, -0.005)
    hr, hl = V(*po['r']) + fwd(1.4), V(*po['l']) + fwd(1.4)
    limbs = [(s, joint(s, h, UPPER, LOWER, e), h) for s, h, e in ((sr, hr, po['er']), (sl, hl, po['el']))]
    # A joint that could not reach keeps the hand on the arm
    limbs = [(s, e, e + (h - e) / np.linalg.norm(h - e) * LOWER) for s, e, h in limbs]
    HD = chest(0, 1.615, 0.02)
    X = (1, 0, 0)

    def arms(p):
        d = None
        for s, e, h in limbs:
            a = path(p, [s, e, h], [0.05, 0.04, 0.028], 0.012)
            dirn = (h - e) / np.linalg.norm(h - e)
            a = smin(a, rc(p, h + dirn * 0.015, h + dirn * 0.075, 0.032, 0.026, (X, 0.75)), 0.02)
            d = a if d is None else np.minimum(d, a)
        return d
    def shirt(p):
        d = rc(p, (0, 0.93, 0), chest(0, 1.16, 0.004), 0.118, 0.112, (X, 1.32))
        d = smin(d, rc(p, chest(0, 1.16, 0.004), chest(0, 1.36, 0.0), 0.112, 0.113, (X, 1.42)), 0.05)
        d = smin(d, rc(p, chest(0.05, 1.445, -0.012), chest(0.15, 1.425, -0.005), 0.052, 0.055), 0.05)
        d = smin(d, rc(p, chest(-0.05, 1.445, -0.012), chest(-0.15, 1.425, -0.005), 0.052, 0.055), 0.05)
        for s, e, h in limbs: d = smin(d, rc(p, s, s + (e - s) * 0.62, 0.064, 0.063), 0.035)
        d = smax(d, 0.865 - p[..., 1], 0.012)
        d = smax(d, -ell(p, chest(0, 1.53, 0.012), (0.075, 0.055, 0.07)), 0.01)
        return d + np.sin(p[..., 1] * 46 + p[..., 0] * 17) * 0.0022 * ss(1.3, 0.95, p[..., 1])
    def legs(p):
        q = half(p)
        d = rc(q, (0, 0.92, -0.004), (0, 0.98, 0), 0.115, 0.112, (X, 1.28))
        leg = path(q, [(HP, 0.9, 0), (0.105, 0.48, 0.02), (0.12, 0.09, -0.01)], [0.093, 0.062, 0.049], 0.02)
        return smax(smin(d, leg, 0.04), 0.075 - p[..., 1], 0.006)
    def shoes(p):
        q = half(p)
        d = rc(q, (0.12, 0.052, -0.045), (0.142, 0.045, 0.125), 0.048, 0.04)
        return smax(d, -p[..., 1], 0.006)
    def head(p):
        q = half(p - HD)
        d = ell(q, (0, 0.03, -0.004), (0.077, 0.095, 0.093))
        d = smin(d, ell(q, (0, -0.045, 0.03), (0.055, 0.065, 0.055)), 0.035)
        d = smin(d, rc(q, (0, 0.0, 0.085), (0, -0.026, 0.104), 0.009, 0.012), 0.014)
        d = smin(d, ell(q, (0.079, -0.004, -0.006), (0.012, 0.028, 0.018)), 0.008)
        return smin(d, rc(p, HD + V(0, -0.04, -0.012), chest(0, 1.42, -0.01), 0.05, 0.056), 0.025)
    def hair(p):
        r = p - HD; q = half(r)
        d = ell(q, (0, 0.036, -0.012), (0.085, 0.098, 0.098))
        d = smax(d, -(r[..., 1] - 0.05 - ss(0.0, 0.07, r[..., 2]) * 0.03 + ss(0.03, -0.05, r[..., 2]) * 0.12), 0.01)
        if po['hair'] == 'long': d = smin(d, ell(q, (0.02, -0.09, -0.055), (0.075, 0.12, 0.04)), 0.03)
        return d
    def cap(p):
        r = p - HD; q = half(r)
        d = smax(ell(q, (0, 0.04, -0.008), (0.091, 0.1, 0.103)), 0.055 - r[..., 1], 0.006)
        brim = smax(ell(q, (0, 0.056, 0.115), (0.07, 0.012, 0.075)), 0.0, 0.001) if False else ell(q, (0, 0.058, 0.115), (0.068, 0.009, 0.07))
        return smin(d, brim, 0.008)
    def phone(p):
        c = (limbs[0][2] + limbs[1][2]) / 2 + V(0, 0.05, 0.05); q = np.abs(p - c) - V(0.078, 0.038, 0.004)
        return np.linalg.norm(np.maximum(q, 0), axis=-1) + np.minimum(q.max(-1), 0) - 0.004
    def bell(p):
        c = limbs[0][2] + V(0, 0.0, 0.09)
        return smax(rc(p, c + V(0, 0.02, 0), c + V(0, -0.09, 0), 0.03, 0.058, (X, 1.2)), (c[1] - 0.09) - p[..., 1], 0.004)

    box = ((-0.6, -0.01, -0.26), (0.6, 2.12, 0.6))
    lo, hi = np.array(box[0]), np.array(box[1])
    parts = [(shirt, SHIRT, [420, 90], 0.011), (legs, LEGS, [230, 56], 0.012), (shoes, SHOES, [110, 20], 0.009),
             (head, SKIN, [330, 46], 0.0075), (arms, SKIN, [330, 52], 0.009), (hair, HAIR, [190, 34], 0.009)]
    if po['hair'] == 'cap': parts.append((cap, CAP, [170, 26], 0.0075))
    if po.get('prop') == 'phone': parts.append((phone, DARK, [24, 12], 0.004))
    if po.get('prop') == 'bell': parts.append((bell, DARK, [60, 16], 0.008))
    every = lambda p: np.minimum(np.minimum(shirt(p), legs(p)), np.minimum(head(p), arms(p)))
    out = []
    baked = []
    for fn, kind, tris, h in parts:
        l, u = lo.copy(), hi.copy()
        if fn in (head, hair, cap): l, u = HD - V(0.16, 0.26, 0.17), HD + V(0.16, 0.18, 0.24)
        if fn in (legs, shoes): u = np.array((0.3, 1.13, 0.26))
        if fn in (legs, shoes): l = np.array((-0.3, -0.01, -0.26))
        if fn is phone: c = (limbs[0][2] + limbs[1][2]) / 2 + V(0, 0.05, 0.05); l, u = c - 0.1, c + 0.1
        baked.append((mesh(fn, tuple(l), tuple(u), h, tris), kind, fn))
    for li in range(2):
        P, N, K, A, O, I, base = [], [], [], [], [], [], 0
        for m, kind, fn in baked:
            v, n, t = m[li]
            arm = np.zeros(len(v), F); best = np.full(len(v), 9.0)
            if fn in (arms, shirt, phone, bell):
                for side, (s, e, h) in zip((1, -1), limbs):
                    a = np.clip(((v - s) @ (e - s)) / (UPPER ** 2), 0, 1); b = np.clip(((v - e) @ (h - e)) / (LOWER ** 2), 0, 1)
                    pt = np.where((b > 0)[:, None], e + (h - e) * b[:, None], s + (e - s) * a[:, None])
                    near = np.linalg.norm(v - pt, axis=1)
                    # The arms mesh is nothing but arms, fingertips included: every point follows the arm it is closest to
                    if fn is arms: near = near < best; best = np.where(near, np.linalg.norm(v - pt, axis=1), best)
                    else: near = near < 0.1
                    if fn in (phone, bell): near = np.full(len(v), side == 1); a = b = np.ones(len(v))
                    w = np.where(near, (a * UPPER + b * LOWER) / (UPPER + LOWER), 0) * side
                    arm = np.where(near, w, arm) if fn is arms else np.where(np.abs(w) > np.abs(arm), w, arm)
            P.append(v); N.append(n); K.append(np.full(len(v), kind, np.uint8)); A.append(arm)
            O.append(occlusion(every, v, n, (0.015, 0.04, 0.08, 0.14))); I.append(t + base); base += len(v)
        out.append([np.concatenate(x) for x in (P, N, K, A, O, I)])
    return out, [round(float(x), 4) for x in limbs[0][2]]

blob = bytearray(); meta = {'near': {}, 'far': {}}; hands = {}
def put(a):
    while len(blob) % 4: blob.append(0)
    o = len(blob); blob.extend(a.tobytes()); return o
for name, po in POSES.items():
    levels, hands[name] = person(name, po)
    for lv, (p, n, k, a, o, i) in zip(('near', 'far'), levels):
        lo = p.min(0); size = float((p.max(0) - lo).max())
        meta[lv][name] = dict(n=len(p), lo=[round(float(x), 5) for x in lo], size=round(size, 5), tris=len(i),
            pos=put(np.round((p - lo) / size * 65535).astype(np.uint16)),
            nor=put(np.round(np.clip(np.concatenate([n, o[:, None] * 2 - 1], 1), -1, 1) * 127).astype(np.int8)),
            index=put(i.astype(np.uint16)), kind=put(k), arm=put(np.round(a * 127).astype(np.int8)))
    print(name, meta['near'][name]['tris'], meta['far'][name]['tris'])
root = os.path.join(os.path.dirname(os.path.abspath(__file__)), '../..')
open(os.path.join(root, 'public/assets/models/people.bin'), 'wb').write(bytes(blob))
with open(os.path.join(root, 'src/renderer/peopleMeshes.ts'), 'w') as f:
    f.write('// Made by tools/bake-rider/people.py. Do not edit by hand.\n')
    f.write('export const PEOPLE_MESHES = %s;\n' % json.dumps(meta, separators=(',', ':')))
    f.write('/** Where the right hand of each pose is, for whatever it holds. */\nexport const RIGHT_HAND = %s as const;\n' % json.dumps(hands))
print(len(blob) // 1024, 'KB')
