#!/usr/bin/env python3
"""Rebuild MagiRed / BoukenRed from their existing rowmaps with the corrected slicer.

The rowmaps are unchanged -- what changes is how a [row, col] pair becomes pixels.
See lp_seg.runs_grid for why: the drawn grid supplies the candidate cut and the
artwork decides where it lands, after the lighter-magenta grid lines have been
snapped to the key so they stop bridging one pose to the next.
"""
import json, sys
from pathlib import Path
from PIL import Image
import lp_seg

ROOT = Path(__file__).parent
TARGET_H = 86.0

def build(cid, sheetname, report_only=False):
    rm = json.loads((ROOT / 'rowmaps' / (cid + '.json')).read_text())
    anims, bad = {}, []
    for name, cells in rm['anims'].items():
        ims = []
        for (r, c) in cells:
            im = lp_seg.cell_grid(sheetname, r, c)
            if im is None:
                bad.append('%s %s r%dc%d EMPTY' % (cid, name, r, c)); continue
            ims.append((r, c, im))
        anims[name] = ims
    # a fragment is a frame far smaller than the median of everything referenced
    areas = sorted(im.width * im.height for v in anims.values() for _, _, im in v)
    med = areas[len(areas) // 2]
    for name, v in anims.items():
        for (r, c, im) in v:
            if im.width * im.height < med * 0.22:
                bad.append('%s %s r%dc%d FRAGMENT %dx%d' % (cid, name, r, c, im.width, im.height))
    print('%-10s %d anims, %d frames, median area %d' %
          (cid, len(anims), sum(len(v) for v in anims.values()), med))
    for b in bad: print('   !!', b)
    if report_only or bad: return bad
    frames = {k: [im for _, _, im in v] for k, v in anims.items()}
    base_h = max(im.height for im in frames['idle'])
    PAD = 2
    rows = list(frames.items())
    W = max(sum(im.width + PAD for im in ims) for _, ims in rows) + PAD
    H = sum(max(im.height for im in ims) + PAD for _, ims in rows) + PAD
    sheet = Image.new('RGBA', (W, H), (0, 0, 0, 0)); y = PAD; out = {}
    for name, ims in rows:
        x = PAD; fr = []
        for im in ims:
            sheet.paste(im, (x, y), im)
            fr.append({'x': x, 'y': y, 'w': im.width, 'h': im.height})
            x += im.width + PAD
        out[name] = fr; y += max(im.height for im in ims) + PAD
    d = ROOT / 'assets' / cid; d.mkdir(parents=True, exist_ok=True)
    sheet.save(d / 'sheet.png')
    json.dump({'image': 'sheet.png', 'scale': round(TARGET_H / base_h, 4),
               'fps': rm['fps'], 'anims': out}, open(d / 'atlas.json', 'w'), indent=1)
    print('        packed %sx%s  scale %.4f  (idle %dpx)'
          % (sheet.size[0], sheet.size[1], TARGET_H / base_h, base_h))
    if 'fx' in rm:
        fxd = ROOT / 'assets/fx'
        for nm, (r, c) in rm['fx'].items():
            im = lp_seg.cell_grid(sheetname, r, c)
            if im is None: print('   !! fx', nm, 'EMPTY'); continue
            im.save(fxd / ('%s.png' % nm))
        print('        fx', len(rm['fx']), 'cells')
    return []

if __name__ == '__main__':
    ro = '--report' in sys.argv
    for cid in ['magired', 'boukenred']:
        build(cid, cid, report_only=ro)
