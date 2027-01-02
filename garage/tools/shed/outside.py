"""python outside.py OUT.jpg [WIDTH SAMPLES] : what you see through the roller door and the window. One picture all the way
round, taken from the middle of the shed. The land is the simulator's own (terrain.txt and land.txt): the shed stands on the
slope at Rose Bay and the door looks over the Derwent to kunanyi. Houses, trees and the yard are made up."""
import sys, os, math, base64, zlib, numpy as np; HERE = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, HERE)
import bpy, bmesh
from mathutils import Vector, Matrix
bpy.ops.wm.read_factory_settings(use_empty=True)
import light
EXR = os.path.join(__import__('tempfile').gettempdir(), 'outside.exr'); OUT = sys.argv[1]; WIDE = int(sys.argv[2]) if len(sys.argv) > 2 else 2048; N = int(sys.argv[3]) if len(sys.argv) > 3 else 16
SKY, TURN = os.environ.get('SKY', '/tmp/gfx/pm/xcom.mavrodiev.asset-library/package/HDRIs/kloofendal_48d_partly_cloudy_puresky_2k.hdr'), float(os.environ.get('TURN', 0))
LOW, HIGH, TOP = -22.0, 34.0, 5.2                       # the strip that is kept, in degrees, and the brightest white (js/30_shed.js knows these)
EYE = (0.0, 1.6, 0.0); rng = np.random.default_rng(4); R = os.path.join(HERE, '..', '..', '..') + '/'
un = lambda f: zlib.decompress(base64.b64decode(open(R + f).read())); DEM = np.frombuffer(un('terrain.txt'), '<u2').reshape(1537, 1537) / 4 - 500; LAND = np.frombuffer(un('land.txt'), 'u1').reshape(3073, 3073)
AT = np.array([3800.0, -1400.0]); TO = np.array([-7560.0, 1480.0]) - AT; ANG = math.atan2(TO[1], TO[0]) - math.pi       # the door looks at the top of the mountain
def world(x, z): c, s = math.cos(ANG), math.sin(ANG); return AT[0] + x * c - z * s, AT[1] + x * s + z * c
def pick(a, x, z, cell):
    fx = np.clip((x + 30720) / cell, 0, a.shape[1] - 1.01); fz = np.clip((z + 30720) / cell, 0, a.shape[0] - 1.01); i, j = fx.astype(int), fz.astype(int); u, v = fx - i, fz - j; return (a[j, i] * (1 - u) + a[j, i + 1] * u) * (1 - v) + (a[j + 1, i] * (1 - u) + a[j + 1, i + 1] * u) * v
H0 = float(pick(DEM, *map(np.array, AT), 40))
ease = lambda t: (lambda q: q * q * (3 - 2 * q))(np.clip(t, 0, 1))
def ground(x, z):
    """level round the shed, then down to the street and the river"""
    x, z = np.asarray(x, 'f8'), np.asarray(z, 'f8'); d = np.hypot(x, z); far = pick(DEM, *world(x, z), 40) - H0
    near = -4.2 * ease((-x - 18.5) / 11) - 15 * ease((-x - 30) / 42) + 2.5 * ease((x - 10) / 30); wet = pick((LAND >> 4) * 1.0, *world(x, z), 20); far = far + np.clip(wet * 2 - .4, 0, 1) * (-9 - H0 - far); far = (far + H0) * (1 + .38 * ease((d - 5500) / 5000)) - H0; return near + (far - near) * ease((d - 60) / 160)        # the mountain stands a third taller than it is, the way it does when you remember it
trees = lambda x, z: pick((LAND & 15) / 15.0, *world(np.asarray(x, 'f8'), np.asarray(z, 'f8')), 20)
lin = lambda h: tuple((lambda x: x / 12.92 if x <= 0.04045 else ((x + 0.055) / 1.055) ** 2.4)(int(h[i:i + 2], 16) / 255) for i in (1, 3, 5))

