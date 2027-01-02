"""The shed itself: Hobart, a late summer afternoon in 1978. The bench, pegboard, stereo, hoist and couch stand where the
game expects them (see SHED in js/30_shed.js); everything else is dressing."""
import math, random
from mathutils import Vector
from kit import *
R = random.Random(1978); u = R.uniform
X0, X1, Z0, Z1, H = -4.3, 4.4, -3.5, 3.5, 3.35
DW, DH = 3.1, 2.55          # the roller door

# ---- paint and timber
CREAM = M('#d9c9a4', 'block', rough=0.78, grime=0.35, kind='wall')
BOARD = M('#7a4a2a', 'board', rough=0.55, grime=0.4); STUD = M('#8a6038', 'wood', rough=0.72, grime=0.5); BENCH = M('#a5743f', 'wood', rough=0.62, grime=0.6); DARKWOOD = M('#5b341a', 'wood', rough=0.5, grime=0.3)
MUSTARD = M('#cf8f16', 'paint', rough=0.38, grime=0.5); RUSTRED = M('#9a3210', 'paint', rough=0.42, grime=0.4); ORANGE = M('#d9531e', 'paint', rough=0.36, grime=0.3); TAN = M('#c8722a', 'paint', rough=0.45, grime=0.5)
IRON = M('#a9a7a0', 'galv', metal=0.75, rough=0.5, grime=0.6); STEEL = M('#a3a39f', 'steel', metal=1.0, rough=0.32, grime=0.3); CHROME = M('#d8d8d6', 'flat', metal=1.0, rough=0.1, grime=0.05); CAST = M('#6a675f', 'cast', metal=0.55, rough=0.6, grime=0.6); BLACK = M('#1a1a1b', 'rubber', rough=0.85, grime=0.3)
WHITE = M('#e6dfcc', 'paint', rough=0.4, grime=0.35); CARD = M('#a8804e', 'card', rough=0.9, grime=0.25)

def floor():
    bm = bmesh.new(); bmesh.ops.create_grid(bm, x_segments=1, y_segments=1, size=0.5)
    for v in bm.verts: v.co = Vector((v.co.x * (X1 - X0), 0, -v.co.y * (Z1 - Z0)))
    o = add(bm, 'floor', M('#8f887b', 'concrete', rough=0.5, grime=0.0, kind='floor'), ((X0 + X1) / 2, 0, 0), uv=lambda c, n: (c.x + (X0 + X1) / 2, c.z), grp='floor')
    o.data.flip_normals() if o.data.polygons[0].normal.y < 0 else None
    bm = bmesh.new(); bmesh.ops.create_grid(bm, x_segments=1, y_segments=1, size=0.5)
    for v in bm.verts: v.co = Vector((v.co.x * 9, 0, -v.co.y * 16))
    o = add(bm, 'apron', M('#9a8564', 'concrete', rough=0.95, grime=0.0, kind='apron'), (X0 - 4.5, -0.02, 0), uv=lambda c, n: (c.x, c.z), grp='out'); o.data.flip_normals() if o.data.polygons[0].normal.y < 0 else None

def blockwall(a, b, y0, y1, flip, hole=None):
    """painted concrete blocks laid in running bond, each one a real block with a rounded edge and a raked joint.
    a and b are the ends of the wall on the floor; what you see faces to the left of a to b"""
    A, B = Vector((a[0], 0, a[1])), Vector((b[0], 0, b[1])); L = (B - A).length; d = (B - A).normalized(); n = Vector((d.z, 0, -d.x)) * (1 if not flip else -1)
    bw, bh, j = 0.40, 0.20, 0.010; bm = bmesh.new(); lay = bm.loops.layers.uv.new('tile')
    def quad(ps, uvs):
        f = bm.faces.new([bm.verts.new(p) for p in ps])
        for l, q in zip(f.loops, uvs): l[lay].uv = q
    def face(s0, s1, t0, t1):
        # a block: flat face, rounded border, joint behind
        e, dep = 0.006, 0.0075; k = u(-0.0012, 0.0012); P = lambda s, t, z: A + d * s + Vector((0, t, 0)) + n * (z + k)
        o = [(s0 + j / 2, t0 + j / 2), (s1 - j / 2, t0 + j / 2), (s1 - j / 2, t1 - j / 2), (s0 + j / 2, t1 - j / 2)]; i = [(s0 + j / 2 + e, t0 + j / 2 + e), (s1 - j / 2 - e, t0 + j / 2 + e), (s1 - j / 2 - e, t1 - j / 2 - e), (s0 + j / 2 + e, t1 - j / 2 - e)]; m = [(s0 + j / 2 + e * .35, t0 + j / 2 + e * .35), (s1 - j / 2 - e * .35, t0 + j / 2 + e * .35), (s1 - j / 2 - e * .35, t1 - j / 2 - e * .35), (s0 + j / 2 + e * .35, t1 - j / 2 - e * .35)]; w = [(s0, t0), (s1, t0), (s1, t1), (s0, t1)]
        vo, vm, vi = [bm.verts.new(P(*q, -dep)) for q in o], [bm.verts.new(P(*q, -dep * .22)) for q in m], [bm.verts.new(P(*q, 0)) for q in i]; vw = [bm.verts.new(P(*q, -dep - 0.0005 - k)) for q in w]
        for X, Y, qx, qy in ((vw, vo, w, o), (vo, vm, o, m), (vm, vi, m, i)):
            for c in range(4):
                e_ = (c + 1) % 4; f = bm.faces.new((X[c], X[e_], Y[e_], Y[c]))
                for l, q in zip(f.loops, (qx[c], qx[e_], qy[e_], qy[c])): l[lay].uv = q
        f = bm.faces.new(vi)
        for l, q in zip(f.loops, i): l[lay].uv = q
    r = 0; y = y0
    while y < y1 - 1e-4:
        t1 = min(y + bh, y1); s = -bw / 2 if r % 2 else 0
        while s < L - 1e-4:
            a0, a1 = max(s, 0), min(s + bw, L); s += bw
            if a1 - a0 < 0.03: continue
            if hole and a1 > hole[0] + 1e-4 and a0 < hole[1] - 1e-4 and t1 > hole[2] + 1e-4 and y < hole[3] - 1e-4:
                if a0 < hole[0] - 0.03: face(a0, hole[0], y, t1)
                if a1 > hole[1] + 0.03: face(hole[1], a1, y, t1)
                continue
            face(a0, a1, y, t1)
        y = t1; r += 1
    for f in bm.faces:
        f.normal_update()
        if f.normal.dot(n) < 0: f.normal_flip()
    me = bpy.data.meshes.new('wall'); bm.to_mesh(me); bm.free(); ob = bpy.data.objects.new('wall', me); bpy.context.scene.collection.objects.link(ob); me.materials.append(bl_mat(CREAM)); me.shade_smooth(); me.set_sharp_from_angle(angle=math.radians(50)); ob['grp'] = 'walls'; ob['lm'] = 1.0; OBJS.append((ob, CREAM)); return ob

