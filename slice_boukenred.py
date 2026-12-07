#!/usr/bin/env python3
"""
BoukenRed-specific slicer.

Unlike magired_v1.png, this sheet has real baked-in chrome: a black label
sidebar (0 <= x < 93) and a black header band (0 <= y < 51). Confirmed
empirically (solid-black column/row scan, then cross-checked by measuring
content bleed at the row0/row1 seam under competing row-height hypotheses --
92.8px/16-rows left 26% of the seam still covered in character content,
123.75px/12-rows dropped that to under 4%). So: 12 rows x 16 cols, grid
origin (93, 51), cell size 58.1875 x 123.75.

Row 2 (ground normals) carries BOTH Boukenbo (cols 0-7) and Survi-Blade
(cols 8-15) content side by side -- confirmed by cropping each half and
inspecting directly, not assumed from the guide's row labels.

Revision note: same root-cause bug as MagiRed's slicer -- cell_image's
default open_size=2 lets faint anti-aliasing pixels bridge a character to
unrelated content elsewhere in the grown window, and the resulting sprawling
blob gets kept whole because its centroid still lands in the cell. Confirmed
on this sheet too (comparing returned frame size against the theoretical
window-size ceiling). Baseline here is open_size=3 with a modest window
(growx=growy=0.10 -- this sheet's cells are smaller and more tightly packed
than MagiRed's, so a MagiRed-sized window merges neighbours). That baseline
still left ~30 of the 78 cells this character actually uses pinned at the
window ceiling or empty; each got an individually-searched override,
verified against the same pinned/tiny criteria. Two cells (bcrouchatk's
originally-planned cols 14-15) returned nothing at any tested setting --
confirmed genuinely empty in the source art, not a parameter problem -- so
the rowmap uses col 12 instead (see rowmaps/boukenred.json).

Usage: python3 slice_boukenred.py refsheets/boukenred_v1.png
"""
import sys, os, json
import numpy as np
from PIL import Image
sys.path.insert(0, os.path.dirname(__file__))
from slice_grid import load, detect_bg, cell_image

NROWS, NCOLS = 12, 16
X0, Y0 = 93, 51
CW, CH = 58.1875, 123.75

OVERRIDES = {
    (0,0):  dict(open_size=8, growx=0.80, growy=0.80),
    (1,9):  dict(open_size=4, growx=0.45, growy=0.45),
    (1,10): dict(open_size=3, growx=0.35, growy=0.35),
    (1,11): dict(open_size=3, growx=0.30, growy=0.30),
    (2,6):  dict(open_size=6, growx=0.60, growy=0.60),
    (2,7):  dict(open_size=3, growx=0.60, growy=0.60),
    (2,8):  dict(open_size=3, growx=0.45, growy=0.45),
    (2,9):  dict(open_size=3, growx=0.80, growy=0.80),
    (2,11): dict(open_size=3, growx=0.45, growy=0.45),
    (2,12): dict(open_size=3, growx=0.20, growy=0.20),   # bcrouchatk substitute
    (3,1):  dict(open_size=3, growx=0.35, growy=0.35),
    (3,2):  dict(open_size=3, growx=0.35, growy=0.35),
    (3,3):  dict(open_size=5, growx=0.25, growy=0.25),
    (3,4):  dict(open_size=3, growx=0.35, growy=0.35),
    (4,0):  dict(open_size=6, growx=0.25, growy=0.25),
    (4,1):  dict(open_size=3, growx=0.45, growy=0.45),
    (4,2):  dict(open_size=3, growx=0.45, growy=0.45),
    (4,3):  dict(open_size=3, growx=0.80, growy=0.80),
    (4,5):  dict(open_size=3, growx=0.45, growy=0.45),
    (4,6):  dict(open_size=8, growx=0.60, growy=0.60),
    (5,0):  dict(open_size=6, growx=0.25, growy=0.25),
    (5,1):  dict(open_size=3, growx=0.35, growy=0.35),
    (5,2):  dict(open_size=3, growx=0.35, growy=0.35),
    (5,5):  dict(open_size=3, growx=0.35, growy=0.35),
    (5,7):  dict(open_size=4, growx=0.35, growy=0.35),
    (6,0):  dict(open_size=6, growx=0.45, growy=0.45),
    (6,1):  dict(open_size=3, growx=0.35, growy=0.35),
    (7,0):  dict(open_size=8, growx=0.60, growy=0.60),
    (8,0):  dict(open_size=8, growx=0.60, growy=0.60),
    (9,11): dict(open_size=4, growx=0.35, growy=0.35),
    (10,4): dict(open_size=3, growx=0.45, growy=0.45),
    (10,5): dict(open_size=3, growx=0.45, growy=0.45),
    (10,7): dict(open_size=4, growx=0.20, growy=0.20),
    (10,8): dict(open_size=3, growx=0.30, growy=0.30),
    (0,9):  dict(open_size=3, growx=0.25, growy=0.25),
    (0,10): dict(open_size=3, growx=0.25, growy=0.25),
    (0,11): dict(open_size=3, growx=0.25, growy=0.25),
    (0,12): dict(open_size=3, growx=0.25, growy=0.25),
    (0,13): dict(open_size=3, growx=0.25, growy=0.25),
    (0,14): dict(open_size=3, growx=0.35, growy=0.35),
    (1,3):  dict(open_size=3, growx=0.25, growy=0.25),
    (1,4):  dict(open_size=3, growx=0.25, growy=0.25),
    (1,7):  dict(open_size=3, growx=0.25, growy=0.25),
    (1,8):  dict(open_size=3, growx=0.25, growy=0.25),
    (2,1):  dict(open_size=3, growx=0.25, growy=0.25),
    (2,2):  dict(open_size=3, growx=0.25, growy=0.25),
    (2,3):  dict(open_size=3, growx=0.25, growy=0.25),
    (2,10): dict(open_size=3, growx=0.25, growy=0.25),
    (3,0):  dict(open_size=3, growx=0.25, growy=0.25),
    (4,4):  dict(open_size=3, growx=0.25, growy=0.25),
    (4,7):  dict(open_size=3, growx=0.25, growy=0.25),
    (4,9):  dict(open_size=3, growx=0.25, growy=0.25),
    (5,3):  dict(open_size=3, growx=0.35, growy=0.35),
    (5,4):  dict(open_size=3, growx=0.25, growy=0.25),
    (5,6):  dict(open_size=4, growx=0.25, growy=0.25),
    (6,10): dict(open_size=3, growx=0.35, growy=0.35),
    (7,1):  dict(open_size=3, growx=0.25, growy=0.25),
    (8,1):  dict(open_size=4, growx=0.25, growy=0.25),
    (9,8):  dict(open_size=4, growx=0.25, growy=0.25),
    (9,9):  dict(open_size=4, growx=0.25, growy=0.25),
}

