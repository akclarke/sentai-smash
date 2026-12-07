#!/usr/bin/env python3
"""Render the frames audit_frames.py flagged, as a contact sheet you can actually read.

The audit only ranks candidates. Every previous attempt to fix slicing on this project by
trusting a numeric signal has gone wrong, because a rect can be four perfectly reasonable
integers and still point at the wrong art. So the audit's job is to shorten the list and
this script's job is to put that list in front of an eye.

Each cell shows the atlas rect drawn in red over the sheet pixels around it, padded, so
what is INSIDE versus OUTSIDE the cut is visible in one picture -- the same idea as the
Animation Lab's sheet view, but offline and for many frames at once.

  view_flagged.py shishi don geki boukenred --report audit2.json --out flagged.png
"""
import argparse
import json
import math
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

ROOT = Path(__file__).parent
PAD = 14            # sheet context kept around each rect
COLS = 4
LABEL_H = 26

FONT = None
for c in ['C:/Windows/Fonts/consola.ttf', 'C:/Windows/Fonts/cour.ttf',
          '/usr/share/fonts/truetype/dejavu/DejaVuSansMono.ttf']:
    if Path(c).exists():
        FONT = c
        break


def font(px):
    return ImageFont.truetype(FONT, px) if FONT else ImageFont.load_default()


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('ids', nargs='+')
    ap.add_argument('--report', required=True)
    ap.add_argument('--out', required=True)
    ap.add_argument('--zoom', type=int, default=2)
    ap.add_argument('--tag', default=None, help='only frames carrying this tag')
    ap.add_argument('--max', type=int, default=64)
    a = ap.parse_args()

    rep = json.loads(Path(a.report).read_text(encoding='utf-8'))
    cells = []
    for cid in a.ids:
        if cid not in rep:
            print(f'{cid}: not in report')
            continue
        at = json.loads((ROOT / 'assets' / cid / 'atlas.json').read_text(encoding='utf-8'))
        sheet = Image.open(ROOT / 'assets' / cid / 'sheet.png').convert('RGBA')
        for anim, rows in sorted(rep[cid]['anims'].items()):
            for r in rows:
                if a.tag and a.tag not in r['tags']:
                    continue
                x, y, w, h = r['rect']
                cells.append((cid, anim, r, sheet, x, y, w, h))
    cells = cells[:a.max]
    if not cells:
        print('nothing to draw')
        return

    cw = max(w for *_, w, _ in cells) + PAD * 2
    ch = max(h for *_, h in cells) + PAD * 2
    cw *= a.zoom
    ch *= a.zoom
    cols = min(COLS, len(cells))
    rows_n = math.ceil(len(cells) / cols)
    W = cols * (cw + 8) + 8
    H = rows_n * (ch + LABEL_H + 8) + 8

    img = Image.new('RGBA', (W, H), (18, 18, 24, 255))
    dr = ImageDraw.Draw(img)
    f9, f8 = font(11), font(10)

    for k, (cid, anim, r, sheet, x, y, w, h) in enumerate(cells):
        cx = 8 + (k % cols) * (cw + 8)
        cy = 8 + (k // cols) * (ch + LABEL_H + 8)
        # checkerboard so transparent pixels are distinguishable from black art
        for by in range(0, ch, 12):
            for bx in range(0, cw, 12):
                if ((bx // 12) + (by // 12)) % 2 == 0:
                    dr.rectangle([cx + bx, cy + by, cx + bx + 11, cy + by + 11], fill=(38, 38, 46, 255))

        sx, sy = max(0, x - PAD), max(0, y - PAD)
        ex = min(sheet.width, x + w + PAD)
        ey = min(sheet.height, y + h + PAD)
        crop = sheet.crop((sx, sy, ex, ey))
        crop = crop.resize((crop.width * a.zoom, crop.height * a.zoom), Image.NEAREST)
        img.alpha_composite(crop, (cx, cy))

        # the cut itself, in red: everything outside this line is context, not the frame
        rx = cx + (x - sx) * a.zoom
        ry = cy + (y - sy) * a.zoom
        dr.rectangle([rx, ry, rx + w * a.zoom - 1, ry + h * a.zoom - 1],
                     outline=(255, 40, 90, 255), width=1)

        tags = ','.join(r['tags'])
        dr.text((cx, cy + ch + 2), f'{cid}.{anim}[{r["i"]}]', font=f9, fill=(255, 255, 255, 255))
        extra = f'{tags}  gap={r.get("gap", 0)} blobs={r.get("blobs")} 2nd={r.get("second")} fill={r.get("fill")}'
        dr.text((cx, cy + ch + 14), extra, font=f8, fill=(255, 190, 90, 255))

    img.convert('RGB').save(a.out)
    print(f'{a.out}: {len(cells)} frames, {cols}x{rows_n}')


if __name__ == '__main__':
    main()
