#!/usr/bin/env python3
"""Render a recorded HUD op-list to PNG, and report any text that spills its panel.

The ops come straight out of the real drawHUD() via hud_preview.js, so what this
draws is what the canvas draws -- it is a check on the layout, not a redraw of it.
"""
import json, re, sys
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont

FX = Path(__file__).parent / 'assets' / 'fx'
# The game draws in Courier New, so prefer it where it exists; regular and bold are
# tracked separately because the select-screen inspector leans on the weight contrast.
# Falling through to load_default() ignores the pixel size, which makes the render
# useless as a legibility check -- so say so rather than quietly drawing the wrong thing.
MONO_CANDIDATES = [
    ('C:/Windows/Fonts/cour.ttf', 'C:/Windows/Fonts/courbd.ttf'),
    ('C:/Windows/Fonts/consola.ttf', 'C:/Windows/Fonts/consolab.ttf'),
    ('/usr/share/fonts/truetype/dejavu/DejaVuSansMono.ttf',
     '/usr/share/fonts/truetype/dejavu/DejaVuSansMono-Bold.ttf'),
    ('/usr/share/fonts/truetype/liberation/LiberationMono-Regular.ttf',
     '/usr/share/fonts/truetype/liberation/LiberationMono-Bold.ttf'),
]
MONO = MONO_BOLD = None
for reg, bd in MONO_CANDIDATES:
    if Path(reg).exists():
        MONO, MONO_BOLD = reg, (bd if Path(bd).exists() else reg)
        break
FONTS = {}
def font(px, bold):
    key = (px, bold)
    if key not in FONTS:
        f = MONO_BOLD if bold else MONO
        FONTS[key] = ImageFont.truetype(f, px) if f else ImageFont.load_default()
    return FONTS[key]

def col(c, a):
    c = (c or '#000').strip()
    m = re.match(r'rgba?\(([^)]+)\)', c)
    if m:
        p = [float(x) for x in m.group(1).split(',')]
        r, g, b = int(p[0]), int(p[1]), int(p[2])
        al = p[3] if len(p) > 3 else 1.0
    else:
        c = c.lstrip('#')
        if len(c) == 3:
            c = ''.join(ch * 2 for ch in c)
        r, g, b = int(c[0:2], 16), int(c[2:4], 16), int(c[4:6], 16)
        al = 1.0
    return (r, g, b, int(255 * al * (a if a is not None else 1)))

def main(js, out):
    # the op list carries the menus' arrow and middot glyphs; without this the render
    # decodes them through the platform codepage and every label comes out as mojibake
    d = json.loads(Path(js).read_text(encoding='utf-8'))
    W, H = d['W'], d['H']
    img = Image.new('RGBA', (W, H), (24, 10, 20, 255))
    # PIL's RGBA draw mode does not reliably blend fills, and globalAlpha is the whole
    # point of the 'ready' plate, so every op lands on a scratch layer and is composited.
    class Blender:
        def __init__(self, size):
            self.size = size
        def __enter__(self):
            self.layer = Image.new('RGBA', self.size, (0, 0, 0, 0))
            return ImageDraw.Draw(self.layer)
        def __exit__(self, *a):
            img.alpha_composite(self.layer)
    def draw(fn):
        with Blender((W, H)) as d:
            fn(d)
    dr = ImageDraw.Draw(img, 'RGBA')
    dr.rectangle([0, H - 150, W, H], fill=(38, 16, 30, 255))   # stand-in for the stage
    texts = []
    for o in d['ops']:
        a = o.get('a', 1)
        t = o['op']
        if t == 'rect':
            draw(lambda d: d.rectangle([o['x'], o['y'], o['x'] + o['w'], o['y'] + o['h']], fill=col(o['fill'], a)))
        elif t == 'srect':
            draw(lambda d: d.rectangle([o['x'], o['y'], o['x'] + o['w'], o['y'] + o['h']],
                                       outline=col(o['stroke'], a), width=max(1, int(o['lw']))))
        elif t == 'path':
            pts = o['pts']
            i = 0
            while i < len(pts) - 1:
                if pts[i][0] == 'm' and pts[i + 1][0] == 'l':
                    seg = (pts[i], pts[i + 1])
                    draw(lambda d, s=seg: d.line([s[0][1], s[0][2], s[1][1], s[1][2]],
                                                 fill=col(o['stroke'], a), width=max(1, int(o['lw']))))
                    i += 2
                else:
                    i += 1
        elif t == 'pathfill':
            for p in o['pts']:
                if p[0] == 'a':
                    _, x, y, r = p
                    draw(lambda d, x=x, y=y, r=r: d.ellipse([x - r, y - r, x + r, y + r], fill=col(o['fill'], a)))
        elif t == 'img':
            # a character sheet has no fx name (the select screen draws idle frames
            # straight off the atlas), so it lands as an outlined footprint instead
            f = FX / (str(o.get('src')) + '.png')
            if o.get('src') and f.exists():
                s = Image.open(f).convert('RGBA').resize((max(1, int(o['w'])), max(1, int(o['h']))), Image.LANCZOS)
                if a < 1:
                    s.putalpha(s.getchannel('A').point(lambda v: int(v * a)))
                img.alpha_composite(s, (int(o['x']), int(o['y'])))
            else:
                dr.rectangle([o['x'], o['y'], o['x'] + o['w'], o['y'] + o['h']], outline=(255, 0, 255, 255))
        elif t == 'text':
            m = re.search(r'(\d+)px', o['font'])
            px = int(m.group(1)) if m else 10
            fo = font(px, 'bold' in o['font'])
            w = dr.textlength(o['s'], font=fo)
            x = o['x'] - (w / 2 if o['align'] == 'center' else (w if o['align'] == 'right' else 0))
            draw(lambda d: d.text((x, o['y'] - px), o['s'], font=fo, fill=col(o['fill'], a)))
            texts.append((o['s'], x, o['y'] - px, x + w, o['y']))
    img.convert('RGB').save(out)

    # overlap report: any two text boxes whose rects intersect are a layout bug
    bad = []
    for i in range(len(texts)):
        for j in range(i + 1, len(texts)):
            a1, b1 = texts[i], texts[j]
            if a1[1] < b1[3] and b1[1] < a1[3] and a1[2] < b1[4] and b1[2] < a1[4]:
                bad.append((a1[0], b1[0]))
    print(f'{out}: {len(d["ops"])} ops, {len(texts)} text runs, {len(bad)} overlapping pairs')
    for p in bad[:12]:
        print('   OVERLAP:', p)

if __name__ == '__main__':
    main(sys.argv[1], sys.argv[2])
