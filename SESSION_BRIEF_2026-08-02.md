# Sentai Smash — Session Brief, 2 Aug 2026

For the notebook. Covers what changed, what was decided, and what is still open.
The companion file `CLAUDE_CODE_BRIEF_ui-revamp.md` is the actionable handoff for
the next piece of work.

---

## Roster: 18 fighters

```
ryusoul, boon, gozyu, gozyuw, mega, time, racer, geki, magired, boukenred,
gored, hurricane, shinken, deka, shishi, don, lupin, patren
```

Two new this session (LupinRed, Patren1gou); two inherited from a prior session
and resliced (MagiRed, BoukenRed); one resliced and merged (ShiShiRed).

---

## The recurring bug, and the general fix

Three separate "the sprites are sliced badly" reports all had the same root
cause, and it was **not** a tuning problem.

`slice_grid.cell_image` grows a search window past each cell and keeps whichever
connected blob has its centroid inside. Near-background chrome was reading as
sprite content and bridging one pose to the next, so the kept "blob" was a
sprite welded to its neighbour, and the crop came back pinned to the window
ceiling with a flush edge — the "cut off" look.

**Three kinds of chrome were slipping through, each for a different reason:**

| Sheet | Chrome | Why it survived |
|---|---|---|
| MagiRed / BoukenRed | grid lines in lighter magenta `(244,16,246)` | ~20 from the key — exactly the alpha threshold, so it flickered in and out column by column |
| MagiRed / BoukenRed | row rules in washed-out pink `(254,146,253)` | not saturated enough to read as magenta, not white enough to read as a pale rule |
| ShiShiRed | move captions in small white type | drawn inside the sprite area, so they welded onto the pose below |

**The rule that catches washed-out chrome:** red and blue stay locked together
while green sits well under both. No sprite colour on these sheets does that —
white boots have all three equal, gold has red over blue.

Once chrome is removed properly, the per-cell override tables the previous
session needed are unnecessary. Frames needing hand substitution:
**68/72 → 2** on MagiRed, **77/77 → 2** on BoukenRed.

### Which slicer for which sheet

- `lp_seg.runs_grid` — sheets with a real drawn 16-column grid (MagiRed,
  BoukenRed). The grid supplies the candidate cut; the artwork decides where it
  lands, by searching a few px either side for the emptiest column. Pure gap
  segmentation collapses these rows (fire trails run unbroken across cells);
  pure cell slicing clips the walk/run poses, which overhang.
- `lp_seg.runs_in` — hand-edited sheets with no usable grid (ShiShiRed, LupinRed
  v1, Patren). Content gaps only. `split_wide` defaults **False**.
  - **LupinRed's rowmap was authored while that split was always on**, so
    `lp_build_lupin.py` passes `split_wide=True` explicitly. If a build reports
    an empty cell that used to work, check this first — indices shift when the
    splitter changes underneath a map.
- `lp_seg.cell_win` — explicit pixel windows, for rows where art physically
  connects pose to pose, or where a colour filter must drop a training dummy.

### A rowmap can be wrong independently of the slicer

Two real cases, both invisible to any pixel-level check:

- **BoukenRed** — the sheet draws ground normals as **two** rows, `2A BOUKENBO`
  and `2B SURVIBLADE`. The old map treated the sheet as 12 rows with both kits
  in one, so every Surviblade normal was read out of the Boukenbo row's trailing
  FX cells, and everything from `heavy` down was off by one row.
- **MagiRed** — the map pointed its **specials at plain standing poses** and its
  normals at FX fragments between poses. `castneutral` was two near-identical
  idles with no wand.

Always confirm row count against the sheet's own labels, and eyeball a contact
sheet of the attack and special anims specifically.

---

## Character work

### LupinRed — Kaitou Boost
Built from both v1 sheets: `lupin-red-1.png` as the 62px base, frames from
`lupin-red.png` downscaled 0.795 nearest. `lupinred.png` is v2 and unused.

