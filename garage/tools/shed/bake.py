"""python bake.py WORKDIR [light] : unwrap the shed, bake the light that falls on it, and save everything the game needs.
Without 'light' only the shapes are written again. Takes about half an hour with 'light' on four processor cores."""
import sys, os, time; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import bpy, bmesh, math, numpy as np
bpy.ops.wm.read_factory_settings(use_empty=True)
import kit, room, light
from denoise import denoise
from mathutils import Vector, Matrix
W = sys.argv[1]; LIGHT = 'light' in sys.argv; N = int(os.environ.get('SIZE', 4096)); SPP = int(os.environ.get('N', 160)); t0 = time.time()
def log(*a): print('%5.0fs' % (time.time() - t0), *a, flush=True)
SOFT = {'walls', 'props', 'roof', 'skylight'}          # what gets its light from the map; the rest takes it from the probes
room.build(); light.setup(); S = bpy.context.scene; log('objects', len(kit.OBJS))

# ---- one mesh of everything that is lit by the map, unwrapped with every texel the same size
soft = [(o, m) for o, m in kit.OBJS if o['grp'] in SOFT]
def unwrap():
    bpy.ops.object.select_all(action='DESELECT')
    for o, m in soft:
        me = o.data; uv = me.uv_layers.new(name='lm'); me.uv_layers.active = uv; uv.active_render = True
        if o['grp'] in ('walls', 'roof', 'skylight'):   # seen flat on, in one piece
            n = len(me.loops); vi = np.empty(n, 'i4'); me.loops.foreach_get('vertex_index', vi); co = np.empty(len(me.vertices) * 3, 'f4'); me.vertices.foreach_get('co', co); co = co.reshape(-1, 3)[vi]; nr = np.zeros(len(me.polygons) * 3, 'f4'); me.polygons.foreach_get('normal', nr); ar = np.empty(len(me.polygons), 'f4'); me.polygons.foreach_get('area', ar); nn = np.abs((nr.reshape(-1, 3) * ar[:, None])).sum(0); k = int(nn.argmax())
            if o['grp'] == 'walls' and o.name.startswith('box'): k = 2
            a = [i for i in range(3) if i != k]; uv.data.foreach_set('uv', (co[:, a] * 0.02).ravel().astype('f4'))
        o.select_set(True)
    bpy.context.view_layer.objects.active = soft[0][0]
    sm = [o for o, m in soft if o['grp'] == 'props']
    bpy.ops.object.select_all(action='DESELECT'); [o.select_set(True) for o in sm]; bpy.context.view_layer.objects.active = sm[0]
    bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT'); bpy.ops.uv.smart_project(angle_limit=math.radians(62), island_margin=0, correct_aspect=False, scale_to_bounds=False); bpy.ops.object.mode_set(mode='OBJECT'); log('unwrapped')
    # back to real metres, each object by the ratio of its area on the map to its area in the room
    for o, m in soft:
        me = o.data; uv = me.uv_layers['lm']; n = len(me.loops); q = np.empty(n * 2, 'f4'); uv.data.foreach_get('uv', q); q = q.reshape(-1, 2); me.calc_loop_triangles(); T = np.empty(len(me.loop_triangles) * 3, 'i4'); me.loop_triangles.foreach_get('loops', T); T = T.reshape(-1, 3); a = q[T]; A2 = np.abs(np.cross(np.pad(a[:, 1] - a[:, 0], ((0, 0), (0, 1))), np.pad(a[:, 2] - a[:, 0], ((0, 0), (0, 1))))[:, 2]).sum() / 2; ar = np.empty(len(me.loop_triangles), 'f4'); me.loop_triangles.foreach_get('area', ar); A3 = ar.sum()
        k = math.sqrt(A3 / max(A2, 1e-12)) * o['lm'] * 0.02
        if o['grp'] in ('walls', 'roof', 'skylight'): k = o['lm']
        uv.data.foreach_set('uv', (q * k).ravel().astype('f4'))
    bpy.ops.object.select_all(action='DESELECT'); [o.select_set(True) for o, m in soft]; bpy.context.view_layer.objects.active = soft[0][0]; bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT'); bpy.ops.uv.select_all(action='SELECT')
    bpy.ops.uv.pack_islands(udim_source='CLOSEST_UDIM', rotate=True, rotate_method='CARDINAL', scale=True, margin_method='FRACTION', margin=1.6 / N, shape_method='AABB'); bpy.ops.object.mode_set(mode='OBJECT'); log('packed')