class Sheet:
    def __init__(self, path):
        self.a, self.lum = load(path)
        self.bg = tuple(detect_bg(np.array(Image.open(path).convert('RGB')).astype(int)))

    def cell(self, r, c):
        x0, x1 = int(round(X0 + c * CW)), int(round(X0 + (c + 1) * CW))
        y0, y1 = int(round(Y0 + r * CH)), int(round(Y0 + (r + 1) * CH))
        kwargs = dict(bounds=(0, 1024), bg=self.bg, open_size=3, growx=0.10, growy=0.10)
        kwargs.update(OVERRIDES.get((r, c), {}))
        return cell_image(self.a, self.lum, x0, y0, x1, y1, **kwargs)

def pack_atlas(sheet, rowmap_path, out_dir, target_h=86.0, hold_last=()):
    rowmap = json.load(open(rowmap_path))
    anims, PAD = {}, 2
    packed = []
    for name, cells in rowmap['anims'].items():
        ims = []
        for r, c in cells:
            im = sheet.cell(r, c)
            if im is None:
                raise SystemExit(f'{name}: cell r{r}c{c} is empty')
            ims.append(im)
        packed.append((name, ims))
    W = max(sum(i.width + PAD for i in ims) for _, ims in packed) + PAD
    H = sum(max(i.height for i in ims) + PAD for _, ims in packed) + PAD
    out = Image.new('RGBA', (W, H), (0, 0, 0, 0)); y = PAD
    for name, ims in packed:
        x, fr = PAD, []
        for im in ims:
            out.paste(im, (x, y), im)
            fr.append({'x': x, 'y': y, 'w': im.width, 'h': im.height}); x += im.width + PAD
        anims[name] = fr; y += max(i.height for i in ims) + PAD
    os.makedirs(out_dir, exist_ok=True)
    out.save(f'{out_dir}/sheet.png')
    tall = max(f['h'] for f in anims['idle'])
    data = {'image': 'sheet.png', 'scale': round(target_h / tall, 4),
            'fps': rowmap.get('fps', {}), 'anims': anims,
            'holdLast': list(hold_last), 'animScale': {}}
    json.dump(data, open(f'{out_dir}/atlas.json', 'w'), indent=1)
    print(f'wrote {out_dir}/sheet.png {out.size} | {len(anims)} anims | '
          f'{sum(len(v) for v in anims.values())} frames | scale {round(target_h/tall,4)}')

def dump_fx(sheet, picks, out_dir):
    os.makedirs(out_dir, exist_ok=True)
    for name, (r, c) in picks.items():
        im = sheet.cell(r, c)
        if im is None:
            raise SystemExit(f'fx {name}: cell r{r}c{c} is empty')
        im.save(f'{out_dir}/{name}.png')
        print(f'wrote {out_dir}/{name}.png {im.size}  (from r{r}c{c})')

if __name__ == '__main__':
    src = sys.argv[1] if len(sys.argv) > 1 else 'refsheets/boukenred_v1.png'
    sheet = Sheet(src)

    pack_atlas(sheet, 'rowmaps/boukenred.json', 'assets/boukenred',
               hold_last=['jumpstart', 'jumpfall', 'landing', 'block',
                          'castneutral', 'castside', 'staffvault', 'castdown'])

    dump_fx(sheet, {
        'brjavelin':      (6, 10),
        'brdrill':        (9, 11),
        'brtool_bo':      (10, 4),
        'brtool_javelin': (10, 5),
        'brtool_blade':   (10, 7),
        'brtool_accel':   (10, 8),
    }, 'assets/fx')
