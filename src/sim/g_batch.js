
  /* ==========================================================
     FEWER, BIGGER DRAWS (v18)
     The city is built in tiles, and a tile has a mesh for every material. Drawn one at a time that was five thousand calls to the
     graphics card for each picture, which costs the processor far more than the card. So:
     BATCH takes the meshes out of a finished tile and lays them in large shared buffers, one set for each material. A whole
     buffer is drawn with one call that lists the tiles in view.
     SCATTER does the same for what is repeated (trees, lamps, poles): one list for each shape, filled for every view with just
     those that can be seen from it, in full detail close by and a simpler shape further off.
     ========================================================== */
  function viewPlanes(cam, out) {      /* the six sides of what a camera sees, as 24 numbers */
    viewM.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse); var m = viewM.elements, k = 0;
    for (var i = 0; i < 6; i++) { var c = i >> 1, s = i & 1 ? 1 : -1, a = m[3] + s * m[c], b = m[7] + s * m[4 + c], d = m[11] + s * m[8 + c], e = m[15] + s * m[12 + c], l = 1 / Math.sqrt(a * a + b * b + d * d); out[k++] = a * l; out[k++] = b * l; out[k++] = d * l; out[k++] = e * l; }
    return out;
  }
  var viewM = new THREE.Matrix4();
  function inPlanes(P, x, y, z, r) { for (var k = 0; k < 24; k += 4) if (P[k] * x + P[k + 1] * y + P[k + 2] * z + P[k + 3] < -r) return false; return true; }

  var BATCH = (function () {
    var root = new THREE.Group(), books = new Map(), pages = [], P = new Float32Array(24), v = new THREE.Vector3(), nm = new THREE.Matrix3(), m4 = new THREE.Matrix4(); root.matrixAutoUpdate = false; scene.add(root);
    /* a list of free stretches in a buffer */
    function Free(n) { this.a = [[0, n]]; }
    Free.prototype.take = function (n) { for (var i = 0; i < this.a.length; i++) { var f = this.a[i]; if (f[1] >= n) { var s = f[0]; f[0] += n; f[1] -= n; if (!f[1]) this.a.splice(i, 1); return s; } } return -1; };
    Free.prototype.give = function (s, n) { var a = this.a, i = 0; while (i < a.length && a[i][0] < s) i++; a.splice(i, 0, [s, n]); if (i + 1 < a.length && a[i][0] + a[i][1] === a[i + 1][0]) { a[i][1] += a[i + 1][1]; a.splice(i + 1, 1); } if (i > 0 && a[i - 1][0] + a[i - 1][1] === a[i][0]) { a[i - 1][1] += a[i][1]; a.splice(i, 1); } };
    function list(pg, cam, small) {      /* which tiles this camera sees */
      viewPlanes(cam, P); var E = pg.ents, S = pg.mesh._multiDrawStarts, C_ = pg.mesh._multiDrawCounts, n = 0;
      for (var i = 0; i < E.length; i++) { var e = E[i]; if (e.on && e.lit && e.r > small && inPlanes(P, e.x, e.y, e.z, e.r)) { S[n] = e.i0 * 4; C_[n++] = e.ni; } }
      pg.mesh._multiDrawCount = n;
    }
    function newPage(book, nv, ni) {
      var o = book.like, g = new THREE.BufferGeometry(), cap = Math.max(nv, Math.min(book.grow, 180000)), ci = Math.max(ni, Math.ceil(cap * Math.max(1.5, ni / nv * 1.15))); book.grow *= 2.5;
      for (var k in o.geometry.attributes) { var a = o.geometry.attributes[k]; g.setAttribute(k, new THREE.BufferAttribute(new a.array.constructor(cap * a.itemSize), a.itemSize, a.normalized)); }
      g.setIndex(new THREE.BufferAttribute(new Uint32Array(ci), 1)); g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e9);
      var m = o.isPoints ? new THREE.Points(g, o.material) : o.isLineSegments ? new THREE.LineSegments(g, o.material) : new THREE.Mesh(g, o.material), pg = { mesh: m, V: new Free(cap), I: new Free(ci), ents: [], cap: cap };
      m.castShadow = o.castShadow; m.receiveShadow = o.receiveShadow; m.renderOrder = o.renderOrder; m.layers.mask = o.layers.mask; m.frustumCulled = false; m.matrixAutoUpdate = false; if (o.customDepthMaterial) m.customDepthMaterial = o.customDepthMaterial;
      /* three.js draws anything marked as batched with one multi-draw call. 1 and not true: the shaders need nothing special, for
         everything here already stands where it belongs. 'batching' stops three.js from looking the shader up again each time. */
      m.isBatchedMesh = 1; m._colorsTexture = null; m._multiDrawStarts = new Int32Array(64); m._multiDrawCounts = new Int32Array(64); m._multiDrawCount = 0;
      m.onBeforeRender = function (r, s, cam, geo, mat) { if (s && s.overrideMaterial && o.userData.card) { m._multiDrawCount = 0; return; } list(pg, cam, 0); renderer.properties.get(mat).batching = true; };
      m.onAfterRender = function (r, s, cam, geo, mat) { renderer.properties.get(mat).batching = false; };
      m.onBeforeShadow = function (r, ob, cam, sc, geo, mat) { list(pg, sc, sc.isOrthographicCamera ? (sc.right - sc.left) / 1400 : 0); renderer.properties.get(mat).batching = true; };
      m.onAfterShadow = function (r, ob, cam, sc, geo, mat) { renderer.properties.get(mat).batching = false; };
      root.add(m); book.pages.push(pg); pages.push(pg); return pg;
    }
    function sent(a, s, n) { a.addUpdateRange(s * a.itemSize, n * a.itemSize); a.needsUpdate = true; }
    /* lay one mesh in the buffers; returns its entry */
    function add(o) {
      var g = o.geometry, A = g.attributes, nv = A.position.count, ni = g.index ? g.index.count : nv, k, i, j;
      if (!nv || !ni) return null;
      var key = o.type + '|' + o.material.uuid + '|' + o.castShadow + '|' + o.receiveShadow + '|' + o.layers.mask + '|' + o.renderOrder; for (k in A) key += '|' + k + A[k].itemSize + A[k].array.constructor.name; var names = Object.keys(A).sort().join();
      key += names; var book = books.get(key); if (!book) books.set(key, book = { like: o, pages: [], grow: clamp(nv * 12, 2000, 60000) });
      var pg = null, v0 = -1, i0 = -1; for (i = 0; i < book.pages.length && !pg; i++) { var q = book.pages[i]; v0 = q.V.take(nv); if (v0 < 0) continue; i0 = q.I.take(ni); if (i0 < 0) { q.V.give(v0, nv); continue; } pg = q; }
      if (!pg) { pg = newPage(book, nv, ni); v0 = pg.V.take(nv); i0 = pg.I.take(ni); }
      var G = pg.mesh.geometry;
      for (k in A) { var to = G.attributes[k]; to.array.set(A[k].array.subarray(0, nv * A[k].itemSize), v0 * to.itemSize); sent(to, v0, nv); }
      o.updateMatrix(); m4.copy(o.matrix); for (var up = o.parent; up; up = up.parent) { if (up.isScene) break; up.updateMatrix(); m4.premultiply(up.matrix); }
      var E = m4.elements, flat = E[0] === 1 && E[5] === 1 && E[10] === 1 && E[12] === 0 && E[13] === 0 && E[14] === 0, flip = m4.determinant() < 0;
      if (!flat) { nm.getNormalMatrix(m4); var pa = G.attributes.position, na = G.attributes.normal; for (i = v0; i < v0 + nv; i++) { v.fromBufferAttribute(pa, i).applyMatrix4(m4); pa.setXYZ(i, v.x, v.y, v.z); if (na) { v.fromBufferAttribute(na, i).applyMatrix3(nm).normalize(); na.setXYZ(i, v.x, v.y, v.z); } } }
      var ia = G.index.array, src = g.index ? g.index.array : null; if (src) for (i = 0; i < ni; i++) ia[i0 + i] = src[i] + v0; else for (i = 0; i < ni; i++) ia[i0 + i] = v0 + i;
      if (flip) for (i = i0; i < i0 + ni; i += 3) { j = ia[i + 1]; ia[i + 1] = ia[i + 2]; ia[i + 2] = j; }
      sent(G.index, i0, ni);
      if (!g.boundingSphere) g.computeBoundingSphere(); v.copy(g.boundingSphere.center); if (!flat) v.applyMatrix4(m4);
      var e = { pg: pg, v0: v0, nv: nv, i0: i0, ni: ni, x: v.x, y: v.y, z: v.z, r: g.boundingSphere.radius * (flat ? 1 : m4.getMaxScaleOnAxis()) + 0.01, on: false, lit: true };
      pg.ents.push(e); if (pg.ents.length > pg.mesh._multiDrawStarts.length) { pg.mesh._multiDrawStarts = new Int32Array(pg.ents.length * 2); pg.mesh._multiDrawCounts = new Int32Array(pg.ents.length * 2); }
      return e;
    }
    /* take everything that stands still out of a finished tile */
    function absorb(group) {
      var L = []; group.traverse(function (o) { if ((o.isMesh || o.isLineSegments || o.isPoints) && !o.isInstancedMesh && !Array.isArray(o.material) && o.visible && !o.userData.live) L.push(o); });
      var E = group.userData.batch = group.userData.batch || [];
      L.forEach(function (o) { var e = add(o); if (e) { E.push(e); if (o.userData.got) o.userData.got(e); } o.parent.remove(o); });
    }
    function show(group, on) { var E = group.userData.batch; if (E) for (var i = 0; i < E.length; i++) E[i].on = on; }
    function drop(group) { (group.userData.batch || []).forEach(function (e) { e.pg.V.give(e.v0, e.nv); e.pg.I.give(e.i0, e.ni); e.pg.ents.splice(e.pg.ents.indexOf(e), 1); }); group.userData.batch = null; }
    /* nearest first, so that what is hidden behind is not worked out for nothing; and nothing is asked of an empty page */
    function sort(x, z) { pages.forEach(function (pg) { pg.ents.forEach(function (e) { e.d = Math.hypot(e.x - x, e.z - z) - e.r; }); pg.ents.sort(function (a, b) { return a.d - b.d; }); pg.mesh.visible = pg.ents.some(function (e) { return e.on; }); }); }
    return { absorb: absorb, show: show, drop: drop, sort: sort, pages: pages, root: root };
  })();

  var SCATTER = (function () {
    var PASS = { main: 10, c0: 11, c1: 12, c2: 13, c3: 14, probe: 15, top: 16, head: 17 }, SHAPE = [], KIND = [], sets = {}, groups = new Set(), dirty = true, N = 0, X, Y, Z, R, K, MAT, COL, PLOT = [], P = new Float32Array(24);
    for (var p in PASS) sets[p] = [];
    /* o: pre (drawn first, depth only), shade (depth material for shadows), cast, top (counts as something overhead) */
    function shape(geo, mat, o) { SHAPE.push(Object.assign({ geo: geo, mat: mat, need: 0 }, o || {})); return SHAPE.length - 1; }
    /* near and far: shapes; dist: where one takes over from the other; r, cy: size of the thing and height of its middle, at scale 1 */
    function kind(near, far, dist, r, cy) { KIND.push({ near: near, far: far, dist: dist, r: r, cy: cy }); return KIND.length - 1; }
    function add(group, k, mats, cols) { (group.userData.scat = group.userData.scat || []).push({ k: k, m: mats, c: cols }); }
    function touch() { dirty = true; }
    function gather() {
      dirty = false; var L = []; N = 0; PLOT = []; SHAPE.forEach(function (s) { s.need = 0; });
      groups.forEach(function (g) { if (g.visible) (g.userData.scat || []).forEach(function (q) { L.push(q); N += q.m.length / 16; var n = q.m.length / 16, kd = KIND[q.k]; SHAPE[kd.near].need += n; if (kd.far !== kd.near) SHAPE[kd.far].need += n; }); });
      X = new Float32Array(N); Y = new Float32Array(N); Z = new Float32Array(N); R = new Float32Array(N); K = new Uint8Array(N); MAT = new Float32Array(N * 16); COL = new Float32Array(N * 3).fill(1); var i = 0;
      L.forEach(function (q) { var kd = KIND[q.k], n = q.m.length / 16, i0 = i; MAT.set(q.m, i * 16); if (q.c) COL.set(q.c, i * 3); for (var j = 0; j < n; j++, i++) { var b = i * 16, s = Math.hypot(MAT[b], MAT[b + 2]), sy = MAT[b + 5]; X[i] = MAT[b + 12]; Y[i] = MAT[b + 13] + kd.cy * sy; Z[i] = MAT[b + 14]; R[i] = kd.r * Math.max(s, sy); K[i] = q.k; }
        if (!q.b) { var lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9]; for (j = i0; j < i; j++) { lo[0] = Math.min(lo[0], X[j] - R[j]); hi[0] = Math.max(hi[0], X[j] + R[j]); lo[1] = Math.min(lo[1], Y[j] - R[j]); hi[1] = Math.max(hi[1], Y[j] + R[j]); lo[2] = Math.min(lo[2], Z[j] - R[j]); hi[2] = Math.max(hi[2], Z[j] + R[j]); } q.b = [(lo[0] + hi[0]) / 2, (lo[1] + hi[1]) / 2, (lo[2] + hi[2]) / 2, Math.hypot(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]) / 2]; }
        PLOT.push([i0, i, q.b]); });
    }
    function meshFor(pass, si) {
      var S = sets[pass], q = S[si], sh = SHAPE[si]; if (q && q.cap >= sh.need) return q; if (q) { scene.remove(q.mesh); q.mesh.dispose(); if (q.pre) scene.remove(q.pre); }
      var cap = Math.ceil(sh.need * 1.4) + 8, m = new THREE.InstancedMesh(sh.geo, sh.mat, cap); m.setColorAt(0, tcol.setRGB(1, 1, 1)); m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); m.instanceColor.setUsage(THREE.DynamicDrawUsage); m.frustumCulled = false; m.matrixAutoUpdate = false; m.layers.set(PASS[pass]);
      var sun = pass.length === 2 || pass === 'head'; m.castShadow = sun; m.receiveShadow = !sun; if (sh.shade) m.customDepthMaterial = sh.shade; scene.add(m); q = S[si] = { mesh: m, cap: cap, pre: null, M: m.instanceMatrix.array, C: m.instanceColor.array, n: 0 };
      if (sh.pre && !sun && pass !== 'top') { var f = new THREE.InstancedMesh(sh.geo, sh.pre, 1); f.instanceMatrix = m.instanceMatrix; f.renderOrder = -2; f.frustumCulled = false; f.matrixAutoUpdate = false; f.layers.set(PASS[pass]); scene.add(f); q.pre = f; }
      return q;
    }
    /* fill one view's lists. near: how far the full shapes go (0 = simple ones only); within: nothing further than this from (ex, ez) */
    function fill(pass, cam, ex, ez, near, within) {
      if (dirty) gather(); var S = [], i, q, sun = pass.length === 2 || pass === 'head', top = pass === 'top'; viewPlanes(cam, P); near *= near; within = within ? within * within : 1e12;
      for (i = 0; i < SHAPE.length; i++) { S[i] = null; if (SHAPE[i].need && (!sun || SHAPE[i].cast) && (!top || SHAPE[i].top)) { S[i] = meshFor(pass, i); S[i].n = 0; } else if (sets[pass][i]) { sets[pass][i].mesh.visible = false; if (sets[pass][i].pre) sets[pass][i].pre.visible = false; } }
      for (var g = 0; g < PLOT.length; g++) { var pl = PLOT[g], bb = pl[2]; if (!inPlanes(P, bb[0], bb[1], bb[2], bb[3])) continue; for (i = pl[0]; i < pl[1]; i++) {
        var x = X[i], z = Z[i], dx = x - ex, dz = z - ez, d2 = dx * dx + dz * dz; if (d2 > within || !inPlanes(P, x, Y[i], z, R[i])) continue;
        var kd = KIND[K[i]]; q = S[d2 < near * kd.dist * kd.dist ? kd.near : kd.far]; if (!q) continue;
        var n = q.n++, a = n * 16, b = i * 16, M = q.M; M[a] = MAT[b]; M[a + 2] = MAT[b + 2]; M[a + 5] = MAT[b + 5]; M[a + 8] = MAT[b + 8]; M[a + 10] = MAT[b + 10]; M[a + 12] = MAT[b + 12]; M[a + 13] = MAT[b + 13]; M[a + 14] = MAT[b + 14]; M[a + 15] = 1; if (!sun) { a = n * 3; b = i * 3; q.C[a] = COL[b]; q.C[a + 1] = COL[b + 1]; q.C[a + 2] = COL[b + 2]; }
      } }
      for (i = 0; i < SHAPE.length; i++) if ((q = S[i])) { var m = q.mesh, on = q.n > 0; m.visible = on; m.count = q.n; if (q.pre) { q.pre.visible = on; q.pre.count = q.n; } if (!on) continue; var im = m.instanceMatrix, ic = m.instanceColor; im.clearUpdateRanges(); im.addUpdateRange(0, q.n * 16); im.needsUpdate = true; if (!sun) { ic.clearUpdateRanges(); ic.addUpdateRange(0, q.n * 3); ic.needsUpdate = true; } }
    }
    return { PASS: PASS, shape: shape, kind: kind, add: add, fill: fill, touch: touch, groups: groups, sets: sets, count: function () { return N; } };
  })();
  (function () {      /* which camera draws which lists */
    var L = SCATTER.PASS; camera.layers.enable(L.main); SUNS.forEach(function (l, i) { var c = l.shadow.camera; if (i < 2) { c.layers.set(0); c.layers.enable(1); } c.layers.enable(L['c' + i]); });
    probeCam.children.forEach(function (c) { c.layers.enable(L.probe); }); topCam.layers.enable(L.top); headLight.shadow.camera.layers.enable(1); headLight.shadow.camera.layers.enable(L.head);
  })();
  /* before a picture is drawn: fill every list it will use */
  function scatterSuns() {
    for (var i = 0; i < NCAS; i++) if (SUNS[i].shadow.needsUpdate) { SUNS[i].shadow.updateMatrices(SUNS[i]); SUNS[i].shadow.camera.updateMatrixWorld(); SCATTER.fill('c' + i, SUNS[i].shadow.camera, camera.position.x, camera.position.z, i < 2 ? 0.6 : 0); }
    if (headLight.intensity > 0) { headLight.shadow.updateMatrices(headLight); SCATTER.fill('head', headLight.shadow.camera, car.x, car.z, 0, 60); }
  }
  /* the repeated things themselves: each tree in two forms, the lamps and the power poles */
  var TREEK = [0, 1, 2, 3].map(function (k) {
    var far = SCATTER.shape(TREE_LO[k][0], treeMat, { pre: treeFirst, shade: treeShade, cast: true, top: true }), z = TREESZ[k];
    return TREE_HI[k].map(function (g) { return SCATTER.kind(SCATTER.shape(g, treeMat, { pre: treeFirst, shade: treeShade, cast: true, top: true }), far, k === 3 ? 70 : 140, Math.hypot(z[0], z[1]) * 0.56, z[1] / 2); });
  });
  var LAMPK = SCATTER.kind(SCATTER.shape(lampGeo[0], lampMat), SCATTER.shape(lampGeo[1], lampMat), 55, 4.3, 3.8), POLEK = SCATTER.kind(SCATTER.shape(poleGeo[0], poleMat, { cast: true }), SCATTER.shape(poleGeo[1], poleMat, { cast: true }), 55, 5.3, 5);
  function warmLists() {      /* make every list once, so that their shaders are ready before the first picture */
    scene.updateMatrixWorld(); camera.updateMatrixWorld(); SCATTER.fill('main', camera, car.x, car.z, 1); SCATTER.fill('probe', probeCam.children[0], car.x, car.z, 0); for (var i = 0; i < NCAS; i++) SUNS[i].shadow.needsUpdate = true; scatterSuns();
  }
