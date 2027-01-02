"""The two figures as plain data (no Blender): a mesh, a skeleton in its rest pose and the bones that the solver aims.

Coordinates: metres, z up, the figure stands on z = 0, faces -y, its left side is +x ("_l")."""
from dataclasses import dataclass, field

import numpy as np

JOINTS = ['pelvis', 'neck', 'head', 'head_top', 'sh_l', 'sh_r', 'el_l', 'el_r', 'wr_l', 'wr_r', 'hip_l', 'hip_r', 'kn_l', 'kn_r', 'an_l', 'an_r', 'toe_l', 'toe_r']

@dataclass
class Rig:
    name: str
    joints: dict                      # joint name -> rest position
    bones: list                       # (name, parent or None, head xyz, tail xyz)
    root: str                         # the bone that carries the whole body
    aims: list                        # ('to', bone, joint) or ('dir', bone, from joint, to joint)
    verts: np.ndarray                 # (N,3) rest positions
    faces: list                       # tuples of vertex indices
    weights: dict                     # bone name -> list of (vertex, weight)
    parts: list                       # per vertex: 'torso', 'neck', 'arm_up_l' ...
    extra: dict = field(default_factory=dict)

    def length(self, a, b):
        return float(np.linalg.norm(np.asarray(self.joints[a]) - np.asarray(self.joints[b])))


def aims_for(chains, foot):
    """chains: (bones of a chain from the body outwards, joint at its end) for the left side; returns both sides.

    Every bone of a chain is aimed from where it starts (which follows its parent) at the joint at the chain's end, so a chain of short
    bones ends exactly on the joint. The foot is only turned to point from the ankle to the toe."""
    out = []
    for s in 'lr':
        for bones, joint in chains:
            for b in bones:
                out.append(('to', b.replace('{s}', s).replace('{S}', s.upper()), f'{joint}_{s}'))
        out.append(('dir', foot.replace('{s}', s).replace('{S}', s.upper()), f'an_{s}', f'toe_{s}'))
    return out


# ---------------------------------------------------------------- the mannequin (our own figure, built from primitives)

def _tube(a, b, prof, side, front, segs=28, rings=36):
    """A closed tube from a to b; prof = [(t, half width, half depth)] gives the shape; returns (verts, quads)."""
    a, b = np.asarray(a, float), np.asarray(b, float)
    verts, ring_idx = [], []
    th = np.linspace(0, 2 * np.pi, segs, endpoint=False)
    if rings:  # more rings along the tube (so that muscle regions have enough points), shape interpolated
        ts = np.array([p[0] for p in prof])
        grid = np.unique(np.concatenate([np.linspace(ts[0], ts[-1], rings), ts]))
        prof = [(t, float(np.interp(t, ts, [p[1] for p in prof])), float(np.interp(t, ts, [p[2] for p in prof]))) for t in grid]
    for t, rw, rd in prof:
        c = a + (b - a) * t
        ring = [c + side * rw * np.cos(x) + front * rd * np.sin(x) for x in th]
        ring_idx.append(list(range(len(verts), len(verts) + segs)))
        verts.extend(ring)
    quads = []
    for r in range(len(prof) - 1):
        for k in range(segs):
            k2 = (k + 1) % segs
            quads.append((ring_idx[r][k], ring_idx[r][k2], ring_idx[r + 1][k2], ring_idx[r + 1][k]))
    return verts, quads


def _capsule_prof(length, r0, r1, mid=None, cap=5):
    """Tapered capsule profile along a segment of `length` (t measured along the segment, caps extend a bit beyond 0 and 1)."""
    prof = []
    for i in range(cap, 0, -1):  # start cap, from the tip inwards
        ang = (i / cap) * np.pi / 2
        prof.append((-(r0 / length) * np.sin(ang), r0 * np.cos(ang), r0 * np.cos(ang)))
    body = [(0.0, r0, r0)] + ([(mid[0], mid[1], mid[1])] if mid else []) + [(1.0, r1, r1)]
    prof.extend(body)
    for i in range(1, cap + 1):
        ang = (i / cap) * np.pi / 2
        prof.append((1 + (r1 / length) * np.sin(ang), r1 * np.cos(ang), r1 * np.cos(ang)))
    return prof


