"""Build all four of ShinkenRed's atlases -- one per Mojikara.

    refsheets/shinken2.png        ->  assets/shinken/{sheet.png,atlas.json}          (fire)
    ../shinken red 2 <kanji>.png  ->  assets/shinken_<kanji>/{sheet.png,atlas.json}

The fire sheet is re-sliced here rather than by reslice_shinken.py, which restored his
black trousers by filling each column top to bottom and left black slabs hanging off
raised swords in half his frames. mk_seg's keyer bridges only short gaps between runs
of suit red, so the slabs are gone.

The variant sheets only draw ShinkenRed attacking -- there is no walk, run, jump,
block or hurt on them -- so those animations are lifted frame-for-frame out of the
fire atlas. That keeps every variant a COMPLETE atlas with the same animation names,
which is what lets the engine swap the whole atlas on a kanji change instead of
resolving each animation against two sheets at draw time.

Two things are matched to the fire atlas rather than measured freely:

  * scale  -- from the height of the SUIT (deep red pixels) in the idle frames, not
              the frame box. The variant idles carry an aura that overhangs the body,
              and sizing off the box would shrink him ~12% the moment a kanji lit up.
  * bottom -- a frame's bottom edge is the boots, again not the art box, or aura
              drawn under his feet would lift him off the floor.

Run from sentai-smash-current/ with the interpreter's full path, then build.py.
"""
import json
import sys
from pathlib import Path

import numpy as np
from PIL import Image

from mk_seg import load, suit_mask

ROOT = Path(__file__).parent
BASE = ROOT / 'assets' / 'shinken'
FIRE_SRC = 'refsheets/shinken2.png'
SRC = {
    'thunder': '../shinken red 2 thunder.png',
    'heart':   '../shinken red 2 heart.png',
    'warrior': '../shinken red 2 warrior.png',
}
# Animations the variant sheets simply do not draw -- taken from the fire atlas.
FROM_BASE = ['walk', 'run', 'jump', 'jumpfall', 'block', 'hurt']
TARGET_H = 86.0          # what the fire atlas has always rendered his idle at

# The fire sheet is laid out by CATEGORY, not by move: one band of ground attacks for
# the whole ground kit, where the Mojikara sheets give a band per move. So the tilts,
# the dash attack and the smashes come out of the same seven poses, and a couple of
# them do double duty. The three inscriptions are where this kit has its own art.
#   r0 idle+walk+run  r1 jumping    r2 aerials + arcs   r3 ground attacks
#   r4 block+hurt     r5 up special r6 neutral special  r7 side special
#   r8 down special   r9 the four kanji
FIRE_ROWMAP = {
    'idle':      [(0, 0), (0, 1), (0, 2), (0, 3)],
    'walk':      [(0, 6), (0, 7), (0, 8)],
    'run':       [(0, 10), (0, 11), (0, 12)],
    'jump':      [(1, 2)],
    'jumpfall':  [(1, 6), (1, 7), (1, 8)],
    'block':     [(4, 0), (4, 1)],
    'hurt':      [(4, 4), (4, 5), (4, 6)],
    'nair':      [(2, 0), (2, 1)],
    'fair':      [(2, 2), (2, 3)],
    'bair':      [(2, 6)],
    'uair':      [(2, 4), (2, 8)],
    'dair':      [(2, 5), (2, 7)],
    'light1':    [(3, 0)],
    'light2':    [(3, 1)],
    'light3':    [(3, 6)],
    'attack':    [(3, 0)],
    'crouchatk': [(3, 4)],             # the prone low thrust IS his down tilt
    'dashatk':   [(3, 3, 1, 2)],       # cell 3 merges a thrust and a lunging fire slash
    'sidetilt':  [(3, 2), (3, 6)],     # step in, then the slash
    'heavy':     [(3, 3, 0, 2), (3, 5)],   # fire thrust into the big crouched arc
    'uptilt':    [(2, 8)],             # sword straight up; the sheet has no ground version
    'upsmash':   [(2, 4), (2, 8)],
    'spiral':    [(5, 0), (5, 2), (5, 3), (5, 4)],
    'shotcast':  [(6, 0), (6, 1), (6, 3)],
    'inscribe':  [(6, 3), (6, 4)],
    'rekka':     [(7, 0), (7, 1), (7, 2), (7, 3)],
    'sheath':    [(8, 0), (8, 1), (8, 2)],
}
FIRE_FPS = {'idle': 6, 'walk': 9, 'run': 12, 'jump': 9, 'jumpfall': 8,
            'nair': 12, 'fair': 12, 'bair': 12, 'uair': 12, 'dair': 12,
            'light1': 14, 'light2': 14, 'light3': 14, 'attack': 13, 'crouchatk': 12,
            'dashatk': 13, 'sidetilt': 13, 'heavy': 11, 'uptilt': 13, 'upsmash': 12,
            'block': 6, 'hurt': 7, 'spiral': 14, 'inscribe': 8, 'shotcast': 10,
            'rekka': 10, 'sheath': 12}
