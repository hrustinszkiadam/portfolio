"""
Models the landscape's clouds, peaks, buildings, rowboat and old tree, and renders
them as cel-shaded sprites for the day and the night theme: two to four flat tones
with hard edges, one key light, no textures.

    Blender -b --factory-startup -P blender/props.py [-- castle inn ...]

Writes src/assets/props/<prop>-<theme>.webp, src/components/props.json (run
`pnpm format` after) and models/props.blend. Naming props renders only those.

props.json places each sprite in the scenery's 1600x1000 viewBox and lists the
points drawn on top of it, such as lit windows and chimney tops. One Blender
unit is one viewBox unit, X runs right, Z up and Y away from the viewer. Each
prop is modelled around an anchor, its foot on the ground.

Colours come from the palettes in src/styles.css: re-run this after changing
one. There are no outlines on far props; those are for the foreground.
"""

import json
import math
import os
import re
import sys
from math import cos, radians, sin

import bmesh
import bpy
import numpy as np
from mathutils import Matrix, Vector

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, "src/assets/props")
JSON = os.path.join(ROOT, "src/components/props.json")
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
sys.dont_write_bytecode = True
from cel import Nodes, Noise, dabs, grid_faces, mesh  # noqa: E402

ONLY = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else []

CSS = open(os.path.join(ROOT, "src/styles.css")).read()


def palette(selector):
    i = CSS.index(selector + " {")
    j = CSS.index("\n}", i)
    return dict(re.findall(r"--([\w-]+):\s*(#[0-9a-fA-F]{6})\s*;", CSS[i:j]))


THEMES = {"day": palette(":root")}
THEMES["night"] = {**THEMES["day"], **palette(":root[data-theme='night']")}
# the citadel's own white, blue and silver; the sky tints and hazes them
THEMES["day"].update({
    "marble": "#f6f3f2", "marble-shade": "#a4a9d0", "royal": "#3a63c8", "royal-shade": "#253b86",
    "silver": "#dfe6f4", "silver-shade": "#8f9ac0", "crag": "#9c97bd", "crag-shade": "#66679a",
})
THEMES["night"].update({
    "marble": "#8392bb", "marble-shade": "#48567f", "royal": "#2c4a9c", "royal-shade": "#1a2a60",
    "silver": "#aebbe0", "silver-shade": "#5f6e9c", "crag": "#47517a", "crag-shade": "#2c345a",
})


def linear(hexc, k=1.0):
    def ch(c):
        c = min(1.0, c * k)
        return c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4

    return tuple(ch(int(hexc[i : i + 2], 16) / 255) for i in (1, 3, 5)) + (1,)


# material: (lit colour, shade colour or a factor darkening the lit one)
TONES = {
    "castle": ("castle", "castle-shade"),
    "stone": ("stone", "stone-shade"),
    "stone-dim": ("stone-shade", 0.9),
    "slate": ("slate", "slate-shade"),
    "plaster": ("plaster", "plaster-shade"),
    "plaster-dim": ("plaster-shade", 0.9),
    "roof": ("roof", "roof-shade"),
    "wood": ("wood", "wood-shade"),
    "timber": ("timber", 0.7),
    "glass": ("glass", 1.0),
    "sign": ("sign", 0.75),
    "boat-ink": ("boat-shade", 1.0),
    "flat-boat": ("boat", 1.0),
    "flat-boat-shade": ("boat-shade", 1.0),
    "flat-inner": ("boat-inner", 1.0),
    "flat-rim": ("boat-rim", 1.0),
    "flat-oar": ("boat-oar", 1.0),
    "trunk": ("trunk", "trunk-shade"),
    "shutter": ("slate", "slate-shade"),
    "stone-mark": ("stone-shade", 1.0),
    "ink": ("trunk-shade", 1.0),
    "marble": ("marble", "marble-shade"),
    "royal": ("royal", "royal-shade"),
    "silver": ("silver", "silver-shade"),
    "crag": ("crag", "crag-shade"),
    "deep": ("royal-shade", 0.55),
}
# painted with dabs: tones from dark to light, and the light levels between them
MASSES = {
    "leaves": (("tree-0", "tree-1", "tree-2", "tree-3"), (0.13, 0.42, 0.80)),
    "cloud": (("cloud-shade-1", "cloud-shade-0", "cloud-mid", "cloud-lit"), (0.07, 0.30, 0.62)),
}
# outline materials are drawn on the inside of a pushed-out shell only
INKS = {"boat-ink", "ink"}

bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
MATS = {}


def mat(key):
    if key in MATS:
        return MATS[key]
    m = bpy.data.materials.new(key)
    nt = m.node_tree
    nt.nodes.clear()
    diff = nt.nodes.new("ShaderNodeBsdfDiffuse")
    rgb = nt.nodes.new("ShaderNodeShaderToRGB")
    ramp = nt.nodes.new("ShaderNodeValToRGB")
    ramp.color_ramp.interpolation = "CONSTANT"
    ramp.color_ramp.elements[1].position = 0.2
    emit = nt.nodes.new("ShaderNodeEmission")
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    nt.links.new(diff.outputs[0], rgb.inputs[0])
    nt.links.new(rgb.outputs[0], ramp.inputs[0])
    nt.links.new(ramp.outputs[0], emit.inputs[0])
    nt.links.new(emit.outputs[0], out.inputs[0])
    if key in INKS:
        m.use_backface_culling = True
        m.use_transparent_shadow = True
        path = nt.nodes.new("ShaderNodeLightPath")
        clear = nt.nodes.new("ShaderNodeBsdfTransparent")
        mix = nt.nodes.new("ShaderNodeMixShader")
        nt.links.new(path.outputs["Is Shadow Ray"], mix.inputs[0])
        nt.links.new(emit.outputs[0], mix.inputs[1])
        nt.links.new(clear.outputs[0], mix.inputs[2])
        nt.links.new(mix.outputs[0], out.inputs[0])
    MATS[key] = m
    return m


def mass(key):
    """A material for dabs(), lit by the normal each dab carries."""
    m = bpy.data.materials.new(key)
    n = Nodes(m.node_tree)
    ramp = n.add("ShaderNodeValToRGB", {0: n.light(n.attr("nrm", "Vector", "INSTANCER"))})
    ramp.color_ramp.interpolation = "CONSTANT"
    for cut in MASSES[key][1][1:]:
        ramp.color_ramp.elements.new(cut)
    for e, cut in zip(ramp.color_ramp.elements, (0, *MASSES[key][1])):
        e.position = cut
    n.add("ShaderNodeOutputMaterial", {0: n.add("ShaderNodeEmission", {0: ramp})})
    return m


ROCK = {}


