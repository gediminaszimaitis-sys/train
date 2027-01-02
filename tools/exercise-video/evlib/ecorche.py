"""The "écorché" figure: BodyParts3D muscle meshes (CC BY 4.0) fitted to the MakeHuman body, plus the MakeHuman head, hands, feet and black shorts.

Layers (all move with the same MakeHuman skeleton):
  - the muscles: every atlas muscle is its own piece of surface; grey, the target muscles coloured;
  - a dark "filler" body (the MakeHuman body pulled in a little) that is seen in the thin gaps between muscles;
  - the MakeHuman head, neck, hands and feet in the same grey, and the shorts.
Skin weights of the muscles are copied from the nearest MakeHuman vertex."""
import bpy
import bmesh  # noqa: E402  (a submodule of bpy: import it after bpy)
import numpy as np
from mathutils import Vector
from mathutils.kdtree import KDTree

from . import bp3d, scene
from .quality import skin_material


SMOOTH_ITERS = {'FJ1452': 12}      # the abdominal wall is a noisy sheet: smooth it more than the rest
SUBDIVIDE_MUSCLES = 1
ABS_SHEET_TOP = 1.12      # atlas height (m) above which the abdominal sheet is left out
CHEST_LIFT = 0.012        # the pectorals are moved forwards a little so they lie on top
SUBDIVIDE_KEYS = ('chest', 'front_delt', 'side_delt', 'rear_delt', 'biceps', 'triceps', 'forearms', 'traps', 'back')   # the muscles the camera sees close


def _armature(rig):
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
    return arm


def _zone_weights(rig):
    """Per MakeHuman vertex: how much of it belongs to the head, the hands and the feet (0..1), from its skin weights."""
    n = len(rig.verts)
    z = {'head': np.zeros(n), 'hand': np.zeros(n), 'foot': np.zeros(n)}
    for bone, lst in rig.weights.items():
        key = None
        if bone.startswith(('head', 'neck', 'jaw', 'eye', 'tongue', 'oculi', 'orbicularis', 'oris', 'risorius', 'temporalis', 'levator', 'special')):
            key = 'head'
        elif bone.startswith(('wrist', 'metacarpal', 'finger')):
            key = 'hand'
        elif bone.startswith(('foot', 'toe')):
            key = 'foot'
        if key:
            for i, w in lst:
                z[key][i] += w
    return {k: np.clip(v, 0, 1) for k, v in z.items()}


def _mesh_object(name, verts, faces, weights_per_vertex, group_names, colours):
    """A mesh with vertex groups (weights_per_vertex: list of dicts bone -> weight) and a 'Col' colour attribute."""
    me = bpy.data.meshes.new(name)
    bm = bmesh.new()
    dv = bm.verts.layers.deform.verify()
    obj = bpy.data.objects.new(name, me)
    bpy.context.collection.objects.link(obj)
    gi = {}
    for g in group_names:
        gi[g] = obj.vertex_groups.new(name=g).index
    bv = [bm.verts.new(tuple(p)) for p in verts]
    for v, wd in zip(bv, weights_per_vertex):
        for b, w in wd.items():
            v[dv][gi[b]] = w
    bm.verts.ensure_lookup_table()
    for f in faces:
        try:
            bm.faces.new([bv[i] for i in f])
        except ValueError:
            pass
    bm.to_mesh(me)
    bm.free()
    for p in me.polygons:
        p.use_smooth = True
    attr = me.color_attributes.new('Col', 'FLOAT_COLOR', 'POINT')
    lin = scene.srgb_to_linear(np.asarray(colours, float))
    attr.data.foreach_set('color', np.hstack([lin, np.ones((len(colours), 1))]).ravel())
    return obj


