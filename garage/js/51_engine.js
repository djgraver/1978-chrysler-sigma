/* The engine, the cooling, the oil and the brakes. Each of the four cylinders gets its own spark, mixture and squeeze. */
const GEARS = { P: 0, R: -2.21, N: 0, D: 1, 2: 1.45, 1: 2.45 }, FINAL = 3.89;
function sparks() {
  const Ic = Math.abs(S.I.coil || 0) * (S.rpm > 30 ? 1.72 : 1), p = PARTS.points, c = p.cond, gap = p.val.gap; let e = clamp((Ic - 0.55) / 2.4, 0, 1.15);
  if (!p.on || !PARTS.distributor.on || c === 'closed' || gap < 0.08 || !PARTS.distCap.on || !wired('coilLead') || !good('coilLead') || !wired('coil') || !PARTS.rotor.on) e = 0;
  if (c === 'burnt') e *= 0.34; if (!good('condenser')) e *= 0.10; if (con('rotor') === 'cracked') e = 0; if (gap > 0.75) e *= clamp(1.6 - gap, 0.2, 1);
  return [1, 2, 3, 4].map(i => { let q = e; const l = 'lead' + i, s = PARTS['plug' + i]; if (!wired(l) || !good(l) || !s.on || !s.f[0].st) return 0; if (con('distCap') === 'tracked' && (i === 2 || i === 3)) q *= 0.12; if (s.cond === 'fouled') q *= 0.18; if (s.cond === 'oily') q *= 0.35; const g = s.val.gap; if (g > 1.05) q *= S.thr > 0.25 ? 0.3 : 0.75; if (g < 0.4) q *= 0.55; return q; });
}
function mixture() {
  const m = { flow: 1, lean: 0, rich: 0, idle: 1, flat: 0, air: 1 };
  if (S.fuel <= 0.5) m.flow = 0; const fp = con('fuelPump'), ff = con('fuelFilter'), fh = con('fuelHose'); if (fp !== 'ok') m.flow *= fp === 'torn' ? 0.012 : 0; if (ff !== 'ok') m.flow *= ff === 'blocked' ? 0.24 : 0; if (fh !== 'ok') m.flow *= fh === 'perished' ? 0.6 : 0;
  if (con('idleJet') !== 'ok') m.idle = 0; if (con('needle') !== 'ok') m.rich += 0.55; if (con('accelPump') !== 'ok') m.flat = 1; const warm = S.T > 55; if (con('choke') === 'shut' && warm) m.rich += 0.6; if (con('choke') === 'off') m.lean += warm ? 0 : 0.4;
  if (con('airFilter') === 'choked') { m.rich += 0.30; m.air = 0.68; } if (con('vacHose') !== 'ok') m.lean += con('vacHose') === 'split' ? 0.42 : 0.6; if (con('pcv') !== 'ok') m.lean += 0.34; if (!PARTS.carb.on) m.flow = 0; return m;
}
const squeeze = i => { if (!PARTS.head.on || con('headGasket') === 'off' || !PARTS['plug' + i].on) return 0; let c = 1; if (con('headGasket') === 'blown' && (i === 2 || i === 3)) c = 0.34; if (PARTS.rocker.val.gap < 0.08) c *= 0.75; return c; };
const timing = () => { const d = PARTS.distributor; return d.val.deg + (PARTS.points.val.gap - 0.5) * 18; };
function health() {
  const sp = sparks(), m = mixture(), deg = timing(), slow = S.rpm < 1150 && S.thr < 0.06, rich = clamp(1 - Math.max(0, m.rich - 0.25) * 0.75, 0.2, 1), lean = clamp(1 - (slow ? m.lean * 0.85 : m.lean * 0.25), 0.2, 1), t = Math.exp(-Math.pow((deg - 6) / 23, 2)), need = clamp((S.rpm / 5200) * (0.25 + S.thr), 0.012, 1);
  /* what is in the carburettor bowl keeps it going for a while */
  const fuel = S.bowl > 0.02 && PARTS.carb.on ? 1 : m.flow <= 0 ? 0 : clamp(m.flow / need / 1.15, 0, 1), idle = slow && !m.idle && S.rpm > 260 ? 0.12 : 1;
  const cyl = sp.map((s, i) => clamp(s * 1.7, 0, 1) * squeeze(i + 1) * rich * lean * t * idle * (fuel > 0.25 ? fuel : 0)); return { cyl, sp, m, deg, need, avg: cyl.reduce((a, b) => a + b, 0) / 4, dead: cyl.map(c => c < 0.38) };
}
let HEALTH = null, wobble = 0;
const sec = { slow: 0, crank: 0, warn: 0 };
function stepEngine(dt) {
  const h = HEALTH = health(), I = S.I, motor = S.rel.sol && Math.abs(I.motor || 0) > 5 ? Math.abs(I.motor) : 0; const on = Math.abs(I.coil || 0) > 0.2;
  S.bowl = clamp(S.bowl + ((S.rpm > 40 ? h.m.flow : 0) - (S.run || S.rpm > 60 ? h.need * 1.15 : 0)) * dt * 1.6, 0, 1); let T = 0; const cold = S.T < 45;
  if (motor && !S.run) { sec.crank += dt; S.rpm += (motor - 75 - 0.3 * S.rpm) * 9 * dt; S.rpm = clamp(S.rpm, 0, 330); if (S.rpm > 75 && h.avg > 0.22) S.prime += dt * h.avg * clamp((S.rpm - 80) / 130, 0, 1) * (cold ? (con('choke') === 'ok' ? 1.0 : 0.5) : con('needle') === 'stuck' ? 0.35 : 1.4); else S.prime = Math.max(0, S.prime - dt * 0.2); if (S.prime > 0.85) { S.run = true; S.rpm = 480; } } else sec.crank = 0;
  if (S.run) {
    const jerk = S.thr - sec.slow; sec.slow += clamp(jerk, -dt * 1.6, dt * 1.6); const flat = h.m.flat && jerk > 0.10 ? 0.15 : 1, fast = cold && con('choke') !== 'off' ? 0.009 : 0, bite = h.m.lean > 0.3 ? 0.010 : 0;
    const a = clamp((0.0372 + fast + bite + 0.95 * Math.pow(S.thr * (good('throttle') ? 1 : 0), 1.35)) * h.m.air, 0, 1), fill = clamp(a * 4200 / Math.max(S.rpm, 380), 0, 1) * clamp(1 - Math.max(0, S.rpm - 3200) / 3000, 0, 1), load = GEARS[S.gear] && (S.up < 0.3 || S.brake > 0.2) ? 9 + 26 * Math.pow(S.rpm / 2400, 2) : GEARS[S.gear] ? 5 : 0, elec = Math.abs(I.alt || 0) * 0.12;
    T = 152 * fill * h.avg * flat - (21 + 0.0098 * S.rpm) - load - elec; S.rpm += T * 21 * dt; wobble += dt; const rough = 1 - h.avg, hunt = h.m.lean > 0.3 && S.thr < 0.05 ? 60 * Math.sin(wobble * 5.2) : 0; S.rpm += (Math.random() - 0.5) * (14 + rough * 170) * Math.sqrt(dt * 30) + hunt * dt * 6;
    if (S.rpm < 330 || !on || h.avg < 0.10) { S.run = false; S.prime = 0; }
  } else if (!motor) { S.prime = Math.max(0, S.prime - dt * 0.4); S.rpm = Math.max(0, S.rpm - (S.rpm > 300 ? 700 : 520) * dt); }
  S.rpm = clamp(S.rpm, 0, 6200);
  /* oil: level and speed make the pressure */
  const want = S.rpm < 60 ? 0 : S.oil < 1.2 ? 0 : clamp(0.6 + S.rpm / 750, 0, 4.4) * clamp((S.oil - 1) / 1.6, 0, 1) * (con('oilFilter') === 'off' || con('sumpPlug') === 'off' ? 0 : 1); S.oilP += (want - S.oilP) * clamp(dt * 2.5, 0, 1);
  /* heat, run six times faster than life so nobody has to stand about */
  const q = dt * 6, belt = con('fanBelt'), pump = !PARTS.waterPump.on || belt === 'off' || belt === 'broken' ? 0 : belt === 'loose' ? 0.5 : 1, th = con('thermostat') === 'shut' ? 0 : con('thermostat') !== 'ok' ? 1 : clamp((S.T - 80) / 11, 0, 1), lev = clamp((S.cool - 1.2) / 2.2, 0, 1), rad = PARTS.radiator.on ? 1 : 0, fan = PARTS.fan.on ? 0.35 + 0.65 * pump : 0.35;
  const make = S.run ? (5.2 + S.rpm * 0.0036 + 20 * S.thr) * (h.deg < -1 ? 1.35 : 1) * (con('headGasket') === 'blown' ? 1.4 : 1) : 0, lose = 0.075 * (S.T - 20) * 0.30 + pump * th * lev * rad * fan * (S.T - 22) * 0.235 + (S.heat * (con('heatCable') === 'ok' ? 1 : 0)) * pump * lev * (S.T - 20) * 0.02;
  const boil = con('radCap') === 'ok' ? 121 : 101; S.T += (make - lose * (S.run ? 1 : 0.5)) * q / 42; S.boil = S.T > boil && S.cool > 0.4; if (S.boil) { S.T = Math.min(S.T, boil + 6); S.cool = Math.max(0, S.cool - 0.02 * q); }
  /* leaks */
  const press = S.T > 78 && S.cool > 1 && PARTS.radCap.on ? 1 : 0.15, lk = (id, c, r) => { if (con(id) === c) S.cool = Math.max(0, S.cool - r * press * q / 60); }; lk('topHose', 'split', 0.55); lk('botHose', 'split', 0.8); lk('waterPump', 'leak', 0.35); lk('radiator', 'leak', 0.4); lk('heaterHose', 'split', 0.6); lk('heaterCore', 'leak', 0.12); if (con('headGasket') === 'blown' && S.run) S.cool = Math.max(0, S.cool - 0.10 * q / 60);
  if (S.run) { if (con('oilFilter') === 'leak') S.oil = Math.max(0, S.oil - 0.16 * q / 60); if (con('rockerGasket') === 'leak') S.oil = Math.max(0, S.oil - 0.02 * q / 60); S.fuel = Math.max(0, S.fuel - 0.02 * q / 60); }
  /* a dry or boiling engine that is kept running pays for it */
  if (S.run && (S.T > 116 || (S.oilP < 0.25 && S.rpm > 500 && S.oil < 1.2))) { sec.warn += dt; if (sec.warn > 14) { sec.warn = -1e9; if (S.oil < 1.2) { S.run = false; S.rpm = 0; notify('seize'); } else { PARTS.headGasket.cond = 'blown'; notify('cooked'); } } } else if (sec.warn > 0) sec.warn = Math.max(0, sec.warn - dt);
}
let notify = () => { };
/* how the brake pedal feels: worked out from what is on the car */
function brakes() {
  const b = { travel: 0.35, hard: 0, sink: 0, spongy: 0, pull: 0, noise: 0, hold: 1 }; if (con('vacHose') !== 'ok' || (S.key < 2 && !S.run && 0)) b.hard = 1; if (con('masterCyl') !== 'ok') b.sink = 1; if (S.air > 0.05) { b.spongy = S.air; b.travel += 0.45 * S.air; } if (S.brk < 0.45) { b.travel = 0.9; b.sink = 1; } if (con('wheelCylR') !== 'ok' || con('wheelCylL') !== 'ok') { b.sink = Math.max(b.sink, 0.6); }
  ['R', 'L'].forEach((s, i) => { if (con('caliper' + s) === 'seized') b.pull = i ? -1 : 1; if (con('pads' + s) !== 'ok') { b.noise = 1; b.travel += 0.08; } if (con('disc' + s) !== 'ok') b.noise = 1; }); return b;
}
function stepCar(dt) { S.t += dt; wiring(dt); stepEngine(dt); if (S.wip && Math.abs(S.I.wiper || 0) > 1.2) { S.wa += dt * (S.wip === 2 ? 5.4 : 3.4) * Math.abs(S.I.wiper) / 4; } else if (S.wa % 6.283 > 0.12) S.wa += dt * 3; }
/* let time run on: warm the engine, or watch a level fall */
function pass(minutes) { const n = Math.round(minutes * 60 / 6 / 0.05); for (let i = 0; i < n; i++) { if (i % 12 === 0) wiring(0.6); stepEngine(0.05); } S.t += minutes; }
/* the numbers a good car leaves the shed with */
const SPEC = {
  points: { gap: [...FIG.points, 'mm', 'Points gap'] }, plug: { gap: [...FIG.plugGap, 'mm', 'Plug gap'] }, distributor: { deg: [...FIG.timing, '° before top', 'Ignition timing'] },
  rocker: { gap: [...FIG.valveIn, 'mm', 'Inlet valve clearance, hot'] }, fanBelt: { slack: [...FIG.fanBelt, 'mm', 'Fan belt slack'] }, hbCable: { clicks: [...FIG.handbrake, 'clicks', 'Handbrake travel'] }, idle: [...FIG.idle, 'rpm']
};
