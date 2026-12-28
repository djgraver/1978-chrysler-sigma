/* The Sigma's body made to come apart: bonnet, boot and front doors are cut out of the shell in the shader and hung on
   hinges, and behind them there is now something to look at (engine bay sheet metal, floorpan, door frames, boot). */
const SG = buildSigma(THREE), CAR = SG.car, H0 = SG.HUB; lift.add(CAR);
const ORANGE = '#e8590c', HINGE = {};           /* HINGE.bonnet = { g, open, k, axis, max } */

const DOOR_POLY = [[0.768, 0.618], [0.800, 0.572], [0.831, 0.511], [0.864, 0.413], [0.876, 0.331], [0.862, 0.195], [0.808, 0.028], [-0.117, 0.028], [-0.103, 0.354], [-0.128, 0.618], [-0.146, 0.900], [-0.128, 0.992], [0.268, 0.976], [0.318, 0.957], [0.450, 0.853], [0.768, 0.618]].slice(0, -1).map(p => [p[0], p[1] + H0]);
{
  const HEAD = SG.glslSd('sdDoor', DOOR_POLY) + 'bool inBon(vec3 p){float a=abs(p.z);return p.x>0.957+0.05*(1.0-a*a/0.45)&&a<0.641&&p.x<2.092&&p.y>0.60;}\nbool inBoot(vec3 p){return p.x<-1.506&&abs(p.z)<0.672&&p.x>-2.012&&p.y>0.80;}\nbool inDoor(vec3 p,float s){return p.z*s>0.42&&sdDoor(p.xy)<0.0;}\n';
  /* the same three openings again, for the mouse: a ray has to pass where the shader has cut */
  const inPoly = (x, y) => { let k = false; for (let i = 0, j = DOOR_POLY.length - 1; i < DOOR_POLY.length; j = i++) { const a = DOOR_POLY[i], b = DOOR_POLY[j]; if ((a[1] > y) !== (b[1] > y) && x < (b[0] - a[0]) * (y - a[1]) / (b[1] - a[1]) + a[0]) k = !k; } return k; };
  const HOLE = { bn: p => { const a = Math.abs(p.z); return p.x > 0.957 + 0.05 * (1 - a * a / 0.45) && a < 0.641 && p.x < 2.092 && p.y > 0.60; }, bt: p => p.x < -1.506 && Math.abs(p.z) < 0.672 && p.x > -2.012 && p.y > 0.80, dR: p => p.z > 0.42 && inPoly(p.x, p.y), dL: p => -p.z > 0.42 && inPoly(p.x, p.y) };
  const cache = new Map();
  const carve = (mat, key, cond, extra) => {
    const id = mat.uuid + key; if (cache.has(id)) return cache.get(id);
    const m = mat.clone(), first = mat.onBeforeCompile, fk = mat.customProgramCacheKey;
    m.onBeforeCompile = (sh, r) => {
      if (first) first.call(m, sh, r);
      if (!/varying vec3 vLoc/.test(sh.vertexShader)) { sh.vertexShader = 'varying vec3 vLoc;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n vLoc = position;'); sh.fragmentShader = 'varying vec3 vLoc;\n' + sh.fragmentShader; }
      sh.fragmentShader = sh.fragmentShader.replace('varying vec3 vLoc;\n', 'varying vec3 vLoc;\n' + HEAD).replace('#include <clipping_planes_fragment>', '#include <clipping_planes_fragment>\n if(' + cond + ') discard;\n');
      if (extra) sh.fragmentShader = sh.fragmentShader.replace('#include <roughnessmap_fragment>', extra + '\n#include <roughnessmap_fragment>');
    };
    m.customProgramCacheKey = () => (fk ? fk.call(mat) : '') + key + (mat.isMeshPhysicalMaterial ? 'P' : 'S'); cache.set(id, m); return m;
  };
  const hinge = (name, pos, axis, max) => { const g = new THREE.Group(); g.position.set(pos[0], pos[1], pos[2]); CAR.add(g); const inner = new THREE.Group(); inner.position.set(-pos[0], -pos[1], -pos[2]); g.add(inner); HINGE[name] = { g, inner, axis, max, k: 0, to: 0 }; return inner; };
  const bon = hinge('bonnet', [0.985, 0.895, 0], 'z', 0.98), boot = hinge('boot', [-1.515, 0.985, 0], 'z', -1.12), dR = hinge('doorR', [0.855, 0.6, 0.795], 'y', 1.08), dL = hinge('doorL', [0.855, 0.6, -0.795], 'y', -1.08);
  const under = '  if(!gl_FrontFacing) diffuseColor.rgb=vec3(0.60,0.105,0.008);';
  const box = new THREE.Box3(), kids = CAR.children.slice();
  kids.forEach(m => {
    if (!m.isMesh) return;
    m.updateMatrixWorld(true); box.setFromObject(m);
    const plain = m.position.lengthSq() < 1e-9 && Math.abs(m.rotation.x) + Math.abs(m.rotation.y) + Math.abs(m.rotation.z) < 1e-6;
    const mk = (mat, to, key) => { const c = new THREE.Mesh(m.geometry, mat); c.castShadow = m.castShadow; c.receiveShadow = m.receiveShadow; c.renderOrder = m.renderOrder; c.userData.solid = HOLE[key]; to.add(c); return c; };
    if (m.material === SG.floorMat) { m.visible = false; return; }
    if (plain) {
      const cond = [];
      const sideMetal = [SG.paintSide, SG.paintLow, SG.chromeSide, SG.glassSide].includes(m.material), inDoorBox = box.max.x > -0.1 && box.min.x < 0.80 && box.max.y > 0.33 && Math.max(box.max.z, -box.min.z) > 0.6 && m.material !== SG.paintCap && m.material !== SG.chromeCap && m.material !== SG.glassCap;
      const cut = []; if (inDoorBox) { cut.push('dR', 'dL'); mk(carve(m.material, 'dR', '!inDoor(vLoc,1.0)'), dR, 'dR'); mk(carve(m.material, 'dL', '!inDoor(vLoc,-1.0)'), dL, 'dL'); cond.push('inDoor(vLoc,1.0)', 'inDoor(vLoc,-1.0)'); }
      if (m.material === SG.paintSide) { cut.push('bn', 'bt'); mk(carve(m.material, 'bn', '!inBon(vLoc)', under), bon, 'bn'); mk(carve(m.material, 'bt', '!inBoot(vLoc)', under), boot, 'bt'); cond.push('inBon(vLoc)', 'inBoot(vLoc)'); }
      if (cut.length) m.userData.solid = p => !cut.some(k => HOLE[k](p)); if (cond.length) m.material = carve(m.material, 'body' + cond.length, cond.join('||'));
    } else {
      const c = box.getCenter(V3(0, 0, 0));
      /* handles, lock and mirror ride on the doors */
      if (Math.abs(c.z) > 0.7 && c.x > -0.10 && c.x < 0.56 && c.y > 0.6 && c.y < 1.06) (c.z > 0 ? dR : dL).add(m);
    }
  });
  /* ---------- helpers for sheet metal that follows the shell ---------- */
  const put = (g, to) => { const b = g.build(); to.add(b); return b; };
  const sheet = (rows, mat, col, to) => { const P = [], C = [], c = COL(col); for (let i = 0; i < rows.length - 1; i++) for (let j = 0; j < rows[i].length - 1; j++) { const a = rows[i][j], b = rows[i + 1][j], d = rows[i][j + 1], e = rows[i + 1][j + 1]; [a, b, d, b, e, d].forEach(q => { P.push(q[0], q[1], q[2]); C.push(c.r, c.g, c.b); }); } const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(C, 3)); g.computeVertexNormals(); const m = new THREE.Mesh(g, MAT[mat]); m.receiveShadow = m.castShadow = true; to.add(m); return m; };
  const range = (a, b, n) => Array.from({ length: n + 1 }, (_, i) => a + (b - a) * i / n);

  /* ---------- engine bay ---------- */
  const g = new Geo(), OR = '#c64a0a';
  /* how high the wheel arch dome reaches at x: the inner wing has to clear it */
  const domeTop = x => { let t = 0.44; SG.ARCH_F.forEach(p => { const dx = p[0] - SG.AX_F, dy = p[1] - SG.TYRE_R, d = Math.hypot(dx, dy) || 1, X = p[0] + dx / d * 0.062, Y = p[1] + dy / d * 0.066; if (Math.abs(X - x) < 0.055) t = Math.max(t, Y); }); return t; };
  [1, -1].forEach(s => {
    sheet(range(0.94, 2.03, 22).map(x => {
      const top = domeTop(x), d = SG.deck(x, 0.645);
      return [[x, d - 0.004, s * 0.655], [x, d - 0.018, s * 0.638], [x, d - 0.055, s * 0.628], [x, Math.min(top + 0.06, d - 0.06), s * 0.60], [x, Math.min(top + 0.045, d - 0.07), s * 0.50], [x, top + 0.02, s * 0.394], [x, 0.40, s * 0.386], [x, 0.30, s * 0.380]];
    }), 'paint', OR, CAR);
    g.lathe([[0.001, 0.045], [0.05, 0.045], [0.062, 0.036], [0.085, 0.030], [0.100, 0.0], [0.115, -0.06]], [1.40, 0.795, s * 0.52], 'y', 'paint', OR, 28);   /* strut tower */
    for (let k = 0; k < 3; k++) { const a = k * 2.094 + 0.5; g.hex(0.013, 0.010, [1.40 + 0.068 * Math.cos(a), 0.833, s * 0.52 + 0.068 * Math.sin(a)], 'y'); }
    g.cyl(0.020, 0.024, [1.40, 0.848, s * 0.52], 'y', 'rubber', '#161616');
    g.rbox(0.95, 0.075, 0.060, [1.50, 0.305, s * 0.36], 'paint', '#8f3a0c', 0.008);                       /* chassis rail */
  });
  /* firewall with its hollow for the gearbox, scuttle, radiator panel, front crossmember */
  sheet([-0.64, -0.40, -0.17, -0.13, 0.13, 0.17, 0.40, 0.64].map(z => { const y0 = Math.abs(z) < 0.15 ? 0.52 : 0.30; return [[0.93, y0, z], [0.93, 0.60, z], [0.945, 0.70, z], [0.945, SG.deck(0.95, z) - 0.03, z]]; }), 'paint', OR, CAR);
  g.rbox(0.07, 0.030, 1.24, [0.965, 0.862, 0], 'paint', OR, 0.008); g.box(0.02, 0.012, 1.22, [1.003, 0.878, 0], 'rubber', '#141414');
  [[-0.30], [0.02], [0.33]].forEach(q => g.rbox(0.012, 0.09, 0.14, [0.942, 0.75, q[0]], 'paint', OR, 0.004));
  g.rbox(0.024, 0.50, 0.16, [1.885, 0.58, 0.44], 'paint', OR, 0.006); g.rbox(0.024, 0.50, 0.16, [1.885, 0.58, -0.44], 'paint', OR, 0.006);
  g.rbox(0.05, 0.045, 1.26, [1.895, 0.772, 0], 'paint', OR, 0.008); g.rbox(0.05, 0.05, 1.00, [1.885, 0.325, 0], 'paint', OR, 0.008);
  g.rbox(0.09, 0.055, 0.80, [1.42, 0.262, 0], 'cast', '#24201c', 0.010);                                                    /* suspension crossmember */
  g.rod([1.93, 0.795, 0], [1.97, 0.770, 0], 0.006, 'steel', '#8d8a80'); g.box(0.03, 0.02, 0.05, [1.95, 0.798, 0], 'steel', '#8d8a80');   /* bonnet lock */
  g.rod([1.80, 0.785, 0.52], [1.18, 0.815, 0.59], 0.0045, 'steel', '#9a978c');                                              /* prop rod, lying down */
  /* ---------- floorpan with its tunnel, kick-up over the axle, boot well ---------- */
  const tun = x => x > -0.62 ? 0.475 - 0.10 * ease(clamp((0.55 - x) / 0.9, 0, 1)) : 0.0;
  const fl = x => x > -0.60 ? 0.300 : x > -0.80 ? 0.300 + 0.235 * ease((-0.60 - x) / 0.20) : x > -1.42 ? 0.535 : 0.535 - 0.11 * ease(clamp((-1.42 - x) / 0.1, 0, 1));
  sheet(range(0.93, -2.0, 60).map(x => {
    const y = fl(x), t = Math.max(y, tun(x)), w = x < -0.70 && x > -1.50 ? 0.455 : 0.70, k = z => Math.min(z, w);
    return [-1, 1].reduce((a, s) => { const r = [[x, y + (w > 0.6 ? 0.02 : 0), s * k(0.70)], [x, y, s * k(0.62)], [x, y, s * k(0.40)], [x, y, s * 0.175], [x, t - 0.02, s * 0.145], [x, t, s * 0.11]]; return a.concat(s < 0 ? r : r.reverse()); }, []);
  }), 'paint', '#3d1f12', CAR);
  [1, -1].forEach(s => { g.rbox(1.55, 0.06, 0.09, [0.12, 0.285, s * 0.70], 'paint', '#7c330d', 0.01); for (const q of [0.30, 0.50]) for (let i = 0; i < 3; i++) g.rbox(0.36, 0.008, 0.035, [0.62 - i * 0.44, 0.297, s * q], 'paint', '#41210f', 0.004); });
  /* boot sides, the panel behind the back seat, spare wheel well edge */
  sheet(range(-1.50, -2.02, 6).map(x => [[x, 0.425, -0.62], [x, 0.60, -0.66], [x, SG.deck(x, 0.66) - 0.03, -0.668]]), 'paint', '#a9430d', CAR);
  sheet(range(-1.50, -2.02, 6).map(x => [[x, 0.425, 0.62], [x, 0.60, 0.66], [x, SG.deck(x, 0.66) - 0.03, 0.668]]), 'paint', '#a9430d', CAR);
  g.box(0.012, 0.42, 1.24, [-1.36, 0.74, 0], 'paint', '#2a2320'); g.box(0.012, 0.32, 1.20, [-2.0, 0.55, 0], 'paint', '#a9430d'); g.box(0.62, 0.006, 1.20, [-1.70, 0.434, 0], 'rubber', '#26221f');
  put(g, CAR);
  /* ---------- bracing under the bonnet and boot ---------- */
  const b1 = new Geo(), rib = (x, z) => [x, SG.deck(x, z) - 0.016, z];
  [[[1.05, -0.58], [2.0, -0.58]], [[1.05, 0.58], [2.0, 0.58]], [[1.05, -0.50], [1.92, 0]], [[1.05, 0.50], [1.92, 0]], [[2.02, -0.58], [2.02, 0.58]], [[1.04, -0.58], [1.04, 0.58]]].forEach(q => { const p = range(0, 1, 8).map(t => rib(lerp(q[0][0], q[1][0], t), lerp(q[0][1], q[1][1], t))); b1.tube(p, 0.014, 'paint', OR, 16, 6); });
  put(b1, bon); const b2 = new Geo(); [[[-1.53, -0.6], [-1.98, -0.6]], [[-1.53, 0.6], [-1.98, 0.6]], [[-1.98, -0.6], [-1.98, 0.6]], [[-1.54, 0], [-1.98, 0]]].forEach(q => b2.tube(range(0, 1, 6).map(t => rib(lerp(q[0][0], q[1][0], t), lerp(q[0][1], q[1][1], t))), 0.013, 'paint', OR, 12, 6)); put(b2, boot);
  /* ---------- door edges, inner skins, openings ---------- */
  const win = SG.roundPoly(SG.WIN_F, 0.016);
  const along = []; DOOR_POLY.forEach((p, i) => { const q = DOOR_POLY[(i + 1) % DOOR_POLY.length], n = Math.max(1, Math.round(Math.hypot(q[0] - p[0], q[1] - p[1]) / 0.04)); for (let k = 0; k < n; k++) along.push([lerp(p[0], q[0], k / n), lerp(p[1], q[1], k / n)]); });
  const zAt = (x, y) => { const p = SG.sidePoint(x, clamp(y, 0.32, 1.27), 1, 0); return p.z; };
  const doorZ = y => 0.690 - 0.035 * (y - 0.36);   /* the flat inner face of a door */
  const skin = (pts, holes, inset, mat, col, to, s, flat) => { const sh = new THREE.Shape(pts.map(p => new THREE.Vector2(p[0], p[1]))); (holes || []).forEach(h => sh.holes.push(new THREE.Path(h.map(p => new THREE.Vector2(p[0], p[1]))))); const ge = new THREE.ShapeGeometry(sh, 8).toNonIndexed(), P = ge.attributes.position, C = new Float32Array(P.count * 3), c = COL(col); for (let i = 0; i < P.count; i++) { P.setZ(i, s * (flat ? doorZ(P.getY(i)) : zAt(P.getX(i), P.getY(i)) - inset)); C.set([c.r, c.g, c.b], i * 3); } ge.setAttribute('color', new THREE.BufferAttribute(C, 3)); ge.computeVertexNormals(); const m = new THREE.Mesh(ge, MAT[mat]); m.receiveShadow = true; to.add(m); return m; };
  const oval = (x, y, a, b) => range(0, 6.0, 16).map(t => [x + a * Math.cos(t), y + b * Math.sin(t)]);
  const lower = DOOR_POLY.filter(p => p[1] < 0.93).map(p => [clamp(p[0], -0.118, 0.86), p[1]]), upper = along.filter(p => p[1] >= 0.90);
  [[1, dR], [-1, dL]].forEach(([s, D]) => {
    sheet([0, 0.035, 0.075].map(d => along.concat([along[0]]).map(p => [p[0], p[1], s * (d === 0.075 && p[1] <= 0.93 ? doorZ(p[1]) : zAt(p[0], p[1]) - 0.002 - (p[1] > 0.93 ? d * 0.5 : d))])), 'paint', ORANGE, D);
    sheet([0, 0.05, 0.10].map(d => along.concat([along[0]]).map(p => { const c = [0.36, 0.72], k = 1.012; return [c[0] + (p[0] - c[0]) * k, c[1] + (p[1] - c[1]) * k, s * (zAt(p[0], p[1]) - 0.004 - (p[1] > 0.93 ? d * 0.45 : d))]; })), 'paint', '#c64a0a', CAR);
    skin(lower, [oval(0.12, 0.58, 0.10, 0.11), oval(0.45, 0.60, 0.12, 0.13), oval(0.68, 0.60, 0.07, 0.08)], 0, 'paint', '#d3540e', D, s, true);
    skin(upper, [win], 0.035, 'plastic', '#2a2622', D, s);
  });
  CAR.userData = { sheet, skin, zAt, doorZ, range, put, bon, boot, dR, dL };
}
/* move the hinges toward where they were asked to be */
function stepHinges(dt) {
  let moved = false;
  for (const k in HINGE) { const h = HINGE[k]; if (h.k !== h.to) { h.k += clamp(h.to - h.k, -dt * 1.6, dt * 1.6); h.g.rotation[h.axis] = h.max * ease(h.k); moved = true; } }
  return moved;
}
