#!/usr/bin/env python3
"""
Which fighters would actually benefit from a re-slice, and is there source art to do it from?

The problem is not the slicing -- it is that the early fighters' source art is small, so
the engine magnifies it (atlas.scale) and their pixels end up 2-3x the size of the newest
fighters'. Re-slicing the SAME sheet cannot fix that. Re-slicing a BIGGER sheet can.

So for every fighter this reports:
  * what the engine is doing now (sliced figure height, atlas.scale)
  * every raw sheet on disk that looks like that fighter, and the figure height in it
  * whether the best available sheet is actually taller than what is in use

Figure height is estimated by banding the sheet into rows of content, which is the same
structure the slicers walk.
"""
import json
import statistics
from pathlib import Path
import numpy as np
from PIL import Image

ROOT = Path(__file__).parent
ASSETS = ROOT / 'assets'
RAW = ROOT.parent

# fighter -> filename fragments that identify its raw sheets
CANDIDATES = {
    'racer':     ['red racer'],
    'ryusoul':   ['ryusoul red', 'ryusould red'],
    'mega':      ['megared'],
    'time':      ['timered'],
    'geki':      ['gekiviolet'],
    'fivered':   ['fivered'],
    'lupin':     ['lupin-red', 'lupinred'],
    'boon':      ['boonred'],
    'gozyu':     ['gozyuwolf'],
    'gozyuw':    ['wild gozyuwolf'],
    'gokaired':  ['gokaired'],
    'shinken':   ['shinken red', 'shinkenger'],
    'patren':    ['patren'],
    'hurricane': ['hurricane red'],
    'magired':   ['magired'],
    'boukenred': ['boukenred'],
    'shishi':    ['shishi red'],
    'deka':      ['dekared'],
    'don':       ['don momotaro', 'don robotaro'],
    'gored':     ['go-red', 'gored'],
}


def figure_height(path):
    """Median height of the horizontal content bands in a sheet -- one band per sprite row.

    Returns (height, n_bands, ok). `ok` is False when the sheet could not be banded, which
    happens on busy or full-bleed backgrounds where everything reads as content. A single
    band covering most of the image is the tell, and a bogus 'the art is 30x taller!' answer
    is worse than admitting the measurement failed.
    """
    full = Image.open(path).convert('RGBA')
    im = full
    if im.width > 1600:                       # keep the scan cheap on huge reference art
        im = im.resize((1600, int(im.height * 1600 / im.width)), Image.LANCZOS)
    a = np.asarray(im).astype(np.int16)
    alpha = a[..., 3]
    if (alpha < 250).mean() > 0.15:           # real transparency: use it
        content = alpha > 40
    else:
        # key against the modal colour of the whole border, not just four corners
        border = np.concatenate([a[0, :, :3], a[-1, :, :3], a[:, 0, :3], a[:, -1, :3]])
        bg = np.median(border, axis=0)
        content = (np.abs(a[..., :3] - bg).sum(axis=2) > 70)

    prof = content.sum(axis=1)
    if prof.max() == 0:
        return 0, 0, False
    thresh = max(3, prof.max() * 0.03)
    H = len(prof)
    bands, start = [], None
    for y, v in enumerate(prof):
        if v > thresh and start is None:
            start = y
        elif v <= thresh and start is not None:
            bands.append((start, y))
            start = None
    if start is not None:
        bands.append((start, H))
    # a sprite row is a modest fraction of the sheet; anything huge is a failed banding
    heights = [b - a_ for a_, b in bands if 0.02 * H < (b - a_) < 0.45 * H]
    if not heights:
        return 0, len(bands), False
    scale_back = full.width / im.width
    return statistics.median(heights) * scale_back, len(heights), True


raws = sorted([p for p in RAW.glob('*.png')] + [p for p in RAW.glob('*.jpg')])
print(f'{"fighter":<11}{"now":>6}{"scale":>7}  {"best raw sheet":<26}{"fig h":>7}{"rows":>5}  verdict')
print('-' * 88)

rows_out = []
for cid, frags in CANDIDATES.items():
    aj = ASSETS / cid / 'atlas.json'
    if not aj.exists():
        continue
    at = json.loads(aj.read_text(encoding='utf-8'))
    BODY = ('idle', 'walk', 'run', 'jump', 'block', 'crouch')
    hs = [f['h'] for k, fr in at['anims'].items() if k in BODY for f in fr]
    cur = statistics.median(hs) if hs else 0
    scale = float(at.get('scale', 1))

    cands = []
    for p in raws:
        low = p.name.lower()
        if not any(fr in low for fr in frags):
            continue
        try:
            fh, nb, ok = figure_height(p)
        except Exception:
            continue
        cands.append((p.name, fh, nb, ok))
    good = [c for c in cands if c[3] and c[1]]
    best = max(good, key=lambda c: c[1]) if good else None
    if best is None:
        label = '(no files)' if not cands else '(unmeasurable)'
        rows_out.append((cid, cur, scale, label, 0, 0, cands))
        continue
    rows_out.append((cid, cur, scale, best[0], best[1], best[2], cands))

rows_out.sort(key=lambda r: -r[2])
for cid, cur, scale, fname, fh, nb, cands in rows_out:
    if fh == 0:
        verdict = 'no usable raw sheet' if fname == '(no files)' else 'raw sheets unmeasurable'
    else:
        gain = fh / cur if cur else 0
        if scale < 1.15:
            verdict = 'already fine — leave it'
        elif gain >= 1.35:
            verdict = f'RE-SLICE — {gain:.1f}x taller art available'
        elif gain >= 1.1:
            verdict = f'marginal — only {gain:.1f}x taller'
        else:
            verdict = 'raw art is no bigger — needs NEW art'
    print(f'{cid:<11}{cur:>6.0f}{scale:>6.2f}x  {fname[:26]:<26}{fh:>7.0f}{nb:>5}  {verdict}')

print('\n\nEVERY CANDIDATE SHEET, for the fighters that need work')
print('(fig h = figure height in that sheet; rows = sprite rows detected; '
      '"?" = could not band it)\n')
for cid, cur, scale, fname, fh, nb, cands in rows_out:
    if scale < 1.2:
        continue
    print(f'{cid}  — in use: {cur:.0f}px at {scale:.2f}x')
    for name, cfh, cnb, ok in sorted(cands, key=lambda c: -c[1]):
        mark = f'{cfh:>6.0f}px  {cnb:>2} rows' if ok and cfh else '     ?  unmeasurable'
        star = ' <-- best' if ok and name == fname else ''
        print(f'      {name[:38]:<38} {mark}{star}')
    print()
