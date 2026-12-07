#!/usr/bin/env python3
"""
Montage one row of a --dump'd cell directory, with cell indices, so a rowmap can be written
from what is actually in the cells rather than from what the standard layout assumes.

    python show_row.py <cells_dir> 4 [--zoom 2]
"""
import argparse
import re
from pathlib import Path
from PIL import Image, ImageDraw

ap = argparse.ArgumentParser()
ap.add_argument('cells')
ap.add_argument('rows', nargs='+', type=int)
ap.add_argument('--zoom', type=float, default=2.0)
args = ap.parse_args()

CELLS = Path(args.cells)
blocks = []
for r in args.rows:
    files = sorted(CELLS.glob(f'r{r}_c*.png'),
                   key=lambda p: int(re.search(r'_c(\d+)', p.name).group(1)))
    tiles = []
    for f in files:
        idx = int(re.search(r'_c(\d+)', f.name).group(1))
        im = Image.open(f).convert('RGBA')
        im = im.resize((max(1, int(im.width * args.zoom)), max(1, int(im.height * args.zoom))),
                       Image.NEAREST)
        tiles.append((idx, im))
    if tiles:
        blocks.append((r, tiles))

PAD, GAP, HDR = 10, 10, 22
W = PAD * 2 + max(sum(t.width + GAP for _, t in ts) for _, ts in blocks)
H = PAD * 2 + sum(max(t.height for _, t in ts) + HDR + GAP for _, ts in blocks)
out = Image.new('RGB', (W, H), (44, 48, 56))
dr = ImageDraw.Draw(out)

y = PAD
for r, tiles in blocks:
    rh = max(t.height for _, t in tiles)
    dr.text((PAD, y), f'row {r}', fill=(255, 220, 120))
    x = PAD
    for idx, t in tiles:
        out.paste(t, (x, y + HDR + rh - t.height), t)
        dr.text((x, y + HDR + rh + 2), str(idx), fill=(120, 230, 255))
        dr.line([x, y + HDR, x, y + HDR + rh], fill=(90, 96, 108))
        x += t.width + GAP
    y += rh + HDR + GAP

name = 'row_' + '_'.join(map(str, args.rows)) + '.png'
out.save(name)
print(f'{name}  {W}x{H}')
