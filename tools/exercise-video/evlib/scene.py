"""Blender side: builds the figure and the equipment, poses them from the solver and renders still frames (needs `pip install bpy`)."""
import math

import bpy
import bmesh
import numpy as np
from mathutils import Matrix, Vector

from . import solver as solver_mod


def srgb_to_linear(c):
    c = np.asarray(c, float)
    return np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4)


def hex_rgb(h):
    h = h.lstrip('#')
    return np.array([int(h[i:i + 2], 16) / 255.0 for i in (0, 2, 4)])


def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def _material(name, rgb, rough=0.6, vertex_colours=False, metallic=0.0):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    bsdf = m.node_tree.nodes['Principled BSDF']
    bsdf.inputs['Roughness'].default_value = rough
    bsdf.inputs['Metallic'].default_value = metallic
    if vertex_colours:
        attr = m.node_tree.nodes.new('ShaderNodeVertexColor')
        attr.layer_name = 'Col'
        m.node_tree.links.new(attr.outputs['Color'], bsdf.inputs['Base Color'])
    else:
        bsdf.inputs['Base Color'].default_value = (*srgb_to_linear(rgb), 1.0)
    return m


# ------------------------------------------------------------------ the figure

def build_figure(rig, colours):
    """A skinned mesh + armature for `rig`; `colours` is (N,3) sRGB per vertex."""
    arm_data = bpy.data.armatures.new(rig.name + '_rig')
    arm = bpy.data.objects.new(rig.name + '_rig', arm_data)
    bpy.context.collection.objects.link(arm)
    bpy.context.view_layer.objects.active = arm
    bpy.ops.object.mode_set(mode='EDIT')
    eb = {}
    for name, parent, head, tail in rig.bones:
        b = arm_data.edit_bones.new(name)
        b.head = Vector(head)
        t = Vector(tail)
        if (t - b.head).length < 1e-4:
            t = b.head + Vector((0, 0, 1e-3))
        b.tail = t
        b.roll = 0.0
        eb[name] = b
    for name, parent, _, _ in rig.bones:
        if parent:
            eb[name].parent = eb[parent]
    bpy.ops.object.mode_set(mode='OBJECT')

    mesh = bpy.data.meshes.new(rig.name + '_mesh')
    mesh.from_pydata([tuple(v) for v in rig.verts], [], [tuple(f) for f in rig.faces])
    mesh.update()
    for p in mesh.polygons:
        p.use_smooth = True
    attr = mesh.color_attributes.new('Col', 'FLOAT_COLOR', 'POINT')
    lin = srgb_to_linear(np.asarray(colours))
    attr.data.foreach_set('color', np.hstack([lin, np.ones((len(lin), 1))]).ravel())
    obj = bpy.data.objects.new(rig.name, mesh)
    bpy.context.collection.objects.link(obj)
    for bone, lst in rig.weights.items():
        if not lst:
            continue
        g = obj.vertex_groups.new(name=bone)
        for i, w in lst:
            g.add([int(i)], float(w), 'REPLACE')
    obj.parent = arm
    mod = obj.modifiers.new('Armature', 'ARMATURE')
    mod.object = arm
    obj.data.materials.append(_material('body', (0.9, 0.9, 0.9), rough=0.55, vertex_colours=True))
    return arm, obj


def pose_figure(arm, rig, frame, hands=None):
    """Lay the rigid torso down and aim the driven bones at the solver's joints."""
    rot4 = Matrix(frame.rot.tolist()).to_4x4()
    rot4.translation = Vector(frame.shift.tolist())
    root = arm.pose.bones[rig.root]
    root.matrix = rot4 @ arm.data.bones[rig.root].matrix_local
    bpy.context.view_layer.update()
    for aim in rig.aims:
        pb = arm.pose.bones[aim[1]]
        cur = (pb.tail - pb.head).normalized()
        if aim[0] == 'to':
            want = (Vector(frame.joints[aim[2]].tolist()) - pb.head).normalized()
        else:
            want = Vector((frame.joints[aim[3]] - frame.joints[aim[2]]).tolist()).normalized()
        q = cur.rotation_difference(want)
        m = pb.matrix.copy()
        loc = m.translation.copy()
        pb.matrix = Matrix.Translation(loc) @ (q.to_matrix() @ m.to_3x3()).to_4x4()
        bpy.context.view_layer.update()
    if hands and any(b.name.startswith('finger') for b in arm.data.bones):
        _grip(arm, hands)


def _grip(arm, hands):
    """Turn the forearms so that the palms face the feet and close the fingers round the bar (MakeHuman hands are flat)."""
    for s in 'LR':
        pb = arm.pose.bones[f'lowerarm01.{s}']
        axis = (pb.tail - pb.head).normalized()
        m = pb.matrix.copy()
        loc = m.translation.copy()
        rot = Matrix.Rotation(math.radians(hands['forearm_twist_deg'] * (1 if s == 'L' else -1)), 3, axis)
        pb.matrix = Matrix.Translation(loc) @ (rot @ m.to_3x3()).to_4x4()
        bpy.context.view_layer.update()
        for f in range(1, 6):
            for k in range(1, 4):
                fb = arm.pose.bones.get(f'finger{f}-{k}.{s}')
                if fb:
                    fb.rotation_mode = 'XYZ'
                    fb.rotation_euler = (math.radians(hands['finger_curl_deg']) * (0.6 if f == 1 else 1.0), 0, 0)
    bpy.context.view_layer.update()


# ------------------------------------------------------------------ equipment and stage

