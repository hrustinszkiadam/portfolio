"""The ruin in the pine wood and the camp on the hill. Loaded by road.py, which exports them."""

from math import cos, pi, radians, sin

import numpy as np
from mathutils import Vector

import road
from road import at, blob, box, gem, lathe, loft, part, pebbles, prism, tube

road.TONES.update(
    {
        "moss": (("#a7bd55", "tree-2"), ("#7d9a4a", "tree-1")),
        "leather": (("#8a5636", "wood-shade"), ("#66402c", "trunk-shade")),
        "iron": (("#4a4f66", "#2a2f48"), ("#3a3c55", "#1c2036")),
        "tongue": (("#e8707c", "#8c4a68"), ("#c2546a", "#6c3452")),
        "gullet": (("#4a1f33", "#2a1428"), ("#2e1226", "#180a1a")),
        "tooth": (("#fffdf2", "#d5d8ee"), ("#fff4e4", "#aeb4d6")),
        "eye": (("#fff27a", "#fff27a"), ("#ffe98a", "#ffe060")),
        "ember": (("#ffa63d", "#ff9a3c"), ("#f4702c", "#e2622a")),
        "hollow": (("crag-shade", "#3a4268"), ("crag-shade", "#2a3052")),
        # the ruin's night shade is paler than the village stone, or it sinks into the pines
        "ruin": (("#e6d6c2", "stone"), ("#c4b8bc", "#7683a6")),
        "ruin-dim": (("stone-shade", "#6d7a9e"), (0.86, "#616d92")),
        # gold's own shade turns olive under the green shade tint
        "brass": ("sign", ("#a8612a", 0.74)),
    }
)
road.GLOW.update({"eye", "ember"})

# ---------------------------------------------------------------- stone and leaf


def cut_stone(corner, mat, bevel=0.07, ink=0.8, rough=0.0, seed=0):
    """A block with chamfered edges from corner(i, j, k), so its upper rims catch the light."""
    r = np.random.default_rng(seed)
    C = {(i, j, k): Vector(corner(i, j, k)) + Vector(r.uniform(-rough, rough, 3)) for i in (0, 1) for j in (0, 1) for k in (0, 1)}
    verts, index = [], {}
    for key, c in C.items():
        steps = []
        for axis in range(3):
            other = list(key)
            other[axis] ^= 1
            edge = C[tuple(other)] - c
            steps.append(edge.normalized() * min(bevel, edge.length * 0.3))
        for axis in range(3):
            index[key, axis] = len(verts)
            verts.append(c + sum((s for a, s in enumerate(steps) if a != axis), Vector()))
    faces = []
    ring = ((0, 0), (1, 0), (1, 1), (0, 1))
    for axis in range(3):
        u, v = [a for a in range(3) if a != axis]
        for side in (0, 1):
            face = []
            for a, b in ring:
                key = [0, 0, 0]
                key[axis], key[u], key[v] = side, a, b
                face.append(index[tuple(key), axis])
            faces.append(face)
        for a, b in ring:
            ends = []
            for t in (0, 1):
                key = [0, 0, 0]
                key[axis], key[u], key[v] = t, a, b
                ends.append(tuple(key))
            faces.append([index[ends[0], u], index[ends[1], u], index[ends[1], v], index[ends[0], v]])
    faces += [[index[key, axis] for axis in range(3)] for key in C]
    part([tuple(v) for v in verts], faces, mat, ink)


def stone(x0, x1, y0, y1, z0, z1, mat="stone", **kw):
    cut_stone(lambda i, j, k: ((x0, x1)[i], (y0, y1)[j], (z0, z1)[k]), mat, **kw)


def clump(c, r, seed=0, n=5, mat="moss", under="leaf-dark"):
    """A cushion of leaves: dark skirt below, light crowns above."""
    g = np.random.default_rng(seed)
    x, y, z = c
    blob((x, y, z - r * 0.12), (r * 1.15, r * 0.8, r * 0.42), under, ink=0.6, jitter=0.28, seed=seed)
    for i in range(n):
        a = i * 2.4 + g.uniform(0, 1)
        d = r * g.uniform(0.25, 0.8)
        s = r * g.uniform(0.38, 0.62)
        blob((x + cos(a) * d, y + sin(a) * d * 0.55, z + r * g.uniform(0.02, 0.3)), (s, s * 0.85, s * 0.62), mat if i % 3 else "leaf", ink=0.5, jitter=0.22, seed=seed * 31 + i)


def leaf(c, s, mat, turn):
    gem(c, (s, s * 0.55, s * 0.72), mat, ink=0.3, turn=turn)


def strand(x, y, z, length, seed=0, sway=0.14, size=0.13):
    """Ivy hanging free: a stem with leaves that shrink toward its end."""
    g = np.random.default_rng(seed)
    n = max(3, int(length / 0.17))
    pts = [(x + sin(i * 0.7 + seed) * sway * i / n, y + g.uniform(-0.03, 0.03), z - length * i / n) for i in range(n + 1)]
    tube(pts, 0.018, "leaf-dark", seg=4, ink=0.0)
    for i, p in enumerate(pts):
        k = 1.15 - 0.6 * i / n
        side = 1 if i % 2 else -1
        leaf((p[0] + side * size * 0.6 * k, p[1] - 0.02, p[2]), size * k, "moss" if g.random() < 0.3 else "leaf" if i % 2 else "leaf-dark", side * g.uniform(0.3, 1.1))


def creeper(y, path, seed=0, size=0.15, spread=0.22):
    """Ivy climbing a wall that faces -Y, along (x, z) points."""
    g = np.random.default_rng(seed)
    for (ax, az), (bx, bz) in zip(path, path[1:]):
        tube([(ax, y, az), (bx, y, bz)], 0.022, "trunk", seg=4, ink=0.0)
        steps = max(2, int(((bx - ax) ** 2 + (bz - az) ** 2) ** 0.5 / 0.11))
        for i in range(steps):
            t = (i + 0.5) / steps
            for _ in range(2):
                p = (ax + (bx - ax) * t + g.uniform(-spread, spread), y - g.uniform(0.02, 0.09), az + (bz - az) * t + g.uniform(-spread, spread) * 0.7)
                s = size * g.uniform(0.65, 1.2)
                leaf(p, s, "leaf-dark" if g.random() < 0.55 else "leaf", g.uniform(-1.3, 1.3))


def ivy(radius, path, seed=0, size=0.13):
    """Ivy wound round a shaft, in clumps, along (degrees round it, z) points."""
    g = np.random.default_rng(seed)
    for (a0, z0), (a1, z1) in zip(path, path[1:]):
        tube([(radius * sin(radians(a)), -radius * cos(radians(a)), z) for a, z in ((a0, z0), ((a0 + a1) / 2, (z0 + z1) / 2), (a1, z1))], 0.022, "trunk", seg=4, ink=0.0)
        for t, many in ((0.2, int(g.integers(5, 9))), (0.75, int(g.integers(1, 6)))):
            for _ in range(many):
                with at(turn=a0 + (a1 - a0) * t + g.uniform(-26, 26)):
                    p = (0, -radius - g.uniform(0.02, 0.07), z0 + (z1 - z0) * t + g.uniform(-0.15, 0.15))
                    leaf(p, size * g.uniform(0.6, 1.4), "leaf-dark" if g.random() < 0.55 else "leaf", g.uniform(-1.3, 1.3))


