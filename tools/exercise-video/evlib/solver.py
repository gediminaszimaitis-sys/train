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


def make_solver(rig, spec):
    return {'bench': BenchSolver, 'lat_pulldown': LatPulldownSolver, 'leg_press': LegPressSolver}[spec['solver']](rig, spec)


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


class SeatedSolver:
    """Shared by the exercises done sitting up or leaning back: the torso is a rigid block that turns about the hips by `lean_back_deg`."""

    def _seat(self, rig, spec, hip_z):
        p = spec['params']
        self.rig, self.spec = rig, spec
        J = {k: np.asarray(v, float) for k, v in rig.joints.items()}
        self.lean = p['lean_back_deg']['value']
        self.rot = rot_x(-self.lean)  # leaning back moves the head towards +y
        hips = (J['hip_l'] + J['hip_r']) / 2.0
        self.shift = np.array([0.0, 0.0, hip_z]) - self.rot @ hips
        self.J = {k: self.rot @ v + self.shift for k, v in J.items()}
        self.verts_w = rig.verts @ self.rot.T + self.shift
        self.body = np.array([pt == 'torso' for pt in rig.parts])
        self.seat_top = float(self.verts_w[self.body][:, 2].min())
        self.arm = (rig.length('sh_l', 'el_l'), rig.length('el_l', 'wr_l'))
        self.leg = (rig.length('hip_l', 'kn_l'), rig.length('kn_l', 'an_l'))
        self.rest = J
        self.ankle_z = float(J['an_l'][2])
        self.toe_off = J['toe_l'] - J['an_l']


class LatPulldownSolver(SeatedSolver):
    """Sitting, thighs under the pad, a wide bar pulled from overhead to the upper chest; the cable goes up to a pulley."""

    def __init__(self, rig, spec):
        p = spec['params']
        shin = rig.length('kn_l', 'an_l')
        self._seat(rig, spec, float(rig.joints['an_l'][2]) + shin * 0.97)
        self.grip = p['grip_width_m']['value'] / 2.0
        self.hand_drop = p['hand_above_wrist_m']['value']
        sh = self.J['sh_l']
        y_t = sh[1] + p['bar_y_top_m']['value']
        reach = p['lockout_fraction']['value'] * sum(self.arm)
        dx, dy = self.grip - abs(sh[0]), y_t - sh[1]
        self.bar_top = np.array([0.0, y_t, sh[2] + np.sqrt(max(reach ** 2 - dx ** 2 - dy ** 2, 0.0)) + self.hand_drop])
        z_b = sh[2] + p['bar_z_bottom_from_shoulder_m']['value']
        near = self.body & (np.abs(self.verts_w[:, 2] - z_b) < 0.05) & (np.abs(self.verts_w[:, 0]) < 0.2)
        self.bar_bottom = np.array([0.0, self.verts_w[near][:, 1].min() - p['bar_clearance_m']['value'], z_b])
        self.ankle_x = p['foot_width_m']['value'] / 2.0
        self.ankle_y = self.J['hip_l'][1] + p['foot_y_from_hip_m']['value']
        self.pole_arm, self.pole_leg = p['elbow_pole']['value'], p['knee_pole']['value']
        self.pulley = np.array([0.0, sh[1] + p['pulley_y_from_shoulder_m']['value'], p['pulley_z_m']['value']])

    def frame(self, t):
        s = phase_position(self.spec, t)  # 0 = bar up, 1 = bar down
        bar = self.bar_top + (self.bar_bottom - self.bar_top) * s
        j = dict(self.J)
        for side, sg in (('l', 1.0), ('r', -1.0)):
            wr = np.array([sg * self.grip, bar[1], bar[2] - self.hand_drop])
            j['wr_' + side] = wr
            j['el_' + side] = two_bone_ik(self.J['sh_' + side], wr, *self.arm, (sg * self.pole_arm[0], self.pole_arm[1], self.pole_arm[2]))
            an = np.array([sg * self.ankle_x, self.ankle_y, self.ankle_z])
            j['an_' + side] = an
            j['kn_' + side] = two_bone_ik(self.J['hip_' + side], an, *self.leg, (sg * self.pole_leg[0], self.pole_leg[1], self.pole_leg[2]))
            j['toe_' + side] = an + self.toe_off * np.array([0.0, 1.0, 1.0])
        return Frame(j, bar, self.rot, self.shift)


class LegPressSolver(SeatedSolver):
    """Leaning back in a seat, the feet flat on a sled that slides up and away along a slope; the hands hold the side handles."""

    def __init__(self, rig, spec):
        p = spec['params']
        self._seat(rig, spec, p['hip_height_m']['value'])
        b = np.radians(p['sled_slope_deg']['value'])
        self.u = np.array([0.0, -np.cos(b), np.sin(b)])  # the way the sled moves
        toes = np.array([0.0, np.sin(b), np.cos(b)])      # up the sole of the platform
        a = np.degrees(np.arctan2(-toes[2], -toes[1]))    # turn the standing foot so that its toes point up the platform
        self.foot_dir = rot_x(a) @ self.toe_off
        hip = self.J['hip_l']
        l1, l2 = self.leg
        d_bottom = np.sqrt(l1 ** 2 + l2 ** 2) * p['bottom_knee_factor']['value']
        d_top = p['lockout_fraction']['value'] * (l1 + l2)
        self.d = (d_top, d_bottom)
        self.ankle_x = p['foot_width_m']['value'] / 2.0
        self.hand = np.array(p['handle_from_hip_m']['value'], float)
        self.pole_arm, self.pole_leg = p['elbow_pole']['value'], p['knee_pole']['value']
        self.sole_gap = p['sole_gap_m']['value']

    def frame(self, t):
        s = phase_position(self.spec, t)  # 0 = legs extended, 1 = knees bent
        d = self.d[0] + (self.d[1] - self.d[0]) * s
        j = dict(self.J)
        for side, sg in (('l', 1.0), ('r', -1.0)):
            hip = self.J['hip_' + side]
            an = hip + self.u * d
            an = np.array([sg * self.ankle_x, an[1], an[2]])
            j['an_' + side] = an
            j['kn_' + side] = two_bone_ik(hip, an, *self.leg, (sg * self.pole_leg[0], self.pole_leg[1], self.pole_leg[2]))
            j['toe_' + side] = an + self.foot_dir
            wr = (self.J['hip_l'] + self.J['hip_r']) / 2.0 + np.array([sg * self.hand[0], self.hand[1], self.hand[2]])
            j['wr_' + side] = wr
            j['el_' + side] = two_bone_ik(self.J['sh_' + side], wr, *self.arm, (sg * self.pole_arm[0], self.pole_arm[1], self.pole_arm[2]))
        mid = (j['an_l'] + j['an_r']) / 2.0
        return Frame(j, mid + self.u * self.sole_gap, self.rot, self.shift)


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
