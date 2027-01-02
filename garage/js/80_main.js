/* Where you stand, what you click, and how things move. The rules of the work are in 53_work; this only shows them. */
const PLACES = {
  shed: { t: 'Shed', n: 'The shed', d: 'Click the bonnet, a door, the boot or a wheel to walk over to it. Everything else is on the tabs below.', z: ['front', 'wFR', 'wFL', 'wRR', 'wRL'], eye: [3.75, 1.72, 2.55], at: [0.75, 0.50, 0.10], max: 5.4 },
  bay: { t: 'Engine', n: 'Under the bonnet', z: ['bay'], check: 'bay', eye: [2.42, 1.62, 0.62], at: [1.42, 0.60, 0.02], open: ['bonnet'], up: 0, lead: 0.55 },
  front: { t: 'Front', n: 'The front of the car', d: 'Lamps, horn and indicators.', z: ['front'], eye: [3.35, 0.95, 0.75], at: [2.0, 0.52, 0.05], up: 0 },
  seat: { t: 'Driver seat', n: 'In the driver’s seat', d: 'Turn the key, work the switches, and watch what the car does.', z: ['dash'], check: 'dash', eye: [-0.02, 1.06, 0.37], at: [0.9, 0.70, 0.22], look: 1, open: ['doorR'], up: 0, inside: 1, lead: 0.18, ctl: 1 },
  dash: { t: 'Under dash', n: 'On your back under the dash', d: 'Fuses, relays, flasher, heater, and more wire than you would think.', z: ['dash'], check: 'dash', eye: [0.14, 0.58, 0.16], at: [0.76, 0.66, 0.20], open: ['doorR'], up: 0, inside: 1, lead: 0.55 },
  cabin: { t: 'Cabin', n: 'Seats and trim', z: ['cabin'], check: 'cabin', eye: [0.30, 1.12, 1.55], at: [-0.12, 0.66, 0.05], open: ['doorR', 'doorL'], up: 0, inside: 1, lead: 0.4 },
  doorR: { t: 'Driver door', n: 'The driver’s door', z: ['doorR'], check: 'door', eye: [0.02, 1.02, 0.72], at: [0.62, 0.58, 1.28], open: ['doorR'], up: 0, inside: 1, lead: 0.35 },
  doorL: { t: 'Passenger door', n: 'The passenger’s door', z: ['doorL'], check: 'door', eye: [0.02, 1.02, -0.72], at: [0.62, 0.58, -1.28], open: ['doorL'], up: 0, inside: 1, lead: 0.35 },
  boot: { t: 'Boot', n: 'The boot', d: 'Tail lamps, spare wheel, and the fuel sender under the floor.', z: ['boot'], check: 'boot', eye: [-2.80, 1.66, 0.16], at: [-1.72, 0.52, 0], open: ['boot'], up: 0, lead: 0.8 },
  under: { t: 'Under front', n: 'Under the front', z: ['under'], check: 'under', eye: [1.95, 0.80, 0.95], at: [0.75, 1.95, 0], up: 1, world: 1, lead: 1.5 },
  tail: { t: 'Under back', n: 'Under the back', z: ['under'], check: 'under', eye: [-1.9, 0.85, 0.95], at: [-0.95, 1.95, 0], up: 1, world: 1, lead: 1.5 },
  wFR: { t: 'RF wheel', n: 'Right front wheel', z: ['wFR'], check: 'wheel', eye: [1.75, 0.62, 1.95], at: [1.26, 0.30, 0.66], ride: 1, lead: 0.4 },
  wFL: { t: 'LF wheel', n: 'Left front wheel', z: ['wFL'], check: 'wheel', eye: [1.75, 0.62, -1.95], at: [1.26, 0.30, -0.66], ride: 1, lead: 0.4 },
  wRR: { t: 'RR wheel', n: 'Right rear wheel', z: ['wRR'], check: 'wheel', eye: [-1.75, 0.62, 1.95], at: [-1.24, 0.30, 0.66], ride: 1, lead: 0.4 },
  wRL: { t: 'LR wheel', n: 'Left rear wheel', z: ['wRL'], check: 'wheel', eye: [-1.75, 0.62, -1.95], at: [-1.24, 0.30, -0.66], ride: 1, lead: 0.4 },
  bench: { t: 'Bench', n: 'The bench', d: 'What comes off the car goes here, small things on top and big things on the floor.', z: [], eye: [0.35, 1.78, -1.72], at: [0.05, 0.98, -3.05], lead: 0.35, max: 2.2 }
};
['wFR', 'wFL', 'wRR', 'wRL'].forEach(k => { const h = PARTS[k].home, q = PLACES[k]; q.at = [h.x, h.y, h.z]; q.eye[0] = h.x + (h.x > 0 ? 0.42 : -0.42); });
/* parts borrowed whole from the body were never measured */
ORDER.forEach(id => { const p = PARTS[id]; if ((p.adopt || p.size === 0.1) && p.grp.children.length) p.size = new THREE.Box3().setFromObject(p.grp).getSize(new THREE.Vector3()).length() || 0.1; });
const ROLE = { bay: 'bay', front: 'front', boot: 'boot', cabin: 'cabin', doorR: 'doorR', doorL: 'doorL' }, EYELINE = /^(dash|hood|cluster|dashBulb|radio|heatCtl|hornPad|steerWheel|shroud|stalkR|stalkL|key|ignSwitch|lighter)$/;
const placeOf = p => p.z === 'under' ? (p.home.x + (p.shift ? p.shift.x : 0) > 0.05 ? 'under' : 'tail') : p.z === 'dash' ? (EYELINE.test(p.id) ? 'seat' : 'dash') : ROLE[p.z] || p.z;

