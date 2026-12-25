"""
Builds the props of the road for the WebGL world: chunky cel models in metres,
facing -Y here, which is toward the camera in the world.

    Blender -b --factory-startup -P blender/road.py [-- [--out DIR] house well ...]

Writes src/assets/road/props.glb (Blender's glTF exporter, then meshopt through
npx), src/world/models.json (run `pnpm format` after) and models/road.blend.
Naming models also renders a preview still of each into DIR.

blender/road_shore.py adds those of the Lantern Shore.
blender/road_camp.py, if present, adds models: it does `import road`, may add
TONES, and exposes BUILD, a dict of name to a function building with these
helpers, and PARTED, the moving pieces of a model as (name, function, parent,
pivot, extras).

props.glb has one node per model, its mesh in two primitives named by material:
`smooth` and `flat`. The flat one has no NORMAL, which in glTF means flat facets.
Beside position a vertex has _TONE, the index of its paint in models.json / 255,
_HULL, the way the ink line is pushed out (already y up), and _INK, the width of
the line. A moving piece's extra `about` is the point it turns about (`pivot` is a
name GLTFLoader keeps for itself).
"""

import json
import math
import os
import re
import struct
import subprocess
import sys
import tempfile
from contextlib import contextmanager
from math import cos, pi, radians, sin

import bmesh
import bpy
import numpy as np
from mathutils import Matrix, Vector

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
GLB = os.path.join(ROOT, "src/assets/road/props.glb")
META = os.path.join(ROOT, "src/world/models.json")
BLEND = os.path.join(ROOT, "models/road.blend")

CSS = open(os.path.join(ROOT, "src/styles.css")).read()


def palette(selector):
    i = CSS.index(selector + " {")
    j = CSS.index("\n}", i)
    return dict(re.findall(r"--([\w-]+):\s*(#[0-9a-fA-F]{6})\s*;", CSS[i:j]))


DAY = palette(":root")
NIGHT = {**DAY, **palette(":root[data-theme='night']")}

# material: (lit, shade): CSS variable names or #hex; a number darkens the lit one,
# a pair is (day, night). The shader tints shade again, hence the pale day shades.
TONES = {
    "plaster": ("plaster", ("#d9c3c4", "plaster-shade")),
    "plaster-dim": ("plaster-shade", 0.88),
    "timber": ("timber", ("#5a4038", 0.72)),
    "roof": ("roof", "roof-shade"),
    "roof-dark": ("roof-shade", 0.82),
    "slate": ("slate", "slate-shade"),
    "slate-dark": ("slate-shade", 0.82),
    "stone": (("#e6d6c2", "stone"), ("#c4b8bc", "stone-shade")),
    "stone-dim": ("stone-shade", 0.86),
    "crag": ("crag", "crag-shade"),
    "wood": ("wood", "wood-shade"),
    "trunk": ("trunk", "trunk-shade"),
    "dark": ("trunk-shade", 0.62),
    "glass": ("glass", 0.82),
    "leaf": ("tree-2", "tree-1"),
    "leaf-dark": ("tree-1", "tree-0"),
    "bloom-blue": ("flower-a", 0.76),
    "bloom-white": ("flower-b", 0.8),
    "bloom-gold": ("flower-d", 0.76),
    "bloom-red": ("#d9644a", 0.72),
    "gold": ("sign", 0.74),
    "cloth": (("#f6efe0", "#8f97aa"), ("#bdb4c8", "#636b80")),
}
# bright paint that would shine out of the night frame
NIGHT_DIM = {"bloom-red": 0.55, "bloom-gold": 0.55}
# these keep their lit colour, unshaded, at night
GLOW = {"glass"}
# glow at all hours; other glowing things only as it gets dark
BURNING = {"eye", "ember"}


def darken(hexc, k):
    return "#" + "".join(f"{round(int(hexc[i : i + 2], 16) * k):02x}" for i in (1, 3, 5))


def tones(name):
    out = []
    for night, pal in enumerate((DAY, NIGHT)):
        lit, shade = (t[night] if isinstance(t, tuple) else t for t in TONES[name])
        a = lit if lit.startswith("#") else pal[lit]
        if isinstance(shade, float):
            b = darken(a, shade)
        else:
            b = shade if shade.startswith("#") else pal[shade]
        k = NIGHT_DIM.get(name, 1) if night else 1
        out += [darken(a, k), darken(b, k)]
    return out


# ---------------------------------------------------------------- building

PARTS = []
ANCHORS = {}
STACK = [Matrix.Identity(4)]


@contextmanager
def at(x=0, y=0, z=0, turn=0, lean=0, tilt=0, scale=1):
    """Everything built inside is moved; turn is about Z, lean about Y, tilt about X (degrees)."""
    M = Matrix.Translation((x, y, z)) @ Matrix.Rotation(radians(turn), 4, "Z") @ Matrix.Rotation(radians(lean), 4, "Y") @ Matrix.Rotation(radians(tilt), 4, "X") @ Matrix.Scale(scale, 4)
    STACK.append(STACK[-1] @ M)
    try:
        yield
    finally:
        STACK.pop()


def world(p):
    """A point of the current frame, in the world's axes."""
    v = STACK[-1] @ Vector(p)
    return [round(v.x, 3), round(v.z, 3), round(-v.y, 3)]


def anchor(name, value):
    ANCHORS.setdefault(name, []).append(value)


def part(verts, faces, mat, ink=1.0, smooth=False):
    """A closed solid. `mat` is one material or one for each face."""
    bm = bmesh.new()
    vs = [bm.verts.new(STACK[-1] @ Vector(v)) for v in verts]
    names = [mat] * len(faces) if isinstance(mat, str) else mat
    used = sorted(set(names))
    for f, m in zip(faces, names):
        bm.faces.new([vs[i] for i in f]).material_index = used.index(m)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bmesh.ops.triangulate(bm, faces=bm.faces)
    bm.verts.index_update()
    bm.normal_update()
    V = np.array([v.co for v in bm.verts])
    F = np.array([[v.index for v in f.verts] for f in bm.faces])
    M = [used[f.material_index] for f in bm.faces]
    bm.free()
    PARTS.append((V, F, M, ink, smooth))


def loft(rings, mat, ink=1.0, smooth=False, caps=True):
    """Joins rings of equally many points; a ring of one point is a tip."""
    verts, idx = [], []
    for r in rings:
        idx.append(list(range(len(verts), len(verts) + len(r))))
        verts += list(r)
    faces = []
    for a, b in zip(idx, idx[1:]):
        n = max(len(a), len(b))
        for i in range(n):
            j = (i + 1) % n
            if len(a) == 1:
                faces.append([a[0], b[j], b[i]])
            elif len(b) == 1:
                faces.append([a[i], a[j], b[0]])
            else:
                faces.append([a[i], a[j], b[j], b[i]])
    if caps:
        faces += [r[::-1] if k == 0 else r for k, r in enumerate((idx[0], idx[-1])) if len(r) > 2]
    part(verts, faces, mat, ink, smooth)


def box(x0, x1, y0, y1, z0, z1, mat, ink=1.0, top=None):
    """top=(sx, sy) scales the upper face about its middle."""
    sx, sy = top or (1, 1)
    cx, cy, hx, hy = (x0 + x1) / 2, (y0 + y1) / 2, (x1 - x0) / 2, (y1 - y0) / 2
    corners = [(-1, -1), (1, -1), (1, 1), (-1, 1)]
    loft([[(cx + a * hx, cy + b * hy, z0) for a, b in corners], [(cx + a * hx * sx, cy + b * hy * sy, z1) for a, b in corners]], mat, ink)


def prism(profile, a0, a1, mat, axis="y", ink=1.0):
    """A polygon of (u, z) points, extruded along y (or x) from a0 to a1."""
    pos = (lambda u, z, a: (u, a, z)) if axis == "y" else (lambda u, z, a: (a, u, z))
    loft([[pos(u, z, a) for u, z in profile] for a in (a0, a1)], mat, ink)


