"""BodyParts3D (DBCLS, CC BY 4.0) muscle meshes, fitted to the MakeHuman body.

BodyParts3D is a 3D atlas of a standing man: every muscle is its own mesh (millimetres, z up, the body's right side at -x, the front at -y; the files
`FJxxxx.obj` are the right side and `FJxxxxM.obj` the left). The atlas is *not* posed like our rig and has a different height and build, so:

1. `joints()` reads the shoulder, elbow, wrist, hip, knee and ankle centres off the atlas's bone meshes;
2. `fit()` moves every muscle vertex into the MakeHuman rest pose: each limb segment gets the rotation and scale that carry its atlas joints to the
   MakeHuman joints, and the vertices are blended between neighbouring segments by their distance to the segments (linear blend skinning);
3. the skin weights of the MakeHuman body are copied to the fitted muscles (nearest body vertex), so the same skeleton moves them.

Licence: BodyParts3D, (c) The Database Center for Life Science, CC Attribution 4.0 International (see LICENCIJOS.md next to this file's tool)."""
import os

import numpy as np

# atlas file id (right side; the left side is the same id + 'M') -> (app muscle code or None, label)
MUSCLES = {
    'FJ1446': ('chest', 'pectoralis major, abdominal part'), 'FJ1464': ('chest', 'pectoralis major, sternocostal part'),
    'FJ1447': ('chest', 'pectoralis major, clavicular part'), 'FJ1456': ('chest', 'pectoralis minor'),
    'FJ1468': ('front_delt', 'deltoid, clavicular part'), 'FJ1467': ('side_delt', 'deltoid, acromial part'), 'FJ1513': ('rear_delt', 'deltoid, spinal part'),
    'FJ1512': ('biceps', 'biceps brachii, short head'), 'FJ1478': ('biceps', 'biceps brachii, long head'), 'FJ1486': ('biceps', 'brachialis'),
    'FJ1488': ('biceps', 'coracobrachialis'),
    'FJ1479': ('triceps', 'triceps, long head'), 'FJ1480': ('triceps', 'triceps, medial head'), 'FJ1477': ('triceps', 'triceps, lateral head'),
    'FJ1485': ('triceps', 'anconeus'),
    'FJ1487': ('forearms', 'brachioradialis'), 'FJ1490': ('forearms', 'extensor carpi radialis longus'), 'FJ1489': ('forearms', 'extensor carpi radialis brevis'),
    'FJ1492': ('forearms', 'extensor digitorum'), 'FJ1472': ('forearms', 'extensor carpi ulnaris'), 'FJ1517': ('forearms', 'extensor carpi ulnaris'),
    'FJ1496': ('forearms', 'flexor carpi radialis'), 'FJ1502': ('forearms', 'palmaris longus'), 'FJ1475': ('forearms', 'flexor digitorum superficialis'),
    'FJ1499': ('forearms', 'flexor digitorum superficialis'), 'FJ1497': ('forearms', 'flexor digitorum profundus'), 'FJ1505': ('forearms', 'supinator'),
    'FJ1503': ('forearms', 'pronator quadratus'),
    'FJ1554': ('traps', 'trapezius, transverse part'), 'FJ1520': ('traps', 'trapezius, ascending part'), 'FJ1521': ('traps', 'trapezius, descending part'),
    'FJ1536': ('back', 'rhomboid major'), 'FJ1537': ('back', 'rhomboid minor'), 'FJ1507': ('back', 'teres major'), 'FJ1508': ('back', 'teres minor'),
    'FJ1500': ('back', 'infraspinatus'), 'FJ1506': ('back', 'supraspinatus'), 'FJ1504': ('back', 'subscapularis'), 'FJ1532': ('back', 'levator scapulae'),
    'FJ1459': (None, 'serratus anterior'), 'FJ1541': ('back', 'serratus posterior inferior'), 'FJ1542': ('back', 'serratus posterior superior'),
    'FJ1526': ('lower_back', 'iliocostalis cervicis'), 'FJ1527': ('lower_back', 'iliocostalis lumborum'), 'FJ1528': ('lower_back', 'iliocostalis thoracis'),
    'FJ1533': ('lower_back', 'longissimus capitis'), 'FJ1534': ('lower_back', 'longissimus cervicis'), 'FJ1535': ('lower_back', 'longissimus thoracis'),
    'FJ1543': ('lower_back', 'spinalis'), 'FJ1544': ('lower_back', 'spinalis thoracis'), 'FJ1538': ('lower_back', 'semispinalis capitis'),
    'FJ1539': ('lower_back', 'semispinalis cervicis'), 'FJ1540': ('lower_back', 'semispinalis thoracis'), 'FJ1545': (None, 'splenius capitis'),
    'FJ1546': (None, 'splenius cervicis'),
    'FJ1452': ('abs', 'muscles of the abdominal wall (rectus + obliques, one mesh)'),
    'FJ1418': ('glutes', 'gluteus maximus'), 'FJ1419': ('glutes', 'gluteus medius'), 'FJ1420': ('glutes', 'gluteus minimus'), 'FJ1428': ('glutes', 'piriformis'),
    'FJ1431': ('hip_flexors', 'psoas major'), 'FJ1422': ('hip_flexors', 'iliacus'), 'FJ1427': ('hip_flexors', 'pectineus'), 'FJ1438': (None, 'tensor fasciae latae'),
    'FJ1434': ('quads', 'sartorius'), 'FJ1433': ('quads', 'rectus femoris'), 'FJ1441': ('quads', 'vastus intermedius'), 'FJ1442': ('quads', 'vastus lateralis'),
    'FJ1443': ('quads', 'vastus medialis'),
    'FJ1395': ('hamstrings', 'biceps femoris, long head'), 'FJ1444': ('hamstrings', 'biceps femoris, short head'), 'FJ1436': ('hamstrings', 'semitendinosus'),
    'FJ1435': ('hamstrings', 'semimembranosus'),
    'FJ1401': (None, 'adductor brevis'), 'FJ1402': (None, 'adductor longus'), 'FJ1403': (None, 'adductor magnus'), 'FJ1421': (None, 'gracilis'),
    'FJ1394': ('calves', 'gastrocnemius, lateral head'), 'FJ1397': ('calves', 'gastrocnemius, medial head'), 'FJ1437': ('calves', 'soleus'),
    'FJ1439': (None, 'tibialis anterior'), 'FJ1440': (None, 'tibialis posterior'), 'FJ1406': (None, 'extensor digitorum longus'),
    'FJ1409': (None, 'fibularis brevis'), 'FJ1410': (None, 'fibularis longus'), 'FJ1411': (None, 'fibularis tertius'), 'FJ1414': (None, 'flexor digitorum longus'),
}

