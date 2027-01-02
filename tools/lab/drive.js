// The Sigma's driving, measured without a browser: takes the car out of src/sim/d_cars.js and drives it on a flat plane (or a slope).
//
//   node tools/lab/drive.js            prints the measurements and fails if one is out of its range
//   node tools/lab/drive.js -v         ... with a trace of every cornering run
const fs = require('fs'), path = require('path'), G = 9.81, D = 180 / Math.PI;
const verbose = process.argv.includes('-v'), file = process.argv.slice(2).find(a => a[0] !== '-') || path.join(__dirname, '../../src/sim/d_cars.js');

/* env: wet 0..1, snow 0..1, surf 0 bitumen 1 footpath 2 grass (or a function of x, z), ground(x, z) height */
function sigma(env, kmh, gear) {
  let s = fs.readFileSync(file, 'utf8');
  s = s.slice(s.indexOf('  var WB = sigma.axF'), s.indexOf('     COLLISIONS: buildings')).replace(/\/\* =+\s*$/, '').replace(/var skGeo = new[\s\S]*?scene\.add\(skMesh\);/, '').replace(/^    tyreMarks\(\);$/m, '');
  const pre = `var clamp=(x,a,b)=>x<a?a:x>b?b:x,pose={position:{set(){}},rotation:{set(){}}},sigma={axF:1.2575,axR:-1.2575,tyreR:0.286,wheels:[0,1,2,3].map(()=>({position:{},rotation:{set(){}}}))},
    carG=pose,steerWheel=null,RADIUS=30000,LIT={uWet:{value:ENV.wet||0}},W={all:ENV.snow||0},G={onRoad:true,e:0,surf:0};
    function carGround(x,z){G.surf=typeof ENV.surf==='function'?ENV.surf(x,z):ENV.surf||0;return ENV.ground?ENV.ground(x,z):0} function collide(){} function placeOnRoad(){throw new Error('fell through the road')}`;
  const S = new Function('ENV', pre + s + ';return {car,keys,step:stepCar,VEH,H0,limit:steerLimit}')(env || {}), c = S.car;
  const gr = (env || {}).ground || (() => 0);
  c.y = gr(0, 0); c.yb = gr(0, 0) + S.H0; for (let q = 0; q < 4; q++) c.gnd[q] = gr(S.VEH.a * (q < 2 ? 1 : -1), 0);
  c.pitch = (gr(1, 0) - gr(-1, 0)) / 2; if (kmh) { c.vx = kmh / 3.6; c.gear = gear || (kmh > 50 ? 3 : kmh > 25 ? 2 : 1); c.rpm = 1500; c.vyb = c.vx * c.pitch; }
  S.K = (up, dn, l, r, sp) => Object.assign(S.keys, { ArrowUp: up, ArrowDown: dn, ArrowLeft: l, ArrowRight: r, Space: sp });
  S.run = (t, f, dt = 1 / 60) => { for (let i = 0; i * dt < t; i++) { if (f && f(i * dt) === false) return i * dt; S.step(dt); } return t; };
  S.beta = () => Math.atan2(c.vy, Math.max(1, Math.abs(c.vx))) * D; S.lat = () => c.vx * c.r / G; return S;
}
let bad = 0; const say = (name, v, unit, lo, hi) => { const ok = v >= lo && v <= hi; if (!ok) bad++; console.log((ok ? '  ok  ' : ' BAD  ') + name.padEnd(58) + v.toFixed(Math.abs(v) < 2 ? 2 : 1).padStart(7) + ' ' + unit.padEnd(6) + ' (' + lo + ' to ' + hi + ')'); };

