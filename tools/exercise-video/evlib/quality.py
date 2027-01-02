"""Quality experiment: a smoother, more muscular figure (MakeHuman macro targets + our own muscle relief) and a softer render.

The relief is OUR work (numbers chosen by us from anatomy pictures in general, no mesh, texture or sculpt of anyone else was used):
smooth bumps and grooves laid over the subdivided body along its surface normal, and the same fields colour the muscles, so the
coloured regions follow the sculpted shapes. The MakeHuman macro targets (male, young, maximum muscle) are CC0."""
import math

import bpy
import numpy as np
from mathutils import Vector

from . import scene
from .mathx import smoothstep

RELIEF_SCALE = 1.8
TARGETS = [('macrodetails/caucasian-male-young.target', 1.0), ('macrodetails/universal-male-young-maxmuscle-averageweight.target', 1.0)]


def _g(x, s):
    return np.exp(-0.5 * (x / s) ** 2)


def _blob(d2):
    return np.clip(1.0 - d2, 0.0, 1.0) ** 1.4


def _face(n, d, a=0.15, b=0.55):
    """1 where the surface looks towards direction d."""
    return smoothstep(a, b, n @ np.asarray(d, float))


def _frame(A, B, P):
    """t along the limb A->B (0..1), and the vector from the axis to each point."""
    ax = B - A
    L = np.linalg.norm(ax)
    u = ax / L
    t = (P - A) @ u / L
    rad = (P - A) - np.outer(t * L, u)
    return t, rad, u, L


