#!/usr/bin/env python3
"""
Find animations where EVERY frame swallowed a neighbour.

The per-animation width guard in preview_atlas.py compares a frame against the median of
its own animation, so it only catches a lone bad frame. When a whole row is packed tightly
and the slicer's horizontal reach grabs the next figure in every cell, the animation's own
median doubles too and nothing looks unusual -- but in game the fighter renders doubled for
that entire animation.

This compares each animation against the FIGHTER's own baseline instead. Baseline is the
median solid-pixel count across all its animations; a body pose is a body pose, so an
animation carrying ~2x that is holding two of them.

    python check_anim_bloat.py            # whole roster
    python check_anim_bloat.py deka
"""
import json
import sys
from pathlib import Path
import numpy as np
from PIL import Image

ROOT = Path(__file__).parent
ASSETS = ROOT / 'assets'
BLOAT = 1.65        # animation median this many times the fighter's baseline = doubled

names = sys.argv[1:] or sorted(
    d.name for d in ASSETS.iterdir()
    if d.is_dir() and not d.name.startswith('_') and (d / 'atlas.json').exists()
    and d.name not in ('fx', 'stages'))

total = 0
for cid in names:
    d = ASSETS / cid
    at = json.loads((d / 'atlas.json').read_text(encoding='utf-8'))
    sheet = np.asarray(Image.open(d / 'sheet.png').convert('RGBA')).astype(np.int16)
    alpha = sheet[..., 3]

    per_anim = {}
    for anim, frames in at['anims'].items():
        counts = []
        for f in frames:
            sub = alpha[f['y']:f['y'] + f['h'], f['x']:f['x'] + f['w']]
            counts.append(int((sub > 200).sum()))
        if counts:
            per_anim[anim] = float(np.median(counts))
    if not per_anim:
        continue

    baseline = float(np.median(list(per_anim.values())))
    bad = [(a, v) for a, v in per_anim.items() if v > baseline * BLOAT]
    if bad:
        total += len(bad)
        print(f'=== {cid}: baseline {baseline:.0f} solid px per frame')
        for a, v in sorted(bad, key=lambda t: -t[1]):
            ws = [f['w'] for f in at['anims'][a]]
            print(f'    {a:<12} {v / baseline:>4.1f}x baseline  ({v:.0f} px, '
                  f'widths {min(ws)}-{max(ws)})')

print(f'\n{total} bloated animation(s) across {len(names)} fighter(s)' if total
      else f'\nno bloated animations in {len(names)} fighter(s)')