# ---------- materials: a colour (from the corners if there is one), a little noise, and the air in front of it
SUN = (light.SUN_FROM).normalized()
def mat(name, col=None, rough=None, noise=0.25, size=3.0, leaf=False, gloss=0.0):
    m = bpy.data.materials.new(name); m.use_nodes = True; n, l = m.node_tree.nodes, m.node_tree.links; n.clear(); new = n.new; o = new('ShaderNodeOutputMaterial')
    if col is None: c = new('ShaderNodeVertexColor'); c.layer_name = 'Col'; src = c.outputs[0]
    else: c = new('ShaderNodeRGB'); c.outputs[0].default_value = (*lin(col), 1); src = c.outputs[0]
    g, q, k = new('ShaderNodeNewGeometry'), new('ShaderNodeTexNoise'), new('ShaderNodeMapRange'); q.inputs['Scale'].default_value = size; q.inputs['Detail'].default_value = 5; l.new(g.outputs['Position'], q.inputs['Vector']); l.new(q.outputs[0], k.inputs[0]); k.inputs[1].default_value, k.inputs[2].default_value, k.inputs[3].default_value, k.inputs[4].default_value = 0.3, 0.7, 1 - noise, 1 + noise
    v = new('ShaderNodeVectorMath'); v.operation = 'SCALE'; l.new(src, v.inputs[0]); l.new(k.outputs[0], v.inputs['Scale']); d = new('ShaderNodeBsdfDiffuse'); l.new(v.outputs[0], d.inputs[0]); s = d.outputs[0]
    if leaf: t = new('ShaderNodeBsdfTranslucent'); l.new(v.outputs[0], t.inputs[0]); x = new('ShaderNodeMixShader'); x.inputs[0].default_value = 0.45; l.new(s, x.inputs[1]); l.new(t.outputs[0], x.inputs[2]); s = x.outputs[0]
    if gloss: t = new('ShaderNodeBsdfGlossy'); t.inputs['Roughness'].default_value = rough; x = new('ShaderNodeMixShader'); x.inputs[0].default_value = gloss; l.new(s, x.inputs[1]); l.new(t.outputs[0], x.inputs[2]); s = x.outputs[0]
    # the air: more of it the farther away, warm and bright toward the sun
    cam, lp, f = new('ShaderNodeVectorMath'), new('ShaderNodeLightPath'), new('ShaderNodeMath'); cam.operation = 'LENGTH'; l.new(g.outputs['Position'], cam.inputs[0]); f.operation = 'DIVIDE'; l.new(cam.outputs['Value'], f.inputs[0]); f.inputs[1].default_value = -15000.0; e = new('ShaderNodeMath'); e.operation = 'EXPONENT'; l.new(f.outputs[0], e.inputs[0]); i = new('ShaderNodeMath'); i.operation = 'SUBTRACT'; i.inputs[0].default_value = 1; l.new(e.outputs[0], i.inputs[1]); b = new('ShaderNodeMath'); b.operation = 'MULTIPLY'; l.new(i.outputs[0], b.inputs[0]); l.new(lp.outputs['Is Camera Ray'], b.inputs[1])
    dp = new('ShaderNodeVectorMath'); dp.operation = 'DOT_PRODUCT'; l.new(g.outputs['Incoming'], dp.inputs[0]); dp.inputs[1].default_value = -SUN; mr = new('ShaderNodeMapRange'); l.new(dp.outputs['Value'], mr.inputs[0]); mr.inputs[1].default_value, mr.inputs[2].default_value = 0.2, 1.0; mx = new('ShaderNodeMix'); mx.data_type = 'RGBA'; l.new(mr.outputs[0], mx.inputs[0]); mx.inputs[6].default_value, mx.inputs[7].default_value = (0.40, 0.50, 0.70, 1), (0.92, 0.76, 0.66, 1)
    em = new('ShaderNodeEmission'); l.new(mx.outputs[2], em.inputs[0]); x = new('ShaderNodeMixShader'); l.new(b.outputs[0], x.inputs[0]); l.new(s, x.inputs[1]); l.new(em.outputs[0], x.inputs[2]); l.new(x.outputs[0], o.inputs[0]); return m
def mesh(name, P, F, m, C=None, at=None, smooth=False):
    """points, faces of equal length, material, a colour for each point"""
    P, F = np.asarray(P, 'f4').reshape(-1, 3), np.asarray(F, 'i4'); k = F.shape[1]; me = bpy.data.meshes.new(name); me.vertices.add(len(P)); me.vertices.foreach_set('co', P.ravel()); me.loops.add(F.size); me.loops.foreach_set('vertex_index', F.ravel()); me.polygons.add(len(F)); me.polygons.foreach_set('loop_start', np.arange(0, F.size, k, dtype='i4')); me.update()
    if C is not None: a = me.color_attributes.new('Col', 'FLOAT_COLOR', 'POINT'); a.data.foreach_set('color', np.concatenate([np.asarray(C, 'f4').reshape(-1, 3), np.ones((len(P), 1), 'f4')], 1).ravel())
    if smooth: me.shade_smooth()
    me.materials.append(m); return put(me, at)
