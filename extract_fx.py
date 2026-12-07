#!/usr/bin/env python3
"""Lift the summon sprites off the original character sheets' SPECIAL ATTACKS panels."""
from PIL import Image
import numpy as np
from scipy import ndimage
from pathlib import Path

SHEETS = Path('.')          # the three "ChatGPT Image *.png" originals live here
OUT = Path('assets/fx'); OUT.mkdir(parents=True, exist_ok=True)

def lum(a): return 0.299*a[:,:,0] + 0.587*a[:,:,1] + 0.114*a[:,:,2]

def key_solid(im, dark):
    """Vehicles/weapons: drop only backdrop (dark pixels touching the border),
       then refill enclosed holes so the sprite's own dark paint survives."""
    a = np.array(im.convert('RGB')).astype(int)
    lab, _ = ndimage.label(lum(a) < dark)
    border = set(lab[0,:]) | set(lab[-1,:]) | set(lab[:,0]) | set(lab[:,-1]); border.discard(0)
    fg = ndimage.binary_fill_holes(~np.isin(lab, list(border)))
    return Image.fromarray(np.dstack([a, np.where(fg,255,0)]).astype(np.uint8),'RGBA')

def key_glow(im, lo, hi):
    """Flame/energy: brightness is the alpha, so the edges fade instead of clipping."""
    a = np.array(im.convert('RGB')).astype(int)
    return Image.fromarray(np.dstack([a, np.clip((lum(a)-lo)/(hi-lo),0,1)*255]).astype(np.uint8),'RGBA')

sheets = sorted(SHEETS.glob('ChatGPT Image*.png'))
JOBS = {
  'trex': (0, (958,  66, 1080, 128), lambda i: key_solid(i, 22),        False),  # TIRANOSOUL arm
  'car':  (1, (1258, 74, 1354, 114), lambda i: key_solid(i, 26),        False),  # BOONBOOMER
  'wolf': (2, (1184, 259, 1280, 338), lambda i: key_glow(i, 44, 100),   False),  # HOWL BREAKER — must FACE RIGHT at rest (drawProjectile mirrors by facing)
}
for name,(idx, box, fn, flip) in JOBS.items():
    im = fn(Image.open(sheets[idx]).crop(box))
    im = im.crop(im.getbbox())
    if flip: im = im.transpose(Image.FLIP_LEFT_RIGHT)   # face right, like facing=+1
    im.save(OUT/f'{name}.png')
    print(f"{name:<5} {im.size} -> {OUT/(name+'.png')}")