def make_mannequin():
    """Our own stylised figure: a 1.75 m standing mannequin (arms slightly away from the body) made of tapered capsules.

    Nothing in it comes from any other source, so it has no licence to track."""
    J = {
        'pelvis': (0, 0, 0.95), 'neck': (0, 0.0, 1.49), 'head': (0, -0.01, 1.62), 'head_top': (0, -0.01, 1.76),
        'sh_l': (0.19, 0, 1.44), 'el_l': (0.265, 0, 1.155), 'wr_l': (0.33, 0, 0.91),
        'hip_l': (0.09, 0, 0.93), 'kn_l': (0.10, -0.01, 0.50), 'an_l': (0.10, 0, 0.08), 'toe_l': (0.105, -0.17, 0.03),
    }
    for k in list(J):
        if k.endswith('_l'):
            x, y, z = J[k]
            J[k[:-2] + '_r'] = (-x, y, z)
    J = {k: np.array(v, float) for k, v in J.items()}
    X, Y, Z = np.array([1.0, 0, 0]), np.array([0, -1.0, 0]), np.array([0, 0, 1.0])  # side, front, up
    verts, faces, parts = [], [], []

    def add(v, q, part):
        base = len(verts)
        verts.extend(v)
        faces.extend([tuple(i + base for i in f) for f in q])
        parts.extend([part] * len(v))

    # torso: one tube from the hip line to the neck, wider at the shoulders and at the hips
    tp = [(-0.08, 0.10, 0.07), (-0.04, 0.155, 0.095), (0.05, 0.17, 0.105), (0.25, 0.135, 0.095), (0.5, 0.15, 0.105), (0.75, 0.185, 0.115),
          (0.93, 0.19, 0.1), (1.0, 0.08, 0.06), (1.04, 0.05, 0.05)]
    add(*_tube(J['pelvis'], J['neck'], tp, X, Y), 'torso')
    add(*_tube(J['neck'], J['head_top'] + (J['head_top'] - J['neck']) * 0.0, [(-0.05, 0.05, 0.05), (0.0, 0.055, 0.055), (0.25, 0.05, 0.05), (0.32, 0.075, 0.09),
                                                                       (0.55, 0.085, 0.105), (0.85, 0.075, 0.095), (1.0, 0.04, 0.06), (1.02, 0.01, 0.02)], X, Y), 'neck')
    for s, sg in (('l', 1), ('r', -1)):
        ln = lambda a, b: float(np.linalg.norm(J[a + '_' + s] - J[b + '_' + s]))
        for fam, a, b, r0, r1, mid in (('arm_up', 'sh', 'el', 0.058, 0.042, (0.35, 0.056)), ('arm_lo', 'el', 'wr', 0.042, 0.033, (0.3, 0.046)),
                                       ('leg_up', 'hip', 'kn', 0.085, 0.058, (0.3, 0.083)), ('leg_lo', 'kn', 'an', 0.058, 0.04, (0.3, 0.056))):
            A, B = J[a + '_' + s], J[b + '_' + s]
            L = float(np.linalg.norm(B - A))
            prof = _capsule_prof(L, r0, r1, mid)
            add(*_tube(A, B, [(t, w, d) for t, w, d in prof], X, Y, segs=24), f'{fam}_{s}')
        # hand: a flat capsule continuing the forearm
        wr = J['wr_' + s]
        dirv = (wr - J['el_' + s]) / ln('wr', 'el')
        add(*_tube(wr, wr + dirv * 0.09, _capsule_prof(0.09, 0.034, 0.02, cap=4), X, Y, segs=16), f'arm_lo_{s}')
        # foot
        an, toe = J['an_' + s], J['toe_' + s]
        add(*_tube(an + np.array([0, 0.03, -0.01]), toe + np.array([0, -0.02, 0.0]), _capsule_prof(0.2, 0.05, 0.04, cap=4), X, Z, segs=16), f'leg_lo_{s}')
    verts = np.array(verts, float)

    names = {'arm_up': 'upperarm', 'arm_lo': 'forearm', 'leg_up': 'thigh', 'leg_lo': 'shin'}
    bones = [('pelvis', None, J['pelvis'], J['pelvis'] + np.array([0, 0, 0.1])),
             ('spine', 'pelvis', J['pelvis'], J['neck']), ('neck', 'spine', J['neck'], J['head_top'])]
    for s in 'lr':
        bones += [(f'upperarm_{s}', 'spine', J['sh_' + s], J['el_' + s]), (f'forearm_{s}', f'upperarm_{s}', J['el_' + s], J['wr_' + s] + (J['wr_' + s] - J['el_' + s]) * 0.3),
                  (f'thigh_{s}', 'pelvis', J['hip_' + s], J['kn_' + s]), (f'shin_{s}', f'thigh_{s}', J['kn_' + s], J['an_' + s]), (f'foot_{s}', f'shin_{s}', J['an_' + s], J['toe_' + s])]
    bone_for_part = {'torso': 'spine', 'neck': 'neck'}
    for fam, nm in names.items():
        for s in 'lr':
            bone_for_part[f'{fam}_{s}'] = f'{nm}_{s}'
    weights = {b[0]: [] for b in bones}
    for i, p in enumerate(parts):
        b = bone_for_part[p]
        if p.startswith('leg_lo') and verts[i][2] < J['an_l'][2] + 0.05 and abs(verts[i][1]) > 0.0 and verts[i][1] < J['an_l'][1] - 0.01:
            b = 'foot_' + p[-1]
        weights[b].append((i, 1.0))
    chains = [(['upperarm_{s}'], 'el'), (['forearm_{s}'], 'wr'), (['thigh_{s}'], 'kn'), (['shin_{s}'], 'an')]
    return Rig('mannequin', J, bones, 'pelvis', aims_for(chains, 'foot_{s}'), verts, faces, weights, parts)


