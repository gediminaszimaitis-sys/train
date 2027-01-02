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


def twist_forearms(arm, deg):
    """Turn the forearm bones about their own axis (palms towards the feet); the wrist and hand follow."""
    for s in 'LR':
        pb = arm.pose.bones[f'lowerarm01.{s}']
        axis = (pb.tail - pb.head).normalized()
        m = pb.matrix.copy()
        loc = m.translation.copy()
        rot = Matrix.Rotation(math.radians(deg * (1 if s == 'L' else -1)), 3, axis)
        pb.matrix = Matrix.Translation(loc) @ (rot @ m.to_3x3()).to_4x4()
        bpy.context.view_layer.update()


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


class Rod:
    """A thin cylinder between two points that can be moved every frame (cables, rails)."""

    def __init__(self, name, radius, material):
        self.obj = cylinder(name, (0, 0, 0), (0, 0, 1), radius, 1.0, material, segs=12)

    def set(self, a, b):
        a, b = Vector(a), Vector(b)
        d = b - a
        self.obj.location = (a + b) / 2
        self.obj.rotation_mode = 'QUATERNION'
        self.obj.rotation_quaternion = Vector((0, 0, 1)).rotation_difference(d.normalized())
        self.obj.scale = (1, 1, d.length)


def _mats():
    return {
        'frame': _material('frame', (0.24, 0.25, 0.26), rough=0.5, metallic=0.2),
        'pad': _material('pad', (0.16, 0.17, 0.18), rough=0.8),
        'steel': _material('steel', (0.72, 0.74, 0.76), rough=0.3, metallic=0.9),
        'plate': _material('plate', (0.12, 0.12, 0.13), rough=0.6),
        'cable': _material('cable', (0.08, 0.08, 0.09), rough=0.5),
    }


class BenchEquip:
    """A flat bench, two uprights and a barbell with small plates."""

    def __init__(self, sv, bench_top=0.45):
        m = _mats()
        frame_m, pad_m, steel, plate_m = m['frame'], m['pad'], m['steel'], m['plate']
        box('pad', (0, -0.15, bench_top - 0.045), (0.30, 1.40, 0.09), pad_m)
        box('beam', (0, -0.15, bench_top - 0.16), (0.07, 1.10, 0.07), frame_m)
        for y in (-0.62, 0.32):
            box(f'foot_{y}', (0, y, 0.025), (0.62, 0.06, 0.05), frame_m)
            box(f'leg_{y}', (0, y, 0.15), (0.06, 0.06, 0.25), frame_m)
        for x in (-0.58, 0.58):
            box(f'upright_{x}', (x, 0.5, 0.65), (0.06, 0.06, 1.3), frame_m)
            box(f'upfoot_{x}', (x, 0.5, 0.025), (0.08, 0.6, 0.05), frame_m)
            box(f'hook_{x}', (x, 0.42, 1.05), (0.05, 0.16, 0.03), frame_m)
        self.bar = bpy.data.objects.new('bar', None)  # an empty: the parts are placed around it in world-aligned coordinates
        bpy.context.collection.objects.link(self.bar)

        def part(name, x, radius, length, material, segs=32):
            o = cylinder(name, (0, 0, 0), (1, 0, 0), radius, length, material, segs)
            o.parent = self.bar
            o.location = Vector((x, 0, 0))

        part('shaft', 0, 0.014, 2.2, steel)
        for sg in (-1, 1):
            part(f'sleeve_{sg}', sg * 0.78, 0.025, 0.4, steel)
            part(f'plate_{sg}', sg * 0.62, 0.14, 0.03, plate_m, 48)  # small plates, so that they do not hide the arms in a side view

    def update(self, fr):
        self.bar.location = fr.bar.tolist()


