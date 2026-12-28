"""Make garage/js/20_sigma.js from the Sigma model in src/car.js, so the shed always has the same car as the simulator.

    python3 garage/tools/build_car.py

The shell comes over as it is. The simple underside and cabin are left out: the shed builds its own, part by part.
"""
import base64, os, re
G = os.path.dirname(os.path.dirname(os.path.abspath(__file__))); SRC = os.path.join(os.path.dirname(G), 'src')
car = open(os.path.join(SRC, 'car.js'), encoding='utf-8').read()
car = car.replace("'@@car_photos.jpg@@'", "'car_photos.jpg'")
a = car.index('  /* ---------- small maths helpers'); b = car.index('  /* ---------- ground ----------')
m = car[a:b]
def cut(s, start, end):
    i = s.index(start); j = s.index(end, i); return s[:i] + s[j:]
m = m.replace('  scene.add(car);\n', '')
i = m.index("  (function () {\n    var iron = new THREE"); m = m[:i] + m[m.index('  /* ---------- strips that follow the body side'):]
i = m.index('  /* ==========================================================\n     INTERIOR'); m = m[:i]
m = m.replace("  makeWheel(AX_F, TRACK_F / 2, 1); makeWheel(AX_F, -TRACK_F / 2, -1);\n  makeWheel(AX_R, TRACK_R / 2, 1); makeWheel(AX_R, -TRACK_R / 2, -1);", "")
m = m.replace('    var lensMat = new', '    lensMat = new')
m = '  var lensMat, FRAME;\n' + m
assert 'scene.' not in m and 'renderer.' not in m
# the shed cuts the shell up once, on loading, and needs to know how each surface was meant to be drawn
def mark(old, new):
    global m
    assert m.count(old) == 1, (m.count(old), old); m = m.replace(old, new)
mark("    mat.customProgramCacheKey = function () { return o.key; };", "    mat.customProgramCacheKey = function () { return o.key; }; mat.userData.patch = o;")
mark("glslLines('dFr', [", "glslLines('dFr', FRAME = [")
mark("    mat.customProgramCacheKey = function () { return 'mirror' + (key ? key.call(mat) : ''); };", "    mat.customProgramCacheKey = function () { return 'mirror' + (key ? key.call(mat) : ''); }; mat.userData.mirror = true;")
keep = 'AX_F AX_R TRACK_F TRACK_R TYRE_R TYRE_W HUB ARCH_F ARCH_R WELL LAMP LAMP_Y RING_R WS P sidePoint sideZ yS zS yB yM zG deck topY zRail wsY rgY hub glslSd roundPoly WIN_F WIN_R WHEEL paintCap paintSide paintLow chromeCap chromeSide glassCap glassSide floorMat dark chrome rubber blackSatin satinAl redLens tyreMat rimMat castAl trimDark lensMat paintMat glassMat mirror canvasTex photoSheet onSheet CELL plateMat curve ROAD HANDLES MIRROR LOCK patch winPoly WS_POLY RG_POLY LV1 LV2 SEAMS PIN TRIM TRIMC FRAME TUM X_NOSE X_TAIL PICTURES'.split()
missing = [k for k in keep if k != 'lensMat' and not re.search(r'(var|function|,)\s*' + k + r'\b', m)]
assert not missing, missing
out = '/* Made by garage/tools/build_car.py from src/car.js. Change the car there, not here. */\nfunction buildSigma(THREE) {\n  function C(hex) { return new THREE.Color(hex).convertSRGBToLinear(); }\n' + m + '\n  return { car: car, ' + ', '.join(k + ': ' + k for k in keep) + ' };\n}\n'
open(os.path.join(G, 'js', '20_sigma.js'), 'w', encoding='utf-8', newline='\n').write(out)
open(os.path.join(G, 'car_photos.jpg'), 'wb').write(open(os.path.join(SRC, 'car_photos.jpg'), 'rb').read())
print('js/20_sigma.js', len(out) // 1024, 'KB')
