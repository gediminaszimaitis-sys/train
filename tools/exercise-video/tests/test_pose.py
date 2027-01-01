import json
import os
import sys
import unittest

import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, '..'))

from evlib import mathx, muscles, rig as rigmod, solver  # noqa: E402

with open(os.path.join(HERE, '..', '..', '..', 'data', 'train', 'video', 'bench-press-barbell.json'), encoding='utf-8') as fh:
    SPEC = json.load(fh)
MH = os.environ.get('MAKEHUMAN_DIR', '')


def figures():
    out = [rigmod.make_mannequin()]
    if MH and os.path.isdir(MH):
        out.append(rigmod.load_makehuman(MH))
    return out


class Maths(unittest.TestCase):
    def test_ik_keeps_bone_lengths_and_reaches(self):
        root, target = np.array([0, 0, 0.0]), np.array([0.3, 0.1, 0.35])
        mid = mathx.two_bone_ik(root, target, 0.3, 0.27, (1, 0, 0))
        self.assertAlmostEqual(np.linalg.norm(mid - root), 0.3, places=6)
        self.assertAlmostEqual(np.linalg.norm(target - mid), 0.27, places=6)

    def test_ik_out_of_reach_stretches_straight(self):
        mid = mathx.two_bone_ik(np.zeros(3), np.array([0, 0, 5.0]), 0.3, 0.3, (1, 0, 0))
        self.assertAlmostEqual(mid[2], 0.3, places=3)

    def test_ease_is_flat_at_the_ends(self):
        self.assertEqual(mathx.ease(0), 0)
        self.assertEqual(mathx.ease(1), 1)
        self.assertLess(mathx.ease(0.01), 1e-4)


class Rigs(unittest.TestCase):
    def test_every_vertex_has_weights_and_a_part(self):
        for rg in figures():
            n = len(rg.verts)
            self.assertEqual(len(rg.parts), n)
            self.assertTrue(all(len(f) in (3, 4) and max(f) < n for f in rg.faces))
            for j in rigmod.JOINTS:
                self.assertIn(j, rg.joints)
            for kind, *rest in rg.aims:
                self.assertIn(kind, ('to', 'dir'))
            names = {b[0] for b in rg.bones}
            self.assertTrue(all(a[1] in names for a in rg.aims))

    def test_figure_is_a_person_sized_and_faces_minus_y(self):
        for rg in figures():
            self.assertAlmostEqual(rg.verts[:, 2].min(), 0.0, delta=0.05)
            self.assertAlmostEqual(rg.verts[:, 2].max(), 1.75, delta=0.05)
            self.assertLess(rg.joints['toe_l'][1], rg.joints['an_l'][1])  # the toes are in front of the ankle
            self.assertGreater(rg.joints['sh_l'][0], 0)  # the left side is +x


