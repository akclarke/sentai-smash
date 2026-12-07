#!/usr/bin/env python3
"""
Second diagnosis pass: how big is each fighter's source art, and how much does the engine
have to scale it to reach a common on-screen height?

A sprite drawn at more than 1x is being magnified -- on a detailed painted stage that reads
as soft and low-detail next to a fighter whose art is native size or larger. This is the
defect that survives any amount of re-slicing, because it is in the source art.
"""
import json
from pathlib import Path
import statistics
import numpy as np
from PIL import Image

ROOT = Path(__file__).parent
ASSETS = ROOT / 'assets'
TARGET_H = 128          # roughly what a fighter occupies on screen at h=64 with the 2x look

rows = []
for d in sorted(ASSETS.iterdir()):
    if not d.is_dir() or d.name.startswith('_') or d.name in ('fx', 'stages'):
        continue
    aj = d / 'atlas.json'
    if not aj.exists():
        continue
    data = json.loads(aj.read_text(encoding='utf-8'))
    anims = data.get('anims') or {}
    # Body animations only. A whole-atlas median is misleading: RyusoulRed carries small
    # Dino Soul head icons and several fighters carry fx strips, and those drag the median
    # far below the size the fighter is actually drawn at.
    BODY = ('idle', 'walk', 'run', 'jump', 'block', 'crouch')
    hs, ws = [], []
    for key, frames in anims.items():
        if key not in BODY:
            continue
        for f in frames or []:
            if isinstance(f, dict) and 'h' in f:
                hs.append(f['h']); ws.append(f['w'])
            elif isinstance(f, (list, tuple)) and len(f) >= 4:
                ws.append(f[2]); hs.append(f[3])
    if not hs:
        continue
    med_h = statistics.median(hs)
    # drawAtlasFrame draws every frame at atlas.scale, so THAT is the real magnification --
    # how many screen pixels one source pixel becomes. Anything above 1 is being blown up.
    scale = float(data.get('scale', 1))
    rows.append((d.name, len(hs), med_h, scale, med_h * scale))

rows.sort(key=lambda r: -r[3])
print(f'{"fighter":<16} {"frames":>7} {"src h":>7} {"scale":>7} {"on-screen h":>12}  note')
print('-' * 70)
for name, n, med, scale, onscr in rows:
    note = ('CHUNKY — 1 art pixel = %.1f screen px' % scale) if scale >= 1.9 else \
           'slightly blown up' if scale >= 1.4 else 'near native'
    print(f'{name:<16} {n:>7} {med:>7.0f} {scale:>6.2f}x {onscr:>11.0f}  {note}')
