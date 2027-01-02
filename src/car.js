(function () {
  var THREE = window.THREE;
  THREE.ColorManagement.enabled = false;      /* colours are turned into light by C(), where they are made */
  var stage = document.getElementById('stage');
  var canvas = document.getElementById('gl');
  if (!THREE || !THREE.OrbitControls) {
    stage.insertAdjacentHTML('beforeend', '<p style="position:absolute;inset:0;display:grid;place-items:center;margin:0;color:var(--muted)">The 3D viewer could not load.</p>');
    return;
  }

  var renderer = new THREE.WebGLRenderer({ canvas: canvas, antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.setClearColor(0x000000, 0);

  var scene = new THREE.Scene();
  var camera = new THREE.PerspectiveCamera(30, 1, 0.1, 80);
  function C(hex) { return new THREE.Color(hex).convertSRGBToLinear(); }

  /* ---------- environment and lights ---------- */
  function lightRoom() {
    var c = document.createElement('canvas');
    c.width = 1024; c.height = 512;
    var g = c.getContext('2d', { willReadFrequently: true });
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
    tex.colorSpace = THREE.SRGBColorSpace;
    var pm = new THREE.PMREMGenerator(renderer);
    scene.environment = pm.fromEquirectangular(tex).texture; scene.environmentIntensity = 0.75;
    tex.dispose(); pm.dispose();
  }
  lightRoom();
  scene.add(new THREE.HemisphereLight(0xffffff, 0x6a6660, 1.6));
  var key = new THREE.DirectionalLight(0xffffff, 2.7);
  key.position.set(3.5, 8, 5);
  key.castShadow = true;
  key.shadow.mapSize.set(2048, 2048);
  key.shadow.camera.left = -4; key.shadow.camera.right = 4;
  key.shadow.camera.top = 4; key.shadow.camera.bottom = -4;
  key.shadow.camera.near = 1; key.shadow.camera.far = 22;
  key.shadow.bias = -0.0006;
  scene.add(key);
  var rim = new THREE.DirectionalLight(0xdfe8ff, 1.2);
  rim.position.set(-5, 4, -4);
  scene.add(rim);

  /* ---------- small maths helpers ---------- */
  /* lamps, indicators and number plate, cut out of the owner's own photos and squared up (tools/lab/mkphoto.py).
     The build puts src/car_photos.jpg in here, so the page still loads nothing from outside. */
  var PHOTO = '@@car_photos.jpg@@';
  /* where each piece is on the 1024 x 768 sheet: x, y, width, height */
  var CELL = { beam: [0, 0, 256, 256], cornerL: [0, 256, 256, 256], cornerR: [256, 256, 256, 256], tail: [512, 256, 512, 160], indR: [512, 416, 256, 96], indL: [768, 416, 256, 96], plate: [0, 512, 768, 256] };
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
     v16: measured again from seven of the owner's photos at once. The camera of every photo and about
     eighty points on the car were solved together (a bundle adjustment, a few pixels of error in a
     4,000 pixel photo), so front, back and sides agree. Heights in this file marked "from the hub" are
     measured from the wheel centres and lifted by HUB, so HUB alone sets the ride height.
     ========================================================== */
  var AX_F = 1.425, AX_R = -1.090;          /* axle lines: 2,515 mm wheelbase */
  var TRACK_F = 1.365, TRACK_R = 1.345;
  var TYRE_R = 0.286, TYRE_W = 0.200;       /* 185/65 R14, sitting on the road */
  var HUB = TYRE_R;
  var X_NOSE = 2.146, X_TAIL = -2.061;      /* body ends; the bumpers reach 2.197 and -2.165 */
  function hub(pts) { return pts.map(function (p) { return [p[0], p[1] + HUB]; }); }

  /*BODYDATA*/
  /* shoulder line: fender top edge, belt under the glass, rear hip (from the hub) */
  var yS = curve(hub([[-2.061, 0.578], [-1.97, 0.598], [-1.86, 0.622], [-1.74, 0.643], [-1.56, 0.674], [-1.45, 0.704], [-1.36, 0.710], [-1.20, 0.698], [-1.00, 0.676], [-0.765, 0.650],
                  [-0.437, 0.630], [-0.14, 0.618], [0.30, 0.616], [0.70, 0.618], [0.95, 0.608], [1.29, 0.579],
                  [1.64, 0.541], [1.94, 0.484], [2.146, 0.447]]));
  var zS = curve([[-2.061, 0.690], [-1.90, 0.705], [-1.42, 0.725], [-1.00, 0.733], [0.70, 0.733], [1.00, 0.738], [1.60, 0.738], [2.146, 0.716]]);
  /* widest line, where the rubbing strip sits */
  var zM = curve([[-2.061, 0.790], [-1.70, 0.802], [-1.20, 0.810], [-0.60, 0.813], [0.60, 0.811], [1.20, 0.792], [1.70, 0.773], [2.146, 0.748]]);
  var yM = curve(hub([[-1.995, 0.374], [-1.498, 0.369], [-0.989, 0.362], [-0.752, 0.358], [-0.121, 0.348], [0.747, 0.335], [0.878, 0.334], [1.203, 0.330], [1.637, 0.322], [1.767, 0.315], [1.907, 0.304], [2.146, 0.294]]));
  var PIN = hub([[-1.997, 0.514], [-1.497, 0.513], [-0.75, 0.506], [0.0, 0.496], [0.75, 0.480], [1.288, 0.466], [1.61, 0.450], [1.826, 0.434], [1.973, 0.419]]);
  var yP = curve(PIN);
  /* lower edge of the body side */
  var yB = curve(hub([[-2.061, 0.105], [-1.95, 0.072], [-1.90, 0.066], [-1.86, 0.062], [-1.76, 0.050], [-1.65, 0.037], [-1.444, 0.008], [-1.40, 0.002], [-0.69, -0.038], [-0.30, -0.046], [0.158, -0.051], [0.825, -0.057], [1.03, -0.055],
                  [1.69, -0.004], [1.80, -0.007], [2.146, -0.006]]));
  var crown = curve([[-2.061, 0.018], [-1.6, 0.014], [-1.0, 0.0], [0.8, 0.0], [1.1, 0.020], [2.146, 0.018]]);
  /* the crease down the middle of the bonnet */
  var crease = curve([[0.95, 0], [1.20, 0.004], [1.60, 0.008], [2.146, 0.007]]);
  var roofC = curve(hub([[-1.05, 1.058], [-0.85, 1.072], [-0.65, 1.079], [-0.38, 1.078], [-0.12, 1.073], [0.144, 1.065], [0.34, 1.052], [0.45, 1.040]]));
  var TUM = 2.5;                             /* side glass leans in 1 in 2.5 */
  var WS = { x0: 0.882, y0: 0.650 + HUB, slope: 0.79, bow: 0.10 };
  var RG = { x0: -1.510, y0: 0.722 + HUB, slope: 0.56, bow: 0.05 };
  var ROOF_DROP = 0.075;
  /*ENDBODYDATA*/

  function zG(x) { return zS(x) - 0.02; }
  function deck(x, z) { var az = Math.abs(z), t = Math.min(1, az / zS(x)); return yS(x) + crown(x) * (1 - Math.pow(t, 2.4)) + crease(x) * Math.max(0, 1 - az / 0.16); }
  function sidePl(x, z) { return yS(x) + (zG(x) - Math.abs(z)) * TUM; }
  function roofY(x, z) { return roofC(x) - ROOF_DROP * Math.pow(Math.abs(z) / 0.6, 3); }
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
  /* body side below the shoulder: z as a function of height. It tucks under to the sill and rolls in to the belt. */
  function sideProfile(x) {
    var b = yB(x), s = yS(x), mY = yM(x), zm = zM(x), zs = zS(x), d = zm - zs, lo = mY - b, hi = s - mY;
    var tk = 0.030 * sstep(-1.75, X_TAIL, x) + 0.025 * sstep(1.70, X_NOSE, x);
    return curve([[b, zm - 0.095 - tk], [b + 0.14 * lo, zm - 0.072 - tk * 0.6], [b + 0.54 * lo, zm - 0.027], [b + 0.80 * lo, zm - 0.007], [mY, zm],
                  [mY + 0.447 * hi, zm - 0.20 * d], [mY + 0.714 * hi, zm - 0.56 * d], [mY + 0.92 * hi, zm - 0.87 * d], [s, zs]]);
  }
  function sideZ(x, y) { return sideProfile(x)(y); }
  /* where the front of the body ends: the lip of the bonnet in plan, swept back round the corner lamps ... */
  var lipX = curve([[0, 2.146], [0.15, 2.144], [0.30, 2.140], [0.50, 2.127], [0.62, 2.114], [0.655, 2.106], [0.69, 2.062], [0.723, 2.012]]);
  /* ... and the front edge of the wing in side view, from the bottom corner up to the lamp */
  var edgeX = curve([[-0.006, 1.922], [0.004, 1.930], [0.038, 1.931], [0.065, 1.944], [0.092, 1.970], [0.132, 1.986], [0.200, 1.966], [0.305, 1.949], [0.443, 2.012]].map(function (p) { return [p[0] + HUB, p[1]]; }));
  /* the back in side view: under the bumper, out to the lower lip, up past the lamps to the edge of the boot */
  var rakeT = curve([[0.100, 0.069], [0.123, 0.052], [0.160, 0.016], [0.300, 0.012], [0.330, -0.024], [0.365, -0.044], [0.400, -0.038], [0.530, -0.028], [0.555, -0.026], [0.600, -0.012]].map(function (p) { return [p[0] + HUB, p[1]]; }));
  /* rake and plan bow of the nose and tail, applied to everything built in body coordinates */
  function warpX(x, y, z) {
    var wf = sstep(1.70, X_NOSE, x), wr = sstep(-1.78, X_TAIL, x), o = 0, az = Math.abs(z);
    if (wf > 0) o += wf * ((y < 0.443 + HUB ? Math.min(edgeX(y), lipX(az)) : lipX(az)) - X_NOSE);
    if (wr > 0) {
      o += wr * (0.060 * Math.pow(az / 0.75, 2) + rakeT(y));
    }
    return x + o;
  }
  function P(x, y, z) { return new THREE.Vector3(warpX(x, y, z), y, z); }
  function sidePoint(x, y, sgn, off) {
    var z = sideZ(x, y) + (off || 0);
    return new THREE.Vector3(warpX(x, y, z), y, sgn * z);
  }

  /* ---------- GLSL generators for outlines traced in body coordinates ---------- */
  function f6(n) { return n.toFixed(6); }
  function f4(n) { var s = (Math.round(n * 1e4) / 1e4).toFixed(4); return s; }
  function glslSd(name, pts) {
    var s = 'float ' + name + '(vec2 p){ float d=1e9; float sg=1.0; vec2 e; vec2 w; vec2 b; bool c1; bool c2; bool c3;\n';
    for (var i = 0; i < pts.length; i++) {
      var a = pts[i], q = pts[(i + pts.length - 1) % pts.length];
      s += ' e=vec2(' + f6(q[0] - a[0]) + ',' + f6(q[1] - a[1]) + '); w=p-vec2(' + f6(a[0]) + ',' + f6(a[1]) + ');' +
           ' b=w-e*clamp(dot(w,e)/dot(e,e),0.0,1.0); d=min(d,dot(b,b));' +
           ' c1=p.y>=' + f6(a[1]) + '; c2=p.y<' + f6(q[1]) + '; c3=e.x*w.y>e.y*w.x; if((c1&&c2&&c3)||(!c1&&!c2&&!c3)) sg=-sg;\n';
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
      /* the inside of a panel: trim or bare black, lit like everything else in the cabin (unlit, it glowed at night) */
      if (o.color || o.back) fs = fs.replace('#include <color_fragment>', '#include <color_fragment>\n' + (o.color || '') + (o.back ? '  float lnr=liner(vLoc); if(!gl_FrontFacing){ diffuseColor.rgb=vec3(' + o.back + ')*lnr; totalEmissiveRadiance=vec3(0.0); }\n' : ''));
      /* v18: the head lining is perforated vinyl with a seam over each bow, and none of it is shiny like the paint outside */
      if (o.back) fs = 'float liner(vec3 p){ float e=fwidth(p.x)+fwidth(p.z); vec2 g=fract(p.xz*140.0)-0.5; vec3 fn=cross(dFdx(p),dFdy(p)); float flat1=smoothstep(0.72,0.86,abs(fn.y)/max(length(fn),1e-9)); float hole=(1.0-smoothstep(0.13,0.24,length(g)))*(1.0-smoothstep(0.3,0.9,e*140.0)); float seam=1.0-smoothstep(0.0015,0.006+e,abs(fract(p.x/0.31+0.35)-0.5)*0.31); return 1.0-step(1.19,p.y)*flat1*min(0.5*hole+0.35*seam,0.55); }\n' + fs;
      if (o.back) fs = fs.replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n  if(!gl_FrontFacing) roughnessFactor=0.88;\n').replace('#include <lights_physical_fragment>', '#include <lights_physical_fragment>\n  #ifdef USE_CLEARCOAT\n  if(!gl_FrontFacing) material.clearcoat=0.0;\n  #endif\n');
      if (o.rough) fs = fs.replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n' + o.rough);
      if (o.metal) fs = fs.replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\n' + o.metal);
      if (o.coat) fs = fs.replace('#include <clearcoat_normal_fragment_maps>', '#include <clearcoat_normal_fragment_maps>\n' + o.coat);
      if (o.glass) fs = pane(fs);
      sh.fragmentShader = fs;
    };
    mat.customProgramCacheKey = function () { return o.key; };
    return mat;
  }

  /* v18: what a pane reflects is as strong as on any other glass, however clear the pane is. (Blended as usual, a pane that
     lets 70% through also showed only 30% of its reflection.) */
  function pane(fs) {
    return fs.replace('#include <premultiplied_alpha_fragment>', '').replace('#include <opaque_fragment>', '#include <opaque_fragment>\n' +
      '  gl_FragColor.rgb = (outgoingLight - totalSpecular) * diffuseColor.a + totalSpecular; gl_FragColor.a = clamp(diffuseColor.a + 0.5 * dot(material.specularColorBlended, vec3(0.3333)), 0.0, 1.0);');
  }

  /* ---------- materials ---------- */
  var ORANGE = '#ee5f0c';
  /* pressed steel is never quite flat, and sprayed enamel never quite smooth: both show in what it reflects */
  var COAT = '  { vec3 q = vLoc * vec3(5.1, 6.3, 5.7); clearcoatNormal = normalize(clearcoatNormal + 0.0032 * sin(q.yzx * 1.7 + 2.0 * sin(q.zxy)) + 0.0022 * sin(vLoc.zxy * 610.0 + 3.0 * sin(vLoc.yzx * 430.0)) * clamp(1.0 - fwidth(vLoc.x + vLoc.y + vLoc.z) * 500.0, 0.0, 1.0)); }\n';
  function paintMat() {
    return new THREE.MeshPhysicalMaterial({ color: C(ORANGE), metalness: 0.0, roughness: 0.55, specularIntensity: 0.4, clearcoat: 1, clearcoatRoughness: 0.045, envMapIntensity: 1, side: THREE.DoubleSide });
  }
  /* Bright metal mostly mirrors the road in front of it, and an environment map made of sky has no road in it: the bumpers
     came out black. So wherever a reflection points below the horizon it shows this colour instead. The simulator sets it
     from the light on the road; here it is a sunlit concrete drive. */
  var ROAD = { value: C('#a3a29e') };
  function mirror(mat) {
    var first = mat.onBeforeCompile, key = mat.customProgramCacheKey;
    mat.userData.free = first === THREE.Material.prototype.onBeforeCompile;      /* does not depend on where on the body a part sits */
    mat.onBeforeCompile = function (sh, r) {
      if (first) first.call(mat, sh, r);
      sh.uniforms.uRoad = ROAD;
      sh.fragmentShader = 'uniform vec3 uRoad;\n' + sh.fragmentShader.replace('#include <lights_fragment_maps>', '#include <lights_fragment_maps>\n' +
        '#if defined(USE_ENVMAP) && defined(RE_IndirectSpecular) && !defined(PROBED)\n  { vec3 rw = inverseTransformDirection(reflect(-geometryViewDir, geometryNormal), viewMatrix); radiance = mix(radiance, uRoad, smoothstep(0.03, -0.16, rw.y)); }\n#endif');
    };
    mat.customProgramCacheKey = function () { return 'mirror' + (key ? key.call(mat) : ''); };
    return mat;
  }
  function chromeMat() { return new THREE.MeshStandardMaterial({ color: C('#e6eaee'), metalness: 1, roughness: 0.075, envMapIntensity: 1.1, side: THREE.DoubleSide }); }
  function glassMat() {
    return new THREE.MeshPhysicalMaterial({ color: C('#1a2428'), metalness: 0, roughness: 0.03, ior: 1.7, transparent: true, opacity: 0.26, depthWrite: false, premultipliedAlpha: true, envMapIntensity: 1, side: THREE.DoubleSide });
  }
  var chrome = mirror(chromeMat());
  var rubber = new THREE.MeshStandardMaterial({ color: C('#161718'), roughness: 0.85, metalness: 0 });
  var blackSatin = new THREE.MeshStandardMaterial({ color: C('#0d0e0f'), roughness: 0.55, metalness: 0.1 });
  var dark = new THREE.MeshStandardMaterial({ color: C('#070808'), roughness: 0.95, metalness: 0, side: THREE.DoubleSide });
  var tyreMat = new THREE.MeshStandardMaterial({ color: C('#17181a'), roughness: 0.9, metalness: 0 });
  var redLens = new THREE.MeshStandardMaterial({ color: C('#a3121a'), roughness: 0.22, metalness: 0, emissive: C('#2a0204'), envMapIntensity: 0.9 });
  var satinAl = mirror(new THREE.MeshStandardMaterial({ color: C('#b4b8ba'), metalness: 0.85, roughness: 0.42, envMapIntensity: 0.9 }));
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
  var ARCH_F = archLine(hub([[1.012, -0.06], [1.016, -0.01], [1.030, 0.056], [1.051, 0.109], [1.079, 0.170], [1.113, 0.219], [1.189, 0.294], [1.240, 0.328], [1.291, 0.351], [1.360, 0.366],
                         [1.429, 0.369], [1.498, 0.363], [1.559, 0.346], [1.617, 0.316], [1.661, 0.280], [1.694, 0.240], [1.713, 0.200], [1.729, 0.160], [1.747, 0.120], [1.764, 0.077], [1.775, 0.033], [1.781, -0.004], [1.780, -0.06]]), 0, AX_F);
  var ARCH_R = archLine(hub([[-1.443, -0.06], [-1.443, 0.047], [-1.442, 0.104], [-1.432, 0.167], [-1.407, 0.230], [-1.369, 0.275], [-1.305, 0.311], [-1.232, 0.329], [-1.130, 0.335], [-1.027, 0.332],
                         [-0.946, 0.321], [-0.876, 0.302], [-0.815, 0.270], [-0.767, 0.224], [-0.732, 0.172], [-0.709, 0.119], [-0.692, 0.050], [-0.684, -0.06]]), 0, AX_R);
  /*OUTLINES*/
  var SEAMS = [
    hub([[-0.111, 0.618], [-0.103, 0.354], [-0.117, 0.028]]),
    smoothLine(hub([[0.768, 0.618], [0.800, 0.572], [0.831, 0.511], [0.864, 0.413], [0.876, 0.331], [0.862, 0.195], [0.808, 0.028]])),
    smoothLine(hub([[-1.050, 0.672], [-1.038, 0.640], [-1.026, 0.560], [-0.993, 0.361], [-0.886, 0.343], [-0.803, 0.293], [-0.741, 0.220], [-0.696, 0.121], [-0.675, 0.028]])),
    hub([[-0.675, 0.028], [0.808, 0.028]])
  ];
  /* outside edge of the bright trim round the door glass, and the line of the gutter over it (from the hub) */
  var WIN_R = hub([[-1.020, 0.680], [-0.876, 0.848], [-0.761, 0.960], [-0.732, 0.969], [-0.179, 0.971], [-0.142, 0.623], [-0.436, 0.632], [-0.765, 0.652]]);
  var WIN_F = hub([[-0.119, 0.618], [-0.109, 0.972], [0.262, 0.958], [0.316, 0.941], [0.376, 0.897], [0.557, 0.749], [0.750, 0.622], [0.439, 0.620]]);
  var GUTTER = hub([[-1.040, 0.695], [-0.887, 0.857], [-0.765, 0.978], [-0.720, 1.003], [-0.331, 1.006], [0.008, 0.998], [0.270, 0.987], [0.325, 0.966], [0.453, 0.873], [0.612, 0.748], [0.758, 0.630]]);
  /*ENDOUTLINES*/
  function winPoly(w) { return roundPoly(w, 0.016); }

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
    var a = railAt(0.76), b = railAt(0.58), c = railAt(0.45), IN = 0.052, XT = 0.400, zt = c[1] - IN - 0.012, k;
    /* the glass, inside its bright trim: bottom edge, up the pillar, and across under the roof */
    var ws = [[-0.30, HUB + 0.672], [a[1] - IN + 0.012, HUB + 0.660], [b[1] - IN, b[2]], [c[1] - IN, c[2]]];
    for (k = 4; k >= 0; k--) ws.push([zt * k / 4, capTop(XT, zt * k / 4) - 0.010]);
    ws.push([-0.30, capTop(XT, 0) - 0.010]);
    WS_POLY = roundPoly(ws, 0.035);
    var e = railAt(-1.42), f = railAt(-1.20), g = railAt(-1.03), IR = 0.062, XR = -0.965, zr = g[1] - IR - 0.020;
    var rg = [[-0.30, HUB + 0.742], [e[1] - IR + 0.010, HUB + 0.742], [f[1] - IR, f[2]], [g[1] - IR - 0.008, g[2]]];
    for (k = 4; k >= 0; k--) rg.push([zr * k / 4, capTop(XR, zr * k / 4) - 0.010]);
    rg.push([-0.30, capTop(XR, 0) - 0.010]);
    RG_POLY = roundPoly(rg, 0.035);
    /* the louvres beside the rear window */
    function lv(x0, x1) {
      var p = railAt(x0), q = railAt(x1);
      return [[p[1] - 0.034, p[2]], [p[1] - 0.006, p[2] + 0.004], [q[1] - 0.006, q[2] + 0.004], [q[1] - 0.034, q[2]]];
    }
    LV1 = lv(-1.425, -1.215); LV2 = lv(-1.190, -0.985);
  })();

  var TRIM = '0.013', TRIMC = '0.018';
  /* a drawn line of half-width w that never breaks up into dots when it is thinner than a pixel */
  var LINE = 'float ln(float d, float w){ float a = max(fwidth(d), 1e-5); return clamp((w - abs(d)) / a + 0.5, 0.0, 1.0) * min(1.0, 2.0 * w / a + 0.25); }\n';
  var BACK = '0.62,0.57,0.49';
  var capHead = glslSd('sdWS', WS_POLY) + glslSd('sdRG', RG_POLY) + glslSd('sdL1', LV1) + glslSd('sdL2', LV2) + 'float gD; float gL;\n' + LINE;
  var capCut = '  vec2 gq=vec2(abs(vLoc.z),vLoc.y); gD = vLoc.x>-0.2 ? sdWS(gq) : sdRG(gq); gL = vLoc.x<-0.9 ? min(sdL1(gq),sdL2(gq)) : 1.0;\n';
  var sideHead = glslSd('sdWR', winPoly(WIN_R)) + glslSd('sdWF', winPoly(WIN_F)) + glslLines('dFr', [hub([[-0.150, 0.972], [-0.134, 0.700], [-0.128, 0.618]]), hub([[-1.050, 0.672], [-1.005, 0.720], [-0.885, 0.870], [-0.770, 0.985], [-0.720, 0.991], [-0.110, 0.992], [0.268, 0.976], [0.318, 0.957], [0.450, 0.853], [0.768, 0.618]])]) + 'float gD;\n' + LINE;
  var sideCut = '  gD = min(sdWR(vLoc.xy), sdWF(vLoc.xy)) + ' + TRIM + ';\n';
  var lowHead = glslSd('sdAF', ARCH_F) + glslSd('sdAR', ARCH_R) + glslLines('dSeam', SEAMS) + glslPL('yPin', PIN) + LINE;

  var paintCap = patch(paintMat(), { key: 'pc', coat: COAT, head: capHead, cut: capCut + '  if(gD<' + TRIMC + ') discard;\n',
    color: '  if(gL<0.005){ float st=smoothstep(0.55,0.70,abs(fract(vLoc.x*62.0)*2.0-1.0)); float far=clamp(fwidth(vLoc.x*62.0)*1.6-0.4,0.0,1.0); diffuseColor.rgb = gL<0.0 ? mix(mix(vec3(0.010),vec3(0.42),st),vec3(0.13),far) : vec3(0.62); }\n',
    back: BACK });
  var chromeCap = mirror(patch(chromeMat(), { key: 'cc', head: capHead, cut: capCut + '  if(gD<0.0||gD>=' + TRIMC + ') discard;\n' }));
  var glassCap = patch(glassMat(), { key: 'gc', glass: true, head: capHead, cut: capCut + '  if(gD>=0.0) discard;\n',
    color: '  float ge=smoothstep(-0.016,-0.012,gD); diffuseColor.rgb=mix(diffuseColor.rgb,vec3(0.006),ge); diffuseColor.a=mix(diffuseColor.a,1.0,ge);\n' });
  var paintSide = patch(paintMat(), { key: 'ps', coat: COAT, head: sideHead, cut: sideCut + '  if(gD<' + TRIM + ') discard;\n',
    color: '  { float az=abs(vLoc.z); vec3 gap=vec3(0.03,0.012,0.006);\n' +
           /* bonnet and boot shut lines, the panel gaps round the door frames */
           '    float zb=0.641; float l=0.0;\n' +
           '    if(vLoc.x>0.955&&vLoc.x<2.3) l=max(l,ln(az-zb,0.0022));\n' +
           '    if(vLoc.x>0.9&&vLoc.x<1.1&&az<zb) l=max(l,ln(vLoc.x-0.955-0.05*(1.0-az*az/0.45),0.0018));\n' +
           '    if(vLoc.x>0.80&&vLoc.x<0.965) l=max(l,ln(az-0.641-(0.965-vLoc.x)*0.42,0.0018));\n' +
           '    if(vLoc.x<-1.500) l=max(l,ln(az-0.672,0.0022));\n' +
           '    if(vLoc.y>' + f4(HUB + 0.66) + '||vLoc.x>-1.06) if(vLoc.x<0.80&&vLoc.x>-1.06) l=max(l,ln(dFr(vLoc.xy),0.0024));\n' +
           '    diffuseColor.rgb=mix(diffuseColor.rgb,gap,l*0.92);\n' +
           /* air slots at the back of the bonnet */
           '    if(vLoc.x>0.895&&vLoc.x<0.935&&az>0.20&&az<0.54){ float u=fract((az-(vLoc.x-0.915)*0.5)*46.0); float sl=smoothstep(0.30,0.38,u)*(1.0-smoothstep(0.80,0.88,u)); diffuseColor.rgb=mix(diffuseColor.rgb,vec3(0.02),mix(sl,0.5,clamp(fwidth(az*46.0)*1.5-0.3,0.0,1.0))); }\n' +
           '  }\n',
    back: BACK });
  var chromeSide = mirror(patch(chromeMat(), { key: 'cs', head: sideHead, cut: sideCut + '  if(gD<0.0||gD>=' + TRIM + ') discard;\n' }));
  var glassSide = patch(glassMat(), { key: 'gs', glass: true, head: sideHead, cut: sideCut + '  if(gD>=0.0) discard;\n',
    color: '  { float ge=smoothstep(-0.010,-0.007,gD);\n' +
           '    vec2 qa=vec2(-0.652,' + f4(HUB + 0.642) + '); vec2 qb=vec2(-0.635,' + f4(HUB + 0.970) + '); vec2 qe=qb-qa; vec2 qw=vLoc.xy-qa;\n' +
           '    float qd=length(qw-qe*clamp(dot(qw,qe)/dot(qe,qe),0.0,1.0)); ge=max(ge,1.0-smoothstep(0.009,0.011,qd));\n' +
           '    diffuseColor.rgb=mix(diffuseColor.rgb,vec3(0.006),ge); diffuseColor.a=mix(diffuseColor.a,1.0,ge); }\n' });
  var paintLow = patch(paintMat(), { key: 'pl', coat: COAT, head: lowHead, cut: '  if(sdAF(vLoc.xy)<0.0||sdAR(vLoc.xy)<0.0) discard;\n',
    color: '  { diffuseColor.rgb=mix(diffuseColor.rgb,vec3(0.03,0.012,0.006),ln(dSeam(vLoc.xy),0.0024)*0.92);\n' +
           /* gold pinstripe: a thin line over a thicker one, cut off at an angle at the front */
           '    float yp=vLoc.y-yPin(vLoc.x); float pe=step(-1.99,vLoc.x)*step(vLoc.x+yp*2.2,1.955);\n' +
           '    float pl=max(ln(yp-0.0068,0.0016),ln(yp+0.0022,0.0046))*pe;\n' +
           '    diffuseColor.rgb=mix(diffuseColor.rgb,vec3(0.70,0.36,0.045),pl);\n' +
           /* the pressed hollow round the vent behind the front wheel, and the finger hollows under the door handles */
           '    vec2 q=vec2(vLoc.x-0.980-(vLoc.y-' + f4(HUB + 0.228) + ')*0.32,vLoc.y-' + f4(HUB + 0.228) + '); float hv=step(abs(q.x+0.012),0.056)*step(abs(q.y),0.064);\n' +
           '    diffuseColor.rgb*=1.0-0.16*hv*(1.0-smoothstep(-0.064,0.05,q.x));\n' +
           '    diffuseColor.rgb=mix(diffuseColor.rgb,vec3(0.05,0.02,0.01),hv*0.55*max(ln(abs(q.y)-0.0625,0.0014),0.0));\n' +
           '    vec2 h1=(vLoc.xy-vec2(0.043,' + f4(HUB + 0.532) + '))/vec2(0.066,0.040); vec2 h2=(vLoc.xy-vec2(-0.861,' + f4(HUB + 0.556) + '))/vec2(0.066,0.040);\n' +
           '    float hd=min(dot(h1,h1)+step(0.0,h1.y)*9.0,dot(h2,h2)+step(0.0,h2.y)*9.0); diffuseColor.rgb*=1.0-0.30*(1.0-smoothstep(0.80,1.0,hd)); }\n',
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
  add(endCap(0, false), capPaint);

  /* a surface through rows of points (each row a list of [x, y, z] of the same length) */
  function loft(rows, mat, o) {
    var n = rows[0].length, pos = [], uv = [], idx = [], i, j;
    rows.forEach(function (r, a) { r.forEach(function (p, b) { pos.push(p[0], p[1], p[2]); uv.push(b / (n - 1), a / (rows.length - 1)); }); });
    for (i = 0; i < rows.length - 1; i++) for (j = 0; j < n - 1; j++) { var a = i * n + j, b = a + 1, c = a + n, d = c + 1; idx.push(a, c, b, b, c, d); }
    var g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setIndex(idx); g.computeVertexNormals();
    mat.side = THREE.DoubleSide;
    return add(g, mat, o || { noShadow: true });
  }
  /* loft for one side, mirrored for the other */
  function loftBoth(fn, mat, o) { [1, -1].forEach(function (s) { loft(fn(s), typeof mat === 'function' ? mat(s) : mat, o); }); }
  function lerp(a, b, t) { return a + (b - a) * t; }

  /* aprons under the bumpers: they start from the edge of the wing and roll round to the front (or back) */
  function apron(end, y0c, y1, zf, xfBot, xfTop, bow) {
    var g = GRID[end > 0 ? GRID.length - 1 : 0], xe = end > 0 ? X_NOSE : X_TAIL, b = yB(xe) + 0.0005, rows = [], k, j, i;
    for (k = 0; k <= 6; k++) {
      var t = k / 6, y = lerp(b, y1, t), zs = sideZ(xe, y), xs = warpX(xe, y, zs), xf = lerp(xfBot, xfTop, Math.pow(t, 0.8)), half = [];
      for (j = 0; j <= 8; j++) { var a = j / 8 * Math.PI / 2; half.push([xs + (xf - xs) * Math.sin(a), y - (b - y0c) * 0.55 * (1 - t) * (1 - Math.cos(a)), zs - (zs - zf) * (1 - Math.cos(a))]); }
      for (j = 1; j <= 6; j++) { var z = zf * (1 - j / 6), w = 1 - Math.pow(z / zf, 2); half.push([xf + end * bow * w, y - (b - y0c) * (0.55 + 0.45 * w) * (1 - t), z]); }
      rows.push(half.concat(half.slice(0, -1).reverse().map(function (p) { return [p[0], p[1], -p[2]]; })));
    }
    /* the bottom edge turns under */
    rows.unshift(rows[0].map(function (p) { return [p[0] - end * 0.030, p[1] + 0.004, p[2] * 0.97]; }));
    loft(rows, capPaint, {});
  }
  apron(1, HUB - 0.026, HUB + 0.200, 0.560, 1.964, 1.985, 0.012);
  apron(-1, HUB + 0.080, HUB + 0.210, 0.560, -1.966, -2.050, 0.012);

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
    rod(0.022, [-0.4, 0.265, 0.25], [-0.86, 0.275, 0.33]); rod(0.022, [-0.86, 0.275, 0.33], [-1.40, 0.355, 0.40]); rod(0.022, [-1.40, 0.355, 0.40], [-1.60, 0.320, 0.50]);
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
  var RUB = [[-2.032, -1.002], [-0.985, -0.119], [-0.097, 0.868], [0.884, 1.207], [1.657, 2.140]];
  /*ENDSTRIPS*/
  [1, -1].forEach(function (sgn) {
    RUB.forEach(function (s) {
      sideRibbon(function (x) { return yM(x) - 0.002; }, 0.015, s[0], s[1], rubber, 0.008, sgn);
      sideRibbon(function (x) { return yM(x) + 0.0085; }, 0.007, s[0], s[1], chrome, 0.0085, sgn);
      sideRibbon(function (x) { return yM(x) - 0.0105; }, 0.003, s[0], s[1], chrome, 0.0085, sgn);
    });
    /* bright strip along the sill */
    sideRibbon(function (x) { return HUB + 0.004 - (x + 0.69) * 0.0050; }, 0.019, -0.692, 0.985, chrome, 0.009, sgn, 4);
    /* rolled lips round the wheel arches */
    [[ARCH_F, AX_F], [ARCH_R, AX_R]].forEach(function (a) {
      var pts = [];
      a[0].forEach(function (p) { if (p[1] > yB(p[0]) + 0.004) pts.push(new THREE.Vector3(p[0], p[1] + 0.001, sgn * (sideZ(p[0], p[1]) - 0.0035))); });
      add(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 70, 0.0055, 6, false), capPaint, { noShadow: true });
    });
    /* rain gutter: a bright line over the doors and down both pillars */
    var gp = roundPoly(GUTTER, 0.03).slice(5, -5).map(function (p) {
      var x = clamp(p[0], -1.05, 0.80), z = zG(x) - (p[1] - yS(x)) / TUM; return new THREE.Vector3(p[0], p[1], sgn * (z + 0.004));
    });
    add(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(gp, false, 'catmullrom', 0.1), 90, 0.0058, 6, false), chrome, { noShadow: true });
  });

  /* ==========================================================
     NOSE
     ========================================================== */
  /* a panel lying on the nose or the tail; edges that would reach past the corner stop `inset` short of it instead */
  function facePatch(end, z0, z1, y0, y1, off, mat, inset) {
    var xe = end > 0 ? X_NOSE : X_TAIL, nz = Math.max(2, Math.round(Math.abs(z1 - z0) / 0.05)), ny = 3, pos = [], idx = [], uvs = [], i, j;
    for (i = 0; i <= nz; i++) for (j = 0; j <= ny; j++) {
      var y = y0 + (y1 - y0) * j / ny, zl = sideZ(xe, clamp(y, yB(xe), yS(xe))) - (inset || 0.006), z = lerp(clamp(z0, -zl, zl), clamp(z1, -zl, zl), i / nz);
      pos.push(warpX(xe, y, z) + end * off, y, z);
      uvs.push(i / nz, j / ny);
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
  /* A picture drawn by the page. When the graphics card is reset (the computer sleeps, a driver restarts), the browser hands
     back empty canvases, and the lamps, plates, grille and seats would turn black. So the canvas is asked for in ordinary
     memory (willReadFrequently), and the drawing is kept so that it can be done again: PICTURES are redrawn after a reset. */
  var PICTURES = [];
  function canvasTex(w, h, draw) {
    var c = document.createElement('canvas'), g = c.getContext('2d', { willReadFrequently: true });
    var t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
    t.redraw = function () { c.width = w; c.height = h; draw(g, w, h); t.needsUpdate = true; };
    c.addEventListener('contextrestored', t.redraw);
    t.redraw(); PICTURES.push(t); return t;
  }
  /* the grille: wide flat honeycomb bars with the orange body showing dimly behind them */
  function hexTexture(wM, hM) {
    return canvasTex(2048, 384, function (g, W, H) {
      var k = W / wM, ky = H / hM, px = 0.036, ph = 0.0205, fl = 0.0125;
      g.fillStyle = '#060505'; g.fillRect(0, 0, W, H);
      var gr = g.createLinearGradient(0, 0, W, 0);
      [[0, '#1c0805'], [0.10, '#451409'], [0.30, '#2d0d07'], [0.38, '#0b0505'], [0.62, '#0b0505'], [0.72, '#2d0d07'], [0.90, '#451409'], [1, '#1c0805']].forEach(function (c) { gr.addColorStop(c[0], c[1]); });
      g.fillStyle = gr; for (var r = 0; r < 12; r++) g.fillRect(0, r * H / 12, W, H / 12 * 0.72);
      function net(dy, style, lw) {
        g.strokeStyle = style; g.lineWidth = lw; g.beginPath();
        for (var i = -1; i * px < wM + px; i++) for (var j = -1; j * ph < hM + ph; j++) {
          var cx = i * px, cy = j * ph + (i & 1 ? ph / 2 : 0);
          g.moveTo((cx - fl) * k, (cy - ph / 2) * ky + dy); g.lineTo((cx + fl) * k, (cy - ph / 2) * ky + dy); g.lineTo((cx + px - fl) * k, cy * ky + dy); g.lineTo((cx + fl) * k, (cy + ph / 2) * ky + dy);
        }
        g.stroke();
      }
      net(3, '#000000', 13); net(0, '#26282a', 9); net(-3, '#5b5f63', 2.2);
    });
  }
  /* the sheet of photographed parts; plain grey until the picture has been unpacked */
  var SHEET = null;
  function photoSheet() {
    if (SHEET) return SHEET;
    var im = new Image();
    SHEET = canvasTex(1024, 768, function (g) {
      if (!im.complete || !im.naturalWidth) { g.fillStyle = '#8d9499'; g.fillRect(0, 0, 1024, 768); return; }
      var P = CELL.plate, r = 26, x0 = P[0], y0 = P[1], x1 = x0 + P[2], y1 = y0 + P[3];
      g.save(); g.beginPath(); g.rect(0, 0, 1024, P[1]);
      g.moveTo(x0 + r, y0); g.arcTo(x1, y0, x1, y1, r); g.arcTo(x1, y1, x0, y1, r); g.arcTo(x0, y1, x0, y0, r); g.arcTo(x0, y0, x1, y0, r); g.closePath(); g.clip();
      g.drawImage(im, 0, 0, 1024, 768); g.restore();
    });
    im.onload = SHEET.redraw; im.src = PHOTO; return SHEET;
  }
  function lensTexture() { return photoSheet(); }
  /* point a mesh's 0..1 texture coordinates at one piece of the sheet, trimmed by a hair so the neighbours don't bleed in */
  function onSheet(geo, c, u0, v0, u1, v1) {
    var uv = geo.attributes.uv, e = 2;
    if (u0 === undefined) { u0 = 0; v0 = 0; u1 = 1; v1 = 1; }
    for (var i = 0; i < uv.count; i++) {
      var u = u0 + (u1 - u0) * uv.getX(i), v = v0 + (v1 - v0) * uv.getY(i);
      uv.setXY(i, (c[0] + e + (c[2] - 2 * e) * u) / 1024, 1 - (c[1] + e + (c[3] - 2 * e) * (1 - v)) / 768);
    }
    return geo;
  }
  function photoPart(em) { return new THREE.MeshStandardMaterial({ map: photoSheet(), emissiveMap: photoSheet(), emissive: C(em || '#000000'), roughness: 0.22, metalness: 0, envMapIntensity: 0.55, side: THREE.DoubleSide }); }

  /*NOSE*/
  /* everything on the face is set out from the hub height, in plan from the photos:
     the bonnet lip overhangs, the grille strip sits 30 mm behind it and the lamps stand in deep bright rings under it */
  var stripX = curve([[0, 2.118], [0.10, 2.116], [0.25, 2.105], [0.37, 2.090], [0.50, 2.075], [0.70, 2.052]]);
  var backX = curve([[0, 2.078], [0.34, 2.050], [0.60, 2.018], [0.69, 1.990], [0.745, 1.940]]);
  var LAMP = [{ z: 0.425, x: 2.094 }, { z: 0.597, x: 2.079 }], LAMP_Y = HUB + 0.373, RING_R = 0.0785;
  var LENSQ = { ti: [2.088, 0.430, 0.683], to: [2.012, 0.424, 0.728], bo: [1.970, 0.316, 0.757], bi: [2.046, 0.309, 0.703] };
  /*ENDNOSE*/
  /* front bumper: plan of its leading edge, and its section as [how far back, height] */
  var bumpX = curve([[0, 2.197], [0.15, 2.190], [0.29, 2.178], [0.43, 2.160], [0.54, 2.144], [0.64, 2.127], [0.70, 2.115]]);
  var bumpS = curve([[0.166, 0.040], [0.172, 0.032], [0.220, 0.013], [0.262, 0.0015], [0.271, 0.000]]);
  (function () {
    var zs = [], i, n = 56, H = HUB;
    for (i = 0; i <= n; i++) zs.push(-1 + 2 * i / n);
    function across(w, f) { return zs.map(function (u) { var z = u * (f.w || w), p = f(Math.abs(z)); return [p[0], H + p[1], z]; }); }
    function rows(w, fs, mat, o) { return loft(fs.map(function (f) { return across(w, f); }), mat, o); }
    /* the dark box behind the grille: back wall, roof under the bonnet lip, floor */
    var faceBlack = new THREE.MeshStandardMaterial({ color: C('#08090a'), roughness: 0.75, metalness: 0 });
    var wall = function (z) { return [backX(z) + 0.004, 0.448 - 0.012 * z]; }, roof = function (z) { return [Math.min(lipX(z), 2.106) - 0.02, 0.447 - 0.012 * z]; }; wall.w = 0.700; roof.w = 0.690;
    rows(0.735, [function (z) { return [backX(z), 0.170]; }, function (z) { return [backX(z), 0.300]; }, wall, roof], faceBlack);
    /* honeycomb between the lamps */
    var hexMat = new THREE.MeshStandardMaterial({ map: hexTexture(0.70, 0.142), roughness: 0.62, metalness: 0.15 });
    rows(0.350, [function (z) { return [stripX(z) - 0.024, 0.312]; }, function (z) { return [stripX(z) - 0.017, 0.454]; }], hexMat);
    /* white strip along the bottom of it, running behind the lamps */
    var stripMat = new THREE.MeshStandardMaterial({ color: C('#aeb2b5'), roughness: 0.35, metalness: 0.45 });
    function lay(z) { return stripX(z) - 0.014 * sstep(0.30, 0.38, z); }
    rows(0.688, [function (z) { return [lay(z) - 0.03, 0.320]; }, function (z) { return [lay(z), 0.3185]; }, function (z) { return [lay(z) + 0.002, 0.312]; }, function (z) { return [lay(z), 0.306]; }], stripMat);
    /* satin black panel rolling down from the strip to the back of the bumper */
    rows(0.700, [function (z) { return [lay(z) - 0.004, 0.306]; }, function (z) { return [lay(z) + 0.006, 0.301]; }, function (z) { return [lay(z) + 0.013, 0.292]; }, function (z) { return [stripX(z) + 0.018, 0.276]; }], faceBlack);
    /* bright strip along the bonnet lip, and one across each wing over the corner lamp */
    function lipY(z) { return 0.4675 - 0.0130 * Math.pow(z / 0.65, 1.5); }
    rows(0.647, [[-0.015, 0.0088], [0.001, 0.0080], [0.006, 0.0030], [0.005, -0.0045], [-0.001, -0.0075], [-0.018, -0.0078]].map(function (s) { return function (z) { return [lipX(z) + s[0], lipY(z) + s[1]]; }; }), chrome);

    /* corner lamps: the owner's right one has yellowed all over; the left is still clear over amber */
    var cornerMat = photoPart('#151515');
    var N = new THREE.Vector3(0.62, 0.04, 0.78).normalize(), CC = [2.022, 0.370, 0.706];
    [1, -1].forEach(function (s) {
      var path = [[2.110, 0.4550, 0.642], [2.082, 0.4530, 0.676], [2.052, 0.4500, 0.699], [2.028, 0.4450, 0.716], [2.013, 0.4360, 0.7265], [2.004, 0.4200, 0.7360], [1.990, 0.3900, 0.7460], [1.972, 0.3500, 0.7570], [1.957, 0.3160, 0.7660], [1.953, 0.3040, 0.7670], [1.962, 0.2965, 0.7640], [2.010, 0.2935, 0.7400], [2.095, 0.2920, 0.6930]];
      function at(p, inw, out) {
        var d = new THREE.Vector3(CC[0] - p[0], CC[1] - p[1], CC[2] - p[2]); d.addScaledVector(N, -d.dot(N)).normalize();
        /* on the top edge the frame thins toward the bonnet, where it is just a strip */
        var v = new THREE.Vector3(p[0], p[1], p[2]).addScaledVector(d, inw).addScaledVector(N, out); return [v.x, H + v.y, s * v.z];
      }
      loft([[0, -0.016], [0, 0.002], [0.004, 0.0055], [0.010, 0.0055], [0.014, 0.001], [0.0145, -0.012]].map(function (q) { return path.map(function (p) { return at(p, q[0], q[1]); }); }), chrome);
      loft([[0.0145, -0.002], [0.030, -0.004]].map(function (q) { return path.slice(2).map(function (p) { return at(p, q[0], q[1]); }); }), blackSatin);
      var R = [], a, b, Q = LENSQ;
      for (a = 0; a <= 6; a++) { var r = []; for (b = 0; b <= 6; b++) {
        var u = b / 6, v = 1 - a / 6, p = [0, 1, 2].map(function (k) { return lerp(lerp(Q.ti[k], Q.to[k], u), lerp(Q.bi[k], Q.bo[k], u), 1 - v); });
        var bulge = 0.004 + 0.009 * (1 - Math.pow(2 * u - 1, 4)) * (1 - Math.pow(2 * v - 1, 6));
        r.push([p[0] + N.x * bulge, H + p[1], s * (p[2] + N.z * bulge)]);
      } R.push(r); }
      onSheet(loft(R.reverse(), cornerMat).geometry, s > 0 ? CELL.cornerR : CELL.cornerL);
      /* the black foot the lamp stands on */
      loft([[0.292, 0.0], [0.280, -0.004], [0.268, -0.006]].map(function (q) { return [[1.945, 0.7640], [1.962, 0.7600], [2.008, 0.7370], [2.090, 0.6900], [2.092, 0.655]].map(function (p) { return [p[0] + q[1], H + q[0], s * p[1]]; }); }), blackSatin);
    });

    /* headlamps. Each is a sealed beam standing 30 mm back inside its own bright ring */
    var lensMat = new THREE.MeshStandardMaterial({ map: lensTexture(), roughness: 0.10, metalness: 0.0, envMapIntensity: 0.9 });
    lensMat.emissiveMap = lensMat.map;
    function turned(prof, seg) { var g = new THREE.LatheGeometry(prof.map(function (p) { return new THREE.Vector2(p[0], p[1]); }), seg || 40); g.rotateZ(-Math.PI / 2); return g; }
    var ringGeo = turned([[RING_R - 0.0010, -0.052], [RING_R, -0.004], [RING_R - 0.0006, -0.0008], [RING_R - 0.0020, 0.0], [RING_R - 0.0034, -0.0016], [RING_R - 0.0042, -0.0065]], 48);
    /* the inside of the ring sees mostly the black behind it */
    var throatGeo = turned([[RING_R - 0.0042, -0.0065], [RING_R - 0.0056, -0.018], [RING_R - 0.0070, -0.030]], 48), throat = mirror(new THREE.MeshStandardMaterial({ color: C('#6d7276'), metalness: 0.9, roughness: 0.30, side: THREE.DoubleSide }));
    var rimGeo = turned([[0.0712, -0.044], [0.0712, -0.028], [0.0700, -0.0245], [0.0682, -0.0240], [0.0668, -0.0265], [0.0662, -0.034]], 40);
    var wellGeo = new THREE.CircleGeometry(RING_R - 0.002, 32); wellGeo.rotateY(Math.PI / 2); wellGeo.translate(-0.036, 0, 0);
    var cap = [], CR = 0.125, AP = 0.0668, ap = Math.asin(AP / CR);
    for (i = 0; i <= 8; i++) { var an = ap * (1 - i / 8); cap.push([Math.max(CR * Math.sin(an), 1e-4), CR * Math.cos(an) - CR * Math.cos(ap) - 0.0300]); }
    function lensGeo(k) {
      var g = turned(cap, 40), lp = g.attributes.position, lu = g.attributes.uv;
      for (var q = 0; q < lp.count; q++) lu.setXY(q, 0.5 - lp.getZ(q) / AP / 2.04, 0.5 + lp.getY(q) / AP / 2.04);
      return onSheet(g, [CELL.beam[0] + k * CELL.beam[2], CELL.beam[1], CELL.beam[2], CELL.beam[3]]);
    }
    [1, -1].forEach(function (s) {
      LAMP.forEach(function (L, k) {
        [[ringGeo, chrome], [throatGeo, throat], [wellGeo, dark], [rimGeo, chrome], [lensGeo(s > 0 ? 1 - k : 2 + k), lensMat]].forEach(function (q) { add(q[0], q[1], { noShadow: true }).position.set(L.x, LAMP_Y, s * L.z); });
      });
    });
  })();

  /* ==========================================================
     BUMPERS
     ========================================================== */
  /*BUMPERS*/
  /* plan of the leading edge, section as [distance back, height] from the top rear edge round to the bottom, half-width of
     the bright bar, and the rubber end: its plan at the top, and how far its bottom edge is drawn in */
  var BF = { end: 1, x: bumpX, bar: 0.700, sec: [[0.092, 0.283], [0.018, 0.2815], [0.006, 0.278], [0.0005, 0.271], [0.0015, 0.262], [0.013, 0.220], [0.032, 0.172], [0.037, 0.167], [0.055, 0.167]],
             cap: [[2.117, 0.699], [2.110, 0.722], [2.097, 0.745], [2.076, 0.765], [2.048, 0.777], [2.010, 0.778], [1.975, 0.771], [1.935, 0.760]], drawIn: 0.036, slant: 0.028, y0: 0.152, y1: 0.281 };
  var BR = { end: -1, x: curve([[0, -2.152], [0.30, -2.144], [0.50, -2.124], [0.70, -2.098]]), bar: 0.700, sec: [[0.085, 0.336], [0.020, 0.335], [0.007, 0.332], [0.001, 0.324], [0.002, 0.314], [0.026, 0.262], [0.062, 0.200], [0.068, 0.192], [0.085, 0.191]],
             cap: [[-2.100, 0.699], [-2.093, 0.728], [-2.077, 0.758], [-2.050, 0.785], [-2.012, 0.803], [-1.965, 0.811], [-1.914, 0.812]], drawIn: 0.030, slant: 0.045, y0: 0.178, y1: 0.335 };
  /*ENDBUMPERS*/
  var capRubber = new THREE.MeshStandardMaterial({ color: C('#1d1f21'), roughness: 0.58, metalness: 0.05, side: THREE.DoubleSide });
  function bumper(B) {
    var n = 48, i, e = B.end, zs = [];
    for (i = 0; i <= n; i++) zs.push(-B.bar + 2 * B.bar * i / n);
    var bar = B.sec.map(function (q) { return zs.map(function (z) { return [B.x(Math.abs(z)) - e * q[0], HUB + q[1], z]; }); });
    loft(bar, chrome, {});
    /* rubber ends: the section leans in toward the bottom, and the back edge slants */
    [1, -1].forEach(function (s) {
      var c = B.cap, prof = [[0.055, 1], [0.012, 1], [0.004, 0.975], [0, 0.90], [0.004, 0.62], [0.35, 0.30], [0.80, 0.06], [1.0, 0.0], [2.2, 0.0]];
      var R = prof.map(function (q, qi) {
        return c.map(function (p, k) {
          var a = c[Math.max(0, k - 1)], b = c[Math.min(c.length - 1, k + 1)], tx = b[0] - a[0], tz = b[1] - a[1], l = Math.hypot(tx, tz), nx = -tz / l * -e, nz = tx / l * -e;
          if (nz < 0) nz = -nz; if (nx * e < 0) nx = -nx;
          var t = k / (c.length - 1), h = 1 - q[1], inn = qi < 5 ? q[0] : q[0] * lerp(Math.min(B.drawIn, 0.036), B.drawIn, t);
          return [p[0] - nx * inn - e * B.slant * h * t * 0.9, HUB + lerp(B.y0, B.y1, q[1]), s * (p[1] - nz * inn)];
        });
      });
      loft(R, capRubber, {});
      /* close the back end */
      var back = R.map(function (r) { return r[r.length - 1]; });
      loft([back, back.map(function (p) { return [p[0], p[1], p[2] - s * 0.03]; })], capRubber);
    });
  }
  bumper(BF); bumper(BR);
  (function () {
    /* the flat top of the front bar is a mirror: it shows the black panel and the lamps standing over it */
    var top = canvasTex(1024, 64, function (g) {
      var gr = g.createLinearGradient(0, 64, 0, 0); gr.addColorStop(0, '#08090a'); gr.addColorStop(0.55, '#141618'); gr.addColorStop(0.8, '#4b5054'); gr.addColorStop(1, '#dfe5e9');
      g.fillStyle = gr; g.fillRect(0, 0, 1024, 64);
      [0.425, 0.597, -0.425, -0.597].forEach(function (z) {
        var x = 512 + z / 0.7 * 512; g.fillStyle = '#e9eef0'; g.beginPath(); g.ellipse(x, 44, 57, 20, 0, 0, Math.PI * 2); g.fill();
        g.fillStyle = '#101214'; g.beginPath(); g.ellipse(x, 45, 54, 18, 0, 0, Math.PI * 2); g.fill();
        g.fillStyle = '#aab4ba'; g.beginPath(); g.ellipse(x, 47, 47, 14, 0, 0, Math.PI * 2); g.fill();
        for (var q = -44; q < 44; q += 6) { g.fillStyle = 'rgba(40,48,54,0.35)'; g.fillRect(x + q, 34, 2, 26); }
      });
    });
    var zs = [], i; for (i = 0; i <= 40; i++) zs.push(-0.698 + 1.396 * i / 40);
    loft([[0.014, 0.2822], [0.088, 0.2842]].map(function (q) { return zs.map(function (z) { return [bumpX(Math.abs(z)) - q[0], HUB + q[1], z]; }); }), new THREE.MeshStandardMaterial({ map: top, roughness: 0.22, metalness: 0.2, envMapIntensity: 0.7 }));
    top.flipY = true;
    /* indicators let into the bar, and its bolts */
    function face(z0, z1, y0, y1, off, mat) {
      var R = [], a, b; for (a = 0; a <= 3; a++) { var r = []; for (b = 0; b <= 6; b++) { var y = lerp(y0, y1, a / 3), z = lerp(z0, z1, b / 6); r.push([bumpX(Math.abs(z)) - bumpS(y) + off, HUB + y, z]); } R.push(r); }
      return loft(R, mat);
    }
    var cornerLamp = photoPart('#151515');
    [1, -1].forEach(function (s) {
      face(s * 0.466, s * 0.626, 0.174, 0.2365, 0.0015, chrome); onSheet(face(s * 0.468, s * 0.624, 0.176, 0.2345, 0.0030, cornerLamp).geometry, s > 0 ? CELL.indR : CELL.indL);
      [[0.678, 0.186], [0.330, 0.196]].forEach(function (q) { var b = add(new THREE.SphereGeometry(0.0075, 10, 6), chrome, { noShadow: true }); b.scale.x = 0.45; b.position.set(bumpX(q[0]) - bumpS(q[1]) + 0.001, HUB + q[1], s * q[0]); });
      [[0.690, 0.205], [0.520, 0.212]].forEach(function (q) { var b = add(new THREE.SphereGeometry(0.0075, 10, 6), chrome, { noShadow: true }); b.scale.x = 0.45; b.position.set(BR.x(q[0]) + 0.056, HUB + q[1], s * q[0]); });
    });
  })();

  /* ---------- number plates (photographed) ---------- */
  var plateMat = new THREE.MeshStandardMaterial({ map: photoSheet(), roughness: 0.5, metalness: 0.05, alphaTest: 0.5 }), plateGeo = onSheet(new THREE.PlaneGeometry(0.368, 0.126), CELL.plate);
  (function () {
    var fp = add(plateGeo, plateMat, { noShadow: true });
    fp.rotation.order = 'YXZ'; fp.position.set(2.194, HUB + 0.157, 0); fp.rotation.set(0.10, Math.PI / 2, 0);
    var pb = add(new THREE.PlaneGeometry(0.368, 0.126), blackSatin, { noShadow: true }); pb.rotation.order = 'YXZ'; pb.position.set(2.192, HUB + 0.157, 0); pb.rotation.set(-0.10, -Math.PI / 2, 0);
    var br = add(new THREE.BoxGeometry(0.010, 0.020, 0.36), new THREE.MeshStandardMaterial({ color: C('#54504c'), roughness: 0.45, metalness: 0.6 }), { noShadow: true }); br.position.set(2.188, HUB + 0.226, 0);
  })();

  /* ==========================================================
     TAIL
     ========================================================== */
  /*TAIL*/
  var TL = { y0: HUB + 0.408, y1: HUB + 0.530, z0: 0.332, z1: 0.850, ySplit: HUB + 0.462, zClear: 0.432, panelZ: 0.314, panelY0: HUB + 0.332, panelY1: HUB + 0.545, plateY: HUB + 0.420 };
  /*ENDTAIL*/
  (function () {
    /* the red row is its own material, so the simulator can light it up */
    var red = redLens, low = photoPart('#101010'), SP = 0.462;
    red.map = red.emissiveMap = photoSheet(); red.color.set('#ffffff'); red.envMapIntensity = 0.55;
    var bz = new THREE.MeshStandardMaterial({ color: C('#1b1c1e'), roughness: 0.5, metalness: 0.2 });
    [1, -1].forEach(function (s) {
      /* bright frame, black inner line, then the lenses in two rows */
      facePatch(-1, s * (TL.z0 - 0.012), s * (TL.z1 + 0.010), TL.y0 - 0.012, TL.y1 + 0.012, 0.006, chrome, 0.001);
      facePatch(-1, s * (TL.z0 - 0.003), s * (TL.z1 + 0.003), TL.y0 - 0.003, TL.y1 + 0.003, 0.0075, bz, 0.007);
      onSheet(facePatch(-1, s * TL.z0, s * TL.z1, TL.ySplit + 0.002, TL.y1, 0.013, red, 0.010).geometry, CELL.tail, 0, SP + 0.02, 1, 1);
      onSheet(facePatch(-1, s * TL.z0, s * TL.z1, TL.y0, TL.ySplit - 0.002, 0.013, low, 0.010).geometry, CELL.tail, 0, 0, 1, SP - 0.03);
      facePatch(-1, s * TL.z0, s * TL.z1, TL.ySplit - 0.0025, TL.ySplit + 0.0025, 0.014, chrome, 0.008);
      /* the end of the lamp wraps a little way round the corner */
      sideRibbon(function () { return (TL.y0 + TL.y1) / 2; }, TL.y1 - TL.y0 + 0.022, X_TAIL - 0.007, X_TAIL + 0.005, chrome, 0.004, s, 6);
    });
    /* brushed panel with its lower corners cut off, and the bright garnish over it */
    function panel(zt, zb, yc, yb, off, mat) {
      var R = [], a, b; for (a = 0; a <= 8; a++) { var y = lerp(TL.panelY1, yb, a / 8), w = y > yc ? zt : lerp(zt, zb, (yc - y) / (yc - yb)), r = []; for (b = 0; b <= 12; b++) { var z = lerp(-w, w, b / 12); r.push([warpX(X_TAIL, y, z) - off, y, z]); } R.push(r); }
      loft(R, mat);
    }
    panel(TL.panelZ + 0.006, 0.284, HUB + 0.376, TL.panelY0 - 0.006, 0.005, chrome); panel(TL.panelZ, 0.279, HUB + 0.378, TL.panelY0, 0.0065, satinAl);
    facePatch(-1, -TL.panelZ, TL.panelZ, HUB + 0.518, TL.panelY1, 0.010, chrome); facePatch(-1, -TL.panelZ + 0.006, TL.panelZ - 0.006, HUB + 0.524, HUB + 0.539, 0.012, bz);
    onFace(plateGeo, plateMat, -1, 0, TL.plateY, 0.014);
    /* dark gap under the boot lid */
    facePatch(-1, -0.672, 0.672, TL.y1 + 0.0135, TL.y1 + 0.0185, 0.004, bz);
    /* SIGMA in black letters, GL in bright outline */
    var t = canvasTex(1024, 128, function (g) {
      g.clearRect(0, 0, 1024, 128); g.textBaseline = 'middle';
      g.fillStyle = '#26282a'; g.font = 'bold 108px Arial, sans-serif'; g.save(); g.scale(500 / g.measureText('SIGMA').width, 1); g.fillText('SIGMA', 4, 68); g.restore();
      function gl(style, w) { g.strokeStyle = style; g.lineWidth = w; g.lineJoin = 'round'; g.beginPath(); g.moveTo(742, 26); g.lineTo(588, 26); g.quadraticCurveTo(562, 26, 562, 52); g.lineTo(562, 80); g.quadraticCurveTo(562, 104, 588, 104); g.lineTo(734, 104); g.lineTo(734, 66); g.lineTo(664, 66); g.moveTo(800, 22); g.lineTo(800, 104); g.lineTo(990, 104); g.stroke(); }
      gl('#e9edf0', 36); gl('#5b6064', 12);
    });
    onFace(new THREE.PlaneGeometry(0.182, 0.026), new THREE.MeshStandardMaterial({ map: t, transparent: true, metalness: 0.35, roughness: 0.35, depthWrite: false }), -1, 0.519, HUB + 0.5765, 0.003);
    /* tailpipe */
    var ex = add(new THREE.CylinderGeometry(0.024, 0.024, 0.40, 16, 1, true), new THREE.MeshStandardMaterial({ color: C('#3b3b3b'), metalness: 0.8, roughness: 0.5, side: THREE.DoubleSide }));
    ex.rotation.z = Math.PI / 2; ex.position.set(-1.79, HUB + 0.034, 0.50);
  })();

  /* ==========================================================
     SIDE DETAILS
     ========================================================== */
  /*SIDEDETAIL*/
  var HANDLES = [[-0.861, HUB + 0.567], [0.043, HUB + 0.542]];
  var LOCK = [0.012, HUB + 0.466];
  var VENT = [[0.965, 0.174], [1.022, 0.168], [1.047, 0.281], [0.995, 0.280]];
  var BADGE = { x: 1.001, y: HUB + 0.388, w: 0.090, h: 0.019 };
  var MIRROR = { x: 0.480, y: HUB + 0.683, z: 0.815, base: HUB + 0.565 };
  /*ENDSIDEDETAIL*/
  (function () {
    var ventMat = new THREE.MeshStandardMaterial({ map: canvasTex(96, 160, function (g) {
      g.fillStyle = '#1b1c1e'; g.fillRect(0, 0, 96, 160);
      for (var y = 10; y < 150; y += 18) { g.fillStyle = '#030303'; g.fillRect(12, y, 72, 11); g.fillStyle = '#4c4f52'; g.fillRect(12, y + 11, 72, 2.5); }
    }), roughness: 0.6 });
    var badgeMat = new THREE.MeshStandardMaterial({ map: canvasTex(384, 80, function (g) {
      g.fillStyle = '#d3d7da'; g.fillRect(0, 0, 384, 80); g.fillStyle = '#141517'; g.fillRect(7, 7, 370, 66);
      g.fillStyle = '#dfe3e6'; g.textBaseline = 'middle'; g.textAlign = 'left'; g.font = 'bold 40px Arial, sans-serif';
      g.save(); g.translate(20, 42); g.scale(170 / g.measureText('ASTRON').width, 1); g.fillText('ASTRON', 0, 0); g.restore();
      g.font = 'bold 54px Arial, sans-serif'; g.save(); g.translate(204, 42); g.scale(160 / g.measureText('2000').width, 1); g.fillText('2000', 0, 0); g.restore();
    }), roughness: 0.35, metalness: 0.4 });
    function quadOnSide(pts, uv, mat, sgn, off) {
      var pos = [];
      pts.forEach(function (p) { var v = sidePoint(p[0], p[1], sgn, off); pos.push(v.x, v.y, v.z); });
      var g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
      g.setIndex(sgn > 0 ? [0, 1, 2, 0, 2, 3] : [0, 2, 1, 0, 3, 2]);
      g.computeVertexNormals();
      return add(g, mat, { noShadow: true });
    }
    /* a soft-edged bar: chrome door pulls */
    var pull = (function () {
      var sh = new THREE.Shape(), w = 0.064, h = 0.0075; sh.moveTo(-w, -h); sh.lineTo(w, -h); sh.lineTo(w, h); sh.lineTo(-w, h); sh.closePath();
      var g = new THREE.ExtrudeGeometry(sh, { depth: 0.010, bevelEnabled: true, bevelSize: 0.0055, bevelThickness: 0.0055, bevelSegments: 3 }); g.translate(0, 0, -0.002); return g;
    })();
    [1, -1].forEach(function (sgn) {
      /* on the left side the artwork is mirrored so text still reads forwards */
      var uvR = [0, 0, 1, 0, 1, 1, 0, 1], uvL = [1, 0, 0, 0, 0, 1, 1, 1];
      quadOnSide(hub(VENT), uvR, ventMat, sgn, 0.004);
      var b = BADGE;
      quadOnSide([[b.x - b.w / 2, b.y - b.h / 2 + 0.003], [b.x + b.w / 2, b.y - b.h / 2 - 0.001], [b.x + b.w / 2, b.y + b.h / 2 - 0.001], [b.x - b.w / 2, b.y + b.h / 2 + 0.003]], sgn > 0 ? uvR : uvL, badgeMat, sgn, 0.005);
      HANDLES.forEach(function (h) {
        var p = sidePoint(h[0], h[1], sgn, 0.004), lo = sidePoint(h[0], h[1] - 0.02, sgn, 0), hi = sidePoint(h[0], h[1] + 0.02, sgn, 0);
        var m = add(pull, chrome, { noShadow: true }); m.position.copy(p); m.rotation.x = Math.atan2(hi.z - lo.z, 0.04); if (sgn < 0) { m.scale.z = -1; }
      });
      var lk = add(new THREE.CylinderGeometry(0.0115, 0.0125, 0.008, 18), chrome, { noShadow: true });
      lk.rotation.x = Math.PI / 2; lk.position.copy(sidePoint(LOCK[0], LOCK[1], sgn, 0.003));
      var ls = add(new THREE.BoxGeometry(0.003, 0.012, 0.002), blackSatin, { noShadow: true }); ls.position.copy(sidePoint(LOCK[0], LOCK[1], sgn, 0.0075));
    });
    /* the fuel flap, on the left rear wing only */
    (function () {
      var x0 = -1.555, x1 = -1.375, y0 = HUB + 0.415, y1 = HUB + 0.545, c = [[x0, y0], [x1, y0], [x1, y1], [x0, y1], [x0, y0]], pts = [], i, k;
      for (i = 0; i < 4; i++) for (k = 0; k < 6; k++) pts.push(sidePoint(lerp(c[i][0], c[i + 1][0], k / 6), lerp(c[i][1], c[i + 1][1], k / 6), -1, 0.0004));
      add(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts, true, 'catmullrom', 0.05), 60, 0.0016, 4, true), dark, { noShadow: true });
      var fl = add(new THREE.CylinderGeometry(0.010, 0.010, 0.006, 16), chrome, { noShadow: true }); fl.rotation.x = Math.PI / 2; fl.position.copy(sidePoint(-1.40, HUB + 0.478, -1, 0.003));
    })();
    /* door mirror, driver's side only: a black shell with a soft back on a bright angled foot */
    var mr = MIRROR, zb = sideZ(mr.x + 0.035, mr.base);
    var base = add(new THREE.CylinderGeometry(0.026, 0.036, 0.012, 20), rubber); base.scale.z = 0.7; base.position.set(mr.x + 0.035, mr.base, zb + 0.004); base.rotation.x = 1.05;
    var A = new THREE.Vector3(mr.x + 0.035, mr.base + 0.002, zb + 0.004), B = new THREE.Vector3(mr.x + 0.010, mr.y - 0.032, mr.z - 0.022);
    var stalk = add(new THREE.CylinderGeometry(0.0125, 0.022, A.distanceTo(B), 14), chrome); stalk.position.copy(A).add(B).multiplyScalar(0.5);
    stalk.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), B.clone().sub(A).normalize());
    var sg = new THREE.SphereGeometry(1, 28, 20), sp = sg.attributes.position, i;
    for (i = 0; i < sp.count; i++) {
      var X = sp.getX(i), Y = sp.getY(i), Z = sp.getZ(i), k = Math.pow(Math.pow(Math.abs(Y), 5) + Math.pow(Math.abs(Z), 5), 0.2), r = Math.hypot(Y, Z) || 1, q = r / (k || 1);
      /* a rounded rectangle in outline, flat at the glass, domed at the front */
      sp.setXYZ(i, (X > 0 ? 0.050 * X : 0.008 * X), 0.046 * Y * Math.min(q, 1.35) * (Math.abs(X) > 0.98 ? 1 : 1), 0.073 * Z * Math.min(q, 1.35));
    }
    sg.computeVertexNormals();
    var head = add(sg, blackSatin); head.position.set(mr.x, mr.y, mr.z); head.rotation.y = 0.14;
    var gsh = new THREE.Shape(), gw = 0.063, gh = 0.036, gr = 0.014;
    gsh.moveTo(-gw + gr, -gh); gsh.lineTo(gw - gr, -gh); gsh.quadraticCurveTo(gw, -gh, gw, -gh + gr); gsh.lineTo(gw, gh - gr); gsh.quadraticCurveTo(gw, gh, gw - gr, gh);
    gsh.lineTo(-gw + gr, gh); gsh.quadraticCurveTo(-gw, gh, -gw, gh - gr); gsh.lineTo(-gw, -gh + gr); gsh.quadraticCurveTo(-gw, -gh, -gw + gr, -gh);
    var gl = add(new THREE.ShapeGeometry(gsh), new THREE.MeshStandardMaterial({ color: C('#9fb0bd'), metalness: 1, roughness: 0.05 }), { noShadow: true });
    gl.rotation.y = -Math.PI / 2 + 0.14; gl.position.set(mr.x - 0.0098, mr.y, mr.z); gl.userData.looksBack = 'door';
  })();

  /* ---------- wipers: arms parked to the left, blades lying along the foot of the screen ---------- */
  (function () {
    var arm = new THREE.MeshStandardMaterial({ color: C('#241512'), roughness: 0.5, metalness: 0.2 });
    function onScreen(z, up) { var x = WS.x0 - WS.bow * Math.pow(z / 0.7, 2) - up; return new THREE.Vector3(x + 0.006, wsY(x, z) + 0.010, z); }
    function bar(a, b, r0, r1, m) { var o = add(new THREE.CylinderGeometry(r1, r0, a.distanceTo(b), 7), m, { noShadow: true }); o.position.copy(a).add(b).multiplyScalar(0.5); o.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), b.clone().sub(a).normalize()); return o; }
    [[0.575, 0.415, -0.015], [-0.060, -0.240, -0.640]].forEach(function (w) {
      var x0 = WS.x0 - WS.bow * Math.pow(w[0] / 0.7, 2) + 0.022, p = new THREE.Vector3(x0, deck(x0, w[0]) + 0.010, w[0]);
      var piv = add(new THREE.CylinderGeometry(0.011, 0.015, 0.030, 12), blackSatin, { noShadow: true }); piv.position.copy(p);
      p.y += 0.018; var mid = onScreen((w[1] + w[2]) / 2, 0.062); mid.y += 0.012;
      var el = p.clone().lerp(mid, 0.32); el.y += 0.010; bar(p, el, 0.0095, 0.0075, arm); bar(el, mid, 0.0065, 0.0035, arm);
      var a = onScreen(w[1], 0.052), b = onScreen(w[2], 0.036), c = a.clone().lerp(b, 0.5); c.copy(onScreen((w[1] + w[2]) / 2, 0.050));
      bar(a, c, 0.0042, 0.0042, rubber); bar(c, b, 0.0042, 0.0042, rubber);
      var a2 = a.clone().lerp(c, 0.25), b2 = c.clone().lerp(b, 0.75); a2.y += 0.006; b2.y += 0.006; bar(a2, mid, 0.0032, 0.0045, chrome); bar(mid, b2, 0.0045, 0.0032, chrome);
    });
  })();

  /* ==========================================================
     WHEELS: 14 inch alloys, five broad spokes, four nuts and an open centre
     ========================================================== */
  var WHEEL = (function () {
    var hw = TYRE_W / 2, RO = 0.194, k, i;
    function lathe(prof, seg) { var g = new THREE.LatheGeometry(prof.map(function (p) { return new THREE.Vector2(p[0], p[1]); }), seg); g.rotateX(Math.PI / 2); return g; }
    /* tyre: rounded shoulders and four grooves round the tread; z = +hw is the outer wall */
    var T = TYRE_R, pr = [[0.176, -hw + 0.020], [0.196, -hw + 0.006], [0.225, -hw], [T - 0.034, -hw + 0.003], [T - 0.013, -hw + 0.013], [T - 0.0035, -hw + 0.028]];
    [-0.045, -0.016, 0.016, 0.045].forEach(function (c) { pr.push([T, c - 0.0045], [T - 0.006, c - 0.003], [T - 0.006, c + 0.003], [T, c + 0.0045]); });
    pr.push([T - 0.0035, hw - 0.028], [T - 0.013, hw - 0.013], [T - 0.034, hw - 0.003], [0.226, hw], [0.222, hw - 0.0015], [0.206, hw - 0.002], [0.199, hw - 0.007], [0.176, hw - 0.030]);
    var tyre = lathe(pr, 56);
    /* rim: a polished outer lip, a step, and the barrel going back */
    var rim = lathe([[0.170, -hw + 0.03], [0.163, -0.02], [0.163, hw - 0.052], [0.172, hw - 0.044], [0.1735, hw - 0.022], [0.1765, hw - 0.018], [0.1865, hw - 0.012], [0.1915, hw - 0.005], [RO, hw - 0.004], [RO + 0.001, hw - 0.010], [0.188, hw - 0.022]], 64);
    /* the face: a dished disc with five windows cut in it */
    var face = new THREE.Shape(); face.absarc(0, 0, 0.1735, 0, Math.PI * 2, false);
    function win(a0) {
      var p = [], ro = 0.150, ri = 0.088, wo = 0.40, wi = 0.24, r = 0.013;
      for (i = 0; i <= 8; i++) { var a = lerp(-wo, wo, i / 8); p.push([ro * Math.cos(a), ro * Math.sin(a)]); }
      p.push([ri * Math.cos(wi), ri * Math.sin(wi)], [ri * Math.cos(-wi), ri * Math.sin(-wi)]);
      /* round the four corners */
      var q = [], n = p.length, corner = { 0: 1, 8: 1, 9: 1, 10: 1 };
      p.forEach(function (c, j) {
        if (!corner[j]) { q.push(c); return; }
        var A = p[(j + n - 1) % n], B = p[(j + 1) % n], la = Math.hypot(A[0] - c[0], A[1] - c[1]), lb = Math.hypot(B[0] - c[0], B[1] - c[1]), ra = Math.min(r, la * 0.8), rb = Math.min(r, lb * 0.8);
        for (var m = 0; m <= 3; m++) { var t = m / 3, u = 1 - t; q.push([u * u * (c[0] + (A[0] - c[0]) * ra / la) + 2 * u * t * c[0] + t * t * (c[0] + (B[0] - c[0]) * rb / lb), u * u * (c[1] + (A[1] - c[1]) * ra / la) + 2 * u * t * c[1] + t * t * (c[1] + (B[1] - c[1]) * rb / lb)]); }
      });
      var h = new THREE.Path(), ca = Math.cos(a0), sa = Math.sin(a0);
      q.forEach(function (v, j) { var x = v[0] * ca - v[1] * sa, y = v[0] * sa + v[1] * ca; if (j) h.lineTo(x, y); else h.moveTo(x, y); }); h.closePath(); return h;
    }
    for (k = 0; k < 5; k++) face.holes.push(win(Math.PI / 2 + Math.PI / 5 + k * Math.PI * 2 / 5));
    var fg = new THREE.ExtrudeGeometry(face, { depth: 0.020, bevelEnabled: true, bevelSize: 0.003, bevelThickness: 0.004, bevelSegments: 2, curveSegments: 48 }); fg.translate(0, 0, hw - 0.072);
    /* raised wedge down each spoke, wide at the rim and running up onto the hub */
    var parts = [fg], zf = hw - 0.048;
    for (k = 0; k < 5; k++) {
      var s = new THREE.BufferGeometry(), v = [], q0 = [[0.046, 0.017, 0.030], [0.046, -0.017, 0.030], [0.100, 0.020, 0.021], [0.100, -0.020, 0.021], [0.158, 0.030, 0.004], [0.158, -0.030, 0.004]], b0 = [[0.044, 0.027], [0.044, -0.027], [0.100, 0.029], [0.100, -0.029], [0.166, 0.041], [0.166, -0.041]];
      function tri(a, b, c) { v.push(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2]); }
      function quad(a, b, c, d) { tri(a, b, c); tri(a, c, d); }
      var tp = q0.map(function (p) { return [p[0], p[1], zf + p[2]]; }), bt = b0.map(function (p) { return [p[0], p[1], zf - 0.002]; });
      quad(tp[1], tp[3], tp[2], tp[0]); quad(tp[3], tp[5], tp[4], tp[2]);
      quad(tp[0], tp[2], bt[2], bt[0]); quad(tp[2], tp[4], bt[4], bt[2]); quad(tp[3], tp[1], bt[1], bt[3]); quad(tp[5], tp[3], bt[3], bt[5]); quad(tp[4], tp[5], bt[5], bt[4]);
      s.setAttribute('position', new THREE.Float32BufferAttribute(v, 3)); s.computeVertexNormals(); s.rotateZ(Math.PI / 2 + k * Math.PI * 2 / 5); parts.push(s);
    }
    /* hub: a low cone to an open ring in the middle */
    parts.push(lathe([[0.086, zf - 0.002], [0.076, zf + 0.012], [0.052, zf + 0.022], [0.0455, zf + 0.030], [0.0440, zf + 0.0315], [0.0365, zf + 0.0315], [0.0345, zf + 0.029], [0.0335, zf - 0.02]], 40));
    function merge(gs) {
      var p = [], n = []; gs.forEach(function (g) { if (g.index) g = g.toNonIndexed(); p.push(g.attributes.position.array); n.push(g.attributes.normal.array); });
      var L = p.reduce(function (a, b) { return a + b.length; }, 0), P = new Float32Array(L), Q = new Float32Array(L), o = 0;
      p.forEach(function (a, j) { P.set(a, o); Q.set(n[j], o); o += a.length; });
      var g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.BufferAttribute(Q, 3)); return g;
    }
    /* four nuts, each in its own dark pocket on the way up to the hub ring */
    var pockets = [], nuts = [];
    for (k = 0; k < 4; k++) {
      var a4 = k * Math.PI / 2 + 0.35, c = new THREE.CircleGeometry(0.0125, 18); c.translate(0.0605 * Math.cos(a4), 0.0605 * Math.sin(a4), zf + 0.0325); pockets.push(c);
      var ph = new THREE.CylinderGeometry(0.0155, 0.0170, 0.022, 18, 1, true); ph.rotateX(Math.PI / 2); ph.translate(0.0605 * Math.cos(a4), 0.0605 * Math.sin(a4), zf + 0.022); parts.push(ph);
      var rg = new THREE.RingGeometry(0.0122, 0.0155, 18); rg.translate(0.0605 * Math.cos(a4), 0.0605 * Math.sin(a4), zf + 0.033); parts.push(rg);
      var nt = new THREE.CylinderGeometry(0.0062, 0.0085, 0.012, 6); nt.rotateX(Math.PI / 2); nt.translate(0.0605 * Math.cos(a4), 0.0605 * Math.sin(a4), zf + 0.037); nuts.push(nt);
    }
    var bore = new THREE.CircleGeometry(0.034, 24); bore.translate(0, 0, zf + 0.006); pockets.push(bore);
    var back = new THREE.CircleGeometry(0.166, 32); back.translate(0, 0, hw - 0.100); pockets.push(back);
    return { tyre: tyre, rim: rim, face: merge(parts), dark: merge(pockets), nuts: merge(nuts) };
  })();
  var rimMat = mirror(new THREE.MeshStandardMaterial({ color: C('#c3c7ca'), metalness: 0.55, roughness: 0.34, envMapIntensity: 1.0, side: THREE.DoubleSide }));
  var castAl = mirror(new THREE.MeshStandardMaterial({ color: C('#8d9194'), metalness: 0.45, roughness: 0.55, envMapIntensity: 0.9, side: THREE.DoubleSide }));
  function makeWheel(x, z, sgn) {
    var g = new THREE.Group(), f = new THREE.Group();
    [[WHEEL.tyre, tyreMat], [WHEEL.rim, rimMat], [WHEEL.face, castAl], [WHEEL.dark, dark], [WHEEL.nuts, chrome]].forEach(function (q, i) { var m = new THREE.Mesh(q[0], q[1]); m.castShadow = i < 2; f.add(m); });
    if (sgn < 0) f.rotation.y = Math.PI;
    g.add(f); g.position.set(x, HUB, z); car.add(g);
    return g;
  }
  makeWheel(AX_F, TRACK_F / 2, 1); makeWheel(AX_F, -TRACK_F / 2, -1);
  makeWheel(AX_R, TRACK_R / 2, 1); makeWheel(AX_R, -TRACK_R / 2, -1);

  /* ==========================================================
     INTERIOR (seen through the glass): cream pleated vinyl, black dash
     ========================================================== */
  /*CABIN*/
  var CAB = -0.030;                          /* v16: the cabin sits this much lower than it did, with the body */
  (function () {
    var pleat = canvasTex(512, 64, function (g) {
      g.fillStyle = '#ffffff'; g.fillRect(0, 0, 512, 64);
      for (var x = 32; x < 512; x += 64) { var gr = g.createLinearGradient(x - 14, 0, x + 14, 0); gr.addColorStop(0, 'rgba(70,58,40,0)'); gr.addColorStop(0.5, 'rgba(70,58,40,0.55)'); gr.addColorStop(1, 'rgba(70,58,40,0)'); g.fillStyle = gr; g.fillRect(x - 14, 0, 28, 64); }
    });
    pleat.wrapS = pleat.wrapT = THREE.RepeatWrapping;
    var cream = new THREE.MeshStandardMaterial({ color: C('#b3aa97'), roughness: 0.62, metalness: 0 }), creamP = new THREE.MeshStandardMaterial({ color: C('#b8af9c'), map: pleat, roughness: 0.62, metalness: 0 });
    /* a cushion: a box with rounded, slightly swollen faces; w along x, h along y, d along z */
    function pad(w, h, d, x, y, z, rz, mat, r) {
      var g = new THREE.BoxGeometry(w, h, d, 6, 6, 8), p = g.attributes.position, u = g.attributes.uv, i, v = new THREE.Vector3(), c = new THREE.Vector3(); r = r || Math.min(w, h, d) * 0.42;
      for (i = 0; i < p.count; i++) {
        v.fromBufferAttribute(p, i); c.set(clamp(v.x, -w / 2 + r, w / 2 - r), clamp(v.y, -h / 2 + r, h / 2 - r), clamp(v.z, -d / 2 + r, d / 2 - r));
        u.setXY(i, v.z * 2.4, v.y * 2); v.sub(c); if (v.lengthSq() > 0) v.normalize().multiplyScalar(r); v.add(c); p.setXYZ(i, v.x, v.y, v.z);
      }
      g.computeVertexNormals(); var m = add(g, mat, { noShadow: true }); m.position.set(x, y + CAB, z); if (rz) m.rotation.z = rz; return m;
    }
    function box(w, h, d, x, y, z, mat, rz) { var m = add(new THREE.BoxGeometry(w, h, d), mat, { noShadow: true }); m.position.set(x, y + CAB, z); if (rz) m.rotation.z = rz; return m; }
    box(2.5, 0.02, 0.94, -0.35, 0.36, 0, trimDark);
    /* (the simulator puts its own dash, with dials that work, in place of these two) */
    pad(0.32, 0.20, 1.36, 0.70, 0.83, 0, 0, trimDark, 0.05).userData.dash = true;        /* dash */
    pad(0.17, 0.06, 0.40, 0.60, 0.942, 0.37, 0, trimDark, 0.025).userData.dash = true;   /* instrument hood */
    box(0.55, 0.14, 0.16, 0.15, 0.48, 0, trimDark);                 /* console */
    [0.36, -0.36].forEach(function (z) {
      pad(0.52, 0.15, 0.50, -0.02, 0.555, z, 0.06, creamP, 0.055);
      pad(0.13, 0.52, 0.49, -0.285, 0.815, z, 0.22, creamP, 0.055);
      pad(0.095, 0.170, 0.27, -0.300, 1.090, z, 0.20, cream, 0.040);
      [0.06, -0.06].forEach(function (q) { var pin = add(new THREE.CylinderGeometry(0.006, 0.006, 0.09, 8), chrome, { noShadow: true }); pin.position.set(-0.322, 1.012 + CAB, z + q); pin.rotation.z = 0.2; });
    });
    pad(0.52, 0.16, 0.92, -0.80, 0.555, 0, 0.05, creamP, 0.06);     /* rear bench, between the wheel arches */
    pad(0.15, 0.34, 1.20, -1.095, 0.862, 0, 0.32, creamP, 0.06);
    /* the owner's leopard-print rug on the parcel shelf */
    var spots = canvasTex(1024, 256, function (g) {
      g.fillStyle = '#d8cfbb'; g.fillRect(0, 0, 1024, 256); var s = 7;
      function rnd() { s = (s * 16807) % 2147483647; return s / 2147483647; }
      for (var i = 0; i < 520; i++) { var x = rnd() * 1024, y = rnd() * 256, r = 6 + rnd() * 6; g.fillStyle = '#a98f68'; g.beginPath(); g.arc(x, y, r * 0.7, 0, 7); g.fill(); g.strokeStyle = '#2b2119'; g.lineWidth = 4.5; g.beginPath(); g.arc(x, y, r, rnd() * 6, rnd() * 6 + 3.4); g.stroke(); }
    });
    var rug = new THREE.PlaneGeometry(1.20, 0.34, 48, 12), rp = rug.attributes.position, i;
    for (i = 0; i < rp.count; i++) { var a = rp.getX(i), b = rp.getY(i); rp.setZ(i, 0.022 + 0.016 * Math.sin(a * 17 + b * 9) + 0.012 * Math.sin(a * 31 - b * 23) + 0.02 * Math.abs(a) + 0.03 * Math.max(0, b * 4)); }
    rug.rotateX(-Math.PI / 2); rug.rotateY(Math.PI / 2); rug.computeVertexNormals();
    var rm = add(rug, new THREE.MeshStandardMaterial({ map: spots, roughness: 1, side: THREE.DoubleSide }), { noShadow: true }); rm.position.set(-1.27, 0.985 + CAB, 0);
    box(0.36, 0.02, 1.24, -1.28, 0.985, 0, trimDark, 0.0);          /* parcel shelf */
    var sw = add(new THREE.TorusGeometry(0.185, 0.013, 8, 32), trimDark, { noShadow: true });
    sw.position.set(0.47, 0.885 + CAB, 0.37); sw.rotation.set(0, Math.PI / 2, 0); sw.rotateX(0.42);
    var col = add(new THREE.CylinderGeometry(0.02, 0.02, 0.3, 8), trimDark, { noShadow: true });
    col.position.set(0.60, 0.83 + CAB, 0.37); col.rotation.z = 1.15;
    var hb = add(new THREE.CylinderGeometry(0.05, 0.05, 0.03, 16), trimDark, { noShadow: true });
    hb.position.set(0.47, 0.885 + CAB, 0.37); hb.rotation.z = 1.15;
    /* rear-view mirror on its stem */
    var rv = pad(0.022, 0.058, 0.225, 0.400, 1.262, 0, 0.12, cream, 0.010);
    var rg = add(new THREE.PlaneGeometry(0.207, 0.042), mirror(new THREE.MeshStandardMaterial({ color: C('#c9d0d4'), metalness: 1, roughness: 0.04, side: THREE.DoubleSide })), { noShadow: true });
    rg.rotation.set(0, -Math.PI / 2, 0); rg.rotation.order = 'ZYX'; rg.rotation.z = 0.12; rg.position.set(0.3878, 1.2605 + CAB, 0); rg.userData.looksBack = 'inside';
    var st = add(new THREE.CylinderGeometry(0.006, 0.006, 0.06, 8), chrome, { noShadow: true }); st.position.set(0.392, 1.305 + CAB, 0); st.rotation.z = 0.3;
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
  canvas.addEventListener('webglcontextrestored', function () { lightRoom(); PICTURES.forEach(function (t) { t.redraw(); }); });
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
