#!/usr/bin/env python3
"""Slice the NEW GekiViolet moveset sheet (16-col grid, same layout family as the
original gekiwolf.png) into a full Ryusoul-grade atlas + refreshed FX sprites.
Figures are solid-keyed (border-connected dark = backdrop, holes refilled);
energy art (arcs, spirals, bolts, auras) is brightness-keyed so edges fade."""
import json
from pathlib import Path
import numpy as np
from PIL import Image
from scipy import ndimage

ROOT = Path('/home/claude/work/zip/sentai-smash')
SRC = Image.open('/home/claude/work/geki_new.png').convert('RGB')
TARGET_H = 86.0

CENTERS = [160, 226, 292, 358, 423, 489, 554, 619, 684, 749, 814, 880, 945, 1011, 1076, 1142]
HALF = 32
BANDS = [(31,86),(101,155),(176,224),(243,297),(319,367),(384,437),(459,507),
         (526,576),(596,646),(663,713),(739,784),(804,854),(874,926),(945,995)]

def lum(a): return 0.299*a[...,0]+0.587*a[...,1]+0.114*a[...,2]

def cell(r, c, pad=2):
    y0, y1 = BANDS[r]
    x = CENTERS[c]
    return SRC.crop((x-HALF-pad, y0, x+HALF+pad, y1))

def key_solid(im, dark=20):
    a = np.array(im.convert('RGB')).astype(int)
    lab, _ = ndimage.label(lum(a) < dark)
    b = set(lab[0,:]) | set(lab[-1,:]) | set(lab[:,0]) | set(lab[:,-1]); b.discard(0)
    fg = ndimage.binary_fill_holes(~np.isin(lab, list(b)))
    return Image.fromarray(np.dstack([a, np.where(fg,255,0)]).astype(np.uint8), 'RGBA')

def key_glow(im, lo=14, hi=110):
    a = np.array(im.convert('RGB')).astype(int)
    al = np.clip((lum(a)-lo)/(hi-lo), 0, 1)*255
    return Image.fromarray(np.dstack([a, al]).astype(np.uint8), 'RGBA')

def bbox(im, keep_big_only=True):
    a = np.array(im); alpha = a[...,3] > 30
    if keep_big_only:                    # drop stray neighbour debris: keep the biggest blob
        d = ndimage.binary_dilation(alpha, iterations=2)
        lab, n = ndimage.label(d)
        if n > 1:
            sizes = ndimage.sum(alpha, lab, range(1, n+1))
            keep = (np.argmax(sizes)+1)
            alpha = alpha & (lab == keep)
            a = a.copy(); a[...,3] = np.where(lab == keep, a[...,3], 0)
            im = Image.fromarray(a)
    ys, xs = np.where(alpha)
    if len(xs) == 0: return None
    return im.crop((xs.min(), ys.min(), xs.max()+1, ys.max()+1))

# ---------------- figure animations: (row, [cols]) ----------------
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
    'finisher':  (3, [9,12,13]),
    'crouchatk': (3, [6,7]),
    'nair':      (2, [0,1]),
    'fair':      (2, [4,5]),
    'bair':      (2, [9,10]),
    'uair':      (2, [6,7]),
    'dair':      (2, [14,15]),
    'howlfire':  (6, [0,1,2,3]),
    'feralrush': (7, [5,6,7,8]),
    'packcast':  (8, [0,1]),
    'ascent':    (5, [1,2,3]),
    # legacy names the engine falls back on
    'jump':      (1, [5,6]),
    'attack':    (3, [0,1]),
    'heavy':     (3, [12,13]),
}
FPS = { 'idle':6,'walk':10,'run':12,'jumpstart':14,'jumpapex':8,'jumpfall':10,'landing':16,
        'block':6,'hurt':10,'hurtheavy':10,'light1':14,'light2':14,'light3':14,'finisher':13,
        'crouchatk':13,'nair':12,'fair':12,'bair':12,'uair':12,'dair':12,
        'howlfire':12,'feralrush':14,'packcast':10,'ascent':13,'jump':8,'attack':14,'heavy':13 }
HOLD_LAST = ['jumpstart','jumpfall','landing','block','packcast','ascent','finisher','dair']

# cells whose art is mostly energy (arcs baked around the figure): glow-key instead
GLOW_ANIM_CELLS = { (2,7), (2,14), (2,15), (3,12), (3,13) }

frames = {}
for anim, (r, cols) in ANIMS.items():
    fl = []
    for c in cols:
        raw = cell(r, c)
        keyed = key_glow(raw) if (r, c) in GLOW_ANIM_CELLS else key_solid(raw)
        f = bbox(keyed, keep_big_only=(r, c) not in GLOW_ANIM_CELLS)
        assert f is not None, (anim, r, c)
        assert f.height > 18, f'{anim} r{r}c{c}: sprite only {f.height}px tall - broken cell?'
        fl.append(f)
    frames[anim] = fl

med_h = sorted(f.height for f in frames['idle'])[len(frames['idle'])//2]
scale = TARGET_H / med_h
print(f'idle median {med_h}px -> scale {scale:.3f}')

# ---------------- pack the atlas ----------------
PAD = 2
rows, x, y, rh = [], PAD, PAD, 0
entries = []
for anim, fl in frames.items():
    for i, f in enumerate(fl):
        entries.append((anim, i, f))
maxw = 520
placed = {}
for anim, i, f in entries:
    if x + f.width + PAD > maxw:
        x = PAD; y += rh + PAD; rh = 0
    placed[(anim, i)] = (x, y, f)
    x += f.width + PAD; rh = max(rh, f.height)
H = y + rh + PAD
sheet = Image.new('RGBA', (maxw, H), (0,0,0,0))
anims_json = {}
for (anim, i), (px, py, f) in placed.items():
    sheet.paste(f, (px, py), f)
    anims_json.setdefault(anim, []).append({'x':px,'y':py,'w':f.width,'h':f.height})
(ROOT/'assets/geki').mkdir(exist_ok=True)
sheet.save(ROOT/'assets/geki/sheet.png')
json.dump({'image':'sheet.png','scale':scale,'fps':FPS,'anims':anims_json,
           'holdLast':HOLD_LAST,'animScale':{}}, open(ROOT/'assets/geki/atlas.json','w'))
print('atlas:', sheet.size, sum(len(v) for v in anims_json.values()), 'frames')

# ---------------- FX ----------------
def save_fx(name, r, c, mode='glow', hi=110):
    raw = cell(r, c, pad=4)
    keyed = key_glow(raw, hi=hi) if mode == 'glow' else key_solid(raw)
    f = bbox(keyed, keep_big_only=(mode=='solid'))
    assert f is not None and f.width > 10, (name, r, c)
    f.save(ROOT/f'assets/fx/{name}.png')
    print(f'fx {name}: {f.size}')

save_fx('howl',  6, 12, 'glow')          # the matured cannon bolt
save_fx('pack',  8, 6,  'solid')         # a pack wolf mid-stride
save_fx('feral', 7, 3,  'glow')          # rush speed-streak
save_fx('ascent',5, 6,  'glow')          # the spirit spiral
save_fx('aura1', 9, 7,  'glow')          # tier 1 (25%)
save_fx('aura2', 9, 11, 'glow')          # tier 2 (50%)
save_fx('aura3', 9, 15, 'glow')          # tier 3 (100%)
print('done')
