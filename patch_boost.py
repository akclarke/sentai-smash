#!/usr/bin/env python3
"""Add the Kaitou / Keisatsu Boost mechanic, the BACK+X strike input, and the two
Strike supers to game.js. Idempotent: refuses to run twice."""
from pathlib import Path
g = Path('game.js'); s = g.read_text()
if 'KAITOU / KEISATSU BOOST' in s:
    raise SystemExit('already patched')
def sub(old, new, n=1):
    global s
    assert s.count(old) >= 1, 'anchor missing:\n' + old[:160]
    s = s.replace(old, new, n)

# ---- 1. constants + helpers, dropped next to the other mechanic constants ----
sub("const WILD_TIME = 360, WILD_DMG = 1.2, WILD_SPEED = 1.15;",
"""const WILD_TIME = 360, WILD_DMG = 1.2, WILD_SPEED = 1.15;

// ---- KAITOU / KEISATSU BOOST (Lupinranger VS Patranger) --------------------
// Three rechargeable slots. Every directional special spends one; the slots refill
// independently while you are not spending them, and BACK+X spends all three at
// once on the Strike. The design sheet quotes "~8 frame regen per slot" for Lupin
// and "~10" for Patren -- taken literally that is an eighth of a second, i.e. no
// resource at all, so what carries over is the 8:10 ratio: BOOST_TICK frames per
// point, BOOST_FILL points to a slot. Lupin banks a slot in 2.7s, Patren in 3.3s.
const BOOST_MAX = 3, BOOST_FILL = 20;
const BOOST_TICK = { kaitou: 8, keisatsu: 10 };
const INSIGHT_DUR = 120, INSIGHT_COOL = 720;   // Kaitou Insight  -- 2s window, 12s cooldown
const SCAN_DUR = 180, SCAN_COOL = 840;         // Detective Scan  -- 3s window, 14s cooldown
function isBoost(p) { return p.c.mech === 'kaitou' || p.c.mech === 'keisatsu'; }
function boostSlots(p) { return p.mech.slots || 0; }
function boostFull(p) { return boostSlots(p) >= BOOST_MAX; }
function spendBoost(p, n) {
  if (boostSlots(p) < n) return false;
  p.mech.slots -= n;
  p.mech.prog = 0;
  return true;
}
function gainBoost(p, n) {
  const before = boostSlots(p);
  p.mech.slots = Math.min(BOOST_MAX, before + n);
  if (p.mech.slots > before) {
    ringFx(p.x, p.y - p.h / 2, p.pal.fx, 18, 2.4, 14, 2);
    burst(p.x, p.y - p.h / 2, p.pal.fx, 6);
  }
}""")

# ---- 2. mech state: three literals -----------------------------------------
old_state = "prey: -1, preyT: 0, surge: 0, next: 0, soulIdx: 0, stocks: 0, kanji: undefined, stars: 0, starProg: 0 }"
new_state = "prey: -1, preyT: 0, surge: 0, next: 0, soulIdx: 0, stocks: 0, kanji: undefined, stars: 0, starProg: 0, slots: BOOST_MAX, prog: 0, win: 0 }"
assert s.count(old_state) == 2, s.count(old_state)
s = s.replace(old_state, new_state)
sub("stocks: keepStocks, kanji: keepKanji, stars: p.mech ? Math.floor((p.mech.stars || 0) / 2) : 0, starProg: 0 }",
    "stocks: keepStocks, kanji: keepKanji, stars: p.mech ? Math.floor((p.mech.stars || 0) / 2) : 0, starProg: 0, slots: BOOST_MAX, prog: 0, win: 0 }")

# ---- 3. damage / feed hooks -------------------------------------------------
sub("  if (p.c.mech === 'lucky') return 1 + 0.03 * m.stars;   // placeholder passive until auto-enhance lands",
"""  if (p.c.mech === 'lucky') return 1 + 0.03 * m.stars;   // placeholder passive until auto-enhance lands
  // Detective Scan: the read is worth damage on the very next thing that lands
  if (p.c.mech === 'keisatsu') return m.win > 0 ? 1.25 : 1;""")

