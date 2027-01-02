"""python surfaces.py SCANS ENVIRO OUT : the surface stack. Each layer becomes one picture: the slope of the surface in red and
green, how dull it is in blue, and a second grey picture for how light or dark it is round its own colour. The game lays them
over every thing in the shed, from all sides, and colours them.
SCANS is the folder package/Textures of com.mavrodiev.asset-library 1.4.0, ENVIRO the folder package/asset of
aframe-enviropacks 0.10.0 (both from npm); every scan used is CC0, from ambientCG and Poly Haven."""
import sys, os, numpy as np
from PIL import Image
from scipy import ndimage as nd
S, E, O = sys.argv[1:4]; N = 1024; os.makedirs(O, exist_ok=True); rng = np.random.default_rng(1978)
def rd(p, n=N, mode='RGB'): return np.asarray(Image.open(p).convert(mode).resize((n, n), Image.LANCZOS)).astype('f4') / 255
def A(name, k=None): return f'{S}/ambientCG/{name}/{name}_1K-JPG_{k}.jpg' if k else f'{S}/ambientCG/{name}'
def lum(c): return c @ np.array([0.30, 0.59, 0.11], 'f4')
def blur(a, s): return nd.gaussian_filter(a, s, mode='wrap')
def flat(l, s=90, k=1.0): b = blur(l, s); return l / np.maximum(b, 1e-3) * (1 - k) * l.mean() / l.mean() + k * l / np.maximum(b, 1e-3) if k < 1 else l / np.maximum(b, 1e-3)
def slope(h, k): gy, gx = np.gradient(np.pad(h, 1, mode='wrap')); return np.stack([-gx[1:-1, 1:-1] * k, gy[1:-1, 1:-1] * k], -1)
def noise(cells, n=N, seed=0):
    r = np.random.default_rng(seed); g = r.random((cells, cells)); return nd.zoom(np.pad(g, 3, mode='wrap'), (n / cells), order=3)[int(3 * n / cells):int(3 * n / cells) + n, int(3 * n / cells):int(3 * n / cells) + n].astype('f4')