def rock(top, foot):
    """Two tones of stone fading into the mist at the foot, and two of snow."""
    m = bpy.data.materials.new("rock")
    n = Nodes(m.node_tree)

    def colour(name):
        ROCK[name] = n.add("ShaderNodeRGB")
        return ROCK[name].outputs[0]

    lit = n.math("GREATER_THAN", n.light(), 0.3)
    z = n.add("ShaderNodeSeparateXYZ", {0: n.add("ShaderNodeNewGeometry").outputs["Position"]}).outputs[2]
    fade = n.step(top, foot, z)
    stone = n.mix(lit, n.mix(fade, colour("far-0"), colour("far-1")), n.mix(fade, colour("far-lit-0"), colour("far-lit-1")))
    snow = n.mix(lit, colour("snow"), colour("snow-lit"))
    n.add("ShaderNodeOutputMaterial", {0: n.add("ShaderNodeEmission", {0: n.mix(n.attr("snow"), stone, snow)})})
    return m


def paint(theme):
    pal = THEMES[theme]
    for name, node in ROCK.items():
        node.outputs[0].default_value = linear(pal[name])
    for key, (tones, _) in MASSES.items():
        ramp = next(n for n in bpy.data.materials[key].node_tree.nodes if n.type == "VALTORGB")
        for e, tone in zip(ramp.color_ramp.elements, tones):
            e.color = linear(pal[tone])
    for key, m in MATS.items():
        lit, shade = TONES[key]
        ramp = next(n for n in m.node_tree.nodes if n.type == "VALTORGB")
        ramp.color_ramp.elements[1].color = linear(pal[lit])
        ramp.color_ramp.elements[0].color = (
            linear(pal[lit], shade) if isinstance(shade, float) else linear(pal[shade])
        )


PROPS = {}
CURRENT = None


def prop(name):
    global CURRENT
    c = bpy.data.collections.new(name)
    scene.collection.children.link(c)
    PROPS[name] = {"coll": c, "lights": [], "points": {}}
    CURRENT = PROPS[name]
    return CURRENT


def obj(name, bm, key):
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    ob = bpy.data.objects.new(name, me)
    CURRENT["coll"].objects.link(ob)
    me.materials.append(mat(key))
    return ob


def prism(name, profile, axis, a0, a1, key):
    """A polygon in the plane across `axis` (as (u, z) points), extruded
    along that axis from a0 to a1."""
    bm = bmesh.new()

    def at(u, z, a):
        return (a, u, z) if axis == "x" else (u, a, z)

    f0 = [bm.verts.new(at(u, z, a0)) for u, z in profile]
    f1 = [bm.verts.new(at(u, z, a1)) for u, z in profile]
    bm.faces.new(f0)
    bm.faces.new(f1[::-1])
    n = len(profile)
    for k in range(n):
        bm.faces.new([f0[k], f0[(k + 1) % n], f1[(k + 1) % n], f1[k]])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    return obj(name, bm, key)


def box(name, x0, x1, y0, y1, z0, z1, key):
    return prism(name, [(x0, z0), (x1, z0), (x1, z1), (x0, z1)], "y", y0, y1, key)


def slab(name, quad, t, key):
    """A roof plane: the quad is its top face, it is t thick below it."""
    bm = bmesh.new()
    a, b, c = (Vector(p) for p in quad[:3])
    n = (b - a).cross(c - a).normalized()
    if n.z < 0:
        n = -n
    top = [bm.verts.new(p) for p in quad]
    bot = [bm.verts.new(Vector(p) - n * t) for p in quad]
    bm.faces.new(top)
    bm.faces.new(bot[::-1])
    for k in range(4):
        bm.faces.new([top[k], top[(k + 1) % 4], bot[(k + 1) % 4], bot[k]])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    return obj(name, bm, key)


def gable_house(name, x0, x1, y0, y1, wall, gable, wall_key, roof_key, ridge="y", ov=1.4, t=0.9):
    """A house with a pitched roof. ridge="y": the gable faces the viewer;
    ridge="x": the eaves do."""
    if ridge == "y":
        m = (x0 + x1) / 2
        prism(name, [(x0, 0), (x1, 0), (x1, wall), (m, wall + gable), (x0, wall)], "y", y0, y1, wall_key)
        k = gable / (m - x0)
        top = wall + gable + t * 0.6
        for side, e in (("l", x0 - ov), ("r", x1 + ov)):
            ez = top - abs(m - e) * k
            slab(f"{name}-roof-{side}", [(e, y0 - ov, ez), (m, y0 - ov, top), (m, y1 + ov, top), (e, y1 + ov, ez)], t, roof_key)
    else:
        m = (y0 + y1) / 2
        prism(name, [(y0, 0), (y1, 0), (y1, wall), (m, wall + gable), (y0, wall)], "x", x0, x1, wall_key)
        k = gable / (m - y0)
        top = wall + gable + t * 0.6
        for side, e in (("f", y0 - ov), ("b", y1 + ov)):
            ez = top - abs(m - e) * k
            slab(f"{name}-roof-{side}", [(x0 - ov, e, ez), (x0 - ov, m, top), (x1 + ov, m, top), (x1 + ov, e, ez)], t, roof_key)


def smooth(ob, angle=40):
    for o in bpy.context.selected_objects:
        o.select_set(False)
    bpy.context.view_layer.objects.active = ob
    ob.select_set(True)
    bpy.ops.object.shade_smooth_by_angle(angle=radians(angle))
    ob.select_set(False)


def cylinder(name, cx, cy, r, z0, z1, key, taper=1.0, seg=32):
    bm = bmesh.new()
    bmesh.ops.create_cone(bm, cap_ends=True, segments=seg, radius1=r, radius2=r * taper, depth=z1 - z0)
    bmesh.ops.translate(bm, verts=bm.verts, vec=(cx, cy, (z0 + z1) / 2))
    ob = obj(name, bm, key)
    smooth(ob)
    return ob


def cone(name, cx, cy, r, z0, h, key, seg=32, turn=0.0):
    bm = bmesh.new()
    bmesh.ops.create_cone(bm, cap_ends=True, segments=seg, radius1=r, radius2=0, depth=h, matrix=Matrix.Rotation(turn, 4, "Z"))
    bmesh.ops.translate(bm, verts=bm.verts, vec=(cx, cy, z0 + h / 2))
    ob = obj(name, bm, key)
    smooth(ob, 60)
    return ob


def window(name, x, z, w, h, face_y, arch=True, lit=True, key="glass", turn=None):
    """A window in a wall whose face is at face_y (facing -Y), or on a round
    tower of radius face_y turned by `turn` radians from the front. Lit ones are
    listed for the night's lamplight."""
    pts = [(x - w / 2, z), (x + w / 2, z)]
    if arch:
        for k in range(0, 9):
            a = math.pi * k / 8
            pts.append((x + cos(a) * w / 2, z + h - w / 2 + sin(a) * w / 2))
    else:
        pts += [(x + w / 2, z + h), (x - w / 2, z + h)]
    if turn is None:
        ob = prism(name, pts, "y", face_y - 0.35, face_y + 0.6, key)
    else:
        # local frame: tower axis at the origin, window on the -Y face
        ob = prism(name, [(u - x, v) for u, v in pts], "y", -face_y - 0.35, -face_y + 1.2, key)
        ob.location = (x, 0, 0)
    if lit:
        CURRENT["lights"].append(ob)
    return ob


