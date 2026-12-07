#!/usr/bin/env python3
"""Lay the built atlas out one animation per row, so the rowmap can be read as motion.

view_abared.py shows the CUT; this shows the ASSIGNMENT -- whether `walk` really is the
walk cycle and `dair` really is the heel drop. It reads assets/<id>/atlas.json, i.e. the
same bytes build.py embeds, not the slicer's intermediate grid.

  view_abared_anims.py abared --out _abafigs/abared_anims.png
"""
import argparse
import json
import os

from PIL import Image, ImageDraw


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('atlas')
    ap.add_argument('--out')
    args = ap.parse_args()

    d = f'assets/{args.atlas}'
    A = json.load(open(f'{d}/atlas.json', encoding='utf-8'))
    sheet = Image.open(os.path.join(d, A.get('image', 'sheet.png'))).convert('RGBA')

    pad, lab, gut = 6, 13, 96
    rows = list(A['anims'].items())
    W = gut + max(sum(f['w'] + pad for f in fr) for _, fr in rows) + pad
    H = sum(max(f['h'] for f in fr) + pad + lab for _, fr in rows)
    out = Image.new('RGBA', (W, H), (18, 18, 24, 255))
    dr = ImageDraw.Draw(out)
    y = 0
    for name, fr in rows:
        h = max(f['h'] for f in fr)
        x = gut
        for i, f in enumerate(fr):
            im = sheet.crop((f['x'], f['y'], f['x'] + f['w'], f['y'] + f['h']))
            out.paste(im, (x, y + h - f['h']), im)
            dr.rectangle([x - 1, y + h - f['h'] - 1, x + f['w'], y + h],
                         outline=(70, 70, 92, 255))
            x += f['w'] + pad
        dr.text((4, y + h // 2), f'{name} ({len(fr)})', fill=(255, 214, 120, 255))
        y += h + pad + lab
    out.save(args.out or f'_abafigs/{args.atlas}_anims.png')
    print(f'{args.out} {out.size}  {len(rows)} anims')


if __name__ == '__main__':
    main()