def white(s, seed=0): w = blur(np.random.default_rng(seed).standard_normal((N, N)).astype('f4'), s); return w / w.std()
def smooth(metal): return np.asarray(Image.open(metal).convert('RGBA').resize((N, N), Image.LANCZOS)).astype('f4')[..., 3] / 255
def save(name, nxy, rough, l):
    """nxy slopes round 0, rough: change of dullness round 0 (-.5..+.5), l: lightness round 1"""
    a = np.stack([0.5 + 0.5 * np.clip(nxy[..., 0], -1, 1), 0.5 + 0.5 * np.clip(nxy[..., 1], -1, 1), np.clip(0.5 + rough, 0, 1)], -1); Image.fromarray((a * 255 + .5).astype('u1')).save(f'{O}/{name}_n.jpg', quality=86, subsampling=0)
    Image.fromarray((np.clip(l * 0.5, 0, 1) * 255 + .5).astype('u1')).save(f'{O}/{name}_l.jpg', quality=84); print(name, os.path.getsize(f'{O}/{name}_n.jpg') // 1024, os.path.getsize(f'{O}/{name}_l.jpg') // 1024, 'KB')
def scan(name, src, k=1.0, lk=1.0, rk=1.0, rot=False, fl=90):
    c = lum(rd(A(src, 'Color'))); n = rd(A(src, 'NormalGL')); xy = (n[..., :2] - 0.5) * 2 * k; ro = 1 - smooth(f'{A(src)}/{src}_MetallicSmoothness.png'); l = 1 + (flat(c, fl) - 1) * lk
    if rot: xy = np.rot90(xy)[..., ::-1] * np.array([-1, 1]); l = np.rot90(l); ro = np.rot90(ro)
    save(name, xy, (ro - ro.mean()) * rk, l)
def scratches(n, seed, lo=40, hi=400):
    from PIL import ImageDraw
    r = np.random.default_rng(seed); im = Image.new('L', (N * 2, N * 2), 0); d = ImageDraw.Draw(im)
    for _ in range(n):
        x, y, a, L = r.random() * N * 2, r.random() * N * 2, r.normal(0, .9), r.uniform(lo, hi)
        for ox in (-2 * N, 0, 2 * N):
            for oy in (-2 * N, 0, 2 * N): d.line([x + ox, y + oy, x + ox + L * np.cos(a), y + oy + L * np.sin(a)], fill=int(r.uniform(60, 255)), width=1)
    return np.asarray(im.resize((N, N), Image.BOX)).astype('f4') / 255

save('flat', slope(white(2.2, 1), 0.012), 0.10 * (blur(white(1, 2), 14) * 6) * .25 + 0.16 * scratches(500, 3), 1 + 0.02 * blur(white(1, 4), 30) * 20 * .3)
# machined steel: brushed scan plus handling scratches
b = lum(rd(A('Metal009', 'Color'))); bn = (rd(A('Metal009', 'NormalGL'))[..., :2] - .5) * 2; sc = scratches(900, 5); save('steel', bn * 0.9 + slope(sc, 0.35), 0.5 * (flat(b) - 1) + 0.22 * sc + .12 * blur(white(1, 6), 20) * 5, 1 + 0.9 * (flat(b) - 1) - 0.15 * sc)
# sand-cast metal: fine hard grain over soft lumps, the odd pit
g = white(1.15, 7) * .55 + white(2.4, 8) * .6 + white(6, 9) * .5; pit = np.clip(white(2.2, 10) - 2.3, 0, 1.2); save('cast', slope(g * .5 - pit * 2, 0.42), 0.10 * np.clip(-g, -1, 1) + .3 * pit, 1 + .055 * np.clip(g, -2, 2) - .35 * pit)
# workshop paint: orange peel, chips down to grey, a little dust
pe = white(5.5, 11) + .5 * white(11, 12); w = lum(rd(A('Metal041A', 'Color'))); sc = scratches(260, 13, 20, 160); save('paint', slope(pe, .030) + slope(sc, .16), .10 * (flat(w) - 1) * 3 + .20 * sc + .05 * blur(white(1, 14), 24) * 6, 1 + .5 * (flat(w) - 1) + .05 * sc)
scan('plastic', 'Plastic010', .8, .6, .8); scan('rubber', 'Rubber004', .75, .45, .6); scan('cloth', 'Fabric019', .9, .8, .5); scan('carpet', 'Carpet011', 1.0, .9, .4); scan('wood', 'Wood048', .8, .95, .9); scan('concrete', 'Concrete034', .9, 1.0, 1.0, fl=200)
# vinyl: leather grain from cells
pts = np.random.default_rng(15).random((2600, 2)) * N; from scipy.spatial import cKDTree
T = cKDTree(np.concatenate([pts + np.array([a, b_]) * N for a in (-1, 0, 1) for b_ in (-1, 0, 1)])); yy, xx = np.mgrid[0:N, 0:N]; q = np.stack([xx + 5 * white(9, 16), yy + 5 * white(9, 17)], -1).reshape(-1, 2); D, _ = T.query(q, k=2, workers=-1); e = np.clip((D[:, 1] - D[:, 0]).reshape(N, N) / 7.5, 0, 1); h = blur((e ** .6).astype('f4'), .9); save('vinyl', slope(h, .55), .10 * (1 - h) - .03, 1 - .16 * (1 - h))
# galvanised iron: spangle, white bloom and the start of rust
idx = cKDTree(np.concatenate([pts[:900] + np.array([a, b_]) * N for a in (-1, 0, 1) for b_ in (-1, 0, 1)])).query(q, workers=-1)[1].reshape(N, N) % 900; sp = np.random.default_rng(18).random(900)[idx].astype('f4'); r20 = lum(rd(A('Rock020', 'Color'))); st = np.clip(blur(white(1, 19), 34) * 34 * .75 - .55, 0, 1.3); save('galv', slope(blur(sp, 1.1), .10) + slope(st * r20, .5), .16 * (sp - .5) + .25 * st, 1 + .20 * (sp - .5) - .28 * st * (1.6 - r20))
# cardboard: flutes
c = white(1.0, 20) * .5 + nd.gaussian_filter(np.random.default_rng(21).standard_normal((N, N)), (1, 26), mode='wrap').astype('f4') * 3.2; fl = np.sin(np.arange(N) / N * 2 * np.pi * 56)[:, None] * np.ones((1, N)); save('card', slope(c * .3 + fl * .35, .22), .04 * c, 1 + .035 * c + .018 * fl)
# rust
r = rd(A('Rock020', 'Color')); n = (rd(A('Rock020', 'NormalGL'))[..., :2] - .5) * 2; save('rust', n * .8, .15 * (1 - flat(lum(r))), 1 + .7 * (flat(lum(r)) - 1))
# the face of a painted block: plaster scan, roller marks, pinholes
P = f'{S}/PolyHaven/plaster_grey_04/plaster_grey_04'; c = lum(rd(P + '_diff_1k.jpg')); n = (rd(P + '_nor_gl_1k.jpg')[..., :2] - .5) * 2; h = white(3, 22) * .5 + white(1.3, 23) * .4; pin = np.clip(white(1.8, 24) - 2.5, 0, 1); save('block', n * .9 + slope(h - pin * 4, .10), .12 * (1 - flat(c)) * 2, 1 + .75 * (flat(c, 160) - 1) - .25 * pin)
# boards: two scans of planks, taken along the grain
c = lum(rd(f'{E}/Wood027_2K-JPG/Wood027_2K_Color.jpg')); n = (rd(f'{E}/Wood027_2K-JPG/Wood027_2K_Normal.jpg')[..., :2] - .5) * 2; ro = lum(rd(f'{E}/Wood027_2K-JPG/Wood027_2K_Roughness.jpg')); k = lum(rd(A('PaintedWood009C', 'Color'))); save('board', n * 1.0 + slope(flat(k), .8), (ro - ro.mean()) * 1.0, 1 + .9 * (flat(c) - 1) + .55 * (flat(k) - 1))
print('total', sum(os.path.getsize(f'{O}/{f}') for f in os.listdir(O)) // 1024, 'KB')
