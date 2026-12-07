#!/usr/bin/env python3
"""
Prepare the generated SKY CARRIER and MAGMA CORE plates for the engine.

These came out of an image model as letterboxed JPEGs -- the art sits in a band with black
bars above and below. This trims the bars off (detected, not hard-coded), converts to PNG,
and reports where the walkable surfaces landed so the collision boxes can be set from the
picture rather than guessed.

Run from sentai-smash-current/.
"""
import sys
from pathlib import Path
import numpy as np
from PIL import Image, ImageFilter

ROOT = Path(__file__).parent
SRC = ROOT.parent
OUT = ROOT / 'assets' / 'stages'
OUT.mkdir(parents=True, exist_ok=True)

# stage id -> source file next to the project folder. A missing source is skipped, so this
# stays runnable while only some of the plates exist. Override from the command line with:
#     python slice_stages4_5.py <stage_id> "<source file>"
JOBS = {
    'sky_carrier': 'stage 4 -sky_carrier.jpg',
    'magma_core': 'stage 5 - magma_core.jpg',
    'arena': 'stage - sky arena.jpg',
    'lab': 'stage - analysis lab.jpg',
}
CANVAS_W = 1280

if len(sys.argv) == 3:
    JOBS = {sys.argv[1]: sys.argv[2]}

# Regions to paint out of a plate, as (box, donor) in PLATE pixel coordinates, where the
# donor is a same-size region copied in flipped vertically.
#
# SKY ARENA only: the generated plate put its two side pads hard against the frame edges at
# deck height, rather than raised and inboard the way the stage's collision has always had
# them. Left as painted they would sit 13px from the main platform -- inside the 14px
# platform-grab tolerance -- which silently turns the neutral stage into a walk-off with no
# ledges. So the painted pads come out and game.js draws the real ones in the right place.
PATCHES = {
    'arena': [
        # down to y=430 so the pads' thruster plumes go with them, not just the slabs
        ((36, 300, 200, 430), (36, 429, 200, 559)),
        ((832, 300, 996, 430), (832, 429, 996, 559)),
    ],
}
FEATHER = 14        # px of soft edge on a patch, so it does not read as a pasted rectangle


def trim_letterbox(im, thresh=14):
    """Drop the near-black bars top and bottom. Returns (image, top_offset).

    Uses each row's MEAN brightness, not its max: these are JPEGs, and ringing along the
    edge of the art leaves a few bright pixels inside an otherwise solid black bar, which
    a max-based test reads as content.
    """
    a = np.asarray(im.convert('RGB')).astype(np.int16)
    rowmean = a.mean(axis=(1, 2))
    lit = np.where(rowmean > thresh)[0]
    if not len(lit):
        return im, 0
    y0, y1 = int(lit[0]), int(lit[-1]) + 1
    return im.crop((0, y0, im.width, y1)), y0


for name, fname in JOBS.items():
    src = SRC / fname
    if not src.exists():
        print(f'skip {name} (no source at {src.name})')
        continue
    im = Image.open(src).convert('RGB')
    trimmed, y0 = trim_letterbox(im)
    for box, donor in PATCHES.get(name, []):
        bw, bh = box[2] - box[0], box[3] - box[1]
        src_patch = trimmed.crop(donor).transpose(Image.FLIP_TOP_BOTTOM)
        src_patch = src_patch.resize((bw, bh), Image.LANCZOS)
        src_patch = src_patch.filter(ImageFilter.GaussianBlur(0.5))
        # Feathered alpha: opaque in the middle, falling to zero at the border, so the
        # donor blends into the cloud around it instead of leaving a visible rectangle.
        mask = Image.new('L', (bw, bh), 0)
        px = mask.load()
        for yy in range(bh):
            for xx in range(bw):
                d = min(xx, yy, bw - 1 - xx, bh - 1 - yy)
                px[xx, yy] = 255 if d >= FEATHER else int(255 * d / FEATHER)
        trimmed.paste(src_patch, (box[0], box[1]), mask)
    trimmed.save(OUT / f'{name}.png')
    s = CANVAS_W / trimmed.width
    print(f'{name}: {im.width}x{im.height} -> {trimmed.width}x{trimmed.height} '
          f'(cut {y0} from top), scale to 1280w = {s:.4f}, on-canvas height {trimmed.height * s:.0f}')
    print(f'    canvas_y = (plate_y - {y0}) * {s:.4f} + dy      canvas_x = plate_x * {s:.4f}')
