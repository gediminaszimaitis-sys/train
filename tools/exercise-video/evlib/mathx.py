"""Small vector helpers (numpy only, no Blender), so the posing maths can be tested without rendering."""
import numpy as np


def unit(v):
    v = np.asarray(v, dtype=float)
    n = np.linalg.norm(v)
    if n < 1e-12:
        raise ValueError('zero-length vector')
    return v / n


def smoothstep(a, b, x):
    """0 below a, 1 above b, smooth between (works on arrays)."""
    t = np.clip((np.asarray(x, dtype=float) - a) / (b - a), 0.0, 1.0)
    return t * t * (3.0 - 2.0 * t)


def ease(t):
    """Ease in and out: 0..1 to 0..1 with zero speed at both ends."""
    t = min(max(float(t), 0.0), 1.0)
    return t * t * t * (t * (6.0 * t - 15.0) + 10.0)


def rot_x(deg):
    a = np.radians(deg)
    c, s = np.cos(a), np.sin(a)
    return np.array([[1, 0, 0], [0, c, -s], [0, s, c]], dtype=float)


def two_bone_ik(root, target, l1, l2, pole):
    """The middle joint (elbow / knee) of a two-bone chain from `root` towards `target`.

    If the target is out of reach the chain is stretched straight towards it (the end then stops short of the target).
    `pole` says which way the joint bends (any vector not parallel to the chain)."""
    root, target, pole = (np.asarray(x, dtype=float) for x in (root, target, pole))
    to = target - root
    dist = float(np.linalg.norm(to))
    dist = min(max(dist, abs(l1 - l2) + 1e-6), l1 + l2 - 1e-6)
    d = unit(to)
    a = (l1 * l1 - l2 * l2 + dist * dist) / (2.0 * dist)
    h = float(np.sqrt(max(l1 * l1 - a * a, 0.0)))
    perp = pole - np.dot(pole, d) * d
    return root + d * a + unit(perp) * h
