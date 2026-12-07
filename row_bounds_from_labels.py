#!/usr/bin/env python3
"""
Read exact row boundaries off a sheet's left-hand label column.

Some sheets have a label box per row down the left margin. Those boxes are separated by
clean gutters even when the artwork bleeds between rows, so they are a far better source of
row bounds than the artwork itself -- and they work when the rows are NOT evenly spaced,
which is where an even division falls apart.

Prints a comma-separated list suitable for slice_grid.py --row-bounds.

    python row_bounds_from_labels.py "../hurricane red v2- 1.png" --margin 78
"""
import argparse
import numpy as np
from PIL import Image

ap = argparse.ArgumentParser()
ap.add_argument('sheet')
ap.add_argument('--margin', type=int, default=80, help='width of the label column in px')
ap.add_argument('--top', type=int, default=0, help='skip this many px of column header')
ap.add_argument('--minrun', type=int, default=20)
ap.add_argument('--merge-gap', type=int, default=14,
                help='bands closer than this belong to the same label box')
args = ap.parse_args()

a = np.asarray(Image.open(args.sheet).convert('RGB')).astype(int)
H = a.shape[0]
strip = a[:, :args.margin]

# The label boxes are dark; the gutters between them are the sheet background. Whichever is
# rarer in the strip is the box, so this works for a dark box on magenta or the reverse.
lum = strip.mean(axis=2)
is_box = lum < 90
prof = is_box.mean(axis=1)
on = prof > 0.5

bands, start = [], None
for y in range(args.top, H):
    if on[y] and start is None:
        start = y
    elif not on[y] and start is not None:
        if y - start >= args.minrun:
            bands.append((start, y))
        start = None
if start is not None and H - start >= args.minrun:
    bands.append((start, H))

# The label TEXT is light on a dark box, so each box breaks into several bands. Anything
# separated by less than a real gutter belongs to the same label.
merged = []
for b in bands:
    if merged and b[0] - merged[-1][1] < args.merge_gap:
        merged[-1] = (merged[-1][0], b[1])
    else:
        merged.append((b[0], b[1]))
bands = merged


print(f'{len(bands)} label box(es) found')
for i, (y0, y1) in enumerate(bands):
    print(f'   row {i:>2}: y {y0} .. {y1}   (h {y1 - y0})')

# Row bounds are the box edges, extended to meet halfway across each gutter so no artwork
# sitting just outside a label is lost.
edges = []
for i, (y0, y1) in enumerate(bands):
    top = y0 if i == 0 else (bands[i - 1][1] + y0) // 2
    edges.append(top)
edges.append(bands[-1][1] if bands else H)
print('\n--row-bounds ' + ','.join(str(e) for e in edges))
