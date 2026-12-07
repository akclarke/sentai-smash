#!/usr/bin/env python3
"""
MagiRed slicer -- cuts every frame out by FIGURE, not by grid cell.

Why the previous version was wrong: it assumed refsheets/magired_v1.png was a bare
1024x1536 grid of 16 x 12 equal 64x128 cells with no header or margin. It is not.
The sheet has a 37px column-number header, a 96px row-label column on the left, and
twelve bands of UNEQUAL height (109-160px) whose figures are not spaced on any
common column pitch. Cutting on the fixed grid put the header digits and the
"ROW 0 IDLE & MOVEMENT" label inside the idle frames, merged neighbouring poses
into one frame, and sliced others in half (the fireball, the fire-screw vortex,
the sigil). mrspell1205 even came out as the "83" panel.

How this version cuts:
  1. The band rules are the sheet's own horizontal lines (measured below as LINES).
     The row-label column and header are outside GRID_X0..GRID_X1 / LINES[0], so
     label text can never reach a frame.
  2. Key off the magenta, drop the pink rule pixels, open 3x3 to kill the 1px
     per-cell divider lines, then label connected figures over the whole grid.
     Pieces within 4px of each other are one figure (sparks, a detached fist).
  3. A figure belongs to the band its centre of mass is in, so art that touches a
     rule is never clipped by it; figures are numbered left to right per band.
  4. Each frame's alpha is the figure's own pixels (grown 2px for the soft edge),
     so a neighbour that pokes into the bounding box is not dragged along.

Every [band, figure] reference in rowmaps/magired.json was checked by eye against
a numbered overlay of the sheet. Usage:

    python slice_magired.py [refsheets/magired_v1.png] [--out ROOT] [--review DIR]
"""
import argparse, json, os, sys
import numpy as np
from PIL import Image, ImageDraw
from scipy import ndimage

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
from slice_grid import detect_bg, key_distance, despill

# horizontal rules of refsheets/magired_v1.png: header bottom, then the foot of each band
LINES = [37, 146, 262, 384, 514, 641, 757, 875, 998, 1117, 1249, 1370, 1530]
GRID_X0, GRID_X1 = 98, 1018          # inside the label column's rule and the right border
KEY_THR = 40                          # figure core: this far from the key colour
MIN_FIGURE = 150                      # px; smaller blobs are stray embers (band 7's tail)
JOIN = 5                              # pieces within JOIN-1 px are one figure

# Figures the connected-component pass sees as two that are one pose on the sheet.
# Indices are in detection order, before merging.
MERGE = {
    2: [(4, 5)],      # rising flame uppercut: the fire crescent floats clear of his arm
}

HOLD_LAST = ['jumpstart', 'jumpfall', 'landing', 'block',
             'castneutral', 'castside', 'phoenixrise', 'castdown']

class Sheet:
    def __init__(self, path):
        self.a = np.array(Image.open(path).convert('RGB')).astype(int)
        self.bg = tuple(int(v) for v in detect_bg(self.a))
        self.lum = key_distance(self.a, self.bg)
        H, W = self.lum.shape
        r, g, b = self.a[..., 0], self.a[..., 1], self.a[..., 2]
        # the pink rules: near-white in R and B, G well below them
        rule = (r > 225) & (b > 225) & (g > 110) & (r - g > 18)
        onrule = np.zeros((H, W), bool)
        for y in LINES:
            onrule[max(0, y - 1):y + 2] = True
        self.rule = rule & onrule
        core = (self.lum > KEY_THR) & ~self.rule
        core[:, :GRID_X0] = False; core[:, GRID_X1:] = False
        core[:LINES[0] + 1] = False; core[LINES[-1]:] = False
        core = ndimage.binary_opening(core, np.ones((3, 3)))
        lb, n = ndimage.label(ndimage.binary_dilation(core, np.ones((JOIN, JOIN))))
        self.core, self.lb = core, lb
        bands = {i: [] for i in range(len(LINES) - 1)}
        for i, sl in enumerate(ndimage.find_objects(lb), start=1):
            if sl is None: continue
            piece = core[sl] & (lb[sl] == i)
            cnt = int(piece.sum())
            if cnt < MIN_FIGURE: continue
            ys, xs = np.nonzero(piece)
            cy = ys.mean() + sl[0].start
            band = int(np.searchsorted(LINES, cy)) - 1
            if 0 <= band < len(LINES) - 1:
                bands[band].append({'labels': [i], 'x0': sl[1].start + int(xs.min()), 'n': cnt})
        for band, figs in bands.items():
            figs.sort(key=lambda f: f['x0'])
            for i0, i1 in sorted(MERGE.get(band, []), reverse=True):
                figs[i0]['labels'] += figs[i1]['labels']; figs[i0]['n'] += figs[i1]['n']
                del figs[i1]
        self.bands = bands

    def mask(self, band, fig):
        f = self.bands[band][fig]
        m = np.isin(self.lb, f['labels']) & self.core
        return m

    def figure(self, band, fig):
        """RGBA crop of one figure, soft-edged, neighbours excluded."""
        if fig >= len(self.bands[band]):
            raise SystemExit(f'band {band} has only {len(self.bands[band])} figures (asked for {fig})')
        m = self.mask(band, fig)
        region = ndimage.binary_dilation(m, iterations=2) & ~self.rule
        al = np.clip((self.lum - 20) / 28.0, 0, 1)
        al = np.where(region, al, 0)
        ys, xs = np.nonzero(al > 0)
        Y0, Y1, X0, X1 = ys.min(), ys.max() + 1, xs.min(), xs.max() + 1
        rgb = despill(self.a[Y0:Y1, X0:X1], self.bg)
        return Image.fromarray(np.dstack([rgb, (al[Y0:Y1, X0:X1] * 255).astype(np.uint8)]), 'RGBA')

