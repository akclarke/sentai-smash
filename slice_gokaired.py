#!/usr/bin/env python3
"""
GokaiRed-specific slicer for `gokaired v1.png`.

Same family as slice_fivered.py, and it inherits that sheet's two headline problems
(non-pure magenta, baked-in label furniture) -- but it reads the row boundaries a
different and much sturdier way. All constants below are MEASURED, not guessed;
re-run `--probe` after any re-export.

1. THE BACKGROUND IS NOT PURE MAGENTA. Dominant colour is (250, 3, 251) and the
   sheet holds exactly 26 pixels of #FF00FF in 1.57M. Any exact-match keyer wipes
   out the whole sheet. `bg_mask()` uses the brief's tolerance rule
   (R > 225, G < 40, B > 225), which caught 68.0% of the sheet on measurement.

2. THE LABEL GUTTER AND COLUMN HEADER ARE BAKED IN. Columns 0..83 are the black
   row-label strip, rows 0..20 the column-number header. Both are cropped BEFORE
   keying -- keying first traps the closed label-panel interiors as opaque black,
   which is the established rule on this project.

3. ROW BOUNDARIES COME FROM THE GUTTER RULES, NOT THE LABEL TEXT. slice_fivered.py
   clusters white label *text* into labels and cuts halfway between label centres.
   That does not survive this sheet: the text-line gaps are bimodal here (labels run
   2-4 lines with 6-10px leading, but the inter-label gap collapses to 11-13px in the
   dense lower rows) so no single clustering gap recovers 25 rows -- 10 was measured
   giving 24, 14 giving 16.
   This gutter instead draws a full-width grey rule between every row panel, which is
   a far stronger signal: a scanline where >92% of the gutter's interior columns are
   non-black. That finds all 26 boundaries with band spans of 57..83px and no
   interpolation. The threshold has real margin -- 0.85 and 0.88 both return one
   spurious extra rule inside row 24 (the palette row's internal divider), and 0.92
   drops it while keeping every true rule.

4. THOSE RULES RUN THE FULL WIDTH OF THE SHEET, so the band must be cut OUTSIDE them,
   not at their centre. This is the subtle one and it is worth stating plainly: the
   separators are not gutter decoration, they span the art too (measured art-side
   coverage 0.96..1.00 on every rule, dropping to <=0.01 one scanline later). Cutting
   at the centre welds a 1-2px full-width grey strip onto every extracted cell. Grey
   is not background, so it survives the magenta key and lands in the atlas as a
   hairline across each frame; worse, at 2px thick it also clears the `col > 2`
   content test and BRIDGES figures that should segment apart. Cutting from one
   rule's last row to the next rule's first row fixed both -- the figure count went
   194 -> 197 and the widest merged blobs collapsed (row 12's tether 673px -> 400px,
   row 17's blade cluster 206px -> 31px). See row_bounds().

5. FIGURES ARE SEGMENTED BY CONTENT GAP, not a fixed 16-column grid, because only
   row 0 fills all sixteen columns. rowmaps/gokaired.json indexes [row, figure] to
   match. Rows that still defy this are called out in the rowmap:
     * row 12 (SABER HOOK) is one 400px object plus an anchor pose, not N frames --
       see the rowmap's `_row12` note before wiring the tether.
     * rows 19-20 (Standby / Fire Galleon Buster) have oversized frames, and row 20's
       "Rising Strike" is the Gokai Galleon itself, not a beam.
     * rows 3 and 6 need explicit SPLITS; row 24 needs a tighter gap. Both below.
     * the projectile SPRAY cells need connected-component extraction, not an x-cut --
       see objects() and the `--objects` mode.

Usage:
  python slice_gokaired.py "../gokaired v1.png" --probe          # constants only
  python slice_gokaired.py "../gokaired v1.png" --dump out/      # contact sheet FIRST
  python slice_gokaired.py "../gokaired v1.png" --objects 11,4 out/   # list a cell's parts
  python slice_gokaired.py "../gokaired v1.png"                  # then pack the atlas

Only `gokaired v1.png` can be packed -- it is the sole export carrying the HUD and
palette rows, and the rowmap is indexed against it. The other two slice and --dump
fine for comparison; see EXPECT_ROWS for what each one actually contains.

After packing, GokaiRed still needs two edits in game.js to go live:
  * add 'gokaired' to ROSTER
  * add the fx names this script writes to FX_NAMES
and then `python build.py`.
"""
import sys, os, json
import numpy as np
from scipy import ndimage
from PIL import Image, ImageDraw

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from slice_grid import despill, key_distance

