#!/usr/bin/env python3
"""Measure the two AbaRed sheets before writing any slicer.

The consolidated wiring guide (v2) describes `abared_base.png` /
`abared_abaremode.png` and a 12-row layout that is NOT the delivered art's row
order. Both sheets are 916x1717 with a black label gutter on the left and a
numbered header strip on top. Everything here is measured, nothing assumed.
"""
import sys
import numpy as np
from PIL import Image

SHEETS = {
    'base':  '../abared v1-1.png',
    'abare': '../abared abare v1-1.png',
}

def keycol(a):
    """Most common colour in the sheet's outer 3px ring, ignoring near-black."""
    ring = np.concatenate([a[:3].reshape(-1, 3), a[-3:].reshape(-1, 3),
                           a[:, :3].reshape(-1, 3), a[:, -3:].reshape(-1, 3)])
    ring = ring[ring.max(1) > 42]
    c, n = np.unique(ring, axis=0, return_counts=True)
    return tuple(int(v) for v in c[n.argmax()])

def report(name):
    a = np.array(Image.open(SHEETS[name]).convert('RGB')).astype(int)
    H, W, _ = a.shape
    key = keycol(a)
    print(f'\n=== {name}  {SHEETS[name]}  {W}x{H}  key={key} ===')

    dark = a.max(2) < 42
    # left label gutter / top header strip: columns and rows that are mostly black
    colblack = dark.mean(0)
    rowblack = dark.mean(1)
    gx = np.where(colblack > 0.5)[0]
    gy = np.where(rowblack > 0.5)[0]
    print('mostly-black columns:', gx.min() if len(gx) else None, '..',
          gx.max() if len(gx) else None, f'({len(gx)} cols)')
    print('mostly-black rows   :', gy.min() if len(gy) else None, '..',
          gy.max() if len(gy) else None, f'({len(gy)} rows)')

    x0 = (gx.max() + 1) if len(gx) else 0
    y0 = (gy.max() + 1) if len(gy) else 0
    print(f'field starts at x={x0}, y={y0}')

    d = np.abs(a - np.asarray(key)[None, None, :]).max(2)
    d[dark] = 0
    field = d[:, x0:]
    ink = (field > 60).sum(1)
    empt = ink < 3
    # row rules: horizontal lines that are dimmed key (further from key than nothing)
    print('\nrow ink profile (rows with <3 ink px are band gutters):')
    runs, s = [], None
    for y in range(H):
        if empt[y] and s is None:
            s = y
        elif not empt[y] and s is not None:
            runs.append((s, y))
            s = None
    if s is not None:
        runs.append((s, H))
    print('  empty runs:', [(a_, b_) for a_, b_ in runs if b_ - a_ >= 2][:40])

    # dimmed-key horizontal rules
    r, g, b = a[..., 0], a[..., 1], a[..., 2]
    hi = np.maximum(r, b)
    dim = ((g <= key[1] + 45) & (np.abs(r - b) <= abs(key[0]-key[2]) + 26) &
           (hi < max(key) - 30) & (hi > 24))
    rowdim = dim[:, x0:].mean(1)
    cand = np.where(rowdim > 0.55)[0]
    print('  dimmed-key rule rows (>55% of field):', list(cand))
    coldim = dim[y0:, x0:].mean(0)
    cand = np.where(coldim > 0.45)[0] + x0
    print('  dimmed-key rule cols (>45% of field):', list(cand))

for n in (sys.argv[1:] or list(SHEETS)):
    report(n)
