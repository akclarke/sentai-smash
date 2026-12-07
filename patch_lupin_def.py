#!/usr/bin/env python3
"""Rewrite the LupinRed move defs for the two-v1-sheet build."""
from pathlib import Path
import re
g = Path('game.js'); s = g.read_text()
if "'DIAL FIGHTER'" in s: raise SystemExit('already patched')

NEW = r"""    light:  { st:4, ac:3, rc:6, dmg:4, base:3.5, scale:0.06, ang:33, box:[36,-8,54,36], anim:'light1' },
    // NEUTRAL HEAVY -- Lupin Sword in Gun Mode, and the Red Dial Fighter is what
    // comes out of it. A heavy that carries a projectile is new; the spawn check
    // now allows it, and only a heavy with def.proj fires anything.
    heavy:  { st:12, ac:5, rc:17, dmg:9, base:6, scale:0.11, ang:38, box:[46,-12,72,42], anim:'heavy',
              sprite:'lupplane1', sc:1.0,
              proj:{ sprite:'lupplane1', frames:['lupplane1','lupplane2','lupplane3'], fstep:4,
                     sc:1.0, dmg:10, base:6.5, scale:0.10, ang:22, pv:13, plife:88,
                     gravity:0, spawnAt:0 } },
    combo: [
      { st:3, ac:3, rc:6,  dmg:3.5, base:3,   scale:0.05, ang:28, box:[36,-8,52,36],  anim:'light1', chain:15 },
      { st:3, ac:4, rc:7,  dmg:4.5, base:3.5, scale:0.05, ang:34, box:[40,-10,58,40], anim:'light2', chain:15, lunge:2 },
      { st:4, ac:5, rc:13, dmg:7.5, base:6.5, scale:0.12, ang:42, box:[42,-12,76,46], anim:'light3', lunge:3 },
    ],
    // DOWN HEAVY -- Sword Mode, double-ended, hits both sides, long and low
    crouchatk:{ st:6, ac:7, rc:13, dmg:9, base:6.5, scale:0.11, ang:22, box:[-52,-4,104,30], anim:'slash', around:true },
    airs: {
      n:{ st:4, ac:6, rc:8,  dmg:6,  base:5,   scale:0.07, ang:40,  box:[28,-12,58,44], anim:'nair' },
      f:{ st:5, ac:5, rc:9,  dmg:8,  base:7,   scale:0.10, ang:40,  box:[38,-14,64,48], anim:'fair' },
      b:{ st:5, ac:5, rc:9,  dmg:8,  base:7,   scale:0.10, ang:40,  box:[-32,-12,56,44], anim:'bair' },
      u:{ st:5, ac:6, rc:9,  dmg:8,  base:6.5, scale:0.10, ang:80,  box:[6,-50,58,56],  anim:'uair' },
      d:{ st:7, ac:6, rc:11, dmg:9,  base:6,   scale:0.10, ang:-68, box:[14,6,54,52],   anim:'dair' },
    },
    // X -- SCISSORS BOOST: the Blade Boomerang goes out and comes home, two hits
    neutral:{ name:'SCISSORS BOOST', cool:60, sprite:'lupboom1', sc:1.0, st:10, ac:5, rc:16, anim:'scissors',
              proj:{ sprite:'lupboom1', frames:['lupboom1','lupboom2','lupboom3','lupboom4'], fstep:3,
                     sc:1.0, dmg:8, base:5.5, scale:0.08, ang:24, pv:12, plife:64,
                     gravity:0, spawnAt:0, spin:true, role:'ret', retAt:20 } },
    side: { name:'MAGIC ARROW BOOST', cool:80, sprite:'luparrow', sc:1.1, st:14, ac:5, rc:18, anim:'arrow',
            proj:{ sprite:'luparrow', frames:['luparrow','luparrow2','luparrow3'], fstep:4,
                   sc:1.1, dmg:11, base:7, scale:0.11, ang:20, pv:15, plife:90,
                   gravity:0, spawnAt:0, pierce:true } },
    // UP+X -- the recovery, and the only cyclone he can throw off the ground
    upspec: { name:'CYCLONE BOOST', cool:70, st:7, ac:15, rc:11, anim:'cyclone',
              dmg:10, base:7.5, scale:0.12, ang:82, box:[4,-50,58,70], around:true },
    // DOWN+X grounded -- CYCLONE RISE, a planted anti-air column. Ground only.
    downspec:{ name:'CYCLONE RISE', cool:85, melee:true, groundOnly:true,
               st:8, ac:14, rc:16, anim:'rise',
               dmg:3, base:2.5, scale:0.03, ang:84, box:[-24,-58,72,96], around:true,
               rehit:5, fin:{ dmg:8, base:9, ang:82 } },
    // DOWN+X airborne -- the spin, falling
    downAir: { name:'CYCLONE BOOST', cool:80, melee:true, airOnly:true,
               st:6, ac:14, rc:14, anim:'cyclone',
               dmg:3, base:2.5, scale:0.03, ang:76, box:[-46,-30,92,68], around:true,
               rehit:5, fin:{ dmg:7, base:8, ang:72 } },
    // R-SHIFT -- MAGIC HAND MODE. The claw leads on a reversed grip; land it and
    // def.steal fires the Thief Dash, the mark and the robbery in one beat.
    mechmove:{ st:7, ac:6, rc:20, dmg:6, base:4, scale:0.05, ang:20, box:[40,-10,116,38],
               anim:'grab', steal:true },
    // BACK+X -- ITADAKI DO-DO-DO STRIKE: the gun-mode shoot frames, one committed arrow
    strike: { name:'ITADAKI DO-DO-DO STRIKE', icon:'lupmark', cool:150,
              sprite:'luparrow', sc:1.6, st:20, ac:7, rc:26, anim:'itadaki',
              proj:{ sprite:'luparrow', frames:['luparrow','luparrow2','luparrow3'], fstep:3,
                     sc:1.9, dmg:30, base:17, scale:0.30, ang:42,
                     pv:17, plife:115, gravity:0, spawnAt:0, pierce:true } },
    special:  { name:'SCISSORS BOOST', cool:60 },
    special2: { name:'CYCLONE RISE', cool:85, melee:true },
    recovery:{ dmg:7, base:6, scale:0.08, ang:82, vy:-15, vx:2.7, sprite:'lupshot' },
"""

start = s.index("    light:  { st:4, ac:3, rc:6, dmg:4, base:3.5, scale:0.06, ang:33, box:[36,-8,54,36], anim:'light1' },",
                s.index('  lupin: {'))
end = s.index("  },\n  // ---- PATREN 1GOU", start)
s = s[:start] + NEW + s[end:]

# the HUD's not-full icon was the VS Changer device; the full icon is the V mark now
s = s.replace("icon: full ? (kai ? 'lupmagnum' : 'patbadge') : (kai ? 'lupchanger' : 'patchanger'),",
              "icon: full ? (kai ? 'lupmark' : 'patbadge') : (kai ? 'lupchanger' : 'patchanger'),")
g.write_text(s)
print('lupin defs rewritten')