# ---- MEASURED off gokaired v1.png (887x1774); re-run --probe if re-exported ----
# GUTTER and HEADER are auto-detected per sheet (the three Gokai exports disagree:
# v1 887x1774 gutter 84, v1-1 966x1628 gutter 85, v1-2 899x1749 gutter 84) -- these
# stay as the documented v1 values and as the fallback if detection ever fails.
GUTTER   = 84      # columns 0..83 are the black row-label strip
HEADER   = 21      # rows 0..20 are the black column-number strip
RULE_THR = 0.92    # fraction of gutter-interior columns that must be non-black
GAPX     = 7       # default run-break gap; rows 0-23 all sit on a 3..7 plateau

# Row count per sheet, so a mis-detection is caught rather than silently reindexing the
# rowmap. v1 is the definitive sheet; the other two are earlier exports kept only for
# comparison and are NOT interchangeable.
#
# Read off the gutter labels, and it does not match the brief. The brief says v1-1 is a
# "backup, rows 23-24 missing"; measured, v1-1 stops after ROW 21 GRABS & THROWS, so it
# is missing THREE rows (22 victory & taunt, 23 HUD, 24 palettes). It is v1-2 that is
# short by only the palette row -- it carries rows 0..22 plus the HUD row. So:
#   v1   25 rows  0..24   complete: HUD row 23 AND teammate palettes row 24
#   v1-2 24 rows  0..23   has the HUD row, no palettes
#   v1-1 22 rows  0..21   no victory, no HUD, no palettes
EXPECT_ROWS = {
    'gokaired v1.png':   25,
    'gokaired v1-1.png': 22,
    'gokaired v1-2.png': 24,
}
# Rows needing a tighter gap than GAPX, with the measured plateau that justifies it.
GAPX_ROW = {
    24: 5,   # palettes: at 7 the two black Ahim/Silver figures merge into one 91px cell.
             # 3..6 all return 6 figures, so 5 is the centre of the stable plateau.
}

# Cuts for blobs no gap setting can separate: on rows 3 and 6 the slash streak and the
# ground explosion carry >2px of content across EVERY column, so the run never breaks.
# Values are band-local x (i.e. sheet x minus GUTTER), taken at the occupancy minima
# between the figures -- row 3 dips to 12px at 451..461 and 526..535 between its three
# elements, row 6 dips to 8px at 649..662 between the explosion and the trailing figure.
SPLITS = {
    3: [452, 528],   # dash attack: crouch pose | lunge pose | trailing slash arc
    6: [658],        # down saber heavy: figure + ground burst | recovery pose
}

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
    packed = (px[:, 0] << 16) | (px[:, 1] << 8) | px[:, 2]
    vals, counts = np.unique(packed, return_counts=True)
    v = int(vals[counts.argmax()])
    return (v >> 16, (v >> 8) & 255, v & 255)

def measure_furniture(a):
    """Detect (gutter, header) -- the width of the label strip and the header height.

    Both are solid black panels, so they read as runs of mostly-dark columns/rows from
    the edge. v1 puts a 1px light border in column 0, so the column scan starts at 1.
    """
    dark = (a.max(2) < 60)
    H, W, _ = a.shape
    g = 1
    while g < W and dark[:, g].mean() > 0.5:
        g += 1
    h = 0
    while h < H and dark[h].mean() > 0.5:
        h += 1
    return (g if g > 20 else GUTTER), (h if h > 4 else HEADER)

def row_rules(a, gutter=None):
    """The full-width grey rules that separate the row panels, as (first, last) pairs.

    Columns 2..gutter-2 skips the panel's own 1px outer border, which would otherwise
    read as lit on every scanline. A rule is a scanline where nearly the whole gutter
    interior is non-black; label text never spans that far.
    """
    if gutter is None:
        gutter = measure_furniture(a)[0]
    lum = a[:, 2:gutter - 2].mean(2)
    lit = (lum > 45).mean(1)
    ys = np.where(lit > RULE_THR)[0]
    if len(ys) == 0:
        raise SystemExit('no gutter rules found -- check GUTTER/RULE_THR against the sheet')
    groups, cur = [], [int(ys[0]), int(ys[0])]
    for y in ys[1:]:
        if y - cur[1] <= 2:
            cur[1] = int(y)
        else:
            groups.append(tuple(cur)); cur = [int(y), int(y)]
    groups.append(tuple(cur))
    return groups