def put(me, at=None): o = bpy.data.objects.new(me.name, me); bpy.context.scene.collection.objects.link(o); o.matrix_world = at or Matrix.Identity(4); return o
place = lambda x, y, z, turn=0, s=1, t=None: Matrix.Translation((x, y, z)) @ Matrix.Rotation(turn, 4, 'Y') @ Matrix.Diagonal((s, s if t is None else t, s, 1))
class Lot:
    """boxes and other flat-sided things, gathered into one mesh"""
    def __init__(s): s.P, s.F, s.C = [], [], []
    def quad(s, a, b, c, d, col): i = len(s.P); s.P += [a, b, c, d]; s.C += [col] * 4; s.F.append((i, i + 1, i + 2, i + 3)); return s
    def box(s, x0, y0, z0, x1, y1, z1, col):
        v = [(x, y, z) for x in (x0, x1) for y in (y0, y1) for z in (z0, z1)]
        for q in ((0, 1, 3, 2), (4, 6, 7, 5), (0, 4, 5, 1), (2, 3, 7, 6), (0, 2, 6, 4), (1, 5, 7, 3)): s.quad(*(v[i] for i in q), col)
        return s
    def rod(s, a, b, r, col, n=7):
        a, b = Vector(a), Vector(b); d = (b - a).normalized(); u = d.orthogonal().normalized(); w = d.cross(u); c = [(math.cos(i * math.tau / n) * u + math.sin(i * math.tau / n) * w) * r for i in range(n)]
        for i in range(n): j = (i + 1) % n; s.quad(a + c[i], a + c[j], b + c[j], b + c[i], col)
        return s
    def out(s, name, m, at=None): return mesh(name, s.P, s.F, m, s.C, at)

WOOD, FLAT, LEAF, GRASS, WET = mat('wood', noise=.35, size=9), mat('flat', noise=.12, size=2), mat('leaf', leaf=True, noise=.3, size=1.2), mat('grass', leaf=True, noise=.5, size=.35), mat('water', '#2b4450', rough=.16, noise=.1, size=.01, gloss=.55)

# ---------- the land, in rings that get coarser
def ring(r0, r1, nr, na):
    r = r0 * (r1 / r0) ** np.linspace(0, 1, nr); a = np.linspace(0, math.tau, na, endpoint=False); X, Z = np.outer(r, np.cos(a)), np.outer(r, np.sin(a)); Y = ground(X, Z); T = trees(X, Z); n = rng.random(X.shape) - .5; big = np.sin(X * .021 + 3 * np.sin(Z * .013)) * np.sin(Z * .027 + 2 * np.sin(X * .011)); high = np.clip((Y + H0 - 700) / 350, 0, 1); T = np.clip(T * 1.25 + big * .12 + n * .25, 0, 1)
    Y = Y + np.where(X * X + Z * Z > 160000, T * 14 * (rng.random(X.shape) * .7 + .5), 0) * (1 - high * .7); bush, dry, rock = np.array((.040, .052, .026)), np.array((.30, .25, .115)), np.array((.17, .15, .14)); C = dry * (1 - T[..., None]) + bush * T[..., None]; C = C * (1 - high[..., None] * .75) + rock * high[..., None] * .75; C *= (1 + n * .5)[..., None]
    i, j = np.meshgrid(np.arange(nr - 1), np.arange(na), indexing='ij'); k = (j + 1) % na; F = np.stack([i * na + j, i * na + k, (i + 1) * na + k, (i + 1) * na + j], -1).reshape(-1, 4); mesh('land', np.stack([X, Y, Z], -1), F, GRASS if r1 < 100 else FLAT, C, smooth=True)
ring(3.0, 60, 90, 360); ring(60, 1500, 260, 720); ring(1500, 17500, 420, 1800)
mesh('river', [(-2e4, -H0 + .5, -2e4), (-2e4, -H0 + .5, 2e4), (2e4, -H0 + .5, 2e4), (2e4, -H0 + .5, -2e4)], [(0, 1, 2, 3)], WET)

# ---------- trees
def gum(seed, tall=9.0, leaves=26000, size=.10):
    r = np.random.default_rng(seed); L = Lot(); tips = []
    def grow(p, d, l, w, k):
        for _ in range(4): q = p + d * l / 4; L.rod(p, q, w, (.30, .25, .20) if k else (.36, .31, .25), 6); p = q; d = (d + Vector(r.normal(0, .13, 3)) + Vector((0, .05, 0))).normalized(); w *= .88
        if k > 1: tips.append((p, l * .7))
        if k < 4: [grow(p, (d * .75 + Vector(r.normal(0, .55, 3)) + Vector((0, .22, 0))).normalized(), l * r.uniform(.55, .8), w * .68, k + 1) for _ in range(2 if k else 4)]
    grow(Vector((0, -.2, 0)), Vector((.05, 1, .03)).normalized(), tall * .34, tall * .022, 0); wood = L
    T = np.array([t[0][:] for t in tips]); S_ = np.array([t[1] for t in tips]); i = r.integers(0, len(T), leaves); c = T[i] + r.normal(0, 1, (leaves, 3)) * (S_[i] * .42)[:, None] * np.array([1, .62, 1]); d = r.normal(0, .55, (leaves, 3)); d[:, 1] -= .8; d /= np.linalg.norm(d, axis=1)[:, None]; u = np.cross(d, r.normal(0, 1, (leaves, 3))); u /= np.linalg.norm(u, axis=1)[:, None]; l = size * r.uniform(.7, 1.5, leaves)[:, None]
    P = np.stack([c - d * l * .2, c + d * l * .5 + u * l * .17, c + d * l * 1.3, c + d * l * .5 - u * l * .17], 1); k = r.uniform(.6, 1.3, leaves)[:, None, None]; C = np.broadcast_to(np.array((.105, .125, .055)) * k + np.array((.05, .01, 0)) * (r.random(leaves) < .12)[:, None, None], P.shape); return wood, P.reshape(-1, 3), C.reshape(-1, 3)
