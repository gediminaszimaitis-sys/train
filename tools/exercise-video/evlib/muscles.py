"""Which part of a figure belongs to which muscle (the app's 17 muscle codes), worked out on the figure's rest pose.

Both figures (the mannequin and the MakeHuman body) use this one table, so a muscle is in the same place on both.
Every vertex gets a weight 0..1 for every muscle; the colour of a vertex comes from those weights and the exercise's muscles."""
import numpy as np

from .mathx import smoothstep, unit

MUSCLES = [
    'abs', 'back', 'biceps', 'calves', 'chest', 'forearms', 'front_delt', 'glutes', 'hamstrings', 'hip_flexors',
    'lower_back', 'obliques', 'quads', 'rear_delt', 'side_delt', 'traps', 'triceps',
]

# family -> (joint at t=0, joint at t=1) for the left side; the right side swaps `_l` for `_r` ("torso" and "neck" have one side only)
SEGMENTS = {
    'torso': ('pelvis', 'neck'),
    'neck': ('neck', 'head'),
    'arm_up': ('sh_l', 'el_l'),
    'arm_lo': ('el_l', 'wr_l'),
    'leg_up': ('hip_l', 'kn_l'),
    'leg_lo': ('kn_l', 'an_l'),
}

# facing: the direction (in the rest pose: x = sideways, y = forwards is -y, z = up) that the surface must look towards
FACING = {'front_out': (0.7, -0.7, 0), 'front': (0, -1, 0), 'back': (0, 1, 0), 'out': (1, 0, 0), 'in': (-1, 0, 0), 'side': (1, 0, 0), 'any': None}


def R(family, t=(0.0, 1.0), face='any', lat=None):
    return {'family': family, 't': t, 'face': face, 'lat': lat}


# lat: sideways window on the torso as a fraction of the half shoulder width (from the middle line)
REGIONS = {
    'chest': [R('torso', (0.45, 1.0), 'front', (0.0, 1.0))],
    'back': [R('torso', (0.42, 0.92), 'back', (0.0, 1.05))],
    'lower_back': [R('torso', (0.0, 0.46), 'back', (0.0, 0.85))],
    'traps': [R('torso', (0.84, 1.1), 'back'), R('neck', (0.0, 0.7), 'back')],
    'abs': [R('torso', (0.02, 0.52), 'front', (0.0, 0.42))],
    'obliques': [R('torso', (0.06, 0.52), 'side', (0.45, 1.3))],
    'front_delt': [R('arm_up', (0.0, 0.4), 'front')],
    'side_delt': [R('arm_up', (0.0, 0.4), 'out')],
    'rear_delt': [R('arm_up', (0.0, 0.4), 'back')],
    'biceps': [R('arm_up', (0.32, 0.95), 'front')],
    'triceps': [R('arm_up', (0.2, 0.95), 'back')],
    'forearms': [R('arm_lo', (0.02, 0.98), 'any')],
    'glutes': [R('torso', (0.0, 0.1), 'back'), R('leg_up', (0.0, 0.22), 'back')],
    'hip_flexors': [R('leg_up', (0.0, 0.26), 'front')],
    'quads': [R('leg_up', (0.14, 0.94), 'front_out')],
    'hamstrings': [R('leg_up', (0.14, 0.94), 'back')],
    'calves': [R('leg_lo', (0.08, 0.78), 'back')],
}
assert sorted(REGIONS) == sorted(MUSCLES)


def _facing_weight(radial, face, sign):
    """How much each surface point looks towards `face` (radial: unit vectors from the segment axis to the point)."""
    if face == 'any':
        return np.ones(len(radial))
    if face == 'side':
        return smoothstep(0.35, 0.8, np.abs(radial[:, 0]))
    f = np.array(FACING[face], dtype=float)
    if face == 'front_out':  # the front and the outer side (quadriceps wrap round the thigh)
        return smoothstep(0.1, 0.6, radial[:, 0] * sign * f[0] + radial[:, 1] * f[1])
    if face in ('out', 'in'):
        return smoothstep(0.1, 0.6, (radial[:, 0] * f[0]) * sign)  # "out" points away from the middle line on either side
    return smoothstep(0.1, 0.6, radial @ f)


