"""Write and record the garage radio's six tunes. All of them are original, written for this game.

Needs fluidsynth, the FluidR3 GM sound font (MIT licence), ffmpeg, mido, numpy, scipy.
    python3 compose.py <out folder> [tune ...]
Each instrument is recorded on its own, put through the kind of box it would have had in 1978 (wah, phaser,
tape echo), mixed, squashed onto tape and saved as mp3.
"""
import sys, os, random, subprocess, re, tempfile
import numpy as np, mido
from scipy.io import wavfile
from scipy.signal import butter, sosfilt, sosfiltfilt, lfilter, fftconvolve

SF = '/usr/share/sounds/sf2/FluidR3_GM.sf2'
SR = 44100
N = dict(C=0, D=2, E=4, F=5, G=7, A=9, B=11)

def p(s):
    m = re.match(r'([A-G])([#b]?)(-?\d)$', s)
    return 12 * (int(m[3]) + 1) + N[m[1]] + (m[2] == '#') - (m[2] == 'b')

def mel(txt, at=0.0, v=92, tr=0):
    """'E4/1 r/.5 G4+B4/.5' -> notes. A trailing ! accents, ~ slides up into the note, . shortens it."""
    out, t = [], at
    for w in txt.split():
        if w == '|':
            continue
        q, d = w.split('/'); sh = d.endswith('.') and d.count('.') and d[-2:] != '.5'
        d2 = d.rstrip('!~,'); L = float(d2)
        if q != 'r':
            for n in q.split('+'):
                out.append((t, p(n) + tr, L * (0.45 if ',' in d else 0.92), v + (16 if '!' in d else 0), '~' in d))
        t += L
    return out

