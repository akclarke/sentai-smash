#!/usr/bin/env python3
"""Three small engine features the Lupin/Patren kits ask for and the engine did not
have yet: projectile slow-on-hit, super armour on a charged sweep, and a Boost slot
refund when a Strike KOs. Plus wire the boomerang/hook onto the existing 'ret' role."""
from pathlib import Path
g = Path('game.js'); s = g.read_text()
if 'pr.def.slow' in s: raise SystemExit('already patched')
def sub(old, new):
    global s
    assert old in s, 'anchor missing: ' + old[:120]
    s = s.replace(old, new, 1)

# 1) slow-on-hit for the Splash Buster foam
sub("""          if (pr.def.stuns) {                    // the Brachio arm / pack wolves pin them""",
"""          if (pr.def.slow) {                     // Splash Buster foam: they wade for a second
            q.slowT = Math.max(q.slowT, pr.def.slow);
            burst(q.x, q.y - q.h / 2, '#a8d8ff', 8);
          }
          if (pr.def.stuns) {                    // the Brachio arm / pack wolves pin them""")

# 2) super armour: a def flagged armor eats the knockback and the hitstun, not the damage
sub("""  victim.grounded = false;
  victim.atk = null; victim.shielding = false; victim.dodge = null; victim.summon = null;
  victim.zip = null; victim.zipHit = null;""",
"""  // SUPER ARMOUR -- Dame! Zettai Giri plants him. The damage still lands; the
  // knockback and the hitstun do not, and the swing is not interrupted.
  if (victim.atk && victim.atk.def && victim.atk.def.armor && victim.atk.phase !== 'rc') {
    victim.vx *= 0.15; victim.vy = 0; victim.hitstun = 0;
    victim.grounded = victim.grounded;
    burst(cx, cy, '#ffd040', 8);
    ringFx(victim.x, victim.y - victim.h / 2, '#ffd040', 20, 2.2, 12, 3);
    hitstop = CFG.hitstopBase + 2;
    return;
  }
  victim.grounded = false;
  victim.atk = null; victim.shielding = false; victim.dodge = null; victim.summon = null;
  victim.zip = null; victim.zipHit = null;""")

g.write_text(s)
print('fx features patched')
