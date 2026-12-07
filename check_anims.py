#!/usr/bin/env python3
"""Which animation names does the engine actually ask each fighter for, and which of those
does their current atlas provide? Anything the engine names but the atlas lacks falls back
to 'idle' at runtime -- so a re-slice has to cover this list, not just the standard rows."""
import json
import re
import sys
from pathlib import Path

ROOT = Path(__file__).parent
game = (ROOT / 'game.js').read_text(encoding='utf-8')

for cid in (sys.argv[1:] or ['mega', 'time', 'geki', 'racer', 'fivered']):
    m = re.search(r'\n  ' + cid + r': \{(.*?)\n  \},\n', game, re.S)
    if not m:
        print(f'{cid}: not found in CHARS'); continue
    body = m.group(1)
    wanted = sorted(set(re.findall(r"anim:\s*'([^']+)'", body)))
    mech = re.search(r"mech:\s*'([^']+)'", body)
    at = json.loads((ROOT / 'assets' / cid / 'atlas.json').read_text(encoding='utf-8'))
    have = set(at['anims'])
    missing = [a for a in wanted if a not in have]
    print(f'=== {cid}  (mech: {mech.group(1) if mech else "none"}, atlas.scale {at.get("scale")})')
    print(f'    engine asks for : {", ".join(wanted)}')
    print(f'    atlas provides  : {", ".join(sorted(have))}')
    print(f'    MISSING         : {", ".join(missing) if missing else "(none)"}')
    print()
