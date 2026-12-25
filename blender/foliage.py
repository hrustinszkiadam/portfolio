"""
Paints the road's trees, bushes and rocks as tone maps, so one small atlas serves
every stop, theme and time of day. src/world/trees.ts gives the tones colour.

    Blender -b --factory-startup -P blender/foliage.py [-- preview.png]

Writes src/assets/road/foliage.webp (needs cwebp), src/world/foliage.json and
models/foliage.blend. In the atlas:

    R  tone with the light from the upper left:  0 shade, 1/3 mid, 2/3 lit, 1 high
    G  material:  0 leaf, 1/3 bark, 2/3 pale bark, 1 rock
    B  tone with the light from the upper right
    A  coverage

Every shape is flat or faceted and carries its own tones, so Blender only
rasterises: the light is worked out here, on whole masses, not on each leaf.
"""

import json
import math
import os
import subprocess
import sys
import tempfile
from math import cos, pi, radians, sin

import bmesh
import bpy
import numpy as np

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
ATLAS = os.path.join(ROOT, "src/assets/road/foliage.webp")
SIZES = os.path.join(ROOT, "src/world/foliage.json")
BLEND = os.path.join(ROOT, "models/foliage.blend")
TMP = tempfile.mkdtemp()
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
sys.dont_write_bytecode = True
from cel import Nodes, Noise, mesh  # noqa: E402

PREVIEW = sys.argv[sys.argv.index("--") + 1] if "--" in sys.argv else None

SHADE, MID, LIT, HIGH = 0, 1 / 3, 2 / 3, 1
LEAF, BARK, PALE, ROCK = 0, 1 / 3, 2 / 3, 1
WIDTH = 2048
SCALE = 0.84
GUTTER = 12
ELEVATION = radians(4)


def unit(v):
    return v / np.linalg.norm(v, axis=-1, keepdims=True)


# toward the light: up and to one side, a little behind the viewer
LIGHTS = [unit(np.array([s * 0.62, -0.42, 0.66])) for s in (-1, 1)]

bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene


def paint():
    m = bpy.data.materials.new("tones")
    n = Nodes(m.node_tree)
    n.add("ShaderNodeOutputMaterial", {0: n.add("ShaderNodeEmission", {0: n.attr("tone", "Vector")})})
    return m


PAINT = paint()


class Canvas:
    """Gathers a sprite's flat faces and makes one mesh of them."""

    def __init__(self):
        self.verts, self.faces, self.tones, self.backs = [], [], [], []
        self.count = 0

    def add(self, pts, faces, left, mat, right, yr=None):
        """`yr` is the depth in the right-lit picture, where it stacks differently."""
        pts = np.asarray(pts, float)
        self.verts.append(pts)
        self.backs.append(pts[:, 1] if yr is None else np.full(len(pts), yr))
        self.faces.extend([[self.count + i for i in f] for f in faces])
        self.tones.append(np.tile([left, mat, right], (len(pts), 1)))
        self.count += len(pts)

    def poly(self, xz, y, left, mat=LEAF, right=None, yr=None):
        """A flat shape facing the viewer at depth y, fanned from its first point."""
        pts = [(x, y, z) for x, z in xz]
        faces = [[0, i, i + 1] for i in range(1, len(pts) - 1)]
        self.add(pts, faces, left, mat, left if right is None else right, yr)

    def solid(self, verts, faces, mat, level=(0.02, 0.45, 0.8), shift=0.0):
        """Faceted: each face takes one tone from the way it looks."""
        verts = np.asarray(verts, float)
        for f in faces:
            p = verts[list(f)]
            n = np.cross(p[1] - p[0], p[2] - p[0])
            n = unit(n)
            tones = [(SHADE, MID, LIT, HIGH)[int(np.searchsorted(level, n @ L + shift))] for L in LIGHTS]
            self.add(p, [list(range(len(p)))], tones[0], mat, tones[1])

    def build(self, name):
        coll = bpy.data.collections.new(name)
        scene.collection.children.link(coll)
        me = bpy.data.meshes.new(name)
        me.from_pydata(np.vstack(self.verts).tolist(), [], self.faces)
        me.attributes.new("tone", "FLOAT_VECTOR", "POINT").data.foreach_set(
            "vector", np.vstack(self.tones).astype(np.float32).ravel()
        )
        me.attributes.new("yr", "FLOAT", "POINT").data.foreach_set("value", np.concatenate(self.backs).astype(np.float32))
        me.materials.append(PAINT)
        coll.objects.link(bpy.data.objects.new(name, me))
        return coll