def ink(ob, w, key="boat-ink"):
    """An inked outline: a shell pushed out by w, facing inward, so only its
    far side shows past the silhouette (the inverted hull)."""
    n = len(ob.data.materials)
    for _ in range(n):
        ob.data.materials.append(mat(key))
    mod = ob.modifiers.new("ink", "SOLIDIFY")
    mod.thickness = w
    mod.offset = 1
    mod.use_flip_normals = True
    mod.use_rim = False
    mod.material_offset = n
    return ob


def spline(pts, n):
    """n points along a Catmull-Rom curve through pts."""
    P = [Vector(p) for p in pts]
    P = [P[0] * 2 - P[1]] + P + [P[-1] * 2 - P[-2]]
    out = []
    for i in range(n):
        u = i / (n - 1) * (len(P) - 3)
        k = min(int(u), len(P) - 4)
        t = u - k
        p0, p1, p2, p3 = P[k : k + 4]
        out.append(0.5 * (2 * p1 + (p2 - p0) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t * t + (3 * p1 - p0 - 3 * p2 + p3) * t ** 3))
    return out


def tube(name, pts, radii, key, seg=10, n=None):
    """A round tube along a smooth curve through pts; its radius runs
    through `radii` (spread evenly along it), 0 for a point."""
    n = n or max(6, len(pts) * 5)
    C = spline(pts, n)
    R = spline([(r, 0, 0) for r in radii], n) if len(radii) > 1 else [Vector((radii[0], 0, 0))] * n
    bm = bmesh.new()
    rings = []
    up = Vector((0, 0, 1))
    for i, c in enumerate(C):
        t = (C[min(i + 1, n - 1)] - C[max(i - 1, 0)]).normalized()
        if abs(t.dot(up)) > 0.95:
            up = Vector((1, 0, 0))
        a = t.cross(up).normalized()
        b = t.cross(a).normalized()
        up = b * -1 if b.dot(up) < 0 else b
        r = max(R[i].x, 0.02)
        rings.append([bm.verts.new(c + (a * cos(2 * math.pi * j / seg) + b * sin(2 * math.pi * j / seg)) * r) for j in range(seg)])
    for i in range(n - 1):
        for j in range(seg):
            bm.faces.new([rings[i][j], rings[i][(j + 1) % seg], rings[i + 1][(j + 1) % seg], rings[i + 1][j]])
    bm.faces.new(rings[0][::-1])
    bm.faces.new(rings[-1])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    ob = obj(name, bm, key)
    for f in ob.data.polygons:
        f.use_smooth = True
    return ob


def place(objs, M):
    """Moves a group of objects by the matrix M."""
    for ob in objs:
        ob.matrix_world = M @ ob.matrix_world


def made(since):
    """The objects made in the current prop since `since` were counted."""
    return list(CURRENT["coll"].objects)[since:]


def on_tower(ob, cx, cy, turn):
    """Moves a window made at the origin onto a tower at (cx, cy), turned."""
    ob.location = (cx, cy, 0)
    ob.rotation_euler.z = turn


def point(name, *p):
    CURRENT["points"].setdefault(name, []).append(Vector(p))


def turret(name, x, y, r, top, roof):
    """A round tower with a wider head and a flared roof."""
    cylinder(name, x, y, r, 0, top, "stone")
    cylinder(f"{name}-corbel", x, y, r, top - 13, top - 10, "stone", taper=1.16)
    cylinder(f"{name}-head", x, y, r * 1.16, top - 10, top, "stone")
    cylinder(f"{name}-skirt", x, y, r * 1.5, top, top + roof * 0.2, "slate", taper=0.66)
    cone(f"{name}-roof", x, y, r * 0.99, top + roof * 0.2, roof * 0.8, "slate")


def castle():
    """A keep, a great hall and a gatehouse on the crest, which hides their feet."""
    p = prop("castle")
    p["anchor"] = (940, 600)
    p["view"] = (5, 9)
    box("wall", -48, 56, -8, 0, 0, 70, "stone")
    for i in range(12):
        box(f"wall-m{i}", -46 + i * 8.6, -41.4 + i * 8.6, -8.6, -5.6, 69, 74, "stone")
    box("hall", -8, 40, 4, 28, 0, 96, "stone")
    prism("hall-roof", [(0.5, 95), (31.5, 95), (16, 127)], "x", -8, 42, "slate")
    for i, x in enumerate((13, 29)):
        prism(f"dormer-{i}", [(x - 4, 98), (x + 4, 98), (x + 4, 105), (x, 111), (x - 4, 105)], "y", 1, 14, "stone")
        for d in (-1, 1):
            slab(f"dormer-roof-{i}{d}", [(x + d * 5.6, -0.4, 103.4), (x, -0.4, 111.8), (x, 14, 111.8), (x + d * 5.6, 14, 103.4)], 1.1, "slate")
        window(f"dormer-w{i}", x, 99.5, 3, 6.4, 1)
    turret("keep", -17, 6, 14, 144, 42)
    turret("corner", -48, -4, 8, 88, 27)
    box("gate", 46, 64, -11, 7, 0, 86, "stone")
    box("gate-head", 44.8, 65.2, -12.2, 8.2, 78, 86, "stone")
    cone("gate-roof", 55, -2, 16.4, 86, 27, "slate", seg=4, turn=math.pi / 4)
    cylinder("pole", -17, 6, 0.4, 185, 197, "timber", seg=8)
    prism("flag", [(-16.6, 196.6), (-4, 193.2), (-16.6, 189.8)], "y", 5.6, 6.4, "sign")
    for i, (cx, cy, r, z, w, h, turn) in enumerate(
        ((-17, 6, 16.3, 135, 3.4, 6, 0.15), (-17, 6, 14, 108, 3.6, 8, 0.15), (-17, 6, 14, 84, 3.6, 8, 0.15), (-48, -4, 9.4, 79.6, 2.8, 5.4, 0.15))
    ):
        on_tower(window(f"tw-{i}", 0, z, w, h, r, turn=0), cx, cy, turn)
    for i, x in enumerate((13, 21, 29)):
        window(f"hw-{i}", x, 80, 3.4, 9, 4)
    window("gw", 55, 64, 3.6, 8, -11)


