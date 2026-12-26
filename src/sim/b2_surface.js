  /* ==========================================================
     v13 THE ROAD SURFACE
     Streets are no longer strips laid over each other. tools/roads14.py merges them, ahead of time, into one shape
     per 256 m tile (surface.txt): road, footpath, traffic island, land and bridge deck, which share the very same edge
     points. The page only triangulates them, cuts them on a grid and gives every point a height from one smooth
     function (roadField), so there is nothing to overlap, step or leave a gap, and the car drives on what is drawn.
     ========================================================== */
  var ROAD = 0, PATH = 1, ISLE = 2, LAND = 4, DECK = 5;
  var SRF = null, SRFT = new Map(), VGRID = null;
  function parseSurface(buf) {
    var h = unpack(buf), TK = h.get('TK'), TF = h.get('TF'), k, f, r;
    SRF = { at: new Map(), FC: h.get('FC'), FR: h.get('FR'), RN: h.get('RN'), X: h.get('X'), Z: h.get('Z'), OFF: h.get('OFF'), n: TK.length };
    var fo = 0, ro = 0, po = 0;
    for (k = 0; k < TK.length; k++) {
      SRF.at.set(TK[k], [fo, TF[k], ro, po]);
      for (f = 0; f < TF[k]; f++) { for (r = 0; r < SRF.FR[fo + f]; r++) po += SRF.RN[ro + r]; ro += SRF.FR[fo + f]; }
      fo += TF[k];
    }
    VGRID = new Map();
    for (var v = 0; v < NV; v++) {
      if (!VJR[v]) continue;
      var R = VJO[v], x0 = ((VX[v] - R + HALF) / GC) | 0, x1 = ((VX[v] + R + HALF) / GC) | 0, z0 = ((VZ[v] - R + HALF) / GC) | 0, z1 = ((VZ[v] + R + HALF) / GC) | 0;
      for (var gz = z0; gz <= z1; gz++) for (var gx = x0; gx <= x1; gx++) { var key = gz * GN + gx, L = VGRID.get(key); if (!L) VGRID.set(key, L = []); L.push(v); }
    }
  }
  /* one tile's shapes: faces [{ c, rings: [[x, z, ...]] }] in tile metres, and their edges bucketed by 4 m rows for point tests */
  function surfTile(t) {
    var T = SRFT.get(t);
    if (T !== undefined) return T;
    if (SRFT.size > 500) SRFT.clear();
    var at = SRF.at.get(t);
    if (!at) { SRFT.set(t, null); return null; }
    T = { faces: [], rows: {} };
    var ro = at[2], po = at[3], px = 0, pz = 0;
    for (var f = 0; f < at[1]; f++) {
      var F = { c: SRF.FC[at[0] + f], rings: [] }, nr = SRF.FR[at[0] + f];
      var B = F.c === LAND ? null : (T.rows[F.c] = T.rows[F.c] || new Array(64));
      for (var r = 0; r < nr; r++) {
        var n = SRF.RN[ro++], P = new Float64Array(n * 2), i;
        for (i = 0; i < n; i++, po++) { px += SRF.X[po]; pz += SRF.Z[po]; P[i * 2] = px / 100; P[i * 2 + 1] = pz / 100; }
        F.rings.push(P);
        if (B) for (i = 0; i < n; i++) {
          var j = (i + 1) % n, az = P[i * 2 + 1], bz = P[j * 2 + 1];
          if (az === bz) continue;
          var r0 = clamp((Math.min(az, bz) / 4) | 0, 0, 63), r1 = clamp((Math.max(az, bz) / 4) | 0, 0, 63);
          for (var q = r0; q <= r1; q++) (B[q] = B[q] || []).push(P[i * 2], az, P[j * 2], bz);
        }
      }
      T.faces.push(F);
    }
    T.deck = !!(T.rows[DECK] || T.rows[DECK + 1] || T.rows[DECK + 2]);
    SRFT.set(t, T); return T;
  }
  function anyDeck(x, z) { var T = tileAt(x, z); return !!T && T.deck && (onDeck(x, z, 1) || onDeck(x, z, 2) || onDeck(x, z, 3)); }
  function inRows(B, x, z) {
    if (!B) return false;
    var L = B[clamp((z / 4) | 0, 0, 63)], inside = false;
    if (L) for (var i = 0; i < L.length; i += 4) if ((L[i + 1] > z) !== (L[i + 3] > z) && x < (L[i + 2] - L[i]) * (z - L[i + 1]) / (L[i + 3] - L[i + 1]) + L[i]) inside = !inside;
    return inside;
  }
  var lastT = -1, lastTV = null;
  function tileAt(x, z) {
    var ix = ((x + HALF) / 256) | 0, iz = ((z + HALF) / 256) | 0;
    if (ix < 0 || iz < 0 || ix >= 240 || iz >= 240) return null;
    var t = iz * 240 + ix; if (t !== lastT) { lastTV = surfTile(t); lastT = t; }
    return lastTV;
  }
  /* what lies on the ground at (x,z): ROAD, PATH, ISLE or LAND */
  function codeAt(x, z) {
    var T = tileAt(x, z);
    if (!T) return LAND;
    var lx = (x + HALF) % 256, lz = (z + HALF) % 256;
    return inRows(T.rows[0], lx, lz) ? ROAD : inRows(T.rows[1], lx, lz) ? PATH : inRows(T.rows[2], lx, lz) ? ISLE : LAND;
  }
  function onDeck(x, z, level) { var T = tileAt(x, z); return !!T && inRows(T.rows[DECK + level - 1], (x + HALF) % 256, (z + HALF) % 256); }
  /* is (x,z), or anything within pad of it, road, footpath or island? (keeps trees, houses and lamps off them) */
  function onRoadArea(x, z, pad) {
    for (var lv = 1; lv < 4; lv++) if (onDeck(x, z, lv) || pad > 0 && (onDeck(x + pad * 2, z, lv) || onDeck(x - pad * 2, z, lv) || onDeck(x, z + pad * 2, lv) || onDeck(x, z - pad * 2, lv))) return true;      /* nothing grows up through a bridge */
    if (codeAt(x, z) !== LAND) return pad >= 0 || (codeAt(x + pad, z) !== LAND && codeAt(x - pad, z) !== LAND && codeAt(x, z + pad) !== LAND && codeAt(x, z - pad) !== LAND);
    if (pad <= 0) return false;
    for (var k = 0; k < 8; k++) if (codeAt(x + Math.cos(k * 0.7854) * pad, z + Math.sin(k * 0.7854) * pad) !== LAND) return true;
    return false;
  }

  /* ---------- the height of the roads as one smooth function of place ----------
     Each street near (x,z) offers the height of its nearest point; they are blended, the nearest counting by far the most.
     In a junction the blend gives way to the junction's own tilted plane. FL.q is how far (x,z) is outside the nearest
     road and its footpath, FL.o how much of the road alongside has a footpath. */
  var FL = { h: 0, q: 1e9, o: 0, e: -1, d: 1e9 }, FR = 62;
  var fE = new Int32Array(256), fD = new Float64Array(256), fH = new Float64Array(256), fS = new Float64Array(256), fI = new Int32Array(256), fT = new Float64Array(256), fSlot = null, fStamp = null, fId = 0;
  /* the pieces of road within reach of each 16 m square, gathered once and kept: the height is asked for all over a tile as it is built */
  var NSEG = new Map(), nsK = -1, nsV = null;
  function nearSegs(x, z, deck, R) {
    var sx = ((x + HALF) / 16) | 0, sz = ((z + HALF) / 16) | 0, key = (sz * 4096 + sx) * 4 + deck;
    if (key === nsK) return nsV;
    var V = NSEG.get(key);
    if (!V) {
      if (NSEG.size > 9000) NSEG.clear();
      var mx = (sx + 0.5) * 16 - HALF, mz = (sz + 0.5) * 16 - HALF, RR = R + 11.4, I = [], D = [], id = ++fId;
      if (!sSeen) sSeen = new Uint32Array(PX.length);
      var x0 = Math.max(0, ((mx - RR + HALF) / GC) | 0), x1 = Math.min(GN - 1, ((mx + RR + HALF) / GC) | 0), z0 = Math.max(0, ((mz - RR + HALF) / GC) | 0), z1 = Math.min(GN - 1, ((mz + RR + HALF) / GC) | 0);
      for (var cz = z0; cz <= z1; cz++) for (var cx = x0; cx <= x1; cx++) for (var c = cz * GN + cx, k = CS[c]; k < CS[c + 1]; k++) {
        var i = CI[k]; if (PB[i] !== deck || sSeen[i] === id) continue; sSeen[i] = id;
        var ax = PX[i], az = PZ[i], dx = PX[i + 1] - ax, dz = PZ[i + 1] - az, l2 = 1 / (dx * dx + dz * dz || 1), t = clamp(((mx - ax) * dx + (mz - az) * dz) * l2, 0, 1), ex = ax + dx * t - mx, ez = az + dz * t - mz;
        if (ex * ex + ez * ez < RR * RR) { I.push(i); D.push(ax, az, dx, dz, l2); }
      }
      V = { i: new Int32Array(I), d: new Float64Array(D) }; NSEG.set(key, V);
    }
    nsK = key; nsV = V; return V;
  }
  var sSeen = null;
  function roadField(x, z, deck) {
    if (!fSlot) { fSlot = new Int32Array(NLEG); fStamp = new Uint32Array(NLEG); }
    var id = ++fId, n = 0, R = deck ? 24 : FR, R2 = R * R, k, q;
    var P = nearSegs(x, z, deck, R), D = P.d, I = P.i, i, t, e, s, ex, ez, dx, dz;
    for (k = 0, q = 0; k < I.length; k++, q += 5) {
      ex = D[q] - x; ez = D[q + 1] - z; dx = D[q + 2]; dz = D[q + 3]; t = -(ex * dx + ez * dz) * D[q + 4];
      t = t < 0 ? 0 : t > 1 ? 1 : t;
      ex += dx * t; ez += dz * t; var d = ex * ex + ez * ez;
      if (d >= R2) continue;
      e = PLG[I[k]];
      if (fStamp[e] !== id) { if (n === 256) continue; fStamp[e] = id; s = fSlot[e] = n++; fE[s] = PE[I[k]]; fD[s] = 1e18; }
      else s = fSlot[e];
      if (d < fD[s]) { fD[s] = d; fI[s] = k; fT[s] = t; }
    }
    for (s = 0; s < n; s++) {
      k = fI[s]; i = I[k]; q = k * 5; t = fT[s]; e = fE[s]; dx = D[q + 2]; dz = D[q + 3]; ex = D[q] + dx * t - x; ez = D[q + 1] + dz * t - z;
      var h0 = hAt(i, t), sd = PNX[i] * -ex + PNZ[i] * -ez, lm = EW[e] * 0.5 + 3;
      /* past the end of a street its height carries on at the same slope, so streets that meet blend without a dip */
      if (t === 0 || t === 1) h0 += PM[t ? i + 1 : i] * clamp(-(ex * dx + ez * dz) * Math.sqrt(D[q + 4]), -14, 14);
      fS[s] = sd; fH[s] = h0 + (PT[i] + (PT[i + 1] - PT[i]) * t) * clamp(sd, -lm, lm);
    }
    FL.q = 1e9; FL.e = -1; FL.d = 1e9; FL.o = 0; FL.h = 0;
    if (!n) return false;
    var qm = 1e9, q2 = 1e9, near = 0, next = -1;
    for (k = 0; k < n; k++) {
      var dd = Math.sqrt(fD[k]), sw = ESW[fE[k]] & (fS[k] > 0 ? 1 : 2) ? 1 : 0, qq = dd - EW[fE[k]] * 0.5 - (sw ? SWW : 0);
      if (qq < qm) { q2 = qm; next = near; qm = qq; near = k; FL.e = fE[k]; FL.d = dd; } else if (qq < q2) { q2 = qq; next = k; }
    }
    var own = 1 - sstep(0.4, 4, qm), L = deck ? null : VGRID.get((((z + HALF) / GC) | 0) * GN + (((x + HALF) / GC) | 0)), h = fieldFrom(near, n, own, L, x, z, R, false);
    /* halfway between two roads the answer passes smoothly from one to the other */
    if (!deck && n > 1 && q2 - qm < 1.5 && fieldCut) h += (fieldFrom(next, n, own, L, x, z, R, true) - h) * 0.5 * (1 - sstep(0, 1.5, q2 - qm));
    FL.q = qm; FL.h = h;
    return true;
  }
  /* the height as road `near` sees it: on the road itself, a street on another level (an embankment, a ramp beside it) has no say */
  var fieldCut = false;
  function fieldFrom(near, n, own, L, x, z, R, again) {
    var W = 0, H = 0, O = 0, hn = fH[near], en = fE[near], k; fieldCut = false;
    for (k = 0; k < n; k++) {
      var w = 1 - Math.sqrt(fD[k]) / R, u = fD[k] + 0.5; w = w * w / (u * u * u);
      if (own > 0 && k !== near) { var c = sstep(0.5, 1.4, Math.abs(fH[k] - hn)); if (c > 0) { w *= 1 - own * c; fieldCut = true; } }
      W += w; H += w * fH[k]; O += w * (ESW[fE[k]] & (fS[k] > 0 ? 1 : 2) ? 1 : 0);
    }
    H /= W; if (!again) FL.o = O / W;
    if (L) {
      var ws = 0, hs = 0, wm = 0;
      for (k = 0; k < L.length; k++) {
        var v = L[k], jx = x - VX[v], jz = z - VZ[v], jd = Math.sqrt(jx * jx + jz * jz), jr = VJR[v];
        if (jd >= VJO[v]) continue;
        var jh = VH[v] + VGX[v] * jx + VGZ[v] * jz, jw = 1 - sstep(jr, VJO[v], jd), mine = !VDK[v] || EA[en] === v || EB[en] === v, cut = own * (mine ? sstep(0.7, 1.6, Math.abs(jh - H)) : sstep(0.15, 0.6, Math.abs(jh - H)));
        if (cut > 0) { jw *= 1 - cut; fieldCut = true; } if (jw <= 0) continue;
        ws += jw; hs += jw * jh; if (jw > wm) wm = jw;
      }
      if (ws > 1e-6) H += (hs / ws - H) * wm;
    }
    return H;
  }
  /* the land: level with the road (or its footpath) beside it, then easing out to the natural ground */
  function terrainH(x, z) {
    var h = openLand(x, z), T = tileAt(x, z);
    /* under a bridge the ground is dug clear of the deck */
    if (T && T.deck) for (var lv = 1; lv < 4; lv++) if (onDeck(x, z, lv)) { var q = FL.q, o = FL.o; roadField(x, z, lv); h = Math.min(h, FL.h - 1.4); FL.q = q; FL.o = o; }
    return h;
  }
  function openLand(x, z) {
    var b = demH(x, z);
    if (!roadField(x, z, 0)) return b;
    var h = FL.h, B = clamp(2.2 * Math.abs(h - b), 6, 40), f = sstep(1.2, 1.2 + B, FL.q);
    if (f >= 1) return b;
    /* the edge of the search window fades out as well, so the land never jumps where a road drops out of range */
    f = Math.max(f, sstep(44, 58, FL.q));
    return (h - 0.03 + FL.o * (KERB - 0.01)) * (1 - f) + b * f;
  }
  /* the height of whatever is drawn on the ground at (x,z) */
  function groundTop(x, z) {
    var c = codeAt(x, z);
    if (c === LAND) return padAdjust(x, z, terrainH(x, z));
    roadField(x, z, 0); return FL.h + (c === ROAD ? 0 : KERB);
  }
  var G = { onRoad: false, e: -1, surf: 0 };
  function carGround(x, z, refY) {
    var c = codeAt(x, z), h, e = -1;
    var T = tileAt(x, z), hd = 0, ed = -1, far = 1e9, walkD = false;
    if (T) for (var lv = 1; lv < 4; lv++) {
      if (!T.rows[DECK + lv - 1] || !onDeck(x, z, lv) || !roadField(x, z, lv)) continue;
      var off = refY === null || refY === undefined ? 0 : Math.abs(FL.h - refY);
      if (off < far) { far = off; hd = FL.h; ed = FL.e; walkD = ESW[ed] && FL.d > EW[ed] / 2; }
    }
    if (ed >= 0) {
      h = groundTop(x, z);
      if (refY !== null && refY !== undefined && Math.abs(hd - refY) <= Math.abs(h - refY) || c === LAND && !(refY < hd - 2.5)) { G.onRoad = !walkD; G.e = walkD ? -1 : ed; G.surf = walkD ? 1 : 0; return walkD ? hd + KERB : hd; }
    }
    if (c === LAND) { G.onRoad = false; G.e = -1; G.surf = 2; return padAdjust(x, z, terrainH(x, z)); }
    roadField(x, z, 0); e = FL.e;
    G.onRoad = c === ROAD; G.e = c === ROAD ? e : -1; G.surf = c === ROAD ? 0 : 1;
    return FL.h + (c === ROAD ? 0 : KERB);
  }

  /* ---------- cutting shapes on a grid ----------
     Each shape is triangulated once, then its triangles are cut along the grid lines. Cut points on a shared edge are
     worked out the same way from both sides, so neighbouring pieces and neighbouring shapes meet exactly. */
  function cutAxis(P, ax, lo, hi, out) {
    /* keep the part of convex polygon P (flat x,z list) with lo <= P[ax] <= hi */
    var A = P, B, i, j, n, pass, lim, sg;
    for (pass = 0; pass < 2; pass++) {
      B = pass ? out : []; if (pass) out.length = 0; lim = pass ? hi : lo; sg = pass ? -1 : 1; n = A.length;
      for (i = 0; i < n; i += 2) {
        j = (i + 2) % n;
        var da = (A[i + ax] - lim) * sg, db = (A[j + ax] - lim) * sg;
        if (da >= 0) B.push(A[i], A[i + 1]);
        if (da > 0 && db < 0 || da < 0 && db > 0) {
          var a = i, b = j; if (A[i] > A[j] || A[i] === A[j] && A[i + 1] > A[j + 1]) { a = j; b = i; }
          var t = (lim - A[a + ax]) / (A[b + ax] - A[a + ax]), o = A[a + 1 - ax] + (A[b + 1 - ax] - A[a + 1 - ax]) * t;
          if (ax) B.push(o, lim); else B.push(lim, o);
        }
      }
      A = B; if (!A.length) { out.length = 0; return out; }
    }
    return out;
  }
  var ca0 = [], ca1 = [];
  /* calls emit(gx, gz, polygon) for every piece of a face */
  function cutFace(F, cell, emit) {
    var contour = [], holes = [], all = [], r, i, P;
    for (r = 0; r < F.rings.length; r++) {
      P = F.rings[r]; var L = r ? [] : contour;
      for (i = 0; i < P.length; i += 2) { L.push(new THREE.Vector2(P[i], P[i + 1])); all.push(P[i], P[i + 1]); }
      if (r) holes.push(L);
    }
    var tris = THREE.ShapeUtils.triangulateShape(contour, holes), top = Math.round(256 / cell) - 1;
    for (i = 0; i < tris.length; i++) {
      var a = tris[i][0] * 2, b = tris[i][1] * 2, c = tris[i][2] * 2, T = [all[a], all[a + 1], all[b], all[b + 1], all[c], all[c + 1]];
      var ar = (T[2] - T[0]) * (T[5] - T[1]) - (T[4] - T[0]) * (T[3] - T[1]);
      if (Math.abs(ar) < 1e-7) continue;
      if (ar > 0) { var s = T[2]; T[2] = T[4]; T[4] = s; s = T[3]; T[3] = T[5]; T[5] = s; }   /* wound to face up */
      var x0 = clamp(Math.floor(Math.min(T[0], T[2], T[4]) / cell), 0, top), x1 = clamp(Math.ceil(Math.max(T[0], T[2], T[4]) / cell) - 1, 0, top);
      for (var gx = x0; gx <= x1; gx++) {
        var C0 = x0 === x1 ? T : cutAxis(T, 0, gx * cell, (gx + 1) * cell, ca0);
        if (C0.length < 6) continue;
        var mn = 1e9, mx = -1e9; for (var q = 1; q < C0.length; q += 2) { if (C0[q] < mn) mn = C0[q]; if (C0[q] > mx) mx = C0[q]; }
        var z0 = clamp(Math.floor(mn / cell), 0, top), z1 = clamp(Math.ceil(mx / cell) - 1, 0, top);
        for (var gz = z0; gz <= z1; gz++) { var D = z0 === z1 ? C0 : cutAxis(C0, 1, gz * cell, (gz + 1) * cell, ca1); if (D.length >= 6) emit(gx, gz, D); }
      }
    }
  }
  /* the points where segment a-b crosses the grid, both ends included, as fractions */
  function cutSeg(ax, az, bx, bz, cell) {
    var t = [0, 1], k, k0, k1;
    k0 = Math.floor(Math.min(ax, bx) / cell) + 1; k1 = Math.ceil(Math.max(ax, bx) / cell) - 1; for (k = k0; k <= k1; k++) t.push((k * cell - ax) / (bx - ax));
    k0 = Math.floor(Math.min(az, bz) / cell) + 1; k1 = Math.ceil(Math.max(az, bz) / cell) - 1; for (k = k0; k <= k1; k++) t.push((k * cell - az) / (bz - az));
    if (t.length > 2) t.sort(function (p, q) { return p - q; });
    return t;
  }
  function Geo() { this.p = []; this.n = []; this.c = []; this.i = []; this.m = null; }
  /* share points within one face group; h(x,z) gives the height, once per point */
  function weld(geo, x0, z0, height, col, normal) {
    var map = new Map();
    return function (lx, lz) {
      var key = Math.round(lx * 500) * 131072 + Math.round(lz * 500), k = map.get(key);
      if (k !== undefined) return k;
      k = geo.p.length / 3; map.set(key, k);
      var x = x0 + lx, z = z0 + lz, y = height(x, z, lx, lz), nn = normal(lx, lz);
      geo.p.push(x, y, z); geo.n.push(nn[0], nn[1], nn[2]); if (col) col(geo, x, z, y);
      return k;
    };
  }
  function geoMesh(geo, mat, group, shadow, csize) {
    if (!geo.i.length) return null;
    var g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(geo.p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(geo.n, 3));
    if (geo.c.length) g.setAttribute('color', new THREE.Float32BufferAttribute(geo.c, csize || 3));
    g.setIndex(geo.i);
    var m = new THREE.Mesh(g, mat); m.receiveShadow = shadow; group.add(m); return m;
  }
  var lvl = 1;
  function deckH(x, z) { roadField(x, z, lvl); return FL.h; }

  /* ---------- the walls along a bridge ----------
     A wall stands along the edge of a deck, but never where a road carries on: not across the end of the bridge, and not
     where a ramp or another carriageway joins it, on whatever level that is drawn. The drawing and the collisions both use
     these pieces, so what looks open is open. */
  function carriesOn(x, z, h) {
    var c = clamp(((z + HALF) / GC) | 0, 0, GN - 1) * GN + clamp(((x + HALF) / GC) | 0, 0, GN - 1);
    for (var k = CS[c]; k < CS[c + 1]; k++) {
      var i = CI[k], e = PE[i], ax = PX[i], az = PZ[i], dx = PX[i + 1] - ax, dz = PZ[i + 1] - az, l2 = dx * dx + dz * dz || 1, u = ((x - ax) * dx + (z - az) * dz) / l2, ov = 0.7 / Math.sqrt(l2);
      if (u < -ov || u > 1 + ov) continue;
      u = clamp(u, 0, 1);
      var ex = x - ax - dx * u, ez = z - az - dz * u, sd = ex * PNX[i] + ez * PNZ[i], r = hwAt(e, PL[i] + (PL[i + 1] - PL[i]) * u) + (ESW[e] & (sd > 0 ? 1 : 2) ? SWW : 0) - 0.12;
      if (ex * ex + ez * ez < r * r && Math.abs(hAt(i, u) - h) < 1.7) return true;
    }
    return false;
  }
  /* along one edge of a deck, from a to b with (ix, iz) pointing onto it: the stretches with a wall, as pairs of fractions */
  function wallSpans(ax, az, bx, bz, ix, iz, level) {
    var L = Math.hypot(bx - ax, bz - az), mx = (ax + bx) / 2, mz = (az + bz) / 2;
    roadField(mx + ix * 0.05, mz + iz * 0.05, level);
    if (FL.e >= 0) {          /* an edge that runs across the road is the end of the bridge */
      var bi = -1, bd = 1e18; for (var i = ES[FL.e]; i < ES[FL.e + 1] - 1; i++) { var d = (PX[i] + PX[i + 1]) / 2 - mx, e = (PZ[i] + PZ[i + 1]) / 2 - mz; d = d * d + e * e; if (d < bd) { bd = d; bi = i; } }
      if (Math.abs((bx - ax) * PNX[bi] + (bz - az) * PNZ[bi]) > 0.75 * L) return [];
    }
    var n = Math.max(1, Math.ceil(L / 0.8)), out = [], from = -1;
    for (var k = 0; k <= n; k++) {
      var open = true;
      if (k < n) { var t = (k + 0.5) / n, x = ax + (bx - ax) * t, z = az + (bz - az) * t; roadField(x, z, level); open = carriesOn(x - ix * 0.25, z - iz * 0.25, FL.h); }
      if (!open && from < 0) from = k;
      if (open && from >= 0) { out.push(from / n, k / n); from = -1; }
    }
    return out;
  }
  /* the walls along one ring of a deck, edge by edge. A piece of only a few metres that joins nothing (the tip of the gap where
     two carriageways part) would be a block of concrete in the middle of the road: it is left out */
  function ringWalls(P, sg, x0, z0, level) {
    var n = P.length / 2, W = [], q, s, runs = [], run = null;
    for (q = 0; q < n; q++) {
      var w = (q + 1) % n, ax = P[q * 2], az = P[q * 2 + 1], bx = P[w * 2], bz = P[w * 2 + 1], L = Math.hypot(bx - ax, bz - az), edge = ax === bx && (ax === 0 || ax === 256) || az === bz && (az === 0 || az === 256), S = [];
      if (edge || L < 0.02) { if (edge) { if (run) run.len = 1e9; run = { len: 1e9, at: [] }; } W.push(S); continue; }
      S = wallSpans(ax + x0, az + z0, bx + x0, bz + z0, -(bz - az) / L * sg, (bx - ax) / L * sg, level); W.push(S);
      if (!S.length || S[0] > 1e-6) run = null;
      for (s = 0; s < S.length; s += 2) {
        if (s || !run) run = { len: 0, at: [], first: q === 0 && S[s] < 1e-6 };
        if (runs.indexOf(run) < 0) runs.push(run);
        run.len += (S[s + 1] - S[s]) * L; run.at.push([q, s]);
        if (S[s + 1] < 1 - 1e-6) run = null;
      }
    }
    if (run && runs.length > 1 && runs[0].first && runs[0] !== run) { var tot = run.len + runs[0].len; run.len = runs[0].len = tot; }      /* round the start of the ring */
    runs.forEach(function (r) { if (r.len < 4.5) r.at.forEach(function (a) { W[a[0]][a[1]] = W[a[0]][a[1] + 1] = -1; }); });
    return W.map(function (S) { return S.filter(function (v) { return v >= 0; }); });
  }
  function ringArea(P) { var A = 0, n = P.length; for (var q = 0; q < n; q += 2) { var w = (q + 2) % n; A += P[q] * P[w + 1] - P[w] * P[q + 1]; } return A; }
  /* every wall of a tile, for the collisions: [x0, z0, x1, z1, inward x, inward z, height] */
  function deckWalls(t) {
    var T = surfTile(t), out = [];
    if (!T || !T.deck) return out;
    var x0 = -HALF + (t % 240) * 256, z0 = -HALF + ((t / 240) | 0) * 256;
    T.faces.forEach(function (F) {
      if (F.c < DECK) return;
      F.rings.forEach(function (P, ri) {
        var n = P.length / 2, sg = (ringArea(P) > 0) === (ri === 0) ? 1 : -1, RW = ringWalls(P, sg, x0, z0, F.c - DECK + 1);
        for (var q = 0; q < n; q++) {
          var w = (q + 1) % n, ax = P[q * 2], az = P[q * 2 + 1], bx = P[w * 2], bz = P[w * 2 + 1], L = Math.hypot(bx - ax, bz - az);
          if (L < 0.02 || ax === bx && (ax === 0 || ax === 256) || az === bz && (az === 0 || az === 256)) continue;
          var ix = -(bz - az) / L * sg, iz = (bx - ax) / L * sg, S = RW[q];
          for (var s = 0; s < S.length; s += 2) {
            var c = Math.max(1, Math.ceil((S[s + 1] - S[s]) * L / 12));      /* short pieces, so each has its own height */
            for (var k = 0; k < c; k++) {
              var u = S[s] + (S[s + 1] - S[s]) * k / c, v = S[s] + (S[s + 1] - S[s]) * (k + 1) / c, X = x0 + ax + (bx - ax) * u, Z = z0 + az + (bz - az) * u, X2 = x0 + ax + (bx - ax) * v, Z2 = z0 + az + (bz - az) * v;
              roadField((X + X2) / 2, (Z + Z2) / 2, F.c - DECK + 1); out.push([X, Z, X2, Z2, ix, iz, FL.h]);
            }
          }
        }
      });
    });
    return out;
  }

  /* ---------- everything on the ground of one 256 m tile that has a road ---------- */
  var cKerbT = C('#a9a79f'), cKerbF = C('#8f8d86'), cFoot = C('#8f8c84'), cFoot2 = C('#86837b'), cIsle = C('#96938a'), cAsph = C('#4b4b4c'), cAsph2 = C('#444546'), cAsphOld = C('#56554f'), cGrav = C('#7f7563');
  function* buildGround(group, t, x0, z0, hi, hs, m, cell0) {
    var T = surfTile(t), cell = hi ? 4 : 8, N = 256 / cell, land = new Geo(), road = new Geo(), walk = new Geo(), dec = new Geo(), f, k, i;
    var UP = [0, 1, 0], nn = [0, 1, 0];
    /* normals come from the tile's height grid, so light runs smoothly from road to land */
    function normalAt(lx, lz) {
      var fx = clamp(lx / cell0, 0, m - 3.001) + 1, fz = clamp(lz / cell0, 0, m - 3.001) + 1, ix = fx | 0, iz = fz | 0, tx = fx - ix, tz = fz - iz, a = iz * m + ix, W = [(1 - tx) * (1 - tz), tx * (1 - tz), (1 - tx) * tz, tx * tz], A = [a, a + 1, a + m, a + m + 1], gx = 0, gz = 0;
      for (var q = 0; q < 4; q++) { var c = A[q], r = (c / m) | 0, s = c % m, l = s > 0 ? c - 1 : c, rr = s < m - 1 ? c + 1 : c, u = r > 0 ? c - m : c, d = r < m - 1 ? c + m : c; gx += W[q] * (hs[l] - hs[rr]) / (rr - l); gz += W[q] * (hs[u] - hs[d]) / ((d - u) / m); }
      var L = Math.sqrt(gx * gx + gz * gz + cell0 * cell0); nn[0] = gx / L; nn[1] = cell0 / L; nn[2] = gz / L; return nn;
    }
    /* ---- land: whole grid squares where nothing cuts them, pieces elsewhere ---- */
    var area = new Float32Array(N * N), parts = [];
    T.faces.forEach(function (F) {
      if (F.c !== LAND) return;
      cutFace(F, cell, function (gx, gz, P) {
        var A = 0; for (var q = 0; q < P.length; q += 2) { var w = (q + 2) % P.length; A += P[q] * P[w + 1] - P[w] * P[q + 1]; }
        area[gz * N + gx] += Math.abs(A) / 2; parts.push(gx, gz, P.slice());
      });
    });
    yield;
    var full = cell * cell - 0.02;
    function whole(gx, gz) { return gx >= 0 && gz >= 0 && gx < N && gz < N && area[gz * N + gx] > full; }
    function gridH(ix, iz) { return hs[(iz * cell / cell0 + 1) * m + ix * cell / cell0 + 1]; }
    function landH(x, z, lx, lz) {
      var gx = lx / cell, gz = lz / cell, rx = Math.round(gx), rz = Math.round(gz), ox = Math.abs(gx - rx) < 1e-5, oz = Math.abs(gz - rz) < 1e-5;
      if (ox && oz && codeAt(x, z) === LAND && codeAt(x - 0.04, z) === LAND && codeAt(x + 0.04, z) === LAND && codeAt(x, z - 0.04) === LAND && codeAt(x, z + 0.04) === LAND) return gridH(rx, rz);
      /* a point on the edge of a whole square lies on that square's straight edge */
      if (ox && !oz) { var iz = Math.floor(gz); if (whole(rx - 1, iz) || whole(rx, iz)) return lerp(gridH(rx, iz), gridH(rx, iz + 1), gz - iz); }
      if (oz && !ox) { var ix = Math.floor(gx); if (whole(ix, rz - 1) || whole(ix, rz)) return lerp(gridH(ix, rz), gridH(ix + 1, rz), gx - ix); }
      /* a point on the road's edge takes the road's height, one on a footpath's edge the footpath's */
      var near = LAND, dug = false;
      for (var s = 0; s < 4; s++) { var c = codeAt(x + (s & 1 ? 0.04 : -0.04), z + (s & 2 ? 0.04 : -0.04)); if (c === PATH || c === ISLE) { near = PATH; break; } if (c === ROAD) near = ROAD; }
      if (near === LAND) return padAdjust(x, z, terrainH(x, z));
      if (T.deck) for (s = 0; s < 4 && !dug; s++) { var ex = x + (s & 1 ? 0.1 : -0.1), ez = z + (s & 2 ? 0.1 : -0.1); dug = codeAt(ex, ez) === LAND && anyDeck(ex, ez); }
      roadField(x, z, 0); return FL.h + (dug ? -1.4 : near === PATH ? KERB - 0.015 : -0.012);
    }
    function landCol(g, x, z, y) { landColour(x, z, y, Math.sqrt(1 - nn[1] * nn[1]) / nn[1]); g.c.push(tc.r, tc.g, tc.b); }
    var lv = weld(land, x0, z0, landH, landCol, normalAt), gx, gz;
    for (gz = 0; gz < N; gz++) for (gx = 0; gx < N; gx++) if (whole(gx, gz)) {
      var a = lv(gx * cell, gz * cell), b = lv((gx + 1) * cell, gz * cell), c = lv(gx * cell, (gz + 1) * cell), d = lv((gx + 1) * cell, (gz + 1) * cell);
      land.i.push(a, c, b, b, c, d);
    }
    function fan(geo, wv, P) { var v0 = wv(P[0], P[1]), v1 = wv(P[2], P[3]); for (var q = 4; q < P.length; q += 2) { var v2 = wv(P[q], P[q + 1]); if (v0 !== v1 && v1 !== v2 && v2 !== v0) geo.i.push(v0, v1, v2); v1 = v2; } }
    for (k = 0; k < parts.length; k += 3) if (!whole(parts[k], parts[k + 1])) fan(land, lv, parts[k + 2]);
    /* a skirt round the tile hides the seam with coarser neighbours */
    skirt(land, 6);
    function skirt(geo, depth) {
      var n = geo.i.length, X1 = x0 + 256, Z1 = z0 + 256, E = 0.004;
      for (var q = 0; q < n; q += 3) for (var s = 0; s < 3; s++) {
        var a = geo.i[q + s] * 3, b = geo.i[q + (s + 1) % 3] * 3, p = geo.p;
        if (!(Math.abs(p[a] - x0) < E && Math.abs(p[b] - x0) < E || Math.abs(p[a] - X1) < E && Math.abs(p[b] - X1) < E || Math.abs(p[a + 2] - z0) < E && Math.abs(p[b + 2] - z0) < E || Math.abs(p[a + 2] - Z1) < E && Math.abs(p[b + 2] - Z1) < E)) continue;
        var v = p.length / 3;
        [a, b].forEach(function (o) { p.push(p[o], p[o + 1] - depth, p[o + 2]); geo.n.push(geo.n[o], geo.n[o + 1], geo.n[o + 2]); if (geo.c.length) geo.c.push(geo.c[o], geo.c[o + 1], geo.c[o + 2]); });
        geo.i.push(a / 3, v, b / 3, b / 3, v, v + 1);
      }
    }
    yield;
    /* ---- road ---- */
    function roadCol(g, x, z) { var u = clamp(urbanAt(x, z) / 90, 0, 1); tc.copy(cAsphOld).lerp(cAsph, u); g.c.push(tc.r, tc.g, tc.b); }
    var rv = weld(road, x0, z0, function (x, z) { roadField(x, z, 0); return FL.h; }, roadCol, normalAt);
    var wc = cFoot, wv = weld(walk, x0, z0, function (x, z) { roadField(x, z, 0); return FL.h + KERB; }, function (g, x, z) { g.c.push(wc.r, wc.g, wc.b); }, normalAt);
    var iv = weld(walk, x0, z0, function (x, z) { roadField(x, z, 0); return FL.h + KERB; }, function (g) { g.c.push(cIsle.r, cIsle.g, cIsle.b); }, normalAt);
    T.faces.forEach(function (F) {
      if (F.c === ROAD) cutFace(F, cell, function (gx, gz, P) { fan(road, rv, P); });
      else if (F.c === PATH) cutFace(F, cell, function (gx, gz, P) { fan(walk, wv, P); });
      else if (F.c === ISLE) cutFace(F, cell, function (gx, gz, P) { fan(walk, iv, P); });
    });
    skirt(road, 1); skirt(walk, 1);
    yield;
    /* ---- edges: kerbs and gutters along footpaths and islands, a gravel shoulder along plain road edges ---- */
    function vert(geo, x, y, z, n, col, al) { geo.p.push(x, y, z); geo.n.push(n[0], n[1], n[2]); geo.c.push(col.r, col.g, col.b); if (al !== undefined) geo.c.push(al); return geo.p.length / 3 - 1; }
    /* offsets of a ring to its left (toward its inside for a road-side view), mitred */
    function mitres(P, sgn) {
      var n = P.length / 2, M = new Float64Array(n * 2);
      for (var q = 0; q < n; q++) {
        var a = (q + n - 1) % n, b = (q + 1) % n, e1x = P[q * 2] - P[a * 2], e1z = P[q * 2 + 1] - P[a * 2 + 1], e2x = P[b * 2] - P[q * 2], e2z = P[b * 2 + 1] - P[q * 2 + 1], l1 = Math.hypot(e1x, e1z) || 1, l2 = Math.hypot(e2x, e2z) || 1;
        var n1x = -e1z / l1, n1z = e1x / l1, mx = n1x - e2z / l2, mz = n1z + e2x / l2, ml = mx * mx + mz * mz, s = ml > 0.3 ? 2 / ml : 1;
        M[q * 2] = mx * s * sgn; M[q * 2 + 1] = mz * s * sgn;
      }
      return M;
    }
    function area2(P) { var A = 0, n = P.length; for (var q = 0; q < n; q += 2) { var w = (q + 2) % n; A += P[q] * P[w + 1] - P[w] * P[q + 1]; } return A; }
    function border(ax, az, bx, bz) { return ax === bx && (ax === 0 || ax === 256) || az === bz && (az === 0 || az === 256); }
    var jointS = 0;
    for (var fi = 0; fi < T.faces.length; fi++) { edgesOf(T.faces[fi]); if (T.faces[fi].c < LAND && T.faces[fi].rings[0].length > 60) yield; }
    function edgesOf(F) {
      if (F.c >= LAND) return;
      F.rings.forEach(function (P, ri) {
        var n = P.length / 2, sg = (area2(P) > 0) === (ri === 0) ? 1 : -1, M = mitres(P, sg);     /* M points into the face */
        jointS = 0;
        for (var q = 0; q < n; q++) {
          var w = (q + 1) % n, ax = P[q * 2], az = P[q * 2 + 1], bx = P[w * 2], bz = P[w * 2 + 1], L = Math.hypot(bx - ax, bz - az);
          if (L < 0.005 || border(ax, az, bx, bz)) continue;
          var ix = -(bz - az) / L * sg, iz = (bx - ax) / L * sg, mxx = (ax + bx) / 2 + x0, mzz = (az + bz) / 2 + z0, out = codeAt(mxx - ix * 0.05, mzz - iz * 0.05);
          var kerb = F.c !== ROAD && out === ROAD;
          if (F.c === ROAD && out !== LAND) continue;
          if (F.c === ISLE && out === PATH || F.c === PATH && out === ISLE) continue;
          var ts = cutSeg(ax, az, bx, bz, cell), prev = null, abut = out === LAND && T.deck && anyDeck(mxx - ix * 0.12, mzz - iz * 0.12);
          for (var s = 0; s < ts.length; s++) {
            var tt = ts[s], lx = ax + (bx - ax) * tt, lz = az + (bz - az) * tt, x = x0 + lx, z = z0 + lz, mx = M[q * 2] + (M[w * 2] - M[q * 2]) * tt, mz = M[q * 2 + 1] + (M[w * 2 + 1] - M[q * 2 + 1]) * tt;
            roadField(x, z, 0); var h = FL.h, cur = { x: x, z: z, h: h, mx: mx, mz: mz }, side = [-ix, 0, -iz], nr = normalAt(lx, lz).slice();
            if (abut) {
              /* the bridge starts here: a concrete face down to the ground dug out below the deck */
              var up2 = F.c === ROAD ? 0 : KERB; cur.a = vert(walk, x, h + up2 - 0.01, z, side, cConcD); cur.b = vert(walk, x, h - 1.7, z, side, cConcD);
              if (prev) dq(walk, prev.b, cur.b, prev.a, cur.a, sg);
            } else if (F.c === ROAD) {
              /* shoulder: gravel fading into the grass */
              cur.a = vert(dec, x + mx * 0.15, h + 0.012, z + mz * 0.15, nr, cGrav, 0.85);
              cur.b = vert(dec, x - mx * 0.45, padAdjust(x - mx * 0.45, z - mz * 0.45, terrainH(x - mx * 0.45, z - mz * 0.45)) + 0.03, z - mz * 0.45, nr, cGrav, 0.8);
              cur.c = vert(dec, x - mx * 1.25, padAdjust(x - mx * 1.25, z - mz * 1.25, terrainH(x - mx * 1.25, z - mz * 1.25)) + 0.03, z - mz * 1.25, nr, cGrav, 0);
              if (prev) dq(dec, prev.a, cur.a, prev.b, cur.b, sg), dq(dec, prev.b, cur.b, prev.c, cur.c, sg);
            } else {
              var lo = kerb ? h - 0.03 : h - 0.35;
              cur.a = vert(walk, x, h + KERB, z, side, kerb ? cKerbF : cFoot2); cur.b = vert(walk, x, lo, z, side, kerb ? cKerbF : cFoot2);
              if (prev) dq(walk, prev.b, cur.b, prev.a, cur.a, sg);
              if (kerb) {
                cur.c = vert(dec, x, h + KERB + 0.004, z, nr, cKerbT, 1); cur.d = vert(dec, x + mx * 0.16, h + KERB + 0.004, z + mz * 0.16, nr, cKerbT, 1);
                roadField(x - mx * 0.8, z - mz * 0.8, 0); var hk = FL.h, hf = h + (hk - h) * 0.35;      /* the gutter follows the road, which may fall away from the kerb or rise */
                cur.e = vert(dec, x, h + 0.006, z, nr, cKerbF, 0.9); cur.f = vert(dec, x - mx * 0.28, hf + 0.006, z - mz * 0.28, nr, cKerbF, 0.9);
                cur.g = vert(dec, x - mx * 0.28, hf + 0.007, z - mz * 0.28, nr, cDirt, 0.45); cur.k = vert(dec, x - mx * 0.8, hk + 0.007, z - mz * 0.8, nr, cDirt, 0);
                if (prev) { dq(dec, prev.d, cur.d, prev.c, cur.c, -sg * -1); dq(dec, prev.e, cur.e, prev.f, cur.f, sg); dq(dec, prev.g, cur.g, prev.k, cur.k, sg); }
              }
            }
            prev = cur;
          }
          /* joints across the footpath every 2.4 m */
          if (hi && kerb && F.c === PATH) {
            for (var js = Math.ceil(jointS / 2.4) * 2.4; js < jointS + L; js += 2.4) {
              var jt = (js - jointS) / L, jx = x0 + ax + (bx - ax) * jt, jz = z0 + az + (bz - az) * jt, jw = 0.012, ux = (bx - ax) / L * jw, uz = (bz - az) / L * jw, ex = jx + ix * (SWW - 0.05), ez = jz + iz * (SWW - 0.05);
              if (codeAt(ex, ez) !== PATH) continue;
              roadField(jx, jz, 0); var y0 = FL.h + KERB + 0.006; roadField(ex, ez, 0); var y1 = FL.h + KERB + 0.006;
              var v0 = vert(dec, jx - ux, y0, jz - uz, UP, cJoint, 0.7), v1 = vert(dec, jx + ux, y0, jz + uz, UP, cJoint, 0.7), v2 = vert(dec, ex - ux, y1, ez - uz, UP, cJoint, 0.7), v3 = vert(dec, ex + ux, y1, ez + uz, UP, cJoint, 0.7);
              dq(dec, v0, v1, v2, v3, 1);
            }
          }
          if (kerb) jointS += L;
        }
      });
    }
    yield;
    /* two triangles between a pair of edge points; which way round is settled by the wanted normal */
    function dq(geo, a, b, c, d) {
      var p = geo.p, n = geo.n, ux = p[b * 3] - p[a * 3], uy = p[b * 3 + 1] - p[a * 3 + 1], uz = p[b * 3 + 2] - p[a * 3 + 2], vx = p[c * 3] - p[a * 3], vy = p[c * 3 + 1] - p[a * 3 + 1], vz = p[c * 3 + 2] - p[a * 3 + 2];
      if ((uy * vz - uz * vy) * n[a * 3] + (uz * vx - ux * vz) * n[a * 3 + 1] + (ux * vy - uy * vx) * n[a * 3 + 2] >= 0) geo.i.push(a, b, c, b, d, c); else geo.i.push(a, c, b, b, c, d);
    }
    /* ---- bridge decks ---- */
    for (lvl = 1; lvl < 4; lvl++) if (T.rows[DECK + lvl - 1]) {
      var dk = new Geo(), fl = [0, 1, 0], dv = weld(road, x0, z0, deckH, roadCol, function () { return fl; }), uv = weld(walk, x0, z0, function (x, z) { return deckH(x, z) - 1.2; }, function (g) { g.c.push(cConcD.r, cConcD.g, cConcD.b); }, function () { return [0, -1, 0]; });
      T.faces.forEach(function (F) {
        if (F.c !== DECK + lvl - 1) return;
        cutFace(F, cell, function (gx, gz, P) { fan(road, dv, P); var R = []; for (var q = P.length - 2; q >= 0; q -= 2) R.push(P[q], P[q + 1]); fan(walk, uv, R); });
        F.rings.forEach(function (P, ri) {
          var n = P.length / 2, sg = (area2(P) > 0) === (ri === 0) ? 1 : -1, M = mitres(P, sg), RW = ringWalls(P, sg, x0, z0, lvl);
          for (var q = 0; q < n; q++) {
            var w = (q + 1) % n, ax = P[q * 2], az = P[q * 2 + 1], bx = P[w * 2], bz = P[w * 2 + 1], L = Math.hypot(bx - ax, bz - az);
            if (L < 0.02 || border(ax, az, bx, bz)) continue;
            var ix = -(bz - az) / L * sg, iz = (bx - ax) / L * sg, spans = RW[q], O = [-ix, 0, -iz], I = [ix, 0, iz];
            /* the edge as pieces with and without a wall */
            var pieces = [], at = 0; for (var sp = 0; sp < spans.length; sp += 2) { if (spans[sp] > at) pieces.push([at, spans[sp], false]); pieces.push([spans[sp], spans[sp + 1], true]); at = spans[sp + 1]; } if (at < 1) pieces.push([at, 1, false]);
            var grid = cutSeg(ax, az, bx, bz, cell);
            for (var pc = 0; pc < pieces.length; pc++) { var P0 = pieces[pc][0], P1 = pieces[pc][1], wall = pieces[pc][2], ts = [P0].concat(grid.filter(function (g) { return g > P0 + 1e-4 && g < P1 - 1e-4; }), P1), prev = null;
            for (var s = 0; s < ts.length; s++) {
              var tt = ts[s], x = x0 + ax + (bx - ax) * tt, z = z0 + az + (bz - az) * tt, mx = M[q * 2] + (M[w * 2] - M[q * 2]) * tt, mz = M[q * 2 + 1] + (M[w * 2 + 1] - M[q * 2 + 1]) * tt, h = deckH(x, z), top = wall ? h + 0.95 : h - 0.01, c = {};
              c.a = vert(walk, x - mx * 0.3, top, z - mz * 0.3, O, cConc); c.b = vert(walk, x - mx * 0.3, h - 1.2, z - mz * 0.3, O, cConcD);
              if (wall) {
                c.c = vert(walk, x, top, z, I, cConc); c.d = vert(walk, x, h - 0.02, z, I, cConcD); c.e = vert(walk, x - mx * 0.3, top, z - mz * 0.3, UP, cConc); c.f = vert(walk, x, top, z, UP, cConc);
                c.g = vert(walk, x - mx * 0.3, h - 1.2, z - mz * 0.3, [0, -1, 0], cConcD); c.h = vert(walk, x, h - 1.2, z, [0, -1, 0], cConcD);
              }
              if (prev) { dq(walk, prev.a, c.a, prev.b, c.b); if (wall) { dq(walk, prev.c, c.c, prev.d, c.d); dq(walk, prev.e, c.e, prev.f, c.f); dq(walk, prev.g, c.g, prev.h, c.h); } }
              /* a wall that stops short of its neighbour gets an end face */
              if (wall && (s === 0 && (P0 > 0 || !joined(P, q, -1, sg)) || s === ts.length - 1 && (P1 < 1 || !joined(P, q, 1, sg)))) { var ed = s ? 1 : -1, EN = [(bx - ax) / L * ed, 0, (bz - az) / L * ed]; dq(walk, vert(walk, x, top, z, EN, cConc), vert(walk, x - mx * 0.3, top, z - mz * 0.3, EN, cConc), vert(walk, x, h - 0.02, z, EN, cConcD), vert(walk, x - mx * 0.3, h - 0.02, z - mz * 0.3, EN, cConcD)); }
              prev = c;
            } }
          }
        });
      });
    }
    yield;
    /* footpaths across a bridge: a raised strip along each side of the deck */
    if (T.deck) {
      var seenD = ++stampId, dl = [];
      for (k = 0; k < 16; k++) { var cg = ((((z0 + HALF) / GC) | 0) + (k >> 2)) * GN + (((x0 + HALF) / GC) | 0) + (k & 3); for (i = CS[cg]; i < CS[cg + 1]; i++) { var de = PE[CI[i]]; if (PB[CI[i]] && ESW[de] && fPaint(de, seenD)) dl.push(de); } }
      dl.forEach(function (e) {
        var L = PL[ES[e + 1] - 1], n = Math.max(1, Math.ceil(L / 2.4)), hw = EW[e] / 2, lev = PB[ES[e]];
        for (var sd = 1; sd >= -1; sd -= 2) if (ESW[e] & (sd > 0 ? 1 : 2)) {
          var prev = null;
          for (var q = 0; q < n; q++) {
            var pm = pointOn(e, (q + 0.5) * L / n, (hw + SWW / 2) * sd), mx = pm[0], mz = pm[1], ok = mx >= x0 && mx < x0 + 256 && mz >= z0 && mz < z0 + 256 && onDeck(mx, mz, lev);
            if (ok) { roadField(mx, mz, lev); ok = FL.e === e || FL.d > EW[FL.e] / 2; }
            if (!ok) { prev = null; continue; }
            if (!prev) prev = across(q * L / n);
            var cur = across((q + 1) * L / n);
            dq(walk, prev.t0, cur.t0, prev.t1, cur.t1); dq(walk, prev.k0, cur.k0, prev.k1, cur.k1); dq(dec, prev.c0, cur.c0, prev.c1, cur.c1); dq(dec, prev.g0, cur.g0, prev.g1, cur.g1);
            if (hi) dq(dec, vert(dec, cur.jx, cur.jy, cur.jz, UP, cJoint, 0.7), vert(dec, cur.jx + cur.ux, cur.jy, cur.jz + cur.uz, UP, cJoint, 0.7), vert(dec, cur.kx, cur.ky, cur.kz, UP, cJoint, 0.7), vert(dec, cur.kx + cur.ux, cur.ky, cur.kz + cur.uz, UP, cJoint, 0.7));
            prev = cur;
          }
        }
        function across(s) {
          function at(o) { var p = pointOn(e, s, o * sd); roadField(p[0], p[1], lev); p[4] = FL.h; return p; }
          var a = at(hw), b = at(hw + SWW), c = at(hw + 0.16), g = at(hw - 0.28), I = [-a[2] * sd, 0, -a[3] * sd];
          return { t0: vert(walk, a[0], a[4] + KERB, a[1], UP, cFoot), t1: vert(walk, b[0], b[4] + KERB, b[1], UP, cFoot), k0: vert(walk, a[0], a[4] + KERB, a[1], I, cKerbF), k1: vert(walk, a[0], a[4] - 0.03, a[1], I, cKerbF),
            c0: vert(dec, a[0], a[4] + KERB + 0.004, a[1], UP, cKerbT, 1), c1: vert(dec, c[0], c[4] + KERB + 0.004, c[1], UP, cKerbT, 1), g0: vert(dec, a[0], a[4] + 0.006, a[1], UP, cKerbF, 0.9), g1: vert(dec, g[0], g[4] + 0.006, g[1], UP, cKerbF, 0.9),
            jx: a[0], jy: a[4] + KERB + 0.006, jz: a[1], kx: b[0], ky: b[4] + KERB + 0.006, kz: b[1], ux: -a[3] * 0.024, uz: a[2] * 0.024 };
        }
      });
    }
    geoMesh(land, landMat, group, true); geoMesh(road, roadMat, group, true); geoMesh(walk, builtMat, group, true);
    roadPaint(dec, t, x0, z0, hi);
    var dm = geoMesh(dec, decalMat, group, true, 4); if (dm) dm.renderOrder = 1;
  }
  /* does the wall along edge q of a deck carry on round the corner? */
  function joined(P, q, way, sg) {
    var n = P.length / 2, i = (q + way + n) % n, j = (i + 1) % n, k = (q + 1) % n, a = [P[j * 2] - P[i * 2], P[j * 2 + 1] - P[i * 2 + 1]], b = [P[k * 2] - P[q * 2], P[k * 2 + 1] - P[q * 2 + 1]];
    return (a[0] * b[0] + a[1] * b[1]) / (Math.hypot(a[0], a[1]) * Math.hypot(b[0], b[1]) || 1) > 0.5;
  }

  /* ---------- paint and wear on the road ---------- */
  var cPaint = C('#e9e6da'), cDirt = C('#2f2d2a'), cJoint = C('#4c4a45'), cWear = C('#2b2b2c'), cOil = C('#1f1e1e'), cIron = C('#3b3a38');
  /* which two roads carry straight on through a junction: the rest give way to them */
  var MAJOR = null;
  function majorAt(v) {
    if (!MAJOR) MAJOR = new Map();
    var M = MAJOR.get(v); if (M !== undefined) return M;
    var L = [], q; M = null;
    for (q = VAS[v]; q < VAS[v + 1]; q++) {
      var e = VAI[q] >> 1, end = VAI[q] & 1, a = end ? ES[e + 1] - 1 : ES[e], st = end ? -1 : 1, b = a, lim = Math.min(9, PL[ES[e + 1] - 1] * 0.7);
      while (Math.abs(PL[b] - PL[a]) < lim) b += st;
      var dx = PX[b] - PX[a], dz = PZ[b] - PZ[a], l = Math.hypot(dx, dz) || 1; L.push([e, end, dx / l, dz / l]);
    }
    if (L.length > 2) {
      var best = 0;
      for (var i = 0; i < L.length; i++) for (var j = i + 1; j < L.length; j++) {
        var cs = -(L[i][2] * L[j][2] + L[i][3] * L[j][3]); if (cs < 0.8) continue;
        var a2 = L[i][0], b2 = L[j][0], s = cs + (ENM[a2] && ENM[a2] === ENM[b2] ? 0.3 : 0) + 0.2 * (8 - Math.max(ECL[a2], ECL[b2]));
        if (s > best) { best = s; M = [a2 * 2 + L[i][1], b2 * 2 + L[j][1]]; }
      }
    }
    MAJOR.set(v, M); return M;
  }
  /* does road e leave v at a shallow angle beside one of the two main roads there? */
  function leaves(v, e, M) {
    function dir(key) {
      var g = key >> 1, end = key & 1, a = end ? ES[g + 1] - 1 : ES[g], st = end ? -1 : 1, b = a, lim = Math.min(14, PL[ES[g + 1] - 1] * 0.7);
      while (Math.abs(PL[b] - PL[a]) < lim) b += st;
      var dx = PX[b] - PX[a], dz = PZ[b] - PZ[a], l = Math.hypot(dx, dz) || 1; return [dx / l, dz / l];
    }
    var d = dir(e * 2 + (EB[e] === v ? 1 : 0)), p = dir(M[0]), q = dir(M[1]);
    return Math.max(d[0] * p[0] + d[1] * p[1], d[0] * q[0] + d[1] * q[1]) > 0.82;
  }
  function pointOn(e, s, o) {
    var a = ES[e], b = ES[e + 1] - 1, lo = a, hi = b; s = clamp(s, 0, PL[b]);
    while (hi - lo > 1) { var m = (lo + hi) >> 1; if (PL[m] <= s) lo = m; else hi = m; }
    var t = (s - PL[lo]) / ((PL[lo + 1] - PL[lo]) || 1), nx = PNX[lo] + (PNX[lo + 1] - PNX[lo]) * t, nz = PNZ[lo] + (PNZ[lo + 1] - PNZ[lo]) * t;
    return [PX[lo] + (PX[lo + 1] - PX[lo]) * t + nx * o, PZ[lo] + (PZ[lo + 1] - PZ[lo]) * t + nz * o, nx, nz];
  }
  function roadPaint(dec, t, x0, z0, hi) {
    var x1 = x0 + 256, z1 = z0 + 256, seen = ++stampId, UPn = [0, 1, 0];
    /* another road on the same level whose surface (x,z) lies on, at least pad metres in from its edge; -1 if none */
    function other(e, x, z, pad) {
      var c = (((z + HALF) / GC) | 0) * GN + (((x + HALF) / GC) | 0), lev = PB[ES[e]];
      for (var k = CS[c]; k < CS[c + 1]; k++) {
        var i = CI[k], g = PE[i]; if (g === e || PB[i] !== lev || EF[g] & 16) continue;
        var ax = PX[i], az = PZ[i], dx = PX[i + 1] - ax, dz = PZ[i + 1] - az, u = ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1);
        if (u <= 0 && i === ES[g] || u >= 1 && i === ES[g + 1] - 2) continue;       /* it lies beyond the end of that road */
        u = clamp(u, 0, 1); var ex = ax + dx * u - x, ez = az + dz * u - z, r = EW[g] / 2 - pad;
        if (r > 0 && ex * ex + ez * ez < r * r) return g;
      }
      return -1;
    }
    /* a line of paint, left out wherever it would run across another road */
    function line(e, sa, sb, of, w, al, pad) {
      var F = typeof of === 'function', o = F ? of((sa + sb) / 2) : of;
      var n = Math.max(1, Math.round((sb - sa) / 1.6)), from = -1;
      for (var k = 0; k <= n; k++) {
        var ok = false;
        if (k < n) { var p = pointOn(e, sa + (sb - sa) * (k + 0.5) / n, o); ok = other(e, p[0], p[1], pad) < 0; }
        if (ok && from < 0) from = k;
        if (!ok && from >= 0) { var s2 = sa + (sb - sa) * from / n, s3 = sa + (sb - sa) * k / n; quadOn(e, s2, s3, F ? of(s2) : o, F ? of(s3) : o, w, cPaint, al, 0.02); from = -1; }
      }
    }
    function quadOn(e, sa, sb, oa, ob, w, col, al, lift) {
      /* a painted strip along road e from sa to sb; only its owner tile draws it */
      var n = Math.max(1, Math.ceil((sb - sa) / 2.6)), deck = PB[ES[e]], pv = -1;
      var mid = pointOn(e, (sa + sb) / 2, 0); if (mid[0] < x0 || mid[0] >= x1 || mid[1] < z0 || mid[1] >= z1) return;
      for (var k = 0; k <= n; k++) {
        var f = k / n, p = pointOn(e, sa + (sb - sa) * f, oa + (ob - oa) * f), v = dec.p.length / 3;
        for (var s = 1; s >= -1; s -= 2) { var x = p[0] + p[2] * w * s, z = p[1] + p[3] * w * s; roadField(x, z, deck); dec.p.push(x, FL.h + lift, z); dec.n.push(0, 1, 0); dec.c.push(col.r, col.g, col.b, al); }
        if (k) dec.i.push(v - 2, v - 1, v, v - 1, v + 1, v);
      }
    }
    var gx0 = ((x0 + HALF) / GC) | 0, gz0 = ((z0 + HALF) / GC) | 0, list = [];
    for (var gz = gz0; gz < gz0 + 4; gz++) for (var gx = gx0; gx < gx0 + 4; gx++) { var c = gz * GN + gx; for (var k = CS[c]; k < CS[c + 1]; k++) { var e = PE[CI[k]]; if (fPaint(e, seen)) list.push(e); } }
    list.forEach(function (e) {
      var L = PL[ES[e + 1] - 1], w = EW[e], hw = w / 2, one = EF[e] & 1, cl = ECL[e], ends = [EA[e], EB[e]], cut = [0, 0], side = [false, false];
      if (EF[e] & 16) return;
      for (var q = 0; q < 2; q++) {
        var v = ends[q], dg = VAS[v + 1] - VAS[v]; if (dg < 3) continue;
        var M = majorAt(v), key = e * 2 + q, sig = SIGV.has(v);
        if (!sig && M && (M[0] === key || M[1] === key)) continue;
        cut[q] = ETR[key] + (sig ? 4.4 + SBK[key] : 0.6); side[q] = !sig && !!M;
      }
      var s0 = cut[0], s1 = L - cut[1];
      /* give-way line: a broken bar across the approach lane of a side street */
      if (!(EF[e] & 2)) for (q = 0; q < 2; q++) {
        if (!side[q] || q === 0 && one || L < 14) continue;
        var M2 = majorAt(ends[q]), mc = Math.min(ECL[M2[0] >> 1], ECL[M2[1] >> 1]); if (mc > 5 && cl > 5) continue;
        if (leaves(ends[q], e, M2)) continue;            /* a ramp or slip lane running in at a shallow angle merges, it has no bar */
        var sp = q ? L - ETR[e * 2 + 1] - 0.3 : ETR[e * 2] + 0.3, lo = one ? -hw + 0.4 : 0.2, hiO = hw - 0.4, sd = q ? 1 : -1;
        for (var o = lo; o + 0.5 < hiO; o += 1.0) crossBar(e, sp, (o) * sd, (o + 0.55) * sd, 0.17);
      }
      function crossBar(e, s, oa, ob, hwid) {
        var A = pointOn(e, s, oa), B = pointOn(e, s, ob), tx = -A[3] * hwid, tz = A[2] * hwid, v = dec.p.length / 3;
        if (A[0] < x0 || A[0] >= x1 || A[1] < z0 || A[1] >= z1) return;
        [[A, 1], [A, -1], [B, 1], [B, -1]].forEach(function (p) { var x = p[0][0] + tx * p[1], z = p[0][1] + tz * p[1]; roadField(x, z, 0); dec.p.push(x, FL.h + 0.02, z); dec.n.push(0, 1, 0); dec.c.push(cPaint.r, cPaint.g, cPaint.b, 0.9); });
        if ((B[0] - A[0]) * tz - (B[1] - A[1]) * tx > 0) dec.i.push(v, v + 2, v + 1, v + 1, v + 2, v + 3); else dec.i.push(v, v + 1, v + 2, v + 1, v + 3, v + 2);
      }
      if (s1 - s0 < 5) return;
      var s;
      /* wheel tracks and the oil line down the middle of each lane */
      if (hi) {
        var lanes = []; for (var ln = 0; ln < ELF[e]; ln++) lanes.push([1, ln]); for (ln = 0; ln < ELB[e]; ln++) lanes.push([-1, ln]);
        for (s = Math.floor(s0 / 8) * 8; s < s1; s += 8) {
          var a = Math.max(s, s0), b = Math.min(s + 8, s1); if (b - a < 0.5) continue;
          lanes.forEach(function (ld) { var o = lanePos(e, a, ld[0], ld[1]), o1 = lanePos(e, b, ld[0], ld[1]); [-0.75, 0.75].forEach(function (wo) { quadOn(e, a, b, o + wo, o1 + wo, 0.17, cWear, 0.16, 0.008); quadOn(e, a, b, o + wo, o1 + wo, 0.32, cWear, 0.10, 0.007); }); quadOn(e, a, b, o, o1, 0.2, cOil, 0.13, 0.008); });
        }
        /* a manhole or a drain cover now and then */
        for (s = Math.ceil(s0 / 47) * 47 + 5; s < s1 - 3; s += 47) if (ESW[e] && hash(e, s | 0, 3) < 0.6) { var mo = (hash(e, s | 0, 4) - 0.5) * w * 0.5; quadOn(e, s, s + 0.62, mo, mo, 0.31, cIron, 0.95, 0.011); }
      }
      if (cl > 5 && ELF[e] + ELB[e] < 3) return;
      /* the line down the middle of a two-way road, and a broken line between lanes that run the same way */
      if (!one) {
        if (cl > 1 && ELF[e] + ELB[e] < 3) for (s = Math.ceil(s0 / 9) * 9; s + 3 <= s1; s += 9) line(e, s, s + 3, 0, 0.055, 0.88, 0.3);
        else for (s = Math.floor(s0 / 12) * 12; s < s1; s += 12) { line(e, Math.max(s, s0), Math.min(s + 12, s1), 0.12, 0.05, 0.88, 0.3); line(e, Math.max(s, s0), Math.min(s + 12, s1), -0.12, 0.05, 0.88, 0.3); }
      }
      [1, -1].forEach(function (dr) {
        for (var ln = 1; ln < (dr > 0 ? ELF[e] : ELB[e]); ln++) { var mid2 = function (s) { return (lanePos(e, s, dr, ln - 1) + lanePos(e, s, dr, ln)) / 2; }; for (var s = Math.ceil(s0 / 9) * 9; s + 3 <= s1; s += 9) line(e, s, s + 3, mid2, 0.055, 0.88, 0.3); }
      });
      /* edge lines where there is no kerb, and a solid line where another carriageway runs right alongside */
      if (cl <= 4) for (var sdd = 1; sdd >= -1; sdd -= 2) {
        if (ESW[e] & (sdd > 0 ? 1 : 2)) continue;
        for (s = Math.floor(s0 / 10) * 10; s < s1; s += 10) {
          a = Math.max(s, s0); b = Math.min(s + 10, s1); if (b - a < 1) continue;
          var side = function (d) { return function (s) { return (hwAt(e, s) - d) * sdd; }; }, pm = pointOn(e, (a + b) / 2, (hwAt(e, (a + b) / 2) + 0.5) * sdd), g = other(e, pm[0], pm[1], 0), cd = EF[e] & 2 ? LAND : codeAt(pm[0], pm[1]);
          if (cd === PATH || cd === ISLE) continue;
          if (g >= 0) {      /* side by side: one line between them, broken if both run the same way */
            if (g < e) continue;
            var i0 = ES[g], i1 = ES[g + 1] - 1, same = one && EF[g] & 1 && pm[3] * (PX[i1] - PX[i0]) * -1 + pm[2] * (PZ[i1] - PZ[i0]) > 0;
            if (same) line(e, a, Math.min(b, a + 3), side(0.05), 0.055, 0.85, 0.35); else line(e, a, b, side(0.05), 0.05, 0.85, 0.35);
          } else line(e, a, b, side(0.28), 0.05, 0.8, 0.2);
        }
      }
    });
  }
  var fPaintS = null;
  function fPaint(e, id) { if (!fPaintS) fPaintS = new Uint32Array(NE); if (fPaintS[e] === id) return false; fPaintS[e] = id; return true; }
