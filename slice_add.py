#!/usr/bin/env python3
"""
Slice the GekiWolf and GO-Red reference sheets into game atlases + FX sprites.

Two different sheet layouts, two different strategies:

  * gekiwolf.png is a strict 16-column GRID with numbered columns and labelled row
    bands. Cells are fixed, so we take (row band x column) cells outright and bbox
    the sprite inside each cell -- no run detection, no label filtering needed.
  * gored.png is a PANEL sheet like mega/time/racer: labelled sub-rows inside drawn
    boxes. We reuse the run-detection approach from slice_new.py, cropping each row
    band to start AFTER its left-hand label.

Both sheets are checked for the known row-corruption artifact (systematically broken
rows on earlier AI-generated sheets): every chosen frame must contain a sprite at
least 45%% of the character's base size or it is rejected loudly.
"""
import json
from pathlib import Path
import numpy as np
from PIL import Image
from scipy import ndimage

ROOT = Path(__file__).parent
SRC = ROOT / 'refsheets'
TARGET_H = 86.0     # same on-screen character height as the rest of the roster


def lum(a):
    return 0.299 * a[..., 0] + 0.587 * a[..., 1] + 0.114 * a[..., 2]


def key_solid(im, dark):
    """Backdrop = dark pixels touching the border; refill holes so the sprite's own
       dark paint (GO-Red's black undersuit, GekiWolf's visor) survives."""
    a = np.array(im.convert('RGB')).astype(int)
    lab, _ = ndimage.label(lum(a) < dark)
    b = set(lab[0, :]) | set(lab[-1, :]) | set(lab[:, 0]) | set(lab[:, -1])
    b.discard(0)
    fg = ndimage.binary_fill_holes(~np.isin(lab, list(b)))
    return Image.fromarray(np.dstack([a, np.where(fg, 255, 0)]).astype(np.uint8), 'RGBA')


def key_glow(im, lo, hi):
    """Energy/flame art: brightness IS the alpha, so edges fade instead of clipping."""
    a = np.array(im.convert('RGB')).astype(int)
    al = np.clip((lum(a) - lo) / (hi - lo), 0, 1) * 255
    return Image.fromarray(np.dstack([a, al]).astype(np.uint8), 'RGBA')


# ---------------------------------------------------------------- GEKIWOLF (grid)
GK_DARK = 20                       # backdrop lum tops out ~12; darkest suit paint ~30
GK_CENTERS = [160, 226, 292, 358, 423, 489, 554, 619, 684, 749, 814, 880, 945, 1011, 1076, 1142]
GK_HALF = 32                       # cell half-width (columns are ~65.4px apart)
GK_ROWS = {                        # sprite bands measured off the sheet
    'r0': (31, 88),    # 0. IDLE & MOVEMENT     (idle 0-7, run 8-15)
    'r1': (96, 158),   # 1. JUMPING             (2-3 = rise/apex)
    'r3': (240, 300),  # 3. GROUND TILTS & SMASHES
    'r10': (736, 787), # 10. HIT STATES & KNOCKBACK
}
GK_ANIMS = {
    'idle':   ('r0', [0, 1, 2, 3, 4, 5]),
    'walk':   ('r0', [10, 11, 12, 13, 14, 15]),   # the run stride
    'jump':   ('r1', [2, 4]),   # the two matched-height rising poses
    'attack': ('r3', [0, 1, 2]),
    'heavy':  ('r3', [13, 14]),                   # claw swing w/ the big slash arc
    'hurt':   ('r10', [1, 3, 5]),   # col 2 is a broken debris cell -- skip it
}

# ---------------------------------------------------------------- GO-RED (panels)
GR_DARK = 28                       # panel interiors ~10-14; suit red ~60+
GR_ANIMS = {                       # x0 starts PAST the row's left-hand label
    'idle':   (108, 64, 378, 110),
    'walk':   (108, 113, 378, 158),   # WALK FWD
    'jump':   (108, 302, 378, 340),   # JUMP APEX
    'hurt':   (108, 343, 378, 382),   # JUMP FALL doubles as the tumble pose
    'attack': (445, 64, 726, 110),    # JAB (A)
    'heavy':  (452, 258, 726, 300),   # F.SMASH -- the V-Lancer thrust
}

# ---------------------------------------------------------------- FX crops
FX = {
    # GekiWolf
    'howl':   ('gekiwolf', (908, 452, 980, 514), ('glow', 22, 100)),  # BEAST HOWL blast (faces right)
    'pack':   ('gekiwolf', (545, 592, 658, 650), ('glow', 24, 105)),  # WOLF PACK runner (faces right)
    # GO-Red (EFFECT SPRITES panel, y 906-990)
    'hyper':  ('gored', (330, 902, 440, 994), ('glow', 30, 135)),     # GO BLASTER HYPER beam (burst leads right)
    'boomer': ('gored', (455, 902, 552, 994), ('solid', 30)),         # V-BOOMERANG crescents
    'lancer': ('gored', (16, 902, 120, 994), ('solid', 30)),          # V-LANCER + cable (tether visual)
}