def build(rig, atlas, fit, main, helping, pal, shorts_z=(0.80, 1.0), shrink=0.022):
    """Returns (armature, [objects])."""
    arm = _armature(rig)
    bones = [b[0] for b in rig.bones]
    n = len(rig.verts)
    mh_w = [dict() for _ in range(n)]
    for b, lst in rig.weights.items():
        for i, w in lst:
            mh_w[i][b] = w
    tree = KDTree(n)
    for i, p in enumerate(rig.verts):
        tree.insert(Vector(p), i)
    tree.balance()

    grey = np.array(scene.hex_rgb(pal['figure']), float)
    orange, pale = np.array(scene.hex_rgb(pal['main']), float), np.array(scene.hex_rgb(pal['helping']), float)
    under = grey * 0.62

    # ---- muscles
    groups = {True: ([], [], [], [], [0]), False: ([], [], [], [], [0])}   # subdivided?  -> V, F, C, W, base
    for fid, (key, label) in bp3d.MUSCLES.items():
        for side in 'rl':
            try:
                V, F = atlas.muscle(fid, side)
            except FileNotFoundError:
                continue
            keep = np.ones(len(F), bool)
            if key == 'forearms':                      # the atlas keeps the tendons going into the hand: cut at the wrist
                wr_z = fit.A[side]['wr'][2]
                keep = np.array([V[f][:, 2].mean() > wr_z - 0.004 for f in F])
            elif key in ('calves', None) and fid in ('FJ1439', 'FJ1440', 'FJ1406', 'FJ1409', 'FJ1410', 'FJ1411', 'FJ1414', 'FJ1437', 'FJ1394', 'FJ1397'):
                an_z = fit.A[side]['an'][2]
                keep = np.array([V[f][:, 2].mean() > an_z + 0.07 for f in F])
            P = fit.apply(V, side, bp3d.candidates(fid, key), bp3d.BIAS.get(key) if fid not in bp3d.LEG_NONE + bp3d.THIGH_NONE else None)
            if fid == 'FJ1452':                        # the abdominal sheet also covers the lower ribs, where the pectoral lies on top of it
                keep &= np.array([V[f][:, 2].mean() < ABS_SHEET_TOP for f in F])
            if fid == 'FJ1452':
                P = P + np.array([0.0, 0.012, 0.0])
            if key == 'chest':
                P = P + np.array([0.0, -CHEST_LIFT, 0.0])
            zc = np.array([P[f][:, 2].mean() for f in F])
            keep &= ~((zc > shorts_z[0]) & (zc < shorts_z[1]))
            F = [f for f, k in zip(F, keep) if k]
            if not F:
                continue
            used = sorted({i for f in F for i in f})
            remap = {o: i for i, o in enumerate(used)}
            Pu = taubin(P[used], [[remap[i] for i in f] for f in F], SMOOTH_ITERS.get(fid, 3))
            V_all, F_all, C_all, W_all, base = groups[key in SUBDIVIDE_KEYS and fid not in SMOOTH_ITERS]
            V_all.append(Pu)
            F_all += [[base[0] + remap[i] for i in f] for f in F]
            C_all.append(np.tile(_muscle_colour(key, main, helping, grey, orange, pale), (len(Pu), 1)))
            for p in Pu:
                _, idx, _ = tree.find(Vector(p))
                W_all.append(mh_w[idx])
            base[0] += len(Pu)
    objs_m = []
    for subdiv, (V_all, F_all, C_all, W_all, _b) in groups.items():
        if not V_all:
            continue
        o = _mesh_object('muscles_sub' if subdiv else 'muscles', np.vstack(V_all), F_all, W_all, bones, np.vstack(C_all))
        if subdiv and SUBDIVIDE_MUSCLES:
            sub = o.modifiers.new('Subsurf', 'SUBSURF')
            sub.levels = sub.render_levels = SUBDIVIDE_MUSCLES
            sub.subdivision_type = 'CATMULL_CLARK'
            sub.boundary_smooth = 'PRESERVE_CORNERS'
            bpy.context.view_layer.objects.active = o
            o.select_set(True)
            bpy.ops.object.modifier_apply(modifier='Subsurf')
            for p_ in o.data.polygons:
                p_.use_smooth = True
        print(o.name, 'vertices', len(o.data.vertices), flush=True)
        objs_m.append(o)

    # ---- body: filler (pulled in) + head/hands/feet/shorts (as they are)
    zone = _zone_weights(rig)
    vis = np.maximum.reduce([zone['head'], zone['hand'], zone['foot']])
    x = rig.verts[:, 0]
    z = rig.verts[:, 2]
    sh = scene_smooth((z - shorts_z[0]) / 0.02) * (1 - scene_smooth((z - shorts_z[1]) / 0.02)) * (np.abs(x) < 0.3)
    normals = _vertex_normals(rig.verts, rig.faces)
    pull = shrink * (1 - vis) * (1 - sh)
    Vb = rig.verts - normals * pull[:, None]
    chest_zone = scene_smooth((z - 0.93) / 0.05) * (1 - scene_smooth((np.abs(x) - 0.20) / 0.05))   # where the atlas leaves ribs uncovered: pale, like fascia
    cols = under[None, :] * (1 - chest_zone[:, None]) + grey * 0.88 * chest_zone[:, None]
    cols = cols * (1 - vis[:, None]) + grey * vis[:, None]
    black = np.array(scene.hex_rgb(pal.get('shorts', '#202226')), float)
    cols = cols * (1 - sh[:, None]) + black * sh[:, None]
    body = _mesh_object('body', Vb, [tuple(f) for f in rig.faces], mh_w, bones, cols)
    sub = body.modifiers.new('Subsurf', 'SUBSURF')
    sub.levels = sub.render_levels = 2
    sub.subdivision_type = 'CATMULL_CLARK'
    bpy.context.view_layer.objects.active = body
    body.select_set(True)
    bpy.ops.object.modifier_apply(modifier='Subsurf')
    objs = objs_m + [body]
    for o in objs:
        o.parent = arm
        m = o.modifiers.new('Armature', 'ARMATURE')
        m.object = arm
        m.use_deform_preserve_volume = True
        o.data.materials.append(skin_material(pal))
    return arm, objs


def taubin(P, F, iters, lam=0.5, mu=-0.53):
    """Smooths a surface without shrinking it (alternating positive and negative Laplacian steps). P: (n,3), F: faces (index lists)."""
    if iters <= 0:
        return P
    a = np.array([[f[i], f[(i + 1) % len(f)]] for f in F for i in range(len(f))])
    a = np.vstack([a, a[:, ::-1]])
    cnt = np.bincount(a[:, 0], minlength=len(P)).astype(float)
    P = P.copy()
    for k in range(iters * 2):
        acc = np.zeros_like(P)
        np.add.at(acc, a[:, 0], P[a[:, 1]])
        avg = acc / np.maximum(cnt, 1)[:, None]
        step = lam if k % 2 == 0 else mu
        P = np.where(cnt[:, None] > 0, P + step * (avg - P), P)
    return P


def scene_smooth(t):
    t = np.clip(t, 0, 1)
    return t * t * (3 - 2 * t)


def _muscle_colour(key, main, helping, grey, orange, pale):
    if key in main:
        return orange
    if key in helping:
        return pale
    return grey


def _vertex_normals(V, F):
    N = np.zeros_like(V)
    for f in F:
        a, b, c = V[f[0]], V[f[1]], V[f[2]]
        nrm = np.cross(b - a, c - a)
        for i in f:
            N[i] += nrm
    L = np.linalg.norm(N, axis=1, keepdims=True)
    return N / np.maximum(L, 1e-12)
