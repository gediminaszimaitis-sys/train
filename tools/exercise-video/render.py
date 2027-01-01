#!/usr/bin/env python3
"""Renders still frames (or a whole loop) of an exercise spec with one of the two figures.

  python render.py --spec ../../data/train/video/bench-press-barbell.json --figures a,b --themes light,dark --views side,angle \
                   --frames start,bottom --out /tmp/out

`--frames all` writes every frame of the loop (frame_000.png ...). Figure `a` is our mannequin, `b` the MakeHuman body
(needs --makehuman DIR = the `makehuman/data` folder of a MakeHuman checkout, or the MAKEHUMAN_DIR environment variable)."""
import argparse
import csv
import json
import os
import sys

import numpy as np
from PIL import Image

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)

from evlib import muscles, rig as rigmod, scene, solver  # noqa: E402  (bpy is imported inside scene)


def catalogue_muscles(hevy_name):
    path = os.path.join(HERE, '..', '..', 'data', 'train', 'pratimai.csv')
    for row in csv.DictReader(open(path, encoding='utf-8')):
        if row['hevy_name'] == hevy_name:
            return [row['primary']], [m for m in row['secondary'].split('|') if m]
    raise SystemExit(f'{hevy_name}: not in the catalogue')


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--spec', required=True)
    ap.add_argument('--figures', default='a')
    ap.add_argument('--themes', default='light')
    ap.add_argument('--views', default='side')
    ap.add_argument('--frames', default='start')
    ap.add_argument('--size', type=int, default=640)
    ap.add_argument('--samples', type=int, default=24)
    ap.add_argument('--makehuman', default=os.environ.get('MAKEHUMAN_DIR', ''))
    ap.add_argument('--out', required=True)
    a = ap.parse_args()
    os.makedirs(a.out, exist_ok=True)
    spec = json.load(open(a.spec))
    theme = json.load(open(os.path.join(HERE, 'theme.json')))
    main_m, help_m = catalogue_muscles(spec['exercise'])
    rigs = {}
    for f in a.figures.split(','):
        rigs[f] = rigmod.make_mannequin() if f == 'a' else rigmod.load_makehuman(a.makehuman)
    total = sum(p['s'] for p in spec['phases'])
    t_of = {'start': 0.0, 'bottom': spec['phases'][0]['s'] + spec['phases'][1]['s'] * 0.5}  # start = first frame, bottom = the turning point of the loop
    for f, rg in rigs.items():
        weights = muscles.smooth(muscles.muscle_weights(rg.verts, rg.parts, rg.joints), rg.faces)
        for th in a.themes.split(','):
            T = theme[th]
            cols = muscles.vertex_colours(weights, main_m, help_m, scene.hex_rgb(T['main']), scene.hex_rgb(T['helping']), scene.hex_rgb(T['figure']))
            for view in a.views.split(','):
                scene.reset()
                arm, _ = scene.build_figure(rg, cols)
                sv = solver.make_solver(rg, spec)
                eq = scene.equipment(spec['equipment_model'], sv)
                scene.stage(T, spec['cameras'][view], a.size, a.samples)
                times = ([i / spec['fps'] for i in range(int(round(spec['fps'] * total)))] if a.frames == 'all' else [t_of[k] for k in a.frames.split(',')])
                names = ([f'frame_{i:03d}' for i in range(len(times))] if a.frames == 'all' else a.frames.split(','))
                for t, nm in zip(times, names):
                    fr = sv.frame(t)
                    scene.pose_figure(arm, rg, fr, spec.get('hands'))
                    eq.update(fr)
                    raw = os.path.join(a.out, f'_raw_{f}_{view}_{th}_{nm}.png')
                    scene.render_png(raw)
                    im = Image.open(raw).convert('RGBA')
                    bg = Image.new('RGBA', im.size, T['surface'])
                    out = os.path.join(a.out, f'{f}-{view}-{th}-{nm}.png')
                    Image.alpha_composite(bg, im).convert('RGB').save(out)
                    os.remove(raw)
                    print('wrote', out, flush=True)


if __name__ == '__main__':
    main()
