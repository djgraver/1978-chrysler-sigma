/* The Sigma Shed: drawing tools shared by every file. Plain scripts, loaded in number order; they share one scope.
   Car coordinates everywhere: x forward, y up, z to the right (the driver's side), metres, tyres standing on y = 0. */
'use strict';
const V3 = (x, y, z) => new THREE.Vector3(x, y, z), $ = id => document.getElementById(id);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v)), lerp = (a, b, t) => a + (b - a) * t, ease = t => t * t * (3 - 2 * t);
const COL = hex => new THREE.Color(hex).convertSRGBToLinear();
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const REDUCED = matchMedia('(prefers-reduced-motion: reduce)').matches;

/* A phone gets the light version of the drawing: fewer pixels, smaller pictures and a simpler edge on the shadows. The car,
   the parts and the work are the same. ?draw=light or ?draw=full in the address picks one by hand. */
const LITE = (() => { const q = /[?&]draw=(light|full)/.exec(location.search); return q ? q[1] === 'light' : navigator.maxTouchPoints > 0 && !matchMedia('(any-pointer: fine)').matches; })();
const canvas = $('gl'), renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' }), PR = Math.min(devicePixelRatio || 1, LITE ? 1.5 : 2);
renderer.setPixelRatio(PR);
renderer.outputEncoding = THREE.sRGBEncoding; renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.12;
renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap; renderer.shadowMap.autoUpdate = false;
const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(46, 1, 0.02, 60);
const lift = new THREE.Group(); scene.add(lift);            /* the hoist raises this group: the car and everything on it */
if (LITE) {
  /* four looks at the shadow map instead of sixteen */
  const C = THREE.ShaderChunk, t = C.shadowmap_pars_fragment, i = t.indexOf('#elif defined( SHADOWMAP_TYPE_PCF_SOFT )') + 41, j = t.indexOf('#elif defined( SHADOWMAP_TYPE_VSM )');
  C.shadowmap_pars_fragment = t.slice(0, i) + '\n vec2 tx=vec2(1.0)/shadowMapSize, q=shadowCoord.xy*shadowMapSize-0.5, f=fract(q); q=(floor(q)+0.5)*tx;\n' +
    ' shadow=mix(mix(texture2DCompare(shadowMap,q,shadowCoord.z),texture2DCompare(shadowMap,q+vec2(tx.x,0.0),shadowCoord.z),f.x),mix(texture2DCompare(shadowMap,q+vec2(0.0,tx.y),shadowCoord.z),texture2DCompare(shadowMap,q+tx,shadowCoord.z),f.x),f.y);\n' + t.slice(j);
}

