#!/usr/bin/env python3
"""Drop the broken sliver frames the audit flagged. Run after any full re-slice."""
import json
for cid, anim, idx, note in [('mega', 'walk', 4, '32px sliver'),
                             ('time', 'hurt', 1, '12x19 fragment'),
                             ('racer', 'heavy', 4, '26px sliver')]:
    p = f'assets/{cid}/atlas.json'
    a = json.load(open(p))
    fr = a['anims'][anim]
    if idx < len(fr) and fr[idx]['w'] < 20 or (cid == 'mega' and idx < len(fr) and fr[idx]['w'] < 22):
        d = fr.pop(idx)
        json.dump(a, open(p, 'w'), indent=1)
        print(f'{cid}.{anim}[{idx}] pruned ({d["w"]}x{d["h"]}, {note})')
    else:
        print(f'{cid}.{anim}[{idx}] skipped (already pruned or shape changed)')
