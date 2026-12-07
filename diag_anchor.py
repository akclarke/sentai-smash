#!/usr/bin/env python3
"""
Measure how well each fighter's GROUND frames sit on the floor.

drawAtlasFrame anchors a frame by the BOTTOM of its box: it draws from -h*scale to 0 at
p.y, so any fully transparent rows at the bottom of the box lift the fighter off the
platform by that many pixels times the sheet scale. Empty columns on one side likewise
shift them sideways, because frames are centred on p.x (ax = 0.5).

That was easy to miss while every stage drew a 90px slab under the platform line. The new
plates put a 2px lit edge on painted decking, so a floating fighter is now plainly visible.

Reports, per fighter, over the ground animations only:
    footGap   mean empty rows at the bottom of a box, in CANVAS px (slack * scale)
    worst     the worst single frame, and which animation it is in
    xOff      mean horizontal centre offset in canvas px (+ = art sits right of centre)
"""
import json
import re
from pathlib import Path
import numpy as np
from PIL import Image

ROOT = Path(__file__).parent
game = (ROOT / 'game.js').read_text(encoding='utf-8')
ROSTER = [x.strip().strip("'\"")
          for x in re.search(r"const ROSTER = \[([^\]]+)\]", game).group(1).split(',')]

# animations where the fighter is standing on the ground
GROUND = {'idle', 'walk', 'run', 'block', 'crouch', 'crouchatk', 'light1', 'light2',
          'light3', 'heavy', 'taunt', 'win', 'draw'}

rows = []
for cid in ROSTER:
    d = ROOT / 'assets' / cid
    if not (d / 'atlas.json').exists():
        continue
    data = json.loads((d / 'atlas.json').read_text(encoding='utf-8'))
    scale = data.get('scale', 1) or 1
    alpha = np.asarray(Image.open(d / 'sheet.png').convert('RGBA'))[:, :, 3]

    gaps, offs, worst, worst_anim = [], [], 0.0, ''
    for anim, frames in data.get('anims', {}).items():
        if anim not in GROUND:
            continue
        asc = (data.get('animScale', {}) or {}).get(anim, 1)
        for f in frames:
            x, y, w, h = f['x'], f['y'], f['w'], f['h']
            sub = alpha[y:y + h, x:x + w]
            if sub.size == 0 or not sub.any():
                continue
            rowsHas = np.where(sub.any(axis=1))[0]
            colsHas = np.where(sub.any(axis=0))[0]
            gap = (h - 1 - rowsHas[-1]) * scale * asc
            # centre of the actual art vs centre of the box
            cx_art = (colsHas[0] + colsHas[-1]) / 2.0
            off = (cx_art - (w - 1) / 2.0) * scale * asc
            gaps.append(gap); offs.append(off)
            if gap > worst:
                worst, worst_anim = gap, anim
    if not gaps:
        continue
    rows.append(dict(id=cid, n=len(gaps), foot=float(np.mean(gaps)), worst=worst,
                     wa=worst_anim, xoff=float(np.mean(offs)),
                     xspread=float(np.max(offs) - np.min(offs)), scale=scale))

rows.sort(key=lambda r: -r['foot'])
print(f"{'fighter':<12}{'frames':>7}{'footGap':>9}{'worst':>7}  {'worstAnim':<11}{'xOff':>7}{'xSpread':>9}{'scale':>7}")
for r in rows:
    print(f"{r['id']:<12}{r['n']:>7}{r['foot']:>9.2f}{r['worst']:>7.1f}  {r['wa']:<11}"
          f"{r['xoff']:>7.2f}{r['xspread']:>9.2f}{r['scale']:>7.2f}")
