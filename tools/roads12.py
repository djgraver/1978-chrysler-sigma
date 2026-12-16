"""v12 road clean-up, run once on the v11 roads.txt (the output of roads8.py):

    python3 tools/roads12.py roads.txt roads.txt

It works through every road and fixes what made v11's streets look wrong when driven:
  1. small roundabouts (ring under 60 m round, so the ring's own width covered its middle) become one junction
  2. pairs of one-way carriageways that join the same two junctions and overlap become one two-way road
  3. any road that still overlaps another along its length is pushed sideways until the two meet edge to
     edge (a divided road with no gap, or two roads side by side) instead of lying one on top of the other.
     Narrow slivers of land left between two carriageways (under 0.9 m) are closed up the same way
  4. roads that cross with no junction and no bridge or tunnel get a junction where they cross
  5. exact duplicates and stray stubs left by the steps above are dropped
It prints a count for each step and a final audit of overlaps still left. The file format is unchanged.
"""
import base64, zlib, json, struct, math, sys, collections
import numpy as np

SRC, OUT = sys.argv[1], sys.argv[2]


def load(path):
    raw = zlib.decompress(base64.b64decode(open(path).read().strip()))
    hl = struct.unpack('<I', raw[:4])[0]
    hdr = json.loads(raw[4:4 + hl]); base = 4 + hl
    sec = {n: np.frombuffer(raw, dtype=np.dtype(dt), count=size, offset=base + off).copy() for n, (off, size, dt) in hdr['sec'].items()}
    return hdr, sec


def save(path, secs, extra):
    hdr = dict(extra); hdr['sec'] = {}; off = 0
    for n, a in secs:
        hdr['sec'][n] = [off, int(a.size), str(a.dtype)]; off += a.nbytes; off += (-off) % 4
    hb = json.dumps(hdr, ensure_ascii=False, separators=(',', ':')).encode(); hb += b' ' * ((-len(hb)) % 4)
    parts = [struct.pack('<I', len(hb)) + hb]
    for n, a in secs:
        parts.append(a.tobytes()); parts.append(b'\0' * ((-a.nbytes) % 4))
    d = b''.join(parts)
    open(path, 'wb').write(base64.b64encode(zlib.compress(d, 9)))
    print('wrote', path, len(d))


def plen(p): return sum(math.dist(p[i], p[i + 1]) for i in range(len(p) - 1))


def dp(pts, tol):
    if len(pts) < 3: return pts
    keep = [False] * len(pts); keep[0] = keep[-1] = True; st = [(0, len(pts) - 1)]
    while st:
        a, b = st.pop()
        if b <= a + 1: continue
        ax, az = pts[a]; bx, bz = pts[b]; dx, dz = bx - ax, bz - az; L = math.hypot(dx, dz) or 1e-9
        m = -1; mi = -1
        for i in range(a + 1, b):
            d = abs((pts[i][0] - ax) * dz - (pts[i][1] - az) * dx) / L
            if d > m: m = d; mi = i
        if m > tol: keep[mi] = True; st.append((a, mi)); st.append((mi, b))
    return [p for p, k in zip(pts, keep) if k]


def resample(p, step):
    L = plen(p)
    if L < 1e-6: return list(p)
    n = max(1, int(math.ceil(L / step))); out = [p[0]]
    cum = [0.0]
    for i in range(len(p) - 1): cum.append(cum[-1] + math.dist(p[i], p[i + 1]))
    j = 0
    for s in range(1, n):
        t = L * s / n
        while cum[j + 1] < t: j += 1
        f = (t - cum[j]) / ((cum[j + 1] - cum[j]) or 1)
        out.append((p[j][0] + (p[j + 1][0] - p[j][0]) * f, p[j][1] + (p[j + 1][1] - p[j][1]) * f))
    out.append(p[-1])
    return out


def smooth(p, it=2):
    """light Laplacian smoothing of the inner points; the two ends stay put"""
    for _ in range(it):
        if len(p) < 3: return p
        p = [p[0]] + [((p[i - 1][0] + 2 * p[i][0] + p[i + 1][0]) / 4, (p[i - 1][1] + 2 * p[i][1] + p[i + 1][1]) / 4) for i in range(1, len(p) - 1)] + [p[-1]]
    return p


