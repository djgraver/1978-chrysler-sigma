"""v14 road network, step 1 of 2: turns Overture Maps segments into a clean street network for driving.

    python3 tools/net14.py segments.parquet <v7 roads.txt> net.txt

segments.parquet comes from tools/overture.py. The v7 roads.txt (`git show v7:roads.txt`) is the raw OpenStreetMap
extract of the first simulator; it is only asked for what Overture leaves out: how many lanes a road has, where there
are footpaths and roundabouts, and the traffic lights and street trees.

  1. segments are cut at every connector they share, and where a bridge or tunnel starts and ends
  2. only roads you can reach from the city by car are kept
  3. slip lanes that merely cut a corner, stubs and tiny links are tidied away, so a junction is one junction
  4. roundabouts become true circles, big enough to drive round; the smallest ones become plain junctions
  5. streets that cross on the ground always meet in a junction
  6. every road gets a whole number of lanes each way and the width that goes with them
The result has the v12 file format plus LF and LB (lanes along and against the line) and LV (level of a bridge).
"""
import sys, math, collections
import numpy as np, pyarrow.parquet as pq, shapely, shapely.ops
from shapely import wkb
from scipy.spatial import cKDTree
from roads14 import load, save, log, plen

LAT0, LON0, R = -42.8826, 147.3290, 6371000.0
KX = math.cos(math.radians(LAT0)) * R * math.pi / 180; KN = R * math.pi / 180
RAD = 29880.0
CLS = {'motorway': 0, 'trunk': 1, 'primary': 2, 'secondary': 3, 'tertiary': 4, 'unclassified': 5, 'residential': 6, 'living_street': 7}
SPD = [100, 90, 70, 60, 50, 50, 50, 20]
DEFW = [8.0, 8.0, 9.0, 8.0, 7.5, 6.5, 6.5, 5.5]                  # what the v7 file says when the map gave no lane count
TWO = [9.6, 9.6, 9.0, 8.8, 8.2, 7.4, 7.2, 6.4]                   # width of a plain two-lane street of each class
BRIDGE, TUNNEL, LINK, ROUND, PATHS, NOPATHS = 2, 4, 8, 16, 32, 64


def ranges(rules, pick):
    return [tuple(q['between']) if q.get('between') else (0.0, 1.0) for q in rules or [] if pick(q)]


def oneway(r):
    """1 along the line, -1 against it, 0 both ways, None closed to cars"""
    back = fwd = False
    for q in r['access_restrictions'] or []:
        w = q['when'] or {}
        if q['access_type'] != 'denied' or q['between'] or w.get('during') or w.get('vehicle') or w.get('using') or w.get('recognized'): continue
        if w.get('mode') and not set(w['mode']) & {'motor_vehicle', 'car', 'vehicle'}: continue
        if w.get('heading') == 'backward': back = True
        elif w.get('heading') == 'forward': fwd = True
        else: return None
    for q in r['access_restrictions'] or []:
        w = q['when'] or {}
        if q['access_type'] == 'allowed' and w.get('recognized') and 'as_private' in w['recognized'] and not q['between']: return None
    return 1 if back and not fwd else -1 if fwd and not back else 0


def read(path):
    seg = []
    for r in pq.read_table(path).to_pylist():
        if r['subtype'] != 'road' or r['class'] not in CLS: continue
        fl = [v for q in r['road_flags'] or [] for v in q['values']]
        if 'is_under_construction' in fl or 'is_abandoned' in fl: continue
        o = oneway(r)
        if o is None: continue
        if r['class'] == 'motorway' and not o: o = 1
        ll = shapely.get_coordinates(wkb.loads(r['geometry'])); p = np.c_[(ll[:, 0] - LON0) * KX, -(ll[:, 1] - LAT0) * KN]
        seg.append((r, o, p))
    log('segments', len(seg)); return seg


