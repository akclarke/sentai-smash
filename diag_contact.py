#!/usr/bin/env python3
"""
Contact sheet: draw a fighter's frames the way the game does -- bottom of box on the floor
line, centred on x, at sheet scale -- over a bright sky-coloured strip with the platform
line marked. Defects that hid against the old near-black background show up immediately.

    python diag_contact.py ryusoul boon gokaired
"""
import json
import sys
from pathlib import Path
from PIL import Image, ImageDraw

ROOT = Path(__file__).parent
OUT = ROOT / 'diag_contact.png'
ANIMS = ['idle', 'walk', 'run', 'block']
CELL_W, CELL_H, FLOOR = 96, 150, 118
SKY = (150, 200, 235)
DECK = (205, 192, 164)

ids = sys.argv[1:] or ['ryusoul', 'boon', 'gokaired']
rowsets = []
for cid in ids:
    d = ROOT / 'assets' / cid
    data = json.loads((d / 'atlas.json').read_text(encoding='utf-8'))
    sheet = Image.open(d / 'sheet.png').convert('RGBA')
    scale = data.get('scale', 1) or 1
    cells = []
    for anim in ANIMS:
        frames = data.get('anims', {}).get(anim) or []
        for f in frames[:4]:
            asc = (data.get('animScale', {}) or {}).get(anim, 1)
            s = scale * asc
            sub = sheet.crop((f['x'], f['y'], f['x'] + f['w'], f['y'] + f['h']))
            sub = sub.resize((max(1, int(f['w'] * s)), max(1, int(f['h'] * s))), Image.NEAREST)
            cells.append((f'{anim}', sub))
    rowsets.append((cid, cells))

cols = max(len(c) for _, c in rowsets)
W = cols * CELL_W
H = len(rowsets) * CELL_H
im = Image.new('RGB', (W, H), SKY)
d = ImageDraw.Draw(im)
for ri, (cid, cells) in enumerate(rowsets):
    top = ri * CELL_H
    # deck: solid below the floor line, a lit edge on it -- same as the stages draw
    d.rectangle([0, top + FLOOR, W, top + CELL_H], fill=DECK)
    d.rectangle([0, top + FLOOR, W, top + FLOOR + 1], fill=(255, 255, 255))
    d.rectangle([0, top + FLOOR + 2, W, top + FLOOR + 3], fill=(255, 58, 74))
    for ci, (anim, sub) in enumerate(cells):
        cx = ci * CELL_W + CELL_W // 2
        im.paste(sub, (cx - sub.width // 2, top + FLOOR - sub.height), sub)
        d.text((ci * CELL_W + 3, top + 3), anim, fill=(20, 40, 60))
    d.text((4, top + CELL_H - 14), cid, fill=(120, 20, 20))
    d.line([0, top, W, top], fill=(90, 120, 150))
im.save(OUT)
print(f'{OUT.name}  {im.width}x{im.height}  ({", ".join(ids)})')