sub("""  if (p.c.mech === 'avataro') {                         // Avataro Change charges from combat""",
"""  if (isBoost(p)) {
    // Kaitou Insight is a read, not a gauge: it pays out once, on the next thing
    // that connects, by handing the slot straight back. Detective Scan pays out
    // through dmgMul instead, so it only closes when its window runs out.
    const m = p.mech;
    if (p.c.mech === 'kaitou' && m.win > 0) {
      m.win = 0;
      gainBoost(p, 1);
      m.flash = { sprite: 'lupsword', t: 20, total: 20 };
      flash = Math.max(flash, 3);
    }
    return;
  }
  if (p.c.mech === 'avataro') {                         // Avataro Change charges from combat""")

# ---- 4. R-SHIFT: Magic Hand / Detective Scan --------------------------------
sub("""  if (p.c.mech === 'judgement') {
    if (m.active > 0 || m.cool > 0 || m.meter < JUDGE_FULL) return false;""",
"""  if (p.c.mech === 'kaitou') {                   // MAGIC HAND -- seize, then read
    if (m.cool > 0 || p.atk) return false;
    m.cool = INSIGHT_COOL;
    m.win = INSIGHT_DUR;
    m.flash = { sprite: 'lupsword', t: 26, total: 26 };
    ringFx(p.x, p.y - p.h / 2, '#ff40a0', 24, 2.6, 18, 3);
    burst(p.x, p.y - p.h / 2, '#ff40a0', 10);
    startAttack(p, 'light', p.c.mechmove);
    return true;
  }
  if (p.c.mech === 'keisatsu') {                 // DETECTIVE SCAN -- the halt order
    if (m.cool > 0 || p.atk) return false;
    m.cool = SCAN_COOL;
    m.win = SCAN_DUR;
    m.flash = { sprite: 'patbadge', t: 26, total: 26 };
    ringFx(p.x, p.y - p.h / 2, '#ffd040', 24, 2.6, 18, 3);
    burst(p.x, p.y - p.h / 2, '#ffd040', 10);
    startAttack(p, 'light', p.c.mechmove);
    return true;
  }
  if (p.c.mech === 'judgement') {
    if (m.active > 0 || m.cool > 0 || m.meter < JUDGE_FULL) return false;""")

# ---- 5. per-frame tick ------------------------------------------------------
sub("  if (p.c.mech === 'lucky' && m.cool > 0) m.cool--;",
"""  if (isBoost(p)) {
    if (m.cool > 0) m.cool--;
    if (m.win > 0) m.win--;
    if (m.slots < BOOST_MAX) {
      m.prog++;
      if (m.prog >= BOOST_TICK[p.c.mech] * BOOST_FILL) { m.prog = 0; gainBoost(p, 1); }
    } else m.prog = 0;
    return;
  }
  if (p.c.mech === 'lucky' && m.cool > 0) m.cool--;""")

# ---- 6. the Strike: a fifth cooldown slot + the special-branch kind ---------
sub("""  if (kind === 'special' || kind === 'special2' || kind === 'sspecial') {
    const cd = kind === 'special' ? 'spCool' : kind === 'special2' ? 'spCool2' : 'spCool3';""",
"""  if (kind === 'special' || kind === 'special2' || kind === 'sspecial' || kind === 'strike') {
    const cd = kind === 'special' ? 'spCool' : kind === 'special2' ? 'spCool2'
             : kind === 'sspecial' ? 'spCool3' : 'spCoolK';""")
sub("spCool: 0, spCool2: 0, spCool3: 0, spCoolS: 0, spCoolU: 0, summon: null, lastHitBy: -1, slowT: 0,",
    "spCool: 0, spCool2: 0, spCool3: 0, spCoolS: 0, spCoolU: 0, spCoolK: 0, summon: null, lastHitBy: -1, slowT: 0,")
