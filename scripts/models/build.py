"""Word models, built from code.  blender -b --factory-startup --python-exit-code 1 -P scripts/models/build.py -- OUT_DIR [word ...]
Units are arbitrary (the viewer fits each model); every model stands on z = 0 and faces -Y."""
import bpy, bmesh, math, os, sys
from mathutils import Matrix, Vector, noise

TAU = math.tau
COLOURS = dict(terra="c4573a", red="b8402f", ochre="d9a03a", sage="7f9b77", leaf="5f7f56", navy="17384a", blue="a9c8de", cream="fff1d8", straw="e3bd74", wood="9a5b34", dark="2a2a38", stone="a79d8c", brass="d2992f", steel="b9c3c9")
GLOW = dict(glow="ffcf75")


def material(name):
    m = bpy.data.materials.get("M_" + name)
    if m: return m
    m = bpy.data.materials.new("M_" + name)
    m.use_nodes = True
    b = next(n for n in m.node_tree.nodes if n.type == "BSDF_PRINCIPLED")
    h = COLOURS.get(name) or GLOW[name]
    c = [(int(h[i:i + 2], 16) / 255) ** 2.2 for i in (0, 2, 4)] + [1]
    b.inputs["Base Color"].default_value = c
    b.inputs["Roughness"].default_value = 0.34 if name in ("brass", "steel") else 0.78
    b.inputs["Metallic"].default_value = 0.75 if name in ("brass", "steel") else 0.0
    if name in GLOW:
        b.inputs["Emission Color"].default_value = c
        b.inputs["Emission Strength"].default_value = 1.4
    return m


def at(x=0, y=0, z=0, rx=0, ry=0, rz=0, s=(1, 1, 1)):
    r = math.radians
    return Matrix.Translation((x, y, z)) @ Matrix.Rotation(r(rz), 4, "Z") @ Matrix.Rotation(r(ry), 4, "Y") @ Matrix.Rotation(r(rx), 4, "X") @ Matrix.Diagonal((*s, 1))


