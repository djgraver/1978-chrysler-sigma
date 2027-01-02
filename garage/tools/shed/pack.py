"""python pack.py WORKDIR SURFACES DECALS OUT : turn what bake.py made into the small files the game loads (garage/art)."""
import sys, os, json, gzip, base64, math, shutil, numpy as np
from PIL import Image, ImageDraw, ImageFilter
W, SURF, DEC, OUT = sys.argv[1:5]; os.makedirs(OUT + '/surf', exist_ok=True); rng = np.random.default_rng(7)
K, V = 40.0, math.log2(1 + 24 * 40.0)
def light(name, out, q=92):
    """the light in a picture: on a curve, so that the dark corners keep their steps; a grain of noise hides what steps are left"""
    f = f'{W}/{name}.npy'
    if not os.path.exists(f): print('no', f); return
    a = np.load(f).astype('f4'); a = np.log2(1 + np.clip(a, 0, 24) * K) / V * 255 + rng.random(a.shape[:2])[..., None] - 0.5; Image.fromarray(np.clip(np.round(a), 0, 255).astype('u1')).save(f'{OUT}/{out}.jpg', quality=q, subsampling=0, optimize=True); print(out, a.shape, os.path.getsize(f'{OUT}/{out}.jpg') // 1024, 'KB')
light('walls', 'light_walls'); light('floor_down', 'light_floor_down', 90); light('floor_up', 'light_floor_up', 90)
if 'light' in sys.argv[5:]: sys.exit()
# shapes and probes as one script: numbers must arrive exactly as they left, which a picture read back from a canvas does not promise
P = np.load(W + '/probes.npy').astype('f4')[..., :4, :].reshape(-1, 4, 3)            # [place][order][rgb]
c = np.stack([P[:, 0, 0], P[:, 0, 1], P[:, 0, 2], P[:, 1, 0], P[:, 1, 1], P[:, 1, 2], P[:, 2, 0], P[:, 2, 1], P[:, 2, 2], P[:, 3, 0], P[:, 3, 1], P[:, 3, 2]], 1).astype('<f2')
b64 = lambda b: base64.b64encode(gzip.compress(b, 9)).decode()
open(OUT + '/shed.js', 'w').write('/* Made by garage/tools/shed/pack.py: the shapes of the shed and the light at ' + str(len(c)) + ' places in it. */\nconst SHED_DATA = { head: ' + open(W + '/shed.json').read() + ', body: "' + b64(open(W + '/shed.bin', 'rb').read()) + '", probes: "' + b64(c.tobytes()) + '" };\n'); print('shed.js', os.path.getsize(OUT + '/shed.js') // 1024, 'KB')
for f in sorted(os.listdir(SURF)):
    if f.endswith('.jpg') and 'sheet' not in f: shutil.copy(SURF + '/' + f, OUT + '/surf/' + f)

# ---- the floor: what forty years of cars have done to it. red, green, blue are the colour; the second picture is how dull (red) and how high (green) it is
S = 2048 / 8.7; w, h = 2048, int(round(7 * S)); X = lambda x: (x + 4.3) * S; Z = lambda z: (z + 3.5) * S
def noise(n, seed):
    r = np.random.default_rng(seed); im = Image.fromarray((r.random((max(2, int(n * h / w)) + 3, n + 3)) * 255).astype('u1')); return np.asarray(im.resize((w, h), Image.BICUBIC), 'f4') / 255 - 0.5
def decal(f, size, at, rot, flip=False):
    im = Image.open(f'{DEC}/{f}.png'); a = im.convert('RGBA').split()[3] if im.mode != 'L' else im; a = a.resize((int(size[0] * S), int(size[1] * S)), Image.LANCZOS)
    if flip: a = a.transpose(Image.FLIP_LEFT_RIGHT)
    a = a.rotate(rot, expand=True, resample=Image.BICUBIC); m = Image.new('L', (w, h)); m.paste(a, (int(X(at[0]) - a.width / 2), int(Z(at[1]) - a.height / 2))); return np.asarray(m, 'f4') / 255
col = np.ones((h, w, 3), 'f4') * np.array([0.335, 0.300, 0.255]); n = noise(5, 1) * .5 + noise(14, 2) * .35 + noise(60, 3) * .2 + noise(400, 4) * .12; col *= (1 + n * .55)[..., None]; col += (noise(9, 5) * .04)[..., None] * np.array([1, .6, .1]); rough = 0.50 + noise(12, 6) * .25 + noise(90, 7) * .12; high = np.full((h, w), .5, 'f4')
def dark(m, c, k, r=None):
    global col, rough; m = np.clip(m * k, 0, 1)[..., None]; col = col * (1 - m) + np.array(c) * m
    if r is not None: rough = rough * (1 - m[..., 0]) + r * m[..., 0]
# bays and saw cuts
d = Image.new('L', (w * 2, h * 2)); g = ImageDraw.Draw(d)
for x in (-1.45, 1.55): g.line([(X(x) * 2, 0), (X(x) * 2, h * 2)], fill=255, width=7)
g.line([(0, Z(0.02) * 2), (w * 2, Z(0.02) * 2)], fill=255, width=7); cut = np.asarray(d.resize((w, h), Image.LANCZOS), 'f4') / 255; dark(cut, (.035, .03, .024), .95, .85); high -= cut * .5
halo = np.asarray(Image.fromarray((cut * 255).astype('u1')).filter(ImageFilter.GaussianBlur(9)), 'f4') / 255; dark(halo * np.clip(.6 + noise(30, 8) * 2, 0, 1), (.10, .08, .06), 1.2)
# the yellow line round the bay, worn through where the wheels go
d = Image.new('L', (w, h)); g = ImageDraw.Draw(d); g.rectangle([X(-2.55), Z(-1.62), X(2.45), Z(1.62)], outline=255, width=int(.075 * S)); wear = np.clip(1.05 + noise(40, 9) * 1.9 + noise(220, 10) * 1.9 + noise(8, 11) * 1.2, 0, 1); dark(np.asarray(d, 'f4') / 255 * wear, (.52, .33, .035), .85, .42)
# tyre marks in from the door, oil where engines stand, cracks
for z, k in ((-.66, .55), (.66, .5), (-.72, .35), (.60, .3)):
    for j in range(4): dark(decal('T_Decal_Tyre-Marks', (.9, 2.1), (-3.5 + j * 1.15, z + .34), 90 + (k - .4) * 8, j % 2), (.03, .028, .026), k * (.8 - j * .15), .40)
for f, s, at, r, k in (('T_Decal_Oil-Stain', .46, (1.28, .08), 20, .62), ('T_Decal_Oil-Stain', .24, (.82, -.22), 200, .7), ('T_Decal_Oil-Stain', .15, (1.62, .30), 80, .7), ('T_Decal_Oil-Stain', .13, (.35, .1), 10, .6), ('T_Decal_Oil-Stain', .30, (-1.5, .02), 120, .45), ('T_Decal_Oil-Stain', .2, (2.9, -2.1), 300, .5), ('T_Decal_Oil-Stain', .11, (.1, -2.3), 30, .6), ('T_Decal_Oil-Stain', .34, (-3.3, -2.3), 70, .5)):
    m = decal(f, (s, s), at, r); dark(m, (.022, .018, .014), k, .30); b = np.asarray(Image.fromarray((m * 255).astype('u1')).filter(ImageFilter.GaussianBlur(s * 60)), 'f4') / 255; dark(b, (.09, .07, .05), .55, .42)
for s, at, r, k in ((1.9, (1.0, .3), 0, .30), (1.5, (-1.2, -.6), 70, .25), (1.3, (2.6, 1.6), 150, .22), (1.2, (-3.3, 1.9), 220, .28), (1.6, (.6, -2.2), 20, .25), (.8, (-3.6, -2.6), 20, .5)): dark(decal('T_Decal_Stain', (s, s), at, r), (.10, .070, .045), k, .45)
for s, at, r, k in ((1.3, (-2.1, 1.5), 0, .75), (1.1, (3.1, -.6), 130, .6), (1.5, (.4, 2.3), 250, .6)): m = decal('T_Decal_Crack', (s, s), at, r); dark(m, (.04, .032, .025), k, .9); high -= m * .4
for s, at, r in ((1.6, (-3.5, -.1), 10), (.9, (-3.9, 1.1), 90)): m = decal('T_Decal_Puddle-Mask', (s, s * .8), at, r) * np.clip(.7 + noise(50, 12), 0, 1); m = np.asarray(Image.fromarray((m * 255).astype('u1')).filter(ImageFilter.GaussianBlur(3)), 'f4') / 255; dark(m, (.14, .12, .10), .45, .10); high += m * .3
# grit spat against the walls, and paint drips
edge = np.minimum.reduce([np.tile(np.arange(w) / S, (h, 1)), np.tile((w - np.arange(w)) / S, (h, 1)), np.tile(np.arange(h)[:, None] / S, (1, w)), np.tile((h - np.arange(h))[:, None] / S, (1, w))]); dark(np.clip(1 - edge / .5, 0, 1) ** 2 * np.clip(.7 + noise(30, 13) * 2, 0, 1), (.085, .066, .048), .9, .8)
for i in range(90): x, z, r = rng.uniform(-4.2, 4.3), rng.uniform(-3.4, 3.4), rng.uniform(.002, .011); c = [(.55, .09, .02), (.5, .47, .4), (.05, .13, .14), (.5, .3, .03)][i % 4]; d = Image.new('L', (w, h)); ImageDraw.Draw(d).ellipse([X(x) - r * S, Z(z) - r * S, X(x) + r * S, Z(z) + r * S], fill=255); dark(np.asarray(d, 'f4') / 255, c, .7)
s = np.clip(col, 0, 1); s = np.where(s <= .0031308, s * 12.92, 1.055 * s ** (1 / 2.4) - .055); Image.fromarray((s * 255 + .5).astype('u1')).save(OUT + '/floor.jpg', quality=90); Image.fromarray(np.stack([np.clip(rough, .05, 1) * 255, np.clip(high, 0, 1) * 255, np.zeros((h, w))], -1).astype('u1')).save(OUT + '/floor_worn.jpg', quality=88); print('floor', os.path.getsize(OUT + '/floor.jpg') // 1024, os.path.getsize(OUT + '/floor_worn.jpg') // 1024, 'KB')
