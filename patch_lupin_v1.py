#!/usr/bin/env python3
"""Re-point LupinRed's kit at the v1 sheet (lupin-red-1.png).

What changed and why:
  * the up special is row 11's CYCLONE RISE, not a Replica Flash -- this sheet
    never drew the clone, so the move is renamed and its anim key with it.
  * the rise and the spin both carry their own effect art inside the character
    frames, so both arcfx overlays come off. Leaving them on drew a second
    cyclone (with a second Lupin inside it) over the first.
  * R-SHIFT is THIEF DASH, row 13. There is no Magic Hand Mode on this sheet and
    lupin-red.png's claw is 78px against this sheet's 62 -- rescaling would have
    destroyed the pixel grid, so the dash is the honest choice.
  * recovery FX moves off the cyclone crop (which has Lupin baked into it) and
    onto the isolated muzzle burst.
"""
from pathlib import Path
g = Path('game.js'); s = g.read_text()
if "'CYCLONE RISE'" in s: raise SystemExit('already patched')
def sub(old, new):
    global s
    assert old in s, 'anchor missing: ' + old[:150]
    s = s.replace(old, new, 1)

sub("""    upspec: { name:'REPLICA FLASH', cool:70, st:7, ac:15, rc:11, anim:'replica',
              dmg:10, base:7.5, scale:0.12, ang:82, box:[4,-50,58,70], around:true,
              arcfx:{ frames:['lupclone1','lupclone2','lupclone3'], sc:1.0, step:4 } },""",
"""    upspec: { name:'CYCLONE RISE', cool:70, st:7, ac:15, rc:11, anim:'rise',
              dmg:10, base:7.5, scale:0.12, ang:82, box:[4,-50,58,70], around:true },""")

sub("""    downspec:{ name:'CYCLONE BOOST', cool:85, melee:true, st:8, ac:14, rc:16, anim:'cyclone',
               dmg:3, base:2.5, scale:0.03, ang:80, box:[-46,-34,92,74], around:true,
               rehit:5, fin:{ dmg:7, base:8, ang:78 },
               arcfx:{ frames:['lupcyc1','lupcyc2','lupcyc3'], sc:1.15, step:4 } },""",
"""    downspec:{ name:'CYCLONE BOOST', cool:85, melee:true, st:8, ac:14, rc:16, anim:'cyclone',
               dmg:3, base:2.5, scale:0.03, ang:80, box:[-46,-34,92,74], around:true,
               rehit:5, fin:{ dmg:7, base:8, ang:78 } },""")

sub("""    // R-SHIFT: MAGIC HAND MODE -- the grip reverses so the pommel claw leads. Longest
    // physical reach he has; the flip is the tell, and the whiff is the counterplay.
    mechmove:{ st:7, ac:6, rc:18, dmg:6, base:5, scale:0.06, ang:30, box:[38,-10,108,38], anim:'grab' },""",
"""    // R-SHIFT: THIEF DASH -- he closes the gap and reads them on the way in. The v1
    // sheet has no Magic Hand Mode, and this is the row it drew for the beat instead.
    mechmove:{ st:6, ac:6, rc:16, dmg:6, base:5, scale:0.06, ang:30, box:[34,-10,96,38],
               anim:'grab', lunge:5 },""")

sub("    recovery:{ dmg:7, base:6, scale:0.08, ang:82, vy:-15, vx:2.7, sprite:'lupcyc1' },",
    "    recovery:{ dmg:7, base:6, scale:0.08, ang:82, vy:-15, vx:2.7, sprite:'lupshot' },")

sub("    special2: { name:'CYCLONE BOOST', cool:85, melee:true },\n    recovery:{ dmg:7,",
    "    special2: { name:'CYCLONE BOOST', cool:85, melee:true },\n    recovery:{ dmg:7,")

# FX_NAMES: the v1 sheet has no boost-slot pip art; it does have an isolated muzzle burst
sub("""                  'lupsword', 'lupchanger', 'lupbow', 'lupshield', 'lupblade', 'lupmagnum',
                  'lupslot0', 'lupslot1', 'lupslot2',                              // Kaitou Boost pips""",
"""                  'lupsword', 'lupchanger', 'lupbow', 'lupshield', 'lupblade', 'lupmagnum',
                  'lupshot',                                                       // Lupin Sword gun-mode muzzle""")

# the mechanic copy follows the move
sub("R-SHIFT is the Magic Hand claw, and its Insight read hands a slot back on the next hit.",
    "R-SHIFT is the Thief Dash, and the Insight read it opens hands a slot back on the next hit.")

g.write_text(s)
print('lupin kit re-pointed at the v1 sheet')
