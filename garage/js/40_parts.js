/* The register of parts. Every part is a real thing on the car: a shape, the fasteners that hold it, what is in the
   way of it, what it looks like when it is good and when it is not. The files after this one fill the register. */
const PARTS = {}, ORDER = [], FAST = [], PG = new THREE.Group(); CAR.add(PG);
/* what undoes each kind of fastener: [tool, words] */
const FT = {
  h10: ['s10', '10 mm bolt'], h12: ['s12', '12 mm bolt'], h14: ['s14', '14 mm bolt'], h17: ['s17', '17 mm bolt'], h19: ['s19', '19 mm nut'], h21: ['s21', '21 mm wheel nut'],
  n10: ['s10', '10 mm nut'], n12: ['s12', '12 mm nut'], n14: ['s14', '14 mm nut'], n17: ['s17', '17 mm nut'], n19: ['s19', '19 mm nut'], plugs: ['plugskt', 'spark plug hex'],
  ph: ['phil', 'Phillips screw'], fl: ['flat', 'slotted screw'], cl: ['phil', 'hose clamp'], sp: ['pliers', 'spring clip'], pin: ['pliers', 'split pin'], wing: ['hand', 'wing nut'],
  plug: ['hand', 'plug'], twist: ['hand', 'twist lock'], trim: ['trim', 'trim clip'], spin: ['strap', 'screw-on canister'], push: ['hand', 'push fit'], pipe: ['s10', '10 mm pipe nut']
};
const TINTS = new Map();
function tintMat(k, col) { const id = k + col; if (!TINTS.has(id)) { const m = MAT[k].clone(); m.onBeforeCompile = MAT[k].onBeforeCompile; m.customProgramCacheKey = MAT[k].customProgramCacheKey; m.color = COL(col); TINTS.set(id, m); } return TINTS.get(id); }

