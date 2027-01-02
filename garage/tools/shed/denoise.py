"""Intel's Open Image Denoise, straight from the library that comes with Blender, which is made for pictures but does well on light maps too"""
import ctypes as C, glob, os, sys, numpy as np
L = C.CDLL(next(f for p in sys.path for f in glob.glob(os.path.join(p, 'bpy', 'lib', 'libOpenImageDenoise.so.2'))))
for f in ('oidnNewDevice', 'oidnNewFilter'): getattr(L, f).restype = C.c_void_p
L.oidnGetDeviceError.restype = C.c_int
def denoise(a, lightmap=False):
    """a: height x width x 3 floats"""
    a = np.ascontiguousarray(a, 'f4'); out = np.zeros_like(a); h, w = a.shape[:2]; d = C.c_void_p(L.oidnNewDevice(0)); L.oidnCommitDevice(d); f = C.c_void_p(L.oidnNewFilter(d, b'RTLightmap' if lightmap else b'RT'))
    for n, q in ((b'color', a), (b'output', out)): L.oidnSetSharedFilterImage(f, n, q.ctypes.data_as(C.c_void_p), 3, C.c_size_t(w), C.c_size_t(h), C.c_size_t(0), C.c_size_t(0), C.c_size_t(0))
    if not lightmap: L.oidnSetFilterBool(f, b'hdr', True)
    L.oidnCommitFilter(f); L.oidnExecuteFilter(f); m = C.c_char_p(); e = L.oidnGetDeviceError(d, C.byref(m)); assert e == 0, m.value
    L.oidnReleaseFilter(f); L.oidnReleaseDevice(d); return out