def smooth_path(pts, n):
    P = np.asarray(pts, float)
    t = np.linspace(0, len(P) - 1, n)
    P = np.vstack([2 * P[0] - P[1], P, 2 * P[-1] - P[-2]])
    out = []
    for u in t:
        k = min(int(u), len(P) - 4)
        s = u - k
        p0, p1, p2, p3 = P[k : k + 4]
        out.append(0.5 * (2 * p1 + (p2 - p0) * s + (2 * p0 - 5 * p1 + 4 * p2 - p3) * s * s + (3 * p1 - p0 - 3 * p2 + p3) * s**3))
    return np.array(out)


def limb(c, pts, radii, mat=BARK, seg=9, shade_from=None, sway=0.0):
    """A tapering trunk or branch; above `shade_from` the crown keeps it dark."""
    n = len(pts) * 6
    path = smooth_path(pts, n)
    rad = np.interp(np.linspace(0, 1, n), np.linspace(0, 1, len(radii)), radii)
    rings = []
    for i in range(n):
        t = unit(path[min(i + 1, n - 1)] - path[max(i - 1, 0)])
        a = unit(np.cross(t, [0, 1, 0]))
        b = np.cross(t, a)
        ang = np.linspace(0, 2 * pi, seg, endpoint=False)
        rings.append(path[i] + (np.cos(ang)[:, None] * a + np.sin(ang)[:, None] * b) * rad[i])
    verts = np.vstack(rings)
    for i in range(n - 1):
        for j in range(seg):
            f = [i * seg + j, i * seg + (j + 1) % seg, (i + 1) * seg + (j + 1) % seg, (i + 1) * seg + j]
            z = verts[f, 2].mean()
            dim = shade_from is not None and z > shade_from + 0.25 * sin(j * 2.1)
            c.solid(verts[f], [(3, 2, 1, 0)], mat, level=(-0.05, 0.62, 2), shift=-0.9 if dim else 0.0)


def bark_marks(c, x, z0, z1, width, seed, mat=BARK, y=-1.0, tone=SHADE):
    """A few long strokes down the trunk."""
    r = np.random.default_rng(seed)
    for _ in range(int((z1 - z0) * 4)):
        z, h = r.uniform(z0, z1), r.uniform(0.12, 0.4)
        u = x + r.uniform(-0.7, 0.7) * width
        w = r.uniform(0.012, 0.03)
        c.poly([(u, z), (u + w, z + h * 0.45), (u, z + h), (u - w, z + h * 0.55)], y, tone, mat)


def leaf_shape(r, size, turn):
    """A scalloped dab: a few round leaves seen together."""
    n = 26
    a = np.linspace(0, 2 * pi, n, endpoint=False)
    lobes = r.integers(4, 6)
    rad = size * (0.74 + 0.34 * np.abs(np.sin(a * lobes / 2 + r.uniform(0, pi))) ** 0.6)
    x, z = np.cos(a) * rad * 1.15, np.sin(a) * rad * 0.85
    return np.stack([x * cos(turn) - z * sin(turn), x * sin(turn) + z * cos(turn)], -1)