/* ---------- the camera ---------- */
const CAM = { at: V3(0, 0, 0), eye: V3(0, 0, 0), yaw: 0, pitch: 0, dist: 3, fov: 46, look: false, go: null, drift: true };
/* pr is how many pixels are drawn for each one on the page while things move, top is for when they stand still */
const VIEW = { pr: PR, max: PR, top: Math.min(devicePixelRatio || 1, 2), low: Math.min(PR, 0.8), now: 0, sum: 0, n: 0, was: null, good: 0 };
const rise = () => PLACES[UI.place].ride ? LIFT.h : 0;
const polar = (eye, at) => { const d = eye.clone().sub(at), r = d.length(); return { yaw: Math.atan2(d.z, d.x), pitch: Math.asin(d.y / r), dist: r }; };
function aim(eye, at, look, cut) {
  const q = polar(eye, at), to = { at: at.clone(), yaw: q.yaw, pitch: q.pitch, dist: q.dist, eye: eye.clone(), fov: 46 }; if (cut || REDUCED || CAM.look !== !!look || look) { CAM.look = !!look; CAM.at.copy(to.at); CAM.eye.copy(eye); CAM.yaw = to.yaw; CAM.pitch = to.pitch; CAM.dist = to.dist; CAM.fov = look ? 58 : 46; CAM.go = null; return; }
  let dy = to.yaw - CAM.yaw; dy = ((dy + Math.PI) % (2 * Math.PI) + 2 * Math.PI) % (2 * Math.PI) - Math.PI; CAM.go = { t: 0, a: { at: CAM.at.clone(), yaw: CAM.yaw, pitch: CAM.pitch, dist: CAM.dist, fov: CAM.fov }, b: Object.assign(to, { yaw: CAM.yaw + dy }), T: 0.75 + Math.min(0.6, Math.abs(dy) * 0.2) };
}
function stepCam(dt) {
  const g = CAM.go; if (g) { g.t += dt / g.T; const k = ease(Math.min(1, g.t)), far = Math.sin(k * Math.PI) * Math.min(1.4, Math.abs(g.b.yaw - g.a.yaw) * 0.6); CAM.at.lerpVectors(g.a.at, g.b.at, k); CAM.yaw = lerp(g.a.yaw, g.b.yaw, k); CAM.pitch = lerp(g.a.pitch, g.b.pitch, k); CAM.dist = lerp(g.a.dist, g.b.dist, k) + far; CAM.fov = lerp(g.a.fov, g.b.fov, k); if (g.t >= 1) CAM.go = null; }
  const c = Math.cos(CAM.pitch), d = V3(Math.cos(CAM.yaw) * c, Math.sin(CAM.pitch), Math.sin(CAM.yaw) * c), up = rise(); let w = window.innerWidth, h = window.innerHeight;
  if (CAM.look) { camera.position.copy(CAM.eye); camera.position.y += up; camera.lookAt(camera.position.clone().sub(d)); }
  else { const o = CAM.at.clone(); o.y += up; let r = CAM.dist; const lim = [[-4.05, 4.2], [0.10, 3.15], [-3.28, 3.3]]; ['x', 'y', 'z'].forEach((k, i) => { const e = o[k] + d[k] * r; if (e < lim[i][0] && d[k] < 0) r = Math.max(0.12, (lim[i][0] - o[k]) / d[k]); if (e > lim[i][1] && d[k] > 0) r = Math.max(0.12, (lim[i][1] - o[k]) / d[k]); }); camera.position.copy(o).addScaledVector(d, r); camera.lookAt(o); }
  const f = CAM.fov + (w < h ? 14 : 0); if (camera.fov !== f) { camera.fov = f; camera.updateProjectionMatrix(); } camera.updateMatrixWorld();
  const L = PLACES[UI.place].lead || 0; const dl = (UI.on ? L * 2.4 : 0) - SHED.lead.intensity; SHED.lead.intensity += Math.abs(dl) < 0.004 ? dl : dl * 0.15; SHED.lead.position.copy(camera.position); SHED.lead.position.y += 0.12;
}
/* slide the picture so that what you look at sits between the two cards */
function sharp(pr, all) { if (!all && VIEW.now === pr) return; VIEW.now = pr; renderer.setPixelRatio(pr); renderer.setSize(innerWidth, innerHeight, false); wake(); }
function size() {
  const w = innerWidth, h = innerHeight; sharp(VIEW.pr, true); camera.aspect = w / h; frameShift(); footSize(); if (drawnOnce) drawCard();
}
function frameShift() { const w = innerWidth, h = innerHeight; if (!UI.on) { if (w > 900) camera.setViewOffset(w, h, -w * 0.16, 0, w, h); else camera.setViewOffset(w, h, 0, h * 0.22, w, h); } else if (w <= 640) camera.setViewOffset(w, h, 0, UI.ctl || UI.sel || UI.open ? h * 0.16 : h * 0.02, w, h); else { const L = UI.ctl && w > 900 ? $('ctl').offsetWidth + 24 : UI.shut ? 0 : $('job').offsetWidth, R = $('card').offsetWidth; camera.setViewOffset(w, h, clamp((R - L) / 2, -w * 0.16, w * 0.12), h * 0.02, w, h); } camera.updateProjectionMatrix(); }

/* ---------- walking about ---------- */
let cutT = 0;
/* a phone has no room for the job card and the car at once */
const tuck = () => { if (innerWidth <= 640) UI.shut = true; };
function goTo(k, cut) {
  const q = PLACES[k], was = PLACES[UI.place]; UI.place = k; UI.open = false; CAM.drift = false; if (k !== 'shed') tuck(); if (UI.sel && placeOf(UI.sel) !== k && !(k === 'bench' && !UI.sel.on) && !(k === 'seat' && UI.sel.z === 'dash')) UI.sel = null;
  if (k !== 'bench') for (const h in HINGE) { const o = (q.open || []).includes(h) ? 1 : 0; if (HINGE[h].to !== o) { HINGE[h].to = o; sfx(o ? 'creak' : 'door'); } } if (q.up !== undefined && S.up !== q.up) hoist(q.up); if (q.ctl && innerWidth > 640) showCtl(true); else if (was.ctl && !q.ctl) showCtl(false);
  const far = cut || q.inside || was.inside || q.world || was.world, set = () => aim(v3(q.eye), v3(q.at), q.look, far); if (far && !cut && !REDUCED) { canvas.style.transition = 'opacity .13s'; canvas.style.opacity = 0; clearTimeout(cutT); cutT = setTimeout(() => { set(); canvas.style.opacity = 1; }, 140); } else { canvas.style.opacity = 1; set(); }
  const b = $('places').querySelector('[data-id="' + k + '"]'); if (b && drawnOnce) setTimeout(() => { const c = $('places').querySelector('[data-id="' + k + '"]'), P_ = $('places'); if (c) P_.scrollTo({ left: c.offsetLeft - P_.clientWidth / 2 + c.offsetWidth / 2, behavior: REDUCED ? 'auto' : 'smooth' }); }, 30);
}
function hoist(up) { if (S.up === up) return; if (!up) { const w = ['wFR', 'wFL', 'wRR', 'wRL'].find(k => !PARTS[k].on); if (w) { say('Put the wheel back on before you let the car down.', 'no'); return; } } if (up && S.run && GEARS[S.gear] && !S.hand) S.gear = 'P'; S.up = up; took(1); if (up) for (const h in HINGE) HINGE[h].to = 0; }
const worldOf = p => p.root.localToWorld(p.home.clone());
/* the side of a part you would really look at it from: down onto the engine, up at the floor, back into the boot.
   The ones named here were tried from a dozen places, and this is where most of their bolts can be seen */
