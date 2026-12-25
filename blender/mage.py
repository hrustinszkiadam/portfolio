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
    cloak="f6f4ef", lining="b9c1d8", accent="2f55c0", hair="ffffff", skin="ffe8d4", eye="1f49c4", shirt="3158c4", trousers="3c4468", boot="2e2b38",
    silver="c3cde0", iron="3a4058", glow="bfe4ff", gem="3f6cf0", spark="ffffff",
)
MATS = list(MATERIALS)


def v(*a):
    return np.array(a, float)


def side(d, x, y, z):
    return v(d * x, y, z)


# the middle of each fist, from its wrist; mage.ts holds the same
GRIP = {"L": v(-0.007, -0.032, 0), "R": v(0, -0.012, -0.03)}
# along the staff from his grip: its foot and the middle of the gem
STAFF_FOOT = -0.70
STAFF_GEM = 0.86

JOINTS = {
    "hips": v(0, 0.74, 0),
    "chest": v(0, 0.90, 0),
    "head": v(0, 1.135, 0),
    "cape": v(0, 1.085, 0.02),
    "spark": v(0, 0, 0),
}
for s, d in (("L", -1), ("R", 1)):
    JOINTS[f"thigh{s}"] = side(d, 0.066, 0.70, 0)
    JOINTS[f"shin{s}"] = side(d, 0.071, 0.39, -0.004)
    JOINTS[f"foot{s}"] = side(d, 0.075, 0.09, 0)
    JOINTS[f"upper{s}"] = side(d, 0.125, 1.06, 0)
    JOINTS[f"fore{s}"] = side(d, 0.17, 0.875, 0.012)
    JOINTS[f"wrist{s}"] = side(d, 0.205, 0.69, 0)
JOINTS["staff"] = JOINTS["wristR"] + GRIP["R"]
JOINTS["lamp"] = JOINTS["wristL"] + GRIP["L"]

# bone: (parent, its tail in Blender: another bone's head or a point), parents first
BONES = {
    "hips": (None, "chest"),
    "chest": ("hips", "head"),
    "head": ("chest", v(0, 1.45, 0)),
    "cape": ("chest", v(0, 0.55, 0.2)),
}
for s, d in (("L", -1), ("R", 1)):
    BONES[f"thigh{s}"] = ("hips", f"shin{s}")
    BONES[f"shin{s}"] = (f"thigh{s}", f"foot{s}")
    BONES[f"foot{s}"] = (f"shin{s}", JOINTS[f"foot{s}"] + v(0, -0.05, -0.1))
    BONES[f"upper{s}"] = ("chest", f"fore{s}")
    BONES[f"fore{s}"] = (f"upper{s}", f"wrist{s}")
    BONES[f"wrist{s}"] = (f"fore{s}", JOINTS[f"wrist{s}"] + v(d * 0.012, -0.07, 0))
BONES["staff"] = (None, JOINTS["staff"] + v(0, 0.73, 0))
BONES["lamp"] = (None, JOINTS["lamp"] + v(0, -0.18, 0))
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


def lathe(name, rings, weight, seg=24, arc=(0, 2 * math.pi), depth=0.82):
    """
    A surface of revolution about the y axis; its inside shows as lining. `rings`
    are (y, radius, material) from top to bottom. Angles run from the back (+z)
    toward his right.
    """
    closed = abs(arc[1] - arc[0] - 2 * math.pi) < 1e-6
    cols = seg if closed else seg + 1
    angles = [arc[0] + (arc[1] - arc[0]) * j / seg for j in range(cols)]
    P = np.array([v(math.sin(th) * r, y, math.cos(th) * r * depth) for y, r, _ in rings for th in angles])
    mats = [MATS.index(m) for _, _, m in rings for _ in angles]
    part(name, P, facing_out(P, grid(len(rings), cols, closed)), mats, weight)


