#!/usr/bin/env python3
"""
Report how much frame size varies WITHIN each animation.

A clean animation's frames are all about the same size. Two things show up as a big spread:
a frame that swallowed its neighbour (too wide), and a frame that got clipped (too narrow).
Both read in game as the fighter jumping or being chopped, because drawAtlasFrame anchors
on the frame's centre -- so a width that changes frame to frame slides the sprite sideways.

    python check_frame_spread.py boukenred
    python check_frame_spread.py            # whole roster, worst offenders only
"""
import json
import sys
from pathlib import Path

ROOT = Path(__file__).parent
ASSETS = ROOT / 'assets'
SPREAD = 1.6        # max width / min width above this is worth looking at

names = sys.argv[1:]
show_all = bool(names)
names = names or sorted(
    d.name for d in ASSETS.iterdir()
    if d.is_dir() and not d.name.startswith('_') and (d / 'atlas.json').exists()
    and d.name not in ('fx', 'stages'))

for cid in names:
    at = json.loads((ASSETS / cid / 'atlas.json').read_text(encoding='utf-8'))
    rows = []
    for k, v in at['anims'].items():
        if len(v) < 2:
            continue
        w = [f['w'] for f in v]
        h = [f['h'] for f in v]
        ratio = max(w) / max(1, min(w))
        if show_all or ratio > SPREAD:
            rows.append((k, min(w), max(w), min(h), max(h), len(v), ratio))
    if not rows:
        continue
    print(f'=== {cid}')
    print(f'   {"anim":<13}{"width":>12}{"height":>12}{"n":>4}{"spread":>8}')
    for k, a, b, c, d, n, r in sorted(rows, key=lambda t: -t[6]):
        flag = '  <-- uneven' if r > SPREAD else ''
        print(f'   {k:<13}{f"{a}-{b}":>12}{f"{c}-{d}":>12}{n:>4}{r:>8.1f}{flag}')
    print()
