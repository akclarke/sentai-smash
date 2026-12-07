#!/usr/bin/env python3
"""Rebuild the PegasusShiShiRed atlas from the two edited v1 sheets.

shishi red2.png (B) is the base -- ten rows, and the only one carrying a dedicated
Regulus meteor row instead of meteors baked into the poses. shishi red.png (A)
supplies the normals, which are the better draw of the two.

Neither sheet has a jump, fall or landing row, so this is a MERGE, not a rebuild:
anims with a new source are replaced, anims without one are carried over
pixel-for-pixel from the atlas already in assets/shishi.

Every frame is cut on content gaps, never on a column pitch -- the sheets were
hand-edited and the poses are no longer evenly spaced or equal width. The row
captions are painted out as chrome before slicing (lp_prep._strip_captions).
"""
import json
from pathlib import Path
from PIL import Image
import lp_seg

ROOT = Path(__file__).parent
A, B, GAP, TARGET_H = 'shishi_a', 'shishi_b', 4, 86.0

def a(r, *i): return [(A, r, k) for k in i]
def b(r, *i): return [(B, r, k) for k in i]

ROWMAP = {
 # locomotion -- neither sheet draws a cycle, so these are the stance poses that
 # read as motion when flipped. Replace the day a real walk/run is drawn.
 'idle':      b(0, 0,1,2),
 'walk':      b(0, 6,7,8,9),
 'run':       b(0, 4,5,10,11),
 # normals off sheet A
 'light1':    a(1, 0,1),
 'light2':    a(1, 2,3),
 'light3':    a(1, 4,5,6),
 'attack':    a(1, 7,8,9),
 'crouchatk': a(1, 10,11),
 'heavy':     a(2, 3,4,5),
 'nair':      a(2, 6,7),
 'fair':      a(2, 3,4),
 'bair':      a(1, 8,9),
 'uair':      a(2, 1,2),
 'dair':      a(3, 5,6),
 'blaster':   a(3, 7,8,9),
 # specials and supers off sheet B
 'crush':     b(4, 0,1,2),
 'crushe':    b(5, 0,1,2),
 'impact':    b(4, 4,5,6),
 'impacte':   b(5, 3,4,5),
 'crash':     b(7, 0,4,5),
 'pegasus':   b(8, 0,1,2,3,4),
 'block':     b(9, 2,3),
 'hurt':      b(9, 1,4),
 'taunt':     b(9, 0),
}
# the meteor row, classified by the hue of each core
FX = {
 'meteorred':   (B,6,0),  'meteorred2':(B,6,2),  'meteorred3':(B,6,5),
 'meteororange':(B,6,10), 'meteorgold':(B,6,6),
 'meteorgreen': (B,6,11), 'meteorgreen2':(B,6,12),
 'meteorblue':  (B,6,13),
 'meteorblack': (B,6,14), 'meteorwhite':(B,6,1),
 'meteor':      (B,6,0),                       # legacy name -> base red
 'reguorb':     (B,4,3),
 'reguorb2a':   (B,5,3),  'reguorb2b':(B,5,4),
 'crashburst':  (B,7,7),  'pegwing':  (B,8,5),
}
FPS = {'idle':6,'walk':10,'run':12,'light1':15,'light2':15,'light3':13,'attack':13,
 'crouchatk':11,'heavy':11,'nair':12,'fair':12,'bair':12,'uair':12,'dair':12,
 'blaster':12,'crush':12,'crushe':12,'impact':12,'impacte':12,'crash':10,'pegasus':10,
 'block':6,'hurt':8,'taunt':8}

def cut(sp): return lp_seg.cell(sp[0], sp[1], sp[2], gap=GAP)

def build():
    d = ROOT / 'assets/shishi'
    old = json.loads((d / 'atlas.json').read_text())
    old_img = Image.open(d / 'sheet.png').convert('RGBA')
    frames = {}
    for name, specs in ROWMAP.items():
        ims = []
        for sp in specs:
            im = cut(sp)
            if im is None: raise SystemExit('shishi/%s: empty %s' % (name, sp))
            ims.append(im)
        frames[name] = ims
    carried = []
    for name, fr in old['anims'].items():
        if name in frames: continue
        carried.append(name)
        frames[name] = [old_img.crop((f['x'], f['y'], f['x']+f['w'], f['y']+f['h'])) for f in fr]
    base_h = max(im.height for im in frames['idle'])
    PAD = 2
    rows = list(frames.items())
    W = max(sum(im.width + PAD for im in ims) for _, ims in rows) + PAD
    H = sum(max(im.height for im in ims) + PAD for _, ims in rows) + PAD
    sheet = Image.new('RGBA', (W, H), (0,0,0,0)); y = PAD; out = {}
    for name, ims in rows:
        x = PAD; fr = []
        for im in ims:
            sheet.paste(im, (x, y), im)
            fr.append({'x':x,'y':y,'w':im.width,'h':im.height}); x += im.width + PAD
        out[name] = fr; y += max(im.height for im in ims) + PAD
    fps = dict(old.get('fps', {})); fps.update(FPS)
    sheet.save(d / 'sheet.png')
    json.dump({'image':'sheet.png','scale':round(TARGET_H/base_h,4),'fps':fps,'anims':out},
              open(d / 'atlas.json','w'), indent=1)
    print('shishi %sx%s scale %.4f  %d anims  %d frames (idle %dpx)'
          % (sheet.size[0], sheet.size[1], TARGET_H/base_h, len(out),
             sum(len(v) for v in out.values()), base_h))
    print('   resliced :', ', '.join(sorted(ROWMAP)))
    print('   carried  :', ', '.join(sorted(carried)) or 'none')
    fxd = ROOT / 'assets/fx'
    for nm, sp in FX.items():
        im = cut(sp)
        if im is None: print('   !! fx', nm, 'EMPTY'); continue
        im.save(fxd / ('%s.png' % nm))
    print('   fx', len(FX), 'cells')

if __name__ == '__main__':
    build()
