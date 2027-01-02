"""Make the pictures in tex/ for the simulator.

  python3 -I tools/textures.py <asset-library folder> <enviropacks folder> [surfaces|leaves]

<asset-library folder>: npm package com.mavrodiev.asset-library 1.4.0, unpacked (CC0 sets from Poly Haven and ambientCG; the plants are CC BY)
<enviropacks folder>:   npm package aframe-enviropacks 0.10.0, unpacked (CC0 sets from Poly Haven and ambientCG)

Surfaces: cNN.webp holds the colour divided by its own average, so that the game keeps its own colours and takes only the
variation from the scan (an even surface is 0.25 in linear light). nNN.jpg holds the slope in red and green, roughness in blue.
"""
import glob, math, os, random, sys
import numpy as np
from PIL import Image, ImageDraw
from scipy import ndimage
Image.MAX_IMAGE_PIXELS = None

ML, AE = sys.argv[1], sys.argv[2]
WHAT = sys.argv[3:] or ['surfaces', 'leaves']
OUT = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), 'tex')
N = 1024
P, A, E = os.path.join(ML, 'Textures/PolyHaven'), os.path.join(ML, 'Textures/ambientCG'), os.path.join(AE, 'asset')

def lin(a): return np.where(a <= 0.04045, a / 12.92, ((a + 0.055) / 1.055) ** 2.4)
def srgb(a): a = np.clip(a, 0, 1); return np.where(a <= 0.0031308, a * 12.92, 1.055 * a ** (1 / 2.4) - 0.055)
def load(f, size=N, mode='RGB'):
    im = Image.open(f).convert(mode)
    if im.size != (size, size): im = im.resize((size, size), Image.LANCZOS)
    return np.asarray(im).astype(np.float32) / 255
def find(*pats):
    for p in pats:
        g = sorted(glob.glob(p))
        if g: return g[0]
    return None

# name, folder, how much of the scan's own hue to keep, contrast, how much of the slope to keep, what it is for
SETS = [
    ('asphalt', P + '/clean_asphalt', 0.3, 1.0, 1.0), ('concrete', P + '/plaster_grey_04', 0.5, 0.9, 1.0), ('formwork', A + '/Concrete008', 0.4, 1.0, 1.0),
    ('paint', A + '/PaintedPlaster004', 0.12, 0.8, 1.0), ('brick', A + '/Bricks051', 0.8, 1.0, 1.0), ('boards', E + '/brown_planks_04_2k_jpg', 0.25, 0.8, 1.0),
    ('lawn', P + '/forrest_ground_01', 0.6, 1.0, 1.0), ('drygrass', P + '/leafy_grass', 0.7, 1.0, 1.0), ('litter', E + '/forrest_ground_03_2k_jpg', 0.9, 1.0, 1.0),
    ('dolerite', A + '/Rock020', 0.5, 0.9, 1.0), ('gravel', P + '/rocky_trail', 0.6, 1.0, 1.0), ('sand', P + '/coast_sand_01', 0.8, 1.0, 1.0),
    ('snow', E + '/Snow003_2K-JPG', 1.0, 1.0, 1.0), ('grunge', A + '/Wallpaper002C', 0.4, 1.0, 0.0), ('bark', E + '/bark_brown_02_2k_jpg', 0.7, 0.9, 1.0),
    ('paving', A + '/PavingStones038', 0.5, 1.0, 1.0), ('sandstone', E + '/sandstone_cracks_2k_jpg', 0.9, 1.0, 1.0),
]