class Model:
    def __init__(self): self.parts = []

    def add(self, v, f, mat, M=None, flat=False):
        self.parts.append(([(M or Matrix()) @ Vector(p) for p in v], f, mat, flat))

    def lathe(self, profile, mat, M=None, seg=40, loop=False, shape=None):
        """Turn (radius, z) points around z. loop joins the last point to the first; shape(a, r, z) may bend a point."""
        v, rings, f = [], [], []
        for r, z in profile:
            if r < 1e-6:
                rings.append([len(v)] * seg); v.append((0, 0, z)); continue
            rings.append(list(range(len(v), len(v) + seg)))
            for k in range(seg):
                a = k / seg * TAU
                v.append(shape(a, r, z) if shape else (r * math.cos(a), r * math.sin(a), z))
        for i in range(len(rings) - (0 if loop else 1)):
            A, B = rings[i], rings[(i + 1) % len(rings)]
            for k in range(seg):
                q = list(dict.fromkeys([A[k], A[(k + 1) % seg], B[(k + 1) % seg], B[k]]))
                if len(q) > 2: f.append(q)
        self.add(v, f, mat, M)

    def ball(self, r, mat, M=None, seg=24):
        self.lathe([(r * math.sin(i / 12 * math.pi) if 0 < i < 12 else 0, -r * math.cos(i / 12 * math.pi)) for i in range(13)], mat, M, seg)

    def tube(self, pts, r, mat, seg=12, M=None):
        """A round rod through points; r is one radius or one per point."""
        P = [Vector(p) for p in pts]; R = r if isinstance(r, (list, tuple)) else [r] * len(P)
        v, f, n = [], [], None
        for i, p in enumerate(P):
            t = (P[min(i + 1, len(P) - 1)] - P[max(i - 1, 0)]).normalized()
            n = (n - t * n.dot(t)).normalized() if n else t.orthogonal().normalized()
            b = t.cross(n)
            v += [p + (n * math.cos(k / seg * TAU) + b * math.sin(k / seg * TAU)) * R[i] for k in range(seg)]
        for i in range(len(P) - 1):
            for k in range(seg):
                a, c = i * seg, (i + 1) * seg
                f.append([a + k, a + (k + 1) % seg, c + (k + 1) % seg, c + k])
        for ring, p in ((0, P[0]), ((len(P) - 1) * seg, P[-1])):
            v.append(p)
            f += [[ring + k, ring + (k + 1) % seg, len(v) - 1] for k in range(seg)]
        self.add(v, f, mat, M)

    def box(self, size, mat, M=None, bevel=0.02):
        bm = bmesh.new(); bmesh.ops.create_cube(bm, size=1, matrix=Matrix.Diagonal((*size, 1)))
        bmesh.ops.bevel(bm, geom=list(bm.edges), offset=bevel, segments=2, affect="EDGES", profile=0.5)
        self.take(bm, mat, M)

    def take(self, bm, mat, M=None, flat=False):
        bm.verts.index_update()
        self.add([p.co.copy() for p in bm.verts], [[p.index for p in q.verts] for q in bm.faces], mat, M, flat); bm.free()

    def slab(self, outline, depth, mat, M=None, edge=0.02, centre=(0, 0)):
        """A flat shape in x/z with rounded rims, depth thick along y; it must be visible whole from its centre."""
        n = len(outline); v, f = [], []; cx, cz = centre
        L = max(math.hypot(x - cx, z - cz) for x, z in outline)
        for y, k in ((-depth / 2, 1 - edge / L), (-depth / 2 + edge, 1), (depth / 2 - edge, 1), (depth / 2, 1 - edge / L)):
            v += [(cx + (x - cx) * k, y, cz + (z - cz) * k) for x, z in outline]
        for i in range(3):
            f += [[i * n + k, i * n + (k + 1) % n, (i + 1) * n + (k + 1) % n, (i + 1) * n + k] for k in range(n)]
        v += [(cx, -depth / 2, cz), (cx, depth / 2, cz)]
        f += [[k, (k + 1) % n, len(v) - 2] for k in range(n)] + [[3 * n + k, 3 * n + (k + 1) % n, len(v) - 1] for k in range(n)]
        self.add(v, f, mat, M)

    def rock(self, r, mat, M=None, seed=0.0, sub=2):
        bm = bmesh.new(); bmesh.ops.create_icosphere(bm, subdivisions=sub, radius=r)
        for p in bm.verts: p.co *= 1 + 0.28 * noise.noise(p.co * 1.9 / r + Vector((seed, 3, 7)))
        self.take(bm, mat, M, True)

    def build(self, name):
        bm = bmesh.new(); mats = list(dict.fromkeys(p[2] for p in self.parts)); flat = []
        for v, f, mat, fl in self.parts:
            one = bmesh.new(); vs = [one.verts.new(p) for p in v]
            for q in f: one.faces.new([vs[i] for i in q])
            bmesh.ops.remove_doubles(one, verts=one.verts, dist=1e-5)
            bmesh.ops.recalc_face_normals(one, faces=one.faces)
            new = {p: bm.verts.new(p.co) for p in one.verts}
            for q in one.faces:
                g = bm.faces.new([new[p] for p in q.verts]); g.material_index = mats.index(mat); flat.append(fl)
            one.free()
        low = min(p.co.z for p in bm.verts)
        for p in bm.verts: p.co.z -= low
        me = bpy.data.meshes.new("SM_" + name); bm.to_mesh(me); bm.free()
        for m in mats: me.materials.append(material(m))
        me.set_sharp_from_angle(angle=math.radians(38))
        me.polygons.foreach_set("use_smooth", [not x for x in flat]); me.update()
        ob = bpy.data.objects.new("SM_" + name, me); bpy.context.scene.collection.objects.link(ob)
        return ob


def arc(cx, cz, r, a0, a1, n=12, y=0):
    return [(cx + r * math.cos(math.radians(a0 + (a1 - a0) * i / n)), y, cz + r * math.sin(math.radians(a0 + (a1 - a0) * i / n))) for i in range(n + 1)]


