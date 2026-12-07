#!/usr/bin/env python3
"""
Cut GaoRed's Power Animal, projectile and HUD art out of the three stance sheets into
assets/fx/.

Each sheet carries its own asset rows -- the king sheet's PROJECTILES / EFFECTS and
IMPACT EFFECTS panels, the muscle sheet's ROW 20 (standalone projectiles) and ROW 21
(HUD overlays & Gao Jewels), the guardian sheet's ROW 21 and ROW 22. They are indexed
[band, figure] exactly as slice_gaored.py indexes poses.

Every name is `gao`-prefixed: FX_NAMES is one flat global namespace and `claw`, `ring`,
`slash`, `feral` and `pack` are already GekiViolet's, RyusoulRed's and MegaRed's art.

    python extract_gaored_fx.py
"""
from pathlib import Path

import numpy as np
from PIL import Image
from scipy import ndimage

import slice_gaored as S

OUT = Path(__file__).parent / 'assets' / 'fx'
CUT = 128            # the same hard-alpha cut dehalo.py applies to the character sheets

# stance -> {name: [band, figure]}
FX = {
    'king': {
        # --- the five Power Animals, as the projectiles the specials fire ---
        'gaolion':      [13, 7],     # the full fire-lion head, GaoLion Fire-Dash
        'gaolion2':     [13, 5],     # mid-flight, still forming
        'gaoeagle':     [14, 4],     # GaoEagle Feather Pierce
        'gaoeagle2':    [14, 6],
        'gaoshark':     [15, 3],     # GaoShark Spiral
        'gaoshark2':    [15, 5],
        'gaosharkfoam': [15, 6],     # the water vortex the spiral leaves
        'gaobison':     [16, 2],     # GaoBison, the parry's counter-charge
        'gaobison2':    [16, 5],
        'gaotiger':     [17, 4],     # GaoTiger counter-slash
        'gaotiger2':    [17, 6],
        # --- the two summons ---
        'gaofalcon':    [23, 3],
        'gaofalcon2':   [23, 4],
        'gaogorilla':   [24, 2],
        'gaogorilla2':  [24, 4],
        # --- Hyakujuu Gattai: the lion emblem that forms for the finisher ---
        'gaoemblem':    [25, 2],
        'gaoemblem2':   [25, 3],
        # --- loose projectile art off the PROJECTILES / EFFECTS panel ---
        'gaoflame':     [31, 0],
        'gaoflame2':    [31, 1],
        'gaolionbig':   [31, 2],     # the finisher's screen-clearing lion
        'gaospark':     [32, 2],
        'gaoclawarc':   [35, 1],     # the tiger's slash arc, drawn on its own
        # --- IMPACT EFFECTS ---
        'gaohit':       [36, 0],
        'gaohit2':      [36, 1],
        'gaohit3':      [36, 2],
        'gaoburst':     [36, 3],
    },
    'muscle': {
        # --- ROW 20, the standalone special projectiles ---
        'gaogorillahead':  [20, 0],  # Muscle Bomber's roaring gorilla head
        'gaogorillahead2': [20, 1],
        'gaobearfire':     [20, 3],  # Bear Charge -- the fire fist
        'gaobearice':      [20, 4],  # and the polar fist
        'gaobearice2':     [20, 6],
        'gaomajiro':       [20, 8],  # GaoMajiro, the armadillo bowling ball
        'gaomajiro2':      [20, 10],
        'gaomajiro3':      [20, 12],
        'gaorhino':        [20, 14],
        # --- ROW 19, the ground eruption GaoMuscle Impact leaves ---
        'gaorubble':       [19, 1],
        'gaogeyser':       [19, 5],
        'gaogeyser2':      [19, 8],
        # --- ROW 18, the GaoMuscle torso that overlays him on the dive-bomb ---
        'gaomuscletorso':  [18, 4],
        # --- ROW 21, the HUD jewels ---
        'gaojewelgorilla': [21, 0],
        'gaojewelbear':    [21, 1],
        'gaojewelpolar':   [21, 3],
        'gaojewelrhino':   [21, 4],
        'gaojewelmajiro':  [21, 6],
        'gaomedalgreen':   [21, 7],
        'gaomedalred':     [21, 9],
        'gaomedalblue':    [21, 10],
        'gaomedalgold':    [21, 11],
        # --- ROW 23, the weapons he holds ---
        'gaosword':        [23, 0],
        'gaogauntlet':     [23, 6],
        'gaoclaws':        [23, 10],
    },
    'guardian': {
        # Re-indexed after the guardian sheet moved to gutter-found cells -- its bands
        # do NOT line up with the other two sheets' column numbers.
        'gaofeather':      [21, 0],  # Peacock Shield-Slash blades
        'gaofeather2':     [12, 1],
        'gaoturtle':       [21, 1],  # Toppy Turtle Strike's shell
        'gaotornado':      [13, 1],  # ...and the water funnel it drives
        'gaobarrierring':  [17, 3],  # the Guardian Barrier dome
        'gaobarrierring2': [21, 2],  # ...and the radial wave it bursts into
        'gaowallabykick':  [16, 0],  # Wallaby Pocket Vault
        'gaojoey':         [15, 3],  # KoWallaby, fired out of the apex
        'gaobeam':         [20, 3],  # the Divine Beam itself, 220px of rainbow
        'gaobeam2':        [19, 3],  # ...and GaoGuardian's own face plate, for the HUD
        # ROW 22, the HUD jewels
        'gaojewelpeacock': [22, 0],
        'gaojewelwalrus':  [22, 1],
        'gaojewelturtle':  [22, 2],
        'gaojewelwallaby': [22, 3],
        'gaomedalgreen2':  [22, 7],
        'gaomedalbronze':  [22, 9],
    },
}


def harden(im):
    """Hard-edge the alpha and repair the rim, exactly as dehalo.py does for sheets.

    The renderer draws nearest-neighbour, so a soft edge buys nothing and a part
    transparent pixel keeps the key it was cut against -- a magenta rim on a bright
    stage, or a violet one off the guardian sheet.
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
    OUT.mkdir(parents=True, exist_ok=True)
    n = 0
    for stance, table in FX.items():
        grid, _ = S.slice_sheet(stance)
        print(f'-- {stance}')
        for name, (b, f) in table.items():
            if b >= len(grid) or f >= len(grid[b]) or grid[b][f] is None:
                raise SystemExit(f'{name}: band {b} figure {f} is empty '
                                 f'(band has {len(grid[b]) if b < len(grid) else 0})')
            im = harden(grid[b][f])
            if im is None:
                raise SystemExit(f'{name}: nothing survived the alpha cut')
            im.save(OUT / f'{name}.png')
            print(f'   {name:<18} {im.width:>4}x{im.height:<4}')
            n += 1
    print(f'{n} fx sprites -> {OUT}')


if __name__ == '__main__':
    main()
