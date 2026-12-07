#!/usr/bin/env python3
"""Which FX sprites does a fighter's kit name, and do they all resolve?

    python check_char_fx.py racer
"""
import re
import sys
from pathlib import Path

ROOT = Path(__file__).parent
g = (ROOT / 'game.js').read_text(encoding='utf-8')
fxm = re.search(r"const FX_NAMES = \[(.*?)\]", g, re.S)
listed = set(re.findall(r"'([^']+)'", fxm.group(1))) if fxm else set()

for cid in sys.argv[1:] or ['racer']:
    m = re.search(r"\n  " + cid + r": \{(.*?)\n  \},\n", g, re.S)
    if not m:
        print(f'{cid}: not found'); continue
    body = m.group(1)
    names = sorted(set(re.findall(r"sprite:\s*'([^']+)'", body))
                   | set(re.findall(r"convoy:\s*\[([^\]]*)\]", body) and
                         re.findall(r"'([^']+)'", ' '.join(re.findall(r"convoy:\s*\[([^\]]*)\]", body)))))
    print(f'=== {cid}: {len(names)} sprite(s) named by the kit')
    for n in names:
        p = ROOT / 'assets' / 'fx' / f'{n}.png'
        print(f'   {n:<12} file={"OK" if p.exists() else "MISSING":<7} '
              f'FX_NAMES={"yes" if n in listed else "NO"}')

    # anything else in FX_NAMES that looks like it belongs to this fighter
    extra = sorted(x for x in listed if x not in names and
                   (x.startswith(cid[:3]) or x in ('gearb1', 'gearb2', 'gearb3', 'gearb4',
                                                   'gflame', 'glines', 'robogear', 'speeder',
                                                   'auto', 'autoshot', 'twin', 'car', 'carb')))
    if extra:
        print(f'   also in FX_NAMES and plausibly his: {", ".join(extra)}')
