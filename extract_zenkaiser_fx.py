#!/usr/bin/env python3
"""
Cut Zenkaizer's effect, projectile and HUD art out of `zenkaiser -2.png` into assets/fx/.

Rows 24-26 of his sheet are the asset rows -- the Geartlinger rounds, Secchan's radar
rings, the Juran crescent, the Gaon claw bolts, the Magine stars, the Vroon rubble, the
Super Buster drills, the Tenlance, the Geartlinger itself, the Zenkai Buckle and the four
Kikainoid gear medals. Three poses from the character rows come along too, because they
are the art three specials need in flight rather than in hand: the Vroon locomotive, the
Magine smoke puff and Secchan on his shoulder.

They are indexed the same way slice_zenkaiser.py indexes poses ([row, figure]), because
they are laid out with the same drift off the header grid.

Names are `zen`-prefixed: FX_NAMES is a flat global namespace, and `claw`, `ring`,
`slash` and `drill` are already GekiViolet's, RyusoulRed's and MegaRed's art. The one
exception is `zen_bullet`, which the wiring guide names outright.

    python extract_zenkaiser_fx.py
"""
from pathlib import Path

import numpy as np
from PIL import Image
from scipy import ndimage

import slice_zenkaiser as S

OUT = Path(__file__).parent / 'assets' / 'fx'
CUT = 128            # same hard-alpha cut dehalo.py applies to the character sheets

# name -> [row, figure]
FX = {
    # --- Geartlinger Rapid Fire: the rainbow gear round, head and trail (row 24) ---
    'zen_bullet':    [24, 0],
    'zenbullet2':    [24, 2],
    # --- Secchan Alert: the radar rings that go up when the parry catches ---
    'zenradar':      [24, 10],
    'zenradar2':     [24, 5],
    # --- Juran Sword: the flaming crescent, and its impact burst ---
    'zenslash':      [24, 11],
    'zenslash2':     [24, 12],
    # --- Gaon Claw: the shredding bolts ---
    'zenclaw':       [24, 13],
    # --- Magine Fortune Spell: the homing star sigil, big and small ---
    'zenstar':       [24, 16],
    'zenstar2':      [24, 14],
    # --- Vroon Pick Hammer: the floor it fractures (row 25) ---
    'zenrubble':     [25, 0],
    # --- Super Buster: the green drill-missile ---
    'zendrill':      [25, 1],
    'zendrill2':     [25, 2],
    # --- Zenkai Tenlance, thrown (the finisher) and swung ---
    'zenlance':      [25, 4],
    'zenlance2':     [25, 3],
    # --- ZenKaijuDrill: the spinning drill-vehicle's spiral ---
    'zenspiral':     [25, 6],
    'zenspiral2':    [25, 7],
    # --- HUD and in-hand art (row 26) ---
    'zengeartlinger': [26, 0],
    'zenbuckle':      [26, 4],       # the base-form buckle, and the HUD's white gear
    'zenbucklelit':   [26, 3],       # the same plate mid-swap, lit
    'zengearjuran':   [26, 6],
    'zengeargaon':    [26, 7],
    'zengearmagine':  [26, 8],
    'zengearvroon':   [26, 9],
    # --- three off the character rows, needed as loose art rather than as poses ---
    'zenvroon':       [15, 5],       # the locomotive the Turbo Dash steamrolls behind
    'zensmoke':       [13, 10],      # the Magine Illusion teleport puff
    'zensecchan':     [7, 6],        # Secchan himself, perched and squawking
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
    a, dist = S.load()
    grid = S.build(a, dist)
    OUT.mkdir(parents=True, exist_ok=True)
    for name, (r, f) in FX.items():
        if r >= len(grid) or f >= len(grid[r]) or grid[r][f] is None:
            raise SystemExit(f'{name}: row {r} figure {f} does not exist '
                             f'(row {r} has {len(grid[r]) if r < len(grid) else 0})')
        im = harden(grid[r][f])
        if im is None:
            raise SystemExit(f'{name}: nothing survived the alpha cut')
        im.save(OUT / f'{name}.png')
        print(f'  {name:<17} {im.width:>4}x{im.height:<4}')
    print(f'{len(FX)} fx sprites -> {OUT}')


if __name__ == '__main__':
    main()
