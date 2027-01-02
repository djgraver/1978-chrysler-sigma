
  /* ==========================================================
     THE SIGMA: VEHICLE DYNAMICS
     v19: four separate wheels. Each has its own load, its own slip and its own speed of turning, so a wheel can spin up or lock
     by itself. The tyres are 1970s radials: they build up their side force over about half a metre of road, give most of it in the
     first few degrees, let go gently, and grip a little less per kilo the harder they are pressed. The body leans on four springs
     and dampers (live axle at the back, anti-roll bar at the front), and its lean moves the load between the tyres. The drive is
     a three-speed automatic behind a torque converter (v10), through an open differential. Integrated in small substeps.
     Steering with keys: see steerLimit(). tools/lab/drive.js measures all of this without a browser.
     ========================================================== */
  var sigma = buildSigma();
  var carG = sigma.group; carG.rotation.order = 'YZX'; scene.add(carG);
  /* v18: the Sigma is some three hundred separate parts. Those that never move on their own are joined into one mesh for each
     material, so that the shadow maps and the picture draw a few dozen things instead. */
  sigma.wheels.forEach(function (w) { w.userData.moves = true; }); if (sigma.sw) sigma.sw.userData.moves = true;
  carG.traverse(function (o) { if (o.userData.looksBack) o.userData.moves = true; });      /* the two mirrors: e_view.js puts a picture in them */
  (function () { var old = []; carG.traverse(function (o) { if (o.userData.dash) old.push(o); }); old.forEach(function (o) { o.parent.remove(o); }); })();      /* d_dash.js has a better one */
  function weldParts(carG) {
    var by = new Map(), gone = [], m4 = new THREE.Matrix4(), v = new THREE.Vector3(), nm = new THREE.Matrix3();
    carG.updateMatrixWorld(true); var inv = new THREE.Matrix4().copy(carG.matrixWorld).invert();
    (function walk(o) {
      if (o !== carG && o.userData.moves) return;
      if (o.isMesh && !o.isInstancedMesh && !Array.isArray(o.material) && o.visible && o.onBeforeRender === THREE.Object3D.prototype.onBeforeRender && !(o === carG) && Object.keys(o.geometry.attributes).every(function (k) { return /^(position|normal|uv|color)$/.test(k); })) {
        var g = o.geometry, k = o.material.uuid + '|' + o.castShadow + '|' + o.renderOrder + '|' + o.layers.mask + '|' + !!g.attributes.uv + !!g.attributes.color; if (!by.has(k)) by.set(k, []); by.get(k).push(o);
      }
      o.children.forEach(walk);
    })(carG);
    by.forEach(function (L) {
      if (L.length < 2) return; var P = [], N = [], U = [], Q = [], hasC = !!L[0].geometry.attributes.color, hasU = !!L[0].geometry.attributes.uv, needLocal = L.some(function (o) { m4.multiplyMatrices(inv, o.matrixWorld); return !o.matrixWorld.equals(carG.matrixWorld); });
      /* materials that draw by position on the body (cut lines, pinstripes) only join if they already lie in the car's own frame */
      if (needLocal && L[0].material.onBeforeCompile !== THREE.Material.prototype.onBeforeCompile && !L[0].material.userData.free) return;
      L.forEach(function (o) {
        m4.multiplyMatrices(inv, o.matrixWorld); nm.getNormalMatrix(m4); var g = o.geometry.index ? o.geometry.toNonIndexed() : o.geometry, p = g.attributes.position, n = g.attributes.normal, u = g.attributes.uv, flip = m4.determinant() < 0, c = p.count;
        for (var i = 0; i < c; i++) { var q = flip ? i - i % 3 + [0, 2, 1][i % 3] : i; v.fromBufferAttribute(p, q).applyMatrix4(m4); P.push(v.x, v.y, v.z); v.fromBufferAttribute(n, q).applyMatrix3(nm).normalize(); N.push(v.x, v.y, v.z); if (hasU) U.push(u.getX(q), u.getY(q)); if (hasC) Q.push(g.attributes.color.getX(q), g.attributes.color.getY(q), g.attributes.color.getZ(q)); }
        gone.push(o);
      });
      var G = new THREE.BufferGeometry(); G.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); G.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)); if (hasU) G.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2)); if (hasC) G.setAttribute('color', new THREE.Float32BufferAttribute(Q, 3));
      var M = new THREE.Mesh(G, L[0].material); M.castShadow = L[0].castShadow; M.receiveShadow = L[0].receiveShadow; M.renderOrder = L[0].renderOrder; M.layers.mask = L[0].layers.mask; if (L[0].customDepthMaterial) M.customDepthMaterial = L[0].customDepthMaterial; carG.add(M);
    });
    gone.forEach(function (o) { if (o.children.length) { var h = new THREE.Group(); h.position.copy(o.position); h.quaternion.copy(o.quaternion); h.scale.copy(o.scale); while (o.children.length) h.add(o.children[0]); o.parent.add(h); } o.parent.remove(o); });
  }
  weldParts(carG); sigma.wheels.forEach(function (w) { weldParts(w); });
  carG.traverse(function (o) { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } }); noProbe(carG);
  sigma.wheels.forEach(function (w) { w.rotation.order = 'YZX'; });
  var WB = sigma.axF - sigma.axR;
  var VMAX = 100 / 3.6;
  var VEH = { m: 1150, a: 1.157, b: 1.358, h: 0.52, tw: 0.675, Iz: 1850, Ip: 1650, Ir: 520, rw: 0.305,
              ratios: [2.2, 2.45, 1.45, 1.0], fd: 3.55, eff: 0.86, kF: 23500, kR: 21500, cF: 2100, cR: 1900,
              rollF: 1.3, rollR: 0.45,                   /* how much stiffer (front, its bar) or softer (rear, springs set in on the axle) each end is in roll than in bounce */
              rcF: 0.05, rcR: 0.22,                      /* roll centres, m above the road */
              apF: 0.23, apR: 0.16, kp: 0.14,           /* slip at the tyres' peak: front and rear sideways (tangent of the angle), and lengthways */
              under: 0.006, relax: 0.45, load: 0.14, rollSteer: 0.05,  /* m of road for the side force to build up; grip lost per doubling of load; rear axle steer per radian of lean */
              Jf: 0.9, Jr: 1.7, brake: 8400, bias: 0.72, hand: 1500 };   /* wheel inertias; pedal force at the road, N, and the front's share; handbrake, N m a wheel */
  VEH.L = VEH.a + VEH.b;
  var CGX = sigma.axF - VEH.a;                         /* CG along the model's x axis */
  var H0 = VEH.h;                                      /* CG height above the road at rest */
  var CORNER = [[VEH.a, -VEH.tw], [VEH.a, VEH.tw], [-VEH.b, -VEH.tw], [-VEH.b, VEH.tw]];   /* x, left: FR FL RR RL (matches sigma.wheels) */
  var car = { x: 0, z: 0, y: 0, h: 0, v: 0, vx: 0, vy: 0, r: 0, sIn: 0, steer: 0, thr: 0, brk: 0, gear: 1, shiftT: 0, rpm: 850,
              yb: H0, vyb: 0, pitch: 0, vpitch: 0, roll: 0, vroll: 0, ax: 0, ay: 0, gnd: [0, 0, 0, 0], gndV: [0, 0, 0, 0], comp: [0, 0, 0, 0], F: [0, 0, 0, 0],
              spin: [0, 0, 0, 0], w: [0, 0, 0, 0], ta: [0, 0, 0, 0], Fz: [2900, 2900, 2500, 2500], sf: [0, 0, 0, 0], slide: [0, 0, 0, 0], ease: 1, foot: 1, lockF: false, grip: 1, sd: [0, 0], catchA: 0, vxEnd: 0,
              onRoad: true, edge: -1, surf: 0, slip: 0, wheelspin: 0, impact: 0, engineOn: true, fuelRate: 0, brake: false, power: 0, airborne: false };
  var keys = {}, touch = { l: 0, r: 0, g: 0, b: 0 };
  var camYaw = 0, camDist = 8.2, camMode = 0, orbit = { yaw: 0, pitch: 0, idle: 0, drag: false, px: 0, py: 0 };
  function torqueAt(rpm) {
    var T = [[0, 70], [1000, 112], [2000, 140], [3000, 156], [4000, 151], [5000, 136], [5600, 118], [6200, 0]];
    for (var i = 0; i < T.length - 1; i++) if (rpm < T[i + 1][0]) return 0.93 * (T[i][1] + (T[i + 1][1] - T[i][1]) * (rpm - T[i][0]) / (T[i + 1][0] - T[i][0]));
    return 0;
  }
  function fwd() { return [Math.cos(car.h), -Math.sin(car.h)]; }
  function cornerWorld(i) {
    var c = Math.cos(car.h), s = Math.sin(car.h), xi = CORNER[i][0], li = CORNER[i][1];
    return [car.x + c * xi - s * li, car.z - s * xi - c * li];
  }
  function placeOnRoad(x, z) {
    var found = false, r;
    for (r = 60; r <= 4000 && !found; r *= 2) {
      var best = 1e18, bi = -1;
      var x0 = Math.max(0, ((x - r + HALF) / GC) | 0), x1 = Math.min(GN - 1, ((x + r + HALF) / GC) | 0);
      var z0 = Math.max(0, ((z - r + HALF) / GC) | 0), z1 = Math.min(GN - 1, ((z + r + HALF) / GC) | 0);
      for (var cz = z0; cz <= z1; cz++) for (var cx = x0; cx <= x1; cx++) for (var k = CS[cz * GN + cx]; k < CS[cz * GN + cx + 1]; k++) {
        var i = CI[k], d = (PX[i] - x) * (PX[i] - x) + (PZ[i] - z) * (PZ[i] - z);
        if (ECL[PE[i]] > 7 || PB[i]) continue;
        if (d < best) { best = d; bi = i; }
      }
      if (bi >= 0) {
        var e = PE[bi]; if (bi === ES[e + 1] - 1) bi--;
        var dx = PX[bi + 1] - PX[bi], dz = PZ[bi + 1] - PZ[bi], l = Math.hypot(dx, dz) || 1, off = (EF[e] & 1) ? 0 : EW[e] / 4;
        car.h = Math.atan2(-dz, dx);
        car.x = PX[bi] + dz / l * off; car.z = PZ[bi] - dx / l * off;
        car.y = PH[bi]; car.yb = PH[bi] + H0; car.vyb = 0; car.pitch = 0; car.roll = 0; car.vpitch = 0; car.vroll = 0;
        car.vx = 0; car.vy = 0; car.r = 0; car.v = 0; car.sIn = 0; car.steer = 0; car.gear = 1; car.shiftT = 0; car._next = 0; found = true;
        for (var q = 0; q < 4; q++) { car.gndV[q] = 0; car.gnd[q] = PH[bi]; car.comp[q] = 0; }
      }
    }
    camYaw = car.h; orbit.yaw = 0; orbit.pitch = 0;
    lastPlan.x = 1e9;
    respawnAround();
  }
  /* after a jump across town, bring the traffic and the people along */
  function respawnAround() {
    if (!PX || !others.length) return;
    others.forEach(function (o) { spawnOther(o, true); });
    if (typeof peds !== 'undefined') peds.forEach(function (p) { p.i = -3; p.stop = null; });
  }
  var MU0 = 0.82;                                           /* dry bitumen */
  function gripMu(surf) {
    var mu = surf === 0 ? MU0 : surf === 1 ? 0.77 : 0.52;
    mu *= 1 - 0.27 * LIT.uWet.value;
    mu *= 1 - 0.45 * W.all;                                 /* snow lying everywhere */
    return mu;
  }
  /* share of its grip that a tyre gives at slip s, where 1 is the slip of the most grip; well past that it still keeps 85 % */
  function tyreCurve(s) { return Math.sin(1.35 * Math.atan(2.32 * s)); }
  /* How far the front wheels go over for a key held all the way down. A key has no feel, so this is what a driver's hands would
     do: full lock when parking, and at speed no more than the corner the car can hold on that surface. The first three quarters
     is a brisk corner; holding on leans the car to about 0.6 g, where the tyres start to complain and the nose runs wide.
     Sliding takes more than the steering: the brakes, the handbrake, a wet or loose road. */
  function steerLimit(v) {
    v = Math.abs(v); var want = (0.34 + 0.26 * clamp((v - 4) / 7, 0, 1)) * 9.81 * Math.pow(car.grip, 0.85);
    return Math.min(0.6, want * (VEH.L / Math.max(v * v, 1) + VEH.under));
  }
  var fuelFactor = 5, DBG = { flat: false }, LOCK = { on: false }, lifeMul = 1;
  /* ==========================================================
     TYRE MARKS (v10): dark strips laid under the wheels while the tyres scrub sideways, spin or lock.
     A ring of quads: the oldest marks are reused once the ring is full.
     ========================================================== */
  var SKN = 1600, skPos = new Float32Array(SKN * 12), skIdx = [], skAt = 0, skUsed = 0, skLast = [null, null, null, null];
  for (var si = 0; si < SKN; si++) { var b4 = si * 4; skIdx.push(b4, b4 + 1, b4 + 2, b4 + 1, b4 + 3, b4 + 2); }
  var skGeo = new THREE.BufferGeometry();
  skGeo.setAttribute('position', new THREE.BufferAttribute(skPos, 3).setUsage(THREE.DynamicDrawUsage));
  skGeo.setIndex(skIdx); skGeo.setDrawRange(0, 0);
  var skMesh = new THREE.Mesh(skGeo, new THREE.MeshBasicMaterial({ color: 0x15130f, transparent: true, opacity: 0.5, depthWrite: false, side: THREE.DoubleSide,
    polygonOffset: true, polygonOffsetFactor: -8, polygonOffsetUnits: -8 }));
  skMesh.frustumCulled = false; skMesh.renderOrder = 1; scene.add(skMesh);
  function tyreMarks() {
    var c = Math.cos(car.h), s = Math.sin(car.h), spd = Math.abs(car.vx);
    for (var q = 0; q < 4; q++) {
      var on = !car.airborne && car.F[q] > 300 && spd + Math.abs(car.vy) > 1.5 && car.slide[q] > 1.25;      /* v19: each wheel by itself, once it is past its best grip */
      if (!on) { skLast[q] = null; continue; }
      var xi = CORNER[q][0], li = CORNER[q][1];
      var px = car.x + c * xi - s * li, pz = car.z - s * xi - c * li, py = car.gnd[q] + 0.025;
      var L = skLast[q];
      if (!L) { skLast[q] = [px, py, pz]; continue; }
      var dx = px - L[0], dz = pz - L[2], dl = Math.hypot(dx, dz);
      if (dl < 0.35) continue;
      if (dl > 4) { skLast[q] = [px, py, pz]; continue; }
      var nx = -dz / dl * 0.09, nz = dx / dl * 0.09, o = skAt * 12;
      skPos[o] = L[0] + nx; skPos[o + 1] = L[1]; skPos[o + 2] = L[2] + nz;
      skPos[o + 3] = L[0] - nx; skPos[o + 4] = L[1]; skPos[o + 5] = L[2] - nz;
      skPos[o + 6] = px + nx; skPos[o + 7] = py; skPos[o + 8] = pz + nz;
      skPos[o + 9] = px - nx; skPos[o + 10] = py; skPos[o + 11] = pz - nz;
      skAt = (skAt + 1) % SKN; skUsed = Math.min(SKN, skUsed + 1);
      skGeo.attributes.position.needsUpdate = true; skGeo.setDrawRange(0, skUsed * 6);
      skLast[q] = [px, py, pz];
    }
  }

  function stepCar(dt) {
    var up = keys.ArrowUp || keys.KeyW || touch.g, dn = keys.ArrowDown || keys.KeyS || touch.b;
    var lf = keys.ArrowLeft || keys.KeyA || touch.l, rt = keys.ArrowRight || keys.KeyD || touch.r, hb = !!keys.Space;
    if (LOCK.on) { up = false; dn = false; lf = false; rt = false; hb = false; }
    /* steering: the wheel winds on gradually and unwinds a little faster */
    var target = (lf ? 1 : 0) - (rt ? 1 : 0);
    var speed = Math.abs(car.vx);
    var rate = target === 0 ? 2.0 : car.sIn * target < 0 ? 2.6 : Math.abs(car.sIn) < 0.75 ? 1.0 : 1 - 0.6 * clamp((speed - 5) / 5, 0, 1);
    car.sIn += clamp(target - car.sIn, -rate * dt, rate * dt);
    /* when the tail steps out, the castor of the front wheels and the driver's hands turn them into the slide */
    var tail = speed > 3 && car.vx > 0 ? Math.atan2(car.vy - VEH.b * car.r, speed) : 0, over = clamp((tail - clamp(tail, -0.13, 0.13)) * 0.9, -0.5, 0.5);
    car.catchA += clamp(over - car.catchA, -1.6 * dt, 1.6 * dt);
    car.steer = clamp(car.sIn * steerLimit(speed) + car.catchA, -0.6, 0.6);
    var tst = Math.tan(car.steer); for (var wf = 0; wf < 2; wf++) car.sd[wf] = Math.atan(VEH.L * tst / (VEH.L - CORNER[wf][1] * tst));      /* the inner wheel turns further than the outer */
    /* pedals and gear selection (R engages when stopped and Brake is held) */
    var thrIn = 0, brkIn = 0;
    if (car.gear === -1) { if (dn) thrIn = 1; if (up) { if (car.vx < -0.3) brkIn = 1; else car.gear = 1; } }
    else { if (up) thrIn = 1; if (dn) { if (car.vx > 0.4) brkIn = 1; else if (!up) car.gear = -1; } }
    if (LOCK.on && Math.abs(car.vx) > 0.05) brkIn = 1;
    if (!car.engineOn || car.cut) thrIn = 0;
    /* ... and lifts off when the back wheels spin or the tail goes */
    car.foot = clamp(car.foot + (Math.abs(over) > 0.01 || car.wheelspin > 0.1 ? -2.5 : 0.8) * dt, 0.25, 1); thrIn *= car.foot;
    car.thr += clamp(thrIn - car.thr, -dt * 5, dt * 2.4);   /* v9: a heavier right foot (was 3.5 up) */
    /* no anti-lock here: the driver eases the pedal when a front wheel stops turning, and squeezes it on again when it rolls */
    car.ease = clamp(car.ease + (brkIn && speed > 2 && car.lockF ? -1.8 : 1) * dt, 0.4, 1);
    car.brk += clamp(brkIn * car.ease - car.brk, -dt * 8, dt * 3.5);
    car.brake = car.brk > 0.1 || hb;
    /* the ground under each wheel, sampled once per frame */
    var refY = car.yb - H0;
    for (var q = 0; q < 4; q++) {
      var cw = cornerWorld(q), gq = DBG.flat ? 0 : carGround(cw[0], cw[1], refY);
      car.sf[q] = DBG.flat ? 0 : G.surf;
      if (q === 0) { car.onRoad = DBG.flat || G.onRoad; car.edge = DBG.flat ? -1 : G.e; car.surf = DBG.flat ? 0 : G.surf; }
      car.gndV[q] = dt > 0 ? clamp((gq - car.gnd[q]) / dt, -12, 12) : 0;
      car.gnd[q] = gq;
    }
    var gF = (car.gnd[0] + car.gnd[1]) / 2, gR = (car.gnd[2] + car.gnd[3]) / 2, gL = (car.gnd[1] + car.gnd[3]) / 2, gRt = (car.gnd[0] + car.gnd[2]) / 2;
    var slopeX = (gF - gR) / VEH.L, slopeY = (gL - gRt) / (2 * VEH.tw);
    var m = VEH.m, g = 9.81, N = Math.max(8, Math.ceil(dt / 0.0025)), h = dt / N, MU = car.sf.map(gripMu);
    var rr = car.sf.map(function (k) { return k === 0 ? 0.013 : k === 1 ? 0.016 : 0.075; });
    car.grip += ((MU[0] + MU[1]) / 2 / MU0 - car.grip) * Math.min(1, dt * 4);
    /* put somewhere else, or set going, from outside: the wheels turn at the speed of the road */
    if (Math.abs(car.vx - car.vxEnd) > 0.5) for (q = 0; q < 4; q++) { car.w[q] = car.vx / VEH.rw; car.ta[q] = 0; car.Fz[q] = m * g * (q < 2 ? VEH.b : VEH.a) / VEH.L / 2; }
    car.slip = 0; car.wheelspin = 0; car.power = 0; car.skid = 0; car.lockF = false; car.slide[0] = car.slide[1] = car.slide[2] = car.slide[3] = 0;
    for (var st = 0; st < N; st++) {
      /* engine and gearbox (v10): a three-speed automatic behind a torque converter. The converter lets the
         engine run ahead of the wheels, more at low speed and full throttle (stall about 2,100 rpm), and
         multiplies torque while it slips. The engine has a flywheel, so revs climb and fall at a lazy pace.
         Shifts come early and take most of a second to engage, with the drive easing off while they do. */
      var gear = car.gear, ratio = (gear === -1 ? -VEH.ratios[0] : VEH.ratios[gear]) * VEH.fd;
      var Te = 0, Td = 0;
      if (car.shiftT > 0) {
        car.shiftT -= h;
        if (car.shiftT <= 0.35 && car._next) { car.gear = car._next; car._next = 0; gear = car.gear; ratio = VEH.ratios[gear] * VEH.fd; }
      }
      var turb = Math.abs((car.w[2] + car.w[3]) / 2 * ratio) * 60 / (2 * Math.PI);   /* converter output (turbine) rpm */
      if (car.engineOn) {
        var thr = car.thr * (gear > 0 ? clamp((VMAX + 0.2 - car.vx) / 0.5, 0, 1) : clamp((7 + car.vx) / 1.5, 0, 1));
        var stall = 850 + thr * 1250, slipRpm = (stall - 800) * clamp(1 - turb / 2600, 0, 1) + 60 + thr * 140;
        var want = Math.max(800 + thr * 300, turb + slipRpm);
        if (want > 4700) want = 4700;
        car.rpm += clamp(want - car.rpm, -1500 * h, 1100 * h);
        var sr = clamp(turb / Math.max(car.rpm, 1), 0, 1);                /* converter speed ratio */
        var tr = sr < 0.85 ? 2.0 - 1.0 * sr / 0.85 : 1.0;                    /* torque multiplication */
        var engT = thr * torqueAt(car.rpm) - (1 - thr) * (8 + car.rpm * 0.003);
        /* the converter only passes torque in proportion to how hard the engine is pushing it */
        var cpl = clamp((car.rpm - turb) / 180, -0.6, 1);
        Te = (engT > 0 ? engT * tr * clamp(0.25 + cpl, 0, 1) : engT * 0.6) + (thr < 0.05 && sr < 0.95 && gear > 0 ? 9 : 0) * clamp(1 - Math.abs(car.vx) / 3, 0, 1);   /* idle creep */
        if (car.shiftT > 0) Te *= 0.45;
        Td = Te * ratio * VEH.eff / 2;                                    /* an open differential: the same torque to both wheels */
        car.power = Math.max(car.power, engT * car.rpm * 2 * Math.PI / 60);
        if (gear > 0 && car.shiftT <= 0 && car.vx > 1) {
          var upAt = 1600 + thr * 2200, dnAt = 1000 + thr * 1100;          /* early, unhurried shifts; flat out it changes up at about 3,800 */
          var t2 = turb / VEH.ratios[gear] * (gear < 3 ? VEH.ratios[gear + 1] : 0);   /* turbine rpm in the next gear up */
          var tLow = gear > 1 ? turb / VEH.ratios[gear] * VEH.ratios[gear - 1] : 0;
          if (gear < 3 && turb > upAt && t2 > 1100) { car.shiftT = 0.8; car._next = gear + 1; }
          else if (gear > 1 && (turb < dnAt || (thr > 0.9 && tLow < 3600 && turb < 2400))) { car.shiftT = 0.7; car._next = gear - 1; }
        }
      } else { car.rpm = Math.max(0, car.rpm - h * 1500); }
      /* the four tyres */
      var FX = 0, FY = 0, MZ = 0, fyF = 0, fyR = 0, sv = car.vx > 0.05 ? 1 : car.vx < -0.05 ? -1 : 0;
      for (q = 0; q < 4; q++) {
        var fr = q < 2, xq = CORNER[q][0], lq = CORNER[q][1], Fz = car.airborne ? 0 : car.Fz[q];
        var ds = fr ? car.sd[q] : VEH.rollSteer * (car.roll - slopeY), cd = Math.cos(ds), sd = Math.sin(ds);
        var ux = car.vx - car.r * lq, uy = car.vy + car.r * xq, lon = cd * ux + sd * uy, lat = -sd * ux + cd * uy, al = Math.abs(lon), ref = Math.max(al, 1.5);
        car.ta[q] += (lat / ref - car.ta[q]) * Math.min(1, h * (al / VEH.relax + 60 * clamp(1 - al / 8, 0, 1)));
        var muq = MU[q] * clamp(1 - VEH.load * (Fz / (m * g / 4) - 1), 0.6, 1.15);
        var sx = (car.w[q] * VEH.rw - lon) / ref / VEH.kp, sy = -car.ta[q] / (fr ? VEH.apF : VEH.apR), sc = Math.hypot(sx, sy);
        var per = sc > 1e-4 ? muq * Fz * tyreCurve(sc) / sc : muq * Fz * 3.13, Fx = per * sx, Fy = per * sy;      /* newtons for each unit of slip */
        /* the wheel's own turning: drive, tyre and brake. The tyre's part is taken at the end of the step, which keeps it steady however small the wheel's inertia */
        var J = (fr ? VEH.Jf : VEH.Jr) + h * per * VEH.rw * VEH.rw / (ref * VEH.kp);
        var w1 = car.w[q] + h * ((fr ? 0 : Td) - Fx * VEH.rw) / J;
        var Tb = (car.brk * VEH.brake * (fr ? VEH.bias : 1 - VEH.bias) / 2) * VEH.rw + (hb && !fr ? VEH.hand : 0), dw = h * Tb / J;
        car.w[q] = Math.abs(w1) <= dw ? 0 : w1 - (w1 > 0 ? dw : -dw);
        Fx -= rr[q] * Fz * sv;
        var X = Fx * cd - Fy * sd, Y = Fx * sd + Fy * cd;
        FX += X; FY += Y; MZ += xq * Y - lq * X; if (fr) fyF += Y; else fyR += Y;
        /* how hard it is working, for the marks and the noise: bitumen squeals, less when wet; grass does not */
        if (fr && sx < -1.6 && car.brk > 0.05) car.lockF = true;
        if (Fz > 300) {
          car.slide[q] = Math.max(car.slide[q], sc);
          if (car.sf[q] < 2) { var loud = (1 - 0.6 * LIT.uWet.value) * clamp(Math.hypot(ux, uy) / 6, 0, 1); car.skid = Math.max(car.skid, clamp((sc - 0.2) * 0.7, 0, 1) * loud); }
          if (sc > 1.25) car.slip = Math.max(car.slip, Math.min(1, (sc - 1.25) * 0.3) * (car.sf[q] < 2 ? 1 : 0));
          if (!fr && Td * sx > 0) car.wheelspin = Math.max(car.wheelspin, clamp(Math.abs(sx) * VEH.kp - 0.15, 0, 2));
        }
      }
      var drag = 0.47 * car.vx * Math.abs(car.vx);
      var ax = (FX - drag) / m - g * slopeX, ay = FY / m + g * slopeY;
      car.vx += (ax + car.vy * car.r) * h;
      car.vy += (ay - car.vx * car.r) * h;
      car.r += MZ / VEH.Iz * h;
      /* holding still: no creep when braked or idling at a standstill on the flat */
      if (Math.abs(car.vx) < 0.15 && Math.abs(car.vy) < 0.15 && (car.brk > 0.3 || hb || (car.thr < 0.05 && Math.abs(slopeX) < 0.04))) { car.vx = 0; car.vy *= 0.5; car.r *= 0.5; car.w[0] = car.w[1] = car.w[2] = car.w[3] = 0; }
      car.ax += (ax - car.ax) * Math.min(1, h * 12); car.ay += (ay - car.ay) * Math.min(1, h * 12);
      var c = Math.cos(car.h), s = Math.sin(car.h);
      car.x += (car.vx * c - car.vy * s) * h;
      car.z += (-car.vx * s - car.vy * c) * h;
      car.h += car.r * h;
      /* suspension: four springs and dampers against the road under each wheel */
      var sumF = 0, mP = 0, mR = 0, nGround = 0;
      var CO = car.comp, DC = [0, 0, 0, 0];
      for (q = 0; q < 4; q++) {
        var xi = CORNER[q][0], li = CORNER[q][1];
        CO[q] = (car.gnd[q] + H0) - (car.yb + car.pitch * xi + car.roll * li);
        DC[q] = car.gndV[q] - (car.vyb + car.vpitch * xi + car.vroll * li);
      }
      for (q = 0; q < 4; q++) {
        /* each end is sprung for bounce (both wheels together) and for roll (one against the other) */
        var front = q < 2, o = q ^ 1, kr = front ? VEH.rollF : VEH.rollR, comp = CO[q], side = comp - CO[o], dside = DC[q] - DC[o];
        var Fs = m * g * (front ? VEH.b : VEH.a) / VEH.L / 2;
        var F = Fs + (front ? VEH.kF : VEH.kR) * (comp + (kr - 1) * side / 2) + (front ? VEH.cF : VEH.cR) * (DC[q] + (kr - 1) * dside / 2);
        if (comp > 0.075) F += 160000 * (comp - 0.075);
        if (comp < -0.11) F = 0;
        F = Math.max(0, F);
        if (F > 0) nGround++;
        car.F[q] = F;
        sumF += F; mP += F * CORNER[q][0]; mR += F * CORNER[q][1];
        /* the part of the cornering load that goes straight through the axle, not through the springs */
        var thru = (front ? fyF * VEH.rcF : fyR * VEH.rcR) / (2 * VEH.tw) * (CORNER[q][1] > 0 ? -1 : 1);
        car.Fz[q] += (Math.max(0, F > 0 ? F + thru : 0) - car.Fz[q]) * Math.min(1, h * 40);
      }
      car.airborne = nGround === 0;
      car.vyb += (sumF / m - g) * h;
      car.vpitch += (mP + FX * VEH.h) / VEH.Ip * h - car.vpitch * 0.6 * h;
      car.vroll += (mR + fyF * (VEH.h - VEH.rcF) + fyR * (VEH.h - VEH.rcR)) / VEH.Ir * h - car.vroll * 0.6 * h;
      car.yb += car.vyb * h; car.pitch += car.vpitch * h; car.roll += car.vroll * h;
      /* the body sits relative to the road's own slope; keep the angles sane */
      car.pitch = clamp(car.pitch, slopeX - 0.12, slopeX + 0.12); car.roll = clamp(car.roll, slopeY - 0.12, slopeY + 0.12);
    }
    /* never sink through the road */
    /* measured at each wheel, on the tilted body: on a steep hill the uphill wheels are well above the middle of the car */
    var minY = -1e9, gv = car.vx * slopeX;      /* how fast the road itself climbs or drops under the car */
    for (q = 0; q < 4; q++) minY = Math.max(minY, car.gnd[q] + H0 - 0.16 - car.pitch * CORNER[q][0] - car.roll * CORNER[q][1]);
    if (car.yb < minY) { car.yb = minY; if (car.vyb < gv) car.vyb = gv; }
    car.v = car.vx;
    var r = Math.hypot(car.x, car.z);
    if (r > RADIUS - 60) { car.x *= (RADIUS - 60) / r; car.z *= (RADIUS - 60) / r; car.vx *= 0.9; }
    if (!DBG.flat) collide(dt);
    car.vxEnd = car.vx;
    if (!DBG.flat && car.yb - H0 < -0.6 || Math.min(car.gnd[0], car.gnd[1]) < -0.8) placeOnRoad(car.x, car.z);
    /* fuel: brake specific consumption from the engine's power, plus idle */
    var pkw = Math.max(0, car.power) / 1000, load = clamp(pkw / 66, 0, 1);
    var gps = car.engineOn ? (0.22 + (260 + 260 * (1 - load) * (1 - load)) * pkw / 3600) : 0;
    car.fuelRate = gps / 740 * fuelFactor;
    /* place the model: its origin is under the CG by CGX, at road level */
    var c2 = Math.cos(car.h), s2 = Math.sin(car.h);
    car.y = car.yb - H0;
    carG.position.set(car.x - c2 * CGX, car.y, car.z + s2 * CGX);
    carG.rotation.set(car.roll, car.h, car.pitch);
    for (q = 0; q < 4; q++) {
      var w = sigma.wheels[q];
      car.spin[q] -= car.w[q] * VEH.rw / sigma.tyreR * dt;
      w.position.y = sigma.tyreR + clamp(car.comp[q], -0.11, 0.09);
      w.rotation.set(0, q < 2 ? car.sd[q] : 0, car.spin[q]);
    }
    if (steerWheel) steerWheel.rotation.z = -car.steer * 14;
    tyreMarks();
  }

  /* ==========================================================
     COLLISIONS: buildings and street fixtures (as footprints), and other cars (as boxes). Not pedestrians.
     ========================================================== */
  var CAR_F = 2.15 - CGX, CAR_R = -2.15 - CGX, CAR_W = 0.84;
  var CPTS = [[CAR_F, -0.78], [CAR_F, 0.78], [CAR_F + 0.05, 0], [CAR_R, -0.78], [CAR_R, 0.78], [CAR_R - 0.05, 0],
              [0.9, -CAR_W], [0.9, CAR_W], [-0.3, -CAR_W], [-0.3, CAR_W], [-1.5, -CAR_W], [-1.5, CAR_W]];
  var collCache = new Map(), STATIC_COLL = new Map();
  function addStaticCollider(pts) {
    var cx = 0, cz = 0; pts.forEach(function (p) { cx += p[0]; cz += p[1]; }); cx /= pts.length; cz /= pts.length;
    var k = clamp(((cz + HALF) / 256) | 0, 0, 239) * 240 + clamp(((cx + HALF) / 256) | 0, 0, 239);
    if (!STATIC_COLL.has(k)) STATIC_COLL.set(k, []);
    STATIC_COLL.get(k).push(makePoly(pts));
  }
  function makePoly(pts) {
    var o = { pts: pts, x0: 1e9, x1: -1e9, z0: 1e9, z1: -1e9 };
    pts.forEach(function (p) { o.x0 = Math.min(o.x0, p[0]); o.x1 = Math.max(o.x1, p[0]); o.z0 = Math.min(o.z0, p[1]); o.z1 = Math.max(o.z1, p[1]); });
    return o;
  }
  function tileColliders(jx, jz) {
    var t = jz * 240 + jx, c = collCache.get(t);
    if (c) return c;
    c = [];
    if (BLD && jx >= 0 && jz >= 0 && jx < 240 && jz < 240) {
      var ox = -HALF + jx * 256, oz = -HALF + jz * 256;
      for (var b = BLD.TS[t]; b < BLD.TS[t + 1]; b++) {
        if (BLD_SKIP.has(b) || (BLD.OFF && BLD.OFF[b])) continue;
        var n = BLD.BN[b], off = BLD.BO[b], pts = [];
        for (var i = 0; i < n; i++) pts.push([ox + BLD.V[off + i * 2] / 10, oz + BLD.V[off + i * 2 + 1] / 10]);
        var pl = makePoly(pts); pl.top = demH(pts[0][0], pts[0][1]) + BLD.BH[b] / 10 + 4; pl.awn = BLD.BS[b] === 7 || BLD.BS[b] === 8; c.push(pl);
      }
    }
    (STATIC_COLL.get(t) || []).forEach(function (p) { c.push(p); });
    /* the walls of a bridge: solid from their inner face outwards, for cars on that deck only */
    if (SRF && jx >= 0 && jz >= 0 && jx < 240 && jz < 240) deckWalls(t).forEach(function (w) { var pl = makePoly([[w[0], w[1]], [w[2], w[3]], [w[2] - w[4] * 1.3, w[3] - w[5] * 1.3], [w[0] - w[4] * 1.3, w[1] - w[5] * 1.3]]); pl.at = w[6]; pl.top = w[6] + 1; c.push(pl); });
    if (collCache.size > 80) collCache.delete(collCache.keys().next().value);
    collCache.set(t, c);
    return c;
  }
  function closestOnPoly(pts, x, z) {
    var best = 1e18, bx = 0, bz = 0;
    for (var i = 0, j = pts.length - 1; i < pts.length; j = i++) {
      var ax = pts[j][0], az = pts[j][1], dx = pts[i][0] - ax, dz = pts[i][1] - az;
      var t = clamp(((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1), 0, 1), px = ax + dx * t, pz = az + dz * t, d = (px - x) * (px - x) + (pz - z) * (pz - z);
      if (d < best) { best = d; bx = px; bz = pz; }
    }
    return [bx, bz, Math.sqrt(best)];
  }
  function applyImpulse(nx, nz, px, pz, e) {
    var c = Math.cos(car.h), s = Math.sin(car.h);
    var Vx = car.vx * c - car.vy * s, Vz = -car.vx * s - car.vy * c;
    var dx = px - car.x, dz = pz - car.z, perpx = dz, perpz = -dx;
    var vpx = Vx + car.r * perpx, vpz = Vz + car.r * perpz, vn = vpx * nx + vpz * nz;
    if (vn >= 0) return 0;
    var pn = perpx * nx + perpz * nz, j = -(1 + e) * vn / (1 / VEH.m + pn * pn / VEH.Iz);
    Vx += j * nx / VEH.m; Vz += j * nz / VEH.m; car.r += j * pn / VEH.Iz;
    /* scrub some of the sliding speed along the wall */
    var tx = -nz, tz = nx, vt = Vx * tx + Vz * tz; Vx -= tx * vt * 0.25; Vz -= tz * vt * 0.25;
    car.vx = Vx * c - Vz * s; car.vy = -Vx * s - Vz * c;
    car.impact = Math.max(car.impact, -vn);
    return -vn;
  }
  function collide(dt) {
    car.impact = Math.max(0, car.impact - dt * 4);
    var c = Math.cos(car.h), s = Math.sin(car.h);
    for (var iter = 0; iter < 3; iter++) {
      var bestD = 0, bnx = 0, bnz = 0, bpx = 0, bpz = 0;
      var wp = CPTS.map(function (p) { return [car.x + c * p[0] - s * p[1], car.z - s * p[0] - c * p[1]]; });
      var minx = car.x - 2.6, maxx = car.x + 2.6, minz = car.z - 2.6, maxz = car.z + 2.6;
      var tx0 = clamp(((minx + HALF) / 256) | 0, 0, 239), tx1 = clamp(((maxx + HALF) / 256) | 0, 0, 239), tz0 = clamp(((minz + HALF) / 256) | 0, 0, 239), tz1 = clamp(((maxz + HALF) / 256) | 0, 0, 239);
      for (var tz = tz0; tz <= tz1; tz++) for (var tx = tx0; tx <= tx1; tx++) {
        var list = tileColliders(tx, tz);
        for (var k = 0; k < list.length; k++) {
          var P = list[k];
          if (P.x1 < minx || P.x0 > maxx || P.z1 < minz || P.z0 > maxz || P.at !== undefined && Math.abs(P.at - car.y) > 2.2) continue;
          for (var q = 0; q < wp.length; q++) {
            if (!pip(P.pts, wp[q][0], wp[q][1])) continue;
            var cp = closestOnPoly(P.pts, wp[q][0], wp[q][1]);
            if (cp[2] > bestD) { bestD = cp[2]; bnx = (cp[0] - wp[q][0]) / (cp[2] || 1); bnz = (cp[1] - wp[q][1]) / (cp[2] || 1); bpx = wp[q][0]; bpz = wp[q][1]; }
          }
          /* corners of the obstacle poking into the car */
          for (q = 0; q < P.pts.length; q++) {
            var rx = P.pts[q][0] - car.x, rz = P.pts[q][1] - car.z, lx = rx * c - rz * s, lz = -(rx * s + rz * c);
            if (lx > CAR_R && lx < CAR_F && Math.abs(lz) < CAR_W) {
              var df = CAR_F - lx, dr = lx - CAR_R, ds = CAR_W - Math.abs(lz), m = Math.min(df, dr, ds), nlx = 0, nlz = 0;
              if (m === df) nlx = -1; else if (m === dr) nlx = 1; else nlz = lz > 0 ? -1 : 1;
              if (m > bestD) { bestD = m; bnx = nlx * c - nlz * s; bnz = -nlx * s - nlz * c; bpx = P.pts[q][0]; bpz = P.pts[q][1]; }
            }
          }
        }
      }
      /* other cars: oriented boxes */
      for (var oi = 0; oi < others.length; oi++) {
        var o = others[oi];
        if (o.i < 0 || Math.abs(o.x - car.x) > 9 || Math.abs(o.z - car.z) > 9) continue;
        var T = TYPES[o.type], res = satBoxes(car.x + c * (CAR_F + CAR_R) / 2, car.z - s * (CAR_F + CAR_R) / 2, car.h, (CAR_F - CAR_R) / 2, CAR_W, o.x, o.z, o.h, T.L / 2, T.W / 2);
        if (res && res[0] > bestD) { bestD = res[0]; bnx = res[1]; bnz = res[2]; bpx = car.x + bnx * -1.2; bpz = car.z + bnz * -1.2; o.stun = 2.5; o.v *= 0.3; }
      }
      for (tz = tz0; tz <= tz1; tz++) for (tx = tx0; tx <= tx1; tx++) {
        var lot = PARKED.get(tz * 240 + tx); if (!lot) continue;
        lot.forEach(function (o) {
          if (Math.abs(o.x - car.x) > 6 || Math.abs(o.z - car.z) > 6) return;
          var T = TYPES[o.type], res = satBoxes(car.x + c * (CAR_F + CAR_R) / 2, car.z - s * (CAR_F + CAR_R) / 2, car.h, (CAR_F - CAR_R) / 2, CAR_W, o.x, o.z, o.h, T.L / 2, T.W / 2);
          if (res && res[0] > bestD) { bestD = res[0]; bnx = res[1]; bnz = res[2]; bpx = car.x + bnx * -1.2; bpz = car.z + bnz * -1.2; }
        });
      }
      if (bestD <= 0.001) break;
      car.x += bnx * (bestD + 0.01); car.z += bnz * (bestD + 0.01);
      applyImpulse(bnx, bnz, bpx, bpz, 0.12);   /* v8: a little less bounce back (was 0.18) */
    }
  }
  /* separating axis test for two rectangles; returns [depth, nx, nz] pushing box A out of box B */
  function satBoxes(ax, az, ah, ahl, ahw, bx, bz, bh, bhl, bhw) {
    var axes = [[Math.cos(ah), -Math.sin(ah)], [Math.sin(ah), Math.cos(ah)], [Math.cos(bh), -Math.sin(bh)], [Math.sin(bh), Math.cos(bh)]];
    var dx = ax - bx, dz = az - bz, best = 1e9, bnx = 0, bnz = 0;
    for (var i = 0; i < 4; i++) {
      var nx = axes[i][0], nz = axes[i][1];
      var ra = ahl * Math.abs(axes[0][0] * nx + axes[0][1] * nz) + ahw * Math.abs(axes[1][0] * nx + axes[1][1] * nz);
      var rb = bhl * Math.abs(axes[2][0] * nx + axes[2][1] * nz) + bhw * Math.abs(axes[3][0] * nx + axes[3][1] * nz);
      var dist = dx * nx + dz * nz, over = ra + rb - Math.abs(dist);
      if (over <= 0) return null;
      if (over < best) { best = over; var sg = dist < 0 ? -1 : 1; bnx = nx * sg; bnz = nz * sg; }
    }
    return [best, bnx, bnz];
  }
  /* a steering wheel with spokes, so turning it shows */
  var steerWheel = null;
  (function () {
    if (sigma.sw) sigma.sw.visible = false;
    var outer = new THREE.Group(); outer.position.set(0.47, 0.885 + sigma.cab, 0.37); outer.rotation.set(0, Math.PI / 2, 0); outer.rotateX(0.42);
    var inner = new THREE.Group(); outer.add(inner);
    var mat = new THREE.MeshStandardMaterial({ color: C('#1a1714'), roughness: 0.6 }), metal = new THREE.MeshStandardMaterial({ color: C('#9a9ea1'), roughness: 0.55, metalness: 0.8 });
    inner.add(new THREE.Mesh(new THREE.TorusGeometry(0.185, 0.0155, 18, 96), mat));
    [0, 2.2, -2.2].forEach(function (a) { var sp = new THREE.Mesh(new THREE.BoxGeometry(0.17, 0.022, 0.012), metal); sp.position.set(Math.cos(a - Math.PI / 2) * 0.09, Math.sin(a - Math.PI / 2) * 0.09, 0); sp.rotation.z = a - Math.PI / 2; inner.add(sp); });
    var hub = new THREE.Mesh(new THREE.LatheGeometry([[0, 0.026], [0.03, 0.024], [0.048, 0.016], [0.056, 0.004], [0.057, -0.018]].reverse().map(function (q) { return new THREE.Vector2(q[0], q[1]); }), 32), mat); hub.rotation.x = -Math.PI / 2; inner.add(hub);
    carG.add(noProbe(outer)); steerWheel = inner;
  })();

  /* ==========================================================
     ERA TRAFFIC: the vehicles are listed in d1_fleet.js and built by d0_models.js. One instanced mesh per kind draws them
     all, each in its own paint and with its own number plate.
     ========================================================== */
  var PAL70 = ['#c9a227', '#6b7f3a', '#c4561d', '#5a3a24', '#e8dcb8', '#7fa7c9', '#eeeae0', '#d4a81c', '#6e1f24', '#2f4d36', '#a32b23', '#c2ad86', '#2f6e6a', '#4d3a5c', '#9cb43c', '#3c4f7a', '#b98a5a', '#d9d2c0', '#7a2f1c', '#e07a2a'].map(C);
  var PAL80 = ['#b9bcbe', '#7d1d22', '#1f2c44', '#eeeeea', '#3a3d40', '#8a6a4a', '#4a5a3a', '#c8bfa8', '#9aa6b2', '#5c1f2a', '#24412e', '#d8d4cc'].map(C);
  var carMat = litMaterial(new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: 0.4, metalness: 0.1, clearcoat: 1, clearcoatRoughness: 0.1, envMapIntensity: 1, side: THREE.DoubleSide }), {
    key: 'eracar', vhead: '#define uSeed aSeed\nattribute float glow; attribute float aPaint; attribute float aSeed; attribute vec2 aRM; attribute vec2 aPic; varying vec2 vPic; varying float vGlow; varying float vCoat; varying vec2 vRM;\n', vmain: 'vGlow = glow; vRM = aRM; vCoat = step(0.9, aPaint); ' + CAR_PIC_GLSL,
    uniforms: { uCarPics: { value: picture(1024, 1024, drawCarAtlas, 8) } },
    fhead: 'uniform sampler2D uCarPics; varying vec2 vPic; varying float vGlow; varying float vCoat; varying vec2 vRM;\n', spec: 'material.clearcoat *= vCoat;',
    color: 'vec4 carPic = texture2D(uCarPics, vPic); if (vPic.x > -0.5) { if (carPic.a < 0.4) discard; diffuseColor.rgb *= carPic.rgb; } diffuseColor.rgb *= 1.0 - 0.1 * uWet; if (!gl_FrontFacing) diffuseColor.rgb *= 0.12;',
    rough: 'roughnessFactor = vRM.x; metalnessFactor = vRM.y;',
    pre: 'gl_FragColor.rgb += (vGlow > 0.5 && vGlow < 1.5 ? vec3(1.0, 0.9, 0.7) * 3.0 : vGlow > 1.5 && vGlow < 2.5 ? vec3(1.6, 0.05, 0.03) : vGlow > 2.5 ? vec3(1.2, 0.6, 0.05) * 0.8 : vec3(0.0)) * uNight;'
  });
  (function () {
    var prev = carMat.onBeforeCompile;
    carMat.onBeforeCompile = function (sh) {
      prev(sh);
      sh.vertexShader = sh.vertexShader.replace('#include <color_vertex>', [
        '#ifdef USE_COLOR', ' vColor = vec4(color, 1.0);', '#endif',
        '#ifdef USE_INSTANCING_COLOR', ' vColor.rgb = mix(color, color * instanceColor.rgb, aPaint);', '#endif'
      ].join('\n'));
    };
  })();
  var TRAFFIC = 140, others = [], typeMeshes = [], typeW = [];
  /* glass: tinted, a little see-through, and glossy enough to pick up the sky */
  var carGlassMat = litMaterial(new THREE.MeshPhysicalMaterial({ color: C('#1c272c'), roughness: 0.03, metalness: 0, ior: 1.75, transparent: true, opacity: 0.45, depthWrite: false, premultipliedAlpha: true, side: THREE.DoubleSide, envMapIntensity: 1 }), { key: 'carglass', glass: true });
  TYPES.forEach(function (T, ti) {
    /* two levels of detail: the full body near the camera, and further off a light one with its windows painted on */
    var geoF = buildTrafficModel(T, true), geo = buildTrafficModel(T, false);
    T.lamps = T.lamps3;
    var maxN = T.bus ? 6 : T.truck ? 8 : 40;
    function inst(g, mat, n, shadow) {
      var m = new THREE.InstancedMesh(g, mat, n);
      if (mat === carMat) for (var q = 0; q < n; q++) m.setColorAt(q, PAL70[0]);
      m.count = 0; m.frustumCulled = false; m.castShadow = shadow; m.receiveShadow = shadow && mat === carMat;
      if (mat !== carMat) m.renderOrder = 3; else g.setAttribute('aSeed', new THREE.InstancedBufferAttribute(new Float32Array(n), 1));
      scene.add(m); return m;
    }
    typeMeshes.push({ T: T, paint: inst(geo.body, carMat, maxN, true), glass: inst(geo.glass, carGlassMat, maxN, false),
                      paintF: inst(geoF.body, carMat, maxN, false), max: maxN, used: 0, usedF: 0 });
    typeW.push(T.w);
  });
  /* the people driving the nearer ones (parked cars are empty) */
  var DRIVERS = 48, SHIRTS = ['#e9e2cf', '#8a5a34', '#c9772b', '#4f6b7d', '#7c2f2a', '#5f6b3a', '#d8c48a', '#333d4a'].map(C), driverMesh = (function () {
    var g = buildTrafficDriver(), m = new THREE.InstancedMesh(g, carMat, DRIVERS); g.setAttribute('aSeed', new THREE.InstancedBufferAttribute(new Float32Array(DRIVERS), 1));
    for (var q = 0; q < DRIVERS; q++) m.setColorAt(q, SHIRTS[0]); m.count = 0; m.frustumCulled = false; scene.add(m); return m;
  })(), seatM = new THREE.Matrix4();
  function pickType(rnd) {
    var tot = typeW.reduce(function (a, b) { return a + b; }, 0), r = rnd * tot;
    for (var i = 0; i < typeW.length; i++) { r -= typeW[i]; if (r <= 0) return i; }
    return 0;
  }
  function vehColour(T, k) {
    if (T.taxi) return C('#f1efe8');
    if (T.bus) return C('#b98420');      /* the new livery of 1978: rolled gold under cream */
    if (T.truck) return [C('#e9e6dc'), C('#c43a24'), C('#2f4d6a'), C('#d4a81c')][k % 4];
    var pal = T.era >= 78 ? PAL80 : PAL70; return pal[k % pal.length];
  }
  for (var oi = 0; oi < TRAFFIC; oi++) {
    var tix = pickType(hash(oi, 77, 1));
    others.push({ type: tix, i: -1, e: -1, s: 0, dir: 1, v: 0, lane: 0, was: -1, lat: 0, p: 0, on: false, way: null, en: null, tl: null, wait: 0, still: 0, held: false, pass: 0, k: 0.86 + 0.2 * hash(oi, 5, 5), x: 0, z: 0, y: 0, h: 0, pitch: 0,
                  col: vehColour(TYPES[tix], (oi * 7 + 3) | 0), braking: false, stun: 0, bob: hash(oi, 3, 9) * 6 });
  }
  /* who drives where is in d_traffic.js; this draws them, and the cars parked in the driveways */
  function drawTraffic(dt) {
    var q, o;
    typeMeshes.forEach(function (tm) { tm.used = 0; tm.usedF = 0; }); nearCars.length = 0;
    var nb = 0, nd = 0;
    for (q = 0; q < others.length; q++) {
      o = others[q];
      if (o.i < 0) continue;
      if (o.dbl) { o.slot = 0; blobAt(nb++, o.x, o.y, o.z, o.h, 2.7, 1.15); continue; }      /* n_weird.js draws this one */
      var tmz = typeMeshes[o.type], near = Math.hypot(o.x - camera.position.x, o.z - camera.position.z) < 75;
      if (near ? tmz.used >= tmz.max : tmz.usedF >= tmz.max) continue;
      o.bob += dt * (1 + o.v * 0.4);
      qtmp.setFromEuler(eTmp.set(Math.sin(o.bob * 1.7) * 0.004 * Math.min(1, o.v / 5), o.h, o.pitch, 'YZX'));
      mtmp.compose(vtmp.set(o.x, o.y + Math.sin(o.bob * 2.3) * 0.006, o.z), qtmp, stmp);
      if (near && nd < DRIVERS) { var st = tmz.T.seat; driverMesh.setMatrixAt(nd, seatM.makeTranslation(st[0], st[1], st[2]).premultiply(mtmp)); driverMesh.setColorAt(nd, SHIRTS[q % SHIRTS.length]); nd++; }
      if (near) { tmz.paint.setMatrixAt(tmz.used, mtmp); tmz.glass.setMatrixAt(tmz.used, mtmp); tmz.paint.setColorAt(tmz.used, o.col); tmz.paint.geometry.attributes.aSeed.array[tmz.used] = q; o.slot = tmz.used; tmz.used++; nearCars.push([(o.x - camera.position.x) * (o.x - camera.position.x) + (o.z - camera.position.z) * (o.z - camera.position.z), o, mtmp.clone()]); }
      else { tmz.paintF.setMatrixAt(tmz.usedF, mtmp); tmz.paintF.setColorAt(tmz.usedF, o.col); tmz.paintF.geometry.attributes.aSeed.array[tmz.usedF] = q; o.slot = tmz.usedF; tmz.usedF++; }
      blobAt(nb++, o.x, o.y, o.z, o.h, TYPES[o.type].L * 0.62, TYPES[o.type].W * 0.7);
    }
    /* parked cars in the driveways around */
    var pcx = ((camera.position.x + HALF) / 256) | 0, pcz = ((camera.position.z + HALF) / 256) | 0;
    for (var pz0 = pcz - 1; pz0 <= pcz + 1; pz0++) for (var px0 = pcx - 1; px0 <= pcx + 1; px0++) {
      var lot = PARKED.get(pz0 * 240 + px0); if (!lot) continue;
      lot.forEach(function (o) {
        var d = Math.hypot(o.x - camera.position.x, o.z - camera.position.z), tm = typeMeshes[o.type], nr = d < 60; if (d > 230) return;
        if (nr ? tm.used >= tm.max : tm.usedF >= tm.max) return;
        qtmp.setFromEuler(eTmp.set(0, o.h, o.pitch, 'YZX')); mtmp.compose(vtmp.set(o.x, o.y, o.z), qtmp, stmp);
        if (nr) { tm.paint.setMatrixAt(tm.used, mtmp); tm.glass.setMatrixAt(tm.used, mtmp); tm.paint.setColorAt(tm.used, o.col); tm.paint.geometry.attributes.aSeed.array[tm.used] = o.seed; tm.used++; blobAt(nb++, o.x, o.y, o.z, o.h, TYPES[o.type].L * 0.62, TYPES[o.type].W * 0.7); }
        else { tm.paintF.setMatrixAt(tm.usedF, mtmp); tm.paintF.setColorAt(tm.usedF, o.col); tm.paintF.geometry.attributes.aSeed.array[tm.usedF] = o.seed; tm.usedF++; }
      });
    }
    typeMeshes.forEach(function (tm) {
      tm.paint.visible = tm.glass.visible = tm.used > 0; tm.paintF.visible = tm.usedF > 0; tm.paint.geometry.attributes.aSeed.needsUpdate = tm.paintF.geometry.attributes.aSeed.needsUpdate = true; tm.paint.count = tm.used; tm.paint.instanceMatrix.needsUpdate = true;
      tm.glass.count = tm.used; tm.glass.instanceMatrix.needsUpdate = true;
      if (tm.paint.instanceColor) tm.paint.instanceColor.needsUpdate = true;
      tm.paintF.count = tm.usedF; tm.paintF.instanceMatrix.needsUpdate = true;
      if (tm.paintF.instanceColor) tm.paintF.instanceColor.needsUpdate = true;
    });
    driverMesh.count = nd; driverMesh.visible = nd > 0; driverMesh.instanceMatrix.needsUpdate = driverMesh.instanceColor.needsUpdate = true;
    blobUsed.cars = nb;
    /* the nearest cars tell the picture how they move, and light the road with their own headlights */
    nearCars.sort(function (a, b) { return a[0] - b[0]; });
  }
  var nearCars = [];
  function carsToView() {
    var n = 0, P = GU.uBeamP.value, D = GU.uBeamD.value, on = LIT.uNight.value > 0.05;
    for (var q = 0; q < nearCars.length; q++) {
      var o = nearCars[q][1], T = TYPES[o.type]; if (q < 11) mover(o, nearCars[q][2], T.L / 2 + 0.12, (T.top || T.H) / 2 + 0.2, T.W / 2 + 0.15, (T.top || T.H) / 2);
      if (on && n < NBEAM && nearCars[q][0] < 70 * 70 && T.lamps) { var c = Math.cos(o.h), s = Math.sin(o.h); P.set([o.x + c * T.lamps.fx, o.y + T.lamps.y, o.z - s * T.lamps.fx, 700 * LIT.uNight.value], n * 4); lp.set(c, -0.06, -s).normalize(); D.set([lp.x, lp.y, lp.z, 0], n * 4); n++; }
    }
    GU.uLampN.value[1] = n;
  }
  var eTmp = new THREE.Euler();

  /* soft contact shadows under traffic and pedestrians */
  var BLOBS = 600, blobUsed = { cars: 0, peds: 0 };
  var blobMesh = (function () {
    var t = picture(64, 64, function (g) {
      var gr = g.createRadialGradient(32, 32, 4, 32, 32, 32);
      gr.addColorStop(0, 'rgba(0,0,0,0.65)'); gr.addColorStop(0.6, 'rgba(0,0,0,0.35)'); gr.addColorStop(1, 'rgba(0,0,0,0)');
      g.fillStyle = gr; g.fillRect(0, 0, 64, 64);
    });
    t.colorSpace = THREE.NoColorSpace;
    var geo = new THREE.PlaneGeometry(1, 1); geo.rotateX(-Math.PI / 2);
    var m = new THREE.InstancedMesh(geo, new THREE.MeshBasicMaterial({ map: t, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -6, polygonOffsetUnits: -6, color: 0x000000 }), BLOBS);
    m.count = 0; m.frustumCulled = false; m.renderOrder = 2; scene.add(m);
    return m;
  })();
  function blobAt(k, x, y, z, h, sx, sz) {
    if (k >= BLOBS) return;
    qtmp.setFromAxisAngle(yAxis, h);
    mtmp.compose(vtmp.set(x, y + 0.03, z), qtmp, stmp.set(sx * 2, 1, sz * 2)); stmp.set(1, 1, 1);
    blobMesh.setMatrixAt(k, mtmp);
  }
  function finishBlobs() { blobMesh.count = Math.min(BLOBS, blobUsed.cars + blobUsed.peds); blobMesh.instanceMatrix.needsUpdate = true; }

  /* night glows for every car lamp (and the Sigma's), one point cloud */
  var CARGLOW_N = (TRAFFIC + 1) * 4;
  var cgPos = new Float32Array(CARGLOW_N * 3), cgCol = new Float32Array(CARGLOW_N * 3), cgSize = new Float32Array(CARGLOW_N);
  var cgGeo = new THREE.BufferGeometry();
  cgGeo.setAttribute('position', new THREE.BufferAttribute(cgPos, 3));
  cgGeo.setAttribute('color', new THREE.BufferAttribute(cgCol, 3));
  cgGeo.setAttribute('size', new THREE.BufferAttribute(cgSize, 1));
  var carGlow = new THREE.Points(cgGeo, glowMat); carGlow.frustumCulled = false; carGlow.renderOrder = 9; scene.add(carGlow);
  var lp = new THREE.Vector3();
  function updateCarGlows() {
    var n = 0;
    function put(x, y, z, r, g, b, s) { cgPos[n * 3] = x; cgPos[n * 3 + 1] = y; cgPos[n * 3 + 2] = z; cgCol[n * 3] = r; cgCol[n * 3 + 1] = g; cgCol[n * 3 + 2] = b; cgSize[n] = s; n++; }
    if (LIT.uNight.value > 0.01) {
      for (var q = 0; q < others.length; q++) {
        var o = others[q];
        if (o.i < 0 || o.slot === undefined) continue;
        var Lm = TYPES[o.type].lamps, c = Math.cos(o.h), s = Math.sin(o.h);
        for (var sd = -1; sd <= 1; sd += 2) {
          var lx = -s * Lm.w * sd, lz = -c * Lm.w * sd;
          put(o.x + c * Lm.fx + lx, o.y + Lm.y, o.z - s * Lm.fx + lz, 1.0, 0.86, 0.6, 1.3);
          var br = o.braking ? 1.0 : 0.45;
          var rlx = -s * (Lm.w2 || Lm.w) * sd, rlz = -c * (Lm.w2 || Lm.w) * sd;
          put(o.x + c * Lm.rx + rlx, o.y + Lm.ty, o.z - s * Lm.rx + rlz, br, 0.04, 0.02, o.braking ? 1.1 : 0.7);
        }
      }
      carG.updateMatrixWorld();
      [[2.12, 0.66, 0.51], [2.12, 0.66, -0.51]].forEach(function (p) { lp.set(p[0], p[1], p[2]).applyMatrix4(carG.matrixWorld); put(lp.x, lp.y, lp.z, 1.0, 0.9, 0.7, 1.5); });
      var br2 = car.brake ? 1 : 0.45;
      [[-2.09, 0.79, 0.54], [-2.09, 0.79, -0.54]].forEach(function (p) { lp.set(p[0], p[1], p[2]).applyMatrix4(carG.matrixWorld); put(lp.x, lp.y, lp.z, br2, 0.03, 0.02, car.brake ? 1.2 : 0.8); });
    }
    for (var k = n; k < CARGLOW_N; k++) cgSize[k] = 0;
    cgGeo.attributes.position.needsUpdate = true; cgGeo.attributes.color.needsUpdate = true; cgGeo.attributes.size.needsUpdate = true;
  }
