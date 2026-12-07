#!/usr/bin/env python3
"""
Pull RedRacer's projectile and effect art out of row 12 of 'red racer v2.png'.

v1 is the better BODY sheet (88px figures against v2's 66px) but v2 carries a dedicated
effects bank: five labelled sub-rows -- auto blaster shot, auto puncher charge beam,
driving attack speed FX, twin sword crash slash FX, up special speeder trail -- each drawn
once per GEAR. The versions currently in assets/fx are tiny crops off the old v1 panel
sheet (twin is 44x23), so this is a straight upgrade.

Extraction is by connected component, NOT by a column grid: the bank's columns do not line
up with the 16-column grid the rest of the sheet uses, and cropping to them clipped GEAR 1.
Blobs are found per sub-row and returned left to right, which is robust to that.

    python extract_racer_fx.py --preview     # contact sheet of what it found, writes nothing
    python extract_racer_fx.py               # write assets/fx/*.png (backs up first)
"""
import argparse
import shutil
from pathlib import Path
import numpy as np
from PIL import Image
from scipy import ndimage

ROOT = Path(__file__).parent
SRC = ROOT.parent / 'red racer v2.png'
OUT = ROOT / 'assets' / 'fx'

# The effects bank in source pixels, measured off a grid overlay. The bounds matter:
# starting any higher catches the boots of the team-palette figures in row 11, any further
# left catches the sub-row label text, and any lower catches the GEAR caption strip -- all
# three showed up as bogus "effects" on the first pass.
BANK = (208, 1044, 1254, 1214)
# sub-row -> (fx base name, how many gear variants to keep)
# gear 1 keeps the plain name so nothing that already references it has to change.
ROWS = [
    ('auto',    'AUTO BLASTER SHOT'),
    ('gflame',  'AUTO PUNCHER CHARGE BEAM'),
    ('glines',  'DRIVING ATTACK SPEED FX'),
    ('twin',    'TWIN SWORD CRASH SLASH FX'),
    ('speeder', 'UP SPECIAL SPEEDER TRAIL'),
]
GEARS = 4                     # keep the first four blobs: gear 1..4
# The speed-line and afterimage effects are drawn as several detached streaks, so the merge
# tolerance has to exceed the gaps INSIDE one effect while staying under the ~20px gutter
# between gear columns.
MERGE_GAP = 12
MIN_AREA = 60


def load_bank():
    im = Image.open(SRC).convert('RGB').crop(BANK)
    a = np.asarray(im).astype(int)
    # chroma key off the border, same rule slice_grid uses
    border = np.concatenate([a[0], a[-1], a[:, 0], a[:, -1]])
    bg = np.median(border, axis=0)
    mask = np.abs(a - bg).sum(axis=2) > 70
    return im, a, mask


def sub_rows(mask, n=5):
    """Split the bank into its labelled sub-rows on the empty scanlines between them."""
    prof = mask.sum(axis=1)
    thr = max(2, prof.max() * 0.02)
    bands, start = [], None
    for y, v in enumerate(prof):
        if v > thr and start is None:
            start = y
        elif v <= thr and start is not None:
            if y - start >= 8:
                bands.append((start, y))
            start = None
    if start is not None and len(prof) - start >= 8:
        bands.append((start, len(prof)))
    return bands


def blobs_in(mask, y0, y1):
    """Effects in one sub-row, left to right, merged across small horizontal gaps."""
    band = mask[y0:y1]
    cols = band.any(axis=0)
    runs, s = [], None
    for x, v in enumerate(cols):
        if v and s is None:
            s = x
        elif not v and s is not None:
            runs.append([s, x]); s = None
    if s is not None:
        runs.append([s, len(cols)])
    merged = []
    for r in runs:
        if merged and r[0] - merged[-1][1] <= MERGE_GAP:
            merged[-1][1] = r[1]
        else:
            merged.append(r)
    out = []
    for x0, x1 in merged:
        sub = band[:, x0:x1]
        if sub.sum() < MIN_AREA:
            continue
        ys = np.where(sub.any(axis=1))[0]
        out.append((x0, y0 + ys[0], x1, y0 + ys[-1] + 1))
    return out


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--preview', action='store_true')
    args = ap.parse_args()

    im, a, mask = load_bank()
    bands = sub_rows(mask)
    print(f'bank {im.width}x{im.height}, {len(bands)} sub-rows detected')
    if len(bands) != len(ROWS):
        print(f'!! expected {len(ROWS)} sub-rows, got {len(bands)} -- check the BANK crop')

    picked, tiles = [], []
    for i, (y0, y1) in enumerate(bands[:len(ROWS)]):
        name, label = ROWS[i]
        found = blobs_in(mask, y0, y1)
        print(f'  {name:<8} ({label}): {len(found)} effects')
        for g in range(min(GEARS, len(found))):
            x0, by0, x1, by1 = found[g]
            crop = im.crop((x0, by0, x1, by1)).convert('RGBA')
            px = np.asarray(crop).copy()
            m = mask[by0:by1, x0:x1]
            px[..., 3] = np.where(m, 255, 0)
            tile = Image.fromarray(px, 'RGBA')
            fx = name if g == 0 else f'{name}{g + 1}'
            picked.append((fx, tile))
            tiles.append((fx, tile))
            print(f'      gear {g + 1} -> {fx}.png  {tile.width}x{tile.height}')

    if args.preview:
        pad = 8
        W = sum(t.width + pad for _, t in tiles) + pad
        H = max(t.height for _, t in tiles) + pad * 2 + 14
        sheet = Image.new('RGB', (W, H), (150, 40, 150))
        x = pad
        for _, t in tiles:
            sheet.paste(t, (x, pad + 14), t)
            x += t.width + pad
        sheet.save(ROOT / 'racer_fx_preview.png')
        print('\nracer_fx_preview.png written; nothing else changed')
        return

    for fx, tile in picked:
        dest = OUT / f'{fx}.png'
        if dest.exists():
            bak = dest.with_suffix('.png.prev1')
            if not bak.exists():
                shutil.copy2(dest, bak)
        tile.save(dest)
    print(f'\nwrote {len(picked)} sprites to assets/fx/ (originals kept as *.png.prev1)')
    print('remember: add the gear variants to FX_NAMES in game.js, then run build.py')


if __name__ == '__main__':
    main()