def cut(seg):
    use = collections.Counter(c['connector_id'] for r, _o, _p in seg for c in r['connectors'])
    E = []; vid = {}; same = []                                    # same: junctions with next to nothing between them are one
    for r, o, p in seg:
        s = np.r_[0, plen(p).cumsum()]; L = s[-1]
        if L < .3:
            k = [vid.setdefault(c['connector_id'], len(vid)) for c in r['connectors']]; same += zip(k[:-1], k[1:]); continue
        c = [(k['at'], k['connector_id']) for k in r['connectors'] if use[k['connector_id']] > 1 or k['at'] in (0.0, 1.0)]
        br = ranges(r['road_flags'], lambda q: 'is_bridge' in q['values']); tu = ranges(r['road_flags'], lambda q: 'is_tunnel' in q['values'])
        lv = [(q['value'], tuple(q['between']) if q['between'] else (0.0, 1.0)) for q in r['level_rules'] or []]
        for a, b in br + tu: c += [(a, None), (b, None)]
        c.sort(key=lambda t: t[0]); cc = []
        for at, k in c:                                          # a bridge that starts within 4 m of a junction starts at the junction
            if cc and (at - cc[-1][0]) * L < 4 and (k is None or cc[-1][1] is None or k == cc[-1][1]):
                if cc[-1][1] is None: cc[-1] = (at, k)
                continue
            cc.append((at, k))
        if cc[0][0] > 0: cc.insert(0, (0.0, None))
        if cc[-1][0] < 1: cc.append((1.0, None))
        lk = any('is_link' in q['values'] for q in r['road_flags'] or []); sl = [q['max_speed']['value'] for q in r['speed_limits'] or [] if q['max_speed'] and not q['when']]
        cl = CLS[r['class']]; nm = (r['names'] or {}).get('primary') or ''; idx = []
        for at, k in cc: idx.append(vid.setdefault(k or (r['id'], round(at, 7)), len(vid)))
        for (a, _k), (b, _k2), va, vb in zip(cc[:-1], cc[1:], idx[:-1], idx[1:]):
            if (b - a) * L < .3: same.append((va, vb)); continue
            m = (a + b) / 2; t = np.r_[a * L, s[(s > a * L + .05) & (s < b * L - .05)], b * L]; q = np.c_[np.interp(t, s, p[:, 0]), np.interp(t, s, p[:, 1])]
            inn = lambda rs: any(x - 1e-6 <= m <= y + 1e-6 for x, y in rs)
            f = (1 if o else 0) | (BRIDGE if inn(br) else 0) | (TUNNEL if inn(tu) else 0) | (LINK if lk else 0)
            lev = next((v for v, rg in lv if inn([rg])), 0)
            e = dict(a=va, b=vb, p=q, c=cl, f=f, s=min(sl[0], 110) if sl else SPD[cl] if not lk else min(60, SPD[cl]), n=nm, lv=lev)
            if o < 0: e.update(a=vb, b=va, p=q[::-1].copy())
            E.append(e)
    up = {}
    def top(v):
        while up.get(v, v) != v: v = up[v]
        return v
    for a, b in same:
        if top(a) != top(b): up[top(a)] = top(b)
    for e in E: e['a'], e['b'] = top(e['a']), top(e['b'])
    log('roads', len(E), 'junctions', len(vid), 'joined up', len(same), '%.0f km' % (sum(plen(e['p']).sum() for e in E) / 1000)); return E


def V_of(E):
    P = {}
    for e in E: P.setdefault(e['a'], []).append(e['p'][0]); P.setdefault(e['b'], []).append(e['p'][-1])
    return {k: np.mean(v, axis=0) for k, v in P.items()}


def inc_of(E):
    I = collections.defaultdict(list)
    for i, e in enumerate(E): I[e['a']].append((i, 0)); I[e['b']].append((i, 1))
    return I


def clip(E):
    out = []; nv = max(max(e['a'], e['b']) for e in E) + 1
    for e in E:
        r = np.hypot(*e['p'].T)
        if r.max() <= RAD: out.append(e); continue
        if r.min() > RAD: continue
        k = np.where(r <= RAD)[0]
        for g in np.split(k, np.where(np.diff(k) > 1)[0] + 1):
            if len(g) < 2: continue
            q = dict(e, p=e['p'][g])
            if g[0] > 0: q['a'] = nv; nv += 1
            if g[-1] < len(r) - 1: q['b'] = nv; nv += 1
            out.append(q)
    return out


def connected(E):
    """only what can be driven to from the city, and back again"""
    par = {}
    def find(a):
        while par.setdefault(a, a) != a: par[a] = par[par[a]]; a = par[a]
        return a
    for e in E: par[find(e['a'])] = find(e['b'])
    km = collections.Counter()
    for e in E: km[find(e['a'])] += plen(e['p']).sum()
    main = km.most_common(1)[0][0]; log('separate pieces of road', len(km), 'largest %.0f km, all others %.1f km' % (km[main] / 1000, (sum(km.values()) - km[main]) / 1000))
    E = [e for e in E if find(e['a']) == main]
    out, inn = collections.defaultdict(list), collections.defaultdict(list)
    for e in E:
        out[e['a']].append(e['b']); inn[e['b']].append(e['a'])
        if not e['f'] & 1: out[e['b']].append(e['a']); inn[e['a']].append(e['b'])
    V = V_of(E); start = min(V, key=lambda v: np.hypot(*V[v]))
    def reach(G):
        seen = {start}; st = [start]
        while st:
            for w in G[st.pop()]:
                if w not in seen: seen.add(w); st.append(w)
        return seen
    both = reach(out) & reach(inn); keep = [e for e in E if e['a'] in both and e['b'] in both]; log('one-way roads that lead nowhere', len(E) - len(keep)); return keep