def inn():
    p = prop("inn")
    p["anchor"] = (540, 638)
    p["view"] = (3, 4)
    gable_house("front", 0, 44, 0, 30, 32, 28, "plaster", "roof", ov=5)
    gable_house("wing", 44, 98, 3, 30, 24, 14, "plaster-dim", "roof", ridge="x", ov=3)
    box("chimney", 78, 86, 18, 24, 28, 58, "stone-dim")
    box("chimney-cap", 77, 87, 17, 25, 58, 61, "stone")
    point("chimney", 82, 21, 61)
    T, y = 1.5, -0.25
    for i, (x0, z0, x1, z1) in enumerate(
        ((1, 0, 1, 32), (43, 0, 43, 32), (22, 32, 22, 58), (0, 32, 44, 32), (0, 17, 44, 17),
         (2.5, 18.5, 14, 31), (41.5, 18.5, 30, 31), (66, 0, 66, 24), (97, 0, 97, 24), (44, 23, 98, 23))
    ):
        dx, dz = x1 - x0, z1 - z0
        L = math.hypot(dx, dz)
        nx, nz = -dz / L * T / 2, dx / L * T / 2
        prism(f"beam-{i}", [(x0 + nx, z0 + nz), (x1 + nx, z1 + nz), (x1 - nx, z1 - nz), (x0 - nx, z0 - nz)], "y", y - 0.5, y + 0.4, "timber")
    for i, (x, z, w, h) in enumerate(
        ((9.5, 21, 7, 8), (34.5, 21, 7, 8), (8.5, 5.5, 7, 7), (35.5, 5.5, 7, 7), (58.5, 8, 7, 7), (75.5, 8, 7, 7), (22, 41, 5.5, 6))
    ):
        window(f"win-{i}", x, z, w, h, 2.6 if x > 44 else -0.4, arch=False)
    window("door", 22, 0, 8, 12, -0.5, lit=False, key="timber")
    box("plinth", -0.6, 44.6, -0.8, 1, 0, 3, "stone-dim")
    box("step", 16.5, 27.5, -3.4, 0, 0, 1.4, "stone")
    for i, (x, z, w, h) in enumerate(((9.5, 21, 7, 8), (34.5, 21, 7, 8), (8.5, 5.5, 7, 7), (35.5, 5.5, 7, 7))):
        for m in (-1, 1):
            a = x + m * (w / 2 + 1.5)
            box(f"shutter-{i}{m}", a - 1.2, a + 1.2, -1.1, 0, z, z + h, "shutter")
    for i, x in enumerate((57, 77)):
        m = x + 1.5
        prism(f"dormer-{i}", [(m - 5, 25), (m + 5, 25), (m + 5, 30.5), (m, 36), (m - 5, 30.5)], "y", 1.6, 14, "plaster-dim")
        for d in (-1, 1):
            slab(f"dormer-roof-{i}{d}", [(m + d * 6.6, 0, 29.4), (m, 0, 36.9), (m, 14, 36.9), (m + d * 6.6, 14, 29.4)], 1.1, "roof")
        window(f"dormer-w{i}", m, 26, 4.4, 5, 1.6, arch=False)
    box("bracket", -9, 1, -2, -1, 23.5, 25, "timber")
    box("sign", -12, -3, -2.2, -0.8, 14, 21.5, "sign")


def village():
    p = prop("village")
    p["anchor"] = (1336, 637)
    p["view"] = (3, 5)
    for name, x, w, wall, gable, d, wood in (
        ("h1", -64, 16, 12, 10, 12, True),
        ("h2", -30, 18, 13, 11, 14, False),
        ("h3", 48, 15, 11, 9, 12, True),
    ):
        gable_house(name, x, x + w, 0, d, wall, gable, "wood" if wood else "plaster", "roof", ov=2.4, t=1.8)
        window(f"{name}-w", x + w / 2, wall - 7, 4, 4, -0.2, arch=False)
    box("h2-chimney", -18, -15.6, 6, 8.4, 14, 26, "roof")
    point("chimney", -16.8, 7.2, 26)
    box("h3-chimney", 58, 60.4, 6, 8.4, 12, 20, "roof")
    point("chimney", 59.2, 7.2, 20)
    gable_house("nave", 4, 26, 2, 16, 16, 9, "plaster", "slate", ridge="x", ov=2.4, t=1.8)
    box("bell", 26, 36, 2, 12, -3, 34, "stone")
    prism("spire", [(25.2, 34), (36.8, 34), (31, 57)], "y", 1.4, 12.6, "slate")
    window("bell-w", 31, 23, 3.4, 5, 2, lit=False)
    window("nave-w", 15, 6, 4, 4, 2, arch=False)


