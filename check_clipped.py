#!/usr/bin/env python3
"""
Find frames whose art runs off the edge of its own box.

A properly isolated sprite has transparent margins on all four sides. When a sheet's figures
straddle the column grid, a cell ends up holding a figure cut in half, or a bare weapon that
belongs to the pose next door -- and in game that reads as the character being chopped or
briefly replaced by a floating prop.

Two signals, both cheap:
  EDGE   solid pixels touching the left or right border of the frame -> the art continues
         outside the box.
  THIN   the frame's occupied area is a small fraction of its box -> it is a fragment
         (a staff, an arc) rather than a body.

    python check_clipped.py boukenred
    python check_clipped.py                # whole roster
"""
import json
import sys
from pathlib import Path
import numpy as np
from PIL import Image

ROOT = Path(__file__).parent
ASSETS = ROOT / 'assets'
EDGE_FRAC = 0.16      # this share of a border column being solid = art runs off the edge
FILL_MIN = 0.14       # occupied area below this share of the box = a fragment

names = sys.argv[1:] or sorted(
    d.name for d in ASSETS.iterdir()
    if d.is_dir() and not d.name.startswith('_') and (d / 'atlas.json').exists()
    and d.name not in ('fx', 'stages'))

total = 0
for cid in names:
    d = ASSETS / cid
    at = json.loads((d / 'atlas.json').read_text(encoding='utf-8'))
    alpha = np.asarray(Image.open(d / 'sheet.png').convert('RGBA'))[..., 3]
    issues = []
    for anim, frames in at['anims'].items():
        for i, f in enumerate(frames):
            sub = alpha[f['y']:f['y'] + f['h'], f['x']:f['x'] + f['w']] > 120
            if sub.size == 0:
                continue
            left = sub[:, 0].mean() if sub.shape[1] else 0
            right = sub[:, -1].mean() if sub.shape[1] else 0
            fill = sub.mean()
            tags = []
            if left > EDGE_FRAC:
                tags.append(f'L{left * 100:.0f}%')
            if right > EDGE_FRAC:
                tags.append(f'R{right * 100:.0f}%')
            if fill < FILL_MIN:
                tags.append(f'thin {fill * 100:.0f}%')
            if tags:
                issues.append(f'{anim}[{i}] {f["w"]}x{f["h"]}  ' + '  '.join(tags))
    if issues:
        total += len(issues)
        print(f'=== {cid}: {len(issues)} frame(s) clipped or fragmentary')
        for s in issues[:24]:
            print('   ' + s)
        if len(issues) > 24:
            print(f'   ... and {len(issues) - 24} more')
        print()

print(f'{total} problem frame(s) across {len(names)} fighter(s)' if total
      else f'no clipped or fragmentary frames in {len(names)} fighter(s)')