def facing_out(P, F):
    """Winds an open surface about the y axis counterclockwise from outside."""
    a, b, c = P[F[:, 0]], P[F[:, 1]], P[F[:, 2]]
    return F[:, ::-1] if np.einsum("ij,ij->i", a * v(1, 0, 1), np.cross(b - a, c - a)).sum() < 0 else F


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


def loft(name, rings, mat, weight, seg=8, ink=True, under=None):
    """A closed tube through level oval rings (y, x, z, half width, half depth)."""
    P = []
    for y, x, z, rx, rz in rings:
        for j in range(seg):
            a = 2 * math.pi * j / seg
            P.append(v(x + math.sin(a) * rx, y, z + math.cos(a) * rz))
    F = list(grid(len(rings), seg))
    for end, flip in ((0, False), (len(rings) - 1, True)):
        m = len(P)
        P.append(v(rings[end][1], rings[end][0], rings[end][2]))
        for j in range(seg):
            a, b = end * seg + j, end * seg + (j + 1) % seg
            F.append((m, a, b) if flip else (m, b, a))
    P = np.array(P)
    part(name, P, outward(P, np.array(F)), mat, weight, ink, under=under)


def leg(d, s):
    x = JOINTS[f"thigh{s}"][0]
    k = JOINTS[f"shin{s}"][0]
    a = JOINTS[f"foot{s}"][0]
    bend = chain((0.43, f"thigh{s}"), (0.35, f"shin{s}"))

    def crease(p):
        """Two folds in the cloth: behind the knee and across the thigh."""
        knee = 1 - abs(p[1] - 0.415 - (p[2]) * 0.5) / 0.022
        hip = 1 - abs(p[1] - 0.57 + d * (p[0] - x) * 0.6) / 0.026
        return max(knee if p[2] > 0 else 0, hip if p[2] < 0.02 else 0)

    loft(
        f"leg{s}",
        [(0.745, x * 0.9, 0, 0.05, 0.056), (0.68, x, 0.002, 0.064, 0.068), (0.59, x + d * 0.002, -0.002, 0.056, 0.062), (0.55, x + d * 0.002, -0.003, 0.051, 0.056),
         (0.46, k, -0.002, 0.041, 0.044), (0.42, k, -0.004, 0.037, 0.041), (0.385, k, -0.01, 0.042, 0.048), (0.35, k, -0.003, 0.047, 0.05), (0.31, k, 0, 0.038, 0.04)],
        "trousers", bend, seg=9, under=crease,
    )
    # the boot: a calf, a slim ankle and a folded cuff, higher over the knee
    loft(
        f"shaft{s}",
        [(0.335, k, 0.002, 0.044, 0.047), (0.265, (k + a) / 2, 0.009, 0.046, 0.052), (0.17, a, 0.003, 0.036, 0.039), (0.115, a, 0.0, 0.033, 0.036), (0.06, a, 0.004, 0.036, 0.042)],
        "boot", f"shin{s}", seg=9,
    )
    start = len(PARTS)
    loft(f"cuff{s}", [(0.352, k, 0.001, 0.047, 0.05), (0.342, k, 0.001, 0.054, 0.057), (0.29, k, 0.006, 0.058, 0.064), (0.296, k, 0.006, 0.045, 0.05)], "iron", f"shin{s}", seg=9)
    for p in PARTS[start]["P"]:
        p[1] -= (p[2] - 0.003) * 0.42
    loft(f"strap{s}", [(0.205, a, 0.005, 0.039, 0.043), (0.198, a, 0.005, 0.044, 0.049), (0.176, a, 0.004, 0.041, 0.046), (0.17, a, 0.003, 0.035, 0.038)], "iron", f"shin{s}", seg=9, ink=False)
    ball(f"buckle{s}", (a + d * 0.044, 0.188, -0.008), (0.008, 0.017, 0.015), "silver", f"shin{s}", seg=6, rings=4)

    def slab(name, stations, mat, seg=10):
        """Cross sections along the foot: (z, half width, floor, top)."""
        P = []
        for z, w, lo, hi in stations:
            for j in range(seg):
                t = 2 * math.pi * j / seg
                c, q = math.cos(t), math.sin(t)
                # round over the instep, flat underneath
                P.append(v(a + w * math.copysign(abs(c) ** 0.8, c), lo + (hi - lo) * (0.42 + (0.58 * q if q > 0 else 0.42 * -(abs(q) ** 0.35))), z))
        F = list(grid(len(stations), seg))
        for end, flip in ((0, False), (len(stations) - 1, True)):
            m = len(P)
            z, w, lo, hi = stations[end]
            P.append(v(a, lo + (hi - lo) * 0.42, z))
            for j in range(seg):
                i, k2 = end * seg + j, end * seg + (j + 1) % seg
                F.append((m, i, k2) if flip else (m, k2, i))
        P = np.array(P)
        part(f"{name}{s}", P, outward(P, np.array(F)), mat, f"foot{s}")

    slab("foot", [(0.05, 0.03, 0.022, 0.085), (0.025, 0.043, 0.02, 0.112), (-0.025, 0.044, 0.012, 0.09), (-0.075, 0.047, 0.012, 0.064), (-0.112, 0.038, 0.012, 0.052), (-0.132, 0.016, 0.018, 0.04)], "boot")
    slab("heel", [(0.056, 0.028, 0.0, 0.028), (0.035, 0.044, 0.0, 0.03), (-0.004, 0.042, 0.0, 0.028)], "iron", seg=8)
    slab("sole", [(-0.026, 0.043, 0.0, 0.016), (-0.078, 0.051, 0.0, 0.018), (-0.116, 0.042, 0.002, 0.02), (-0.14, 0.016, 0.01, 0.024)], "iron", seg=8)


