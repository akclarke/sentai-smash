"""Cell-occupancy map for a Mojikara variant sheet.

Prints, per row band, the 16 grid cells with their ink coverage and tight bbox so
the row->animation mapping can be written against what is actually on the sheet.
"""
import sys
import numpy as np
from PIL import Image

def rules(a, axis):
    lum = 0.299 * a[..., 0] + 0.587 * a[..., 1] + 0.114 * a[..., 2]
    grey = ((np.abs(a[..., 0] - a[..., 1]) < 12) & (np.abs(a[..., 1] - a[..., 2]) < 12)
            & (lum > 55) & (lum < 190))
    frac = grey.mean(1 - axis)
    idx = [int(i) for i in np.where(frac > 0.45)[0]]
    out = []                                   # collapse 1-2px doubled rules
    for i in idx:
        if out and i - out[-1] <= 2: out[-1] = i
        else: out.append(i)
    return out

def geometry(path):
    a = np.array(Image.open(path).convert('RGB')).astype(int)
    H, W, _ = a.shape
    hr, vr = rules(a, 0), rules(a, 1)
    if hr[0] > 20: hr = [max(0, hr[0] - 60)] + hr        # thunder loses its top border
    bands = [(hr[i] + 2, hr[i + 1] - 1) for i in range(len(hr) - 1)]
    bands = bands[1:]                                    # drop the numbered header strip
    x0 = [x for x in vr if 90 < x < 200][0] + 2          # label column ends here
    x1 = [x for x in vr if x > W - 30][0] - 1
    return a, bands, x0, x1

if __name__ == '__main__':
    path = sys.argv[1]
    a, bands, x0, x1 = geometry(path)
    lum = 0.299 * a[..., 0] + 0.587 * a[..., 1] + 0.114 * a[..., 2]
    ink = lum > 26
    cw = (x1 - x0) / 16.0
    print(f'{path}: {len(bands)} rows, content x {x0}..{x1}, cell width {cw:.2f}')
    for r, (y0, y1) in enumerate(bands):
        cells = []
        for c in range(16):
            cx0, cx1 = int(round(x0 + cw * c)), int(round(x0 + cw * (c + 1)))
            m = ink[y0:y1, cx0:cx1]
            if m.sum() < 60: cells.append('  .  '); continue
            ys, xs = np.where(m)
            cells.append(f'{m.sum() // 100:>3d}[{xs.max() - xs.min() + 1:>2d}x{ys.max() - ys.min() + 1:>2d}]')
        print(f'r{r:<2d} y{y0:>4d}-{y1:<4d} ' + ' '.join(cells))
