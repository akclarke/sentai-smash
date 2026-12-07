#!/usr/bin/env python3
"""
Drop animations whose source art is corrupt, so the engine falls back to a good one.

These are not slicing mistakes -- the pixels on the sheet are shredded, and no box can
recover a figure that was never drawn. game.js already degrades gracefully for the movement
animations:

    p.anim = (an.run && an.run.length && fast) ? 'run' : 'walk'

so deleting a broken `run` makes that fighter use its (intact) walk cycle at speed, which
looks far better than the confetti it was showing. Attack animations are NOT safe to drop
the same way -- a missing one falls through to drawPlaceholder and renders a coloured box --
so only movement animations with a real fallback are listed here.

    python fix_broken_anims.py            # report only
    python fix_broken_anims.py --apply
"""
import json
import shutil
import sys
from pathlib import Path

ROOT = Path(__file__).parent
APPLY = '--apply' in sys.argv

# fighter -> [animations to drop], with the reason. Verified by eye on a contact sheet
# rendered over a bright background (diag_contact.py), not by a heuristic -- two different
# automated "is it shredded" metrics both got this wrong, flagging detached swords as damage
# and missing ryusoul's run entirely.
BROKEN = {
    'ryusoul': [('run', 'sheet row 3 is shredded; walk cycle is intact')],
}

for cid, anims in BROKEN.items():
    ajson = ROOT / 'assets' / cid / 'atlas.json'
    if not ajson.exists():
        print(f'!! no atlas for {cid}')
        continue
    data = json.loads(ajson.read_text(encoding='utf-8'))
    hit = []
    for anim, why in anims:
        if anim in data.get('anims', {}):
            hit.append((anim, len(data['anims'][anim]), why))
            if APPLY:
                del data['anims'][anim]
    for anim, n, why in hit:
        print(f'{cid:<10} drop {anim:<8} ({n} frames) -- {why}')
    if APPLY and hit:
        bak = ajson.with_suffix('.json.bak_broken')
        if not bak.exists():
            shutil.copy2(ajson, bak)
        ajson.write_text(json.dumps(data), encoding='utf-8')

print('\n' + ('written' if APPLY else 'dry run -- re-run with --apply'))
