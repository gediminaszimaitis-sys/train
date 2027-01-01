"""Joint positions of the lying figure for one frame of a bench-press style lift (no Blender).

A lift is described by a spec (see data/train/video/*.json). The solver lays the figure's rigid torso on the bench, puts the feet on the floor,
moves the hands along the bar and finds the elbows and knees with two-bone IK. Every frame is a pure function of time, so the loop is exact."""
from dataclasses import dataclass

import numpy as np

from .mathx import ease, rot_x, two_bone_ik

LYING = rot_x(-90.0)  # rest (standing, facing -y) -> lying on the back, head towards +y, face up


def _lying(points):
    return points @ LYING.T


@dataclass
class Frame:
    joints: dict      # joint name -> world position
    bar: np.ndarray   # bar centre
    rot: np.ndarray   # rest -> world rotation of the torso
    shift: np.ndarray  # translation after the rotation


def phase_position(spec, t):
    """0 = bar at the top, 1 = bar at the bottom, at time t (seconds) of the loop; smooth, and exactly periodic."""
    total = sum(p['s'] for p in spec['phases'])
    t = t % total
    pos = 0.0
    acc = 0.0
    for p in spec['phases']:
        if t < acc + p['s'] or p is spec['phases'][-1]:
            k = (t - acc) / p['s']
            to = {'top': 0.0, 'bottom': 1.0}.get(p.get('to'))
            if to is None:
                return pos
            return pos + (to - pos) * ease(k)
        pos = {'top': 0.0, 'bottom': 1.0}.get(p.get('to'), pos)
        acc += p['s']
    return pos


class BenchSolver:
    """Everything that does not change during the lift is worked out once here."""

    def __init__(self, rig, spec, bench_top=0.45):
        self.rig, self.spec = rig, spec
        p = spec['params']
        J = {k: np.asarray(v, float) for k, v in rig.joints.items()}
        verts_l = _lying(rig.verts)
        body = np.array([pt in ('torso', 'neck') for pt in rig.parts])
        # torso lies on the bench: its lowest point touches the pad; the shoulder line is the origin of the y axis
        dz = bench_top - verts_l[body][:, 2].min()
        sh_l = _lying(np.array([(J['sh_l'] + J['sh_r']) / 2.0]))[0]
        self.shift = np.array([0.0, -sh_l[1], dz])
        self.J = {k: _lying(v[None])[0] + self.shift for k, v in J.items()}
        self.verts_l = verts_l + self.shift
        sh = self.J['sh_l'][2]
        self.arm = (rig.length('sh_l', 'el_l'), rig.length('el_l', 'wr_l'))
        self.leg = (rig.length('hip_l', 'kn_l'), rig.length('kn_l', 'an_l'))
        self.grip = p['grip_width_m']['value'] / 2.0
        self.hand_drop = p['hand_above_wrist_m']['value']
        r = p['bar_radius_m']['value']
        # bottom of the bar: on the lower chest, just clear of the skin
        y_b = self.J['sh_l'][1] + p['bar_y_bottom_m']['value']
        near = body & (np.abs(self.verts_l[:, 1] - y_b) < 0.05) & (np.abs(self.verts_l[:, 0]) < 0.2)
        self.bar_bottom = np.array([0.0, y_b, self.verts_l[near][:, 2].max() + r + p['skin_gap_m']['value']])
        # top: arms almost straight (a fraction of the full reach), hands above the shoulders
        y_t = self.J['sh_l'][1] + p['bar_y_top_m']['value']
        reach = p['lockout_fraction']['value'] * sum(self.arm)
        wrist_dx, wrist_dy = self.grip - abs(self.J['sh_l'][0]), y_t - self.J['sh_l'][1]
        wz = sh + np.sqrt(max(reach ** 2 - wrist_dx ** 2 - wrist_dy ** 2, 0.0))
        self.bar_top = np.array([0.0, y_t, wz + self.hand_drop])
        # feet: flat on the floor, under the knees, about as wide as the grip allows
        self.ankle_x = p['foot_width_m']['value'] / 2.0
        hip_y = self.J['hip_l'][1]
        self.ankle_y = hip_y + p['foot_y_from_hip_m']['value']
        self.ankle_z = float(J['an_l'][2])
        self.toe_off = J['toe_l'] - J['an_l']
        self.pole_arm = p['elbow_pole']['value']
        self.pole_leg = p['knee_pole']['value']

    def frame(self, t):
        s = phase_position(self.spec, t)
        bar = self.bar_top + (self.bar_bottom - self.bar_top) * s
        j = dict(self.J)
        for side, sg in (('l', 1.0), ('r', -1.0)):
            sh = self.J['sh_' + side]
            wr = np.array([sg * self.grip, bar[1], bar[2] - self.hand_drop])
            j['wr_' + side] = wr
            j['el_' + side] = two_bone_ik(sh, wr, *self.arm, (sg * self.pole_arm[0], self.pole_arm[1], self.pole_arm[2]))
            hip = self.J['hip_' + side]
            an = np.array([sg * self.ankle_x, self.ankle_y, self.ankle_z])
            j['an_' + side] = an
            j['kn_' + side] = two_bone_ik(hip, an, *self.leg, (sg * self.pole_leg[0], self.pole_leg[1], self.pole_leg[2]))
            toe = self.toe_off.copy()
            toe[0] = abs(toe[0]) * 0.0
            j['toe_' + side] = an + toe
        return Frame(j, bar, LYING, self.shift)


def frames(solver, fps, duration):
    n = int(round(fps * duration))
    return [solver.frame(i / fps) for i in range(n)]


def angle_deg(a, b, c):
    """The angle at b between the segments b->a and b->c."""
    u, v = np.asarray(a, float) - b, np.asarray(c, float) - b
    return float(np.degrees(np.arccos(np.clip(np.dot(u, v) / np.linalg.norm(u) / np.linalg.norm(v), -1, 1))))


def arm_torso_angle(joints, side='l'):
    """The angle between the upper arm and the trunk (shoulder -> hips), as coaches give it for the bench press (about 45-60 degrees at the bottom)."""
    sh = joints['sh_' + side]
    trunk = joints['pelvis'] - (joints['sh_l'] + joints['sh_r']) / 2.0
    return angle_deg(joints['el_' + side], sh, sh + trunk)