def hand(d, s):
    wrist = JOINTS[f"wrist{s}"]
    c = wrist + GRIP[s]
    bone = f"wrist{s}"
    if s == "R":
        # closed round the staff, the thumb over the fingers
        ball(f"palm{s}", (c + wrist) / 2 + v(0.008, 0, 0), (0.022, 0.026, 0.026), "skin", bone, seg=8, rings=6)
        turn = [math.radians(a) for a in (70, 10, -60, -130, -200)]
        sweep(f"fingers{s}", [c + v(math.cos(a) * 0.026, 0, math.sin(a) * 0.026) for a in turn], [0.013, 0.014, 0.014, 0.013, 0.012, 0.009], "skin", bone, thick=[0.024, 0.026, 0.026, 0.024, 0.021, 0.015], seg=8, n=9, face=(0, 1, 0))
        sweep(f"thumb{s}", [c + v(0.008, 0.012, 0.03), c + v(-0.022, 0.028, 0.01), c + v(-0.012, 0.032, -0.024)], [0.014, 0.01, 0.005], "skin", bone, seg=6, n=7)
    else:
        ball(f"palm{s}", c + v(0, 0.002, 0), (0.024, 0.032, 0.028), "skin", bone, seg=9, rings=6)
        sweep(f"fingers{s}", [c + v(-0.022, -0.016, -0.004), c + v(0, -0.02, -0.01), c + v(0.022, -0.016, -0.004)], [0.012, 0.015, 0.012], "skin", bone, seg=8, n=6)
        sweep(f"thumb{s}", [c + v(0.01, 0.012, -0.018), c + v(0.012, -0.008, -0.034), c + v(0, -0.024, -0.026)], [0.012, 0.01, 0.005], "skin", bone, seg=6, n=6)