def smooth(values, faces, rounds=6):
    """Evens out ragged region edges: every vertex takes the average of itself and its neighbours (`values`: (N,) or dict of such)."""
    if isinstance(values, dict):
        return {k: smooth(v, faces, rounds) for k, v in values.items()}
    n = len(values)
    a = np.array([e for f in faces for e in zip(f, f[1:] + f[:1])], dtype=int)
    src = np.concatenate([a[:, 0], a[:, 1]])
    dst = np.concatenate([a[:, 1], a[:, 0]])
    deg = np.bincount(dst, minlength=n).astype(float)
    out = np.asarray(values, float)
    for _ in range(rounds):
        acc = np.zeros(n)
        np.add.at(acc, dst, out[src])
        out = 0.5 * out + 0.5 * np.where(deg > 0, acc / np.maximum(deg, 1), out)
    return out


def muscle_weights(verts, parts, joints):
    """verts: (N,3) rest positions; parts: list of N part names ('torso', 'neck', 'arm_up_l', 'leg_lo_r' ...); joints: name -> xyz.

    Returns {muscle: array(N) in 0..1}."""
    verts = np.asarray(verts, dtype=float)
    parts = np.array(parts)
    half_shoulder = abs(joints['sh_l'][0] - joints['sh_r'][0]) / 2.0
    out = {}
    for muscle, regions in REGIONS.items():
        w = np.zeros(len(verts))
        for reg in regions:
            fam = reg['family']
            for side in ('',) if fam in ('torso', 'neck') else ('_l', '_r'):
                mask = parts == (fam + side)
                if not mask.any():
                    continue
                a_name, b_name = SEGMENTS[fam]
                if side == '_r':
                    a_name, b_name = a_name.replace('_l', '_r'), b_name.replace('_l', '_r')
                a, b = np.asarray(joints[a_name], float), np.asarray(joints[b_name], float)
                ab = b - a
                p = verts[mask] - a
                t = p @ ab / (ab @ ab)
                radial = p - np.outer(t, ab)
                norm = np.linalg.norm(radial, axis=1)
                radial = radial / np.maximum(norm, 1e-9)[:, None]
                t0, t1 = reg['t']
                e = 0.06
                wt = smoothstep(t0 - e, t0 + e, t) * (1.0 - smoothstep(t1 - e, t1 + e, t))
                if t0 <= 0.0:
                    wt = 1.0 - smoothstep(t1 - e, t1 + e, t)
                sign = np.where(verts[mask][:, 0] >= 0, 1.0, -1.0)
                wf = _facing_weight(radial, reg['face'], sign)
                wl = np.ones(mask.sum())
                if reg['lat'] is not None:
                    lo, hi = reg['lat']
                    u = np.abs(verts[mask][:, 0]) / half_shoulder
                    wl = smoothstep(lo - 0.08, lo + 0.08, u) * (1.0 - smoothstep(hi - 0.08, hi + 0.08, u)) if lo > 0 else 1.0 - smoothstep(hi - 0.08, hi + 0.08, u)
                idx = np.flatnonzero(mask)
                w[idx] = np.maximum(w[idx], wt * wf * wl)
        out[muscle] = w
    return out


def vertex_colours(weights, main, helping, main_rgb, helping_rgb, base_rgb):
    """Colour for every vertex: the neutral body colour, with the working muscles mixed in (main strongly, helping paler)."""
    n = len(next(iter(weights.values())))
    col = np.tile(np.asarray(base_rgb, float), (n, 1))
    for group, rgb in ((helping, helping_rgb), (main, main_rgb)):  # main last: it wins where both overlap
        a = np.zeros(n)
        for m in group:
            a = np.maximum(a, weights[m])
        col = col * (1 - a[:, None]) + np.asarray(rgb, float) * a[:, None]
    return col
