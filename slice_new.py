#!/usr/bin/env python3
"""
Slice the three reference sheets (Mega Red / Time Red / Red Racer) into game atlases.

These are *reference* sheets, not atlases: every animation sits in a labelled sub-panel
with drawn borders. Two things make that tractable rather than a hand-tuning slog:

  * the label text sits in its own short row band (~9px) while the sprites occupy a tall
    one (~60px), so picking the TALLEST band in a box drops the labels automatically --
    that's what was baking "HURT" and "WALK FWD (8)" into the frames before;
  * the panel borders and sub-panel dividers are lines that are bright across most of a
    row/column, so they can be erased before looking for sprites.
"""
import json
from pathlib import Path
import numpy as np
from PIL import Image
from scipy import ndimage

ROOT = Path(__file__).parent
SRC = ROOT / 'refsheets'
SHEETS = {'mega': 'megared.png', 'time': 'timered.png', 'racer': 'redracer.png'}

# animation -> generous crop box. The slicer finds the sprite band inside it.
PANELS = {
    'mega': {
        'idle':   (12, 372, 80, 440),       # MOVEMENT: IDLE (2 frames)
        'walk':   (92, 372, 172, 440),      # WALK FWD only (was mixing FWD+BACK)
                                            # no 'run' box: the DASH panel is a motion-blur
                                            # streak, and the engine cleanly falls back to
                                            # walk for running (drawFighter anim resolve)
        'jump':   (366, 372, 478, 440),     # JUMP START + APEX
        'attack': (10, 458, 84, 542),       # BASIC ATTACKS: JAB
        'heavy':  (346, 482, 387, 540),     # F.SMASH body only (before the beam & fire)
        'hurt':   (278, 844, 512, 924),     # HURT / HEAVY HURT / K.O. (figures, below the label)
    },
    'time': {
        'idle':   (316, 72, 404, 138),
        'walk':   (404, 72, 554, 138),
        'jump':   (414, 230, 488, 300),     # JUMP APEX
        'attack': (718, 70, 806, 140),      # JAB
        'heavy':  (710, 164, 762, 228),     # F.SMASH figure only (spark vector is the 'vector' fx)
        'hurt':   (305, 876, 566, 958),     # HURT / K.O.
    },
    'racer': {
        'idle':   (246, 144, 528, 186),
        'walk':   (246, 188, 528, 244),
        'jump':   (586, 292, 792, 332),     # JUMP FALL
        'attack': (798, 154, 906, 190),     # JAB
        'heavy':  (968, 154, 1152, 192),    # F.SMASH
        'hurt':   (946, 886, 1190, 962),    # HURT / K.O.
    },
}
ALIAS = {}

# Signature weapon art. Each sheet has a dedicated EFFECTS panel with the projectiles
# and slashes drawn in isolation -- far cleaner than cropping them out of an action row,
# where the character keeps ending up inside the box.
FX = {
    'drill':  ('mega',  (1132, 533, 1252, 557)),   # DRILL SNIPER CUSTOM beam
    'screw':  ('mega',  (786, 432, 872, 498)),     # SCREW DRILL SABER rush (melee)
    'volshot':('time',  (1405, 684, 1444, 712)),   # GUNNER SHOT blast (VolBlaster)
    'vector': ('time',  (1282, 682, 1354, 714)),   # TWIN VECTOR crescents (melee)
    'auto':   ('racer', (552, 770, 616, 800)),     # AUTO BLASTER SHOT
    'twin':   ('racer', (778, 766, 842, 800)),     # FENDER SWORD SLASH (melee)
}

DARK = 34
GAP = 3
MIN_W, MIN_H = 8, 18


