#!/usr/bin/env python3
"""Print the lines of a fighter's CHARS block that reference effect art, so every sprite a
move can draw is visible -- `sprite:`, `frames:[...]`, `arcfx`, `head`, and so on. The
earlier checker only looked at `sprite:` and missed whole moves.

    python dump_kit.py boukenred deka
"""
import re
import sys
from pathlib import Path

ROOT = Path(__file__).parent
g = (ROOT / 'game.js').read_text(encoding='utf-8')
FX = ROOT / 'assets' / 'fx'

for cid in sys.argv[1:]:
    m = re.search(r"\n  " + cid + r": \{(.*?)\n  \},\n", g, re.S)
    if not m:
        print(f'{cid}: not found'); continue
    body = m.group(1)
    print(f'=== {cid}')
    names = set()
    for line in body.split('\n'):
        if re.search(r"sprite:|frames:|arcfx|head:|shot:|proj", line):
            print('   ' + line.strip()[:160])
            names |= set(re.findall(r"'([a-z0-9_]+)'", line))
    print(f'\n   referenced art, existence check:')
    for n in sorted(names):
        p = FX / f'{n}.png'
        if p.exists():
            print(f'      {n:<16} OK')
        elif len(n) > 3 and not n.isupper():
            print(f'      {n:<16} <-- no assets/fx/{n}.png')
    print()