FIRE_HOLD = ['jumpfall', 'block', 'shotcast', 'inscribe', 'heavy', 'crouchatk',
             'dashatk', 'sidetilt', 'uptilt', 'upsmash']

# (band, component index) into mk_seg.load(). Components are ordered left to right.
# Read off the contact sheets rendered by `python mk_seg.py <sheet> <tag>`.
#   r0 idle          r1 jab          r2 forward tilt   r3 up tilt      r4 down tilt
#   r5 dash          r6 fwd smash    r7 up smash       r8 down smash   r9 aerials
#   r10 neutral sp   r11 side sp     r12 up sp         r13 kanji display
ROWMAP = {
    'idle':      [(0, 0), (0, 1), (0, 2), (0, 3)],
    'light1':    [(1, 1), (1, 2)],
    'attack':    [(1, 1), (1, 2)],
    # the whole jab string comes off the jab row now that the tilts are real moves
    'sidetilt':  [(2, 1), (2, 3)],
    'uptilt':    [(3, 2), (3, 3)],   # 3 is where the arc actually leaves the sword
    'dashatk':   [(5, 4), (5, 6)],
    'upsmash':   [(7, 2), (7, 3)],   # 4 is a bare arc on two of the three sheets
    'nair':      [(9, 0)],
    'fair':      [(9, 2)],
    'bair':      [(9, 4)],
    'uair':      [(9, 6), (9, 7)],
    'dair':      [(9, 9), (9, 10)],
    'shotcast':  [(10, 1), (10, 2), (10, 3)],
    'rekka':     [(11, 0), (11, 1), (11, 2), (11, 3)],
    'spiral':    [(12, 0), (12, 1), (12, 2), (12, 3), (12, 4), (12, 5)],
    'sheath':    [(8, 0), (8, 1), (8, 2), (8, 3)],
    'inscribe':  [(13, 1), (13, 2)],
}
# The elemental effects, lifted off the same sheets, so a warrior-blue ShinkenRed
# does not swing an orange fire arc. Indices count from the END of the row: how many
# character frames precede the effects varies per sheet, how many effects trail it
# does not. Names match the fire FX they stand in for -- resolveFx() appends the
# kanji id and falls back to the fire art if a sprite is missing.
#   r3 up tilt: 5 elemental arcs   r8 down smash: rings   r10 neutral: the projectile
#   r11 side special: the beam     r12 up special: the tornado
FXMAP = {
    'shfire':   (10, -2),
    'shflame1': (3, -4),
    'shrekka1': (3, -3),
    'shrekka2': (3, -1),
    'shtorn1':  (12, -3),      # -4 still has his helmet inside the funnel
    'shtorn2':  (12, -1),
    'shring1':  (8, -3),
    'shring2':  (8, -1),
}

# The three sheets do not hold the same frame count per row -- thunder spends two
# whole cells of its jab row on a bare bolt, and each artist pass put the low sweep
# somewhere different -- so the rows that differ are pinned per kanji.
OVERRIDE = {
    'thunder': {'light2': [(1, 3), (1, 5)], 'light3': [(1, 7), (1, 8)],
                'heavy': [(6, 1), (6, 3)], 'crouchatk': [(4, 6)], 'uptilt': [(3, 3), (3, 4)]},
    'heart':   {'light2': [(1, 3), (1, 4)], 'light3': [(1, 6), (1, 7)],
                'heavy': [(6, 2), (6, 3)], 'crouchatk': [(4, 5)]},
    'warrior': {'light2': [(1, 3), (1, 4)], 'light3': [(1, 7), (1, 8)],
                'heavy': [(6, 2), (6, 3)], 'crouchatk': [(4, 6)]},
}

def suit(a):
    return suit_mask(a) & (a[..., 3] > 40)

def trim(im):
    """Tight-crop, but let the boots -- not stray aura -- set the bottom edge."""
    a = np.array(im).astype(int)
    al = a[..., 3] > 30
    if not al.any():
        return im
    ys, xs = np.where(al)
    y1 = ys.max()
    s = suit(a)
    if s.sum() > 40:
        y1 = int(np.where(s)[0].max())
    return im.crop((int(xs.min()), int(ys.min()), int(xs.max()) + 1, y1 + 1))

def anchor(im):
    """Horizontal anchor: the suit's centre of mass, so a big effect on one side of
    the frame does not drag him sideways between frames."""
    a = np.array(im).astype(int)
    s = suit(a)
    mass = s.sum(0).astype(float)
    if mass.sum() < 40:
        mass = (a[..., 3] > 30).sum(0).astype(float)
    if mass.sum() < 1:
        return 0.5
    cx = (np.arange(im.width) * mass).sum() / mass.sum()
    return round(float(min(0.85, max(0.15, cx / im.width))), 4)

def suit_h(im):
    s = suit(np.array(im).astype(int))
    if s.sum() < 40:
        return 0
    ys = np.where(s)[0]
    return int(ys.max() - ys.min() + 1)