function boltMesh(type, big) {
  const g = new Geo(), t = type.replace(/\d+/, ''), n = +(type.match(/\d+/) || [8])[0] / 1000, y = '#c2bda8', c = '#9b9d9a';
  if (t === 'h') g.hex(n, n * 0.62, [0, n * 0.42, 0], 'y', 'steel', y).cyl(n * 0.78, n * 0.12, [0, n * 0.06, 0], 'y', 'steel', c, 16).cyl(n * 0.30, n * 1.6, [0, -n * 0.8, 0], 'y', 'steel', c, 8);
  else if (t === 'n') g.hex(n, n * 0.6, [0, n * 0.40, 0], 'y', 'steel', y).cyl(n * 0.75, n * 0.1, [0, n * 0.05, 0], 'y', 'steel', c, 16).cyl(n * 0.30, n * 0.5, [0, n * 0.85, 0], 'y', 'steel', c, 8);
  else if (type === 'plugs') g.hex(0.0205, 0.012, [0, 0, 0], 'y', 'steel', '#cfcfca');
  else if (t === 'ph') g.sph(0.0052, [0, 0, 0], 'steel', y, [1, 0.55, 1], 12).box(0.0062, 0.0014, 0.0014, [0, 0.0026, 0], 'rubber', '#111111').box(0.0014, 0.0014, 0.0062, [0, 0.0026, 0], 'rubber', '#111111');
  else if (t === 'fl') g.cyl(0.0050, 0.004, [0, 0.002, 0], 'y', 'steel', '#c9a95a', 14).box(0.0095, 0.0012, 0.0014, [0, 0.0042, 0], 'rubber', '#111111');
  else if (t === 'cl') g.rbox(0.011, 0.007, 0.008, [0, 0, 0], 'steel', y, 0.0015).cyl(0.0034, 0.017, [0, 0.0045, 0], 'x', 'steel', c, 8).box(0.0012, 0.006, 0.001, [0.0088, 0.0045, 0], 'rubber', '#111111');
  else if (t === 'sp') g.tube([[-0.007, 0, 0], [-0.004, 0.006, 0], [0.004, 0.006, 0], [0.007, 0, 0]], 0.0012, 'steel', y, 12, 6);
  else if (t === 'pin') g.tube([[0.010, -0.002, 0], [-0.006, 0, 0.001], [-0.009, 0.004, 0.003]], 0.0011, 'steel', y, 10, 5).tor(0.0025, 0.0011, [0.012, -0.002, 0], 'y', 'steel', y, 6.3, 12);
  else if (t === 'wing') g.cyl(0.006, 0.010, [0, 0.005, 0], 'y', 'steel', y, 12).rbox(0.030, 0.012, 0.003, [0, 0.012, 0], 'steel', y, 0.0012);
  else if (t === 'plug') g.rbox(0.013, 0.012, 0.010, [0, 0.004, 0], 'plastic', '#e8e1cf', 0.002);
  else if (t === 'trim') g.cyl(0.0055, 0.003, [0, 0.0015, 0], 'y', 'plastic', '#8b7a5a', 12);
  else if (t === 'pipe') g.hex(0.010, 0.014, [0, 0.004, 0], 'y', 'steel', '#b8a35a');
  else if (t === 'spin' || t === 'push' || t === 'twist') return new THREE.Group();
  return g.build(V3(0, 0, 0));
}
/* these three have no head to show: the part itself is what you take hold of */
const BARE = { spin: 1, push: 1, twist: 1 };
const BOLT_CACHE = {};
function P(id, o) {
  const p = Object.assign({ id, f: [], needs: [], cost: 5, on: true, cond: 'ok', bad: {}, ok: 'Nothing wrong with it.', val: {} }, o);
  const g = new Geo(); if (o.m) o.m(g);
  /* mv shifts a part from where its numbers put it, and mir turns it over to the other side of the car */
  if (o.mv || o.mir) {
    const [x, y, z] = o.mv || [0, 0, 0], k = o.mir ? -1 : 1; p.f = p.f.map(([t, a, d, e]) => { const q = dirOf(d || 'y'); return [t, [a[0] + x, a[1] + y, (a[2] + z) * k], [q.x, q.y, q.z * k], e]; });
    for (const m in g.b) g.b[m].forEach(([h]) => { h.translate(x, y, z); if (!o.mir) return; h.scale(1, 1, -1); const n = h.index ? Array.from(h.index.array) : Array.from({ length: h.attributes.position.count }, (_, i) => i); for (let i = 0; i < n.length; i += 3) { const t = n[i]; n[i] = n[i + 1]; n[i + 1] = t; } h.setIndex(n); });
  } p.grp = Object.keys(g.b).length ? g.build() : new THREE.Group(); p.grp.userData.part = p; p.grp.children.forEach(m => { m.userData.part = p; });
  if (!p.grp.userData.home) { p.grp.userData.home = V3(0, 0, 0); p.grp.userData.size = 0.1; }
  p.home = p.grp.userData.home; p.size = p.grp.userData.size;
  if (p.adopt) p.adopt.forEach(m => { m.updateMatrix(); m.position.sub(p.home); p.grp.add(m); m.userData.part = p; m.userData.own = true; });
  p.root = p.on_ && HINGE[p.on_] ? HINGE[p.on_].inner : PG; p.root.add(p.grp);
  p.f = p.f.map((q, i) => {
    const [type, pos, dir, x] = q, f = Object.assign({ part: p, i, type, tool: FT[type][0], words: FT[type][1], pos: v3(pos), dir: dirOf(dir || 'y'), st: 2 }, x || {});
    if (f.tq) f.st = 3; const b = (BOLT_CACHE[type] = BOLT_CACHE[type] || boltMesh(type)); f.g = b.clone(); f.g.children.forEach(m => { m.userData.fast = f; }); f.g.quaternion.setFromUnitVectors(UP, f.dir); f.g.position.copy(f.pos); p.root.add(f.g); FAST.push(f); return f;
  });
  PARTS[id] = p; ORDER.push(id); return p;
}
/* scenery that never comes off, but can still be pointed at and read about */
function FIX(id, o) { return P(id, Object.assign({ fixed: true }, o)); }
const zoneOf = p => p.z;
/* put a part's look in step with its condition */
function showPart(p) {
  p.grp.visible = p.on && !(p.hide && p.hide()); const t = p.tint && p.tint[p.cond];
  p.grp.children.forEach(m => { const k = m.userData.mat; if (!k || m.userData.own) return; m.userData.base = t && t[k] ? tintMat(k, t[k]) : MAT[k]; if (m.material !== HI[k]) m.material = m.userData.base; });
  if (p.fx) p.fx(p.cond, p);
  p.f.forEach(f => { f.g.visible = p.on && f.st > 0 && !f.hidden; f.g.position.copy(f.pos).addScaledVector(f.dir, f.st === 1 ? 0.006 : 0); });
}
const isOff = id => !PARTS[id].on;
/* what still stops a part coming off (or going on) */
function blockers(p) { return p.needs.filter(id => PARTS[id].on); }
