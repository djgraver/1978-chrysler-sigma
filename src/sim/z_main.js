
  /* ==========================================================
     TILE PLANNING AROUND THE CAR
     4 km tiles everywhere, 1 km within 2.6 km (main roads, larger buildings, sparse trees),
     256 m within 900 m (every street, kerbs, footpaths, all buildings, trees, lamps and signals),
     4 m terrain detail right under the car.
     ========================================================== */
  var chunks = new Map(), queue = [], lastPlan = { x: 1e9, z: 1e9 }, frameNo = 0, pending = false;
  function rectDist(x, z, x0, z0, s) { var dx = Math.max(x0 - x, 0, x - x0 - s), dz = Math.max(z0 - z, 0, z - z0 - s); return Math.hypot(dx, dz); }
  function want(L, ix, iz, hi, d, shown) {
    var key = L + '_' + ix + '_' + iz + (hi ? 'h' : ''), c = chunks.get(key);
    if (!c) { c = { key: key, L: L, ix: ix, iz: iz, hi: hi, group: null, d: d, used: 0 }; chunks.set(key, c); }
    c.d = d; c.used = frameNo;
    if (c.group) { shown.add(c); return true; }
    if (!c.queued) { c.queued = true; queue.push(c); }
    return false;
  }
  function disposeChunk(c) {
    if (c.group) {
      world.remove(c.group);
      (c.group.userData.sigs || []).forEach(function (s) { s.heads = null; activeSigs.delete(s); });
      BATCH.drop(c.group); SCATTER.groups.delete(c.group); SCATTER.touch();
      c.group.traverse(function (o) { if (o.geometry && !o.geometry.userData.shared) o.geometry.dispose(); });
    }
    chunks.delete(c.key);
  }
  var NEAR_L2 = 900;
  function plan(x, z) {
    var shown = new Set(), R = SIZE[0], i, j, a, b;
    frameNo++;
    for (var rz = 0; rz < 15; rz++) for (var rx = 0; rx < 15; rx++) {
      var x0 = -HALF + rx * R, z0 = -HALF + rz * R, d0 = rectDist(x, z, x0, z0, R);
      if (d0 >= 2600) { want(0, rx, rz, false, d0, shown); continue; }
      var rootNeeded = false;
      for (j = 0; j < 4; j++) for (i = 0; i < 4; i++) {
        var ix = rx * 4 + i, iz = rz * 4 + j, x1 = -HALF + ix * 1024, z1 = -HALF + iz * 1024, d1 = rectDist(x, z, x1, z1, 1024);
        if (d1 >= NEAR_L2) { if (!want(1, ix, iz, false, d1, shown)) rootNeeded = true; continue; }
        var midNeeded = false;
        for (b = 0; b < 4; b++) for (a = 0; a < 4; a++) {
          var jx = ix * 4 + a, jz = iz * 4 + b, d2 = rectDist(x, z, -HALF + jx * 256, -HALF + jz * 256, 256), hi = d2 < 120;
          if (!want(2, jx, jz, hi, d2, shown)) {
            var alt = chunks.get('2_' + jx + '_' + jz + (hi ? '' : 'h'));
            if (alt && alt.group) { alt.used = frameNo; shown.add(alt); } else midNeeded = true;
          }
        }
        if (midNeeded) { var mid = chunks.get('1_' + ix + '_' + iz); if (mid && mid.group) { mid.used = frameNo; shown.add(mid); } else rootNeeded = true; }
      }
      if (rootNeeded) { var root = chunks.get('0_' + rx + '_' + rz); if (root && root.group) { root.used = frameNo; shown.add(root); } }
    }
    var evict = [];
    chunks.forEach(function (c) {
      if (c.group && c.group.visible !== shown.has(c)) { c.group.visible = !c.group.visible; BATCH.show(c.group, c.group.visible); SCATTER.touch(); }
      if (c.L > 0 && frameNo - c.used > 10 && chunks.size > 300) evict.push(c);
    });
    evict.forEach(disposeChunk); BATCH.sort(x, z);
    activeSigs.clear();
    chunks.forEach(function (c) { if (c.group && c.group.visible && c.L === 2) (c.group.userData.sigs || []).forEach(function (s) { activeSigs.add(s); }); });
    queue = queue.filter(function (c) { return chunks.get(c.key) === c && frameNo - c.used < 3; });
    chunks.forEach(function (c) { if (!c.group && !(job && job.c === c) && queue.indexOf(c) < 0) c.queued = false; });
    queue.sort(function (p, q) { return (q.d + (q.L === 2 ? 0 : 150)) - (p.d + (p.L === 2 ? 0 : 150)); });
    lastPlan.x = x; lastPlan.z = z;
  }
  var job = null;      /* the tile being built, a step at a time */
  function buildSome(ms) {
    var t0 = performance.now(), n = 0;
    while ((job || queue.length) && (n === 0 || performance.now() - t0 < ms)) {
      if (!job) {
        var c = queue.pop(); c.queued = false;
        if (c.group || chunks.get(c.key) !== c) continue;
        job = { c: c, run: buildChunk(c.L, c.ix, c.iz, c.hi) };
      }
      if (chunks.get(job.c.key) !== job.c) { job = null; continue; }      /* driven out of range meanwhile */
      var step = job.run.next(); n++;
      if (step.done) { job.c.group = step.value; job.c.group.visible = false; BATCH.absorb(job.c.group); SCATTER.groups.add(job.c.group); world.add(job.c.group); job = null; }
    }
    return n;
  }
  /* the nearest 24 street lamps light the road, footpaths, walls and trees around the car */
  var lampScratch = [];
  function updateLampUniform() {
    lampScratch.length = 0;
    chunks.forEach(function (c) {
      if (!c.group || c.L !== 2 || c.d > 260) return;
      var ls = c.group.userData.lamps || [];
      for (var i = 0; i < ls.length; i++) { var l = ls[i], dx = l[5] - camera.position.x, dz = l[7] - camera.position.z, d = dx * dx + dz * dz; if ((dx * camDir.x + dz * camDir.z) < -25) d += 4000; if (d < 200 * 200) lampScratch.push([d, l]); }
      ls = c.group.userData.spill || [];      /* and the strip lights under the shop awnings; they reach less far, so they count as further off */
      for (i = 0; i < ls.length; i++) { l = ls[i]; dx = l[0] - camera.position.x; dz = l[2] - camera.position.z; d = (dx * dx + dz * dz) * 1.6 + 60; if (dx * camDir.x + dz * camDir.z < -12) d += 2500; if (d < 9000) lampScratch.push([d, l]); }
    });
    lampScratch.sort(function (a, b) { return a[0] - b[0]; });
    var n = LIT.uNight.value > 0.02 ? Math.min(GFX.q.lamps, lampScratch.length) : 0, P = GU.uLampP.value, K = GU.uLampC.value, far = n < lampScratch.length && n ? Math.sqrt(lampScratch[n][0]) : 200;
    for (var i = 0; i < n; i++) {
      var l = lampScratch[i][1], f = 1 - sstep(far * 0.7, far, Math.sqrt(lampScratch[i][0]));
      if (l.length === 4) { P.set([l[0], l[1], l[2], 13 * LIT.uNight.value * f], i * 4); K.set(l[3] < 0.6 ? [1.0, 0.70, 0.40, 0] : [0.72, 0.95, 0.74, 0], i * 4); continue; }
      P.set([l[5], l[6] - 0.12, l[7], 190 * LIT.uNight.value * f], i * 4); K.set([1.0, 0.57, 0.22, 0], i * 4);
    }
    GU.uLampN.value[0] = n;
  }

  /* ==========================================================
     CAMERA AND INPUT
     ========================================================== */
  var camPos = new THREE.Vector3(), look = new THREE.Vector3();
  function stepCamera(dt) {
    if (DBG.cam) { var D = DBG.cam; camera.position.set(D[0], D[1], D[2]); camera.up.set(0, 1, 0); camera.lookAt(D[3], D[4], D[5]); return; }
    if (camMode === 2) { roadsideCam(dt); return; }
    if (camMode === 1) {
      carG.updateMatrixWorld();
      camPos.set(0.02, 1.2 + sigma.cab, 0.36).applyMatrix4(carG.matrixWorld);
      look.set(6, 0.92 + sigma.cab - orbit.pitch * 4, 0.36 - orbit.yaw * 6).applyMatrix4(carG.matrixWorld);
      camera.position.copy(camPos); camera.up.set(0, 1, 0); camera.lookAt(look);
      return;
    }
    var dy = car.h - camYaw; dy = Math.atan2(Math.sin(dy), Math.cos(dy));
    camYaw += dy * Math.min(1, dt * (2.2 + Math.abs(car.v) * 0.12));
    orbit.idle += dt;
    if (!orbit.drag && orbit.idle > 2.5 && Math.abs(car.v) > 1.5) { var f = Math.exp(-dt * 2.2); orbit.yaw *= f; orbit.pitch *= f; }
    var yaw = camYaw + orbit.yaw, p = clamp(0.22 + orbit.pitch, 0.03, 1.35), d = camDist + Math.abs(car.v) * 0.05;
    camPos.set(car.x - Math.cos(yaw) * d * Math.cos(p), car.y + 1.25 + d * Math.sin(p), car.z + Math.sin(yaw) * d * Math.cos(p));
    var floor = terrainH(camPos.x, camPos.z, 4) + 0.55;
    if (camPos.y < floor) camPos.y = floor;
    look.set(car.x, car.y + 1.15, car.z);
    /* v9: keep the camera out of buildings. Cast from the car to the camera across the building footprints;
       if a wall taller than the line of sight is in the way, pull the camera in to just short of it.
       It comes in at once and eases back out. */
    var hitT = camBlock(look, camPos);
    camPull = hitT < camPull ? hitT : camPull + (hitT - camPull) * Math.min(1, dt * 1.5);
    if (camPull < 0.999) camPos.lerpVectors(look, camPos, camPull);
    camera.position.copy(camPos);
    camera.lookAt(look);
  }
  var camPull = 1;
  function camBlock(a, b) {
    var dx = b.x - a.x, dz = b.z - a.z, dy = b.y - a.y, L = Math.hypot(dx, dz), best = 1;
    if (L < 0.5) return 1;
    var x0 = Math.min(a.x, b.x) - 1, x1 = Math.max(a.x, b.x) + 1, z0 = Math.min(a.z, b.z) - 1, z1 = Math.max(a.z, b.z) + 1;
    var tx0 = clamp(((x0 + HALF) / 256) | 0, 0, 239), tx1 = clamp(((x1 + HALF) / 256) | 0, 0, 239), tz0 = clamp(((z0 + HALF) / 256) | 0, 0, 239), tz1 = clamp(((z1 + HALF) / 256) | 0, 0, 239);
    var pad = 0.6 / L;   /* stay this far in front of the wall, so the near plane does not cut into it */
    for (var tz = tz0; tz <= tz1; tz++) for (var tx = tx0; tx <= tx1; tx++) {
      var list = tileColliders(tx, tz);
      for (var k = 0; k < list.length; k++) {
        var P = list[k];
        if (P.x1 < x0 || P.x0 > x1 || P.z1 < z0 || P.z0 > z1) continue;
        var pts = P.pts, top = P.top === undefined ? a.y + 3 : P.top;
        for (var i = 0, j = pts.length - 1; i < pts.length; j = i++) {
          var ex = pts[i][0] - pts[j][0], ez = pts[i][1] - pts[j][1], den = dx * ez - dz * ex;
          if (Math.abs(den) < 1e-9) continue;
          var qx = pts[j][0] - a.x, qz = pts[j][1] - a.z, t = (qx * ez - qz * ex) / den, u = (qx * dz - qz * dx) / den;
          if (t <= 0.02 || t >= best + 3.2 / L || u < 0 || u > 1) continue;
          if (a.y + dy * t > top) continue;   /* the line of sight clears the roof */
          var pd = P.awn ? 3.2 / L : pad;      /* shops may have an awning out over the footpath */
          best = Math.max(0.05, Math.min(best, t - pd));
        }
      }
    }
    return best;
  }
  /* v15: the roadside camera. Somebody with a long lens is always waiting a little further up the road. */
  var film2 = { on: false, x: 0, y: 0, z: 0, t: 0, len: 0, tight: 1, block: 0, last: 1e9, sx: 0, sz: 0 };
  function pickShot() {
    var fx = Math.cos(car.h), fz = -Math.sin(car.h), v = Math.abs(car.vx), slow = v < 2, best = null;
    for (var q = 0; q < 14 && !best; q++) {
      var a = Math.random() * Math.PI * 2, d = slow ? 7 + Math.random() * 16 : 16 + v * (1.4 + Math.random() * 2.2) + q * 2, x = car.x + (slow ? Math.cos(a) * d : fx * d), z = car.z + (slow ? Math.sin(a) * d : fz * d);
      var rp = nearestRoadPoint(x, z, 40, 9); if (!rp) continue;
      var sd = Math.random() < 0.5 ? 1 : -1, F = frameAt(rp, x - fz * 9 * sd, z + fx * 9 * sd), off = F.hw + 0.3 + Math.random() * 2.2;
      var px = F.jx + F.nx * off, pz = F.jz + F.nz * off, gy = groundTop(px, pz); if (onDeck(F.jx, F.jz, 1)) gy = Math.max(gy, F.h);
      var py = gy + (Math.random() < 0.28 ? 5 + Math.random() * 5 : 0.45 + Math.random() * 1.7);
      if (camBlock(vtmp.set(px, py, pz), look.set(car.x, car.y + 1, car.z)) < 0.99) continue;
      best = [px, py, pz];
    }
    if (!best) best = [car.x - fx * 11 + fz * 3, Math.max(car.y, terrainH(car.x - fx * 11, car.z - fz * 11, 4)) + 3.2, car.z - fz * 11 - fx * 3];
    film2.x = best[0]; film2.y = best[1]; film2.z = best[2]; film2.t = 0; film2.len = 9 + Math.random() * 7; film2.tight = 0.75 + Math.random() * 1.5; film2.block = 0; film2.last = 1e9; film2.sx = film2.sz = 0; film2.on = true;
  }
  function roadsideCam(dt) {
    var F = film2, d = Math.hypot(car.x - F.x, car.y - F.y, car.z - F.z); F.t += dt;
    var going = d > F.last + 0.001; F.last = d;
    if (F.on && camBlock(vtmp.set(F.x, F.y, F.z), look.set(car.x, car.y + 1, car.z)) < 0.985) F.block += dt; else F.block = Math.max(0, F.block - dt);
    if (!F.on || d > 130 || (going && d > 42 && F.t > 2) || F.block > 0.9 || (F.t > F.len && (going || Math.abs(car.vx) < 2))) { pickShot(); d = Math.hypot(car.x - F.x, car.y - F.y, car.z - F.z); }
    /* a hand on the camera, a little late */
    var lead2 = Math.min(1, dt * 7); if (F.t < dt * 2 || !F.sx) { F.sx = car.x; F.sz = car.z; } F.sx += (car.x + Math.cos(car.h) * car.v * 0.12 - F.sx) * lead2; F.sz += (car.z - Math.sin(car.h) * car.v * 0.12 - F.sz) * lead2;
    camera.position.set(F.x, F.y, F.z); look.set(F.sx + Math.sin(simTime * 0.9) * 0.05, car.y + 0.8 + Math.sin(simTime * 1.3) * 0.04, F.sz + Math.cos(simTime * 0.7) * 0.05); camera.up.set(0, 1, 0); camera.lookAt(look);
    camera.fov = clamp(2 * Math.atan(4.4 * F.tight * (1 - 0.018 * F.t) / Math.max(d, 1)) * 57.3, 5, 62); camera.updateProjectionMatrix();
    glowMat.uniforms.uScale.value = 400 * 0.52 / Math.tan(camera.fov / 114.6);
  }
  function setCam(m) {
    camMode = m; orbit.yaw = 0; orbit.pitch = 0; film2.on = false; glowMat.uniforms.uScale.value = 400;
    camera.near = m === 1 ? 0.12 : 0.3; camera.fov = m === 1 ? 68 : 55; camera.updateProjectionMatrix();
    document.body.classList.toggle('roadside', m === 2); Driver.shadows(m === 1);
    $('camBtn').textContent = ['Driver view', 'Roadside view', 'Chase view'][m];
  }
  window.addEventListener('keydown', function (ev) {
    if (ev.target && /SELECT|INPUT|TEXTAREA/.test(ev.target.tagName)) return;
    keys[ev.code] = true;
    if (ev.code === 'KeyC') setCam((camMode + 1) % 3);
    if (ev.code === 'KeyH') document.body.classList.toggle('clean');
    MapBook.key(ev.code);
    if (ev.code === 'KeyR') placeOnRoad(car.x, car.z);
    if (ev.code === 'KeyM') Radio.toggle();
    if (ev.code === 'KeyN') Radio.seek(1);
    if (ev.code === 'KeyT' && car.fuel <= 0) tow();
    Sound.wake();
    if (/^Arrow|Space/.test(ev.code)) ev.preventDefault();
  });
  window.addEventListener('keyup', function (ev) { keys[ev.code] = false; });
  window.addEventListener('blur', function () { for (var k in keys) keys[k] = false; });
  window.addEventListener('pointerdown', function () { Sound.wake(); }, true);
  /* v12: in the driver's seat the street directory takes the mouse first; a click on the road puts it down */
  var downAt = null;
  canvas.addEventListener('pointerdown', function (ev) {
    canvas.setPointerCapture(ev.pointerId); canvas.focus({ preventScroll: true });
    if (camMode === 1 && MapBook.down(ev)) return;
    orbit.drag = true; orbit.px = ev.clientX; orbit.py = ev.clientY; downAt = [ev.clientX, ev.clientY];
  });
  canvas.addEventListener('pointermove', function (ev) {
    if (MapBook.move(ev)) return;
    if (!orbit.drag) return;
    orbit.yaw -= (ev.clientX - orbit.px) * 0.006; orbit.pitch += (ev.clientY - orbit.py) * 0.004;
    orbit.pitch = clamp(orbit.pitch, -0.22, 1.1); if (camMode) orbit.yaw = clamp(orbit.yaw, -1.2, 1.2);
    orbit.px = ev.clientX; orbit.py = ev.clientY; orbit.idle = 0;
  });
  function endDrag(ev) {
    if (MapBook.up(ev)) return;
    if (orbit.drag && downAt && ev && ev.type === 'pointerup' && Math.hypot(ev.clientX - downAt[0], ev.clientY - downAt[1]) < 5) MapBook.away();
    orbit.drag = false; orbit.idle = 0; downAt = null;
  }
  canvas.addEventListener('pointerup', endDrag); canvas.addEventListener('pointercancel', endDrag);
  canvas.addEventListener('wheel', function (ev) { if (camMode === 1) { MapBook.wheel(ev); ev.preventDefault(); return; } camDist = clamp(camDist * (ev.deltaY > 0 ? 1.1 : 0.9), 4.5, 60); ev.preventDefault(); }, { passive: false });
  [['tl', 'l'], ['tr', 'r'], ['tg', 'g'], ['tb', 'b']].forEach(function (p) {
    var el = $(p[0]);
    function set(v) { return function (ev) { touch[p[1]] = v; el.classList.toggle('on', !!v); ev.preventDefault(); }; }
    el.addEventListener('pointerdown', set(1)); el.addEventListener('pointerup', set(0));
    el.addEventListener('pointercancel', set(0)); el.addEventListener('pointerleave', set(0));
    el.addEventListener('contextmenu', function (ev) { ev.preventDefault(); });
  });
  $('camBtn').addEventListener('click', function () { setCam((camMode + 1) % 3); canvas.focus({ preventScroll: true }); });
  $('resetBtn').addEventListener('click', function () { placeOnRoad(car.x, car.z); canvas.focus({ preventScroll: true }); });
  var LAT0 = -42.8826, LON0 = 147.3290, KN = 6371000 * Math.PI / 180, KX = KN * Math.cos(LAT0 * Math.PI / 180);
  var PLACES = [['Hobart city centre', -42.8826, 147.3290], ['Battery Point', -42.8895, 147.3330], ['Salamanca Place', -42.8868, 147.3315], ['Tasman Bridge', -42.8672, 147.3395],
                ['kunanyi / Mt Wellington summit', -42.8958, 147.2372], ['The Springs, Pinnacle Road', -42.8975, 147.2615], ['Sandy Bay', -42.9015, 147.3330], ['North Hobart', -42.8700, 147.3170],
                ['Glenorchy', -42.8330, 147.2760], ['Kingston', -42.9760, 147.3050], ['Bellerive', -42.8740, 147.3700], ['Hobart Airport', -42.8376, 147.5010],
                ['Richmond', -42.7355, 147.4385], ['Bridgewater', -42.7385, 147.2330], ['Sorell', -42.7820, 147.5640]];
  PLACES.forEach(function (p, i) { var o = document.createElement('option'); o.value = i; o.textContent = p[0]; $('places').appendChild(o); });
  var needWarm = false;
  $('places').addEventListener('change', function () {
    var p = PLACES[+this.value];
    placeOnRoad((p[2] - LON0) * KX, -(p[1] - LAT0) * KN);
    needWarm = true; canvas.focus({ preventScroll: true });
  });
  /* time, weather and film controls */
  function hhmm(h) { var m = Math.round(h * 60) % 1440; return ('0' + Math.floor(m / 60)).slice(-2) + ':' + ('0' + (m % 60)).slice(-2); }
  $('timeSl').addEventListener('input', function () { env.hour = +this.value; $('timeLbl').textContent = hhmm(env.hour); });
  $('cycleChk').addEventListener('change', function () { env.cycle = this.checked; });
  $('speedSel').addEventListener('change', function () { env.speed = +this.value; });
  $('weatherSel').addEventListener('change', function () { if (this.value === 'auto') { env.auto = true; env.nextAuto = 1; } else setWeather(this.value); });
  $('filmChk').addEventListener('change', function () { film.on = this.checked; });
  $('grainSl').addEventListener('input', function () { film.grain = +this.value; });
  function panelToggle(btn, panel) {
    $(btn).addEventListener('click', function () {
      var open = $(panel).hidden;
      ['envPanel', 'radioPanel', 'optPanel'].forEach(function (p) { $(p).hidden = true; });
      ['envBtn', 'radioBtn', 'optBtn'].forEach(function (b) { $(b).setAttribute('aria-expanded', 'false'); });
      $(panel).hidden = !open; $(btn).setAttribute('aria-expanded', String(open));
    });
  }
  panelToggle('envBtn', 'envPanel'); panelToggle('radioBtn', 'radioPanel'); panelToggle('optBtn', 'optPanel');
  $('radioPower').addEventListener('click', function () { Radio.toggle(); });
  $('seekDn').addEventListener('click', function () { Radio.seek(-1); });
  $('seekUp').addEventListener('click', function () { Radio.seek(1); });
  $('tune').addEventListener('input', function () { Radio.tune(+this.value); });
  $('vol').addEventListener('input', function () { Radio.volume(+this.value); });
  Radio.label();
  (function () {
    var b = $('fillBtn');
    function down(ev) { if (b.dataset.tow) { tow(); } else fill.btn = 1; b.classList.add('on'); ev.preventDefault(); }
    function up() { fill.btn = 0; b.classList.remove('on'); }
    b.addEventListener('pointerdown', down); b.addEventListener('pointerup', up); b.addEventListener('pointerleave', up); b.addEventListener('pointercancel', up);
    b.addEventListener('keydown', function (ev) { if (ev.key === 'Enter' || ev.key === ' ') down(ev); });
    b.addEventListener('keyup', up);
  })();
  $('fuelSel').addEventListener('change', function () { fuelFactor = +this.value; });
  $('pedSel').addEventListener('change', function () { pedCount = +this.value; });
  graphicsPanel();
  $('soundBtn').addEventListener('click', function () { var on = Sound.toggle(); this.setAttribute('aria-pressed', String(on)); this.textContent = on ? 'Sound on' : 'Sound off'; canvas.focus({ preventScroll: true }); });
  $('trafficSel').addEventListener('change', function () { trafficCount = +this.value; });

  /* ==========================================================
     HUD: two small analogue dials, the street, a map
     ========================================================== */
  var gc = $('gauges'), gg = gc.getContext('2d'), GD = 0;
  function sizeGauges() {
    var d = Math.min(2, window.devicePixelRatio || 1), w = gc.clientWidth, h = gc.clientHeight;
    gc.width = Math.round(w * d); gc.height = Math.round(h * d); gg.setTransform(d, 0, 0, d, 0, 0); GD = h;
  }
  function dial(cx, cy, r, val, max, major, minor, labelEvery, label, red, sub) {
    var a0 = Math.PI * 0.75, sweep = Math.PI * 1.5, k;
    var grd = gg.createLinearGradient(cx - r, cy - r, cx + r, cy + r);
    grd.addColorStop(0, '#e9ecee'); grd.addColorStop(0.5, '#7d8286'); grd.addColorStop(1, '#d6d9db');
    gg.beginPath(); gg.arc(cx, cy, r, 0, Math.PI * 2); gg.fillStyle = grd; gg.fill();
    gg.beginPath(); gg.arc(cx, cy, r - 2.5, 0, Math.PI * 2); gg.fillStyle = '#121314'; gg.fill();
    if (red) { gg.beginPath(); gg.arc(cx, cy, r - 7, a0 + sweep * red / max, a0 + sweep); gg.strokeStyle = '#c0392b'; gg.lineWidth = 3; gg.stroke(); }
    for (k = 0; k <= max; k += minor) {
      var a = a0 + sweep * k / max, maj = Math.abs(k / major - Math.round(k / major)) < 1e-6, r1 = r - 5, r2 = maj ? r - 12 : r - 9;
      gg.beginPath(); gg.moveTo(cx + Math.cos(a) * r1, cy + Math.sin(a) * r1); gg.lineTo(cx + Math.cos(a) * r2, cy + Math.sin(a) * r2);
      gg.strokeStyle = '#ece7da'; gg.lineWidth = maj ? 1.6 : 0.8; gg.stroke();
      if (maj && Math.abs(k / labelEvery - Math.round(k / labelEvery)) < 1e-6) {
        gg.fillStyle = '#ece7da'; gg.font = '600 ' + Math.max(7, r * 0.15) + 'px "Space Grotesk", system-ui, sans-serif'; gg.textAlign = 'center'; gg.textBaseline = 'middle';
        var lr = r - 20; gg.fillText(String(label(k)), cx + Math.cos(a) * lr, cy + Math.sin(a) * lr);
      }
    }
    gg.fillStyle = '#a9a39a'; gg.font = '500 ' + Math.max(6, r * 0.12) + 'px Inter, system-ui, sans-serif'; gg.textAlign = 'center';
    gg.fillText(sub, cx, cy + r * 0.42);
    var an = a0 + sweep * clamp(val, 0, max) / max;
    gg.beginPath(); gg.moveTo(cx - Math.cos(an) * r * 0.16, cy - Math.sin(an) * r * 0.16); gg.lineTo(cx + Math.cos(an) * (r - 9), cy + Math.sin(an) * (r - 9));
    gg.strokeStyle = '#ff6a1a'; gg.lineWidth = 2.2; gg.lineCap = 'round'; gg.stroke();
    gg.beginPath(); gg.arc(cx, cy, r * 0.09, 0, Math.PI * 2); gg.fillStyle = '#2b2d2f'; gg.fill();
  }
  var shownKmh = 0, shownRpm = 800, shownFuel = 0.3;
  /* a small fuel gauge between the two big dials, E to F, with a low-fuel lamp */
  function fuelDial(cx, cy, r, f) {
    var a0 = Math.PI * 1.15, a1 = Math.PI * 1.85;
    gg.beginPath(); gg.arc(cx, cy, r + 3, Math.PI, 0); gg.lineTo(cx + r + 3, cy + r * 0.32); gg.lineTo(cx - r - 3, cy + r * 0.32); gg.closePath();
    var grd = gg.createLinearGradient(cx - r, cy - r, cx + r, cy + r); grd.addColorStop(0, '#e9ecee'); grd.addColorStop(0.5, '#7d8286'); grd.addColorStop(1, '#d6d9db');
    gg.fillStyle = grd; gg.fill();
    gg.beginPath(); gg.arc(cx, cy, r + 1, Math.PI, 0); gg.lineTo(cx + r + 1, cy + r * 0.3 - 2); gg.lineTo(cx - r - 1, cy + r * 0.3 - 2); gg.closePath(); gg.fillStyle = '#121314'; gg.fill();
    gg.beginPath(); gg.arc(cx, cy, r - 4, a0, a0 + (a1 - a0) * 0.12); gg.strokeStyle = '#c0392b'; gg.lineWidth = 2.5; gg.stroke();
    for (var k = 0; k <= 4; k++) { var a = a0 + (a1 - a0) * k / 4; gg.beginPath(); gg.moveTo(cx + Math.cos(a) * (r - 2), cy + Math.sin(a) * (r - 2)); gg.lineTo(cx + Math.cos(a) * (r - (k % 2 ? 6 : 9)), cy + Math.sin(a) * (r - (k % 2 ? 6 : 9))); gg.strokeStyle = '#ece7da'; gg.lineWidth = k % 2 ? 0.8 : 1.5; gg.stroke(); }
    gg.fillStyle = '#ece7da'; gg.font = '600 ' + Math.max(7, r * 0.3) + 'px "Space Grotesk", system-ui, sans-serif'; gg.textAlign = 'center'; gg.textBaseline = 'middle';
    gg.fillText('E', cx + Math.cos(a0) * (r - 15), cy + Math.sin(a0) * (r - 15) + 1); gg.fillText('F', cx + Math.cos(a1) * (r - 15), cy + Math.sin(a1) * (r - 15) + 1);
    var low = car.fuel < TANK * 0.12;
    gg.fillStyle = low && (simTime % 1.2 < 0.8) ? '#ffb020' : '#3a3226'; gg.font = '600 ' + Math.max(6, r * 0.24) + 'px Inter, system-ui, sans-serif'; gg.fillText('FUEL', cx, cy - r * 0.38);
    var an = a0 + (a1 - a0) * clamp(f, 0, 1);
    gg.beginPath(); gg.moveTo(cx, cy); gg.lineTo(cx + Math.cos(an) * (r - 4), cy + Math.sin(an) * (r - 4)); gg.strokeStyle = '#ff6a1a'; gg.lineWidth = 2; gg.lineCap = 'round'; gg.stroke();
    gg.beginPath(); gg.arc(cx, cy, r * 0.13, 0, Math.PI * 2); gg.fillStyle = '#2b2d2f'; gg.fill();
  }
  function drawGauges(dt) {
    if (!GD) sizeGauges();
    var w = gc.clientWidth, h = gc.clientHeight, r = h / 2 - 2;
    if (r < 10) return;
    shownKmh += (Math.abs(car.v) * 3.6 - shownKmh) * Math.min(1, dt * 8);
    shownRpm += (car.rpm - shownRpm) * Math.min(1, dt * 10);
    gg.clearRect(0, 0, w, h);
    dial(r + 2, h / 2, r, shownKmh, 160, 20, 10, 20, function (k) { return k; }, 0, 'km/h');
    dial(w - r - 2, h / 2, r, shownRpm / 1000, 7, 1, 0.5, 1, function (k) { return k; }, 6, 'x1000 rpm');
    shownFuel += (car.fuel / TANK - shownFuel) * Math.min(1, dt * 1.5);
    fuelDial(w / 2, h * 0.64, r * 0.48, shownFuel);
    gg.fillStyle = '#ffb347'; gg.font = '600 ' + Math.round(r * 0.22) + 'px "Space Grotesk", system-ui, sans-serif'; gg.textAlign = 'center'; gg.textBaseline = 'middle';
    gg.fillText(car.v < -0.2 ? 'R' : String(car.gear), w - r - 2, h / 2 + r * 0.7);
  }
  window.addEventListener('resize', function () { GD = 0; }); gc.addEventListener('contextrestored', function () { GD = 0; });
  /* v15: a quieter screen. With a mouse, the buttons and the list of keys fade while you drive and come back when the mouse moves. */
  var quietT = null;
  function wakeHud() { document.body.classList.remove('quiet'); clearTimeout(quietT); quietT = setTimeout(function () { if (Math.abs(car.vx) > 1 && $('envPanel').hidden && $('radioPanel').hidden && $('optPanel').hidden) document.body.classList.add('quiet'); else wakeHud(); }, 7000); }
  window.addEventListener('pointermove', wakeHud); window.addEventListener('pointerdown', wakeHud); wakeHud();

  var mm = $('map'), mg = mm.getContext('2d'), MMS = 150, MMR = 320;
  function sizeMap() { MMS = mm.clientWidth || 150; var d = Math.min(2, window.devicePixelRatio || 1); mm.width = MMS * d; mm.height = MMS * d; mg.setTransform(d, 0, 0, d, 0, 0); }
  sizeMap(); window.addEventListener('resize', sizeMap); mm.addEventListener('contextrestored', sizeMap);
  function drawMap() {
    var s = MMS / (2 * MMR), ox = MMS / 2 - car.x * s, oz = MMS / 2 - car.z * s;
    mg.fillStyle = '#2b2a26'; mg.fillRect(0, 0, MMS, MMS);
    var x0 = Math.max(0, ((car.x - MMR + HALF) / GC) | 0), x1 = Math.min(GN - 1, ((car.x + MMR + HALF) / GC) | 0);
    var z0 = Math.max(0, ((car.z - MMR + HALF) / GC) | 0), z1 = Math.min(GN - 1, ((car.z + MMR + HALF) / GC) | 0);
    for (var pass = 0; pass < 2; pass++) {
      mg.beginPath();
      for (var cz = z0; cz <= z1; cz++) for (var cx = x0; cx <= x1; cx++) for (var k = CS[cz * GN + cx]; k < CS[cz * GN + cx + 1]; k++) {
        var i = CI[k], major = ECL[PE[i]] <= 3;
        if (major !== (pass === 1)) continue;
        mg.moveTo(PX[i] * s + ox, PZ[i] * s + oz); mg.lineTo(PX[i + 1] * s + ox, PZ[i + 1] * s + oz);
      }
      mg.strokeStyle = pass ? '#e8a54a' : '#9c978c'; mg.lineWidth = pass ? 2.4 : 1.1; mg.stroke();
    }
    questMap(mg, s, ox, oz);
    FUEL.forEach(function (st) { var px = st.x * s + ox, pz = st.z * s + oz; if (px > -6 && pz > -6 && px < MMS + 6 && pz < MMS + 6) { mg.fillStyle = '#1d1a16'; mg.fillRect(px - 4, pz - 4, 8, 8); mg.fillStyle = '#ffd25a'; mg.fillRect(px - 3, pz - 3, 6, 6); } });
    mg.fillStyle = '#9fd0e8';
    others.forEach(function (o) { if (o.i >= 0) mg.fillRect(o.x * s + ox - 1.5, o.z * s + oz - 1.5, 3, 3); });
    activeSigs.forEach(function (sg) { mg.fillStyle = '#d24a3a'; mg.fillRect(sg.x * s + ox - 1.5, sg.z * s + oz - 1.5, 3, 3); });
    mg.save(); mg.translate(MMS / 2, MMS / 2); mg.rotate(-car.h);
    mg.fillStyle = '#ff6a1a'; mg.strokeStyle = '#fff'; mg.lineWidth = 1.5;
    mg.beginPath(); mg.moveTo(8, 0); mg.lineTo(-6, 5); mg.lineTo(-3, 0); mg.lineTo(-6, -5); mg.closePath(); mg.fill(); mg.stroke();
    mg.restore();
    mg.fillStyle = '#f4ead6'; mg.font = '600 11px Inter, system-ui, sans-serif'; mg.fillText('N', MMS / 2 - 4, 12);
  }
  var hudT = 0, COMPASS = ['E', 'NE', 'N', 'NW', 'W', 'SW', 'S', 'SE'];
  function drawHud(dt) {
    drawGauges(dt);
    hudT += dt; if (hudT < 0.15) return; hudT = 0;
    var nm = '';
    if (car.edge >= 0) nm = NAMES[ENM[car.edge]];
    else if (nearRoad(car.x, car.z, 25, 0)) nm = NAMES[ENM[Q.e]];
    $('street').textContent = nm || (car.onRoad ? 'Unnamed road' : 'Off road');
    var a = ((car.h % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI);
    $('info').textContent = COMPASS[Math.round(a / (Math.PI / 4)) % 8] + ' · ' + Math.round(car.y) + ' m · ' + hhmm(env.hour);
    if (document.activeElement !== $('timeSl')) { $('timeSl').value = env.hour; $('timeLbl').textContent = hhmm(env.hour); }
    drawMap();
    var pr = fuelPrompt(), pe = $('prompt');
    if (pr) {
      pe.hidden = false; $('promptTxt').textContent = pr.text;
      var b = $('fillBtn'); b.hidden = !pr.btn; if (pr.btn) b.textContent = pr.btn; b.dataset.tow = pr.tow ? '1' : '';
    } else pe.hidden = true;
  }
  function resize() {
    var w = stage.clientWidth, h = stage.clientHeight;
    if (!w || !h) return;
    renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix();
    makeTargets(w, h);
  }
  if (window.ResizeObserver) new ResizeObserver(resize).observe(stage);
  window.addEventListener('resize', resize);

  /* v17: the graphics card was reset. three.js sends the shapes again; the pictures and the reflections are made again here */
  canvas.addEventListener('webglcontextrestored', function () {
    PICTURES.concat(sigma.pictures).forEach(function (t) { t.redraw(); });
    MapBook.redraw(); renewEnv(); sendSurfaces(); timerInit(); topAt.n = -999; PROBE.warm = 0; VIEW.cut = true; CLOUD.cold = 1;
  });

  /* ==========================================================
     START-UP AND MAIN LOOP
     ========================================================== */
  var ROADC = new THREE.Color(0.185, 0.172, 0.150), vCol = new THREE.Color();
  /* the two sealed beams as one lamp between them, dipped, throwing a real shadow */
  function setHeadlights(on) {
    headLight.intensity = on ? 13000 * (0.35 + 0.65 * LIT.uNight.value) : 0;
    headLight.position.set(1.75, 0.66, 0).applyMatrix4(carG.matrixWorld); headLight.target.position.set(21.75, -0.35, 0).applyMatrix4(carG.matrixWorld); headLight.target.updateMatrixWorld(); headLight.updateMatrixWorld();
    headLight.shadow.needsUpdate = on; headDir.copy(headLight.target.position).sub(headLight.position).normalize();
    volU.uHead.value.set(headLight.position.x, headLight.position.y, headLight.position.z, on ? 900 * LIT.uNight.value : 0); volU.uHeadD.value.copy(headDir);
  }
  /* the programs that paint each kind of surface are big, and some graphics drivers take seconds over them: have them all made
     while the loading picture is up, several at a time, so that the first drive does not stutter */
  function prepare(done) {
    if (!renderer.getContext().getExtension('KHR_parallel_shader_compile')) { done(); return; }      /* one at a time it would only freeze the page: they are made as they are needed instead */
    var over = false, tick, n = 0; function end() { if (over) return; over = true; clearInterval(tick); done(); }
    warmLists(); renderer.setRenderTarget(T.main); var p = renderer.compileAsync(scene, camera); renderer.setRenderTarget(null);
    tick = setInterval(function () { var a = renderer.info.programs, k = 0; a.forEach(function (q) { if (q.isReady()) k++; }); loadMsg.textContent = 'Mixing the paint, glass and asphalt… ' + Math.round(100 * k / Math.max(1, a.length)) + '%'; if (++n > 500) end(); }, 200);
    p.then(end, end);
  }
  var rideM = new THREE.Matrix4(), rideE = new THREE.Euler();
  var running = false, last = 0, lampT = 0, headDir = new THREE.Vector3(), shake = 0;
  function warm(done) {
    plan(car.x, car.z);
    var total = queue.length;
    (function go() {
      buildSome(45);
      loadMsg.textContent = 'Building the streets around you… ' + Math.round(100 * (1 - queue.length / Math.max(1, total))) + '%';
      if (queue.length || job) setTimeout(go, 0); else { plan(car.x, car.z); done(); }
    })();
  }
  function frame(now) {
    requestAnimationFrame(frame);
    if (!running) return;
    var dt = Math.min(0.05, (now - last) / 1000 || 0.016); holdRate(now, now - last); last = now;
    simTime += dt; LIT.uTime.value = simTime % 1200;   /* v9: shaders get a time that wraps every 20 minutes, so it never grows big enough to lose precision on the GPU */
    if (needWarm) { needWarm = false; plan(car.x, car.z); buildSome(500); plan(car.x, car.z); }
    var e = updateSky(dt);
    stepCar(dt);
    stepFuel(dt);
    stepTraffic(dt);
    stepPeds(dt);
    stepWeird(dt);
    finishBlobs();
    Sound.update(dt);
    MapBook.update(dt);
    stepQuest(dt);
    updateSignals(simTime);
    if (Math.hypot(car.x - lastPlan.x, car.z - lastPlan.z) > 14 || (pending && !queue.length && !job)) { plan(car.x, car.z); pending = false; }
    if (queue.length || job) { buildSome(6); pending = true; }
    stepCamera(dt);
    GRASS.update(false);
    /* a jolt on impact */
    shake = Math.max(shake * Math.exp(-dt * 10), car.impact > 1.5 ? Math.min(0.05, car.impact * 0.004) : 0);   /* v8: about a fifth of v7's jolt */
    if (shake > 0.002) { camera.position.x += (Math.random() - 0.5) * shake; camera.position.y += (Math.random() - 0.5) * shake; camera.position.z += (Math.random() - 0.5) * shake; }
    /* the roadside camera has a long lens wide open: the car is sharp and the street behind it is not */
    VIEW.dof = camMode === 2 && !DBG.cam ? 0.08 : 0; VIEW.focus = camera.position.distanceTo(carG.position);
    camera.updateMatrixWorld(); camera.getWorldDirection(vtmp); placeSuns(KEY.dir, car, vtmp);
    /* headlights at dusk, at night and in rain or fog */
    var lightsOn = LIT.uNight.value > 0.05 || W.rain > 0.5 || W.ff < 1200;
    carG.updateMatrixWorld(); setHeadlights(lightsOn);
    /* its box stands on the road, not on the springs: nose down under the brakes, the car would take in the road in front */
    var gq = car.gnd, gF = (gq[0] + gq[1]) / 2, gR = (gq[2] + gq[3]) / 2, rise = (gF - gR) / (VEH.a + VEH.b), lean = (gq[1] + gq[3] - gq[0] - gq[2]) / (4 * VEH.tw), gy = gR + rise * (VEH.b - CGX);
    rideM.makeRotationFromEuler(rideE.set(Math.atan(lean), car.h, Math.atan(rise), carG.rotation.order)).setPosition(carG.position.x, gy, carG.position.z);
    var top = 1.7 + Math.max(0, car.y - gy); mover('sigma', carG.matrixWorld, 2.35, top / 2, 0.98, top / 2, rideM);
    if (sigma.lens) sigma.lens.emissive.setRGB(1.0, 0.92, 0.75).multiplyScalar(lightsOn ? 2.2 : 0);
    if (sigma.tail) sigma.tail.emissive.setRGB(1, 0.05, 0.03).multiplyScalar(car.brake ? 6 : lightsOn ? 2.4 : 0.12);
    /* v16: what the bumpers mirror below the horizon is the road, as bright as the light falling on it */
    sigma.road.value.copy(SUNS[0].color).multiplyScalar(SUNS[0].intensity / Math.PI * Math.max(0, sdir.y));
    vCol.copy(hemi.color).multiplyScalar(hemi.intensity / Math.PI * 0.8); sigma.road.value.add(vCol).multiply(ROADC);
    if (lightsOn) { vCol.setRGB(0.045, 0.040, 0.032).multiplyScalar(LIT.uNight.value); sigma.road.value.add(vCol); }
    Dash.update(dt);
    lampT += dt; if (lampT > 0.3) { lampT = 0; updateLampUniform(); }
    updateCarGlows(); carsToView();
    updatePrecip();
    sky.position.copy(camera.position);
    water.position.set(camera.position.x, 0, camera.position.z);
    drawHud(dt);
    renderFrame(dt);
  }
  window.__sim = { step1: function () { return job || queue.length ? buildSome(0) : 0; }, plan: function () { plan(car.x, car.z); }, dem: demH, cov: coverAt, where: function () {
      var near = 0, mid = 0, list = [];
      for (var e = 0; e < NE; e++) { if (EF[e] & 2) continue; var a = ES[e], b = ES[e + 1] - 1, j0 = a, j1 = a;
        for (var i = a; i <= b; i++) {
          while (j0 < i && PL[i] - PL[j0 + 1] >= 10) j0++;
          while (j1 < b && PL[j1] - PL[i] < 10) j1++;
          if (PL[i] - PL[j0] < 10 || PL[j1] - PL[i] < 10) continue;
          var t = (PL[i] - PL[j0]) / (PL[j1] - PL[j0]), d = Math.abs(PH[i] - (PH[j0] + (PH[j1] - PH[j0]) * t));
          if (d > 0.15) { var dj = Math.min(PL[i] - PL[a], PL[b] - PL[i]); if (dj < 30) near++; else mid++; if (list.length < 8 && dj >= 30) list.push([Math.round(PX[i]), Math.round(PZ[i]), +d.toFixed(2), Math.round(PL[b]), ECL[e], EF[e]]); }
        } }
      return { nearJunction: near, midRoad: mid, sample: list };
    }, worst: function (k) { var out = []; for (var e = 0; e < NE; e++) { if (EF[e] & 2) continue; for (var i = ES[e] + 1; i < ES[e + 1] - 1; i++) { var l1 = PL[i] - PL[i - 1], l2 = PL[i + 1] - PL[i]; if (l1 < 1 || l2 < 1) continue; var g = Math.abs((PH[i + 1] - PH[i]) / l2 - (PH[i] - PH[i - 1]) / l1); out.push([g, i, e]); } } out.sort(function (a, b) { return b[0] - a[0]; }); return out.slice(0, k).map(function (o) { var i = o[1], e = o[2]; return [+(o[0] * 100).toFixed(1), Math.round(PX[i]), Math.round(PZ[i]), +PH[i - 1].toFixed(1), +PH[i].toFixed(1), +PH[i + 1].toFixed(1), i - ES[e], ES[e + 1] - 1 - i, ECL[e], EF[e], +(PL[i] - PL[i - 1]).toFixed(1), +(PL[i + 1] - PL[i]).toFixed(1)]; }); }, roadStats: function () {
      /* bump height: how far each point sits off the straight line between the road 10 m either side of it */
      var n = 0, sum = 0, mx = 0, big = 0, steep = 0;
      for (var e = 0; e < NE; e++) { if (EF[e] & 2) continue; var a = ES[e], b = ES[e + 1] - 1, j0 = a, j1 = a;
        for (var i = a; i <= b; i++) {
          while (j0 < i && PL[i] - PL[j0 + 1] >= 10) j0++;
          while (j1 < b && PL[j1] - PL[i] < 10) j1++;
          if (PL[i] - PL[j0] < 10 || PL[j1] - PL[i] < 10) continue;
          var t = (PL[i] - PL[j0]) / (PL[j1] - PL[j0]), d = Math.abs(PH[i] - (PH[j0] + (PH[j1] - PH[j0]) * t));
          n++; sum += d; if (d > mx) mx = d; if (d > 0.15) big++;
          if (i > a && PL[i] - PL[i - 1] > 0.5 && Math.abs(PH[i] - PH[i - 1]) / (PL[i] - PL[i - 1]) > 0.3) steep++;
        } }
      return { bumpMeanCm: +(100 * sum / n).toFixed(2), bumpMaxCm: +(100 * mx).toFixed(1), over15cm: big, steeper30pct: steep, n: n };
    }, VIEW: VIEW, GFX: GFX, GU: GU, T: T, SUNS: SUNS, TIMER: TIMER, PU: PU, AIR: AIR, scene: scene, renderer: renderer, film: film, env: env, stepCar: stepCar, steerLimit: steerLimit, types: typeMeshes, fuel: FUEL, stops: STOPS_ALL, peds: peds, fill: fill, tow: tow, setFuelFactor: function (f) { fuelFactor = f; }, setPeds: function (n) { pedCount = n; }, carG: carG, dbg: DBG, lock: LOCK, Q: Q, resolveTarget: resolveTarget, streetAt: function (e) { return ENM && NAMES[ENM[e]]; }, nearestRoadPoint: nearestRoadPoint, pedSpawn: pedSpawn, story: STORY, arrive: function () { arrive(); }, beginStory: beginStory, driver: Driver, book: MapBook, finalPass: finalPass, setCam: setCam, cornerWorld: cornerWorld, groundAt: function (x, z, r) { return carGround(x, z, r); }, lanePos: lanePos, hwAt: hwAt, deckWalls: deckWalls, js: function () { return { JS: JS, JN: JN, EIN: EIN, cross: crossAt }; }, waysFrom: waysFrom, wayThrough: wayThrough, turnPath: function (a, da, b, db, lane) { var key = a * 2 + (da > 0 ? 1 : 0), o = waysFrom(key).find(function (q) { return q.out === b * 2 + (db > 0 ? 0 : 1); }); if (!o || EIN[a]) return null; var w = wayThrough(key, o, lane); return { pts: w.P, len: w.len, ra: w.ra, rb: w.rb, a: elen(a) - w.ra }; }, wanted: wantedCars, net: function () { return { PB: PB, ESP: ESP, ELF: ELF, ELB: ELB, EWE: EWE, VX: VX, VZ: VZ, EA: EA, EB: EB, VGX: VGX, VGZ: VGZ, VJR: VJR, PT: PT, PM: PM, PNX: PNX, PNZ: PNZ, PE: PE, ESW: ESW, PX: PX, PZ: PZ, PH: PH, PL: PL, ES: ES, ECL: ECL, EF: EF, NE: NE, EW: EW }; }, setTraffic: function (n) { trafficCount = n; }, placeAt: placeCarAt, TYPES: TYPES, renderer: renderer, scene: scene, view: function (y, p, d) { orbit.yaw = y; orbit.pitch = p; camDist = d; orbit.idle = -1e9; }, sigs: SIGS, others: others, car: car, keys: keys, place: placeOnRoad, warmAll: function () { for (var k = 0; k < 4; k++) { plan(car.x, car.z); while (queue.length || job) buildSome(1000); } plan(car.x, car.z); GRASS.reset(); GRASS.update(true); }, grass: GRASS, chunks: chunks, env: env, film: film, setWeather: setWeather, radio: Radio,
    /* drives both lanes of every road (part k of n) and reports steps, bumps, steep spots and places that are not road */
    roadAudit: function (part, of) {
      var out = { samples: 0, step: 0, bump: 0, steep: 0, off: 0, max: 0, km: 0, bad: [] };
      function note(kind, x, z, v, e) { out[kind]++; if (out.bad.length < 400) out.bad.push([kind, Math.round(x), Math.round(z), +v.toFixed(3), ECL[e], EF[e], e]); }
      for (var e = part; e < NE; e += of) {
        var L = PL[ES[e + 1] - 1], w = EW[e], lanes = [w / 4, -w / 4]; out.km += L / 1000;
        for (var q = 0; q < 2; q++) {
          var h0 = NaN, h1 = NaN, ref = PH[ES[e]];
          for (var s = 0.3; s < L; s += 2) {
            var p = pointOn(e, s, lanes[q]), h = carGround(p[0], p[1], ref); ref = h; out.samples++;
            if (!G.onRoad) note('off', p[0], p[1], s, e);
            if (h0 === h0) {
              var g = Math.abs(h - h0) / 2; if (g > out.max) out.max = g;
              if (g > 0.26) note('steep', p[0], p[1], g, e);
              if (h1 === h1) { var b = Math.abs(h - 2 * h0 + h1); if (b > 0.12) note('step', p[0], p[1], b, e); else if (b > 0.05) note('bump', p[0], p[1], b, e); }
            }
            h1 = h0; h0 = h;
          }
        }
      }
      return out;
    },
    codeAt: codeAt, surfTile: surfTile, onDeck: onDeck, groundTop: groundTop, field: function (x, z, d) { roadField(x, z, +d || 0); return Object.assign({}, FL); }, pointOn: pointOn, ETR: function () { return ETR; }, cam: camera,
    sat: satBoxes, simTraffic: function (n, dt) { for (var k = 0; k < n; k++) { simTime += dt; updateSignals(simTime); stepTraffic(dt); } },
    trafficOverlaps: function () { var n = 0, list = []; for (var a = 0; a < others.length; a++) for (var b = a + 1; b < others.length; b++) { var A = others[a], B = others[b]; if (A.i < 0 || B.i < 0 || Math.abs(A.x - B.x) > 14 || Math.abs(A.z - B.z) > 14 || Math.abs(A.y - B.y) > 3.5) continue; var TA = TYPES[A.type], TB = TYPES[B.type]; var r = satBoxes(A.x, A.z, A.h, TA.L / 2, TA.W / 2, B.x, B.z, B.h, TB.L / 2, TB.W / 2); if (r && r[0] > 0.05) { n++; if (list.length < 6) list.push([Math.round(A.x), Math.round(A.z), +r[0].toFixed(2), A.e, B.e]); } } return { n: n, list: list, active: others.filter(function (o) { return o.i >= 0; }).length, moving: others.filter(function (o) { return o.i >= 0 && o.v > 1; }).length }; },
    sound: Sound, weird: WEIRD, hush: hush, giants: GIANTS, setCam: setCam, dogs: function () { return WEIRD.dog; }, oddAt: oddAt, lines: LINES, bld: function () { return BLD; }, onRoadArea: onRoadArea, onCw: onCarriageway,
    tH: function (x, z, c) { return padAdjust(x, z, terrainH(x, z, c)); },
    stats: function () { return { edges: NE, points: PX ? PX.length : 0, buildings: BLD ? BLD.N : 0, signals: SIGS.length, chunks: chunks.size, queue: queue.length, calls: renderer.info.render.calls, tris: renderer.info.render.triangles }; } };

  loadMsg.textContent = 'Loading the Hobart map…';
  function loadData(url) {
    return fetch(url).then(function (r) { if (!r.ok) throw new Error(url + ' ' + r.status); return r.text(); }).then(function (t) {
      var s = atob(t.trim()), u = new Uint8Array(s.length);
      for (var i = 0; i < s.length; i++) u[i] = s.charCodeAt(i);
      if (!window.DecompressionStream) throw new Error('This browser is too old to unpack the map (needs DecompressionStream).');
      return new Response(new Blob([u]).stream().pipeThrough(new DecompressionStream('deflate'))).arrayBuffer();
    });
  }
  var extraP = fetch('extra.json').then(function (r) { return r.ok ? r.json() : {}; }).catch(function () { return {}; });
  Promise.all([loadData('terrain.txt'), loadData('land.txt'), loadImage('ground.jpg'), loadData('roads.txt'), loadData('buildings.txt'), extraP, loadData('surface.txt'), loadSurfaces(function (f) { loadMsg.textContent = 'Loading the Hobart map… ' + Math.round(f * 100) + '%'; })])
    .then(function (im) {
      loadMsg.textContent = 'Reading heights, streets, 152,000 buildings and 79 petrol stations…';
      return new Promise(function (ok, bad) {
        setTimeout(function () {
          try {
            decodeLand(im[0], im[1], im[2]);
            parseRoads(im[3]); buildIndex(); buildUrban(); parseSurface(im[6]);
            parseBuildings(im[4]); bucketTrees(); buildJunctions(); setupSignals(); setBacks();
            setupFuel(im[5] || {});
            ok();
          } catch (err) { bad(err); }
        }, 30);
      });
    })
    .then(function () {
      stampP = new Uint32Array(PX.length); stampV = new Uint32Array(NV);
      placeOnRoad(0, 0);
      resize();
      updateSky(0);
      warm(function () { prepare(function () {
        others.forEach(function (o) { spawnOther(o, true); });
        loadEl.hidden = true; running = true; last = performance.now();
        setTimeout(titleCard, 900);
        canvas.focus({ preventScroll: true });
      }); });
    })
    .catch(function (err) { loadMsg.textContent = 'Could not load the map data. ' + (err && err.message ? err.message : ''); console.error(err); });
  requestAnimationFrame(frame);
})();
