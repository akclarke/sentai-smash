#!/usr/bin/env python3
"""Segment each sheet row into its actual figure/effect clusters by content gaps,
instead of assuming a fixed column grid. For sheets whose poses don't align to the
16-column pitch (attack and special rows especially), this pulls each figure cleanly.

  python3 segment_rows.py refsheets/gored2.png --dump /tmp/out
"""
import sys, os, json
import numpy as np
from PIL import Image, ImageDraw
from scipy import ndimage
import importlib.util
spec = importlib.util.spec_from_file_location('sg', os.path.join(os.path.dirname(__file__), 'slice_grid.py'))
sg = importlib.util.module_from_spec(spec); spec.loader.exec_module(sg)

def segment(path, gap=7, minw=14, minpx=140):
    a, dist = sg.load(path)
    bg = sg.detect_bg(a)
    rows, cols = sg.detect_grid(a, dist, 16)
    gx0, gx1 = cols[0], cols[-1]
    out = []
    for (y0, y1) in rows:
        band = dist[y0:y1, gx0:gx1] > 20
        col = band.sum(0)
        # runs of content separated by >=gap empty columns
        runs, cur = [], None
        empty = 0
        for i in range(len(col)):
            if col[i] > 2:
                if cur is None: cur = i
                empty = 0
            else:
                if cur is not None:
                    empty += 1
                    if empty >= gap:
                        if i - empty - cur >= minw: runs.append((cur, i - empty))
                        cur = None; empty = 0
        if cur is not None and len(col) - cur >= minw: runs.append((cur, len(col)))
        # split a run far wider than its peers (poses bridged by motion/FX)
        if len(runs) >= 2:
            widths = sorted(e - s for s, e in runs)
            med = widths[len(widths)//2]
            split = []
            for (s, e) in runs:
                w = e - s
                if w > med * 2.1:
                    n = max(2, int(round(w / med)))
                    seg = w / n
                    cuts = []
                    for k in range(1, n):
                        c = int(s + seg*k)
                        lo, hi = max(s+6, c-int(seg*0.32)), min(e-6, c+int(seg*0.32))
                        if hi > lo:
                            cut = lo + int(np.argmin(col[lo:hi]))
                            if col[cut] <= 3: cuts.append(cut)   # only split at a real gap
                        # else: leave unsplit rather than cut through a body
                    edges = [s] + sorted(set(cuts)) + [e]
                    for k in range(len(edges)-1):
                        if edges[k+1]-edges[k] >= minw: split.append((edges[k], edges[k+1]))
                else: split.append((s, e))
            runs = split
        figs = []
        for (s, e) in runs:
            sub_d = dist[y0:y1, gx0+s:gx0+e]
            sub_a = a[y0:y1, gx0+s:gx0+e]
            m = sub_d > 20
            m = ndimage.binary_opening(m, np.ones((2, 2)))
            lb, n = ndimage.label(m)
            if n:
                sz = np.bincount(lb.ravel()); sz[0] = 0
                m = np.isin(lb, np.where(sz >= 30)[0])
            if m.sum() < minpx: continue
            ys, xs = np.where(m)
            Y0, Y1, X0, X1 = ys.min(), ys.max()+1, xs.min(), xs.max()+1
            aa = np.where(m, np.clip((sub_d - 20)/28.0, 0, 1), 0)[Y0:Y1, X0:X1]
            rgb = sg.despill(sub_a[Y0:Y1, X0:X1], bg)
            figs.append(Image.fromarray(np.dstack([rgb, (aa*255).astype(np.uint8)]), 'RGBA'))
        out.append(figs)
    return out

if __name__ == '__main__':
    path = sys.argv[1]
    outdir = sys.argv[sys.argv.index('--dump')+1] if '--dump' in sys.argv else '/tmp/seg'
    os.makedirs(outdir, exist_ok=True)
    grid = segment(path)
    for r, figs in enumerate(grid):
        for c, im in enumerate(figs):
            im.save(f'{outdir}/r{r}_f{c}.png')
        print(f'row {r}: {len(figs)} figures  {[im.size for im in figs]}')
    # contact sheet
    rows = [f for f in grid if f]
    W = max(sum(i.width+6 for i in r)+50 for r in rows)
    H = sum(max(i.height for i in r)+8 for r in rows)
    sheet = Image.new('RGBA', (W, H), (26, 26,34, 255)); d = ImageDraw.Draw(sheet); y = 0
    for ri, r in enumerate(grid):
        if not r: continue
        x = 40
        for ci, im in enumerate(r):
            sheet.paste(im, (x, y), im); d.text((x+1, y+1), str(ci), fill=(120, 200, 255, 255)); x += im.width+6
        d.text((2, y+10), str(ri), fill=(255, 214, 120, 255))
        y += max(i.height for i in r)+8
    sheet.save(f'{outdir}/contact.png')

def split_bodies(im, min_body=16):
    """Split a cell that holds two figure bodies into two frames at the valley between
    them. Returns [im] if it is a single figure, else [left, right]. Uses head-band
    content runs to decide, then cuts at the lowest-density interior column."""
    import numpy as np
    from PIL import Image
    a = np.array(im); al = a[..., 3]; H, W = al.shape
    band = max(6, int(H*0.30))
    m = al[:band] > 60
    col = m.sum(0)
    runs=[]; cur=None
    for x in range(W):
        if col[x] > 1 and cur is None: cur=x
        elif col[x] <= 1 and cur is not None: runs.append([cur,x]); cur=None
    if cur is not None: runs.append([cur,W])
    merged=[]
    for r in runs:
        if merged and r[0]-merged[-1][1] < 10: merged[-1][1]=r[1]
        else: merged.append(r)
    heads=[r for r in merged if (r[1]-r[0])>=min_body and m[:,r[0]:r[1]].mean()>0.30]
    full = (al>60).sum(0)
    if len(heads) >= 2:
        lo, hi = heads[0][1], heads[1][0]
    elif W > H*1.7:
        # wide frame with no second head (a low diving pose): split at the deepest
        # interior valley of the full-height density profile
        band = full[int(W*0.28):int(W*0.72)]
        if band.size == 0 or band.min() > H*0.28: return [im]
        lo, hi = int(W*0.28), int(W*0.72)
    else:
        return [im]
    if hi <= lo: return [im]
    cut = lo + int(np.argmin(full[lo:hi]))
    out=[]
    for x0,x1 in [(0,cut),(cut,W)]:
        sub=a[:, x0:x1]; sa=sub[...,3]>40
        if sa.sum()<120: continue
        ys=np.where(sa.any(1))[0]; xs=np.where(sa.any(0))[0]
        out.append(Image.fromarray(sub[ys.min():ys.max()+1, xs.min():xs.max()+1],'RGBA'))
    return out if len(out)==2 else [im]
