#!/usr/bin/env python3
"""
Slice ToQ #1 (Right Suzuki) out of `toq1 v1.png` into assets/toq1gou/.

Why this is not just slice_grid.py
----------------------------------
His sheet is 853x1844 with 21 ruled rows and a numbered 16-column header, but the poses
are NOT laid on that grid -- they drift right by roughly a tenth of a cell per column, so
by column 6 a figure straddles a boundary and a grid cut takes half of him. The rows are
separated by a light RULE rather than a gutter, some column boundaries are ruled too, and
a pose whose feet touch the rule under it fuses with it into one connected component that
then bridges to the next pose along.

So this slicer works the way slice_gokaired.py does: erase the lattice, then index each
row by CONTENT CLUSTER -- the Nth figure in that row -- rather than by grid column.

    python slice_toq1.py --probe            # cluster inventory per row
    python slice_toq1.py --dump out/        # every figure + a contact sheet
    python slice_toq1.py --atlas            # write assets/toq1gou/
"""
import argparse
import json
import os
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw
from scipy import ndimage

ROOT = Path(__file__).parent
SRC = ROOT.parent / 'toq1 v1.png'
CHARID = 'toq1gou'

# --- sheet geometry, measured by probe_toq1.py -----------------------------------------
KEY = np.array([240, 12, 228])          # the sheet's magenta, as detect_bg() reads it
# RIGHT_X is the sheet's outer border, NOT the end of the numbered header. The header only
# labels columns out to x=729, but the artwork is drawn past it on eight rows -- the Hyper
# express reaches 848, and the green and pink Resshas on the HUD row sit beyond 730. Cutting
# at the header loses them.
GUTTER_X, RIGHT_X, HEADER_Y = 80, 849, 31
ROWS = [31, 105, 181, 258, 350, 427, 508, 590, 668, 745, 822, 902, 984,
        1061, 1160, 1242, 1318, 1397, 1504, 1597, 1708, 1842]

# How wide a magenta gap has to be to end a figure. Most rows separate cleanly at 5px.
# A row whose poses carry a long prop (a drawn sword, the Daikaiten cannon, a gate arm)
# needs a wider gap or the prop is cut off as its own figure; a row of small tightly
# packed items needs a narrower one. Measured off --probe, per row.
GAP = 5
GAP_ROW = {0: 3, 2: 3, 3: 4, 4: 3, 7: 3, 11: 3, 14: 3, 18: 3, 19: 3, 20: 3}
# Minimum cluster width, likewise -- rejects rule crumbs without dropping a thin gate post.
MINW = 5
# Widest a run may be and still count as a detached PROP to be rejoined to its figure
# rather than a frame in its own right. A pose is 25px at the narrowest.
PROP_W = 18
# How many consecutive EMPTY columns inside a run count as a frame boundary rather than a
# hole in one drawing. Set above the widest gap the prop-merge step closes, so it only ever
# re-opens a merge, never invents a cut: leaving two frames joined is a far cheaper mistake
# than slicing one in half, and the rowmap can simply not reference a joined cell.
VALLEY_MIN = 4
RULE_W = 3          # widest a bright column group may be and still be a rule, not artwork
RULE_COVER = 0.45   # how much of the band height a rule must span (art is drawn over them)
RULE_STD = 10       # how flat its colour must be down that span -- the real discriminator
# Last resort for poses that overlap with neither a rule nor a gap between them: a run far
# wider than the row's typical frame may be cut at its thinnest interior column, but ONLY
# if that column is a genuine NECK carrying under NECK_FRAC of the run's mean ink. That
# proviso is the whole point -- without it the same rule sliced ROW 15's gold train into
# three equal pieces and cut ROW 16's cannon arc in half.
NECK_FRAC = 0.75    # a dip between two figures is shallow when their limbs and FX overlap
NECK_WIDE = 1.55    # how much wider than the row median a run must be to be a candidate
# Rows drawn as ONE continuous piece rather than a strip of separate frames: the rail-slide
# track bed, the Hyper express, the golden train, and the HUD gauge. Never neck-cut these --
# there is no boundary inside them to find, so any cut lands mid-artwork.
CONTINUOUS = {12, 17, 19, 20}


