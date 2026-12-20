"""
Builds the grimoire floating over the spell circle.

    Blender -b --factory-startup -P blender/grimoire.py -- src/assets/grimoire.glb

Also saves models/grimoire.blend, to open and look around in. Units are the
book's --s; X runs right, -Y down the page and Z up. Each part is a flat
rectangle hinged at the spine, with an extra rim for its ink outline.
src/components/grimoire-gl.ts paints the parts by material name and turns the
leaf.
"""

import os
import sys
from math import cos, radians, sin

import bmesh
import bpy

argv = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else []
OUT = argv[0] if argv else "/tmp/grimoire.glb"
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))

# These must match grimoire-gl.ts, and W and H also .float in src/styles.css
W, H = 1.7, 1.05
RIM_COVER, RIM = 0.016, 0.0135

# part: (width, top, bottom, hinge angle, rim), top and bottom measured down
# from the book's top edge
PARTS = {
    "cover": (0.54 * W, -0.08 * H, 1.08 * H, 9, RIM_COVER),
    "stack": (0.505 * W, 0.015 * H, 1.025 * H, 12.5, RIM),
    "page": (0.5 * W, 0.0, H, 16, RIM),
}
LEAF = 0.5 * W

bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene

COLOURS = {
    "cover": (0.03, 0.05, 0.25),
    "stack": (0.76, 0.45, 0.08),
    "page": (0.9, 0.79, 0.55),
    "leaf": (0.9, 0.79, 0.55),
    "ribbon": (0.03, 0.07, 0.48),
}


def material(name):
    m = bpy.data.materials.new(name)
    m.diffuse_color = (*COLOURS[name.split("-")[0]], 1)
    return m


def quad(name, corners, uvs, mat):
    """The UVs' v runs down the texture, as the site draws it."""
    me = bpy.data.meshes.new(name)
    bm = bmesh.new()
    f = bm.faces.new([bm.verts.new(c) for c in corners])
    uv = bm.loops.layers.uv.new("UVMap")
    for loop, (u, v) in zip(f.loops, uvs):
        loop[uv].uv = (u, 1 - v)  # glTF flips v back
    bm.to_mesh(me)
    bm.free()
    me.materials.append(material(mat))
    ob = bpy.data.objects.new(name, me)
    scene.collection.objects.link(ob)
    return ob


def to_blender(x, y, z):
    """From CSS book space: y down from the book's centre, z toward the viewer."""
    return (x, -y, z)


for part, (w, top, bottom, angle, rim) in PARTS.items():
    a = radians(angle)
    for side, m in (("l", -1), ("r", 1)):
        corners, uvs = [], []
        for d, y in ((-rim, top - rim), (w + rim, top - rim), (w + rim, bottom + rim), (-rim, bottom + rim)):
            corners.append(to_blender(m * d * cos(a), y - H / 2, d * sin(a)))
            # u = 0 is the texture's left edge: the outer one on the left side
            u = (d + rim) / (w + 2 * rim)
            uvs.append((1 - u if m < 0 else u, (y - top + rim) / (bottom - top + 2 * rim)))
        if m < 0:  # both sides facing up
            corners, uvs = corners[::-1], uvs[::-1]
        quad(f"{part}-{side}", corners, uvs, f"{part}-{side}")

# z = 0.011 keeps the ribbon a hair above the book's plane
rx0, rx1 = 0.506 * W - W / 2, 0.532 * W - W / 2
ry0, ry1 = 0.9 * H - H / 2, 1.18 * H - H / 2
quad(
    "ribbon",
    [to_blender(x, y, 0.011) for x, y in ((rx0, ry0), (rx1, ry0), (rx1, ry1), (rx0, ry1))],
    [(0, 0), (1, 0), (1, 1), (0, 1)],
    "ribbon",
)

# flat and in its own frame, because the site turns it about x = 0 and bends it
# at LEAF / 2
half = LEAF / 2
for name, x0, x1, u0, u1 in (("leaf-in", 0, half, 0, 0.5), ("leaf-out", half, LEAF + RIM, 0.5, 1)):
    quad(
        name,
        [to_blender(x, y, 0) for x, y in ((x0, -H / 2 - RIM), (x1, -H / 2 - RIM), (x1, H / 2 + RIM), (x0, H / 2 + RIM))],
        [(u0, 0), (u1, 0), (u1, 1), (u0, 1)],
        name,
    )

bpy.ops.object.select_all(action="DESELECT")
bpy.ops.export_scene.gltf(
    filepath=OUT,
    export_format="GLB",
    export_apply=True,
    export_yup=False,
    export_texcoords=True,
    export_normals=False,
    export_materials="EXPORT",
    export_cameras=False,
    export_lights=False,
    export_animations=False,
    export_extras=False,
    export_tangents=False,
    export_attributes=False,
)
print("EXPORTED", OUT)

# after the export, so only the saved .blend shows the leaf at rest
for name in ("leaf-in", "leaf-out"):
    bpy.data.objects[name].rotation_euler.y = -radians(16.5)
os.makedirs(os.path.join(ROOT, "models"), exist_ok=True)
bpy.ops.wm.save_as_mainfile(filepath=os.path.join(ROOT, "models/grimoire.blend"), compress=True)
