  /* ==========================================================
     v12 JUNCTIONS
     Every junction of three or more roads gets a real shape: its roads are sorted round it, and each corner
     between two neighbouring roads is rounded off with a kerb return (a circular kerb from one road's kerb to
     the next). The road surface fills the junction out to those kerbs, the footpaths of both roads stop where
     the kerb starts to curve and a corner piece of footpath follows the curve between them, so a footpath runs
     unbroken round the block. The junction surface takes its height from its roads: each road's mouth sits at
     exactly that road's height, the kerb returns run evenly from one road to the next, and the middle is the
     junction's own height, so there is never a step where a road meets a junction.
     ========================================================== */
  var JN = null;            /* per junction: null or { cx, cz, h, poly: [x,z,...], ph: [h,...], r, corners: [...] } */
  var TRIM = null;          /* per edge: footpath trims [start +side, start -side, end +side, end -side] */
  var TRIMM = null;         /* per edge: where the road itself starts and ends, clear of a junction's surface [start, end] */
  var JGRID = null;         /* junction ids by 64 m cell */
  /* height of a road at a distance along it from its junction end */
  function legH(L, d) {
    var a = ES[L.e], b = ES[L.e + 1] - 1, pl = clamp(L.atB ? PL[b] - d : d, 0, PL[b]);
    for (var m = a; m < b; m++) if (PL[m] <= pl && PL[m + 1] >= pl) { var f = (pl - PL[m]) / ((PL[m + 1] - PL[m]) || 1); return PH[m] + (PH[m + 1] - PH[m]) * f; }
    return L.atB ? PH[b] : PH[a];
  }
  /* height of the junction surface at (x,z), or NaN outside it: the fan of triangles from its middle to its rim */
  function jHeight(J, x, z) {
    var P = J.poly, H = J.ph, n = P.length / 2, cx = J.cx, cz = J.cz;
    for (var q = 0; q < n; q++) {
      var q2 = (q + 1) % n, ax = P[q * 2] - cx, az = P[q * 2 + 1] - cz, bx = P[q2 * 2] - cx, bz = P[q2 * 2 + 1] - cz, px = x - cx, pz = z - cz;
      var d = ax * bz - az * bx;
      if (Math.abs(d) < 1e-9) continue;
      var u = (px * bz - pz * bx) / d, w = (ax * pz - az * px) / d;
      if (u >= -1e-6 && w >= -1e-6 && u + w <= 1 + 1e-6) return J.h + (H[q] - J.h) * u + (H[q2] - J.h) * w;
    }
    return NaN;
  }
  function jPlane(J, x, z) { var h = jHeight(J, x, z); return h === h ? h : J.h; }
  function junctionShapes() {
    var v, i, k;
    JN = new Array(NV); TRIM = new Float32Array(NE * 4); TRIMM = new Float32Array(NE * 2);
    for (var e = 0; e < NE; e++) for (k = 0; k < 4; k++) TRIM[e * 4 + k] = 0;
    for (v = 0; v < NV; v++) {
      var dg = VAS[v + 1] - VAS[v];
      if (dg < 3) continue;
      var cx = VX[v], cz = VZ[v], legs = [];
      for (i = VAS[v]; i < VAS[v + 1]; i++) {
        var ee = VAI[i] >> 1, atB = VAI[i] & 1, a = ES[ee], b = ES[ee + 1] - 1, len = PL[b];
        /* direction leaving the junction, taken a few metres out so a kink at the end does not swing it */
        var look = Math.min(6, len * 0.5), p = atB ? b : a, step = atB ? -1 : 1, q = p;
        while (q + step >= a && q + step <= b && Math.abs(PL[q] - PL[p]) < look) q += step;
        var dx = PX[q] - cx, dz = PZ[q] - cz, dl = Math.hypot(dx, dz);
        if (dl < 0.01) continue;
        legs.push({ e: ee, atB: atB, dx: dx / dl, dz: dz / dl, th: Math.atan2(dz, dx), h: EW[ee] / 2, len: len, cl: ECL[ee], bridge: (EF[ee] & 2) !== 0 });
      }
      if (legs.length < 3) continue;
      legs.sort(function (p1, p2) { return p1.th - p2.th; });
      var n = legs.length, base = 0;
      legs.forEach(function (L) { base = Math.max(base, L.h); });
      legs.forEach(function (L) { L.trimL = base + 0.5; L.trimR = base + 0.5; });
      var corners = [];
      for (k = 0; k < n; k++) {
        var A = legs[k], B = legs[(k + 1) % n], gap = B.th - A.th;
        if (gap <= 0) gap += Math.PI * 2;
        if (gap > Math.PI * 0.94 || gap < 0.35) continue;    /* nearly straight on, or a very sharp fork: no kerb return */
        /* A's kerb on the side facing B, and B's kerb on the side facing A */
        var nAx = -A.dz, nAz = A.dx, nBx = B.dz, nBz = -B.dx;
        var p1x = cx + nAx * A.h, p1z = cz + nAz * A.h, p2x = cx + nBx * B.h, p2z = cz + nBz * B.h;
        var den = A.dx * B.dz - A.dz * B.dx;
        if (Math.abs(den) < 1e-4) continue;
        var t = ((p2x - p1x) * B.dz - (p2z - p1z) * B.dx) / den, s = ((p2x - p1x) * A.dz - (p2z - p1z) * A.dx) / den;
        if (t < -1 || s < -1 || t > 25 || s > 25) continue;
        var kx = p1x + A.dx * t, kz = p1z + A.dz * t;
        var R = Math.max(A.cl, B.cl) >= 5 ? 4.5 : 7, half = gap / 2, tl = R / Math.tan(half);
        /* keep the curve on the roads: shrink it if a road is too short for it */
        var room = Math.min(A.len, B.len) * 0.42 - Math.max(t, s);
        if (tl > room) { tl = Math.max(0.5, room); R = tl * Math.tan(half); }
        if (R < 1) continue;
        var ax = kx + A.dx * tl, az = kz + A.dz * tl, bx = kx + B.dx * tl, bz = kz + B.dz * tl;
        var bsx = A.dx + B.dx, bsz = A.dz + B.dz, bl = Math.hypot(bsx, bsz) || 1, od = R / Math.sin(half);
        var ox = kx + bsx / bl * od, oz = kz + bsz / bl * od;
        A.trimL = Math.max(0, t + tl); B.trimR = Math.max(0, s + tl);
        var a0 = Math.atan2(az - oz, ax - ox), a1 = Math.atan2(bz - oz, bx - ox), da = a1 - a0;
        while (da > Math.PI) da -= Math.PI * 2; while (da < -Math.PI) da += Math.PI * 2;
        corners.push({ k: k, ox: ox, oz: oz, R: R, a0: a0, da: da, ax: ax, az: az, bx: bx, bz: bz, eA: A.e, eB: B.e,
                       sw: (ESW[A.e] || ESW[B.e]) && !A.bridge && !B.bridge });
      }
      /* the junction surface: round the roads in order, each road's mouth then the kerb return to the next.
         Heights: a mouth is at its road's height there; a kerb return runs evenly between the two roads. */
      var poly = [], ph = [], r = 0;
      /* each road's mouth is square across it, at the further of its two kerb-return starts; along the nearer
         side the kerb runs straight from the mouth to where its return begins */
      legs.forEach(function (L) { L.trimM = Math.max(L.trimL, L.trimR); L.hM = legH(L, L.trimM); L.hL = legH(L, L.trimL); L.hR = legH(L, L.trimR); });
      function kerbPt(L, side, d) { var nx = -L.dz * side, nz = L.dx * side; return [cx + nx * L.h + L.dx * d, cz + nz * L.h + L.dz * d]; }
      for (k = 0; k < n; k++) {
        var L = legs[k], Lnext = legs[(k + 1) % n], pR = kerbPt(L, -1, L.trimM), pL = kerbPt(L, 1, L.trimM);
        poly.push(pR[0], pR[1]); ph.push(L.hM);
        poly.push(pL[0], pL[1]); ph.push(L.hM);
        if (L.trimL < L.trimM - 0.05) { var pa = kerbPt(L, 1, L.trimL); poly.push(pa[0], pa[1]); ph.push(L.hL); }
        var cn = null;
        for (var q2 = 0; q2 < corners.length; q2++) if (corners[q2].k === k) cn = corners[q2];
        if (cn) {
          cn.hA = L.hL; cn.hB = Lnext.hR;
          var steps = Math.max(2, Math.ceil(Math.abs(cn.da) / 0.2));
          for (var st = 1; st < steps; st++) { var an = cn.a0 + cn.da * st / steps; poly.push(cn.ox + Math.cos(an) * cn.R, cn.oz + Math.sin(an) * cn.R); ph.push(cn.hA + (cn.hB - cn.hA) * st / steps); }
        }
        if (Lnext.trimR < Lnext.trimM - 0.05) { var pb = kerbPt(Lnext, -1, Lnext.trimR); poly.push(pb[0], pb[1]); ph.push(Lnext.hR); }
      }
      for (i = 0; i < poly.length; i += 2) r = Math.max(r, Math.hypot(poly[i] - cx, poly[i + 1] - cz));
      /* footpath trims, stored by edge end and by side of the edge's own normal (PNX, PNZ) */
      legs.forEach(function (L) {
        /* leaving the junction along the edge (it starts here): the side toward the next road CCW is -PN */
        var plus = L.atB ? L.trimL : L.trimR, minus = L.atB ? L.trimR : L.trimL, o = L.e * 4 + (L.atB ? 2 : 0);
        TRIM[o] = Math.max(TRIM[o], plus); TRIM[o + 1] = Math.max(TRIM[o + 1], minus);
        if (!L.bridge) TRIMM[L.e * 2 + L.atB] = Math.max(TRIMM[L.e * 2 + L.atB], L.trimM);
      });
      JN[v] = { cx: cx, cz: cz, h: VH[v], poly: poly, ph: ph, r: r, corners: corners, legs: legs };
    }
    /* inside a junction each road's own line runs straight from the junction's height to its mouth, as the
       junction surface does, so the road never shows through the junction or hangs below it */
    for (v = 0; v < NV; v++) {
      var J = JN[v];
      if (!J) continue;
      J.legs.forEach(function (L) {
        if (L.bridge) return;
        var a = ES[L.e], b = ES[L.e + 1] - 1, dM = L.trimM, hM = L.hM;
        if (dM < 0.5) return;
        for (var m = a; m <= b; m++) {
          var dist = L.atB ? PL[b] - PL[m] : PL[m];
          if (dist >= dM) continue;
          PH[m] = J.h + (hM - J.h) * dist / dM;
        }
      });
    }
    /* a grid to find junctions near a point */
    JGRID = new Map();
    for (v = 0; v < NV; v++) {
      if (!JN[v]) continue;
      var J2 = JN[v], x0 = ((J2.cx - J2.r - 2 + HALF) / GC) | 0, x1 = ((J2.cx + J2.r + 2 + HALF) / GC) | 0, z0 = ((J2.cz - J2.r - 2 + HALF) / GC) | 0, z1 = ((J2.cz + J2.r + 2 + HALF) / GC) | 0;
      for (var gz2 = z0; gz2 <= z1; gz2++) for (var gx2 = x0; gx2 <= x1; gx2++) { var key = gz2 * GN + gx2; if (!JGRID.has(key)) JGRID.set(key, []); JGRID.get(key).push(v); }
    }
  }
  function pipFlat(P, x, z) {
    var inside = false;
    for (var i = 0, j = P.length - 2; i < P.length; j = i, i += 2) {
      var xi = P[i], zi = P[i + 1], xj = P[j], zj = P[j + 1];
      if ((zi > z) !== (zj > z) && x < (xj - xi) * (z - zi) / (zj - zi) + xi) inside = !inside;
    }
    return inside;
  }
  /* what surface of a junction is at (x,z): 0 none, 1 roadway (JQ.h), 2 corner footpath (JQ.h is its top) */
  var JQ = { h: 0, v: -1 };
  function junctionAt(x, z, refY) {
    if (!JGRID) return 0;
    var list = JGRID.get((((z + HALF) / GC) | 0) * GN + (((x + HALF) / GC) | 0));
    if (!list) return 0;
    var found = 0;
    for (var k = 0; k < list.length; k++) {
      var J = JN[list[k]];
      if (Math.abs(x - J.cx) > J.r + 2 || Math.abs(z - J.cz) > J.r + 2) continue;
      var h = jHeight(J, x, z);
      if (h === h) {
        if (refY !== null && refY !== undefined && Math.abs(h - refY) > 4) continue;
        JQ.h = h; JQ.v = list[k]; return 1;
      }
      if (refY !== null && refY !== undefined && Math.abs(J.h - refY) > 4) continue;
      for (var c = 0; c < J.corners.length; c++) {
        var C = J.corners[c];
        if (!C.sw) continue;
        var d = Math.hypot(x - C.ox, z - C.oz);
        if (d > C.R || d < C.R - SWW - 0.1) continue;
        var an = Math.atan2(z - C.oz, x - C.ox) - C.a0;
        while (an > Math.PI) an -= Math.PI * 2; while (an < -Math.PI) an += Math.PI * 2;
        if (C.da > 0 ? an >= 0 && an <= C.da : an <= 0 && an >= C.da) { JQ.h = C.hA + (C.hB - C.hA) * an / C.da + KERB; JQ.v = list[k]; found = 2; }
      }
    }
    return found;
  }