def walls():
    blockwall((X0, Z1), (X1, Z1), 0, H, False)                                        # the couch wall, with the stripes
    blockwall((X1, Z1), (X1, Z0), 0, H, False, hole=(4.30, 5.90, 1.40, 2.40))         # the back wall, with a window
    s = (Z1 - Z0 - DW) / 2; blockwall((X0, Z0), (X0, Z0 + s), 0, H, False); blockwall((X0, Z1 - s), (X0, Z1), 0, H, False); blockwall((X0, -DW / 2), (X0, DW / 2), DH, H, False)
    # vertical boards behind the bench, each with its own shade
    n = 58; w = (X1 - X0) / n
    for i in range(n):
        k = u(0.72, 1.15); c = tuple(x * k * q for x, q in zip(BOARD.col, (1, u(0.94, 1.03), u(0.9, 1.05)))); x = X0 + (i + 0.5) * w
        o = box(w - 0.003, H, 0.022, (x, H / 2, Z0 - 0.011 + u(-0.0012, 0.0012)), BOARD.of(col=c), bevel=0.005, grp='walls', axis=1)
    box(X1 - X0, 0.09, 0.018, ((X0 + X1) / 2, 0.045, Z0 + 0.009), STUD.of(col='#5b3a20'), bevel=0.003); box(X1 - X0, 0.20, 0.10, ((X0 + X1) / 2, H - 0.10, Z0 + 0.05), STUD)
    for z in (Z1 - 0.05,): box(X1 - X0, 0.12, 0.10, ((X0 + X1) / 2, H - 0.06, z), STUD)
    for x in (X0 + 0.05, X1 - 0.05): box(0.10, 0.12, Z1 - Z0, (x, H - 0.06, 0), STUD)

def skin():
    """what is behind the walls, so that no daylight comes through the joints"""
    K = M('#2a2018', 'flat', rough=1, kind='hide'); o = lambda w, h, d, at: box(w, h, d, at, K, bevel=0, grp='hide'); s = (Z1 - Z0 - DW) / 2; W = X1 - X0 + 0.5; cx = (X0 + X1) / 2
    o(W, H + 0.1, 0.1, (cx, H / 2, Z0 - 0.085)); o(W, H + 0.1, 0.1, (cx, H / 2, Z1 + 0.07))
    for a, b in ((Z0, Z0 + s), (Z1 - s, Z1)): o(0.1, H + 0.1, b - a + 0.1, (X0 - 0.07, H / 2, (a + b) / 2 + (-0.05 if a < 0 else 0.05)))
    o(0.1, H - DH + 0.1, DW, (X0 - 0.07, (H + DH) / 2 + 0.05, 0)); za, zb = Z1 - 5.90, Z1 - 4.30
    for a, b, y0, y1 in ((Z0 - 0.1, za, 0, H), (zb, Z1 + 0.1, 0, H), (za, zb, 0, 1.40), (za, zb, 2.40, H)): o(0.1, y1 - y0 + (0.1 if y1 == H else 0), b - a, (X1 + 0.07, (y0 + y1) / 2 + (0.05 if y1 == H else 0), (a + b) / 2))
    for z in (Z0 - 0.09, Z1 + 0.09): o(W, 0.2, 0.1, (cx, H + 0.1, z))

def window():
    zc, yc, w, h = Z1 - 5.10, 1.90, 1.60, 1.00; x = X1; F = M('#e3dcc8', 'paint', rough=0.5, grime=0.6)
    for s in (-1, 1): box(0.14, h + 0.12, 0.06, (x + 0.02, yc, zc + s * (w / 2 + 0.0)), F); box(0.14, 0.06, w + 0.1, (x + 0.02, yc + s * h / 2, zc), F)
    box(0.20, 0.035, w + 0.22, (x - 0.06, yc - h / 2 - 0.02, zc), F); box(0.05, h, 0.04, (x + 0.05, yc, zc), F); box(0.04, 0.035, w, (x + 0.05, yc + 0.1, zc), F)
    for s in (-1, 1): box(0.006, h, w / 2, (x + 0.055, yc, zc + s * w / 4), M('#dfe6dc', 'flat', rough=0.08, grime=0.5, kind='glass'), bevel=0, grp='glass')
    # things on the sill
    for i, (c, r, q) in enumerate((('#7a4210', 0.032, 0.16), ('#3f5c2e', 0.028, 0.20), ('#c9c2b0', 0.045, 0.07), ('#7b3a1d', 0.036, 0.11))): z = zc - 0.55 + i * 0.34; lathe([(0, 0), (r, 0), (r, q * .62), (r * .4, q * .8), (r * .36, q), (0, q)], (x - 0.07, yc - h / 2 - 0.002, z), M(c, 'flat', rough=0.16, grime=0.5))

def roof():
    """corrugated iron on purlins and rafters, one sheet of it clear fibreglass"""
    P, A, pitch = 8, 0.008, 0.076
    def sheet(xa, xb, za, zb, m, grp, y=H):
        bm = bmesh.new(); n = int(round((xb - xa) / pitch * P)); rows = []
        for z in (za, zb): rows.append([bm.verts.new((xa + (xb - xa) * i / n, y + A * math.cos(2 * math.pi * (xa + (xb - xa) * i / n) / pitch), z)) for i in range(n + 1)])
        for i in range(n): bm.faces.new((rows[0][i], rows[0][i + 1], rows[1][i + 1], rows[1][i]))
        for f in bm.faces:
            f.normal_update()
            if f.normal.y > 0: f.normal_flip()
        me = bpy.data.meshes.new('iron'); lay = bm.loops.layers.uv.new('tile')
        for f in bm.faces:
            for l in f.loops: l[lay].uv = (l.vert.co.z, l.vert.co.x)
        bm.to_mesh(me); bm.free(); o = bpy.data.objects.new('iron', me); bpy.context.scene.collection.objects.link(o); me.materials.append(bl_mat(m)); me.shade_smooth(); o['grp'] = grp; o['lm'] = 0.6; OBJS.append((o, m))
    SK = (2.2, 3.05); x = X0
    while x < X1 - 0.01:
        b = min(x + 0.762, X1); k = u(0.82, 1.08)
        for a_, b_ in ((x, min(b, SK[0])), (max(x, SK[1]), b)):
            if b_ - a_ > 0.03: sheet(a_, b_, Z0, 0.05, IRON.of(col=tuple(c * k for c in IRON.col)), 'roof', H + u(0, 0.003)); k *= u(0.92, 1.08); sheet(a_, b_, -0.05, Z1, IRON.of(col=tuple(c * k for c in IRON.col)), 'roof', H + 0.004 + u(0, 0.003))
        x = b
    sheet(SK[0], SK[1], Z0, Z1, M('#cfd6a0', 'flat', rough=0.35, grime=0.5, kind='skylight'), 'skylight', H + 0.002)
    for i in range(5): box(0.07, 0.17, Z1 - Z0 - 0.02, (X0 + 0.9 + i * 1.75, H - 0.145, 0), STUD.of(col=tuple(c * u(0.75, 1.1) for c in STUD.col)), bevel=0.004)
    for z in (-2.9, -2.2, -1.1, 0, 1.1, 2.2, 2.9): box(X1 - X0 - 0.02, 0.045, 0.07, ((X0 + X1) / 2, H - 0.036, z), STUD.of(col=tuple(c * u(0.8, 1.15) for c in STUD.col)), bevel=0.003)