def row_bounds(a, gutter=None):
    """Row bands as (top, bottom), cut OUTSIDE the separator rules.

    The rules are not gutter-only decoration -- they run the full width of the sheet
    (measured art-side coverage 0.96..1.00 on every one of them, dropping to <=0.01 on
    the very next scanline). Cutting at the rule CENTRE, which is what the label-text
    approach in slice_fivered.py amounts to, therefore leaves a 1-2px full-width grey
    strip welded to the top or bottom of every extracted cell. That survives the
    magenta key -- grey is not background -- so it lands in the atlas as a hairline
    across each frame, and connected-component work sees it as a spurious object
    wider than the sprite itself.

    Cutting from one rule's last row to the next rule's first row drops it cleanly.
    """
    rules = row_rules(a, gutter)
    return [(rules[r][1] + 1, rules[r + 1][0]) for r in range(len(rules) - 1)]

def drop_rule_slivers(m, max_h=2):
    """Remove separator-rule remnants from a figure mask.

    Point 4 above cuts each band OUTSIDE the grey rules, but on most bands a 1px
    remnant of the rule still lands on the first or last scanline. It is thin, it
    spans most of the width, and it is disconnected from the art -- and it has to go
    BEFORE the bounding box is taken, for two separate reasons:

      * The box. One stray scanline at the top of a band pins Y0 to 0, so the frame
        is (character + gap + 1) tall instead of just the character. pack_atlas sets
        the atlas scale from FRAME height, so the fighter then draws at 59-79px where
        everyone else draws at 86 -- and by a different amount per frame, which reads
        in game as the sprite jittering in size. That was the whole of GokaiRed
        looking small and his idle/walk/run looking broken.
      * The bridging. The remnant runs the full width of the cell, so inside a cell
        it welds every separate object into one connected blob. The hook, the gatling
        spray and the mortar strip all came out as single fused objects for exactly
        this reason, which is why objects() could not split them.

    Only components no taller than `max_h` AND sitting on the band edge are dropped,
    so genuine thin art (a blade, a beam) in the middle of a cell is never touched.
    """
    lab, n = ndimage.label(m)
    if n <= 1:
        return m
    H = m.shape[0]
    out = m.copy()
    for k in range(1, n + 1):
        sel = lab == k
        ys = np.where(sel.any(1))[0]
        if len(ys) == 0:
            continue
        if (ys[-1] - ys[0] + 1) <= max_h and (ys[0] <= 1 or ys[-1] >= H - 2):
            out &= ~sel
    return out if out.any() else m

def row_figures(a, dist, bg, y0, y1, gapx=GAPX, minw=12, minpx=140, splits=(), gutter=GUTTER):
    """Segment one row band into figure images, left to right.

    `dist` is slice_grid.key_distance -- how far each pixel is from the key colour.
    The cut is made on the hard tolerance mask (stable), but the alpha is ramped off
    `dist` the way segment_rows.py does it, so anti-aliased edges stay soft instead
    of turning into a 1-bit cutout.
    """
    band  = a[y0:y1, gutter:]
    bandd = dist[y0:y1, gutter:]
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

    # subdivide any run a SPLITS entry falls inside (see the note on SPLITS above)
    if splits:
        cut = []
        for (x0, x1) in runs:
            inner = sorted(s for s in splits if x0 < s < x1)
            for a_, b_ in zip([x0] + inner, inner + [x1]):
                cut.append((a_, b_))
        runs = cut

    out = []
    for (x0, x1) in runs:
        sub, subd = band[:, x0:x1], bandd[:, x0:x1]
        m = drop_rule_slivers(~bg_mask(sub))
        if m.sum() < minpx:
            continue
        ys, xs = np.where(m)
        Y0, Y1, X0, X1 = ys.min(), ys.max() + 1, xs.min(), xs.max() + 1
        crop, cropd, mcrop = sub[Y0:Y1, X0:X1], subd[Y0:Y1, X0:X1], m[Y0:Y1, X0:X1]
        # ramp the alpha off the CLEANED mask, so a sliver that happens to fall inside
        # the new box cannot come back as opaque pixels
        aa = np.where(mcrop, np.clip((cropd - 20) / 28.0, 0, 1), 0)
        rgb = despill(crop, bg)
        out.append(Image.fromarray(np.dstack([rgb, (aa * 255).astype(np.uint8)]), 'RGBA'))
    return out

