#!/usr/bin/env python3
"""Slice RyusoulRed's v3 sheets.

The v2 wiring guide describes a "dual-sheet" split -- `ryusoulred v3.png` for movement
and physics, `ryusoulred v3-1.png` for specials and armour -- and a connected-component
slicer keyed on pure `#FF00FF`. None of that survives contact with the delivered art,
so everything below is measured instead. See the sprite-sheet-specs-drift note.

  base   ../ryusoulred v3.png    916 x 1717  key rgb(240,12,228)
  refine ../ryusoulred v3-1.png  916 x 1717  key rgb(228,0,228)

What the art actually is:

  * BOTH sheets carry the SAME twelve labelled rows (IDLE & WALK ... HUD WEAPONS &
    SOULS). `v3-1` is a redraw of `v3`, not a second half of it -- it holds more FX
    frames (columns 12-15 are populated where `v3` leaves them empty) and cleaner
    poses. `v3-1` is therefore the sheet that ships; `v3` stays defined here so the
    two can be probed side by side.
  * Neither key is `#FF00FF`. Both are noisy: an exact-equality chroma test marks the
    whole field as ink and returns one 916x1717 "sprite".
  * The header numbers sixteen columns, but the artist did not draw on that lattice --
    row 0 holds 11 poses, row 6 holds 13, row 8 holds 5. A 16-column cut is meaningless.
  * The stance armour (Katasoul shield, Ankylo gauntlets, Omo spikes) is all drawn in
    ROW 6 of the same sheet. Stance switching is a frame choice, not a sheet swap.

Cells are indexed `[band, figure]` -- the Nth ink cluster in a band.

Usage:
  slice_ryusoulred.py refine --probe
  slice_ryusoulred.py refine --dump _ryufigs/refine
  slice_ryusoulred.py refine --atlas ryusoulred --map rowmaps/ryusoulred.json
"""
import argparse
import json
import os

import numpy as np
from PIL import Image

import slice_grid
from slice_abared import clusters, runs_of, thinnest
from slice_gaored import contact

Image.MAX_IMAGE_PIXELS = None

# ---------------------------------------------------------------- sheet geometry
# The label gutter ends at x=85 and the field runs to the right edge rule at x=915;
# both read straight off the drawn vertical rules.
FIELD = (88, 913)

SHEETS = {
    'refine': dict(
        src='../ryusoulred v3-1.png',
        key=(228, 0, 228),
        gap=3,
        # The drawn horizontal rules. Found as the rows where a desaturated line spans
        # most of the field; every one of the twelve bands is bounded by a real rule on
        # this sheet, so nothing here is a guessed gutter centre.
        rows=[31, 165, 304, 438, 574, 708, 844, 986, 1128, 1265, 1407, 1557, 1716],
        bandopts={
            # GROUND NORMALS 1. Two poses draw their own effect clear of the body -- the
            # backhand's arc sits in a 6px gap right of the fist, and the crouching
            # thrust's streak runs 45px past his boot -- so the suit core counts each as
            # two poses and the cut lands between a fighter and his own swing. Measured:
            # five thrusts, the muzzle star, the stance, the crouch, then three FX cells.
            2: dict(edges=[96, 173, 245, 309, 369, 439, 517, 591, 726, 785, 842, 910]),
            # TYRAMIGO BITE. The 2nd and 3rd jaw poses part on a SINGLE zero column, which
            # the band's 3px merge gap closes again -- one 205px cell holding both. One
            # explicit cut is cheaper than dropping `gap` for the whole sheet.
            7: dict(cuts=(479,)),
            # SIDE SPECIAL. The Haya half is four poses -- the green-suited lunge and its
            # three fading silhouettes -- and NO profile splits them: the suit core is red
            # dominance and none of these are red, the wind streaks bridge every gap, and
            # the ghosts are drawn mid-stride so there is no baseline to read feet off.
            # Cut at the three ink troughs between the four green centres of mass.
            8: dict(cuts=(429, 484, 535)),
            # DOWN SPECIAL. Superseded by the v3 sheet's Ankylo frames (see BAND10_SRC),
            # but kept correct so the two can be compared: five brace poses, the mace
            # lunge, the raised mace, the swing, and the impact burst. The auto cut split
            # the first brace off its own shield and merged the swing into the burst.
            10: dict(edges=[96, 168, 243, 328, 393, 477, 613, 680, 745, 892]),
        },
    ),
    'base': dict(
        src='../ryusoulred v3.png',
        key=(240, 12, 228),
        gap=3,
        # This sheet draws its rules faintly and the art covers two of them outright,
        # so three of these are the centre of the band's own ink gutter rather than a
        # drawn line. Kept for comparison probes only -- `refine` is what ships.
        rows=[35, 166, 297, 430, 563, 696, 832, 964, 1097, 1230, 1364, 1520, 1716],
        bandopts={
            # DOWN SPECIAL. This is the band the atlas actually takes from this sheet:
            # v3 draws the Katasoul brace as the silver Archelon shell and gives the
            # Ankylo mace a clean four-frame swing, where v3-1 redraws the brace as a
            # dark spiked disc. Three braces, the raise, the swing, the slam and the
            # ground burst -- the last two part on a 9px trough the merge gap closed.
            10: dict(cuts=(533,)),
        },
    ),
}

# Which sheet each band of the shipped atlas is cut from. Everything is the v3-1 redraw
# except the down special, where the v3 Ankylo frames are the ones being used.
BAND_SRC = {10: 'base'}

