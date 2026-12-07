#!/usr/bin/env python3
"""
Render a sliced atlas as a labelled contact sheet, so a re-slice can be eyeballed before it
goes into the build. Frames are drawn at their true in-game size (atlas.scale) over a mid
grey, which is where bad anchors, stray neighbours and clipped limbs show up.

    python preview_atlas.py mega
    python preview_atlas.py mega --raw     # source pixels, not scaled to in-game size
"""
import argparse
import json
from pathlib import Path
from PIL import Image, ImageDraw

ROOT = Path(__file__).parent

ap = argparse.ArgumentParser()
ap.add_argument('charid')
ap.add_argument('--raw', action='store_true')
ap.add_argument('--zoom', type=float, default=1.0)
args = ap.parse_args()

d = ROOT / 'assets' / args.charid
at = json.loads((d / 'atlas.json').read_text(encoding='utf-8'))
sheet = Image.open(d / 'sheet.png').convert('RGBA')
scale = 1.0 if args.raw else float(at.get('scale', 1))

PAD, LABEL_W, GAP = 8, 108, 6
rows = []
for name, frames in at['anims'].items():
    tiles = []
    for f in frames:
        spr = sheet.crop((f['x'], f['y'], f['x'] + f['w'], f['y'] + f['h']))
        w = max(1, round(spr.width * scale * args.zoom))
        h = max(1, round(spr.height * scale * args.zoom))
        tiles.append(spr.resize((w, h), Image.NEAREST))
    if tiles:
        rows.append((name, tiles))

W = LABEL_W + max(sum(t.width + GAP for t in ts) for _, ts in rows) + PAD * 2
H = sum(max(t.height for t in ts) + GAP for _, ts in rows) + PAD * 2
out = Image.new('RGB', (W, H), (96, 100, 108))
dr = ImageDraw.Draw(out)

y = PAD
for name, tiles in rows:
    rh = max(t.height for t in tiles)
    dr.text((PAD, y + rh // 2 - 6), f'{name} ({len(tiles)})', fill=(240, 240, 240))
    x = LABEL_W
    for t in tiles:
        # baseline rule: every frame should sit on it, or the fighter will bob when animating
        out.paste(t, (x, y + rh - t.height), t)
        x += t.width + GAP
    dr.line([LABEL_W, y + rh, W - PAD, y + rh], fill=(200, 70, 70))
    y += rh + GAP

out.save(ROOT / f'atlas_{args.charid}.png')
print(f'atlas_{args.charid}.png  {W}x{H}  scale {scale:.4f}  '
      f'{len(rows)} anims  {sum(len(t) for _, t in rows)} frames')

# Doubled-frame guard. When a sheet packs its figures closer than the column pitch, one
# cell's bounding box can swallow the neighbouring pose and that frame renders as two
# characters -- easy to miss in a contact sheet, obvious in motion. A frame far wider than
# the rest of its own animation is the signature.
suspect = []
for name, frames in at['anims'].items():
    ws = sorted(f['w'] for f in frames)
    if len(ws) < 3:
        continue
    med = ws[len(ws) // 2]
    for i, f in enumerate(frames):
        if f['w'] > med * 1.7:
            suspect.append((name, i, f['w'], med))
if suspect:
    print('\n  !! possible doubled frames (width vs animation median):')
    for name, i, w, med in suspect:
        print(f'     {name}[{i}] is {w}px against a median of {med}px')
    print('     check the cell in the --dump, and drop it from the rowmap if it holds two figures')
else:
    print('  no doubled frames detected')