def tree(seed, **k):
    w, P, C = gum(seed, **k); a, b = w.out('trunk%d' % seed, WOOD), mesh('leaves%d' % seed, P, np.arange(len(P)).reshape(-1, 4), LEAF, C); A, B = a.data, b.data; [bpy.data.objects.remove(o) for o in (a, b)]; return lambda m: (put(A, m), put(B, m))
big, two, bush = tree(1, tall=11, leaves=110000, size=.15), tree(5, tall=8, leaves=70000, size=.14), tree(9, tall=3.2, leaves=36000, size=.11); gy = lambda x, z: float(ground(x, z))
for t, x, z, a, s in ((big, -19, -15.5, 1, 1.0), (two, -24, 15, 2, 1.05), (two, -46, -3.5, 4, .9), (big, -58, 20, 3, .9), (big, -66, -24, 5, 1.1), (two, -40, 27, 0, 1), (bush, -18.6, 6.0, 1, .8), (bush, -18.4, -6.6, 3, .7), (bush, -18.2, 10.5, 5, 1.0), (bush, -43, 6, 2, 1.2), (big, 15, -6, 2, .9), (two, 13, 3.0, 4, .9), (bush, 9.2, -3.2, 2, .75), (bush, 9.4, .4, 0, .6), (two, 2, -19, 1, 1), (big, 3, 20, 2, 1), (two, -9, 19, 3, .9), (two, -8, -20, 2, .9)): t(place(x, gy(x, z) - .05, z, a, s))
i = 0
while i < 420:
    a, d = rng.uniform(0, math.tau), 75 * (700 / 75) ** rng.random(); x, z = d * math.cos(a), d * math.sin(a)
    if gy(x, z) + H0 < 2: continue
    i += 1; (big, two, two, bush)[i % 4](place(x, gy(x, z) - .1, z, a * 7, rng.uniform(.6, 1.05)))

# ---------- houses
WALL = [lin(c) for c in ('#e9e0cb', '#d9c79c', '#c9d2c4', '#e6d9b0', '#b9826a', '#a4553a', '#ded6c6', '#9fb3ae')]; ROOF = [lin(c) for c in ('#80483a', '#6e4c3e', '#767672', '#56695b', '#8f5240', '#92938e', '#5c4438')]; DARK, WHITE, BRICK = (.03, .035, .04), lin('#efe9db'), lin('#8a4732')
def house(w, d, h, wall, roof, fine, r):
    """weatherboards, a hipped iron roof, sash windows, a brick chimney"""
    L = Lot(); b = .55; e, t = .45, h + b + min(w, d) * .30
    if fine:
        for k in range(int(h / .16)): y = b + k * .16; L.box(-w / 2 - .012, y, -d / 2 - .012, w / 2 + .012, y + .15, d / 2 + .012, [c * (1 - .1 * (k % 2)) for c in wall]); 
        L.box(-w / 2 - .03, -3, -d / 2 - .03, w / 2 + .03, b, d / 2 + .03, [c * .55 for c in BRICK])
    else: L.box(-w / 2, -3, -d / 2, w / 2, b + h, d / 2, wall)
    R0, y = min(w, d) / 2, b + h; X0, X1, Z0, Z1 = -w / 2 - e, w / 2 + e, -d / 2 - e, d / 2 + e; rx, rz = max(w / 2 - R0, .01), max(d / 2 - R0, .01); q = [(-rx, t, -rz), (rx, t, -rz), (rx, t, rz), (-rx, t, rz)]; c = [(X0, y - .1, Z0), (X1, y - .1, Z0), (X1, y - .1, Z1), (X0, y - .1, Z1)]
    for i in range(4):
        j = (i + 1) % 4; n = 40 if fine else 1
        for k in range(n):
            f = lambda p, q, u: tuple(p[v] + (q[v] - p[v]) * u for v in range(3)); s = 1 if k % 2 or n == 1 else .72; L.quad(f(c[i], c[j], k / n), f(c[i], c[j], (k + 1) / n), f(q[i], q[j], (k + 1) / n), f(q[i], q[j], k / n), [v * s for v in roof])
    L.box(X0, y - .22, Z0, X1, y - .1, Z1, WHITE); L.box(rx * .5 - .35, y, -.3, rx * .5 + .35, t + .9, .3, BRICK)
    for s in (-1, 1):
        for k in range(3 if fine else 2):
            m = 3 if fine else 2; z = (k + .5) / m * d - d / 2; x = (k + .5) / m * w - w / 2
            if fine: L.box(s * (w / 2 + .05), b + .85, z - .68, s * (w / 2 + .02), b + 2.25, z + .68, WHITE); L.box(s * (w / 2 + .05), b + .85, x * 0 + z - .60, s * (w / 2 + .06), b + 2.17, z - .03, DARK); L.box(s * (w / 2 + .05), b + .93, z + .03, s * (w / 2 + .06), b + 2.17, z + .60, DARK); L.box(x - .68, b + .85, s * (d / 2 + .05), x + .68, b + 2.25, s * (d / 2 + .02), WHITE); L.box(x - .6, b + .93, s * (d / 2 + .05), x + .6, b + 2.17, s * (d / 2 + .06), DARK)
            else: L.box(s * (w / 2 + .03), b + .9, z - .7, s * w / 2, b + 2.2, z + .7, DARK); L.box(x - .7, b + .9, s * (d / 2 + .03), x + .7, b + 2.2, s * d / 2, DARK)
    return L
