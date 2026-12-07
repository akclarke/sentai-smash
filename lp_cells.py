"""Cell access for the Lupin / Patren reference sheets.

Same idea as slice_grid.cell_image, with one extra rule these two sheets need:
the figures are wider than their 66px cells, so a neighbour's cape or sword tip
regularly lands inside the grown window. Keeping every blob whose centroid falls
in the box therefore imports debris. Instead we keep the largest blob and then
only those blobs that sit within `glue` px of the growing cluster -- a slash arc
leaving the sword stays, a cape from two cells over does not.
"""
import numpy as np
from PIL import Image
from scipy import ndimage
import slice_grid as SG, lp_prep

_c = {}
def sheet(name):
    if name not in _c:
        im, rows, cols, key = lp_prep.prepped(name)
        a = np.array(im).astype(int)
        bg = np.array(key)
        _c[name] = (a, SG.key_distance(a, bg), rows, cols, bg)
    return _c[name]

def nrows(name): return len(sheet(name)[2])

def _bb(ys, xs): return [ys.min(), ys.max(), xs.min(), xs.max()]
def _near(A, B, g):
    return (A[0] - g <= B[1] and B[0] - g <= A[1] and
            A[2] - g <= B[3] and B[2] - g <= A[3])

def cell(name, r, c, gx=0.14, gy=0.12, glue=5, thr=20, ramp=28, minblob=26):
    a, lum, rows, cols, bg = sheet(name)
    y0, y1 = rows[r]; x0, x1 = cols[c], cols[c+1]
    gl, gr = cols[0], cols[-1]
    dx, dy = int((x1-x0)*gx), int((y1-y0)*gy)
    wx0, wy0 = max(gl, x0-dx), max(0, y0-dy)
    wx1, wy1 = min(gr, x1+dx), min(lum.shape[0], y1+dy)
    if wx1 <= wx0 or wy1 <= wy0: return None
    blk, L = a[wy0:wy1, wx0:wx1], lum[wy0:wy1, wx0:wx1]
    al = np.clip((L-thr)/ramp, 0, 1); al[L <= thr] = 0
    m = ndimage.binary_opening(al > 0, np.ones((2, 2)))
    lb, n = ndimage.label(m)
    if not n: return None
    bx0, by0, bx1, by1 = x0-wx0, y0-wy0, x1-wx0, y1-wy0
    cand = []
    for i in range(1, n+1):
        ys, xs = np.where(lb == i)
        if len(ys) < minblob: continue
        cy, cx = ys.mean(), xs.mean()
        if bx0 <= cx < bx1 and by0 <= cy < by1:
            cand.append((len(ys), i, _bb(ys, xs)))
    if not cand: return None
    cand.sort(reverse=True, key=lambda t: t[0])
    keep_ids = [cand[0][1]]; box = list(cand[0][2])
    changed = True
    while changed:
        changed = False
        for sz, i, bb in cand:
            if i in keep_ids: continue
            if _near(box, bb, glue):
                keep_ids.append(i); changed = True
                box = [min(box[0], bb[0]), max(box[1], bb[1]),
                       min(box[2], bb[2]), max(box[3], bb[3])]
    keep = np.isin(lb, keep_ids)
    al = np.where(keep, al, 0)
    ys, xs = np.where(al > 0)
    Y0, Y1, X0, X1 = ys.min(), ys.max()+1, xs.min(), xs.max()+1
    rgb = SG.despill(blk[Y0:Y1, X0:X1], bg)
    return Image.fromarray(np.dstack([rgb, (al[Y0:Y1, X0:X1]*255).astype(np.uint8)]), 'RGBA')
