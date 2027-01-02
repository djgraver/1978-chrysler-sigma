
  /* ==========================================================
     TREES (v18)
     Each kind is grown by rule: a trunk, limbs and branches as tapered tubes, and sprays of leaves (tex/leaves.webp) held out at the
     ends of them. Three levels: the full tree near the car, a lighter one to 900 m, and beyond that a picture of the full tree,
     taken from four sides when the game starts, standing on a card.
     Kinds: 0 gum, 1 garden tree, 2 pine, 3 bush. The same sizes as before, so nothing grows into a road.
     ========================================================== */
  var TREESZ = [[7.6, 11.6], [6.6, 8.2], [5.6, 11.0], [4.4, 2.9]];      /* width and height of each kind, for its picture */
  function Grow(seed) { this.p = []; this.n = []; this.u = []; this.c = []; this.l = []; this.k = seed; this.q = 0; }
  Grow.prototype = {
    r: function (a, b) { var h = hash(this.q++, this.k, 71); return a === undefined ? h : a + (b - a) * h; },
    v: function (x, y, z, nx, ny, nz, u, v, c, leaf, ao, fl) { this.p.push(x, y, z); this.n.push(nx, ny, nz); this.u.push(u, v); this.c.push(c[0], c[1], c[2]); this.l.push(leaf, ao, fl); },
    /* a tapered tube through points [x, y, z, radius]; kind: 0 rough bark, 0.5 smooth gum bark with a rough stocking at the foot */
    tube: function (P, sides, col, bark) {
      var i, j, rings = [], len = 0, d = new THREE.Vector3(), a = new THREE.Vector3(), b = new THREE.Vector3(), up = new THREE.Vector3(0.31, 0.12, 0.94);
      for (i = 0; i < P.length; i++) {
        var A = P[Math.max(0, i - 1)], B = P[Math.min(P.length - 1, i + 1)], R = []; d.set(B[0] - A[0], B[1] - A[1], B[2] - A[2]).normalize(); a.crossVectors(d, up).normalize(); b.crossVectors(d, a);
        if (i) len += Math.hypot(P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1], P[i][2] - P[i - 1][2]);
        for (j = 0; j <= sides; j++) { var t = j / sides * Math.PI * 2, c = Math.cos(t), s = Math.sin(t), nx = a.x * c + b.x * s, ny = a.y * c + b.y * s, nz = a.z * c + b.z * s; R.push([P[i][0] + nx * P[i][3], P[i][1] + ny * P[i][3], P[i][2] + nz * P[i][3], nx, ny, nz, j / sides, len]); }
        rings.push(R);
      }
      var self = this, um = Math.max(1, Math.round(P[0][3] * 6.28 / 0.7));
      function put(q) { self.v(q[0], q[1], q[2], q[3], q[4], q[5], q[6] * um, q[7] * 0.7, col, bark, 0.55 + 0.45 * sstep(0, 1.2, q[1]), 0); }
      for (i = 0; i + 1 < rings.length; i++) for (j = 0; j < sides; j++) { var q0 = rings[i][j], q1 = rings[i][j + 1], q2 = rings[i + 1][j], q3 = rings[i + 1][j + 1]; put(q0); put(q2); put(q1); put(q1); put(q2); put(q3); }
    },
    /* a card with one picture of leaves. at: where it is fixed; g: the way it grows; side: across; hang: the picture hangs from its top edge */
    card: function (x, y, z, g, side, w, h, cell, hang, ctr, col, ao) {
      var cx = cell % 4, cy = 3 - (cell >> 2), e = 0.004, u0 = (cx + e) / 4, u1 = (cx + 1 - e) / 4, v0 = (cy + e) / 4, v1 = (cy + 1 - e) / 4, self = this; if (this.r() < 0.5) { var t = u0; u0 = u1; u1 = t; }
      function put(a, b, u, v) {
        var X = x + side.x * a * w + g.x * b * h, Y = y + side.y * a * w + g.y * b * h, Z = z + side.z * a * w + g.z * b * h, nx = (X - ctr[0]) / ctr[3], ny = (Y - ctr[1]) / ctr[4] + 0.25, nz = (Z - ctr[2]) / ctr[3], l = Math.hypot(nx, ny, nz) + 1e-4, dp = clamp(l, 0, 1.1);
        self.v(X, Y, Z, nx / l, ny / l, nz / l, u, v, col, 1, ao * (0.42 + 0.58 * sstep(0.15, 1.0, dp)) * (0.78 + 0.22 * sstep(-0.8, 0.6, ny)), b);
      }
      var vb = hang ? v1 : v0, vt = hang ? v0 : v1;
      put(-0.5, 0, u0, vb); put(0.5, 0, u1, vb); put(0.5, 1, u1, vt); put(-0.5, 0, u0, vb); put(0.5, 1, u1, vt); put(-0.5, 1, u0, vt);
    },
    geo: function () {
      var g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(this.u, 2));
      g.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 3)); g.setAttribute('aLf', new THREE.Float32BufferAttribute(this.l, 3)); return g;
    }
  };
  function dirV(yaw, el) { return new THREE.Vector3(Math.cos(yaw) * Math.cos(el), Math.sin(el), Math.sin(yaw) * Math.cos(el)); }
  function growTree(kind, lod, seed) {
    var G = new Grow(seed * 97 + kind * 13), hi = lod === 0, i, j, k, Y = new THREE.Vector3(0, 1, 0);
    function across(g, roll) { var s = new THREE.Vector3().crossVectors(g, Math.abs(g.y) > 0.9 ? new THREE.Vector3(Math.cos(roll), 0, Math.sin(roll)) : Y).normalize(); return s.applyAxisAngle(g, roll); }
    if (kind === 0) {
      /* a gum: the trunk leans and forks, the limbs reach up and out, and the leaves hang in bunches from their ends */
      var bark = [0.78, 0.72, 0.62], lean = G.r(0, 6.28), fx = Math.cos(lean) * 0.35, fz = Math.sin(lean) * 0.35, fh = G.r(3.6, 4.6), ctr = [fx * 1.4, 7.9, fz * 1.4, 3.3, 3.1];
      G.tube([[0, -0.5, 0, 0.34], [0, 0.25, 0, 0.245], [fx * 0.35, fh * 0.5, fz * 0.35, 0.205], [fx, fh, fz, 0.17]], hi ? 9 : 5, bark, 0.5);
      var nl = hi ? 5 : 4, a0 = G.r(0, 6.28), ends = [];
      for (i = 0; i < nl; i++) {
        var yaw = a0 + i * 6.283 / nl + G.r(-0.35, 0.35), up = i === 0 ? 1.25 : G.r(0.72, 1.05), L = i === 0 ? 4.6 : G.r(3.0, 4.3), P = [], x = fx, y = fh - G.r(0, 0.9) * (i ? 1 : 0), z = fz, r = i === 0 ? 0.14 : 0.105, el = up;
        P.push([x, y, z, r]); var nseg = hi ? 4 : 2; for (j = 1; j <= nseg; j++) { el += G.r(-0.12, 0.22); yaw += G.r(-0.25, 0.25); var d = dirV(yaw, Math.min(el, 1.45)); x += d.x * L / nseg; y += d.y * L / nseg; z += d.z * L / nseg; P.push([x, y, z, r * (1 - 0.72 * j / nseg)]); if (hi && j > 1) ends.push([P[j], yaw, el, j]); }
        G.tube(P, hi ? 6 : 3, bark, 0.5); if (!hi) ends.push([P[nseg], yaw, el, 4]);
      }
      var tufts = [];
      ends.forEach(function (E) {
        var n = E[3] === 4 ? 2 : 1, q; if (!hi) { tufts.push(E[0]); return; }
        for (q = 0; q < n; q++) { var yw = E[1] + G.r(-1.3, 1.3), e2 = G.r(0.25, 1.0), l2 = G.r(0.9, 1.7), d = dirV(yw, e2), S = E[0], M = [S[0] + d.x * l2 * 0.5, S[1] + d.y * l2 * 0.5 + 0.06, S[2] + d.z * l2 * 0.5, 0.022], T = [S[0] + d.x * l2, S[1] + d.y * l2, S[2] + d.z * l2, 0.01]; G.tube([[S[0], S[1], S[2], 0.038], M, T], 4, bark, 0.5); tufts.push(T); }
        if (E[3] === 4) tufts.push(E[0]);
      });
      tufts.forEach(function (T, ti) {
        var n = hi ? 9 : 10, big = hi ? 1 : 1.5;
        for (k = 0; k < n; k++) { var yw = G.r(0, 6.28), rr = Math.sqrt(G.r()) * 0.75 * big, w = G.r(1.15, 1.7) * big, g = new THREE.Vector3(G.r(-0.35, 0.35), -1, G.r(-0.35, 0.35)).normalize(), t = G.r(0.82, 1.12); G.card(T[0] + Math.cos(yw) * rr, T[1] + G.r(0.15, 0.95) * big, T[2] + Math.sin(yw) * rr, g, across(g, G.r(0, 6.28)), w, w, (G.r() * 4) | 0, true, ctr, [t, t * G.r(0.96, 1.06), t * 0.95], 1); }
      });
    } else if (kind === 1) {
      /* a garden tree: a short trunk and a full round head */
      var bk = [0.36, 0.30, 0.25], c1 = [0, 4.9, 0, 2.7, 2.5];
      G.tube([[0, -0.4, 0, 0.27], [0, 0.3, 0, 0.20], [0.06, 1.5, 0.03, 0.17], [0.05, 2.5, 0, 0.14]], hi ? 8 : 4, bk, 0);
      var nb = hi ? 7 : 3; for (i = 0; i < nb; i++) { var yw2 = i * 6.283 / nb + G.r(-0.3, 0.3), e3 = G.r(0.55, 1.15), L3 = G.r(1.7, 2.5), d3 = dirV(yw2, e3), y3 = G.r(1.9, 2.6); G.tube([[0.05, y3, 0, 0.085], [d3.x * L3 * 0.5, y3 + d3.y * L3 * 0.55, d3.z * L3 * 0.5, 0.05], [d3.x * L3, y3 + d3.y * L3, d3.z * L3, 0.015]], hi ? 5 : 3, bk, 0); }
      var n1 = hi ? 150 : 46, big1 = hi ? 1 : 1.65;
      for (k = 0; k < n1; k++) {
        /* spread evenly over a ball, a little lumpy */
        var fy = 1 - 2 * (k + 0.5) / n1, ra = Math.sqrt(1 - fy * fy), th = k * 2.39996 + G.r(-0.3, 0.3), lump = 0.86 + 0.22 * Math.sin(th * 3 + seed) * Math.cos(fy * 5 + seed * 2), sh = k % 4 === 3 ? 0.35 : 0.66, dx = Math.cos(th) * ra, dz = Math.sin(th) * ra; if (fy < -0.72) continue;
        var g1 = new THREE.Vector3(dx + G.r(-0.35, 0.35), fy * 0.9 + 0.35 + G.r(-0.3, 0.3), dz + G.r(-0.35, 0.35)).normalize(), w1 = G.r(1.35, 1.9) * big1, t1 = G.r(0.8, 1.15);
        G.card(c1[0] + dx * 2.65 * sh * lump, c1[1] + fy * 2.3 * sh * lump, c1[2] + dz * 2.65 * sh * lump, g1, across(g1, G.r(0, 6.28)), w1, w1, 4 + ((G.r() * 4) | 0), false, c1, [t1, t1 * G.r(0.97, 1.05), t1 * 0.9], k % 4 === 3 ? 0.6 : 1);
      }
    } else if (kind === 2) {
      var bp = [0.42, 0.33, 0.27], c2 = [0, 4.6, 0, 2.3, 5.6], whorls = hi ? 15 : 8, per = hi ? 7 : 5;
      G.tube([[0, -0.4, 0, 0.25], [0, 0.4, 0, 0.19], [0, 5, 0, 0.11], [0, 10.0, 0, 0.02]], hi ? 7 : 4, bp, 0);
      for (i = 0; i < whorls; i++) {
        var t2 = i / (whorls - 1), y2 = 1.5 + 8.3 * t2, r2 = 2.5 * Math.pow(1 - t2, 0.78) + 0.38; for (j = 0; j < per; j++) {
          var yw3 = j * 6.283 / per + i * 1.1 + G.r(-0.25, 0.25), g2 = dirV(yw3, lerp(-0.22, 0.75, t2 * t2) + G.r(-0.1, 0.12)), l4 = r2 * G.r(0.85, 1.12), t3 = G.r(0.72, 1.02); G.card(0, y2 + G.r(-0.2, 0.2), 0, g2, across(g2, G.r(-0.35, 0.35)), l4 * (hi ? 0.95 : 1.3), l4, 8 + (j % 2), false, c2, [t3, t3, t3 * 0.95], 1);
          if (hi) G.card(0, y2 + G.r(-0.1, 0.2), 0, g2, across(g2, 1.57 + G.r(-0.4, 0.4)), l4 * 0.7, l4 * 0.96, 8 + ((j + 1) % 2), false, c2, [t3 * 0.9, t3 * 0.9, t3 * 0.86], 0.9);
        }
      }
      G.card(0, 9.1, 0, new THREE.Vector3(0, 1, 0), new THREE.Vector3(1, 0, 0), 0.7, 1.4, 9, false, c2, [0.95, 0.95, 0.9], 1); G.card(0, 9.1, 0, new THREE.Vector3(0, 1, 0), new THREE.Vector3(0, 0, 1), 0.7, 1.4, 9, false, c2, [0.95, 0.95, 0.9], 1);
    } else {
      var c3 = [0, 0.7, 0, 1.7, 1.7], n3 = hi ? 30 : 9, big3 = hi ? 1 : 1.5;
      for (k = 0; k < n3; k++) { var yw4 = k * 2.39996 + G.r(-0.3, 0.3), q4 = (k + 0.5) / n3, e4 = lerp(1.35, 0.35, q4), g3 = dirV(yw4, e4 + G.r(-0.15, 0.15)), w3 = G.r(1.35, 1.95) * big3, t4 = G.r(0.78, 1.12), ro = 0.55 * Math.sqrt(q4) * G.r(0.6, 1.3); G.card(Math.cos(yw4) * ro, G.r(-0.1, 0.45), Math.sin(yw4) * ro, g3, across(g3, G.r(0, 6.28)), w3, w3, 10 + (k % 2), false, c3, [t4, t4 * G.r(0.95, 1.06), t4 * 0.9], 1); }
    }
    return G.geo();
  }
  var TREE_HI = [0, 1, 2, 3].map(function (k) { return [growTree(k, 0, 1), growTree(k, 0, 2)]; }), TREE_LO = [0, 1, 2, 3].map(function (k) { return [growTree(k, 1, 3)]; });
  var WIND = { value: 0.3 };
  var SWAY = [
    'float ph = 0.0; vec3 tw = vec3(0.0);',
    '#ifdef USE_INSTANCING',
    ' ph = instanceMatrix[3].x * 0.13 + instanceMatrix[3].z * 0.11;',
    '#endif',
    'float sway = max(position.y - 1.5, 0.0) * 0.013 * uWind;',
    'transformed.x += (sin(uTime * 1.7 + ph) + 0.5 * sin(uTime * 0.63 + ph * 2.3)) * sway; transformed.z += cos(uTime * 1.3 + ph) * sway * 0.7;',
    'transformed += vec3(sin(uTime * 3.1 + position.x * 2.3 + ph), 0.6 * sin(uTime * 4.3 + position.z * 3.1), cos(uTime * 3.7 + position.y * 2.7)) * aLf.z * (0.015 + 0.055 * uWind);'
  ].join('\n');
  /* leaves keep their fullness far away: the smaller the picture, the less is cut */
  var LEAFCUT = 'vec4 leafAt(vec2 uv){ vec4 t = texture2D(tLeaf, uv); vec2 dx = dFdx(uv) * 2048.0, dy = dFdy(uv) * 2048.0; float m = max(0.0, 0.5 * log2(max(dot(dx, dx), dot(dy, dy)) + 1e-6)); t.a *= 1.0 + min(m, 6.0) * 0.28; return t; }\n';
  var LEAFU = { value: leafTex };
  var treeMat = litMaterial(std({ vertexColors: true, roughness: 0.62, metalness: 0, envMapIntensity: 0.9, side: THREE.DoubleSide, depthWrite: false }), {
    key: 'tree', defines: { FOLIAGE: 1 }, uniforms: { uWind: WIND, tLeaf: LEAFU, uTime: LIT.uTime },
    vhead: 'uniform float uWind; uniform float uTime; attribute vec3 aLf; varying vec3 vLf; varying vec2 vLU; varying float vTy;\n', vmain: 'vLf = aLf; vLU = uv; vTy = position.y;',
    fhead: 'uniform sampler2D tLeaf; varying vec3 vLf; varying vec2 vLU; varying float vTy; float gfxThru = 0.0, rgT = 0.8; vec2 slT = vec2(0.0);\n' + LEAFCUT,
    color: [
      '{ vec4 lf = leafAt(vLU); vec2 dx = dFdx(vLU), dy = dFdy(vLU);',
      '  if (vLf.x > 0.9) { if (lf.a < 0.45) discard; diffuseColor.rgb *= lf.rgb * vec3(1.35, 1.3, 1.1) * (0.82 + 0.36 * dnoise(vWP.xz * 0.9 + vWP.y * 0.7)); gfxThru = 1.0; rgT = 0.58; }',
      '  else { float rough1 = vLf.x < 0.25 ? 1.0 : smoothstep(2.2, 0.9, vTy + dnoise(vWP.xz * 3.0 + vWP.y * 2.0) * 1.1); vec3 sm = scanC(3.0, vLU * vec2(1.0, 0.25), dx * vec2(1.0, 0.25), dy * vec2(1.0, 0.25)), ro = scanC(14.0, vLU, dx, dy);',
      '    float strip = smoothstep(0.45, 0.6, dnoise(vec2(vLU.x * 5.0, vLU.y * 0.7) + vWP.xz * 0.2)); diffuseColor.rgb = mix(diffuseColor.rgb * mix(vec3(1.0), vec3(0.62, 0.52, 0.42), strip) * sm, vec3(0.20, 0.155, 0.12) * ro, rough1); slT = scanN(14.0, vLU, dx, dy).xy * mix(0.2, 1.2, rough1); rgT = mix(0.6, 0.92, rough1); }',
      '  diffuseColor.rgb *= vLf.y * (1.0 - 0.15 * uWet); }'
    ].join('\n'),
    rough: 'roughnessFactor = mix(rgT, 0.35, uWet * 0.6);'
  });
  function swaying(mat, lit) {
    var prev = mat.onBeforeCompile;
    mat.onBeforeCompile = function (sh) {
      if (prev) prev.call(mat, sh);
      sh.uniforms.uTime = LIT.uTime; sh.uniforms.uWind = WIND; sh.uniforms.tLeaf = LEAFU;
      if (!lit) { sh.vertexShader = 'uniform float uWind; uniform float uTime; attribute vec3 aLf; varying vec3 vLf; varying vec2 vLU;\n' + sh.vertexShader; sh.fragmentShader = 'uniform sampler2D tLeaf; varying vec3 vLf; varying vec2 vLU;\n' + LEAFCUT + sh.fragmentShader.replace('#include <map_fragment>', 'if (vLf.x > 0.9 && leafAt(vLU).a < 0.45) discard;'); }
      else sh.fragmentShader = sh.fragmentShader.replace('#include <normal_fragment_begin>', 'float faceDirection = 1.0; vec3 normal = normalize(vNormal); vec3 nonPerturbedNormal = normal;');
      sh.vertexShader = sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n' + SWAY + (lit ? '' : '\nvLf = aLf; vLU = uv;'));
    };
    var k = mat.customProgramCacheKey; mat.customProgramCacheKey = function () { return (lit ? k.call(mat) : 'leafdepth') + '-sway'; };
    return mat;
  }
  swaying(treeMat, true);
  /* depth first, so that only the nearest leaf of the many behind one another is ever lit */
  var treeFirst = swaying(new THREE.MeshDepthMaterial({ side: THREE.DoubleSide, colorWrite: false, polygonOffset: true, polygonOffsetFactor: 0.5, polygonOffsetUnits: 2 }), false);
  var treeShade = swaying(new THREE.MeshDepthMaterial({ side: THREE.DoubleSide }), false);

  /* ---------- far trees: pictures of the trees above on cards that turn to face you ---------- */
  var IMPN = 4, IMPS = 256, rtImpC = new THREE.WebGLRenderTarget(IMPN * IMPS, 4 * IMPS, { generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, samples: 4 }), rtImpN = rtImpC.clone();
  var impBake = new THREE.ShaderMaterial({
    side: THREE.DoubleSide, uniforms: { tLeaf: LEAFU, uMode: { value: 0 }, tTexC: GU.tTexC },
    vertexShader: 'attribute vec3 aLf; attribute vec3 color; varying vec3 vLf, vN, vC; varying vec2 vLU; void main(){ vLf = aLf; vLU = uv; vC = color; vN = mat3(modelMatrix) * normal; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: 'uniform sampler2D tLeaf; uniform float uMode; varying vec3 vLf, vN, vC; varying vec2 vLU;\n' + LEAFCUT + 'void main(){ vec3 c; if (vLf.x > 0.9) { vec4 l = leafAt(vLU); if (l.a < 0.45) discard; c = l.rgb * vC * vec3(1.35, 1.3, 1.1); } else c = vC * (vLf.x < 0.25 ? 0.5 : 0.8); c *= vLf.y; gl_FragColor = vec4(uMode > 0.5 ? normalize(vN) * 0.5 + 0.5 : sqrt(c), 1.0); }'
  });
  function bakeTrees() {
    var s = new THREE.Scene(), cam = new THREE.OrthographicCamera(-1, 1, 1, -1, -30, 30), cc = renderer.getClearColor(new THREE.Color()).clone(), ca = renderer.getClearAlpha(), ac = renderer.autoClear; renderer.autoClear = false;
    [rtImpC, rtImpN].forEach(function (rt2, m) {
      impBake.uniforms.uMode.value = m; renderer.setRenderTarget(rt2); renderer.setClearColor(m ? 0x80ff80 : 0x40502c, 0); renderer.clear();
      for (var k = 0; k < 4; k++) for (var v = 0; v < IMPN; v++) {
        var me = new THREE.Mesh(TREE_HI[k][0], impBake); me.rotation.y = v * Math.PI / IMPN; me.frustumCulled = false; s.add(me); var w = TREESZ[k][0] / 2, h = TREESZ[k][1];
        cam.left = -w; cam.right = w; cam.bottom = -0.3; cam.top = h; cam.position.set(0, 0, 0); cam.updateProjectionMatrix(); cam.updateMatrixWorld();
        rt2.viewport.set(v * IMPS, k * IMPS, IMPS, IMPS); rt2.scissor.set(v * IMPS, k * IMPS, IMPS, IMPS); rt2.scissorTest = true; renderer.setRenderTarget(rt2); rt2.texture.generateMipmaps = k === 3 && v === IMPN - 1; renderer.render(s, cam); s.remove(me);
      }
      rt2.viewport.set(0, 0, IMPN * IMPS, 4 * IMPS); rt2.scissor.set(0, 0, IMPN * IMPS, 4 * IMPS); rt2.scissorTest = false; rt2.texture.generateMipmaps = true;
    });
    renderer.setClearColor(cc, ca); renderer.autoClear = ac; renderer.setRenderTarget(null);
  }
  var IMPV = [
    'attribute float aKind; attribute vec3 aC; attribute vec3 aS; uniform float uWide; varying vec2 vIU; varying vec3 vRight; varying vec3 vBack;',
    'void cardAt(out vec3 wp){ vec3 c = aC; float s = aS.x, sy = aS.y; vec3 back = isOrthographic1 ? vec3(viewMatrix[0][2], 0.0, viewMatrix[2][2]) : vec3(cameraPosition.x - c.x, 0.0, cameraPosition.z - c.z); back = normalize(back + vec3(1e-5, 0.0, 0.0)); vec3 right = vec3(back.z, 0.0, -back.x);',
    '  vec2 ax = vec2(cos(aS.z), -sin(aS.z)); float yaw = atan(back.x, back.z) + atan(ax.y, ax.x), q = floor(yaw / 0.785398 + 0.5), v = mod(q, 4.0); bool flip = mod(floor(q / 4.0), 2.0) > 0.5; vec2 sz = aKind < 0.5 ? vec2(7.6, 11.6) : aKind < 1.5 ? vec2(6.6, 8.2) : aKind < 2.5 ? vec2(5.6, 11.0) : vec2(4.4, 2.9);',
    '  wp = c + right * position.x * sz.x * s + vec3(0.0, (-0.3 + position.y * (sz.y + 0.3)) * sy, 0.0); vIU = vec2((v + 0.5 + (flip ? -1.0 : 1.0) * position.x * 0.98) / 4.0, (aKind + 0.01 + position.y * 0.98) / 4.0); vRight = flip ? -right : right; vBack = back; }'
  ].join('\n');
  var impMat = litMaterial(std({ vertexColors: true, roughness: 0.8, metalness: 0, side: THREE.DoubleSide, envMapIntensity: 0.9 }), { key: 'imp', defines: { FOLIAGE: 1, NO_LAMPS: 1 } });
  var impShade = new THREE.MeshDepthMaterial({ side: THREE.DoubleSide });
  (function () {
    var C_ = { value: rtImpC.texture }, N_ = { value: rtImpN.texture }, prev = impMat.onBeforeCompile;
    var PICK = 'uniform sampler2D tImpC; uniform sampler2D tImpN; varying vec2 vIU; varying vec3 vRight; varying vec3 vBack;\n';
    impMat.onBeforeCompile = function (sh) {
      prev(sh); sh.uniforms.tImpC = C_; sh.uniforms.tImpN = N_;
      sh.vertexShader = IMPV.replace(/isOrthographic1/g, 'false') + '\n' + sh.vertexShader.replace('#include <project_vertex>', 'vec3 iwp; cardAt(iwp); vec4 mvPosition = viewMatrix * vec4(iwp, 1.0); gl_Position = projectionMatrix * mvPosition;\n/*').replace('vWP = (modelMatrix * wp4).xyz;', '*/ vWP = iwp;').replace('vWN = normalize(mat3(modelMatrix) * wn);', 'vWN = vec3(0.0, 1.0, 0.0);')
        .replace('#include <worldpos_vertex>', 'vec4 worldPosition = vec4(iwp, 1.0);');
      sh.fragmentShader = PICK + 'float gfxThru = 1.0;\n' + sh.fragmentShader.replace('#include <color_fragment>', '#include <color_fragment>\n vec4 ic = texture2D(tImpC, vIU); if (ic.a < 0.3) discard; diffuseColor.rgb *= ic.rgb * ic.rgb / max(ic.a * ic.a, 0.2);')
        .replace('#include <normal_fragment_begin>', 'vec3 inn = texture2D(tImpN, vIU).xyz * 2.0 - 1.0; vec3 iwn = normalize(vRight * inn.x + vec3(0.0, 1.0, 0.0) * inn.y + vBack * max(inn.z, 0.0) + vec3(0.0, 0.15, 0.0)); float faceDirection = 1.0; vec3 normal = normalize((viewMatrix * vec4(iwn, 0.0)).xyz); vec3 nonPerturbedNormal = normal;');
    };
    impShade.onBeforeCompile = function (sh) {
      sh.uniforms.tImpC = C_; sh.vertexShader = IMPV.replace(/isOrthographic1/g, 'true') + '\n' + sh.vertexShader.replace('#include <project_vertex>', 'vec3 iwp; cardAt(iwp); vec4 mvPosition = viewMatrix * vec4(iwp, 1.0); gl_Position = projectionMatrix * mvPosition;');
      sh.fragmentShader = 'uniform sampler2D tImpC; varying vec2 vIU;\n' + sh.fragmentShader.replace('#include <map_fragment>', 'if (texture2D(tImpC, vIU).a < 0.35) discard;');
    };
    impShade.customProgramCacheKey = function () { return 'impshade'; };
  })();

  /* plant one tile's trees: arr holds x, y, z, size, turn for each */
  function plantTrees(group, arr, kind, detail, cx, cz, size) {
    var n = arr.length / 5, q; if (!n) return; if (!detail) { plantCards(group, arr, kind); return; }
    [0, 1].forEach(function (gi) {
      var list = []; for (q = 0; q < n; q++) if ((hash(q, kind, 12) < 0.5) === (gi === 0)) list.push(q); if (!list.length) return;
      var MT = new Float32Array(list.length * 16), CL = new Float32Array(list.length * 3);
      list.forEach(function (q, i) {
        var s = arr[q * 5 + 3]; qtmp.setFromAxisAngle(yAxis, arr[q * 5 + 4]); mtmp.compose(vtmp.set(arr[q * 5], arr[q * 5 + 1], arr[q * 5 + 2]), qtmp, stmp.set(s, s * (0.9 + hash(q, kind, 3) * 0.25), s)); mtmp.toArray(MT, i * 16);
        var v = 0.82 + hash(q, kind, 4) * 0.34, warm = hash(q, 1, kind); tcol.setRGB(v * (0.92 + warm * 0.2), v, v * (0.86 + hash(q, 2, kind) * 0.16)); tcol.toArray(CL, i * 3);
      });
      stmp.set(1, 1, 1); SCATTER.add(group, TREEK[kind][gi], MT, CL);
    });
  }
  /* far away: a card for each tree, all in one mesh */
  function plantCards(group, arr, kind) {
    var n = arr.length / 5, P = new Float32Array(n * 12), C_ = new Float32Array(n * 12), S = new Float32Array(n * 12), N_ = new Float32Array(n * 12), T_ = new Float32Array(n * 12), K_ = new Float32Array(n * 4).fill(kind), I = new Uint32Array(n * 6), lo = new THREE.Vector3(1e9, 1e9, 1e9), hi = new THREE.Vector3(-1e9, -1e9, -1e9), q, k;
    for (q = 0; q < n; q++) {
      var s = arr[q * 5 + 3], sy = s * (0.9 + hash(q, kind, 3) * 0.25), v = 0.82 + hash(q, kind, 4) * 0.34, warm = hash(q, 1, kind); vtmp.set(arr[q * 5], arr[q * 5 + 1], arr[q * 5 + 2]); lo.min(vtmp); hi.max(vtmp);
      for (k = 0; k < 4; k++) { var a = (q * 4 + k) * 3; P[a] = k === 1 || k === 2 ? 0.5 : -0.5; P[a + 1] = k > 1 ? 1 : 0; N_[a + 2] = 1; C_[a] = vtmp.x; C_[a + 1] = vtmp.y; C_[a + 2] = vtmp.z; S[a] = s; S[a + 1] = sy; S[a + 2] = arr[q * 5 + 4]; T_[a] = v * (0.92 + warm * 0.2); T_[a + 1] = v; T_[a + 2] = v * (0.86 + hash(q, 2, kind) * 0.16); }
      I.set([0, 1, 2, 0, 2, 3].map(function (w) { return q * 4 + w; }), q * 6);
    }
    var g = new THREE.BufferGeometry(); [['position', P], ['normal', N_], ['aC', C_], ['aS', S], ['color', T_]].forEach(function (d) { g.setAttribute(d[0], new THREE.BufferAttribute(d[1], 3)); }); g.setAttribute('aKind', new THREE.BufferAttribute(K_, 1)); g.setIndex(new THREE.BufferAttribute(I, 1));
    hi.y += 24; g.boundingSphere = new THREE.Sphere(lo.clone().add(hi).multiplyScalar(0.5), lo.distanceTo(hi) / 2 + 12);
    var m = new THREE.Mesh(g, impMat); m.castShadow = true; m.receiveShadow = true; m.customDepthMaterial = impShade; m.userData.card = true; bigCaster(m); group.add(m);
  }