def fields(P, N, J):
    """(masks, relief): soft 0..1 masks per app muscle code, and the surface displacement in metres (along the normal)."""
    m = {}
    relief = np.zeros(len(P))
    x, y, z = P[:, 0], P[:, 1], P[:, 2]
    ax = np.abs(x)
    side = np.sign(x)
    front, back = _face(N, (0, -1, 0)), _face(N, (0, 1, 0))
    sh = J['sh_l']
    zs, zp, zn = sh[2], J['pelvis'][2], J['neck'][2]
    torso_y = (z > zp - 0.02) & (z < zn + 0.03)
    # --- chest: two pectorals with a groove between them and a lower edge
    dx, dz = ax - 0.085, z - (zs - 0.105)
    cu, su = math.cos(math.radians(24)), math.sin(math.radians(24))
    pu, pv = dx * cu + dz * su, -dx * su + dz * cu  # the pectoral is a fan pointing up and out towards the shoulder
    pc = dx / 0.088
    pec = _blob((pu / 0.112) ** 2 + (pv / 0.07) ** 2) * front * (z < zs + 0.012)
    m['chest'] = pec
    relief += 0.0115 * pec - 0.006 * _g(x, 0.009) * front * ((z > zs - 0.2) & (z < zs - 0.02)) - 0.0045 * _g(z - (zs - 0.187 + 0.02 * pc ** 2), 0.009) * (ax < 0.12) * front
    # --- deltoids: three heads round the shoulder ball
    for code, off, amp in (('front_delt', (0.0, -0.045, -0.02), 0.009), ('side_delt', (0.05, 0.0, -0.015), 0.01), ('rear_delt', (0.0, 0.05, -0.02), 0.008)):
        d2 = ((ax - (sh[0] + off[0])) / 0.058) ** 2 + ((y - (sh[1] + off[1])) / 0.052) ** 2 + ((z - (sh[2] + off[2])) / 0.075) ** 2
        f = _blob(d2) * (ax > 0.09)
        m[code] = f
        relief += amp * f
    # --- abs: blocks with the midline and the tendon lines between rows
    zr = (z - (zp + 0.02)) / 0.062
    rows = 0.5 * (1 + np.cos(2 * np.pi * zr)) ** 0.7
    inside = front * (ax < 0.06) * ((z > zp - 0.005) & (z < zp + 0.27))
    blocks = rows * _blob(((ax - 0.032) / 0.03) ** 2) * inside
    m['abs'] = np.clip(_blob(((ax - 0.032) / 0.04) ** 2) * inside, 0, 1)
    relief += 0.0055 * blocks - 0.003 * _g(x, 0.008) * inside
    # --- obliques and serratus along the ribs
    obl = _blob(((ax - 0.115) / 0.05) ** 2 + ((z - (zp + 0.14)) / 0.095) ** 2)
    obl = obl * np.maximum(front * 0.6, smoothstep(0.3, 0.7, np.abs(N[:, 0])))
    m['obliques'] = obl
    relief += 0.004 * obl
    serr = _blob(((ax - 0.13) / 0.03) ** 2 + ((z - (zs - 0.26)) / 0.07) ** 2) * (np.abs(N[:, 0]) > 0.4)
    relief += 0.003 * serr * (0.5 + 0.5 * np.cos((z - zs) / 0.03 * 2.5))
    # --- back: trapezius, lats, rhomboids, spine groove, erectors
    trap = _blob(((ax - 0.07) / 0.095) ** 2 + ((z - (zn - 0.03)) / 0.07) ** 2) * np.maximum(back, _face(N, (0, 0, 1), 0.3, 0.8) * 0.7)
    m['traps'] = trap
    relief += 0.009 * trap
    lat = _blob(((ax - 0.105) / 0.085) ** 2 + ((z - (zs - 0.2)) / 0.12) ** 2) * back
    rho = _blob(((ax - 0.05) / 0.05) ** 2 + ((z - (zs - 0.06)) / 0.07) ** 2) * back
    m['back'] = np.clip(lat + rho, 0, 1)
    relief += 0.0085 * lat + 0.006 * rho - 0.005 * _g(x, 0.008) * back * ((z > zp) & (z < zn))
    low = _blob(((ax - 0.04) / 0.032) ** 2 + ((z - (zp + 0.09)) / 0.12) ** 2) * back
    m['lower_back'] = low
    relief += 0.006 * low
    glu = _blob(((ax - 0.085) / 0.085) ** 2 + ((z - (zp - 0.07)) / 0.09) ** 2) * back
    m['glutes'] = glu
    relief += 0.013 * glu
    # --- arms, in the frame of each limb bone
    arm_f = np.zeros(len(P))
    for s in (1, -1):
        on = (side == s)
        A, B = J['sh_l'] * [s, 1, 1], J['el_l'] * [s, 1, 1]
        t, rad, u, L = _frame(A, B, P)
        rn = np.linalg.norm(rad, axis=1) + 1e-9
        dirn = rad / rn[:, None]
        fdir = np.array([0, -1, 0.0])
        fdir = fdir - fdir @ u * u
        fdir /= np.linalg.norm(fdir)
        ct = dirn @ fdir  # +1 front of the arm, -1 back
        in_seg = on * (rn < 0.11)
        prof = np.sin(np.pi * np.clip((t - 0.08) / 0.82, 0, 1)) ** 0.8 * (t > 0.08) * (t < 0.92)
        bic = smoothstep(0.1, 0.75, ct) * prof * in_seg
        tri = smoothstep(0.0, -0.7, ct) * prof * in_seg * (1 - 0.4 * _g(ct + 1, 0.35))
        m['biceps'] = np.maximum(m.get('biceps', 0), bic)
        m['triceps'] = np.maximum(m.get('triceps', 0), tri)
        relief += 0.0085 * bic + 0.0075 * tri
        # forearm
        A2, B2 = J['el_l'] * [s, 1, 1], J['wr_l'] * [s, 1, 1]
        t2, rad2, u2, L2 = _frame(A2, B2, P)
        rn2 = np.linalg.norm(rad2, axis=1)
        prof2 = np.sin(np.pi * np.clip(t2 / 0.85, 0, 1)) ** 0.7 * (t2 > 0) * (t2 < 0.85)
        fa = on * (rn2 < 0.08) * prof2
        m['forearms'] = np.maximum(m.get('forearms', 0), fa)
        relief += 0.0055 * fa
    # --- legs
    for s in (1, -1):
        on = (side == s)
        A, B = J['hip_l'] * [s, 1, 1], J['kn_l'] * [s, 1, 1]
        t, rad, u, L = _frame(A, B, P)
        rn = np.linalg.norm(rad, axis=1) + 1e-9
        dirn = rad / rn[:, None]
        ct = dirn @ np.array([0, -1.0, 0])
        cl = dirn @ np.array([s * 1.0, 0, 0])
        in_seg = on * (rn < 0.14) * (t > 0.05) * (t < 0.97)
        prof = np.sin(np.pi * np.clip((t - 0.05) / 0.9, 0, 1)) ** 0.7
        quad = smoothstep(0.05, 0.7, ct) * prof * in_seg * (0.75 + 0.25 * smoothstep(-0.2, 0.8, cl))
        ham = smoothstep(-0.05, -0.7, ct) * prof * in_seg
        m['quads'] = np.maximum(m.get('quads', 0), quad)
        m['hamstrings'] = np.maximum(m.get('hamstrings', 0), ham)
        relief += 0.011 * quad + 0.008 * ham
        A2, B2 = J['kn_l'] * [s, 1, 1], J['an_l'] * [s, 1, 1]
        t2, rad2, u2, L2 = _frame(A2, B2, P)
        rn2 = np.linalg.norm(rad2, axis=1) + 1e-9
        ct2 = (rad2 / rn2[:, None]) @ np.array([0, 1.0, 0])
        calf = on * (rn2 < 0.1) * smoothstep(0.0, 0.7, ct2) * np.sin(np.pi * np.clip((t2 - 0.02) / 0.6, 0, 1)) ** 0.8 * (t2 > 0.02) * (t2 < 0.62)
        m['calves'] = np.maximum(m.get('calves', 0), calf)
        relief += 0.012 * calf
    return m, relief * RELIEF_SCALE


