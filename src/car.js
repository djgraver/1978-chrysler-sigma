(function () {
  var THREE = window.THREE;
  var stage = document.getElementById('stage');
  var canvas = document.getElementById('gl');
  if (!THREE || !THREE.OrbitControls) {
    stage.insertAdjacentHTML('beforeend', '<p style="position:absolute;inset:0;display:grid;place-items:center;margin:0;color:var(--muted)">The 3D viewer could not load.</p>');
    return;
  }

  var renderer = new THREE.WebGLRenderer({ canvas: canvas, antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.outputEncoding = THREE.sRGBEncoding;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.setClearColor(0x000000, 0);

  var scene = new THREE.Scene();
  var camera = new THREE.PerspectiveCamera(30, 1, 0.1, 80);
  function C(hex) { return new THREE.Color(hex).convertSRGBToLinear(); }

  /* ---------- environment and lights ---------- */
  (function () {
    var c = document.createElement('canvas');
    c.width = 1024; c.height = 512;
    var g = c.getContext('2d');
    var grad = g.createLinearGradient(0, 0, 0, 512);
    grad.addColorStop(0, '#8fa9c4');
    grad.addColorStop(0.46, '#e6edf3');
    grad.addColorStop(0.5, '#6b6f72');
    grad.addColorStop(1, '#2a2c2e');
    g.fillStyle = grad; g.fillRect(0, 0, 1024, 512);
    g.fillStyle = '#ffffff';
    [[90, 70, 200, 60], [400, 40, 240, 50], [740, 80, 220, 60], [560, 180, 120, 30], [940, 160, 80, 40], [250, 180, 90, 30]]
      .forEach(function (r) { g.fillRect(r[0], r[1], r[2], r[3]); });
    var tex = new THREE.CanvasTexture(c);
    tex.mapping = THREE.EquirectangularReflectionMapping;
    tex.encoding = THREE.sRGBEncoding;
    var pm = new THREE.PMREMGenerator(renderer);
    scene.environment = pm.fromEquirectangular(tex).texture;
    tex.dispose(); pm.dispose();
  })();
  scene.add(new THREE.HemisphereLight(0xffffff, 0x6a6660, 0.75));
  var key = new THREE.DirectionalLight(0xffffff, 0.95);
  key.position.set(3.5, 8, 5);
  key.castShadow = true;
  key.shadow.mapSize.set(2048, 2048);
  key.shadow.camera.left = -4; key.shadow.camera.right = 4;
  key.shadow.camera.top = 4; key.shadow.camera.bottom = -4;
  key.shadow.camera.near = 1; key.shadow.camera.far = 22;
  key.shadow.bias = -0.0006;
  scene.add(key);
  var rim = new THREE.DirectionalLight(0xdfe8ff, 0.6);
  rim.position.set(-5, 4, -4);
  scene.add(rim);

  /* ---------- small maths helpers ---------- */
  function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }
  function sstep(a, b, x) { var t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); }
  function smin(a, b, k) { var h = Math.max(k - Math.abs(a - b), 0) / k; return Math.min(a, b) - h * h * k * 0.25; }
  /* Monotone cubic through [x, y] points, clamped at both ends. */
  function curve(pts) {
    var n = pts.length, h = [], d = [], m = [], i;
    for (i = 0; i < n - 1; i++) { h.push(pts[i + 1][0] - pts[i][0]); d.push((pts[i + 1][1] - pts[i][1]) / h[i]); }
    m.push(d[0]);
    for (i = 1; i < n - 1; i++) {
      if (d[i - 1] * d[i] <= 0) m.push(0);
      else { var w1 = 2 * h[i] + h[i - 1], w2 = h[i] + 2 * h[i - 1]; m.push((w1 + w2) / (w1 / d[i - 1] + w2 / d[i])); }
    }
    m.push(d[n - 2]);
    return function (x) {
      if (x <= pts[0][0]) return pts[0][1];
      if (x >= pts[n - 1][0]) return pts[n - 1][1];
      var k = 0;
      while (x > pts[k + 1][0]) k++;
      var t = (x - pts[k][0]) / h[k], t2 = t * t, t3 = t2 * t;
      return (2 * t3 - 3 * t2 + 1) * pts[k][1] + (t3 - 2 * t2 + t) * h[k] * m[k] +
             (-2 * t3 + 3 * t2) * pts[k + 1][1] + (t3 - t2) * h[k] * m[k + 1];
    };
  }

  /* ==========================================================
     BODY DEFINITION
     x runs forward, y up, z to the driver's (right) side. Metres.
     Every number below was read off the owner's side-on photo after
     solving for the camera position, then checked against the
     front, rear and three-quarter photos.
     ========================================================== */
  var AX_F = 1.425, AX_R = -1.090;          /* axle lines: 2,515 mm wheelbase */
  var TRACK_F = 1.350, TRACK_R = 1.340;
  var TYRE_R = 0.305, TYRE_W = 0.215;
  var X_NOSE = 2.085, X_TAIL = -2.042;      /* body ends; bumpers reach +/-2.150 */

  /*BODYDATA*/
  /* shoulder line: fender top edge, belt under the glass, rear hip */
  var yS = curve([[-2.042, 0.925], [-1.94, 0.945], [-1.74, 0.977], [-1.52, 1.018], [-1.42, 1.040], [-0.97, 1.003],
                  [-0.63, 0.982], [-0.14, 0.949], [0.32, 0.949], [0.70, 0.951], [0.95, 0.937], [1.29, 0.900],
                  [1.64, 0.859], [1.94, 0.800], [2.085, 0.772]]);
  var zS = curve([[-2.042, 0.700], [-1.90, 0.722], [-1.42, 0.765], [-0.90, 0.785], [0.70, 0.785], [1.00, 0.775], [1.60, 0.760], [2.085, 0.740]]);
  /* widest line, where the rubbing strip sits */
  var zM = curve([[-2.042, 0.785], [-1.70, 0.812], [-1.20, 0.828], [-0.60, 0.830], [0.60, 0.830], [1.20, 0.825], [1.70, 0.810], [2.085, 0.790]]);
  var yM = curve([[-2.042, 0.700], [-1.37, 0.693], [-0.63, 0.685], [-0.12, 0.678], [0.42, 0.670], [0.84, 0.663], [1.18, 0.659], [1.61, 0.655], [1.87, 0.637], [2.085, 0.625]]);
  var PIN = [[-1.99, 0.837], [-0.63, 0.835], [-0.12, 0.827], [0.42, 0.816], [0.84, 0.809], [1.27, 0.797], [1.60, 0.779], [1.90, 0.760]];
  var yP = curve(PIN);
  /* lower edge of the body side */
  var yB = curve([[-2.042, 0.520], [-1.93, 0.507], [-1.84, 0.442], [-1.63, 0.401], [-1.41, 0.366], [-0.67, 0.295], [0.96, 0.292],
                  [1.69, 0.355], [1.83, 0.355], [1.94, 0.475], [2.085, 0.500]]);
  var crown = curve([[-2.042, 0.020], [-1.6, 0.014], [-1.0, 0.0], [0.8, 0.0], [1.1, 0.020], [2.085, 0.014]]);
  var roofC = curve([[-1.00, 1.360], [-0.90, 1.372], [-0.70, 1.382], [-0.47, 1.387], [-0.235, 1.389], [0.0, 1.385], [0.24, 1.372], [0.40, 1.356]]);
  var TUM = 2.0;                             /* side glass leans in 1 in 2 */
  var WS = { x0: 0.882, y0: 0.954, slope: 0.775, bow: 0.10 };
  var RG = { x0: -1.508, y0: 1.045, slope: 0.50, bow: 0.05 };
  var ROOF_DROP = 0.042;
  /*ENDBODYDATA*/

  function zG(x) { return zS(x) - 0.02; }
  function deck(x, z) { var t = Math.min(1, Math.abs(z) / zS(x)); return yS(x) + crown(x) * (1 - Math.pow(t, 2.4)); }
  function sidePl(x, z) { return yS(x) + (zG(x) - Math.abs(z)) * TUM; }
  function roofY(x, z) { return roofC(x) - ROOF_DROP * Math.pow(Math.abs(z) / 0.6, 2.3); }
  function wsY(x, z) { return WS.y0 + (WS.x0 - WS.bow * Math.pow(z / 0.7, 2) - x) * WS.slope; }
  function rgY(x, z) { return RG.y0 + (x - (RG.x0 + RG.bow * Math.pow(z / 0.62, 2))) * RG.slope; }
  function capTop(x, z) { return smin(smin(roofY(x, z), wsY(x, z), 0.055), rgY(x, z), 0.055); }
  function topY(x, z) { return Math.max(deck(x, z), Math.min(capTop(x, z), sidePl(x, z))); }
  /* half-width of the cabin top at station x: where the glass or roof meets the side plane, or the deck */
  function zRail(x) {
    var zg = zG(x);
    function m(z) { var c = capTop(x, z); return Math.min(c - deck(x, z) - 0.0005, sidePl(x, z) - c); }
    if (m(0) <= 0) return 0;
    if (m(zg) > 0) return zg;
    var lo = 0, hi = zg;
    for (var i = 0; i < 28; i++) { var mid = (lo + hi) / 2; if (m(mid) > 0) lo = mid; else hi = mid; }
    return (lo + hi) / 2;
  }
  /* body side below the shoulder: z as a function of height */
  function sideProfile(x) {
    var b = yB(x), s = yS(x), mY = yM(x), zm = zM(x), zs = zS(x), d = zm - zs;
    var p = Math.min(yP(x), s - 0.07);
    if (mY > p - 0.03) mY = p - 0.03;
    return curve([[b, zm - 0.050], [b + 0.07, zm - 0.016], [mY, zm], [p, zm - 0.12 * d], [s - 0.045, zm - 0.35 * d], [s - 0.012, zs + 0.22 * d], [s, zs]]);
  }
  function sideZ(x, y) { return sideProfile(x)(y); }
  /* rake and plan bow of the nose and tail, applied to everything built in body coordinates */
  function warpX(x, y, z) {
    var wf = sstep(1.78, X_NOSE, x), wr = sstep(-1.78, X_TAIL, x), o = 0;
    if (wf > 0) {
      var rk = y > 0.5 ? 0.23 * Math.max(0, 0.775 - y) : 0.063 + (0.5 - y) * 0.75;
      o -= wf * (0.055 * Math.pow(z / 0.78, 2) + rk);
    }
    if (wr > 0) {
      var rr = y > 0.52 ? -0.20 * Math.max(0, 0.90 - y) : -0.076 + (0.52 - y) * 1.4;
      o += wr * (0.035 * Math.pow(z / 0.75, 2) + rr);
    }
    return x + o;
  }
  function P(x, y, z) { return new THREE.Vector3(warpX(x, y, z), y, z); }
  function sidePoint(x, y, sgn, off) {
    var z = sideZ(x, y) + (off || 0);
    return new THREE.Vector3(warpX(x, y, z), y, sgn * z);
  }

  /* ---------- GLSL generators for outlines traced in body coordinates ---------- */
  function f4(n) { var s = (Math.round(n * 1e4) / 1e4).toFixed(4); return s; }
  function glslSd(name, pts) {
    var s = 'float ' + name + '(vec2 p){ float d=1e9; float sg=1.0; vec2 e; vec2 w; vec2 b; bool c1; bool c2; bool c3;\n';
    for (var i = 0; i < pts.length; i++) {
      var a = pts[i], q = pts[(i + pts.length - 1) % pts.length];
      s += ' e=vec2(' + f4(q[0] - a[0]) + ',' + f4(q[1] - a[1]) + '); w=p-vec2(' + f4(a[0]) + ',' + f4(a[1]) + ');' +
           ' b=w-e*clamp(dot(w,e)/dot(e,e),0.0,1.0); d=min(d,dot(b,b));' +
           ' c1=p.y>=' + f4(a[1]) + '; c2=p.y<' + f4(q[1]) + '; c3=e.x*w.y>e.y*w.x; if((c1&&c2&&c3)||(!c1&&!c2&&!c3)) sg=-sg;\n';
    }
    return s + ' return sg*sqrt(d);}\n';
  }
  function glslLines(name, lines) {
    var s = 'float ' + name + '(vec2 p){ float d=1e9; vec2 e; vec2 w; vec2 b;\n';
    lines.forEach(function (pts) {
      for (var i = 0; i < pts.length - 1; i++) {
        var a = pts[i], q = pts[i + 1];
        s += ' e=vec2(' + f4(q[0] - a[0]) + ',' + f4(q[1] - a[1]) + '); w=p-vec2(' + f4(a[0]) + ',' + f4(a[1]) + ');' +
             ' b=w-e*clamp(dot(w,e)/dot(e,e),0.0,1.0); d=min(d,dot(b,b));\n';
      }
    });
    return s + ' return sqrt(d);}\n';
  }
  function glslPL(name, pts) {
    var s = 'float ' + name + '(float x){ float y=' + f4(pts[0][1]) + ';\n';
    for (var i = 0; i < pts.length - 1; i++) {
      s += ' y+=' + f4(pts[i + 1][1] - pts[i][1]) + '*clamp((x-(' + f4(pts[i][0]) + '))/' + f4(pts[i + 1][0] - pts[i][0]) + ',0.0,1.0);\n';
    }
    return s + ' return y;}\n';
  }
  /* Chaikin-style smoothing of a traced polyline */
  function smoothLine(pts, closed) {
    var out = [], n = pts.length;
    for (var i = 0; i < n - (closed ? 0 : 1); i++) {
      var a = pts[i], b = pts[(i + 1) % n];
      if (!closed && i === 0) out.push(a);
      out.push([a[0] * 0.75 + b[0] * 0.25, a[1] * 0.75 + b[1] * 0.25]);
      out.push([a[0] * 0.25 + b[0] * 0.75, a[1] * 0.25 + b[1] * 0.75]);
      if (!closed && i === n - 2) out.push(b);
    }
    return out;
  }
  /* round every corner of a closed outline with a fixed radius */
  function roundPoly(pts, r) {
    var out = [], n = pts.length;
    for (var i = 0; i < n; i++) {
      var p = pts[i], a = pts[(i + n - 1) % n], b = pts[(i + 1) % n];
      var la = Math.hypot(a[0] - p[0], a[1] - p[1]), lb = Math.hypot(b[0] - p[0], b[1] - p[1]), rr = Math.min(r, 0.45 * la, 0.45 * lb);
      var s0 = [p[0] + (a[0] - p[0]) * rr / la, p[1] + (a[1] - p[1]) * rr / la], s1 = [p[0] + (b[0] - p[0]) * rr / lb, p[1] + (b[1] - p[1]) * rr / lb];
      for (var k = 0; k <= 4; k++) {
        var t = k / 4, u = 1 - t;
        out.push([u * u * s0[0] + 2 * u * t * p[0] + t * t * s1[0], u * u * s0[1] + 2 * u * t * p[1] + t * t * s1[1]]);
      }
    }
    return out;
  }
  function patch(mat, o) {
    mat.onBeforeCompile = function (sh) {
      sh.vertexShader = 'varying vec3 vLoc;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n  vLoc = position;');
      var fs = 'varying vec3 vLoc;\n' + (o.head || '') + sh.fragmentShader;
      if (o.cut) fs = fs.replace('#include <clipping_planes_fragment>', '#include <clipping_planes_fragment>\n' + o.cut);
      if (o.color) fs = fs.replace('#include <color_fragment>', '#include <color_fragment>\n' + o.color);
      if (o.rough) fs = fs.replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n' + o.rough);
      if (o.metal) fs = fs.replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\n' + o.metal);
      if (o.back) fs = fs.replace('#include <dithering_fragment>', '#include <dithering_fragment>\n  if(!gl_FrontFacing) gl_FragColor=vec4(' + o.back + ',1.0);');
      sh.fragmentShader = fs;
    };
    mat.customProgramCacheKey = function () { return o.key; };
    return mat;
  }

  /* ---------- materials ---------- */
  var ORANGE = '#ee5f0c';
  function paintMat() {
    return new THREE.MeshPhysicalMaterial({ color: C(ORANGE), metalness: 0.0, roughness: 0.6, clearcoat: 0.0, envMapIntensity: 0.22, side: THREE.DoubleSide });
  }
  function chromeMat() { return new THREE.MeshStandardMaterial({ color: C('#e6eaee'), metalness: 1, roughness: 0.16, envMapIntensity: 1.25, side: THREE.DoubleSide }); }
  function glassMat() {
    return new THREE.MeshPhysicalMaterial({ color: C('#1a2428'), metalness: 0, roughness: 0.06, transparent: true, opacity: 0.30, depthWrite: false, envMapIntensity: 1.1, side: THREE.DoubleSide });
  }
  var chrome = chromeMat();
  var rubber = new THREE.MeshStandardMaterial({ color: C('#161718'), roughness: 0.85, metalness: 0 });
  var blackSatin = new THREE.MeshStandardMaterial({ color: C('#0d0e0f'), roughness: 0.55, metalness: 0.1 });
  var dark = new THREE.MeshStandardMaterial({ color: C('#070808'), roughness: 0.95, metalness: 0, side: THREE.DoubleSide });
  var tyreMat = new THREE.MeshStandardMaterial({ color: C('#17181a'), roughness: 0.9, metalness: 0 });
  var alloy = new THREE.MeshStandardMaterial({ color: C('#a9adb0'), metalness: 0.7, roughness: 0.45, envMapIntensity: 0.8 });
  var amber = new THREE.MeshStandardMaterial({ color: C('#e88a14'), roughness: 0.25, metalness: 0, emissive: C('#3a1c00'), envMapIntensity: 0.9 });
  var amberPale = new THREE.MeshStandardMaterial({ side: THREE.DoubleSide, color: C('#d9b247'), roughness: 0.25, metalness: 0, emissive: C('#2e2204'), envMapIntensity: 0.9 });
  var redLens = new THREE.MeshStandardMaterial({ color: C('#a3121a'), roughness: 0.22, metalness: 0, emissive: C('#2a0204'), envMapIntensity: 0.9 });
  var clearLens = new THREE.MeshStandardMaterial({ color: C('#aeb2b0'), roughness: 0.2, metalness: 0.1, envMapIntensity: 1.0 });
  var satinAl = new THREE.MeshStandardMaterial({ color: C('#b4b8ba'), metalness: 0.85, roughness: 0.42, envMapIntensity: 0.9 });
  var vinyl = new THREE.MeshStandardMaterial({ color: C('#a39c8f'), roughness: 0.8, metalness: 0 });
  var trimDark = new THREE.MeshStandardMaterial({ color: C('#1b1c1e'), roughness: 0.8, metalness: 0 });

  var car = new THREE.Group();
  scene.add(car);
  function add(geo, mat, o) {
    var m = new THREE.Mesh(geo, mat);
    m.castShadow = !(o && o.noShadow);
    m.receiveShadow = false;
    car.add(m);
    return m;
  }

  /* ==========================================================
     OUTLINES (body coordinates)
     ========================================================== */
  function archLine(pts, shift, ax) {
    var out = smoothLine(pts.map(function (p) { return [p[0] + shift, p[1]]; }), true), need = TYRE_R + 0.045;
    return out.map(function (p) {
      var dx = p[0] - ax, dy = p[1] - TYRE_R, d = Math.hypot(dx, dy);
      return d < need ? [ax + dx / d * need, TYRE_R + dy / d * need] : p;
    });
  }
  var ARCH_F = archLine([[0.969, 0.20], [0.969, 0.303], [1.04, 0.433], [1.11, 0.54], [1.181, 0.615], [1.274, 0.668], [1.389, 0.693],
                         [1.494, 0.689], [1.58, 0.657], [1.647, 0.583], [1.674, 0.476], [1.677, 0.368], [1.677, 0.20]], 0.040, AX_F);
  var ARCH_R = archLine([[-1.422, 0.20], [-1.422, 0.373], [-1.405, 0.455], [-1.376, 0.519], [-1.322, 0.583], [-1.228, 0.626], [-1.117, 0.647],
                         [-1.011, 0.653], [-0.885, 0.643], [-0.781, 0.594], [-0.719, 0.53], [-0.679, 0.433], [-0.666, 0.364], [-0.666, 0.20]], -0.045, AX_R);
  /*OUTLINES*/
  var SEAMS = [
    [[-0.134, 0.957], [-0.148, 0.365]],
    [[0.754, 0.951], [0.82, 0.83], [0.854, 0.731], [0.852, 0.62], [0.838, 0.539], [0.812, 0.43], [0.789, 0.365]],
    [[-1.004, 0.99], [-0.995, 0.86], [-0.978, 0.715], [-0.962, 0.688], [-0.915, 0.672], [-0.850, 0.645], [-0.790, 0.585], [-0.748, 0.49], [-0.722, 0.365]],
    [[-0.722, 0.365], [0.789, 0.365]]
  ];
  /* glass openings on the side plane, as [x, height above the belt] */
  var WIN_R = [[-0.925, 0.012], [-0.700, 0.292], [-0.176, 0.328], [-0.160, 0.012]];
  var WIN_F = [[-0.072, 0.012], [-0.088, 0.328], [0.285, 0.328], [0.455, 0.155], [0.640, 0.012]];
  /*ENDOUTLINES*/
  function winPoly(w) { return roundPoly(w.map(function (p) { return [p[0], yS(p[0]) + p[1]]; }), 0.028); }

  /* ==========================================================
     BODY SHELL
     ========================================================== */
  var XS = [];
  (function () { var n = Math.round((X_NOSE - X_TAIL) / 0.0125); for (var i = 0; i <= n; i++) XS.push(X_TAIL + (X_NOSE - X_TAIL) * i / n); })();
  var NU = 20;
  var MID = [0.04, 0.12, 0.28, 0.5, 0.72, 0.88, 0.96, 1.0];
  var SIDE = [0.012, 0.035, 0.07, 0.13, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8, 0.9, 0.96, 1.0];
  var ROW_R = NU, ROW_S = NU + MID.length + 1, ROW_B = ROW_S + SIDE.length, NROW = ROW_B + 3;
  var RAIL = [];                              /* per station: [x, zR, yR] */

  function ring(x) {
    var pts = [], zr = zRail(x), zg = zG(x), zs = zS(x), i, z, y;
    for (i = 0; i <= NU; i++) {
      var t = i / NU; z = zr * (1 - Math.pow(1 - t, 1.7));
      pts.push([z, zr > 0 ? Math.max(deck(x, z), capTop(x, z)) : deck(x, 0)]);
    }
    RAIL.push([x, zr, pts[NU][1]]);
    for (i = 0; i < MID.length; i++) { z = zr + (zg - zr) * MID[i]; pts.push([z, topY(x, z)]); }
    pts.push([zs, yS(x)]);
    var prof = sideProfile(x), s = yS(x), b = yB(x);
    for (i = 0; i < SIDE.length; i++) { y = s - (s - b) * SIDE[i]; pts.push([prof(y), y]); }
    var zb = pts[pts.length - 1][0];
    pts.push([zb - 0.03, b + 0.012]);
    pts.push([zb * 0.5, b + 0.012]);
    pts.push([0, b + 0.012]);
    return pts.map(function (p) { return P(x, p[1], p[0]); });
  }
  var GRID = XS.map(ring);
  function gridNormals() {
    var N = [], a = new THREE.Vector3(), b = new THREE.Vector3();
    for (var i = 0; i < GRID.length; i++) {
      N.push([]);
      for (var j = 0; j <= NROW; j++) {
        var i0 = Math.max(0, i - 1), i1 = Math.min(GRID.length - 1, i + 1), j0 = Math.max(0, j - 1), j1 = Math.min(NROW, j + 1);
        a.subVectors(GRID[i][j1], GRID[i][j0]); b.subVectors(GRID[i1][j], GRID[i0][j]);
        var n = new THREE.Vector3().crossVectors(a, b);
        if (n.lengthSq() < 1e-14) n.set(0, 1, 0); else n.normalize();
        N[i].push(n);
      }
    }
    return N;
  }
  var GN = gridNormals();
  function bandGeo(j0, j1, sgn) {
    var pos = [], nor = [], idx = [], w = j1 - j0 + 1, i, j;
    for (i = 0; i < GRID.length; i++) for (j = j0; j <= j1; j++) {
      var p = GRID[i][j], n = GN[i][j];
      pos.push(p.x, p.y, sgn * p.z); nor.push(n.x, n.y, sgn * n.z);
    }
    for (i = 0; i < GRID.length - 1; i++) for (j = 0; j < w - 1; j++) {
      var a = i * w + j, b = a + 1, c = a + w, d = c + 1;
      if (sgn > 0) idx.push(a, b, c, b, d, c); else idx.push(a, c, b, b, c, d);
    }
    var g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
    g.setIndex(idx);
    return g;
  }

  /* glass outlines for the windscreen and rear window, in (|z|, y) */
  function railAt(x) { var best = RAIL[0]; RAIL.forEach(function (r) { if (Math.abs(r[0] - x) < Math.abs(best[0] - x)) best = r; }); return best; }
  var WS_POLY, RG_POLY, LV1, LV2;
  (function () {
    function rounded(poly) { return roundPoly(poly, 0.07); }
    var a = railAt(0.76), b = railAt(0.58), c = railAt(0.47), IN = 0.034, XT = 0.415, zt = c[1] - IN - 0.03, k;
    var ws = [[-0.30, 0.985], [a[1] - IN - 0.02, 0.985], [a[1] - IN, 1.01], [b[1] - IN, b[2]], [c[1] - IN, c[2]]];
    for (k = 4; k >= 0; k--) ws.push([zt * k / 4, capTop(XT, zt * k / 4) - 0.006]);
    ws.push([-0.30, capTop(XT, 0) - 0.006]);
    WS_POLY = rounded(ws);
    var e = railAt(-1.40), f = railAt(-1.20), g = railAt(-1.06), IR = 0.095, XR = -0.975, zr = g[1] - IR - 0.03;
    var rg = [[-0.30, 1.070], [e[1] - IR - 0.02, 1.070], [e[1] - IR, 1.095], [f[1] - IR, f[2]], [g[1] - IR, g[2]]];
    for (k = 4; k >= 0; k--) rg.push([zr * k / 4, capTop(XR, zr * k / 4) - 0.006]);
    rg.push([-0.30, capTop(XR, 0) - 0.006]);
    RG_POLY = rounded(rg);
    function lv(x0, x1) {
      var p = railAt(x0), q = railAt(x1);
      return [[p[1] - 0.070, p[2] - 0.004], [p[1] - 0.016, p[2] - 0.004], [q[1] - 0.016, q[2] + 0.004], [q[1] - 0.070, q[2] + 0.004]];
    }
    LV1 = lv(-1.395, -1.225); LV2 = lv(-1.19, -1.02);
  })();

  var TRIM = '0.013';
  var BACK = '0.42,0.39,0.34';
  var capHead = glslSd('sdWS', WS_POLY) + glslSd('sdRG', RG_POLY) + glslSd('sdL1', LV1) + glslSd('sdL2', LV2) + 'float gD; float gL;\n';
  var capCut = '  vec2 gq=vec2(abs(vLoc.z),vLoc.y); gD = vLoc.x>-0.2 ? sdWS(gq) : sdRG(gq); gL = vLoc.x<-0.9 ? min(sdL1(gq),sdL2(gq)) : 1.0;\n';
  var sideHead = glslSd('sdWR', winPoly(WIN_R)) + glslSd('sdWF', winPoly(WIN_F)) + 'float gD;\n';
  var sideCut = '  gD = min(sdWR(vLoc.xy), sdWF(vLoc.xy));\n';
  var lowHead = glslSd('sdAF', ARCH_F) + glslSd('sdAR', ARCH_R) + glslLines('dSeam', SEAMS) + glslPL('yPin', PIN);

  var paintCap = patch(paintMat(), { key: 'pc', head: capHead, cut: capCut + '  if(gD<' + TRIM + ') discard;\n',
    color: '  if(gL<0.004){ float st=step(0.45,fract(vLoc.y*85.0)); diffuseColor.rgb = gL<0.0 ? mix(vec3(0.012),vec3(0.07),st) : vec3(0.75); }\n',
    back: BACK });
  var chromeCap = patch(chromeMat(), { key: 'cc', head: capHead, cut: capCut + '  if(gD<0.0||gD>=' + TRIM + ') discard;\n' });
  var glassCap = patch(glassMat(), { key: 'gc', head: capHead, cut: capCut + '  if(gD>=0.0) discard;\n',
    color: '  float ge=smoothstep(-0.016,-0.012,gD); diffuseColor.rgb=mix(diffuseColor.rgb,vec3(0.006),ge); diffuseColor.a=mix(diffuseColor.a,1.0,ge);\n' });
  var paintSide = patch(paintMat(), { key: 'ps', head: sideHead, cut: sideCut + '  if(gD<' + TRIM + ') discard;\n',
    color: '  { float az=abs(vLoc.z); float dh=1.0;\n' +
           '    if(vLoc.x>0.99&&vLoc.x<2.2) dh=min(dh,abs(az-0.700));\n' +
           '    if(vLoc.x>0.9&&az<0.700) dh=min(dh,abs(vLoc.x-0.990));\n' +
           '    if(vLoc.x<-1.575) dh=min(dh,abs(az-0.655));\n' +
           '    if(vLoc.x<-1.4&&az<0.655) dh=min(dh,abs(vLoc.x+1.575));\n' +
           '    diffuseColor.rgb=mix(diffuseColor.rgb,vec3(0.05,0.02,0.01),(1.0-smoothstep(0.0012,0.0028,dh))*0.9);\n' +
           '    if(vLoc.x>0.905&&vLoc.x<0.945&&az>0.14&&az<0.40&&fract(az*95.0)<0.5) diffuseColor.rgb=vec3(0.02);\n' +
           '  }\n',
    back: BACK });
  var chromeSide = patch(chromeMat(), { key: 'cs', head: sideHead, cut: sideCut + '  if(gD<0.0||gD>=' + TRIM + ') discard;\n' });
  var glassSide = patch(glassMat(), { key: 'gs', head: sideHead, cut: sideCut + '  if(gD>=0.0) discard;\n',
    color: '  { float ge=smoothstep(-0.010,-0.007,gD);\n' +
           '    vec2 qa=vec2(-0.640,' + f4(yS(-0.64) + 0.012) + '); vec2 qb=vec2(-0.612,' + f4(yS(-0.612) + 0.328) + '); vec2 qe=qb-qa; vec2 qw=vLoc.xy-qa;\n' +
           '    float qd=length(qw-qe*clamp(dot(qw,qe)/dot(qe,qe),0.0,1.0)); ge=max(ge,1.0-smoothstep(0.009,0.011,qd));\n' +
           '    diffuseColor.rgb=mix(diffuseColor.rgb,vec3(0.006),ge); diffuseColor.a=mix(diffuseColor.a,1.0,ge); }\n' });
  var paintLow = patch(paintMat(), { key: 'pl', head: lowHead, cut: '  if(sdAF(vLoc.xy)<0.0||sdAR(vLoc.xy)<0.0) discard;\n',
    color: '  { float sl=1.0-smoothstep(0.0014,0.0030,dSeam(vLoc.xy)); diffuseColor.rgb=mix(diffuseColor.rgb,vec3(0.05,0.02,0.01),sl*0.9);\n' +
           '    float yp=yPin(vLoc.x); float pd=min(abs(vLoc.y-yp-0.0048),abs(vLoc.y-yp+0.0048));\n' +
           '    float pl=(1.0-smoothstep(0.0016,0.0030,pd))*step(-1.99,vLoc.x)*step(vLoc.x,1.90);\n' +
           '    diffuseColor.rgb=mix(diffuseColor.rgb,vec3(0.66,0.36,0.05),pl); }\n',
    back: '0.05,0.05,0.05' });

  /* v15: the wheel wells are open underneath. Each is a dome over the tyre, wide enough for the front wheels to turn,
     and the floor of the car stops where a dome begins. (Up to v14 the wells were closed at the bottom, so a flat black
     sheet ran through the middle of every wheel.) wellPath gives the edge of a dome in side view, from floor to floor. */
  var WELL = { f: { arch: ARCH_F, ax: AX_F, zi: 0.40 }, r: { arch: ARCH_R, ax: AX_R, zi: 0.47 } };
  function wellPath(w, grow) {
    var up = w.arch.filter(function (p) { return p[1] > yB(p[0]) + 0.02; }).map(function (p) {
      var dx = p[0] - w.ax, dy = p[1] - TYRE_R, d = Math.hypot(dx, dy) || 1; return [p[0] + dx / d * grow, p[1] + dy / d * grow];
    });
    var a = up[0], b = up[up.length - 1];
    return [[a[0], yB(a[0]) + 0.012]].concat(up, [[b[0], yB(b[0]) + 0.012]]);
  }
  function wellCut(w) { var p = wellPath(w, 0.05); return '(abs(vLoc.z)>' + f4(w.zi) + '&&vLoc.x>' + f4(Math.min(p[0][0], p[p.length - 1][0])) + '&&vLoc.x<' + f4(Math.max(p[0][0], p[p.length - 1][0])) + ')'; }
  var floorMat = patch(new THREE.MeshStandardMaterial({ color: C('#0b0c0c'), roughness: 0.95, side: THREE.DoubleSide }), { key: 'fl',
    cut: '  if(' + wellCut(WELL.f) + '||' + wellCut(WELL.r) + ') discard;\n' });
  [1, -1].forEach(function (sgn) {
    var cap = bandGeo(0, ROW_R, sgn), mid = bandGeo(ROW_R, ROW_S, sgn), low = bandGeo(ROW_S, ROW_B, sgn), flr = bandGeo(ROW_B, NROW, sgn);
    add(cap, paintCap); add(cap, chromeCap, { noShadow: true });
    var g1 = add(cap, glassCap, { noShadow: true }); g1.renderOrder = 5;
    add(mid, paintSide); add(mid, chromeSide, { noShadow: true });
    var g2 = add(mid, glassSide, { noShadow: true }); g2.renderOrder = 5;
    add(low, paintLow);
    add(flr, floorMat);
  });
  /* nose and tail closing faces */
  function endCap(i, flip) {
    var r = GRID[i], xe = XS[i], cy = 0.66, T = 6, pos = [], idx = [], loop = [], j, t, k;
    for (j = 0; j <= NROW; j++) loop.push([r[j].y, r[j].z]);
    for (j = NROW - 1; j >= 1; j--) loop.push([r[j].y, -r[j].z]);
    var M = loop.length;
    for (t = 0; t <= T; t++) for (k = 0; k < M; k++) {
      var f = t / T, y = cy + (loop[k][0] - cy) * f, z = loop[k][1] * f;
      pos.push(warpX(xe, y, Math.abs(z)), y, z);
    }
    for (t = 0; t < T; t++) for (k = 0; k < M; k++) {
      var a = t * M + k, b = t * M + (k + 1) % M, c = a + M, d = b + M;
      if (flip) idx.push(a, b, c, b, d, c); else idx.push(a, c, b, b, c, d);
    }
    var g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setIndex(idx); g.computeVertexNormals();
    return g;
  }
  var capPaint = paintMat();
  add(endCap(GRID.length - 1, true), capPaint);
  add(endCap(0, false), capPaint);

  /* valance panels under the bumpers */
  function valance(xTop, yTop, xBot, yBot, zw, bow) {
    var pos = [], idx = [], n = 16, i;
    for (i = 0; i <= n; i++) {
      var z = -zw + 2 * zw * i / n, k = Math.pow(z / zw, 2), sx = xTop > 0 ? -1 : 1;
      pos.push(xTop + sx * bow * k, yTop, z, xBot + sx * bow * k, yBot, z);
    }
    for (i = 0; i < n; i++) { var p = i * 2; idx.push(p, p + 1, p + 2, p + 1, p + 3, p + 2); }
    var g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setIndex(idx); g.computeVertexNormals();
    add(g, capPaint);
  }
  valance(2.000, 0.520, 1.850, 0.352, 0.775, 0.070);
  valance(-2.020, 0.540, -1.870, 0.440, 0.765, 0.055);

  /* ---------- wheel wells and the underside ---------- */
  function well(w) {
    [1, -1].forEach(function (sgn) {
      var edge = wellPath(w, 0), dome = wellPath(w, 0.05), n = edge.length, pos = [], idx = [], i, k;
      for (i = 0; i < n; i++) {
        var e = edge[i], d = dome[i], zo = sideZ(clamp(e[0], X_TAIL, X_NOSE), clamp(e[1], yB(e[0]), 0.8)) - 0.001;
        /* the lip of the wing, turned in, then the dome behind it */
        pos.push(e[0], e[1], sgn * zo, e[0], e[1], sgn * (zo - 0.03), d[0], d[1], sgn * (zo - 0.032), d[0], d[1], sgn * w.zi);
      }
      for (i = 0; i < n - 1; i++) for (k = 0; k < 3; k++) { var p = i * 4 + k, q = p + 4; idx.push(p, q, p + 1, q, q + 1, p + 1); }
      var c = pos.length / 3; pos.push(w.ax, yB(w.ax) + 0.012, sgn * w.zi);
      for (i = 0; i < n - 1; i++) idx.push(c, i * 4 + 3, i * 4 + 7);
      var g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      g.setIndex(idx); g.computeVertexNormals();
      add(g, dark, { noShadow: true });
    });
  }
  well(WELL.f); well(WELL.r);
  (function () {
    var iron = new THREE.MeshStandardMaterial({ color: C('#2a2826'), roughness: 0.8, metalness: 0.4 });
    function rod(r, a, b, mat) {
      var A = new THREE.Vector3(a[0], a[1], a[2]), B = new THREE.Vector3(b[0], b[1], b[2]), m = add(new THREE.CylinderGeometry(r, r, A.distanceTo(B), 12), mat || iron);
      m.position.copy(A).add(B).multiplyScalar(0.5); m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), B.sub(A).normalize()); return m;
    }
    function lump(w, h, d, x, y, z) { var m = add(new THREE.BoxGeometry(w, h, d), iron); m.position.set(x, y, z); return m; }
    /* back: a live axle with its diff, and the tailshaft running up to the gearbox */
    rod(0.036, [AX_R, TYRE_R, -0.6], [AX_R, TYRE_R, 0.6]);
    var diff = add(new THREE.SphereGeometry(0.105, 16, 10), iron); diff.scale.set(1.15, 0.95, 1); diff.position.set(AX_R, TYRE_R - 0.01, 0);
    rod(0.03, [AX_R + 0.08, 0.30, 0], [0.55, 0.285, 0]);
    lump(0.62, 0.13, 0.2, 0.75, 0.28, 0); lump(0.42, 0.14, 0.27, 1.32, 0.265, 0);
    /* front: a crossmember with an arm out to each wheel */
    lump(0.1, 0.07, 0.74, AX_F - 0.02, 0.25, 0);
    [1, -1].forEach(function (s) { rod(0.02, [AX_F, 0.235, s * 0.34], [AX_F, 0.225, s * 0.6]); rod(0.014, [AX_F - 0.36, 0.27, s * 0.36], [AX_F - 0.02, 0.23, s * 0.55]); });
    /* exhaust: down pipe, muffler under the passenger's feet, and back past the axle to the tailpipe */
    rod(0.022, [1.12, 0.255, 0.19], [0.1, 0.262, 0.25]);
    var muf = rod(0.066, [0.12, 0.268, 0.25], [-0.42, 0.268, 0.25]); muf.scale.z = 0.8;
    rod(0.022, [-0.4, 0.265, 0.25], [-0.86, 0.275, 0.33]); rod(0.022, [-0.86, 0.275, 0.33], [-1.36, 0.32, 0.36]); rod(0.022, [-1.36, 0.32, 0.36], [-1.62, 0.405, 0.36]);
  })();

  /* ---------- strips that follow the body side ---------- */
  function sideRibbon(yfn, h, x0, x1, mat, off, sgn, rows) {
    var n = Math.max(2, Math.round((x1 - x0) / 0.03)), m = rows || 1, pos = [], idx = [], i, j;
    for (i = 0; i <= n; i++) for (j = 0; j <= m; j++) {
      var x = x0 + (x1 - x0) * i / n, y = yfn(x) + h / 2 - h * j / m, a = sidePoint(x, y, sgn, off);
      pos.push(a.x, a.y, a.z);
    }
    for (i = 0; i < n; i++) for (j = 0; j < m; j++) {
      var p = i * (m + 1) + j, q = p + m + 1;
      if (sgn > 0) idx.push(p, p + 1, q, p + 1, q + 1, q); else idx.push(p, q, p + 1, p + 1, q, q + 1);
    }
    var g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setIndex(idx); g.computeVertexNormals();
    return add(g, mat, { noShadow: true });
  }
  /*STRIPS*/
  var RUB = [[-1.975, -1.02], [-0.985, -0.128], [-0.100, 0.842], [0.868, 1.215], [1.660, 1.905]];
  /*ENDSTRIPS*/
  [1, -1].forEach(function (sgn) {
    RUB.forEach(function (s) {
      sideRibbon(yM, 0.016, s[0], s[1], rubber, 0.007, sgn);
      sideRibbon(function (x) { return yM(x) + 0.0095; }, 0.004, s[0], s[1], chrome, 0.0075, sgn);
    });
    sideRibbon(function () { return 0.342; }, 0.024, -0.708, 0.995, chrome, 0.006, sgn);
  });

  /* ---------- roof gutter ---------- */
  [1, -1].forEach(function (sgn) {
    var pts = [];
    RAIL.forEach(function (r) { if (r[0] > -0.95 && r[0] < 0.36 && r[1] > 0.3) pts.push(new THREE.Vector3(r[0], r[2] + 0.002, sgn * (r[1] + 0.012))); });
    if (pts.length > 3) add(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 60, 0.007, 6, false), chrome, { noShadow: true });
  });

  /* ==========================================================
     NOSE
     ========================================================== */
  function facePatch(end, z0, z1, y0, y1, off, mat, uv) {
    var xe = end > 0 ? X_NOSE : X_TAIL, nz = Math.max(2, Math.round(Math.abs(z1 - z0) / 0.05)), ny = 3, pos = [], idx = [], uvs = [], i, j;
    for (i = 0; i <= nz; i++) for (j = 0; j <= ny; j++) {
      var y = y0 + (y1 - y0) * j / ny, zl = sideZ(xe, clamp(y, yB(xe), yS(xe))) - 0.006, z = clamp(z0 + (z1 - z0) * i / nz, -zl, zl);
      pos.push(warpX(xe, y, z) + end * off, y, z);
      uvs.push(uv ? uv[0] + (uv[2] - uv[0]) * i / nz : i / nz, uv ? uv[1] + (uv[3] - uv[1]) * j / ny : j / ny);
    }
    for (i = 0; i < nz; i++) for (j = 0; j < ny; j++) {
      var a = i * (ny + 1) + j, b = a + 1, c = a + ny + 1, d = c + 1;
      if ((end > 0) === (z1 > z0)) idx.push(a, c, b, b, c, d); else idx.push(a, b, c, b, d, c);
    }
    var g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    g.setIndex(idx); g.computeVertexNormals();
    mat.side = THREE.DoubleSide;
    return add(g, mat, { noShadow: true });
  }
  function faceFrame(end, z, y, off) {
    var xe = end > 0 ? X_NOSE : X_TAIL, e = 0.01;
    var p = new THREE.Vector3(warpX(xe, y, z) + end * (off || 0), y, z);
    var dy = new THREE.Vector3(warpX(xe, y + e, z) - warpX(xe, y - e, z), 2 * e, 0);
    var dz = new THREE.Vector3(warpX(xe, y, z + e) - warpX(xe, y, z - e), 0, 2 * e);
    var n = new THREE.Vector3().crossVectors(dy, dz).normalize();
    if (n.x * end < 0) n.negate();
    var r = new THREE.Vector3(0, 1, 0).cross(n).normalize(), u = new THREE.Vector3().crossVectors(n, r);
    var q = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(r, u, n));
    return { p: p, q: q, n: n };
  }
  function onFace(geo, mat, end, z, y, off) {
    var f = faceFrame(end, z, y, off), m = add(geo, mat, { noShadow: true });
    m.position.copy(f.p); m.quaternion.copy(f.q);
    return m;
  }
  function hexTexture() {
    var c = document.createElement('canvas'); c.width = 1024; c.height = 128;
    var g = c.getContext('2d');
    g.fillStyle = '#050505'; g.fillRect(0, 0, 1024, 128);
    g.strokeStyle = '#5a2412'; g.lineWidth = 2.2;
    var r = 9, w = r * Math.sqrt(3), row = 0;
    for (var y = 0; y < 140; y += r * 1.5, row++) {
      for (var x = (row % 2) * w / 2 - w; x < 1040; x += w) {
        g.beginPath();
        for (var k = 0; k < 6; k++) { var a = Math.PI / 6 + k * Math.PI / 3; g[k ? 'lineTo' : 'moveTo'](x + r * Math.cos(a), y + r * Math.sin(a)); }
        g.closePath(); g.stroke();
      }
    }
    var t = new THREE.CanvasTexture(c); t.encoding = THREE.sRGBEncoding; t.anisotropy = 8;
    return t;
  }
  function lensTexture() {
    var c = document.createElement('canvas'); c.width = 256; c.height = 256;
    var g = c.getContext('2d');
    var gr = g.createRadialGradient(128, 110, 10, 128, 128, 128);
    gr.addColorStop(0, '#f4f6f6'); gr.addColorStop(0.55, '#b9c0c2'); gr.addColorStop(1, '#6f777b');
    g.fillStyle = gr; g.fillRect(0, 0, 256, 256);
    g.strokeStyle = 'rgba(40,50,55,0.35)'; g.lineWidth = 1.5;
    for (var x = 8; x < 256; x += 13) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x, 256); g.stroke(); }
    g.strokeStyle = 'rgba(40,50,55,0.25)';
    for (var y = 40; y < 256; y += 42) { g.beginPath(); g.moveTo(0, y); g.lineTo(256, y); g.stroke(); }
    var t = new THREE.CanvasTexture(c); t.encoding = THREE.sRGBEncoding;
    return t;
  }
  /*NOSE*/
  var CORNER = [];
  var GR = { y0: 0.622, y1: 0.752, zw: 0.705, lampY: 0.687, lampZ: [0.440, 0.618], lampR: 0.078 };
  /*ENDNOSE*/
  (function () {
    facePatch(1, -0.778, 0.778, GR.y0 - 0.012, GR.y1 + 0.012, 0.002, blackSatin);
    var hexMat = new THREE.MeshStandardMaterial({ map: hexTexture(), roughness: 0.7, metalness: 0.2 });
    facePatch(1, -0.36, 0.36, GR.y0, GR.y1, 0.004, hexMat, [0.15, 0, 0.85, 1]);
    facePatch(1, -0.778, 0.778, GR.y1, GR.y1 + 0.014, 0.012, chrome);
    facePatch(1, -0.778, 0.778, GR.y0 - 0.012, GR.y0, 0.010, chrome);
    var lensMat = new THREE.MeshStandardMaterial({ map: lensTexture(), roughness: 0.12, metalness: 0.25, envMapIntensity: 1.3 });
    var lensGeo = new THREE.SphereGeometry(0.16, 28, 10, 0, Math.PI * 2, 0, Math.asin((GR.lampR - 0.008) / 0.16));
    lensGeo.rotateX(Math.PI / 2); lensGeo.translate(0, 0, -0.16 + 0.03);
    var ringGeo = new THREE.TorusGeometry(GR.lampR - 0.004, 0.008, 10, 40);
    var cupGeo = new THREE.CylinderGeometry(GR.lampR + 0.004, GR.lampR + 0.004, 0.02, 32); cupGeo.rotateX(Math.PI / 2);
    [1, -1].forEach(function (s) {
      GR.lampZ.forEach(function (z) {
        onFace(cupGeo, blackSatin, 1, s * z, GR.lampY, 0.004);
        onFace(ringGeo, chrome, 1, s * z, GR.lampY, 0.016);
        onFace(lensGeo, lensMat, 1, s * z, GR.lampY, 0.0);
      });
      /* corner lamp: wraps the fender tip */
      facePatch(1, s * 0.716, s * 0.776, GR.y0 + 0.004, GR.y1 - 0.004, 0.006, amberPale);
      CORNER.push(s);
    });
  })();

  /* ==========================================================
     BUMPERS
     ========================================================== */
  function sweep(path, y0, y1, depth, mat) {
    /* path: plan points [x, z] from one end to the other; section is a soft-cornered bar */
    var sec = [[-depth, y1], [-0.012, y1], [-0.003, y1 - 0.004], [0, y1 - 0.014], [0, y0 + 0.014], [-0.003, y0 + 0.004], [-0.012, y0], [-depth, y0]];
    var pos = [], idx = [], n = path.length, m = sec.length, i, j;
    for (i = 0; i < n; i++) {
      var a = path[Math.max(0, i - 1)], b = path[Math.min(n - 1, i + 1)];
      var tx = b[0] - a[0], tz = b[1] - a[1], l = Math.hypot(tx, tz) || 1, nx = tz / l, nz = -tx / l;
      for (j = 0; j < m; j++) pos.push(path[i][0] + nx * sec[j][0], sec[j][1], path[i][1] + nz * sec[j][0]);
    }
    for (i = 0; i < n - 1; i++) for (j = 0; j < m - 1; j++) { var p = i * m + j, q = p + m; idx.push(p, q, p + 1, p + 1, q, q + 1); }
    var g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setIndex(idx); g.computeVertexNormals();
    var mm = add(g, mat); mm.material.side = THREE.DoubleSide;
    return mm;
  }
  /*BUMPERS*/
  var BF = { y0: 0.494, y1: 0.618, xc: 2.150, bow: 0.065, zBar: 0.660, zOut: 0.826, xSide: 1.990, xBack: 1.885 };
  var BR = { y0: 0.520, y1: 0.648, xc: -2.150, bow: 0.055, zBar: 0.660, zOut: 0.822, xSide: -2.000, xBack: -1.862 };
  /*ENDBUMPERS*/
  function bumper(B, end) {
    function xBar(z) { return B.xc - end * B.bow * Math.pow(z / B.zBar, 2); }
    var bar = [], i, n = 24;
    for (i = 0; i <= n; i++) { var z = -B.zBar + 2 * B.zBar * i / n; bar.push([xBar(z), z * end]); }
    bar = bar.map(function (p) { return [p[0], p[1]]; });
    var chromeD = chromeMat();
    sweep(end > 0 ? bar : bar, B.y0, B.y1, 0.05, chromeD);
    [1, -1].forEach(function (s) {
      var x0 = xBar(B.zBar), cap = [], k;
      cap.push([x0, B.zBar]);
      for (k = 1; k <= 8; k++) {
        var t = k / 8, a = t * Math.PI / 2;
        cap.push([x0 + (B.xSide - x0) * (1 - Math.cos(a)), B.zBar + (B.zOut - B.zBar) * Math.sin(a)]);
      }
      cap.push([B.xBack, B.zOut]);
      var pth = cap.map(function (p) { return [p[0], p[1] * s]; });
      if ((s > 0) !== (end > 0)) pth.reverse();
      sweep(pth, B.y0 - 0.004, B.y1 + 0.004, 0.05, new THREE.MeshStandardMaterial({ color: C('#141516'), roughness: 0.7, metalness: 0.05 }));
    });
  }
  bumper(BF, 1); bumper(BR, -1);
  (function () {
    /* indicators let into the front bar, and the valance step under it */
    [1, -1].forEach(function (s) {
      var m = add(new THREE.BoxGeometry(0.012, 0.050, 0.160), s > 0 ? amber : amberPale, { noShadow: true });
      m.position.set(BF.xc - BF.bow * Math.pow(0.585 / BF.zBar, 2) - 0.002, 0.522, s * 0.585);
      m.rotation.y = -s * 0.17;
    });
  })();

  /* ---------- number plates ---------- */
  function plateTexture() {
    var c = document.createElement('canvas'); c.width = 744; c.height = 268;
    var g = c.getContext('2d');
    g.fillStyle = '#f4f5f2'; g.fillRect(0, 0, 744, 268);
    g.strokeStyle = '#1f4fa6'; g.lineWidth = 6; g.strokeRect(8, 8, 728, 252);
    g.fillStyle = '#1b4aa8'; g.textBaseline = 'middle'; g.textAlign = 'center';
    g.font = 'bold 168px "Arial Narrow", Arial, sans-serif';
    g.fillText('L', 96, 122); g.fillText('63', 392, 122); g.fillText('MF', 610, 122);
    g.fillStyle = '#d9a520'; g.beginPath(); g.ellipse(222, 120, 46, 30, -0.3, 0, Math.PI * 2); g.fill();
    g.fillStyle = '#3c7a3a'; g.beginPath(); g.ellipse(214, 138, 40, 12, -0.2, 0, Math.PI * 2); g.fill();
    g.fillStyle = '#222'; g.font = '26px Arial, sans-serif';
    g.fillText('Tasmania – Explore the possibilities', 372, 232);
    var t = new THREE.CanvasTexture(c); t.encoding = THREE.sRGBEncoding; t.anisotropy = 8;
    return t;
  }
  var plateMat = new THREE.MeshStandardMaterial({ map: plateTexture(), roughness: 0.5, metalness: 0.1 });
  (function () {
    var g = new THREE.PlaneGeometry(0.372, 0.134);
    var fp = add(g, plateMat, { noShadow: true });
    fp.position.set(BF.xc - 0.004, 0.424, 0); fp.rotation.y = Math.PI / 2;
    var bk = add(new THREE.BoxGeometry(0.03, 0.03, 0.2), blackSatin, { noShadow: true }); bk.position.set(BF.xc - 0.022, 0.490, 0);
  })();

  /* ==========================================================
     TAIL
     ========================================================== */
  /*TAIL*/
  var TL = { y0: 0.735, y1: 0.870, z0: 0.345, z1: 0.778, ySplit: 0.803, zClear: 0.49, panelZ: 0.330, panelY0: 0.685, panelY1: 0.882, plateY: 0.770 };
  /*ENDTAIL*/
  (function () {
    [1, -1].forEach(function (s) {
      facePatch(-1, s * (TL.z0 - 0.008), s * (TL.z1 + 0.006), TL.y0 - 0.008, TL.y1 + 0.008, 0.004, chrome);
      facePatch(-1, s * TL.z0, s * TL.z1, TL.ySplit + 0.003, TL.y1, 0.008, redLens);
      facePatch(-1, s * TL.zClear, s * TL.z1, TL.y0, TL.ySplit - 0.003, 0.008, amber);
      facePatch(-1, s * TL.z0, s * (TL.zClear - 0.004), TL.y0, TL.ySplit - 0.003, 0.008, clearLens);
      var rf = new THREE.MeshStandardMaterial({ color: C('#d0202a'), roughness: 0.2, emissive: C('#4a0508') });
      facePatch(-1, s * 0.50, s * 0.60, TL.ySplit + 0.012, TL.y1 - 0.012, 0.010, rf);
    });
    facePatch(-1, -TL.panelZ, TL.panelZ, TL.panelY0, TL.panelY1, 0.005, satinAl);
    facePatch(-1, -TL.panelZ, TL.panelZ, TL.panelY1 - 0.012, TL.panelY1, 0.009, chrome);
    var rp = onFace(new THREE.PlaneGeometry(0.372, 0.134), plateMat, -1, 0, TL.plateY, 0.009);
    /* SIGMA GL badge on the right of the boot lid face */
    var c = document.createElement('canvas'); c.width = 512; c.height = 64;
    var g = c.getContext('2d');
    g.clearRect(0, 0, 512, 64);
    g.fillStyle = '#d8dcdf'; g.font = 'italic bold 50px Arial, sans-serif'; g.textBaseline = 'middle';
    g.fillText('SIGMA', 6, 34);
    g.strokeStyle = '#d8dcdf'; g.lineWidth = 5; g.font = 'bold 54px Arial, sans-serif';
    g.strokeText('GL', 250, 34);
    var t = new THREE.CanvasTexture(c); t.encoding = THREE.sRGBEncoding;
    var bm = new THREE.MeshStandardMaterial({ map: t, transparent: true, metalness: 0.8, roughness: 0.3, depthWrite: false });
    var b = onFace(new THREE.PlaneGeometry(0.19, 0.024), bm, -1, 0.56, 0.905, 0.003);
    b.rotateZ(0);
    /* exhaust */
    var ex = add(new THREE.CylinderGeometry(0.024, 0.024, 0.5, 16, 1, true), new THREE.MeshStandardMaterial({ color: C('#3b3b3b'), metalness: 0.8, roughness: 0.5, side: THREE.DoubleSide }));
    ex.rotation.z = Math.PI / 2; ex.position.set(-1.84, 0.405, 0.36);
  })();

  /* ==========================================================
     SIDE DETAILS
     ========================================================== */
  /*SIDEDETAIL*/
  var HANDLES = [[-0.836, 0.877], [0.043, 0.866]];
  var LOCK = [0.015, 0.794];
  var VENT = { x: 1.000, y: 0.567, w: 0.070, h: 0.096, skew: 0.030 };
  var BADGE = { x: 0.973, y: 0.715, w: 0.086, h: 0.017 };
  var MIRROR = { x: 0.475, y: 1.010, base: 0.928 };
  /*ENDSIDEDETAIL*/
  (function () {
    function ventTex() {
      var c = document.createElement('canvas'); c.width = 64; c.height = 128;
      var g = c.getContext('2d'); g.fillStyle = '#060606'; g.fillRect(0, 0, 64, 128);
      g.fillStyle = '#2c2d2e'; for (var y = 6; y < 128; y += 14) g.fillRect(4, y, 56, 6);
      var t = new THREE.CanvasTexture(c); t.encoding = THREE.sRGBEncoding; return t;
    }
    var ventMat = new THREE.MeshStandardMaterial({ map: ventTex(), roughness: 0.7 });
    function badgeTex() {
      var c = document.createElement('canvas'); c.width = 256; c.height = 52;
      var g = c.getContext('2d'); g.fillStyle = '#cfd3d6'; g.fillRect(0, 0, 256, 52);
      g.fillStyle = '#101112'; g.fillRect(5, 5, 246, 42);
      g.fillStyle = '#d5d9dc'; g.font = 'bold 30px Arial, sans-serif'; g.textBaseline = 'middle'; g.textAlign = 'center';
      g.fillText('ASTRON 2000', 128, 28);
      var t = new THREE.CanvasTexture(c); t.encoding = THREE.sRGBEncoding; return t;
    }
    var badgeMat = new THREE.MeshStandardMaterial({ map: badgeTex(), roughness: 0.35, metalness: 0.6 });
    function quadOnSide(pts, uv, mat, sgn, off) {
      var pos = [], i;
      pts.forEach(function (p) { var v = sidePoint(p[0], p[1], sgn, off); pos.push(v.x, v.y, v.z); });
      var g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
      g.setIndex(sgn > 0 ? [0, 1, 2, 0, 2, 3] : [0, 2, 1, 0, 3, 2]);
      g.computeVertexNormals();
      return add(g, mat, { noShadow: true });
    }
    [1, -1].forEach(function (sgn) {
      var v = VENT, hw = v.w / 2, hh = v.h / 2;
      /* on the left side the artwork is mirrored so text still reads forwards */
      var uvR = [0, 0, 1, 0, 1, 1, 0, 1], uvL = [1, 0, 0, 0, 0, 1, 1, 1];
      quadOnSide([[v.x - hw - 0.006 - v.skew / 2, v.y - hh - 0.005], [v.x + hw + 0.006 - v.skew / 2, v.y - hh - 0.005], [v.x + hw + 0.006 + v.skew / 2, v.y + hh + 0.005], [v.x - hw - 0.006 + v.skew / 2, v.y + hh + 0.005]], uvR, chrome, sgn, 0.002);
      quadOnSide([[v.x - hw - v.skew / 2, v.y - hh], [v.x + hw - v.skew / 2, v.y - hh], [v.x + hw + v.skew / 2, v.y + hh], [v.x - hw + v.skew / 2, v.y + hh]], uvR, ventMat, sgn, 0.004);
      var b = BADGE;
      quadOnSide([[b.x - b.w / 2, b.y - b.h / 2], [b.x + b.w / 2, b.y - b.h / 2], [b.x + b.w / 2, b.y + b.h / 2], [b.x - b.w / 2, b.y + b.h / 2]], sgn > 0 ? uvR : uvL, badgeMat, sgn, 0.004);
      HANDLES.forEach(function (h) {
        quadOnSide([[h[0] - 0.078, h[1] - 0.034], [h[0] + 0.078, h[1] - 0.034], [h[0] + 0.078, h[1] + 0.006], [h[0] - 0.078, h[1] + 0.006]], uvR, trimDark, sgn, 0.002);
        var p = sidePoint(h[0], h[1], sgn, 0.012);
        var m = add(new THREE.BoxGeometry(0.142, 0.026, 0.016), chrome, { noShadow: true });
        m.position.copy(p);
      });
      var lk = add(new THREE.CylinderGeometry(0.011, 0.011, 0.006, 16), chrome, { noShadow: true });
      lk.rotation.x = Math.PI / 2; lk.position.copy(sidePoint(LOCK[0], LOCK[1], sgn, 0.003));
    });
    CORNER.forEach(function (sgn) {
      var x0 = X_NOSE - 0.092, x1 = X_NOSE - 0.001, yc = (GR.y0 + GR.y1) / 2 - 0.012, hh = GR.y1 - GR.y0 - 0.032;
      sideRibbon(function () { return yc; }, hh + 0.012, x0 - 0.006, x1, chrome, 0.004, sgn, 6);
      sideRibbon(function () { return yc; }, hh, x0, x1, amberPale, 0.007, sgn, 6);
    });
    /* door mirror, driver's side only */
    var mr = MIRROR, zb = sideZ(mr.x, mr.base);
    var foot = add(new THREE.CylinderGeometry(0.020, 0.030, 0.03, 16), chrome); foot.position.set(mr.x, mr.base + 0.012, zb + 0.012);
    var stalk = add(new THREE.CylinderGeometry(0.008, 0.010, 0.11, 10), chrome);
    stalk.position.set(mr.x, mr.base + 0.055, zb + 0.045); stalk.rotation.x = 0.75;
    var sh = new THREE.Shape(); var w = 0.075, h = 0.047, r = 0.016;
    sh.moveTo(-w + r, -h); sh.lineTo(w - r, -h); sh.quadraticCurveTo(w, -h, w, -h + r); sh.lineTo(w, h - r); sh.quadraticCurveTo(w, h, w - r, h);
    sh.lineTo(-w + r, h); sh.quadraticCurveTo(-w, h, -w, h - r); sh.lineTo(-w, -h + r); sh.quadraticCurveTo(-w, -h, -w + r, -h);
    var hg = new THREE.ExtrudeGeometry(sh, { depth: 0.040, bevelEnabled: true, bevelSize: 0.006, bevelThickness: 0.006, bevelSegments: 2 });
    hg.rotateY(Math.PI / 2);
    var head = add(hg, blackSatin); head.position.set(mr.x - 0.012, mr.y, zb + 0.115); head.rotation.y = 0.12;
    var gl = add(new THREE.PlaneGeometry(0.138, 0.082), new THREE.MeshStandardMaterial({ color: C('#9fb0bd'), metalness: 1, roughness: 0.05 }), { noShadow: true });
    gl.rotation.y = -Math.PI / 2 + 0.12; gl.position.set(mr.x - 0.020, mr.y, zb + 0.115);
  })();

  /* ---------- wipers ---------- */
  (function () {
    function wiper(z0, z1) {
      var x0 = WS.x0 - WS.bow * Math.pow(z0 / 0.7, 2) + 0.035, a = new THREE.Vector3(x0, deck(x0, z0) + 0.012, z0);
      var xb = WS.x0 - WS.bow * Math.pow(z1 / 0.7, 2) - 0.045, b = new THREE.Vector3(xb, wsY(xb, z1) + 0.012, z1);
      var arm = add(new THREE.CylinderGeometry(0.004, 0.005, a.distanceTo(b), 6), blackSatin, { noShadow: true });
      arm.position.copy(a).add(b).multiplyScalar(0.5);
      arm.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), b.clone().sub(a).normalize());
      var zm = z1 - 0.10, c = new THREE.Vector3(WS.x0 - WS.bow * Math.pow(zm / 0.7, 2) - 0.03, 0, zm); c.y = wsY(c.x, zm) + 0.010;
      var d = new THREE.Vector3(xb - 0.02, 0, z1 - 0.44 * Math.sign(z1 - z0)); d.x = WS.x0 - WS.bow * Math.pow(d.z / 0.7, 2) - 0.075; d.y = wsY(d.x, d.z) + 0.010;
      var e = b.clone().lerp(d, -0.12), bl = add(new THREE.BoxGeometry(0.008, 0.012, e.distanceTo(d)), rubber, { noShadow: true });
      bl.position.copy(e).add(d).multiplyScalar(0.5);
      bl.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), d.clone().sub(e).normalize());
    }
    wiper(0.50, 0.30); wiper(-0.06, -0.26);
  })();

  /* ==========================================================
     WHEELS: 14 inch five-spoke alloys
     ========================================================== */
  function wheelTexture() {
    var S = 512, c = document.createElement('canvas'); c.width = S; c.height = S;
    var g = c.getContext('2d'), R = S / 2;
    g.fillStyle = '#9a9ea1'; g.fillRect(0, 0, S, S);
    var gr = g.createRadialGradient(R, R, R * 0.2, R, R, R);
    gr.addColorStop(0, '#8d9194'); gr.addColorStop(0.8, '#a4a8ab'); gr.addColorStop(0.93, '#c4c8ca'); gr.addColorStop(1, '#8c9093');
    g.fillStyle = gr; g.beginPath(); g.arc(R, R, R, 0, Math.PI * 2); g.fill();
    g.strokeStyle = '#6c7073'; g.lineWidth = 3; g.beginPath(); g.arc(R, R, R * 0.88, 0, Math.PI * 2); g.stroke();
    for (var k = 0; k < 5; k++) {
      var a = k * Math.PI * 2 / 5 - Math.PI / 2;
      g.save(); g.translate(R, R); g.rotate(a);
      g.fillStyle = '#17181a';
      g.beginPath();
      g.moveTo(R * 0.30 * Math.cos(0.30), R * 0.30 * Math.sin(0.30));
      g.lineTo(R * 0.80 * Math.cos(0.20), R * 0.80 * Math.sin(0.20));
      g.arc(0, 0, R * 0.80, 0.20, 0.86);
      g.lineTo(R * 0.44 * Math.cos(0.70), R * 0.44 * Math.sin(0.70));
      g.closePath(); g.fill();
      g.strokeStyle = '#74787b'; g.lineWidth = 4; g.stroke();
      g.restore();
    }
    g.fillStyle = '#7d8184'; g.beginPath(); g.arc(R, R, R * 0.26, 0, Math.PI * 2); g.fill();
    g.fillStyle = '#1b1c1e'; g.beginPath(); g.arc(R, R, R * 0.115, 0, Math.PI * 2); g.fill();
    for (k = 0; k < 4; k++) {
      var b = k * Math.PI / 2 + 0.5;
      g.fillStyle = '#2a2b2d'; g.beginPath(); g.arc(R + R * 0.19 * Math.cos(b), R + R * 0.19 * Math.sin(b), R * 0.045, 0, Math.PI * 2); g.fill();
      g.fillStyle = '#9ea2a5'; g.beginPath(); g.arc(R + R * 0.19 * Math.cos(b), R + R * 0.19 * Math.sin(b), R * 0.026, 0, Math.PI * 2); g.fill();
    }
    var t = new THREE.CanvasTexture(c); t.encoding = THREE.sRGBEncoding; t.anisotropy = 8;
    return t;
  }
  var wheelFace = new THREE.MeshStandardMaterial({ map: wheelTexture(), metalness: 0.55, roughness: 0.5, envMapIntensity: 0.8 });
  function makeWheel(x, z, sgn) {
    var g = new THREE.Group(), RIM = 0.192, hw = TYRE_W / 2;
    var prof = [[RIM - 0.004, -hw + 0.01], [RIM + 0.03, -hw], [TYRE_R - 0.035, -hw + 0.004], [TYRE_R - 0.008, -hw + 0.022], [TYRE_R, -hw + 0.05],
                [TYRE_R, hw - 0.05], [TYRE_R - 0.008, hw - 0.022], [TYRE_R - 0.035, hw - 0.004], [RIM + 0.03, hw], [RIM - 0.004, hw - 0.01]]
      .map(function (p) { return new THREE.Vector2(p[0], p[1]); });
    var tg = new THREE.LatheGeometry(prof, 48); tg.rotateX(Math.PI / 2);
    var tm = new THREE.Mesh(tg, tyreMat); tm.castShadow = true; g.add(tm);
    var barrel = new THREE.Mesh(new THREE.CylinderGeometry(RIM, RIM, TYRE_W - 0.03, 40, 1, true), new THREE.MeshStandardMaterial({ color: C('#55585a'), metalness: 0.6, roughness: 0.6, side: THREE.DoubleSide }));
    barrel.rotation.x = Math.PI / 2; g.add(barrel);
    var face = new THREE.Mesh(new THREE.CircleGeometry(RIM - 0.006, 48), wheelFace);
    face.position.z = sgn * (hw - 0.022); if (sgn < 0) face.rotation.y = Math.PI; g.add(face);
    var lip = new THREE.Mesh(new THREE.TorusGeometry(RIM - 0.002, 0.007, 8, 48), alloy);
    lip.position.z = sgn * (hw - 0.008); g.add(lip);
    var back = new THREE.Mesh(new THREE.CircleGeometry(RIM, 32), dark);
    back.position.z = -sgn * 0.02; if (sgn > 0) back.rotation.y = Math.PI; g.add(back);
    g.position.set(x, TYRE_R, z);
    car.add(g);
    return g;
  }
  makeWheel(AX_F, TRACK_F / 2, 1); makeWheel(AX_F, -TRACK_F / 2, -1);
  makeWheel(AX_R, TRACK_R / 2, 1); makeWheel(AX_R, -TRACK_R / 2, -1);

  /* ==========================================================
     INTERIOR (seen through the glass)
     ========================================================== */
  (function () {
    function box(w, h, d, x, y, z, mat, rz) { var m = add(new THREE.BoxGeometry(w, h, d), mat, { noShadow: true }); m.position.set(x, y, z); if (rz) m.rotation.z = rz; return m; }
    box(2.5, 0.02, 0.94, -0.35, 0.36, 0, trimDark);
    box(0.30, 0.20, 1.40, 0.72, 0.84, 0, trimDark);                /* dash */
    box(0.16, 0.05, 0.36, 0.60, 0.955, 0.37, trimDark);            /* instrument hood */
    box(0.55, 0.14, 0.16, 0.15, 0.48, 0, trimDark);                /* console */
    [0.36, -0.36].forEach(function (z) {
      box(0.50, 0.14, 0.50, -0.02, 0.56, z, vinyl);
      box(0.12, 0.58, 0.48, -0.28, 0.86, z, vinyl, 0.22);
      box(0.09, 0.17, 0.26, -0.345, 1.115, z, vinyl, 0.22);
    });
    box(0.50, 0.15, 0.94, -0.80, 0.56, 0, vinyl);                  /* rear bench */
    box(0.13, 0.36, 1.30, -1.095, 0.90, 0, vinyl, 0.30);
    box(0.13, 0.20, 0.94, -1.02, 0.66, 0, vinyl, 0.30);
    box(0.36, 0.02, 1.26, -1.30, 1.02, 0, trimDark, 0.0);          /* parcel shelf */
    var sw = add(new THREE.TorusGeometry(0.185, 0.013, 8, 32), trimDark, { noShadow: true });
    sw.position.set(0.47, 0.885, 0.37); sw.rotation.y = Math.PI / 2; sw.rotation.z = 0; sw.rotateX(0); sw.rotateY(0); sw.rotation.set(0, Math.PI / 2, 0); sw.rotateX(0.42);
    var col = add(new THREE.CylinderGeometry(0.02, 0.02, 0.3, 8), trimDark, { noShadow: true });
    col.position.set(0.60, 0.83, 0.37); col.rotation.z = 1.15;
    var hub = add(new THREE.CylinderGeometry(0.05, 0.05, 0.03, 16), trimDark, { noShadow: true });
    hub.position.set(0.47, 0.885, 0.37); hub.rotation.z = 1.15;
    var rv = box(0.03, 0.05, 0.22, 0.42, 1.275, 0, trimDark);
  })();

  /* ---------- ground ---------- */
  var ground = new THREE.Mesh(new THREE.PlaneGeometry(40, 40), new THREE.ShadowMaterial({ opacity: 0.28 }));
  ground.rotation.x = -Math.PI / 2; ground.receiveShadow = true;
  scene.add(ground);

  /* ---------- measured dimensions ---------- */
  var box3 = new THREE.Box3().setFromObject(car);
  var DIMS = { L: Math.round((box3.max.x - box3.min.x) * 1000), W: Math.round(zM(0) * 2000), H: Math.round(box3.max.y * 1000), WB: Math.round((AX_F - AX_R) * 1000) };
  DIMS.box = [box3.min.x, box3.max.x, box3.min.z, box3.max.z].map(function (v) { return Math.round(v * 1000); });
  window.__dims = DIMS;
  function fmt(n) { return n.toLocaleString('en-US') + ' mm'; }
  document.getElementById('s-len').textContent = fmt(DIMS.L);
  document.getElementById('s-wid').textContent = fmt(DIMS.W);
  document.getElementById('s-hgt').textContent = fmt(DIMS.H);
  document.getElementById('s-wb').textContent = fmt(DIMS.WB);

  /* ---------- camera, controls, views ---------- */
  var TARGET = new THREE.Vector3(0, 0.62, 0);
  var controls = new THREE.OrbitControls(camera, canvas);
  controls.target.copy(TARGET);
  controls.enableDamping = true; controls.dampingFactor = 0.08;
  controls.enablePan = false;
  controls.minDistance = 3.2; controls.maxDistance = 16;
  controls.maxPolarAngle = Math.PI / 2 - 0.02;
  controls.autoRotate = !(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  controls.autoRotateSpeed = 0.7;
  var VIEWS = {
    front34: { t: 0.95, p: 1.30, r: 7.4 },
    side: { t: 0, p: 1.50, r: 7.6 },
    front: { t: Math.PI / 2, p: 1.45, r: 6.6 },
    rear34: { t: -2.25, p: 1.25, r: 7.4 },
    rear: { t: -Math.PI / 2, p: 1.42, r: 6.6 },
    top: { t: 0.0001, p: 0.05, r: 9.0 }
  };
  function fitK() { var a = stage.clientWidth / Math.max(1, stage.clientHeight); return a < 1.5 ? Math.min(2.2, 1.5 / a) : 1; }
  function setView(name) {
    var v = VIEWS[name];
    camera.position.copy(TARGET).add(new THREE.Vector3().setFromSpherical(new THREE.Spherical(v.r * fitK(), v.p, v.t)));
    camera.lookAt(TARGET);
  }
  function resize() {
    var w = stage.clientWidth, h = stage.clientHeight;
    if (!w || !h) return;
    renderer.setSize(w, h, false);
    camera.aspect = w / h; camera.updateProjectionMatrix();
  }
  if (window.ResizeObserver) new ResizeObserver(resize).observe(stage);
  window.addEventListener('resize', resize);
  resize();
  setView('front34');
  /*TESTHOOK*/

  var viewBtns = Array.prototype.slice.call(document.querySelectorAll('[data-view]'));
  var spinBtn = document.getElementById('spin');
  spinBtn.setAttribute('aria-pressed', String(controls.autoRotate));
  function markView(name) { viewBtns.forEach(function (b) { b.setAttribute('aria-pressed', String(b.getAttribute('data-view') === name)); }); }
  function setSpin(on) { controls.autoRotate = on; spinBtn.setAttribute('aria-pressed', String(on)); }
  var tween = null;
  viewBtns.forEach(function (b) {
    b.addEventListener('click', function () {
      var name = b.getAttribute('data-view'), v = VIEWS[name];
      var s0 = new THREE.Spherical().setFromVector3(camera.position.clone().sub(controls.target));
      var dt = v.t - s0.theta; dt = Math.atan2(Math.sin(dt), Math.cos(dt));
      tween = { start: performance.now(), dur: 900, s0: s0, v: v, dt: dt, r1: v.r * fitK() };
      setSpin(false); markView(name);
    });
  });
  controls.addEventListener('start', function () { tween = null; setSpin(false); markView(''); });
  spinBtn.addEventListener('click', function () { setSpin(!controls.autoRotate); markView(''); });

  function frame(now) {
    requestAnimationFrame(frame);
    if (tween) {
      var k = Math.min(1, (now - tween.start) / tween.dur);
      var e = k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2;
      var s = new THREE.Spherical(tween.s0.radius + (tween.r1 - tween.s0.radius) * e, tween.s0.phi + (tween.v.p - tween.s0.phi) * e, tween.s0.theta + tween.dt * e);
      camera.position.copy(controls.target).add(new THREE.Vector3().setFromSpherical(s));
      if (k >= 1) tween = null;
    }
    controls.update();
    renderer.render(scene, camera);
  }
  requestAnimationFrame(frame);
})();
