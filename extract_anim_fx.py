#!/usr/bin/env python3
"""Lift effect cells out of pose animations and into the FX system.

Some rows on these sheets draw the attack and its effect as separate cells. The slicer
had no way to tell them apart, so a projectile orb or a slash arc ended up as "frame 2"
of a pose animation -- the fighter's body vanishes for a frame and an orb is drawn at his
anchor instead. Others landed in effect-only animation keys (`crushe`, `impacte`, `crash`
on ShiShiRed) that the engine never asks for at all, so the art is simply dead.

Both belong on the attack's hitbox arc. The engine already has that: `def.arcfx =
{frames:[...], sc, step}` is animated across the hitbox during active frames by
drawArcOverlay(), which is how GekiViolet's finisher already works.

This does the mechanical half:
  * finds cells with no body-shaped mass, measured against the fighter's own idle
  * writes each as assets/fx/<cid><anim><i>.png, tight-trimmed
  * removes them from LIVE animations (ones the engine actually requests)
  * prints the FX_NAMES entries and the arcfx snippet to paste into game.js

It will not empty an animation, and it will not touch a frame that contains a body.
Dead effect-only keys are left in the atlas -- nothing draws them, and deleting keys is
a separate decision.

  extract_anim_fx.py shishi            # dry run
  extract_anim_fx.py shishi --apply
"""
import argparse
import json
import re
import shutil
from pathlib import Path

import numpy as np
from PIL import Image

ROOT = Path(__file__).parent
ALPHA = 16
# A body is not just 'tall enough'. A landing squat is 46x53 against an 82px idle -- 63%
# of the height -- and a height-only test called it an effect and would have deleted the
# pose. What separates them is WIDTH: the squat is as wide as the fighter, a falling orb
# trail is 19px. Both tests have to pass.
POSE_H = 0.55       # share of idle height
POSE_W = 0.30       # ...and of idle width, measured together
MIN_PX = 40         # ignore specks

# Locomotion and reaction poses are squashed, stretched and prone by design. Nothing is
# ever pulled out of these, whatever the measurements say -- the cost of a false positive
# here is a deleted pose, and the upside is nil because effects do not live in them.
NEVER_PULL = {'idle', 'walk', 'run', 'jump', 'jumpstart', 'jumpapex', 'jumpfall',
              'landing', 'crouch', 'crouchatk', 'downed', 'getup', 'block', 'hurt',
              'hurtheavy', 'taunt', 'dash', 'turn', 'shield'}


def live_anims(cid):
    """Animation keys the engine actually asks this fighter for."""
    s = (ROOT / 'game.js').read_text(encoding='utf-8')
    st = s.index('\n  ' + cid + ': {')
    body = s[st:s.index('\n  },\n', st)]
    return set(re.findall(r"anim:'([A-Za-z0-9_]+)'", body))


CORE = {'idle', 'walk', 'run', 'jump', 'jumpstart', 'jumpapex', 'jumpfall',
        'landing', 'hurt', 'hurtheavy', 'block', 'taunt', 'downed', 'getup', 'crouch'}


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('cid')
    ap.add_argument('--apply', action='store_true')
    a = ap.parse_args()

    d = ROOT / 'assets' / a.cid
    at = json.loads((d / 'atlas.json').read_text(encoding='utf-8'))
    sheet = Image.open(d / 'sheet.png').convert('RGBA')
    ink = np.array(sheet)[:, :, 3] > ALPHA

    hs, ws = [], []
    for f in at['anims'].get('idle') or []:
        s = ink[f['y']:f['y'] + f['h'], f['x']:f['x'] + f['w']]
        ys = np.where(s.any(axis=1))[0]
        xs = np.where(s.any(axis=0))[0]
        if len(ys):
            hs.append(int(ys.max() - ys.min() + 1))
            ws.append(int(xs.max() - xs.min() + 1))
    ref = float(np.median(hs)) if hs else 0.0
    refw = float(np.median(ws)) if ws else 0.0
    if not ref:
        print('no idle to measure against; refusing to guess')
        return

    live = live_anims(a.cid) | CORE
    print(f'{a.cid}: idle height {ref:.0f}px, {len(live & set(at["anims"]))} live animations')

    pulls, keeps = [], {}
    for anim, frames in at['anims'].items():
        out, removed = [], []
        for i, f in enumerate(frames):
            s = ink[f['y']:f['y'] + f['h'], f['x']:f['x'] + f['w']]
            if s.sum() < MIN_PX:
                out.append(f)
                continue
            ys = np.where(s.any(axis=1))[0]
            xs = np.where(s.any(axis=0))[0]
            bh = int(ys.max() - ys.min() + 1)
            bw = int(xs.max() - xs.min() + 1)
            is_body = bh >= ref * POSE_H and bw >= refw * POSE_W
            if is_body or anim in NEVER_PULL:
                out.append(f)                      # a body, or a pose kind we never touch
            else:
                removed.append((i, f, bh, bw))
        if removed:
            for i, f, bh, bw in removed:
                pulls.append({'anim': anim, 'i': i, 'rect': f, 'bh': bh, 'bw': bw,
                              'live': anim in live})
            if anim in live and out:
                keeps[anim] = out                  # only rewrite animations that play
    if not pulls:
        print('  no effect-only cells found')
        return

    print(f'\n  {"cell":<20}{"rect":>10}{"ink wxh":>10}   status')
    names = []
    for p in pulls:
        f = p['rect']
        nm = f'{a.cid}{p["anim"]}{p["i"]}'
        names.append(nm)
        state = ('pulled from a live animation' if p['live']
                 else 'effect-only key (nothing drew it)')
        print(f'  {p["anim"]}[{p["i"]}]{"":<8}{f["w"]}x{f["h"]:<6}{p["bw"]}x{p["bh"]:<4}   {state}')

    print('\n  animations that would change:')
    for k, v in keeps.items():
        print(f'    {k}: {len(at["anims"][k])} -> {len(v)} frames')
    if not keeps:
        print('    (none -- every effect cell is in a key the engine never requests)')

    if not a.apply:
        print('\ndry run. re-run with --apply to write.')
        return

    fxdir = ROOT / 'assets' / 'fx'
    written = []
    for p, nm in zip(pulls, names):
        f = p['rect']
        crop = sheet.crop((f['x'], f['y'], f['x'] + f['w'], f['y'] + f['h']))
        bbox = crop.getbbox()
        if bbox:
            crop = crop.crop(bbox)
        crop.save(fxdir / f'{nm}.png')
        written.append((nm, crop.width, crop.height))

    bak = d / 'atlas.json.bak'
    if not bak.exists():
        shutil.copy(d / 'atlas.json', bak)
    for k, v in keeps.items():
        at['anims'][k] = v
    (d / 'atlas.json').write_text(json.dumps(at), encoding='utf-8')

    print(f'\nwrote {len(written)} fx sprites to assets/fx/')
    print(f'rewrote {len(keeps)} animation(s) in {d/"atlas.json"} (backup: {bak.name})')
    print('\n--- add to FX_NAMES in game.js ---')
    print('  ' + ', '.join(f"'{n}'" for n, _, _ in written) + ',')
    by_anim = {}
    for p, nm in zip(pulls, names):
        by_anim.setdefault(p['anim'], []).append(nm)
    print('\n--- arcfx to attach to the matching attack def ---')
    for anim, ns in by_anim.items():
        frames = ', '.join(f"'{n}'" for n in ns)
        print(f"  // was {anim}: arcfx: {{ frames:[{frames}], sc:1.0, step:3 }},")


if __name__ == '__main__':
    main()