def door():
    F = M('#5f3216', 'paint', rough=0.5, grime=0.5)
    for s in (-1, 1): box(0.16, DH, 0.11, (X0 + 0.05, DH / 2, s * (DW / 2 + 0.01)), F); box(0.05, DH, 0.03, (X0 + 0.12, DH / 2, s * (DW / 2 - 0.045)), STEEL.of(rough=0.5, grime=0.7))
    box(0.16, 0.14, DW + 0.24, (X0 + 0.05, DH + 0.05, 0), F)
    # the curtain: slats hanging a little below the lintel, the rest rolled up on its drum
    for i in range(8): y = DH - 0.01 - i * 0.055; lathe([(0, -DW / 2 + 0.06), (0.030, -DW / 2 + 0.06), (0.030, DW / 2 - 0.06), (0, DW / 2 - 0.06)], (X0 + 0.11, y, 0), TAN.of(col='#c06a22' if i % 2 else '#b9641f'), 'z', 14)
    box(0.05, 0.07, DW - 0.10, (X0 + 0.11, DH - 0.46, 0), STEEL.of(rough=0.5, grime=0.6)); box(0.03, 0.05, DW - 0.10, (X0 + 0.11, DH - 0.515, 0), BLACK); cyl(0.17, DW + 0.06, (X0 + 0.26, DH + 0.27, 0), TAN.of(col='#a85a1d'), 'z', 48)
    for s in (-1, 1): box(0.34, 0.42, 0.012, (X0 + 0.24, DH + 0.26, s * (DW / 2 + 0.06)), STEEL.of(rough=0.45, grime=0.5))
    torus(0.16, 0.006, (X0 + 0.26, DH + 0.27, DW / 2 + 0.10), STEEL, 'z')
    for d in (-0.16, 0.16): tube([(X0 + 0.26 + d, DH + 0.27, DW / 2 + 0.10), (X0 + 0.26 + d * .9, 1.4, DW / 2 + 0.11), (X0 + 0.26 + d * .5, 0.95, DW / 2 + 0.11), (X0 + 0.26, 0.82, DW / 2 + 0.11)], 0.004, STEEL, 6)

def lamps():
    for x, z in ((-1.4, -1.35), (1.5, -1.35), (-1.4, 1.5), (1.5, 1.5)):
        y = H - 0.36; plate([(-0.115, 0), (-0.05, 0.055), (0.05, 0.055), (0.115, 0), (0.108, 0), (0.045, 0.045), (-0.045, 0.045), (-0.108, 0)], 1.30, (x, y, z), WHITE, Euler((0, math.pi / 2, 0)).to_matrix().to_4x4()); box(1.24, 0.045, 0.07, (x, y + 0.03, z), WHITE)
        for d in (-0.045, 0.045): cyl(0.0165, 1.18, (x, y - 0.005, z + d), M('#fff2d6', 'flat', glow=34.0), 'x', 16, grp='glow'); [box(0.02, 0.05, 0.045, (x + s * 0.605, y - 0.002, z + d), WHITE) for s in (-1, 1)]
        for s in (-0.5, 0.5): tube([(x + s, y + 0.05, z), (x + s, H - 0.05, z)], 0.0022, STEEL, 5, straight=True)
        tube([(x - 0.55, y + 0.05, z), (x - 0.62, H - 0.12, z), (x - 0.62, H - 0.05, z + 0.1)], 0.004, WHITE, 6)
    # pendant over the bench
    bx, bz = 0.1 - 0.9, Z0 + 0.46; tube([(bx, H - 0.1, bz), (bx, H - 0.70, bz)], 0.0035, BLACK, 6, straight=True)
    lathe([(0.030, 0.12), (0.06, 0.12), (0.13, 0.07), (0.19, -0.02), (0.20, -0.07), (0.197, -0.07), (0.187, -0.02), (0.127, 0.065), (0.06, 0.112), (0.03, 0.112)], (bx, H - 0.78, bz), M('#d4500b', 'flat', rough=0.22, grime=0.15), angle=50, seg=48); lathe([(0, -0.045), (0.032, -0.032), (0.045, 0), (0.032, 0.032), (0.018, 0.06), (0, 0.06)], (bx, H - 0.80, bz), M('#ffe2a8', 'flat', glow=70.0), grp='glow', angle=80)

