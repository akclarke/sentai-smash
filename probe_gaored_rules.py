#!/usr/bin/env python3
"""Find the horizontal rules that separate rows on a GaoRed sheet.

The three sheets rule their rows three different ways: the king sheet draws a near-black
line, the muscle sheet a darker magenta one (~rgb(174,0,188) against a rgb(240,0,240) key),
and the guardian sheet a lattice on a muted violet field. What they have in common is that
a rule is a scanline that is ONE FLAT COLOUR different from the key across most of the
sheet's width -- artwork never is.

Usage: probe_gaored_rules.py SHEET.png [X0] [X1]
"""
import sys
import numpy as np
from PIL import Image

Image.MAX_IMAGE_PIXELS = None


def main():
    path = sys.argv[1]
    a = np.array(Image.open(path).convert('RGB')).astype(int)
    H, W = a.shape[:2]
    x0 = int(sys.argv[2]) if len(sys.argv) > 2 else 0
    x1 = int(sys.argv[3]) if len(sys.argv) > 3 else W
    band = a[:, x0:x1]

    q = (band.reshape(-1, 3) // 8 * 8)
    vals, counts = np.unique(q, axis=0, return_counts=True)
    k = vals[counts.argmax()].astype(int)
    print(f'{path}  {W}x{H}   field x{x0}..{x1}   key rgb{tuple(int(v) for v in k)}')

    rows = []
    for y in range(H):
        row = band[y]
        # the rule's own colour is the row's mode; a rule is a row where that mode
        # covers nearly everything and is NOT the key
        mode = np.median(row, axis=0)
        near = (np.abs(row - mode[None, :]).max(1) <= 26)
        cov = near.mean()
        off = np.abs(mode - k).max()
        if cov > 0.80 and off > 24:
            rows.append((y, cov, off, tuple(int(v) for v in mode)))

    # collapse consecutive scanlines into single rules
    groups, cur = [], []
    for r in rows:
        if cur and r[0] - cur[-1][0] > 2:
            groups.append(cur)
            cur = []
        cur.append(r)
    if cur:
        groups.append(cur)

    print(f'\n{len(groups)} rules:')
    edges = []
    for g in groups:
        ys = [r[0] for r in g]
        mid = (ys[0] + ys[-1] + 1) // 2
        edges.append(mid)
        print(f'  y {ys[0]:5d}..{ys[-1]:<5d} mid {mid:5d}  cov {max(r[1] for r in g):.2f}'
              f'  colour {g[0][3]}')
    print('\nrow bounds:', ','.join(str(e) for e in edges))
    if len(edges) > 1:
        print('pitches   :', np.diff(edges))


if __name__ == '__main__':
    main()