s = s.replace("p.spCool = 0; p.spCool2 = 0; p.spCool3 = 0; p.spCoolS = 0; p.spCoolU = 0;",
              "p.spCool = 0; p.spCool2 = 0; p.spCool3 = 0; p.spCoolS = 0; p.spCoolU = 0; p.spCoolK = 0;")
s = s.replace("p.spCool = 0; p.spCool2 = 0; p.spCool3 = 0; p.spCoolS = 0; p.spCoolU = 0; p.slowT = 0;",
              "p.spCool = 0; p.spCool2 = 0; p.spCool3 = 0; p.spCoolS = 0; p.spCoolU = 0; p.spCoolK = 0; p.slowT = 0;")
sub("""    if (p.spCoolU > 0) p.spCoolU--;""",
"""    if (p.spCoolU > 0) p.spCoolU--;
    if (p.spCoolK > 0) p.spCoolK--;""")

# ---- 7. dirSpecial gets a Boost-priced wrapper ------------------------------
sub("""// X routes by direction for the dirkit fighters (ShinkenRed, HurricaneRed).
function dirSpecial(p, inp) {""",
"""// X routes by direction for the dirkit fighters (ShinkenRed, HurricaneRed).
// Boost fighters price every one of those four at a slot, so they go through a
// wrapper: the bank is checked before the branch runs (a dry bank has to read as
// "nothing happened", not a free cast) and only debited once the cast took.
function dirSpecial(p, inp) {
  if (!isBoost(p)) return dirSpecialCore(p, inp);
  if (boostSlots(p) < 1) return false;
  const ok = dirSpecialCore(p, inp);
  if (ok) spendBoost(p, 1);
  return ok;
}
function dirSpecialCore(p, inp) {""")

# ---- 8. BACK + X ------------------------------------------------------------
sub("""// ALL KNIGHT FINISH: the joined arms build a ramp during the charge, then he rides it.""",
"""// BACK + X -- the Itadaki / Ichigeki Strikes. This is a new global input branch:
// back-and-special was dead on every other fighter, so binding it here costs
// nobody an input, and only a character carrying c.strike ever reaches it. All
// four directional specials already consume the VS vehicles, which is exactly why
// the sheet gives the Strike its own button.
function strikeInput(p, inp) {
  return (inp.left && p.facing > 0) || (inp.right && p.facing < 0);
}
function tryStrike(p) {
  const st = p.c.strike;
  if (!st || !p.grounded || p.spCoolK > 0) return false;
  if (!boostFull(p)) return false;
  if (!startAttack(p, 'strike', st)) return false;
  spendBoost(p, BOOST_MAX);
  p.mech.flash = { sprite: st.icon, t: 44, total: 44 };
  p.vx = 0;
  flash = Math.max(flash, 11); shake = Math.max(shake, 15);
  ringFx(p.x, p.y - p.h / 2, p.pal.fx, 54, -2.6, 28, 5);
  ringFx(p.x, p.y - p.h / 2, '#ffffff', 34, -2.0, 20, 3);
  burst(p.x, p.y - p.h / 2, p.pal.fx, 24);
  return true;
}
// ALL KNIGHT FINISH: the joined arms build a ramp during the charge, then he rides it.""")

sub("""      else if (inp.tapSpecial) {
        // X, the special button, directional for everyone.
        if (p.c.souls) {""",
"""      else if (inp.tapSpecial) {
        // X, the special button, directional for everyone.
        // BACK+X first: it has to outrank the side special, which shares the key.
        if (p.c.strike && strikeInput(p, inp) && tryStrike(p)) { /* committed */ }
        else if (p.c.souls) {""")