/* ---------- materials: a handful of surfaces, coloured by vertex, all with the same workshop grime ---------- */
/* the grime is one small repeating picture: patches in red, fine speckle in green, dull spots in blue */
const GRIT = (() => {
  const N = 256, D = new Uint8Array(N * N * 4); let sd = 11; const rnd = () => (sd = (sd * 16807) % 2147483647) / 2147483647;
  const noise = n => { const L = Float32Array.from({ length: n * n }, () => 0.7 * rnd() + 0.3 * rnd()), out = new Float32Array(N * N); for (let y = 0; y < N; y++) { const v = y / N * n, j = v | 0, fy = ease(v - j), j1 = (j + 1) % n; for (let x = 0; x < N; x++) { const u = x / N * n, i = u | 0, fx = ease(u - i), i1 = (i + 1) % n; out[y * N + x] = lerp(lerp(L[j * n + i], L[j * n + i1], fx), lerp(L[j1 * n + i], L[j1 * n + i1], fx), fy); } } return out; };
  const a = noise(10), b = noise(32), c = noise(91), d = noise(58); for (let i = 0; i < N * N; i++) { D[i * 4] = 255 * (a[i] * 0.6 + b[i] * 0.4); D[i * 4 + 1] = 255 * c[i]; D[i * 4 + 2] = 255 * d[i]; D[i * 4 + 3] = 255; }
  const t = new THREE.DataTexture(D, N, N, THREE.RGBAFormat); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.generateMipmaps = true; t.needsUpdate = true; return { value: t };
})();
const GRIME = 'uniform sampler2D tGrit;\nvarying vec3 vG;\nvec4 grit(vec3 p){vec3 a=abs(cross(dFdx(p),dFdy(p)));return texture2D(tGrit,(a.y>max(a.x,a.z)?p.xz:a.x>a.z?p.zy:p.xy)*2.0833);}\n';
function grimy(mat, amt) {
  mat.onBeforeCompile = sh => {
    sh.uniforms.tGrit = GRIT; sh.uniforms.uGrime = { value: amt };
    sh.vertexShader = 'varying vec3 vG;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n vG = position;');
    sh.fragmentShader = 'uniform float uGrime;\n' + GRIME + sh.fragmentShader.replace('#include <color_fragment>', '#include <color_fragment>\n vec4 gT=grit(vG); float gB=smoothstep(0.42,0.80,gT.r)*uGrime;\n diffuseColor.rgb=mix(diffuseColor.rgb,vec3(0.045,0.032,0.020),gB)*(0.86+0.28*gT.g);')
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n roughnessFactor=clamp(roughnessFactor+gB*0.45+(gT.b-0.5)*0.12,0.05,1.0);')
      .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\n metalnessFactor*=1.0-0.75*gB;');
  };
  mat.customProgramCacheKey = () => 'grimy'; mat.userData.grime = amt; return mat;
}
const std = o => new THREE.MeshStandardMaterial(Object.assign({ vertexColors: true, side: THREE.DoubleSide }, o));
const MAT = {
  steel: grimy(std({ metalness: 0.92, roughness: 0.34, envMapIntensity: 1.2 }), 0.30),
  cast: grimy(std({ metalness: 0.45, roughness: 0.66 }), 0.55),
  paint: grimy(std({ metalness: 0.05, roughness: 0.42 }), 0.26),
  plastic: grimy(std({ metalness: 0, roughness: 0.52 }), 0.12),
  rubber: grimy(std({ metalness: 0, roughness: 0.86 }), 0.18),
  clean: std({ metalness: 0, roughness: 0.6 }),
  chrome: std({ metalness: 1, roughness: 0.12, envMapIntensity: 1.5 }),
  glass: std({ metalness: 0, roughness: 0.06, transparent: true, opacity: 0.38, depthWrite: false }),
  glow: new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide })
};
const HI = {}, GHOST = new THREE.MeshBasicMaterial({ color: COL('#ffb545'), transparent: true, opacity: 0.30, depthWrite: false, side: THREE.DoubleSide });
for (const k in MAT) { if (k === 'glow') { HI[k] = MAT[k]; continue; } const m = MAT[k].clone(); m.onBeforeCompile = MAT[k].onBeforeCompile; m.customProgramCacheKey = MAT[k].customProgramCacheKey; m.emissive = COL('#7a3200'); m.emissiveIntensity = 0.85; m.polygonOffset = true; m.polygonOffsetFactor = m.polygonOffsetUnits = -1; HI[k] = m; }

