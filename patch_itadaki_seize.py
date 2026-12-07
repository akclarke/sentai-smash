#!/usr/bin/env python3
"""The Itadaki Do-Do-Do Strike becomes a command grab opened by the Magic Hand.

Before: 20 frames of startup, ground only, all three Boost slots, then a
screen-crossing arrow that could miss outright -- the riskiest resource spend on
the roster, with eight seconds of banking on a single read.

Now: the claw goes out first (sheet A row 10, the only place those frames are
used). Seize on contact and the three-Lupin blast is guaranteed at point blank.
Whiff and it ends early with two of the three slots handed back, so the move is
worth attempting without being free.
"""
from pathlib import Path
g = Path('game.js'); s = g.read_text()
if 'STRIKE_WHIFF_REFUND' in s: raise SystemExit('already patched')
def sub(old, new):
    global s
    assert old in s, 'anchor missing: ' + old[:170]
    s = s.replace(old, new, 1)

sub("const STEAL_DUR = 420, STEAL_SLOTS = 2;",
"""const STEAL_DUR = 420, STEAL_SLOTS = 2;
// A seize that catches pays out in full; one that grabs air gives most of the
// bank back, because three slots is roughly eight seconds of banking and a whiff
// that erased all of it made the Strike not worth throwing.
const STRIKE_WHIFF_REFUND = 2;""")

# ---- the payoff -------------------------------------------------------------
sub("function zipping(p) { return p.c.mech === 'tether' && !!p.mech.zip; }",
"""function zipping(p) { return p.c.mech === 'tether' && !!p.mech.zip; }
// The claw connected: he has them, so the blast cannot be escaped. Damage is
// applied directly rather than through a projectile -- a projectile spawned at
// point blank on a victim already in hitstun reads as a whiff half the time.
function itadakiPayoff(p, q) {
  const st = p.c.strike;
  p.anim = 'itadaki'; p.animT = 0;
  if (p.atk) { p.atk.paid = true; p.atk.t = Math.max(p.atk.t, 10); }
  q.vx = 0; q.vy = 0;
  applyHit(q, p, st.payoff, q.x, q.y - q.h / 2);
  spawnProjectile(p, Object.assign({}, st.proj, { spawnAt: 0 }));
  p.mech.flash = { sprite: st.icon, t: 44, total: 44 };
  ringFx(q.x, q.y - q.h / 2, p.pal.fx, 56, -2.8, 30, 5);
  ringFx(q.x, q.y - q.h / 2, '#ffffff', 36, -2.2, 22, 4);
  burst(q.x, q.y - q.h / 2, p.pal.fx, 28);
  flash = Math.max(flash, 12); shake = Math.max(shake, 17);
}""")

# ---- hook the seize ---------------------------------------------------------
sub("""  // MAGIC HAND -> THIEF DASH -> mark. Only the claw carries def.steal.
  if (def.steal && attacker && attacker.stocks > 0 && victim.c.mech && !mechStolen(victim)) {
    stealMechanic(attacker, victim);
  }""",
"""  // THIEF DASH -> mark. Only the R-SHIFT dash carries def.steal.
  if (def.steal && attacker && attacker.stocks > 0 && victim.c.mech && !mechStolen(victim)) {
    stealMechanic(attacker, victim);
  }
  // the Magic Hand caught them: cash the Strike
  if (def.seize && attacker && attacker.stocks > 0 && attacker.atk && !attacker.atk.paid) {
    itadakiPayoff(attacker, victim);
  }""")

# ---- refund on whiff --------------------------------------------------------
sub("""        else {
          const fin = A;
          p.atk = null; p.anim = 'idle'; p.animT = 0;""",
"""        else {
          const fin = A;
          // a seize that never caught anything hands most of the bank back
          if (fin.def.seize && !fin.paid && isBoost(p)) {
            gainBoost(p, STRIKE_WHIFF_REFUND);
            burst(p.x, p.y - p.h / 2, '#8a8a94', 8);
          }
          p.atk = null; p.anim = 'idle'; p.animT = 0;""")

# ---- the def ----------------------------------------------------------------
sub("""    // BACK+X -- ITADAKI DO-DO-DO STRIKE: the gun-mode shoot frames, one committed arrow
    strike: { name:'ITADAKI DO-DO-DO STRIKE', icon:'lupmark', cool:150,
              sprite:'luparrow', sc:1.6, st:20, ac:7, rc:26, anim:'itadaki',
              proj:{ sprite:'luparrow', frames:['luparrow','luparrow2','luparrow3'], fstep:3,
                     sc:1.9, dmg:30, base:17, scale:0.30, ang:42,
                     pv:17, plife:115, gravity:0, spawnAt:0, pierce:true } },""",
"""    // BACK+X -- ITADAKI DO-DO-DO STRIKE. The Magic Hand opens it: the claw reaches
    // on its shaft (his longest reach in the game), and on contact the three
    // copies slot their VS Changers together and it cannot be escaped. "Itadaki"
    // is "I'll take that", so a grab is the honest shape for it.
    strike: { name:'ITADAKI DO-DO-DO STRIKE', icon:'lupmark', cool:150,
              melee:true, seize:true, st:11, ac:8, rc:24, anim:'grab',
              dmg:4, base:2, scale:0.02, ang:88, box:[46,-8,124,42],
              payoff:{ dmg:30, base:17, scale:0.30, ang:42 },
              proj:{ sprite:'luparrow', frames:['luparrow','luparrow2','luparrow3'], fstep:3,
                     sc:1.9, dmg:12, base:6, scale:0.10, ang:40,
                     pv:17, plife:80, gravity:0, spawnAt:0, pierce:true } },""")

g.write_text(s)
print('Itadaki Strike is now a Magic Hand seize')