unwrap()

def raster():
    """which texels are used, and how much of the map that is"""
    from PIL import Image, ImageDraw
    im = Image.new('L', (1024, 1024)); d = ImageDraw.Draw(im)
    for o, m in soft:
        me = o.data; q = np.empty(len(me.loops) * 2, 'f4'); me.uv_layers['lm'].data.foreach_get('uv', q); q = q.reshape(-1, 2) * 1024
        for p in me.polygons: d.polygon([tuple(q[i]) for i in p.loop_indices], fill=255)
    a = np.asarray(im); im.save(W + '/lm_use.png'); log('map used %.0f%%' % (100 * (a > 0).mean()))
raster()
o, m = soft[0]; me = o.data; T = me.loops; l0 = np.array([me.uv_layers['lm'].data[i].uv for i in me.polygons[10].loop_indices]); log('texels per metre about %.0f' % (N * np.linalg.norm(l0[1] - l0[0]) / (me.vertices[me.loops[me.polygons[10].loop_indices[1]].vertex_index].co - me.vertices[me.loops[me.polygons[10].loop_indices[0]].vertex_index].co).length))

# ---- the shapes, packed small: see mesh() in js/30_shed.js for how they are read
def shapes():
    out = []
    for grp in ('floor', 'walls', 'props', 'roof', 'skylight', 'glass', 'glow', 'leaf', 'out', 'hide'):
        P, Nn, U, L2, C, D, I = [], [], [], [], [], [], []; base = 0
        for o, m in kit.OBJS:
            if o['grp'] != grp: continue
            me = o.data; me.calc_loop_triangles(); n = len(me.loops); vi = np.empty(n, 'i4'); me.loops.foreach_get('vertex_index', vi); co = np.empty(len(me.vertices) * 3, 'f4'); me.vertices.foreach_get('co', co); co = co.reshape(-1, 3); M_ = np.array(o.matrix_world); p = (co @ M_[:3, :3].T + M_[:3, 3])[vi]
            nr = np.array([c.vector for c in me.corner_normals], 'f4') @ np.linalg.inv(M_[:3, :3]); nr /= np.maximum(np.linalg.norm(nr, axis=1, keepdims=True), 1e-9)
            u = np.zeros(n * 2, 'f4'); me.uv_layers['tile'].data.foreach_get('uv', u); u = u.reshape(-1, 2); rs = np.random.default_rng(len(P) + 7).random(2) * 1.7 if grp in ('props', 'roof') or o.name.startswith('box') else 0; u = u + rs
            l = np.zeros(n * 2, 'f4'); ('lm' in me.uv_layers) and me.uv_layers['lm'].data.foreach_get('uv', l); l = l.reshape(-1, 2); T = np.empty(len(me.loop_triangles) * 3, 'i4'); me.loop_triangles.foreach_get('loops', T)
            key = np.concatenate([np.round(p * 20000), np.round(nr * 120), np.round(u * 4000), np.round(l * 65535)], 1).astype('i8'); _, first, inv = np.unique(key, axis=0, return_index=True, return_inverse=True); inv = inv.ravel()
            k = len(first); P.append(p[first]); Nn.append(nr[first]); U.append(u[first]); L2.append(l[first]); I.append(inv[T] + base); base += k
            c = [min(255, round(255 * math.sqrt(x))) for x in m.col]; C.append(np.tile(np.array([*c, kit.LAYERS.index(m.layer)], 'u1'), (k, 1))); D.append(np.tile(np.array([round(255 * m.metal), round(255 * m.rough), round(255 * m.grime), {'': 0, 'wall': 1, 'peg': 2, 'leaf': 3, 'floor': 4, 'apron': 5, 'grass': 6}.get(m.kind, 0)], 'u1'), (k, 1)))
        if not P: continue
        P, Nn, U, L2, C, D, I = [np.concatenate(x) for x in (P, Nn, U, L2, C, D, I)]; lo, hi = P.min(0), P.max(0); sz = np.maximum(hi - lo, 1e-6)
        q = np.zeros((len(P), 4), '<u2'); q[:, :3] = np.round((P - lo) / sz * 65535); nn = np.zeros((len(P), 4), 'i1'); nn[:, :3] = np.round(Nn * 127); uu = np.clip(np.round(U * 2048), -32768, 32767).astype('<i2'); ll = np.round(np.clip(L2, 0, 1) * 65535).astype('<u2')
        out.append((grp, lo, sz, q, nn, uu, ll, C, D, I.astype('<u4'))); log(grp, len(P), 'points', len(I) // 3, 'triangles')
    import json; head, body, at = [], b'', 0
    for grp, lo, sz, *A in out:
        h = {'n': grp, 'lo': lo.round(5).tolist(), 'sz': sz.round(5).tolist(), 'v': len(A[0]), 'i': len(A[-1]), 'at': []}
        for a in A: b = a.tobytes(); h['at'].append(len(body)); body += b + b'\0' * (-len(b) % 4)
        head.append(h)
    import gzip; open(W + '/shed.bin', 'wb').write(body); json.dump(head, open(W + '/shed.json', 'w'), separators=(',', ':')); log('shed.bin', len(body) // 1024, 'KB, squeezed', len(gzip.compress(body, 6)) // 1024, 'KB')
shapes()
if not LIGHT: sys.exit()

# ---- the light
def target(name, w, h, objs):
    im = bpy.data.images.new(name, w, h, alpha=True, float_buffer=True); im.colorspace_settings.name = 'Non-Color'; seen = set()
    for o in objs:
        for s in o.material_slots:
            b = s.material
            if b.name in seen: continue
            seen.add(b.name); nt = b.node_tree; x = nt.nodes.get('BAKE') or nt.nodes.new('ShaderNodeTexImage'); x.name = 'BAKE'; x.image = im; nt.nodes.active = x
    return im
def bake(im, o, direct, spp):
    S.cycles.samples = spp; S.cycles.use_denoising = False; S.cycles.use_adaptive_sampling = False; B = S.render.bake; B.use_pass_direct, B.use_pass_indirect, B.use_pass_color = direct, True, False; B.margin = 0; B.use_clear = True; B.target = 'IMAGE_TEXTURES'
    bpy.ops.object.select_all(action='DESELECT'); o.select_set(True); bpy.context.view_layer.objects.active = o; bpy.ops.object.bake(type='DIFFUSE', use_clear=True, margin=0); w, h = im.size; a = np.empty(w * h * 4, 'f4'); im.pixels.foreach_get(a); return a.reshape(h, w, 4).copy()
def fill(a, passes):
    """spread the light a little past the edge of every piece, so that no dark line shows at the joins"""
    c, k = a[..., :3].copy(), (a[..., 3] > 0.5)
    for _ in range(passes):
        s, n = np.zeros_like(c), np.zeros(k.shape, 'f4')
        for dy, dx in ((0, 1), (0, -1), (1, 0), (-1, 0), (1, 1), (1, -1), (-1, 1), (-1, -1)): r = np.roll(k, (dy, dx), (0, 1)); s += np.roll(c, (dy, dx), (0, 1)) * r[..., None]; n += r
        new = ~k & (n > 0); c[new] = s[new] / n[new][:, None]; k = k | new
    c[~k] = c[k].mean(0) if k.any() else 0; return c
sunlamp = bpy.data.objects['sun']; bgw = S.world.node_tree.nodes['Background'].inputs[1]; glows = [x for b in bpy.data.materials for x in b.node_tree.nodes if x.type == 'EMISSION']; G = [x.inputs[1].default_value for x in glows]; sky = bgw.default_value
def only(sun): sunlamp.hide_render = not sun; bgw.default_value = 0 if sun else sky; [setattr(x.inputs[1], 'default_value', 0 if sun else g) for x, g in zip(glows, G)]
CAR = '/tmp/gfx/shed/car.bin' if not os.environ.get('CAR') else os.environ['CAR']; LIFT = 1.65
def both(im, o, spp):
    only(True); a = bake(im, o, False, spp); only(False); b = bake(im, o, True, spp); sunlamp.hide_render = False; bgw.default_value = sky; a[..., :3] += b[..., :3]; return a
# the probes first: small round pictures of the room from a grid of places, with the car away
NX, NY, NZ = 12, 5, 9; lo, hi = np.array([-4.3, 0.0, -3.5]), np.array([4.4, 3.35, 3.5])
def probes():
    c = bpy.data.cameras.new('p'); o = bpy.data.objects.new('p', c); S.collection.objects.link(o); S.camera = o; c.type = 'PANO'; c.panorama_type = 'EQUIRECTANGULAR'; c.clip_start = 0.01; w, h = 48, 24; S.render.resolution_x, S.render.resolution_y, S.render.resolution_percentage = w, h, 100; S.cycles.samples = 256; S.render.use_persistent_data = True; S.render.image_settings.file_format = 'OPEN_EXR'; S.render.image_settings.color_depth = '32'; S.cycles.use_denoising = False; sunlamp.hide_render = False
    o.matrix_world = Matrix(((0, 0, -1), (0, 1, 0), (1, 0, 0))).to_4x4(); th = (np.arange(h) + .5) / h * np.pi - np.pi / 2; ph = (np.arange(w) + .5) / w * 2 * np.pi - np.pi; PH, TH = np.meshgrid(ph, th); dc = np.stack([np.cos(TH) * np.sin(PH), np.sin(TH), -np.cos(TH) * np.cos(PH)], -1); D = dc @ np.array(o.matrix_world)[:3, :3].T; dw = np.cos(TH) * (np.pi / h) * (2 * np.pi / w)
    x, y, z = D[..., 0], D[..., 1], D[..., 2]; Y = np.stack([np.full_like(x, .282095), .488603 * y, .488603 * z, .488603 * x, 1.092548 * x * y, 1.092548 * y * z, .315392 * (3 * z * z - 1), 1.092548 * x * z, .546274 * (x * x - y * y)], -1); R = np.zeros((NZ, NY, NX, 9, 3), 'f4'); M0 = o.matrix_world.to_3x3().to_4x4()
    for k in range(NZ):
        for j in range(NY):
            for i in range(NX):
                p = lo + (np.array([i, j, k]) + .5) / (NX, NY, NZ) * (hi - lo); o.matrix_world = Matrix.Translation(Vector(p.tolist())) @ M0; f = W + '/p.exr'; S.render.filepath = f; bpy.ops.render.render(write_still=True); im = bpy.data.images.load(f, check_existing=False); a = np.empty(w * h * 4, 'f4'); im.pixels.foreach_get(a); bpy.data.images.remove(im); a = np.minimum(a.reshape(h, w, 4)[..., :3], 60); R[k, j, i] = np.einsum('hwb,hwc,hw->bc', Y, a, dw)
        log('probes', k + 1, 'of', NZ)
    np.save(W + '/probes.npy', R); S.render.use_persistent_data = False
if 'noprobes' not in sys.argv: probes()
# the floor twice: with the car down, and up in the air
fl = next(o for o, m in kit.OBJS if o['grp'] == 'floor'); me = fl.data; uv = me.uv_layers.new(name='lm'); me.uv_layers.active = uv; uv.active_render = True
for l in me.loops: c = me.vertices[l.vertex_index].co; uv.data[l.index].uv = (c.x / 8.7 + .5, c.z / 7 + .5)
car = light.car(CAR); fi = target('floor', 1536, 1236, [fl])
for k, y in (('down', 0), ('up', LIFT)): car.location.y = y; bpy.context.view_layer.update(); a = both(fi, fl, SPP * 2); np.save(W + f'/floor_{k}.npy', denoise(fill(a, 2)).astype('f2')); log('floor', k)
car.location.y = 0
# then everything else, as one thing
bpy.ops.object.select_all(action='DESELECT'); objs = [o for o, m in soft]
for o in objs: o.data.uv_layers.active = o.data.uv_layers['lm']; o.data.uv_layers['lm'].active_render = True; o.select_set(True)
bpy.context.view_layer.objects.active = objs[0]; bpy.ops.object.join(); one = bpy.context.view_layer.objects.active; one.data.uv_layers.active = one.data.uv_layers['lm']; one.data.uv_layers['lm'].active_render = True; wi = target('walls', N, N, [one])
a = both(wi, one, SPP); np.save(W + '/walls_raw.npy', a.astype('f2')); log('baked'); np.save(W + '/walls.npy', denoise(fill(a, 6)).astype('f2')); log('done')
