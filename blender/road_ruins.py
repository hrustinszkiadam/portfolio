"""
What is left of a stone waterway that ran beside the road, from the hills to the
lake. Loaded by road.py, which exports it.

All of it is the gate's stone, with one mark of its own: a chipped band of
king-blue tiles just under the channel. A channel runs along x; its floor is
where the gate's crown is, so the two line up.
"""

from math import acos, cos, pi, radians, sin

import numpy as np
from mathutils import Vector

import road
from road import at, blob, box, loft, part, pebbles, prism, tube
from road_camp import clump, cut_stone, flower, leaf, stone, strand, tuft

road.TONES.update(
    {
        "tile": (("#3d6cf0", "#2c47b4"), ("#3554b8", "#24367e")),
        "tile-dim": (("#2f52c4", "#233a92"), ("#293f8e", "#1c2a62")),
        "rainwater": (("#86c3e6", "#70a9d6"), ("#3d5c94", "#324b7e")),
    }
)


def face(pts, mat):
    """One flat polygon, its points anticlockwise as seen; no thickness, no ink."""
    V = np.array([road.STACK[-1] @ Vector(p) for p in pts])
    F = np.array([[0, i, i + 1] for i in range(1, len(pts) - 1)])
    road.PARTS.append((V, F, [mat] * len(F), 0.0, False))


def tiles(x0, x1, y, z, h=0.24, w=0.32, seed=0, lost=0.14):
    """The band, on a face that looks toward -Y at `y`: some tiles chipped, some gone."""
    g = np.random.default_rng(seed)
    box(x0, x1, y - 0.012, y + 0.05, z - 0.035, z + h + 0.035, "crag", ink=0.0)
    n = max(1, round((x1 - x0) / w))
    step = (x1 - x0) / n
    for i in range(n):
        if g.random() < lost:
            continue
        a, b = x0 + i * step + 0.02, x0 + (i + 1) * step - 0.02
        pts = [(a, z), (b, z), (b, z + h), (a, z + h)]
        chip = g.random()
        if chip < 0.16:
            pts[2:3] = [(b, z + h * 0.45), (a + (b - a) * 0.4, z + h)]
        elif chip < 0.3:
            pts[0:1] = [(a, z + h * 0.6), (a + (b - a) * 0.55, z)]
        face([(u, y - 0.035, v) for u, v in pts], "tile" if g.random() < 0.72 else "tile-dim")


def vine(y, path, seed=0, size=0.23, spread=0.22):
    """The gate's ivy with fewer, larger leaves: these stand further off."""
    g = np.random.default_rng(seed)
    for (ax, az), (bx, bz) in zip(path, path[1:]):
        tube([(ax, y, az), (bx, y, bz)], 0.025, "trunk", seg=3, ink=0.0)
        for i in range(max(2, int(((bx - ax) ** 2 + (bz - az) ** 2) ** 0.5 / 0.29))):
            t = (i + 0.5) / max(2, int(((bx - ax) ** 2 + (bz - az) ** 2) ** 0.5 / 0.29))
            for _ in range(2):
                p = (ax + (bx - ax) * t + g.uniform(-spread, spread), y - g.uniform(0.02, 0.09), az + (bz - az) * t + g.uniform(-spread, spread) * 0.7)
                leaf(p, size * g.uniform(0.65, 1.2), "leaf-dark" if g.random() < 0.55 else "leaf", g.uniform(-1.3, 1.3))


def shaft(cx, w, d, top, seed=0, course=0.95):
    """A slender pier of squared stone on a plinth that runs into the ground."""
    g = np.random.default_rng(seed)
    stone(cx - w * 0.72, cx + w * 0.72, -d * 0.72, d * 0.72, -2.2, 0.42, "ruin-dim", bevel=0.12, ink=1.0, rough=0.02, seed=seed)
    z = 0.42
    n = max(1, round((top - z) / course))
    h = (top - z) / n
    for i in range(n):
        k = 1 - 0.1 * i / n
        hw, hd = w / 2 * k + g.uniform(-0.02, 0.03), d / 2 * k
        split = cx + g.uniform(-0.18, 0.18) * w
        spans = ((cx - hw, split), (split, cx + hw)) if i % 2 == 0 else ((cx - hw, cx + hw),)
        for j, (a, b) in enumerate(spans):
            stone(a + 0.012, b - 0.012, -hd - g.uniform(0, 0.03), hd, z + 0.025, z + h, "ruin-dim" if (i * 2 + j + seed) % 5 == 0 else "ruin", bevel=0.07, ink=0.75, rough=0.012, seed=seed * 50 + i * 3 + j)
        box(cx - hw + 0.05, cx + hw - 0.05, -hd + 0.05, hd - 0.05, z - 0.03, z + 0.05, "crag", ink=0.0)
        z += h


