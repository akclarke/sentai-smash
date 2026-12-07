#!/usr/bin/env python3
"""
Diagnose why some fighters read badly against the new bright stage plates.

The old placeholder background was near-black, which hides two defects that a bright sky
makes obvious:

  1. HALO   -- semi-transparent edge pixels carrying dark RGB. Invisible on black, a grey
               fringe on sky.
  2. MATTE  -- fully opaque background left inside a frame's box (the slicer boxed the
               sprite but never keyed the background out). A black rectangle on sky.

For every fighter this reports, per frame box:
  - soft%   share of pixels with 0 < alpha < 255, and their mean luminance
  - edge%   share of the box's border ring that is OPAQUE (a matte shows as ~100%)
  - corner  how many of the 4 box corners are opaque

Run from sentai-smash-current/.
"""
import json
from pathlib import Path
import numpy as np
from PIL import Image

ROOT = Path(__file__).parent
game = (ROOT / 'game.js').read_text(encoding='utf-8')
import re
roster = re.search(r"const ROSTER = \[([^\]]+)\]", game).group(1)
ROSTER = [x.strip().strip("'\"") for x in roster.split(',')]

rows = []
for cid in ROSTER:
    d = ROOT / 'assets' / cid
    if not (d / 'atlas.json').exists():
        continue
    data = json.loads((d / 'atlas.json').read_text(encoding='utf-8'))
    im = Image.open(d / 'sheet.png').convert('RGBA')
    a = np.asarray(im).astype(np.int16)
    alpha = a[:, :, 3]
    lum = a[:, :, :3].mean(axis=2)

    boxes = [b for frames in data.get('anims', {}).values() for b in frames]
    soft_n = soft_lum = tot = 0
    edge_opaque = edge_tot = 0
    corner_hits = 0
    matte_frames = []
    for b in boxes:
        x, y, w, h = b['x'], b['y'], b['w'], b['h']
        sub_a = alpha[y:y + h, x:x + w]
        sub_l = lum[y:y + h, x:x + w]
        if sub_a.size == 0:
            continue
        soft = (sub_a > 0) & (sub_a < 255)
        soft_n += int(soft.sum())
        soft_lum += float(sub_l[soft].sum()) if soft.any() else 0.0
        tot += sub_a.size
        # border ring
        ring = np.concatenate([sub_a[0, :], sub_a[-1, :], sub_a[:, 0], sub_a[:, -1]])
        edge_opaque += int((ring == 255).sum())
        edge_tot += ring.size
        c = [sub_a[0, 0], sub_a[0, -1], sub_a[-1, 0], sub_a[-1, -1]]
        hits = sum(1 for v in c if v == 255)
        corner_hits += hits
        if hits >= 3:
            matte_frames.append((x, y, w, h))
    if not tot:
        continue
    rows.append(dict(
        id=cid, frames=len(boxes),
        soft_pct=100.0 * soft_n / tot,
        soft_lum=(soft_lum / soft_n) if soft_n else 0.0,
        edge_pct=100.0 * edge_opaque / max(1, edge_tot),
        corners=corner_hits / max(1, len(boxes)),
        matte=len(matte_frames),
    ))

rows.sort(key=lambda r: -r['matte'])
print(f"{'fighter':<12}{'frames':>7}{'soft%':>8}{'softLum':>9}{'edge%':>8}{'corners/f':>11}{'matteFrames':>13}")
for r in rows:
    print(f"{r['id']:<12}{r['frames']:>7}{r['soft_pct']:>8.2f}{r['soft_lum']:>9.1f}"
          f"{r['edge_pct']:>8.1f}{r['corners']:>11.2f}{r['matte']:>13}")