class Song:
    def __init__(s, name, bpm, bars, swing=0.0, sig=4, seed=1):
        s.name, s.bpm, s.bars, s.sw, s.sig = name, bpm, bars, swing, sig
        s.st = {}; s.r = random.Random(seed)
    def stem(s, name, prog, gain=1.0, pan=0.0, fx=None, drum=False, rev=0.12, tight=0.006):
        s.st[name] = dict(prog=prog, gain=gain, pan=pan, fx=fx or [], drum=drum, rev=rev, n=[], tight=tight); return name
    def add(s, name, notes, at=0.0):
        s.st[name]['n'] += [(n[0] + at,) + tuple(n[1:]) for n in notes]
    def swing(s, b):
        """push every second sixteenth late"""
        k = b * 4; f = k - np.floor(k); i = int(np.floor(k + 1e-6))
        return b + (s.sw / 4 if i % 2 and abs(k - round(k)) < 1e-3 else 0)
    def render(s, out):
        T = s.bars * s.sig * 60 / s.bpm + 3.0; L = int(T * SR); mix = np.zeros((L, 2)); wet = np.zeros((L, 2))
        for nm, S in s.st.items():
            mid = mido.MidiFile(ticks_per_beat=960); tr = mido.MidiTrack(); mid.tracks.append(tr)
            ch = 9 if S['drum'] else 0; ev = [(0, 0, mido.MetaMessage('set_tempo', tempo=mido.bpm2tempo(s.bpm))), (0, 1, mido.Message('program_change', channel=ch, program=S['prog']))]
            for n in S['n']:
                t = max(0, s.swing(n[0]) + s.r.gauss(0, S['tight']) * s.bpm / 60); v = int(np.clip(n[3] + s.r.gauss(0, 5), 8, 127)); a = int(t * 960); b = int((t + max(0.05, n[2])) * 960)
                if len(n) > 4 and n[4]:
                    for k in range(9): ev.append((a + k * 14, 1, mido.Message('pitchwheel', channel=ch, pitch=int(-6000 * (1 - k / 8)))))
                ev += [(a, 2, mido.Message('note_on', channel=ch, note=n[1], velocity=v)), (b, 0, mido.Message('note_off', channel=ch, note=n[1], velocity=0))]
            ev.sort(key=lambda e: (e[0], e[1])); t0 = 0
            for t, _, m in ev: m.time = t - t0; t0 = t; tr.append(m)
            d = tempfile.mkdtemp(); mid.save(d + '/a.mid')
            subprocess.run(['fluidsynth', '-ni', '-g', '0.7', '-R', '0', '-C', '0', '-r', str(SR), '-F', d + '/a.wav', SF, d + '/a.mid'], check=True, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
            x = wavfile.read(d + '/a.wav')[1].astype(np.float64) / 32768; x = np.pad(x, ((0, max(0, L - len(x))), (0, 0)))[:L]
            for f in S['fx']: x = f(x, s)
            rms = np.sqrt(np.mean(x[np.abs(x).max(1) > 1e-3] ** 2)) if np.abs(x).max() > 1e-3 else 1
            x = x / rms * 0.1 * S['gain']; pan = S['pan']; x[:, 0] *= np.cos((pan + 1) * np.pi / 4) * 1.414; x[:, 1] *= np.sin((pan + 1) * np.pi / 4) * 1.414
            mix += x; wet += x * S['rev']
        mix += plate(wet)
        master(mix, out, s.name, s.bpm)

# ---------- the boxes ----------
def wah(depth=1.0, rate=None):
    """an envelope wah: opens as the note is hit; with a rate in beats, a foot rocking in time"""
    def f(x, s):
        m = x.mean(1); e = np.abs(m); a = np.exp(-1 / (0.006 * SR)); r = np.exp(-1 / (0.09 * SR)); env = lfilter([1 - r], [1, -r], np.maximum(e, 0)); env /= env.max() + 1e-9
        t = np.arange(len(m)) / SR
        if rate: env = 0.5 - 0.5 * np.cos(2 * np.pi * t * s.bpm / 60 / rate)
        fc = 380 + 1900 * depth * np.clip(env * (1.0 if rate else 2.2), 0, 1); out = np.zeros_like(m); B = 256; lo = bp = 0.0; q = 0.28
        g = 2 * np.sin(np.pi * np.minimum(fc, 9000) / SR)
        for i in range(len(m)):
            lo += g[i] * bp; hi = m[i] - lo - q * bp; bp += g[i] * hi; out[i] = bp * 0.9 + lo * 0.25
        return np.stack([out, out], 1) * 0.8 + x * 0.2
    return f

def phaser(rate=0.35, mix=0.5):
    def f(x, s):
        t = np.arange(len(x)) / SR; out = np.empty_like(x)
        for c in (0, 1):
            fc = 300 + 1300 * (0.5 + 0.5 * np.sin(2 * np.pi * rate * t + c * 1.3)); a = (np.tan(np.pi * fc / SR) - 1) / (np.tan(np.pi * fc / SR) + 1); y = x[:, c].copy(); z = [0.0] * 4
            y0 = y.tolist(); al = a.tolist(); o = [0.0] * len(y0)
            for i, v in enumerate(y0):
                k = al[i]
                for j in range(4): w = v - k * z[j]; v = k * w + z[j]; z[j] = w
                o[i] = v
            out[:, c] = x[:, c] * (1 - mix * 0.5) + np.array(o) * mix
        return out
    return f

def echo(beats=0.75, fb=0.4, mix=0.35):
    def f(x, s):
        d = int(beats * 60 / s.bpm * SR); y = x.copy(); w = x.copy(); sos = butter(2, [300, 2800], 'band', fs=SR, output='sos')
        for k in range(1, 6):
            w = sosfilt(sos, np.roll(w, d, 0), axis=0) * (1.0 if k == 1 else fb); w[:d] = 0; y += w[:, ::(-1 if k % 2 else 1)] * mix
        return y
    return f

def drive(g=3.0):
    return lambda x, s: np.tanh(x / (np.abs(x).max() + 1e-9) * g) / g * 1.5
def eq(lo=None, hi=None):
    def f(x, s):
        if lo: x = sosfilt(butter(2, lo, 'high', fs=SR, output='sos'), x, axis=0)
        if hi: x = sosfilt(butter(2, hi, 'low', fs=SR, output='sos'), x, axis=0)
        return x
    return f
def chorus(x, s):
    t = np.arange(len(x)); out = x.copy()
    for c, ph in ((0, 0), (1, 1.6)):
        d = (0.012 + 0.0025 * np.sin(2 * np.pi * 0.7 * t / SR + ph)) * SR; out[:, c] += 0.6 * np.interp(t - d, t, x[:, c])
    return out * 0.7
def leslie(rate=6.2):
    def f(x, s):
        t = np.arange(len(x)); r = 2 * np.pi * rate * t / SR; out = np.empty_like(x)
        for c, ph in ((0, 0), (1, 2.2)):
            d = (0.004 + 0.0006 * np.sin(r + ph)) * SR; out[:, c] = np.interp(t - d, t, x[:, c]) * (0.82 + 0.18 * np.sin(r + ph + 1.2))
        return out
    return f

def plate(x):
    rng = np.random.default_rng(3); n = int(1.5 * SR); t = np.arange(n) / SR
    ir = rng.standard_normal((n, 2)) * np.exp(-t * 4.6)[:, None]; ir = sosfilt(butter(2, [260, 6500], 'band', fs=SR, output='sos'), ir, axis=0); ir /= np.sqrt((ir ** 2).sum(0))
    ir = np.pad(ir, ((int(0.018 * SR), 0), (0, 0)))
    return np.stack([fftconvolve(x[:, c], ir[:, c])[:len(x)] for c in (0, 1)], 1)

def master(x, out, name, bpm):
    x = sosfilt(butter(2, 34, 'high', fs=SR, output='sos'), x, axis=0)
    # a slow compressor, then tape: soft clipping, a little top off, and the faintest wow
    m = np.abs(x).max(1); env = lfilter([1 - np.exp(-1 / (0.05 * SR))], [1, -np.exp(-1 / (0.05 * SR))], m); th = np.percentile(env, 70); g = np.where(env > th, (np.maximum(env, 1e-9) / th) ** -0.4, 1.0)
    x = x * g[:, None]; x /= np.percentile(np.abs(x), 99.7); x = np.tanh(x * 1.05)
    x = sosfilt(butter(1, 11500, 'low', fs=SR, output='sos'), x, axis=0) + 0.25 * sosfilt(butter(1, 160, 'low', fs=SR, output='sos'), x, axis=0)
    t = np.arange(len(x)); w = t + SR * 0.0004 * np.sin(2 * np.pi * 0.55 * t / SR); x = np.stack([np.interp(w, t, x[:, c]) for c in (0, 1)], 1)
    n = int(2.2 * SR); x[-n:] *= np.linspace(1, 0, n)[:, None] ** 1.5; x = x / np.abs(x).max() * 0.89
    f = tempfile.mktemp('.wav'); wavfile.write(f, SR, (x * 32767).astype(np.int16))
    subprocess.run(['ffmpeg', '-y', '-loglevel', 'error', '-i', f, '-codec:a', 'libmp3lame', '-b:a', '112k', '-joint_stereo', '1', '-metadata', 'title=' + name, '-metadata', 'artist=The Sigma Shed', out], check=True)
    print(out, round(len(x) / SR, 1), 's', os.path.getsize(out) // 1024, 'KB', 'rms %.3f' % np.sqrt((x ** 2).mean()))

# ---------- drums ----------
K, SN, CH, OH, PH, CR, RD, CL, TB, CB, SS = 36, 38, 42, 46, 44, 49, 51, 39, 54, 56, 37
def grid(txt, note, v=95, step=0.25):
    """'x...X..o' one character a sixteenth: X loud, x normal, o quiet ghost"""
    return [(i * step, note, 0.1, dict(X=v + 18, x=v, o=v - 48)[c]) for i, c in enumerate(txt) if c in 'Xxo']
def kit(s, st, bars, rows, at=0):
    for b in range(bars):
        for n, pat in rows.items():
            q = pat if isinstance(pat, str) else pat[b % len(pat)]
            s.add(st, grid(q, n, 88 if n in (CH, OH, TB, RD, PH) else 104), (at + b) * s.sig)
def fill(s, st, bar, kind=0):
    f = [[(2, SN), (2.25, SN), (2.5, 48), (2.75, 48), (3, 45), (3.25, 45), (3.5, 43), (3.75, 43)], [(3, SN), (3.25, SN), (3.5, SN), (3.75, 45)], [(2.5, SN), (3, 48), (3.25, 47), (3.5, 45), (3.75, 41)]][kind]
    s.add(st, [(t, n, 0.2, 100 + i * 2) for i, (t, n) in enumerate(f)], bar * s.sig); s.add(st, [(0, CR, 1.5, 104)], (bar + 1) * s.sig)

def chord(names, at, dur, v=70): return [(at, p(n), dur, v) for n in names.split()]

# ---------- the tunes ----------
def astron_strut():
    s = Song('Astron Strut', 103, 52, swing=0.24, seed=4)
    d = s.stem('dr', 0, 1.25, drum=True, rev=0.06); cg = s.stem('conga', 0, 0.45, 0.45, drum=True, rev=0.15)
    b = s.stem('bass', 33, 1.15, rev=0.0, fx=[drive(1.6), eq(None, 3200)]); c = s.stem('clav', 7, 0.62, -0.5, [wah(1.1)], rev=0.05)
    g = s.stem('gtr', 28, 0.42, 0.55, [wah(0.9, 1.0)], rev=0.06); h = s.stem('brass', 61, 0.72, 0.1, [drive(1.3), eq(220, 6500)], rev=0.25)
    e = s.stem('rhodes', 4, 0.45, 0.2, [phaser(0.4, 0.6)], rev=0.15); sx = s.stem('sax', 66, 0.62, -0.1, [eq(180, 5200)], rev=0.3)
    A = {K: ['X.x....x..X.....', 'X.x....x.xX...x.'], SN: '....X.oo.o..X..o', CH: 'x.xxx.xxx.xxx.x.', OH: '..............x.'}
    B = {K: 'X..x..x.X..x..x.', SN: '....X..o.o..X.oo', CH: 'xxxxxxxxxxxxxxxx'}
    kit(s, d, 4, A, 0); fill(s, d, 3, 1); kit(s, d, 16, A, 4); fill(s, d, 11, 0); fill(s, d, 19, 2); kit(s, d, 8, B, 20); fill(s, d, 27, 0); kit(s, d, 8, A, 28)
    kit(s, d, 4, {K: 'X.x....x..X.....', SN: '....X.oo.o..X..o', CB: 'x...x...x...x...'}, 36); fill(s, d, 39, 0); kit(s, d, 8, B, 40); fill(s, d, 47, 0); kit(s, d, 4, A, 48)
    for bar in range(4, 52): s.add(cg, grid('..x..xo.x..x.xx.', 63, 80) + grid('x..o....o..o....', 64, 80), bar * 4)
    a1 = mel('E2/.5! r/.25 E2/.25, G2/.25 r/.25 A2/.25 B2/.25~ r/.5 D3/.25 E3/.25, r/.25 D3/.25 B2/.25 G2/.25', v=100); a2 = mel('A1/.5! r/.25 A2/.25, r/.25 G2/.25 A2/.25 C#3/.25 r/.25 E3/.25 D3/.25 C#3/.25 A2/.25 G2/.25 F#2/.25 D#2/.25', v=100)
    bl = {'C': 'C2/.75! C3/.25, r/.25 G2/.25 A#2/.25 C3/.25 r/.5 E2/.25 G2/.25 A2/.5 A#2/.5', 'B': 'B1/.75! B2/.25, r/.25 F#2/.25 A2/.25 B2/.25 r/.5 D#2/.25 F#2/.25 A2/.25 B2/.25 D3/.25 D#3/.25', 'A': 'A1/.75! A2/.25, r/.25 E2/.25 G2/.25 A2/.25 r/.5 C#2/.25 E2/.25 G2/.5 G#2/.5'}
    ca = mel('r/.25 E4+G4+D5/.25, r/.25 E4+G4/.25, r/.25 B3/.25, D4/.25, E4+G4+B4/.25! r/.25 E4/.25, G4+D5/.25, r/.25 E4+G4+D5/.25, r/.25 B3/.25, D4/.25,', v=88); cb = mel('r/.25 E4+G4+C#5/.25, r/.25 E4+G4/.25, r/.25 A3/.25, C#4/.25, G4+C#5/.25! r/.25 E4/.25, G4+B4/.25, r/.25 E4+G4+C#5/.25, r/.25 A3/.25, G3/.25,', v=88)
    for i in range(1, 26):
        if 20 <= 2 * i < 28 or 2 * i >= 40 and 2 * i < 48: continue
        s.add(b, a1, 2 * i * 4); s.add(b, a2, (2 * i + 1) * 4)
        if not 36 <= 2 * i < 40: s.add(c, ca, 2 * i * 4); s.add(c, cb, (2 * i + 1) * 4)
        if 2 * i >= 8 and not 36 <= 2 * i < 40: s.add(g, grid('x.xoxx.ox.xoxxox', p('E5'), 84) + grid('....x...x...x..x', p('B4'), 80), 2 * i * 4); s.add(g, grid('x.xoxx.ox.xoxxox', p('E5'), 84) + grid('....x...x...x..x', p('C#5'), 80), (2 * i + 1) * 4)
    for st in (20, 40):
        for k, q in enumerate('CCBBAACB'):
            s.add(b, mel(bl[q], v=100), (st + k) * 4); v = dict(C='A#3 D4 E4 G4', B='A3 D4 D#4 F#4', A='G3 C#4 E4 F#4')[q]
            for t, L in ((0, 0.6), (1.75, 0.3), (2.5, 1.2)): s.add(e, chord(v, t, L, 76), (st + k) * 4)
            s.add(h, chord(dict(C='E4 A#4 D5', B='D#4 A4 D5', A='C#4 G4 B4')[q], 0, 0.3, 100) + chord(dict(C='E4 A#4 E5', B='D#4 A4 F#5', A='C#4 G4 E5')[q], 1.75, 0.2, 108) + (chord(dict(C='E4 A#4 G5', B='D#4 A4 F#5', A='C#4 G4 E5')[q], 3.5, 0.45, 112) if k % 2 else []), (st + k) * 4)
    hook = 'r/.5 B4/.25, D5/.25, E5/.5! r/.25 G5/.25~ E5/.25 D5/.25 B4/.25, r/.25 E5/.75 r/.25 | r/.5 A4/.25, B4/.25, C#5/.5! r/.25 E5/.25~ C#5/.25 B4/.25 A4/.25 G4/.25 E4/.75 r/.25'
    hook2 = 'r/.5 B4/.25, D5/.25, E5/.25 G5/.25 A5/.25! B5/.5~ A5/.25 G5/.25 E5/.25, D5/.75 r/.25 | r/.5 E5/.25, G5/.25, A5/.5! G5/.25 E5/.25 C#5/.25 B4/.25 A4/.25 G4/.25 E4/1'
    for bar, q in ((12, hook), (14, hook2), (16, hook), (18, hook2), (28, hook), (30, hook2), (48, hook), (50, hook)): s.add(h, mel(q, v=98), bar * 4)
    s.add(sx, mel('r/1 E5/1.5~ D5/.25 B4/.25 A4/.5 G4/.5 | A4/.25 B4/.25 r/.5 G4/.5 E4/1.5 r/1 | r/.5 G4/.25 A4/.25 A#4/.25 B4/.75~ D5/.5 E5/1 r/.5 | G5/.5~ E5/.25 D5/.25 E5/.5 C#5/.5 A4/1.5 r/.5', v=100), 32 * 4)
    s.add(sx, mel('C5/.5 E5/.5 G5/1~ A#5/.5 G5/.5 E5/1 | D5/.75 C5/.25 A#4/.5 G4/.5 A4/2 | B4/.5 D#5/.5 F#5/1~ A5/.5 F#5/.5 D#5/1 | D5/.5 B4/.5 A4/.5 F#4/.5 B4/2 | A4/.5 C#5/.5 E5/1~ G5/.5 E5/.5 C#5/1 | B4/.5 A4/.5 G4/.5 E4/.5 A4/2 | C5/.5 D5/.25 E5/.25 G5/.5 A#5/.5 C6/1.5~ r/.5 | B5/.5 A5/.25 F#5/.25 D#5/.5 B4/.5 D#5/1 F#5/1', v=96), 40 * 4)
    return s

def lonsdale_line():
    s = Song('Lonsdale Line', 120, 64, seed=7)
    d = s.stem('dr', 0, 1.2, drum=True, rev=0.05); pc = s.stem('perc', 0, 0.5, -0.4, drum=True, rev=0.12); b = s.stem('bass', 33, 1.05, fx=[drive(1.5), eq(None, 2800)], rev=0)
    st = s.stem('str', 48, 0.85, 0.15, [chorus, eq(200, 8000)], rev=0.35); g = s.stem('gtr', 27, 0.42, -0.55, [chorus, eq(350, 7000)], rev=0.08); e = s.stem('ep', 4, 0.5, 0.35, [phaser(0.25, 0.5)], rev=0.12)
    br = s.stem('brass', 61, 0.6, -0.1, [eq(200, 6500)], rev=0.25); fl = s.stem('flute', 73, 0.5, 0.05, rev=0.4)
    D = {K: 'X...X...X...X...', SN: '....X.......X..o', CH: 'x.o.x.o.x.o.x.o.', OH: '..X...X...X...X.', CL: '....x.......x...'}
    kit(s, d, 64, D); [fill(s, d, q, k) for q, k in ((7, 1), (15, 0), (23, 1), (31, 0), (39, 2), (47, 0), (55, 0))]
    for bar in range(64): s.add(pc, grid('x.x.x.x.x.x.x.x.', TB, 74) + grid('..x..x....x.x..x', 63, 78) + grid('x......x.x......', 64, 78), bar * 4)
    V = [('C2', 'Eb4 G4 Bb4 D5'), ('F2', 'Eb4 A4 C5 D5'), ('Bb1', 'D4 F4 A4 C5'), ('Eb2', 'D4 G4 Bb4 F5'), ('Ab1', 'C4 Eb4 G4 Bb4'), ('D2', 'C4 F4 Ab4 D5'), ('G1', 'B3 F4 Ab4 Eb5'), ('G1', 'B3 F4 G4 D5')]
    C = [('Ab1', 'C4 Eb4 G4 C5'), ('Bb1', 'D4 F4 Ab4 D5'), ('G1', 'Bb3 D4 F4 Bb4'), ('C2', 'Bb3 Eb4 G4 C5'), ('Ab1', 'C4 Eb4 G4 C5'), ('Bb1', 'D4 F4 Ab4 D5'), ('C2', 'Bb3 Eb4 G4 C5'), ('G1', 'B3 F4 G4 D5')]
    form = [V, V, C, V, V, C, C, V]
    for k, F in enumerate(form):
        for i, (r, v) in enumerate(F):
            t = (k * 8 + i) * 4; R = p(r)
            if k or i >= 4: s.add(b, [(j * 0.5, R + (12 if j % 2 else 0), 0.3 if j % 2 else 0.42, 104 if j % 2 == 0 else 94) for j in range(7)] + [(3.5, R + 10, 0.2, 92), (3.75, R + 12, 0.2, 96)], t)
            s.add(g, [x for j, q in enumerate('..x.x.xx..x.x.x.') if q == 'x' for x in chord(' '.join(v.split()[1:]), j / 4, 0.12, 78 + 8 * (j % 4 == 2))], t)
            s.add(e, chord(v, 0, 1.4, 66) + chord(v, 2.5, 0.9, 60), t)
            if F is C: s.add(st, chord(v, 0, 3.8, 74), t)
    line = 'r/.5 G5/.5 Bb5/.5 C6/1! Bb5/.5 G5/.5 F5/.5 | A5/1.5 G5/.25 F5/.25 Eb5/.5 F5/1.5 | r/.5 F5/.5 A5/.5 Bb5/1! A5/.5 F5/.5 D5/.5 | G5/1.5 F5/.25 D5/.25 Eb5/.5 D5/1.5 | r/.5 C5/.5 Eb5/.5 G5/1! Bb5/.5 G5/.5 Eb5/.5 | F5/1.5 Eb5/.25 D5/.25 C5/.5 Ab5/1.5 | G5/.5 F5/.5 Eb5/.5 D5/.5 Ab5/1! G5/1 | B4/.25 C5/.25 D5/.25 Eb5/.25 F5/.25 G5/.25 Ab5/.25 B5/.25 D6/1 r/1'
    ch = 'Eb5/.75! Eb5/.75 F5/.5 G5/1 Eb5/1 | F5/.75! F5/.75 G5/.5 Ab5/1 F5/1 | D5/.75! D5/.75 Eb5/.5 F5/1 D5/1 | Eb5/2 r/.5 C5/.5 D5/.5 Eb5/.5 | Eb5/.75! Eb5/.75 F5/.5 G5/1 Bb5/1 | Ab5/.75! G5/.75 F5/.5 D5/2 | C5/.5 D5/.5 Eb5/.5 G5/.5 C6/2! | B5/.5 G5/.5 F5/.5 D5/.5 G5/2'
    for k in (1, 3, 4, 7): s.add(st, mel(line, v=96) + ([(x[0], x[1] - 12, *x[2:]) for x in mel(line, v=80)] if k > 1 else []), k * 32)
    for k in (2, 5, 6): s.add(br, mel(ch, v=98) + [(x[0], x[1] - 5 if (x[1] % 12) in (0, 3, 7) else x[1] - 4, *x[2:]) for x in mel(ch, v=78)], k * 32)
    s.add(fl, mel(line, v=90, tr=12), 6 * 32); return s

def kingston_beach():
    s = Song('Kingston Beach Sunday', 88, 44, swing=0.12, seed=2)
    d = s.stem('dr', 0, 0.95, drum=True, rev=0.1); b = s.stem('bass', 35, 1.0, fx=[eq(None, 2200)], rev=0.02); e = s.stem('rhodes', 4, 0.9, -0.2, [chorus, phaser(0.18, 0.35)], rev=0.22)
    g = s.stem('gtr', 25, 0.45, 0.55, rev=0.15); st = s.stem('str', 48, 0.5, 0, [chorus, eq(250, 6000)], rev=0.45); sx = s.stem('sax', 65, 0.72, 0.1, [eq(200, 6000)], rev=0.35); vb = s.stem('vibes', 11, 0.4, 0.3, rev=0.35)
    D = {K: 'X......xX.x.....', SS: '....x.......x...', CH: 'x.x.x.x.x.x.x.x.', RD: ''}; E2 = {K: 'X..x...xX.x....x', SN: '....X.......X..o', CH: 'x.xxx.x.x.xxx.x.', TB: '....x.......x...'}
    kit(s, d, 12, D); fill(s, d, 11, 1); kit(s, d, 8, E2, 12); kit(s, d, 8, D, 20); fill(s, d, 19, 2); fill(s, d, 27, 1); kit(s, d, 16, E2, 28); fill(s, d, 35, 2)
    V = [('D2', 'F#4 A4 C#5 E5'), ('B1', 'F#4 A4 C#5 D5'), ('G1', 'F#4 A4 B4 D5'), ('A1', 'E4 G4 B4 D5')]
    C = [('G1', 'F#4 B4 D5 A5'), ('F#1', 'E4 A4 C#5 E5'), ('E1', 'D4 G4 B4 F#5'), ('A1', 'C#4 G4 B4 E5'), ('G1', 'F#4 B4 D5 A5'), ('F#1', 'E4 A#4 D5 E5'), ('B1', 'D4 A4 C#5 F#5'), ('A1', 'D4 G4 B4 E5')]
    seq = V * 3 + C + V * 2 + C + C
    for i, (r, v) in enumerate(seq):
        t = i * 4; R = p(r); s.add(b, [(0, R, 1.4, 96), (1.5, R + 7, 0.45, 84), (2, R + 12, 0.8, 90), (3, R + 7, 0.4, 82), (3.5, R + 9 if i % 2 else R + 5, 0.4, 84)], t)
        s.add(e, chord(v, 0, 2.2, 74) + chord(v, 2.5, 1.3, 64) + [(1.5, p(v.split()[-1]) + 12, 0.4, 56)], t); w = v.split()
        s.add(g, [(j * 0.5, p(w[q]) - 12, 0.7, 70 + 10 * (j % 4 == 0)) for j, q in enumerate([0, 2, 1, 3, 2, 1, 3, 2])], t)
        if i >= 12: s.add(st, chord(v, 0, 3.9, 58), t)
    a = 'r/1 A5/1~ F#5/.5 E5/.5 D5/1 | C#5/.5 D5/.5 F#5/2 r/1 | r/1 B5/1~ A5/.5 F#5/.5 D5/1 | E5/.5 F#5/.5 E5/.5 C#5/.5 B4/1 A4/1'; a2 = 'r/1 A5/.5 B5/.5 C#6/1~ A5/1 | B5/.75 A5/.25 F#5/2 r/1 | G5/.5 F#5/.5 D5/.5 B4/.5 A4/1.5 r/.5 | B4/.5 C#5/.5 D5/.5 E5/.5 A5/2'
    c = 'B5/1.5 A5/.5 F#5/1 D5/1 | C#5/.5 E5/.5 A5/2 r/1 | G5/1.5 F#5/.5 E5/1 B4/1 | C#5/.5 E5/.5 G5/1 E5/2 | B5/1.5 A5/.5 F#5/1 A5/1 | A#5/1 E5/.5 F#5/.5 G5/1 E5/1 | F#5/2~ E5/.5 D5/.5 C#5/.5 B4/.5 | A4/.5 B4/.5 D5/.5 E5/.5 A5/2'
    for bar, q in ((4, a), (8, a2), (12, c), (24, a2), (28, c), (36, c)): s.add(sx, mel(q, v=90), bar * 4)
    s.add(vb, mel(a, v=80) + mel(a2, 0, v=0)[:0], 20 * 4); s.add(vb, mel(c, v=66, tr=12), 36 * 4); return s

def midland_highway():
    s = Song('Midland Highway', 132, 72, seed=9)
    d = s.stem('dr', 0, 1.0, drum=True, rev=0.08); b = s.stem('bass', 34, 1.0, fx=[drive(1.6), eq(None, 3000)], rev=0); a = s.stem('ac', 25, 0.6, -0.55, rev=0.1); a2 = s.stem('ac2', 25, 0.5, 0.6, rev=0.1)
    l = s.stem('lead', 29, 0.62, 0.12, [eq(180, 5200), echo(0.5, 0.3, 0.2)], rev=0.25); l2 = s.stem('lead2', 29, 0.45, -0.25, [eq(180, 5200)], rev=0.25); o = s.stem('organ', 16, 0.42, 0.2, [leslie(6.4)], rev=0.15); pn = s.stem('piano', 0, 0.45, -0.15, rev=0.12)
    D = {K: 'X.....x.X.......', SN: '....X.......X...', CH: 'x.x.x.x.x.x.x.x.'}; E2 = {K: 'X..x....X..x..x.', SN: '....X.......X..o', RD: 'x.x.x.x.x.x.x.x.', TB: '....x.......x...'}
    kit(s, d, 4, {CH: 'x.x.x.x.x.x.x.x.', K: 'X.......X.......'}); kit(s, d, 20, D, 4); kit(s, d, 8, E2, 24); kit(s, d, 16, D, 32); kit(s, d, 16, E2, 48); kit(s, d, 8, D, 64); [fill(s, d, q, k) for q, k in ((3, 1), (11, 1), (23, 0), (31, 2), (47, 0), (55, 1), (63, 0))]
    Q = dict(G=('G1', 'G3 B3 D4 G4 B4'), C=('C2', 'G3 C4 E4 G4 C5'), D=('D2', 'A3 D4 F#4 A4 D5'), Em=('E2', 'G3 B3 E4 G4 B4'), Am=('A1', 'A3 C4 E4 A4 C5'), Bm=('B1', 'F#3 B3 D4 F#4 B4'), F=('F1', 'A3 C4 F4 A4 C5'))
    V = 'G G C C G D C G'.split(); C = 'C D Bm Em C D G G'.split(); Bd = 'Em Em C C Am Am D D'.split()
    seq = V[:4] + V + V + ['C', 'D', 'G', 'G'] + C + V + V + C + C + V
    seq = seq[:72]
    for i, c in enumerate(seq):
        r, v = Q[c]; t = i * 4; R = p(r); s.add(b, [(0, R, 0.9, 100), (1, R, 0.4, 84), (1.5, R + 7, 0.4, 88), (2, R + 12, 0.9, 94), (3, R + 7, 0.45, 88), (3.5, R + (9 if c != 'Em' else 10), 0.4, 88)], t)
        for st, pat, up in ((a, 'X.xxx.xxX.xxx.xx', 0), (a2, 'X...x.x.X...x.xx', 12)):
            for j, q in enumerate(pat):
                if q in 'xX':
                    w = v.split(); w = w if j % 4 == 0 else w[1:] if j % 2 == 0 else w[2:]; dn = j % 2 == 0
                    s.add(st, [(j / 4 + (k if dn else len(w) - k) * 0.012, p(n) + (up if k < 3 else 0), 0.4, (84 if q == 'X' else 62) + 5 * dn) for k, n in enumerate(w)], t)
        if i >= 12: s.add(o, chord(' '.join(v.split()[1:]), 0, 3.95, 56), t)
        if i >= 24: s.add(pn, [x for tt in (0, 1.5, 2.5, 3.5) for x in chord(' '.join(v.split()[2:]), tt, 0.4, 72)], t)
    v1 = 'B4/.5 D5/.5 G5/1~ E5/.5 D5/.5 B4/1 | A4/.5 B4/.5 D5/1~ B4/2 | r/.5 E5/.5 G5/1~ A5/.5 G5/.5 E5/1 | D5/.5 E5/.5 G5/1 E5/2 | B4/.5 D5/.5 G5/1~ B5/.5 A5/.5 G5/1 | F#5/1 E5/.5 D5/.5 A5/2~ | G5/.5 E5/.5 D5/.5 C5/.5 E5/1 D5/1 | B4/.5~ A4/.5 G4/3'
    v2 = 'E5/1.5 D5/.5 C5/1 E5/1 | F#5/1.5 E5/.5 D5/1 F#5/1 | D5/1.5 F#5/.5 B5/1~ F#5/1 | G5/2 E5/2 | E5/1.5 D5/.5 C5/1 G5/1 | A5/1.5 F#5/.5 D5/1 A5/1 | B5/1~ A5/.5 G5/.5 D5/1 B4/1 | G4/.5 A4/.5 B4/.5 D5/.5 G5/2'
    s.add(l, mel(v1, v=92), 12 * 4); s.add(l, mel(v2, v=96), 24 * 4); s.add(l, mel(v1, v=92, tr=0), 40 * 4)
    for k in (48, 56): s.add(l, mel(v2, v=98), k * 4); s.add(l2, [(x[0], x[1] - (4 if x[1] % 12 in (11, 4, 6) else 3), *x[2:]) for x in mel(v2, v=84)], k * 4)
    s.add(l, mel(v1, v=92), 64 * 4); s.add(l2, [(x[0], x[1] - (4 if x[1] % 12 in (11, 4, 6) else 3 if x[1] % 12 != 9 else 3), *x[2:]) for x in mel(v1, v=78)], 64 * 4); return s

def organ_pipes():
    s = Song('The Organ Pipes', 116, 60, sig=3.5, seed=5)
    d = s.stem('dr', 0, 1.1, drum=True, rev=0.12); b = s.stem('bass', 34, 1.0, fx=[drive(2.2), eq(None, 2600)], rev=0.02); o = s.stem('organ', 18, 0.8, -0.2, [drive(1.6), leslie(5.8), eq(140, 5500)], rev=0.25)
    m = s.stem('moog', 81, 0.6, 0.15, [eq(120, 3400), echo(0.75, 0.45, 0.4)], rev=0.3); ch = s.stem('choir', 52, 0.6, 0.1, [chorus, eq(160, 4200)], rev=0.6); q = s.stem('seq', 38, 0.5, 0.45, [phaser(0.15, 0.7), eq(150, 3200)], rev=0.15); e = s.stem('ep', 4, 0.5, -0.4, [chorus], rev=0.35)
    D = {K: 'X..x..x...x...', SN: '....X.....X..o', RD: 'x.x.x.x.x.x.x.'}; H = {K: 'X.....X...x...', SN: '....X.......X.', CR: ['X.............', '', '', ''], CH: 'x.x.x.x.x.x.x.'}
    kit(s, d, 20, D, 8); kit(s, d, 12, H, 28); kit(s, d, 16, D, 44); [fill2(s, d, k) for k in (7, 15, 27, 39, 51)]
    R = {'Am': ('A1', 'A3 C4 E4 A4'), 'F': ('F1', 'A3 C4 F4 A4'), 'G': ('G1', 'B3 D4 G4 B4'), 'Dm': ('D2', 'A3 D4 F4 A4'), 'E': ('E1', 'G#3 B3 E4 G#4'), 'C': ('C2', 'G3 C4 E4 G4'), 'Bb': ('Bb1', 'Bb3 D4 F4 Bb4')}
    A = ['Am', 'Am', 'F', 'G']; B = ['Dm', 'Bb', 'F', 'E']; C = ['Am', 'F', 'C', 'G', 'Am', 'F', 'Dm', 'E']
    seq = A * 2 + A * 2 + A + B * 2 + C + B + A * 4 + ['Dm', 'F', 'E', 'Am']; seq = (seq + A * 4)[:60]
    for i, c in enumerate(seq):
        r, v = R[c]; t = i * 3.5; n = p(r); w = [p(x) for x in v.split()]
        s.add(q, [(j * 0.25, w[[0, 1, 2, 3, 2, 1, 3, 0, 2, 1, 3, 2, 1, 2][j]] - 12, 0.2, 82 + 14 * (j in (0, 4, 8))) for j in range(14)], t)
        if i >= 8: s.add(b, [(0, n, 0.45, 104), (0.75, n, 0.2, 90), (1, n + 12, 0.4, 98), (1.5, n + 7, 0.45, 94), (2, n + 10 if c in ('Am', 'Dm') else n + 7, 0.4, 94), (2.5, n + 12, 0.2, 98), (3, n + 7, 0.4, 92)], t)
        if 12 <= i < 28 or i >= 44: s.add(o, [x for tt, L in ((0, 0.7), (1, 0.9), (2, 1.4)) for x in chord(v, tt, L, 82)], t)
        if 28 <= i < 44 or i < 4: s.add(ch, chord(v, 0, 3.45, 78), t); s.add(e, [(j * 0.5, w[j % 4] + 12, 0.8, 62) for j in range(7)], t)
    th = 'A4/1 C5/.5 E5/1 D5/.5 C5/.5 | B4/1 C5/.5 A4/2 | A4/1 C5/.5 F5/1 E5/.5 C5/.5 | D5/1.5 B4/.5 G4/1.5'; tb = 'F5/1 E5/.5 D5/1 A5/1 | Bb5/1.5 A5/.5 F5/1.5 | A5/1 G5/.5 F5/1 C5/1 | B4/1 D5/.5 E5/2~'
    sol = 'A5/2 G5/.5 E5/1 | F5/1.5 E5/.5 C5/1.5 | E5/1 G5/.5 C6/2~ | B5/1 A5/.5 G5/2 | A5/.5 B5/.5 C6/1 B5/.5 A5/1 | A5/1.5 G5/.5 F5/1.5 | D5/.5 F5/.5 A5/1 D6/1.5~ | B5/1 G#5/.5 E5/2'
    for bar, x in ((12, th), (16, th), (20, tb), (24, tb), (44, th), (48, th)): s.add(m, mel(x, v=94), bar * 3.5)
    s.add(m, mel(sol, v=98), 28 * 3.5); s.add(m, mel(tb, v=94), 40 * 3.5); return s
def fill2(s, st, bar):
    s.add(st, [(2 + i * 0.25, n, 0.2, 100 + 3 * i) for i, n in enumerate((SN, 48, 48, 45, 45, 41))], bar * 3.5); s.add(st, [(0, CR, 1.5, 108)], (bar + 1) * 3.5)

def smoko():
    s = Song('Smoko', 74, 36, swing=0.1, seed=11)
    d = s.stem('dr', 0, 1.05, drum=True, rev=0.1, fx=[echo(0.75, 0.35, 0.12)]); b = s.stem('bass', 33, 1.3, fx=[eq(None, 900)], rev=0); g = s.stem('skank', 27, 0.55, 0.5, [eq(500, 5000), echo(0.75, 0.5, 0.22)], rev=0.15)
    o = s.stem('bubble', 17, 0.5, -0.45, [eq(300, 4000), leslie(1.2)], rev=0.1); h = s.stem('horns', 61, 0.55, 0, [eq(220, 5000), echo(0.75, 0.35, 0.15)], rev=0.35); me = s.stem('melodica', 22, 0.5, 0.15, [eq(300, 5000), echo(0.75, 0.55, 0.4)], rev=0.35)
    D = {K: '........X.......', SS: '........x.....o.', CH: 'x.xxx.x.x.xxx.x.', OH: '......x.........'}; E2 = {K: 'X.......X.......', SN: '........X.......', CH: 'x.xxx.x.x.xxx.x.'}
    s.add(d, [(3, 48, 0.2, 100), (3.25, 48, 0.2, 96), (3.5, 45, 0.2, 104), (3.75, 43, 0.2, 108)], 0); kit(s, d, 35, D, 1); [fill(s, d, q, 2) for q in (8, 16, 24, 32)]
    V = [('G1', 'G4 Bb4 D5'), ('G1', 'G4 Bb4 D5'), ('C2', 'G4 C5 Eb5'), ('D2', 'F4 A4 D5')]; C = [('Eb2', 'G4 Bb4 Eb5'), ('F2', 'F4 A4 C5'), ('G1', 'G4 Bb4 D5'), ('G1', 'G4 Bb4 D5')]
    seq = [None] + V * 2 + C * 2 + V * 2 + C * 2 + V
    seq = seq[:36]
    for i, c in enumerate(seq):
        if not c: continue
        r, v = c; t = i * 4; R = p(r); s.add(b, [(0, R + 12, 0.7, 104), (0.75, R + 12, 0.2, 88), (1, R + 7, 0.7, 100), (2, R + 10, 0.45, 98), (2.5, R + 7, 0.45, 96), (3, R + 5 if i % 2 else R + 3, 0.4, 94), (3.5, R + 7, 0.4, 96)], t)
        s.add(g, chord(v, 1, 0.14, 92) + chord(v, 3, 0.14, 96) + (chord(v, 3.5, 0.1, 70) if i % 2 else []), t); s.add(o, [x for j in (0.5, 0.75, 1.5, 1.75, 2.5, 2.75, 3.5, 3.75) for x in chord(v, j, 0.14, 74 + 10 * (j * 4 % 4 == 2))], t)
    ml = 'r/.5 G5/.5 Bb5/1 A5/.5 G5/.5 F5/.5 D5/.5 | F5/.5 G5/1.5 r/2 | r/.5 G5/.5 C6/1 Bb5/.5 G5/.5 Eb5/1 | D5/.5 F5/.5 A5/1 G5/.5 F5/.5 D5/1'
    hn = 'G5+Bb4/1.5! F5+A4/.5 Eb5+G4/2 | F5+A4/1.5! Eb5+G4/.5 C5+F4/2 | D5+Bb4/1! r/.5 G4+D4/.5 Bb4+G4/1 D5+Bb4/1 | G5+D5/3! r/1'
    for bar, q, st in ((5, ml, me), (9, hn, h), (13, hn, h), (17, ml, me), (21, ml, me), (25, hn, h), (29, hn, h), (32, ml, me)): s.add(st, mel(q, v=92), bar * 4)
    return s

TUNES = dict(astron=astron_strut, lonsdale=lonsdale_line, kingston=kingston_beach, midland=midland_highway, organ=organ_pipes, smoko=smoko)
if __name__ == '__main__':
    out = sys.argv[1]
    for k in sys.argv[2:] or TUNES: TUNES[k]().render(os.path.join(out, k + '.mp3'))
