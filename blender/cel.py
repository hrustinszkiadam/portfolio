"""Shared parts of the cel-shaded models: seeded noise, meshes from arrays, shader
nodes, and the flat dabs that foliage and clouds are painted with."""

import bpy
import numpy as np


class Noise:
    """Seeded 2D gradient noise over numpy arrays, about -1..1."""

    def __init__(self, seed):
        r = np.random.default_rng(seed)
        self.p = np.tile(r.permutation(256), 2)
        a = r.random(256) * 2 * np.pi
        self.g = np.stack([np.cos(a), np.sin(a)], -1)

    def __call__(self, x, y):
        x, y = np.broadcast_arrays(np.asarray(x, float), np.asarray(y, float))
        xi, yi = np.floor(x).astype(int), np.floor(y).astype(int)
        xf, yf = x - xi, y - yi
        xi, yi = xi & 255, yi & 255
        u, v = (t * t * t * (t * (t * 6 - 15) + 10) for t in (xf, yf))

        def corner(dx, dy):
            g = self.g[self.p[self.p[xi + dx & 255] + (yi + dy & 255)]]
            return g[..., 0] * (xf - dx) + g[..., 1] * (yf - dy)

        a = corner(0, 0) * (1 - u) + corner(1, 0) * u
        b = corner(0, 1) * (1 - u) + corner(1, 1) * u
        return (a * (1 - v) + b * v) * 1.5

    def fbm(self, x, y, octaves=5, gain=0.5):
        out, amp, f = 0, 1, 1
        for i in range(octaves):
            out = out + amp * self(x * f + i * 17.3, y * f - i * 9.1)
            amp *= gain
            f *= 2.03
        return out

    def ridged(self, x, y, octaves=6, gain=0.5):
        """0..1, with sharp crests."""
        out, amp, f, w, total = 0, 1, 1, 1, 0
        for i in range(octaves):
            n = 1 - np.abs(self(x * f + i * 11.7, y * f + i * 5.3))
            n = n * n * w
            w = np.clip(n * 1.8, 0, 1)
            out = out + n * amp
            total += amp
            amp *= gain
            f *= 2.1
        return out / total


def mesh(name, verts, faces, mat, coll, smooth=True, attrs=None):
    """An object from arrays: verts (n, 3) and faces (m, 3 or 4)."""
    me = bpy.data.meshes.new(name)
    verts, faces = np.asarray(verts, np.float32), np.asarray(faces, np.int32)
    me.vertices.add(len(verts))
    me.vertices.foreach_set("co", verts.ravel())
    if len(faces):
        k = faces.shape[1]
        me.loops.add(faces.size)
        me.loops.foreach_set("vertex_index", faces.ravel())
        me.polygons.add(len(faces))
        me.polygons.foreach_set("loop_start", np.arange(0, faces.size, k, dtype=np.int32))
        me.polygons.foreach_set("use_smooth", np.full(len(faces), smooth))
    for key, val in (attrs or {}).items():
        val = np.asarray(val)
        if val.dtype.kind == "i":
            me.attributes.new(key, "INT", "POINT").data.foreach_set("value", val.astype(np.int32))
        elif val.ndim == 2:
            me.attributes.new(key, "FLOAT_VECTOR", "POINT").data.foreach_set("vector", val.astype(np.float32).ravel())
        else:
            me.attributes.new(key, "FLOAT", "POINT").data.foreach_set("value", val.astype(np.float32))
    me.update(calc_edges=True)
    me.validate()
    if mat:
        me.materials.append(mat)
    ob = bpy.data.objects.new(name, me)
    coll.objects.link(ob)
    return ob


def grid_faces(rows, cols):
    i = np.arange((rows - 1) * cols).reshape(rows - 1, cols)[:, :-1].ravel()
    return np.stack([i, i + 1, i + cols + 1, i + cols], -1)


class Nodes:
    def __init__(self, tree):
        self.t = tree
        tree.nodes.clear()

    def add(self, kind, inputs=None, **props):
        n = self.t.nodes.new(kind)
        for k, v in props.items():
            setattr(n, k, v)
        for k, v in (inputs or {}).items():
            self.put(n.inputs[k], v)
        return n

    def put(self, sock, v):
        if isinstance(v, bpy.types.Node):
            v = v.outputs[0]
        if isinstance(v, bpy.types.NodeSocket):
            self.t.links.new(v, sock)
        else:
            sock.default_value = v

    def math(self, op, a, b=0.0, clamp=False):
        return self.add("ShaderNodeMath", {0: a, 1: b}, operation=op, use_clamp=clamp).outputs[0]

    def mix(self, fac, a, b, blend="MIX"):
        n = self.add("ShaderNodeMix", {0: fac, 6: a, 7: b}, data_type="RGBA", blend_type=blend)
        return n.outputs[2]

    def step(self, a, b, x):
        return self.add("ShaderNodeMapRange", {0: x, 1: a, 2: b, 3: 0.0, 4: 1.0}, interpolation_type="SMOOTHSTEP").outputs[0]

    def attr(self, name, out="Fac", kind="GEOMETRY"):
        return self.add("ShaderNodeAttribute", attribute_name=name, attribute_type=kind).outputs[out]

    def light(self, normal=None):
        """How lit the surface is, 0..1, to cut into flat tones."""
        d = self.add("ShaderNodeBsdfDiffuse", {0: (1, 1, 1, 1)})
        if normal is not None:
            self.put(d.inputs["Normal"], normal)
        return self.add("ShaderNodeRGBToBW", {0: self.add("ShaderNodeShaderToRGB", {0: d})}).outputs[0]


