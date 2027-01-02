  /* ==========================================================
     PEDESTRIANS (v15)
     Instanced figures with real proportions, knees and elbows, painted faces and 1978 clothes, and a clockwork inside.
     Every joint is bent in the vertex shader from one phase per person: the hips, knees and ankles follow a real walking
     gait and the lower foot always carries the weight, but time runs through them in ticks, like a wound-up toy. They all
     keep step with each other, and with the radio if it is on. Heads turn in clicks, all on the same tick, and some
     people have a key in their back. The Sigma passes through them, but they skip out of its way.
     ========================================================== */
  var PED_MAX = 420, PED_NEAR = 56, pedCount = 260;
  var peds = [];
  /* what a person can carry or wear, as bits; a part that is not worn is shrunk to nothing in the shader */
  var WEAR = { longHair: 1, afro: 2, hat: 4, tache: 8, bag: 16, caseB: 32, key: 64, shades: 128, suit: 256, dress: 512, brolly: 1024, beanie: 2048, fringe: 4096 };
  /* build: 0 trousers, 1 skirt or dress, 2 long coat. fine: 1 close to, 0 far away */
  function pedGeometry(build, fine) {
    var P = [], NN = [], K = [], woman = build === 1, SD = fine ? 20 : 8;
    /* kind: 0 top, 1 skin, 2 trousers or skirt, 3 shoes, 4 hair, 5 second colour, 6 metal, 7 leather, 8 dark, 9 head
       limb: 0 body, 1 left leg, 2 right leg, 3 left arm, 4 right arm, 5 head, 6 skirt, 7 the key */
    function put(g, kind, limb, wear, x, y, z) {
      g.computeVertexNormals(); if (g.index) g = g.toNonIndexed();
      var p = g.getAttribute('position').array, n = g.getAttribute('normal').array;
      for (var i = 0; i < p.length; i += 3) { P.push(p[i] + (x || 0), p[i + 1] + (y || 0), p[i + 2] + (z || 0)); NN.push(n[i], n[i + 1], n[i + 2]); K.push(kind, limb, wear || 0); }
    }
    /* a limb or a body from cross-sections: [height, half depth, half width, forward, sideways]; sq squares the section off a little */
    function loft(rings, kind, limb, wear, sq, open) {
      /* close to, the sections between are filled in along a curve, so that limbs have no flat bands */
      if (fine && rings.length > 2) { var R2 = []; for (var ri = 0; ri < rings.length - 1; ri++) { var q0 = rings[Math.max(0, ri - 1)], q1 = rings[ri], q2 = rings[ri + 1], q3 = rings[Math.min(rings.length - 1, ri + 2)]; R2.push(q1); R2.push([0, 1, 2, 3, 4].map(function (k) { var a = q0[k] || 0, b = q1[k] || 0, c = q2[k] || 0, d = q3[k] || 0, m = (-a + 9 * b + 9 * c - d) / 16; return k === 0 ? (b + c) / 2 : Math.max(Math.min(b, c) - 0.002, Math.min(Math.max(b, c) + 0.002, m)); })); } R2.push(rings[rings.length - 1]); rings = R2; }
      if (!fine && rings.length > 4) rings = rings.filter(function (r, i) { return i % 2 === 0 || i === rings.length - 1; });
      var pos = [], idx = [], n = rings.length, i, k, e = sq || 1;
      rings.forEach(function (r) {
        for (k = 0; k < SD; k++) { var a = (k + 0.5) / SD * Math.PI * 2, c = Math.cos(a), s = Math.sin(a); pos.push((r[3] || 0) + r[1] * Math.sign(c) * Math.pow(Math.abs(c), e), r[0], (r[4] || 0) + r[2] * Math.sign(s) * Math.pow(Math.abs(s), e)); }
      });
      for (i = 0; i < n - 1; i++) for (k = 0; k < SD; k++) { var a0 = i * SD + k, b0 = i * SD + (k + 1) % SD, c0 = a0 + SD, d0 = b0 + SD; idx.push(a0, c0, b0, b0, c0, d0); }
      if (!open) [0, n - 1].forEach(function (q) { var o = pos.length / 3, r = rings[q]; pos.push(r[3] || 0, r[0], r[4] || 0); for (k = 0; k < SD; k++) { var u = q * SD + k, w = q * SD + (k + 1) % SD; if (q) idx.push(o, w, u); else idx.push(o, u, w); } });
      var up = rings[0][0] > rings[n - 1][0];
      if (up) for (i = 0; i < idx.length; i += 3) { var t = idx[i]; idx[i] = idx[i + 1]; idx[i + 1] = t; }
      var g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx);
      put(g, kind, limb, wear);
    }
    function ball(r, sx, sy, sz, kind, limb, wear, x, y, z, f) {
      var g = new THREE.SphereGeometry(r, fine ? 28 : 9, fine ? 20 : 7); g.scale(sx, sy, sz);
      if (f) { var p = g.attributes.position, v = new THREE.Vector3(); for (var i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i); f(v); p.setXYZ(i, v.x, v.y, v.z); } }
      put(g, kind, limb, wear, x, y, z);
    }
    function gauss(x, s) { return Math.exp(-(x * x) / (2 * s * s)); }
    /* legs */
    [[1, -1], [2, 1]].forEach(function (l) {
      var z = l[1] * (woman ? 0.082 : 0.09);
      if (build === 0) {      /* trousers, tight at the knee and flared over the shoe */
        loft([[0.97, 0.088, 0.085, 0, z * 0.95], [0.86, 0.09, 0.084, 0, z], [0.72, 0.077, 0.073, 0.004, z], [0.6, 0.064, 0.061, 0.008, z], [0.53, 0.058, 0.056, 0.01, z], [0.47, 0.055, 0.054, 0.006, z], [0.36, 0.059, 0.057, -0.004, z], [0.22, 0.069, 0.064, -0.006, z], [0.1, 0.087, 0.078, 0.004, z], [0.035, 0.1, 0.088, 0.014, z]], 2, l[0]);
      } else {                /* bare legs or tights, in boots */
        loft([[0.95, 0.08, 0.078, 0, z], [0.8, 0.076, 0.072, 0, z], [0.62, 0.06, 0.056, 0.006, z], [0.52, 0.052, 0.049, 0.01, z], [0.46, 0.047, 0.046, 0.004, z], [0.36, 0.053, 0.05, -0.012, z], [0.24, 0.043, 0.041, -0.01, z], [0.12, 0.034, 0.033, -0.004, z], [0.06, 0.036, 0.034, 0, z]], build === 2 ? 2 : 1, l[0]);
        loft([[0.36, 0.058, 0.055, -0.012, z], [0.24, 0.05, 0.047, -0.01, z], [0.11, 0.044, 0.042, -0.002, z], [0.05, 0.05, 0.042, 0.004, z]], 3, l[0]);
      }
      /* shoes: a round toe on a platform sole */
      var sh = new THREE.BoxGeometry(0.27, 0.075, 0.088, fine ? 4 : 1, 1, fine ? 2 : 1), p = sh.attributes.position;
      for (var i = 0; i < p.count; i++) { var x = p.getX(i), y = p.getY(i), t = Math.max(0, (x - 0.03) / 0.105); p.setZ(i, p.getZ(i) * (1 - 0.45 * t * t)); if (y > 0) p.setY(i, y - 0.028 * Math.min(1, Math.max(0, (x + 0.05) / 0.12))); if (x < -0.1) p.setX(i, x + 0.02); }
      put(sh, 3, l[0], 0, 0.05, 0.0385, z);
    });
    /* body */
    var W = woman ? 0.9 : 1;
    if (build === 0) loft([[0.88, 0.088, 0.12], [0.93, 0.108, 0.158], [0.98, 0.106, 0.16], [1.02, 0.09, 0.14]], 2, 0, 0, 0.9);
    loft(woman ? [[0.98, 0.112, 0.168], [1.04, 0.1, 0.148], [1.1, 0.088, 0.124], [1.17, 0.093, 0.132], [1.24, 0.112, 0.15, 0.012], [1.3, 0.118, 0.157, 0.02], [1.37, 0.1, 0.165, 0.004], [1.42, 0.085, 0.16], [1.46, 0.066, 0.115], [1.49, 0.05, 0.062]]
      : [[0.94, 0.114, 0.172], [1.0, 0.115, 0.17], [1.08, 0.106, 0.157], [1.16, 0.11, 0.165], [1.25, 0.119, 0.183, 0.004], [1.33, 0.12, 0.193, 0.006], [1.4, 0.108, 0.196], [1.452, 0.092, 0.174], [1.492, 0.07, 0.12], [1.526, 0.054, 0.064]], 0, 0, 0, 0.88);
    if (build === 0) loft([[0.88, 0.128, 0.186], [0.96, 0.12, 0.178], [1.08, 0.109, 0.161]], 0, 0, WEAR.suit, 0.88, true);
    if (build === 1) loft([[1.08, 0.092, 0.128], [1.0, 0.118, 0.17], [0.9, 0.13, 0.185], [0.78, 0.146, 0.2], [0.66, 0.166, 0.216], [0.58, 0.182, 0.23]], 2, 6, 0, 1, true);
    if (build === 2) { loft([[1.08, 0.112, 0.166], [0.98, 0.124, 0.18], [0.86, 0.136, 0.192], [0.7, 0.154, 0.206], [0.54, 0.172, 0.22], [0.4, 0.186, 0.232]], 0, 6, 0, 0.92, true); loft([[1.095, 0.116, 0.17], [1.055, 0.118, 0.172]], 7, 0, 0, 0.9, true); }
    /* collar: two long points lying on the chest */
    if (fine) [-1, 1].forEach(function (s) {
      var x = woman ? 0.108 : 0.118, g = new THREE.BufferGeometry();
      var A = [0.05, 1.515, s * 0.045], B = [x - 0.004, 1.44, s * 0.135], C1 = [x + 0.018, 1.33, s * 0.088], D = [x + 0.006, 1.435, s * 0.014];
      g.setAttribute('position', new THREE.Float32BufferAttribute([].concat(A, D, C1, A, C1, B, A, C1, D, A, B, C1), 3)); put(g, 5, 0);
    });
    /* arms, hands and shoulders */
    [[3, -1], [4, 1]].forEach(function (a) {
      var s = a[1], z0 = s * 0.185 * W, bare = woman ? 1 : 0;
      loft([[1.462, 0.03, 0.03, 0, z0 * 0.96], [1.44, 0.056, 0.052, 0, z0], [1.38, 0.057, 0.052, 0, z0 + s * 0.012], [1.28, 0.05, 0.046, 0, z0 + s * 0.02], [1.18, 0.045, 0.042, 0, z0 + s * 0.026], [1.12, 0.042, 0.04, 0, z0 + s * 0.028]].map(function (r) { return woman ? [r[0], r[1] * 0.86, r[2] * 0.86, r[3], r[4]] : r; }), 0, a[0]);
      loft([[1.14, 0.041, 0.039, 0, z0 + s * 0.028], [1.04, 0.041, 0.037, 0, z0 + s * 0.03], [0.95, 0.036, 0.033, 0, z0 + s * 0.032], [0.89, 0.04, 0.037, 0, z0 + s * 0.032]].map(function (r) { return bare ? [r[0], r[1] * 0.78, r[2] * 0.78, r[3], r[4]] : r; }), bare ? 1 : 0, a[0]);
      loft([[0.9, 0.024, 0.018, 0, z0 + s * 0.032], [0.86, 0.034, 0.016, 0.004, z0 + s * 0.032], [0.815, 0.037, 0.015, 0.006, z0 + s * 0.03], [0.77, 0.032, 0.014, 0.01, z0 + s * 0.026], [0.73, 0.02, 0.011, 0.012, z0 + s * 0.022]], 1, a[0]);
      if (fine) ball(0.012, 1, 2.6, 1, 1, a[0], 0, 0.036, 0.845, z0 + s * 0.022);
    });
    /* neck and head */
    loft([[1.46, 0.05, 0.05, -0.004], [1.53, 0.045, 0.044, 0], [1.6, 0.045, 0.043, 0.004]], 1, 5, 0, 1, true);
    ball(1, 1, 1, 1, 9, 5, 0, 0.012, 1.665, 0, function (v) {
      var x = v.x, y = v.y, z = v.z, az = Math.abs(z), jaw = y < -0.1 ? Math.min(1, (-0.1 - y) / 0.8) : 0;
      z *= 1 - (woman ? 0.34 : 0.26) * jaw; if (x < 0) x *= 1.06 - 0.5 * jaw;
      if (x > 0.25) {
        x += 0.05 * gauss(y - 0.32, 0.12) * (1 - az); x -= 0.09 * gauss(y - 0.1, 0.1) * gauss(az - 0.4, 0.17);
        z += Math.sign(z) * 0.05 * gauss(y + 0.05, 0.14) * gauss(az - 0.62, 0.15); x += 0.08 * gauss(y + 0.78, 0.14) * gauss(az, 0.28); x += 0.05 * gauss(y + 0.45, 0.08) * gauss(az, 0.2);
      }
      if (y < -0.72) y = -0.72 - (-0.72 - y) * 0.5;
      v.set(x * 0.095, y * 0.118, z * 0.079);
    });
    if (fine) {
      var ng = new THREE.BufferGeometry(); ng.setAttribute('position', new THREE.Float32BufferAttribute([0, 0.032, 0, 0.03, -0.012, 0, 0, -0.018, 0.0145, 0, 0.032, 0, 0, -0.018, -0.0145, 0.03, -0.012, 0, 0, -0.018, 0.0145, 0.03, -0.012, 0, 0, -0.018, -0.0145], 3));
      put(ng, 1, 5, 0, 0.1, 1.658, 0);
      [-1, 1].forEach(function (s) { ball(0.02, 0.5, 1.15, 0.35, 1, 5, 0, 0.0, 1.662, s * 0.079); });
    }
    /* hair: a cap for everyone, then long sides, an afro or a fringe; hats go over the top */
    function cap(v) { if (v.x > 0.03 && v.y < 0.055) v.y += (v.x - 0.03) * 1.3; if (v.x < 0 && v.y < -0.02) v.x *= 0.96; }
    var cg = new THREE.SphereGeometry(1, fine ? 14 : 7, fine ? 8 : 4, 0, Math.PI * 2, 0, Math.PI * 0.6), cp = cg.attributes.position, cv = new THREE.Vector3();
    for (var ci = 0; ci < cp.count; ci++) { cv.fromBufferAttribute(cp, ci); cv.set(cv.x * 0.108, cv.y * 0.126, cv.z * 0.091); cap(cv); cp.setXYZ(ci, cv.x, cv.y, cv.z); }
    put(cg, 4, 5, 0, 0.0, 1.672, 0);
    ball(1, 0.082, 0.17, 0.106, 4, 5, WEAR.longHair, -0.045, 1.6, 0, function (v) { if (v.y < -0.05) { v.z *= 1.12; v.x -= 0.012; } if (v.x > 0.02) v.x = 0.02 + (v.x - 0.02) * 0.6; });
    [-1, 1].forEach(function (s) { ball(1, 0.05, 0.12, 0.026, 4, 5, WEAR.longHair, 0.012, 1.63, s * 0.09); });
    ball(1, 0.15, 0.155, 0.155, 4, 5, WEAR.afro, -0.028, 1.725, 0, function (v) { if (v.x > 0.07 && v.y < 0.02) v.x = 0.07; });
    ball(1, 0.034, 0.03, 0.074, 4, 5, WEAR.fringe, 0.07, 1.73, 0);
    loft([[1.735, 0.165, 0.15, 0.004], [1.748, 0.168, 0.152, 0.004], [1.75, 0.112, 0.098], [1.8, 0.106, 0.092], [1.85, 0.094, 0.076], [1.856, 0.05, 0.03]], 7, 5, WEAR.hat);
    if (fine) loft([[1.752, 0.115, 0.101], [1.778, 0.111, 0.097]], 8, 5, WEAR.hat, 1, true);
    ball(1, 0.112, 0.12, 0.096, 5, 5, WEAR.beanie, -0.006, 1.712, 0, function (v) { if (v.y < 0) v.y *= 0.15; });
    /* things carried */
    loft([[0.72, 0.012, 0.012, 0.012, 0.212], [0.7, 0.04, 0.008, 0.012, 0.212]], 8, 4, WEAR.caseB);
    var bx = new THREE.BoxGeometry(0.4, 0.28, 0.09); put(bx, 7, 4, WEAR.caseB, 0.012, 0.56, 0.215);
    var bg = new THREE.BoxGeometry(0.24, 0.2, 0.08); put(bg, 7, 0, WEAR.bag, 0.0, 0.98, -0.25);
    if (fine) { var st = new THREE.TorusGeometry(0.25, 0.007, 4, 14, Math.PI); st.scale(0.32, 1.72, 1); st.rotateZ(0); put(st, 7, 0, WEAR.bag, 0, 1.06, -0.215); }
    /* an umbrella, held up in the right hand */
    var pole = new THREE.CylinderGeometry(0.008, 0.008, 1.0, 5); put(pole, 8, 0, WEAR.brolly, 0.25, 1.62, 0.2);
    var can = new THREE.ConeGeometry(0.56, 0.24, fine ? 10 : 6, 1, true); put(can, 5, 0, WEAR.brolly, 0.25, 2.06, 0.2);
    var can2 = can.clone(); can2.scale(-1, 1, 1); put(can2, 5, 0, WEAR.brolly, 0.25, 2.055, 0.2);
    /* the key in the back: a stem and two loops */
    put(new THREE.CylinderGeometry(0.011, 0.011, 0.12, 6).rotateZ(Math.PI / 2), 6, 7, WEAR.key, -0.165, 1.27, 0);
    [-1, 1].forEach(function (s) { put(new THREE.TorusGeometry(0.044, 0.011, fine ? 5 : 3, fine ? 12 : 6).scale(1, 0.8, 1).rotateY(Math.PI / 2), 6, 7, WEAR.key, -0.225, 1.27, s * 0.048); });
    var g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(NN, 3));
    g.setAttribute('pk', new THREE.Float32BufferAttribute(K, 3));
    return g;
  }
  /* the joints. iPed: phase, size of the stride, what is worn, a number of their own. iPose: head turn, head nod, right shoulder and elbow (-9 = just walking) */
  var PED_GLSL = [
    'attribute vec3 pk; attribute vec4 iPed; attribute vec4 iPose; uniform float uTime;',
    'vec2 prot(vec2 p, vec2 c, float a){ float C = cos(a), S = sin(a); p -= c; return vec2(C * p.x - S * p.y, S * p.x + C * p.y) + c; }',
    'float pHip(float f){ return iPed.y * (0.41 * sin(f) + 0.04); }',
    'float pKnee(float f){ float c = max(0.0, cos(f + 0.5)); return -(0.05 + iPed.y * 1.02 * c * c); }',
    'void pedPose(inout vec3 p, inout vec3 n){',
    '  float limb = pk.y, f = iPed.x;',
    '  if (pk.z > 0.5 && mod(floor(iPed.z / pk.z), 2.0) < 0.5) { p = vec3(0.0, 1.2, 0.0); return; }',
    '  float hL = pHip(f), hR = pHip(f + 3.14159), kL = pKnee(f), kR = pKnee(f + 3.14159);',
    '  float bob = max(0.43 * cos(hL) + 0.41 * cos(hL + kL), 0.43 * cos(hR) + 0.41 * cos(hR + kR)) - 0.84;',
    '  float tw = 0.13 * iPed.y * sin(f);',
    '  if (limb > 0.5 && limb < 2.5) {',
    '    float lf = limb < 1.5 ? f : f + 3.14159, h = limb < 1.5 ? hL : hR, k = limb < 1.5 ? kL : kR;',
    '    float to = max(0.0, -sin(lf - 0.25)); to *= to; to *= to; float ft = -(h + k) * 0.85 - 0.42 * to * iPed.y;',
    '    float wa = smoothstep(0.13, 0.07, p.y) * (pk.x == 3.0 ? 1.0 : 0.35), wk = smoothstep(0.56, 0.46, p.y), wh = smoothstep(1.0, 0.86, p.y);',
    '    p.xy = prot(p.xy, vec2(0.0, 0.09), ft * wa); n.xy = prot(n.xy, vec2(0.0), ft * wa);',
    '    p.xy = prot(p.xy, vec2(0.0, 0.51), k * wk); n.xy = prot(n.xy, vec2(0.0), k * wk);',
    '    p.xy = prot(p.xy, vec2(0.0, 0.93), h * wh); n.xy = prot(n.xy, vec2(0.0), h * wh);',
    '  } else if (limb > 5.5 && limb < 6.5) {',
    '    float sd = mix(hL, hR, smoothstep(-0.13, 0.13, p.z)), ex = p.x > 0.0 ? max(hL, hR) : min(hL, hR), a = mix(sd, ex, 0.55) * smoothstep(1.02, 0.8, p.y);',
    '    p.xy = prot(p.xy, vec2(0.0, 0.95), a); n.xy = prot(n.xy, vec2(0.0), a);',
    '  } else {',
    '    if (limb > 2.5 && limb < 4.5) {',
    '      float s = limb < 3.5 ? -sin(f) : sin(f), sh = iPed.y * 0.42 * s, el = 0.22 + iPed.y * (0.2 + 0.25 * max(s, 0.0));',
    '      if (limb > 3.5 && iPose.z > -5.0) { sh = iPose.z; el = iPose.w; }',
    '      if (limb > 3.5 && pk.z > 31.5 && pk.z < 32.5) { p.xy = prot(p.xy, vec2(0.012, 0.75), -(sh + el) * 0.8); }',
    '      float we = smoothstep(1.17, 1.08, p.y);',
    '      p.xy = prot(p.xy, vec2(0.0, 1.13), el * we); n.xy = prot(n.xy, vec2(0.0), el * we);',
    '      p.xy = prot(p.xy, vec2(0.0, 1.425), sh); n.xy = prot(n.xy, vec2(0.0), sh);',
    '    } else if (limb > 4.5 && limb < 5.5) {',
    '      float wn2 = smoothstep(1.47, 1.56, p.y);',
    '      p.xy = prot(p.xy, vec2(0.0, 1.55), iPose.y * wn2); n.xy = prot(n.xy, vec2(0.0), iPose.y * wn2);',
    '      p.xz = prot(p.xz, vec2(0.0), -iPose.x * wn2); n.xz = prot(n.xz, vec2(0.0), -iPose.x * wn2);',
    '    } else if (limb > 6.5) {',
    '      float kt = floor(uTime * 3.0) + smoothstep(0.0, 0.5, fract(uTime * 3.0)), ka = kt * 0.7854;',
    '      p.yz = prot(p.yz, vec2(1.27, 0.0), ka); n.yz = prot(n.yz, vec2(0.0), ka);',
    '    }',
    '    float wt = tw * (limb < 0.5 ? smoothstep(1.0, 1.35, p.y) : limb > 4.5 && limb < 5.5 ? 0.25 : 1.0);',
    '    p.xz = prot(p.xz, vec2(0.0), -wt); n.xz = prot(n.xz, vec2(0.0), -wt);',
    '  }',
    '  p.y += bob; p.z += sin(f) * -0.014 * iPed.y;',
    '}'
  ].join('\n');
  var pedMat = litMaterial(std({ roughness: 0.82, metalness: 0, envMapIntensity: 0.8 }), {
    key: 'ped15',
    vhead: PED_GLSL + '\nattribute vec3 iShirt; attribute vec3 iPants; attribute vec3 iSkin; attribute vec4 iExtra; varying vec3 vR; varying vec3 vK; varying vec3 vC0; varying vec3 vC1; varying vec3 vC2; varying vec4 vX; varying vec3 vHr;\n',
    vmain: [
      'vR = position; vK = vec3(pk.x, pk.y, iPed.z); vC0 = iShirt; vC1 = iPants; vC2 = iSkin; vX = iExtra;',
      'vHr = iPed.w < 0.25 ? vec3(0.02, 0.015, 0.01) : iPed.w < 0.5 ? vec3(0.085, 0.045, 0.018) : iPed.w < 0.66 ? vec3(0.2, 0.085, 0.03) : iPed.w < 0.84 ? vec3(0.42, 0.28, 0.11) : vec3(0.46, 0.45, 0.43);'
    ].join('\n'),
    fhead: [
      'varying vec3 vR; varying vec3 vK; varying vec3 vC0; varying vec3 vC1; varying vec3 vC2; varying vec4 vX; varying vec3 vHr; uniform float uTime; float eyeM = 0.0, shineP = 0.0;',
      'bool wears(float b){ return mod(floor((vK.z + 0.5) / b), 2.0) > 0.5; }',
      'float inside(float d, float px){ return 1.0 - smoothstep(-px, px, d); }',
      '/* cloth patterns of 1978: stripes across, stripes down, checks, big dots, zigzags, a yoke */',
      'vec3 cloth(vec3 c, vec3 a, float pat, vec2 q, float px){',
      '  float k = 0.0, w = 0.05;',
      '  if (pat < 3.5) return c;',
      '  if (pat < 4.5) { float s = fract(q.y / 0.13); k = step(0.5, s) * (0.6 + 0.4 * step(0.75, s)); w = 0.06; }',
      '  else if (pat < 5.5) { k = step(0.66, fract(q.x / 0.05)); w = 0.03; }',
      '  else if (pat < 6.5) { k = 0.5 * step(0.55, fract(q.x / 0.075)) + 0.5 * step(0.55, fract(q.y / 0.075)); w = 0.05; }',
      '  else if (pat < 7.5) { vec2 g = q / 0.085; g.x += 0.5 * mod(floor(g.y), 2.0); float d = length(fract(g) - 0.5); k = step(d, 0.4) * (1.0 - step(d, 0.24)) + 0.4 * step(d, 0.13); w = 0.05; }',
      '  else if (pat < 8.5) { k = step(0.5, fract((q.y + abs(fract(q.x / 0.11) - 0.5) * 0.08) / 0.1)); w = 0.05; }',
      '  else { k = step(1.31, q.y) + step(abs(q.y - 1.27), 0.012); w = 0.2; }',
      '  return mix(c, a, mix(k, 0.4, smoothstep(0.2, 0.7, px / w)));',
      '}'
    ].join('\n') + '\n',
    color: [
      '{ float kd = floor(vK.x + 0.5), lb = floor(vK.y + 0.5); vec3 acc = vX.yzw, c = vC0; float px = max(fwidth(vR.y), 0.0004), ang = atan(vR.z, vR.x) * 0.16;',
      '  bool front = vR.x > 0.02;',
      '  if (kd == 0.0) {',
      '    vec2 q = vec2(lb == 0.0 || lb == 6.0 ? ang : vR.x + 0.3, vR.y); c = wears(256.0) ? vC0 : cloth(vC0, acc, vX.x, q, px);',
      '    if (lb == 0.0 && front) {',
      '      if (wears(256.0)) {           /* a jacket: shirt and wide tie in the V, lapels, two buttons */',
      '        float v = (vR.y - 1.12) * 0.32 - abs(vR.z); c = mix(c, acc, inside(-v, px)); float tie = 0.012 + 0.03 * smoothstep(1.42, 1.15, vR.y) - abs(vR.z);',
      '        c = mix(c, vC2.brg * 0.6 + acc * vec3(0.4, 0.08, 0.02), inside(-tie, px) * inside(-v, px)); c *= 1.0 - 0.35 * inside(abs(v + 0.032) - 0.0025, px) * step(1.12, vR.y);',
      '        c *= 1.0 - 0.45 * inside(abs(vR.z) - 0.002, px) * step(vR.y, 1.12); c = mix(c, vec3(0.03), inside(length(vec2(vR.z - 0.012, abs(vR.y - 1.06) - 0.035)) - 0.008, px));',
      '      } else { float bt = length(vec2(vR.z, fract(vR.y / 0.085) * 0.085 - 0.042)) - 0.006; c = mix(c, acc * 1.3, inside(bt, px) * step(vR.y, 1.43)); c *= 1.0 - 0.3 * inside(abs(vR.z - 0.012) - 0.0015, px); }',
      '    }',
      '    if (lb == 6.0 && front) c *= 1.0 - 0.4 * inside(abs(vR.z) - 0.002, px);',
      '    if (lb == 3.0 || lb == 4.0) c *= 1.0 - 0.5 * inside(abs(vR.y - 1.13) - 0.003, px);',
      '  } else if (kd == 2.0) {',
      '    c = wears(512.0) ? cloth(vC0, acc, vX.x, vec2(ang, vR.y), px) : vC1; if (lb == 6.0) c = mix(c, acc, inside(abs(vR.y - 0.61) - 0.012, px) * (wears(512.0) ? 1.0 : 0.0));',
      '    if (vR.y > 1.0 && lb < 0.5) c = mix(vec3(0.05, 0.03, 0.02), vec3(0.6, 0.45, 0.15), inside(max(abs(vR.z) - 0.024, abs(vR.y - 1.027) - 0.016), px) * step(0.0, vR.x));',
      '    if (lb == 1.0 || lb == 2.0) c *= 1.0 - 0.5 * inside(abs(vR.y - 0.51) - 0.003, px);',
      '  } else if (kd == 1.0 || kd == 9.0) {',
      '    c = vC2; vec3 hd = vR - vec3(0.012, 1.665, 0.0); float az = abs(vR.z);',
      '    if (lb == 5.0) {',
      '      c = mix(c, c * vec3(1.05, 0.66, 0.58), 0.55 * smoothstep(0.024, 0.0, length(vec2(az - 0.05, hd.y + 0.026))) * step(0.02, hd.x));',
      '      if (kd == 9.0 && hd.x > 0.02) {',
      '        float blink = step(0.965, fract(uTime / 3.7)), oh = mix(0.0095, 0.0012, blink), py = px * 0.6;',
      '        vec2 e = vec2(az - 0.033, hd.y - 0.012); float eye = length(e / vec2(0.0165, oh)) - 1.0, iris = length(e / vec2(0.0078, 0.0082)) - 1.0;',
      '        float ew = inside(eye, py / 0.0095);',
      '        c = mix(c, c * 0.62, inside(length((e - vec2(0.0, 0.004)) / vec2(0.02, 0.0145)) - 1.0, py / 0.0145) * 0.8);',
      '        c = mix(c, vec3(0.78, 0.76, 0.7) * (1.0 - blink), ew); c = mix(c, vec3(0.03, 0.022, 0.018), ew * inside(iris, py / 0.0078) * (1.0 - blink));',
      '        c = mix(c, vec3(0.9), ew * inside(length(e - vec2(-0.0025, 0.003)) - 0.0018, py) * (1.0 - blink)); eyeM = ew * (1.0 - blink) * inside(iris, py / 0.0078);',
      '        c = mix(c, vHr * 0.8, inside(max(abs(az - 0.035) - 0.0185, abs(hd.y - 0.037 + (az - 0.035) * 0.12) - 0.0034), py));',
      '        float lip = max(abs(vR.z) - 0.0235, abs(hd.y + 0.054 - 0.1 * abs(vR.z)) - 0.0062 * (1.0 - vR.z * vR.z * 900.0)); c = mix(c, c * vec3(0.72, 0.3, 0.27), inside(lip, py)); c = mix(c, vec3(0.05, 0.02, 0.02), inside(max(abs(vR.z) - 0.024, abs(hd.y + 0.053 - 0.1 * abs(vR.z)) - 0.0011), py));',
      '        /* the jaw of a ventriloquist\'s doll */',
      '        c *= 1.0 - 0.7 * inside(max(abs(az - 0.028) - 0.0011, abs(hd.y + 0.083) - 0.028), py);',
      '        if (wears(8.0)) c = mix(c, vHr, inside(max(az - 0.034, abs(hd.y + 0.037 + az * az * 7.0) - 0.0075), py));',
      '        if (wears(128.0)) { float gl = length(vec2(az - 0.036, hd.y - 0.007) / vec2(0.0285, 0.0225)) - 1.0, br = max(az - 0.012, abs(hd.y - 0.017) - 0.002); c = mix(c, vec3(0.62, 0.45, 0.16), max(inside(gl - 0.1, py / 0.022), inside(br, py))); float gi = inside(gl, py / 0.022); c = mix(c, mix(vec3(0.1, 0.045, 0.02), vec3(0.32, 0.13, 0.03), smoothstep(-0.015, 0.02, hd.y)), gi); shineP = gi; eyeM = 0.0; }',
      '      }',
      '      c *= 1.0 - 0.55 * inside(abs(vR.y - 1.535) - 0.0022, px);',
      '    } else { c *= 1.0 - 0.55 * inside(abs(vR.y - (lb > 2.5 ? 0.885 : 0.51)) - 0.0026, px); if (lb < 2.5) c = mix(c, vec3(0.32, 0.2, 0.13), 0.35); }',
      '  } else if (kd == 3.0) { c = fract(vX.x * 0.37 + vC1.r * 9.0) < 0.6 ? vec3(0.035, 0.022, 0.016) : vec3(0.3, 0.2, 0.12); if (vR.y < 0.022) c = vec3(0.12, 0.08, 0.05); shineP = 0.5; }',
      '  else if (kd == 4.0) { c = vHr * (0.75 + 0.5 * dnoise(vec2(atan(vR.z, vR.x) * 26.0, vR.y * 9.0))); }',
      '  else if (kd == 5.0) c = lb == 0.0 && vR.y > 1.6 ? mix(acc, vC0, step(0.5, fract(atan(vR.z - 0.2, vR.x - 0.25) / 1.2566))) : wears(256.0) ? acc : mix(vC0, acc, 0.55);',
      '  else if (kd == 6.0) { c = vec3(0.62, 0.44, 0.15); shineP = 1.0; }',
      '  else if (kd == 7.0) c = fract(vC0.g * 7.0 + vC1.b * 5.0) < 0.5 ? vec3(0.17, 0.075, 0.03) : vec3(0.32, 0.22, 0.12);',
      '  else if (kd == 8.0) c = vec3(0.03, 0.025, 0.022);',
      '  diffuseColor.rgb = c * (1.0 - 0.12 * uWet); }'
    ].join('\n'),
    rough: 'roughnessFactor = mix(roughnessFactor, 0.18, shineP); metalnessFactor = floor(vK.x + 0.5) == 6.0 ? 0.9 : 0.0;',
    /* cloth hangs in folds and creases at the joints; skin and hair have a finer grain */
    normal: [
      '{ float kd = floor(vK.x + 0.5), lb = floor(vK.y + 0.5), px = max(fwidth(vR.y), 0.0002), fk = 1.0 - smoothstep(0.004, 0.02, px), an = atan(vR.z - (lb == 1.0 || lb == 3.0 ? -0.09 : lb == 2.0 || lb == 4.0 ? 0.09 : 0.0), vR.x), h = 0.0;',
      '  if (fk > 0.01 && (kd == 0.0 || kd == 2.0)) { float sd = vK.z * 0.37 + lb * 5.0, hang = lb == 6.0 ? 1.0 : 0.0, bend = exp(-pow((vR.y - (lb > 2.5 && lb < 4.5 ? 1.13 : lb > 0.5 && lb < 2.5 ? 0.5 : 1.03)) / 0.07, 2.0));',
      '    h = 0.0035 * dnoise(vec2(an * 1.6 + sd + vR.y * 5.0, vR.y * 13.0 - an * 2.0)) + (0.004 + 0.007 * hang) * dnoise(vec2(an * (4.0 + 4.0 * hang) + sd, vR.y * 1.5)) * (0.5 + hang) + bend * 0.0045 * sin(vR.y * 190.0 + 3.0 * sin(an * 2.0 + sd)); h *= fk; }',
      '  if (kd == 4.0) h = 0.0035 * dnoise(vec2(an * 30.0, vR.y * 22.0)) * fk;',
      '  vec3 sx = dFdx(-vViewPosition), sy = dFdy(-vViewPosition), r1 = cross(sy, normal), r2 = cross(normal, sx); float det = dot(sx, r1); vec3 gr = sign(det) * (dFdx(h) * r1 + dFdy(h) * r2); if (h != 0.0) normal = normalize(abs(det) * normal - gr); }'
    ].join('\n'),
    pre: 'gl_FragColor.rgb += diffuseColor.rgb * vec3(0.05, 0.045, 0.06) * uNight; gl_FragColor.rgb += eyeM * vec3(1.0, 0.72, 0.36) * 1.4 * uNight;'
  });
  function pedShader(sh) {
    sh.vertexShader = sh.vertexShader
      .replace('#include <beginnormal_vertex>', 'vec3 objectNormal = normal, pedP = position; pedPose(pedP, objectNormal);')
      .replace('#include <begin_vertex>', 'vec3 transformed = pedP;');
  }
  (function () { var prev = pedMat.onBeforeCompile; pedMat.onBeforeCompile = function (sh) { prev(sh); pedShader(sh); }; })();
  /* the same joints for the shadow they throw */
  var pedDepth = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking });
  pedDepth.onBeforeCompile = function (sh) {
    sh.uniforms.uTime = LIT.uTime;
    sh.vertexShader = PED_GLSL + '\n' + sh.vertexShader.replace('#include <begin_vertex>', 'vec3 pedN = vec3(0.0, 1.0, 0.0), transformed = position; pedPose(transformed, pedN);');
  };
  /* six meshes: three builds, each once in detail for people close by (these throw shadows) and once simplified */
  var pedMeshes = [];
  [1, 0].forEach(function (fine) {
    for (var b = 0; b < 3; b++) {
      var n = fine ? PED_NEAR : PED_MAX, g = pedGeometry(b, fine);
      var ib = function (k) { return new THREE.InstancedBufferAttribute(new Float32Array(n * k), k).setUsage(THREE.DynamicDrawUsage); };
      g.setAttribute('iPed', ib(4)); g.setAttribute('iPose', ib(4)); g.setAttribute('iShirt', ib(3)); g.setAttribute('iPants', ib(3)); g.setAttribute('iSkin', ib(3)); g.setAttribute('iExtra', ib(4));
      var m = new THREE.InstancedMesh(g, pedMat, n);
      m.count = 0; m.frustumCulled = false; m.receiveShadow = true; m.castShadow = !!fine; m.customDepthMaterial = pedDepth;
      scene.add(m); pedMeshes.push(m);
    }
  });
  var SHIRTS = ['#c4561d', '#6b7f3a', '#e8dcb8', '#7a2f1c', '#2f4d36', '#c9a227', '#7fa7c9', '#b33a2a', '#4d3a5c', '#d9d2c0', '#3c4f7a', '#8a6a4a', '#e07a2a', '#a8b07a', '#5c1f2a', '#efe6d0', '#d98aa0', '#2f7f7a'].map(C);
  var ACCENTS = ['#f0e2bd', '#e0a83a', '#8a3b1c', '#2b3a2a', '#d8602a', '#f4ead6', '#5a2a3a', '#7fb0a8', '#3a2418'].map(C);
  var SUITS = ['#5b4a36', '#6e6a58', '#3b3f45', '#7a5a34', '#4a3b4a', '#8b7f64', '#2f3a34', '#9a6a3c'].map(C);
  var PANTS = ['#2b3346', '#4a3a28', '#3a3634', '#6b5a3a', '#3a4a5c', '#55503f', '#7a3f22', '#7a6648', '#283a2e', '#a08a5c'].map(C);
  var SKINS = ['#f1c8a8', '#e3b08c', '#c98d66', '#a8714d', '#7a4d32', '#5a3624', '#f6d6bd'].map(C);
  for (var pi0 = 0; pi0 < PED_MAX; pi0++) (function (n) {
    var h = function (k) { return hash(n, k, k + 3); }, pick = function (a, k) { return a[(h(k) * a.length) | 0]; };
    var bd = h(4) < 0.46 ? 0 : h(4) < 0.8 ? 1 : 2, w = 0, suit = bd === 0 && h(12) < 0.36, dress = bd === 1 && h(12) < 0.6;
    if (suit) w += WEAR.suit; if (dress) w += WEAR.dress;
    var hr = h(13);
    if (bd === 1) { if (hr < 0.62) w += WEAR.longHair; else if (hr < 0.78) w += WEAR.afro; if (h(14) < 0.6) w += WEAR.fringe; }
    else { if (hr < 0.3) w += WEAR.longHair; else if (hr < 0.44) w += WEAR.afro; else if (hr < 0.68) w += WEAR.hat; else if (hr < 0.78) w += WEAR.beanie; }
    if (bd !== 1 && h(15) < 0.45) w += WEAR.tache;
    if (h(16) < (bd === 1 ? 0.6 : 0.15)) w += WEAR.bag; else if (suit && h(17) < 0.6) w += WEAR.caseB;
    if (h(18) < 0.22) w += WEAR.shades; if (h(19) < 0.24) w += WEAR.key;
    var sc = SUITS[(h(6) * SUITS.length) | 0];
    peds.push({ i: -1, t: 0, dir: 1, side: 1, v: 1.3, x: 0, z: 0, y: 0, h: 0, rx: 0, rz: 0, ry: 0, phase: h(1) * 6.28, wait: 0, stop: null, post: null, coat: bd, wear: w, brolly: h(20) < 0.6,
                s: (bd === 1 ? 0.88 : 0.93) + h(5) * 0.12, girth: 0.93 + h(21) * 0.22, lat: (h(11) - 0.5) * 0.9, dodge: 0, dodgeV: 0, look: 0, hy: 0, hp: 0, hyT: 0, hpT: 0, amp: 0, arm: -9, elb: 0, armT: -9, elbT: 0, near: false, stride: 0.86 + h(22) * 0.2,
                shirt: suit ? sc : bd === 2 ? pick(SUITS, 6) : pick(SHIRTS, 6), pants: suit ? sc : pick(PANTS, 7), skin: pick(SKINS, 8), acc: pick(ACCENTS, 10), pat: suit || bd === 2 ? 0 : (h(23) * 10) | 0, hair: h(9) });
  })(pi0);
  /* where people go: footpaths, weighted towards busy, built-up streets */
  function pedSpawn(p, near, q) {
    /* some wait at a bus stop */
    if (STOPS_ALL.length && Math.random() < 0.14) {
      var cands = stopsNear(car.x, car.z, near ? 200 : 300);
      if (cands.length) {
        var st = cands[(Math.random() * cands.length) | 0], busy = 0;
        peds.forEach(function (o) { if (o.stop === st) busy++; });
        if (busy < 3) {
          var a = Math.random() * 6.283, r = 0.6 + Math.random() * 1.1;
          p.stop = st; p.i = -2; p.wait = 20 + Math.random() * 80;
          p.x = st.x + st.fx * (0.4 + Math.random() * 0.8) + st.tx * (Math.random() - 0.5) * 3.2; p.z = st.z + st.fz * (0.4 + Math.random() * 0.8) + st.tz * (Math.random() - 0.5) * 3.2;
          p.y = st.y; p.h = Math.atan2(-st.fz, st.fx) + (Math.random() - 0.5) * 1.2; p.rx = p.x; p.rz = p.z; p.ry = p.y; p.v = 0;
          return true;
        }
      }
    }
    for (var tries = 0; tries < 30; tries++) {
      var ang = Math.random() * Math.PI * 2, rr = (near ? 12 : 140) + Math.random() * (near ? 220 : 120);
      var cx = ((car.x + Math.cos(ang) * rr + HALF) / GC) | 0, cz = ((car.z + Math.sin(ang) * rr + HALF) / GC) | 0;
      if (cx < 0 || cz < 0 || cx >= GN || cz >= GN) continue;
      var c = cz * GN + cx, n = CS[c + 1] - CS[c];
      if (!n) continue;
      var i = CI[CS[c] + ((Math.random() * n) | 0)], e = PE[i];
      if (!ESW[e] || PB[i] || EF[e] & 16) continue;
      if ((pedOnEdge.get(e) || 0) >= Math.max(2, (PL[ES[e + 1] - 1] - PL[ES[e]]) / 14)) continue;
      var u = urbanAt(PX[i], PZ[i]);
      if (Math.random() > 0.12 + 1.6 * u) continue;
      p.i = i; p.t = Math.random() * (PL[i + 1] - PL[i]); p.dir = Math.random() < 0.5 ? 1 : -1; p.side = ESW[e] === 3 ? (Math.random() < 0.5 ? 1 : -1) : ESW[e] === 1 ? 1 : -1;
      p.v = 1.05 + Math.random() * 0.6; p.stop = null; p.wait = 0; p.dodge = 0; p.dodgeV = 0;
      pedPos(p);
      if (codeAt(p.x, p.z) !== PATH) continue;           /* only ever on a footpath, never on a strip of land between two roads */
      /* some stand about: two talking, or one alone, looking at a wall or at nothing */
      var still = Math.random();
      if (q !== undefined && still < 0.2) {
        var mate = still < 0.13 ? peds.find(function (o, oi) { return oi < pedCount && oi !== q && oi < 200 && (o.i === -1 || Math.hypot(o.rx - car.x, o.rz - car.z) > 300) && o !== p; }) : null;
        var ph = Math.random() * 6.283, back = Math.atan2(-PNZ[i] * p.side, PNX[i] * p.side);
        p.i = -2; p.stop = null; p.wait = 40 + Math.random() * 120; p.rx = p.x; p.rz = p.z; p.ry = p.y; p.v = 0; p.amp = 0;
        p.post = { h: mate ? ph : Math.random() < 0.5 ? back : ph, talk: !!mate, turn: 0 }; p.h = p.post.h;
        if (mate) {
          mate.i = -2; mate.stop = null; mate.wait = p.wait; mate.v = 0; mate.amp = 0; mate.x = mate.rx = p.x + Math.cos(ph) * 0.95; mate.z = mate.rz = p.z - Math.sin(ph) * 0.95; mate.y = mate.ry = p.y;
          mate.post = { h: ph + Math.PI, talk: true, turn: 1 }; mate.h = mate.post.h;
          if (codeAt(mate.x, mate.z) === ROAD) { p.post.h = p.h = back; mate.x = mate.rx = p.x + PNX[i] * p.side * 0.95; mate.z = mate.rz = p.z + PNZ[i] * p.side * 0.95; mate.post.h = mate.h = back + Math.PI; }
        }
        return true;
      }
      pedOnEdge.set(e, (pedOnEdge.get(e) || 0) + 1);
      p.rx = p.x; p.rz = p.z; p.ry = p.y; p.h = Math.atan2(-(PZ[i + 1] - PZ[i]) * p.dir, (PX[i + 1] - PX[i]) * p.dir);
      return true;
    }
    p.i = -1; return false;
  }
  function pedPos(p) {
    var i = p.i, e = PE[i], sl = PL[i + 1] - PL[i] || 1, t = clamp(p.t / sl, 0, 1);
    var off = (EW[e] / 2 + SWW * 0.55 + p.lat + p.dodge) * p.side;
    var nx = PNX[i] + (PNX[i + 1] - PNX[i]) * t, nz = PNZ[i] + (PNZ[i + 1] - PNZ[i]) * t;
    var jx = PX[i] + (PX[i + 1] - PX[i]) * t, jz = PZ[i] + (PZ[i + 1] - PZ[i]) * t;
    p.x = jx + nx * off; p.z = jz + nz * off;
    p.y = hAt(i, t) + (codeAt(p.rx || p.x, p.rz || p.z) === ROAD ? 0.0 : KERB);
  }
  function pedNext(p, v, from) {
    var opts = [];
    for (var k = VAS[v]; k < VAS[v + 1]; k++) { var f = VAI[k] >> 1; if (ESW[f] && (f !== from || VAS[v + 1] - VAS[v] === 1)) opts.push(VAI[k]); }
    if (!opts.length) return false;
    var pick = opts[(Math.random() * opts.length) | 0], f2 = pick >> 1;
    if (pick & 1) { p.i = ES[f2 + 1] - 2; p.t = PL[p.i + 1] - PL[p.i]; p.dir = -1; } else { p.i = ES[f2]; p.t = 0; p.dir = 1; }
    if (f2 === from) p.dir = -p.dir;
    if (Math.random() < 0.3) p.side = -p.side;   /* cross the road at the corner */
    if (!(ESW[f2] & (p.side > 0 ? 1 : 2))) p.side = -p.side;
    return true;
  }
  var pedOnEdge = new Map(), PEDT = { tick: -1, beat: 0, near: 0, freeze: 0, kind: 0, choir: [] };
  var STEP_LEN = 0.69;      /* metres covered by one step at full stride */
  /* the strange minute (see n_weird.js): 0 nothing, 1 everybody looks at the car, 2 at the sky, 3 points at the mountain */
  function pedHead(p, q, dt, seen) {
    if (PEDT.newTick) {
      var hsh = hash(PEDT.tick, q, 5);
      if (PEDT.freeze > 0.5) {
        var tx = car.x, tz = car.z; if (PEDT.kind === 3) { tx = -7500; tz = 1450; }
        var a = Math.atan2(-(tz - p.rz), tx - p.rx) - p.h; a = Math.atan2(Math.sin(a), Math.cos(a));
        p.hyT = clamp(a, -1.9, 1.9); p.hpT = PEDT.kind === 2 ? 0.75 : PEDT.kind === 3 ? 0.12 : 0; if (PEDT.kind === 2) p.hyT = 0;
      } else if (seen < 13 && hash(q, 31, 1) < 0.75) {
        var a2 = Math.atan2(-(car.z - p.rz), car.x - p.rx) - p.h; p.hyT = clamp(Math.atan2(Math.sin(a2), Math.cos(a2)), -1.45, 1.45); p.hpT = 0;
      } else if (hsh < 0.3) { p.hyT = (Math.round(hash(PEDT.tick, q, 6) * 4) - 2) * 0.45; p.hpT = hsh < 0.05 ? -0.35 : 0; }
      else if (hsh < 0.5) { p.hyT = 0; p.hpT = 0; }
    }
    /* a servo: constant speed, dead stop */
    var sp = 5.2 * dt; p.hy += clamp(p.hyT - p.hy, -sp, sp); p.hp += clamp(p.hpT - p.hp, -sp * 0.6, sp * 0.6);
    if (p.arm < -5 && p.armT > -5) { p.arm = 0; p.elb = 0.25; }
    if (p.arm > -5) {
      var goS = p.armT > -5 ? p.armT : 0, goE = p.armT > -5 ? p.elbT : 0.25;
      p.arm += clamp(goS - p.arm, -sp * 0.8, sp * 0.8); p.elb += clamp(goE - p.elb, -sp, sp);
      if (p.armT < -5 && Math.abs(p.arm) < 0.02) p.arm = -9;
    }
  }
  function stepPeds(dt) {
    var cfx = Math.cos(car.h), cfz = -Math.sin(car.h), csp = Math.abs(car.vx), used = [0, 0, 0, 0, 0, 0], total = 0;
    /* one clock for the whole town. With the radio on it is the beat of the song. */
    var rb = Radio.beat ? Radio.beat() : null, bpm = rb ? (rb.bpm > 118 ? rb.bpm * 0.92 : rb.bpm < 84 ? rb.bpm * 1.18 : rb.bpm) : 104, omega = Math.PI * bpm / 60;
    if (rb && bpm === rb.bpm) PEDT.beat = rb.beats * Math.PI + Math.PI / 2; else PEDT.beat += omega * dt;
    var tk = Math.floor(simTime * 1.25); PEDT.newTick = tk !== PEDT.tick; PEDT.tick = tk; PEDT.near = 0; PEDT.choir.length = 0;
    /* how many people each street already has, so new ones spread out */
    pedOnEdge.clear();
    for (var q0 = 0; q0 < PED_MAX; q0++) { var pp = peds[q0]; if (pp.i >= 0) { var ee = PE[pp.i]; pedOnEdge.set(ee, (pedOnEdge.get(ee) || 0) + 1); } }
    /* fewer people out late at night, early in the morning and in the rain */
    var hr = env.hour, busy = hr < 6 ? 0.14 : hr < 8 ? 0.14 + (hr - 6) * 0.4 : hr < 18 ? 1 : hr < 23 ? 1 - (hr - 18) * 0.14 : 0.2;
    var cap = Math.min(PED_MAX, Math.round(pedCount * busy * lifeMul * (1 - 0.45 * W.rain - 0.4 * W.snow)));
    for (var q = 0; q < PED_MAX; q++) {
      var p = peds[q];
      if (q >= cap && (p.i < 0 || q >= pedCount || Math.hypot(p.rx - car.x, p.rz - car.z) > 140)) { p.i = -1; p.post = null; continue; }
      if (p.i === -1 || p.i === -3 || Math.hypot(p.rx - car.x, p.rz - car.z) > 330) { p.post = null; if (!pedSpawn(p, p.i === -3 || (p.i === -1 && simTime < 2), q)) continue; }
      var walking = p.i >= 0, seen = Math.hypot(p.rx - car.x, p.rz - car.z), frozen = PEDT.freeze > 0.5 && seen < 220;
      p.armT = -9;
      if (walking) {
        /* the clockwork: time runs through the legs in ticks, six to a stride, and the body moves only as the legs do, so a planted foot stays put */
        var amp = p.stride, rate = omega * (1 + 0.16 * Math.sin(2 * (PEDT.beat - p.phase))), tick = 1 + 0.82 * Math.cos(6 * p.phase);
        if (frozen) rate = 0;
        var dph = rate * tick * dt; p.phase += dph; p.amp = amp; p.v = STEP_LEN * amp * p.s * dph / Math.PI / Math.max(dt, 1e-4);
        p.t += p.dir * p.v * dt;
        var ok = true, guard = 0;
        while (guard++ < 6) {
          var e = PE[p.i], a = ES[e], b = ES[e + 1] - 1, sl = PL[p.i + 1] - PL[p.i];
          if (p.t > sl) { if (p.i + 1 >= b) { ok = pedNext(p, EB[e], e); if (!ok) break; } else { p.i++; p.t -= sl; } }
          else if (p.t < 0) { if (p.i <= a) { ok = pedNext(p, EA[e], e); if (!ok) break; } else { p.i--; p.t += PL[p.i + 1] - PL[p.i]; } }
          else break;
        }
        if (!ok) { p.dir = -p.dir; p.t = clamp(p.t, 0, PL[p.i + 1] - PL[p.i]); }
        /* the car is coming: step back towards the buildings */
        var dxc = p.rx - car.x, dzc = p.rz - car.z, ahead = dxc * cfx + dzc * cfz, side = Math.abs(dxc * cfz - dzc * cfx);
        var threat = csp > 2 && ahead > -2 && ahead < 4 + csp * 1.2 && side < 2.6;
        p.dodge += ((threat ? 1.6 : 0) - p.dodge) * Math.min(1, dt * (threat ? 7 : 0.8));
        pedPos(p);
        /* the drawn figure follows its target at a walking pace, so corners are walked, not jumped */
        var mx = p.x - p.rx, mz = p.z - p.rz, md = Math.hypot(mx, mz), lim = (p.v * 1.6 + (threat ? 4 : 0)) * dt;
        if (md > 25) { p.rx = p.x; p.rz = p.z; }
        else if (md > lim) { p.rx += mx / md * lim; p.rz += mz / md * lim; } else { p.rx = p.x; p.rz = p.z; }
        /* they turn like toys too: at one speed, then stop */
        if (md > 0.02 && lim > 0) { var hh = Math.atan2(-mz, mx), dh = Math.atan2(Math.sin(hh - p.h), Math.cos(hh - p.h)); if (Math.abs(dh) > 0.05) p.h += clamp(dh, -3.4 * dt, 3.4 * dt); }
        p.ry += (p.y - p.ry) * Math.min(1, dt * 8);
      } else {
        p.amp *= Math.max(0, 1 - dt * 6); p.look += dt; if (!frozen) p.wait -= dt;
        var want = p.h;
        if (p.stop) want = Math.atan2(-p.stop.fz, p.stop.fx) + (hash(tk >> 2, q, 9) - 0.5) * 1.2;       /* waiting for the bus: turn a little, now and then */
        else if (p.post) {
          want = p.post.h;
          /* two people talking: one gestures, then the other, never both */
          if (p.post.talk && !frozen && (((tk >> 1) + p.post.turn) & 1)) { p.armT = 0.35 + 0.5 * hash(tk, q, 12); p.elbT = 1.0 + 0.9 * hash(tk, q, 13); }
        }
        var dw = Math.atan2(Math.sin(want - p.h), Math.cos(want - p.h)); if (Math.abs(dw) > 0.03) p.h += clamp(dw, -1.6 * dt, 1.6 * dt);
        if (p.wait < 0 && seen > 45) { p.stop = null; p.post = null; p.i = -1; continue; }
      }
      var wear = p.wear;
      if (W.rain > 0.35 && p.brolly) { wear = (wear & ~WEAR.caseB) | WEAR.brolly; p.arm = 0.32; p.elb = 1.05; p.armT = 0.32; p.elbT = 1.05; }
      if (PEDT.freeze > 0.5 && PEDT.kind === 3 && !(wear & WEAR.brolly) && frozen) {
        /* pointing at the mountain; those with their back to it turn round first */
        var am = Math.atan2(-(1450 - p.rz), -7500 - p.rx), dm = Math.atan2(Math.sin(am - p.h), Math.cos(am - p.h)); p.h += clamp(dm, -2.2 * dt, 2.2 * dt);
        if (Math.abs(dm) < 0.4) { p.armT = 1.72; p.elbT = 0.02; }
      }
      pedHead(p, q, dt, seen);
      if (seen < 60) { PEDT.near++; if (PEDT.choir.length < 12) PEDT.choir.push(p); }
      var fine = seen < (p.near ? 62 : 54) && used[p.coat] < PED_NEAR; p.near = fine;
      var mi = p.coat + (fine ? 0 : 3), mesh = pedMeshes[mi], k = used[mi]++; total++;
      qtmp.setFromAxisAngle(yAxis, p.h);
      mtmp.compose(vtmp.set(p.rx, p.ry, p.rz), qtmp, stmp.set(p.s * p.girth, p.s, p.s * p.girth)); stmp.set(1, 1, 1);
      mesh.setMatrixAt(k, mtmp);
      var A = mesh.geometry.attributes;
      A.iPed.setXYZW(k, p.phase, p.amp, wear, p.hair); A.iPose.setXYZW(k, p.hy, p.hp, p.arm, p.elb);
      A.iShirt.setXYZ(k, p.shirt.r, p.shirt.g, p.shirt.b); A.iPants.setXYZ(k, p.pants.r, p.pants.g, p.pants.b); A.iSkin.setXYZ(k, p.skin.r, p.skin.g, p.skin.b);
      A.iExtra.setXYZW(k, p.pat, p.acc.r, p.acc.g, p.acc.b);
      blobAt(blobUsed.cars + total - 1, p.rx, p.ry, p.rz, p.h, 0.4, 0.4);
    }
    pedMeshes.forEach(function (m, j) {
      m.count = used[j]; m.visible = used[j] > 0; if (!used[j]) return;
      m.instanceMatrix.needsUpdate = true; m.instanceMatrix.clearUpdateRanges(); m.instanceMatrix.addUpdateRange(0, used[j] * 16);
      var A = m.geometry.attributes; ['iPed', 'iPose', 'iShirt', 'iPants', 'iSkin', 'iExtra'].forEach(function (n) { A[n].needsUpdate = true; A[n].clearUpdateRanges(); A[n].addUpdateRange(0, used[j] * A[n].itemSize); });
    });
    blobUsed.peds = total;
  }