def smooth(keys, u):
    """Cosine blend through (u, value) keys."""
    for (a, x), (b, y) in zip(keys, keys[1:]):
        if u <= b:
            k = (u - a) / (b - a); k = k * k * (3 - 2 * k); return x + (y - x) * k
    return keys[-1][1]


def umbrella(m):
    N, S, T = 8, 6, 9
    def skin(a, t, lift):
        d = abs(((a * N / TAU) % 1) - 0.5) * 2          # 1 on a rib, 0 between two
        r = t * (1 - 0.07 * t * (1 - d * d))
        return (r * math.cos(a), r * math.sin(a), 1.5 + 0.52 * (1 - t ** 2.1) + 0.05 * t ** 3 * (1 - d * d) + lift)
    for p in range(N):
        v, f = [], []; w = (T + 1) * (S + 1)
        for lift in (0.012, -0.012):
            for i in range(T + 1):
                for k in range(S + 1): v.append(skin((p + k / S) / N * TAU, max(i / T, 0.03), lift))
        q = lambda i, k: i * (S + 1) + k
        for i in range(T):
            for k in range(S):
                c = [q(i, k), q(i, k + 1), q(i + 1, k + 1), q(i + 1, k)]; f += [c, [x + w for x in c[::-1]]]
        for k in range(S): f += [[q(T, k), q(T, k + 1), q(T, k + 1) + w, q(T, k) + w], [q(0, k), q(0, k + 1), q(0, k + 1) + w, q(0, k) + w]]
        for i in range(T): f += [[q(i, 0), q(i + 1, 0), q(i + 1, 0) + w, q(i, 0) + w], [q(i, S), q(i + 1, S), q(i + 1, S) + w, q(i, S) + w]]
        m.add(v, f, "terra" if p % 2 else "cream")
        a = p / N * TAU
        m.tube([Vector(skin(a, t, -0.024)) for t in (0.04, 0.3, 0.55, 0.8, 1.0)], 0.013, "dark", 8)
        m.ball(0.024, "brass", at(*skin(a, 1.0, -0.02)), 12)
        m.tube([(0.03 * math.cos(a), 0.03 * math.sin(a), 1.36), skin(a, 0.52, -0.03)], 0.009, "steel", 8)
    m.lathe([(0, 1.3), (0.045, 1.3), (0.045, 1.4), (0, 1.4)], "dark", seg=16)
    m.lathe([(0, 1.97), (0.05, 1.98), (0.05, 2.05), (0.018, 2.08), (0.012, 2.2), (0, 2.21)], "dark", seg=16)
    m.tube([(0, 0, 0.3), (0, 0, 2.0)], 0.02, "steel")
    m.tube([(0, 0, 0.42), (0, 0, 0.17)] + arc(0.13, 0.13, 0.13, 180, 350, 14), 0.036, "wood", 14)


def telescope(m):
    M = at(0, 0, 1.55, ry=62, rz=-28)
    m.lathe([(0, -0.62), (0.13, -0.62), (0.13, 0.12), (0, 0.12)], "navy", M)
    m.lathe([(0, 0.11), (0.165, 0.11), (0.165, 0.95), (0, 0.95)], "navy", M)
    for z, r in ((-0.6, 0.142), (0.1, 0.18), (0.5, 0.177)): m.lathe([(0, z), (r, z), (r, z + 0.05), (0, z + 0.05)], "brass", M)
    m.lathe([(0.135, 0.9), (0.195, 0.9), (0.195, 1.1), (0.16, 1.1), (0.16, 0.98), (0.135, 0.985)], "brass", M, loop=True)
    m.lathe([(0, 0.955), (0.15, 0.955), (0.1, 0.985), (0, 0.995)], "blue", M)
    m.lathe([(0, -0.86), (0.05, -0.86), (0.07, -0.84), (0.07, -0.76), (0.045, -0.74), (0.045, -0.6), (0, -0.6)], "brass", M, 24)
    m.tube([(0, 0.2, 0.25), (0, 0.2, 0.7)], 0.035, "brass", 12, M @ at(rz=90)); 
    for z in (0.3, 0.65): m.box((0.05, 0.12, 0.05), "brass", M @ at(rz=90) @ at(0, 0.17, z), 0.008)
    m.lathe([(0, 1.18), (0.12, 1.18), (0.12, 1.26), (0.06, 1.3), (0.06, 1.44), (0, 1.44)], "brass", seg=24)
    for k in range(3):
        a = math.radians(90 + 120 * k); c, s = math.cos(a), math.sin(a)
        m.tube([(0.07 * c, 0.07 * s, 1.22), (0.34 * c, 0.34 * s, 0.6), (0.6 * c, 0.6 * s, 0.03)], [0.042, 0.036, 0.026], "wood")
        m.ball(0.04, "dark", at(0.6 * c, 0.6 * s, 0.035), 14)
        m.tube([(0, 0, 0.72), (0.29 * c, 0.29 * s, 0.72)], 0.014, "brass", 8)
    m.ball(0.04, "brass", at(z=0.72), 14)