def lathe(profile, mat, seg=10, ink=1.0, smooth=True, cx=0, cy=0, turn=0.0):
    """Rings of (radius, z); radius 0 closes to a tip."""
    rings = []
    for r, z in profile:
        if r <= 0:
            rings.append([(cx, cy, z)])
        else:
            rings.append([(cx + r * cos(2 * pi * i / seg + turn), cy + r * sin(2 * pi * i / seg + turn), z) for i in range(seg)])
    loft(rings, mat, ink, smooth)


def tube(pts, radii, mat, seg=7, ink=1.0, smooth=True):
    """Round bar through pts with a radius at each."""
    P = [Vector(p) for p in pts]
    if isinstance(radii, (int, float)):
        radii = [radii] * len(P)
    rings, up = [], Vector((0, 0, 1))
    for i, c in enumerate(P):
        t = (P[min(i + 1, len(P) - 1)] - P[max(i - 1, 0)]).normalized()
        ref = Vector((1, 0, 0)) if abs(t.dot(up)) > 0.9 else up
        a = t.cross(ref).normalized()
        b = t.cross(a)
        rings.append([tuple(c + (a * cos(2 * pi * j / seg) + b * sin(2 * pi * j / seg)) * radii[i]) for j in range(seg)])
    loft(rings, mat, ink, smooth)


def blob(c, r, mat, ink=0.6, sub=1, jitter=0.0, seed=0, smooth=False):
    """An icosphere with radii r, roughened by jitter."""
    bm = bmesh.new()
    bmesh.ops.create_icosphere(bm, subdivisions=sub, radius=1)
    bm.verts.index_update()
    rnd = np.random.default_rng(seed)
    r = (r, r, r) if isinstance(r, (int, float)) else r
    verts = [tuple(Vector(c) + Vector([v.co[i] * r[i] for i in range(3)]) * (1 + rnd.uniform(-jitter, jitter))) for v in bm.verts]
    faces = [[v.index for v in f.verts] for f in bm.faces]
    bm.free()
    part(verts, faces, mat, ink, smooth)


def beam(x0, z0, x1, z1, y, mat="timber", w=0.14, d=0.07, ink=0.45):
    """A board lying on a wall that faces -Y at `y`."""
    dx, dz = x1 - x0, z1 - z0
    k = w / 2 / math.hypot(dx, dz)
    nx, nz = -dz * k, dx * k
    prism([(x0 + nx, z0 + nz), (x1 + nx, z1 + nz), (x1 - nx, z1 - nz), (x0 - nx, z0 - nz)], y - d, y + 0.03, mat, ink=ink)