def bench():
    bx, bw, bz = 0.1, 5.2, Z0 + 0.36
    for i in range(4): box(bw - u(0, 0.02), 0.055, 0.176, (bx, 0.8925, bz - 0.27 + i * 0.18), BENCH.of(col=tuple(c * u(0.82, 1.1) for c in BENCH.col)), bevel=0.006)
    box(bw, 0.09, 0.022, (bx, 0.875, bz + 0.367), STEEL.of(rough=0.5, grime=0.7), bevel=0.003); leg = STUD.of(col='#6f4a28')
    for i in range(6): x = bx - bw / 2 + 0.1 + i * (bw - 0.2) / 5; box(0.09, 0.865, 0.09, (x, 0.4325, bz + 0.28), leg, bevel=0.006); box(0.09, 0.865, 0.09, (x, 0.4325, bz - 0.28), leg, bevel=0.006); box(0.045, 0.09, 0.5, (x, 0.79, bz), leg)
    box(bw - 0.05, 0.10, 0.04, (bx, 0.81, bz + 0.305), leg)
    for i in range(4): box(bw - 0.1, 0.022, 0.145, (bx, 0.24, bz - 0.225 + i * 0.15), leg.of(col=tuple(c * u(0.8, 1.15) for c in STUD.col)), bevel=0.003)
    for i in range(3):
        for k in range(3): c = ('#c9481a', '#d07f1a', '#6d321a')[k]; x, y = bx + 1.0 + i * 0.66, 0.70 - k * 0.19; box(0.635, 0.176, 0.02, (x, y, bz + 0.345), M(c, 'paint', rough=0.36, grime=0.5), bevel=0.005); box(0.60, 0.15, 0.50, (x, y, bz + 0.08), leg, bevel=0.002); lathe([(0, 0), (0.007, 0), (0.007, 0.012), (0.019, 0.018), (0.019, 0.024), (0.012, 0.030), (0, 0.031)], (x, y, bz + 0.355), CHROME, 'z', 24)
    box(2.02, 0.62, 0.03, (bx + 1.66, 0.51, bz - 0.2), leg, bevel=0.002)
    # vice
    V = M('#2b5566', 'cast', rough=0.42, grime=0.5); x, z = bx - 2.2, bz + 0.18
    cyl(0.085, 0.03, (x, 0.935, z), V, seg=40); cyl(0.05, 0.05, (x, 0.97, z), V); box(0.10, 0.075, 0.18, (x, 1.022, z), V, bevel=0.014, seg=3); box(0.15, 0.06, 0.035, (x, 1.075, z + 0.055), V, bevel=0.008); box(0.15, 0.06, 0.035, (x, 1.075, z + 0.115), V, bevel=0.008); box(0.15, 0.028, 0.008, (x, 1.087, z + 0.076), STEEL, bevel=0.001); box(0.15, 0.028, 0.008, (x, 1.087, z + 0.094), STEEL, bevel=0.001); box(0.085, 0.07, 0.05, (x, 1.02, z + 0.13), V, bevel=0.012, seg=3)
    cyl(0.0125, 0.2, (x, 1.012, z + 0.20), STEEL, 'z'); cyl(0.021, 0.03, (x, 1.012, z + 0.285), STEEL, 'z'); cyl(0.007, 0.19, (x + 0.02, 1.012, z + 0.285), STEEL, 'x'); [lathe([(0, -0.011), (0.011, 0), (0, 0.011)], (x + 0.02 + s * 0.095, 1.012, z + 0.285), STEEL, angle=80) for s in (-1, 1)]; cyl(0.045, 0.014, (x, 1.06, z - 0.08), STEEL)
    # bench grinder, with guards and little work rests
    G = M('#47603a', 'paint', rough=0.4, grime=0.5); x, z = bx - 1.75, bz - 0.12; lathe([(0, -0.085), (0.05, -0.085), (0.062, -0.07), (0.062, 0.07), (0.05, 0.085), (0, 0.085)], (x, 1.035, z), G, 'x', 40); box(0.14, 0.06, 0.15, (x, 0.95, z), G, bevel=0.012)
    for s, c in ((-1, '#8d8273'), (1, '#6a655b')): cyl(0.077, 0.024, (x + s * 0.135, 1.035, z), M(c, 'concrete', rough=0.95, grime=0.2), 'x', 48); cyl(0.012, 0.06, (x + s * 0.145, 1.035, z), STEEL, 'x'); lathe([(0.088, -0.02), (0.088, 0.02), (0.084, 0.02), (0.084, -0.02)], (x + s * 0.135, 1.035, z - 0.006), G, 'x', 40); box(0.04, 0.005, 0.045, (x + s * 0.135, 1.005, z + 0.095), STEEL, bevel=0.001)
    # pegboard frame; the board itself and its holes come from the surface stack
    px, py, pw, ph = bx - 0.35, 1.72, 3.6, 1.10; box(pw, ph, 0.006, (px, py, Z0 + 0.016), M('#c27d22', 'flat', rough=0.72, grime=0.4, kind='peg'), bevel=0, uv=lambda c, n: (c.x, c.y)); fr = DARKWOOD
    for s in (-1, 1): box(pw + 0.09, 0.045, 0.024, (px, py + s * (ph / 2 + 0.012), Z0 + 0.020), fr, bevel=0.003); box(0.045, ph, 0.024, (px + s * (pw / 2 + 0.012), py, Z0 + 0.020), fr, bevel=0.003)

def tins():
    bx = 0.1; cols = [('#b53418', '#efe0bb'), ('#d6961f', '#4b2410'), ('#2a5f60', '#ecd59c'), ('#ece0c2', '#b53418'), ('#6f341a', '#e6a02c'), ('#3a552a', '#efe0bb')]
    def tin(x, y, z, r, h, a, b):
        A, B = M(a, 'paint', rough=0.32, grime=0.45, metal=0.1), M(b, 'paint', rough=0.36, grime=0.45); lathe([(0, 0), (r * .97, 0), (r, 0.004), (r, h * .30)], (x, y, z), A, seg=40); lathe([(r, h * .30), (r * 1.002, h * .30), (r * 1.002, h * .72), (r, h * .72)], (x, y, z), B, seg=40); lathe([(r, h * .72), (r, h - 0.005), (r * 1.025, h - 0.003), (r * 1.025, h + 0.001), (r * .95, h + 0.001), (r * .93, h - 0.005), (0, h - 0.005)], (x, y, z), STEEL.of(rough=0.3, grime=0.4), seg=40)
        if h > 0.17: lathe([(r * .25, 0), (r * .25, 0.014), (r * .2, 0.018), (0, 0.018)], (x + r * .45, y + h - 0.005, z), A)
    for r, y in enumerate((1.35, 1.72, 2.09)):
        box(1.25, 0.024, 0.26, (bx + 2.7, y, Z0 + 0.14), STUD.of(col='#7c5230'), bevel=0.003); x, k = bx + 2.15, 0
        for s in (-0.5, 0.5): tube([(bx + 2.7 + s, y - 0.14, Z0 + 0.02), (bx + 2.7 + s, y - 0.012, Z0 + 0.02), (bx + 2.7 + s, y - 0.016, Z0 + 0.22)], 0.006, BLACK, 8, straight=True)
        while x < bx + 3.25: rr = u(0.035, 0.064); c = cols[(k + r * 2) % 6]; k += 1; tin(x + rr, y + 0.012, Z0 + 0.13 + u(0, 0.05), rr, u(0.10, 0.23), *c); x += rr * 2 + u(0.008, 0.04)
    for x, r, h, c in ((-1.05, 0.055, 0.15, 0), (-0.93, 0.05, 0.13, 3), (1.05, 0.06, 0.16, 4)): tin(bx + x, 0.92, Z0 + 0.17, r, h, *cols[c])
    # jars of screws
    for i in range(5): x = bx - 1.35 + i * 0.085; z = Z0 + 0.10 + u(0, 0.02); lathe([(0, 0), (0.036, 0), (0.036, 0.055), (0, 0.06)], (x, 0.922, z), M(('#8f8a7e', '#a58a4a', '#77736a')[i % 3], 'rust', metal=0.6, rough=0.55, grime=0.4)); lathe([(0.0385, 0), (0.0385, 0.082), (0.033, 0.092), (0.033, 0.098)], (x, 0.921, z), M('#dfe8e0', 'flat', rough=0.06, kind='glass'), grp='glass', angle=80); cyl(0.036, 0.016, (x, 1.022, z), M(('#b53418', '#d6961f', '#e6dfcc')[i % 3], 'paint', rough=0.4))

