#!/usr/bin/env python3
"""
Crop the label margin and column header off a labelled sheet so slice_grid.py can band it.

slice_grid expects a left label margin, but on these sheets the labels are solid boxes that
run unbroken down the whole left edge. The row profile therefore never drops to background
between rows and the whole sheet reads as one band. Cutting the margin away fixes it.

Detects the margin by finding the first column from the left where the content profile
drops to near zero (the gutter between labels and grid), and likewise the header row.

    python prep_sheet.py "../boonred v2-1.png" out.png [--left 75] [--top 30]
"""
import argparse
from pathlib import Path
import numpy as np
from PIL import Image

ap = argparse.ArgumentParser()
ap.add_argument('src')
ap.add_argument('dst')
ap.add_argument('--left', type=int, default=-1)
ap.add_argument('--top', type=int, default=-1)
ap.add_argument('--degrid', action='store_true',
                help='repaint the drawn cell lattice with the background colour')
ap.add_argument('--degrid-content', type=float, default=0.80,
                help='min fraction of a line that must be non-background (default 0.80)')
ap.add_argument('--degrid-std', type=float, default=34.0,
                help='max colour spread for a line to count as a ruled line (default 34)')
args = ap.parse_args()

im = Image.open(args.src).convert('RGB')
a = np.asarray(im).astype(int)
H, W = a.shape[:2]

# background = modal colour of the border ring, same rule slice_grid uses
ring = np.concatenate([a[2], a[-3], a[:, 2], a[:, -3]]).reshape(-1, 3)
q = (ring // 12 * 12)
vals, counts = np.unique(q, axis=0, return_counts=True)
r, g, b = vals[:, 0], vals[:, 1], vals[:, 2]
mag = (r > 170) & (b > 170) & (g < 90)
bg = vals[mag][counts[mag].argmax()] if mag.any() else vals[counts.argmax()]
content = np.abs(a - bg).sum(axis=2) > 70

left = args.left
if left < 0:
    colprof = content.sum(axis=0)
    # walk right from the edge until a column is essentially empty -- that is the gutter
    for x in range(4, W // 3):
        if colprof[x] < H * 0.02:
            left = x + 1
            break
    else:
        left = 0

top = args.top
if top < 0:
    rowprof = content[:, left:].sum(axis=1)
    for y in range(2, H // 8):
        if rowprof[y] < (W - left) * 0.02:
            top = y + 1
            break
    else:
        top = 0

out = im.crop((left, top, W, H))

if args.degrid:
    # Some sheets draw a faint lattice of cell borders edge to edge. Those lines are
    # content on every scanline they touch, so the row profile never returns to
    # background and the whole sheet bands as one row. A lattice line is distinguishable
    # from a sprite row by being nearly ALL content and nearly ONE colour; sprite rows are
    # patchy and colourful. Repaint anything matching that with the background.
    b = np.asarray(out).astype(int)
    h, w = b.shape[:2]
    cont = np.abs(b - bg).sum(axis=2) > 70
    killed_r = killed_c = 0
    CF, SD = args.degrid_content, args.degrid_std
    for y in range(h):
        px = b[y][cont[y]]
        if cont[y].mean() > CF and len(px) and px.std(axis=0).mean() < SD:
            b[y] = bg; killed_r += 1
    for x in range(w):
        col = cont[:, x]
        px = b[:, x][col]
        if col.mean() > CF and len(px) and px.std(axis=0).mean() < SD:
            b[:, x] = bg; killed_c += 1
    out = Image.fromarray(b.astype('uint8'), 'RGB')
    print(f'  degrid: cleared {killed_r} row lines, {killed_c} column lines')

out.save(args.dst)
print(f'{Path(args.src).name}: cut left={left} top={top} -> {args.dst} '
      f'({W - left}x{H - top})')