const FROM = {}; [
  [[0.20, 0.62, 0.76], 'fuelPump waterPump idleJet distCap starter condenser points exGasket'], [[0.60, 0.80, 0], 'head thermoHsg thermostat accelPump coil heatShield steerBox'], [[0.15, 0.95, 0.20], 'alternator fan fanBelt crankPulley botHose regulator'], [[0.90, 0.70, 0.20], 'throttle dipstick wiperMotor'],
  [[0.90, 0.60, -0.30], 'batPos masterCyl fuelHose'], [[-0.10, 0.70, 0.70], 'choke'], [[0.70, 0.60, 0.70], 'rocker hornRelay coilLead'], [[0.60, 0.62, 0.50], 'heaterHose vacHose radiator'],
  [[0.80, -0.60, 0.30], 'mountL mountR'], [[0.70, -0.50, -0.40], 'tieRodR tieRodL'], [[0.10, -0.95, -0.20], 'transPan'], [[-0.50, -0.80, 0.40], 'ujF'], [[0.10, -0.80, 0.50], 'frontArms']
].forEach(([d, L]) => L.split(' ').forEach(id => { FROM[id] = d; }));
function sideOf(p, k) {
  const q = PLACES[k], h = p.home, z = h.z + (p.shift ? p.shift.z : 0), s = Math.abs(z) < 0.05 ? 0.3 : Math.sign(z), t = FROM[p.id]; if (k === 'bench') return V3(0.12, 0.62, 0.78);
  if (t && (k === 'bay' || k === 'under')) return V3(t[0], t[1], t[2] * s); if (k === 'bay') return V3(0.42, 0.80, 0.42 * s); if (k === 'boot' && h.x < -1.85) return V3(0.62, 0.72, -0.12 * s); if (q.world) return V3(k === 'under' ? 0.45 : -0.35, -0.80, 0.50 * s); return v3(q.eye).sub(v3(q.at));
}
function focus(p, k, cut) { const q = PLACES[k]; scene.updateMatrixWorld(); const b = BEN[p.id], w = k === 'bench' && b ? b.g.position.clone() : worldOf(p); if (q.ride) w.y -= LIFT.h; if (q.world) w.y += LIFT.max - LIFT.h; const d = clamp(p.size * 1.35 + 0.30, 0.36, 2.0); if (q.inside) { const e = w.y > 1.08 ? V3(-0.02, 0.80, 0.20) : v3(q.eye), L = e.distanceTo(w); if (k === 'dash' && w.y < 0.80 && w.x > 0.4 && p.size < 0.2) e.set(clamp(w.x - 0.42, 0.1, 0.4), clamp(w.y - 0.10, 0.45, 0.62), w.z * 0.72); aim(e.lerp(w, clamp(1 - d / L, 0, 0.7)), w, false, cut || REDUCED); return; }
  aim(w.clone().addScaledVector(sideOf(p, k).normalize(), d), w, false, cut || REDUCED); }
/* walk over to a part and put it in the middle of the view */
function goPart(p, onCar) {
  const k = p.on || onCar ? placeOf(p) : 'bench', far = UI.place !== k; UI.sel = p; if (far) { goTo(k); UI.sel = p; } const q = PLACES[k]; if (q.look) return;
  if (far && (q.inside || q.world)) setTimeout(() => focus(p, k), 190); else focus(p, k);
}

/* ---------- things that move: a queue, so that one job follows another ---------- */
const MOVES = []; const tween = (T, fn) => new Promise(ok => { MOVES.push({ t: 0, T: REDUCED ? T * 0.3 : T, fn, ok }); fn(0); });
let line = Promise.resolve(), jobs = 0; const queue = fn => { jobs++; line = line.then(fn).catch(e => { console.error(e); }).then(() => { jobs--; refresh(); }); return line; };
function stepMoves(dt) { for (let i = MOVES.length - 1; i >= 0; i--) { const m = MOVES[i]; m.t += dt; const k = Math.min(1, m.t / m.T); m.fn(k); if (k >= 1) { MOVES.splice(i, 1); m.ok(); } } if (MOVES.length) shade(2); }
const TURNS = /^(hand|s\d+|plugskt|torque|phil|flat|pliers|trim|strap)$/;
function pickTool(id) { if (TOOL.id === id) return; TOOL.id = id; if (id === 'meter' || id === 'lamp') { if (!TOOL.black) TOOL.black = POINTS[2]; UI.sel = null; UI.lead = 'red'; tuck(); } if (id === 'torque' && UI.assist && UI.sel) { const f = UI.sel.f.find(q => q.tq); if (f) TOOL.nm = f.tq; } sfx('clink'); }
const noise = f => { const t = f.type.replace(/\d+/, ''); sfx(/^(h|n|plugs|pipe)$/.test(t) ? 'ratchet' : /^(ph|fl|cl|wing)$/.test(t) ? 'screw' : 'snap'); };
async function bolt(f, want) {
  if (UI.assist && TOOL.id !== f.tool && !(TOOL.id === 'torque' && want !== 0 && f.tq && f.st >= 2)) { TOOL.id = f.tool; drawRoll(); } const was = f.st, tight = TOOL.id === 'torque'; if (want === undefined && !tight) want = f.st >= 2 ? 0 : 2; if (!turn(f, tight ? undefined : want)) return false;
  if (tight) { holdOn(f); await tween(0.42, k => { HELD.rotation_ = 0.5 * Math.sin(k * 1.6); spin(f, HELD.rotation_); }); sfx('torque'); HELD.visible = false; return true; } if (f.st === was) return true;
  noise(f); holdOn(f); const up = was < 2 ? 1 : 0, lift_ = 0.018, T = /^(sp|push|trim|plug|pin)$/.test(f.type.replace(/\d+/, '')) ? 0.16 : 0.30; await tween(T, k => { const u = up ? 1 - k : k; f.g.visible = true; f.g.position.copy(f.pos).addScaledVector(f.dir, u * lift_); f.g.quaternion.setFromUnitVectors(UP, f.dir).multiply(new THREE.Quaternion().setFromAxisAngle(UP, u * 9)); spin(f, u * 9, u * lift_); });
  HELD.visible = false; f.g.quaternion.setFromUnitVectors(UP, f.dir); showPart(f.part); cull(); if (want === 0) sfx('clink'); return true;
}
/* put the tool in your hand onto a bolt */
const tq_ = new THREE.Quaternion(), tq2 = new THREE.Quaternion();
function holdOn(f, still) { if (TOOL.id === 'hand' || !TURNS.test(TOOL.id)) { HELD.visible = false; return; } holdModel(TOOL.id); HELD.visible = true; const n = f.dir.clone(); f.g.parent.getWorldQuaternion(tq_); n.applyQuaternion(tq_); HELD.userData.q = new THREE.Quaternion().setFromUnitVectors(UP, n); const side = V3(0, 0, 0).copy(camera.position).sub(f.g.getWorldPosition(V3(0, 0, 0))), inv = HELD.userData.q.clone().invert(); side.add(V3(0, 0.5, 0)).applyQuaternion(inv); HELD.userData.a = Math.atan2(-side.z, side.x) + 0.5; spin(f, 0, 0); }
function spin(f, a, out) { if (!HELD.visible) return; f.g.parent.localToWorld(HELD.position.copy(f.pos).addScaledVector(f.dir, out || 0)); HELD.quaternion.copy(HELD.userData.q).multiply(tq2.setFromAxisAngle(UP, HELD.userData.a + (/^(s\d|torque|plug|pliers|strap)/.test(TOOL.id) ? ((a % 1.5) + 1.5) % 1.5 * 0.7 : a))); }
const undoAll = p => { queue(async () => { for (const f of p.f) if (f.st > 0 && !BARE[f.type] && !(await bolt(f, 0))) break; }); };
const doUpAll = p => { queue(async () => { for (const f of p.f) if (f.st < 2 && !BARE[f.type]) { if (TOOL.id === 'torque' && !UI.assist) { say('Run them down with a spanner first.', 'no'); break; } if (TOOL.id === 'torque') TOOL.id = f.tool; if (!(await bolt(f, 2))) break; } }); };
const torqueAll = p => { queue(async () => { if (UI.assist) { TOOL.id = 'torque'; TOOL.nm = p.f.find(f => f.tq).tq; drawRoll(); } else if (TOOL.id !== 'torque') { say('That wants the torque wrench.', 'no'); return; } for (const f of p.f) if (f.tq && f.st === 2 && !(await bolt(f))) break; }); };
function applyTool(p) { const T = TOOL.id, k = JOB.slips.length; if (useOn(p)) { if (JOB.slips.length === k) sfx(JUG[T] ? 'pour' : T === 'brush' ? 'brush' : T === 'bleed' ? 'pour' : T === 'tyre' ? 'steam' : 'tick'); delete UI.saw[p.id]; } }

