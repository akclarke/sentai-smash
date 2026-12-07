"""Content-gap segmentation for the Lupin/Patren reference sheets.

The v1 Lupin sheet does not put one sprite per column on its action rows -- the
poses are spaced by content, so cutting on the 16-column pitch either halves a
figure or welds two together. This finds the real clusters instead: runs of
non-background columns inside a row band, separated by a gap, then split again
if a run comes out far wider than the row's own median.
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

def runs_in(name, r, gap=5, minw=11, minpx=90, split_wide=False):
    """Columns of content separated by `gap` empty columns = one pose each.

    split_wide is OFF by default and should stay off for any hand-edited sheet.
    It used to chop any run wider than 1.55x the row median at its emptiest
    interior column, which assumes the row is evenly spaced. On sheets that have
    been hand-edited the poses are deliberately different widths -- an All-Star
    Pegasus frame is three times an idle -- so that heuristic sliced whole moves
    in half. Gaps alone are the honest signal; where two poses genuinely touch,
    narrow the gap for that row instead.
    """
    a, lum, rows, cols, bg = sheet(name)
    y0, y1 = rows[r]
    x0, x1 = cols[0], cols[-1]
    band = lum[y0:y1, x0:x1] > 20
    colsum = band.sum(0)
    runs, cur, empty = [], None, 0
    for i in range(len(colsum)):
        if colsum[i] > 1:
            if cur is None: cur = i
            empty = 0
        elif cur is not None:
            empty += 1
            if empty >= gap:
                if i - empty - cur >= minw: runs.append([cur, i - empty])
                cur = None; empty = 0
    if cur is not None and len(colsum) - cur >= minw: runs.append([cur, len(colsum)])
    if not runs: return []
    out = runs
    if split_wide and len(runs) >= 2:
        widths = sorted(b - a2 for a2, b in runs)
        med = widths[len(widths) // 2]
        out = []
        for a2, b in runs:
            w = b - a2
            n = max(1, int(round(w / max(med, 1))))
            if n <= 1 or w < med * 1.55: out.append([a2, b]); continue
            seg = w / n
            cuts = []
            for k in range(1, n):
                c = int(a2 + seg * k)
                lo, hi = max(a2 + 6, c - int(seg * 0.28)), min(b - 6, c + int(seg * 0.28))
                cuts.append(lo + int(np.argmin(colsum[lo:hi])) if hi > lo else c)
            edges = [a2] + sorted(set(cuts)) + [b]
            for k in range(len(edges) - 1):
                if edges[k+1] - edges[k] >= minw: out.append([edges[k], edges[k+1]])
    keep = []
    for a2, b in out:
        if band[:, a2:b].sum() >= minpx: keep.append((a2 + x0, b + x0))
    return keep


def count(name, r, **kw): return len(runs_in(name, r, **kw))


def cell(name, r, i, thr=20, ramp=28, minblob=20, pad=2, **kw):
    """Crop cluster i of row r. The cluster bounds are exact, so no growth is needed
    and nothing from the neighbouring pose can be pulled in."""
    rs = runs_in(name, r, **kw)
    if i >= len(rs): return None
    a, lum, rows, cols, bg = sheet(name)
    y0, y1 = rows[r]
    x0, x1 = rs[i]
    x0 = max(cols[0], x0 - pad); x1 = min(cols[-1], x1 + pad)
    blk, L = a[y0:y1, x0:x1], lum[y0:y1, x0:x1]
    al = np.clip((L - thr) / ramp, 0, 1); al[L <= thr] = 0
    m = ndimage.binary_opening(al > 0, np.ones((2, 2)))
    lb, n = ndimage.label(m)
    if not n: return None
    keep = np.zeros_like(m)
    for k in range(1, n + 1):
        if (lb == k).sum() >= minblob: keep |= (lb == k)
    if not keep.any(): return None
    al = np.where(keep, al, 0)
    ys, xs = np.where(al > 0)
    Y0, Y1, X0, X1 = ys.min(), ys.max() + 1, xs.min(), xs.max() + 1
    rgb = SG.despill(blk[Y0:Y1, X0:X1], bg)
    return Image.fromarray(np.dstack([rgb, (al[Y0:Y1, X0:X1] * 255).astype(np.uint8)]), 'RGBA')

if __name__ == '__main__':
    import sys
    for name in sys.argv[1:]:
        _, _, rows, _, _ = sheet(name)
        for r in range(len(rows)):
            rs = runs_in(name, r)
            print('%s r%02d  %2d clusters  %s' % (name, r, len(rs),
                  ' '.join('%d-%d' % t for t in rs[:20])))


def cell_win(name, r, wx0, wx1, thr=20, ramp=28, minblob=20, redonly=False):
    """Crop an explicit pixel window of a row.

    Two rows need this. Sheet A's Magic Hand row draws a shaft that physically
    connects one pose to the next, so there is no gap to segment on. Sheet A's
    throw row has a grey training dummy standing in nearly every pose -- redonly
    keeps just the blobs carrying saturated red, which drops the dummy and leaves
    Lupin.
    """
    a, lum, rows, cols, bg = sheet(name)
    y0, y1 = rows[r]
    x0, x1 = max(cols[0], wx0), min(cols[-1], wx1)
    blk, L = a[y0:y1, x0:x1], lum[y0:y1, x0:x1]
    al = np.clip((L - thr) / ramp, 0, 1); al[L <= thr] = 0
    m = ndimage.binary_opening(al > 0, np.ones((2, 2)))
    lb, n = ndimage.label(m)
    if not n: return None
    keep = np.zeros_like(m)
    for k in range(1, n + 1):
        sel = lb == k
        if sel.sum() < minblob: continue
        if redonly:
            px = blk[sel]
            r_, g_, b_ = px[:, 0], px[:, 1], px[:, 2]
            red = ((r_ > 110) & (r_ > g_ + 45) & (r_ > b_ + 45)).mean()
            if red < 0.10: continue
        keep |= sel
    if not keep.any(): return None
    al = np.where(keep, al, 0)
    ys, xs = np.where(al > 0)
    Y0, Y1, X0, X1 = ys.min(), ys.max() + 1, xs.min(), xs.max() + 1
    rgb = SG.despill(blk[Y0:Y1, X0:X1], bg)
    return Image.fromarray(np.dstack([rgb, (al[Y0:Y1, X0:X1] * 255).astype(np.uint8)]), 'RGBA')


def cell_red(name, r, i, **kw):
    """Cluster crop with the grey dummy filtered out."""
    rs = runs_in(name, r)
    if i >= len(rs): return None
    return cell_win(name, r, rs[i][0] - 2, rs[i][1] + 2, redonly=True, **kw)


def runs_grid(name, r, search=7, minpx=70):
    """Sixteen frames per row, each cut at the emptiest column near its boundary.

    Neither pure approach works on the MagiRed / BoukenRed sheets. Pure gap
    segmentation collapses whole rows into one cluster, because the fire trails
    and weapon arcs run unbroken across several cells. Pure cell slicing clips
    the walk and run poses, which overhang their cells by a few pixels and are
    what "cut off" actually looked like.

    So the drawn grid supplies the candidate cut, and the artwork decides exactly
    where it lands: search a few pixels either side of each nominal boundary and
    cut through the column carrying the least content. Where there is a real gap
    that finds it even when it sits off-centre; where two poses genuinely touch
    it severs them at their thinnest point instead of mid-body.
    """
    a, lum, rows, cols, bg = sheet(name)
    y0, y1 = rows[r]
    band = lum[y0:y1] > 20
    prof = band.sum(0)
    edges = [cols[0]]
    for k in range(1, 16):
        lo = max(cols[0] + 4, cols[k] - search)
        hi = min(cols[-1] - 4, cols[k] + search + 1)
        edges.append(lo + int(np.argmin(prof[lo:hi])) if hi > lo else cols[k])
    edges.append(cols[-1])
    out = []
    for k in range(len(edges) - 1):
        x0, x1 = edges[k], edges[k + 1]
        seg = band[:, x0:x1]
        if seg.sum() < minpx: out.append(None); continue
        xs = np.where(seg.any(0))[0]
        out.append((x0 + xs.min(), x0 + xs.max() + 1))
    return out


def count_grid(name, r, **kw): return sum(1 for x in runs_grid(name, r, **kw) if x)


def cell_grid(name, r, i, thr=20, ramp=28, minblob=20, pad=2, **kw):
    """Frame i of row r, indexed by grid column 0..15. None where the cell is empty."""
    rs = runs_grid(name, r, **kw)
    if i >= len(rs) or rs[i] is None: return None
    return cell_win(name, r, rs[i][0] - pad, rs[i][1] + pad, thr=thr, ramp=ramp, minblob=minblob)
