
  /* ==========================================================
     FROM THE SCENE TO THE SCREEN (v18)
     The scene is drawn once into a picture with real light levels. Everything after that works from that picture and its depth:
     soft shading in corners (taken from the indirect light only), light in the air, mist, lens blur, smoothing over time,
     motion blur, glow round lights, the eye getting used to the light, and the film print at the end.
     ========================================================== */
  var postCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1), quadGeo = new THREE.PlaneGeometry(2, 2);
  var film = { on: true, grain: 0.6, ao: true, blur: true };
  var VIEW = { w: 2, h: 2, rw: 2, rh: 2, n: 0, cut: true, scale: 1, last: new THREE.Matrix4(), lastPos: new THREE.Vector3(), lastDir: new THREE.Vector3(), movers: [], dof: 0, focus: 10, ms: 0, fps: 60 };
  var HF = THREE.HalfFloatType, FL32 = THREE.FloatType;
  function rt(w, h, o) { return new THREE.WebGLRenderTarget(Math.max(1, Math.round(w)), Math.max(1, Math.round(h)), Object.assign({ type: HF, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, depthBuffer: false }, o || {})); }
  var NEAREST = { minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter };
  var T = {};
  /* onlyScale: the window is the same and only the resolution the street is drawn at has changed; the finished pictures stay */
  function makeTargets(w, h, onlyScale) {
    for (var k in T) if (T[k] && T[k].dispose && !(onlyScale && /^([hdu]\d|mb|lum\d)$/.test(k))) T[k].dispose();
    VIEW.w = Math.max(2, Math.round(w * DPR)); VIEW.h = Math.max(2, Math.round(h * DPR));
    var s = VIEW.scale, rw = VIEW.rw = Math.max(2, Math.round(VIEW.w * s)), rh = VIEW.rh = Math.max(2, Math.round(VIEW.h * s)), W = VIEW.w, H = VIEW.h;
    T.main = rt(rw, rh, { depthBuffer: true, samples: GFX.q.msaa }); T.main.depthTexture = new THREE.DepthTexture(rw, rh, THREE.UnsignedIntType);
    T.z0 = rt(rw, rh, Object.assign({ type: FL32, format: THREE.RedFormat }, NEAREST)); T.z1 = rt(rw, rh, Object.assign({ type: FL32, format: THREE.RedFormat }, NEAREST));
    T.ao = rt(rw / 2, rh / 2, { type: THREE.UnsignedByteType }); T.aob = rt(rw / 2, rh / 2, { type: THREE.UnsignedByteType });
    T.vol = rt(rw / 2, rh / 2); T.volb = rt(rw / 2, rh / 2); T.ray = rt(rw / 4, rh / 4);
    T.comp = rt(rw, rh); T.dof = rt(rw, rh);
    if (onlyScale) return;
    T.h0 = rt(W, H); T.h1 = rt(W, H); T.mb = rt(W, H);
    T.lum0 = rt(1, 1, NEAREST); T.lum1 = rt(1, 1, NEAREST);
    for (var i = 0; i < 6; i++) { T['d' + i] = rt(W / (2 << i), H / (2 << i)); if (i < 5) T['u' + i] = rt(W / (2 << i), H / (2 << i)); }
    rtPrev.setSize(Math.round(W / 2), Math.round(H / 2));
    VIEW.cut = true;
  }
  var VS = 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }';
  function pmat(frag, uniforms) { return new THREE.ShaderMaterial({ uniforms: uniforms, vertexShader: VS, fragmentShader: 'varying vec2 vUv;\n' + frag, depthTest: false, depthWrite: false }); }
  /* values every pass may use */
  var PU = {
    tZ: { value: null }, uTan: { value: new THREE.Vector2() }, uCam: { value: new THREE.Matrix3() }, uEye: { value: new THREE.Vector3() }, uRS: { value: new THREE.Vector2() }, uOS: { value: new THREE.Vector2() },
    uJ: { value: new THREE.Vector2() }, uPVP: { value: new THREE.Matrix4() }, uN: { value: 0 }, uNF: { value: new THREE.Vector2() }, uTime: LIT.uTime,
    uMI: { value: fa(16 * 12) }, uMD: { value: fa(16 * 12) }, uMB: { value: fa(4 * 12) }, uMN: { value: 0 }
  };
  function PUs(o) { return Object.assign({}, PU, o); }
  var PH_ = [
    'uniform highp sampler2D tZ; uniform vec2 uTan; uniform mat3 uCam; uniform vec3 uEye; uniform vec2 uRS; uniform vec2 uOS; uniform vec2 uJ; uniform mat4 uPVP; uniform float uN; uniform float uTime;', IGN,
    'float zAt(vec2 uv){ return textureLod(tZ, uv, 0.0).r; }',
    'vec3 vpos(vec2 uv){ float z = zAt(uv); return vec3((uv * 2.0 - 1.0) * uTan * z, -z); }',
    'vec3 rayTo(vec2 uv){ return uCam * vec3((uv * 2.0 - 1.0) * uTan, -1.0); }',
    'float lum(vec3 c){ return dot(c, vec3(0.2126, 0.7152, 0.0722)); }',
    'vec2 vog(int i, float n, float a){ float r = sqrt((float(i) + 0.5) / n), t = float(i) * 2.39996323 + a; return vec2(cos(t), sin(t)) * r; }'
  ].join('\n') + '\n';
  /* where the thing at this place on the screen was on the last picture: cars move with their own boxes, the rest stands still */
  var REPROJ = [
    'uniform mat4 uMI[12]; uniform mat4 uMD[12]; uniform vec4 uMB[12]; uniform float uMN;',
    'vec2 wasAt(vec2 uv, float z){',
    '  vec3 P = uEye + rayTo(uv) * z;',
    '  if (z < 400.0) for (int i = 0; i < 12; i++) { if (float(i) >= uMN) break; vec3 q = abs((uMI[i] * vec4(P, 1.0)).xyz - vec3(0.0, uMB[i].w, 0.0)); if (all(lessThan(q, uMB[i].xyz))) { P = (uMD[i] * vec4(P, 1.0)).xyz; break; } }',
    '  vec4 c = uPVP * vec4(P, 1.0); return c.xy / c.w * 0.5 + 0.5; }'
  ].join('\n') + '\n';

  /* ---------- depth in metres ---------- */
  var zPass = pmat('uniform highp sampler2D tD; uniform vec2 uNF; void main(){ float d = textureLod(tD, vUv, 0.0).r; gl_FragColor = vec4(d > 0.9999999 ? 1.0e5 : uNF.x * uNF.y / (uNF.y - d * (uNF.y - uNF.x)), 0.0, 0.0, 1.0); }', { tD: { value: null }, uNF: PU.uNF });

  /* ---------- shading where surfaces meet, and under things: how much of the half-sphere over each point is open ---------- */
  var aoPass = pmat(PH_ + [
    'uniform float uSl;',
    'void main(){',
    '  vec3 P = vpos(vUv); if (P.z < -300.0) { gl_FragColor = vec4(1.0); return; }',
    '  vec2 px = 1.0 / uRS; vec3 r = vpos(vUv + vec2(px.x, 0.0)) - P, l = P - vpos(vUv - vec2(px.x, 0.0)), u = vpos(vUv + vec2(0.0, px.y)) - P, d = P - vpos(vUv - vec2(0.0, px.y));',
    '  vec3 N = normalize(cross(abs(r.z) < abs(l.z) ? r : l, abs(u.z) < abs(d.z) ? u : d)), V = normalize(-P); P += N * (-P.z) * 0.0015;',
    '  float R = 1.1 + 0.012 * -P.z, rad = min(R / (-P.z * uTan.y) * 0.5, 0.24), n1 = ign(gl_FragCoord.xy + uN * 5.588238), n2 = fract(n1 * 7.31 + uN * 0.618034), vis = 0.0;',
    '  for (int s = 0; s < 3; s++) { if (float(s) >= uSl) break; float ph = (float(s) + n1) * 3.14159265 / uSl; vec2 dir = vec2(cos(ph), sin(ph)); vec3 D = vec3(dir, 0.0), oD = D - dot(D, V) * V, ax = normalize(cross(D, V)), pN = N - ax * dot(N, ax); float pl = length(pN) + 1e-5, cn = clamp(dot(pN, V) / pl, -1.0, 1.0), n = sign(dot(oD, pN)) * acos(cn);',
    '    for (int sd = 0; sd < 2; sd++) { float sg = sd == 0 ? -1.0 : 1.0, hc = cos(n + sg * 1.5707963); float lo = hc;',
    '      for (int k = 0; k < 4; k++) { float f = (float(k) + n2) / 4.0; f = f * f + 0.012; vec3 S = vpos(vUv + dir * sg * rad * f * vec2(uTan.y / uTan.x, 1.0)) - P; float L = length(S); float c = dot(S / L, V); hc = max(hc, mix(c, lo, smoothstep(R * 0.35, R, L))); }',
    '      float h = n + clamp(sg * acos(clamp(hc, -1.0, 1.0)) - n, -1.5707963, 1.5707963); vis += pl * 0.25 * (cn + 2.0 * h * sin(n) - cos(2.0 * h - n)); } }',
    '  gl_FragColor = vec4(vec3(clamp(vis / uSl, 0.0, 1.0)), 1.0); }'
  ].join('\n'), PUs({ uSl: { value: 2 } }));
  var AOBLUR = function (comp) { return PH_ + 'uniform sampler2D tIn; uniform vec2 uDir; void main(){ float z = zAt(vUv), w = 1.0; vec4 s = texture2D(tIn, vUv); for (int i = -3; i <= 3; i++) { if (i == 0) continue; vec2 q = vUv + uDir * float(i); float g = exp(-float(i * i) * 0.13) * (1.0 - smoothstep(0.02, 0.06, abs(zAt(q) - z) / z)); s += texture2D(tIn, q) * g; w += g; } gl_FragColor = s / w; }'; };
  var edgeBlur = pmat(AOBLUR(), PUs({ tIn: { value: null }, uDir: { value: new THREE.Vector2() } }));

  /* ---------- light in the air: the sun or moon between shadows, street lamps, the headlights' beams ---------- */
  var volU = PUs({ tS1: { value: null }, tS2: { value: null }, uM1: { value: new THREE.Matrix4() }, uM2: { value: new THREE.Matrix4() }, uKey: { value: new THREE.Color() }, uKeyD: { value: new THREE.Vector3() }, uDen: { value: 0 }, uSteps: { value: 16 },
    uLampP: GU.uLampP, uLampC: GU.uLampC, uLampN: GU.uLampN, uHead: { value: new THREE.Vector4() }, uHeadD: { value: new THREE.Vector3(1, 0, 0) }, uLampDen: { value: 0 }, uBeamP: GU.uBeamP, uBeamD: GU.uBeamD });
  var volPass = pmat(PH_ + [
    'uniform highp sampler2D tS1; uniform highp sampler2D tS2; uniform mat4 uM1; uniform mat4 uM2; uniform vec3 uKey; uniform vec3 uKeyD; uniform float uDen; uniform float uSteps; uniform vec4 uLampP[' + NL + ']; uniform vec4 uLampC[' + NL + ']; uniform vec4 uLampN; uniform vec4 uHead; uniform vec3 uHeadD; uniform float uLampDen; uniform vec4 uBeamP[' + NBEAM + ']; uniform vec4 uBeamD[' + NBEAM + '];',
    'float openTo(vec3 P){ vec3 c = (uM1 * vec4(P, 1.0)).xyz; vec2 q = abs(c.xy - 0.5); if (max(q.x, q.y) < 0.495) return step(c.z - 0.0002, textureLod(tS1, c.xy, 0.0).r); c = (uM2 * vec4(P, 1.0)).xyz; q = abs(c.xy - 0.5); if (max(q.x, q.y) < 0.495) return step(c.z - 0.0002, textureLod(tS2, c.xy, 0.0).r); return 1.0; }',
    'void main(){',
    '  float z = zAt(vUv); vec3 R = rayTo(vUv); float rl = length(R), L = min(z * rl, 220.0); R /= rl; vec3 acc = vec3(0.0);',
    '  float j = ign(gl_FragCoord.xy + uN * 5.588238);',
    '  float mu = dot(R, -uKeyD), ph = 0.25 + 1.6 * pow(max(mu, 0.0), 6.0) + 1.5 * pow(max(mu, 0.0), 40.0);',
    '  if (uDen > 0.0) { float s0 = 0.0; for (int i = 0; i < 32; i++) { if (float(i) >= uSteps) break; float f = (float(i) + j) / uSteps, t = L * f * sqrt(f), dt = L * 1.5 * sqrt(f) / uSteps; vec3 P = uEye + R * t; acc += uKey * ph * uDen * (z > 9.0e4 ? 0.35 : 0.8) * openTo(P) * exp(-max(P.y - uEye.y, 0.0) * 0.03) * dt; } }',
    '  if (uLampDen > 0.0) {',
    /* the light a lamp throws into the air along a line of sight has an exact answer */
    '    for (int i = 0; i < ' + NL + '; i++) { if (float(i) >= uLampN.x) break; vec3 q = uEye - uLampP[i].xyz; float b = dot(q, R), c = dot(q, q), s = 1.0 / sqrt(max(c - b * b, 0.02)), I = s * (atan((L + b) * s) - atan(b * s)); acc += uLampC[i].rgb * uLampP[i].w * I * uLampDen; }',
    '    if (uHead.w > 0.0) { for (int i = 0; i < 12; i++) { float f = (float(i) + j) / 12.0, t = min(L, 60.0) * f * f, dt = min(L, 60.0) * 2.0 * f / 12.0; vec3 q = uEye + R * t - uHead.xyz; float d = length(q) + 0.01; float cn = smoothstep(0.9, 0.99, dot(q / d, uHeadD)); acc += vec3(1.0, 0.88, 0.68) * uHead.w * cn / (d * d + 2.0) * uLampDen * dt; } }',
    '    for (int k = 0; k < ' + NBEAM + '; k++) { if (float(k) >= uLampN.y) break; for (int i = 0; i < 6; i++) { float f = (float(i) + j) / 6.0, t = L * f, dt = L / 6.0; vec3 q = uEye + R * t - uBeamP[k].xyz; float d = length(q) + 0.01; acc += vec3(1.0, 0.86, 0.62) * uBeamP[k].w * smoothstep(0.9, 0.99, dot(q / d, uBeamD[k].xyz)) / (d * d + 4.0) * uLampDen * dt; } } }',
    '  gl_FragColor = vec4(min(acc, vec3(30.0)), 1.0); }'
  ].join('\n'), volU);
  /* v15: shafts of light. From each point, look towards the sun and count how much open sky is on the way. */
  var rayPass = pmat(PH_ + [
    'uniform vec2 uSunUV; uniform float uAsp;',
    'void main(){ vec2 dir = uSunUV - vUv; float acc = 0.0, j = ign(gl_FragCoord.xy + uN * 5.588238);',
    '  for (int i = 0; i < 20; i++) { float t = (float(i) + j) / 20.0; vec2 q = vUv + dir * t; if (q.x < 0.0 || q.y < 0.0 || q.x > 1.0 || q.y > 1.0) continue; vec2 e = (uSunUV - q) * vec2(uAsp, 1.0); acc += step(9.0e4, zAt(q)) * exp(-dot(e, e) * 9.0) * (0.35 + 0.65 * t); }',
    '  vec2 far = dir * vec2(uAsp, 1.0); gl_FragColor = vec4(vec3(acc / 20.0 * exp(-dot(far, far) * 0.9)), 1.0); }'
  ].join('\n'), PUs({ uSunUV: { value: new THREE.Vector2() }, uAsp: { value: 1 } }));

  /* ---------- putting it together: corners, air and mist ---------- */
  var compU = PUs({ tC: { value: null }, tAO: { value: null }, tVol: { value: null }, tRay: { value: null }, uAO: { value: 1 }, uFogC: { value: new THREE.Color() }, uFogR: { value: new THREE.Vector2() }, uHz: { value: new THREE.Color() }, uHzSun: { value: new THREE.Color() }, uSunD: { value: new THREE.Vector3() }, uHaze: { value: 0 }, uRay: { value: 0 } });
  var compPass = pmat(PH_ + [
    'uniform sampler2D tC; uniform sampler2D tAO; uniform sampler2D tVol; uniform sampler2D tRay; uniform float uAO; uniform vec3 uFogC; uniform vec2 uFogR; uniform vec3 uHz; uniform vec3 uHzSun; uniform vec3 uSunD; uniform float uHaze; uniform float uRay;',
    /* half-size pictures laid over the full one: only from neighbours at the same depth */
    'vec4 up(sampler2D t, float z){ vec2 hs = uRS * 0.5, p = vUv * hs - 0.5, b = floor(p), f = p - b; vec4 s = vec4(0.0); float w = 0.0; for (int i = 0; i < 4; i++) { vec2 o = vec2(float(i & 1), float(i >> 1)), q = (b + o + 0.5) / hs; float g = mix(1.0 - f.x, f.x, o.x) * mix(1.0 - f.y, f.y, o.y) * (1.0 / (0.01 + abs(zAt(q) - z) / z)) + 1e-5; s += textureLod(t, q, 0.0) * g; w += g; } return s / w; }',
    'void main(){',
    '  vec4 c4 = textureLod(tC, vUv, 0.0); vec3 c = max(c4.rgb, vec3(0.0)); float z = zAt(vUv);',
    '  if (z < 9.0e4) {',
    '    float ao = up(tAO, z).r; ao = mix(1.0, ao, uAO * (1.0 - smoothstep(180.0, 290.0, z))); c *= 1.0 - clamp(c4.a, 0.0, 1.0) * (1.0 - ao * (0.9 + 0.1 * ao));',
    '    vec3 ray = rayTo(vUv); float L = length(ray) * z; ray = normalize(ray); float sg = pow(max(dot(ray, uSunD), 0.0), 7.0);',
    /* the air itself: blue goes first, and there is less of it the higher one stands, so from the mountain the whole town lies clear */
    '    float fx = clamp((L - uFogR.x) / (uFogR.y - uFogR.x), 0.0, 1.0), y0 = max(uEye.y, 0.0) / 850.0, y1 = max(uEye.y + ray.y * L, 0.0) / 850.0, da = abs(y1 - y0) < 0.002 ? exp(-y0) : (exp(-y0) - exp(-y1)) / (y1 - y0); da = mix(1.0, da, smoothstep(3000.0, 12000.0, uFogR.y));',
    '    vec3 fd = 1.0 - exp(-(fx * fx * 1.9 + fx * 0.85) * da * vec3(0.84, 1.0, 1.22)); fd = mix(fd, vec3(1.0), smoothstep(0.9, 1.0, fx));',
    '    c = mix(c, uFogC * mix(vec3(0.80, 0.93, 1.08), vec3(1.0), fx) + uHzSun * sg * 0.25, fd);',
    /* mist: thickest at sea level, thinning with height, glowing towards the sun */
    '    if (uHaze > 0.0) { float a = ray.y * L / 130.0, k = exp(-max(uEye.y, 0.0) / 130.0) * (abs(a) < 0.002 ? 1.0 : (1.0 - exp(-max(a, -30.0))) / a), amt = 1.0 - exp(-uHaze * max(L - 25.0, 0.0) * k); c = mix(c, uHz + uHzSun * sg * 0.55, clamp(amt, 0.0, 0.97)); }',
    '  }',
    '  c += up(tVol, min(z, 9.0e4)).rgb; if (uRay > 0.0) c += uHzSun * texture2D(tRay, vUv).r * uRay;',
    '  gl_FragColor = vec4(min(c, vec3(400.0)), 1.0); }'
  ].join('\n'), compU);

  /* ---------- a long lens: what is not in focus goes soft ---------- */
  var dofU = PUs({ tC: { value: null }, uF: { value: new THREE.Vector2() } });
  var dofPass = pmat(PH_ + [
    'uniform sampler2D tC; uniform vec2 uF;',       /* distance in focus; blur in parts of the picture's height per (1/f - 1/z) */
    'float coc(float z){ return min(abs(1.0 / uF.x - 1.0 / z) * uF.y, 0.016); }',
    'void main(){ float z = zAt(vUv), c0 = coc(z); vec3 s = textureLod(tC, vUv, 0.0).rgb; float w = 1.0, a = ign(gl_FragCoord.xy + uN * 5.588238) * 6.2831853, m = 0.0; vec2 as = vec2(uTan.y / uTan.x, 1.0);',
    '  for (int i = 0; i < 22; i++) { vec2 o = vog(i, 22.0, a); float r = length(o); vec2 q = vUv + o * as * 0.016; float zz = zAt(q), c = coc(zz); if (zz > z) c = min(c, c0 * 1.3); float g = smoothstep(r * 0.016 - 0.0012, r * 0.016 + 0.0006, c); vec3 t = textureLod(tC, q, 0.0).rgb; g *= 1.0 + min(lum(t), 8.0) * 0.25; s += t * g; w += g; }',
    '  gl_FragColor = vec4(s / w, 1.0); }'
  ].join('\n'), dofU);

  /* ---------- smoothing over time: each picture is drawn a fraction of a pixel aside and added to the ones before ---------- */
  var taaU = PUs({ tC: { value: null }, tH: { value: null }, uCut: { value: 1 } });
  var taaPass = pmat(PH_ + REPROJ + [
    'uniform sampler2D tC; uniform sampler2D tH; uniform float uCut;',
    'vec3 enc(vec3 c){ c = c / (1.0 + lum(c)); return vec3(dot(c, vec3(0.25, 0.5, 0.25)), dot(c, vec3(0.5, 0.0, -0.5)), dot(c, vec3(-0.25, 0.5, -0.25))); }',
    'vec3 dec(vec3 y){ float t = y.x - y.z; vec3 c = max(vec3(t + y.y, y.x + y.z, t - y.y), vec3(0.0)); return c / max(1.0 - lum(c), 0.002); }',
    /* the history is read with a sharp five-tap filter, so that it does not go soft as it is carried along */
    'vec3 hist(vec2 uv){ vec2 p = uv * uOS, c = floor(p - 0.5) + 0.5, f = p - c, w0 = f * (-0.5 + f * (1.0 - 0.5 * f)), w1 = 1.0 + f * f * (-2.5 + 1.5 * f), w2 = f * (0.5 + f * (2.0 - 1.5 * f)), w3 = f * f * (-0.5 + 0.5 * f), w12 = w1 + w2, t0 = (c - 1.0) / uOS, t3 = (c + 2.0) / uOS, t12 = (c + w2 / w12) / uOS;',
    '  vec3 s = textureLod(tH, vec2(t12.x, t0.y), 0.0).rgb * w12.x * w0.y + textureLod(tH, vec2(t0.x, t12.y), 0.0).rgb * w0.x * w12.y + textureLod(tH, t12, 0.0).rgb * w12.x * w12.y + textureLod(tH, vec2(t3.x, t12.y), 0.0).rgb * w3.x * w12.y + textureLod(tH, vec2(t12.x, t3.y), 0.0).rgb * w12.x * w3.y;',
    '  return max(s / (w12.x * w0.y + w0.x * w12.y + w12.x * w12.y + w3.x * w12.y + w12.x * w3.y), vec3(0.0)); }',
    'void main(){',
    '  vec2 p = (vUv + uJ) * uRS, b = floor(p); ivec2 mx = ivec2(uRS) - 1; vec3 s = vec3(0.0), m1 = vec3(0.0), m2 = vec3(0.0), lo = vec3(1e3), hi = vec3(-1e3); float w = 0.0, zc = 1e6, k = uOS.x / uRS.x, wm = 0.0;',
    '  for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) { ivec2 q = clamp(ivec2(b) + ivec2(x, y), ivec2(0), mx); vec3 c = enc(min(max(vec3(0.0), texelFetch(tC, q, 0).rgb), vec3(400.0))); vec2 d = (vec2(q) + 0.5 - p) * k; float g = exp(-1.9 * dot(d, d)); s += c * g; w += g; wm = max(wm, g); m1 += c; m2 += c * c; lo = min(lo, c); hi = max(hi, c); zc = min(zc, texelFetch(tZ, q, 0).r); }',
    '  s /= w; vec2 pu = wasAt(vUv, zc);',
    '  if (uCut > 0.5 || pu.x < 0.0 || pu.y < 0.0 || pu.x > 1.0 || pu.y > 1.0) { gl_FragColor = vec4(dec(s), 1.0); return; }',
    '  m1 /= 9.0; vec3 sd = sqrt(max(m2 / 9.0 - m1 * m1, vec3(0.0))); float mv = length((pu - vUv) * uOS);',
    '  vec3 h = enc(min(max(vec3(0.0), hist(pu)), vec3(400.0))), e = sd * mix(1.5, 1.0, clamp(mv * 0.1, 0.0, 1.0)) + 0.0015; vec3 dl = h - m1, a = abs(dl / e); float mxa = max(a.x, max(a.y, a.z)); if (mxa > 1.0) h = m1 + dl / mxa;',
    '  float al = mix(0.055, 0.10, clamp(mv * 0.08, 0.0, 1.0)) * clamp(wm * 1.5, 0.35, 1.0);',
    '  gl_FragColor = vec4(dec(mix(h, s, al)), 1.0); }'
  ].join('\n'), taaU);
  var copyPass = pmat('uniform sampler2D tC; void main(){ gl_FragColor = vec4(min(textureLod(tC, vUv, 0.0).rgb, vec3(60.0)), 1.0); }', { tC: { value: null } });

  /* ---------- motion blur ---------- */
  var mbU = PUs({ tC: { value: null }, uSh: { value: 0.5 } });
  var mbPass = pmat(PH_ + REPROJ + [
    'uniform sampler2D tC; uniform float uSh;',
    'void main(){ float z = zAt(vUv); vec2 v = (vUv - wasAt(vUv, z)) * uSh; float l = length(v * uOS); vec3 c = textureLod(tC, vUv, 0.0).rgb; if (l < 0.7) { gl_FragColor = vec4(c, 1.0); return; } v *= min(1.0, 42.0 / l);',
    '  float j = ign(gl_FragCoord.xy + uN * 5.588238) - 0.5, w = 1.0; for (int i = 0; i < 10; i++) { vec2 q = vUv + v * ((float(i) + 0.5 + j) / 10.0 - 0.5); if (q.x < 0.0 || q.y < 0.0 || q.x > 1.0 || q.y > 1.0) continue; float g = step(z * 0.93 - 0.3, zAt(q)); c += textureLod(tC, q, 0.0).rgb * g; w += g; }',
    '  gl_FragColor = vec4(c / w, 1.0); }'
  ].join('\n'), mbU);

  /* ---------- glow: the picture made smaller and smaller, then added up again ---------- */
  var downU = { tC: { value: null }, uPx: { value: new THREE.Vector2() }, uFirst: { value: 0 }, uTh: { value: 2 } };
  var downPass = pmat([
    'uniform sampler2D tC; uniform vec2 uPx; uniform float uFirst; uniform float uTh;',
    'vec3 T(float x, float y){ vec3 c = textureLod(tC, vUv + vec2(x, y) * uPx, 0.0).rgb; if (uFirst > 0.5) { float l = max(c.r, max(c.g, c.b)), k = clamp(l - uTh * 0.5, 0.0, uTh); k = k * k / (2.0 * uTh + 1e-4); c *= max(k, l - uTh) / max(l, 1e-4); c /= 1.0 + max(c.r, max(c.g, c.b)) * 0.06; } return c; }',
    'void main(){ vec3 c = T(0.0, 0.0) * 0.125 + (T(-2.0, 2.0) + T(2.0, 2.0) + T(-2.0, -2.0) + T(2.0, -2.0)) * 0.03125 + (T(0.0, 2.0) + T(2.0, 0.0) + T(-2.0, 0.0) + T(0.0, -2.0)) * 0.0625 + (T(-1.0, 1.0) + T(1.0, 1.0) + T(-1.0, -1.0) + T(1.0, -1.0)) * 0.125; gl_FragColor = vec4(c, 1.0); }'
  ].join('\n'), downU);
  var upU = { tC: { value: null }, tB: { value: null }, uPx: { value: new THREE.Vector2() }, uA: { value: new THREE.Color(1, 1, 1) }, uB: { value: new THREE.Color(1, 1, 1) } };
  var upPass = pmat('uniform sampler2D tC; uniform sampler2D tB; uniform vec2 uPx; uniform vec3 uA; uniform vec3 uB; vec3 T(float x, float y){ return textureLod(tC, vUv + vec2(x, y) * uPx, 0.0).rgb; } void main(){ vec3 c = T(0.0, 0.0) * 4.0 + (T(1.0, 0.0) + T(-1.0, 0.0) + T(0.0, 1.0) + T(0.0, -1.0)) * 2.0 + T(1.0, 1.0) + T(-1.0, 1.0) + T(1.0, -1.0) + T(-1.0, -1.0); gl_FragColor = vec4(c / 16.0 * uA + textureLod(tB, vUv, 0.0).rgb * uB, 1.0); }', upU);
  /* ---------- the eye gets used to the light, a little ---------- */
  var lumU = { tC: { value: null }, tL: { value: null }, uK: { value: 1 }, uE: { value: 1 } };
  var lumPass = pmat('uniform sampler2D tC; uniform sampler2D tL; uniform float uK; uniform float uE; void main(){ float s = 0.0; for (int y = 0; y < 8; y++) for (int x = 0; x < 8; x++) { vec2 q = (vec2(float(x), float(y)) + 0.5) / 8.0; vec3 c = textureLod(tC, q, 5.0).rgb; s += log(max(dot(c, vec3(0.2126, 0.7152, 0.0722)) * uE, 0.004)); } float t = clamp(pow(0.2 / exp(s / 64.0), 0.34), 0.72, 1.5), l = textureLod(tL, vec2(0.5), 0.0).r; gl_FragColor = vec4(l > 0.0 ? mix(l, t, uK) : t, 0.0, 0.0, 1.0); }', lumU);

  /* ==========================================================
     THE FILM LOOK: warm faded print colours, halation round lights, grain, vignette
     ========================================================== */
  var finalPass = new THREE.ShaderMaterial({
    uniforms: { tScene: { value: null }, tGlow: { value: null }, tLum: { value: null }, uPx: { value: new THREE.Vector2() }, uTime: LIT.uTime,
                uGrain: { value: 0.6 }, uFilm: { value: 1 }, uExp: { value: 1 }, uSharp: { value: 0.35 },
                uDesat: { value: 0 }, uWhite: { value: 0 }, uTint: { value: new THREE.Color(1, 0.8, 0.52) }, uTintA: { value: 0 }, uLeak: { value: 0 }, uWob: { value: 0 } },
    vertexShader: VS,
    fragmentShader: [
      'uniform sampler2D tScene; uniform sampler2D tGlow; uniform sampler2D tLum; uniform vec2 uPx; uniform float uTime; uniform float uGrain; uniform float uFilm; uniform float uExp; uniform float uSharp;',
      'uniform float uDesat; uniform float uWhite; uniform vec3 uTint; uniform float uTintA; uniform float uLeak; uniform float uWob;',
      'varying vec2 vUv;',
      'vec3 aces(vec3 x){ return clamp((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14), 0.0, 1.0); }',
      'float h12(vec2 p){ vec3 p3 = fract(vec3(p.xyx) * 0.1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }',
      'vec3 tap(vec2 uv){ return texture2D(tScene, uv).rgb; }',
      'void main(){',
      '  vec2 uv = vUv; float fr = floor(mod(uTime, 600.0) * 24.0);',
      '  if (uWob > 0.001) uv.x += uWob * (0.006 * sin(uv.y * 9.0 + uTime * 5.0) + 0.02 * smoothstep(0.02, 0.0, abs(uv.y - fract(uTime * 0.23))) * sin(uTime * 60.0));',
      '  vec2 cd = uv - 0.5; float r2 = dot(cd, cd), E = uExp * texture2D(tLum, vec2(0.5)).r; vec3 c = tap(uv);',
      '  if (uFilm > 0.5) { vec2 o = cd * r2 * 0.009; c.r = tap(uv + o).r; c.b = tap(uv - o).b; }',
      /* give back the edge that smoothing takes, without rings round bright things */
      '  { vec3 a = tap(uv + vec2(uPx.x, 0.0)), b = tap(uv - vec2(uPx.x, 0.0)), d = tap(uv + vec2(0.0, uPx.y)), e = tap(uv - vec2(0.0, uPx.y)), m = (a + b + d + e) * 0.25, lo = min(min(a, b), min(d, e)), hi = max(max(a, b), max(d, e)); c = clamp(c + (c - m) * uSharp, min(lo, c) * 0.9, max(hi, c) * 1.1); }',
      '  c += texture2D(tGlow, uv).rgb * (uFilm > 0.5 ? vec3(1.0, 0.8, 0.64) : vec3(0.75));',
      '  c = aces(c * E);',
      '  c = pow(c, vec3(1.0 / 2.2));',
      '  float lq = dot(c, vec3(0.299, 0.587, 0.114)); c = mix(c, vec3(lq) * vec3(1.0, 0.99, 0.96), uDesat);',
      '  c = mix(c, c * uTint * 1.15, uTintA);',
      '  if (uFilm > 0.5) {',
      '    float l = dot(c, vec3(0.299, 0.587, 0.114));',
      '    c = mix(vec3(l), c, 1.1);',
      '    c += vec3(0.034, 0.008, -0.03) * smoothstep(0.35, 1.0, l) + vec3(0.004, 0.004, 0.03) * (1.0 - smoothstep(0.0, 0.45, l));',
      '    c *= vec3(1.025, 1.0, 0.94);',
      '    c = mix(c, c * c * (3.0 - 2.0 * c), 0.42);',
      '    c = 0.036 * vec3(1.05, 0.9, 1.0) + c * 0.95;',
      /* light getting into the camera at the edge of the frame, now and then */
      '    if (uLeak > 0.001) { float ll = smoothstep(0.55, 0.0, uv.x + 0.12 * sin(uv.y * 5.0 + uTime * 0.4)) * (0.6 + 0.4 * sin(uv.y * 3.0 - uTime * 0.7)); c = 1.0 - (1.0 - c) * (1.0 - vec3(1.0, 0.36, 0.1) * ll * uLeak); }',
      '    float vig = smoothstep(0.9, 0.2, length(cd * vec2(1.0, 0.8)));',
      '    c *= mix(0.78, 1.0, vig);',
      '    vec2 fc = gl_FragCoord.xy;',
      '    float gn = h12(fc + fract(uTime * 7.31) * vec2(97.0, 57.0)) + h12(floor(fc * 0.5) + fract(uTime * 3.17) * vec2(41.0, 13.0)) - 1.0;',
      '    c += gn * uGrain * (0.022 + 0.034 * (1.0 - l));',
      /* a fleck of dust in the gate now and then */
      '    vec2 dc = floor(fc / 13.0); float sp = 0.0; if (h12(dc + fr * 1.37) > 0.99982) { vec2 dq = fract(fc / 13.0) - 0.5 + 0.4 * (vec2(h12(dc + 3.1), h12(dc + 7.7)) - 0.5); float ds = 0.07 + 0.13 * h12(dc + 5.3); sp = 0.7 * smoothstep(ds, ds * 0.4, length(dq * vec2(1.0, 0.5 + h12(dc + 9.1)))); }',
      '    c = mix(c, vec3(0.08), sp * uGrain);',
      '  }',
      '  c = mix(c, vec3(0.985, 0.975, 0.955), uWhite);',
      '  c += (h12(gl_FragCoord.xy + 0.37) - 0.5) / 255.0;',
      '  gl_FragColor = vec4(clamp(c, 0.0, 1.0), 1.0);',
      '}'
    ].join('\n'), depthTest: false, depthWrite: false
  });

  var passScene = new THREE.Scene(), passQuad = new THREE.Mesh(quadGeo, zPass); passScene.add(passQuad); passQuad.frustumCulled = false; passScene.matrixWorldAutoUpdate = false;
  function pass(mat, target, face, mip) { passQuad.material = mat; renderer.setRenderTarget(target, face, mip); renderer.render(passScene, postCam); }

  /* ---------- reflections of the surroundings: one side of a small cube round the car is drawn on each picture ---------- */
  var probeCam = new THREE.CubeCamera(0.25, 1400, rtProbe), probeN = 0, probePos = new THREE.Vector3(), PROBE = { on: 0, warm: 0 };
  probeCam.coordinateSystem = renderer.coordinateSystem; probeCam.updateCoordinateSystem(); probeCam.children.forEach(function (c) { c.layers.set(0); });
  function drawProbe(x, y, z) {
    var f = probeN++ % 6; if (Math.hypot(x - probePos.x, z - probePos.z) > 60) PROBE.warm = 0;
    probePos.set(x, y, z); probeCam.position.copy(probePos); probeCam.updateMatrixWorld();
    var gn2 = GU.uGN.value[2], keep = GU.uGN.value[3]; GU.uGN.value[2] = 0; GU.uGN.value[3] = 0;
    SCATTER.fill('probe', probeCam.children[f], x, z, 0);
    renderer.setRenderTarget(rtFace); renderer.autoClear = true; renderer.render(scene, probeCam.children[f]); renderer.autoClear = false;
    copyPass.uniforms.tC.value = rtFace.texture; rtProbe.texture.generateMipmaps = f === 5 || PROBE.warm < 6; pass(copyPass, rtProbe, f);
    GU.uGN.value[2] = gn2; PROBE.warm++; GU.uGN.value[3] = PROBE.warm >= 6 ? 1 : 0; GU.uProbeP.value.set([x, y, z, 30]);
  }
  /* ---------- the map of heights from above, for how much sky the street sees ---------- */
  var topCam = new THREE.OrthographicCamera(-TOPW / 2, TOPW / 2, TOPW / 2, -TOPW / 2, 1, 900), topAt = { x: 1e9, z: 1e9, n: -999 };
  topCam.layers.set(3); topCam.up.set(0, 0, -1);
  var topMat = new THREE.ShaderMaterial({ side: THREE.DoubleSide, vertexShader: 'varying float vY; void main(){ vec4 p = vec4(position, 1.0);\n#ifdef USE_INSTANCING\np = instanceMatrix * p;\n#endif\n p = modelMatrix * p; vY = p.y; gl_Position = projectionMatrix * viewMatrix * p; }', fragmentShader: 'varying float vY; void main(){ gl_FragColor = vec4(vY, 0.0, 0.0, 1.0); }' });
  function drawTop(x, y, z) {
    if (!GFX.q.top) { GU.uTop.value[3] = 0; return; }
    if (Math.hypot(x - topAt.x, z - topAt.z) < 24 && VIEW.n - topAt.n < 240) return;
    if (VIEW.n - topAt.n < 20 && Math.hypot(x - topAt.x, z - topAt.z) < 120) return;
    topAt.x = x; topAt.z = z; topAt.n = VIEW.n; var tx = TOPW / TOPN, px = Math.round(x / tx) * tx, pz = Math.round(z / tx) * tx;
    topCam.position.set(px, y + 450, pz); topCam.lookAt(px, y, pz); topCam.updateMatrixWorld();
    scene.overrideMaterial = topMat; renderer.setRenderTarget(rtTop); renderer.autoClear = true; var cc = renderer.getClearColor(new THREE.Color()).clone(), ca = renderer.getClearAlpha(); renderer.setClearColor(0x000000, 1);
    GU.uTop.value[3] = 0; SCATTER.fill('top', topCam, x, z, 0); renderer.render(scene, topCam); renderer.setClearColor(cc, ca); renderer.autoClear = false; scene.overrideMaterial = null;
    GU.uTop.value.set([px, pz, 1 / TOPW, 1]);
  }

  /* ---------- the driver's mirrors: what is behind, drawn small, one mirror on each picture ---------- */
  var REAR = (function () {
    var L = [['inside', 384, 80, 0.207 / 0.042, 15, [0.386, 1.2605 + sigma.cab, 0], [-1, -0.035, 0.0], 0.94], ['door', 256, 144, 0.126 / 0.072, 19, [0.47, sigma.door ? sigma.door.y : 0.97, 0.86], [-1, -0.06, 0.10], 0.9]], n = 0;
    L = L.map(function (q) {
      var glass = null; carG.traverse(function (o) { if (o.userData.looksBack === q[0]) glass = o; }); if (!glass) return null;
      var t = rt(q[1], q[2], { depthBuffer: true, generateMipmaps: false }), c = new THREE.PerspectiveCamera(q[4], q[3], 0.3, 2600), day = glass.material; c.layers.set(0); c.layers.enable(SCATTER_PASS.rear);
      glass.geometry.computeBoundingBox(); var bb = glass.geometry.boundingBox;
      var m = new THREE.ShaderMaterial({ side: THREE.DoubleSide, uniforms: { t: { value: t.texture }, uB: { value: new THREE.Vector4(bb.min.x, bb.min.y, 1 / (bb.max.x - bb.min.x), 1 / (bb.max.y - bb.min.y)) }, uK: { value: q[7] } },
        vertexShader: 'varying vec2 vU; uniform vec4 uB; void main(){ vU = (position.xy - uB.xy) * uB.zw; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
        fragmentShader: 'uniform sampler2D t; uniform float uK; varying vec2 vU; void main(){ vec2 e = min(vU, 1.0 - vU) * vec2(5.0, 1.0); vec3 c = texture2D(t, vec2(1.0 - vU.x, vU.y)).rgb * uK * vec3(0.93, 0.97, 1.0); c *= 0.55 + 0.45 * smoothstep(0.0, 0.06, min(e.x, e.y)); gl_FragColor = vec4(c, 0.0); }' });
      return { glass: glass, t: t, c: c, mat: m, day: day, at: new THREE.Vector3().fromArray(q[5]), to: new THREE.Vector3().fromArray(q[6]).normalize() };
    }).filter(Boolean);
    var d = new THREE.Vector3();
    return function (inside) {
      var on = inside && GFX.level !== 'low'; L.forEach(function (q) { q.glass.material = on ? q.mat : q.day; }); if (!on || !L.length) return;
      var q = L[n++ % L.length], gn2 = GU.uGN.value[2]; q.c.position.copy(q.at).applyMatrix4(carG.matrixWorld); d.copy(q.to).transformDirection(carG.matrixWorld).add(q.c.position); q.c.up.set(0, 1, 0).transformDirection(carG.matrixWorld); q.c.lookAt(d); q.c.updateMatrixWorld();
      SCATTER.fill('rear', q.c, q.c.position.x, q.c.position.z, 0.5); GU.uGN.value[2] = 0; renderer.setRenderTarget(q.t); renderer.autoClear = true; renderer.render(scene, q.c); renderer.autoClear = false; GU.uGN.value[2] = gn2;
    };
  })();

  function halton(i, b) { var f = 1, r = 0; while (i > 0) { f /= b; r += f * (i % b); i = Math.floor(i / b); } return r; }
  /* things that carry their own movement: [matrix now, half length, half height, half width, middle height, the box's own matrix if it has one].
     The Sigma is first. The road under a car must stay out of its box: taken for part of the car, it would be smeared along with it, in a
     rectangle as big as the car. */
  var moverM = new THREE.Matrix4(), moverKeep = new Map();
  function mover(key, mat, hx, hy, hz, cy, box) { var lo = Math.max(cy - hy, 0.06), hi = cy + hy; VIEW.movers.push([key, mat, hx, (hi - lo) / 2, hz, (hi + lo) / 2, box || mat]); }
  function setMovers() {
    var n = Math.min(12, VIEW.movers.length), I = PU.uMI.value, D = PU.uMD.value, B = PU.uMB.value, seen = new Map();
    for (var i = 0; i < n; i++) {
      var q = VIEW.movers[i], prev = moverKeep.get(q[0]); moverM.copy(q[6]).invert(); I.set(moverM.elements, i * 16);
      var now = new THREE.Matrix4().copy(q[1]); moverM.copy(q[1]).invert().premultiply(prev || now); D.set(moverM.elements, i * 16); B.set([q[2], q[3], q[4], q[5]], i * 4); seen.set(q[0], now);
    }
    moverKeep = seen; PU.uMN.value = n; VIEW.movers.length = 0;
  }
  var sunNdc = new THREE.Vector3(), camDir = new THREE.Vector3(), curVP = new THREE.Matrix4(), projKeep = new THREE.Matrix4(), vInv = new THREE.Matrix4();
  renderer.info.autoReset = false;
  /* how long the graphics card takes, where the browser lets us ask */
  var TIMER = { ext: null, q: [], ms: 0 };
  function timerInit() { var gl = renderer.getContext(); TIMER.ext = gl.getExtension('EXT_disjoint_timer_query_webgl2'); TIMER.q = []; }
  timerInit();
  function timerBegin() { var gl = renderer.getContext(); if (!TIMER.ext || TIMER.q.length > 4) return false; var q = gl.createQuery(); gl.beginQuery(TIMER.ext.TIME_ELAPSED_EXT, q); TIMER.cur = q; return true; }
  function timerEnd() { var gl = renderer.getContext(); gl.endQuery(TIMER.ext.TIME_ELAPSED_EXT); TIMER.q.push(TIMER.cur); }
  function timerRead() {
    var gl = renderer.getContext(); while (TIMER.q.length && gl.getQueryParameter(TIMER.q[0], gl.QUERY_RESULT_AVAILABLE)) { var q = TIMER.q.shift(); if (!gl.getParameter(TIMER.ext.GPU_DISJOINT_EXT)) { var ms = gl.getQueryParameter(q, gl.QUERY_RESULT) / 1e6; TIMER.ms = TIMER.ms ? TIMER.ms + (ms - TIMER.ms) * 0.1 : ms; } gl.deleteQuery(q); }
  }
  function renderFrame(dt) {
    if (VIEW.skip) return;
    var n = ++VIEW.n, Q = GFX.q, A = n & 1, zNow = A ? T.z1 : T.z0, zOld = A ? T.z0 : T.z1, hNow = A ? T.h1 : T.h0, hOld = A ? T.h0 : T.h1, lNow = A ? T.lum1 : T.lum0, lOld = A ? T.lum0 : T.lum1, U;
    renderer.info.reset(); var timed = timerBegin();
    camera.updateMatrixWorld(); camera.getWorldDirection(camDir);
    if (camera.position.distanceTo(VIEW.lastPos) > 6 || camDir.dot(VIEW.lastDir) < 0.8) VIEW.cut = true;
    VIEW.lastPos.copy(camera.position); VIEW.lastDir.copy(camDir);
    /* this picture's numbers */
    var tn = Math.tan(camera.fov * Math.PI / 360), jx = halton(n % 16 + 1, 2) - 0.5, jy = halton(n % 16 + 1, 3) - 0.5;
    GU.uGN.value[0] = 5.588238 * (n % 64); GU.uGN.value[1] = LIT.uTime.value; GU.uGN.value[2] = Q.ssr && !VIEW.cut ? 1 : 0;
    GU.uPrevVP.value.set(VIEW.last.elements); GU.uPrevC.value[3] = Q.ssr; GU.uPrevC.value[2] = Math.log2(Q.probe) - 1.5; GU.tPrevZ.value = zOld.texture;
    setMovers();
    PU.uTan.value.set(tn * camera.aspect, tn); PU.uCam.value.setFromMatrix4(camera.matrixWorld); PU.uEye.value.copy(camera.position); PU.uRS.value.set(VIEW.rw, VIEW.rh); PU.uOS.value.set(VIEW.w, VIEW.h);
    PU.uJ.value.set(jx / VIEW.rw, jy / VIEW.rh); PU.uN.value = n % 64; PU.uNF.value.set(camera.near, camera.far); PU.uPVP.value.copy(VIEW.last);
    vInv.copy(camera.matrixWorld).invert(); curVP.multiplyMatrices(camera.projectionMatrix, vInv);
    renderer.autoClear = false;
    /* maps first: shadows are drawn by the first picture of the scene that asks for them */
    renderer.shadowMap.autoUpdate = false;
    scene.updateMatrixWorld(); scene.matrixWorldAutoUpdate = false;      /* once for all the pictures that follow */
    drawTop(car.x, car.y, car.z); drawProbe(car.x, car.y + 0.95, car.z); REAR(camMode === 1);
    renderer.shadowMap.needsUpdate = true; scatterSuns(); SCATTER.fill('main', camera, camera.position.x, camera.position.z, GFX.q.trees); glowMat.visible = LIT.uNight.value > 0.01;
    projKeep.copy(camera.projectionMatrix); camera.projectionMatrix.elements[8] -= 2 * jx / VIEW.rw; camera.projectionMatrix.elements[9] -= 2 * jy / VIEW.rh; camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
    renderer.setRenderTarget(T.main); renderer.autoClear = true; renderer.render(scene, camera); renderer.autoClear = false;
    camera.projectionMatrix.copy(projKeep); camera.projectionMatrixInverse.copy(projKeep).invert();

    zPass.uniforms.tD.value = T.main.depthTexture; pass(zPass, zNow); PU.tZ.value = zNow.texture;
    if (film.ao) {
      aoPass.uniforms.uSl.value = Q.ao; pass(aoPass, T.ao); U = edgeBlur.uniforms; U.tIn.value = T.ao.texture; U.uDir.value.set(1 / T.ao.width, 0); pass(edgeBlur, T.aob); U.tIn.value = T.aob.texture; U.uDir.value.set(0, 1 / T.ao.height); pass(edgeBlur, T.ao);
    }
    U = volU; var s1 = SUNS[1].shadow, s2 = SUNS[2].shadow;
    if (s1.map && s2.map) { U.tS1.value = s1.map.depthTexture; U.tS2.value = s2.map.depthTexture; U.uM1.value.copy(s1.matrix); U.uM2.value.copy(s2.matrix); }
    U.uKey.value.copy(sun.color).multiplyScalar(sun.intensity); U.uKeyD.value.copy(GU.uSunF.value); U.uDen.value = s1.map && s2.map ? AIR.sun : 0; U.uLampDen.value = AIR.lamp; U.uSteps.value = Q.vol; pass(volPass, T.vol);
    U = edgeBlur.uniforms; U.tIn.value = T.vol.texture; U.uDir.value.set(1 / T.vol.width, 0); pass(edgeBlur, T.volb); U.tIn.value = T.volb.texture; U.uDir.value.set(0, 1 / T.vol.height); pass(edgeBlur, T.vol);
    U = compU; U.uRay.value = 0;
    if (HAZE.ray > 0.02 && camDir.dot(sdir) > 0.25) {
      sunNdc.copy(camera.position).addScaledVector(sdir, 1000).project(camera); rayPass.uniforms.uSunUV.value.set(sunNdc.x * 0.5 + 0.5, sunNdc.y * 0.5 + 0.5); rayPass.uniforms.uAsp.value = camera.aspect;
      pass(rayPass, T.ray); U.tRay.value = T.ray.texture; U.uRay.value = 0.75 * HAZE.ray * sstep(0.25, 0.6, camDir.dot(sdir));
    }
    U.tC.value = T.main.texture; U.tAO.value = T.ao.texture; U.tVol.value = T.vol.texture; U.uAO.value = film.ao ? 1 : 0; U.uFogC.value.copy(FOG.color); U.uFogR.value.set(FOG.near, FOG.far);
    U.uHaze.value = HAZE.d; U.uHz.value.copy(hor).lerp(mid, 0.25); U.uHzSun.value.copy(sunc); U.uSunD.value.copy(sdir); pass(compPass, T.comp);
    var src = T.comp;
    if (VIEW.dof > 0) { dofU.tC.value = src.texture; dofU.uF.value.set(Math.max(VIEW.focus, 1), VIEW.dof / (2 * tn)); pass(dofPass, T.dof); src = T.dof; }
    taaU.tC.value = src.texture; taaU.tH.value = hOld.texture; taaU.uCut.value = VIEW.cut ? 1 : 0; pass(taaPass, hNow);
    copyPass.uniforms.tC.value = hNow.texture; pass(copyPass, rtPrev);
    src = hNow;
    if (film.blur && !VIEW.cut) { mbU.tC.value = src.texture; mbU.uSh.value = clamp(0.011 / Math.max(dt || 0.016, 0.004), 0.2, 1); pass(mbPass, T.mb); src = T.mb; }
    if (precip.visible) {
      if (src !== T.mb) { copyPass.uniforms.tC.value = src.texture; pass(copyPass, T.mb); src = T.mb; }
      rainU.tZ.value = zNow.texture; rainU.uOS.value.set(VIEW.w, VIEW.h); renderer.setRenderTarget(T.mb); renderer.render(airScene, camera);
    }
    for (var i = 0; i < 6; i++) { var inn = i ? T['d' + (i - 1)] : src; downU.tC.value = inn.texture; downU.uPx.value.set(1 / inn.width, 1 / inn.height); downU.uFirst.value = i ? 0 : 1; downU.uTh.value = 1.5 / exposure; pass(downPass, T['d' + i]); }
    /* film halation: the wider the glow, the redder */
    for (i = 4; i >= 0; i--) { var lowr = i === 4 ? T.d5 : T['u' + (i + 1)]; upU.tC.value = lowr.texture; upU.tB.value = T['d' + i].texture; upU.uPx.value.set(1 / lowr.width, 1 / lowr.height); upU.uA.value.setRGB(0.86, 0.76, 0.7); upU.uB.value.setScalar(0.26); pass(upPass, T['u' + i]); }
    lumU.tC.value = rtPrev.texture; lumU.tL.value = lOld.texture; lumU.uK.value = VIEW.cut ? 1 : 1 - Math.exp(-(dt || 0.016) * 1.4); lumU.uE.value = exposure; pass(lumPass, lNow);
    U = finalPass.uniforms; U.tScene.value = src.texture; U.tGlow.value = T.u0.texture; U.tLum.value = lNow.texture; U.uPx.value.set(1 / VIEW.w, 1 / VIEW.h);
    U.uLeak.value = HAZE.leak; U.uFilm.value = film.on ? 1 : 0; U.uGrain.value = film.grain; U.uExp.value = exposure; U.uSharp.value = 0.3 + 0.35 * (1 - VIEW.scale);
    pass(finalPass, null);
    VIEW.last.copy(curVP); VIEW.cut = false;
    if (timed) timerEnd(); if (TIMER.ext) timerRead();
  }
