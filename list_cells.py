#!/usr/bin/env python3
"""List which cells a --dump produced, per row, with sizes.

On the wide fighter sheets the body frames sit in the low columns and the effects in the
high ones, so seeing the populated columns per row is enough to write a rowmap without
squinting at a contact sheet.

    python list_cells.py <cells_dir> [--split 8]
"""
import argparse
import re
from collections import defaultdict
from pathlib import Path
from PIL import Image

ap = argparse.ArgumentParser()
ap.add_argument('cells')
ap.add_argument('--split', type=int, default=8,
                help='columns below this are treated as body frames, at/above as effects')
ap.add_argument('--rows', nargs='*', type=int, help='show per-cell sizes for these rows')
ap.add_argument('--minw', type=int, default=14,
                help='cells narrower than this are lattice/FX slivers, not figures')
args = ap.parse_args()

rows = defaultdict(dict)
for p in Path(args.cells).glob('r*_c*.png'):
    m = re.match(r'r(\d+)_c(\d+)\.png', p.name)
    if not m:
        continue
    im = Image.open(p)
    rows[int(m.group(1))][int(m.group(2))] = im.size

if args.rows:
    for r in args.rows:
        print(f'row {r}:')
        for c in sorted(rows.get(r, {})):
            w, h = rows[r][c]
            tag = '  <- sliver' if w < args.minw else ''
            print(f'   c{c:<3} {w:>3}x{h:<3}{tag}')
    raise SystemExit

flagged = []
for r in sorted(rows):
    cols = sorted(rows[r])
    # a real figure is wider than a leftover lattice line or a stray spark
    real = [c for c in cols if c < args.split and rows[r][c][0] >= args.minw]
    fx = [c for c in cols if c >= args.split]
    hs = [rows[r][c][1] for c in real]
    ws = [rows[r][c][0] for c in real]
    med = sorted(hs)[len(hs) // 2] if hs else 0
    medw = sorted(ws)[len(ws) // 2] if ws else 0
    # A cell far wider than its neighbours holds two figures that the column split failed
    # to separate -- in game that frame renders as the character doubled.
    wide = [c for c in real if medw and rows[r][c][0] > medw * 1.7]
    note = f'   << MERGED: {wide} (median w {medw})' if wide else ''
    if wide:
        flagged.append((r, wide))
    print(f'row {r:>2}: figures {real if real else "-"}  (median h {med})   '
          f'fx cols {fx if fx else "-"}{note}')

if flagged:
    print(f'\n{len(flagged)} row(s) contain a doubled frame:')
    for r, w in flagged:
        print(f'   row {r}: cols {w}')
