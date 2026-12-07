#!/usr/bin/env python3
"""Report the dominant hue of FX sprites, so a recolour is only written if it is needed.

    python check_fx_hue.py volshot volblue vector vecblue arrow arrblue clock chexp
"""
import colorsys
import sys
from pathlib import Path
import numpy as np
from PIL import Image

ROOT = Path(__file__).parent / 'assets' / 'fx'


def hue_name(h):
    h %= 360
    for lo, hi, n in [(0, 20, 'red'), (20, 45, 'orange'), (45, 70, 'yellow'),
                      (70, 160, 'green'), (160, 200, 'cyan'), (200, 260, 'blue'),
                      (260, 320, 'purple'), (320, 360, 'red')]:
        if lo <= h < hi:
            return n
    return '?'


for name in sys.argv[1:]:
    p = ROOT / f'{name}.png'
    if not p.exists():
        print(f'{name:<10} (missing)')
        continue
    a = np.asarray(Image.open(p).convert('RGBA')).astype(float)
    px = a[a[..., 3] > 40][:, :3] / 255.0
    if not len(px):
        print(f'{name:<10} (empty)')
        continue
    hsv = np.array([colorsys.rgb_to_hsv(*c) for c in px])
    # only colourful pixels carry a meaningful hue; white cores and outlines do not
    col = hsv[hsv[:, 1] > 0.25]
    if not len(col):
        print(f'{name:<10} greyscale/white ({len(px)} px)')
        continue
    h = float(np.median(col[:, 0]) * 360)
    print(f'{name:<10} hue {h:5.0f} = {hue_name(h):<7} '
          f'sat {col[:,1].mean():.2f}  ({len(col)}/{len(px)} px are coloured)')
