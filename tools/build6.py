"""Assemble index.html from src/car.js and src/sim/.

Run from anywhere:  python3 tools/build6.py
Writes index.html at the repo root.
"""
import glob, os, re

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SRC = os.path.join(ROOT, 'src')

def read(p):
    with open(p, encoding='utf-8') as f:
        return f.read()

car = read(os.path.join(SRC, 'car.js')).split('\n')
a = next(i for i, l in enumerate(car) if 'small maths helpers' in l)
b = next(i for i, l in enumerate(car) if '---------- ground ----------' in l)
model = '\n'.join(car[a:b])
assert 'scene.add(car);' in model
model = model.replace('  scene.add(car);\n', '')
old = "  makeWheel(AX_F, TRACK_F / 2, 1); makeWheel(AX_F, -TRACK_F / 2, -1);\n  makeWheel(AX_R, TRACK_R / 2, 1); makeWheel(AX_R, -TRACK_R / 2, -1);"
assert old in model
model = model.replace(old, "  var WHEELS = [makeWheel(AX_F, TRACK_F / 2, 1), makeWheel(AX_F, -TRACK_F / 2, -1), makeWheel(AX_R, TRACK_R / 2, 1), makeWheel(AX_R, -TRACK_R / 2, -1)];")
k = "var lensMat = new THREE.MeshStandardMaterial({ map: lensTexture()"
assert model.count(k) == 1
model = model.replace(k, "var lensMat = SIG_LENS = new THREE.MeshStandardMaterial({ map: lensTexture()")
k2 = "var sw = add(new THREE.TorusGeometry(0.185"
assert model.count(k2) == 1
model = model.replace(k2, "var sw = SIG_SW = add(new THREE.TorusGeometry(0.185")
for bad in ('scene.', 'renderer.', 'stage.', 'camera.'):
    assert bad not in model, bad
model = ('  function buildSigma() {\n    var SIG_LENS = null, SIG_SW = null;\n' + model +
         '\n    return { group: car, wheels: WHEELS, tyreR: TYRE_R, axF: AX_F, axR: AX_R, lens: SIG_LENS, tail: redLens, sw: SIG_SW };\n  }\n')

# The core comes first, then the car model, then the rest in file-name order.
parts = [read(f) for f in sorted(glob.glob(os.path.join(SRC, 'sim', '*.js')))]
js = parts[0] + '\n' + model + '\n' + ''.join(parts[1:])
head = read(os.path.join(SRC, 'sim', 'head.html'))
libs = '<script src="https://cdnjs.cloudflare.com/ajax/libs/three.js/r128/three.min.js"></script>\n<script>\n'

out = os.path.join(ROOT, 'index.html')
with open(out, 'w', encoding='utf-8', newline='\n') as f:
    f.write(head + libs + js + '</script>\n')
print('wrote', out)
