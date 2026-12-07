#!/usr/bin/env python3
"""Contact strip for one or more AbaRed bands, magnified and indexed.

The full contact sheet slice_abared.py --dump writes is fine for spotting a bad cut but
too small to tell a jab from a rod thrust, which is what authoring the rowmap needs.

  view_abared.py base 2 3 --zoom 2 --out _abafigs/base_b23.png
"""
import argparse

from PIL import Image, ImageDraw

import slice_abared


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('stance', choices=sorted(slice_abared.SHEETS))
    ap.add_argument('bands', nargs='+', type=int)
    ap.add_argument('--zoom', type=int, default=2)
    ap.add_argument('--out', default='_abafigs/view.png')
    args = ap.parse_args()

    grid, _ = slice_abared.slice_sheet(args.stance)
    z, pad, lab = args.zoom, 8, 14
    rows = [[im for im in grid[b] if im] for b in args.bands]
    W = max(sum(im.width * z + pad for im in r) for r in rows) + 40
    H = sum(max(im.height for im in r) * z + pad + lab for r in rows)
    out = Image.new('RGBA', (W, H), (18, 18, 24, 255))
    dr = ImageDraw.Draw(out)
    y = 0
    for b, r in zip(args.bands, rows):
        h = max(im.height for im in r) * z
        x = 34
        for i, im in enumerate(r):
            big = im.resize((im.width * z, im.height * z), Image.NEAREST)
            out.paste(big, (x, y + h - big.height), big)
            dr.rectangle([x - 1, y + h - big.height - 1, x + big.width, y + h],
                         outline=(80, 80, 104, 255))
            dr.text((x + 2, y + h + 2), str(i), fill=(120, 200, 255, 255))
            x += big.width + pad
        dr.text((3, y + h // 2), f'B{b}', fill=(255, 214, 120, 255))
        y += h + pad + lab
    out.save(args.out)
    print(f'{args.out} {out.size}  bands {args.bands} '
          f'({", ".join(str(len(r)) for r in rows)} cells)')


if __name__ == '__main__':
    main()
