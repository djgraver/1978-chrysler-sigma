/* The Sigma's body made to come apart: bonnet, boot and front doors are cut out of the shell as it loads and hung on
   hinges, and behind them there is now something to look at (engine bay sheet metal, floorpan, door frames, boot). */
const SG = buildSigma(THREE), CAR = SG.car, H0 = SG.HUB; lift.add(CAR);
SG.BAR = [[-0.662, H0 + 0.6425], [-0.645, H0 + 0.9705], [-0.625, H0 + 0.9695], [-0.642, H0 + 0.6415]];   /* the bar that divides the back door's glass */
const ORANGE = '#e8590c', HINGE = {};           /* HINGE.bonnet = { g, open, k, axis, max } */

const DOOR_POLY = [[0.768, 0.618], [0.800, 0.572], [0.831, 0.511], [0.864, 0.413], [0.876, 0.331], [0.862, 0.195], [0.808, 0.028], [-0.117, 0.028], [-0.103, 0.354], [-0.128, 0.618], [-0.146, 0.900], [-0.128, 0.992], [0.268, 0.976], [0.318, 0.957], [0.450, 0.853], [0.768, 0.618]].slice(0, -1).map(p => [p[0], p[1] + H0]);
{
  const hinge = (name, pos, axis, max) => { const g = new THREE.Group(); g.position.set(pos[0], pos[1], pos[2]); CAR.add(g); const inner = new THREE.Group(); inner.position.set(-pos[0], -pos[1], -pos[2]); g.add(inner); HINGE[name] = { g, inner, axis, max, k: 0, to: 0 }; return inner; };
  const bon = hinge('bonnet', [0.985, 0.895, 0], 'z', 0.98), boot = hinge('boot', [-1.515, 0.985, 0], 'z', -1.12), dR = hinge('doorR', [0.855, 0.6, 0.795], 'y', 1.08), dL = hinge('doorL', [0.855, 0.6, -0.795], 'y', -1.08);
  /* the openings, and the outlines of the glass and the wheel arches */
  const door = outline(DOOR_POLY), inDoor = s => (x, y, z) => Math.max(0.42 - z * s, door(x, y));
  const inBon = (x, y, z) => { const a = Math.abs(z); return Math.max(0.957 + 0.05 * (1 - a * a / 0.45) - x, a - 0.641, x - 2.092, 0.60 - y); }, inBoot = (x, y, z) => Math.max(x + 1.506, Math.abs(z) - 0.672, -2.012 - x, 0.80 - y);
  const oWS = outline(SG.WS_POLY), oRG = outline(SG.RG_POLY), oL1 = outline(SG.LV1), oL2 = outline(SG.LV2), oWR = outline(SG.winPoly(SG.WIN_R)), oWF = outline(SG.winPoly(SG.WIN_F)), oAF = outline(SG.ARCH_F), oAR = outline(SG.ARCH_R);
  const capD = (x, y, z) => x > -0.2 ? oWS(Math.abs(z), y) : oRG(Math.abs(z), y), sideD = (x, y) => Math.min(oWR(x, y), oWF(x, y)) + +SG.TRIM, arches = (x, y) => Math.min(oAF(x, y), oAR(x, y));
  /* how far it is to the nearest drawn line: louvres, shut lines, slots, pinstripe, vents, finger hollows */
  const dFr = strokes(SG.FRAME), dSeam = strokes(SG.SEAMS), dPin = strokes([SG.PIN]), room = (x, y, x0, y0, a, b) => Math.hypot(Math.max(Math.abs(x - x0) - a, 0), Math.max(Math.abs(y - y0) - b, 0));
  const MARKS = {
    pc: (x, y, z) => x > -0.88 ? 9 : Math.min(oL1(Math.abs(z), y), oL2(Math.abs(z), y)),
    ps: (x, y, z) => { const a = Math.abs(z); return Math.min(x > 0.94 ? Math.abs(a - 0.641) : 9, x > 0.89 && x < 1.11 && a < 0.66 ? Math.abs(x - 0.955 - 0.05 * (1 - a * a / 0.45)) : 9, x > 0.79 && x < 0.975 ? Math.abs(a - 0.641 - (0.965 - x) * 0.42) : 9, x < -1.49 ? Math.abs(a - 0.672) : 9, x < 0.81 && x > -1.07 ? dFr(x, y) : 9, room(x, a, 0.915, 0.37, 0.02, 0.17)); },
    pl: (x, y) => Math.min(dSeam(x, y), dPin(x, y), room(x, y, 0.968, H0 + 0.228, 0.08, 0.066), room(x, y, 0.043, H0 + 0.532, 0.068, 0.042), room(x, y, -0.861, H0 + 0.556, 0.068, 0.042))
  };
  const LINED = {}, UNDER = [0, '0.62,0.57,0.49', '0.05,0.05,0.05', '0.60,0.105,0.008'], lined = (m, b) => { const o = m.userData.patch, k = o.key + 'L' + b; return LINED[k] = LINED[k] || SG.patch(SG.paintMat(), { key: k, head: o.head, cut: o.key === 'pc' ? '  vec2 gq=vec2(abs(vLoc.z),vLoc.y); gL=min(sdL1(gq),sdL2(gq));\n' : '', color: o.color, back: UNDER[b] || o.back }); };
  const plainPaint = SG.paintMat(), bright = SG.mirror(new THREE.MeshStandardMaterial({ color: COL('#e6eaee'), metalness: 1, roughness: 0.085, envMapIntensity: 1.1, side: THREE.DoubleSide })), clear = Object.assign(SG.glassMat(), { ior: 1.5, envMapIntensity: 0.38 }), frit = new THREE.MeshStandardMaterial({ color: new THREE.Color(0.006, 0.006, 0.006), roughness: 0.06, metalness: 0, envMapIntensity: 1.1, side: THREE.DoubleSide });
  const piece = (sk, T, mat, to, cast, back) => { if (!T.length) return; const c = new THREE.Mesh(sk.geo(T), mat); c.castShadow = cast; c.userData.shell = true; if (back) c.userData.back = back; if (mat === clear) c.renderOrder = 5; to.add(c); };
  const box = new THREE.Box3(), kids = CAR.children.slice(), drop = new Set([SG.chromeCap, SG.glassCap, SG.chromeSide, SG.glassSide, SG.floorMat]);
  kids.forEach(m => {
    if (!m.isMesh) return;
    m.updateMatrixWorld(true); box.setFromObject(m);
    const plain = m.position.lengthSq() < 1e-9 && Math.abs(m.rotation.x) + Math.abs(m.rotation.y) + Math.abs(m.rotation.z) < 1e-6, mat = m.material;
    if (drop.has(mat)) { CAR.remove(m); return; }
    if (!plain) {
      const c = box.getCenter(V3(0, 0, 0));
      /* handles, lock and mirror ride on the doors */
      if (Math.abs(c.z) > 0.7 && c.x > -0.10 && c.x < 0.56 && c.y > 0.6 && c.y < 1.06) (c.z > 0 ? dR : dL).add(m); return;
    }
    const cap = mat === SG.paintCap, side = mat === SG.paintSide, low = mat === SG.paintLow, s = box.max.z > -box.min.z ? 1 : -1;
    if (!cap && !(box.max.x > -0.1 && box.min.x < 0.80 && box.max.y > 0.33 && Math.max(box.max.z, -box.min.z) > 0.6)) return;
    /* which part of the car each bit belongs to */
    const sk = new Skin(m.geometry); let rest = sk.all, a; const bits = []; if (low) rest = sk.cut(rest, arches)[1];
    if (!cap) { for (const [q, to] of box.min.z < -0.42 && box.max.z > 0.42 ? [[1, dR], [-1, dL]] : [[s, s > 0 ? dR : dL]]) { [a, rest] = sk.cut(rest, inDoor(q)); bits.push([a, to, 0]); } if (side) { [a, rest] = sk.cut(rest, inBon); bits.push([a, bon, 3]); [a, rest] = sk.cut(rest, inBoot); bits.push([a, boot, 3]); } }
    bits.push([rest, CAR, 0]); CAR.remove(m);
    bits.forEach(([T, to, back]) => {
      if (!T.length) return; if (!cap && !side && !low) { piece(sk, T, mat, to, m.castShadow); return; }
      if (!low) {
        const f = cap ? capD : sideD, w = cap ? +SG.TRIMC : +SG.TRIM, e = cap ? 0.014 : 0.0085; let inn, trim, black; [inn, T] = sk.cut(T, (x, y, z) => f(x, y, z) - w);
        if (inn.length) {
          [inn, trim] = sk.cut(inn, f); piece(sk, trim, bright, to, false); const q = cap ? null : outline(SG.BAR);
          [inn, black] = sk.cut(inn, q ? (x, y, z) => Math.max(f(x, y, z) + e, -q(x, y)) : (x, y, z) => f(x, y, z) + e); piece(sk, black, frit, to, false); piece(sk, inn, clear, to, false);
        }
      }
      const [d, p] = sk.near(T, MARKS[mat.userData.patch.key], 0.010); back = back || (low ? 2 : 1); piece(sk, p, plainPaint, to, true, back); piece(sk, d, lined(mat, back), to, true, back);
    });
  });
  SG.BRIGHT = bright; SG.PLAIN = plainPaint;
  /* ---------- helpers for sheet metal that follows the shell ---------- */
  const put = (g, to) => { const b = g.build(); b.traverse(m => { m.userData.inside = 'steel'; }); to.add(b); return b; };
  const sheet = (rows, mat, col, to) => { const P = [], C = [], c = COL(col); for (let i = 0; i < rows.length - 1; i++) for (let j = 0; j < rows[i].length - 1; j++) { const a = rows[i][j], b = rows[i + 1][j], d = rows[i][j + 1], e = rows[i + 1][j + 1]; [a, b, d, b, e, d].forEach(q => { P.push(q[0], q[1], q[2]); C.push(c.r, c.g, c.b); }); } const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(C, 3)); g.computeVertexNormals(); const m = new THREE.Mesh(g, MAT[mat]); m.receiveShadow = m.castShadow = true; m.userData.inside = 'sheet'; to.add(m); return m; };
  /* how high the bonnet or boot lid is above a point. The nose and tail are bowed, so look for the station that ends up there */
  const lid = (x, z) => { let u = x; for (let i = 0; i < 8; i++) u += x - SG.P(u, SG.deck(u, z), z).x; return SG.deck(u, z); };
  /* keep a point of the inner metal behind the front of the car and ahead of the back */
  const within = p => { const f = SG.P(SG.X_NOSE, p[1], p[2]).x - 0.045, r = SG.P(SG.X_TAIL, p[1], p[2]).x + 0.030; return [clamp(p[0], r, f), p[1], p[2]]; };
  const range = (a, b, n) => Array.from({ length: n + 1 }, (_, i) => a + (b - a) * i / n);

  /* ---------- engine bay ---------- */
  const g = new Geo(), OR = '#c64a0a';
  /* how high the wheel arch dome reaches at x: the inner wing has to clear it */
  const domeTop = x => { let t = 0.44; SG.ARCH_F.forEach(p => { const dx = p[0] - SG.AX_F, dy = p[1] - SG.TYRE_R, d = Math.hypot(dx, dy) || 1, X = p[0] + dx / d * 0.062, Y = p[1] + dy / d * 0.066; if (Math.abs(X - x) < 0.055) t = Math.max(t, Y); }); return t; };
  [1, -1].forEach(s => {
    sheet(range(0.94, 2.03, 22).map(x => {
      const top = domeTop(x), d = lid(x, 0.645);
      return [[x, d - 0.004, s * (x > 1.86 ? 0.638 : 0.655)], [x, d - 0.018, s * (x > 1.86 ? 0.630 : 0.638)], [x, d - 0.055, s * 0.628], [x, Math.min(top + 0.06, d - 0.06), s * 0.60], [x, Math.min(top + 0.045, d - 0.07), s * 0.50], [x, top + 0.02, s * 0.394], [x, 0.40, s * 0.386], [x, 0.30, s * 0.380]].map(within);
    }), 'paint', OR, CAR);
    g.lathe([[0.001, 0.045], [0.05, 0.045], [0.062, 0.036], [0.085, 0.030], [0.100, 0.0], [0.115, -0.06]], [1.40, 0.795, s * 0.52], 'y', 'paint', OR, 28);   /* strut tower */
    for (let k = 0; k < 3; k++) { const a = k * 2.094 + 0.5; g.hex(0.013, 0.010, [1.40 + 0.068 * Math.cos(a), 0.833, s * 0.52 + 0.068 * Math.sin(a)], 'y'); }
    g.cyl(0.020, 0.024, [1.40, 0.848, s * 0.52], 'y', 'rubber', '#161616');
    g.rbox(0.87, 0.075, 0.060, [1.46, 0.305, s * 0.36], 'paint', '#8f3a0c', 0.008);                       /* chassis rail */
  });
  /* firewall with its hollow for the gearbox, scuttle, radiator panel, front crossmember */
  sheet([-0.64, -0.40, -0.17, -0.13, 0.13, 0.17, 0.40, 0.64].map(z => { const y0 = Math.abs(z) < 0.15 ? 0.52 : 0.30; return [[0.93, y0, z], [0.93, 0.60, z], [0.945, 0.70, z], [0.945, SG.deck(0.95, z) - 0.03, z]]; }), 'paint', OR, CAR);
  g.rbox(0.07, 0.030, 1.24, [0.965, 0.862, 0], 'paint', OR, 0.008); g.box(0.02, 0.012, 1.22, [1.003, 0.878, 0], 'rubber', '#141414');
  [[-0.30], [0.02], [0.33]].forEach(q => g.rbox(0.012, 0.09, 0.14, [0.942, 0.75, q[0]], 'paint', OR, 0.004));
  g.rbox(0.024, 0.44, 0.16, [1.885, 0.535, 0.44], 'paint', OR, 0.006); g.rbox(0.024, 0.44, 0.16, [1.885, 0.535, -0.44], 'paint', OR, 0.006);
  g.rbox(0.05, 0.040, 1.24, [1.895, 0.742, 0], 'paint', OR, 0.008); g.rbox(0.05, 0.05, 1.00, [1.885, 0.325, 0], 'paint', OR, 0.008);
  g.rbox(0.09, 0.055, 0.80, [1.42, 0.262, 0], 'cast', '#24201c', 0.010);                                                    /* suspension crossmember */
  g.rod([1.91, 0.766, 0], [1.955, 0.750, 0], 0.005, 'steel', '#8d8a80'); g.box(0.03, 0.014, 0.05, [1.912, 0.767, 0], 'steel', '#8d8a80');   /* bonnet lock */
  g.rod([1.80, 0.785, 0.52], [1.18, 0.815, 0.59], 0.0045, 'steel', '#9a978c');                                              /* prop rod, lying down */
  /* ---------- floorpan with its tunnel, kick-up over the axle, boot well ---------- */
  const tun = x => x > -0.62 ? 0.475 - 0.10 * ease(clamp((0.55 - x) / 0.9, 0, 1)) : 0.0;
  const fl = x => x > -0.60 ? 0.300 : x > -0.80 ? 0.300 + 0.235 * ease((-0.60 - x) / 0.20) : x > -1.42 ? 0.535 : 0.535 - 0.11 * ease(clamp((-1.42 - x) / 0.1, 0, 1));
  sheet(range(0.93, -2.0, 60).map(x => {
    const y = fl(x), t = Math.max(y, tun(x)), w = x < -0.70 && x > -1.50 ? 0.455 : 0.70, k = z => Math.min(z, w);
    return [-1, 1].reduce((a, s) => { const r = [[x, y + (w > 0.6 ? 0.02 : 0), s * k(0.70)], [x, y, s * k(0.62)], [x, y, s * k(0.40)], [x, y, s * 0.175], [x, t - 0.02, s * 0.145], [x, t, s * 0.11]]; return a.concat(s < 0 ? r : r.reverse()); }, []).map(within);
  }), 'paint', '#3d1f12', CAR);
  [1, -1].forEach(s => { g.rbox(1.55, 0.05, 0.09, [0.12, 0.292, s * 0.676], 'paint', '#7c330d', 0.01); for (const q of [0.30, 0.50]) for (let i = 0; i < 3; i++) g.rbox(0.36, 0.008, 0.035, [0.62 - i * 0.44, 0.297, s * q], 'paint', '#41210f', 0.004); });
  /* boot sides, the panel behind the back seat, spare wheel well edge */
  sheet(range(-1.50, -2.02, 6).map(x => [[x, 0.425, -0.62], [x, 0.60, -0.66], [x, lid(x, 0.66) - 0.03, -0.668]].map(within)), 'paint', '#a9430d', CAR);
  sheet(range(-1.50, -2.02, 6).map(x => [[x, 0.425, 0.62], [x, 0.60, 0.66], [x, lid(x, 0.66) - 0.03, 0.668]].map(within)), 'paint', '#a9430d', CAR);
  g.box(0.012, 0.42, 1.24, [-1.36, 0.74, 0], 'paint', '#2a2320'); sheet([0.42, 0.50, 0.60, 0.71].map(y => range(-0.60, 0.60, 8).map(z => within([-2.2, y, z]))), 'paint', '#a9430d', CAR); g.box(0.57, 0.006, 1.20, [-1.665, 0.434, 0], 'rubber', '#26221f');
  put(g, CAR);
  /* ---------- bracing under the bonnet and boot ---------- */
  const b1 = new Geo(), rib = (x, z) => [x, lid(x, z) - 0.021, z];
  [[[1.05, -0.58], [2.0, -0.58]], [[1.05, 0.58], [2.0, 0.58]], [[1.05, -0.50], [1.92, 0]], [[1.05, 0.50], [1.92, 0]], [[2.02, -0.58], [2.02, 0.58]], [[1.04, -0.58], [1.04, 0.58]]].forEach(q => { const p = range(0, 1, 14).map(t => rib(lerp(q[0][0], q[1][0], t), lerp(q[0][1], q[1][1], t))); b1.tube(p, 0.014, 'paint', OR, 28, 6); });
  put(b1, bon); const b2 = new Geo(); [[[-1.53, -0.6], [-1.98, -0.6]], [[-1.53, 0.6], [-1.98, 0.6]], [[-1.98, -0.6], [-1.98, 0.6]], [[-1.54, 0], [-1.98, 0]]].forEach(q => b2.tube(range(0, 1, 6).map(t => rib(lerp(q[0][0], q[1][0], t), lerp(q[0][1], q[1][1], t))), 0.013, 'paint', OR, 12, 6)); put(b2, boot);
  /* ---------- door edges, inner skins, openings ---------- */
  const win = SG.roundPoly(SG.WIN_F, 0.016);
  const along = []; DOOR_POLY.forEach((p, i) => { const q = DOOR_POLY[(i + 1) % DOOR_POLY.length], n = Math.max(1, Math.round(Math.hypot(q[0] - p[0], q[1] - p[1]) / 0.04)); for (let k = 0; k < n; k++) along.push([lerp(p[0], q[0], k / n), lerp(p[1], q[1], k / n)]); });
  /* how far out the side of the body is. Above the waistline the glass and its frame lean in */
  const zAt = (x, y) => { const s = SG.yS(x), t = clamp(y, 0.32, 1.285), z = SG.sideZ(x, Math.min(t, s)); return t > s ? Math.min(z, SG.zG(x) - (t - s) / SG.TUM) : z; };
  const doorZ = y => 0.690 - 0.035 * (y - 0.36);   /* the flat inner face of a door */
  const skin = (pts, holes, inset, mat, col, to, s, flat) => { const sh = new THREE.Shape(pts.map(p => new THREE.Vector2(p[0], p[1]))); (holes || []).forEach(h => sh.holes.push(new THREE.Path(h.map(p => new THREE.Vector2(p[0], p[1]))))); const ge = new THREE.ShapeGeometry(sh, 8).toNonIndexed(), P = ge.attributes.position, C = new Float32Array(P.count * 3), c = COL(col); for (let i = 0; i < P.count; i++) { P.setZ(i, s * (flat ? doorZ(P.getY(i)) : zAt(P.getX(i), P.getY(i)) - inset)); C.set([c.r, c.g, c.b], i * 3); } ge.setAttribute('color', new THREE.BufferAttribute(C, 3)); ge.computeVertexNormals(); const m = new THREE.Mesh(ge, MAT[mat]); m.receiveShadow = true; m.userData.inside = 'skin'; to.add(m); return m; };
  const oval = (x, y, a, b) => range(0, 6.0, 16).map(t => [x + a * Math.cos(t), y + b * Math.sin(t)]);
  const lower = DOOR_POLY.filter(p => p[1] < 0.93).map(p => [clamp(p[0], -0.118, 0.86), p[1]]), upper = along.filter(p => p[1] >= 0.90);
  [[1, dR], [-1, dL]].forEach(([s, D]) => {
    sheet([0, 0.035, 0.075].map(d => along.concat([along[0]]).map(p => [p[0], p[1], s * (d === 0.075 && p[1] <= 0.93 ? doorZ(p[1]) : zAt(p[0], p[1]) - 0.002 - (p[1] > 0.93 ? d * 0.5 : d))])), 'paint', ORANGE, D);
    sheet([0, 0.05, 0.10].map(d => along.concat([along[0]]).map(p => { const c = [0.36, 0.72], k = 1.012; return [c[0] + (p[0] - c[0]) * k, c[1] + (p[1] - c[1]) * k, s * (zAt(p[0], p[1]) - 0.004 - (p[1] > 0.93 ? d * 0.45 : d))]; })), 'paint', '#c64a0a', CAR);
    skin(lower, [oval(0.12, 0.58, 0.10, 0.11), oval(0.45, 0.60, 0.12, 0.13), oval(0.68, 0.60, 0.07, 0.08)], 0, 'paint', '#d3540e', D, s, true);
    skin(upper, [win], 0.035, 'plastic', '#2a2622', D, s);
  });
  CAR.userData = { floorAt: x => [fl(x), tun(x)], sheet, skin, zAt, doorZ, range, put, bon, boot, dR, dL };
}
/* move the hinges toward where they were asked to be */
function stepHinges(dt) {
  let moved = false;
  for (const k in HINGE) { const h = HINGE[k]; if (h.k !== h.to) { h.k += clamp(h.to - h.k, -dt * 1.6, dt * 1.6); h.g.rotation[h.axis] = h.max * ease(h.k); moved = true; } }
  return moved;
}
