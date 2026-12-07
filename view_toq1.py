#!/usr/bin/env python3
"""Render numbered strips of the sliced ToQ #1 figures so cuts can be eyeballed.

    python view_toq1.py out.png 12,13,14
"""
import sys
from pathlib import Path
from PIL import Image, ImageDraw

SRC = Path('_toq1figs')
out, rows = sys.argv[1], [int(v) for v in sys.argv[2].split(',')]
SC = 2

strips = []
for r in rows:
    ims, i = [], 0
    while (SRC / f'r{r}_f{i}.png').exists():
        ims.append(Image.open(SRC / f'r{r}_f{i}.png'))
        i += 1
    strips.append((r, ims))

W = max(sum(i.width * SC + 10 for i in ims) for _, ims in strips) + 46
H = sum(max(i.height * SC for i in ims) + 26 for _, ims in strips)
sheet = Image.new('RGBA', (W, H), (18, 18, 24, 255))
d = ImageDraw.Draw(sheet)
y = 0
for r, ims in strips:
    rh = max(i.height * SC for i in ims)
    x = 40
    d.text((3, y + rh // 2), f'R{r}', fill=(255, 210, 110, 255))
    for c, im in enumerate(ims):
        big = im.resize((im.width * SC, im.height * SC), Image.NEAREST)
        # a box round every frame: a cut through artwork shows as a hard edge on the border
        d.rectangle([x - 1, y + 17, x + big.width, y + 18 + big.height], outline=(70, 70, 90, 255))
        sheet.paste(big, (x, y + 18), big)
        d.text((x + 1, y + 3), f'{c} {im.width}x{im.height}', fill=(120, 200, 255, 255))
        x += big.width + 10
    y += rh + 26
sheet.save(out)
print(out, sheet.size)
