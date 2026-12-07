#!/usr/bin/env python3
"""Find frames that are not a single clean pose.

The in-game Animation Lab already catches the two failures it was built for: a rect that
cuts THROUGH a figure (ink continues past the edge) and a rect that is mostly empty. It
reports zero problems for GekiViolet, DonMomotaro, BoukenRed and ShiShiRed -- and those
sheets are visibly wrong, so the lab is not measuring the thing that is wrong with them.

Three defects it cannot see, because each one produces a tight rect full of real ink:

  SPLIT  two poses share a cell, with a column of empty pixels between them. The bbox
         spans both, the margins are small and nothing crosses an edge, so CUT and AIR
         both stay quiet. Detected as a fully-empty column run INSIDE the ink bbox with
         substantial ink on both sides.
  BLOBS  the same thing seen structurally: more than one large connected component. This
         also catches poses stacked vertically, which a column scan alone would miss.
  FX?    the cell is a projectile, slash arc or impact burst rather than a body. That is
         legitimate art -- it just does not belong in a pose animation, it belongs on the
         attack's hitbox arc. Detected by shape against the fighter's own idle frames.

Nothing here is authoritative. It ranks candidates so a human -- or a contact sheet --
can look at the art, which is the only check that has ever actually worked on this
project. See the rowmap warnings in SESSION_BRIEF_2026-08-02.md.
"""
import argparse
import json
import re
import sys
from pathlib import Path

import numpy as np
from PIL import Image
from scipy import ndimage

ROOT = Path(__file__).parent
ALPHA = 16          # same ink threshold the Animation Lab uses
# Calibrated against the first run, which produced 720 SPLITs -- 677 of them driven by a
# bare component count at a 24px floor. That fires on every detached hand, weapon tip and
# anti-aliased island, i.e. on almost every frame of almost every fighter, which is worse
# than useless: it buries the ~20 frames that are genuinely two poses in one cell.
# A second POSE is not a small island -- it is a large mass with real empty space beside it.
BLOB_SHARE = 0.18   # a second component must hold this share of the ink to be a second pose
GAP_MIN = 8         # empty columns/rows needed to call it a separation (was 3: too eager)
SIDE_MIN = 0.25     # each side of a gap must hold this share of the ink


def roster():
    g = (ROOT / 'game.js').read_text(encoding='utf-8')
    ids = re.search(r"const ROSTER = \[([^\]]+)\]", g).group(1)
    out = [x.strip().strip("'\"") for x in ids.split(',') if x.strip()]
    m = re.search(r"const EXTRA_ATLASES = \[([^\]]*)\]", g)
    if m:
        out += [x.strip().strip("'\"") for x in m.group(1).split(',') if x.strip()]
    return out


def gap_runs(profile, gap_min):
    """Index ranges of consecutive zeros at least gap_min long."""
    runs, start = [], None
    for i, v in enumerate(profile):
        if v == 0:
            if start is None:
                start = i
        else:
            if start is not None and i - start >= gap_min:
                runs.append((start, i))
            start = None
    if start is not None and len(profile) - start >= gap_min:
        runs.append((start, len(profile)))
    return runs