def corner():
    # fridge in avocado
    AV = M('#7d7f33', 'paint', rough=0.25, grime=0.3); x, z = 4.02, Z1 - 0.40; box(0.64, 1.60, 0.62, (x + 0.02, 0.84, z), AV, bevel=0.03, seg=4); box(0.05, 0.99, 0.62, (x - 0.335, 0.60, z), AV, bevel=0.018, seg=4); box(0.05, 0.47, 0.62, (x - 0.335, 1.365, z), AV, bevel=0.018, seg=4); box(0.60, 0.05, 0.56, (x + 0.02, 0.025, z), BLACK)
    for y, h in ((0.98, 0.24), (1.26, 0.15)): tube([(x - 0.36, y - h / 2, z - 0.25), (x - 0.395, y - h / 2 + 0.02, z - 0.25), (x - 0.395, y + h / 2 - 0.02, z - 0.25), (x - 0.36, y + h / 2, z - 0.25)], 0.009, CHROME, 12)
    box(0.006, 0.03, 0.14, (x - 0.362, 1.52, z + 0.12), CHROME, bevel=0.002)
    # couch: orange vinyl, two cushions, one of them tired
    V = M('#c9560f', 'vinyl', rough=0.38, grime=0.35); cx = 1.3; box(1.66, 0.19, 0.74, (cx, 0.30, Z1 - 0.50), V.of(col='#a8430c'), bevel=0.03, seg=3); cushion(1.62, 0.50, 0.20, (cx, 0.64, Z1 - 0.17), V, rot=(-0.12, 0, 0), puff=0.05, r=0.07)
    for s in (-0.92, 0.92): cushion(0.17, 0.44, 0.78, (cx + s, 0.43, Z1 - 0.47), V.of(col='#b84c0d'), puff=0.08, r=0.07)
    for s in (-0.41, 0.41): cushion(0.79, 0.15, 0.62, (cx + s, 0.455, Z1 - 0.56), V, rot=(0.03, 0.01 * s, 0.02 * s), puff=0.30, r=0.06)
    for a in ((-0.72, -0.78), (0.72, -0.78), (-0.72, -0.2), (0.72, -0.2)): rod((cx + a[0], 0.22, Z1 + a[1]), (cx + a[0] * 1.08, 0, Z1 + a[1] * 1.03), 0.02, DARKWOOD, r2=0.013)
    cushion(0.42, 0.12, 0.40, (0.72, 0.66, Z1 - 0.36), M('#dd951f', 'cloth', rough=0.95, grime=0.2), rot=(1.15, 0.15, 0.1), puff=0.9, r=0.05); cushion(0.38, 0.12, 0.36, (1.94, 0.66, Z1 - 0.34), M('#5c2a14', 'cloth', rough=0.95, grime=0.2), rot=(1.2, -0.25, -0.2), puff=0.9, r=0.05)
    # low table: mug, records, the lava lamp's base
    tx, tz = 2.72, Z1 - 0.62; lathe([(0, 0), (0.33, 0), (0.345, 0.012), (0.34, 0.028), (0, 0.028)], (tx, 0.407, tz), M('#8a5228', 'wood', rough=0.28, grime=0.2), seg=64)
    for a in (0, 2.1, 4.2): rod((tx + 0.2 * math.cos(a), 0.41, tz + 0.2 * math.sin(a)), (tx + 0.29 * math.cos(a), 0, tz + 0.29 * math.sin(a)), 0.016, DARKWOOD, r2=0.010)
    lathe([(0, 0.003), (0.036, 0), (0.042, 0.04), (0.039, 0.09), (0.036, 0.09), (0.037, 0.04), (0, 0.012)], (2.55, 0.435, Z1 - 0.72), M('#7d421c', 'flat', rough=0.2, grime=0.1), seg=40); torus(0.024, 0.006, (2.507, 0.482, Z1 - 0.72), M('#7d421c', 'flat', rough=0.2), 'z', 24, 10)
    for i, c in enumerate(('#b53418', '#2a5f60', '#ece0c2', '#d6961f', '#4b2410')): box(0.31, 0.004, 0.31, (2.68, 0.4385 + i * 0.0045, Z1 - 0.48), M(c, 'card', rough=0.5, grime=0.1), rot=(0, 0.5 + u(-0.12, 0.12), 0), bevel=0.0006, seg=1)
    lathe([(0, 0), (0.055, 0), (0.056, 0.004), (0.032, 0.10), (0.034, 0.11), (0, 0.11)], (2.82, 0.435 + 0.0, Z1 - 0.72), M('#b9985a', 'steel', metal=1, rough=0.25), seg=40); lathe([(0.024, 0), (0.012, 0.045), (0, 0.05)], (2.82, 0.765, Z1 - 0.72), M('#b9985a', 'steel', metal=1, rough=0.25))
    # rug
    for i, (c, r) in enumerate((('#4b2410', 0.85), ('#d2601a', 0.735), ('#e6c98c', 0.62), ('#96330f', 0.50), ('#dd951f', 0.38), ('#4b2410', 0.26), ('#d2601a', 0.14))): lathe([(r - 0.118 if i < 6 else 0, 0.012), (r - 0.012, 0.0125), (r - 0.002, 0.010), (r, 0)], (2.05, 0.0, Z1 - 1.25), M(c, 'carpet', rough=1.0, grime=0.3), seg=72, angle=70, uv=lambda c_, n_: (c_.x, c_.z))
    # fern in macrame
    mx, mz = 3.0, Z1 - 0.35; J = M('#cdb987', 'cloth', rough=0.95, grime=0.2)
    for i in range(4): a = i * 1.571 + 0.4; tube([(mx, H - 0.2, mz), (mx + 0.03 * math.cos(a), 2.3, mz + 0.03 * math.sin(a)), (mx + 0.145 * math.cos(a), 1.93, mz + 0.145 * math.sin(a)), (mx + 0.11 * math.cos(a), 1.79, mz + 0.11 * math.sin(a)), (mx, 1.71, mz)], 0.0055, J, 8)
    tube([(mx, 1.72, mz), (mx + 0.01, 1.6, mz), (mx - 0.01, 1.48, mz)], 0.012, J, 8); lathe([(0, 0), (0.085, 0), (0.125, 0.15), (0.135, 0.15), (0.135, 0.17), (0.118, 0.17), (0.10, 0.13), (0, 0.13)], (mx, 1.78, mz), M('#9c4319', 'concrete', rough=0.85, grime=0.4), seg=40)
    for i in range(34):
        a, l = i * 2.4, u(0.24, 0.46); base = Vector((mx, 1.93, mz)); ys = u(0.05, 0.16); pts = [base + Vector((math.cos(a) * l * t, ys * math.sin(t * 2.2) * 1.6 - 0.30 * l * t ** 3 * 1.6, math.sin(a) * l * t * 0.8)) for t in (0, .25, .5, .75, 1)]; P = spline(pts, 5); bm = bmesh.new(); side = Vector((-math.sin(a), 0, math.cos(a)))
        for j in range(1, len(P) - 1):
            w = 0.055 * math.sin(math.pi * (j / (len(P) - 1)) ** 0.7) + 0.006; t = (P[j + 1] - P[j - 1]).normalized()
            for s in (-1, 1): q = [P[j], P[j] + side * s * w * .5 + t * 0.012, P[j] + side * s * w - Vector((0, w * .3, 0)) + t * 0.018, P[j] + side * s * w * .5 - t * 0.002]; bm.faces.new([bm.verts.new(v) for v in q])
        add(bm, 'fern', M(('#4e6b25', '#688030', '#3c551d')[i % 3], 'flat', rough=0.6, grime=0.05, kind='leaf'), grp='leaf')

