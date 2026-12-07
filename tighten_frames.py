#!/usr/bin/env python3
"""
Shrink frames whose box swallowed a neighbouring pose.

Symptom: one frame of an animation shows two or three copies of the fighter, so the move
reads as "duplicated". Cause: the slicer's bounding box ran past the sprite and took in
whatever sat beside it on the sheet.

Fix: for any frame far wider than the rest of its own animation, re-crop the box to the
largest connected blob inside it -- the actual figure -- and drop the passengers. The sheet
PNG is untouched; only atlas.json coordinates change, so it is reversible and cheap.

    python tighten_frames.py shishi --dry
    python tighten_frames.py shishi
"""
import argparse
import json
import shutil
from pathlib import Path
import numpy as np
from PIL import Image
from scipy import ndimage

ROOT = Path(__file__).parent
ASSETS = ROOT / 'assets'
WIDE = 1.7          # flag a frame this many times wider than its animation's median
KEEP_GAP = 3        # px of slack left around the kept blob
ATTACH_GAP = 14     # px: a blob this close to the figure is part of it (wings, arcs, trails)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('charids', nargs='+')
    ap.add_argument('--dry', action='store_true')
    ap.add_argument('--wide', type=float, default=WIDE)
    args = ap.parse_args()

    for cid in args.charids:
        d = ASSETS / cid
        aj = d / 'atlas.json'
        at = json.loads(aj.read_text(encoding='utf-8'))
        sheet = np.asarray(Image.open(d / 'sheet.png').convert('RGBA')).astype(int)
        alpha = sheet[..., 3]
        changed = 0

        for anim, frames in at['anims'].items():
            ws = sorted(f['w'] for f in frames)
            if len(ws) < 2:
                continue
            med = ws[len(ws) // 2]
            for i, f in enumerate(frames):
                if f['w'] <= med * args.wide:
                    continue
                sub = alpha[f['y']:f['y'] + f['h'], f['x']:f['x'] + f['w']] > 40
                lab, n = ndimage.label(sub)
                if n < 2:
                    print(f'   {cid}.{anim}[{i}] is wide ({f["w"]}px vs {med}) but is ONE blob '
                          f'-- left alone, probably a legitimately wide pose')
                    continue
                sizes = np.bincount(lab.ravel()); sizes[0] = 0
                keep = int(sizes.argmax())
                objs = ndimage.find_objects(lab)
                ky, kx = objs[keep - 1]

                # Keep the main blob AND anything touching or nearly touching it: Shishi's
                # wings, sword arcs and energy trails are separate blobs from his body, and
                # taking only the largest would amputate them. Only blobs sitting clear of
                # the figure -- the neighbouring pose the box ran into -- get dropped.
                x0, x1 = kx.start, kx.stop
                y0, y1 = ky.start, ky.stop
                dropped = 0
                for k in range(1, n + 1):
                    if k == keep:
                        continue
                    oy, ox = objs[k - 1]
                    gap = max(0, max(ox.start - x1, x0 - ox.stop))
                    if gap <= ATTACH_GAP:
                        x0 = min(x0, ox.start); x1 = max(x1, ox.stop)
                        y0 = min(y0, oy.start); y1 = max(y1, oy.stop)
                    else:
                        dropped += 1
                if not dropped:
                    print(f'   {cid}.{anim}[{i}] is wide ({f["w"]}px vs {med}) but every blob '
                          f'is attached -- left alone, it is one pose plus its effects')
                    continue
                nx0 = max(0, x0 - KEEP_GAP); nx1 = min(f['w'], x1 + KEEP_GAP)
                ny0 = max(0, y0 - KEEP_GAP); ny1 = min(f['h'], y1 + KEEP_GAP)
                print(f'   {cid}.{anim}[{i}] {f["w"]}x{f["h"]} -> {nx1 - nx0}x{ny1 - ny0} '
                      f'(kept the largest of {n} blobs, dropped {dropped})')
                if not args.dry:
                    f['x'] += int(nx0); f['y'] += int(ny0)
                    f['w'] = int(nx1 - nx0); f['h'] = int(ny1 - ny0)
                changed += 1

        if changed and not args.dry:
            bak = aj.with_suffix('.json.prewide')
            if not bak.exists():
                shutil.copy2(aj, bak)
            aj.write_text(json.dumps(at, indent=1), encoding='utf-8')
            print(f'{cid}: tightened {changed} frame(s); atlas.json rewritten '
                  f'(original kept as atlas.json.prewide)')
        elif changed:
            print(f'{cid}: {changed} frame(s) would be tightened (dry run)')
        else:
            print(f'{cid}: nothing to tighten')


if __name__ == '__main__':
    main()
