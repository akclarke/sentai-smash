#!/usr/bin/env python3
"""
Cut ToQ #1's effect, obstacle and HUD art out of `toq1 v1.png` into assets/fx/.

Rows 18-20 of his sheet are the asset rows -- the five Renketsu Bazooka shots, the
crossing gate, the rail bed, the Red Ressha platform, the Hyper express, and the HUD
Changer and Ressha keys. They are indexed the same way slice_toq1.py indexes poses
([row, figure]), because they are laid out with the same drift off the header grid.

Names are all `toq`-prefixed: FX_NAMES is a flat global namespace and `hyper` is already
GekiViolet's Wolf Pack art.

    python extract_toq1_fx.py
"""
from pathlib import Path

import numpy as np
from PIL import Image
from scipy import ndimage

import slice_toq1 as S

OUT = Path(__file__).parent / 'assets' / 'fx'
CUT = 128            # same hard-alpha cut dehalo.py applies to the character sheets

# name -> [row, figure]
FX = {
    # --- Renketsu Bazooka, one round per Ressha colour (row 18) ---
    'toqshotred':    [18, 0],
    'toqshotblue':   [18, 1],
    'toqshotyellow': [18, 2],
    'toqshotgreen':  [18, 3],
    'toqshotpink':   [18, 4],
    # --- Stop-Signal Guard: the gate itself, and the bell-chime impact ---
    'toqgate':       [14, 0],
    'toqgatehit':    [18, 8],
    # --- Rail Slide: the glowing bed he lays down, and its steam ---
    'toqrail':       [18, 10],
    'toqsteam':      [18, 11],
    # --- Red Ressha Vault: the engine that doubles as a platform ---
    'toqressha':     [19, 0],
    # --- Hyper Last Train Crash: the express, and its burst ---
    'toqhyper':      [19, 1],
    'toqblast':      [19, 4],
    'toqspark':      [19, 5],
    'toqdial':       [19, 7],
    # --- HUD: the ToQChanger plate and the five Ressha keys ---
    'toqchanger':    [20, 0],
    'toqkeyred':     [20, 4],
    'toqkeyblue':    [20, 5],
    'toqkeyyellow':  [20, 6],
    'toqkeygreen':   [20, 7],
    'toqkeypink':    [20, 8],
}


def harden(im):
    """Hard-edge the alpha and repair the rim, exactly as dehalo.py does for sheets.

    The renderer draws nearest-neighbour, so a soft edge buys nothing and a part
    transparent pixel keeps the magenta it was keyed against -- a pink rim on a stage.
    """
    a = np.asarray(im).astype(np.int16)
    alpha = a[..., 3]
    solid = alpha >= 250
    keep = alpha >= CUT
    out = a.copy()
    promoted = keep & ~solid
    if promoted.any() and solid.any():
        idx = ndimage.distance_transform_edt(~solid, return_distances=False,
                                             return_indices=True)
        for c in range(3):
            out[..., c][promoted] = a[..., c][tuple(i[promoted] for i in idx)]
    out[..., 3] = np.where(keep, 255, 0)
    ys, xs = np.where(out[..., 3] > 0)
    if not len(ys):
        return None
    out = out[ys.min():ys.max() + 1, xs.min():xs.max() + 1]
    return Image.fromarray(out.astype('uint8'), 'RGBA')


def main():
    a, dist, dividers = S.load()
    grid = S.build(a, dist, dividers)
    OUT.mkdir(parents=True, exist_ok=True)
    for name, (r, f) in FX.items():
        if r >= len(grid) or f >= len(grid[r]) or grid[r][f] is None:
            raise SystemExit(f'{name}: row {r} figure {f} does not exist '
                             f'(row {r} has {len(grid[r])})')
        im = harden(grid[r][f])
        if im is None:
            raise SystemExit(f'{name}: nothing survived the alpha cut')
        im.save(OUT / f'{name}.png')
        print(f'  {name:<16} {im.width:>4}x{im.height:<4}')
    print(f'{len(FX)} fx sprites -> {OUT}')


if __name__ == '__main__':
    main()