def trim_streaks(m):
    """Run cells carry thin horizontal speed-line trails that widen the bbox and shove
       the body off-centre in game (frames are drawn centred on p.x). Keep the dense
       column cluster around the body; drop edge columns that are only trail ink."""
    col = m.sum(axis=0).astype(float)
    if col.max() < 1:
        return m
    thr, gap = max(3.0, col.max() * 0.15), 3
    peak = int(np.argmax(col))
    x0 = x1 = peak
    miss, i = 0, peak
    while i > 0:
        i -= 1
        if col[i] >= thr: x0, miss = i, 0
        else:
            miss += 1
            if miss > gap: break
    miss, i = 0, peak
    while i < len(col) - 1:
        i += 1
        if col[i] >= thr: x1, miss = i, 0
        else:
            miss += 1
            if miss > gap: break
    out = np.zeros_like(m)
    out[:, x0:x1 + 1] = m[:, x0:x1 + 1]
    return out


def cell_frame(L, cx, y0, y1, dark, trim=False):
    """Sprite bbox inside one fixed grid cell."""
    x0, x1 = cx - GK_HALF, cx + GK_HALF
    m = L[y0:y1, x0:x1] > dark
    if trim:
        m = trim_streaks(m)
    ys = np.where(m.any(axis=1))[0]
    xs = np.where(m.any(axis=0))[0]
    if not len(ys) or not len(xs):
        return None
    return {'x': int(x0 + xs[0]), 'y': int(y0 + ys[0]),
            'w': int(xs[-1] - xs[0] + 1), 'h': int(ys[-1] - ys[0] + 1)}


