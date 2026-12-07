#!/usr/bin/env python3
"""
Trim sheet annotation bars out of frame boxes.

Some sheets were generated with a frame-number caption printed above each pose -- a solid
near-black bar with digits in it. The slicer boxed the caption along with the sprite, so
every frame carries a black rectangle over the character's head. Against the old near-black
stage background that was invisible; against a bright sky it is the first thing you see.

Trimming the TOP of a box is safe: frames are anchored by the bottom of the box, so removing
rows from the top does not move the character on screen, it only stops drawing the caption.

A row counts as caption if it is mostly opaque AND almost black. The character's own dark
pixels do not trigger it, because a caption bar spans the box and runs several rows deep.

    python fix_labelbars.py            # report only
    python fix_labelbars.py --apply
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

# Deliberately an allowlist, not "whatever the detector finds".
#
# Four successive heuristics were tried here (top-down scan, lowest-band search, flatness,
# rectangle-span). Every one of them either missed deka's leaping run frames or happily
# decapitated gozyuw's idle -- its helmet is dark, flat AND rectangular, so it satisfies
# every test a printed caption does. Rendering the frames over a bright background is the
# only check that has been right, so a fighter is listed here only after being looked at.
#
# gozyuw / mega / magired each trip the detector on 1-2 frames and are NOT listed: they were
# not verified, and a wrong trim silently deletes part of a sprite.
ONLY = {'deka'}

COVER = 0.55        # a caption row is at least this opaque across the box
DARK = 48           # ...and its opaque pixels are at most this bright
FLAT = 26           # ...and it is a SOLID fill, not shading: low luminance spread
MIN_BAR = 4         # ...and the bar is at least this many rows deep
TOP_ZONE = 0.45     # captions only ever sit in the top of a box, never over the legs

# A plain top-down scan is not enough: in a leaping run frame the character reaches up into
# the caption's rows, so the scan meets the sprite first and stops before it ever sees the
# bar. Instead every qualifying band in the top zone is found and the LOWEST one wins --
# whatever is below that is the sprite.

total = 0
report = []
skipped = []
for cid in ROSTER:
    d = ROOT / 'assets' / cid
    ajson = d / 'atlas.json'
    if not ajson.exists():
        continue
    if ONLY and cid not in ONLY:
        continue
    data = json.loads(ajson.read_text(encoding='utf-8'))
    px = np.asarray(Image.open(d / 'sheet.png').convert('RGBA')).astype(np.int16)
    alpha, lum = px[:, :, 3], px[:, :, :3].mean(axis=2)

    hits, depths = 0, []
    for anim_name, frames in data.get('anims', {}).items():
        for f in frames:
            x, y, w, h = f['x'], f['y'], f['w'], f['h']
            a = alpha[y:y + h, x:x + w]
            l = lum[y:y + h, x:x + w]
            if a.size == 0:
                continue

            def transparent(i):
                return not a[i].any()

            def caption(i):
                op = a[i] > 0
                if op.mean() < COVER:
                    return False
                vals = l[i][op]
                # A caption is a printed rectangle: dark AND flat. A character's black
                # bodysuit is dark but shaded, so its luminance spread gives it away --
                # without this test, boon and lupin's suits read as captions.
                return float(vals.mean()) <= DARK and float(vals.std()) <= FLAT

            def is_rect(lo, hi):
                """A printed caption is a rectangle: every row spans the same columns.
                A character's dark helmet or shoulder is also dark and flat, but its width
                changes row to row -- that is what tells them apart, and what stops gozyuw's
                idle frames being decapitated."""
                x0s, x1s = [], []
                for k in range(lo, hi):
                    cols = np.where(a[k] > 0)[0]
                    if cols.size == 0:
                        return False
                    x0s.append(cols[0]); x1s.append(cols[-1])
                return float(np.std(x0s)) <= 1.5 and float(np.std(x1s)) <= 1.5

            zone = max(1, int(h * TOP_ZONE))
            bands, run_start = [], None
            for i in range(zone + 1):
                on = i < zone and caption(i)
                if on and run_start is None:
                    run_start = i
                elif not on and run_start is not None:
                    if i - run_start >= MIN_BAR and is_rect(run_start, i):
                        bands.append(i)
                    run_start = None
            if not bands:
                continue
            i = bands[-1]                     # lowest caption band in the top zone
            while i < h and transparent(i):
                i += 1
            if i >= h:
                continue
            hits += 1
            depths.append(i)
            if APPLY:
                f['y'] += i
                f['h'] -= i
    if hits:
        total += hits
        report.append((cid, hits, sum(depths) / len(depths), max(depths)))
        if APPLY:
            bak = d / 'atlas.json.bak_labelbar'
            if not bak.exists():
                shutil.copy2(ajson, bak)
            ajson.write_text(json.dumps(data), encoding='utf-8')

report.sort(key=lambda r: -r[1])
print(f"{'fighter':<12}{'frames':>8}{'avgRows':>9}{'maxRows':>9}")
for cid, hits, avg, mx in report:
    print(f'{cid:<12}{hits:>8}{avg:>9.1f}{mx:>9}')
print(f'\n{total} frames carry a caption bar ' + ('-- TRIMMED' if APPLY else '(dry run)'))
if skipped:
    from collections import Counter
    cnt = Counter(f'{c}:{a}' for c, a in skipped)
    print('refused (sprite content in the trim range): ' + ', '.join(f'{k} x{v}' for k, v in cnt.most_common()))
