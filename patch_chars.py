#!/usr/bin/env python3
"""Add LUPIN RED and PATREN 1GOU to CHARS, the roster and FX_NAMES."""
from pathlib import Path
g = Path('game.js'); s = g.read_text()
if "lupin: {" in s: raise SystemExit('already patched')

CHARS = r"""  // ---- LUPIN RED (Kaitou Sentai Lupinranger) -------------------------------
  // KAITOU BOOST: three slots that refill on their own. Every directional special
  // spends one. R-SHIFT flips the Lupin Sword to Magic Hand Mode -- the claw leads,
  // and the Insight read it opens hands the slot straight back on the next connect.
  // BACK+X at a full bank splits him three ways for the Itadaki Do-Do-Do Strike.
  lupin: {
    name: 'LUPIN RED', title: 'Kaitou Boost',
    speed: 5.3, jump: -13.7, weight: 0.92, airjumps: 1,
    mech: 'kaitou', dirkit: true,
    pal: { main:'#e0202e', dark:'#1c1c30', trim:'#d8d8e0', visor:'#101018', fx:'#ff40a0', crest:'star' },
    light:  { st:4, ac:3, rc:6, dmg:4, base:3.5, scale:0.06, ang:33, box:[36,-8,54,36], anim:'light1' },
    // neutral heavy is the VS Changer: braced two-handed, recoil kick on release
    heavy:  { st:11, ac:5, rc:15, dmg:12, base:8, scale:0.15, ang:40, box:[46,-12,78,46], anim:'heavy' },
    combo: [
      { st:3, ac:3, rc:6,  dmg:3.5, base:3,   scale:0.05, ang:28, box:[36,-8,52,36],  anim:'light1', chain:15 },
      { st:3, ac:4, rc:7,  dmg:4.5, base:3.5, scale:0.05, ang:34, box:[40,-10,58,40], anim:'light2', chain:15, lunge:2 },
      { st:4, ac:5, rc:13, dmg:7.5, base:6.5, scale:0.12, ang:42, box:[42,-12,76,46], anim:'light3', lunge:3 },
    ],
    // LUPIN SLASH -- the down heavy off the sheet: double-ended, hits both sides,
    // long disjoint and a low profile, so it beats crossups
    crouchatk:{ st:6, ac:7, rc:13, dmg:9, base:6.5, scale:0.11, ang:22, box:[-52,-4,104,30], anim:'slash', around:true },
    airs: {
      n:{ st:4, ac:6, rc:8,  dmg:6,  base:5,   scale:0.07, ang:40,  box:[28,-12,58,44], anim:'nair' },
      f:{ st:5, ac:5, rc:9,  dmg:8,  base:7,   scale:0.10, ang:40,  box:[38,-14,64,48], anim:'fair' },
      b:{ st:5, ac:5, rc:9,  dmg:8,  base:7,   scale:0.10, ang:40,  box:[-32,-12,56,44], anim:'bair' },
      u:{ st:5, ac:6, rc:9,  dmg:8,  base:6.5, scale:0.10, ang:80,  box:[6,-50,58,56],  anim:'uair' },
      d:{ st:7, ac:6, rc:11, dmg:9,  base:6,   scale:0.10, ang:-68, box:[14,6,54,52],   anim:'dair' },
    },
    // SCISSORS BOOST -- the Blade Boomerang goes out and comes back (2 hits) while the
    // Scissor Shield rides the off-arm through the recovery
    neutral:{ name:'SCISSORS BOOST', cool:60, sprite:'lupboom1', sc:1.0, st:10, ac:5, rc:16, anim:'scissors',
              proj:{ sprite:'lupboom1', frames:['lupboom1','lupboom2','lupboom3','lupboom4'], fstep:3,
                     sc:1.0, dmg:8, base:5.5, scale:0.08, ang:24, pv:12, plife:64,
                     gravity:0, spawnAt:0, spin:true, boomer:true } },
    side: { name:'MAGIC ARROW BOOST', cool:80, sprite:'luparrow', sc:1.1, st:14, ac:5, rc:18, anim:'arrow',
            proj:{ sprite:'luparrow', frames:['luparrow','luparrow2','luparrow3'], fstep:4,
                   sc:1.1, dmg:11, base:7, scale:0.11, ang:20, pv:15, plife:90,
                   gravity:0, spawnAt:0, pierce:true } },
    upspec: { name:'REPLICA FLASH', cool:70, st:7, ac:15, rc:11, anim:'replica',
              dmg:10, base:7.5, scale:0.12, ang:82, box:[4,-50,58,70], around:true,
              arcfx:{ frames:['lupclone1','lupclone2','lupclone3'], sc:1.0, step:4 } },
    downspec:{ name:'CYCLONE BOOST', cool:85, melee:true, st:8, ac:14, rc:16, anim:'cyclone',
               dmg:3, base:2.5, scale:0.03, ang:80, box:[-46,-34,92,74], around:true,
               rehit:5, fin:{ dmg:7, base:8, ang:78 },
               arcfx:{ frames:['lupcyc1','lupcyc2','lupcyc3'], sc:1.15, step:4 } },
    // R-SHIFT: MAGIC HAND MODE -- the grip reverses so the pommel claw leads. Longest
    // physical reach he has; the flip is the tell, and the whiff is the counterplay.
    mechmove:{ st:7, ac:6, rc:18, dmg:6, base:5, scale:0.06, ang:30, box:[38,-10,108,38], anim:'grab' },
    // BACK+X: three copies slot their VS Changers into the Lupin Magnum and fire once
    strike: { name:'ITADAKI DO-DO-DO STRIKE', icon:'lupmagnum', cool:150,
              sprite:'lupmagnum', sc:1.3, st:20, ac:7, rc:26, anim:'itadaki',
              proj:{ sprite:'lupmagnum', sc:1.5, dmg:30, base:17, scale:0.30, ang:42,
                     pv:16, plife:110, gravity:0, spawnAt:0, pierce:true } },
    special:  { name:'SCISSORS BOOST', cool:60 },
    special2: { name:'CYCLONE BOOST', cool:85, melee:true },
    recovery:{ dmg:7, base:6, scale:0.08, ang:82, vy:-15, vx:2.7, sprite:'lupcyc1' },
  },
  // ---- PATREN 1GOU (Keisatsu Sentai Patranger) -----------------------------
  // KEISATSU BOOST: the same three slots, refilling slower -- and every special pays
  // for that with damage and reach. R-SHIFT collapses the Pat MegaBo to Megaphone Mode
  // and shouts the halt order; the Detective Scan read it opens is worth 25% on the
  // next thing that lands. BACK+X at a full bank is the Ichigeki Strike.
  patren: {
    name: 'PATREN 1GOU', title: 'Keisatsu Boost',
    speed: 4.6, jump: -13.1, weight: 1.06, airjumps: 1,
    mech: 'keisatsu', dirkit: true,
    pal: { main:'#e01f2a', dark:'#8a1018', trim:'#f4f4f8', visor:'#141420', fx:'#ffd040', crest:'star' },
    light:  { st:5, ac:3, rc:7, dmg:4.5, base:3.5, scale:0.06, ang:33, box:[42,-8,64,36], anim:'light1' },
    heavy:  { st:13, ac:5, rc:18, dmg:15, base:9, scale:0.18, ang:42, box:[50,-14,84,50], anim:'heavy' },
    combo: [
      { st:4, ac:3, rc:7,  dmg:4,   base:3.5, scale:0.05, ang:28, box:[42,-8,60,36],  anim:'light1', chain:15 },
      { st:4, ac:4, rc:8,  dmg:5,   base:4,   scale:0.06, ang:34, box:[46,-10,68,40], anim:'light2', chain:15, lunge:2 },
      { st:5, ac:5, rc:15, dmg:9,   base:7.5, scale:0.14, ang:42, box:[48,-12,88,46], anim:'light3', lunge:3 },
    ],
    // DAME! ZETTAI GIRI -- bell-weighted staff sweep, both sides, armour through it
    crouchatk:{ st:8, ac:7, rc:16, dmg:11, base:7.5, scale:0.13, ang:24, box:[-58,-4,116,30],
                anim:'slash', around:true, armor:true },
    airs: {
      n:{ st:5, ac:6, rc:9,  dmg:6.5, base:5,   scale:0.07, ang:40,  box:[30,-14,64,48], anim:'nair' },
      f:{ st:6, ac:5, rc:10, dmg:9,   base:7.5, scale:0.11, ang:40,  box:[42,-14,74,48], anim:'fair' },
      b:{ st:6, ac:5, rc:10, dmg:8.5, base:7.5, scale:0.11, ang:40,  box:[-36,-12,62,44], anim:'bair' },
      u:{ st:6, ac:6, rc:10, dmg:8.5, base:7,   scale:0.11, ang:80,  box:[6,-52,62,58],  anim:'uair' },
      d:{ st:8, ac:8, rc:13, dmg:12,  base:7,   scale:0.12, ang:-72, box:[12,10,56,58],  anim:'dair' },
    },
    neutral:{ name:'BIKER REPULSION', cool:65, sprite:'patwheel1', sc:1.2, st:12, ac:5, rc:18, anim:'biker',
              proj:{ sprite:'patwheel1', frames:['patwheel1','patwheel2','patwheel3','patwheel4'], fstep:4,
                     sc:1.2, dmg:11, base:7, scale:0.11, ang:24, pv:12, plife:80,
                     gravity:0, spawnAt:0, grow:0.004 } },
    side: { name:'SPLASH BUSTER', cool:85, sprite:'patfoam1', sc:1.2, st:13, ac:6, rc:16, anim:'splash',
            proj:{ sprite:'patfoam1', frames:['patfoam1','patfoam2','patfoam3','patfoam4'], fstep:4,
                   sc:1.3, dmg:9, base:5, scale:0.07, ang:16, pv:9, plife:52,
                   gravity:0, spawnAt:0, slow:60 } },
    upspec: { name:'POLICE LOCK-UP', cool:80, st:8, ac:15, rc:12, anim:'lockup',
              dmg:12, base:8.5, scale:0.14, ang:82, box:[6,-52,64,74], around:true,
              arcfx:{ frames:['patlock1','patlock2','patlock3','patlock4'], sc:1.0, step:4 } },
    // CRANE HOOK -- long horizontal reach that drags them back into Dame! Zettai Giri
    downspec:{ name:'CRANE HOOK', cool:95, sprite:'pathook1', sc:1.1, st:12, ac:6, rc:20, anim:'crane',
               proj:{ sprite:'pathook1', frames:['pathook1','pathook2','pathook3','pathook4'], fstep:4,
                      sc:1.1, dmg:12, base:6, scale:0.08, ang:170, pv:13, plife:70,
                      gravity:0, spawnAt:0, pull:true } },
    // R-SHIFT: MEGAPHONE MODE -- the order to halt. Ranged, slow, no armour.
    mechmove:{ st:9, ac:7, rc:20, dmg:7, base:4, scale:0.05, ang:16, box:[42,-14,124,44], anim:'grab' },
    strike: { name:'ICHIGEKI STRIKE', icon:'patbadge', cool:150,
              sprite:'patbadge', sc:1.3, st:22, ac:8, rc:28, anim:'ichigeki',
              proj:{ sprite:'patblast', frames:['patblast','patblast2'], fstep:5,
                     sc:1.6, dmg:33, base:18, scale:0.32, ang:44,
                     pv:15, plife:110, gravity:0, spawnAt:0, pierce:true } },
    special:  { name:'BIKER REPULSION', cool:65 },
    special2: { name:'CRANE HOOK', cool:95 },
    recovery:{ dmg:8, base:7, scale:0.10, ang:84, vy:-15, vx:2.4, sprite:'patlock1' },
  },
"""

