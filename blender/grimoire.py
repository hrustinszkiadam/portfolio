"""
The grimoire floating over the spell circle, built in Blender.

    Blender -b --factory-startup -P blender/grimoire.py -- src/assets/grimoire.glb

It also saves models/grimoire.blend, to open and look around in.

The book is the CSS book it replaces, made solid: every part is the plane
it was, at the same size and hinged at the spine at the same angle. Units
are the book's --s; X runs right, -Y toward the reader (down the page) and
Z up, the pages rising out of the book.

    covers 9deg, the gilt page edges 12.5deg, the pages 16deg, and the
    turning leaf, in two halves hinged in its middle, resting 16.5deg

Each part is a rectangle a little larger than the element, the extra rim
being its ink outline; the site paints every part with a texture drawn
just as the CSS drew it (src/components/grimoire-gl.ts), and turns the leaf.
Material names say which part a mesh is.
"""

import os
import sys
from math import cos, radians, sin

import bmesh
import bpy

argv = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else []
OUT = argv[0] if argv else "/tmp/grimoire.glb"
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))

# the book's box (.float): 1.7 wide, 1.05 tall, the spine down its middle
W, H = 1.7, 1.05
# the ink rims (box-shadow outlines, 1.5px and 1.25px at --s of about 95px)
RIM_COVER, RIM = 0.016, 0.0135

# part: (width from the spine, top, bottom (down from the book's top
# edge), hinge angle, rim)
PARTS = {
    "cover": (0.54 * W, -0.08 * H, 1.08 * H, 9, RIM_COVER),
    "stack": (0.505 * W, 0.015 * H, 1.025 * H, 12.5, RIM),
    "page": (0.5 * W, 0.0, H, 16, RIM),
}
LEAF = 0.5 * W  # the turning leaf: a page, cut in two at its middle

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
    """A rectangle (the site shows both its sides) with its UVs; v runs down
    the texture, as the site draws it."""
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
    """CSS book space (x right, y down from the book's centre, z toward the
    viewer) to Blender's."""
    return (x, -y, z)


# the hinged planes, each side rising from the spine
for part, (w, top, bottom, angle, rim) in PARTS.items():
    a = radians(angle)
    for side, m in (("l", -1), ("r", 1)):
        corners, uvs = [], []
        # outward distance from the spine, and down the page
        for d, y in ((-rim, top - rim), (w + rim, top - rim), (w + rim, bottom + rim), (-rim, bottom + rim)):
            corners.append(to_blender(m * d * cos(a), y - H / 2, d * sin(a)))
            # the texture is the element as drawn, its left edge at u = 0:
            # on the left side that is the outer edge
            u = (d + rim) / (w + 2 * rim)
            uvs.append((1 - u if m < 0 else u, (y - top + rim) / (bottom - top + 2 * rim)))
        if m < 0:  # both sides facing up
            corners, uvs = corners[::-1], uvs[::-1]
        quad(f"{part}-{side}", corners, uvs, f"{part}-{side}")

# the silk ribbon, lying in the gutter a hair above the book's plane and
# hanging out past its foot
rx0, rx1 = 0.506 * W - W / 2, 0.532 * W - W / 2
ry0, ry1 = 0.9 * H - H / 2, 1.18 * H - H / 2
quad(
    "ribbon",
    [to_blender(x, y, 0.011) for x, y in ((rx0, ry0), (rx1, ry0), (rx1, ry1), (rx0, ry1))],
    [(0, 0), (1, 0), (1, 1), (0, 1)],
    "ribbon",
)

# the turning leaf, flat, in its own frame: x out from the spine, its two
# halves meeting at LEAF / 2, where the outer one bends. The site turns it.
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

# keep the built book to open in Blender, the leaf laid at rest on the
# right page
for name in ("leaf-in", "leaf-out"):
    bpy.data.objects[name].rotation_euler.y = -radians(16.5)
os.makedirs(os.path.join(ROOT, "models"), exist_ok=True)
bpy.ops.wm.save_as_mainfile(filepath=os.path.join(ROOT, "models/grimoire.blend"), compress=True)