/* ---------- the bench ---------- */
const BEN = {}; const ROWS = [[0.92, -3.13, -0.44, 0.60], [0.92, -2.93, -1.60, 2.40], [0, -2.32, -0.35, 3.3], [0, -2.40, -3.2, -0.85], [0, 1.9, 1.2, 3.6], [0, 2.7, -1.2, 1.6]], TAKEN = ROWS.map(() => []);
function shape(o, mat) { const c = o.isMesh ? new THREE.Mesh(mat ? o.geometry : o.geometry.userData.bare || o.geometry, mat || o.userData.base || o.material) : new THREE.Group(); c.position.copy(o.position); c.quaternion.copy(o.quaternion); c.scale.copy(o.scale); c.visible = o.visible; if (o.isMesh) { c.castShadow = !mat && o.castShadow; c.receiveShadow = !mat; c.renderOrder = o.renderOrder; } o.children.forEach(k => { if (!k.isSprite) c.add(shape(k, mat)); }); return c; }
/* a spark plug's hexagon is the bolt that holds it, so it comes along with the plug */
const bare = p => { const g = shape(p.grp); p.f.forEach(f => { if (f.type === 'plugs') { const h = shape(f.g); h.position.copy(f.pos).sub(p.home); h.visible = true; g.add(h); } }); g.position.set(0, 0, 0); g.quaternion.identity(); g.visible = true; return g; };
function benchAdd(p) {
  const g = new THREE.Group(), s = bare(p); g.add(s); const b = new THREE.Box3().setFromObject(s), z = b.getSize(V3(0, 0, 0)), q = new THREE.Quaternion(), m = Math.min(z.x, z.y, z.z); if (m === z.x && z.x < z.y * 0.7) q.setFromAxisAngle(AXIS.z, Math.PI / 2); else if (m === z.z && z.z < z.y * 0.7) q.setFromAxisAngle(AXIS.x, -Math.PI / 2); g.quaternion.copy(q); const w = new THREE.Box3().setFromObject(g), sz = w.getSize(V3(0, 0, 0)), c = w.getCenter(V3(0, 0, 0)); if (sz.x < sz.z * 0.8 && sz.z > 0.18) { g.quaternion.premultiply(new THREE.Quaternion().setFromAxisAngle(UP, Math.PI / 2)); w.setFromObject(g); w.getSize(sz); w.getCenter(c); }
  const big = Math.max(sz.x, sz.z) > 0.52 || sz.y > 0.4, W = sz.x + 0.035; let spot = null; for (let r = big ? 2 : 0; r < ROWS.length && !spot; r++) { const R = ROWS[r]; let x = R[2]; const L = TAKEN[r].slice().sort((a, b) => a[0] - b[0]); for (const t of L) { if (x + W <= t[0]) break; x = Math.max(x, t[1]); } if (x + W <= R[3] + (r > 3 ? 1 : 0)) { spot = [r, x]; } if (!big && r === 1 && !spot) r = 1; } if (!spot) spot = [5, -1 + Math.random() * 2]; const R = ROWS[spot[0]], u = [spot[1], spot[1] + W, p.id]; TAKEN[spot[0]].push(u); g.position.set(spot[1] + W / 2 - c.x, R[0] - w.min.y + 0.002, R[1] - c.z); g.userData.rest = [g.position.clone(), g.quaternion.clone()]; g.traverse(o => { if (o.isMesh) o.userData.bench = p.id; }); scene.add(g); return BEN[p.id] = { g, cond: p.cond, row: spot[0], u };
}
function benchDrop(id) { const b = BEN[id]; if (!b) return; scene.remove(b.g); TAKEN[b.row].splice(TAKEN[b.row].indexOf(b.u), 1); delete BEN[id]; }
function benchSync(all) { if (all) Object.keys(BEN).forEach(benchDrop); ORDER.forEach(id => { const p = PARTS[id], b = BEN[id]; if (!p.on && !b) benchAdd(p); else if (p.on && b && !p.flying) benchDrop(id); else if (b && b.cond !== p.cond) { b.cond = p.cond; b.g.remove(b.g.children[0]); const s = bare(p); s.traverse(o => { if (o.isMesh) o.userData.bench = id; }); b.g.add(s); } }); }
async function fly(p, away) {
  const b = BEN[p.id] || benchAdd(p), g = b.g, A = V3(0, 0, 0), Q = new THREE.Quaternion(), rest = g.userData.rest, look_ = UI.place !== 'bench'; p.root.updateWorldMatrix(true, false); p.root.localToWorld(A.copy(p.home)); p.root.getWorldQuaternion(Q); p.flying = true; cull(); const mid = A.clone().lerp(camera.position, 0.45); mid.y = Math.max(mid.y, A.y + 0.05);
  await tween(away ? 0.62 : 0.5, k => { const u = ease(away ? k : 1 - k), a = V3(0, 0, 0).lerpVectors(A, mid, u), c = V3(0, 0, 0).lerpVectors(mid, look_ ? mid.clone().add(V3(0, -0.6, 0)) : rest[0], u); g.position.lerpVectors(a, c, u); g.quaternion.copy(Q).slerp(rest[1], u); }); p.flying = false; if (away) { g.position.copy(rest[0]); g.quaternion.copy(rest[1]); } else benchDrop(p.id); cull();
}
const takeOff = p => queue(async () => { if (UI.assist && p.f.some(f => f.type === 'spin' && f.st > 0)) TOOL.id = 'strap'; if (!take(p)) return; delete UI.saw[p.id]; sfx('off'); await fly(p, true); if (/^w[FR][RL]$|^drum|^muffler|^radiator$|^battery$/.test(p.id)) sfx('clunk'); });
const putOn = p => queue(async () => { if (UI.place === 'bench') { goPart(p, true); await tween(0.5, () => { }); } if (!fit(p)) return; delete UI.saw[p.id]; await fly(p, false); sfx('on'); });
/* a turntable picture of a part on the bench */
const TT = { sc: null };
function partPic(p) {
  const c = $('pic'); if (!c) return; if (!TT.sc) { TT.sc = new THREE.Scene(); TT.sc.environment = scene.environment; const d = new THREE.DirectionalLight(0xfff0d8, 5); d.position.set(-1.2, 2, 1.6); TT.sc.add(d); TT.cam = new THREE.PerspectiveCamera(24, 1, 0.01, 20); TT.g = new THREE.Group(); TT.sc.add(TT.g); }
  const w = c.width, h = c.height, key = p.id + p.cond; if (TT.key !== key) { TT.key = key; while (TT.g.children.length) TT.g.remove(TT.g.children[0]); const s = bare(p), b = new THREE.Box3().setFromObject(s), m = b.getCenter(V3(0, 0, 0)); s.position.sub(m); TT.r = Math.max(b.getSize(V3(0, 0, 0)).length() / 2, 0.01); TT.g.add(s); UI.yaw = 0.6; UI.tilt = 0.45; }
  if (!TT.rt || TT.rt.width !== w || TT.rt.height !== h) { if (TT.rt) TT.rt.dispose(); TT.rt = new THREE.WebGLRenderTarget(w, h); TT.buf = new Uint8Array(w * h * 4); } TT.g.rotation.set(UI.tilt, UI.yaw, 0); TT.cam.aspect = w / h; const d = TT.r / Math.sin(0.2094) * 0.86; TT.cam.near = d * 0.05; TT.cam.far = d * 4; TT.cam.updateProjectionMatrix(); TT.cam.position.set(0, 0, d); TT.cam.lookAt(0, 0, 0);
  const ca = new THREE.Color(), al = renderer.getClearAlpha(); renderer.getClearColor(ca); renderer.setClearColor(0, 0); FRAME.photo(TT.sc, TT.cam, TT.rt); renderer.readRenderTargetPixels(TT.rt, 0, 0, w, h, TT.buf); renderer.setClearColor(ca, al); const g = c.getContext('2d'), im = g.createImageData(w, h); for (let y = 0; y < h; y++) im.data.set(TT.buf.subarray((h - 1 - y) * w * 4, (h - y) * w * 4), y * w * 4); g.putImageData(im, 0, 0);
}
{ let at = null; document.addEventListener('pointerdown', e => { if (e.target.id === 'pic') { at = [e.clientX, e.clientY]; e.target.setPointerCapture(e.pointerId); } }); document.addEventListener('pointermove', e => { if (!at || !UI.sel) return; UI.yaw += (e.clientX - at[0]) * 0.012; UI.tilt = clamp(UI.tilt + (e.clientY - at[1]) * 0.012, -1.5, 1.5); at = [e.clientX, e.clientY]; if (!TT.wait) { TT.wait = 1; requestAnimationFrame(() => { TT.wait = 0; if (UI.sel) partPic(UI.sel); }); } }); addEventListener('pointerup', () => { at = null; }); }