def objects(im, minpx=60, pad=1):
    """Split one already-cut cell into its connected components, left to right.

    Rows 11, 17 and 18 draw their projectiles as a SPRAY -- four green bolts, five
    thrown blades, a bouncing mortar arc -- all inside a single content cluster. The
    engine wants one projectile sprite (`grbolt`, `grdart`, `grbloom`, `grmortar`),
    so an x-cut is the wrong tool: the objects overlap in x but never touch. Label
    the alpha instead and take components individually.

    Components are dilated by `pad` before labelling so a sprite broken into a head
    and a two-pixel tail does not come back as two objects.
    """
    a = np.array(im)
    m = a[..., 3] > 40
    if pad:
        m = ndimage.binary_dilation(m, np.ones((2 * pad + 1, 2 * pad + 1), bool))
    lab, n = ndimage.label(m)
    out = []
    for i in range(1, n + 1):
        sel = (lab == i) & (a[..., 3] > 40)
        if sel.sum() < minpx:
            continue
        ys, xs = np.where(sel)
        y0, y1, x0, x1 = ys.min(), ys.max() + 1, xs.min(), xs.max() + 1
        sub = a[y0:y1, x0:x1].copy()
        sub[..., 3] = np.where(sel[y0:y1, x0:x1], sub[..., 3], 0)
        out.append((int(x0), Image.fromarray(sub, 'RGBA')))
    out.sort(key=lambda t: t[0])
    return [im for _, im in out]

def segment(path, tuned=True):
    """Slice a sheet into grid[row][figure].

    `tuned` applies the GAPX_ROW and SPLITS overrides, which were measured against
    `gokaired v1.png` specifically. The other two exports have different geometry AND
    different row counts, so those overrides do not transfer -- segment() turns them
    off for any sheet that is not v1 rather than silently cutting at the wrong x.
    """
    a = load_rgb(path)
    gutter, _ = measure_furniture(a)
    bg = bg_colour(a)
    dist = key_distance(a, np.asarray(bg))
    bands = row_bounds(a, gutter)

    base = os.path.basename(path)
    want = EXPECT_ROWS.get(base)
    if want is not None and len(bands) != want:
        raise SystemExit(f'{base}: expected {want} rows, found {len(bands)}. '
                         f'Re-tune RULE_THR (--probe prints the sweep) before slicing.')
    if want is None:
        print(f'note: {base} is not in EXPECT_ROWS -- found {len(bands)} rows, unverified')
    is_v1 = base == 'gokaired v1.png'
    if tuned and not is_v1:
        print(f'note: {base} is not the v1 sheet -- GAPX_ROW/SPLITS overrides disabled')
    use = tuned and is_v1

    grid = []
    for r, (y0, y1) in enumerate(bands):
        grid.append(row_figures(a, dist, bg, y0, y1, gutter=gutter,
                                gapx=GAPX_ROW.get(r, GAPX) if use else GAPX,
                                splits=SPLITS.get(r, ()) if use else ()))
    return grid, bg, bands

def probe(path):
    """Print the measurements the constants above are derived from."""
    a = load_rgb(path)
    H, W, _ = a.shape
    exact = ((a[..., 0] == 255) & (a[..., 1] == 0) & (a[..., 2] == 255)).sum()
    m = bg_mask(a)
    print(f'{os.path.basename(path)}  {W}x{H}')
    print(f'  exact #FF00FF: {exact} px | tolerance key: {m.sum()} px ({100 * m.mean():.1f}%) '
          f'| modal bg {bg_colour(a)}')
    g, h = measure_furniture(a)
    want = EXPECT_ROWS.get(os.path.basename(path))
    print(f'  detected gutter {g} (v1 const {GUTTER}) | detected header {h} (v1 const {HEADER})')
    lum = a[:, 2:g - 2].mean(2)
    lit = (lum > 45).mean(1)
    for thr in (0.82, 0.85, 0.88, 0.90, 0.92, 0.94):
        ys = np.where(lit > thr)[0]
        n = 1 + sum(1 for i in range(1, len(ys)) if ys[i] - ys[i - 1] > 2) if len(ys) else 0
        flag = '  <== RULE_THR' if abs(thr - RULE_THR) < 1e-9 else ''
        print(f'  rules @ {thr:.2f}: {n:3d} -> {n - 1:3d} bands'
              f'{f" (want {want})" if want else ""}{flag}')