def split_wide(strip, run, base_w):
    """Cut a run that holds more than one sprite.

    On these sheets adjacent frames often *touch* -- Mega Red's JAB panel is one
    unbroken 80px run where a character is only ~25px wide, which is why he drew as
    two overlapping copies of himself. There is no gap to merge less aggressively on,
    so instead: if a run is much wider than one character, look for the seams.

    A seam is a near-empty column between two bodies. A genuinely wide sprite (a K.O.
    pose lying down) has no such column, so it survives intact.
    """
    x0, x1 = run
    w = x1 - x0
    n = int(round(w / base_w))
    if n < 2 or base_w <= 0:
        return [run]
    col = strip[:, x0:x1].sum(axis=0).astype(float)
    thresh = max(1.0, col[col > 0].mean() * 0.35) if (col > 0).any() else 1.0
    cuts = []
    for k in range(1, n):
        want = int(round(k * w / n))
        lo, hi = max(2, want - int(base_w * 0.4)), min(w - 2, want + int(base_w * 0.4))
        if hi <= lo:
            continue
        window = col[lo:hi]
        j = int(np.argmin(window))
        if window[j] <= thresh:            # only cut where the sprites genuinely part
            cuts.append(lo + j)
    if not cuts:
        return [run]
    out, prev = [], 0
    for c in cuts + [w]:
        if c - prev >= MIN_W:
            out.append((x0 + prev, x0 + c))
        prev = c
    return out or [run]


def lum(a):
    return 0.299 * a[..., 0] + 0.587 * a[..., 1] + 0.114 * a[..., 2]


def bands(mask, axis):
    hits = mask.any(axis=axis)
    out, s = [], None
    for i, v in enumerate(hits):
        if v and s is None:
            s = i
        if not v and s is not None:
            out.append((s, i)); s = None
    if s is not None:
        out.append((s, len(hits)))
    return out


def frames(L, box, base_w=None):
    x0, y0, x1, y1 = box
    m = L[y0:y1, x0:x1] > DARK
    m[m.mean(axis=1) > 0.72, :] = False     # panel borders / rules
    m[:, m.mean(axis=0) > 0.72] = False     # sub-panel dividers
    rb = bands(m, 1)
    if not rb:
        return []
    top, bot = max(rb, key=lambda b: b[1] - b[0])    # tallest band = sprites, not labels
    strip = m[top:bot]
    runs = [list(r) for r in bands(strip, 0)]
    merged = []
    for r in runs:
        if merged and r[0] - merged[-1][1] <= GAP:
            merged[-1][1] = r[1]
        else:
            merged.append(r)
    # a run far wider than one character is holding several that touch -- split them
    if base_w:
        split = []
        for r in merged:
            if (r[1] - r[0]) > base_w * 1.55:
                split += list(split_wide(strip, (r[0], r[1]), base_w))
            else:
                split.append(tuple(r))
        merged = [list(r) for r in split]
    out = []
    for cx0, cx1 in merged:
        sub = strip[:, cx0:cx1]
        ys = np.where(sub.any(axis=1))[0]
        xs = np.where(sub.any(axis=0))[0]
        if not len(ys) or (cx1 - cx0) < MIN_W or (ys[-1] - ys[0]) < MIN_H:
            continue
        out.append({'x': int(x0 + cx0 + xs[0]), 'y': int(y0 + top + ys[0]),
                    'w': int(xs[-1] - xs[0] + 1), 'h': int(ys[-1] - ys[0] + 1)})
    return out


def key_out(im):
    a = np.array(im.convert('RGB')).astype(int)
    lab, _ = ndimage.label(lum(a) < DARK)
    b = set(lab[0, :]) | set(lab[-1, :]) | set(lab[:, 0]) | set(lab[:, -1])
    b.discard(0)
    fg = ndimage.binary_fill_holes(~np.isin(lab, list(b)))
    return Image.fromarray(np.dstack([a, np.where(fg, 255, 0)]).astype(np.uint8), 'RGBA')


