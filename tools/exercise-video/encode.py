#!/usr/bin/env python3
"""Turns the PNG frames of one loop into the MP4 the app plays: H.264, yuv420p (plays on iPhone), no sound, moov atom first (starts before it is all loaded).

  python encode.py --frames DIR --prefix a-front-light --out bench-press-barbell-light.mp4 [--crf 27]"""
import argparse
import os
import subprocess


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--frames', required=True)
    ap.add_argument('--prefix', required=True, help='frames are DIR/PREFIX-frame_000.png ...')
    ap.add_argument('--out', required=True)
    ap.add_argument('--fps', type=int, default=24)
    ap.add_argument('--crf', type=int, default=27)
    a = ap.parse_args()
    cmd = ['ffmpeg', '-y', '-loglevel', 'error', '-framerate', str(a.fps), '-i', os.path.join(a.frames, f'{a.prefix}-frame_%03d.png'),
           '-c:v', 'libx264', '-preset', 'veryslow', '-crf', str(a.crf), '-pix_fmt', 'yuv420p', '-profile:v', 'main', '-movflags', '+faststart',
           '-an', '-metadata', 'title=', a.out]
    subprocess.run(cmd, check=True)
    print(a.out, os.path.getsize(a.out), 'bytes')


if __name__ == '__main__':
    main()
