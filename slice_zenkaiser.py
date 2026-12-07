#!/usr/bin/env python3
"""
Slice Zenkaizer (Kaito Goshikida) out of `zenkaiser -2.png` into assets/zenkaiser/.

Why this is not slice_grid.py
-----------------------------
`zenkaizer_wiring_guide.md` §5 specifies a 1024x4480 canvas of 16x28 uniform 64x160
cells on a pure #FF00FF key. The art is 948x1659, 27 rows of UNEVEN height (45..70px),
15 header columns, and the key is a lossily-compressed rgb(230,9,219) with thousands of
near-magenta shades. A 16x28 uniform division of this file cuts every row in the wrong
place, so every number below was read off the art by probe_zenkaiser.py instead.

What the sheet really has
-------------------------
  * a label gutter at x < 99, closed by a full-height vertical rule at x=99
  * a numbered header strip at y < 33, underlined at y=31
  * rows separated by clean magenta gaps (no white rules -- unlike ToQ #1's sheet)
  * poses that do NOT sit on the header's column grid, so rows are indexed by CONTENT
    CLUSTER (the Nth figure in the row) exactly as slice_toq1.py does

    python slice_zenkaiser.py --probe          # cluster inventory per row
    python slice_zenkaiser.py --dump out/      # every figure + a contact sheet
    python slice_zenkaiser.py --atlas          # write assets/zenkaiser/
"""
import argparse
import json
import os
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw
from scipy import ndimage

ROOT = Path(__file__).parent
SRC = ROOT.parent / 'zenkaiser -2.png'
CHARID = 'zenkaiser'

# --- sheet geometry, measured by probe_zenkaiser.py ------------------------------------
KEY = np.array([230, 9, 219])           # the sheet's magenta, read off the art
GUTTER_X, RIGHT_X, HEADER_Y = 101, 946, 33

# Row bands as (y0, y1), taken from the magenta gaps between rows. Heights run 45..70px:
# the finisher row is drawn taller than the rest, so a uniform division is impossible.
ROWS = [
    (39, 91),      # 0  idle & walk
    (100, 151),    # 1  run & jump
    (164, 211),    # 2  jabs & tilts
    (218, 272),    # 3  heavies & up-tilt
    (281, 330),    # 4  aerials
    (338, 390),    # 5  defence & damage
    (402, 450),    # 6  base specials -- Geartlinger & Crank Tackle
    (459, 509),    # 7  base specials -- Rainbow Vault & Secchan Alert
    (520, 572),    # 8  gear activation
    (581, 629),    # 9  Juran gear normals
    (639, 687),    # 10 Juran gear specials
    (698, 744),    # 11 Gaon gear normals
    (756, 804),    # 12 Gaon gear specials
    (816, 864),    # 13 Magine gear normals
    (872, 923),    # 14 Magine gear specials
    (931, 984),    # 15 Vroon gear specials
    (988, 1041),   # 16 Super Zenkaizer transformation
    (1051, 1100),  # 17 Super idle & walk
    (1105, 1157),  # 18 Super run & jump
    (1168, 1218),  # 19 Super normals (Zenkai Tenlance)
    (1229, 1277),  # 20 Super aerials
    (1284, 1335),  # 21 Super defence & damage
    (1346, 1394),  # 22 Super specials
    (1397, 1467),  # 23 Super finisher
    (1479, 1532),  # 24 projectiles & FX, part 1
    (1543, 1593),  # 25 projectiles & FX, part 2
    (1603, 1655),  # 26 HUD, skins & gears
]

# How wide a magenta gap has to be to end a figure. Rows whose poses trail a long prop --
# a drawn sword, the Tenlance, the Vroon locomotive, a crescent slash -- need a wider gap
# or the prop is cut off as its own figure. Rows of small tightly packed items need a
# narrower one. Measured off --probe, per row.
GAP = 5
GAP_ROW = {0: 3, 2: 3, 4: 3, 9: 3, 11: 3, 13: 3, 17: 3, 19: 4, 20: 3, 24: 3, 25: 3, 26: 3}
# Minimum cluster width -- rejects compression crumbs without dropping a thin gear icon.
MINW = 8
# Rows whose content is deliberately one wide piece rather than a strip of poses: the FX
# and HUD strips, cut by explicit rectangle in extract_zenkaiser_fx.py.
WIDE_OK = {24, 25, 26}

