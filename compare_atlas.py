#!/usr/bin/env python3
"""Compare a fighter's current atlas against a backup: frame sizes, colour and brightness.

    python compare_atlas.py deka _atlas_backups/deka_v1
"""
import json
import sys
from pathlib import Path
import numpy as np
from PIL import Image

ROOT = Path(__file__).parent
cid = sys.argv[1]
old = Path(sys.argv[2]) if len(sys.argv) > 2 else ROOT / '_atlas_backups' / f'{cid}_v1'
new = ROOT / 'assets' / cid


def stats(d, anim, i=0):
    at = json.loads((d / 'atlas.json').read_text(encoding='utf-8'))
    if anim not in at['anims'] or len(at['anims'][anim]) <= i:
        return None
    sh = np.asarray(Image.open(d / 'sheet.png').convert('RGBA')).astype(float)
    f = at['anims'][anim][i]
    c = sh[f['y']:f['y'] + f['h'], f['x']:f['x'] + f['w']]
    solid = c[c[..., 3] > 200][:, :3]
    if not len(solid):
        return None
    return dict(w=f['w'], h=f['h'], rgb=solid.mean(axis=0).round(0),
                bright=float(solid.mean()), scale=float(at.get('scale', 1)),
                px=len(solid))


print(f'{"anim":<12}{"":<4}{"size":>10}{"mean RGB":>22}{"bright":>8}{"solid px":>10}')
print('-' * 68)
for anim in ['idle', 'walk', 'light1', 'heavy', 'hurt']:
    for tag, d in (('OLD', old), ('NEW', new)):
        s = stats(d, anim)
        if not s:
            continue
        print(f'{anim:<12}{tag:<4}{s["w"]}x{s["h"]:<7}'
              f'{str(s["rgb"]):>22}{s["bright"]:>8.0f}{s["px"]:>10}')
    print()

for tag, d in (('OLD', old), ('NEW', new)):
    at = json.loads((d / 'atlas.json').read_text(encoding='utf-8'))
    print(f'{tag}: scale {at.get("scale")}  anims {len(at["anims"])}  '
          f'frames {sum(len(v) for v in at["anims"].values())}')
