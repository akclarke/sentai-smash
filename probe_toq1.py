#!/usr/bin/env python3
"""Find ToQ #1's row rules, and print bounds for slice_grid.py --row-bounds.

The generic band detector read this sheet as a single band: its rows are separated by a
light rule rather than a gutter, and a label box runs down the left margin, so every
scanline carries content. The rules are unambiguous, so read them directly.

Two things make that fiddly, and both are handled here:
  * The sheet is lossily compressed, so the rule between ROW 5 and ROW 6 lands near 115
    rather than a clean 255. A tight brightness cut drops it and merges those two rows.
  * Loosening the cut lets white artwork (steam, sparks, the Hyper train, light label
    text) fake a rule. So a rule must cross BOTH the label margin and the artwork span
    almost completely -- no sprite does both at once.
"""
import numpy as np
from PIL import Image

a = np.asarray(Image.open(r'..\toq1 v1.png').convert('RGB')).astype(int)
H, W = a.shape[:2]

bright = (a[..., 0] > 110) & (a[..., 1] > 110) & (a[..., 2] > 110)
rule = bright & ((a.max(2) - a.min(2)) < 110)

margin = rule[:, 4:78].mean(1)        # label box: text is dark, so only a rule is light
art = rule[:, 90:845].mean(1)         # artwork span
full = (margin > 0.90) & (art > 0.90)

runs, cur = [], None
for y in range(H):
    if full[y] and cur is None:
        cur = y
    elif not full[y] and cur is not None:
        runs.append((cur + y) // 2); cur = None
if cur is not None:
    runs.append((cur + H) // 2)

edges = [y for y in runs if y >= 25]   # drop the sheet's outer border at y=1
print(f'{len(edges) - 1} bands from {len(edges)} edges:')
for i in range(len(edges) - 1):
    print(f'   ROW {i:>2}: y {edges[i]:>5} .. {edges[i+1]:<5} (h {edges[i+1]-edges[i]})')
print('\n--row-bounds ' + ','.join(str(e) for e in edges))