# ---------------------------------------------------------------- packing
def pack_atlas(grid, rowmap_path, out_dir, target_h=86.0, hold_last=()):
    rowmap = json.load(open(rowmap_path, encoding='utf-8'))
    def cell(entry):
        """[r, f] -> that figure; [r, f, {x/y}] -> a window of it.

        The window form exists because some release frames draw the fighter AND the
        thing he just fired in one cell -- row 5's GOKAI BLAST is the pose at x0-46
        and the energy burst at x48-108. If the burst stays in the pose, firing a
        real projectile as well would put two blasts on screen, so the pose is cut
        back to the fighter and the burst is exported through `fxcuts` instead.
        """
        r, c = entry[0], entry[1]
        if r >= len(grid) or c >= len(grid[r]):
            raise SystemExit(f'rowmap asks for r{r}f{c} but row {r} has '
                             f'{len(grid[r]) if r < len(grid) else 0} figures')
        im = grid[r][c]
        return window(im, entry[2], f'anim frame r{r}f{c}') if len(entry) > 2 else im

    packed = []
    for name, cells in rowmap['anims'].items():
        ims = [cell(e) for e in cells]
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
    bad = [f"{n}[{i}] {f['w']}x{f['h']}" for n, fs in anims.items()
           for i, f in enumerate(fs) if f['w'] < 12 or f['h'] < 14]
    if bad:
        print('  WARNING degenerate frames (roster_test will fail): ' + ', '.join(bad[:8]))

def resolve_fx(grid, spec, what='fx'):
    """[row, figure] -> that cell; [row, figure, object] -> one connected component."""
    r, c = spec[0], spec[1]
    if r >= len(grid) or c >= len(grid[r]):
        raise SystemExit(f'{what}: r{r}f{c} does not exist')
    im = grid[r][c]
    src = f'r{r}f{c}'
    if len(spec) > 2:
        objs = objects(im)
        if spec[2] >= len(objs):
            raise SystemExit(f'{what}: r{r}f{c} has {len(objs)} objects, asked for '
                             f'#{spec[2]} (run --objects {r},{c} to list them)')
        im = objs[spec[2]]
        src += f' obj{spec[2]}'
    return im, src

def trim(im):
    """Crop to the content bounding box."""
    a = np.array(im)
    m = a[..., 3] > 24
    if not m.any():
        return im
    ys, xs = np.where(m)
    return Image.fromarray(a[ys.min():ys.max() + 1, xs.min():xs.max() + 1], 'RGBA')

def window(im, spec, what='cut'):
    """Cut a fractional x/y window out of an image and trim it to its content.

    Shared by `fxcuts` and by anim frames that carry a cut, so a cell drawn as
    "character + the thing he just fired" can be split into the pose that stays on
    the fighter and the sprite that flies away, with one definition of the geometry.
    """
    W, H = im.size
    x0, x1 = spec.get('x', (0.0, 1.0))
    y0, y1 = spec.get('y', (0.0, 1.0))
    px0, px1 = int(round(W * x0)), int(round(W * x1))
    py0, py1 = int(round(H * y0)), int(round(H * y1))
    if px1 - px0 < 2 or py1 - py0 < 2:
        raise SystemExit(f'{what}: window x{x0}..{x1} y{y0}..{y1} of {W}x{H} is empty')
    out = trim(im.crop((px0, py0, px1, py1)))
    if out.width < 2 or out.height < 2:
        raise SystemExit(f'{what}: window x{x0}..{x1} y{y0}..{y1} has no content')
    return out

