/* The wiring. Every wire, switch, lamp, motor and earth is a resistance between two points, and the voltages are worked
   out properly each time (nodal analysis). Nothing here knows what fault is on the car: a dim lamp is dim because the
   volts are not getting there, and a meter put on any two points reads what is really between them. */
const S = {
  key: 0, gear: 'P', thr: 0, brake: 0, hand: 1, lights: 0, main: 0, ind: 0, haz: 0, wip: 0, fan: 0, heat: 0, horn: 0, radio: 0, lighter: 0, lampSw: 1,
  rpm: 0, run: false, bowl: 1, prime: 0, T: 20, oil: 4.4, cool: 6.5, brk: 1, air: 0, atf: 6, fuel: 34, soc: 0.92, oilP: 0, t: 0, up: 0, charger: 0,
  rel: { sol: 0, head: 0, horn: 0 }, fl: { on: 1, t: 0, n: 0 }, V: {}, I: {}, lamp: {}, wa: 0, wdir: 1, blew: null
};
/* the condition of a part, or 'off' when it is not on the car */
const con = id => PARTS[id].on ? PARTS[id].cond : 'off';
const good = id => con(id) === 'ok';
/* its plugs are pushed home (and it is there at all) */
const wired = id => { const p = PARTS[id]; return p.on && p.f.every(f => f.st > 0 || !(f.type === 'plug' || f.type === 'push' || f.type === 'twist')); };
const snug = id => { const p = PARTS[id]; return p.on && p.f.every(f => f.st >= 2); };
const FUSES = [0, 20, 10, 15, 15, 15, 20, 10, 10], OPEN = 1e7;