# which segments each muscle group may follow
CANDIDATES = {
    'forearms': ('uarm', 'farm'), 'biceps': ('torso', 'uarm', 'farm'), 'triceps': ('torso', 'uarm', 'farm'),
    'front_delt': ('torso', 'uarm'), 'side_delt': ('torso', 'uarm'), 'rear_delt': ('torso', 'uarm'), 'chest': ('torso', 'uarm'),
    'back': ('torso', 'uarm'), 'traps': ('torso', 'uarm'), 'lower_back': ('torso',), 'abs': ('torso',),
    'glutes': ('torso', 'thigh'), 'hip_flexors': ('torso', 'thigh'), 'quads': ('torso', 'thigh', 'shank'), 'hamstrings': ('torso', 'thigh', 'shank'),
    'calves': ('thigh', 'shank'),
}
# how strongly a muscle group follows the upper arm instead of the torso (1 = by distance alone): the chest wall stays on the torso when the arm is raised
BIAS = {'chest': {'uarm': 0.12}, 'back': {'uarm': 0.3}, 'traps': {'uarm': 0.2}, None: {'uarm': 0.12}}
LEG_NONE = ('FJ1439', 'FJ1440', 'FJ1406', 'FJ1409', 'FJ1410', 'FJ1411', 'FJ1414')          # shin muscles without an app code
THIGH_NONE = ('FJ1401', 'FJ1402', 'FJ1403', 'FJ1421', 'FJ1438')                              # adductors, gracilis, tensor fasciae latae
TORSO_NONE = ('FJ1459', 'FJ1545', 'FJ1546')


def candidates(fid, key):
    if key in CANDIDATES:
        return CANDIDATES[key]
    if fid in LEG_NONE:
        return ('thigh', 'shank')
    if fid in THIGH_NONE:
        return ('torso', 'thigh', 'shank')
    return ('torso', 'uarm')


# bones used to find the joint centres (right side file ids)
BONES = {'humerus': 'FJ3368', 'radius': 'FJ3349', 'ulna': 'FJ3391', 'femur': 'FJ3365', 'tibia': 'FJ3387', 'talus': 'FJ3385', 'clavicle': 'FJ3362',
         'hip': 'FJ3152'}


