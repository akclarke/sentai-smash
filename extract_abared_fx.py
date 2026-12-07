#!/usr/bin/env python3
"""Cut AbaRed's projectile, weapon and HUD art out of the two stance sheets into assets/fx/.

Each sheet carries its own asset bands -- band 10 (PROJECTILES & FX ASSETS) and band 11
(HUD / WEAPONS / PALETTES). They are indexed [band, figure] exactly as slice_abared.py
indexes poses.

Every name is `aba`-prefixed. FX_NAMES is one flat global namespace and `claw`, `ring`,
`slash`, `ptera` and `trex` already belong to GekiViolet, RyusoulRed and MegaRed.

    python extract_abared_fx.py
"""
from pathlib import Path

from PIL import Image

import slice_abared as S
from extract_gaored_fx import harden

OUT = Path(__file__).parent / 'assets' / 'fx'

# stance -> {name: [band, figure]}
FX = {
    'base': {
        # --- ABALASER SPIRE: the plasma bolt and its muzzle flash ---
        'abaflash':   [10, 0],
        'abaflash2':  [10, 1],
        'abashot':    [10, 2],
        'abashot2':   [10, 3],
        # --- TYRANNO ROD WHIRLWIND: the rod's spin, drawn as a ring ---
        'abawhirl':   [10, 5],
        'abawhirl2':  [10, 6],
        # --- PTERA WING LIFT: the wings that carry the recovery ---
        'abawing2':   [10, 8],
        'abawing':    [10, 10],
        # --- ABARE BRACE CHARGE: the Dino Guts lightning shell ---
        'abaguts':    [10, 11],
        'abagutsfire':[10, 12],
        # --- the weapons he holds ---
        'abarod':     [11, 2],
        'abalaser':   [11, 3],
    },
    'abare': {
        # --- ABARE SLASHING FURY: the claw blurs ---
        'abaclaw':    [10, 0],
        'abaclaw2':   [10, 1],
        # --- SPIKE TACKLE: the four frames of the Bakuryu Tyrannosaurus bite ---
        'abajaw':     [10, 2],
        'abajaw2':    [10, 3],
        'abajaw3':    [10, 4],
        'abajaw4':    [10, 5],
        # --- ABARE CYCLONE LAUNCH ---
        'abaptera':   [10, 6],
        'abaptera2':  [10, 7],
        'abaptera3':  [10, 8],
        # --- SPIKE BURST: the suit spikes it throws ---
        'abaspike':   [10, 9],
        'abaspike2':  [10, 10],
        'abaspike3':  [10, 11],
    },
}


def main():
    OUT.mkdir(parents=True, exist_ok=True)
    n = 0
    for stance, table in FX.items():
        grid, _ = S.slice_sheet(stance)
        print(f'-- {stance}')
        for name, (b, f) in table.items():
            if b >= len(grid) or f >= len(grid[b]):
                raise SystemExit(f'{name}: band {b} figure {f} is empty '
                                 f'(band has {len(grid[b]) if b < len(grid) else 0})')
            im = harden(grid[b][f])
            if im is None:
                raise SystemExit(f'{name}: nothing survived the alpha cut')
            im.save(OUT / f'{name}.png')
            print(f'   {name:<14} {im.width:>4}x{im.height:<4}')
            n += 1
    print(f'{n} fx sprites -> {OUT}')


if __name__ == '__main__':
    main()
