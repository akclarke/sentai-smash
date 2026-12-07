#!/usr/bin/env python3
"""Slice the three GaoRed stance sheets.

The consolidated wiring guide specifies all three as `rows:24, cols:16, cellW:64,
cellH:128` on `assets/gaored/*.png`. None of that is true of the delivered art
(see the sprite-sheet-specs-drift note); measured with probe_gaored*.py:

  king      gaored v1-4.png       1024 x 1536  key rgb(232,0,240)
            THREE stacked sections, not one grid: 13 uniform rows on top, then a
            two-panel GROUND/AERIAL SPECIALS block, then a three-panel block
            (OTHER SPECIALS | AERIAL RECOVERY | PROJECTILES). Each panel has its
            own black label gutter, and the rows are ruled in near-black.
  muscle    gaored muscle v1-1.png 916 x 1717  key rgb(240,0,240)
            24 rows, ruled in a DARKER MAGENTA (~rgb(174,0,188)), uneven 56-130px.
  guardian  gaored guardian v1.jpg 338 x 1024  key rgb(128,104,160)
            24 rows on a muted violet field, ~40-44px pitch. This one was only ever
            delivered as a 338px JPEG -- a third the linear resolution of the other
            two -- so its frames come out ~20x32 and draw at ~2.7x. Its rules were
            measured at a looser threshold and two (y=747, y=787) are interpolated:
            the artwork covers them completely, but the pitch either side is exact.

Cells are indexed `[band, figure]` -- the Nth ink cluster in a band, NOT a grid
column, because none of the three sheets places its poses on a regular pitch.

Usage:
  slice_gaored.py king --probe
  slice_gaored.py muscle --dump _gaofigs/muscle
  slice_gaored.py king --atlas gaored --map rowmaps/gaored.json
"""
import argparse
import json
import os

import numpy as np
from PIL import Image, ImageDraw

import slice_grid

Image.MAX_IMAGE_PIXELS = None

# ---------------------------------------------------------------- sheet geometry
# Each band is (y0, y1, x0, x1). Bands are listed in the order the rowmaps index them.
# The y edges are rule midpoints from probe_gaored_rules.py; the x edges are panel
# boundaries from probe_gaored_cols.py, always INSIDE the black label gutter.

def grid_cols(x0, pitch, k0, k1):
    """Column edges of a ruled lattice, as measured from the sheet's own rules."""
    return [int(round(x0 + pitch * k)) for k in range(k0, k1 + 1)]


# The king sheet's whole lower half sits on ONE lattice: the header numbers 0..15 are
# centred at 116 + 51.63k, so the cell edges are 90.2 + 51.63k, and every vertical rule
# found by probe_gaored_cols.py lands within 2px of that. The side-by-side panels are
# just column ranges of it, with the black label gutters falling on the columns between.
KING_X, KING_P = 90.2, 51.63
KING_TOP = [23, 88, 154, 219, 273, 326, 391, 455, 520, 573, 634, 695, 748, 801]
KING_SPECIALS = [816, 881, 943, 1006, 1067, 1131]

