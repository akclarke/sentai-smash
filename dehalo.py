#!/usr/bin/env python3
"""
Remove the dark halo from character sheets.

Symptom: on the old near-black placeholder background the roster looked fine. On the
painted stage plates several fighters carry a dirty dark outline. Cause: those sheets were
keyed from art composited against a dark matte, so the anti-aliased edge pixels kept a
part-transparent alpha AND a darkened RGB. Against black the fringe is invisible; against a
bright sky it is a grey rim around the fighter.

The renderer is nearest-neighbour (imageSmoothingEnabled = false), so soft edges buy
nothing here anyway. This hard-edges the alpha and repairs the colour underneath:

  1. alpha >= CUT becomes fully opaque, below becomes fully transparent.
  2. any pixel that was part-transparent and survives step 1 has its RGB replaced by the
     nearest fully-opaque neighbour's colour, so no darkened edge pixel remains.

    python dehalo.py --dry          # report only, writes nothing
    python dehalo.py                # fix every affected sheet (backs up first)
    python dehalo.py deka don       # fix specific fighters
"""
import argparse
import shutil
import sys
from pathlib import Path
import numpy as np
from PIL import Image
from scipy import ndimage

ROOT = Path(__file__).parent
ASSETS = ROOT / 'assets'
CUT = 128            # alpha at or above this is kept as solid
BACKUP = '.prehalo'


def analyse(a):
    alpha = a[..., 3]
    lum = a[..., :3].mean(axis=2)
    opaque = alpha >= 250
    semi = (alpha > 8) & (alpha < 250)
    if not opaque.any() or not semi.any():
        return 0, 0.0
    return int(semi.sum()), float(lum[opaque].mean() - lum[semi].mean())


def dehalo(a):
    alpha = a[..., 3]
    solid = alpha >= 250
    keep = alpha >= CUT
    # pixels promoted to opaque that were not solid before -- these carry the dark tint
    promoted = keep & ~solid
    out = a.copy()
    if promoted.any() and solid.any():
        # nearest solid pixel for every position, then paint the promoted ones with it
        idx = ndimage.distance_transform_edt(~solid, return_distances=False,
                                             return_indices=True)
        for c in range(3):
            ch = out[..., c]
            ch[promoted] = a[..., c][tuple(i[promoted] for i in idx)]
    out[..., 3] = np.where(keep, 255, 0)
    return out


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('names', nargs='*')
    ap.add_argument('--dry', action='store_true')
    args = ap.parse_args()

    names = args.names or sorted(
        d.name for d in ASSETS.iterdir()
        if d.is_dir() and not d.name.startswith('_') and (d / 'sheet.png').exists()
        and d.name not in ('fx', 'stages'))

    print(f'{"fighter":<16} {"semi before":>12} {"Δlum":>7} {"semi after":>11} {"opaque Δ":>9}')
    print('-' * 62)
    touched = 0
    for name in names:
        p = ASSETS / name / 'sheet.png'
        a = np.asarray(Image.open(p).convert('RGBA')).astype(np.int16)
        semi_before, delta = analyse(a)
        if semi_before == 0:
            continue                                   # already clean, leave it alone
        fixed = dehalo(a)
        semi_after, _ = analyse(fixed)
        d_op = int((fixed[..., 3] >= 250).sum()) - int((a[..., 3] >= 250).sum())
        print(f'{name:<16} {semi_before:>12,} {delta:>7.1f} {semi_after:>11,} {d_op:>+9,}')
        touched += 1
        if not args.dry:
            bak = p.with_suffix('.png' + BACKUP)
            if not bak.exists():
                shutil.copy2(p, bak)
            Image.fromarray(fixed.astype('uint8'), 'RGBA').save(p)
    print()
    if args.dry:
        print(f'{touched} sheet(s) would be repaired. Nothing written.')
    else:
        print(f'{touched} sheet(s) repaired. Originals kept as *.png{BACKUP}.')
        print('Run build.py to refresh the embedded builds.')


if __name__ == '__main__':
    main()
