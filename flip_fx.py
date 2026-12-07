#!/usr/bin/env python3
"""
Mirror effect sprites that were drawn facing the wrong way.

drawProjectile does ctx.scale(pr.facing, 1) and draws the art unflipped when the owner
faces RIGHT, so every directional effect has to point right in the source. Checked against
arrow / arrblue / luparrow / grarrow / grbullet / grhooktip -- all of which do -- so any
sprite pointing left flies backwards for its whole life.

    python flip_fx.py --check                    # report, write nothing
    python flip_fx.py dbazrocket brdrill         # mirror these (backs up first)
    python flip_fx.py brdrill --trim             # mirror AND drop detached fragments
"""
import argparse
import shutil
from pathlib import Path
import numpy as np
from PIL import Image
from scipy import ndimage

ROOT = Path(__file__).parent
FX = ROOT / 'assets' / 'fx'
BACKUP = '.preflip'


def mass_bias(path):
    """Where is the sprite's visual weight? A rocket's nose is dense, its exhaust is not,
    so a strong bias tells you which way it is pointing. Returns -1..+1, + meaning right."""
    a = np.asarray(Image.open(path).convert('RGBA')).astype(float)
    al = a[..., 3]
    if al.sum() == 0:
        return 0.0
    xs = np.arange(a.shape[1])
    centre = (al.sum(axis=0) * xs).sum() / al.sum()
    return (centre / a.shape[1] - 0.5) * 2


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('names', nargs='*')
    ap.add_argument('--check', action='store_true')
    ap.add_argument('--trim', action='store_true',
                    help='keep only the largest connected blob (drops stray fragments)')
    args = ap.parse_args()

    if args.check:
        print(f'{"sprite":<16}{"bias":>7}   (+ = weight on the right)')
        for n in sorted(p.stem for p in FX.glob('*.png')):
            b = mass_bias(FX / f'{n}.png')
            if abs(b) > 0.12:
                print(f'{n:<16}{b:>+7.2f}')
        return

    for n in args.names:
        p = FX / f'{n}.png'
        if not p.exists():
            print(f'{n}: missing'); continue
        im = Image.open(p).convert('RGBA')
        before = mass_bias(p)

        if args.trim:
            a = np.asarray(im).copy()
            lab, cnt = ndimage.label(a[..., 3] > 40)
            if cnt > 1:
                sizes = np.bincount(lab.ravel()); sizes[0] = 0
                keep = sizes.argmax()
                dropped = int((lab > 0).sum() - sizes[keep])
                a[..., 3] = np.where(lab == keep, a[..., 3], 0)
                im = Image.fromarray(a, 'RGBA')
                print(f'{n}: trimmed {cnt - 1} stray blob(s), {dropped} px')
                bb = im.getbbox()
                if bb:
                    im = im.crop(bb)

        im = im.transpose(Image.FLIP_LEFT_RIGHT)
        bak = p.with_suffix('.png' + BACKUP)
        if not bak.exists():
            shutil.copy2(p, bak)
        im.save(p)
        print(f'{n}: mirrored  {im.width}x{im.height}  bias {before:+.2f} -> {mass_bias(p):+.2f}')

    if args.names:
        print('\noriginals kept as *.png' + BACKUP + '; run build.py to refresh')


if __name__ == '__main__':
    main()
