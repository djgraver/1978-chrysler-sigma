/* The Sigma Shed: drawing tools shared by every file. Plain scripts, loaded in number order; they share one scope.
   Car coordinates everywhere: x forward, y up, z to the right (the driver's side), metres, tyres standing on y = 0. */
'use strict';
THREE.ColorManagement.enabled = false;           /* COL() below turns a colour into light, once */
const V3 = (x, y, z) => new THREE.Vector3(x, y, z), $ = id => document.getElementById(id);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v)), lerp = (a, b, t) => a + (b - a) * t, ease = t => t * t * (3 - 2 * t);
const COL = hex => new THREE.Color(hex).convertSRGBToLinear();
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const REDUCED = matchMedia('(prefers-reduced-motion: reduce)').matches;

/* A phone gets the light version of the drawing: fewer pixels, smaller pictures and a simpler edge on the shadows. The car,
   the parts and the work are the same. ?draw=light or ?draw=full in the address picks one by hand. */
const LITE = (() => { const q = /[?&]draw=(light|full)/.exec(location.search); return q ? q[1] === 'light' : navigator.maxTouchPoints > 0 && !matchMedia('(any-pointer: fine)').matches; })();
const canvas = $('gl'), renderer = new THREE.WebGLRenderer({ canvas, antialias: false, alpha: false, stencil: false, powerPreference: 'high-performance' }), PR = Math.min(devicePixelRatio || 1, LITE ? 1.5 : 2);
renderer.setPixelRatio(PR);
renderer.outputColorSpace = THREE.LinearSRGBColorSpace; renderer.toneMapping = THREE.NoToneMapping;      /* 13_frame develops the picture */
renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.BasicShadowMap; renderer.shadowMap.autoUpdate = false;
const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(46, 1, 0.02, 60);
const lift = new THREE.Group(); scene.add(lift);            /* the hoist raises this group: the car and everything on it */

/* ---------- the materials themselves are in 11_light ---------- */
/* the grime is one small repeating picture: patches in red, fine speckle in green, dull spots in blue */
const GRIT = (() => {
  const N = 256, D = new Uint8Array(N * N * 4); let sd = 11; const rnd = () => (sd = (sd * 16807) % 2147483647) / 2147483647;
  const noise = n => { const L = Float32Array.from({ length: n * n }, () => 0.7 * rnd() + 0.3 * rnd()), out = new Float32Array(N * N); for (let y = 0; y < N; y++) { const v = y / N * n, j = v | 0, fy = ease(v - j), j1 = (j + 1) % n; for (let x = 0; x < N; x++) { const u = x / N * n, i = u | 0, fx = ease(u - i), i1 = (i + 1) % n; out[y * N + x] = lerp(lerp(L[j * n + i], L[j * n + i1], fx), lerp(L[j1 * n + i], L[j1 * n + i1], fx), fy); } } return out; };
  const a = noise(10), b = noise(32), c = noise(91), d = noise(58); for (let i = 0; i < N * N; i++) { D[i * 4] = 255 * (a[i] * 0.6 + b[i] * 0.4); D[i * 4 + 1] = 255 * c[i]; D[i * 4 + 2] = 255 * d[i]; D[i * 4 + 3] = 255; }
  const t = new THREE.DataTexture(D, N, N, THREE.RGBAFormat); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.generateMipmaps = true; t.needsUpdate = true; return { value: t };
})();
/* ---------- a small modelling kit: primitives gathered by material and welded into one mesh each ---------- */
const UP = V3(0, 1, 0), AXIS = { x: V3(1, 0, 0), y: V3(0, 1, 0), z: V3(0, 0, 1), '-x': V3(-1, 0, 0), '-y': V3(0, -1, 0), '-z': V3(0, 0, -1) };
const dirOf = d => typeof d === 'string' ? AXIS[d].clone() : V3(d[0], d[1], d[2]).normalize();
const v3 = p => V3(p[0], p[1], p[2]);
/* Nothing real has a knife edge: every box, disc and plate gets a small rounding, because that thin bright line along an edge
   is most of what makes metal look like metal. */
