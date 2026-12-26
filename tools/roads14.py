"""v14 roads, step 2 of 2: builds the real road surface for the whole map, once, ahead of time.

    python3 tools/roads14.py net.txt roads.txt surface.txt          (net.txt comes from tools/net14.py)

(needs numpy, scipy and shapely; reads terrain.txt, land.txt and buildings.txt beside the repo root)

Up to v12 every street was its own strip of road, laid over its neighbours, with junction patches on top. That is
where the odd forks, kerb steps, missing corners and bumps came from. Here the streets are merged into ONE surface:

  1. centrelines: every street is re-drawn as a smooth curve by one least-squares fit over the whole network, so a
     street runs smoothly through its bends, joins and side streets. Carriageways that lie too close are eased apart
     so a kerbed median fits between them, and where a road splits (a bridge into its ramps, a street into a divided
     road) each part starts in its own lanes instead of all from one point
  2. heights: one more fit over the whole network finds road heights that follow the land but change grade gently, keep
     each junction a flat tilted plane, keep side-by-side roads level with each other, limit how steep a road gets,
     and lift every bridge clear of the road or water below it
  3. surface: the strips are merged into one shape, street corners are rounded with proper kerb returns, slivers and
     tiny islands are filled, narrow medians become kerbed islands and dead ends get turning heads
  4. footpaths are the band around that shape, so they always follow the kerb and wrap every corner
  5. everything is cut into 256 m tiles in which road, footpath, island and land share the very same edge points,
     so the page can draw them with no gap, overlap or step
"""
import base64, zlib, pickle, json, struct, math, sys, os, time, collections
from multiprocessing import Pool
import numpy as np
import scipy.sparse as sp
import scipy.sparse.linalg as spl
from scipy.interpolate import CubicSpline
import shapely
from scipy.spatial import cKDTree
from shapely.geometry import LineString, Polygon, Point, box, MultiPolygon
from shapely.strtree import STRtree
from shapely.ops import unary_union as union_exact, polygonize

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
HALF, CELL, DN, LN = 30720, 40, 1537, 3073
SWW = 2.2           # footpath width, as in the page
STEP = 6.0          # spacing of the fit
T0 = time.time()


def unary_union(g):
    """shapes that touch along almost the same line can trip the exact union; those are joined on a 1 mm grid"""
    try: return union_exact(g)
    except shapely.errors.GEOSException: return shapely.union_all([q if q.is_valid else q.buffer(0) for q in g], grid_size=0.001)


def log(*a): print('%6.1fs' % (time.time() - T0), *a, flush=True)


def raw(path): return zlib.decompress(base64.b64decode(open(path).read().strip()))


def load(path):
    d = raw(path); hl = struct.unpack('<I', d[:4])[0]; hdr = json.loads(d[4:4 + hl]); base = 4 + hl
    sec = {n: np.frombuffer(d, dtype=np.dtype(dt), count=size, offset=base + off).copy() for n, (off, size, dt) in hdr['sec'].items()}
    return hdr, sec


def save(path, secs, extra):
    hdr = dict(extra); hdr['sec'] = {}; off = 0
    for n, a in secs:
        hdr['sec'][n] = [off, int(a.size), str(a.dtype)]; off += a.nbytes; off += (-off) % 4
    hb = json.dumps(hdr, ensure_ascii=False, separators=(',', ':')).encode(); hb += b' ' * ((-len(hb)) % 4)
    parts = [struct.pack('<I', len(hb)) + hb]
    for n, a in secs: parts.append(a.tobytes()); parts.append(b'\0' * ((-a.nbytes) % 4))
    z = base64.b64encode(zlib.compress(b''.join(parts), 9)); open(path, 'wb').write(z)
    log('wrote', path, '%.2f MB' % (len(z) / 1e6))


class Land:
    """ground heights and water, read the way the page reads them"""
    def __init__(s):
        s.dem = np.frombuffer(raw(os.path.join(ROOT, 'terrain.txt')), '<u2', DN * DN).astype(np.float32) / 4 - 500
        s.w = (np.frombuffer(raw(os.path.join(ROOT, 'land.txt')), 'u1', LN * LN) >> 4) > 0
        w = s.w.reshape(LN, LN)[::2, ::2].ravel()
        s.dem = np.where(w, np.minimum(s.dem, -3), np.maximum(s.dem, 0.9)).reshape(DN, DN)

    def h(s, x, z):
        fx = np.clip((np.asarray(x) + HALF) / CELL, 0, DN - 1.001); fz = np.clip((np.asarray(z) + HALF) / CELL, 0, DN - 1.001)
        ix = fx.astype(int); iz = fz.astype(int); tx = fx - ix; tz = fz - iz; d = s.dem
        return (d[iz, ix] * (1 - tx) + d[iz, ix + 1] * tx) * (1 - tz) + (d[iz + 1, ix] * (1 - tx) + d[iz + 1, ix + 1] * tx) * tz

    def water(s, x, z):
        ix = np.clip(np.round((np.asarray(x) + HALF) / 20).astype(int), 0, LN - 1); iz = np.clip(np.round((np.asarray(z) + HALF) / 20).astype(int), 0, LN - 1)
        return s.w[iz * LN + ix]


def plen(p): return np.hypot(*np.diff(p, axis=0).T)


class Net:
    pass


def read_net(src):
    hdr, s = load(src); n = Net(); n.hdr, n.s = hdr, s
    n.A, n.B, n.F, n.C, n.NM = s['A'].astype(int), s['B'].astype(int), s['F'].astype(int), s['C'].astype(int), s['NM'].astype(int)
    n.LF, n.LB, n.LV = s['LF'].astype(int), s['LB'].astype(int), s['LV'].astype(int); n.W = s['W'] / 10.0; n.NE = len(n.A); n.NV = int(max(n.A.max(), n.B.max())) + 1
    n.L = []
    for e in range(n.NE):
        a = int(s['P0'][e]) * 2; d = s['D'][a:a + (int(s['NP'][e]) - 1) * 2].reshape(-1, 2).astype(float).cumsum(0)
        n.L.append(np.vstack([[0, 0], d]) / 10 + [s['X0'][e] / 10, s['Z0'][e] / 10])
    n.V = np.zeros((n.NV, 2)); cnt = np.zeros(n.NV)
    for e in range(n.NE): n.V[n.A[e]] += n.L[e][0]; n.V[n.B[e]] += n.L[e][-1]; cnt[n.A[e]] += 1; cnt[n.B[e]] += 1
    n.V /= np.maximum(cnt, 1)[:, None]
    n.inc = [[] for _ in range(n.NV)]
    for e in range(n.NE): n.inc[n.A[e]].append((e, 0)); n.inc[n.B[e]].append((e, 1))
    return n


