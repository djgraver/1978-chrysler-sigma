  /* ==========================================================
     GRAPHICS CORE (v18)
     Made for a desktop graphics card of the GTX 1070's class. This file changes how three.js lights every standard material:
       - the sun (or at night the moon) throws shadows through four shadow maps, from a hand's width round the car to the far hills,
         soft where the thing that casts them is far away;
       - street lamps, shop signs and the traffic's headlights are real lights, with highlights, on every surface;
       - reflections come from the live picture of the street (SSR), then from a small cube of the surroundings that is redrawn
         round the car as it drives (the probe), then from the sky;
       - the sky's light is held back where buildings stand in front of it (the top map).
     All of it is fed by a few shared values, GU.*, that every material points at.
     ========================================================== */
  var QUAL = {
    low:    { name: 'Low',    sh: 1024, ssr: 0,  ao: 1, vol: 8,  probe: 64,  cloud: 20, trees: 0.6, grass: 0.35, msaa: 0, min: 0.5, max: 0.8, top: 0, lamps: 10 },
    medium: { name: 'Medium', sh: 1536, ssr: 12, ao: 2, vol: 12, probe: 128, cloud: 28, trees: 0.8, grass: 0.6,  msaa: 0, min: 0.6, max: 1,   top: 1, lamps: 16 },
    high:   { name: 'High',   sh: 2048, ssr: 20, ao: 2, vol: 16, probe: 256, cloud: 36, trees: 1,   grass: 1,    msaa: 0, min: 0.7, max: 1,   top: 1, lamps: 24 },
    ultra:  { name: 'Ultra',  sh: 4096, ssr: 32, ao: 3, vol: 28, probe: 512, cloud: 48, trees: 1.3, grass: 1,    msaa: 4, min: 1,   max: 1,   top: 1, lamps: 24 }
  };
  var GFX = { level: 'high', auto: true, target: 60, scale: 1, q: QUAL.high };
  (function () { var k = /[?&]gfx=(low|medium|high|ultra)/.exec(location.search), s = null; try { s = localStorage.getItem('sigma-gfx'); } catch (e) { } s = k ? k[1] : s; if (s && QUAL[s]) { GFX.level = s; GFX.q = QUAL[s]; } })();

  function fa(n) { return new Float32Array(n); }
  var NCAS = 4, NBEAM = 6;
  var GU = {
    uCas: { value: fa(16) },          /* each shadow map: 1/width in metres, depth in metres, one texel, smallest blur in metres */
    uGN: { value: fa(4) },            /* noise offset for this frame, time, screen reflections on, how much the probe counts */
    uPrevVP: { value: fa(16) },       /* where things were on the last picture */
    uPrevC: { value: fa(4) },         /* camera of the last picture; steps of the screen search */
    uProbeP: { value: fa(4) },        /* middle of the probe, and how far it counts */
    uTop: { value: fa(4) },           /* the top map: middle x and z, 1/size, on or off */
    uLampP: { value: fa(NL * 4) },    /* lamps: place, strength */
    uLampC: { value: fa(NL * 4) },    /* colour, and how wide the cone is (1 = all round) */
    uBeamP: { value: fa(NBEAM * 4) }, uBeamD: { value: fa(NBEAM * 4) },
    uSnowF: { value: new THREE.Vector2(0, 1130) },      /* snow on leaves: lying everywhere, and above what height */
    uLampN: { value: fa(4) },         /* how many lamps, beams; bounce light */
    uBounce: { value: fa(4) }, uSunR: { value: new THREE.Vector3(1, 0, 0) }, uSunU: { value: new THREE.Vector3(0, 0, 1) }, uSunF: { value: new THREE.Vector3(0, -1, 0) },
    tPrev: { value: null }, tPrevZ: { value: null }, tProbe: { value: null }, tTop: { value: null }
  };
  /* these targets never change identity, so a material can keep pointing at them */
  var rtPrev = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, depthBuffer: false, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter });
  var rtPrevZ = new THREE.WebGLRenderTarget(4, 4, { type: THREE.FloatType, format: THREE.RedFormat, depthBuffer: false, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter });
  var rtProbe = new THREE.WebGLCubeRenderTarget(GFX.q.probe, { type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, depthBuffer: false });
  var rtFace = new THREE.WebGLRenderTarget(GFX.q.probe, GFX.q.probe, { type: THREE.HalfFloatType, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter });
  var TOPN = 512, TOPW = 300;
  var rtTop = new THREE.WebGLRenderTarget(TOPN, TOPN, { type: THREE.FloatType, format: THREE.RedFormat, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter });
  GU.tPrev.value = rtPrev.texture; GU.tPrevZ.value = rtPrevZ.texture; GU.tProbe.value = rtProbe.texture; GU.tTop.value = rtTop.texture;

  /* ---------- shader code shared by every lit material ---------- */
  var IGN = 'float ign(vec2 p){ return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715)))); }\n';
  var GFX_PARS = [
    'uniform vec4 uCas[4]; uniform vec4 uGN; uniform mat4 uPrevVP; uniform vec4 uPrevC; uniform vec4 uProbeP; uniform vec4 uTop; uniform vec4 uLampP[' + NL + ']; uniform vec4 uLampC[' + NL + ']; uniform vec4 uBeamP[' + NBEAM + ']; uniform vec4 uBeamD[' + NBEAM + ']; uniform vec4 uLampN; uniform vec4 uBounce; uniform vec2 uSnowF;',
    'uniform sampler2D tPrev; uniform highp sampler2D tPrevZ; uniform samplerCube tProbe; uniform highp sampler2D tTop;',
    IGN,
    'vec2 vogel(int i, float n, float a){ float r = sqrt((float(i) + 0.5) / n), t = float(i) * 2.39996323 + a; return vec2(cos(t), sin(t)) * r; }',
    'vec3 gfxWorld(vec3 viewPos){ return (vec4(viewPos, 0.0) * viewMatrix).xyz + cameraPosition; }',
    /* how much open sky a point sees: look out in six directions over the map of heights */
    'float skyOpen(vec3 P, vec3 N){',
    '  if (uTop.w < 0.5) return 1.0;',
    '  vec2 c = (P.xz - uTop.xy) * uTop.z; float ed = max(abs(c.x), abs(c.y)); if (ed > 0.47) return 1.0;',
    '  float a = ign(gl_FragCoord.xy + uGN.x) * 6.2831853, occ = 0.0, ws = 0.0; vec3 Q = P + N * 0.35;',
    '  #ifdef FOLIAGE',
    '  const int SD = 3, SK = 2;',
    '  #else',
    '  const int SD = 7, SK = 3;',
    '  #endif',
    '  for (int i = 0; i < SD; i++) { float t = a + float(i) * 6.2831853 / float(SD); vec2 d = vec2(cos(t), sin(t)); float w = max(0.06, 0.55 + 0.6 * dot(d, N.xz)), hz = 0.0;',
    '    float r0 = 1.6 + 3.2 * fract(a * 3.7 + float(i) * 0.618);',
    '    for (int k = 0; k < SK; k++) { float r = r0 * (k == 0 ? 1.0 : k == 1 ? 3.1 : 9.0); float h = textureLod(tTop, (Q.xz + d * r - uTop.xy) * uTop.z + 0.5, 0.0).r; hz = max(hz, (h - Q.y - 0.25) / r); }',
    '    occ += w * (hz / sqrt(1.0 + hz * hz)); ws += w; }',
    '  float over = textureLod(tTop, c + 0.5, 0.0).r - Q.y; float cov = smoothstep(0.9, 2.2, over) * (1.0 - smoothstep(14.0, 26.0, over)) * 0.55;',
    '  return mix(max(0.07, (1.0 - occ / ws * 0.96) * (1.0 - cov)), 1.0, smoothstep(0.38, 0.47, ed)); }',
    /* look for the reflected thing in the last picture */
    'vec4 ssr(vec3 P, vec3 R, float rough, float dist){',
    '  if (uGN.z < 0.5) return vec4(0.0);',
    '  vec4 A = uPrevVP * vec4(P, 1.0), D = uPrevVP * vec4(R, 0.0); float L = 140.0; if (D.w < 0.0) L = min(L, (A.w - 0.35) / -D.w * 0.95); if (L < 0.5) return vec4(0.0);',
    '  float j = ign(gl_FragCoord.xy + uGN.x * 1.7), n = uPrevC.w, t0 = 0.0, hit = -1.0;',
    '  for (float i = 0.0; i < 32.0; i += 1.0) { if (i >= n) break;',
    '    float f = (i + 0.35 + 0.65 * j) / n, t = L * f * f; vec4 C = A + D * t; vec2 uv = C.xy / C.w * 0.5 + 0.5;',
    '    if (uv.x < 0.0 || uv.x > 1.0 || uv.y < 0.0 || uv.y > 1.0) break;',
    '    float z = textureLod(tPrevZ, uv, 0.0).r, dz = C.w - z;',
    '    if (dz > 0.02 && dz < 0.35 + (t - t0) * 1.6 + 0.01 * z) { hit = t; break; } t0 = t; }',
    '  if (hit < 0.0) return vec4(0.0);',
    '  float a = t0, b = hit; for (int k = 0; k < 5; k++) { float m = (a + b) * 0.5; vec4 C = A + D * m; float z = textureLod(tPrevZ, C.xy / C.w * 0.5 + 0.5, 0.0).r; if (C.w > z) b = m; else a = m; }',
    '  vec4 C = A + D * b; vec2 uv = C.xy / C.w * 0.5 + 0.5, e = smoothstep(vec2(0.0), vec2(0.1, 0.07), min(uv, 1.0 - uv));',
    '  float lod = clamp(log2(1.0 + rough * rough * 260.0 * b / max(b + dist, 1.0)), 0.0, 6.0);',
    '  return vec4(min(textureLod(tPrev, uv, lod).rgb, vec3(24.0)), e.x * e.y * (1.0 - smoothstep(0.7, 1.0, b / L))); }',
    /* the probe is a picture taken from the middle of the car: bend the ray so that near walls sit about where they are */
    'vec3 probeAt(vec3 P, vec3 R, float rough, out float w){',
    '  vec3 o = P - uProbeP.xyz; float d = length(o); w = uGN.w * (1.0 - smoothstep(uProbeP.w * 0.5, uProbeP.w, d));',
    '  float rad = 22.0 + d, b = dot(o, R), q = b * b - dot(o, o) + rad * rad; vec3 dir = o + R * (-b + sqrt(max(q, 0.0)));',
    '  return min(textureLod(tProbe, dir, rough * 1.35 * uPrevC.z).rgb, vec3(40.0)); }'
  ].join('\n');
  /* soft shadows from the four maps of the sun: a wide search for what casts the shadow, then a blur as wide as it is far away */
  var SUN_SHADOW = [
    'uniform vec3 uSunR; uniform vec3 uSunU; uniform vec3 uSunF;',
    '#if defined(USE_SHADOWMAP) && NUM_DIR_LIGHT_SHADOWS == 4',
    /* c: place in the map. sl: how the surface leans away from the light, so that a wide blur does not shade the surface with itself */
    'float sunTap(highp sampler2D m, vec3 c, vec4 k, int taps, float a, vec2 sl, bool wide){',
    '  float pen = k.w * k.x; vec2 g = sl / (k.x * k.y);',
    /* the search starts at the point itself and is closest there, or people and posts throw no shadow */
    '  if (wide) { float bs = 0.0, bn = 0.0, sr = min(0.9 * k.x, 0.07);',
    '    for (int i = 0; i < 7; i++) { vec2 o = vogel(i, 7.0, a * 1.3) * sr * float(i) / 6.0; float z = textureLod(m, c.xy + o, 0.0).r; if (z < c.z + dot(g, o) - 0.03 / k.y) { bs += z; bn += 1.0; } }',
    '    if (bn < 0.5) return 1.0;',
    '    pen = clamp((c.z - bs / bn) * k.y * 0.018, k.w, 0.9) * k.x; }',
    '  pen = max(pen, k.z * 1.2); float s = 0.0, bias = 0.012 / k.y + k.z / (k.x * k.y) * 0.35;',
    '  for (int i = 0; i < taps; i++) { vec2 o = vogel(i, float(taps), a) * pen; s += step(c.z + dot(g, o) - bias, textureLod(m, c.xy + o, 0.0).r); }',
    '  return s / float(taps); }',
    'bool inCas(vec3 c, float m){ vec2 q = abs(c.xy - 0.5); return max(q.x, q.y) < 0.5 - m && c.z < 1.0; }',
    '#ifdef FOLIAGE',
    'const int ST0 = 6, ST1 = 5, ST2 = 4, ST3 = 3; const bool SW = false;',
    '#else',
    'const int ST0 = 12, ST1 = 10, ST2 = 7, ST3 = 5; const bool SW = true;',
    '#endif',
    'float sunShadow(vec3 N){',
    '  float n = ign(gl_FragCoord.xy + uGN.x), a = n * 6.2831853, b = 0.012 + 0.07 * ign(gl_FragCoord.yx + 17.0 + uGN.x);',
    '  float nf = max(-dot(N, uSunF), 0.12); vec2 sl = clamp(vec2(dot(N, uSunR), dot(N, uSunU)) / nf, -5.0, 5.0);',
    '  #ifdef FOLIAGE',
    '  sl = vec2(0.0);',
    '  #endif',
    '  vec3 c0 = vDirectionalShadowCoord[0].xyz; if (inCas(c0, b)) return sunTap(directionalShadowMap[0], c0, uCas[0], ST0, a, sl, SW);',
    '  vec3 c1 = vDirectionalShadowCoord[1].xyz; if (inCas(c1, b)) return sunTap(directionalShadowMap[1], c1, uCas[1], ST1, a, sl, SW);',
    '  vec3 c2 = vDirectionalShadowCoord[2].xyz; if (inCas(c2, b)) return sunTap(directionalShadowMap[2], c2, uCas[2], ST2, a, sl, false);',
    '  vec3 c3 = vDirectionalShadowCoord[3].xyz; if (inCas(c3, 0.004)) { vec2 e = abs(c3.xy - 0.5); return mix(sunTap(directionalShadowMap[3], c3, uCas[3], ST3, a, sl, false), 1.0, smoothstep(0.42, 0.495, max(e.x, e.y))); }',
    '  return 1.0; }',
    '#endif'
  ].join('\n');
  (function () {
    var SC = THREE.ShaderChunk;
    /* spaces and line ends in three.js's own code do not count */
    function swap(k, a, b) { var re = new RegExp(a.trim().split(/\s+/).map(function (w) { return w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); }).join('\\s+')); if (!re.test(SC[k])) throw new Error('shader part not found: ' + k + ' / ' + a.slice(0, 50)); SC[k] = SC[k].replace(re, function () { return b; }); }
    SC.envmap_common_pars_fragment += '\n#ifdef STANDARD\n#define PROBED\n' + GFX_PARS + '\n#endif\n';
    SC.shadowmap_pars_fragment += '\n#ifdef STANDARD\n' + SUN_SHADOW + '\n#endif\n';
    /* the headlights' shadow: twelve taps instead of one */
    SC.shadowmap_pars_fragment = SC.shadowmap_pars_fragment.replace(/float depth = textureLod\( shadowMap, shadowCoord\.xy, 0\.0 \)\.r;[\s\S]*?shadow = step\( shadowCoord\.z, depth \);\s*#endif/, function () {
      return 'float pa = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) * 6.2831853; shadow = 0.0; for (int pi = 0; pi < 12; pi++) { float pr = sqrt((float(pi) + 0.5) / 12.0), pt = float(pi) * 2.39996323 + pa; shadow += step(shadowCoord.z, textureLod(shadowMap, shadowCoord.xy + vec2(cos(pt), sin(pt)) * pr * shadowRadius / shadowMapSize, 0.0).r) / 12.0; }';
    });
    if (SC.shadowmap_pars_fragment.indexOf('float pa = fract') < 0) throw new Error('shader part not found: spot shadow');
    /* one sun, four maps; then the lamps and the beams of the traffic */
    var L = SC.lights_fragment_begin, i = L.indexOf('#if ( NUM_DIR_LIGHTS > 0 ) && defined( RE_Direct )'), j = L.indexOf('#if ( NUM_RECT_AREA_LIGHTS > 0 )');
    if (i < 0 || j < 0) throw new Error('shader part not found: lights');
    SC.lights_fragment_begin = L.slice(0, i) + [
      'vec3 gfxP = gfxWorld(geometryPosition), gfxN = (vec4(geometryNormal, 0.0) * viewMatrix).xyz; float gfxSun = 1.0;',
      '#ifdef FOLIAGE',
      '{ float sf = max(uSnowF.x, smoothstep(uSnowF.y, uSnowF.y + 90.0, gfxP.y)); if (sf > 0.0) material.diffuseContribution = material.diffuseColor = mix(material.diffuseColor, vec3(0.72, 0.75, 0.80), sf * 0.85 * smoothstep(0.0, 0.75, gfxN.y)); }',
      '#endif',
      '#if ( NUM_DIR_LIGHTS > 0 ) && defined( RE_Direct )',
      '  getDirectionalLightInfo(directionalLights[0], directLight);',
      '  #ifdef FOLIAGE',
      '  bool gfxFacing = true;',
      '  #else',
      '  bool gfxFacing = dot(geometryNormal, directLight.direction) > 0.0;',
      '  #endif',
      '  if (gfxFacing && directLight.color.g > 0.0005) {',
      '    #if defined(USE_SHADOWMAP) && NUM_DIR_LIGHT_SHADOWS == 4',
      '    if (receiveShadow) gfxSun = sunShadow((vec4(nonPerturbedNormal, 0.0) * viewMatrix).xyz);',
      '    #endif',
      '    directLight.color *= gfxSun;',
      '    #ifdef FOLIAGE',
      '    { float thru = pow(saturate(dot(-geometryViewDir, directLight.direction)), 5.0) * 1.6 + 0.35 * saturate(-dot(geometryNormal, directLight.direction)); reflectedLight.directDiffuse += directLight.color * material.diffuseColor * vec3(1.05, 1.25, 0.45) * thru * RECIPROCAL_PI * gfxThru; }',
      '    #endif',
      '    RE_Direct( directLight, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight );',
      '  }',
      '#endif',
      '#if defined( RE_Direct ) && !defined( NO_LAMPS )',
      '  for (int i = 0; i < ' + NL + '; i++) { if (float(i) >= uLampN.x) break;',
      '    vec3 lv = uLampP[i].xyz - gfxP; float d2 = dot(lv, lv); if (d2 > 3600.0) continue; vec3 ld = lv * inversesqrt(d2 + 1e-4);',
      '    float cone = mix(smoothstep(0.08, 0.5, ld.y), 1.0, uLampC[i].w), fall = 1.0 - d2 / 3600.0;',
      '    directLight.direction = normalize((viewMatrix * vec4(ld, 0.0)).xyz); directLight.color = uLampC[i].rgb * (uLampP[i].w * cone * fall * fall / (d2 + 1.5)); directLight.visible = true;',
      '    RE_Direct( directLight, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight ); }',
      '  for (int i = 0; i < ' + NBEAM + '; i++) { if (float(i) >= uLampN.y) break;',
      '    vec3 lv = uBeamP[i].xyz - gfxP; float d2 = dot(lv, lv); vec3 ld = lv * inversesqrt(d2 + 1e-4); float cd = dot(-ld, uBeamD[i].xyz), cone = smoothstep(0.86, 0.985, cd);',
      '    if (cone <= 0.0) continue;',
      '    directLight.direction = normalize((viewMatrix * vec4(ld, 0.0)).xyz); directLight.color = vec3(1.0, 0.86, 0.62) * (uBeamP[i].w * cone / (d2 + 6.0)); directLight.visible = true;',
      '    RE_Direct( directLight, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight ); }',
      '#endif', ''].join('\n') + L.slice(j);
    /* the light of the sky, held back by what stands round about, plus light thrown up off sunlit ground */
    swap('lights_fragment_maps', 'irradiance += getIBLIrradiance( geometryNormal );',
      'float gfxO = skyOpen(gfxP, gfxN); irradiance *= 0.35 + 0.65 * gfxO; irradiance += getIBLIrradiance( geometryNormal ) * gfxO + uBounce.rgb * (0.55 - 0.45 * gfxN.y) * (0.45 + 0.55 * gfxO);');
    swap('envmap_physical_pars_fragment', 'vec4 envMapColor = textureLod( envMap, envMapRotation * reflectVec, roughnessToMip( roughness ) );\n\n\t\t\treturn envMapColor.rgb * envMapIntensity;', [
      'vec3 gR = reflectVec; vec3 gP = gfxWorld(-vViewPosition); ',
      'vec3 gC = textureLod( envMap, envMapRotation * gR, roughnessToMip( roughness ) ).rgb; float gW;',
      '#ifdef SKYLINE',
      '{ float az = atan(gR.z, gR.x), sl = 0.10 + 0.10 * sin(az * 5.0 + 1.0) * sin(az * 13.0) + 0.05 * sin(az * 31.0); gC *= mix(0.30, 1.0, smoothstep(sl - 0.02, sl + 0.03, gR.y)); }',
      '#endif',
      'vec3 gB = probeAt(gP, gR, roughness, gW); gC = mix(gC, gB, gW);',
      'gC *= envMapIntensity;',
      '#ifdef USE_SSR',
      'if (roughness < 0.42) { vec4 gS = ssr(gP, gR, roughness, length(vViewPosition)); gC = mix(gC, gS.rgb, gS.a * (1.0 - smoothstep(0.3, 0.42, roughness))); }',
      '#endif',
      'return gC;'].join('\n'));
    /* the alpha of a solid thing says how much of its light is indirect: that is the part corners take away (see the AO in e_view.js) */
    swap('lights_physical_fragment', 'material.clearcoatF0 = vec3( 0.04 );', 'material.clearcoatF0 = vec3( 0.08 );');     /* thick enamel, polished every Sunday */
    swap('opaque_fragment', 'gl_FragColor = vec4( outgoingLight, diffuseColor.a );', [
      'gl_FragColor = vec4( outgoingLight, diffuseColor.a );',
      '#if defined(OPAQUE) && defined(STANDARD)',
      '  { float ind = dot(reflectedLight.indirectDiffuse + reflectedLight.indirectSpecular * 0.7, vec3(0.3333)), all = dot(outgoingLight, vec3(0.3333)); gl_FragColor.a = clamp(ind / max(all, 1e-4), 0.0, 1.0); }',
      '#endif',
      '#ifdef STANDARD',
      '  gl_FragColor.rgb = min(max(vec3(0.0), gl_FragColor.rgb), vec3(400.0));      /* a stray glint too bright for the picture would spread as a black spot */',
      '#endif'].join('\n'));
    /* three.js copies a built-in material's settings when it compiles it: at that moment the shared ones are handed over as they are */
    var clone = THREE.UniformsUtils.clone;
    THREE.UniformsUtils.clone = function (src) { var d = clone(src); if (src.metalness && src.envMap) for (var n in GU) d[n] = GU[n]; return d; };
  })();

  /* ---------- the sun and its four shadow maps ---------- */
  renderer.shadowMap.type = THREE.BasicShadowMap;
  var SUNS = [], CASR = [11, 46, 175, 900], CASD = [260, 420, 900, 3200], CASB = [0.012, 0.03, 0.09, 0.45];
  for (var ci = 0; ci < NCAS; ci++) {
    var dl = new THREE.DirectionalLight(0xffffff, 1); dl.castShadow = true; dl.shadow.autoUpdate = false; dl.shadow.needsUpdate = true;
    var sc0 = dl.shadow.camera; sc0.left = sc0.bottom = -CASR[ci]; sc0.right = sc0.top = CASR[ci]; sc0.near = 0; sc0.far = CASD[ci];
    dl.shadow.bias = 0; dl.shadow.normalBias = [0.02, 0.05, 0.16, 0.8][ci];
    if (ci >= 2) sc0.layers.set(3);             /* the far maps draw big things only: houses, trees, bridges */
    scene.add(dl); scene.add(dl.target); SUNS.push(dl);
  }
  var sun = SUNS[0];
  function sizeShadows() {
    var n = GFX.q.sh;
    SUNS.forEach(function (l, i) {
      l.shadow.mapSize.set(n, n); if (l.shadow.map) { l.shadow.map.dispose(); l.shadow.map = null; } l.shadow.needsUpdate = true;
      GU.uCas.value.set([1 / (2 * CASR[i]), CASD[i], 1 / n, CASB[i]], i * 4);
    });
  }
  sizeShadows();
  var csF = new THREE.Vector3(), csR = new THREE.Vector3(), csU = new THREE.Vector3(), csC = new THREE.Vector3(), csAt = [null, null, null, null], csDir = new THREE.Vector3(), csN = 0;
  /* dir: from the light to the ground. focus: the car. Maps one and two are drawn every picture, three every second, four every eighth */
  function placeSuns(dir, focus, view) {
    csN++; csF.copy(dir).normalize(); csR.set(0, 1, 0); if (Math.abs(csF.y) > 0.999) csR.set(1, 0, 0); csR.crossVectors(csF, csR).normalize(); csU.crossVectors(csR, csF);
    GU.uSunR.value.copy(csR); GU.uSunU.value.copy(csU); GU.uSunF.value.copy(csF);
    var vl = Math.hypot(view.x, view.z) || 1, vx = view.x / vl, vz = view.z / vl, turned = csDir.dot(csF) < 0.99999; if (turned) csDir.copy(csF);
    for (var i = 0; i < NCAS; i++) {
      var due = i < 2 || (i === 2 ? csN % 2 === 0 : csN % 8 === 1) || !csAt[i]; if (!due) continue;
      var r = CASR[i], fw = i === 0 ? 3.5 : r * 0.72; csC.set(focus.x + vx * fw, focus.y + (i === 0 ? 1 : 0), focus.z + vz * fw);
      if (i === 3 && csAt[3] && !turned && csC.distanceTo(csAt[3]) < 40) { if (csN % 32 !== 1) continue; }
      csAt[i] = csAt[i] || new THREE.Vector3(); csAt[i].copy(csC);
      var tx = 2 * r / GFX.q.sh, a = csC.dot(csR), b = csC.dot(csU);
      csC.addScaledVector(csR, Math.round(a / tx) * tx - a).addScaledVector(csU, Math.round(b / tx) * tx - b);
      SUNS[i].target.position.copy(csC); SUNS[i].position.copy(csC).addScaledVector(csF, -CASD[i] * 0.62); SUNS[i].target.updateMatrixWorld(); SUNS[i].updateMatrixWorld();
      SUNS[i].shadow.needsUpdate = true;
    }
  }
  /* marks something as big enough for the far shadow maps (layer 3), or as hidden from the probe (layer 1 only) */
  function bigCaster(o) { o.layers.enable(3); return o; }
  function noProbe(o) { o.traverse(function (m) { m.layers.disable(0); m.layers.enable(1); }); return o; }
  camera.layers.enable(1);
  /* and layers 10 on each belong to one view: the lists of trees, lamps and poles that it can see (g_batch.js) */
  var SCATTER_PASS = { main: 10, c0: 11, c1: 12, c2: 13, c3: 14, probe: 15, top: 16, head: 17, rear: 18 };

  /* ---------- the Sigma's own headlights: one lamp with the pattern of two sealed beams, and a shadow ---------- */
  var headLight = new THREE.SpotLight(0xfff0d0, 0, 120, 0.62, 0.9, 1.7);
  headLight.castShadow = true; headLight.shadow.mapSize.set(1024, 1024); headLight.shadow.camera.near = 0.3; headLight.shadow.camera.far = 90; headLight.shadow.bias = -0.0004; headLight.shadow.normalBias = 0.03; headLight.shadow.radius = 2.2; headLight.shadow.autoUpdate = false; headLight.shadow.needsUpdate = true;
  headLight.map = picture(512, 512, function (g, w, h) {
    var id = g.createImageData(w, h), d = id.data, x, y, q;
    for (y = 0; y < h; y++) for (x = 0; x < w; x++) {
      var u = (x / w - 0.5) * 2, v = (0.5 - y / h) * 2, s = 0;
      /* two overlapping hot spots, a wide low spread, and a cut above the horizon that lifts to the left, as dipped lamps do in Australia */
      for (q = -1; q <= 1; q += 2) { var ux = u - q * 0.06 + 0.05; s += Math.exp(-(ux * ux * 14 + (v + 0.07) * (v + 0.07) * 130)) * 1.0 + Math.exp(-(ux * ux * 3.2 + (v + 0.2) * (v + 0.2) * 20)) * 0.34; }
      var cut = sstep(0.05 + Math.max(0, -u) * 0.22, -0.02 + Math.max(0, -u) * 0.16, v), rib = 0.92 + 0.08 * Math.sin(u * 70) * Math.sin(u * 23 + 1);
      s *= (0.05 + 0.95 * cut) * rib * sstep(1, 0.75, Math.hypot(u, v));
      var c = Math.pow(clamp(s * 0.8, 0, 1), 1 / 2.2) * 255; d[(y * w + x) * 4] = c; d[(y * w + x) * 4 + 1] = c; d[(y * w + x) * 4 + 2] = c * 0.97; d[(y * w + x) * 4 + 3] = 255;
    }
    g.putImageData(id, 0, 0);
  });
  scene.add(headLight); scene.add(headLight.target);

  /* lamps near the camera, gathered each frame: place, colour, strength, cone */
  var LAMPS = { n: 0, list: [] };