def crown(c, clumps, leaf, seed, spread=0.62, dim=(), squash=0.82, stray=0.5):
    """
    A broadleaf crown: clumps (x, z, radius, depth) painted with dabs. A dab's
    tone follows the roundness of its clump and of the whole crown, and clumps
    throw shade on one another, so the tones fall in large scalloped shapes.
    """
    r = np.random.default_rng(seed)
    wobble = Noise(seed)
    C = np.array([(x, y, z) for x, z, s, y in clumps], float)
    R = np.array([s for _, _, s, _ in clumps], float)
    mid = (C * R[:, None] ** 2).sum(0) / (R**2).sum()
    half = np.abs(C[:, [0, 2]] - mid[[0, 2]]).max(0) + R.max()
    for k, (x, z, s, y) in enumerate(clumps):
        step = leaf * 0.82
        n = int(pi * s * s / (step * step)) + 8
        i = np.arange(n)
        rho = np.sqrt((i + 0.5) / n)
        ang = i * 2.39996 + r.uniform(0, 2 * pi)
        u, v = rho * np.cos(ang) + r.normal(0, 0.035, n), rho * np.sin(ang) + r.normal(0, 0.035, n)
        q = np.clip(1 - u * u - v * v, 0.02, 1)
        normal = unit(np.stack([u, -np.sqrt(q), v], -1))
        pts = np.stack([x + u * s, y - np.sqrt(q) * s * spread, z + v * s * squash], -1)
        whole = np.stack([(pts[:, 0] - mid[0]) / half[0], np.full(n, -0.55), (pts[:, 2] - mid[2]) / half[1]], -1)
        bent = unit(normal * 0.9 + unit(whole) * 0.75)
        grain = wobble.fbm(pts[:, 0] / (leaf * 5.5), pts[:, 2] / (leaf * 5.5), 2)
        both = []
        for L in LIGHTS:
            lit = bent @ L + grain * 0.2
            tone = np.select([lit > 0.9, lit > 0.53, lit > 0.08], [HIGH, LIT, MID], SHADE)
            # is another clump between this dab and the light
            to = C[None, :, :] - pts[:, None, :]
            along = to @ L
            off = np.linalg.norm(to - along[..., None] * L, axis=-1)
            hit = (along > R * 0.3) & (off < R * 0.92)
            hit[:, k] = False
            shadowed = hit.any(1)
            tone = np.where(shadowed, np.maximum(tone - 2 / 3, SHADE), tone)
            if k in dim:
                tone = np.where(tone > MID, MID, SHADE)
            both.append(tone)
        for j in range(n):
            size = leaf * r.uniform(0.85, 1.2)
            shape = leaf_shape(r, size, r.uniform(-0.7, 0.7))
            out = 1 + (stray * leaf / s) * max(0, rho[j] - 0.82) / 0.18 * r.random()
            centre = (x + u[j] * s * out, z + v[j] * s * squash * out)
            c.poly(
                np.vstack([[centre], shape + centre, shape[:1] + centre]),
                pts[j, 1] + r.uniform(-0.02, 0.02),
                both[0][j],
                LEAF,
                both[1][j],
            )


def frond(c, root, tip, thick, y, r, tooth, tone_l, tone_r, sag=0.25, yr=None):
    """A bough seen side on: a smooth back, and sprigs hanging in a row under it."""
    root, tip = np.array(root, float), np.array(tip, float)
    span = np.linalg.norm(tip - root)
    n = max(3, int(span / tooth))
    t = np.linspace(0, 1, n * 4 + 1)
    spine = root + (tip - root) * t[:, None]
    spine[:, 1] += sag * span * 0.5 * (np.sin(t * pi) * 0.6 - np.maximum(t - 0.7, 0) * 0.7)
    body = thick * np.sin(np.clip(t * 0.86 + 0.14, 0, 1) * pi) ** 0.7
    phase = (t * n + r.random()) % 1
    hang = body * 0.35 + tooth * 0.75 * phase**1.6 * np.minimum((1 - t) * 4, 1)
    lean = np.sign(tip[0] - root[0]) * tooth * 0.3 * phase
    top = spine + np.stack([np.zeros_like(t), body * 0.55], -1)
    low = spine - np.stack([-lean, hang], -1)
    pts = [(p[0], y, p[1]) for p in (*top, *low)]
    m = len(t)
    c.add(pts, [[i, m + i, m + i + 1, i + 1] for i in range(m - 1)], tone_l, LEAF, tone_r, yr)


