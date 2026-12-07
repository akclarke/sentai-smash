#!/usr/bin/env python3
"""Confirm BoonRed's garage vehicles still resolve after the body re-slice.

The body atlas was rebuilt from 'boonred v2-1.png', but his cars are separate FX sprites in
assets/fx/ and were deliberately left on the original art. This checks every sprite his kit
names still exists on disk and is listed in FX_NAMES, so nothing silently falls back."""
import os
import re
from pathlib import Path

ROOT = Path(__file__).parent
g = (ROOT / 'game.js').read_text(encoding='utf-8')

m = re.search(r"\n  boon: \{(.*?)\n  \},\n", g, re.S)
body = m.group(1) if m else ''
sprites = sorted(set(re.findall(r"sprite:\s*'([^']+)'", body)))

fxm = re.search(r"const FX_NAMES = \[(.*?)\]", g, re.S)
listed = set(re.findall(r"'([^']+)'", fxm.group(1))) if fxm else set()

print(f'BoonRed names {len(sprites)} sprite(s): {", ".join(sprites) or "(none)"}')
bad = 0
for s in sprites:
    p = ROOT / 'assets' / 'fx' / f'{s}.png'
    ok_file = p.exists()
    ok_list = s in listed
    if not (ok_file and ok_list):
        bad += 1
    print(f'   {s:<12} file={"OK" if ok_file else "MISSING"}  '
          f'in FX_NAMES={"yes" if ok_list else "NO"}'
          f'{"  " + str(p.stat().st_size) + "b" if ok_file else ""}')
print('\nall vehicle art intact' if not bad else f'\n{bad} problem(s)')
