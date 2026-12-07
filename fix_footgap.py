#!/usr/bin/env python3
"""
Put every fighter's feet back on the floor.

drawAtlasFrame anchors a frame by the bottom of its box, so transparent rows at the bottom
of a box lift the fighter off the platform. Some of that lift is REAL -- a run cycle leaves
the ground mid-stride, and a jump obviously does -- so this does not trim frames
individually. Per animation it finds the SMALLEST bottom gap across that animation's frames
(the frame where the feet are planted lowest) and removes exactly that much from every frame
in the animation. The planted frame lands flush; every other frame keeps its lift relative
to it, so bobs and strides are preserved.

Only ground animations are touched. Aerials, jumps and hurt poses are left alone entirely --
there is no floor to sit on in those.

    python fix_footgap.py            # report only
    python fix_footgap.py --apply    # rewrite assets/<id>/atlas.json (backs up first)
"""
import json
import re
import shutil
import sys
from pathlib import Path
import numpy as np
from PIL import Image

ROOT = Path(__file__).parent
APPLY = '--apply' in sys.argv

game = (ROOT / 'game.js').read_text(encoding='utf-8')
ROSTER = [x.strip().strip("'\"")
          for x in re.search(r"const ROSTER = \[([^\]]+)\]", game).group(1).split(',')]

# Grounded poses only. Anything not listed here keeps its box untouched.
GROUND = {'idle', 'walk', 'run', 'block', 'crouch', 'crouchatk', 'light1', 'light2',
          'light3', 'heavy', 'taunt', 'win', 'draw'}
MIN_FIX = 0.5        # canvas px -- below this it is not worth rewriting the atlas

total_fixed = 0
report = []
for cid in ROSTER:
    d = ROOT / 'assets' / cid
    ajson = d / 'atlas.json'
    if not ajson.exists():
        continue
    data = json.loads(ajson.read_text(encoding='utf-8'))
    scale = data.get('scale', 1) or 1
    alpha = np.asarray(Image.open(d / 'sheet.png').convert('RGBA'))[:, :, 3]

    changed = []
    for anim, frames in data.get('anims', {}).items():
        if anim not in GROUND or not frames:
            continue
        asc = (data.get('animScale', {}) or {}).get(anim, 1)
        gaps = []
        for f in frames:
            sub = alpha[f['y']:f['y'] + f['h'], f['x']:f['x'] + f['w']]
            if sub.size == 0 or not sub.any():
                gaps.append(None); continue
            rows_has = np.where(sub.any(axis=1))[0]
            gaps.append(int(f['h'] - 1 - rows_has[-1]))
        real = [g for g in gaps if g is not None]
        if not real:
            continue
        trim = min(real)                       # the planted frame's gap: common dead space
        if trim <= 0:
            continue
        canvas_px = trim * scale * asc
        if canvas_px < MIN_FIX:
            continue
        for f in frames:
            f['h'] -= trim
        changed.append((anim, trim, canvas_px))

    if changed:
        worst = max(c[2] for c in changed)
        report.append((cid, worst, changed))
        total_fixed += len(changed)
        if APPLY:
            bak = d / 'atlas.json.bak_footgap'
            if not bak.exists():
                shutil.copy2(ajson, bak)
            ajson.write_text(json.dumps(data), encoding='utf-8')

report.sort(key=lambda r: -r[1])
print(f"{'fighter':<12}{'worstFix':>10}  animations trimmed (anim, sheetPx, canvasPx)")
for cid, worst, changed in report:
    detail = ', '.join(f'{a}:{t}->{c:.1f}px' for a, t, c in sorted(changed, key=lambda x: -x[2])[:5])
    print(f'{cid:<12}{worst:>10.2f}  {detail}')
print(f'\n{len(report)} fighters, {total_fixed} animations ' + ('REWRITTEN' if APPLY else 'would change (dry run)'))
if not APPLY:
    print('re-run with --apply to write, then: python build.py')