def scatter(name, pts, rot, scl, idx, models, coll, extra=None):
    """Instances of the objects in the `models` collection at pts."""
    n = len(pts)
    scl = np.asarray(scl, float)
    if scl.ndim == 1:
        scl = np.repeat(scl[:, None], 3, 1)
    ob = mesh(name, pts, np.zeros((0, 3), int), None, coll, attrs={"rot": rot, "scl": scl, "idx": np.asarray(idx, int), **(extra or {})})
    g = bpy.data.node_groups.new(name, "GeometryNodeTree")
    g.interface.new_socket("Geometry", in_out="INPUT", socket_type="NodeSocketGeometry")
    g.interface.new_socket("Geometry", in_out="OUTPUT", socket_type="NodeSocketGeometry")
    N = Nodes(g)
    named = lambda key, kind: N.add("GeometryNodeInputNamedAttribute", {"Name": key}, data_type=kind).outputs["Attribute"]
    info = N.add("GeometryNodeCollectionInfo", {"Collection": models, "Separate Children": True, "Reset Children": True})
    inst = N.add(
        "GeometryNodeInstanceOnPoints",
        {
            "Points": N.add("NodeGroupInput").outputs[0],
            "Instance": info.outputs[0],
            "Pick Instance": True,
            "Instance Index": named("idx", "INT"),
            "Rotation": named("rot", "FLOAT_VECTOR"),
            "Scale": named("scl", "FLOAT_VECTOR"),
        },
    )
    N.add("NodeGroupOutput", {0: inst})
    ob.modifiers.new("scatter", "NODES").node_group = g
    return ob


def dabs(name, balls, density, size, mat, coll, lump, seed=0, ragged=0.0, squash=1.0, shaded=True):
    """
    Covers balls (x, y, z, radius) with flat dabs facing the viewer. Each dab
    takes one tone from its ball's normal, bent toward `lump(points)`, the
    direction the whole mass faces there. So light falls on the mass, and the
    edges between tones come out scalloped, as if painted. Dabs shade one
    another unless `shaded` is off, for masses packed too deep to stay light.
    """
    r = np.random.default_rng(seed)
    P, N, Z = [], [], []
    for x, y, z, s in balls:
        n = max(10, int(s * s * density))
        d = r.normal(size=(n, 3))
        d /= np.linalg.norm(d, axis=1, keepdims=True)
        d[:, 1] = -np.abs(d[:, 1])
        p = np.array([x, y, z]) + d * s * [1, 1, squash] * r.uniform(0.88, 1.0, n)[:, None]
        w = d + lump(p)
        P.append(p)
        N.append(w / np.linalg.norm(w, axis=1, keepdims=True))
        Z.append(size(s) * r.uniform(0.75, 1.25, n))
    P, N, Z = np.vstack(P), np.vstack(N), np.concatenate(Z)
    models = bpy.data.collections.new(name + "-dabs")
    n = 13 if ragged else 28
    a = np.linspace(0, 2 * np.pi, n, endpoint=False)
    for k in range(4):
        rad = 1 + 0.05 * np.sin(a * 2 + k) + ragged * (np.sin(a * 3 + k) + 0.5 * r.normal(size=n))
        v = np.stack([np.cos(a) * rad * 1.12, np.zeros(n), np.sin(a) * rad * 0.92], -1)
        i = np.arange(n)
        mesh(f"{name}-dab{k}", np.vstack([v, [[0, 0, 0]]]), np.stack([i, (i + 1) % n, np.full(n, n)], -1), mat, models)
    n = len(P)
    turn = np.stack([np.zeros(n), r.uniform(-0.6, 0.6, n), np.zeros(n)], -1)
    ob = scatter(name, P, turn, Z, r.integers(0, 4, n), models, coll, {"nrm": N})
    ob.visible_shadow = False
    for dab in models.objects:
        dab.visible_shadow = shaded
    return P, Z
