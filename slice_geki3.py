#!/usr/bin/env python3
"""GekiViolet resplice, round 2.

Fixes per Ash's notes:
  * WHOLE-FIGURE capture: figures are connected components pulled from the full row
    strip, so a pose wider than its 65px grid cell is never truncated, and a
    neighbour's arm can never bleed in. A component belongs to the cell whose centre
    is nearest its centroid; a component spanning two centres is split at the alpha
    valley between them.
  * Arc cells are NOT animation frames. Pure-energy cells become overlay FX sprites
    (drawn over the figure during active frames); figure cells stay clean.
"""
import json
from pathlib import Path
import numpy as np
from PIL import Image
from scipy import ndimage

ROOT = Path('/home/claude/work/zip/sentai-smash')
SRC = Image.open('/home/claude/work/geki_new.png').convert('RGB')
TARGET_H = 86.0
CENTERS = [160, 226, 292, 358, 423, 489, 554, 619, 684, 749, 814, 880, 945, 1011, 1076, 1142]
PITCH = 65.5
BANDS = [(31,86),(101,155),(176,224),(243,297),(319,367),(384,437),(459,507),
         (526,576),(596,646),(663,713),(739,784),(804,854),(874,926),(945,995)]

def lum(a): return 0.299*a[...,0]+0.587*a[...,1]+0.114*a[...,2]

def key_strip_solid(r, dark=20):
    y0, y1 = BANDS[r]
    a = np.array(SRC.crop((126, y0, 1177, y1)).convert('RGB')).astype(int)
    lab, _ = ndimage.label(lum(a) < dark)
    b = set(lab[0,:]) | set(lab[-1,:]) | set(lab[:,0]) | set(lab[:,-1]); b.discard(0)
    fg = ndimage.binary_fill_holes(~np.isin(lab, list(b)))
    return np.dstack([a, np.where(fg, 255, 0)]).astype(np.uint8)

def key_strip_glow(r, lo=14, hi=110):
    y0, y1 = BANDS[r]
    a = np.array(SRC.crop((126, y0, 1177, y1)).convert('RGB')).astype(int)
    al = np.clip((lum(a)-lo)/(hi-lo), 0, 1)*255
    return np.dstack([a, al]).astype(np.uint8)

def grab(strip, col, min_h=24):
    """Whole-figure crop for the figure whose mass sits nearest CENTERS[col]."""
    cx = CENTERS[col] - 126
    alpha = strip[...,3] > 30
    d = ndimage.binary_dilation(alpha, iterations=3)
    lab, n = ndimage.label(d)
    best, bd = None, 1e9
    for j in range(1, n+1):
        m = (lab == j) & alpha
        if m.sum() < 90: continue
        xs = np.where(m.any(axis=0))[0]
        cen = xs.mean()
        dd = abs(cen - cx)
        if dd < bd: bd, best = dd, j
    assert best is not None and bd < PITCH*0.75, f'col {col}: nothing near centre (d={bd:.0f})'
    m = (lab == best) & alpha
    xs = np.where(m.any(axis=0))[0]
    # a component straddling two centres = two touching figures: split at the valley
    if xs.max()-xs.min() > PITCH*1.3:
        colmass = m.sum(axis=0).astype(float)
        lo_, hi_ = int(max(xs.min()+6, cx-PITCH*0.75)), int(min(xs.max()-6, cx+PITCH*0.75))
        window = np.ones_like(colmass, bool); window[:lo_] = False; window[hi_:] = False
        m = m & window[None, :]
    a = strip.copy(); a[...,3] = np.where(m, a[...,3], 0)
    ys, xs = np.where(m)
    assert len(ys) and (ys.max()-ys.min()+1) >= min_h, f'col {col}: fragment {0 if not len(ys) else ys.max()-ys.min()+1}px'
    im = Image.fromarray(a, 'RGBA').crop((xs.min(), ys.min(), xs.max()+1, ys.max()+1))
    return im

def grab_glow(r, col, pad=6):
    """Energy art: local window around the cell, brightness-keyed, no component games."""
    strip = key_strip_glow(r)
    cx = CENTERS[col] - 126
    x0, x1 = int(max(0, cx-PITCH/2-pad)), int(min(strip.shape[1], cx+PITCH/2+pad))
    a = strip[:, x0:x1]
    ys, xs = np.where(a[...,3] > 30)
    assert len(ys), f'glow r{r}c{col} empty'
    return Image.fromarray(a, 'RGBA').crop((xs.min(), ys.min(), xs.max()+1, ys.max()+1))