def clutter():
    def tyre(at, d='y', rot=None, R_=0.285, w=0.17):
        pr = [(0.170, -w * .36), (0.185, -w * .47), (0.225, -w * .50), (0.258, -w * .485), (0.276, -w * .42), (R_ - .002, -w * .36)]
        for g in (-.25, -.08, .08, .25): pr += [(R_, w * (g - .055)), (R_ - .007, w * (g - .03)), (R_ - .007, w * (g + .03)), (R_, w * (g + .055))]
        pr += [(R_ - .002, w * .36), (0.276, w * .42), (0.258, w * .485), (0.225, w * .5), (0.185, w * .47), (0.170, w * .36)]; lathe(pr, at, M('#1b1b1c', 'rubber', rough=0.8, grime=0.5), d, 72, angle=28)
    for i in range(4): tyre((-3.62 + u(-.02, .02), 0.087 + i * 0.172, 2.78 + u(-.03, .03)))
    tyre((-4.02, 0.285, 1.86), (0.97, 0.24, 0))
    # oil drum with a hand pump
    D = M('#b98416', 'paint', rough=0.4, grime=0.75); dx, dz = -3.74, -2.72; lathe([(0, 0), (0.285, 0), (0.290, 0.01), (0.286, 0.03), (0.286, 0.28), (0.294, 0.295), (0.286, 0.31), (0.286, 0.57), (0.294, 0.585), (0.286, 0.60), (0.286, 0.85), (0.290, 0.87), (0.283, 0.875), (0.278, 0.862), (0, 0.862)], (dx, 0, dz), D, seg=64); cyl(0.03, 0.03, (dx + .12, 0.875, dz + .1), STEEL); rod((dx + .12, .88, dz + .1), (dx + .12, 1.30, dz + .1), .017, RUSTRED); cyl(.045, .11, (dx + .12, 1.32, dz + .1), RUSTRED, 'x'); tube([(dx + .17, 1.32, dz + .1), (dx + .26, 1.33, dz + .1), (dx + .30, 1.25, dz + .1), (dx + .30, 1.05, dz + .12)], .014, STEEL); rod((dx + .08, 1.32, dz + .1), (dx + .04, 1.52, dz + .1), .007, STEEL); cyl(.014, .09, (dx + .01, 1.54, dz + .1), BLACK, 'x')
    # jerry cans
    for x, z, a, c in ((-3.10, -3.22, 0.35, '#7d2711'), (-2.78, -3.28, 0.1, '#46542c')): J = M(c, 'paint', rough=0.42, grime=0.6); Rm = Matrix.Rotation(a, 4, 'Y'); box(0.345, 0.44, 0.165, (x, 0.22, z), J, Rm, bevel=0.03, seg=4); box(0.24, 0.30, 0.174, (x, 0.21, z), J, Rm, bevel=0.012, seg=3); [rod(Vector((x, 0.47, z)) + Rm @ Vector((-.1, 0, s)), Vector((x, 0.47, z)) + Rm @ Vector((.06, 0, s)), .008, J) for s in (-.045, 0, .045)]; cyl(.028, .05, Vector((x, .455, z)) + Rm @ Vector((.13, 0, 0)), J)
    # broom and shovel by the door
    rod((-4.10, 0.12, 2.28), (-4.24, 1.58, 2.36), 0.0135, STUD.of(col='#b58f58')); box(0.075, 0.05, 0.38, (-4.09, 0.105, 2.28), STUD.of(col='#8f6a3a'), bevel=0.01)
    for i in range(26): z = 2.28 - 0.17 + i * 0.0136; tube([(-4.09, 0.09, z), (-4.085 + u(-.01, .01), 0.002, z + u(-.008, .008))], 0.0062, M('#8a6a35', 'cloth', rough=0.95), 5, straight=True)
    # trolley jack
    jx, jz = -2.62, 2.96; J = M('#b53418', 'paint', rough=0.35, grime=0.55)
    for s in (-.085, .085): plate([(-.30, .03), (.30, .05), (.30, .09), (-.12, .15), (-.30, .13)], .008, (jx, .02, jz + s), J, bevel=0.0015)
    rod((jx - .2, .11, jz), (jx + .04, .115, jz), .032, J); plate([(-.05, .0), (.26, .05), (.26, .075), (-.05, .05)], .06, (jx, .10, jz), J, bevel=.004); cyl(.042, .022, (jx + .245, .19, jz), CAST); cyl(.03, .03, (jx - .27, .035, jz - .13), CAST, 'z'); cyl(.03, .03, (jx - .27, .035, jz + .13), CAST, 'z'); cyl(.028, .21, (jx + .29, .03, jz), CAST, 'z'); rod((jx - .28, .13, jz), (jx - .80, .92, jz + .22), .015, J); cyl(.018, .15, (jx - .84, .98, jz + .237), BLACK, (-.52, .79, .22))
    # axle stands
    for x, z, a in ((-3.05, 3.10, .2), (-3.22, 2.72, .9)):
        for i in range(4): t = a + i * math.pi / 2; rod((x + .13 * math.cos(t), 0, z + .13 * math.sin(t)), (x + .035 * math.cos(t), .27, z + .035 * math.sin(t)), .011, MUSTARD)
        cyl(.027, .12, (x, .30, z), MUSTARD); cyl(.018, .16, (x, .42, z), STEEL); box(.10, .018, .04, (x, .505, z), STEEL, (0, -a, 0)); [box(.016, .035, .04, (x + s * .045 * math.cos(a), .52, z + s * .045 * math.sin(a)), STEEL, (0, -a, 0)) for s in (-1, 1)]
    # boxes of parts under and beside the bench
    for x, y, z, w, h, d, a in ((-2.1, .35, Z0 + .34, .42, .20, .34, .05), (-1.55, .345, Z0 + .32, .36, .18, .30, -.08), (-.95, .36, Z0 + .36, .50, .22, .36, .03), (.25, .33, Z0 + .3, .38, .15, .30, .1), (3.55, .15, Z0 + .35, .46, .30, .40, .15), (3.50, .405, Z0 + .33, .36, .21, .30, -.12), (3.98, .13, Z0 + .30, .34, .26, .36, .02)):
        box(w, h, d, (x, y, z), CARD.of(col=tuple(c * u(.8, 1.15) for c in CARD.col)), (0, a, 0), bevel=.002); box(w + .001, .0015, .05, (x, y + h / 2, z), M('#8a6a3e', 'flat', rough=.3, grime=.2), (0, a, 0), bevel=0)
    # bucket, rags, creeper leaning on the wall
    lathe([(0, .004), (.105, 0), (.108, .01), (.145, .27), (.150, .27), (.150, .28), (.140, .28), (.103, .016), (0, .012)], (3.35, 0, 2.55), IRON.of(rough=.4), seg=48)
    for i in range(5): cushion(.20, .05, .16, (3.35 + u(-.04, .04), .25 + i * .018, 2.55 + u(-.04, .04)), M(('#8f8a7c', '#a33b1c', '#54686d')[i % 3], 'cloth', rough=1, grime=.8), rot=(u(-.5, .5), u(0, 3), u(-.5, .5)), puff=.8, r=.03)
    box(.40, 1.02, .022, (4.25, .55, .55), M('#8d3a16', 'vinyl', rough=.5, grime=.5), (0, math.pi / 2, .10), bevel=.008); [cyl(.028, .02, (4.19 + y * .1 - .05, y, .55 + s * .22), CAST, 'z') for s in (-1, 1) for y in (.14, .97)]
    # oxy bottles on a trolley
    for dz, c, r, h in ((-.13, '#1d1d1f', .105, 1.28), (.13, '#6b1f14', .12, .98)): x, z = 4.14, -3.05 + dz; lathe([(0, .05), (r - .01, .05), (r, .06), (r, h - .16), (r * .85, h - .05), (.035, h), (.03, h + .04), (0, h + .04)], (x, 0, z), M(c, 'paint', rough=.4, grime=.6), seg=40, angle=60); cyl(.02, .07, (x, h + .07, z), M('#a8803a', 'steel', metal=1, rough=.35)); cyl(.032, .02, (x - .05, h + .08, z), M('#a8803a', 'steel', metal=1, rough=.35), 'x')
    box(.30, .03, .58, (4.13, .04, -3.05), RUSTRED); tube([(4.3, .05, -3.3), (4.33, 1.1, -3.3), (4.33, 1.16, -3.05), (4.33, 1.1, -2.8), (4.3, .05, -2.8)], .013, RUSTRED); [torus(.10 + i * .007, .0055, (4.02 - i * .012, .62 + i * .01, -2.98), M(('#a3331a', '#2c4b66')[i % 2], 'rubber', rough=.6), 'x', 40, 8) for i in range(6)]
    # fan belts and hoses on nails, over the tins
    for i in range(7): x = 0.1 + 2.25 + i * 0.13; k = u(.8, 1.15); torus(.075 * k, .0045, (x, 2.58 - .075 * k, Z0 + .02 + i % 2 * .01), BLACK, 'z', 40, 8); rod((x, 2.584, Z0), (x, 2.588, Z0 + .045), .0022, STEEL)
    # conduit, switches, extinguisher, first aid, number plates
    C = M('#d8d2bf', 'plastic', rough=.5, grime=.5); tube([(X1 - .02, H - .15, .5), (X1 - .02, 1.35, .5)], .0125, C, 10, straight=True); box(.035, .115, .075, (X1 - .018, 1.30, .5), C, bevel=.008, seg=3); tube([(X1 - .02, 1.24, .5), (X1 - .02, .42, .5)], .0125, C, 10, straight=True); box(.035, .075, .115, (X1 - .018, .38, .5), C, bevel=.008, seg=3)
    tube([(.1 - 2.0, H - .22, Z0 + .015), (.1 - 2.0, 2.42, Z0 + .015)], .0125, C, 10, straight=True); [box(.115, .075, .035, (.1 + x, 1.10, Z0 + .018), C, bevel=.008, seg=3) for x in (-1.45, .72)]
    E = M('#a8200f', 'paint', rough=.3, grime=.25); lathe([(0, 0), (.06, 0), (.066, .01), (.066, .36), (.05, .41), (.022, .43), (.022, .46), (0, .46)], (X0 + .10, 1.05, 2.62), E, seg=40, angle=60); tube([(X0 + .10, 1.50, 2.62), (X0 + .13, 1.53, 2.66), (X0 + .16, 1.44, 2.70), (X0 + .155, 1.16, 2.69)], .009, BLACK, 10)
    for i, (y, z, a, c) in enumerate(((2.05, -2.30, .04, '#e6dfcc'), (1.86, -2.52, -.06, '#1d2a22'), (2.24, -2.72, .02, '#d6961f'))): box(.0015, .125, .36, (X0 + .012, y, z), M(c, 'paint', rough=.4, grime=.6), (a, 0, 0), bevel=0)
    # hub caps and a steel wheel hung by the back wall
    for z, r in ((1.50, .165), (-.38, .15)): lathe([(0, .035), (.03, .034), (.045, .026), (r * .55, .03), (r * .72, .018), (r * .9, .022), (r, .004), (r, 0)], (X1 - .004, 2.55, z), CHROME.of(rough=.16, grime=.3), '-x' if False else (-1, 0, 0), 48, angle=60)
    # extension lead on a hook, oil can and rag on the bench
    for i in range(5): torus(.13 + i * .006, .0048, (X1 - .03 - i * .008, 1.62 - i * .006, 2.52), M('#c9560f', 'plastic', rough=.5), 'x', 48, 8)
    rod((X1, 1.755, 2.52), (X1 - .09, 1.765, 2.52), .005, STEEL); lathe([(0, 0), (.045, 0), (.047, .006), (.040, .07), (.014, .085), (.010, .10), (.0035, .24), (0, .24)], (.1 - .62, .921, Z0 + .52), M('#96330f', 'paint', rough=.35, grime=.6, metal=.2), seg=36, angle=50); cushion(.17, .03, .13, (.1 - .32, .935, Z0 + .50), M('#8f8a7c', 'cloth', rough=1, grime=.9), rot=(0, .5, .04), puff=1.2, r=.02)
    # bottle rack: glass oil bottles with tin pourers
    Q = RUSTRED; rx, rz = 2.9, Z0 + .62
    for y in (.30, .58): box(.64, .018, .28, (rx, y, rz), Q, bevel=.003)
    for s in (-.32, .32):
        for t in (-.13, .13): box(.018, .68, .018, (rx + s, .34, rz + t), Q, bevel=.002)
    for i in range(4):
        for k in range(2): x, z = 2.67 + i * .153, Z0 + .56 + k * .125; lathe([(0, 0), (.040, 0), (.040, .17), (.030, .185), (0, .185)], (x, .312, z), M('#6b3608', 'flat', rough=.1)); lathe([(.0455, 0), (.046, .005), (.046, .19), (.026, .235), (.024, .25)], (x, .309, z), M('#e9dfc4', 'flat', rough=.05, kind='glass'), grp='glass', angle=80); lathe([(.030, 0), (.030, .02), (.024, .035), (.007, .13), (.006, .13)], (x, .550, z), M('#d6961f', 'paint', rough=.3, grime=.3), angle=50)
    # milk crate with odds and ends
    K = M('#b8480f', 'plastic', rough=.45, grime=.5); cx, cz = -3.05, -2.55
    for y in (.02, .11, .20, .29): [box(.33, .014, .010, (cx, y, cz + s * .16), K, bevel=.002) for s in (-1, 1)]; [box(.010, .014, .33, (cx + s * .16, y, cz), K, bevel=.002) for s in (-1, 1)]
    for a in (-.16, -.055, .055, .16):
        for s in (-1, 1): box(.012, .29, .008, (cx + a, .155, cz + s * .16), K, bevel=.001); box(.008, .29, .012, (cx + s * .16, .155, cz + a), K, bevel=.001)
    box(.31, .008, .31, (cx, .02, cz), K, bevel=.001); lathe([(0, 0), (.05, 0), (.05, .16), (0, .165)], (cx - .05, .03, cz + .03), CAST); tube([(cx + .08, .03, cz - .08), (cx + .05, .25, cz - .05), (cx + .11, .36, cz + .02), (cx + .16, .30, cz + .1)], .016, BLACK); tube([(cx + .02, .03, cz + .09), (cx - .02, .28, cz + .08), (cx - .11, .38, cz + .05)], .013, BLACK)