def ring(cx, half, spring, side, a0, a1, thick, deep, mat, seed, broken=None):
    """One voussoir of a pointed arch; `broken` slants its far end."""
    R = half * 1.25
    off = R - half

    def corner(i, j, k):
        a = (a0, a1)[k]
        if k and broken:
            a = broken[i]
        r = R - 0.02 + thick * i
        return (cx + side * (r * cos(a) - off), (-deep, deep)[j], spring + r * sin(a))

    cut_stone(corner, mat, bevel=0.065, ink=0.8, rough=0.014, seed=seed)


def extrados(cx, half, spring, thick, side, a):
    R = half * 1.25
    r = R + thick - 0.08
    return (cx + side * (r * cos(a) - (R - half)), spring + r * sin(a))


def curve(cx, half, spring, thick, side, top, n=5):
    """Points up the back of the voussoirs, from the springing to angle `top`."""
    return [extrados(cx, half, spring, thick, side, top * i / n) for i in range(n + 1)]


def channel_top(x0, x1, z, deep=0.62, seed=0, broken=()):
    """The floor slab and what is left of the two side walls, from z upward."""
    g = np.random.default_rng(seed)
    x = x0
    while x < x1 - 0.2:
        w = min(g.uniform(1.1, 1.7), x1 - x)
        if x1 - x - w < 0.4:
            w = x1 - x
        stone(x + 0.012, x + w - 0.012, -deep - 0.14, deep + 0.14, z, z + 0.24, "ruin", bevel=0.055, ink=0.85, rough=0.012, seed=seed + int(x * 37) % 997)
        x += w
    for s in (-1, 1):
        x = x0 + g.uniform(0, 0.25)
        k = 0
        while x < x1 - 0.3:
            w = min(g.uniform(0.85, 1.5), x1 - x)
            if k not in broken or s > 0:
                h = g.uniform(0.36, 0.52) * (0.6 if g.random() < 0.2 else 1)
                stone(x + 0.015, x + w - 0.015, s * deep - 0.13, s * deep + 0.13, z + 0.23, z + 0.23 + h, "ruin-dim" if g.random() < 0.25 else "ruin", bevel=0.06, ink=0.85, rough=0.022, seed=seed * 7 + k + (s > 0) * 100)
            x += w
            k += 1


HALF, SPRING, THICK, DEEP = 2.75, 3.0, 0.55, 0.55
FLOOR = 7.6