for x, z, w, d, a, c, k in ((-38, -11, 9, 12, .02, 1, 0), (-39, 9.5, 9, 13, -.03, 7, 2), (-37, 31, 9, 11, .05, 5, 5), (-38, -32, 10, 12, 0, 0, 3), (24, -9, 10, 13, .1, 3, 4), (24, 12, 9, 12, 0, 0, 2), (0, 32, 13, 9, 0, 6, 0), (-2, -33, 12, 9, 0, 2, 5)): house(w, d, 2.8, WALL[c], ROOF[k], True, rng).out('house', FLAT, place(x, gy(x, z) + .1, z, a))
far = []
for k in range(14): o = house(rng.uniform(8, 11), rng.uniform(9, 15), 2.8 + (k % 5 == 0) * 2.6, WALL[k % 8], ROOF[(k * 3) % 7], False, rng); far.append((np.array(o.P, 'f4'), np.array(o.F, 'i4'), np.array(o.C, 'f4')))
n = 60000; a, d = rng.uniform(0, math.tau, n), 62 * (9000 / 62) ** rng.random(n) ** .62; x, z = d * np.cos(a), d * np.sin(a); y = ground(x, z); wet = y + H0; ok = (wet > 2.5) & (wet < 250) & (trees(x, z) < .6); x, z, y, a, d = x[ok], z[ok], y[ok], np.round(a[ok] * 3) * .4, d[ok]; print('houses', len(x))
for k in range(14):
    P, F, C = far[k]; i = np.arange(k, len(x), 14); c, s_ = np.cos(a[i])[:, None], np.sin(a[i])[:, None]; g = np.where(d[i] > 1500, 1.25, 1)[:, None]; Q = np.stack([(P[None, :, 0] * c + P[None, :, 2] * s_) * g + x[i][:, None], P[None, :, 1] * g + y[i][:, None], (-P[None, :, 0] * s_ + P[None, :, 2] * c) * g + z[i][:, None]], -1)
    mesh('far', Q, (F[None] + (np.arange(len(i)) * len(P))[:, None, None]).reshape(-1, 4), FLAT, np.broadcast_to(C * 1.0, Q.shape))
# the city across the water: a few taller blocks by the cove
L = Lot(); c, s = math.cos(-ANG), math.sin(-ANG)
for k in range(70): e, n = rng.normal(0, 230), rng.normal(0, 260); w = (-100 + e - AT[0], n - AT[1]); x, z = w[0] * c - w[1] * s, w[0] * s + w[1] * c; y = gy(x, z); h = max(8, rng.gamma(2.2, 11)); q = rng.uniform(8, 18, 2); L.box(x - q[0], y - 5, z - q[1], x + q[0], y + h, z + q[1], [v * .8 for v in WALL[k % 8]])
L.out('city', FLAT)

# ---------- the yard
L, D = Lot(), Lot(); con = lin('#b9ab92')
for z in (-.78, .78): [D.box(-4.35 - 1.52 * k - 1.5, -.3, z - .33, -4.35 - 1.52 * k, .012 + .006 * (k % 3) + (gy(-4.35 - 1.52 * k - .75, z)), z + .33, [v * (1 - .09 * (k * 7 % 4)) for v in con]) for k in range(10)]
D.box(-4.9, -.3, -1.9, -4.28, .006, 1.9, [v * .9 for v in con]); D.out('drive', WOOD)
def fence(a, b, h=1.75, col=(.30, .25, .20)):
    a, b = np.array(a, 'f8'), np.array(b, 'f8'); l = np.linalg.norm(b - a); u = (b - a) / l; n = np.array([-u[1], u[0]]); c = int(l / .108)
    for i in range(c): p = a + u * (i + .5) * .108; q = p + u * .048; p = p - u * .048; y = gy(*p); k = h + rng.normal(0, .018); t = rng.uniform(.7, 1.2); w = [v * t for v in col]; L.quad((p[0], y - .3, p[1]), (q[0], y - .3, q[1]), (q[0], y + k, q[1]), (p[0], y + k, p[1]), w)
    for y in (h * .23, h * .77):
        for i in range(int(l / 2)): p, q = a + u * i * 2, a + u * (i + 1) * 2; L.rod((*(p + n * .03), 0)[:1] + (gy(*p) + y, (p + n * .03)[1]), (q + n * .03)[:1].tolist() + [gy(*q) + y, (q + n * .03)[1]], .03, col, 4)
