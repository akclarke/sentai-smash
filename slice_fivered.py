#!/usr/bin/env python3
"""
FiveRed-specific slicer for `fivered v1-3.png`.

Three things about this sheet break the shared slicers, all of them measured rather
than guessed (see MEASURED below):

1. THE BACKGROUND IS NOT PURE MAGENTA. The dominant colour is (243, 3, 248) and the
   sheet contains exactly THREE pixels of #FF00FF in 1.57M. slice_grid.detect_bg()
   picks the modal colour and keys against it with a tolerance, which copes -- but
   any exact-match keyer wipes out. `bg_mask()` below keys on the brief's tolerance
   rule (R > 225, G < 40, B > 225) so a re-export that shifts the magenta again does
   not silently produce solid-magenta frames.

2. THE LABEL GUTTER AND COLUMN HEADER ARE BAKED IN. Columns 0..82 are the black
   row-label strip and rows 0..24 are the column-number header. Both are cropped
   BEFORE keying -- keying first traps the closed label-panel interiors as opaque
   black, which is the established rule on this project.

3. THE ROWS ARE NOT A UNIFORM PITCH AND THE ART BLEEDS ACROSS THEM. Segmenting by
   content gaps merges rows 5/6 and 21/22/23 (the cannon beam and the Iron Wall
   aura cross their boundaries). The GUTTER does not bleed, so the row boundaries
   are read off the white label text instead: find the text lines, cluster them into
   labels, cut halfway between label centres. That recovers all 27 rows.

Within a row, figures are found by content-gap segmentation rather than a fixed
16-column grid, because no row except row 0 fills all sixteen. rowmaps/fivered.json
indexes [row, figure] to match. The figure indices in that rowmap were derived from
this exact algorithm, but they have NOT been eyeballed against rendered output --
run `--dump` first and check the contact sheet before trusting a frame.

Usage:
  python slice_fivered.py "../fivered v1-3.png" --dump out/    # contact sheet first
  python slice_fivered.py "../fivered v1-3.png"                # then pack the atlas

After packing, FiveRed still needs two edits in game.js to go live:
  * add 'fivered' to ROSTER
  * add the fx names this script writes to FX_NAMES
and then `python build.py`.
"""
import sys, os, json
import numpy as np
from PIL import Image, ImageDraw

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from slice_grid import despill, key_distance

# ---- per-export geometry ----------------------------------------------------
# The gutter width and header height are DETECTED (they differ between exports:
# v1-3 has an 83px gutter, v1-1 a 112px one), but the row count and the label
# clustering gap have to be asserted, because a wrong gap silently returns the
# wrong number of rows rather than failing.
#
#   gap    -- how close two lines of gutter text must be to count as one label.
#             Measured by sweeping: v1-1 sits stably at 26 rows for gap 10 AND 11,
#             which is a real plateau. `fivered v1.png` has NO gap that yields its
#             visible 26 rows (the sweep jumps 29 -> 25), so it is not supported.
#   gapx   -- per-row override for the horizontal figure gap. Rows whose effects
#             span the full width bridge every pose into one blob; a wider gap does
#             not help, so those rows use SPLITS instead.
#   splits -- explicit x cuts inside a row, in pixels from the gutter edge.
SHEETS = {
    'fivered v1-3.png': dict(rows=27, gap=10, gapx={}, splits={}),
    'fivered v1-1.png': dict(rows=26, gap=10, gapx={}, splits={}),
}
DEFAULT_SHEET = 'fivered v1-3.png'
CFG = dict(SHEETS[DEFAULT_SHEET])
GUTTER = 83
HEADER = 25

def use_sheet(path):
    """Select the geometry for this export and detect its furniture."""
    global CFG, GUTTER, HEADER
    base = os.path.basename(path)
    if base not in SHEETS:
        raise SystemExit(f'{base} is not in SHEETS -- add its row count and clustering '
                         f'gap (sweep the gap and look for a plateau) before slicing.')
    CFG = dict(SHEETS[base])
    a = load_rgb(path)
    H, W, _ = a.shape
    m = bg_mask(a)
    GUTTER = next(x for x in range(W) if m[:, x].any())
    HEADER = next(y for y in range(H) if m[y, GUTTER:].any())
    print(f'{base}: gutter={GUTTER} header={HEADER} rows={CFG["rows"]} gap={CFG["gap"]}')
    return a

def load_rgb(path):
    return np.array(Image.open(path).convert('RGB')).astype(int)

