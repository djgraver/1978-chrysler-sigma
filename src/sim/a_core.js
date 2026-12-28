(function () {
  'use strict';
  var THREE = window.THREE;
  function $(id) { return document.getElementById(id); }
  var stage = $('stage'), canvas = $('gl'), loadEl = $('loading'), loadMsg = $('loadmsg');
  if (!THREE) { loadMsg.textContent = 'The 3D engine could not load.'; return; }
  function C(hex) { return new THREE.Color(hex).convertSRGBToLinear(); }
  function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
  function sstep(a, b, x) { var t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); }
  function lerp(a, b, t) { return a + (b - a) * t; }
  function hash(a, b, c) {
    var h = Math.imul(a | 0, 374761393) + Math.imul(b | 0, 668265263) + Math.imul(c | 0, 2147483647);
    h = Math.imul(h ^ (h >>> 13), 1274126177); h ^= h >>> 16;
    return (h >>> 0) / 4294967296;
  }

  /* ==========================================================
     RENDERER AND FILM PASS TARGETS
     ========================================================== */
  var renderer = new THREE.WebGLRenderer({ canvas: canvas, antialias: false, powerPreference: 'high-performance' });
  var DPR = Math.min(window.devicePixelRatio || 1, 1.5);
  renderer.setPixelRatio(DPR);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  var GL2 = renderer.capabilities.isWebGL2;
  var rtMain, rtGlow, rtGlowB, rtHalo, rtHaloB, rtAO, rtAOB, rtRay, DEPTH_OK = false;
  function makeTargets(w, h) {
    if (rtMain) [rtMain, rtGlow, rtGlowB, rtHalo, rtHaloB, rtAO, rtAOB, rtRay].forEach(function (r) { if (r) r.dispose(); });
    var pw = Math.max(2, Math.round(w * DPR)), ph = Math.max(2, Math.round(h * DPR));
    if (GL2 && THREE.WebGLMultisampleRenderTarget) {
      rtMain = new THREE.WebGLMultisampleRenderTarget(pw, ph, { type: THREE.HalfFloatType, format: THREE.RGBAFormat });
      rtMain.samples = 4;
      /* the depth of the scene, resolved with the picture, for the soft shading in corners */
      rtMain.depthTexture = new THREE.DepthTexture(pw, ph, THREE.UnsignedIntType); DEPTH_OK = true;
    } else {
      rtMain = new THREE.WebGLRenderTarget(pw, ph, { type: THREE.UnsignedByteType });
      rtMain.texture.encoding = THREE.sRGBEncoding;
    }
    function small(d, type) { return new THREE.WebGLRenderTarget(Math.max(2, Math.round(pw / d)), Math.max(2, Math.round(ph / d)), { type: type, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, depthBuffer: false }); }
    var hf = GL2 ? THREE.HalfFloatType : THREE.UnsignedByteType;
    rtGlow = small(4, hf); rtGlowB = small(4, hf); rtRay = small(4, hf); rtHalo = small(16, hf); rtHaloB = small(16, hf);
    if (DEPTH_OK) { rtAO = small(2, THREE.UnsignedByteType); rtAOB = small(2, THREE.UnsignedByteType); }
  }
  var LINEAR_RT = GL2 && !!THREE.WebGLMultisampleRenderTarget;
  var scene = new THREE.Scene();
  scene.fog = new THREE.Fog(0xbfd0de, 900, 17000);
  var camera = new THREE.PerspectiveCamera(55, 1, 0.3, 46000);

  /* A picture drawn by the page, as a texture. When the graphics card is reset (the computer sleeps, a driver restarts), the
     browser hands back empty canvases and everything painted this way would turn black. So the canvas is asked for in ordinary
     memory (willReadFrequently), and the drawing is kept so that it can be done again: PICTURES are redrawn after a reset. */
  var PICTURES = [];
  function picture(w, h, draw, aniso) {
    var c = document.createElement('canvas'), g = c.getContext('2d', { willReadFrequently: true }), t = new THREE.CanvasTexture(c);
    t.encoding = THREE.sRGBEncoding; t.anisotropy = aniso || 1;
    t.redraw = function () { c.width = w; c.height = h; draw(g, w, h); t.needsUpdate = true; };
    c.addEventListener('contextrestored', t.redraw);
    t.redraw(); PICTURES.push(t); return t;
  }

  /* shared lighting uniforms: street lamps and the Sigma's headlights reach these materials */
  var NL = 24;
  var LIT = {
    uLamps: { value: [] }, uHeadPos: { value: new THREE.Vector3() }, uHeadDir: { value: new THREE.Vector3(1, 0, 0) },
    uHeadOn: { value: 0 }, uNight: { value: 0 }, uWet: { value: 0 }, uSnowline: { value: 1130 }, uTime: { value: 0 }, uSnowAll: { value: 0 }
  };
  for (var li = 0; li < NL; li++) LIT.uLamps.value.push(new THREE.Vector4(0, -1000, 0, 0));
  var LIGHT_GLSL = [
    'uniform vec4 uLamps[' + NL + ']; uniform vec3 uHeadPos; uniform vec3 uHeadDir; uniform float uHeadOn; uniform float uNight; uniform float uWet;',
    'vec3 nightLight(vec3 p, vec3 n){',
    '  vec3 acc = vec3(0.0);',
    '  for (int i = 0; i < ' + NL + '; i++) {',
    '    vec4 L = uLamps[i];',
    '    vec3 v = L.xyz - p; float d2 = dot(v, v);',
    '    float ndl = max(dot(n, v * inversesqrt(d2 + 0.01)), 0.0);',
    '    acc += vec3(1.0, 0.60, 0.26) * L.w * ndl * 62.0 / (d2 + 9.0) * (1.0 - smoothstep(500.0, 2000.0, d2));',
    '  }',
    '  vec3 hv = p - uHeadPos; float hd = length(hv) + 0.01; vec3 hdir = hv / hd;',
    '  float cone = smoothstep(0.82, 0.965, dot(hdir, uHeadDir));',
    '  acc += vec3(1.0, 0.92, 0.75) * uHeadOn * cone * max(dot(n, -hdir), 0.0) * 260.0 / (hd * hd + 8.0);',
    '  return acc * uNight * (1.0 + 0.8 * uWet);',
    '}',
    '/* glints of street lamps and headlights off a glossy (wet) surface */',
    'vec3 nightSpec(vec3 p, vec3 n, vec3 v, float rough){',
    '  if (uNight < 0.01) return vec3(0.0);',
    '  float sh = 2.0 / max(rough * rough, 0.002); vec3 acc = vec3(0.0);',
    '  for (int i = 0; i < ' + NL + '; i++) {',
    '    vec4 L = uLamps[i]; vec3 l = L.xyz - p; float d2 = dot(l, l); l *= inversesqrt(d2 + 0.01);',
    '    vec3 h = normalize(l + v); acc += vec3(1.0, 0.7, 0.4) * L.w * pow(max(dot(n, h), 0.0), sh) * (sh + 2.0) * 0.06 * 40.0 / (d2 + 30.0);',
    '  }',
    '  return acc * uNight;',
    '}'
  ].join('\n');
  /* shared helpers for procedural surface detail: value noise, a world-space bump that tilts the view-space normal,
     and the distance at which fine detail fades out so it never shimmers */
  var DETAIL_GLSL = [
    'float dh1(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }',
    'float dnoise(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(dh1(i), dh1(i + vec2(1, 0)), f.x), mix(dh1(i + vec2(0, 1)), dh1(i + vec2(1, 1)), f.x), f.y); }',
    'float dfbm(vec2 p){ return dnoise(p) * 0.5 + dnoise(p * 2.07 + 3.1) * 0.25 + dnoise(p * 4.13 + 7.7) * 0.125; }',
    '/* tilt a view-space normal by world-space slopes gx, gy along world tangents T and B */',
    'vec3 bumpN(vec3 nV, vec3 T, vec3 B, float gx, float gy){ vec3 tv = normalize((viewMatrix * vec4(T, 0.0)).xyz); vec3 bv = normalize((viewMatrix * vec4(B, 0.0)).xyz); return normalize(nV - tv * gx - bv * gy); }',
    'float detailFade(float near, float far){ return 1.0 - smoothstep(near, far, length(vWP - cameraPosition)); }'
  ].join('\n');
  /* adds world position/normal varyings and night lighting to a Lambert or Standard material, plus optional extra code */
  function litMaterial(mat, o) {
    o = o || {};
    mat.onBeforeCompile = function (sh) {
      for (var k in LIT) sh.uniforms[k] = LIT[k];
      if (o.uniforms) for (var k2 in o.uniforms) sh.uniforms[k2] = o.uniforms[k2];
      sh.vertexShader = 'varying vec3 vWP; varying vec3 vWN;\n' + (o.vhead || '') + sh.vertexShader.replace('#include <project_vertex>', [
        '#include <project_vertex>',
        'vec4 wp4 = vec4(transformed, 1.0); vec3 wn = objectNormal;',
        '#ifdef USE_INSTANCING',
        ' wp4 = instanceMatrix * wp4; wn = mat3(instanceMatrix) * wn;',
        '#endif',
        'vWP = (modelMatrix * wp4).xyz; vWN = normalize(mat3(modelMatrix) * wn);',
        o.vmain || ''
      ].join('\n'));
      var fs = 'varying vec3 vWP; varying vec3 vWN;\n' + LIGHT_GLSL + '\n' + DETAIL_GLSL + '\n' + (o.fhead || '') + sh.fragmentShader;
      if (o.color) fs = fs.replace('#include <color_fragment>', '#include <color_fragment>\n' + o.color);
      if (o.rough) fs = fs.replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\n' + o.rough);
      if (o.normal) fs = fs.replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\n' + o.normal);
      fs = fs.replace('#include <tonemapping_fragment>', (o.pre || '') + '\n gl_FragColor.rgb += diffuseColor.rgb * nightLight(vWP, normalize(vWN));\n' + (o.post || '') + '\n#include <tonemapping_fragment>');
      sh.fragmentShader = fs;
    };
    mat.customProgramCacheKey = function () { return 'lit-' + (o.key || ''); };
    return mat;
  }

  /* ==========================================================
     WORLD DATA
     x runs east, z runs south, y is up, in metres from the Hobart GPO.
     ========================================================== */
  var HALF = 30720, CELL = 40, DN = 1537, RADIUS = 30000;
  var DEM = null, GRC = null;                /* heights and ground colour at 40 m */
  var LN = 3073, LT = null, LW = null;       /* tree cover 0..15 and water at 20 m */
  function demH(x, z) {
    var fx = clamp((x + HALF) / CELL, 0, DN - 1.001), fz = clamp((z + HALF) / CELL, 0, DN - 1.001);
    var ix = fx | 0, iz = fz | 0, tx = fx - ix, tz = fz - iz, k = iz * DN + ix;
    return (DEM[k] * (1 - tx) + DEM[k + 1] * tx) * (1 - tz) + (DEM[k + DN] * (1 - tx) + DEM[k + DN + 1] * tx) * tz;
  }
  function landAt(arr, x, z) {
    var ix = clamp(Math.round((x + HALF) / 20), 0, LN - 1), iz = clamp(Math.round((z + HALF) / 20), 0, LN - 1);
    return arr[iz * LN + ix];
  }
  function treeCover(x, z) {
    var fx = clamp((x + HALF) / 20, 0, LN - 1.001), fz = clamp((z + HALF) / 20, 0, LN - 1.001);
    var ix = fx | 0, iz = fz | 0, tx = fx - ix, tz = fz - iz, k = iz * LN + ix;
    return ((LT[k] * (1 - tx) + LT[k + 1] * tx) * (1 - tz) + (LT[k + LN] * (1 - tx) + LT[k + LN + 1] * tx) * tz) / 15;
  }
  var S2L = new Float32Array(256);
  for (var si = 0; si < 256; si++) S2L[si] = Math.pow(si / 255, 2.2);
  function loadImage(url) {
    return new Promise(function (res, rej) {
      var im = new Image();
      im.onload = function () { res(im); };
      im.onerror = function () { rej(new Error('Could not load ' + url)); };
      im.src = url;
    });
  }
  function pixels(im) {
    var c = document.createElement('canvas'); c.width = im.naturalWidth; c.height = im.naturalHeight;
    var g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(im, 0, 0);
    return g.getImageData(0, 0, c.width, c.height).data;
  }
  function decodeLand(dem, land, ground) {
    var d = new Uint16Array(dem), n = DN * DN, i;
    DEM = new Float32Array(n);
    for (i = 0; i < n; i++) DEM[i] = d[i] / 4 - 500;
    var l = new Uint8Array(land), m = LN * LN;
    LT = new Uint8Array(m); LW = new Uint8Array(m);
    for (i = 0; i < m; i++) { LT[i] = l[i] & 15; LW[i] = l[i] >> 4; }
    /* shoreline from the satellite water mask: water cells drop below the sea, land stays above it */
    for (var j = 0; j < DN; j++) for (i = 0; i < DN; i++) {
      var k = j * DN + i, w = LW[(j * 2) * LN + i * 2];
      if (w) DEM[k] = Math.min(DEM[k], -3); else if (DEM[k] < 0.9) DEM[k] = 0.9;
    }
    var g = pixels(ground);
    GRC = new Uint8Array(n * 3);
    for (i = 0; i < n; i++) { GRC[i * 3] = g[i * 4]; GRC[i * 3 + 1] = g[i * 4 + 1]; GRC[i * 3 + 2] = g[i * 4 + 2]; }
  }
  /* the street and building data travel as the bytes of an image, three per pixel, length first */
  function imageBytes(im) {
    var d = pixels(im), n = d.length / 4, raw = new Uint8Array(n * 3);
    for (var i = 0, j = 0; i < n; i++) { raw[j++] = d[i * 4]; raw[j++] = d[i * 4 + 1]; raw[j++] = d[i * 4 + 2]; }
    var len = raw[0] | (raw[1] << 8) | (raw[2] << 16) | (raw[3] << 24);
    return raw.buffer.slice(4, 4 + len);
  }
  function unpack(buf) {
    var dv = new DataView(buf), hl = dv.getUint32(0, true);
    var hdr = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 4, hl))), base = 4 + hl;
    var T = { uint8: Uint8Array, uint16: Uint16Array, int16: Int16Array, uint32: Uint32Array, int32: Int32Array };
    hdr.get = function (n) { var s = hdr.sec[n]; return new T[s[2]](buf, base + s[0], s[1]); };
    return hdr;
  }

  /* ---------- road network ---------- */
  var NE, NV, EA, EB, EW, ECL, EF, ESP, ENM, NAMES, ESW, ELF, ELB, EWE, ETE;   /* per edge: ELF and ELB are lanes along and against it, EWE its width at each end, ETE how many metres it takes to get there */
  var ES, PX, PZ, PH, PL, PE, PNX, PNZ, PB;                /* per point */
  var VX, VZ, VH, VR, VAS, VAI, VTRIM;                     /* per junction */
  var GC = 64, GN = 960, CS, CI;
  var SPACING = 8, SWW = 2.2, KERB = 0.13;
  var SIGRAW, TREERAW;
  /* v13: roads.txt holds the finished network: smooth centrelines (cm) and their heights (half cm steps), which sides have a
     footpath, how far each end's kerb returns reach, and the slope of every junction. v14 adds lanes, the width at each end
     and the places of the junctions, because a road may now start beside its junction, in its own lanes. See tools/roads14.py. */
  var ETR, VGX, VGZ, VJR, VJO, VDK, PM, PT, PLG, NLEG = 0;                                  /* per edge end: start of the plain road, metres; per junction: slope, flat radius */
  function parseRoads(buf) {
    var hdr = unpack(buf);
    NE = hdr.E; NV = hdr.V; NAMES = hdr.names;
    EA = hdr.get('A'); EB = hdr.get('B');
    var X0 = hdr.get('X0'), Z0 = hdr.get('Z0'), DX = hdr.get('DX'), DZ = hdr.get('DZ'), NP = hdr.get('NP'), H0 = hdr.get('H0'), DH = hdr.get('DH'), TM = hdr.get('TM'), DL = hdr.get('DL'), GX = hdr.get('GX'), GZ = hdr.get('GZ');
    ENM = hdr.get('NM'); EW = new Float32Array(NE); ECL = hdr.get('C'); EF = hdr.get('F'); ESP = hdr.get('S'); ESW = hdr.get('SW'); ELF = hdr.get('LF'); ELB = hdr.get('LB');
    SIGRAW = hdr.get('SG'); TREERAW = hdr.get('TR');
    var W = hdr.get('W'), e, j, total = DX.length + NE, i;
    var WE = hdr.get('WE'), TE = hdr.get('TE'), CX = hdr.get('VX'), CZ = hdr.get('VZ'), CH = hdr.get('VH');
    ETR = new Float32Array(NE * 2); EWE = new Float32Array(NE * 2); ETE = new Float32Array(NE * 2); for (i = 0; i < NE * 2; i++) { ETR[i] = TM[i] / 4; EWE[i] = WE[i] / 10; ETE[i] = Math.max(0.1, TE[i] / 2); }
    PX = new Float32Array(total); PZ = new Float32Array(total); PH = new Float32Array(total); PL = new Float32Array(total);
    PNX = new Float32Array(total); PNZ = new Float32Array(total); PE = new Uint16Array(total); PB = new Uint8Array(total);
    ES = new Uint32Array(NE + 1);
    VX = new Float32Array(NV); VZ = new Float32Array(NV); VH = new Float32Array(NV); VR = new Float32Array(NV); VTRIM = new Float32Array(NV);
    VGX = new Float32Array(NV); VGZ = new Float32Array(NV); VJR = new Float32Array(NV);
    for (i = 0; i < NV; i++) { VGX[i] = GX[i] / 10000; VGZ[i] = GZ[i] / 10000; VX[i] = CX[i] / 100; VZ[i] = CZ[i] / 100; VH[i] = CH[i] / 200; }
    var p = 0, k = 0;
    for (e = 0; e < NE; e++) {
      EW[e] = W[e] / 10; ES[e] = p;
      var xc = X0[e], zc = Z0[e], hc = H0[e], len = 0, br = (EF[e] & 2) ? 1 + DL[e] : 0;      /* 0 on the ground, else which deck level */
      for (j = 0; j < NP[e]; j++) {
        if (j) { xc += DX[k]; zc += DZ[k]; hc += DH[k]; len += Math.hypot(DX[k], DZ[k]) / 100; k++; }
        PX[p] = xc / 100; PZ[p] = zc / 100; PH[p] = hc / 200; PL[p] = len; PE[p] = e; PB[p] = br; p++;
      }
      VR[EA[e]] = Math.max(VR[EA[e]], EW[e] / 2); VR[EB[e]] = Math.max(VR[EB[e]], EW[e] / 2);
    }
    ES[NE] = p;
    for (e = 0; e < NE; e++) {
      var a = ES[e], b = ES[e + 1] - 1;
      for (i = a; i <= b; i++) {
        var i0 = Math.max(a, i - 1), i1 = Math.min(b, i + 1), tx = PX[i1] - PX[i0], tz = PZ[i1] - PZ[i0], l = Math.hypot(tx, tz) || 1;
        PNX[i] = tz / l; PNZ[i] = -tx / l;
      }
    }
    /* a road that doubles back on itself counts as several, so that the height of one leg never leaks into the other */
    PLG = new Int32Array(total); NLEG = NE;
    for (e = 0; e < NE; e++) {
      a = ES[e]; b = ES[e + 1] - 1; var lg = e, th0 = Math.atan2(PZ[a + 1] - PZ[a], PX[a + 1] - PX[a]), thp = th0, sum = 0;
      for (i = a; i <= b; i++) {
        if (i < b) { var th = Math.atan2(PZ[i + 1] - PZ[i], PX[i + 1] - PX[i]), dt = th - thp; dt -= Math.round(dt / 6.28318531) * 6.28318531; sum += dt; thp = th; if (Math.abs(sum) > 1.5) { lg = NLEG++; sum = 0; } }
        PLG[i] = lg;
      }
    }
    var deg = new Uint32Array(NV + 1);
    for (e = 0; e < NE; e++) { deg[EA[e] + 1]++; deg[EB[e] + 1]++; }
    for (var v = 0; v < NV; v++) deg[v + 1] += deg[v];
    VAS = deg; VAI = new Uint32Array(NE * 2);
    var fill = new Uint32Array(NV);
    for (e = 0; e < NE; e++) { VAI[VAS[EA[e]] + fill[EA[e]]++] = e * 2; VAI[VAS[EB[e]] + fill[EB[e]]++] = e * 2 + 1; }
    VDK = new Uint8Array(NV);                                             /* 1: a bridge lands at this junction */
    for (v = 0; v < NV; v++) {
      var dg0 = VAS[v + 1] - VAS[v], ground = false;
      for (i = VAS[v]; i < VAS[v + 1]; i++) if (!(EF[VAI[i] >> 1] & 2)) ground = true; else VDK[v] = 1;
      VJR[v] = dg0 >= 2 && ground ? VR[v] + (dg0 > 2 ? 4.5 : 1.0) : 0;
    }
    /* the slope of the road at each point: with it a street's height is a smooth curve and not a chain of straight ramps */
    PM = new Float32Array(total);
    for (e = 0; e < NE; e++) {
      a = ES[e]; b = ES[e + 1] - 1;
      for (i = a; i <= b; i++) {
        var la = i > a ? Math.max(0.05, PL[i] - PL[i - 1]) : 0, lb = i < b ? Math.max(0.05, PL[i + 1] - PL[i]) : 0, sa = la ? (PH[i] - PH[i - 1]) / la : 0, sb = lb ? (PH[i + 1] - PH[i]) / lb : 0;
        PM[i] = !la ? sb : !lb ? sa : (sa * lb + sb * la) / (la + lb);
        v = i === a ? EA[e] : i === b ? EB[e] : -1;
        if (v >= 0 && VJR[v] > 0 && !PB[i]) { var j0 = i === a ? a : b - 1, ll = Math.max(0.05, PL[j0 + 1] - PL[j0]); PM[i] = (VGX[v] * (PX[j0 + 1] - PX[j0]) + VGZ[v] * (PZ[j0 + 1] - PZ[j0])) / ll; }
      }
    }
    /* how far out a junction's plane still counts: further where a street leaves it at another slope, so the change is always gentle */
    VJO = new Float32Array(NV);
    for (v = 0; v < NV; v++) {
      if (!(VJR[v] > 0)) continue;
      var off = 0;
      for (i = VAS[v]; i < VAS[v + 1]; i++) {
        var ge = VAI[i] >> 1, gb = VAI[i] & 1; if (EF[ge] & 2) continue;
        var ga = ES[ge], gz1 = ES[ge + 1] - 1, gl = PL[gz1];
        for (var pr = 1; pr <= 2; pr += 0.5) {
          var gs = Math.min(gl * 0.5, VJR[v] * pr), gi = ga; if (gb) gs = gl - gs;
          while (gi < gz1 - 1 && PL[gi + 1] < gs) gi++;
          var gt = (gs - PL[gi]) / ((PL[gi + 1] - PL[gi]) || 1), gx = PX[gi] + (PX[gi + 1] - PX[gi]) * gt - VX[v], gz = PZ[gi] + (PZ[gi + 1] - PZ[gi]) * gt - VZ[v];
          off = Math.max(off, Math.abs(VH[v] + VGX[v] * gx + VGZ[v] * gz - hAt(gi, gt)) / pr);
        }
      }
      VJO[v] = VJR[v] + clamp(Math.sqrt(480 * off), VJR[v] * 0.8, 18);
    }
    /* the lean of each street towards the slope of the junctions at its ends, eased in over the last stretch of the road */
    PT = new Float32Array(total);
    for (e = 0; e < NE; e++) {
      if (EF[e] & 2) continue;
      a = ES[e]; b = ES[e + 1] - 1; var va = EA[e], vb = EB[e], Lf = PL[b];
      for (i = a; i <= b; i++) {
        var fa = VJR[va] > 0 ? 1 - sstep(VJR[va], VJR[va] + 24, PL[i]) : 0, fb = VJR[vb] > 0 ? 1 - sstep(VJR[vb], VJR[vb] + 24, Lf - PL[i]) : 0, fs = Math.max(1, fa + fb);
        PT[i] = (fa * (VGX[va] * PNX[i] + VGZ[va] * PNZ[i]) + fb * (VGX[vb] * PNX[i] + VGZ[vb] * PNZ[i])) / fs;
      }
    }
    /* how far footpaths stop short of a junction */
    for (v = 0; v < NV; v++) {
      var dg = VAS[v + 1] - VAS[v];
      if (dg < 3) continue;
      var w1 = 0, w2 = 0;
      for (i = VAS[v]; i < VAS[v + 1]; i++) { var ww = EW[VAI[i] >> 1]; if (ww > w1) { w2 = w1; w1 = ww; } else if (ww > w2) w2 = ww; }
      VTRIM[v] = w1 / 2 + SWW + 2.5;
      VR[v] = Math.max(VR[v], w2 / 2 + 1.2);
    }
  }
  /* half the width of road e at s metres along it: a road that joins a wider or narrower one tapers over its last stretch */
  function hwAt(e, s) {
    var w = EW[e] / 2, L = PL[ES[e + 1] - 1], a = EWE[e * 2] / 2 - w, b = EWE[e * 2 + 1] / 2 - w, k, h = w;
    if (a > 0.05 || a < -0.05) { k = clamp(1 - s / Math.min(ETE[e * 2], L * 0.48), 0, 1); h += a * k * k * (3 - 2 * k); }
    if (b > 0.05 || b < -0.05) { k = clamp(1 - (L - s) / Math.min(ETE[e * 2 + 1], L * 0.48), 0, 1); h += b * k * k * (3 - 2 * k); }
    return Math.max(1.6, h);
  }
  /* the middle of a lane, metres left of the centreline as the road is drawn. dir 1 drives along the road, -1 against it;
     lane 0 is the kerb lane. */
  function lanePos(e, s, dir, lane) {
    var h = hwAt(e, s), one = EF[e] & 1, n = (dir > 0 ? ELF[e] : ELB[e]) || 1, sh = ECL[e] <= 1 ? 0.55 : 0.35, span = (one ? 2 * h : h) - sh - (one ? sh : 0), o = h - sh - (Math.min(lane, n - 1) + 0.5) * span / n;
    return dir > 0 ? o : -o;
  }
  /* road height at fraction t of span i */
  function hAt(i, t) {
    var l = PL[i + 1] - PL[i], a = PH[i], d = PH[i + 1] - a, m0 = PM[i] * l, m1 = PM[i + 1] * l;
    return a + t * (m0 + t * (3 * d - 2 * m0 - m1 + t * (m0 + m1 - 2 * d)));
  }
  function buildIndex() {
    var cnt = new Uint32Array(GN * GN + 1), e, i, pass;
    function cellOf(v) { return clamp(((v + HALF) / GC) | 0, 0, GN - 1); }
    for (pass = 0; pass < 2; pass++) {
      for (e = 0; e < NE; e++) {
        for (i = ES[e]; i < ES[e + 1] - 1; i++) {
          var x0 = cellOf(Math.min(PX[i], PX[i + 1]) - 6), x1 = cellOf(Math.max(PX[i], PX[i + 1]) + 6);
          var z0 = cellOf(Math.min(PZ[i], PZ[i + 1]) - 6), z1 = cellOf(Math.max(PZ[i], PZ[i + 1]) + 6);
          for (var cz = z0; cz <= z1; cz++) for (var cx = x0; cx <= x1; cx++) {
            var c = cz * GN + cx;
            if (pass === 0) cnt[c + 1]++; else CI[CS[c] + cnt[c]++] = i;
          }
        }
      }
      if (pass === 0) {
        for (i = 0; i < GN * GN; i++) cnt[i + 1] += cnt[i];
        CS = cnt; CI = new Uint32Array(CS[GN * GN]); cnt = new Uint32Array(GN * GN);
      }
    }
  }
  var Q = { d: 0, i: 0, t: 0, h: 0, e: 0 };
  function nearRoad(x, z, r, mode, skipE) {
    var best = r * r, found = false;
    var x0 = Math.max(0, ((x - r + HALF) / GC) | 0), x1 = Math.min(GN - 1, ((x + r + HALF) / GC) | 0);
    var z0 = Math.max(0, ((z - r + HALF) / GC) | 0), z1 = Math.min(GN - 1, ((z + r + HALF) / GC) | 0);
    for (var cz = z0; cz <= z1; cz++) for (var cx = x0; cx <= x1; cx++) {
      var c = cz * GN + cx;
      for (var k = CS[c], ke = CS[c + 1]; k < ke; k++) {
        var i = CI[k];
        if (mode === 1 && (PB[i] || PB[i + 1])) continue;
        if (skipE !== undefined && PE[i] === skipE) continue;
        var ax = PX[i], az = PZ[i], dx = PX[i + 1] - ax, dz = PZ[i + 1] - az;
        var t = ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1);
        t = t < 0 ? 0 : t > 1 ? 1 : t;
        var ex = ax + dx * t - x, ez = az + dz * t - z, d2 = ex * ex + ez * ez;
        if (d2 < best) { best = d2; Q.i = i; Q.t = t; found = true; }
      }
    }
    if (found) { Q.d = Math.sqrt(best); Q.e = PE[Q.i]; Q.h = hAt(Q.i, Q.t); }
    return found;
  }
  /* flat forecourts (fuel stations): ground inside a pad is levelled to it, blending out over 8 m */
  var PADS = new Map();
  function addPad(p) {
    for (var dz = -1; dz <= 1; dz++) for (var dx = -1; dx <= 1; dx++) {
      var k = clamp((((p.z + HALF) / 256) | 0) + dz, 0, 239) * 240 + clamp((((p.x + HALF) / 256) | 0) + dx, 0, 239);
      if (!PADS.has(k)) PADS.set(k, []);
      if (PADS.get(k).indexOf(p) < 0) PADS.get(k).push(p);
    }
  }
  function padAdjust(x, z, h) {
    var list = PADS.get(clamp(((z + HALF) / 256) | 0, 0, 239) * 240 + clamp(((x + HALF) / 256) | 0, 0, 239));
    if (!list) return h;
    for (var i = 0; i < list.length; i++) {
      var p = list[i], rx = x - p.x, rz = z - p.z, u = Math.abs(rx * p.tx + rz * p.tz) - p.hl, v = Math.abs(-rx * p.tz + rz * p.tx) - p.hd;
      var d = Math.max(u, v, 0);
      if (d < 8) h = lerp(p.y - 0.06, h, sstep(0, 8, d));
    }
    return h;
  }
  function inPad(x, z, m) {
    var list = PADS.get(clamp(((z + HALF) / 256) | 0, 0, 239) * 240 + clamp(((x + HALF) / 256) | 0, 0, 239));
    if (!list) return false;
    for (var i = 0; i < list.length; i++) {
      var p = list[i], rx = x - p.x, rz = z - p.z;
      if (Math.abs(rx * p.tx + rz * p.tz) < p.hl + m && Math.abs(-rx * p.tz + rz * p.tx) < p.hd + m) return true;
    }
    return false;
  }
  /* how built-up each 256 m square is */
  var URB = null;
  function buildUrban() {
    var raw = new Float32Array(240 * 240), i, j;
    for (i = 0; i + 1 < PX.length; i++) if (PE[i + 1] === PE[i] && ECL[PE[i]] >= 6) raw[clamp(((PZ[i] + HALF) / 256) | 0, 0, 239) * 240 + clamp(((PX[i] + HALF) / 256) | 0, 0, 239)] += (PL[i + 1] - PL[i]) / 10;
    URB = new Float32Array(240 * 240);
    for (j = 1; j < 239; j++) for (i = 1; i < 239; i++) {
      var s = 0;
      for (var b = -1; b <= 1; b++) for (var a = -1; a <= 1; a++) s += raw[(j + b) * 240 + i + a];
      URB[j * 240 + i] = s;
    }
  }
  function urbanAt(x, z) { return URB[clamp(((z + HALF) / 256) | 0, 0, 239) * 240 + clamp(((x + HALF) / 256) | 0, 0, 239)]; }
