#!/usr/bin/env python3
"""Build the LupinRed and Patren1gou atlases from their reference sheets.

Lupin comes off lupin_a (lupinred.png) -- the doc-spec sheet: dark navy suit,
red panelling, half-cape, boost-slot icon row. lupin_b (lupin-red.png) is a
solid-red repaint that contradicts the costume spec, so it is reference only.
Patren comes off patren_b (patren-1-1.png), the cleaner of the two doc-spec
passes, with patren_a filling any cell patren_b left empty.
"""
import json, sys
from pathlib import Path
from PIL import Image
import lp_cells

ROOT = Path(__file__).parent
TARGET_H = 86.0

LUPIN = {
 'idle':      [(0,0),(0,1),(0,2),(0,3),(0,4)],
 'walk':      [(0,5),(0,6),(0,7)],
 'run':       [(0,9),(0,10),(0,11),(0,12),(0,13)],
 'jumpstart': [(1,0),(1,2)],
 'jump':      [(1,3),(1,4)],
 'jumpapex':  [(1,5),(1,6)],
 'jumpfall':  [(1,7),(1,9)],
 'landing':   [(1,11),(1,12),(1,13)],
 'light1':    [(2,0),(2,1)],
 'light2':    [(2,2),(2,3)],
 'light3':    [(2,4),(2,5),(2,6)],
 'attack':    [(2,7),(2,8),(2,9)],
 'crouchatk': [(2,12),(2,14)],
 'heavy':     [(3,0),(3,2),(3,4),(3,6),(3,8)],
 'slash':     [(4,0),(4,2),(4,4),(4,6),(4,8)],
 'nair':      [(5,0),(5,1)],
 'fair':      [(5,2),(5,5)],
 'bair':      [(5,7),(5,8)],
 'uair':      [(5,4),(5,5)],
 'dair':      [(5,10),(5,11)],
 'block':     [(6,0),(6,2)],
 'hurt':      [(6,3),(6,5),(6,6)],
 'hurtheavy': [(6,6),(6,7),(6,8)],
 'scissors':  [(7,0),(7,2),(7,3),(7,5)],
 'arrow':     [(8,0),(8,2),(8,3),(8,5),(8,6),(8,7)],
 'replica':   [(9,0),(9,1),(9,2),(9,4),(9,6)],
 'cyclone':   [(10,0),(10,2),(10,3),(10,4),(10,5),(10,6)],
 'grab':      [(11,0),(11,1),(11,2)],
 'itadaki':   [(11,9),(11,11),(11,12),(11,13),(11,14)],
}
LUPIN_FX = {
 'lupboom1':(7,9), 'lupboom2':(7,10), 'lupboom3':(7,11), 'lupboom4':(7,12),
 'luparrow':(8,11), 'luparrow2':(8,13), 'luparrow3':(8,15),
 'lupclone1':(9,7), 'lupclone2':(9,10), 'lupclone3':(9,11),
 'lupcyc1':(10,8), 'lupcyc2':(10,9), 'lupcyc3':(10,11),
 'lupsword':(12,0), 'lupchanger':(12,3), 'lupbow':(12,5),
 'lupshield':(12,6), 'lupblade':(12,8), 'lupmagnum':(12,9),
 'lupslot0':(12,13), 'lupslot1':(12,14), 'lupslot2':(12,15),
}
LUPIN_FPS = {'idle':6,'walk':10,'run':12,'jumpstart':10,'jump':6,'jumpapex':4,'jumpfall':6,
 'landing':10,'light1':16,'light2':16,'light3':14,'attack':14,'crouchatk':12,'heavy':12,
 'slash':12,'nair':12,'fair':12,'bair':12,'uair':12,'dair':12,'block':6,'hurt':8,
 'hurtheavy':6,'scissors':13,'arrow':12,'replica':14,'cyclone':13,'grab':12,'itadaki':9}

