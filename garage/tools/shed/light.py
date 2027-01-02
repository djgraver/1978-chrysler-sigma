"""Where the light comes from. The numbers are the same as in js/11_light.js: a white wall in full sun gives off SUN / pi."""
import bpy, math, numpy as np
from mathutils import Vector, Matrix
SUN_FROM, SUN, SUN_COL = Vector((-9.5, 4.3, -2.2)), 16.0, (1.0, 0.74, 0.46)
SKY = ((0.42, 0.60, 0.86), (0.95, 0.80, 0.60))          # overhead, and low down where the sun is going
def setup(sun=True, tubes=True, sky=True):
    S = bpy.context.scene; S.render.engine = 'CYCLES'; S.cycles.device = 'CPU'; S.cycles.max_bounces = 10; S.cycles.diffuse_bounces = 8; S.cycles.transparent_max_bounces = 12; S.cycles.caustics_reflective = S.cycles.caustics_refractive = False; S.cycles.sample_clamp_indirect = 20; S.render.threads_mode = 'AUTO'; S.view_settings.view_transform = 'AgX'; S.view_settings.exposure = 0.55
    w = bpy.data.worlds.new('w'); S.world = w; w.use_nodes = True; n, l = w.node_tree.nodes, w.node_tree.links; n.clear(); o = n.new('ShaderNodeOutputWorld'); b = n.new('ShaderNodeBackground'); l.new(b.outputs[0], o.inputs[0]); b.inputs[1].default_value = 2.2 if sky else 0
    g, s, r = n.new('ShaderNodeTexCoord'), n.new('ShaderNodeSeparateXYZ'), n.new('ShaderNodeMapRange'); m = n.new('ShaderNodeMix'); m.data_type = 'RGBA'; l.new(g.outputs['Generated'], s.inputs[0]); l.new(s.outputs[1], r.inputs[0]); r.inputs[1].default_value, r.inputs[2].default_value = 0.0, 0.7; l.new(r.outputs[0], m.inputs[0]); m.inputs[6].default_value, m.inputs[7].default_value = (*SKY[1], 1), (*SKY[0], 1); l.new(m.outputs[2], b.inputs[0])
    if sun:
        d = bpy.data.lights.new('sun', 'SUN'); d.energy = SUN; d.color = SUN_COL; d.angle = math.radians(0.9); o = bpy.data.objects.new('sun', d); S.collection.objects.link(o); z = (SUN_FROM - Vector((0, 0.2, 0.2))).normalized(); o.matrix_world = z.to_track_quat('Z', 'Y').to_matrix().to_4x4()
    for m in bpy.data.materials:
        for x in m.node_tree.nodes:
            if x.type == 'EMISSION' and not tubes: x.inputs[1].default_value = 0
def car(path, lift=0.0, name='car'):
    a = np.fromfile(path, '<f4'); n = int(a[0]); P = a[1:1 + n].reshape(-1, 3).copy(); C = a[1 + n:].reshape(-1, 4); keep = C[:, 3] < 0.5; P = P.reshape(-1, 9)[keep].reshape(-1, 3); C = C[keep]; P[:, 1] += lift
    me = bpy.data.meshes.new(name); N = len(P); me.vertices.add(N); me.vertices.foreach_set('co', P.ravel()); me.loops.add(N); me.loops.foreach_set('vertex_index', np.arange(N, dtype='i4')); me.polygons.add(N // 3); me.polygons.foreach_set('loop_start', np.arange(0, N, 3, dtype='i4')); me.update(); at = me.color_attributes.new('Col', 'FLOAT_COLOR', 'CORNER'); q = np.ones((N, 4), 'f4'); q[:, :3] = np.repeat(np.clip(C[:, :3], 0, 0.8), 3, 0); at.data.foreach_set('color', q.ravel())
    m = bpy.data.materials.new('car'); m.use_nodes = True; t = m.node_tree.nodes; t.clear(); o, d, v = t.new('ShaderNodeOutputMaterial'), t.new('ShaderNodeBsdfDiffuse'), t.new('ShaderNodeVertexColor'); v.layer_name = 'Col'; m.node_tree.links.new(v.outputs[0], d.inputs[0]); m.node_tree.links.new(d.outputs[0], o.inputs[0]); me.materials.append(m); ob = bpy.data.objects.new(name, me); bpy.context.scene.collection.objects.link(ob); return ob