SHEETS = {
    'king': dict(
        src='../gaored v1-4.png',
        key=(232, 0, 240),
        gap=4,
        # 0.22/0.06 -- the roster default -- let five cells reach far enough into the
        # neighbouring column to keep its pose as well (run, light2 and light3 all came
        # out as 74px doubles, the width of a fully grown cell). 0.26 horizontally with a
        # tighter 0.04 vertical window keeps the overhanging weapon without the neighbour.
        grow=(0.26, 0.04),
        neck=1.55,
        # THROW and KNOCKDOWN & GETUP. See `autobands` below: their poses are drawn lying
        # down, WIDER than the cell they sit in, so a lattice cut slices every one.
        autobands=(9, 11),
        # WALK / RUN. Its poses sit closer together than any other row on the sheet, so the
        # overhang allowance that keeps a raised sword elsewhere reaches the NEXT runner and
        # renders the frame doubled. `solo` keeps the largest blob, which on a run cycle is
        # always the runner -- there are no detached props on that row to lose.
        solobands=(1,),
        bands=(
            # 0-12  the main animation grid, one row per label, all 16 columns
            [(KING_TOP[i], KING_TOP[i + 1], grid_cols(KING_X, KING_P, 0, 16))
             for i in range(13)]
            # 13-17 GROUND SPECIALS -- left panel, lattice columns 0..7
            + [(KING_SPECIALS[i], KING_SPECIALS[i + 1], grid_cols(KING_X, KING_P, 0, 8))
               for i in range(5)]
            # 18-22 AERIAL SPECIALS -- right panel, lattice columns 10..16. Columns 8-9
            #       are that panel's own black label gutter.
            + [(KING_SPECIALS[i], KING_SPECIALS[i + 1], grid_cols(KING_X, KING_P, 10, 17))
               for i in range(5)]
            # 23-26 OTHER SPECIALS -- lattice columns 0..5, the panel frame cutting col 5
            + [(y0, y1, grid_cols(KING_X, KING_P, 0, 6))
               for y0, y1 in [(1147, 1215), (1215, 1280), (1280, 1348), (1348, 1412)]]
            # 27-30 AERIAL RECOVERY -- one tall off-lattice panel whose four poses run
            #       diagonally down it, so they share x and only separate in y. Split at
            #       the four gaps in its own ink profile.
            + [(y0, y1, None, 392, 623) for y0, y1 in
               [(1159, 1220), (1220, 1290), (1310, 1385), (1398, 1472)]]
            # 31-35 PROJECTILES / EFFECTS -- off-lattice; the FX are well separated so
            #       their own gutters find them
            + [(y0, y1, None, 630, 1022) for y0, y1 in
               [(1147, 1207), (1207, 1268), (1268, 1325), (1325, 1382), (1382, 1438)]]
            # 36    IMPACT EFFECTS
            + [(1451, 1519, None, 630, 1022)]
        ),
    ),
    'muscle': dict(
        src='../gaored muscle v1-1.png',
        key=(240, 0, 240),
        gap=4,
        grow=(0.26, 0.04),
        # RUN, and POWER STANCES (the aura is wider than the figure and bridges to the
        # next one). Same reason as the king's run row -- see `solobands` there.
        solobands=(2, 22),
        # 24 rows. The rule at y=479 sits under the neutral-heavy flame and only reads
        # at 78% coverage, so it is listed explicitly rather than found at the default
        # 85% cut the other 23 clear.
        rows=[24, 84, 140, 196, 251, 308, 366, 422, 479, 545, 609, 667, 734, 805,
              871, 936, 1000, 1067, 1140, 1221, 1290, 1381, 1471, 1586, 1716],
        # 16 columns at 107 + 50.67k. The eight vertical rules the LOWER rows draw
        # (568..914, pitch 49.43) look like the lattice and are not -- they belong to the
        # FX rows' own sub-grid, and extrapolating them back put column 0 at x=123 when
        # the artwork on every character row starts at x=101. That 22px sliced the first
        # pose of half the sheet in half (idle[0] lost 52% of its left border to a
        # straight cut). The pitch is the header's; the origin was fitted by minimising
        # cut-and-doubled frames across the whole rowmap.
        cols=grid_cols(107, 50.67, 0, 16),
    ),
    'guardian': dict(
        src='../gaored guardian v1.jpg',
        key=(128, 104, 160),
        gap=2,          # the sheet is a third the scale, so gutters are a third as wide
        field=(38, 338),
        rows=[14, 58, 103, 147, 192, 236, 280, 325, 369, 413, 458, 502, 543, 585,
              627, 667, 707, 747, 787, 827, 867, 906, 945, 984, 1023],
        # NO LATTICE. The sheet is ruled in eight cells of 37.6px (the header numbers
        # sixteen but the artist drew on every second boundary), and then some of those
        # cells hold two or three poses -- the jab chain's first cell holds three. So
        # neither a 16-column nor an 8-column cut gives one cell per pose; the figures
        # are found from their own gutters instead, with `neck` splitting the packed
        # cells. Cross-checked against magnified crops of rows 0, 1, 4 and 6.
        neck=1.55,
        # ...but the lattice is still DRAWN, so rule_mask still has to know where it is
        # or a rule ends up inside a cell as a 2px bar down the middle of the frame.
        # These are the dark columns measured off the near-empty rows.
        rulecols=grid_cols(37.5, 37.66, 0, 8),
        # This sheet keys twice: the drawn cells sit on a muted violet, and every cell
        # the artist left unused is filled with the usual bright magenta instead. Both
        # are background -- without the second key the magenta blanks slice as solid
        # 19x43 "frames".
        keys2=[(240, 0, 240)],
        # The cells are ruled tight around the poses, so the overhang allowance the
        # other two sheets need would reach into the neighbouring cell here.
        grow=(0.06, 0.02),
    ),
}