def anchor_x(im):
    """Where his feet are, as a fraction of the frame width (drawAtlasFrame's f.ax).

    Same blend fix_anchors.py uses -- whole-figure mass centre averaged with the
    lower half's -- but the fire is left out first: a fireball or a flame arc in
    front of him would otherwise drag the anchor forward and he would slide back
    on the frames that carry one."""
    a = np.array(im).astype(int)
    r, g, b, al = a[..., 0], a[..., 1], a[..., 2], a[..., 3]
    fire = (r > 200) & (g > 110) & (b < 170) & (g - b > 45)      # orange / yellow flame
    w8 = np.where(fire, 0, al).astype(float)
    if w8.sum() < 1: w8 = al.astype(float)
    h, w = w8.shape
    xs = np.arange(w)
    cm = w8.sum(0); cx = (xs * cm).sum() / cm.sum()
    lo = w8[int(h * 0.45):].sum(0)
    if lo.sum() > 1: cx = 0.5 * cx + 0.5 * (xs * lo).sum() / lo.sum()
    return round(float(min(0.85, max(0.15, cx / w))), 4)

def pack_atlas(sheet, rowmap, out_dir, target_h=86.0):
    PAD = 2
    packed = [(name, [sheet.figure(b, f) for b, f in cells]) for name, cells in rowmap['anims'].items()]
    W = max(sum(i.width + PAD for i in ims) for _, ims in packed) + PAD
    H = sum(max(i.height for i in ims) + PAD for _, ims in packed) + PAD
    out = Image.new('RGBA', (W, H), (0, 0, 0, 0)); y = PAD
    anims = {}
    for name, ims in packed:
        x, fr = PAD, []
        for im in ims:
            out.paste(im, (x, y), im)
            fr.append({'x': x, 'y': y, 'w': im.width, 'h': im.height, 'ax': anchor_x(im)})
            x += im.width + PAD
        anims[name] = fr; y += max(i.height for i in ims) + PAD
    os.makedirs(out_dir, exist_ok=True)
    out.save(os.path.join(out_dir, 'sheet.png'))
    tall = max(f['h'] for f in anims['idle'])
    data = {'image': 'sheet.png', 'scale': round(target_h / tall, 4),
            'fps': rowmap.get('fps', {}), 'anims': anims,
            'holdLast': HOLD_LAST, 'animScale': {}}
    with open(os.path.join(out_dir, 'atlas.json'), 'w') as fh:
        json.dump(data, fh, indent=1)
    print(f'wrote {out_dir}/sheet.png {out.size} | {len(anims)} anims | '
          f'{sum(len(v) for v in anims.values())} frames | scale {data["scale"]}')
    return packed

def dump_fx(sheet, picks, out_dir):
    os.makedirs(out_dir, exist_ok=True)
    for name, (b, f) in picks.items():
        im = sheet.figure(b, f)
        im.save(os.path.join(out_dir, f'{name}.png'))
        print(f'wrote {out_dir}/{name}.png {im.size}  (band {b} figure {f})')