function netlist() {
  const L = [], r = (a, b, R, tag) => { if (R < 1e6) L.push([a, b, R, 0, tag]); }, e = (a, b, V, R, tag) => L.push([a, b, R, V, tag]);
  const bulb = (id, a, b, R, tag) => r(a, b, wired(id) && good(id) ? R : OPEN, tag), lead = id => { const p = PARTS[id]; return !p.on || p.f.every(f => f.st === 0) ? OPEN : p.cond === 'corroded' ? 0.36 : p.f.some(f => f.st < 2) ? 0.12 : 0.0005; };
  const ign = wired('ignSwitch') ? con('ignSwitch') : 'off', k = S.key, turning = S.rpm > 30;
  /* battery, its leads, the engine earth */
  if (PARTS.battery.on) { const s = clamp(S.soc, 0, 1), dead = con('battery') === 'dead'; if (S.taking) e('BP', 'N', 13.0 + 0.4 * s - (dead ? 1.4 : 0), 0.09, 'batt'); else e('BP', 'N', 11.55 + 1.15 * s - (dead ? 2.2 : 0), 0.013 + 0.34 * Math.pow(1 - s, 5) + (dead ? 0.55 : 0), 'batt'); }
  r('BP', 'P', lead('batPos'), 'pos'); r('N', 'G', lead('batNeg'), 'neg');
  if (S.charger) e('BP', 'N', 14.2, 0.35, 'charger');
  { const p = PARTS.earthStrap, q = !p.on || p.f.some(f => !f.st) ? 0 : p.cond === 'corroded' ? 0.047 : 0.0006; r('E', 'G', q || 0.95, 'strap'); }
  /* starter */
  const st = PARTS.starter, stud = st.on && st.f[2].st > 0; r('P', 'ST', stud ? 0.0009 : OPEN, 'stcable'); r('SS', 'E', wired('starter') ? 1.15 : OPEN, 'solcoil');
  if (S.rel.sol && stud && con('starter') !== 'solenoid') { r('ST', 'SM', 0.0008, 'contact'); if (con('starter') !== 'brushes') e('SM', 'E', 0.026 * Math.min(S.rpm, 420), 0.030, 'motor'); }
  /* fusible link, ignition switch */
  r('P', 'MF', wired('fusLink') && good('fusLink') ? 0.004 : OPEN, 'link');
  if (ign !== 'off') { if (k === 1 || k === 2) r('MF', 'AC', 0.01, 'acc'); if (k === 3 || (k === 2 && ign !== 'worn')) r('MF', 'IG', 0.01, 'ign'); if (k === 3) r('MF', 'SW', 0.02, 'crank'); }
  if (wired('inhibitor')) { if (S.gear === 'N' || (S.gear === 'P' && good('inhibitor'))) r('SW', 'SS', 0.03, 'inh'); if (S.gear === 'R') r('GA', 'RV', 0.03, 'rev'); }
  /* ignition: ballast (bypassed while cranking), coil, points */
  r('IG', 'CB', wired('ballast') && good('ballast') ? FIG.ballast : OPEN, 'ballast'); if (S.rel.sol && k === 3 && wired('starter')) r('ST', 'CB', 0.08, 'bypass');
  r('CB', 'CN', wired('coil') && good('coil') ? FIG.coil : OPEN, 'coil');
  if (PARTS.points.on && PARTS.distributor.on) { const g = PARTS.points.val.gap, c = PARTS.points.cond, base = c === 'burnt' ? 1.9 : 0.04, dwell = clamp(0.58 - (g - 0.5) * 0.7, 0.12, 0.9); r('CN', 'E', !turning || c === 'closed' || g < 0.08 ? base : base + 3 * (1 / dwell - 1), 'points'); }
  /* lamps */
  const sr = wired('stalkR') ? con('stalkR') : 'off', fuse = (i, a, b) => r(a, b, wired('fuse' + i) && good('fuse' + i) ? 0.006 : OPEN, 'f' + i);
  if (S.rel.head && wired('headRelay') && good('headRelay')) r('MF', 'H1', 0.01, 'hrel'); fuse(1, 'H1', 'HL');
  if (sr !== 'off') { if (S.lights >= 1) r('MF', 'LS', 0.01, 'park'); if (S.lights >= 2) r('MF', 'HC', 0.05, 'hsw'); if (S.main) r('HL', 'MN', 0.02, 'mainsw'); else if (sr !== 'dip') r('HL', 'DP', 0.02, 'dipsw'); }
  r('HC', 'G', wired('headRelay') && good('headRelay') ? 85 : OPEN, 'hcoil');
  ['RO', 'LO'].forEach(q => { bulb('beam' + q, 'DP', 'G', 2.7, 'dip' + q); bulb('beam' + q, 'MN', 'G', 2.5, 'main' + q); }); ['RI', 'LI'].forEach(q => bulb('beam' + q, 'MN', 'G', 2.5, 'main' + q)); r('MN', 'G', 48, 'tellMain');
  fuse(2, 'LS', 'TL'); ['R', 'L'].forEach(q => { bulb('bStop' + q, 'TL', 'G' + q, 29, 'tail' + q); bulb('bStop' + q, 'KS', 'G' + q, 6.9, 'stop' + q); bulb('bInd' + q, 'I' + q, 'G' + q, 6.9, 'indB' + q); bulb('bRev' + q, 'RV', 'G' + q, 6.9, 'rev' + q); const w = PARTS['earthTail' + q]; r('G' + q, 'G', !w.on || !w.f[0].st ? OPEN : w.cond === 'corroded' ? 60 : 0.02, 'earthT' + q); });
  bulb('bPlate', 'TL', 'G', 29, 'plate'); if (PARTS.cluster.on) bulb('dashBulb', 'TL', 'G', 42, 'dash');
  /* stop lamps and horn */
  fuse(3, 'MF', 'F3'); if (S.brake > 0.04 && wired('stopSwitch') && good('stopSwitch')) r('F3', 'KS', 0.03, 'stopsw'); if (con('loomTail') === 'chafed') r('KS', 'G', 0.05, 'short');
  if (wired('hornRelay')) { r('F3', 'HP', 85, 'hornc'); if (S.rel.horn && good('hornRelay')) r('F3', 'HN', 0.02, 'hrel2'); } if (S.horn && good('hornPad')) r('HP', 'G', 0.05, 'pad'); r('HN', 'G', wired('horn') ? 3 : OPEN, 'horn');
  /* radio and lighter, wipers, fan */
  fuse(4, 'AC', 'RD'); if (S.radio && wired('radio')) r('RD', 'G', good('radio') ? 18 : 900, 'radio'); if (S.lighter && good('lighter')) r('RD', 'G', 1.4, 'lighter');
  fuse(5, 'IG', 'W1'); if (S.wip && wired('stalkL')) r('W1', 'WM', 0.02 + (S.wip === 1 ? 0.8 : 0), 'wsw'); r('WM', 'G', wired('wiperMotor') && good('wiperMotor') ? 2.4 : OPEN, 'wiper');
  fuse(6, 'IG', 'B1'); if (S.fan && PARTS.heatCtl.on) r('B1', 'B2', 0.01, 'fansw'); if (con('loomHeat') === 'chafed') r('B2', 'G', 0.05, 'short');
  if (S.fan === 3) r('B2', 'BM', 0.02, 'fan3'); else if (S.fan && wired('blowRes') && good('blowRes')) r('B2', 'BM', S.fan === 1 ? 1.8 : 0.75, 'fanR'); r('BM', 'G', wired('blower') && good('blower') ? 1.25 : OPEN, 'blower');
  /* gauges, warning lamps, indicators */
  fuse(7, 'IG', 'GA'); fuse(8, 'MF', 'CK'); const cl = wired('cluster');
  if (S.haz) r('CK', 'FI', 0.02, 'haz'); else r('GA', 'FI', 0.02, 'flin'); if (S.fl.on && wired('flasher') && good('flasher')) r('FI', 'FO', 0.03, 'flash');
  if (sr !== 'off') { if (S.ind === 1 || S.haz) r('FO', 'IR', 0.02, 'indR'); if (S.ind === -1 || S.haz) r('FO', 'IL', 0.02, 'indL'); }
  bulb('indFR', 'IR', 'G', 6.9, 'indFR'); bulb('indFL', 'IL', 'G', 6.9, 'indFL'); r('IR', 'G', 95, 'tellR'); r('IL', 'G', 95, 'tellL');
  if (cl) {
    const sb = wired('stabiliser') ? con('stabiliser') : 'off', ga = S.V.GA || 0; if (sb === 'high') r('GA', 'V7', 0.2, 'stab'); else if (sb === 'ok') { if (ga > 7.4) e('V7', 'G', 7, 0.4, 'stab'); else r('GA', 'V7', 0.4, 'stab'); }
    r('V7', 'FG', 60, 'gFuel'); r('V7', 'TG', 60, 'gTemp'); r('GA', 'OL', 48, 'lOil'); r('GA', 'CL', 48, 'lChg'); r('GA', 'BL', 48, 'lBrk');
  }
  { const fs = con('fuelSender'); r('FG', 'G', !wired('fuelSender') || fs === 'open' ? OPEN : fs === 'stuck' ? 112 : 110 - 100 * clamp(S.fuel / 60, 0, 1), 'fsend'); }
  r('TG', 'E', wired('tempSender') && good('tempSender') ? senderOhms(S.T) : OPEN, 'tsend');
  if (wired('oilSwitch') && (con('oilSwitch') === 'stuck' || S.oilP < 0.4)) r('OL', 'E', 0.1, 'oilsw');
  if (S.hand > 0 || S.brk < 0.55) r('BL', 'G', 0.1, 'brksw');
  /* alternator */
  const alt = altMax(); if (wired('alternator')) r('A', 'P', 0.006, 'altlead'); if (alt > 0.5) r('CL', 'A', 0.6, 'altD'); else if (wired('alternator') && con('regulator') !== 'off') r('CL', 'E', 3, 'altF');
  /* clock and interior lamp */
  r('CK', 'G', 320, 'clock'); bulb('intBulb', 'CK', 'DS', 14, 'int'); if (S.lampSw === 2 || (S.lampSw === 1 && ((HINGE.doorR.k > 0.05 && good('doorSwR')) || HINGE.doorL.k > 0.05))) r('DS', 'G', 0.05, 'doorsw');
  return L;
}
const senderOhms = T => 480 * Math.exp(-0.034 * (T - 20));
/* what the alternator could give at this speed */
function altMax() {
  const c = con('alternator'), b = con('fanBelt'); if (!S.run && S.rpm < 300) return 0; if (c === 'off' || c === 'brushes' || !wired('alternator') || b === 'off' || b === 'broken' || !wired('regulator') || con('regulator') === 'off') return 0;
  return 48 * (1 - Math.exp(-Math.max(0, S.rpm - 330) / 620)) * (c === 'diode' ? 0.28 : 1) * (b === 'loose' || PARTS.fanBelt.val.slack > 18 ? 0.12 : 1);
}
/* solve a list of resistances and sources; G is zero volts */
function solve(L, inject) {
  const ix = new Map(), names = [], at = n => { if (n === 'G') return -1; if (!ix.has(n)) { ix.set(n, names.length); names.push(n); } return ix.get(n); };
  L.forEach(q => { at(q[0]); at(q[1]); }); (inject || []).forEach(q => { at(q[0]); at(q[1]); });
  const n = names.length, M = Array.from({ length: n }, () => new Float64Array(n + 1)); for (let i = 0; i < n; i++) M[i][i] = 1e-7;
  L.forEach(([a, b, R, V]) => { const i = at(a), j = at(b), g = 1 / R; if (i >= 0) { M[i][i] += g; M[i][n] += V * g; } if (j >= 0) { M[j][j] += g; M[j][n] -= V * g; } if (i >= 0 && j >= 0) { M[i][j] -= g; M[j][i] -= g; } });
  (inject || []).forEach(([a, b, I]) => { const i = at(a), j = at(b); if (i >= 0) M[i][n] += I; if (j >= 0) M[j][n] -= I; });
  for (let i = 0; i < n; i++) { const d = M[i][i]; for (let k = i + 1; k < n; k++) { const f = M[k][i] / d; if (f) for (let c = i; c <= n; c++) M[k][c] -= f * M[i][c]; } }
  const x = new Float64Array(n); for (let i = n - 1; i >= 0; i--) { let s = M[i][n]; for (let c = i + 1; c < n; c++) s -= M[i][c] * x[c]; x[i] = s / M[i][i]; }
  const V = { G: 0 }; names.forEach((q, i) => { V[q] = x[i]; }); const I = {}; L.forEach(([a, b, R, E, t]) => { if (t) I[t] = (V[a] - V[b] - E) / R; }); return { V, I };
}
/* one pass of the whole wiring, with the alternator and the relays */
function wiring(dt) {
  /* a battery being charged sits at a higher voltage than one being used */
  S.taking = 0; let L = netlist(), r; const amax = altMax(), vset = con('regulator') === 'high' ? 17.2 : 14.3;
  if (amax > 0.5) { r = solve(L.concat([['A', 'E', 0.02, vset, 'alt']])); const i = -r.I.alt; if (i > amax) { r = solve(L, [['A', 'E', amax]]); r.I.alt = -amax; } else if (i < 0) { r = solve(L); r.I.alt = 0; } } else { r = solve(L); r.I.alt = 0; }
  if (r.I.batt > 0.3 && !S.taking && amax > 0.5) { const keep = r; S.taking = 1; L = netlist(); r = solve(L.concat([['A', 'E', 0.02, vset, 'alt']])); if (-r.I.alt > amax) { r = solve(L, [['A', 'E', amax]]); r.I.alt = -amax; } if (r.I.batt < 0) r = keep; }
  S.V = r.V; S.I = r.I; const v = (a, b) => (r.V[a] || 0) - (r.V[b] || 0), R = S.rel;
  /* relays pull in at one voltage and let go at a lower one: a weak battery makes the solenoid chatter by itself */
  const sv = v('SS', 'E'); const was = R.sol; R.wait = (R.wait || 0) - dt; if (R.wait <= 0) { if (sv > 7.2) R.sol = 1; else if (sv < 3.5) R.sol = 0; if (was !== R.sol) { S.click = (S.click || 0) + 1; R.wait = 0.055; } }
  const hv = v('HC', 'G'); const h0 = R.head; R.head = hv > 6.5 ? 1 : hv < 3 ? 0 : R.head; if (h0 !== R.head) S.tick = (S.tick || 0) + 1; const pv = v('F3', 'HP'); R.horn = pv > 6.5 ? 1 : pv < 3 ? 0 : R.horn;
  /* the flasher heats up on the current that goes through it */
  if (S.ind || S.haz) { const F = S.fl; F.t += dt; const load = Math.abs(r.I.flash || 0), need = F.on ? (load < 2.6 ? 0.17 : 0.36) : (F.fast ? 0.17 : 0.34); if (F.on && load > 0.05) { F.fast = load < 2.6; } if (F.t > need && (F.on ? load > 0.4 : true)) { F.on = F.on ? 0 : 1; F.t = 0; F.n++; } } else { S.fl.on = 1; S.fl.t = 0; }
  /* fuses, and the link that protects everything else */
  for (let i = 1; i <= 8; i++) if (Math.abs(r.I['f' + i] || 0) > FUSES[i] * 1.55) { PARTS['fuse' + i].cond = 'blown'; showPart(PARTS['fuse' + i]); S.blew = 'fuse' + i; }
  if (Math.abs(r.I.link || 0) > 190) { PARTS.fusLink.cond = 'blown'; showPart(PARTS.fusLink); S.blew = 'fusLink'; }
  if (PARTS.battery.on) { const I = r.I.batt || 0; S.soc = clamp(S.soc + I * dt / 3600 / 50 * 4, 0, 1); }
}
const volts = (a, b) => (S.V[a] || 0) - (S.V[b] || 0);
/* ohms between two points with everything dead: push a milliamp through and see what it takes */
function ohms(a, b) { if (Math.abs(volts(a, b)) > 0.25) return NaN; const L = netlist().filter(q => q[4] !== 'charger' && q[4] !== 'batt').map(q => [q[0], q[1], q[2], 0, q[4]]); if (PARTS.battery.on) L.push(['BP', 'N', 0.02, 0, 'b']); const r = solve(L, [[a, b, 1e-3]]); return ((r.V[a] || 0) - (r.V[b] || 0)) / 1e-3; }
const glow = (tag, V) => { const i = Math.abs(S.I[tag] || 0); return i ? clamp(Math.pow(i * V, 1.7), 0, 1.6) : 0; };   /* V = ohms / 12.6 */
