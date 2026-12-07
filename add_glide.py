#!/usr/bin/env python3
"""
Append a 'glide' animation to Mega Red's atlas from the sheet's CYBERSLIDER (GLIDER)
FRAMES panel -- LAUNCH and GLIDE, him riding the board with the jets underneath.

This edits the packed atlas in place (new row under the existing content) instead of
re-running slice_new.py, so none of the frames already in the game can shift. Safe to
re-run: it rebuilds from the pristine pre-glide sheet if one was already appended.
"""
import json
from pathlib import Path
import numpy as np
from PIL import Image
from scipy import ndimage

ROOT = Path(__file__).parent
D = ROOT / 'assets/mega'

FRAMES = [(1245, 690, 1300, 772),   # LAUNCH: upright on the board, jets blasting
          (1298, 692, 1368, 760)]   # GLIDE: leaning into the ride
DARK = 28


def lum(a):
    return 0.299 * a[..., 0] + 0.587 * a[..., 1] + 0.114 * a[..., 2]


def key_solid(im, dark):
    a = np.array(im.convert('RGB')).astype(int)
    lab, _ = ndimage.label(lum(a) < dark)
    b = set(lab[0, :]) | set(lab[-1, :]) | set(lab[:, 0]) | set(lab[:, -1])
    b.discard(0)
    fg = ndimage.binary_fill_holes(~np.isin(lab, list(b)))
    return Image.fromarray(np.dstack([a, np.where(fg, 255, 0)]).astype(np.uint8), 'RGBA')


atlas = json.loads((D / 'atlas.json').read_text())
sheet = Image.open(D / 'sheet.png').convert('RGBA')

# idempotence: strip any previously appended glide row before re-appending
if 'glide' in atlas['anims']:
    top = min(f['y'] for f in atlas['anims']['glide'])
    sheet = sheet.crop((0, 0, sheet.width, top))
    del atlas['anims']['glide']

src = Image.open(ROOT / 'refsheets/megared.png').convert('RGB')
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
atlas['anims']['glide'] = []
for im in cut:
    out.alpha_composite(im, (cx, cy))
    atlas['anims']['glide'].append({'x': cx, 'y': cy, 'w': im.width, 'h': im.height})
    cx += im.width + pad

# The board + jets legitimately extend past his body, so the glide frame draws taller
# than idle on purpose: target ~1.35x his normal height, rider on top, board below.
base_h = 86.0 / atlas['scale']
tall = max(im.height for im in cut)
atlas.setdefault('animScale', {})['glide'] = round((base_h * 1.35) / tall, 3)
atlas.setdefault('fps', {})['glide'] = 4

# trim only unused BOTTOM space -- a full getbbox() crop would shave the transparent
# 2px padding margins and shift every recorded frame coordinate off its pixels
bb = out.getbbox()
out.crop((0, 0, out.width, bb[3] if bb else out.height)).save(D / 'sheet.png')
(D / 'atlas.json').write_text(json.dumps(atlas, indent=1))
print('glide frames:', [(f['w'], f['h']) for f in atlas['anims']['glide']],
      'animScale', atlas['animScale']['glide'])
