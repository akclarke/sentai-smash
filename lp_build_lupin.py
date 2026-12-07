#!/usr/bin/env python3
"""Build the LupinRed atlas from BOTH v1 sheets.

Sheet B (lupin-red-1.png) is the base -- 62px figures, fifteen labelled rows.
Sheet A (lupin-red.png) draws at 78px, so anything taken from it is downscaled
by 62/78 = 0.795 with nearest-neighbour before it is packed. Nearest is the right
filter here even at a non-integer ratio: it drops whole source pixels rather than
inventing blended colours, which keeps the palette flat for the skin swaps.

From A: the Magic Hand claw (row 10) and the Dial Fighter plane (row 6).
A's row 5 was asked for as the hurt source, but its grey training dummy overlaps
Lupin's own silhouette in nine of eleven poses -- they segment as one blob, so a
colour filter cannot separate them. Hurt therefore stays on B's dedicated row 14
until someone repaints that row.

Row 10 on A has no gaps to segment: the claw's shaft physically joins each pose
to the next, so those four frames come out of explicit pixel windows.
"""
import json, sys
from pathlib import Path
from PIL import Image
import lp_seg

ROOT = Path(__file__).parent
TARGET_H = 86.0
A, B = 'lupin_b', 'lupin_c'
A_SCALE = 0.795

def a_frame(im):
    if im is None: return None
    w = max(1, int(round(im.width * A_SCALE)))
    h = max(1, int(round(im.height * A_SCALE)))
    return im.resize((w, h), Image.NEAREST)

MAGIC_HAND_WINDOWS = [(120, 212), (223, 314), (312, 430), (430, 545)]
PLANE = [7, 8, 10]

# This map was authored against the segmenter's old behaviour, where a run far
# wider than the row median was always split at its emptiest column. That default
# is now off, because it destroys hand-edited sheets like ShiShi's -- but Lupin's
# indices assume it, so the Lupin build asks for it explicitly.
SPLIT = dict(split_wide=True)

def get(spec):
    kind = spec[0]
    if kind == 'b':  return lp_seg.cell(B, spec[1], spec[2], **SPLIT)
    if kind == 'aw': return a_frame(lp_seg.cell_win(A, spec[1], spec[2], spec[3]))
    if kind == 'a':  return a_frame(lp_seg.cell(A, spec[1], spec[2], **SPLIT))
    raise ValueError(kind)

def b(r, *idx): return [('b', r, i) for i in idx]