def tier(c, cx, z, wl, wr, rise, droop, y, r, tooth, high_up):
    """One whorl of a conifer: a dark skirt with its lit boughs laid over it."""
    apex = z + rise
    # the dark mass behind, and the boughs that make its edge
    c.poly(
        [(cx, apex), (cx - wl * 0.42, z + rise * 0.22), (cx - wl * 0.6, z - droop * 0.5), (cx, z - droop * 0.15), (cx + wr * 0.6, z - droop * 0.5), (cx + wr * 0.42, z + rise * 0.22)],
        y,
        SHADE,
    )
    for sign, w in ((-1, wl), (1, wr)):
        for reach, high, fall in ((1.0, 0.3, 1.0), (0.82, 0.55, 0.45), (0.7, 0.05, 1.15)):
            frond(c, (cx, z + rise * high), (cx + sign * w * reach * r.uniform(0.9, 1.08), z - droop * fall * r.uniform(0.75, 1.2)), rise * 0.3, y - 0.004, r, tooth, SHADE, SHADE)
    # lit from one side: that flank is mid with lit backs, its boughs rooted past
    # the trunk or short of it by their own lengths; each picture stacks its lit side on top
    layer = 0.008
    for sign, w in ((-1, wl), (1, wr)):
        toward = (lambda a, b: (a, b)) if sign < 0 else (lambda a, b: (b, a))

        def bough(a, b, thick, depth, teeth, tones):
            over, under = y - depth - 0.04, y - depth
            left, right = (over, under) if sign < 0 else (under, over)
            frond(c, a, b, thick, left, r, teeth, *toward(*tones), yr=right)

        past = r.uniform(-0.12, 0.3)
        for reach, high, fall in ((0.93, 0.5, 0.7), (0.66, 0.7, 0.3), (0.55, 0.28, 0.9)):
            root = (cx - sign * w * (past + r.uniform(-0.04, 0.04)), z + rise * high)
            tip = (cx + sign * w * reach * r.uniform(0.88, 1.08), z - droop * fall * r.uniform(0.7, 1.15))
            bough(root, tip, rise * 0.24, layer, tooth * 0.9, (MID, SHADE))
            back = (root[0] + (tip[0] - root[0]) * 0.12, root[1] + rise * 0.05)
            end = (root[0] + (tip[0] - root[0]) * 0.82, root[1] + (tip[1] - root[1]) * 0.7 + rise * 0.1)
            bough(back, end, rise * 0.12, layer + 0.002, tooth * 0.6, (LIT, SHADE))
            if r.random() < 0.3:
                mid = (root[0] + (end[0] - root[0]) * 0.45, root[1] + (end[1] - root[1]) * 0.35 + rise * 0.09)
                bough(mid, (end[0], end[1] + rise * 0.07), rise * 0.05, layer + 0.003, tooth * 0.45, (HIGH, MID))
            layer += 0.006
    # a little light finds its way round to the dark side, never to its edge
    for sign, w in ((-1, wl), (1, wr)):
        if high_up and r.random() < 0.6:
            for _ in range(r.integers(1, 3)):
                # low on the whorl, where the one above does not cover it
                height = rise * r.uniform(0.05, 0.4)
                root = (cx + sign * w * r.uniform(0.1, 0.25), z + height)
                tip = (cx + sign * w * r.uniform(0.5, 0.75), z - droop * r.uniform(0.45, 0.9))
                # over the dark boughs of one picture, buried under the lit ones of the other
                over, under = y - 0.036, y - 0.006
                left, right = (under, over) if sign < 0 else (over, under)
                frond(c, root, tip, rise * 0.17, left, r, tooth * 1.05, MID, MID, yr=right)
    frond(c, (cx, z + rise * 0.6), (cx + r.uniform(-0.2, 0.2) * wl, z - droop * 0.6), rise * 0.3, y - 0.002, r, tooth, SHADE, SHADE, sag=0)


def conifer(h, width, rows, base, seed, lean=0.0, gap=1.0, droop=0.55, tooth=0.3):
    c = Canvas()
    r = np.random.default_rng(seed)
    limb(c, [(0, 0.3, 0), (lean * 0.3, 0.3, h * 0.35), (lean, 0.3, h * 0.82)], [h * 0.026, h * 0.02, h * 0.006], shade_from=h * base * 0.75)
    for a in (-1, 1):
        c.poly([(0, 0.55), (a * h * 0.052, 0), (a * h * 0.012, -0.02)], -0.05, SHADE if a > 0 else MID, BARK, MID if a > 0 else SHADE)
    bark_marks(c, 0, 0.3, h * base * 0.8, h * 0.018, seed)
    for k in range(rows):
        t = k / (rows - 1)
        z = h * (base + (0.9 - base) * t ** (1 / gap))
        w = width * ((1 - t) ** 0.85 * 0.88 + 0.12) * r.uniform(0.82, 1.16)
        skew = r.uniform(-0.18, 0.18)
        rise = h / rows * (1.4 + 0.35 * t)
        tier(c, lean * z / h + skew * w * 0.35, z, w * (1 - skew), w * (1 + skew), rise, droop * (0.35 + 0.65 * (1 - t)), -0.1 - 0.12 * k, r, tooth * (0.65 + 0.45 * (1 - t)), t > 0.3)
    top = h * 0.9 + h / rows * 1.4
    y = -0.1 - 0.12 * rows
    c.poly([(lean, h), (lean - tooth * 0.5, top - 0.7), (lean - 0.06, top - 0.45), (lean, top - 0.8), (lean + 0.08, top - 0.4), (lean + tooth * 0.55, top - 0.75)], y, MID)
    return c


