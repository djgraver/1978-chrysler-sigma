  /* ==========================================================
     THE DRIVER (v8, smooth since v18)
     Sits in the right-hand seat and never leaves the car. A sculpted head (brow, cheekbones, jaw and chin), a moustache
     and long sideburns, a feathered 70s shag parted in the middle, aviators with orange glass, a burnt-orange
     shirt with a huge collar over a brown corduroy jacket with wide lapels, a medallion, and flares.
     The hands grip the rim and follow it round; the head looks into the corners.
     All coordinates are the car's own (x forward, y up, z right).
     ========================================================== */
  var Driver = (function () {
    var root = new THREE.Group(), headG = new THREE.Group(), torsoG = new THREE.Group();
    carG.add(root); root.position.y = sigma.cab;
    /* weave: 0 none, 1 cloth that creases, 2 corduroy, 3 hair, 4 skin */
    var WEAVE = [
      '{ float an = atan(vLq.z, vLq.x), px = max(fwidth(vLq.y) + fwidth(an) * 0.04, 0.0001), h = 0.0;',
      '  #if WEAVE == 1 || WEAVE == 2',
      '  h = 0.0045 * dnoise(vec2(an * 1.7 + 3.0, vLq.y * 7.0 * uLong)) + 0.0028 * dnoise(vec2(an * 2.0 + vLq.y * 9.0 * uLong, vLq.y * 21.0 * uLong)); h *= 1.0 - smoothstep(0.004, 0.02, px);',
      '  #endif',
      '  #if WEAVE == 2',
      '  float rib = sin(an * 150.0), rk = 1.0 - smoothstep(0.0006, 0.002, fwidth(an) * 0.05); h += 0.0006 * rib * rk; diffuseColor.rgb *= 1.0 + 0.25 * rib * rk;',
      '  #endif',
      '  #if WEAVE == 3',
      '  h = 0.004 * dnoise(vec2(an * 24.0, vLq.y * 30.0)) + 0.002 * dnoise(vec2(an * 70.0, vLq.y * 40.0)); h *= 1.0 - smoothstep(0.002, 0.012, px);',
      '  #endif',
      '  vec3 sx = dFdx(-vViewPosition), sy = dFdy(-vViewPosition), r1 = cross(sy, normal), r2 = cross(normal, sx); float det = dot(sx, r1); vec3 gr = sign(det) * (dFdx(h) * r1 + dFdy(h) * r2); if (h != 0.0) normal = normalize(abs(det) * normal - gr); }'
    ].join('\n');
    function M(hex, rough, metal, extra, weave) {
      return litMaterial(std(Object.assign({ color: new THREE.Color(hex), roughness: rough, metalness: metal || 0 }, extra || {})),
        { key: 'drv18' + (weave || 0) + (extra && extra.transparent ? 't' : '') + (extra && extra.side ? 'd' : ''), defines: { WEAVE: weave || 0 }, vhead: 'varying vec3 vLq;\n', vmain: 'vLq = position;', fhead: 'varying vec3 vLq; const float uLong = 0.6;\n', normal: weave ? WEAVE : '' });
    }
    var mSkin = M('#c98b62', 0.62), mSkinD = M('#a8704f', 0.7), mHair = M('#4a2a15', 0.62, 0, null, 3), mJacket = M('#4c2e1b', 0.94, 0, null, 2), mJacketD = M('#3b2314', 0.95),
        mShirt = M('#c4561d', 0.7, 0, { side: THREE.DoubleSide }), mShirtS = M('#c75a20', 0.7, 0, null, 1), mPants = M('#86663f', 0.88, 0, null, 1), mShoe = M('#2b1a0f', 0.45),
        mGold = M('#c9a24a', 0.28, 1), mLens = M('#ff7a14', 0.04, 0.1, { transparent: true, opacity: 0.58, depthWrite: false }),
        mDark = M('#231812', 0.6), mLip = M('#a8664c', 0.6), mBelt = M('#2a1a10', 0.5), mLapel = M('#4c2e1b', 0.94, 0, { side: THREE.DoubleSide });
    mLens.emissive = new THREE.Color('#5a1e00'); mLens.emissiveIntensity = 0.35;
    function mesh(g, m, parent, shadow) { var o = new THREE.Mesh(g, m); o.castShadow = shadow !== false; o.receiveShadow = true; (parent || root).add(o); return o; }
    var up = new THREE.Vector3(0, 1, 0), tmpV = new THREE.Vector3();
    /* a unit-height tapered limb (few sides, faceted) stretched between two points every frame */
    function limb(r0, r1, m, parent, sides) { var g = new THREE.CylinderGeometry(r1, r0, 1, 24, 6); g.translate(0, 0.5, 0); return mesh(g, m, parent); }
    function span(o, a, b) { tmpV.subVectors(b, a); var L = tmpV.length(); o.position.copy(a); o.quaternion.setFromUnitVectors(up, tmpV.normalize()); o.scale.set(1, L, 1); }
    function joint(r, m, parent) { return mesh(new THREE.SphereGeometry(r, 20, 14), m, parent); }
    /* reshape a geometry's vertices with f(v) -> v (v is a Vector3, changed in place) */
    function sculpt(g, f) {
      if (g.index) g = g.toNonIndexed();
      var p = g.attributes.position, v = new THREE.Vector3();
      for (var i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i); f(v); p.setXYZ(i, v.x, v.y, v.z); }
      creaseNormals(g, 62); return g;
    }
    /* a box with its upright edges rounded off */
    function soft(v, hx, hz, k) { var a = clamp(v.x / hx, -1, 1), b = clamp(v.z / hz, -1, 1); v.x *= Math.sqrt(1 - k * b * b / 2); v.z *= Math.sqrt(1 - k * a * a / 2); }
    function gauss(x, s) { return Math.exp(-(x * x) / (2 * s * s)); }
    var Z = 0.37;

    /* ---- legs: thighs along the seat, shins down to the pedals, flared at the hem ---- */
    var hipL = new THREE.Vector3(0.02, 0.62, Z - 0.1), hipR = new THREE.Vector3(0.02, 0.62, Z + 0.1);
    var kneeL = new THREE.Vector3(0.33, 0.7, Z - 0.11), kneeR = new THREE.Vector3(0.33, 0.7, Z + 0.12);
    var footL = new THREE.Vector3(0.6, 0.485, Z - 0.12), footR = new THREE.Vector3(0.63, 0.49, Z + 0.13);      /* v15: on the pedals, above the floor; the shoes used to hang out under the car */
    [[hipL, kneeL, footL], [hipR, kneeR, footR]].forEach(function (l) {
      span(limb(0.088, 0.066, mPants, null, 8), l[0], l[1]);
      joint(0.064, mPants).position.copy(l[1]);
      /* the flare: narrow below the knee, then wide over the shoe */
      var a = l[1], b = l[2], mid = a.clone().lerp(b, 0.55);
      span(limb(0.06, 0.05, mPants, null, 8), a, mid);
      span(limb(0.05, 0.105, mPants, null, 8), mid, b.clone().add(new THREE.Vector3(0, -0.03, 0)));
      /* shoe: a chunky platform with a rounded toe */
      var sg = sculpt(new THREE.BoxGeometry(0.28, 0.1, 0.11, 14, 5, 8), function (v) {
        if (v.y > 0) { v.z *= 1 - 0.28 * v.y / 0.05; } soft(v, 0.14, 0.055, 0.5);
        if (v.x > 0.07) { var t = (v.x - 0.07) / 0.07; v.z *= 1 - 0.35 * t * t; v.y -= 0.015 * t * (v.y > 0 ? 1 : 0); }
        if (v.y < 0) v.y -= 0.012;
      });
      var sh = mesh(sg, mShoe); sh.position.copy(b).add(new THREE.Vector3(0.07, -0.02, 0)); sh.rotation.z = 0.4;
    });
    /* hips and seat */
    var pel = sculpt(new THREE.BoxGeometry(0.3, 0.18, 0.37, 10, 8, 12), function (v) { soft(v, 0.15, 0.185, 0.6); if (Math.abs(v.y) > 0.06) v.multiply(tmpV.set(0.94, 1, 0.94)); var r = Math.abs(v.z) / 0.185; v.x *= 1 - 0.12 * r * r; if (v.y < 0) v.z *= 0.95; });
    mesh(pel, mPants).position.set(-0.01, 0.635, Z);
    var belt = mesh(new THREE.BoxGeometry(0.22, 0.035, 0.36), mBelt); belt.position.set(0.035, 0.71, Z); belt.rotation.z = 0.19;
    var buckle = mesh(new THREE.BoxGeometry(0.01, 0.045, 0.06), mGold); buckle.position.set(0.15, 0.715, Z); buckle.rotation.z = 0.19;

    /* ---- torso, leaning back into the seat ---- */
    root.add(torsoG); torsoG.position.set(0.02, 0.6, Z); torsoG.rotation.z = 0.19; torsoG.scale.setScalar(0.9);
    /* the jacket body: chest broader than the waist, square shoulders, a little round in the back */
    var body = sculpt(new THREE.BoxGeometry(0.22, 0.47, 0.4, 12, 22, 20), function (v) {
      soft(v, 0.11, 0.2, 0.62); v.x *= 1.1;
      var y = (v.y + 0.235) / 0.47;                                    /* 0 at the waist, 1 at the shoulders */
      var w = 0.84 + 0.16 * Math.min(1, y / 0.8);                       /* waist to chest */
      var r0 = Math.abs(v.z) / 0.2;
      v.z *= w; v.x *= 0.9 + 0.1 * y;
      if (y > 0.6) v.y -= r0 * r0 * 0.07 * sstep(0.6, 1, y);           /* shoulders slope off from the neck */
      if (y > 0.9) { v.x *= 0.75; v.z *= r0 < 0.4 ? 0.8 : 1; }           /* the top closes in round the collar */
      var r = Math.abs(v.z) / 0.2; if (r > 0.7) v.x *= 1 - 0.25 * (r - 0.7) / 0.3;   /* round the sides */
      if (v.x < 0) v.x *= 1.05;
      v.y += 0.235;
    });
    mesh(body, mJacket, torsoG);
    var CHEST = 0.113;   /* just in front of the chest, torso frame */
    /* the shirt in a deep V, the collar points lying out over the lapels, and the lapels themselves */
    var vee = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(CHEST + 0.004, 0.45, -0.085), new THREE.Vector3(CHEST + 0.004, 0.45, 0.085), new THREE.Vector3(CHEST + 0.006, 0.16, 0)]);
    vee.computeVertexNormals(); mesh(vee, mShirt, torsoG, false);
    var med = mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.004, 8), mGold, torsoG, false); med.position.set(CHEST + 0.012, 0.31, 0); med.rotation.z = Math.PI / 2;
    var chain = mesh(new THREE.TorusGeometry(0.06, 0.0025, 3, 10, Math.PI), mGold, torsoG, false); chain.position.set(CHEST + 0.008, 0.375, 0); chain.rotation.set(0, Math.PI / 2, Math.PI);
    chain.scale.set(1, 1.1, 1);
    [-1, 1].forEach(function (sd) {
      /* collar point: a long flat wedge from the neck out over the lapel */
      var c = new THREE.BufferGeometry().setFromPoints([
        new THREE.Vector3(CHEST - 0.01, 0.47, sd * 0.035), new THREE.Vector3(CHEST + 0.012, 0.445, sd * 0.15), new THREE.Vector3(CHEST + 0.016, 0.3, sd * 0.115),
        new THREE.Vector3(CHEST - 0.01, 0.47, sd * 0.035), new THREE.Vector3(CHEST + 0.016, 0.3, sd * 0.115), new THREE.Vector3(CHEST + 0.008, 0.4, sd * 0.05)]);
      c.computeVertexNormals(); mesh(c, mShirt, torsoG, false);
      /* wide 70s lapel: notch at the top, rolling down to the single button */
      var lp = new THREE.BufferGeometry().setFromPoints([
        new THREE.Vector3(CHEST + 0.008, 0.43, sd * 0.09), new THREE.Vector3(CHEST + 0.006, 0.41, sd * 0.19), new THREE.Vector3(CHEST + 0.012, 0.3, sd * 0.17),
        new THREE.Vector3(CHEST + 0.008, 0.43, sd * 0.09), new THREE.Vector3(CHEST + 0.012, 0.3, sd * 0.17), new THREE.Vector3(CHEST + 0.012, 0.15, sd * 0.012)]);
      lp.computeVertexNormals(); mesh(lp, mLapel, torsoG, false);
      /* shoulder pads under the jacket */
      var sp = joint(0.07, mJacket, torsoG); sp.position.set(0.0, 0.415, sd * 0.175); sp.scale.set(0.95, 0.7, 1);
      /* a patch pocket low on the jacket */
      var pk = mesh(new THREE.BoxGeometry(0.006, 0.07, 0.09), mJacketD, torsoG, false); pk.position.set(CHEST + 0.004, 0.08, sd * 0.11);
    });
    var coll = mesh(new THREE.CylinderGeometry(0.075, 0.085, 0.07, 24, 2, true, Math.PI * 0.75, Math.PI * 1.5), mLapel, torsoG); coll.position.set(-0.005, 0.47, 0); coll.rotation.y = Math.PI;
    var btn = mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.006, 6), mJacketD, torsoG, false); btn.position.set(CHEST + 0.014, 0.14, 0); btn.rotation.z = Math.PI / 2;

    /* ---- neck and head ---- */
    var neck = mesh(new THREE.CylinderGeometry(0.046, 0.054, 0.1, 24), mSkin, torsoG); neck.position.set(0.0, 0.51, 0);
    torsoG.add(headG); headG.position.set(0.0, 0.56, 0);
    /* the skull and face, sculpted from a low sphere: brow, sockets, cheekbones, a squarer jaw and a chin */
    var head = sculpt(new THREE.SphereGeometry(1, 44, 34), function (v) {
      var x = v.x, y = v.y, z = v.z, az = Math.abs(z);
      var jaw = y < -0.15 ? Math.min(1, (-0.15 - y) / 0.75) : 0;
      z *= 1 - 0.3 * jaw;                                  /* face narrows to the jaw */
      if (x < 0) x *= 1 - 0.55 * jaw;                      /* the back of the jaw tucks in under the skull */
      if (x < 0 && y > -0.1) x *= 1.08;                    /* fuller back of the head */
      if (x > 0.3) {
        x += 0.07 * gauss(y - 0.32, 0.12) * (1 - az);      /* brow ridge */
        x -= 0.09 * gauss(y - 0.12, 0.1) * gauss(az - 0.42, 0.16);   /* eye sockets */
        z += Math.sign(z) * 0.06 * gauss(y + 0.02, 0.14) * gauss(az - 0.62, 0.15);   /* cheekbones */
        x += 0.1 * gauss(y + 0.78, 0.14) * gauss(az, 0.28);   /* chin */
        x -= 0.04 * gauss(y + 0.4, 0.1) * gauss(az - 0.55, 0.2);   /* hollow cheeks */
      }
      if (y < -0.7) y = -0.7 - (-0.7 - y) * 0.6;           /* flatter under the chin */
      v.set(x * 0.1, y * 0.122, z * 0.085);
    });
    mesh(head, mSkin, headG).position.set(0.012, 0.075, 0);
    var HF = 0.112;   /* front of the face at eye height */
    /* nose: a faceted wedge */
    var ng = new THREE.BufferGeometry();
    ng.setAttribute('position', new THREE.Float32BufferAttribute([
      0, 0.035, 0, 0.034, -0.012, 0, 0, -0.018, 0.016,   0, 0.035, 0, 0, -0.018, -0.016, 0.034, -0.012, 0,
      0, -0.018, 0.016, 0.034, -0.012, 0, 0, -0.018, -0.016], 3));
    ng.computeVertexNormals();
    mesh(ng, mSkin, headG).position.set(HF - 0.006, 0.062, 0);
    [-1, 1].forEach(function (sd) {
      var ear = mesh(new THREE.SphereGeometry(0.024, 14, 10), mSkinD, headG); ear.scale.set(0.55, 1.15, 0.4); ear.position.set(0.0, 0.07, sd * 0.086);
      /* eyebrows, sideburns down to the jaw, and the eyes behind the glass */
      var br = mesh(new THREE.BoxGeometry(0.008, 0.008, 0.036), mHair, headG, false); br.position.set(HF + 0.002, 0.104, sd * 0.036); br.rotation.x = sd * 0.15;
      var sb = mesh(new THREE.BoxGeometry(0.03, 0.075, 0.012), mHair, headG); sb.position.set(0.035, 0.035, sd * 0.081); sb.rotation.z = -0.15;
      var eye = mesh(new THREE.BoxGeometry(0.004, 0.009, 0.018), mDark, headG, false); eye.position.set(HF - 0.012, 0.079, sd * 0.034);
    });
    /* a full moustache over the lip, the mouth, and a hint of the lower lip */
    var mu = sculpt(new THREE.BoxGeometry(0.018, 0.016, 0.07, 4, 4, 16), function (v) { soft(v, 0.009, 0.035, 0.8); var t = Math.abs(v.z) / 0.035; v.y -= 0.012 * t * t; v.x -= 0.006 * t * t; });
    mesh(mu, mHair, headG, false).position.set(HF - 0.002, 0.026, 0);
    var lip = mesh(new THREE.BoxGeometry(0.008, 0.007, 0.034), mLip, headG, false); lip.position.set(HF - 0.008, 0.006, 0);
    /* hair: a feathered shag, parted in the middle, over the ears and down to the collar, all in facets */
    var cap = sculpt(new THREE.SphereGeometry(1, 40, 22, 0, Math.PI * 2, 0, Math.PI * 0.58), function (v) {
      v.x *= v.x > 0 ? 1.03 : 1.08; v.y = v.y * 1.05 + 0.02 * Math.abs(v.z) - 0.025 * gauss(v.z, 0.12) * (v.x > 0 ? 1 : 0.5);   /* centre part */
      if (v.x > 0.25 && v.y < 0.45) v.y += (v.x - 0.25) * 0.75 * (1 - Math.abs(v.z) * 0.6);       /* the forehead shows, the sides come down */
      if (v.x < -0.2 && v.y < 0.2) v.y -= 0.12;                                                  /* longer at the back */
      v.multiplyScalar(0.112);
    });
    mesh(cap, mHair, headG).position.set(0.005, 0.088, 0);
    [-1, 1].forEach(function (sd) {
      /* the wings: thick feathered sides swept back over the ears */
      var wing = sculpt(new THREE.IcosahedronGeometry(1, 6), function (v) {
        v.x *= 0.075; v.y *= 0.085; v.z *= 0.034;
        if (v.y < 0) { v.x *= 0.85; v.z *= 0.8; }
        if (v.x > 0.02) v.y += (v.x - 0.02) * 0.6;           /* feathered back from the face */
      });
      var w = mesh(wing, mHair, headG); w.position.set(-0.012, 0.075, sd * 0.084); w.rotation.x = sd * 0.12;
      /* a feathered sweep back from the temples */
      var fr = sculpt(new THREE.IcosahedronGeometry(1, 5), function (v) { v.x *= 0.055; v.y *= 0.02; v.z *= 0.035; });
      var f = mesh(fr, mHair, headG); f.position.set(0.06, 0.15, sd * 0.07); f.rotation.set(sd * 0.5, 0, 0.15);
    });
    /* the back: long layers down to the collar */
    var backH = sculpt(new THREE.IcosahedronGeometry(1, 6), function (v) { v.x *= 0.07; v.y *= 0.115; v.z *= 0.1; if (v.y < -0.05) v.x -= 0.015; });
    mesh(backH, mHair, headG).position.set(-0.062, 0.035, 0);
    /* aviators: big teardrop lenses in orange glass on a thin gold wire */
    [-1, 1].forEach(function (sd) {
      var lg = new THREE.CircleGeometry(0.031, 36); lg.scale(1.15, 1.0, 1); lg.translate(0, -0.006, 0);
      var pos = lg.attributes.position; for (var i = 0; i < pos.count; i++) { var y = pos.getY(i); if (y < -0.006) pos.setX(i, pos.getX(i) * (1 - (y + 0.006) * -5)); }
      var lens = mesh(lg, mLens, headG, false); lens.position.set(HF + 0.004, 0.074, sd * 0.038); lens.rotation.y = Math.PI / 2; lens.renderOrder = 5;
      var rim = mesh(new THREE.TorusGeometry(0.034, 0.0022, 8, 36), mGold, headG, false); rim.position.copy(lens.position); rim.rotation.y = Math.PI / 2; rim.scale.set(1.1, 1.02, 1);
      var temple = mesh(new THREE.BoxGeometry(0.11, 0.003, 0.003), mGold, headG, false); temple.position.set(0.055, 0.084, sd * 0.08);
    });
    var bridge = mesh(new THREE.BoxGeometry(0.003, 0.003, 0.02), mGold, headG, false); bridge.position.set(HF + 0.006, 0.09, 0);

    /* ---- arms: shoulders to hands on the wheel, solved every frame ---- */
    var upL = limb(0.054, 0.047, mJacket), upR = limb(0.054, 0.047, mJacket), loL = limb(0.047, 0.04, mJacket), loR = limb(0.047, 0.04, mJacket);
    var elL = joint(0.05, mJacket), elR = joint(0.05, mJacket);
    var cuffL = limb(0.043, 0.043, mShirtS, null, 6), cuffR = limb(0.043, 0.043, mShirtS, null, 6);
    /* a hand that grips: the palm and fingers wrap round the rim, the thumb lies along it */
    function makeHand() {
      var g = new THREE.Group(); root.add(g);
      /* the back of the hand, four fingers of three joints curled round the rim, and the thumb along it */
      var parts = [], q = new THREE.Quaternion(), zA = new THREE.Vector3(0, 0, 1), a = new THREE.Vector3(), d = new THREE.Vector3(), m = new THREE.Matrix4(), one = new THREE.Vector3(1, 1, 1);
      parts.push(sculpt(new THREE.BoxGeometry(0.092, 0.03, 0.084, 12, 6, 12), function (v) { soft(v, 0.046, 0.042, 0.5); var e = Math.abs(v.z) / 0.042; v.y *= 1 - 0.45 * e * e; if (v.x < 0) { v.z *= 1 + v.x * 6; v.y *= 1 - v.x * 2; } v.y += 0.004 * (1 - e * e); v.x -= 0.006; }));
      function bone(p, dir, len, r0) { var c = new THREE.CapsuleGeometry(r0, len, 5, 14); q.setFromUnitVectors(up, d.copy(dir).normalize()); m.compose(a.copy(p).addScaledVector(d, len / 2), q, one); c.applyMatrix4(m); parts.push(c.toNonIndexed()); p.addScaledVector(d, len); }
      for (var f = 0; f < 4; f++) {
        var zf = -0.031 + f * 0.0205, k = [0.86, 0.97, 1, 0.93][f], p = new THREE.Vector3(0.036, 0.003, zf), t = -0.45;
        [[0.033, 0.0098], [0.024, 0.0090], [0.017, 0.0082]].forEach(function (b, n) { bone(p, new THREE.Vector3(Math.cos(t), Math.sin(t), 0), b[0] * k, b[1]); t -= n ? 0.85 : 1.05; });
      }
      var tp = new THREE.Vector3(-0.018, 0.0, 0.032); bone(tp, new THREE.Vector3(0.75, 0.02, 0.5), 0.034, 0.0125); bone(tp, new THREE.Vector3(0.9, -0.18, 0.12), 0.027, 0.0108);
      mesh(mergeGeos(parts), mSkin, g);
      return g;
    }
    var handL = makeHand(), handR = makeHand();
    var C0 = new THREE.Vector3(0.47, 0.885, 0.37), U = new THREE.Vector3(0.408, 0.913, 0), Wv = new THREE.Vector3(0, 0, 1), RIM = 0.19;
    var sh = new THREE.Vector3(), hd = new THREE.Vector3(), el = new THREE.Vector3(), pole = new THREE.Vector3(), lap = new THREE.Vector3(), wrist = new THREE.Vector3(), m4 = new THREE.Matrix4();
    var hx = new THREE.Vector3(), hy = new THREE.Vector3(), hz = new THREE.Vector3(), hm = new THREE.Matrix4();
    function solve(S, H, side, upper, lower, elbow, cuff, hand, tangent) {
      var L1 = 0.29, L2 = 0.28; tmpV.subVectors(H, S); var d = Math.min(tmpV.length(), L1 + L2 - 0.002), dir = tmpV.normalize().clone();
      var a = (L1 * L1 - L2 * L2 + d * d) / (2 * d), h = Math.sqrt(Math.max(0, L1 * L1 - a * a));
      pole.set(-0.1, -1, side * 0.6); pole.addScaledVector(dir, -pole.dot(dir)).normalize();
      el.copy(S).addScaledVector(dir, a).addScaledVector(pole, h);
      var Hc = S.clone().addScaledVector(dir, d);
      wrist.copy(el).lerp(Hc, 0.86);
      span(upper, S, el); span(lower, el, wrist); span(cuff, wrist, Hc); elbow.position.copy(el);
      hand.position.copy(Hc).addScaledVector(dir, 0.035);
      /* orient the hand: forward along the forearm, across the rim's tangent */
      hx.subVectors(Hc, el).normalize(); hz.copy(tangent).addScaledVector(hx, -tangent.dot(hx)).normalize(); hy.crossVectors(hz, hx);
      hm.makeBasis(hx, hy, hz); hand.quaternion.setFromRotationMatrix(hm);
    }
    /* join what does not move on its own, keep it out of the reflections, and throw shadows only for the driver's own view: from outside
       the car's body has them already */
    (function () {
      var movers = [torsoG, headG, upL, upR, loL, loR, elL, elR, cuffL, cuffR, handL, handR]; movers.forEach(function (o) { o.userData.moves = true; });
      [mSkin, mSkinD, mJacketD, mShirt, mShoe, mGold, mLens, mDark, mLip, mBelt, mLapel].forEach(function (m) { m.userData.free = true; });
      [root, torsoG, headG].forEach(weldParts); noProbe(root);
    })();
    function shadows(on) { root.traverse(function (o) { if (o.isMesh) o.castShadow = on; }); }
    shadows(false);
    var tang = new THREE.Vector3(), bkP = new THREE.Vector3(), bkT = new THREE.Vector3();
    var state = { look: 0, glance: 0, glanceT: 3, slump: 0, breath: 0, alive: 1 };
    function update(dt, camMode) {
      state.breath += dt * (state.alive > 0.5 ? 1.6 : 1.6 * state.alive + 0.05);
      var sl = state.slump;
      torsoG.rotation.z = 0.19 - sl * 0.3;
      torsoG.scale.set(0.9 * (1 + Math.sin(state.breath) * 0.012 * state.alive), 0.9, 0.9);
      /* look into the corners, now and then a glance to the side or the mirror */
      state.glanceT -= dt;
      if (state.glanceT < 0) { state.glance = Math.random() < 0.5 ? (Math.random() - 0.5) * 1.4 : 0; state.glanceT = 2 + Math.random() * 5; }
      var want = (car.sIn * 0.55 + state.glance * 0.5) * (1 - sl);
      state.look += (want - state.look) * Math.min(1, dt * 3);
      headG.rotation.set(0, state.look, -sl * 0.55);
      headG.visible = camMode !== 1;
      /* hands at ten and two, following the rim as it turns, and later resting in the lap */
      var th = clamp(-car.steer * 14, -1.4, 1.4);
      torsoG.updateMatrix(); m4.copy(torsoG.matrix);
      [[-1, upL, loL, elL, cuffL, handL], [1, upR, loR, elR, cuffR, handR]].forEach(function (A) {
        var sd = A[0];
        sh.set(0.0, 0.42, sd * 0.2).applyMatrix4(m4);
        var phi = sd * 1.05 + th;
        hd.copy(C0).addScaledVector(U, Math.cos(phi) * RIM).addScaledVector(Wv, Math.sin(phi) * RIM);
        tang.copy(U).multiplyScalar(-Math.sin(phi)).addScaledVector(Wv, Math.cos(phi));
        lap.set(0.2, 0.72, Z + sd * 0.09);
        /* v12: in the driver's seat the left hand holds the street directory */
        if (sd < 0) { var bw = MapBook.grip(bkP, bkT); if (bw > 0) { hd.lerp(bkP, bw); tang.lerp(bkT, bw).normalize(); } }
        hd.lerp(lap, sl);
        solve(sh, hd, sd, A[1], A[2], A[3], A[4], A[5], tang);
      });
    }
    function reset() { state.slump = 0; state.alive = 1; }
    return { shadows: shadows, update: update, state: state, reset: reset, root: root };
  })();