def _mesh_obj(name, bm, material):
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    for p in me.polygons:
        p.use_smooth = True
    o = bpy.data.objects.new(name, me)
    bpy.context.collection.objects.link(o)
    o.data.materials.append(material)
    return o


def box(name, center, size, material):
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1.0)
    for v in bm.verts:
        v.co = Vector((v.co.x * size[0], v.co.y * size[1], v.co.z * size[2]))
    o = _mesh_obj(name, bm, material)
    o.location = Vector(center)
    for p in o.data.polygons:
        p.use_smooth = False
    return o


def cylinder(name, centre, axis, radius, length, material, segs=32):
    bm = bmesh.new()
    bmesh.ops.create_cone(bm, cap_ends=True, segments=segs, radius1=radius, radius2=radius, depth=length)
    o = _mesh_obj(name, bm, material)
    o.location = Vector(centre)
    o.rotation_mode = 'QUATERNION'
    o.rotation_quaternion = Vector((0, 0, 1)).rotation_difference(Vector(axis).normalized())
    return o


def bench_equipment(theme, bench_top=0.45, bar=None):
    """A flat bench, two uprights and a barbell with plates. Returns the bar object (moved by the caller)."""
    frame_m = _material('frame', (0.24, 0.25, 0.26), rough=0.5, metallic=0.2)
    pad_m = _material('pad', (0.16, 0.17, 0.18), rough=0.8)
    steel = _material('steel', (0.72, 0.74, 0.76), rough=0.3, metallic=0.9)
    plate_m = _material('plate', (0.12, 0.12, 0.13), rough=0.6)
    box('pad', (0, -0.15, bench_top - 0.045), (0.30, 1.40, 0.09), pad_m)
    box('beam', (0, -0.15, bench_top - 0.16), (0.07, 1.10, 0.07), frame_m)
    for y in (-0.62, 0.32):
        box(f'foot_{y}', (0, y, 0.025), (0.62, 0.06, 0.05), frame_m)
        box(f'leg_{y}', (0, y, 0.15), (0.06, 0.06, 0.25), frame_m)
    for x in (-0.58, 0.58):
        box(f'upright_{x}', (x, 0.5, 0.65), (0.06, 0.06, 1.3), frame_m)
        box(f'upfoot_{x}', (x, 0.5, 0.025), (0.08, 0.6, 0.05), frame_m)
        box(f'hook_{x}', (x, 0.42, 1.05), (0.05, 0.16, 0.03), frame_m)
    r = 0.014
    bar_obj = bpy.data.objects.new('bar', None)  # an empty: the parts below are placed in world-aligned coordinates around it
    bpy.context.collection.objects.link(bar_obj)

    def part(name, x, radius, length, material, segs=32):
        o = cylinder(name, (0, 0, 0), (1, 0, 0), radius, length, material, segs)
        o.parent = bar_obj
        o.location = Vector((x, 0, 0))

    part('shaft', 0, r, 2.2, steel)
    for sg in (-1, 1):
        part(f'sleeve_{sg}', sg * 0.78, 0.025, 0.4, steel)
        part(f'plate_{sg}', sg * 0.62, 0.14, 0.03, plate_m, 48)  # small plates, so that they do not hide the arms in a side view
    return bar_obj


def stage(theme, cam_spec, size, samples):
    sc = bpy.context.scene
    sc.render.engine = 'CYCLES'
    sc.cycles.device = 'CPU'
    sc.cycles.samples = samples
    sc.cycles.use_denoising = True
    sc.cycles.denoiser = 'OPENIMAGEDENOISE'
    sc.cycles.max_bounces = 4
    sc.render.resolution_x = sc.render.resolution_y = size
    sc.render.resolution_percentage = 100
    sc.render.film_transparent = True
    sc.view_settings.view_transform = 'Standard'
    sc.render.image_settings.file_format = 'PNG'
    sc.render.image_settings.color_mode = 'RGBA'
    w = bpy.data.worlds.new('w')
    sc.world = w
    w.use_nodes = True
    bg = w.node_tree.nodes['Background']
    bg.inputs['Color'].default_value = (0.85, 0.87, 0.9, 1)
    bg.inputs['Strength'].default_value = 0.45
    floor = box('floor', (0, 0, -0.01), (8, 8, 0.02), _material('floor', (1, 1, 1)))
    floor.is_shadow_catcher = True
    sun = bpy.data.lights.new('sun', 'SUN')
    sun.energy = 1.5
    sun.angle = math.radians(25)
    so = bpy.data.objects.new('sun', sun)
    bpy.context.collection.objects.link(so)
    so.rotation_euler = (math.radians(48), math.radians(8), math.radians(150))
    cam = bpy.data.cameras.new('cam')
    cam.type = 'ORTHO'
    cam.ortho_scale = cam_spec['ortho_scale_m']
    cam.clip_end = 50
    co = bpy.data.objects.new('cam', cam)
    bpy.context.collection.objects.link(co)
    az, el = math.radians(cam_spec['azimuth_deg']), math.radians(cam_spec['elevation_deg'])
    tgt = Vector(cam_spec['target'])
    d = Vector((math.sin(az) * math.cos(el), math.cos(az) * math.cos(el), math.sin(el)))
    co.location = tgt + d * 10
    co.rotation_euler = (-d).to_track_quat('-Z', 'Y').to_euler()
    sc.camera = co


def render_png(path):
    bpy.context.scene.render.filepath = path
    bpy.ops.render.render(write_still=True)
