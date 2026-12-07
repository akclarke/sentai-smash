#!/usr/bin/env python3
"""
The original three characters' slices kept only lying-flat hurt poses, so every hit
snapped them horizontal instantly. Their sheets share one template: the HURT row is
stagger -> tumble -> tumble -> lying. This appends the first three to each packed
atlas and repoints the hurt anim (add_glide.py pattern: append a row, never move
existing frames). Idempotent per atlas via the hurtFixed flag.
"""
import json
from pathlib import Path
import numpy as np
from PIL import Image
from scipy import ndimage

ROOT = Path(__file__).parent
# per-sheet backdrop threshold: gozyu's checkered maroon runs brighter than the others'
JOBS = {
    'ryusoul': ('ChatGPT Image Jul 13, 2026, 03_30_24 AM.png', 26,
                [(40, 692, 102, 754), (106, 692, 184, 754), (186, 692, 264, 754)]),
    'boon':    ('ChatGPT Image Jul 13, 2026, 03_30_31 AM.png', 26,
                [(30, 692, 96, 754), (109, 692, 172, 754), (180, 692, 251, 754)]),
    'gozyu':   ('ChatGPT Image Jul 13, 2026, 03_30_38 AM.png', 42,
                [(30, 692, 98, 754), (113, 692, 186, 754), (201, 692, 277, 754)]),
}


def lum(a):
    return 0.299 * a[..., 0] + 0.587 * a[..., 1] + 0.114 * a[..., 2]


def key_solid(im, dark):
    a = np.array(im.convert('RGB')).astype(int)
    lab, _ = ndimage.label(lum(a) < dark)
    border = set(lab[0, :]) | set(lab[-1, :]) | set(lab[:, 0]) | set(lab[:, -1])
    border.discard(0)
    fg = ndimage.binary_fill_holes(~np.isin(lab, list(border)))
    return Image.fromarray(np.dstack([a, np.where(fg, 255, 0)]).astype(np.uint8), 'RGBA')


for cid, (srcname, DARK, FRAMES) in JOBS.items():
    D = ROOT / f'assets/{cid}'
    SRC = ROOT / srcname
    atlas = json.loads((D / 'atlas.json').read_text())
    sheet = Image.open(D / 'sheet.png').convert('RGBA')

    if atlas.get('hurtFixed'):                      # already appended: rebuild from the clean top
        top = min(f['y'] for f in atlas['anims']['hurt'])
        sheet = sheet.crop((0, 0, sheet.width, top))

    src = Image.open(SRC).convert('RGB')
    cut = []
    for x0, y0, x1, y1 in FRAMES:
        im = key_solid(src.crop((x0 - 1, y0 - 1, x1 + 1, y1 + 1)), DARK)
        im = im.crop(im.getbbox())
        cut.append(im)

    pad = 2
    row_h = max(im.height for im in cut) + pad
    out = Image.new('RGBA', (max(sheet.width, sum(im.width + pad for im in cut) + pad),
                             sheet.height + row_h + pad), (0, 0, 0, 0))
    out.alpha_composite(sheet, (0, 0))
    cx, cy = pad, sheet.height + pad
    atlas['anims']['hurt'] = []
    for im in cut:
        out.alpha_composite(im, (cx, cy))
        atlas['anims']['hurt'].append({'x': cx, 'y': cy, 'w': im.width, 'h': im.height})
        cx += im.width + pad

    atlas.setdefault('animScale', {})['hurt'] = 1.0   # same drawing scale as the rest of the row art
    atlas.setdefault('fps', {})['hurt'] = 8
    atlas['hurtFixed'] = True

        # trim only unused BOTTOM space -- a full getbbox() crop would shave the transparent
    # 2px padding margins and shift every recorded frame coordinate off its pixels
    bb = out.getbbox()
    out.crop((0, 0, out.width, bb[3] if bb else out.height)).save(D / 'sheet.png')
    (D / 'atlas.json').write_text(json.dumps(atlas, indent=1))
    print(cid, 'hurt frames:', [(f['w'], f['h']) for f in atlas['anims']['hurt']])