for cfg in SHEETS.values():
    r = cfg['rows']
    cfg['bands'] = [(r[i], r[i + 1], *FIELD) for i in range(len(r) - 1)]
    for bi, opt in cfg.get('bandopts', {}).items():
        y0, y1, x0, x1 = cfg['bands'][bi]
        cfg['bands'][bi] = (opt.get('ytop', y0), opt.get('ybot', y1), x0, x1)


# ---------------------------------------------------------------- slicing
def load(cfg):
    """(rgb, distance-from-key, suit-core) with gutter, header and rules zeroed out.

    Same shape as slice_abared.load() and for the same reason: the furniture on these
    sheets -- the label gutter, the header strip, the row rules -- all sits on the
    MAGENTA AXIS, while the artwork does not. Testing distance-from-key alone keeps the
    rules as 2px "figures" that bridge every pose in a row into one blob.
    """
    a = np.array(Image.open(cfg['src']).convert('RGB')).astype(int)
    key = np.asarray(cfg['key'])
    d = np.abs(a - key[None, None, :]).max(2)
    r, g, b = a[..., 0], a[..., 1], a[..., 2]
    axis = np.abs(r - b) <= 40
    bg = axis & (g <= 45)
    glow = axis & (g > 45)
    x0, x1 = FIELD
    row = glow[:, x0:x1].mean(1) > 0.55
    for k in (-3, -2, -1, 0, 1, 2, 3):
        bg |= glow & np.roll(row, k)[:, None]
    rr = cfg['rows']
    for i in range(len(rr) - 1):
        y0, y1 = rr[i], rr[i + 1]
        band = glow[y0:y1, x0:x1]
        col = np.zeros(a.shape[1], bool)
        col[x0:x1] = band.mean(0) > 0.55
        for k in (-3, -2, -1, 0, 1, 2, 3):
            bg[y0:y1] |= glow[y0:y1] & np.roll(col, k)[None, :]
    d[bg] = 0
    # The red suit, used only to COUNT poses. Koh's suit clears red dominance easily
    # while his effects -- the white slash arcs, the blue Tricera lightning, the green
    # Haya wind, the gold Ptera wings -- do not, so the figures stay countable through
    # an effect that streaks the width of a row. Rows where the SUIT itself is not red
    # (row 6's black Omo and dark Katasoul variants, row 8's blue and green stance
    # lunges) set `core='feet'` in bandopts instead.
    body = np.where((r - np.maximum(g, b) > 38) & (r > 60) & ~bg, 255, 0)
    return a, d, body


def spans(name, bi):
    """The x spans band `bi` is cut into: measured `edges` if given, else clusters()."""
    cfg = SHEETS[name]
    a, d, body = load(cfg)
    y0, y1, x0, x1 = cfg['bands'][bi]
    opt = cfg.get('bandopts', {}).get(bi, {})
    e = opt.get('edges')
    if e:
        return list(zip(e, e[1:]))
    pick = lambda k, dflt: opt.get(k, cfg.get(k, dflt))
    return clusters(d, body, y0, y1, x0, x1, cfg['gap'],
                    corefrac=pick('corefrac', 0.26),
                    coregap=pick('coregap', 12),
                    core=pick('core', 'body'),
                    footfrac=pick('footfrac', 0.28),
                    cuts=opt.get('cuts', ()))


def slice_sheet(name):
    """grid[band][figure] -> RGBA cell."""
    cfg = SHEETS[name]
    a, d, body = load(cfg)
    grid = []
    for bi, (y0, y1, x0, x1) in enumerate(cfg['bands']):
        band = []
        opt = cfg.get('bandopts', {}).get(bi, {})
        e = opt.get('edges')
        if e:
            cells = list(zip(e, e[1:]))
        else:
            pick = lambda k, dflt: opt.get(k, cfg.get(k, dflt))
            cells = clusters(d, body, y0, y1, x0, x1, cfg['gap'],
                             corefrac=pick('corefrac', 0.26),
                             coregap=pick('coregap', 12),
                             core=pick('core', 'body'),
                             footfrac=pick('footfrac', 0.28),
                             cuts=opt.get('cuts', ()))
        for (cx0, cx1) in cells:
            band.append(slice_grid.cell_image(a, d, cx0, y0, cx1, y1,
                                              bounds=(x0, x1), bg=cfg['key'],
                                              growx=0.0, growy=0.02, minblob=12,
                                              thr=42,
                                              solo=bi in cfg.get('solobands', ())))
        grid.append([im for im in band if im])
    return grid, cfg


def combined_grid(primary='refine'):
    """The grid the atlas is built from: `primary` everywhere except BAND_SRC's bands.

    Both sheets carry the same twelve bands, so a band can be taken from either without
    the indices moving -- which is what lets the down special come off the v3 sheet
    while everything around it stays on the v3-1 redraw.
    """
    grids = {primary: slice_sheet(primary)[0]}
    for name in set(BAND_SRC.values()):
        if name not in grids:
            grids[name] = slice_sheet(name)[0]
    return [grids[BAND_SRC.get(bi, primary)][bi]
            for bi in range(len(grids[primary]))]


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
        # The shipped atlas is cut from BOTH sheets -- see combined_grid() -- so it does
        # not use the single-sheet `grid` probed above.
        grid = combined_grid(args.stance)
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
