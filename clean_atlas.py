#!/usr/bin/env python3
"""Post-process an already-packed atlas: drop bare-FX frames (no full-height figure)
and split any frame that holds two figures. Repacks the sheet in place.

  python3 clean_atlas.py shinken
"""
import sys, json
import numpy as np
from PIL import Image
import importlib.util
spec = importlib.util.spec_from_file_location('seg', 'segment_rows.py')
seg = importlib.util.module_from_spec(spec); spec.loader.exec_module(seg)

def is_figure(im):
    a = np.array(im); m = a[..., 3] > 60
    if m.sum() < 120: return False
    return m.sum(0).max() >= im.height * 0.5

def clean(cid, protect=('inscribe','rekka','spiral','shotcast','sheath','ballcast','gunfire','win','stockpose','stance','kstrike','block')):
    d = f'assets/{cid}'
    at = json.load(open(f'{d}/atlas.json'))
    sh = Image.open(f'{d}/sheet.png')
    newanims = {}
    changed = 0
    for name, fr in at['anims'].items():
        ims = [sh.crop((f['x'], f['y'], f['x']+f['w'], f['y']+f['h'])) for f in fr]
        # split two-figure frames
        split = []
        for im in ims:
            parts = seg.split_bodies(im)
            split += parts
            if len(parts) > 1: changed += 1
        # drop bare-FX frames, but keep FX-driven special rows intact and never empty a row
        if name not in protect:
            figs = [im for im in split if is_figure(im)]
            if figs and len(figs) < len(split): changed += 1
            split = figs or split[:1]
        newanims[name] = split
    # repack
    PAD = 2
    rows = list(newanims.items())
    W = max(sum(i.width+PAD for i in ims) for _, ims in rows) + PAD
    H = sum(max(i.height for i in ims)+PAD for _, ims in rows) + PAD
    sheet = Image.new('RGBA', (W, H), (0, 0, 0, 0)); out = {}; y = PAD
    for name, ims in rows:
        x = PAD; f2 = []
        for im in ims:
            sheet.paste(im, (x, y), im); f2.append({'x': x, 'y': y, 'w': im.width, 'h': im.height}); x += im.width+PAD
        out[name] = f2; y += max(i.height for i in ims)+PAD
    sheet.save(f'{d}/sheet.png')
    at['anims'] = out
    tall = max(f['h'] for f in out['idle'])
    at['scale'] = round(86.0 / tall, 4)
    json.dump(at, open(f'{d}/atlas.json', 'w'), indent=1)
    print(f'{cid}: {changed} frames changed | {sum(len(v) for v in out.values())} frames total')

if __name__ == '__main__':
    import os
    os.system(f'cp assets/{sys.argv[1]}/sheet.png assets/{sys.argv[1]}/sheet_PRECLEAN2.png')
    clean(sys.argv[1])
