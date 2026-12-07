#!/usr/bin/env python3
"""LupinRed's seizing strike becomes the Thief Dash.

R-SHIFT was the Magic Hand claw (sheet A row 10), with the dash only playing as
the follow-through once the claw connected. It is the dash itself now -- sheet
lupin-red-1.png row 14 -- so the move and its payoff are one continuous motion
instead of a grab that turns into a run.
"""
from pathlib import Path
g = Path('game.js'); s = g.read_text()
if "'THIEF DASH'" in s: raise SystemExit('already patched')
def sub(old, new):
    global s
    assert old in s, 'anchor missing: ' + old[:160]
    s = s.replace(old, new, 1)

sub("""    // R-SHIFT -- MAGIC HAND MODE. The claw leads on a reversed grip; land it and
    // def.steal fires the Thief Dash, the mark and the robbery in one beat.
    mechmove:{ st:7, ac:6, rc:20, dmg:6, base:4, scale:0.05, ang:20, box:[40,-10,116,38],
               anim:'grab', steal:true },""",
"""    // R-SHIFT -- THIEF DASH, the seizing strike. He closes the gap low and fast and
    // takes it on the way through; def.steal fires the mark and the robbery on
    // contact. Short startup and a long lunge, because the dash IS the commitment
    // -- whiffing it puts him the far side of you with recovery to sit through.
    mechmove:{ name:'THIEF DASH', st:5, ac:8, rc:18, dmg:6, base:4, scale:0.05, ang:20,
               box:[26,-8,104,40], anim:'dash', steal:true, lunge:7 },""")

sub("R-SHIFT throws the Magic Hand: land it and he dashes through you, marks you with the Lupinranger V, empties your mechanic and banks two slots off it.",
    "R-SHIFT is the Thief Dash: he closes low and fast, and anyone he goes through wears the Lupinranger V \\u2014 their mechanic empties, their own R-SHIFT dies for seven seconds, and he banks two slots off it.")

# the flash icon was the VS Changer device; the V mark is what the dash leaves behind
sub("    m.flash = { sprite: 'lupsword', t: 26, total: 26 };\n    ringFx(p.x, p.y - p.h / 2, '#ff40a0', 24, 2.6, 18, 3);",
    "    m.flash = { sprite: 'lupmark', t: 26, total: 26 };\n    ringFx(p.x, p.y - p.h / 2, '#ff40a0', 24, 2.6, 18, 3);")

# he is already dashing when it lands, so the steal keeps his momentum instead of
# restarting the animation from frame zero
sub("""  p.atk = null; p.summon = null;
  p.anim = 'dash'; p.animT = 0;
  p.vx = p.facing * 13; p.vy = -2;""",
"""  p.atk = null; p.summon = null;
  if (p.anim !== 'dash') { p.anim = 'dash'; p.animT = 0; }
  p.vx = p.facing * 13; p.vy = -2;""")

g.write_text(s)
print('seizing strike is now the Thief Dash')