/* ---------- what is worth drawing from here ---------- */
let shadows = 3, due = 3; const shade = n => { shadows = Math.max(shadows, n); }, wake = () => { due = Math.max(due, 2); }; let PICK = [], SHELL = [];
function zoneOn(z) {
  const k = UI.place, up = LIFT.h > 0.04 || S.up; if (z[0] === 'w') return !/^(seat|dash|cabin|boot|doorR|doorL)$/.test(k); if (z === 'bay') return HINGE.bonnet.k > 0.01 || HINGE.bonnet.to > 0 || k === 'under' || (k[0] === 'w' && k[1] === 'F'); if (z === 'front') return !/^(seat|dash|tail|boot)$/.test(k); if (z === 'under') return up || k[0] === 'w' || k === 'bay' || k === 'under' || k === 'tail'; if (z === 'boot') return HINGE.boot.k > 0.01 || HINGE.boot.to > 0; return !/^(under|tail|bay|boot)$/.test(k) || k === 'boot' && z === 'cabin';
}
function cull() {
  const Z = PLACES[UI.place].z, work = z => Z.includes(z) || (UI.place === 'under' && /^wF/.test(z)) || (UI.place === 'tail' && /^wR/.test(z)) || (UI.place === 'cabin' && z === 'dash'); PICK = []; const al = { tailpipe: 1, frontArms: 1, tank: 1, diff: 1, sump: 1 };
  ORDER.forEach(id => { const p = PARTS[id], z = zoneOn(p.z) || al[id], v = p.on && !p.flying && !(p.hide && p.hide()) && z; p.grp.visible = !!v; const w = work(p.z); if (v && w) p.grp.traverse(m => { if (m.isMesh && m.visible) PICK.push(m); }); p.f.forEach(f => { f.g.visible = !!(v && f.st > 0 && !f.hidden && (w || (UI.place === 'shed' && z && p.z[0] === 'w'))); }); });
  for (const id in BEN) BEN[id].g.traverse(m => { if (m.isMesh) PICK.push(m); }); shade(2);
}
/* everything of the bodywork that is solid: what you cannot see through */
{ const walk = o => { if (o.userData.part || o.userData.fast) return; if (o.isMesh && !o.material.transparent) SHELL.push(o); o.children.forEach(walk); }; walk(CAR); }

