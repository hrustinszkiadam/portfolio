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
import tempfile
from math import cos, radians, sin

import bmesh
import bpy
import numpy as np
from mathutils import Matrix, Vector

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, "src/assets/props")
TMP = tempfile.mkdtemp()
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


def linear(hexc, k=1.0):
    def ch(c):
        c = min(1.0, c * k)
        return c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4

    return tuple(ch(int(hexc[i : i + 2], 16) / 255) for i in (1, 3, 5)) + (1,)


# material: (lit colour, shade colour or a factor darkening the lit one)
TONES = {
    "castle": ("castle", "castle-shade"),
    "castle-roof": ("castle-roof", "castle-roof-shade"),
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
    "slate-dark": ("slate-shade", 1.0),
    "crag": ("crag", "crag-shade"),
    "stone-mark": ("stone-shade", 1.0),
    "dark": ("trunk-shade", 0.55),
    "gem": ("mage-gem", 0.7),
    "gold": ("mage-gold", 0.72),
    "hair": ("mage-hair", "mage-hair-shade"),
    "skin": ("mage-skin", "mage-skin-shade"),
    "dress": ("mage-dress", "mage-dress-shade"),
    "shirt": ("mage-shirt", 0.8),
    "stocking": ("mage-stocking", 0.8),
    "boot": ("mage-boot", 0.7),
    "eye": ("mage-eye", 1.0),
    "ink": ("trunk-shade", 1.0),
    "mage-ink": ("mage-line", 1.0),
}
# painted with dabs: tones from dark to light, and the light levels between them
MASSES = {
    "leaves": (("tree-0", "tree-1", "tree-2", "tree-3"), (0.13, 0.42, 0.80)),
    "ivy": (("tree-0", "tree-1", "tree-2"), (0.2, 0.6)),
    "pine": (("tree-0", "tree-1", "tree-2"), (0.16, 0.62)),
    "cloud": (("cloud-shade-1", "cloud-shade-0", "cloud-mid", "cloud-lit"), (0.07, 0.30, 0.62)),
}
# outline materials are drawn on the inside of a pushed-out shell only
INKS = {"boat-ink", "ink", "mage-ink"}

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


