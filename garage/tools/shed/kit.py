"""A small modelling kit on top of Blender. Everything is in the shed's own metres: x towards the back wall, y up,
z towards the couch wall, the same as in the game, so nothing has to be turned round on the way in or out."""
import bpy, bmesh, math
from mathutils import Vector, Matrix, Quaternion, Euler

# the surface layers, in the order the game's texture stack has them (see tools/shed/surfaces.py)
LAYERS = 'flat steel cast paint plastic rubber cloth vinyl carpet wood concrete galv card rust block board'.split()
MATS, OBJS = {}, []

def rgb(h):
    h = h.lstrip('#'); c = [int(h[i:i + 2], 16) / 255 for i in (0, 2, 4)]
    return tuple(x / 12.92 if x <= 0.04045 else ((x + 0.055) / 1.055) ** 2.4 for x in c)

class M:
    """how a thing looks: colour, layer, metal, roughness, grime 0..1, size of one repeat in metres"""
    def __init__(s, col, layer='paint', metal=0.0, rough=0.5, grime=0.3, glow=0.0, tile=None, kind=''):
        s.col = rgb(col) if isinstance(col, str) else col; s.layer = layer; s.metal = metal; s.rough = rough; s.grime = grime; s.glow = glow; s.tile = tile; s.kind = kind
    def of(s, **k): m = M(s.col, s.layer, s.metal, s.rough, s.grime, s.glow, s.tile, s.kind); [setattr(m, a, rgb(b) if a == 'col' and isinstance(b, str) else b) for a, b in k.items()]; return m

def bl_mat(m):
    key = (tuple(round(c, 3) for c in m.col), round(m.metal, 1), round(m.glow, 2), m.kind)
    if key in MATS: return MATS[key]
    b = bpy.data.materials.new('m%d' % len(MATS)); b.use_nodes = True; n = b.node_tree.nodes; n.clear(); o = n.new('ShaderNodeOutputMaterial')
    if m.glow: e = n.new('ShaderNodeEmission'); e.inputs[0].default_value = (*m.col, 1); e.inputs[1].default_value = m.glow; b.node_tree.links.new(e.outputs[0], o.inputs[0])
    elif m.kind == 'glass': t = n.new('ShaderNodeBsdfTransparent'); t.inputs[0].default_value = (0.9, 0.93, 0.9, 1); b.node_tree.links.new(t.outputs[0], o.inputs[0])
    elif m.kind == 'skylight':
        x = n.new('ShaderNodeMixShader'); x.inputs[0].default_value = 0.35; d = n.new('ShaderNodeBsdfDiffuse'); t = n.new('ShaderNodeBsdfTranslucent'); d.inputs[0].default_value = t.inputs[0].default_value = (*m.col, 1)
        b.node_tree.links.new(t.outputs[0], x.inputs[1]); b.node_tree.links.new(d.outputs[0], x.inputs[2]); b.node_tree.links.new(x.outputs[0], o.inputs[0])
    else: d = n.new('ShaderNodeBsdfDiffuse'); c = m.col; d.inputs[0].default_value = (*(min(0.86, x) for x in c), 1); b.node_tree.links.new(d.outputs[0], o.inputs[0])
    MATS[key] = b; return b