def hoist():
    for z in (-1.62, 1.62):
        s = math.copysign(1, z); x = -.62
        box(.24, 2.85, .012, (x, 1.455, z + s * .074), MUSTARD, bevel=.003); [box(.014, 2.85, .16, (x + k * .113, 1.455, z), MUSTARD, bevel=.003) for k in (-1, 1)]; [box(.045, 2.85, .012, (x + k * .092, 1.455, z - s * .074), MUSTARD, bevel=.003) for k in (-1, 1)]
        cyl(.022, 2.7, (x, 1.45, z), STEEL.of(grime=.7, rough=.35), seg=20); box(.14, 2.7, .03, (x, 1.45, z + s * .05), M('#241a10', 'paint', rough=.7, grime=.8), bevel=.002)
        box(.62, .022, .44, (x, .011, z), M('#80590e', 'paint', rough=.55, grime=.8), bevel=.004)
        for q in ((-.24, -.15), (.24, -.15), (-.24, .15), (.24, .15)): lathe([(0, 0), (.017, 0), (.017, .016), (.010, .018), (.010, .034), (0, .035)], (x + q[0], .022, z + q[1]), STEEL.of(grime=.6), seg=6, angle=20); cyl(.022, .003, (x + q[0], .0235, z + q[1]), STEEL.of(grime=.6))
        for k in (-1, 1): plate([(0, 0), (.16, 0), (0, .22)], .010, (x + k * .12, .022, z + s * .03), MUSTARD, Matrix.Rotation(0 if k > 0 else math.pi, 4, 'Y'), bevel=.002)
    box(.26, .11, 3.38, (-.62, 2.90, 0), MUSTARD, bevel=.006); box(.19, .30, .11, (-.62, 1.35, 1.755), RUSTRED, bevel=.012, seg=3)
    for i, c in enumerate(('#2d6b2a', '#a8200f')): cyl(.018, .012, (-.62 - .035 + i * .07, 1.42, 1.816), CHROME, 'z'); cyl(.014, .02, (-.62 - .035 + i * .07, 1.42, 1.822), M(c, 'plastic', rough=.3), 'z')
    tube([(-.62, 1.50, 1.76), (-.62, 2.3, 1.74), (-.62, 2.9, 1.72)], .009, BLACK, 8)