for cfg in SHEETS.values():
    if 'bands' not in cfg:
        r, cols = cfg['rows'], cfg.get('cols')
        cfg['bands'] = [(r[i], r[i + 1], cols, *((cols[0], cols[-1]) if cols else cfg['field']))
                        for i in range(len(r) - 1)]
# Normalise every band to (y0, y1, cols_or_None, x0, x1).
for cfg in SHEETS.values():
    norm = []
    for b in cfg['bands']:
        if len(b) == 3:
            y0, y1, cols = b
            norm.append((y0, y1, cols, cols[0], cols[-1]))
        else:
            norm.append(b)
    cfg['bands'] = norm

# `autobands` drops a lattice row back to gutter-cutting. Both sheets have rows the
# lattice is simply wrong for -- the prone knockdown poses lie WIDER than a cell, and the
# aura panels (HYAKUJUU GATTAI LEVEL UP, GAO MUSCLE POWER UP, POWER STANCES) draw a figure
# inside a flame that is half a cell wider again, so a lattice cut takes a straight slice
# out of every one of them.
for cfg in SHEETS.values():
    for i in cfg.get('autobands', ()):
        y0, y1, cols, x0, x1 = cfg['bands'][i]
        cfg['bands'][i] = (y0, y1, None, x0, x1)
        cfg.setdefault('rulecols', cols)


# ---------------------------------------------------------------- slicing
def load(cfg):
    a = np.array(Image.open(cfg['src']).convert('RGB')).astype(int)
    key = np.asarray(cfg['key'])
    # Distance from the key, exactly as slice_grid measures it -- but the black label
    # gutters and section headers are FURTHER from a magenta key than any sprite is, so
    # they would read as the brightest ink on the sheet. Bands never span a gutter (the
    # x bounds above stop short of one), and the near-black rules between rows are
    # dropped here so a rule can never be mistaken for a pose.
    d = np.abs(a - key[None, None, :]).max(2)
    for k2 in cfg.get('keys2', []):
        d = np.minimum(d, np.abs(a - np.asarray(k2)[None, None, :]).max(2))
    d[a.max(2) < 42] = 0        # black label gutters and section headers
    d[rule_mask(a, key, cfg)] = 0
    return a, d


def rule_mask(a, key, cfg):
    """Pixels belonging to the sheet's lattice rather than to a pose.

    The rules are a DIMMED KEY -- rgb(100,0,108) or rgb(174,0,188) against a
    rgb(232,0,240) key -- so they sit FURTHER from the key than a red suit does and
    slice as 2px-wide "figures", one per column edge, if nothing removes them.

    Colour alone cannot remove them: the darkest shadow pixels of the suit are dim
    purple too, and keying those out eats the figure's own outline (measured: the idle
    pose loses 11 of its 66 rows). So the test is colour AND POSITION -- a rule pixel
    is a dimmed-key pixel lying within REACH px of a band edge or a column edge this
    sheet was measured to rule. Artwork crossing a rule keeps everything either side of
    it, and cell_image's blob labelling closes the gap.

    REACH is 4, not 2, because the lattice is nominal: the fitted pitch reproduces the
    measured rules to within 2px over the top section but drifts to 4px by the aerial
    panel at the sheet's right edge, and a rule missed by one pixel draws as a black
    bar straight down the middle of the frame.
    """
    REACH = 4
    r, g, b = a[..., 0], a[..., 1], a[..., 2]
    hi = np.maximum(r, b)
    axis = abs(int(key[0]) - int(key[2]))
    dim = ((g <= int(key[1]) + 45) & (np.abs(r - b) <= axis + 26) &
           (hi < int(max(key)) - 30) & (hi > 24))
    m = np.zeros(a.shape[:2], bool)
    H, W = m.shape
    for (y0, y1, cols, x0, x1) in cfg['bands']:
        for y in (y0, y1):
            m[max(0, y - REACH):min(H, y + REACH + 1), x0:x1] = True
        for c in (cols or cfg.get('rulecols') or []):
            m[y0:y1, max(0, c - REACH):min(W, c + REACH + 1)] = True
    return m & dim


