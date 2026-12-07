#!/usr/bin/env python3
"""
Measure the geometry of `zenkaiser -2.png` before slicing it.

The wiring guide claims 1024x4480, 16 uniform 64x160 cells on a pure #FF00FF key. The
file is nothing like that, so every number slice_zenkaiser.py uses is read off the art
here instead: the actual key colour, the label gutter and header strip, the outer border,
and the y of every horizontal rule between rows.

The sheet is framed in white and its rows are separated by white rules, so a rule is
found as a bright low-saturation run spanning nearly the full width -- and the frame's
own top and bottom lines come out of the same detector, which is what we want since they
bound the first and last rows.

    python probe_zenkaiser.py
"""
from pathlib import Path

import numpy as np
from PIL import Image

ROOT = Path(__file__).parent
SRC = ROOT.parent / 'zenkaiser -2.png'


def main():
    a = np.asarray(Image.open(SRC).convert('RGB')).astype(int)
    H, W = a.shape[:2]
    print(f'{SRC.name}  {W} x {H}\n')

    vals, counts = np.unique(a.reshape(-1, 3), axis=0, return_counts=True)
    print('dominant colours (whole sheet):')
    for i in counts.argsort()[::-1][:6]:
        rgb = 'rgb%s' % (tuple(int(v) for v in vals[i]),)
        print(f'   {rgb:<22} {100.0 * counts[i] / (H * W):5.1f}%')
    key = vals[counts.argmax()]

    dist = np.abs(a - key[None, None, :]).max(2)
    content = dist > 60
    colhas, rowhas = content.sum(0), content.sum(1)
    print(f'\ncontent columns: first={np.argmax(colhas > 0)}, '
          f'last={W - 1 - np.argmax(colhas[::-1] > 0)}')
    print(f'content rows   : first={np.argmax(rowhas > 0)}, '
          f'last={H - 1 - np.argmax(rowhas[::-1] > 0)}')

    bright = (a[..., 0] > 110) & (a[..., 1] > 110) & (a[..., 2] > 110)
    grey = (a.max(2) - a.min(2)) < 110
    rule = bright & grey
    span = rule.mean(1)
    print('\nrow-rule candidates (fraction of width that is bright grey):')
    for thr in (0.90, 0.80, 0.70, 0.60, 0.50):
        ys = [y for y in range(H) if span[y] > thr]
        bands, cur = [], None
        for y in ys:
            if cur is None or y - cur[-1] > 3:
                cur = [y]; bands.append(cur)
            else:
                cur.append(y)
        print(f'  >{thr:.2f}  {len(bands):>3} bands: '
              + ', '.join(str(b[0]) for b in bands[:40]))

    # Vertical rules -- the label gutter's right edge and the header's underline.
    vspan = rule.mean(0)
    xs = [x for x in range(W) if vspan[x] > 0.5]
    print(f'\ncolumn-rule candidates (>50% of height): {xs[:20]}')

    # Where does the label gutter end? Scan for the first column with no content
    # once past the label text, using the artwork's own magenta as reference.
    print('\nper-column content count, x=0..160:')
    print('  ' + ' '.join(f'{x}:{colhas[x]}' for x in range(0, 161, 5)))
    print('\nper-row content count, y=0..80:')
    print('  ' + ' '.join(f'{y}:{rowhas[y]}' for y in range(0, 81, 4)))


if __name__ == '__main__':
    main()
