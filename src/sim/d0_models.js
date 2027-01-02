  /* ==========================================================
     TRAFFIC MODELS
     Every other vehicle is a real one you would have met in Hobart in 1978 (the list is in d1_fleet.js), drawn from its
     published measurements. A body is four skins: the side, the deck (bonnet and boot), the
     glasshouse and the two end faces. Each skin is a smooth surface with its openings (wheel arches, windows, grille,
     lamp bowls) cut exactly along their outlines, and its shading comes from the surface itself, so panels are smooth and
     edges are crisp. Trim, shut lines, bumpers, lamps, wheels and seats are laid on top.
     Measurements run from the front bumper backwards (d), up from the ground (y) and out from the middle (z).
     ========================================================== */
  /* a smooth curve through [x, y] points (monotone cubic, so it never overshoots) */
  function mCurve(pts) {
    pts = pts.slice().sort(function (a, b) { return a[0] - b[0]; });
    var n = pts.length, d = [], m = [], i;
    for (i = 0; i < n - 1; i++) d.push((pts[i + 1][1] - pts[i][1]) / ((pts[i + 1][0] - pts[i][0]) || 1e-6));
    m.push(d[0]);
    for (i = 1; i < n - 1; i++) m.push(d[i - 1] * d[i] <= 0 ? 0 : (d[i - 1] + d[i]) / 2);
    m.push(d[n - 2]);
    for (i = 0; i < n - 1; i++) {
      if (d[i] === 0) { m[i] = m[i + 1] = 0; continue; }
      var a = m[i] / d[i], b = m[i + 1] / d[i], s = a * a + b * b;
      if (s > 9) { var t = 3 / Math.sqrt(s); m[i] = t * a * d[i]; m[i + 1] = t * b * d[i]; }
    }
    return function (x) {
      if (x <= pts[0][0]) return pts[0][1];
      if (x >= pts[n - 1][0]) return pts[n - 1][1];
      var k = 0; while (x > pts[k + 1][0]) k++;
      var h = pts[k + 1][0] - pts[k][0], t = (x - pts[k][0]) / h, t2 = t * t, t3 = t2 * t;
      return (2 * t3 - 3 * t2 + 1) * pts[k][1] + (t3 - 2 * t2 + t) * h * m[k] + (-2 * t3 + 3 * t2) * pts[k + 1][1] + (t3 - t2) * h * m[k + 1];
    };
  }
  var MC = {
    glass: C('#1d2a30'), under: C('#141414'), well: C('#0b0b0b'), rub: C('#1a1a1a'), chrome: C('#dfe3e6'), tyre: C('#161616'), side: C('#202020'),
    head: C('#fbf7e6'), headRim: C('#b9bdc0'), tail: C('#a3120f'), tailD: C('#5e0907'), amber: C('#e08a14'), rev: C('#e9e7df'), grille: C('#0e0e0e'),
    plate: C('#f1efe4'), plateY: C('#e9cf52'), inner: C('#2a2724'), steel: C('#9aa0a4'), black: C('#0f0f0f'), tray: C('#2b2a28'), sign: C('#f2d34a')
  };
  /* v18: panels curve smoothly and fold sharply: faces that meet at less than the given angle share their shading */
  function creaseNormals(g, deg) {
    var p = g.attributes.position.array, n = p.length / 3, F = new Float32Array(p.length), N = new Float32Array(p.length), by = new Map(), c = Math.cos(deg * Math.PI / 180), i, k;
    for (i = 0; i < p.length; i += 9) {
      var ax = p[i + 3] - p[i], ay = p[i + 4] - p[i + 1], az = p[i + 5] - p[i + 2], bx = p[i + 6] - p[i], by2 = p[i + 7] - p[i + 1], bz = p[i + 8] - p[i + 2];
      for (k = 0; k < 9; k += 3) { F[i + k] = ay * bz - az * by2; F[i + k + 1] = az * bx - ax * bz; F[i + k + 2] = ax * by2 - ay * bx; }
    }
    for (i = 0; i < n; i++) { k = ((Math.round(p[i * 3] * 1000) + 16384) * 8192 + Math.round(p[i * 3 + 1] * 1000) + 2048) * 8192 + Math.round(p[i * 3 + 2] * 1000) + 4096; var L = by.get(k); if (L) L.push(i); else by.set(k, [i]); }
    by.forEach(function (L) {
      L.forEach(function (a) {
        var x = F[a * 3], y = F[a * 3 + 1], z = F[a * 3 + 2], l = Math.hypot(x, y, z) || 1, sx = 0, sy = 0, sz = 0;
        L.forEach(function (b) { var u = F[b * 3], v = F[b * 3 + 1], w = F[b * 3 + 2], m = Math.hypot(u, v, w); if (m > 0 && (x * u + y * v + z * w) / (l * m) >= c) { sx += u; sy += v; sz += w; } });
        var m2 = Math.hypot(sx, sy, sz); if (m2 < 1e-12) { sx = x / l; sy = y / l; sz = z / l; m2 = Math.hypot(sx, sy, sz) || 1; } N[a * 3] = sx / m2; N[a * 3 + 1] = sy / m2; N[a * 3 + 2] = sz / m2;
      });
    });
    g.setAttribute('normal', new THREE.BufferAttribute(N, 3));
  }
  /* pictures for small flat things: lamp glass, number plates, names and signs. u and v run 0..1 over the sheet */
  var MA = {}, MA_PLATES = 32;
  function atlasRects() {
    function r(x, y, w, h) { return [x / 1024, 1 - (y + h) / 1024, (x + w) / 1024, 1 - y / 1024]; }
    MA.round = r(2, 2, 124, 124); MA.rect = r(130, 2, 188, 124); MA.ribs = r(322, 2, 124, 124); MA.grid = r(450, 2, 124, 124); MA.white = r(584, 10, 20, 20); MA.taxi = r(640, 2, 200, 76);
    MA.plate = r(0, 128, 124, 46);      /* the first of 4 by 8 plates: the shader moves it on by the car's own number */
    MA.blind = r(512, 128, 250, 46);    /* the first of 8 destinations, one under the other */
    MA.ad = r(770, 128, 250, 90); MA.ad2 = r(770, 222, 250, 90); MA.box = r(512, 512, 508, 250); MA.box2 = r(512, 768, 508, 250);
  }
  atlasRects();
  var MA_NAMES = ['KINGSWOOD', 'FALCON', 'VALIANT', 'CHARGER', 'TORANA', 'GEMINI', 'CORTINA', '200B', '120Y', 'COROLLA', 'MINI', 'VOLVO', 'LAND ROVER', 'SANDMAN', 'BEDFORD', '1600'];
  MA_NAMES.forEach(function (n, i) { MA['n' + n] = [(i % 4) * 128 / 1024, 1 - (512 + (i >> 2) * 32 + 32) / 1024, ((i % 4) * 128 + 128) / 1024, 1 - (512 + (i >> 2) * 32) / 1024]; });
  function drawCarAtlas(g) {
    var i, x, y, r1 = function (a) { var h = Math.sin(a * 91.7 + 3.1) * 43758.5453; return h - Math.floor(h); };
    g.clearRect(0, 0, 1024, 1024);
    /* a sealed beam: fine flutes, prisms and a bright bowl behind */
    function beam(x0, y0, w, h) {
      var gr = g.createRadialGradient(x0 + w / 2, y0 + h / 2, 2, x0 + w / 2, y0 + h / 2, Math.max(w, h) * 0.62);
      gr.addColorStop(0, '#fffdf2'); gr.addColorStop(0.22, '#b9bdb9'); gr.addColorStop(0.5, '#e6e8e2'); gr.addColorStop(0.8, '#9aa09f'); gr.addColorStop(1, '#6d7272');
      g.fillStyle = gr; g.fillRect(x0 - 2, y0 - 2, w + 4, h + 4);
      for (i = 0; i < w; i += 5) { g.fillStyle = i % 10 ? 'rgba(255,255,255,.28)' : 'rgba(40,48,52,.22)'; g.fillRect(x0 + i, y0, 2, h); }
      for (i = 1; i < 4; i++) { g.fillStyle = 'rgba(40,48,52,.3)'; g.fillRect(x0, y0 + h * i / 4, w, 2); }
    }
    beam(2, 2, 124, 124); beam(130, 2, 188, 124);
    g.fillStyle = '#cfcfcf'; g.fillRect(320, 0, 128, 128); for (i = 0; i < 128; i += 8) { g.fillStyle = '#fff'; g.fillRect(320, i, 128, 3); g.fillStyle = '#777'; g.fillRect(320, i + 5, 128, 2); }
    g.fillStyle = '#d8d8d8'; g.fillRect(448, 0, 128, 128); for (i = 0; i < 128; i += 8) for (x = 0; x < 128; x += 8) { g.fillStyle = '#fff'; g.fillRect(448 + x, i, 4, 4); g.fillStyle = '#888'; g.fillRect(448 + x + 4, i + 4, 4, 4); }
    g.fillStyle = '#fff'; g.fillRect(576, 0, 40, 40);
    g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillStyle = '#f2c93a'; g.fillRect(638, 0, 204, 80); g.fillStyle = '#15130f'; g.font = 'bold 62px Arial, sans-serif'; g.fillText('TAXI', 740, 43);
    /* Tasmanian plates from 1976: blue on white, two letters and four figures, HOLIDAY ISLE underneath */
    for (i = 0; i < MA_PLATES; i++) {
      x = (i & 3) * 128; y = 128 + (i >> 2) * 48;
      g.fillStyle = '#eceee8'; g.fillRect(x, y, 128, 48); g.strokeStyle = '#20408c'; g.lineWidth = 2; g.strokeRect(x + 3, y + 3, 118, 40);
      g.fillStyle = '#1c3a86'; g.font = 'bold 27px "Arial Narrow", Arial, sans-serif';
      g.fillText('ABCDEFGHJK'[(r1(i) * 10) | 0] + 'ABCDEFGHJKLMNPRSTUVWX'[(r1(i + 50) * 21) | 0] + ' ' + (1000 + ((r1(i + 99) * 8999) | 0)), x + 62, y + 19, 110);
      g.font = 'bold 8px Arial, sans-serif'; g.fillText('TAS \u2013 HOLIDAY ISLE', x + 62, y + 36);
    }
    ['SANDY BAY', 'GLENORCHY', 'MT NELSON', 'BELLERIVE', 'NEW TOWN', 'LENAH VALLEY', 'SPRINGFIELD', 'HOWRAH'].forEach(function (n, k) {
      g.fillStyle = '#12110f'; g.fillRect(512, 128 + k * 48, 256, 48); g.fillStyle = '#f6e7b0'; g.font = 'bold 32px "Arial Narrow", Arial, sans-serif'; g.fillText(n, 637, 152 + k * 48, 240);
    });
    /* chrome names, on nothing */
    g.fillStyle = '#ffffff'; MA_NAMES.forEach(function (n, k) { g.font = 'italic bold 25px Arial, sans-serif'; g.fillText(n, (k % 4) * 128 + 64, 512 + (k >> 2) * 32 + 17, 122); });
    function sign(x0, y0, w, h, bg, fg, a, b) { g.fillStyle = bg; g.fillRect(x0 - 2, y0 - 2, w + 4, h + 4); g.fillStyle = fg; g.font = 'bold ' + (h * 0.42 | 0) + 'px Georgia, serif'; g.fillText(a, x0 + w / 2, y0 + h * 0.38, w * 0.9); g.font = (h * 0.17 | 0) + 'px Arial, sans-serif'; g.fillText(b, x0 + w / 2, y0 + h * 0.76, w * 0.85); }
    sign(770, 128, 250, 90, '#f0e3bb', '#8c2c1b', 'Swan & Sons', 'FURNITURE  \u2022  LIVERPOOL ST'); sign(770, 222, 250, 90, '#24506b', '#f4ead0', 'Evening Paper', 'ALL THE NEWS THERE IS');
    sign(512, 512, 508, 250, '#e7e1d0', '#254a35', 'Derwent Bread', 'BAKED WHILE YOU SLEEP'); sign(512, 768, 508, 250, '#e6e3da', '#a2321f', 'Huon Carriers', 'HOBART \u2022 HUONVILLE \u2022 GEEVESTON');
  }
  /* which part of the sheet a point looks at; the plate and the bus's destination move on by the car's own number (uSeed) */
  var CAR_PIC_GLSL = 'vPic = aPic; if (aPic.x > -0.5) { if (aPic.x < 0.125 && aPic.y < 0.876 && aPic.y > 0.8) { float pn = mod(floor(uSeed), 32.0); vPic += vec2(mod(pn, 4.0) * 0.125, -floor(pn / 4.0) * 0.046875); } else if (aPic.x > 0.495 && aPic.x < 0.75 && aPic.y < 0.876 && aPic.y > 0.82) vPic.y -= mod(floor(uSeed), 8.0) * 0.046875; }';
  /* x-wise limits of a convex outline at a */
  function polyAt(pts, a) {
    var lo = 1e9, hi = -1e9;
    for (var i = 0, n = pts.length; i < n; i++) {
      var p = pts[i], q = pts[(i + 1) % n];
      if (a < Math.min(p[0], q[0]) || a > Math.max(p[0], q[0])) continue;
      var d = q[0] - p[0], y = Math.abs(d) < 1e-9 ? p[1] : p[1] + (q[1] - p[1]) * (a - p[0]) / d, y2 = Math.abs(d) < 1e-9 ? q[1] : y;
      lo = Math.min(lo, y, y2); hi = Math.max(hi, y, y2);
    }
    return [lo, hi];
  }
  /* an outline with its corners rounded: r is one radius or one for each corner */
  function roundPoly(pts, r, seg) {
    var out = [], n = pts.length;
    for (var i = 0; i < n; i++) {
      var p = pts[i], a = pts[(i + n - 1) % n], b = pts[(i + 1) % n], ri = Array.isArray(r) ? r[i % r.length] : r;
      var ax = a[0] - p[0], ay = a[1] - p[1], bx = b[0] - p[0], by = b[1] - p[1], la = Math.hypot(ax, ay), lb = Math.hypot(bx, by), ca = (ax * bx + ay * by) / (la * lb), half = Math.acos(clamp(ca, -1, 1)) / 2, t = ri / Math.tan(half);
      if (!ri || t < 1e-4) { out.push(p); continue; }
      t = Math.min(t, la * 0.49, lb * 0.49);
      var s = [p[0] + ax / la * t, p[1] + ay / la * t], e = [p[0] + bx / lb * t, p[1] + by / lb * t];
      for (var k = 0; k <= seg; k++) { var u = k / seg, v = 1 - u; out.push([v * v * s[0] + 2 * u * v * p[0] + u * u * e[0], v * v * s[1] + 2 * u * v * p[1] + u * u * e[1]]); }
    }
    return out;
  }
  function boxPoly(a0, a1, b0, b1, r, seg) { return roundPoly([[a0, b0], [a1, b0], [a1, b1], [a0, b1]], r || 0, seg || 3); }
  function oval(a, b, ra, rb, n) { var o = []; for (var i = 0; i < n; i++) { var t = i / n * Math.PI * 2; o.push([a + Math.cos(t) * ra, b + Math.sin(t) * rb]); } return o; }

  function buildTrafficModel(T, coarse) {
    var P = [], NN = [], Cc = [], Pt = [], RM = [], GL = [], UV = [], GP = [], GN = [], MIR = true, hl = T.L / 2;
    function m(c, pm, ro, me, gl) { return { c: typeof c === 'string' ? C(c) : c, pm: pm, ro: ro, me: me, gl: gl || 0 }; }
    var ONE = new THREE.Color(1, 1, 1);
    var K = {
      paint: m(ONE, 1, 0.3, 0.1), white: m('#ece6d6', 0, 0.32, 0.05), inner: m(T.trimC || '#4a3a2c', 0, 0.8, 0), under: m('#121212', 0, 0.95, 0), well: m('#0a0a0a', 0, 1, 0), gap: m('#0b0a09', 0, 0.9, 0),
      chrome: m('#dfe3e6', 0, 0.1, 1), alloy: m('#b4b8ba', 0, 0.32, 0.85), rub: m('#171717', 0, 0.72, 0), black: m('#101010', 0, 0.42, 0), matt: m('#0d0d0d', 0, 0.85, 0), glass: { glass: true }, far: m('#10171b', 0, 0.06, 0.25),
      tyre: m('#151515', 0, 0.9, 0), steel: m('#a5a9aa', 0, 0.4, 0.55), rimP: m('#d9d6cc', 0, 0.4, 0.2), head: m('#ffffff', 0, 0.07, 0, 1), tail: m('#b5120d', 0, 0.16, 0, 2), amber: m('#e07a10', 0, 0.16, 0, 3),
      amberD: m('#d9760f', 0, 0.16, 0), rev: m('#e6e6e2', 0, 0.14, 0), plate: m('#ffffff', 0, 0.55, 0), vinyl: m('#191715', 0, 0.78, 0), tray: m('#26241f', 0, 0.85, 0), sign: m('#ffffff', 0, 0.45, 0, 3), name: m('#dfe3e6', 0, 0.15, 1), wood: m('#6a4426', 0, 0.6, 0), box: m('#e6e3da', 0, 0.55, 0.05), ad: m('#ffffff', 0, 0.5, 0),
      stripe: m(T.stripe || '#1a1715', 0, 0.35, 0), skin: m('#b98462', 0, 0.7, 0), cream: m('#e8dcb4', 0, 0.35, 0.05)
    };
    function kk(k) { return typeof k === 'string' ? K[k] : k; }
    function put(p, n, k, u, sg) {
      var l = Math.hypot(n[0], n[1], n[2]) || 1;
      if (k.glass) { GP.push(p[0], p[1], p[2] * sg); GN.push(n[0] / l, n[1] / l, n[2] / l * sg); return; }
      P.push(p[0], p[1], p[2] * sg); NN.push(n[0] / l, n[1] / l, n[2] / l * sg); Cc.push(k.c.r, k.c.g, k.c.b); Pt.push(k.pm); RM.push(k.ro, k.me); GL.push(k.gl);
      if (u) UV.push(u[0], u[1]); else UV.push(-1, -1);
    }
    function tri(a, b, c, na, nb, nc, k, ua, ub, uc) {
      var x = b[0] - a[0], y = b[1] - a[1], z = b[2] - a[2], u = c[0] - a[0], v = c[1] - a[1], w = c[2] - a[2], gx = y * w - z * v, gy = z * u - x * w, gz = x * v - y * u;
      if (gx * gx + gy * gy + gz * gz < 1e-14) return;
      if (k.glass && coarse) k = K.far;
      if (gx * (na[0] + nb[0] + nc[0]) + gy * (na[1] + nb[1] + nc[1]) + gz * (na[2] + nb[2] + nc[2]) < 0) { var t = b; b = c; c = t; t = nb; nb = nc; nc = t; t = ub; ub = uc; uc = t; }
      put(a, na, k, ua, 1); put(b, nb, k, ub, 1); put(c, nc, k, uc, 1);
      if (MIR) { put(a, na, k, ua, -1); put(c, nc, k, uc, -1); put(b, nb, k, ub, -1); }
    }
    function quad(a, b, c, d, na, nb, nc, nd, k, u) { tri(a, b, c, na, nb, nc, k, u && u[0], u && u[1], u && u[2]); tri(a, c, d, na, nc, nd, k, u && u[0], u && u[2], u && u[3]); }
    function sub(a, b) { return [a[0] - b[0], a[1] - b[1], a[2] - b[2]]; }
    function cross(a, b) { return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]; }
    function dot(a, b) { return a[0] * b[0] + a[1] * b[1] + a[2] * b[2]; }
    function unit(a) { var l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; }
    /* a three.js shape as it stands; rect = where its picture is on the sheet */
    function add(g, k, mtx, rect) {
      g = g.index ? g.toNonIndexed() : g; if (mtx) g.applyMatrix4(mtx); k = kk(k);
      var p = g.attributes.position.array, n = g.attributes.normal.array, u = g.attributes.uv && g.attributes.uv.array;
      for (var i = 0; i < p.length / 3; i += 3) {
        var q = [0, 1, 2].map(function (j) { var t = i + j; return [[p[t * 3], p[t * 3 + 1], p[t * 3 + 2]], [n[t * 3], n[t * 3 + 1], n[t * 3 + 2]], rect ? [rect[0] + u[t * 2] * (rect[2] - rect[0]), rect[1] + u[t * 2 + 1] * (rect[3] - rect[1])] : null]; });
        tri(q[0][0], q[1][0], q[2][0], q[0][1], q[1][1], q[2][1], k, q[0][2], q[1][2], q[2][2]);
      }
    }
    function at(x, y, z) { return new THREE.Matrix4().makeTranslation(x, y, z); }
    function box(k, x, y, z, sx, sy, sz, rz) { var g = new THREE.BoxGeometry(sx, sy, sz); if (rz) g.rotateZ(rz); add(g, k, at(x, y, z)); }
    function one(f) { var w = MIR; MIR = false; f(); MIR = w; }

    /* ---------- surfaces: f(a, b) is a point, o the way out ---------- */
    function nrm(S, a, b) {
      var e = 0.003, n = cross(sub(S.f(a + e, b), S.f(a - e, b)), sub(S.f(a, b + e), S.f(a, b - e)));
      n = unit(n); return dot(n, typeof S.o === 'function' ? S.o(a, b) : S.o) < 0 ? [-n[0], -n[1], -n[2]] : n;
    }
    function off(S, a, b, h) { var p = S.f(a, b); if (!h) return p; var n = nrm(S, a, b); return [p[0] + n[0] * h, p[1] + n[1] * h, p[2] + n[2] * h]; }
    function uvOf(r, a, b, B) { return r && [r[0] + (a - B[0]) / (B[1] - B[0]) * (r[2] - r[0]), r[1] + (b - B[2]) / (B[3] - B[2]) * (r[3] - r[1])]; }
    function bounds(pts) { var B = [1e9, -1e9, 1e9, -1e9]; pts.forEach(function (p) { B[0] = Math.min(B[0], p[0]); B[1] = Math.max(B[1], p[0]); B[2] = Math.min(B[2], p[1]); B[3] = Math.max(B[3], p[1]); }); return B; }
    function cell(S, a0, a1, l0, l1, h0, h1, k, h, r, B) {
      if (h0 - l0 < 2e-4 && h1 - l1 < 2e-4) return;
      var pa = off(S, a0, l0, h), pb = off(S, a1, l1, h), pc = off(S, a1, h1, h), pd = off(S, a0, h0, h);
      quad(pa, pb, pc, pd, nrm(S, a0, l0), nrm(S, a1, l1), nrm(S, a1, h1), nrm(S, a0, h0), k, r && [uvOf(r, a0, l0, B), uvOf(r, a1, l1, B), uvOf(r, a1, h1, B), uvOf(r, a0, h0, B)]);
    }
    /* a skin between lo(a) and hi(a), with holes cut in it. A hole may have a floor set back by d, a material of its own and a picture */
    function panel(S, sta, lo, hi, k, lev, holes) {
      holes = holes || []; k = kk(k);
      var A = sta.slice(), a00 = Math.min.apply(null, sta), a11 = Math.max.apply(null, sta);
      holes.forEach(function (H) { H.B = bounds(H.pts); H.pts.forEach(function (p) { if (p[0] > a00 && p[0] < a11) A.push(p[0]); }); });
      A.sort(function (x, y) { return x - y; }); A = A.filter(function (v, i) { return !i || v - A[i - 1] > 2e-4; });
      for (var i = 0; i < A.length - 1; i++) {
        var a0 = A[i], a1 = A[i + 1], e = Math.min(1e-5, (a1 - a0) / 4), am = (a0 + a1) / 2;
        var c0 = lo(a0 + e), c1 = lo(a1 - e), t0 = hi(a0 + e), t1 = hi(a1 - e), cuts = [];
        holes.forEach(function (H) { if (am > H.B[0] && am < H.B[1]) { var p = polyAt(H.pts, a0 + e), q = polyAt(H.pts, a1 - e); if (p[0] > p[1] || q[0] > q[1]) return; cuts.push([clamp(p[0], c0, t0), clamp(q[0], c1, t1), clamp(p[1], c0, t0), clamp(q[1], c1, t1), H]); } });
        cuts.sort(function (x, y) { return x[0] + x[1] - y[0] - y[1]; });
        var base = function (b0, b1, d0, d1) {
          if (lev) for (var j = 0; j < lev.length; j++) { var v = lev[j], y0 = clamp(typeof v === 'function' ? v(a0) : v, b0, d0), y1 = clamp(typeof v === 'function' ? v(a1) : v, b1, d1); cell(S, a0, a1, b0, b1, y0, y1, k, 0); b0 = y0; b1 = y1; }
          cell(S, a0, a1, b0, b1, d0, d1, k, 0);
        };
        cuts.forEach(function (q) { base(c0, c1, q[0], q[1]); if (q[4].K) cell(S, a0, a1, q[0], q[1], q[2], q[3], kk(q[4].K), -(q[4].d || 0), q[4].uv, q[4].B); c0 = q[2]; c1 = q[3]; });
        base(c0, c1, t0, t1);
      }
      holes.forEach(function (H) { if (H.d && !(coarse && H.d < 0.03)) skirt(S, H.pts, 0, -H.d, kk(H.wall || 'matt'), -1, H.open); });
    }
    /* the walls of a hole (way -1) or the edges of a raised pad (way 1) */
    function skirt(S, pts, h0, h1, k, way, open) {
      var c = [0, 0]; pts.forEach(function (p) { c[0] += p[0] / pts.length; c[1] += p[1] / pts.length; }); var ctr = S.f(c[0], c[1]);
      for (var i = 0; i < pts.length; i++) {
        var p = pts[i], q = pts[(i + 1) % pts.length]; if (open && p[0] < 1e-4 && q[0] < 1e-4) continue;
        var a = off(S, p[0], p[1], h0), b = off(S, q[0], q[1], h0), d = off(S, q[0], q[1], h1), e = off(S, p[0], p[1], h1), n = unit(cross(sub(b, a), sub(e, a))), mid = [(a[0] + b[0]) / 2 - ctr[0], (a[1] + b[1]) / 2 - ctr[1], (a[2] + b[2]) / 2 - ctr[2]];
        if (dot(n, mid) * way < 0) n = [-n[0], -n[1], -n[2]];
        quad(a, b, d, e, n, n, n, n, k);
      }
    }
    /* something laid on a skin: a lamp glass, a badge, a rubber pad */
    function pad(S, pts, k, h, uv, rim, rimW) {
      k = kk(k); var B = bounds(pts), A = pts.map(function (p) { return p[0]; }); if (B[1] - B[0] > 0.2) for (var v = B[0] + 0.1; v < B[1] - 0.05; v += 0.1) A.push(v);
      A.sort(function (x, y) { return x - y; }); A = A.filter(function (v, i) { return !i || v - A[i - 1] > 2e-4; });
      for (var i = 0; i < A.length - 1; i++) { var p = polyAt(pts, A[i] + 1e-6), q = polyAt(pts, A[i + 1] - 1e-6), m0 = (p[0] + p[1]) / 2, m1 = (q[0] + q[1]) / 2; cell(S, A[i], A[i + 1], p[0], q[0], m0, m1, k, h, uv, B); cell(S, A[i], A[i + 1], m0, m1, p[1], q[1], k, h, uv, B); }
      if (h > 0.003) skirt(S, pts, h, 0, k, 1);
      if (rim && !coarse) strip(S, pts, true, 0, rimW || 0.012, h + 0.003, rim);
    }
    function densify(pts, closed) { var o = [], n = pts.length; for (var i = 0; i < (closed ? n : n - 1); i++) { var a = pts[i], b = pts[(i + 1) % n], m = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 0.15)); for (var k = 0; k < m; k++) o.push([a[0] + (b[0] - a[0]) * k / m, a[1] + (b[1] - a[1]) * k / m]); } if (!closed) o.push(pts[n - 1]); return o; }
    /* a strip along a line on a skin, from w0 to w1 to its left, standing h proud and rounded over */
    function strip(S, pts, closed, w0, w1, h, k) {
      k = kk(k); pts = densify(pts, closed); var n = pts.length, q = [], i;
      if (closed) { var ar = 0; for (i = 0; i < n; i++) { var a = pts[i], b = pts[(i + 1) % n]; ar += a[0] * b[1] - b[0] * a[1]; } if (ar > 0) { pts = pts.slice().reverse(); } }
      for (i = 0; i < n; i++) {
        var p = pts[i], u = closed ? pts[(i + n - 1) % n] : pts[Math.max(0, i - 1)], v = closed ? pts[(i + 1) % n] : pts[Math.min(n - 1, i + 1)];
        var l1 = Math.hypot(p[0] - u[0], p[1] - u[1]) || 1, l2 = Math.hypot(v[0] - p[0], v[1] - p[1]) || 1, tx = (p[0] - u[0]) / l1 + (v[0] - p[0]) / l2, ty = (p[1] - u[1]) / l1 + (v[1] - p[1]) / l2, l = Math.hypot(tx, ty) || 1; tx /= l; ty /= l;
        var lx = -ty, ly = tx, A = [p[0] + lx * w0, p[1] + ly * w0], B = [p[0] + lx * w1, p[1] + ly * w1], M = [(A[0] + B[0]) / 2, (A[1] + B[1]) / 2], N = nrm(S, M[0], M[1]), pa = off(S, A[0], A[1], h * 0.4), pb = off(S, B[0], B[1], h * 0.4), pm = off(S, M[0], M[1], h), sd = unit(sub(pb, pa)), t = h > 0.002 ? 0.8 : 0;
        q.push([pa, pm, pb, [N[0] - sd[0] * t, N[1] - sd[1] * t, N[2] - sd[2] * t], N, [N[0] + sd[0] * t, N[1] + sd[1] * t, N[2] + sd[2] * t]]);
      }
      for (i = 0; i < (closed ? n : n - 1); i++) {
        var e = q[i], f = q[(i + 1) % n];
        if (h <= 0.002) quad(e[0], f[0], f[2], e[2], e[4], f[4], f[4], e[4], k);
        else { quad(e[0], f[0], f[1], e[1], e[3], f[3], f[4], e[4], k); quad(e[1], f[1], f[2], e[2], e[4], f[4], f[5], e[5], k); }
      }
    }
    function line(S, pts, w, k, h) { if (!coarse) strip(S, subdivide(pts), false, -w / 2, w / 2, h || 0.0018, k || 'gap'); }
    /* a section [out, up] drawn along a path of [d, z, y] seen from above: bumpers, gutters */
    function sweep(path, sec, k, caps) {
      k = kk(k); var n = path.length, R = [], i, j, SN = [];
      for (j = 0; j < sec.length; j++) { var a = sec[Math.max(0, j - 1)], b = sec[Math.min(sec.length - 1, j + 1)], dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy) || 1; SN.push([dy / l, -dx / l]); }
      for (i = 0; i < n; i++) {
        var p = path[i], u = path[Math.max(0, i - 1)], v = path[Math.min(n - 1, i + 1)], tx = -(v[0] - u[0]), tz = v[1] - u[1]; if (i === 0 && p[1] < 1e-6) { tx = 0; tz = 1; }
        l = Math.hypot(tx, tz) || 1; var ox = tz / l, oz = -tx / l; if (ox * (hl - p[0]) + oz * p[1] < 0) { ox = -ox; oz = -oz; }
        R.push([p, ox, oz]);
      }
      function pt(r, s) { return [hl - r[0][0] + r[1] * s[0], r[0][2] + s[1], r[0][1] + r[2] * s[0]]; }
      function nn(r, s) { return [r[1] * s[0], s[1], r[2] * s[0]]; }
      var flip = 0; for (j = 0; j < sec.length - 1; j++) flip += (sec[j + 1][1] - sec[j][1]) * (sec[j][0] + sec[j + 1][0]);
      if (flip < 0) SN = SN.map(function (s) { return [-s[0], -s[1]]; });
      for (i = 0; i < n - 1; i++) for (j = 0; j < sec.length - 1; j++) quad(pt(R[i], sec[j]), pt(R[i + 1], sec[j]), pt(R[i + 1], sec[j + 1]), pt(R[i], sec[j + 1]), nn(R[i], SN[j]), nn(R[i + 1], SN[j]), nn(R[i + 1], SN[j + 1]), nn(R[i], SN[j + 1]), k);
      if (caps) { var e = R[n - 1], en = sub(pt(e, sec[0]), pt(R[n - 2], sec[0])); for (j = 1; j < sec.length - 1; j++) tri(pt(e, sec[0]), pt(e, sec[j]), pt(e, sec[j + 1]), en, en, en, k); }
    }

    /* ---------- the numbers that shape this body ---------- */
    var bw = T.bw || T.W / 2, d0 = T.d0 === undefined ? 0.07 : T.d0, d1 = T.L - (T.dr === undefined ? 0.07 : T.dr), ax = [T.fa, T.fa + T.wb], tr = T.tr;
    var sh = mCurve(T.sh), sl = mCurve(T.sill || [[d0, 0.42], [d0 + 0.3, 0.32], [T.fa + 0.45, 0.23], [T.fa + T.wb - 0.45, 0.23], [d1 - 0.5, 0.3], [d1, 0.38]]), pl = mCurve((T.plan || [[d0, 0.955], [T.fa, 0.995], [T.L * 0.5, 1], [T.fa + T.wb, 0.99], [d1, 0.94]]).map(function (p) { return [p[0], p[1] * bw]; }));
    var fo = mCurve(T.nose || [[0.3, 0.06], [0.5, 0], [0.75, 0.01]]), ro = mCurve(T.tail || [[0.3, 0.08], [0.5, 0], [0.9, 0.03]]), bn = T.bowN === undefined ? 0.05 : T.bowN, bt = T.bowT === undefined ? 0.04 : T.bowT, rN = T.rN || 0.1, rT = T.rT || 0.09;
    var sec = mCurve(T.sec || [[0, -0.07], [0.12, -0.028], [0.3, -0.006], [0.5, 0], [0.78, -0.008], [0.92, -0.02], [1, -0.05]]), LV = T.lv || [0.05, 0.12, 0.3, 0.5, 0.65, 0.8, 0.9, 0.96], cr = typeof T.crown === 'object' ? mCurve(T.crown) : function () { return T.crown === undefined ? 0.045 : T.crown; };
    if (coarse) LV = T.lvF || [0.12, 0.5, 0.86];
    function X(d) { return hl - d; }
    function pos(D, y, z) { var f = 1 - clamp((D - d0) / 0.34, 0, 1), r = 1 - clamp((d1 - D) / 0.34, 0, 1), q = z / bw; return [hl - (D + (fo(y) + bn * q * q) * f * f - (ro(y) + bt * q * q) * r * r), y, z]; }
    function corner(e, r) { return e >= r ? 0 : r - Math.sqrt(Math.max(0, r * r - (r - e) * (r - e))); }
    function sideZ(D, y) { var s = sl(D), t = clamp((y - s) / (sh(D) - s), 0, 1); return pl(D) + sec(t) - corner(Math.max(0, D - d0), rN) - corner(Math.max(0, d1 - D), rT); }
    var SIDE = { f: function (D, y) { return pos(D, y, sideZ(D, y)); }, o: [0, 0.05, 1] };
    var DECK = { f: function (D, z) { var ze = sideZ(D, sh(D)), q = Math.abs(z / ze), y = sh(D) + cr(D) * (1 - Math.pow(Math.min(q, 1), 2.6)) + (T.hood ? T.hood(D, q, z) : 0); return pos(D, y, z); }, o: [0, 1, 0] };
    function face(D) { var yr = T.H * 0.4, zr = sideZ(D, yr); return { f: function (a, y) { return pos(D, y, a * sideZ(D, Math.min(y, sh(D))) / zr); }, o: [D < hl ? 1 : -1, 0, 0], w: zr, top: function (a) { return sh(D) + cr(D) * (1 - Math.pow(Math.min(1, a / zr), 2.6)); } }; }
    var FRONT = face(d0), REAR = face(d1);

    /* ---------- the side, with the wheel arches ---------- */
    var arches = (T.axles ? ax.concat(T.axles) : ax).slice(0, T.nArch === undefined ? 9 : T.nArch).map(function (a, i) { var q = (T.arch && (T.arch[i] || T.arch[1])) || {}; return { c: a + (q.dx || 0), r: q.r || tr + 0.07, y: q.y || tr * 2 + 0.055, n: q.n || 2, hub: q.hub || tr }; });
    function archY(D) { var y = -1; arches.forEach(function (A) { var t = Math.abs(D - A.c) / A.r; if (t < 1) y = Math.max(y, A.hub + (A.y - A.hub) * Math.pow(1 - Math.pow(t, A.n), 1 / A.n)); }); return y; }
    function bottom(D) { return Math.max(sl(D), archY(D)); }
    function stations(a, b, s) { var o = [], n = Math.max(1, Math.round((b - a) / s)); for (var i = 0; i <= n; i++) o.push(a + (b - a) * i / n); return o; }
    var xs = stations(d0, d1, coarse ? 0.45 : 0.13), nA = coarse ? 7 : 18, nC = coarse ? 2 : 5;
    arches.forEach(function (A) { for (var i = 0; i <= nA; i++) xs.push(A.c - A.r * Math.cos(i / nA * Math.PI)); });
    for (var ci = 0; ci <= nC; ci++) { var cv = 1 - Math.cos(ci / nC * Math.PI / 2); xs.push(d0 + rN * cv, d1 - rT * cv); }
    if (T.sta) xs = xs.concat(T.sta);
    xs = xs.filter(function (v) { return v >= d0 && v <= d1; });
    var lev = LV.map(function (t) { return function (D) { return sl(D) + (sh(D) - sl(D)) * t; }; });
    var two = T.two;      /* a second colour above this height */
    if (two) { panel(SIDE, xs, bottom, function (D) { return Math.max(bottom(D), Math.min(two(D), sh(D))); }, 'paint', lev, T.sideHoles); panel(SIDE, xs, function (D) { return Math.max(bottom(D), two(D)); }, sh, T.twoK || 'white', lev); }
    else panel(SIDE, xs, bottom, sh, 'paint', lev, T.sideHoles);
    arches.forEach(function (A) {
      var pts = []; for (var i = 0; i <= nA; i++) { var D = A.c - A.r * 0.9995 * Math.cos(i / nA * Math.PI); pts.push([D, Math.max(archY(D), sl(D))]); }
      if (!coarse) {
        strip(SIDE, pts, false, -0.002, 0.02, T.lip || 0.007, T.lipK || 'paint');
      }
      /* the well behind it: a roof that follows the opening, and an inner wall */
      for (i = 0; i < nA; i++) { var a = SIDE.f(pts[i][0], pts[i][1]), b = SIDE.f(pts[i + 1][0], pts[i + 1][1]), n = [0, -1, 0], zi = a[2] - (T.well || 0.42), w = [0, 0, 1], lo = Math.max(tr * 0.75, sl(pts[i][0]), sl(pts[i + 1][0])); quad(a, b, [b[0], b[1], zi], [a[0], a[1], zi], n, n, n, n, K.well); if (A.well !== false) quad([a[0], a[1], zi], [b[0], b[1], zi], [b[0], lo, zi], [a[0], lo, zi], w, w, w, w, K.well); }
    });
    /* underneath */
    var ub = xs.slice().sort(function (a, b) { return a - b; }), UND = { f: function (D, z) { return [X(clamp(D, d0 + 0.07, d1 - 0.07)), sl(D) + 0.02, z]; }, o: [0, -1, 0] };
    panel(UND, stations(d0, d1, 0.5), function () { return 0; }, function (D) { return sideZ(D, sl(D)) - (archY(D) > 0 ? 0.3 : 0.01); }, 'under');

    /* ---------- bonnet, boot and the ledge under the windows ---------- */
    var G = T.gh, Ab = G.A[0], At = G.A[G.A.length - 1], Cb = G.C[0], Ct = G.C[G.C.length - 1];
    var aY = mCurve(G.A), cY = mCurve(G.C.map(function (p) { return [p[0], p[1]]; })), aD = mCurve(G.A.map(function (p) { return [p[1], p[0]]; })), cD = mCurve(G.C.map(function (p) { return [p[1], p[0]]; }));
    var rl = mCurve(G.rail), led = G.ledge === undefined ? 0.045 : G.ledge, rm = (At[0] + Ct[0]) / 2, zr0 = G.zr, rc = G.rc === undefined ? 0.05 : G.rc;
    var zm = sideZ(rm, sh(rm)) - led, tum = (zm - zr0) / (rl(rm) - sh(rm)), bulge = G.bulge === undefined ? 0.012 : G.bulge;
    function gz(D, y) { var s = sh(D), h = Math.max(0.1, rl(clamp(D, At[0], Ct[0])) - s), t = (y - s) / h; return (G.zb ? G.zb(D) : Math.min(sideZ(clamp(D, d0 + rN, d1 - rT), sh(D)), zm + led + 0.02) - led) - (y - s) * tum + bulge * 4 * t * (1 - t); }
    function ztop(D) { return sideZ(D, sh(D)); }
    var hoodEnd = Math.max(d0 + 0.02, Ab[0] - 0.01), lz = [0.16, 0.4, 0.62, 0.8, 0.92].map(function (q) { return function (D) { return ztop(D) * q; }; }), lzF = [function (D) { return ztop(D) * 0.6; }];
    var zero = function () { return 0; };
    if (coarse) lz = lzF;
    if (Ab[0] - d0 > 0.05) panel(DECK, xs.filter(function (v) { return v < hoodEnd; }).concat([hoodEnd]), zero, ztop, T.hoodK || 'paint', lz, T.deckHoles);
    if (T.tray) {
      var t0 = T.tray[0], t1 = T.tray[1], tw = T.tray[2] || 0.07, tf = T.tray[3] || 0.55, n1 = [0, 0, -1], up = [0, 1, 0];
      panel(DECK, xs.filter(function (v) { return v > Cb[0] - 0.03; }).concat([Cb[0] - 0.03]), function (D) { return D > t1 ? 0 : ztop(D) - tw; }, ztop, 'paint');
      for (var ti = 0; ti < 6; ti++) { var e0 = t0 + (t1 - t0) * ti / 6, e1 = t0 + (t1 - t0) * (ti + 1) / 6, za = ztop(e0) - tw, zb = ztop(e1) - tw; quad([X(e0), sh(e0) + 0.01, za], [X(e1), sh(e1) + 0.01, zb], [X(e1), tf, zb - 0.02], [X(e0), tf, za - 0.02], n1, n1, n1, n1, K.paint); quad([X(e0), tf, 0], [X(e1), tf, 0], [X(e1), tf, zb], [X(e0), tf, za], up, up, up, up, K.tray); }
      box('paint', X(t1 + 0.02), (sh(t1) + tf) / 2, 0, 0.02, sh(t1) - tf, ztop(t1) * 2 - 0.16); box('paint', X(t0 - 0.02), (sh(t0) + tf) / 2, 0, 0.02, sh(t0) - tf + 0.03, ztop(t0) * 2 - 0.16);
      if (!coarse) for (ti = -3; ti <= 3; ti++) one(function () { box('tray', X((t0 + t1) / 2), tf + 0.008, ti * 0.17, t1 - t0, 0.014, 0.05); });
      if (T.cover && !coarse) { box('vinyl', X((t0 + t1) / 2), sh(t0) + 0.022, 0, t1 - t0 + 0.05, 0.02, ztop(t0) * 2 - 0.08); }
      else if (T.cover) box('vinyl', X((t0 + t1) / 2), sh(t0) + 0.022, 0, t1 - t0 + 0.05, 0.02, ztop(t0) * 2 - 0.08);
    } else if (d1 - Cb[0] > 0.05) panel(DECK, xs.filter(function (v) { return v > Cb[0]; }).concat([Cb[0]]), zero, ztop, T.bootK || 'paint', lz);
    panel(DECK, xs.filter(function (v) { return v > hoodEnd && v < Cb[0]; }).concat([hoodEnd, Cb[0]]), function (D) { return Math.max(0, Math.min(ztop(D) - 0.001, gz(D, sh(D)) - 0.02)); }, ztop, 'paint');

    /* ---------- the glasshouse ---------- */
    var GSIDE = { f: function (D, y) { return [X(D), y, gz(D, y)]; }, o: [0, 0.05, 1] };
    function gTop(D) { var y = rl(D); if (D < At[0]) y = Math.min(y, aY(D)); if (D > Ct[0]) y = Math.min(y, cY(D)); return Math.max(y, sh(D) - 0.02); }
    var gs = stations(Ab[0], Cb[0], coarse ? 0.6 : 0.14).concat(G.A.map(function (p) { return p[0]; }), G.C.map(function (p) { return p[0]; }));
    if (!coarse) gs = gs.concat(stations(Ab[0], At[0], 0.07), stations(Ct[0], Cb[0], 0.07));
    var wins = (T.win || []).map(function (w) { return roundPoly(w.p || w, w.r === undefined ? 0.03 : w.r, coarse ? 1 : 3); }), frameK = T.frame || 'chrome';
    panel(GSIDE, gs, function (D) { return sh(D) - 0.02; }, gTop, G.K || (T.vinyl ? 'paint' : 'paint'), coarse ? null : [function (D) { return sh(D) + (gTop(D) - sh(D)) * 0.5; }], wins.map(function (p) { return { pts: p, K: 'glass', d: coarse ? 0 : 0.012, wall: 'rub' }; }));
    if (!coarse) wins.forEach(function (p) { strip(GSIDE, p, true, 0, T.frameW || 0.014, 0.005, frameK); });
    /* windscreen and rear window: from the base line to the roof edge, bowed in plan */
    function screen(line, dir, bow0, bow1, yb0, yb1) {
      var y0 = line[0], y1 = line[1], inv = line[2], len = Math.hypot(y1 - y0, inv(y1) - inv(y0)), zw = (gz(inv(y0), y0) + gz(inv(y1), y1)) / 2;
      return { len: len, w: zw, o: [dir, 0.35, 0], f: function (a, b) { var t = b / len, s = a / zw, ye = y0 + (y1 - y0) * t, D = inv(clamp(ye, Math.min(y0, y1), Math.max(y0, y1))), ze = gz(D, ye), k = 1 - s * s; return [X(D) + dir * k * (bow0 + (bow1 - bow0) * t), ye + k * (yb0 + (yb1 - yb0) * t), s * ze]; } };
    }
    function glassIn(S, mg, topM, botM, r) { return boxPoly2(S, mg, botM, topM, r); }
    function boxPoly2(S, mg, b0, t0, r) { return roundPoly([[0, b0], [S.w - mg, b0], [S.w - mg, S.len - t0], [0, S.len - t0]], [0, r, r, 0], coarse ? 1 : 4); }
    var bowB = G.bow === undefined ? 0.13 : G.bow, bowH = G.bowH === undefined ? 0.06 : G.bowH, cowl = cr(Ab[0]);
    var WS = screen([Ab[1], At[1], aD], 1, bowB, bowH, cowl * 0.9, rc), ws = boxPoly2(WS, G.pA || 0.05, 0.02, 0.035, 0.07);
    var wa = stations(0, WS.w, coarse ? WS.w / 2 : WS.w / 7);
    panel(WS, wa, zero, function () { return WS.len; }, G.wsK || 'paint', coarse ? null : [WS.len * 0.33, WS.len * 0.66], [{ pts: ws, K: 'glass', d: coarse ? 0 : 0.008, wall: 'rub', open: true }]);
    if (!coarse) { var wo = ws.filter(function (p, i) { return true; }), wl = [[0, 0.02]].concat(wo.slice(1, -1), [[0, WS.len - 0.035]]); strip(WS, wl, false, -0.012, 0.006, 0.006, 'rub'); strip(WS, wl, false, -0.024, -0.01, 0.006, frameK); }
    var r0b = G.bowR === undefined ? 0.1 : G.bowR, r1b = G.bowRH === undefined ? 0.05 : G.bowRH;
    var RS = screen([Cb[1], Ct[1], cD], -1, r0b, r1b, (T.tray ? 0 : cr(Cb[0])) * 0.9, rc), rs = boxPoly2(RS, G.pC || 0.07, G.rb || 0.03, G.rtm || 0.05, G.rr || 0.07);
    var ra = stations(0, RS.w, coarse ? RS.w / 2 : RS.w / 7);
    panel(RS, ra, zero, function () { return RS.len; }, T.gateK || 'paint', coarse ? null : [RS.len * 0.33, RS.len * 0.66], G.noRear ? [] : [{ pts: rs, K: 'glass', d: coarse ? 0 : 0.008, wall: 'rub', open: true }]);
    if (!coarse && !G.noRear) { var rlz = [[0, rs[0][1]]].concat(rs.slice(1, -1), [[0, rs[rs.length - 1][1]]]); strip(RS, rlz, false, -0.012, 0.006, 0.006, 'rub'); strip(RS, rlz, false, -0.024, -0.01, 0.006, frameK); }
    /* roof */
    var rLen = Ct[0] - At[0], ROOF = { o: [0, 1, 0], f: function (a, b) { var u = a / rLen, D = At[0] + a, s = b / zr0, k = 1 - s * s, y = D <= At[0] ? At[1] : D >= Ct[0] ? Ct[1] : rl(D), ze = gz(clamp(D, At[0], Ct[0]), y); return [X(D) + k * (bowH * (1 - u) - r1b * u), y + rc * (1 - Math.pow(Math.min(1, Math.abs(s)), 2.5)), s * ze]; } };
    var ry = coarse ? [zr0 * 0.6] : [0.25, 0.5, 0.7, 0.85, 0.94].map(function (q) { return zr0 * q; });
    panel(ROOF, stations(0, rLen, coarse ? rLen / 2 : 0.18), zero, function () { return zr0; }, T.vinyl ? 'vinyl' : T.roofK || 'paint', ry, T.roofHoles);
    if (!coarse && T.gutter !== false) {
      /* the gutter: down the windscreen pillar, along the roof and down the rear pillar */
      var gp = G.A.slice(1).map(function (p) { return p; }), rp = [[Ab[0] + 0.03, aY(Ab[0] + 0.03)]].concat(G.A.length > 2 ? G.A.slice(1, -1) : [], stations(At[0], Ct[0], 0.18).map(function (D) { return [D, rl(D)]; }));
      if (T.gutterC) rp = rp.concat(G.C.slice().reverse().slice(1, -1), [[Cb[0] - 0.03, cY(Cb[0] - 0.03)]]);
      strip(GSIDE, rp, false, -0.02, -0.002, 0.012, T.gutter || frameK);
    }

    /* ---------- the two ends ---------- */
    function rectP(q, r) { return q.length > 4 || r !== undefined ? boxPoly(q[0], q[1], q[2], q[3], q[4] || r || 0, coarse ? 1 : 3) : boxPoly(q[0], q[1], q[2], q[3], 0); }
    function endFace(S, E, D, dir) {
      var holes = [], fa = stations(0, S.w, coarse ? S.w / 2 : S.w / 8), after = [];
      (E.holes || []).forEach(function (h) {
        var z0 = h.at[0], z1 = h.at[1], y0 = h.at[2], y1 = h.at[3], r = h.r || 0, pts = h.pts || (z0 <= 0 ? roundPoly([[0, y0], [z1, y0], [z1, y1], [0, y1]], [0, r, r, 0], coarse ? 1 : 3) : boxPoly(z0, z1, y0, y1, r, coarse ? 1 : 3));
        holes.push({ pts: pts, K: h.K || 'matt', d: h.d === undefined ? 0.05 : h.d, wall: h.wall || h.K || 'matt', open: z0 <= 0, uv: h.uv && MA[h.uv] });
        if (coarse) return;
        if (h.rim) strip(S, z0 <= 0 ? [[0, y0]].concat(pts.slice(1, -1), [[0, y1]]) : pts, z0 > 0, h.rimIn || -0.002, h.rimW || 0.014, h.rimH || 0.006, h.rim);
        (h.bars || []).forEach(function (b) {      /* [way, how many, thickness, material, how far back] */
          var n = b[1], w = b[2], i, v, q, d = b[4] === undefined ? 0.012 : b[4], T2 = { o: S.o, f: function (a, y) { var p = S.f(a, y); return [p[0] - dir * d, p[1], p[2]]; } };
          for (i = 1; i <= n; i++) {
            if (b[0] === 'h') { v = y0 + (y1 - y0) * i / (n + 1); strip(T2, stations(z0, z1 - 0.004, 0.16).map(function (a) { return [a, v]; }), false, -w / 2, w / 2, 0.006, b[3]); }
            else { v = z0 + (z1 - z0) * (i - 0.5) / n; q = polyAt(pts, v); strip(T2, [[v, q[0]], [v, q[1]]], false, -w / 2, w / 2, 0.006, b[3]); }
          }
        });
      });
      var hi = T.noTop ? sh(D) : null;
      panel(S, fa, function () { return sl(D); }, S.top, E.K || 'paint', coarse ? null : T.fl || [0.5, 0.62, 0.74], holes);
      (E.lamps || []).forEach(function (l) {
        var z = l[0], y = l[1], r = l[2], b = l[6] === undefined ? S.f(z, y) : [X(l[6]), y, z], dp = l[3] === undefined ? 0.02 : l[3], ro1 = l[4] || 'chrome';
        var xb = b[0] + dir * (0.006 - dp);
        function ring(pr, k, seg) { var g = new THREE.LatheGeometry(pr.map(function (p) { return new THREE.Vector2(p[0], p[1]); }), seg); g.rotateZ(-Math.PI / 2 * dir); add(g, k, at(xb, y, b[2])); }
        if (coarse) { var g0 = new THREE.CircleGeometry(r, 8); g0.rotateY(Math.PI / 2 * dir); add(g0, l[5] || 'head', at(xb + dir * 0.02, y, b[2]), MA.round); return; }
        ring([[r + 0.02, -0.012], [r + 0.022, 0.004], [r + 0.014, 0.014], [r + 0.002, 0.008], [r, -0.002]], ro1, 24);
        var g = new THREE.SphereGeometry(r * 1.9, 18, 4, 0, Math.PI * 2, 0, Math.asin(1 / 1.9)), p = g.attributes.position.array, u = g.attributes.uv.array;
        for (var i = 0; i < p.length / 3; i++) { u[i * 2] = 0.5 + p[i * 3 + 2] / r / 2 * dir; u[i * 2 + 1] = 0.5 + p[i * 3] / r / 2; }
        g.translate(0, -r * 1.9 * Math.cos(Math.asin(1 / 1.9)), 0); g.rotateZ(-Math.PI / 2 * dir); add(g, l[5] || 'head', at(xb, y, b[2]), MA.round);
      });
      (E.pads || []).forEach(function (p) { pad(S, p.pts ? roundPoly(p.pts, p.r || 0, coarse ? 1 : 3) : boxPoly(p.at[0], p.at[1], p.at[2], p.at[3], p.r === undefined ? 0.008 : p.r, coarse ? 1 : 3), p.K, p.h === undefined ? 0.012 : p.h, p.uv && MA[p.uv], p.rim, p.rimW); });
      if (!coarse) (E.lines || []).forEach(function (l) { line(S, l, 0.007); });
      if (!coarse) (E.strips || []).forEach(function (l) { strip(S, l[0], false, -l[1] / 2, l[1] / 2, l[3] || 0.006, l[2] || 'chrome'); });
      if (E.bump) bumper(E.bump, D, dir);
      if (E.plate) { var q = E.plate, bf = E.bump && Math.abs(E.bump.y - q[0]) < 0.14, px = bf ? X(D < hl ? (E.bump.in || 0) + 0.02 : T.L - (E.bump.in || 0) - 0.02) + dir * 0.034 : S.f(0, q[0])[0] + dir * (q[1] || 0.01); one(function () { var g1 = new THREE.PlaneGeometry(0.372, 0.134); g1.rotateY(Math.PI / 2 * dir); if (q[2]) g1.rotateZ(q[2]); add(g1, 'plate', at(px, q[0], 0), MA.plate); }); }
      if (E.name && !coarse) { var nm = E.name; one(function () { var g2 = new THREE.PlaneGeometry(nm[3] || 0.26, (nm[3] || 0.26) / 4); g2.rotateY(Math.PI / 2 * dir); var b2 = S.f(Math.abs(nm[1]), nm[2]); add(g2, 'name', at(b2[0] + dir * 0.006, nm[2], nm[1]), MA['n' + nm[0]]); }); }
    }
    /* bumper: { y, h, out, wrap, K, sec: 'blade' | 'bar' | 'tube', over: [z...], rub } */
    function bumper(B, D, dir) {
      var f = D < hl, k = B.K || 'chrome', h = (B.h || 0.13) / 2, ow = B.w || (sideZ(f ? D + 0.35 : D - 0.35, B.y) + 0.015), r = B.r || 0.13, bow = B.bow === undefined ? (f ? bn : bt) : B.bow, e = f ? (B.in || 0) + 0.02 : T.L - (B.in || 0) - 0.02, path = [], i, s = f ? 1 : -1, wr = B.wrap === undefined ? 0.45 : B.wrap;
      var nz = coarse ? 2 : 5; for (i = 0; i <= nz; i++) { var z = (ow - r) * i / nz; path.push([e + s * bow * (z / ow) * (z / ow), z, B.y]); }
      var e2 = e + s * bow * (ow - r) * (ow - r) / ow / ow; for (i = 1; i <= (coarse ? 2 : 5); i++) { var a = i / (coarse ? 2 : 5) * Math.PI / 2; path.push([e2 + s * r * (1 - Math.cos(a)), ow - r + r * Math.sin(a), B.y]); }
      if (wr > r) path.push([e2 + s * wr, ow - 0.005, B.y]);
      var S2 = { blade: [[-0.05, -h], [-0.012, -h + 0.004], [0.006, -h * 0.5], [0.018, 0], [0.006, h * 0.5], [-0.012, h - 0.004], [-0.05, h]], bar: [[-0.06, -h], [0.006, -h], [0.016, -h + 0.012], [0.016, h - 0.012], [0.006, h], [-0.06, h]],
        vee: [[-0.05, -h], [-0.004, -h + 0.003], [0.004, -0.014], [0.02, 0.006], [0.01, h * 0.55], [-0.006, h - 0.004], [-0.05, h]], tube: [0, 1, 2, 3, 4, 5, 6, 7, 8].map(function (q) { var t = q / 8 * Math.PI * 2; return [Math.cos(t) * h, Math.sin(t) * h]; }) }[B.sec || 'blade'];
      sweep(path, coarse ? [[-0.05, -h], [0.01, -h], [0.01, h], [-0.05, h]] : S2, k, true);
      if (coarse) return;
      if (B.rub) sweep(path, [[0.012, B.rub[0] - B.rub[1]], [0.026, B.rub[0] - B.rub[1] * 0.6], [0.026, B.rub[0] + B.rub[1] * 0.6], [0.012, B.rub[0] + B.rub[1]]], B.rub[2] || 'rub', true);
      (B.over || []).forEach(function (z) {
        var x = X(e + s * bow * z * z / ow / ow) + dir * 0.02, g = new THREE.CapsuleGeometry(0.026, h * 2 - 0.01, 3, 8); g.scale(0.8, 1, 1); add(g, B.overK || 'chrome', at(x, B.y, z)); box('rub', x + dir * 0.022, B.y, z, 0.01, h * 1.7, 0.022);
      });
      (B.ind || []).forEach(function (q) { var g = new THREE.BoxGeometry(0.02, q[3], q[1] - q[0]); add(g, q[4] || 'amber', at(X(e + s * bow * q[0] * q[0] / ow / ow) + dir * 0.012, B.y + q[2], (q[0] + q[1]) / 2), MA.ribs); });
    }
    endFace(FRONT, T.front, d0, 1); endFace(REAR, T.rear, d1, -1);

    /* ---------- things laid on the sides ---------- */
    (T.pads || []).forEach(function (p) { pad(SIDE, p.pts ? roundPoly(p.pts, p.r || 0, coarse ? 1 : 3) : boxPoly(p.at[0], p.at[1], p.at[2], p.at[3], p.r === undefined ? 0.008 : p.r, coarse ? 1 : 3), p.K, p.h || 0.008, p.uv && MA[p.uv], p.rim, p.rimW); });
    if (!coarse) {
      (T.doors || []).forEach(function (l) { line(SIDE, subdivide(l), 0.008); });
      (T.glines || []).forEach(function (l) { line(GSIDE, subdivide(l), 0.007); });
      (T.trim || []).forEach(function (t) {      /* [from, to, height or a function, width, material, how proud] */
        var hy = typeof t[2] === 'function' ? t[2] : function () { return t[2]; }, run = [];
        stations(t[0], t[1], 0.06).concat(arches.reduce(function (o, A) { return o.concat([A.c - A.r - 0.03, A.c + A.r + 0.03].filter(function (v) { return v > t[0] && v < t[1]; })); }, [])).sort(function (a, b) { return a - b; }).forEach(function (D) {
          if (archY(D) + 0.03 > hy(D) && archY(D) > 0) { if (run.length > 1) strip(SIDE, run, false, -t[3] / 2, t[3] / 2, t[5] || 0.007, t[4] || 'chrome'); run = []; } else run.push([D, hy(D)]);
        }); if (run.length > 1) strip(SIDE, run, false, -t[3] / 2, t[3] / 2, t[5] || 0.007, t[4] || 'chrome');
      });
      (T.handles || []).forEach(function (h) {
        var p = off(SIDE, h[0], h[1], 0.02); box(T.handleK || 'chrome', p[0], p[1], p[2], 0.14, 0.02, 0.012); pad(SIDE, boxPoly(h[0] - 0.085, h[0] + 0.085, h[1] - 0.022, h[1] + 0.022, 0.02, 3), 'gap', 0.002);
        [-0.065, 0.065].forEach(function (q) { var r = off(SIDE, h[0] + q, h[1], 0.01); box(T.handleK || 'chrome', r[0], r[1], r[2], 0.022, 0.026, 0.02); });
      });
      /* bonnet and boot shut lines */
      if (T.bonnet !== false && Ab[0] - d0 > 0.4) { var bi = T.bonnet || 0.07; line(DECK, stations(d0 + 0.03, hoodEnd - 0.1, 0.1).map(function (D) { return [D, ztop(D) - bi]; }), 0.007); line(DECK, stations(0, ztop(hoodEnd) - bi, 0.12).map(function (z) { var q = z / ztop(hoodEnd); return [hoodEnd - 0.1 - bowB * 0.9 * (1 - q * q), z]; }), 0.008); }
      if (T.boot !== false && !T.tray && d1 - Cb[0] > 0.3) { var bo = T.boot || 0.1; line(DECK, stations(Cb[0] + 0.1, d1 - 0.005, 0.08).map(function (D) { return [D, ztop(D) - bo]; }), 0.007); line(DECK, stations(0, ztop(Cb[0]) - bo, 0.12).map(function (z) { return [Cb[0] + 0.1 + r0b * (1 - z * z) * 0.9, z]; }), 0.007); }
      /* wipers, aerial, mirror on the driver's side */
      [[-0.48, 0.16], [0.02, 0.5]].forEach(function (w) { one(function () { var S2 = WS, n = [0, 1, 2, 3].map(function (i) { var z = w[0] + (w[1] - w[0]) * i / 3, p = off(S2, Math.abs(z), 0.03 + 0.05 * i / 3, 0.022); return [p[0], p[1], z]; }); for (var i = 0; i < 3; i++) { var a = n[i], b = n[i + 1], u = [0.3, 1, 0]; quad(a, b, [b[0] - 0.008, b[1] + 0.012, b[2]], [a[0] - 0.008, a[1] + 0.012, a[2]], u, u, u, u, K.black); } }); });
      if (T.aerial !== false) one(function () { var p = DECK.f(Math.max(d0 + 0.2, Ab[0] - 0.25), ztop(Ab[0]) - 0.1), g = new THREE.CylinderGeometry(0.0018, 0.003, 0.85, 4); g.rotateZ(0.12); add(g, 'chrome', at(p[0] - 0.05, p[1] + 0.42, -p[2])); });
      var mk = T.mirK || 'chrome', mf = T.mirror || [Ab[0] + 0.28, sh(Ab[0] + 0.28) + 0.04], mirrorAt = function () {
        var z = T.mirZ || sideZ(mf[0], sh(mf[0])), x = X(mf[0]); var g = new THREE.SphereGeometry(0.06, 12, 8); g.scale(0.5, 0.78, 1.15); add(g, mk, at(x, mf[1] + 0.06, z + 0.07)); box(mk, x - 0.005, mf[1] + 0.015, z + 0.015, 0.03, 0.06, 0.025);
        var h = new THREE.CircleGeometry(0.055, 12); h.scale(1.15, 0.76, 1); h.rotateY(-Math.PI / 2); add(h, 'far', at(x - 0.033, mf[1] + 0.06, z + 0.07));
      };
      if (T.mir2) mirrorAt(); else one(mirrorAt);
      (T.names || []).forEach(function (n) { [1, -1].forEach(function (sg) { one(function () { var p = off(SIDE, n[1], n[2], 0.004), g = new THREE.PlaneGeometry(n[3], n[3] / 4); if (sg < 0) g.rotateY(Math.PI); add(g, n[4] || 'name', at(p[0], p[1], p[2] * sg), MA['n' + n[0]]); }); }); });
      if (T.exh !== false) { var ex = new THREE.CylinderGeometry(0.022, 0.022, 0.24, 8); ex.rotateZ(Math.PI / 2); one(function () { add(ex, 'steel', at(X(T.L - 0.1), sl(d1 - 0.2) - 0.03, -0.42)); }); }
      cabin();
    }
    function subdivide(l) { var o = [l[0]]; for (var i = 1; i < l.length; i++) { var a = l[i - 1], b = l[i], n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 0.07)); for (var k = 1; k <= n; k++) o.push([a[0] + (b[0] - a[0]) * k / n, a[1] + (b[1] - a[1]) * k / n]); } return o; }
    function roofAt(D) { return rl(clamp(D, At[0], Ct[0])) + rc * 0.8; }
    /* ---------- seats, dash and wheel ---------- */
    function cabin() {
      var I = T.cab || {}, belt = sh(Ab[0] + 0.5), fl = sl(rm) + 0.1, sx = I.seat || Ab[0] + 0.85, iw = zm - 0.05, hip = fl + (I.hip || 0.3), zs = I.z || 0.36;
      function seat(x, z, w, h) {
        var g = new THREE.CapsuleGeometry(0.075, 0.38, 3, 8); g.rotateZ(Math.PI / 2); g.scale(1, 1, w / 0.15); add(g, 'inner', at(X(x - 0.02), hip - 0.05, z));
        g = new THREE.CapsuleGeometry(0.07, h - 0.1, 3, 8); g.scale(1, 1, w / 0.14); g.rotateZ(0.26); add(g, 'inner', at(X(x + 0.3), hip + h / 2, z));
        if (I.rest !== false && w < 0.7) { g = new THREE.CapsuleGeometry(0.045, 0.07, 3, 8); g.scale(1, 1, 2.6); g.rotateZ(0.2); add(g, 'inner', at(X(x + 0.39), Math.min(hip + h + 0.06, roofAt(x + 0.39) - 0.15), z)); }
      }
      seat(sx, zs, 0.5, 0.55);
      (I.rows || []).forEach(function (x) { one(function () { seat(x, 0, iw * 2 - 0.16, 0.5); }); });
      box('inner', X(Ab[0] + 0.2), belt - 0.04, 0, 0.36, 0.14, iw * 2); box('black', X(Ab[0] + 0.14), belt + 0.035, 0, 0.3, 0.02, iw * 2);
      one(function () {
        var g = new THREE.TorusGeometry(0.19, 0.012, 6, 22); g.rotateY(Math.PI / 2); g.rotateZ(-0.4); add(g, 'black', at(X(Ab[0] + 0.5), belt + 0.0, zs)); g = new THREE.CylinderGeometry(0.02, 0.02, 0.3, 6); g.rotateZ(Math.PI / 2 - 0.4); add(g, 'black', at(X(Ab[0] + 0.38), belt - 0.06, zs)); box('black', X(Ab[0] + 0.5), belt, zs, 0.02, 0.03, 0.34);
        var mg = WS.f(0, WS.len - 0.1); box('black', mg[0] - 0.06, mg[1] - 0.01, 0, 0.015, 0.05, 0.22);
      });
      box('inner', X((Ab[0] + Cb[0]) / 2), fl, 0, Math.max(0.3, Cb[0] - Ab[0] - 0.3), 0.02, iw * 2);
      var i0 = Ab[0] + 0.05, i1 = Cb[0] - 0.05, n = [0, 0, -1]; for (var i = 0; i < 6; i++) { var a = i0 + (i1 - i0) * i / 6, b = i0 + (i1 - i0) * (i + 1) / 6, za = Math.min(iw, gz(a, sh(a)) - 0.04), zb = Math.min(iw, gz(b, sh(b)) - 0.04); quad([X(a), sh(a) - 0.01, za], [X(b), sh(b) - 0.01, zb], [X(b), fl, zb], [X(a), fl, za], n, n, n, n, K.inner); }
      if (I.shelf) box('inner', X((I.shelf + Cb[0]) / 2), sh(Cb[0]) - 0.02, 0, Cb[0] - I.shelf, 0.02, iw * 1.9);
    }

    /* ---------- wheels ---------- */
    (function () {
      var tw = (T.tyreW || 0.185) / 2, rim = T.rim || tr * 0.56, W = T.wheel || 'cap', sg = coarse ? 10 : 26, parts = [];
      function lathe(pr, k, seg) { var g = new THREE.LatheGeometry(pr.map(function (p) { return new THREE.Vector2(Math.max(0, p[0]), p[1]); }), seg || sg); g.rotateX(Math.PI / 2); parts.push([g, k]); }
      function around(n, r, mk, k) { for (var i = 0; i < n; i++) { var g = mk(i); g.translate(0, r, 0); g.rotateZ(i / n * Math.PI * 2); parts.push([g, k]); } }
      if (coarse) { lathe([[rim, tw], [tr - 0.02, tw], [tr, tw * 0.7], [tr, -tw * 0.7]], 'tyre'); lathe([[0, tw * 0.7], [rim, tw * 0.9]], W === 'rally' ? 'steel' : 'chrome'); }
      else {
        lathe([[rim - 0.01, tw * 0.9], [rim + 0.012, tw * 0.98], [rim + (tr - rim) * 0.5, tw * 1.04], [tr - 0.022, tw * 0.95], [tr - 0.006, tw * 0.8], [tr, tw * 0.66], [tr, 0], [tr, -tw * 0.66], [tr - 0.006, -tw * 0.8], [tr - 0.03, -tw]], 'tyre');
        if (T.white) lathe([[rim + 0.022, tw * 1.06], [rim + 0.042, tw * 1.065]], 'white');
        var rk = T.rimK || 'steel';
        lathe([[rim, tw * 0.98], [rim - 0.006, tw * 1.03], [rim - 0.016, tw * 0.94], [rim - 0.03, tw * 0.55]], W === 'truck' ? rk : W === 'cover' || W === 'rally' ? 'chrome' : rk);
        if (W === 'cap') {           /* a pressed steel wheel with a row of slots and a small bright cap */
          lathe([[rim - 0.03, tw * 0.55], [rim * 0.74, tw * 0.62], [rim * 0.62, tw * 0.78], [rim * 0.5, tw * 0.7]], rk);
          around(12, rim * 0.8, function () { var g = new THREE.CircleGeometry(0.011, 8); g.scale(1.5, 1, 1); g.translate(0, 0, tw * 0.64); return g; }, 'matt');
          lathe([[rim * 0.56, tw * 0.72], [rim * 0.54, tw * 0.95], [rim * 0.4, tw * 1.12], [rim * 0.16, tw * 1.17], [0, tw * 1.19]], 'chrome');
        } else if (W === 'cover') {  /* a full-width chrome trim with fins */
          lathe([[rim - 0.012, tw * 0.96], [rim * 0.84, tw * 1.08], [rim * 0.74, tw * 0.84], [rim * 0.48, tw * 0.86], [rim * 0.42, tw * 1.08], [rim * 0.2, tw * 1.16], [0, tw * 1.18]], 'chrome');
          around(24, rim * 0.61, function () { var g = new THREE.BoxGeometry(0.006, rim * 0.24, 0.012); g.translate(0, 0, tw * 0.9); return g; }, 'alloy'); around(24, rim * 0.61, function (i) { var g = new THREE.PlaneGeometry(0.009, rim * 0.22); g.rotateZ(0); g.translate(0.0115, 0, tw * 0.865); return g; }, 'matt');
        } else if (W === 'rally') {  /* five pressed spokes, silver, with black windows */
          lathe([[rim - 0.03, tw * 0.5], [rim * 0.72, tw * 0.82], [rim * 0.4, tw * 0.9], [rim * 0.3, tw * 0.9]], 'alloy');
          around(5, rim * 0.66, function () { var g = new THREE.CircleGeometry(0.03, 12); g.scale(1.15, 0.9, 1); g.translate(0, 0, tw * 0.9); return g; }, 'matt'); around(5, rim * 0.34, function () { var g = new THREE.CylinderGeometry(0.009, 0.009, 0.02, 6); g.rotateX(Math.PI / 2); g.translate(0, 0, tw * 0.95); return g; }, 'chrome');
          lathe([[rim * 0.24, tw * 0.9], [rim * 0.22, tw * 1.1], [0, tw * 1.14]], 'black');
        } else if (W === 'plain') {  /* small car: a slotted disc and a flat cap */
          lathe([[rim - 0.03, tw * 0.5], [rim * 0.78, tw * 0.6], [rim * 0.66, tw * 0.66]], rk); around(10, rim * 0.79, function () { var g = new THREE.PlaneGeometry(0.03, 0.013); g.translate(0, 0, tw * 0.63); return g; }, 'matt');
          lathe([[rim * 0.68, tw * 0.62], [rim * 0.66, tw * 0.9], [rim * 0.5, tw * 1.0], [0, tw * 1.03]], 'chrome');
        } else {                     /* truck and bus: a deep disc with hand holes and a hub */
          lathe([[rim - 0.03, tw * 0.4], [rim * 0.8, tw * 0.1], [rim * 0.55, tw * 0.1], [rim * 0.5, tw * 0.35], [rim * 0.34, tw * 0.4]], rk); around(8, rim * 0.7, function () { var g = new THREE.CircleGeometry(0.035, 10); g.translate(0, 0, tw * 0.13); return g; }, 'matt'); around(10, rim * 0.43, function () { var g = new THREE.CylinderGeometry(0.014, 0.014, 0.03, 6); g.rotateX(Math.PI / 2); g.translate(0, 0, tw * 0.42); return g; }, 'steel'); lathe([[rim * 0.34, tw * 0.4], [rim * 0.32, tw * 0.85], [0, tw * 0.9]], rk);
        }
      }
      (T.axles ? ax.concat(T.axles) : ax).forEach(function (a, i) {
        var zc = (T.track ? T.track[Math.min(i, 1)] / 2 : bw - tw - 0.055); parts.forEach(function (q) { add(q[0].clone(), q[1], at(X(a), tr, zc)); });
      });
    })();
