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


def all_specs():
    d = os.path.join(HERE, '..', '..', '..', 'data', 'train', 'video')
    out = {}
    for f in sorted(os.listdir(d)):
        if f.endswith('.json'):
            with open(os.path.join(d, f), encoding='utf-8') as fh:
                out[f[:-5]] = json.load(fh)
    return out


class EveryExercise(unittest.TestCase):
    def test_loops_are_exact_and_bones_keep_their_length(self):
        for slug, spec in all_specs().items():
            n = int(round(spec['fps'] * sum(p['s'] for p in spec['phases'])))
            for rg in figures():
                sv = solver.make_solver(rg, spec)
                a, b = sv.frame(0.0), sv.frame(n / spec['fps'])
                for k in a.joints:
                    np.testing.assert_allclose(a.joints[k], b.joints[k], atol=1e-9, err_msg=f'{slug} {k}')
                for i in range(0, n, 3):
                    j = sv.frame(i / spec['fps']).joints
                    for side in 'lr':
                        for a_, b_, ln in (('sh', 'el', sv.arm[0]), ('el', 'wr', sv.arm[1]), ('hip', 'kn', sv.leg[0]), ('kn', 'an', sv.leg[1])):
                            self.assertAlmostEqual(np.linalg.norm(j[f'{b_}_{side}'] - j[f'{a_}_{side}']), ln, places=5, msg=f'{slug} frame {i}')

    def test_the_muscles_of_every_exercise_are_in_the_catalogue_and_on_the_figure(self):
        import csv
        with open(os.path.join(HERE, '..', '..', '..', 'data', 'train', 'pratimai.csv'), encoding='utf-8') as fh:
            rows = {r['hevy_name']: r for r in csv.DictReader(fh)}
        for slug, spec in all_specs().items():
            self.assertIn(spec['exercise'], rows)
            for m in [rows[spec['exercise']]['primary']] + [x for x in rows[spec['exercise']]['secondary'].split('|') if x]:
                self.assertIn(m, muscles.MUSCLES)


class LatPulldown(unittest.TestCase):
    def test_bar_path_and_posture(self):
        spec = all_specs()['lat-pulldown-cable']
        for rg in figures():
            sv = solver.make_solver(rg, spec)
            top, bot = sv.frame(0.0), sv.frame(spec['phases'][0]['s'] + 0.1)
            self.assertGreater(top.bar[2] - bot.bar[2], 0.3)            # the bar comes down a real distance
            near = sv.body & (np.abs(sv.verts_w[:, 2] - bot.bar[2]) < 0.05) & (np.abs(sv.verts_w[:, 0]) < 0.2)
            self.assertLess(bot.bar[1], sv.verts_w[near][:, 1].min())  # and stops in front of the chest, not inside it
            for side in 'lr':
                self.assertGreater(solver.angle_deg(top.joints['sh_' + side], top.joints['el_' + side], top.joints['wr_' + side]), 150)
                self.assertTrue(50 < solver.angle_deg(bot.joints['sh_' + side], bot.joints['el_' + side], bot.joints['wr_' + side]) < 120)
                self.assertTrue(75 < solver.angle_deg(top.joints['hip_' + side], top.joints['kn_' + side], top.joints['an_' + side]) < 110)
                self.assertAlmostEqual(top.joints['an_' + side][2], sv.ankle_z, places=6)
                self.assertAlmostEqual(top.joints['wr_' + side][1], top.bar[1], places=6)
            self.assertTrue(25 <= sv.lean <= 35)  # the catalogue text: about 30 degrees


class LegPress(unittest.TestCase):
    def test_feet_stay_flat_on_the_sled_and_knees_bend_about_90_degrees(self):
        spec = all_specs()['leg-press-machine']
        for rg in figures():
            sv = solver.make_solver(rg, spec)
            top, bot = sv.frame(0.0), sv.frame(spec['phases'][0]['s'] + 0.1)
            for side in 'lr':
                k = lambda fr: solver.angle_deg(fr.joints['hip_' + side], fr.joints['kn_' + side], fr.joints['an_' + side])
                self.assertGreater(k(top), 150)
                self.assertTrue(85 <= k(bot) <= 95, k(bot))
                for fr in (top, bot):  # the sole stays at the same distance from the platform plane along the slope
                    self.assertAlmostEqual(np.dot(fr.bar - fr.joints['an_' + side], sv.u), sv.spec['params']['sole_gap_m']['value'], places=6)
            self.assertGreater(np.dot(top.bar - bot.bar, sv.u), 0.2)  # the sled travels
            # the catalogue text: at the start the torso and the legs make a 90 degree angle
            self.assertAlmostEqual(solver.angle_deg(top.joints['neck'], top.joints['hip_l'], top.joints['an_l']), 90, delta=8)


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