class Bench(unittest.TestCase):
    def test_loop_is_exact_and_smooth(self):
        total = sum(p['s'] for p in SPEC['phases'])
        self.assertAlmostEqual(solver.phase_position(SPEC, 0.0), solver.phase_position(SPEC, total), places=9)
        self.assertEqual(solver.phase_position(SPEC, 0.0), 0.0)
        bottom = SPEC['phases'][0]['s'] + SPEC['phases'][1]['s'] / 2
        self.assertEqual(solver.phase_position(SPEC, bottom), 1.0)
        prev = solver.phase_position(SPEC, 0.0)
        for i in range(1, 200):
            cur = solver.phase_position(SPEC, i * total / 200)
            self.assertLess(abs(cur - prev), 0.08)  # no jumps
            prev = cur

    def test_poses(self):
        for rg in figures():
            sv = solver.BenchSolver(rg, SPEC)
            top, bot = sv.frame(0.0), sv.frame(SPEC['phases'][0]['s'] + 0.1)
            for side in 'lr':
                for fr in (top, bot):
                    j = fr.joints
                    # the bones keep their length
                    self.assertAlmostEqual(np.linalg.norm(j['el_' + side] - j['sh_' + side]), sv.arm[0], places=5)
                    self.assertAlmostEqual(np.linalg.norm(j['wr_' + side] - j['el_' + side]), sv.arm[1], places=5)
                    self.assertAlmostEqual(np.linalg.norm(j['kn_' + side] - j['hip_' + side]), sv.leg[0], places=5)
                    self.assertAlmostEqual(np.linalg.norm(j['an_' + side] - j['kn_' + side]), sv.leg[1], places=5)
                    # hands stay on the bar, feet flat on the floor
                    self.assertAlmostEqual(j['wr_' + side][1], fr.bar[1], places=6)
                    self.assertAlmostEqual(j['an_' + side][2], sv.ankle_z, places=6)
                self.assertGreater(solver.angle_deg(top.joints['sh_' + side], top.joints['el_' + side], top.joints['wr_' + side]), 155)
                self.assertTrue(40 < solver.angle_deg(bot.joints['sh_' + side], bot.joints['el_' + side], bot.joints['wr_' + side]) < 100)
                self.assertTrue(75 < solver.angle_deg(top.joints['hip_' + side], top.joints['kn_' + side], top.joints['an_' + side]) < 110)
            self.assertGreater(top.bar[2], bot.bar[2] + 0.25)  # the bar travels a real distance
            self.assertGreater(bot.bar[2], sv.verts_l[:, 2][np.abs(sv.verts_l[:, 1] - bot.bar[1]) < 0.02].max())  # never inside the chest

    def test_upper_arm_is_45_to_60_degrees_from_the_trunk_at_the_bottom(self):
        bottom = SPEC['phases'][0]['s'] + SPEC['phases'][1]['s'] / 2
        for rg in figures():
            fr = solver.BenchSolver(rg, SPEC).frame(bottom)
            for side in 'lr':
                self.assertTrue(45 <= solver.arm_torso_angle(fr.joints, side) <= 60, f'{rg.name} {side}: {solver.arm_torso_angle(fr.joints, side)}')

    def test_frames_repeat_exactly(self):
        sv = solver.BenchSolver(figures()[0], SPEC)
        n = int(round(SPEC['fps'] * sum(p['s'] for p in SPEC['phases'])))
        a, b = sv.frame(0.0), sv.frame(n / SPEC['fps'])
        for k in a.joints:
            np.testing.assert_allclose(a.joints[k], b.joints[k], atol=1e-9)


class Muscles(unittest.TestCase):
    def test_weights_are_in_range_and_every_muscle_is_somewhere(self):
        for rg in figures():
            w = muscles.muscle_weights(rg.verts, rg.parts, rg.joints)
            self.assertEqual(sorted(w), sorted(muscles.MUSCLES))
            for m, arr in w.items():
                self.assertTrue(arr.min() >= 0 and arr.max() <= 1 + 1e-9, m)
                self.assertGreater((arr > 0.5).sum(), 20, f'{rg.name}: {m} covers nothing')

    def test_muscles_are_on_the_right_side(self):
        rg = rigmod.make_mannequin()
        w = muscles.muscle_weights(rg.verts, rg.parts, rg.joints)
        front = rg.verts[:, 1] < rg.joints['pelvis'][1]
        sel = lambda m: w[m] > 0.7
        self.assertTrue(front[sel('chest')].all())
        self.assertFalse(front[sel('back')].any())
        self.assertTrue((rg.verts[sel('quads'), 2] < rg.joints['hip_l'][2]).all())
        self.assertTrue((rg.verts[sel('calves'), 2] < rg.joints['kn_l'][2]).all())
        self.assertTrue((rg.verts[sel('biceps'), 2] > rg.joints['el_l'][2] - 0.02).all())

    def test_main_muscle_wins_over_helping(self):
        w = {'chest': np.array([1.0, 0.0]), 'triceps': np.array([1.0, 1.0])}
        c = muscles.vertex_colours(w, ['chest'], ['triceps'], (1, 0, 0), (0, 1, 0), (0.5, 0.5, 0.5))
        np.testing.assert_allclose(c[0], (1, 0, 0))   # both: the main colour
        np.testing.assert_allclose(c[1], (0, 1, 0))   # only helping


if __name__ == '__main__':
    unittest.main()