def analyse(mask):
    """mask: bool array [h, w] of ink. Returns measurements of what is inside the rect."""
    ink = int(mask.sum())
    if ink == 0:
        return {'empty': True, 'ink': 0}
    ys, xs = np.where(mask)
    y0, y1, x0, x1 = ys.min(), ys.max(), xs.min(), xs.max()
    sub = mask[y0:y1 + 1, x0:x1 + 1]
    h, w = sub.shape

    cols = sub.sum(axis=0)
    rows = sub.sum(axis=1)
    # a separation only counts if both sides carry a real share of the ink; otherwise a
    # thrown weapon a few px clear of the hand would read as a second pose
    vgaps = [g for g in gap_runs(cols, GAP_MIN)
             if cols[:g[0]].sum() > ink * SIDE_MIN and cols[g[1]:].sum() > ink * SIDE_MIN]
    hgaps = [g for g in gap_runs(rows, GAP_MIN)
             if rows[:g[0]].sum() > ink * SIDE_MIN and rows[g[1]:].sum() > ink * SIDE_MIN]

    lab, n = ndimage.label(sub, structure=np.ones((3, 3), int))
    sizes = ndimage.sum(sub, lab, range(1, n + 1)) if n else np.array([])
    big = int((sizes >= ink * BLOB_SHARE).sum())
    second = float(sorted(sizes)[-2] / ink) if len(sizes) > 1 else 0.0

    return {
        'empty': False, 'ink': ink,
        'bw': int(w), 'bh': int(h),
        'fill': ink / float(w * h),
        'vgaps': len(vgaps), 'hgaps': len(hgaps),
        'widest_vgap': max((g[1] - g[0] for g in vgaps), default=0),
        'widest_hgap': max((g[1] - g[0] for g in hgaps), default=0),
        'blobs': big, 'second': round(second, 3),
    }


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('ids', nargs='*', help='character ids (default: whole roster)')
    ap.add_argument('--json', help='write the full per-frame report here')
    ap.add_argument('--quiet', action='store_true')
    a = ap.parse_args()

    ids = a.ids or roster()
    report, summary = {}, []
    for cid in ids:
        d = ROOT / 'assets' / cid
        if not (d / 'atlas.json').exists():
            print(f'{cid}: no atlas', file=sys.stderr)
            continue
        at = json.loads((d / 'atlas.json').read_text(encoding='utf-8'))
        sheet = Image.open(d / 'sheet.png').convert('RGBA')
        arr = np.array(sheet)[:, :, 3] > ALPHA

        # the fighter's own idle is the yardstick for "is this shaped like a body"
        idle_h = []
        for f in at['anims'].get('idle') or []:
            r = analyse(arr[f['y']:f['y'] + f['h'], f['x']:f['x'] + f['w']])
            if not r['empty']:
                idle_h.append(r['bh'])
        ref_h = float(np.median(idle_h)) if idle_h else 0.0

        chan, counts = {}, {'SPLIT': 0, 'FX?': 0, 'EMPTY': 0}
        for anim, frames in at['anims'].items():
            rows = []
            for i, f in enumerate(frames):
                r = analyse(arr[f['y']:f['y'] + f['h'], f['x']:f['x'] + f['w']])
                tags = []
                if r['empty']:
                    tags.append('EMPTY')
                else:
                    if r['vgaps'] or r['hgaps'] or r['blobs'] > 1:
                        tags.append('SPLIT')
                        # rank by how far apart the two masses actually are
                        r['sev'] = max(r['widest_vgap'], r['widest_hgap'])
                    # short and sparse against this fighter's own idle => not a body
                    if ref_h and r['bh'] < ref_h * 0.55 and r['fill'] < 0.55:
                        tags.append('FX?')
                for t in tags:
                    counts[t] = counts.get(t, 0) + 1
                if tags:
                    rows.append({'i': i, 'tags': tags,
                                 'rect': [f['x'], f['y'], f['w'], f['h']],
                                 'bh': r.get('bh'), 'blobs': r.get('blobs'),
                                 'vgaps': r.get('vgaps'), 'hgaps': r.get('hgaps'),
                                 'gap': max(r.get('widest_vgap', 0), r.get('widest_hgap', 0)),
                                 'second': r.get('second'),
                                 'fill': round(r.get('fill', 0), 2)})
            if rows:
                chan[anim] = rows
        report[cid] = {'ref_idle_h': ref_h, 'anims': chan, 'counts': counts}
        summary.append((cid, counts.get('SPLIT', 0), counts.get('FX?', 0), counts.get('EMPTY', 0)))

    if not a.quiet:
        print(f'{"fighter":<12}{"SPLIT":>7}{"FX?":>6}{"EMPTY":>7}   worst animations')
        for cid, sp, fx, em in sorted(summary, key=lambda r: -(r[1] * 3 + r[2])):
            if not (sp or fx or em):
                continue
            worst = sorted(report[cid]['anims'].items(), key=lambda kv: -len(kv[1]))[:5]
            tail = '  '.join(f'{k}({len(v)})' for k, v in worst)
            print(f'{cid:<12}{sp:>7}{fx:>6}{em:>7}   {tail}')
        clean = [c for c, s, f, e in summary if not (s or f or e)]
        print(f'\nclean: {", ".join(clean) if clean else "(none)"}')

    if a.json:
        Path(a.json).write_text(json.dumps(report, indent=1), encoding='utf-8')
        print(f'\nfull report -> {a.json}')


if __name__ == '__main__':
    main()