def roof(half, length, ridge_z, drop, mat, along="y", courses=6, th=0.16, sag=0.14, flare=0.22, lift=0.055, seed=0, stations=9, clusters=3, beside=0.3):
    """
    Two shingled slopes over a ridge running along `along`, `half` wide each side
    and falling `drop`. The ridge sags and the eaves kick up. `clusters` patches
    of single shingles go on each slope, the last one `beside` of the way along.
    Returns height(s, t): the top of the roof s of the way down the slope and t
    along the ridge.
    """
    r = np.random.default_rng(seed)
    dark = mat + "-dark"
    slope = math.hypot(half, drop)

    def height(s, t):
        return ridge_z - sag * (1 - (2 * t - 1) ** 2) - drop * s + flare * s**3

    def pos(u, v, z):
        return (v, u, z) if along == "y" else (u, v, z)

    for side in (-1, 1):
        wide = r.uniform(0.82, 1.18, courses)
        edges = np.concatenate([[0], np.cumsum(wide) / wide.sum()])
        jag = r.uniform(-0.1, 0.1, (stations, courses + 1)) / courses
        jag[:, 0] = jag[:, -1] = 0
        rise = np.full((stations, courses), lift)
        # a course line that fades out in places reads as paint, not as planks
        for i in range(courses - 1):
            gaps = r.choice(range(1, stations - 1), size=int(r.integers(1, 3)), replace=False)
            rise[gaps, i] = 0.004
        S = edges + jag
        rows, mats = [], []
        for k in range(stations):
            prof = [(0.0, 0.0)]
            for i in range(courses):
                prof.append((S[k, i + 1], rise[k, i]))
                if i < courses - 1:
                    prof.append((S[k, i + 1], 0.0))
            prof += [(S[k, i], -th) for i in range(courses, -1, -1)]
            t = k / (stations - 1)
            rows.append([pos((t - 0.5) * length, side * half * s, height(s, t) + dz) for s, dz in prof])
        n = len(rows[0])
        for i in range(n):
            mats.append(mat if i < 2 * courses - 1 and i % 2 == 0 else dark)
        verts = [p for row in rows for p in row]
        faces, names = [], []
        for k in range(stations - 1):
            for i in range(n):
                j = (i + 1) % n
                faces.append([k * n + i, k * n + j, (k + 1) * n + j, (k + 1) * n + i])
                names.append(mats[i])
        for base in (0, (stations - 1) * n):
            faces.append([base + i for i in range(n)])
            names.append(dark)
        part(verts, faces, names, 1.0, False)

        def surface(s, t):
            """A point on the painted face of this slope."""
            k = min(int(t * (stations - 1)), stations - 2)
            f = t * (stations - 1) - k

            def z(k):
                i = max(0, min(courses - 1, int(np.searchsorted(S[k], s)) - 1))
                a, b = S[k, i], S[k, i + 1]
                low = height(a, k / (stations - 1))
                high = height(b, k / (stations - 1)) + rise[k, i]
                return low + (high - low) * (s - a) / (b - a)

            return pos((t - 0.5) * length, side * half * s, z(k) * (1 - f) + z(k + 1) * f)

        def course_end(i, t):
            return float(np.interp(t * (stations - 1), range(stations), S[:, i + 1]))

        spots = [(courses - 1, r.uniform(0.12, 0.88)), (0, r.uniform(0.2, 0.8)), (courses // 2, beside)]
        for c, (i, middle) in enumerate(spots[:clusters]):
            w, tall = 0.28 / length, 0.3 / slope
            for row, count in enumerate((int(r.integers(3, 5)), int(r.integers(2, 4)))):
                end = course_end(i, middle) - row * tall
                for q in range(count):
                    t = middle + (q - (count - 1) / 2 + row * 0.15) * w * 1.08
                    if not w < t < 1 - w:
                        continue
                    slipped = 0.07 / slope if (c + q + row) % 7 == 3 else 0.0
                    low = min(1.0, end + slipped + r.uniform(-0.012, 0.012))
                    face = dark if (q + 2 * row + c) % 3 == 0 else mat
                    shingle(surface, low - tall, low, t - w / 2, t + w / 2, face, dark)

        eave = []
        teeth = max(4, round(length / 0.42))
        for k in range(2 * teeth + 1):
            t = k / (2 * teeth)
            hang = 0.02 if k % 2 == 0 else 0.11 + r.uniform(-0.02, 0.02)
            z = height(1, t)
            out = side * (half + 0.03)
            u = (t - 0.5) * length
            eave.append([pos(u, out, z + lift), pos(u, out + side * hang * 0.6, z - hang * 0.8), pos(u, out - side * 0.07, z - 0.02)])
        loft(eave, dark, ink=0.9)
    ridge = [pos((k / 6 - 0.5) * (length + 0.12), 0, height(0, k / 6) + 0.04) for k in range(7)]
    tube(ridge, [0.11, 0.1, 0.1, 0.1, 0.1, 0.1, 0.11], dark, seg=6, ink=0.8)
    return height


def shingle(surface, s0, s1, t0, t1, mat, edge):
    """One shingle proud of the roof: a wedge flush at its top, its lower edge lifted."""
    a, b = Vector(surface(s0, t0)), Vector(surface(s0, t1))
    c, d = Vector(surface(s1, t0)), Vector(surface(s1, t1))
    up = Vector((0, 0, 1))
    verts = [a + up * 0.004, b + up * 0.004, c + up * 0.045, d + up * 0.045, c - up * 0.01, d - up * 0.01]
    part([tuple(v) for v in verts], [[0, 1, 3, 2], [2, 3, 5, 4], [0, 2, 4], [1, 5, 3], [0, 4, 5, 1]], [mat, edge, edge, edge, edge], 0.0)


def chimney(x, y, z0, z1, w=0.5, lean=5.0, mat="stone-dim"):
    with at(x, y, z0):
        box(-w / 2, w / 2, -w / 2, w / 2, 0, (z1 - z0) * 0.6, mat)
        with at(z=(z1 - z0) * 0.55, lean=lean):
            h = (z1 - z0) * 0.45
            box(-w / 2, w / 2, -w / 2, w / 2, 0, h, mat, top=(0.9, 0.9))
            box(-w * 0.68, w * 0.68, -w * 0.68, w * 0.68, h - 0.02, h + 0.14, "stone")
            lathe([(w * 0.2, h + 0.1), (w * 0.24, h + 0.42)], "roof", seg=7, ink=0.7)
            anchor("chimney", world((0, 0, h + 0.45)))


def gem(c, r, mat, ink=0.0, turn=0.0):
    """Six points and eight faces: a leaf or a bloom at little cost. turn rolls it on the wall."""
    x, y, z = c
    a, b, h = (r, r, r) if isinstance(r, (int, float)) else r
    u, w = cos(turn), sin(turn)
    verts = [(x - a * u, y, z - a * w), (x + a * u, y, z + a * w), (x, y - b, z), (x, y + b, z), (x + h * w * 0.6, y, z - h * u), (x - h * w, y, z + h * u * 0.7)]
    faces = [[i, j, k] for i in (0, 1) for j in (2, 3) for k in (4, 5)]
    part(verts, faces, mat, ink)


def flowers(x, y, z, w, seed=0):
    """A window box, its front face toward -Y, hanging below z."""
    r = np.random.default_rng(seed)
    box(x - w / 2, x + w / 2, y - 0.2, y, z - 0.17, z, "wood", ink=0.6)
    n = max(3, int(w / 0.17))
    hedge = []
    for i in range(n + 2):
        px = x - w / 2 + min(max(i - 0.5, 0), n) * w / n
        k = 0.45 if i in (0, n + 1) else 1 + r.uniform(-0.3, 0.3)
        hedge.append([(px, y - 0.04, z - 0.01), (px, y - 0.24 * k, z - 0.01), (px, y - 0.18, z + 0.15 * k)])
    loft(hedge, "leaf", ink=0.35)
    for i in range(n):
        px = x - w / 2 + (i + 0.5) * w / n
        bloom = ("bloom-red", "bloom-white", "bloom-blue", "bloom-gold")[(seed + i // 2) % 4]
        gem((px + r.uniform(-0.04, 0.04), y - 0.21, z + 0.08 + r.uniform(-0.03, 0.05)), 0.065, bloom)
    for i in (-1, 1):
        gem((x + i * w * 0.33, y - 0.19, z - 0.17), (0.07, 0.05, 0.14), "leaf-dark")


def window(x, z, w, h, y, shutters=True, box_seed=None, arch=False):
    """In a wall facing -Y at `y`; z is the sill."""
    pts = [(x - w / 2, z), (x + w / 2, z)]
    if arch:
        pts += [(x + cos(pi * k / 6) * w / 2, z + h - w / 2 + sin(pi * k / 6) * w / 2) for k in range(7)]
    else:
        pts += [(x + w / 2, z + h), (x - w / 2, z + h)]
    prism(pts, y - 0.045, y + 0.05, "glass", ink=0.3)
    f = 0.09
    for side in (-1, 1):
        beam(x + side * (w + f) / 2, z - f, x + side * (w + f) / 2, z + h - (w / 2 if arch else 0), y, w=f, d=0.1)
    if arch:
        c = z + h - w / 2
        for k in range(6):
            a, b = pi * k / 6, pi * (k + 1) / 6
            R = (w + f) / 2
            beam(x + cos(a) * R, c + sin(a) * R, x + cos(b) * R, c + sin(b) * R, y, w=f, d=0.1)
    else:
        beam(x - w / 2 - f * 1.6, z + h + f / 2, x + w / 2 + f * 1.6, z + h + f / 2, y, w=f * 1.2, d=0.13)
    beam(x - w / 2 - f * 1.4, z - f / 2, x + w / 2 + f * 1.4, z - f / 2, y, w=f, d=0.14)
    beam(x, z, x, z + h, y, w=0.05, d=0.075, ink=0.0)
    beam(x - w / 2, z + h * 0.55, x + w / 2, z + h * 0.55, y, w=0.05, d=0.075, ink=0.0)
    if shutters:
        sw = w * 0.46
        for side in (-1, 1):
            hinge = x + side * (w / 2 + f)
            with at(hinge, y - 0.07, z, turn=-side * 14):
                a, b = sorted((0, side * sw))
                box(a, b, -0.035, 0.035, 0, h, "slate", ink=0.6)
                for k in (0.18, 0.78):
                    box(a + 0.03, b - 0.03, -0.055, -0.03, h * k, h * k + 0.06, "slate-dark", ink=0.0)
                blob(((a + b) / 2, -0.04, h * 0.5), (0.045, 0.02, 0.06), "dark", ink=0.0)
    if box_seed is not None:
        flowers(x, y - 0.02, z - f, w + 0.22, box_seed)


def door(x, w, h, y, z=0.0):
    """An arched plank door with a stone step."""
    def arch(wide, tall):
        c = z + tall - wide / 2
        return [(x - wide / 2, z), (x + wide / 2, z)] + [(x + cos(pi * k / 8) * wide / 2, c + sin(pi * k / 8) * wide / 2) for k in range(9)]

    prism(arch(w + 0.26, h + 0.13), y - 0.07, y + 0.05, "stone", ink=0.8)
    prism(arch(w, h), y - 0.1, y, "wood", ink=0.5)
    for k in (-0.25, 0, 0.25):
        beam(x + k * w, z + 0.02, x + k * w, z + h - w * 0.22, y - 0.09, "dark", w=0.025, d=0.022, ink=0.0)
    for k in (0.22, 0.62):
        beam(x - w / 2, z + h * k, x + w * 0.1, z + h * k, y - 0.1, "dark", w=0.06, d=0.025, ink=0.0)
    blob((x + w * 0.3, y - 0.13, z + h * 0.45), 0.055, "gold", ink=0.4)
    box(x - w / 2 - 0.25, x + w / 2 + 0.25, y - 0.45, y, z - 0.4, z + 0.08, "crag")


def barrel(x, y, r=0.32, h=0.8):
    lathe([(r * 0.82, -0.1), (r, h * 0.35), (r, h * 0.65), (r * 0.82, h)], "wood", seg=10, cx=x, cy=y)
    for z, k in ((0.15, 0.95), (0.66, 1.0)):
        lathe([(r * k + 0.015, h * z - 0.03), (r * k + 0.015, h * z + 0.05)], "dark", seg=10, cx=x, cy=y, ink=0.0)
    lathe([(r * 0.7, h - 0.02), (r * 0.7, h + 0.025)], "trunk", seg=10, cx=x, cy=y, ink=0.0)


def pebbles(spots, seed=1, mat="crag"):
    for i, (x, y, s) in enumerate(spots):
        blob((x, y, s * 0.35), (s * 1.25, s, s * 0.8), mat, ink=0.9, jitter=0.22, seed=seed + i)


def footing(x0, x1, y0, y1, z=0.35, seed=3):
    """A stone plinth running well into the ground, with a few proud stones."""
    box(x0, x1, y0, y1, -1.2, z, "crag")
    r = np.random.default_rng(seed)
    for k in range(int((x1 - x0) / 0.55)):
        x = x0 + 0.3 + k * 0.55 + r.uniform(-0.1, 0.1)
        blob((x, y0 + 0.02, r.uniform(0.02, z * 0.7)), (r.uniform(0.14, 0.26), 0.09, r.uniform(0.09, 0.15)), "stone-dim", ink=0.5, jitter=0.15, seed=k)


def ivy(x, y, z0, z1, seed=0, spread=0.28):
    r = np.random.default_rng(seed)
    for i in range(int((z1 - z0) / 0.16)):
        z = z0 + i * 0.16
        k = 1 - 0.6 * i * 0.16 / (z1 - z0)
        for _ in range(2):
            gem((x + r.uniform(-spread, spread) * k, y, z + r.uniform(-0.08, 0.08)), (r.uniform(0.12, 0.22) * k, 0.08, r.uniform(0.1, 0.17) * k), "leaf" if r.random() < 0.4 else "leaf-dark", ink=0.25, turn=r.uniform(-1.2, 1.2))


def house():
    """Tall and half-timbered, gable to the road."""
    footing(-2.3, 2.3, -2.0, 2.0, 0.4)
    box(-2.2, 2.2, -1.9, 1.9, 0.3, 2.4, "stone")
    for i, (x, z) in enumerate(((-1.9, 0.6), (-1.75, 1.0), (1.9, 2.0), (1.75, 0.7), (-0.2, 2.1), (-1.95, 1.9))):
        box(x - 0.18, x + 0.18, -1.93, -1.88, z, z + 0.17, "stone-dim", ink=0.3)
    # the jettied upper floor and its gable
    half, ridge, drop = 3.0, 7.15, 3.1
    under = lambda x: ridge - 0.3 - drop * abs(x) / half
    top = under(2.45)
    prism([(-2.45, 2.4), (2.45, 2.4), (2.45, top), (0, ridge - 0.3), (-2.45, top)], -2.2, 2.1, "plaster")
    for x in (-2.2, -1.1, 0, 1.1, 2.2):
        box(x - 0.09, x + 0.09, -2.19, -1.85, 2.2, 2.42, "timber", ink=0.5)
    y = -2.21
    beam(-2.52, 2.49, 2.52, 2.49, y, w=0.2, d=0.1)
    beam(-2.5, top - 0.03, 2.5, top - 0.03, y, w=0.17)
    for x in (-2.37, -0.78, 0.78, 2.37):
        beam(x, 2.5, x, top, y)
    for s in (-1, 1):
        beam(s * 2.33, 2.86, s * 2.03, 2.53, y, w=0.1)
        beam(s * 0.82, 2.86, s * 1.1, 2.53, y, w=0.1)
    beam(0, 5.75, 0, under(0), y, w=0.13)
    beam(-1.25, 5.65, 1.25, 5.65, y, w=0.13)
    for s in (-1, 1):
        beam(s * 0.72, top, s * 0.72, under(0.72), y, w=0.13)
        beam(s * 2.45, top - 0.05, 0, ridge - 0.34, y - 0.02, w=0.16, ink=0.3)
    window(-1.57, 2.98, 0.62, 0.85, -2.21, box_seed=1)
    window(1.57, 2.98, 0.62, 0.85, -2.21, box_seed=5)
    window(0, 2.95, 0.66, 0.95, -2.21, shutters=False, box_seed=2)
    window(0, 4.55, 0.55, 0.75, -2.21, box_seed=3, arch=True)
    door(0.85, 1.05, 1.95, -1.9, 0.2)
    window(-0.95, 1.0, 0.8, 0.85, -1.9, box_seed=4)
    for turn, seed in ((90, 8), (-90, 11)):
        with at(turn=turn):
            window(-0.7, 3.05, 0.6, 0.8, -2.45, box_seed=seed)
            window(0.9, 0.95, 0.6, 0.8, -2.2)
    with at(turn=0):
        roof(half, 5.0, ridge, drop, "roof", courses=6, sag=0.16, flare=0.3, seed=4)
    chimney(1.5, 0.7, 5.0, 7.55, 0.55, lean=7)
    ivy(-2.05, -1.95, 0.15, 2.2, seed=2)
    barrel(2.05, -2.3)


def cottage(mat="slate", mirror=1, seed=0):
    """Low, eaves to the road, a dormer in a big roof."""
    footing(-2.2, 2.2, -1.65, 1.65, 0.38, seed=7 + seed)
    box(-2.1, 2.1, -1.55, 1.55, 0.3, 2.65, "plaster")
    ridge, half, drop = 4.95, 2.2, 2.55
    for x0, x1 in ((-2.1, -1.98), (1.98, 2.1)):
        prism([(-1.55, 2.6), (1.55, 2.6), (0, ridge - 0.3)], x0, x1, "plaster", axis="x")
    y = -1.56
    beam(-2.14, 2.55, 2.14, 2.55, y, w=0.17, d=0.09)
    beam(-2.14 * mirror, 0.45, -0.75 * mirror, 0.45, y)
    beam(0.55 * mirror, 0.45, 2.14 * mirror, 0.45, y)
    for x in (-2.02, -0.72, 0.5, 2.02):
        beam(x * mirror, 0.4, x * mirror, 2.53, y)
    if seed:
        for s in (-1, 1):
            beam(s * 2.0, 2.07, s * 1.72, 2.46, y, w=0.09, ink=0.3)
    window(-1.35 * mirror, 0.95, 0.66, 0.82, y, box_seed=6 + seed)
    window(1.27 * mirror, 0.95, 0.66, 0.82, y, box_seed=9 + seed)
    door(-0.11 * mirror, 0.86, 1.85, -1.56, 0.12)
    for turn in (90, -90):
        with at(turn=turn):
            window(0, 1.0, 0.6, 0.8, -2.12, box_seed=12 if turn > 0 else None)
            beam(-1.55, 2.58, 1.55, 2.58, -2.12)
            beam(0, 2.58, 0, ridge - 0.45, -2.12)
    height = roof(half, 5.05, ridge, drop, mat, along="x", courses=5, sag=0.17, flare=0.24, seed=11 + seed, beside=0.5 - 0.13 * mirror)
    # dormer
    dx = 0.55 * mirror
    with at(dx, 0, 0):
        box(-0.52, 0.52, -1.5, -0.4, 2.95, 3.85, "plaster", ink=0.7)
        prism([(-0.52, 3.83), (0.52, 3.83), (0, 4.32)], -1.5, -0.4, "plaster")
        window(0, 3.23, 0.46, 0.52, -1.5, shutters=False)
        for s in (-1, 1):
            loft([[(s * 0.72, yy, 3.72), (s * 0.72, yy, 3.84), (0, yy, 4.52), (0, yy, 4.38)] for yy in (-1.76, -0.3)], mat, ink=0.9)
        tube([(0, -1.8, 4.5), (0, -0.3, 4.5)], 0.07, mat + "-dark", seg=6, ink=0.7)
    chimney(-1.3 * mirror, 0.45, height(0.2, 0.25) - 0.3, 5.4, 0.46, lean=-6 * mirror)
    barrel(2.42 * mirror, -1.3)
    if not seed:
        ivy(-2.0 * mirror, -1.58, 0.2, 2.0, seed=5)
    else:
        for i, x in enumerate((-2.45, -2.75, -2.55)):
            blob((x * mirror, -1.2 + i * 0.3, 0.2 + (i == 2) * 0.32), 0.24, "crag", jitter=0.12, seed=i)


def inn():
    """A long house with a hanging sign."""
    footing(-4.1, 4.1, -1.9, 1.9, 0.4, seed=9)
    box(-4.0, 4.0, -1.8, 1.8, 0.3, 2.4, "stone")
    box(-4.12, 4.12, -1.95, 1.9, 2.4, 4.15, "plaster")
    ridge, half, drop = 7.35, 2.55, 3.0
    for x0, x1 in ((-4.12, -4.0), (4.0, 4.12)):
        prism([(-1.95, 4.1), (1.9, 4.1), (0, ridge - 0.3)], x0, x1, "plaster", axis="x")
    y = -1.96
    beam(-4.2, 2.48, 4.2, 2.48, y, w=0.2, d=0.1)
    beam(-4.2, 4.05, 4.2, 4.05, y, w=0.17)
    for x in (-4.04, -2.7, -1.35, 0, 1.35, 2.7, 4.04):
        beam(x, 2.5, x, 4.05, y)
    # diagonals only in the bays without a window
    for a, b in ((-4.0, -2.75), (4.0, 2.75), (0.05, 1.3)):
        beam(a, 2.55, b, 4.0, y, w=0.1, ink=0.3)
    for i, x in enumerate((-3.37, -2.02, -0.68, 0.68, 2.02, 3.37)):
        if i in (1, 2, 4):
            window(x, 2.93, 0.56, 0.8, y, box_seed=13 + i)
        else:
            beam(x - 0.6, 3.3, x + 0.6, 3.3, y, w=0.09, ink=0.3)
    door(0.3, 1.35, 2.15, -1.8, 0.15)
    for i, x in enumerate((-2.9, -1.55, 2.15, 3.25)):
        window(x, 0.95, 0.6, 0.9, -1.8, shutters=i in (0, 3), arch=True)
    for turn in (90, -90):
        with at(turn=turn):
            window(0, 2.95, 0.6, 0.8, -4.13, box_seed=21)
            window(0, 1.0, 0.6, 0.85, -4.02)
    height = roof(half, 9.2, ridge, drop, "roof", along="x", courses=5, sag=0.2, flare=0.26, seed=23, stations=11, beside=0.5)
    for dx in (-2.0, 2.0):
        with at(dx, 0, 0):
            box(-0.55, 0.55, -1.85, -0.5, 5.0, 5.85, "plaster", ink=0.7)
            prism([(-0.55, 5.83), (0.55, 5.83), (0, 6.33)], -1.85, -0.5, "plaster")
            window(0, 5.23, 0.5, 0.55, -1.85, shutters=False)
            for s in (-1, 1):
                loft([[(s * 0.78, yy, 5.7), (s * 0.78, yy, 5.83), (0, yy, 6.55), (0, yy, 6.41)] for yy in (-2.12, -0.35)], "roof", ink=0.9)
            box(-0.07, 0.07, -2.16, -0.35, 6.47, 6.6, "roof-dark", ink=0.7)
    chimney(-3.0, 0.5, height(0.2, 0.17) - 0.3, 7.9, 0.62, lean=-5)
    chimney(2.9, 0.6, height(0.25, 0.8) - 0.3, 7.5, 0.46, lean=8)
    # hanging sign at the right of the door
    tube([(1.35, -1.9, 2.32), (1.35, -2.75, 2.36)], 0.045, "dark", seg=6)
    tube([(1.35, -1.9, 1.95), (1.35, -2.5, 2.32)], 0.03, "dark", seg=5, ink=0.6)
    for yy in (-2.32, -2.66):
        tube([(1.35, yy, 2.34), (1.35, yy, 2.14)], 0.012, "dark", seg=4, ink=0.0)
    box(1.31, 1.39, -2.76, -2.22, 1.66, 2.14, "wood")
    with at(1.35, -2.49, 1.9):
        for s in (-1, 1):
            blob((s * 0.05, 0, 0), (0.02, 0.14, 0.14), "gold", ink=0.4, sub=2)
    barrel(-3.9, -2.2)
    barrel(-3.35, -2.35, 0.26, 0.6)
    ivy(3.95, -1.85, 0.2, 2.3, seed=8, spread=0.35)


def windmill():
    lathe([(2.35, -1.2), (2.3, 0.35), (2.12, 0.5)], "crag", seg=12, smooth=False)
    lathe([(2.1, 0.4), (1.85, 3.0), (1.62, 5.8), (1.5, 8.1)], "plaster", seg=14)
    for i in range(14):
        a = i * 2.4
        z = 0.55 + (i % 3) * 0.28
        r = 2.1 - z * 0.09
        blob((r * cos(a), r * sin(a), z), (0.22, 0.22, 0.13), "stone-dim", ink=0.5, seed=i)
    # balcony ring and cap
    lathe([(1.5, 7.85), (1.82, 8.0), (1.82, 8.2), (1.55, 8.25)], "timber", seg=14, smooth=False)
    lathe([(1.95, 8.2), (1.9, 8.4), (1.55, 9.2), (0.95, 10.05), (0.35, 10.6), (0, 11.0)], "slate", seg=12, smooth=False)
    for k, (r, z) in enumerate(((1.93, 8.42), (1.6, 9.18), (1.0, 10.03))):
        lathe([(r + 0.03, z - 0.05), (r - 0.02, z + 0.07)], "slate-dark", seg=12, ink=0.0, smooth=False)
    tube([(0, 0, 10.9), (0, 0, 11.6)], 0.035, "dark", seg=5)
    blob((0, 0, 11.65), 0.11, "gold")
    door(0, 1.0, 1.95, -2.08, 0.2)
    window(-0.05, 3.3, 0.55, 0.75, -1.84, shutters=True, box_seed=30, arch=True)
    window(0.05, 5.6, 0.45, 0.65, -1.64, shutters=False, arch=True)
    for turn in (100, -100):
        with at(turn=turn):
            window(0, 4.2, 0.45, 0.65, -1.73, shutters=False, arch=True)
    tube([(0, -1.2, 8.55), (0, -2.3, 8.55)], 0.17, "timber", seg=8)
    anchor("hub", world((0, -2.35, 8.55)))


def sails():
    """Built about its hub; the world turns it round the axis toward the camera."""
    blob((0, -0.05, 0), (0.3, 0.24, 0.3), "timber", sub=2, ink=1.0, smooth=True)
    blob((0, -0.27, 0), 0.11, "gold")
    for k in range(4):
        with at(lean=45 + 90 * k):
            box(-0.07, 0.07, -0.09, 0.03, 0.2, 4.7, "wood", top=(0.6, 0.6))
            box(0.08, 0.95, -0.02, 0.012, 1.1, 4.5, "cloth", ink=0.6)
            for z in (1.1, 1.95, 2.8, 3.65, 4.5):
                box(-0.32, 1.02, -0.055, -0.015, z - 0.035, z + 0.035, "wood", ink=0.3)
            for x in (-0.3, 0.52, 0.99):
                box(x - 0.028, x + 0.028, -0.06, -0.025, 1.1, 4.5, "wood", ink=0.3)


def signpost():
    tube([(0, 0, -0.4), (0.015, 0, 1.0), (-0.02, 0, 2.0), (-0.01, 0, 2.82)], [0.115, 0.095, 0.085, 0.08], "trunk", seg=8)
    lathe([(0.16, 2.78), (0, 3.02)], "slate", seg=6, smooth=False, cx=-0.01)
    lathe([(0.1, 2.74), (0.1, 2.8)], "dark", seg=8, cx=-0.01, ink=0.0)
    wide, tall = 1.5, 0.37
    for i, (z, way, tilt) in enumerate(((2.45, 1, 2.0), (1.98, -1, -2.5), (1.51, 1, 1.0))):
        with at(way * 0.5, -0.12, z, lean=-tilt):
            h, w = tall / 2, wide / 2
            prism([(way * a, b) for a, b in ((-w, -h), (w - 0.2, -h - 0.015), (w + 0.04, 0), (w - 0.2, h + 0.015), (-w, h), (-w + 0.07, 0.05), (-w + 0.02, -0.06))], -0.035, 0.035, "wood")
            for s in (-1, 1):
                beam(way * (-w + 0.1), s * (h - 0.035), way * (w - 0.22), s * (h - 0.035), -0.035, "trunk", w=0.022, d=0.008, ink=0.0)
            for s in (-1, 1):
                blob((-way * 0.5 + s * 0.03, -0.045, s * 0.1), 0.022, "dark", ink=0.0)
            anchor("boards", {"at": world((-way * 0.03, -0.05, 0)), "size": [1.22, 0.29], "tilt": tilt, "points": way})
    pebbles(((-0.22, -0.1, 0.18), (0.18, -0.14, 0.13), (0.02, -0.25, 0.09), (0.32, 0.05, 0.1)))
    for i, (x, m) in enumerate(((-0.4, "bloom-blue"), (-0.32, "bloom-blue"), (0.42, "bloom-white"), (0.5, "bloom-blue"), (0.3, "bloom-white"))):
        blob((x, -0.2, 0.2 + 0.05 * (i % 2)), 0.045, m, ink=0.3)
        blob((x, -0.2, 0.07), (0.07, 0.05, 0.12), "leaf", ink=0.0)


def lantern_body(x, y, z):
    """A hanging lantern with its middle at z."""
    box(x - 0.11, x + 0.11, y - 0.11, y + 0.11, z - 0.15, z + 0.13, "glass", ink=0.4)
    for a in (-1, 1):
        for b in (-1, 1):
            box(x + a * 0.115 - 0.018, x + a * 0.115 + 0.018, y + b * 0.115 - 0.018, y + b * 0.115 + 0.018, z - 0.16, z + 0.14, "dark", ink=0.5)
    box(x - 0.15, x + 0.15, y - 0.15, y + 0.15, z - 0.2, z - 0.145, "dark")
    lathe([(0.22, z + 0.13), (0.07, z + 0.26), (0, z + 0.31)], "dark", seg=4, smooth=False, cx=x, cy=y, turn=pi / 4)
    anchor("lamp", world((x, y, z)))


def lantern():
    tube([(0, 0, -0.4), (0.02, 0, 1.0), (-0.01, 0, 1.9), (0.02, 0, 2.3)], [0.085, 0.065, 0.055, 0.05], "trunk", seg=7)
    tube([(0, 0, 2.2), (0.22, 0, 2.34), (0.42, 0, 2.27)], [0.035, 0.03, 0.025], "dark", seg=5)
    tube([(0, 0, 1.92), (0.2, 0, 2.28)], 0.022, "dark", seg=4, ink=0.5)
    tube([(0.41, 0, 2.28), (0.41, 0, 2.16)], 0.012, "dark", seg=4, ink=0.0)
    lantern_body(0.41, 0, 1.86)
    pebbles(((-0.14, -0.08, 0.13), (0.11, -0.1, 0.1), (0.02, 0.13, 0.09)), 4)


def well():
    lathe([(0.82, -0.4), (0.82, 0.66)], "crag", seg=12, smooth=False)
    lathe([(0.82, 0.66), (0.93, 0.68), (0.93, 0.82), (0.62, 0.82), (0.62, 0.45), (0.82, 0.45), (0.82, 0.66)], "stone-dim", seg=12, smooth=False)
    lathe([(0.6, 0.4), (0.6, 0.5)], "slate-dark", seg=12, ink=0.0)
    r = np.random.default_rng(4)
    for i in range(16):
        a = i * 2 * pi / 8 + (i // 8) * 0.4
        z = 0.16 + (i // 8) * 0.28
        blob((0.81 * cos(a), 0.81 * sin(a), z), (0.17, 0.17, 0.11), "crag" if r.random() < 0.6 else "stone-dim", ink=0.3, jitter=0.1, seed=i)
    for s in (-1, 1):
        box(s * 0.78 - 0.07, s * 0.78 + 0.07, -0.07, 0.07, 0.7, 2.05, "timber")
    tube([(-0.86, 0, 1.6), (0.86, 0, 1.6)], 0.075, "wood", seg=8)
    tube([(0.86, 0, 1.6), (1.04, 0, 1.6), (1.04, -0.12, 1.45)], 0.025, "dark", seg=5, ink=0.5)
    tube([(0.1, -0.09, 1.55), (0.1, -0.09, 1.2)], 0.012, "dark", seg=4, ink=0.0)
    lathe([(0.11, 0.95), (0.15, 1.2)], "wood", seg=9, cx=0.1, cy=-0.09)
    lathe([(0.158, 1.12), (0.158, 1.16)], "dark", seg=9, cx=0.1, cy=-0.09, ink=0.0)
    roof(0.85, 2.15, 2.6, 0.62, "slate", along="x", courses=3, th=0.08, sag=0.05, flare=0.09, seed=5, stations=6, clusters=0)
    for s in (-1, 1):
        prism([(-0.62, 2.03), (0.62, 2.03), (0, 2.52)], s * 0.78 - 0.05, s * 0.78 + 0.05, "wood", axis="x", ink=0.7)
    pebbles(((-1.0, -0.35, 0.16), (0.95, -0.55, 0.12)), 8)


def fence():
    """2.4 m along x; neighbours share the look of one long rail fence."""
    r = np.random.default_rng(12)
    for x in (-1.15, 0.05):
        lean = r.uniform(-5, 5)
        with at(x, 0, 0, lean=lean):
            box(-0.08, 0.08, -0.08, 0.08, -0.35, 0.98, "trunk", top=(0.8, 0.8))
            lathe([(0.1, 0.96), (0, 1.07)], "trunk", seg=4, smooth=False, turn=pi / 4)
    for z in (0.38, 0.73):
        za, zb, zc = (z + r.uniform(-0.05, 0.05) for _ in range(3))
        tube([(-1.24, -0.09, za), (-0.5, -0.1, zb - 0.025), (0.08, -0.09, zb)], [0.05, 0.047, 0.05], "wood", seg=6)
        tube([(0.0, -0.11, zb + 0.015), (0.6, -0.1, zc - 0.03), (1.24, -0.09, za)], [0.05, 0.047, 0.05], "wood", seg=6)


def wall():
    """A low dry-stone wall, 2.4 m along x."""
    r = np.random.default_rng(31)
    box(-1.18, 1.18, -0.18, 0.18, -0.5, 0.55, "crag", ink=0.8)
    for row, z in enumerate((0.13, 0.4)):
        x = -1.2
        while x < 1.12:
            w = min(r.uniform(0.28, 0.55), 1.2 - x)
            mat = ("crag", "stone-dim", "stone-dim")[int(r.integers(3))]
            blob((x + w / 2, r.uniform(-0.02, 0.02), z), (w * 0.57, 0.27, 0.17), mat, ink=0.5, jitter=0.14, seed=int(x * 90) + row * 7 + 200)
            x += w
    for i in range(6):
        blob((-1.0 + i * 0.4, 0, 0.62 + r.uniform(-0.02, 0.03)), (0.24, 0.27, 0.09), "stone-dim" if i % 3 else "crag", ink=0.8, jitter=0.1, seed=i + 40)
    for i, x in enumerate((-0.75, 0.55)):
        blob((x, -0.22, 0.6), (0.2, 0.1, 0.07), "leaf", ink=0.0, jitter=0.25, seed=i)


def wheel(x, y, z, r):
    """In the plane across x."""
    ring = [(x, y + r * cos(2 * pi * k / 14), z + r * sin(2 * pi * k / 14)) for k in range(15)]
    for a, b in zip(ring, ring[1:]):
        tube([a, b], 0.055, "trunk", seg=5, ink=0.9)
    for k in range(7):
        a = 2 * pi * k / 7 + 0.3
        tube([(x, y, z), (x, y + r * cos(a), z + r * sin(a))], 0.028, "wood", seg=4, ink=0.4)
    tube([(x - 0.1, y, z), (x + 0.1, y, z)], 0.1, "dark", seg=8)


def cart():
    """Side on to the road, shafts resting on the ground to the right."""
    with at(turn=90):
        for s in (-1, 1):
            wheel(s * 0.66, 0.15, 0.5, 0.5)
            box(s * 0.52 - 0.035, s * 0.52 + 0.035, -0.75, 1.0, 0.66, 0.98, "wood")
            tube([(s * 0.42, -0.7, 0.64), (s * 0.34, -1.75, 0.12)], 0.04, "trunk", seg=6)
            for y in (-0.7, 0.15, 0.95):
                box(s * 0.52 - 0.05, s * 0.52 + 0.05, y - 0.04, y + 0.04, 0.62, 1.04, "timber", ink=0.5)
        box(-0.52, 0.52, -0.75, 1.0, 0.6, 0.7, "trunk")
        for y in (-0.73, 0.98):
            box(-0.5, 0.5, y - 0.03, y + 0.03, 0.66, 0.95, "wood", ink=0.6)
        for i, (x, y, s) in enumerate(((-0.18, -0.35, 0.3), (0.2, 0.05, 0.27), (-0.1, 0.15, 0.22))):
            blob((x, y, 0.82 + s * 0.45 * (i == 2) * 2), (s, s * 1.1, s * 0.85), "cloth", ink=0.7, sub=2, jitter=0.05, seed=i)
        barrel_at = (0.08, 0.66)
        with at(z=0.68):
            barrel(*barrel_at, r=0.27, h=0.58)


def board():
    """The notice board; its planks are left blank for the page."""
    for s in (-1, 1):
        box(s * 1.02 - 0.08, s * 1.02 + 0.08, -0.07, 0.09, -0.4, 2.2, "trunk")
        prism([(s * 1.02 - 0.06, -0.1), (s * 1.02 + 0.06, -0.1), (s * 1.02 + 0.04, 0.7), (s * 1.02 - 0.04, 0.7)], -0.32, -0.04, "trunk", ink=0.7)
    r = np.random.default_rng(3)
    for i in range(4):
        z = 0.78 + i * 0.27
        box(-0.96 + r.uniform(-0.03, 0.03), 0.96 + r.uniform(-0.03, 0.03), -0.035 - r.uniform(0, 0.012), 0.04, z, z + 0.262, "wood", ink=0.5)
    anchor("panel", {"at": world((0, -0.055, 1.32)), "size": [1.84, 1.04]})
    box(-1.12, 1.12, -0.1, 0.1, 2.0, 2.14, "timber")
    roof(0.42, 2.55, 2.54, 0.34, "slate", along="x", courses=2, th=0.07, sag=0.06, flare=0.06, seed=9, stations=7, clusters=0)
    for s in (-1, 1):
        prism([(-0.3, 2.13), (0.3, 2.13), (0, 2.43)], s * 1.02 - 0.05, s * 1.02 + 0.05, "wood", axis="x", ink=0.7)
    pebbles(((-1.2, -0.12, 0.17), (-0.86, -0.24, 0.1), (1.1, -0.18, 0.15), (1.34, 0.02, 0.1)), 5)


def milestone():
    w = [(-0.2, -0.3), (0.2, -0.3), (0.19, 0.42), (0.13, 0.55), (0.0, 0.61), (-0.14, 0.54), (-0.19, 0.41)]
    with at(lean=4):
        prism(w, -0.11, 0.11, "stone-dim")
        prism([(-0.12, 0.32), (0.12, 0.32), (0.12, 0.37), (-0.12, 0.37)], -0.122, -0.1, "crag", ink=0.0)
        blob((-0.08, -0.02, 0.56), (0.13, 0.13, 0.06), "leaf", ink=0.0, jitter=0.2)
    pebbles(((0.27, -0.07, 0.11), (-0.3, -0.02, 0.08)), 2)
    for i, x in enumerate((-0.24, 0.1, 0.22)):
        blob((x, -0.15, 0.08), (0.08, 0.06, 0.13), "leaf-dark" if i else "leaf", ink=0.0, jitter=0.25, seed=i)


BUILD = {
    "signpost": signpost,
    "lantern": lantern,
    "house": house,
    "cottage": cottage,
    "cottage-red": lambda: cottage("roof", -1, 1),
    "inn": inn,
    "windmill": windmill,
    "sails": sails,
    "well": well,
    "fence": fence,
    "wall": wall,
    "cart": cart,
    "board": board,
    "milestone": milestone,
}

# ---------------------------------------------------------------- export


def shell(V, F):
    """Angle-weighted normal at each point, shared by points in the same place."""
    out = {}
    keys = [tuple(k) for k in np.round(V * 1000).astype(int)]
    for f in F:
        p = V[f]
        n = np.cross(p[1] - p[0], p[2] - p[0])
        n /= np.linalg.norm(n) or 1
        for i in range(3):
            a, b = p[(i + 1) % 3] - p[i], p[(i + 2) % 3] - p[i]
            c = np.dot(a, b) / ((np.linalg.norm(a) * np.linalg.norm(b)) or 1)
            out[keys[f[i]]] = out.get(keys[f[i]], 0) + n * math.acos(max(-1, min(1, c)))
    return [out.get(k, np.zeros(3)) for k in keys]


def corner_normals(V, F, limit=cos(radians(42))):
    """Per face corner, smoothed only across faces that meet at a soft angle."""
    N = np.cross(V[F[:, 1]] - V[F[:, 0]], V[F[:, 2]] - V[F[:, 0]])
    U = N / np.maximum(np.linalg.norm(N, axis=1, keepdims=True), 1e-12)
    touching = {}
    for i, f in enumerate(F):
        for v in f:
            touching.setdefault(v, []).append(i)
    out = np.zeros((len(F), 3, 3))
    for i, f in enumerate(F):
        for k, v in enumerate(f):
            s = sum(N[j] for j in touching[v] if np.dot(U[i], U[j]) > limit)
            out[i, k] = s / (np.linalg.norm(s) or 1)
    return out


def axes(v):
    """Blender's z up to the y up of glTF."""
    return (float(v[0]), float(v[2]), float(-v[1]))


KINDS = ("flat", "smooth")


def kind(name):
    """The two materials only say how a primitive is shaded."""
    return bpy.data.materials.get(name) or bpy.data.materials.new(name)


PAINTS = {}


def bake(name, pivot=(0, 0, 0)):
    """The parts built since the last call, as one object about `pivot`."""
    verts, faces, mats, kinds, normals, hulls, tone, inks = [], [], [], [], [], [], [], []
    names = list(TONES)
    for V, F, M, ink, smooth in PARTS:
        hull = shell(V, F)
        area = np.cross(V[F[:, 1]] - V[F[:, 0]], V[F[:, 2]] - V[F[:, 0]])
        length = np.linalg.norm(area, axis=1)
        corners = corner_normals(V, F) if smooth else np.repeat((area / np.maximum(length, 1e-12)[:, None])[:, None], 3, 1)
        # a vertex has one paint, so corners of two paints are not shared
        first = {}
        for i, f in enumerate(F):
            if length[i] <= 1e-9:
                continue
            face = []
            for v in f:
                key = (M[i], int(v))
                if key not in first:
                    first[key] = len(verts)
                    verts.append(tuple(V[v] - np.array(pivot)))
                    hulls.extend(axes(hull[v] / (np.linalg.norm(hull[v]) or 1)))
                    tone.append(names.index(M[i]) / 255)
                    inks.append(float(ink))
                face.append(first[key])
            faces.append(face)
            mats.append(M[i])
            kinds.append(int(smooth))
            normals += [tuple(float(c) for c in n) for n in corners[i]]
    PARTS.clear()

    me = bpy.data.meshes.new(name + "-mesh")
    me.from_pydata(verts, [], faces)
    for k in KINDS:
        me.materials.append(kind(k))
    me.polygons.foreach_set("material_index", kinds)
    me.polygons.foreach_set("use_smooth", [True] * len(faces))
    me.attributes.new("_TONE", "FLOAT", "POINT").data.foreach_set("value", tone)
    me.attributes.new("_HULL", "FLOAT_VECTOR", "POINT").data.foreach_set("vector", hulls)
    me.attributes.new("_INK", "FLOAT", "POINT").data.foreach_set("value", inks)
    me.normals_split_custom_set(normals)
    ob = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(ob)
    ob["part"] = 1
    PAINTS[name] = mats
    print(f"{name:14} {len(verts):6} verts {len(faces):6} tris")
    return ob


def strip_normals(path):
    """Drops NORMAL from the flat primitives, so that their corners can be welded."""
    data = open(path, "rb").read()
    size = struct.unpack_from("<I", data, 12)[0]
    gltf = json.loads(data[20 : 20 + size])
    for mesh in gltf["meshes"]:
        for primitive in mesh["primitives"]:
            if gltf["materials"][primitive["material"]]["name"] == "flat":
                del primitive["attributes"]["NORMAL"]
    text = json.dumps(gltf, separators=(",", ":")).encode()
    text += b" " * (-len(text) % 4)
    rest = data[20 + size :]
    with open(path, "wb") as f:
        f.write(struct.pack("<4sIIII", b"glTF", 2, 20 + len(text) + len(rest), len(text), 0x4E4F534A) + text + rest)


def export(parted):
    anchors, obs, pivots = {}, {}, {}
    for name, build in BUILD.items():
        ANCHORS.clear()
        build()
        anchors[name] = {"anchors": dict(ANCHORS)}
        obs[name] = bake(name)
    for name, build, parent, pivot, extras in parted:
        build()
        ob = obs[name] = bake(name, pivot)
        ob.parent = obs[parent]
        ob.location = Vector(pivot) - Vector(pivots.get(parent, (0, 0, 0)))
        ob["about"] = axes(pivot)
        for key, value in extras.items():
            ob[key] = value
        pivots[name] = pivot

    os.makedirs(os.path.dirname(GLB), exist_ok=True)
    with tempfile.TemporaryDirectory() as tmp:
        raw, welded = os.path.join(tmp, "raw.glb"), os.path.join(tmp, "welded.glb")
        bpy.ops.export_scene.gltf(filepath=raw, export_format="GLB", export_yup=True, export_attributes=True, export_extras=True, export_materials="EXPORT", export_animations=False, export_texcoords=False)
        strip_normals(raw)
        cli = ["npx", "-y", "@gltf-transform/cli@4"]
        subprocess.run([*cli, "weld", raw, welded], check=True)
        subprocess.run([*cli, "meshopt", welded, GLB, "--level", "medium", "--quantize-normal", "8", "--quantize-generic", "8"], check=True)
        print(f"props.glb {os.path.getsize(GLB) / 1024:.0f} KB (unpacked {os.path.getsize(raw) / 1024:.0f} KB)")
    with open(META, "w") as f:
        meta = {"materials": {n: tones(n) for n in TONES}, "glow": sorted(GLOW), "models": anchors}
        json.dump(meta, f, separators=(",", ":"))
    return obs


# ---------------------------------------------------------------- preview


def linear(hexc):
    def ch(c):
        return c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4

    return (*(ch(int(hexc[i : i + 2], 16) / 255) for i in (1, 3, 5)), 1)


def paint(m, lit, shade):
    nt = m.node_tree
    nt.nodes.clear()
    diff = nt.nodes.new("ShaderNodeBsdfDiffuse")
    rgb = nt.nodes.new("ShaderNodeShaderToRGB")
    ramp = nt.nodes.new("ShaderNodeValToRGB")
    ramp.color_ramp.interpolation = "CONSTANT"
    ramp.color_ramp.elements[0].color = linear(shade)
    ramp.color_ramp.elements[1].color = linear(lit)
    ramp.color_ramp.elements[1].position = 0.12
    emit = nt.nodes.new("ShaderNodeEmission")
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    for a, b in ((diff, rgb), (rgb, ramp), (ramp, emit), (emit, out)):
        nt.links.new(a.outputs[0], b.inputs[0])
    return m


def repaint(obs):
    """Swaps the exported materials' looks for flat cel ones, and lays the models out."""
    paints = {}
    for name in TONES:
        t = tones(name)
        paints[name] = paint(bpy.data.materials.new(name), t[0], t[1])
    for name, ob in obs.items():
        used = sorted(set(PAINTS[name]))
        ob.data.materials.clear()
        for n in used:
            ob.data.materials.append(paints[n])
        ob.data.polygons.foreach_set("material_index", [used.index(m) for m in PAINTS[name]])
    ink = paint(bpy.data.materials.new("ink"), "#33261f", "#33261f")
    ink.use_backface_culling = True
    # the .blend shows what the chest hides
    obs["chest-lid"].rotation_euler.x = radians(-56)
    x = 0.0
    for ob in obs.values():
        if ob.parent:
            continue
        bpy.context.view_layer.update()
        half = ob.dimensions.x / 2 + 0.6
        ob.location.x = x + half
        x += 2 * half
    return ink


def preview(obs, ink, names, folder):
    scene = bpy.context.scene
    scene.render.engine = "BLENDER_EEVEE"
    scene.view_settings.view_transform = "Standard"
    scene.render.resolution_x = scene.render.resolution_y = 800
    sky = bpy.data.worlds.new("sky")
    scene.world = sky
    bg = sky.node_tree.nodes["Background"]
    bg.inputs[0].default_value = linear("#cfe2ea")
    sun = bpy.data.objects.new("sun", bpy.data.lights.new("sun", "SUN"))
    sun.data.energy = 3
    sun.rotation_euler = (radians(48), 0, radians(-42))
    scene.collection.objects.link(sun)
    cam = bpy.data.objects.new("cam", bpy.data.cameras.new("cam"))
    scene.collection.objects.link(cam)
    scene.camera = cam
    cam.data.lens = 85
    os.makedirs(folder, exist_ok=True)
    for name in names:
        root = obs[name]
        shown = [root, *root.children_recursive]
        for ob in obs.values():
            ob.hide_render = ob not in shown
        bpy.context.view_layer.update()
        box = [ob.matrix_world @ Vector(c) for ob in shown for c in ob.bound_box]
        lo = Vector([min(p[i] for p in box) for i in range(3)])
        hi = Vector([max(p[i] for p in box) for i in range(3)])
        target, reach = (lo + hi) / 2, (hi - lo).length
        way = Vector((sin(radians(24)) * cos(radians(11)), -cos(radians(24)) * cos(radians(11)), sin(radians(11))))
        cam.location = target + way * reach * 2.25
        cam.rotation_euler = (-way).to_track_quat("-Z", "Y").to_euler()
        px = reach / 620
        mods = []
        for ob in shown:
            mod = ob.modifiers.new("ink", "SOLIDIFY")
            mod.thickness, mod.offset, mod.use_flip_normals, mod.use_rim = px * 1.4, 1, True, False
            mod.material_offset = len(ob.data.materials)
            ob.data.materials.append(ink)
            mods.append(mod)
        sun.data.use_shadow = True
        scene.render.filepath = os.path.join(folder, f"{name}.png")
        bpy.ops.render.render(write_still=True)
        for ob, mod in zip(shown, mods):
            ob.modifiers.remove(mod)
            ob.data.materials.pop()


def main():
    args = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else []
    folder = os.path.join(tempfile.gettempdir(), "road")
    if "--out" in args:
        i = args.index("--out")
        folder = args[i + 1]
        del args[i : i + 2]
    bpy.ops.wm.read_factory_settings(use_empty=True)
    parted = []
    here = os.path.dirname(os.path.abspath(__file__))
    if os.path.exists(os.path.join(here, "road_camp.py")):
        sys.modules["road"] = sys.modules[__name__]
        sys.path.insert(0, here)
        sys.dont_write_bytecode = True
        import road_camp

        BUILD.update(road_camp.BUILD)
        BUILD.update(__import__("road_ruins").BUILD)
        parted = road_camp.PARTED
        import road_shore

        BUILD.update(road_shore.BUILD)
    obs = export(parted)
    ink = repaint(obs)
    os.makedirs(os.path.dirname(BLEND), exist_ok=True)
    bpy.ops.wm.save_as_mainfile(filepath=BLEND, compress=True)
    if args:
        preview(obs, ink, list(BUILD) if args == ["all"] else args, folder)


if __name__ == "__main__":
    main()