# ---- 9. HUD -----------------------------------------------------------------
sub("""    case 'avataro': {
      const top = !!p.c.avataroTop;""",
"""    case 'kaitou':
    case 'keisatsu': {
      const kai = p.c.mech === 'kaitou';
      const sl = m.slots || 0, full = sl >= BOOST_MAX;
      const win = m.win > 0;
      return { icon: full ? (kai ? 'lupmagnum' : 'patbadge') : (kai ? 'lupchanger' : 'patchanger'),
               label: win ? (kai ? 'KAITOU INSIGHT' : 'DETECTIVE SCAN')
                          : (kai ? 'KAITOU BOOST' : 'KEISATSU BOOST'),
               sub: win ? Math.ceil(m.win / 60) + 's read'
                        : '\\u25cf'.repeat(sl) + '\\u25cb'.repeat(BOOST_MAX - sl) +
                          (full ? '  \\u25c0+X' : ''),
               col: win ? '#40ff90' : full ? (kai ? '#ff40a0' : '#ffd040') : '#7a7a86',
               meter: (sl + (m.prog || 0) / (BOOST_TICK[p.c.mech] * BOOST_FILL)) / BOOST_MAX,
               mcol: kai ? '#ff40a0' : '#ffd040', ready: full };
    }
    case 'avataro': {
      const top = !!p.c.avataroTop;""")

# ---- 10. movelist + blurbs --------------------------------------------------
sub("""  } else if (c.dirkit) {
    sp.push(['X', c.neutral.name, '#7fd8ff']);""",
"""  } else if (c.strike) {
    sp.push(['X', c.neutral.name + ' \\u00b7 1 slot', '#7fd8ff']);
    sp.push(['\\u25c0\\u25b6+X', c.side.name + ' \\u00b7 1 slot', '#ffd040']);
    sp.push(['\\u25b2+X', c.upspec.name + ' \\u00b7 1 slot (recovery)', '#ff70b0']);
    sp.push(['\\u25bc+X', c.downspec.name + ' \\u00b7 1 slot', '#ff5050']);
    sp.push(['\\u25c0+X (back)', c.strike.name + ' \\u00b7 all 3, ground only', '#ffffff']);
  } else if (c.dirkit) {
    sp.push(['X', c.neutral.name, '#7fd8ff']);""")

sub("""  avataro:'Combat charges Avataro Change.""",
"""  kaitou: 'Three Kaitou Boost slots refill on their own. Every directional special spends one; R-SHIFT is the Magic Hand claw, and its Insight read hands a slot back on the next hit. BACK+X at three slots is the Itadaki Do-Do-Do Strike.',
  keisatsu:'Three Keisatsu Boost slots refill on their own -- slower than Lupin, and his specials hit harder for it. R-SHIFT shouts the halt order; the Detective Scan read that follows is worth 25% damage. BACK+X at three slots is the Ichigeki Strike.',
  avataro:'Combat charges Avataro Change.""")

# ---- 11. CPU: fire the Strike when it is banked and someone is in front -----
sub("""  if (p.c.dirkit) {
    const st = p.mech.stocks || 0;""",
"""  if (p.c.strike && p.grounded && boostFull(p) && p.spCoolK <= 0 &&
      facingFoe && adx < 300 && Math.abs(dy) < 80 && Math.random() < 0.09) {
    I.tapSpecial = true;                        // BACK+X: hold away from the target
    if (dx > 0) I.left = true; else I.right = true;
    return I;
  }
  if (p.c.dirkit) {
    const st = p.mech.stocks || 0;""")
sub("""    const wantDash   = p.c.mech === 'ninja' && m.cool === 0 && adx < 90 && Math.random() < 0.3;""",
"""    const wantDash   = p.c.mech === 'ninja' && m.cool === 0 && adx < 90 && Math.random() < 0.3;
    const wantRead   = isBoost(p) && m.cool === 0 && m.win === 0 && adx < 220;""")
sub("""    if ((wantChrono || wantGear || wantBeast || wantMark || wantCar || wantSoul || wantKanji || wantDash) && Math.random() < 0.05) {""",
"""    if ((wantChrono || wantGear || wantBeast || wantMark || wantCar || wantSoul || wantKanji || wantDash || wantRead) && Math.random() < 0.05) {""")

g.write_text(s)
print('game.js patched, %d bytes' % len(s))