# ---------------------------------------------------------------- the MakeHuman body (CC0 assets, read from a checkout)

def _part_of_bone(name):
    base = name.split('.')[0]
    side = '_' + name.split('.')[1].lower() if '.' in name else ''
    if base.startswith(('upperarm', 'shoulder')):
        return 'arm_up' + side
    if base.startswith(('lowerarm', 'wrist', 'metacarpal', 'finger')):
        return 'arm_lo' + side
    if base.startswith('upperleg'):
        return 'leg_up' + side
    if base.startswith(('lowerleg', 'foot', 'toe')):
        return 'leg_lo' + side
    if base.startswith(('neck', 'head', 'jaw', 'eye', 'levator', 'oris', 'oculi', 'orbicularis', 'risorius', 'temporalis', 'tongue', 'special')):
        return 'neck'
    return 'torso'  # spine, pelvis, clavicle, breast, root


def load_makehuman(mh_dir, height=1.75, targets=()):
    """Reads the default MakeHuman body, skeleton and skin weights (CC0) from `mh_dir` (the repository's `makehuman/data` folder).

    `targets`: (path relative to `targets/`, weight) pairs of MakeHuman morph targets (CC0) added to the base mesh before anything else,
    so the skeleton joints (which are defined by base-mesh vertices) follow the reshaped body."""
    import json
    import os

    def read_json(p):
        with open(p, encoding='utf-8') as fh:
            return json.load(fh)

    obj = os.path.join(mh_dir, '3dobjs', 'base.obj')
    skel = read_json(os.path.join(mh_dir, 'rigs', 'default.mhskel'))
    w_data = read_json(os.path.join(mh_dir, 'rigs', 'default_weights.mhw'))['weights']
    v_all, body_faces, group = [], [], None
    with open(obj, encoding='utf-8') as fh:
        for line in fh:
            if line.startswith('v '):
                v_all.append([float(x) for x in line.split()[1:4]])
            elif line.startswith('g '):
                group = line.split()[1]
            elif line.startswith('f ') and group == 'body':
                body_faces.append([int(tok.split('/')[0]) - 1 for tok in line.split()[1:]])
    v_all = np.array(v_all, float)
    for rel, w in targets:
        with open(os.path.join(mh_dir, 'targets', rel), encoding='utf-8') as fh:
            for line in fh:
                if line.strip() and not line.startswith('#'):
                    i, dx, dy, dz = line.split()[:4]
                    v_all[int(i)] += w * np.array([float(dx), float(dy), float(dz)])
    used = sorted({i for f in body_faces for i in f})
    remap = {old: new for new, old in enumerate(used)}
    body = v_all[used]
    lo, hi = body[:, 1].min(), body[:, 1].max()
    s = height / (hi - lo)

    def conv(p):  # MakeHuman (x, y up, z front) -> ours (x, -z, y up), metres, feet on the floor
        p = np.asarray(p, float)
        return np.array([p[0] * s, -p[2] * s, (p[1] - lo) * s])

    verts = np.array([conv(p) for p in body])
    faces = [tuple(remap[i] for i in f) for f in body_faces]

    def joint(name):
        return conv(v_all[skel['joints'][name]].mean(axis=0))

    bones = []
    for name, d in skel['bones'].items():
        bones.append((name, d['parent'], joint(d['head']), joint(d['tail'])))
    by = {b[0]: b for b in bones}
    J = {
        'pelvis': by['spine05'][2], 'neck': by['neck01'][2], 'head': by['head'][2], 'head_top': by['head'][3],
    }
    for s_, L in (('l', 'L'), ('r', 'R')):
        J.update({f'sh_{s_}': by[f'upperarm01.{L}'][2], f'el_{s_}': by[f'lowerarm01.{L}'][2], f'wr_{s_}': by[f'wrist.{L}'][2],
                  f'hip_{s_}': by[f'upperleg01.{L}'][2], f'kn_{s_}': by[f'lowerleg01.{L}'][2], f'an_{s_}': by[f'foot.{L}'][2], f'toe_{s_}': by[f'foot.{L}'][3]})
    weights = {b: [(remap[i], w) for i, w in lst if i in remap] for b, lst in w_data.items()}
    n = len(verts)
    best = np.zeros(n)
    part = ['torso'] * n
    for b, lst in weights.items():
        p = _part_of_bone(b)
        for i, w in lst:
            if w > best[i]:
                best[i], part[i] = w, p
    chains = [(['upperarm01.{S}', 'upperarm02.{S}'], 'el'), (['lowerarm01.{S}', 'lowerarm02.{S}'], 'wr'), (['upperleg01.{S}', 'upperleg02.{S}'], 'kn'), (['lowerleg01.{S}', 'lowerleg02.{S}'], 'an')]
    return Rig('makehuman', J, bones, 'root', aims_for(chains, 'foot.{S}'), verts, faces, weights, part)