def body():
    """Legs, arms and the tunic."""
    torso = chain((0.98, "chest"), (0.83, "hips"))
    loft(
        "torso",
        [(1.14, 0, 0, 0.04, 0.036), (1.105, 0, 0, 0.082, 0.05), (1.065, 0, 0, 0.138, 0.064), (1.0, 0, -0.004, 0.112, 0.074), (0.89, 0, 0, 0.078, 0.056), (0.82, 0, 0, 0.084, 0.06)],
        "shirt", torso, seg=12,
    )
    loft("belt", [(0.845, 0, 0, 0.082, 0.06), (0.84, 0, 0, 0.091, 0.068), (0.805, 0, 0, 0.096, 0.072), (0.80, 0, 0, 0.088, 0.064)], "silver", "hips", seg=14)
    ball("buckle", (0.004, 0.822, -0.072), (0.024, 0.026, 0.01), "silver", "hips", seg=8, rings=4)
    ball("pouch", (0.072, 0.775, 0.088), (0.034, 0.042, 0.022), "boot", "hips", seg=8, rings=6)
    loft("pelvis", [(0.81, 0, 0, 0.08, 0.058), (0.73, 0, 0.002, 0.095, 0.07), (0.66, 0, 0.002, 0.052, 0.05)], "trousers", "hips", seg=10)
    skirt()

    for d, s in ((-1, "L"), (1, "R")):
        sh, el, wr = JOINTS[f"upper{s}"], JOINTS[f"fore{s}"], JOINTS[f"wrist{s}"]
        arm = chain((0.905, f"upper{s}"), (0.845, f"fore{s}"))
        low = el + (wr - el) * 0.78
        sweep(f"arm{s}", [sh + side(d, -0.035, 0.012, 0), sh + (el - sh) * 0.12, el, low, wr + (el - wr) * 0.1], [0.03, 0.046, 0.033, 0.044, 0.034], "shirt", arm, seg=10, n=13)
        sweep(f"wristband{s}", [wr + (el - wr) * 0.17, wr + (el - wr) * 0.02], [0.034, 0.027], "silver", f"fore{s}", seg=8, n=4)
        leg(d, s)
        hand(d, s)


# the tunic's skirt: (y, half width, half depth, half the split in radians)
SKIRT = [(0.82, 0.088, 0.066, 0.0), (0.75, 0.116, 0.095, 0.06), (0.66, 0.132, 0.11, 0.2), (0.57, 0.146, 0.12, 0.34), (0.548, 0.149, 0.123, 0.36)]
# the split sits in front, over the left leg
SPLIT = -2.55


def skirt():
    cols = 19

    def weight(p):
        """It follows the thigh under it, so that no leg comes through."""
        near = smooth01(-0.05, 0.05, p[0])
        share = smooth01(0.81, 0.69, p[1]) * 0.9 * (abs(p[0]) / 0.06 if abs(p[0]) < 0.06 else 1) ** 0.5
        return (f"thigh{'R' if near > 0.5 else 'L'}", "hips", share)

    P, mats = [], []
    rings = [(*r, "shirt") for r in SKIRT[:-1]] + [(*SKIRT[-2], "silver"), (*SKIRT[-1], "silver")]
    for i, (y, rx, rz, gap, m) in enumerate(rings):
        for j in range(cols):
            a = SPLIT + gap + (2 * math.pi - 2 * gap) * j / (cols - 1)
            P.append(v(math.sin(a) * rx, y, math.cos(a) * rz))
            mats.append(MATS.index(m))
    P = np.array(P)
    part("skirt", P, facing_out(P, grid(len(rings), cols, False)), mats, weight)


# ---------------------------------------------------------------- clothes

