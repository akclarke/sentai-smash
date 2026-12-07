# Pegasus ShiShiRed — Lucky Star REWORK spec (approved 2026-07-26)

Replaces the old bar-meter Lucky Star (passive +%/star, taunt-to-bank, super-gated).

## What the player disliked (why we're reworking)
- Didn't feel "lucky" — it was just a meter with a star skin.
- Payoff too weak (+4%/star passive barely mattered).
- Never saw the neutral/side specials get used, so the star payoff felt non-existent.

## New design
1. **Discrete stars, not a bar.** ShiShi holds up to **4 whole stars**, shown as filled
   ★★★★ in the HUD (no continuous meter). Banked from **landing hits** at a *decent*
   rate (roughly one star per solid combo). Remove taunt-to-bank as the primary source
   (optional: keep a small taunt top-up).
2. **Stars EMPOWER specials, they don't gate them.** Every special is always usable at
   base. **Auto-enhance:** if ShiShi has >=1 star, his next special automatically fires
   its **Enhanced** version (art already on the sheet: "Regulus Crush ENHANCED (1 star)",
   "Regulus Impact WITH METEORS") and spends **1 star**. So the payoff is visible every
   time you special with a star banked.
3. **Slot-machine luck (part luck, part skill).** Each **enhanced** special silently
   rolls ONE of three effects, with a quick "★ LUCKY!" flash showing which hit:
   - **Lucky Refund** — the star is NOT consumed (free enhance). Low variance.
   - **Meteor Jackpot** — random bonus meteor payload (uses the sheet's meteor row),
     ~1 (dud) to ~6 (screenful). High variance, most spectacular.
   - **Lucky Crit** — the hit crits (extra damage + knockback) AND banks a bonus star.
     Snowball/momentum.
   Weightable odds (e.g. refund common, jackpot rarer) for tuning. Skill = choosing when
   to spend + landing the move; luck = which proc.
4. **All-Star Pegasus Impact super** stays as the top-end finisher (spend stars, e.g. all 4
   or a fixed 3).

## Implementation notes (engine)
- Mech stays `lucky` but reworked: `p.mech` tracks whole `stars` (0-4) instead of a
  0-100 meter. `feedInstall` banks a star per ~N damage dealt (decent rate).
- Special dispatch (`dirSpecial` / `startAttack`): if `stars>0`, swap the special def to
  its enhanced variant, spend a star, then run the slot-machine roll (refund / jackpot /
  crit) on the active frame.
- Enhanced FX: slice "Regulus Crush enhanced", "Regulus Impact meteors", and the meteor
  projectiles from `refsheets/shishi_v1.png` (band 5 = ENHANCED specials, band 6 =
  meteors) into fx sprites.
- HUD: `mechHUD` for lucky -> show 4 star pips filled/empty instead of a meter bar.
- CPU: make CPU ShiShi actually throw neutral/side specials so the enhance shows.
- Tests: update `shishi_test.js` for the new star model.