def boat():
    """
    The numbers are the boat's original 2D drawing: x along the boat, y down the
    picture, scaled by S about the anchor. The hull's sections are solved so the
    model, seen from EL degrees above, draws exactly those lines.
    """
    p = prop("boat")
    p["anchor"] = (980, 688)
    EL = 20
    p["view"] = (EL, 0)
    e = radians(EL)
    S = 1.8
    n0 = len(p["coll"].objects)

    def quad(a, c, b, t):
        return (1 - t) ** 2 * a + 2 * t * (1 - t) * c + t * t * b

    def solve_x(x0, cx, x1, x):
        """t where a quadratic's x(t) = x (x monotonic)"""
        lo, hi = 0.0, 1.0
        rising = x1 > x0
        for _ in range(40):
            m = (lo + hi) / 2
            if (quad(x0, cx, x1, m) < x) == rising:
                lo = m
            else:
                hi = m
        return (lo + hi) / 2

    def near_y(x):  # M-18 -3 Q0 1 18 -4
        return quad(-3, 1, -4, (x + 18) / 36)

    def far_y(x):  # M-18 -3 Q0 -8 18 -4
        return quad(-3, -8, -4, (x + 18) / 36)

    def keel_y(x):  # L14 2 Q0 6 -15 2, with the raked stem and stern
        if x <= -15:
            return -3 + (x + 18) / 3 * 5
        if x >= 14:
            return 2 - (x - 14) / 4 * 6
        return quad(2, 6, 2, solve_x(14, 0, -15, x))

    def band_y(x):  # M16 -1 Q0 3 -17 -1: the top of the shaded band
        if x <= -17 or x >= 16:
            return None
        return quad(-1, 3, -1, solve_x(16, 0, -17, x))

    def to3d(x, yd, sy):
        """The point at depth yd that the camera sees at the drawing's (x, sy)."""
        up = -sy
        return Vector((x, yd, (up - yd * sin(e)) / cos(e)))

    def screen_y(v):
        return -(v.z * cos(e) + v.y * sin(e))

    # the hull: half-elliptic sections through both gunwales, as deep as
    # the keel line needs
    N, M = 72, 16
    bm_out, bm_in = bmesh.new(), bmesh.new()
    rings_out, rings_in = [], []
    for i in range(N + 1):
        x = -17.96 + 35.92 * i / N
        yn, yf = near_y(x), far_y(x)
        h = (yn - yf) / 2
        b = h / sin(e)
        uc = -(yn + yf) / 2
        zg = uc / cos(e)
        d = math.sqrt(max((uc + keel_y(x)) ** 2 - h * h, 0)) / cos(e)
        ro, ri = [], []
        for j in range(M + 1):
            f = math.pi * j / M
            ro.append(bm_out.verts.new((x, -b * cos(f), zg - d * sin(f))))
            ri.append(bm_in.verts.new((x, -b * 0.92 * cos(f), zg - d * 0.9 * sin(f))))
        rings_out.append(ro)
        rings_in.append(ri)
    for rings, bm in ((rings_out, bm_out), (rings_in, bm_in)):
        for i in range(N):
            for j in range(M):
                bm.faces.new([rings[i][j], rings[i + 1][j], rings[i + 1][j + 1], rings[i][j + 1]])
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    for f in bm_out.faces:
        c = f.calc_center_median()
        top = band_y(c.x)
        if top is not None and c.y < 0 and screen_y(c) > top:
            f.material_index = 1
    hull = obj("hull", bm_out, "flat-boat")
    hull.data.materials.append(mat("flat-boat-shade"))
    obj("inside", bm_in, "flat-inner")

    def gunwale(side, sgn):
        pts = []
        for i in range(0, N + 1, 3):
            x = -17.96 + 35.92 * i / N
            yn, yf = near_y(x), far_y(x)
            b = (yn - yf) / 2 / sin(e)
            pts.append(Vector((x, sgn * b, -(yn + yf) / 2 / cos(e))))
        tube(f"rim-{side}", pts, [0.5], "flat-rim", seg=8, n=len(pts) * 2)

    gunwale("near", -1)
    gunwale("far", 1)

    for k, (xf, yf_, xn, yn_) in enumerate(((-8, -6.2, -7, -1.4), (5, -6.6, 6, -1.6))):
        bf = (near_y(xf) - far_y(xf)) / 2 / sin(e)
        bn = (near_y(xn) - far_y(xn)) / 2 / sin(e)
        a = to3d(xf, bf * 0.9, yf_ + 0.3)
        c = to3d(xn, -bn * 0.9, yn_ - 0.3)
        tube(f"bench-{k}", [a, c], [0.8], "flat-rim", seg=6, n=4)

    # the camera's plane, for things drawn flat-on: the blade, the lantern
    right = Vector((1, 0, 0))
    upv = Vector((0, sin(e), cos(e)))
    view = right.cross(upv)

    def card(name, cx, cy, rx, ry, key, rot=0.0, round_=False, depth=0.0):
        r = radians(rot)
        R = right * cos(r) + upv * sin(r)
        U = -right * sin(r) + upv * cos(r)
        c = to3d(cx, depth, cy)
        bm = bmesh.new()
        if round_:
            ring_ = [c + R * rx * cos(2 * math.pi * k / 32) + U * ry * sin(2 * math.pi * k / 32) for k in range(32)]
        else:
            ring_ = [c + R * sx * rx + U * sy * ry for sx, sy in ((-1, -1), (1, -1), (1, 1), (-1, 1))]
        f0 = [bm.verts.new(v - view * 0.15) for v in ring_]
        f1 = [bm.verts.new(v + view * 0.15) for v in ring_]
        bm.faces.new(f0)
        bm.faces.new(f1[::-1])
        n = len(ring_)
        for k in range(n):
            bm.faces.new([f0[k], f0[(k + 1) % n], f1[(k + 1) % n], f1[k]])
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
        return obj(name, bm, key)

    ink(tube("oar", [to3d(-24, 0, -0.6), to3d(11.1, 0, -3.7)], [0.7], "flat-oar", seg=10, n=4), 0.25)
    ink(card("blade", -26, -0.6, 5, 2, "flat-oar", rot=5, round_=True), 0.25)

    tube("post", [to3d(15, 0, -4), to3d(15, 0, -11.45)], [0.45], "flat-boat-shade", seg=6, n=2)
    tube("arm", [to3d(14.55, 0, -11), to3d(18, 0, -11)], [0.45], "flat-boat-shade", seg=6, n=2)
    card("lantern", 18, -9.3, 1.4, 1.7, "glass", depth=-0.3)
    CURRENT["lights"].append(bpy.data.objects["lantern"])

    place(made(n0), Matrix.Scale(S, 4))


def tree():
    p = prop("tree")
    p["anchor"] = (228, 645.92)
    p["view"] = (0, 0)
    limbs = (
        ([(0, 0, -4), (1, 0, 18), (-3, 0, 48), (-6, 0, 74), (-20, 0, 106)], [11, 6.6, 5.4, 4.8, 3], 16),
        ([(-4, 0, 58), (4, 0, 84), (22, 0, 112)], [4.4, 3.6, 2], 12),
        ([(-4, 0, 70), (2, 4, 96), (4, 6, 125)], [4, 3, 2], 10),
        ([(-3, 0, 62), (-26, 2, 88), (-46, 2, 106)], [3, 2.4, 1.2], 10),
        *(([(cos(a) * 3, sin(a) * 3, 8), (cos(a) * 10, sin(a) * 7, 1), (cos(a) * 19, sin(a) * 10, -3)], [4.4, 2.6, 0.4], 8) for a in (-2.6, -0.5, 0.5, 3.4)),
    )
    for i, (pts, radii, seg) in enumerate(limbs):
        tube(f"limb-{i}", pts, radii, "trunk", seg=seg, n=len(pts) * 7)
    crown = [
        (-34, 0, 112, 27), (-60, 6, 105, 21), (-10, -6, 126, 31), (24, 0, 115, 27), (50, 4, 105, 21), (-38, 4, 136, 23),
        (2, 4, 148, 24), (30, 2, 139, 22), (-22, -14, 101, 20), (12, -14, 97, 20), (64, 6, 118, 14), (-68, 6, 121, 14),
    ]
    mid = np.array([-2, 0, 118.0])
    dabs("leaves", crown, 0.55, lambda s: 3.4, mass("leaves"), p["coll"], lambda q: (q - mid) / 70 * 0.55, seed=3, ragged=0.09, squash=0.86)


def cumulus(name, anchor, towers, seed):
    """Towers of puffs (x, top, half-width, y) on one flat base."""
    p = prop(name)
    p["anchor"] = anchor
    p["view"] = (0, 0)
    r = np.random.default_rng(seed)
    balls = []
    for x, top, half, y in towers:
        n = max(3, int(top / 26))
        group = []
        for k in range(n):
            t = k / (n - 1)
            s = half * (0.60 - 0.27 * t**0.9) * r.uniform(0.88, 1.12)
            group.append((x + r.normal() * half * 0.18, y + r.normal() * 14, s * 0.35 + t * (top - s * 1.3), s))
        for side in (-1, 1):
            for k in range(3):
                s = half * r.uniform(0.2, 0.34)
                group.append((x + side * half * (0.62 + 0.24 * k), y - 6 * k, s * 0.45, s))
        for bx, by, bz, s in list(group):
            for _ in range(7):
                a, q = r.uniform(-0.1, math.pi + 0.1), s * r.uniform(0.22, 0.42)
                group.append((bx + cos(a) * s * 0.9, by - r.uniform(-0.2, 0.6) * s, bz + sin(a) * s * 0.9, q))
        balls += [(*b, x, top, half) for b in group]
    # each tower is shaded as one mass: bright head, shaded flank and base
    material = bpy.data.materials.get("cloud") or mass("cloud")
    for i, (x, top, half, _) in enumerate(towers):
        own = [b[:4] for b in balls if b[4:] == (x, top, half) and b[2] + b[3] > 0]
        lump = lambda q, x=x, top=top, half=half: np.stack([(q[:, 0] - x) / half * 0.8, np.full(len(q), -0.3), (q[:, 2] / top - 0.52) * 1.5], -1)
        dabs(f"{name}-{i}", own, 0.10, lambda s: min(max(s * 0.3, 4.2), 15), material, p["coll"], lump, seed=seed + i)