def cut_fx(grid, rowmap, out_dir):
    """Derive extra sprites by cutting a fractional window out of an extracted cell.

    Several cells on this sheet are STORYBOARDS, not sprites. The mortar cell draws
    muzzle flash -> shell -> explosion -> shell from left to right; the saber hook
    cell draws the whole character, 350px of chain, and the trident tip. Handed to
    the engine as a projectile sprite the entire strip flies across the screen, which
    is exactly what "the projectiles are just giant blocks" was.

    They cannot be separated by connected components -- the mortar's arc joins every
    stage and the gatling tracers overlap -- so the window is given by hand as a
    fraction of the cell width and the result is trimmed back to its own content.
    An entry is:
        "name": { "from": [r, f] | [r, f, obj], "x": [x0, x1], "y": [y0, y1] }
    with all bounds as fractions of the cell. `y` is optional and defaults to the full
    height; it is needed where the objects are stacked as well as strung out, as in the
    gatling spray, whose tracers are staggered vertically and overlap horizontally.
    """
    cuts = rowmap.get('fxcuts', {})
    if not cuts:
        return []
    names = []
    for name, spec in cuts.items():
        im, src = resolve_fx(grid, spec['from'], f'fxcut {name}')
        W, H = im.size
        out = window(im, spec, f'fxcut {name}')
        out.save(f'{out_dir}/{name}.png')
        names.append(name)
        print(f'wrote {out_dir}/{name}.png {out.size}  (cut of {src}, {W}x{H})')
    return names

def dump_fx(grid, rowmap_path, out_dir):
    """Write the isolated effect sprites.

    A `fx` entry is [row, figure]; a THREE-element [row, figure, object] entry pulls
    one connected component out of that cell via objects() -- that is how the single
    bolt/dart/bloom/mortar sprites come out of the spray cells on rows 11 and 18.
    `fxcuts` then derives further sprites by cutting windows -- see cut_fx().
    """
    rowmap = json.load(open(rowmap_path, encoding='utf-8'))
    os.makedirs(out_dir, exist_ok=True)
    names = []
    for name, spec in rowmap.get('fx', {}).items():
        im, src = resolve_fx(grid, spec, f'fx {name}')
        im.save(f'{out_dir}/{name}.png')
        names.append(name)
        print(f"wrote {out_dir}/{name}.png {im.size}  (from {src})")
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
    print(f'\nwrote {out_dir}/contact.png -- check every index against rowmaps/gokaired.json')

if __name__ == '__main__':
    src = sys.argv[1] if len(sys.argv) > 1 else '../gokaired v1.png'
    here = os.path.dirname(os.path.abspath(__file__))
    if '--probe' in sys.argv:
        probe(src)
        sys.exit(0)
    grid, bg, bands = segment(src)
    print(f'background {bg} | {len(grid)} rows | {sum(len(r) for r in grid)} figures')
    print(f'row bands {bands}')
    if '--dump' in sys.argv:
        dump_contact(grid, sys.argv[sys.argv.index('--dump') + 1])
        sys.exit(0)
    if '--objects' in sys.argv:
        # --objects r,f [r,f ...] out/   -- list the connected components of a cell
        rest = sys.argv[sys.argv.index('--objects') + 1:]
        out_dir = rest[-1]
        os.makedirs(out_dir, exist_ok=True)
        for spec in rest[:-1]:
            r, c = (int(v) for v in spec.split(','))
            objs = objects(grid[r][c])
            print(f'r{r}f{c} {grid[r][c].size} -> {len(objs)} objects '
                  f'{[o.size for o in objs]}')
            for i, o in enumerate(objs):
                o.save(f'{out_dir}/r{r:02d}_f{c:02d}_o{i:02d}.png')
        sys.exit(0)
    if os.path.basename(src) != 'gokaired v1.png':
        raise SystemExit(f'refusing to pack from {os.path.basename(src)} -- rowmaps/gokaired.json '
                         f'is indexed against gokaired v1.png, the only export with the HUD and '
                         f'palette rows. Use --dump to inspect the other sheets.')
    rowmap = os.path.join(here, 'rowmaps', 'gokaired.json')
    pack_atlas(grid, rowmap, os.path.join(here, 'assets', 'gokaired'),
               hold_last=['jumpstart', 'jumpfall', 'landing', 'block', 'stance',
                          'castneutral', 'castblue', 'castkeys', 'saberhook', 'gokaijet',
                          'chestblast', 'combatclaw', 'gatling', 'bladelaunch', 'mortar',
                          'grstandby', 'grfinish', 'victory'])
    dump_fx(grid, rowmap, os.path.join(here, 'assets', 'fx'))