def lighthouse(m):
    m.rock(0.95, "stone", at(z=0.05, s=(1, 0.92, 0.42)), 1.0)
    m.rock(0.4, "stone", at(0.7, -0.45, 0.02, s=(1, 1, 0.6)), 4.0, 1)
    for x, y, s in ((-0.62, -0.3, 1), (-0.72, 0.15, 0.75), (0.55, 0.42, 0.9)):
        m.lathe([(0, 0.2), (0.13 * s, 0.3), (0.1 * s, 0.45 + 0.12 * s), (0, 0.42 + 0.5 * s)], "leaf", at(x, y, 0), 10)
    r = lambda z: 0.42 - 0.075 * (z - 0.3)
    for i in range(5):
        z = 0.3 + 0.36 * i
        m.lathe([(0, z), (r(z), z), (r(z + 0.36), z + 0.36), (0, z + 0.36)], "cream" if i % 2 else "terra", seg=48)
    m.lathe([(0, 2.08), (0.3, 2.08), (0.43, 2.17), (0.43, 2.22), (0, 2.22)], "navy", seg=48)
    for k in range(14):
        a = k / 14 * TAU; m.tube([(0.4 * math.cos(a), 0.4 * math.sin(a), 2.2), (0.4 * math.cos(a), 0.4 * math.sin(a), 2.4)], 0.01, "navy", 6)
    m.tube([(0.4 * math.cos(k / 40 * TAU), 0.4 * math.sin(k / 40 * TAU), 2.4) for k in range(41)], 0.014, "navy", 8)
    m.lathe([(0, 2.2), (0.2, 2.2), (0.2, 2.56), (0, 2.56)], "glow", seg=24)
    for k in range(8):
        a = k / 8 * TAU; m.box((0.03, 0.03, 0.4), "navy", at(0.21 * math.cos(a), 0.21 * math.sin(a), 2.39, rz=math.degrees(a)), 0.005)
    m.lathe([(0, 2.55), (0.29, 2.55), (0.27, 2.62), (0.17, 2.76), (0.05, 2.84), (0.03, 2.9), (0, 2.9)], "red")
    m.ball(0.045, "brass", at(z=2.93), 14)
    door = [(-0.1, 0), (0.1, 0), (0.1, 0.24)] + [(0.1 * math.cos(a), 0.24 + 0.1 * math.sin(a)) for a in [math.radians(18 * k) for k in range(1, 10)]] + [(-0.1, 0.24)]
    m.slab(door, 0.1, "navy", at(0, -0.4, 0.36), 0.012, (0, 0.17))
    for z, a in ((1.05, 0), (1.6, 0), (1.3, 180)): m.slab([(x * 0.55, y * 0.5) for x, y in door], 0.08, "navy", at(rz=a) @ at(0, -r(z) + 0.01, z), 0.008, (0, 0.085))