def run_frames(L, box, dark, base_w=None):
    """slice_new.py-style run detection inside a row band (GO-Red's panels)."""
    x0, y0, x1, y1 = box
    m = L[y0:y1, x0:x1] > dark
    m[m.mean(axis=1) > 0.75, :] = False       # panel rules
    m[:, m.mean(axis=0) > 0.75] = False
    cols = m.any(axis=0)
    runs, s = [], None
    for i, v in enumerate(cols):
        if v and s is None:
            s = i
        if not v and s is not None:
            runs.append([s, i]); s = None
    if s is not None:
        runs.append([s, len(cols)])
    merged = []
    for r in runs:
        if merged and r[0] - merged[-1][1] <= 3:
            merged[-1][1] = r[1]
        else:
            merged.append(r)
    # a run far wider than one character holds several that touch (beam frames)
    if base_w:
        split = []
        for r in merged:
            w = r[1] - r[0]
            n = int(round(w / (base_w * 1.9)))   # beams legitimately widen a frame
            if n >= 2:
                col = m[:, r[0]:r[1]].sum(axis=0).astype(float)
                cuts, prev = [], 0
                for k in range(1, n):
                    want = int(round(k * w / n))
                    lo, hi = max(2, want - base_w // 2), min(w - 2, want + base_w // 2)
                    if hi > lo:
                        j = int(np.argmin(col[lo:hi]))
                        if col[lo:hi][j] <= max(1.0, col[col > 0].mean() * 0.35):
                            cuts.append(lo + j)
                for c in cuts + [w]:
                    if c - prev >= 8:
                        split.append([r[0] + prev, r[0] + c])
                    prev = c
                if not cuts:
                    split.append(r)
            else:
                split.append(r)
        merged = split
    out = []
    for cx0, cx1 in merged:
        sub = m[:, cx0:cx1]
        ys = np.where(sub.any(axis=1))[0]
        xs = np.where(sub.any(axis=0))[0]
        if not len(ys) or (cx1 - cx0) < 11 or (ys[-1] - ys[0]) < 14:
            continue
        out.append({'x': int(x0 + cx0 + xs[0]), 'y': int(y0 + ys[0]),
                    'w': int(xs[-1] - xs[0] + 1), 'h': int(ys[-1] - ys[0] + 1)})
    return out


def pack_and_write(cid, src, anims, dark):
    """Key every frame, pack into a sheet, emit atlas.json -- same format as the rest."""
    # base character size from idle, for sanity checks + scale
    base_h = max(f['h'] for f in anims['idle'])
    base_w = int(np.median([f['w'] for f in anims['idle']]))

    # the row-corruption check: reject frames without a real sprite in them
    for a, fs in anims.items():
        good = [f for f in fs if f['w'] >= base_w * 0.45 or f['h'] >= base_h * 0.45]
        if len(good) < len(fs):
            print(f'  !! {cid}.{a}: dropped {len(fs) - len(good)} broken frame(s)')
        anims[a] = good or fs

    # panels are not all drawn at one scale -- normalise oversized ones back to idle
    anim_scale = {}
    for a, fs in anims.items():
        if not fs or a == 'idle':
            anim_scale[a] = 1.0
            continue
        tall = max(f['h'] for f in fs)
        r = base_h / tall if tall else 1.0
        anim_scale[a] = round(min(1.0, r), 3) if r < 0.9 else 1.0

    allf = [f for fs in anims.values() for f in fs]
    pad = 2
    rowh = max(f['h'] for f in allf) + pad
    W = min(2048, sum(f['w'] + pad for f in allf) + pad)
    out = Image.new('RGBA', (W, rowh * 3 + pad), (0, 0, 0, 0))
    cx, cy, packed = pad, pad, {}
    for anim, fs in anims.items():
        packed[anim] = []
        for f in fs:
            if cx + f['w'] + pad > W:
                cx = pad; cy += rowh
            mgn = 1
            cut = src.crop((f['x'] - mgn, f['y'] - mgn, f['x'] + f['w'] + mgn, f['y'] + f['h'] + mgn))
            out.alpha_composite(key_solid(cut, dark).crop((mgn, mgn, mgn + f['w'], mgn + f['h'])), (cx, cy))
            packed[anim].append({'x': cx, 'y': cy, 'w': f['w'], 'h': f['h']})
            cx += f['w'] + pad
    out = out.crop(out.getbbox())

    d = ROOT / f'assets/{cid}'
    d.mkdir(parents=True, exist_ok=True)
    out.save(d / 'sheet.png')
    (d / 'atlas.json').write_text(json.dumps({
        'image': 'sheet.png', 'scale': round(TARGET_H / base_h, 3),
        'fps': {'idle': 6, 'walk': 11, 'jump': 5, 'attack': 15, 'heavy': 13, 'hurt': 6},
        'animScale': anim_scale,
        'anims': packed}, indent=1))
    print(f"{cid:<6} {out.size}  " + '  '.join(f'{k}:{len(v)}' for k, v in packed.items()))
    print(f"       base {base_w}x{base_h}px -> scale {TARGET_H / base_h:.3f}")


# -------- GekiWolf --------
gk_img = Image.open(SRC / 'gekiwolf.png').convert('RGB')
gk_L = lum(np.array(gk_img).astype(int))
gk_anims = {}
for anim, (row, cols) in GK_ANIMS.items():
    y0, y1 = GK_ROWS[row]
    fs = [cell_frame(gk_L, GK_CENTERS[c], y0, y1, GK_DARK, trim=(anim == 'walk')) for c in cols]
    gk_anims[anim] = [f for f in fs if f]
pack_and_write('geki', gk_img, gk_anims, GK_DARK)

# -------- GO-Red --------
gr_img = Image.open(SRC / 'gored.png').convert('RGB')
gr_L = lum(np.array(gr_img).astype(int))
idle0 = run_frames(gr_L, GR_ANIMS['idle'], GR_DARK)
gr_base_w = int(np.median([f['w'] for f in idle0])) if idle0 else 24
gr_anims = {a: run_frames(gr_L, b, GR_DARK, gr_base_w)
            for a, b in GR_ANIMS.items() if a != 'heavy'}
# F.SMASH: fighter+beam drawn as one connected piece per frame, and frames 2/3 touch,
# so neither run detection nor seam-splitting lands cleanly. The three thrusts sit at
# known x-ranges -- cut them outright and bbox inside each.
gr_anims['heavy'] = []
for hx0, hx1 in [(452, 546), (548, 630), (631, 726)]:
    mm = gr_L[258:300, hx0:hx1] > GR_DARK
    ys = np.where(mm.any(axis=1))[0]; xs = np.where(mm.any(axis=0))[0]
    gr_anims['heavy'].append({'x': int(hx0 + xs[0]), 'y': int(258 + ys[0]),
                              'w': int(xs[-1] - xs[0] + 1), 'h': int(ys[-1] - ys[0] + 1)})
pack_and_write('gored', gr_img, gr_anims, GR_DARK)

# -------- FX --------
fxd = ROOT / 'assets/fx'
fxd.mkdir(parents=True, exist_ok=True)
srcs = {'gekiwolf': gk_img, 'gored': gr_img}
for name, (sheet, box, key) in FX.items():
    im = srcs[sheet].crop(box)
    im = key_glow(im, key[1], key[2]) if key[0] == 'glow' else key_solid(im, key[1])
    bb = im.getbbox()
    if not bb:
        print(f'fx {name}: EMPTY'); continue
    im = im.crop(bb)
    im.save(fxd / f'{name}.png')
    print(f"fx {name:<7} {im.size}")
