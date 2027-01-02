  /* ==========================================================
     YARDS: grass that stands up around the car, and cars parked in driveways
     ========================================================== */
  /* what each near 256 m tile has on its open ground, 2 m squares: 0 free, 1 beside a building or on a driveway, 2 a building */
  var YARD = new Map();
  function yardAt(x, z) {
    var ix = ((x + HALF) / 256) | 0, iz = ((z + HALF) / 256) | 0, o = YARD.get(iz * 240 + ix);
    return o ? o[(((z + HALF) % 256) / 2 | 0) * 128 + (((x + HALF) % 256) / 2 | 0)] : 0;
  }
  function growGrass() {
    var N = Math.round(132 * Math.sqrt(GFX.q.grass) / 4) * 4, STEP = 0.66 / Math.pow(GFX.q.grass, 0.25), R = N * STEP / 2;
    var pos = [], nor = [], uvs = [];
    for (var b = 0; b < 3; b++) { var a = b * Math.PI / 3 + 0.2, c = Math.cos(a) * 0.5, s = Math.sin(a) * 0.5; [[-1, 0], [1, 0], [1, 1], [-1, 0], [1, 1], [-1, 1]].forEach(function (q) { pos.push(c * q[0], q[1] - 0.03, s * q[0]); nor.push(s * 0.5, 1, -c * 0.5); uvs.push(q[0] * 0.5 + 0.5, q[1]); }); }
    var geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); geo.setAttribute('aU', new THREE.Float32BufferAttribute(uvs, 2));
    var mat = litMaterial(std({ side: THREE.DoubleSide, roughness: 0.75, metalness: 0, envMapIntensity: 0.9 }), { key: 'grass', defines: { FOLIAGE: 1 },
      vhead: 'varying vec2 vGU; varying float vGh; attribute vec2 aU;\n', fhead: 'uniform sampler2D tLeaf; varying vec2 vGU; varying float vGh; float gfxThru = 0.8;\n',
      /* the photographed blades give the shape and the light and dark; the colour is the ground's own, so that tufts sit in their lawn */
      color: '{ vec4 g = texture2D(tLeaf, vGU); vec2 dx = dFdx(vGU) * 2048.0; g.a *= 1.0 + clamp(0.5 * log2(dot(dx, dx) + 1e-6), 0.0, 5.0) * 0.3; if (g.a < 0.4) discard; float l = dot(g.rgb, vec3(0.3, 0.6, 0.1)); diffuseColor.rgb = mix(diffuseColor.rgb * (0.35 + l * 4.6), g.rgb * 1.5, 0.22) * (0.72 + 0.55 * vGh) * (1.0 - 0.25 * uWet); }' });
    var prev = mat.onBeforeCompile;
    mat.onBeforeCompile = function (sh) {
      prev(sh); sh.uniforms.uWind = WIND; sh.uniforms.uTime = LIT.uTime; sh.uniforms.tLeaf = LEAFU;
      sh.vertexShader = 'uniform float uWind; uniform float uTime;\n' + sh.vertexShader.replace('#include <begin_vertex>', [
        '#include <begin_vertex>',
        'vec3 ip = vec3(instanceMatrix[3].x, instanceMatrix[3].y, instanceMatrix[3].z); float gd = distance(ip, cameraPosition), hs = fract(sin(dot(ip.xz, vec2(12.9898, 78.233))) * 43758.5453), tallG = length(instanceMatrix[1].xyz);',
        'transformed *= 1.0 - smoothstep(' + (R * 0.6).toFixed(1) + ', ' + (R * 0.97).toFixed(1) + ', gd + hs * 4.0);',
        'float bend = max(position.y, 0.0) * (0.05 + 0.24 * uWind); transformed.x += (sin(uTime * 2.1 + ip.x * 0.35 + ip.z * 0.2) + 0.4 * sin(uTime * 5.3 + ip.x * 2.0)) * bend; transformed.z += cos(uTime * 1.6 + ip.z * 0.4) * bend * 0.6;',
        /* short grass is green tufts; where it grows long there is dry grass and seed heads among it */
        'float cel = tallG < 0.34 ? (hs < 0.5 ? 0.0 : 1.0) : hs < 0.35 ? 2.0 : hs < 0.6 ? 3.0 : hs < 0.8 ? 0.0 : 1.0; vGU = (vec2(cel, 0.0) + 0.008 + aU * 0.984) * 0.25; vGh = aU.y;'
      ].join('\n')).replace('#include <beginnormal_vertex>', 'vec3 objectNormal = vec3(normal);')
      /* both faces of a blade take the light of the ground they stand on */
      ; sh.fragmentShader = sh.fragmentShader.replace('#include <normal_fragment_begin>', 'float faceDirection = 1.0; vec3 normal = normalize(vNormal); vec3 nonPerturbedNormal = normal;');
    };
    var mesh = new THREE.InstancedMesh(geo, mat, N * N), c1 = new THREE.Color(1, 1, 1), zero = new THREE.Matrix4().makeScale(0, 0, 0), e = new THREE.Euler();
    mesh.layers.disable(0); mesh.layers.enable(1);      /* too small for the reflections */
    mesh.frustumCulled = false; mesh.receiveShadow = true; mesh.castShadow = false;
    for (var k = 0; k < N * N; k++) { mesh.setMatrixAt(k, zero); mesh.setColorAt(k, c1); }
    scene.add(mesh);
    var cx = null, cz = null, todo = [];
    function fill(i, j) {
      var slot = (((j % N) + N) % N) * N + (((i % N) + N) % N), x = (i + 0.1 + 0.8 * hash(i, j, 21)) * STEP, z = (j + 0.1 + 0.8 * hash(j, i, 22)) * STEP, ok = false;
      if (Math.abs(x) < HALF - 300 && Math.abs(z) < HALF - 300 && codeAt(x, z) === LAND && !yardAt(x, z) && !landAt(LW, x, z) && !inPad(x, z, 1)) {
        var y = terrainH(x, z), q = FL.q, u = urbanAt(x, z), cov = coverAt(x, z), rough = clamp(1 - u / 70, 0, 1), n = vnoiseJS(x * 0.06, z * 0.06), nb = !!YARD.get((((z + HALF) / 256) | 0) * 240 + (((x + HALF) / 256) | 0));
        /* town lawns are mown, with longer tufts along fences and kerbs; out of town it grows */
        var dens = lerp(0.85, 1.0, rough) * (0.62 + 0.8 * n) * (1 - clamp((cov - 0.24) * 8, 0, 1)) * (q < 1.0 ? 0.3 - rough * 0.25 : 1);
        if (nb && y > 0.6 && y < 900 && hash(i, j, 23) < dens) {
          var edge = q < 2.2 && q > 0.1 ? 1.35 : 1, h = lerp(0.13 + 0.12 * n, 0.22 + 0.42 * n * n, rough) * (0.75 + 0.5 * hash(i, j, 24)) * edge, w = lerp(0.95, 1.05, rough) * (0.8 + 0.5 * hash(i, j, 25)) * (0.75 + h); h *= 1.25;
          landColour(x, z, y, 0.1); var dry = clamp(rough * 0.6 + n * 0.5 - 0.25, 0, 0.7);
          c1.setRGB(tc.r * lerp(0.92, 1.3, dry), tc.g * lerp(1.0, 1.12, dry), tc.b * lerp(0.72, 0.78, dry));
          qtmp.setFromEuler(e.set(0, hash(i, j, 26) * 6.283, 0)); mtmp.compose(vtmp.set(x, y - 0.01, z), qtmp, stmp.set(w, h, w)); stmp.set(1, 1, 1);
          mesh.setMatrixAt(slot, mtmp); mesh.setColorAt(slot, c1); ok = true;
        }
      }
      if (!ok) mesh.setMatrixAt(slot, zero);
    }
    return {
      mesh: mesh,
      /* cells the car leaves behind are used again ahead of it, a few hundred a frame */
      update: function (all) {
        var i0 = Math.round(camera.position.x / STEP), j0 = Math.round(camera.position.z / STEP), i, j, H = N / 2;
        if (cx === null || Math.abs(i0 - cx) >= N || Math.abs(j0 - cz) >= N) { todo = []; for (j = j0 - H; j < j0 + H; j++) for (i = i0 - H; i < i0 + H; i++) todo.push(i, j); cx = i0; cz = j0; }
        while (cx !== i0) { var sx = i0 > cx ? 1 : -1, col0 = sx > 0 ? cx + H : cx - H - 1; for (j = cz - H; j < cz + H; j++) todo.push(col0, j); cx += sx; }
        while (cz !== j0) { var sz = j0 > cz ? 1 : -1, row0 = sz > 0 ? cz + H : cz - H - 1; for (i = cx - H; i < cx + H; i++) todo.push(i, row0); cz += sz; }
        if (!todo.length) return;
        var n = all ? 1e9 : Math.max(500, todo.length / 24 | 0), t0 = performance.now(), k = 0;
        for (; k < todo.length && k < n * 2; k += 2) {
          if (!all && (k & 63) === 0 && performance.now() - t0 > 2.5) break;
          i = todo[k]; j = todo[k + 1];
          if (i >= cx - H && i < cx + H && j >= cz - H && j < cz + H) fill(i, j);
        }
        todo = k >= todo.length ? [] : todo.slice(k);
        mesh.instanceMatrix.needsUpdate = true; mesh.instanceColor.needsUpdate = true;
      },
      reset: function () { cx = null; }
    };
  }
  var GRASS = growGrass();
  function vnoiseJS(x, z) {
    var i = Math.floor(x), j = Math.floor(z), u = x - i, v = z - j; u = u * u * (3 - 2 * u); v = v * v * (3 - 2 * v);
    return (hash(i, j, 31) * (1 - u) + hash(i + 1, j, 31) * u) * (1 - v) + (hash(i, j + 1, 31) * (1 - u) + hash(i + 1, j + 1, 31) * u) * v;
  }
  /* cars parked in driveways: buildBuildings lists a place for each, stepTraffic draws the nearest with the traffic's own bodies */
  var PARKED = new Map();
  function park(t, b, x, z, h) {
    var y = terrainH(x, z), c = Math.cos(h), s = Math.sin(h), yf = terrainH(x + c * 1.3, z - s * 1.3), yb = terrainH(x - c * 1.3, z + s * 1.3);
    if (!PARKED.has(t)) PARKED.set(t, new Map());
    var ty = pickType(hash(b, 41, 1)); if (TYPES[ty].bus || TYPES[ty].truck || TYPES[ty].taxi) ty = 0;
    PARKED.get(t).set(b, { type: ty, seed: b % 32, x: x, y: (yf + yb) / 2 + 0.05, z: z, h: h, pitch: Math.atan2(yf - yb, 2.6), col: vehColour(TYPES[ty], (b * 7 + 3) | 0) });
  }