def cloud_left():
    cumulus("cloud-left", (0, 535), ((70, 175, 100, 30), (232, 246, 120, 40), (390, 150, 100, 20), (490, 74, 70, 0), (-50, 215, 90, 30), (310, 74, 90, -30), (150, 62, 80, -34)), 11)


def cloud_right():
    cumulus("cloud-right", (1040, 515), ((60, 92, 74, 10), (185, 158, 100, 25), (380, 196, 130, 45), (540, 150, 110, 25), (670, 176, 90, 35), (290, 82, 95, -30), (480, 74, 90, -34)), 17)


def peaks():
    """Broad planes, one side lit and the other in shade."""
    p = prop("peaks")
    p["anchor"] = (0, 720)
    p["view"] = (0, 0)
    tops = (
        (-20, 170, 150), (150, 222, 165), (330, 160, 140), (520, 302, 225), (690, 172, 130), (840, 246, 175),
        (1010, 176, 130), (1190, 292, 225), (1360, 200, 140), (1500, 250, 175), (1640, 214, 150),
    )
    near, bend = Noise(5), Noise(9)
    X, Y = np.meshgrid(np.arange(-90, 1691, 9.0), np.arange(-10, 330, 9.0))
    r = np.random.default_rng(2)
    X, Y = X + r.normal(size=X.shape) * 2.6, Y + r.normal(size=X.shape) * 2.6
    wx = X + 22 * bend.fbm(X / 110, Y / 110, 3)
    Z = np.zeros_like(X)
    for i, (x, h, half) in enumerate(tops):
        dx, dy = wx - x, Y - 150 - 14 * sin(i * 5)
        a = np.arctan2(dy, dx)
        q = np.hypot(dx, dy * 1.25) / (half * (1 + 0.22 * np.sin(a * 3 + i * 2) + 0.12 * np.sin(a * 5 + i)))
        Z = np.maximum(Z, h * np.clip(1 - q, 0, 1) ** 1.08)
    Z = Z * (0.88 + 0.18 * near.ridged(X / 150, Y / 150, 3))
    f = grid_faces(*X.shape)
    f = np.vstack([f[:, [0, 1, 2]], f[:, [0, 2, 3]]])
    ob = mesh("peaks", np.stack([X, Y, Z], -1).reshape(-1, 3), f, rock(300, 60), p["coll"], smooth=False)
    line = 206 + 34 * near.fbm(X / 40, Y / 40, 2)
    snow = ((Z - line).ravel()[f].mean(1) > 0).astype(np.float32)
    ob.data.attributes.new("snow", "FLOAT", "FACE").data.foreach_set("value", snow)


def chunk(name, x, y, z0, z1, rx, ry, seed, key="crag", lean=0.0):
    """A faceted rock: the hull of jittered rings, narrowing upwards."""
    r = np.random.default_rng(seed)
    bm = bmesh.new()
    for t, k in ((0, 1.0), (0.45, 0.8), (0.8, 0.66), (1, 0.5)):
        for i in range(7):
            a = (i + r.uniform(-0.3, 0.3)) / 7 * 2 * math.pi
            s = k * r.uniform(0.8, 1.15)
            h = z0 + (z1 - z0) * t + (r.uniform(-7, 3) if 0 < t else 0)
            bm.verts.new((x + lean * t + cos(a) * rx * s, y + sin(a) * ry * s, h))
    hull = bmesh.ops.convex_hull(bm, input=bm.verts)
    bmesh.ops.delete(bm, geom=list({v for v in hull["geom_interior"] if isinstance(v, bmesh.types.BMVert)}), context="VERTS")
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    return obj(name, bm, key)


def arch_points(x, z, w, pointed=1.0, n=8):
    """The head of an arch from its right springing to its left one."""
    return [
        (x + cos(math.pi * k / (2 * n)) * w / 2, z + sin(math.pi * k / (2 * n)) * w / 2 * pointed)
        for k in range(2 * n + 1)
    ]


def arcade(name, x0, x1, n, z0, spring, top, y0, y1, key, pier=0.24):
    """A wall standing on n open arches."""
    w = (x1 - x0) / n
    for i in range(n):
        a, b = x0 + i * w, x0 + (i + 1) * w
        half = w * (1 - pier) / 2
        mid = (a + b) / 2
        head = arch_points(mid, spring, half * 2, 1.15)
        prism(f"{name}-{i}", [(a, z0), (mid - half, z0), *head[::-1], (mid + half, z0), (b, z0), (b, top), (a, top)], "y", y0, y1, key)


def crenels(name, x0, x1, y, z, key, step=9.0):
    n = max(2, int((x1 - x0) / step))
    for i in range(n):
        a = x0 + (x1 - x0) * i / n
        box(f"{name}-m{i}", a, a + (x1 - x0) / n * 0.55, y, y + 3, z - 0.5, z + 5.5, key)


def curtain(name, x0, x1, y, z0, z1, key="marble"):
    """A wall with a lip, merlons and stepped buttresses."""
    box(name, x0, x1, y, y + 12, z0, z1, key)
    box(f"{name}-lip", x0 - 1.5, x1 + 1.5, y - 2.5, y + 12, z1 - 4, z1, key)
    crenels(name, x0, x1, y - 2.5, z1, key)
    n = max(1, int((x1 - x0) / 27))
    for i in range(n):
        a = x0 + (x1 - x0) * (i + 0.5) / n
        prism(f"{name}-b{i}", [(y - 9, z0), (y + 1, z0), (y + 1, z1 - 8), (y - 3, z1 - 16), (y - 3, z0 + (z1 - z0) * 0.45), (y - 9, z0 + (z1 - z0) * 0.3)], "x", a - 3, a + 3, key)


def spired(name, x, y, r, z0, z1, roof, lamps=()):
    """A round tower, its corbelled head, a tall pointed roof and a finial."""
    cylinder(name, x, y, r, z0, z1, "marble", seg=20)
    cylinder(f"{name}-ring", x, y, r * 1.08, z1 - r * 1.7, z1 - r * 1.45, "marble", seg=20)
    cylinder(f"{name}-corbel", x, y, r, z1 - r * 0.7, z1 - r * 0.25, "marble", taper=1.24, seg=20)
    cylinder(f"{name}-head", x, y, r * 1.24, z1 - r * 0.25, z1 + r * 0.35, "marble", seg=20)
    cylinder(f"{name}-skirt", x, y, r * 1.42, z1 + r * 0.35, z1 + r * 0.35 + roof * 0.14, "royal", taper=0.62, seg=20)
    cone(f"{name}-roof", x, y, r * 0.9, z1 + r * 0.35 + roof * 0.13, roof * 0.87, "royal", seg=20)
    tip = z1 + r * 0.35 + roof
    cylinder(f"{name}-pin", x, y, 0.9, tip - 5, tip + 8, "silver", seg=6)
    for i, (z, h) in enumerate(lamps):
        on_tower(window(f"{name}-w{i}", 0, z, max(3.6, r * 0.34), h, r, turn=0), x, y, 0.22 if i % 2 else -0.12)
    return tip


