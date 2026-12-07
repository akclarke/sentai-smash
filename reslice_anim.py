#!/usr/bin/env python3
"""Re-cut an animation's frames from the built atlas sheet, one mass per frame.

Why not lp_seg: that runs on the ORIGINAL sheets and needs each fighter's rowmap, which
is a different script per character (lp_build_shishi.py, slice_deka.py, ...). The built
`assets/<id>/sheet.png` is already de-chromed and trimmed and is literally what the game
draws, so re-segmenting inside an animation's own band fixes the cut without needing any
of that -- and works the same way for all 25 fighters.

The defect this repairs: a frame rect that swallows several poses at once. ShiShiRed's
`crushe[1]` is 498px wide across a row whose poses are ~100px, i.e. five poses in one
"frame"; `heavy[0]` is 174px where `heavy[1]` is 101px. The row is fine -- the cut is not.

Each mass found is then classified:

  POSE  tall enough to be a body, measured against this fighter's own idle frames
  FX    a projectile, slash arc or impact burst. Real art, but it does not belong in a
        pose animation -- it belongs on the attack's hitbox arc via def.arcfx, which
        drawArcOverlay() already animates across the hitbox during active frames.

Nothing is written without --apply, and --apply refuses to drop every frame of an
animation, because an empty anims[key] makes drawAtlasFrame silently fall back to idle.
"""
import argparse
import json
import shutil
from pathlib import Path

import numpy as np
from PIL import Image

ROOT = Path(__file__).parent
ALPHA = 16
# The built sheet packs poses about 2px apart, so GAP must be 2 -- at 4 the segmentation
# merged whole rows into one run (ShiShiRed's 4-frame  collapsed to a single 209px
# blob). And each frame is segmented inside ITS OWN rect, never the animation's union
# band: the union is taller than any one row, so it catches ink from the rows above and
# below and bridges the very gaps we are looking for.
GAP = 2             # empty columns that separate one mass from the next
MIN_W = 10          # narrower than this is fringe, not a mass
MIN_PX = 60         # and it needs this much ink
POSE_H = 0.70       # >= this share of the idle height counts as a body


def load(cid):
    d = ROOT / 'assets' / cid
    at = json.loads((d / 'atlas.json').read_text(encoding='utf-8'))
    sheet = Image.open(d / 'sheet.png').convert('RGBA')
    return d, at, np.array(sheet)[:, :, 3] > ALPHA


def idle_height(at, ink):
    hs = []
    for f in at['anims'].get('idle') or []:
        m = ink[f['y']:f['y'] + f['h'], f['x']:f['x'] + f['w']]
        ys = np.where(m.any(axis=1))[0]
        if len(ys):
            hs.append(int(ys.max() - ys.min() + 1))
    return float(np.median(hs)) if hs else 0.0


def masses(ink, x0, x1, y0, y1):
    """Column-gap segmentation inside a band, returning tight rects."""
    band = ink[y0:y1, x0:x1]
    colsum = band.sum(axis=0)
    out, cur, empty = [], None, 0
    for i, v in enumerate(colsum):
        if v > 0:
            if cur is None:
                cur = i
            empty = 0
        elif cur is not None:
            empty += 1
            if empty >= GAP:
                out.append((cur, i - empty))
                cur, empty = None, 0
    if cur is not None:
        out.append((cur, len(colsum)))

    rects = []
    for a, b in out:
        if b - a < MIN_W:
            continue
        sub = band[:, a:b]
        if sub.sum() < MIN_PX:
            continue
        ys = np.where(sub.any(axis=1))[0]
        xs = np.where(sub.any(axis=0))[0]
        rects.append({'x': int(x0 + a + xs.min()), 'y': int(y0 + ys.min()),
                      'w': int(xs.max() - xs.min() + 1), 'h': int(ys.max() - ys.min() + 1)})
    return rects


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('cid')
    ap.add_argument('anims', nargs='*', help='animation keys (default: all)')
    ap.add_argument('--apply', action='store_true')
    ap.add_argument('--only-changed', action='store_true')
    a = ap.parse_args()

    d, at, ink = load(a.cid)
    ref = idle_height(at, ink)
    keys = a.anims or list(at['anims'].keys())
    print(f'{a.cid}: idle height {ref:.0f}px')

    changes, fx_found = {}, []
    for k in keys:
        frames = at['anims'].get(k)
        if not frames:
            continue
        # segment each existing frame inside its own rect; a frame that holds one mass
        # is already correct and is passed through untouched
        poses, fx = [], []
        for f in frames:
            found = masses(ink, f['x'], f['x'] + f['w'], f['y'], f['y'] + f['h'])
            if not found:
                poses.append(f)             # keep whatever was there rather than lose a frame
                continue
            p = [m for m in found if ref and m['h'] >= ref * POSE_H]
            x = [m for m in found if m not in p]
            if not p:
                # every mass here is FX-shaped: the whole cell is an effect, not a pose
                fx += x
                continue
            poses += p
            fx += x
        if not poses:                       # never leave an animation empty
            continue
        same = (len(poses) == len(frames) and
                all(p['x'] == f['x'] and p['y'] == f['y'] and p['w'] == f['w'] and p['h'] == f['h']
                    for p, f in zip(poses, frames)))
        if a.only_changed and same:
            continue
        mark = '' if same else '  <-- CHANGED'
        print(f'  {k:<16} {len(frames)} -> {len(poses)} poses'
              f'{(", " + str(len(fx)) + " FX") if fx else ""}{mark}')
        if not same:
            print(f'      was: ' + '  '.join(f'{f["w"]}x{f["h"]}' for f in frames))
            print(f'      now: ' + '  '.join(f'{p["w"]}x{p["h"]}' for p in poses))
        if fx:
            for m in fx:
                print(f'      FX  {m["w"]}x{m["h"]} at {m["x"]},{m["y"]}')
                fx_found.append({'anim': k, **m})
        if not same:
            changes[k] = poses

    if not changes:
        print('  nothing to change')
        return
    if not a.apply:
        print(f'\n{len(changes)} animation(s) would change. Re-run with --apply to write.')
        return

    bak = d / 'atlas.json.bak'
    if not bak.exists():
        shutil.copy(d / 'atlas.json', bak)
    for k, poses in changes.items():
        at['anims'][k] = poses
    (d / 'atlas.json').write_text(json.dumps(at), encoding='utf-8')
    print(f'\nwrote {d / "atlas.json"} ({len(changes)} animations); backup at {bak.name}')
    if fx_found:
        (ROOT / f'_fx_candidates_{a.cid}.json').write_text(json.dumps(fx_found, indent=1), encoding='utf-8')
        print(f'{len(fx_found)} FX masses -> _fx_candidates_{a.cid}.json (wire these to def.arcfx)')


if __name__ == '__main__':
    main()