def bg_mask(a):
    """The brief's tolerance key. `a` is HxWx3 int."""
    return (a[..., 0] > 225) & (a[..., 1] < 40) & (a[..., 2] > 225)

def bg_colour(a):
    """Modal background colour, for despill. Sampled from the keyed pixels only."""
    m = bg_mask(a)
    if not m.any():
        raise SystemExit('no background matched the tolerance key -- has the sheet been re-exported?')
    px = a[m]
    # pack to a single int so np.unique is cheap on 1.5M pixels
    packed = (px[:, 0] << 16) | (px[:, 1] << 8) | px[:, 2]
    vals, counts = np.unique(packed, return_counts=True)
    v = int(vals[counts.argmax()])
    return (v >> 16, (v >> 8) & 255, v & 255)

def row_bounds(a):
    """Row boundaries read off the white label text in the gutter.

    The gutter is white text on black, not a filled panel, so each detected run is
    one LINE of a label. Lines inside one label sit <=10px apart; the gap between
    two labels is much larger. Cluster, then cut halfway between label centres.
    """
    gut = a[:, 4:GUTTER - 12]
    white = (gut[..., 0] > 140) & (gut[..., 1] > 140) & (gut[..., 2] > 140)
    lit = white.sum(1)
    lines, s = [], None
    for y in range(len(lit)):
        if lit[y] > 0 and s is None:
            s = y
        elif lit[y] == 0 and s is not None:
            lines.append((s, y)); s = None
    if s is not None:
        lines.append((s, len(lit)))
    labels = []
    for (l0, l1) in lines:
        if labels and l0 - labels[-1][1] <= CFG['gap']:
            labels[-1][1] = l1
        else:
            labels.append([l0, l1])
    if len(labels) != CFG['rows']:
        raise SystemExit(f"expected {CFG['rows']} row labels in the gutter, found "
                         f"{len(labels)}. Re-check the clustering gap before slicing.")
    mid = [(l0 + l1) / 2 for l0, l1 in labels]
    bounds = [HEADER]
    bounds += [int(round((mid[i - 1] + mid[i]) / 2)) for i in range(1, len(mid))]
    bounds.append(a.shape[0] - 1)
    return bounds

def row_figures(a, dist, bg, y0, y1, gapx=7, minw=12, minpx=140, splits=()):
    """Segment one row band into figure images, left to right.

    `dist` is slice_grid.key_distance -- how far each pixel is from the key colour.
    The cut is made on the hard tolerance mask (stable), but the alpha is ramped off
    `dist` the way segment_rows.py does it, so anti-aliased edges stay soft instead
    of turning into a 1-bit cutout.
    """
    band = a[y0:y1, GUTTER:]
    bandd = dist[y0:y1, GUTTER:]
    fg = ~bg_mask(band)
    col = fg.sum(0)
    runs, cur, empty = [], None, 0
    for i in range(len(col)):
        if col[i] > 2:
            if cur is None:
                cur = i
            empty = 0
        elif cur is not None:
            empty += 1
            if empty >= gapx:
                if i - empty - cur >= minw:
                    runs.append((cur, i - empty))
                cur, empty = None, 0
    if cur is not None and len(col) - cur >= minw:
        runs.append((cur, len(col)))

    # Rows whose effects run the full width come back as ONE blob no matter how the
    # gap is tuned, because the effect physically touches every pose. Cut those by
    # hand at x positions read off the contact sheet.
    if splits:
        cut = []
        for (x0, x1) in runs:
            inner = sorted(v for v in splits if x0 < v < x1)
            for a_, b_ in zip([x0] + inner, inner + [x1]):
                if b_ - a_ >= minw:
                    cut.append((a_, b_))
        runs = cut

    out = []
    for (x0, x1) in runs:
        sub, subd = band[:, x0:x1], bandd[:, x0:x1]
        m = ~bg_mask(sub)
        if m.sum() < minpx:
            continue
        ys, xs = np.where(m)
        Y0, Y1, X0, X1 = ys.min(), ys.max() + 1, xs.min(), xs.max() + 1
        crop, cropd = sub[Y0:Y1, X0:X1], subd[Y0:Y1, X0:X1]
        aa = np.where(~bg_mask(crop), np.clip((cropd - 20) / 28.0, 0, 1), 0)
        rgb = despill(crop, bg)
        out.append(Image.fromarray(np.dstack([rgb, (aa * 255).astype(np.uint8)]), 'RGBA'))
    return out