def tuft(x, y, s, seed=0, mat="leaf"):
    g = np.random.default_rng(seed)
    for i in range(5):
        dx, h = (i - 2) * s * 0.35, s * g.uniform(0.7, 1.3)
        loft([[(x + dx - s * 0.12, y, -0.05), (x + dx + s * 0.12, y, -0.05), (x + dx, y - s * 0.1, -0.05)], [(x + dx * 1.9, y - g.uniform(0, s * 0.3), h)]], mat if i % 2 else "leaf-dark", ink=0.0)


def flower(x, y, z, s=0.05, mat="bloom-blue", stem=0.2):
    if stem:
        tube([(x, y, z - stem), (x, y, z)], 0.008, "leaf-dark", seg=3, ink=0.0)
    for i in range(5):
        a = 2 * pi * i / 5 + x * 7
        gem((x + cos(a) * s * 0.75, y, z + sin(a) * s * 0.75), (s * 0.62, s * 0.3, s * 0.62), mat, turn=a)
    gem((x, y - s * 0.3, z), s * 0.38, "bloom-gold")


# ---------------------------------------------------------------- the ruin


def block(x0, x1, y0, y1, z0, z1, mat="ruin", seed=0, chip=0.0, bevel=0.1, ink=0.85, rough=0.025):
    """A massive stone; `chip` knocks that many meters off one of its upper front corners."""
    hit = seed % 2
    way = (chip if hit == 0 else -chip, chip * 0.6, -chip * 0.8)

    def corner(i, j, k):
        p = ((x0, x1)[i], (y0, y1)[j], (z0, z1)[k])
        if chip and i == hit and j == 0 and k == 1:
            return tuple(a + b for a, b in zip(p, way))
        return p

    cut_stone(corner, mat, bevel=bevel, ink=ink, rough=rough, seed=seed)


def mortar(y, lines):
    """A few dark joints on a flat wall that faces -Y at `y`: (x0, x1, z) courses."""
    for i, (x0, x1, z) in enumerate(lines):
        box(x0, x1, y - 0.03, y + 0.02, z, z + 0.06, "crag", ink=0.0)
        x = x0 + (x1 - x0) * (0.25 + 0.5 * (i % 2))
        box(x, x + 0.055, y - 0.03, y + 0.02, z - 0.62, z, "crag", ink=0.0)


