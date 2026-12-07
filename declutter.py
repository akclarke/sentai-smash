#!/usr/bin/env python3
"""Drop detached debris blobs from finished atlas frames.

A slash-arc frame sometimes carries a small disconnected chunk (a stray boot, a fleftover
FX speck) that the source drew near the pose. For each frame, keep the main body plus any
blob close to it, and remove blobs that are both small AND far from the main mass.

  python3 declutter.py shinken [--frac 0.16] [--gap 10]
"""
import sys, json
import numpy as np
from PIL import Image
from scipy import ndimage

def declutter(cid, frac=0.16, gap=10):
    d = f'assets/{cid}'
    at = json.load(open(f'{d}/atlas.json'))
    sh = np.array(Image.open(f'{d}/sheet.png'))
    changed = 0
    for name, frames in at['anims'].items():
        for f in frames:
            y0, y1, x0, x1 = f['y'], f['y']+f['h'], f['x'], f['x']+f['w']
            al = sh[y0:y1, x0:x1, 3]
            m = al > 60
            lb, n = ndimage.label(m)
            if n <= 1:
                continue
            sz = np.bincount(lb.ravel()); sz[0] = 0
            main = int(np.argmax(sz))
            near = ndimage.binary_dilation(lb == main, np.ones((gap*2+1, gap*2+1)))
            keep = lb == main
            for i in range(1, n+1):
                if i == main:
                    continue
                blob = lb == i
                if sz[i] >= sz[main]*frac or (blob & near).any():
                    keep |= blob          # big enough, or close enough to be part of the pose
            if keep.sum() < m.sum():
                sh[y0:y1, x0:x1, 3] = np.where(keep, al, 0)
                changed += 1
    Image.fromarray(sh, 'RGBA').save(f'{d}/sheet.png')
    print(f'{cid}: decluttered {changed} frames')

if __name__ == '__main__':
    cid = sys.argv[1]
    frac = float(sys.argv[sys.argv.index('--frac')+1]) if '--frac' in sys.argv else 0.16
    gap = int(sys.argv[sys.argv.index('--gap')+1]) if '--gap' in sys.argv else 10
    declutter(cid, frac, gap)