def rose(x, z, r, y):
    def disc(name, rad, depth, key):
        pts = [(x + cos(2 * math.pi * k / 32) * rad, z + sin(2 * math.pi * k / 32) * rad) for k in range(32)]
        return prism(name, pts, "y", y - depth, y + 1, key)

    disc("rose-frame", r * 1.28, 1.2, "silver")
    CURRENT["lights"].append(disc("rose", r, 2.0, "glass"))
    for k in range(4):
        a = math.pi * k / 4
        u, v = Vector((cos(a), sin(a))), Vector((-sin(a), cos(a))) * 0.9
        o = Vector((x, z))
        prism(f"rose-spoke{k}", [tuple(o + u * r + v), tuple(o - u * r + v), tuple(o - u * r - v), tuple(o + u * r - v)], "y", y - 2.8, y, "silver")
    disc("rose-hub", r * 0.24, 3.4, "silver")


def citadel():
    """The end of the road, seen across the lake: a causeway to a gatehouse, two
    tiers of walls up a spur, a great hall and a keep with its spire."""
    p = prop("citadel")
    p["anchor"] = (0, 0)
    p["view"] = (0, 7)

    # the spur: large planes first, then the needle that carries the outwork
    for i, (x, y, z1, rx, ry, lean) in enumerate((
        (-70, 34, 90, 62, 34, 8), (-8, 44, 124, 82, 42, 6), (70, 50, 158, 86, 44, -6), (132, 34, 112, 58, 34, -8),
        (-48, 10, 68, 40, 24, 4), (30, 8, 82, 52, 26, -3), (104, 4, 62, 44, 24, 4), (192, 24, 104, 24, 20, -2),
        (162, 12, 58, 36, 22, -6), (-112, 16, 56, 30, 22, 0),
    )):
        chunk(f"rock-{i}", x, y, -8, z1, rx, ry, 30 + i, lean=lean)

    # crags in front, which the walls grow out of
    for i, (x, y, z1, rx, ry, lean) in enumerate((
        (-102, -6, 62, 30, 14, 5), (-60, -8, 58, 26, 12, -4), (-22, -8, 74, 24, 12, 6), (24, -16, 56, 34, 13, -3),
        (66, -18, 66, 28, 12, 5), (112, -12, 54, 30, 14, -5), (140, -2, 72, 22, 12, 3),
    )):
        chunk(f"crag-{i}", x, y, -8, z1, rx, ry, 60 + i, lean=lean)

    # the causeway, striding in over the valley
    arcade("causeway", -232, -118, 4, -8, 48, 80, -2, 10, "marble")
    box("causeway-deck", -236, -114, -4, 12, 79, 84, "marble")
    for i in range(5):
        x = -232 + i * 28.5
        box(f"causeway-pier{i}", x - 3.6, x + 3.6, -6, 0, -8, 88, "marble")
        cone(f"causeway-cap{i}", x, -3, 4.6, 88, 9, "royal", seg=4, turn=math.pi / 4)

    # the gatehouse
    box("gate", -122, -82, -4, 18, 40, 114, "marble")
    crenels("gate", -122, -82, -5, 114, "marble", 8)
    prism("gate-gable", [(-113, 113), (-91, 113), (-102, 134)], "y", -5, 8, "royal")
    window("gate-door", -102, 84, 15, 23, -4, lit=False, key="deep")
    window("gate-lamp", -102, 103, 5, 7, -5)
    spired("gate-l", -124, -4, 9.5, 36, 122, 40, ((100, 9),))
    spired("gate-r", -80, -6, 11.5, 30, 140, 52, ((116, 10), (90, 9)))

    # the lower ward
    curtain("ward", -74, 6, 2, 46, 112)
    curtain("ward-r", 6, 104, -6, 40, 100)
    curtain("ward-e", 104, 148, 6, 50, 120)
    spired("mid", 4, -6, 10, 40, 138, 46, ((112, 11), (84, 9)))
    spired("bastion", 106, -6, 16, 30, 134, 48, ((108, 12), (78, 10)))
    spired("east", 148, 6, 8, 50, 154, 44, ((130, 9),))
    for i, x in enumerate((-58, -42, -26, 26, 44, 62, 80)):
        window(f"ward-w{i}", x, 78 if x < 0 else 68, 5, 11, 2 if x < 0 else -6)

    # the outwork on its needle, and the bridge to it
    arcade("skyway", 150, 190, 2, 76, 100, 118, 14, 20, "marble", 0.2)
    spired("outwork", 193, 18, 10.5, 80, 152, 56, ((128, 11),))
    spired("outwork-s", 206, 16, 4.5, 90, 134, 26)

    # the upper ward
    curtain("upper", -52, 2, 24, 100, 160)
    curtain("upper-r", 90, 130, 28, 110, 172)
    spired("west", -54, 24, 12, 96, 190, 66, ((164, 12), (136, 11)))
    spired("west-s", -34, 30, 6, 120, 196, 38, ((174, 8),))
    for i, x in enumerate((-30, -16, -2)):
        window(f"upper-w{i}", x, 128, 6, 14, 24)

    # the great hall, its gable and rose towards the road
    x0, x1, m, eave, ridge = 6, 78, 42, 184, 236
    prism("hall", [(x0, 90), (x1, 90), (x1, eave), (m, ridge), (x0, eave)], "y", 10, 40, "marble")
    for side, e in ((-1, x0 - 5), (1, x1 + 5)):
        ez = ridge + 3 - abs(m - e) * (ridge - eave) / (m - x0)
        slab(f"hall-roof{side}", [(e, 8, ez), (m, 8, ridge + 3), (m, 46, ridge + 3), (e, 46, ez)], 5, "royal")
    rose(m, 179, 17, 10)
    for i, x in enumerate((22, 34, 50, 62)):
        window(f"hall-w{i}", x, 120, 6.5, 30, 10)
    for i, x in enumerate((x0, x1)):
        box(f"hall-pier{i}", x - 4, x + 4, 4, 14, 90, 196, "marble")
        cone(f"hall-pinnacle{i}", x, 9, 5.6, 196, 28, "royal", seg=8)

    # the keep, its crown of turrets and the great spire
    cylinder("keep-foot", 74, 44, 25, 110, 222, "marble", taper=0.86, seg=28)
    for i, a in enumerate((-2.5, -1.75, -0.95, -0.3)):
        x, y = 74 + cos(a) * 24, 44 + sin(a) * 24
        cylinder(f"keep-rib{i}", x, y, 3.6, 110, 222, "marble", taper=0.7, seg=8)
        cone(f"keep-rib-cap{i}", x + (74 - x) * 0.08, y, 4, 222, 18, "royal", seg=8)
    spired("keep", 74, 44, 17, 200, 290, 108, ((232, 17), (262, 14)))
    for i, (dx, dy, top) in enumerate(((-21, -6, 296), (19, -10, 280), (13, 18, 306))):
        cylinder(f"crown{i}-stem", 74 + dx, 44 + dy, 2.2, 254, 268, "marble", taper=2.6, seg=10)
        spired(f"crown{i}", 74 + dx, 44 + dy, 5.6, 266, top, 34, ((top - 15, 8),))
    spired("companion", 115, 40, 9.5, 130, 268, 60, ((240, 11), (208, 11), (184, 10)))
    tube("flyer", [(112, 40, 214), (102, 42, 232), (89, 44, 238)], [3, 2.4, 2.4], "marble", seg=6, n=8)

    for i, (x, z) in enumerate(((74, 420), (-54, 283))):
        prism(f"banner{i}", [(x + 0.8, z), (x + 22, z - 3), (x + 14, z - 6), (x + 22, z - 10), (x + 0.8, z - 9)], "y", 43 if i == 0 else 23, 44 if i == 0 else 24, "royal")