def span():
    """Two tall piers, the arch that still joins them, and the one that broke."""
    left, right = -HALF - 0.6, HALF + 0.6
    for cx, seed in ((left, 2), (right, 5)):
        shaft(cx, 1.2, 1.3, SPRING, seed)
        stone(cx - 0.74, cx + 0.74, -0.76, 0.76, SPRING - 0.02, SPRING + 0.24, "ruin", bevel=0.08, ink=0.9, seed=seed)
    apex = acos(0.25 / 1.25)
    for side in (-1, 1):
        cuts = np.linspace(0, apex, 6)
        for n, (a, b) in enumerate(zip(cuts, cuts[1:])):
            ring(0, HALF, SPRING + 0.2, side, a + 0.005, b - 0.005, THICK, DEEP + (n % 2) * 0.03, "ruin-dim" if (n + side) % 4 == 0 else "ruin", 20 + n + side * 7)
    # the wall between the arch's back and the channel
    over = curve(0, HALF, SPRING + 0.2, THICK, 1, apex, 7)
    under = curve(0, HALF, SPRING + 0.2, THICK, -1, apex, 7)
    wall = [(left - 0.5, SPRING + 0.22)] + under + over[::-1][1:] + [(right + 0.5, SPRING + 0.22), (right + 0.5, FLOOR), (left - 0.5, FLOOR)]
    prism(wall, -DEEP + 0.08, DEEP - 0.08, "ruin", ink=0.9)

    # course lines on the flat wall; only the face toward the road is ever seen
    y = -DEEP + 0.08
    for z, x0, x1 in ((4.55, -3.85, -2.6), (5.55, -3.85, -2.1), (4.55, 2.6, 3.85), (5.55, 2.1, 3.85)):
        box(x0, x1, y - 0.03, y + 0.02, z, z + 0.05, "crag", ink=0.0)
    for x, z in ((-3.1, 4.55), (-2.7, 5.55), (3.25, 3.5), (2.85, 5.55)):
        box(x, x + 0.045, y - 0.03, y + 0.02, z, z + 0.95, "crag", ink=0.0)
    tiles(left - 0.5, right + 0.5, -DEEP + 0.06, FLOOR - 0.34, seed=3)
    channel_top(left - 0.75, right + 0.5, FLOOR, seed=11, broken=(2, 3, 7))

    # the next arch, snapped off
    for n, (a, b) in enumerate(((0.0, 0.26), (0.27, 0.54), (0.55, 0.74))):
        ring(2 * right, HALF, SPRING + 0.2, -1, a, b, THICK, DEEP, "ruin-dim" if n == 1 else "ruin", 40 + n, broken=(0.8, 0.96) if n == 2 else None)
    stub = curve(2 * right, HALF, SPRING + 0.2, THICK, -1, 0.74, 3)
    x, z = stub[-1]
    prism([(right + 0.45, SPRING + 0.22)] + stub + [(x - 0.05, z + 0.55), (x - 0.5, z + 0.6), (x - 0.4, z + 1.05), (right + 0.75, FLOOR)], -DEEP + 0.08, DEEP - 0.08, "ruin", ink=0.9)
    tiles(right + 0.55, right + 0.85, -DEEP + 0.06, FLOOR - 0.34, seed=8, lost=0)
    channel_top(right + 0.5, right + 0.95, FLOOR, seed=17)

    for c, r, n, seed in (((left - 0.55, -0.55, FLOOR + 0.3), 0.42, 4, 1), ((-1.3, -0.7, FLOOR + 0.28), 0.3, 3, 2), ((1.9, -0.55, FLOOR + 0.55), 0.36, 4, 3), ((right + 0.55, -0.3, FLOOR + 0.55), 0.3, 3, 4), ((left - 0.3, -0.85, 0.42), 0.36, 4, 5)):
        clump(c, r, seed, n)
    for x, z, length, seed in ((-1.55, FLOOR + 0.1, 1.5, 1), (-1.2, FLOOR + 0.05, 0.8, 2), (2.3, FLOOR + 0.1, 2.0, 3), (right + 0.8, FLOOR, 1.5, 4)):
        strand(x, -0.8, z, length, seed)
    vine(-0.72, [(left - 0.55, 0.3), (left - 0.2, 1.6), (left - 0.45, 3.0), (left - 0.2, 4.4), (left - 0.5, 5.3)], seed=6, size=0.21, spread=0.22)
    with at(-1.9, -0.9, 0.12, turn=28, lean=16):
        stone(-0.5, 0.5, -0.35, 0.35, -0.3, 0.3, "ruin", bevel=0.09, ink=1.0, rough=0.05, seed=90)
        tiles(-0.42, 0.42, -0.36, -0.1, h=0.2, seed=91)
    with at(4.9, -0.6, 0.05, turn=-34, lean=-12):
        stone(-0.36, 0.36, -0.3, 0.3, -0.24, 0.24, "ruin-dim", bevel=0.08, ink=1.0, rough=0.06, seed=92)
    for x, y, s, seed in ((-4.2, -1.0, 0.32, 1), (4.4, -1.1, 0.3, 4)):
        tuft(x, y, s, seed)


def span_far():
    """Five piers of the line on a far slope: two arches, a gap, a broken one. No ink."""
    xs = (-14.0, -8.0, -2.0, 4.6, 10.6, 15.8)
    tops = (6.2, 7.3, 7.3, 6.6, 7.0, 4.1)
    for i, (x, top) in enumerate(zip(xs, tops)):
        box(x - 0.75, x + 0.75, -0.7, 0.7, -7.0, top, "ruin", ink=0.0, top=(0.82, 0.9))
        box(x - 0.95, x + 0.95, -0.82, 0.82, 3.3, 3.65, "ruin-dim", ink=0.0)
    for i, (a, b) in enumerate(zip(xs, xs[1:])):
        cx, half = (a + b) / 2, (b - a) / 2 - 0.65
        apex = acos(0.25 / 1.25)

        def arc(side, top, n=4):
            R = half * 1.25
            return [(cx + side * (R * cos(top * k / n) - (R - half)), 3.6 + R * 0.86 * sin(top * k / n)) for k in range(n + 1)]

        if i in (0, 1, 3):
            prism([(a, 3.6)] + arc(-1, apex) + arc(1, apex)[::-1][1:] + [(b, 3.6), (b, 7.3), (a, 7.3)], -0.55, 0.55, "ruin", ink=0.0)
            box(a - 0.3, b + 0.3, -0.62, 0.62, 7.0, 7.3, "tile", ink=0.0)
            box(a - 0.45, b + 0.4, -0.8, 0.8, 7.28, 7.62, "ruin", ink=0.0)
            for x0, x1, h in ((a, a + 2.2, 0.45), (a + 2.9, b - 0.6 - i, 0.3)):
                box(x0, x1, -0.7, 0.7, 7.6, 7.6 + h, "ruin-dim", ink=0.0)
        else:
            # a springer on each side of the gap
            for side, x, reach in ((-1, a, 0.75), (1, b, 0.45)):
                if i == 4 and side > 0:
                    continue
                pts = arc(side, apex * reach, 3)
                end = pts[-1]
                prism([(x, 3.6)] + pts + [(end[0] - side * 0.4, end[1] + 0.9), (x, 6.6 if side < 0 else 7.0)], -0.55, 0.55, "ruin", ink=0.0)
    for x, z, r in ((-13.6, 7.8, 0.8), (-5.0, 7.9, 0.6), (4.9, 7.0, 0.9), (15.8, 4.3, 1.0)):
        blob((x, -0.3, z), (r, r * 0.7, r * 0.6), "leaf-dark", ink=0.0, jitter=0.3, seed=int(z * 10))


