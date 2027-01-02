/* Fewer, bigger strokes. The car is some thirteen hundred separate shapes, and asking for each of them in turn is what makes a
   phone sweat. So everything that is sitting still where it belongs is welded into a few big shapes with one surface, and a
   piece is let out of the weld as soon as it moves, comes off or changes colour. The pieces themselves stay in the scene, out
   of sight on layer 1, where the mouse can still find them. */
const WELD = { sets: [], nodes: [], bits: [] }, SKINS = {};
/* one skin for everything, and a second one with a coat of lacquer for the body. What a corner is made of comes with it: see LIT_COLOR */
SKINS.skin = lit(std({ vertexColors: false, metalness: 1, roughness: 1 }), { as: 'weld' });
SKINS.coat = (() => { const p = SG.paintMat(), m = new THREE.MeshPhysicalMaterial({ side: THREE.DoubleSide, metalness: 1, roughness: 1, clearcoat: p.clearcoat, clearcoatRoughness: p.clearcoatRoughness, ior: p.ior, specularIntensity: p.specularIntensity }); return lit(m, { as: 'weld' }); })();
const layerOf = a => { const L = a.userData.layer; return LAYERS.indexOf(L || (a === SG.tyreMat || a === SG.rubber ? 'rubber' : a === SG.blackSatin || a === SG.dark ? 'plastic' : a === SG.castAl ? 'cast' : 'flat')); };
/* can this surface be welded, and as what? [colour, metal, rough, shine, grime, back] */
function recipe(m) {
  const a = m.material, back = m.userData.back || 0; if (a.isMeshBasicMaterial) return !a.map && !a.transparent && (a === MAT.glow || !a.vertexColors) ? 'glow' : null;
  if (!a.isMeshStandardMaterial || a.transparent || a.map || a.emissiveMap || a.alphaTest || a.polygonOffset || a.emissive.r + a.emissive.g + a.emissive.b > 0 || a.userData.patch) return null;
  if (a.vertexColors && !Object.values(MAT).includes(a)) return null;
  return { c: a.color, m: a.metalness, r: a.roughness, e: a.envMapIntensity, g: a.userData.grime || 0, b: back || (a.userData.mirror ? 4 : 0), l: layerOf(a), coat: a.clearcoat > 0 };
}
/* halve every edge that is longer than L, and go on until none is left. Both sides of an edge come to the same answer, so nothing comes apart */
function finer(g, L) {
  const A = Object.entries(g.attributes), x = g.index ? g.index.array : null, n0 = g.attributes.position.count; let T = x ? Array.from(x) : Array.from({ length: n0 }, (_, i) => i); const P = g.attributes.position, D = A.map(([, a]) => { const d = []; for (let i = 0; i < n0; i++) for (let k = 0; k < a.itemSize; k++) d.push(a.getComponent(i, k)); return d; }), p = D[A.findIndex(q => q[0] === 'position')], far = (a, b) => Math.hypot(p[a * 3] - p[b * 3], p[a * 3 + 1] - p[b * 3 + 1], p[a * 3 + 2] - p[b * 3 + 2]) > L; let n = n0, did = false;
  for (let go = 0; go < 6; go++) {
    const mid = new Map(), half = (a, b) => { const k = a < b ? a * 4194304 + b : b * 4194304 + a; let m = mid.get(k); if (m === undefined) { m = n++; A.forEach(([, at], j) => { for (let c = 0; c < at.itemSize; c++) D[j].push((D[j][a * at.itemSize + c] + D[j][b * at.itemSize + c]) / 2); }); mid.set(k, m); } return m; }, R = [];
    for (let i = 0; i < T.length; i += 3) {
      const a = T[i], b = T[i + 1], c = T[i + 2], ab = far(a, b), bc = far(b, c), ca = far(c, a), q = ab + bc + ca; if (!q) { R.push(a, b, c); continue; } const x1 = ab ? half(a, b) : 0, y1 = bc ? half(b, c) : 0, z1 = ca ? half(c, a) : 0;
      if (q === 3) R.push(a, x1, z1, x1, b, y1, z1, y1, c, x1, y1, z1); else if (q === 1) ab ? R.push(a, x1, c, x1, b, c) : bc ? R.push(b, y1, a, y1, c, a) : R.push(c, z1, b, z1, a, b); else !ab ? R.push(c, z1, y1, z1, a, y1, a, b, y1) : !bc ? R.push(a, x1, z1, x1, b, z1, b, c, z1) : R.push(b, y1, x1, y1, c, x1, c, a, x1);
    }
    if (R.length === T.length) break; T = R; did = true;
  }
  if (!did) return g; const o = new THREE.BufferGeometry(); A.forEach(([k, a], j) => { o.setAttribute(k, new THREE.BufferAttribute(a.array instanceof Float32Array ? new Float32Array(D[j]) : Float32Array.from(D[j]), a.itemSize, false)); }); o.setIndex(n > 65535 ? new THREE.BufferAttribute(new Uint32Array(T), 1) : new THREE.BufferAttribute(new Uint16Array(T), 1)); o.parameters = g.parameters; o.computeBoundingBox(); o.computeBoundingSphere(); return o;
}
function weld() {
  scene.updateMatrixWorld(); const roots = new Set([scene, CAR, ENG, SHED.arms]), sets = new Map(), nodes = new Map(); for (const k in HINGE) roots.add(HINGE[k].inner);
  const skip = new Set([HELD, TT.g]), lamps = new Set(ORDER.map(id => PARTS[id].lamp).filter(Boolean)), node = o => { if (!nodes.has(o)) nodes.set(o, { o, p: o.position.clone(), q: o.quaternion.clone(), s: o.scale.clone(), off: false }); return nodes.get(o); };
  const walk = (o, root, path) => {
    if (skip.has(o) || o.userData.still) return; if (roots.has(o)) { root = o; path = []; } else path = path.concat([o]);
    if (o.isMesh && !lamps.has(o.material) && o.geometry.attributes.normal) {
      const a = o.material, own = o.userData.own, r = own && !(a.userData.mirror || [SG.tyreMat, SG.dark, SG.rubber, SG.blackSatin].includes(a)) ? null : recipe(o), key = r === 'glow' ? 'glow' : r ? (r.coat ? 'coat' : 'skin') : a === MAT.glass ? 'glass' : null;
      if (key) { const id = root.uuid + key; if (!sets.has(id)) sets.set(id, { root, key, bits: [], n: 0, ni: 0 }); const s = sets.get(id), g = o.geometry, bit = { o, r, set: s, nodes: path.map(node), mat: a, on: false, over: false, v0: s.n, n: g.attributes.position.count, i0: s.ni, ni: g.index ? g.index.count : g.attributes.position.count }; s.n += bit.n; s.ni += bit.ni; s.bits.push(bit); WELD.bits.push(bit); }
    }
    o.children.forEach(c => walk(c, root, path));
  };
  /* light is asked for at the corners of a shape, so a big flat one needs some more corners first */
  const cutUp = new Map(); lift.traverse(o => { if (!o.isMesh || !o.geometry.attributes.normal || o.material.transparent || o.material.isMeshBasicMaterial) return; const g = o.geometry; if (!cutUp.has(g)) cutUp.set(g, finer(g, 0.11)); o.geometry = cutUp.get(g); });
  walk(scene, scene, []); const M = new THREE.Matrix4(), N = new THREE.Matrix3(), inv = new THREE.Matrix4(), v = V3(0, 0, 0);
  sets.forEach(s => {
    const P = new Float32Array(s.n * 3), basic = s.key === 'glow', glass = s.key === 'glass', skin = !basic && !glass, Q = skin ? new Uint8Array(s.n * 4) : new Float32Array(s.n * 3), O = skin ? new Uint8Array(s.n * 4) : null, W = basic ? null : new Int8Array(s.n * 4), I = new Uint32Array(s.ni); inv.copy(s.root.matrixWorld).invert();
    s.bits.forEach(b => {
      const g = b.o.geometry, p = g.attributes.position, n = g.attributes.normal, col = b.mat.vertexColors && g.attributes.color, x = g.index && g.index.array; M.multiplyMatrices(inv, b.o.matrixWorld); N.getNormalMatrix(M); const flip = M.determinant() < 0, c = b.mat.color;
      for (let i = 0; i < b.n; i++) {
        const k = b.v0 + i; v.fromBufferAttribute(p, i).applyMatrix4(M); P[k * 3] = v.x; P[k * 3 + 1] = v.y; P[k * 3 + 2] = v.z; if (W) { v.fromBufferAttribute(n, i).applyMatrix3(N).normalize(); W[k * 4] = Math.round(v.x * 127); W[k * 4 + 1] = Math.round(v.y * 127); W[k * 4 + 2] = Math.round(v.z * 127); }
        const R = col ? col.getX(i) : c.r, G = col ? col.getY(i) : c.g, B = col ? col.getZ(i) : c.b;
        if (skin) { Q[k * 4] = Math.round(255 * Math.sqrt(R)); Q[k * 4 + 1] = Math.round(255 * Math.sqrt(G)); Q[k * 4 + 2] = Math.round(255 * Math.sqrt(B)); Q[k * 4 + 3] = b.r.b + 8 * b.r.l; O[k * 4] = 255 * b.r.m; O[k * 4 + 1] = 255 * b.r.r; O[k * 4 + 2] = 127.5 * b.r.e; O[k * 4 + 3] = 255 * b.r.g; } else { Q[k * 3] = R; Q[k * 3 + 1] = G; Q[k * 3 + 2] = B; }
      }
      for (let i = 0; i < b.ni; i++) I[b.i0 + i] = b.v0 + (x ? x[i] : i); if (flip) for (let i = 0; i < b.ni; i += 3) { const q = I[b.i0 + i]; I[b.i0 + i] = I[b.i0 + i + 1]; I[b.i0 + i + 1] = q; }
    });
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(P, 3)); if (W) g.setAttribute('normal', new THREE.BufferAttribute(W, 4, true)); if (skin) { g.setAttribute('aC', new THREE.BufferAttribute(Q, 4, true)); g.setAttribute('aM', new THREE.BufferAttribute(O, 4, true)); } else g.setAttribute('color', new THREE.BufferAttribute(Q, 3));
    g.computeBoundingSphere(); s.all = I; s.idx = new THREE.BufferAttribute(new Uint32Array(s.ni), 1); s.idx.setUsage(THREE.DynamicDrawUsage); g.setIndex(s.idx); const m = s.mesh = new THREE.Mesh(g, skin ? SKINS[s.key] : glass ? MAT.glass : MAT.glow); m.castShadow = skin; m.receiveShadow = true; m.renderOrder = glass ? 4 : s.root === scene ? 2 : 1; m.matrixAutoUpdate = false; m.raycast = () => { }; m.userData.weld = true; s.root.add(m); s.dirty = true;
  });
  /* every corner of the car gets its number: the welded ones, and the ones that stay on their own */
  const seen = []; sets.forEach(s => { if (s.key !== 'glow' && s.key !== 'glass' && s.root !== scene && s.root !== SHED.arms) { GAPS.number(s.mesh.geometry); seen.push(s.mesh); } });
  const mine = new Map(); WELD.bits.forEach(b => { const a = b.set.mesh.geometry.attributes.aV; if (a) mine.set(b.o, a.array[b.v0]); });
  lift.traverse(o => { if (!o.isMesh || o.userData.weld || !o.geometry.attributes.normal || o.material.isMeshBasicMaterial || o.material.transparent && !o.geometry.attributes.position) return; const g = o.geometry, n = new THREE.BufferGeometry(); for (const k in g.attributes) n.setAttribute(k, g.attributes[k]); n.setIndex(g.index); n.boundingBox = g.boundingBox; n.boundingSphere = g.boundingSphere; n.parameters = g.parameters; n.userData.bare = g; const at = mine.get(o); if (at !== undefined) { const a = new Float32Array(g.attributes.position.count); for (let i = 0; i < a.length; i++) a[i] = at + i; n.setAttribute('aV', new THREE.BufferAttribute(a, 1)); } else { GAPS.number(n); seen.push(o); } o.geometry = n; });
  GAPS.follow(seen); WELD.sets = [...sets.values()]; WELD.nodes = [...nodes.values()]; RAY.layers.enable(1);
}
/* let pieces in and out of the weld; true if the picture has changed */
function keepWeld() {
  for (const n of WELD.nodes) { const o = n.o; n.off = !(o.position.equals(n.p) && o.quaternion.equals(n.q) && o.scale.equals(n.s)); }
  let any = false; const HOT = Object.values(HI);
  for (const b of WELD.bits) {
    const o = b.o; let seen = true, still = true; for (const n of b.nodes) { if (!n.o.visible) seen = false; if (n.off) still = false; }
    const hot_ = o.material !== b.mat && HOT.includes(o.material) && (o.userData.base || b.mat) === b.mat, on = seen && still && (o.material === b.mat || hot_), out = seen && (!on || hot_); if (b.on !== on) { b.on = on; b.set.dirty = true; } if (b.out !== out) { b.out = out; o.layers.set(out ? 0 : 1); any = true; }
  }
  for (const s of WELD.sets) if (s.dirty) { s.dirty = false; any = true; GAPS.ask(); const A = s.idx.array; let k = 0; for (const b of s.bits) if (b.on) { A.set(s.all.subarray(b.i0, b.i0 + b.ni), k); k += b.ni; } s.mesh.geometry.setDrawRange(0, k); s.mesh.visible = k > 0; s.idx.clearUpdateRanges(); s.idx.addUpdateRange(0, k); s.idx.needsUpdate = true; }
  return any;
}
