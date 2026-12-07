#!/usr/bin/env python3
"""Print the horizontal content profile of a sheet so a failed row-banding can be seen.

    python diag_rows.py sheet.png [--bins 60]
"""
import argparse
import numpy as np
from PIL import Image

ap = argparse.ArgumentParser()
ap.add_argument('sheet')
ap.add_argument('--bins', type=int, default=70)
args = ap.parse_args()

a = np.asarray(Image.open(args.sheet).convert('RGB')).astype(int)
H, W = a.shape[:2]
ring = np.concatenate([a[2], a[-3], a[:, 2], a[:, -3]]).reshape(-1, 3)
q = (ring // 12 * 12)
vals, counts = np.unique(q, axis=0, return_counts=True)
r, g, b = vals[:, 0], vals[:, 1], vals[:, 2]
mag = (r > 170) & (b > 170) & (g < 90)
bg = vals[mag][counts[mag].argmax()] if mag.any() else vals[counts.argmax()]

cont = np.abs(a - bg).sum(axis=2) > 70
prof = cont.sum(axis=1) / W
print(f'{W}x{H}  bg={tuple(bg)}  profile min={prof.min():.3f} max={prof.max():.3f} '
      f'mean={prof.mean():.3f}')
print(f'rows below 2% content: {(prof < 0.02).sum()}   below 5%: {(prof < 0.05).sum()}'
      f'   below 10%: {(prof < 0.10).sum()}')

step = max(1, H // args.bins)
print('\nprofile (each line = %d px):' % step)
for y in range(0, H, step):
    v = prof[y:y + step].mean()
    print(f'  y={y:>5} {"#" * int(v * 60)}{"" if v > 0.01 else " <- gap"}')