def bough(c, r, seed, n):
    """A ragged crown: a few dark masses with light leaves on their upper sides."""
    g = np.random.default_rng(seed)
    x, y, z = c
    blob((x, y, z), (r, r * 0.8, r * 0.66), "leaf-dark", ink=0.8, sub=2, jitter=0.2, seed=seed)
    blob((x - r * 0.18, y - r * 0.22, z + r * 0.2), (r * 0.78, r * 0.72, r * 0.52), "leaf", ink=0.0, jitter=0.2, seed=seed + 1)
    for i in range(n):
        a = g.uniform(0, 2 * pi)
        b = g.uniform(-0.5, 1.2)
        p = (x + cos(a) * cos(b) * r, y - abs(sin(a)) * cos(b) * r * 0.75, z + sin(b) * r * 0.66)
        leaf(p, r * g.uniform(0.18, 0.3), "moss" if b > 0.5 and i % 2 else "leaf" if b > 0 else "leaf-dark", g.uniform(-1.2, 1.2))


def pier():
    """One pier left, leaning, with a young tree rooted in what is left of its channel."""
    with at(lean=-4.5):
        shaft(0, 1.35, 1.35, 5.0, seed=9)
        stone(-0.84, 0.84, -0.82, 0.82, 3.86, 4.1, "ruin", bevel=0.08, ink=0.9, seed=4)
        for n, (a, b) in enumerate(((0.0, 0.29), (0.3, 0.52))):
            ring(3.2, 2.5, 4.05, -1, a, b, 0.5, 0.52, "ruin-dim" if n else "ruin", 60 + n, broken=(0.58, 0.76) if n else None)
        stub = curve(3.2, 2.5, 4.05, 0.5, -1, 0.5, 2)
        end = stub[-1]
        prism([(-0.7, 4.08)] + stub + [(end[0] + 0.3, end[1] + 0.3), (end[0] + 0.12, 6.0), (1.35, 6.5), (-0.7, 6.5)], -0.5, 0.5, "ruin", ink=0.9)
        tiles(-0.7, 0.95, -0.51, 6.16, seed=13, lost=0.1)
        channel_top(-0.85, 1.55, 6.5, deep=0.56, seed=23)
        tube([(-0.2, 0, 6.5), (-0.42, 0, 7.3), (-0.3, -0.05, 8.0), (-0.5, -0.05, 8.6)], [0.17, 0.13, 0.1, 0.06], "trunk", seg=6)
        tube([(-0.36, 0, 7.5), (0.3, -0.1, 8.05), (0.55, -0.1, 8.5)], [0.08, 0.06, 0.04], "trunk", seg=5)
        for c, r, seed, n in (((-0.75, -0.1, 8.85), 0.85, 31, 11), ((0.45, -0.2, 8.6), 0.65, 33, 7), ((-0.15, 0.1, 9.45), 0.6, 35, 6)):
            bough(c, r, seed, n)
        # roots down the face
        for pts, seed in (([(-0.2, -0.5, 6.7), (-0.35, -0.72, 6.3), (-0.15, -0.78, 5.5), (-0.3, -0.72, 4.7), (-0.2, -0.7, 4.1)], 0), ([(-0.25, -0.5, 6.6), (0.15, -0.72, 6.1), (0.2, -0.75, 5.4)], 1)):
            tube(pts, [0.07, 0.06, 0.045, 0.035, 0.02][: len(pts)], "trunk", seg=4, ink=0.4)
        clump((0.7, -0.55, 6.95), 0.3, 6, 3)
        for x, z, length, seed in ((0.8, 6.6, 1.3, 7), (-0.75, 6.55, 0.9, 8)):
            strand(x, -0.75, z, length, seed)
        vine(-0.74, [(0.5, 0.4), (0.2, 1.5), (0.55, 2.6), (0.35, 3.3)], seed=8, size=0.22, spread=0.22)
    with at(1.5, -0.5, 0.12, turn=34, lean=18):
        stone(-0.42, 0.42, -0.32, 0.32, -0.28, 0.28, "ruin", bevel=0.09, ink=1.0, rough=0.05, seed=93)
    clump((-0.85, -0.75, 0.42), 0.34, 9, 4)
    pebbles(((1.15, -1.1, 0.16), (-1.3, -0.5, 0.2)), 40, "ruin-dim")
    for x, y, s, seed in ((-1.0, -1.05, 0.34, 1), (0.7, -1.05, 0.26, 2), (1.9, -0.6, 0.24, 3)):
        tuft(x, y, s, seed)


