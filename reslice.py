#!/usr/bin/env python3
"""
Re-slice the Sentai Smash sprite sheets straight from pixel alpha.

The original atlases were auto-sliced with a greedy scanner that (a) left slack
padding in every box and (b) faithfully sliced frames that the sheet generator
had *broken* -- row 3 of every sheet degenerates into headless / garbled poses.

This rebuilds tight boxes and throws the broken frames away.
"""
import json, base64
from pathlib import Path
import numpy as np
from PIL import Image

ROOT = Path('/home/claude/toku/sentai-smash')
ROSTER = ['ryusoul', 'boon', 'gozyu']
ROW_NAMES = ['idle', 'walk', 'leap', 'attack', 'hurt']   # row 3 is a leap/run cycle, not a jump
GAP_MERGE = 3      # px: runs closer than this belong to the same sprite (weapon glints)
MIN_BAND  = 8      # px: ignore stray scanline noise


def bands(mask, axis, min_len):
    """Contiguous runs of 'has content' along an axis."""
    hits = mask.any(axis=axis)
    out, s = [], None
    for i, v in enumerate(hits):
        if v and s is None:
            s = i
        if not v and s is not None:
            if i - s >= min_len:
                out.append((s, i))
            s = None
    if s is not None and len(hits) - s >= min_len:
        out.append((s, len(hits)))
    return out


def frames_in_band(mask, y0, y1):
    """Split a row band into sprites, merging small gaps, returning tight boxes."""
    strip = mask[y0:y1]
    runs = bands(strip, 0, 1)
    merged = []
    for r in runs:
        if merged and r[0] - merged[-1][1] <= GAP_MERGE:
            merged[-1][1] = r[1]
        else:
            merged.append(list(r))
    boxes = []
    for x0, x1 in merged:
        sub = mask[y0:y1, x0:x1]
        ys = np.where(sub.any(axis=1))[0]
        xs = np.where(sub.any(axis=0))[0]
        if len(ys) == 0:
            continue
        boxes.append({
            'x': int(x0 + xs[0]), 'y': int(y0 + ys[0]),
            'w': int(xs[-1] - xs[0] + 1), 'h': int(ys[-1] - ys[0] + 1),
        })
    return boxes


def hue_hist(mask, im_arr, f, bins=12):
    """Coarse hue histogram of a frame's opaque pixels — a colour fingerprint."""
    sub = im_arr[f['y']:f['y'] + f['h'], f['x']:f['x'] + f['w']]
    a = sub[:, :, 3] > 8
    rgb = sub[:, :, :3][a].astype(float) / 255.0
    if len(rgb) == 0:
        return np.zeros(bins)
    mx = rgb.max(axis=1); mn = rgb.min(axis=1)
    d = mx - mn
    h = np.zeros(len(rgb))
    nz = d > 1e-6
    r, g, b = rgb[:, 0], rgb[:, 1], rgb[:, 2]
    idx = (mx == r) & nz; h[idx] = ((g[idx] - b[idx]) / d[idx]) % 6
    idx = (mx == g) & nz; h[idx] = ((b[idx] - r[idx]) / d[idx]) + 2
    idx = (mx == b) & nz; h[idx] = ((r[idx] - g[idx]) / d[idx]) + 4
    h = (h * 60) % 360
    sat = np.where(mx > 0, d / np.maximum(mx, 1e-6), 0)
    h = h[sat > 0.25]                       # ignore greys/whites — they're shared
    if len(h) == 0:
        return np.zeros(bins)
    hist, _ = np.histogram(h, bins=bins, range=(0, 360))
    return hist / hist.sum()


def intact(f, mask, ref_h, ref_w):
    """
    Is this frame a whole character, or generator garbage?
    A good frame is roughly full height, has a solid mass of pixels up top
    (that's the head), and hangs together as one body.
    """
    if f['h'] < 0.78 * ref_h:            # too short -> head is gone
        return False, 'too short (no head)'
    if f['w'] < 0.35 * ref_w:            # a sliver, not a body
        return False, 'too narrow'
    sub = mask[f['y']:f['y'] + f['h'], f['x']:f['x'] + f['w']]
    head = sub[: max(3, int(f['h'] * 0.18))]
    if head.mean() < 0.10:               # top band nearly empty -> decapitated
        return False, 'empty head region'
    fill = sub.mean()
    if fill < 0.12 or fill > 0.85:       # debris cloud / solid blob
        return False, f'implausible fill {fill:.2f}'
    return True, ''


