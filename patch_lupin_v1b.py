#!/usr/bin/env python3
"""LupinRed pass 2: both v1 sheets, ground/air specials, and the mechanic steal."""
from pathlib import Path
g = Path('game.js'); s = g.read_text()
if 'STEAL_DUR' in s: raise SystemExit('already patched')
def sub(old, new):
    global s
    assert old in s, 'anchor missing: ' + old[:160]
    s = s.replace(old, new, 1)

# ---- 1. constants -----------------------------------------------------------
sub("const INSIGHT_DUR = 120, INSIGHT_COOL = 720;   // Kaitou Insight  -- 2s window, 12s cooldown",
"""const INSIGHT_DUR = 120, INSIGHT_COOL = 720;   // Kaitou Insight  -- 2s window, 12s cooldown
// KAITOU STEAL: the Magic Hand catches you, the Thief Dash carries him through, and
// you come out the far side wearing the Lupinranger V. While the mark is on you your
// own mechanic is gone -- the gauge is emptied and R-SHIFT does nothing -- and what he
// took is already sitting in his Boost bank. That is what a kaitou is for.
const STEAL_DUR = 420, STEAL_SLOTS = 2;""")

# ---- 2. the steal itself ----------------------------------------------------
sub("function zipping(p) { return p.c.mech === 'tether' && !!p.mech.zip; }",
"""function zipping(p) { return p.c.mech === 'tether' && !!p.mech.zip; }
// a marked fighter is locked out of their own signature button
function mechStolen(p) { return (p.mech.marked || 0) > 0; }
// Everything a mechanic can bank lives on p.mech under a different name, so the
// steal empties all of them rather than switching on p.c.mech -- a new fighter
// added later is robbed correctly without touching this.
function stealMechanic(p, q) {
  const m = q.mech;
  m.marked = STEAL_DUR;
  m.meter = 0; m.stars = 0; m.starProg = 0; m.stocks = 0; m.slots = 0; m.prog = 0;
  m.active = 0; m.surge = 0; m.tier = 0; m.gear = 1; m.win = 0;
  m.flash = { sprite: 'lupmark', t: 46, total: 46 };
  gainBoost(p, STEAL_SLOTS);
  // he does not stop to admire it -- the dash carries him through and past
  p.atk = null; p.summon = null;
  p.anim = 'dash'; p.animT = 0;
  p.vx = p.facing * 13; p.vy = -2;
  p.invuln = Math.max(p.invuln, 22);
  p.mech.flash = { sprite: 'lupmark', t: 34, total: 34 };
  ringFx(q.x, q.y - q.h / 2, '#ff40a0', 34, -2.2, 20, 4);
  ringFx(p.x, p.y - p.h / 2, '#ffffff', 22, 2.6, 16, 3);
  burst(q.x, q.y - q.h / 2, '#ff40a0', 18);
  flash = Math.max(flash, 7); shake = Math.max(shake, 10);
}""")

# ---- 3. hook it to the Magic Hand landing -----------------------------------
sub("""  if (attacker) victim.lastHitBy = attacker.idx;""",
"""  if (attacker) victim.lastHitBy = attacker.idx;
  // MAGIC HAND -> THIEF DASH -> mark. Only the claw carries def.steal.
  if (def.steal && attacker && attacker.stocks > 0 && victim.c.mech && !mechStolen(victim)) {
    stealMechanic(attacker, victim);
  }""")

# ---- 4. lock the marked fighter out, and tick the mark down -----------------
sub("""function mechAction(p) {
  const m = p.mech;""",
"""function mechAction(p) {
  const m = p.mech;
  if (mechStolen(p)) return false;          // he has it; you get it back when it lapses""")

sub("""  if (isBoost(p)) {
    if (m.cool > 0) m.cool--;""",
"""  if (m.marked > 0) {
    m.marked--;
    if (frame % 18 === 0) ringFx(p.x, p.y - p.h / 2, '#ff40a0', 20, 1.6, 10, 2);
    if (m.marked === 0) burst(p.x, p.y - p.h / 2, '#8a8a94', 8);
  }
  if (isBoost(p)) {
    if (m.cool > 0) m.cool--;""")

# ---- 5. ground-only / air-only specials -------------------------------------
sub("""  if (inp.down) {
    const dsp = p.c.downspec;""",
"""  if (inp.down) {
    // the two cyclones are the same input split by where he is standing: the RISE
    // is a grounded anti-air column, the BOOST is the airborne spin
    const dsp = (!p.grounded && p.c.downAir) ? p.c.downAir : p.c.downspec;
    if (dsp.groundOnly && !p.grounded) return false;
    if (dsp.airOnly && p.grounded) return false;""")
sub("""    if (dsp.counter) {                                   // HAYATE KAWARIMI: costs a stock""",
"""    if (dsp.counter) {                                   // HAYATE KAWARIMI: costs a stock""")
sub("""    return startAttack(p, 'special2', dsp);
  }
  if (inp.left || inp.right) {""",
"""    return startAttack(p, 'special2', dsp);
  }
  if (inp.left || inp.right) {""")

# ---- 6. a heavy may carry a projectile (the Dial Fighter) -------------------
sub("""  if (A.def.melee || (A.kind !== 'special' && A.kind !== 'sspecial' && A.kind !== 'sideb' &&
                      A.kind !== 'special2' && A.kind !== 'strike')) return;""",
"""  if (A.def.melee || (A.kind !== 'special' && A.kind !== 'sspecial' && A.kind !== 'sideb' &&
                      A.kind !== 'special2' && A.kind !== 'strike' &&
                      !(A.kind === 'heavy' && A.def.proj))) return;""")

# ---- 7. FX roster -----------------------------------------------------------
sub("""                  'lupshot',                                                       // Lupin Sword gun-mode muzzle""",
"""                  'lupshot',                                                       // gun-mode muzzle
                  'lupplane1', 'lupplane2', 'lupplane3',                            // Dial Fighter
                  'lupmark',                                                        // Lupinranger V -- the steal mark""")

# ---- 8. HUD + copy ----------------------------------------------------------
sub("R-SHIFT is the Thief Dash, and the Insight read it opens hands a slot back on the next hit.",
    "R-SHIFT throws the Magic Hand: land it and he dashes through you, marks you with the Lupinranger V, empties your mechanic and banks two slots off it.")

g.write_text(s)
print('engine patched for the v1 kit')