def surfaces():
    total = 0
    for i, (name, d, hue, con, nk) in enumerate(SETS):
        col = find(d + '/*diff*', d + '/*[Cc]olor*')
        nor = find(d + '/*nor_gl*', d + '/*NormalGL*', d + '/*_nor_*', d + '/*Normal.jpg')
        rough = find(d + '/*rough*', d + '/*Roughness*')
        smooth = None if rough else find(d + '/*[0-9]_MetallicSmoothness.png', d + '/*t_MetallicSmoothness.png', d + '/*mask_1k.png', d + '/*C_MetallicSmoothness.png', d + '/*MetallicSmoothness.png')
        ao = find(d + '/*_ao_*', d + '/*AmbientOcclusion*', d + '/*_AO_*')
        c = lin(load(col)); L = c @ np.array([0.2126, 0.7152, 0.0722], np.float32)
        ratio = c / c.mean((0, 1)); lr = (L / L.mean())[..., None]
        r = lr + (ratio - lr) * hue
        if name in ('lawn', 'drygrass', 'litter', 'sand', 'concrete', 'paint', 'dolerite', 'sandstone', 'asphalt'):
            # take out slow changes of brightness, which would show as a repeating pattern over a large area
            g = np.asarray(Image.fromarray((np.clip(lr[..., 0], 0, 4) * 63).astype(np.uint8)).resize((16, 16), Image.BOX)).astype(np.float32) / 63
            big = np.zeros((48, 48), np.float32)
            for y in range(3):
                for x in range(3): big[y * 16:y * 16 + 16, x * 16:x * 16 + 16] = g
            big = np.asarray(Image.fromarray(big).resize((3 * N, 3 * N), Image.BICUBIC))[N:2 * N, N:2 * N]
            r = r / np.maximum(big[..., None], 0.2) ** 0.75
        r = np.maximum(r, 0.0) ** con
        if ao: r = r * (0.35 + 0.65 * load(ao, mode='L')[..., None])
        r = r / r.mean()
        Image.fromarray((srgb(r * 0.25) * 255 + 0.5).astype(np.uint8)).save(f'{OUT}/c{i:02d}.webp', quality=80, method=6)
        n = load(nor) if nor and nk else np.full((N, N, 3), 0.5, np.float32)
        if nor and '_nor_2k' in nor or nor and nor.endswith('_Normal.jpg'): n[..., 1] = 1 - n[..., 1]      # these two sets have green pointing down
        if rough: q = load(rough, mode='L')
        elif smooth: q = 1 - np.asarray(Image.open(smooth).convert('RGBA').resize((N, N), Image.LANCZOS)).astype(np.float32)[..., 3] / 255
        else: q = np.full((N, N), 0.8, np.float32)
        n = n - n.mean((0, 1)) + 0.5; out = np.dstack([n[..., 0], n[..., 1], q])
        Image.fromarray((np.clip(out, 0, 1) * 255 + 0.5).astype(np.uint8)).save(f'{OUT}/n{i:02d}.jpg', quality=80, subsampling=0, optimize=True)
        s = [os.path.getsize(f'{OUT}/c{i:02d}.webp') // 1024, os.path.getsize(f'{OUT}/n{i:02d}.jpg') // 1024]; total += sum(s)
        print(i, name, 'rough %.2f' % q.mean(), 'slope', n[..., :2].mean((0, 1)).round(3), s, 'KB', [os.path.basename(f) if f else None for f in (col, nor, rough or smooth, ao)])
    print('total', total, 'KB')

# ---------------------------------------------------------------- leaves
def leaf(d, x, y, ang, L, W, bend, c, back):
    """a sickle-shaped gum leaf: a curved midrib with a dark and a light side"""
    pts, k = [], 14
    px, py, a = x, y, ang
    mid = []
    for i in range(k + 1):
        t = i / k; mid.append((px, py, a)); px += math.cos(a) * L / k; py += math.sin(a) * L / k; a += bend / k
    wd = lambda t: W * (math.sin(math.pi * min(1, t * 1.02) ** 0.62) ** 0.9) * (1 - 0.35 * t)
    lft = [(mx - math.sin(ma) * wd(i / k), my + math.cos(ma) * wd(i / k)) for i, (mx, my, ma) in enumerate(mid)]
    rgt = [(mx + math.sin(ma) * wd(i / k), my - math.cos(ma) * wd(i / k)) for i, (mx, my, ma) in enumerate(mid)]
    m2 = [(mx, my) for mx, my, _ in mid]
    sh = lambda q: tuple(int(max(0, min(255, v * q))) for v in c) + (255,)
    d.polygon(lft + m2[::-1], fill=sh(0.86 if not back else 0.62)); d.polygon(rgt + m2[::-1], fill=sh(1.08 if not back else 0.72))
    d.line(m2, fill=sh(1.28 if not back else 0.85), width=max(1, int(W * 0.14)))

def gum_spray(S, seed):
    R = random.Random(seed); im = Image.new('RGBA', (S, S), (0, 0, 0, 0)); d = ImageDraw.Draw(im)
    greens = [(104, 116, 74), (118, 128, 78), (92, 106, 72), (128, 132, 86), (110, 124, 92), (134, 126, 76)]
    twigs = []
    def twig(x, y, a, L, w, depth):
        n = 12; pts = [(x, y)]
        for i in range(n):
            a += R.uniform(-0.12, 0.12) + 0.05 * math.cos(a)      # twigs sag towards the ground
            x += math.cos(a) * L / n; y += math.sin(a) * L / n; pts.append((x, y))
            if depth < 2 and i > 2 and R.random() < (0.62 if depth == 0 else 0.34): twig(x, y, a + R.choice((-1, 1)) * R.uniform(0.45, 1.1), L * R.uniform(0.34, 0.6), w * 0.55, depth + 1)
            if i > 1: twigs.append((x, y, a, depth))
        d.line(pts, fill=(108, 74, 52, 255), width=max(2, int(w)), joint='curve')
    twig(S * 0.5, S * 0.03, math.pi / 2 + R.uniform(-0.25, 0.25), S * 0.62, S * 0.011, 0)
    R.shuffle(twigs)
    def leaves(back, keep):
        for x, y, a, dep in twigs:
            for _ in range(2):
                if R.random() > keep: continue
                c = R.choice(greens); k = R.uniform(0.86, 1.14); c = tuple(v * k for v in c)
                if R.random() < 0.05: c = (150, 92, 66)
                ang = math.pi / 2 + R.gauss(0, 0.52) + 0.35 * math.cos(a)
                L = S * R.uniform(0.085, 0.15); q = (x + R.uniform(-4, 4), y)
                if not (S * 0.06 < q[0] < S * 0.94 and q[1] + L < S * 0.985): continue
                leaf(d, q[0], q[1], ang, L, L * R.uniform(0.075, 0.115), R.uniform(-0.9, 0.9), c, back)
    leaves(True, 0.55)
    leaves(False, 0.5)
    return im

def fit(im, b, size, rot=0):
    """cut one spray out of a sheet: only the biggest piece in the frame, so that no bits of its neighbours come along"""
    im = im.crop(b); a = np.asarray(im).copy(); lab, n = ndimage.label(ndimage.binary_dilation(a[..., 3] > 20, iterations=3))
    if n > 1: k = np.argmax(np.bincount(lab.ravel())[1:]) + 1; a[lab != k] = 0; im = Image.fromarray(a, 'RGBA')
    if rot: im = im.rotate(rot, expand=True, resample=Image.BICUBIC)
    im = im.crop(im.getbbox()); s = (size - 12) / max(im.size); return im.resize((max(1, round(im.width * s)), max(1, round(im.height * s))), Image.LANCZOS)

def bunch(sprays, S, seed, n, spread, green):
    """several sprays growing from one point, the back ones darker: a full handful of leaves"""
    R = random.Random(seed); o = Image.new('RGBA', (2 * S, 2 * S), (0, 0, 0, 0))
    for i in range(n):
        sp = R.choice(sprays); k = R.uniform(0.55, 0.95); im = sp.resize((round(sp.width * k), round(sp.height * k)), Image.LANCZOS)
        if R.random() < 0.5: im = im.transpose(Image.FLIP_LEFT_RIGHT)
        c = Image.new('RGBA', (2 * S, 2 * S), (0, 0, 0, 0)); c.paste(im, (S - im.width // 2, S - im.height)); c = c.rotate((R.random() + i) / n * 2 * spread - spread if i % 2 else R.uniform(-spread, spread), resample=Image.BICUBIC, center=(S, S))
        a = np.asarray(c).astype(np.float32).copy(); f = 0.62 + 0.5 * i / max(1, n - 1); a[..., :3] *= np.array(green) * f * R.uniform(0.9, 1.1); o.alpha_composite(Image.fromarray(np.clip(a, 0, 255).astype(np.uint8), 'RGBA'))
    o = o.crop(o.getbbox()); s = (S - 12) / max(o.size); return o.resize((round(o.width * s), round(o.height * s)), Image.LANCZOS)

def box(a, r):
    for ax in (0, 1):
        k = 2 * r + 1; pad = [(0, 0)] * a.ndim; pad[ax] = (r + 1, r); c = np.cumsum(np.pad(a, pad, mode='edge').astype(np.float64), axis=ax)
        a = ((c[k:] - c[:-k]) if ax == 0 else (c[:, k:] - c[:, :-k])) / k
    return a.astype(np.float32)

def bleed(im):
    """spread the leaves' colour into the clear part, so that no dark rim shows when the picture is made smaller"""
    a = np.asarray(im).astype(np.float32); rgb, al = a[..., :3], a[..., 3:] / 255; acc, w = rgb * al, al.copy(); out = rgb.copy(); done = al[..., 0] > 0.5
    for r in (2, 5, 12, 30, 80):
        b = box(acc, r); ww = box(w[..., 0], r)
        m = ~done & (ww > 1e-3); out[m] = b[m] / ww[m][:, None]; done |= m
    return Image.fromarray(np.dstack([np.clip(out, 0, 255), a[..., 3]]).astype(np.uint8), 'RGBA')

def leaves():
    """4 by 4 pictures of 512: gum sprays hanging from the top edge; broad leaves, pine and bush growing up from the bottom edge; grass"""
    S = 512; sheet = Image.new('RGBA', (4 * S, 4 * S), (0, 0, 0, 0)); PL = os.path.join(ML, 'Plants')
    def put(im, cx, cy, foot):
        x = cx * S + (S - im.width) // 2; y = cy * S + (S - im.height - 4 if foot else 4); sheet.paste(im, (x, y))
    for i in range(4):
        put(fit(gum_spray(2048, 11 + i * 7), (0, 0, 2048, 2048), S), i, 0, False)
    oak = Image.open(PL + '/Oak/T_Oak-Leaves_Color.png').convert('RGBA'); q = oak.width / 456
    ok = [fit(oak, tuple(int(v * q) for v in b), S, r) for b, r in [((0, 0, 305, 255), 90), ((190, 170, 456, 356), -90), ((0, 285, 285, 456), 90), ((320, 0, 450, 140), 180)]]
    for i in range(4): put(bunch(ok, S, 5 + i, 9, 78, (1.3, 1.12, 0.95)), i, 1, True)
    pine = Image.open(PL + '/Pine/T_Pine-Needles_Color.png').convert('RGBA'); q = pine.width / 456
    bush = Image.open(PL + '/Bush/T_Bush-Leaves_Color.png').convert('RGBA'); k = bush.width / 456
    pi = [fit(pine, tuple(int(v * q) for v in b), S, r) for b, r in [((0, 0, 350, 395), 90), ((322, 90, 456, 165), -90)]]
    put(bunch(pi, S, 3, 6, 50, (0.95, 0.95, 0.9)), 0, 2, True); put(bunch(pi, S, 8, 4, 34, (0.95, 0.95, 0.9)), 1, 2, True)
    bu = [fit(bush, tuple(int(v * k) for v in b), S) for b in [(0, 245, 215, 456), (232, 225, 440, 456)]]
    for i in range(2): put(bunch(bu, S, 21 + i, 7, 62, (1.15, 1.05, 0.95)), 2 + i, 2, True)
    tall = Image.open(PL + '/Grass/T_Grass-Tall_Color.png').convert('RGBA'); gr = Image.open(PL + '/Grass/T_Grass_Color.png').convert('RGBA'); k = gr.width / 456
    for i, (src, b) in enumerate([(gr, (10, 340, 136, 456)), (gr, (165, 335, 290, 456)), (gr, (20, 110, 130, 190)), (tall, (25, 0, 205, 228))]): put(fit(src, tuple(int(v * k) for v in b), S), i, 3, True)
    sheet = bleed(sheet); sheet.save(f'{OUT}/leaves.webp', quality=86, alpha_quality=95, method=6); print('leaves', os.path.getsize(f'{OUT}/leaves.webp') // 1024, 'KB'); return sheet

os.makedirs(OUT, exist_ok=True)
if 'surfaces' in WHAT: surfaces()
if 'leaves' in WHAT: leaves()
