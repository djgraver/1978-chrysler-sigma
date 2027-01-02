/* What moves and glows. This file only shows what the wiring and the engine have already worked out. */
const LIFT = { h: 0, max: 1.65 }, LIVE = { spin: {}, gear: 0, v: 0 };
/* everything bolted to the engine shakes with it */
const ENG = new THREE.Group(); ENG.position.set(1.25, 0.45, 0); PG.add(ENG);
{
  const on = ['block', 'sump', 'sumpPlug', 'rocker', 'head', 'headGasket', 'bores', 'rockerCover', 'rockerGasket', 'oilCap', 'dipstick', 'acLid', 'airFilter', 'acBase', 'carb', 'idleJet', 'needle', 'accelPump', 'choke', 'fuelPump', 'distributor', 'points', 'condenser', 'rotor', 'distCap', 'lead1', 'lead2', 'lead3', 'lead4', 'plug1', 'plug2', 'plug3', 'plug4', 'thermoHsg', 'thermostat', 'fanBelt', 'fan', 'waterPump', 'crankPulley', 'alternator', 'heatShield', 'exMan', 'exGasket', 'oilSwitch', 'tempSender', 'gearbox', 'transPan', 'starter', 'oilFilter', 'inhibitor'];
  on.forEach(id => { const p = PARTS[id]; if (!p) return; p.shift = ENG.position.clone(); ENG.add(p.grp); p.home = p.home.clone().sub(ENG.position); p.grp.position.copy(p.home); p.f.forEach(f => { f.pos = f.pos.clone().sub(ENG.position); f.g.position.copy(f.pos); ENG.add(f.g); }); p.root = ENG; });
}
/* the wiper arms, gathered up from the shell so that they can sweep */
const WIPE = [];
{
  const arms = CAR.children.filter(m => m.isMesh && m.geometry.type === 'CylinderGeometry' && m.position.x > 0.5 && m.position.x < 1.2 && m.position.y > 0.82 && m.position.y < 1.12 && Math.abs(m.position.z) < 0.7); const n = V3(0.56, 0.83, 0);
  [[0.575, -0.03, 0.6], [-0.060, -0.66, -0.03]].forEach(([pz, lo, hi]) => { const mine = arms.filter(m => m.position.z > lo && m.position.z <= hi); if (mine.length < 3) return; const piv = mine.reduce((a, m) => Math.abs(m.position.z - pz) < Math.abs(a.position.z - pz) ? m : a, mine[0]).position.clone(), g = new THREE.Group(); g.position.copy(piv); CAR.add(g); mine.forEach(m => { m.position.sub(piv); g.add(m); }); WIPE.push({ g, n }); });
}
/* soft round glows for lamps, and a pool of light for the headlamps */
const GLOWS = {};
{
  const t = art(128, 128, (g) => { const r = g.createRadialGradient(64, 64, 2, 64, 64, 64); r.addColorStop(0, 'rgba(255,255,255,1)'); r.addColorStop(0.18, 'rgba(255,255,255,.62)'); r.addColorStop(0.5, 'rgba(255,255,255,.14)'); r.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = r; g.fillRect(0, 0, 128, 128); });
  /* the lens itself is bright enough for the camera to glow round it; this is only the last bit of glare */
  const flare = art(128, 128, (g) => { const r = g.createRadialGradient(64, 64, 2, 64, 64, 64); [[0, 1], [0.09, 0.46], [0.22, 0.15], [0.45, 0.035], [1, 0]].forEach(q => r.addColorStop(q[0], 'rgba(255,255,255,' + q[1] + ')')); g.fillStyle = r; g.fillRect(0, 0, 128, 128); });
  const mk = (id, c, s, p, k) => { const q = new THREE.Sprite(new THREE.SpriteMaterial({ map: flare, color: COL(c).multiplyScalar(k || 1), blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, opacity: 0, toneMapped: false })); q.scale.set(s[0], s[1], 1); q.position.set(p[0], p[1], p[2]); q.visible = false; q.raycast = () => { }; CAR.add(q); GLOWS[id] = q; };
  [['RO', 1, 1], ['RI', 1, 0], ['LO', -1, 1], ['LI', -1, 0]].forEach(([k, s, i]) => { const L = SG.LAMP[i]; mk('beam' + k, '#ffe9b8', [0.46, 0.46], [L.x + 0.035, SG.LAMP_Y, s * L.z]); });
  [['R', 1], ['L', -1]].forEach(([k, s]) => { mk('tail' + k, '#ff2410', [0.40, 0.18], [-2.085, 0.785, s * 0.56]); mk('stop' + k, '#ff2a12', [0.52, 0.30], [-2.09, 0.785, s * 0.56], 1.5); mk('indB' + k, '#ff8a1a', [0.34, 0.20], [-2.085, 0.722, s * 0.64], 1.5); mk('rev' + k, '#fff4dc', [0.24, 0.18], [-2.09, 0.722, s * 0.385], 1.5); mk('indF' + k, '#ff8a1a', [0.40, 0.24], [2.165, H0 + 0.205, s * 0.546], 2.5); });
  mk('plate', '#fff0cc', [0.40, 0.16], [-2.09, 0.76, 0]); mk('int', '#ffe2b0', [0.34, 0.34], [-0.10, 1.285, 0]); mk('lighter', '#ff5a1e', [0.05, 0.05], [0.546, 0.695, 0]);
  const pool = (z) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(1.9, 1.5), new THREE.MeshBasicMaterial({ map: t, color: COL('#ffe2a8'), blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, opacity: 0, toneMapped: false })); m.rotation.y = -Math.PI / 2; m.position.set(4.36, 0.62, z); m.visible = false; m.raycast = () => { }; scene.add(m); return m; }; GLOWS.poolR = pool(0.55); GLOWS.poolL = pool(-0.55);
}
/* the lenses at the back light up from inside: red on top, amber and clear below */
const REAR = {};
CAR.children.filter(m => m.isMesh && m.material.map && m.geometry.attributes.position.count === 44).forEach(m => {
  const b = new THREE.Box3().setFromBufferAttribute(m.geometry.attributes.position), c = b.getCenter(V3(0, 0, 0)); if (c.x > -2.0 || c.y < 0.69 || c.y > 0.82 || Math.abs(c.z) < 0.4) return; const sd = c.z > 0 ? 'R' : 'L';
  const own = (o, id) => { o.material = o.material.clone(); o.material.emissiveMap = o.material.map; o.material.emissive = new THREE.Color(0, 0, 0); o.material.color.setRGB(...{ red: [0.62, 0.34, 0.34], amber: [0.72, 0.52, 0.36], clear: [0.8, 0.8, 0.8] }[id]); REAR[id + sd] = o.material; };
  if (c.y > 0.748) { own(m, 'red'); return; }
  const I = m.geometry.index.array, P = m.geometry.attributes.position, A = [], B = []; for (let i = 0; i < I.length; i += 3) (Math.abs(P.getZ(I[i]) + P.getZ(I[i + 1]) + P.getZ(I[i + 2])) / 3 < 0.44 ? A : B).push(I[i], I[i + 1], I[i + 2]);
  const q = m.clone(); q.geometry = m.geometry.clone(); q.geometry.setIndex(A); m.geometry.setIndex(B); CAR.add(q); own(m, 'amber'); own(q, 'clear');
});
/* puddles on the floor, and smoke */
const PUD = {}, PUFFS = [];
{
  const blot = art(256, 256, g => { g.fillStyle = '#fff'; g.beginPath(); for (let i = 0; i <= 60; i++) { const a = i / 60 * 6.283, r = 88 + 18 * Math.sin(a * 3 + 1) + 11 * Math.sin(a * 5 + 2) + 6 * Math.sin(a * 9); g.lineTo(128 + r * Math.cos(a), 128 + r * Math.sin(a)); } g.fill(); [[40, 60, 10], [214, 180, 13], [200, 44, 7], [66, 218, 8]].forEach(q => { g.beginPath(); g.arc(q[0], q[1], q[2], 0, 7); g.fill(); }); });
  [['oil', '#0d0906', [1.50, 0.02]], ['cool', '#4fae5a', [1.72, -0.08]], ['atf', '#7d1410', [0.70, -0.06]], ['brkR', '#c9a65a', [-1.05, 0.66]], ['brkL', '#c9a65a', [-1.05, -0.66]], ['gear', '#4a4038', [0, 0]]].forEach(([k, c, p]) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshStandardMaterial({ color: COL(c), alphaMap: blot, transparent: true, opacity: 0.9, roughness: 0.06, metalness: 0.1, polygonOffset: true, polygonOffsetFactor: -4, depthWrite: false })); m.rotation.x = -Math.PI / 2; m.position.set(p[0], 0.006, p[1]); m.visible = false; m.scale.set(0.01, 0.01, 1); m.raycast = () => { }; scene.add(m); PUD[k] = m; });
  const s = art(64, 64, g => { const r = g.createRadialGradient(32, 32, 2, 32, 32, 32); r.addColorStop(0, 'rgba(255,255,255,.75)'); r.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = r; g.fillRect(0, 0, 64, 64); }); for (let i = 0; i < 26; i++) { const q = new THREE.Sprite(new THREE.SpriteMaterial({ map: s, transparent: true, depthWrite: false, opacity: 0 })); q.visible = false; q.raycast = () => { }; scene.add(q); PUFFS.push({ q, t: 9, v: V3(0, 0, 0), k: 1 }); }
}
function puff(p, v, col, k) { const u = PUFFS.reduce((a, b) => b.t > a.t ? b : a); u.t = 0; u.k = k; u.q.position.copy(p); u.v.copy(v); u.q.material.color.copy(COL(col)); u.q.visible = true; }
const PUDSIZE = {}; const leaks = () => ({ oil: con('sumpPlug') === 'weep' ? 0.32 : con('oilFilter') === 'leak' ? 0.75 : con('rockerGasket') === 'leak' ? 0.22 : 0, cool: ['topHose', 'botHose', 'waterPump', 'radiator', 'heaterHose'].some(k => /split|leak/.test(con(k))) ? 0.62 : 0, atf: con('transPan') === 'leak' ? 0.45 : 0, brkR: con('wheelCylR') === 'leak' ? 0.24 : 0, brkL: con('wheelCylL') === 'leak' ? 0.24 : 0 });
function puddles(now) { const L = leaks(); for (const k in L) { if (L[k]) PUDSIZE[k] = L[k]; const s = PUDSIZE[k] || 0, m = PUD[k]; m.visible = s > 0; if (s) { const t = now ? s : lerp(m.scale.x, s, 0.02); m.scale.set(t, t * 0.8, 1); } } }
const mop = () => { for (const k in PUDSIZE) PUDSIZE[k] = 0; for (const k in PUD) { PUD[k].visible = false; PUD[k].scale.set(0.01, 0.01, 1); } };
const setGlow = (id, v, k) => { const g = GLOWS[id]; g.visible = v > 0.015; g.material.opacity = clamp(v, 0, 1) * (k || 1); };
let smokeT = 0;
function liveStep(dt, t) {
  /* hoist */
  const want = S.up > 0.5 ? LIFT.max : 0; let moved = false; if (LIFT.h !== want) { LIFT.h += clamp(want - LIFT.h, -dt * 0.62, dt * 0.62); lift.position.y = LIFT.h; SHED.arms.position.y = SHED.arms.userData.y + LIFT.h; moved = true; } if (LIVE.hoist !== moved) { LIVE.hoist = moved; hoistSound(moved); }
  /* engine: a rocking motion that gets worse as cylinders drop out */
  const r = S.rpm; if (r > 20) { const rough = HEALTH ? 1 - HEALTH.avg : 0, mt = con('mountR') === 'broken' || con('mountL') === 'broken' ? 3 : 1, a = (S.run ? 0.0007 + rough * 0.0075 : 0.006) * mt; ENG.rotation.x = a * Math.sin(t * Math.max(r, 200) / 60 * 6.283 * 0.5) + (S.run && GEARS[S.gear] ? 0.010 * mt * Math.sign(GEARS[S.gear]) : 0); PARTS.fan.grp.rotation.x -= Math.min(r / 60 * 6.283 * dt, 1.1); } else ENG.rotation.x = 0;
  /* wheels on the hoist, driven or spun by hand */
  const drive = S.run && LIFT.h > 0.5 && GEARS[S.gear] && !S.hand && PARTS.tailshaft.on ? r / (GEARS[S.gear] * FINAL) / 60 * 6.283 * (S.brake > 0.1 ? 0 : 1) : 0; LIVE.v += (drive - LIVE.v) * clamp(dt * 2, 0, 1); if (Math.abs(LIVE.v) > 0.02) { ['wRR', 'wRL'].forEach(k => { PARTS[k].grp.rotation.z -= LIVE.v * dt; }); PARTS.tailshaft.grp.rotation.x -= LIVE.v * FINAL * dt; } for (const k in LIVE.spin) { const s = LIVE.spin[k]; PARTS[k].grp.rotation.z -= s * dt; LIVE.spin[k] *= Math.exp(-dt * (con('caliper' + k[2]) === 'seized' && k[1] === 'F' ? 9 : 0.7)); if (Math.abs(LIVE.spin[k]) < 0.05) delete LIVE.spin[k]; }
  S.speed = Math.abs(LIVE.v) * 0.286 * 3.6;
  /* lamps */
  const I = S.I, g = (k, R) => clamp(Math.pow(Math.abs(I[k] || 0) * R / 12.6, 1.8), 0, 1.4); ['RO', 'LO', 'RI', 'LI'].forEach(k => { const v = Math.max(g('dip' + k, 2.7), g('main' + k, 2.5)), p = PARTS['beam' + k]; setGlow('beam' + k, p.on ? v : 0, 0.95); if (p.lamp) { const e = Math.min(v, 1.2); p.lamp.emissive.setRGB(7.5 * e, 6.0 * e, 3.6 * e); } }); setGlow('poolR', Math.max(g('dipRO', 2.7), g('mainRO', 2.5)), 0.5); setGlow('poolL', Math.max(g('dipLO', 2.7), g('mainLO', 2.5)), 0.5);
  ['R', 'L'].forEach(k => { const e = (m, v, r, gr, b) => { if (m) m.emissive.setRGB(r * v, gr * v, b * v); }; e(REAR['red' + k], g('tail' + k, 29) * 0.16 + g('stop' + k, 6.9), 4, 0.12, 0.04); e(REAR['amber' + k], g('indB' + k, 6.9), 6, 3, 0.5); e(REAR['clear' + k], g('rev' + k, 6.9), 7, 6.3, 5); setGlow('tail' + k, g('tail' + k, 29), 0.42); setGlow('stop' + k, g('stop' + k, 6.9), 1); setGlow('indB' + k, g('indB' + k, 6.9), 0.95); setGlow('rev' + k, g('rev' + k, 6.9), 0.95); setGlow('indF' + k, PARTS['indF' + k].on ? g('indF' + k, 6.9) : 0, 0.95); }); setGlow('plate', g('plate', 29), 0.5); setGlow('int', g('int', 14), 0.8); setGlow('lighter', good('lighter') ? g('lighter', 1.4) : 0, 1);
  /* dials */
  if (DIAL.speed && PARTS.cluster.on) {
    const A = Math.PI, spd = good('speedoCable') && PARTS.speedoCable.on ? clamp((S.speed || 0) / 180, 0, 1) : 0, z = f => f; LIVE.sp = lerp(LIVE.sp || 0, spd, clamp(dt * 4, 0, 1)); DIAL.speed.rotation.x = z(-A * 0.75 + A * 1.5 * LIVE.sp); LIVE.fu = lerp(LIVE.fu === undefined ? -0.08 : LIVE.fu, gaugeFuel(), clamp(dt * 1.2, 0, 1)); LIVE.te = lerp(LIVE.te === undefined ? -0.06 : LIVE.te, gaugeTemp(), clamp(dt * 1.2, 0, 1)); DIAL.fuel.rotation.x = z(-A * 0.38 + A * 0.76 * LIVE.fu); DIAL.temp.rotation.x = z(A * 1.38 - A * 0.76 * LIVE.te);
    const d = new Date(), mi = (d.getMinutes() + d.getSeconds() / 60) / 60, live = Math.abs(I.clock || 0) > 0.01; if (live) { DIAL.min.rotation.x = z(mi * 6.283); DIAL.hour.rotation.x = z(((d.getHours() % 12) + mi) / 12 * 6.283); }
    const L = DIAL.lamp, on = (k, a) => { if (L['_' + k] !== a) { L['_' + k] = a; L[k](a); } }; on('oil', amp(I, 'lOil') > 0.09); on('chg', amp(I, 'lChg') > 0.09); on('brk', amp(I, 'lBrk') > 0.09); on('main', amp(I, 'tellMain') > 0.08); on('left', amp(I, 'tellL') > 0.05); on('right', amp(I, 'tellR') > 0.05); const dl = g('dash', 42); [DIAL.speedF, DIAL.fuelF, DIAL.clockF].forEach(m => { m.material.emissive.setRGB(0.9 * dl, 0.62 * dl, 0.28 * dl); }); const rl = amp(I, 'radio') > 0.3 ? 0.8 : 0; DIAL.radioM.emissive.setRGB(rl, rl * 0.75, rl * 0.35);
  }
  /* controls that move */
  WIPE.forEach(w => w.g.quaternion.setFromAxisAngle(w.n, good('wiperNut') ? -0.86 * (1 - Math.cos(S.wa)) : 0)); const hb = PARTS.hbLever; hb.grp.rotation.z = S.hand ? 0.20 + 0.02 * PARTS.hbCable.val.clicks : 0; const gl = PARTS.clutchlever, gi = ['P', 'R', 'N', 'D', '2', '1'].indexOf(S.gear); gl.grp.position.x = gl.home.x + 0.05 - gi * 0.020; PARTS.key.grp.rotation.x = -S.key * 0.45;
  /* smoke and steam */
  smokeT -= dt; if (smokeT < 0) { smokeT = 0.13; if (S.run && HEALTH) { const rich = HEALTH.m.rich > 0.5, white = con('headGasket') === 'blown', burn = con('rockerGasket') === 'leak' && S.T > 60, k = rich || white ? 1 : S.T < 45 ? 0.35 : 0; if (k) puff(V3(-1.68, 0.32 + LIFT.h, 0.50), V3(-0.55 - S.thr, 0.10, 0.05 * (Math.random() - 0.5)), rich ? '#1c1a18' : '#e9ecec', k); if (burn && Math.random() < 0.5) puff(V3(1.30, 0.62 + LIFT.h, 0.20), V3(0.02, 0.28, 0), '#9fb0bd', 0.4); } if (S.boil && S.T > 60) puff(V3(1.86, 0.80 + LIFT.h, -0.1 + Math.random() * 0.2), V3(0.12, 0.62, (Math.random() - 0.5) * 0.3), '#ffffff', 1); }
  PUFFS.forEach(u => { if (!u.q.visible) return; u.t += dt; const f = u.t / 1.7; if (f >= 1) { u.q.visible = false; return; } u.q.position.addScaledVector(u.v, dt); u.v.multiplyScalar(1 - dt * 0.8); u.v.y += dt * 0.05; const s = 0.10 + f * 0.62; u.q.scale.set(s, s, 1); u.q.material.opacity = 0.42 * u.k * (1 - f) * Math.min(1, f * 6); });
  if (Math.random() < 0.2) puddles(false);
  /* a flat tyre sits the car down on that corner */
  let rx = 0, rz = 0; if (LIFT.h < 0.02) [['wFR', 1, 1], ['wFL', 1, -1], ['wRR', -1, 1], ['wRL', -1, -1]].forEach(([k, x, z]) => { if (PARTS[k].on && con(k) === 'flat') { rx += z * 0.012; rz -= x * 0.007; } }); CAR.rotation.x = lerp(CAR.rotation.x, rx, 0.1); CAR.rotation.z = lerp(CAR.rotation.z, rz, 0.1);
  return moved;
}
