#!/usr/bin/env python3
"""
Generate painted plates for SKY CARRIER and MAGMA CORE, so they match the look of the three
stages cut from the design sheets instead of drawing themselves procedurally.

Both stages already play without this. Running it is a visual upgrade, not a dependency --
game.js falls back to the procedural background whenever a plate is missing.

Needs a key for one of the two backends:

  RetroDiffusion (pixel art native, recommended)
      set RD_API_KEY=rdpk-...
      python gen_stage_art.py --backend rd

  Gemini (Nano Banana Pro)
      pip install google-genai
      set GEMINI_API_KEY=...
      python gen_stage_art.py --backend gemini

Then add the two names to STAGE_ART_NAMES in game.js and run build.py.

The prompts below deliberately describe a WIDE SIDE-ON STAGE with the playable decks at
specific heights, because the collision boxes are already fixed -- see PLATE_NOTES for the
canvas coordinates each plate has to register against.
"""
import argparse
import base64
import os
import sys
from pathlib import Path

ROOT = Path(__file__).parent
OUT = ROOT / 'assets' / 'stages'

STYLE = ('16-bit SNES-era pixel art game stage background, side-on 2D fighting game arena, '
         'wide cinematic composition, strong rim lighting, high contrast, detailed but readable '
         'at small size, no characters, no text, no UI, no watermark')

STAGES = {
    'sky_carrier': dict(
        size=(1536, 620),
        prompt=(
            'the flight deck of a colossal flying aircraft carrier seen from the side at sunset, '
            'long flat runway deck running the full width, a tall island superstructure with '
            'radar masts on the right, a catapult gantry on the left, glowing blue lift-fan '
            'engines beneath the hull, banks of orange and purple clouds far below, a low sun '
            'on the horizon, red and gold heraldic banners, ' + STYLE),
    ),
    'magma_core': dict(
        size=(1536, 620),
        prompt=(
            'a vast underground volcanic reactor chamber seen from the side, a wide rock shelf '
            'in the middle over an open lava lake, steel catwalks with railings on the left and '
            'right at a higher level, a huge glowing rotating reactor ring behind the centre, '
            'stalactites and hanging industrial machinery, orange light cast upward onto dark '
            'basalt walls, embers in the air, ' + STYLE),
    ),
}

# What each plate has to line up with once game.js scales it to 1280 wide and slides it down
# by the stage's ART dy. Kept here so a regenerated plate can be checked against the real
# collision boxes with preview_stages.py rather than by eye.
PLATE_NOTES = {
    'sky_carrier': 'deck surface must land at canvas y=545; gantry y=410, island deck y=400, mast y=275 (dy=96)',
    'magma_core': 'shelf surface at canvas y=540; catwalks y=430, core gantry y=290, lava below y=640 (dy=60)',
}


def gen_rd(name, cfg, key):
    import json
    import urllib.request
    w, h = cfg['size']
    body = json.dumps({
        'prompt': cfg['prompt'], 'prompt_style': 'rd_pro__default',
        'width': w, 'height': h, 'num_images': 1, 'tile_x': False,
    }).encode()
    req = urllib.request.Request(
        'https://api.retrodiffusion.ai/v1/inferences', data=body,
        headers={'Content-Type': 'application/json', 'X-RD-Token': key})
    with urllib.request.urlopen(req, timeout=300) as r:
        data = json.loads(r.read())
    b64 = (data.get('base64_images') or [None])[0]
    if not b64:
        raise RuntimeError(f'no image returned for {name}: {str(data)[:400]}')
    return base64.b64decode(b64)


def gen_gemini(name, cfg, key):
    from google import genai
    from google.genai import types
    import io
    client = genai.Client(api_key=key)
    resp = client.models.generate_content(
        model='gemini-3-pro-image-preview',
        contents=[cfg['prompt']],
        config=types.GenerateContentConfig(
            response_modalities=['TEXT', 'IMAGE'],
            image_config=types.ImageConfig(aspect_ratio='21:9', image_size='2K')))
    for part in resp.parts:
        if getattr(part, 'inline_data', None):
            buf = io.BytesIO()
            part.as_image().save(buf, format='PNG')
            return buf.getvalue()
    raise RuntimeError(f'no image returned for {name}')


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--backend', choices=['rd', 'gemini'], default='rd')
    ap.add_argument('--only', help='generate just this stage')
    args = ap.parse_args()

    env = 'RD_API_KEY' if args.backend == 'rd' else 'GEMINI_API_KEY'
    key = os.environ.get(env)
    if not key:
        sys.exit(f'{env} is not set -- see the docstring at the top of this file.')

    OUT.mkdir(parents=True, exist_ok=True)
    gen = gen_rd if args.backend == 'rd' else gen_gemini
    for name, cfg in STAGES.items():
        if args.only and name != args.only:
            continue
        print(f'generating {name} via {args.backend} ...')
        png = gen(name, cfg, key)
        dest = OUT / f'{name}.png'
        dest.write_bytes(png)
        print(f'  wrote {dest.name}  {len(png):,} bytes')
        print(f'  registration: {PLATE_NOTES[name]}')

    print('\nnext:')
    print("  1. add the generated names to STAGE_ART_NAMES in game.js")
    print('  2. python preview_stages.py   # check the decks line up with the collision boxes')
    print('  3. python build.py')


if __name__ == '__main__':
    main()