# ---------------- figure animations (clean figures only, no arc cells) ----------------
ANIMS = {
    'idle':      (0, [0,1,2,3,4,5]),
    'walk':      (0, [8,9,10,11]),
    'run':       (0, [12,13,14,15]),
    'jumpstart': (1, [1,2,3]),
    'jumpapex':  (1, [5,6]),
    'jumpfall':  (1, [8,9,10]),
    'landing':   (1, [11,12,13]),
    'block':     (4, [0,1]),
    'hurt':      (10, [0,1,3,4]),
    'hurtheavy': (10, [5,6,7]),
    'light1':    (3, [0,1]),
    'light2':    (3, [2,3]),
    'light3':    (3, [4,5]),
    'finisher':  (3, [9,10,11]),      # windup -> swing; the arc rides on top now
    'crouchatk': (3, [6,7]),
    'nair':      (2, [0,1]),
    'fair':      (2, [4,5]),
    'bair':      (2, [9,10]),
    'uair':      (2, [6]),            # the spin arc is the overlay
    'dair':      (2, [13]),           # tucked dive pose; the glow ball is baked into 14-15 art
    'howlfire':  (6, [0,1,2,3]),
    'feralrush': (7, [5,6,7,8]),
    'packcast':  (8, [0,1]),
    'pounce':    (8, [11,12]),        # the leap he makes when a wolf connects
    'ascent':    (5, [1,2,3]),
    'jump':      (1, [5,6]),
    'attack':    (3, [0,1]),
    'heavy':     (3, [9,10,11]),
}
FPS = { 'idle':6,'walk':10,'run':12,'jumpstart':14,'jumpapex':8,'jumpfall':10,'landing':16,
        'block':6,'hurt':10,'hurtheavy':10,'light1':14,'light2':14,'light3':14,'finisher':13,
        'crouchatk':13,'nair':12,'fair':12,'bair':12,'uair':10,'dair':10,
        'howlfire':12,'feralrush':14,'packcast':10,'pounce':12,'ascent':13,
        'jump':8,'attack':14,'heavy':13 }
HOLD_LAST = ['jumpstart','jumpfall','landing','block','packcast','pounce','ascent','finisher','dair']

strips = {}
frames = {}
for anim, (r, cols) in ANIMS.items():
    if r not in strips: strips[r] = key_strip_solid(r)
    fl = []
    for c in cols:
        f = grab(strips[r], c)
        fl.append(f)
    frames[anim] = fl
print('figures:', sum(len(v) for v in frames.values()), 'frames, all whole')

med_h = sorted(f.height for f in frames['idle'])[len(frames['idle'])//2]
scale = TARGET_H / med_h
print(f'idle median {med_h}px -> scale {scale:.3f}')

PAD = 2; maxw = 520
x, y, rh = PAD, PAD, 0
placed = {}
for anim, fl in frames.items():
    for i, f in enumerate(fl):
        if x + f.width + PAD > maxw: x = PAD; y += rh + PAD; rh = 0
        placed[(anim, i)] = (x, y, f)
        x += f.width + PAD; rh = max(rh, f.height)
H = y + rh + PAD
sheet = Image.new('RGBA', (maxw, H), (0,0,0,0))
anims_json = {}
for (anim, i), (px, py, f) in sorted(placed.items(), key=lambda kv: (kv[0][0], kv[0][1])):
    sheet.paste(f, (px, py), f)
    anims_json.setdefault(anim, []).append({'x':px,'y':py,'w':f.width,'h':f.height})
sheet.save(ROOT/'assets/geki/sheet.png')
json.dump({'image':'sheet.png','scale':scale,'fps':FPS,'anims':anims_json,
           'holdLast':HOLD_LAST,'animScale':{}}, open(ROOT/'assets/geki/atlas.json','w'))
print('atlas:', sheet.size)

# ---------------- FX: overlays + projectiles ----------------
def save_fx(name, im):
    im.save(ROOT/f'assets/fx/{name}.png'); print(f'fx {name}: {im.size}')

save_fx('howl',   grab_glow(6, 12))                    # cannon bolt
save_fx('ascent', grab_glow(5, 6))                     # spirit spiral
save_fx('aura1',  grab_glow(9, 7))
save_fx('aura2',  grab_glow(9, 11))
save_fx('aura3',  grab_glow(9, 15))
# strike-path arcs: overlay frames, not anim frames
save_fx('gkarc1', grab_glow(3, 14))                    # smash crescent, early
save_fx('gkarc2', grab_glow(3, 15))                    # smash crescent, full
save_fx('gkspin', grab_glow(2, 7))                     # aerial spin crescent
# Feral Rush: the wolf-head energy riding ahead of him, animated
save_fx('gkrush1', grab_glow(7, 2))
save_fx('gkrush2', grab_glow(7, 3))
save_fx('gkrush3', grab_glow(7, 4))
# Wolf Pack: a pack wolf, whole-figure grabbed (solid body, glow mane survives fill)
if 8 not in strips: strips[8] = key_strip_solid(8)
save_fx('pack', grab(strips[8], 6, min_h=18))
print('done')
