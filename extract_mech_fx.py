#!/usr/bin/env python3
"""
Lift the mechanic-STATE art off the mega/time/racer sheets -- the panels the first
integration pass never used:

  * Mega Red   -- DRILL SNIPER CUSTOM has one beam PER INSTALL LEVEL (LV1..FULL), the
                  SCREW DRILL SABER cone grows the same way, and the sheet ships
                  DATA INSTALL VISUAL EFFECT OVERLAYS (wireframe body glows) per tier.
  * Time Red   -- panel 8 WEAPON EFFECTS has the blue rows used by CHRONO ACCESS ACTIVE,
                  and panel 11 has the activation clock + expire burst overlays.
  * Red Racer  -- panel 9 EFFECTS SHEET has ENGINE FLAME (gear 2) and SPEED-LINES
                  (gear 4), and the header has the 1-4 GEAR SHIFT INDICATOR badges
                  that hover above his head.
"""
from pathlib import Path
import numpy as np
from PIL import Image
from scipy import ndimage

ROOT = Path(__file__).parent
OUT = ROOT / 'assets/fx'
OUT.mkdir(parents=True, exist_ok=True)


def lum(a):
    return 0.299 * a[..., 0] + 0.587 * a[..., 1] + 0.114 * a[..., 2]


def key_solid(im, dark):
    a = np.array(im.convert('RGB')).astype(int)
    lab, _ = ndimage.label(lum(a) < dark)
    b = set(lab[0, :]) | set(lab[-1, :]) | set(lab[:, 0]) | set(lab[:, -1])
    b.discard(0)
    fg = ndimage.binary_fill_holes(~np.isin(lab, list(b)))
    return Image.fromarray(np.dstack([a, np.where(fg, 255, 0)]).astype(np.uint8), 'RGBA')


def key_glow(im, lo, hi):
    a = np.array(im.convert('RGB')).astype(int)
    al = np.clip((lum(a) - lo) / (hi - lo), 0, 1) * 255
    return Image.fromarray(np.dstack([a, al]).astype(np.uint8), 'RGBA')


JOBS = {
    # ---- Mega Red: Install-tier weapon art -------------------------------------
    'drill1': ('megared', (950, 108, 1125, 150), ('glow', 28, 120)),   # LV.1 flame stream
    'drill2': ('megared', (968, 156, 1125, 203), ('glow', 28, 120)),   # LV.2 arrow beam
    'drill3': ('megared', (948, 204, 1125, 252), ('glow', 28, 125)),   # LV.3 heavy beam
    'drill4': ('megared', (935, 255, 1120, 303), ('glow', 30, 135)),   # FULL INSTALL lance
    'screw2': ('megared', (895, 426, 1010, 505), ('glow', 26, 118)),   # LV.2+ drill cone
    # DATA INSTALL overlays (LV1-3 green wireframes, FULL red)
    'ovl1':   ('megared', (488, 840, 572, 1012), ('glow', 22, 110)),
    'ovl2':   ('megared', (578, 840, 668, 1012), ('glow', 22, 110)),
    'ovl3':   ('megared', (672, 838, 762, 1012), ('glow', 22, 110)),
    'ovl4':   ('megared', (766, 838, 858, 1012), ('glow', 22, 110)),
    # ---- Time Red: Chrono Access active variants + overlays --------------------
    'volblue': ('timered', (1398, 709, 1442, 742), ('solid', 34)),     # GUNNER SHOT, blue row
    'vecblue': ('timered', (1284, 709, 1356, 743), ('solid', 34)),     # TWIN VECTOR, blue row
    'clock':   ('timered', (588, 874, 664, 952), ('glow', 24, 115)),   # ACTIVATE overlay
    'chexp':   ('timered', (905, 874, 962, 952), ('glow', 24, 115)),   # EXPIRE burst
    # ---- Red Racer: gear effects + indicator badges -----------------------------
    'gflame': ('redracer', (1112, 772, 1185, 818), ('glow', 26, 118)), # ENGINE FLAME (gear 2)
    'glines': ('redracer', (1262, 778, 1332, 818), ('glow', 26, 118)), # SPEED-LINES (gear 4)
    'gearb1': ('redracer', (386, 36, 428, 80), ('solid', 30)),
    'gearb2': ('redracer', (432, 36, 474, 80), ('solid', 30)),
    'gearb3': ('redracer', (478, 36, 520, 80), ('solid', 30)),
    'gearb4': ('redracer', (524, 36, 566, 80), ('solid', 30)),
    # ---- signature recovery art (UP+C) ------------------------------------------
    'vlaunch': ('timered', (462, 772, 500, 816), ('glow', 26, 118)),   # VECTOR LAUNCHER pillar
    'speeder': ('redracer', (1005, 455, 1042, 515), ('glow', 30, 130)),# RED SPEEDER launch smoke
    'bracejet': ('gored', (568, 906, 647, 990), ('glow', 26, 118)),    # V-MODE BRACE JET
    'ascent':  ('gekiwolf', (390, 384, 456, 437), ('glow', 30, 110)),  # WOLF SPIRIT vortex
}