def colour(masks, main, helping, pal):
    base = np.tile(scene.hex_rgb(pal['figure']), (len(next(iter(masks.values()))), 1))
    out = base.copy()
    for code in helping:
        f = smoothstep(0.08, 0.30, masks.get(code, 0))[:, None]
        out = out * (1 - f) + scene.hex_rgb(pal['helping']) * f
    for code in main:
        f = smoothstep(0.08, 0.28, masks.get(code, 0))[:, None]
        out = out * (1 - f) + scene.hex_rgb(pal['main']) * f
    return out


def build(rig, main, helping, pal, levels=2):
    """Armature + the subdivided, sculpted, coloured mesh. Returns (armature, object)."""
    arm_data = bpy.data.armatures.new('rig')
    arm = bpy.data.objects.new('rig', arm_data)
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
        eb[name] = b
    for name, parent, _, _ in rig.bones:
        if parent:
            eb[name].parent = eb[parent]
    bpy.ops.object.mode_set(mode='OBJECT')
    mesh = bpy.data.meshes.new('body')
    mesh.from_pydata([tuple(v) for v in rig.verts], [], [tuple(f) for f in rig.faces])
    mesh.update()
    obj = bpy.data.objects.new('body', mesh)
    bpy.context.collection.objects.link(obj)
    for bone, lst in rig.weights.items():
        if lst:
            g = obj.vertex_groups.new(name=bone)
            for i, w in lst:
                g.add([int(i)], float(w), 'REPLACE')
    sub = obj.modifiers.new('Subsurf', 'SUBSURF')
    sub.levels = sub.render_levels = levels
    sub.subdivision_type = 'CATMULL_CLARK'
    bpy.context.view_layer.objects.active = obj
    obj.select_set(True)
    bpy.ops.object.modifier_apply(modifier='Subsurf')
    me = obj.data
    n = len(me.vertices)
    P = np.empty(n * 3)
    me.vertices.foreach_get('co', P)
    P = P.reshape(-1, 3)
    N = np.empty(n * 3)
    me.vertices.foreach_get('normal', N)
    N = N.reshape(-1, 3)
    J = {k: np.asarray(v, float) for k, v in rig.joints.items()}
    masks, relief = fields(P, N, J)
    P2 = P + N * relief[:, None]
    me.vertices.foreach_set('co', P2.ravel())
    me.update()
    for p in me.polygons:
        p.use_smooth = True
    cols = colour(masks, main, helping, pal)
    attr = me.color_attributes.new('Col', 'FLOAT_COLOR', 'POINT')
    lin = scene.srgb_to_linear(cols)
    attr.data.foreach_set('color', np.hstack([lin, np.ones((n, 1))]).ravel())
    obj.parent = arm
    mod = obj.modifiers.new('Armature', 'ARMATURE')
    mod.object = arm
    mod.use_deform_preserve_volume = True
    obj.data.materials.append(skin_material(pal))
    return arm, obj, P2