def trough(x0, x1, seed, end0=True):
    """A length of the channel on the ground: two walls, the tiles under their lip, rainwater."""
    g = np.random.default_rng(seed)
    stone(x0, x1, -0.72, 0.72, -0.5, 0.2, "ruin-dim", bevel=0.09, ink=1.0, rough=0.03, seed=seed)
    for s in (-1, 1):
        x = x0
        while x < x1 - 0.05:
            w = min(g.uniform(0.85, 1.4), x1 - x)
            if x1 - x - w < 0.45:
                w = x1 - x
            h = g.uniform(0.7, 0.86) * (0.66 if s < 0 and x + w > x1 - 0.1 else 1)
            stone(x + 0.015, x + w - 0.015, s * 0.55 - 0.18, s * 0.55 + 0.18, 0.18, h, "ruin", bevel=0.07, ink=0.95, rough=0.028, seed=seed * 3 + int(x * 11) % 97)
            x += w
    tiles(x0 + 0.1, x1 - 0.35, -0.735, 0.3, h=0.2, w=0.27, seed=seed + 1, lost=0.2)
    box(x0 + 0.02, x1 - 0.02, -0.4, 0.4, 0.18, 0.5, "rainwater", ink=0.0)
    if end0:
        stone(x0 - 0.02, x0 + 0.24, -0.4, 0.4, 0.15, 0.64, "ruin", bevel=0.06, ink=0.8, rough=0.03, seed=seed + 9)


def channel():
    """Two lengths of it, fallen and settling into the grass."""
    with at(-0.55, 0, -0.1, lean=3.5):
        trough(-2.1, 1.5, seed=51)
    with at(2.55, -0.35, -0.24, turn=-19, lean=-9):
        trough(-0.75, 0.8, seed=57, end0=False)
    with at(-3.05, -0.35, 0.02, turn=41, lean=20):
        stone(-0.3, 0.3, -0.24, 0.24, -0.18, 0.2, "ruin", bevel=0.07, ink=0.9, rough=0.05, seed=58)
    clump((-2.35, -0.45, 0.72), 0.26, 12, 3)
    clump((1.1, 0.55, 0.78), 0.22, 13, 3)
    for x, y, s, seed in ((-2.7, -0.8, 0.32, 1), (-0.9, -0.95, 0.26, 2), (0.5, -0.9, 0.22, 3), (1.7, -1.1, 0.34, 4), (3.5, -0.85, 0.28, 5)):
        tuft(x, y, s, seed)
    for i, (x, y, h) in enumerate(((-2.0, -1.0, 0.36), (-1.82, -1.08, 0.26), (1.35, -1.1, 0.3))):
        flower(x, y, h, 0.07, "bloom-white" if i == 1 else "bloom-blue", stem=h + 0.05)


def wedge(r0, r1, a0, a1, z0, z1, mat, seed=0, bevel=0.06, ink=0.8, rough=0.012, lift=(0.0, 0.0)):
    """A stone of a round wall or step; degrees from the front, clockwise from above."""

    def corner(i, j, k):
        a = radians((a0, a1)[i])
        r = (r0, r1)[j]
        return (r * sin(a), -r * cos(a), (z0, z1)[k] + (lift[i] if k else 0.0))

    if bevel:
        cut_stone(corner, mat, bevel=bevel, ink=ink, rough=rough, seed=seed)
    else:
        v = [corner(i, j, k) for i in (0, 1) for j in (0, 1) for k in (0, 1)]
        part(v, [[0, 2, 3, 1], [4, 5, 7, 6], [0, 1, 5, 4], [2, 6, 7, 3], [1, 3, 7, 5], [0, 4, 6, 2]], mat, ink)