def mushroom(m):
    m.lathe([(0, 0), (0.3, 0), (0.34, 0.08), (0.25, 0.35), (0.2, 0.75), (0.2, 1.05), (0, 1.05)], "cream", shape=lambda a, r, z: (r * math.cos(a) + 0.06 * math.sin(z * 2.2), r * math.sin(a), z))
    cap = [(0, 1.72), (0.3, 1.69), (0.56, 1.58), (0.77, 1.4), (0.88, 1.17), (0.9, 1.05), (0.87, 0.98), (0.8, 0.97)]
    m.lathe(cap + [(0, 1.12)], "red", at(0.05), 56)
    m.lathe([(0.17, 1.04), (0.79, 0.955), (0.79, 1.0), (0.17, 1.08)], "cream", at(0.05), 72, True, lambda a, r, z: (r * math.cos(a), r * math.sin(a), z - 0.02 * (math.cos(a * 36) > 0)))
    m.lathe([(0.19, 0.78), (0.36, 0.7), (0.37, 0.73), (0.19, 0.84)], "cream", at(0.06), 40, True)
    ez = lambda t: Vector((0.9 * math.cos(t), 0, 1.05 + 0.67 * math.sin(t)))
    for a, t, s in ((-95, 38, 0.15), (-40, 24, 0.11), (-150, 22, 0.12), (-70, 14, 0.07), (-120, 62, 0.09), (20, 45, 0.14), (75, 25, 0.12), (130, 48, 0.13), (180, 25, 0.1), (-15, 70, 0.11), (105, 70, 0.08), (-118, 12, 0.06)):
        p = Matrix.Rotation(math.radians(a), 3, "Z") @ ez(math.radians(t)); k = math.radians(t)
        n = (Matrix.Rotation(math.radians(a), 3, "Z") @ Vector((math.cos(k) / 0.9, 0, math.sin(k) / 0.67))).normalized()
        m.ball(s, "cream", Matrix.Translation(p * 0.985 + Vector((0.05, 0, 0.012))) @ n.to_track_quat("Z", "Y").to_matrix().to_4x4() @ Matrix.Diagonal((1, 1, 0.3, 1)), 20)
    m.lathe([(0, -0.05), (0.62, -0.05), (0.6, 0.0), (0.4, 0.05), (0, 0.06)], "sage", seg=40)
    for k in range(16):
        a = k / 16 * TAU + 0.3 * math.sin(k * 5); r = 0.36 + 0.1 * math.sin(k * 3.1); h = 0.26 + 0.1 * math.sin(k * 7.7); c, s = math.cos(a), math.sin(a)
        m.tube([(r * c, r * s, 0), (r * c * 1.1, r * s * 1.1, h * 0.6), (r * c * 1.4, r * s * 1.4, h)], [0.03, 0.022, 0.003], "leaf", 6)


def hat(m):
    brim = lambda a, r, z: (r * 1.06 * math.cos(a), r * 0.94 * math.sin(a), z + (0.09 * max(r - 0.5, 0) / 0.6) * math.cos(2 * a) + 0.025 * max(r - 0.5, 0) * math.sin(5 * a))
    m.lathe([(0, 0.72), (0.2, 0.735), (0.34, 0.7), (0.43, 0.6), (0.475, 0.4), (0.5, 0.17), (0.56, 0.12), (0.8, 0.1), (1.1, 0.12), (1.12, 0.1), (1.1, 0.08), (0.8, 0.06), (0.54, 0.075), (0.46, 0.14), (0.435, 0.4), (0.39, 0.57), (0.3, 0.66), (0, 0.68)], "straw", None, 72, False, brim)
    for i in range(4): m.tube([brim(k / 72 * TAU, 0.66 + 0.14 * i, (0.112, 0.101, 0.104, 0.112)[i]) for k in range(73)], 0.01, "ochre", 6)
    m.lathe([(0.478, 0.165), (0.515, 0.165), (0.497, 0.34), (0.465, 0.34)], "terra", None, 72, True, brim)
    for s in (-1, 1):
        m.slab([(0, -0.03), (0.2, -0.09), (0.23, 0), (0.2, 0.09), (0, 0.03)], 0.05, "terra", at(0, -0.51, 0.27, rz=8 * s) @ at(ry=(0 if s > 0 else 180)), 0.012, (0.1, 0))
        m.slab([(-0.045, 0), (0.045, 0), (0.06, -0.2), (0, -0.16), (-0.06, -0.2)], 0.03, "terra", at(0.06 * s, -0.53, 0.25, ry=-24 * s, rx=-22), 0.008, (0, -0.09))
    m.box((0.08, 0.08, 0.09), "red", at(0, -0.52, 0.27), 0.02)


