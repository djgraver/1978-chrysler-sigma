
  /* ==========================================================
     GRAPHICS SETTINGS (v18)
     How much is drawn is a choice (Low to Ultra). How finely it is drawn follows the graphics card: the browser says how many
     milliseconds the card spent on a picture, and the resolution of the street goes up or down a step to keep to the frame rate.
     The picture on the screen is always full size: what is missing is filled in from the pictures before it.
     ========================================================== */
  var STEPS = [0.5, 0.58, 0.67, 0.77, 0.88, 1];
  var HOLD = { t: 0, changed: 0, slow: 0, fast: 0, dt: 16.7, n: 0, retry: 8000, wait: 0, over: 0, long: 0, picked: false };
  GFX.res = 'auto';
  (function () { try { GFX.res = localStorage.getItem('sigma-res') || 'auto'; GFX.target = +localStorage.getItem('sigma-fps') || 60; HOLD.picked = !!localStorage.getItem('sigma-gfx'); } catch (e) { } if (/[?&]gfx=/.test(location.search)) HOLD.picked = true; })();
  function startScale() { return GFX.res === 'auto' ? Math.min(GFX.q.max, 0.88) : +GFX.res; }
  VIEW.scale = startScale();
  function setScale(s) { if (Math.abs(s - VIEW.scale) < 0.001) return; VIEW.scale = s; makeTargets(stage.clientWidth, stage.clientHeight, true); HOLD.changed = performance.now(); HOLD.slow = HOLD.fast = 0; TIMER.ms = 0; }
  function setQuality(level) {
    if (!QUAL[level]) return; var was = GFX.q; GFX.level = level; GFX.q = QUAL[level];
    if (was.sh !== GFX.q.sh) sizeShadows();
    if (was.probe !== GFX.q.probe) { rtProbe.setSize(GFX.q.probe, GFX.q.probe); rtFace.setSize(GFX.q.probe, GFX.q.probe); PROBE.warm = 0; }
    if (was.grass !== GFX.q.grass) { scene.remove(GRASS.mesh); GRASS.mesh.geometry.dispose(); GRASS.mesh.material.dispose(); GRASS.mesh.dispose(); GRASS = growGrass(); GRASS.update(true); }
    topAt.n = -999; VIEW.scale = startScale(); makeTargets(stage.clientWidth, stage.clientHeight); HOLD.changed = performance.now(); HOLD.slow = HOLD.fast = HOLD.over = 0; TIMER.ms = 0;
  }
  /* called once a picture with the time since the one before */
  function holdRate(now, gap) {
    /* one long gap is the computer doing something else; a run of them is the card being too slow */
    HOLD.long = gap < 250 ? 0 : HOLD.long + 1;
    if (gap > 0 && (HOLD.long === 0 || HOLD.long > 3)) HOLD.dt += (Math.min(gap, 2000) - HOLD.dt) * (1 - Math.exp(-gap / 330));
    if (now - HOLD.t < 500) return; HOLD.t = now; var set = !$('optPanel').hidden;
    if (set) $('gfxNote').textContent = (HOLD.dt > 150 ? (1000 / HOLD.dt).toFixed(1) : Math.round(1000 / HOLD.dt)) + ' pictures a second' + (TIMER.ms ? ', graphics card ' + TIMER.ms.toFixed(1) + ' ms each' : '') + ', street drawn at ' + VIEW.rw + ' × ' + VIEW.rh + ' on ' + QUAL[GFX.level].name + '.';
    if (GFX.res !== 'auto' || document.hidden || now - HOLD.changed < 1500) return;
    var full = 1000 / GFX.target, k = 0, i; for (i = 0; i < STEPS.length; i++) if (STEPS[i] < VIEW.scale + 0.01) k = i;
    var ms = TIMER.ms || 0, slow = ms ? ms > full * 0.93 : HOLD.dt > full * 1.12, up = STEPS[k + 1], r = up ? up * up / (VIEW.scale * VIEW.scale) : 9;
    /* part of the work (shadows, clouds) does not grow with the resolution: reckon with four fifths of it */
    var fast = up && up <= GFX.q.max + 0.001 && (ms ? ms * (0.2 + 0.8 * r) < full * 0.8 : HOLD.dt < full * 1.04 && now - HOLD.changed > HOLD.retry);
    HOLD.slow = slow ? HOLD.slow + 1 : 0; HOLD.fast = fast ? HOLD.fast + 1 : 0;
    if (HOLD.slow >= 2) {
      if (VIEW.scale > GFX.q.min + 0.001) { var want = ms ? VIEW.scale * Math.sqrt(full * 0.8 / ms) : 0, j = k - 1; while (j > 0 && ms && STEPS[j] > want && STEPS[j - 1] >= GFX.q.min - 0.001) j--; if (!ms && HOLD.wentUp) HOLD.retry = Math.min(120000, HOLD.retry * 2); HOLD.wentUp = false; setScale(STEPS[Math.max(0, j)]); HOLD.over = 0; }
      /* as low as it goes and still too slow: if nobody chose the level, take the next one down */
      else if (!HOLD.picked && ++HOLD.over > 8) { var order = ['low', 'medium', 'high', 'ultra'], o = order.indexOf(GFX.level); if (o > 0) setQuality(order[o - 1]); }
    } else if (HOLD.fast >= 4) { HOLD.wentUp = true; setScale(up); }
  }
  function graphicsPanel() {
    var g = $('gfxSel'), r = $('resSel'), f = $('fpsSel'); function keep(k, v) { try { if (v === null) localStorage.removeItem(k); else localStorage.setItem(k, v); } catch (e) { } }
    g.value = HOLD.picked ? GFX.level : 'auto'; r.value = GFX.res; f.value = String(GFX.target);
    g.addEventListener('change', function () { HOLD.picked = this.value !== 'auto'; keep('sigma-gfx', HOLD.picked ? this.value : null); setQuality(HOLD.picked ? this.value : 'high'); });
    r.addEventListener('change', function () { GFX.res = this.value; keep('sigma-res', this.value === 'auto' ? null : this.value); setScale(startScale()); });
    f.addEventListener('change', function () { GFX.target = +this.value; keep('sigma-fps', this.value); HOLD.changed = 0; });
  }