def grass_tuft(c, x, w, h, r, y):
    for i in range(int(w / 0.085)):
        u = x + r.uniform(-w, w) / 2
        tall = h * r.uniform(0.3, 0.8) * (1 - abs(u - x) / w)
        bend = r.uniform(-0.3, 0.3) * tall + (u - x) * 0.25
        tone = (MID, LIT)[r.integers(2)]
        c.poly([(u - 0.04, -0.03), (u + bend, tall), (u + 0.045, -0.03)], y - r.random() * 0.05, tone)


def oak():
    """The great old tree: a short heavy trunk, far boughs and a wide crown."""
    c = Canvas()
    limbs = (
        ([(0.1, 0.2, 0), (-0.05, 0.2, 1.4), (0.15, 0.2, 2.8), (-0.1, 0.2, 4.2), (-0.3, 0.2, 5.8)], [1.02, 0.62, 0.52, 0.38, 0.2]),
        ([(0.05, 0.1, 2.4), (-1.3, 0.1, 3.7), (-2.6, 0.1, 4.3), (-4.0, 0.1, 5.1)], [0.4, 0.28, 0.17, 0.07]),
        ([(0.1, 0.3, 2.9), (1.2, 0.3, 4.2), (2.0, 0.3, 4.9), (3.3, 0.3, 5.4)], [0.38, 0.27, 0.18, 0.08]),
        ([(-0.05, 0.6, 3.6), (0.5, 0.6, 5.2), (0.8, 0.6, 6.8)], [0.24, 0.16, 0.06]),
        ([(-1.9, 0.0, 4.0), (-2.2, 0.0, 5.3), (-2.0, 0.0, 6.3)], [0.14, 0.1, 0.05]),
    )
    for pts, radii in limbs:
        limb(c, pts, radii, shade_from=4.3, seg=11)
    for side, reach in ((-1, 1.9), (1, 1.5), (-0.4, 1.0), (0.5, 0.8)):
        limb(c, [(side * 0.4, -0.3, 0.75), (side * reach * 0.6, -0.4, 0.2), (side * reach, -0.4, 0.0)], [0.34, 0.17, 0.03], seg=7)
    bark_marks(c, 0.0, 0.3, 3.3, 0.45, 5)
    r = np.random.default_rng(1)
    for x, w in ((-1.5, 1.4), (1.3, 1.2), (0.2, 0.9)):
        grass_tuft(c, x, w, 0.5, r, -1.3)
    clumps = [
        (-4.3, 5.7, 1.45, -0.6), (-2.7, 6.4, 1.8, -1.1), (-4.0, 7.3, 1.4, 0.3), (-2.3, 8.3, 1.75, -0.2),
        (-0.2, 7.3, 1.9, -0.9), (-0.5, 9.4, 1.8, 0.2), (1.4, 8.7, 1.7, -0.6), (3.0, 7.5, 1.65, -0.8),
        (4.3, 6.2, 1.35, -0.4), (2.0, 6.2, 1.5, -1.3), (3.8, 8.4, 1.2, 0.5), (0.6, 10.2, 1.15, 0.6),
        (-3.2, 9.0, 1.0, 0.8), (-0.9, 5.7, 1.2, 0.9), (1.2, 5.6, 1.1, 1.0), (-5.2, 6.6, 0.85, 0.5),
    ]
    crown(c, clumps, 0.27, 7, dim=(13, 14))
    return c