def lamp(m):
    m.lathe([(0, 0), (0.42, 0), (0.44, 0.03), (0.42, 0.07), (0.12, 0.11), (0.05, 0.17), (0, 0.17)], "navy", seg=48)
    m.lathe([(0, 0.14)] + [(0.05 + 0.125 * math.sin(math.pi * i / 16) ** 1.3, 0.15 + 0.66 * i / 16) for i in range(17)] + [(0.05, 0.86), (0, 0.86)], "sage", seg=40)
    m.lathe([(0, 0.84), (0.028, 0.84), (0.028, 1.12), (0, 1.12)], "brass", seg=16)
    m.lathe([(0, 1.08), (0.06, 1.08), (0.06, 1.16), (0, 1.16)], "dark", seg=20)
    m.ball(0.11, "glow", at(z=1.26, s=(1, 1, 1.15)))
    m.lathe([(0.56, 0.98), (0.575, 0.99), (0.335, 1.6), (0.32, 1.59)], "ochre", None, 56, True)
    for r, z in ((0.57, 0.99), (0.328, 1.595)): m.tube([(r * math.cos(k / 56 * TAU), r * math.sin(k / 56 * TAU), z) for k in range(57)], 0.018, "terra", 8)
    for k in range(3):
        a = k / 3 * TAU; m.tube([(0, 0, 1.54), (0.335 * math.cos(a), 0.335 * math.sin(a), 1.565)], 0.009, "brass", 8)
    m.tube([(0, 0, 1.36), (0, 0, 1.68)], 0.012, "brass", 8); m.ball(0.035, "brass", at(z=1.69), 14)
    m.tube([(0.12, -0.12, 1.12), (0.12, -0.12, 0.86)], 0.006, "brass", 6); m.tube([(0.03, -0.03, 1.12), (0.12, -0.12, 1.12)], 0.006, "brass", 6); m.ball(0.025, "terra", at(0.12, -0.12, 0.85), 12)


def bell(m):
    out = [(0, 1.12), (0.16, 1.11), (0.28, 1.04), (0.34, 0.92), (0.38, 0.7), (0.44, 0.45), (0.55, 0.22), (0.68, 0.08), (0.7, 0.03), (0.68, 0)]
    m.lathe(out + [(0.62, 0.02), (0.5, 0.2), (0.39, 0.45), (0.33, 0.7), (0.28, 0.9), (0.2, 1.02), (0, 1.05)], "brass", at(z=0.14), 64)
    for r, z in ((0.625, 0.27), (0.395, 0.8), (0.365, 0.95)): m.tube([(r * math.cos(k / 64 * TAU), r * math.sin(k / 64 * TAU), z) for k in range(65)], 0.018, "brass", 8)
    m.tube([(0, 0, 1.22), (0.02, 0, 0.7), (0.05, 0, 0.24)], 0.022, "dark", 10); m.ball(0.095, "dark", at(0.055, 0, 0.17))
    m.lathe([(0, 1.24), (0.1, 1.24), (0.12, 1.29), (0.1, 1.34), (0, 1.34)], "brass", seg=28)
    m.lathe([(0, 1.32), (0.07, 1.33), (0.075, 1.4), (0.055, 1.5), (0.085, 1.68), (0.095, 1.84), (0.075, 1.97), (0.03, 2.03), (0, 2.035)], "wood", seg=28)