def review(sheet, rowmap, packed, out_dir):
    """Numbered overlay of the source + a per-anim contact strip on a checkerboard."""
    os.makedirs(out_dir, exist_ok=True)
    ov = Image.fromarray(sheet.a.astype(np.uint8)).convert('RGBA'); d = ImageDraw.Draw(ov)
    for band, figs in sheet.bands.items():
        for k in range(len(figs)):
            ys, xs = np.nonzero(sheet.mask(band, k))
            d.rectangle([xs.min(), ys.min(), xs.max(), ys.max()], outline=(0, 255, 0, 255))
            d.text((xs.min() + 2, ys.min() + 1), str(k), fill=(255, 255, 0, 255))
    ov.save(os.path.join(out_dir, 'overlay.png'))
    Z, LAB, GAP = 2, 110, 10
    rows = []
    for name, ims in packed:
        rows.append((name, ims))
    W = LAB + max(sum(i.width * Z + GAP for i in ims) for _, ims in rows) + GAP
    H = sum(max(i.height for i in ims) * Z + 30 for _, ims in rows)
    cs = Image.new('RGBA', (W, H), (0, 0, 0, 255))
    c = np.array(cs); yy, xx = np.mgrid[0:H, 0:W]
    chk = ((yy // 8 + xx // 8) % 2).astype(bool)
    c[chk] = (58, 58, 66, 255); c[~chk] = (44, 44, 50, 255)
    cs = Image.fromarray(c); d = ImageDraw.Draw(cs); y = 0
    for (name, ims) in rows:
        cells = rowmap['anims'][name]
        rh = max(i.height for i in ims) * Z
        d.text((6, y + 12), name, fill=(255, 214, 120, 255))
        x = LAB
        for (b, f), im in zip(cells, ims):
            big = im.resize((im.width * Z, im.height * Z), Image.NEAREST)
            cs.paste(big, (x, y + 20 + rh - big.height), big)
            ax = anchor_x(im)
            d.line([(x + big.width * ax, y + 20 + rh), (x + big.width * ax, y + 26 + rh)], fill=(255, 60, 60, 255), width=2)
            d.text((x, y + 4), f'b{b} f{f}  {im.width}x{im.height}', fill=(140, 210, 255, 255))
            x += big.width + GAP
        y += rh + 30
    cs.save(os.path.join(out_dir, 'contact.png'))
    print(f'review -> {out_dir}/overlay.png, contact.png')

FX = {
    'mrfireball':  (6, 8),    # CODE 07 -- Red Fire Shoot projectile (mid-growth fireball)
    'mrfire2':     (6, 9),    # the full-size fireball
    'mrscrew':     (7, 7),    # CODE 883 -- fire screw vortex
    'mrpillar':    (7, 8),    # the rising fire column after the screw
    'mrphoenix':   (8, 4),    # CODE 1205 -- phoenix, wings spread
    'mrphoenix2':  (8, 3),    # phoenix, wings raised
    'mrsigil':     (9, 5),    # Miracle Finish paralysis sigil
    'mrsigil2':    (9, 6),    # the sigil with its spikes up
    'mrburst':     (9, 7),    # the sigil's eruption
    'mrspell07':   (10, 4),   # HUD icon: "07" (base Courage)
    'mrspell1205': (10, 7),   # HUD icon: "1205" (Phoenix threshold)
}

if __name__ == '__main__':
    ap = argparse.ArgumentParser()
    ap.add_argument('sheet', nargs='?', default=os.path.join(HERE, 'refsheets', 'magired_v1.png'))
    ap.add_argument('--out', default=HERE, help='project root to write assets/ into')
    ap.add_argument('--rowmap', default=os.path.join(HERE, 'rowmaps', 'magired.json'))
    ap.add_argument('--review', help='also write overlay.png + contact.png here')
    args = ap.parse_args()
    sheet = Sheet(args.sheet)
    print('figures per band:', {b: len(f) for b, f in sheet.bands.items()})
    rowmap = json.load(open(args.rowmap))
    packed = pack_atlas(sheet, rowmap, os.path.join(args.out, 'assets', 'magired'))
    dump_fx(sheet, FX, os.path.join(args.out, 'assets', 'fx'))
    if args.review:
        review(sheet, rowmap, packed, args.review)