def round_tiles(r, z, h, a0, a1, step, seed=0, lost=0.14):
    g = np.random.default_rng(seed)
    for a in np.arange(a0, a1 - 0.1, step):
        if g.random() < lost:
            continue
        chip = h * 0.5 if g.random() < 0.18 else 0.0
        p, q = radians(a + step * 0.08), radians(a + step * 0.92)
        at_ = lambda t, up: (r * sin(t), -r * cos(t), up)
        face([at_(p, z), at_(q, z), at_(q, z + h - chip), at_(p, z + h)], "tile" if g.random() < 0.72 else "tile-dim")


def fern(x, y, z, s, seed=0, turn=0.0):
    """Fronds arching out of one root, each a flat saw-edged blade seen from both sides."""
    g = np.random.default_rng(seed)
    for f in range(5):
        a = turn + f * 2 * pi / 5 + g.uniform(-0.3, 0.3)
        reach, rise = s * g.uniform(0.8, 1.15), s * g.uniform(0.7, 1.1)
        rib = [(x + cos(a) * reach * t, y + sin(a) * reach * t * 0.7, z + rise * (2.0 * t - 1.35 * t * t)) for t in (0, 0.2, 0.4, 0.6, 0.8, 1.0)]
        verts, tris = list(rib), []
        for i in range(5):
            w = s * (0.27, 0.3, 0.25, 0.18, 0.09)[i]
            px, py, pz = rib[i + 1]
            for side in (-1, 1):
                tip = len(verts)
                verts.append((px - sin(a) * w * side, py + cos(a) * w * side, pz - w * 0.45))
                tris += [[i, i + 1, tip], [i + 1, i, tip]]
        V = np.array([road.STACK[-1] @ Vector(v) for v in verts])
        road.PARTS.append((V, np.array(tris), ["leaf" if f % 2 else "leaf-dark"] * len(tris), 0.0, False))


def basin():
    """Where the water once stood to settle: round, cracked, three steps up to the rim."""
    g = np.random.default_rng(61)
    for step, (r0, r1, z0, z1, n) in enumerate(((2.8, 3.45, -0.8, 0.2, 13), (2.25, 2.9, -0.5, 0.45, 12), (1.72, 2.3, 0.2, 0.8, 11))):
        for i in range(n):
            a = i * 360 / n + step * 11
            mid = (a + 180 / n) % 360
            # the crack: a gap in the rim on the near side, its stones slumped
            slump = 34 < mid < 66
            if step == 2 and slump:
                continue
            wedge(r0, r1 + g.uniform(-0.04, 0.05), a + 0.8, a + 360 / n - 0.8, z0, z1 - (0.12 if slump and step else 0) + g.uniform(-0.02, 0.02), "ruin-dim" if (i + step) % 4 == 0 else "ruin", seed=step * 20 + i, bevel=0.07 if step == 2 else 0, ink=0.9)
    for i in range(14):
        wedge(0, 1.75, i * 360 / 14, (i + 1) * 360 / 14, -0.4, 0.46, "rainwater", bevel=0, ink=0.0)
    round_tiles(2.31, 0.5, 0.2, -97, 33, 8.2, seed=62)
    round_tiles(2.31, 0.5, 0.2, 68, 101, 8.2, seed=63)
    with at(2.0, -2.0, 0.42, turn=42, lean=17, tilt=-12):
        stone(-0.42, 0.34, -0.26, 0.26, -0.2, 0.2, "ruin", bevel=0.07, ink=1.0, rough=0.04, seed=64)
        tiles(-0.34, 0.26, -0.27, -0.06, h=0.18, w=0.2, seed=65)
    with at(2.75, -2.5, 0.05, turn=-20, lean=-8):
        stone(-0.22, 0.22, -0.2, 0.2, -0.14, 0.16, "ruin-dim", bevel=0.06, ink=0.9, rough=0.05, seed=66)
    fern(-2.55, -1.9, 0.1, 0.95, 1)
    fern(2.55, -0.9, 0.3, 0.8, 2, 0.5)
    fern(-1.2, -2.85, 0.05, 0.6, 3, 0.9)
    fern(-1.9, 1.5, 0.75, 0.75, 4)
    clump((-1.55, -1.3, 0.86), 0.3, 14, 4)
    clump((1.3, 1.45, 0.9), 0.34, 15, 3)
    for x, y, s, seed in ((-3.1, -0.9, 0.3, 1), (3.2, -1.7, 0.3, 3)):
        tuft(x, y, s, seed)


