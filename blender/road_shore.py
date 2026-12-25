"""The Lantern Shore: standing stones with a light in a hollow, the worn steps
down, a jetty and a rowing boat. Loaded by road.py, which exports them.

The lake lies 0.3 m above the ground the stones, jetty and boat stand on."""

from math import cos, pi, sin

import numpy as np

import road
from road import anchor, at, blob, box, loft, part, tube, world

road.TONES.update(
    {
        "shore-stone": (("#e8e0d8", "#cbc6d2"), ("#b4bdd6", "#8b93ba")),
        "soul": (("#eefaff", "#cfeaff"), ("#dff2ff", "#a9d4ff")),
    }
)
road.GLOW.add("soul")

WATER = 0.5


def ring(z, rx, ry, seg, wobble, dx=0.0, dy=0.0):
    return [(dx + cos(2 * pi * i / seg) * rx * wobble[i], dy + sin(2 * pi * i / seg) * ry * wobble[i], z) for i in range(seg)]


def standing(seed, top, rx, ry, waist=1.0, lean=0.0):
    """A low rounded stone, lopsided as a river boulder, dished to hold its light."""
    g = np.random.default_rng(seed)
    top += WATER
    seg = 9
    wobble = g.uniform(0.82, 1.16, seg)
    with at(lean=lean, turn=g.uniform(-30, 30)):
        shift = g.uniform(-0.05, 0.05, 2)
        rings = [
            ring(z, rx * k, ry * k, seg, wobble * g.uniform(0.95, 1.05, seg), shift[0] * z, shift[1] * z)
            for z, k in ((-0.3, 1.05), (0.25, 1.16), (WATER + 0.08, waist), (WATER + (top - WATER) * 0.6, 0.94), (top * 0.94, 0.74), (top, 0.46))
        ]
        x, y = shift * top
        rings.append(ring(top - 0.05, rx * 0.28, ry * 0.28, seg, wobble, x, y))
        rings.append([(x, y, top - 0.07)])
        loft(rings, "shore-stone", ink=1.0, smooth=False, caps=False)
        blob((x, y, top + 0.012), (0.085, 0.085, 0.07), "soul", ink=0.0)
        anchor("light", world((x, y, top + 0.03)))


def step(seed, width):
    """A slab worn hollow and chipped, deep enough to sit into the slope."""
    g = np.random.default_rng(seed)
    w = width / 2
    plan = [(-w, -0.46), (-w * 0.3, -0.5), (w * 0.42, -0.47), (w, -0.42), (w * 1.02, 0.36), (w * 0.4, 0.47), (-w * 0.45, 0.45), (-w * 0.98, 0.4)]
    plan = [(x + g.uniform(-0.07, 0.07), y + g.uniform(-0.05, 0.05)) for x, y in plan]
    tread = lambda y: 0.1 - 0.13 * y
    loft(
        [
            [(x * 0.98, y * 0.8, -0.75) for x, y in plan],
            [(x, y * 0.8, tread(y * 0.8) - 0.07) for x, y in plan],
            [(x * 0.93, y * 0.7, tread(y * 0.7)) for x, y in plan],
        ],
        "stone-dim",
        ink=0.8,
    )


def jetty():
    """Three planks running out over the water (+Y here), on four posts."""
    g = np.random.default_rng(4)
    deck = WATER + 0.22
    for i, x in enumerate((-0.37, 0.0, 0.37)):
        a, b = -1.7 + g.uniform(-0.08, 0.08), 2.0 + g.uniform(-0.18, 0.05)
        with at(z=deck, tilt=-4):
            box(x - 0.165, x + 0.165, a, b, -0.07, 0.012 * (i % 2), "wood", ink=0.8)
    for y in (-0.7, 0.6, 1.75):
        box(-0.6, 0.6, y - 0.07, y + 0.07, deck - 0.17, deck - 0.07, "trunk", ink=0.6)
        for s in (-1, 1):
            top = deck + (0.34 if y > 1.5 else 0.05)
            tube([(s * 0.57, y, -0.3), (s * 0.57, y, top)], 0.075, "trunk", seg=7, ink=0.9, smooth=False)
    tube([(0.57, 1.75, deck + 0.14), (0.57, 1.75, deck + 0.21)], 0.1, "cloth", seg=8, ink=0.5, smooth=False)


def rowboat():
    """An empty boat, bow toward +Y."""
    lengthwise = (-1.3, -0.95, -0.35, 0.35, 0.95, 1.45)
    beam = (0.4, 0.52, 0.6, 0.57, 0.38, 0.03)
    sheer = (0.62, 0.55, 0.52, 0.53, 0.6, 0.74)
    hull, strake = [], []
    for y, b, s in zip(lengthwise, beam, sheer):
        keel = WATER - 0.14 + (0.14 if y > 1.2 else 0.0)
        low = s - 0.11
        hull.append([(-b, y, low), (-b * 0.8, y, WATER), (-b * 0.3, y, keel), (b * 0.3, y, keel), (b * 0.8, y, WATER), (b, y, low), (b * 0.82, y, low), (b * 0.55, y, WATER + 0.1), (-b * 0.55, y, WATER + 0.1), (-b * 0.82, y, low)])
        strake.append([[(side * b * 1.04, y, low - 0.01), (side * b * 1.07, y, s), (side * b * 0.86, y, s), (side * b * 0.82, y, low - 0.01)] for side in (-1, 1)])
    loft(hull, "wood", ink=1.0)
    for k in (0, 1):
        loft([r[k] for r in strake], "slate", ink=0.8)
    box(-0.42, 0.42, -1.33, -1.26, WATER - 0.02, 0.6, "slate", ink=0.8)
    for y, b in ((-0.7, 0.55), (0.3, 0.55)):
        box(-b * 0.92, b * 0.92, y - 0.11, y + 0.11, 0.4, 0.45, "trunk", ink=0.6)
    for s in (-1, 1):
        tube([(s * 0.3, -0.95, 0.5), (s * 0.22, 0.75, 0.47)], 0.025, "cloth", seg=5, ink=0.5)
        blob((s * 0.21, 0.92, 0.47), (0.075, 0.22, 0.02), "cloth", ink=0.5)


BUILD = {
    "stele-a": lambda: standing(11, 0.85, 0.37, 0.27, 1.04, 5),
    "stele-b": lambda: standing(12, 0.48, 0.5, 0.36, 1.08, -5),
    "stele-c": lambda: standing(13, 0.66, 0.44, 0.28, 0.9, -11),
    "stele-d": lambda: standing(14, 0.42, 0.4, 0.38, 1.12, 8),
    "stele-e": lambda: standing(15, 0.74, 0.34, 0.3, 1.16, 10),
    "step-a": lambda: step(21, 2.3),
    "step-b": lambda: step(22, 1.8),
    "step-c": lambda: step(23, 2.6),
    "jetty": jetty,
    "rowboat": rowboat,
}
