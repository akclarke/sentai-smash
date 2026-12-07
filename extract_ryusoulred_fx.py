#!/usr/bin/env python3
"""Cut Koh's HUD art out of the v3 sheets into assets/fx/.

Band 11 (HUD WEAPONS & SOULS) carries the three Ryusoul blades, the five Dino Soul keys
and the Max Form gold armour. They are indexed [band, figure] exactly as
slice_ryusoulred.py indexes poses, and they come off the same combined grid the atlas is
built from, so a re-cut moves both together.

Every name is `koh`-prefixed. FX_NAMES is one flat global namespace and `trex`, `ring`,
`slash`, `ptera` and `claw` already belong to MegaRed, GekiViolet and the ORIGINAL
RyusoulRed -- who is still on the roster and still using them.

    python extract_ryusoulred_fx.py
"""
from pathlib import Path

from PIL import Image

import slice_ryusoulred as S
from extract_gaored_fx import harden

OUT = Path(__file__).parent / 'assets' / 'fx'

# name -> [band, figure]
FX = {
    # --- the five Dino Soul keys, in KOH_SOULS order. These are the HUD gem. ---
    'kohsoultirano':  [11, 3],   # red    T-rex
    'kohsoultricera': [11, 4],   # blue
    'kohsoulhaya':    [11, 5],   # green
    'kohsoulankylo':  [11, 6],   # grey stone
    'kohsoulomo':     [11, 7],   # black and gold, the MilNeedle key
    # --- MAX RYUSOULRED. The helm-and-breastplate cell is the install announcement;
    #     the loose pauldrons are what the revert drops. ---
    'kohknight':      [11, 8],
    'kohrevert':      [11, 9],
    # --- the blades. `kohcalibur` is the gold longsword the install draws. ---
    'kohken':         [11, 0],
    'kohkencharged':  [11, 1],
    'kohcalibur':     [11, 2],
    # --- KATASOUL SHIELD. The silver Archelon shell, off the v3 band the down special
    #     is cut from, used as the parry's HUD flash. ---
    'kohkata':        [10, 0],
}


def main():
    OUT.mkdir(parents=True, exist_ok=True)
    grid = S.combined_grid('refine')
    for name, (band, fig) in sorted(FX.items()):
        cells = grid[band]
        if fig >= len(cells):
            raise SystemExit(f'{name}: band {band} has {len(cells)} cells, wanted {fig}')
        im = harden(cells[fig])
        im.save(OUT / f'{name}.png')
        print(f'  {name:18s} B{band} f{fig}  {im.width}x{im.height}')
    print(f'{len(FX)} fx -> {OUT}')


if __name__ == '__main__':
    main()
