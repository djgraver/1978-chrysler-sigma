"""tools/turns14.txt from what tools/lab/bumps.js found: python3 tools/turns14.py fit.pkl road.json turn.json
Each entry is the stretch of a car's path where a wheel met the kerb. roads14.py makes the road that much wider."""
import json, pickle, os, sys
import numpy as np
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import roads14
from roads14 import shape_key
sys.modules['__main__'].Net = roads14.Net      # the kept fit was saved by roads14.py run as a program

n = pickle.load(open(sys.argv[1], 'rb')); key = shape_key(n); out = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'turns14.txt')
old = json.load(open(out)) if os.path.exists(out) else {'key': None}
paths = old['paths'] if old['key'] == key else []; have = {tuple(p[len(p) // 2]) for p in paths}; long = 0
for f in sys.argv[2:]:
    for q in json.load(open(f)):
        if q[6] <= .3 or not q[7] or len(q[7]) < 2 or tuple(q[7][len(q[7]) // 2]) in have: continue
        if q[6] > 40: long += 1; print('too long, left alone:', q[1], q[2], q[8], q[6]); continue
        have.add(tuple(q[7][len(q[7]) // 2])); paths.append(q[7])
json.dump({'key': key, 'paths': paths}, open(out, 'w')); print(len(paths), 'paths,', long, 'left alone')
