#!/usr/bin/env python3
"""
Two jobs:

  --grid    lay a labelled 40px measuring grid over each plate, placed with exactly the
            transform game.js uses, so the painted decks can be read off in canvas
            coordinates and the collision boxes derived from the art instead of guessed.

  (default) composite the mock frame: plate + collision platforms + wall guards, which is
            the registration check.

Writes preview_<stage>.png / grid_<stage>.png.
"""
import sys
from pathlib import Path
from PIL import Image, ImageDraw

ROOT = Path(__file__).parent
ART = ROOT / 'assets' / 'stages'
W, H = 1280, 720

# mirrors the STAGES table and the *_ART constants in game.js
STAGES = {
    'command_base': dict(dy=44, edge=(255, 106, 90),
                         plats=[(168, 540, 948, True), (70, 432, 232, False),
                                (978, 432, 244, False)], walls=[]),
    'final_frontier': dict(dy=109, edge=(127, 216, 255),
                           plats=[(24, 492, 436, True), (716, 492, 444, True),
                                  (160, 340, 290, False), (800, 340, 260, False),
                                  (448, 220, 306, False)], walls=[]),
    'training_lab': dict(dy=105, edge=(255, 106, 90),
                         plats=[(48, 558, 1184, True), (48, 404, 250, False),
                                (982, 404, 250, False)], walls=[48, 1232]),
    # These two ship procedural. The entries exist so a generated plate can be dropped into
    # assets/stages/ and checked against the real collision boxes before it goes in the build.
    'sky_carrier': dict(dy=145, edge=(255, 208, 64),
                        plats=[(40, 498, 1200, True), (163, 380, 262, False),
                               (810, 382, 130, False), (492, 247, 298, False)], walls=[]),
    'arena': dict(dy=170, edge=(255, 58, 74),  # floats drawn by game.js, not painted
                  plats=[(240, 560, 800, True), (380, 420, 180, False),
                         (720, 420, 180, False)], walls=[]),
    'lab': dict(dy=10, edge=(80, 200, 255),
                plats=[(120, 560, 1040, True)], walls=[]),
    'magma_core': dict(dy=25, edge=(255, 144, 64),
                       plats=[(80, 505, 1120, True), (0, 405, 358, True),
                              (922, 405, 358, True), (495, 232, 290, False)], walls=[]),
}


def backdrop(name, dy):
    src = ART / f'{name}.png'
    if not src.exists():
        raise SystemExit(f'no plate at {src} -- generate it first, then re-run')
    img = Image.open(src).convert('RGB')
    s = W / img.width
    h = int(round(img.height * s))
    out = Image.new('RGB', (W, H), (8, 8, 12))
    if dy > 0:
        out.paste(img.crop((0, 0, img.width, 2)).resize((W, dy + 1), Image.BILINEAR), (0, 0))
    out.paste(img.resize((W, h), Image.LANCZOS), (0, dy))
    return out, dy + h


def grid(name, cfg):
    im, _ = backdrop(name, cfg['dy'])
    d = ImageDraw.Draw(im, 'RGBA')
    for x in range(0, W + 1, 40):
        major = x % 160 == 0
        d.line([x, 0, x, H], fill=(255, 255, 0, 210 if major else 70), width=2 if major else 1)
        if major:
            d.text((x + 3, 4), str(x), fill=(255, 255, 0, 255))
    for y in range(0, H + 1, 40):
        major = y % 80 == 0
        d.line([0, y, W, y], fill=(0, 255, 255, 210 if major else 70), width=2 if major else 1)
        if major:
            d.text((3, y + 3), str(y), fill=(0, 255, 255, 255))
    im.save(ROOT / f'grid_{name}.png')
    print(f'grid_{name}.png')


def frame(name, cfg):
    im, bot = backdrop(name, cfg['dy'])
    d = ImageDraw.Draw(im, 'RGBA')
    for i in range(H - bot + 1):                     # the void below the plate
        a = min(255, int(255 * (i / 110.0)))
        d.line([0, bot + i, W, bot + i], fill=(6, 6, 10, a))
    r, g, b = cfg['edge']
    for (x, y, w, solid) in cfg['plats']:                  # the lit standable edge
        skirt = 16 if solid else 9
        for i in range(skirt):
            a = int((0.5 if solid else 0.34) * 255 * (1 - i / skirt))
            d.line([x, y + i, x + w, y + i], fill=(r, g, b, a))
        d.rectangle([x, y, x + w, y + 1], fill=(255, 255, 255, 184))
        d.rectangle([x, y + 2, x + w, y + 3], fill=(r, g, b, 217))
        d.rectangle([x - 2, y, x + 2, y + (12 if solid else 7)], fill=(r, g, b, 255))
        d.rectangle([x + w - 2, y, x + w + 2, y + (12 if solid else 7)], fill=(r, g, b, 255))
    im.save(ROOT / f'preview_{name}.png')
    print(f'preview_{name}.png')


only = [a for a in sys.argv[1:] if not a.startswith('--')]
for name, cfg in STAGES.items():
    if only and name not in only:
        continue
    if not (ART / f'{name}.png').exists():
        print(f'skip {name} (no plate yet)')
        continue
    (grid if '--grid' in sys.argv else frame)(name, cfg)