/* ---------- a small modelling kit: primitives gathered by material and welded into one mesh each ---------- */
const UP = V3(0, 1, 0), AXIS = { x: V3(1, 0, 0), y: V3(0, 1, 0), z: V3(0, 0, 1), '-x': V3(-1, 0, 0), '-y': V3(0, -1, 0), '-z': V3(0, 0, -1) };
const dirOf = d => typeof d === 'string' ? AXIS[d].clone() : V3(d[0], d[1], d[2]).normalize();
const v3 = p => V3(p[0], p[1], p[2]);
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
  box(w, h, d, pos, mat, col, rot) { const g = new THREE.BoxGeometry(w, h, d); if (rot) g.applyMatrix4(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(rot[0], rot[1], rot[2]))); return this.put(g, mat, col, pos); }
  /* a box with its edges taken off: castings, housings, mouldings */
  rbox(w, h, d, pos, mat, col, r, rot) {
    r = Math.min(r || 0.006, w * 0.45, h * 0.45, d * 0.45); const s = new THREE.Shape(), a = w / 2 - r, b = h / 2 - r;
    s.moveTo(-a, -b); s.lineTo(a, -b); s.lineTo(a, b); s.lineTo(-a, b); s.closePath();
    const g = new THREE.ExtrudeGeometry(s, { depth: Math.max(d - 2 * r, 1e-4), bevelEnabled: true, bevelSize: r, bevelThickness: r, bevelSegments: 2, steps: 1 }); g.translate(0, 0, -(d / 2 - r));
    if (rot) g.applyMatrix4(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(rot[0], rot[1], rot[2]))); return this.put(g, mat, col, pos);
  }
  cyl(r, h, pos, dir, mat, col, seg, r2, open) { return this.put(new THREE.CylinderGeometry(r2 === undefined ? r : r2, r, h, seg || 20, 1, !!open), mat, col, pos, dir); }
  hex(af, h, pos, dir, mat, col) { return this.put(new THREE.CylinderGeometry(af / 1.732, af / 1.732, h, 6), mat || 'steel', col || '#a7a9a6', pos, dir); }
  /* profile: [radius, along] pairs, turned about dir */
  lathe(prof, pos, dir, mat, col, seg) { return this.put(new THREE.LatheGeometry(prof.map(p => new THREE.Vector2(Math.max(p[0], 1e-5), p[1])), seg || 32), mat, col, pos, dir); }
  sph(r, pos, mat, col, sc, seg) { const g = new THREE.SphereGeometry(r, seg || 18, Math.round((seg || 18) * 0.7)); if (sc) g.scale(sc[0], sc[1], sc[2]); return this.put(g, mat, col, pos); }
  tor(R, r, pos, dir, mat, col, arc, seg) { const g = new THREE.TorusGeometry(R, r, 10, seg || 32, arc || Math.PI * 2); g.rotateX(-Math.PI / 2); return this.put(g, mat, col, pos, dir); }
  tube(pts, r, mat, col, seg, rad, straight) { const c = new THREE.CatmullRomCurve3(pts.map(v3), false, straight ? 'catmullrom' : 'centripetal', straight || 0.5); return this.put(new THREE.TubeGeometry(c, seg || pts.length * 8, r, rad || 10, false), mat, col); }
  rod(a, b, r, mat, col, seg, r2) { const A = v3(a), B = v3(b), d = B.clone().sub(A), L = d.length(); return this.cyl(r, L, A.add(B).multiplyScalar(0.5).toArray(), d.toArray(), mat, col, seg || 12, r2); }
  /* flat outline [[u,v]..] in the plane facing dir ('x','y' or 'z'), thick t */
  plate(pts, t, pos, dir, mat, col, holes, bev) {
    const s = new THREE.Shape(pts.map(p => new THREE.Vector2(p[0], p[1]))); (holes || []).forEach(h => { const q = new THREE.Path(); h.length === 3 && !Array.isArray(h[0]) ? q.absarc(h[0], h[1], h[2], 0, 7, true) : q.setFromPoints(h.map(p => new THREE.Vector2(p[0], p[1]))); s.holes.push(q); });
    const g = new THREE.ExtrudeGeometry(s, { depth: t, bevelEnabled: !!bev, bevelSize: bev || 0, bevelThickness: bev || 0, bevelSegments: 1, curveSegments: 10 }); g.translate(0, 0, -t / 2);
    if (dir === 'x') g.rotateY(Math.PI / 2); if (dir === '-x') g.rotateY(-Math.PI / 2); if (dir === 'y') g.rotateX(-Math.PI / 2); return this.put(g, mat, col, pos);
  }
  /* a coil spring */
  coil(R, r, h, n, pos, dir, mat, col) { const p = []; for (let i = 0; i <= n * 14; i++) { const a = i / 14 * Math.PI * 2; p.push(V3(R * Math.cos(a), h * (i / (n * 14) - 0.5), R * Math.sin(a))); } return this.put(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(p), n * 16, r, 7), mat, col, pos, dir); }
  gear(R, w, n, pos, dir, mat, col) { const p = []; for (let i = 0; i < n; i++) { const a = i / n * 6.2832, s = 6.2832 / n; [[0.93, 0], [1, 0.22], [1, 0.5], [0.93, 0.72]].forEach(q => p.push([R * q[0] * Math.cos(a + q[1] * s), R * q[0] * Math.sin(a + q[1] * s)])); } const g = new THREE.ExtrudeGeometry(new THREE.Shape(p.map(q => new THREE.Vector2(q[0], q[1]))), { depth: w, bevelEnabled: false }); g.translate(0, 0, -w / 2); g.rotateX(-Math.PI / 2); return this.put(g, mat, col, pos, dir); }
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
  const t = new THREE.CanvasTexture(c); t.encoding = THREE.sRGBEncoding; t.anisotropy = LITE ? 2 : 8; if (o && o.repeat) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(o.repeat[0], o.repeat[1]); }
  /* the same throw of the dice each time, so stains and grain stay where they were */
  const dice = DICE.n; t.redraw = () => { const now = DICE.n; DICE.n = dice; c.width = w / half; if (half === 1) draw(g, w, h); else { const big = sheet(w, h); draw(big.getContext('2d'), w, h); g.drawImage(big, 0, 0, c.width, c.height); } t.needsUpdate = true; if (PICTURES.includes(t)) DICE.n = now; };
  t.redraw(); PICTURES.push(t); return t;
}
function decal(w, h, tex, pos, rot, o) {
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshStandardMaterial(Object.assign({ map: tex, roughness: 0.55, polygonOffset: true, polygonOffsetFactor: -2 }, o || {})));
  m.position.set(pos[0], pos[1], pos[2]); if (rot) { m.rotation.order = 'YXZ'; m.rotation.set(rot[0], rot[1], rot[2] || 0); } m.receiveShadow = true; return m;
}
function setText(g, font, color, align) { g.font = font; g.fillStyle = color; g.textAlign = align || 'center'; g.textBaseline = 'middle'; }
