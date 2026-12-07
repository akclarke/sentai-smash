#!/usr/bin/env python3
"""
BoukenRed V3 slicer -- the Javelin and Survi-Blade reference sheets.

Both sheets are drawn to one template: 25 labelled rows x 16 columns, identical row
order, a black label sidebar on the left and a numbered header band on top. Only the
moveset rows (11-18) differ, because those are the two weapons. Each labelled row IS
one animation, so a row's frames are taken whole rather than cherry-picked.

HOW IT SLICES, AND WHY
----------------------
The printed gridlines are the artist's own frame boundaries: they decide WHICH frames
exist and where one pose ends. They are reliable and are used as such. What they must
NOT decide is where the art is CROPPED -- the javelin is longer than a cell, slash arcs
sweep across two, and his feet hang below the row line in every idle frame. An earlier
version cropped at the grid and chopped all of that off, which is what made the
animations read as cut.

So each cell is read through a window that reaches past it on all four sides
(GROW_UP/GROW_DOWN, OVERHANG_X), and everything connected to that cell's interior comes
with it. Three culls then decide what is actually a pose:

  1. OVERHANG    the window would also reach the NEXT fighter, so walk outward from the
                 cell and stop at the first tall column. A weapon reaching out is a thin
                 run of pixels; the neighbour's body is a tall one.
  2. BODY_FRAC   the javelin is longer than a cell, so the cell after a thrust can be
                 filled edge to edge by nothing but the shaft. Measured as the largest
                 connected mass INSIDE the cell -- across both sheets, real poses land
                 at 500-690px and pass-through art at 100-270px, which do not overlap.
                 Total ink does not separate them; a phantom's ink is scattered wisps.
  3. ASPECT_MIN  the special rows end in effects he is not in -- a muzzle flash, a
                 + SUIT_MIN   ground burst -- which are big enough to survive (2). They
                 do not look like a person: a pose measures 0.44-2.5 tall-over-wide
                 (prone knockdowns at the bottom of that), a blast 0.10-0.32. SUIT_MIN
                 adds a loose colour check, since his armour is a saturated red and the
                 effects are yellow-white. Deliberately loose: the two overlap in the
                 middle, so it only rejects frames he is plainly absent from.

The grid itself is measured, never hardcoded -- the gridlines are drawn a lighter
magenta than the field (field green ~14, gridline green ~26-51), which gives 25 rows
and 16 columns on both sheets. Rows are variable height, 50-90px; never assume uniform.

Usage:  python slice_boukenred_v3.py
Writes: assets/boukenred/     (javelin -- his base atlas, the id the roster loads)
        assets/boukenred_v2/  (survi-blade -- the swap sheet)
"""
import json
import os

import numpy as np
from PIL import Image
from scipy import ndimage

ROOT = os.path.dirname(os.path.abspath(__file__))
SHEETS = {'javelin': 'boukenred_v3_javelin.png',
          'survive': 'boukenred_v3_survive.png'}
OUT_DIR = {'javelin': 'boukenred', 'survive': 'boukenred_v2'}
TARGET_H = 86.0          # idle height every fighter is normalised to
GROW_UP, GROW_DOWN = 0.30, 0.35     # fraction of band height to reach past the row line
OVERHANG_X = 0.45        # fraction of a cell width the window reaches sideways
MIN_BLOB = 90            # px; smaller than this is a spark, not part of a pose
MIN_IN_CELL = 60         # px a component must put inside the cell to belong to it
MIN_AREA = 500           # px; a kept frame's bounding box must be at least this
BODY_FRAC = 0.50         # largest in-cell mass a real pose has, vs its row's biggest
ASPECT_MIN = 0.35        # tall-over-wide floor; below this a blob is an effect, not a pose
SUIT_MIN = 0.12          # fraction of a frame that must be suit-red for him to be in it