BUILD = {
    "castle": castle,
    "citadel": citadel,
    "inn": inn,
    "village": village,
    "boat": boat,
    "tree": tree,
    "cloud-left": cloud_left,
    "cloud-right": cloud_right,
    "peaks": peaks,
}

scene.render.engine = "BLENDER_EEVEE"
scene.eevee.taa_render_samples = 32
scene.render.film_transparent = True
scene.view_settings.view_transform = "Standard"
scene.view_settings.look = "None"
scene.render.image_settings.file_format = "WEBP"
scene.render.image_settings.color_mode = "RGBA"
scene.render.image_settings.quality = 88
world = bpy.data.worlds.new("none")
world.color = (0, 0, 0)
scene.world = world

sun = bpy.data.objects.new("sun", bpy.data.lights.new("sun", "SUN"))
sun.data.energy = math.pi
sun.data.angle = 0
scene.collection.objects.link(sun)
# the direction the light travels
LIGHT = {
    "day": Vector((0.85, 0.5, -0.45)),
    "night": Vector((-0.6, 0.45, -0.75)),
}
# the sunset it is seen against stands to its right, the moon to its left
OWN_LIGHT = {
    "citadel": {"day": Vector((-0.8, 0.45, -0.4)), "night": Vector((0.75, 0.45, -0.5))},
}

cam = bpy.data.objects.new("cam", bpy.data.cameras.new("cam"))
cam.data.type = "ORTHO"
scene.collection.objects.link(cam)
scene.camera = cam

# pixels per viewBox unit: sharp on a 3x phone, less for the far and the large
PPU = 3
COARSE = {"cloud-left": 2, "cloud-right": 2, "peaks": 2, "citadel": 2.5}

for build in BUILD.values():
    build()


def corners(ob, inv):
    """The object's points as the camera sees them; dabs count at full size."""
    me = ob.data
    for v in me.vertices:
        q = inv @ (ob.matrix_world @ v.co)
        r = me.attributes["scl"].data[v.index].vector.x * 1.2 if "scl" in me.attributes else 0
        yield q.x - r, q.y - r
        yield q.x + r, q.y + r


for name in BUILD:
    if ONLY and name not in ONLY:
        continue
    for q in PROPS.values():
        q["coll"].hide_render = True
    p = PROPS[name]
    p["coll"].hide_render = False
    el, az = (radians(a) for a in p["view"])
    # from the origin each time: the frame below is placed relative to it
    cam.location = (0, 0, 0)
    cam.rotation_euler = (math.pi / 2 - el, 0, az)
    bpy.context.view_layer.update()
    inv = cam.matrix_world.inverted()
    pts = [q for ob in p["coll"].objects for q in corners(ob, inv)]
    pad = 2.0 if any(ob.modifiers for ob in p["coll"].objects) else 1.5
    ppu = COARSE.get(name, PPU)
    x0, x1 = min(q[0] for q in pts) - pad, max(q[0] for q in pts) + pad
    y0, y1 = min(q[1] for q in pts) - pad, max(q[1] for q in pts) + pad
    if name == "peaks":
        x0, x1, y0 = -40, 1640, 0
    w = math.ceil((x1 - x0) * ppu) / ppu
    h = math.ceil((y1 - y0) * ppu) / ppu
    cx, cy = x0 + w / 2, y0 + h / 2
    cam.location = cam.matrix_world @ Vector((cx, cy, 6000))
    cam.data.ortho_scale = max(w, h)
    cam.data.clip_end = 20000
    scene.render.resolution_x = round(w * ppu)
    scene.render.resolution_y = round(h * ppu)
    bpy.context.view_layer.update()
    inv = cam.matrix_world.inverted()

    ax, ay = p["anchor"]

    origin = inv @ Vector((0, 0, 0))

    def scene_xy(v):
        q = inv @ v - origin
        return (round(ax + q.x, 2), round(ay - q.y, 2))

    def rect(ob):
        qs = [scene_xy(ob.matrix_world @ v.co) for v in ob.data.vertices]
        xs, ys = [q[0] for q in qs], [q[1] for q in qs]
        return [min(xs), min(ys), round(max(xs) - min(xs), 2), round(max(ys) - min(ys), 2)]

    left, top = scene_xy(cam.matrix_world @ Vector((-w / 2, h / 2, 0)))
    entry = {
        "x": left,
        "y": top,
        "w": round(w, 2),
        "h": round(h, 2),
        "anchor": list(p["anchor"]),
        "lights": [rect(ob) for ob in p["lights"]],
        **{k: [list(scene_xy(v)) for v in vs] for k, vs in p["points"].items()},
    }
    for theme in THEMES:
        paint(theme)
        sun.rotation_euler = OWN_LIGHT.get(name, LIGHT)[theme].to_track_quat("-Z", "Y").to_euler()
        scene.render.filepath = os.path.join(OUT, f"{name}-{theme}.webp")
        bpy.ops.render.render(write_still=True)
    if name == "citadel":
        # only the road's sky shows it, so the landscape needs no entry
        print("PROP", name, scene.render.resolution_x, scene.render.resolution_y)
        continue
    data = json.load(open(JSON)) if os.path.exists(JSON) else {}
    data[name] = entry
    json.dump(data, open(JSON, "w"), indent=2)
    print("PROP", name, entry["x"], entry["y"], entry["w"], entry["h"])

for q in PROPS.values():
    q["coll"].hide_render = False
os.makedirs(os.path.join(ROOT, "models"), exist_ok=True)
paint("day")
bpy.ops.wm.save_as_mainfile(filepath=os.path.join(ROOT, "models/props.blend"), compress=True)