- 3 Boost slots, independent regen (2.7s/slot vs Patren's 3.3s, preserving the
  sheet's 8:10 ratio). Every directional special spends one.
- **R-Shift = Thief Dash** (sheet row 14, 7 frames). On contact `stealMechanic`
  fires: victim wears the Lupinranger V, their gauge empties, their R-Shift dies
  for 7s, Lupin banks 2 slots. The drain clears every field a mechanic can bank
  rather than switching on `c.mech`, so **a fighter added later is robbed
  correctly with no new code**. Marked fighters bank nothing while marked.
- **Cyclones follow intent, not the sheet's labels** — the sheet has them
  swapped. `CYCLONE RISE` = airborne (spin sprites), his recovery, multi-hit.
  `CYCLONE FALL` = ground only (column sprites), multi-hit, carries the
  knockback (`fin base 15 / scale 0.16` vs Rise's `7 / 0.03`). Grounded Up+X
  hop-cancels into the Rise so the input is never dead.
- **BACK+X = Itadaki Strike, a command grab.** The Magic Hand claw opens it;
  seize and the three-copy blast is guaranteed at point blank, whiff and
  `STRIKE_WHIFF_REFUND = 2` of 3 slots come back. Payoff applies damage
  **directly** — a projectile spawned point blank on a victim already in
  hitstun reads as a whiff about half the time.
- Neutral heavy launches the 3-frame Dial Fighter. Heavies could not carry
  projectiles before.

### Patren1gou — Keisatsu Boost
Mirror of Lupin: slower regen, more damage. `Dame! Zettai Giri` has real super
armour (new engine feature). Splash Buster slows; Crane Hook reuses `role:'ret'`
to drag on the return leg.

### ShiShiRed — resliced as a merge
Neither v1 sheet draws a jump row, so `jump/jumpapex/jumpfall/jumpstart/landing`
are carried over pixel-for-pixel from the previous atlas. Normals off
`shishi red.png`, everything else off `red2` (the only one with a meteor row).

**Meteor colour encodes star tier** — what falls tells you what you paid. Tier is
captured *before* the spend in `luckyEnhance`.

| Stars | Palette |
|---|---|
| base | red |
| 1 | red / blue / green |
| 2 | + black |
| 3 | all seven cycling |

Caveat: neither sheet draws a walk or run cycle, so those are stance poses.

### MagiRed / BoukenRed — team palettes
Both sheets carry a `TEAM PALETTE REFERENCES` row, so alts are **measured off
the art** (`lp_palettes.py`), not guessed. MagiRed gains GREEN/BLUE/YELLOW/PINK,
BoukenRed gains BLACK/BLUE/YELLOW/PINK.

Two sampling traps:
- Chroma despill leaves a dark `h≈300` fringe on every outline; on dark
  teammates it outvotes the real suit pixels. Exclude `288–312°` at low sat/lit.
- Dark teammates return the wrong hue twice over — BoukenPink's mode lands on her
  gold trim. Read the top three hue bins, not just the mode.

Two deliberate departures from reference, both in `palettes.json`:
- **MagiPink is synthesised.** The sheet's fourth reference is a dark variant,
  not MagiPink — no pink exists on that row.
- **BoukenPink is lifted well above reference.** Literally copied she is
  indistinguishable from BLACK in a 4-player match.

BoukenBlack needed a second pass — first attempt rendered grey because the
lightness average included her white chest and boots.

---

## Engine additions

| Feature | Where |
|---|---|
| `groundOnly` / `airOnly` / `hopCancel` on special defs | `dirSpecialCore` |
| `def.armor` super armour (damage lands, knockback/hitstun do not) | `applyHit` |
| `def.seize` command grab + `A.paid` + `STRIKE_WHIFF_REFUND` | `applyHit`, phase machine |
| `pr.def.slow` | projectile hit path |
| `strike` attack kind + `spCoolK` (fifth cooldown slot) | `startAttack` |
| heavies may carry `proj` | projectile spawn check |
| `mechStolen` / `stealMechanic` | mechanic block |
| `METEOR_TIERS` → `spawnMeteors(p, n, tier)` | |

---

## Process notes — two things that cost real work

1. **The workspace resets between sessions.** A finished ShiShi reslice, the
   meteor tiering and the Lupin cyclone rework were all lost because they were
   synced only at the end. Sync incrementally.
2. **Delivering as a zip strands the loose sources.** The MagiRed/BoukenRed work
   shipped as `magired-integration.zip` / `boukenred-integration.zip` plus a
   regenerated HTML, but `sentai-smash-current/` stayed at 16 fighters — the next
   session started from a stale tree.

`mcpmarket-me:sprite-processing` (PixelForge `process_sprite`) is **still not
connected**. Confirmed again via tool search. The project's own PIL pipeline does
this work.

---

## Open

- **Character select UI revamp** — researched and specced. See
  `CLAUDE_CODE_BRIEF_ui-revamp.md`. Chosen direction: grid + inspector.
- **FiveRed** — 4 v1 sheets, ~26 rows each. Pose counts after clean
  segmentation: v1 = 227, **v1-1 = 239**, v1-2 = 176, v1-3 = 193. v1-1
  recommended. Subject-themed kit (Science/Math/P.E./Language/Music); agreed
  design is a full five-mode R-Shift cycle with the sibling assists on side
  special tied to the current mode. Figures are 48–52px against MagiRed's 88 —
  no cross-sheet borrowing without a rescale. **Not built.**
- `roster_test.js` takes several minutes at 18 fighters (324 matchups). Run it
  detached.
- ShiShi walk/run are stance poses, not a drawn cycle.
- LupinRed's `grab` anim (Magic Hand) is now used only as the Strike's wind-up.