class LatPulldownEquip:
    """A seat with thigh pads, a tower with a weight stack in front, an overhead pulley and a wide bar on a cable."""

    def __init__(self, sv):
        m = _mats()
        self.sv = sv
        hip, f0 = sv.J['hip_l'], sv.frame(0.0)
        top = sv.seat_top
        box('seat', (0, hip[1], top - 0.04), (0.38, 0.42, 0.08), m['pad'])
        box('seat_post', (0, hip[1], top / 2 - 0.04), (0.08, 0.08, top - 0.08), m['frame'])
        ty = float(sv.pulley[1]) - 1.05  # the tower stands in front of the user
        box('base', (0, (hip[1] + ty) / 2, 0.025), (0.7, abs(hip[1] - ty) + 0.5, 0.05), m['frame'])
        for x in (-0.22, 0.22):
            box(f'tower_{x}', (x, ty, 1.12), (0.06, 0.08, 2.25), m['frame'])
        box('stack', (0, ty - 0.14, 0.7), (0.4, 0.22, 1.3), m['plate'])
        box('beam', (0, (ty + sv.pulley[1]) / 2, 2.22), (0.08, abs(ty - sv.pulley[1]) + 0.1, 0.07), m['frame'])
        p = cylinder('pulley', tuple(sv.pulley), (1, 0, 0), 0.075, 0.04, m['steel'], 40)
        p.location = Vector(sv.pulley.tolist())
        # thigh pads: a bar across the thighs, held by an arm from the side
        kz = f0.joints['kn_l'][2] + 0.105
        ky = f0.joints['kn_l'][1] + 0.08
        cylinder('thigh_pad', (0, ky, kz), (1, 0, 0), 0.05, 0.5, m['pad'])
        for x in (-0.27, 0.27):
            box(f'pad_arm_{x}', (x, ky, kz / 2 + 0.05), (0.04, 0.05, kz - 0.1), m['frame'])
        self.bar = cylinder('bar', (0, 0, 0), (1, 0, 0), 0.015, 1.12, m['steel'])
        self.cables = [Rod(f'cable_{i}', 0.006, m['cable']) for i in range(3)]
        self.ends = [Rod(f'end_{i}', 0.015, m['steel']) for i in (-1, 1)]

    def update(self, fr):
        bar = fr.bar
        self.bar.location = bar.tolist()
        junction = bar + np.array([0.0, 0.0, 0.42])
        for rod, sg in zip(self.cables[:2], (-1, 1)):
            rod.set(bar + np.array([sg * 0.5, 0, 0]), junction)
        self.cables[2].set(junction, self.sv.pulley)
        for rod, sg in zip(self.ends, (-1, 1)):
            rod.set(bar + np.array([sg * 0.56, 0, 0]), bar + np.array([sg * 0.5, 0, -0.07]))


class LegPressEquip:
    """A reclined seat and back pad, rails up a slope and a platform on a sled; handles beside the hips."""

    def __init__(self, sv):
        m = _mats()
        self.sv, u = sv, sv.u
        rot, shift = sv.rot, sv.shift
        hipm = (sv.J['hip_l'] + sv.J['hip_r']) / 2.0
        top = sv.seat_top
        box('seat', (0, hipm[1] + 0.02, top - 0.04), (0.42, 0.40, 0.08), m['pad'])
        back = box('back_pad', (0, 0, 0), (0.42, 0.09, 0.8), m['pad'])
        rest_c = np.array([0.0, 0.135, float(sv.rest['pelvis'][2]) + 0.3])
        back.location = Vector((rot @ rest_c + shift).tolist())
        back.rotation_mode = 'QUATERNION'
        back.rotation_quaternion = Matrix(rot.tolist()).to_quaternion()
        perp = np.array([0.0, -u[2], u[1]])  # at right angles to the slope, pointing down and forward (under the sled)
        mid = sv.frame(0.5 * sum(p['s'] for p in sv.spec['phases'])).bar
        for x in (-0.36, 0.36):
            start = np.array([x, *(mid[1:] + perp[1:] * 0.3)]) - u * 0.9
            end = start + u * 1.9
            Rod(f'rail_{x}', 0.03, m['frame']).set(start, end)
            box(f'handle_{x}', (x * 0.95, hipm[1] - 0.02, hipm[2] + 0.13), (0.04, 0.22, 0.04), m['frame'])
            box(f'side_{x}', (x * 1.02, hipm[1], top / 2), (0.05, 0.5, top), m['frame'])
        box('base', (0, hipm[1] - 0.45, 0.025), (0.95, 1.9, 0.05), m['frame'])
        self.platform = box('platform', (0, 0, 0), (0.62, 0.5, 0.05), m['steel'])
        self.platform.rotation_mode = 'QUATERNION'
        self.platform.rotation_quaternion = Vector((0, 0, 1)).rotation_difference(Vector(u.tolist()))

    def update(self, fr):
        self.platform.location = fr.bar.tolist()


def equipment(model, sv):
    return {'bench_barbell': BenchEquip, 'lat_pulldown': LatPulldownEquip, 'leg_press': LegPressEquip}[model](sv)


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
