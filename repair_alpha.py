#!/usr/bin/env python3
"""Repair a sheet whose figures were eroded by over-aggressive background keying.

Symptom: the fighter dissolves into scattered pixels. Cause: the sheet was keyed by
luminance against a black background, so the character's own black armour panels were
removed along with the background. The RGB survives underneath alpha=0, so the figure
can be rebuilt: close the bright pixels into a silhouette, fill it, and reinstate the
original colours inside.

  python3 repair_alpha.py ryusoul [--close 4] [--dry]
"""
import argparse, json
import numpy as np
from PIL import Image
from scipy import ndimage

def repair_frame(s, close=4, bright=26, floor=8, minblob=30):
    rgb = s[..., :3]; lum = rgb.mean(2)
    sil = ndimage.binary_closing(lum > bright, np.ones((close, close)))
    sil = ndimage.binary_fill_holes(sil)
    lb, n = ndimage.label(sil)
    if n:
        sz = np.bincount(lb.ravel()); sz[0] = 0
        sil = np.isin(lb, np.where(sz >= minblob)[0])
    return sil & (lum > floor)

def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('charid'); ap.add_argument('--close', type=int, default=4)
    ap.add_argument('--dry', action='store_true')
    a = ap.parse_args()
    d = f'assets/{a.charid}'
    at = json.load(open(f'{d}/atlas.json'))
    sheet = np.array(Image.open(f'{d}/sheet.png')).astype(int)
    before = int((sheet[..., 3] > 60).sum())
    out = sheet.copy()
    for name, frames in at['anims'].items():
        for f in frames:
            y0, y1, x0, x1 = f['y'], f['y'] + f['h'], f['x'], f['x'] + f['w']
            m = repair_frame(sheet[y0:y1, x0:x1], close=a.close)
            out[y0:y1, x0:x1, 3] = np.where(m, 255, 0)
    after = int((out[..., 3] > 60).sum())
    print(f'{a.charid}: opaque {before} -> {after}  (+{after-before}, x{after/max(1,before):.2f})')
    if a.dry:
        print('  (dry run, nothing written)'); return
    Image.fromarray(out.astype('uint8'), 'RGBA').save(f'{d}/sheet.png')
    print(f'  wrote {d}/sheet.png')

if __name__ == '__main__':
    main()
