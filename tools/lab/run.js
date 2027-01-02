// Test drives in the finished game, in a headless browser. From the repository root:
//
//   node tools/lab/run.js road [part of]      the Sigma drives every lane of every road (part 0 of 8 by default)
//   node tools/lab/run.js turn [part of]      ... and every turn at every junction
//   node tools/lab/run.js bumps [part of]     steps the wheels would meet along the lanes
//   node tools/lab/run.js steps [part of]     jumps in the road surface, across and along
//   node tools/lab/run.js traffic x,z [secs]  traffic round a place (metres east and south of the GPO)
//
// Needs Playwright with Chromium. "road" is about 6,200 km in all and "turn" 2,200 km; each eighth takes well under a minute.
const http = require('http'), fs = require('fs'), path = require('path'), { chromium } = require('playwright');
const root = path.resolve(__dirname, '../..'), [what = 'road', a = '0', b] = process.argv.slice(2);
const TYPE = { '.html': 'text/html', '.js': 'text/javascript', '.txt': 'text/plain', '.wav': 'audio/wav', '.woff2': 'font/woff2', '.jpg': 'image/jpeg', '.webp': 'image/webp' };

(async () => {
  const srv = http.createServer((q, r) => {
    const f = path.join(root, decodeURIComponent(q.url.split('?')[0]).replace(/\/$/, '/index.html'));
    if (!f.startsWith(root) || !fs.existsSync(f)) { r.writeHead(404); return r.end(); }
    r.writeHead(200, { 'content-type': TYPE[path.extname(f)] || 'application/octet-stream' }); fs.createReadStream(f).pipe(r);
  }).listen(0, '127.0.0.1');
  await new Promise(ok => srv.once('listening', ok));
  const br = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const p = await br.newPage({ viewport: { width: 640, height: 360 } });
  p.on('pageerror', e => console.error('page error:', e.message));
  await p.goto(`http://127.0.0.1:${srv.address().port}/index.html`);
  await p.waitForFunction(() => document.getElementById('loading').hidden, null, { timeout: 400000, polling: 500 });
  await p.evaluate(() => { window.requestAnimationFrame = () => 0; __sim.lock.on = false; });          // the tests step the game themselves
  const file = { road: 'robot', turn: 'robot', bumps: 'bumps', steps: 'steps', traffic: 'traffic' }[what];
  if (!file) throw new Error('unknown test: ' + what);
  await p.evaluate(fs.readFileSync(path.join(__dirname, file + '.js'), 'utf8'));
  const n = v => +v || 0;
  const out = await p.evaluate(([w, x, y, xz]) => w === 'traffic' ? traf(xz[0], xz[1], y || 120) : w === 'bumps' ? bumps(x, y || 8) : w === 'steps' ? steps(x, y || 8) : robot(x, y || 8, w),
    [what, n(a), n(b), a.split(',').map(Number)]);
  console.log(JSON.stringify(out, null, 1)); await br.close(); srv.close();
})().catch(e => { console.error(e); process.exit(1); });