def birch():
    c = Canvas()
    trunks = (
        ([(-0.1, 0, 0), (0.0, 0, 2.2), (-0.2, 0, 4.4), (-0.05, 0, 6.8), (-0.15, 0, 8.6)], [0.22, 0.17, 0.14, 0.09, 0.03]),
        ([(0.3, 0.3, 0), (0.75, 0.3, 2.0), (1.2, 0.3, 3.8), (1.25, 0.3, 5.8)], [0.14, 0.11, 0.07, 0.03]),
    )
    for pts, radii in trunks:
        limb(c, pts, radii, mat=PALE, shade_from=5.4)
    for x, z0, h in ((-1.0, 3.4, 1.4), (0.95, 5.1, 1.2), (-0.8, 5.0, 1.3)):
        limb(c, [(-0.1, 0.1, z0), (x * 0.6, 0.1, z0 + h * 0.6), (x, 0.1, z0 + h)], [0.06, 0.035, 0.02], mat=PALE, seg=6)
    r = np.random.default_rng(12)
    for x, z0, z1 in ((-0.1, 0.3, 4.6), (0.75, 0.8, 2.6)):
        for _ in range(int((z1 - z0) * 3)):
            z = r.uniform(z0, z1)
            u = x + r.uniform(-0.1, 0.1)
            w = r.uniform(0.05, 0.13)
            c.poly([(u - w, z), (u, z + 0.035), (u + w, z + 0.01), (u, z - 0.025)], -0.6, SHADE, BARK)
    for x, w in ((-0.4, 0.9), (0.55, 0.7)):
        grass_tuft(c, x, w, 0.36, r, -0.7)
    clumps = [
        (-1.25, 5.1, 0.8, -0.5), (-0.3, 5.9, 0.95, -0.8), (-1.1, 6.6, 0.85, 0.1), (0.4, 7.0, 1.0, -0.4),
        (-0.5, 7.7, 0.95, -0.2), (0.1, 8.7, 0.8, 0.2), (1.3, 6.1, 0.85, -0.7), (1.8, 5.1, 0.6, -0.3),
        (1.2, 7.7, 0.62, 0.3), (-1.55, 7.6, 0.45, 0.2), (-0.1, 9.4, 0.42, 0.3),
    ]
    crown(c, clumps, 0.14, 21, spread=0.5, squash=0.95, stray=1.6)
    return c


def bush(seed, clumps, leaf):
    c = Canvas()
    crown(c, clumps, leaf, seed, squash=0.9, stray=1.0)
    r = np.random.default_rng(seed)
    xs = [x for x, *_ in clumps]
    grass_tuft(c, (min(xs) + max(xs)) / 2, max(xs) - min(xs) + 0.9, 0.34, r, -1.4)
    return c


def boulder(c, centre, size, seed):
    """A faceted stone, flat where it sinks into the ground, mossed on top."""
    bm = bmesh.new()
    bmesh.ops.create_icosphere(bm, subdivisions=2, radius=1)
    r = np.random.default_rng(seed)
    cuts = unit(r.normal(size=(9, 3)))
    depth = r.uniform(0.62, 0.85, 9)
    for v in bm.verts:
        p = np.array(v.co)
        for n, d in zip(cuts, depth):
            over = p @ n - d
            if over > 0:
                p = p - n * over
        p = p * size
        p[2] = max(p[2], -centre[2])
        v.co = p + centre
    bm.verts.ensure_lookup_table()
    verts = np.array([v.co for v in bm.verts])
    faces = [[v.index for v in f.verts] for f in bm.faces]
    bm.free()
    c.solid(verts, faces, ROCK, level=(0.0, 0.5, 0.9))
    top = verts[:, 2].max()
    moss = Noise(seed)
    for f in faces:
        p = verts[f]
        n = unit(np.cross(p[1] - p[0], p[2] - p[0]))
        mid = p.mean(0)
        if n[1] > 0.2 or n[2] < 0.3 or (mid[2] - centre[2]) / size[2] + moss(mid[0] * 2.3, mid[1] * 2.3) * 0.3 < 0.55:
            continue
        for _ in range(6):
            w = r.dirichlet((1, 1, 1))
            at = w @ p
            s = r.uniform(0.05, 0.09)
            shape = leaf_shape(r, s, r.uniform(-0.6, 0.6)) * [1.5, 0.55] + [at[0], at[2] - (0.05 if r.random() < 0.3 else 0)]
            tones = [(SHADE, MID, LIT, HIGH)[int(np.searchsorted((0.05, 0.45, 0.93), n @ L + (at[2] - top + size[2]) * 0.1))] for L in LIGHTS]
            c.poly(np.vstack([[shape.mean(0)], shape, shape[:1]]), at[1] - 0.08, tones[0], LEAF, tones[1])


