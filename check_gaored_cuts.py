#!/usr/bin/env python3
"""Score a GaoRed atlas for the two ways a slice goes wrong.

check_clipped.py counts any solid border pixel, which fires on every tight-cropped limb --
722 hits across a roster that mostly looks fine. These are the two signatures that actually
read as broken in game:

  CUT      a border row/column with a long CONTIGUOUS opaque run. A limb touches the
           bounding box in a few short runs; a straight slice through a torso leaves one
           long one. Reported per side.
  DOUBLE   two separated ink masses inside one frame, each big enough to be a body. That is
           a cell holding its neighbour's pose as well as its own.

    python check_gaored_cuts.py gaored gaored_muscle gaored_guardian
    python check_gaored_cuts.py --list gaored          # every offending frame
"""
import json
import sys
from pathlib import Path

import numpy as np
from PIL import Image
from scipy import ndimage

ROOT = Path(__file__).parent
RUN_FRAC = 0.45      # contiguous share of a side that counts as a straight cut
BODY_FRAC = 0.18     # a blob this share of the frame's ink is a second figure, not debris


def longest_run(v):
    best = cur = 0
    for x in v:
        cur = cur + 1 if x else 0
        best = max(best, cur)
    return best


def score(cid):
    at = json.loads((ROOT / 'assets' / cid / 'atlas.json').read_text(encoding='utf-8'))
    sheet = np.asarray(Image.open(ROOT / 'assets' / cid / 'sheet.png').convert('RGBA'))
    cuts, doubles, total = [], [], 0
    for anim, frames in at['anims'].items():
        for i, f in enumerate(frames):
            total += 1
            a = sheet[f['y']:f['y'] + f['h'], f['x']:f['x'] + f['w'], 3] > 0
            if not a.any():
                continue
            h, w = a.shape
            sides = {'T': longest_run(a[0]) / w, 'B': longest_run(a[-1]) / w,
                     'L': longest_run(a[:, 0]) / h, 'R': longest_run(a[:, -1]) / h}
            bad = {k: v for k, v in sides.items() if v >= RUN_FRAC}
            if bad:
                cuts.append((anim, i, w, h,
                             ' '.join(f'{k}{int(v * 100)}%' for k, v in sorted(bad.items()))))
            lb, n = ndimage.label(ndimage.binary_dilation(a, np.ones((3, 3))))
            if n > 1:
                sz = np.bincount(lb.ravel())[1:]
                big = (sz >= a.sum() * BODY_FRAC).sum()
                if big > 1:
                    doubles.append((anim, i, w, h, f'{big} masses'))
    return cuts, doubles, total


def main():
    argv = [a for a in sys.argv[1:] if a != '--list']
    verbose = '--list' in sys.argv
    names = argv or ['gaored', 'gaored_muscle', 'gaored_guardian']
    for cid in names:
        cuts, doubles, total = score(cid)
        print(f'{cid:<18} {total:>4} frames   CUT {len(cuts):>3}   DOUBLE {len(doubles):>3}')
        if verbose:
            for anim, i, w, h, why in cuts:
                print(f'     cut     {anim}[{i}] {w}x{h}  {why}')
            for anim, i, w, h, why in doubles:
                print(f'     double  {anim}[{i}] {w}x{h}  {why}')


if __name__ == '__main__':
    main()
