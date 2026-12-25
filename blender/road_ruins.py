"""
What is left of a stone waterway that ran beside the road, from the hills to the
lake. Loaded by road.py, which exports it.

All of it is the gate's stone, with one mark of its own: a band of king-blue
tiles under the channel, mostly lost. A channel runs along x.
"""

from math import acos, cos, radians, sin

import numpy as np
from mathutils import Vector

import road
from road import at, box, part, pebbles, prism, tube
from road_camp import block, clump, cut_stone, drape, leaf, mortar, rubble, stone, strand, tuft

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


# ---------------------------------------------------------------- the line

FACE = 0.62
BAY, WIDE, DEEP, THICK = 7.0, 1.7, 0.92, 0.66
HALF = (BAY - WIDE) / 2
APEX = acos(0.25 / 1.25)
FLOOR = 8.6
SPRING = FLOOR - HALF * 1.25 * sin(APEX) - THICK - 0.3


def shaft(x, ground, top, seed=0, courses=(1.5, 1.05, 1.35, 0.9, 1.2)):
    """A pier of massive courses from a plinth at `ground` up to `top`."""
    g = np.random.default_rng(seed)
    block(x - 1.22, x + 1.22, -1.24, 1.24, ground - 1.4, ground + 0.45, "ruin-dim", seed=seed, chip=0.24, ink=1.0)
    z, n = ground + 0.45, 0
    while z < top - 0.05:
        h = courses[(n + seed) % len(courses)]
        if top - z - h < 0.6:
            h = top - z
        w = WIDE / 2 + max(0.0, 0.16 - n * 0.06)
        split = x + g.uniform(-0.4, 0.4)
        spans = ((x - w, split), (split, x + w)) if (n + seed) % 2 else ((x - w, x + w),)
        for j, (a, b) in enumerate(spans):
            block(a + 0.01, b - 0.01, -DEEP - g.uniform(0, 0.07), DEEP, z + 0.02, z + h, "ruin-dim" if (n * 2 + j + seed) % 5 == 0 else "ruin", seed=seed * 31 + n * 3 + j, chip=float(g.uniform(0.18, 0.34)) if g.random() < 0.3 else 0.0)
        z, n = z + h, n + 1


def impost(x, z, seed):
    block(x - WIDE / 2 - 0.2, x + WIDE / 2 + 0.2, -DEEP - 0.18, DEEP + 0.18, z - 0.02, z + 0.3, seed=seed, chip=0.14, ink=1.0)


def half_arch(x, side, spring, seed, reach=1.0, floor=None, edge=None):
    """The half of a bay's arch that rises from the pier beside it, toward side -1 or 1 of
    the bay's middle at x; `reach` < 1 is broken off there. `floor` fills the wall over it."""
    cuts = np.linspace(0, APEX * reach, max(2, round(4 * reach)) + 1)
    for n, (a, b) in enumerate(zip(cuts, cuts[1:])):
        torn = (b * 0.93, b * 1.04) if reach < 1 and n == len(cuts) - 2 else None
        ring(x, HALF, spring + 0.28, side, a + 0.006, b - 0.006, THICK + (n % 2) * 0.13, 0.76 + (n % 2) * 0.05, "ruin-dim" if (n + seed) % 4 == 0 else "ruin", seed * 9 + n, broken=torn)
    if floor:
        back = curve(x, HALF, spring + 0.28, THICK, side, APEX * reach, 5)
        far = x + side * (HALF + WIDE / 2)
        end = back[-1]
        lip = [(x, floor)] if reach == 1 else [(end[0] + side * 0.1, end[1] + 0.5), (end[0] + side * 0.6, end[1] + 0.6), (end[0] + side * 0.45, floor - 0.6), (edge, floor)]
        prism([(far, spring + 0.3)] + back + lip + [(far, floor)], -FACE, FACE, "ruin", ink=0.9)


def cornice(x0, x1, seed, lost=0.5):
    """The channel on top, and what is left of its tiles."""
    channel_top(x0, x1, FLOOR, deep=0.72, seed=seed, broken=(1, 4))
    tiles(x0 + 0.5, x0 + (x1 - x0) * 0.55, -FACE - 0.02, FLOOR - 0.4, h=0.28, w=0.42, seed=seed, lost=lost)


