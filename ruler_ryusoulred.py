#!/usr/bin/env python3
"""Print a band of a RyusoulRed v3 sheet with an x ruler, for measuring `edges`.

The bands that no ink/core profile splits correctly get their cut positions read off
this by eye and pasted into SHEETS[...]['bandopts'][band]['edges'] -- the same way
ruler_abared.py feeds slice_abared.py. Measuring a handful of numbers beats adding
another heuristic that only works on one row.

Usage: ruler_ryusoulred.py refine 8 [--out path.png] [--scale 2]
"""
import argparse

from PIL import Image, ImageDraw

import slice_ryusoulred as S


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('stance', choices=sorted(S.SHEETS))
    ap.add_argument('band', type=int)
    ap.add_argument('--out', default='_ryufigs/ruler.png')
    ap.add_argument('--scale', type=float, default=2.0)
    ap.add_argument('--step', type=int, default=25)
    args = ap.parse_args()

    cfg = S.SHEETS[args.stance]
    y0, y1, x0, x1 = cfg['bands'][args.band]
    im = Image.open(cfg['src']).convert('RGB').crop((x0, y0, x1, y1))
    k = args.scale
    im = im.resize((int(im.width * k), int(im.height * k)), Image.LANCZOS)
    pad = 22
    out = Image.new('RGB', (im.width, im.height + pad), (16, 16, 20))
    out.paste(im, (0, 0))
    d = ImageDraw.Draw(out)
    # Ticks are labelled in SHEET coordinates, which is what `edges` holds.
    for x in range(x0 - x0 % args.step, x1, args.step):
        px = int((x - x0) * k)
        major = x % (args.step * 2) == 0
        d.line([(px, 0), (px, im.height)], fill=(0, 255, 90) if major else (0, 120, 60))
        if major:
            d.text((px + 2, im.height + 4), str(x), fill=(0, 255, 90))
    out.save(args.out)
    print(f'{cfg["src"]} band {args.band}  y {y0}-{y1}  x {x0}-{x1} -> {args.out}')
    print('current spans:', [list(s) for s in S.spans(args.stance, args.band)])


if __name__ == '__main__':
    main()