# The originals live under the ChatGPT filenames, not refsheets/
GOZYU_SHEET = 'ChatGPT Image Jul 13, 2026, 03_30_38 AM.png'
BOON_SHEET = 'ChatGPT Image Jul 13, 2026, 03_30_31 AM.png'
# BOONBOOM GARAGE: the six support cars off the SPECIAL MOVES (USING BOONBOOM CARS)
# panels. Each crop was located by per-row colour-density segmentation.
RYUSOUL_SHEET = 'ChatGPT Image Jul 13, 2026, 03_30_24 AM.png'
# SOUL SWAP: the other Dino Knight Arms off the SPECIAL ATTACKS panels. Melee souls
# take the ARM art (it's the weapon he swings); projectile souls take the EFFECT.
RYUSOUL_JOBS = {
    'tricera': ((958, 147, 1152, 224), ('solid', 22)),   # TRICERASOUL arm (blue lance)
    'ptera':   ((1398, 236, 1478, 317), ('glow', 30, 120)),  # PTERA WING SLASH crescent
    'ankylo':  ((958, 329, 1152, 397), ('solid', 22)),   # ANKYLOSOUL arm (green hammer)
    'para':    ((1268, 571, 1348, 642), ('glow', 28, 115)),  # PARA SHOOTER rings
}
# side-special art for the rest of the roster
EXTRA_JOBS = {
    'feral':   ('gekiwolf', (782, 523, 915, 580), ('glow', 24, 105)),   # FERAL RUSH slash (row 7)
    'arrow':   ('timered', (1185, 678, 1258, 706), ('solid', 34)),      # ARROW VECTOR (red row)
    'arrblue': ('timered', (1185, 709, 1258, 743), ('solid', 34)),      # ...its CHRONO ACTIVE blue row
    # Beast Drive AURA OVERLAYS (geki row 9): high-low glow key keeps the aura, dims the
    # suit of the fighter drawn inside the cell -- it renders behind his real sprite.
    'aura1':   ('gekiwolf', (521, 661, 587, 715), ('glow', 64, 150)),   # TIER 1 (25%)
    'aura2':   ('gekiwolf', (1043, 661, 1109, 715), ('glow', 64, 150)), # TIER 3 (100%)
    'foam':    ('gored', (131, 902, 226, 994), ('solid', 30)),          # RESCUE FOAM puddle
}
BOON_JOBS = {
    'van':    ((1395, 140, 1447, 205), ('solid', 30)),   # BOONBOOM VAN (blue)
    'wagon':  ((1222, 217, 1263, 282), ('solid', 30)),   # BOONBOOM WAGON (pink)
    'dump':   ((1399, 294, 1482, 358), ('solid', 30)),   # BOONBOOM DUMP (green)
    'mixer':  ((1220, 370, 1332, 429), ('solid', 30)),   # BOONBOOM MIXER (yellow)
    'dozer':  ((1126, 441, 1179, 501), ('solid', 30)),   # BOONBOOM DOZER (red/orange)
    'patrol': ((1002, 513, 1066, 577), ('solid', 30)),   # PATROL BOON (white)
}
GOZYU_JOBS = {
    'rush':     ((1380, 162, 1470, 255), ('glow', 34, 120)),   # WILD RUSH impact slash
    'wildform': ((860, 690, 946, 812), ('glow', 30, 115)),     # WILD GOZYUWOLF golden form
    'uhowl':    ((1246, 598, 1455, 680), ('glow', 34, 120)),   # ULTIMATE HOWL blast
    'preymark': ((1390, 865, 1465, 935), ('solid', 30)),       # emblem = the prey mark
}

for name, (box, key) in GOZYU_JOBS.items():
    JOBS[name] = ('__gozyu__', box, key)
for name, (box, key) in BOON_JOBS.items():
    JOBS[name] = ('__boon__', box, key)
for name, (box, key) in RYUSOUL_JOBS.items():
    JOBS[name] = ('__ryusoul__', box, key)
for name, (sheet, box, key) in EXTRA_JOBS.items():
    JOBS[name] = (sheet, box, key)
for name, (sheet, box, key) in JOBS.items():
    src = (ROOT / GOZYU_SHEET if sheet == '__gozyu__'
           else ROOT / BOON_SHEET if sheet == '__boon__'
           else ROOT / RYUSOUL_SHEET if sheet == '__ryusoul__'
           else ROOT / 'refsheets' / f'{sheet}.png')
    im = Image.open(src).convert('RGB').crop(box)
    im = key_glow(im, key[1], key[2]) if key[0] == 'glow' else key_solid(im, key[1])
    bb = im.getbbox()
    if not bb:
        print(f'{name}: EMPTY'); continue
    im = im.crop(bb)
    im.save(OUT / f'{name}.png')
    print(f'{name:<8} {im.size}')
