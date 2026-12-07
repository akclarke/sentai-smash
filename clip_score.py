#!/usr/bin/env python3
"""Score any atlas directory for clipped/fragmentary frames, so a re-slice can be compared
against the atlas it replaced before deciding to keep it.

    python clip_score.py assets/boukenred _atlas_backups/boukenred_v1
"""
import json
import sys
from pathlib import Path
import numpy as np
from PIL import Image

EDGE = 0.16
FILL = 0.14


def score(d):
    d = Path(d)
    at = json.loads((d / 'atlas.json').read_text(encoding='utf-8'))
    alpha = np.asarray(Image.open(d / 'sheet.png').convert('RGBA'))[..., 3]
    bad = tot = 0
    for anim, frames in at['anims'].items():
        for f in frames:
            sub = alpha[f['y']:f['y'] + f['h'], f['x']:f['x'] + f['w']] > 120
            if sub.size == 0:
                continue
            tot += 1
            if (sub[:, 0].mean() > EDGE or sub[:, -1].mean() > EDGE or sub.mean() < FILL):
                bad += 1
    return bad, tot, len(at['anims'])


for d in sys.argv[1:]:
    try:
        bad, tot, n = score(d)
        print(f'{d:<36} {bad:>3}/{tot:<4} clipped  ({bad / max(1, tot) * 100:>4.0f}%)  '
              f'{n} anims')
    except Exception as e:
        print(f'{d:<36} error: {e}')
