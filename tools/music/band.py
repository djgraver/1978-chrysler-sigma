"""Plays the lead sheets in songs.py with Magenta RealTime 2, all songs side by side.

  python band.py <weights.safetensors> <styles.json> <out folder> [seed] [song id ...]

The model is told the chords (free to be struck when it likes), where the bass lands, the tune, and that drums hit on the
beats. Everything else, and every sound, is its own. Writes one <id>.npy of SpectroStream codes per song.
"""
import json, os, sys, time
import numpy as np, torch
from mrt2_torch import MRT
from songs import SONGS, score

def roll(s):
    fb = s['fb']; bars = score(s); T = len(bars) * 4 * fb; r = np.full((T, 128), -1); d = np.full(T, -1); st = s['st']
    def put(p, a, b): r[a:b, p] = 1; r[a, p] = 2
    for i, (sec, cs, mel) in enumerate(bars):
        t = i * 4 * fb; x = t
        for v, b, n in cs:
            e = x + round(n * fb)
            for p in v: r[x:e, p] = 3
            if st == 'disco' and not (sec == 'I' and i < 4):
                for k in range(int(n * 2)): a = x + round(k * fb / 2); put(b + 12 * (k % 2), a, x + round((k + .8) * fb / 2))
            elif st == 'toy': r[x:x + fb, b + 12] = 3
            else:
                put(b, x, x + round(1.4 * fb))
                if n == 4 and st in ('soft', 'glam', 'funk'): put(b, x + 2 * fb, x + 3 * fb)
            x = e
        for o, p, n in mel:
            if st == 'disco' or st == 'toy' or p < 84: put(p, t + round(o * fb), t + max(round(o * fb) + 2, round((o + n * .92) * fb)))
        if s.get('drums') == 0: d[t:t + 4 * fb] = 0
        elif st != 'night' and not (sec == 'I' and i < 1): d[t:t + 4 * fb:fb] = 1
    return r, d

if __name__ == '__main__':
    path, styles, out = sys.argv[1:4]; seed = int(sys.argv[4]) if len(sys.argv) > 4 else 1; only = sys.argv[5:]
    S = [s for s in SONGS if not only or s['id'] in only]; sty = json.load(open(styles)); os.makedirs(out, exist_ok=True)
    R = [roll(s) for s in S]; N = [len(d) for _, d in R]; B = len(S); T = max(N)
    m = MRT(path, B, 25); m.start(seed); style = torch.tensor([sty[s['id']] for s in S]); codes = []; t0 = time.time()
    temp = torch.tensor([s.get('temp', 1.2) for s in S]); cfg = lambda v, q: round((v + 1) / q)
    for f in range(T):
        rest = np.stack([np.concatenate([r[min(f, n - 1)], [d[min(f, n - 1)], cfg(3, .2), cfg(s.get('notes', 1.), .2), cfg(1, 1)]]) for (r, d), n, s in zip(R, N, S)])
        codes.append(m.step(style, torch.from_numpy(rest).long(), temp, 40).numpy())
        if (f + 1) % 250 == 0 or f == T - 1:
            a = np.stack(codes, 1)
            for i, s in enumerate(S): np.save(f'{out}/{s["id"]}.npy', a[i, :N[i]].astype(np.int16))
            print(f + 1, '/', T, round(time.time() - t0), 's', flush=True)