def add(bm, name, m, at=(0, 0, 0), rot=None, bevel=0.0, seg=2, smooth=True, angle=35, uv=None, grp='props', lm=1.0, axis=None):
    """one mesh into the world. bevel rounds every sharp edge; the grain of the surface runs along the longest side"""
    if bevel:
        e = [x for x in bm.edges if len(x.link_faces) == 2 and x.calc_face_angle(0) > 0.5]
        if e: bmesh.ops.bevel(bm, geom=e, offset=bevel, segments=seg, profile=0.5, affect='EDGES', clamp_overlap=True, harden_normals=False)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    me = bpy.data.meshes.new(name); lay = bm.loops.layers.uv.new('tile') if 'tile' not in bm.loops.layers.uv else bm.loops.layers.uv['tile']
    if uv is None:
        P = [v.co for v in bm.verts]; ext = [max(p[i] for p in P) - min(p[i] for p in P) for i in range(3)]; L = axis if axis is not None else ext.index(max(ext))
        oth = [i for i in range(3) if i != L]
        for f in bm.faces:
            n = [abs(c) for c in f.normal]; k = n.index(max(n))
            for l in f.loops:
                c = l.vert.co
                if k == L: l[lay].uv = (c[oth[0]], c[oth[1]])
                else: l[lay].uv = (c[L], c[[i for i in oth if i != k][0]])
    elif callable(uv):
        for f in bm.faces:
            for l in f.loops: l[lay].uv = uv(l.vert.co, f.normal)
    bm.to_mesh(me); bm.free(); ob = bpy.data.objects.new(name, me); bpy.context.scene.collection.objects.link(ob); me.materials.append(bl_mat(m))
    R = Euler(rot, 'XYZ').to_matrix().to_4x4() if rot and not isinstance(rot, Matrix) else rot if rot else Matrix.Identity(4); ob.matrix_world = Matrix.Translation(Vector(at)) @ R
    if smooth: me.shade_smooth(); me.set_sharp_from_angle(angle=math.radians(angle)) if hasattr(me, 'set_sharp_from_angle') else None
    else: me.shade_flat()
    ob['grp'] = grp; ob['lm'] = lm; OBJS.append((ob, m)); return ob

def box(w, h, d, at, m, rot=None, bevel=0.004, seg=2, **k):
    bm = bmesh.new(); bmesh.ops.create_cube(bm, size=1); bmesh.ops.scale(bm, vec=(w, h, d), verts=bm.verts[:]); return add(bm, 'box', m, at, rot, min(bevel, min(w, h, d) * 0.42), seg, **k)

AX = {'x': Matrix.Rotation(-math.pi / 2, 4, 'Z'), 'y': Matrix.Identity(4), 'z': Matrix.Rotation(math.pi / 2, 4, 'X')}
def along(d):
    if isinstance(d, str): return AX[d]
    return Vector((0, 1, 0)).rotation_difference(Vector(d)).to_matrix().to_4x4()

def lathe(prof, at, m, dir='y', seg=32, arc=None, **k):
    """profile of [radius, height] pairs turned about an axis"""
    bm = bmesh.new(); rings = []; n = seg
    for r, y in prof:
        if r < 1e-5: rings.append([bm.verts.new((0, y, 0))] * n)
        else: rings.append([bm.verts.new((r * math.cos(i / n * 2 * math.pi), y, r * math.sin(i / n * 2 * math.pi))) for i in range(n)])
    for a, b in zip(rings, rings[1:]):
        for i in range(n):
            j = (i + 1) % n; q = []
            for v in (a[i], a[j], b[j], b[i]):
                if v not in q: q.append(v)
            if len(q) > 2:
                try: bm.faces.new(q)
                except ValueError: pass
    R = max(p[0] for p in prof); yy = [p[1] for p in prof]
    def uv(c, nn): a = math.atan2(c.z, c.x); return (a * R, c.y) if abs(nn.y) < 0.7 else (c.x, c.z)
    return add(bm, 'lathe', m, at, along(dir), uv=k.pop('uv', uv), **k)

def cyl(r, h, at, m, dir='y', seg=28, r2=None, rim=0.003, **k):
    r2 = r if r2 is None else r2; c = min(rim, r * 0.3, h * 0.3, r2 * 0.3 if r2 > 0 else 1)
    return lathe([(0, -h / 2), (r - c, -h / 2), (r, -h / 2 + c), (r2, h / 2 - c), (max(r2 - c, 0), h / 2), (0, h / 2)], at, m, dir, seg, **k)

def rod(a, b, r, m, seg=14, r2=None, **k):
    a, b = Vector(a), Vector(b); d = b - a; return cyl(r, d.length, (a + b) / 2, m, d, seg, r2, **k)

