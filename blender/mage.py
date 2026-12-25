"""Builds the traveller who walks the road: one skinned mesh on an armature.

    blender -b --factory-startup -P blender/mage.py

Writes models/mage.blend and, meshopt compressed, src/assets/road/mage.glb for
src/world/mage.ts. Shapes are written in the game's axes: metres, y up, he
faces -z and his right hand is +x.
"""

import math
import os
import subprocess
import tempfile

import bpy
import numpy as np

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, "src/assets/road/mage.glb")
BLEND = os.path.join(ROOT, "models/mage.blend")

# name and viewport colour; mage.ts lists the same materials in the same order
MATERIALS = dict(
    cloak="3f66c8", lining="26397a", hair="ffffff", skin="ffe8d4", eye="1f49c4", shirt="e9eef8", trousers="2b2f42", boot="33303c",
    silver="c3cde0", scarf="232a44", iron="3a4058", glow="bfe4ff", ash="8a6a50", spark="ffffff",
)
MATS = list(MATERIALS)


def v(*a):
    return np.array(a, float)


def side(d, x, y, z):
    return v(d * x, y, z)


JOINTS = {
    "hips": v(0, 0.70, 0),
    "chest": v(0, 0.86, 0),
    "head": v(0, 1.11, 0),
    "scarf1": v(0, 1.165, 0.085),
    "scarf2": v(0, 1.05, 0.165),
    "scarf3": v(0, 0.92, 0.215),
    "cape": v(0, 1.08, 0.02),
    "lap": v(0, 0.72, 0),
    "staff": v(0.215, 0.62, 0),
    "lamp": v(-0.215, 0.633, 0),
    "spark": v(0, 0, 0),
}
for s, d in (("L", -1), ("R", 1)):
    JOINTS[f"thigh{s}"] = side(d, 0.07, 0.66, 0)
    JOINTS[f"shin{s}"] = side(d, 0.073, 0.37, -0.004)
    JOINTS[f"foot{s}"] = side(d, 0.076, 0.09, 0)
    JOINTS[f"upper{s}"] = side(d, 0.125, 1.045, 0)
    JOINTS[f"fore{s}"] = side(d, 0.175, 0.855, 0.012)
    JOINTS[f"wrist{s}"] = side(d, 0.208, 0.665, 0)

# bone: (parent, its tail in Blender: another bone's head or a point), parents first
BONES = {
    "hips": (None, "chest"),
    "chest": ("hips", "head"),
    "head": ("chest", v(0, 1.45, 0)),
    "scarf1": ("chest", "scarf2"),
    "scarf2": ("scarf1", "scarf3"),
    "scarf3": ("scarf2", v(0, 0.78, 0.235)),
    "cape": ("chest", v(0, 0.55, 0.2)),
    "lap": ("hips", v(0, 0.56, -0.1)),
}
for s, d in (("L", -1), ("R", 1)):
    BONES[f"thigh{s}"] = ("hips", f"shin{s}")
    BONES[f"shin{s}"] = (f"thigh{s}", f"foot{s}")
    BONES[f"foot{s}"] = (f"shin{s}", JOINTS[f"foot{s}"] + v(0, -0.05, -0.1))
    BONES[f"upper{s}"] = ("chest", f"fore{s}")
    BONES[f"fore{s}"] = (f"upper{s}", f"wrist{s}")
    BONES[f"wrist{s}"] = (f"fore{s}", JOINTS[f"wrist{s}"] + v(d * 0.012, -0.07, 0))
BONES["staff"] = (None, v(0.215, 1.35, 0))
BONES["lamp"] = (None, v(-0.215, 0.45, 0))
BONES["spark"] = (None, v(0, 0.1, 0))

PARTS = []