def load():
    """Paint the lattice back to the key colour, and record where the column rules were.

    Returns (rgb, key-distance, dividers) where `dividers` maps a row index to the x
    positions of that row's vertical cell rules. Those positions are the artist's OWN
    frame boundaries and are the only reliable way to separate poses that overlap -- ROW
    15's transformation sequence is drawn as one continuous 213px band of gold train with
    two rules through it, and any geometric guess at where to cut lands mid-locomotive.
    """
    a = np.asarray(Image.open(SRC).convert('RGB')).astype(int)
    H, W = a.shape[:2]
    out = a.copy()
    out[:HEADER_Y, :] = KEY
    out[:, :GUTTER_X] = KEY
    out[:, RIGHT_X:] = KEY
    bright = (a[..., 0] > 110) & (a[..., 1] > 110) & (a[..., 2] > 110)
    rulepx = bright & ((a.max(2) - a.min(2)) < 110)
    for y in ROWS:                                   # horizontal rules + compression ripple
        out[max(0, y - 2):min(H, y + 3), :] = KEY
    dividers = {}
    for i in range(len(ROWS) - 1):                   # ruled column boundaries, per row
        y0, y1 = ROWS[i] + 3, ROWS[i + 1] - 2
        if y1 <= y0:
            continue
        frac = rulepx[y0:y1, :].mean(0)
        # A rule is a ruled LINE: it runs nearly the full height of the band and is one
        # flat colour all the way down. Bright artwork fails the second half of that --
        # measured on this sheet, ROW 15's two real rules vary by std 2 down their length
        # while the rainbow rail bed and the Hyper burst vary by 35-47. Testing coverage
        # alone (at any threshold) either loses the real rules or punches holes through
        # the FX, because the two overlap on coverage at ~0.5-0.9.
        hits = [int(x) for x in np.where(frac > RULE_COVER)[0] if GUTTER_X + 4 < x < RIGHT_X - 4]
        groups = []
        for x in hits:
            if groups and x - groups[-1][-1] <= 2:
                groups[-1].append(x)
            else:
                groups.append([x])
        keep = []
        for g in groups:
            if len(g) > RULE_W:
                continue
            c = sum(g) // len(g)
            col = a[y0:y1, c]
            lit = col[col.min(1) > 110]
            # min across channels, not max: the rule is white drawn over warm artwork, so
            # only the channel the art does not push around stays flat (R15 reads
            # [2.4, 30, 34] -- flat in R). The FX highlights are unsteady in every channel,
            # bottoming out at 17.
            if len(lit) and lit.std(0).min() < RULE_STD:
                keep.append(g)
        dividers[i] = [sum(g) // len(g) for g in keep]
        for g in keep:
            for x in g:
                out[y0:y1, max(0, x - 1):min(W, x + 2)] = KEY
    dist = np.abs(out - KEY[None, None, :]).max(2)
    return out, dist, dividers


def clusters(dist, r, divs=()):
    """Column runs of content in row r, merged across gaps narrower than the row's GAP."""
    y0, y1 = ROWS[r] + 3, ROWS[r + 1] - 2
    band = dist[y0:y1, GUTTER_X:RIGHT_X] > 60
    on = band.sum(0) > 0
    runs, cur = [], None
    for x, v in enumerate(on):
        if v and cur is None:
            cur = x
        elif not v and cur is not None:
            runs.append([cur, x]); cur = None
    if cur is not None:
        runs.append([cur, len(on)])
    # Rejoin a figure with its detached prop -- a blade tip, a muzzle flash, a thrown star
    # reads as its own run. ONLY when one side is a small fragment: his poses sit as little
    # as 2px apart, so an unconditional "merge anything closer than GAP" fused four run
    # frames into one 135px blob and left the splitter below trying to undo it.
    gap = GAP_ROW.get(r, GAP)
    merged = []
    for s, e in runs:
        if merged:
            prev = merged[-1]
            near = s - prev[1] < gap
            fragment = (prev[1] - prev[0]) < PROP_W or (e - s) < PROP_W
            if near and fragment:
                prev[1] = e
                continue
        merged.append([s, e])
    merged = [b for b in merged if b[1] - b[0] >= MINW]

    # Two poses can share one run with no background gap between them -- a raised sword
    # crosses into the next frame, or a transformation is drawn as one continuous band.
    # Cut those, but ONLY where the artist put a boundary or where the ink genuinely
    # thins out. The previous rule here divided any over-wide run into equal parts at the
    # local density minimum, which is what sliced ROW 15's gold train into three 71px
    # pieces and severed ROW 16's cannon arc. A cut is now allowed only at:
    #   * a column rule the artist drew (authoritative), or
    #   * a VALLEY -- a column carrying under VALLEY_FRAC of the run's mean ink.
    # A run with neither stays whole, because then it is one drawing.
    dens = band.sum(0)
    widths = sorted(e - s for s, e in merged)
    med = widths[len(widths) // 2] if len(merged) >= 3 else 0
    out = []
    for s, e in merged:
        cuts = [x - GUTTER_X for x in divs if s + MINW < x - GUTTER_X < e - MINW]
        # A valley counts only if it is genuinely EMPTY and at least VALLEY_MIN columns
        # wide -- i.e. a real gap that the prop-merging step above closed up, not a thin
        # part of one drawing. A 6%-of-mean threshold shattered the FX rows into slivers.
        x = s + MINW
        while x < e - MINW:
            if dens[x] == 0:
                x2 = x
                while x2 < e - MINW and dens[x2] == 0:
                    x2 += 1
                if x2 - x >= VALLEY_MIN and all(abs((x + x2) // 2 - c) >= MINW for c in cuts):
                    cuts.append((x + x2) // 2)
                x = x2
            x += 1
        # neck cut -- see NECK_FRAC. Only reached when neither a rule nor a real gap said
        # anything, so it never overrides the artist's own boundary.
        if r not in CONTINUOUS and not cuts and med and (e - s) > med * NECK_WIDE:
            n = max(2, int(round((e - s) / med)))
            seg = (e - s) / n
            for k in range(1, n):
                c = int(s + seg * k)
                lo, hi = max(s + MINW, c - int(seg * 0.32)), min(e - MINW, c + int(seg * 0.32))
                if hi <= lo:
                    continue
                x = lo + int(np.argmin(dens[lo:hi]))
                # Rows 0-11 are strips of N discrete poses, so a run this wide DOES hold
                # more than one and the thinnest column between them is the seam, however
                # shallow -- three of his run frames overlap at the legs with no real dip.
                # Past row 11 the wide runs are artwork, so a cut has to earn it.
                if dens[x] <= dens[s:e].mean() * NECK_FRAC:
                    cuts.append(x)
        edges = [s] + sorted(set(cuts)) + [e]
        for k in range(len(edges) - 1):
            if edges[k + 1] - edges[k] >= MINW:
                out.append([edges[k], edges[k + 1]])
    return [(s + GUTTER_X, e + GUTTER_X) for s, e in out]


def figure(a, dist, r, x0, x1):
    """Trim one figure to its own content and key out the background."""
    y0, y1 = ROWS[r] + 3, ROWS[r + 1] - 2
    blk, L = a[y0:y1, x0:x1], dist[y0:y1, x0:x1]
    al = np.clip((L - 20) / 28.0, 0, 1)
    al[L <= 20] = 0
    m = ndimage.binary_opening(al > 0, np.ones((2, 2)))
    if not m.any():
        return None
    al = np.where(m, al, 0)
    ys, xs = np.where(al > 0)
    Y0, Y1, X0, X1 = ys.min(), ys.max() + 1, xs.min(), xs.max() + 1
    av = (al[Y0:Y1, X0:X1] * 255).astype(np.uint8)
    rgb = despill(blk[Y0:Y1, X0:X1], av)
    return Image.fromarray(np.dstack([rgb, av]), 'RGBA')


def despill(rgb, alpha):
    """Pull the magenta key back out of anti-aliased rim pixels.

    Rim only. ToQ 5gou is a PINK suit on a magenta key, so every interior pixel of him
    satisfies the spill test too -- correcting those flattens the whole stance to near
    black, which is what the first pass through slice_grid.py did to row 10.
    """
    out = rgb.astype(float).copy()
    g = out[..., 1]
    spill = (out[..., 0] > g + 12) & (out[..., 2] > g + 12)
    solid = alpha > 0
    rim = solid & ~ndimage.binary_erosion(solid, np.ones((3, 3)), iterations=2)
    spill &= rim
    for c in (0, 2):
        ch = out[..., c]
        ch[spill] = np.minimum(ch[spill], g[spill] + 12)
    return np.clip(out, 0, 255).astype(np.uint8)


def build(a, dist, dividers=None):
    dividers = dividers or {}
    return [[figure(a, dist, r, s, e) for s, e in clusters(dist, r, dividers.get(r, ()))]
            for r in range(len(ROWS) - 1)]


def contact(grid, out):
    rows = [[im for im in band if im] for band in grid]
    W = max(sum(i.width * 2 + 6 for i in r) for r in rows if r) + 46
    H = sum(max((i.height * 2 for i in r), default=20) + 22 for r in rows)
    sheet = Image.new('RGBA', (W, H), (20, 20, 26, 255))
    d = ImageDraw.Draw(sheet)
    y = 0
    for ri, r in enumerate(rows):
        rh = max((i.height * 2 for i in r), default=20)
        x = 40
        d.text((3, y + rh // 2), f'R{ri}', fill=(255, 214, 120, 255))
        for ci, im in enumerate(r):
            big = im.resize((im.width * 2, im.height * 2), Image.NEAREST)
            sheet.paste(big, (x, y + 14), big)
            d.text((x + 1, y + 1), str(ci), fill=(120, 200, 255, 255))
            x += big.width + 6
        y += rh + 22
    sheet.save(out)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--probe', action='store_true')
    ap.add_argument('--dump')
    ap.add_argument('--atlas', action='store_true')
    ap.add_argument('--map', default='rowmaps/toq1gou.json')
    ap.add_argument('--target-h', type=float, default=86.0)
    args = ap.parse_args()

    a, dist, dividers = load()
    grid = build(a, dist, dividers)

    if args.probe:
        for r, band in enumerate(grid):
            sizes = ' '.join(f'{i}:{im.width}x{im.height}' if im else f'{i}:--'
                             for i, im in enumerate(band))
            print(f'ROW {r:>2} ({len(band):>2}) {sizes}')

    if args.dump:
        os.makedirs(args.dump, exist_ok=True)
        for r, band in enumerate(grid):
            for c, im in enumerate(band):
                if im:
                    im.save(f'{args.dump}/r{r}_f{c}.png')
        contact(grid, f'{args.dump}/contact.png')
        print(f'dumped -> {args.dump}/')

    if args.atlas:
        rowmap = json.load(open(ROOT / args.map, encoding='utf-8'))
        PAD, anims, packed = 2, {}, []
        for name, cells in rowmap['anims'].items():
            ims = []
            for r, f in cells:
                if r >= len(grid) or f >= len(grid[r]) or grid[r][f] is None:
                    raise SystemExit(f'{name}: row {r} figure {f} does not exist '
                                     f'(row {r} has {len(grid[r]) if r < len(grid) else 0})')
                ims.append(grid[r][f])
            packed.append((name, ims))
        W = max(sum(i.width + PAD for i in ims) for _, ims in packed) + PAD
        H = sum(max(i.height for i in ims) + PAD for _, ims in packed) + PAD
        sheet = Image.new('RGBA', (W, H), (0, 0, 0, 0))
        y = PAD
        for name, ims in packed:
            x, fr = PAD, []
            for im in ims:
                sheet.paste(im, (x, y), im)
                fr.append({'x': x, 'y': y, 'w': im.width, 'h': im.height})
                x += im.width + PAD
            anims[name] = fr
            y += max(i.height for i in ims) + PAD
        d = ROOT / 'assets' / CHARID
        d.mkdir(parents=True, exist_ok=True)
        sheet.save(d / 'sheet.png')
        tall = max(f['h'] for f in anims['idle'])
        scale = round(args.target_h / tall, 4)
        json.dump({'image': 'sheet.png', 'scale': scale,
                   'fps': rowmap.get('fps', {}), 'anims': anims},
                  open(d / 'atlas.json', 'w', encoding='utf-8'), indent=1)
        small = [(n, f["w"], f["h"]) for n, fs in anims.items() for f in fs
                 if f['w'] < 12 or f['h'] < 14]
        print(f'wrote {d}/sheet.png {sheet.size} | {len(anims)} anims | '
              f'{sum(len(v) for v in anims.values())} frames | scale {scale}')
        if small:
            print(f'  ! {len(small)} sliver frame(s), roster_test will fail: {small[:6]}')


if __name__ == '__main__':
    main()