fence((-18, -19), (-18, -2.0), .80, (.62, .58, .48)); fence((-18, 2.0), (-18, 19), .80, (.62, .58, .48)); fence((-18, 19), (9, 19)); fence((-18, -19), (9, -19)); fence((8, -19), (8, 19))
for z in (-1.95, 1.95): L.rod((-18, -2, z), (-18, 1.02, z), .075, (.60, .56, .46), 8)
L.out('fence', WOOD)
# street, kerbs, a pole with its wires
L = Lot(); road = (.075, .072, .070)
for k in range(-20, 20): z0, z1 = k * 4, k * 4 + 4; L.quad((-31, gy(-28, z0) + .15, z0), (-31, gy(-28, z1) + .15, z1), (-24.6, gy(-26, z1) + .15, z1), (-24.6, gy(-26, z0) + .15, z0), road); [L.box(x - .15, min(gy(-26, z0), gy(x, z0)) - 2.5, z0, x + .15, gy(-26, z0) + .27, z1, con) for x in (-31, -24.6)]
for z in (-27, 7.5, 42): y = gy(-23.6, z); L.rod((-23.6, y - 1, z), (-23.6, y + 9.4, z), .13, (.22, .18, .14), 10); [L.box(-24.7, y + v, z - .05, -22.5, y + v + .11, z + .05, (.2, .17, .13)) for v in (8.9, 7.7)]
for z0, z1 in ((-27, 7.5), (7.5, 42)):
    for x, v in ((-24.6, 9.1), (-23.9, 9.1), (-23.2, 9.1), (-22.6, 9.1), (-24.4, 7.9), (-22.8, 7.9)):
        p = [(x, gy(-23.6, z0) * (1 - t) + gy(-23.6, z1) * t + v - 1.1 * 4 * t * (1 - t), z0 + (z1 - z0) * t) for t in np.linspace(0, 1, 15)]; [L.rod(a, b, .012, (.02, .02, .02), 4) for a, b in zip(p, p[1:])]
# the clothes hoist, with the week's washing on it
hx, hz, hy = -15.6, 6.2, 0.0; GAL = (.42, .43, .42); L.rod((hx, -.1, hz), (hx, 2.35, hz), .028, GAL, 10); arm = [(hx + 2.0 * math.cos(.35 + k * math.pi / 2), 2.18, hz + 2.0 * math.sin(.35 + k * math.pi / 2)) for k in range(4)]
for q in arm: L.rod((hx, 1.85, hz), q, .015, GAL, 6); L.rod((hx, 2.33, hz), q, .006, GAL, 4)
wash = []
for t in (1, .78, .56, .34):
    p = [(hx + (q[0] - hx) * t, 2.12 + .06 * t, hz + (q[2] - hz) * t) for q in arm]; [L.rod(p[i], p[(i + 1) % 4], .003, GAL, 4) for i in range(4)]; wash.append(p)
L.out('street', FLAT); L = Lot()
def cloth(a, b, h, col, w=7):
    a, b = Vector(a), Vector(b); n = (b - a).cross(Vector((0, 1, 0))).normalized()
    for i in range(w):
        for j in range(6): f = lambda i, j: a + (b - a) * (i / w) - Vector((0, h * j / 6, 0)) + n * (.05 * math.sin(i * 1.9 + j * .5) * j / 6 + .10 * (j / 6) ** 2); L.quad(f(i, j), f(i + 1, j), f(i + 1, j + 1), f(i, j + 1), col)