def segment(path):
    a = use_sheet(path)
    bg = bg_colour(a)
    dist = key_distance(a, np.asarray(bg))
    bounds = row_bounds(a)
    grid = []
    for r in range(len(bounds) - 1):
        grid.append(row_figures(a, dist, bg, bounds[r], bounds[r + 1],
                                gapx=CFG['gapx'].get(r, 7),
                                splits=CFG['splits'].get(r, ())))
    return grid, bg, bounds

# ---------------------------------------------------------------- packing
def pack_atlas(grid, rowmap_path, out_dir, target_h=86.0, hold_last=()):
    rowmap = json.load(open(rowmap_path, encoding='utf-8'))
    def cell(r, c):
        if r >= len(grid) or c >= len(grid[r]):
            raise SystemExit(f'rowmap asks for r{r}f{c} but row {r} has '
                             f'{len(grid[r]) if r < len(grid) else 0} figures')
        return grid[r][c]

    packed = []
    for name, cells in rowmap['anims'].items():
        ims = [cell(r, c) for r, c in cells]
        if not ims:
            raise SystemExit(f'{name}: no frames')
        packed.append((name, ims))
    PAD = 2
    W = max(sum(i.width + PAD for i in ims) for _, ims in packed) + PAD
    H = sum(max(i.height for i in ims) + PAD for _, ims in packed) + PAD
    out = Image.new('RGBA', (W, H), (0, 0, 0, 0))
    anims, y = {}, PAD
    for name, ims in packed:
        x, fr = PAD, []
        for im in ims:
            out.paste(im, (x, y), im)
            fr.append({'x': x, 'y': y, 'w': im.width, 'h': im.height})
            x += im.width + PAD
        anims[name] = fr
        y += max(i.height for i in ims) + PAD
    os.makedirs(out_dir, exist_ok=True)
    out.save(f'{out_dir}/sheet.png')
    tall = max(f['h'] for f in anims['idle'])
    data = {'image': 'sheet.png', 'scale': round(target_h / tall, 4),
            'fps': rowmap.get('fps', {}), 'anims': anims,
            'holdLast': list(hold_last), 'animScale': {}}
    json.dump(data, open(f'{out_dir}/atlas.json', 'w'), indent=1)
    print(f'wrote {out_dir}/sheet.png {out.size} | {len(anims)} anims | '
          f'{sum(len(v) for v in anims.values())} frames | scale {round(target_h / tall, 4)}')
    # the roster test rejects anything this small as a sliver
    bad = [f"{n}[{i}] {f['w']}x{f['h']}" for n, fs in anims.items()
           for i, f in enumerate(fs) if f['w'] < 12 or f['h'] < 14]
    if bad:
        print('  WARNING degenerate frames (roster_test will fail): ' + ', '.join(bad[:8]))

def _trim(im):
    a = np.array(im)
    m = a[..., 3] > 24
    if not m.any():
        return im
    ys, xs = np.where(m)
    return Image.fromarray(a[ys.min():ys.max() + 1, xs.min():xs.max() + 1], 'RGBA')

def cut_fx(grid, rowmap, out_dir):
    """Derive a sprite by cutting a fractional window out of an extracted cell.

    Row 14 has no standalone blaster bolt: every shot on that row is drawn ATTACHED
    to a firing pose and joined to it through the gun barrel, so connected components
    cannot separate them, and taking a cell whole hands the engine a picture of
    FiveRed to fire across the stage. The window is given by hand and trimmed back to
    its own content. Same mechanism as slice_gokaired.py's `fxcuts`.

        "name": { "from": [r, f], "x": [x0, x1], "y": [y0, y1] }   -- fractions
    """
    names = []
    for name, spec in rowmap.get('fxcuts', {}).items():
        r, c = spec['from']
        if r >= len(grid) or c >= len(grid[r]):
            raise SystemExit(f'fxcut {name}: r{r}f{c} does not exist')
        im = grid[r][c]
        W, H = im.size
        x0, x1 = spec.get('x', (0.0, 1.0))
        y0, y1 = spec.get('y', (0.0, 1.0))
        box = (int(round(W * x0)), int(round(H * y0)),
               int(round(W * x1)), int(round(H * y1)))
        if box[2] - box[0] < 2 or box[3] - box[1] < 2:
            raise SystemExit(f'fxcut {name}: window is empty')
        out = _trim(im.crop(box))
        if out.width < 2 or out.height < 2:
            raise SystemExit(f'fxcut {name}: window has no content')
        out.save(f'{out_dir}/{name}.png')
        names.append(name)
        print(f'wrote {out_dir}/{name}.png {out.size}  (cut of r{r}f{c}, {W}x{H})')
    return names


