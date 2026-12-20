"""
Models the landscape's buildings, rowboat and old tree, and renders them as
cel-shaded sprites for the day and the night theme.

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
from mathutils import Matrix, Vector

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, "src/assets/props")
JSON = os.path.join(ROOT, "src/components/props.json")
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
    "flat-trunk": ("trunk", 1.0),
    "flat-trunk-shade": ("trunk-shade", 1.0),
    "flat-tree-0": ("tree-0", 1.0),
    "flat-tree-1": ("tree-1", 1.0),
    "flat-tree-2": ("tree-2", 1.0),
}
# outline materials are drawn on the inside of a pushed-out shell only
INKS = {"boat-ink"}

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


def paint(theme):
    pal = THEMES[theme]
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


def cone(name, cx, cy, r, z0, h, key):
    bm = bmesh.new()
    bmesh.ops.create_cone(bm, cap_ends=True, segments=32, radius1=r, radius2=0, depth=h)
    bmesh.ops.translate(bm, verts=bm.verts, vec=(cx, cy, z0 + h / 2))
    ob = obj(name, bm, key)
    smooth(ob, 60)
    return ob


def merlons(name, x0, x1, y0, y1, z, key):
    w, h, gap = 3.2, 3.6, 3.2
    n = max(1, int((x1 - x0 + gap) // (w + gap)))
    pad = (x1 - x0 - (n * w + (n - 1) * gap)) / 2
    for i in range(n):
        a = x0 + pad + i * (w + gap)
        box(f"{name}-{i}", a, a + w, y0, y1, z, z + h, key)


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


def ink(ob, w):
    """An inked outline: a shell pushed out by w, facing inward, so only its
    far side shows past the silhouette (the inverted hull)."""
    n = len(ob.data.materials)
    for _ in range(n):
        ob.data.materials.append(mat("boat-ink"))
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


def castle():
    """Only the top clears the hill in front of it."""
    p = prop("castle")
    p["anchor"] = (880, 648)
    p["view"] = (6, 8)
    k = "castle"
    box("wall", -40, 46, -4, 6, 0, 76, k)
    merlons("wall-m", -38, 44, -4.6, -1.4, 76, k)
    box("hall", -21, 18, 8, 26, 0, 116, k)
    merlons("hall-m", -21, 18, 7.4, 10.6, 116, k)
    for name, cx, cy, r, top, roof in (
        ("tower-l", -43.6, 1, 9, 104, 30),
        ("tower-r", 46, 1, 7.6, 96, 26),
        ("keep", -2, 16, 6.6, 143, 30),
    ):
        cylinder(name, cx, cy, r, 0, top, k)
        cylinder(f"{name}-ring", cx, cy, r + 1.1, top - 4, top, k)
        cone(f"{name}-roof", cx, cy, r + 2.3, top - 0.5, roof, "castle-roof")
    cylinder("pole", -2, 16, 0.35, 172, 186, "timber", seg=8)
    prism("flag", [(-1.8, 185.6), (9, 182.6), (-1.8, 179.6)], "y", 15.6, 16.4, "sign")
    for i, (cx, cy, r, z, turn) in enumerate(
        ((-43.6, 1, 9, 86, 0.25), (46, 1, 7.6, 78, -0.2), (-2, 16, 6.6, 126, 0.15), (-2, 16, 6.6, 98, 0.15))
    ):
        on_tower(window(f"tw-{i}", 0, z, 3, 6.4, r, turn=0), cx, cy, turn)
    for i, x in enumerate((-12, 8)):
        window(f"hw-{i}", x, 98, 3.2, 6.6, 8)
    for i, x in enumerate((-30, 34)):
        window(f"ww-{i}", x, 58, 3, 6, -4)


def tower():
    p = prop("tower")
    p["anchor"] = (968, 562)
    p["view"] = (6, 10)
    cylinder("ruin", 27.5, 8, 7.2, -14, 44, "stone", taper=0.92)
    for i, (a, h) in enumerate(((-0.6, 9), (0.1, 4), (0.8, 12), (1.6, 6), (2.6, 3), (3.6, 7))):
        ob = box(f"ruin-top-{i}", -2.4, 2.4, -7, -4.6, 43, 43 + h, "stone")
        ob.location = (27.5, 8, 0)
        ob.rotation_euler.z = a
    cylinder("tower", 0, 0, 11, -2, 92, "stone", taper=0.9)
    cylinder("tower-ring", 0, 0, 11.4, 88, 95, "stone")
    cone("tower-roof", 0, 0, 13.6, 93, 56, "slate")
    window("lamp", 0, 70, 4.4, 9, 10.3, turn=0)
    on_tower(CURRENT["lights"][-1], 0, 0, 0.1)
    window("slit", 0, 34, 2, 6, 10.7, lit=False, turn=0)
    on_tower(bpy.data.objects["slit"], 0, 0, -0.3)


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
    point("bunting", -21, 0, 21)
    gable_house("nave", 4, 26, 2, 16, 16, 9, "plaster", "slate", ridge="x", ov=2.4, t=1.8)
    box("bell", 26, 36, 2, 12, -3, 34, "stone")
    prism("spire", [(25.2, 34), (36.8, 34), (31, 57)], "y", 1.4, 12.6, "slate")
    window("bell-w", 31, 23, 3.4, 5, 2, lit=False)
    window("nave-w", 15, 6, 4, 4, 2, arch=False)
    point("bunting", 31, 2, 33)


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


def path_points(d, steps=16):
    """The outline of an SVG path made of M, L, C and Z, as points."""
    toks = re.findall(r"[MLCZ]|-?[\d.]+", d)
    pts, i, cmd, cur = [], 0, None, (0.0, 0.0)
    while i < len(toks):
        if toks[i] in "MLCZ":
            cmd = toks[i]
            i += 1
            if cmd == "Z":
                continue
        n = [float(v) for v in toks[i : i + (6 if cmd == "C" else 2)]]
        i += len(n)
        if cmd in "ML":
            cur = (n[0], n[1])
            pts.append(cur)
        else:
            p0, p1, p2, p3 = cur, (n[0], n[1]), (n[2], n[3]), (n[4], n[5])
            for k in range(1, steps + 1):
                t = k / steps
                u = 1 - t
                pts.append(tuple(u ** 3 * a + 3 * u * u * t * b + 3 * u * t * t * c + t ** 3 * e for a, b, c, e in zip(p0, p1, p2, p3)))
            cur = p3
    return pts


def tree():
    """
    Each clump is three nested balls, the lighter ones set forward and up toward
    the sun. Clumps lower in the crown sit in front.
    """
    data = json.load(open(os.path.join(ROOT, "blender/data/tree.json")))
    x, y = data["x"], data["y"]
    p = prop("tree")
    p["anchor"] = (x, round(y, 2))
    p["view"] = (0, 0)

    def solid(name, d, depth, key):
        outline = [(px - x, -(py - y)) for px, py in path_points(d.format(x=x, y=y))]
        if outline[0] == outline[-1]:
            outline.pop()
        return prism(name, outline, "y", depth, depth + 8, key)

    X = lambda k: f"{x + k:g}"
    Y = lambda k: f"{y + k:g}"
    trunk = (
        f"M{X(-6)} {Y(4)}C{X(-4)} {Y(-40)} {X(-10)} {Y(-70)} {X(-22)} {Y(-104)}L{X(-14)} {Y(-108)}"
        f"C{X(-2)} {Y(-86)} {X(2)} {Y(-80)} {X(6)} {Y(-112)}L{X(13)} {Y(-108)}C{X(8)} {Y(-70)} {X(4)} {Y(-40)} {X(8)} {Y(4)}Z"
    )
    shade = f"M{X(1)} {Y(4)}C{X(1)} {Y(-40)} {X(2)} {Y(-80)} {X(6)} {Y(-112)}L{X(13)} {Y(-108)}C{X(8)} {Y(-70)} {X(4)} {Y(-40)} {X(8)} {Y(4)}Z"
    solid("trunk", trunk, 60, "flat-trunk")
    solid("trunk-shade", shade, 50, "flat-trunk-shade")
    for i, l in enumerate(data["leaves"]):
        cx, cz, r = l["cx"] - x, -(l["cy"] - y), l["r"]
        base = -i * 90
        for t, (k, off, fwd, key) in enumerate(((1, 0, 0, "flat-tree-0"), (0.8, 0.17, 0.85, "flat-tree-1"), (0.48, 0.4, 1.65, "flat-tree-2"))):
            ball(f"clump-{i}-{t}", (cx - r * off, base - r * fwd, cz + r * off * 1.1), r * k, key, seg=32)


BUILD = {
    "castle": castle,
    "tower": tower,
    "inn": inn,
    "village": village,
    "boat": boat,
    "tree": tree,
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
sun.data.angle = radians(0.5)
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

PPU = 3  # pixels per viewBox unit: sharp on a 3x phone

for build in BUILD.values():
    build()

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
    pts = []
    for ob in p["coll"].objects:
        pts += [inv @ (ob.matrix_world @ v.co) for v in ob.data.vertices]
    pad = 2.0 if any(ob.modifiers for ob in p["coll"].objects) else 1.5
    x0 = min(q.x for q in pts) - pad
    x1 = max(q.x for q in pts) + pad
    y0 = min(q.y for q in pts) - pad
    y1 = max(q.y for q in pts) + pad
    w = math.ceil((x1 - x0) * PPU) / PPU
    h = math.ceil((y1 - y0) * PPU) / PPU
    cx, cy = x0 + w / 2, y0 + h / 2
    cam.location = cam.matrix_world @ Vector((cx, cy, 6000))
    cam.data.ortho_scale = max(w, h)
    cam.data.clip_end = 20000
    scene.render.resolution_x = round(w * PPU)
    scene.render.resolution_y = round(h * PPU)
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

for q in PROPS.values():
    q["coll"].hide_render = False
os.makedirs(os.path.join(ROOT, "models"), exist_ok=True)
paint("day")
bpy.ops.wm.save_as_mainfile(filepath=os.path.join(ROOT, "models/props.blend"), compress=True)