function softBox(w, h, d, r, n) {
  const H = [w / 2, h / 2, d / 2], I = H.map(x => Math.max(x - r, 0)), P = [], N = [], X = [], line = k => { const a = []; for (let i = 0; i <= n; i++) a.push(-H[k] + r * i / n); for (let i = 0; i <= n; i++) a.push(I[k] + r * i / n); return a; };
  for (let ax = 0; ax < 3; ax++) for (const s of [-1, 1]) {
    const u = (ax + 1) % 3, v = (ax + 2) % 3, A = line(u), B = line(v), o = P.length / 3, m = A.length;
    for (const a of A) for (const b of B) { const p = [0, 0, 0]; p[ax] = s * H[ax]; p[u] = a; p[v] = b; const c = p.map((q, i) => clamp(q, -I[i], I[i])), e = p.map((q, i) => q - c[i]), l = Math.hypot(e[0], e[1], e[2]) || 1; for (let i = 0; i < 3; i++) { P.push(c[i] + e[i] / l * r); N.push(e[i] / l); } }
    for (let i = 0; i < m - 1; i++) for (let j = 0; j < B.length - 1; j++) { const q = o + i * B.length + j, t = q + B.length; s > 0 ? X.push(q, t, q + 1, t, t + 1, q + 1) : X.push(q, q + 1, t, t, q + 1, t + 1); }
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)); g.setIndex(X); return g;
}
/* turned on a lathe: round the axis it is smooth, along the profile it is sharp wherever the profile turns a real corner */
function turned(prof, seg, sharp, flat) {
  const p = prof.filter((q, i) => !i || Math.hypot(q[0] - prof[i - 1][0], q[1] - prof[i - 1][1]) > 1e-7).map(q => [Math.max(q[0], 0), q[1]]), E = [], P = [], N = [], X = []; for (let i = 0; i < p.length - 1; i++) { const a = p[i + 1][0] - p[i][0], b = p[i + 1][1] - p[i][1], l = Math.hypot(a, b) || 1; E.push([b / l, -a / l]); }
  const turn = (a, b) => a && b && a[0] * b[0] + a[1] * b[1] > Math.cos(sharp === undefined ? 0.62 : sharp), mid = (a, b) => { const x = a[0] + b[0], y = a[1] + b[1], l = Math.hypot(x, y) || 1; return [x / l, y / l]; };
  for (let i = 0; i < E.length; i++) { const n0 = turn(E[i - 1], E[i]) ? mid(E[i - 1], E[i]) : E[i], n1 = turn(E[i], E[i + 1]) ? mid(E[i], E[i + 1]) : E[i], k = flat ? 2 : 1;
    for (let j = 0; j < (flat ? seg : 1); j++) { const o = P.length / 3, J = flat ? 1 : seg; for (let t = 0; t <= J; t++) { const a = (flat ? j + t : t) / seg * Math.PI * 2, an = flat ? (j + 0.5) / seg * Math.PI * 2 : a, c = Math.sin(a), z = Math.cos(a), cn = Math.sin(an), zn = Math.cos(an); [[p[i], n0], [p[i + 1], n1]].forEach(([q, n]) => { P.push(q[0] * c, q[1], q[0] * z); N.push(n[0] * cn, n[1], n[0] * zn); }); } for (let t = 0; t < J; t++) { const q = o + t * 2; if (p[i][0] > 1e-9) X.push(q, q + 2, q + 1); if (p[i + 1][0] > 1e-9) X.push(q + 2, q + 3, q + 1); } } }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)); g.setIndex(X); return g;
}
const SIDES = (r, n) => Math.max(n || 0, r > 0.10 ? 56 : r > 0.045 ? 40 : r > 0.018 ? 28 : r > 0.006 ? 18 : 10);
class Geo {
  constructor() { this.b = {}; }
  put(g, mat, col, pos, dir, spin) {
    const m = new THREE.Matrix4(), q = new THREE.Quaternion();
    if (dir) q.setFromUnitVectors(UP, dirOf(dir));
    if (spin) q.multiply(new THREE.Quaternion().setFromAxisAngle(UP, spin));
    m.compose(pos ? v3(pos) : V3(0, 0, 0), q, V3(1, 1, 1)); g.applyMatrix4(m);
    (this.b[mat] = this.b[mat] || []).push([g, COL(col)]); return this;
  }
  /* rot: [x,y,z] radians, applied before the move */
  box(w, h, d, pos, mat, col, rot) { const m = Math.min(w, h, d), g = softBox(w, h, d, Math.min(0.0022, m * 0.22), m > 0.004 ? 2 : 1); if (rot) g.applyMatrix4(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(rot[0], rot[1], rot[2]))); return this.put(g, mat, col, pos); }
  /* a box with its edges taken off: castings, housings, mouldings */
  rbox(w, h, d, pos, mat, col, r, rot) {
    r = Math.min(r || 0.006, w * 0.48, h * 0.48, d * 0.48); const g = softBox(w, h, d, r, r > 0.012 ? 5 : 3);
    if (rot) g.applyMatrix4(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(rot[0], rot[1], rot[2]))); return this.put(g, mat, col, pos);
  }
  cyl(r, h, pos, dir, mat, col, seg, r2, open) { const t = r2 === undefined ? r : r2, big = Math.max(r, t), n = SIDES(big, seg === 6 ? 6 : seg), b = Math.min(0.0016, 0.0004 + big * 0.05, h * 0.25), k = (t - r) / h; if (open) return this.put(turned([[r, -h / 2], [t, h / 2]], n), mat, col, pos, dir);
    return this.put(turned([[0, -h / 2], [Math.max(r - b, r * 0.6), -h / 2], [r + k * b, -h / 2 + b], [t - k * b, h / 2 - b], [Math.max(t - b, t * 0.6), h / 2], [0, h / 2]], n, 0.95), mat, col, pos, dir); }
  hex(af, h, pos, dir, mat, col) { const R = af / 1.732, b = Math.min(R * 0.14, h * 0.3); return this.put(turned([[0, -h / 2], [R, -h / 2], [R, h / 2 - b * 0.6], [R - b, h / 2], [0, h / 2]], 6, 0, true), mat || 'steel', col || '#a7a9a6', pos, dir); }
  /* profile: [radius, along] pairs, turned about dir */
  lathe(prof, pos, dir, mat, col, seg) { return this.put(turned(prof, SIDES(Math.max(...prof.map(p => p[0])), seg)), mat, col, pos, dir); }
  sph(r, pos, mat, col, sc, seg) { const n = SIDES(r, seg), g = new THREE.SphereGeometry(r, n, Math.round(n * 0.6)); if (sc) g.scale(sc[0], sc[1], sc[2]); return this.put(g, mat, col, pos); }
  tor(R, r, pos, dir, mat, col, arc, seg) { const g = new THREE.TorusGeometry(R, r, r > 0.01 ? 18 : 10, Math.max(seg || 32, R > 0.06 ? 64 : 32), arc || Math.PI * 2); g.rotateX(-Math.PI / 2); return this.put(g, mat, col, pos, dir); }
  tube(pts, r, mat, col, seg, rad, straight) { const c = new THREE.CatmullRomCurve3(pts.map(v3), false, straight ? 'catmullrom' : 'centripetal', straight || 0.5); return this.put(new THREE.TubeGeometry(c, Math.round((seg || pts.length * 8) * 1.3), r, rad && rad < 6 ? rad : r > 0.008 ? 16 : r > 0.003 ? 10 : 7, false), mat, col); }
  rod(a, b, r, mat, col, seg, r2) { const A = v3(a), B = v3(b), d = B.clone().sub(A), L = d.length(); return this.cyl(r, L, A.add(B).multiplyScalar(0.5).toArray(), d.toArray(), mat, col, seg || 12, r2); }
  /* flat outline [[u,v]..] in the plane facing dir ('x','y' or 'z'), thick t */
  plate(pts, t, pos, dir, mat, col, holes, bev) {
    const s = new THREE.Shape(pts.map(p => new THREE.Vector2(p[0], p[1]))); (holes || []).forEach(h => { const q = new THREE.Path(); h.length === 3 && !Array.isArray(h[0]) ? q.absarc(h[0], h[1], h[2], 0, 7, true) : q.setFromPoints(h.map(p => new THREE.Vector2(p[0], p[1]))); s.holes.push(q); });
    const e = bev || Math.min(0.0012, t * 0.22), g = THREE.toCreasedNormals(new THREE.ExtrudeGeometry(s, { depth: bev ? t : t - 2 * e, bevelEnabled: true, bevelSize: e, bevelOffset: bev ? 0 : -e, bevelThickness: e, bevelSegments: bev ? 2 : 1, curveSegments: 18 }), 0.55); g.translate(0, 0, bev ? -t / 2 : e - t / 2);
    if (dir === 'x') g.rotateY(Math.PI / 2); if (dir === '-x') g.rotateY(-Math.PI / 2); if (dir === 'y') g.rotateX(-Math.PI / 2); return this.put(g, mat, col, pos);
  }
  /* a coil spring */
  coil(R, r, h, n, pos, dir, mat, col) { const p = []; for (let i = 0; i <= n * 14; i++) { const a = i / 14 * Math.PI * 2; p.push(V3(R * Math.cos(a), h * (i / (n * 14) - 0.5), R * Math.sin(a))); } return this.put(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(p), n * 22, r, r > 0.004 ? 12 : 8), mat, col, pos, dir); }
  gear(R, w, n, pos, dir, mat, col) { const p = []; for (let i = 0; i < n; i++) { const a = i / n * 6.2832, s = 6.2832 / n; [[0.93, 0], [1, 0.22], [1, 0.5], [0.93, 0.72]].forEach(q => p.push([R * q[0] * Math.cos(a + q[1] * s), R * q[0] * Math.sin(a + q[1] * s)])); } const g = new THREE.ExtrudeGeometry(new THREE.Shape(p.map(q => new THREE.Vector2(q[0], q[1]))), { depth: w - 0.002, bevelEnabled: true, bevelSize: 0.001, bevelOffset: -0.001, bevelThickness: 0.001, bevelSegments: 1 }); g.translate(0, 0, 0.001 - w / 2); g.rotateX(-Math.PI / 2); return this.put(g, mat, col, pos, dir); }
  /* hose with a clip at each end */
  hose(pts, r, col, clip) { this.tube(pts, r, 'rubber', col || '#1a1a1b'); if (clip !== 0) [0, pts.length - 1].forEach(i => { const j = i ? i - 1 : 1, d = v3(pts[j]).sub(v3(pts[i])).normalize(), c = v3(pts[i]).addScaledVector(d, r * 0.9); this.cyl(r * 1.12, r * 0.55, c.toArray(), d.toArray(), 'steel', '#b9b6aa', 16); }); return this; }
  /* one mesh for each material, recentred on the middle of the part */
  build(center) {
    const G = new THREE.Group(), box = new THREE.Box3();
    const out = [];
    for (const k in this.b) {
      let n = 0, ni = 0; this.b[k].forEach(([g]) => { n += g.attributes.position.count; ni += g.index ? g.index.count : g.attributes.position.count; });
      const P = new Float32Array(n * 3), N = new Float32Array(n * 3), Q = new Float32Array(n * 3), I = new (n > 65535 ? Uint32Array : Uint16Array)(ni); let o = 0, oi = 0;
      this.b[k].forEach(([g, c]) => { const a = g.attributes, L = a.position.count, x = g.index && g.index.array; P.set(a.position.array, o * 3); N.set(a.normal.array, o * 3); for (let i = 0; i < L; i++) { Q[(o + i) * 3] = c.r; Q[(o + i) * 3 + 1] = c.g; Q[(o + i) * 3 + 2] = c.b; } if (x) for (let i = 0; i < x.length; i++) I[oi++] = x[i] + o; else for (let i = 0; i < L; i++) I[oi++] = i + o; o += L; });
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.BufferAttribute(N, 3)); g.setAttribute('color', new THREE.BufferAttribute(Q, 3)); g.setIndex(new THREE.BufferAttribute(I, 1)); g.computeBoundingBox(); box.union(g.boundingBox); out.push([k, g]);
    }
    const c = center || (box.isEmpty() ? V3(0, 0, 0) : box.getCenter(V3(0, 0, 0)));
    out.forEach(([k, g]) => { g.translate(-c.x, -c.y, -c.z); const m = new THREE.Mesh(g, MAT[k]); m.userData.mat = k; m.castShadow = k !== 'glass' && k !== 'glow'; m.receiveShadow = true; if (k === 'glass') m.renderOrder = 4; G.add(m); });
    G.position.copy(c); G.userData.home = c.clone(); G.userData.size = box.isEmpty() ? 0.1 : box.getSize(V3(0, 0, 0)).length(); return G;
  }
}
/* flat artwork: labels, dials, posters. Each one can be drawn again: when the graphics card drops out (phones do this while
   the browser is put aside) canvases may come back empty, and an empty picture is black. See afterReset */
