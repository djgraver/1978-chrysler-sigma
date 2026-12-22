
  /* ==========================================================
     THE SIGMA: VEHICLE DYNAMICS
     A planar "bicycle" model with combined-slip tyres (friction circle per axle), weight transfer,
     a three-speed automatic behind a torque converter (v10), and a four-corner spring/damper suspension
     that drives body heave, pitch and roll and feeds the tyre loads. Integrated in small substeps.
     ========================================================== */
  var sigma = buildSigma();
  var carG = sigma.group; carG.rotation.order = 'YZX'; scene.add(carG);
  carG.traverse(function (o) { if (o.isMesh) o.castShadow = true; });
  sigma.wheels.forEach(function (w) { w.rotation.order = 'YZX'; });
  var WB = sigma.axF - sigma.axR;
  var VMAX = 100 / 3.6;
  var VEH = { m: 1150, a: 1.157, b: 1.358, h: 0.52, tw: 0.675, Iz: 1850, Ip: 1650, Ir: 520, rw: sigma.tyreR,
              ratios: [2.2, 2.45, 1.45, 1.0], fd: 3.55, eff: 0.86, kF: 23500, kR: 21500, cF: 2100, cR: 1900 };
  VEH.L = VEH.a + VEH.b;
  var CGX = sigma.axF - VEH.a;                         /* CG along the model's x axis */
  var H0 = VEH.h;                                      /* CG height above the road at rest */
  var CORNER = [[VEH.a, -VEH.tw], [VEH.a, VEH.tw], [-VEH.b, -VEH.tw], [-VEH.b, VEH.tw]];   /* x, left: FR FL RR RL (matches sigma.wheels) */
  var car = { x: 0, z: 0, y: 0, h: 0, v: 0, vx: 0, vy: 0, r: 0, sIn: 0, steer: 0, thr: 0, brk: 0, gear: 1, shiftT: 0, rpm: 850,
              yb: H0, vyb: 0, pitch: 0, vpitch: 0, roll: 0, vroll: 0, ax: 0, ay: 0, gnd: [0, 0, 0, 0], gndV: [0, 0, 0, 0], comp: [0, 0, 0, 0], F: [0, 0, 0, 0],
              spin: [0, 0, 0, 0], onRoad: true, edge: -1, surf: 0, slip: 0, wheelspin: 0, impact: 0, engineOn: true, fuelRate: 0, brake: false, power: 0, airborne: false };
  var keys = {}, touch = { l: 0, r: 0, g: 0, b: 0 };
  var camYaw = 0, camDist = 8.2, camMode = 0, orbit = { yaw: 0, pitch: 0, idle: 0, drag: false, px: 0, py: 0 };
  function torqueAt(rpm) {
    var T = [[0, 70], [1000, 112], [2000, 140], [3000, 156], [4000, 151], [5000, 136], [5600, 118], [6200, 0]];
    for (var i = 0; i < T.length - 1; i++) if (rpm < T[i + 1][0]) return 0.88 * (T[i][1] + (T[i + 1][1] - T[i][1]) * (rpm - T[i][0]) / (T[i + 1][0] - T[i][0]));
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
  function gripMu() {
    var mu = car.surf === 0 ? 0.88 : car.surf === 1 ? 0.8 : 0.55;
    mu *= 1 - 0.27 * LIT.uWet.value;
    mu *= 1 - 0.45 * W.all;                                 /* snow lying everywhere */
    return mu;
  }
  /* v10: a flatter curve past the peak (shape 1.3, was 1.45), so a sliding tyre keeps about 90 % of its grip instead of 75 % */
  function tyreF(alpha, Fz, mu, B) { return mu * Fz * Math.sin(1.3 * Math.atan((B || 9.5) * alpha)); }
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
    var lock = keys.Space && spd > 1.5, side = (car.skid || 0) > 0.12 && spd > 4;
    for (var q = 0; q < 4; q++) {
      var rear = q >= 2;
      var on = !car.airborne && car.F[q] > 300 && (side || (rear && (lock || car.wheelspin > 0.25)) || (car.brk > 0.9 && car.slip > 0.3));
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
    var rate = target === 0 ? 2.0 : (car.sIn * target < 0 ? 2.6 : 1.0);
    car.sIn += clamp(target - car.sIn, -rate * dt, rate * dt);
    var speed = Math.abs(car.vx);
    car.steer = car.sIn * 0.6 / (1 + Math.pow(speed / 7, 1.6));
    /* pedals and gear selection (R engages when stopped and Brake is held) */
    var thrIn = 0, brkIn = 0;
    if (car.gear === -1) { if (dn) thrIn = 1; if (up) { if (car.vx < -0.3) brkIn = 1; else car.gear = 1; } }
    else { if (up) thrIn = 1; if (dn) { if (car.vx > 0.4) brkIn = 1; else if (!up) car.gear = -1; } }
    if (LOCK.on && Math.abs(car.vx) > 0.05) brkIn = 1;
    if (!car.engineOn || car.cut) thrIn = 0;
    car.thr += clamp(thrIn - car.thr, -dt * 5, dt * 2.4);   /* v9: a heavier right foot (was 3.5 up) */
    car.brk += clamp(brkIn - car.brk, -dt * 8, dt * 5);
    car.brake = car.brk > 0.1 || hb;
    /* the ground under each wheel, sampled once per frame */
    var refY = car.yb - H0;
    for (var q = 0; q < 4; q++) {
      var cw = cornerWorld(q), gq = DBG.flat ? 0 : carGround(cw[0], cw[1], refY);
      if (q === 0) { car.onRoad = DBG.flat || G.onRoad; car.edge = DBG.flat ? -1 : G.e; car.surf = DBG.flat ? 0 : G.surf; }
      car.gndV[q] = dt > 0 ? clamp((gq - car.gnd[q]) / dt, -12, 12) : 0;
      car.gnd[q] = gq;
    }
    var gF = (car.gnd[0] + car.gnd[1]) / 2, gR = (car.gnd[2] + car.gnd[3]) / 2, gL = (car.gnd[1] + car.gnd[3]) / 2, gRt = (car.gnd[0] + car.gnd[2]) / 2;
    var slopeX = (gF - gR) / VEH.L, slopeY = (gL - gRt) / (2 * VEH.tw);
    var mu = gripMu(), m = VEH.m, g = 9.81, N = 8, h = dt / N;
    var rrC = car.surf === 0 ? 0.013 : car.surf === 1 ? 0.016 : 0.075;
    car.slip = 0; car.wheelspin = 0; car.power = 0; car.skid = 0;
    for (var st = 0; st < N; st++) {
      /* engine and gearbox (v10): a three-speed automatic behind a torque converter. The converter lets the
         engine run ahead of the wheels, more at low speed and full throttle (stall about 2,100 rpm), and
         multiplies torque while it slips. The engine has a flywheel, so revs climb and fall at a lazy pace.
         Shifts come early and take most of a second to engage, with the drive easing off while they do. */
      var gear = car.gear, ratio = (gear === -1 ? -VEH.ratios[0] : VEH.ratios[gear]) * VEH.fd;
      var Te = 0, Fd = 0;
      if (car.shiftT > 0) {
        car.shiftT -= h;
        if (car.shiftT <= 0.35 && car._next) { car.gear = car._next; car._next = 0; gear = car.gear; ratio = VEH.ratios[gear] * VEH.fd; }
      }
      var turb = Math.abs(car.vx / VEH.rw * ratio) * 60 / (2 * Math.PI);   /* converter output (turbine) rpm */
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
        Fd = Te * ratio * VEH.eff / VEH.rw;
        car.power = Math.max(car.power, engT * car.rpm * 2 * Math.PI / 60);
        if (gear > 0 && car.shiftT <= 0 && car.vx > 1) {
          var upAt = 1600 + thr * 2200, dnAt = 1000 + thr * 1100;          /* early, unhurried shifts; flat out it changes up at about 3,800 */
          var t2 = turb / VEH.ratios[gear] * (gear < 3 ? VEH.ratios[gear + 1] : 0);   /* turbine rpm in the next gear up */
          var tLow = gear > 1 ? turb / VEH.ratios[gear] * VEH.ratios[gear - 1] : 0;
          if (gear < 3 && turb > upAt && t2 > 1100) { car.shiftT = 0.8; car._next = gear + 1; }
          else if (gear > 1 && (turb < dnAt || (thr > 0.9 && tLow < 3600 && turb < 2400))) { car.shiftT = 0.7; car._next = gear - 1; }
        }
      } else { car.rpm = Math.max(0, car.rpm - h * 1500); }
      /* loads on each axle: suspension forces blended with steady weight transfer */
      var FzF0 = m * g * VEH.b / VEH.L - m * car.ax * VEH.h / VEH.L, FzR0 = m * g * VEH.a / VEH.L + m * car.ax * VEH.h / VEH.L;
      var FzF = Math.max(0, 0.5 * FzF0 + 0.5 * (car.F[0] + car.F[1])), FzR = Math.max(0, 0.5 * FzR0 + 0.5 * (car.F[2] + car.F[3]));
      if (car.airborne) { FzF = 0; FzR = 0; }
      /* brakes: 62 % front, 38 % rear; the handbrake locks the rears */
      var sv = car.vx > 0.05 ? 1 : car.vx < -0.05 ? -1 : 0;
      var Fb = car.brk * 9800, FbF = Fb * 0.62 * sv, FbR = Fb * 0.38 * sv + (hb ? 5200 * sv : 0);
      /* front tyres in their own frame */
      var d = car.steer, cd = Math.cos(d), sd = Math.sin(d);
      var uyF = car.vy + VEH.a * car.r, lonF = cd * car.vx + sd * uyF, latF = -sd * car.vx + cd * uyF;
      var aF = Math.atan2(latF, Math.max(Math.abs(lonF), 1.8));
      var muF = mu * 0.94;
      var FyT = -tyreF(aF, FzF, muF, 10), FxT = -FbF - rrC * FzF * sv;
      var totF = Math.hypot(FxT, FyT), capF = muF * FzF;
      if (totF > capF && totF > 0) { car.slip = Math.max(car.slip, (totF - capF) / (capF + 1)); FxT *= capF / totF; FyT *= capF / totF; }
      var FxF = FxT * cd - FyT * sd, FyF = FxT * sd + FyT * cd;
      /* rear tyres */
      var latR = car.vy - VEH.b * car.r, aR = Math.atan2(latR, Math.max(Math.abs(car.vx), 1.8));
      var muR = mu * (hb && Math.abs(car.vx) > 1.5 ? 0.5 : 1);
      var FyR = -tyreF(aR, FzR, muR, 12.5), FxR = Fd - FbR - rrC * FzR * sv;
      var totR = Math.hypot(FxR, FyR), capR = muR * FzR;
      if (totR > capR && totR > 0) { var ex = (totR - capR) / (capR + 1); car.slip = Math.max(car.slip, ex); if (Math.abs(Fd) > Math.abs(FbR)) car.wheelspin = Math.max(car.wheelspin, ex); FxR *= capR / totR; FyR *= capR / totR; }
      var drag = 0.47 * car.vx * Math.abs(car.vx);
      var ax = (FxF + FxR - drag) / m - g * slopeX, ay = (FyF + FyR) / m + g * slopeY;
      car.vx += (ax + car.vy * car.r) * h;
      car.vy += (ay - car.vx * car.r) * h;
      car.r += (VEH.a * FyF - VEH.b * FyR) / VEH.Iz * h;
      /* v10: a tyre sliding sideways scrubs: it bleeds off the sideways speed and the spin, so a slide
         settles in a car length or two instead of gliding on as if on ice */
      var slideA = clamp((Math.abs(aR) + Math.abs(aF)) * 0.5 - 0.12, 0, 0.8) * mu * (car.airborne ? 0 : 1);
      if (slideA > 0) { var kd = Math.exp(-slideA * 4.5 * h); car.vy *= kd; car.r *= Math.exp(-slideA * 3.5 * h); car.vx -= sv * slideA * 1.2 * h; }
      /* how hard the tyres are working: sideways slip, or cornering close to the limit of grip (marks and squeal) */
      var gripUse = Math.abs(car.vx * car.r) / (Math.max(mu, 0.2) * g);
      car.skid = Math.max(car.skid || 0, Math.max(clamp(Math.max(Math.abs(aR), Math.abs(aF) * 0.8) - 0.09, 0, 1) * 2, clamp((gripUse - 0.8) * 3, 0, 1)) * clamp(Math.abs(car.vx) / 6, 0, 1) * (car.airborne ? 0 : 1));
      /* holding still: no creep when braked or idling at a standstill on the flat */
      if (Math.abs(car.vx) < 0.15 && Math.abs(car.vy) < 0.15 && (car.brk > 0.3 || hb || (car.thr < 0.05 && Math.abs(slopeX) < 0.04))) { car.vx = 0; car.vy *= 0.5; car.r *= 0.5; }
      car.ax += (ax - car.ax) * Math.min(1, h * 12); car.ay += (ay - car.ay) * Math.min(1, h * 12);
      var c = Math.cos(car.h), s = Math.sin(car.h);
      car.x += (car.vx * c - car.vy * s) * h;
      car.z += (-car.vx * s - car.vy * c) * h;
      car.h += car.r * h;
      /* suspension: four springs and dampers against the road under each wheel */
      var sumF = 0, mP = 0, mR = 0, nGround = 0;
      for (q = 0; q < 4; q++) {
        var xi = CORNER[q][0], li = CORNER[q][1], front = q < 2;
        var yi = car.yb + car.pitch * xi + car.roll * li, comp = (car.gnd[q] + H0) - yi;
        var dcomp = car.gndV[q] - (car.vyb + car.vpitch * xi + car.vroll * li);
        var Fs = m * g * (front ? VEH.b : VEH.a) / VEH.L / 2;
        var F = Fs + (front ? VEH.kF : VEH.kR) * comp + (front ? VEH.cF : VEH.cR) * dcomp;
        if (comp > 0.075) F += 160000 * (comp - 0.075);
        if (comp < -0.11) F = 0;
        F = Math.max(0, F);
        if (F > 0) nGround++;
        car.F[q] = F; car.comp[q] = comp;
        sumF += F; mP += F * xi; mR += F * li;
      }
      car.airborne = nGround === 0;
      car.vyb += (sumF / m - g) * h;
      car.vpitch += (mP + m * car.ax * VEH.h) / VEH.Ip * h - car.vpitch * 0.6 * h;
      car.vroll += (mR + m * car.ay * VEH.h) / VEH.Ir * h - car.vroll * 0.6 * h;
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
      var w = sigma.wheels[q], spinRate = car.vx / VEH.rw * (q >= 2 ? 1 + car.wheelspin * 3 : 1);
      if (q >= 2 && keys.Space && Math.abs(car.vx) > 1.5) spinRate = 0;
      car.spin[q] -= spinRate * dt;
      w.position.y = sigma.tyreR + clamp(car.comp[q], -0.11, 0.09);
      w.rotation.set(0, q < 2 ? car.steer : 0, car.spin[q]);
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
          if (P.x1 < minx || P.x0 > maxx || P.z1 < minz || P.z0 > maxz) continue;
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
    var outer = new THREE.Group(); outer.position.set(0.47, 0.885, 0.37); outer.rotation.set(0, Math.PI / 2, 0); outer.rotateX(0.42);
    var inner = new THREE.Group(); outer.add(inner);
    var mat = new THREE.MeshStandardMaterial({ color: C('#1a1714'), roughness: 0.6 }), metal = new THREE.MeshStandardMaterial({ color: C('#b8bcbf'), roughness: 0.3, metalness: 1 });
    inner.add(new THREE.Mesh(new THREE.TorusGeometry(0.185, 0.016, 10, 40), mat));
    [0, 2.2, -2.2].forEach(function (a) { var sp = new THREE.Mesh(new THREE.BoxGeometry(0.17, 0.022, 0.012), metal); sp.position.set(Math.cos(a - Math.PI / 2) * 0.09, Math.sin(a - Math.PI / 2) * 0.09, 0); sp.rotation.z = a - Math.PI / 2; inner.add(sp); });
    var hub = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, 0.04, 20), mat); hub.rotation.x = Math.PI / 2; inner.add(hub);
    carG.add(outer); steerWheel = inner;
  })();

  /* ==========================================================
     ERA TRAFFIC: generic 1970s and early-80s body styles, generated from a handful of numbers.
     Each body is lofted from cross-sections along its length (lower body plus glasshouse), every face is
     classed as paint, glass, chrome, rubber, lamp or tyre, and one instanced mesh per style draws them all.
     ========================================================== */
  var PAL70 = ['#c9a227', '#6b7f3a', '#c4561d', '#5a3a24', '#e8dcb8', '#7fa7c9', '#eeeae0', '#d4a81c', '#6e1f24', '#2f4d36', '#a32b23', '#c2ad86', '#2f6e6a', '#4d3a5c', '#9cb43c', '#3c4f7a', '#b98a5a', '#d9d2c0', '#7a2f1c', '#e07a2a'].map(C);
  var PAL80 = ['#b9bcbe', '#7d1d22', '#1f2c44', '#eeeeea', '#3a3d40', '#8a6a4a', '#4a5a3a', '#c8bfa8', '#9aa6b2', '#5c1f2a', '#24412e', '#d8d4cc'].map(C);
  /* v12: the vehicle types and their bodies are built in d0_models.js (buildTrafficModel) */
  var carMat = litMaterial(std({ vertexColors: true, roughness: 0.4, metalness: 0.1, envMapIntensity: 1.1, side: THREE.DoubleSide }), {
    key: 'eracar', vhead: 'attribute float glow; attribute float aPaint; attribute vec2 aRM; varying float vGlow; varying vec2 vRM;\n', vmain: 'vGlow = glow; vRM = aRM;',
    fhead: 'varying float vGlow; varying vec2 vRM;\n',
    color: 'diffuseColor.rgb *= 1.0 - 0.1 * uWet; if (!gl_FrontFacing) diffuseColor.rgb *= 0.12;',
    rough: 'roughnessFactor = vRM.x; metalnessFactor = vRM.y;',
    pre: 'gl_FragColor.rgb += (vGlow > 0.5 && vGlow < 1.5 ? vec3(1.0, 0.9, 0.7) * 3.0 : vGlow > 1.5 && vGlow < 2.5 ? vec3(1.6, 0.05, 0.03) : vGlow > 2.5 ? vec3(1.2, 0.6, 0.05) * 0.8 : vec3(0.0)) * uNight;'
  });
  (function () {
    var prev = carMat.onBeforeCompile;
    carMat.onBeforeCompile = function (sh) {
      prev(sh);
      sh.vertexShader = sh.vertexShader.replace('#include <color_vertex>', [
        '#ifdef USE_COLOR', ' vColor = color;', '#endif',
        '#ifdef USE_INSTANCING_COLOR', ' vColor = mix(color, color * instanceColor, aPaint);', '#endif'
      ].join('\n'));
    };
  })();
  var TRAFFIC = 140, others = [], typeMeshes = [], typeW = [];
  /* glass: tinted, a little see-through, and glossy enough to pick up the sky */
  var carGlassMat = litMaterial(std({ color: C('#2a3a42'), roughness: 0.04, metalness: 0.3, transparent: true, opacity: 0.62, depthWrite: false, side: THREE.DoubleSide, envMapIntensity: 1.6 }), { key: 'carglass' });
  TYPES.forEach(function (T, ti) {
    /* two levels of detail: the full body near the camera, a lighter one further off */
    var geoF = buildTrafficModel(T, true), geo = buildTrafficModel(T, false);
    T.lamps = T.lamps3;
    var maxN = T.bus ? 6 : T.truck ? 8 : 40;
    function inst(g, mat, n, shadow) {
      var m = new THREE.InstancedMesh(g, mat, n);
      if (mat === carMat) for (var q = 0; q < n; q++) m.setColorAt(q, PAL70[0]);
      m.count = 0; m.frustumCulled = false; m.castShadow = shadow; m.receiveShadow = shadow && mat === carMat;
      if (mat !== carMat) m.renderOrder = 3;
      scene.add(m); return m;
    }
    typeMeshes.push({ T: T, paint: inst(geo.body, carMat, maxN, true), glass: inst(geo.glass, carGlassMat, maxN, false),
                      paintF: inst(geoF.body, carMat, maxN, false), glassF: inst(geoF.glass, carGlassMat, maxN, false), max: maxN, used: 0, usedF: 0 });
    typeW.push(T.w);
  });
  function pickType(rnd) {
    var tot = typeW.reduce(function (a, b) { return a + b; }, 0), r = rnd * tot;
    for (var i = 0; i < typeW.length; i++) { r -= typeW[i]; if (r <= 0) return i; }
    return 0;
  }
  function vehColour(T, k) {
    if (T.taxi) return C('#f3f0e6');
    if (T.bus) return [C('#2f5b3e'), C('#3a4f7a'), C('#a1442a')][k % 3];
    if (T.truck) return [C('#e9e6dc'), C('#c43a24'), C('#2f4d6a'), C('#d4a81c')][k % 4];
    var pal = T.era >= 78 ? PAL80 : PAL70; return pal[k % pal.length];
  }
  for (var oi = 0; oi < TRAFFIC; oi++) {
    var tix = pickType(hash(oi, 77, 1));
    others.push({ type: tix, i: -1, t: 0, dir: 1, v: 0, lane: hash(oi, 9, 2) > 0.5 ? 1 : -1, book: -1, nx: -1, nxV: -1, fromV: -1, wait: 0, ghost: 0, stuck: 0, k: 0.72 + 0.28 * hash(oi, 5, 5), x: 0, z: 0, y: 0, h: 0, pitch: 0,
                  col: vehColour(TYPES[tix], (oi * 7 + 3) | 0), braking: false, stun: 0, bob: hash(oi, 3, 9) * 6 });
  }
  function allowed(o, e) { var T = TYPES[o.type]; return !(ECL[e] > 6 || (T.bus && ECL[e] > 3) || (T.truck && ECL[e] > 5)); }
  function spawnOther(o, near) {
    release(o);
    for (var tries = 0; tries < 24; tries++) {
      var a = Math.random() * Math.PI * 2, r = (near ? 30 : 170) + Math.random() * (near ? 260 : 230);
      var cx = ((car.x + Math.cos(a) * r + HALF) / GC) | 0, cz = ((car.z + Math.sin(a) * r + HALF) / GC) | 0;
      if (cx < 0 || cz < 0 || cx >= GN || cz >= GN) continue;
      var c = cz * GN + cx, n = CS[c + 1] - CS[c];
      if (!n) continue;
      var i = CI[CS[c] + ((Math.random() * n) | 0)], e = PE[i];
      if (!allowed(o, e)) continue;
      if (ECL[e] >= 6 && Math.random() < 0.6) continue;   /* most traffic keeps to the through roads */
      if (Math.hypot(PX[i] - car.x, PZ[i] - car.z) < 35) continue;
      var dir = (EF[e] & 1) ? 1 : (Math.random() < 0.5 ? 1 : -1), si = o.i, st = o.t, sdr = o.dir;
      o.i = i; o.t = 0; o.dir = dir; placeOther(o, e);
      /* v12: never appear on top of another car, or within a car length of one */
      var clear = true, T = TYPES[o.type];
      for (var k = 0; k < others.length && clear; k++) {
        var p = others[k];
        if (p === o || p.i < 0) continue;
        if (Math.hypot(p.x - o.nxp, p.z - o.nzp) < (T.L + TYPES[p.type].L) / 2 + 6 && Math.abs(p.y - PH[i]) < 3.5) clear = false;
      }
      if (!clear) { o.i = si; o.t = st; o.dir = sdr; continue; }
      o.v = ESP[e] / 3.6 * o.k * 0.7; o.stun = 0; o.book = -1; o.nx = -1; o.nxV = -1; o.fromV = -1; o.wait = 0; o.ghost = 0; o.stuck = 0;
      o.h = o.hy; o.x = o.nxp; o.z = o.nzp; o.y = PH[i];
      return;
    }
    o.i = -1;
  }
  /* v12: where a car goes next is chosen as it nears the end of a road, so a junction can be booked for that one movement */
  function pickNext(o, v, from) {
    var opts = [], i;
    for (i = VAS[v]; i < VAS[v + 1]; i++) {
      var f = VAI[i] >> 1, end = VAI[i] & 1;
      if (f === from && VAS[v + 1] - VAS[v] > 1) continue;
      if (end === 1 && (EF[f] & 1)) continue;
      if (!allowed(o, f) && ECL[f] > 7) continue;
      if (!allowed(o, f) && Math.random() < 0.85 && VAS[v + 1] - VAS[v] > 2) continue;
      opts.push(VAI[i]);
    }
    return opts.length ? opts[(Math.random() * opts.length) | 0] : -1;
  }
  function nextEdge(o, v, from) {
    var pick = o.nx >= 0 && o.nxV === v ? o.nx : pickNext(o, v, from);
    o.nx = -1; o.nxV = -1;
    if (pick < 0) return false;
    var f2 = pick >> 1;
    if (pick & 1) { o.i = ES[f2 + 1] - 2; o.t = PL[o.i + 1] - PL[o.i]; o.dir = -1; } else { o.i = ES[f2]; o.t = 0; o.dir = 1; }
    o.fromV = v;
    return true;
  }
  /* ---------- junction booking ----------
     A car about to cross a junction books its movement: the line from where it enters (on its own side of the road)
     to where it leaves. It may go only if no car already in the junction has a movement that crosses or merges with
     it. Cars coming from the same road follow each other in; opposing cars going straight pass side by side. */
  var JBOOK = new Map();
  /* how far left of the centreline a car drives at s metres along road e. Where a pair of one-way carriageways joins
     a two-way road they run to one point, so each side moves over to its own half of the road as it gets there. */
  var EOFF = null;
  function laneOff(e, s, o) {
    var w = EW[e]; if (!(EF[e] & 1)) return Math.max(w / 4, 1.25);
    if (!EOFF) EOFF = new Map();
    var J = EOFF.get(e), off = w >= 7 ? o.lane * w / 4 : 0, L = PL[ES[e + 1] - 1];
    if (J === undefined) {
      J = [0, 0];
      for (var q = 0; q < 2; q++) {
        var v = q ? EB[e] : EA[e], best = 0.8, opp = false;
        for (var i = VAS[v]; i < VAS[v + 1]; i++) {
          var g = VAI[i] >> 1; if (g === e) continue;
          if (EF[g] & 1) { if ((VAI[i] & 1) !== q && turnCos(VAI[i], e * 2 + q) < -0.8) opp = true; continue; }
          var c = turnCos(e * 2 + q, VAI[i]); if (c > best) { best = c; J[q] = Math.max(EW[g] / 4, 1.25); }
        }
        if (!opp) J[q] = 0;
      }
      EOFF.set(e, J);
    }
    for (var z = 0; z < 2; z++) if (J[z]) { var d = z ? L - s : s, D = Math.min(65, L * 0.6); if (d < D) off = lerp(J[z], off, sstep(0, D, d)); }
    return off;
  }
  function laneEnd(e, atEnd, outward, o) {
    /* a point at the rim of the junction on the left-hand side of the road, for a car leaving (outward) or arriving */
    var w = EW[e], v = atEnd ? EB[e] : EA[e], p0 = atEnd ? ES[e + 1] - 1 : ES[e], p1 = atEnd ? p0 - 1 : p0 + 1;
    var dx = PX[p1] - PX[p0], dz = PZ[p1] - PZ[p0], l = Math.hypot(dx, dz) || 1; dx /= l; dz /= l;   /* pointing away from the junction */
    var r = Math.min(Math.max(VR[v] + 1, VAS[v + 1] - VAS[v] > 2 ? ETR[e * 2 + (atEnd ? 1 : 0)] : 0), PL[ES[e + 1] - 1] * 0.45), sx = outward ? dx : -dx, sz = outward ? dz : -dz;   /* direction of travel */
    var off = laneOff(e, atEnd ? PL[ES[e + 1] - 1] - r : r, o);
    return [PX[p0] + dx * r + sz * off, PZ[p0] + dz * r - sx * off, sx, sz];
  }
  function segX(a, b, c, d) {
    function cr(o, p, q) { return (p[0] - o[0]) * (q[1] - o[1]) - (p[1] - o[1]) * (q[0] - o[0]); }
    var d1 = cr(c, d, a), d2 = cr(c, d, b), d3 = cr(a, b, c), d4 = cr(a, b, d);
    return d1 * d2 < 0 && d3 * d4 < 0;
  }
  function segD(a, b, c, d) {
    function pd(p, a, b) { var dx = b[0] - a[0], dz = b[1] - a[1], t = clamp(((p[0] - a[0]) * dx + (p[1] - a[1]) * dz) / (dx * dx + dz * dz || 1), 0, 1); return Math.hypot(p[0] - a[0] - dx * t, p[1] - a[1] - dz * t); }
    return segX(a, b, c, d) ? 0 : Math.min(pd(a, c, d), pd(b, c, d), pd(c, a, b), pd(d, a, b));
  }
  function conflicts(m1, m2) {
    if (m1.inKey === m2.inKey) return false;            /* same road in: they queue */
    if (m1.out === m2.out) return true;                 /* both heading into the same road */
    return segD(m1.a, m1.b, m2.a, m2.b) < 2.4;
  }
  function tryBook(o, v, e, atEnd) {
    if (VAS[v + 1] - VAS[v] < 3) return true;           /* a bend, not a junction */
    if (o.book === v) return true;
    if (o.nx < 0 || o.nxV !== v) { o.nx = pickNext(o, v, e); o.nxV = v; }
    if (o.nx < 0) return true;
    var oe = o.nx >> 1, oEnd = o.nx & 1, A = laneEnd(e, atEnd, false, o), B = laneEnd(oe, oEnd === 1, true, o);
    var mv = { car: o, inKey: e * 2 + (atEnd ? 1 : 0), out: oe, a: [A[0], A[1]], b: [B[0], B[1]] };
    var list = JBOOK.get(v) || [];
    /* a short road between two junctions: only go if there is room to stop on it, so the junction is never blocked */
    if (o.wait < 14 && PL[ES[oe + 1] - 1] < 32) for (var j = 0; j < others.length; j++) { var c2 = others[j]; if (c2 !== o && c2.i >= 0 && c2.v < 2 && PE[c2.i] === oe && c2.dir === (oEnd ? -1 : 1)) return false; }
    /* after a long wait it goes anyway, but never while another car is still in the middle */
    if (o.wait < 25) for (var k = 0; k < list.length; k++) { var c3 = list[k].car; if (c3 !== o && conflicts(mv, list[k]) && (o.wait < 9 || Math.hypot(c3.x - VX[v], c3.z - VZ[v]) < VR[v] + 4)) return false; }
    list.push(mv); JBOOK.set(v, list); o.book = v;
    return true;
  }
  function release(o) {
    if (o.book < 0) return;
    var list = JBOOK.get(o.book);
    if (list) { for (var k = list.length - 1; k >= 0; k--) if (list[k].car === o) list.splice(k, 1); if (!list.length) JBOOK.delete(o.book); }
    o.book = -1;
  }
  /* oriented-box overlap of two traffic cars, grown by a small safety margin */
  function boxHit(ax, az, ah, al, aw, bx, bz, bh, bl, bw) {
    return satBoxes(ax, az, ah, al / 2 + 0.35, aw / 2 + 0.15, bx, bz, bh, bl / 2 + 0.35, bw / 2 + 0.15) !== null;
  }
  /* how straight the way through a junction is: 1 straight on, 0 a right angle, -1 back the way it came */
  function turnCos(inK, outK) {
    function dir(k) { var g = k >> 1, end = k & 1, a = end ? ES[g + 1] - 1 : ES[g], b = end ? Math.max(ES[g], a - 2) : Math.min(ES[g + 1] - 1, a + 2), dx = PX[b] - PX[a], dz = PZ[b] - PZ[a], l = Math.hypot(dx, dz) || 1; return [dx / l, dz / l]; }
    var A = dir(inK), B = dir(outK); return -(A[0] * B[0] + A[1] * B[1]);
  }
  var simTime = 0, trafficCount = 90;
  function placeOther(o, e) {
    var sl = PL[o.i + 1] - PL[o.i] || 1, w = EW[e];
    var t = clamp(o.t / sl, 0, 1), dx = (PX[o.i + 1] - PX[o.i]) / sl * o.dir, dz = (PZ[o.i + 1] - PZ[o.i]) / sl * o.dir;
    /* two-way roads: keep left, at least far enough over that opposing cars pass clear of each other */
    var off = laneOff(e, PL[o.i] + clamp(o.t, 0, sl), o);
    o.nxp = PX[o.i] + (PX[o.i + 1] - PX[o.i]) * t + dz * off; o.nzp = PZ[o.i] + (PZ[o.i + 1] - PZ[o.i]) * t - dx * off;
    o.hy = Math.atan2(-dz, dx); o.tt = t; o.sl = sl;
  }
  function stepTraffic(dt) {
    var q, o;
    for (q = 0; q < others.length; q++) {
      o = others[q];
      if (q >= Math.round(trafficCount * lifeMul)) { release(o); o.i = -1; continue; }
      if (o.i < 0 || Math.hypot(o.x - car.x, o.z - car.z) > 440) { release(o); spawnOther(o, false); if (o.i < 0) continue; }
      var e = PE[o.i], a = ES[e], b = ES[e + 1] - 1, sl, T = TYPES[o.type];
      var toEnd = o.dir > 0 ? PL[b] - PL[o.i] - o.t : PL[o.i] + o.t, target = ESP[e] / 3.6 * o.k * (T.bus || T.truck ? 0.85 : 1);
      var vEnd = o.dir > 0 ? EB[e] : EA[e], endK = e * 2 + (o.dir > 0 ? 1 : 0), legs = VAS[vEnd + 1] - VAS[vEnd];
      /* slow for the turn it is about to make: not at all to carry straight on, to a crawl for a sharp corner */
      if (toEnd < 45 && (legs > 2 || legs < 2)) {
        if (o.nx < 0 || o.nxV !== vEnd) { o.nx = pickNext(o, vEnd, e); o.nxV = vEnd; }
        var bendy = legs < 2 || o.nx < 0 ? 1 : 1 - turnCos(endK, o.nx); if (bendy > 0.05) target = Math.min(target, lerp(16, 5, clamp(bendy, 0, 1)) + Math.max(0, toEnd - 6) * 0.35);
      }
      var sig = SIGV.get(vEnd), red = false;
      if (sig) {
        var grp = sig.groupOf.get(e * 2 + (o.dir > 0 ? 1 : 0));
        if (grp !== undefined) {
          var stt = sigState(sig, grp, simTime), stopAt = toEnd - (ETR[e * 2 + (o.dir > 0 ? 1 : 0)] + 4.6 + T.L / 2);
          if (stt === 0 || (stt === 1 && stopAt > 6)) { red = true; if (stopAt > -1) target = Math.min(target, Math.max(0, stopAt) * 0.45); }
        }
      }
      /* book the junction ahead once close to it; wait at its edge if the way through is not clear */
      var hold = Math.max(VR[vEnd] + 1, legs > 2 ? ETR[endK] : 0) + 1.5 + T.L / 2;     /* where roads run together at a shallow angle, before they touch */
      if (!red && toEnd < hold + 9 + o.v * o.v * 0.11 && o.book !== vEnd) {
        if (!tryBook(o, vEnd, e, o.dir > 0)) { target = Math.min(target, Math.max(0, toEnd - hold) * 0.6); o.wait += dt; }
        else o.wait = 0;
      }
      /* let go of the junction behind once the whole car is clear of it */
      if (o.book >= 0 && o.book !== vEnd && o.fromV === o.book) {
        var gone = o.dir > 0 ? PL[o.i] + o.t - PL[a] : PL[b] - PL[o.i] - o.t;
        if (gone > Math.max(VR[o.book], VAS[o.book + 1] - VAS[o.book] > 2 ? ETR[e * 2 + (o.dir > 0 ? 0 : 1)] : 0) + T.L / 2 + 1.5) release(o);
      } else if (o.book >= 0 && o.book !== vEnd && o.fromV !== o.book) release(o);
      var fxo = Math.cos(o.h), fzo = -Math.sin(o.h), myL = T.L;
      var facing = false;
      function follow(px, pz, pv, ph, pl, pw) {
        var dxp = px - o.x, dzp = pz - o.z, ahead = dxp * fxo + dzp * fzo, side = Math.abs(dxp * fzo - dzp * fxo);
        /* one coming the other way only matters if it is really in this car's path */
        var opp = fxo * Math.cos(ph) - fzo * Math.sin(ph) < 0.2;
        if (ahead > 0 && ahead < (opp ? 14 : 30) && side < (opp ? (T.W + pw) / 2 + 0.15 : 2.4)) {
          if (opp && ahead < 12) facing = true;
          var along = Math.max(0, pv * (fxo * Math.cos(ph) - fzo * Math.sin(ph))), gap = ahead - (myL + pl) / 2 - 2.5;
          target = Math.min(target, along + Math.max(0, gap) * 0.55);
        }
      }
      if (Math.abs(car.y - o.y) < 3.5) follow(car.x, car.z, car.vx, car.h, 4.3, 1.6);
      for (var k2 = 0; k2 < others.length; k2++) if (k2 !== q && others[k2].i >= 0) { var p = others[k2]; if (Math.abs(p.x - o.x) < 30 && Math.abs(p.z - o.z) < 30 && Math.abs(p.y - o.y) < 3.5 && !(o.ghost > 0 && Math.hypot(p.x - o.x, p.z - o.z) < 9)) follow(p.x, p.z, p.v, p.h, TYPES[p.type].L, TYPES[p.type].W); }
      /* two cars nose to nose would wait for each other for ever: after a while one eases past */
      if (facing && o.v < 0.3 && !red) { o.jam = (o.jam || 0) + dt; if (o.jam > 5 + (q % 5)) { o.ghost = 3; o.jam = 0; } } else o.jam = 0;
      if (o.stun > 0) { o.stun -= dt; target = 0; }
      o.braking = target < o.v - 0.4;
      o.v += clamp(Math.max(0, target) - o.v, -6.5 * dt, (T.bus || T.truck ? 1.2 : 2.0) * dt);
      /* move along the road, but only if that leaves the car clear of every car in front of it */
      var si = o.i, st = o.t, sd = o.dir, sfv = o.fromV;
      o.t += o.dir * o.v * dt;
      var ok = true, guard = 0;
      while (ok && guard++ < 8) {
        sl = PL[o.i + 1] - PL[o.i];
        if (o.t > sl) { if (o.i + 1 >= b) ok = nextEdge(o, EB[e], e); else { o.i++; o.t -= sl; } }
        else if (o.t < 0) { if (o.i <= a) ok = nextEdge(o, EA[e], e); else { o.i--; o.t += PL[o.i + 1] - PL[o.i]; } }
        else break;
        e = PE[o.i]; a = ES[e]; b = ES[e + 1] - 1;
      }
      if (!ok) { release(o); spawnOther(o, false); continue; }
      placeOther(o, e);
      var nh = o.h + Math.atan2(Math.sin(o.hy - o.h), Math.cos(o.hy - o.h)) * Math.min(1, dt * 6), blocked = false;
      if (o.ghost > 0) o.ghost -= dt;
      else for (k2 = 0; k2 < others.length && !blocked; k2++) {
        if (k2 === q) continue;
        p = others[k2];
        if (p.i < 0 || Math.abs(p.x - o.nxp) > 14 || Math.abs(p.z - o.nzp) > 14 || Math.abs(p.y - o.y) > 3.5) continue;     /* one over a bridge, one under it */
        var P2 = TYPES[p.type];
        if (!boxHit(o.nxp, o.nzp, nh, myL, T.W, p.x, p.z, p.h, P2.L, P2.W)) continue;
        /* the car behind gives way, and no car may move into another beside it */
        if (!boxHit(o.x, o.z, o.h, myL, T.W, p.x, p.z, p.h, P2.L, P2.W) || (p.x - o.x) * Math.cos(nh) - (p.z - o.z) * Math.sin(nh) > -0.5) {
          blocked = true;
          /* each in front of the other (bad road shapes can do this): nobody can give way, so ease through sooner */
          if ((o.x - p.x) * Math.cos(p.h) - (o.z - p.z) * Math.sin(p.h) > -0.5) o.stuck = (o.stuck || 0) + dt * 3;
        }
      }
      if (blocked) {
        o.i = si; o.t = st; o.dir = sd; o.fromV = sfv; o.v = 0; o.stuck = (o.stuck || 0) + dt;
        e = PE[o.i];
        /* a car stuck for long out of sight is moved elsewhere; in sight it eases through rather than freeze forever */
        if (o.stuck > 7) { if (Math.hypot(o.x - car.x, o.z - car.z) > 90) { release(o); spawnOther(o, false); continue; } o.ghost = 2.5; o.stuck = 0; }
      } else {
        o.stuck = 0; o.x = o.nxp; o.z = o.nzp; o.h = nh;
      }
      sl = PL[o.i + 1] - PL[o.i] || 1;
      var t = clamp(o.t / sl, 0, 1);
      var road = hAt(o.i, t), hf = road, hr = road, ax = myL * 0.3, deck = PB[o.i];
      if (Math.abs(o.x - car.x) < 170 && Math.abs(o.z - car.z) < 170) {     /* close by, the wheels stand on the drawn road */
        if (roadField(o.x + Math.cos(o.h) * ax, o.z - Math.sin(o.h) * ax, deck) && Math.abs(FL.h - road) < 2.5) hf = FL.h;
        if (roadField(o.x - Math.cos(o.h) * ax, o.z + Math.sin(o.h) * ax, deck) && Math.abs(FL.h - road) < 2.5) hr = FL.h;
      } else { hf += PM[o.i] * o.dir * ax; hr -= PM[o.i] * o.dir * ax; }
      o.y = (hf + hr) / 2 + 0.01;
      var pt = Math.atan2(hf - hr, ax * 2) + clamp(-(target - o.v) * 0.004, -0.02, 0.02);
      o.pitch += (pt - o.pitch) * Math.min(1, dt * 5);
    }
    typeMeshes.forEach(function (tm) { tm.used = 0; tm.usedF = 0; });
    var nb = 0;
    for (q = 0; q < others.length; q++) {
      o = others[q];
      if (o.i < 0) continue;
      var tmz = typeMeshes[o.type], near = Math.hypot(o.x - camera.position.x, o.z - camera.position.z) < 75;
      if (near ? tmz.used >= tmz.max : tmz.usedF >= tmz.max) continue;
      o.bob += dt * (1 + o.v * 0.4);
      qtmp.setFromEuler(eTmp.set(Math.sin(o.bob * 1.7) * 0.004 * Math.min(1, o.v / 5), o.h, o.pitch, 'YZX'));
      mtmp.compose(vtmp.set(o.x, o.y + Math.sin(o.bob * 2.3) * 0.006, o.z), qtmp, stmp);
      if (near) { tmz.paint.setMatrixAt(tmz.used, mtmp); tmz.glass.setMatrixAt(tmz.used, mtmp); tmz.paint.setColorAt(tmz.used, o.col); o.slot = tmz.used; tmz.used++; }
      else { tmz.paintF.setMatrixAt(tmz.usedF, mtmp); tmz.glassF.setMatrixAt(tmz.usedF, mtmp); tmz.paintF.setColorAt(tmz.usedF, o.col); o.slot = tmz.usedF; tmz.usedF++; }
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
        if (nr) { tm.paint.setMatrixAt(tm.used, mtmp); tm.glass.setMatrixAt(tm.used, mtmp); tm.paint.setColorAt(tm.used, o.col); tm.used++; blobAt(nb++, o.x, o.y, o.z, o.h, TYPES[o.type].L * 0.62, TYPES[o.type].W * 0.7); }
        else { tm.paintF.setMatrixAt(tm.usedF, mtmp); tm.glassF.setMatrixAt(tm.usedF, mtmp); tm.paintF.setColorAt(tm.usedF, o.col); tm.usedF++; }
      });
    }
    typeMeshes.forEach(function (tm) {
      tm.paint.count = tm.used; tm.paint.instanceMatrix.needsUpdate = true;
      tm.glass.count = tm.used; tm.glass.instanceMatrix.needsUpdate = true;
      if (tm.paint.instanceColor) tm.paint.instanceColor.needsUpdate = true;
      tm.paintF.count = tm.usedF; tm.paintF.instanceMatrix.needsUpdate = true;
      tm.glassF.count = tm.usedF; tm.glassF.instanceMatrix.needsUpdate = true;
      if (tm.paintF.instanceColor) tm.paintF.instanceColor.needsUpdate = true;
    });
    blobUsed.cars = nb;
  }
  var eTmp = new THREE.Euler();

  /* soft contact shadows under traffic and pedestrians */
  var BLOBS = 600, blobUsed = { cars: 0, peds: 0 };
  var blobMesh = (function () {
    var c = document.createElement('canvas'); c.width = c.height = 64;
    var g = c.getContext('2d'), gr = g.createRadialGradient(32, 32, 4, 32, 32, 32);
    gr.addColorStop(0, 'rgba(0,0,0,0.65)'); gr.addColorStop(0.6, 'rgba(0,0,0,0.35)'); gr.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = gr; g.fillRect(0, 0, 64, 64);
    var t = new THREE.CanvasTexture(c);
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
      [[2.18, 0.69, 0.53], [2.18, 0.69, -0.53]].forEach(function (p) { lp.set(p[0], p[1], p[2]).applyMatrix4(carG.matrixWorld); put(lp.x, lp.y, lp.z, 1.0, 0.9, 0.7, 1.5); });
      var br2 = car.brake ? 1 : 0.45;
      [[-2.16, 0.84, 0.6], [-2.16, 0.84, -0.6]].forEach(function (p) { lp.set(p[0], p[1], p[2]).applyMatrix4(carG.matrixWorld); put(lp.x, lp.y, lp.z, br2, 0.03, 0.02, car.brake ? 1.2 : 0.8); });
    }
    for (var k = n; k < CARGLOW_N; k++) cgSize[k] = 0;
    cgGeo.attributes.position.needsUpdate = true; cgGeo.attributes.color.needsUpdate = true; cgGeo.attributes.size.needsUpdate = true;
  }