ROWMAP = {
 'idle':      b(0, 0,1,2,3,4,5),
 'walk':      b(1, 0,2,4,6,8,10),
 'run':       b(2, 0,1,2,3,4,5),
 'jumpstart': b(3, 0,1),
 'jump':      b(3, 2,3),
 'jumpapex':  b(3, 4,5),
 'jumpfall':  b(3, 7,8),
 'landing':   b(3, 9,10,11),
 'light1':    b(4, 0,1),
 'light2':    b(4, 2,3),
 'light3':    b(4, 4,5,6),
 'attack':    b(4, 8,9,12),
 'crouchatk': b(4, 10,11),
 # neutral heavy -- GUN MODE braced shot, and what launches the Dial Fighter
 'heavy':     b(6, 0,2,4,6,7),
 # down heavy -- SWORD MODE sweeps
 'slash':     b(5, 0,2,4,6,8),
 'nair':      b(3, 4,5),
 'fair':      b(5, 3,4),
 'bair':      b(5, 8,9),
 'uair':      b(5, 5,6),
 'dair':      b(3, 7,8),
 'block':     b(9, 0,1),
 'hurt':      b(14, 0,1,3),
 'hurtheavy': b(14, 4,5,6),
 'scissors':  b(10, 0,1,2,9),
 'arrow':     b(8, 0,1,2,3,4,5),
 # ground-only down special
 'rise':      b(11, 0,1,2,3,4),
 # air recovery on up+X
 'cyclone':   b(12, 0,1,3,4,5,6),
 # R-SHIFT part one: the Magic Hand claw, off sheet A
 'grab':      [('aw', 10, w0, w1) for (w0, w1) in MAGIC_HAND_WINDOWS],
 # R-SHIFT: the THIEF DASH -- sheet row 14. 0 is the crouched start, 1-6 the
 # dash proper with its speed trails, which is the seizing strike itself now.
 'dash':      b(13, 0,1,2,3,4,5,6),
 'itadaki':   b(6, 0,2,4,6,7),
}
FX = {
 'lupplane1': ('a', 6, PLANE[0]), 'lupplane2': ('a', 6, PLANE[1]), 'lupplane3': ('a', 6, PLANE[2]),
 'lupshot':   ('a', 6, 6),
 'lupboom1':  ('b', 10, 3), 'lupboom2': ('b', 10, 4), 'lupboom3': ('b', 10, 5), 'lupboom4': ('b', 10, 7),
 'luparrow':  ('b', 8, 7),  'luparrow2': ('b', 8, 8), 'luparrow3': ('b', 8, 9),
 'lupclone1': ('b', 11, 5), 'lupclone2': ('b', 11, 6), 'lupclone3': ('b', 11, 7),
 'lupcyc1':   ('b', 12, 6), 'lupcyc2': ('b', 12, 7), 'lupcyc3': ('b', 12, 8),
 # the Lupinranger V is the mark a stolen fighter wears
 'lupmark':   ('b', 7, 5), 'lupsword': ('b', 7, 6), 'lupchanger': ('b', 7, 5),
 'lupbow':    ('b', 8, 7), 'lupshield': ('b', 9, 4), 'lupblade': ('b', 10, 3),
 'lupmagnum': ('b', 7, 8),
}
FPS = {'idle':6,'walk':10,'run':12,'jumpstart':10,'jump':6,'jumpapex':4,'jumpfall':6,
 'landing':10,'light1':16,'light2':16,'light3':14,'attack':14,'crouchatk':12,'heavy':12,
 'slash':12,'nair':12,'fair':12,'bair':12,'uair':12,'dair':12,'block':6,'hurt':8,
 'hurtheavy':6,'scissors':13,'arrow':12,'rise':14,'cyclone':13,'grab':11,'dash':14,'itadaki':9}

def build():
    anims = {}
    for name, specs in ROWMAP.items():
        ims = []
        for sp in specs:
            im = get(sp)
            if im is None: raise SystemExit('lupin/%s: empty %s' % (name, sp))
            ims.append(im)
        anims[name] = ims
    base_h = max(im.height for im in anims['idle'])
    PAD = 2
    rows = list(anims.items())
    W = max(sum(im.width + PAD for im in ims) for _, ims in rows) + PAD
    H = sum(max(im.height for im in ims) + PAD for _, ims in rows) + PAD
    sheet = Image.new('RGBA', (W, H), (0, 0, 0, 0)); y = PAD; out = {}
    for name, ims in rows:
        x = PAD; fr = []
        for im in ims:
            sheet.paste(im, (x, y), im)
            fr.append({'x': x, 'y': y, 'w': im.width, 'h': im.height})
            x += im.width + PAD
        out[name] = fr; y += max(im.height for im in ims) + PAD
    d = ROOT / 'assets/lupin'; d.mkdir(parents=True, exist_ok=True)
    sheet.save(d / 'sheet.png')
    json.dump({'image': 'sheet.png', 'scale': round(TARGET_H / base_h, 4),
               'fps': FPS, 'anims': out}, open(d / 'atlas.json', 'w'), indent=1)
    print('lupin atlas %sx%s  scale %.4f  %d anims  %d frames  (idle %dpx)'
          % (sheet.size[0], sheet.size[1], TARGET_H / base_h, len(out),
             sum(len(v) for v in out.values()), base_h))
    fxd = ROOT / 'assets/fx'; fxd.mkdir(parents=True, exist_ok=True)
    for nm, sp in FX.items():
        im = get(sp)
        if im is None: print('   !! fx', nm, 'EMPTY'); continue
        im.save(fxd / ('%s.png' % nm))
    print('        fx', len(FX), 'cells')

if __name__ == '__main__':
    build()