def shift_end(e, at_a, dx, dz, reach=20.0):
    p = e['p'] if at_a else e['p'][::-1]
    out = []; s = 0.0
    for i, q in enumerate(p):
        if i: s += math.dist(p[i - 1], q)
        f = max(0.0, 1 - s / reach); f = f * f * (3 - 2 * f)
        out.append((q[0] + dx * f, q[1] + dz * f))
    e['p'] = out if at_a else out[::-1]


hdr, S = load(SRC)
NAMES = hdr['names']
edges = []
for e in range(hdr['E']):
    x, z = S['X0'][e] / 10, S['Z0'][e] / 10; L = [(x, z)]; k = int(S['P0'][e]) * 2
    for j in range(1, int(S['NP'][e])):
        x += S['D'][k] / 10; z += S['D'][k + 1] / 10; k += 2; L.append((x, z))
    edges.append(dict(a=int(S['A'][e]), b=int(S['B'][e]), p=L, c=int(S['C'][e]), w=int(S['W'][e]) / 10, f=int(S['F'][e]),
                      s=int(S['S'][e]), n=int(S['NM'][e]), alive=True))
nextV = max(max(e['a'], e['b']) for e in edges) + 1
print('start', len(edges), 'edges', round(sum(plen(e['p']) for e in edges) / 1000, 1), 'km')


def live(): return [i for i, e in enumerate(edges) if e['alive']]


def incidence():
    inc = collections.defaultdict(list)
    for i, e in enumerate(edges):
        if e['alive']: inc[e['a']].append(i); inc[e['b']].append(i)
    return inc


def vpos():
    out = {}
    for e in edges:
        if e['alive']: out[e['a']] = e['p'][0]; out[e['b']] = e['p'][-1]
    return out


# 1. small roundabouts -> one junction
par = {}
def find(a):
    par.setdefault(a, a)
    while par[a] != a: par[a] = par[par[a]]; a = par[a]
    return a
rb = [i for i in live() if edges[i]['f'] & 16]
for i in rb: par[find(edges[i]['a'])] = find(edges[i]['b'])
rings = collections.defaultdict(list)
for i in rb: rings[find(edges[i]['a'])].append(i)
n1 = 0
inc = incidence()
for root, lst in rings.items():
    L = sum(plen(edges[i]['p']) for i in lst)
    if L >= 60: continue
    verts = set()
    for i in lst: verts.add(edges[i]['a']); verts.add(edges[i]['b'])
    pts = [q for i in lst for q in edges[i]['p']]
    cx = sum(q[0] for q in pts) / len(pts); cz = sum(q[1] for q in pts) / len(pts)
    nv = nextV; nextV += 1
    for i in lst: edges[i]['alive'] = False
    for v in verts:
        for j in inc[v]:
            g = edges[j]
            if not g['alive']: continue
            for end in ('a', 'b'):
                if g[end] == v:
                    q = g['p'][0] if end == 'a' else g['p'][-1]
                    shift_end(g, end == 'a', cx - q[0], cz - q[1], reach=max(12.0, L / 3))
                    g[end] = nv
    n1 += 1
for i in live():
    e = edges[i]
    if e['a'] == e['b'] and plen(e['p']) < 40: e['alive'] = False
print('1. small roundabouts made junctions', n1, 'of', len(rings))

# 2. overlapping one-way pairs between the same two junctions -> one two-way road
def sample_sep(p, q):
    """mean distance from points along p to the polyline q"""
    ds = []
    for s in resample(p, 4)[1:-1]:
        best = 1e9
        for k in range(len(q) - 1):
            a, b = q[k], q[k + 1]; dx, dz = b[0] - a[0], b[1] - a[1]; l = dx * dx + dz * dz or 1e-9
            t = max(0, min(1, ((s[0] - a[0]) * dx + (s[1] - a[1]) * dz) / l))
            best = min(best, math.hypot(s[0] - a[0] - dx * t, s[1] - a[1] - dz * t))
        ds.append(best)
    return sum(ds) / len(ds) if ds else 0
pairs = collections.defaultdict(list)
for i in live():
    e = edges[i]
    if e['a'] != e['b']: pairs[tuple(sorted((e['a'], e['b'])))].append(i)
