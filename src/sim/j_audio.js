  /* ==========================================================
     CAR SOUND
     v11: a recorded engine with a lumpy idle, rebuilt at six speeds from 800 to 5,000 rpm (tools/engine_bands.py,
     sounds/engine_*.wav, see sounds/CREDITS.md). The game crossfades the two bands either side of the revs and
     plays each only a little faster or slower, so the exhaust note keeps its low burble instead of rising like a
     sped-up tape. A muffler filter opens with the throttle. The v9 synthesised engine plays only until they have loaded. Also plus intake roar, tyre squeal,
     wind, rain and the thump of a collision. Starts on the first key or tap.
     ========================================================== */
  var ENGINE_BANDS = [800, 1250, 1900, 2800, 3900, 5000];
  var Sound = (function () {
    var ctx = null, on = true, started = false, N = {}, lastImpact = 0, heartBpm = 0, nextBeat = 0, heartVol = 0.5, droneG = null;
    function noiseBuf(c, secs) {
      var b = c.createBuffer(1, c.sampleRate * secs, c.sampleRate), d = b.getChannelData(0), last = 0;
      for (var i = 0; i < d.length; i++) { var w = Math.random() * 2 - 1; last = last * 0.6 + w * 0.4; d[i] = last; }
      return b;
    }
    function engineBuffer(c) {
      var sr = c.sampleRate, cyc = 0.12, cycles = 8, n = Math.round(sr * cyc * cycles), d = new Float32Array(n), i, k;
      var res = [[62, 0.05, 1.0], [118, 0.035, 0.55], [205, 0.02, 0.3], [340, 0.012, 0.14], [610, 0.006, 0.06]];   /* Hz at 1,000 rpm, decay s, level */
      var cylGain = [1.0, 0.9, 0.97, 0.86], fireOrder = [0, 2, 3, 1], seed = 7;
      function rnd() { seed = (seed * 16807) % 2147483647; return seed / 2147483647; }
      for (var cy = 0; cy < cycles; cy++) for (k = 0; k < 4; k++) {
        var t0 = (cy * cyc + k * cyc / 4 + (rnd() - 0.5) * 0.0015) * sr, amp = cylGain[fireOrder[k]] * (0.88 + rnd() * 0.24);
        var len = Math.round(sr * 0.11);
        for (i = 0; i < len; i++) {
          var t = i / sr, v = 0;
          for (var r = 0; r < res.length; r++) v += res[r][2] * Math.exp(-t / res[r][1]) * Math.sin(2 * Math.PI * res[r][0] * t);
          v += (rnd() * 2 - 1) * 0.25 * Math.exp(-t / 0.006);      /* the bark of the exhaust valve opening */
          var j = (Math.round(t0) + i) % n; d[j] += v * amp;
        }
      }
      var mx = 0; for (i = 0; i < n; i++) mx = Math.max(mx, Math.abs(d[i]));
      var b = c.createBuffer(1, n, sr), out = b.getChannelData(0);
      for (i = 0; i < n; i++) out[i] = Math.tanh(d[i] / mx * 1.4) * 0.8;
      return b;
    }
    function loopNoise(buf) { var s = ctx.createBufferSource(); s.buffer = buf; s.loop = true; s.start(0, Math.random() * 2); return s; }
    function start() {
      if (started || !on) return;
      var AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      try { ctx = new AC(); } catch (e) { return; }
      started = true;
      var nb = noiseBuf(ctx, 3);
      N.master = ctx.createGain(); N.master.gain.value = 0.9; N.mute = ctx.createBiquadFilter(); N.mute.type = 'lowpass'; N.mute.frequency.value = 19000; N.mute.Q.value = 0.3; N.master.connect(N.mute); N.mute.connect(ctx.destination);
      /* engine (v9): a recorded-style loop instead of raw oscillators. One buffer holds eight engine cycles of a
         four-cylinder at 1,000 rpm: each firing is a short pressure pulse ringing through the exhaust (a few damped
         resonances) with a puff of noise, and each cylinder and cycle differs a little, as real ones do. The loop is
         played faster or slower with the revs, so the exhaust note keeps its character, then muffled by a low-pass
         that opens with the throttle. */
      N.engBuf = engineBuffer(ctx);
      N.engSrc = ctx.createBufferSource(); N.engSrc.buffer = N.engBuf; N.engSrc.loop = true; N.engSrc.playbackRate.value = 0.85;
      N.lp = ctx.createBiquadFilter(); N.lp.type = 'lowpass'; N.lp.Q.value = 0.7;
      N.lp2 = ctx.createBiquadFilter(); N.lp2.type = 'lowpass'; N.lp2.Q.value = 0.5; N.lp2.frequency.value = 2400;
      N.body = ctx.createBiquadFilter(); N.body.type = 'peaking'; N.body.frequency.value = 110; N.body.Q.value = 1.1; N.body.gain.value = 5;
      N.eng = ctx.createGain(); N.eng.gain.value = 0;
      N.gSyn = ctx.createGain(); N.gSyn.gain.value = 1;
      N.engSrc.connect(N.gSyn); N.gSyn.connect(N.body); N.body.connect(N.lp); N.lp.connect(N.lp2); N.lp2.connect(N.eng); N.eng.connect(N.master);
      N.engSrc.start();
      N.gSkid = ctx.createGain(); N.gSkid.gain.value = 0; N.gSkid.connect(N.master);
      function loadLoop(url, done) {
        fetch(url).then(function (r) { if (!r.ok) throw new Error(url); return r.arrayBuffer(); })
          .then(function (a) { return new Promise(function (ok, bad) { ctx.decodeAudioData(a, ok, bad); }); })
          .then(function (b) { var src = ctx.createBufferSource(); src.buffer = b; src.loop = true; src.start(0, Math.random() * b.duration); done(src); })
          .catch(function () {});
      }
      N.bands = []; N.bandsReady = 0;
      ENGINE_BANDS.forEach(function (rpm, i) {
        var g = ctx.createGain(); g.gain.value = 0; g.connect(N.body);
        N.bands[i] = { rpm: rpm, g: g, src: null };
        loadLoop('sounds/engine_' + rpm + '.wav', function (src) { N.bands[i].src = src; src.connect(g); N.bandsReady++; });
      });
      loadLoop('sounds/skid.wav', function (src) { N.sSkid = src; src.connect(N.gSkid); });
      /* intake and exhaust breath */
      N.intake = loopNoise(nb); N.ibp = ctx.createBiquadFilter(); N.ibp.type = 'bandpass'; N.ibp.Q.value = 1.2; N.ig = ctx.createGain(); N.ig.gain.value = 0;
      N.intake.connect(N.ibp); N.ibp.connect(N.ig); N.ig.connect(N.master);
      /* tyres */
      N.tyre = loopNoise(nb); N.tbp = ctx.createBiquadFilter(); N.tbp.type = 'bandpass'; N.tbp.frequency.value = 1150; N.tbp.Q.value = 9; N.tg = ctx.createGain(); N.tg.gain.value = 0;
      N.tyre.connect(N.tbp); N.tbp.connect(N.tg); N.tg.connect(N.master);
      N.sq = ctx.createOscillator(); N.sq.frequency.value = 980; var sqg = ctx.createGain(); sqg.gain.value = 0.25; N.sq.connect(sqg); sqg.connect(N.tg);
      /* road and wind */
      N.road = loopNoise(nb); N.rlp = ctx.createBiquadFilter(); N.rlp.type = 'lowpass'; N.rlp.frequency.value = 260; N.rg = ctx.createGain(); N.rg.gain.value = 0;
      N.road.connect(N.rlp); N.rlp.connect(N.rg); N.rg.connect(N.master);
      N.wind = loopNoise(nb); N.whp = ctx.createBiquadFilter(); N.whp.type = 'bandpass'; N.whp.frequency.value = 700; N.whp.Q.value = 0.5; N.wg = ctx.createGain(); N.wg.gain.value = 0;
      N.wind.connect(N.whp); N.whp.connect(N.wg); N.wg.connect(N.master);
      N.rain = loopNoise(nb); N.rhp = ctx.createBiquadFilter(); N.rhp.type = 'highpass'; N.rhp.frequency.value = 2500; N.rag = ctx.createGain(); N.rag.gain.value = 0;
      N.rain.connect(N.rhp); N.rhp.connect(N.rag); N.rag.connect(N.master);
      N.nb = nb;
      startStrange();
      [N.sq].forEach(function (o) { o.start(); });
    }
    function thump(strength) {
      var s = ctx.createBufferSource(); s.buffer = N.nb;
      var f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 180 + strength * 40;
      var g = ctx.createGain(), t = ctx.currentTime, a = Math.min(1.2, 0.15 + strength * 0.12);
      g.gain.setValueAtTime(a, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.45);
      s.connect(f); f.connect(g); g.connect(N.master); s.start(t, Math.random()); s.stop(t + 0.5);
      /* and a metallic clank on top */
      var o = ctx.createOscillator(), og = ctx.createGain(); o.type = 'square'; o.frequency.setValueAtTime(220 + Math.random() * 120, t); o.frequency.exponentialRampToValueAtTime(60, t + 0.2);
      og.gain.setValueAtTime(a * 0.12, t); og.gain.exponentialRampToValueAtTime(0.001, t + 0.22);
      o.connect(og); og.connect(N.master); o.start(t); o.stop(t + 0.25);
    }
    /* a heartbeat, felt more than heard: two low thumps */
    function beat(t, v) {
      [[0, 1], [0.16, 0.7]].forEach(function (b) {
        var o = ctx.createOscillator(), g = ctx.createGain(); o.type = 'sine';
        o.frequency.setValueAtTime(62, t + b[0]); o.frequency.exponentialRampToValueAtTime(38, t + b[0] + 0.14);
        g.gain.setValueAtTime(0.0001, t + b[0]); g.gain.exponentialRampToValueAtTime(v * b[1], t + b[0] + 0.012); g.gain.exponentialRampToValueAtTime(0.0001, t + b[0] + 0.2);
        o.connect(g); g.connect(N.master); o.start(t + b[0]); o.stop(t + b[0] + 0.25);
      });
    }
    /* a slow pad for the ending and the credits: open fifths drifting between two chords */
    function drone(level) {
      if (!ctx) return;
      if (!droneG) {
        droneG = ctx.createGain(); droneG.gain.value = 0;
        var lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 900; lp.Q.value = 0.4;
        var dl = ctx.createDelay(1.5), fb = ctx.createGain(); dl.delayTime.value = 0.9; fb.gain.value = 0.45;
        lp.connect(droneG); droneG.connect(N.master); droneG.connect(dl); dl.connect(fb); fb.connect(dl); dl.connect(N.master);
        [[38, 0.5], [45, 0.35], [50, 0.28], [57, 0.2], [62, 0.12], [69, 0.06]].forEach(function (n, i) {
          [-6, 5].forEach(function (cents) {
            var o = ctx.createOscillator(), g = ctx.createGain(); o.type = i < 2 ? 'sine' : 'triangle';
            o.frequency.value = 440 * Math.pow(2, (n[0] - 69) / 12); o.detune.value = cents;
            var lfo = ctx.createOscillator(), lg = ctx.createGain(); lfo.frequency.value = 0.05 + i * 0.017; lg.gain.value = n[1] * 0.4;
            g.gain.value = n[1] * 0.5; lfo.connect(lg); lg.connect(g.gain);
            o.connect(g); g.connect(lp); o.start(); lfo.start();
          });
        });
      }
      droneG.gain.setTargetAtTime(on ? level * 0.12 : 0, ctx.currentTime, 2.5);
    }
    function set(param, v, tc) { param.setTargetAtTime(v, ctx.currentTime, tc || 0.04); }
    function update(dt) {
      if (!started || !ctx) return;
      if (ctx.state === 'suspended') return;
      var rpm = Math.max(0, car.rpm), f = rpm / 60 * 2, thr = car.thr, run = car.engineOn && rpm > 300 ? 1 : 0;
      set(N.engSrc.playbackRate, Math.max(0.05, rpm / 1000), 0.06);
      if (N.bandsReady === ENGINE_BANDS.length) {
        /* the two bands either side of the revs, blended at equal power on a log scale */
        var B = ENGINE_BANDS, bi = 0, r0 = Math.max(rpm, 300);
        while (bi < B.length - 2 && r0 > B[bi + 1]) bi++;
        var bt = clamp(Math.log(r0 / B[bi]) / Math.log(B[bi + 1] / B[bi]), 0, 1);
        for (var q = 0; q < B.length; q++) {
          var w = q === bi ? Math.cos(bt * Math.PI / 2) : q === bi + 1 ? Math.sin(bt * Math.PI / 2) : 0, bd = N.bands[q];
          set(bd.g.gain, w * 1.6, 0.05);
          if (w > 0.001 || bd.src.playbackRate.value !== 1) set(bd.src.playbackRate, clamp(r0 / bd.rpm, 0.3, 1.6), 0.05);
        }
        set(N.gSyn.gain, 0, 0.3);
      }
      set(N.lp.frequency, 380 + rpm * 0.2 + thr * (600 + rpm * 0.22), 0.08);
      set(N.eng.gain, on ? run * (0.1 + thr * 0.1 + rpm / 6000 * 0.05) : 0, 0.08);
      set(N.ibp.frequency, 250 + rpm * 0.12); set(N.ig.gain, on ? run * thr * (0.015 + rpm / 6000 * 0.04) : 0, 0.1);
      var v = Math.abs(car.vx);
      var squeal = clamp(Math.max(car.slip - 0.04, (car.skid || 0) - 0.1) * 0.9, 0, 0.32) * clamp(v / 4, 0, 1);
      if (N.sSkid) { set(N.gSkid.gain, on ? squeal * 2.2 : 0, 0.05); set(N.sSkid.playbackRate, 0.9 + Math.min(v, 25) * 0.006, 0.1); set(N.tg.gain, on ? squeal * 0.25 : 0, 0.03); }
      else set(N.tg.gain, on ? squeal : 0, 0.03);
      set(N.tbp.frequency, 1000 + Math.min(v, 25) * 12);
      set(N.rg.gain, on ? Math.min(0.22, v * 0.0075) * (car.surf === 2 ? 2.2 : 1) : 0, 0.1);
      set(N.rlp.frequency, car.surf === 2 ? 600 : 260);
      set(N.wg.gain, on ? Math.min(0.2, v * v * 0.00022) + W.wind * 0.03 : 0, 0.2);
      set(N.rag.gain, on ? W.rain * 0.07 : 0, 0.5);
      if (car.impact > lastImpact + 1.2 && on) thump(car.impact);
      if (heartBpm > 0 && on) {
        if (nextBeat < ctx.currentTime) nextBeat = ctx.currentTime + 0.05;
        if (nextBeat < ctx.currentTime + 0.2) { beat(nextBeat, heartVol); nextBeat += 60 / heartBpm * (1 + (Math.random() - 0.5) * 0.06 * (80 / heartBpm)); }
      }
      lastImpact = car.impact;
      stepStrange(dt);
    }
    /* ---------- v15: people humming, crickets, magpies, a telephone, and a bell ----------
       Everybody near the car hums, each on one note of the chord the radio is playing (or of a slow chord of their own).
       The crickets and the magpies are worked out once into two loops when the sound starts. */
    var hum = [], humT = 0, humI = 0, ringO = null;
    var HUMCH = [[50, 57, 62, 65, 69], [48, 55, 60, 64, 71], [53, 57, 60, 65, 72], [46, 53, 58, 62, 69]];
    function mf(m) { return 440 * Math.pow(2, (m - 69) / 12); }
    function loopOf(secs, fill) { var b = ctx.createBuffer(1, Math.floor(ctx.sampleRate * secs), ctx.sampleRate); fill(b.getChannelData(0), ctx.sampleRate); var s = ctx.createBufferSource(), g = ctx.createGain(); s.buffer = b; s.loop = true; g.gain.value = 0; s.connect(g); g.connect(N.master); s.start(); return g; }
    function startStrange() {
      N.hum = ctx.createGain(); N.hum.gain.value = 1; var hl = ctx.createBiquadFilter(), hp = ctx.createBiquadFilter(); hl.type = 'lowpass'; hl.frequency.value = 520; hl.Q.value = 0.8; hp.type = 'peaking'; hp.frequency.value = 270; hp.Q.value = 2; hp.gain.value = 7;
      var dl = ctx.createDelay(1), fb = ctx.createGain(), wet = ctx.createGain(); dl.delayTime.value = 0.31; fb.gain.value = 0.42; wet.gain.value = 0.4;
      hl.connect(hp); hp.connect(N.hum); N.hum.connect(N.master); N.hum.connect(dl); dl.connect(fb); fb.connect(dl); dl.connect(wet); wet.connect(N.master);
      for (var i = 0; i < 5; i++) {
        var o = ctx.createOscillator(), o2 = ctx.createOscillator(), g = ctx.createGain(), v = ctx.createOscillator(), vg = ctx.createGain(); o.type = 'sawtooth'; o2.type = 'triangle'; o2.detune.value = 7; g.gain.value = 0; v.frequency.value = 4.6 + i * 0.27; vg.gain.value = 11; v.connect(vg); vg.connect(o.detune);
        o.connect(g); o2.connect(g); g.connect(hl); o.start(); o2.start(); v.start(); hum.push({ o: o, o2: o2, g: g, v: 0 });
      }
      N.crick = loopOf(5.3, function (d, sr) { [[4310, 0.41, 0.0, 1], [4675, 0.57, 0.19, 0.6], [3980, 0.83, 0.4, 0.4]].forEach(function (c) { for (var t0 = c[2]; t0 < 5.0; t0 += c[1]) for (var p = 0; p < 3; p++) { var st = Math.floor((t0 + p * 0.036) * sr), n = Math.floor(0.024 * sr); for (var k = 0; k < n && st + k < d.length; k++) d[st + k] += 0.3 * c[3] * Math.sin(k / n * Math.PI) * Math.sin(2 * Math.PI * c[0] * k / sr); } }); });
      /* a magpie's carol: short notes that slide and split in two */
      N.birds = loopOf(23, function (d, sr) { var sd = 5; function r() { sd = (sd * 16807) % 2147483647; return sd / 2147483647; } var t = 0.6; while (t < 21) { var run = 3 + (r() * 5 | 0), lv = 0.12 + 0.2 * r(), base = 700 + 500 * r(); for (var n = 0; n < run && t < 22; n++) { var L = 0.07 + 0.2 * r(), f0 = base * (0.8 + 0.7 * r()), f1 = f0 * (0.75 + 0.6 * r()), N2 = Math.floor(L * sr), st = Math.floor(t * sr), ph = 0, ph2 = 0, sp = 1.21 + 0.3 * r(); for (var k = 0; k < N2; k++) { var x = k / N2, f = f0 + (f1 - f0) * x; ph += 2 * Math.PI * f / sr; ph2 += 2 * Math.PI * f * sp / sr; var e = Math.pow(Math.sin(x * Math.PI), 0.6) * lv; if (st + k < d.length) d[st + k] += e * (0.7 * Math.sin(ph + 0.6 * Math.sin(ph * 2)) + 0.3 * Math.sin(ph2)); } t += L * (0.85 + 0.4 * r()); } t += 1.2 + 4 * r(); } });
    }
    function stepStrange(dt) {
      var night = LIT.uNight.value, town = clamp(coverAt(car.x, car.z) * 3, 0, 1), dry = 1 - W.rain, fr = PEDT.freeze > 0.5 ? 1 : 0, quiet = clamp(1 - Math.abs(car.vx) / 28, 0.15, 1);
      set(N.crick.gain, on ? night * dry * (1 - 0.6 * town) * 0.14 * quiet * (1 - DECAY) * (1 - fr) : 0, fr ? 0.05 : 0.8);
      set(N.birds.gain, on ? (1 - night) * dry * (1 - 0.55 * town) * 0.12 * quiet * Math.max(0, 1 - 1.6 * DECAY) * (1 - fr) : 0, fr ? 0.05 : 0.8);
      humT -= dt; var ch = null;
      if (humT <= 0) { humT = 0.25; var rc = Radio.chord && Radio.chord(); if (rc) ch = [rc[0], rc[2], rc[0] + 12, rc[1] + 12, rc[3] === undefined ? rc[2] + 12 : rc[3] + 12].map(function (m) { while (m > 73) m -= 12; while (m < 45) m += 12; return m; }); else { humI = Math.floor(simTime / 9) % HUMCH.length; ch = HUMCH[humI]; }
        if (fr) ch = [50, 57, 62, 62, 69]; }
      for (var i = 0; i < hum.length; i++) {
        var H = hum[i], p = PEDT.choir[i], v = 0; if (p) { var d = Math.hypot(p.rx - car.x, p.rz - car.z); v = Math.pow(clamp(1 - d / 46, 0, 1), 1.6); }
        if (ch) { set(H.o.frequency, mf(ch[i]), 0.09); set(H.o2.frequency, mf(ch[i]) * 0.5, 0.09); }
        set(H.g.gain, on ? v * (0.038 + 0.07 * fr) * (1 - 0.7 * DECAY) : 0, 0.35);
      }
    }
    /* the double ring of an Australian telephone, and the clunk of picking it up */
    function phone(rings, vol) {
      if (!ctx || !started) return;
      if (!ringO) { ringO = ctx.createGain(); ringO.gain.value = 0; var am = ctx.createGain(), lfo = ctx.createOscillator(), lg = ctx.createGain(); am.gain.value = 0.5; lfo.type = 'square'; lfo.frequency.value = 23; lg.gain.value = 0.5; lfo.connect(lg); lg.connect(am.gain); lfo.start();
        [[1370, 0.5], [1712, 0.4], [3230, 0.16], [4480, 0.08]].forEach(function (q) { var o = ctx.createOscillator(), g = ctx.createGain(); o.frequency.value = q[0]; g.gain.value = q[1]; o.connect(g); g.connect(am); o.start(); }); am.connect(ringO); ringO.connect(N.master); }
      set(ringO.gain, on && rings ? 0.26 * Math.pow(vol, 1.4) : 0, rings ? 0.008 : 0.07);
    }
    function click() { if (ctx && started && on) thump(0.6); }
    /* one low bell, and the notes that hang over it */
    function bell(kind) {
      if (!ctx || !started || !on) return;
      var t = ctx.currentTime + 0.02, root = [0, 38, 41, 36][kind || 1];
      [[1, 0.13, 6], [2.0, 0.08, 5], [2.76, 0.05, 3.5], [4.07, 0.05, 2.6], [5.4, 0.03, 1.6]].forEach(function (q) { var o = ctx.createOscillator(), g = ctx.createGain(); o.frequency.value = mf(root + 12) * q[0]; o.detune.value = (Math.random() - 0.5) * 9; g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(q[1], t + 0.012); g.gain.exponentialRampToValueAtTime(0.0001, t + q[2]); o.connect(g); g.connect(N.mute); o.start(t); o.stop(t + q[2] + 0.1); });
    }
    var hushA = 0;
    function hushTo(a) { if (!ctx || !started || Math.abs(a - hushA) < 0.004) return; hushA = a; set(N.mute.frequency, 19000 * Math.pow(0.05, a), 0.05); }
    /* v12: a page of the street directory turning: a short brush of filtered noise */
    function page() {
      if (!ctx || !N.nb || !on) return;
      var s = ctx.createBufferSource(); s.buffer = N.nb;
      var f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 2600 + Math.random() * 1400; f.Q.value = 0.7;
      var g = ctx.createGain(), t = ctx.currentTime;
      g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.16, t + 0.06); g.gain.exponentialRampToValueAtTime(0.05, t + 0.22); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.42);
      s.connect(f); f.connect(g); g.connect(N.master); s.start(t, Math.random() * 1.5); s.stop(t + 0.45);
    }
    function toggle() { on = !on; if (on && !started) start(); if (ctx && on && ctx.state === 'suspended') ctx.resume(); if (N.master) set(N.master.gain, on ? 0.9 : 0, 0.05); return on; }
    function wake() { if (!started) start(); else if (ctx && ctx.state === 'suspended') ctx.resume(); }
    return { phone: phone, click: click, bell: bell, hush: hushTo, start: start, update: update, toggle: toggle, wake: wake, page: page, isOn: function () { return on; },
             heart: function (bpm, v) { heartBpm = bpm; if (v !== undefined) heartVol = v; }, drone: drone,
             engineMute: function (m) { if (N.master) set(N.master.gain, on ? (m ? 0.35 : 0.9) : 0, 1.5); } };
  })();
