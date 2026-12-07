#!/usr/bin/env python3
"""Score every frame the AbaRed atlases actually ship for NEIGHBOUR BLEED.

The defect this looks for is a piece of the pose next door surviving inside a frame --
a boot, a shoulder spike, the tail of someone else's slash -- which draws as a floating
scrap beside the fighter. It is not the same defect as a cut (a straight slice through
the figure), and check_clipped.py finds neither: that counts any solid border pixel and
fires on every tight-cropped limb.

The signature of bleed is a DETACHED blob that touches the left or right border and does
not overlap the main blob's own column span. A limb, a weapon or a slash arc drawn away
from the body also touches a border, but it grows OUT of the body, so it either connects
or at least shares columns with it.

  check_abared_edges.py                 # both atlases, summary + every finding
  check_abared_edges.py --dump _abafigs/bleed   # ...and a contact sheet of the findings
"""
import argparse
import json
import os

import numpy as np
from PIL import Image, ImageDraw
from scipy import ndimage

ATLASES = ['abared', 'abared_abare']


def findings(atlas):
    d = f'assets/{atlas}'
    A = json.load(open(f'{d}/atlas.json', encoding='utf-8'))
    sheet = np.array(Image.open(os.path.join(d, A.get('image', 'sheet.png')))
                     .convert('RGBA'))
    out = []
    for anim, frames in A['anims'].items():
        for i, f in enumerate(frames):
            a = sheet[f['y']:f['y'] + f['h'], f['x']:f['x'] + f['w'], 3] > 0
            lab, n = ndimage.label(a, structure=np.ones((3, 3), bool))
            if n < 2:
                continue
            areas = ndimage.sum(a, lab, range(1, n + 1))
            main = int(np.argmax(areas)) + 1
            boxes = ndimage.find_objects(lab)
            my0, mx0 = boxes[main - 1][0].start, boxes[main - 1][1].start
            my1, mx1 = boxes[main - 1][0].stop, boxes[main - 1][1].stop
            for k in range(1, n + 1):
                if k == main:
                    continue
                sy, sx = boxes[k - 1]
                area = int(areas[k - 1])
                edge = (('L' if sx.start == 0 else '') +
                        ('R' if sx.stop == a.shape[1] else '') +
                        ('T' if sy.start == 0 else '') +
                        ('B' if sy.stop == a.shape[0] else ''))
                if not edge:
                    continue
                # A blob that shares columns with the body is part of the pose seen
                # through a gap -- a hand past a cape, the far leg past the near one.
                # Bleed sits in columns the body does not occupy at all. Same test on
                # rows for the top and bottom edges: a row above the head or below the
                # boots that shares none of the body's rows is the band next door.
                sidebleed = not (sx.start < mx1 and sx.stop > mx0)
                endbleed = not (sy.start < my1 and sy.stop > my0)
                if not (sidebleed and ('L' in edge or 'R' in edge)) and \
                   not (endbleed and ('T' in edge or 'B' in edge)):
                    continue
                gap = ((mx0 - sx.stop) if sx.stop <= mx0 else (sx.start - mx1)) \
                    if sidebleed else ((my0 - sy.stop) if sy.stop <= my0
                                       else (sy.start - my1))
                out.append(dict(atlas=atlas, anim=anim, i=i, edge=edge, area=area,
                                mainarea=int(areas[main - 1]), gap=int(gap),
                                box=[int(sx.start), int(sy.start),
                                     int(sx.stop - sx.start), int(sy.stop - sy.start)],
                                frame=f))
    return out


def contact(rows, out):
    """The flagged frames, magnified, with the offending blob boxed in red."""
    z, pad, lab, gut = 3, 8, 13, 150
    sheets = {a: np.array(Image.open(f'assets/{a}/sheet.png').convert('RGBA'))
              for a in {r['atlas'] for r in rows}}
    W = gut + max(r['frame']['w'] for r in rows) * z + pad * 2
    H = sum(r['frame']['h'] * z + pad + lab for r in rows)
    img = Image.new('RGBA', (W, H), (18, 18, 24, 255))
    dr = ImageDraw.Draw(img)
    y = 0
    for r in rows:
        f = r['frame']
        crop = Image.fromarray(sheets[r['atlas']][f['y']:f['y'] + f['h'],
                                                 f['x']:f['x'] + f['w']])
        big = crop.resize((f['w'] * z, f['h'] * z), Image.NEAREST)
        img.paste(big, (gut, y), big)
        bx, by, bw, bh = r['box']
        dr.rectangle([gut + bx * z - 1, y + by * z - 1,
                      gut + (bx + bw) * z, y + (by + bh) * z],
                     outline=(255, 60, 60, 255))
        dr.rectangle([gut - 1, y - 1, gut + f['w'] * z, y + f['h'] * z],
                     outline=(70, 70, 92, 255))
        # 'abared' and 'abared_abare' share their first five characters, so the tag has
        # to be the suffix, not a prefix -- labelling both "abare" made every finding
        # look like it came off the Abare Mode sheet.
        tag = 'ABARE' if r['atlas'].endswith('_abare') else 'base'
        dr.text((4, y + 4), f"{tag} {r['anim']}[{r['i']}]",
                fill=(255, 214, 120, 255))
        dr.text((4, y + 18), f"{r['edge']} {r['area']}px gap{r['gap']}",
                fill=(255, 120, 120, 255))
        y += f['h'] * z + pad + lab
    img.save(out)
    print(f'  -> {out}')


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--dump')
    ap.add_argument('--min-area', type=int, default=1)
    ap.add_argument('--max-area', type=int, default=10 ** 9)
    args = ap.parse_args()

    rows = []
    for a in ATLASES:
        r = [x for x in findings(a)
             if args.min_area <= x['area'] <= args.max_area]
        total = sum(len(v) for v in
                    json.load(open(f'assets/{a}/atlas.json',
                                   encoding='utf-8'))['anims'].values())
        print(f'{a}: {len(r)} edge fragments across {total} frames')
        for x in sorted(r, key=lambda x: -x['area']):
            print(f"   {x['anim']}[{x['i']}]  {x['edge']}  {x['area']}px "
                  f"({x['area'] * 100 // x['mainarea']}% of the pose)  gap {x['gap']}  "
                  f"box {x['box']}")
        rows += r
    if args.dump and rows:
        contact(sorted(rows, key=lambda x: -x['area']), args.dump)
    if not rows:
        print('no neighbour bleed on either sheet')


if __name__ == '__main__':
    main()
