/* Fewer, bigger strokes. The car is some thirteen hundred separate shapes, and asking for each of them in turn is what makes a
   phone sweat. So everything that is sitting still where it belongs is welded into a few big shapes with one surface, and a
   piece is let out of the weld as soon as it moves, comes off or changes colour. The pieces themselves stay in the scene, out
   of sight on layer 1, where the mouse can still find them. */
const SKIN = std({ vertexColors: false }), WELD = { sets: [], nodes: [], bits: [] };
SKIN.customProgramCacheKey = () => 'skin';
SKIN.onBeforeCompile = sh => {
  sh.uniforms.tGrit = GRIT; sh.uniforms.uRoad = SG.ROAD; const X = THREE.ShaderChunk.envmap_common_pars_fragment.replace('uniform float envMapIntensity;', 'float envMapIntensity;');
  sh.vertexShader = 'attribute vec4 aC;\nattribute vec4 aM;\nvarying vec4 vC;\nvarying vec4 vM;\nvarying vec3 vG;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n vC=vec4(aC.rgb*aC.rgb,aC.a*255.0); vM=aM; vG=position;');
  /* vC.a says what the back of a panel looks like: 1 cabin trim, 2 bare black, 3 body colour; 4 is a bright part that mirrors the floor */
  sh.fragmentShader = 'uniform vec3 uRoad;\nvarying vec4 vC;\nvarying vec4 vM;\n' + GRIME + sh.fragmentShader.replace('#include <envmap_common_pars_fragment>', X)
    .replace('#include <color_fragment>', '#ifdef USE_ENVMAP\n envMapIntensity=vM.z*2.0;\n#endif\n diffuseColor.rgb=vC.rgb; if(!gl_FrontFacing&&vC.a>0.5&&vC.a<3.5) diffuseColor.rgb=vC.a<1.5?vec3(0.62,0.57,0.49):vC.a<2.5?vec3(0.05):vec3(0.60,0.105,0.008);\n' +
      ' vec4 gT=grit(vG); float gO=step(0.01,vM.w),gB=smoothstep(0.42,0.80,gT.r)*vM.w; diffuseColor.rgb=mix(diffuseColor.rgb,vec3(0.045,0.032,0.020),gB)*mix(1.0,0.86+0.28*gT.g,gO);')
    .replace('#include <roughnessmap_fragment>', ' float roughnessFactor=clamp(vM.y+gB*0.45+(gT.b-0.5)*0.12*gO,0.05,1.0);')
    .replace('#include <metalnessmap_fragment>', ' float metalnessFactor=vM.x*(1.0-0.75*gB);')
    .replace('#include <lights_fragment_maps>', '#include <lights_fragment_maps>\n#if defined(USE_ENVMAP) && defined(RE_IndirectSpecular)\n if(vC.a>3.5){ vec3 rw=inverseTransformDirection(reflect(-geometry.viewDir,geometry.normal),viewMatrix); radiance=mix(radiance,uRoad,smoothstep(0.03,-0.16,rw.y)); }\n#endif');
};
/* can this surface be welded, and as what? [colour, metal, rough, shine, grime, back] */
function recipe(m) {
  const a = m.material, back = m.userData.back || 0; if (a.isMeshBasicMaterial) return !a.map && !a.transparent && (a === MAT.glow || !a.vertexColors) ? 'glow' : null;
  if (!a.isMeshStandardMaterial || a.transparent || a.map || a.emissiveMap || a.alphaTest || a.polygonOffset || a.emissive.r + a.emissive.g + a.emissive.b > 0 || a.userData.patch) return null;
  if (a.vertexColors && !Object.values(MAT).includes(a)) return null;
  return { c: a.color, m: a.metalness, r: a.roughness, e: a.envMapIntensity, g: a.userData.grime || 0, b: back || (a.userData.mirror ? 4 : 0) };
}
function weld() {
  scene.updateMatrixWorld(); const roots = new Set([scene, CAR, ENG, SHED.arms]), sets = new Map(), nodes = new Map(); for (const k in HINGE) roots.add(HINGE[k].inner);
  const skip = new Set([HELD, TT.g]), lamps = new Set(ORDER.map(id => PARTS[id].lamp).filter(Boolean)), node = o => { if (!nodes.has(o)) nodes.set(o, { o, p: o.position.clone(), q: o.quaternion.clone(), s: o.scale.clone(), off: false }); return nodes.get(o); };
  const walk = (o, root, path) => {
    if (skip.has(o)) return; if (roots.has(o)) { root = o; path = []; } else path = path.concat([o]);
    if (o.isMesh && !lamps.has(o.material) && o.geometry.attributes.normal) {
      const a = o.material, own = o.userData.own, r = own && !(a.userData.mirror || [SG.tyreMat, SG.dark, SG.rubber, SG.blackSatin].includes(a)) ? null : recipe(o), key = r === 'glow' ? 'glow' : r ? (o.receiveShadow ? 'skinR' : 'skinN') : a === MAT.glass ? 'glass' : null;
      if (key) { const id = root.uuid + key; if (!sets.has(id)) sets.set(id, { root, key, bits: [], n: 0, ni: 0 }); const s = sets.get(id), g = o.geometry, bit = { o, r, set: s, nodes: path.map(node), mat: a, on: false, over: false, v0: s.n, n: g.attributes.position.count, i0: s.ni, ni: g.index ? g.index.count : g.attributes.position.count }; s.n += bit.n; s.ni += bit.ni; s.bits.push(bit); WELD.bits.push(bit); }
    }
    o.children.forEach(c => walk(c, root, path));
  };
  walk(scene, scene, []); const M = new THREE.Matrix4(), N = new THREE.Matrix3(), inv = new THREE.Matrix4(), v = V3(0, 0, 0);
  sets.forEach(s => {
    const P = new Float32Array(s.n * 3), basic = s.key === 'glow', glass = s.key === 'glass', skin = !basic && !glass, Q = skin ? new Uint8Array(s.n * 4) : new Float32Array(s.n * 3), O = skin ? new Uint8Array(s.n * 4) : null, W = basic ? null : new Int8Array(s.n * 4), I = new Uint32Array(s.ni); inv.copy(s.root.matrixWorld).invert();
    s.bits.forEach(b => {
      const g = b.o.geometry, p = g.attributes.position, n = g.attributes.normal, col = b.mat.vertexColors && g.attributes.color, x = g.index && g.index.array; M.multiplyMatrices(inv, b.o.matrixWorld); N.getNormalMatrix(M); const flip = M.determinant() < 0, c = b.mat.color;
      for (let i = 0; i < b.n; i++) {
        const k = b.v0 + i; v.fromBufferAttribute(p, i).applyMatrix4(M); P[k * 3] = v.x; P[k * 3 + 1] = v.y; P[k * 3 + 2] = v.z; if (W) { v.fromBufferAttribute(n, i).applyMatrix3(N).normalize(); W[k * 4] = Math.round(v.x * 127); W[k * 4 + 1] = Math.round(v.y * 127); W[k * 4 + 2] = Math.round(v.z * 127); }
        const R = col ? col.getX(i) : c.r, G = col ? col.getY(i) : c.g, B = col ? col.getZ(i) : c.b;
        if (skin) { Q[k * 4] = Math.round(255 * Math.sqrt(R)); Q[k * 4 + 1] = Math.round(255 * Math.sqrt(G)); Q[k * 4 + 2] = Math.round(255 * Math.sqrt(B)); Q[k * 4 + 3] = b.r.b; O[k * 4] = 255 * b.r.m; O[k * 4 + 1] = 255 * b.r.r; O[k * 4 + 2] = 127.5 * b.r.e; O[k * 4 + 3] = 255 * b.r.g; } else { Q[k * 3] = R; Q[k * 3 + 1] = G; Q[k * 3 + 2] = B; }
      }
      for (let i = 0; i < b.ni; i++) I[b.i0 + i] = b.v0 + (x ? x[i] : i); if (flip) for (let i = 0; i < b.ni; i += 3) { const q = I[b.i0 + i]; I[b.i0 + i] = I[b.i0 + i + 1]; I[b.i0 + i + 1] = q; }
    });
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(P, 3)); if (W) g.setAttribute('normal', new THREE.BufferAttribute(W, 4, true)); if (skin) { g.setAttribute('aC', new THREE.BufferAttribute(Q, 4, true)); g.setAttribute('aM', new THREE.BufferAttribute(O, 4, true)); } else g.setAttribute('color', new THREE.BufferAttribute(Q, 3));
    g.computeBoundingSphere(); s.all = I; s.idx = new THREE.BufferAttribute(new Uint32Array(s.ni), 1); s.idx.setUsage(THREE.DynamicDrawUsage); g.setIndex(s.idx); const m = s.mesh = new THREE.Mesh(g, skin ? SKIN : glass ? MAT.glass : MAT.glow); m.castShadow = skin; m.receiveShadow = s.key === 'skinR' || glass; m.renderOrder = glass ? 4 : s.root === scene ? 2 : 1; m.matrixAutoUpdate = false; m.raycast = () => { }; m.userData.weld = true; s.root.add(m); s.dirty = true;
  });
  WELD.sets = [...sets.values()]; WELD.nodes = [...nodes.values()]; RAY.layers.enable(1);
}
/* let pieces in and out of the weld; true if the picture has changed */
function keepWeld() {
  for (const n of WELD.nodes) { const o = n.o; n.off = !(o.position.equals(n.p) && o.quaternion.equals(n.q) && o.scale.equals(n.s)); }
  let any = false; const HOT = Object.values(HI);
  for (const b of WELD.bits) {
    const o = b.o; let seen = true, still = true; for (const n of b.nodes) { if (!n.o.visible) seen = false; if (n.off) still = false; }
    const hot_ = o.material !== b.mat && HOT.includes(o.material) && (o.userData.base || b.mat) === b.mat, on = seen && still && (o.material === b.mat || hot_), out = seen && (!on || hot_); if (b.on !== on) { b.on = on; b.set.dirty = true; } if (b.out !== out) { b.out = out; o.layers.set(out ? 0 : 1); any = true; }
  }
  for (const s of WELD.sets) if (s.dirty) { s.dirty = false; any = true; const A = s.idx.array; let k = 0; for (const b of s.bits) if (b.on) { A.set(s.all.subarray(b.i0, b.i0 + b.ni), k); k += b.ni; } s.mesh.geometry.setDrawRange(0, k); s.mesh.visible = k > 0; s.idx.updateRange.count = k; s.idx.updateRange.offset = 0; s.idx.needsUpdate = true; }
  return any;
}
