#!/usr/bin/env python3
"""Visual before/after for dehalo.py: one idle frame over sky blue, magnified.

    python halo_demo.py patren shinken fivered
"""
import json
import sys
from pathlib import Path
import numpy as np
from PIL import Image
from dehalo import dehalo

ROOT = Path(__file__).parent
ASSETS = ROOT / 'assets'
SKY = (150, 205, 240)          # roughly the Sky Arena plate's upper cloud tone
ZOOM = 4

names = sys.argv[1:] or ['patren', 'shinken', 'fivered']
tiles = []
for name in names:
    d = ASSETS / name
    at = json.loads((d / 'atlas.json').read_text(encoding='utf-8'))
    f = (at['anims'].get('idle') or list(at['anims'].values())[0])[0]
    a = np.asarray(Image.open(d / 'sheet.png').convert('RGBA')).astype(np.int16)
    box = (f['x'], f['y'], f['x'] + f['w'], f['y'] + f['h'])
    before = a[box[1]:box[3], box[0]:box[2]]
    after = dehalo(a)[box[1]:box[3], box[0]:box[2]]
    for arr in (before, after):
        im = Image.new('RGB', (arr.shape[1], arr.shape[0]), SKY)
        im.paste(Image.fromarray(arr.astype('uint8'), 'RGBA'),
                 (0, 0), Image.fromarray(arr[..., 3].astype('uint8'), 'L'))
        tiles.append(im.resize((im.width * ZOOM, im.height * ZOOM), Image.NEAREST))

pad = 12
w = sum(t.width for t in tiles) + pad * (len(tiles) + 1)
h = max(t.height for t in tiles) + pad * 2 + 20
out = Image.new('RGB', (w, h), (30, 34, 40))
x = pad
for t in tiles:
    out.paste(t, (x, pad + 20))
    x += t.width + pad
out.save(ROOT / 'halo_demo.png')
print('halo_demo.png — pairs are BEFORE, AFTER for: ' + ', '.join(names))
