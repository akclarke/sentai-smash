#!/usr/bin/env python3
"""
The append scripts' old getbbox() crop shaved the transparent left/top margins off
ryusoul/boon/gozyu's packed sheets, shifting every frame's pixels off its recorded
atlas coordinates. The shift is uniform, so it's recoverable: for each sheet, search
small (dx, dy) paddings and score how many frames become TIGHT again (content bbox
exactly filling its frame rect -- how the slicer packed them). Pad by the winner.
Idempotent: the correct state scores best at (0, 0).
"""
import json
from pathlib import Path
import numpy as np
from PIL import Image

ROOT = Path(__file__).parent

def tight_score(sheet_a, frames, dx, dy):
    H, W = sheet_a.shape[:2]
    score = 0
    for f in frames:
        x0, y0 = f['x'] - dx, f['y'] - dy          # where content sits in the CURRENT file
        x1, y1 = x0 + f['w'], y0 + f['h']
        if x0 < 0 or y0 < 0 or x1 > W or y1 > H:
            continue
        cell = sheet_a[y0:y1, x0:x1] > 8
        if not cell.any():
            continue
        ys, xs = np.where(cell.any(axis=1))[0], np.where(cell.any(axis=0))[0]
        # tight on an edge = content reaches it; count all four
        score += (xs[0] == 0) + (ys[0] == 0) + (xs[-1] == f['w'] - 1) + (ys[-1] == f['h'] - 1)
    return score

for cid in ['ryusoul', 'boon', 'gozyu']:
    D = ROOT / f'assets/{cid}'
    atlas = json.loads((D / 'atlas.json').read_text())
    img = Image.open(D / 'sheet.png').convert('RGBA')
    a = np.array(img)[..., 3]
    frames = [f for fs in atlas['anims'].values() for f in fs]
    best, bs = (0, 0), -1
    for dx in range(5):
        for dy in range(5):
            s = tight_score(a, frames, dx, dy)
            if s > bs:
                bs, best = s, (dx, dy)
    dx, dy = best
    print(f'{cid}: best offset ({dx},{dy})  tight-edges {bs}/{len(frames) * 4}')
    if (dx, dy) != (0, 0):
        fixed = Image.new('RGBA', (img.width + dx, img.height + dy), (0, 0, 0, 0))
        fixed.alpha_composite(img, (dx, dy))
        fixed.save(D / 'sheet.png')
        print(f'  padded sheet by ({dx},{dy}) -- frames back on their coordinates')