def clusters(d, y0, y1, x0, x1, gap, thr=60, min_w=4, min_ink=6, neck=0.0):
    """Column runs of ink inside one band, merged across gutters narrower than `gap`.

    `neck` splits over-wide runs. The guardian sheet needs it: the artist ruled it in
    eight cells but then packed two or three poses into some of them (the jab chain's
    first cell holds three), so neither the lattice nor a plain gutter split gives one
    cell per pose. A run more than `neck` times the band's median is cut at its
    emptiest interior column, repeatedly, until every piece is within tolerance.
    """
    ink = (d[y0:y1, x0:x1] > thr).sum(0)
    occ = ink >= 2
    runs, s = [], None
    for i, v in enumerate(occ):
        if v and s is None:
            s = i
        elif not v and s is not None:
            runs.append([s, i])
            s = None
    if s is not None:
        runs.append([s, len(occ)])
    merged = []
    for r in runs:
        if merged and r[0] - merged[-1][1] <= gap:
            merged[-1][1] = r[1]
        else:
            merged.append(r)
    merged = [r for r in merged if r[1] - r[0] >= min_w and ink[r[0]:r[1]].sum() >= min_ink]

    if neck > 0 and len(merged) >= 2:
        widths = sorted(r[1] - r[0] for r in merged)
        med = widths[len(widths) // 2]
        out = []
        for r in merged:
            stack = [r]
            while stack:
                a_, b_ = stack.pop()
                w = b_ - a_
                # only split where a whole extra pose could fit, and only at a column
                # carrying far less ink than the run's average -- a cut through a limb
                # would show as a hard edge, which is the thing this is avoiding
                n = int(round(w / med)) if med else 1
                if w <= med * neck or n < 2 or w < min_w * 2:
                    out.append((a_, b_))
                    continue
                seg = w / n
                lo = int(a_ + seg - seg * 0.35)
                hi = int(a_ + seg + seg * 0.35)
                lo, hi = max(a_ + min_w, lo), min(b_ - min_w, hi)
                if hi <= lo:
                    out.append((a_, b_))
                    continue
                cut = lo + int(np.argmin(ink[lo:hi]))
                if ink[cut] > ink[a_:b_].mean() * 0.55:
                    out.append((a_, b_))
                    continue
                stack.append((cut, b_))
                stack.append((a_, cut))
        merged = sorted(out)
    return [(x0 + a_, x0 + b_) for a_, b_ in merged]


def slice_sheet(name):
    """grid[band][figure] -> RGBA cell or None.

    A band with a column list is cut on the lattice, letting cell_image's grown window
    recover a pose that overhangs its cell (the shared path every shipped character
    was sliced with). A band with none has its figures found from their own gutters,
    which is the only thing that works on the king sheet's three off-lattice FX panels.
    """
    cfg = SHEETS[name]
    a, d = load(cfg)
    grid = []
    for bi, (y0, y1, cols, x0, x1) in enumerate(cfg['bands']):
        band = []
        if cols:
            for c in range(len(cols) - 1):
                gx, gy = cfg.get('grow', (0.22, 0.06))
                im = slice_grid.cell_image(a, d, cols[c], y0, cols[c + 1], y1,
                                           bounds=(x0, x1), bg=cfg['key'],
                                           growx=gx, growy=gy, minblob=12, thr=42,
                                           solo=bi in cfg.get('solobands', ()))
                band.append(im)
        else:
            for (cx0, cx1) in clusters(d, y0, y1, x0, x1, cfg['gap'], neck=cfg.get('neck', 0.0)):
                band.append(slice_grid.cell_image(a, d, cx0, y0, cx1, y1,
                                                  bounds=(x0, x1), bg=cfg['key'],
                                                  growx=0.0, growy=0.02, minblob=12,
                                                  thr=42))
        grid.append(band)
    return grid, cfg


# ---------------------------------------------------------------- reporting
def contact(grid, out, cols_per_row=None):
    rows = [[im for im in band if im] for band in grid]
    W = max(sum(i.width + 6 for i in r) for r in rows if r) + 70
    H = sum(max([i.height for i in r] + [10]) + 16 for r in rows)
    sheet = Image.new('RGBA', (W, H), (22, 22, 28, 255))
    dr = ImageDraw.Draw(sheet)
    y = 0
    for ri, r in enumerate(grid):
        r = [im for im in r if im]
        h = max([i.height for i in r] + [10])
        x = 56
        for ci, im in enumerate(r):
            sheet.paste(im, (x, y + h - im.height), im)
            dr.rectangle([x - 1, y + h - im.height - 1, x + im.width, y + h],
                         outline=(70, 70, 90, 255))
            dr.text((x + 1, y + h + 2), str(ci), fill=(120, 200, 255, 255))
            x += im.width + 6
        dr.text((3, y + h // 2), f'B{ri}', fill=(255, 214, 120, 255))
        y += h + 16
    sheet.save(out)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('stance', choices=sorted(SHEETS))
    ap.add_argument('--probe', action='store_true')
    ap.add_argument('--dump')
    ap.add_argument('--atlas')
    ap.add_argument('--map')
    ap.add_argument('--target-h', type=float, default=86.0)
    args = ap.parse_args()

    grid, cfg = slice_sheet(args.stance)
    total = sum(1 for b in grid for im in b if im)
    print(f'{cfg["src"]}  key rgb{cfg["key"]}  {len(grid)} bands, {total} cells')
    if args.probe:
        for r, band in enumerate(grid):
            sizes = ' '.join(f'{im.width}x{im.height}' if im else '--' for im in band)
            print(f'  B{r:2d} ({len(band):2d}): {sizes}')

    if args.dump:
        os.makedirs(args.dump, exist_ok=True)
        for r, band in enumerate(grid):
            for c, im in enumerate(band):
                if im:
                    im.save(f'{args.dump}/b{r}_f{c}.png')
        contact(grid, f'{args.dump}/contact.png')
        print(f'dumped -> {args.dump}/ (+ contact.png)')

    if args.atlas and args.map:
        rowmap = json.load(open(args.map, encoding='utf-8'))
        PAD, packed = 2, []
        for anim, cells in rowmap['anims'].items():
            ims = []
            for r, c in cells:
                if r >= len(grid) or c >= len(grid[r]) or grid[r][c] is None:
                    raise SystemExit(f'{anim}: cell B{r} f{c} is empty '
                                     f'(band has {len(grid[r]) if r < len(grid) else 0})')
                ims.append(grid[r][c])
            packed.append((anim, ims))
        W = max(sum(i.width + PAD for i in ims) for _, ims in packed) + PAD
        H = sum(max(i.height for i in ims) + PAD for _, ims in packed) + PAD
        sheet = Image.new('RGBA', (W, H), (0, 0, 0, 0))
        anims, y = {}, PAD
        for anim, ims in packed:
            x, fr = PAD, []
            for im in ims:
                sheet.paste(im, (x, y), im)
                fr.append({'x': x, 'y': y, 'w': im.width, 'h': im.height})
                x += im.width + PAD
            anims[anim] = fr
            y += max(i.height for i in ims) + PAD
        out = f'assets/{args.atlas}'
        os.makedirs(out, exist_ok=True)
        sheet.save(f'{out}/sheet.png')
        tall = max(f['h'] for f in anims['idle'])
        atlas = {'image': 'sheet.png', 'scale': round(args.target_h / tall, 4),
                 'fps': rowmap.get('fps', {}), 'anims': anims}
        for k in ('holdLast', 'animScale'):
            if k in rowmap:
                atlas[k] = rowmap[k]
        json.dump(atlas, open(f'{out}/atlas.json', 'w', encoding='utf-8'), indent=1)
        print(f'wrote {out}/sheet.png {sheet.size} | {len(anims)} anims | '
              f'{sum(len(v) for v in anims.values())} frames | '
              f'scale {atlas["scale"]} (idle {tall}px -> {args.target_h}px)')


if __name__ == '__main__':
    main()