for cid, fname in SHEETS.items():
    src = Image.open(SRC / fname).convert('RGB')
    L = lum(np.array(src).astype(int))

    # idle gives us what one character actually measures on this sheet
    idle0 = frames(L, PANELS[cid]['idle'])
    base_w = int(np.median([f['w'] for f in idle0])) if idle0 else 26
    base_h = max(f['h'] for f in idle0) if idle0 else 46
    anims = {a: frames(L, b, base_w) for a, b in PANELS[cid].items()}

    # bin obvious debris: stray bits of an adjacent effect that survived the split
    for a, fs in anims.items():
        anims[a] = [f for f in fs if f['w'] >= base_w * 0.45 or f['h'] >= base_h * 0.55] or fs

    # Panels are NOT all drawn at the same scale. The HURT art is bigger than the movement
    # art on every one of these sheets -- Red Racer's is 1.8x -- so a hit made the fighter
    # visibly balloon. Normalise each panel back to the idle character's size.
    anim_scale = {}
    for a, fs in anims.items():
        if not fs or a == 'idle':
            anim_scale[a] = 1.0
            continue
        tall = max(f['h'] for f in fs)
        r = base_h / tall if tall else 1.0
        # only ever shrink, and only when the panel is genuinely drawn oversized --
        # a tucked jump pose is legitimately shorter and must be left alone
        anim_scale[a] = round(min(1.0, r), 3) if r < 0.9 else 1.0

    for dst, srcname in ALIAS.items():
        anims[dst] = list(anims[srcname])
    # An animation the sheet barely draws, or where the box caught an effect instead of a
    # body (Mega's F.SMASH box lands on the impact star), falls back to one that works.
    for thin, fallback in [('heavy', 'attack'), ('attack', 'idle'), ('hurt', 'idle')]:
        fs = anims.get(thin, [])
        broken = (not fs) or max(f['h'] for f in fs) < base_h * 0.6
        if broken:
            anims[thin] = list(anims[fallback])
            anim_scale[thin] = anim_scale.get(fallback, 1.0)
    # drop sliver/fragment scraps (mis-segmented bits) so they never reach the atlas;
    # keep at least one frame per anim so nothing goes empty
    for a in list(anims):
        kept = [f for f in anims[a] if not (f['w'] < base_w * 0.55 and f['h'] < base_h * 0.55)
                and f['w'] >= 14 and f['h'] >= 18]
        anims[a] = kept or anims[a][:1]
    allf = [f for fs in anims.values() for f in fs]
    if not allf:
        print(f'{cid}: nothing found'); continue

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
            # key per-frame, with a 1px margin so the backdrop reaches the crop edge
            m = 1
            cut = src.crop((f['x'] - m, f['y'] - m, f['x'] + f['w'] + m, f['y'] + f['h'] + m))
            out.alpha_composite(key_out(cut).crop((m, m, m + f['w'], m + f['h'])), (cx, cy))
            packed[anim].append({'x': cx, 'y': cy, 'w': f['w'], 'h': f['h']})
            cx += f['w'] + pad
    out = out.crop(out.getbbox())

    d = ROOT / f'assets/{cid}'
    d.mkdir(parents=True, exist_ok=True)
    out.save(d / 'sheet.png')
    # These three sheets draw their characters at different pixel sizes -- Red Racer's art
    # is much smaller than Mega Red's -- so normalise every fighter to the same on-screen
    # height as the original roster, or Racer stands next to Mega looking like a child.
    TARGET_H = 86.0
    base_scale = round(TARGET_H / base_h, 3)

    (d / 'atlas.json').write_text(json.dumps({
        'image': 'sheet.png', 'scale': base_scale,
        'fps': {'idle': 6, 'walk': 11, 'jump': 5, 'attack': 15, 'heavy': 13, 'hurt': 6},
        'animScale': anim_scale,
        'anims': packed}, indent=1))
    scal = ' '.join(f'{k}x{v}' for k, v in anim_scale.items() if v != 1.0) or 'none'
    print(f"{cid:<6} {out.size}  " + '  '.join(f'{k}:{len(v)}' for k, v in packed.items()))
    print(f"       base scale {base_scale}  (char {base_h}px -> {TARGET_H:.0f}px)   panel corrections: {scal}")

fxd = ROOT / 'assets/fx'
fxd.mkdir(parents=True, exist_ok=True)
for name, (cid, box) in FX.items():
    im = key_out(Image.open(SRC / SHEETS[cid]).convert('RGB').crop(box))
    bb = im.getbbox()
    if not bb:
        print(f'fx {name}: EMPTY'); continue
    im = im.crop(bb)
    im.save(fxd / f'{name}.png')
    print(f"fx {name:<8} {im.size}")
