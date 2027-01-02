
  /* ==========================================================
     THE DASH (v18)
     What the driver looks at: a padded dash with a hood over three dials, a strip of wood that never grew, an AM radio that has
     somehow learnt FM, two sliders for the heater, vents, sun visors, the column with its stalks. The dials work.
     Axes as in the car: x ahead, y up, z to the right; heights before the cabin's own drop (sigma.cab).
     ========================================================== */
  var Dash = (function () {
    var root = new THREE.Group(); root.position.y = sigma.cab; carG.add(root);
    var ZD = 0.37, TILT = 0.24;
    /* dark vinyl, chrome and wood, each one mesh; colours are in the vertices */
    var V_ = [], M_ = [], W_ = [];
    function paintG(g, hex) { var n = g.attributes.position.count, c = C(hex), a = new Float32Array(n * 3); for (var i = 0; i < n; i++) { a[i * 3] = c.r; a[i * 3 + 1] = c.g; a[i * 3 + 2] = c.b; } g.setAttribute('color', new THREE.BufferAttribute(a, 3)); return g; }
    function put(list, g, hex, x, y, z, rx, ry, rz) {
      if (g.index) g = g.toNonIndexed(); if (rx) g.rotateX(rx); if (ry) g.rotateY(ry); if (rz) g.rotateZ(rz); g.translate(x || 0, y || 0, z || 0); list.push(paintG(g, hex)); return g;
    }
    function shape(pts) { var s = new THREE.Shape(); pts.forEach(function (p, i) { if (i) s.lineTo(p[0], p[1]); else s.moveTo(p[0], p[1]); }); s.closePath(); return s; }
    function rr(x0, y0, x1, y1, r) {      /* a rectangle with round corners */
      var s = new THREE.Shape(); s.moveTo(x0 + r, y0); s.lineTo(x1 - r, y0); s.absarc(x1 - r, y0 + r, r, -Math.PI / 2, 0); s.lineTo(x1, y1 - r); s.absarc(x1 - r, y1 - r, r, 0, Math.PI / 2); s.lineTo(x0 + r, y1); s.absarc(x0 + r, y1 - r, r, Math.PI / 2, Math.PI);
      s.lineTo(x0, y0 + r); s.absarc(x0 + r, y0 + r, r, Math.PI, Math.PI * 1.5); return s;
    }
    function solid(s, depth, bev, steps, deg) { var g = new THREE.ExtrudeGeometry(s, { depth: depth, steps: steps || 1, curveSegments: 8, bevelEnabled: bev > 0, bevelSize: bev, bevelThickness: bev, bevelOffset: -bev, bevelSegments: 3 }); g.deleteAttribute('uv'); creaseNormals(g, deg || 40); return g; }
    /* a block with rounded edges: w ahead, h up, d across */
    function block(list, hex, w, h, d, x, y, z, r, rz) { var g = solid(rr(-d / 2, -h / 2, d / 2, h / 2, Math.min(r * 1.6, h * 0.45, d * 0.45)), Math.max(0.0005, w - 2 * r), r); g.translate(0, 0, -w / 2 + r); g.rotateY(Math.PI / 2); return put(list, g, hex, x, y, z, 0, 0, rz || 0); }
    function tube(list, hex, a, b, r0, r1) {
      var A = new THREE.Vector3(a[0], a[1], a[2]), B = new THREE.Vector3(b[0], b[1], b[2]), d = B.clone().sub(A), g = new THREE.CylinderGeometry(r1, r0, d.length(), 20, 1), q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.clone().normalize());
      g.applyQuaternion(q); return put(list, g, hex, (A.x + B.x) / 2, (A.y + B.y) / 2, (A.z + B.z) / 2);
    }
    var VIN = '#1e1b19', BLK = '#121110', GREY = '#3a3937', CREAM = '#b3aa97';

    /* the pad: one profile swept across the car, its far edge following the windscreen */
    (function () {
      var P = [[0.640, 0.690], [0.604, 0.705], [0.590, 0.735], [0.581, 0.838], [0.567, 0.848], [0.553, 0.862], [0.546, 0.880], [0.548, 0.900], [0.560, 0.917], [0.580, 0.926], [0.640, 0.930], [0.740, 0.930], [0.860, 0.918], [0.860, 0.690]].reverse();
      var g = solid(shape(P), 1.32, 0, 24, 55); g.translate(0, 0, -0.66); var p = g.attributes.position, i;
      for (i = 0; i < p.count; i++) { var x = p.getX(i), z = p.getZ(i), y = p.getY(i); if (x > 0.60) p.setX(i, x - 0.15 * z * z * (x - 0.60) / 0.26); p.setY(i, y - 0.018 * Math.pow(Math.abs(z) / 0.66, 4)); }
      creaseNormals(g, 55); put(V_, g, VIN);
    })();
    /* the hood over the dials */
    (function () {
      var o = rr(-0.222, 0.852, 0.222, 0.998, 0.040), h = rr(-0.208, 0.866, 0.208, 0.986, 0.030); o.holes.push(h);
      var g = solid(o, 0.105, 0.005, 1, 50); g.rotateY(Math.PI / 2); var p = g.attributes.position; for (var i = 0; i < p.count; i++) p.setX(i, p.getX(i) + (p.getY(i) - 0.925) * (p.getX(i) < 0.05 ? 0.14 : 0));
      creaseNormals(g, 50); put(V_, g, VIN, 0.556, 0, ZD);
      put(V_, new THREE.BoxGeometry(0.01, 0.135, 0.43), BLK, 0.655, 0.925, ZD);
    })();
    /* the middle: a housing for the radio and the heater; the lid of the glovebox; an ashtray */
    block(V_, BLK, 0.040, 0.158, 0.230, 0.585, 0.772, 0, 0.005); block(V_, VIN, 0.016, 0.078, 0.440, 0.588, 0.740, -0.385, 0.005);
    block(V_, GREY, 0.012, 0.034, 0.150, 0.570, 0.712, 0, 0.003); block(M_, '#b9bcbd', 0.006, 0.006, 0.050, 0.563, 0.722, 0, 0.002);
    block(M_, '#b9bcbd', 0.010, 0.014, 0.034, 0.579, 0.768, -0.385, 0.003);
    /* two sheets of wood-coloured plastic with a fine chrome edge */
    [[-0.645, -0.122], [0.122, 0.142], [0.598, 0.645]].forEach(function (q) { block(W_, '#ffffff', 0.008, 0.044, q[1] - q[0], 0.5795, 0.811, (q[0] + q[1]) / 2, 0.0015); });
    block(M_, '#c9cbcc', 0.005, 0.0025, 0.523, 0.576, 0.8345, -0.3835, 0.0008); block(M_, '#c9cbcc', 0.005, 0.0025, 0.523, 0.576, 0.7875, -0.3835, 0.0008);
    /* vents: a round one at each end, a pair in the middle on top of the radio */
    [-0.585, 0.622].forEach(function (z) {
      put(M_, new THREE.TorusGeometry(0.030, 0.0026, 10, 40), '#c9cbcc', 0.573, 0.812, z, 0, Math.PI / 2); put(V_, new THREE.CylinderGeometry(0.029, 0.029, 0.01, 32), '#0b0b0b', 0.577, 0.812, z, 0, 0, Math.PI / 2);
      for (var i = -2; i < 3; i++) put(V_, new THREE.BoxGeometry(0.010, 0.0022, 2 * Math.sqrt(0.028 * 0.028 - i * i * 0.0001)), GREY, 0.571, 0.812 + i * 0.010, z, 0, 0, 0.5);
    });
    [-0.085, 0.085].forEach(function (z) { block(V_, '#0b0b0b', 0.050, 0.010, 0.130, 0.665, 0.930, z, 0.003); for (var i = 0; i < 9; i++) put(V_, new THREE.BoxGeometry(0.044, 0.003, 0.002), GREY, 0.665, 0.9355, z - 0.056 + i * 0.014); });
    /* radio knobs, heater slides */
    [-0.092, 0.092].forEach(function (z) { tube(M_, '#c9cbcc', [0.566, 0.821, z], [0.552, 0.821, z], 0.0125, 0.0115); tube(V_, '#0e0e0e', [0.553, 0.821, z], [0.546, 0.821, z], 0.0085, 0.0080); });
    block(M_, '#b9bcbd', 0.012, 0.014, 0.006, 0.560, 0.7600, 0.030, 0.0015); block(M_, '#b9bcbd', 0.012, 0.014, 0.006, 0.560, 0.7425, -0.042, 0.0015);
    /* the column, its stalks and the key */
    tube(V_, BLK, [0.500, 0.871, ZD], [0.640, 0.806, ZD], 0.034, 0.046); tube(V_, BLK, [0.487, 0.877, ZD], [0.502, 0.870, ZD], 0.040, 0.040);
    [[1, 0.008], [-1, 0.004]].forEach(function (q) { var s = q[0]; tube(M_, '#9b9ea0', [0.515, 0.868, ZD + s * 0.03], [0.505, 0.884, ZD + s * 0.118], 0.0036, 0.0032); tube(V_, '#0e0e0e', [0.505, 0.884, ZD + s * 0.112], [0.500, 0.892, ZD + s * 0.158], 0.0062, 0.0072); });
    tube(M_, '#c9cbcc', [0.560, 0.842, ZD + 0.036], [0.556, 0.846, ZD + 0.060], 0.009, 0.009); block(M_, '#c9b27a', 0.016, 0.022, 0.003, 0.554, 0.846, ZD + 0.070, 0.001);

    /* sun visors folded up against the head lining: find the lining above, then lay them along it */
    var visor = [];
    (function () {
      var rc = new THREE.Raycaster(), tests = [], up = new THREE.Vector3(0, 1, 0); carG.updateMatrixWorld(true); rc.layers.mask = -1;
      carG.traverse(function (o) { if (o.isMesh && o.material.clearcoat > 0.5) tests.push(o); });
      function roof(x, z) { var s0 = tests.map(function (o) { var s = o.material.side; o.material.side = THREE.DoubleSide; return s; }); rc.set(new THREE.Vector3(x, 1.0 + sigma.cab, z).applyMatrix4(carG.matrixWorld), up); var h = rc.intersectObjects(tests, false); tests.forEach(function (o, i) { o.material.side = s0[i]; }); return h.length ? h[0].distance + 1.0 : 1.33; }
      [-0.33, 0.33].forEach(function (zc) {
        var xs = [0.135, 0.285], zs = [zc - 0.20, zc + 0.20], H = xs.map(function (x) { return zs.map(function (z) { return roof(x, z); }); }), g = solid(rr(-0.20, -0.075, 0.20, 0.075, 0.022), 0.006, 0.005, 1, 60), p, i;
        g.rotateX(-Math.PI / 2); g.rotateY(Math.PI / 2); g.translate(0.21, 0, zc); p = g.attributes.position;       /* flat: x ahead, z across */
        for (i = 0; i < p.count; i++) { var u = (p.getX(i) - xs[0]) / 0.15, v = (p.getZ(i) - zs[0]) / 0.4, r = lerp(lerp(H[0][0], H[0][1], v), lerp(H[1][0], H[1][1], v), u); p.setY(i, p.getY(i) + r - 0.030); }
        creaseNormals(g, 60); put(visor, g, CREAM);
        tube(M_, '#c9cbcc', [0.292, lerp(H[1][0], H[1][1], 0.04) - 0.020, zs[0] + 0.02], [0.292, lerp(H[1][0], H[1][1], 0.96) - 0.020, zs[1] - 0.02], 0.0032, 0.0032);
      });
    })();

    /* surfaces */
    var vin = litMaterial(std({ vertexColors: true, roughness: 0.6, metalness: 0 }), { key: 'dashv', vhead: 'varying vec3 vLc;\n', vmain: 'vLc = position;', fhead: 'varying vec3 vLc; vec2 gr = vec2(0.0);\n',
      color: '{ vec3 q = vLc * 330.0; float px = length(fwidth(vLc)) * 330.0, k = (1.0 - smoothstep(0.35, 1.1, px)) * (1.0 - 0.8 * step(0.25, diffuseColor.g)); if (k > 0.0) { vec2 a = abs(normalize(vWN).y) > 0.6 ? q.xz : q.zy; float n0 = dnoise(a), nx = dnoise(a + vec2(0.35, 0.0)), ny = dnoise(a + vec2(0.0, 0.35)); gr = vec2(n0 - nx, n0 - ny) * 0.55 * k; diffuseColor.rgb *= 1.0 + (n0 - 0.5) * 0.5 * k; } }',
      normal: 'normal = lean(normal, vec3(0.7, 0.0, 0.7), vec3(0.0, 1.0, 0.0), gr);' });
    var wood = litMaterial(new THREE.MeshPhysicalMaterial({ color: 0xffffff, roughness: 0.55, clearcoat: 0.5, clearcoatRoughness: 0.22 }), { key: 'dashw', vhead: 'varying vec3 vLc;\n', vmain: 'vLc = position;', fhead: 'varying vec3 vLc;\n',
      color: '{ vec2 p = vec2(vLc.z * 7.0, vLc.y * 95.0); float w = dnoise(p * vec2(0.9, 0.16)) * 3.2 + dnoise(p * vec2(0.35, 0.05) + 7.0) * 4.0; float ring = 0.5 + 0.5 * sin(p.y * 0.55 + w * 4.2); float pore = smoothstep(0.62, 0.8, dnoise(p * vec2(1.3, 2.6) + 3.0)); diffuseColor.rgb = mix(vec3(0.27, 0.115, 0.042), vec3(0.50, 0.255, 0.105), ring) * (1.0 - 0.45 * pore) * (0.86 + 0.28 * dnoise(p * vec2(4.0, 1.2))); }' });
    var metal = std({ vertexColors: true, roughness: 0.22, metalness: 1 });
    function mesh(list, mat, by) { var m = new THREE.Mesh(mergeGeos(list), mat); m.castShadow = false; m.receiveShadow = true; noProbe(m); (by || root).add(m); return m; }
    mesh(V_, vin); mesh(M_, metal); mesh(W_, wood); mesh(visor, vin);

    /* everything printed is on one sheet: the three dials, the radio, the heater's legend, a badge */
    var SW = 2048, SH = 1024, CH = 570, IV = '#f2e9d2', AM = '#f0a830';
    var sheet = picture(SW, SH, function (g) {
      function ft(px, w) { return (w || 600) + ' ' + px + 'px "Space Grotesk", system-ui, sans-serif'; }
      function txt(s, x, y, px, col, w) { g.font = ft(px, w); g.fillStyle = col || IV; g.fillText(s, x, y); }
      function tick(x, y, a, r0, r1, w, col) { g.strokeStyle = col || IV; g.lineWidth = w; g.beginPath(); g.moveTo(x + r0 * Math.cos(a), y + r0 * Math.sin(a)); g.lineTo(x + r1 * Math.cos(a), y + r1 * Math.sin(a)); g.stroke(); }
      function disc(x, y, r) { var q = g.createRadialGradient(x, y, r * 0.2, x, y, r); q.addColorStop(0, '#15130f'); q.addColorStop(0.93, '#0b0a09'); q.addColorStop(0.95, '#77787a'); q.addColorStop(0.975, '#d5d7d8'); q.addColorStop(1, '#2a2a2a'); g.fillStyle = q; g.beginPath(); g.arc(x, y, r, 0, 7); g.fill(); }
      g.fillStyle = '#0d0c0b'; g.fillRect(0, 0, SW, SH); g.textAlign = 'center'; g.textBaseline = 'middle'; var v, a, i, A0 = Math.PI * 0.75, AS = Math.PI * 1.5;
      /* speedo */
      var x = SW / 2, y = 268, R = 256; disc(x, y, R);
      for (v = 0; v <= 180; v += 5) { a = A0 + AS * v / 180; var maj = v % 20 === 0; tick(x, y, a, maj ? R - 54 : v % 10 ? R - 34 : R - 42, R - 20, maj ? 7 : v % 10 ? 2.5 : 4); if (maj) txt(String(v), x + (R - 84) * Math.cos(a), y + (R - 84) * Math.sin(a), 38); }
      txt('km/h', x, y - 74, 26, AM); g.fillStyle = '#050505'; g.fillRect(x - 92, y + 66, 184, 46); ['0', '4', '7', '8', '4', '3'].forEach(function (d, k) { g.fillStyle = k === 5 ? IV : '#171513'; g.fillRect(x - 88 + k * 30, y + 69, 26, 40); txt(d, x - 75 + k * 30, y + 91, 32, k === 5 ? '#171513' : IV); });
      /* fuel above, temperature below */
      x = 372; R = 212; y = 276; disc(x, y, R);
      function arc(a0, a1, l, r) { for (i = 0; i <= 4; i++) tick(x, y, a0 + (a1 - a0) * i / 4, R - (i % 2 ? 44 : 54), R - 20, i % 2 ? 4 : 7); txt(l, x + (R - 82) * Math.cos(a0), y + (R - 82) * Math.sin(a0), 36); txt(r, x + (R - 82) * Math.cos(a1), y + (R - 82) * Math.sin(a1), 36); }
      arc(Math.PI * 1.14, Math.PI * 1.86, 'E', 'F'); arc(Math.PI * 0.86, Math.PI * 0.14, 'C', 'H'); g.strokeStyle = '#d23c1a'; g.lineWidth = 9; g.beginPath(); g.arc(x, y, R - 24, Math.PI * 1.12, Math.PI * 1.20); g.stroke(); g.beginPath(); g.arc(x, y, R - 24, Math.PI * 0.12, Math.PI * 0.20); g.stroke();
      txt('FUEL', x, y - 104, 28, AM); txt('TEMP', x, y + 104, 28, AM);
      /* clock */
      x = SW - 372; disc(x, y, R); for (i = 0; i < 60; i++) tick(x, y, i * Math.PI / 30, i % 15 === 0 ? R - 62 : i % 5 ? R - 32 : R - 50, R - 20, i % 15 === 0 ? 10 : i % 5 ? 2.5 : 5); txt('QUARTZ', x, y + 84, 24, AM);
      /* names of the lamps along the bottom; they light from in front */
      [['OIL', 660], ['CHARGE', 800], ['BEAM', 1248], ['FUEL', 1388]].forEach(function (q) { txt(q[0], q[1], CH - 14, 20, '#7c735f'); });
      /* radio */
      var oy = CH + 10; g.fillStyle = '#100f0e'; g.fillRect(0, oy, 900, 260); g.fillStyle = '#e8d9a8'; g.fillRect(120, oy + 26, 660, 104); g.fillStyle = '#3a2417'; for (v = 88; v <= 108; v += 1) { x = 150 + (v - 88) * 30; g.fillRect(x - 1.5, oy + (v % 4 ? 98 : 84), 3, v % 4 ? 20 : 34); if (v % 4 === 0) txt(String(v), x, oy + 58, 38, '#3a2417'); }
      txt('FM', 798 + 24, oy + 80, 24, AM); for (i = 0; i < 5; i++) { g.fillStyle = '#d6cfbd'; g.fillRect(140 + i * 126, oy + 164, 112, 66); g.fillStyle = '#8f8876'; g.fillRect(140 + i * 126, oy + 222, 112, 8); }
      /* heater */
      g.fillStyle = '#151312'; g.fillRect(920, oy, 900, 260); var q = g.createLinearGradient(1000, 0, 1740, 0); q.addColorStop(0, '#4a90c0'); q.addColorStop(1, '#d1452a'); g.fillStyle = q; g.fillRect(1000, oy + 84, 740, 12); g.fillStyle = '#cfc4a8'; g.fillRect(1000, oy + 176, 740, 8);
      txt('COLD', 1040, oy + 42, 34); txt('HOT', 1712, oy + 42, 34); txt('OFF', 1030, oy + 224, 34); txt('FAN', 1370, oy + 224, 34); txt('HI', 1720, oy + 224, 34);
      /* badge */
      g.fillStyle = '#0d0c0b'; g.fillRect(0, oy + 280, 700, 160); g.font = 'italic 400 120px "EB Garamond", serif'; g.fillStyle = '#e3c98a'; g.fillText('Sigma', 220, oy + 356);
    }, 8);
    if (document.fonts && document.fonts.load) Promise.all([document.fonts.load('600 40px "Space Grotesk"'), document.fonts.load('italic 400 40px "EB Garamond"')]).then(sheet.redraw, function () { });
    function card(w, h, px, py, pw, ph) { var g = new THREE.PlaneGeometry(w, h), u = g.attributes.uv; for (var i = 0; i < 4; i++) u.setXY(i, (px + u.getX(i) * pw) / SW, 1 - (py + (1 - u.getY(i)) * ph) / SH); return g; }
    var print = std({ map: sheet, emissiveMap: sheet, emissive: new THREE.Color(0, 0, 0), roughness: 0.42, metalness: 0 });
    function printed(g, x, y, z, by) { var m = new THREE.Mesh(g, print); m.rotation.y = -Math.PI / 2; m.position.set(x, y, z); m.receiveShadow = true; noProbe(m); (by || root).add(m); return m; }
    var face = new THREE.Group(); face.position.set(0.600, 0.9255, ZD); face.rotation.z = -TILT; root.add(face);
    printed(card(0.420, 0.117, 0, 0, SW, CH), 0, 0, 0, face);
    printed(card(0.196, 0.0566, 0, CH + 10, 900, 260), 0.5645, 0.821, 0); printed(card(0.196, 0.0566, 920, CH + 10, 900, 260), 0.5645, 0.7515, 0);

    /* needles: each turns about its own middle; 0 points up, and right is positive */
    var nMat = new THREE.MeshStandardMaterial({ color: 0xff5a14, emissive: 0xff4a10, emissiveIntensity: 0.25, roughness: 0.5 }), capM = std({ color: 0x0c0c0c, roughness: 0.4 }), live = new THREE.Group(); face.add(live);
    var S1 = 0.420 / SW;      /* metres to one pixel of the sheet */
    function hand(px, py, r, w, hex) {
      var h = new THREE.Group(), s = new THREE.Shape(); s.moveTo(-w, -r * 0.2); s.lineTo(w, -r * 0.2); s.lineTo(w * 0.35, r); s.lineTo(-w * 0.35, r); s.closePath();
      var g = new THREE.ShapeGeometry(s); g.rotateY(-Math.PI / 2); var m = new THREE.Mesh(g, hex ? std({ color: C(hex), roughness: 0.5, emissive: new THREE.Color(0, 0, 0) }) : nMat); if (hex) hands.push(m.material); h.add(noProbe(m));
      var c = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.13, r * 0.15, 0.004, 24).rotateZ(Math.PI / 2), capM); c.position.x = -0.002; h.add(noProbe(c)); h.position.set(-0.004, (CH / 2 - py) * S1, (px - SW / 2) * S1); live.add(h); return h;
    }
    var hands = [], speed = hand(SW / 2, 268, 0.0455, 0.0013), fuel = hand(372, 268, 0.033, 0.0011), temp = hand(372, 284, 0.033, 0.0011), hour = hand(SW - 372, 276, 0.022, 0.0018, IV), mins = hand(SW - 372, 276, 0.034, 0.0012, IV);
    hour.children[0].position.x = 0.001;
    var tuner = new THREE.Mesh(new THREE.PlaneGeometry(0.0016, 0.021), new THREE.MeshBasicMaterial({ color: 0xc0240c })); tuner.rotation.y = -Math.PI / 2; tuner.position.set(0.5640, 0.832, 0); root.add(noProbe(tuner));
    /* warning lamps: a little coloured lens in front of each name */
    function lamp(px, hex) { var m = new THREE.Mesh(new THREE.CircleGeometry(0.0034, 20), new THREE.MeshBasicMaterial({ color: new THREE.Color(0.02, 0.02, 0.02) })); m.rotation.y = -Math.PI / 2; m.position.set(-0.002, (CH / 2 - (CH - 46)) * S1, (px - SW / 2) * S1); live.add(noProbe(m)); var c = C(hex); return function (k) { m.material.color.setRGB(0.02 + c.r * k, 0.02 + c.g * k, 0.02 + c.b * k); }; }
    var L = { oil: lamp(660, '#ff2a10'), chg: lamp(800, '#ff2a10'), beam: lamp(1248, '#3a86ff'), fuel: lamp(1388, '#ffa51e') };
    var sh = { v: 0, f: 0.3, t: 0 };
    function turn(a0, a1, k) { return lerp(a0, a1, clamp(k, 0, 1)) + Math.PI / 2; }
    return {
      root: root,
      update: function (dt) {
        var inside = camMode === 1 && !DBG.cam || DBG.cam && DBG.dash; live.visible = tuner.visible = inside; var n = LIT.uNight.value;
        print.emissive.setRGB(0.16 + 1.05 * n, 0.15 + 0.62 * n, 0.13 + 0.28 * n); if (!inside) return;
        sh.v += (Math.abs(car.v) * 3.6 - sh.v) * Math.min(1, dt * 8); sh.f += (car.fuel / TANK - sh.f) * Math.min(1, dt * 1.5); sh.t += ((car.engineOn ? 0.5 : 0) - sh.t) * Math.min(1, dt * 0.02);
        speed.rotation.x = turn(Math.PI * 0.75, Math.PI * 2.25, sh.v / 180 + Math.sin(simTime * 31) * 0.0012 * Math.min(1, sh.v / 20));
        fuel.rotation.x = turn(Math.PI * 1.14, Math.PI * 1.86, sh.f + car.ax * 0.004); temp.rotation.x = turn(Math.PI * 0.86, Math.PI * 0.14, sh.t);
        var h = env.hour; hour.rotation.x = h / 12 * Math.PI * 2; mins.rotation.x = (h % 1) * Math.PI * 2;
        nMat.emissiveIntensity = 0.25 + 1.3 * n; hands.forEach(function (m) { m.emissive.setRGB(0.8 * n, 0.6 * n, 0.35 * n); });
        var off = car.engineOn ? 0 : 2.5; L.oil(off); L.chg(off); L.beam(n > 0.3 ? 2 : 0); L.fuel(car.fuel < TANK * 0.12 ? 2.2 : 0);
        var f = Radio.dial(); tuner.position.z = (150 + (f - 88) * 30 - 450) / 900 * 0.196;
      }
    };
  })();