def tower():
    """A squat water tower, open to the sky, its right side fallen in."""
    R, wall, n, course = 2.6, 0.55, 18, 0.69
    g = np.random.default_rng(71)
    # courses standing in each segment, from the front round to the right and back
    height = [9, 8, 5, 3, 2, 3, 4, 6, 7, 8, 8, 9, 9, 10, 10, 10, 9, 9]
    step = 360 / n
    for i, h in enumerate(height):
        a0, a1 = -10 + i * step, -10 + (i + 1) * step
        # the back is never seen: only its crown, against the sky
        unseen = 115 < a0 < 245
        # the dark inside, seen over the broken side
        wedge(R - wall, R - (0.01 if unseen else 0.09), a0 - 0.3, a1 + 0.3, -1.6, (h - (1 if unseen else 0)) * course - (0 if unseen else 0.1), "stone-dim", bevel=0, ink=0.9)
        for c in range(h - 1 if unseen else 0, h):
            shift = step * 0.5 * (c % 2)
            low = max(c * course, -1.6 if c == 0 else 0)
            crown = c == h - 1
            if i == 0 and c < 4:
                continue
            wedge(R - (0.2 if not crown else wall), R + g.uniform(-0.02, 0.04), a0 + shift + 0.55, a1 + shift - 0.55, low - (1.6 if c == 0 else -0.035), (c + 1) * course, "ruin-dim" if g.random() < 0.16 else "ruin", seed=i * 20 + c, bevel=0, ink=0.8 if crown else 0.0)
    # tiles under where the channel came in, on what still stands that high
    top = 7 * course
    round_tiles(R + 0.03, top - 0.3, 0.27, 245, 342, 7.5, seed=72, lost=0.1)
    round_tiles(R + 0.03, top - 0.3, 0.27, -8, 24, 7.5, seed=73)
    wedge(R - 0.05, R + 0.16, 200, 250, top, top + 0.16, "ruin", bevel=0, seed=74)
    wedge(R - 0.05, R + 0.16, 251, 342, top, top + 0.16, "ruin", bevel=0, seed=75)
    # the doorway, facing the road
    half, spring = 0.62, 1.65
    y = -(R + 0.02)
    arch = [(-half, -0.3), (half, -0.3)] + [(s * (half * 1.25 * cos(a) - half * 0.25), spring + half * 1.25 * sin(a)) for s, a in [(1, acos(0.2) * k / 3) for k in range(4)] + [(-1, acos(0.2) * k / 3) for k in range(2, -1, -1)]]
    prism(arch, y - 0.04, y + 0.5, "dark", ink=0.0)
    for side in (-1, 1):
        for k in range(3):
            stone(*sorted((side * half, side * (half + 0.34))), y - 0.2, y + 0.3, k * 0.56 - (0.3 if not k else -0.02), (k + 1) * 0.55, "ruin", bevel=0.07, ink=0.9, seed=80 + k)
        cuts = np.linspace(0, acos(0.2), 4)
        for k, (a, b) in enumerate(zip(cuts, cuts[1:])):
            with at(y=y + 0.05):
                ring(0, half, spring, side, a + 0.01, b - 0.01, 0.34, 0.25, "ruin-dim" if k == 1 else "ruin", 85 + k)
    stone(-half - 0.45, half + 0.45, y - 0.55, y + 0.1, -0.9, 0.12, "ruin-dim", bevel=0.08, ink=0.9, seed=89)
    # slits
    for a in (-48, 46, 296):
        with at(turn=a):
            z = 3.7 if a < 200 else 4.3
            if a == 46:
                z = 2.3
            prism([(-0.13, z), (0.13, z), (0.13, z + 0.65), (0, z + 0.85), (-0.13, z + 0.65)], -R - 0.09, -R + 0.1, "dark", ink=0.5)
            box(-0.26, 0.26, -R - 0.17, -R, z - 0.14, z, "ruin", ink=0.7)
    # the last of the channel, arriving on a corbel at the left
    with at(-R - 0.55, 0.2, 0, turn=0):
        channel_top(-1.3, 0.55, top + 0.02, deep=0.5, seed=77)
        tiles(-0.5, 0.5, -0.5, top - 0.3, h=0.27, seed=78)
        prism([(-0.6, top - 0.3), (0.6, top - 0.3), (0.6, top - 1.3)], -0.45, 0.45, "ruin-dim", ink=0.9)
    # what fell
    for k, (x, y, s, turn, lean) in enumerate(((3.3, -1.6, 0.55, 24, 15), (4.2, -0.7, 0.4, -38, -20), (3.1, -2.6, 0.3, 55, 8), (2.3, -2.9, 0.22, 12, -30))):
        with at(x, y, s * 0.4, turn=turn, lean=lean):
            stone(-s, s, -s * 0.7, s * 0.7, -s * 0.6, s * 0.6, "ruin-dim" if k == 1 else "ruin", bevel=0.09, ink=1.0, rough=0.05, seed=95 + k)
    for c, r, m, seed in (((-1.5, -1.9, 6.85), 0.45, 4, 16), ((2.3, -0.9, 2.0), 0.42, 4, 17), ((-2.4, 0.4, 6.95), 0.5, 3, 18), ((-1.9, -2.0, 0.1), 0.45, 4, 19), ((3.5, -1.5, 0.75), 0.3, 3, 20)):
        clump(c, r, seed, m)
    for x, z, length, seed in ((-1.35, 6.75, 2.3, 11), (-1.0, 6.7, 1.2, 12), (1.5, 3.6, 1.2, 13)):
        strand(x, -(R * R - x * x) ** 0.5 - 0.14, z, length, seed, sway=0.1, size=0.16)
    vine(-R + 0.3, [(-2.1, 0.2), (-2.35, 1.4), (-2.0, 2.4), (-2.2, 3.3)], seed=14, size=0.22, spread=0.3)
    for x, y, s, seed in ((-2.6, -1.9, 0.42, 1), (4.7, -1.2, 0.4, 3)):
        tuft(x, y, s, seed)


