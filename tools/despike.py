"""removes false peaks and pits from terrain.txt (run once for v14).

    python3 tools/despike.py terrain.txt terrain.txt

The elevation tiles have a few broken cells: a 1,162 m needle beside the Sorell causeway, others at the airport and out
in the bush. A cell counts as false when it stands far off the middle value of the land around it while that land is much
smoother than the jump. Such cells, and their immediate neighbours, are filled in smoothly from the good land around.
"""
import base64, zlib, sys
import numpy as np
from scipy.ndimage import median_filter, percentile_filter, binary_dilation, label
from scipy.interpolate import griddata

DN = 1537
raw = zlib.decompress(base64.b64decode(open(sys.argv[1]).read().strip()))
d = np.frombuffer(raw, '<u2', DN * DN).astype(np.float64).reshape(DN, DN) / 4 - 500
o = d.copy(); total = 0
for size, floor in ((9, 14), (9, 14), (7, 12)):
    m = median_filter(d, size); x = np.abs(d - m)
    lo, hi = percentile_filter(d, 20, size), percentile_filter(d, 80, size)
    bad = x > np.maximum(floor, 1.6 * (hi - lo))
    lab, n = label(bad, np.ones((3, 3))); big = np.bincount(lab.ravel()); bad &= (big[lab] <= 30)
    if not bad.any(): break
    fill = binary_dilation(bad, np.ones((3, 3))); lab, n = label(binary_dilation(fill, np.ones((3, 3)))); total += int(bad.sum())
    for k in range(1, n + 1):
        iz, ix = np.where(lab == k); a, b, c, e = max(0, iz.min() - 3), iz.max() + 4, max(0, ix.min() - 3), ix.max() + 4
        w = d[a:b, c:e]; f = fill[a:b, c:e]; g = np.argwhere(~f); q = np.argwhere(f)
        v = griddata(g, w[~f], q, 'linear'); v = np.where(np.isnan(v), griddata(g, w[~f], q, 'nearest'), v); w[f] = v
print('false cells', total, 'changed', int((np.abs(d - o) > .5).sum()), 'largest', round(float(np.abs(d - o).max())), 'm')
top = np.argsort(-np.abs(d - o).ravel())[:400]; seen = []
for i in top:
    p = np.array([i % DN, i // DN])
    if all(np.abs(p - s).max() > 8 for s in seen): seen.append(p); print('  at', *(p * 40 - 30720), round(o.ravel()[i]), '->', round(d.ravel()[i]))
out = np.round((d + 500) * 4).astype('<u2').tobytes() + raw[DN * DN * 2:]
open(sys.argv[2], 'wb').write(base64.b64encode(zlib.compress(out, 9)))