n2 = 0; n2d = 0
for key, lst in pairs.items():
    if len(lst) < 2: continue
    done = set()
    for x in range(len(lst)):
        for y in range(x + 1, len(lst)):
            i, j = lst[x], lst[y]
            if i in done or j in done: continue
            e, g = edges[i], edges[j]
            if (e['f'] | g['f']) & 2: continue
            gp = g['p'] if g['a'] == e['a'] else g['p'][::-1]
            sep = sample_sep(e['p'], gp)
            if sep < 0.6:
                # the same road twice
                g['alive'] = False; done.add(j); n2d += 1; continue
            if not ((e['f'] & 1) and (g['f'] & 1)): continue
            if sep > (e['w'] + g['w']) / 2 - 0.5: continue
            # average the two lines, point by point along their length
            pa, pb = resample(e['p'], 3), resample(gp, 3)
            n = max(len(pa), len(pb)); pa = resample(e['p'], plen(e['p']) / (n - 1) if n > 1 else 3); pb = resample(gp, plen(gp) / (n - 1) if n > 1 else 3)
            m = min(len(pa), len(pb))
            mid = [((pa[k][0] + pb[k][0]) / 2, (pa[k][1] + pb[k][1]) / 2) for k in range(m)]
            mid[0] = e['p'][0]; mid[-1] = e['p'][-1]
            e['p'] = dp(smooth(mid, 2), 0.1)
            e['w'] = round(min(16.0, sep + (e['w'] + g['w']) / 2), 1)
            e['c'] = min(e['c'], g['c']); e['f'] = (e['f'] & ~1) | (e['f'] & g['f'] & 64) | ((e['f'] | g['f']) & 32)
            e['s'] = max(e['s'], g['s'])
            g['alive'] = False; done.add(j); n2 += 1
print('2. one-way pairs merged into two-way roads', n2, '| duplicate roads dropped', n2d)