def part(name, P, F, mat, weight, ink=True, smooth=None, under=None, hull=None):
    """
    A piece of him: points, triangles, a material and a weight: a bone's name, or
    (bone, bone, share of the first), or a function of the point giving that.
    `smooth` overrides the shading normals, `hull` the outline's. `under`(p) is
    how far p lies into the shadow of what overlaps it, shaded past a half.
    """
    P, F = np.asarray(P, float), np.asarray(F, int)
    mats = np.full(len(P), MATS.index(mat)) if isinstance(mat, str) else np.asarray(mat)
    if isinstance(weight, str):
        weight = (weight, weight, 1.0)
    W = [weight(p) if callable(weight) else weight for p in P]
    U = [min(max(under(p), 0), 1) if under else 0 for p in P]
    PARTS.append(dict(name=name, P=P, F=F, mat=mats, W=W, U=U, smooth=smooth, hull=hull, ink=ink))


def outward(P, F):
    """Flips a closed piece whose triangles face in."""
    a, b, c = P[F[:, 0]], P[F[:, 1]], P[F[:, 2]]
    vol = np.einsum("ij,ij->i", a - P.mean(0), np.cross(b - a, c - a)).sum()
    return F if vol > 0 else F[:, ::-1]


def grid(rows, cols, wrap=True):
    out = []
    for i in range(rows - 1):
        for j in range(cols if wrap else cols - 1):
            a, b = i * cols + j, i * cols + (j + 1) % cols
            c, d = a + cols, b + cols
            out += [(a, b, d), (a, d, c)]
    return np.array(out)


def spline(pts, n):
    """n points along a Catmull-Rom curve through pts."""
    pts = [np.asarray(p, float) for p in pts]
    P = [2 * pts[0] - pts[1]] + pts + [2 * pts[-1] - pts[-2]]
    out = []
    for i in range(n):
        u = i / (n - 1) * (len(P) - 3)
        k = min(int(u), len(P) - 4)
        t = u - k
        p0, p1, p2, p3 = P[k : k + 4]
        out.append(0.5 * (2 * p1 + (p2 - p0) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t * t + (3 * p1 - p0 - 3 * p2 + p3) * t**3))
    return np.array(out)


def along(vals, n):
    x = np.linspace(0, 1, n)
    return np.interp(x, np.linspace(0, 1, len(vals)), vals)


def sweep(name, pts, wide, mat, weight, thick=None, seg=8, n=None, face=(0, 0, 1), ink=True, under=None, hull=None):
    """A tube along a curve: half-widths `wide` across and `thick` toward `face`."""
    n = n or len(pts) * 3
    n = max(3, round(n * 0.72))
    seg = seg - 2 if seg > 7 else seg
    C = spline(pts, n)
    A = along(wide, n)
    T = along(thick or wide, n)
    face = v(*face)
    P = []
    for i, c in enumerate(C):
        t = C[min(i + 1, n - 1)] - C[max(i - 1, 0)]
        t /= np.linalg.norm(t)
        f = face - t * face.dot(t)
        if np.linalg.norm(f) < 1e-3:
            f = v(1, 0, 0) - t * t[0]
        f /= np.linalg.norm(f)
        s = np.cross(t, f)
        for j in range(seg):
            a = 2 * math.pi * j / seg
            P.append(c + s * math.cos(a) * max(A[i], 4e-4) + f * math.sin(a) * max(T[i], 4e-4))
    F = list(grid(n, seg))
    for end, flip in ((0, False), (n - 1, True)):
        m = len(P)
        P.append(C[end])
        for j in range(seg):
            a, b = end * seg + j, end * seg + (j + 1) % seg
            F.append((m, a, b) if flip else (m, b, a))
    P = np.array(P)
    part(name, P, outward(P, np.array(F)), mat, weight, ink, under=under, hull=hull)


def ball(name, c, r, mat, weight, seg=12, rings=8, ink=True, warp=None, keep=None, under=None):
    c, r = v(*c), v(*(r if isinstance(r, (tuple, list)) else (r, r, r)))
    P = []
    for i in range(rings + 1):
        th = math.pi * i / rings
        for j in range(seg):
            ph = 2 * math.pi * j / seg
            u = v(math.sin(th) * math.sin(ph), math.cos(th), math.sin(th) * math.cos(ph))
            p = c + u * r
            P.append(warp(p, u) if warp else p)
    P = np.array(P)
    F = outward(P, grid(rings + 1, seg))
    if keep:
        F = np.array([f for f in F if keep(P[f].mean(0))])
    part(name, P, F, mat, weight, ink, under=under)


