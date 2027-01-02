  /* ==========================================================
     THE STREET DIRECTORY (v12)
     A street directory held open in the driver's left hand, seen only from the driver's seat.
     Every page is drawn from the same street map the world is built from: 2 km by 2.75 km a page,
     about 1:15 000 on the paper, two pages to a spread, numbered in rows from the north-west the way
     the old directories were, with a key map at the front.
     Click it to lift it up to read and click away to lower it. Drag it to move it, scroll to bring it
     closer. Click a page to turn it, or a page number in the margin or on the key map to go there.
     B puts it down on the seat and gives the hand back to the wheel.
     The destination is circled on its page in red texta, with a cross through it.
     ========================================================== */
  var MapBook = (function () {
    var TW = 1024, TH = 1448;                     /* a page's texture, in pixels */
    var MX = 40, MY = 70, MW = 944, MH = 1298;    /* the map on a page */
    var PGW = 2000, PGH = 2750, S = MW / PGW;     /* metres a page covers, and pixels to the metre */
    var GRID = 250;                               /* grid squares, A to H across and 1 to 11 down */
    var BW = 0.21, BH = 0.297;                    /* the paper, in metres */
    var SPREADS = [], SPI = new Map(), NSP = 0, LINKS = new Map(), EST = null, stamp = 1, KEY = null, LASTMAP = 0;
    var SUBURBS = [
      ['HOBART', -42.8826, 147.3290, 1], ['BATTERY POINT', -42.8895, 147.3330], ['SANDY BAY', -42.8985, 147.3245, 1], ['DYNNYRNE', -42.8985, 147.3130],
      ['SOUTH HOBART', -42.8935, 147.3075], ['WEST HOBART', -42.8775, 147.3110], ['NORTH HOBART', -42.8700, 147.3170], ['MOUNT STUART', -42.8715, 147.3010],
      ['NEW TOWN', -42.8580, 147.3080], ['LENAH VALLEY', -42.8650, 147.2850], ['MOONAH', -42.8460, 147.3000], ['LUTANA', -42.8350, 147.3120],
      ['DERWENT PARK', -42.8345, 147.2950], ['GLENORCHY', -42.8330, 147.2760, 1], ['MONTROSE', -42.8290, 147.2470], ['ROSETTA', -42.8240, 147.2550],
      ['BERRIEDALE', -42.8150, 147.2570], ['CHIGWELL', -42.8100, 147.2400], ['CLAREMONT', -42.7860, 147.2470, 1], ['AUSTINS FERRY', -42.7720, 147.2470],
      ['GRANTON', -42.7550, 147.2250], ['BRIDGEWATER', -42.7385, 147.2330, 1], ['GAGEBROOK', -42.7470, 147.2650], ['OLD BEACH', -42.7680, 147.2650],
      ['BRIGHTON', -42.7050, 147.2470, 1], ['RISDON VALE', -42.8120, 147.3580], ['GEILSTON BAY', -42.8290, 147.3460], ['LINDISFARNE', -42.8460, 147.3570, 1],
      ['ROSE BAY', -42.8600, 147.3570], ['MONTAGU BAY', -42.8635, 147.3525], ['ROSNY', -42.8700, 147.3620], ['BELLERIVE', -42.8740, 147.3700, 1],
      ['HOWRAH', -42.8860, 147.4000], ['TRANMERE', -42.9200, 147.4180], ['ROKEBY', -42.8980, 147.4480], ['CLARENDON VALE', -42.8850, 147.4440],
      ['MORNINGTON', -42.8600, 147.3990], ['WARRANE', -42.8580, 147.3830], ['CAMBRIDGE', -42.8340, 147.4440], ['LAUDERDALE', -42.9100, 147.4900],
      ['SEVEN MILE BEACH', -42.8600, 147.5350], ['MIDWAY POINT', -42.7970, 147.5290], ['SORELL', -42.7820, 147.5640, 1], ['RICHMOND', -42.7355, 147.4385, 1],
      ['TAROONA', -42.9430, 147.3480], ['KINGSTON', -42.9760, 147.3050, 1], ['KINGSTON BEACH', -42.9850, 147.3230], ['BLACKMANS BAY', -43.0060, 147.3200],
      ['MARGATE', -43.0280, 147.2600], ['MOUNT NELSON', -42.9180, 147.3200], ['TOLMANS HILL', -42.9120, 147.3070], ['RIDGEWAY', -42.9100, 147.2950],
      ['FERN TREE', -42.9230, 147.2620], ['kunanyi / MT WELLINGTON', -42.8958, 147.2372, 1]
    ];
    var WATERS = [['River Derwent', -42.8420, 147.3330], ['River Derwent', -42.9060, 147.3620], ['River Derwent', -42.9620, 147.3700], ['River Derwent', -42.7900, 147.2900],
                  ['Ralphs Bay', -42.9350, 147.4500], ['Pittwater', -42.8000, 147.5050], ['New Town Bay', -42.8440, 147.3190], ['Kangaroo Bay', -42.8720, 147.3640]];
    var ABBR = { Street: 'St', Road: 'Rd', Avenue: 'Av', Highway: 'Hwy', Drive: 'Dr', Crescent: 'Cr', Place: 'Pl', Court: 'Ct', Parade: 'Pde', Terrace: 'Tce',
                 Lane: 'La', Close: 'Cl', Grove: 'Gr', Boulevard: 'Bvd', Esplanade: 'Esp', Circuit: 'Cct', Square: 'Sq', Street_: 'St' };
    var DIRS = { North: 'Nth', South: 'Sth', East: 'E', West: 'W', Upper: 'Upper', Lower: 'Lower' };
    function shortName(n, caps) {
      var w = n.split(' '), i = w.length - 1;
      if (i > 0 && DIRS[w[i]]) { w[i] = DIRS[w[i]]; i--; }
      if (i > 0 && ABBR[w[i]]) w[i] = ABBR[w[i]];
      if (w[0] === 'Mount' && w.length > 1) w[0] = 'Mt';
      n = w.join(' ');
      return caps ? n.toUpperCase() : n;
    }

    /* ---------- the page index: which spreads exist, rows from the north, west to east ---------- */
    function ensure() {
      if (NSP || !NE || !PX) return NSP;
      EST = new Uint32Array(NE);
      var cnt = new Map(), i;
      for (i = 0; i < PX.length - 1; i++) {
        if (PE[i] !== PE[i + 1]) continue;
        var pc = Math.floor((PX[i] + 1000) / PGW), sc = Math.floor(pc / 2), r = Math.floor((PZ[i] + PGH / 2) / PGH), k = sc + ',' + r;
        cnt.set(k, (cnt.get(k) || 0) + Math.hypot(PX[i + 1] - PX[i], PZ[i + 1] - PZ[i]));
      }
      var list = [];
      cnt.forEach(function (v, k) { if (v > 300) { var p = k.split(','); list.push([+p[0], +p[1]]); } });
      list.sort(function (a, b) { return a[1] - b[1] || a[0] - b[0]; });
      SPREADS = [{ kind: 'front' }, { kind: 'key' }];
      list.forEach(function (c) { SPI.set(c[0] + ',' + c[1], SPREADS.length); SPREADS.push({ kind: 'map', sc: c[0], r: c[1] }); });
      LASTMAP = 2 * SPREADS.length - 1;
      SPREADS.push({ kind: 'back' });
      NSP = SPREADS.length;
      SUBURBS.forEach(function (s) { var p = llToXZ(s[1], s[2]); s.x = p[0]; s.z = p[1]; });
      WATERS.forEach(function (s) { var p = llToXZ(s[1], s[2]); s.x = p[0]; s.z = p[1]; });
      /* the key map's frame */
      var a = 1e9, b = -1e9, c = 1e9, d = -1e9;
      list.forEach(function (q) { a = Math.min(a, q[0]); b = Math.max(b, q[0]); c = Math.min(c, q[1]); d = Math.max(d, q[1]); });
      var X0 = 2 * a * PGW - 1000, X1 = (2 * b + 2) * PGW - 1000, Z0 = c * PGH - PGH / 2, Z1 = (d + 1) * PGH - PGH / 2;
      var ks = Math.min(1940 / (X1 - X0), 1250 / (Z1 - Z0));
      KEY = { X0: X0, Z0: Z0, s: ks, ox: 1024 - (X1 - X0) * ks / 2, oy: 130 + (1250 - (Z1 - Z0) * ks) / 2, w: (X1 - X0) * ks, h: (Z1 - Z0) * ks };
      try { document.fonts.load('600 20px Inter'); document.fonts.load('italic 30px "EB Garamond"'); } catch (e) { }
      return NSP;
    }
    function spreadAt(x, z) { var pc = Math.floor((x + 1000) / PGW), sc = Math.floor(pc / 2), r = Math.floor((z + PGH / 2) / PGH), k = SPI.get(sc + ',' + r); return k === undefined ? -1 : k; }
    function pageAt(x, z) { var k = spreadAt(x, z); if (k < 0) return -1; var pc = Math.floor((x + 1000) / PGW); return 2 * k + (pc - 2 * Math.floor(pc / 2)); }
    function pageWorld(n) { var sp = SPREADS[n >> 1], pc = 2 * sp.sc + (n & 1); return [pc * PGW - 1000, sp.r * PGH - PGH / 2]; }
    function neighbour(n, dx, dz) {   /* the map page beside page n, or -1 */
      var w = pageWorld(n); return pageAt(w[0] + PGW / 2 + dx * PGW, w[1] + PGH / 2 + dz * PGH);
    }

    /* ---------- drawing helpers ---------- */
    var noiseC = null;
    function paper(g, col, edge) {
      g.setTransform(1, 0, 0, 1, 0, 0); g.globalAlpha = 1; g.globalCompositeOperation = 'source-over';
      g.fillStyle = col; g.fillRect(0, 0, TW, TH);
      if (!noiseC) {
        noiseC = document.createElement('canvas'); noiseC.width = noiseC.height = 256;
        var ng = noiseC.getContext('2d', { willReadFrequently: true }), id = ng.createImageData(256, 256);
        for (var i = 0; i < id.data.length; i += 4) { var v = 120 + Math.random() * 40; id.data[i] = v; id.data[i + 1] = v * 0.97; id.data[i + 2] = v * 0.9; id.data[i + 3] = 255; }
        ng.putImageData(id, 0, 0);
      }
      g.globalAlpha = 0.06; g.fillStyle = g.createPattern(noiseC, 'repeat'); g.fillRect(0, 0, TW, TH); g.globalAlpha = 1;
      /* the paper has yellowed a little toward its edges */
      var gr = g.createRadialGradient(TW / 2, TH / 2, TH * 0.45, TW / 2, TH / 2, TH * 0.75);
      gr.addColorStop(0, 'rgba(160,120,50,0)'); gr.addColorStop(1, 'rgba(160,120,50,' + (edge || 0.12) + ')');
      g.fillStyle = gr; g.fillRect(0, 0, TW, TH);
    }
    function wAt(x, z) {
      var fx = (x + HALF) / 20, fz = (z + HALF) / 20, i = Math.floor(fx), j = Math.floor(fz);
      if (i < 0 || j < 0 || i >= LN - 1 || j >= LN - 1) return 0;
      var tx = fx - i, tz = fz - j, k = j * LN + i;
      return ((LW[k] ? 1 : 0) * (1 - tx) + (LW[k + 1] ? 1 : 0) * tx) * (1 - tz) + ((LW[k + LN] ? 1 : 0) * (1 - tx) + (LW[k + LN + 1] ? 1 : 0) * tx) * tz;
    }
    var landC = document.createElement('canvas'), landG = landC.getContext('2d', { willReadFrequently: true });
    /* water and bush under the streets, sampled from the same 20 m grids the ground is made from */
    function landLayer(g, X0, Z0, x, y, w, h, s, step) {
      var lw = Math.ceil(w / step), lh = Math.ceil(h / step), m = step / s;
      if (lw < 1 || lh < 1) return;
      landC.width = lw; landC.height = lh;
      var id = landG.createImageData(lw, lh), d = id.data, Wv = new Float32Array(lw * lh), i, j, k;
      for (j = 0; j < lh; j++) for (i = 0; i < lw; i++) Wv[j * lw + i] = wAt(X0 + (i + 0.5) * m, Z0 + (j + 0.5) * m);
      for (j = 0; j < lh; j++) for (i = 0; i < lw; i++) {
        k = j * lw + i; var o = k * 4;
        if (Wv[k] > 0.5) {
          var coast = (i > 0 && Wv[k - 1] <= 0.5) || (i < lw - 1 && Wv[k + 1] <= 0.5) || (j > 0 && Wv[k - lw] <= 0.5) || (j < lh - 1 && Wv[k + lw] <= 0.5);
          if (coast) { d[o] = 92; d[o + 1] = 146; d[o + 2] = 186; } else { d[o] = 168; d[o + 1] = 207; d[o + 2] = 226; }
          d[o + 3] = 255;
        } else {
          var t = treeCover(X0 + (i + 0.5) * m, Z0 + (j + 0.5) * m);
          if (t > 0.5) { d[o] = 206; d[o + 1] = 224; d[o + 2] = 182; d[o + 3] = Math.min(230, (t - 0.5) * 900); }
        }
      }
      landG.putImageData(id, 0, 0);
      g.imageSmoothingEnabled = true; g.drawImage(landC, x, y, lw * step, lh * step);
    }
    /* a seeded random stream, so the same destination is always circled the same way */
    function rng(seed) { var s = (seed >>> 0) || 1; return function () { s = (s + 0x6D2B79F5) | 0; var t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
    var inkC = document.createElement('canvas'), inkG = inkC.getContext('2d', { willReadFrequently: true });
    function inkLine(h, pts, w) {
      h.globalCompositeOperation = 'source-over'; h.strokeStyle = '#c8141c'; h.lineWidth = w;
      h.beginPath(); h.moveTo(pts[0][0], pts[0][1]); for (var i = 1; i < pts.length; i++) h.lineTo(pts[i][0], pts[i][1]); h.stroke();
      /* where the pen sat a moment at the start and the end the ink pooled */
      h.fillStyle = '#9c0c14'; [pts[0], pts[pts.length - 1]].forEach(function (p) { h.beginPath(); h.arc(p[0], p[1], w * 0.5, 0, Math.PI * 2); h.fill(); });
      /* a felt tip leaves pale streaks along the stroke */
      h.globalCompositeOperation = 'destination-out'; h.lineWidth = 1.2;
      [-0.28, 0.12, 0.33].forEach(function (f, n) {
        h.strokeStyle = 'rgba(0,0,0,' + (0.22 + n * 0.08) + ')'; h.beginPath();
        for (var i = 0; i < pts.length; i++) {
          var a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)], dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy) || 1;
          var x = pts[i][0] - dy / l * w * f, y = pts[i][1] + dx / l * w * f;
          if (i) h.lineTo(x, y); else h.moveTo(x, y);
        }
        h.stroke();
      });
      h.globalCompositeOperation = 'source-over';
    }
    function texta(g, cx, cy, R, seed, cross) {
      var r = rng(seed), sz = Math.ceil(R * 3 + 40), o = sz / 2;
      inkC.width = sz; inkC.height = sz; var h = inkG; h.clearRect(0, 0, sz, sz); h.lineCap = 'round'; h.lineJoin = 'round';
      /* about one and two-thirds turns, a little lopsided, the loops never quite meeting */
      var turns = 1.5 + r() * 0.4, a0 = r() * Math.PI * 2, rot = r() * Math.PI, ex = 1 + (r() - 0.5) * 0.2, ey = 0.84 + r() * 0.12;
      var p1 = r() * 6, p2 = r() * 6, drift = 0.06 + r() * 0.08, pts = [], N = 110;
      for (var i = 0; i <= N; i++) {
        var t = i / N, a = a0 + t * turns * Math.PI * 2, rr = R * (1 + 0.05 * Math.sin(a * 2 + p1) + 0.03 * Math.sin(a * 5 + p2) + drift * (t - 0.5));
        var x = Math.cos(a) * rr * ex, y = Math.sin(a) * rr * ey;
        pts.push([o + x * Math.cos(rot) - y * Math.sin(rot), o + x * Math.sin(rot) + y * Math.cos(rot)]);
      }
      var w = Math.max(5, R * 0.13);
      inkLine(h, pts, w);
      if (cross) for (var c = 0; c < 2; c++) {
        var an = Math.PI / 4 + c * Math.PI / 2 + (r() - 0.5) * 0.35, L = R * (0.42 + r() * 0.12), bend = (r() - 0.5) * L * 0.3, q = [];
        var ux = Math.cos(an), uy = Math.sin(an), sx = (r() - 0.5) * R * 0.08, sy = (r() - 0.5) * R * 0.08;
        for (var k = 0; k <= 12; k++) { var f = k / 12 * 2 - 1, b = bend * (1 - f * f); q.push([o + sx + ux * L * f - uy * b, o + sy + uy * L * f + ux * b]); }
        inkLine(h, q, w * 0.9);
      }
      g.save(); g.globalCompositeOperation = 'multiply'; g.globalAlpha = 0.88; g.drawImage(inkC, cx - o, cy - o); g.restore();
    }
    function targetKey() { var T = Q.target; return T ? Math.round(T.x) + ',' + Math.round(T.z) : ''; }
    function targetSeed() { var T = Q.target; return T ? (Math.round(T.x) * 73856093) ^ (Math.round(T.z) * 19349663) : 1; }

    /* ---------- a map page ---------- */
    /* rotated label boxes, kept apart by the separating axis test */
    function boxHitAny(L, b) {
      for (var i = 0; i < L.length; i++) {
        var a = L[i]; if (Math.abs(a.x - b.x) > a.r + b.r || Math.abs(a.y - b.y) > a.r + b.r) continue;
        if (obb(a, b)) return true;
      }
      return false;
    }
    function obb(a, b) {
      var ax = [[a.c, a.s], [-a.s, a.c], [b.c, b.s], [-b.s, b.c]], dx = b.x - a.x, dy = b.y - a.y;
      for (var k = 0; k < 4; k++) {
        var u = ax[k][0], v = ax[k][1];
        var ra = a.w * Math.abs(a.c * u + a.s * v) + a.h * Math.abs(-a.s * u + a.c * v);
        var rb = b.w * Math.abs(b.c * u + b.s * v) + b.h * Math.abs(-b.s * u + b.c * v);
        if (Math.abs(dx * u + dy * v) > ra + rb) return false;
      }
      return true;
    }
    function mkBox(x, y, ang, w, h) { return { x: x, y: y, c: Math.cos(ang), s: Math.sin(ang), w: w / 2, h: h / 2, r: Math.hypot(w, h) / 2 }; }
    var STY = [   /* class: fill width, fill, casing */
      [11, '#d9542b', '#5a2414'], [10, '#e0703a', '#6b2c16'], [9, '#ea8f45', '#6b3a1c'], [8, '#f2c14e', '#6b5420'], [7, '#f7de8a', '#6e6040'],
      [5.5, '#ffffff', '#7a746b'], [5.5, '#ffffff', '#7a746b'], [5, '#ffffff', '#8a847a'], [3.5, '#ffffff', '#9a948a']
    ];
    function sty(e) { return STY[Math.min(8, ECL[e])]; }
    function edgesIn(x0, z0, x1, z1) {
      var out = [], cx0 = Math.max(0, Math.floor((x0 + HALF) / GC)), cx1 = Math.min(GN - 1, Math.floor((x1 + HALF) / GC));
      var cz0 = Math.max(0, Math.floor((z0 + HALF) / GC)), cz1 = Math.min(GN - 1, Math.floor((z1 + HALF) / GC));
      stamp++;
      for (var cz = cz0; cz <= cz1; cz++) for (var cx = cx0; cx <= cx1; cx++) {
        var c = cz * GN + cx;
        for (var k = CS[c]; k < CS[c + 1]; k++) { var e = PE[CI[k]]; if (EST[e] !== stamp) { EST[e] = stamp; out.push(e); } }
      }
      return out;
    }
    function drawMapPage(g, n) {
      var w0 = pageWorld(n), X0 = w0[0], Z0 = w0[1], side = n & 1, links = [];
      function px(x) { return MX + (x - X0) * S; } function py(z) { return MY + (z - Z0) * S; }
      paper(g, '#f6f1e3');
      g.save(); g.beginPath(); g.rect(MX, MY, MW, MH); g.clip();
      landLayer(g, X0, Z0, MX, MY, MW, MH, S, 2);
      /* the streets: casings first, then the fills, small roads under big ones */
      var E = edgesIn(X0 - 80, Z0 - 80, X0 + PGW + 80, Z0 + PGH + 80);
      E.sort(function (a, b) { return ECL[b] - ECL[a]; });
      function path(e) {
        g.beginPath();
        for (var i = ES[e]; i < ES[e + 1]; i++) { if (i === ES[e]) g.moveTo(px(PX[i]), py(PZ[i])); else g.lineTo(px(PX[i]), py(PZ[i])); }
      }
      g.lineCap = 'round'; g.lineJoin = 'round';
      var pass, e, q;
      for (pass = 0; pass < 2; pass++) for (q = 0; q < E.length; q++) {
        e = E[q]; var st = sty(e), wd = st[0] * ((EF[e] & 8) ? 0.7 : 1), tun = EF[e] & 4, br = EF[e] & 2;
        path(e);
        if (pass === 0) {
          g.setLineDash(tun ? [7, 5] : []); g.strokeStyle = br ? '#2a2420' : st[2]; g.lineWidth = wd + (br ? 4.2 : 2.4); g.stroke();
        } else {
          g.setLineDash([]); g.strokeStyle = tun ? '#f8f4ea' : st[1]; g.lineWidth = wd; g.stroke();
        }
      }
      g.setLineDash([]);
      /* one-way arrows down the middle of the bigger one-way streets */
      g.fillStyle = '#4a443d';
      for (q = 0; q < E.length; q++) {
        e = E[q]; if (!(EF[e] & 1) || (EF[e] & 8) || ECL[e] < 2) continue;
        var acc = 60;
        for (var i = ES[e]; i < ES[e + 1] - 1; i++) {
          var ax = px(PX[i]), ay = py(PZ[i]), bx = px(PX[i + 1]), by = py(PZ[i + 1]), sl = Math.hypot(bx - ax, by - ay);
          acc += sl;
          if (acc > 150 && sl > 1) {
            acc = 0; var ux = (bx - ax) / sl, uy = (by - ay) / sl, mx = (ax + bx) / 2, my = (ay + by) / 2, aw = Math.min(3, sty(e)[0] * 0.3);
            g.beginPath(); g.moveTo(mx + ux * 7, my + uy * 7); g.lineTo(mx - ux * 5 - uy * aw, my - uy * 5 + ux * aw); g.lineTo(mx - ux * 5 + uy * aw, my - uy * 5 - ux * aw); g.closePath(); g.fill();
          }
        }
      }
      /* the grid */
      g.strokeStyle = 'rgba(70,110,150,0.35)'; g.lineWidth = 1;
      g.beginPath();
      for (var gx = 1; gx < 8; gx++) { g.moveTo(MX + gx * GRID * S, MY); g.lineTo(MX + gx * GRID * S, MY + MH); }
      for (var gz = 1; gz < 11; gz++) { g.moveTo(MX, MY + gz * GRID * S); g.lineTo(MX + MW, MY + gz * GRID * S); }
      g.stroke();
      /* names: suburbs and water first, then the streets, biggest first */
      var placed = [];
      g.textAlign = 'center'; g.textBaseline = 'middle';
      SUBURBS.forEach(function (s) {
        if (s.x < X0 || s.x > X0 + PGW || s.z < Z0 || s.z > Z0 + PGH) return;
        var fs = s[3] ? 38 : 30, x = px(s.x), y = py(s.z);
        g.font = '600 ' + fs + 'px Inter, system-ui, sans-serif';
        var txt = s[0].split('').join(String.fromCharCode(8202)), tw = g.measureText(txt).width;
        x = clamp(x, MX + tw / 2 + 8, MX + MW - tw / 2 - 8); y = clamp(y, MY + fs, MY + MH - fs);
        g.lineWidth = 5; g.strokeStyle = 'rgba(246,241,227,0.85)'; g.strokeText(txt, x, y);
        g.fillStyle = 'rgba(96,78,62,0.78)'; g.fillText(txt, x, y);
        placed.push(mkBox(x, y, 0, tw + 10, fs + 4));
      });
      WATERS.forEach(function (s) {
        if (s.x < X0 || s.x > X0 + PGW || s.z < Z0 || s.z > Z0 + PGH || wAt(s.x, s.z) < 0.5) return;
        g.font = 'italic 34px "EB Garamond", Georgia, serif'; var tw = g.measureText(s[0]).width, x = px(s.x), y = py(s.z);
        g.fillStyle = '#3f6f95'; g.fillText(s[0], x, y); placed.push(mkBox(x, y, 0, tw + 8, 36));
      });
      labelStreets(g, E, px, py, placed);
      g.restore();
      /* the frame, the grid letters and numbers, the page number */
      g.strokeStyle = '#2a2622'; g.lineWidth = 2; g.strokeRect(MX, MY, MW, MH);
      g.fillStyle = '#3d4f63'; g.font = '600 17px Inter, system-ui, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
      for (var c = 0; c < 8; c++) { var lx = MX + (c + 0.5) * GRID * S, L = String.fromCharCode(65 + c); g.fillText(L, lx, MY - 11); g.fillText(L, lx, MY + MH + 13); }
      for (var rr = 0; rr < 11; rr++) { var ly = MY + (rr + 0.5) * GRID * S; g.fillText(String(rr + 1), MX - 20, ly); g.fillText(String(rr + 1), MX + MW + 20, ly); }
      g.fillStyle = '#1d1a17'; g.font = '600 44px "Space Grotesk", Inter, sans-serif'; g.textBaseline = 'alphabetic';
      g.textAlign = side ? 'right' : 'left'; g.fillText(String(n), side ? MX + MW : MX, 46);
      /* the suburbs on this page, in the header */
      var here = SUBURBS.filter(function (s) { return s.x >= X0 && s.x <= X0 + PGW && s.z >= Z0 && s.z <= Z0 + PGH; }).map(function (s) { return s[0].replace('kunanyi / ', ''); });
      g.font = '600 18px Inter, system-ui, sans-serif'; g.fillStyle = '#5b5148';
      var hx = side ? MX + MW - g.measureText(String(n)).width - 120 : MX + 120;
      g.font = '600 18px Inter, system-ui, sans-serif'; g.textAlign = side ? 'right' : 'left';
      g.fillText(here.slice(0, 3).join('  ·  ') || 'HOBART AND SUBURBS', hx, 40);
      /* the pages all round, at the middle of each edge */
      function tab(go, x, y, arrow) {
        if (go < 0) return;
        var t = arrow + ' ' + go; g.font = '600 20px Inter, system-ui, sans-serif'; var tw = g.measureText(t).width + 18;
        g.fillStyle = '#fbf8ef'; g.strokeStyle = '#2a2622'; g.lineWidth = 1.5; g.fillRect(x - tw / 2, y - 15, tw, 30); g.strokeRect(x - tw / 2, y - 15, tw, 30);
        g.fillStyle = '#1d1a17'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(t, x, y + 1);
        links.push({ x0: x - tw / 2 - 8, y0: y - 23, x1: x + tw / 2 + 8, y1: y + 23, go: go >> 1 });
      }
      tab(neighbour(n, 0, -1), MX + MW / 2, MY + 20, '▲');
      tab(neighbour(n, 0, 1), MX + MW / 2, MY + MH - 20, '▼');
      if (side) tab(neighbour(n, 1, 0), MX + MW - 46, MY + MH / 2, '▶'); else tab(neighbour(n, -1, 0), MX + 46, MY + MH / 2, '◀');
      /* a scale on the right-hand pages */
      g.textBaseline = 'middle';
      if (side) {
        var sx = MX + MW - 260, sy = MY + MH + 48, k500 = 500 * S;
        g.fillStyle = '#2a2622'; g.fillRect(sx, sy - 3, k500, 6); g.fillStyle = '#f6f1e3'; g.fillRect(sx + k500 / 4, sy - 2, k500 / 4, 4); g.fillRect(sx + k500 * 3 / 4, sy - 2, k500 / 4, 4);
        g.font = '500 15px Inter, system-ui, sans-serif'; g.fillStyle = '#2a2622'; g.textAlign = 'center';
        g.fillText('0', sx, sy + 16); g.fillText('250', sx + k500 / 2, sy + 16); g.fillText('500 m', sx + k500, sy + 16);
        g.textAlign = 'right'; g.fillText('Scale 1 : 15 000', sx - 16, sy + 1);
      } else {
        g.font = '500 15px Inter, system-ui, sans-serif'; g.fillStyle = '#5b5148'; g.textAlign = 'left';
        g.fillText('Key map pages 2 – 3', MX, MY + MH + 48);
      }
      /* the destination, circled in texta */
      var T = Q.target;
      if (T && T.x > X0 - 300 && T.x < X0 + PGW + 300 && T.z > Z0 - 300 && T.z < Z0 + PGH + 300) texta(g, px(T.x), py(T.z), 64, targetSeed(), true);
      LINKS.set(n, links);
    }
    /* street names along the streets, joined up across junctions so a name has room to sit */
    function labelStreets(g, E, px, py, placed) {
      var on = new Set(E), used = new Set(), chains = [];
      function pts(e, rev) { var a = []; for (var i = ES[e]; i < ES[e + 1]; i++) a.push([px(PX[i]), py(PZ[i])]); if (rev) a.reverse(); return a; }
      function extend(chain, v, last) {
        for (var guard = 0; guard < 60; guard++) {
          var best = -1, bestEnd = 0, bestDot = 0.6;
          var lp = chain[chain.length - 1], pp = chain[Math.max(0, chain.length - 3)], dx = lp[0] - pp[0], dy = lp[1] - pp[1], dl = Math.hypot(dx, dy) || 1;
          for (var q = VAS[v]; q < VAS[v + 1]; q++) {
            var f = VAI[q] >> 1, end = VAI[q] & 1;
            if (used.has(f) || !on.has(f) || ENM[f] !== ENM[last] || f === last) continue;
            var P = pts(f, end === 1); if (P.length < 2) continue;
            var ex = P[Math.min(2, P.length - 1)][0] - P[0][0], ey = P[Math.min(2, P.length - 1)][1] - P[0][1], el = Math.hypot(ex, ey) || 1, dot = (ex * dx + ey * dy) / (el * dl);
            if (dot > bestDot) { bestDot = dot; best = f; bestEnd = end; }
          }
          if (best < 0) return;
          used.add(best); var P2 = pts(best, bestEnd === 1); for (var k = 1; k < P2.length; k++) chain.push(P2[k]);
          v = bestEnd === 1 ? EA[best] : EB[best]; last = best;
        }
      }
      E.forEach(function (e) {
        if (used.has(e) || !ENM[e] || !NAMES[ENM[e]] || (EF[e] & 8)) return;
        used.add(e);
        var fwd = pts(e, false); extend(fwd, EB[e], e);
        var back = pts(e, true); extend(back, EA[e], e);
        var chain = back.reverse().concat(fwd.slice(1));
        var len = 0; for (var i = 1; i < chain.length; i++) len += Math.hypot(chain[i][0] - chain[i - 1][0], chain[i][1] - chain[i - 1][1]);
        chains.push({ e: e, pts: chain, len: len, cl: ECL[e] });
      });
      chains.sort(function (a, b) { return a.cl - b.cl || b.len - a.len; });
      var namedAt = new Map();
      chains.forEach(function (C) {
        var major = C.cl <= 4, fs = C.cl <= 2 ? 23 : major ? 21 : 19;
        var txt = shortName(NAMES[ENM[C.e]], major);
        g.font = (major ? '600 ' : '500 ') + fs + 'px Inter, system-ui, sans-serif';
        var tw = g.measureText(txt).width * 0.88 + 10;
        if (C.len < tw + 6) return;
        /* cumulative length along the chain */
        var P = C.pts, cum = [0]; for (var i = 1; i < P.length; i++) cum.push(cum[i - 1] + Math.hypot(P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1]));
        function at(s) { var j = 1; while (j < P.length - 1 && cum[j] < s) j++; var t = (s - cum[j - 1]) / ((cum[j] - cum[j - 1]) || 1); return [P[j - 1][0] + (P[j][0] - P[j - 1][0]) * t, P[j - 1][1] + (P[j][1] - P[j - 1][1]) * t, j]; }
        var spots = namedAt.get(ENM[C.e]) || [], cands = [];
        for (var s = tw / 2 + 2; s <= C.len - tw / 2 - 2; s += 22) cands.push(s);
        cands.sort(function (a, b) { return Math.abs(a - C.len / 2) - Math.abs(b - C.len / 2); });
        var made = 0;
        for (var ci = 0; ci < cands.length && made < 3; ci++) {
          var s0 = cands[ci], A = at(s0 - tw / 2), B = at(s0 + tw / 2), mx = (A[0] + B[0]) / 2, my = (A[1] + B[1]) / 2;
          if (mx < MX + 12 || mx > MX + MW - 12 || my < MY + 12 || my > MY + MH - 12) continue;
          if (spots.some(function (p) { return Math.hypot(p[0] - mx, p[1] - my) < 420; })) continue;
          /* the stretch under the name must be nearly straight */
          var cx = B[0] - A[0], cy = B[1] - A[1], cl = Math.hypot(cx, cy) || 1, dev = 0;
          for (var j = A[2]; j < B[2]; j++) dev = Math.max(dev, Math.abs((P[j][0] - A[0]) * cy - (P[j][1] - A[1]) * cx) / cl);
          if (dev > 4 + fs * 0.12) continue;
          var ang = Math.atan2(cy, cx); if (ang > Math.PI / 2) ang -= Math.PI; else if (ang < -Math.PI / 2) ang += Math.PI;
          var box = mkBox(mx, my, ang, tw, fs + 4), ca = Math.abs(box.c), sa = Math.abs(box.s);
          var ex = box.w * ca + box.h * sa, ey = box.w * sa + box.h * ca;
          if (mx - ex < MX + 2 || mx + ex > MX + MW - 2 || my - ey < MY + 2 || my + ey > MY + MH - 2) continue;
          if (boxHitAny(placed, box)) continue;
          placed.push(box); spots.push([mx, my]); made++;
          g.save(); g.translate(mx, my); g.rotate(ang); g.scale(0.88, 1);
          g.lineWidth = 4.5; g.strokeStyle = 'rgba(250,247,238,0.92)'; g.strokeText(txt, 0, 1);
          g.fillStyle = major ? '#1d1a17' : '#2e2a26'; g.fillText(txt, 0, 1);
          g.restore();
          if (C.len < 900) break;
        }
        namedAt.set(ENM[C.e], spots);
      });
    }

    /* ---------- the key map, across pages 2 and 3 ---------- */
    function drawKeyPage(g, side) {
      paper(g, '#f6f1e3');
      var K = KEY, links = [];
      g.save(); g.translate(-side * TW, 0);
      /* the part of the map on this page */
      var a = Math.max(K.ox, side * TW), b = Math.min(K.ox + K.w, side * TW + TW);
      landLayer(g, K.X0 + (a - K.ox) / K.s, K.Z0, a, K.oy, b - a, K.h, K.s, 2);
      function kx(x) { return K.ox + (x - K.X0) * K.s; } function ky(z) { return K.oy + (z - K.Z0) * K.s; }
      g.lineCap = 'round'; g.lineJoin = 'round';
      [[4, 0.9, '#c9a45a'], [3, 1.3, '#d9a338'], [2, 1.8, '#d9762f'], [1, 2.2, '#c8502a'], [0, 2.6, '#b83a22']].forEach(function (L) {
        g.beginPath();
        for (var e = 0; e < NE; e++) {
          if (ECL[e] !== L[0]) continue;
          for (var i = ES[e]; i < ES[e + 1]; i++) { var x = kx(PX[i]), y = ky(PZ[i]); if (i === ES[e]) g.moveTo(x, y); else g.lineTo(x, y); }
        }
        g.strokeStyle = L[2]; g.lineWidth = L[1]; g.stroke();
      });
      /* the map pages, each spread a box with its page numbers */
      var cw = 2 * PGW * K.s, ch = PGH * K.s;
      g.textAlign = 'center'; g.textBaseline = 'middle';
      for (var k = 2; k < NSP - 1; k++) {
        var sp = SPREADS[k], x0 = kx(2 * sp.sc * PGW - 1000), y0 = ky(sp.r * PGH - PGH / 2);
        g.strokeStyle = 'rgba(40,70,120,0.75)'; g.lineWidth = 1.2; g.strokeRect(x0, y0, cw, ch);
        g.strokeStyle = 'rgba(40,70,120,0.3)'; g.setLineDash([3, 3]); g.beginPath(); g.moveTo(x0 + cw / 2, y0 + 2); g.lineTo(x0 + cw / 2, y0 + ch - 2); g.stroke(); g.setLineDash([]);
        g.font = '600 ' + Math.round(Math.min(19, ch * 0.34)) + 'px Inter, system-ui, sans-serif';
        g.lineWidth = 3; g.strokeStyle = 'rgba(246,241,227,0.9)'; g.strokeText(String(2 * k), x0 + cw * 0.25, y0 + ch / 2); g.strokeText(String(2 * k + 1), x0 + cw * 0.75, y0 + ch / 2);
        g.fillStyle = '#1f3a66'; g.fillText(String(2 * k), x0 + cw * 0.25, y0 + ch / 2); g.fillText(String(2 * k + 1), x0 + cw * 0.75, y0 + ch / 2);
        var lx0 = x0 - side * TW, lx1 = lx0 + cw;
        if (lx1 > 0 && lx0 < TW) links.push({ x0: lx0, y0: y0, x1: lx1, y1: y0 + ch, go: k });
      }
      /* the bigger places */
      SUBURBS.forEach(function (s) {
        if (!s[3]) return;
        var x = kx(s.x), y = ky(s.z) - ch * 0.5;
        g.font = '600 15px Inter, system-ui, sans-serif'; g.lineWidth = 3.5; g.strokeStyle = 'rgba(246,241,227,0.95)'; g.strokeText(s[0].replace('kunanyi / ', ''), x, y);
        g.fillStyle = '#5a4634'; g.fillText(s[0].replace('kunanyi / ', ''), x, y);
      });
      /* titles and a key to the roads */
      g.fillStyle = '#1d1a17'; g.textAlign = 'left'; g.textBaseline = 'alphabetic';
      g.font = '600 56px "Space Grotesk", Inter, sans-serif'; g.fillText('KEY MAP', 60, 84);
      g.font = '500 20px Inter, system-ui, sans-serif'; g.fillStyle = '#5b5148'; g.fillText('Hobart and suburbs  ·  each box is a spread of two pages', 330, 80);
      g.textAlign = 'right'; g.font = '600 44px "Space Grotesk", Inter, sans-serif'; g.fillStyle = '#1d1a17'; g.fillText(String(3), 2048 - 40, 70);
      g.textAlign = 'left'; g.fillText(String(2), 40, 1420);
      var lx = 1180, ly = 1412;
      [['Freeway', '#d9542b'], ['Highway', '#e0703a'], ['Main road', '#ea8f45'], ['Secondary', '#f2c14e'], ['Street', '#ffffff']].forEach(function (L) {
        g.fillStyle = '#6b5f50'; g.fillRect(lx, ly - 9, 34, 10); g.fillStyle = L[1]; g.fillRect(lx + 1.5, ly - 7.5, 31, 7);
        g.fillStyle = '#3d362f'; g.font = '500 16px Inter, system-ui, sans-serif'; g.fillText(L[0], lx + 42, ly); lx += 42 + g.measureText(L[0]).width + 26;
      });
      /* the destination's spread, ringed in the same texta */
      var T = Q.target, tk = T ? spreadAt(T.x, T.z) : -1;
      if (tk >= 2) { var ts = SPREADS[tk]; texta(g, kx(2 * ts.sc * PGW - 1000) + cw / 2, ky(ts.r * PGH - PGH / 2) + ch / 2, cw * 0.62, targetSeed() + 7, false); }
      g.restore();
      LINKS.set(2 + side, links);
    }

    /* ---------- the front and back ---------- */
    function drawTitle(g) {
      paper(g, '#f4eedd', 0.16);
      g.fillStyle = '#9a2a1b'; g.fillRect(0, 110, TW, 330);
      g.fillStyle = '#f4e6c8'; g.textAlign = 'center'; g.textBaseline = 'alphabetic';
      g.font = '600 150px "Space Grotesk", Inter, sans-serif'; g.fillText('HOBART', TW / 2, 290);
      g.font = '600 50px Inter, system-ui, sans-serif'; g.fillText('S T R E E T   D I R E C T O R Y', TW / 2, 380);
      g.fillStyle = '#2a2622'; g.font = 'italic 46px "EB Garamond", Georgia, serif'; g.fillText('and suburbs', TW / 2, 510);
      g.font = '500 24px Inter, system-ui, sans-serif'; g.fillText('1978  ·  FOURTEENTH EDITION', TW / 2, 560);
      /* the whole district in miniature */
      var K = KEY, ms = Math.min(760 / K.w, 560 / K.h) * K.s, mw = K.w / K.s * ms, mh = K.h / K.s * ms, mx = (TW - mw) / 2, my = 620;
      landLayer(g, K.X0, K.Z0, mx, my, mw, mh, ms, 2);
      g.strokeStyle = '#2a2622'; g.lineWidth = 1.5; g.strokeRect(mx, my, mw, mh);
      g.beginPath();
      for (var e = 0; e < NE; e++) {
        if (ECL[e] > 3) continue;
        for (var i = ES[e]; i < ES[e + 1]; i++) { var x = mx + (PX[i] - K.X0) * ms, y = my + (PZ[i] - K.Z0) * ms; if (i === ES[e]) g.moveTo(x, y); else g.lineTo(x, y); }
      }
      g.strokeStyle = '#b8452a'; g.lineWidth = 1.2; g.stroke();
      g.fillStyle = '#2a2622'; g.font = '500 24px Inter, system-ui, sans-serif';
      g.fillText('Key map  pages 2 – 3      Maps  pages 4 – ' + LASTMAP, TW / 2, 1290);
      g.font = '500 20px Inter, system-ui, sans-serif'; g.fillStyle = '#5b5148';
      g.fillText('Every street within 30 km of the G.P.O.   Scale 1 : 15 000', TW / 2, 1330);
      /* biro on the title page */
      g.save(); g.translate(700, 92); g.rotate(-0.05); g.fillStyle = 'rgba(32,58,140,0.88)'; g.font = 'italic 38px "EB Garamond", Georgia, serif'; g.textAlign = 'center';
      g.fillText('Dad’s — keep in the glovebox', 0, 0); g.restore();
      g.textAlign = 'right'; g.font = '600 30px "Space Grotesk", Inter, sans-serif'; g.fillStyle = '#1d1a17'; g.fillText('1', TW - 40, 1410);
    }
    function drawCard(g, back, n) {
      paper(g, back === 2 ? '#f6f1e3' : '#d9ccb0', 0.2);
      g.fillStyle = '#3d362f'; g.textAlign = 'center'; g.textBaseline = 'alphabetic';
      if (back === 0) {
        g.strokeStyle = '#3d362f'; g.lineWidth = 2; g.strokeRect(150, 260, TW - 300, 260);
        g.font = '600 34px Inter, system-ui, sans-serif'; g.fillText('IN AN EMERGENCY', TW / 2, 330);
        g.font = '500 26px Inter, system-ui, sans-serif'; g.fillText('Police  ·  Fire  ·  Ambulance', TW / 2, 395);
        g.font = '600 64px "Space Grotesk", Inter, sans-serif'; g.fillText('Dial 000', TW / 2, 480);
        g.save(); g.translate(TW / 2, 820); g.rotate(0.04); g.fillStyle = 'rgba(32,58,140,0.85)'; g.font = 'italic 40px "EB Garamond", Georgia, serif';
        g.fillText('Tom — rego due in March', 0, 0); g.restore();
      } else if (back === 2) {
        g.font = '600 40px "Space Grotesk", Inter, sans-serif'; g.textAlign = 'left'; g.fillText('NOTES', 60, 110);
        g.strokeStyle = 'rgba(70,110,150,0.4)'; g.lineWidth = 1.2; g.beginPath();
        for (var y = 170; y < 1380; y += 48) { g.moveTo(60, y); g.lineTo(TW - 60, y); }
        g.stroke();
        g.font = '600 30px "Space Grotesk", Inter, sans-serif'; g.fillText(String(n), 40, 1420);
      }
    }
    function drawPage(g, n) {
      var sp = SPREADS[n >> 1], side = n & 1;
      g.setTransform(1, 0, 0, 1, 0, 0);
      if (sp.kind === 'map') drawMapPage(g, n);
      else if (sp.kind === 'key') drawKeyPage(g, side);
      else if (sp.kind === 'front') { if (side) drawTitle(g); else drawCard(g, 0, n); }
      else if (side) drawCard(g, 1, n); else drawCard(g, 2, n);
    }
    function pageKey(n) {
      var sp = SPREADS[n >> 1]; if (!sp) return '';
      if (sp.kind === 'key') return 'k' + targetKey();
      if (sp.kind !== 'map' || !Q.target) return '-';
      var w = pageWorld(n), T = Q.target;
      return (T.x > w[0] - 300 && T.x < w[0] + PGW + 300 && T.z > w[1] - 300 && T.z < w[1] + PGH + 300) ? 't' + targetKey() : '-';
    }

    /* ---------- page textures: a few canvases, drawn as they are needed ---------- */
    var cache = new Map(), useN = 0, pinned = [], POOL = 8, ANISO = Math.min(8, renderer.capabilities.getMaxAnisotropy());
    function newEntry() {
      var c = document.createElement('canvas'); c.width = TW; c.height = TH;
      var t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = ANISO;
      return { c: c, g: c.getContext('2d', { willReadFrequently: true }), tex: t, key: null, used: 0 };
    }
    function pageTex(n) {
      var e = cache.get(n), want = pageKey(n);
      if (e && e.key === want) { e.used = ++useN; return e.tex; }
      if (!e) {
        if (cache.size >= POOL) {
          var old = -1, ou = 1e18;
          cache.forEach(function (v, k) { if (pinned.indexOf(k) < 0 && v.used < ou) { ou = v.used; old = k; } });
          if (old >= 0) { e = cache.get(old); cache.delete(old); }
        }
        if (!e) e = newEntry();
        cache.set(n, e);
      }
      drawPage(e.g, n); e.key = want; e.tex.needsUpdate = true; e.used = ++useN;
      return e.tex;
    }
    /* after the graphics card has been reset: the open pages at once, the others when they are next wanted */
    function redraw() { noiseC = null; cache.forEach(function (e) { e.key = null; }); pinned.forEach(pageTex); }
    /* draw the pages either side ahead of time, a page at a time when the browser is idle */
    var ahead = [], aheadBusy = false;
    function prefetch() {
      ahead = [];
      [cur + 1, cur - 1, cur + 2].forEach(function (k) { if (k >= 0 && k < NSP) ahead.push(2 * k, 2 * k + 1); });
      if (!aheadBusy) idle();
    }
    function idle() {
      aheadBusy = true;
      var go = function () {
        while (ahead.length) { var n = ahead.shift(), e = cache.get(n); if (!e || e.key !== pageKey(n)) { if (!anim && shown()) pageTex(n); break; } }
        if (ahead.length) idle(); else aheadBusy = false;
      };
      if (window.requestIdleCallback) requestIdleCallback(go, { timeout: 600 }); else setTimeout(go, 120);
    }

    /* ---------- the book ---------- */
    var book = new THREE.Group(); book.visible = false; var bookSeat = new THREE.Group(); bookSeat.position.y = sigma.cab; carG.add(bookSeat); bookSeat.add(book);
    var uBookL = { value: new THREE.Vector3() };
    var blank = new THREE.CanvasTexture(document.createElement('canvas'));
    function pageMat(back) {
      return litMaterial(std({ color: 0xffffff, map: blank, roughness: 0.94, metalness: 0, side: back ? THREE.BackSide : THREE.FrontSide }),
        { key: 'mapbook' + (back ? 'b' : ''), uniforms: { uBookL: uBookL }, fhead: 'uniform vec3 uBookL;\n', pre: 'gl_FragColor.rgb += diffuseColor.rgb * uBookL;' });
    }
    function lift(d) { return 0.011 * (1 - Math.exp(-d / 0.016)) - 0.0025 * (d / BW) * (d / BW); }
    var NXP = 22;
    function pageGeom(sign) {
      var pos = [], uv = [], idx = [], i;
      for (i = 0; i <= NXP; i++) {
        var d = BW * Math.pow(i / NXP, 1.5), x = sign * d, u = sign > 0 ? d / BW : 1 - d / BW;
        pos.push(x, -BH / 2, lift(d), x, BH / 2, lift(d)); uv.push(u, 0, u, 1);
      }
      for (i = 0; i < NXP; i++) { var a = i * 2; if (sign > 0) idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3); else idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
      var g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
      g.setIndex(idx); g.computeVertexNormals(); g.computeBoundingSphere(); return g;
    }
    var matL = pageMat(), matR = pageMat(), matF = pageMat(), matB = pageMat(true);
    var pagesL = new THREE.Mesh(pageGeom(-1), matL), pagesR = new THREE.Mesh(pageGeom(1), matR);
    book.add(pagesL); book.add(pagesR);
    /* the leaf that turns: one strip, its two faces drawn by two meshes that share the shape */
    var LNX = 26, leafPos = new Float32Array((LNX + 1) * 2 * 3), leafG = new THREE.BufferGeometry(), leafGB = new THREE.BufferGeometry();
    (function () {
      var uvF = [], uvB = [], idx = [];
      for (var i = 0; i <= LNX; i++) for (var j = 0; j < 2; j++) { uvF.push(i / LNX, j); uvB.push(1 - i / LNX, j); }
      for (i = 0; i < LNX; i++) { var a = i * 2; idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3); }
      var pa = new THREE.BufferAttribute(leafPos, 3); pa.setUsage(THREE.DynamicDrawUsage);
      var na = new THREE.BufferAttribute(new Float32Array(leafPos.length), 3);
      leafG.setAttribute('position', pa); leafG.setAttribute('normal', na); leafG.setAttribute('uv', new THREE.Float32BufferAttribute(uvF, 2)); leafG.setIndex(idx);
      leafGB.setAttribute('position', pa); leafGB.setAttribute('normal', na); leafGB.setAttribute('uv', new THREE.Float32BufferAttribute(uvB, 2)); leafGB.setIndex(idx);
    })();
    var leafF = new THREE.Mesh(leafG, matF), leafB = new THREE.Mesh(leafGB, matB);
    leafF.frustumCulled = leafB.frustumCulled = false; leafF.visible = leafB.visible = false;
    book.add(leafF); book.add(leafB);
    function setLeaf(th, curl) {
      var x = 0, z = 0, ds = BW / LNX, st = Math.sin(th);
      for (var i = 0; i <= LNX; i++) {
        if (i) {
          var s = (i - 0.5) / LNX, ph = clamp(th + curl * 0.95 * st * Math.pow(s, 1.3) - curl * 0.25 * st * (1 - s), 0, Math.PI);
          x += Math.cos(ph) * ds; z += Math.sin(ph) * ds;
        }
        var zz = z + lift(Math.abs(x)) * (1 - st) + 0.0009;
        for (var j = 0; j < 2; j++) { var o = (i * 2 + j) * 3; leafPos[o] = x; leafPos[o + 1] = j ? BH / 2 : -BH / 2; leafPos[o + 2] = zz; }
      }
      leafG.attributes.position.needsUpdate = true; leafG.computeVertexNormals(); leafG.attributes.normal.needsUpdate = true;
    }
    /* the page blocks under each side, thicker on the side already read, and the boards */
    var edgeMat = litMaterial(std({ color: new THREE.Color('#e6dcc3'), roughness: 1 }), { key: 'bookedge' });
    var coverMat = litMaterial(std({ color: new THREE.Color('#8e2a1c'), roughness: 0.7 }), { key: 'bookcover' });
    var blockG = new THREE.BoxGeometry(1, 1, 1); blockG.translate(0.5, 0, -0.5);
    var stackL = new THREE.Mesh(blockG, edgeMat), stackR = new THREE.Mesh(blockG, edgeMat), coverL = new THREE.Mesh(blockG, coverMat), coverR = new THREE.Mesh(blockG, coverMat);
    [stackL, stackR, coverL, coverR].forEach(function (m) { book.add(m); });
    function setBlocks(f) {
      var T = 0.018, tl = 0.002 + T * f, tr = 0.002 + T * (1 - f);
      stackL.scale.set(BW - 0.05, BH - 0.003, tl + 0.008); stackL.position.set(-(BW - 0.001), 0, 0.008);
      stackR.scale.set(BW - 0.05, BH - 0.003, tr + 0.008); stackR.position.set(0.05 - 0.001, 0, 0.008);
      coverL.scale.set(BW + 0.006, BH + 0.008, 0.0025); coverL.position.set(-(BW + 0.006), 0, -tl);
      coverR.scale.set(BW + 0.006, BH + 0.008, 0.0025); coverR.position.set(0, 0, -tr);
    }
    [pagesL, pagesR, leafF, leafB, stackL, stackR, coverL, coverR].forEach(function (m) { m.castShadow = false; m.receiveShadow = true; }); noProbe(book);
    var pickables = [pagesL, pagesR, stackL, stackR, coverL, coverR];

    /* ---------- where the book is: down in the lap, or up to read ---------- */
    var EYE = new THREE.Vector3(0.02, 1.2, 0.36), UPV = new THREE.Vector3(0, 1, 0);
    var REST = new THREE.Vector3(), STOW = new THREE.Vector3(0.2, 0.55, 0.12), RDIR = new THREE.Vector3(1, -0.158, -0.231).normalize();
    var qRest = new THREE.Quaternion(), qUp = new THREE.Quaternion(), pUp = new THREE.Vector3(), tv = new THREE.Vector3(), tv2 = new THREE.Vector3();
    var xA = new THREE.Vector3(), yA = new THREE.Vector3(), zA = new THREE.Vector3(), m4 = new THREE.Matrix4();
    function basis(q, n, roll) {
      zA.copy(n).normalize(); xA.crossVectors(UPV, zA).normalize(); yA.crossVectors(zA, xA);
      if (roll) { var c = Math.cos(roll), s = Math.sin(roll); tv.copy(xA).multiplyScalar(c).addScaledVector(yA, s); yA.multiplyScalar(c).addScaledVector(xA, -s); xA.copy(tv); }
      m4.makeBasis(xA, yA, zA); q.setFromRotationMatrix(m4);
    }
    function setRest(x, y, z, up, roll) { REST.set(x, y, z); tv2.subVectors(EYE, REST).normalize(); tv2.y += up; basis(qRest, tv2, roll); }
    setRest(0.36, 0.925, 0.075, 0.9, 0.3);
    var st = { hold: 0, holdT: 1, raise: 0, raiseT: 0, zoom: 0, zoomT: 0, ox: 0, oy: 0, dist: 0.43 };
    var cur = -1, anim = null, lastTarget = undefined, drag = null, scrollDown = 0, hinted = false;
    function allowed() { return camMode === 1 && (Q.mode === 'off' || Q.mode === 'drive') && !document.body.classList.contains('cine'); }
    function shown() { return book.visible && st.hold > 0.6 && !!NSP; }
    function ease(t) { return t * t * (3 - 2 * t); }
    function assign() {
      if (anim) return;
      pinned = [2 * cur, 2 * cur + 1];
      matL.map = pageTex(2 * cur); matR.map = pageTex(2 * cur + 1);
      setBlocks(cur / Math.max(1, NSP - 1));
    }
    function flipTo(k) {
      if (k < 0 || k >= NSP) return;
      if (anim) { anim.queue = k; return; }
      if (k === cur) return;
      var dir = k > cur ? 1 : -1;
      pinned = [2 * cur, 2 * cur + 1, 2 * k, 2 * k + 1];
      if (dir > 0) { matR.map = pageTex(2 * k + 1); matF.map = pageTex(2 * cur + 1); matB.map = pageTex(2 * k); }
      else { matL.map = pageTex(2 * k); matF.map = pageTex(2 * k + 1); matB.map = pageTex(2 * cur); }
      anim = { from: cur, to: k, dir: dir, t: 0, queue: -1 };
      leafF.visible = leafB.visible = true; setLeaf(dir > 0 ? 0 : Math.PI, dir);
      if (Sound.page) Sound.page();
    }
    function stepAnim(dt) {
      if (!anim) return;
      anim.t = Math.min(1, anim.t + dt / 0.62);
      var e = ease(anim.t), th = anim.dir > 0 ? e * Math.PI : (1 - e) * Math.PI;
      setLeaf(th, anim.dir);
      setBlocks((anim.from + (anim.to - anim.from) * e) / Math.max(1, NSP - 1));
      if (anim.t >= 1) {
        cur = anim.to; var q = anim.queue; anim = null; leafF.visible = leafB.visible = false;
        assign(); prefetch();
        if (q >= 0 && q !== cur) flipTo(q);
      }
    }
    function openAt(k, animate) {
      if (k < 0) k = 2;
      if (cur < 0 || !animate || !shown()) { cur = k; anim = null; leafF.visible = leafB.visible = false; assign(); prefetch(); }
      else flipTo(k);
    }

    function update(dt) {
      var want = allowed() && st.holdT > 0;
      st.hold = clamp(st.hold + (want ? dt : -dt) * 2.2, 0, 1);
      book.visible = st.hold > 0.02 && camMode === 1;
      if (!book.visible) { st.raise = st.raiseT = 0; if (drag) drag = null; document.body.classList.remove('reading'); document.body.classList.remove('bookheld'); return; }
      if (!ensure()) { book.visible = false; return; }
      /* a new destination: open the book at its page; with none, at the page you are on */
      if (Q.target !== lastTarget) {
        lastTarget = Q.target;
        if (Q.target) openAt(spreadAt(Q.target.x, Q.target.z), true);
        else if (cur < 0) openAt(spreadAt(car.x, car.z), false);
        else assign();
      }
      if (cur < 0) openAt(spreadAt(car.x, car.z), false);
      stepAnim(dt);
      st.raise += (st.raiseT - st.raise) * Math.min(1, dt * 7);
      st.zoom += (st.zoomT - st.zoom) * Math.min(1, dt * 8);
      st.dist = 0.43 + (0.24 - 0.43) * st.zoom;
      /* up to read: in front of the eyes, a little left and down, facing them */
      tv.copy(RDIR).negate().addScaledVector(UPV, 0.12); basis(qUp, tv, 0.035);
      pUp.copy(EYE).addScaledVector(RDIR, st.dist).addScaledVector(xA, st.ox).addScaledVector(yA, st.oy);
      var r = ease(clamp(st.raise, 0, 1)), h = ease(st.hold);
      book.position.lerpVectors(REST, pUp, r); book.quaternion.copy(qRest).slerp(qUp, r);
      book.position.lerpVectors(STOW, book.position, h);
      book.updateMatrix();
      document.body.classList.toggle('reading', st.raiseT > 0.5); document.body.classList.add('bookheld');
      if (!hinted && st.hold > 0.9) { hinted = true; var hb = $('bookHint'); if (hb) { hb.hidden = false; requestAnimationFrame(function () { hb.classList.add('on'); }); setTimeout(function () { hb.classList.remove('on'); setTimeout(function () { hb.hidden = true; }, 900); }, 9000); } }
      /* paper in the dark: the interior light comes on to read by */
      var night = LIT.uNight.value;
      uBookL.value.set(1.0, 0.84, 0.62).multiplyScalar((0.03 + night * (0.07 + 0.2 * r)) * h);
    }
    /* where the left hand holds it: under the spine, near the bottom */
    var GRIP = new THREE.Vector3(0, -BH / 2 + 0.035, -0.03);
    function grip(out, tan) {
      if (!book.visible) return 0;
      out.copy(GRIP).applyMatrix4(book.matrix);
      tan.set(0, 1, 0).applyQuaternion(book.quaternion);
      return ease(st.hold);
    }

    /* ---------- the mouse ---------- */
    var ray = new THREE.Raycaster(), ndc = new THREE.Vector2(); ray.layers.enable(1);
    function pick(ev) {
      if (!shown()) return null;
      var rc = canvas.getBoundingClientRect();
      ndc.set(((ev.clientX - rc.left) / rc.width) * 2 - 1, -((ev.clientY - rc.top) / rc.height) * 2 + 1);
      ray.setFromCamera(ndc, camera);
      var hit = ray.intersectObjects(pickables, false)[0];
      if (!hit) return null;
      if (hit.object === pagesL || hit.object === pagesR) return { side: hit.object === pagesL ? 0 : 1, x: hit.uv.x * TW, y: (1 - hit.uv.y) * TH };
      return { side: -1 };
    }
    function linkAt(p) {
      var L = LINKS.get(2 * cur + p.side); if (!L) return null;
      for (var i = 0; i < L.length; i++) if (p.x >= L[i].x0 && p.x <= L[i].x1 && p.y >= L[i].y0 && p.y <= L[i].y1) return L[i];
      return null;
    }
    function click(p) {
      if (p.side < 0) return;
      var L = linkAt(p);
      if (L) { flipTo(L.go); return; }
      var base = anim ? (anim.queue >= 0 ? anim.queue : anim.to) : cur;
      flipTo(clamp(base + (p.side ? 1 : -1), 0, NSP - 1));
    }
    function down(ev) {
      var p = pick(ev); if (!p) return false;
      drag = { x: ev.clientX, y: ev.clientY, lx: ev.clientX, ly: ev.clientY, p: p, moved: false, up: st.raiseT > 0.5 };
      if (!drag.up) st.raiseT = 1;
      return true;
    }
    function move(ev) {
      if (drag) {
        var dx = ev.clientX - drag.lx, dy = ev.clientY - drag.ly;
        if (!drag.moved && Math.hypot(ev.clientX - drag.x, ev.clientY - drag.y) > 5) drag.moved = true;
        if (drag.moved && st.raise > 0.5) {
          var k = st.dist * 2 * Math.tan(camera.fov * Math.PI / 360) / Math.max(1, canvas.clientHeight);
          st.ox = clamp(st.ox + dx * k, -0.16, 0.13); st.oy = clamp(st.oy - dy * k, -0.12, 0.1);
          canvas.style.cursor = 'grabbing';
        }
        drag.lx = ev.clientX; drag.ly = ev.clientY;
        return true;
      }
      var p = camMode === 1 ? pick(ev) : null;
      canvas.style.cursor = p ? (st.raiseT < 0.5 ? 'zoom-in' : (p.side >= 0 ? 'pointer' : 'grab')) : '';
      return false;
    }
    function up() {
      if (!drag) return false;
      if (!drag.moved && drag.up) click(drag.p);
      drag = null; canvas.style.cursor = '';
      return true;
    }
    function away() { if (book.visible && st.raiseT > 0.5) st.raiseT = 0; }
    function wheel(ev) {
      if (!shown()) return false;
      var dy = ev.deltaY * (ev.deltaMode === 1 ? 33 : ev.deltaMode === 2 ? 400 : 1);
      if (st.raiseT < 0.5) { if (dy < 0) st.raiseT = 1; return true; }
      if (st.zoomT <= 0 && dy > 0) { scrollDown += dy; if (scrollDown > 240) { st.raiseT = 0; scrollDown = 0; } return true; }
      scrollDown = 0;
      st.zoomT = clamp(st.zoomT - dy * 0.0011, 0, 1);
      if (st.zoomT === 0) { st.ox *= 0.5; st.oy *= 0.5; }
      return true;
    }
    function key(code) {
      if (code === 'KeyB') { st.holdT = st.holdT > 0 ? 0 : 1; if (!st.holdT) st.raiseT = 0; }
      if (code === 'Escape') st.raiseT = 0;
    }

    return { update: update, redraw: redraw, grip: grip, down: down, move: move, up: up, away: away, wheel: wheel, key: key, state: st, flipTo: flipTo, openAt: openAt,
             dbg: { setRest: setRest, RDIR: RDIR, ensure: ensure, pageTex: pageTex, drawPage: drawPage, spreads: function () { return SPREADS; }, cur: function () { return cur; }, links: LINKS, pageAt: pageAt, spreadAt: spreadAt, book: book,
                    render: function (n) { ensure(); var c = document.createElement('canvas'); c.width = TW; c.height = TH; drawPage(c.getContext('2d', { willReadFrequently: true }), n); return c.toDataURL('image/png'); } } };
  })();
