"""Strict per-cell slicing for sheets that draw a real 16-column grid.

MagiRed and BoukenRed were sliced with slice_grid.cell_image, which grows a
search window past the nominal cell and keeps whichever connected blob has its
centroid inside. Anti-aliasing and chroma despill leave 1px bridges, so that
blob repeatedly turned out to be the sprite welded to a neighbour, and the crop
came back pinned to the window ceiling with a flush edge -- the "cut off" look.

Growing the window is the cause, so this does not grow it. Each frame is cut
strictly inside its own cell, which makes bridging to a neighbour impossible by
construction rather than by tuning a morphological opening against it.
"""
import numpy as np
from PIL import Image
from scipy import ndimage
import slice_grid as SG

SHEETS = {
 'magired':   dict(path='refsheets/magired_v1.png',  lab=96, hdr=37, right=1018,
                   rows=[(48,137),(154,246),(261,371),(388,501),(522,632),(658,740),
                         (775,861),(886,986),(1005,1104),(1130,1238),(1260,1357),(1379,1508)]),
 'boukenred': dict(path='refsheets/boukenred_v1.png', lab=90, hdr=32, right=1023,
                   rows=[(52,149),(170,265),(294,383),(406,492),(498,608),(620,724),
                         (746,837),(853,947),(971,1051),(1068,1160),(1174,1286),
                         (1309,1388),(1413,1518)]),
}

_c = {}
def sheet(name):
    if name not in _c:
        s = SHEETS[name]
        a = np.array(Image.open(s['path']).convert('RGB')).astype(int)
        bg = SG.detect_bg(a)
        cols = [int(round(s['lab'] + (s['right'] - s['lab']) * k / 16.0)) for k in range(17)]
        _c[name] = (a, SG.key_distance(a, bg), s['rows'], cols, np.array(bg))
    return _c[name]

def nrows(name): return len(SHEETS[name]['rows'])

def cell(name, r, c, inset=2, thr=22, ramp=28, minblob=26):
    a, lum, rows, cols, bg = sheet(name)
    y0, y1 = rows[r]
    x0, x1 = cols[c] + inset, cols[c + 1] - inset
    if x1 <= x0: return None
    blk, L = a[y0:y1, x0:x1], lum[y0:y1, x0:x1]
    al = np.clip((L - thr) / ramp, 0, 1); al[L <= thr] = 0
    m = ndimage.binary_opening(al > 0, np.ones((2, 2)))
    lb, n = ndimage.label(m)
    if not n: return None
    keep = np.zeros_like(m)
    ch, cw = m.shape
    for i in range(1, n + 1):
        ys, xs = np.where(lb == i)
        if len(ys) < minblob: continue
        h, w = ys.max() - ys.min() + 1, xs.max() - xs.min() + 1
        # the drawn cell border: ruler-thin, nearly the full span, unsaturated
        if (h >= ch * 0.80 and w <= 3) or (w >= cw * 0.80 and h <= 3):
            px = blk[ys, xs]
            if int(px.max(1).mean() - px.min(1).mean()) < 26: continue
        keep |= (lb == i)
    if not keep.any(): return None
    al = np.where(keep, al, 0)
    ys, xs = np.where(al > 0)
    Y0, Y1, X0, X1 = ys.min(), ys.max() + 1, xs.min(), xs.max() + 1
    rgb = SG.despill(blk[Y0:Y1, X0:X1], bg)
    return Image.fromarray(np.dstack([rgb, (al[Y0:Y1, X0:X1] * 255).astype(np.uint8)]), 'RGBA')

def grid_report(name):
    out = []
    for r in range(nrows(name)):
        out.append(''.join('#' if cell(name, r, c) else '.' for c in range(16)))
    return out
