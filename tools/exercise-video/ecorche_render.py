#!/usr/bin/env python3
"""Quality experiment 2 (Bench Press only): an "écorché" figure made of BodyParts3D muscle meshes fitted to the MakeHuman body. Not used by the app or CI.

  python ecorche_render.py --frames start,bottom --size 1024 --samples 64 --out /tmp/q --makehuman DIR --atlas DIR/isa_BP3D_4.0_obj_99"""
import argparse
import json
import os
import sys

from PIL import Image

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
from evlib import bp3d, ecorche, quality, rig as rigmod, scene, solver  # noqa: E402

PAL = {'figure': '#9aa0a6', 'main': '#f0501b', 'helping': '#f59a7a', 'bg': '#f7f8f9', 'shorts': '#1d1f23'}
TARGETS = [('macrodetails/caucasian-male-young.target', 1.0), ('macrodetails/universal-male-young-averagemuscle-averageweight.target', 0.55),
           ('macrodetails/universal-male-young-maxmuscle-averageweight.target', 0.45)]
TWIST = float(os.environ.get('ATLAS_FOREARM_TWIST', '90'))
CAMS = {
    'angle': {'azimuth_deg': 150, 'elevation_deg': 28, 'target': (0.0, -0.1, 0.66), 'distance_m': 3.4},
    'side': {'azimuth_deg': 90, 'elevation_deg': 34, 'target': (0.0, -0.1, 0.62), 'distance_m': 4.4},
    'hands': {'azimuth_deg': 150, 'elevation_deg': 30, 'target': (0.3, -0.05, 1.05), 'distance_m': 1.6},
    'hevy': {'azimuth_deg': 145, 'elevation_deg': 40, 'target': (0.0, -0.12, 0.62), 'distance_m': 3.3},
    'torso': {'azimuth_deg': 150, 'elevation_deg': 38, 'target': (0.0, -0.1, 0.95), 'distance_m': 1.5},
    'hands2': {'azimuth_deg': 60, 'elevation_deg': 25, 'target': (0.3, -0.05, 1.05), 'distance_m': 1.5},
}


def lighter_equipment():
    """Mid-grey equipment instead of near-black, so the figure is what the eye goes to."""
    def mats():
        return {
            'frame': scene._material('frame', (0.50, 0.52, 0.55), rough=0.5, metallic=0.2),
            'pad': scene._material('pad', (0.36, 0.38, 0.41), rough=0.8),
            'steel': scene._material('steel', (0.78, 0.80, 0.83), rough=0.3, metallic=0.9),
            'plate': scene._material('plate', (0.27, 0.28, 0.30), rough=0.6),
            'cable': scene._material('cable', (0.15, 0.15, 0.16), rough=0.5),
        }
    scene._mats = mats


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--frames', default='start,bottom')
    ap.add_argument('--views', default='angle')
    ap.add_argument('--size', type=int, default=1024)
    ap.add_argument('--samples', type=int, default=64)
    ap.add_argument('--makehuman', default=os.environ.get('MAKEHUMAN_DIR', ''))
    ap.add_argument('--atlas', default=os.environ.get('BP3D_DIR', ''))
    ap.add_argument('--out', required=True)
    a = ap.parse_args()
    os.makedirs(a.out, exist_ok=True)
    spec = json.load(open(os.path.join(HERE, '..', '..', 'data', 'train', 'video', 'bench-press-barbell.json')))
    rg = rigmod.load_makehuman(a.makehuman, targets=TARGETS)
    atlas = bp3d.Atlas(a.atlas)
    ft = bp3d.Fit(atlas, rg.joints, forearm_twist_deg=TWIST)
    total = sum(p['s'] for p in spec['phases'])
    n = int(round(spec['fps'] * total))
    t_of = {'start': 0.0, 'bottom': spec['phases'][0]['s'] + spec['phases'][1]['s'] * 0.5}
    for view in a.views.split(','):
        scene.reset()
        arm, objs = ecorche.build(rg, atlas, ft, ['chest'], ['triceps', 'front_delt'], PAL)
        sv = solver.make_solver(rg, spec)
        lighter_equipment()
        eq = scene.equipment(spec['equipment_model'], sv)
        quality.stage(PAL['bg'], CAMS[view], a.size, a.samples)
        if a.frames == 'all':
            times = [(f'frame_{i:03d}', i / spec['fps']) for i in range(n)]
        else:
            times = [(k, t_of[k]) for k in a.frames.split(',')]
        for nm, t in times:
            fr = sv.frame(t)
            scene.pose_figure(arm, rg, fr, {'forearm_twist_deg': spec['hands']['forearm_twist_deg']} if False else None)
            scene.twist_forearms(arm, spec['hands']['forearm_twist_deg'])
            quality.grip_hand(arm)
            eq.update(fr)
            out = os.path.join(a.out, f'{view}-{nm}.png')
            scene.render_png(out)
            print('wrote', out, flush=True)


if __name__ == '__main__':
    main()