const PICTURES = [], DICE = { n: 7 };
function art(w, h, draw, o) {
  /* a phone screen has no use for the big pictures at full size */
  const half = LITE && w * h > 6e5 ? 2 : 1, sheet = (W, H) => { const c = document.createElement('canvas'); c.width = W; c.height = H; return c; }, c = sheet(w / half, h / half), g = c.getContext('2d', { willReadFrequently: true });
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = LITE ? 2 : 8; if (o && o.repeat) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(o.repeat[0], o.repeat[1]); }
  /* the same throw of the dice each time, so stains and grain stay where they were */
  const dice = DICE.n; t.redraw = () => { const now = DICE.n; DICE.n = dice; c.width = w / half; if (half === 1) draw(g, w, h); else { const big = sheet(w, h); draw(big.getContext('2d'), w, h); g.drawImage(big, 0, 0, c.width, c.height); } t.needsUpdate = true; if (PICTURES.includes(t)) DICE.n = now; };
  t.redraw(); PICTURES.push(t); return t;
}
function decal(w, h, tex, pos, rot, o) {
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshStandardMaterial(Object.assign({ map: tex, roughness: 0.55, polygonOffset: true, polygonOffsetFactor: -2 }, o || {})));
  m.position.set(pos[0], pos[1], pos[2]); if (rot) { m.rotation.order = 'YXZ'; m.rotation.set(rot[0], rot[1], rot[2] || 0); } m.receiveShadow = true; return m;
}
function setText(g, font, color, align) { g.font = font; g.fillStyle = color; g.textAlign = align || 'center'; g.textBaseline = 'middle'; }