def rocks():
    c = Canvas()
    boulder(c, (-0.35, 0.3, 0.55), (1.05, 0.8, 0.95), 4)
    boulder(c, (0.8, -0.2, 0.28), (0.72, 0.6, 0.55), 9)
    boulder(c, (-1.25, -0.4, 0.16), (0.42, 0.4, 0.34), 15)
    boulder(c, (0.2, -0.75, 0.08), (0.28, 0.3, 0.2), 23)
    r = np.random.default_rng(3)
    for x, w in ((-1.55, 0.8), (-0.5, 0.7), (0.45, 0.6), (1.4, 0.7)):
        grass_tuft(c, x, w, 0.42, r, -1.25)
    return c


# name: builder, pixels tall in the atlas
SPRITES = {
    "pine-tall": (lambda: conifer(12.0, 2.5, 10, 0.2, 31, lean=0.1, tooth=0.34), 1000),
    "pine-short": (lambda: conifer(9.6, 2.7, 8, 0.15, 47, lean=-0.14, droop=0.72, tooth=0.38), 920),
    "fir": (lambda: conifer(11.0, 1.45, 14, 0.09, 8, droop=0.3, tooth=0.24, gap=0.9), 920),
    "tree": (oak, 960),
    "birch": (birch, 860),
    "bush": (lambda: bush(5, [(-0.75, 0.5, 0.62, -0.2), (0.05, 0.78, 0.82, -0.5), (0.85, 0.48, 0.6, -0.3), (-0.2, 1.15, 0.5, 0.3), (0.55, 1.0, 0.48, 0.2)], 0.15), 330),
    "shrub": (lambda: bush(17, [(-0.6, 0.38, 0.46, -0.3), (0.1, 0.5, 0.55, -0.5), (0.7, 0.72, 0.6, 0.1), (1.25, 0.36, 0.4, -0.2)], 0.11), 270),
    "rocks": (rocks, 330),
}

scene.render.engine = "BLENDER_EEVEE"
scene.eevee.taa_render_samples = 24
scene.render.film_transparent = True
scene.view_settings.view_transform = "Raw"
scene.render.dither_intensity = 0
scene.render.image_settings.file_format = "PNG"
scene.render.image_settings.color_mode = "RGBA"

cam = bpy.data.objects.new("cam", bpy.data.cameras.new("cam"))
cam.data.type = "ORTHO"
cam.rotation_euler = (pi / 2 - ELEVATION, 0, 0)
scene.collection.objects.link(cam)
scene.camera = cam


def load(path):
    im = bpy.data.images.load(path)
    im.colorspace_settings.name = "Non-Color"
    px = np.empty(im.size[0] * im.size[1] * 4, np.float32)
    im.pixels.foreach_get(px)
    px = px.reshape(im.size[1], im.size[0], 4)[::-1]
    bpy.data.images.remove(im)
    return px


def render(name, coll, tall):
    for other in scene.collection.children:
        other.hide_render = other != coll
    pts = np.array([v.co for ob in coll.objects for v in ob.data.vertices])
    up = pts[:, 2] * cos(ELEVATION) + pts[:, 1] * sin(ELEVATION)
    x0, x1 = pts[:, 0].min(), pts[:, 0].max()
    z0, z1 = up.min(), up.max()
    ppu = (tall - 4) / (z1 - z0)
    w, h = math.ceil((x1 - x0) * ppu) + 4, tall
    cx, cz = (x0 + x1) / 2, (z0 + z1) / 2
    scene.render.resolution_x, scene.render.resolution_y = w, h
    cam.data.ortho_scale = max(w, h) / ppu
    # the middle of the frame, 100 units back along the view
    cam.location = (cx, -100 * cos(ELEVATION) + cz * sin(ELEVATION), 100 * sin(ELEVATION) + cz * cos(ELEVATION))
    scene.render.filepath = os.path.join(TMP, name + ".png")
    bpy.ops.render.render(write_still=True)
    px = load(scene.render.filepath)
    # the right-lit picture again, with its own stacking
    restacked = False
    for ob in coll.objects:
        for v, d in zip(ob.data.vertices, ob.data.attributes["yr"].data):
            if abs(v.co.y - d.value) > 1e-4:
                v.co.y, restacked = d.value, True
    if restacked:
        bpy.ops.render.render(write_still=True)
        px[..., 2] = load(scene.render.filepath)[..., 2]
    # where the foot of the trunk stands, in pixels of the picture
    anchor = (w / 2 - cx * ppu, h / 2 + cz * ppu)
    return px, anchor, ppu


