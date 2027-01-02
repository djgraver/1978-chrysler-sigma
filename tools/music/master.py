"""Codes to finished songs: decodes each <id>.npy, measures it, evens the level, fades the end and writes radio/<id>.mp3
and src/sim/f0_songs.js.

  python master.py <weights.safetensors> <codes folder> <wav folder> <repo root>       (decodes what has no .wav yet)
"""
import json, os, sys
import numpy as np, soundfile as sf
from scipy.signal import butter, sosfilt, resample_poly
from songs import SONGS, score, voicing
SR = 48000

def envelope(x, hop=240):
    n = len(x) // hop; return np.sqrt((x[:n * hop].reshape(n, hop) ** 2).mean(1) + 1e-12)

def onset(x, hop=240, N=1024):
    """How much louder each 5 ms is than 15 ms before, summed over the spectrum: peaks where notes and drums start."""
    w = np.hanning(N); n = (len(x) - N) // hop; out = np.zeros(n + 3)
    for a in range(0, n, 4000):
        fr = np.lib.stride_tricks.sliding_window_view(x[a * hop:(min(n, a + 4003) - 1) * hop + N], N)[::hop]; S = np.log1p(200 * np.abs(np.fft.rfft(fr * w)) / N)
        d = np.maximum(0, S[3:] - S[:-3]).sum(1); out[a + 3:a + 3 + len(d)] = d
    return out                                 # frame i is centred on i * 5 ms + 10 ms

def lag(x, s):
    """Seconds from the count to where the band really plays the beat, and how much stronger that is than the average moment."""
    o = onset(x); bt = s['fb'] / 25 * 200; t = np.arange(len(o)) % bt; f = np.array([o[(t >= k) & (t < k + 1)].mean() for k in range(int(bt))]); f = np.convolve(np.r_[f[-2:], f, f[:2]], np.ones(5) / 5, 'valid')
    k = int(np.argmax(np.r_[f[-8:], f[:40]])) - 8
    return (k + 2) / 200, f[k] / o.mean()

def harmony(x, s):
    """How well the notes heard in each bar agree with the chord asked for: 1 is exactly, 0 is no better than chance."""
    y = resample_poly(x, 1, 4); sr = SR // 4; N = 8192; w = np.hanning(N); f = np.fft.rfftfreq(N, 1 / sr); ok = (f > 80) & (f < 2000); pc = np.round(69 + 12 * np.log2(f[ok] / 440)).astype(int) % 12; r = []; t = 0
    for sec, cs, mel in score(s):
        for v, b, n in cs:
            e = t + n * s['fb'] / 25; seg = y[int(t * sr):int(e * sr)]; t = e; c = np.zeros(12)
            for a in range(0, max(1, len(seg) - N), N // 2):
                if len(seg) >= N: np.add.at(c, pc, np.abs(np.fft.rfft(seg[a:a + N] * w))[ok] ** 1.2)
            if c.sum(): q = np.zeros(12); q[[p % 12 for p in v]] = 1; q[b % 12] = 1; r.append(np.corrcoef(c, q)[0, 1])
    return float(np.mean(r))

def finish(y, s):
    """Mono, tidy, level, with the last bars faded."""
    x = y.mean(1); x = sosfilt(butter(2, 32, 'high', fs=SR, output='sos'), x)
    e = envelope(x, SR // 10); g = np.sqrt((e[e > .1 * e.max()] ** 2).mean()); x = x * (.14 / g)
    lvl = np.convolve(np.pad(envelope(x, SR // 10), 30, mode='edge'), np.hanning(61) / np.hanning(61).sum(), 'valid')        # slow riding of the level, no more than 4 dB
    ride = np.clip((.14 / np.maximum(lvl, .02)) ** .6, .63, 1.6); x *= np.interp(np.arange(len(x)) / (SR // 10), np.arange(len(ride)) + .5, ride)
    a = np.abs(x); k = .6; x = np.where(a > k, np.sign(x) * (k + (1 - k) * .92 * np.tanh((a - k) / (1 - k))), x)                                # soft ceiling
    n = int(SR * (9 if s['st'] != 'toy' else 6)); x[-n:] *= np.cos(np.linspace(0, np.pi / 2, n)) ** 1.5; m = int(.01 * SR); x[:m] *= np.linspace(0, 1, m)
    return x

if __name__ == '__main__':
    weights, codes, wavs, root = sys.argv[1:5]; os.makedirs(wavs, exist_ok=True); os.makedirs(f'{root}/radio', exist_ok=True); dec = None; L = []
    for s in SONGS:
        w = f'{wavs}/{s["id"]}.wav'
        if not os.path.exists(w):
            if dec is None: from decode import Decoder; dec = Decoder(weights)
            sf.write(w, dec(np.load(f'{codes}/{s["id"]}.npy')), SR, subtype='PCM_16')
        x = finish(sf.read(w)[0], s); k, q = lag(x, s); k = k if q > 1.3 and .03 < k < .12 else .075; bars = score(s); ids, seq = {}, []
        for sec, cs, mel in bars:
            v = cs[0][0]; r = 36 + cs[0][1] % 12; c = tuple([r + 12 * (r < 41)] + sorted({r + 12 * (r < 41) + (p - r) % 12 for p in v} - {r + 12 * (r < 41)})); seq.append(ids.setdefault(c, len(ids)))
        L.append(dict(id=s['id'], st=s['st'], name=s['name'], bpm=round(1500 / s['fb'], 3), len=round(len(x) / SR, 2), lag=round(k, 3), chords=[list(map(int, c)) for c in ids], bars=' '.join(map(str, seq))))
        sf.write(f'{root}/radio/{s["id"]}.mp3', resample_poly(x, 147, 160), 44100, format='MP3', subtype='MPEG_LAYER_III', bitrate_mode='VARIABLE', compression_level=.4)
        print(f'{s["id"]:8s} {len(x)/SR:6.1f} s  harmony {harmony(x, s):.2f}  beat {q:.2f} at {k*1000:.0f} ms  {os.path.getsize(f"{root}/radio/{s["id"]}.mp3")/1e6:.2f} MB', flush=True)
    with open(f'{root}/src/sim/f0_songs.js', 'w') as f:
        f.write('  /* The songs in radio/, written by tools/music/master.py: length in seconds, beats a minute, how long after the start the first beat falls, and the chord of each bar. */\n  var RADIO_SONGS = [\n' + ',\n'.join('    ' + json.dumps(d) for d in L) + '\n  ];\n')