def footprints():
    """building footprints in metres, one array of corners each"""
    _h, bs = load(os.path.join(ROOT, 'buildings.txt')); TS, BN, V = bs['TS'], bs['BN'].astype(int), bs['V'].astype(float) / 10; o = np.r_[0, (BN * 2).cumsum()]
    b = np.arange(len(BN)); t = np.searchsorted(TS, b, 'right') - 1
    return [V[o[i]:o[i + 1]].reshape(-1, 2) + [-HALF + (t[i] % 240) * 256, -HALF + (t[i] // 240) * 256] for i in b]


def frontage(n):
    """how much of each road has a building close beside it, 0 to 1"""
    f = footprints(); T = cKDTree(np.vstack([np.vstack([p, (p + np.roll(p, -1, 0)) / 2]) for p in f])); q, own = [], []
    for e in range(n.NE):
        s = np.r_[0, plen(n.L[e]).cumsum()]; t = (np.arange(max(1, round(s[-1] / 8))) + .5) / max(1, round(s[-1] / 8)) * s[-1]
        q.append(np.c_[np.interp(t, s, n.L[e][:, 0]), np.interp(t, s, n.L[e][:, 1])]); own.append(np.full(len(t), e))
    own = np.concatenate(own); d = T.query(np.vstack(q), distance_upper_bound=60)[0]
    return np.bincount(own, d < n.W[own] / 2 + 22, n.NE) / np.bincount(own, minlength=n.NE)


def footpaths(n):
    """which streets have footpaths: close streets around, or buildings along it; never a motorway or a ramp"""
    front = frontage(n); names = n.hdr.get('names')
    away = np.array([bool(names) and any(k in (names[n.NM[e]] or '') for k in ('Highway', 'Outlet', 'Freeway', 'Bypass', 'Arterial')) for e in range(n.NE)])
    raw_ = np.zeros((240, 240))
    for e in range(n.NE):
        if n.C[e] < 6: continue
        p = n.L[e]; l = plen(p); m = (p[1:] + p[:-1]) / 2
        i = np.clip(((m[:, 0] + HALF) / 256).astype(int), 0, 239); j = np.clip(((m[:, 1] + HALF) / 256).astype(int), 0, 239)
        np.add.at(raw_, (j, i), l / 10)
    urb = np.zeros((240, 240))
    urb[1:-1, 1:-1] = sum(raw_[1 + b:239 + b, 1 + a:239 + a] for b in (-1, 0, 1) for a in (-1, 0, 1))
    no = np.zeros(n.NE, bool); sw = np.zeros(n.NE, int); n.urb = np.zeros(n.NE)
    for e in range(n.NE):
        m = n.L[e][len(n.L[e]) // 2]; u = urb[min(239, max(0, int((m[1] + HALF) / 256))), min(239, max(0, int((m[0] + HALF) / 256)))]
        cl, f = n.C[e], n.F[e]; n.urb[e] = u
        w = (f & 32) or (u >= 40 and cl >= 2 and not (f & 14) and not (cl <= 3 and (f & 1) and u < 90))
        long = plen(n.L[e]).sum() > 24
        if front[e] >= (.5 if u >= 15 or cl >= 2 else .62) and long and u >= 8 and cl >= 1 and not f & 30 and not (away[e] and (f & 1 or front[e] < .75 or u < 15)): w = True
        if f & 64 and not (u >= 40 and front[e] >= .6 and cl >= 4): w = False; no[e] = True      # the map says there is none; a street lined with houses gets one all the same
        sw[e] = 1 if w else 0
    for _ in range(6):
        flips = []
        for e in range(n.NE):
            if not n.NM[e] or n.F[e] & 14: continue
            v = [sw[g] for q in (n.A[e], n.B[e]) for g, _x in n.inc[q] if g != e and n.NM[g] == n.NM[e] and not n.F[g] & 14]
            if len(v) >= 2 and all(v) and not sw[e] and not no[e]: flips.append(e)
            elif any(v) and not sw[e] and not no[e] and plen(n.L[e]).sum() <= 24: flips.append(e)
            elif len(v) >= 2 and not any(v) and sw[e] and not n.F[e] & 32 and front[e] < .5: flips.append(e)
        for e in flips: sw[e] ^= 1
        if not flips: break
    """a bridge in a street that has footpaths at both ends carries them across"""
    br = lambda e: n.F[e] & 2 and not n.F[e] & 12 and n.C[e] >= 1 and not no[e] and not away[e]
    def lands(v, e, seen):
        for g, _x in n.inc[v]:
            if g == e or g in seen: continue
            if sw[g] and not n.F[g] & 2: return True
            if br(g) and lands(n.B[g] if n.A[g] == v else n.A[g], g, seen | {g}): return True
        return False
    new = [e for e in range(n.NE) if br(e) and not sw[e] and lands(n.A[e], e, {e}) and lands(n.B[e], e, {e})]
    sw[new] = 1
    return sw


def crossing(n, ls, i, j):
    """where roads i and j cross, other than at a junction they share"""
    q = ls[i].intersection(ls[j]); sh = {n.A[i], n.B[i]} & {n.A[j], n.B[j]}
    for p in (q.geoms if hasattr(q, 'geoms') else [q]):
        if p.is_empty: continue
        c = np.array(p.coords[0])
        if all(np.hypot(*(c - n.V[v])) > 25 for v in sh): return Point(c)
    return None


def long_bridges(n):
    """The map often marks only the few metres right over a road as bridge, so the ground on both sides would bury the road below.
    Each bridge is carried on until it has cleared the roads it passes over; a road is cut in two where its bridge now ends."""
    from shapely.ops import substring
    n.inc = [list(x) for x in n.inc]; ls = [LineString(p) for p in n.L]; tree = STRtree(ls); NE0 = n.NE; cuts = conv = 0
    n.par0 = list(range(n.NE))                    # which map road each piece came from
    arr = {k: list(getattr(n, k)) for k in ('A', 'B', 'F', 'C', 'NM', 'W', 'LF', 'LB', 'LV')}; V = list(n.V)
    cross = [set() for _ in range(n.NE)]
    a, b = tree.query(ls, predicate='crosses')
    for i, j in zip(a, b):
        if i != j and crossing(n, ls, i, j) is not None: cross[i].add(int(j))
    level = [(i, j) for i in range(n.NE) for j in cross[i] if i < j and not (n.F[i] | n.F[j]) & 2]
    log('level crossings of roads that do not meet:', len(level), level[:12])
    """such a pair: the one with the tunnel mark goes under, else the smaller road goes over"""
    def split(e, s0):
        """cut road e at s0 metres; the second part becomes a new road"""
        l = ls[e]; p1, p2 = substring(l, 0, s0), substring(l, s0, l.length); v = len(V); V.append(np.array(p1.coords[-1])); k = len(ls); n.inc.append([])
        ls[e] = p1; ls.append(p2); n.L[e] = np.array(p1.coords); n.L.append(np.array(p2.coords)); n.par0.append(n.par0[e]); cross.append(set(cross[e]))
        for q in arr: arr[q].append(arr[q][e])
        b = arr['B'][e]; arr['B'][e] = v; arr['A'][k] = v
        n.inc[b] = [(k, 1) if x == (e, 1) else x for x in n.inc[b]]; n.inc[v] = [(e, 1), (k, 0)]
        return k
    def clear(e, end, low):
        """metres from this end until road e has cleared the roads in low; 0 if it never touches them"""
        l = ls[e]; L = l.length; s = np.arange(0, min(L, 90) + .01, 1.0); pt = shapely.line_interpolate_point(l, L - s if end else s); far = 0
        for f in low:
            d = shapely.distance(pt, ls[f]) - (arr['W'][e] + arr['W'][f]) / 2 - 6.5; w = np.where(d < 0)[0]
            if len(w) and w[0] < 14:                                   # only the stretch that begins here, not where they meet again further on
                gap = np.where(np.diff(w) > 1)[0]; far = max(far, s[w[gap[0]] if len(gap) else w[-1]] + 1.5)
        return far
    def onward(e, end, low, depth):
        nonlocal cuts, conv
        v = arr['B'][e] if end else arr['A'][e]
        for g, ge in list(n.inc[v]):
            if g == e or arr['F'][g] & 2 or g in low: continue
            s = clear(g, ge, low); L = ls[g].length
            if s <= 0: continue
            s = max(s, 9.0)
            if s > L / 2 and any({arr['A'][g], arr['B'][g]} & {arr['A'][f], arr['B'][f]} for f in low): s = min(s, 14.0)      # it comes down to meet that road: only its first stretch is bridge
            if L - s < 9:
                arr['F'][g] |= 2; conv += 1
                if depth < 4: onward(g, 1 - ge, low, depth + 1)
            else:
                cuts += 1
                if ge: k = split(g, L - s); arr['F'][k] |= 2
                else: split(g, s); arr['F'][g] |= 2
    def lower(e):
        low = set(f for f in cross[e] if f < NE0 and not (arr['F'][f] & 2 and f > e))
        for f in list(low):
            for v in (arr['A'][f], arr['B'][f]):
                q = [g for g, _x in n.inc[v] if g != f]
                if len(q) == 1 or ls[e].distance(Point(V[v])) < 25: low |= {g for g in q if not arr['F'][g] & 2 and g != e}
        return {f for f in low if f in cross[e] or f not in {g for v in (arr['A'][e], arr['B'][e]) for g, _x in n.inc[v]}}
    for i, j in level:
        up, dn = (j, i) if arr['F'][i] & 4 else (i, j) if arr['F'][j] & 4 else (i, j) if arr['W'][i] <= arr['W'][j] else (j, i)
        q = ls[up].intersection(ls[dn]); q = q.geoms[0] if hasattr(q, 'geoms') else q
        if q.is_empty: continue
        s = ls[up].project(Point(q.coords[0])); L = ls[up].length; h = (arr['W'][up] + arr['W'][dn]) / 2 + 3
        if s - h > 9: up = split(up, s - h); L -= s - h; s = h
        if L - s - h > 9: split(up, s + h)
        arr['F'][up] |= 2; arr['F'][dn] |= 4; cuts += 1
    for e in range(len(ls)):
        if arr['F'][e] & 2 and cross[e]:
            low = lower(e)
            if low: onward(e, 0, low, 0); onward(e, 1, low, 0)
    """a bridge that starts right in a junction with side roads starts a few metres further on instead, so nobody turns on a corner of its deck"""
    back = 0; e = -1
    while e + 1 < len(ls):
        e += 1
        for end in (0, 1):
            if not arr['F'][e] & 2: continue
            v = arr['B'][e] if end else arr['A'][e]; o = [g for g, _x in n.inc[v] if g != e]
            if len(o) < 2 or any(arr['F'][g] & 2 for g in o): continue
            l = ls[e]; L = l.length; s = np.arange(0, min(L - 9, 14) + .01, .5); need = max(arr['W'][g] for g in o) / 2 + 3
            if len(s) < 2: continue
            pt = shapely.line_interpolate_point(l, L - s if end else s); room = np.full(len(s), 99.0)
            for f in lower(e) if cross[e] else (): room = np.minimum(room, shapely.distance(pt, ls[f]) - (arr['W'][e] + arr['W'][f]) / 2)
            ok = np.where(room < 6)[0]; far = min(need, s[ok[0]] if len(ok) else s[-1])
            if far < 3: continue
            if end: k = split(e, L - far); arr['F'][k] &= ~2
            else: k = split(e, far); arr['F'][e] &= ~2; cross[k] = set(cross[e])
            back += 1
    log('bridges set back from a junction', back)
    """where one part of a bridge passes over another part of the same bridge (a ramp over the main road), only the stretch right
    above it is a level higher, so the ramp can come down and join the road"""
    comp = {}
    def root(v):
        while comp.setdefault(v, v) != v: v = comp[v]
        return v
    for e in range(len(ls)):
        if arr['F'][e] & 2: comp[root(arr['A'][e])] = root(arr['B'][e])
    n.up = {}; T2 = STRtree(ls); br = [e for e in range(len(ls)) if arr['F'][e] & 2]; todo = []
    for e in br:
        for f in T2.query(ls[e], predicate='crosses'):
            f = int(f)
            if f <= e or not arr['F'][f] & 2 or root(arr['A'][e]) != root(arr['A'][f]) or {arr['A'][e], arr['B'][e]} & {arr['A'][f], arr['B'][f]} and ls[e].intersection(ls[f]).geom_type == 'Point' and min(np.hypot(*(np.array(ls[e].intersection(ls[f]).coords[0]) - V[v])) for v in {arr['A'][e], arr['B'][e]} & {arr['A'][f], arr['B'][f]}) < 25: continue
            up, dn = (e, f) if arr['LV'][e] > arr['LV'][f] or arr['LV'][e] == arr['LV'][f] and arr['W'][e] <= arr['W'][f] else (f, e)
            todo.append((up, dn, Point(shapely.get_coordinates(ls[e].intersection(ls[f]))[0])))
    for up, dn, q in todo:
        cand = [k for k in range(len(ls)) if k == up or k >= n.NE and n.par0[k] == n.par0[up]]; up = min(cand, key=lambda k: ls[k].distance(q)); s = ls[up].project(q); L = ls[up].length
        a, b = np.array(ls[up].interpolate(max(0, s - 2)).coords[0]), np.array(ls[up].interpolate(min(L, s + 2)).coords[0]); t = b - a; t /= np.hypot(*t) or 1
        k = ls[dn].project(q); a, b = np.array(ls[dn].interpolate(max(0, k - 2)).coords[0]), np.array(ls[dn].interpolate(min(ls[dn].length, k + 2)).coords[0]); r = b - a; r /= np.hypot(*r) or 1
        h = min(60.0, (arr['W'][dn] / 2 + arr['W'][up] / 2 * abs(t @ r)) / max(.25, abs(t[0] * r[1] - t[1] * r[0])) + 7)
        if s - h > 9: up = split(up, s - h); L -= s - h; s = h
        if L - s - h > 9: split(up, s + h)
        n.up[up] = dn; cuts += 1
    log('ramps over their own bridge', len(todo))
    for q in arr: setattr(n, q, np.array(arr[q]))
    n.V = np.array(V); n.NV = len(V); n.NE = len(ls)
    log('bridges carried on: %d roads cut, %d made bridge whole' % (cuts, conv))


def dirs(n, v, look=12.0):
    out = []
    for e, end in n.inc[v]:
        p = n.L[e][::-1] if end else n.L[e]
        s = np.r_[0, plen(p).cumsum()]; t = min(look, s[-1] * 0.7)
        q = np.array([np.interp(t, s, p[:, 0]), np.interp(t, s, p[:, 1])]) - p[0]; q /= np.hypot(*q) or 1
        out.append((e, end, q))
    return out


def through(n):
    """at each junction, the pairs of roads that carry straight on through it"""
    n.thru = {}
    for v in range(n.NV):
        d = dirs(n, v); k = len(d)
        if k < 2: continue
        c = []
        for i in range(k):
            for j in range(i + 1, k):
                if d[i][0] == d[j][0]: continue
                cs = -float(d[i][2] @ d[j][2]); lim = 0.5 if k == 2 else 0.88
                if cs < lim: continue
                a, b = d[i][0], d[j][0]
                c.append((cs + 0.25 * (n.NM[a] == n.NM[b] and n.NM[a] > 0) - 0.03 * (n.C[a] + n.C[b]) - 0.05 * abs(n.C[a] - n.C[b]), i, j))
        used = set(); pr = []
        ring = [i for i in range(k) if n.F[d[i][0]] & 16]
        if len(ring) == 2: c = [(9.0, ring[0], ring[1])]
        for _s, i, j in sorted(c, reverse=True):
            if i in used or j in used: continue
            used |= {i, j}; pr.append((d[i][0], d[i][1], d[j][0], d[j][1]))
        if pr: n.thru[v] = pr


def grid(n):
    """fit points: unknown 0..NV-1 are the junctions, then the inside points of each road"""
    k = n.NV; n.idx = []; n.sp = []; pts = [n.V]
    for e in range(n.NE):
        p = n.L[e]; s = np.r_[0, plen(p).cumsum()]; m = max(2, int(round(s[-1] / STEP))); t = np.linspace(0, s[-1], m + 1)
        q = np.c_[np.interp(t, s, p[:, 0]), np.interp(t, s, p[:, 1])]
        n.idx.append(np.r_[n.A[e], np.arange(k, k + m - 1), n.B[e]]); k += m - 1; pts.append(q[1:-1]); n.sp.append(max(s[-1] / m, 0.05))
    n.NU = k; n.U = np.vstack(pts)


def triples(n):
    """(i0,i1,i2,l1,l2,edge) for every three neighbouring fit points, through the junctions too"""
    I = []; lens = []; ed = []
    for e in range(n.NE):
        ix = n.idx[e]; I.append(np.c_[ix[:-2], ix[1:-1], ix[2:]]); lens.append(np.full((len(ix) - 2, 2), n.sp[e])); ed.append(np.full(len(ix) - 2, e))
    ti, tl, te = [], [], []
    for v, pr in n.thru.items():
        for a, ea, b, eb in pr:
            ti.append((n.idx[a][-2 if ea else 1], v, n.idx[b][-2 if eb else 1])); tl.append((n.sp[a], n.sp[b])); te.append(a)
    return np.vstack(I + [np.array(ti)]), np.vstack(lens + [np.array(tl)]), np.concatenate(ed + [np.array(te)])


def bend(n, I, l):
    r = np.arange(len(I)); l1, l2 = np.maximum(l[:, 0], 1.0), np.maximum(l[:, 1], 1.0); c = 2 / (l1 + l2); w = np.sqrt((l1 + l2) / 2)
    return sp.csr_matrix((np.r_[c / l1 * w, -c * (1 / l1 + 1 / l2) * w, c / l2 * w], (np.r_[r, r, r], np.r_[I[:, 0], I[:, 1], I[:, 2]])), (len(I), n.NU))


def mass(n):
    m = np.full(n.NU, 0.01)
    for e in range(n.NE): m[n.idx[e]] += n.sp[e]
    return m


def solver(K): return spl.splu(K, permc_spec='MMD_AT_PLUS_A', diag_pivot_thresh=0, options={'SymmetricMode': True}).solve


def apart(n, over, deck):
    """pairs of roads on two levels: a bridge and the ramps leading to it, against the road below and its ends"""
    out = set()
    def near(e):
        got = {e}; todo = [e]
        while todo:
            q = todo.pop()
            for g in {g for v in (n.A[q], n.B[q]) for g, _x in n.inc[v]} - got:
                got.add(g)
                if deck[g] and len(got) < 40: todo.append(g)
        return got
    for a, b in over: out |= {(int(i), int(j)) for i in near(a) for j in near(b) if i != j}
    return out | {(j, i) for i, j in out}


def stops(n):
    """a street that ends against a road it does not join stops short of it"""
    from shapely.ops import substring
    ls = [LineString(p) for p in n.L]; T = STRtree(ls); k = 0
    for v in range(n.NV):
        if len(n.inc[v]) != 1: continue
        e, end = n.inc[v][0]; L = ls[e].length; P = Point(n.V[v]); g = [int(f) for f in T.query(P.buffer(n.W.max()), predicate='intersects') if f != e and not {n.A[e], n.B[e]} & {n.A[f], n.B[f]}]
        if not g or n.F[e] & 16: continue
        for s in np.arange(0, min(L - 12, 16), 1.0):
            q = ls[e].interpolate(L - s if end else s)
            if all(q.distance(ls[f]) > (n.W[e] + n.W[f]) / 2 + 2.5 for f in g): break
        else: continue
        if s > 0: ls[e] = substring(ls[e], 0, L - s) if end else substring(ls[e], s, L); n.L[e] = np.array(ls[e].coords); n.V[v] = n.L[e][-1 if end else 0]; k += 1
    log('dead ends pulled back from a road they do not join', k)


def ease(p, R, pin=(True, True)):
    """a line with no bend tighter than R: the tip of a sharp bend is drawn in and its shoulders pushed out, the way a hairpin is built"""
    def even(q, d=2.0):
        s = np.r_[0, plen(q).cumsum()]; m = max(4, int(round(s[-1] / d))); t = np.linspace(0, s[-1], m + 1); return np.c_[np.interp(t, s, q[:, 0]), np.interp(t, s, q[:, 1])]
    q = even(p); w = 2
    for it in range(1500):
        if len(q) < 2 * w + 3: return p
        a, b, c = q[:-2 * w], q[w:-w], q[2 * w:]; v = (a + c) / 2 - b; sag = np.hypot(*v.T); half = np.hypot(*(c - a).T) / 2
        want = np.where(half < R * .98, R - np.sqrt(np.maximum(R * R - half ** 2, 0)), half); ov = np.maximum(0, sag - want)
        if ov.max() < .02: break
        mv = v / np.maximum(sag, 1e-9)[:, None] * (ov * .11)[:, None]; d = np.zeros_like(q); d[w:-w] += mv * .9; d[:-2 * w] -= mv; d[2 * w:] -= mv
        if pin[0]: d[0] = 0
        if pin[1]: d[-1] = 0
        q = q + d
        if it % 4 == 3: q = even(q)
    return q


def tightest(p, w=4.0):
    s = np.r_[0, plen(p).cumsum()]; t = np.arange(0, s[-1], 1.0); k = int(w)
    if len(t) < 2 * k + 2: return 99.0
    x = np.c_[np.interp(t, s, p[:, 0]), np.interp(t, s, p[:, 1])]; a, b, c = x[:-2 * k], x[k:-k], x[2 * k:]
    ar = np.abs((b - a)[:, 0] * (c - a)[:, 1] - (b - a)[:, 1] * (c - a)[:, 0]) / 2; return float((np.hypot(*(b - a).T) * np.hypot(*(c - b).T) * np.hypot(*(c - a).T) / np.maximum(4 * ar, 1e-6)).min())


def bends(n):
    """hairpins and corners wide enough for a car to stay in its own lane"""
    k = kv = 0; far = 0; left = []; lim = lambda e: 11.0 if n.C[e] <= 5 else 9.5
    def straight(p):                             # a kink within a few metres of a junction is only untidy drawing
        s = np.r_[0, plen(p).cumsum()]; L = s[-1]
        return p if L < 26 else p[(s < .01) | (s > L - .01) | (s > 10) & (s < L - 10)]
    def solve(p, R):
        """the widest bend that stays near where the road was"""
        q = straight(p)
        if tightest(q) > R * .8: return q
        for r in (R, R * .85, R * .7):
            new = ease(q, r); d = shapely.hausdorff_distance(LineString(new), LineString(p))
            if d < 14 and tightest(new) > r * .75: return new
        return q
    for v in range(n.NV):                        # a corner where one road simply turns into the next
        q = n.inc[v]
        if len(q) != 2 or q[0][0] == q[1][0]: continue
        (e, ee), (f, fe) = q; p1 = n.L[e] if ee else n.L[e][::-1]; p2 = n.L[f][::-1] if fe else n.L[f]
        if (n.F[e] | n.F[f]) & 18 or plen(p1).sum() < 8 or plen(p2).sum() < 8: continue
        d1, d2 = p1[-1] - p1[-2], p2[1] - p2[0]; th = abs(math.atan2(d1[0] * d2[1] - d1[1] * d2[0], d1 @ d2)); R = min(lim(e), lim(f), min(plen(p1).sum(), plen(p2).sum()) * .8 / max(.3, math.tan(min(th, 2.6) / 2))); al = np.vstack([p1, p2[1:]])
        if R < 3.5 or tightest(al) > R * .8: continue          # no room for a curve: it stays a corner
        new = solve(al, R); s = np.r_[0, plen(new).cumsum()]; t = np.linspace(0, s[-1], max(4, int(s[-1] // 2) + 1)); new = np.c_[np.interp(t, s, new[:, 0]), np.interp(t, s, new[:, 1])]
        i = np.hypot(*(new - n.V[v]).T).argmin(); i = min(max(i, 2), len(new) - 3); a, b = new[:i + 1], new[i:]; far = max(far, np.hypot(*(new[i] - n.V[v])))
        if len(a) < 2 or len(b) < 2: continue
        n.V[v] = new[i]; n.L[e] = a if ee else a[::-1].copy(); n.L[f] = b[::-1].copy() if fe else b; kv += 1
    for e in range(n.NE):
        if n.F[e] & 18 or tightest(n.L[e]) > lim(e) * .8: continue
        new = solve(n.L[e], lim(e)); far = max(far, shapely.hausdorff_distance(LineString(new), LineString(n.L[e]))); n.L[e] = new; k += 1
        if tightest(new) < 6: left.append((e, n.hdr['names'][n.NM[e]], n.L[e][len(new) // 2].round().astype(int).tolist(), round(tightest(new), 1)))
    log('sharp bends opened up: %d roads, %d corners between two roads, moved at most %.1f m; still tight:' % (k, kv, far), left)


def ports(n):
    """where a road splits into parts, or parts join into one road, each part gets its own place across the road:
    (road, end) -> (sideways offset, width there). Left is the side we drive on."""
    out = {}
    for v in range(n.NV):
        if len(n.inc[v]) < 3 or any(n.F[e] & 16 for e, _x in n.inc[v]): continue
        d = dirs(n, v, 24.0); best = None
        for m in d:
            fan = [q for q in d if q[0] != m[0] and -(q[2] @ m[2]) > .8 and n.F[q[0]] & 1 and n.W[q[0]] < n.W[m[0]] + .1]
            if len(fan) >= 2 and len(fan) >= len(d) - 1 - sum(1 for q in d if q[0] != m[0] and abs(q[2] @ m[2]) < .5) and (best is None or (n.W[m[0]], -n.C[m[0]]) > best[0]): best = ((n.W[m[0]], -n.C[m[0]]), m, fan)
        if not best: continue
        _k, m, fan = best; M = m[0]; t = -m[2]; L = np.array([t[1], -t[0]]); two = not n.F[M] & 1
        for sense in (0, 1):                                    # 0: leaving into this part, 1: coming out of it
            g = sorted((q for q in fan if q[1] == sense), key=lambda q: -(q[2] @ L))
            if not g: continue
            H = n.W[M] / 2 if two else n.W[M]; c = (H / 2 if two else 0.0) * (1 if sense == 0 else -1); w = [min(n.W[q[0]], H) for q in g]
            lo, hi = c + H / 2 - w[0] / 2, c - H / 2 + w[-1] / 2
            for k, q in enumerate(g): out[(q[0], q[1])] = ((lo + (hi - lo) * k / (len(g) - 1) if len(g) > 1 else c) * L, w[k])
    return out


def arrange(n):
    """moves roads sideways, smoothly along their length, so that parts of a road start in their own lanes and carriageways
    side by side have room for a median between them. One least-squares fit; junctions may move as well."""
    U = n.U; n.port = ports(n); off = np.r_[0, np.cumsum([len(ix) for ix in n.idx])]; ND = off[-1]; N = ND + 2 * n.NV
    P = np.vstack([U[ix] for ix in n.idx]); own = np.repeat(np.arange(n.NE), np.diff(off)); nrm = np.zeros_like(P)
    for e in range(n.NE):
        q = U[n.idx[e]]; t = np.gradient(q, axis=0); t /= np.maximum(1e-9, np.hypot(*t.T))[:, None]; nrm[off[e]:off[e + 1]] = np.c_[-t[:, 1], t[:, 0]]
    fixed = (n.F[own] & 16) > 0; P0 = P.copy(); x = np.zeros(N); R, C, D_, B = [], [], [], []; k = 0
    def row(cs, b):
        nonlocal k
        for c, v in cs: R.append(k); C.append(c); D_.append(v)
        B.append(b); k += 1
    for e in range(n.NE):
        a, b = off[e], off[e + 1]; h = n.sp[e]; w = (30 / (2 * math.pi)) ** 2 / h ** 2 * math.sqrt(h)
        for i in range(a + 1, b - 1): row([(i - 1, w), (i, -2 * w), (i + 1, w)], 0)
        for end, i, j, v in ((0, a, a + 1, n.A[e]), (1, b - 1, b - 2, n.B[e])):
            o = n.port.get((e, end)); row([(i, 60), (ND + 2 * v, -60 * nrm[i, 0]), (ND + 2 * v + 1, -60 * nrm[i, 1])], 60 * float(nrm[i] @ o[0]) if o else 0)
            if o: g = 4 / h; row([(j, g), (i, -g)], 0)             # it runs straight on from there
    for v, pr in n.thru.items():
        for a, ea, b, eb in pr:
            if (a, ea) in n.port or (b, eb) in n.port: continue
            ia, ja = (off[a + 1] - 1, off[a + 1] - 2) if ea else (off[a], off[a] + 1); ib, jb = (off[b + 1] - 1, off[b + 1] - 2) if eb else (off[b], off[b] + 1); sg = 1 if ea != eb else -1; w = 6.0
            row([(ja, w / n.sp[a]), (ia, -w / n.sp[a]), (jb, sg * w / n.sp[b]), (ib, -sg * w / n.sp[b])], 0)
    pull = np.r_[np.where(fixed, 200.0, .35), np.full(2 * n.NV, 1.5)]
    for e in np.where(n.F & 16)[0]:
        for v in (n.A[e], n.B[e]): pull[ND + 2 * v:ND + 2 * v + 2] = 200
    base = sp.csr_matrix((D_, (R, C)), (k, N)); bb = np.array(B)
    """pairs of roads running side by side, closer than they should be"""
    br = np.array([bool(f & 2) for f in n.F]); one = (n.F & 1) > 0; rows = {}
    ls = [LineString(P[off[e]:off[e + 1]]) for e in range(n.NE)]; qa, qb = STRtree(ls).query(ls, predicate='crosses')
    two = apart(n, [(i, j) for i, j in zip(qa, qb) if br[i] and i != j and crossing(n, ls, i, j) is not None], br) | n.uneven; two = np.array(sorted(i * n.NE + j for i, j in two) or [-1]); log('pairs of roads on two levels', len(two) // 2)
    for it in range(7):
        ls = [LineString(P[off[e]:off[e + 1]]) for e in range(n.NE)]; tree = STRtree(ls); pts = shapely.points(P); qa, qb = tree.query(pts, predicate='dwithin', distance=n.W.max() + 4.5)
        ok = own[qa] != qb; qa, qb = qa[ok], qb[ok]; LS = np.array(ls, dtype=object); dist = shapely.distance(pts[qa], LS[qb])
        lev2 = np.isin(own[qa] * n.NE + qb, two); gap = np.where(lev2, 4.0, np.where(one[own[qa]] & one[qb], 1.5, 2.6)); need = (n.W[own[qa]] + n.W[qb]) / 2 + gap; ok = (dist < need + .2) & (br[own[qa]] == br[qb]); qa, qb, dist, need, lev2 = qa[ok], qb[ok], dist[ok], need[ok], lev2[ok]
        fr = shapely.line_locate_point(LS[qb], pts[qa]); near = np.array([l.coords[0] for l in shapely.line_interpolate_point(LS[qb], fr)]) if len(qa) else np.zeros((0, 2)); act = 0; worst = 0
        for a, f, dd, nd, s0, q, l2 in zip(qa, qb, dist, need, fr, near, lev2):
            e = own[a]; m = off[f + 1] - off[f]; u = s0 / max(1e-6, ls[f].length) * (m - 1); i = min(int(u), m - 2); tt = u - i; i += off[f]
            if s0 <= .01 or s0 >= ls[f].length - .01: continue
            nf = nrm[i] * (1 - tt) + nrm[i + 1] * tt; c = nrm[a] @ nf
            if abs(c) < .93: continue
            sh = {n.A[e], n.B[e]} & {n.A[f], n.B[f]}
            if any(np.hypot(*(P[a] - U[v])) < (48 if l2 else 75) and (((e, 0) in n.port or (e, 1) in n.port) and ((f, 0) in n.port or (f, 1) in n.port) or np.hypot(*(P[a] - U[v])) < 40) for v in sh): continue
            r = P0[a] - (P0[i] * (1 - tt) + P0[i + 1] * tt); side = r @ nrm[a]; sg = 1 if side >= 0 else -1; key = (int(a), int(f)); w = rows.get(key, (0,))[0]
            w = max(3.0, w * 1.8) if dd < nd - .1 else w; w = min(w, 60)
            if w: rows[key] = (w, sg, i, tt, float(c), abs(side), nd)
            if dd < nd - .3: act += 1; worst = max(worst, nd - dd)
        r_, c_, d_, b_ = [], [], [], []
        for q, ((a, f), (w, sg, i, tt, c, s0, nd)) in enumerate(rows.items()): r_ += [q] * 3; c_ += [a, i, i + 1]; d_ += [w * sg, -w * sg * c * (1 - tt), -w * sg * c * tt]; b_.append(w * (nd - s0))
        log('side by side round %d: %d points too close (worst %.1f m)' % (it, act, worst))
        S = sp.csr_matrix((d_, (r_, c_)), (max(1, len(b_)), N)); K = (base.T @ base + S.T @ S + sp.diags(pull ** 2)).tocsc(); x = solver(K)(base.T @ bb + S.T @ np.array(b_ or [0.0]))
        x[:ND][fixed] = 0; P = P0 + nrm * x[:ND, None]
    """junctions that moved take the ends of their roads along, also lengthwise"""
    Vd = x[ND:].reshape(-1, 2); n.UE = []
    for e in range(n.NE):
        a, b = off[e], off[e + 1]; p = P[a:b].copy(); s = np.arange(b - a) * n.sp[e]
        if not n.F[e] & 16:
            for end, v in ((0, n.A[e]), (1, n.B[e])):
                o = n.port.get((e, end)); want = U[v] + Vd[v] + (o[0] if o else 0); d = want - p[-1 if end else 0]; k_ = np.clip(1 - (s[::-1] if end else s) / max(25.0, 4 * np.hypot(*d)), 0, 1); k_ = k_ * k_ * (3 - 2 * k_); p += d * k_[:, None]
        n.UE.append(p)
    n.V = U[:n.NV] + Vd; n.U = U.copy(); n.U[:n.NV] = n.V
    for e in range(n.NE): n.U[n.idx[e][1:-1]] = n.UE[e][1:-1]
    log('roads moved sideways: %.0f km by more than 0.3 m, most %.1f m; %d split points; junctions moved at most %.1f m' % (sum(n.sp[own[i]] for i in np.where(np.abs(x[:ND]) > .3)[0]) / 1000, np.abs(x[:ND]).max(), len(n.port), np.hypot(*Vd.T).max()))


def curves(n):
    """step 1: smooth centrelines"""
    I, l, ed = triples(n); D = bend(n, I, l); M = mass(n)
    lam = (24 / (2 * math.pi)) ** 4
    wt = np.full(n.NU, 1.0); dg = np.array([len(x) for x in n.inc]); wt[:n.NV][dg == 1] = 50
    for e in np.where(n.F & 16)[0]: wt[n.idx[e]] = 3000
    K = (sp.diags(M * wt) + lam * (D.T @ D)).tocsc(); f = solver(K)
    U = np.c_[f(M * wt * n.U[:, 0]), f(M * wt * n.U[:, 1])]
    log('centrelines moved: mean %.2f m, max %.2f m' % (np.hypot(*(U - n.U).T).mean(), np.hypot(*(U - n.U).T).max()))
    n.U = U; n.V = U[:n.NV]; arrange(n)
    """back to polylines: a spline through the fit points, thinned to what the curve needs, no span over 7.8 m"""
    tan = {}
    for v, pr in n.thru.items():
        for a, ea, b, eb in pr:
            pa, pb = n.UE[a][-2 if ea else 1], n.UE[b][-2 if eb else 1]; t = pb - pa; t = t / (np.hypot(*t) or 1)
            tan[(a, ea)] = t if ea else -t; tan[(b, eb)] = -t if eb else t       # along each road's own direction
    log('fitted'); n.L = []; n.par = []
    for e in range(n.NE):
        q = n.UE[e]; s = np.r_[0, np.maximum(plen(q), 1e-3).cumsum()]
        bc = ((1, tan[(e, 0)]) if (e, 0) in tan else (2, np.zeros(2)), (1, tan[(e, 1)]) if (e, 1) in tan else (2, np.zeros(2)))
        cs = CubicSpline(s, q, bc_type=bc); m = max(2, int(math.ceil(s[-1] / 1.5))); t = np.linspace(0, s[-1], m + 1); d = cs(t)
        keep = [0]; i = 0
        while i < m:
            j = i + 1
            while j < m and t[j + 1] - t[i] <= 7.7:
                seg = d[j + 1] - d[i]; L = np.hypot(*seg) or 1e-9; mid = d[i + 1:j + 1] - d[i]
                if np.abs(mid[:, 0] * seg[1] - mid[:, 1] * seg[0]).max() / L > 0.035: break
                j += 1
            keep.append(j); i = j
        n.L.append(d[keep]); n.par.append(t[keep] / s[-1])


def bridge_kinds(n, land):
    """a road tagged as a bridge is drawn as one only if there is something to span: water, another road, or a real drop"""
    ls = [LineString(p) for p in n.L]; tree = STRtree(ls); br = [e for e in range(n.NE) if n.F[e] & 2]
    n.over = []                                  # (upper road, its fraction, lower road, its fraction)
    real = np.zeros(n.NE, bool)
    for e in br:
        for g in tree.query(ls[e], predicate='crosses'):
            if g == e or n.F[g] & 2 and g > e: continue
            q = crossing(n, ls, e, g)
            if q is None: continue
            real[e] = True
            n.over.append((e, ls[e].project(q, normalized=True), int(g), ls[g].project(q, normalized=True)))
        p = n.L[e]; s = np.r_[0, plen(p).cumsum()] / max(1e-6, ls[e].length); g = land.h(*p.T)
        chord = max(g[0], 1.5) * (1 - s) + max(g[-1], 1.5) * s
        if (chord - g).max() > 2.2 or land.water(*p.T).any(): real[e] = True
    """a run of joined bridge pieces is one bridge"""
    for _ in range(6):
        for v in range(n.NV):
            b = [e for e, _x in n.inc[v] if n.F[e] & 2]
            if len(b) >= 2 and len(b) == len(n.inc[v]) and any(real[b]): real[b] = True
    """decks that pass over other decks are kept apart as levels"""
    comp = np.arange(n.NE); 
    for _ in range(30):
        ch = False
        for v in range(n.NV):
            b = [e for e, _x in n.inc[v] if real[e]]
            if len(b) > 1 and len({comp[e] for e in b}) > 1: comp[b] = min(comp[e] for e in b); ch = True
        if not ch: break
    n.lev = np.zeros(n.NE, int)
    for e, _f in n.up.items():
        if real[e]: n.lev[e] = 1
    for _ in range(4):
        for a, _fa, b, _fb in n.over:
            if not (real[a] and real[b]) or n.lev[a] > n.lev[b]: continue
            if comp[a] != comp[b]: n.lev[(comp == comp[a]) & real] += n.lev[b] + 1 - n.lev[a]
            else: n.lev[a] = n.lev[b] + 1
    n.lev = np.minimum(n.lev, 2); log('decks over decks:', int((n.lev > 0).sum()))
    n.real = real; n.ls = ls; n.tree = tree
    log('bridges: %d tagged, %d real, %d crossings over another road' % (len(br), real.sum(), len(n.over)))


def heights(n, land):
    """step 2: road heights"""
    I, l, ed = triples(n); M = mass(n); cl = n.C[ed]
    lw = np.where(cl <= 1, 170, np.where(cl <= 4, 125, 85.0)); lw = np.where(n.real[ed], 200, lw)
    B2 = bend(n, I, l); D = sp.diags((lw / (2 * math.pi)) ** 2) @ B2
    g = np.where(land.water(*n.U.T), 2.6, np.maximum(land.h(*n.U.T), 1.6)); w = M.copy()      # a causeway stands clear of the waves
    inbr = np.zeros(n.NU, bool)
    for e in np.where(n.real)[0]: inbr[n.idx[e][1:-1]] = True
    for v in range(n.NV):
        if all(n.real[e] for e, _x in n.inc[v]): inbr[v] = True
    w[inbr] *= 1e-4
    g[inbr] = np.maximum(g[inbr], 6)
    """junction planes: near a junction every road lies on one tilted plane through it. Two more unknowns each, its slopes."""
    J = [v for v in range(n.NV) if len(n.inc[v]) >= 2]; n.J = np.array(J); jx = {v: n.NU + 2 * k for k, v in enumerate(J)}; N = n.NU + 2 * len(J)
    r, c, d = [], [], []; k = 0; rj = np.zeros(n.NV); pdist = []
    for v in J:
        ws = sorted((n.W[e] for e, _x in n.inc[v]), reverse=True); R = ws[0] / 2 + (4.5 if len(ws) > 2 else 1.0); rj[v] = R
        for e, end in n.inc[v]:
            ix = n.idx[e][::-1] if end else n.idx[e]
            for m in range(1, len(ix) - (0 if len(ix) > 2 else 1)):
                dist = m * n.sp[e]
                if m > 1 and dist > R * 1.7 + 1: break
                ww = 150.0 * min(1.0, max(0.04, 1 - (dist - R) / (0.8 * R + 1))) ** 2 / (1 if len(ws) > 2 else 4)
                o = n.U[ix[m]] - n.U[v]; r += [k] * 4; pdist.append(dist / R); c += [ix[m], v, jx[v], jx[v] + 1]; d += [ww, -ww, -ww * o[0], -ww * o[1]]; k += 1
    P = sp.csr_matrix((d, (r, c)), (k, N))
    pd = np.array(d[::4]); pn = np.array(pdist) <= 1.35
    reg = sp.csr_matrix((np.full(2 * len(J), 14.0), (np.arange(2 * len(J)), np.arange(n.NU, N))), (2 * len(J), N))
    """roads side by side stay level with each other"""
    r, c, d = [], [], []; k = 0; hwmax = n.W.max() / 2; seen = 0
    ptE = np.zeros(n.NU, int); ptE[:n.NV] = -1; ptF = np.zeros(n.NU)
    for e in range(n.NE): ptE[n.idx[e][1:-1]] = e; ptF[n.idx[e]] = np.linspace(0, 1, len(n.idx[e]))
    P2 = shapely.points(n.U[n.NV:]); qa, qb = n.tree.query(P2, predicate='dwithin', distance=hwmax * 2 + 3)
    pe = ptE[n.NV + qa]; ok = (pe != qb) & (n.real[pe] == n.real[qb])
    def level(a, e, f): return n.lev[e] == n.lev[f] or any(np.hypot(*(n.U[a] - n.V[v])) < 70 for v in {n.A[e], n.B[e]} & {n.A[f], n.B[f]})      # decks parting at a fork part side by side first
    ok &= np.array([o and level(a + n.NV, e, f) for o, a, e, f in zip(ok, qa, pe, qb)]); qa, qb, pe = qa[ok], qb[ok], pe[ok]
    sep = apart(n, [(a, b) for a, _fa, b, _fb in n.over], n.real) | n.uneven
    LS = np.array(n.ls, dtype=object); dist = shapely.distance(P2[qa], LS[qb]); edge = dist - (n.W[pe] + n.W[qb]) / 2
    def free(a, e, f):                           # on two levels, and not yet close to where they meet: no need to be level
        return (int(e), int(f)) in sep and not (n.real[e] and n.real[f] and {n.A[e], n.B[e]} & {n.A[f], n.B[f]}) and not any(np.hypot(*(n.U[a] - n.V[v])) < 52 for v in {n.A[e], n.B[e]} & {n.A[f], n.B[f]})
    ok = (edge < 3.0) & np.array([d < .6 or not free(a + n.NV, e, f) for a, e, f, d in zip(qa, pe, qb, edge)]); qa, qb, pe = qa[ok], qb[ok], pe[ok]
    fr = shapely.line_locate_point(LS[qb], P2[qa], normalized=True)
    for a, b, f, x in zip(qa + n.NV, qb, fr, 5 + 55 * np.clip(((n.W[pe] + n.W[qb]) / 2 + 1.5 - dist[ok]) / 2.5, 0, 1)):
        if f <= 0.0 or f >= 1.0: continue
        ea = ptE[a]; cv = {n.A[ea], n.B[ea]} & {n.A[b], n.B[b]}      # close to the junction they share, its plane already joins them
        if any(np.hypot(*(n.U[a] - n.V[v])) < 1.7 * rj[v] + 1 for v in cv): continue
        ix = n.idx[b]; u = f * (len(ix) - 1); i = min(int(u), len(ix) - 2); t = u - i
        r += [k] * 3; c += [a, ix[i], ix[i + 1]]; d += [x, -x * (1 - t), -x * t]; k += 1
    """the two legs of a tight hairpin"""
    for e in range(n.NE):
        ix = n.idx[e]; m = len(ix)
        if m < 6 or m * n.sp[e] > 1500 or np.hypot(*(n.U[ix[0]] - n.U[ix[-1]])) > 0.8 * m * n.sp[e]: continue
        q = n.U[ix]; D2 = np.hypot(q[:, None, 0] - q[None, :, 0], q[:, None, 1] - q[None, :, 1]); i, j = np.where(np.triu(D2 < n.W[e] + 2, 1))
        for a, b in zip(i, j):
            if (b - a) * n.sp[e] > 3 * n.W[e]: r += [k] * 2; c += [ix[a], ix[b]]; d += [8.0, -8.0]; k += 1
    """two junctions so close that their corners touch share one slope"""
    kj = 0; JV = np.array(J)
    for a, b in cKDTree(n.V[JV]).query_pairs(26.0):
        for v, w_ in ((JV[a], JV[b]), (JV[b], JV[a])):
            o = n.V[w_] - n.V[v]
            if np.hypot(*o) > (rj[v] + rj[w_]) * 0.95 or any((int(e), int(f)) in sep for e, _x in n.inc[v] for f, _y in n.inc[w_] if e != f) or all(n.real[e] for e, _x in n.inc[v]) or all(n.real[e] for e, _x in n.inc[w_]): continue
            x = 60.0; r += [k] * 4; c += [w_, v, jx[v], jx[v] + 1]; d += [x, -x, -x * o[0], -x * o[1]]; k += 1; kj += 1
            r += [k] * 2; c += [JV[a], JV[b]]; d += [25.0, -25.0]; k += 1
            x = 160.0 * (1 - np.hypot(*o) / (rj[v] + rj[w_]))
            for q in (0, 1): r += [k] * 2; c += [jx[v] + q, jx[w_] + q]; d += [x, -x]; k += 1
    """a deck is level from side to side, so the junction at its end is too"""
    for v in JV:
        for e, end in n.inc[v]:
            if n.real[e]:
                ix = n.idx[e]; o = n.U[ix[-2 if end else 1]] - n.V[v]; o = o / (np.hypot(*o) or 1)
                r += [k] * 2; c += [jx[v], jx[v] + 1]; d += [-300.0 * o[1], 300.0 * o[0]]; k += 1
    """a road that only passes close by a junction, without joining it, runs in the junction's plane too"""
    kn = 0; tr = cKDTree(n.U[n.NV:]); near = tr.query_ball_point(n.V[JV], rj[JV] * 1.6 + 1.5)
    for v, pt in zip(JV, near):
        inc = [int(e) for e, _x in n.inc[v]]
        if all(n.real[e] for e in inc): continue
        for a in pt:
            a += n.NV; e = int(ptE[a])
            if e in inc or n.real[e] or any((e, i) in sep for i in inc): continue
            o = n.U[a] - n.V[v]; x = 70.0 * min(1.0, max(0.15, 1.6 - np.hypot(*o) / rj[v])); r += [k] * 4; c += [a, v, jx[v], jx[v] + 1]; d += [x, -x, -x * o[0], -x * o[1]]; k += 1; kn += 1
    S = sp.csr_matrix((d, (r, c)), (max(k, 1), N)); log('level pairs', k, 'of them junctions', kj, 'passing points', kn)
    pad = sp.csr_matrix((D.shape[0], N - n.NU)); D = sp.hstack([D, pad]).tocsr(); B2 = sp.hstack([B2, pad]).tocsr()
    bs = np.sqrt((np.maximum(l[:, 0], 1) + np.maximum(l[:, 1], 1)) / 2); bl = np.where(cl <= 1, .0035, np.where(cl <= 4, .0055, .0085)); bw = np.zeros(len(I)); bt = np.zeros(len(I)); pw = np.ones(P.shape[0])
    K0 = sp.diags(np.r_[w, np.zeros(N - n.NU)]) + D.T @ D + S.T @ S + reg.T @ reg; b0 = np.r_[w * g, np.zeros(N - n.NU)]
    """grade limits and bridge clearances, tightened over a few rounds"""
    sa = np.concatenate([ix[:-1] for ix in n.idx]); sb = np.concatenate([ix[1:] for ix in n.idx]); se = np.concatenate([np.full(len(ix) - 1, e) for e, ix in enumerate(n.idx)])
    sl = np.array(n.sp)[se]; lim = np.where(n.C[se] <= 1, .07, np.where(n.C[se] <= 3, .10, np.where(n.C[se] <= 5, .14, .19))); lim = np.where(n.F[se] & 8, np.maximum(lim, .10), lim); lim = np.where(n.real[se], .06, lim)
    """hairpins and tight bends are laid nearly level, as real ones are"""
    tight = []
    for e in range(n.NE):
        q = np.diff(n.U[n.idx[e]], axis=0); m = len(q); w = max(1, int(round(6.0 / n.sp[e]))); th = np.unwrap(np.arctan2(q[:, 1], q[:, 0]))
        i = np.arange(m); tight.append(np.abs(th[np.minimum(m - 1, i + w)] - th[np.maximum(0, i - w)]))
    tight = np.concatenate(tight); lim = np.where(tight > 1.0, np.minimum(lim, .05), lim); log('tight bends', int((tight > 1.0).sum()))
    gw = np.zeros(len(sa)); gt = np.zeros(len(sa)); cw = np.zeros(len(n.over)); lift = np.zeros(n.NU)
    def at(e, f):
        ix = n.idx[e]; u = f * (len(ix) - 1); i = min(int(u), len(ix) - 2); return ix[i], ix[i + 1], u - i
    OV = [at(a, fa) + at(b, fb) for a, fa, b, fb in n.over]; CLR = 5.6
    lowb = np.where(inbr)[0]; lbw = np.zeros(len(lowb)); wat = land.water(*n.U[lowb].T) | (land.h(*n.U[lowb].T) < 0)
    lb = np.where(wat, 5.0, land.h(*n.U[lowb].T) + 1.5)
    for it in range(20):
        G = sp.csr_matrix((np.r_[-gw, gw], (np.r_[np.arange(len(sa)), np.arange(len(sa))], np.r_[sa, sb])), (len(sa), N))
        rr, cc, dd, tt = [], [], [], []
        for q, (i, j, t, i2, j2, t2) in enumerate(OV):
            if cw[q]: rr += [q] * 4; cc += [i, j, i2, j2]; x = cw[q]; dd += [x * (1 - t), x * t, -x * (1 - t2), -x * t2]
        X = sp.csr_matrix((dd, (rr, cc)), (max(1, len(OV)), N))
        B = sp.csr_matrix((lbw, (np.arange(len(lowb)), lowb)), (len(lowb), N))
        PW = sp.diags(pw) @ P; BW = sp.diags(bw) @ B2
        K = (K0 + G.T @ G + X.T @ X + B.T @ B + PW.T @ PW + BW.T @ BW).tocsc(); b = b0 + BW.T @ (bw * bt * bs) + G.T @ (gw * gt) + X.T @ (cw * CLR) + B.T @ (lbw * lb)
        h = solver(K)(b)
        dh = h[sb] - h[sa]; over = np.abs(dh) / sl > lim
        gw = np.where(over | (gw > 0), np.maximum(gw, 1.0) * np.where(over, 3, 1), 0); gw = np.minimum(gw, 400); gt = np.where(over | (gt != 0), np.sign(dh) * lim * sl * 0.97, 0)
        cu = (B2 @ h) / bs; sharp = np.abs(cu) > bl; bw = np.where(sharp | (bw > 0), np.maximum(bw, 120.0) * np.where(sharp, 1.7, 1), 0); bw = np.minimum(bw, 9000); bt = np.where(sharp | (bt != 0), np.sign(cu) * bl * 0.95, 0)
        off = np.abs(P @ h) / pd; pw = np.minimum(np.where(pn & (off > .03), pw * 1.5, pw), 12)
        clr = np.array([(h[i] * (1 - t) + h[j] * t) - (h[i2] * (1 - t2) + h[j2] * t2) for i, j, t, i2, j2, t2 in OV])
        bad = clr < CLR - 0.3; cw = np.where(bad | (cw > 0), np.maximum(cw, 4.0) * np.where(bad, 1.8, 1), 0)
        lo = h[lowb] < lb - .1; lbw = np.where(lo | (lbw > 0), np.maximum(lbw, 1.0) * np.where(lo, 2, 1), 0)
        log('heights round %d: %d over grade (worst %.0f%%), %d low bridges (worst %.1f m), %d sharp (worst %.3f), %d off their junction plane (worst %.2f m)' % (it, over.sum(), 100 * (np.abs(dh) / sl).max(), bad.sum(), clr.min(), sharp.sum(), np.abs(cu).max(), (pn & (off > .03)).sum(), off[pn].max()))
    q = np.argsort(-np.abs(dh) / sl)[:12]; log('steepest left', [(int(n.C[se[i]]), n.U[sa[i]].round().tolist(), round(float(abs(dh[i]) / sl[i]), 2), int(n.real[se[i]])) for i in q])
    n.H = h[:n.NU]; n.grad = np.zeros((n.NV, 2)); n.grad[J] = h[n.NU:].reshape(-1, 2); n.rj = rj
    n.PH = []
    for e in range(n.NE):
        hh = n.H[n.idx[e]]; t = np.linspace(0, 1, len(hh)); s = np.r_[0, plen(n.L[e]).cumsum()]; s /= s[-1]
        n.PH.append(CubicSpline(t, hh)(s) if len(hh) > 3 else np.interp(s, t, hh))
    n.cut = np.abs(n.H - np.maximum(land.h(*n.U.T), 1.6))[~inbr]
    log('roads sit off the natural land by %.2f m on average, 99%% within %.1f m' % (n.cut.mean(), np.percentile(n.cut, 99)))


def uneven(n):
    """pairs of roads that lie side by side but could not be brought to one height: a ramp that has to climb. They need room between them"""
    out = set(); ls = np.array([LineString(p) for p in n.L], dtype=object); T = STRtree(ls); hs = [np.r_[0, plen(p).cumsum()] for p in n.L]
    pts = []; own = []; hh = []
    for e in range(n.NE):
        if n.real[e]: continue
        t = np.arange(2.0, hs[e][-1] - 2, 4.0); pts.append(np.c_[np.interp(t, hs[e], n.L[e][:, 0]), np.interp(t, hs[e], n.L[e][:, 1])]); own.append(np.full(len(t), e)); hh.append(np.interp(t, hs[e], n.PH[e]))
    X = np.vstack(pts); own = np.concatenate(own); hh = np.concatenate(hh); P = shapely.points(X); qa, qb = T.query(P, predicate='dwithin', distance=n.W.max() + 3); ok = (own[qa] != qb) & ~n.real[qb].astype(bool); qa, qb = qa[ok], qb[ok]
    d = shapely.distance(P[qa], ls[qb]); ok = d < (n.W[own[qa]] + n.W[qb]) / 2 + 2.6; qa, qb = qa[ok], qb[ok]; f = shapely.line_locate_point(ls[qb], P[qa])
    for a, b, s in zip(qa, qb, f):
        e = int(own[a])
        if s <= .1 or s >= hs[b][-1] - .1 or abs(np.interp(s, hs[b], n.PH[b]) - hh[a]) < .45: continue
        if any(np.hypot(*(X[a] - n.V[v])) < 40 for v in {n.A[e], n.B[e]} & {n.A[b], n.B[b]}): continue
        out |= {(e, int(b)), (int(b), e)}
    return out


def widths(n):
    """half width at every point: a street that changes width where it carries on through a junction tapers there"""
    n.HW = [np.full(len(p), n.W[e] / 2) for e, p in enumerate(n.L)]; n.WE = np.c_[n.W, n.W].astype(float); n.TE = np.zeros((n.NE, 2))
    def fit(e, end, w):
        """how long the taper has to be: a part of a road gets wider only as fast as the other half beside it moves away"""
        T = 6 + 9 * abs(n.W[e] / 2 - w / 2); v = n.B[e] if end else n.A[e]; o = [f for f, x in n.inc[v] if f != e and (f, x) in n.port and x != end]
        if not o or w >= n.W[e]: return T
        l = LineString(n.L[e]); s = np.arange(0, min(l.length * .48, 120), 1.0); pt = shapely.line_interpolate_point(l, l.length - s if end else s); room = np.full(len(s), 99.0)
        for f in o: room = np.minimum(room, (shapely.distance(pt, LineString(n.L[f])) - .5) / 2)
        while T < 120:
            k = np.clip(1 - s / T, 0, 1); k = k * k * (3 - 2 * k)
            if np.all(n.W[e] / 2 + (w / 2 - n.W[e] / 2) * k <= np.maximum(room, w / 2) + .1): break
            T += 4
        return T
    def taper(e, end, w):
        n.TE[e, end] = fit(e, end, w); p = n.L[e]; s = np.r_[0, plen(p).cumsum()]; d = s[-1] - s if end else s; T = min(n.TE[e, end], s[-1] * 0.48)
        k = np.clip(1 - d / T, 0, 1); k = k * k * (3 - 2 * k); n.HW[e] = np.maximum(1.6, n.HW[e] + (w / 2 - n.W[e] / 2) * k); n.WE[e, end] = w
    for (e, end), (_o, w) in n.port.items():
        if w < n.W[e] - .1: taper(e, end, w)
    for v, pr in n.thru.items():
        for a, ea, b, eb in pr:
            if abs(n.W[a] - n.W[b]) < 0.15 or (a, ea) in n.port or (b, eb) in n.port: continue
            for e, end in ((a, ea), (b, eb)): taper(e, end, (n.W[a] + n.W[b]) / 2)

    """tight bends are paved wider, as real ones are: the back wheels cut in"""
    k = 0
    for e, p in enumerate(n.L):
        s = np.r_[0, plen(p).cumsum()]
        if n.F[e] & 18 or n.real[e] or s[-1] < 16 or tightest(p, 5.0) > 16: continue
        t = np.linspace(0, s[-1], int(s[-1]) + 1); q = np.c_[np.interp(t, s, p[:, 0]), np.interp(t, s, p[:, 1])]; r = np.full(len(t), 99.0)
        a, b, c = q[:-10], q[5:-5], q[10:]; ar = np.abs((b - a)[:, 0] * (c - a)[:, 1] - (b - a)[:, 1] * (c - a)[:, 0]) / 2
        r[5:-5] = np.hypot(*(b - a).T) * np.hypot(*(c - b).T) * np.hypot(*(c - a).T) / np.maximum(4 * ar, 1e-6)
        x = np.clip((16 - r) / 8, 0, 1) * .9; x = np.array([x[max(0, i - 6):i + 7].max() for i in range(len(x))]); x = np.convolve(np.pad(x, 4, 'edge'), np.ones(9) / 9, 'valid'); x[:3] = x[-3:] = 0
        n.HW[e] = n.HW[e] + np.interp(s, t, x); k += 1
    log('roads widened at tight bends', k)


def relevel(n):
    """two decks that overlap in plan at different heights are drawn as two levels"""
    k = 0; R = np.where(n.real)[0]; ls = {e: LineString(n.L[e]) for e in R}; st = {e: strip(n.L[e], n.HW[e], .6) for e in R}; cum = {e: np.r_[0, plen(n.L[e]).cumsum()] for e in R}
    for _ in range(3):
        ch = 0
        for i, e in enumerate(R):
            for f in R[i + 1:]:
                if n.lev[e] != n.lev[f] or not st[e].intersects(st[f]): continue
                x = st[e].intersection(st[f])
                if x.area < .2: continue
                c = x.representative_point(); a, b = (np.interp(ls[q].project(c), cum[q], n.PH[q]) for q in (e, f))
                if abs(a - b) > 1.5: n.lev[e if a > b else f] = min(2, n.lev[e] + 1); ch += 1
        k += ch
        if not ch: break
    log('decks raised a level', k)


def thin(p, hw, tol=0.025):
    """leave out points a straight line does without; the outline of a road needs far fewer than its centreline"""
    keep = [0]; i = 0; m = len(p) - 1
    while i < m:
        j = i + 1
        while j < m and hw[j] == hw[i] == hw[j + 1]:
            seg = p[j + 1] - p[i]; L = np.hypot(*seg) or 1e-9; mid = p[i + 1:j + 1] - p[i]
            if L > 90 or np.abs(mid[:, 0] * seg[1] - mid[:, 1] * seg[0]).max() / L > tol: break
            j += 1
        keep.append(j); i = j
    return p[keep], hw[keep]


def strip(p, hw, extra=0.0, side=0):
    """the band a road covers; side 1 or -1 gives only one side of it"""
    out = []; i = 0; m = len(p)
    while i < m - 1:
        if abs(hw[i] - hw[i + 1]) < 1e-6:
            j = i + 1
            while j < m - 1 and abs(hw[j + 1] - hw[i]) < 1e-6: j += 1
            l = LineString(p[i:j + 1]); w = hw[i] + extra
            out.append(l.buffer(w * side, single_sided=True, join_style='mitre', mitre_limit=3) if side else l.buffer(w, cap_style='flat', join_style='mitre', mitre_limit=3)); i = j
        else:
            a = max(0, i - 1); t0 = p[i + 1] - p[a]; t1 = p[min(m - 1, i + 2)] - p[i]; n0 = np.array([-t0[1], t0[0]]) / (np.hypot(*t0) or 1); n1 = np.array([-t1[1], t1[0]]) / (np.hypot(*t1) or 1)
            w0, w1 = hw[i] + extra, hw[i + 1] + extra; lo = 0 if side == 1 else -1; hi = 0 if side == -1 else 1
            q = Polygon([p[i] + n0 * w0 * hi, p[i + 1] + n1 * w1 * hi, p[i + 1] + n1 * w1 * lo, p[i] + n0 * w0 * lo]); out.append(q if q.is_valid else q.buffer(0)); i += 1
    return out[0] if len(out) == 1 else unary_union(out)


def polys(g):
    if g.is_empty: return []
    if g.geom_type == 'Polygon': return [g]
    return [q for q in getattr(g, 'geoms', []) for q in polys(q)] if hasattr(g, 'geoms') else []


NET = None


def same_level(f, E, lim=.35, reach=.15):
    """do the roads on both sides of this piece of ground lie at one height there? Around a junction they share they always do"""
    n = NET; c = f.representative_point(); q = []
    for e in E:
        if n.strips[e].distance(f) > reach: continue
        s = np.r_[0, plen(n.L[e]).cumsum()]; l = LineString(n.L[e]); t = l.project(c); p = l.interpolate(t); q.append((e, np.interp(t, s, n.PH[e]), p.x, p.y))
    for i, (e, h, x, y) in enumerate(q):
        for g, h2, x2, y2 in q[i + 1:]:
            if abs(h - h2) > lim + .07 * math.hypot(x - x2, y - y2) and not any(Point(n.V[v]).distance(c) < n.rj[v] * 1.25 + 2 for v in {n.A[e], n.B[e]} & {n.A[g], n.B[g]}): return False
    return True


def chunks(g, d=12.0):
    """the pieces of a shape, long ones cut into squares"""
    for f in polys(g):
        a, b, c, e = f.bounds
        if max(c - a, e - b) < d * 1.5: yield f; continue
        for x in np.arange(a, c, d):
            for y in np.arange(b, e, d): yield from polys(f.intersection(box(x, y, x + d, y + d)))


def junction_patch(v):
    """the kerb returns of one junction: fill each corner between two roads to a curve that suits it"""
    n = NET; legs = n.inc[v]
    near = [e for e in n.tree.query(Point(n.V[v]).buffer(45)) if not n.real[e]]
    if not near: return None
    o = Point(n.V[v]); hw = max(n.W[e] for e, _x in legs) / 2; cl = min(n.C[e] for e, _x in legs); u = max(n.urb[e] for e, _x in legs)
    r = 5.0 if cl >= 5 else 6.5 if cl >= 3 else 8.0
    if u > 150: r = min(r, 4.5)                         # tight city corners
    out = []
    todo = [r, r * .65, r * .42, r * .25]; done = None
    for q in todo:
        R = hw + q * 1.25 + 2.5; disc = o.buffer(R + q * 2, quad_segs=12); U = unary_union([n.strips[e] for e in near] + [n.disc[v]] if n.disc[v] is not None else [n.strips[e] for e in near]).intersection(disc)
        if done is not None: U = U.union(done)
        F = U.buffer(q, quad_segs=6).buffer(-q, quad_segs=6).difference(U); lim = o.buffer(R, quad_segs=12)
        for f in polys(F):
            if f.area > 0.05 and lim.contains(f) and same_level(f, near): out.append(f.buffer(0.02, join_style='mitre'))
        done = unary_union(out) if out else None
    return done


def end_disc(v):
    """the round join under a junction, and the turning head of a dead end"""
    n = NET; legs = n.inc[v]
    if any(n.real[e] for e, _x in legs) and (len(legs) < 3 or all(n.real[e] for e, _x in legs)): return None
    ws = sorted((n.HW[e][-1 if end else 0] for e, end in legs), reverse=True); o = Point(n.V[v])
    if len(legs) == 1:
        e = legs[0][0]
        if not n.sw[e] or n.C[e] < 5: return o.buffer(ws[0], quad_segs=5)
        for r in (7.2, 5.8, 4.8):
            c = o.buffer(r + SWW)
            if len(n.btree.query(c, predicate='intersects')) or any(g != e and n.strips[g].intersects(c) for g in n.tree.query(c)) or n.ls[e].length < 3 * r: continue
            return o.buffer(r, quad_segs=8)
        return o.buffer(ws[0], quad_segs=5)
    return o.buffer(ws[1], quad_segs=5)


def grow(g, d, **kw):
    """buffer, checked: now and then the mitred kind loses whole polygons, so its size is compared with what it must be"""
    if g.is_empty: return g
    A, P = g.area, g.length
    def ok(b): return b.is_valid and (b.area >= A if d > 0 else b.area >= A + d * P * 1.15 - 2)
    b = g.buffer(d, **kw)
    if ok(b): return b
    for f in (lambda: shapely.set_precision(g, 0.01).buffer(d, **kw), lambda: g.simplify(0.02).buffer(d, **kw), lambda: unary_union([q.buffer(d, **kw) for q in polys(g)]), lambda: g.buffer(d, quad_segs=6), lambda: g.simplify(0.05).buffer(d, quad_segs=4)):
        c = f()
        if ok(c): return c
    return g.buffer(0)


def tile_job(k):
    n = NET; ix, iz = k % 240, k // 240; x0, z0 = -HALF + ix * 256, -HALF + iz * 256; T = box(x0, z0, x0 + 256, z0 + 256); M = T.buffer(45, join_style='mitre')
    E = [e for e in n.stree.query(M)]
    gr = [n.strips[e] for e in E if not n.real[e]]; br = [[n.strips[e] for e in E if n.real[e] and n.lev[e] == k_] for k_ in range(3)]
    J = n.ptree.query(M); gr += [n.patches[i] for i in J]
    U = unary_union(gr) if gr else Polygon()
    raw = U; ge = [e for e in E if not n.real[e]]
    for d in (1.2, -1.2): U = grow(U, d, join_style='mitre', mitre_limit=2)
    bad = [f.buffer(.03, join_style='mitre') for f in chunks(U.difference(raw)) if f.area > .25 and not same_level(f, ge)]      # no asphalt between two roads that lie at different heights
    if bad: U = unary_union([U.difference(unary_union(bad)), raw])
    for d in (-0.4, 0.4): U = grow(U, d, join_style='mitre', mitre_limit=2)
    isl = []
    keep = []
    for p in polys(U):
        holes = []
        for h in p.interiors:
            q = Polygon(h)
            if q.area < 14 or q.buffer(-0.55).is_empty: continue
            holes.append(h)
        keep.append(Polygon(p.exterior, holes))
    U = unary_union(keep) if keep else Polygon()
    """narrow land between two carriageways: a kerbed island in town, plain ground outside it"""
    S = Polygon(); I = Polygon()
    sw = [e for e in E if n.sw[e] and not n.real[e]]
    if sw:
        Z = [n.swz[e] for e in sw] + [n.pzone[i] for i in J if n.pzone[i] is not None]
        S = grow(U, SWW, quad_segs=6).intersection(unary_union(Z)).difference(U)
        gap = U.buffer(2.6, quad_segs=3).buffer(-2.6, quad_segs=3).difference(U).buffer(-0.3).buffer(0.3, join_style='mitre')
        near = unary_union([n.ls[e].buffer(25) for e in sw])
        I = unary_union([q for q in polys(gap) if q.area > 6 and q.intersects(near) and q.buffer(0.4).intersection(U).area > 0.3 * q.buffer(0.4).difference(q).area])
        S = S.difference(I.buffer(0.02)).buffer(-0.45, join_style='mitre').buffer(0.45, join_style='mitre', mitre_limit=2.5).difference(U)
        S = unary_union([q for q in polys(S) if q.area > 7])
        """tiny scraps of ground closed in by footpaths become footpath"""
        US = unary_union([U, S, I]); fill = [Polygon(h) for p in polys(US) for h in p.interiors if Polygon(h).area < 25]
        if fill: S = unary_union([S] + [f.difference(U) for f in fill])
        cap = [n.caps[i] for i in n.ctree.query(T)]
        if cap: cap = unary_union(cap).buffer(.05); S, I = (unary_union([q for q in polys(g.difference(cap)) if q.area > 1]) for g in (S, I))
    """the decks"""
    Bs = [None] * 3
    for k_, bk in enumerate(br):
        if not bk: continue
        B = grow(grow(unary_union(bk), .3, join_style='mitre', mitre_limit=2), -.3, join_style='mitre', mitre_limit=2); be = [e for e in E if n.real[e] and n.lev[e] == k_]
        gap = [f.buffer(.03, join_style='mitre') for f in chunks(B.buffer(3, quad_segs=4).buffer(-3, quad_segs=4).difference(B)) if f.area > .05 and same_level(f, be, .7, 4)]      # where a bridge forks, the wedge between its two arms is deck as well
        Bs[k_] = unary_union([B] + gap)
        """a slot between a ramp and the bridge it joins, narrower than a lane or two, is paved: walls round it would stand in the middle of the road"""
        slot = [f for f in (Polygon(h) for p in polys(Bs[k_]) for h in p.interiors) if f.area < 160 and f.buffer(-3.2).is_empty and same_level(f, be, .7)]
        if slot: Bs[k_] = unary_union([Bs[k_]] + [f.buffer(.03, join_style='mitre') for f in slot])
    """a few square metres of ground closed in between a bridge and the road it lands on are paved too"""
    if Bs[0] is not None:
        hole = [f for f in (Polygon(h) for p in polys(unary_union([U, Bs[0]])) for h in p.interiors) if .02 < f.area < 14 or f.buffer(-.55).is_empty]
        hole = [f for f in hole if same_level(f, E, .7)]
        if hole: hole = unary_union(hole).buffer(.03, join_style='mitre'); U = unary_union([U, hole]); S, I = S.difference(hole), I.difference(hole)
    out = []
    def faces(lines, classes, x):
        if not lines: return
        net = shapely.union_all(shapely.set_precision(lines + [T.exterior], 0.01), grid_size=0.01)
        for f in polygonize(net):
            c = f.representative_point()
            if not T.contains(c): continue
            for code, g in classes:
                if g is None or shapely.contains(g, c): out.append((code, f)); break
    Tb = T.buffer(0.5, join_style='mitre')
    ln = [q.boundary for g in (U, S, I) for q in polys(g.intersection(Tb))]
    for g in (U, S, I): shapely.prepare(g)
    ln = [l for l in (l.intersection(T) for l in ln) if not l.is_empty]
    if ln: faces(ln, [(0, U), (2, I), (1, S), (4, None)], 0)
    for k_, B in enumerate(Bs):
        if B is None: continue
        shapely.prepare(B); b = [l for l in (q.boundary.intersection(T) for q in polys(B.intersection(Tb))) if not l.is_empty]
        if b: faces(b, [(5 + k_, B)], 1)
    res = []
    for code, f in out:
        rings = []
        for r in [f.exterior] + list(f.interiors):
            q = np.round((np.array(r.coords)[:-1] - [x0, z0]) * 100).astype(int)
            d = np.any(q != np.roll(q, 1, axis=0), axis=1); q = np.clip(q[d], 0, 25600)
            if len(q) >= 3: rings.append(q)
        if rings and f.area > 0.02: res.append((code, rings))
    return k, res


def shape_key(n):
    import hashlib
    return hashlib.md5(np.vstack(n.L).round(2).tobytes()).hexdigest()


def turn_paths(n):
    """tools/turns14.txt: the few turns where a wheel would run over the kerb (found by tools/lab/bumps.js in the finished game).
    The road is made that much wider there. The list only fits the network it was made from."""
    f = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'turns14.txt')
    if not os.path.exists(f): return []
    d = json.load(open(f))
    if d['key'] != shape_key(n): log('turns14.txt belongs to another network: not used'); return []
    out = [LineString(p).buffer(1.45, quad_segs=4) for p in d['paths']]; log('turns given more room', len(out)); return out


def surface(n):
    global NET
    NET = n
    ring = [Polygon(p) for p in footprints()]
    ring = np.array(ring, dtype=object); ring = np.where(shapely.is_valid(ring), ring, shapely.buffer(ring, 0)); n.bld = ring; n.btree = STRtree(ring); log('buildings', len(ring))
    n.ls = [LineString(p) for p in n.L]; n.tree = STRtree(n.ls)
    n.T = [thin(p, n.HW[e]) for e, p in enumerate(n.L)]
    n.strips = [strip(*t) for t in n.T]
    n.caps = []                                  # where a bridge lands, its own footpaths take over from those on the ground
    for e in np.where(n.real)[0]:
        for v in (n.A[e], n.B[e]):
            if any(not n.real[g] for g, _x in n.inc[v]): n.caps.append(strip(*n.T[e], SWW if n.sw[e] else 0).intersection(Point(n.V[v]).buffer(14)))
    n.ctree = STRtree(n.caps)
    for e in np.where(n.real)[0]:                # a deck laps 0.4 m over what it joins, so no sliver of ground shows at the joint
        p, hw = n.T[e]; a, b = p[0] - p[1], p[-1] - p[-2]
        q = p.copy(); q[0] += a / np.hypot(*a) * .4; q[-1] += b / np.hypot(*b) * .4; n.strips[e] = strip(q, hw)
        if n.sw[e]: n.strips[e] = strip(q, hw, SWW) if not n.F[e] & 1 else unary_union([n.strips[e], strip(q, hw, SWW, -1)])      # its footpaths are part of the deck
    n.stree = STRtree(n.strips)
    """a one-way carriageway with its twin close on the driver's right has no footpath on that side"""
    n.side = np.where(n.sw > 0, 3, 0)
    for e in range(n.NE):
        if not n.sw[e] or not n.F[e] & 1 or n.F[e] & 16: continue
        l = n.ls[e]; hit = tot = 0
        for f in np.linspace(.1, .9, 7):
            q = np.array(l.interpolate(f, normalized=True).coords[0]); q2 = np.array(l.interpolate(min(1, f + .02), normalized=True).coords[0]); tt = q2 - q; tt /= np.hypot(*tt) or 1
            a = q + np.array([-tt[1], tt[0]]) * (n.W[e] / 2 + .6); c = q + np.array([-tt[1], tt[0]]) * (n.W[e] / 2 + 16); pr = LineString([a, c]); tot += 1
            for g in n.stree.query(pr, predicate='intersects'):
                if g != e and n.F[g] & 1 and abs(np.dot(n.L[g][-1] - n.L[g][0], tt)) > .8 * np.hypot(*(n.L[g][-1] - n.L[g][0])): hit += 1; break
        if hit * 2 > tot: n.side[e] = 1
    n.side[n.real & (n.sw > 0) & ((n.F & 1) > 0)] = 1
    log('one-sided footpaths', int((n.side == 1).sum()))
    n.swz = [None] * n.NE
    for e in range(n.NE):
        if n.sw[e] and not n.real[e]: n.swz[e] = strip(*n.T[e], SWW + .02) if n.side[e] == 3 else unary_union([strip(*n.T[e], SWW + .02, -1), n.strips[e]])
    with Pool(4) as p: n.disc = p.map(end_disc, range(n.NV), 200)
    log('junction joins'); J = [v for v in range(n.NV) if len(n.inc[v]) >= 2 and not (len(n.inc[v]) == 2 and v in n.thru) and any(not n.real[e] for e, _x in n.inc[v])]
    NET = n
    with Pool(4) as p: pt = p.map(junction_patch, J, 50)
    P, Z = [], []
    for v in range(n.NV):
        if n.disc[v] is None: continue
        P.append(n.disc[v]); e = n.inc[v][0][0]; Z.append(n.disc[v].buffer(SWW + .02) if (len(n.inc[v]) == 1 and n.sw[e]) or (len(n.inc[v]) >= 2 and all(n.sw[e] for e, _x in n.inc[v])) else None)
    np_ = 0
    for v, q in zip(J, pt):
        if q is None: continue
        for f in polys(q):
            np_ += 1; P.append(f); hit = [e for e, _x in n.inc[v] if n.sw[e] and n.strips[e].distance(f) < .3]; tot = [e for e, _x in n.inc[v] if n.strips[e].distance(f) < .3]
            Z.append(f.buffer(SWW + .3) if len(hit) >= 2 or (len(hit) == 1 and len(tot) == 1) else None)
    for q in turn_paths(n):
        P.append(q); hit = [e for e in n.tree.query(q, predicate='intersects') if not n.real[e] and n.sw[e]]; Z.append(q.buffer(SWW + .1) if hit else None)
    n.patches, n.pzone = P, Z; n.ptree = STRtree(P); log('kerb returns', np_)
    ks = set()
    for g in n.strips + P:
        a, b_, c, d = g.bounds
        for i in range(int((a - 3 + HALF) // 256), int((c + 3 + HALF) // 256) + 1):
            for j in range(int((b_ - 3 + HALF) // 256), int((d + 3 + HALF) // 256) + 1):
                if 0 <= i < 240 and 0 <= j < 240: ks.add(j * 240 + i)
    ks = sorted(ks); NET = n
    only = os.environ.get('TILES')
    if only: a, b_, c, d = map(float, only.split(',')); ks = [k for k in ks if a <= -HALF + (k % 240) * 256 <= c and b_ <= -HALF + (k // 240) * 256 <= d]
    log('tiles', len(ks))
    with Pool(4) as p: res = p.map(tile_job, ks, 20)
    n.tiles = res; log('tiles cut')


def trim_job(v):
    """how far each road's own plain stretch starts from this junction: past the kerb returns"""
    n = NET; out = []
    for e, end in n.inc[v]:
        l = n.ls[e]; L = l.length; mx = min(30, L * .46); t = 0.0; near = [n.strips[g] for g, _x in n.inc[v] if g != e and not n.real[g]] + [n.patches[i] for i in n.ptree.query(l) if n.patches[i].distance(Point(n.V[v])) < 40]
        for s in np.arange(0, mx + .01, .5):
            d = L - s if end else s; q = np.array(l.interpolate(d).coords[0]); q2 = np.array(l.interpolate(d - .5 if d + .5 > L else d + .5).coords[0]); tt = q2 - q; tt /= np.hypot(*tt) or 1
            o = np.array([-tt[1], tt[0]]) * (n.W[e] / 2 + .35)
            if any(g.intersects(Point(q + o)) or g.intersects(Point(q - o)) for g in near): t = s + .5
            elif s > t + 4: break
        out.append((e, end, min(t, mx)))
    return out


def trims(n):
    out = np.zeros((n.NE, 2))
    with Pool(4) as p: res = p.map(trim_job, [v for v in range(n.NV) if len(n.inc[v]) >= 3], 50)
    for r in res:
        for e, end, t in r: out[e, end] = t
    return out


def main():
    src, o1, o2 = sys.argv[1:4]; keep = os.environ.get('KEEP')      # KEEP=file saves the fit, so only the surface is redone next time
    if keep and os.path.exists(keep): n = pickle.load(open(keep, 'rb'))
    else:
        land = Land(); n = read_net(src); log('read', n.NE, 'roads'); bends(n); stops(n); long_bridges(n); n.uneven = set(); L0, V0 = n.L, n.V
        n.sw = footpaths(n); log('footpath streets', int(n.sw.sum())); through(n)
        for turn in range(4):
            n.L, n.V = [p.copy() for p in L0], V0.copy(); grid(n); curves(n); log('curves'); bridge_kinds(n, land); heights(n, land); more = uneven(n) - n.uneven
            log('side by side but not level:', len(more) // 2, 'pairs', sorted(n.V[n.A[i]].round().astype(int).tolist() + [n.hdr['names'][n.NM[i]], n.hdr['names'][n.NM[j]]] for i, j in more if i < j)[:12])
            if not more or turn == 3: break
            n.uneven |= more
        n.tree = n.ls = None
        if keep: pickle.dump(n, open(keep, 'wb'))
    widths(n); relevel(n)
    """the surface depends on the shape of the roads only, so with KEEP it is reused when just the heights have changed"""
    import hashlib
    key = hashlib.md5(b''.join(np.ascontiguousarray(a).tobytes() for a in (np.vstack(n.L).round(3), np.concatenate(n.HW), n.real, n.lev, n.sw, n.A, n.B, n.F))).hexdigest() + str(os.environ.get('TILES'))
    old = pickle.load(open(keep + '.surf', 'rb')) if keep and os.path.exists(keep + '.surf') else {}
    if old.get('key') == key: n.tiles, n.side, tr, n.bld, n.btree = old['tiles'], old['side'], old['tr'], old['bld'], STRtree(old['bld']); log('surface unchanged')
    else:
        surface(n); tr = trims(n); log('trims')
        if keep: pickle.dump({'key': key, 'tiles': n.tiles, 'side': n.side, 'tr': tr, 'bld': n.bld}, open(keep + '.surf', 'wb'))
    """drop buildings that stand on the road"""
    off = set()
    for k, res in n.tiles:
        x0, z0 = -HALF + (k % 240) * 256, -HALF + (k // 240) * 256
        for code, rings in res:
            if code in (1, 2, 4): continue
            g = Polygon(rings[0] / 100 + [x0, z0], [r / 100 + [x0, z0] for r in rings[1:]])
            if not g.is_valid: g = g.buffer(0)
            for i in n.btree.query(g, predicate='intersects'):
                if n.bld[i].intersection(g).area > 0.6: off.add(int(i))
    log('buildings on a road, left out:', len(off))
    s = n.s; o = np.array(n.par0); NP = np.array([len(p) for p in n.L], 'u2'); P0 = np.r_[0, (NP.astype(int) - 1).cumsum()[:-1]].astype('u4'); q = [np.round(p * 100).astype(int) for p in n.L]
    for e in range(n.NE):
        if (e, 0) not in n.port: q[e][0] = np.round(n.V[n.A[e]] * 100)
        if (e, 1) not in n.port: q[e][-1] = np.round(n.V[n.B[e]] * 100)
    D = np.concatenate([np.diff(p, axis=0) for p in q]); hq = [np.round(np.maximum(h, 0) * 200).astype(int) for h in n.PH]
    for e in range(n.NE): hq[e][0] = round(max(0, n.H[n.A[e]]) * 200); hq[e][-1] = round(max(0, n.H[n.B[e]]) * 200)
    F = (n.F & ~2) | np.where(n.real, 2, 0)
    secs = [('A', n.A.astype(s['A'].dtype)), ('B', n.B.astype(s['B'].dtype)), ('P0', P0), ('X0', np.array([p[0, 0] for p in q], 'i4')), ('Z0', np.array([p[0, 1] for p in q], 'i4')),
            ('DX', D[:, 0].astype('i2')), ('DZ', D[:, 1].astype('i2')), ('NP', NP), ('NM', s['NM'][o]), ('W', np.round(n.W * 10).astype('u1')), ('C', s['C'][o]), ('F', F.astype('u1')), ('S', s['S'][o]), ('SG', s['SG']), ('TR', s['TR']),
            ('H0', np.array([h[0] for h in hq], 'i4')), ('DH', np.concatenate([np.diff(h) for h in hq]).astype('i2')), ('LF', n.LF.astype('u1')), ('LB', n.LB.astype('u1')), ('WE', np.round(n.WE * 10).astype('u1').ravel()), ('TE', np.round(n.TE * 2).astype('u1').ravel()), ('SW', n.side.astype('u1')), ('DL', n.lev.astype('u1')), ('TM', np.round(tr * 4).astype('u1').ravel()),
            ('VX', np.round(n.V[:, 0] * 100).astype('i4')), ('VZ', np.round(n.V[:, 1] * 100).astype('i4')), ('VH', np.round(np.maximum(0, n.H[:n.NV]) * 200).astype('i4')), ('GX', np.round(np.clip(n.grad, -.4, .4) * 10000).astype('i2')[:, 0].copy()), ('GZ', np.round(np.clip(n.grad, -.4, .4) * 10000).astype('i2')[:, 1].copy())]
    save(o1, secs, {k: v for k, v in n.hdr.items() if k != 'sec'} | {'E': n.NE, 'V': n.NV, 'M': int(len(D)), 'v': 14})
    """tiles: per face a class, its rings, and each ring's points as steps"""
    TK, TF, FC, FR, RN, XS, ZS = [], [], [], [], [], [], []
    for k, res in n.tiles:
        TK.append(k); TF.append(len(res)); px = pz = 0
        for code, rings in res:
            FC.append(code); FR.append(len(rings))
            for r in rings:
                RN.append(len(r)); a = np.vstack([[px, pz], r]); d = np.diff(a, axis=0); XS.append(d[:, 0]); ZS.append(d[:, 1]); px, pz = r[-1]
    XS, ZS = np.concatenate(XS), np.concatenate(ZS); log('faces', len(FC), 'points', len(XS), collections.Counter(FC))
    save(o2, [('TK', np.array(TK, 'u2')), ('TF', np.array(TF, 'u2')), ('FC', np.array(FC, 'u1')), ('FR', np.array(FR, 'u2')), ('RN', np.array(RN, 'u2')), ('X', XS.astype('i2')), ('Z', ZS.astype('i2')), ('OFF', np.array(sorted(off), 'u4'))], {'v': 14})


if __name__ == '__main__': main()