DEPTH = 0.84
OPEN = 0.62
# the mantle's half width by height
DRAPE = [(0.36, 0.272), (0.55, 0.232), (0.72, 0.196), (0.88, 0.172), (1.0, 0.168), (1.065, 0.158), (1.105, 0.112), (1.14, 0.056)]
# where the hem hangs, by angle from the back toward his right: a long tail
# behind, gathered up over both arms, highest on the left to show the leg
HEM = [(-2.52, 0.66), (-1.95, 0.80), (-1.45, 0.74), (-0.95, 0.54), (-0.45, 0.50), (0.0, 0.47), (0.5, 0.405), (0.95, 0.50), (1.45, 0.71), (1.95, 0.76), (2.52, 0.55)]
# the folds: (angle, how far it stands out, how deep in shade)
FOLDS = [(-2.52, 0.0, 0), (-2.2, -0.04, 0), (-1.85, 0.03, 0), (-1.45, 0.02, 0), (-1.15, -0.07, 1.0), (-0.85, 0.09, 0), (-0.5, 0.02, 0), (-0.22, -0.075, 1.0), (0.1, 0.085, 0),
         (0.45, 0.075, 0), (0.72, -0.08, 1.0), (1.0, 0.075, 0), (1.3, 0.0, 0), (1.6, 0.02, 0), (1.95, 0.03, 0), (2.25, -0.04, 0.8), (2.52, 0.02, 0)]


def cloak_weight(p):
    return ("cape", "chest", smooth01(1.07, 0.84, p[1]))


def mantle(name, angles, heights, ripple, mats, weight, under, grow=1.0):
    """
    A cloth round his shoulders. `heights`(th) are its rows from the neck down,
    `ripple`(th, y) pushes folds out of it; it is shaded as if without them.
    """
    ys, rs = zip(*DRAPE)
    P, N, M, U = [], [], [], {}
    cols = len(angles)
    for j, th in enumerate(angles):
        for i, y in enumerate(heights(th)):
            r = float(np.interp(y, ys, rs)) * grow
            slope = float(np.interp(y + 0.03, ys, rs) - np.interp(y - 0.03, ys, rs)) / 0.06 * grow
            k = ripple(j, y)
            P.append((i * cols + j, v(math.sin(th) * r * k, y, math.cos(th) * r * k * DEPTH)))
            n = v(DEPTH * math.sin(th), -DEPTH * slope, math.cos(th))
            N.append((i * cols + j, n / np.linalg.norm(n)))
            M.append((i * cols + j, MATS.index(mats[i])))
            U[tuple(np.round(P[-1][1], 5))] = under(j, i)
    P, N, M = (np.array([x for _, x in sorted(q, key=lambda e: e[0])]) for q in (P, N, M))
    part(name, P, facing_out(P, grid(len(mats), cols, False)), M, weight, smooth=N, under=lambda p: U[tuple(np.round(p, 5))])


def clothes():
    """A traveller's mantle, all white but for a blue band along the hem."""
    band = 0.055
    angles = [f[0] for f in FOLDS]
    hem_a, hem_y = zip(*HEM)
    # a short shoulder cape over it, coming to a point between the shoulders
    cape_a = [-2.52, -2.0, -1.45, -0.9, -0.42, 0.0, 0.42, 0.9, 1.45, 2.0, 2.52]
    cape_low = [0.97, 0.955, 0.925, 0.95, 0.90, 0.80, 0.90, 0.95, 0.925, 0.955, 0.97]

    def heights(th):
        # the hem hangs lower where a fold stands out and rises in its valley
        low = float(np.interp(th, hem_a, hem_y)) - 0.28 * float(np.interp(th, angles, [f[1] for f in FOLDS]))
        cut = low + band
        edge = float(np.interp(th, cape_a, cape_low))
        under = edge - 0.045
        return [1.14, 1.105, 1.065, edge, under] + [under + (cut - under) * t for t in (0.34, 0.67, 1.0)] + [cut, low]

    def ripple(j, y):
        return 1 + FOLDS[j][1] * 1.2 * smooth01(1.0, 0.6, y)

    def shade(j, i):
        # the cape's shadow, then wedges that widen down the folds
        return max((0, 0, 0, 1, 0.3)[i] if i < 5 else 0, FOLDS[j][2] * (0, 0, 0, 0, 0.3, 0.62, 0.95, 1, 1, 1)[i])

    mantle("cloak", angles, heights, ripple, ["cloak"] * 8 + ["accent"] * 2, cloak_weight, shade)
    mantle(
        "capelet", cape_a, lambda th: [1.152, 1.108, 1.066, 1.01, float(np.interp(th, cape_a, cape_low))], lambda j, y: 1 + (0.04 if j % 2 else 0) * smooth01(1.07, 0.9, y), ["cloak"] * 5,
        chain((1.0, "chest"), (0.86, "cape")), lambda j, i: 0, grow=1.12,
    )
    lathe("collar", [(1.19, 0.062, "cloak"), (1.158, 0.066, "cloak"), (1.125, 0.098, "cloak")], "chest", seg=16, arc=(-math.pi + 0.5, math.pi - 0.5), depth=0.9)
    for d in (-1, 1):
        ball(f"clasp{d}", (d * 0.068, 1.105, -0.083), 0.015, "silver", "chest", seg=8, rings=4)
    sweep("cord", [(-0.068, 1.105, -0.086), (0, 1.084, -0.1), (0.068, 1.105, -0.086)], [0.006] * 3, "silver", "chest", seg=6, n=6)


