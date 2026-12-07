#!/usr/bin/env python3
"""
Build a character rowmap from rowmaps/standard.json plus per-sheet corrections.

The V2 sheets follow the documented standard layout closely, but not perfectly -- a stray
effect cell in the middle of a row shifts every animation after it. Rather than hand-copy
200 lines of coordinates per fighter and risk a transcription slip, this takes the standard
map and applies only the cells that actually differ.

    python make_rowmap.py mega --set nair=4:0 fair=4:2,3 bair=4:5,6 uair=4:7,8 dair=4:9,10

Each --set is anim=row:col,col,... A row of "-" drops the animation entirely.
Extra character rows are added the same way (e.g. special=6:0,1,2,3,4,5).
"""
import argparse
import json
from pathlib import Path

ROOT = Path(__file__).parent
ap = argparse.ArgumentParser()
ap.add_argument('charid')
ap.add_argument('--base', default='rowmaps/standard.json')
ap.add_argument('--set', nargs='*', default=[], dest='sets')
ap.add_argument('--fps', nargs='*', default=[], help='anim=fps overrides for new anims')
ap.add_argument('--out')
args = ap.parse_args()

data = json.loads((ROOT / args.base).read_text(encoding='utf-8'))
data.pop('_comment', None)
anims, fps = data['anims'], data.get('fps', {})

for spec in args.sets:
    name, _, rhs = spec.partition('=')
    if rhs == '-':
        anims.pop(name, None)
        fps.pop(name, None)
        print(f'  {name}: dropped')
        continue
    row, _, cols = rhs.partition(':')
    cells = [[int(row), int(c)] for c in cols.split(',') if c != '']
    was = anims.get(name)
    anims[name] = cells
    print(f'  {name}: {was} -> {cells}')

for spec in args.fps:
    name, _, v = spec.partition('=')
    fps[name] = int(v)

for name in anims:
    fps.setdefault(name, 10)

out = Path(args.out) if args.out else ROOT / 'rowmaps' / f'{args.charid}.json'
out.write_text(json.dumps({'anims': anims, 'fps': fps}, indent=1), encoding='utf-8')
print(f'wrote {out}  ({len(anims)} anims)')