/* ---------- pointing at things ---------- */
const RAY = new THREE.Raycaster(), NDC = new THREE.Vector2(), PT = V3(0, 0, 0), PT2 = V3(0, 0, 0);
const ray = (x, y) => { NDC.set(x / innerWidth * 2 - 1, 1 - y / innerHeight * 2); RAY.setFromCamera(NDC, camera); RAY.near = 0; RAY.far = 30; };
const partFrom = o => { while (o) { if (o.userData.bench) return PARTS[o.userData.bench]; if (o.userData.part) return o.userData.part; o = o.parent; } return null; };
function shown(o) { while (o) { if (!o.visible) return false; o = o.parent; } return true; }
/* the thin pillars round the cabin should not stop you picking what is behind them */
const met = q => { if (!shown(q.object)) return false; if (!q.object.userData.shell) return true; q.object.worldToLocal(PT2.copy(q.point)); return !(PT2.y > 0.92 && PT2.x > -1.48 && PT2.x < 0.95); };
function hitPart(x, y) { ray(x, y); const h = RAY.intersectObjects(PICK, false).find(q => shown(q.object)); if (!h) return null; RAY.far = h.distance - 0.015; if (RAY.far > 0) { if (RAY.intersectObjects(SHELL, false).some(met)) return null; } return { p: partFrom(h.object), d: h.distance }; }
const project = (v, o) => { o.copy(v).project(camera); return o.z > 1 ? null : [(o.x + 1) / 2 * innerWidth, (1 - o.y) / 2 * innerHeight]; };
function hitBolt(x, y, tol) {
  let best = null, bd = tol; for (const f of FAST) { if (!f.g.visible || BARE[f.type]) continue; f.g.getWorldPosition(PT); const w = PT.distanceTo(camera.position), s = project(PT, PT); if (!s) continue; const d = Math.hypot(s[0] - x, s[1] - y), r = Math.max(tol, 0.011 / w * innerHeight); if (d < r && d - w * 0 < Math.max(bd, r === tol ? bd : r)) { if (best && d >= best.d) continue; best = { f, d, w, s }; bd = d; } }
  if (!best) return null; if (best.f.part === UI.sel) return best.f; ray(best.s[0], best.s[1]); RAY.far = best.w - 0.022; const h = RAY.far > 0 && RAY.intersectObjects(PICK, false).find(q => shown(q.object)); return h ? null : best.f;
}
const pointHere = q => q.p.on && !blockers(q.p).length && PLACES[UI.place].z.includes(q.z) && (placeOf(q.p) === UI.place || UI.place === 'seat' || UI.place === 'under') && !(q.p.up && !S.up);
let DOTS = [];
function drawDots() { const on = !UI.sel && (TOOL.id === 'meter' || TOOL.id === 'lamp') && UI.on, L = on ? POINTS.filter(pointHere) : [], box = $('points'); if (L.length !== DOTS.length || L.some((q, i) => DOTS[i].q !== q)) { box.innerHTML = ''; DOTS = L.map(q => { const b = document.createElement('b'); box.appendChild(b); return { q, b }; }); } DOTS.forEach(d => { d.b.className = d.q === TOOL.red ? 'red' : d.q === TOOL.black ? 'black' : ''; }); }
function stepDots() { DOTS.forEach(d => { const s = project(pointPos(d.q, PT), PT); d.b.style.transform = s ? 'translate(' + s[0].toFixed(1) + 'px,' + s[1].toFixed(1) + 'px)' : 'translate(-99px,-99px)'; d.x = s ? s[0] : -99; d.y = s ? s[1] : -99; }); }
function probe(q) { TOOL[UI.lead] = q; if (UI.lead === 'black') UI.lead = 'red'; MET.v = 0; sfx('tick'); JOB.t += 0.2; }
/* things in the shed itself that can be pressed */
const box3 = (x, y, z, w, h, d) => new THREE.Box3(V3(x - w / 2, y - h / 2, z - d / 2), V3(x + w / 2, y + h / 2, z + d / 2));
const HOT = [{ b: box3(SHED.radio[0], 1.10, SHED.radio[2] - 0.05, 1.2, 0.42, 0.4), t: () => MUSIC.playing ? 'Stop the music' : 'Put a tape on', f: () => ACT.play({}) }, { b: box3(-0.62, 1.35, 1.75, 0.34, 0.42, 0.26), t: () => S.up ? 'Lower the car' : 'Raise the car', f: () => hoist(S.up ? 0 : 1) }, { b: box3(-2.95, 1.45, -3.40, 0.3, 0.36, 0.25), t: () => 'Ring the owner', f: () => note(JOB.open ? 'It rings out. They will be at the pub.' : 'Merv answers. He is standing next to you.', 'info') }];
const AREA = [['bonnet', 'bay', 'Open the bonnet'], ['boot', 'boot', 'Open the boot'], ['doorR', 'seat', 'Get in and drive'], ['doorL', 'cabin', 'Look inside']];
function hitShed(x, y) {
  ray(x, y); for (const h of HOT) if (RAY.ray.intersectsBox(h.b)) return h; const t = RAY.intersectObjects(TG.children, true).find(q => q.object.userData.tool); if (t) return { t: () => 'Take the ' + toolOf(t.object.userData.tool).n.toLowerCase(), f: () => pickTool(t.object.userData.tool) }; if (UI.place !== 'shed') return null; const s = RAY.intersectObjects(SHELL.concat(PICK), false).find(met); if (!s) return null; const p = partFrom(s.object); if (p && p.z[0] === 'w') return { t: () => p.n, f: () => goTo(p.z) }; if (p) return { t: () => 'Look at the front', f: () => goTo('front') };
  let o = s.object; while (o) { for (const a of AREA) if (HINGE[a[0]].inner === o || HINGE[a[0]].g === o) return { t: () => a[2], f: () => goTo(a[1]) }; o = o.parent; } const l = lift.worldToLocal(s.point.clone()); const a = l.x > 1.95 ? ['front', 'Look at the front'] : l.x > 0.85 && l.y > 0.66 ? ['bay', 'Open the bonnet'] : l.x < -1.45 ? ['boot', 'Open the boot'] : l.y < 0.3 ? [l.x > 0 ? 'under' : 'tail', 'Get underneath'] : l.z > 0 ? ['seat', 'Get in and drive'] : ['cabin', 'Look inside']; return { t: () => a[1], f: () => goTo(a[0]) };
}
let hot = null; const shine = (o, on) => { if (!o) return; const L = o.grp ? o.grp.children : o.g.children; L.forEach(m => { const k = m.userData.mat; if (k && !m.userData.own) m.material = on ? HI[k] : m.userData.base || MAT[k]; }); };
function hoverOff() { if (hot) { shine(hot, false); hot = null; } if (!jobs) HELD.visible = false; $('tip').classList.remove('on'); canvas.classList.remove('hot'); }
function tip(t, x, y) { const e = $('tip'); e.innerHTML = t; e.classList.add('on'); const w = e.offsetWidth; e.style.transform = 'translate(' + clamp(x + 16, 6, innerWidth - w - 6) + 'px,' + Math.max(6, y - 38) + 'px)'; canvas.classList.add('hot'); }
const BOLTSAY = ['out', 'started by hand', 'done up', 'torqued'];
function hover(x, y) {
  if (jobs) return; const metering = TOOL.id === 'meter' || TOOL.id === 'lamp'; if (metering && DOTS.length) { hoverOff(); const d = nearDot(x, y, 18); if (d) tip(esc(d.q.n), x, y); return; }
  const f = TURNS.test(TOOL.id) ? hitBolt(x, y, 13) : null; if (f) { if (hot !== f) { hoverOff(); hot = f; shine(f, true); } if (TOOL.id === f.tool || (TOOL.id === 'torque' && f.tq)) holdOn(f, true); tip('<b>' + esc(f.words) + '</b>, ' + BOLTSAY[f.st] + (f.tq ? (f.st === 3 ? ' to ' + f.got : '. Book: ' + f.tq) + ' Nm' : ''), x, y); return; }
  if (UI.place !== 'shed') { const h = hitPart(x, y); if (h && h.p) { if (hot !== h.p) { hoverOff(); hot = h.p; shine(h.p, true); } HELD.visible = false; tip(esc(h.p.n), x, y); return; } } hoverOff(); if (UI.place === 'shed' || UI.place === 'bench') { const h = hitShed(x, y); if (h) tip(esc(h.t()), x, y); }
}
const nearDot = (x, y, r) => { let b = null, m = r; DOTS.forEach(d => { const k = Math.hypot(d.x - x, d.y - y); if (k < m) { m = k; b = d; } }); return b; };
function press(x, y, touch) {
  hoverOff(); if (TOOL.id === 'meter' || TOOL.id === 'lamp') { const d = nearDot(x, y, touch ? 30 : 20); if (d) { probe(d.q); refresh(); return; } if (DOTS.length) return; } const f = TURNS.test(TOOL.id) ? hitBolt(x, y, touch ? 21 : 14) : null; if (f) { UI.sel = f.part; drawCard(); queue(() => bolt(f)); return; }
  if (UI.place !== 'shed') { const h = hitPart(x, y); if (h && h.p) { const p = h.p; UI.sel = p; tuck(); if (FITS[TOOL.id] && FITS[TOOL.id](p)) applyTool(p); refresh(); return; } } if (UI.place === 'shed' || UI.place === 'bench') { const h = hitShed(x, y); if (h) { h.f(); refresh(); return; } } UI.sel = null; UI.open = false; refresh();
}
/* ---------- fingers and mice ---------- */
const FINGERS = new Map();
{
  const P = FINGERS; let start = null, moved = 0, pinch = 0, lastTap = 0, mid = null; const orbit = (dx, dy) => { CAM.go = null; CAM.drift = false; const s = CAM.look ? -0.0032 * CAM.fov / 58 : 0.0056; CAM.yaw += dx * s; CAM.pitch = clamp(CAM.pitch + dy * s, CAM.look ? -0.9 : PLACES[UI.place].world ? -1.35 : -0.35, CAM.look ? 1.0 : 1.45); }, pan = (dx, dy) => { if (CAM.look) return; CAM.go = null; const k = CAM.dist * 0.0012 * (CAM.fov / 46), e = camera.matrixWorld.elements; CAM.at.x -= (e[0] * dx - e[4] * dy) * k; CAM.at.y = clamp(CAM.at.y - (e[1] * dx - e[5] * dy) * k, 0.05, 2.6); CAM.at.z -= (e[2] * dx - e[6] * dy) * k; };
  const zoom = f => { CAM.go = null; CAM.drift = false; if (CAM.look) CAM.fov = clamp(CAM.fov * f, 18, 68); else CAM.dist = clamp(CAM.dist * f, 0.22, PLACES[UI.place].max || 3.2); };
  canvas.addEventListener('pointerdown', e => { if (!UI.on) return; canvas.setPointerCapture(e.pointerId); P.set(e.pointerId, [e.clientX, e.clientY]); start = [e.clientX, e.clientY]; if (P.size === 1) moved = 0; else moved = 99; pinch = 0; mid = null; });
  canvas.addEventListener('pointermove', e => { if (!UI.on) return; const o = P.get(e.pointerId); if (!o) { if (e.pointerType === 'mouse') MOUSE = [e.clientX, e.clientY]; return; } const dx = e.clientX - o[0], dy = e.clientY - o[1]; P.set(e.pointerId, [e.clientX, e.clientY]); if (P.size === 1) { moved = Math.max(moved, Math.hypot(e.clientX - start[0], e.clientY - start[1])); if (moved > 7) { hoverOff(); MOUSE = null; canvas.classList.add('drag'); if (e.buttons & 6 || e.shiftKey) pan(dx, dy); else orbit(dx, dy); } } else { const [a, b] = [...P.values()], d = Math.hypot(a[0] - b[0], a[1] - b[1]), m = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]; if (pinch) { zoom(pinch / d); pan(m[0] - mid[0], m[1] - mid[1]); } pinch = d; mid = m; } });
  const end = e => { if (!P.delete(e.pointerId)) return; canvas.classList.remove('drag'); pinch = 0; mid = null; if (e.type === 'pointerup' && moved <= 7 && !P.size && e.button === 0) { const now = performance.now(); if (now - lastTap < 330 && UI.sel && UI.place !== 'shed') goPart(UI.sel); else press(e.clientX, e.clientY, e.pointerType !== 'mouse'); lastTap = now; } }; canvas.addEventListener('pointerup', end); canvas.addEventListener('pointercancel', end); canvas.addEventListener('pointerleave', () => { MOUSE = null; hoverOff(); });
  canvas.addEventListener('wheel', e => { if (!UI.on) return; e.preventDefault(); zoom(Math.exp(clamp(e.deltaY, -120, 120) * 0.0016)); }, { passive: false });
  canvas.addEventListener('keydown', e => { const k = { ArrowLeft: [-24, 0], ArrowRight: [24, 0], ArrowUp: [0, -24], ArrowDown: [0, 24] }[e.key]; if (k) { e.preventDefault(); orbit(k[0], k[1]); } else if (e.key === '+' || e.key === '=') zoom(0.88); else if (e.key === '-') zoom(1.14); });
}
let MOUSE = null, lastMouse = '';

