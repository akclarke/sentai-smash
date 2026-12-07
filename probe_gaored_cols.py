#!/usr/bin/env python3
"""Column structure of one horizontal slab of a GaoRed sheet.

The lower half of the king sheet is not one 16-column grid -- it is two or three
side-by-side PANELS, each with its own black label gutter. Slicing needs to know where
those gutters are so they can be painted back to key before the figures are found.

Usage: probe_gaored_cols.py SHEET.png Y0 Y1
"""
import sys
import numpy as np
from PIL import Image

Image.MAX_IMAGE_PIXELS = None


def main():
    path, y0, y1 = sys.argv[1], int(sys.argv[2]), int(sys.argv[3])
    a = np.array(Image.open(path).convert('RGB')).astype(int)
    slab = a[y0:y1]
    H, W = slab.shape[:2]

    # the key is the dominant saturated purple/magenta in the slab
    q = (slab.reshape(-1, 3) // 8 * 8)
    vals, counts = np.unique(q, axis=0, return_counts=True)
    r, g, b = vals[:, 0], vals[:, 1], vals[:, 2]
    keyish = (r > 100) & (b > 100) & (g < r - 30) & (g < b - 30)
    k = vals[keyish][counts[keyish].argmax()] if keyish.any() else vals[counts.argmax()]
    print(f'slab y {y0}..{y1}   key rgb{tuple(int(v) for v in k)}')

    d = np.abs(slab - k[None, None, :]).max(2)
    iskey = d <= 60
    isblack = slab.max(2) < 40
    ink = ~iskey & ~isblack

    keyfrac = iskey.mean(0)
    blkfrac = isblack.mean(0)
    inkcnt = ink.sum(0)

    # a "panel gutter" is a column stretch that is mostly black and carries label ink
    print('\ncolumn classes  (K = mostly key, B = mostly black, . = mixed):')
    line = ''
    for x in range(W):
        line += 'K' if keyfrac[x] > 0.6 else ('B' if blkfrac[x] > 0.6 else '.')
    for s in range(0, W, 120):
        print(f'  x{s:5d} {line[s:s + 120]}')

    print('\nblack-dominant runs (candidate label gutters / panel frames):')
    runs, st = [], None
    for x in range(W):
        v = blkfrac[x] > 0.6
        if v and st is None:
            st = x
        elif not v and st is not None:
            runs.append((st, x))
            st = None
    if st is not None:
        runs.append((st, W))
    for s, e in runs:
        if e - s >= 3:
            print(f'  x {s:5d} .. {e:5d}   ({e - s} px)')

    print('\nink clusters inside the key field (>=3 empty cols separate them):')
    occ = inkcnt > 1
    runs, st = [], None
    for x in range(W):
        if occ[x] and st is None:
            st = x
        elif not occ[x] and st is not None:
            runs.append([st, x])
            st = None
    if st is not None:
        runs.append([st, W])
    merged = []
    for rr in runs:
        if merged and rr[0] - merged[-1][1] < 3:
            merged[-1][1] = rr[1]
        else:
            merged.append(rr)
    print('  ' + ' '.join(f'{s}-{e}' for s, e in merged if e - s >= 4))


if __name__ == '__main__':
    main()