# grid of segments for the steps below
def seg_grid(cell=32):
    G = collections.defaultdict(list)
    for i in live():
        p = edges[i]['p']
        for k in range(len(p) - 1):
            x0, x1 = sorted((p[k][0], p[k + 1][0])); z0, z1 = sorted((p[k][1], p[k + 1][1]))
            for gx in range(int((x0 - 10) // cell), int((x1 + 10) // cell) + 1):
                for gz in range(int((z0 - 10) // cell), int((z1 + 10) // cell) + 1):
                    G[(gx, gz)].append((i, k))
    return G


# 4 (before 3, so that new junctions are in place first). crossings with no junction
def seg_inter(a, b, c, d):
    def cr(o, p, q): return (p[0] - o[0]) * (q[1] - o[1]) - (p[1] - o[1]) * (q[0] - o[0])
    d1, d2, d3, d4 = cr(c, d, a), cr(c, d, b), cr(a, b, c), cr(a, b, d)
    if d1 * d2 < 0 and d3 * d4 < 0:
        t = d1 / (d1 - d2)
        return (a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t)
    return None
G = seg_grid()
V = vpos()
inc = incidence()
near_bridge = set()
for i in live():
    if edges[i]['f'] & 6:
        for v in (edges[i]['a'], edges[i]['b']):
            for j in inc[v]: near_bridge.add(j)
cuts = collections.defaultdict(list)   # edge -> [(seg index, point, junction id)]
seen = set(); n4 = 0
for cell, lst in G.items():
    for x in range(len(lst)):
        for y in range(x + 1, len(lst)):
            (i, k), (j, m) = lst[x], lst[y]
            if i == j: continue
            key = (min(i, j), max(i, j), k if i < j else m, m if i < j else k)
            if key in seen: continue
            seen.add(key)
            e, g = edges[i], edges[j]
            if (e['f'] | g['f']) & 6 or i in near_bridge or j in near_bridge: continue
            if min(e['c'], g['c']) <= 1 and max(e['c'], g['c']) <= 1: continue   # two highways crossing are on different levels
            X = seg_inter(e['p'][k], e['p'][k + 1], g['p'][m], g['p'][m + 1])
            if not X: continue
            shared = {e['a'], e['b']} & {g['a'], g['b']}
            if any(math.dist(X, V[v]) < 15 for v in shared): continue
            nv = nextV; nextV += 1
            cuts[i].append((k, X, nv)); cuts[j].append((m, X, nv)); n4 += 1
for i, lst in cuts.items():
    e = edges[i]
    lst.sort(key=lambda c: (c[0], math.dist(e['p'][c[0]], c[1])))
    pieces = []; cur = [e['p'][0]]; start = e['a']; pk = 0
    for (k, X, nv) in lst:
        cur += e['p'][pk + 1:k + 1] if k >= pk + 1 else []
        cur.append(X); pieces.append((start, nv, cur)); start = nv; cur = [X]; pk = k
    cur += e['p'][pk + 1:]
    pieces.append((start, e['b'], cur))
    e['alive'] = False
    for (a, b, p) in pieces:
        p = [q for idx, q in enumerate(p) if idx == 0 or math.dist(q, p[idx - 1]) > 0.05]
        if len(p) >= 2 and plen(p) > 0.5:
            ne = dict(e); ne.update(a=a, b=b, p=p, alive=True); edges.append(ne)
print('4. crossings given a junction', n4)

# 3. push overlapping roads apart until they meet edge to edge
alive_ids = live()
for i in alive_ids:
    e = edges[i]
    if plen(e['p']) > 20: e['p'] = resample(e['p'], 4)
moved = 0
for it in range(24):
    V = vpos(); G = seg_grid()
    disp = {}; tot = 0; npts = 0
    for i in alive_ids:
        e = edges[i]; p = e['p']; L = plen(p); s = 0.0
        if e['f'] & 2: continue
        dd = [(0.0, 0.0)] * len(p); any_ = False
        for k, q in enumerate(p):
            if k: s += math.dist(p[k - 1], q)
            ramp = min(s, L - s)
            if ramp < 2: continue
            fall = min(1.0, (ramp - 2) / 8)
            k0, k1 = max(0, k - 1), min(len(p) - 1, k + 1)
            tx, tz = p[k1][0] - p[k0][0], p[k1][1] - p[k0][1]; tl = math.hypot(tx, tz) or 1; tx /= tl; tz /= tl
            sx = sz = 0.0
            for (j, m) in G[(int(q[0] // 32), int(q[1] // 32))]:
                if j == i: continue
                g = edges[j]
                if g['f'] & 2: continue
                a, b = g['p'][m], g['p'][m + 1]; dx, dz = b[0] - a[0], b[1] - a[1]; ll = dx * dx + dz * dz or 1
                t = ((q[0] - a[0]) * dx + (q[1] - a[1]) * dz) / ll
                if t < -0.02 or t > 1.02: continue   # beside the segment, not off its end
                t = max(0, min(1, t))
                cx, cz = a[0] + dx * t, a[1] + dz * t; d = math.hypot(q[0] - cx, q[1] - cz)
                lim = (e['w'] + g['w']) / 2
                if d >= lim - 0.03: continue
                if abs(tx * dx + tz * dz) / math.sqrt(ll) < 0.9: continue   # only roads running alongside
                shared = {e['a'], e['b']} & {g['a'], g['b']}
                if any(math.dist((cx, cz), V[v]) < max(e['w'], g['w']) * 1.5 + 4 for v in shared): continue
                nx, nz = q[0] - cx, q[1] - cz; nl = math.hypot(nx, nz)
                if nl < 1e-3: nx, nz, nl = -tz, tx, 1.0
                push = (lim - d) * 0.5 * fall
                if push * push > sx * sx + sz * sz: sx, sz = nx / nl * push, nz / nl * push
            if sx or sz: dd[k] = (sx, sz); any_ = True; tot += math.hypot(sx, sz); npts += 1
        if any_:
            # spread each push a little along the road so the line bends smoothly, never kinks
            for _ in range(3):
                dd = [dd[0]] + [((dd[k - 1][0] + 2 * dd[k][0] + dd[k + 1][0]) / 4, (dd[k - 1][1] + 2 * dd[k][1] + dd[k + 1][1]) / 4) for k in range(1, len(dd) - 1)] + [dd[-1]]
            disp[i] = dd
    for i, dd in disp.items():
        p = edges[i]['p']
        edges[i]['p'] = [(q[0] + d[0] * 1.6, q[1] + d[1] * 1.6) for q, d in zip(p, dd)]
    moved += tot
    if it % 4 == 0 or it == 23: print('3. pass', it, 'overlapping points', npts, 'push', round(tot, 1), 'm')
    if npts == 0: break
for i in alive_ids:
    edges[i]['p'] = dp(edges[i]['p'], 0.05)
print('3. roads set edge to edge, total move', round(moved), 'm')

# 5. stubs and loops left over
for it in range(3):
    inc = incidence(); ch = 0
    for i in live():
        e = edges[i]
        da, db = len(inc[e['a']]), len(inc[e['b']])
        if e['a'] == e['b'] and plen(e['p']) < 40: e['alive'] = False; ch += 1; continue
        if (da == 1) != (db == 1) and plen(e['p']) < 8 and max(da, db) >= 3: e['alive'] = False; ch += 1
    if not ch: break
    print('5. stubs dropped', ch)

# final audit: carriageways still lying across each other away from junctions
G = seg_grid(); V = vpos(); bad = set()
for cell, lst in G.items():
    for x in range(len(lst)):
        for y in range(x + 1, len(lst)):
            (i, k), (j, m) = lst[x], lst[y]
            if i == j: continue
            e, g = edges[i], edges[j]
            if (e['f'] | g['f']) & 2: continue
            a, b = e['p'][k], e['p'][k + 1]
            mx, mz = (a[0] + b[0]) / 2, (a[1] + b[1]) / 2
            c, d = g['p'][m], g['p'][m + 1]; dx, dz = d[0] - c[0], d[1] - c[1]; ll = dx * dx + dz * dz or 1
            t = max(0, min(1, ((mx - c[0]) * dx + (mz - c[1]) * dz) / ll))
            dist = math.hypot(mx - c[0] - dx * t, mz - c[1] - dz * t)
            if dist > (e['w'] + g['w']) / 2 - 0.5: continue
            if any(math.dist((mx, mz), V[v]) < max(e['w'], g['w']) * 1.5 + 6 for v in {e['a'], e['b'], g['a'], g['b']}): continue
            bad.add((min(i, j), max(i, j)))
print('audit: road pairs still overlapping away from junctions', len(bad))

E2 = [e for e in edges if e['alive'] and plen(e['p']) >= 0.5]
vid = {}
for e in E2:
    e['a'] = vid.setdefault(e['a'], len(vid)); e['b'] = vid.setdefault(e['b'], len(vid))
print('end', len(E2), 'edges', len(vid), 'junctions', round(sum(plen(e['p']) for e in E2) / 1000, 1), 'km')
A = np.array([e['a'] for e in E2], np.uint32); B = np.array([e['b'] for e in E2], np.uint32)
NP = np.array([len(e['p']) for e in E2], np.uint16); P0 = np.zeros(len(E2), np.uint32)
X0 = np.zeros(len(E2), np.int32); Z0 = np.zeros(len(E2), np.int32); deltas = []; k = 0
for i, e in enumerate(E2):
    q = [(int(round(p[0] * 10)), int(round(p[1] * 10))) for p in e['p']]
    X0[i], Z0[i] = q[0]; P0[i] = k
    for j in range(1, len(q)):
        deltas += [q[j][0] - q[j - 1][0], q[j][1] - q[j - 1][1]]; k += 1
D = np.array(deltas, np.int16)
W = np.array([int(round(e['w'] * 10)) for e in E2], np.uint8); Cl = np.array([e['c'] for e in E2], np.uint8)
F = np.array([e['f'] for e in E2], np.uint8); SP = np.array([e['s'] for e in E2], np.uint8); NM = np.array([e['n'] for e in E2], np.uint16)
save(OUT, [('A', A), ('B', B), ('P0', P0), ('X0', X0), ('Z0', Z0), ('D', D), ('NP', NP), ('NM', NM), ('W', W), ('C', Cl), ('F', F), ('S', SP),
           ('SG', S['SG']), ('TR', S['TR'])], {'E': len(E2), 'V': len(vid), 'M': k, 'names': NAMES})