def guitar(m):
    w = [(0, 0.45), (0.27, 0.5), (0.58, 0.31), (0.8, 0.385), (1, 0.34)]
    side = []
    for i in range(33):
        u = 0.5 - 0.5 * math.cos(math.pi * i / 32); side.append((smooth(w, u) * math.sqrt(max(0, 1 - abs(2 * u - 1) ** 5)), 1.12 * u))
    shape = side[:-1] + [(-x, z) for x, z in side[:0:-1]]
    m.slab(shape, 0.24, "wood", None, 0.03, (0, 0.6))
    m.slab([(x * 0.955, 0.56 + (z - 0.56) * 0.965) for x, z in shape], 0.02, "ochre", at(0, -0.124), 0.006, (0, 0.6))
    disc = lambda r: [(r * math.cos(k / 40 * TAU), r * math.sin(k / 40 * TAU)) for k in range(40)]
    m.slab(disc(0.155), 0.014, "terra", at(0, -0.136, 0.7), 0.004); m.slab(disc(0.125), 0.014, "dark", at(0, -0.143, 0.7), 0.004)
    m.box((0.36, 0.045, 0.06), "dark", at(0, -0.15, 0.3), 0.012); m.box((0.24, 0.02, 0.016), "cream", at(0, -0.176, 0.31), 0.004)
    m.box((0.125, 0.08, 1.25), "wood", at(0, -0.09, 1.55), 0.02); m.box((0.13, 0.03, 1.36), "dark", at(0, -0.145, 1.48), 0.006)
    for i in range(12): m.box((0.128, 0.012, 0.01), "steel", at(0, -0.161, 2.1 - 1.18 * (1 - 0.944 ** (i + 1)) * 1.75), 0.002)
    m.box((0.135, 0.03, 0.025), "cream", at(0, -0.155, 2.155), 0.006)
    m.slab([(-0.07, 0), (0.07, 0), (0.115, 0.1), (0.1, 0.4), (0, 0.43), (-0.1, 0.4), (-0.115, 0.1)], 0.06, "wood", at(0, -0.1, 2.15, rx=-9), 0.012, (0, 0.22))
    H = at(0, -0.1, 2.15, rx=-9)
    for s in (-1, 1):
        for i in range(3):
            z = 0.13 + 0.1 * i; m.tube([(s * 0.055, -0.05, z), (s * 0.055, 0, z)], 0.014, "steel", 10, H); m.tube([(s * 0.1, 0, z), (s * 0.155, 0, z)], 0.01, "steel", 8, H); m.ball(0.03, "cream", H @ at(s * 0.165, 0, z, s=(0.7, 0.7, 1)), 12)
    for i in range(6):
        x = (i - 2.5) * 0.019; k = i if i < 3 else 5 - i; p = H @ Vector(((-1 if i < 3 else 1) * 0.055, -0.045, 0.13 + 0.1 * k))
        m.tube([(x * 1.5, -0.178, 0.31), (x, -0.172, 2.155), p], 0.0035, "steel", 5)


def apple(m):
    n = 26; pr = []
    for i in range(n + 1):
        a = math.pi * i / n; r = 0.62 * math.sin(a) * (1 + 0.13 * math.cos(a)); z = 0.6 * math.cos(a) - 0.2 * math.exp(-(r / 0.17) ** 2) * (1 if a < 1.57 else -0.6)
        pr.append((0 if i in (0, n) else r, z))
    m.lathe(pr, "red", at(z=0.6), 56, False, lambda a, r, z: (r * math.cos(a) * (1 + 0.025 * math.cos(5 * a) * (1 - z)), r * math.sin(a) * (1 + 0.025 * math.cos(5 * a) * (1 - z)), z))
    m.tube([(0, 0, 0.98), (0.01, 0, 1.12), (0.05, 0, 1.26), (0.11, 0, 1.36)], [0.022, 0.024, 0.028, 0.038], "wood")
    v, f, N = [], [], 12
    for side in (0.008, -0.008):
        for i in range(N + 1):
            u = i / N; wd = 0.15 * math.sin(math.pi * u ** 0.8) + 0.002
            for k in (-1, -0.5, 0, 0.5, 1): v.append((0.05 + 0.5 * u, wd * k, 1.2 + 0.2 * math.sin(u * 2.4) - 0.05 * (1 - abs(k)) + side))
    q = 5 * (N + 1)
    for i in range(N):
        for k in range(4): c = [i * 5 + k, i * 5 + k + 1, i * 5 + k + 6, i * 5 + k + 5]; f += [c, [x + q for x in c[::-1]]]
        for k in (0, 4): f.append([i * 5 + k, i * 5 + k + 5, i * 5 + k + 5 + q, i * 5 + k + q])
    for i in (0, N):
        for k in range(4): f.append([i * 5 + k, i * 5 + k + 1, i * 5 + k + 1 + q, i * 5 + k + q])
    m.add(v, f, "leaf", at(rz=-35))