HEAD = v(0, 1.28, -0.005)
# against the head the face was first drawn for
SIZE = 0.91
SKULL = v(0.096, 0.116, 0.102) * SIZE


def hp(x, y, z):
    """A point on or by the face, at that size."""
    return HEAD + v(x, y - 1.262, z + 0.005) * SIZE


def on_head(a, b, r=1.0):
    """A point on the head: `a` down from the crown, `b` round from the back toward his right."""
    return HEAD + SKULL * v(math.sin(a) * math.sin(b), math.cos(a), math.sin(a) * math.cos(b)) * r


def head():
    def jaw(p, u):
        low = max(0, -u[1]) ** 1.4
        return v(p[0] * (1 - 0.42 * low), p[1], p[2] - 0.012 * low)

    sweep("neck", [(0, 1.10, 0.004), (0, 1.22, 0.006)], [0.035, 0.032], "skin", "head", seg=8, n=3)
    ball("face", HEAD, tuple(SKULL), "skin", "head", seg=18, rings=12, warp=jaw)
    for d in (-1, 1):
        sweep(f"ear{d}", [hp(d * 0.084, 1.245, 0.0), hp(d * 0.115, 1.256, 0.022), hp(d * 0.136, 1.272, 0.058)], [0.022, 0.018, 0.002], "skin", "head", thick=[0.009, 0.008, 0.002], seg=6, n=7)
        hoop = [2 * math.pi * k / 10 for k in range(11)]
        sweep(f"earring{d}", [hp(d * 0.104, 1.214 + 0.014 * math.cos(a), 0.01 + 0.014 * math.sin(a)) for a in hoop], [0.0042] * 11, "silver", "head", seg=5, n=13, face=(1, 0, 0))
        eye = on_head(1.66, math.pi - d * 0.42, 1.0)
        ball(f"eye{d}", eye, (0.012, 0.014, 0.0055), "eye", "head", seg=10, rings=6, ink=False)
        sweep(f"lid{d}", [eye + v(-0.016, 0.012, -0.002), eye + v(0, 0.016, -0.005), eye + v(0.016, 0.012, -0.002)], [0.0028, 0.0042, 0.0028], "trousers", "head", seg=6, n=6, ink=False)


def hair():
    """Short, messy locks from the crown and a loose fringe."""
    dice = np.random.default_rng(7)

    def cap(p):
        return p[1] > HEAD[1] + 0.06 or (p[2] > 0.0 and p[1] > HEAD[1] - 0.055)

    ball("cap", HEAD, tuple(SKULL * 1.09), "hair", "head", seg=18, rings=12, keep=cap)

    def lock(b, a0, a1, wide, twist, flick):
        mid = (a0 + a1) / 2
        pts = [on_head(a0, b, 1.02), on_head(mid, b + twist * 0.5, 1.17), on_head(a1, b + twist, 1.17), on_head(a1 + 0.3, b + twist * 1.4, 1.17 + flick)]
        sweep(f"lock{len(PARTS)}", pts, [wide * 0.55, wide * SIZE, wide * 0.68, 0.002], "hair", "head", thick=[0.011, 0.02, 0.015, 0.002], seg=6, n=10, face=tuple(on_head(mid, b) - HEAD))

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