pictures = {}
for name, (build, tall) in SPRITES.items():
    pictures[name] = render(name, build().build(name), round(tall * SCALE))

# shelves, tallest first
places, x, y, shelf = {}, GUTTER, GUTTER, 0
for name, (px, _, _) in sorted(pictures.items(), key=lambda p: -p[1][0].shape[0]):
    h, w = px.shape[:2]
    if x + w + GUTTER > WIDTH:
        x, y, shelf = GUTTER, y + shelf + GUTTER, 0
    places[name] = (x, y)
    x, shelf = x + w + GUTTER, max(shelf, h)
height = math.ceil((y + shelf + GUTTER) / 64) * 64

atlas = np.zeros((height, WIDTH, 4), np.float32)
info = {"size": [WIDTH, height], "sprites": {}}
for name, (px, anchor, ppu) in pictures.items():
    x, y = places[name]
    h, w = px.shape[:2]
    atlas[y : y + h, x : x + w] = px
    info["sprites"][name] = {"x": x, "y": y, "w": w, "h": h, "ax": round(float(anchor[0]), 1), "ay": round(float(anchor[1]), 1)}
atlas[atlas[..., 3] == 0] = 0

png = os.path.join(TMP, "atlas.png")
out = bpy.data.images.new("atlas", WIDTH, height, alpha=True)
out.colorspace_settings.name = "Non-Color"
out.pixels.foreach_set(atlas[::-1].ravel())
out.filepath_raw, out.file_format = png, "PNG"
out.save()
os.makedirs(os.path.dirname(ATLAS), exist_ok=True)
subprocess.run(["cwebp", "-quiet", "-lossless", "-near_lossless", "60", "-z", "9", png, "-o", ATLAS], check=True)
with open(SIZES, "w") as f:
    json.dump(info, f, indent=2)
    f.write("\n")

if PREVIEW:
    # the tones as they might be coloured, lit from the left
    leaf = np.array([(0.14, 0.27, 0.27), (0.27, 0.44, 0.27), (0.48, 0.62, 0.28), (0.77, 0.79, 0.40)])
    ramps = np.stack([leaf, leaf * (1.25, 0.85, 0.85), leaf * (1.9, 1.5, 2.3), leaf * (1.45, 1.05, 1.7)]).clip(0, 1)
    a = atlas[..., 3:]
    for chan, path in ((0, PREVIEW), (2, PREVIEW.replace(".png", "-r.png"))):
        tone = np.rint(atlas[..., chan] * 3).astype(int).clip(0, 3)
        mat = np.rint(atlas[..., 1] * 3).astype(int).clip(0, 3)
        rgb = ramps[mat, tone] * a + np.array((0.62, 0.76, 0.9)) * (1 - a)
        show = bpy.data.images.new("show", WIDTH, height, alpha=True)
        show.colorspace_settings.name = "Non-Color"
        show.pixels.foreach_set(np.dstack([rgb, np.ones_like(a)]).astype(np.float32)[::-1].ravel())
        show.filepath_raw, show.file_format = path, "PNG"
        show.save()

for other in scene.collection.children:
    other.hide_render = False
# stood side by side, for whoever opens the file
for i, coll in enumerate(scene.collection.children):
    for ob in coll.objects:
        ob.location.x = i * 12
cam.location.y = -200
os.makedirs(os.path.dirname(BLEND), exist_ok=True)
bpy.ops.wm.save_as_mainfile(filepath=BLEND)
print("ATLAS", WIDTH, height, os.path.getsize(ATLAS))
