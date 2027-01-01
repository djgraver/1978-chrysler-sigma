  /* ==========================================================
     v12 TRAFFIC MODELS
     Every other vehicle on the road is built here from a page of numbers. The body is lofted from cross-sections
     taken every few centimetres along its length. Each section is a lower body (sill, a slightly bulged flank,
     a rounded shoulder) and a top surface found from three crossing surfaces, the way a real glasshouse is
     drawn: the roof, a raked windscreen and a rear glass, cut by side glass that leans in (tumblehome). Wheel
     arches are real openings, windows come from where those surfaces meet, and lamps, grille, bumpers, mirrors,
     handles, plates and a dim interior are added as parts. Paint takes each car's own colour per instance.
     ========================================================== */
  function mSmin(a, b, k) { var h = Math.max(k - Math.abs(a - b), 0) / k; return Math.min(a, b) - h * h * k * 0.25; }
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
  function buildTrafficModel(T, coarse) {
    var QS = coarse ? 4 : 2.3;
    var P = [], Cc = [], Pt = [], RM = [], GL = [], GP = [];
    var mtx = new THREE.Matrix4(), tmpM = new THREE.Matrix4();
    function tri(a, b, c, col, pm, ro, me, gl) {
      P.push(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2]);
      for (var q = 0; q < 3; q++) { Cc.push(col.r, col.g, col.b); Pt.push(pm); RM.push(ro, me); GL.push(gl || 0); }
    }
    function quad(a, b, c, d, k) {
      if (k.glass) { GP.push(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2], a[0], a[1], a[2], c[0], c[1], c[2], d[0], d[1], d[2]); return; }
      tri(a, b, c, k.c, k.pm, k.ro, k.me, k.gl); tri(a, c, d, k.c, k.pm, k.ro, k.me, k.gl);
    }
    function addGeo(g, k, m) {
      g = g.index ? g.toNonIndexed() : g; if (m) g.applyMatrix4(m);
      var p = g.getAttribute('position').array;
      for (var i = 0; i < p.length; i += 9) {
        if (k.glass) { for (var j = 0; j < 9; j++) GP.push(p[i + j]); continue; }
        tri([p[i], p[i + 1], p[i + 2]], [p[i + 3], p[i + 4], p[i + 5]], [p[i + 6], p[i + 7], p[i + 8]], k.c, k.pm, k.ro, k.me, k.gl);
      }
    }
    function at(x, y, z) { return mtx.makeTranslation(x, y, z); }
    var K = {
      paint: { c: new THREE.Color(1, 1, 1), pm: 1, ro: 0.3, me: 0.12 },
      inner: { c: C('#3a3632'), pm: 0.55, ro: 0.85, me: 0 },
      under: { c: MC.under, pm: 0, ro: 0.95, me: 0 }, well: { c: MC.well, pm: 0, ro: 1, me: 0 },
      chrome: { c: MC.chrome, pm: 0, ro: 0.12, me: 1 }, rub: { c: MC.rub, pm: 0, ro: 0.75, me: 0 }, black: { c: MC.black, pm: 0, ro: 0.5, me: 0 },
      glass: { glass: true }, tyre: { c: MC.tyre, pm: 0, ro: 0.9, me: 0 }, wall: { c: C('#232323'), pm: 0, ro: 0.85, me: 0 },
      steel: { c: MC.steel, pm: 0, ro: 0.45, me: 0.6 }, grille: { c: MC.grille, pm: 0, ro: 0.6, me: 0.2 },
      head: { c: MC.head, pm: 0, ro: 0.08, me: 0, gl: 1 }, tail: { c: MC.tail, pm: 0, ro: 0.2, me: 0, gl: 2 }, tailD: { c: MC.tailD, pm: 0, ro: 0.2, me: 0, gl: 2 },
      amber: { c: MC.amber, pm: 0, ro: 0.2, me: 0, gl: 3 }, rev: { c: MC.rev, pm: 0, ro: 0.15, me: 0 }, plate: { c: T.era >= 80 ? MC.plate : MC.plate, pm: 0, ro: 0.6, me: 0 },
      vinyl: { c: C('#1d1b19'), pm: 0, ro: 0.8, me: 0 }, tray: { c: MC.tray, pm: 0, ro: 0.9, me: 0 }, sign: { c: MC.sign, pm: 0, ro: 0.4, me: 0, gl: 3 }, trimB: { c: C('#2a2a2a'), pm: 0, ro: 0.6, me: 0 }
    };
    var chromeEra = T.era < 78, frameK = chromeEra ? K.chrome : K.black;

    /* ---------- the numbers that shape this body ---------- */
    var L = T.L, W = T.W, hw0 = W / 2, H = T.H, xF = L / 2, xR = -L / 2;
    var tr = T.tr, axF = xF - T.fo, axR = axF - T.wb, sill = T.sill || 0.3;
    var xA = xF - T.xWs, xAt = xA - T.ws, xC = xAt - T.roof, xCb = xC - T.rw;
    var xB = T.xB !== undefined ? xA - T.xB : (xAt + xC) / 2 + 0.06;
    var rN = T.flatNose ? 0.1 : (T.rN || 0.3), rT = T.rT || 0.24;
    /* plan: half width along the car, rounded at the four corners */
    function hwAt(x) {
      var f = clamp((x - (xF - rN)) / rN, 0, 1), r = clamp(((xR + rT) - x) / rT, 0, 1);
      return hw0 * (1 - 0.09 * f * f - 0.07 * r * r) * (T.flatNose ? 1 : 1 - 0.012 * Math.abs(x / L));
    }
    /* bottom line: the sill, sweeping up under the overhangs to the valances */
    function yBot(x) {
      var f = clamp((x - (axF + tr * 0.6)) / Math.max(0.1, xF - axF - tr * 0.6), 0, 1), r = clamp(((axR - tr * 0.6) - x) / Math.max(0.1, axR - tr * 0.6 - xR), 0, 1);
      return sill + 0.1 * f * f + 0.13 * r * r;
    }
    /* shoulder line: nose, scuttle, waist, boot and tail */
    var wagonish = T.tail === 'wagon' || T.tail === 'van' || T.tail === 'hatch';
    var sp = [[xF, T.hoodF], [xF - 0.12, T.hoodF + 0.03], [(xF + xA) / 2, (T.hoodF + T.hoodR) / 2 + 0.035], [xA, T.hoodR], [xA - 0.05, T.belt + (T.hoodR - T.belt) * 0.85], [xB, T.belt], [xCb + 0.02, T.belt + (T.deckH - T.belt) * 0.9]];
    if (wagonish) sp.push([xR + 0.1, T.deckR], [xR, T.deckR - 0.01]);
    else sp.push([xCb - 0.1, T.deckH], [xR + 0.12, T.deckR], [xR, T.deckR - 0.04]);
    if (T.tail === 'ute') sp = [[xF, T.hoodF], [xF - 0.12, T.hoodF + 0.03], [(xF + xA) / 2, (T.hoodF + T.hoodR) / 2 + 0.035], [xA, T.hoodR], [xA - 0.05, T.belt + (T.hoodR - T.belt) * 0.85], [xB, T.belt], [xR + 0.1, T.belt], [xR, T.belt - 0.02]];
    var yS = mCurve(sp);
    var crownA = T.crown !== undefined ? T.crown : 0.045;
    function deck(x, z) { var t = Math.min(1, Math.abs(z) / (hwAt(x) * 0.95)); return yS(x) + crownA * (1 - Math.pow(t, 2.2)); }
    /* glasshouse */
    var zRoof = hw0 * T.roofW, drop = T.drop !== undefined ? T.drop : 0.045;
    var zG0 = hw0 * 0.93 - (T.ledge || 0.05), TUM = (H - drop - T.belt) / Math.max(0.05, zG0 - zRoof);
    function zG(x) { return hwAt(x) * 0.93 - (T.ledge || 0.05); }
    var wsSlope = (H - yS(xA)) / Math.max(0.05, T.ws), rgBase = yS(xCb), rgSlope = (H - rgBase) / Math.max(0.03, T.rw);
    var bowF = T.bowF !== undefined ? T.bowF : 0.12, bowR = T.bowR !== undefined ? T.bowR : 0.1;
    function roofY(x, z) { var m = (xAt + xC) / 2, hl = Math.max(0.3, (xAt - xC) / 2); return H - drop * Math.pow(Math.abs(z) / zRoof, 2.3) - 0.025 * Math.pow((x - m) / hl, 2); }
    function wsY(x, z) { return yS(xA) + (xA - bowF * Math.pow(z / zG0, 2) - x) * wsSlope; }
    function rgY(x, z) { return rgBase + (x - (xCb + bowR * Math.pow(z / zG0, 2))) * rgSlope; }
    var kS = T.kS || 0.06;
    function capParts(x, z) { var r = roofY(x, z), w = wsY(x, z), g = rgY(x, z); return [r, w, g]; }
    function cap(x, z) { var c = capParts(x, z); return mSmin(mSmin(c[0], c[1], kS), c[2], kS); }
    function sidePl(x, z) { return yS(x) + (zG(x) - Math.abs(z)) * TUM; }
    function topY(x, z) { return Math.max(deck(x, z), Math.min(cap(x, z), sidePl(x, z))); }
    function zRail(x) {
      var z0 = 0, z1 = zG(x);
      if (cap(x, z1 * 0.5) <= deck(x, z1 * 0.5) + 0.002) return z1;
      for (var k = 0; k < 30; k++) { var zm = (z0 + z1) / 2; if (cap(x, zm) < sidePl(x, zm)) z0 = zm; else z1 = zm; }
      return (z0 + z1) / 2;
    }
    /* flank: the side bulges a little below the waist and tucks in at the sill */
    var LEV = [0, 0.04, 0.12, 0.26, 0.42, 0.52, 0.555, 0.66, 0.8, 0.92, 0.975, 1];
    var BUL = [0.935, 0.965, 0.988, 0.998, 1.0, 1.0, 1.0, 0.998, 0.992, 0.978, 0.962, 0.945];
    if (coarse) { LEV = [0, 0.12, 0.42, 0.52, 0.555, 0.8, 0.94, 1]; BUL = [0.935, 0.988, 1.0, 1.0, 1.0, 0.992, 0.97, 0.945]; }
    var trimLev = T.trim === 'mid' ? LEV.indexOf(0.52) : T.trim === 'low' ? LEV.indexOf(0.12) : -1;
    function archY(x) {
      var best = -1;
      [axF, axR].forEach(function (ax) { var r = tr + 0.075, dx = x - ax; if (Math.abs(dx) < r) best = Math.max(best, tr + Math.sqrt(r * r - dx * dx)); });
      return best;
    }
    var doorX = [];
    if (!T.bus && !T.van2 && !coarse) {
      doorX.push(xA - 0.06);
      if (T.doors === 4) doorX.push(xB - 0.02, xB + 0.02, xC + (T.tail === 'wagon' ? -0.1 : 0.12));
      else doorX.push(xB + 0.25);
    }
    function ring(x) {
      var hw = hwAt(x), yb = yBot(x), ys = yS(x), ay = archY(x), r = [], i;
      var ub = Math.max(yb, ay > 0 ? ay : yb);
      r.push([0, yb + 0.03]); r.push([hw * 0.93 - 0.22, yb]); r.push([hw * 0.93 - 0.22, ub]); r.push([hw * 0.92, ub]);
      for (i = 0; i < LEV.length; i++) {
        var y = yb + (ys - yb) * LEV[i];
        if (ay > 0 && y < ay) y = ay;
        r.push([hw * BUL[i], y]);
      }
      var zs = hw * BUL[LEV.length - 1], zg = zG(x), zr = zRail(x), y0 = topY(x, zg);
      var gl = Math.max(0, zg - zr), tops;
      if (coarse) tops = [zs - 0.025, zg, zg - gl * 0.15, zg - gl * 0.8, zr, zr * 0.6, zr * 0.25, 0];
      else tops = [zs - 0.025, zg, zg - gl * 0.12, zg - gl * 0.4, zg - gl * 0.8, zr, zr * 0.88, zr * 0.66, zr * 0.4, zr * 0.16, 0];
      for (i = 0; i < tops.length; i++) r.push([tops[i], topY(x, tops[i])]);
      return r;
    }
    var NS = 4 + LEV.length;   /* index of the first top point */
    /* stations: dense where the shape or the colour changes */
    var xs = [], step = 0.06 * QS, i, j;
    for (var xx = xR; xx < xF; xx += step) xs.push(xx);
    xs.push(xF);
    function addDense(a, b, s) { for (var v = a; v <= b; v += s) if (v > xR && v < xF) xs.push(v); }
    [axF, axR].forEach(function (ax) { var r = tr + 0.075; addDense(ax - r - 0.01, ax + r + 0.01, 0.02 * QS); xs.push(ax - r + 0.0005, ax + r - 0.0005); });
    addDense(xA - 0.12, xA + 0.05, 0.015 * QS); addDense(xAt - 0.1, xAt + 0.08, 0.015 * QS); addDense(xC - 0.06, xC + 0.06, 0.02 * QS);
    addDense(xF - rN - 0.02, xF, 0.02 * QS); addDense(xR, xR + rT + 0.02, 0.02 * QS);
    doorX.forEach(function (d) { xs.push(d - 0.007, d + 0.007); });
    var pillars = (T.pillars || []).slice();
    if (T.doors === 4 || T.doors === 2 && T.bPillar) pillars.push(xB);
    pillars.forEach(function (px) { xs.push(px - 0.045, px + 0.045); if (!coarse) addDense(px - 0.06, px + 0.06, 0.02); });
    xs = xs.filter(function (v) { return v >= xR && v <= xF; }).sort(function (a, b) { return a - b; });
    xs = xs.filter(function (v, k) { return k === 0 || v - xs[k - 1] > (coarse ? 0.006 : 0.003); });
    var rings = xs.map(ring), nP = rings[0].length;
    /* ---------- what each face is: paint, glass, frame, trim ---------- */
    var sideWinFrom = T.sideWin ? T.sideWin[0] : xF, sideWinTo = T.sideWin ? T.sideWin[1] : xR;
    function glassMargin(x, y, z) {
      /* positive inside a window by about that many metres, negative outside it */
      var az = Math.abs(z), d = deck(x, az), c = capParts(x, az), cp = cap(x, az), sp = sidePl(x, az);
      if (y < d + 0.01) return -1;
      var m;
      if (sp < cp - 0.004) {
        /* on the side glass: inside the opening between belt and roof rail, between the pillars */
        m = Math.min(y - (yS(x) + 0.04), (cp - y) - 0.05);
        if (x > sideWinFrom || x < sideWinTo) m = Math.min(m, -0.2);
        for (var k = 0; k < pillars.length; k++) m = Math.min(m, Math.abs(x - pillars[k]) - 0.045);
        if (T.tail === 'van' && x < xB - 0.05) m = -1;
        return m;
      }
      var zr = zRail(x);
      if (c[1] <= c[0] && c[1] <= c[2] + 0.001 && x > (xAt + xC) / 2) {
        /* windscreen */
        return Math.min(zr - az - 0.07, (c[0] - y) - 0.035, y - (yS(xA) + 0.03));
      }
      if (c[2] <= c[0] && x < (xAt + xC) / 2) {
        if (T.tail === 'van' || T.tail === 'ute' && T.rw < 0.1 && false) return -1;
        return Math.min(zr - az - 0.07, (c[0] - y) - 0.035, y - (yS(xCb) + 0.035));
      }
      return -1;
    }
    var vinyl = T.vinyl && (T.vinylOn !== false);
    function faceKind(xm, j, a, b, c, d) {
      var cx = (a[0] + b[0] + c[0] + d[0]) / 4, cy = (a[1] + b[1] + c[1] + d[1]) / 4, cz = (a[2] + b[2] + c[2] + d[2]) / 4;
      if (j < 3) return j === 1 ? K.well : K.under;
      if (j < NS - 1) {
        var lv = j - 3;   /* band between level lv-1 and lv */
        if (lv === 0) return K.under;
        if (cy < archY(xm) + 0.01) return K.well;
        if (trimLev >= 0 && lv === trimLev + 1) return T.era >= 78 ? K.trimB : K.chrome;
        for (var q = 0; q < doorX.length; q++) if (Math.abs(xm - doorX[q]) < 0.007 && lv >= 2) return K.black;
        if (T.tail === 'ute' && xm < xB - 0.2 && lv >= LEV.length - 1) return K.paint;
        return K.paint;
      }
      /* top surface */
      var m = glassMargin(cx, cy, cz);
      if (m > 0) return K.glass;
      if (m > -0.022 && cy > yS(cx) + 0.012) return frameK;
      if (T.tail === 'ute' && cx < xC - 0.06 && cx > xR + 0.04 && j >= NS) return K.vinyl;   /* a flat tonneau cover over the tray */
      if (vinyl && cy > H - 0.08 && cx < xAt - 0.02 && cx > xC - 0.1) return K.vinyl;
      return K.paint;
    }
    for (var s = 0; s < xs.length - 1; s++) {
      var R0 = rings[s], R1 = rings[s + 1], x0 = xs[s], x1 = xs[s + 1], xm = (x0 + x1) / 2;
      for (j = 0; j < nP - 1; j++) {
        var a = [x0, R0[j][1], R0[j][0]], b = [x1, R1[j][1], R1[j][0]], c = [x1, R1[j + 1][1], R1[j + 1][0]], d = [x0, R0[j + 1][1], R0[j + 1][0]];
        var k = faceKind(xm, j, a, b, c, d);
        quad(a, b, c, d, k);
        quad([a[0], a[1], -a[2]], [d[0], d[1], -d[2]], [c[0], c[1], -c[2]], [b[0], b[1], -b[2]], k);
      }
    }
    /* nose and tail: close the last sections (outward) */
    [[0, -1], [xs.length - 1, 1]].forEach(function (E) {
      var R = rings[E[0]], x = xs[E[0]];
      for (j = 0; j < nP - 1; j++) {
        var a = [x, R[j][1], -R[j][0]], b = [x, R[j][1], R[j][0]], c = [x, R[j + 1][1], R[j + 1][0]], d = [x, R[j + 1][1], -R[j + 1][0]];
        var k = j < 3 ? K.under : (R[j][1] > yS(x) - 0.01 && R[j + 1][1] > yS(x) + 0.05 && E[1] < 0 && (T.tail === 'wagon' || T.tail === 'hatch')) ? K.glass : K.paint;
        if (E[1] > 0) quad(a, d, c, b, k); else quad(a, b, c, d, k);
      }
    });
    /* wheel wells: a dark tub inside each arch, so nothing is seen through */
    [axF, axR].forEach(function (ax) {
      [1, -1].forEach(function (sd) {
        var g = new THREE.CylinderGeometry(tr + 0.07, tr + 0.07, 0.3, 20, 1, true, 0, Math.PI); g.rotateX(Math.PI / 2); g.rotateZ(Math.PI / 2);
        addGeo(g, K.well, at(ax, tr, sd * (hwAt(ax) * 0.93 - 0.17)));
      });
    });
    /* ---------- wheels ---------- */
    var tw = T.tyreW || (W > 2 ? 0.26 : 0.19);
    function wheel(ax, sd) {
      var prof = [], q;
      var tq = coarse ? 3 : 6; for (q = 0; q <= tq; q++) { var a = -Math.PI / 2 + q * Math.PI / tq; prof.push(new THREE.Vector2(tr - 0.055 + Math.cos(a) * 0.055, Math.sin(a) * tw / 2)); }
      var tyre = new THREE.LatheGeometry(prof.map(function (p) { return new THREE.Vector2(p.x, p.y); }), coarse ? 12 : 18);
      /* lathe spins round y: turn it so the axle runs across the car */
      tyre.rotateX(Math.PI / 2);
      var zc = sd * (hwAt(ax) * 0.93 - tw / 2 - 0.02);
      addGeo(tyre, K.tyre, at(ax, tr, zc));
      var face = new THREE.CircleGeometry(tr - 0.05, coarse ? 12 : 18); if (sd < 0) face.rotateY(Math.PI);
      addGeo(face, K.wall, at(ax, tr, zc + sd * (tw / 2 - 0.004)));
      var hubR = tr * (T.hub || 0.66), styleSteel = T.steelWheels;
      var cap = [[0, 0.03], [hubR * 0.25, 0.028], [hubR * 0.7, 0.018], [hubR * 0.92, 0.008], [hubR, 0]];
      var hub = new THREE.LatheGeometry((coarse ? [cap[0], cap[2], cap[4]] : cap).map(function (p) { return new THREE.Vector2(p[0], p[1]); }), coarse ? 12 : 18);
      hub.rotateX(sd > 0 ? Math.PI / 2 : -Math.PI / 2);
      addGeo(hub, styleSteel ? K.steel : K.chrome, at(ax, tr, zc + sd * (tw / 2 - 0.002)));
      if (styleSteel && !coarse) addGeo(new THREE.CylinderGeometry(hubR * 0.4, hubR * 0.4, 0.012, 14).rotateX(Math.PI / 2), K.chrome, at(ax, tr, zc + sd * (tw / 2 + 0.03)));
    }
    [axF, axR].forEach(function (ax) { wheel(ax, 1); wheel(ax, -1); });
    var axles = T.axles || [];
    axles.forEach(function (ax) { wheel(ax, 1); wheel(ax, -1); });

    /* ---------- nose ---------- */
    var hN = hwAt(xF), yNb = yBot(xF), yNt = yS(xF);
    var bumpY = T.bumpY !== undefined ? T.bumpY : yNb + 0.1, bumpH = T.bumper === 'chrome' ? 0.11 : 0.17, bumpK = T.bumper === 'chrome' ? K.chrome : K.rub;
    function bumper(xEnd, dir, y) {
      /* a bar across the end that wraps round the corners */
      var pts = [], q, r = (dir > 0 ? rN : rT) + 0.05, zw = hwAt(xEnd - dir * 0.3) + 0.02, xo = xEnd + dir * 0.045;
      for (q = 0; q <= 6; q++) { var a = q / 6 * Math.PI / 2; pts.push([xo - dir * r * (1 - Math.cos(a)), -(zw - r + Math.sin(a) * r)]); }
      pts.reverse(); pts.unshift([pts[0][0] - dir * 0.1, pts[0][1]]);
      var full = pts.concat(pts.slice().reverse().map(function (p) { return [p[0], -p[1]]; }));
      var d = 0.075, prev = null;
      for (q = 0; q < full.length - 1; q++) {
        var p0 = full[q], p1 = full[q + 1], tx = p1[0] - p0[0], tz = p1[1] - p0[1], l = Math.hypot(tx, tz) || 1, nx = tz / l * dir, nz = -tx / l * dir;
        var o0 = [p0[0] - nx * d, p0[1] - nz * d], o1 = [p1[0] - nx * d, p1[1] - nz * d];
        var yb = y - bumpH / 2, yt = y + bumpH / 2;
        var A = [p0[0], yb, p0[1]], B = [p1[0], yb, p1[1]], Cq = [p1[0], yt, p1[1]], D = [p0[0], yt, p0[1]];
        if (dir > 0) quad(A, D, Cq, B, bumpK); else quad(A, B, Cq, D, bumpK);
        var At = [o0[0], yt, o0[1]], Bt = [o1[0], yt, o1[1]];
        if (dir > 0) quad(D, At, Bt, Cq, bumpK); else quad(D, Cq, Bt, At, bumpK);
        var Ab = [o0[0], yb, o0[1]], Bb = [o1[0], yb, o1[1]];
        if (dir > 0) quad(A, B, Bb, Ab, bumpK); else quad(A, Ab, Bb, B, bumpK);
      }
      if (T.bumper === 'chrome') {
        /* rubber-faced overriders */
        [1, -1].forEach(function (sg) { addGeo(new THREE.BoxGeometry(0.06, bumpH + 0.04, 0.07), K.rub, at(xo + dir * 0.012, y, sg * zw * 0.45)); });
      }
    }
    var lampK = T.lamps || 'round2', twin = lampK.indexOf('4') > 0, rect = lampK.indexOf('rect') === 0;
    var faceTop = yNt - 0.04, faceBot = bumpY + bumpH / 2 + 0.015, lampY = T.lampY !== undefined ? T.lampY : (faceTop + faceBot) / 2;
    var grW = hN - (T.flatNose ? 0.12 : rN * 0.6) - 0.02;
    /* grille: a dark recess filled with fine bars */
    var gH = Math.max(0.1, faceTop - faceBot - 0.02), gy = (faceTop + faceBot) / 2;
    if (!T.bus && !T.rearEngine) {
      addGeo(new THREE.BoxGeometry(0.03, gH, grW * 2), K.grille, at(xF - 0.005, gy, 0));
      var bars = T.era < 78 ? Math.round(gH / 0.03) : Math.round(gH / 0.045);
      for (var gb = 1; gb < bars; gb++) addGeo(new THREE.BoxGeometry(0.012, 0.007, grW * 2 - 0.02), T.era < 78 ? K.chrome : K.grille, at(xF + 0.012, faceBot + 0.01 + gb * (gH / bars), 0));
      if (T.era < 78) addGeo(new THREE.BoxGeometry(0.016, gH + 0.02, 0.012), K.chrome, at(xF + 0.014, gy, 0));
      /* chrome surround */
      [[gy + gH / 2 + 0.008, 0.012], [gy - gH / 2 - 0.008, 0.012]].forEach(function (b2) { addGeo(new THREE.BoxGeometry(0.014, b2[1], grW * 2 + 0.02), frameK, at(xF + 0.006, b2[0], 0)); });
    }
    /* headlamps */
    var lampsZ = [], lampR = rect ? 0 : (twin ? 0.072 : 0.09);
    var lamp0 = grW - (twin ? 0.09 : 0.11);
    if (T.lampZ) lamp0 = T.lampZ;
    if (twin) lampsZ = [lamp0, lamp0 - 0.18]; else lampsZ = [lamp0];
    var LAMPS = { fx: xF + 0.03, rx: xR - 0.03, y: lampY, ty: 0, w: lamp0, list: lampsZ };
    [1, -1].forEach(function (sd) {
      lampsZ.forEach(function (lz) {
        var cz = sd * lz;
        if (rect) {
          var rw = twin ? 0.17 : 0.24, rh = 0.135;
          var sh = new THREE.Shape(), rr = 0.025, hx = rw / 2, hy = rh / 2;
          sh.moveTo(-hx + rr, -hy); sh.lineTo(hx - rr, -hy); sh.quadraticCurveTo(hx, -hy, hx, -hy + rr); sh.lineTo(hx, hy - rr); sh.quadraticCurveTo(hx, hy, hx - rr, hy);
          sh.lineTo(-hx + rr, hy); sh.quadraticCurveTo(-hx, hy, -hx, hy - rr); sh.lineTo(-hx, -hy + rr); sh.quadraticCurveTo(-hx, -hy, -hx + rr, -hy);
          var rim = new THREE.ShapeGeometry(sh, 4); rim.scale(1.14, 1.2, 1); rim.rotateY(Math.PI / 2);
          addGeo(rim, frameK, at(xF + 0.016, lampY, cz));
          var lens = new THREE.ShapeGeometry(sh, 4); lens.rotateY(Math.PI / 2);
          addGeo(lens, K.head, at(xF + 0.022, lampY, cz));
          addGeo(new THREE.BoxGeometry(0.004, 0.005, rw * 0.9), K.headRim || K.chrome, at(xF + 0.025, lampY, cz));
        } else {
          var bez = new THREE.RingGeometry(lampR - 0.004, lampR + 0.018, 22); bez.rotateY(Math.PI / 2);
          addGeo(bez, K.chrome, at(xF + 0.018, lampY, cz));
          var dome = [[0, 0.016], [lampR * 0.5, 0.013], [lampR * 0.85, 0.007], [lampR, 0]];
          var lg = new THREE.LatheGeometry(dome.map(function (p) { return new THREE.Vector2(p[0], p[1]); }), 22); lg.rotateZ(-Math.PI / 2);
          addGeo(lg, K.head, at(xF + 0.012, lampY, cz));
          var ret = new THREE.RingGeometry(lampR * 0.18, lampR * 0.26, 14); ret.rotateY(Math.PI / 2);
          addGeo(ret, K.chrome, at(xF + 0.03, lampY, cz));
        }
      });
      /* indicators below the lamps, wrapping slightly round the corner */
      var ind = new THREE.BoxGeometry(0.03, 0.05, 0.11);
      addGeo(ind, K.amber, at(xF - 0.002, faceBot - 0.03 + (T.indUp ? 0.12 : 0), sd * (hN - 0.1)));
      addGeo(new THREE.BoxGeometry(0.06, 0.035, 0.01), K.amber, at(xF - rN * 0.5, yBot(xF - rN * 0.5) + 0.32, sd * (hwAt(xF - rN * 0.5) + 0.004)));
    });
    bumper(xF, 1, bumpY);
    /* front plate */
    addGeo(new THREE.BoxGeometry(0.012, 0.11, 0.36), K.plate, at(xF + 0.13, bumpY - 0.005, 0));

    /* ---------- tail ---------- */
    var yTt = yS(xR), yTb = yBot(xR), tBump = T.rBumpY !== undefined ? T.rBumpY : yTb + 0.1;
    var tlTop = (wagonish ? Math.min(yTt - 0.05, tBump + 0.5) : yTt - 0.05), tlH = T.tails === 'vert' ? 0.28 : 0.13, tlY = tlTop - tlH / 2;
    if (T.tails !== 'vert' && wagonish) { tlH = 0.16; tlY = tBump + bumpH / 2 + 0.14; }
    LAMPS.ty = tlY;
    var hT = hwAt(xR);
    [1, -1].forEach(function (sd) {
      if (T.tails === 'vert') {
        var tw2 = 0.15, tz = sd * (hT - tw2 / 2 - 0.035);
        addGeo(new THREE.BoxGeometry(0.02, tlH + 0.02, tw2 + 0.02), frameK, at(xR - 0.002, tlY, tz));
        addGeo(new THREE.BoxGeometry(0.02, tlH * 0.55, tw2), K.tail, at(xR - 0.008, tlY + tlH * 0.2, tz));
        addGeo(new THREE.BoxGeometry(0.02, tlH * 0.22, tw2), K.amber, at(xR - 0.008, tlY - tlH * 0.22, tz));
        addGeo(new THREE.BoxGeometry(0.02, tlH * 0.14, tw2), K.rev, at(xR - 0.008, tlY - tlH * 0.42, tz));
        LAMPS.w2 = Math.abs(tz);
      } else {
        var w2 = Math.min(0.55, hT * 0.62), tz2 = sd * (hT - w2 / 2 - 0.03);
        addGeo(new THREE.BoxGeometry(0.02, tlH + 0.022, w2 + 0.02), frameK, at(xR - 0.002, tlY, tz2));
        addGeo(new THREE.BoxGeometry(0.02, tlH, w2 * 0.56), K.tail, at(xR - 0.008, tlY, sd * (hT - 0.03 - w2 * 0.28)));
        addGeo(new THREE.BoxGeometry(0.02, tlH, w2 * 0.24), K.amber, at(xR - 0.008, tlY, sd * (hT - 0.03 - w2 * 0.68)));
        addGeo(new THREE.BoxGeometry(0.02, tlH, w2 * 0.18), K.rev, at(xR - 0.008, tlY, sd * (hT - 0.03 - w2 * 0.9)));
        LAMPS.w2 = hT - 0.03 - w2 * 0.28;
      }
    });
    bumper(xR, -1, tBump);
    var plY = wagonish ? tBump + bumpH / 2 + 0.1 : tlY;
    addGeo(new THREE.BoxGeometry(0.012, 0.13, 0.37), K.plate, at(xR - 0.01, plY, 0));
    if (T.tail === 'notch' || T.tail === 'fast') addGeo(new THREE.BoxGeometry(0.006, 0.006, hT * 1.6), K.black, at(xR + 0.02, yTt - 0.012, 0));
    if (T.spare) { var spr = new THREE.CylinderGeometry(0.34, 0.34, 0.22, 18); spr.rotateZ(Math.PI / 2); addGeo(spr, K.tyre, at(xR - 0.13, (yTb + yTt) / 2 + 0.1, 0)); addGeo(new THREE.CylinderGeometry(0.2, 0.2, 0.01, 14).rotateZ(Math.PI / 2), K.paint, at(xR - 0.245, (yTb + yTt) / 2 + 0.1, 0)); }

    /* ---------- small parts ---------- */
    [1, -1].forEach(function (sd) {
      /* door mirror on a stalk */
      if (sd > 0 || T.era >= 78) {
        var mx = xA - 0.14, my = T.belt + 0.07, mz = sd * (zG(mx) + 0.12);
        addGeo(new THREE.BoxGeometry(0.035, 0.012, 0.1).translate(0, -0.03, -sd * 0.06), T.era >= 78 ? K.black : K.chrome, at(mx, my, mz));
        var mh = new THREE.SphereGeometry(0.06, 12, 8); mh.scale(0.55, 0.75, 1);
        addGeo(mh, T.era >= 78 ? K.black : K.chrome, at(mx, my, mz));
      }
      /* handles */
      var hs = T.doors === 4 ? [xB - 0.2, xC + 0.25] : [xB + 0.12];
      if (T.tail === 'ute' || T.tail === 'van') hs = [xB - 0.2];
      if (!T.bus) hs.forEach(function (hx) { addGeo(new THREE.BoxGeometry(0.15, 0.022, 0.018), K.chrome, at(hx, T.belt - 0.08, sd * (hwAt(hx) * 0.978 + 0.004))); });
      /* drip rail along the roof edge (70s) */
      if (chromeEra && !T.bus && !coarse) {
        for (var q = 0; q < 14; q++) {
          var xa = xAt - 0.02 - q * (xAt - xC + 0.02) / 14, xb2 = xa - (xAt - xC + 0.02) / 14, za = zRail(xa) - 0.01, zb = zRail(xb2) - 0.01;
          var ya = topY(xa, za) + 0.004, yb2 = topY(xb2, zb) + 0.004;
          quad([xa, ya, sd * za], [xb2, yb2, sd * zb], [xb2, yb2 + 0.012, sd * (zb + 0.004)], [xa, ya + 0.012, sd * (za + 0.004)], K.chrome);
          quad([xa, ya + 0.012, sd * (za + 0.004)], [xb2, yb2 + 0.012, sd * (zb + 0.004)], [xb2, yb2, sd * zb], [xa, ya, sd * za], K.chrome);
        }
      }
    });
    /* fuel cap, aerial, wipers */
    if (!T.bus) {
      addGeo(new THREE.CylinderGeometry(0.003, 0.004, 0.8, 4), K.chrome, at(xA + 0.3, yS(xA + 0.3) + 0.4, -(hwAt(xA + 0.3) - 0.12)));
      [0.25, -0.2].forEach(function (zw) {
        var wl = new THREE.BoxGeometry(0.012, 0.008, 0.42); wl.rotateY(0.15);
        addGeo(wl, K.black, at(xA - 0.06, yS(xA) + 0.06, zw));
      });
    }
    /* ---------- the inside: seats and dash in a dark shade of the body colour ---------- */
    if (!T.bus && !coarse) {
      var fy = sill + 0.12, iw = zG0 * 2 - 0.2;
      addGeo(new THREE.BoxGeometry(0.3, 0.18, iw), K.inner, at(xA - 0.15, T.belt - 0.06, 0));   /* dash */
      var seatX = T.flatNose ? xA - 0.55 : xA - 0.75;
      function backH(x) { return Math.max(0.2, Math.min(0.58, topY(x, 0.3) - 0.1 - (fy + 0.36))); }
      [1, -1].forEach(function (sd) {
        addGeo(new THREE.BoxGeometry(0.5, 0.14, 0.5), K.inner, at(seatX + 0.05, fy + 0.3, sd * 0.3));
        var bh = backH(seatX - 0.25), back = new THREE.BoxGeometry(0.12, bh, 0.5); back.rotateZ(-0.18);
        addGeo(back, K.inner, at(seatX - 0.22, fy + 0.36 + bh / 2, sd * 0.3));
      });
      var wh = new THREE.TorusGeometry(0.18, 0.016, 6, 18); wh.rotateY(Math.PI / 2); wh.rotateZ(0.45);
      addGeo(wh, K.black, at(xA - 0.42, T.belt + 0.08, 0.36));
      if (T.doors === 4 || T.tail === 'wagon' || T.tail === 'fast' || T.tail === 'notch' || T.tail === 'hatch') {
        if (xC - xR > 0.6 && T.tail !== 'ute' && T.tail !== 'van') {
          addGeo(new THREE.BoxGeometry(0.5, 0.14, iw - 0.1), K.inner, at(xB - 0.55, fy + 0.3, 0));
          var rbh = backH(xB - 0.9), rb = new THREE.BoxGeometry(0.12, rbh, iw - 0.1); rb.rotateZ(-0.22);
          addGeo(rb, K.inner, at(xB - 0.85, fy + 0.36 + rbh / 2, 0));
        }
      }
      addGeo(new THREE.BoxGeometry(Math.max(0.2, xA - xCb - 0.3), 0.02, iw), K.inner, at((xA + xCb) / 2, fy + 0.12, 0));   /* floor */
    }
    /* ---------- body style extras ---------- */
    if (T.tail === 'ute') {
      /* the tray: floor, inner walls and a tailgate line */
      var tx0 = xC - 0.04, tx1 = xR + 0.03, ty = T.belt, tf = sill + 0.45, tz = zG0 + 0.02;
      addGeo(new THREE.BoxGeometry(tx0 - tx1, 0.02, tz * 2), K.tray, at((tx0 + tx1) / 2, tf, 0));
      [1, -1].forEach(function (sd) { addGeo(new THREE.BoxGeometry(tx0 - tx1, ty - tf, 0.02), K.tray, at((tx0 + tx1) / 2, (ty + tf) / 2, sd * tz)); });
      addGeo(new THREE.BoxGeometry(0.02, ty - tf, tz * 2), K.tray, at(tx1 + 0.01, (ty + tf) / 2, 0));
      addGeo(new THREE.BoxGeometry(0.02, ty - tf, tz * 2), K.tray, at(tx0 - 0.01, (ty + tf) / 2, 0));
      addGeo(new THREE.BoxGeometry(0.03, 0.4, 1.1), K.black, at(xC - 0.06, ty + 0.2, 0));
    }
    if (T.taxi) {
      addGeo(new THREE.BoxGeometry(0.36, 0.14, 0.2), K.sign, at((xAt + xC) / 2, H + 0.07, 0));
      addGeo(new THREE.BoxGeometry(0.38, 0.02, 0.22), K.black, at((xAt + xC) / 2, H + 0.005, 0));
    }
    if (T.bus) {
      /* destination blind over the windscreen and a door outline */
      addGeo(new THREE.BoxGeometry(0.02, 0.22, 1.5), K.black, at(xF + 0.003, H - 0.22, 0));
      addGeo(new THREE.BoxGeometry(0.022, 0.15, 1.3), K.sign, at(xF + 0.006, H - 0.22, 0));
      [xF - 0.55, xF - 1.45].forEach(function (dx) { addGeo(new THREE.BoxGeometry(0.02, 2.1, 0.02), K.black, at(dx, sill + 1.1, hwAt(dx) + 0.003)); });
      addGeo(new THREE.BoxGeometry(0.9, 0.02, 0.02), K.black, at(xF - 1.0, sill + 2.15, hwAt(xF - 1.0) + 0.003));
    }
    if (T.truck) {
      /* the box behind the cab */
      var bx0 = xC - 0.12, bx1 = xR + 0.02, bw = W + 0.06, bh0 = sill + 0.55, bh1 = T.boxH;
      addGeo(new THREE.BoxGeometry(bx0 - bx1, bh1 - bh0, bw), { c: C('#e2dfd6'), pm: 0, ro: 0.55, me: 0.15 }, at((bx0 + bx1) / 2, (bh0 + bh1) / 2, 0));
      for (var rbi = 0; rbi < 9; rbi++) { var rx2 = bx1 + 0.1 + rbi * (bx0 - bx1 - 0.2) / 8; [1, -1].forEach(function (sd) { addGeo(new THREE.BoxGeometry(0.04, bh1 - bh0 - 0.1, 0.01), { c: C('#c9c6bd'), pm: 0, ro: 0.5, me: 0.3 }, at(rx2, (bh0 + bh1) / 2, sd * (bw / 2 + 0.005))); }); }
      addGeo(new THREE.BoxGeometry(bx0 - bx1, 0.14, bw + 0.02), K.paint, at((bx0 + bx1) / 2, bh0 + 0.07, 0));
      addGeo(new THREE.BoxGeometry(0.02, bh1 - bh0 - 0.12, bw - 0.1), { c: C('#bdb9ae'), pm: 0, ro: 0.5, me: 0.3 }, at(bx1 - 0.011, (bh0 + bh1) / 2, 0));
      addGeo(new THREE.BoxGeometry(L - 1.0, 0.18, 0.9), K.under, at(-0.3, sill + 0.25, 0));
    }
    if (T.van2) {
      /* panel van: a small round porthole in the back panel, as the surf vans had */
      [1, -1].forEach(function (sd) { var pg = new THREE.CircleGeometry(0.13, 18); pg.rotateY(sd > 0 ? 0 : Math.PI); addGeo(pg, K.glass, at(xB - 1.15, T.belt - 0.2, sd * (hwAt(xB - 1.15) * 0.999 + 0.004))); var pr = new THREE.RingGeometry(0.13, 0.155, 18); pr.rotateY(sd > 0 ? 0 : Math.PI); addGeo(pr, K.chrome, at(xB - 1.15, T.belt - 0.2, sd * (hwAt(xB - 1.15) * 0.999 + 0.006))); });
    }
    T.lamps3 = LAMPS;
    var g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(Cc, 3));
    g.setAttribute('aPaint', new THREE.Float32BufferAttribute(Pt, 1));
    g.setAttribute('aRM', new THREE.Float32BufferAttribute(RM, 2));
    g.setAttribute('glow', new THREE.Float32BufferAttribute(GL, 1));
    creaseNormals(g, coarse ? 50 : 34);
    var gg = new THREE.BufferGeometry();
    gg.setAttribute('position', new THREE.Float32BufferAttribute(GP, 3));
    creaseNormals(gg, 30);
    return { body: g, glass: gg };
  }
  /* the cars of the day: generic shapes of the 1970s and the first years of the 80s, not any one maker's */
  var TYPES = [
    { name: 'large sedan', L: 4.85, W: 1.88, H: 1.37, wb: 2.82, fo: 0.98, tr: 0.34, sill: 0.3, belt: 0.92, hoodF: 0.8, hoodR: 0.9, deckH: 0.95, deckR: 0.9, xWs: 1.72, ws: 0.68, roof: 1.18, rw: 0.55, xB: 1.0, tail: 'notch', roofW: 0.8, lamps: 'round4', bumper: 'chrome', tails: 'wide', era: 74, vinyl: true, doors: 4, trim: 'mid', w: 10 },
    { name: 'large wagon', L: 4.98, W: 1.88, H: 1.42, wb: 2.82, fo: 0.98, tr: 0.34, sill: 0.3, belt: 0.93, hoodF: 0.8, hoodR: 0.9, deckH: 0.95, deckR: 0.95, xWs: 1.72, ws: 0.68, roof: 2.27, rw: 0.2, xB: 1.0, tail: 'wagon', roofW: 0.82, lamps: 'rect2', bumper: 'chrome', tails: 'vert', era: 76, doors: 4, trim: 'mid', pillars: [-1.35], bowR: 0.03, w: 8 },
    { name: 'utility', L: 4.95, W: 1.88, H: 1.42, wb: 2.9, fo: 0.98, tr: 0.34, sill: 0.33, belt: 0.95, hoodF: 0.82, hoodR: 0.92, deckH: 0.95, deckR: 0.95, xWs: 1.72, ws: 0.62, roof: 0.82, rw: 0.06, xB: 1.0, tail: 'ute', roofW: 0.84, lamps: 'round2', bumper: 'chrome', tails: 'vert', era: 72, doors: 2, bowR: 0, steelWheels: true, w: 6 },
    { name: 'panel van', L: 4.98, W: 1.88, H: 1.46, wb: 2.9, fo: 0.98, tr: 0.35, sill: 0.33, belt: 0.95, hoodF: 0.8, hoodR: 0.9, deckH: 0.95, deckR: 0.95, xWs: 1.72, ws: 0.66, roof: 2.35, rw: 0.18, xB: 1.0, tail: 'van', roofW: 0.84, lamps: 'round2', bumper: 'chrome', tails: 'vert', era: 75, doors: 2, van2: true, bowR: 0.02, w: 5 },
    { name: 'mid sedan', L: 4.45, W: 1.72, H: 1.35, wb: 2.6, fo: 0.88, tr: 0.32, sill: 0.29, belt: 0.88, hoodF: 0.76, hoodR: 0.86, deckH: 0.91, deckR: 0.86, xWs: 1.5, ws: 0.65, roof: 1.12, rw: 0.5, xB: 0.95, tail: 'notch', roofW: 0.8, lamps: 'round2', bumper: 'chrome', tails: 'wide', era: 74, vinyl: true, doors: 4, trim: 'low', w: 10 },
    { name: 'coupe', L: 4.55, W: 1.76, H: 1.28, wb: 2.62, fo: 0.9, tr: 0.33, sill: 0.28, belt: 0.86, hoodF: 0.74, hoodR: 0.84, deckH: 0.88, deckR: 0.84, xWs: 1.65, ws: 0.72, roof: 0.62, rw: 1.12, xB: 1.15, tail: 'fast', roofW: 0.78, lamps: 'round4', bumper: 'chrome', tails: 'wide', era: 72, doors: 2, trim: 'mid', bowR: 0.05, w: 5, kS: 0.08 },
    { name: 'small hatch', L: 3.95, W: 1.62, H: 1.36, wb: 2.4, fo: 0.72, tr: 0.3, sill: 0.28, belt: 0.88, hoodF: 0.74, hoodR: 0.86, deckH: 0.9, deckR: 0.88, xWs: 1.15, ws: 0.62, roof: 1.2, rw: 0.62, xB: 1.05, tail: 'hatch', roofW: 0.8, lamps: 'rect2', bumper: 'chrome', tails: 'vert', era: 79, doors: 2, bowR: 0.03, w: 10 },
    { name: 'compact sedan', L: 4.15, W: 1.62, H: 1.37, wb: 2.42, fo: 0.78, tr: 0.3, sill: 0.28, belt: 0.88, hoodF: 0.76, hoodR: 0.86, deckH: 0.9, deckR: 0.86, xWs: 1.32, ws: 0.6, roof: 1.08, rw: 0.45, xB: 0.88, tail: 'notch', roofW: 0.8, lamps: 'round2', bumper: 'chrome', tails: 'wide', era: 73, doors: 4, steelWheels: true, w: 9 },
    { name: 'mini', L: 3.05, W: 1.41, H: 1.35, wb: 2.04, fo: 0.45, tr: 0.26, sill: 0.24, belt: 0.84, hoodF: 0.78, hoodR: 0.84, deckH: 0.84, deckR: 0.82, xWs: 0.7, ws: 0.36, roof: 1.42, rw: 0.28, xB: 0.95, tail: 'notch', roofW: 0.85, lamps: 'round2', bumper: 'chrome', tails: 'vert', era: 70, doors: 2, rN: 0.22, rT: 0.18, drop: 0.05, steelWheels: true, w: 4 },
    { name: 'eighties sedan', L: 4.7, W: 1.72, H: 1.37, wb: 2.67, fo: 0.92, tr: 0.32, sill: 0.3, belt: 0.92, hoodF: 0.72, hoodR: 0.9, deckH: 0.99, deckR: 0.97, xWs: 1.55, ws: 0.78, roof: 1.12, rw: 0.62, xB: 1.02, tail: 'notch', roofW: 0.8, lamps: 'rect2', bumper: 'black', tails: 'wide', era: 82, doors: 4, trim: 'mid', w: 8 },
    { name: 'people mover', L: 4.4, W: 1.7, H: 1.92, wb: 2.4, fo: 0.42, tr: 0.3, sill: 0.34, belt: 1.12, hoodF: 1.0, hoodR: 1.1, deckH: 1.12, deckR: 1.1, xWs: 0.32, ws: 0.36, roof: 3.2, rw: 0.12, xB: 0.6, tail: 'wagon', roofW: 0.9, lamps: 'round2', bumper: 'chrome', tails: 'vert', era: 74, doors: 2, flatNose: true, pillars: [-0.6, -1.5], bowF: 0.02, bowR: 0.0, lampY: 0.75, lampZ: 0.6, indUp: true, steelWheels: true, w: 4 },
    { name: 'four-wheel drive', L: 4.6, W: 1.8, H: 1.88, wb: 2.7, fo: 0.8, tr: 0.39, sill: 0.52, belt: 1.2, hoodF: 1.1, hoodR: 1.17, deckH: 1.2, deckR: 1.2, xWs: 1.42, ws: 0.32, roof: 2.45, rw: 0.08, xB: 0.95, tail: 'wagon', roofW: 0.93, lamps: 'round2', bumper: 'black', tails: 'vert', era: 78, doors: 4, spare: true, pillars: [-1.2], crown: 0.015, drop: 0.02, bowF: 0.02, bowR: 0, rN: 0.12, rT: 0.1, tyreW: 0.24, steelWheels: true, w: 4 },
    { name: 'taxi', base: 0, taxi: true, vinyl: false, w: 3 },
    { name: 'delivery truck', truck: true, L: 6.6, W: 2.2, H: 2.45, wb: 3.6, fo: 1.05, tr: 0.45, sill: 0.62, belt: 1.55, hoodF: 1.5, hoodR: 1.55, deckH: 1.55, deckR: 1.55, xWs: 0.25, ws: 0.18, roof: 1.25, rw: 0.04, xB: 0.95, tail: 'van', roofW: 0.92, lamps: 'round2', bumper: 'black', tails: 'vert', era: 75, doors: 2, flatNose: true, boxH: 3.25, crown: 0.01, drop: 0.03, bowF: 0, bowR: 0, rN: 0.1, rT: 0.06, lampY: 0.95, lampZ: 0.8, tyreW: 0.27, steelWheels: true, hub: 0.55, w: 3 },
    { name: 'city bus', bus: true, L: 11.2, W: 2.48, H: 3.0, wb: 5.9, fo: 2.25, tr: 0.5, sill: 0.42, belt: 1.32, hoodF: 1.25, hoodR: 1.3, deckH: 1.32, deckR: 1.32, xWs: 0.12, ws: 0.14, roof: 10.85, rw: 0.08, xB: 0.6, tail: 'wagon', roofW: 0.95, lamps: 'round2', bumper: 'black', tails: 'vert', era: 75, doors: 2, flatNose: true, crown: 0.0, drop: 0.08, bowF: 0, bowR: 0, rN: 0.12, rT: 0.1, lampY: 0.68, lampZ: 0.95, tyreW: 0.3, steelWheels: true, hub: 0.5, kS: 0.1, w: 2,
      pillars: [4.0, 3.0, 2.0, 1.0, 0.0, -1.0, -2.0, -3.0, -4.0], rearEngine: true }
  ];
  TYPES.forEach(function (T) { if (T.base !== undefined) { var B = TYPES[T.base]; for (var k in B) if (T[k] === undefined && k !== 'w' && k !== 'name') T[k] = B[k]; } });