def rocket(m):
    r = lambda z: smooth([(0, 0.27), (0.55, 0.39), (1.2, 0.36), (1.9, 0.0)], z) if z < 1.2 else 0.36 * math.sqrt(max(0, 1 - ((z - 1.2) / 0.75) ** 1.7))
    m.lathe([(0, 0.35)] + [(r(1.25 * i / 14), 0.35 + 1.25 * i / 14) for i in range(15)] + [(0, 1.6)], "cream", seg=48)
    m.lathe([(0, 1.58)] + [(r(1.25 + 0.7 * i / 14) + 0.004, 1.6 + 0.7 * i / 14) for i in range(14)] + [(0, 2.3)], "terra", seg=48)
    for z in (0.5, 1.56): m.lathe([(0, z), (r(z - 0.35) + 0.014, z), (r(z - 0.29) + 0.014, z + 0.06), (0, z + 0.06)], "ochre", seg=48)
    m.lathe([(0, 0.36), (0.2, 0.37), (0.25, 0.2), (0.22, 0.2), (0.15, 0.3), (0, 0.3)], "dark", seg=36)
    fin = [(0.2, 0.75), (0.36, 0.8), (0.62, 0.42), (0.68, 0.0), (0.6, 0.0), (0.46, 0.26), (0.2, 0.36)]
    for k in range(4): m.slab(fin, 0.06, "terra", at(rz=45 + 90 * k), 0.018, (0.4, 0.5))
    for z, s in ((1.28, 1), (0.92, 0.7)):
        y = -r(z - 0.35)
        m.lathe([(0.1 * s, -0.04), (0.155 * s, -0.04), (0.155 * s, 0.03), (0.13 * s, 0.05), (0.1 * s, 0.03)], "ochre", at(0, y, z, rx=90), 36, True)
        m.lathe([(0, -0.03), (0.105 * s, -0.03), (0.105 * s, 0.012), (0.06 * s, 0.03), (0, 0.036)], "blue", at(0, y, z, rx=90), 28)


ALL = dict(umbrella=umbrella, telescope=telescope, lighthouse=lighthouse, mushroom=mushroom, hat=hat, lamp=lamp, bell=bell, guitar=guitar, apple=apple, rocket=rocket)

if __name__ == "__main__":
    args = sys.argv[sys.argv.index("--") + 1:]
    out, words = os.path.abspath(args[0]), args[1:] or list(ALL)
    os.makedirs(out, exist_ok=True)
    for o in list(bpy.data.objects): bpy.data.objects.remove(o)
    for w in words:
        m = Model(); ALL[w](m); ob = m.build(w)
        bpy.context.view_layer.update()
        for o in bpy.data.objects: o.select_set(o == ob)
        bpy.context.view_layer.objects.active = ob
        bpy.ops.export_scene.gltf(filepath=f"{out}/{w}.glb", export_format="GLB", use_selection=True, export_apply=True, export_texcoords=False)
        print("MODEL", w, "tris", sum(len(p.vertices) - 2 for p in ob.data.polygons), "size", [round(x, 2) for x in ob.dimensions], "KB", os.path.getsize(f"{out}/{w}.glb") // 1024)
    if os.environ.get("SAVE"): bpy.ops.wm.save_as_mainfile(filepath=os.environ["SAVE"])