def move_end(e, end, to):
    """move one end of a road, easing the move out along it"""
    p = e['p'] if not end else e['p'][::-1]; d = np.asarray(to) - p[0]; s = np.r_[0, plen(p).cumsum()]; D = max(20.0, 3 * np.hypot(*d)); D = min(D, s[-1]) or 1
    if len(p) == 2 and s[-1] > 12: t = np.linspace(0, s[-1], int(s[-1] // 6) + 1); p = np.c_[np.interp(t, s, p[:, 0]), np.interp(t, s, p[:, 1])]; s = t
    k = np.clip(1 - s / D, 0, 1); k = k * k * (3 - 2 * k); p = p + d * k[:, None]; e['p'] = p[::-1].copy() if end else p


def merge_vertices(E, groups):
    """each group of junctions becomes one, at the given place"""
    to = {}; at = {}
    for g, xy in groups:
        r = min(g); at[r] = np.asarray(xy)
        for v in g: to[v] = r
    out = []
    for e in E:
        a, b = to.get(e['a'], e['a']), to.get(e['b'], e['b'])
        if a == b and (e['a'] in to or e['b'] in to) and plen(e['p']).sum() < 80: continue
        if e['a'] in to: move_end(e, 0, at[a])
        if e['b'] in to: move_end(e, 1, at[b])
        e['a'], e['b'] = a, b; out.append(e)
    return out


def splitters(E):
    """a street that parts round a small traffic island where it meets another road becomes one street again"""
    n = 0
    for _ in range(3):
        I = inc_of(E); V = V_of(E); dead = set(); used = set(); groups = []
        for v, q in I.items():
            for i, ei in q:
                e = E[i]
                if ei or not e['f'] & 1 or e['f'] & (ROUND | BRIDGE) or i in dead: continue          # e leaves v
                L = plen(e['p']).sum()
                if L > 75: continue
                for j, ej in q:
                    g = E[j]
                    if j == i or not ej or not g['f'] & 1 or g['f'] & (ROUND | BRIDGE) or j in dead or i in dead or plen(g['p']).sum() > 75 or g['c'] != e['c']: continue     # g arrives at v
                    a, b = e['b'], g['a']
                    if e['n'] != g['n'] and e['n'] and g['n'] or {a, b, v} & used or a == v or b == v or np.hypot(*(V[a] - V[b])) > 23: continue
                    t = np.linspace(0, 1, 12); m = []
                    for p in (e['p'], g['p'][::-1]): s = np.r_[0, plen(p).cumsum()]; m.append(np.c_[np.interp(t * s[-1], s, p[:, 0]), np.interp(t * s[-1], s, p[:, 1])])
                    if np.hypot(*(m[0] - m[1]).T).max() > 23 or np.hypot(*(m[0] - m[1]).T).mean() > 13: continue
                    e.update(p=(m[0] + m[1]) / 2, f=e['f'] & ~1, n=e['n'] or g['n']); dead.add(j); used |= {a, b, v}; n += 1
                    if a != b: groups.append(({a, b}, (V[a] + V[b]) / 2))
                    else: e['p'][-1] = V[a]
        if not dead: break
        E = merge_vertices([e for i, e in enumerate(E) if i not in dead], groups)
    log('streets parted by a small island made whole', n); return E


def rings(E, old):
    """roundabouts: small round loops of road, or loops the v7 file calls one. Each is a list of roads in driving order (clockwise,
    we keep left), its centre, its radius and whether it is a true circle. Overture often forgets that they are one-way."""
    h, s = load(old); C = []
    par = {}
    def find(a):
        while par.setdefault(a, a) != a: a = par[a]
        return a
    ro = np.where(s['F'] & ROUND)[0]; pts = collections.defaultdict(list)
    for e in ro: par[find(int(s['A'][e]))] = find(int(s['B'][e]))
    for e in ro:
        a = int(s['P0'][e]) * 2; pts[find(int(s['A'][e]))].append(np.vstack([[0, 0], s['D'][a:a + (int(s['NP'][e]) - 1) * 2].reshape(-1, 2).astype(float).cumsum(0)]) / 10 + [s['X0'][e] / 10, s['Z0'][e] / 10])
    for q in pts.values(): q = np.vstack(q); C.append((q.min(0) + q.max(0)) / 2)
    K = cKDTree(np.array(C)); sh = [i for i, e in enumerate(E) if plen(e['p']).sum() < 200 and not e['f'] & BRIDGE]; ls = [shapely.LineString(E[i]['p']) for i in sh]
    mid = shapely.points([l.interpolate(.5, normalized=True).coords[0] for l in ls]); T = shapely.STRtree(mid); out = []; seen = set()
    for f in shapely.ops.polygonize(shapely.unary_union(ls)):
        L = f.exterior.length; A = f.area
        if L > 330 or f.interiors: continue
        rd = 4 * math.pi * A / L ** 2; c = np.array(f.centroid.coords[0]); known = K.query((np.array(f.bounds[:2]) + f.bounds[2:]) / 2)[0] < 7
        if rd < (.55 if known else .87) or not known and len(f.exterior.coords) < 9: continue
        own = [sh[j] for j in T.query(f.exterior.buffer(.05), predicate='intersects') if ls[j].within(f.exterior.buffer(.1))]
        if not own or abs(sum(plen(E[i]['p']).sum() for i in own) - L) > 1 or set(own) & seen: continue
        for i in own:                                   # drive it clockwise: with x east and z south that is the positive turn
            q = E[i]['p'] - c; turn = np.sum(q[:-1, 0] * q[1:, 1] - q[1:, 0] * q[:-1, 1])
            if turn < 0: E[i].update(a=E[i]['b'], b=E[i]['a'], p=E[i]['p'][::-1].copy())
            E[i]['f'] |= 1
        nxt = {E[i]['a']: i for i in own}; path = [own[0]]
        while len(path) < len(own) and E[path[-1]]['b'] in nxt: path.append(nxt[E[path[-1]]['b']])
        if len(set(path)) != len(own): log('odd loop', c.round(), len(own)); continue
        seen |= set(own); out.append((path, c, math.sqrt(A / math.pi), rd > .84))
    log('loops found', len(out), 'of', len(C), 'in the older map'); return out


def roundabouts(E, old):
    R_ = rings(E, old); small = [r for r in R_ if r[2] < 8.5]; big = [r for r in R_ if r[2] >= 8.5]; drop = {g for r in small for g in r[0]}; at = collections.defaultdict(list)
    for i, e in enumerate(E): at[e['a']].append((i, 0)); at[e['b']].append((i, 1))
    for path, c, rad, circle in big:
        r = max(rad, 11.5); inn = set(path)
        for g in path: E[g]['f'] |= ROUND; E[g]['n'] = E[g]['n'] or 'Roundabout'
        if not circle: continue
        ang = {E[g]['a']: math.atan2(*(E[g]['p'][0] - c)[::-1]) for g in path}
        for g in path:
            e = E[g]; a0 = ang[e['a']]; da = (ang[e['b']] - a0) % (2 * math.pi) or 2 * math.pi; t = np.linspace(0, 1, max(3, int(da * r / 2.5) + 1)); e['p'] = c + r * np.c_[np.cos(a0 + da * t), np.sin(a0 + da * t)]
        for g in path:
            for i, end in at[E[g]['a']]:
                if i not in inn: move_end(E[i], end, E[g]['p'][0])
    log('roundabouts: %d kept (%d as true circles), %d small ones made junctions' % (len(big), sum(r[3] for r in big), len(small)))
    g = [({E[i]['a'] for i in path} | {E[i]['b'] for i in path}, c) for path, c, _r, _k in small]
    E = [e for i, e in enumerate(E) if i not in drop]
    return merge_vertices(E, g)


def slips(E):
    """a slip lane that only cuts the corner of a junction"""
    n = 0
    while True:
        I = inc_of(E); V = V_of(E); kill, need = set(), set()      # need: roads that are the way round for a slip lane already gone
        for i, e in enumerate(E):
            L = plen(e['p']).sum()
            if i in need or e['f'] & (ROUND | BRIDGE) or L > 130 or len(I[e['a']]) < 3 or len(I[e['b']]) < 3 or not (e['f'] & LINK or e['f'] & 1 and L < 45): continue
            if not e['f'] & LINK and e['n'] and all(any(g != i and E[g]['n'] == e['n'] for g, _x in I[v]) for v in (e['a'], e['b'])): continue      # part of a street that goes on at both ends
            others = lambda v: {(w, g) for g, _x in I[v] if g != i and g not in kill for w in (E[g]['a'], E[g]['b']) if w != v}
            """a short way round over two or three other roads that is not much longer"""
            best = None; front = [(0.0, e['a'], ())]
            for _ in range(5):
                nx = []
                for d, v, used in front:
                    for w, g in others(v):
                        if g in used or E[g]['f'] & 1 and E[g]['a'] != v or E[g]['f'] & ROUND: continue
                        dd = d + plen(E[g]['p']).sum()
                        if dd > L * 1.9 + 25: continue
                        if w == e['b']: best = min(best or (1e9,), (dd, used + (g,)))
                        else: nx.append((dd, w, used + (g,)))
                front = sorted(nx)[:60]
            if best: kill.add(i); need |= set(best[1])
        if not kill: break
        n += len(kill); E = [e for i, e in enumerate(E) if i not in kill]
        break
    log('slip lanes that only cut a corner', n); return E


def hooks(E):
    """a few metres of one-way road that double back on themselves: a mark for a turn at a junction, not a road"""
    out = [e for e in E if not (e['f'] & 1 and not e['f'] & ROUND and plen(e['p']).sum() < 35 and np.hypot(*(e['p'][-1] - e['p'][0])) < .5 * plen(e['p']).sum())]
    log('hooks left out', len(E) - len(out)); return out


def tidy(E):
    ns = nm = nj = nd = 0
    for _ in range(5):
        I = inc_of(E); keep = []
        for i, e in enumerate(E):
            da, db = len(I[e['a']]), len(I[e['b']]); L = plen(e['p']).sum()
            if (da == 1) != (db == 1) and max(da, db) >= 2 and L < 22: ns += 1; continue
            if e['a'] == e['b'] and L < 60: ns += 1; continue
            keep.append(e)
        done = len(keep) == len(E); E = keep
        V = V_of(E); par = {}
        def find(a):
            while par.setdefault(a, a) != a: a = par[a]
            return a
        for e in E:
            L = plen(e['p']).sum()
            if L < (9 if not e['f'] & (ROUND | BRIDGE) else 3) and e['a'] != e['b'] and not (e['f'] & 1 and e['c'] <= 1 and e['f'] & LINK): par[find(e['a'])] = find(e['b'])
        G = collections.defaultdict(set)
        for v in par: G[find(v)].add(v)
        G = [(g, np.mean([V[v] for v in g], axis=0)) for g in G.values() if len(g) > 1 and max(np.hypot(*(V[a] - V[b])) for a in g for b in g) < 16]
        nm += len(G); E = merge_vertices(E, G)
        """roads cut in two for no reason are joined"""
        I = inc_of(E); dead = set()
        for v, q in list(I.items()):
            if len(q) != 2: continue
            (i, ei), (j, ej) = q
            if i == j or i in dead or j in dead: continue
            e, g = E[i], E[j]
            if e['c'] != g['c'] or (e['f'] ^ g['f']) & (1 | BRIDGE | TUNNEL | LINK | ROUND) or e['n'] != g['n'] or e['lv'] != g['lv'] or e['f'] & 1 and ei == ej: continue
            if plen(e['p']).sum() + plen(g['p']).sum() > 3000 or e['f'] & ROUND: continue
            if e['f'] & 1 and ei == 0: (i, ei), (j, ej) = (j, ej), (i, ei); e, g = g, e
            p = e['p'] if ei else e['p'][::-1]; q2 = g['p'][::-1] if ej else g['p']
            new = dict(e, a=e['a'] if ei else e['b'], b=g['a'] if ej else g['b'], p=np.vstack([p, q2[1:]]))
            if new['a'] == new['b']: continue
            for w, k, kk in ((new['b'], j, i),): I[w] = [(kk, 1) if x[0] == k else x for x in I[w]]
            I[new['a']] = [(i, 0) if x[0] == i else x for x in I[new['a']]]
            E[i] = new; dead.add(j); nj += 1; I[v] = []
        E = [e for i, e in enumerate(E) if i not in dead]
        """the same road twice"""
        seen = {}; keep = []
        for e in sorted(E, key=lambda e: (e['c'], plen(e['p']).sum())):
            k = (min(e['a'], e['b']), max(e['a'], e['b'])); m = e['p'][len(e['p']) // 2]; l = shapely.LineString(e['p'])
            twin = next((g for o, g in seen.get(k, []) if shapely.Point(m).distance(o) < 7 and l.hausdorff_distance(o) < 9), None)
            if twin:
                nd += 1
                if (twin['f'] ^ e['f']) & LINK and min(twin['c'], e['c']) <= 1:           # a ramp along its highway: the highway stays as it is
                    if twin['f'] & LINK: seen[k] = [(o, g) if g is not twin else (l, e) for o, g in seen[k]]; keep = [g if g is not twin else e for g in keep]
                elif twin['f'] & e['f'] & 1 and twin['a'] == e['b']: twin['f'] &= ~1; twin['two'] = twin['n'] == e['n']      # there and back: one street, both ways
                elif twin['f'] & 1 and not e['f'] & 1: twin['f'] &= ~1
                continue
            seen.setdefault(k, []).append((l, e)); keep.append(e)
        E = keep
    log('stubs dropped %d, tiny links closed %d, pieces joined %d, doubles dropped %d' % (ns, nm, nj, nd)); return E


def meets(E):
    """two streets that cross on the ground, or a street that runs right over a junction it is not part of: they get a junction"""
    n = 0; flat = lambda e: not e['f'] & (BRIDGE | TUNNEL)
    for _ in range(8):
        ls = [shapely.LineString(e['p']) for e in E]; T = shapely.STRtree(ls); V = V_of(E); at = {}; nv = max(V) + 1; I = inc_of(E); groups = []; busy = set()
        def put(i, q, v): at[i] = (ls[i].project(shapely.Point(q)), v, q)
        def end_near(i, q, d): return min((np.hypot(*(q - V[v])), v) for v in (E[i]['a'], E[i]['b'])) if d else None
        ids = list(V); XY = shapely.points(np.array([V[v] for v in ids]))
        for a, i in zip(*T.query(XY, predicate='dwithin', distance=3.5)):
            v = ids[a]; e = E[i]
            if i in at or v in busy or v in (e['a'], e['b']) or not flat(e) or e['f'] & ROUND or not all(flat(E[k]) for k, _x in I[v]): continue
            d, w = end_near(i, V[v], 1)
            if d < 9:
                if w not in busy: groups.append(({v, w}, (V[v] + V[w]) / 2)); busy |= {v, w}; n += 1
                continue
            put(i, V[v], v); n += 1
        for i, j in zip(*T.query(ls, predicate='intersects')):
            if i >= j or i in at or j in at or not flat(E[i]) or not flat(E[j]) or (E[i]['f'] | E[j]['f']) & ROUND: continue
            sh = {E[i]['a'], E[i]['b']} & {E[j]['a'], E[j]['b']}
            for c in shapely.get_coordinates(ls[i].intersection(ls[j])):
                if any(np.hypot(*(c - V[v])) <= 3 for v in sh): continue
                (di, vi), (dj, vj) = end_near(i, c, 1), end_near(j, c, 1)
                if min(di, dj) < 3.5: continue                       # the pass above sees to these
                put(i, c, nv); put(j, c, nv); nv += 1; n += 1; break
        if not at and not groups: break
        out = []
        for i, e in enumerate(E):
            if i not in at: out.append(e); continue
            s, v, q = at[i]; p, r = (np.array(shapely.ops.substring(ls[i], *k).coords) for k in ((0, s), (s, ls[i].length))); p[-1] = r[0] = q
            out += [dict(e, b=v, p=p), dict(e, a=v, p=r)]
        E = merge_vertices(out, groups) if groups else out
    log('streets that crossed without a junction', n); return E


def lanes(E, old):
    """lanes each way and widths, from the v7 file where the road matches"""
    h, s = load(old); X, own = [], []; T = []
    for e in range(h['E']):
        a = int(s['P0'][e]) * 2; p = np.vstack([[0, 0], s['D'][a:a + (int(s['NP'][e]) - 1) * 2].reshape(-1, 2).astype(float).cumsum(0)]) / 10 + [s['X0'][e] / 10, s['Z0'][e] / 10]
        q = np.r_[0, plen(p).cumsum()]; n = max(1, int(q[-1] // 5)); t = (np.arange(n) + .5) * q[-1] / n; m = np.c_[np.interp(t, q, p[:, 0]), np.interp(t, q, p[:, 1])]; d = np.c_[np.interp(t + 1, q, p[:, 0]) - np.interp(t - 1, q, p[:, 0]), np.interp(t + 1, q, p[:, 1]) - np.interp(t - 1, q, p[:, 1])]
        X.append(m); T.append(d / np.maximum(1e-9, np.hypot(*d.T))[:, None]); own.append(np.full(n, e))
    X, T, own = np.vstack(X), np.vstack(T), np.concatenate(own); K = cKDTree(X); miss = 0; stat = collections.Counter()
    for e in E:
        p = e['p']; q = np.r_[0, plen(p).cumsum()]; n = max(3, min(40, int(q[-1] // 8))); t = (np.arange(n) + .5) * q[-1] / n
        m = np.c_[np.interp(t, q, p[:, 0]), np.interp(t, q, p[:, 1])]; d = np.c_[np.interp(t + 1, q, p[:, 0]) - np.interp(t - 1, q, p[:, 0]), np.interp(t + 1, q, p[:, 1]) - np.interp(t - 1, q, p[:, 1])]; d /= np.maximum(1e-9, np.hypot(*d.T))[:, None]
        D, J = K.query(m, k=6, distance_upper_bound=9); vote = collections.Counter(); two = bool(e.get('two') and not e['f'] & 1)      # two: made of two one-way roads
        for a in range(n):
            for dd, j in zip(D[a], J[a]):
                if j >= len(X) or not np.isfinite(dd): break
                o = own[j]; c = d[a] @ T[j]
                if (s['F'][o] & 1) != (e['f'] & 1 or two) or (c < .8 if e['f'] & 1 else abs(c) < .8): continue
                vote[(int(s['W'][o]), int(s['C'][o]), int(s['F'][o]) & (PATHS | NOPATHS))] += 1; break
        one = e['f'] & 1; c = e['c']; W = None
        if vote and sum(vote.values()) * 2 >= n:
            (w, oc, sf), _k = vote.most_common(1)[0]; w /= 10; e['f'] |= sf
            if abs(w - DEFW[oc]) > .05 and not e['f'] & LINK: W = w
        else: miss += 1
        n_ = round((W - .8) / 3.3) if W else None
        if e['f'] & ROUND: nf, nb = 1, 0
        elif one: nf, nb = (min(4, max(1, n_)) if n_ else 1 if e['f'] & LINK or c >= 5 else 2), 0
        else: nf = nb = max(1, min(2, n_ or 1 if two else (n_ or 2) // 2))
        e['lf'], e['lb'] = nf, nb; stat[(nf, nb)] += 1
    log('lanes: roads with no match in the older map', miss, dict(stat))
    """Tasman Bridge has two lanes each way and a fifth that changes sides; four are drawn, with a double line between them"""
    for e in E:
        x, z = e['p'].mean(0)
        if 620 < x < 1960 and -2230 < z < -1850 and e['c'] <= 1 and not e['f'] & 1: e['lf'] = e['lb'] = 2
    """a short piece of road takes the lane count of the road it is part of"""
    for _ in range(4):
        I = inc_of(E); ch = 0
        for i, e in enumerate(E):
            if e['f'] & (ROUND | LINK): continue
            L = plen(e['p']).sum()
            if L > 60: continue
            nb = [[E[g] for g, _x in I[v] if g != i and E[g]['n'] == e['n'] and (E[g]['f'] & 1) == (e['f'] & 1) and not E[g]['f'] & LINK] for v in (e['a'], e['b'])]
            if not nb[0] or not nb[1]: continue
            a, b = max(nb[0], key=lambda g: plen(g['p']).sum()), max(nb[1], key=lambda g: plen(g['p']).sum())
            if a['lf'] == b['lf'] != e['lf'] and a['lb'] == b['lb']: e['lf'], e['lb'] = a['lf'], a['lb']; ch += 1
        if not ch: break
    """where one-way roads run together, no more lanes come in than go on"""
    I = inc_of(E); cut = 0
    for v, q in I.items():
        out = [E[i] for i, x in q if x == 0 or not E[i]['f'] & 1]; inn = [E[i] for i, x in q if x == 1 and E[i]['f'] & 1 and not E[i]['f'] & ROUND]
        if len(out) != 1 or len(inn) < 2 or len(out) + len(inn) != len(q) or not out[0]['f'] & 1: continue
        while sum(e['lf'] for e in inn) > max(out[0]['lf'], len(inn)):
            m = [e for e in inn if e['lf'] > 1 and plen(e['p']).sum() < 160]
            if not m: break
            max(m, key=lambda e: e['lf'])['lf'] -= 1; cut += 1
    log('lanes taken off just before roads join', cut)
    for e in E: e['w'] = width(e)
    return h, s


def width(e):
    c, n = e['c'], e['lf'] + e['lb']; lw = 3.5 if c <= 1 else 3.3; sh = 1.4 if c <= 1 else .9
    if e['f'] & ROUND: return 7.2
    if e['f'] & 1: return (5.6 if e['f'] & LINK else 5.0) if n == 1 else n * lw + sh
    return min(16.0, TWO[c] if n == 2 else n * lw + sh)


def twins(E):
    """two roads between the same two junctions, so close that they lie on top of each other for much of the way, are one road"""
    G = collections.defaultdict(list); dead = set(); kept = made = 0
    for i, e in enumerate(E):
        if not e['f'] & (ROUND | TUNNEL): G[min(e['a'], e['b']), max(e['a'], e['b'])].append(i)
    for q in G.values():
        for x, i in enumerate(q):
            for j in q[x + 1:]:
                e, g = E[i], E[j]
                if i in dead or j in dead or (e['f'] ^ g['f']) & BRIDGE or e['lv'] != g['lv'] or min(plen(e['p']).sum(), plen(g['p']).sum()) < 40: continue
                same = e['a'] == g['a']; m = []
                for p in (e['p'], g['p'] if same else g['p'][::-1]): t = np.r_[0, plen(p).cumsum()]; u = np.linspace(0, t[-1], 40); m.append(np.c_[np.interp(u, t, p[:, 0]), np.interp(u, t, p[:, 1])])
                d = np.hypot(*(m[0] - m[1]).T); over = (d < (e['w'] + g['w']) / 2 - 1).mean()
                if d.max() > 12.5 or over < .3 and not (same and e['f'] & g['f'] & 1 and d.max() < 8): continue
                if not e['f'] & g['f'] & 1 or same:                          # both go the same way: the lesser one goes
                    k = min((i, j), key=lambda k: (E[k]['lf'] + E[k]['lb'], -(E[k]['f'] & LINK), -E[k]['c'])); dead.add(k); kept += 1
                else:                                                        # there and back: one street with two directions
                    e.update(p=(m[0] + m[1]) / 2, f=(e['f'] | g['f'] & (PATHS | NOPATHS)) & ~1, lb=g['lf']); e['p'][0], e['p'][-1] = m[0][0], m[0][-1]; e['w'] = width(e); dead.add(j); made += 1
                log('   twins', e['n'], g['n'], 'same way' if same else 'there and back', '%.0f m, most %.1f m apart' % (plen(e['p']).sum(), d.max()), e['p'][len(e['p']) // 2].round())
    log('roads lying on their twin: %d left out, %d pairs made one street' % (kept, made)); return [e for i, e in enumerate(E) if i not in dead]


def triangles(E):
    """three one-way lanes round an island too small to build: the long side goes and the other two carry both ways"""
    out = collections.defaultdict(list); dead = set(); done = 0; ok = lambda e: e['f'] & 1 and not e['f'] & (ROUND | BRIDGE | TUNNEL) and e['c'] >= 5
    for i, e in enumerate(E):
        if ok(e): out[e['a']].append(i)
    for i, e in enumerate(E):
        for j in out[e['b']] if ok(e) else []:
            for k in out[E[j]['b']]:
                q = [i, j, k]
                if E[k]['b'] != e['a'] or i != min(q) or len(set(q)) < 3 or dead & set(q) or sum(plen(E[g]['p']).sum() for g in q) > 130: continue
                P = shapely.Polygon(np.vstack([E[g]['p'] for g in q])).buffer(0); isl = P.difference(shapely.unary_union([shapely.LineString(E[g]['p']).buffer(E[g]['w'] / 2) for g in q])).area
                if isl > 12: continue
                L = max(q, key=lambda g: plen(E[g]['p']).sum()); dead.add(L); done += 1; log('   island', e['n'], '%.0f m2' % isl, e['p'][0].round())
                for g in q:
                    if g != L: E[g]['f'] &= ~1; E[g]['lb'] = E[g]['lf']; E[g]['w'] = width(E[g])
    log('corners with an island too small to build', done); return [e for i, e in enumerate(E) if i not in dead]


def main():
    src, old, out = sys.argv[1:4]
    E = connected(clip(cut(read(src)))); E = splitters(E); E = roundabouts(E, old); E = tidy(E); E = hooks(slips(E)); E = tidy(E); E = tidy(meets(E)); E = connected(E); h, s = lanes(E, old); E = connected(triangles(twins(E)))
    vid = {}; names = {'': 0}
    for e in E: e['a'] = vid.setdefault(e['a'], len(vid)); e['b'] = vid.setdefault(e['b'], len(vid)); e['n'] = names.setdefault(e['n'], len(names))
    q = []
    for e in E:
        p = np.round(e['p'] * 10).astype(int); k = np.r_[True, np.any(np.diff(p, axis=0) != 0, axis=1)]; p = p[k]
        while len(p) > 1 and np.abs(np.diff(p, axis=0)).max() > 32000: raise SystemExit('step too long')
        q.append(p if len(p) > 1 else np.vstack([p, p + [1, 0]]))
    NP = np.array([len(p) for p in q], 'u2'); D = np.concatenate([np.diff(p, axis=0) for p in q]).astype('i2').ravel(); a = lambda k, t: np.array([e[k] for e in E], t)
    save(out, [('A', a('a', 'u4')), ('B', a('b', 'u4')), ('P0', np.r_[0, (NP.astype(int) - 1).cumsum()[:-1]].astype('u4')), ('X0', np.array([p[0, 0] for p in q], 'i4')), ('Z0', np.array([p[0, 1] for p in q], 'i4')), ('D', D), ('NP', NP), ('NM', a('n', 'u2')),
               ('W', np.round(a('w', 'f8') * 10).astype('u1')), ('C', a('c', 'u1')), ('F', a('f', 'u1')), ('S', a('s', 'u1')), ('SG', s['SG']), ('TR', s['TR']), ('LF', a('lf', 'u1')), ('LB', a('lb', 'u1')), ('LV', a('lv', 'i1'))], {'E': len(E), 'V': len(vid), 'M': len(D) // 2, 'names': list(names)})
    log('end', len(E), 'roads', len(vid), 'junctions', '%.0f km' % (sum(plen(e['p']).sum() for e in E) / 1000))


if __name__ == '__main__': main()