g = lambda p, i, u: tuple(Vector(p[i]) + (Vector(p[(i + 1) % 4]) - Vector(p[i])) * u)
for r, i, u, v, h, c in ((0, 1, .05, .60, 1.35, '#f3ead6'), (0, 1, .66, .92, .75, '#d9611e'), (0, 2, .1, .42, .8, '#7a8f3a'), (0, 2, .5, .9, 1.3, '#f0dfa8'), (1, 1, .1, .35, .7, '#8a4a22'), (1, 1, .5, .8, .6, '#e9e4d8'), (1, 2, .2, .7, 1.2, '#c9dfe0'), (0, 0, .2, .5, .7, '#f2b632'), (2, 1, .2, .7, .55, '#b5361c')): cloth(g(wash[r], i, u), g(wash[r], i, v), h, lin(c))
L.out('washing', LEAF).data.shade_smooth()
# (everything that stands up stays near the fence: the game throws this picture on to flat ground and a wall at the fence, and
# what stood nearer would be smeared along the grass)
# a rusty tank on its stand, a stack of tyres, drums, a wheelbarrow's worth of bricks
L = Lot()
for k in range(24): a, b = k * math.tau / 24, (k + 1) * math.tau / 24; t = .75 + .25 * (k % 2); [L.quad((-15.6 + .9 * math.cos(a), y, -8.6 + .9 * math.sin(a)), (-15.6 + .9 * math.cos(b), y, -8.6 + .9 * math.sin(b)), (-15.6 + .9 * math.cos(b), y + .17, -8.6 + .9 * math.sin(b)), (-15.6 + .9 * math.cos(a), y + .17, -8.6 + .9 * math.sin(a)), (.30 * t * s, .23 * t * s, .17 * t * s)) for y, s in zip(np.arange(.6, 2.6, .17), (1, .7) * 6)]
L.box(-16.6, 0, -9.6, -14.6, .6, -7.6, (.16, .12, .09)); L.quad((-16.5, 2.6, -9.5), (-14.7, 2.6, -9.5), (-14.7, 2.6, -7.7), (-16.5, 2.6, -7.7), (.25, .2, .16))
for i, (x, z, c) in enumerate(((-16.9, -5.2, '#2f6f78'), (-17.1, -5.95, '#a5401c'))): [L.rod((x, .0, z), (x, .88, z), .29, lin(c), 20), L.rod((x, .28, z), (x, .31, z), .305, lin(c), 20), L.rod((x, .58, z), (x, .61, z), .305, lin(c), 20), L.rod((x, .87, z), (x, .88, z), .001 if 0 else .28, lin(c), 20)]
L.out('junk', WOOD)
for j, (x, z, n_) in enumerate(((-16.8, -4.3, 4), (-17.1, -3.65, 2))):
    for k in range(n_): bpy.ops.mesh.primitive_torus_add(major_radius=.235, minor_radius=.085, major_segments=36, minor_segments=12, location=(x + .02 * k, .09 + .165 * k, z), rotation=(math.pi / 2, 0, 0)); bpy.context.object.data.materials.append(TY) if 'TY' in globals() else (globals().__setitem__('TY', mat('tyre', '#1b1a19', noise=.3)), bpy.context.object.data.materials.append(TY))

# ---------- grass: every blade
def blades(n, x0, x1, z0, z1, h, keep=lambda x, z: np.ones(len(x), bool)):
    x, z = rng.uniform(x0, x1, n), rng.uniform(z0, z1, n); k = keep(x, z) & (rng.random(n) < .35 + .65 * (np.sin(x * .9 + 2 * np.sin(z * .6)) * .5 + .5)); x, z = x[k], z[k]; n = len(x); y = ground(x, z); a = rng.uniform(0, math.tau, n); l = h * rng.uniform(.45, 1.5, n); w = .004 + l * .035; b = rng.normal(0, .38, (n, 2)) * l[:, None]
    P = np.stack([np.stack([x - np.cos(a) * w, y - .01, z - np.sin(a) * w], 1), np.stack([x + np.cos(a) * w, y - .01, z + np.sin(a) * w], 1), np.stack([x + b[:, 0], y + l, z + b[:, 1]], 1)], 1); dry = np.clip(rng.random(n) * .8 + .3 * np.sin(x * .7) * np.sin(z * .8) + .25, 0, 1)[:, None]; C = np.array((.12, .15, .035)) * (1 - dry) + np.array((.42, .33, .13)) * dry; mesh('grass', P.reshape(-1, 3), np.arange(3 * n).reshape(-1, 3), GRASS, np.repeat(C * rng.uniform(.7, 1.2, (n, 1)), 3, 0))
off = lambda x, z: (np.abs(np.abs(z) - .78) > .34) & ~((x > -4.9) & (np.abs(z) < 1.9))
blades(700000, -18, -4.4, -10, 10, .060, off); blades(70000, -18, -4.4, -2, 2, .11, lambda x, z: (np.abs(np.abs(z) - .78) > .34) & (np.abs(np.abs(z) - .78) < .44) & (x < -4.9)); blades(90000, -18.3, -17.5, -19, 19, .22, lambda x, z: np.abs(z) > 2); blades(60000, -24, -18, -14, 14, .10); blades(80000, 4.6, 8, -8, 8, .16); blades(30000, -17.5, -13.6, -10.4, -6.8, .25)

