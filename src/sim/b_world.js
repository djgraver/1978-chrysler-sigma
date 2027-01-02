
  /* ==========================================================
     MATERIALS FOR THE WORLD
     Everything is lit physically (with the live sky as its reflection), and the fine detail -
     bricks, weatherboards, corrugated iron, roof tiles, asphalt grain, puddles - is drawn per pixel.
     ========================================================== */
  var world = new THREE.Group(); scene.add(world);
  var NOISE_GLSL = 'float hh(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }\n' +
    'float vnoise(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(hh(i), hh(i + vec2(1, 0)), f.x), mix(hh(i + vec2(0, 1)), hh(i + vec2(1, 1)), f.x), f.y); }\n';
  function std(o) { var m = new THREE.MeshStandardMaterial(o); m.envMapIntensity = o.envMapIntensity !== undefined ? o.envMapIntensity : 1; return m; }
  var landMat = litMaterial(std({ vertexColors: true, roughness: 0.95, metalness: 0 }), {
    key: 'land', uniforms: { uSnowline: LIT.uSnowline, uSnowAll: LIT.uSnowAll },
    fhead: 'uniform float uSnowline; uniform float uSnowAll;\n' + NOISE_GLSL + 'float sn = 0.0, rgL = 0.95; vec2 slL = vec2(0.0), slR = vec2(0.0); vec3 rT = vec3(1.0, 0.0, 0.0);\n',
    color: [
      '{ vec3 nn = normalize(vWN); float ny = nn.y; float n = vnoise(vWP.xz * 0.02) * 0.7 + vnoise(vWP.xz * 0.11) * 0.3;',
      '  vec2 gx = dFdx(vWP.xz), gy = dFdy(vWP.xz); vec2 fw = abs(gx) + abs(gy); float px = max(fw.x, fw.y), dist = length(vWP - cameraPosition);',
      '  float macro = dfbm(vWP.xz * 0.045), mid = dfbm(vWP.xz * 0.31 + 5.0), nearK = 1.0 - smoothstep(60.0, 220.0, dist);',
      '  /* grass: lush in the hollows and dry on the rises, mottled at every scale; how green the ground is says how much of it is grass */',
      '  float green = clamp((diffuseColor.g - max(diffuseColor.r, diffuseColor.b) * 0.92) * 14.0, 0.0, 1.0);',
      '  float dry = smoothstep(0.3, 0.62, macro * 0.7 + mid * 0.45);',
      '  float top = max(diffuseColor.r, max(diffuseColor.g, diffuseColor.b)), paved = (1.0 - smoothstep(0.2, 0.3, (top - min(diffuseColor.r, min(diffuseColor.g, diffuseColor.b))) / max(top, 0.001))) * smoothstep(0.08, 0.13, top) * smoothstep(0.9, 0.97, ny) * (1.0 - smoothstep(260.0, 320.0, vWP.y));',
      '  vec3 pave = diffuseColor.rgb;',
      '  diffuseColor.rgb *= mix(vec3(1.0), mix(vec3(0.74, 0.95, 0.52), vec3(1.1, 1.0, 0.66), dry), 0.35 + 0.65 * green);',
      '  diffuseColor.rgb *= 0.8 + 0.42 * mid;',
      '  /* the scans: two sizes laid over one another so that the eye finds no repeat */',
      '  vec2 u1 = vWP.xz * 0.36, u2 = vec2(vWP.x * 0.8 + vWP.z * 0.6, vWP.z * 0.8 - vWP.x * 0.6) * 0.083; float k1 = 1.0 - smoothstep(30.0, 90.0, dist);',
      '  float wet1 = 1.0 - 0.3 * uWet, la = mix(8.0, mix(6.0, 7.0, smoothstep(0.35, 0.65, dry)), step(0.35, green + (mid - 0.5) * 0.5));',
      '  float stony = (1.0 - green) * smoothstep(0.55, 0.7, dfbm(vWP.xz * 0.13 + 21.0)); if (stony > 0.5) la = 10.0; if (vWP.y < 3.0 && green < 0.4) la = 11.0;',
      '  vec3 far2 = scanC(la, u2, gx * 0.083, gy * 0.083); diffuseColor.rgb *= mix(vec3(1.0), far2, 0.45 * (1.0 - smoothstep(200.0, 900.0, dist)));',
      '  if (k1 > 0.0) { vec3 a = scanC(la, u1, gx * 0.36, gy * 0.36), s = scanN(la, u1, gx * 0.36, gy * 0.36); diffuseColor.rgb *= mix(vec3(1.0), a, k1 * 0.95); slL = s.xy * k1 * 0.9; rgL = mix(0.95, clamp(s.z + 0.12, 0.5, 1.0), k1); }',
      '  float dirt = smoothstep(0.62, 0.78, dfbm(vWP.xz * 0.09 + 11.0)) * 0.4;',
      '  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.17, 0.125, 0.08) * (0.5 + 0.5 * dot(far2, vec3(0.3333))), dirt * (1.0 - smoothstep(600.0, 800.0, vWP.y)));',
      '  /* forecourts and lanes: big old concrete slabs, stained and patched */',
      '  if (paved > 0.0) { vec2 sp = vWP.xz / 2.4, sf = abs(fract(sp) - 0.5) * 2.4; float jo = smoothstep(1.17, 1.19, max(sf.x, sf.y)) * (1.0 - smoothstep(0.02, 0.09, px)), slab = hh(floor(sp)) * (1.0 - smoothstep(0.5, 1.4, px)); vec3 cs = scanC(1.0, u1 * 1.1, gx * 0.4, gy * 0.4);',
      '    pave *= (0.84 + 0.12 * slab + 0.26 * mid * mix(0.7, 1.0, macro)) * mix(vec3(1.0), cs, 0.9 * k1) * (1.0 - 0.45 * jo); diffuseColor.rgb = mix(diffuseColor.rgb, pave, paved); slL = mix(slL, scanN(1.0, u1 * 1.1, gx * 0.4, gy * 0.4).xy * 0.7 * k1, paved); rgL = mix(rgL, 0.82, paved); }',
      '  /* rock: dolerite, mapped from the side so that it does not smear down the slope */',
      '  vec3 fn = normalize(cross(dFdx(vWP), dFdy(vWP)) + vec3(0.0, 1e-9, 0.0)); float bank = smoothstep(0.62, 0.42, abs(fn.y)); if (bank > 0.5) nn = fn;      /* a bank too short for the heights between corners to show in the smooth slope */',
      '  float rock = max(smoothstep(0.84, 0.64, ny + (mid - 0.5) * 0.16), bank);',
      '  if (rock > 0.0) { bool sx = abs(nn.x) > abs(nn.z); vec2 ru = (sx ? vWP.zy : vWP.xy) * 0.19, rx = dFdx(vWP.zy), ry = dFdy(vWP.zy); if (!sx) { rx = dFdx(vWP.xy); ry = dFdy(vWP.xy); } rx *= 0.19; ry *= 0.19; rT = sx ? vec3(0.0, 0.0, 1.0) : vec3(1.0, 0.0, 0.0);',
      '    vec3 rc = scanC(9.0, ru, rx, ry) * mix(vec3(1.0), scanC(9.0, ru * 0.23, rx * 0.23, ry * 0.23), 0.6); vec3 rs = scanN(9.0, ru, rx, ry); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.15, 0.135, 0.12) * rc, rock * 0.85); slR = rs.xy * rock * 1.3 * nearK; slL *= 1.0 - rock; rgL = mix(rgL, 0.75, rock); }',
      '  sn = smoothstep(uSnowline - 40.0, uSnowline + 60.0, vWP.y + (n - 0.5) * 140.0) * smoothstep(0.6, 0.88, ny) * smoothstep(0.5, 0.68, vnoise(vWP.xz * 0.05) * 0.75 + vnoise(vWP.xz * 0.21) * 0.25 + (vWP.y - uSnowline) * 0.0012);',
      '  sn = max(sn, uSnowAll * smoothstep(0.7, 0.9, ny) * smoothstep(0.35, 0.6, n) * step(1.0, vWP.y));',
      '  diffuseColor.rgb *= wet1;',
      '  if (sn > 0.0) { vec3 s = scanN(12.0, u1 * 0.5, gx * 0.18, gy * 0.18); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.8, 0.84, 0.9), sn); slL = mix(slL, s.xy * 0.8 * nearK, sn); slR *= 1.0 - sn; } }'
    ].join('\n'),
    rough: 'roughnessFactor = mix(rgL * mix(1.0, 0.72, uWet), 0.5, sn);',
    normal: 'normal = lean(normal, vec3(1.0, 0.0, 0.0), vec3(0.0, 0.0, 1.0), slL); normal = lean(normal, rT, vec3(0.0, 1.0, 0.0), slR);'
  });
  /* kerbs, footpaths, bridges, poles: concrete with a little grain and joints */
  var builtMat = litMaterial(std({ vertexColors: true, side: THREE.DoubleSide, roughness: 0.88, metalness: 0 }), {
    key: 'built', defines: { USE_SSR: 1 }, uniforms: { uTime: LIT.uTime }, fhead: 'uniform float uTime; float wetK = 0.0, rgB = 0.88, pudB = 0.0; vec2 slB = vec2(0.0); vec3 bT = vec3(1.0, 0.0, 0.0), bB = vec3(0.0, 0.0, 1.0);\n',
    color: [
      '{ vec3 nn = normalize(vWN); float flat1 = step(0.7, abs(nn.y)), f = detailFade(40.0, 160.0);',
      '  vec3 along = normalize(cross(vec3(0.0, 1.0, 0.0), nn) + vec3(1e-4, 0.0, 0.0)); vec2 uv = flat1 > 0.5 ? vWP.xz : vec2(dot(vWP, along), vWP.y); vec2 gx = flat1 > 0.5 ? dFdx(vWP.xz) : vec2(dot(dFdx(vWP), along), dFdx(vWP.y)), gy = flat1 > 0.5 ? dFdy(vWP.xz) : vec2(dot(dFdy(vWP), along), dFdy(vWP.y));',
      '  if (flat1 < 0.5) { bT = along; bB = vec3(0.0, 1.0, 0.0); }',
      '  float tall = (1.0 - flat1) * smoothstep(0.3, 0.6, length(vec2(dFdx(vWP.y), dFdy(vWP.y))) * 0.0 + step(3.0, vWP.y) * 0.0); float la = 1.0, k = 0.42;',
      '  vec3 a = scanC(la, uv * k, gx * k, gy * k), b = scanC(13.0, uv * 0.11, gx * 0.11, gy * 0.11), s = scanN(la, uv * k, gx * k, gy * k);',
      '  diffuseColor.rgb *= mix(vec3(1.0), a, f) * mix(vec3(1.0), 0.72 + 0.28 * b, 0.8); slB = s.xy * 0.75 * detailFade(12.0, 60.0); rgB = mix(0.88, clamp(s.z, 0.6, 1.0), f);',
      '  vec2 pw = fwidth(vWP.xz); float jx = abs(fract((vWP.x + vWP.z) * 0.62) - 0.5) * 1.6, joint = (1.0 - smoothstep(0.008, 0.022, jx)) * step(0.8, nn.y) * (1.0 - smoothstep(0.01, 0.06, max(pw.x, pw.y)));',
      '  diffuseColor.rgb *= 1.0 - 0.5 * joint;',
      '  wetK = uWet * step(0.7, nn.y); pudB = wetK * smoothstep(0.52, 0.66, dfbm(vWP.xz * 0.5 + 4.0)) * (1.0 - joint); diffuseColor.rgb *= 1.0 - 0.38 * wetK; slB *= 1.0 - 0.85 * pudB; }'
    ].join('\n'),
    rough: 'roughnessFactor = mix(rgB, mix(0.34, 0.07, pudB), wetK);',
    normal: 'normal = lean(normal, bT, bB, slB); if (pudB > 0.01 && uWet > 0.5) { float q = pudB * detailFade(8.0, 30.0); if (q > 0.0) normal = lean(normal, vec3(1.0, 0.0, 0.0), vec3(0.0, 0.0, 1.0), rings(vWP.xz, uTime) * 0.10 * q); }'
  });
  var SKYC = { uZen: { value: new THREE.Color() }, uHor: { value: new THREE.Color() } };   /* the sky's colours, for what windows and water reflect */
  /* building surfaces: the pattern comes from a per-vertex surface code (aMat) and wall coordinates (aWin) */
  var HOUSE_FUN = [
    'float hBrick(vec2 p){ float row = floor(p.y / 0.086); float x = p.x / 0.235 + 0.5 * mod(row, 2.0); vec2 f = vec2(fract(x) * 0.235, fract(p.y / 0.086) * 0.086); float e = min(min(f.x, 0.235 - f.x), min(f.y, 0.086 - f.y)); return smoothstep(0.003, 0.011, e); }',
    'float hBoard(vec2 p){ float f = fract(p.y / 0.17); return f * 0.7 + smoothstep(0.0, 0.06, f) * 0.3; }',
    'float hBlock(vec2 p){ float row = floor(p.y / 0.32); float x = p.x / 0.62 + 0.37 * mod(row, 2.0); vec2 f = vec2(fract(x) * 0.62, fract(p.y / 0.32) * 0.32); float e = min(min(f.x, 0.62 - f.x), min(f.y, 0.32 - f.y)); return smoothstep(0.004, 0.016, e) * 0.85 + 0.15 * dnoise(p * 9.0); }',
    'float hIron(vec2 p){ return 0.5 + 0.5 * sin(p.x * 6.2832 / 0.19); }',
    'float hTile(vec2 p){ float row = floor(p.y / 0.31); float f = fract(p.y / 0.31); float c = fract(p.x / 0.27 + 0.5 * mod(row, 2.0)); return f * 0.6 + 0.4 * (0.5 + 0.5 * cos(c * 6.2832)); }',
    'float hSlate(vec2 p){ float row = floor(p.y / 0.24); float f = fract(p.y / 0.24); float c = fract(p.x / 0.3 + 0.5 * mod(row, 2.0)); return f * 0.8 + 0.2 * smoothstep(0.0, 0.04, min(c, 1.0 - c)); }',
    'float hPanel(vec2 p){ vec2 f = vec2(fract(p.x / 1.5) * 1.5, fract(p.y / 3.6) * 3.6); float e = min(min(f.x, 1.5 - f.x), min(f.y, 3.6 - f.y)); return smoothstep(0.01, 0.03, e); }',
    'float hPaling(vec2 p){ float f = fract(p.x / 0.15); return smoothstep(0.0, 0.08, f) * smoothstep(1.0, 0.92, f); }',
    'float surfH(float m, vec2 p){',
    '  if (m == 1.0) return hBrick(p); if (m == 2.0) return hBoard(p); if (m == 3.0) return hBlock(p); if (m == 10.0 || m == 20.0 || m == 9.0) return hIron(p);',
    '  if (m == 21.0) return hTile(p); if (m == 23.0) return hSlate(p); if (m == 12.0) return hPanel(p); if (m == 8.0) return hPaling(p); return 0.5; }'
  ].join('\n') + [
    '',
    '/* v15: every television in town shows the same programme, so they all flicker together */',
    'float tele(){ float a = floor(uTime * 1.3), b = floor(uTime * 9.0); return 0.3 + 0.55 * dh1(vec2(a, 3.0)) + 0.15 * dh1(vec2(b, 5.0)); }',
    '/* what stands in a shop window, seen a little way in. q is metres across the bay and up from the sill; id picks the shop. */',
    'vec3 shopIn(vec2 q, float id, out float glow, out float gap){',
    '  float k = floor(fract(id * 7.31) * 7.99), w = fract(id * 23.7); vec3 wall = w < 0.2 ? vec3(0.5, 0.2, 0.06) : w < 0.4 ? vec3(0.42, 0.33, 0.1) : w < 0.6 ? vec3(0.12, 0.24, 0.2) : w < 0.8 ? vec3(0.4, 0.13, 0.14) : vec3(0.45, 0.4, 0.3);',
    '  vec3 c = wall * (0.75 + 0.25 * q.y / 2.4); glow = 1.0; float n = fract(id * 91.3);',
    '  if (q.x < 0.45 || q.x > 4.55) c *= 0.45;',
    '  if (q.y < 0.12) c = vec3(0.16, 0.1, 0.06);',
    '  vec3 c0 = c; gap = 0.0;',
    '  if (k < 2.0) {            /* dummies in this year\'s clothes */',
    '    float cx = floor(q.x / 1.05); vec2 f = vec2(q.x - (cx + 0.5) * 1.05, q.y); float hs = fract(sin(cx * 17.1 + id * 50.0) * 917.0); vec3 dress = hs < 0.3 ? vec3(0.7, 0.28, 0.05) : hs < 0.55 ? vec3(0.62, 0.5, 0.16) : hs < 0.8 ? vec3(0.16, 0.3, 0.33) : vec3(0.6, 0.53, 0.42);',
    '    float hw = f.y < 0.95 ? 0.13 + 0.1 * (0.95 - f.y) : f.y < 1.5 ? 0.13 + 0.09 * (f.y - 0.95) : 0.0; if (abs(f.x) < hw && f.y > 0.12) c = dress * (0.7 + 0.5 * step(0.5, fract(f.y * (3.0 + 5.0 * hs)))); if (length(vec2(f.x, (f.y - 1.72) * 0.8)) < 0.095 || (abs(f.x) < 0.035 && f.y > 1.45 && f.y < 1.7)) c = vec3(0.62, 0.5, 0.4);',
    '  } else if (k < 3.0) {     /* television sets */',
    '    vec2 g = vec2(q.x / 0.82, (q.y - 0.12) / 0.66), i = floor(g), f = fract(g) - 0.5; c = vec3(0.2, 0.1, 0.045); vec2 sf = abs(f - vec2(-0.1, 0.0)); if (max(sf.x - 0.3, sf.y - 0.36) < 0.0) { float t = tele(); c = mix(vec3(0.25, 0.4, 0.75), vec3(0.6, 0.75, 0.9), t) * (0.35 + 1.1 * t) * (0.8 + 0.2 * sin(q.y * 190.0)); if (length(vec2(f.x + 0.1, f.y + 0.05)) < 0.13) c *= 0.3; glow = 2.0; }',
    '  } else if (k < 4.0) {     /* lamps */',
    '    float cx = floor(q.x / 0.8); vec2 f = vec2(q.x - (cx + 0.5) * 0.8, q.y - 1.25 - 0.55 * fract(sin(cx * 7.7 + id) * 31.0)); float d = length(f * vec2(1.0, 1.25)); c = mix(c * 0.6, vec3(1.0, 0.5, 0.14) * 1.25, smoothstep(0.23, 0.19, d)); c += vec3(1.0, 0.45, 0.12) * 0.12 / (d * d * 9.0 + 0.4); if (abs(f.x) < 0.012 && f.y > 0.0) c = vec3(0.04);',
    '  } else if (k < 5.0) {     /* a pyramid of tins, all the same */',
    '    float row = floor((q.y - 0.12) / 0.2), cc = floor(q.x / 0.17 + 0.5 * mod(row, 2.0)); vec2 f = vec2(fract(q.x / 0.17 + 0.5 * mod(row, 2.0)), fract((q.y - 0.12) / 0.2)); if (abs(q.x - 2.5) < 1.6 - row * 0.17 && q.y > 0.12) c = (f.y > 0.3 && f.y < 0.75 ? vec3(0.72, 0.62, 0.4) : vec3(0.6, 0.12, 0.05)) * (0.55 + 0.6 * sin(f.x * 3.1416));',
    '  } else if (k < 6.0) {     /* clocks, stopped together */',
    '    vec2 g = vec2(q.x / 0.6, q.y / 0.6), i = floor(g), f = fract(g) - 0.5; float d = length(f), th = atan(f.x, f.y); if (d < 0.38 && q.y > 0.6) { c = d > 0.33 ? vec3(0.35, 0.2, 0.08) : vec3(0.8, 0.76, 0.62); if (d < 0.3 && abs(f.x * cos(2.2) - f.y * sin(2.2)) < 0.022 && dot(f, vec2(sin(2.2), cos(2.2))) > 0.0) c = vec3(0.05); if (d < 0.2 && abs(f.x * cos(4.0) - f.y * sin(4.0)) < 0.028 && dot(f, vec2(sin(4.0), cos(4.0))) > 0.0) c = vec3(0.05); }',
    '  } else if (k < 7.0) {     /* one chair, and wallpaper */',
    '    vec2 g = q / 0.5; g.x += 0.5 * mod(floor(g.y), 2.0); float d = length(fract(g) - 0.5); c = mix(vec3(0.5, 0.26, 0.07), vec3(0.62, 0.45, 0.16), step(d, 0.42)); c = mix(c, vec3(0.3, 0.12, 0.04), step(d, 0.24)); if (q.y < 0.12) c = vec3(0.2, 0.08, 0.05);',
    '    vec2 h = q - vec2(1.5 + 2.0 * n, 0.12); if ((abs(h.x) < 0.24 && abs(h.y - 0.45) < 0.05) || (abs(h.x + 0.22) < 0.03 && h.y > 0.0 && h.y < 0.98) || (abs(h.x - 0.21) < 0.025 && h.y > 0.0 && h.y < 0.45)) c = vec3(0.9, 0.85, 0.74);',
    '  } else {                  /* shelves of boxes */',
    '    float row = floor(q.y / 0.55), f = fract(q.y / 0.55), cc = floor(q.x / 0.24), h = fract(sin(cc * 12.98 + row * 78.2 + id * 9.0) * 4375.5); if (f < 0.07) c = vec3(0.3, 0.19, 0.1); else if (f < 0.3 + 0.5 * h && fract(q.x / 0.24) > 0.08) c = h < 0.25 ? vec3(0.7, 0.3, 0.08) : h < 0.5 ? vec3(0.65, 0.58, 0.4) : h < 0.75 ? vec3(0.13, 0.27, 0.27) : vec3(0.5, 0.13, 0.1); }',
    '  if ((k < 2.0 || k > 3.5 && k < 6.0) && q.y > 0.12 && distance(c, c0) < 0.001) gap = 1.0;',
    '  return c; }',
    '/* the shop itself behind what is on show: lino, a lit ceiling, a counter and shelves along the back. p is where the eye goes in */',
    '/* (metres along the front, up from the floor), d the way it looks (along, up, in). */',
    'vec3 shopRoom(vec2 p, vec3 d, float id){',
    '  const float H = 3.0, D = 6.5, WD = 9.0; float w = fract(id * 23.7), sx = floor(p.x / WD), x0 = p.x - sx * WD; vec3 wall = w < 0.2 ? vec3(0.62, 0.34, 0.14) : w < 0.4 ? vec3(0.62, 0.52, 0.22) : w < 0.6 ? vec3(0.28, 0.44, 0.36) : w < 0.8 ? vec3(0.58, 0.30, 0.26) : vec3(0.66, 0.60, 0.46);',
    '  float tb = D / d.z, ty = d.y > 0.0 ? (H - p.y) / max(d.y, 1e-4) : p.y / max(-d.y, 1e-4), tx = d.x > 0.0 ? (WD - x0) / max(d.x, 1e-4) : x0 / max(-d.x, 1e-4), t = min(tb, min(ty, tx)); vec3 h = vec3(x0, p.y, 0.0) + d * t, c; float b = 0.0;',
    '  if (t == tb) { c = wall; float row = floor((h.y - 0.25) / 0.42), f = fract((h.y - 0.25) / 0.42), cc = floor(h.x / 0.19), q = fract(sin(cc * 12.98 + row * 78.2 + id * 9.0) * 4375.5); if (h.y > 0.25 && h.y < 2.35) { c = vec3(0.12, 0.08, 0.05); if (f > 0.93) c = vec3(0.42, 0.28, 0.15); else if (f < 0.3 + 0.5 * q && fract(h.x / 0.19) > 0.1) c = q < 0.25 ? vec3(0.75, 0.34, 0.1) : q < 0.5 ? vec3(0.72, 0.64, 0.44) : q < 0.75 ? vec3(0.2, 0.38, 0.36) : vec3(0.56, 0.17, 0.12); } }',
    '  else if (t == ty) { if (d.y > 0.0) { c = vec3(0.62, 0.58, 0.48); vec2 g = vec2(abs(fract(h.x / 2.25) - 0.5) * 2.25, abs(fract(h.z / 2.1) - 0.5) * 2.1); b = (1.0 - smoothstep(0.07, 0.11, g.x)) * (1.0 - smoothstep(0.70, 0.76, g.y)); } else { vec2 g = floor(h.xz / 0.45); c = mod(g.x + g.y, 2.0) < 0.5 ? vec3(0.44, 0.38, 0.28) : vec3(0.22, 0.13, 0.08); } }',
    '  else c = wall * 0.8;',
    '  float tc = 3.4 / d.z; if (tc < t) { vec3 q = vec3(x0, p.y, 0.0) + d * tc; if (q.y < 0.98 && q.x > 1.2 && q.x < 6.6) { c = q.y > 0.93 ? vec3(0.72, 0.66, 0.52) : vec3(0.36, 0.2, 0.09) * (0.8 + 0.2 * step(0.06, fract(q.x / 0.9))); h = q; b = 0.0; } }',
    '  c *= 0.34 + 0.36 * h.y / H + 0.34 * exp(-h.z * 0.9); return c * 0.62 + vec3(1.0, 0.96, 0.82) * b * 1.5; }'
  ].join('\n');
  var houseMat = litMaterial(std({ vertexColors: true, side: THREE.DoubleSide, roughness: 0.85, metalness: 0 }), {
    key: 'house', defines: { USE_SSR: 1, SKYLINE: 1 }, uniforms: { uSnowAll: LIT.uSnowAll, uZen: SKYC.uZen, uHor: SKYC.uHor },
    vhead: 'attribute vec3 aWin; attribute vec2 aMat; varying vec3 vWin; varying vec2 vMat;\n', vmain: 'vWin = aWin; vMat = aMat;',
    fhead: NOISE_GLSL + 'varying vec3 vWin; varying vec2 vMat; uniform float uTime; uniform float uSnowAll; uniform vec3 uZen; uniform vec3 uHor;\n' + HOUSE_FUN + '\nvec3 winCol = vec3(1.0, 0.72, 0.4), shopGlow = vec3(0.0); float winLit = 0.0, paneR = 0.0, glassM = 0.0, roughW = 0.85, metalW = 0.0, bAmt = 0.0; vec3 bT = vec3(1.0, 0.0, 0.0), bB = vec3(0.0, 1.0, 0.0); vec2 bG = vec2(0.0), slH = vec2(0.0); vec3 uT = vec3(1.0, 0.0, 0.0);\n',
    color: [
      '{ float wcode = floor(vWin.z + 0.5); float wt = floor(wcode / 1000.0 + 0.0001); float seed = wcode - wt * 1000.0; vec3 nn = normalize(vWN);',
      '  float mcode = floor(vMat.x + 0.5); float mat = floor(mcode / 10.0 + 0.001); float front = mcode - mat * 10.0; vec2 uv = vWin.xy;',
      '  float wall = step(abs(nn.y), 0.5); float roof = mat >= 20.0 ? 1.0 : 0.0;',
      '  float fade = detailFade(10.0, 75.0), fine = detailFade(6.0, 40.0);',
      '  if (roof > 0.5) { bT = normalize(cross(vec3(0.0, 1.0, 0.0), nn) + vec3(1e-4, 0.0, 0.0)); bB = normalize(cross(nn, bT)); }',
      '  else { bT = normalize(cross(vec3(0.0, 1.0, 0.0), nn) + vec3(1e-4, 0.0, 0.0)); bB = vec3(0.0, 1.0, 0.0); }',
      '  vec3 base = diffuseColor.rgb;',
      '  /* how much of the wall one pixel covers: a pattern fades to its average colour before it gets too fine to draw, so it never shimmers */',
      '  vec2 pw = fwidth(uv); float px = max(pw.x, pw.y);',
      '  #define KEEP(size) (1.0 - smoothstep(0.22, 0.62, px / (size)))',
      '  /* the scan that goes with each surface: which one, how big, how strong */',
      '  float la = 3.0, lk = 0.4, lc = 0.9, ln = 0.8; vec2 lu = uv; if (mat == 1.0) { la = 4.0; lu = uv / vec2(1.0, 1.204); lk = 1.0; lc = 0.95; ln = 1.0; } else if (mat == 2.0) { la = 5.0; lu = uv / vec2(1.9, 1.02); lk = 1.0; } else if (mat == 3.0) { la = 16.0; lk = 0.6; } else if (mat == 12.0) { la = 2.0; lk = 0.3; } else if (mat == 6.0 || mat == 8.0) { la = 5.0; lu = uv.yx * vec2(0.5, 0.97); lk = 1.0; lc = 0.8; } else if (mat == 7.0) { la = 6.0; lu = vec2(uv.x + uv.y * 0.3, uv.y); lk = 0.8; ln = 1.6; } else if (mat == 21.0) { la = 1.0; lk = 0.7; } else if (mat == 23.0) { la = 9.0; lk = 0.9; ln = 0.4; } else if (mat == 22.0) { la = 10.0; lk = 0.35; } else if (mat == 20.0 || mat == 10.0 || mat == 9.0) { lk = 0.5; ln = 0.4; lc = 0.8; }',
      '  vec2 ldx = dFdx(lu) * lk, ldy = dFdy(lu) * lk; vec3 sC = scanC(la, lu * lk, ldx, ldy), sN = scanN(la, lu * lk, ldx, ldy), sG = scanC(13.0, uv * vec2(0.21, 0.09) + seed * 0.37, dFdx(uv) * vec2(0.21, 0.09), dFdy(uv) * vec2(0.21, 0.09)); float scn = detailFade(50.0, 190.0);',
      '  { float sg0 = sign(dot(dFdx(vWP), bT) * dFdx(uv.x) + dot(dFdy(vWP), bT) * dFdy(uv.x)); uT = bT * (sg0 == 0.0 ? 1.0 : sg0); }',
      '  /* surface patterns */',
      '  if (mat == 1.0) {',
      '    float row = floor(uv.y / 0.086), bx = uv.x / 0.24 + 0.5 * mod(row, 2.0);',
      '    diffuseColor.rgb = mix(mix(base, vec3(0.45, 0.43, 0.4), 0.10), base * 0.98, KEEP(0.086)) * mix(1.0, 0.84 + 0.32 * dh1(vec2(floor(bx), row) + seed), KEEP(0.1) * 0.7);',
      '    roughW = 0.88;',
      '  } else if (mat == 2.0) {',
      '    diffuseColor.rgb = base * (0.94 + 0.12 * dh1(vec2(floor(uv.y / 0.17), seed))); roughW = 0.55;',
      '  } else if (mat == 3.0) {',
      '    float row = floor(uv.y / 0.32), bx = uv.x / 0.62 + 0.37 * mod(row, 2.0); float m = 1.0 - smoothstep(0.85, 1.0, hBlock(uv));',
      '    diffuseColor.rgb = mix(base, base * (0.85 + 0.25 * dh1(vec2(floor(bx), row) + seed)) * (1.0 - 0.25 * m) * (0.9 + 0.2 * dnoise(uv * 7.0)), KEEP(0.32)); bAmt = 0.5 * fine * KEEP(0.2); roughW = 0.95;',
      '  } else if (mat == 4.0) {',
      '    diffuseColor.rgb *= mix(1.0, 0.9 + 0.2 * dnoise(uv * 4.0 + seed), fade); roughW = 0.9;',
      '  } else if (mat == 10.0 || mat == 9.0) {',
      '    diffuseColor.rgb *= mix(0.93, 0.8 + 0.22 * hIron(uv), KEEP(0.19)); bAmt = 0.8 * fine * KEEP(0.12); roughW = 0.5; metalW = 0.35;',
      '    if (mat == 9.0) diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.75, 0.74, 0.7), step(0.5, fract(uv.x / 0.6)) * 0.35);',
      '  } else if (mat == 12.0) {',
      '    diffuseColor.rgb *= mix(0.98, 0.78 + 0.22 * hPanel(uv), KEEP(0.5)) * (0.9 + 0.2 * dh1(floor(uv / vec2(1.5, 3.6)) + seed)); roughW = 0.8;',
      '  } else if (mat == 6.0) {',
      '    float f = fract(uv.x / 0.13); float top = 0.94 - abs(f - 0.3) * 0.6;',
      '    float rail = step(abs(uv.y - 0.28), 0.045) + step(abs(uv.y - 0.72), 0.045);',
      '    if ((f > 0.6 && rail < 0.5) || uv.y > top) discard;',
      '    roughW = 0.8;',
      '  } else if (mat == 7.0) {',
      '    float lf = dnoise(vWP.xz * 7.0 + vWP.y * 5.0) * 0.5 + dnoise(vWP.xz * 19.0 - vWP.y * 17.0) * 0.5; diffuseColor.rgb *= mix(1.0, 0.45 + 1.1 * lf, fade) * (nn.y > 0.5 ? 1.25 : 0.65 + 0.35 * smoothstep(0.0, 1.0, uv.y + 0.5)); roughW = 0.95;',
      '  } else if (mat == 8.0) {',
      '    diffuseColor.rgb *= mix(0.94, 0.62 + 0.4 * hPaling(uv) * (0.8 + 0.4 * dh1(vec2(floor(uv.x / 0.15), seed))), KEEP(0.15)) * (0.75 + 0.3 * smoothstep(0.0, 0.9, uv.y)); bAmt = 0.5 * fine * KEEP(0.1); roughW = 0.95;',
      '  } else if (mat == 20.0) {',
      '    diffuseColor.rgb *= mix(0.93, 0.8 + 0.22 * hIron(uv), KEEP(0.19)) * (1.0 - 0.1 * (1.0 - smoothstep(0.0, 0.05, abs(fract(uv.y / 2.4) - 0.5) * 2.4 - px)) * KEEP(0.6)); bAmt = 0.9 * fine * KEEP(0.12); roughW = 0.42; metalW = 0.45;',
      '  } else if (mat == 21.0) {',
      '    float row = floor(uv.y / 0.31); diffuseColor.rgb *= mix(1.0, (0.72 + 0.28 * hTile(uv)) * (0.88 + 0.24 * dh1(vec2(floor(uv.x / 0.27), row) + seed)), KEEP(0.29)); bAmt = 0.8 * fine * KEEP(0.2); roughW = 0.75;',
      '  } else if (mat == 23.0) {',
      '    diffuseColor.rgb *= mix(1.0, (0.78 + 0.22 * hSlate(uv)) * (0.88 + 0.24 * dh1(vec2(floor(uv.x / 0.3), floor(uv.y / 0.24)) + seed)), KEEP(0.24)); bAmt = 0.6 * fine * KEEP(0.16); roughW = 0.6;',
      '  } else if (mat == 22.0) {',
      '    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.3, 0.29, 0.27), 0.25) * (0.85 + 0.25 * dfbm(vWP.xz * 0.6));',
      '    diffuseColor.rgb *= 1.0 - 0.12 * step(0.94, fract(dot(vWP.xz, vec2(0.7071)) / 1.2)) * fade; roughW = 0.95;',
      '  }',
      '  { float q = scn * lc; diffuseColor.rgb *= mix(vec3(1.0), sC, q); slH = sN.xy * ln * detailFade(18.0, 80.0); roughW = mix(roughW, clamp(roughW * 0.5 + sN.z * 0.55, 0.25, 1.0), scn);',
      '    /* forty years of weather: soot, streaks under ledges, damp at the foot */',
      '    diffuseColor.rgb *= mix(1.0, 0.62 + 0.38 * sG.g, (roof > 0.5 ? 0.55 : 0.5)); if (metalW > 0.3) { float ru = smoothstep(0.55, 0.15, sG.g) * step(0.5, fract(seed * 0.71)); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.16, 0.065, 0.03) * (0.6 + 0.6 * sC.g), ru * 0.75); metalW *= 1.0 - ru; roughW = mix(roughW, 0.9, ru); } }',
      '  /* v15: a city wall now and then wears a broad painted stripe that runs along and then turns up to the roof */',
      '  if (wt == 4.0 && wall > 0.5 && (mat == 4.0 || mat == 12.0 || mat == 1.0) && fract(seed * 0.377) < 0.42) {',
      '    vec2 q = vec2((uv.x - mix(-6.0, 9.0, fract(seed * 0.71))) * (fract(seed * 0.133) < 0.5 ? 1.0 : -1.0), uv.y - 3.75); float d = q.x < 0.0 ? q.y : q.y < 3.6 ? 3.6 - length(vec2(q.x, q.y - 3.6)) : 3.6 - q.x; d /= 0.62;',
      '    if (d > 0.0 && d < 4.0) { float bd = floor(d); vec3 pc = bd < 1.0 ? vec3(0.32, 0.07, 0.025) : bd < 2.0 ? vec3(0.72, 0.2, 0.025) : bd < 3.0 ? vec3(0.75, 0.42, 0.06) : vec3(0.72, 0.62, 0.42); diffuseColor.rgb = mix(diffuseColor.rgb, pc, 0.86 * (0.8 + 0.25 * dfbm(uv * 1.3))); bAmt *= 0.6; slH *= 0.5; }',
      '  }',
      '  /* windows, frames, sills and doors */',
      '  if (wt > 0.5 && wall > 0.5) {',
      '    float lvl = (wt == 2.0 || wt == 4.0 || wt == 5.0) ? 3.6 : 3.0;',
      '    float fl = floor(uv.y / lvl); float fy = uv.y - fl * lvl;',
      '    float sp = wt == 5.0 ? 1.7 : (wt == 2.0 || wt == 4.0) ? 2.6 : wt == 3.0 ? 2.8 : 3.6;',
      '    float ww = wt == 5.0 ? 1.55 : wt == 3.0 ? 1.0 : wt == 1.0 ? 1.6 : 1.7;',
      '    float cc = floor(uv.x / sp); float fx = uv.x - cc * sp;',
      '    float y0 = wt == 3.0 ? 0.8 : wt == 5.0 ? 0.3 : 0.95; float y1 = wt == 3.0 ? 2.45 : wt == 5.0 ? lvl - 0.3 : 2.25;',
      '    float dx = abs(fx - sp * 0.5) - ww * 0.5, dyb = y0 - fy, dyt = fy - y1;',
      '    float aa = px * 0.7 + 0.002;',
      '    float show = step(0.3, uv.y) * step(fl * lvl + y1 + 0.12, vMat.y);          /* no window where the eave would cut it */',
      '    float inW = (1.0 - smoothstep(-aa, aa, dx)) * (1.0 - smoothstep(-aa, aa, dyb)) * (1.0 - smoothstep(-aa, aa, dyt)) * show;',
      '    float house = step(wt, 3.5);',
      '    float frame = (1.0 - smoothstep(-aa, aa, dx - 0.08)) * (1.0 - smoothstep(-aa, aa, dyb - 0.08)) * (1.0 - smoothstep(-aa, aa, dyt - 0.08)) * show * (1.0 - inW) * house;',
      '    float sill = (1.0 - smoothstep(0.05 - aa, 0.05 + aa, abs(fy - y0 + 0.11))) * (1.0 - smoothstep(0.14 - aa, 0.14 + aa, dx)) * show * house;',
      '    float shop = 0.0;',
      '    if (wt == 4.0 && fl < 0.5 && fl > -0.5) { shop = 1.0; float sx = fract(uv.x / 4.5) * 4.5; inW = step(0.4 * 4.5 * 0.35, sx) * step(0.35, fy) * step(fy, 2.75) * step(3.1, vMat.y); frame = step(0.27, fy) * step(fy, 2.83) * step(0.55, sx) * (1.0 - inW) * step(3.1, vMat.y); sill = 0.0; }',
      '    float h1 = fract(sin(cc * 12.9898 + fl * 78.233 + seed * 3.17) * 43758.5453);',
      '    float h2 = fract(sin(cc * 39.346 + fl * 11.135 + seed * 7.31) * 24634.6345);',
      '    if (wt == 1.0 && h1 < 0.4) { inW = 0.0; frame = 0.0; sill = 0.0; }',
      '    if (front > 0.5 && fl < 0.5 && abs(uv.x) < 1.4) { inW = 0.0; frame = 0.0; sill = 0.0; }',
      '    float lit = step(1.0 - (wt >= 4.0 ? 0.55 : 0.4), h2);',
      '    float fd = smoothstep(150.0, 480.0, length(vWP - cameraPosition));',
      '    float cov = (wt == 5.0 ? 0.55 : wt == 1.0 ? 0.1 : 0.28) * show;',
      '    inW = mix(inW, cov, fd); lit = mix(lit, wt >= 4.0 ? 0.5 : 0.4, fd); frame *= 1.0 - fd; sill *= 1.0 - fd;',
      '    vec3 fc = (mat == 2.0 || mat == 3.0 || wt == 3.0 || seed > 480.0) ? vec3(0.8, 0.78, 0.72) : vec3(0.2, 0.2, 0.19);',
      '    if (shop > 0.5) fc = vec3(0.3, 0.29, 0.27);',
      '    /* glazing bars: a sash window has its rail half way, a modern one a mullion */',
      '    float barx = abs(fx - sp * 0.5), bary = abs(fy - mix(y0, y1, 0.5)); float bars = wt == 3.0 ? 1.0 - smoothstep(0.022, 0.022 + aa, min(barx, bary)) : wt == 5.0 ? 0.0 : 1.0 - smoothstep(0.025, 0.025 + aa, abs(barx - ww * (wt == 1.0 ? 0.0 : 0.17)));',
      '    bars *= inW * (1.0 - shop) * (1.0 - fd) * KEEP(0.3);',
      '    diffuseColor.rgb = mix(diffuseColor.rgb, fc, max(max(frame, sill), bars));',
      '    /* the room behind: dark, lighter at the bottom, with curtains drawn to the sides or a blind part way down */',
      '    float wx = clamp(barx / (ww * 0.5), 0.0, 1.0), wy = clamp((fy - y0) / (y1 - y0), 0.0, 1.0);',
      '    vec3 cloth = mix(vec3(0.42, 0.3, 0.16), vec3(0.62, 0.58, 0.48), fract(h1 * 7.0)) * (0.75 + 0.25 * sin(fx * 60.0) * KEEP(0.1));',
      '    /* the room behind the glass: walls, floor, ceiling and a few things in it, seen in true depth */',
      '    vec3 room = vec3(0.05, 0.048, 0.045), glowR = vec3(1.0);',
      '    if (fd < 0.98 && shop < 0.5 && inW > 0.01) { vec3 vv = normalize(cameraPosition - vWP); vec3 rd = vec3(-dot(vv, uT), -vv.y, max(abs(dot(vv, nn)), 0.06)); vec3 rs = vec3(sp * 0.98, lvl * 0.94, wt >= 4.0 ? 5.0 : 3.6), ro = vec3(fx, fy, 0.0);',
      '      vec3 ta = vec3((rd.x > 0.0 ? rs.x - ro.x : ro.x) / max(abs(rd.x), 1e-4), (rd.y > 0.0 ? rs.y - ro.y : ro.y) / max(abs(rd.y), 1e-4), rs.z / rd.z); float t = min(ta.x, min(ta.y, ta.z)); vec3 hp = ro + rd * t; float deep = hp.z / rs.z, pk = fract(h1 * 17.3);',
      '      vec3 wcol = pk < 0.3 ? vec3(0.42, 0.36, 0.24) : pk < 0.55 ? vec3(0.36, 0.24, 0.13) : pk < 0.8 ? vec3(0.30, 0.34, 0.27) : vec3(0.44, 0.31, 0.27);',
      '      if (ta.y <= min(ta.x, ta.z)) wcol = rd.y > 0.0 ? vec3(0.55, 0.53, 0.48) : vec3(0.17, 0.10, 0.06) * (0.8 + 0.4 * step(0.5, fract(hp.x * 2.0))); else if (ta.z < ta.x) { vec2 q = hp.xy - vec2(rs.x * (0.3 + 0.4 * h2), rs.y * 0.52); vec2 aq = abs(q); if (aq.x < 0.34 && aq.y < 0.25) wcol = aq.x < 0.29 && aq.y < 0.2 ? mix(vec3(0.5, 0.25, 0.1), vec3(0.15, 0.3, 0.33), step(0.0, q.y + 0.1 * sin(q.x * 9.0))) : vec3(0.1, 0.06, 0.03); if (hp.y < 0.95 && abs(hp.x - rs.x * (0.35 + 0.3 * fract(h2 * 7.0))) < 0.62) wcol = vec3(0.22, 0.09, 0.05) * (0.7 + 0.3 * step(0.45, hp.y)); } else wcol *= 0.86;',
      '      glowR = wcol * 2.2 * (0.35 + 0.9 * exp(-length(hp - vec3(rs.x * 0.5, rs.y * 0.86, rs.z * 0.55)) * 0.62)); room = wcol * mix(0.34, 0.07, sqrt(deep)); }',
      '    float cur = h1 > 0.35 ? smoothstep(mix(0.45, 0.85, fract(h1 * 13.0)) - 0.02, mix(0.45, 0.85, fract(h1 * 13.0)) + 0.02, wx) : step(1.0 - fract(h2 * 9.0) * 0.6, wy);',
      '    if (wt == 5.0 || shop > 0.5) cur *= 0.0;',
      '    room = mix(room, cloth * 0.4, cur * (1.0 - fd));',
      '    float h3 = fract(h1 * 31.7 + h2 * 5.3); float spot = 1.0 - 0.6 * smoothstep(0.1, 1.0, length(vec2(wx * 0.8 + (h3 - 0.5), wy - 0.45)));',
      '    winCol = h3 < 0.42 ? vec3(1.0, 0.56, 0.22) : h3 < 0.6 ? vec3(1.0, 0.76, 0.45) : h3 < 0.72 ? vec3(1.0, 0.34, 0.09) : h3 < 0.8 ? vec3(0.62, 0.9, 0.62) : h3 < 0.85 ? vec3(1.0, 0.3, 0.42) : vec3(0.26, 0.45, 1.0) * tele() * 1.6;',
      '    winCol *= mix(glowR, cloth * 1.5 * spot, cur) * 0.9; winCol = mix(winCol, vec3(1.0, 0.6, 0.3) * 0.55, fd);',
      '    if (shop > 0.5 && inW > 0.01 && fd < 0.9) {',
      '      vec3 vv = normalize(cameraPosition - vWP); float sg = sign(dot(dFdx(vWP), bT) * dFdx(uv.x) + dot(dFdy(vWP), bT) * dFdy(uv.x)), dn = max(abs(dot(vv, nn)), 0.22);',
      '      vec2 go = -vec2(dot(vv, bT) * sg, vv.y) / dn * 0.75; float bay = floor(uv.x / 4.5), gl = 1.0, gap = 0.0, sid = fract(sin(bay * 3.71 + seed * 0.913) * 437.58); vec2 q = vec2(fract(uv.x / 4.5) * 4.5, fy - 0.35) + clamp(go, -1.6, 1.6);',
      '      vec3 disp = shopIn(q, sid, gl, gap); disp *= 0.34 + 0.56 * smoothstep(0.0, 2.3, q.y) * (1.0 - 0.45 * smoothstep(0.9, 2.5, abs(q.x - 2.25))); if (gap > 0.5) disp = shopRoom(vec2(uv.x, fy), vec3(-dot(vv, bT) * sg, -vv.y, dn), fract(sin(floor(uv.x / 9.0) * 5.17 + seed * 0.713) * 311.7)); room = disp * 0.46; lit = 0.0; shopGlow = disp * gl * inW * step(0.15, h2) * (1.0 - fd); }',
      '    room *= 0.45 + 0.55 * smoothstep(0.0, 0.22, 1.0 - wy) ;                       /* the lintel shades the top of the pane */',
      '    float glass = inW * (1.0 - bars);',
      '    diffuseColor.rgb = mix(diffuseColor.rgb, room, glass);',
      '    if (house > 0.5) { float under = smoothstep(0.32, 0.0, y0 - 0.16 - fy) * step(fy, y0 - 0.16) * (1.0 - smoothstep(0.14, 0.2, dx)) * show; diffuseColor.rgb *= 1.0 - 0.28 * under * (1.0 - fd); }',
      '    glassM = glass * (1.0 - fd * 0.35); paneR = (h2 - 0.5); winLit = lit * glass; bAmt *= 1.0 - max(inW, max(frame, sill)); slH *= 1.0 - max(inW, max(frame, sill)); roughW = mix(roughW, 0.5, max(frame, sill));',
      '    if (front > 0.5) {',
      '      float door = step(abs(uv.x), 0.47) * step(0.12, uv.y) * step(uv.y, 2.2) * step(2.3, vMat.y);',
      '      float dframe = step(abs(uv.x), 0.56) * step(0.0, uv.y) * step(uv.y, 2.28) * (1.0 - door) * step(2.3, vMat.y);',
      '      float pick = fract(seed * 0.618);',
      '      vec3 dc = pick < 0.25 ? vec3(0.35, 0.06, 0.04) : pick < 0.5 ? vec3(0.08, 0.2, 0.12) : pick < 0.75 ? vec3(0.22, 0.13, 0.07) : vec3(0.7, 0.68, 0.6);',
      '      float panel = step(0.06, abs(uv.x) ) * step(abs(abs(uv.x) - 0.22), 0.14) * step(abs(fract((uv.y - 0.2) / 0.66) - 0.5), 0.36);',
      '      diffuseColor.rgb = mix(diffuseColor.rgb, dc * (1.0 - 0.18 * panel), door);',
      '      diffuseColor.rgb = mix(diffuseColor.rgb, fc, dframe);',
      '      bAmt *= 1.0 - door - dframe; slH *= 1.0 - door - dframe; roughW = mix(roughW, 0.45, door);',
      '    }',
      '  }',
      '  /* soot and weathering near the ground and on old roofs */',
      '  if (wall > 0.5 && roof < 0.5) diffuseColor.rgb *= 0.72 + 0.28 * smoothstep(-0.4, 1.3, uv.y);',
      '  if (roof > 0.5) diffuseColor.rgb *= 0.85 + 0.3 * dfbm(vWP.xz * 0.35 + seed);',
      '  if (nn.y > 0.35) diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.85, 0.88, 0.92), uSnowAll * 0.9);',
      '  diffuseColor.rgb *= 1.0 - 0.15 * uWet;',
      '  if (bAmt > 0.0) { float e = 0.012; float m2 = (mat == 22.0 || mat == 4.0) ? 0.0 : mat; float h0 = surfH(m2, uv), hx = surfH(m2, uv + vec2(e, 0.0)), hy = surfH(m2, uv + vec2(0.0, e)); bG = vec2(hx - h0, hy - h0) / e * 0.012 * bAmt; } }'
    ].join('\n'),
    rough: 'roughnessFactor = mix(roughW, 0.06, glassM); metalnessFactor = mix(metalW, 0.0, glassM); roughnessFactor = mix(roughnessFactor, 0.2, uWet * step(0.4, normalize(vWN).y));',
    normal: 'if (bAmt > 0.0) normal = bumpN(normal, bT, bB, bG.x, bG.y); normal = lean(normal, uT, bB, slH); if (glassM > 0.0) normal = lean(normal, uT, bB, vec2(paneR * 0.035, paneR * 0.02) * glassM);',
    spec: 'material.specularColor = mix(material.specularColor, vec3(0.11), glassM); material.specularColorBlended = mix(material.specularColorBlended, vec3(0.11), glassM);',
    pre: [
      'gl_FragColor.rgb += winLit * winCol * 1.5 * uNight + shopGlow * (0.05 + 0.72 * uNight);'].join('\n')
  });
  var roadMat = litMaterial(std({ vertexColors: true, roughness: 0.9, metalness: 0 }), {
    key: 'road', defines: { USE_SSR: 1 }, uniforms: { uTime: LIT.uTime }, fhead: 'uniform float uTime; float puddle = 0.0, rr = 0.9; vec2 slA = vec2(0.0);\n',
    color: [
      '{ float f = detailFade(10.0, 180.0); vec2 gx = dFdx(vWP.xz), gy = dFdy(vWP.xz);',
      '  float patchy = smoothstep(0.6, 0.64, dfbm(vWP.xz * 0.07 + 3.0)), low = dfbm(vWP.xz * 0.3);',
      '  diffuseColor.rgb = diffuseColor.rgb * vec3(1.55, 1.46, 1.36) + vec3(0.004, 0.003, 0.002);     /* v15: sun-bleached; it used to look black in the shade */',
      '  diffuseColor.rgb *= mix(1.0, 0.80, patchy * f) * (0.92 + 0.16 * low);',
      '  /* chip seal: the scanned asphalt close by, the stains and repairs of forty years further off */',
      '  float near1 = detailFade(25.0, 90.0); mat2 rt = mat2(0.342, -0.266, 0.266, 0.342); float tw = smoothstep(0.42, 0.58, dnoise(vWP.xz * 0.43 + 9.0)); vec3 a = mix(scanC(0.0, vWP.xz * 0.55, gx * 0.55, gy * 0.55), scanC(0.0, rt * vWP.xz, rt * gx, rt * gy), tw), g = scanC(13.0, vWP.xz * 0.071, gx * 0.071, gy * 0.071), s = scanN(0.0, vWP.xz * 0.55, gx * 0.55, gy * 0.55);',
      '  float pw = max(length(gx), length(gy)), sk = 1.0 - smoothstep(0.003, 0.010, pw), stone = dnoise(vWP.xz * 61.0); diffuseColor.rgb *= mix(vec3(1.0), a * a, near1) * (0.84 + 0.16 * g.g) * (1.0 + (stone - 0.5) * 0.5 * sk);',
      '  slA = s.xy * mix(0.5, 1.1, near1) * f; rr = mix(0.9, clamp(s.z + 0.2, 0.6, 1.0), near1);',
      '  /* cracks, some of them run with tar */',
      '  float ridge = abs(dnoise(vWP.xz * 0.16 + dnoise(vWP.xz * 1.3) * 0.11 + dnoise(vWP.xz * 5.0) * 0.02) - 0.5), where = smoothstep(0.60, 0.78, dnoise(vWP.xz * 0.21 + 5.0)) * f, crack = (1.0 - smoothstep(0.0, 0.0022, ridge)) * where, tar = (1.0 - smoothstep(0.0028, 0.0045, ridge)) * where * step(0.62, dnoise(vWP.xz * 0.05 + 40.0));',
      '  diffuseColor.rgb *= 1.0 - 0.35 * crack; diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.026, 0.025, 0.025), tar * 0.62); rr = mix(rr, 0.5, tar); slA *= 1.0 - tar;',
      '  float hollow = dfbm(vWP.xz * 0.11 + 1.7); puddle = smoothstep(0.50, 0.60, hollow + (1.0 - g.g) * 0.05) * smoothstep(0.35, 0.9, uWet);',
      '  diffuseColor.rgb *= 1.0 - 0.45 * uWet - 0.2 * puddle;',
      '  rr = mix(mix(rr, 0.30 + 0.12 * (1.0 - a.g), uWet), 0.035, puddle); slA *= (1.0 - 0.5 * uWet) * (1.0 - puddle); }'
    ].join('\n'),
    rough: 'roughnessFactor = rr;',
    normal: 'normal = lean(normal, vec3(1.0, 0.0, 0.0), vec3(0.0, 0.0, 1.0), slA); if (puddle > 0.01 && uWet > 0.5) { float q = puddle * detailFade(8.0, 40.0); if (q > 0.0) normal = lean(normal, vec3(1.0, 0.0, 0.0), vec3(0.0, 0.0, 1.0), rings(vWP.xz, uTime) * 0.11 * q); }'
  });
  /* paint, wear, gutters and gravel laid on the ground: vertex colours with alpha */
  var decalMat = litMaterial(std({ vertexColors: true, transparent: true, depthWrite: false, roughness: 0.8, metalness: 0, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4 }), { key: 'decal',
    color: '{ float g = dnoise(vWP.xz * 5.0) * 0.6 + dnoise(vWP.xz * 21.0) * 0.4; vec2 gx = dFdx(vWP.xz) * 0.55, gy = dFdy(vWP.xz) * 0.55; vec3 a = scanC(0.0, vWP.xz * 0.55, gx, gy); diffuseColor.a *= mix(1.0, clamp((0.55 + 0.75 * g) * (0.35 + 0.65 * a.g), 0.0, 1.3), detailFade(15.0, 90.0)); diffuseColor.rgb *= 1.0 - 0.35 * uWet; }', rough: 'roughnessFactor = mix(0.8, 0.35, uWet);' });
  var markMat = litMaterial(std({ color: C('#ece9dd'), roughness: 0.6, metalness: 0, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4, alphaTest: 0.01 }), { key: 'mark',
    color: '{ vec2 gx = dFdx(vWP.xz) * 0.55, gy = dFdy(vWP.xz) * 0.55; vec3 a = scanC(0.0, vWP.xz * 0.55, gx, gy), g = scanC(13.0, vWP.xz * 0.3, gx * 0.55, gy * 0.55); float worn = smoothstep(0.62, 1.05, g.g * 0.75 + a.g * 0.3); diffuseColor.rgb *= mix(0.55, 0.92, worn) * mix(1.0, a.g, 0.6); diffuseColor.rgb *= 1.0 - 0.25 * uWet; }', rough: 'roughnessFactor = mix(0.62, 0.25, uWet);' });
  var waterU = { uTime: LIT.uTime, uWind: { value: 0.3 }, uRainW: { value: 0 } };
  /* v14: the sea is a disc of rings that grow with distance. As two triangles 80 km across, its depth near the camera was too
     coarse and the water could show in front of a low road beside it. */
  var seaGeo = (function () {
    var P = [0, 0, 0], I = [], R = [], r = 3, n = 48, k, j;
    while (r < HALF * 1.85) { R.push(r); r *= 1.45; } R.push(HALF * 1.85);
    for (k = 0; k < R.length; k++) for (j = 0; j < n; j++) P.push(Math.cos(j / n * 6.283185307) * R[k], Math.sin(j / n * 6.283185307) * R[k], 0);
    for (j = 0; j < n; j++) I.push(0, 1 + j, 1 + (j + 1) % n);
    for (k = 1; k < R.length; k++) for (j = 0; j < n; j++) { var a = 1 + (k - 1) * n + j, b = 1 + (k - 1) * n + (j + 1) % n; I.push(a, a + n, b, b, a + n, b + n); }
    var g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(P.map(function (v, q) { return q % 3 === 2 ? 1 : 0; }), 3)); g.setIndex(I); return g;
  })();
  /* v18: the sea is lit like everything else. Sixteen trains of waves give each point its slope; those too fine to see from here
     blur the reflection instead, which is what makes the long glitter under a low sun. The bottom shows near the shore, where the
     map of heights from above (tTop) says how deep it is, and the swash breaks there. */
  var waterMat = litMaterial(std({ color: 0xffffff, roughness: 0.1, metalness: 0 }), {
    key: 'water', defines: { USE_SSR: 1, WATER: 1 }, uniforms: waterU,
    fhead: [
      'uniform float uTime; uniform float uWind; uniform float uRainW; float rgW = 0.1, foamW = 0.0; vec2 slW = vec2(0.0);',
      'vec3 seaSlope(vec2 p, float px){ vec2 s = vec2(0.0); float lost = 0.0, amp = 0.030 + 0.075 * uWind, L = 23.0; p += 2.6 * vec2(dnoise(p * 0.031), dnoise(p * 0.031 + 7.7));',
      '  for (int i = 0; i < 16; i++) { float fi = float(i), a = 0.7 + 1.9 * (fract(fi * 0.618034 + 0.31) - 0.5) * (1.0 + fi * 0.05), k = 6.2831853 / L, w = sqrt(9.81 * k); vec2 d = vec2(cos(a), sin(a)); float ph = dot(d, p) * k - w * uTime + fi * 2.4, vis = 1.0 - smoothstep(0.16, 0.5, px / L), e = amp * (i < 3 ? 0.45 : 1.0);',
      '    s += d * (cos(ph) + 0.35 * cos(2.0 * ph + 0.6)) * e * vis; lost += e * e * 0.56 * (1.0 - vis * vis); L *= 0.735; p += d * cos(ph) * L * 0.10; }',
      '  return vec3(s, lost); }',
      ''].join('\n'),
    color: [
      '{ vec2 P = vWP.xz; float px = max(length(dFdx(P)), length(dFdy(P))) * 0.7, dist = length(vWP - cameraPosition), gust = smoothstep(0.25, 0.75, dfbm(P * 0.006 + uTime * 0.01));',
      '  vec3 w = seaSlope(P, px); slW = w.xy * (0.55 + 0.75 * gust); if (uRainW > 0.05 && dist < 40.0) slW += rings(P * 0.8, uTime) * 0.16 * uRainW * (1.0 - smoothstep(15.0, 40.0, dist));',
      '  float mss = (w.z + 0.0012) * (0.3 + 1.0 * gust) + 0.012 * uRainW; rgW = clamp(pow(2.0 * mss, 0.25), 0.07, 0.42);',
      '  float deep = 6.0; vec2 tc = (P - uTop.xy) * uTop.z; float ed = max(abs(tc.x), abs(tc.y)); if (uTop.w > 0.5 && ed < 0.49) { float h = textureLod(tTop, tc + 0.5, 0.0).r, h2 = 0.25 * (textureLod(tTop, tc + 0.5 + vec2(0.006, 0.002), 0.0).r + textureLod(tTop, tc + 0.5 - vec2(0.006, 0.002), 0.0).r + textureLod(tTop, tc + 0.5 + vec2(-0.002, 0.006), 0.0).r + textureLod(tTop, tc + 0.5 + vec2(0.002, -0.006), 0.0).r); deep = mix(clamp(-min(h, h2 * 0.6 + h * 0.4), 0.0, 6.0), 6.0, smoothstep(0.4, 0.49, ed)); }',
      '  vec3 body = mix(vec3(0.10, 0.095, 0.060), vec3(0.018, 0.052, 0.055), 1.0 - exp(-deep * 1.1));',
      '  float n1 = dfbm(P * 0.9 + vec2(uTime * 0.12, 0.0)), n2 = dnoise(P * 5.0 + w.xy * 6.0), swash = 0.35 + 0.22 * sin(uTime * 0.55 + dnoise(P * 0.08) * 9.0);',
      '  foamW = (1.0 - smoothstep(swash * 0.4, swash, deep)) * smoothstep(0.35, 0.62, n1 * 0.7 + n2 * 0.4); foamW = max(foamW, smoothstep(0.66 - 0.10 * uWind, 0.82, dfbm(P * 0.35 + slW * 3.0 - uTime * 0.08)) * smoothstep(0.55, 1.0, uWind) * 0.7 * smoothstep(0.35, 0.6, n2) * (1.0 - smoothstep(60.0, 300.0, dist)));',
      '  diffuseColor.rgb = mix(body, vec3(0.72, 0.76, 0.76), foamW * 0.8); }'
    ].join('\n'),
    rough: 'roughnessFactor = mix(rgW, 0.7, foamW);',
    normal: 'normal = lean(normal, vec3(1.0, 0.0, 0.0), vec3(0.0, 0.0, 1.0), -slW);',
    spec: 'material.specularColor = vec3(0.021); material.specularColorBlended = vec3(0.021);'
  });
  var water = new THREE.Mesh(seaGeo, waterMat); noProbe(water); water.receiveShadow = true;
  water.rotation.x = -Math.PI / 2; water.position.y = 0; scene.add(water);

  /* ==========================================================
     LAND COLOUR: satellite colour, then rock and snow on the mountain
     ========================================================== */
  var tc = new THREE.Color();
  var cRockB = C('#3d3027'), cRockG = C('#4a4640'), cRockL = C('#6d6a63'), cLawn = C('#5e7038'), cLitter = C('#6a6440'), cSand = C('#b8a983'), cPave = C('#7d7a74');
  function landColour(x, z, h, slope) {
    var fx = clamp((x + HALF) / CELL, 0, DN - 1.001), fz = clamp((z + HALF) / CELL, 0, DN - 1.001);
    var ix = fx | 0, iz = fz | 0, tx = fx - ix, tz = fz - iz, k = (iz * DN + ix) * 3, r = 0, g = 0, b = 0;
    var w00 = (1 - tx) * (1 - tz), w10 = tx * (1 - tz), w01 = (1 - tx) * tz, w11 = tx * tz, K = DN * 3;
    r = S2L[GRC[k]] * w00 + S2L[GRC[k + 3]] * w10 + S2L[GRC[k + K]] * w01 + S2L[GRC[k + K + 3]] * w11;
    g = S2L[GRC[k + 1]] * w00 + S2L[GRC[k + 4]] * w10 + S2L[GRC[k + K + 1]] * w01 + S2L[GRC[k + K + 4]] * w11;
    b = S2L[GRC[k + 2]] * w00 + S2L[GRC[k + 5]] * w10 + S2L[GRC[k + K + 2]] * w01 + S2L[GRC[k + K + 5]] * w11;
    var l = (r + g + b) / 3;
    r = l + (r - l) * 1.25; g = l + (g - l) * 1.25; b = l + (b - l) * 1.1;
    tc.setRGB(r * 1.9, g * 1.9, b * 1.7);
    if (h < 2.2 && l > 0.06) tc.lerp(cSand, 0.4);
    /* fill in the river (a causeway, a wharf): the satellite saw water there, so it gets rock on its slopes and dry grass on top */
    if (h > 0.6 && h < 14) { var wet = sstep(0.04, 0.22, (b - r) / (l + 0.002)) * (1 - sstep(9, 14, h)); if (wet > 0) tc.lerp(slope > 0.28 ? cRockL : cLitter, wet * 0.92); }
    var u = urbanAt(x, z);
    var cov = coverAt(x, z);
    /* under the gums the ground is bark, leaf litter and dry tussock, not the dark canopy the satellite sees */
    var tcv = treeCover(x, z); if (tcv > 0.15 && h < 900) tc.lerp(cLitter, sstep(0.15, 0.8, tcv) * 0.7);
    tc.lerp(cLawn, Math.max(u > 30 ? clamp((u - 30) / 100, 0, 0.6) : 0, clamp(cov * 8, 0, 0.82)));      /* the satellite sees roofs and concrete in town: the ground between is lawn */
    if (cov > 0.27) tc.lerp(cPave, sstep(0.27, 0.38, cov));      /* the middle of town is paved between the buildings */
    /* kunanyi / Mt Wellington: dark brown and grey dolerite above the forest */
    var n = hash(Math.round(x / 30), Math.round(z / 30), 11), n2 = hash(Math.round(x / 9), Math.round(z / 9), 5);
    var rock = sstep(560, 820, h + (n - 0.5) * 160);
    if (rock > 0) {
      var rc = n2 < 0.5 ? cRockB : cRockG;
      tc.lerp(rc, rock * 0.85);
      tc.lerp(cRockL, sstep(930, 1180, h + (n2 - 0.5) * 120) * 0.7 * rock);
    }
    if (slope > 0.9) tc.lerp(cRockG, sstep(0.9, 1.6, slope) * 0.7);
    var k2 = 0.93 + n2 * 0.14;
    tc.r *= k2; tc.g *= k2; tc.b *= k2;
  }

  /* ==========================================================
     TILES
     ========================================================== */
  var SIZE = [4096, 1024, 256];
  var stampP = null, stampV = null, stampId = 0;
  /* a tile is built in steps (each yield is a place to stop), so the work can be spread over several frames */
  function* buildChunk(L, ix, iz, hi) {
    var size = SIZE[L], n = L === 2 ? (hi ? 64 : 32) : 16, cell = size / n, x0 = -HALF + ix * size, z0 = -HALF + iz * size;
    var group = new THREE.Group(), m = n + 3, hs = new Float32Array(m * m), i, j;
    var cx0 = clamp(((x0 - 64 + HALF) / GC) | 0, 0, GN - 1), cx1 = clamp(((x0 + size + 64 + HALF) / GC) | 0, 0, GN - 1);
    var cz0 = clamp(((z0 - 64 + HALF) / GC) | 0, 0, GN - 1), cz1 = clamp(((z0 + size + 64 + HALF) / GC) | 0, 0, GN - 1);
    var hasRoad = false;
    if (L === 2) for (j = cz0; j <= cz1 && !hasRoad; j++) for (i = cx0; i <= cx1; i++) if (CS[j * GN + i + 1] > CS[j * GN + i]) { hasRoad = true; break; }
    for (j = 0; j < m; j++) { if (L === 2 && j % 18 === 17) yield; for (i = 0; i < m; i++) {
      var x = x0 + (i - 1) * cell, z = z0 + (j - 1) * cell;
      hs[j * m + i] = L === 2 ? padAdjust(x, z, terrainH(x, z)) : demH(x, z);
    } }
    var tk0 = iz * 240 + ix, cut = L === 2 && surfTile(tk0);
    yield;
    if (cut) yield* buildGround(group, tk0, x0, z0, hi, hs, m, cell);
    else plainLand();
    yield;
    function plainLand() {
    var nv = (n + 1) * (n + 1), ns = 4 * (n + 1), pos = new Float32Array((nv + ns) * 3), nor = new Float32Array((nv + ns) * 3), col = new Float32Array((nv + ns) * 3);
    var idx = [], k = 0, skirt = cell * 0.8 + 2;
    for (j = 0; j <= n; j++) for (i = 0; i <= n; i++, k++) {
      var c = (j + 1) * m + i + 1, h = hs[c];
      var nx = hs[c - 1] - hs[c + 1], nz = hs[c - m] - hs[c + m], ny = 2 * cell, l = Math.sqrt(nx * nx + ny * ny + nz * nz);
      pos[k * 3] = x0 + i * cell; pos[k * 3 + 1] = h; pos[k * 3 + 2] = z0 + j * cell;
      nor[k * 3] = nx / l; nor[k * 3 + 1] = ny / l; nor[k * 3 + 2] = nz / l;
      landColour(pos[k * 3], pos[k * 3 + 2], h, Math.sqrt(nx * nx + nz * nz) / ny);
      col[k * 3] = tc.r; col[k * 3 + 1] = tc.g; col[k * 3 + 2] = tc.b;
    }
    for (j = 0; j < n; j++) for (i = 0; i < n; i++) { var a = j * (n + 1) + i, b = a + 1, c2 = a + n + 1, d = c2 + 1; idx.push(a, c2, b, b, c2, d); }
    function skirtRun(get, flip) {
      var s0 = k;
      for (var q = 0; q <= n; q++, k++) {
        var src = get(q);
        pos[k * 3] = pos[src * 3]; pos[k * 3 + 1] = pos[src * 3 + 1] - skirt; pos[k * 3 + 2] = pos[src * 3 + 2];
        nor[k * 3] = nor[src * 3]; nor[k * 3 + 1] = nor[src * 3 + 1]; nor[k * 3 + 2] = nor[src * 3 + 2];
        col[k * 3] = col[src * 3]; col[k * 3 + 1] = col[src * 3 + 1]; col[k * 3 + 2] = col[src * 3 + 2];
        if (q < n) { var a = get(q), b = get(q + 1), c = s0 + q, d = c + 1; if (flip) idx.push(a, b, c, b, d, c); else idx.push(a, c, b, b, c, d); }
      }
    }
    skirtRun(function (q) { return q; }, false);
    skirtRun(function (q) { return n * (n + 1) + q; }, true);
    skirtRun(function (q) { return q * (n + 1); }, true);
    skirtRun(function (q) { return q * (n + 1) + n; }, false);
    var geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    geo.setIndex(idx);
    var land = new THREE.Mesh(geo, landMat);
    land.receiveShadow = true; land.castShadow = true; bigCaster(land);
    group.add(land);
    }
    var info = { lamps: [], sigs: [], poles: [] };
    if (L >= 1 && (L === 1 || hasRoad)) buildRoads(group, L, hi, x0, z0, size, cx0, cx1, cz0, cz1, info);
    if (L === 2) {
      yield; var occ = yield* buildBuildings(group, ix, iz, 2); yield;
      yield* buildTrees(group, x0, z0, 256, hi ? 2 : 1, occ, ix, iz); yield;
      buildSignals(group, x0, z0, info);
    }
    if (L === 1) {
      for (j = 0; j < 4; j++) for (i = 0; i < 4; i++) { yield* buildBuildings(group, ix * 4 + i, iz * 4 + j, 1); yield; }
      yield* buildTrees(group, x0, z0, 1024, 0, null, 0, 0);
    }
    if (info.lamps.length) buildLamps(group, info.lamps);
    if (info.poles.length) buildPoles(group, info.poles);
    yield;
    if (L === 2) { buildStops(group, ix, iz); buildFuel(group, ix, iz, info); buildOdd(group, ix, iz, info); }
    Object.assign(group.userData, info);
    return group;
  }

  /* ---------- roads, kerbs, footpaths and street lamps ---------- */
  function onCarriageway(x, z, skipE, pad) {
    var cx = ((x + HALF) / GC) | 0, cz = ((z + HALF) / GC) | 0;
    if (cx < 0 || cz < 0 || cx >= GN || cz >= GN) return false;
    var c = cz * GN + cx;
    for (var k = CS[c], ke = CS[c + 1]; k < ke; k++) {
      var i = CI[k], e = PE[i];
      if (e === skipE) continue;
      var ax = PX[i], az = PZ[i], dx = PX[i + 1] - ax, dz = PZ[i + 1] - az;
      var t = clamp(((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1), 0, 1);
      var ex = ax + dx * t - x, ez = az + dz * t - z, r = EW[e] * 0.5 + pad;
      if (ex * ex + ez * ez < r * r) return true;
    }
    return false;
  }
  /* far tiles (1 km) show the main roads only, as plain ribbons; near ones add what stands beside the roads */
  function buildRoads(group, L, hi, x0, z0, size, cx0, cx1, cz0, cz1, info) {
    var pos = [], col = [], nor = [], idx = [], x1 = x0 + size, z1 = z0 + size, id = ++stampId, bp = [], bc = [], bn = [], bi = [];
    for (var cz = cz0; cz <= cz1; cz++) for (var cx = cx0; cx <= cx1; cx++) for (var c = cz * GN + cx, k = CS[c], ke = CS[c + 1]; k < ke; k++) {
      var i = CI[k], e = PE[i];
      if (stampP[i] === id || (L === 1 && ECL[e] > 3)) continue;
      stampP[i] = id;
      var mx = (PX[i] + PX[i + 1]) / 2, mz = (PZ[i] + PZ[i + 1]) / 2, hw = EW[e] / 2;
      if (mx < x0 || mx >= x1 || mz < z0 || mz >= z1) continue;
      if (L === 1) {
        var b = pos.length / 3;
        for (var s = 0; s < 2; s++) for (var sg = 1; sg >= -1; sg -= 2) { pos.push(PX[i + s] + PNX[i + s] * hw * 1.4 * sg, PH[i + s] + 1.6, PZ[i + s] + PNZ[i + s] * hw * 1.4 * sg); nor.push(0, 1, 0); col.push(cAsph.r, cAsph.g, cAsph.b); }
        idx.push(b, b + 1, b + 2, b + 1, b + 3, b + 2); continue;
      }
      if (PB[i]) { bridgePier(i, hw, bp, bc, bn, bi); continue; }
      /* street lamps every 38 m, on alternate sides of main roads, where there is a footpath (or a verge) to stand on */
      var len = PL[ES[e + 1] - 1], far = PL[i] > ETR[e * 2] + 4 && PL[i + 1] < len - ETR[e * 2 + 1] - 4, sw = ESW[e];
      if (!far || (EF[e] & 4)) continue;
      if (sw || (ECL[e] <= 3 && urbanAt(mx, mz) > 25)) {
        var s0 = Math.ceil(PL[i] / 38) * 38;
        if (s0 < PL[i + 1]) {
          var sd = ((s0 / 38) | 0) % 2 && !(EF[e] & 1) && ECL[e] <= 3 ? -1 : 1; if (sw && !(sw & (sd > 0 ? 1 : 2))) sd = -sd;
          var lp0 = pointOn(e, s0, (hw + (sw ? SWW - 0.45 : 1.3)) * sd);
          if (codeAt(lp0[0], lp0[1]) === (sw ? PATH : LAND) && !onCarriageway(lp0[0], lp0[1], e, 0.6)) info.lamps.push([lp0[0], groundTop(lp0[0], lp0[1]), lp0[1], -lp0[2] * sd, -lp0[3] * sd]);
        }
      }
      /* timber power poles every 44 m on the right of suburban streets */
      if ((sw & 2) && ECL[e] >= 4 && !(EF[e] & 1)) {
        var ps0 = Math.ceil((PL[i] - 21) / 44) * 44 + 21;
        if (ps0 < PL[i + 1] && ps0 >= PL[i]) {
          var pp = pointOn(e, ps0, -(hw + SWW - 0.35));
          if (codeAt(pp[0], pp[1]) === PATH && !onCarriageway(pp[0], pp[1], e, 0.6)) info.poles.push([pp[0], groundTop(pp[0], pp[1]), pp[1], e, ps0, pp[2], pp[3]]);
        }
      }
    }
    if (idx.length) {
      var g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setIndex(idx);
      group.add(new THREE.Mesh(g, roadMat));
    }
    if (bi.length) {
      var g2 = new THREE.BufferGeometry();
      g2.setAttribute('position', new THREE.Float32BufferAttribute(bp, 3)); g2.setAttribute('color', new THREE.Float32BufferAttribute(bc, 3)); g2.setAttribute('normal', new THREE.Float32BufferAttribute(bn, 3)); g2.setIndex(bi);
      group.add(new THREE.Mesh(g2, builtMat));
    }
  }
  function box(bp, bc, bn, bi, cx, cz, ux, uz, ha, hb, y0, y1, wall, roof) {
    var vx = -uz, vz = ux, cs = [[-1, -1], [1, -1], [1, 1], [-1, 1]], q, b;
    var P = cs.map(function (c) { return [cx + ux * ha * c[0] + vx * hb * c[1], cz + uz * ha * c[0] + vz * hb * c[1]]; });
    for (q = 0; q < 4; q++) {
      var A = P[q], B = P[(q + 1) % 4], nx = B[1] - A[1], nz = -(B[0] - A[0]), l = Math.hypot(nx, nz) || 1;
      b = bp.length / 3;
      bp.push(A[0], y0, A[1], B[0], y0, B[1], B[0], y1, B[1], A[0], y1, A[1]);
      for (var r = 0; r < 4; r++) { bn.push(nx / l, 0, nz / l); bc.push(wall.r, wall.g, wall.b); }
      bi.push(b, b + 2, b + 1, b, b + 3, b + 2);   /* wound to face outward, the way the normal points */
    }
    b = bp.length / 3;
    for (q = 0; q < 4; q++) { bp.push(P[q][0], y1, P[q][1]); bn.push(0, 1, 0); bc.push(roof.r, roof.g, roof.b); }
    bi.push(b, b + 2, b + 1, b, b + 3, b + 2);
  }
  var cConc = C('#a3a29b'), cConcD = C('#7c7d77');
  /* a bridge's piers, every 30 m, kept off any road below */
  function bridgePier(i, hw, bp, bc, bn, bi) {
    var dx = PX[i + 1] - PX[i], dz = PZ[i + 1] - PZ[i], len = Math.hypot(dx, dz), e = PE[i];
    if (len < 0.1 || Math.floor(PL[i] / 30) === Math.floor(PL[i + 1] / 30)) return;
    dx /= len; dz /= len;
    var mx = PX[i + 1], mz = PZ[i + 1], my = PH[i + 1], g = Math.min(terrainH(mx, mz), my) - 3;
    if (my - g < 6) return;
    for (var q = -1; q <= 1; q += 0.5) if (codeAt(mx - dz * hw * q, mz + dx * hw * q) !== LAND || codeAt(mx - dz * hw * q + dx * 2, mz + dx * hw * q + dz * 2) !== LAND) return;
    box(bp, bc, bn, bi, mx, mz, dx, dz, 0.55, hw * 0.75, g, my - 1.9, cConcD, cConcD);
    box(bp, bc, bn, bi, mx, mz, dx, dz, 0.8, hw * 0.98, my - 2.0, my - 1.15, cConc, cConc);
  }

  /* ---------- street lamp posts (instanced) and their night glow ---------- */
  var lampGeo = [1, 0].map(function (fine) {      /* close by, and from further off */
    var parts = [];
    /* galvanised steel: a flanged foot with a door, a tapered pole that bends over into its arm, and a long head with a glass bowl */
    var foot = new THREE.CylinderGeometry(0.135, 0.15, 0.9, fine ? 12 : 4, 1, !fine); foot.translate(0, 0.45, 0); parts.push(foot);
    var pole = new THREE.CylinderGeometry(0.062, 0.105, 6.3, fine ? 12 : 4, 1, !fine); pole.translate(0, 3.95, 0); parts.push(pole);
    var arm = new THREE.TubeGeometry(new THREE.CubicBezierCurve3(new THREE.Vector3(0, 7.05, 0), new THREE.Vector3(0.02, 7.5, 0), new THREE.Vector3(0.35, 7.55, 0), new THREE.Vector3(1.3, 7.47, 0)), fine ? 10 : 3, 0.045, fine ? 8 : 3); parts.push(arm);
    var head = new THREE.SphereGeometry(1, fine ? 14 : 6, fine ? 8 : 3, 0, 6.2832, 0, 1.75); head.scale(0.42, 0.13, 0.17); head.translate(1.55, 7.42, 0); parts.push(head);
    var bowl = new THREE.SphereGeometry(1, fine ? 12 : 6, fine ? 5 : 2, 0, 6.2832, 1.6, 1.5); bowl.scale(0.27, 0.10, 0.125); bowl.translate(1.62, 7.405, 0); parts.push(bowl);
    return mergeGeos(parts);
  });
  var lampMat = litMaterial(std({ color: C('#7a7d7f'), roughness: 0.45, metalness: 0.7 }), { key: 'lamp', vhead: 'varying vec3 vLp;\n', vmain: 'vLp = position;', fhead: 'varying vec3 vLp; float bowlK = 0.0;\n',
    color: '{ bowlK = step(vLp.y, 7.395) * step(1.3, vLp.x); float st = dnoise(vec2(atan(vLp.z, vLp.x) * 3.0 + vWP.x, vLp.y * 0.7)) * 0.7 + dnoise(vec2(vLp.y * 9.0, atan(vLp.z, vLp.x) * 5.0)) * 0.3; diffuseColor.rgb *= 0.72 + 0.5 * st; diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.30, 0.14, 0.05), smoothstep(0.62, 0.8, st) * smoothstep(1.6, 0.1, vLp.y) * 0.7); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.75, 0.74, 0.68), bowlK); }',
    rough: 'roughnessFactor = mix(roughnessFactor, 0.12, bowlK); metalnessFactor *= 1.0 - bowlK;', pre: 'gl_FragColor.rgb += vec3(1.0, 0.62, 0.27) * 9.0 * bowlK * uNight;' });
  /* power poles: a timber pole, cross-arm and insulators, with three sagging wires to the next pole */
  var poleGeo = [1, 0].map(function (fine) {
    var cTimber = C('#5c4a3a'), cIns = C('#b9bcb4'), cArm = C('#4a3c30');
    var parts = [paint(new THREE.CylinderGeometry(0.105, 0.155, 10, fine ? 12 : 5, 1, !fine).translate(0, 5, 0), cTimber),
                 paint(new THREE.BoxGeometry(0.1, 0.12, 2.4).translate(0, 9.4, 0), cArm)];
    if (!fine) { [-1.05, 0, 1.05].forEach(function (z) { parts.push(paint(new THREE.CylinderGeometry(0.05, 0.06, 0.2, 4, 1, true).translate(0, 9.57, z), cIns)); }); parts.push(paint(new THREE.CylinderGeometry(0.2, 0.2, 0.72, 6).translate(0.33, 7.4, 0), C('#6f7270'))); return mergeGeos(parts); }
    [-1.05, 0, 1.05].forEach(function (z) { parts.push(paint(new THREE.LatheGeometry([[0, 0.2], [0.03, 0.19], [0.034, 0.15], [0.058, 0.13], [0.06, 0.1], [0.036, 0.085], [0.066, 0.06], [0.068, 0.03], [0.02, 0.02], [0.018, -0.06]].reverse().map(function (q) { return new THREE.Vector2(q[0], q[1]); }), 10).translate(0, 9.47, z), cIns)); });
    parts.push(paint(new THREE.CylinderGeometry(0.2, 0.2, 0.72, 16).translate(0.33, 7.4, 0), C('#6f7270')), paint(new THREE.CylinderGeometry(0.215, 0.215, 0.05, 16).translate(0.33, 7.78, 0), C('#6f7270')), paint(new THREE.BoxGeometry(0.05, 0.9, 0.06).translate(0.14, 9.0, 0.5).rotateX(0), cArm), paint(new THREE.CylinderGeometry(0.022, 0.022, 2.2, 6).translate(0.15, 1.1, 0.05), C('#6f7270')));
    return mergeGeos(parts);
  });
  var poleMat = litMaterial(std({ vertexColors: true, roughness: 0.85, metalness: 0 }), { key: 'pole', vhead: 'varying vec3 vLp;\n', vmain: 'vLp = position;', fhead: 'varying vec3 vLp;\n',
    color: '{ float an = atan(vLp.z, vLp.x), wood = step(length(vLp.xz), 0.17), g = dnoise(vec2(an * 7.0 + vWP.x * 3.0, vLp.y * 0.9)) * 0.55 + dnoise(vec2(an * 22.0, vLp.y * 2.3)) * 0.45, crackW = smoothstep(0.30, 0.18, g); diffuseColor.rgb *= mix(1.0, (0.62 + 0.75 * g) * (1.0 - 0.6 * crackW), wood); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.19, 0.18, 0.165) * (0.6 + 0.8 * g), 0.45 * wood); diffuseColor.rgb *= 1.0 - 0.3 * uWet; }' });
  var wireMat = new THREE.LineBasicMaterial({ color: C('#1c1c1b') });
  function buildPoles(group, poles) {
    var MT = new Float32Array(poles.length * 16);
    poles.forEach(function (p, i) {
      qtmp.setFromAxisAngle(yAxis, Math.atan2(-p[6], p[5]) + Math.PI / 2);
      mtmp.compose(vtmp.set(p[0], p[1] - 0.3, p[2]), qtmp, stmp); mtmp.toArray(MT, i * 16);
    });
    SCATTER.add(group, POLEK, MT);
    /* wires between neighbouring poles on the same street */
    var by = {}, wp = [];
    poles.forEach(function (p) { (by[p[3]] = by[p[3]] || []).push(p); });
    Object.keys(by).forEach(function (k) {
      var list = by[k].sort(function (a, b) { return a[4] - b[4]; });
      for (var i = 0; i + 1 < list.length; i++) {
        var a = list[i], b = list[i + 1];
        if (b[4] - a[4] > 50) continue;
        [-1.05, 0, 1.05].forEach(function (off) {
          var ax = a[0] + a[5] * off, az = a[2] + a[6] * off, bx = b[0] + b[5] * off, bz = b[2] + b[6] * off, ay = a[1] + 9.3, by2 = b[1] + 9.3;
          for (var s = 0; s < 8; s++) {
            var t0 = s / 8, t1 = (s + 1) / 8;
            wp.push(ax + (bx - ax) * t0, ay + (by2 - ay) * t0 - 0.55 * 4 * t0 * (1 - t0), az + (bz - az) * t0,
                    ax + (bx - ax) * t1, ay + (by2 - ay) * t1 - 0.55 * 4 * t1 * (1 - t1), az + (bz - az) * t1);
          }
        });
      }
    });
    if (wp.length) { var g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(wp, 3)); group.add(new THREE.LineSegments(g, wireMat)); }
  }
  var glowMat = new THREE.ShaderMaterial({
    uniforms: { uNight: LIT.uNight, uScale: { value: 400 } },
    vertexShader: 'attribute vec3 color; attribute float size; varying vec3 vC; uniform float uScale; uniform float uNight;\n' +
      'void main(){ vC = color * uNight; vec4 mv = modelViewMatrix * vec4(position, 1.0); gl_Position = projectionMatrix * mv; gl_PointSize = clamp(size * uScale / -mv.z, 1.5, 90.0) * step(0.01, uNight); }',
    /* v12: a round glow that fades all the way to nothing before the edge of its sprite (v11's halo was cut off square) */
    fragmentShader: 'varying vec3 vC; void main(){ vec2 d = gl_PointCoord - 0.5; float r2 = dot(d, d) * 4.0; if (r2 > 1.0) discard; float a = (exp(-r2 * 16.0) + 0.3 * exp(-r2 * 4.5)) * (1.0 - smoothstep(0.45, 1.0, r2)); gl_FragColor = vec4(vC * a, 1.0); }',
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending
  });
  function mergeGeos(list) {
    var pos = [], nor = [], col = [], hasCol = list.some(function (g) { return g.getAttribute('color'); });
    list.forEach(function (g0) {
      var g = g0.index ? g0.toNonIndexed() : g0;
      if (!g.getAttribute('normal')) g.computeVertexNormals();
      var p = g.getAttribute('position').array, n = g.getAttribute('normal').array, c = g.getAttribute('color');
      for (var i = 0; i < p.length; i++) { pos.push(p[i]); nor.push(n[i]); }
      if (hasCol) for (i = 0; i < p.length; i++) col.push(c ? c.array[i] : 1);
    });
    var out = new THREE.BufferGeometry();
    out.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    out.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
    if (hasCol) out.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    return out;
  }
  /* a view of a shared geometry with its own bounds, so a tile's instances are culled as a whole */
  function shareGeo(g, cx, cy, cz, r) {
    var n = new THREE.BufferGeometry();
    for (var k in g.attributes) n.setAttribute(k, g.attributes[k]);
    n.boundingSphere = new THREE.Sphere(new THREE.Vector3(cx, cy, cz), r);
    n.userData.shared = true;
    return n;
  }
  function paint(g, color) {
    var n = g.getAttribute('position').count, c = new Float32Array(n * 3);
    for (var i = 0; i < n; i++) { c[i * 3] = color.r; c[i * 3 + 1] = color.g; c[i * 3 + 2] = color.b; }
    g.setAttribute('color', new THREE.BufferAttribute(c, 3));
    return g;
  }
  var mtmp = new THREE.Matrix4(), qtmp = new THREE.Quaternion(), vtmp = new THREE.Vector3(), stmp = new THREE.Vector3(1, 1, 1), yAxis = new THREE.Vector3(0, 1, 0);
  /* ==========================================================
     SHOP SIGNS (v15): painted boards over the awnings and a neon shape here and there. The words are drawn once into one
     texture when the fonts have loaded; each board shows one cell of it.
     ========================================================== */
  var SIGN_WORDS = ['BREAD', 'MORE BREAD', 'MILK BAR', 'KEYS CUT', 'Clocks (stopped)', 'WIGS', 'Tapes & Reels', 'HI-FI', 'CARPET', 'Lamps', 'SOUP', 'Quiet Goods', 'BUTTONS', 'CURTAINS', 'OPEN UNTIL', 'Televisions',
    'SMALLGOODS', 'LARGE GOODS', 'Tobacco', 'HOT CHIPS', 'SECOND HAND', 'THIRD HAND', 'Holidays', 'MIRRORS', 'CHEMIST', 'BOOTS', 'FISH', 'NOT FISH', 'Pies', 'LOST KEYS', 'FOUND KEYS', 'Photographs',
    'DRY CLEANING', 'WET CLEANING', 'TOYS', 'BAIT', 'Pianos', 'FONDUE', 'MACRAME', 'WATERBEDS', 'HATS', 'Hats for tall people', 'THURSDAYS', 'THE SAME SHOP', 'Stationery', 'COFFEE LOUNGE', 'RECORDS', 'SHOE REPAIRS',
    'SOUL REPAIRS', 'Optician', 'PLEASE COME IN', 'SORRY', 'EVERYTHING', 'Almost everything', 'CLOUDS', 'SPARE PARTS', 'BATTERIES', 'Tea Rooms', 'NEXT DOOR', 'ORANGE', 'KEEP DRIVING', 'Wound while you wait', 'HUMMING', 'MUM\u2019S'];
  var shopSignTex = (function () {
    var PAIR = [['#c4491a', '#f6e7c4'], ['#e2a52e', '#3a1d10'], ['#f0e3c2', '#a5371a'], ['#23453f', '#f0c75a'], ['#5a2a1c', '#f3b04a'], ['#2f5f73', '#f6e7c4'], ['#7a1f24', '#f4d9a6'], ['#f0e3c2', '#23453f'], ['#1f1a17', '#ff8a2a'], ['#d98a9a', '#4a1722']];
    var t = picture(2048, 1536, function (g) {
      SIGN_WORDS.forEach(function (w, i) {
        var x = (i % 4) * 512, y = ((i / 4) | 0) * 96, P = PAIR[(i * 7 + (i >> 3)) % PAIR.length], st = (i * 5) % 7;
        g.save(); g.beginPath(); g.rect(x, y, 512, 96); g.clip(); g.fillStyle = P[0]; g.fillRect(x, y, 512, 96);
        if (st === 1 || st === 4) { g.globalAlpha = 0.5; g.fillStyle = P[1]; for (var k = 0; k < 3; k++) g.fillRect(x, y + 68 + k * 9, 512, 5); g.globalAlpha = 1; }
        if (st === 2) { g.strokeStyle = P[1]; g.lineWidth = 4; g.strokeRect(x + 9, y + 9, 494, 78); }
        if (st === 5) { g.fillStyle = P[1]; [30, 482].forEach(function (cx) { g.beginPath(); g.arc(x + cx, y + 48, 13, 0, 7); g.fill(); }); }
        g.fillStyle = P[1]; g.textAlign = 'center'; g.textBaseline = 'middle';
        var upc = w === w.toUpperCase(), fam = upc ? '600 PXpx "Space Grotesk", sans-serif' : i % 2 ? 'italic 400 PXpx "EB Garamond", serif' : '500 PXpx "EB Garamond", serif', sz = upc ? 58 : 68;
        do { g.font = fam.replace('PX', sz); sz -= 2; } while (g.measureText(w).width > 420 && sz > 20);
        g.fillText(w, x + 256, y + (st === 1 || st === 4 ? 40 : 50)); g.restore();
      });
    }, 8);
    if (document.fonts && document.fonts.load) Promise.all(['600 40px "Space Grotesk"', '500 40px "EB Garamond"', 'italic 400 40px "EB Garamond"'].map(function (f) { return document.fonts.load(f); })).then(t.redraw, function () {});
    return t;
  })();
  var shopSignMat = litMaterial(std({ map: shopSignTex, roughness: 0.55, metalness: 0 }), { key: 'sign', fhead: 'uniform float uTime;\n',
    color: 'diffuseColor.rgb *= 0.86 + 0.2 * dfbm(vWP.xy * 1.7 + vWP.z);',
    pre: '{ float sid = dh1(floor(vWP.xz / 7.0)), buzz = sid > 0.8 ? step(0.25, dh1(vec2(floor(uTime * 11.0), floor(sid * 90.0)))) : 1.0; gl_FragColor.rgb += diffuseColor.rgb * uNight * step(0.3, sid) * buzz * 1.05; }' });
  /* neon: an eye, a moon, a hand, a key, a fish, a spiral, a cup, a clock with no hands */
  var shopNeonTex = picture(1024, 512, function (g) {
    var COL = ['#ff5a2a', '#ffd36a', '#ff4f7a', '#5affc0', '#57b8ff', '#ff8a2a', '#ff5a5a', '#c08bff'];
    function P(i, f) {
      var x = (i % 4) * 256 + 128, y = ((i / 4) | 0) * 256 + 128;
      [[16, 0.10], [9, 0.3], [4.5, 1]].forEach(function (q) { g.save(); g.translate(x, y); g.lineCap = 'round'; g.lineJoin = 'round'; g.lineWidth = q[0]; g.globalAlpha = q[1]; g.strokeStyle = COL[i]; f(); g.restore(); });
    }
    function path(a) { g.beginPath(); a.forEach(function (p, k) { if (k) g.lineTo(p[0], p[1]); else g.moveTo(p[0], p[1]); }); g.stroke(); }
    P(0, function () { g.beginPath(); g.moveTo(-90, 0); g.quadraticCurveTo(0, -85, 90, 0); g.quadraticCurveTo(0, 85, -90, 0); g.stroke(); g.beginPath(); g.arc(0, 0, 26, 0, 7); g.stroke(); });
    P(1, function () { g.beginPath(); g.arc(0, 0, 80, 0.9, 5.4); g.stroke(); g.beginPath(); g.arc(42, 0, 62, 1.45, 4.83); g.stroke(); });
    P(2, function () { path([[-45, 92], [-45, 10], [-75, -20], [-60, -38], [-36, -18], [-36, -78], [-16, -78], [-14, -20], [-10, -92], [10, -92], [12, -20], [18, -80], [38, -78], [38, -14], [46, -52], [64, -48], [56, 30], [44, 92]]); });
    P(3, function () { g.beginPath(); g.arc(-50, 0, 34, 0, 7); g.stroke(); path([[-16, 0], [92, 0], [92, 28]]); path([[66, 0], [66, 24]]); });
    P(4, function () { g.beginPath(); g.moveTo(-88, 0); g.quadraticCurveTo(-10, -72, 50, 0); g.quadraticCurveTo(-10, 72, -88, 0); g.stroke(); path([[50, 0], [92, -40], [92, 40], [50, 0]]); g.beginPath(); g.arc(-52, -8, 6, 0, 7); g.stroke(); });
    P(5, function () { g.beginPath(); for (var a = 0; a < 21; a += 0.2) g.lineTo(Math.cos(a) * a * 4.3, Math.sin(a) * a * 4.3); g.stroke(); });
    P(6, function () { path([[-60, -20], [-48, 62], [34, 62], [46, -20], [-60, -20]]); g.beginPath(); g.arc(56, 14, 24, -1.4, 1.6); g.stroke(); [-34, -6, 22].forEach(function (x) { g.beginPath(); g.moveTo(x, -40); g.bezierCurveTo(x + 16, -56, x - 16, -72, x, -92); g.stroke(); }); });
    P(7, function () { g.beginPath(); g.arc(0, 0, 82, 0, 7); g.stroke(); for (var k = 0; k < 12; k++) { var a = k * Math.PI / 6; path([[Math.cos(a) * 64, Math.sin(a) * 64], [Math.cos(a) * 74, Math.sin(a) * 74]]); } });
  });
  var shopNeonMat = new THREE.ShaderMaterial({ uniforms: { t: { value: shopNeonTex }, uTime: LIT.uTime, uNight: LIT.uNight }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
    vertexShader: 'varying vec2 vUv; varying vec3 vP; void main(){ vUv = uv; vP = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: 'uniform sampler2D t; uniform float uTime; uniform float uNight; varying vec2 vUv; varying vec3 vP; void main(){ float id = fract(sin(dot(floor(vP.xz / 5.0), vec2(12.98, 78.2))) * 437.5), on = id > 0.75 ? step(0.3, fract(sin(floor(uTime * 8.0) + id * 50.0) * 4375.5)) : 1.0; vec4 c = texture2D(t, vUv); gl_FragColor = vec4(pow(c.rgb, vec3(1.6)) * c.a * (0.12 + 2.6 * uNight) * on, 1.0); }' });
  function buildShopSigns(group, S) {
    [[S.board, shopSignMat], [S.neon, shopNeonMat]].forEach(function (q) {
      if (!q[0].length) return;
      var pos = [], uv = [], nor = [];
      q[0].forEach(function (d) {      /* centre x, y, z, along x, along z, half width, half height, u0, v0, u1, v1 */
        var A = [d[0] - d[3] * d[5], d[2] - d[4] * d[5]], B = [d[0] + d[3] * d[5], d[2] + d[4] * d[5]], y0 = d[1] - d[6], y1 = d[1] + d[6];
        pos.push(A[0], y0, A[1], B[0], y0, B[1], B[0], y1, B[1], A[0], y0, A[1], B[0], y1, B[1], A[0], y1, A[1]);
        uv.push(d[7], d[8], d[9], d[8], d[9], d[10], d[7], d[8], d[9], d[10], d[7], d[10]); for (var k = 0; k < 6; k++) nor.push(-d[4], 0, d[3]);
      });
      var g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
      var m = new THREE.Mesh(g, q[1]); if (q[1] === shopNeonMat) m.renderOrder = 7; else m.receiveShadow = true; group.add(m);
    });
  }
  function buildLamps(group, lamps) {
    var MT = new Float32Array(lamps.length * 16), gp = [], gc = [], gs = [];
    lamps.forEach(function (l, i) {
      qtmp.setFromAxisAngle(yAxis, Math.atan2(-l[4], l[3]));
      mtmp.compose(vtmp.set(l[0], l[1], l[2]), qtmp, stmp); mtmp.toArray(MT, i * 16);
      var hx = l[0] + l[3] * 1.55, hz = l[2] + l[4] * 1.55;
      l.push(hx, l[1] + 7.3, hz);
      gp.push(hx, l[1] + 7.3, hz); gc.push(1.0, 0.72, 0.38); gs.push(2.6);
    });
    SCATTER.add(group, LAMPK, MT);
    var g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(gp, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(gc, 3));
    g.setAttribute('size', new THREE.Float32BufferAttribute(gs, 1));
    var pts = new THREE.Points(g, glowMat); pts.frustumCulled = false; pts.renderOrder = 8; group.add(pts);
  }
