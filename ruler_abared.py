#!/usr/bin/env python3
"""One raw AbaRed band, magnified, with an x ruler and the CURRENT cut lines drawn on it.

This is the loop for getting the cuts right: the contact sheet shows what a frame ended up
containing, but only this shows WHERE the cut fell and how far it is from the parting the
artist drew. Read the corrections off the ruler and put them in that band's `edges`.

  ruler_abared.py abare 1
  ruler_abared.py base 2 --zoom 3 --to 500
"""
import argparse

from PIL import Image, ImageDraw

import slice_abared as S


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('stance', choices=sorted(S.SHEETS))
    ap.add_argument('band', type=int)
    ap.add_argument('--zoom', type=int, default=2)
    ap.add_argument('--to', type=int, help='stop at this x (default: the field edge)')
    ap.add_argument('--out')
    args = ap.parse_args()

    cfg = S.SHEETS[args.stance]
    y0, y1, x0, x1 = cfg['bands'][args.band]
    x1 = args.to or x1
    cells = [c for c in S.spans(args.stance, args.band) if c[0] < x1]
    z, lab = args.zoom, 24

    im = Image.open(cfg['src']).convert('RGB').crop((x0, y0, x1, y1))
    im = im.resize((im.width * z, im.height * z), Image.NEAREST)
    out = Image.new('RGB', (im.width, im.height + lab), (16, 16, 20))
    out.paste(im, (0, 0))
    dr = ImageDraw.Draw(out)
    for x in range(x0 - x0 % 20 + 20, x1, 20):
        px = (x - x0) * z
        dr.line([px, 0, px, im.height], fill=(0, 210, 210) if x % 100 == 0 else (80, 80, 108))
        dr.text((px + 2, im.height + 2), str(x), fill=(200, 200, 140))
    for i, (a, b) in enumerate(cells):
        for e in (a, b):
            px = (e - x0) * z
            dr.line([px, 0, px, im.height], fill=(255, 40, 40), width=2)
        dr.text(((a - x0) * z + 4, 2), str(i), fill=(255, 210, 90))
    out.save(args.out or f'_abafigs/ruler_{args.stance}_b{args.band}.png')
    print(f'{args.stance} B{args.band}  y {y0}..{y1}  cuts '
          f'{[a for a, _ in cells] + [cells[-1][1]] if cells else []}')
    print(f'  -> {args.out or f"_abafigs/ruler_{args.stance}_b{args.band}.png"}')


if __name__ == '__main__':
    main()