def lathe(name, rings, weight, seg=24, arc=(0, 2 * math.pi), depth=0.82, ripple=None, ink=True, under=None, calm=False):
    """
    A surface of revolution about the y axis; its inside shows as lining. `rings`
    are (y, radius, material) from top to bottom; a repeated y starts a new
    colour. Angles run from the back (+z) toward his right. `calm` shades it as
    the plain surface, without its ripples.
    """
    closed = abs(arc[1] - arc[0] - 2 * math.pi) < 1e-6
    cols = seg if closed else seg + 1
    angles = [arc[0] + (arc[1] - arc[0]) * j / seg for j in range(cols)]
    P, mats, N = [], [], []
    for i, (y, r, m) in enumerate(rings):
        up = next((q for q in rings[i - 1 :: -1] if q[0] != y), (y, r)) if i else (y, r)
        down = next((q for q in rings[i + 1 :] if q[0] != y), (y, r))
        dy, dr = down[0] - up[0], down[1] - up[1]
        for th in angles:
            n = v(-dy * depth * math.sin(th), depth * dr, -dy * math.cos(th))
            N.append(n / np.linalg.norm(n))
            k, drop = ripple(th, y) if ripple else (1, 0)
            P.append(v(math.sin(th) * r * k, y + drop, math.cos(th) * r * k * depth))
            mats.append(MATS.index(m))
    P = np.array(P)
    F = grid(len(rings), cols, closed)
    # counterclockwise from outside
    a, b, c = P[F[:, 0]], P[F[:, 1]], P[F[:, 2]]
    if np.einsum("ij,ij->i", a * v(1, 0, 1), np.cross(b - a, c - a)).sum() < 0:
        F = F[:, ::-1]
    part(name, P, F, mats, weight, ink, smooth=np.array(N) if calm else None, under=under)


def smooth01(a, b, x):
    t = min(max((x - a) / (b - a), 0), 1)
    return t * t * (3 - 2 * t)


def chain(*stops):
    """Weights by height: bones hand over between the given (y, bone) stops."""

    def w(p):
        y = p[1]
        if y >= stops[0][0]:
            return (stops[0][1], stops[0][1], 1.0)
        for (y0, a), (y1, b) in zip(stops, stops[1:]):
            if y >= y1:
                return (a, b, 1 - smooth01(y0, y1, y))
        return (stops[-1][1], stops[-1][1], 1.0)

    return w


# ---------------------------------------------------------------- body


def body():
    """Legs, arms and the shirt."""
    torso = chain((0.93, "chest"), (0.80, "hips"))
    lathe("torso", [(1.13, 0.05, "shirt"), (1.09, 0.052, "shirt"), (1.05, 0.108, "shirt"), (0.90, 0.1, "shirt"), (0.82, 0.096, "shirt"), (0.82, 0.102, "silver"), (0.785, 0.102, "silver"), (0.785, 0.1, "shirt"), (0.62, 0.09, "shirt")], torso, seg=12, depth=0.78)

    for d, s in ((-1, "L"), (1, "R")):
        sh, el, wr = JOINTS[f"upper{s}"], JOINTS[f"fore{s}"], JOINTS[f"wrist{s}"]
        arm = chain((0.89, f"upper{s}"), (0.82, f"fore{s}"))
        sweep(f"arm{s}", [sh + side(d, -0.02, 0.012, 0), sh.copy(), el.copy(), wr + (el - wr) * 0.1], [0.03, 0.044, 0.038, 0.046], "shirt", arm, seg=10, n=13)
        ball(f"hand{s}", wr + side(d, 0.007, -0.032, 0), (0.028, 0.038, 0.032), "skin", f"wrist{s}", seg=10, rings=7)

        hip, knee, ank = JOINTS[f"thigh{s}"], JOINTS[f"shin{s}"], JOINTS[f"foot{s}"]
        leg = chain((0.41, f"thigh{s}"), (0.33, f"shin{s}"))
        sweep(f"leg{s}", [hip + v(0, 0.03, 0), (hip + knee) / 2, knee.copy(), (knee + ank) / 2, ank.copy()], [0.06, 0.055, 0.046, 0.044, 0.03], "trousers", leg, seg=10, n=15)
        x = ank[0]
        sweep(f"shaft{s}", [(x, 0.29, -0.002), (x, 0.17, 0.0), (x, 0.085, 0.0)], [0.056, 0.047, 0.047], "boot", f"shin{s}", seg=10, n=6)

        def welt(p):
            return (p - v(x, 0.045, -0.03)) / v(0.052, 0.05, 0.09) ** 2

        sweep(f"foot{s}", [(x, 0.06, 0.05), (x, 0.055, 0.01), (x, 0.045, -0.06), (x, 0.034, -0.11)], [0.038, 0.052, 0.05, 0.024], "boot", f"foot{s}", thick=[0.046, 0.056, 0.044, 0.028], seg=10, n=9, face=(0, 1, 0), hull=welt)