def drape(x, y, z, w, h, seed=0, leaves=7):
    """Ivy spilling over an edge at (x, z) on a face toward -Y: a mat, and tails that taper."""
    g = np.random.default_rng(seed)
    mat = [(-0.62, 0.0), (-0.38, 0.2), (-0.08, 0.1), (0.16, 0.24), (0.45, 0.08), (0.6, -0.06), (0.3, -0.22), (0.05, -0.12), (-0.2, -0.3), (-0.45, -0.16)]
    prism([(x + u * w, z + v * w * 0.8) for u, v in mat], y - 0.12, y - 0.06, "leaf-dark", ink=0.5)
    for i, (dx, k, half) in enumerate(((-0.28, 1.0, 0.24), (0.1, 0.62, 0.2), (0.38, 0.36, 0.14))):
        cx, hw, drop = x + dx * w, half * w, h * k * g.uniform(0.85, 1.05)
        lean = g.uniform(-0.12, 0.12) * w
        side = [(-1.0, 0.0), (-0.62, 0.28), (-0.82, 0.38), (-0.36, 0.66), (-0.48, 0.74), (0.0, 1.0), (0.3, 0.7), (0.2, 0.6), (0.7, 0.42), (0.52, 0.32), (1.0, 0.0)]
        prism([(cx + u * hw + lean * t, z - t * drop) for u, t in side], y - 0.08 + 0.02 * i, y - 0.04 + 0.02 * i, "leaf-dark" if i == 1 else "leaf", ink=0.45)
        for j in range(max(2, leaves // 3)):
            t = (j + g.uniform(0.2, 0.8)) / max(2, leaves // 3)
            p = (cx + lean * t + (1 if (i + j) % 2 else -1) * hw * (1 - t) * 0.85, y - 0.13, z - t * drop)
            leaf(p, 0.19 * g.uniform(0.8, 1.3), "moss" if (i + j) % 3 == 0 else "leaf" if j % 2 else "leaf-dark", g.uniform(-1.3, 1.3))


def rubble(spots, seed):
    """Fallen blocks (x, y, half length, half height, turn, lean), sunk in the turf."""
    g = np.random.default_rng(seed)
    for i, (x, y, w, h, turn, lean) in enumerate(spots):
        with at(x, y, h * 0.45, turn=turn, lean=lean):
            block(-w, w, -h * 1.1, h * 1.1, -h, h, "ruin-dim" if i % 3 == 1 else "ruin", seed=seed + i, chip=min(w, h) * float(g.uniform(0.3, 0.7)), rough=0.05, ink=1.0)


HALF, SPRING, R, THICK = 2.7, 3.3, 3.375, 0.8
OFF = R - HALF
APEX = float(np.arccos(OFF / R))


def arc(side, radius, a):
    """A point of one side of the pointed arch; side -1 is left."""
    return (side * (radius * cos(a) - OFF), SPRING + radius * sin(a))


def voussoir(side, a0, a1, mat, deep, seed, out=0.0, drop=0.0):
    def corner(i, j, k):
        x, z = arc(side, R - 0.02 + (THICK + out) * i, (a0, a1)[k])
        return (x, (-deep, deep)[j], z - drop)

    cut_stone(corner, mat, bevel=0.09, ink=0.8, rough=0.018, seed=seed)


def pier(side):
    """A broad pier on a stepped plinth, with a sloped buttress on its outer side."""
    cx = side * 3.55
    block(cx - 1.2, cx + 1.2, -1.25, 1.25, -1.2, 0.34, "ruin-dim", seed=3 + side, ink=1.0, chip=0.2)
    block(cx - 1.02, cx + 1.02, -1.08, 1.08, 0.34, 0.74, "ruin", seed=5 + side, ink=0.9)
    z = 0.74
    for n, h in enumerate((1.05, 0.68, 0.83)):
        split = cx + side * (-0.22, 0.34, -0.05)[n]
        for k, (a, b) in enumerate(((cx - 0.87, split), (split, cx + 0.87))):
            block(a + 0.012, b - 0.012, -0.95 - 0.04 * ((n + k) % 2), 0.95, z + 0.025, z + h, "ruin-dim" if (n + k + side) % 4 == 0 else "ruin", seed=n * 7 + k + side * 3 + 20, chip=0.22 if (n * 2 + k + side) % 3 == 0 else 0.0)
        z += h
    block(cx - 1.08, cx + 1.08, -1.14, 1.14, z + 0.01, SPRING + 0.05, "ruin", seed=9 + side, chip=0.16, ink=1.0)
    # the buttress, in two weathered steps
    for x0, x1, h, top, seed in ((0.86, 1.75, 1.6, 2.15, 30), (0.86, 1.36, 2.5, 3.0, 31)):
        pts = [(cx + side * x0, -0.3), (cx + side * x1, -0.3), (cx + side * x1, h), (cx + side * x0, top)]
        prism(pts, -0.6 - (0.04 if seed == 30 else 0), 0.6, "ruin" if seed == 30 else "ruin-dim", ink=0.9)


def snapped(a0, lower, upper, mat, deep, seed, side=-1):
    """The last voussoir, broken off on a slant."""

    def corner(i, j, k):
        a = a0 if k == 0 else (lower, upper)[i]
        x, z = arc(side, R - 0.02 + THICK * i, a)
        return (x, (-deep, deep)[j], z)

    cut_stone(corner, mat, bevel=0.08, ink=1.0, rough=0.04, seed=seed)


def arch():
    ruin()


def ruin():
    """The gate the waterway crossed the road on: the arch stands, its ends have broken away."""
    from road_ruins import FACE, channel_top, tiles

    pier(-1)
    pier(1)
    cuts = np.linspace(0, APEX - radians(5), 6)
    for side in (-1, 1):
        for n, (a, b) in enumerate(zip(cuts, cuts[1:])):
            voussoir(side, a + 0.005, b - 0.005, "ruin-dim" if (n * 2 + side) % 5 == 0 else "ruin", 0.82 + (n % 2) * 0.06, n + side * 11 + 40, out=(n % 2) * 0.14)
    # the keystone, proud of the ring, with the one blue sign left on it
    k0, k1 = arc(-1, R - 0.3, cuts[-1]), arc(1, R - 0.3, cuts[-1])
    top = SPRING + R * sin(APEX) + THICK + 0.3
    prism([k0, k1, (0.66, top), (-0.66, top)], -1.02, 1.02, "ruin", ink=1.0)
    for r, y, mat in ((0.4, -1.06, "crag"), (0.28, -1.09, "tile")):
        cz = (top + k0[1]) / 2
        prism([(0, cz - r * 1.35), (r, cz), (0, cz + r * 1.35), (-r, cz)], y, y + 0.08, mat, ink=0.0)

    floor = top - 0.05
    for side in (-1, 1):
        over = [arc(side, R + THICK - 0.1, (APEX - radians(7)) * i / 6) for i in range(7)]
        prism([(side * 0.55, floor), (side * 0.55, over[-1][1])] + over[::-1] + [(side * 4.4, SPRING + 0.04), (side * 4.4, floor)], -FACE, FACE, "ruin", ink=0.9)
    mortar(-FACE, ((-4.4, -2.9, 4.7), (-4.4, -2.0, 5.9), (2.7, 4.4, 5.3), (1.9, 3.3, 6.4)))

    # the tile band, mostly lost: whole only about the keystone
    tiles(-2.1, -0.72, -FACE - 0.02, floor - 0.42, h=0.28, seed=4, lost=0.12)
    tiles(0.72, 1.5, -FACE - 0.02, floor - 0.42, h=0.28, seed=6, lost=0.1)
    tiles(2.7, 3.4, -FACE - 0.02, floor - 0.42, h=0.28, seed=8, lost=0.45)

    # left: the channel ends in a torn edge; right: a turret still stands
    channel_top(-3.9, 1.9, floor, deep=0.8, seed=11, broken=(0,))
    for x0, x1, z0, z1, seed in ((-4.95, -4.25, 5.2, 6.05, 51), (-4.7, -3.95, 6.05, 6.75, 52), (-4.55, -3.6, 6.75, floor, 53)):
        block(x0, x1, -0.66, 0.66, z0, z1, "ruin" if seed != 52 else "ruin-dim", seed=seed, chip=0.24, rough=0.07)

    cx, z = 3.3, floor
    for n, h in enumerate((0.74, 0.6, 0.5)):
        w = 1.14 - n * 0.06
        block(cx - w, cx + w, -0.9 + n * 0.02, 0.9, z + 0.02, z + h, "ruin-dim" if n == 1 else "ruin", seed=60 + n, chip=0.14 if n == 1 else 0.0)
        z += h
    lancet = [(-0.24, -0.6), (0.24, -0.6), (0.24, 0.25), (0.14, 0.55), (0, 0.72), (-0.14, 0.55), (-0.24, 0.25)]
    mid = floor + 0.95
    prism([(cx + u * 1.5, mid + v * 0.95) for u, v in lancet], -0.95, -0.86, "ruin-dim", ink=0.6)
    prism([(cx + u, mid + v * 0.8) for u, v in lancet], -0.99, -0.9, "dark", ink=0.0)
    block(cx - 1.22, cx + 1.22, -1.06, 1.06, z, z + 0.32, "ruin", seed=66, ink=1.0)
    z += 0.32
    lathe([(1.2, z), (0.5, z + 0.6), (0.1, z + 1.2), (0, z + 1.32)], "ruin-dim", seg=4, smooth=False, cx=cx, turn=pi / 4)
    blob((cx, 0, z + 1.35), 0.17, "ruin", ink=0.8)

    # what came down, under where it was
    rubble(((-5.55, -0.75, 0.66, 0.44, 24, 14), (-4.7, -1.75, 0.42, 0.3, -38, -18), (-6.45, 0.3, 0.45, 0.36, -12, 38), (-3.1, -1.75, 0.24, 0.18, 62, 8), (-5.5, 1.3, 0.55, 0.42, 40, -12), (5.6, -0.8, 0.34, 0.26, -24, 20)), 70)
    pebbles(((-6.3, -1.3, 0.2), (-4.0, -1.4, 0.13), (5.2, -1.3, 0.16), (-7.1, -0.5, 0.14)), 70, "ruin-dim")

    drape(-3.9, -0.99, floor + 0.35, 1.3, 2.7, seed=2, leaves=11)
    drape(1.55, -0.9, floor + 0.3, 1.0, 1.7, seed=5)
    drape(4.1, -1.0, floor + 2.75, 0.8, 1.6, seed=7, leaves=5)
    creeper(-1.12, [(4.45, 0.4), (4.05, 1.3), (4.3, 2.3), (3.9, 3.2)], seed=4, size=0.2, spread=0.26)
    for x, z, length, seed in ((-1.45, floor - 0.3, 1.3, 1), (-3.2, floor, 1.9, 4)):
        strand(x, -0.98, z, length, seed)
    for c, r, n, seed in (((-4.6, -0.5, 6.85), 0.46, 4, 1), ((-2.2, -0.75, floor + 0.55), 0.42, 4, 4), ((2.3, -0.9, floor + 0.3), 0.36, 3, 5), ((-4.7, -1.0, 0.45), 0.5, 4, 10), ((4.55, -0.75, 0.55), 0.45, 4, 11), ((4.9, -0.3, 2.35), 0.34, 3, 6)):
        clump(c, r, seed, n)
    for x, y, s, seed in ((-4.9, -1.3, 0.4, 1), (-2.45, -1.2, 0.26, 2), (2.4, -1.25, 0.26, 3), (4.8, -1.25, 0.36, 4), (-6.2, -1.0, 0.3, 5)):
        tuft(x, y, s, seed)
    for i, (x, y, z) in enumerate(((-4.3, -1.45, 0.34), (-4.15, -1.52, 0.26), (4.3, -1.45, 0.3), (4.48, -1.4, 0.22))):
        flower(x, y, z, 0.08, "bloom-white" if i % 2 else "bloom-blue", stem=z + 0.05)


def fold(angles, radius, depth, z, cx=0.0, cy=0.0):
    """A ring of a cloak: deep folds at every other point."""
    return [(cx + cos(a) * radius * (1 - (0.14 if i % 2 else 0)), cy + sin(a) * radius * depth * (1 - (0.14 if i % 2 else 0)), z) for i, a in enumerate(angles)]


def statue():
    """A hooded wanderer holding a long spray of stone flowers like a blade."""
    stone(-0.82, 0.82, -0.72, 0.72, -1.2, 0.22, "stone-dim", bevel=0.1, ink=1.0)
    stone(-0.62, 0.62, -0.54, 0.54, 0.22, 0.82, bevel=0.09, ink=1.0, rough=0.008)
    stone(-0.7, 0.7, -0.61, 0.61, 0.82, 0.99, bevel=0.07, ink=0.9)
    stone(-0.34, 0.34, -0.58, -0.53, 0.38, 0.68, "stone-dim", bevel=0.02, ink=0.4)

    ring = [2 * pi * i / 14 - pi / 2 for i in range(14)]
    loft([fold(ring, r, d, z) for r, d, z in ((0.55, 0.78, 0.98), (0.45, 0.76, 1.35), (0.35, 0.72, 1.85), (0.34, 0.66, 2.3), (0.37, 0.6, 2.46), (0.19, 0.7, 2.62))], "stone", ink=1.0)
    for s in (-1, 1):
        prism([(s * 0.14, 0.99), (s * 0.3, 0.99), (s * 0.2, 1.1)], -0.5, -0.3, "stone-dim", ink=0.5)
    # mantle over the shoulders
    loft([fold(ring, r, d, z) for r, d, z in ((0.47, 0.68, 2.14), (0.42, 0.66, 2.42), (0.2, 0.75, 2.66))], "stone-dim", ink=0.9)

    # the hood: open in front, its point falling back
    open_ring = [-pi / 2 + 0.78 + i * (2 * pi - 1.56) / 9 for i in range(10)]
    rows = [(0.24, 2.56, 0.0), (0.3, 2.74, 0.0), (0.29, 2.95, 0.02), (0.2, 3.1, 0.07), (0.05, 3.17, 0.15)]
    outer = [[(cos(a) * r, sin(a) * r * 0.95 + back, z - (0.05 if abs(sin(a) + 1) < 0.35 else 0)) for a in open_ring] for r, z, back in rows]
    inner = [[(x * 0.82, (y - back) * 0.82 + back, z - 0.02) for x, y, z in row] for row, (_, _, back) in zip(outer, rows)]
    # the faces of the inside are dark, so the face stands out of the hood
    n = len(open_ring)
    lining = ["hollow" if n <= i < 2 * n - 1 else "stone" for _ in rows[1:] for i in range(2 * n)]
    loft([o + i[::-1] for o, i in zip(outer, inner)], lining + ["stone"] * 2, ink=1.0)
    loft([[(0.06, 0.14, 3.17), (-0.06, 0.14, 3.17), (0, 0.19, 3.08)], [(0, 0.42, 2.94)]], "stone", ink=0.9)
    blob((0, -0.02, 2.82), (0.15, 0.13, 0.19), "stone", ink=0.3, sub=2, smooth=True)
    for s in (-1, 1):
        box(s * 0.06 - 0.03, s * 0.06 + 0.03, -0.158, -0.14, 2.83, 2.848, "crag", ink=0.0)
    for s in (-1, 1):
        tube([(s * 0.12, -0.06, 2.9), (s * 0.15, -0.1, 2.66), (s * 0.12, -0.2, 2.45)], [0.05, 0.045, 0.02], "stone-dim", seg=5, ink=0.0)

    # arms folded round the stem
    for s, hand in ((-1, 1.98), (1, 1.78)):
        tube([(s * 0.3, 0.0, 2.34), (s * 0.34, -0.2, hand - 0.1), (s * 0.06, -0.4, hand)], [0.14, 0.13, 0.085], "stone", seg=7, ink=0.9)
        blob((s * 0.03, -0.42, hand), (0.08, 0.07, 0.065), "stone", ink=0.8)

    # the blade of flowers, held upright past the shoulder
    spine = [(0.03, -0.45, 1.42), (-0.1, -0.45, 2.1), (-0.52, -0.36, 2.75), (-0.76, -0.24, 3.4), (-0.84, -0.18, 3.85)]
    tube(spine, [0.035, 0.035, 0.03, 0.022, 0.008], "stone-dim", seg=5, ink=0.9)
    for i, (t, s) in enumerate(((2.2, 0.09), (2.45, 0.12), (2.7, 0.11), (2.95, 0.13), (3.18, 0.105), (3.4, 0.09), (3.62, 0.07), (3.82, 0.05))):
        x, y, z = (float(np.interp(t, [p[2] for p in spine], [p[k] for p in spine])) for k in range(3))
        side = -1 if i % 2 else 1
        leaf((x + side * 0.12, y, z - 0.08), s * 1.25, "stone-dim", side * 0.9)
        for k in range(5):
            a = 2 * pi * k / 5 + i
            gem((x + side * 0.05 + cos(a) * s * 0.7, y - 0.05, z + sin(a) * s * 0.7), (s * 0.6, s * 0.35, s * 0.6), "stone", ink=0.35, turn=a)
        gem((x + side * 0.05, y - 0.09, z), s * 0.35, "crag")
    for s in (-1, 1):
        leaf((s * 0.14, -0.45, 1.6), 0.16, "stone-dim", -s * 1.0)

    clump((-0.35, -0.1, 2.5), 0.16, 31, 3)
    clump((0.55, -0.42, 1.02), 0.24, 32, 3)
    clump((-0.62, -0.52, 0.24), 0.3, 33, 4)
    strand(0.6, -0.64, 0.98, 0.75, 8, size=0.1)
    creeper(-0.58, [(-0.55, 0.0), (-0.45, 0.55), (-0.62, 0.9)], seed=5, size=0.11, spread=0.11)
    # someone still brings flowers
    g = np.random.default_rng(6)
    for i in range(11):
        x, z = -0.05 + g.uniform(-0.32, 0.32), 0.3 + g.uniform(-0.03, 0.14)
        flower(x, -0.83 + g.uniform(-0.05, 0.05), z, 0.062, "bloom-white" if i % 4 == 3 else "bloom-blue", stem=z - 0.2)
    for x in (-0.3, -0.05, 0.2):
        leaf((x, -0.8, 0.27), 0.14, "leaf", x * 3)
    tuft(0.85, -0.7, 0.26, 4)
    pebbles(((0.95, -0.3, 0.14), (-0.98, -0.5, 0.1)), 12, "stone-dim")


# ---------------------------------------------------------------- the chest

W, D, BODY = 0.6, 0.38, 0.52
# brass straps; the outer two wrap round the corners
BANDS = ((-W - 0.024, -W + 0.09), (-0.385, -0.295), (0.295, 0.385), (W - 0.09, W + 0.024))


def dome(y):
    """Height of the lid above its rim at depth y."""
    return 0.3 * max(0.0, 1 - (y / D) ** 2) ** 0.5 + 0.05


LID = [-D, -D * 0.93, -D * 0.7, -D * 0.36, 0, D * 0.36, D * 0.7, D * 0.93, D]


def body():
    stone(-W, W, -D, D, -0.02, BODY, "wood", bevel=0.035, ink=1.0)
    for z in (0.18, 0.34):
        box(-W - 0.006, W + 0.006, -D - 0.006, D + 0.006, z, z + 0.014, "leather", ink=0.0)
    box(-W - 0.02, W + 0.02, -D - 0.02, D + 0.02, -0.02, 0.08, "brass", ink=0.5)
    for x0, x1 in BANDS[1:-1]:
        box(x0, x1, -D - 0.026, D + 0.026, 0.0, BODY + 0.005, "brass", ink=0.45)
    # the outer straps wrap the four corners and leave the ends wooden
    for x0, x1 in (BANDS[0], BANDS[-1]):
        for y0, y1 in ((-D - 0.026, -D + 0.09), (D - 0.09, D + 0.026)):
            box(x0, x1, y0, y1, 0.0, BODY + 0.005, "brass", ink=0.45)
    for x0, x1 in BANDS:
        for z in (0.14, 0.42):
            gem(((x0 + x1) / 2, -D - 0.036, z), 0.022, "leather")


def lid():
    """About its own rim: closed it sits at z = BODY."""
    for x0, x1, mat, grow in ((-W, W, "wood", 0.0), *((x0, x1, "brass", 0.022) for x0, x1 in BANDS)):
        curve = [(y * (1 + grow / D), dome(y) + grow) for y in LID]
        prism([(-D - grow, 0)] + curve + [(D + grow, 0)], x0, x1, mat, axis="x", ink=1.0 if mat == "wood" else 0.45)
    for y in (-D * 0.62, 0.0, D * 0.62):
        box(-W - 0.004, W + 0.004, y - 0.008, y + 0.008, dome(y) - 0.012, dome(y) + 0.004, "leather", ink=0.0)


def lock(z):
    box(-0.11, 0.11, -D - 0.05, -D - 0.015, z - 0.12, z + 0.08, "brass", ink=0.7)
    gem((0, -D - 0.06, z - 0.02), (0.03, 0.02, 0.03), "dark")
    box(-0.012, 0.012, -D - 0.062, -D - 0.045, z - 0.08, z - 0.02, "dark", ink=0.0)


def chest():
    body()
    tuft(-0.72, -0.2, 0.16, 2)
    tuft(0.7, 0.1, 0.13, 3)


def fang(x, y, z, h, w=0.055, lean=0.0):
    """A tooth standing at z; negative h hangs."""
    loft([[(x + cos(2 * pi * i / 4) * w, y + sin(2 * pi * i / 4) * w * 0.7, z) for i in range(4)], [(x + lean, y, z + h)]], "tooth", ink=0.55)


# The mimic: what stirs inside, each piece built as it stands with the lid shut
# (z = BODY), and turned about its pivot by src/world/models.ts.


def maw():
    box(-W + 0.05, W - 0.05, -D + 0.05, D - 0.05, BODY - 0.02, BODY + 0.006, "gullet", ink=0.0)


def chest_lid():
    with at(z=BODY):
        lid()
        box(-W + 0.05, W - 0.05, -D + 0.05, D - 0.05, -0.008, 0.02, "gullet", ink=0.0)


def upper_fangs():
    """With the brass lip they hang from, which would show on the shut chest."""
    box(-W, W, -D - 0.004, -D + 0.05, BODY - 0.014, BODY + 0.02, "brass", ink=0.5)
    for i, x in enumerate((-0.49, -0.34, -0.19, 0.19, 0.34, 0.49)):
        fang(x, -D + 0.06, BODY, -(0.24 if i in (1, 4) else 0.15), 0.062, -x * 0.04)
    for s in (-1, 1):
        for y in (-0.12, 0.08):
            fang(s * (W - 0.07), y, BODY, -0.12, 0.045)


def lower_fangs():
    for i, x in enumerate((-0.5, -0.37, -0.24, 0.24, 0.37, 0.5)):
        fang(x, -D + 0.055, BODY, 0.2 if i in (1, 4) else 0.13, 0.058)
    for s in (-1, 1):
        for y in (-0.16, 0.04):
            fang(s * (W - 0.06), y, BODY, 0.11, 0.045)


def chest_lock():
    lock(BODY)


# two round eyes, not quite looking the same way: side, radius, where the pupil sits
EYES = {"l": (-1, 0.125, 0.068), "r": (1, 0.1, 0.022)}


def eye_frame(k):
    """Turned toward the camera, which sees the chest from its right."""
    s = EYES[k][0]
    return at(s * 0.17, 0.1, BODY + 0.29 + (s > 0) * 0.025, turn=2, tilt=-24)


def eye_at(k, p=(0, 0, 0)):
    with eye_frame(k):
        return tuple(road.STACK[-1] @ Vector(p))


def pupil_at(k):
    _, r, look = EYES[k]
    return (look, -r * 0.52, -0.012)


def eye(k):
    r = EYES[k][1]
    with eye_frame(k):
        blob((0, 0, 0), (r, r * 0.5, r), "eye", ink=0.9, sub=2, smooth=True)


def pupil(k):
    _, r, look = EYES[k]
    with eye_frame(k):
        blob(pupil_at(k), (r * 0.3, r * 0.14, r * 0.55), "dark", ink=0.0, sub=2, smooth=True)
        gem((look - 0.035, -r * 0.68, 0.035), 0.026, "tooth")


# flat, long, over the lip and curling up at its tip: x, y, z, half width
TONGUE = [(0.0, 0.14, BODY - 0.01, 0.2), (0.0, -0.16, BODY + 0.035, 0.22), (0.01, -0.4, BODY + 0.05, 0.2), (0.03, -0.5, BODY - 0.06, 0.18), (0.07, -0.55, 0.24, 0.17), (0.13, -0.66, 0.045, 0.18), (0.2, -0.88, 0.04, 0.17), (0.25, -1.02, 0.09, 0.13), (0.27, -1.06, 0.17, 0.07)]
# cut finer, so that it can roll up
TONGUE_PATH = [tuple(a[k] + (b[k] - a[k]) * t / 3 for k in range(4)) for a, b in zip(TONGUE, TONGUE[1:]) for t in range(3)] + [TONGUE[-1]]


def tongue():
    rings, groove = [], []
    for i, (x, y, z, w) in enumerate(TONGUE_PATH):
        a, b = Vector(TONGUE_PATH[max(i - 1, 0)][:3]), Vector(TONGUE_PATH[min(i + 1, len(TONGUE_PATH) - 1)][:3])
        way = (b - a).normalized()
        up = Vector((0, way.z, -way.y)).normalized()
        c = Vector((x, y, z))
        side, t = Vector((w, 0, 0)), up * 0.032
        rings.append([tuple(v) for v in (c - side, c + t, c + side, c - t)])
        mid, half = c + t, Vector((0.015, 0, 0))
        groove.append([tuple(v) for v in (mid - half, mid + up * 0.008 - half, mid + up * 0.008 + half, mid + half)])
    loft(rings, "tongue", ink=0.9, smooth=True)
    loft(groove[3:-6], "gullet", ink=0.0)
    blob((0.273, -1.072, 0.172), (0.068, 0.03, 0.03), "tongue", ink=0.6)


def coins():
    """A few it has not got round to."""
    for x, y, turn, tilt in ((-0.4, -0.54, 20, 22), (-0.56, -0.62, -35, 16), (0.5, -0.56, 50, 19)):
        with at(x, y, 0.05, turn=turn, tilt=tilt):
            lathe([(0.065, 0.0), (0.065, 0.028)], "brass", seg=7, ink=0.6, smooth=False)


def puff():
    """A flat cloud of dust, one unit wide."""
    for x, z, r in ((-0.28, 0.02, 0.3), (0.06, 0.14, 0.36), (0.38, 0.0, 0.24)):
        blob((x, 0, z), (r, r * 0.6, r * 0.8), "cloth", ink=0.5, sub=2, smooth=True)


# ---------------------------------------------------------------- the camp

RIDGE, SPAN, DEEP = 1.85, 1.35, 2.3


def tent():
    y0, y1 = -DEEP / 2, DEEP / 2

    def slope(s, u, v, out=0.0):
        """u from ridge (0) to ground (1), v from the front (0) to the back (1); the cloth sags between."""
        sag = 0.09 * sin(pi * u) + 0.05 * sin(pi * v) * u
        return (s * (SPAN * u - sag * 0.6 + out), y0 + DEEP * v, RIDGE * (1 - u) - 0.1 * sin(pi * v) * (1 - u) - sag * 0.4 + out * 0.6)

    def sheet(s, u0, u1, v0, v1, mat, out, th, ink, nu=5, nv=5):
        rows = []
        for j in range(nv + 1):
            v = v0 + (v1 - v0) * j / nv
            us = [u0 + (u1 - u0) * i / nu for i in range(nu + 1)]
            rows.append([slope(s, u, v, out) for u in us] + [slope(s, u, v, out - th) for u in us[::-1]])
        loft(rows, mat, ink)

    for s in (-1, 1):
        sheet(s, 0.0, 1.0, 0.0, 1.0, "cloth", 0.0, 0.04, 1.0)
        sheet(s, 0.84, 1.02, -0.012, 1.012, "slate", 0.014, 0.02, 0.0, nu=2)
        sheet(s, 0.73, 0.77, -0.008, 1.008, "slate", 0.012, 0.016, 0.0, nu=1)
        sheet(s, 0.0, 1.0, -0.012, 0.035, "slate", 0.014, 0.02, 0.0, nv=1)
    # a patch that has seen some roads
    sheet(-1, 0.3, 0.52, 0.55, 0.78, "plaster-dim", 0.012, 0.014, 0.35, nu=2, nv=2)

    # back wall, dark ground, and the two flaps drawn aside
    prism([(-SPAN + 0.1, 0.02), (SPAN - 0.1, 0.02), (0, RIDGE - 0.14)], y1 - 0.1, y1 - 0.05, "plaster-dim", ink=0.0)
    box(-SPAN + 0.15, SPAN - 0.15, y0 + 0.08, y1 - 0.1, -0.1, 0.05, "leather", ink=0.0)
    for s in (-1, 1):
        flap = [(s * 0.03, y0 - 0.02, RIDGE - 0.1), (s * 0.5, y0 - 0.14, 0.78), (s * 0.98, y0 - 0.04, 0.06), (s * 1.3, y0, 0.06), (s * 0.55, y0, 1.08)]
        loft([flap, [(x, y + 0.035, z) for x, y, z in flap]], "cloth", ink=0.8)
        tube([flap[0], (s * 0.46, y0 - 0.16, 0.78), flap[2]], 0.03, "slate", seg=4, ink=0.0)
        tube([(s * 0.42, y0 - 0.16, 0.8), (s * 0.66, y0 - 0.1, 0.72)], 0.035, "leather", seg=4, ink=0.4)

    # poles and ropes
    for y in (y0 - 0.06, y1 + 0.02):
        for s in (-1, 1):
            tube([(s * 0.14, y, RIDGE - 0.2), (-s * 0.13, y, RIDGE + 0.27)], 0.038, "wood", seg=5)
    tube([(0, y0 - 0.22, RIDGE + 0.02), (0, 0, RIDGE - 0.08), (0, y1 + 0.2, RIDGE + 0.02)], 0.045, "wood", seg=6)
    for x, y, fx, fy in ((0, y0 - 0.2, -0.2, y0 - 1.0), (0, y1 + 0.18, 0.2, y1 + 0.8)):
        tube([(x, y, RIDGE), (fx, fy, 0.08)], 0.011, "leather", seg=3, ink=0.0)
    for s in (-1, 1):
        for y in (y0 + 0.2, y1 - 0.2):
            tube([(s * (SPAN * 0.72), y, RIDGE * 0.26), (s * (SPAN + 0.45), y, 0.06)], 0.01, "leather", seg=3, ink=0.0)
            tube([(s * (SPAN + 0.42), y, -0.05), (s * (SPAN + 0.52), y, 0.18)], 0.028, "wood", seg=4, ink=0.6)

    # bedroll and pillow, seen through the door
    box(-0.55, 0.3, y0 + 0.14, y1 - 0.3, 0.02, 0.14, "slate", ink=0.6)
    box(-0.56, 0.31, y0 + 0.4, y0 + 0.52, 0.12, 0.165, "cloth", ink=0.0)
    tube([(-0.5, y0 + 0.14, 0.14), (0.25, y0 + 0.14, 0.14)], 0.115, "slate", seg=8, ink=0.6)
    blob((-0.12, y1 - 0.45, 0.22), (0.34, 0.18, 0.11), "cloth", ink=0.5, sub=2, smooth=True)
    with at(0.62, y0 + 0.2, 0):
        road.lantern_body(0, 0, 0.26)
    tuft(-1.6, y0 + 0.1, 0.24, 1)
    tuft(1.55, y0 - 0.1, 0.2, 2)


def log_end(c, way, r):
    x, y, z = c
    rings = [(r * 0.86, 0.012), (r * 0.6, 0.016), (r * 0.56, 0.02), (r * 0.3, 0.024), (r * 0.24, 0.028)]
    for i, (k, out) in enumerate(rings):
        tube([(x, y, z), (x + way * out, y, z)], k, "plaster-dim" if i % 2 == 0 else "wood", seg=9, smooth=False, ink=0.0)


def fire():
    g = np.random.default_rng(5)
    lathe([(0.56, -0.2), (0.56, 0.015), (0.3, 0.04)], "dark", seg=12, ink=0.0, smooth=False)
    for i in range(11):
        a = 2 * pi * i / 11 + g.uniform(-0.08, 0.08)
        s = g.uniform(0.12, 0.17)
        blob((cos(a) * 0.6, sin(a) * 0.6, 0.07), (s, s, s * 0.82), "stone-dim" if i % 3 else "crag", ink=0.85, jitter=0.2, seed=i + 3)
    for i in range(6):
        a = 2 * pi * i / 6 + 0.5
        foot, tip = (cos(a) * 0.46, sin(a) * 0.46, 0.06), (-cos(a) * 0.07, -sin(a) * 0.07, 0.3 + 0.02 * (i % 3))
        mid = tuple(foot[k] * 0.45 + tip[k] * 0.55 for k in range(3))
        tube([foot, mid], 0.068, "trunk", seg=6, ink=0.7, smooth=False)
        tube([mid, tip], [0.066, 0.045], "dark", seg=6, ink=0.6, smooth=False)
        tube([foot, (foot[0] * 1.04, foot[1] * 1.04, foot[2] - 0.004)], 0.045, "wood", seg=6, ink=0.0)
    for i in range(16):
        a, d = i * 2.4, 0.05 + 0.34 * ((i * 0.37) % 1)
        gem((cos(a) * d, sin(a) * d, 0.055 + 0.03 * (i % 2)), (0.05, 0.05, 0.035), "ember", turn=a)


def log():
    tube([(-0.8, 0, 0.23), (-0.2, 0.02, 0.235), (0.35, -0.01, 0.225), (0.8, 0, 0.23)], [0.25, 0.235, 0.23, 0.22], "wood", seg=9, ink=1.0, smooth=False)
    log_end((-0.8, 0, 0.23), -1, 0.25)
    log_end((0.8, 0, 0.23), 1, 0.22)
    # the stub stays clear of the seat
    tube([(-0.52, 0.06, 0.36), (-0.62, 0.14, 0.55)], [0.09, 0.055], "wood", seg=6)
    tube([(-0.62, 0.14, 0.55), (-0.626, 0.145, 0.562)], 0.045, "wood", seg=6, ink=0.0)
    g = np.random.default_rng(8)
    for i in range(8):
        x = -0.72 + i * 0.2 + g.uniform(-0.05, 0.05)
        a = g.uniform(0.5, 2.6)
        tube([(x - 0.11, cos(a) * 0.24, 0.23 + sin(a) * 0.235), (x + 0.11, cos(a) * 0.243, 0.23 + sin(a) * 0.238)], 0.016, "trunk", seg=4, ink=0.0)
    clump((-0.52, -0.05, 0.47), 0.2, 41, 4)
    clump((0.16, 0.1, 0.45), 0.12, 42, 3)
    for x in (-0.66, -0.56):
        tube([(x, -0.24, 0.0), (x, -0.26, 0.11 + x * 0.05)], 0.014, "cloth", seg=4, ink=0.0)
        blob((x, -0.265, 0.12 + x * 0.05), (0.052, 0.052, 0.03), "bloom-red", ink=0.5)
    tuft(-0.95, -0.12, 0.22, 5)
    tuft(0.9, -0.2, 0.18, 6)


def book(z, w, d, t, mat, turn):
    with at(z=z, turn=turn):
        box(-w / 2, w / 2, -d / 2, d / 2, 0, t * 0.18, mat, ink=0.7)
        box(-w / 2 + 0.02, w / 2 - 0.012, -d / 2 + 0.012, d / 2 - 0.012, t * 0.18, t * 0.82, "cloth", ink=0.0)
        box(-w / 2, w / 2, -d / 2, d / 2, t * 0.82, t, mat, ink=0.7)
        box(-w / 2 - 0.004, -w / 2 + 0.022, -d / 2 - 0.004, d / 2 + 0.004, 0, t, mat, ink=0.5)
        box(-w * 0.18, w * 0.18, -d / 2 - 0.008, -d / 2, t * 0.3, t * 0.7, "brass", ink=0.0)


def closed_journal():
    """0.24 by 0.17 by 0.05, its spine to the left."""
    w, d, t = 0.12, 0.085, 0.052
    box(-w, w, -d, d, 0, 0.008, "slate", ink=0.6)
    box(-w + 0.004, w - 0.007, -d + 0.007, d - 0.007, 0.008, t - 0.008, "cloth", ink=0.0)
    box(-w, w, -d, d, t - 0.008, t, "slate", ink=0.6)
    tube([(-w + 0.002, -d, t / 2), (-w + 0.002, d, t / 2)], t / 2, "slate", seg=8, ink=0.6)
    for z in (0.0, t - 0.008):
        for y in (-1, 1):
            box(w - 0.032, w + 0.002, *sorted((y * (d - 0.032), y * (d + 0.002))), z - 0.002, z + 0.01, "brass", ink=0.0)
    # a strap round the middle, buckled on top
    box(0.012, 0.042, -d - 0.004, d + 0.004, -0.003, t + 0.004, "leather", ink=0.0)
    box(0.006, 0.048, -0.045, -0.012, t + 0.002, t + 0.008, "brass", ink=0.0)
    tube([(-0.05, -d + 0.01, t * 0.55), (-0.052, -d - 0.022, t * 0.4), (-0.046, -d - 0.045, 0.004)], [0.007, 0.007, 0.009], "cloth", seg=4, ink=0.0)


def journal():
    """Her travel journal on a folded blanket, propped up to face the camera."""
    for i, (x, y, mat) in enumerate(((0.27, 0.2, "cloth"), (0.262, 0.194, "plaster-dim"), (0.265, 0.19, "cloth"))):
        box(-x, x, -y, y, i * 0.03, i * 0.03 + 0.029, mat, ink=0.7)
    # the fold is doubled over at the back
    tube([(-0.25, 0.1, 0.115), (0.25, 0.1, 0.115)], 0.045, "cloth", seg=8, ink=0.7)
    for x in (-0.2, 0.17):
        box(x, x + 0.03, -0.193, 0.06, 0.088, 0.092, "slate", ink=0.0)
    with at(x=-0.01, y=-0.02, z=0.125, turn=-9, tilt=32):
        closed_journal()


def pack():
    stone(-0.3, 0.3, -0.18, 0.2, -0.02, 0.62, "leather", bevel=0.13, ink=1.0)
    stone(-0.32, 0.32, -0.21, 0.21, 0.44, 0.66, "wood", bevel=0.09, ink=0.8)
    stone(-0.21, 0.21, -0.27, -0.17, 0.05, 0.3, "wood", bevel=0.05, ink=0.6)
    for x in (-0.15, 0.15):
        box(x - 0.028, x + 0.028, -0.222, -0.19, 0.34, 0.62, "dark", ink=0.0)
        box(x - 0.042, x + 0.042, -0.235, -0.215, 0.4, 0.47, "brass", ink=0.4)
    tube([(-0.42, 0.02, 0.76), (0.42, 0.02, 0.76)], 0.135, "slate", seg=9, ink=1.0)
    for s in (-1, 1):
        tube([(s * 0.421, 0.02, 0.76), (s * 0.435, 0.02, 0.76)], 0.075, "slate-dark", seg=9, ink=0.0)
        tube([(s * 0.25, 0.02, 0.76), (s * 0.3, 0.02, 0.76)], 0.143, "leather", seg=9, ink=0.0)
    # a cup hung from the side
    tube([(-0.37, -0.12, 0.34), (-0.37, -0.12, 0.2)], [0.065, 0.055], "iron", seg=8, ink=0.7)
    z = 0.0
    for t, w, d, mat, turn in ((0.11, 0.44, 0.32, "slate", 8), (0.085, 0.4, 0.29, "bloom-red", -11), (0.07, 0.34, 0.25, "leaf", 16)):
        with at(0.64, -0.08, 0):
            book(z, w, d, t, mat, turn)
        z += t
    # and one left open
    with at(-0.64, -0.26, 0.03, turn=-18):
        for s in (-1, 1):
            loft([[(0, y, 0.035), (s * 0.1, y, 0.085), (s * 0.24, y, 0.055), (s * 0.24, y, 0.035), (0, y, 0.008)] for y in (-0.15, 0.15)], "cloth", ink=0.7)
            box(min(0, s * 0.26), max(0, s * 0.26), -0.17, 0.17, 0.0, 0.025, "slate", ink=0.6)
            for y in (-0.08, -0.02, 0.04):
                tube([(s * 0.06, y, 0.074), (s * 0.19, y, 0.076)], 0.005, "crag", seg=3, ink=0.0)
    tuft(0.95, 0.05, 0.2, 7)
    tuft(-0.95, 0.0, 0.17, 8)


def kettle():
    top = (0, 0, 1.3)
    for a in (pi / 2, pi * 7 / 6, pi * 11 / 6):
        tube([(cos(a) * 0.55, sin(a) * 0.55, -0.08), (-cos(a) * 0.09, -sin(a) * 0.09, 1.47)], [0.036, 0.028], "wood", seg=5, ink=0.9)
    lathe([(0.07, 1.25), (0.07, 1.36)], "leather", seg=7, ink=0.6)
    for i in range(5):
        x = 0.012 if i % 2 else -0.012
        tube([(x, 0, top[2] - 0.06 - i * 0.075), (-x, 0, top[2] - 0.14 - i * 0.075)], 0.013, "iron", seg=4, ink=0.0)
    lathe([(0.001, 0.36), (0.15, 0.38), (0.215, 0.46), (0.21, 0.56), (0.14, 0.65), (0.1, 0.66)], "iron", seg=12, ink=1.0)
    lathe([(0.11, 0.655), (0.08, 0.7), (0.001, 0.715)], "iron", seg=12, ink=0.8)
    blob((0, 0, 0.73), 0.033, "gold", ink=0.6)
    tube([(0.17, 0, 0.48), (0.29, 0, 0.56), (0.34, 0, 0.67)], [0.055, 0.035, 0.024], "iron", seg=6, ink=0.8)
    tube([(cos(a) * 0.19, 0, 0.6 + sin(a) * 0.27) for a in (pi * k / 8 for k in range(9))], 0.014, "dark", seg=4, ink=0.6)
    lathe([(0.3, -0.1), (0.28, 0.05), (0.2, 0.07)], "crag", seg=9, smooth=False)
    pebbles(((-0.36, -0.12, 0.09), (0.3, -0.24, 0.07)), 9)


def cairn():
    z = -0.1
    for i, (r, h, x, turn) in enumerate(((0.36, 0.25, 0.0, 0), (0.3, 0.19, 0.04, 40), (0.26, 0.17, -0.03, 100), (0.19, 0.14, 0.02, 30), (0.15, 0.12, -0.01, 70), (0.09, 0.11, 0.01, 10))):
        with at(x, 0, z + h / 2, turn=turn, lean=(5, -6, 4, -5, 7, -3)[i]):
            blob((0, 0, 0), (r, r * 0.85, h * 0.62), "stone" if i % 2 else "stone-dim", ink=1.0, jitter=0.14, seed=i + 80, sub=2 if i < 2 else 1)
        z += h * 0.92
    clump((0.22, -0.2, 0.18), 0.16, 51, 3)
    for i, (x, y, h) in enumerate(((-0.42, -0.22, 0.26), (-0.34, -0.3, 0.18), (-0.52, -0.12, 0.17), (0.45, -0.1, 0.22), (0.38, -0.26, 0.14))):
        flower(x, y, h, 0.055, "bloom-white" if i == 3 else "bloom-blue", stem=h)
    tuft(-0.42, -0.18, 0.2, 9)
    tuft(0.44, -0.05, 0.18, 10)


BUILD = {
    "arch": arch,
    "statue": statue,
    "chest": chest,
    "puff": puff,
    "tent": tent,
    "fire": fire,
    "log": log,
    "pack": pack,
    "journal": journal,
    "kettle": kettle,
    "cairn": cairn,
}

PARTED = [
    ("chest-maw", maw, "chest", (0, 0, BODY), {}),
    ("chest-lid", chest_lid, "chest", (0, D, BODY), {}),
    ("chest-fangs-upper", upper_fangs, "chest-lid", (0, -D + 0.06, BODY), {}),
    ("chest-lock", chest_lock, "chest-lid", (0, -D - 0.04, BODY), {}),
    ("chest-fangs-lower", lower_fangs, "chest", (0, -D + 0.06, BODY), {}),
    *(("chest-eye-" + k, lambda k=k: eye(k), "chest", eye_at(k), {}) for k in EYES),
    *(("chest-pupil-" + k, lambda k=k: pupil(k), "chest-eye-" + k, eye_at(k, pupil_at(k)), {}) for k in EYES),
    ("chest-tongue", tongue, "chest", (0, 0.14, BODY), {"path": [c for x, y, z, w in TONGUE_PATH for c in (x, z, -y)]}),
    ("chest-coins", coins, "chest", (0, -0.55, 0.05), {}),
]