# ---------------------------------------------------------------- staff and lantern


def gem(c, w, h, t, weight):
    """A six-sided stone, each facet on points of its own so that it stays flat."""
    ring = [c + v(math.cos(a) * w, 0, math.sin(a) * t) for a in (math.pi * k / 3 for k in range(6))]
    P = []
    for tip in (c + v(0, h, 0), c - v(0, h * 1.15, 0)):
        for k in range(6):
            a, b = ring[k], ring[(k + 1) % 6]
            P += [a, b, tip] if np.cross(b - a, tip - a).dot((a + b + tip) / 3 - c) > 0 else [b, a, tip]
    part("gem", P, np.arange(len(P)).reshape(-1, 3), "gem", weight)


def staff():
    """A slender silver staff: a crescent cradling a blue stone, two leaf blades, a ring."""
    at = JOINTS["staff"]

    def p(x, y):
        return at + v(x, y, 0)

    def rod(name, y0, y1, r, mat, seg=6, r1=None):
        loft(name, [(at[1] + y, at[0], at[2], w, w) for y, w in ((y0, r), (y1, r1 or r))], mat, "staff", seg=seg)

    rod("shaft", STAFF_FOOT + 0.09, 0.70, 0.0145, "silver", r1=0.018)
    rod("ferrule", STAFF_FOOT + 0.085, STAFF_FOOT + 0.115, 0.022, "iron")
    rod("spike", STAFF_FOOT, STAFF_FOOT + 0.09, 0.003, "silver", r1=0.02)
    rod("wrap", -0.085, 0.085, 0.022, "accent", seg=8)
    rod("inlay", 0.47, 0.64, 0.0185, "accent")
    for y in (-0.097, 0.085, 0.455, 0.64):
        rod(f"band{y}", y, y + 0.014, 0.025, "silver", seg=8)

    g, R = STAFF_GEM, 0.125
    horns = [math.radians(a) for a in (-154, -120, -70, -25, 0, 25, 70, 120, 154)]
    sweep("crescent", [p(math.sin(a) * R, g - math.cos(a) * R) for a in horns], [0.002, 0.017, 0.026, 0.031, 0.034, 0.031, 0.026, 0.017, 0.002], "silver", "staff", thick=[0.002, 0.009, 0.013, 0.017, 0.019, 0.017, 0.013, 0.009, 0.002], seg=8, n=34)
    loft("neck", [(at[1] + g - R - y, at[0], at[2], r, r) for y, r in ((0.09, 0.017), (0.055, 0.033), (0.04, 0.02), (0.01, 0.026))], "silver", "staff", seg=8)
    for d in (-1, 1):
        sweep(f"blade{d}", [p(d * 0.095, g - 0.085), p(d * 0.148, g - 0.09), p(d * 0.17, g - 0.15)], [0.012, 0.024, 0.001], "silver", "staff", thick=[0.009, 0.007, 0.001], seg=6, n=9)
    gem(p(0, g + 0.004), 0.048, 0.072, 0.034, "staff")
    loft("cup", [(at[1] + g - y, at[0], at[2], r, r) for y, r in ((0.105, 0.012), (0.066, 0.023))], "silver", "staff", seg=6)
    hoop = [2 * math.pi * k / 10 for k in range(11)]
    sweep("ring", [p(0.047 + 0.027 * math.sin(a), g - R - 0.085 + 0.027 * math.cos(a)) for a in hoop], [0.0065] * 11, "silver", "staff", seg=5, n=13)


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
staff()
lantern()
sparks()
export()