# ---------------------------------------------------------------- clothes

CLOAK = [(1.135, 0.064), (1.10, 0.128), (1.055, 0.176), (0.99, 0.194), (0.88, 0.21), (0.74, 0.232), (0.60, 0.256), (0.475, 0.28), (0.445, 0.285)]
DEPTH = 0.86
OPEN = 0.56


def cloak_weight(p):
    return ("cape", "chest", smooth01(1.07, 0.84, p[1]))


def cloak_shape(th, y):
    """Folds that open toward the hem, which is cut away over the arms."""
    low = smooth01(0.95, 0.5, y)
    arms = math.exp(-(((abs(th) - 1.75) / 0.75) ** 2))
    return 1 + 0.075 * low * math.cos(th * 6 + 0.4), 0.3 * arms * smooth01(1.0, 0.45, y)


def clothes():
    """A long cloak, its hem edged in silver."""

    def folds(p):
        """Painted wedges of shade in the folds, wider toward the hem."""
        th = math.atan2(p[0], p[2] / DEPTH)
        wedge = max(0, -math.cos(th * 6 + 0.4)) * smooth01(0.9, 0.5, p[1])
        return wedge * 0.8 if abs(th) < 1.3 else 0

    arc = (-math.pi + OPEN, math.pi - OPEN)
    hem = CLOAK[-2]
    rings = [(y, r, "cloak") for y, r in CLOAK[:-1]] + [(*hem, "silver"), (*CLOAK[-1], "silver")]
    lathe("cloak", rings, cloak_weight, seg=44, arc=arc, depth=DEPTH, ripple=cloak_shape, under=folds, calm=True)
    for d in (-1, 1):
        ball(f"clasp{d}", (d * 0.07, 1.105, -0.085), 0.015, "silver", "chest", seg=8, rings=6)
    sweep("cord", [(-0.07, 1.105, -0.088), (0, 1.09, -0.105), (0.07, 1.105, -0.088)], [0.006] * 3, "silver", "chest", seg=6, n=6)


HEAD = v(0, 1.262, -0.005)
SKULL = v(0.096, 0.116, 0.102)


def on_head(a, b, r=1.0):
    """A point on the head: `a` down from the crown, `b` round from the back toward his right."""
    return HEAD + SKULL * v(math.sin(a) * math.sin(b), math.cos(a), math.sin(a) * math.cos(b)) * r


