#!/usr/bin/env python3
"""Measure a GaoRed stance sheet before slicing it.

The wiring guide states 24 rows x 16 cols of 64x128 on a pure #FF00FF key for all three
stances. None of the three delivered sheets is that (see sprite-sheet-specs-drift), so this
reports what is actually there: the key colour read off the border, the label gutter, the
numbered header strip, the true artwork extent, and the horizontal rules that separate rows.

Usage: probe_gaored.py SHEET.png [--rules]
"""
import sys
import numpy as np
from PIL import Image

Image.MAX_IMAGE_PIXELS = None


def key_of(a):
    """Most common strongly-magenta / strongly-purple colour in the border region."""
    H, W = a.shape[:2]
    iy, ix = max(2, H // 40), max(2, W // 40)
    ring = np.concatenate([a[iy], a[-iy], a[:, ix], a[:, -ix]]).reshape(-1, 3)
    q = (ring // 8 * 8)
    vals, counts = np.unique(q, axis=0, return_counts=True)
    r, g, b = vals[:, 0].astype(int), vals[:, 1].astype(int), vals[:, 2].astype(int)
    # the key is whatever purple/magenta dominates the ring; both a magenta and a
    # muted-violet key are in play across the three sheets
    keyish = (r > 100) & (b > 100) & (g < r - 30) & (g < b - 30)
    if keyish.any():
        return vals[keyish][counts[keyish].argmax()].astype(int)
    return vals[counts.argmax()].astype(int)


def main():
    path = sys.argv[1]
    a = np.array(Image.open(path).convert('RGB')).astype(int)
    H, W = a.shape[:2]
    k = key_of(a)
    d = np.abs(a - k[None, None, :]).max(2)
    print(f'{path}  {W} x {H}')
    print(f'key      rgb{tuple(int(v) for v in k)}')

    # a pixel is "ink" if it is far from the key AND not the black outer frame
    dark = a.max(2) < 40
    ink = (d > 60) & ~dark
    colprof = ink.sum(0)
    rowprof = ink.sum(1)

    # left label gutter: the labels are drawn on black, so look for where the key field starts
    keyrow = (d <= 60)
    keycol = keyrow.mean(0)
    x0 = next((x for x in range(W) if keycol[x] > 0.25), 0)
    x1 = next((x for x in range(W - 1, -1, -1) if keycol[x] > 0.25), W - 1) + 1
    print(f'key field   x {x0} .. {x1}   (width {x1 - x0})')

    ys = np.where(ink[:, x0:x1].sum(1) > 2)[0]
    xs = np.where(ink[:, x0:x1].sum(0) > 2)[0]
    print(f'ink extent  x {x0 + xs.min()} .. {x0 + xs.max()}   y {ys.min()} .. {ys.max()}')

    # horizontal rules: thin, span most of the key field, flat colour along their length
    print('\nhorizontal rules spanning >85% of the key field:')
    band = a[:, x0:x1]
    for y in range(H):
        row = band[y]
        near = (np.abs(row - k[None, :]).max(1) <= 60)
        cov = 1.0 - near.mean()
        if cov < 0.85:
            continue
        std = row.std(0).mean()
        print(f'  y={y:5d}  cov={cov:.3f}  std={std:5.1f}  mean rgb'
              f'{tuple(int(v) for v in row.mean(0))}')

    print('\nempty scanlines (no ink at all inside the key field):')
    runs, s = [], None
    empty = ink[:, x0:x1].sum(1) <= 1
    for y in range(H):
        if empty[y] and s is None:
            s = y
        elif not empty[y] and s is not None:
            runs.append((s, y))
            s = None
    if s is not None:
        runs.append((s, H))
    print('  ' + ' '.join(f'{a_}-{b_}' for a_, b_ in runs if b_ - a_ >= 2))

    print(f'\nrow profile nonzero rows: {len(np.where(rowprof > 2)[0])} / {H}')
    print(f'col profile nonzero cols: {len(np.where(colprof > 2)[0])} / {W}')


if __name__ == '__main__':
    main()