/* ---------- the part you have picked: a ghost of it where it belongs, or its shape seen through whatever is in front ---------- */
const XRAY = new THREE.MeshBasicMaterial({ color: COL('#ffc95e'), transparent: true, opacity: 0.42, depthWrite: false, depthFunc: THREE.GreaterDepth, side: THREE.FrontSide });
/* measured from a little in front of itself, so that a part does not shine through its own front */
const NEARER = { value: 0.05 }; XRAY.onBeforeCompile = sh => { sh.uniforms.nearer = NEARER; sh.vertexShader = 'uniform float nearer;\n' + sh.vertexShader.replace('#include <project_vertex>', '#include <project_vertex>\n vec4 qq = projectionMatrix * vec4(mvPosition.xyz * (1.0 - nearer / length(mvPosition.xyz)), 1.0); gl_Position.z = qq.z / qq.w * gl_Position.w;'); };
const GH = []; let ghostId = '';
function drawGhost() {
  const p = UI.sel, id = p && (!p.on || !p.fixed) ? p.id + p.on + p.f.map(f => f.st > 0 ? 1 : 0).join('') : ''; if (id === ghostId) return; GH.forEach(g => g.parent.remove(g)); GH.length = 0; ghostId = id; if (!id) return; const add = (o, at, mat) => { const g = shape(o, mat); g.visible = true; g.position.copy(at); g.traverse(m => { m.renderOrder = 9; }); p.root.add(g); GH.push(g); };
  if (!p.on) { if (UI.place !== 'bench') add(p.grp, p.home, GHOST); return; } NEARER.value = clamp(p.size * 0.42, 0.012, 0.34); add(p.grp, p.grp.position, XRAY); p.f.forEach(f => { if (f.st > 0 && !BARE[f.type] && !f.hidden) add(f.g, f.g.position, XRAY); });
}
let drawnOnce = false;
function refresh() { benchSync(); cull(); drawGhost(); drawAll(); drawDots(); frameShift(); drawnOnce = true; shade(3); }

/* ---------- the engine telling you off ---------- */
let rolling = 0, wasRun = false, lowT = 0;
notify = (k) => { if (k === 'seize') slip('It tightens up, shrieks, and stops. There was no oil in it.', 30); else if (k === 'cooked') slip('Steam, a smell of hot paint, and a noise you will remember. You have cooked it.', 25); refresh(); };
function watch(dt) {
  if (S.run && GEARS[S.gear] && !S.hand && S.brake < 0.1 && LIFT.h < 0.02 && !S.up) { rolling += dt; if (rolling > 1.2) { rolling = 0; S.key = 0; S.gear = 'P'; S.hand = 1; slip('It was in gear with no brake on. It creeps forward and leans on the drawers. You turn it off.', 8); sfx('knock'); refresh(); } } else rolling = 0;
  if (S.blew) { S.blew = null; sfx('zap'); say('Fft. Something under the dash has let go.', 'bad'); refresh(); } if (wasRun !== S.run) { wasRun = S.run; drawCard(); }
  const duck = S.run || (TOOL.id === 'steth' && UI.sel) ? 0.45 : 1, m = MUSIC.el; if (m) { const v = SND.muted ? 0 : SND.mus * duck; if (Math.abs(m.volume - v) > 0.005) m.volume = clamp(m.volume + clamp(v - m.volume, -dt * 0.8, dt * 0.8), 0, 1); }
}