def part_of(im, k, n):
    """Take the k-th of n figures out of a component that merged several poses."""
    a = np.array(im)
    xs = np.where((a[..., 3] > 40).any(0))[0]
    x0, w = xs.min(), xs.max() - xs.min() + 1
    sub = a[:, int(x0 + w * k / n):int(x0 + w * (k + 1) / n)]
    ys = np.where((sub[..., 3] > 40).any(1))[0]
    sx = np.where((sub[..., 3] > 40).any(0))[0]
    return Image.fromarray(sub[ys.min():ys.max() + 1, sx.min():sx.max() + 1], 'RGBA')

def cut(bands, cells, who):
    """A cell is (row, index), or (row, index, k, n) to even-split a merged blob."""
    frames = []
    for cell in cells:
        r, i = cell[0], cell[1]
        if r >= len(bands) or i >= len(bands[r]) or i < -len(bands[r]):
            raise SystemExit(f'{who}: r{r} idx{i} out of range '
                             f'({len(bands[r]) if r < len(bands) else "no band"})')
        im = bands[r][i]
        if len(cell) == 4:
            im = part_of(im, cell[2], cell[3])
        frames.append(trim(im))
    return [(f, anchor(f)) for f in frames]

def build_fire():
    """Re-slice the fire sheet. Returns (atlas dict, borrowed frames, target suit px)."""
    anims = cut_all(load(FIRE_SRC), FIRE_ROWMAP, 'fire')
    sh = max(suit_h(f) for f, _ in anims['idle'])
    ih = max(f.height for f, _ in anims['idle'])
    scale = round(TARGET_H / ih, 4)
    d = pack(anims, BASE, scale, FIRE_FPS, FIRE_HOLD, {})
    print(f'shinken{"":<9} {d["_size"]} scale {scale}  {len(d["anims"])} anims  '
          f'{sum(len(v) for v in d["anims"].values())} frames  (suit {sh}px)')
    return d, {nm: list(anims[nm]) for nm in FROM_BASE}, sh * scale

def cut_all(bands, rowmap, who):
    return {nm: cut(bands, cells, who) for nm, cells in rowmap.items()}

def pack(anims, dest, scale, fps, hold, ascale):
    PAD, MAXW = 2, 640
    x = y = PAD
    rowh = 0
    placed = {}
    for nm, frames in anims.items():
        for i, (f, ax) in enumerate(frames):
            if x + f.width + PAD > MAXW:
                x = PAD
                y += rowh + PAD
                rowh = 0
            placed[(nm, i)] = (x, y, f, ax)
            x += f.width + PAD
            rowh = max(rowh, f.height)
    sheet = Image.new('RGBA', (MAXW, y + rowh + PAD), (0, 0, 0, 0))
    aj = {}
    for (nm, i), (px, py, f, ax) in sorted(placed.items()):
        sheet.paste(f, (px, py), f)
        aj.setdefault(nm, []).append({'x': px, 'y': py, 'w': f.width, 'h': f.height, 'ax': ax})

    dest.mkdir(parents=True, exist_ok=True)
    old = dest / 'sheet.png'
    if old.exists() and not (dest / 'sheet_PRESLAB.png').exists():
        old.rename(dest / 'sheet_PRESLAB.png')      # keep the pre-reslice art, as ever
    sheet.save(dest / 'sheet.png')
    d = {'image': 'sheet.png', 'scale': scale, 'fps': fps, 'anims': aj,
         'holdLast': hold, 'animScale': ascale}
    json.dump(d, open(dest / 'atlas.json', 'w'), indent=1)
    return dict(d, _size=sheet.size)

def build(kanji, src, fire, borrowed, target_suit):
    bands = load(src)
    anims = cut_all(bands, {**ROWMAP, **OVERRIDE[kanji]}, kanji)
    for nm in FROM_BASE:
        anims[nm] = list(borrowed[nm])

    # scale so his body is exactly the size it is on the fire atlas
    sh = max(suit_h(f) for f, _ in anims['idle'])
    scale = round(target_suit / sh, 4)

    fxdir = ROOT / 'assets' / 'fx'
    for nm, (r, i) in FXMAP.items():
        trim(bands[r][i]).save(fxdir / f'{nm}_{kanji}.png')

    # The borrowed frames are fire-atlas pixels sitting in an atlas with a different
    # global scale. Correcting them per animation keeps every pixel untouched; scaling
    # the images themselves would resample pixel art by ~0.87.
    ascale = {nm: round(fire['scale'] / scale, 4) for nm in FROM_BASE}
    d = pack(anims, ROOT / 'assets' / f'shinken_{kanji}', scale,
             fire['fps'], fire['holdLast'], ascale)
    print(f'shinken_{kanji:<8} {d["_size"]} scale {scale}  '
          f'{len(d["anims"])} anims  {sum(len(v) for v in d["anims"].values())} frames'
          f'  (suit {sh}px)  + {len(FXMAP)} fx')

if __name__ == '__main__':
    fire, borrowed, target = build_fire()
    print(f'his body renders {target:.1f}px tall -- the variants are matched to it')
    for k in (sys.argv[1:] or list(SRC)):
        build(k, SRC[k], fire, borrowed, target)