def detect_grid(rgb):
    """Measure origin, row boundaries and column boundaries off the sheet itself."""
    mag = (rgb[:, :, 0] > 150) & (rgb[:, :, 2] > 150) & (rgb[:, :, 1] < 110)
    x0 = next(x for x in range(300) if mag[:, x].mean() > 0.5)
    y0 = next(y for y in range(300) if mag[y, :].mean() > 0.5)

    d = rgb[y0:, x0:]
    r, g, b = d[:, :, 0], d[:, :, 1], d[:, :, 2]
    grid = (r > 200) & (b > 185) & (g > 22) & (g < 95)
    H, W = d.shape[:2]

    def bands(counts, total, minsep):
        hits = [i for i in range(len(counts)) if counts[i] > total * 0.55]
        mids, s, p = [], None, None
        for i in hits:
            if s is None:
                s = p = i
            elif i <= p + 2:
                p = i
            else:
                mids.append((s + p) // 2); s = p = i
        if s is not None:
            mids.append((s + p) // 2)
        out = []
        for mid in mids:
            if not out or mid - out[-1] > minsep:
                out.append(mid)
        return out

    rows = [0] + [y for y in bands(grid.sum(axis=1), W, 20) if y > 6] + [H]
    cols = bands(grid.sum(axis=0), H, 20) + [W]
    rows = [y for i, y in enumerate(rows) if i == 0 or y - rows[i - 1] > 20]
    cols = [x for i, x in enumerate(cols) if i == 0 or x - cols[i - 1] > 20]
    return x0, y0, rows, cols


class Sheet:
    """One reference sheet, with its own measured grid."""

    def __init__(self, path, pose_cols=None):
        # rows whose pose/effect split is stated outright rather than inferred
        self.pose_cols = {int(k): v for k, v in (pose_cols or {}).items()}
        self.rgb = np.array(Image.open(path).convert('RGB')).astype(int)
        self.x0, self.y0, self.rows, self.cols = detect_grid(self.rgb)
        self.name = os.path.basename(path)
        if len(self.rows) - 1 != 25 or len(self.cols) - 1 != 16:
            raise SystemExit(f'{self.name}: measured {len(self.rows)-1} rows x '
                             f'{len(self.cols)-1} cols, expected 25 x 16')
        self._cache = {}
        self._fx_cache = {}

    # -------------------------------------------------------------- masking
    def _solid(self, sub):
        """Art mask: everything that is not the magenta field or its gridlines."""
        r, g, b = sub[:, :, 0], sub[:, :, 1], sub[:, :, 2]
        return ~((r > 150) & (b > 150) & (g < 115))

    @staticmethod
    def _strip_halo(sub, solid):
        """Drop the magenta-contaminated rim instead of colour-correcting it.

        The art is antialiased, so the key leaves a thin magenta halo -- about 6% of
        the kept pixels. slice_grid.despill() removes it by pulling red and blue down,
        which is right for most fighters and wrong for this one: BoukenRed IS red, so
        despilling desaturates the whole suit (measured: mean red 144 -> 93). The halo
        is only ever the outermost rim, so erode that instead. Costs under a pixel of
        edge and leaves his colour untouched.
        """
        r, g, b = sub[:, :, 0], sub[:, :, 1], sub[:, :, 2]
        magentaish = (r > 120) & (b > 120) & (g < 90)
        pad = np.pad(~solid, 1, constant_values=True)
        touches = np.zeros_like(solid)
        for dy in (0, 1, 2):
            for dx in (0, 1, 2):
                if dy == 1 and dx == 1:
                    continue
                touches |= pad[dy:dy + solid.shape[0], dx:dx + solid.shape[1]]
        return solid & ~(magentaish & touches)

    # -------------------------------------------------------------- row -> frames
    def row_frames(self, r):
        """Every frame in row `r`, keyed by the column the artist drew it in.

        The printed grid decides WHICH frames exist and where one ends -- it is the
        artist's own frame boundary and it never merges two poses or drops one. What
        it must not do is decide where the art is CROPPED: the javelin is longer than
        a cell, slash arcs sweep across two, and his feet hang below the row line in
        every idle frame. So each cell is read through a window that reaches past it
        on all four sides, and everything connected to that cell's interior comes with
        it, clipped to the window.

        The window reaches OVERHANG_X of a cell width sideways -- far enough for a
        weapon, and it stops short of the neighbouring cell's centre, where that
        fighter's body stands.
        """
        if r in self._cache:
            return self._cache[r]
        band = self.rows[r + 1] - self.rows[r]
        top = max(self.y0, self.y0 + self.rows[r] - int(band * GROW_UP))
        bot = min(self.rgb.shape[0], self.y0 + self.rows[r + 1] + int(band * GROW_DOWN))
        out = {}
        for c in range(len(self.cols) - 1):
            cw = self.cols[c + 1] - self.cols[c]
            wl = max(self.x0 + self.cols[0], self.x0 + self.cols[c] - int(cw * OVERHANG_X))
            wr = min(self.x0 + self.cols[-1], self.x0 + self.cols[c + 1] + int(cw * OVERHANG_X))
            sub = self.rgb[top:bot, wl:wr]
            solid = self._strip_halo(sub, self._solid(sub))
            if not solid.any():
                continue
            # the nominal cell, in window coordinates
            ix0 = self.x0 + self.cols[c] - wl
            ix1 = self.x0 + self.cols[c + 1] - wl
            iy0 = self.y0 + self.rows[r] - top
            iy1 = self.y0 + self.rows[r + 1] - top
            inside = np.zeros_like(solid)
            inside[iy0:iy1, ix0:ix1] = True
            if (solid & inside).sum() < MIN_BLOB:
                continue
            lab, n = ndimage.label(solid, np.ones((3, 3), int))
            wanted = [i for i in range(1, n + 1)
                      if ((lab == i) & inside).sum() >= MIN_IN_CELL]
            if not wanted:
                continue
            keep = np.isin(lab, wanted)
            keep = self._clip_overhang(keep, ix0, ix1)
            if keep.sum() < MIN_BLOB:
                continue
            ys, xs = np.where(keep)
            t, bm, l, rgt = ys.min(), ys.max() + 1, xs.min(), xs.max() + 1
            if (bm - t) * (rgt - l) < MIN_AREA:
                continue
            img = np.zeros((bm - t, rgt - l, 4), np.uint8)
            img[:, :, :3] = sub[t:bm, l:rgt].astype(np.uint8)
            img[:, :, 3] = keep[t:bm, l:rgt].astype(np.uint8) * 255
            # How much BODY this cell holds -- the single largest connected mass
            # inside it, not its total ink. A fighter is one big blob; a shaft
            # crossing the cell, or the tail of a slash arc, is thin and often broken
            # into wisps, so it scores far lower even when it covers as much ground.
            # Measured across the sheet the two do not overlap: bodies land at
            # 500-690px, pass-through art at 100-270px.
            body_px, body_aspect = 0, 0.0
            if ix1 > ix0:
                incell = keep[:, ix0:ix1]
                clab, cn = ndimage.label(incell, np.ones((3, 3), int))
                if cn:
                    sizes = ndimage.sum(incell, clab, range(1, cn + 1))
                    bi = int(np.argmax(sizes)) + 1
                    body_px = int(sizes.max())
                    by, bx = np.where(clab == bi)
                    bh = by.max() - by.min() + 1
                    bw = bx.max() - bx.min() + 1
                    body_aspect = bh / max(1, bw)
            # How much of this cell is SUIT, as opposed to flame. His armour is a
            # saturated red; the muzzle flash, the golden crescent and the ground
            # burst are yellow-white. A frame with almost none of him in it is an
            # effect plate, not a pose. Kept deliberately loose -- the two overlap in
            # the middle (a rubble burst carries some red), so this only rejects the
            # frames he is plainly absent from.
            R, G, B = sub[:, :, 0], sub[:, :, 1], sub[:, :, 2]
            suit = keep & (R > 110) & (G < R * 0.55) & (B < R * 0.62)
            suit_frac = suit.sum() / max(1, int(keep.sum()))
            out[c] = (Image.fromarray(img, 'RGBA'), body_px, body_aspect, suit_frac)

        # Drop cells that hold no fighter, only a neighbour's reach. The javelin is
        # longer than a cell, so the cell after a thrust can be filled edge to edge by
        # nothing but the shaft -- and that became a "frame" of a floating spear with
        # no one holding it, which is what made the chains stutter. A pose puts far
        # more ink inside its own cell than a passing shaft or the tail of a slash arc
        # does. Judged against the row's own busiest cell, so that genuinely low rows
        # -- knockdown, KO -- are measured against their own poses, not a standing one.
        # A second, independent cull for SHAPE. The special rows end in effects the
        # fighter is not in -- a muzzle flash, a ground explosion -- and those are big
        # enough to survive a size test. They do not look like a person, though. Across
        # both sheets a pose's blob measures 0.44 to 2.5 tall-over-wide, counting prone
        # knockdowns at the bottom of that range; a blast or a flash measures 0.10 to
        # 0.32. An absolute floor separates them. (Comparing against the row's own first
        # frame instead was too brittle: rows that open on a compact stance and then
        # lunge had their real frames culled.)
        poses, effects = {}, {}
        if out:
            keep_cols = self.pose_cols.get(r)
            if keep_cols is None:
                # Automatic split. Works on the movement and reaction rows, where the
                # only thing that is not him is a weapon reaching in from next door.
                ref = max(px for _, px, _, _ in out.values())
                keep_cols = [c for c, (_, px, asp, suit) in out.items()
                             if px >= ref * BODY_FRAC and asp >= ASPECT_MIN
                             and suit >= SUIT_MIN]
            for c, (im, _, _, _) in out.items():
                (poses if c in keep_cols else effects)[c] = im
        self._cache[r] = poses
        self._fx_cache[r] = effects
        return poses

    def row_effects(self, r):
        """The cells in row `r` that are effect plates rather than poses."""
        if r not in self._fx_cache:
            self.row_frames(r)
        return self._fx_cache[r]

    @staticmethod
    def _clip_overhang(keep, ix0, ix1):
        """Let a weapon reach out of the cell, but stop at the neighbour's body.

        Outside the cell the two look nothing alike in the column profile: a javelin,
        a slash arc or a muzzle flash is a THIN run of pixels, while the fighter drawn
        in the next cell is a tall column roughly as high as the pose itself. So walk
        outward from the cell edge and keep going while the column stays thin; the
        first tall column is the neighbour, and everything from there out is dropped.
        """
        prof = keep.sum(axis=0)
        inside = prof[ix0:ix1]
        if not inside.any():
            return keep
        body = max(8, int(inside.max() * 0.55))
        lo = ix0
        while lo > 0 and 0 < prof[lo - 1] < body:
            lo -= 1
        hi = ix1
        while hi < len(prof) and 0 < prof[hi] < body:
            hi += 1
        out = np.zeros_like(keep)
        out[:, lo:hi] = keep[:, lo:hi]
        return out

    def _row_frames_blob(self, r):
        """Every frame in row `r`, as {col: (bbox, PIL image)}, ordered left to right.

        The strip is grown past the row's own band so a pose that hangs below the line
        (his feet, in every idle frame) or a weapon that reaches above it comes with it.
        """
        if r in self._cache:
            return self._cache[r]
        band = self.rows[r + 1] - self.rows[r]
        top = self.y0 + self.rows[r] - int(band * GROW_UP)
        bot = self.y0 + self.rows[r + 1] + int(band * GROW_DOWN)
        top = max(self.y0, top)
        bot = min(self.rgb.shape[0], bot)
        left = self.x0 + self.cols[0]
        right = self.x0 + self.cols[-1]

        sub = self.rgb[top:bot, left:right]
        solid = self._strip_halo(sub, self._solid(sub))

        # Open only for LABELLING: a 1px antialiased bridge must not fuse two poses.
        # The pixels finally kept come from `solid`, so nothing is eroded away.
        opened = ndimage.binary_opening(solid, np.ones((2, 2), bool))
        lab, n = ndimage.label(opened, np.ones((3, 3), int))

        # nominal cell rect for this row, in strip coordinates
        cy0 = self.y0 + self.rows[r] - top
        cy1 = self.y0 + self.rows[r + 1] - top

        # Keep only components whose centre of mass sits in this row's band, so the
        # neighbouring rows' overhang that came in with the grow is dropped.
        keepmask = np.zeros_like(solid)
        for i in range(1, n + 1):
            comp = lab == i
            if comp.sum() < MIN_BLOB:
                continue
            ys, _ = np.where(comp)
            if cy0 <= ys.mean() < cy1:
                keepmask |= comp
        keep_full = solid & ndimage.binary_dilation(keepmask, np.ones((3, 3), bool))
        if not keep_full.any():
            self._cache[r] = {}
            return {}

        splits = self._body_splits(keep_full)
        out = {}
        for x_lo, x_hi in splits:
            seg = keep_full[:, x_lo:x_hi]
            if seg.sum() < MIN_BLOB:
                continue
            ys, xs = np.where(seg)
            t, bm = ys.min(), ys.max() + 1
            l, rgt = x_lo + xs.min(), x_lo + xs.max() + 1
            if (bm - t) * (rgt - l) < MIN_AREA:
                continue
            mask = np.zeros_like(keep_full)
            mask[:, x_lo:x_hi] = seg
            img = np.zeros((bm - t, rgt - l, 4), np.uint8)
            img[:, :, :3] = sub[t:bm, l:rgt].astype(np.uint8)
            img[:, :, 3] = mask[t:bm, l:rgt].astype(np.uint8) * 255
            # index frames by the nominal column the body sits in, so a row that
            # carries two animations can still be split by column
            body = int((xs + x_lo).mean())
            col = 0
            for c in range(len(self.cols) - 1):
                if self.cols[c] <= body + self.cols[0] < self.cols[c + 1]:
                    col = c
                    break
            while col in out:
                col += 1
            out[col] = Image.fromarray(img, 'RGBA')
        self._cache[r] = out
        return out

    @staticmethod
    def _body_splits(mask):
        """Cut a row strip into one segment per FIGURE, not per connected blob.

        Adjacent poses fuse: the javelin drawn in one frame reaches across into the
        next fighter, so connected-component labelling returns a single 100px blob
        holding two poses. But a body and a weapon do not look alike in the column
        profile -- a torso is a tall column of pixels (most of the band), a weapon or
        slash arc is a thin streak. So find the tall runs, call each one a figure, and
        cut between neighbouring figures at the thinnest point in the gap. The weapon
        then travels with whichever fighter is holding it.
        """
        prof = mask.sum(axis=0)
        if prof.max() == 0:
            return []
        thr = max(6, prof.max() * 0.55)
        peaks, s = [], None
        for x in range(len(prof)):
            if prof[x] >= thr:
                if s is None:
                    s = x
            elif s is not None:
                if x - s >= 4:
                    peaks.append((s, x))
                s = None
        if s is not None and len(prof) - s >= 4:
            peaks.append((s, len(prof)))
        if not peaks:                       # an effect-only row: keep it in one piece
            xs = np.where(prof > 0)[0]
            return [(xs.min(), xs.max() + 1)]

        cuts = [0]
        for (a_s, a_e), (b_s, _) in zip(peaks, peaks[1:]):
            gap = prof[a_e:b_s]
            cuts.append(a_e + (int(np.argmin(gap)) if len(gap) else 0))
        cuts.append(len(prof))
        return [(cuts[i], cuts[i + 1]) for i in range(len(cuts) - 1)]

    def occupancy(self):
        return {r: sorted(self.row_frames(r).keys()) for r in range(len(self.rows) - 1)}


# -------------------------------------------------------------------- packing
def pack(sheet, rowmap, out_dir, hold_last):
    anims, packed, PAD = {}, [], 2
    for name, spec in rowmap['anims'].items():
        row = spec['row']
        frames = sheet.row_frames(row)
        cols = sorted(frames)
        if 'cols' in spec:                       # a row that carries more than one anim
            cols = [c for c in cols if c in spec['cols']]
        if 'max' in spec:
            cols = cols[:spec['max']]
        ims = [frames[c] for c in cols]
        if not ims:
            raise SystemExit(f'{sheet.name}: {name} found no frames in row {row}')
        packed.append((name, ims))

    W = max(sum(i.width + PAD for i in ims) for _, ims in packed) + PAD
    H = sum(max(i.height for i in ims) + PAD for _, ims in packed) + PAD
    out = Image.new('RGBA', (W, H), (0, 0, 0, 0))
    y = PAD
    for name, ims in packed:
        x, fr = PAD, []
        for im in ims:
            out.paste(im, (x, y), im)
            fr.append({'x': x, 'y': y, 'w': im.width, 'h': im.height})
            x += im.width + PAD
        anims[name] = fr
        y += max(i.height for i in ims) + PAD

    os.makedirs(out_dir, exist_ok=True)
    out.save(os.path.join(out_dir, 'sheet.png'))
    tall = max(f['h'] for f in anims['idle'])
    data = {'image': 'sheet.png', 'scale': round(TARGET_H / tall, 4),
            'fps': rowmap['fps'], 'anims': anims,
            'holdLast': list(hold_last), 'animScale': {}}
    with open(os.path.join(out_dir, 'atlas.json'), 'w') as fh:
        json.dump(data, fh, indent=1)
    print(f'  {os.path.basename(out_dir)}: {out.size} | {len(anims)} anims | '
          f'{sum(len(v) for v in anims.values())} frames | scale {data["scale"]}')
    for name, fr in anims.items():
        print(f'      {name:12s} {len(fr):2d}f  ' +
              ' '.join(f'{f["w"]}x{f["h"]}' for f in fr))
    return data


HOLD_LAST = ['jumpstart', 'jumpfall', 'landing', 'block', 'downed',
             'castneutral', 'castside', 'staffvault', 'castdown', 'victory']

def dump_effects(sheet, rowmap, tag, fx_dir):
    """Write the special rows' effect plates out as FX sprites.

    These are the rubble burst, the muzzle flash and the crescent -- real art that the
    move needs, but the engine draws it over the fighter through the FX layer rather
    than in place of him. Numbered from 1 in column order so a def can name them as an
    `arcfx` frame list.
    """
    os.makedirs(fx_dir, exist_ok=True)
    written = {}
    suffix = rowmap.get('fx_suffix', {}).get(tag, '')
    for row, base in rowmap.get('fx_rows', {}).get(tag, {}).items():
        fx = sheet.row_effects(int(row))
        names = []
        for i, c in enumerate(sorted(fx), 1):
            name = f'{base}{i}{suffix}'
            fx[c].save(os.path.join(fx_dir, f'{name}.png'))
            names.append(name)
        if names:
            written[base] = names
            print(f'      fx {base}: {len(names)} plates  ' +
                  ' '.join(f'{fx[c].width}x{fx[c].height}' for c in sorted(fx)))
    return written


if __name__ == '__main__':
    rowmap = json.load(open(os.path.join(ROOT, 'rowmaps', 'boukenred_v3.json')))
    all_fx = {}
    for tag, fn in SHEETS.items():
        sheet = Sheet(os.path.join(ROOT, 'refsheets', fn),
                      rowmap.get('pose_cols', {}).get(tag))
        print(f'{tag}: grid origin ({sheet.x0},{sheet.y0}), '
              f'{len(sheet.rows)-1} rows x {len(sheet.cols)-1} cols')
        pack(sheet, rowmap, os.path.join(ROOT, 'assets', OUT_DIR[tag]), HOLD_LAST)
        all_fx.update(dump_effects(sheet, rowmap, tag, os.path.join(ROOT, 'assets', 'fx')))
    print('\nFX_NAMES additions:')
    for base, names in all_fx.items():
        print(f"  {', '.join(repr(x) for x in names)},")