/* pulling away and stopping */
for (const [k, lo, hi] of [[60, 6.3, 8.2], [98, 14.5, 18]]) { const S = sigma({}); S.run(1); S.K(1); say('0 to ' + k + ' km/h', S.run(40, () => S.car.vx * 3.6 < k), 's', lo, hi); }
for (const [n, env, k, lo, hi] of [['dry', {}, 100, 50, 62], ['dry', {}, 60, 18, 25], ['wet', { wet: 1 }, 60, 25, 34], ['grass', { surf: 2 }, 60, 25, 36], ['snow', { snow: 1 }, 40, 13, 26]]) {
  for (const dt of [1 / 60, 1 / 20]) { const S = sigma(env, k); S.run(.5); S.car.vx = k / 3.6; const x = S.car.x; S.K(0, 1); S.run(20, () => S.car.vx > .1, dt); say(`braking ${k} to 0, ${n}, ${Math.round(1 / dt)} pictures a second`, S.car.x - x, 'm', lo, hi); }
}
/* the key held right down at a steady speed */
function corner(n, env, k, t, each) {
  const S = sigma(env, k), c = S.car; S.run(.5); S.K(0, 0, 1); let beta = 0, slide = 0, g = 0, lean = 0, tr = [], sq = 0;
  S.run(t || 6, u => { S.keys.ArrowUp = c.vx * 3.6 < k; if (each) each(S, u); beta = Math.max(beta, Math.abs(S.beta())); slide = Math.max(slide, ...c.slide); g = Math.max(g, Math.abs(S.lat())); lean = Math.max(lean, Math.abs(c.roll)); sq = Math.max(sq, c.skid);
    if (verbose && Math.round(u * 60) % 30 === 0) tr.push(`${u.toFixed(1)}s ${S.lat().toFixed(2)}g tail ${S.beta().toFixed(1)} wheels ${(c.steer * D).toFixed(1)} ${(c.vx * 3.6).toFixed(0)}km/h`); });
  if (verbose) console.log(n, k, '\n   ' + tr.join('\n   ')); return { S, beta, slide, g, lean: lean * D, now: S.lat(), sq, turned: c.h * D };
}
for (const k of [15, 30, 40, 50, 60, 80, 98]) {
  const R = corner('dry', {}, k); say(`steering held, dry, ${k} km/h: sideways`, R.now, 'g', .3, .66);
  say('    how near the worst tyre is to letting go (1 = at it)', R.slide, '', 0, .8); if (k > 35) say('    lean', R.lean, 'deg', 3, 6);
}
for (const [n, env, k] of [['wet', { wet: 1 }, 40], ['wet', { wet: 1 }, 60], ['wet', { wet: 1 }, 80], ['grass', { surf: 2 }, 40], ['snow', { snow: 1 }, 40]]) { const R = corner(n, env, k); say(`steering held, ${n}, ${k} km/h: tail out`, R.beta, 'deg', 0, 9); }
/* the things people do in the middle of a corner: the car must come back by itself */
const end = (S, t) => { S.K(0, 0); S.run(t); return Math.abs(S.beta()); };
let R = corner('braking hard in a corner', {}, 60, 2.6, (S, t) => { if (t > 1.5) S.K(0, 1, 1); }); say('60 km/h, hard on the brakes in a corner: tail out', R.beta, 'deg', 0, 10);
R = corner('floored', {}, 30, 6, S => { S.keys.ArrowUp = 1; }); say('30 km/h, floored in a corner: tail out', R.beta, 'deg', 0, 8);
R = corner('floored in the wet', { wet: 1 }, 25, 6, S => { S.keys.ArrowUp = 1; }); say('25 km/h, floored in a wet corner: tail out', R.beta, 'deg', 0, 12);
R = corner('swerve', {}, 60, 2, (S, t) => S.K(S.car.vx < 16.6, 0, t < .8, t > .8)); say('60 km/h, swerve left then right: tail out', R.beta, 'deg', 0, 5);
R = corner('swerve wet', { wet: 1 }, 80, 2.4, (S, t) => S.K(0, 0, t < 1, t > 1)); say('80 km/h in the wet, swerve: tail out', R.beta, 'deg', 0, 8);
R = corner('handbrake', {}, 40, 1.8, (S, t) => S.K(0, 0, t < 1.2, 0, t > .8)); say('40 km/h, handbrake for a second in a corner: tail out', R.beta, 'deg', 12, 60); say('    and three seconds later', end(R.S, 3), 'deg', 0, 3);
/* hills: a 20 % street */
const hill = a => ({ ground: x => 50 + x * a });
{ let S = sigma(hill(.2)); S.K(0, 0); S.keys.Space = 1; S.run(2); say('handbrake on a 20 % hill, 2 s: rolled', Math.abs(S.car.x), 'm', 0, .15);
  S.K(1); S.run(8); say('pulling away up a 20 % hill, after 8 s', S.car.vx * 3.6, 'km/h', 18, 60);
  S = sigma({ ...hill(.1), surf: 2 }); S.K(1); S.run(8); say('pulling away up a 10 % grass bank, after 8 s', S.car.vx * 3.6, 'km/h', 8, 60);
  S = sigma({ ...hill(.08), snow: 1, wet: 1 }); S.K(1); S.run(8); say('pulling away up an 8 % street in snow, after 8 s', S.car.vx * 3.6, 'km/h', 8, 60);
  S = sigma({ ...hill(-.2) }, 50); const x = S.car.x; S.K(0, 1); S.run(20, () => S.car.vx > .1); say('50 to 0 down a 20 % hill', S.car.x - x, 'm', 14, 30); }
/* standing still, reverse, and keeping straight with two wheels on the grass */
{ let S = sigma({}); S.run(5); say('standing on the flat, 5 s: moved', Math.hypot(S.car.x, S.car.z), 'm', 0, .01);
  S.K(0, 1, 1); S.run(4); say('reversing with full lock, 4 s', -S.car.vx * 3.6, 'km/h', 8, 30); say('    tail out', Math.abs(S.beta()) , 'deg', 0, 20);
  S = sigma({ surf: (x, z) => z > 0 ? 2 : 0 }, 60); S.run(3); say('60 km/h, off the throttle, two wheels on grass, 3 s: turned', Math.abs(S.car.h) * D, 'deg', 0, 12); }
console.log(bad ? bad + ' out of range' : 'all in range'); process.exit(bad ? 1 : 0);
