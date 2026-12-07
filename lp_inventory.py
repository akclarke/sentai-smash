"""Labelled, segmented contact sheet for a reference sheet -- one row per sheet row,
each pose numbered, so rows can be picked by eye."""
import sys
from PIL import Image, ImageDraw
import lp_seg

NAMES = {
 'five_0': None, 'five_1': None, 'five_2': None, 'five_3': None,
 'lupin_b': ['0 IDLE & MOVEMENT','1 LIGHT ATTACKS','2 HEAVY ATTACKS','3 JUMP & AERIALS',
             '4 GUARD & DODGE','5 THROW & GRAB','6 VS CHANGER','7 MAGIC ARROW',
             '8 SCISSOR SHIELD / BOOMERANG','9 LUPIN SWORD (SWORD MODE)',
             '10 LUPIN SWORD (MAGIC HAND)','11 FINISHERS & EXTRAS'],
 'lupin_c': ['0 IDLE','1 WALK','2 RUN','3 JUMP / AIR ACTIONS','4 NORMAL ATTACKS',
             '5 SWORD MODE (MELEE)','6 GUN MODE (RANGED)','7 VS CHANGER','8 MAGIC ARROW',
             '9 SCISSOR SHIELD (DEFENSE)','10 BLADE BOOMERANG','11 UP SPECIAL (CYCLONE)',
             '12 CYCLONE SPIN','13 DOWN SPECIAL (THIEF DASH)','14 HURT / HITSTUN'],
}
name = sys.argv[1]; Z = int(sys.argv[2]) if len(sys.argv) > 2 else 2
LAB = 300
labels = NAMES.get(name) or ['row %d' % i for i in range(len(lp_seg.sheet(name)[2]))]
blocks = []
for r in range(len(labels)):
    ims = [lp_seg.cell(name, r, i) for i in range(lp_seg.count(name, r))]
    ims = [im for im in ims if im]
    h = max([i.height for i in ims] + [12])
    W = LAB + sum(i.width * Z + 16 for i in ims) + 12
    b = Image.new('RGBA', (W, h * Z + 26), (20, 20, 26, 255)); d = ImageDraw.Draw(b)
    d.text((6, h * Z // 2), labels[r], fill=(255, 214, 120, 255))
    x = LAB
    for i, im in enumerate(ims):
        d.text((x, 4), str(i), fill=(120, 200, 255, 255))
        s = im.resize((im.width * Z, im.height * Z), Image.NEAREST)
        b.paste(s, (x, 22 + (h - im.height) * Z), s); x += im.width * Z + 16
    blocks.append(b)
W = max(b.width for b in blocks); H = sum(b.height + 5 for b in blocks)
o = Image.new('RGB', (W, H), (20, 20, 26)); y = 0
for b in blocks: o.paste(b, (0, y)); y += b.height + 5
out = '/sessions/adoring-peaceful-maxwell/mnt/outputs/inv_%s.png' % name
o.save(out); print(out, o.size)