def read_obj(path):
    v, f = [], []
    with open(path, encoding='utf-8') as fh:
        for line in fh:
            if line.startswith('v '):
                v.append([float(x) for x in line.split()[1:4]])
            elif line.startswith('f '):
                f.append([int(t.split('/')[0]) - 1 for t in line.split()[1:]])
    return np.array(v, float) * 0.001, f  # metres


def _mirror(v):
    m = v.copy()
    m[:, 0] *= -1
    return m


class Atlas:
    """The atlas's muscles and joint centres in its own frame (metres). Left-side joints are the mirror of the right side's."""

    def __init__(self, folder):
        self.folder = folder
        self.bone = {k: read_obj(os.path.join(folder, f'{i}.obj'))[0] for k, i in BONES.items()}

    def muscle(self, fid, side):
        """(vertices, faces) of muscle `fid` ('FJ1446') on `side` ('r' or 'l')."""
        name = fid + ('M' if side == 'l' else '')
        return read_obj(os.path.join(self.folder, f'{name}.obj'))

    def joints(self):
        """Right-side joint centres in the atlas frame: shoulder, elbow, wrist, hip, knee, ankle (and the neck base)."""
        h, r, u, fe, ti, ta = (self.bone[k] for k in ('humerus', 'radius', 'ulna', 'femur', 'tibia', 'talus'))
        top = lambda v, n=0.022: v[v[:, 2] > v[:, 2].max() - n].mean(axis=0)
        bot = lambda v, n=0.016: v[v[:, 2] < v[:, 2].min() + n].mean(axis=0)
        sh = _sphere_centre(h[h[:, 2] > h[:, 2].max() - 0.06])
        el = bot(h) + np.array([0, 0, 0.012])
        wr = (bot(r, 0.012) + bot(u, 0.012)) / 2 + np.array([0, 0, 0.012])
        hip = _sphere_centre(fe[(fe[:, 2] > fe[:, 2].max() - 0.075) & (np.abs(fe[:, 0]) < np.abs(fe[:, 0]).min() + 0.045)])
        kn = (bot(fe) + top(ti)) / 2
        an = ta.mean(axis=0) + np.array([0, 0, 0.01])
        cl = self.bone['clavicle']
        neck = cl[np.argmin(np.abs(cl[:, 0]))]
        return {'sh': sh, 'el': el, 'wr': wr, 'hip': hip, 'kn': kn, 'an': an, 'neck': neck}


def _sphere_centre(p):
    """Least-squares sphere through points p (the head of a long bone)."""
    a = np.c_[2 * p, np.ones(len(p))]
    b = (p ** 2).sum(axis=1)
    x = np.linalg.lstsq(a, b, rcond=None)[0]
    return x[:3]


# ---------------------------------------------------------------- fitting to the MakeHuman rest pose

def _unit(v):
    return v / np.linalg.norm(v)


def _swing(a, b):
    """The smallest rotation (3x3) that turns direction a into direction b."""
    a, b = _unit(a), _unit(b)
    v = np.cross(a, b)
    c = float(a @ b)
    if c < -0.999999:
        p = _unit(np.cross(a, [1, 0, 0]) if abs(a[0]) < 0.9 else np.cross(a, [0, 1, 0]))
        return 2 * np.outer(p, p) - np.eye(3)
    k = np.array([[0, -v[2], v[1]], [v[2], 0, -v[0]], [-v[1], v[0], 0]])
    return np.eye(3) + k + k @ k / (1 + c)


def _rot(axis, deg):
    a = _unit(np.asarray(axis, float))
    t = np.radians(deg)
    k = np.array([[0, -a[2], a[1]], [a[2], 0, -a[0]], [-a[1], a[0], 0]])
    return np.eye(3) + np.sin(t) * k + (1 - np.cos(t)) * k @ k


def _seg_dist(p, a, b):
    ab = b - a
    t = np.clip(((p - a) @ ab) / (ab @ ab), 0, 1)
    return np.linalg.norm(p - (a + t[:, None] * ab), axis=1)


