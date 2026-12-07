#!/usr/bin/env python3
"""
Find frames that are not sliced independently of each other.

Three distinct faults, all of which read in game as "the animation is duplicated":

  IDENTICAL BOX  two frames point at the exact same rectangle on the sheet, so the
                 animation visibly holds instead of advancing.
  OVERLAP        two frames' rectangles intersect, so they share source pixels and each
                 one shows a piece of its neighbour's pose.
  SAME PIXELS    different rectangles whose contents are (near) identical -- usually the
                 slicer picked up the same sprite twice from a sheet that repeats it.

    python check_frame_dupes.py                # every fighter
    python check_frame_dupes.py shishi deka    # just these
"""
import json
import sys
from pathlib import Path
import numpy as np
from PIL import Image

ROOT = Path(__file__).parent
ASSETS = ROOT / 'assets'

OVERLAP_TOL = 0.20        # ignore slivers of overlap; flag real sharing
SAME_TOL = 2.0            # mean abs pixel difference below this counts as the same art
NEAR_TOL = 7.0            # ...and this, once both frames are normalised to 32x32


def boxes_overlap(a, b):
    x = max(0, min(a['x'] + a['w'], b['x'] + b['w']) - max(a['x'], b['x']))
    y = max(0, min(a['y'] + a['h'], b['y'] + b['h']) - max(a['y'], b['y']))
    inter = x * y
    if not inter:
        return 0.0
    return inter / min(a['w'] * a['h'], b['w'] * b['h'])


names = sys.argv[1:] or sorted(
    d.name for d in ASSETS.iterdir()
    if d.is_dir() and not d.name.startswith('_') and (d / 'atlas.json').exists()
    and d.name not in ('fx', 'stages'))

total = 0
for cid in names:
    d = ASSETS / cid
    at = json.loads((d / 'atlas.json').read_text(encoding='utf-8'))
    sheet = np.asarray(Image.open(d / 'sheet.png').convert('RGBA')).astype(np.int16)
    issues = []

    def crop(f):
        return sheet[f['y']:f['y'] + f['h'], f['x']:f['x'] + f['w']]

    for anim, frames in at['anims'].items():
        for i in range(len(frames)):
            for j in range(i + 1, len(frames)):
                a, b = frames[i], frames[j]
                if (a['x'], a['y'], a['w'], a['h']) == (b['x'], b['y'], b['w'], b['h']):
                    issues.append(f'IDENTICAL BOX  {anim}[{i}] and {anim}[{j}] '
                                  f'both at ({a["x"]},{a["y"]},{a["w"]}x{a["h"]})')
                    continue
                ov = boxes_overlap(a, b)
                if ov > OVERLAP_TOL:
                    issues.append(f'OVERLAP {ov * 100:>3.0f}%   {anim}[{i}] and {anim}[{j}] '
                                  f'share pixels')
                    continue
                ca, cb = crop(a), crop(b)
                if not ca.size or not cb.size:
                    continue
                if ca.shape == cb.shape:
                    diff = float(np.abs(ca - cb).mean())
                    if diff < SAME_TOL:
                        issues.append(f'SAME PIXELS    {anim}[{i}] and {anim}[{j}] '
                                      f'(mean diff {diff:.2f})')
                        continue
                # Different boxes can still be the same drawing -- the slicer often picks a
                # pose up twice with one or two pixels of slack. Compare them normalised so
                # near-identical frames are caught regardless of crop.
                elif abs(a['w'] - b['w']) <= 6 and abs(a['h'] - b['h']) <= 6:
                    na = np.asarray(Image.fromarray(ca.astype('uint8'), 'RGBA')
                                    .resize((32, 32), Image.BILINEAR)).astype(np.int16)
                    nb = np.asarray(Image.fromarray(cb.astype('uint8'), 'RGBA')
                                    .resize((32, 32), Image.BILINEAR)).astype(np.int16)
                    diff = float(np.abs(na - nb).mean())
                    if diff < NEAR_TOL:
                        issues.append(f'NEAR-IDENTICAL {anim}[{i}] and {anim}[{j}] '
                                      f'(normalised diff {diff:.1f}, boxes '
                                      f'{a["w"]}x{a["h"]} vs {b["w"]}x{b["h"]})')

    if issues:
        total += len(issues)
        print(f'=== {cid}: {len(issues)} problem(s)')
        for s in issues[:20]:
            print('   ' + s)
        if len(issues) > 20:
            print(f'   ... and {len(issues) - 20} more')

print(f'\n{total} problem(s) across {len(names)} fighter(s)' if total
      else f'\nno duplicated or overlapping frames in {len(names)} fighter(s)')
