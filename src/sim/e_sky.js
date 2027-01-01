
  /* ==========================================================
     LIGHTS, SKY, TIME OF DAY AND WEATHER
     ========================================================== */
  var hemi = new THREE.HemisphereLight(0xffffff, 0x77705f, 0.8); scene.add(hemi);
  var skyU = {
    uSun: { value: new THREE.Vector3(0, 1, 0) }, uZen: { value: new THREE.Color() }, uHor: { value: new THREE.Color() }, uSunCol: { value: new THREE.Color() },
    uCloud: { value: 0.2 }, uCloudDark: { value: 0 }, uTime: LIT.uTime, uNight: LIT.uNight, uEnvPass: { value: 0 },
    uMid: { value: new THREE.Color() }, uMoon: { value: new THREE.Vector3(0, -1, 0) }, uMoonA: { value: 0 }, uAur: { value: 0 }, uSuns: { value: 0 }
  };
  var sky = new THREE.Mesh(new THREE.SphereGeometry(30000, 32, 16), new THREE.ShaderMaterial({
    uniforms: skyU, side: THREE.BackSide, depthWrite: false, fog: false,
    vertexShader: 'varying vec3 vDir; void main(){ vDir = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: [
      'uniform vec3 uSun; uniform vec3 uZen; uniform vec3 uHor; uniform vec3 uSunCol; uniform float uCloud; uniform float uCloudDark; uniform float uTime; uniform float uNight; uniform float uEnvPass;',
      'uniform vec3 uMid; uniform vec3 uMoon; uniform float uMoonA; uniform float uAur; uniform float uSuns; varying vec3 vDir;',
      NOISE_GLSL,
      'float fbm(vec2 p){ float a = 0.5, s = 0.0; for (int i = 0; i < 5; i++) { s += a * vnoise(p); p = p * 2.03 + vec2(1.7, 9.2); a *= 0.5; } return s; }',
      'void main(){',
      '  vec3 d = normalize(vDir); float y = d.y;',
      /* v15: three bands, like an old print: cream or peach at the hills, a colour of its own above them, then the blue */
      '  float yy = clamp(y, 0.0, 1.0); vec3 col = yy < 0.2 ? mix(uHor, uMid, smoothstep(0.0, 1.0, yy / 0.2)) : mix(uMid, uZen, pow((yy - 0.2) / 0.8, 0.62));',
      '  if (y < 0.0) col = uHor * (1.0 + y * 1.5);',
      '  if (uEnvPass > 0.5 && y < 0.0) col = mix(uHor, uZen * 0.25 + vec3(0.05, 0.045, 0.04) * (1.0 - uNight), smoothstep(0.0, -0.2, y)) * 0.6;',
      '  float sd = max(dot(d, uSun), 0.0);',
      '  col += uSunCol * (pow(sd, 6.0) * 0.18 + pow(sd, 48.0) * 0.5) * (1.0 - uCloud * 0.6);',
      '  col += uSunCol * smoothstep(0.99955, 0.9998, sd) * 18.0 * (1.0 - uCloud * 0.9) * (1.0 - uEnvPass);',
      /* the ring that high ice puts round the sun, and a mock sun on either side of it. As the story goes on the mock suns brighten until there are three. */
      '  { float ring = (sd - 0.9272) / 0.0065; col += mix(vec3(1.0, 0.75, 0.55), vec3(0.75, 0.9, 1.0), smoothstep(-1.0, 1.0, -ring)) * uSunCol * exp(-ring * ring) * 0.075 * (1.0 - uCloud);',
      '    for (int k = 0; k < 2; k++) { float a = k == 0 ? 0.40 : -0.40; vec3 s2 = normalize(vec3(uSun.x * cos(a) - uSun.z * sin(a), uSun.y, uSun.x * sin(a) + uSun.z * cos(a))); float d2 = max(dot(d, s2), 0.0);',
      '      col += uSunCol * (pow(d2, 420.0) * (0.35 + 1.2 * uSuns) * (1.0 - uCloud * 0.7) + smoothstep(0.99962, 0.99984, d2) * 14.0 * uSuns * uSuns * (1.0 - uEnvPass)); } }',
      '  if (uNight > 0.02 && y > 0.0) {',
      '    vec2 sp = d.xz / (y + 0.35) * 260.0; vec2 cell = floor(sp);',
      '    float st = step(0.9965, hh(cell)) * smoothstep(0.35, 0.0, length(fract(sp) - 0.5));',
      '    col += vec3(st) * uNight * 1.6 * (1.0 - uCloud) * (0.5 + 0.5 * sin(uTime * 3.0 + hh(cell + 3.0) * 40.0));',
      '  }',
      /* aurora australis, low in the south: three hanging curtains */
      '  if (uAur * uNight > 0.01 && y > 0.02 && d.z > -0.35) {',
      '    vec2 ap = d.xz / (y + 0.16); float south = smoothstep(-0.35, 0.35, d.z), acc = 0.0, hi = 0.0;',
      '    for (int k = 0; k < 3; k++) { float fk = float(k), path = 1.7 + 0.95 * fk + 0.5 * sin(ap.x * 0.9 + uTime * 0.05 + fk * 2.1) + 0.7 * (vnoise(vec2(ap.x * 0.8 + uTime * 0.035, fk * 7.0)) - 0.5);',
      '      float dd = ap.y - path, fold = (dd > 0.0 ? exp(-dd * 7.0) : exp(dd * 1.7)), rays = 0.45 + 0.75 * vnoise(vec2(ap.x * 9.0 + fk * 13.0 + uTime * 0.12, uTime * 0.25)) * vnoise(vec2(ap.x * 2.3 - uTime * 0.07, fk + 3.0));',
      '      acc += fold * rays; hi += fold * rays * smoothstep(0.0, -0.9, dd); }',
      '    col += (mix(vec3(0.10, 0.85, 0.42), vec3(0.62, 0.12, 0.55), clamp(hi / (acc + 0.001) * 1.5, 0.0, 1.0)) * acc) * 0.34 * uAur * uNight * south * smoothstep(0.02, 0.14, y); }',
      /* a moon that is far too big, orange when it is low */
      '  if (uMoonA > 0.01) { float md = dot(d, uMoon); col += vec3(0.5, 0.42, 0.32) * pow(max(md, 0.0), 90.0) * 0.32 * uMoonA;',
      '    if (md > 0.985) { vec3 mx = normalize(cross(vec3(0.0, 1.0, 0.0), uMoon)), my = cross(uMoon, mx); vec2 q = vec2(dot(d, mx), dot(d, my)) / 0.088; float mr = length(q), disc = smoothstep(1.0, 0.975, mr);',
      '      float mare = smoothstep(0.4, 0.62, fbm(q * 1.35 + vec2(3.1, 7.7))), rim = vnoise(q * 9.0) * 0.12; vec3 mc = mix(vec3(1.25, 0.5, 0.2), vec3(1.0, 0.94, 0.8), smoothstep(-0.02, 0.36, uMoon.y));',
      '      col = mix(col, mc * (1.02 - 0.42 * mare - rim) * (1.0 - 0.28 * mr * mr), disc * uMoonA); } }',
      '  if (y > 0.0) {',
      '    vec2 uv = d.xz / (y + 0.13) * 0.9 + vec2(uTime * 0.006, uTime * 0.002);',
      '    vec2 sh = normalize(uSun.xz + 1e-4) * 0.13 * (1.0 - 0.6 * clamp(uSun.y, 0.0, 1.0));',
      '    float th0 = 1.0 - uCloud * 0.72, c = fbm(uv * 1.35) * 0.78 + fbm(uv * 4.1 + 7.0) * 0.34, c2 = fbm((uv + sh) * 1.35) * 0.78 + fbm((uv + sh) * 4.1 + 7.0) * 0.34;',
      '    float cov = smoothstep(th0 - 0.36, th0 - 0.12, c) * smoothstep(0.0, 0.1, y), thick = smoothstep(th0 - 0.3, th0 + 0.12, c), light = clamp(0.62 + (c - c2) * 3.2 - thick * 0.3, 0.0, 1.0);',
      '    float wisp = smoothstep(0.52, 0.85, fbm(uv * vec2(0.7, 2.6) + 19.0)) * 0.3 * (1.0 - uCloud) * smoothstep(0.04, 0.3, y);',
      '    vec3 lit = (uSunCol * 1.05 + uHor * 0.25) * (1.0 - 0.85 * uNight), shd = (uHor * 0.4 + uMid * 0.3 + uZen * 0.28) * (1.0 - 0.6 * uNight);',
      '    vec3 cc = mix(mix(shd, lit, light), uHor * 0.55 * (1.15 - 0.5 * thick) + vec3(0.02), uCloudDark);',
      '    cc += uSunCol * pow(sd, 10.0) * 0.6 * (1.0 - thick * 0.6) * (1.0 - uCloudDark);',
      '    col = mix(col, mix(col, lit, 0.75), wisp);',
      '    col = mix(col, cc, cov * 0.92);',
      '  }',
      '  gl_FragColor = linearToOutputTexel(vec4(col, 1.0));',
      '}'
    ].join('\n')
  }));
  sky.frustumCulled = false; sky.renderOrder = -10; scene.add(sky);
  /* image-based light: the sky (without its sun disc) prefiltered into an environment map every few seconds */
  var envScene = new THREE.Scene(), envU = Object.assign({}, skyU, { uEnvPass: { value: 1 } });
  envScene.add(new THREE.Mesh(new THREE.SphereGeometry(100, 32, 16), new THREE.ShaderMaterial({ uniforms: envU, side: THREE.BackSide, depthWrite: false, vertexShader: sky.material.vertexShader, fragmentShader: sky.material.fragmentShader })));
  var pmrem = new THREE.PMREMGenerator(renderer), envRT = null, envT = 99, envLast = -99, envKey = '';
  function updateEnv(dt) {
    var now = performance.now() / 1000; envT = now - envLast;
    var key = Math.round(DECAY * 10) + ':' + Math.round(skyU.uAur.value * 3) + ':' + Math.round(sdir.y * 60) + ':' + Math.round(W.cloud * 20) + ':' + Math.round(W.dark * 10) + ':' + Math.round(LIT.uNight.value * 20);
    if (envT < 4 || (key === envKey && envT < 20)) return;
    envLast = now; envKey = key;
    var old = envRT;
    envRT = pmrem.fromScene(envScene, 0, 0.1, 1000);
    scene.environment = envRT.texture;
    if (old) old.dispose();
  }

  function renewEnv() { envKey = ''; envLast = -99; }

  /* weather presets: cloud cover, cloud darkness, fog near/far, rain, snow, wind, wetness, snow lying everywhere */
  var WEATHERS = {
    clear: { cloud: 0.12, dark: 0.0, fn: 900, ff: 17000, rain: 0, snow: 0, wind: 0.3, wet: 0, all: 0, snowline: 1170 },
    cloudy: { cloud: 0.78, dark: 0.35, fn: 700, ff: 11000, rain: 0, snow: 0, wind: 0.55, wet: 0, all: 0, snowline: 1080 },
    rain: { cloud: 0.97, dark: 0.7, fn: 200, ff: 3000, rain: 1, snow: 0, wind: 1.0, wet: 1, all: 0, snowline: 1000 },
    fog: { cloud: 0.6, dark: 0.25, fn: 20, ff: 480, rain: 0, snow: 0, wind: 0.1, wet: 0.35, all: 0, snowline: 1120 },
    snow: { cloud: 0.92, dark: 0.45, fn: 100, ff: 1500, rain: 0, snow: 1, wind: 0.6, wet: 0.25, all: 0.9, snowline: 380 }
  };
  var W = { cloud: 0.12, dark: 0, fn: 900, ff: 17000, rain: 0, snow: 0, wind: 0.3, wet: 0, all: 0, snowline: 1150 };
  var env = { hour: 16.5, cycle: true, speed: 60, weather: 'clear', auto: false, nextAuto: 240 };
  var DOY = (function () { var d = new Date(); return Math.floor((d - new Date(d.getFullYear(), 0, 0)) / 86400000); })();
  var LATR = -42.8826 * Math.PI / 180;
  /* sun direction for Hobart at a clock time on today's date (clock time already allows for daylight saving) */
  function sunDir(hour, out) {
    var dec = -23.44 * Math.PI / 180 * Math.cos(2 * Math.PI / 365 * (DOY + 10));
    var dst = (DOY > 278 || DOY < 96) ? 1 : 0;
    var solar = hour - dst + (147.33 - 150) / 15;
    var H = (solar - 12) * Math.PI / 12;
    var east = -Math.cos(dec) * Math.sin(H), north = Math.cos(LATR) * Math.sin(dec) - Math.sin(LATR) * Math.cos(dec) * Math.cos(H);
    var up = Math.sin(LATR) * Math.sin(dec) + Math.cos(LATR) * Math.cos(dec) * Math.cos(H);
    return out.set(east, up, -north).normalize();
  }
  /* v15: colours of the day, as a faded slide remembers them */
  var SKYK = [
    { e: -0.3, zen: C('#04061a'), mid: C('#0b1130'), hor: C('#1b1b40'), sun: C('#000000') },
    { e: -0.16, zen: C('#080e2e'), mid: C('#1e1c4c'), hor: C('#43305e'), sun: C('#1a0a10') },
    { e: -0.07, zen: C('#152c5c'), mid: C('#5b3c74'), hor: C('#c65a6c'), sun: C('#a03c28') },
    { e: 0.0, zen: C('#2c5080'), mid: C('#b56a86'), hor: C('#ff9a64'), sun: C('#ff7c40') },
    { e: 0.09, zen: C('#3f7296'), mid: C('#d8a08c'), hor: C('#ffc888'), sun: C('#ffae6a') },
    { e: 0.27, zen: C('#3f7fa4'), mid: C('#9fc0c2'), hor: C('#efdcb8'), sun: C('#ffdcae') },
    { e: 1.0, zen: C('#34749f'), mid: C('#86b4c4'), hor: C('#e2e0ca'), sun: C('#fff0da') }
  ];
  var DECAY = 0, pale = new THREE.Color();
  var mid = new THREE.Color(), mdir = new THREE.Vector3(), HAZE = { d: 0, ray: 0, leak: 0 }, zen = new THREE.Color(), hor = new THREE.Color(), sunc = new THREE.Color(), grey = new THREE.Color(), sdir = new THREE.Vector3();
  var exposure = 1, KEY = { col: new THREE.Color(), dir: new THREE.Vector3(0, -1, 0) }, AIR = { sun: 0, lamp: 0 };
  function updateSky(dt) {
    if (env.cycle) env.hour = (env.hour + dt * env.speed / 3600 + 24) % 24;
    if (env.auto) {
      env.nextAuto -= dt;
      if (env.nextAuto <= 0) {
        var ks = ['clear', 'clear', 'cloudy', 'cloudy', 'rain', 'fog', 'snow'], nw = ks[(Math.random() * ks.length) | 0];
        setWeather(nw, true); env.nextAuto = 180 + Math.random() * 240;
      }
    }
    var tg = WEATHERS[env.weather], k = Math.min(1, dt * 0.12);
    ['cloud', 'dark', 'rain', 'snow', 'wind', 'all', 'snowline'].forEach(function (p) { W[p] += (tg[p] - W[p]) * k; });
    W.fn += (tg.fn - W.fn) * k; W.ff += (tg.ff - W.ff) * k;
    W.wet += (tg.wet - W.wet) * Math.min(1, dt * (tg.wet > W.wet ? 0.05 : 0.015));
    sunDir(env.hour, sdir);
    var e = sdir.y, i0 = 0;
    while (i0 < SKYK.length - 2 && e > SKYK[i0 + 1].e) i0++;
    var A = SKYK[i0], B = SKYK[i0 + 1], f = clamp((e - A.e) / (B.e - A.e), 0, 1);
    zen.copy(A.zen).lerp(B.zen, f); mid.copy(A.mid).lerp(B.mid, f); hor.copy(A.hor).lerp(B.hor, f); sunc.copy(A.sun).lerp(B.sun, f);
    /* clouds grey the sky */
    var night = 1 - sstep(-0.1, 0.05, e), lum = (hor.r + hor.g + hor.b) / 3;
    grey.setRGB(lum, lum * 1.02, lum * 1.08).multiplyScalar(0.85 - W.dark * 0.45);
    hor.lerp(grey, W.cloud * 0.8); mid.lerp(grey, W.cloud * 0.7); zen.lerp(grey.multiplyScalar(0.85), W.cloud * 0.8);
    /* the long afternoon: as the story goes on, the sky turns the colour of milk and the sun loses its edge */
    if (DECAY > 0) {
      var dl = 0.18 + 0.82 * sstep(-0.18, 0.2, e);
      pale.setRGB(0.93, 0.91, 0.86).multiplyScalar(dl); hor.lerp(pale, DECAY * 0.75);
      pale.setRGB(0.82, 0.83, 0.82).multiplyScalar(dl); zen.lerp(pale, DECAY * 0.6); mid.lerp(pale, DECAY * 0.65);
      pale.setRGB(1.0, 0.97, 0.9); sunc.lerp(pale, DECAY * 0.7);
    }
    skyU.uSun.value.copy(sdir); skyU.uZen.value.copy(zen); skyU.uHor.value.copy(hor); skyU.uSunCol.value.copy(sunc);
    skyU.uCloud.value = W.cloud; skyU.uCloudDark.value = W.dark; skyU.uMid.value.copy(mid); skyU.uSuns.value = DECAY;
    /* the moon stands across the sky from the sun, always full */
    mdir.set(-sdir.x, -e * 0.8 + 0.1, -sdir.z).normalize(); skyU.uMoon.value.copy(mdir); skyU.uMoonA.value = sstep(0.16, -0.04, e) * (1 - 0.5 * DECAY);
    skyU.uAur.value = clamp(0.62 + 0.38 * Math.sin(simTime * 0.021 + 1) + 0.25 * Math.sin(simTime * 0.083), 0.15, 1.2) * (1 - 0.85 * W.cloud) * sstep(-0.12, -0.24, e);
    /* mist lies in the valleys at both ends of the day; the mountain stands clear of it */
    var low = 1 - sstep(0.1, 0.55, Math.abs(e - 0.04) * 1.6);
    HAZE.d = (0.00009 + 0.00026 * low + 0.00006 * night) * (1 + 1.2 * DECAY) * (1 + 0.5 * W.cloud);
    HAZE.ray = sstep(-0.03, 0.05, e) * (1 - sstep(0.45, 0.8, e)) * (1 - 0.85 * W.cloud);
    LIT.uNight.value = clamp(Math.max(night, (W.dark - 0.5) * 0.6 * sstep(0.2, -0.05, e - 0.2) + W.dark * 0.15 * (1 - sstep(0.1, 0.4, e))), 0, 1);
    LIT.uWet.value = W.wet; LIT.uSnowline.value = W.snowline; LIT.uSnowAll.value = W.all;
    WIND.value = W.wind;
    FOG.color.copy(hor); FOG.near = W.fn * (1 - 0.6 * DECAY); FOG.far = W.ff * (1 - 0.62 * DECAY);
    /* one light does the work of sun and moon: when the sun has gone, the moon takes over its shadow maps */
    var sunUp = sstep(-0.03, 0.12, e), moonUp = sstep(-0.045, -0.13, e), kc = KEY.col, ki;
    if (sunUp > 0) { kc.copy(sunc); ki = Math.PI * 1.5 * sunUp * (1 - 0.86 * W.cloud * (0.6 + 0.4 * W.dark)) * (1 - 0.5 * DECAY); KEY.dir.set(-sdir.x, -Math.max(sdir.y, 0.045), -sdir.z); }
    else { kc.setRGB(0.36, 0.47, 0.76); ki = Math.PI * 0.34 * moonUp * (1 - W.cloud * 0.75); KEY.dir.set(-mdir.x, -Math.max(mdir.y, 0.3), -mdir.z); }
    KEY.dir.normalize(); SUNS.forEach(function (l) { l.color.copy(kc); l.intensity = ki; });
    hemi.color.copy(zen).lerp(hor, 0.5).multiplyScalar(1.25); hemi.groundColor.setRGB(0.25, 0.23, 0.2).multiplyScalar(0.35 + 0.65 * sstep(-0.1, 0.3, e));
    hemi.intensity = 0.3 + 0.6 * sstep(-0.15, 0.35, e) * (1 - 0.3 * W.dark) + 0.25 * W.cloud * sstep(0, 0.3, e);
    hemi.intensity += 0.22 * DECAY * sstep(-0.2, 0.2, e);
    /* sunlight thrown back up off the ground */
    var bo = sunUp > 0 ? ki * Math.max(sdir.y, 0) * 0.16 : 0; GU.uBounce.value.set([kc.r * bo, kc.g * bo * 0.92, kc.b * bo * 0.8, 0]);
    /* how much the air scatters: a little always, more at the ends of the day, a lot in fog and rain */
    var thick = sstep(3500, 300, W.ff); AIR.sun = (0.0016 * low + 0.0004 + 0.006 * thick) * (1 - 0.5 * W.cloud) * (ki > 0.02 ? 1 : 0); AIR.lamp = (0.0035 + 0.02 * thick + 0.004 * W.rain) * LIT.uNight.value;
    waterU.uSun.value.copy(sdir); waterU.uSunCol.value.copy(sunc).multiplyScalar(sunUp); waterU.uZen.value.copy(zen); waterU.uHor.value.copy(hor);
    waterU.uFogN.value = 1e8; waterU.uFogF.value = 1e9; waterU.uCloud.value = W.cloud; waterU.uWind.value = W.wind;
    /* the sky now lights the scene through the environment map, so the hemisphere fill is lighter */
    hemi.intensity *= scene.environment ? 0.55 : 1; hemi.intensity += 0.2 * sstep(0.3, 0.05, Math.abs(e - 0.05)); hemi.intensity *= Math.PI;
    updateEnv(dt);
    exposure = 0.95 + 0.72 * night + 0.25 * W.dark * (1 - night) + 0.5 * sstep(0.34, 0.06, e) * (1 - night);      /* v15: the camera opens up as the sun goes down */
    return e;
  }
  function setWeather(name, fromAuto, instant) {
    env.weather = name;
    if (instant) for (var k in WEATHERS[name]) W[k] = WEATHERS[name][k];
    if (!fromAuto) env.auto = false;
    var sel = $('weatherSel'); if (sel && !fromAuto) sel.value = name; else if (sel && fromAuto) sel.value = 'auto';
  }

  /* ---------- rain and snow that follow the camera ---------- */
  var PBOX = 70, precip = new THREE.Group(); scene.add(precip);
  var rainMat = new THREE.ShaderMaterial({
    uniforms: { uCam: { value: new THREE.Vector3() }, uTime: LIT.uTime, uAmt: { value: 0 }, uWind: WIND, uNight: LIT.uNight },
    vertexShader: [
      'attribute float aEnd; uniform vec3 uCam; uniform float uTime; uniform float uAmt; uniform float uWind; varying float vA;',
      'void main(){',
      '  vec3 p = position; p.y -= uTime * 24.0; p.x += uTime * 3.0 * uWind;',
      '  p = mod(p - uCam + ' + PBOX / 2 + '.0, ' + PBOX + '.0) + uCam - ' + PBOX / 2 + '.0;',
      '  p += vec3(-0.08 * uWind, 0.9, 0.0) * aEnd;',
      '  vA = uAmt * step(fract(position.x * 7.13 + position.z * 3.7), uAmt);',
      '  gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);',
      '}'
    ].join('\n'),
    fragmentShader: 'varying float vA; uniform float uNight; void main(){ gl_FragColor = linearToOutputTexel(vec4(vec3(0.55, 0.6, 0.66) * (1.0 - 0.7 * uNight), vA * 0.35)); }',
    transparent: true, depthWrite: false
  });
  var snowMat = new THREE.ShaderMaterial({
    uniforms: { uCam: { value: new THREE.Vector3() }, uTime: LIT.uTime, uAmt: { value: 0 }, uWind: WIND, uNight: LIT.uNight },
    vertexShader: [
      'uniform vec3 uCam; uniform float uTime; uniform float uAmt; uniform float uWind; varying float vA;',
      'void main(){',
      '  vec3 p = position; p.y -= uTime * 1.6; p.x += uTime * 1.2 * uWind + sin(uTime * 0.8 + position.y) * 1.2; p.z += cos(uTime * 0.6 + position.x) * 1.0;',
      '  p = mod(p - uCam + ' + PBOX / 2 + '.0, ' + PBOX + '.0) + uCam - ' + PBOX / 2 + '.0;',
      '  vA = uAmt * step(fract(position.x * 7.13 + position.z * 3.7), uAmt);',
      '  vec4 mv = viewMatrix * vec4(p, 1.0); gl_Position = projectionMatrix * mv; gl_PointSize = clamp(90.0 / -mv.z, 1.0, 9.0);',
      '}'
    ].join('\n'),
    fragmentShader: 'varying float vA; uniform float uNight; void main(){ vec2 d = gl_PointCoord - 0.5; float a = smoothstep(0.25, 0.1, dot(d, d)); gl_FragColor = linearToOutputTexel(vec4(vec3(0.95) * (1.0 - 0.75 * uNight), a * vA * 0.9)); }',
    transparent: true, depthWrite: false
  });
  (function () {
    var n = 9000, p = new Float32Array(n * 6), e = new Float32Array(n * 2);
    for (var i = 0; i < n; i++) {
      var x = Math.random() * PBOX, y = Math.random() * PBOX, z = Math.random() * PBOX;
      p.set([x, y, z, x, y, z], i * 6); e[i * 2] = 0; e[i * 2 + 1] = 1;
    }
    var g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(p, 3)); g.setAttribute('aEnd', new THREE.BufferAttribute(e, 1));
    var rain = new THREE.LineSegments(g, rainMat); rain.frustumCulled = false; precip.add(rain);
    var m = 7000, q = new Float32Array(m * 3);
    for (i = 0; i < m * 3; i++) q[i] = Math.random() * PBOX;
    var g2 = new THREE.BufferGeometry(); g2.setAttribute('position', new THREE.BufferAttribute(q, 3));
    var snow = new THREE.Points(g2, snowMat); snow.frustumCulled = false; precip.add(snow);
  })();
  function updatePrecip() {
    rainMat.uniforms.uCam.value.copy(camera.position); snowMat.uniforms.uCam.value.copy(camera.position);
    rainMat.uniforms.uAmt.value = W.rain; snowMat.uniforms.uAmt.value = W.snow;
    precip.visible = W.rain > 0.02 || W.snow > 0.02;
  }