report = {}
for cid in ROSTER:
    im = Image.open(ROOT / f'assets/{cid}/sheet.png').convert('RGBA')
    arr = np.array(im)
    mask = arr[:, :, 3] > 8
    rows = bands(mask, 1, MIN_BAND)

    raw = {}
    for i, (y0, y1) in enumerate(rows):
        if i >= len(ROW_NAMES):
            break
        raw[ROW_NAMES[i]] = frames_in_band(mask, y0, y1)

    # idle row is the reference for "what a whole character looks like"
    ref_h = int(np.median([f['h'] for f in raw['idle']]))
    ref_w = int(np.median([f['w'] for f in raw['idle']]))
    # ...and for what colour the character IS
    ref_hue = np.mean([hue_hist(mask, arr, f) for f in raw['idle']], axis=0)

    good, dropped = {}, {}
    for anim, fs in raw.items():
        keep, lost = [], []
        for i, f in enumerate(fs):
            # hurt is a knockdown: it is *supposed* to be short and wide
            if anim == 'hurt':
                sub = mask[f['y']:f['y'] + f['h'], f['x']:f['x'] + f['w']]
                ok = f['w'] >= 0.6 * ref_w and 0.12 < sub.mean() < 0.85
                why = '' if ok else 'debris'
            else:
                ok, why = intact(f, mask, ref_h, ref_w)
            # colour fingerprint: the generator recoloured some frames (Boon goes yellow)
            if ok:
                sim = float(np.minimum(hue_hist(mask, arr, f), ref_hue).sum())  # histogram intersection
                if sim < 0.70:
                    ok, why = False, f'wrong palette (hue match {sim:.2f})'
            (keep if ok else lost).append(f if ok else (i, why))
        good[anim] = keep
        dropped[anim] = lost

    # Build the jump animation. The 'leap' row is broken on every sheet to some
    # degree, so use only what survived. If too little survived (GozyuWolf), hold
    # a mid-stride walk pose instead -- it reads fine as an airborne frame and,
    # crucially, it still has a head.
    leap = good.get('leap', [])
    if len(leap) >= 2:
        jump = leap[:4]
    else:
        w = good['walk'] or good['idle']
        jump = [w[min(2, len(w) - 1)]]      # held mid-stride pose — intact, reads as airborne

    anims = {
        'idle':   good['idle'],
        'walk':   good['walk'],
        'jump':   jump,
        'attack': good['attack'],
        'hurt':   good['hurt'] or [good['idle'][0]],
    }

    atlas = {
        'image': 'sheet.png',
        'scale': 1.35,
        # jump is a held leap now, not a sprint -- slow it down
        'fps': {'idle': 6, 'walk': 10, 'jump': 5, 'attack': 16, 'hurt': 6},
        'anims': anims,
    }
    (ROOT / f'assets/{cid}/atlas.json').write_text(json.dumps(atlas, indent=1))

    report[cid] = {
        'rows_found': len(rows),
        'kept': {k: len(v) for k, v in anims.items()},
        'dropped': {k: v for k, v in dropped.items() if v},
    }

for cid, r in report.items():
    print(f"\n=== {cid} ===")
    print("  kept:   ", r['kept'])
    for anim, lost in r['dropped'].items():
        for i, why in lost:
            print(f"  DROPPED {anim}[{i}]: {why}")

# Re-embed into atlases.js so double-clicking still works with no server.
out = {}
for cid in ROSTER:
    data = json.loads((ROOT / f'assets/{cid}/atlas.json').read_text())
    png = base64.b64encode((ROOT / f'assets/{cid}/sheet.png').read_bytes()).decode()
    out[cid] = {'data': data, 'src': 'data:image/png;base64,' + png}
(ROOT / 'atlases.js').write_text('window.EMBEDDED_ATLASES=' + json.dumps(out) + ';\n')
print("\nre-embedded atlases.js")
