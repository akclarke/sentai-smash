"""Contact sheet for a built atlas: every animation, drawn at the scale and anchor
the engine will use, on a floor line, so anchoring and sizing can be eyeballed."""
import json
import sys
from pathlib import Path
from PIL import Image, ImageDraw

SCRATCH = (r"C:\Users\mega_\AppData\Local\Temp\claude"
           r"\C--Users-mega--Documents-toku\dafff70e-e4c6-4e8e-ba7d-fd9d6cda9e45\scratchpad")
ROOT = Path(__file__).parent

def preview(cid, out):
    d = json.loads((ROOT / 'assets' / cid / 'atlas.json').read_text(encoding='utf-8'))
    sheet = Image.open(ROOT / 'assets' / cid / 'sheet.png').convert('RGBA')
    names = sorted(d['anims'])
    cw, rh, lab = 120, 130, 74
    cols = max(len(v) for v in d['anims'].values())
    m = Image.new('RGBA', (lab + cw * cols, rh * len(names)), (22, 24, 32, 255))
    dr = ImageDraw.Draw(m)
    for r, nm in enumerate(names):
        y = r * rh
        floor = y + rh - 12
        dr.line([(0, floor), (m.width, floor)], fill=(58, 64, 84))
        dr.text((4, y + rh // 2 - 4), nm, fill=(255, 200, 110))
        s = d['scale'] * d.get('animScale', {}).get(nm, 1)      # what the engine uses
        for i, f in enumerate(d['anims'][nm]):
            im = sheet.crop((f['x'], f['y'], f['x'] + f['w'], f['y'] + f['h']))
            im = im.resize((max(1, round(f['w'] * s)), max(1, round(f['h'] * s))), Image.NEAREST)
            cx = lab + i * cw + cw // 2
            m.paste(im, (int(cx - im.width * f['ax']), floor - im.height), im)
            dr.line([(cx, floor), (cx, floor + 6)], fill=(255, 80, 80))
    m.save(f'{SCRATCH}\\{out}.png')
    print(out, m.size, cid, 'scale', s)

if __name__ == '__main__':
    for cid in sys.argv[1:]:
        preview(cid, 'prev_' + cid)
