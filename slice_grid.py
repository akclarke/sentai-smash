#!/usr/bin/env python3
"""
Generic slicer for the SENTAI SMASH standard sheet format.

Format (see sheet_generation_prompts.md):
  - pure black background, thin grey cell borders
  - a left label margin, a top column-number header
  - N rows x 16 columns of equal cells, one animation per row
  - effects live in their own cells; figures never touch across cells

Usage:
  python3 slice_grid.py SHEET.png --probe              # report the detected grid
  python3 slice_grid.py SHEET.png --dump OUTDIR        # write every cell + a contact sheet
  python3 slice_grid.py SHEET.png --atlas CHARID --map rowmap.json

Sheets may use a black, white, or chroma-key background; the slicer reads the
background off the border and keys against it automatically.
"""
import argparse, json, os
import numpy as np
from PIL import Image, ImageDraw
from scipy import ndimage

def load(path):
    a = np.array(Image.open(path).convert('RGB')).astype(int)
    return a, key_distance(a, detect_bg(a))

def detect_bg(a):
    """Read the sheet's background colour off its border ring.

    Some sheets have a thin dark frame around a magenta field; the extreme edge would
    then read as black. So sample a ring inset a few percent, and if a strong magenta
    is present anywhere in the border region prefer it (no sprite art is pure magenta).
    """
    H, W = a.shape[:2]
    iy, ix = max(2, H // 40), max(2, W // 40)
    ring = np.concatenate([a[iy], a[-iy], a[:, ix], a[:, -ix]]).reshape(-1, 3)
    q = (ring // 12 * 12).astype(int)                    # quantise near-identical shades
    vals, counts = np.unique(q, axis=0, return_counts=True)
    r, g, b = vals[:, 0], vals[:, 1], vals[:, 2]
    mag = (r > 170) & (b > 170) & (g < 90)               # chroma-key magenta
    if mag.any() and counts[mag].max() > counts.sum() * 0.12:
        return vals[mag][counts[mag].argmax()]
    return vals[counts.argmax()]

def key_distance(a, bg):
    """Per-pixel distance from the background colour, 0..255.

    Everything downstream treats this exactly like luminance did, so a black sheet
    behaves as before while white or chroma-key sheets now work too. Chroma key is
    strongly preferred: measured against the current roster, sprite colours come
    within 0-21 of black and 0-10 of white, but never closer than 94 to magenta.
    """
    return np.abs(a - np.asarray(bg)[None, None, :]).max(2)

def find_gridlines(lum, axis, lo=42, hi=210, frac=0.45):
    """cell borders are mid-grey lines spanning most of the axis"""
    grey = (lum > lo) & (lum < hi)
    prof = grey.mean(1 if axis == 0 else 0)
    idx = [i for i, v in enumerate(prof) if v > frac]
    groups, cur = [], []
    for i in idx:
        if cur and i - cur[-1] > 2:
            groups.append(int(np.mean(cur))); cur = []
        cur.append(i)
    if cur: groups.append(int(np.mean(cur)))
    return groups

def row_bands(lum, x0, x1, thr=22, minrun=18, gap=6):
    """rows are content bands separated by black gaps; measured inside the grid only,
    so the left-margin labels can't smear the bands together"""
    content = (lum[:, x0:x1] > thr).sum(1)
    on = content > 2
    bands, cur = [], None
    for i, v in enumerate(on):
        if v and cur is None: cur = i
        elif not v and cur is not None:
            if i - cur >= minrun: bands.append([cur, i])
            cur = None
    if cur is not None and len(on) - cur >= minrun: bands.append([cur, len(on)])
    merged = []
    for b in bands:
        if merged and b[0] - merged[-1][1] < gap: merged[-1][1] = b[1]
        else: merged.append(b)
    # A tall effect can bridge two rows into one band. Any band far taller than the
    # median gets split at its emptiest interior row.
    if len(merged) >= 3:
        heights = sorted(b[1] - b[0] for b in merged)
        med = heights[len(heights) // 2]
        out = []
        for b in merged:
            h = b[1] - b[0]
            if h > med * 1.6:
                n = max(2, int(round(h / med)))
                seg = h / n
                cuts = []
                for k in range(1, n):
                    c = int(b[0] + seg * k)
                    lo, hi = max(b[0] + 8, c - int(seg * 0.30)), min(b[1] - 8, c + int(seg * 0.30))
                    if hi > lo:
                        window = content[lo:hi]
                        cuts.append(lo + int(np.argmin(window)))
                    else: cuts.append(c)
                edges = [b[0]] + sorted(set(cuts)) + [b[1]]
                for k in range(len(edges) - 1):
                    if edges[k + 1] - edges[k] >= minrun: out.append([edges[k], edges[k + 1]])
            else: out.append(b)
        merged = out
    return merged

def columns_from_header(lum, ncols=16, thr=22):
    """The sheet's top header numbers the columns 0..ncols-1. Their centres give the
    grid far more reliably than looking for borders, which not every sheet draws."""
    rowc = (lum > thr).sum(1)
    on = [i for i, v in enumerate(rowc) if v > 2]
    if not on: return None
    y0 = on[0]; y1 = y0
    while y1 < len(rowc) and rowc[y1] > 2: y1 += 1
    if y1 - y0 > 40: return None                  # too tall to be a header strip
    lb, n = ndimage.label(lum[y0:y1] > thr)
    cx = []
    for i in range(1, n + 1):
        xs = np.where(lb == i)[1]
        if len(xs) >= 4: cx.append((xs.min() + xs.max()) / 2.0)
    if len(cx) < ncols: return None
    cx.sort()
    # two-digit labels can split into two blobs; merge centres closer than half a pitch
    span = cx[-1] - cx[0]
    pitch = span / (ncols - 1)
    merged = [cx[0]]
    for v in cx[1:]:
        if v - merged[-1] < pitch * 0.45: merged[-1] = (merged[-1] + v) / 2.0
        else: merged.append(v)
    if len(merged) != ncols: return None
    pitch = (merged[-1] - merged[0]) / (ncols - 1)
    return [int(round(merged[0] - pitch / 2 + pitch * k)) for k in range(ncols + 1)]

def row_bands(lum, x0, x1, thr=22, minrun=18, gap=6):
    """rows are content bands separated by black gaps; measured inside the grid only,
    so the left-margin labels can't smear the bands together"""
    content = (lum[:, x0:x1] > thr).sum(1)
    on = content > 2
    bands, cur = [], None
    for i, v in enumerate(on):
        if v and cur is None: cur = i
        elif not v and cur is not None:
            if i - cur >= minrun: bands.append([cur, i])
            cur = None
    if cur is not None and len(on) - cur >= minrun: bands.append([cur, len(on)])
    merged = []
    for b in bands:
        if merged and b[0] - merged[-1][1] < gap: merged[-1][1] = b[1]
        else: merged.append(b)
    # A tall effect can bridge two rows into one band. Any band far taller than the
    # median gets split at its emptiest interior row.
    if len(merged) >= 3:
        heights = sorted(b[1] - b[0] for b in merged)
        med = heights[len(heights) // 2]
        out = []
        for b in merged:
            h = b[1] - b[0]
            if h > med * 1.6:
                n = max(2, int(round(h / med)))
                seg = h / n
                cuts = []
                for k in range(1, n):
                    c = int(b[0] + seg * k)
                    lo, hi = max(b[0] + 8, c - int(seg * 0.30)), min(b[1] - 8, c + int(seg * 0.30))
                    if hi > lo:
                        window = content[lo:hi]
                        cuts.append(lo + int(np.argmin(window)))
                    else: cuts.append(c)
                edges = [b[0]] + sorted(set(cuts)) + [b[1]]
                for k in range(len(edges) - 1):
                    if edges[k + 1] - edges[k] >= minrun: out.append([edges[k], edges[k + 1]])
            else: out.append(b)
        merged = out
    return merged

def detect_grid(a, lum, ncols=16):
    H, W = lum.shape
    cols = columns_from_header(lum, ncols)
    if cols is None:
        xs = find_gridlines(lum, 1)
        if len(xs) >= ncols + 1:
            cols = xs[-(ncols + 1):]
        else:
            x0 = xs[0] if xs else int(W * 0.11)
            cols = [int(round(x0 + (W - x0) * k / ncols)) for k in range(ncols + 1)]
    bands = row_bands(lum, max(0, cols[0]), min(W, cols[-1]))
    header_h = bands[0][1] - bands[0][0] if bands else 0
    if bands and header_h < 26:      # drop the column-number strip itself
        bands = bands[1:]
    return [(b0, b1) for b0, b1 in bands], cols

def cell_image(a, lum, x0, y0, x1, y1, thr=20, ramp=28, minblob=40,
               growx=0.30, growy=0.34, bounds=None, bg=(0, 0, 0), solo=False, open_size=2):
    """Extract one cell.

    The cell box is only a hint: row bands are exact content extents and figures on
    some sheets bleed a few pixels past their column. So we read a window GROWN past
    the box, label the blobs in it, and keep the ones whose centre of mass lands
    inside the original box. That recovers a sprite that overhangs its cell without
    ever stealing the neighbouring one, and it never clips.

    open_size: side length of the binary_opening structuring element. The default
    (2) is what every shipped character was sliced with -- left alone here so
    nothing regresses. Denser sheets can have faint anti-aliasing/despill pixels
    that form a thin (often 1px) bridge connecting a character to unrelated
    content elsewhere in the grown window; connected-component labelling then
    treats the whole sprawling mess as one blob, whose centroid still lands in
    the cell, so it gets kept whole -- a huge, mostly-empty bounding box with the
    real sprite as a small piece of it. A bigger opening (3 is usually enough)
    erodes away 1-2px bridges before labelling, without eating real limbs/props,
    which are thicker than that.
    """
    H, W = lum.shape
    # never grow outside the grid itself, or cell 0 swallows the row labels
    gl, gr = (bounds if bounds else (0, W))
    gx, gy = int((x1 - x0) * growx), int((y1 - y0) * growy)
    wx0, wy0 = max(gl, x0 - gx), max(0, y0 - gy)
    wx1, wy1 = min(gr, x1 + gx), min(H, y1 + gy)
    if wx1 <= wx0 or wy1 <= wy0: return None
    blk, L = a[wy0:wy1, wx0:wx1], lum[wy0:wy1, wx0:wx1]
    al = np.clip((L - thr) / ramp, 0, 1); al[L <= thr] = 0
    m = ndimage.binary_opening(al > 0, np.ones((open_size, open_size)))
    lb, n = ndimage.label(m)
    if not n: return None
    keep = np.zeros_like(m)
    bx0, by0, bx1, by1 = x0 - wx0, y0 - wy0, x1 - wx0, y1 - wy0
    for i in range(1, n + 1):
        ys, xs = np.where(lb == i)
        if len(ys) < minblob: continue
        h, w = ys.max() - ys.min() + 1, xs.max() - xs.min() + 1
        # panel divider rules: long, ruler-thin, and unsaturated grey
        if (h >= (by1 - by0) * 0.8 and w <= 4) or (w >= (bx1 - bx0) * 0.8 and h <= 4):
            px = blk[ys, xs]
            if int(px.max(1).mean() - px.min(1).mean()) < 22:
                continue
        cy, cx = ys.mean(), xs.mean()
        if bx0 <= cx < bx1 and by0 <= cy < by1:
            keep |= (lb == i)
    if not keep.any(): return None
    if solo:                       # keep only the largest blob (drops detached debris)
        lb2, n2 = ndimage.label(keep)
        if n2 > 1:
            sz = np.bincount(lb2.ravel()); sz[0] = 0
            keep = lb2 == int(np.argmax(sz))
    al = np.where(keep, al, 0)
    ys, xs = np.where(al > 0)
    Y0, Y1, X0, X1 = ys.min(), ys.max() + 1, xs.min(), xs.max() + 1
    rgb = despill(blk[Y0:Y1, X0:X1], bg)
    return Image.fromarray(np.dstack([rgb, (al[Y0:Y1, X0:X1] * 255).astype(np.uint8)]), 'RGBA')

def despill(rgb, bg):
    """Remove the key colour that bleeds into anti-aliased edges.

    A magenta key tints edge pixels pink because both R and B ride up together; a red
    suit only lifts R. So wherever the two channels the key is strong in BOTH exceed the
    channel it is weak in, pull them back to that channel's level.
    """
    out = rgb.astype(float).copy()
    bg = np.asarray(bg, dtype=float)
    lo = int(np.argmin(bg))                       # the channel the key lacks (G for magenta)
    hi = [c for c in range(3) if c != lo]
    if bg[lo] > 140: return out.astype(np.uint8)  # a white/near-grey key has no spill axis
    a, b = out[..., hi[0]], out[..., hi[1]]
    g = out[..., lo]
    spill = (a > g + 12) & (b > g + 12)           # both key channels lifted together
    for c in hi:
        ch = out[..., c]
        ch[spill] = np.minimum(ch[spill], g[spill] + 12)
    return np.clip(out, 0, 255).astype(np.uint8)

def slice_cells(path, ncols=16):
    a, lum = load(path)
    bgc = detect_bg(a)
    rows, cols = detect_grid(a, lum, ncols)
    grid = []
    for (y0, y1) in rows:
        band = []
        for c in range(len(cols) - 1):
            im = cell_image(a, lum, cols[c], y0, cols[c + 1], y1,
                            bounds=(cols[0], cols[-1]), bg=bgc)
            if im is None:
                # A sprite straddling the boundary is claimed by whichever cell holds
                # its centre of mass, which can leave the neighbour empty. Fall back to
                # a plain crop of the cell box so the cell still yields its art.
                im = cell_image(a, lum, cols[c], y0, cols[c + 1], y1,
                                bounds=(cols[0], cols[-1]), growx=0.0, growy=0.06,
                                minblob=18, bg=bgc)
            band.append(im)
        grid.append(band)
    return grid, rows, cols

def contact(grid, out):
    rows = [[im for im in band if im] for band in grid]
    rows = [r for r in rows if r]
    if not rows: return
    W = max(sum(i.width + 5 for i in r) for r in rows) + 60
    H = sum(max(i.height for i in r) + 8 for r in rows)
    sheet = Image.new('RGBA', (W, H), (22, 22, 28, 255)); d = ImageDraw.Draw(sheet); y = 0
    for ri, r in enumerate(rows):
        x = 46
        for ci, im in enumerate(r):
            sheet.paste(im, (x, y), im); d.text((x + 1, y + 1), str(ci), fill=(120, 200, 255, 255))
            x += im.width + 5
        d.text((3, y + 10), str(ri), fill=(255, 214, 120, 255))
        y += max(i.height for i in r) + 8
    sheet.save(out)

def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('sheet'); ap.add_argument('--probe', action='store_true')
    ap.add_argument('--dump'); ap.add_argument('--cols', type=int, default=16)
    ap.add_argument('--atlas'); ap.add_argument('--map'); ap.add_argument('--target-h', type=float, default=86.0)
    args = ap.parse_args()

    bg = detect_bg(np.array(Image.open(args.sheet).convert('RGB')).astype(int))
    named = ('black' if max(bg) < 60 else 'white' if min(bg) > 200 else 'chroma-key')
    print(f'background: rgb{tuple(int(v) for v in bg)}  ({named})')
    grid, rows, cols = slice_cells(args.sheet, args.cols)
    filled = sum(1 for band in grid for im in band if im)
    print(f'grid: {len(rows)} rows x {len(cols)-1} cols, {filled} non-empty cells')
    print(f'row bands: {rows[:5]}{" ..." if len(rows)>5 else ""}')
    print(f'col pitch: {np.diff(cols)[:6]}')
    if args.probe:
        for r, band in enumerate(grid):
            print(f'  row {r:2d}: ' + ''.join('#' if im else '.' for im in band) +
                  '  sizes ' + str([im.size for im in band if im][:4]))
    if args.dump:
        os.makedirs(args.dump, exist_ok=True)
        for r, band in enumerate(grid):
            for c, im in enumerate(band):
                if im: im.save(f'{args.dump}/r{r}_c{c}.png')
        contact(grid, f'{args.dump}/contact.png')
        print(f'dumped -> {args.dump}/ (+ contact.png)')
    if args.atlas and args.map:
        rowmap = json.load(open(args.map))
        anims, PAD = {}, 2
        packed = []
        for name, cells in rowmap['anims'].items():
            ims = []
            for r, c in cells:
                im = grid[r][c]
                if im is None: raise SystemExit(f'{name}: cell r{r}c{c} is empty')
                ims.append(im)
            packed.append((name, ims))
        W = max(sum(i.width + PAD for i in ims) for _, ims in packed) + PAD
        H = sum(max(i.height for i in ims) + PAD for _, ims in packed) + PAD
        sheet = Image.new('RGBA', (W, H), (0, 0, 0, 0)); y = PAD
        for name, ims in packed:
            x, fr = PAD, []
            for im in ims:
                sheet.paste(im, (x, y), im)
                fr.append({'x': x, 'y': y, 'w': im.width, 'h': im.height}); x += im.width + PAD
            anims[name] = fr; y += max(i.height for i in ims) + PAD
        d = f'assets/{args.atlas}'
        os.makedirs(d, exist_ok=True)
        sheet.save(f'{d}/sheet.png')
        tall = max(f['h'] for f in anims['idle'])
        json.dump({'image': 'sheet.png', 'scale': round(args.target_h / tall, 4),
                   'fps': rowmap.get('fps', {}), 'anims': anims},
                  open(f'{d}/atlas.json', 'w'), indent=1)
        print(f'wrote {d}/sheet.png {sheet.size} | {len(anims)} anims | '
              f'{sum(len(v) for v in anims.values())} frames | scale {round(args.target_h/tall,4)}')

if __name__ == '__main__':
    main()
