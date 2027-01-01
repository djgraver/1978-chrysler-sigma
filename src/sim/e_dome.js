
  /* ==========================================================
     CLOUDS (v18)
     Real volumes: each line of sight is walked through a layer of noise 1.5 to 3 km up, and from every point light is followed
     towards the sun. That is far too much for every picture, so the clouds are painted onto a dome, a sixteenth of it at a time,
     and the sky fades from one finished dome to the next.
     ========================================================== */
  var CLOUD = { n: 0, res: +((/[?&]cloud=(\d+)/.exec(location.search) || [])[1] || (GFX.level === 'ultra' ? 1536 : GFX.level === 'low' ? 640 : 1024)), cold: 2, a: null, b: null, c: null, t: 0 };
  var cloudNoise = (function () {
    /* 64 cubed, repeating: billowy lumps (red) and a finer grain to eat into their edges (green) */
    var N = 64, d = new Uint8Array(N * N * N * 2), pts = {}, x, y, z;
    function cells(f) { var a = new Float32Array(f * f * f * 3), i; for (i = 0; i < a.length; i++) a[i] = hash(i, f, 401); return a; }
    [4, 8, 16].forEach(function (f) { pts[f] = cells(f); });
    function worley(px, py, pz, f) {
      var X = px * f, Y = py * f, Z = pz * f, ix = Math.floor(X), iy = Math.floor(Y), iz = Math.floor(Z), best = 9, P = pts[f];
      for (var k = -1; k < 2; k++) for (var j = -1; j < 2; j++) for (var i = -1; i < 2; i++) {
        var a = ((((iz + k) % f + f) % f) * f + ((iy + j) % f + f) % f) * f + ((ix + i) % f + f) % f, dx = ix + i + P[a * 3] - X, dy = iy + j + P[a * 3 + 1] - Y, dz = iz + k + P[a * 3 + 2] - Z, q = dx * dx + dy * dy + dz * dz; if (q < best) best = q;
      }
      return 1 - Math.min(1, Math.sqrt(best));
    }
    function val(px, py, pz, f) {
      var X = px * f, Y = py * f, Z = pz * f, i = Math.floor(X), j = Math.floor(Y), k = Math.floor(Z), u = X - i, v = Y - j, w = Z - k; u = u * u * (3 - 2 * u); v = v * v * (3 - 2 * v); w = w * w * (3 - 2 * w);
      function h(a, b, c) { return hash(a % f, b % f, (c % f) * 7 + f * 100); }
      return lerp(lerp(lerp(h(i, j, k), h(i + 1, j, k), u), lerp(h(i, j + 1, k), h(i + 1, j + 1, k), u), v), lerp(lerp(h(i, j, k + 1), h(i + 1, j, k + 1), u), lerp(h(i, j + 1, k + 1), h(i + 1, j + 1, k + 1), u), v), w);
    }
    for (z = 0; z < N; z++) for (y = 0; y < N; y++) for (x = 0; x < N; x++) {
      var px = x / N, py = y / N, pz = z / N, w4 = worley(px, py, pz, 4), w8 = worley(px, py, pz, 8), w16 = worley(px, py, pz, 16), pn = val(px, py, pz, 4) * 0.5 + val(px, py, pz, 8) * 0.3 + val(px, py, pz, 16) * 0.2;
      var o = ((z * N + y) * N + x) * 2; d[o] = clamp((pn * 0.5 + (w4 * 0.625 + w8 * 0.25 + w16 * 0.125) * 0.62) * 255, 0, 255); d[o + 1] = clamp((w8 * 0.5 + w16 * 0.5) * 255, 0, 255);
    }
    var t = new THREE.Data3DTexture(d, N, N, N); t.format = THREE.RGFormat; t.type = THREE.UnsignedByteType; t.minFilter = t.magFilter = THREE.LinearFilter; t.wrapS = t.wrapT = t.wrapR = THREE.RepeatWrapping; t.unpackAlignment = 1; t.needsUpdate = true; return t;
  })();
  CLOUD.a = rt0(CLOUD.res); CLOUD.b = rt0(CLOUD.res); CLOUD.c = rt0(CLOUD.res);
  function rt0(n) { return new THREE.WebGLRenderTarget(n, n, { type: THREE.HalfFloatType, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, depthBuffer: false }); }
  var cloudU = { tNo: { value: cloudNoise }, uLC: { value: new THREE.Color() }, uLD: { value: new THREE.Vector3(0, 1, 0) }, uZen: { value: new THREE.Color() }, uMid: { value: new THREE.Color() }, uHor: { value: new THREE.Color() }, uCloud: { value: 0 }, uDark: { value: 0 }, uT: { value: 0 }, uSt: { value: 36 } };
  var cloudPass = new THREE.ShaderMaterial({
    uniforms: cloudU, depthTest: false, depthWrite: false, vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
    fragmentShader: [
      'uniform mediump sampler3D tNo; uniform vec3 uLC; uniform vec3 uLD; uniform vec3 uZen; uniform vec3 uMid; uniform vec3 uHor; uniform float uCloud; uniform float uDark; uniform float uT; uniform float uSt; varying vec2 vUv;',
      IGN,
      'const float H0 = 1500.0, H1 = 3000.0;',
      'float dens(vec3 p, bool fine){',
      '  float h = (p.y - H0) / (H1 - H0); if (h < 0.0 || h > 1.0) return 0.0; vec3 w = vec3(uT * 9.0, 0.0, uT * 3.0);',
      '  float low = textureLod(tNo, vec3((p.xz + w.xz) * 0.000062, 0.31), 0.0).r, b = textureLod(tNo, (p + w) * vec3(0.00021, 0.00034, 0.00021), 0.0).r;',
      /* flat underneath, piled up on top; heavier weather fills the whole layer */
      '  float top = mix(0.35 + 1.3 * clamp((low - 0.4) * 2.4, 0.0, 1.0), 1.0, uDark), g = smoothstep(0.0, 0.09, h) * smoothstep(top, top * 0.35, h);',
      '  float th = mix(0.735, 0.30, pow(uCloud, 0.8)) - (low - 0.5) * 0.75 * (1.0 - 0.6 * uDark), d = clamp((b * (0.55 + 0.45 * g) + 0.10 * g - th) * 5.0, 0.0, 1.0) * g; if (!fine || d <= 0.0) return d;',
      '  float e = textureLod(tNo, (p + w * 1.3) * 0.00155, 0.0).g; return clamp(d - (1.0 - d) * (1.0 - e) * 0.62, 0.0, 1.0); }',
      'void main(){',
      '  vec2 q = (vUv - 0.5) * 2.04; float r2 = dot(q, q); if (r2 > 1.06) { gl_FragColor = vec4(0.0, 0.0, 0.0, 1.0); return; } vec3 d = vec3(2.0 * q.x, 1.0 - r2, 2.0 * q.y) / (1.0 + r2); if (d.y < 0.012) { gl_FragColor = vec4(0.0, 0.0, 0.0, 1.0); return; }',
      /* the layer curves away with the earth */
      '  float R = 900000.0, b = R * d.y, t0 = -b + sqrt(b * b + 2.0 * R * H0 + H0 * H0), t1 = -b + sqrt(b * b + 2.0 * R * H1 + H1 * H1); float L = min(t1 - t0, 9000.0), dt = L / uSt, t = t0 + dt * ign(gl_FragCoord.xy), T = 1.0, mu = dot(d, uLD); vec3 acc = vec3(0.0); float tw = 0.0, ts = 0.0;',
      '  float hg = 0.62 * (1.0 - 0.45) / pow(1.0 + 0.2025 - 0.9 * mu * 0.9, 1.5) * 0.9 + 0.5, silver = 1.3 * pow(max(mu, 0.0), 24.0);',
      '  for (int i = 0; i < 64; i++) { if (float(i) >= uSt || T < 0.02) break; vec3 p = d * t; p.y = p.y + dot(p.xz, p.xz) / (2.0 * R); float k = dens(p, true);',
      '    if (k > 0.001) { float s = 0.0, st = 70.0; vec3 lp = p; for (int j = 0; j < 5; j++) { lp += uLD * st; s += dens(lp, j < 2) * st; st *= 1.55; }',
      '      float tau = s * 0.016, h = clamp((p.y - H0) / (H1 - H0), 0.0, 1.0), direct = exp(-tau) * 0.72 + exp(-tau * 0.28) * 0.30, powder = 1.0 - 0.55 * exp(-k * 7.0);',
      '      vec3 amb = mix(uHor * 0.34 + uMid * 0.20, uMid * 0.34 + uZen * 0.55, h) * (0.55 + 0.45 * h) * (1.0 - 0.45 * uDark);',
      '      vec3 c = uLC * direct * powder * (hg + silver * exp(-tau * 1.5)) * 1.35 * (1.0 - 0.55 * uDark) + amb; float a = exp(-k * 0.021 * dt); acc += T * (1.0 - a) * c; tw += T * (1.0 - a); ts += T * (1.0 - a) * t; T *= a; }',
      '    t += dt; }',
      /* far clouds sink into the haze over the hills */
      '  float far = tw > 0.0 ? ts / tw : 0.0, hz = 1.0 - exp(-far / 26000.0); hz = max(hz, smoothstep(0.10, 0.012, d.y)); vec3 hc = mix(uHor, uMid, smoothstep(0.0, 0.2, d.y)); acc = mix(acc, hc * (1.0 - T), hz);',
      '  gl_FragColor = vec4(acc, T); }'
    ].join('\n')
  });
  var cloudScene = new THREE.Scene(), cloudQuad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), cloudPass), cloudCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1); cloudQuad.frustumCulled = false; cloudScene.add(cloudQuad);
  function paintClouds(part) {
    var c = CLOUD.c, s = CLOUD.res / 4, ac = renderer.autoClear; renderer.autoClear = false;
    if (part < 0) { c.scissorTest = false; } else { c.scissorTest = true; c.scissor.set((part & 3) * s, (part >> 2) * s, s, s); }
    renderer.setRenderTarget(c); renderer.render(cloudScene, cloudCam); renderer.autoClear = ac;
  }
  /* called once a picture, before the sky is drawn */
  function stepClouds() {
    cloudU.uZen.value.copy(zen); cloudU.uMid.value.copy(mid); cloudU.uHor.value.copy(hor); cloudU.uCloud.value = W.cloud; cloudU.uDark.value = W.dark; cloudU.uT.value = (simTime % 40000) * (0.4 + W.wind); cloudU.uSt.value = GFX.q.cloud;
    if (sdir.y > -0.14) { cloudU.uLC.value.copy(sunc); cloudU.uLD.value.set(sdir.x, Math.max(sdir.y, 0.02), sdir.z).normalize(); } else { cloudU.uLC.value.setRGB(0.10, 0.12, 0.20); cloudU.uLD.value.copy(mdir); if (mdir.y < 0.1) cloudU.uLD.value.y = 0.1; cloudU.uLD.value.normalize(); }
    var q;
    if (CLOUD.cold) { for (q = 0; q < 2; q++) { paintClouds(-1); turnClouds(); } CLOUD.cold = 0; CLOUD.n = 0; renewEnv(); }
    else { paintClouds(CLOUD.n); CLOUD.n++; if (CLOUD.n === 16) { CLOUD.n = 0; turnClouds(); } }
    skyU.tCA.value = CLOUD.a.texture; skyU.tCB.value = CLOUD.b.texture; skyU.uCMix.value = CLOUD.n / 16; renderer.setRenderTarget(null);
  }
  function turnClouds() { var t = CLOUD.a; CLOUD.a = CLOUD.b; CLOUD.b = CLOUD.c; CLOUD.c = t; }
