"""python look.py OUT.png [eye at] : a quick Cycles picture of the shed with the car in it, to judge the modelling and the light"""
import sys, os; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import bpy, numpy as np
bpy.ops.wm.read_factory_settings(use_empty=True)
import kit, room, light
from mathutils import Vector
room.build(); print('objects', len(kit.OBJS), 'tris', sum(len(p.vertices) - 2 for o, m in kit.OBJS for p in o.data.polygons))
light.setup(); light.car(os.environ.get('CAR', '/tmp/gfx/shed/car.bin'))
S = bpy.context.scene; S.cycles.samples = int(os.environ.get('N', 48)); S.render.resolution_x, S.render.resolution_y = 1100, 640; S.cycles.use_denoising = True
V = {'a': ((3.75, 1.72, 2.55), (0.55, 0.6, -0.4)), 'b': ((-3.4, 1.6, 2.4), (0.8, 0.9, -1.0)), 'c': ((3.2, 1.7, -2.3), (-0.6, 1.0, 1.6)), 'd': ((0.9, 1.6, -1.2), (0.0, 1.35, -3.5)), 'e': ((-2.6, 1.7, -2.4), (3.0, 1.0, 1.6))}
for k in sys.argv[2:] or ['a']:
    e, t = V[k]; c = bpy.data.cameras.new('c'); o = bpy.data.objects.new('c', c); S.collection.objects.link(o); c.lens_unit = 'FOV'; c.angle = 1.15; o.location = e; d = Vector(t) - Vector(e); z = -d.normalized(); x = Vector((0, 1, 0)).cross(z).normalized(); y = z.cross(x); from mathutils import Matrix
    o.matrix_world = Matrix.Translation(Vector(e)) @ Matrix((x, y, z)).transposed().to_4x4(); S.camera = o; S.render.filepath = sys.argv[1] + k + '.png'; bpy.ops.render.render(write_still=True)