def feet(x, ground, seed):
    g = np.random.default_rng(seed)
    clump((x + g.uniform(-1.0, 1.0), -1.15, ground + 0.5), 0.55, seed, 3)
    for k in (-1, 1):
        tuft_at(x + k * g.uniform(0.9, 1.5), -1.35, ground, g.uniform(0.45, 0.65), seed + k)


def tuft_at(x, y, z, s, seed):
    with at(z=z):
        tuft(x, y, s, seed)


def line():
    """The waterway crossing the meadow: whole bays in the distance, then a broken one,
    a lone pier, a stump and what is buried. Heights of the ground are heightAt() along
    the line it stands on in layout.ts."""
    #       x      ground
    stump, lone = (-10.5, 0.33), (-4.0, 0.28)
    whole = ((3.0, -0.43), (10.0, -1.95), (17.0, -3.52))
    piers = (lone, *whole)

    for i, (x, ground) in enumerate(piers):
        with at(x, lean=-2.2 if i == 0 else (0.7 if i == 1 else 0.0)):
            shaft(0, ground, SPRING, seed=i + 2)
            impost(0, SPRING, i)
            # a shorter pilaster carries on up to the channel
            if i:
                block(-0.55, 0.55, -FACE - 0.16, FACE, SPRING + 0.3, FLOOR, seed=i + 40)
        feet(x, ground, 21 + i)

    for i in (1, 2):
        mid = piers[i][0] + BAY / 2
        for side in (-1, 1):
            half_arch(mid, side, SPRING, i * 4 + side, floor=FLOOR)
        mortar(-FACE, ((mid - 3.3, mid - 2.1, FLOOR - 1.7), (mid + 1.6, mid + 3.3, FLOOR - 1.0)))
    # the broken bay: each pier keeps the start of its arch
    mid = piers[0][0] + BAY / 2
    half_arch(mid, 1, SPRING, 3, reach=0.72, floor=FLOOR, edge=mid + 1.55)
    half_arch(mid, -1, SPRING, 5, reach=0.45, floor=SPRING + 2.6, edge=mid - 2.4)
    mid = piers[-1][0] + BAY / 2
    half_arch(mid, -1, SPRING, 8, reach=0.55, floor=FLOOR, edge=mid - 1.5)
    cornice(mid - 2.0 - BAY * 3 + BAY, mid - 1.6, seed=31)

    # the stump, leaning, its last course split
    x, ground = stump
    with at(x, lean=5):
        shaft(0, ground, ground + 2.9, seed=9)
        block(-0.82, -0.05, -0.88, 0.9, ground + 2.9, ground + 4.2, seed=91, chip=0.55, rough=0.07)
        drape(0.2, -DEEP - 0.1, ground + 2.85, 1.1, 1.9, seed=17, leaves=6)
    feet(x, ground, 27)
    # under the broken bay and past the stump, where it all came down
    rubble(((-7.7, -0.3, 0.95, 0.5, 18, 14), (-6.6, -1.5, 0.55, 0.38, -34, -12), (-7.0, 0.9, 0.6, 0.45, 52, 26), (-8.7, -1.3, 0.38, 0.26, 70, -8)), 100)
    with at(-7.3, -0.35, 0.92, turn=-16, lean=18):
        block(-0.6, 0.6, -0.42, 0.42, -0.3, 0.3, seed=108, chip=0.3, rough=0.05)
    with at(z=0.15):
        rubble(((-13.2, -0.2, 0.8, 0.52, -22, 24), (-14.7, -0.6, 0.5, 0.36, 31, -16), (-12.6, -1.5, 0.3, 0.24, 8, 12), (-16.3, 0.1, 0.36, 0.22, -50, 9)), 120)
    pebbles(((-9.4, -1.7, 0.24), (-15.6, -1.0, 0.2), (-5.9, -1.9, 0.18), (-11.8, -1.5, 0.16)), 45, "ruin-dim")
    for x, y, z, r, seed in ((-7.6, 0.0, 1.35, 0.6, 24), (-13.8, -0.4, 0.9, 0.7, 25), (-12.2, -1.0, 0.35, 0.5, 26)):
        clump((x, y, z), r, seed, 3)
    for x, s, seed in ((-15.3, 0.6, 1), (-12.0, 0.5, 2), (-8.0, 0.55, 3), (-6.0, 0.45, 4)):
        tuft_at(x, -1.7, 0.1, s, seed)

    # ivy in a few big shapes, and one young tree rooted up in the channel
    drape(-3.6, -DEEP - 0.14, SPRING + 0.3, 1.7, 3.4, seed=3, leaves=10)
    drape(0.0, -FACE - 0.16, FLOOR + 0.45, 2.0, 2.6, seed=8, leaves=10)
    drape(10.0, -FACE - 0.2, FLOOR + 0.3, 1.4, 4.2, seed=12, leaves=9)
    drape(14.6, -FACE - 0.1, FLOOR + 0.35, 1.0, 1.5, seed=13, leaves=5)
    tube([(5.6, 0, FLOOR), (5.3, 0, FLOOR + 1.0), (5.5, 0, FLOOR + 1.8)], [0.2, 0.14, 0.08], "trunk", seg=5)
    for c, r, seed in (((5.0, 0, FLOOR + 2.0), 0.95, 31), ((6.0, -0.2, FLOOR + 1.6), 0.7, 33), ((5.6, 0.1, FLOOR + 2.7), 0.65, 35)):
        clump(c, r, seed, 4, mat="leaf")