def stereo():
    rx, z = 1.82, Z0 + .36 - .14; W = M('#6d3a1a', 'wood', rough=.35, grime=.2); box(.50, .19, .26, (rx, 1.02, z), W, bevel=.008, seg=3)
    for s in (-.42, .42): box(.26, .38, .24, (rx + s, 1.11, z), W, bevel=.008, seg=3)
    [cyl(.022, .022, (rx + x, 1.045, Z0 + .36 + .002), CHROME, 'z', 36) for x in (.114, .179)]
    # wall phone in orange
    O = M('#c94c12', 'flat', rough=.22, grime=.2); px = -2.95; box(.15, .22, .07, (px, 1.45, Z0 + .04), O, bevel=.016, seg=4); cyl(.054, .014, (px, 1.42, Z0 + .082), M('#e6d8b2', 'flat', rough=.25), 'z', 40); cyl(.022, .016, (px, 1.42, Z0 + .088), O, 'z')
    for i in range(10): a = i * .55 + .4; cyl(.0075, .004, (px + .037 * math.cos(a), 1.42 + .037 * math.sin(a), Z0 + .0895), M('#3a1a0c', 'flat', rough=.4), 'z', 14)
    box(.215, .030, .036, (px, 1.535, Z0 + .115), O, bevel=.012, seg=3); [lathe([(0, 0), (.026, 0), (.029, .01), (.025, .035), (0, .04)], (px + s * .09, 1.535, Z0 + .118), O, (0, -1, .1), 28, angle=60) for s in (-1, 1)]; tube([(px - .09, 1.50, Z0 + .11)] + [(px - .09 + .012 * math.cos(t * 2.2) + .0016 * t, 1.44 - t * .009 + .00003 * t * t * 3, Z0 + .07 + .012 * math.sin(t * 2.2)) for t in range(34)], .0028, M('#7a2c0a', 'flat', rough=.4), 6, 3)
    # sunburst clock
    cx, cy = 1.85, 2.05; BR = M('#b9893a', 'steel', metal=1, rough=.25, grime=.1)
    for i in range(24): a = i * math.pi / 12; l = .20 if i % 2 else .27; rod((cx + .09 * math.cos(a), cy + .09 * math.sin(a), Z0 + .03), (cx + l * math.cos(a), cy + l * math.sin(a), Z0 + .03), .0055, BR, 8, r2=.002)
    cyl(.10, .03, (cx, cy, Z0 + .03), M('#ecdcb6', 'flat', rough=.5), 'z', 56); torus(.10, .008, (cx, cy, Z0 + .045), BR, 'z', 56)

def outside():
    # a strip of yard, a paling fence and a tank, enough to light the shed from
    G = M('#7b7a45', 'flat', rough=1, kind='grass'); box(6, .02, 30, (X0 - 12, -.02, 0), G, bevel=0, grp='out')

def build():
    floor(); walls(); skin(); window(); roof(); door(); lamps(); bench(); tins(); corner(); clutter(); hoist(); stereo(); outside()
