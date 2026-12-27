  /* ==========================================================
     THE STRANGE PART (v15)
     Things that are not on the map. None of them can hurt you and none of them is explained:
     - giants, the same clockwork people as in town but two hundred metres tall, wading up and down the Derwent
     - the hush: now and then everybody stops and looks at the car, or at the sky, or points at the mountain
     - telephone boxes that ring as you go by; pull up and there is somebody on the line
     - things left on the verge: a lounge room, a door with a light behind it, a staircase, an egg
     - thylacines at the edge of the headlights
     - another orange Sigma in the traffic, with the same driver
     - three green lights that keep pace with you at night, and gulls that fly in a perfect circle
     ========================================================== */
  var WEIRD = { on: true, hushT: 0, hushIn: 95, hushKind: 0, force: 0, odd: new Map(), phones: [], ring: null, ringT: 0, ringIn: 25, answered: {}, line: -1, dog: [], ufo: { t: -1, wait: 140 }, gull: { x: 0, z: 0, wait: 20 }, dbl: { o: null, wait: 70, t: 0 }, place: -1, placeAt: {} };

  /* ---------- one cloud of glows for everything in this file ---------- */
  var WG_N = 90, wgPos = new Float32Array(WG_N * 3), wgCol = new Float32Array(WG_N * 3), wgSize = new Float32Array(WG_N), wgGeo = new THREE.BufferGeometry(), wgK = 0;
  wgGeo.setAttribute('position', new THREE.BufferAttribute(wgPos, 3)); wgGeo.setAttribute('color', new THREE.BufferAttribute(wgCol, 3)); wgGeo.setAttribute('size', new THREE.BufferAttribute(wgSize, 1));
  var weirdGlow = new THREE.Points(wgGeo, glowMat); weirdGlow.frustumCulled = false; weirdGlow.renderOrder = 9; scene.add(weirdGlow);
  function wglow(x, y, z, r, g, b, s) { if (wgK >= WG_N) return; wgPos[wgK * 3] = x; wgPos[wgK * 3 + 1] = y; wgPos[wgK * 3 + 2] = z; wgCol[wgK * 3] = r; wgCol[wgK * 3 + 1] = g; wgCol[wgK * 3 + 2] = b; wgSize[wgK++] = s; }

  /* ---------- the giants ---------- */
  var RIVER = [[5400, 14000], [5200, 9500], [4000, 6000], [3000, 3000], [2300, 1200], [1900, 0], [1250, -1000], [1300, -1900], [850, -2700], [420, -3600], [0, -4600], [-400, -5600], [-1300, -6600]];
  var RIVL = [0]; for (var rv = 1; rv < RIVER.length; rv++) RIVL.push(RIVL[rv - 1] + Math.hypot(RIVER[rv][0] - RIVER[rv - 1][0], RIVER[rv][1] - RIVER[rv - 1][1]));
  function riverAt(s) { var k = 1; while (k < RIVL.length - 1 && RIVL[k] < s) k++; var f = clamp((s - RIVL[k - 1]) / (RIVL[k] - RIVL[k - 1]), 0, 1); return [lerp(RIVER[k - 1][0], RIVER[k][0], f), lerp(RIVER[k - 1][1], RIVER[k][1], f)]; }
  /* build, size, how far up the river, which way, which bank, what they carry. Two stay below the bridge, the rest above it or far out. */
  var GIANTS = [
    { b: 2, s: 118, at: 13300, dir: 1, off: -330, lo: 9600, hi: 15000, wear: WEAR.hat + WEAR.caseB, shirt: '#5b4a36', pants: '#2b3346', acc: '#f0e2bd', skin: '#e3b08c', pat: 0, hair: 0.2 },
    { b: 1, s: 104, at: 17300, dir: -1, off: 150, lo: 16900, hi: 20600, wear: WEAR.longHair + WEAR.key + WEAR.dress, shirt: '#c4561d', pants: '#7a3f22', acc: '#f0e2bd', skin: '#f1c8a8', pat: 3, hair: 0.7 },
    { b: 0, s: 132, at: 9000, dir: 1, off: 500, lo: 2500, hi: 12000, wear: WEAR.suit + WEAR.brolly, shirt: '#3b3f45', pants: '#3b3f45', acc: '#d8602a', skin: '#c98d66', pat: 0, hair: 0.4 },
    { b: 2, s: 150, at: 5400, dir: -1, off: 900, lo: 300, hi: 8500, wear: WEAR.longHair + WEAR.key, shirt: '#4a3b4a', pants: '#3a3634', acc: '#e0a83a', skin: '#f6d6bd', pat: 0, hair: 0.95 },
    { b: 1, s: 110, at: 11900, dir: 1, off: 420, lo: 8200, hi: 14600, wear: WEAR.afro + WEAR.shades, shirt: '#6b7f3a', pants: '#4a3a28', acc: '#f0e2bd', skin: '#7a4d32', pat: 5, hair: 0.1 }
  ];
  var giantMesh = [0, 1, 2].map(function (b) {
    var n = GIANTS.filter(function (g) { return g.b === b; }).length, g = pedGeometry(b, 1);
    var ib = function (k) { return new THREE.InstancedBufferAttribute(new Float32Array(n * k), k).setUsage(THREE.DynamicDrawUsage); };
    g.setAttribute('iPed', ib(4)); g.setAttribute('iPose', ib(4)); g.setAttribute('iShirt', ib(3)); g.setAttribute('iPants', ib(3)); g.setAttribute('iSkin', ib(3)); g.setAttribute('iExtra', ib(4));
    var m = new THREE.InstancedMesh(g, pedMat, n); m.count = 0; m.frustumCulled = false; scene.add(m); return m;
  });
  GIANTS.forEach(function (G, q) { G.phase = q * 1.7; G.hy = 0; ['shirt', 'pants', 'acc', 'skin'].forEach(function (k) { G[k] = C(G[k]); }); });
  function stepGiants(dt) {
    var used = [0, 0, 0], many = Q.mode === 'off' ? 3 : Math.min(GIANTS.length, 2 + Q.ch);
    for (var q = 0; q < GIANTS.length; q++) {
      var G = GIANTS[q]; if (q >= many || lifeMul <= 0) continue;
      var still = PEDT.freeze > 0.5;
      if (!still) { var dph = dt * Math.PI / 9.5 * (1 + 0.55 * Math.cos(6 * G.phase)); G.phase += dph; G.at += G.dir * STEP_LEN * 0.92 * G.s * dph / Math.PI; }
      if (G.at > G.hi) G.dir = -1; else if (G.at < G.lo) G.dir = 1;
      var p = riverAt(G.at), p2 = riverAt(G.at + 60), tx = p2[0] - p[0], tz = p2[1] - p[1], tl = Math.hypot(tx, tz) || 1; tx /= tl; tz /= tl;
      G.x = p[0] - tz * G.off; G.z = p[1] + tx * G.off;
      var want = Math.atan2(-tz * G.dir, tx * G.dir); if (G.h === undefined) G.h = want;
      var dh = Math.atan2(Math.sin(want - G.h), Math.cos(want - G.h)); G.h += clamp(dh, -0.12 * dt, 0.12 * dt);
      /* when the town looks at you, so do they */
      var a = 0, d = Math.hypot(G.x - car.x, G.z - car.z); if (still || d < 900) { a = Math.atan2(-(car.z - G.z), car.x - G.x) - G.h; a = clamp(Math.atan2(Math.sin(a), Math.cos(a)), -1.7, 1.7); }
      G.hy += clamp(a - G.hy, -0.35 * dt, 0.35 * dt);
      var m = giantMesh[G.b], k = used[G.b]++, A = m.geometry.attributes, br = G.wear & WEAR.brolly;
      qtmp.setFromAxisAngle(yAxis, G.h); mtmp.compose(vtmp.set(G.x, -G.s * 0.16, G.z), qtmp, stmp.set(G.s, G.s, G.s)); stmp.set(1, 1, 1); m.setMatrixAt(k, mtmp);
      A.iPed.setXYZW(k, G.phase, 0.92, G.wear, G.hair); A.iPose.setXYZW(k, G.hy, 0, br ? 0.32 : -9, br ? 1.05 : 0.25);
      A.iShirt.setXYZ(k, G.shirt.r, G.shirt.g, G.shirt.b); A.iPants.setXYZ(k, G.pants.r, G.pants.g, G.pants.b); A.iSkin.setXYZ(k, G.skin.r, G.skin.g, G.skin.b); A.iExtra.setXYZW(k, G.pat, G.acc.r, G.acc.g, G.acc.b);
    }
    giantMesh.forEach(function (m, b) { m.count = used[b]; m.visible = used[b] > 0; m.instanceMatrix.needsUpdate = true; var A = m.geometry.attributes; ['iPed', 'iPose', 'iShirt', 'iPants', 'iSkin', 'iExtra'].forEach(function (n) { A[n].needsUpdate = true; }); });
  }

  /* ---------- telephone boxes, and things left on the verge ---------- */
  var phoneTex = textTex(256, 64, function (g, w, h) { g.fillStyle = '#f2ead2'; g.fillRect(0, 0, w, h); g.fillStyle = '#a02a18'; g.font = '600 38px "Space Grotesk", Arial, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('TELEPHONE', w / 2, h / 2 + 2); });
  var phoneSignMat = litMaterial(std({ map: phoneTex, roughness: 0.5 }), { key: 'phonesign', pre: 'gl_FragColor.rgb += diffuseColor.rgb * 1.1 * uNight;' });
  var paneMat = new THREE.MeshBasicMaterial({ color: 0xffdf9e, transparent: true, opacity: 0.08, depthWrite: false, side: THREE.DoubleSide });
  var screenMat = new THREE.MeshBasicMaterial({ color: 0x6f9fe0 });
  /* a spot beside a road in this tile where something can stand: for a box, just behind a footpath; otherwise out on the grass */
  function oddSpot(ix, iz, salt, box, rad) {
    var x0 = -HALF + ix * 256, z0 = -HALF + iz * 256, col = null;
    for (var q = 0; q < 10; q++) {
      var x = x0 + 20 + 216 * hash(ix, iz, salt + q * 3), z = z0 + 20 + 216 * hash(iz, ix, salt + q * 3 + 1), rp = nearestRoadPoint(x, z, 110, 6);
      if (!rp) continue;
      var F = frameAt(rp, x, z); if (box ? !ESW[F.e] : (ECL[F.e] <= 1)) continue;
      if (Math.hypot(F.jx - VX[EA[F.e]], F.jz - VZ[EA[F.e]]) < VTRIM[EA[F.e]] + 6 || Math.hypot(F.jx - VX[EB[F.e]], F.jz - VZ[EB[F.e]]) < VTRIM[EB[F.e]] + 6) continue;
      var off = F.hw + (box ? 0.62 : 1.6 + rad + 5 * hash(ix, iz, salt + q + 40)), px = F.jx + F.nx * off, pz = F.jz + F.nz * off;
      if (px < x0 + 4 || px > x0 + 252 || pz < z0 + 4 || pz > z0 + 252 || inPad(px, pz, 4)) continue;
      var bad = onDeck(px, pz, 1), y = groundTop(px, pz), lo = y, hi = y, ring8 = [];
      for (var a = 0; a < 8 && !bad; a++) {
        var qx = px + Math.cos(a * 0.7854) * rad, qz = pz + Math.sin(a * 0.7854) * rad, gy;
        if (codeAt(qx, qz) === ROAD || (!box && codeAt(qx, qz) !== LAND)) bad = true; else { gy = groundTop(qx, qz); ring8.push(gy); lo = Math.min(lo, gy); hi = Math.max(hi, gy); }
      }
      if (bad || hi - lo > (box ? 0.35 : 0.22 * rad) || y < 0.8) continue;
      if (!col) col = tileColliders(ix, iz);
      for (var k = 0; k < col.length && !bad; k++) {
        var P = col[k]; if (px < P.x0 - rad || px > P.x1 + rad || pz < P.z0 - rad || pz > P.z1 + rad) continue;
        var inn = false; for (var i = 0, j = P.pts.length - 1; i < P.pts.length; j = i++) { var A = P.pts[i], B = P.pts[j]; if ((A[1] > pz) !== (B[1] > pz) && px < (B[0] - A[0]) * (pz - A[1]) / (B[1] - A[1]) + A[0]) inn = !inn;
          var ex = B[0] - A[0], ez = B[1] - A[1], t = clamp(((px - A[0]) * ex + (pz - A[1]) * ez) / (ex * ex + ez * ez || 1), 0, 1); if (Math.hypot(A[0] + ex * t - px, A[1] + ez * t - pz) < rad) bad = true; }
        if (inn) bad = true;
      }
      if (bad) continue;
      /* its front faces the road */
      return { x: px, z: pz, y: box ? hi : lo + (hi - lo) * 0.3, y0: y, sx: (ring8[0] - ring8[4]) / (2 * rad), sz: (ring8[2] - ring8[6]) / (2 * rad), th: Math.atan2(-F.tz, F.tx), nx: F.nx, nz: F.nz, jx: F.jx, jz: F.jz };
    }
    return null;
  }
  var ODD_KINDS = 11, ODD_R = [2.6, 1.0, 2.4, 3.0, 2.6, 1.6, 1.0, 2.2, 1.4, 1.8, 2.4];
  function oddAt(ix, iz) {
    var k = iz * 240 + ix, o = WEIRD.odd.get(k);
    if (o !== undefined) return o;
    o = [];
    var ph = hash(ix, iz, 801) < 0.3 ? oddSpot(ix, iz, 810, true, 0.6) : null; if (ph) { ph.kind = 'phone'; ph.id = k; o.push(ph); }
    if (hash(ix, iz, 802) < 0.34) { var kd = (hash(ix, iz, 803) * ODD_KINDS) | 0, it = oddSpot(ix, iz, 850, false, ODD_R[kd]); if (it) { it.kind = kd; it.id = k; o.push(it); } }
    o.forEach(function (it2) { if (it2.kind !== 'phone' && it2.kind !== 4) return; var r = it2.kind === 'phone' ? 0.46 : 1.5, cs = tileColliders(ix, iz); var P = makePoly([[it2.x - r, it2.z - r], [it2.x + r, it2.z - r], [it2.x + r, it2.z + r], [it2.x - r, it2.z + r]]); P.top = it2.y + 2.4; cs.push(P); });
    WEIRD.odd.set(k, o); return o;
  }
  var OC = { red: C('#b03a1c'), cream: C('#e9dfc4'), wood: C('#6b4326'), dark: C('#241d18'), orange: C('#d3621c'), must: C('#d99a2b'), brown: C('#4b2f1e'), white: C('#eeeae0'), brass: C('#b8893a'), glow: C('#ffcf7a'), glow2: C('#fff0c0'), steel: C('#8d9296'), green: C('#3d6b4a'), black: C('#141210'), teal: C('#2f6f6d'), pink: C('#d98aa0') };
  function buildOdd(group, ix, iz, info) {
    oddAt(ix, iz).forEach(function (o) {
      var K = new Kit(), Gk = new Kit(), base = new THREE.Matrix4().makeRotationY(o.th + (o.kind === 0 ? 2.0 : 0)).setPosition(o.x, o.y, o.z), c = OC;
      /* furniture leans with the ground it stands on */
      if ([0, 3, 5, 7, 8, 9].indexOf(o.kind) >= 0) base = new THREE.Matrix4().makeRotationFromQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), new THREE.Vector3(-o.sx, 1, -o.sz).normalize())).multiply(new THREE.Matrix4().makeRotationY(o.th + (o.kind === 0 ? 2.0 : 0))).setPosition(o.x, o.y0 + 0.02, o.z);
      /* u along the road, y up, w away from it */
      function M(u, y, w, ry, rx, rz) { var m = new THREE.Matrix4().makeTranslation(u, y, w); if (ry) m.multiply(new THREE.Matrix4().makeRotationY(ry)); if (rx) m.multiply(new THREE.Matrix4().makeRotationX(rx)); if (rz) m.multiply(new THREE.Matrix4().makeRotationZ(rz)); return m.premultiply(base); }
      function cyl(r1, r2, h, n, col, m, kit) { (kit || K).add(new THREE.CylinderGeometry(r1, r2, h, n || 10), col, m); }
      function plane(w, h, mat, m) { var pl = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat); pl.applyMatrix4(m); group.add(pl); return pl; }
      function lamp(u, y, w) { info.lamps.push([0, 0, 0, 0, 0].concat(new THREE.Vector3(u, y, w).applyMatrix4(base).toArray())); }
      function chair(u, w, ry, col) { var m = M(u, 0, w, ry); [[-0.18, -0.18], [0.18, -0.18], [-0.18, 0.18], [0.18, 0.18]].forEach(function (p) { K.box(0.035, 0.44, 0.035, c.wood, m.clone().multiply(new THREE.Matrix4().makeTranslation(p[0], 0.22, p[1]))); });
        K.box(0.42, 0.05, 0.42, col, m.clone().multiply(new THREE.Matrix4().makeTranslation(0, 0.46, 0))); K.box(0.42, 0.44, 0.04, col, m.clone().multiply(new THREE.Matrix4().makeTranslation(0, 0.8, 0.19))); }
      function tv(u, w, ry) { K.box(0.8, 0.56, 0.42, c.wood, M(u, 0.72, w, ry)); [-0.3, 0.3].forEach(function (s) { K.box(0.04, 0.44, 0.3, c.dark, M(u, 0.22, w, ry).multiply(new THREE.Matrix4().makeTranslation(s, 0, 0))); });
        plane(0.52, 0.4, screenMat, M(u, 0.73, w, ry).multiply(new THREE.Matrix4().makeTranslation(-0.09, 0, 0.215))); [-0.25, 0.25].forEach(function (s) { K.box(0.012, 0.5, 0.012, c.steel, M(u, 1.22, w, ry, 0, s)); }); o.tv = [u, 0.73, w]; }
      function floorLamp(u, w) { cyl(0.15, 0.17, 0.03, 12, c.brass, M(u, 0.02, w)); cyl(0.013, 0.013, 1.4, 5, c.brass, M(u, 0.72, w)); cyl(0.13, 0.24, 0.3, 14, c.glow, M(u, 1.5, w), Gk); lamp(u, 1.6, w); }
      if (o.kind === 'phone') {
        K.box(0.96, 0.1, 0.96, c.cream, M(0, 0.05, 0)); [[-1, -1], [1, -1], [-1, 1], [1, 1]].forEach(function (s) { K.box(0.07, 2.2, 0.07, c.red, M(s[0] * 0.42, 1.2, s[1] * 0.42)); });
        K.box(0.98, 0.3, 0.98, c.red, M(0, 2.36, 0)); K.box(0.86, 0.06, 0.86, c.cream, M(0, 2.54, 0)); K.box(0.8, 0.02, 0.8, c.glow2, M(0, 2.2, 0)); Gk.box(0.5, 0.03, 0.5, c.glow2, M(0, 2.17, 0));
        [[0.42, 0, 0.03, 0.8], [-0.42, 0, 0.03, 0.8]].forEach(function (s) { K.box(s[2], 0.5, s[3], c.red, M(s[0], 0.35, s[1])); }); K.box(0.8, 0.5, 0.03, c.red, M(0, 0.35, 0.42));
        K.box(0.4, 0.62, 0.16, c.steel, M(0, 1.35, 0.33)); K.box(0.09, 0.3, 0.1, c.black, M(-0.12, 1.42, 0.2)); cyl(0.085, 0.085, 0.03, 14, c.cream, M(0.07, 1.4, 0.24, 0, Math.PI / 2)); K.box(0.7, 0.04, 0.24, c.wood, M(0, 0.95, 0.3));
        [[0, -0.5, 0, Math.PI], [0, 0.5, 0], [0.5, 0, Math.PI / 2], [-0.5, 0, -Math.PI / 2]].forEach(function (s) { plane(0.8, 0.2, phoneSignMat, M(s[0], 2.36, s[1], s[2] === undefined ? 0 : s[3] || s[2])); });
        plane(0.8, 1.6, paneMat, M(0.42, 1.4, 0, Math.PI / 2)); plane(0.8, 1.6, paneMat, M(-0.42, 1.4, 0, Math.PI / 2)); plane(0.8, 1.6, paneMat, M(0, 1.4, 0.42));
        lamp(0, 2.1, -0.2);
      } else if (o.kind === 0) {        /* a lounge room */
        for (var st = 0; st < 5; st++) K.box(3.6 - st * 0.6, 0.02 + st * 0.004, 2.6 - st * 0.45, [c.brown, c.orange, c.must, c.cream, c.orange][st], M(0, 0.05, 0.2));
        K.box(0.86, 0.36, 0.8, c.orange, M(-0.7, 0.3, 0.9)); K.box(0.86, 0.75, 0.2, c.orange, M(-0.7, 0.72, 1.3, 0, 0.15)); [-1.2, -0.2].forEach(function (u) { K.box(0.18, 0.56, 0.86, c.orange, M(u, 0.36, 0.92)); });
        tv(0.3, -0.75, -0.4 + Math.PI * 0); floorLamp(-1.55, 1.2); K.box(0.5, 0.4, 0.5, c.wood, M(0.45, 0.2, 1.1)); cyl(0.045, 0.035, 0.09, 8, c.white, M(0.4, 0.45, 1.05));
        cyl(0.02, 0.02, 0.5, 5, c.green, M(1.5, 0.6, 1.0)); cyl(0.2, 0.15, 0.34, 9, c.must, M(1.5, 0.17, 1.0)); [0, 1.3, 2.6, 3.9, 5.2].forEach(function (a) { K.box(0.5, 0.02, 0.14, c.green, M(1.5 + Math.cos(a) * 0.22, 0.86, 1.0 - Math.sin(a) * 0.22, a, 0, 0.5)); });
      } else if (o.kind === 1) {        /* a door, ajar, with a light behind it */
        K.box(0.1, 2.16, 0.16, c.cream, M(-0.5, 1.08, 0)); K.box(0.1, 2.16, 0.16, c.cream, M(0.5, 1.08, 0)); K.box(1.1, 0.1, 0.16, c.cream, M(0, 2.15, 0)); K.box(1.0, 0.05, 0.4, c.dark, M(0, 0.03, 0));
        Gk.box(0.9, 2.08, 0.01, c.glow, M(0, 1.07, 0.05)); K.box(0.9, 2.06, 0.045, c.orange, M(-0.45 + 0.45 * Math.cos(1.95), 1.07, -0.45 * Math.sin(1.95), 1.95)); cyl(0.035, 0.035, 0.12, 8, c.brass, M(-0.45 + 0.82 * Math.cos(1.95), 1.02, -0.82 * Math.sin(1.95), 1.95, Math.PI / 2));
        K.box(0.7, 0.02, 0.42, c.brown, M(0, 0.03, -0.6)); lamp(0, 1.3, -1.1);
      } else if (o.kind === 2) {        /* a staircase to nowhere */
        for (var s1 = 0; s1 < 13; s1++) { K.box(0.3, 0.2 * (s1 + 1), 1.1, c.cream, M(-1.9 + s1 * 0.29, 0.1 * (s1 + 1), 0)); K.box(0.31, 0.02, 0.7, c.orange, M(-1.9 + s1 * 0.29, 0.2 * (s1 + 1) + 0.01, 0)); if (s1 % 2 === 0) [-0.5, 0.5].forEach(function (w) { K.box(0.035, 0.85, 0.035, c.wood, M(-1.9 + s1 * 0.29, 0.2 * (s1 + 1) + 0.42, w)); }); }
        [-0.5, 0.5].forEach(function (w) { K.box(4.25, 0.05, 0.06, c.wood, M(-0.16, 2.28, w, 0, 0, Math.atan2(0.2, 0.29))); }); cyl(0.02, 0.02, 0.9, 6, c.brass, M(1.6, 3.05, 0)); Gk.add(new THREE.SphereGeometry(0.17, 12, 9), c.glow2, M(1.6, 3.6, 0)); lamp(1.6, 3.9, 0);
      } else if (o.kind === 3) {        /* seven chairs in a ring round one television */
        for (var s2 = 0; s2 < 7; s2++) { var an = s2 / 7 * Math.PI * 2 + 0.3; chair(Math.cos(an) * 2.3, Math.sin(an) * 2.3, -an + Math.PI / 2, [c.orange, c.must, c.teal][s2 % 3]); } tv(0, 0, Math.PI);
      } else if (o.kind === 4) {        /* the Big Egg */
        cyl(0.7, 1.4, 1.0, 20, c.orange, M(0, 0.5, 0)); cyl(1.75, 0.7, 1.3, 20, c.must, M(0, 1.6, 0)); cyl(1.78, 1.74, 0.2, 20, c.orange, M(0, 2.3, 0));
        var eg = new THREE.SphereGeometry(1.62, 22, 16), ep = eg.attributes.position; for (var e1 = 0; e1 < ep.count; e1++) { var ey = ep.getY(e1); if (ey > 0) ep.setY(e1, ey * 1.42); } K.add(eg, c.white, M(0, 3.05, 0)); lamp(0, 5.9, -2.2);
      } else if (o.kind === 5) {        /* a bath, run and still warm */
        cyl(0.42, 0.3, 0.5, 18, c.white, M(0, 0.45, 0).multiply(new THREE.Matrix4().makeScale(2.0, 1, 1))); cyl(0.39, 0.39, 0.01, 18, c.teal, M(0, 0.705, 0).multiply(new THREE.Matrix4().makeScale(2.0, 1, 1)));
        [[-0.5, -0.2], [0.5, -0.2], [-0.5, 0.2], [0.5, 0.2]].forEach(function (p) { cyl(0.05, 0.03, 0.22, 7, c.brass, M(p[0], 0.11, p[1])); }); cyl(0.02, 0.02, 0.5, 6, c.brass, M(0.86, 0.95, 0)); K.box(0.2, 0.03, 0.03, c.brass, M(0.78, 1.18, 0));
        K.add(new THREE.SphereGeometry(0.07, 9, 7), c.must, M(-0.2, 0.75, 0.05)); K.add(new THREE.SphereGeometry(0.045, 8, 6), c.must, M(-0.25, 0.83, 0.05)); K.box(0.04, 0.012, 0.03, c.orange, M(-0.3, 0.825, 0.05));
        [[-0.9, 0.55], [0.2, 0.7], [1.0, -0.5], [-0.3, -0.7]].forEach(function (p, i) { cyl(0.03, 0.03, 0.14 + 0.05 * i, 7, c.cream, M(p[0], 0.08 + 0.025 * i, p[1])); Gk.add(new THREE.SphereGeometry(0.022, 6, 5).scale(1, 2, 1), c.glow, M(p[0], 0.2 + 0.05 * i, p[1])); }); lamp(0, 0.9, -0.4);
      } else if (o.kind === 6) {        /* a set of traffic lights in the grass, every light lit */
        cyl(0.06, 0.06, 2.6, 8, c.must, M(0, 1.3, 0)); K.box(0.36, 1.0, 0.24, c.black, M(0, 3.0, 0)); [[3.3, '#ff3b1a'], [3.0, '#ffae1a'], [2.7, '#2fe08a']].forEach(function (l) { cyl(0.11, 0.11, 0.02, 14, C(l[1]), M(0, l[0], -0.13, 0, Math.PI / 2), Gk); K.box(0.28, 0.02, 0.16, c.black, M(0, l[0] + 0.135, -0.19)); }); lamp(0, 2.7, -0.5);
      } else if (o.kind === 7) {        /* a very large telephone, off the hook */
        var body = new THREE.CylinderGeometry(1.0, 1.7, 1.2, 4, 1).rotateY(Math.PI / 4), bp = body.attributes.position; for (var b1 = 0; b1 < bp.count; b1++) if (bp.getY(b1) > 0) bp.setZ(b1, bp.getZ(b1) * 0.6 + 0.35); K.add(body, c.orange, M(0, 0.62, 0));
        cyl(0.62, 0.62, 0.07, 26, c.cream, M(0, 0.78, -0.72, 0, -0.95)); for (var h1 = 0; h1 < 10; h1++) { var ha = h1 / 13 * Math.PI * 2 + 0.6; cyl(0.09, 0.09, 0.02, 10, c.brown, M(0, 0.78, -0.72, 0, -0.95).multiply(new THREE.Matrix4().makeTranslation(Math.cos(ha) * 0.44, 0.045, Math.sin(ha) * 0.44))); }
        [-0.45, 0.45].forEach(function (u) { K.box(0.16, 0.3, 0.3, c.orange, M(u, 1.32, 0.4)); }); K.box(2.0, 0.22, 0.24, c.orange, M(1.5, 0.35, -1.2, 0.5)); cyl(0.26, 0.3, 0.26, 14, c.orange, M(0.66, 0.2, -0.74)); cyl(0.26, 0.3, 0.26, 14, c.orange, M(2.36, 0.2, -1.66));
      } else if (o.kind === 8) {        /* a piano with the lid up */
        K.box(1.5, 1.15, 0.5, c.wood, M(0, 0.62, 0.1, Math.PI * 0)); K.box(1.5, 0.08, 0.34, c.wood, M(0, 0.7, -0.3)); K.box(1.34, 0.03, 0.2, c.white, M(0, 0.755, -0.33)); for (var k1 = 0; k1 < 17; k1++) if (k1 % 7 !== 2 && k1 % 7 !== 6) K.box(0.03, 0.03, 0.11, c.black, M(-0.6 + k1 * 0.075, 0.775, -0.28));
        [-0.68, 0.68].forEach(function (u) { K.box(0.07, 0.68, 0.07, c.wood, M(u, 0.34, -0.42)); }); K.box(0.6, 0.05, 0.32, c.must, M(0, 0.5, -0.95)); [-0.26, 0.26].forEach(function (u) { K.box(0.04, 0.48, 0.28, c.wood, M(u, 0.24, -0.95)); });
        cyl(0.02, 0.05, 0.26, 7, c.brass, M(0.55, 1.33, 0.1)); cyl(0.07, 0.13, 0.13, 10, c.glow, M(0.55, 1.5, 0.1), Gk); lamp(0.55, 1.5, -0.3);
      } else if (o.kind === 9) {        /* a table laid for two */
        cyl(0.55, 0.55, 0.04, 20, c.white, M(0, 0.74, 0)); cyl(0.56, 0.6, 0.3, 20, c.white, M(0, 0.58, 0)); cyl(0.05, 0.2, 0.7, 8, c.wood, M(0, 0.35, 0)); chair(-1.0, 0, Math.PI / 2 * -1, c.brown); chair(1.0, 0, Math.PI / 2, c.brown);
        [-0.32, 0.32].forEach(function (u) { cyl(0.12, 0.09, 0.015, 14, c.must, M(u, 0.77, 0)); cyl(0.03, 0.012, 0.09, 8, c.steel, M(u, 0.8, -0.2)); }); cyl(0.015, 0.02, 0.24, 6, c.cream, M(0, 0.88, 0)); Gk.add(new THREE.SphereGeometry(0.024, 6, 5).scale(1, 2, 1), c.glow, M(0, 1.03, 0)); lamp(0, 1.1, -0.3);
      } else {                          /* a clothes line with twelve of the same shirt */
        cyl(0.035, 0.035, 2.1, 7, c.steel, M(0, 1.05, 0)); for (var a1 = 0; a1 < 4; a1++) { var aa = a1 * Math.PI / 2 + 0.4; K.box(2.2, 0.03, 0.03, c.steel, M(Math.cos(aa) * 1.1, 2.1, -Math.sin(aa) * 1.1, aa)); [0.8, 1.45, 2.05].forEach(function (r) { var l2 = r * 1.414; K.box(l2, 0.008, 0.008, c.steel, M(Math.cos(aa + Math.PI / 4) * r * 0.707, 2.1, -Math.sin(aa + Math.PI / 4) * r * 0.707, aa + Math.PI * 0.75)); });
          [1.45, 2.05, 0.8].forEach(function (r) { var bx = Math.cos(aa + Math.PI / 4) * r * 0.707, bz = -Math.sin(aa + Math.PI / 4) * r * 0.707, ry = aa + Math.PI * 0.75; K.box(0.46, 0.62, 0.02, c.orange, M(bx, 1.76, bz, ry)); K.box(0.8, 0.17, 0.02, c.orange, M(bx, 1.98, bz, ry)); }); }
      }
      var km = K.mesh(kitMat); if (km) group.add(km); var gm = Gk.mesh(kitGlow); if (gm) { gm.castShadow = false; group.add(gm); }
      if (o.tv) { var tp = new THREE.Vector3(o.tv[0], o.tv[1], o.tv[2]).applyMatrix4(base); o.tv = [tp.x, tp.y, tp.z]; }
    });
  }
  /* trees keep clear of these */
  function oddClear(x, z, ix, iz) { var l = oddAt(ix, iz); for (var k = 0; k < l.length; k++) if (Math.hypot(l[k].x - x, l[k].z - z) < (l[k].kind === 'phone' ? 2.2 : ODD_R[l[k].kind] + 2.2)) return false; return true; }
  function oddNear(r, f) {
    var a0 = clamp(((car.x - r + HALF) / 256) | 0, 0, 239), a1 = clamp(((car.x + r + HALF) / 256) | 0, 0, 239), b0 = clamp(((car.z - r + HALF) / 256) | 0, 0, 239), b1 = clamp(((car.z + r + HALF) / 256) | 0, 0, 239);
    for (var b = b0; b <= b1; b++) for (var a = a0; a <= a1; a++) { var l = WEIRD.odd.get(b * 240 + a); if (l) l.forEach(function (o) { var d = Math.hypot(o.x - car.x, o.z - car.z); if (d < r) f(o, d); }); }
  }
  /* what the telephone says */
  var LINES = [
    "Hello. You don't know me. I can see your car from here. It's a good colour.",
    'At the third stroke it will be earlier.',
    'Sorry, wrong number. I was trying to ring 1983.',
    'Did you leave the iron on? Go home and check. It does not matter which home.',
    "It's your mother. Not yours. I thought you might like to hear from one.",
    'We have your library book. It is very overdue. The ending has changed.',
    'A kettle, a clock, and somebody humming the song you had on.',
    "Everyone here says hello. They're waiting for you to say it back. Take your time.",
    'The river has asked us to pass on a message. The message is a long way down.',
    'Congratulations. You have been driving. Goodbye.',
    'If you see someone with a key in their back, please wind it. They are one of ours.',
    "The tall ones are harmless. They're only looking for somewhere to sit.",
    "Don't hang up. No, all right. Now.",
    "You dropped something a while back. It was small. You'll manage.",
    'This telephone has been disconnected.',
    'The mountain rang. It wants to know what everyone is pointing at.',
    'There are eleven of you now. You are the one we like.',
    'Somebody is parked in your spot. It is you.',
    "The striped dog isn't extinct. It just isn't speaking to anyone.",
    "Hello, this is the weather. I'm outside.",
    "I'm ringing from the box across the road. No, don't look. You looked.",
    'Your call is important. Not to us. Generally.',
    'Do you remember the smell of the pool in summer? Good. That was all we needed.',
    'Keep left.',
    "A child counts backwards from twenty, slowly, and stops at four.",
    "They've painted the sun on again. You can hardly tell.",
    'Somebody has set a place for you. The candle will last about an hour.',
    'It is nearly time to go in. Five more minutes.'
  ];
  function stepPhones(dt) {
    var W2 = WEIRD; W2.ringIn -= dt;
    if (W2.ring) {
      var o = W2.ring, d = Math.hypot(o.x - car.x, o.z - car.z); W2.ringT += dt;
      var cyc = W2.ringT % 3, ringing = cyc < 0.42 || (cyc > 0.62 && cyc < 1.04);
      Sound.phone(ringing, clamp(1 - d / 75, 0, 1));
      if (ringing) wglow(o.x, o.y + 2.75, o.z, 1.6, 0.9, 0.35, 5);
      if (d < 12 && Math.abs(car.vx) < 1.2 && !LOCK.on) {
        W2.answered[o.id] = simTime; W2.ring = null; Sound.phone(false, 0); Sound.click();
        if (W2.line < 0) W2.line = (Math.random() * LINES.length) | 0; W2.line = (W2.line + 11) % LINES.length;
        say('On the telephone', LINES[W2.line], 11); W2.ringIn = 60 + Math.random() * 60;
      } else if (d > 95) { W2.ring = null; Sound.phone(false, 0); W2.ringIn = 40 + Math.random() * 40; }
    } else if (W2.ringIn < 0 && (Q.mode === 'off' || Q.mode === 'drive') && DECAY < 0.9) {
      var best = null, bd = 80, fx = Math.cos(car.h), fz = -Math.sin(car.h);
      oddNear(80, function (q, dd) { if (q.kind === 'phone' && dd < bd && dd > 18 && (q.x - car.x) * fx + (q.z - car.z) * fz > 0 && !(simTime - W2.answered[q.id] < 900)) { bd = dd; best = q; } });
      if (best) { W2.ring = best; W2.ringT = 0; if (!W2.told) { W2.told = true; say('From the footpath', 'A telephone is ringing. Pull up beside it.', 7); } }
    }
  }

  /* ---------- the hush ---------- */
  function hush(kind) { WEIRD.hushT = 7.2; WEIRD.hushKind = kind; PEDT.kind = kind; Sound.bell(kind); }
  function stepHush(dt) {
    var H = WEIRD, mode = Q.mode === 'off' || Q.mode === 'drive';
    if (H.hushT > 0) {
      H.hushT -= dt; var on = H.hushT > 0.3 && mode; PEDT.freeze = on ? 1 : 0;
      if (H.hushT <= 0) H.hushIn = (150 + Math.random() * 170) * (1 - 0.5 * DECAY);
    } else { PEDT.freeze = 0; if (mode && PEDT.near >= 4) H.hushIn -= dt; if (H.hushIn < 0 && PEDT.near >= 5) hush(1 + ((Math.random() * 3) | 0)); }
    H.amt = (H.amt || 0) + ((PEDT.freeze > 0.5 ? 1 : 0) - (H.amt || 0)) * Math.min(1, dt * 2.2);
    HAZE.leak = 0.1 + 0.55 * H.amt; finalPass.uniforms.uWob.value = H.amt > 0.02 ? 0.5 * H.amt : 0;
    Radio.warp(H.amt); Sound.hush(H.amt);
  }

  /* ---------- the thylacines ---------- */
  var dogMat = litMaterial(std({ vertexColors: true, roughness: 0.95 }), { key: 'dog', vhead: 'varying vec3 vLP;\n', vmain: 'vLP = position;', fhead: 'varying vec3 vLP;\n',
    color: 'if (vLP.y > 0.3 && vLP.x < 0.1 && vLP.x > -0.66) { float w = 0.12 + 0.36 * smoothstep(0.1, -0.35, vLP.x); float st = smoothstep(0.0, 0.12, w * smoothstep(0.44, 0.62, vLP.y + 0.06 * dnoise(vec2(floor(vLP.x * 11.0), 3.0))) - 1.0 + abs(sin(vLP.x * 34.0))); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.05, 0.032, 0.02), st * 0.85); } diffuseColor.rgb *= 0.85 + 0.3 * dnoise(vLP.xy * 60.0);' });
  var eyeMat = new THREE.MeshBasicMaterial({ color: 0x000000 });
  function makeDog() {
    var tan = C('#8a6b43'), pale = C('#a58c66'), dark = C('#3a2a1c'), G = new THREE.Group(), K = new Kit();
    function el(kit, r, sx, sy, sz, x, y, z, col, rz) { var g = new THREE.SphereGeometry(r, 12, 9).scale(sx, sy, sz); if (rz) g.rotateZ(rz); kit.add(g.translate(x, y, z), col); }
    el(K, 0.17, 2.3, 1.0, 0.82, -0.12, 0.55, 0, tan); el(K, 0.185, 1.1, 1.1, 0.85, 0.17, 0.545, 0, tan); el(K, 0.16, 1.15, 1.05, 0.85, -0.42, 0.55, 0, tan); el(K, 0.11, 1.7, 0.95, 0.8, 0.36, 0.63, 0, tan, 0.5);
    var tail = new THREE.CylinderGeometry(0.018, 0.06, 0.62, 8); tail.rotateZ(Math.PI / 2 + 0.28).translate(-0.86, 0.47, 0); K.add(tail, tan);
    var body = K.mesh(dogMat); body.receiveShadow = false; G.add(body);
    var H = new Kit(); el(H, 0.1, 1.25, 0.92, 0.9, 0.05, 0.02, 0, tan); el(H, 0.062, 2.1, 0.8, 0.85, 0.2, -0.012, 0, pale); el(H, 0.024, 1, 0.8, 1, 0.325, 0.0, 0, dark);
    [-1, 1].forEach(function (s) { el(H, 0.045, 0.45, 1.2, 0.9, -0.02, 0.11, s * 0.065, tan); });
    var head = H.mesh(dogMat); head.position.set(0.5, 0.72, 0); G.add(head); head.rotation.order = 'YZX';
    var E = new Kit(); [-1, 1].forEach(function (s) { el(E, 0.016, 1, 1, 0.6, 0.12, 0.045, s * 0.066, C('#ffffff')); }); var eyes = E.mesh(eyeMat); eyes.castShadow = eyes.receiveShadow = false; head.add(eyes);
    var legs = [[0.22, 0.09], [0.22, -0.09], [-0.44, 0.09], [-0.44, -0.09]].map(function (p, i) {
      var L = new Kit(), bk = i > 1; L.add(new THREE.CylinderGeometry(bk ? 0.075 : 0.055, 0.03, 0.3, 8).rotateZ(bk ? -0.18 : 0.08).translate(bk ? -0.02 : 0, -0.14, 0), tan); L.add(new THREE.CylinderGeometry(0.028, 0.024, 0.24, 7).rotateZ(bk ? 0.2 : -0.04).translate(bk ? -0.02 : 0, -0.38, 0), tan); L.add(new THREE.BoxGeometry(0.1, 0.04, 0.055).translate(0.02, -0.49, 0), dark);
      var m = L.mesh(dogMat); m.position.set(p[0], 0.51, p[1]); G.add(m); return m; });
    G.visible = false; G.scale.setScalar(1.25); scene.add(G);
    return { G: G, head: head, legs: legs, on: false, x: 0, z: 0, y: 0, h: 0, walk: 0, ph: 0, wait: 8 + Math.random() * 20, hy: 0 };
  }
  function roadAhead(d0, d1) {
    var fx = Math.cos(car.h), fz = -Math.sin(car.h), d = lerp(d0, d1, Math.random()), rp = nearestRoadPoint(car.x + fx * d, car.z + fz * d, 45, 7);
    return rp && frameAt(rp, car.x + fx * d - fz * (Math.random() - 0.5) * 60, car.z + fz * d + fx * (Math.random() - 0.5) * 60);
  }
  function blockedAt(x, z, r) { var l = tileColliders(clamp(((x + HALF) / 256) | 0, 0, 239), clamp(((z + HALF) / 256) | 0, 0, 239)); for (var k = 0; k < l.length; k++) { var P = l[k]; if (x > P.x0 - r && x < P.x1 + r && z > P.z0 - r && z < P.z1 + r) return true; } return false; }
  function stepDogs(dt) {
    var night = LIT.uNight.value, fx = Math.cos(car.h), fz = -Math.sin(car.h), lit = 0;
    WEIRD.dog.forEach(function (D) {
      if (!D.on) {
        D.wait -= dt; if (D.wait > 0) return; D.wait = 5;
        if (Math.random() > (night > 0.25 ? 0.75 : 0.06 + 0.5 * DECAY) * (1 - 0.6 * coverAt(car.x, car.z) * (night > 0.25 ? 0 : 1)) || Math.abs(car.vx) < 3 || lifeMul <= 0) return;
        var F = roadAhead(85, 150); if (!F) return;
        var off = F.hw + 1.2 + Math.random() * 3.5, x = F.jx + F.nx * off, z = F.jz + F.nz * off;
        if (codeAt(x, z) === ROAD || onDeck(x, z, 1) || blockedAt(x, z, 1.2) || Math.hypot(x - car.x, z - car.z) < 60) return;
        D.on = true; D.x = x; D.z = z; D.y = groundTop(x, z); D.h = Math.random() < 0.5 ? Math.atan2(-F.tz, F.tx) : Math.atan2(F.nz, -F.nx) + (Math.random() - 0.5); D.walk = 0; D.nx = F.nx; D.nz = F.nz; D.G.visible = true;
      }
      var dx = car.x - D.x, dz = car.z - D.z, d = Math.hypot(dx, dz);
      if (d > 190) { D.on = false; D.G.visible = false; D.wait = 25 + Math.random() * 60; return; }
      /* it watches until you are close, then leaves without hurrying */
      if (d < 13 && !D.walk) D.walk = 1;
      var want = 0, a = Math.atan2(-dz, dx) - D.h; a = Math.atan2(Math.sin(a), Math.cos(a));
      if (D.walk) {
        var th = Math.atan2(-D.nz, D.nx), dt2 = Math.atan2(Math.sin(th - D.h), Math.cos(th - D.h)); D.h += clamp(dt2, -1.6 * dt, 1.6 * dt);
        var v = 1.5, nx = D.x + Math.cos(D.h) * v * dt, nz = D.z - Math.sin(D.h) * v * dt; if (!blockedAt(nx, nz, 0.5)) { D.x = nx; D.z = nz; D.ph += v * dt * 5.2; } else D.walk = 2; D.y += (groundTop(D.x, D.z) - D.y) * Math.min(1, dt * 8);
        if (d > 45) { D.on = false; D.G.visible = false; D.wait = 30 + Math.random() * 60; return; }
      } else want = clamp(a, -1.7, 1.7);
      D.hy += clamp(want - D.hy, -2.6 * dt, 2.6 * dt);
      D.G.position.set(D.x, D.y, D.z); D.G.rotation.y = D.h; D.head.rotation.set(0, D.hy, 0);
      D.legs.forEach(function (l, i) { l.rotation.z = D.walk === 1 ? 0.42 * Math.sin(D.ph + [0, Math.PI, Math.PI * 0.75, Math.PI * 1.75][i]) : 0; });
      var beam = (-dx * fx - dz * fz) / (d || 1); if (night > 0.1 && beam > 0.86 && d < 95 && Math.abs(a - D.hy) < 0.7) {
        lit = 1; var hx = Math.cos(D.h + D.hy), hz = -Math.sin(D.h + D.hy), ox = D.x + Math.cos(D.h) * 0.62 + hx * 0.15, oz = D.z - Math.sin(D.h) * 0.62 + hz * 0.15;
        [-1, 1].forEach(function (s) { wglow(ox - hz * 0.08 * s, D.y + 0.956, oz + hx * 0.08 * s, 0.55, 0.95, 0.35, 0.5); });
      }
    });
    eyeMat.color.setRGB(0.5, 0.95, 0.35).multiplyScalar(lit * night * 2);
  }

  /* ---------- the other Sigma ---------- */
  var dblG = null;
  function stepDouble(dt) {
    var D = WEIRD.dbl; D.wait -= dt;
    if (!D.o) {
      if (D.wait > 0 || (Q.mode !== 'off' && Q.mode !== 'drive')) return;
      var fx = Math.cos(car.h), fz = -Math.sin(car.h), best = null, bd = 260;
      others.forEach(function (o) { if (o.i < 0 || o.v < 3 || TYPES[o.type].L > 5.2) return; var dx = o.x - car.x, dz = o.z - car.z, d = Math.hypot(dx, dz); if (d > 110 && d < bd && (dx * fx + dz * fz) / d > 0.8 && Math.cos(o.h - car.h) < -0.5) { bd = d; best = o; } });
      D.wait = 2; if (!best) return;
      if (!dblG) { dblG = carG.clone(); scene.add(dblG); }
      D.o = best; best.dbl = true; dblG.visible = true; D.t = 0;
    }
    var o = D.o; D.t += dt;
    var dd = Math.hypot(o.x - car.x, o.z - car.z);
    if (o.i < 0 || dd > 330 || (D.t > 12 && dd > 160)) { o.dbl = false; D.o = null; dblG.visible = false; D.wait = 170 + Math.random() * 200; return; }
    var c2 = Math.cos(o.h), s2 = Math.sin(o.h); dblG.position.set(o.x, o.y, o.z); dblG.rotation.set(0, o.h, o.pitch || 0);
  }

  /* ---------- three green lights, and the gulls ---------- */
  function stepSky2(dt) {
    var U = WEIRD.ufo, night = LIT.uNight.value;
    if (U.t < 0) { U.wait -= dt; if (U.wait < 0 && night > 0.7 && Math.abs(car.vx) > 6 && W.ff > 3000) { U.t = 0; U.side = Math.random() < 0.5 ? 1 : -1; U.len = 24 + Math.random() * 18; U.x = car.x; U.z = car.z; U.h = car.h; } else if (U.wait < 0) U.wait = 4; }
    else {
      U.t += dt; var fade = clamp(U.t / 4, 0, 1), out = Math.max(0, U.t - U.len), fx2 = Math.cos(car.h), fz2 = -Math.sin(car.h);
      var gx = car.x + fx2 * 250 - fz2 * 90 * U.side, gz = car.z + fz2 * 250 + fx2 * 90 * U.side, k2 = Math.min(1, dt * 0.8); if (U.t < dt * 1.5) { U.x = gx; U.z = gz; } if (!out) { U.x += (gx - U.x) * k2 + car.v * fx2 * dt * (1 - k2); U.z += (gz - U.z) * k2 + car.v * fz2 * dt * (1 - k2); }
      U.y = Math.max(car.y, groundTop(U.x, U.z)) + 50 + 3 * Math.sin(U.t * 0.7) + out * out * out * 260;
      for (var i = 0; i < 3; i++) { var an = i / 3 * Math.PI * 2 + U.t * 0.9; wglow(U.x + Math.cos(an) * 7, U.y + 0.6 * Math.sin(U.t * 2 + i), U.z + Math.sin(an) * 7, 0.25 * fade, 1.5 * fade, 0.7 * fade, 30); }
      if (out > 1.6) { U.t = -1; U.wait = 200 + Math.random() * 240; }
    }
    /* gulls: a perfect circle, evenly spaced, all beating their wings together */
    var L = WEIRD.gull; L.wait -= dt;
    if (L.wait < 0 && Math.hypot(L.x - car.x, L.z - car.z) > 420) { L.wait = 6; if (night < 0.5 && Math.abs(car.vx) > 2) { L.x = car.x + Math.cos(car.h) * 170; L.z = car.z - Math.sin(car.h) * 170; L.y = Math.max(car.y, groundTop(L.x, L.z)) + 38; } }
    gullMesh.visible = L.y !== undefined && night < 0.95 && lifeMul > 0.35; if (gullMesh.visible) { gullMat.uniforms.uC.value.set(L.x, L.y, L.z); gullMat.uniforms.uDay.value = 0.25 + 0.75 * (1 - night); gullMat.uniforms.uStop.value += dt * (PEDT.freeze > 0.5 ? 0 : 1); }
  }
  var gullMat = new THREE.ShaderMaterial({ side: THREE.DoubleSide, uniforms: { uC: { value: new THREE.Vector3() }, uDay: { value: 1 }, uStop: { value: 0 } },
    vertexShader: 'attribute float k; attribute float w; uniform vec3 uC; uniform float uStop; varying float vW; void main(){ vW = w; float a = k / 36.0 * 6.28318 + uStop * 0.32, fl = sin(uStop * 6.5); vec3 p = position; p.y += w * w * 0.55 * fl + 0.08 * w; p.z *= 1.0 - 0.12 * w * abs(fl); float roll = -0.35; p.yz = mat2(cos(roll), -sin(roll), sin(roll), cos(roll)) * p.yz; vec3 q = vec3(-sin(a) * p.x + cos(a) * p.z, p.y, cos(a) * p.x + sin(a) * p.z); gl_Position = projectionMatrix * viewMatrix * vec4(uC + vec3(cos(a) * 15.0, 0.0, sin(a) * 15.0) + q, 1.0); }',
    fragmentShader: 'uniform float uDay; varying float vW; void main(){ gl_FragColor = vec4(mix(vec3(0.93, 0.9, 0.84), vec3(0.32, 0.32, 0.34), smoothstep(0.35, 1.0, vW)) * uDay, 1.0); }' });
  var gullMesh = (function () {
    var P = [], KK = [], WW = [];
    for (var i = 0; i < 36; i++) { var T = [[0.34, 0, 0, 0], [-0.3, 0, 0.07, 0], [-0.3, 0, -0.07, 0]]; [1, -1].forEach(function (s) { T.push([0.12, 0.02, 0.03 * s, 0], [-0.12, 0.02, 0.03 * s, 0], [0.04, 0.02, 0.42 * s, 0.5], [0.04, 0.02, 0.42 * s, 0.5], [-0.12, 0.02, 0.03 * s, 0], [-0.14, 0.02, 0.8 * s, 1]); });
      T.forEach(function (v) { P.push(v[0] * 1.7, v[1] * 1.7, v[2] * 1.7); WW.push(v[3]); KK.push(i); }); }
    var g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('k', new THREE.Float32BufferAttribute(KK, 1)); g.setAttribute('w', new THREE.Float32BufferAttribute(WW, 1));
    var m = new THREE.Mesh(g, gullMat); m.frustumCulled = false; m.visible = false; scene.add(m); return m;
  })();

  /* ---------- the name of the place, as you come into it ---------- */
  var SUBURBS = [['Hobart', -42.8826, 147.3290, 'population: here and there'], ['Battery Point', -42.8905, 147.3335, 'no batteries. one point.'], ['Salamanca', -42.8868, 147.3315, 'the sandstone is still warm'], ['Tasman Bridge', -42.8652, 147.3435, 'open again since last October'],
    ['The Pinnacle', -42.8958, 147.2372, '1,271 metres above the tea'], ['The Springs', -42.9135, 147.2465, 'the hotel burned down. the view stayed.'], ['Sandy Bay', -42.9015, 147.3330, 'one window at the casino is always awake'], ['North Hobart', -42.8700, 147.3170, 'both bakeries are shut'],
    ['Glenorchy', -42.8330, 147.2760, 'you can hear the zinc works thinking'], ['Kingston', -42.9760, 147.3050, 'the tide comes in on Tuesdays'], ['Bellerive', -42.8740, 147.3700, 'play is suspended'], ['The Airport', -42.8376, 147.5010, 'arrivals: you'], ['Richmond', -42.7355, 147.4385, 'the oldest bridge is still thinking about it'],
    ['Bridgewater', -42.7385, 147.2330, 'the causeway goes most of the way'], ['Sorell', -42.7820, 147.5640, 'you have come a long way for this'], ['New Town', -42.8560, 147.3040, 'older than the old one'], ['Moonah', -42.8470, 147.2960, 'open Thursdays'], ['Taroona', -42.9450, 147.3520, 'the shot tower is waiting for something to drop'],
    ['Rosny', -42.8660, 147.3610, 'Tom is home'], ['Lindisfarne', -42.8480, 147.3590, 'the yachts have stopped arguing'], ['South Hobart', -42.8960, 147.3070, 'mind the rivulet'], ['Mount Nelson', -42.9180, 147.3180, 'the signal station has nothing to report'], ['Lenah Valley', -42.8690, 147.2790, 'end of the tram line. no tram.'], ['Howrah', -42.8840, 147.4050, 'the good side of the hill'],
    ['Claremont', -42.7880, 147.2510, 'smells of chocolate until about four'], ['Fern Tree', -42.9220, 147.2620, 'ferns: yes. tree: yes.'], ['Blackmans Bay', -43.0070, 147.3230, 'the blowhole is resting'], ['Lauderdale', -42.9120, 147.4920, 'the canal was never finished'], ['West Hobart', -42.8790, 147.3120, 'every street is a hill'], ['Geilston Bay', -42.8330, 147.3480, 'nobody has asked about you'], ['Dynnyrne', -42.9030, 147.3180, 'spelled correctly']];
  var placeEl = document.createElement('div'); placeEl.className = 'placecard'; placeEl.innerHTML = '<b></b><i></i>'; document.body.appendChild(placeEl);
  var placeT = 0, placeCk = 0;
  function stepPlace(dt) {
    if (placeT > 0) { placeT -= dt; if (placeT <= 0) placeEl.classList.remove('on'); }
    placeCk -= dt; if (placeCk > 0) return; placeCk = 0.7;
    if (LOCK.on || (Q.mode !== 'off' && Q.mode !== 'drive')) { placeEl.classList.remove('on'); return; }
    var bi = -1, bd = 780; SUBURBS.forEach(function (s, i) { var p = s.p || (s.p = llToXZ(s[1], s[2])), d = Math.hypot(p[0] - car.x, p[1] - car.z); if (d < bd) { bd = d; bi = i; } });
    if (bi < 0 || bi === WEIRD.place) return; WEIRD.place = bi;
    if (simTime - (WEIRD.placeAt[bi] === undefined ? -1e9 : WEIRD.placeAt[bi]) < 420) return; WEIRD.placeAt[bi] = simTime;
    placeEl.firstChild.textContent = SUBURBS[bi][0]; placeEl.lastChild.textContent = SUBURBS[bi][3]; placeEl.classList.add('on'); placeT = 6;
  }

  function stepWeird(dt) {
    wgK = 0;
    if (!WEIRD.dog.length) WEIRD.dog.push(makeDog(), makeDog());
    stepHush(dt); stepGiants(dt); stepPhones(dt); stepDogs(dt); stepDouble(dt); stepSky2(dt); stepPlace(dt);
    /* the same programme on every set */
    var ta = Math.floor(simTime * 1.3), tb = Math.floor(simTime * 9), tl = 0.3 + 0.55 * hash(ta, 3, 1) + 0.15 * hash(tb, 5, 1);
    screenMat.color.setRGB(0.25 + 0.35 * tl, 0.4 + 0.35 * tl, 0.75 + 0.15 * tl).multiplyScalar(0.4 + 1.3 * tl);
    oddNear(260, function (o) { if (o.tv) wglow(o.tv[0], o.tv[1], o.tv[2], 0.25 * tl, 0.4 * tl, 0.8 * tl, 9); });
    for (var k = wgK; k < WG_N; k++) wgSize[k] = 0;
    wgGeo.attributes.position.needsUpdate = wgGeo.attributes.color.needsUpdate = wgGeo.attributes.size.needsUpdate = true;
  }