/* ---------- the loop ---------- */
/* one number for everything in the picture that is not in the weld; while it stays the same there is nothing to draw again */
function glance() {
  let h = 7; const add = x => { h = Math.imul(h ^ (x * 16384 | 0), 16777619); }, e = camera.matrixWorld.elements, q = camera.projectionMatrix.elements; for (let i = 0; i < 16; i++) { add(e[i] * 8); add(q[i] * 8); }
  const look = o => { if (!o.visible) return; if (o.isLight) { add(o.intensity); return; } const m = o.material; if (m && o.layers.mask === 1) { add(o.id); const w = o.matrixWorld.elements; for (let i = 0; i < 15; i++) add(w[i] * 0.25); add(m.id); add(m.opacity); if (m.emissive) add(m.emissive.r + m.emissive.g * 3 + m.emissive.b * 7); if (m.map) add(m.map.version + m.map.id); if (m.emissiveMap) add(m.emissiveMap.version); } const c = o.children; for (let i = 0; i < c.length; i++) look(c[i]); }; look(scene); return h;
}
/* too slow? draw fewer pixels; if that does not help, the pixels were not to blame, so go back */
function pace(raw) {
  VIEW.sum += raw * 1000; if (++VIEW.n < 24) return; const ms = VIEW.sum / VIEW.n, was = VIEW.was; VIEW.n = VIEW.sum = 0; if (VIEW.done) return;
  if (was) { VIEW.was = null; if (ms > was.ms * 0.93) { VIEW.pr = was.pr; VIEW.done = true; sharp(VIEW.pr); return; } }
  if (ms > 23 && VIEW.pr > VIEW.low) { VIEW.was = { ms, pr: VIEW.pr }; VIEW.good = 0; VIEW.fell = true; VIEW.pr = Math.max(VIEW.low, VIEW.pr * 0.82); sharp(VIEW.pr); } else if (ms < 17.5 && VIEW.pr < VIEW.max && !VIEW.fell && ++VIEW.good > 3) { VIEW.good = 0; VIEW.pr = Math.min(VIEW.max, VIEW.pr * 1.2); sharp(VIEW.pr); }
}
const LOOP = { rest: 0, look: 0, tick: 0, ran: false };
let last = 0, T0 = 0, uiT = 0;
function frame(now) {
  requestAnimationFrame(frame); const raw = Math.min(0.25, (now - last) / 1000 || 0.016), dt = Math.min(raw, 0.05); last = now; T0 += dt; LOOP.tick++; let busy = !!CAM.go || MOVES.length > 0 || FINGERS.size > 0; if (!waiting) stepCar(dt);
  if (stepHinges(raw)) { shade(3); GAPS.ask(); busy = true; if (!stepHinges.on) stepHinges.on = 1; } else if (stepHinges.on) { stepHinges.on = 0; cull(); } if (liveStep(dt, T0)) { shade(3); busy = true; } else if (frame.up !== LIFT.h) { frame.up = LIFT.h; cull(); GAPS.ask(); }
  stepMoves(raw); if (CAM.drift && !REDUCED) CAM.yaw += dt * 0.035 * Math.cos(T0 * 0.12); stepCam(raw); if (UI.on) { watch(dt); soundStep(UI.place); if (MOUSE && !CAM.go) { const k = MOUSE.join() + (CAM.yaw + CAM.dist).toFixed(4); if (k !== lastMouse) { lastMouse = k; hover(MOUSE[0], MOUSE[1]); } } }
  uiT += raw; if (uiT > 0.12) { uiT = 0; lampStep(); } if ($('meter')) meterStep(); const d = new Date(), mi = d.getMinutes(), hr = d.getHours() % 12 + mi / 60; SHED.clock[0].rotation.z = -hr / 12 * 6.283; SHED.clock[1].rotation.z = -mi / 60 * 6.283; if ((S.run || S.wip || S.rpm > 20) && LOOP.tick % (LITE ? 30 : 4) === 0) shade(1);
  /* dust and the lava lamp are in the air, not in the picture: they move over it while it stands still */
  const lazy = LOOP.tick % 2 === 1; if (!lazy) SHED.spin.forEach(f => f(T0));
  /* on a phone, what moves by itself is drawn on every second frame; what follows your finger, on every one */
  if (LITE && !busy && lazy) return; LIT.uRise.value = LIFT.h / LIFT.max; scene.updateMatrixWorld(); if (DOTS.length) stepDots(); const g = glance(), moved = keepWeld() || g !== LOOP.look; LOOP.look = g;
  const light = GAPS.step(LITE || VIEW.fell ? 2 : 8), news = moved || light || shadows > 0 || due > 0; if (frame.stop) return;
  if (!news) {
    LOOP.ran = false; if (document.hidden) return; if (++LOOP.rest === 14 && VIEW.now < VIEW.top) { sharp(VIEW.top); due = 0; FRAME.take(true); return; }
    if (!FRAME.take(false) && !lazy && !REDUCED) FRAME.finish(); return;
  }
  if (busy && LOOP.ran && LOOP.rest === 0) pace(raw); LOOP.rest = 0; LOOP.ran = true; if (due > 0) due--; sharp(VIEW.pr); if (shadows > 0) { shadows--; renderer.shadowMap.needsUpdate = true; } FRAME.take(true);
}
FRAME.mirrorOn = () => /^(shed|front|bench|w..)$/.test(UI.place);
document.addEventListener('visibilitychange', wake); 
/* the graphics card came back after dropping out: draw every picture, the reflections and the little screens afresh */
function afterReset() {
  PICTURES.concat(SG.PICTURES).forEach(t => t.redraw()); if (scene.environment) { FRAME.again(); makeReflections(); if (TT.sc) TT.sc.environment = scene.environment; GAPS.again(); }
  if (UI.sel) partPic(UI.sel); if ($('meter')) meterStep(true); shade(3); wake();
}
canvas.addEventListener('webglcontextrestored', afterReset);
addEventListener('resize', size); document.addEventListener('visibilitychange', () => { if (AC) document.hidden ? AC.suspend() : AC.resume(); });
(async () => {
  const say_ = (t, w) => { performance.mark(t); $('load').textContent = t; $('bar').style.width = w + '%'; return new Promise(r => setTimeout(r, 20)); }; const see = o => o.traverse(m => { if (m.isSprite || m.isPoints || m.isMesh && [].concat(m.material).some(q => q.transparent)) [].concat(m.material).forEach(q => { q.allowOverride = false; }); });
  try {
    await say_('Carrying in the bench', 91); await SHED.load(); await say_('Painting the signs', 93); CABIN.dress(); SHED.dress(); [GHOST, XRAY].forEach(m => { m.allowOverride = false; }); lightAll(scene); see(scene); await say_('Polishing the chrome', 95); makeReflections(); await say_('Laying out the tools', 97); toolPictures(96);
  } catch (e) { $('load').textContent = (e.message || 'Something would not load') + '. Check your connection and load the page again.'; throw e; }
  await say_('Letting in the light', 98); freshCar(); weld(); see(scene); scene.matrixWorldAutoUpdate = false; scene.updateMatrixWorld(); keepWeld(); cull(); scene.updateMatrixWorld(); GAPS.all(); aim(v3(PLACES.shed.eye), v3(PLACES.shed.at), false, true); cull(); drawAll(); drawRadio(); drawStart(); size(); requestAnimationFrame(t => { last = t; frame(t); }); window.ready = 1;
})();
