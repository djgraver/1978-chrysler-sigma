/* Scissors. The body of the Sigma comes as one skin; doors, bonnet, boot, wheel arches and windows are cut out of it here,
   once, along the lines traced from the photos. A line is given as a function that is negative inside it. */
/* distance to a closed outline in the flat, negative inside; far from the outline it settles for a rough answer */
function outline(pts) {
  const n = pts.length, X = pts.map(p => p[0]), Y = pts.map(p => p[1]), x0 = Math.min(...X), x1 = Math.max(...X), y0 = Math.min(...Y), y1 = Math.max(...Y);
  return (x, y) => {
    const ox = Math.max(x0 - x, x - x1, 0), oy = Math.max(y0 - y, y - y1, 0); if (ox + oy > 0.08) return Math.hypot(ox, oy); let d = 1e9, s = 1;
    for (let i = 0, j = n - 1; i < n; j = i++) { const ex = X[j] - X[i], ey = Y[j] - Y[i], wx = x - X[i], wy = y - Y[i], t = clamp((wx * ex + wy * ey) / (ex * ex + ey * ey), 0, 1), bx = wx - ex * t, by = wy - ey * t; d = Math.min(d, bx * bx + by * by); if ((Y[i] > y) !== (Y[j] > y) && x < ex * (y - Y[i]) / ey + X[i]) s = -s; }
    return s * Math.sqrt(d);
  };
}
/* distance to a set of open lines */
const strokes = lines => (x, y) => { let d = 1e9; for (const L of lines) for (let i = 0; i < L.length - 1; i++) { const a = L[i], ex = L[i + 1][0] - a[0], ey = L[i + 1][1] - a[1], wx = x - a[0], wy = y - a[1], t = clamp((wx * ex + wy * ey) / (ex * ex + ey * ey), 0, 1), bx = wx - ex * t, by = wy - ey * t; d = Math.min(d, bx * bx + by * by); } return Math.sqrt(d); };
class Skin {
  constructor(geo) { const a = geo.attributes; this.p = Array.from(a.position.array); this.n = Array.from(a.normal.array); this.u = a.uv && Array.from(a.uv.array); this.all = geo.index ? Array.from(geo.index.array) : Array.from({ length: a.position.count }, (_, i) => i); this.mid = new Map(); }
  add(i, j, t) { const { p, n, u } = this, k = p.length / 3; for (let c = 0; c < 3; c++) { p.push(p[i * 3 + c] + (p[j * 3 + c] - p[i * 3 + c]) * t); n.push(n[i * 3 + c] + (n[j * 3 + c] - n[i * 3 + c]) * t); } if (u) for (let c = 0; c < 2; c++) u.push(u[i * 2 + c] + (u[j * 2 + c] - u[i * 2 + c]) * t); return k; }
  len(i, j) { const p = this.p; return Math.hypot(p[i * 3] - p[j * 3], p[i * 3 + 1] - p[j * 3 + 1], p[i * 3 + 2] - p[j * 3 + 2]); }
  /* cut the triangles T along f = 0: [what is inside, what is outside] */
  cut(T, f) {
    const p = this.p, F = [], at = i => F[i] === undefined ? F[i] = f(p[i * 3], p[i * 3 + 1], p[i * 3 + 2]) : F[i], key = (i, j) => i < j ? i * 4194304 + j : j * 4194304 + i, IN = [], OUT = [], nick = new Map(); let todo = [];
    for (let k = 0; k < T.length; k += 3) { const a = T[k], b = T[k + 1], c = T[k + 2], x = at(a), y = at(b), z = at(c), L = Math.max(this.len(a, b), this.len(b, c), this.len(c, a)); if (Math.min(Math.abs(x), Math.abs(y), Math.abs(z)) > L && (x < 0) === (y < 0) && (y < 0) === (z < 0)) (x < 0 ? IN : OUT).push(a, b, c); else todo.push(a, b, c); }
    /* near the line, halve every edge along which f does not run straight, so that neighbours always agree */
    const verdict = new Map(), bent = (i, j) => { const k = key(i, j); let v = verdict.get(k); if (v === undefined) { const L = this.len(i, j), a = at(i), b = at(j); if (L < 0.003 || Math.min(Math.abs(a), Math.abs(b)) > L) v = -1; else { let m = this.mid.get(k); if (m === undefined) { m = this.add(i, j, 0.5); this.mid.set(k, m); } v = Math.abs(at(m) - (a + b) / 2) > 0.0004 ? m : -1; } verdict.set(k, v); } return v; };
    for (let pass = 0; pass < 7 && todo.length; pass++) {
      const next = []; let any = false;
      for (let k = 0; k < todo.length; k += 3) {
        const a = todo[k], b = todo[k + 1], c = todo[k + 2], x = bent(a, b), y = bent(b, c), z = bent(c, a), n = (x >= 0) + (y >= 0) + (z >= 0); if (n) any = true;
        if (!n) next.push(a, b, c); else if (n === 3) next.push(a, x, z, x, b, y, z, y, c, x, y, z);
        else if (n === 1) x >= 0 ? next.push(a, x, c, x, b, c) : y >= 0 ? next.push(b, y, a, y, c, a) : next.push(c, z, b, z, a, b);
        else z < 0 ? next.push(x, b, y, a, x, y, a, y, c) : x < 0 ? next.push(y, c, z, b, y, z, b, z, a) : next.push(z, a, x, c, z, x, c, x, b);
      }
      todo = next; if (!any) break;
    }
    /* where the line crosses an edge */
    const cross = (i, j) => { const k = key(i, j); let v = nick.get(k); if (v === undefined) { if (i > j) { const q = i; i = j; j = q; } const a = at(i), b = at(j); let t = a / (a - b); const q = t0 => f(p[i * 3] + (p[j * 3] - p[i * 3]) * t0, p[i * 3 + 1] + (p[j * 3 + 1] - p[i * 3 + 1]) * t0, p[i * 3 + 2] + (p[j * 3 + 2] - p[i * 3 + 2]) * t0), m = q(t); if (Math.abs(m) > 1e-5) t = (m < 0) === (a < 0) ? t + (1 - t) * m / (m - b) : t * a / (a - m); v = this.add(i, j, t); F[v] = 0; nick.set(k, v); } return v; };
    for (let k = 0; k < todo.length; k += 3) {
      const t = [todo[k], todo[k + 1], todo[k + 2]], s = t.map(i => at(i) < 0), n = s[0] + s[1] + s[2]; if (n === 0 || n === 3) { (n ? IN : OUT).push(...t); continue; }
      const i = n === 1 ? s.indexOf(true) : s.indexOf(false), a = t[i], b = t[(i + 1) % 3], c = t[(i + 2) % 3], u = cross(a, b), v = cross(c, a); (n === 1 ? IN : OUT).push(a, u, v); (n === 1 ? OUT : IN).push(u, b, c, u, c, v);
    }
    return [IN, OUT];
  }
  /* split T by a yes or no for each triangle: q(x, y, z) says how far the nearest drawn line is */
  near(T, q, margin) { const p = this.p, F = [], at = i => F[i] === undefined ? F[i] = q(p[i * 3], p[i * 3 + 1], p[i * 3 + 2]) : F[i], A = [], B = []; for (let k = 0; k < T.length; k += 3) { const a = T[k], b = T[k + 1], c = T[k + 2], L = Math.max(this.len(a, b), this.len(b, c), this.len(c, a)); (Math.min(at(a), at(b), at(c)) < L * 0.6 + margin ? A : B).push(a, b, c); } return [A, B]; }
  /* the triangles of T as a shape of their own */
  geo(T) {
    const map = new Map(), P = [], N = [], U = [], I = new (T.length > 65535 ? Uint32Array : Uint16Array)(T.length); for (let k = 0; k < T.length; k++) { let i = map.get(T[k]); if (i === undefined) { i = map.size; map.set(T[k], i); for (let c = 0; c < 3; c++) { P.push(this.p[T[k] * 3 + c]); N.push(this.n[T[k] * 3 + c]); } if (this.u) U.push(this.u[T[k] * 2], this.u[T[k] * 2 + 1]); } I[k] = i; }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)); if (this.u) g.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2)); g.setIndex(new THREE.BufferAttribute(I, 1)); return g;
  }
}
