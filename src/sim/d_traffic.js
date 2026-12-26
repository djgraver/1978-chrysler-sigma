  /* ==========================================================
     TRAFFIC (v14): who drives where, and who goes first.
     Junctions that belong together (the four crossings of a divided road, a whole roundabout) are one junction here. A car
     crosses one on a single smooth path from its lane on one road to its lane on another, and starts only when
       - its light is not red,
       - there is room for it on the road it is going to, so nobody ever stands in the middle of a junction,
       - no car that has the right of way would meet it on the way.
     The order in which cars were let in settles everything inside, so two cars can never wait for each other. Between
     junctions each car simply follows the one ahead in its lane; roads that run together at a shallow angle merge like a zip.
     ========================================================== */
  var JN = null, JS = [], EIN = null, DEADE = null;
  function vdeg(v) { return VAS[v + 1] - VAS[v]; }
  function elen(e) { return PL[ES[e + 1] - 1]; }
  function buildJunctions() {
    var par = new Int32Array(NV), x0 = new Float32Array(NV), x1 = new Float32Array(NV), z0 = new Float32Array(NV), z1 = new Float32Array(NV), ring = new Uint8Array(NV), v, e, L = [];
    for (v = 0; v < NV; v++) { par[v] = v; x0[v] = x1[v] = VX[v]; z0[v] = z1[v] = VZ[v]; }
    function root(a) { while (par[a] !== a) { par[a] = par[par[a]]; a = par[a]; } return a; }
    function join(a, b, lim) {
      a = root(a); b = root(b); if (a === b) return;
      var p = Math.min(x0[a], x0[b]), q = Math.max(x1[a], x1[b]), r = Math.min(z0[a], z0[b]), s = Math.max(z1[a], z1[b]);
      if (Math.hypot(q - p, s - r) > lim) return;
      par[b] = a; x0[a] = p; x1[a] = q; z0[a] = r; z1[a] = s;
    }
    for (e = 0; e < NE; e++) if (EF[e] & 16) { ring[EA[e]] = ring[EB[e]] = 1; join(EA[e], EB[e], 200); }
    /* two junctions with no room for a car to wait between them are one */
    function tight(e) { return elen(e) < 26 || elen(e) - Math.max(2, ETR[e * 2]) - Math.max(2, ETR[e * 2 + 1]) < 8; }
    for (e = 0; e < NE; e++) if (!(EF[e] & 16) && tight(e) && vdeg(EA[e]) > 1 && vdeg(EB[e]) > 1 && !ring[EA[e]] && !ring[EB[e]]) L.push(e);
    L.sort(function (a, b) { return elen(a) - elen(b); }).forEach(function (e) { join(EA[e], EB[e], 75); });
    JN = new Int32Array(NV); EIN = new Uint8Array(NE); DEADE = new Uint8Array(NE); JS = [];
    var at = new Map();
    for (v = 0; v < NV; v++) { var r = root(v), k = at.get(r); if (k === undefined) { at.set(r, k = JS.length); JS.push({ vs: [], ring: false, sig: null, on: [], seq: 0 }); } JN[v] = k; JS[k].vs.push(v); if (ring[v]) JS[k].ring = true; }
    for (e = 0; e < NE; e++) {
      if (JN[EA[e]] === JN[EB[e]] && (EF[e] & 16 || tight(e))) EIN[e] = 1;
      if (vdeg(EA[e]) === 1 || vdeg(EB[e]) === 1) DEADE[e] = 1;
    }
    thinOut();
  }

  /* ---------- ways through a junction ----------
     A way is keyed by the road and end it comes in by (e * 2 + 1 if it arrives at the far end of e) and the road and end it
     leaves by. Its points run about a metre apart: x, z, height. */
  var WAYS = new Map(), WAYN = 0, OPTS = new Map(), CONF = new Map();
  /* metres from the junction's middle where the way through begins on road e */
  var INS = null, insA = [0, 0, 0, 0, 0], insB = [0, 0, 0, 0, 0];
  function inset(e, end) {
    if (!INS) INS = new Float32Array(NE * 2).fill(-1);
    var k = e * 2 + end; if (INS[k] >= 0) return INS[k];
    var L = elen(e), v = end ? EB[e] : EA[e]; return INS[k] = Math.min(Math.max(vdeg(v) > 2 ? Math.max(ETR[k], 2) + 0.5 : 3, vdeg(v) > 2 || EWE[k] < EW[e] - 0.5 ? apart(e, end) : 0), L * 0.45);
  }
  /* where roads run together at a shallow angle, or lanes are squeezed into fewer: metres from the junction until every lane has its own room */
  function apart(e, end, facing) {
    var v = end ? EB[e] : EA[e], L = elen(e), far = facing || Math.min(75, L * 0.45), one = EF[e] & 1, fan = [], a = heading2(e, end), i, s, l, m, d;
    for (i = VAS[v]; i < VAS[v + 1]; i++) { var f = VAI[i] >> 1, fe = VAI[i] & 1; if (f === e || EIN[f] || Math.abs(PB[fe ? ES[f + 1] - 1 : ES[f]] - PB[end ? ES[e + 1] - 1 : ES[e]]) > 1) continue; var b = heading2(f, fe); if (facing && EF[f] & 1 && fe === end) continue; if (a[0] * b[0] + a[1] * b[1] > 0.75) fan.push([f, fe]); }
    function near(s) {
      var bad = false;
      for (var dir = one ? 1 : -1; dir < 2 && !bad; dir += 2) {
        var n = (dir > 0 ? ELF[e] : ELB[e]) || 1, u = (dir > 0) === (end === 1) ? L - s : s;
        for (l = 0; l < n && !bad; l++) {
          lanePoint(e, u, dir, l, insA);
          if (l + 1 < n && !facing) { lanePoint(e, u, dir, l + 1, insB); if (Math.hypot(insA[0] - insB[0], insA[1] - insB[1]) < 2.55) bad = true; }
          for (i = 0; i < fan.length && !bad; i++) for (var fd = EF[fan[i][0]] & 1 ? 1 : -1; fd < 2 && !bad; fd += 2) {
            var g = fan[i][0], Lg = elen(g), ng = (fd > 0 ? ELF[g] : ELB[g]) || 1;
            for (m = 0; m < ng && !bad; m++) for (d = -13; d <= 13 && !bad; d += 1.3) { var q = s + d; if (q < 0 || q > Lg) continue; lanePoint(g, (fd > 0) === (fan[i][1] === 1) ? Lg - q : q, fd, m, insB); if (Math.hypot(insA[0] - insB[0], insA[1] - insB[1]) < 2.55) bad = true; }
          }
        }
      }
      return bad;
    }
    if (facing) return near(far);
    for (s = far; s > 1; s -= 2) if (near(s)) return Math.min(s + 2, far);
    return 0;
  }
  /* two carriageways that part so slowly that traffic coming the other way would brush past in the next lane: fewer lanes there */
  function thinOut() {
    for (var e = 0; e < NE; e++) if (EF[e] & 1 && !(EF[e] & 16) && ELF[e] > 1 && !EIN[e] && elen(e) < 170) for (var end = 0; end < 2; end++)
      while (ELF[e] > 1 && vdeg(end ? EB[e] : EA[e]) > 2 && apart(e, end, Math.min(75, elen(e) * 0.45))) ELF[e]--;
  }
  /* lights: how much further back than usual cars must stop so that whoever turns in from the side gets past their noses */
  var SBK = null;
  function setBacks() {
    SBK = new Float32Array(NE * 2);
    SIGS.forEach(function (sig) {
      if (sig.crossing) return;
      sig.appr.forEach(function (a) {
        var key = a.e * 2 + a.end, dir = a.end ? 1 : -1, n = (dir > 0 ? ELF[a.e] : ELB[a.e]) || 1, u0 = elen(a.e) - inset(a.e, a.end) - 3.9, pts = [], d, l, q, t, p = [];
        sig.appr.forEach(function (b) {
          var k = b.e * 2 + b.end, m = (b.end ? ELF[b.e] : ELB[b.e]) || 1; if (k === key) return;
          waysFrom(k).forEach(function (o) { if (o.out >> 1 === a.e) return; for (var l = 0; l < m; l++) wayThrough(k, o, l).P.forEach(function (c) { pts.push(c); }); });
        });
        function clear(d) {
          for (l = 0; l < n; l++) for (t = 0; t < 5; t++) { lanePoint(a.e, u0 - d - t, dir, l, p); for (q = 0; q < pts.length; q++) if (Math.abs(pts[q][0] - p[0]) < 2.1 && Math.abs(pts[q][1] - p[1]) < 2.1 && Math.hypot(pts[q][0] - p[0], pts[q][1] - p[1]) < 2.1 && Math.abs(pts[q][2] - p[2]) < 3) return false; }
          return true;
        }
        for (d = 0; d < 15 && u0 - d > 14; d += 1) if (clear(d)) { SBK[key] = d; break; }
      });
    });
  }
  function heading2(e, end) { var L = elen(e), d = Math.min(24, L * 0.7), p = pointOn(e, end ? L : 0, 0), q = pointOn(e, end ? L - d : d, 0), l = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1; return [(q[0] - p[0]) / l, (q[1] - p[1]) / l]; }
  function lanePoint(e, s, dir, lane, out) {
    var L = elen(e), u = dir > 0 ? s : L - s, o = lanePos(e, u, dir, lane), p = pointOn(e, u, o), i = segAt(e, u);
    out[0] = p[0]; out[1] = p[1]; out[2] = hAt(i, clamp((u - PL[i]) / ((PL[i + 1] - PL[i]) || 1), 0, 1)); out[3] = -p[3] * dir; out[4] = p[2] * dir;      /* the normal turned a quarter: the way it drives */
    return out;
  }
  function segAt(e, s) { var lo = ES[e], hi = ES[e + 1] - 1; while (hi - lo > 1) { var m = (lo + hi) >> 1; if (PL[m] <= s) lo = m; else hi = m; } return lo; }
  /* every way out for a car coming in by key: [{ out, via }], via being the short pieces of road inside the junction */
  function waysFrom(key) {
    var R = OPTS.get(key); if (R) return R;
    R = [];
    var e0 = key >> 1, v0 = key & 1 ? EB[e0] : EA[e0], J = JN[v0], best = new Map([[v0, 0]]), Q = [[v0, 0, []]];
    while (Q.length) {
      Q.sort(function (a, b) { return a[1] - b[1]; });
      var q = Q.shift(), v = q[0]; if (q[1] > best.get(v)) continue;
      for (var i = VAS[v]; i < VAS[v + 1]; i++) {
        var f = VAI[i] >> 1, end = VAI[i] & 1;
        if (end && EF[f] & 1) continue;
        if (EIN[f]) { var w = end ? EA[f] : EB[f], d = q[1] + elen(f); if (best.has(w) && best.get(w) <= d) continue; best.set(w, d); Q.push([w, d, q[2].concat(f * 2 + (end ? 0 : 1))]); continue; }
        if (VAI[i] === key || f === e0) continue;
        var old = R.find(function (o) { return o.out === VAI[i]; });
        if (!old) R.push({ out: VAI[i], via: q[2], d: q[1] }); else if (q[1] < old.d) { old.via = q[2]; old.d = q[1]; }
      }
    }
    var a = heading(e0, key & 1, false);
    R.forEach(function (o) {
      var b = heading(o.out >> 1, o.out & 1, true); o.cos = a[0] * b[0] + a[1] * b[1]; o.sin = a[0] * b[1] - a[1] * b[0];      /* sin above 0: to the right */
      o.turn = o.cos > 0.8 ? 0 : o.sin > 0 ? 1 : -1;
    });
    /* where the road parts and both arms run on, each arm has its own lanes, left to right, so nobody has to cut across */
    var F = R.filter(function (o) { return o.turn === 0; }), nL = (key & 1 ? ELF[e0] : ELB[e0]) || 1;
    if (F.length > 1 && nL > 1) {
      var P0 = pointOn(e0, key & 1 ? elen(e0) : 0, 0), sum = 0, at = 0;
      F.forEach(function (o) { var f = o.out >> 1, L = elen(f), d = Math.min(35, L * 0.8), p = pointOn(f, o.out & 1 ? L - d : d, 0); o.side = a[0] * (p[1] - P0[1]) - a[1] * (p[0] - P0[0]); o.m = (o.out & 1 ? ELB[f] : ELF[f]) || 1; sum += o.m; });
      F.sort(function (p, q) { return p.side - q.side; }).forEach(function (o) { o.lo = Math.floor(at * nL / sum); at += o.m; o.hi = Math.max(o.lo, Math.ceil(at * nL / sum) - 1); });
    }
    /* turning right round to go back the way it came is only for where there is nothing else */
    var fwd = R.filter(function (o) { return o.cos > -0.85; }); if (fwd.length && !JS[J].ring) R = fwd;
    OPTS.set(key, R); return R;
  }
  /* the direction of travel at the end of a road, over its last few metres: coming in, or going out */
  function heading(e, end, out) {
    var L = elen(e), n = inset(e, end), p = pointOn(e, end ? L - n : n, 0), q = pointOn(e, end ? L - Math.min(L, n + 6) : Math.min(L, n + 6), 0), dx = p[0] - q[0], dz = p[1] - q[1], l = Math.hypot(dx, dz) || 1, s = out ? -1 : 1;
    return [dx / l * s, dz / l * s];
  }
  function wayThrough(key, opt, lane, turnBack, other, wide) {
    var a = key >> 1, ea = key & 1, da = ea ? 1 : -1, b = turnBack ? a : opt.out >> 1, eb = turnBack ? ea : opt.out & 1, db = eb ? -1 : 1, nO = (db > 0 ? ELF[b] : ELB[b]) || 1, La = elen(a), Lb = elen(b), ln, q = [], P = [];
    var Pin = lanePoint(a, La, da, lane, []).slice(), lb = 0, bd = 1e9, turn = turnBack ? 1 : opt.turn, gap = 1e9;
    for (ln = 0; ln < nO; ln++) { var t = lanePoint(b, 0, db, ln, []), d = Math.hypot(t[0] - Pin[0], t[1] - Pin[1]); if (d < bd) { bd = d; lb = ln; } }
    if (other && turn === 0) for (ln = 0; ln < nO; ln++) { if (ln === lb) continue; t = lanePoint(b, 0, db, ln, []); d = Math.hypot(t[0] - Pin[0], t[1] - Pin[1]); if (d < 4.2) { lb = ln; bd = d; break; } }
    gap = bd;
    if (turn < 0) lb = 0; else if (turn > 0) lb = nO - 1;
    var id = key + '_' + (turnBack ? 'u' : opt.out) + '_' + lane + (other ? 'o' : ''), W = WAYS.get(id); if (W && !wide) return W;
    var ra = inset(a, ea), rb = turnBack ? ra : inset(b, eb), xa = 0, xb = 0;
    if (wide && !turnBack) { xa = clamp(La * 0.45 - ra, 0, 7); xb = clamp(Lb * 0.45 - rb, 0, 7); ra += xa; rb += xb; }      /* a sharp turn needs room to swing out first */
    var A = lanePoint(a, La - ra, da, lane, []), B = lanePoint(b, rb, db, lb, []), s;
    function put(p) { var n = P.length; if (!n || Math.hypot(p[0] - P[n - 1][0], p[1] - P[n - 1][1]) > 0.25) P.push([p[0], p[1], p[2]]); }
    function curve(p, r) {
      var D = Math.hypot(r[0] - p[0], r[1] - p[1]), th = Math.acos(clamp(p[3] * r[3] + p[4] * r[4], -1, 1)), k = th < 0.2 ? D * 0.36 : D / (2 * Math.sin(th / 2)) * 4 / 3 * Math.tan(th / 4) * (th > 1.8 ? 1.15 : 1),       /* handles that make a circle's arc */ n = Math.max(2, Math.ceil(D * 1.25)), c1x = p[0] + p[3] * k, c1z = p[1] + p[4] * k, c2x = r[0] - r[3] * k, c2z = r[1] - r[4] * k;
      for (var i = 0; i <= n; i++) { var t = i / n, u = 1 - t, w0 = u * u * u, w1 = 3 * u * u * t, w2 = 3 * u * t * t, w3 = t * t * t; put([w0 * p[0] + w1 * c1x + w2 * c2x + w3 * r[0], w0 * p[1] + w1 * c1z + w2 * c2z + w3 * r[1], p[2] + (r[2] - p[2]) * t]); }
    }
    /* keep to the lanes as long as they serve; the bend itself starts equally far from where the two lines meet */
    var ka = 0, kb = 0, straight = !turnBack && !opt.via.length && turn === 0;
    if (straight) { var ease = clamp(gap * 5, 3, 18); ka = Math.max(0, ra - ease); kb = Math.max(0, rb - ease); }
    else if (!turnBack) {
      var cr = A[3] * B[4] - A[4] * B[3];
      if (Math.abs(cr) > 0.35 && !opt.via.length) { var tA = ((B[0] - A[0]) * B[4] - (B[1] - A[1]) * B[3]) / cr, tB = -((B[0] - A[0]) * A[4] - (B[1] - A[1]) * A[3]) / cr; if (tA > 0 && tB > 0) { ka = clamp(tA - Math.max(tB * 1.4, 7), 0, ra - 1); kb = clamp(tB - Math.max(tA * 1.4, 7), 0, rb - 1); } }
    }
    ka = Math.max(ka, xa); kb = Math.max(kb, xb);
    for (s = 0; s < ka; s += 1) put(lanePoint(a, La - ra + s, da, lane, q));
    var at = ka > 0 ? lanePoint(a, La - ra + ka, da, lane, []) : A, to = kb > 0 ? lanePoint(b, rb - kb, db, lb, []) : B;
    if (!turnBack) opt.via.forEach(function (k) { var g = k >> 1, dg = k & 1 ? 1 : -1, n = (dg > 0 ? ELF[g] : ELB[g]) || 1, Lg = elen(g), ns = Lg < 18 ? 1 : Math.round((Lg - 10) / 9) + 1; for (var j = 0; j < ns; j++) { var m = lanePoint(g, ns > 1 ? 5 + (Lg - 10) * j / (ns - 1) : Lg / 2, dg, turn > 0 ? n - 1 : turn < 0 ? 0 : Math.min(lane, n - 1), []); curve(at, m); at = m; } });
    curve(at, to);
    for (s = rb - kb + 1; s < rb; s += 1) put(lanePoint(b, s, db, lb, q));
    if (kb > 0) put(B);
    if (!straight) { var P1 = rounded(P); if (P1 !== P && !wide && !turnBack) return wayThrough(key, opt, lane, turnBack, other, true); P = P1; }
    var C = new Float32Array(P.length), i, R = 60;
    for (i = 1; i < P.length; i++) C[i] = C[i - 1] + Math.hypot(P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1]);
    for (i = 3; i + 3 < P.length; i++) { var ux = P[i][0] - P[i - 3][0], uz = P[i][1] - P[i - 3][1], wx = P[i + 3][0] - P[i][0], wz = P[i + 3][1] - P[i][1], th = Math.abs(Math.atan2(ux * wz - uz * wx, ux * wx + uz * wz)); if (th > 0.01) R = Math.min(R, (C[i + 3] - C[i - 3]) / 2 / th); }
    W = { id: WAYN++, key: key, a: a, da: da, b: b, db: db, la: lane, lb: lb, ra: ra, rb: rb, P: P, C: C, len: C[P.length - 1], J: JN[ea ? EB[a] : EA[a]], v: ea ? EB[a] : EA[a], turn: turn, vmax: Math.max(3.2, Math.sqrt(2.7 * R)) };
    if (R >= 59) W.vmax = 99;
    W.easy = turn === 0 && !JS[W.J].ring && !JS[W.J].sig && !turnBack && !opt.via.length ? null : false;
    WAYS.set(id, W); return W;
  }
  /* a path that turns no tighter than a car can, as far as the road leaves room for it: the tips of its corners are drawn in, their shoulders pushed out */
  function rounded(P) {
    var R = 4.4, it, i, k, moved = false, P0 = P;
    function push(p, x, z) {
      var l = Math.sqrt(x * x + z * z); if (l < 1e-4) return;
      var qx = p[0] + x + x / l * 1.25, qz = p[1] + z + z / l * 1.25; if (codeAt(qx, qz) !== ROAD && !onDeck(qx, qz, 1)) return;
      p[0] += x; p[1] += z;
    }
    function even(Q) {
      var S = [0], n, O = []; for (i = 1; i < Q.length; i++) S.push(S[i - 1] + Math.hypot(Q[i][0] - Q[i - 1][0], Q[i][1] - Q[i - 1][1]));
      n = Math.max(6, Math.round(S[Q.length - 1])); for (i = 0, k = 0; i <= n; i++) { var s = S[Q.length - 1] * i / n; while (k < Q.length - 2 && S[k + 1] < s) k++; var t = clamp((s - S[k]) / ((S[k + 1] - S[k]) || 1), 0, 1), a = Q[k], b = Q[k + 1]; O.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]); }
      return O;
    }
    /* an ordinary turn is fine as it is */
    var tight = false;
    P = even(P);
    for (i = 3; i + 3 < P.length && !tight; i++) { var p = P[i - 3], q = P[i], r = P[i + 3], th = Math.abs(Math.atan2((q[0] - p[0]) * (r[1] - q[1]) - (q[1] - p[1]) * (r[0] - q[0]), (q[0] - p[0]) * (r[0] - q[0]) + (q[1] - p[1]) * (r[1] - q[1]))); if (th > 1.15) tight = true; }      /* 3 metres on a bend of 2.6 */
    if (!tight) return P0;
    for (it = 0; it < 160; it++) {
      if (it % 4 === 0) P = even(P);
      var worst = 0, n = P.length, M = [];
      for (i = 3; i + 3 < n; i++) {
        var a = P[i - 3], m = P[i], c = P[i + 3], ux = (a[0] + c[0]) / 2 - m[0], uz = (a[1] + c[1]) / 2 - m[1], sag = Math.sqrt(ux * ux + uz * uz), half = Math.hypot(c[0] - a[0], c[1] - a[1]) / 2, over = sag - (half < R ? R - Math.sqrt(R * R - half * half) : half);
        M.push(over > 0.03 ? [i, ux / sag * over * 0.1, uz / sag * over * 0.1] : null); if (over > worst) worst = over;
      }
      if (worst < 0.05) break;
      moved = true;
      M.forEach(function (q) { if (!q) return; var j = q[0]; push(P[j], q[1], q[2]); if (j > 4) push(P[j - 3], -q[1], -q[2]); if (j + 5 < n) push(P[j + 3], -q[1], -q[2]); });
    }
    return moved ? P : P0;
  }
  /* roads that only run together or apart, with nothing crossing: no giving way at a line, the cars slot in one behind another */
  function isEasy(w) {
    if (w.easy !== null) return w.easy;
    var vs = JS[w.J].vs;
    for (var a = 0; a < vs.length; a++) for (var i = VAS[vs[a]]; i < VAS[vs[a] + 1]; i++) {
      var k = VAI[i], e = k >> 1, end = k & 1; if (EIN[e] || k === w.key || !end && EF[e] & 1) continue;
      for (var R = waysFrom(k), r = 0; r < R.length; r++) if (R[r].out !== w.b * 2 + (w.db > 0 ? 0 : 1)) for (var l = 0; l < ((end ? ELF[e] : ELB[e]) || 1); l++) if (meet(w, wayThrough(k, R[r], l))) return w.easy = false;
    }
    return w.easy = true;
  }
  /* where two ways through a junction come within a car's width of each other: [from, to on a, from, to on b], metres along each */
  function meet(a, b) {
    if (a === b) return [0, a.len, 0, b.len];
    var sw = a.id > b.id, k = sw ? b.id * 1048576 + a.id : a.id * 1048576 + b.id, Z = CONF.get(k);
    if (Z === undefined) {
      var A = sw ? b : a, B = sw ? a : b, a0 = 1e9, a1 = -1, b0 = 1e9, b1 = -1;
      for (var i = 0; i < A.P.length; i++) for (var j = 0; j < B.P.length; j++) {
        var dx = A.P[i][0] - B.P[j][0], dz = A.P[i][1] - B.P[j][1]; if (dx * dx + dz * dz > 6 || Math.abs(A.P[i][2] - B.P[j][2]) > 3) continue;
        if (A.C[i] < a0) a0 = A.C[i]; if (A.C[i] > a1) a1 = A.C[i]; if (B.C[j] < b0) b0 = B.C[j]; if (B.C[j] > b1) b1 = B.C[j];
      }
      Z = a1 < 0 ? null : [a0, a1, b0, b1];
      if (CONF.size > 60000) CONF.clear(); CONF.set(k, Z);
    }
    return Z && sw ? [Z[2], Z[3], Z[0], Z[1]] : Z;
  }
  /* roundabouts: metres until a car p metres along way c reaches the place where way w comes in */
  function toEntry(w, c, p) {
    for (var j = wayAt(c, Math.max(0, p - 2)); j < c.P.length; j += 2) { if (c.C[j] > p + 45) break; for (var i = 0; i < w.P.length && w.C[i] < 13; i += 2) if (Math.abs(w.P[i][0] - c.P[j][0]) < 2.1 && Math.abs(w.P[i][1] - c.P[j][1]) < 2.1) return Math.max(0, c.C[j] - p); }
    return 1e3;
  }
  /* how far ahead on way w, m metres along it, car c is; 0 if it is not on it */
  function placeOn(w, m, c) {
    var b = 5, at = 0; for (var i = wayAt(w, Math.max(0, m)); i < w.P.length && w.C[i] < m + 32; i++) { var dx = w.P[i][0] - c.x, dz = w.P[i][1] - c.z, d = dx * dx + dz * dz; if (d < b) { b = d; at = w.C[i] - m; } }
    return Math.max(0, at);
  }
  /* the right of way without lights: 2 for the road that carries straight on, 1 for one that joins it; turning right across the road gives way to it */
  function rightOfWay(w) {
    var J = JS[w.J]; if (J.ring) return 1;
    if (vdeg(w.v) < 3) return 2;
    var M = majorAt(w.v), m = M && (M[0] === w.key || M[1] === w.key) ? 2 : 1;
    return J.sig ? (w.turn > 0 ? 1.5 : 2) : w.turn > 0 ? m - 0.5 : m;
  }

  /* ---------- how many cars, and where they appear ---------- */
  var DENS = [9, 9, 8, 7, 5, 2.6, 1.5, 0.6], densAt = [1e9, 1e9], densN = 60;       /* cars per kilometre of lane, by class of road */
  function lanesOf(e) { return ELF[e] + ELB[e]; }
  function wantedCars() {
    if (Math.hypot(car.x - densAt[0], car.z - densAt[1]) < 60) return densN;
    densAt = [car.x, car.z]; var n = 0, seen = new Set(), R = 430;
    var x0 = Math.max(0, ((car.x - R + HALF) / GC) | 0), x1 = Math.min(GN - 1, ((car.x + R + HALF) / GC) | 0), z0 = Math.max(0, ((car.z - R + HALF) / GC) | 0), z1 = Math.min(GN - 1, ((car.z + R + HALF) / GC) | 0);
    for (var cz = z0; cz <= z1; cz++) for (var cx = x0; cx <= x1; cx++) for (var c = cz * GN + cx, k = CS[c]; k < CS[c + 1]; k++) {
      var i = CI[k]; if (seen.has(i)) continue; seen.add(i);
      if (Math.hypot(PX[i] - car.x, PZ[i] - car.z) < R) n += (PL[i + 1] - PL[i]) * lanesOf(PE[i]) * DENS[ECL[PE[i]]] / 1000;
    }
    densN = clamp(n, 6, 84); return densN;
  }
  function allowed(o, e) { var T = TYPES[o.type]; return !(ECL[e] > 6 || (T.bus && ECL[e] > 4) || (T.truck && ECL[e] > 5)); }
  function vanish(o) { leaveJunction(o); o.i = -1; o.e = -1; o.way = null; }
  function spawnOther(o, near) {
    vanish(o);
    var T = TYPES[o.type];
    for (var tries = 0; tries < 30; tries++) {
      var a = Math.random() * 6.2832, r = near ? 30 + Math.sqrt(Math.random()) * 400 : 270 + Math.random() * 160;
      var cx = ((car.x + Math.cos(a) * r + HALF) / GC) | 0, cz = ((car.z + Math.sin(a) * r + HALF) / GC) | 0;
      if (cx < 0 || cz < 0 || cx >= GN || cz >= GN) continue;
      var c = cz * GN + cx, n = CS[c + 1] - CS[c]; if (!n) continue;
      var i = CI[CS[c] + ((Math.random() * n) | 0)], e = PE[i];
      if (!allowed(o, e) || EIN[e] || DEADE[e] && Math.random() < 0.8 || Math.random() * 18 > DENS[ECL[e]] * lanesOf(e)) continue;
      var L = elen(e), s = PL[i] + Math.random() * (PL[i + 1] - PL[i]), dir = EF[e] & 1 || Math.random() < 0.5 ? 1 : -1, u = dir > 0 ? s : L - s;
      if (u < inset(e, dir > 0 ? 0 : 1) + T.L / 2 + 1 || L - u < inset(e, dir > 0 ? 1 : 0) + T.L / 2 + 6) continue;
      var nl = (dir > 0 ? ELF[e] : ELB[e]) || 1, lane = (Math.random() * nl) | 0, p = lanePoint(e, u, dir, lane, []);
      var dc = Math.hypot(p[0] - car.x, p[1] - car.z); if (dc < 35 || !near && dc < 200) continue;
      var ok = true;
      for (var k = 0; k < others.length && ok; k++) { var q = others[k]; if (q !== o && q.i >= 0 && Math.abs(q.y - p[2]) < 3.5 && Math.hypot(q.x - p[0], q.z - p[1]) < (T.L + TYPES[q.type].L) / 2 + 9) ok = false; }
      if (!ok) continue;
      o.e = e; o.dir = dir; o.s = u; o.lane = lane; o.lat = lanePos(e, s, dir, lane) * dir; o.v = ESP[e] / 3.6 * o.k * 0.7; o.p = 0; o.way = null; o.on = false; o.en = o.tl = null; o.wait = 0; o.still = 0; o.stun = 0; o.pass = 0; o.nudge = 0; o.i = i; o.free = 0;
      o.x = p[0]; o.z = p[1]; o.y = p[2]; o.fresh = true; o.h = Math.atan2(-p[4], p[3]); o.pitch = 0; choose(o);
      return;
    }
  }
  /* where next: mostly straight on, along the bigger road */
  function choose(o) {
    var key = o.e * 2 + (o.dir > 0 ? 1 : 0), R = waysFrom(key), n = (o.dir > 0 ? ELF[o.e] : ELB[o.e]) || 1, w = [], tot = 0;
    R.forEach(function (q) {
      var f = q.out >> 1, g = (q.turn === 0 ? 5 : 1) * (allowed(o, f) ? 1 : 0.02) * (DEADE[f] ? 0.03 : 1) * (EF[f] & 8 && !(EF[o.e] & 8) ? 0.5 : 1) * [6, 6, 5, 4, 3, 1.4, 0.8, 0.1][ECL[f]] * (ENM[f] && ENM[f] === ENM[o.e] ? 2 : 1);
      if (q.cos < -0.85) g *= 0.02;
      w.push(g); tot += g;
    });
    o.opt = null;
    if (!R.length) { o.turn = 1; return; }
    var r = Math.random() * tot; for (var i = 0; i < R.length; i++) { r -= w[i]; if (r <= 0 || i === R.length - 1) { o.opt = R[i]; break; } }
    o.turn = o.opt.turn;
  }
  /* the lane to be in for way out q, for a car now in this lane of n */
  function laneFor(q, lane, n) { return q.lo !== undefined ? clamp(lane, q.lo, q.hi) : q.turn < 0 ? 0 : q.turn > 0 ? n - 1 : lane; }
  /* how many lanes run into the start of a road from the roads before it */
  var FEED = new Map();
  function feeds(out) {
    var n = FEED.get(out); if (n !== undefined) return n; n = 0; var v = out & 1 ? EB[out >> 1] : EA[out >> 1];
    for (var i = VAS[v]; i < VAS[v + 1]; i++) { var e = VAI[i] >> 1, end = VAI[i] & 1; if (VAI[i] !== out && !(EF[e] & 1 && !end)) n += end ? ELF[e] : ELB[e]; }
    FEED.set(out, n); return n;
  }
  /* the way for the lane it is really in: if it never got across to the lane it wanted, it goes where this lane goes */
  function settle(o) {
    var key = o.e * 2 + (o.dir > 0 ? 1 : 0), n = (o.dir > 0 ? ELF[o.e] : ELB[o.e]) || 1;
    if (o.opt && n > 1 && laneFor(o.opt, o.lane, n) !== o.lane) {
      var R = waysFrom(key).filter(function (q) { return laneFor(q, o.lane, n) === o.lane; }); if (R.length) { o.opt = R[(Math.random() * R.length) | 0]; o.turn = o.opt.turn; }
    }
    var out = o.opt ? o.opt.out : 0, m = o.opt ? (out & 1 ? ELB[out >> 1] : ELF[out >> 1]) : 0;
    o.way = wayThrough(key, o.opt, o.lane, !o.opt, m > n && m > feeds(out) && Math.random() < 0.5);        /* the road gets wider: some take the new lane */
  }
  /* a car's place in a junction: its way, its turn (seq) and how far along it is, below 0 while still on the road leading there.
     o.en is the junction ahead or underneath, o.tl the one its tail is still leaving */
  function enter(o, w) { var J = JS[w.J]; o.en = { o: o, w: w, seq: ++J.seq, p: o.on ? o.p : o.s - (elen(o.e) - w.ra), tail: false }; J.on.push(o.en); o.held = false; }
  function drop(en) { if (!en) return; var L = JS[en.w.J].on, k = L.indexOf(en); if (k >= 0) L.splice(k, 1); }
  function leaveJunction(o) { drop(o.en); drop(o.tl); o.en = o.tl = null; }

  /* ---------- driving ---------- */
  var LANES = new Map(), simTime = 0, trafficCount = 140, tmpP = [0, 0, 0, 0, 0];
  function laneKey(e, dir, lane) { return (e * 2 + (dir > 0 ? 1 : 0)) * 8 + lane; }
  function putLane(o, lane) { var k = laneKey(o.e, o.dir, lane), L = LANES.get(k); if (!L) LANES.set(k, L = []); L.push(o); }
  function idm(v, v0, gap, vl, amax) {
    var free = 1 - Math.pow(v / Math.max(v0, 0.1), 4), s = 2 + Math.max(0, v * 1.15 + v * (v - vl) / (2 * Math.sqrt(amax * 2.6)));
    return amax * (free - (gap < 1e8 ? s * s / (Math.max(gap, 0.15) * Math.max(gap, 0.15)) : 0));
  }
  /* room for this car just past the junction? */
  function roomBeyond(o, w) {
    var need = TYPES[o.type].L + 2.5, L = LANES.get(laneKey(w.b, w.db, w.lb)), end = elen(w.b) - (w.b === w.a ? 0 : inset(w.b, w.db > 0 ? 1 : 0)), free = 1e9, r = null, q;
    if (L) for (q = 0; q < L.length; q++) if (L[q] !== o && (!r || L[q].s < r.s)) r = L[q];
    if (r) free = r.s - TYPES[r.type].L / 2 - w.rb + (r.v > 2 ? r.v * 2.5 : 0);
    JS[w.J].on.forEach(function (n) { if (n.o !== o && !n.tail && n.w.b === w.b && n.w.db === w.db && n.w.lb === w.lb) free -= n.o.v > 2 && free > 1e8 ? 0 : TYPES[n.o.type].L + 2.5; });
    if (end - w.rb < need && !r) return true;
    return free >= need;
  }
  function mayGo(o, w, dist, T, red) {
    if (red) { o.no = 'red'; return false; }
    var J = JS[w.J], me = rightOfWay(w) + (o.wait > 9 ? 1.2 : 0) + (o.wait > 20 ? 5 : 0), v = Math.max(o.v, 2.5), easy = isEasy(w), k, c, Z;
    if (vdeg(w.v) < 3 && J.vs.length === 1) return true;
    if (!roomBeyond(o, w)) { o.no = 'room'; return false; }
    /* cars already let in: slot in behind on a merge, otherwise wait till they are through */
    for (k = 0; k < J.on.length; k++) {
      var n = J.on[k], cw = n.w, cp = n.p; c = n.o; if (c === o || cw.key === w.key && cw.la === w.la) continue;
      Z = meet(w, cw); if (!Z || easy && isEasy(cw)) continue;
      if (J.ring) {      /* roundabout: join behind whoever has passed, or well ahead of whoever is still coming */
        var to = toEntry(w, cw, cp) - TYPES[c.type].L / 2; if (to > 60) continue;
        if (to / Math.max(c.v, 3.5) < Math.max(0, dist + Z[0] + T.L / 2 + 2) / clamp(v + 1.5, 3, Math.min(7, w.vmax)) + 0.6) { o.no = c; return false; }
        continue;
      }
      var out = Z[3] + TYPES[c.type].L / 2 - cp; if (out < 0) continue;
      var tOut = out / Math.max(Math.min(c.v, cw.vmax + 0.5), 1.5), tIn = Math.max(0, dist + Z[0] - T.L / 2) / Math.max(o.v * 1.15 + 0.8, 4.5);
      if (cw.b === w.b && cw.db === w.db && cw.lb === w.lb) { if (cp + 3 > Z[2] || (Z[2] - cp) / Math.max(c.v, 2) < tIn) continue; o.no = c; return false; }      /* same lane out: in behind it */
      if (tOut * 1.15 + 0.3 > tIn) { o.no = c; return false; }
    }
    /* cars still on their way here that go before this one */
    if (!easy) for (k = 0; k < others.length; k++) {
      c = others[k]; if (c === o || c.i < 0 || c.on || c.en || !c.way || c.way.J !== w.J || c.held || c.way.key === w.key) continue;
      var pr = rightOfWay(c.way) + (c.wait > 9 ? 1.2 : 0) + (c.wait > 20 ? 5 : 0); if (c.red) continue;
      Z = meet(w, c.way); if (!Z) continue;
      var d = elen(c.e) - c.way.ra - c.s; if (d > 90 || pr <= me && d + Z[2] - TYPES[c.type].L / 2 > c.v * c.v / 4 + 5) continue;
      var tc = (d + Z[2] - TYPES[c.type].L / 2) / Math.max(c.v, 3), tm = Math.max(0, dist + Z[1] + T.L / 2) / clamp(v + 2, 3, Math.min(9, w.vmax + 1));
      if (tc < tm + 0.9) { o.no = c; return false; }
    }
    /* the player: never pull out in front of the Sigma */
    var px = car.x, pz = car.z, pv = Math.abs(car.vx);
    if (!easy && o.wait < 12 && Math.abs(car.y - o.y) < 3.5 && Math.hypot(px - VX[w.v], pz - VZ[w.v]) < 70 && pv > 1.5) {
      var fx = Math.cos(car.h) * Math.sign(car.vx), fz = -Math.sin(car.h) * Math.sign(car.vx);
      if ((px - o.x) * Math.cos(o.h) - (pz - o.z) * Math.sin(o.h) > -4) for (var t = 0; t < 3.2; t += 0.25) { var qx = px + fx * pv * t, qz = pz + fz * pv * t; for (k = 0; k < w.P.length; k += 2) if (Math.abs(w.P[k][0] - qx) < 2.6 && Math.abs(w.P[k][1] - qz) < 2.6) { o.no = 'car'; return false; } }
    }
    return true;
  }

  function stepTraffic(dt) {
    var q, o, k, want = Math.round(Math.min(trafficCount, wantedCars()) * lifeMul), live = 0, L;
    for (q = 0; q < others.length; q++) { o = others[q]; if (o.i >= 0 && Math.hypot(o.x - car.x, o.z - car.z) > 460) vanish(o); if (o.i >= 0) live++; }
    /* too many: let the furthest go; too few: one or two more a step, out of sight */
    for (q = others.length - 1; q >= 0 && live > want + 4; q--) if (others[q].i >= 0 && Math.hypot(others[q].x - car.x, others[q].z - car.z) > 230) { vanish(others[q]); live--; }
    for (q = 0, k = 0; q < others.length && live < want && k < 2; q++) if (others[q].i < 0) { k++; spawnOther(others[q], simTime < 0.5); if (others[q].i >= 0) live++; }
    LANES.clear();
    for (q = 0; q < others.length; q++) { o = others[q]; if (o.i < 0) continue; if (o.on) { if (o.p < o.way.ra + TYPES[o.type].L / 2) putLane(o, o.lane); continue; } putLane(o, o.lane); if (o.was >= 0 && o.was !== o.lane && Math.abs(o.lat - lanePos(o.e, o.dir > 0 ? o.s : elen(o.e) - o.s, o.dir, o.lane) * o.dir) > 0.9) putLane(o, o.was); else o.was = -1; }
    for (q = 0; q < others.length; q++) { o = others[q]; if (o.i >= 0) drive(o, dt, q); }
    drawTraffic(dt);
  }
  function drive(o, dt, q) {
    var T = TYPES[o.type], amax = T.bus || T.truck ? 1.1 : 1.9, e = o.e, L = elen(e), v0 = ESP[e] / 3.6 * o.k * (T.bus || T.truck ? 0.88 : 1), acc, gap = 1e9, vl = 0, k, c, w, red = false, stopV = 1e9, line = 1e9, lead = null;
    function ahead(g, v, who) { var a = idm(o.v, v0, g, v, amax); if (a < acc) { acc = a; lead = who; } }
    if (!o.on) {
      /* ease off for bends */
      if (o.v > 6) { var s1 = o.s + 5, s2 = o.s + 11 + o.v * 0.5, s3 = s2 + 11 + o.v * 0.5; if (s3 < L) { var d3 = turnBetween(e, o.dir, s1, s2, s3), R = (s3 - s1) / 2 / Math.max(d3, 0.02); v0 = Math.min(v0, Math.max(4.5, Math.sqrt(3.2 * R))); } }
      if (!o.way && L - o.s < Math.max(34, o.v * 3.2) + inset(e, o.dir > 0 ? 1 : 0)) { settle(o); o.wait = 0; o.held = false; }
    } else if (o.way) v0 = Math.min(v0, o.way.vmax * (0.9 + 0.1 * o.k));
    acc = idm(o.v, v0, 1e9, 0, amax);
    w = o.way;
    if (!o.on) {
      var toWay = w ? L - w.ra - o.s : 1e9;
      if (w && w.vmax < 90) { var vm = w.vmax, need = (o.v * o.v - vm * vm) / 2 / Math.max(1, toWay); if (o.v > vm && need > 1.2) acc = Math.min(acc, -need); }
      /* the car ahead in this lane */
      var A = LANES.get(laneKey(e, o.dir, o.lane)), best = null;
      if (A) for (k = 0; k < A.length; k++) { c = A[k]; if (c !== o && (c.s > o.s || c.s === o.s && c.k > o.k) && (!best || c.s < best.s)) best = c; }
      if (best) ahead(best.s - o.s - (T.L + TYPES[best.type].L) / 2, best.v, best);
      if (o.was >= 0) { var A2 = LANES.get(laneKey(e, o.dir, o.was)), b2 = null; if (A2) for (k = 0; k < A2.length; k++) { c = A2[k]; if (c !== o && c.s > o.s && (!b2 || c.s < b2.s)) b2 = c; } if (b2 && b2 !== best) ahead(b2.s - o.s - (T.L + TYPES[b2.type].L) / 2, b2.v, b2); }
      changeLane(o, best, L, T);
      /* the junction */
      if (w) {
        var J = JS[w.J], ln = toWay + (vdeg(w.v) > 2 || w.a === w.b ? 0 : 1e9);
        if (J.sig && J.sig.groupOf.has(w.key)) {
          var st = sigState(J.sig, J.sig.groupOf.get(w.key), simTime); line = toWay - 3.9 - SBK[w.key] - T.L / 2; red = st === 0 || st === 1 && line > o.v * o.v / 6 && !(o.turn > 0 && o.wait > 2 && line < 2.5);        /* waiting to turn right: go once the others get amber */
        } else line = ln - 0.3 - T.L / 2;
        /* let in, but stopped short of the line all the same (the light changed, or the car ahead did not go): hand the turn back */
        if (o.en && line > -0.5 && (red && line > o.v * o.v / 6 || o.v < 0.3 && (o.idle = (o.idle || 0) + dt) > 2.5)) { drop(o.en); o.en = null; o.idle = 0; }
        if (o.v > 1) o.idle = 0;
        if (!o.en) {
          var brake = o.v * o.v / 5 + 5;
          if (line > 1e8 || line < brake || isEasy(w) && toWay < 30 + o.v * 3) {
            if (line < -2.5 && red) red = false;            /* already over the line when it changed */
            if (line > 1e8 || !(best && !(best.en && best.en.w.key === w.key)) && mayGo(o, w, toWay, T, red)) enter(o, w);
            else { o.held = true; if (!red) o.wait += o.v < 1 ? dt : 0; }
          }
          if (!o.en && line < 60 && line < 1e8 && (o.held || red)) ahead(Math.max(0.1, line + 1.9), 0, 'line');
        }
      }
      /* lights at a pedestrian crossing in mid street */
      var X = crossAt.get(e);
      if (X) for (k = 0; k < X.length; k++) { var dx = (o.dir > 0 ? X[k].s : L - X[k].s) - o.s - T.L / 2 - 2.6; if (dx > -1 && dx < 45 && (o.dir > 0 || !(EF[e] & 1))) { var xs = sigState(X[k].sig, 0, simTime); if (xs === 0 || xs === 1 && dx > o.v * o.v / 6) { red = true; ahead(dx + 1.9, 0, 'line'); } } }
    }
    /* cars in the junction, and just past it */
    if (w) {
      var me = o.on ? o.p : o.s - (L - w.ra), on = JS[w.J].on, mine = o.en ? o.en.seq : 0, takes = mine || isEasy(w);
      for (k = 0; k < on.length; k++) {
        var n = on[k], cw = n.w, cp = n.p; c = n.o; if (c === o) continue;
        var Z = meet(w, cw), half = (T.L + TYPES[c.type].L) / 2; if (!Z) continue;
        if (cw.key === w.key && cw.la === w.la) { if (cp > me && (cp < Z[3] + 1 || cw === w)) ahead(cp - me - half, c.v, c); continue; }
        if (JS[w.J].ring) { if (takes && (c.on || n.tail)) { var lag = placeOn(w, me, c); if (lag > 0) ahead(lag - half, c.v, c); } continue; }      /* roundabout: whoever is further on goes first */
        if (cw.b === w.b && cw.db === w.db && cw.lb === w.lb) {
          var rm = w.len - me, rc = cw.len - cp;
          if (takes && (rc < rm - 0.01 || Math.abs(rc - rm) <= 0.01 && n.seq < (mine || 1e15)) && cp > Z[2] - 16 - c.v * 3) {
            /* a zip: fall in behind it, gently while the two lanes are still apart */
            var apart = Z[0] - me - T.L / 2;
            if (apart > 0) { var az = idm(o.v, v0, Math.max(0.6, rm - rc - half - (cw.key === w.key ? 0 : 0.8)), c.v, amax); az = Math.max(az, -1.4 - 6 * clamp(1 - apart / (4 + o.v * 1.6), 0, 1)); if (az < acc) { acc = az; lead = c; } } else ahead(rm - rc - half, c.v, c);
          }
          continue;
        }
        if (mine && n.seq < mine && cp - TYPES[c.type].L / 2 < Z[3] && me + T.L / 2 < Z[0] + 0.6) ahead(Z[0] - me - T.L / 2 + 1.2, 0, c);
      }
      if (takes) {
        var B = LANES.get(laneKey(w.b, w.db, w.lb)), bb = null; if (B) for (k = 0; k < B.length; k++) if (B[k] !== o && !(B[k].tl && B[k].tl.w.J === w.J) && (!bb || B[k].s < bb.s)) bb = B[k];
        if (bb && me < w.len) ahead(w.len - me + bb.s - w.rb - (T.L + TYPES[bb.type].L) / 2, bb.v, bb);
      }
    }
    /* somebody standing half across the way: wait for them */
    if (w && (o.on || L - w.ra - o.s < 12) && o.still < 12) for (k = 0; k < others.length; k++) {
      c = others[k]; if (c === o || c.i < 0 || c.v > 1.2 || Math.abs(c.x - o.x) > 24 || Math.abs(c.z - o.z) > 24 || Math.abs(c.y - o.y) > 3 || (c.x - o.x) * Math.cos(o.h) - (c.z - o.z) * Math.sin(o.h) < 0) continue;
      var bg = bodyOn(o, T, c, 5 + o.v * 1.6); if (bg < 1e8) ahead(Math.max(0.1, bg - T.L / 2 + 0.6), 0, c);
    }
    /* the Sigma, wherever it is on the road ahead */
    var byCar = false, cd = Math.hypot(car.x - o.x, car.z - o.z);
    if (cd < 50 && Math.abs(car.y - o.y) < 3) {
      var g = pathTo(o, T, 6 + o.v * 2.6);
      if (g < 1e8) { var vc = Math.max(0, car.vx * Math.cos(car.h - o.h)); byCar = true; ahead(g - T.L / 2 - 2.2, vc, 'car'); }
      goRound(o, dt, g, L, T);
    } else if (o.pass) o.pass = 0;
    if (o.stun > 0) { o.stun -= dt; acc = Math.min(acc, -6); }
    o.red = red; o.lead = lead; acc = clamp(acc, -7.5, amax); o.braking = acc < -0.5 || o.v < 0.2 && acc <= 0;
    o.acc = acc; o.v = Math.max(0, o.v + acc * dt); if (o.v < 0.03 && acc <= 0) o.v = 0;
    /* a car that has stood for long, with no light, no Sigma and no queue to blame, is quietly taken away where nobody sees it */
    if (o.v < 0.2 && !red && !byCar && lead !== 'line') o.still += dt; else if (o.v > 1) o.still = 0; else if (lead === 'line' && !red) o.still += dt * 0.5;
    if (o.still > 22 && (cd > 90 || !inView(o))) { vanish(o); return; }
    /* move */
    var ds = o.v * dt;
    if (o.tl && (o.tl.p += ds) - o.tl.w.len > T.L / 2 + 1.5) { drop(o.tl); o.tl = null; }
    if (o.on) {
      o.p += ds; o.s += ds; o.en.p = o.p;
      if (o.p >= w.len) { drop(o.tl); o.tl = o.en; o.tl.tail = true; o.en = null; o.on = false; o.e = w.b; o.dir = w.db; o.s = w.rb + o.p - w.len; o.lane = w.lb; o.was = -1; o.lat = lanePos(w.b, w.db > 0 ? o.s : elen(w.b) - o.s, w.db, w.lb) * w.db; o.way = null; o.wait = 0; o.held = false; choose(o); }
    } else {
      o.s += ds;
      if (o.en) o.en.p = o.s - (L - w.ra);
      if (w && o.s >= L - w.ra) { if (!o.en) enter(o, w); o.on = true; o.p = o.s - (L - w.ra); }
      else if (o.s > L - 0.5) o.s = L - 0.5;
    }
    pose(o, dt, T, q);
  }
  function turnBetween(e, dir, a, b, c) { var L = elen(e), p = pointOn(e, dir > 0 ? a : L - a, 0), q = pointOn(e, dir > 0 ? b : L - b, 0), r = pointOn(e, dir > 0 ? c : L - c, 0), ux = q[0] - p[0], uz = q[1] - p[1], wx = r[0] - q[0], wz = r[1] - q[1]; return Math.abs(Math.atan2(ux * wz - uz * wx, ux * wx + uz * wz)); }
  /* the point d metres further on along this car's own way */
  function onward(o, d, out) {
    var w = o.way, L, s;
    if (!o.on) { L = elen(o.e); s = o.s + d; if (!w || s < L - w.ra) { s = Math.min(s, L); var p = pointOn(o.e, o.dir > 0 ? s : L - s, o.lat * o.dir); out[0] = p[0]; out[1] = p[1]; return out; } d = s - (L - w.ra); } else d += o.p;
    if (d >= w.len) return lanePoint(w.b, Math.min(elen(w.b), w.rb + d - w.len), w.db, w.lb, out);
    var i = wayAt(w, d), t = (d - w.C[i]) / ((w.C[i + 1] - w.C[i]) || 1); out[0] = lerp(w.P[i][0], w.P[i + 1][0], t); out[1] = lerp(w.P[i][1], w.P[i + 1][1], t); return out;
  }
  function wayAt(w, p) { var lo = 0, hi = w.P.length - 1; while (hi - lo > 1) { var m = (lo + hi) >> 1; if (w.C[m] <= p) lo = m; else hi = m; } return lo; }
  /* metres until this car's way runs into the body of car b */
  function bodyOn(o, T, b, far) {
    var c = Math.cos(b.h), s = -Math.sin(b.h), B = TYPES[b.type];
    for (var d = T.L / 2; d < far + T.L / 2; d += 1) { onward(o, d, tmpP); var dx = tmpP[0] - b.x, dz = tmpP[1] - b.z; if (Math.abs(dx * c + dz * s) < B.L / 2 + 0.15 && Math.abs(dx * s - dz * c) < (B.W + T.W) / 2 + 0.05) return d; }
    return 1e9;
  }
  /* metres until this car's way runs into the Sigma */
  function pathTo(o, T, far) {
    var c = Math.cos(car.h), s = -Math.sin(car.h);
    for (var d = 1; d < far + T.L / 2; d += 1.2) { onward(o, d, tmpP); var dx = tmpP[0] - car.x, dz = tmpP[1] - car.z; if (Math.abs(dx * c + dz * s) < 2.2 + 0.4 && Math.abs(dx * s - dz * c) < 0.82 + T.W / 2 + 0.2) return d; }
    return 1e9;
  }
  /* the Sigma is parked in the way: once the other side is clear, drive round it */
  function goRound(o, dt, g, L, T) {
    if (o.on) { return; }
    if (o.pass) { var bx = (car.x - o.x) * Math.cos(o.h) - (car.z - o.z) * Math.sin(o.h); if (bx < -T.L / 2 - 3.5 || Math.abs(car.vx) > 3) o.pass = 0; return; }
    if (g > 14 || Math.abs(car.vx) > 0.6 || o.v > 1.5) { o.nudge = 0; return; }
    o.nudge = (o.nudge || 0) + dt; if (o.nudge < 2.5 || L - o.s < 24 + (o.way ? o.way.ra : 0)) return;
    /* which side: away from the Sigma, over the centre line if need be */
    var rx = car.x - o.x, rz = car.z - o.z, left = -(rx * Math.sin(o.h) + rz * Math.cos(o.h)), room = hwAt(o.e, L / 2), to, lim = room - T.W / 2 - 0.2, lo = EF[o.e] & 1 ? -lim : -lim;
    var carLat = o.lat + left, a = carLat - 0.85 - T.W / 2 - 0.55, b = carLat + 0.85 + T.W / 2 + 0.55; to = b <= lim ? b : a >= lo ? a : null; if (to === null) return;
    if (to < T.W / 2 && !(EF[o.e] & 1)) for (var k = 0; k < others.length; k++) { var c = others[k]; if (c !== o && c.i >= 0 && !c.on && c.e === o.e && c.dir !== o.dir) { var d = L - c.s - o.s; if (d > -4 && d < 26 + c.v * 5) return; } }
    o.pass = 1; o.passLat = to;
  }
  function changeLane(o, best, L, T) {
    var n = (o.dir > 0 ? ELF[o.e] : ELB[o.e]) || 1; if (n < 2 || o.pass) return;
    var left = L - o.s, to = -1, want = o.opt ? laneFor(o.opt, o.lane, n) : o.lane; o.lc = Math.max(0, (o.lc || 0) - 0.016);
    if (want !== o.lane && left < 220) to = o.lane + (want > o.lane ? 1 : -1);
    else if (!o.lc && best && best.v < ESP[o.e] / 3.6 * 0.7 && best.s - o.s < 12 + o.v * 2 && left > 90) { to = o.lane ? o.lane - 1 : 1; o.lc = 0.5; }
    if (to < 0 || o.was >= 0 || o.tl || o.s < 22 || left - (o.way ? o.way.ra : inset(o.e, o.dir > 0 ? 1 : 0)) < 9 + o.v * 2.2 || o.v < 0.8) return;
    var A = LANES.get(laneKey(o.e, o.dir, to));
    if (A) for (var k = 0; k < A.length; k++) { var c = A[k], d = c.s - o.s, h = (T.L + TYPES[c.type].L) / 2; if (d >= 0 ? d < h + 2 + Math.max(0, o.v - c.v) * 1.6 : -d < h + 2.5 + Math.max(0, c.v - o.v) * 2) return; }
    if (Math.abs(car.x - o.x) < 14 && Math.abs(car.z - o.z) < 14) return;
    o.was = o.lane; o.lane = to; putLane(o, to); if (o.way && !o.en) o.way = null;
  }
  function inView(o) { var c = camera.position, dx = o.x - c.x, dz = o.z - c.z; camera.getWorldDirection(vtmp); return dx * vtmp.x + dz * vtmp.z > 0; }
  /* put the car on the road: place, heading, height and lean */
  function pose(o, dt, T, q) {
    var hx, hz, y, deck, nh, tx = o.x - (o.ox || 0), tz = o.z - (o.oz || 0);
    if (o.on) {
      var w = o.way, i = wayAt(w, o.p), t = clamp((o.p - w.C[i]) / ((w.C[i + 1] - w.C[i]) || 1), 0, 1), a = w.P[i], b = w.P[i + 1], i0 = Math.max(0, i - 1), i2 = Math.min(w.P.length - 1, i + 2);
      o.x = lerp(a[0], b[0], t); o.z = lerp(a[1], b[1], t); y = lerp(a[2], b[2], t);
      hx = lerp(b[0] - w.P[i0][0], w.P[i2][0] - a[0], t); hz = lerp(b[1] - w.P[i0][1], w.P[i2][1] - a[1], t);
      var near = o.p < w.len / 2 ? w.a : w.b; o.i = segAt(near, near === w.a ? (w.da > 0 ? elen(near) : 0) : (w.db > 0 ? 0 : elen(near))); deck = PB[o.i];
    } else {
      var L = elen(o.e), u = o.dir > 0 ? o.s : L - o.s, want = o.pass ? o.passLat : lanePos(o.e, u, o.dir, o.lane) * o.dir, dl = clamp(want - o.lat, -1, 1) * Math.min(1.5, 0.25 + o.v * 0.22) * dt; if (Math.abs(want - o.lat) < Math.abs(dl)) dl = want - o.lat;
      o.lat += dl; var p = pointOn(o.e, u, o.lat * o.dir); o.i = segAt(o.e, u); y = hAt(o.i, clamp((u - PL[o.i]) / ((PL[o.i + 1] - PL[o.i]) || 1), 0, 1)); deck = PB[o.i];
      o.x = p[0]; o.z = p[1]; hx = -p[3] * o.dir; hz = p[2] * o.dir;
      var sl = o.v > 0.3 ? dl / dt / o.v : 0, lx = p[2] * o.dir, lz = p[3] * o.dir; sl = clamp(sl, -0.3, 0.3); hx += lx * sl; hz += lz * sl;
    }
    /* joining a path a little to the side of it: ease over instead of hopping */
    if (o.ox === undefined || o.fresh) { o.ox = o.oz = 0; o.fresh = false; }
    else {
      var jx = tx - o.x, jz = tz - o.z, jd = Math.hypot(jx, jz), step = o.v * dt + 0.12;
      if (jd > step && jd < 9) { o.ox += jx * (1 - step / jd); o.oz += jz * (1 - step / jd); }
      var od = Math.hypot(o.ox, o.oz); if (od > 0) { var f = Math.max(0, od - Math.min(1.6, 0.2 + o.v * 0.25) * dt) / od; o.ox *= f; o.oz *= f; }
      o.x += o.ox; o.z += o.oz;
    }
    nh = Math.atan2(-hz, hx); o.h += Math.atan2(Math.sin(nh - o.h), Math.cos(nh - o.h)) * Math.min(1, dt * 12);
    var ax = T.L * 0.3, hf = y, hr = y, c = Math.cos(o.h), s = Math.sin(o.h);
    if (Math.abs(o.x - car.x) < 170 && Math.abs(o.z - car.z) < 170) {     /* close by, the wheels stand on the drawn road */
      if (roadField(o.x + c * ax, o.z - s * ax, deck) && Math.abs(FL.h - y) < 2.5) hf = FL.h;
      if (roadField(o.x - c * ax, o.z + s * ax, deck) && Math.abs(FL.h - y) < 2.5) hr = FL.h;
    } else { var g = PM[o.i] * (o.on ? 0 : o.dir) * ax; hf += g; hr -= g; }
    o.y = (hf + hr) / 2 + 0.01;
    var pt = Math.atan2(hf - hr, ax * 2) + clamp((o.acc || 0) * 0.004, -0.02, 0.014);
    o.pitch += (pt - o.pitch) * Math.min(1, dt * 6);
  }