anchor = "  // Level 2 form -- reached through a mechanic (Avataro Change), not directly selectable.\n"
if anchor not in s:
    anchor = "  // Level 2 form -- reached through Avataro Change, not directly selectable.\n"
assert anchor in s
s = s.replace(anchor, CHARS + anchor, 1)

s = s.replace(
 "const ROSTER = ['ryusoul', 'boon', 'gozyu', 'gozyuw', 'mega', 'time', 'racer', 'geki', 'gored', 'hurricane', 'shinken', 'deka', 'shishi', 'don'];",
 "const ROSTER = ['ryusoul', 'boon', 'gozyu', 'gozyuw', 'mega', 'time', 'racer', 'geki', 'gored', 'hurricane', 'shinken', 'deka', 'shishi', 'don', 'lupin', 'patren'];")

s = s.replace(
 "                  'inubro0', 'inubro1', 'sarubro0', 'sarubro1', 'sarubro2', 'sarubro3',",
 "                  'inubro0', 'inubro1', 'sarubro0', 'sarubro1', 'sarubro2', 'sarubro3',\n"
 "                  'lupboom1', 'lupboom2', 'lupboom3', 'lupboom4',                 // Scissors Boost\n"
 "                  'luparrow', 'luparrow2', 'luparrow3',                            // Magic Arrow Boost\n"
 "                  'lupclone1', 'lupclone2', 'lupclone3',                           // Replica Flash\n"
 "                  'lupcyc1', 'lupcyc2', 'lupcyc3',                                 // Cyclone Boost\n"
 "                  'lupsword', 'lupchanger', 'lupbow', 'lupshield', 'lupblade', 'lupmagnum',\n"
 "                  'lupslot0', 'lupslot1', 'lupslot2',                              // Kaitou Boost pips\n"
 "                  'patwheel1', 'patwheel2', 'patwheel3', 'patwheel4',              // Biker Repulsion\n"
 "                  'patfoam1', 'patfoam2', 'patfoam3', 'patfoam4',                  // Splash Buster\n"
 "                  'patlock1', 'patlock2', 'patlock3', 'patlock4',                  // Police Lock-Up\n"
 "                  'pathook1', 'pathook2', 'pathook3', 'pathook4',                  // Crane Hook\n"
 "                  'patbadge', 'patblast', 'patblast2',                             // Ichigeki Strike\n"
 "                  'patmegabo', 'patmegaphone', 'patchanger', 'patbuster', 'patcrane',\n"
 "                  'patslot0', 'patslot1', 'patslot2',                              // Keisatsu Boost pips")

g.write_text(s)
print('chars added; roster now 16')