def skin_material(pal):
    m = bpy.data.materials.new('skin')
    m.use_nodes = True
    b = m.node_tree.nodes['Principled BSDF']
    b.inputs['Roughness'].default_value = 0.42
    for k, v in (('Subsurface Weight', 0.08), ('Specular IOR Level', 0.45), ('Sheen Weight', 0.15)):
        if k in b.inputs:
            b.inputs[k].default_value = v
    a = m.node_tree.nodes.new('ShaderNodeVertexColor')
    a.layer_name = 'Col'
    m.node_tree.links.new(a.outputs['Color'], b.inputs['Base Color'])
    return m


def stage(bg_hex, cam_spec, size, samples, persp_mm=70):
    """Soft studio: a big overhead softbox, a fill, a rim, world light; clean floor with a soft contact shadow; perspective camera."""
    sc = bpy.context.scene
    sc.render.engine = 'CYCLES'
    sc.cycles.device = 'CPU'
    sc.cycles.samples = samples
    sc.cycles.use_denoising = True
    sc.cycles.denoiser = 'OPENIMAGEDENOISE'
    sc.cycles.max_bounces = 6
    sc.render.resolution_x = sc.render.resolution_y = size
    sc.render.film_transparent = False
    sc.view_settings.view_transform = 'Standard'
    w = bpy.data.worlds.new('w')
    sc.world = w
    w.use_nodes = True
    bg = w.node_tree.nodes['Background']
    rgb = scene.srgb_to_linear(scene.hex_rgb(bg_hex))
    bg.inputs['Color'].default_value = (*rgb, 1)
    bg.inputs['Strength'].default_value = 0.6
    floor = scene.box('floor', (0, 0, -0.01), (14, 14, 0.02), scene._material('floor', scene.hex_rgb(bg_hex), rough=0.9))

    def area(name, loc, size_m, energy, target=(0, 0, 0.7), color=(1, 1, 1)):
        d = bpy.data.lights.new(name, 'AREA')
        d.energy = energy
        d.size = size_m
        d.color = color
        o = bpy.data.objects.new(name, d)
        bpy.context.collection.objects.link(o)
        o.location = loc
        o.rotation_euler = (Vector(target) - Vector(loc)).to_track_quat('-Z', 'Y').to_euler()
    area('key', (2.4, -1.4, 2.6), 2.2, 110, color=(1.0, 0.97, 0.93))
    area('fill', (-2.6, -1.2, 1.8), 3.0, 22, color=(0.92, 0.96, 1.0))
    area('rim', (0.4, 2.6, 2.2), 1.6, 60)
    cam = bpy.data.cameras.new('cam')
    cam.lens = persp_mm
    cam.sensor_width = 36
    cam.clip_end = 60
    co = bpy.data.objects.new('cam', cam)
    bpy.context.collection.objects.link(co)
    az, el = math.radians(cam_spec['azimuth_deg']), math.radians(cam_spec['elevation_deg'])
    tgt = Vector(cam_spec['target'])
    d = Vector((math.sin(az) * math.cos(el), math.cos(az) * math.cos(el), math.sin(el)))
    co.location = tgt + d * cam_spec['distance_m']
    co.rotation_euler = (-d).to_track_quat('-Z', 'Y').to_euler()
    sc.camera = co


def grip_hand(arm, curls=((62, 78, 52), (66, 82, 55), (66, 82, 55), (62, 78, 50)), thumb=(55, 60, 45), axis=(1.0, 0.0, 0.0)):
    """Wrap the fingers of both hands round a bar whose axis is `axis` (world): every finger bone turns about that axis, each by its own angle, so
    the three bones together go round the bar. Call after the arms are posed. The thumb turns the same way, less."""
    from mathutils import Matrix
    ax = Vector(axis).normalized()

    def turn(pb, deg):
        m = pb.matrix.copy()
        loc = m.translation.copy()
        r = Matrix.Rotation(math.radians(deg), 3, ax)
        pb.matrix = Matrix.Translation(loc) @ (r @ m.to_3x3()).to_4x4()
        bpy.context.view_layer.update()

    for s in 'LR':
        chains = [[f'finger{n}-{k}.{s}' for k in (1, 2, 3)] for n in (2, 3, 4, 5)]
        for chain, ang in zip(chains, curls):
            for name, a in zip(chain, ang):
                turn(arm.pose.bones[name], a)
        for name, a in zip([f'finger1-{k}.{s}' for k in (1, 2, 3)], thumb):
            turn(arm.pose.bones[name], a)
