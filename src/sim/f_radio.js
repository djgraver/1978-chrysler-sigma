  /* ==========================================================
     THE RADIO: seven stations with three songs each, in radio/. The songs were written for this game and are played by a
     band that does not exist: Magenta RealTime 2, an open music model, worked from the lead sheets in tools/music/songs.py
     (tools/music/README.md says how). f0_songs.js lists them with their tempo and chords, so that people can walk and hum to them.
     Each station goes on by itself whether anyone listens or not: tune in and you land wherever its song has got to.
     Songs are fetched one at a time, and only for the station the dial is on.
     ========================================================== */
  var Radio = (function () {
    var STATIONS = [
      { f: 88.3, name: 'Nobody, After Midnight', g: 'night' },
      { f: 89.7, name: 'Battery Point Lounge', g: 'lounge' },
      { f: 92.1, name: 'Derwent Disco', g: 'disco' },
      { f: 96.9, name: 'Mountain Soft Rock', g: 'soft' },
      { f: 99.1, name: 'The Winding Hour', g: 'toy' },
      { f: 101.3, name: 'Sandy Bay Funk', g: 'funk' },
      { f: 105.7, name: 'Glam 105', g: 'glam' }
    ];
    var GAP = 1.6;      /* seconds of nothing but the carrier between two songs */
    var wowG = null, warpA = 0, dec = 0, ctx = null, master, music, radioIn, staticG, on = false, freq = 96.9, vol = 0.55, current = null, timer = null;
    var playing = null, tapes = {}, fresh = true, beatBase = 0;
    function init() {
      var AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return false;
      ctx = new AC();
      master = ctx.createGain(); master.gain.value = vol; master.connect(ctx.destination);
      /* the car radio: one speaker in the dash, a little narrow, a little warm. Gentle, so the instruments still sound like themselves. */
      radioIn = ctx.createGain(); radioIn.gain.value = 0;
      var hp = ctx.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 65;
      var lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 11000; lp.Q.value = 0.5;
      var mid = ctx.createBiquadFilter(); mid.type = 'peaking'; mid.frequency.value = 1400; mid.gain.value = 1.2; mid.Q.value = 0.6;
      var sh = ctx.createWaveShaper(), curve = new Float32Array(2049);
      for (var i = 0; i < 2049; i++) { var x = i / 1024 - 1; curve[i] = Math.tanh(x * 1.1) / Math.tanh(1.1); }
      sh.curve = curve;
      music = ctx.createGain(); music.gain.value = 0.62;
      /* v15: the tape it all comes off is old. It drifts a little all the time, and a lot when the town goes quiet; a short echo sits behind it. */
      var wow = ctx.createDelay(0.2), w1 = ctx.createOscillator(), w2 = ctx.createOscillator(), g2 = ctx.createGain(); wow.delayTime.value = 0.03; wowG = ctx.createGain(); wowG.gain.value = WOW; w1.frequency.value = 0.55; w2.frequency.value = 5.1; g2.gain.value = 0.00003;
      w1.connect(wowG); wowG.connect(wow.delayTime); w2.connect(g2); g2.connect(wow.delayTime); w1.start(); w2.start();
      var ec = ctx.createDelay(1), ef = ctx.createGain(), el = ctx.createBiquadFilter(); echoG = ctx.createGain(); ec.delayTime.value = 0.37; ef.gain.value = 0.3; echoG.gain.value = 0.04; el.type = 'lowpass'; el.frequency.value = 1900;
      music.connect(wow); wow.connect(hp); wow.connect(ec); ec.connect(el); el.connect(ef); ef.connect(ec); el.connect(echoG); echoG.connect(hp); hp.connect(lp); lp.connect(mid); mid.connect(sh); sh.connect(radioIn); radioIn.connect(master);
      var nbuf = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate), d = nbuf.getChannelData(0); for (i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
      var ns = ctx.createBufferSource(); ns.buffer = nbuf; ns.loop = true;
      var nb = ctx.createBiquadFilter(); nb.type = 'bandpass'; nb.frequency.value = 2600; nb.Q.value = 0.5;
      staticG = ctx.createGain(); staticG.gain.value = 0;
      ns.connect(nb); nb.connect(staticG); staticG.connect(master); ns.start();
      return true;
    }
    var WOW = 0.0006, echoG = null;
    /* ---------- the stations' own clocks ---------- */
    function shuffle(a) { for (var i = a.length - 1; i > 0; i--) { var j = (Math.random() * (i + 1)) | 0, t = a[i]; a[i] = a[j]; a[j] = t; } return a; }
    /* what a station is playing at the time t: the song and when it began */
    function onAir(st, t) {
      if (!st.list) {
        st.list = shuffle(RADIO_SONGS.filter(function (s) { return s.st === st.g; })); st.i = 0;
        st.at = fresh ? t : t - Math.random() * st.list[0].len * 0.6; st.hold = fresh; fresh = false;     /* the first song of a drive is heard from its start */
      }
      while (t >= st.at + st.list[st.i].len + GAP) { st.at += st.list[st.i].len + GAP; st.i = (st.i + 1) % st.list.length; }
      return { song: st.list[st.i], at: st.at, next: st.list[(st.i + 1) % st.list.length] };
    }
    /* songs in memory: the one playing and the one after it */
    function tape(song) {
      var t = tapes[song.id];
      if (t && !(t.failed && ctx.currentTime > t.failed + 15)) return t;
      t = tapes[song.id] = { buf: null, failed: 0 };
      fetch('radio/' + song.id + '.mp3').then(function (r) { if (!r.ok) throw new Error(song.id); return r.arrayBuffer(); })
        .then(function (a) { return new Promise(function (ok, bad) { ctx.decodeAudioData(a, ok, bad); }); })
        .then(function (b) { t.buf = b; }, function () { t.failed = ctx.currentTime; });
      return t;
    }
    function stop() {
      if (!playing) return;
      var p = playing, t = ctx.currentTime; beatBase = 2 * Math.ceil((beatBase + beatNow()) / 2); playing = null;
      p.g.gain.setTargetAtTime(0, t, 0.04); try { p.src.stop(t + 0.3); } catch (e) { }
    }
    function tick() {
      if (!ctx || !on || !current) return;
      var t = ctx.currentTime, a = onAir(current, t), id;
      if (playing && (playing.song !== a.song || playing.at !== a.at)) stop();
      var tp = tape(a.song), left = a.at + a.song.len - t;
      if (left < 25) tape(a.next);
      for (id in tapes) if (id !== a.song.id && !(id === a.next.id && left < 25)) delete tapes[id];
      if (!playing && tp.buf && left > 0.5) {
        if (current.hold) { a.at = current.at = t + 0.05; current.hold = false; }
        var src = ctx.createBufferSource(), g = ctx.createGain(), t0 = Math.max(t + 0.03, a.at), off = t0 - a.at; src.buffer = tp.buf;
        g.gain.setValueAtTime(off > 0.1 ? 0 : 1, t0); if (off > 0.1) g.gain.linearRampToValueAtTime(1, t0 + 0.35);
        src.connect(g); g.connect(music); src.start(t0, off); playing = { song: a.song, at: a.at, src: src, g: g };
      }
      var wait = !tp.buf; if (wait !== waiting) { waiting = wait; levels(); }
    }
    var waiting = false, sigNow = 0;
    /* where the music is, in seconds since the song's first bar began; the band comes in a moment after the count */
    function songTime() { return playing ? ctx.currentTime - playing.at - playing.song.lag : -1; }
    function beatNow() { var s = songTime(); return s < 0 ? 0 : s * playing.song.bpm / 60; }
    function levels() {
      var t = ctx.currentTime, live = Math.pow(clamp(1 - dec * 1.05, 0, 1), 1.5), sig = waiting ? 0.35 * sigNow : sigNow;
      radioIn.gain.setTargetAtTime(on && current ? sigNow * sigNow * live : 0, t, 0.3);
      staticG.gain.setTargetAtTime(on ? (1 - sig * live) * 0.16 + 0.004 : 0, t, waiting ? 0.3 : 0.12);
    }
    function tuneUpdate() {
      if (!ctx) return;
      var best = null, bd = 9;
      STATIONS.forEach(function (s) { var d = Math.abs(s.f - freq); if (d < bd) { bd = d; best = s; } });
      sigNow = clamp(1 - bd / 0.45, 0, 1);
      if (sigNow <= 0) best = null;
      if (best !== current) { stop(); current = best; waiting = false; }
      levels(); tick();
      updateLabel(sigNow);
    }
    function updateLabel(sig) {
      var lab = $('station'), fq = $('freq');
      if (fq) fq.textContent = freq.toFixed(1);
      if (lab) lab.textContent = !on ? 'Off' : current && sig > 0.25 && dec < 0.9 ? current.name : 'Static…';
      var sl = $('tune'); if (sl && Math.abs(+sl.value - freq) > 0.05) sl.value = freq.toFixed(1);
    }
    return {
      dial: function () { return freq; },
      toggle: function () {
        if (!ctx && !init()) { $('station').textContent = 'No audio here'; return; }
        if (ctx.state === 'suspended') ctx.resume();
        on = !on;
        $('radioPower').setAttribute('aria-pressed', String(on));
        if (on && !timer) timer = setInterval(tick, 100);
        if (!on) stop();
        tuneUpdate();
      },
      seek: function (dir) {
        var list = STATIONS.slice().sort(function (a, b) { return a.f - b.f; }), pickS = null;
        for (var i = 0; i < list.length; i++) { var s = dir > 0 ? list[i] : list[list.length - 1 - i]; if (dir > 0 ? s.f > freq + 0.05 : s.f < freq - 0.05) { pickS = s; break; } }
        if (!pickS) pickS = dir > 0 ? list[0] : list[list.length - 1];
        freq = pickS.f; if (!on) this.toggle(); else tuneUpdate();
      },
      tune: function (f) { freq = f; tuneUpdate(); },
      volume: function (v) { vol = v; if (master) master.gain.setTargetAtTime(v, ctx.currentTime, 0.05); },
      label: function () { updateLabel(0); },
      decay: function (v) { if (Math.abs(v - dec) > 0.001) { dec = v; tuneUpdate(); } },
      isOn: function () { return on; },
      /* the chord that is playing, for people to hum; and how far the tape has slipped */
      chord: function () {
        if (!on || !playing || !current || dec > 0.85) return null;
        var s = playing.song, n = s.bars.split(' '), b = Math.floor(beatNow() / 4); if (songTime() < 0 || b >= n.length) return null;
        return s.chords[n[b]];
      },
      warp: function (a) { if (!wowG || Math.abs(a - warpA) < 0.004) return; warpA = a; wowG.gain.setTargetAtTime(WOW + 0.011 * a, ctx.currentTime, 0.25); echoG.gain.setTargetAtTime(0.04 + 0.3 * a, ctx.currentTime, 0.25); },
      /* where the song is, in beats, for people to walk to */
      beat: function () { return on && playing && current && dec < 0.85 && songTime() >= 0 ? { bpm: playing.song.bpm, beats: beatBase + beatNow() } : null; },
      /* for tests */
      peek: function () { return { song: playing && playing.song.id, t: songTime(), waiting: waiting, tapes: Object.keys(tapes), station: current && current.name }; }
    };
  })();