# ---------- take it
light.setup(); S = bpy.context.scene; S.render.film_transparent = True; S.cycles.samples = N; S.cycles.use_denoising = True; S.cycles.max_bounces = 4; S.cycles.diffuse_bounces = 2; S.cycles.transparent_max_bounces = 8
bpy.ops.mesh.primitive_cube_add(size=1, location=(0, 1.6, 0)); o = bpy.context.object; o.scale = (8.6, 3.4, 7); o.visible_camera = False                 # the shed throws a shadow
c = bpy.data.cameras.new('c'); c.type = 'PANO'; c.panorama_type = 'EQUIRECTANGULAR' if hasattr(c, 'panorama_type') else None; c.latitude_min, c.latitude_max = math.radians(LOW), math.radians(HIGH); c.longitude_min, c.longitude_max = -math.pi, math.pi; c.clip_end = 1e5
o = bpy.data.objects.new('c', c); S.collection.objects.link(o); o.matrix_world = Matrix.Translation(EYE) @ Matrix(((0, 0, 1), (0, 1, 0), (-1, 0, 0))).to_4x4(); S.camera = o       # looks along -x: the left edge of the picture is behind us
S.render.resolution_x, S.render.resolution_y = WIDE, round(WIDE * (HIGH - LOW) / 360); S.render.image_settings.file_format = 'OPEN_EXR'; S.render.filepath = EXR; 
if 'CROP' in os.environ: S.render.use_border = S.render.use_crop_to_border = True; S.render.border_min_x, S.render.border_max_x, S.render.border_min_y, S.render.border_max_y = map(float, os.environ['CROP'].split(','))        # a look at one part of it, without the sky
bpy.ops.render.render(write_still=True)
def pixels(f): im = bpy.data.images.load(f); w, h = im.size; a = np.empty(w * h * 4, 'f4'); im.pixels.foreach_get(a); return a.reshape(h, w, 4)[::-1]
a = pixels(EXR); h, w = a.shape[:2]
if 'PATCH' in os.environ:          # a full picture from before, with only this part of it made again
    f = pixels(os.environ['PATCH']).copy(); H_, W_ = f.shape[:2]; x0, x1, y0, y1 = map(float, os.environ['CROP'].split(',')); j, i = H_ - round(y1 * H_), round(x0 * W_); f[j:j + h, i:i + w] = a; a = f; h, w = H_, W_
elif 'CROP' in os.environ: from PIL import Image; Image.fromarray((np.clip((a[..., :3] + .7 * (1 - a[..., 3:])) / 2.5, 0, 1) ** .4545 * 255).astype('u1')).save(OUT); sys.exit()
# the sky: a real one (Poly Haven, CC0), turned until its bright side is where our sun is, and warmed by it
sky = pixels(SKY)[..., :3]; sh, sw = sky.shape[:2]; up = np.radians(HIGH - (np.arange(h) + .5) / h * (HIGH - LOW))[:, None]; az = ((np.arange(w) + .5) / w * 2 * math.pi)[None]
bright = np.unravel_index(np.argmax(sky.sum(-1)), (sh, sw))[1] / sw; mine = .5 + math.atan2(-SUN.z, -SUN.x) / math.tau; u = (az / math.tau - mine + bright + TURN) % 1 * sw; v = (.5 - np.maximum(up, .01) / math.pi) * sh * np.ones_like(az); u = u * np.ones_like(up)
i, j = np.floor(u).astype(int), np.floor(v).astype(int); f, g = (u - i)[..., None], (v - j)[..., None]; q = lambda a, b: sky[np.clip(a, 0, sh - 1), b % sw]; S0 = (q(j, i) * (1 - f) + q(j, i + 1) * f) * (1 - g) + (q(j + 1, i) * (1 - f) + q(j + 1, i + 1) * f) * g
d = np.stack([-np.cos(up) * np.cos(az - math.pi), np.sin(up) * np.ones_like(az), -np.cos(up) * np.sin(az - math.pi)], -1); near = np.arccos(np.clip(d @ np.array(SUN), -1, 1)); low = np.exp(-np.maximum(up, 0) / .16)[..., None]; warm = np.exp(-near / .42)[..., None]
S0 = np.clip(S0 * 1.35, 0, 6); S0 = S0 * (1 - .55 * low) + np.array((.80, .92, 1.05)) * .55 * low; S0 = S0 * (1 + warm * np.array((.55, .22, -.12))) + warm * np.array((2.1, 1.35, .72)); S0 += np.exp(-near / .05)[..., None] * np.array((9, 7.5, 5))
c = np.clip((a[..., :3] + S0 * (1 - a[..., 3:])) / TOP, 0, 1); c = np.where(c <= .0031308, c * 12.92, 1.055 * c ** (1 / 2.4) - .055)
from PIL import Image
Image.fromarray(np.clip(c * 255 + rng.random((h, w, 1)), 0, 255).astype('u1')).save(OUT, quality=88, subsampling=0, optimize=True); print('saved', w, h, os.path.getsize(OUT) // 1024, 'KB')