def head():
    def jaw(p, u):
        low = max(0, -u[1]) ** 1.4
        return v(p[0] * (1 - 0.42 * low), p[1], p[2] - 0.012 * low)

    sweep("neck", [(0, 1.09, 0), (0, 1.19, 0.004)], [0.042, 0.04], "skin", "head", seg=10, n=4)
    ball("face", HEAD, tuple(SKULL), "skin", "head", seg=20, rings=14, warp=jaw)
    for d in (-1, 1):
        ball(f"ear{d}", (d * 0.094, 1.25, 0.004), (0.012, 0.024, 0.017), "skin", "head", seg=8, rings=6)
        eye = on_head(1.66, math.pi - d * 0.42, 1.0)
        ball(f"eye{d}", eye, (0.013, 0.015, 0.006), "eye", "head", seg=10, rings=6, ink=False)
        sweep(f"lid{d}", [eye + v(-0.018, 0.013 , -0.002), eye + v(0, 0.018, -0.005), eye + v(0.018, 0.013, -0.002)], [0.003, 0.0045, 0.003], "scarf", "head", seg=6, n=6, ink=False)


def hair():
    """Short, messy locks from the crown and a loose fringe."""
    dice = np.random.default_rng(7)

    def cap(p):
        return p[1] > 1.33 or (p[2] > 0.0 and p[1] > 1.2)

    ball("cap", HEAD, tuple(SKULL * 1.09), "hair", "head", seg=20, rings=14, keep=cap)

    def lock(b, a0, a1, wide, twist, flick):
        mid = (a0 + a1) / 2
        pts = [on_head(a0, b, 1.02), on_head(mid, b + twist * 0.5, 1.17), on_head(a1, b + twist, 1.17), on_head(a1 + 0.3, b + twist * 1.4, 1.17 + flick)]
        sweep(f"lock{len(PARTS)}", pts, [wide * 0.6, wide, wide * 0.75, 0.002], "hair", "head", thick=[0.012, 0.022, 0.016, 0.002], seg=6, n=10, face=tuple(on_head(mid, b) - HEAD))

    def ring(count, reach, a0, a1, wide, flick):
        for k in range(count):
            b = -reach + 2 * reach * k / (count - 1)
            lean = 0.22 * (1 if b > 0 else -1)
            r = dice.uniform(-1, 1, 4)
            lock(b + r[0] * 0.08, a0, a1 + r[1] * 0.1, wide, lean + r[2] * 0.3, flick + r[3] * 0.12)

    ring(12, 1.75, 0.9, 1.6, 0.03, 0.2)
    ring(10, 2.0, 0.45, 1.15, 0.033, 0.26)
    ring(9, 2.7, 0.08, 0.6, 0.031, 0.32)
    for b, a1, twist in ((-0.95, 1.62, -0.05), (-0.62, 1.38, -0.12), (-0.28, 1.28, -0.2), (0.08, 1.3, 0.2), (0.4, 1.36, 0.16), (0.72, 1.5, 0.1), (1.0, 1.68, 0.05)):
        lock(math.pi + b, 0.35, a1 - 0.2, 0.028, twist, 0.02)


def scarf():
    """Wound twice round the neck, its end hanging down his back."""
    J = [JOINTS[f"scarf{k}"] for k in (1, 2, 3)]
    ends = v(0.03, 0.74, 0.24)

    def hang(p):
        for a, b, k in ((J[0], J[1], 1), (J[1], J[2], 2)):
            if p[1] >= b[1]:
                return (f"scarf{k}", f"scarf{k + 1}", 1 - smooth01(a[1] - 0.04, b[1], p[1]))
        return ("scarf3", "scarf3", 1.0)

    turn = [2 * math.pi * k / 14 for k in range(15)]
    for y, r in ((1.125, 0.092), (1.16, 0.08)):
        sweep(f"wound{y}", [v(math.sin(a) * r, y + 0.012 * math.cos(a), math.cos(a) * r) for a in turn], [0.026] * 15, "scarf", "chest", seg=8, n=28)
    sweep("end", [J[0], J[1], J[2], ends], [0.03, 0.04, 0.046, 0.05], "scarf", hang, thick=[0.014] * 4, seg=8, n=14)


# ---------------------------------------------------------------- staff and lantern