def torus(R, r, at, m, dir='y', seg=48, ring=16, **k):
    p = [(R + r * math.cos(i / ring * 2 * math.pi), r * math.sin(i / ring * 2 * math.pi)) for i in range(ring + 1)]; return lathe(p, at, m, dir, seg, angle=80, **k)

def spline(pts, n=12):
    P = [Vector(p) for p in pts]; out = []
    for i in range(len(P) - 1):
        a, b, c, d = P[max(i - 1, 0)], P[i], P[i + 1], P[min(i + 2, len(P) - 1)]
        for k in range(n): t = k / n; out.append(0.5 * ((2 * b) + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t ** 3))
    out.append(P[-1]); return out

def tube(pts, r, m, seg=10, n=10, straight=False, **k):
    P = [Vector(p) for p in pts] if straight else spline(pts, n); bm = bmesh.new(); rings = []; up = None; L = [0]
    for i, p in enumerate(P):
        t = (P[min(i + 1, len(P) - 1)] - P[max(i - 1, 0)]).normalized()
        if up is None: up = Vector((0, 1, 0)) if abs(t.y) < 0.9 else Vector((1, 0, 0))
        s = t.cross(up).normalized(); up = s.cross(t).normalized(); rings.append([bm.verts.new(p + s * (r * math.cos(a * 2 * math.pi / seg)) + up * (r * math.sin(a * 2 * math.pi / seg))) for a in range(seg)])
        if i: L.append(L[-1] + (P[i] - P[i - 1]).length)
    lay = bm.loops.layers.uv.new('tile')
    for i in range(len(rings) - 1):
        for a in range(seg):
            b = (a + 1) % seg; f = bm.faces.new((rings[i][a], rings[i][b], rings[i + 1][b], rings[i + 1][a]))
            for l, u in zip(f.loops, ((L[i], a), (L[i], a + 1), (L[i + 1], a + 1), (L[i + 1], a))): l[lay].uv = (u[0], u[1] * 2 * math.pi * r / seg)
    bm.faces.new(rings[0][::-1]); bm.faces.new(rings[-1]); return add(bm, 'tube', m, uv=False, angle=60, **k)

def plate(pts, t, at, m, rot=None, bevel=0.0, holes=(), **k):
    """a flat outline in x and y, t thick along z"""
    bm = bmesh.new(); f = bm.faces.new([bm.verts.new((p[0], p[1], -t / 2)) for p in pts]); r = bmesh.ops.extrude_face_region(bm, geom=[f]); bmesh.ops.translate(bm, vec=(0, 0, t), verts=[v for v in r['geom'] if isinstance(v, bmesh.types.BMVert)]); return add(bm, 'plate', m, at, rot, bevel, **k)

def cushion(w, h, d, at, m, rot=None, puff=0.35, r=0.05, **k):
    """upholstery: a rounded box that swells in the middle"""
    bm = bmesh.new(); bmesh.ops.create_cube(bm, size=1); bmesh.ops.subdivide_edges(bm, edges=bm.edges[:], cuts=9, use_grid_fill=True)
    for v in bm.verts:
        c = v.co; q = [c.x * 2, c.y * 2, c.z * 2]; dim = (w / 2, h / 2, d / 2); p = Vector(); ins = [max(x - r, 1e-4) for x in dim]; core = [max(-ins[i], min(ins[i], q[i] * dim[i])) for i in range(3)]; dv = Vector([q[i] * dim[i] - core[i] for i in range(3)]); p = Vector(core) + (dv.normalized() * r if dv.length > 1e-6 else dv)
        s = [1 - min(1, abs(q[i])) ** 2.2 for i in range(3)]; p.y += math.copysign(h * puff * 0.5 * s[0] * s[2], q[1]) * abs(q[1]); p.x += w * 0.02 * puff * q[0] * s[1]; v.co = p
    return add(bm, 'cushion', m, at, rot, angle=80, **k)