def dump_fx(grid, rowmap_path, out_dir):
    rowmap = json.load(open(rowmap_path, encoding='utf-8'))
    os.makedirs(out_dir, exist_ok=True)
    names = []
    for name, (r, c) in rowmap.get('fx', {}).items():
        if r >= len(grid) or c >= len(grid[r]):
            raise SystemExit(f'fx {name}: r{r}f{c} does not exist')
        grid[r][c].save(f'{out_dir}/{name}.png')
        names.append(name)
        print(f"wrote {out_dir}/{name}.png {grid[r][c].size}  (from r{r}f{c})")
    names += cut_fx(grid, rowmap, out_dir)
    print('\nadd these to FX_NAMES in game.js:')
    print('  ' + ', '.join(f"'{n}'" for n in names))

def dump_contact(grid, out_dir):
    os.makedirs(out_dir, exist_ok=True)
    for r, figs in enumerate(grid):
        for c, im in enumerate(figs):
            im.save(f'{out_dir}/r{r:02d}_f{c:02d}.png')
        print(f'row {r:2d}: {len(figs):2d} figures  {[im.size for im in figs]}')
    rows = [f for f in grid if f]
    W = max(sum(i.width + 6 for i in r) + 50 for r in rows)
    H = sum(max(i.height for i in r) + 10 for r in rows)
    sheet = Image.new('RGBA', (W, H), (26, 26, 34, 255))
    d = ImageDraw.Draw(sheet)
    y = 0
    for r, figs in enumerate(grid):
        if not figs:
            continue
        x = 40
        for c, im in enumerate(figs):
            sheet.paste(im, (x, y), im)
            d.text((x + 1, y + 1), str(c), fill=(120, 200, 255, 255))
            x += im.width + 6
        d.text((2, y + 10), str(r), fill=(255, 214, 120, 255))
        y += max(i.height for i in figs) + 10
    sheet.save(f'{out_dir}/contact.png')
    print(f'\nwrote {out_dir}/contact.png -- check every index against rowmaps/fivered.json')

def fx_only(path, rowmap_path, out_dir):
    """Slice a sheet purely to harvest fx, packing no atlas.

    FiveRed is built from TWO exports: v1-3 supplies the fighter, v1-1 supplies art
    v1-3 never drew. Without this the only way to take a sprite off a second sheet
    would be to re-slice the whole character onto it.
    """
    grid, bg, bounds = segment(path)
    rowmap = json.load(open(rowmap_path, encoding='utf-8'))
    os.makedirs(out_dir, exist_ok=True)
    names = []
    for name, (r, c) in rowmap.get('fx', {}).items():
        if r >= len(grid) or c >= len(grid[r]):
            raise SystemExit(f'fx {name}: r{r}f{c} does not exist '
                             f'(row {r} has {len(grid[r]) if r < len(grid) else 0})')
        grid[r][c].save(f'{out_dir}/{name}.png')
        names.append(name)
        print(f'wrote {out_dir}/{name}.png {grid[r][c].size}  (from r{r}f{c})')
    names += cut_fx(grid, rowmap, out_dir)
    print('\nadd these to FX_NAMES in game.js:')
    print('  ' + ', '.join(f"'{n}'" for n in names))

if __name__ == '__main__':
    src = sys.argv[1] if len(sys.argv) > 1 else '../fivered v1-3.png'
    if '--fx-only' in sys.argv:
        fx_only(src, sys.argv[sys.argv.index('--fx-only') + 1],
                os.path.join(os.path.dirname(os.path.abspath(__file__)), 'assets', 'fx'))
        sys.exit(0)
    here = os.path.dirname(os.path.abspath(__file__))
    grid, bg, bounds = segment(src)
    print(f'background {bg} | {len(grid)} rows | '
          f'{sum(len(r) for r in grid)} figures')
    print(f'row bounds {bounds}')
    if '--probe' in sys.argv:
        sys.exit(0)
    if '--dump' in sys.argv:
        dump_contact(grid, sys.argv[sys.argv.index('--dump') + 1])
        sys.exit(0)
    rowmap = os.path.join(here, 'rowmaps', 'fivered.json')
    pack_atlas(grid, rowmap, os.path.join(here, 'assets', 'fivered'),
               hold_last=['jumpstart', 'jumpfall', 'landing', 'block', 'stance',
                          'earthcannon', 'ironwall', 'mirrorreflect', 'vectorcounter'])
    dump_fx(grid, rowmap, os.path.join(here, 'assets', 'fx'))