def staff():
    x, y, z = JOINTS["staff"]
    crook = [(x, y - 0.66, z), (x + 0.004, y - 0.2, z), (x - 0.003, y + 0.35, z), (x, y + 0.72, z), (x + 0.015, y + 0.88, z), (x + 0.075, y + 0.95, z), (x + 0.125, y + 0.89, z), (x + 0.1, y + 0.82, z)]
    sweep("shaft", crook, [0.0145, 0.018, 0.0175, 0.021, 0.021, 0.019, 0.016, 0.01], "ash", "staff", seg=8, n=34)
    sweep("band", [(x, y + 0.66, z), (x, y + 0.7, z)], [0.026, 0.026], "silver", "staff", seg=8, n=3)


def lantern():
    grip = JOINTS["lamp"]
    sweep("handle", [grip + v(-0.034, -0.062, 0), grip + v(-0.026, -0.012, 0), grip + v(0.026, -0.012, 0), grip + v(0.034, -0.062, 0)], [0.006] * 4, "iron", "lamp", seg=6, n=12)
    sweep("roof", [grip + v(0, -0.045, 0), grip + v(0, -0.065, 0), grip + v(0, -0.088, 0)], [0.012, 0.036, 0.054], "iron", "lamp", seg=8, n=5)
    ball("light", grip - v(0, 0.13, 0), (0.038, 0.048, 0.038), "glow", "lamp", seg=12, rings=8)
    sweep("foot", [grip + v(0, -0.17, 0), grip + v(0, -0.195, 0)], [0.044, 0.05], "iron", "lamp", seg=8, n=3)


def sparks():
    """Four-pointed glints that circle the head of the staff while he casts."""
    for i in range(7):
        a = 2 * math.pi * i / 7
        r = 0.19 + 0.09 * (i % 3)
        c = v(math.cos(a) * r, math.sin(a) * r * 0.85, math.sin(a * 2) * 0.08)
        s = 0.034 + 0.018 * (i % 2)
        P = [c]
        for k in range(8):
            q = math.pi * k / 4
            rr = s if k % 2 == 0 else s * 0.22
            P.append(c + v(math.cos(q) * rr, math.sin(q) * rr * 1.25, 0))
        F = [(0, 1 + k, 1 + (k + 1) % 8) for k in range(8)]
        part(f"spark{i}", P, F, "spark", "spark", ink=False)


# ---------------------------------------------------------------- rig and export


def blender(p):
    """His axes (y up) to Blender's (z up)."""
    return (float(p[0]), float(-p[2]), float(p[1]))


def welded(p):
    """A part without slivers, and the direction its ink line is pushed at each point."""
    P, F = p["P"], p["F"]
    fn = np.cross(P[F[:, 1]] - P[F[:, 0]], P[F[:, 2]] - P[F[:, 0]])
    area = np.linalg.norm(fn, axis=1)
    F = F[area > 1e-10]
    fn = fn[area > 1e-10] / area[area > 1e-10, None]
    # points that coincide (seams, poles) must be pushed the same way
    key = [tuple(np.round(q * 20000).astype(int)) for q in P]
    hull = {}
    for i, f in enumerate(F):
        for k in range(3):
            a = P[f[(k + 1) % 3]] - P[f[k]]
            b = P[f[(k + 2) % 3]] - P[f[k]]
            cos = a.dot(b) / (np.linalg.norm(a) * np.linalg.norm(b) + 1e-12)
            hull[key[f[k]]] = hull.get(key[f[k]], 0) + fn[i] * math.acos(min(max(cos, -1), 1))
    used = sorted(set(F.ravel().tolist()))
    index = {old: new for new, old in enumerate(used)}
    H = []
    for i in used:
        h = p["hull"](P[i]) if p["hull"] else hull[key[i]]
        length = np.linalg.norm(h)
        # a piece seen from both sides has no outward way; it is never inked
        H.append(h / length if length > 1e-6 else v(0, 0, 1))
    return used, [[index[int(i)] for i in f] for f in F], H


