#!/usr/bin/env python3
"""
Extract the three SUPER SENTAI WORLD stage backdrops (and their hazard/animation sprites)
out of the two design sheets.

The sheets are presentation documents, not clean plates: each one carries a title plate,
a hazards-preview sidebar and an info panel drawn OVER or BESIDE the stage art. So this
does two things:

  1. crops the stage vista out of each sheet, and
  2. repairs the rectangles where a caption box was sitting on top of the art, by pasting
     in a donor patch of clean sky from elsewhere on the same plate.

Run from sentai-smash-current/. Writes assets/stages/*.png.
"""
from pathlib import Path
from PIL import Image, ImageFilter

ROOT = Path(__file__).parent
SRC = ROOT.parent                      # the sheets live next to the project folder
OUT = ROOT / 'assets' / 'stages'
OUT.mkdir(parents=True, exist_ok=True)

s1 = Image.open(SRC / 'stage 1 - base.png').convert('RGBA')
s23 = Image.open(SRC / 'stages 2 n 3.png').convert('RGBA')


def patch(im, box, donor, flip_h=False, flip_v=False, feather=True):
    """Cover `box` with the pixels from `donor` (same size), optionally mirrored."""
    x0, y0, x1, y1 = box
    dw, dh = x1 - x0, y1 - y0
    src = im.crop(donor).resize((dw, dh), Image.LANCZOS)
    if flip_h:
        src = src.transpose(Image.FLIP_LEFT_RIGHT)
    if flip_v:
        src = src.transpose(Image.FLIP_TOP_BOTTOM)
    if feather:
        src = src.filter(ImageFilter.GaussianBlur(0.6))
    im.paste(src, (x0, y0))
    return im


# ---------------------------------------------------------------- STAGE 1
# The whole top of the sheet is the stage; the info panel starts at y=622. A title plate
# sits top-left and the hazards-preview sidebar sits top-right, both over the sky.
s1v = s1.crop((0, 0, 1536, 622)).copy()
# title plate -> the sky strip directly beneath it, flipped so the gradient stays continuous
patch(s1v, (0, 0, 436, 80), (0, 80, 436, 160), flip_v=True)
# The hazards sidebar runs flush to the right edge, so mirror the strip immediately to its
# left back across it -- the join lands exactly on the mirror line and disappears, and the
# result reads as more skyline rather than as a second copy of the base.
patch(s1v, (1306, 0, 1536, 300), (1076, 0, 1306, 300), flip_h=True)
s1v.save(OUT / 'command_base.png')

# ---------------------------------------------------------------- STAGE 2
# Top panel of the second sheet. The sidebar is OUTSIDE the art (x>=1220), so only the
# title plate has to be repaired.
s2v = s23.crop((16, 10, 1216, 512)).copy()
patch(s2v, (0, 0, 360, 68), (0, 68, 360, 136), flip_v=True)
s2v.save(OUT / 'final_frontier.png')

# ---------------------------------------------------------------- STAGE 3
# Bottom panel of the second sheet, same deal.
s3v = s23.crop((16, 524, 1216, 1016)).copy()
# donor from the far side of the CEILING, not the strip below -- that one is pod signage,
# and flipping it upward hangs ranger labels off the roof
patch(s3v, (0, 0, 336, 70), (864, 0, 1200, 70), flip_h=True)
s3v.save(OUT / 'training_lab.png')

for f in sorted(OUT.glob('*.png')):
    im = Image.open(f)
    print(f'{f.name:<22} {im.width:>5} x {im.height:<5} {f.stat().st_size:>9,} bytes')