def span():
    """One bay that still stands further on, with the start of the next."""
    for i, x in enumerate((-BAY / 2, BAY / 2)):
        shaft(x, 0.0, SPRING, seed=i + 12)
        impost(x, SPRING, i + 5)
        block(x - 0.55, x + 0.55, -FACE - 0.16, FACE, SPRING + 0.3, FLOOR, seed=i + 45)
        feet(x, 0.0, 51 + i)
    half_arch(0, -1, SPRING, 1, floor=FLOOR)
    half_arch(0, 1, SPRING, 2, floor=FLOOR)
    half_arch(BAY, -1, SPRING, 6, reach=0.55, floor=FLOOR, edge=BAY - 1.6)
    cornice(-BAY / 2 - 0.6, BAY - 1.9, seed=17)
    mortar(-FACE, ((-3.3, -1.8, FLOOR - 1.6), (1.6, 3.3, FLOOR - 1.0)))
    drape(-3.3, -FACE - 0.25, FLOOR + 0.4, 1.6, 4.4, seed=4, leaves=10)
    drape(4.5, -FACE - 0.1, FLOOR + 0.35, 1.2, 1.9, seed=6, leaves=6)
    rubble(((5.6, -0.9, 0.7, 0.45, 26, 16), (6.7, -0.1, 0.45, 0.34, -30, -20), (5.0, -1.8, 0.32, 0.24, 58, 9)), 140)
    clump((5.9, -0.5, 0.9), 0.45, 52, 3)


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
        with at(x=-0.55):
            shaft(0, 0.0, top + 0.02, seed=15)
            impost(0, top - 0.32, 15)
    # what fell
    for k, (x, y, s, turn, lean) in enumerate(((3.3, -1.6, 0.55, 24, 15), (4.2, -0.7, 0.4, -38, -20), (3.1, -2.6, 0.3, 55, 8), (2.3, -2.9, 0.22, 12, -30))):
        with at(x, y, s * 0.4, turn=turn, lean=lean):
            stone(-s, s, -s * 0.7, s * 0.7, -s * 0.6, s * 0.6, "ruin-dim" if k == 1 else "ruin", bevel=0.09, ink=1.0, rough=0.05, seed=95 + k)
    for c, r, m, seed in (((-1.5, -1.9, 6.85), 0.45, 4, 16), ((2.3, -0.9, 2.0), 0.42, 4, 17), ((-2.4, 0.4, 6.95), 0.5, 3, 18), ((-1.9, -2.0, 0.1), 0.45, 4, 19), ((3.5, -1.5, 0.75), 0.3, 3, 20)):
        clump(c, r, seed, m)
    for x, z, length, seed in ((-1.35, 6.75, 2.3, 11), (-1.0, 6.7, 1.2, 12), (1.5, 3.6, 1.2, 13)):
        strand(x, -(R * R - x * x) ** 0.5 - 0.14, z, length, seed, sway=0.1, size=0.16)
    drape(-1.9, -R + 0.45, 3.5, 1.3, 3.2, seed=14, leaves=9)
    for x, y, s, seed in ((-2.6, -1.9, 0.42, 1), (4.7, -1.2, 0.4, 3)):
        tuft(x, y, s, seed)


BUILD = {
    "line": line,
    "span": span,
    "tower": tower,
}
