#!/usr/bin/env python3
"""
Show the real reason the early fighters read badly on the painted plates.

Every fighter ends up roughly the same height on screen, but the engine gets there by
scaling their source art by very different amounts (atlas.scale). RyusoulRed is blown up
1.87x; DonRanger is shrunk to 0.79x. So one Ryusoul pixel covers about 2.4 Don pixels, and
next to a detailed painted background the difference in pixel size is what reads as "off".

Draws each fighter's idle frame at its true in-game scale over the Sky Arena plate.
"""
import json
from pathlib import Path
from PIL import Image

ROOT = Path(__file__).parent
ASSETS = ROOT / 'assets'
PICKS = ['racer', 'ryusoul', 'boon', 'fivered', 'deka', 'donr', 'gozyuw']

bg = Image.open(ASSETS / 'stages' / 'arena.png').convert('RGB')
bg = bg.resize((1280, int(bg.height * 1280 / bg.width)), Image.LANCZOS)
panel = bg.crop((0, 240, 1280, 240 + 300)).copy()

x = 40
for name in PICKS:
    d = ASSETS / name
    at = json.loads((d / 'atlas.json').read_text(encoding='utf-8'))
    scale = float(at.get('scale', 1))
    f = (at['anims'].get('idle') or list(at['anims'].values())[0])[0]
    sh = Image.open(d / 'sheet.png').convert('RGBA')
    spr = sh.crop((f['x'], f['y'], f['x'] + f['w'], f['y'] + f['h']))
    # exactly what drawAtlasFrame does: nearest-neighbour, scaled by atlas.scale
    w, h = max(1, round(spr.width * scale)), max(1, round(spr.height * scale))
    spr = spr.resize((w, h), Image.NEAREST)
    panel.paste(spr, (x, 250 - h), spr)
    x += w + 46

panel = panel.resize((panel.width * 2, panel.height * 2), Image.NEAREST)
panel.save(ROOT / 'scale_demo.png')
print('scale_demo.png  (2x) — left to right: ' +
      ', '.join(f'{n} {json.loads((ASSETS / n / "atlas.json").read_text(encoding="utf-8")).get("scale", 1):.2f}x'
                for n in PICKS))
