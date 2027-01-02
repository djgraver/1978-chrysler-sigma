
  /* ==========================================================
     SCANNED SURFACES (v18)
     Seventeen photographed surfaces (tex/, made by tools/textures.py) stacked in two texture arrays: colour, divided by its own
     average so that the game's own colours stay as they are, and slope with roughness. Every material can read any of them.
     ========================================================== */
  var SURF = { asphalt: 0, concrete: 1, formwork: 2, paint: 3, brick: 4, boards: 5, lawn: 6, drygrass: 7, litter: 8, dolerite: 9, gravel: 10, sand: 11, snow: 12, grunge: 13, bark: 14, paving: 15, sandstone: 16 };
  var SURFN = 17, SURFS = 1024, SURFB = [], LEAFB = null;
  function surfArray(srgb) {
    var t = new THREE.DataArrayTexture(null, SURFS, SURFS, SURFN); t.format = THREE.RGBAFormat; t.type = THREE.UnsignedByteType; t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    t.wrapS = t.wrapT = THREE.RepeatWrapping; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.generateMipmaps = true; t.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy()); t.source.dataReady = false; t.needsUpdate = true; return t;
  }
  GU.tTexC = { value: surfArray(true) }; GU.tTexN = { value: surfArray(false) };
  /* leaves, needles and grass: 4 by 4 pictures */
  var leafTex = new THREE.Texture(); leafTex.colorSpace = THREE.SRGBColorSpace; leafTex.anisotropy = 4; leafTex.generateMipmaps = true; leafTex.minFilter = THREE.LinearMipmapLinearFilter;
  var BITMAP = { imageOrientation: 'flipY', premultiplyAlpha: 'none', colorSpaceConversion: 'none' };
  function loadSurfaces(step) {
    function get(f) { return fetch('tex/' + f).then(function (r) { if (!r.ok) throw new Error(f + ' ' + r.status); return r.blob(); }); }
    var L = [], i, done = 0;
    for (i = 0; i < SURFN; i++) { var k = ('0' + i).slice(-2); L.push(get('c' + k + '.webp'), get('n' + k + '.jpg')); } L.push(get('leaves.webp'));
    L.forEach(function (p) { p.then(function () { step(++done / L.length); }, function () { }); });
    return Promise.all(L).then(function (b) { LEAFB = b.pop(); SURFB = b; return sendSurfaces(); });
  }
  /* unpack each picture and hand it to the graphics card. Also run again after the card has been reset. */
  function sendSurfaces() {
    renderer.initTexture(GU.tTexC.value); renderer.initTexture(GU.tTexN.value);
    var at = new THREE.Vector3(), chain = Promise.resolve();
    SURFB.forEach(function (blob, i) {
      chain = chain.then(function () { return createImageBitmap(blob, BITMAP); }).then(function (im) {
        var dst = (i & 1 ? GU.tTexN : GU.tTexC).value, src = new THREE.Texture(im); src.flipY = false; src.generateMipmaps = false; src.colorSpace = dst.colorSpace;
        dst.generateMipmaps = i >= SURFB.length - 2; renderer.copyTextureToTexture(src, dst, null, at.set(0, 0, i >> 1)); dst.generateMipmaps = true; src.dispose(); im.close();
      });
    });
    return chain.then(function () { return createImageBitmap(LEAFB, BITMAP); }).then(function (im) { leafTex.image = im; leafTex.flipY = false; leafTex.needsUpdate = true; bakeTrees(); });
  }
  var TEX_GLSL = [
    'uniform sampler2DArray tTexC; uniform sampler2DArray tTexN;',
    /* a surface that has not been handed over yet (after a reset of the graphics card) is empty: plain colour until it comes */
    'vec3 scanC(float l, vec2 uv, vec2 dx, vec2 dy){ vec4 t = textureGrad(tTexC, vec3(uv, l), dx, dy); return mix(vec3(1.0), t.rgb * 4.0, t.a); }',
    /* slope along u and v, and roughness */
    'vec3 scanN(float l, vec2 uv, vec2 dx, vec2 dy){ vec4 t = textureGrad(tTexN, vec3(uv, l), dx, dy); return mix(vec3(0.0, 0.0, 0.8), vec3(t.xy * 2.0 - 1.0, t.z), t.a); }',
    /* lean a normal by a scanned slope; T and B are the directions in the world in which u and v grow */
    'vec3 lean(vec3 nV, vec3 T, vec3 B, vec2 s){ return normalize(nV + (viewMatrix * vec4(T * s.x + B * s.y, 0.0)).xyz); }',
    /* rings that raindrops make on standing water */
    'vec2 rings(vec2 p, float t){ vec2 g = vec2(0.0); for (int k = 0; k < 2; k++) { vec2 q = p * (k == 0 ? 2.3 : 3.7) + float(k) * 7.3, c = floor(q), f = fract(q) - 0.5; float h = dh1(c + float(k) * 31.0), ph = fract(t * (0.9 + 0.5 * h) + h * 7.0); vec2 o = f - (vec2(dh1(c + 3.1), dh1(c + 9.7)) - 0.5) * 0.5; float r = length(o) + 1e-3, w = (r - ph * 0.42) * 46.0; g += o / r * cos(w) * exp(-w * w * 0.06) * (1.0 - ph) * smoothstep(0.5, 0.35, r); } return g; }'
  ].join('\n');