class Fit:
    """Moves atlas points into the MakeHuman rest pose. `mh` is the MakeHuman joints dict (rig.joints); `forearm_twist_deg` turns the atlas forearm about its
    own axis (the atlas stands with the palms forwards, the MakeHuman rest pose has them down)."""

    RADII = {'torso': 0.075, 'uarm': 0.045, 'farm': 0.035, 'thigh': 0.075, 'shank': 0.05}

    def __init__(self, atlas, mh, forearm_twist_deg=0.0, depth=1.0, width=1.0):
        a = atlas.joints()
        self.segs = {}                      # name -> (atlas a, atlas b, rotation/scale matrix, atlas origin, mh origin)
        self.side_sign = {'r': 1, 'l': -1}
        self.a, self.mh = a, mh
        A = {s: {k: (v if s == 'r' else v * np.array([-1, 1, 1])) for k, v in a.items()} for s in 'rl'}
        self.A = A
        M = {s: {k: np.asarray(mh[f'{k}_{s}'], float) for k in ('sh', 'el', 'wr', 'hip', 'kn', 'an')} for s in 'rl'}
        self.M = M
        for s in 'rl':
            for name, (p, q), tw in (('uarm', ('sh', 'el'), 0.0), ('farm', ('el', 'wr'), forearm_twist_deg), ('thigh', ('hip', 'kn'), 0.0), ('shank', ('kn', 'an'), 0.0)):
                va, vm = A[s][q] - A[s][p], M[s][q] - M[s][p]
                sc = np.linalg.norm(vm) / np.linalg.norm(va)
                R = _swing(va, vm) @ _rot(va, tw * (1 if s == 'r' else -1))
                self.segs[f'{name}_{s}'] = (A[s][p], A[s][q], sc * R, A[s][p], M[s][p])
        # torso: hips' middle -> shoulders' middle, sideways from the right shoulder to the left
        def frame(sh_r, sh_l, hip_mid, sh_mid):
            up = _unit(sh_mid - hip_mid)
            side = _unit(sh_l - sh_r)
            side = _unit(side - up * (side @ up))
            front = np.cross(up, side)     # faces -y when side is +x and up is +z... (x cross z = -y)
            return np.c_[side, front, up]
        ha = (A['r']['hip'] + A['l']['hip']) / 2
        sa = (A['r']['sh'] + A['l']['sh']) / 2
        hm = (M['r']['hip'] + M['l']['hip']) / 2
        sm = (M['r']['sh'] + M['l']['sh']) / 2
        Fa = frame(A['r']['sh'], A['l']['sh'], ha, sa)
        Fm = frame(M['r']['sh'], M['l']['sh'], hm, sm)
        sw = np.linalg.norm(M['l']['sh'] - M['r']['sh']) / np.linalg.norm(A['l']['sh'] - A['r']['sh']) * width
        sh = np.linalg.norm(sm - hm) / np.linalg.norm(sa - ha)
        sd = sh * depth
        self.torso = (Fm @ np.diag([sw, sd, sh]) @ Fa.T, ha, hm)
        self.torso_line = (ha - np.array([0, 0, 0.06]), ha, sa, A['r']['sh'], A['l']['sh'])

    def _weights(self, p, side, cand, bias=None):
        """Blend weights per segment; only the segments in `cand` (of this side) take part, so a forearm muscle never follows the torso."""
        ha0, ha, sa, shr, shl = self.torso_line
        out = {}
        if 'torso' in cand:
            side_v = _unit(shl - shr)
            half = 0.5 * np.linalg.norm(shl - shr) - 0.07
            cross = [(ha + (sa - ha) * t - side_v * half, ha + (sa - ha) * t + side_v * half) for t in (0.0, 0.33, 0.66, 1.0)]
            dist = np.minimum.reduce([_seg_dist(p, ha0, sa + np.array([0, 0, 0.1])), _seg_dist(p, sa, shr), _seg_dist(p, sa, shl)] + [_seg_dist(p, a_, b_) for a_, b_ in cross])
            out['torso'] = 1.0 / (np.maximum(dist - self.RADII['torso'], 0) + 0.02) ** 2
        for n in ('uarm', 'farm', 'thigh', 'shank'):
            if n in cand:
                a, b = self.segs[f'{n}_{side}'][:2]
                out[f'{n}_{side}'] = (bias or {}).get(n, 1.0) / (np.maximum(_seg_dist(p, a, b) - self.RADII[n], 0) + 0.02) ** 2
        tot = sum(out.values())
        return {k: v / tot for k, v in out.items()}

    def apply(self, p, side='r', cand=('torso', 'uarm', 'farm', 'thigh', 'shank'), bias=None):
        """p: (n,3) atlas points (metres) of a muscle of `side` -> (n,3) MakeHuman rest-pose points."""
        w = self._weights(p, side, cand, bias)
        T, oa, om = self.torso
        res = np.zeros_like(p)
        if 'torso' in w:
            res += w['torso'][:, None] * ((p - oa) @ T.T + om)
        for k, wk in w.items():
            if k != 'torso':
                a, b, Rm, oa, om = self.segs[k]
                res += wk[:, None] * ((p - oa) @ Rm.T + om)
        return res
