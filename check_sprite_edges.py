#!/usr/bin/env python3
"""
Diagnose why some fighters read badly against the new bright stage plates.

The old placeholder background was near-black, which hides two specific defects:
  * a DARK HALO -- semi-transparent edge pixels whose RGB is much darker than the sprite
    they belong to, left over from compositing against a dark matte. Invisible on black,
    an obvious dirty outline on a bright sky.
  * SEMI-TRANSPARENT FRINGE in general -- soft anti-aliased edges on what should be a
    hard-edged pixel sprite.

For every fighter this reports: how many edge pixels are partially transparent, and how
much darker those pixels are than the sprite's own interior. A clean pixel-art sheet
should be almost entirely alpha 0 or 255.

    python check_sprite_edges.py            # all fighters, summary table
    python check_sprite_edges.py ryusoul    # one fighter
"""
import json
import sys
from pathlib import Path
import numpy as np
from PIL import Image

ROOT = Path(__file__).parent
ASSETS = ROOT / 'assets'

names = sys.argv[1:] or sorted(
    d.name for d in ASSETS.iterdir()
    if d.is_dir() and not d.name.startswith('_') and (d / 'sheet.png').exists()
    and d.name not in ('fx', 'stages'))

print(f'{"fighter":<16} {"opaque":>9} {"semi":>8} {"semi%":>7} {"halo Δlum":>10}  verdict')
print('-' * 72)

for name in names:
    p = ASSETS / name / 'sheet.png'
    if not p.exists():
        continue
    a = np.asarray(Image.open(p).convert('RGBA')).astype(np.int16)
    alpha = a[..., 3]
    rgb = a[..., :3]
    lum = rgb.mean(axis=2)

    opaque = alpha >= 250
    semi = (alpha > 8) & (alpha < 250)
    n_op, n_semi = int(opaque.sum()), int(semi.sum())
    if n_op == 0:
        continue
    pct = 100.0 * n_semi / max(1, n_op + n_semi)

    # how dark are the semi-transparent pixels compared with the solid body?
    body_lum = float(lum[opaque].mean())
    halo_lum = float(lum[semi].mean()) if n_semi else body_lum
    delta = body_lum - halo_lum

    if pct < 1.0:
        verdict = 'clean'
    elif delta > 25:
        verdict = 'DARK HALO'
    elif pct > 8:
        verdict = 'soft edges'
    else:
        verdict = 'minor fringe'
    print(f'{name:<16} {n_op:>9,} {n_semi:>8,} {pct:>6.1f}% {delta:>10.1f}  {verdict}')