def fallen(spots, seed):
    """Squared stones (x, y, half length, half height, turn, lean), half in the ground."""
    for i, (x, y, w, h, turn, lean) in enumerate(spots):
        with at(x, y, h * 0.6, turn=turn, lean=lean):
            stone(-w, w, -h * 1.05, h * 1.05, -h, h, "ruin-dim" if i % 3 == 1 else "ruin", bevel=0.09, ink=1.0, rough=0.045, seed=seed + i)


def blocks_a():
    fallen(((-0.55, 0.1, 0.66, 0.34, 14, -8), (0.5, -0.3, 0.42, 0.3, -32, 19), (-0.3, -0.75, 0.26, 0.2, 48, 6), (1.15, 0.25, 0.3, 0.24, 8, -28)), 100)
    # a piece of the cornice that kept its tiles
    with at(-0.62, 0.05, 0.6, turn=11, lean=-10):
        stone(-0.55, 0.5, -0.3, 0.3, -0.04, 0.34, "ruin", bevel=0.07, ink=1.0, rough=0.02, seed=106)
        tiles(-0.48, 0.42, -0.31, 0.03, h=0.22, w=0.23, seed=107, lost=0.1)
    clump((0.3, 0.3, 0.45), 0.3, 24, 3)
    pebbles(((-1.45, -0.3, 0.16), (0.9, -0.85, 0.12)), 45, "ruin-dim")
    for x, y, s, seed in ((-1.3, -0.5, 0.28, 1), (0.1, -0.95, 0.22, 2), (1.45, -0.2, 0.26, 3)):
        tuft(x, y, s, seed)


def blocks_b():
    """A springer and two courses, come down together."""
    fallen(((0.3, 0.0, 0.52, 0.36, -18, 7), (-0.7, -0.35, 0.34, 0.26, 36, -22)), 110)
    with at(0.25, 0.0, 0.84, turn=-24, lean=9):
        stone(-0.4, 0.4, -0.3, 0.3, -0.24, 0.22, "ruin", bevel=0.08, ink=1.0, rough=0.04, seed=115)
    with at(1.05, -0.35, -1.12, turn=6, lean=26):
        for k in range(2):
            ring(0, 1.3, 0.6, 1, 0.3 + k * 0.42, 0.7 + k * 0.42, 0.45, 0.3, "ruin-dim" if k else "ruin", 116 + k)
    clump((-0.35, 0.25, 0.4), 0.34, 25, 4)
    pebbles(((1.5, -0.7, 0.15), (-1.3, 0.1, 0.11)), 48, "ruin-dim")
    for x, y, s, seed in ((-1.1, -0.6, 0.3, 4), (0.6, -0.8, 0.22, 5)):
        tuft(x, y, s, seed)
    flower(-0.95, -0.75, 0.32, 0.06, "bloom-white", stem=0.36)


BUILD = {
    "span": span,
    "span-far": span_far,
    "pier": pier,
    "channel": channel,
    "basin": basin,
    "tower": tower,
    "blocks-a": blocks_a,
    "blocks-b": blocks_b,
}
