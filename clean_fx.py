#!/usr/bin/env python3
"""Strip caption text and panel dividers that earlier extraction passes baked into
some assets/fx sprites. The effect art itself is strongly coloured; captions and
rules are near-grey, so we drop the grey and keep the coloured body."""
import sys, os
import numpy as np
from PIL import Image
from scipy import ndimage

def clean(path, sat_min=52, keep_bright=232):
    im = Image.open(path).convert('RGBA')
    a = np.array(im).astype(int)
    al = a[..., 3]; rgb = a[..., :3]
    lum = rgb.mean(2); sat = rgb.max(2) - rgb.min(2)
    solid = al > 40
    # the effect: saturated colour, or a very bright core sitting next to colour
    coloured = solid & (sat >= sat_min)
    bright = solid & (lum >= keep_bright)
    core = coloured | (bright & ndimage.binary_dilation(coloured, np.ones((5, 5))))
    if core.sum() < 30:
        return None
    lb, n = ndimage.label(ndimage.binary_closing(core, np.ones((3, 3))))
    sizes = np.bincount(lb.ravel()); sizes[0] = 0
    main = int(np.argmax(sizes))
    ys, xs = np.where(lb == main)
    y0, y1, x0, x1 = ys.min(), ys.max() + 1, xs.min(), xs.max() + 1
    # keep every coloured blob that overlaps the main blob's band (multi-stroke glyphs)
    band = np.zeros_like(core)
    band[y0:y1, x0:x1] = True
    keep = np.zeros_like(core)
    for i in range(1, n + 1):
        if sizes[i] < 12: continue
        blob = lb == i
        if (blob & band).sum() > 0: keep |= blob
    keep = ndimage.binary_dilation(keep, np.ones((3, 3))) & solid
    out_al = np.where(keep, al, 0)
    ys, xs = np.where(out_al > 0)
    if len(ys) < 20: return None
    y0, y1, x0, x1 = ys.min(), ys.max() + 1, xs.min(), xs.max() + 1
    return Image.fromarray(np.dstack([rgb[y0:y1, x0:x1].astype(np.uint8),
                                      out_al[y0:y1, x0:x1].astype(np.uint8)]), 'RGBA')

if __name__ == '__main__':
    for name in sys.argv[1:]:
        p = f'assets/fx/{name}.png'
        before = Image.open(p).size
        out = clean(p)
        if out is None:
            print(f'  {name:10s} SKIPPED (nothing coloured to keep)'); continue
        out.save(p)
        print(f'  {name:10s} {before} -> {out.size}')