def ball(name, c, r, key, seg=24):
    """An ellipsoid at c with radii r (a number or (rx, ry, rz))."""
    r = (r, r, r) if isinstance(r, (int, float)) else r
    bm = bmesh.new()
    bmesh.ops.create_uvsphere(bm, u_segments=seg, v_segments=seg // 2, radius=1)
    bmesh.ops.scale(bm, vec=r, verts=bm.verts)
    bmesh.ops.translate(bm, vec=c, verts=bm.verts)
    ob = obj(name, bm, key)
    for f in ob.data.polygons:
        f.use_smooth = True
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


def courses(name, faces, n, seed, size=(3.2, 1.3)):
    """A few darker stones in walls facing the viewer: (x0, x1, z0, z1, y)."""
    r = np.random.default_rng(seed)
    for i in range(n):
        x0, x1, z0, z1, y = faces[i % len(faces)]
        w, h = min(size[0] * r.uniform(0.7, 1.3), (x1 - x0) * 0.8), size[1]
        x, z = r.uniform(x0, x1 - w), r.uniform(z0, z1 - h)
        box(f"{name}-{i}", x, x + w, y - 0.12, y + 0.4, z, z + h, "stone-mark")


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


def inked(since, w=1.1):
    """Outlines everything made in the current prop since `since`."""
    for ob in made(since):
        if len(ob.data.polygons) and not ob.modifiers and "nrm" not in ob.data.attributes:
            ink(ob, w, "ink")


def stop(name, el=10, az=0):
    """A prop of the journey, placed on the page by its foot."""
    p = prop(name)
    p["anchor"] = (0, 0)
    p["view"] = (el, az)
    return p


def lamp(x, y, z, k=1.0):
    """A hanging lantern with its lit pane."""
    box("lamp-pane", x - 4 * k, x + 4 * k, y - 4 * k, y + 4 * k, z, z + 10 * k, "glass")
    for i, (a, b) in enumerate(((-1, -1), (1, -1), (-1, 1), (1, 1))):
        box(f"lamp-bar{i}", x + a * 4.4 * k - 0.6, x + a * 4.4 * k + 0.6, y + b * 4.4 * k - 0.6, y + b * 4.4 * k + 0.6, z, z + 10 * k, "timber")
    box("lamp-foot", x - 5.4 * k, x + 5.4 * k, y - 5.4 * k, y + 5.4 * k, z - 1.8 * k, z, "timber")
    cone("lamp-cap", x, y, 8.4 * k, z + 10 * k, 6 * k, "timber", seg=4, turn=math.pi / 4)
    point("lamp", x, y - 4 * k, z + 5 * k)


def stones(name, spots, seed=1, key="crag"):
    r = np.random.default_rng(seed)
    for i, (x, y, s) in enumerate(spots):
        bm = bmesh.new()
        bmesh.ops.create_icosphere(bm, subdivisions=1, radius=s)
        for v in bm.verts:
            v.co = Vector((v.co.x * 1.2, v.co.y, v.co.z * 0.75)) + Vector(r.normal(size=3) * s * 0.09)
        bmesh.ops.translate(bm, verts=bm.verts, vec=(x, y, s * 0.35))
        obj(f"{name}-{i}", bm, key)


def signpost():
    stop("signpost", 6)
    tube("post", [(0, 0, -4), (1, 0, 90), (-2, 0, 214)], [6.5, 5.6, 5], "trunk", seg=9)
    cone("post-cap", -2, 0, 11, 212, 13, "slate", seg=8)
    for i, (x0, x1, z, tilt, tip) in enumerate(((-26, 116, 172, 3, 1), (-122, 24, 132, -3, -1), (-22, 112, 91, 2, 1))):
        a, b = (x0, x1) if tip > 0 else (x1, x0)
        ob = prism(f"board-{i}", [(a, z - 16), (b - tip * 17, z - 17), (b, z), (b - tip * 17, z + 17), (a, z + 16), (a + tip * 4, z + 5), (a + tip * 1, z - 6)], "y", -11, -6, "wood")
        ob.data.transform(Matrix.Translation((0, 0, z)) @ Matrix.Rotation(-radians(tilt), 4, "Y") @ Matrix.Translation((0, 0, -z)))
        for k, x in enumerate((-3, 3)):
            ball(f"nail-{i}{k}", (x - 1, -11, z + (7 if k else -7)), 1.4, "dark", seg=8)
        point("board", (x0 + x1) / 2 - tip * 5, -11, z)
    tube("arm", [(0, 0, 200), (-20, 0, 206), (-34, 0, 201)], [2.2, 2, 1.6], "timber", seg=7)
    box("arm-chain", -33.6, -32.4, -0.6, 0.6, 186, 201, "timber")
    lamp(-33, 0, 170)
    stones("stone", ((-14, -6, 11), (10, -9, 9), (0, -14, 7), (20, -2, 6), (-26, 0, 6)))
    inked(0)


def lantern():
    """A lamp post at the roadside."""
    stop("lantern", 8)
    tube("post", [(0, 0, -3), (0.6, 0, 40), (0, 0, 84)], [3.4, 2.8, 2.4], "trunk", seg=8)
    tube("arm", [(0, 0, 80), (9, 0, 86), (17, 0, 82)], [1.7, 1.5, 1.2], "timber", seg=6)
    lamp(17, 0, 63, 0.9)
    stones("stone", ((-6, -3, 6), (5, -5, 5)), 3)
    inked(0, 0.9)


def board(name, half, rows):
    """The village notice board; the page pins its notices on the planks."""
    stop(name, 5)
    top = 48 + rows * 41
    for x in (-half, half):
        box(f"post{x}", x - 8, x + 8, -6, 8, -6, top + 18, "trunk")
        prism(f"brace{x}", [(x - 5, 0), (x + 5, 0), (x + 3, 60), (x - 3, 60)], "y", -26, -6, "trunk")
    r = np.random.default_rng(3)
    for i in range(rows):
        z = 48 + i * 41
        box(f"plank-{i}", -half + 6 + r.uniform(-3, 3), half - 6 + r.uniform(-3, 3), -2 - r.uniform(0, 1.5), 4, z, z + 39.8, "wood")
    eaves = half + 34
    for d, y0 in ((-1, -40), (1, 44)):
        quad = [(-eaves, y0, top + 2), (eaves, y0, top + 2), (eaves - 6, 2, top + 52), (6 - eaves, 2, top + 52)]
        slab(f"roof{d}", quad, 6, "roof")
        if d < 0:
            shingles("course", quad, 5, "timber")
    box("ridge", 2 - eaves, eaves - 2, -2, 6, top + 49, top + 57, "timber")
    box("beam", -half - 8, half + 8, -9, 9, top - 4, top + 6, "timber")
    lamp(-half, -20, top - 58, 1.2)
    box("hook", -half - 1, -half + 1, -21, -6, top - 38, top - 36, "timber")
    stones("stone", ((-half - 16, -8, 14), (14 - half, -16, 9), (half - 10, -14, 12), (half + 18, -6, 9)), 5)
    point("panel", 10 - half, -4, top - 4)
    point("panel", half - 10, -4, 50)
    inked(0, 1.3)


def shingles(name, quad, rows, key):
    """Darker courses across a roof plane given as in slab()."""
    a, b, c, d = (Vector(q) for q in quad)
    n = (b - a).cross(c - a).normalized()
    n = -n if n.z < 0 else n
    for i in range(1, rows):
        t0, t1 = i / rows, i / rows + 0.022
        slab(f"{name}-{i}", [a.lerp(d, t0) + n * 0.5, b.lerp(c, t0) + n * 0.5, b.lerp(c, t1) + n * 0.5, a.lerp(d, t1) + n * 0.5], 0.8, key)


def flowerbox(name, x, y, z, w):
    box(name, x - w / 2, x + w / 2, y - 6, y, z - 5, z, "wood")
    for i in range(int(w / 3.4)):
        ball(f"{name}-{i}", (x - w / 2 + 2 + i * 3.4, y - 4, z + 1.5 + (i % 2) * 1.4), 2.3, "gem" if i % 3 else "sign", seg=8)


def house():
    """A tall half-timbered house, gable to the road."""
    stop("house", 9, 24)
    box("ground", 0, 120, 0, 110, -4, 74, "stone")
    prism("upper", [(-7, 74), (127, 74), (127, 134), (60, 232), (-7, 134)], "y", -8, 112, "plaster")
    for side, (e, ez) in enumerate(((-21, 118), (141, 118))):
        quad = [(e, -20, ez), (e, 124, ez), (60, 124, 238), (60, -20, 238)]
        slab(f"roof-{side}", quad, 5, "roof")
        shingles(f"course-{side}", quad, 7, "timber")
    y = -8.6
    beams = [(-7, 77, 127, 77), (-7, 134, 127, 134), (18, 176, 102, 176), (-5, 77, -5, 134), (125, 77, 125, 134), (38, 77, 38, 134), (82, 77, 82, 134), (60, 134, 60, 228), (-3, 79, 20, 132), (123, 79, 100, 132), (36, 136, 52, 174), (84, 136, 68, 174)]
    for i, (x0, z0, x1, z1) in enumerate(beams):
        dx, dz = x1 - x0, z1 - z0
        k = 2.4 / math.hypot(dx, dz)
        prism(f"beam-{i}", [(x0 - dz * k, z0 + dx * k), (x1 - dz * k, z1 + dx * k), (x1 + dz * k, z1 - dx * k), (x0 + dz * k, z0 - dx * k)], "y", y - 1.2, y + 1, "timber")
    for i, (x, z, w, h) in enumerate(((60, 96, 24, 28), (24, 98, 0, 0), (60, 146, 18, 24), (30, 22, 24, 30))):
        if not w:
            continue
        f = -8 if z > 74 else 0
        box(f"frame-{i}", x - w / 2 - 3, x + w / 2 + 3, f - 2.4, f + 1, z - 3, z + h + 3, "timber")
        window(f"pane-{i}", x, z, w, h, f - 2.6, arch=False)
        box(f"cross-{i}", x - 1, x + 1, f - 4, f, z, z + h, "timber")
        box(f"cross2-{i}", x - w / 2, x + w / 2, f - 4, f, z + h / 2 - 1, z + h / 2 + 1, "timber")
        for m in (-1, 1):
            a = x + m * (w / 2 + 8)
            box(f"shutter-{i}{m}", a - 5, a + 5, f - 2.2, f + 1, z - 2, z + h + 2, "shutter")
        flowerbox(f"flowers-{i}", x, f - 2, z - 3, w + 8)
    window("door-frame", 88, 0, 34, 56, -1.6, lit=False, key="timber")
    window("door", 88, 0, 27, 51, -3, lit=False, key="wood")
    ball("knob", (97, -4, 24), 1.8, "sign", seg=8)
    box("step", 66, 110, -16, 0, -4, 4, "stone-dim")
    for i, yy in enumerate((30, 74)):
        box(f"side-{i}", 119, 121.5, yy - 10, yy + 10, 24, 52, "glass")
        box(f"side-frame-{i}", 119, 121, yy - 13, yy + 13, 21, 55, "timber")
    box("chimney", 92, 112, 60, 80, 170, 256, "stone-dim")
    box("chimney-cap", 89, 115, 57, 83, 256, 263, "stone")
    point("chimney", 102, 70, 263)
    courses("mark", [(2, 14, 4, 70, 0), (48, 68, 4, 70, 0), (106, 118, 6, 70, 0)], 16, 6, (11, 4.4))
    ivy_big("vine", [(4, -4, 10, 12), (2, -6, 30, 12), (6, -8, 52, 13), (2, -10, 76, 13), (0, -12, 98, 10)], 7)
    inked(0)


def ivy_big(name, balls, seed, squash=0.45, size=4.2):
    material = bpy.data.materials.get("ivy") or mass("ivy")
    dabs(name, balls, 0.5, lambda s: size, material, CURRENT["coll"], lambda q: np.zeros_like(q), seed=seed, ragged=0.1, squash=squash)


def cottage():
    """A low house with its eaves to the road and a shop sign."""
    stop("cottage", 9, -20)
    box("body", -80, 80, 0, 84, -4, 70, "plaster")
    box("base", -81.5, 81.5, -1.5, 85, -4, 16, "stone")
    prism("ends", [(0, 70), (84, 70), (42, 140)], "x", -80, 80, "plaster")
    for side, (e, ez) in enumerate(((-14, 56), (98, 56))):
        quad = [(-93, e, ez), (93, e, ez), (93, 42, 146), (-93, 42, 146)]
        slab(f"roof-{side}", quad, 5, "slate")
        if not side:
            shingles("course", quad, 7, "slate-dark")
    for i, x in enumerate((-78, -30, 26, 78)):
        box(f"post-{i}", x - 2.4, x + 2.4, -1.4, 1, 16, 70, "timber")
    box("sill", -80, 80, -1.6, 1, 17, 21, "timber")
    for i, x in enumerate((-54, 52)):
        box(f"frame-{i}", x - 16, x + 16, -3, 1, 27, 55, "timber")
        window(f"pane-{i}", x, 30, 26, 22, -3.2, arch=False)
        box(f"cross-{i}", x - 1, x + 1, -4.6, 0, 30, 52, "timber")
        flowerbox(f"flowers-{i}", x, -2.5, 27, 34)
    window("door-frame", -2, 0, 36, 56, -2, lit=False, key="timber")
    window("door", -2, 0, 29, 51, -3.4, lit=False, key="wood")
    ball("knob", (7, -4.4, 24), 1.8, "sign", seg=8)
    prism("dormer", [(-18, 84), (18, 84), (18, 106), (0, 126), (-18, 106)], "y", 2, 40, "plaster")
    for d in (-1, 1):
        slab(f"dormer-roof{d}", [(d * 24, -4, 100), (0, -4, 129), (0, 44, 129), (d * 24, 44, 100)], 4, "slate")
    window("dormer-pane", 0, 88, 15, 20, 1.6)
    box("chimney", -62, -44, 48, 66, 100, 172, "stone-dim")
    box("chimney-cap", -65, -41, 45, 69, 172, 178, "stone")
    point("chimney", -53, 57, 178)
    cylinder("barrel", 104, 6, 13, -4, 26, "wood", seg=16)
    for i, z in enumerate((2, 19)):
        cylinder(f"hoop-{i}", 104, 6, 13.7, z, z + 2.6, "timber", seg=16)
    inked(0)


def pine(name, h, r, seed):
    stop(name, 4)
    tube("trunk", [(0, 0, -6), (1, 0, h * 0.4), (0, 0, h * 0.8)], [h * 0.035, h * 0.026, 1], "trunk", seg=9)
    g = np.random.default_rng(seed)
    material = bpy.data.materials.get("pine") or mass("pine")
    rows = 11
    for k in range(rows):
        t = k / (rows - 1)
        z, w = h * (0.2 + 0.72 * t), r * (1 - t) ** 0.8 + 4
        balls = []
        for x in np.linspace(-w, w, max(2, int(w / 7))):
            drop = (abs(x) / w) ** 1.6 * h * 0.09
            balls.append((x + g.normal() * 2, 0, z - drop + g.uniform(-3, 3), 9 + (1 - t) * 11))

        def lump(q, z=z, w=w):
            """Each tier is bright along the top and dark underneath."""
            edge = z - (np.abs(q[:, 0]) / w) ** 1.6 * h * 0.09
            return np.stack([q[:, 0] / w * 0.75, np.full(len(q), -0.25), (q[:, 2] - edge) / 11 + 0.15], -1)

        dabs(f"tier-{k}", balls, 0.26, lambda s: 5.6, material, CURRENT["coll"], lump, seed=seed + k, ragged=0.14, squash=0.7, shaded=False)
        made(-1)[0].location.y -= k * 24


def ruin():
    """What is left of a gate, long overgrown."""
    stop("ruin", 9, 12)
    box("floor", -150, 150, -40, 50, -8, 6, "stone")
    box("floor-2", -132, 132, -26, 44, 6, 15, "stone")
    for x, h in ((-92, 176), (92, 150)):
        box(f"plinth{x}", x - 25, x + 25, -22, 28, 15, 32, "stone")
        cylinder(f"column{x}", x, 3, 18, 32, h, "stone", taper=0.92, seg=12)
        for i, z in enumerate((70, 110)):
            cylinder(f"ring{x}{i}", x, 3, 18.6, z, z + 2.4, "stone-mark", seg=12)
        box(f"capital{x}", x - 24, x + 24, -21, 27, h, h + 13, "stone")
    for i, a in enumerate(np.linspace(math.pi, math.pi * 0.36, 9)):
        ob = box(f"voussoir-{i}", -15.5, 15.5, -17, 23, 80, 108, "stone")
        ob.matrix_world = Matrix.Translation((0, 0, 189)) @ Matrix.Rotation(math.pi / 2 - a, 4, "Y")
    box("block-1", 40, 78, -34, -8, 15, 38, "stone").rotation_euler.z = 0.12
    ob = cylinder("drum", 0, 0, 17, 0, 34, "stone", taper=0.96, seg=12)
    ob.matrix_world = Matrix.Translation((150, -40, 15)) @ Matrix.Rotation(1.4, 4, "Y")
    courses("mark", [(-150, 150, -5, 5, -40), (-116, -70, 34, 150, -15)], 14, 4, (12, 4))
    ivy_big("vine-l", [(-108, -14, 40, 16), (-104, -14, 70, 14), (-98, -14, 100, 15), (-104, -16, 130, 16), (-92, -16, 160, 19), (-74, -14, 196, 20), (-50, -14, 236, 18), (-114, -14, 182, 13), (-20, -12, 270, 15)], 8, 0.5, 5)
    ivy_big("vine-r", [(98, -14, 30, 17), (104, -14, 56, 14), (96, -16, 164, 18), (112, -14, 148, 14), (112, -14, 124, 10), (60, -34, 36, 14)], 9, 0.5, 5)
    inked(0, 1.2)


def chest(name, opened):
    stop(name, 14, -14)
    box("box", -34, 34, -20, 20, 0, 32, "wood")
    for i, x in enumerate((-34.6, -4, 26.6)):
        box(f"band-{i}", x, x + 8, -21, 21, -0.4, 32.4, "gold")
    n = len(made(0))
    arc = [(cos(a) * 20, 33 + sin(a) * 18) for a in np.linspace(math.pi, 0, 13)]
    prism("lid", arc, "x", -34, 34, "wood")
    for i, x in enumerate((-34.6, -4, 26.6)):
        prism(f"lid-band-{i}", [(u * 1.05, 33 + (z - 33) * 1.05) for u, z in arc], "x", x, x + 8, "gold")
    box("lock", -6, 6, -24, -20, 25, 39, "gold")
    if opened:
        place(made(n), Matrix.Translation((0, 20, 33)) @ Matrix.Rotation(radians(-58), 4, "X") @ Matrix.Translation((0, -20, -33)))
        box("mouth", -31, 31, -17, 19, 31, 33.2, "gem")
        for i in range(8):
            x = -28 + i * 8
            cone(f"tooth-{i}", x, -17, 4, 32, 12, "hair", seg=8)
            ob = cone(f"fang-{i}", 0, 0, 4, 0, 13, "hair", seg=8)
            ob.matrix_world = Matrix.Translation((x, 6, 66)) @ Matrix.Rotation(math.pi - 0.45, 4, "X")
        box("throat", -31, 31, 15, 19, 33, 62, "dark")
        for x in (-12, 12):
            ball(f"glare{x}", (x, 13, 51), (5, 1.6, 6), "sign", seg=12)
            ball(f"pupil{x}", (x, 11.4, 51), (1.6, 0.8, 4.4), "dark", seg=8)
        tube("tongue", [(4, 10, 34), (6, -14, 37), (9, -26, 26), (12, -33, 9)], [7, 8, 7, 3], "gem", seg=10)
    inked(0, 1.2)


def camp():
    """A tent and a log to sit on."""
    stop("camp", 11, 20)
    for d in (-1, 1):
        quad = [(d * 78, -70, 0), (d * 78, 74, 0), (0, 74, 122), (0, -70, 122)]
        slab(f"canvas{d}", quad, 3, "plaster")
        slab(f"hem{d}", [(d * 79, -71, 0), (d * 79, 75, 0), (d * 68, 75, 17), (d * 68, -71, 17)], 5, "slate")
    prism("inside", [(-72, 0), (72, 0), (0, 114)], "y", -30, 70, "dark")
    for d in (-1, 1):
        prism(f"flap{d}", [(d * 76, 0), (d * 44, 0), (0, 119)], "y", -71, -66, "plaster")
    tube("ridge", [(0, -84, 124), (0, 0, 123), (0, 88, 124)], [3, 3, 3], "trunk", seg=7)
    tube("pole", [(0, -74, 0), (0, -74, 132)], [3, 2.6], "trunk", seg=7)
    for i, (x, y) in enumerate(((-104, -78), (104, -78))):
        tube(f"rope-{i}", [(0, -76, 122), (x, y, 0)], [0.9, 0.9], "timber", seg=5)
        tube(f"peg-{i}", [(x, y, 9), (x * 1.03, y, -3)], [2, 1.4], "timber", seg=5)
    box("bedroll", -30, 30, -60, -10, 0, 9, "slate")
    lamp(0, -84, 100, 0.9)
    inked(0, 1.2)


def fire():
    stop("fire", 14)
    for i, a in enumerate((0.3, 1.35, 2.4)):
        tube(f"log-{i}", [(cos(a) * 25, sin(a) * 17, 4), (-cos(a) * 25, -sin(a) * 17, 13)], [5, 4.6], "trunk", seg=8)
    ring = [(cos(a) * 36, sin(a) * 27, 8) for a in np.linspace(0, 2 * math.pi, 13)[:-1]]
    stones("ring", ring, 6)
    inked(0)


def seat():
    stop("seat", 12, -12)
    ob = cylinder("log", 0, 0, 15, -52, 52, "trunk", seg=16)
    ob.matrix_world = Matrix.Translation((0, 0, 13)) @ Matrix.Rotation(math.pi / 2, 4, "Y")
    for r, key in ((12.5, "wood"), (8, "trunk"), (4, "wood")):
        ob = cylinder(f"ring-{r}", 0, 0, r, 0, 52.6 + (13 - r) * 0.08, key, seg=16)
        ob.matrix_world = Matrix.Translation((0, 0, 13)) @ Matrix.Rotation(math.pi / 2, 4, "Y")
    tube("stub", [(-14, 0, 24), (-18, -2, 36)], [4, 3.2], "trunk", seg=7)
    ivy_big("moss", [(18, -6, 25, 9), (30, -4, 26, 8), (4, -6, 26, 7)], 3, 0.6, 4)
    inked(0)


STEPS = 8


def walker(step):
    """The travelling mage, one step of her walk, facing the viewer."""
    p = prop(f"walker-{step}")
    a = 2 * math.pi * step / STEPS
    up = abs(sin(a)) * -1.8 + 1.8
    sway = sin(a) * 2.4
    for d in (-1, 1):
        f = a + (0 if d < 0 else math.pi)
        y, lift = -sin(f) * 13, max(0.0, cos(f)) * 7
        foot = (d * 5.2, y, 3 + lift)
        knee = (d * 5.4, y * 0.45 - 2 - lift * 0.7, 20 + lift * 0.5)
        tube(f"leg{d}", [(d * 5, 0, 40), knee, (foot[0], foot[1] + 1, foot[2] + 4)], [4, 3.6, 3.2], "stocking", seg=9)
        tube(f"boot{d}", [(foot[0], foot[1] + 1, foot[2] + 12), (foot[0], foot[1] + 1, foot[2])], [4.6, 4.2], "boot", seg=9)
        ball(f"toe{d}", (foot[0], foot[1] - 3, foot[2]), (4.4, 6.6, 3.4), "boot", seg=12)
    n = len(made(0))
    cylinder("skirt", 0, 0, 18, 30, 62, "dress", taper=0.5)
    cylinder("hem", 0, 0, 18.5, 29.6, 32.6, "gold", taper=0.955)
    cylinder("belt", 0, 0, 10.2, 56, 60, "gold")
    cylinder("cape", 0, 0, 16.5, 54, 73, "dress", taper=0.36)
    cylinder("cape-hem", 0, 0, 17, 53.4, 56.2, "gold", taper=0.92)
    ball("brooch", (0, -9.6, 69), 2.4, "gem", seg=10)
    ball("face", (0, -1.5, 88), (16, 15.4, 15.4), "skin", seg=32)
    ball("hair", (0, 3.2, 91.5), (18.2, 17.4, 17.6), "hair", seg=32)
    for i, (x, z, w) in enumerate(((-12.5, 84, 5), (-6.5, 87.5, 5.4), (0, 86, 5.4), (6.5, 87.5, 5.4), (12.5, 84, 5))):
        tube(f"bang-{i}", [(x * 0.3, -8, 106), (x * 0.86, -15.2, 98), (x, -17 + abs(x) * 0.24, z)], [3.5, w, 0.4], "hair", seg=9, n=10)
    for d in (-1, 1):
        tube(f"ear{d}", [(d * 14, 0, 87), (d * 21, 1, 90), (d * 30, 3, 93)], [3.8, 3, 0.3], "skin", seg=8)
        ball(f"earring{d}", (d * 19, -1, 83), 1.7, "gem", seg=8)
        ball(f"eye{d}", (d * 6.4, -16, 84.6), (2.5, 1, 4.1), "eye", seg=12)
        ball(f"lash{d}", (d * 6.6, -16.1, 88.4), (3.4, 1, 1), "shirt", seg=10)
        ball(f"glint{d}", (d * 6.4 - 0.9, -17.1, 86.2), (0.9, 0.4, 1.1), "dress", seg=8)
        ball(f"tie{d}", (d * 15.5, 6, 99), 3.6, "gold", seg=10)
        tube(f"tail{d}", [(d * 15, 7, 99), (d * 25, 9, 90), (d * (26 + sway * 0.3) + sway * 0.4, 10 + sway, 64), (d * 21 + sway * 1.2, 12 + sway * 2, 38)], [3.4, 6.8, 6.2, 0.4], "hair", seg=10, n=18)
    k = -sin(a) * 3
    tube("sleeve-l", [(-9, -1, 68), (-16, -5, 60), (-21, -11 + k * 0.4, 55)], [4, 4.4, 4.6], "shirt", seg=9)
    ball("hand-l", (-22.4, -13 + k * 0.4, 54.5), 3.3, "skin", seg=10)
    tube("sleeve-r", [(9, -1, 68), (17, 0, 57), (19, k, 47)], [4, 4.4, 4.4], "shirt", seg=9)
    ball("hand-r", (19.4, k, 43.5), 3.3, "skin", seg=10)
    case = len(made(0))
    box("case", 14, 25, -15, 15, 18, 38, "wood")
    for i, y in enumerate((-10, 7)):
        box(f"strap-{i}", 13.4, 25.6, y, y + 3, 17.6, 38.4, "boot")
    tube("handle", [(19.5, -5, 38), (19.5, 0, 42), (19.5, 5, 38)], [1.1, 1.1, 1.1], "boot", seg=6)
    place(made(case), Matrix.Translation((0, k, 0)))
    staff = len(made(0))
    tube("staff", [(-23, -14, 4), (-23, -14, 60), (-23, -14, 118)], [1.7, 1.7, 1.9], "wood", seg=8)
    tube("crook", [(-23 + cos(t) * 8, -14, 126 + sin(t) * 8) for t in np.linspace(-1.9, 3.6, 9)], [2.2, 2.4, 0.5], "gold", seg=8, n=22)
    ball("orb", (-23, -14, 126), 5, "gem", seg=14)
    place(made(staff), Matrix.Translation((0, k * 0.4, max(0, sin(a)) * 3)))
    place(made(n), Matrix.Translation((0, 0, up)))
    for ob in made(0):
        if not ob.name.startswith(("eye", "lash", "glint", "brooch")):
            ink(ob, 1.0, "mage-ink")


BUILD = {
    "castle": castle,
    "inn": inn,
    "village": village,
    "boat": boat,
    "tree": tree,
    "cloud-left": cloud_left,
    "cloud-right": cloud_right,
    "peaks": peaks,
    "signpost": signpost,
    "lantern": lantern,
    "board": lambda: board("board", 206, 6),
    "board-tall": lambda: board("board-tall", 172, 9),
    "house": house,
    "cottage": cottage,
    "pine-tall": lambda: pine("pine-tall", 420, 104, 21),
    "pine-short": lambda: pine("pine-short", 300, 92, 34),
    "ruin": ruin,
    "chest": lambda: chest("chest", False),
    "mimic": lambda: chest("mimic", True),
    "camp": camp,
    "fire": fire,
    "seat": seat,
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

cam = bpy.data.objects.new("cam", bpy.data.cameras.new("cam"))
cam.data.type = "ORTHO"
scene.collection.objects.link(cam)
scene.camera = cam

# pixels per viewBox unit: sharp on a 3x phone, less for the far and the large
PPU = 3
COARSE = {"cloud-left": 2, "cloud-right": 2, "peaks": 2}

for build in BUILD.values():
    build()
for step in range(STEPS):
    walker(step)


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
        sun.rotation_euler = LIGHT[theme].to_track_quat("-Z", "Y").to_euler()
        scene.render.filepath = os.path.join(OUT, f"{name}-{theme}.webp")
        bpy.ops.render.render(write_still=True)
    data = json.load(open(JSON)) if os.path.exists(JSON) else {}
    data[name] = entry
    json.dump(data, open(JSON, "w"), indent=2)
    print("PROP", name, entry["x"], entry["y"], entry["w"], entry["h"])

# the walk: one row per heading (toward the viewer to the right and left, then
# away to the right and left), one column per step
HEADINGS = (38, -38, 142, -142)
CELL = (96, 156)
if not ONLY or "walker" in ONLY:
    scene.render.resolution_x, scene.render.resolution_y = (round(c * 2) for c in CELL)
    cam.data.ortho_scale = max(CELL)
    for theme in THEMES:
        paint(theme)
        rows = []
        for heading in HEADINGS:
            spin = Matrix.Rotation(radians(-heading), 4, "Z")
            cam.matrix_world = spin @ Matrix.Rotation(math.pi / 2 - radians(10), 4, "X") @ Matrix.Translation((0, CELL[1] / 2 - 14, 6000))
            sun.rotation_euler = (spin.to_3x3() @ LIGHT[theme]).to_track_quat("-Z", "Y").to_euler()
            row = []
            for step in range(STEPS):
                for name, q in PROPS.items():
                    q["coll"].hide_render = name != f"walker-{step}"
                scene.render.image_settings.file_format = "PNG"
                scene.render.filepath = os.path.join(TMP, "step.png")
                bpy.ops.render.render(write_still=True)
                im = bpy.data.images.load(scene.render.filepath)
                px = np.empty(im.size[0] * im.size[1] * 4, np.float32)
                im.pixels.foreach_get(px)
                row.append(px.reshape(im.size[1], im.size[0], 4))
                bpy.data.images.remove(im)
            rows.append(np.hstack(row))
        # Blender's pictures start at the bottom
        px = np.vstack(rows[::-1])
        im = bpy.data.images.new("walk", px.shape[1], px.shape[0], alpha=True)
        im.pixels.foreach_set(px.ravel())
        scene.render.image_settings.file_format = "WEBP"
        im.save_render(os.path.join(OUT, f"walker-{theme}.webp"), scene=scene)
        bpy.data.images.remove(im)
    print("PROP walker")

for q in PROPS.values():
    q["coll"].hide_render = False
os.makedirs(os.path.join(ROOT, "models"), exist_ok=True)
paint("day")
bpy.ops.wm.save_as_mainfile(filepath=os.path.join(ROOT, "models/props.blend"), compress=True)