def armature():
    data = bpy.data.armatures.new("traveller-rig")
    rig = bpy.data.objects.new("traveller-rig", data)
    bpy.context.scene.collection.objects.link(rig)
    bpy.context.view_layer.objects.active = rig
    bpy.ops.object.mode_set(mode="EDIT")
    for name, (parent, tail) in BONES.items():
        bone = data.edit_bones.new(name)
        bone.head = blender(JOINTS[name])
        bone.tail = blender(JOINTS[tail] if isinstance(tail, str) else tail)
        if parent:
            bone.parent = data.edit_bones[parent]
    bpy.ops.object.mode_set(mode="OBJECT")
    data.display_type = "STICK"
    rig.show_in_front = True
    return rig


def mesh(rig):
    """Every part joined into one skinned mesh."""
    points, faces, hulls, tones, inks, unders, weights, calm, names = [], [], [], [], [], [], [], [], []
    for p in PARTS:
        used, F, H = welded(p)
        start = len(points)
        faces += [[start + i for i in f] for f in F]
        points += [blender(p["P"][i]) for i in used]
        hulls += H
        tones += [p["mat"][i] / 255 for i in used]
        inks += [1.0 if p["ink"] else 0.0] * len(used)
        unders += [p["U"][i] for i in used]
        weights += [p["W"][i] for i in used]
        calm += [blender(p["smooth"][i]) if p["smooth"] is not None else (0, 0, 0) for i in used]

    me = bpy.data.meshes.new("traveller")
    me.from_pydata(points, [], faces)
    me.polygons.foreach_set("use_smooth", [True] * len(me.polygons))
    me.set_sharp_from_angle(angle=math.radians(62))
    # a zero vector leaves Blender's own normal
    me.normals_split_custom_set_from_vertices(calm)

    for name, hexc in MATERIALS.items():
        m = bpy.data.materials.new(name)
        rgb = [(int(hexc[i : i + 2], 16) / 255) ** 2.2 for i in (0, 2, 4)]
        m.diffuse_color = (*rgb, 1)
        m.use_nodes = True
        m.node_tree.nodes["Principled BSDF"].inputs["Base Color"].default_value = (*rgb, 1)
        me.materials.append(m)
    me.polygons.foreach_set("material_index", [int(round(tones[p.vertices[0]] * 255)) for p in me.polygons])

    for name, values in (("_TONE", tones), ("_INK", inks), ("_UNDER", unders)):
        me.attributes.new(name, "FLOAT", "POINT").data.foreach_set("value", values)
    # glTF does not turn custom vectors to y up, so this one is written in his axes
    me.attributes.new("_HULL", "FLOAT_VECTOR", "POINT").data.foreach_set("vector", np.ravel(hulls).astype(np.float32))

    body = bpy.data.objects.new("traveller", me)
    bpy.context.scene.collection.objects.link(body)
    groups = {name: body.vertex_groups.new(name=name) for name in BONES}
    for i, (a, b, share) in enumerate(weights):
        if a == b:
            share = 1.0
        if share > 1 / 255:
            groups[a].add([i], share, "REPLACE")
        if a != b and share < 1 - 1 / 255:
            groups[b].add([i], 1 - share, "REPLACE")
    body.parent = rig
    body.modifiers.new("rig", "ARMATURE").object = rig
    print(f"traveller: {len(points)} points, {len(faces)} triangles")


def export():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    rig = armature()
    mesh(rig)
    with tempfile.TemporaryDirectory() as tmp:
        raw = os.path.join(tmp, "mage.glb")
        bpy.ops.export_scene.gltf(filepath=raw, export_format="GLB", export_yup=True, export_attributes=True, export_materials="NONE", export_animations=False, export_texcoords=False)
        subprocess.run(["npx", "-y", "@gltf-transform/cli@4", "meshopt", raw, OUT, "--level", "medium"], check=True)
    # the glints only show while he casts
    rig.pose.bones["spark"].scale = (0.001,) * 3
    os.makedirs(os.path.dirname(BLEND), exist_ok=True)
    bpy.ops.wm.save_as_mainfile(filepath=BLEND, compress=True)
    print(f"{OUT}: {os.path.getsize(OUT)} bytes")


body()
clothes()
head()
hair()
scarf()
staff()
lantern()
sparks()
export()
