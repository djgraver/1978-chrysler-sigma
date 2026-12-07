"""v8 road clean-up: reads roads.txt, tidies the network for driving, writes roads.txt again.

    python3 tools/roads8.py roads.txt roads.txt

What it does, in order:
  1. drops tiny islands of road that connect to nothing (< 500 m in all)
  2. drops short slip lanes (non-motorway *_link pieces under 100 m that cut a corner at a junction)
  3. prunes short dead-end stubs (< 25 m) left at junctions, repeatedly
  4. collapses very short links between junctions (< 7 m) into one junction
  5. joins roads that were split in the data for no visible reason (same class, direction and bridge
     flag on both sides of a two-way vertex) and re-smooths the joined line, so there are no kinks
  6. pushes apart parallel roads whose surfaces overlap (dual carriageways, merge lanes, one-way pairs)
     so they sit side by side instead of on top of each other
The file format is unchanged (see tools/prep4.py and topack.py).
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


def chaikin(pts, it=2):
    for _ in range(it):
        if len(pts) < 3: return pts
        out = [pts[0]]
        for i in range(len(pts) - 1):
            a, b = pts[i], pts[i + 1]
            if i > 0: out.append((0.75 * a[0] + 0.25 * b[0], 0.75 * a[1] + 0.25 * b[1]))
            if i < len(pts) - 2: out.append((0.25 * a[0] + 0.75 * b[0], 0.25 * a[1] + 0.75 * b[1]))
        out.append(pts[-1]); pts = out
    return pts


def plen(p): return sum(math.dist(p[i], p[i + 1]) for i in range(len(p) - 1))


def resample(p, step):
    L = plen(p)
    if L < 1e-6: return list(p)
    n = max(1, int(math.ceil(L / step))); out = [p[0]]; seg = 0; acc = 0.0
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


hdr, S = load(SRC)
NAMES = hdr['names']
E = hdr['E']
edges = []
for e in range(E):
    x, z = S['X0'][e] / 10, S['Z0'][e] / 10; L = [(x, z)]; k = int(S['P0'][e]) * 2
    for j in range(1, int(S['NP'][e])):
        x += S['D'][k] / 10; z += S['D'][k + 1] / 10; k += 2; L.append((x, z))
    edges.append(dict(a=int(S['A'][e]), b=int(S['B'][e]), p=L, c=int(S['C'][e]), w=int(S['W'][e]) / 10, f=int(S['F'][e]),
                      s=int(S['S'][e]), n=int(S['NM'][e]), alive=True))
print('start', len(edges), 'edges', round(sum(plen(e['p']) for e in edges) / 1000, 1), 'km')


def live(): return [e for e in edges if e['alive']]


def incidence():
    inc = collections.defaultdict(list)
    for i, e in enumerate(edges):
        if e['alive']: inc[e['a']].append(i); inc[e['b']].append(i)
    return inc


# 1. islands
par = {}
def find(a):
    par.setdefault(a, a)
    while par[a] != a: par[a] = par[par[a]]; a = par[a]
    return a
for e in live(): par[find(e['a'])] = find(e['b'])
size = collections.defaultdict(float)
for e in live(): size[find(e['a'])] += plen(e['p'])
n1 = 0
for e in live():
    if size[find(e['a'])] < 500: e['alive'] = False; n1 += 1
print('1. islands removed', n1)

# 2. short slip lanes
inc = incidence(); n2 = 0
for i, e in enumerate(edges):
    if not e['alive'] or not (e['f'] & 8) or e['c'] < 2 or plen(e['p']) > 100: continue
    if len(inc[e['a']]) >= 3 and len(inc[e['b']]) >= 3:
        e['alive'] = False; inc[e['a']].remove(i); inc[e['b']].remove(i); n2 += 1
print('2. slip lanes removed', n2)

# 3. dead-end stubs
n3 = 0
for it in range(4):
    inc = incidence(); ch = 0
    for i, e in enumerate(edges):
        if not e['alive'] or e['c'] <= 1: continue
        da, db = len(inc[e['a']]), len(inc[e['b']])
        if (da == 1) != (db == 1) and plen(e['p']) < 25 and max(da, db) >= 3:
            e['alive'] = False; ch += 1
            inc[e['a']].remove(i); inc[e['b']].remove(i)
    n3 += ch
    if not ch: break
print('3. stubs removed', n3)


def shift_end(e, at_a, dx, dz, reach=20.0):
    """move one end of an edge by (dx,dz), blending the move out along the road over `reach` metres"""
    p = e['p'] if at_a else e['p'][::-1]
    out = []; s = 0.0
    for i, q in enumerate(p):
        if i: s += math.dist(p[i - 1], q)
        f = max(0.0, 1 - s / reach); f = f * f * (3 - 2 * f)
        out.append((q[0] + dx * f, q[1] + dz * f))
    e['p'] = out if at_a else out[::-1]


# 4. collapse very short junction-to-junction links
n4 = 0
for it in range(3):
    inc = incidence(); ch = 0
    for i, e in enumerate(edges):
        if not e['alive'] or e['a'] == e['b'] or plen(e['p']) >= 7: continue
        if len(inc[e['a']]) < 3 or len(inc[e['b']]) < 3 or (e['f'] & 18): continue
        va, vb = e['a'], e['b']
        mx = (e['p'][0][0] + e['p'][-1][0]) / 2; mz = (e['p'][0][1] + e['p'][-1][1]) / 2
        e['alive'] = False; ch += 1
        for j in set(inc[va] + inc[vb]):
            if j == i or not edges[j]['alive']: continue
            g = edges[j]
            for end in ('a', 'b'):
                if g[end] in (va, vb):
                    q = g['p'][0] if end == 'a' else g['p'][-1]
                    shift_end(g, end == 'a', mx - q[0], mz - q[1])
                    g[end] = va
        inc = incidence()
    n4 += ch
    if not ch: break
for e in live():
    if e['a'] == e['b'] and plen(e['p']) < 30: e['alive'] = False
print('4. short links collapsed', n4)

# 5. join needless splits and re-smooth across the old joint
n5 = 0
while True:
    inc = incidence(); done = False
    for v, lst in inc.items():
        if len(lst) != 2: continue
        i, j = lst
        if i == j: continue
        e, g = edges[i], edges[j]
        if not (e['alive'] and g['alive']): continue
        if e['c'] != g['c'] or (e['f'] & 0x0f) != (g['f'] & 0x0f): continue
        # orient: e ends at v, g starts at v
        ep = e['p'] if e['b'] == v else e['p'][::-1]
        gp = g['p'] if g['a'] == v else g['p'][::-1]
        ea = e['a'] if e['b'] == v else e['b']
        gb = g['b'] if g['a'] == v else g['a']
        if (e['f'] & 1) and not ((e['b'] == v) and (g['a'] == v)): continue   # one-way roads must run the same way
        if ea == gb: continue
        le, lg = plen(ep), plen(gp)
        # smooth only around the old joint: 40 m each side
        joint = len(ep) - 1
        pts = ep + gp[1:]
        cum = [0.0]
        for k in range(len(pts) - 1): cum.append(cum[-1] + math.dist(pts[k], pts[k + 1]))
        lo = next(k for k in range(len(pts)) if cum[k] >= cum[joint] - 40)
        hi = next((k for k in range(len(pts)) if cum[k] >= cum[joint] + 40), len(pts) - 1)
        mid = chaikin(resample(pts[lo:hi + 1], 4), 3)
        pts = pts[:lo] + mid + pts[hi + 1:]
        pts = dp(pts, 0.12)
        big = e if le >= lg else g
        e.update(a=ea, b=gb, p=pts, w=round((e['w'] * le + g['w'] * lg) / (le + lg + 1e-9), 1), n=big['n'], s=big['s'],
                 f=(e['f'] & 0x0f) | ((e['f'] | g['f']) & 32) | ((e['f'] & g['f']) & 64))
        g['alive'] = False; n5 += 1; done = True
        break
    if not done: break
print('5. splits joined', n5)

# 5b. where two different kinds of road meet end to end, smooth the bend across the joint without joining them
n5b = 0
inc = incidence()
for v, lst in inc.items():
    if len(lst) != 2 or lst[0] == lst[1]: continue
    e, g = edges[lst[0]], edges[lst[1]]
    if e['a'] == e['b'] or g['a'] == g['b'] or ((e['f'] | g['f']) & 2): continue
    ep = e['p'] if e['b'] == v else e['p'][::-1]
    gp = g['p'] if g['a'] == v else g['p'][::-1]
    if len(ep) < 2 or len(gp) < 2: continue
    d1 = (ep[-1][0] - ep[-2][0], ep[-1][1] - ep[-2][1]); d2 = (gp[1][0] - gp[0][0], gp[1][1] - gp[0][1])
    l1, l2 = math.hypot(*d1) or 1, math.hypot(*d2) or 1
    if (d1[0] * d2[0] + d1[1] * d2[1]) / (l1 * l2) > math.cos(math.radians(8)): continue
    le, lg = plen(ep), plen(gp)
    re_, rg = min(30, le * 0.45), min(30, lg * 0.45)
    if re_ < 3 or rg < 3: continue
    # cut each side at re_/rg metres from the joint, smooth the middle, split it again at its midpoint
    def cut(p, r):
        acc = 0.0
        for k in range(len(p) - 1, 0, -1):
            acc += math.dist(p[k], p[k - 1])
            if acc >= r: return k - 1
        return 0
    ke = cut(ep, re_); kg = len(gp) - 1 - cut(gp[::-1], rg)
    mid = ep[ke:] + gp[1:kg + 1]
    sm = chaikin(resample(mid, 3), 3)
    j = min(range(len(sm)), key=lambda q: math.dist(sm[q], ep[-1]))
    j = max(1, min(len(sm) - 2, j))
    newE = ep[:ke] + sm[:j + 1]; newG = sm[j:] + gp[kg + 1:]
    newE = dp(newE, 0.1); newG = dp(newG, 0.1)
    e['p'] = newE if e['b'] == v else newE[::-1]
    g['p'] = newG if g['a'] == v else newG[::-1]
    n5b += 1
print('5b. bends smoothed', n5b)

# 5c. one width per street: the same named road keeps a steady width from block to block
groups = collections.defaultdict(list)
for e in live():
    if e['n'] and not (e['f'] & 8): groups[(e['n'], e['c'], e['f'] & 1)].append(e)
n5c = 0
for k, lst in groups.items():
    ws = sorted((e['w'], plen(e['p'])) for e in lst); tot = sum(l for _, l in ws); acc = 0
    for w, l in ws:
        acc += l
        if acc >= tot / 2: med = w; break
    for e in lst:
        if abs(e['w'] - med) > 0.05: e['w'] = med; n5c += 1
print('5c. widths evened', n5c)

# 6. push apart overlapping parallel roads
alive_ids = [i for i, e in enumerate(edges) if e['alive']]
for i in alive_ids:
    e = edges[i]
    if plen(e['p']) > 30: e['p'] = dp(resample(e['p'], 6), 0.02)
vpos = {}
for i in alive_ids:
    e = edges[i]; vpos[e['a']] = e['p'][0]; vpos[e['b']] = e['p'][-1]
moved_m = 0
for it in range(8):
    # point grid
    G = collections.defaultdict(list)
    for i in alive_ids:
        p = edges[i]['p']
        for k in range(len(p) - 1):
            x0, x1 = sorted((p[k][0], p[k + 1][0])); z0, z1 = sorted((p[k][1], p[k + 1][1]))
            for gx in range(int((x0 - 10) // 32), int((x1 + 10) // 32) + 1):
                for gz in range(int((z0 - 10) // 32), int((z1 + 10) // 32) + 1):
                    G[(gx, gz)].append((i, k))
    disp = {}
    tot = 0
    for i in alive_ids:
        e = edges[i]; p = e['p']; L = plen(p); s = 0.0
        if e['f'] & 2: continue
        dd = [(0.0, 0.0)] * len(p)
        for k, q in enumerate(p):
            if k: s += math.dist(p[k - 1], q)
            ramp = min(s, L - s)
            if ramp < 12: continue
            fall = min(1.0, (ramp - 12) / 20)
            k0, k1 = max(0, k - 1), min(len(p) - 1, k + 1)
            tx, tz = p[k1][0] - p[k0][0], p[k1][1] - p[k0][1]; tl = math.hypot(tx, tz) or 1; tx /= tl; tz /= tl
            best = None
            for (j, m) in G[(int(q[0] // 32), int(q[1] // 32))]:
                if j == i: continue
                g = edges[j]
                if g['f'] & 2: continue
                a, b = g['p'][m], g['p'][m + 1]; dx, dz = b[0] - a[0], b[1] - a[1]; ll = dx * dx + dz * dz or 1
                t = max(0, min(1, ((q[0] - a[0]) * dx + (q[1] - a[1]) * dz) / ll))
                cx, cz = a[0] + dx * t, a[1] + dz * t; d = math.hypot(q[0] - cx, q[1] - cz)
                lim = (e['w'] + g['w']) / 2 + 0.4
                if d >= lim: continue
                # only roads running alongside each other, away from where they meet
                if abs(tx * dx + tz * dz) / math.sqrt(ll) < 0.85: continue
                if min(math.dist((cx, cz), vpos[g['a']]), math.dist((cx, cz), vpos[g['b']])) < 12: continue
                if best is None or d < best[0]: best = (d, cx, cz, lim)
            if best:
                d, cx, cz, lim = best
                nx, nz = q[0] - cx, q[1] - cz; nl = math.hypot(nx, nz)
                if nl < 1e-3: nx, nz, nl = -tz, tx, 1.0
                push = (lim - d) * 0.5 * 0.6 * fall
                dd[k] = (nx / nl * push, nz / nl * push); tot += push
        disp[i] = dd
    for i, dd in disp.items():
        p = edges[i]['p']
        edges[i]['p'] = [(q[0] + d[0], q[1] + d[1]) for q, d in zip(p, dd)]
    moved_m += tot
    print('6. pass', it, 'push total', round(tot, 1))
for i in alive_ids:
    edges[i]['p'] = dp(chaikin(edges[i]['p'], 1) if len(edges[i]['p']) > 2 else edges[i]['p'], 0.1)

# re-number and write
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
W = np.array([int(round(e['w'] * 10)) for e in E2], np.uint8); C = np.array([e['c'] for e in E2], np.uint8)
F = np.array([e['f'] for e in E2], np.uint8); SP = np.array([e['s'] for e in E2], np.uint8); NM = np.array([e['n'] for e in E2], np.uint16)
save(OUT, [('A', A), ('B', B), ('P0', P0), ('X0', X0), ('Z0', Z0), ('D', D), ('NP', NP), ('NM', NM), ('W', W), ('C', C), ('F', F), ('S', SP),
           ('SG', S['SG']), ('TR', S['TR'])], {'E': len(E2), 'V': len(vid), 'M': k, 'names': NAMES})
