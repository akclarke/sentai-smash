#!/usr/bin/env python3
"""Meteor colours per star tier, and LupinRed's cyclone inputs."""
from pathlib import Path
g = Path('game.js'); s = g.read_text()
if 'METEOR_TIERS' in s: raise SystemExit('already patched')
def sub(old, new):
    global s
    assert old in s, 'anchor missing: ' + old[:150]
    s = s.replace(old, new, 1)

# ---- 1. meteor palette per star tier ---------------------------------------
sub("const LUCKY_MAX_STARS = 4, LUCKY_STAR_FILL = 9;",
"""const LUCKY_MAX_STARS = 4, LUCKY_STAR_FILL = 9;
// The Regulus meteor row on shishi red2 is drawn in several colours. Which of them
// fall is the clearest read the player has on how many stars just got spent, so the
// palette widens with the tier rather than the meteors merely getting bigger.
const METEOR_TIERS = [
  ['meteorred'],
  ['meteorred', 'meteorblue', 'meteorgreen'],
  ['meteorred', 'meteorblue', 'meteorgreen', 'meteorblack'],
  ['meteorred', 'meteororange', 'meteorgold', 'meteorgreen',
   'meteorblue', 'meteorblack', 'meteorwhite'],
];""")

# ---- 2. spawnMeteors picks from the tier -----------------------------------
sub("""function spawnMeteors(p, n) {
  const stage = PLATFORMS[0], dir = p.facing;
  for (let i = 0; i < n; i++) {
    const px = p.x + dir * (56 + i * 66) + (Math.random() - 0.5) * 26;
    const py = stage.y - 250 - Math.random() * 40;
    const img = fxSprites['meteor']; const sc = 1.1;""",
"""function spawnMeteors(p, n, tier) {
  const stage = PLATFORMS[0], dir = p.facing;
  const pal = METEOR_TIERS[Math.max(0, Math.min(METEOR_TIERS.length - 1, tier | 0))];
  for (let i = 0; i < n; i++) {
    const px = p.x + dir * (56 + i * 66) + (Math.random() - 0.5) * 26;
    const py = stage.y - 250 - Math.random() * 40;
    const name = pal[i % pal.length];
    const img = fxSprites[name] || fxSprites['meteor']; const sc = 1.1;""")
sub("""      sprite: 'meteor', sc, frames: null, fstep: 6, x: px, y: py,""",
"""      sprite: fxSprites[name] ? name : 'meteor', sc, frames: null, fstep: 6, x: px, y: py,""")
sub("if (A.def.enhanced && A.def.meteors && !A.metDone && A.acFrame >= 1) { A.metDone = true; spawnMeteors(p, A.def.meteors); }",
    "if (A.def.enhanced && A.def.meteors && !A.metDone && A.acFrame >= 1) { A.metDone = true; spawnMeteors(p, A.def.meteors, A.def.meteorTier || 0); }")

# ---- 3. luckyEnhance records the tier it was cast at ------------------------
sub("""  p.mech.stars--;
  const e = Object.assign({}, def);
  e.enhanced = true;""",
"""  const banked = p.mech.stars;            // before the spend -- that is the tier
  p.mech.stars--;
  const e = Object.assign({}, def);
  e.enhanced = true;
  e.meteorTier = Math.max(0, Math.min(3, banked));""")

# ---- 4. the meteor art has to be embedded ----------------------------------
sub("                  'reguorb', 'starmeteor', 'pegwing', 'crashburst', 'meteor',",
"""                  'reguorb', 'starmeteor', 'pegwing', 'crashburst', 'meteor',
                  'meteorred', 'meteorred2', 'meteorred3', 'meteororange', 'meteorgold',
                  'meteorgreen', 'meteorgreen2', 'meteorblue', 'meteorblack', 'meteorwhite',""")

# ---- 5. LupinRed: CYCLONE RISE is airborne, CYCLONE FALL is grounded --------
# The sheets label these the other way round; this follows the intent, not the label.
sub("""    // UP+X -- the recovery, and the only cyclone he can throw off the ground
    upspec: { name:'CYCLONE BOOST', cool:70, st:7, ac:15, rc:11, anim:'cyclone',
              dmg:10, base:7.5, scale:0.12, ang:82, box:[4,-50,58,70], around:true },""",
"""    // UP+X -- CYCLONE RISE, airborne only. Multi-hit, and his recovery. On the
    // ground the input hop-cancels into it rather than doing nothing.
    upspec: { name:'CYCLONE RISE', cool:70, airOnly:true, hopCancel:true,
              st:6, ac:16, rc:11, anim:'cyclone',
              dmg:3, base:2.2, scale:0.03, ang:84, box:[-40,-44,86,84], around:true,
              rehit:5, fin:{ dmg:6, base:7, ang:82 } },""")
sub("""    // DOWN+X grounded -- CYCLONE RISE, a planted anti-air column. Ground only.
    downspec:{ name:'CYCLONE RISE', cool:85, melee:true, groundOnly:true,
               st:8, ac:14, rc:16, anim:'rise',
               dmg:3, base:2.5, scale:0.03, ang:84, box:[-24,-58,72,96], around:true,
               rehit:5, fin:{ dmg:8, base:9, ang:82 } },
    // DOWN+X airborne -- the spin, falling
    downAir: { name:'CYCLONE BOOST', cool:80, melee:true, airOnly:true,
               st:6, ac:14, rc:14, anim:'cyclone',
               dmg:3, base:2.5, scale:0.03, ang:76, box:[-46,-30,92,68], around:true,
               rehit:5, fin:{ dmg:7, base:8, ang:72 } },""",
"""    // DOWN+X -- CYCLONE FALL, ground only. Also multi-hit, but it is the one that
    // carries the knockback: a much heavier finishing hit than the Rise.
    downspec:{ name:'CYCLONE FALL', cool:85, melee:true, groundOnly:true,
               st:8, ac:14, rc:16, anim:'rise',
               dmg:3, base:2.5, scale:0.03, ang:60, box:[-24,-58,72,96], around:true,
               rehit:5, fin:{ dmg:11, base:15, scale:0.16, ang:52 } },""")
sub("    special2: { name:'CYCLONE RISE', cool:85, melee:true },",
    "    special2: { name:'CYCLONE FALL', cool:85, melee:true },")

# ---- 6. hop-cancel: a grounded air-only special jumps into itself -----------
sub("""  if (inp.up) {                                          // the rising recovery special
    if (p.spCoolU > 0) return false;
    if (!p.grounded && p.usedRecovery) return false;""",
"""  if (inp.up) {                                          // the rising recovery special
    if (p.spCoolU > 0) return false;
    if (!p.grounded && p.usedRecovery) return false;
    // an airOnly rising special still has to answer on the ground, or the input
    // reads as broken -- so it hops first and performs the move out of the hop
    if (p.c.upspec.airOnly && p.grounded) {
      if (!p.c.upspec.hopCancel) return false;
      p.grounded = false;
      p.vy = -6.5;
    }""")

g.write_text(s)
print('meteor tiers + lupin cyclone inputs patched')
