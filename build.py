#!/usr/bin/env python3
"""
Rebuild the embedded builds from the editable sources:

  assets/<id>/{atlas.json,sheet.png} + assets/fx/*.png + palettes.json + game.js
      -> atlases.js          (multi-file build: index.html + game.js + atlases.js)
      -> SENTAI-SMASH.html   (the one-file build that runs from anywhere)

Run this after any reslice, palette change, or roster edit. The FX names and the
character list are read straight out of game.js so the two can't drift apart.
"""
import base64
import json
import re
from pathlib import Path

ROOT = Path(__file__).parent

# game.js carries the arrow and middot glyphs the menus draw, and the generated files
# are read back by node and by a browser -- so pin UTF-8 and LF on every side of this
# rather than inheriting the platform's locale codepage and line separator.
RD = dict(encoding='utf-8')
WR = dict(encoding='utf-8', newline='\n')

game = (ROOT / 'game.js').read_text(**RD)

roster = re.search(r"const ROSTER = \[([^\]]+)\]", game).group(1)
roster = [x.strip().strip("'\"") for x in roster.split(',')]
extra_m = re.search(r"const EXTRA_ATLASES = \[([^\]]*)\]", game)
extra = [x.strip().strip("'\"") for x in extra_m.group(1).split(',') if x.strip()] if extra_m else []
fx_m = re.search(r"const FX_NAMES = \[([^\]]+)\]", game, re.S).group(1)
fx_m = re.sub(r"//[^\n]*", "", fx_m)          # the array carries inline comments now
fx_names = [x.strip().strip("'\"") for x in fx_m.split(',') if x.strip()]

def data_uri(p):
    return 'data:image/png;base64,' + base64.b64encode(Path(p).read_bytes()).decode()

atlases = {}
for cid in roster + extra:
    d = ROOT / 'assets' / cid
    atlases[cid] = {'data': json.loads((d / 'atlas.json').read_text(**RD)),
                    'src': data_uri(d / 'sheet.png')}
fx = {n: data_uri(ROOT / 'assets/fx' / f'{n}.png') for n in fx_names}
palettes = json.loads((ROOT / 'palettes.json').read_text(**RD))

# Stage backdrops, produced by slice_stages.py out of the design sheets. Read the names
# from game.js for the same reason the roster and FX lists are read from it: so the two
# cannot drift apart.
stages_m = re.search(r"const STAGE_ART_NAMES = \[([^\]]+)\]", game)
stage_names = [x.strip().strip("'\"") for x in stages_m.group(1).split(',') if x.strip()] if stages_m else []
# A named plate that has not been drawn yet is not an error -- that stage just renders
# procedurally. Warn and carry on rather than breaking the build.
stages = {}
for n in stage_names:
    p = ROOT / 'assets/stages' / f'{n}.png'
    if p.exists():
        stages[n] = data_uri(p)
    else:
        print(f'  ! no plate for stage {n!r} ({p.name}) -- it will draw procedurally')

blob = ('window.EMBEDDED_ATLASES=' + json.dumps(atlases) + ';\n'
        'window.EMBEDDED_FX=' + json.dumps(fx) + ';\n'
        'window.EMBEDDED_STAGES=' + json.dumps(stages) + ';\n'
        'window.EMBEDDED_PALETTES=' + json.dumps(palettes) + ';\n')
(ROOT / 'atlases.js').write_text(blob, **WR)

shell = (ROOT / 'index.html').read_text(**RD)
single = shell.replace('<script src="atlases.js"></script>\n<script src="game.js"></script>',
                       '<script>\n' + blob + '\n</script>\n<script>\n' + game + '\n</script>')
assert single != shell, 'index.html script tags not found -- shell layout changed?'
(ROOT / 'SENTAI-SMASH.html').write_text(single, **WR)

print(f'atlases.js        {len(blob):>9,} bytes  ({len(roster)} fighters, {len(fx_names)} fx, {len(stage_names)} stages)')
print(f'SENTAI-SMASH.html {len(single):>9,} bytes')
print('roster:', ', '.join(roster))