PATREN = {
 'idle':      [(0,0),(0,1),(0,2),(0,3),(0,4)],
 'walk':      [(0,5),(0,6),(0,7),(0,8),(0,9)],
 'run':       [(0,10),(0,11),(0,12),(0,13),(0,14),(0,15)],
 'jumpstart': [(1,0),(1,2)],
 'jump':      [(1,3),(1,4)],
 'jumpapex':  [(1,4),(1,5)],
 'jumpfall':  [(1,6),(1,7)],
 'landing':   [(1,8),(1,10),(1,11)],
 'light1':    [(2,0),(2,2)],
 'light2':    [(2,3),(2,4)],
 'light3':    [(2,5),(2,6),(2,8)],
 'attack':    [(2,10),(2,12),(2,14)],
 'crouchatk': [(2,14),(2,15)],
 'heavy':     [(3,0),(3,2),(3,3),(3,4)],
 'slash':     [(3,6),(3,8),(3,10),(3,12)],
 'nair':      [(4,0),(4,2)],
 'fair':      [(4,4),(4,6)],
 'bair':      [(4,11),(4,12)],
 'uair':      [(4,8),(4,10)],
 'dair':      [(4,13),(4,14)],
 'block':     [(5,0),(5,1)],
 'hurt':      [(5,3),(5,4),(5,5)],
 'hurtheavy': [(5,6),(5,7),(5,8)],
 'biker':     [(6,0),(6,1),(6,2),(6,3),(6,4),(6,5),(6,6)],
 'splash':    [(7,0),(7,1),(7,3),(7,4),(7,5),(7,6)],
 'lockup':    [(8,0),(8,1),(8,2),(8,4),(8,5),(8,6)],
 'crane':     [(9,0),(9,1),(9,2),(9,3)],
 'grab':      [(2,0),(10,10),(10,11)],
 'ichigeki':  [(2,0),(10,10),(10,11)],
}
PATREN_FX = {
 'patwheel1':(6,8), 'patwheel2':(6,9), 'patwheel3':(6,10), 'patwheel4':(6,13),
 'patfoam1':(7,7), 'patfoam2':(7,9), 'patfoam3':(7,11), 'patfoam4':(7,13),
 'patlock1':(8,9), 'patlock2':(8,10), 'patlock3':(8,11), 'patlock4':(8,13),
 'pathook1':(9,5), 'pathook2':(9,8), 'pathook3':(9,11), 'pathook4':(9,13),
 'patbadge':(10,13), 'patblast':(10,12), 'patblast2':(10,14),
 'patmegabo':(11,0), 'patmegaphone':(11,2), 'patchanger':(11,3),
 'patbuster':(11,4), 'patcrane':(11,5),
 'patslot0':(11,10), 'patslot1':(11,12), 'patslot2':(11,14),
}
PATREN_FPS = {'idle':6,'walk':10,'run':12,'jumpstart':10,'jump':6,'jumpapex':4,'jumpfall':6,
 'landing':10,'light1':15,'light2':15,'light3':13,'attack':13,'crouchatk':11,'heavy':11,
 'slash':11,'nair':12,'fair':12,'bair':12,'uair':12,'dair':12,'block':6,'hurt':8,
 'hurtheavy':6,'biker':12,'splash':12,'lockup':13,'crane':12,'grab':11,'ichigeki':10}

JOBS = {
 'lupin':  dict(src='lupin_a',  alt=None,       rowmap=LUPIN,  fx=LUPIN_FX,  fps=LUPIN_FPS),
 'patren': dict(src='patren_b', alt='patren_a', rowmap=PATREN, fx=PATREN_FX, fps=PATREN_FPS),
}

def grab(job, r, c, solo=False):
    im = lp_cells.cell(job['src'], r, c)
    if im is None and job['alt']:
        im = lp_cells.cell(job['alt'], r, c)
    return im

def build(cid):
    job = JOBS[cid]
    anims = {}
    for name, cells in job['rowmap'].items():
        ims = []
        for (r, c) in cells:
            im = grab(job, r, c)
            if im is None:
                raise SystemExit('%s/%s: empty cell r%d c%d' % (cid, name, r, c))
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
    d = ROOT / 'assets' / cid; d.mkdir(parents=True, exist_ok=True)
    sheet.save(d / 'sheet.png')
    json.dump({'image': 'sheet.png', 'scale': round(TARGET_H / base_h, 4),
               'fps': job['fps'], 'anims': out}, open(d / 'atlas.json', 'w'), indent=1)
    print('%-7s atlas %sx%s  scale %.4f  %d anims  %d frames'
          % (cid, sheet.size[0], sheet.size[1], TARGET_H / base_h, len(out),
             sum(len(v) for v in out.values())))
    fxd = ROOT / 'assets/fx'; fxd.mkdir(parents=True, exist_ok=True)
    for nm, (r, c) in job['fx'].items():
        im = grab(job, r, c, solo=True) or grab(job, r, c)
        if im is None:
            print('   !! fx', nm, 'EMPTY'); continue
        im.save(fxd / ('%s.png' % nm))
    print('        fx', len(job['fx']), 'cells')

if __name__ == '__main__':
    for cid in (sys.argv[1:] or ['lupin', 'patren']):
        build(cid)
