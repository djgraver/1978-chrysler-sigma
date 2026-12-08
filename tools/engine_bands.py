#!/usr/bin/env python3
"""Make the engine sound loops for the game (v11) from one recording of an idling engine.

A real engine at higher revs fires more often, but the exhaust and body resonances that colour
each firing stay where they are. Playing a recording faster raises both, and that is what made
earlier versions sound like a tiny remote-control car. Here each band is rebuilt by pitch-synchronous
overlap-add: the recording is cut into single engine cycles (two firings, a strong one and a weak
one, which is the lumpy burble) and the cycles are laid down again at the band's firing rate. Only a
little ordinary speed-up is mixed in (the square root of the ratio), so the note brightens a bit as
it would. The game then crossfades between neighbouring bands and plays each only slightly faster
or slower, never more than about 25 %.

Source: sounds/src/qubodup_car_engine_loop.ogg ("Car Engine Loop 96kHz, 4s" by qubodup,
https://opengameart.org/content/car-engine-loop-96khz-4s, CC-BY 3.0).
Run: python3 tools/engine_bands.py   (needs numpy and ffmpeg)
"""
import pathlib, subprocess, wave
import numpy as np

ROOT = pathlib.Path(__file__).resolve().parents[1]
SRC = ROOT / 'sounds/src/qubodup_car_engine_loop.ogg'
R = 22050
IDLE = 800                       # the recording is taken as the engine at this many rpm
BANDS = [800, 1250, 1900, 2800, 3900, 5000]
SECS = 1.6

def decode(path):
    b = subprocess.run(['ffmpeg', '-nostdin', '-v', 'error', '-i', str(path), '-ac', '1', '-ar', str(R),
                        '-f', 's16le', '-'], capture_output=True, check=True).stdout
    x = np.frombuffer(b, np.int16).astype(np.float64) / 32768
    return x - x.mean()

def lowpass(x, hz):
    X = np.fft.rfft(x); f = np.fft.rfftfreq(len(x), 1 / R); X[f > hz] = 0
    return np.fft.irfft(X, len(x))

def cycle_marks(x):
    """One mark per engine cycle, at the strong firing."""
    y = lowpass(x, 300)
    ac = np.correlate(y[:R], y[:R], 'full')[R - 1:]
    lo, hi = int(R / 70), int(R / 25)
    P = lo + int(np.argmax(ac[lo:hi]))                     # cycle length in samples
    env = lowpass(np.abs(y), 120)
    marks, t = [], int(np.argmax(env[:P]))
    while t + P < len(x):
        a, b = t + int(P * 0.8), t + int(P * 1.2)
        t = a + int(np.argmax(env[a:b])); marks.append(t)
    return P, marks[:-1]

def resample(x, r):
    n = int(len(x) / r); t = np.arange(n) * r
    return np.interp(t, np.arange(len(x)), x)

def band(x, rpm):
    ratio = rpm / IDLE
    rr = ratio ** 0.5                                      # plain speed-up: brightens a little
    xs = resample(x, rr)
    P0, marks0 = cycle_marks(x)                            # find the cycles in the original, then follow the speed-up
    P = int(round(P0 / rr)); marks = [int(round(m / rr)) for m in marks0]
    Pt = P * rr / ratio                                    # wanted cycle length after the speed-up
    n_cycles = max(4, round(SECS * R / Pt))
    Pt = SECS * R / n_cycles                               # a whole number of cycles in the loop
    W = int(round(min(2 * P, 2.2 * Pt)))                   # grain: about two output cycles, never more than two source cycles
    n = int(round(n_cycles * Pt)); loop = np.zeros(n)
    pre = int(W * 0.25)
    win = np.hanning(W)
    for c in range(n_cycles):                              # laid around a circle, so the loop has no seam
        m = marks[c % len(marks)]
        s0 = m - pre
        if s0 < 0 or s0 + W > len(xs): s0 = marks[1] - pre
        idx = (int(round(c * Pt)) - pre + np.arange(W)) % n
        np.add.at(loop, idx, xs[s0:s0 + W] * win)
    loop -= loop.mean()
    return loop / (np.sqrt(np.mean(loop ** 2)) + 1e-9) * 0.22   # all bands at the same loudness (rms)

def save(path, y):
    w = wave.open(str(path), 'wb'); w.setnchannels(1); w.setsampwidth(2); w.setframerate(R)
    w.writeframes((np.clip(y, -1, 1) * 32767).astype(np.int16).tobytes()); w.close()

if __name__ == '__main__':
    x = decode(SRC)
    for rpm in BANDS:
        y = band(x, rpm); p = ROOT / f'sounds/engine_{rpm}.wav'; save(p, y)
        print(p.name, f'{len(y) / R:.2f} s, peak {np.max(np.abs(y)):.2f}')