T.seat = [X((T.cab && T.cab.seat || Ab[0] + 0.85) + 0.14), Math.min(sl(rm) + 0.14 + (T.cab && T.cab.hip || 0.3), roofAt((T.cab && T.cab.seat || Ab[0] + 0.85)) - 0.88), T.cab && T.cab.z || 0.36];

    /* ---------- what only this one has ---------- */
    if (T.extra) T.extra({ box: box, add: add, pad: pad, strip: strip, line: line, panel: panel, sweep: sweep, one: one, at: at, X: X, K: K, SIDE: SIDE, GSIDE: GSIDE, ROOF: ROOF, FRONT: FRONT, REAR: REAR, DECK: DECK, WS: WS, sh: sh, sideZ: sideZ, off: off, coarse: coarse, quad: quad, nrm: nrm, stations: stations });
    var L0 = T.front.glow || (T.front.lamps && T.front.lamps[0]) || [bw - 0.2, 0.65], R0 = T.rear.glow || [bw - 0.2, 0.7];
    T.lamps3 = { fx: X(d0) + 0.03, rx: X(d1) - 0.03, y: L0[1], ty: R0[1], w: L0[0], w2: R0[0] };
    var g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(NN, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(Cc, 3));
    g.setAttribute('aPaint', new THREE.Float32BufferAttribute(Pt, 1)); g.setAttribute('aRM', new THREE.Float32BufferAttribute(RM, 2)); g.setAttribute('glow', new THREE.Float32BufferAttribute(GL, 1)); g.setAttribute('aPic', new THREE.Float32BufferAttribute(UV, 2));
    var gg = new THREE.BufferGeometry();
    gg.setAttribute('position', new THREE.Float32BufferAttribute(GP, 3)); gg.setAttribute('normal', new THREE.Float32BufferAttribute(GN, 3));
    return { body: g, glass: gg };
  }
  /* whoever is driving: seen through glass, so kept plain. Hips at 0, 0, 0, facing +x, hands on the wheel; the shirt takes the instance's colour */
  function buildTrafficDriver() {
    var P = [], N = [], Cl = [], Pt = [], RM = [], skin = C('#b07c5c'), hair = C('#2c1f16'), cloth = new THREE.Color(1, 1, 1);
    function put(g, c, pm, x, y, z) { g = g.index ? g.toNonIndexed() : g; g.translate(x, y, z); var p = g.attributes.position.array, n = g.attributes.normal.array; for (var i = 0; i < p.length; i += 3) { P.push(p[i], p[i + 1], p[i + 2]); N.push(n[i], n[i + 1], n[i + 2]); Cl.push(c.r, c.g, c.b); Pt.push(pm); RM.push(0.85, 0); } }
    var g = new THREE.CapsuleGeometry(0.13, 0.3, 4, 10); g.scale(0.85, 1, 1.45); g.rotateZ(0.2); put(g, cloth, 0.85, -0.07, 0.28, 0);
    put(new THREE.CylinderGeometry(0.05, 0.06, 0.1, 8), skin, 0, -0.1, 0.53, 0);
    g = new THREE.SphereGeometry(0.1, 12, 10); g.scale(1.0, 1.25, 0.82); put(g, skin, 0, -0.08, 0.67, 0);
    g = new THREE.SphereGeometry(0.113, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.52); g.scale(1, 1.2, 0.92); g.rotateZ(0.65); put(g, hair, 0, -0.098, 0.685, 0);
    [1, -1].forEach(function (s) {
      [[[-0.08, 0.43, 0.2], [0.14, 0.24, 0.25], 0.05, cloth, 0.85], [[0.14, 0.24, 0.25], [0.36, 0.36, 0.17], 0.036, skin, 0]].forEach(function (q) {
        var a = new THREE.Vector3(q[0][0], q[0][1], q[0][2] * s), b = new THREE.Vector3(q[1][0], q[1][1], q[1][2] * s), d = b.clone().sub(a), h = new THREE.CapsuleGeometry(q[2], d.length(), 3, 7);
        h.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.clone().normalize())); a.add(b).multiplyScalar(0.5); put(h, q[3], q[4], a.x, a.y, a.z);
      });
    });
    var o = new THREE.BufferGeometry(), n = P.length / 3; function at(k, a, w) { o.setAttribute(k, new THREE.Float32BufferAttribute(a, w)); }
    at('position', P, 3); at('normal', N, 3); at('color', Cl, 3); at('aPaint', Pt, 1); at('aRM', RM, 2); at('glow', new Float32Array(n), 1); at('aPic', new Float32Array(n * 2).fill(-1), 2);
    return o;
  }