# Nominal pose pitch, for rows where the poses OVERLAP and leave no magenta gap at all.
# Super Zenkaizer carries the Zenkai Tenlance horizontally and it reaches well into the
# next pose along, so the whole of ROW 17 reads as two runs of 273px and 372px and the
# median-based splitter never fires (it needs three runs to have a median). Where a pitch
# is given, any run wider than 1.55x it is cut into round(w / pitch) pieces at its
# emptiest interior columns regardless of how few runs the row has. Values are the row's
# own typical pose width, read off --probe.
PITCH_ROW = {6: 62, 15: 78, 16: 62, 17: 92, 19: 90, 22: 72, 23: 58}


def load():
    """Read the sheet with the lattice erased back to key."""
    a = np.asarray(Image.open(SRC).convert('RGB')).astype(int)
    H, W = a.shape[:2]
    out = a.copy()
    out[:HEADER_Y, :] = KEY
    out[:, :GUTTER_X] = KEY
    out[:, RIGHT_X:] = KEY
    # The band gaps carry a lighter magenta ripple from compression; flatten them so a
    # pose whose foot touches the gap cannot bridge into the row below.
    keep = np.zeros(H, bool)
    for y0, y1 in ROWS:
        keep[y0:y1] = True
    out[~keep, :] = KEY
    dist = np.abs(out - KEY[None, None, :]).max(2)
    return out, dist


def clusters(dist, r):
    """Column runs of content in row r, merged across gaps narrower than the row's GAP."""
    y0, y1 = ROWS[r]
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
    gap = GAP_ROW.get(r, GAP)
    merged = []
    for s, e in runs:
        if merged and s - merged[-1][1] < gap:
            merged[-1][1] = e
        else:
            merged.append([s, e])
    merged = [b for b in merged if b[1] - b[0] >= MINW]

    # Poses that overlap in the artwork share a run with no gap in it at all. Split any
    # run far wider than the row's pitch at its emptiest interior columns, the same way
    # slice_toq1.py does. Rows in WIDE_OK are single wide ASSETS and must not be cut up.
    pitch = PITCH_ROW.get(r)
    if r in WIDE_OK or (pitch is None and len(merged) < 3):
        return [(s + GUTTER_X, e + GUTTER_X) for s, e in merged]
    dens = band.sum(0)
    if pitch is not None:
        med = pitch
    else:
        widths = sorted(e - s for s, e in merged)
        med = widths[len(widths) // 2]
    out = []
    for s, e in merged:
        w = e - s
        if w <= med * 1.55:
            out.append([s, e]); continue
        n = max(2, int(round(w / med)))
        seg = w / n
        cuts = []
        for k in range(1, n):
            c = int(s + seg * k)
            lo, hi = max(s + 6, c - int(seg * 0.32)), min(e - 6, c + int(seg * 0.32))
            cuts.append(lo + int(np.argmin(dens[lo:hi])) if hi > lo else c)
        edges = [s] + sorted(set(cuts)) + [e]
        for k in range(len(edges) - 1):
            if edges[k + 1] - edges[k] >= MINW:
                out.append([edges[k], edges[k + 1]])
    return [(s + GUTTER_X, e + GUTTER_X) for s, e in out]


def despill(rgb, alpha):
    """Pull the magenta key back out of anti-aliased rim pixels.

    Rim only, 2px. Kaito's Magine gear tints him PINK and his suit is red-on-white, so an
    unrestricted spill test catches interior pixels too and flattens whole stances to
    near-black -- the defect slice_toq1.py's docstring records on ToQ 5gou.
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


def figure(a, dist, r, x0, x1):
    """Trim one figure to its own content and key out the background."""
    y0, y1 = ROWS[r]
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


def build(a, dist):
    return [[figure(a, dist, r, s, e) for s, e in clusters(dist, r)]
            for r in range(len(ROWS))]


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
    ap.add_argument('--map', default='rowmaps/zenkaiser.json')
    ap.add_argument('--target-h', type=float, default=86.0)
    args = ap.parse_args()

    a, dist = load()
    grid = build(a, dist)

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
        print(f'wrote {d}/sheet.png {sheet.size} | {len(anims)} anims | '
              f'{sum(len(v) for v in anims.values())} frames | scale {scale}')
        small = [(n, f["w"], f["h"]) for n, fs in anims.items() for f in fs
                 if f['w'] < 12 or f['h'] < 14]
        if small:
            print(f'  ! {len(small)} sliver frame(s), roster_test will fail: {small[:6]}')


if __name__ == '__main__':
    main()
