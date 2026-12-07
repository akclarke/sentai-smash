# Sentai Smash — Notebook Update, 2 Aug 2026

Covers the LupinRed / Patren1gou integration, the ShiShiRed reslice, and the
MagiRed / BoukenRed sprite rebuild. The headline is that **three separate
"badly sliced" reports all traced back to the same root cause**, and the fix is
now general rather than per-character.

---

## 1. The slicing lesson — read this before touching any new sheet

`slice_grid.cell_image` grows a search window past each nominal cell and keeps
whichever connected blob has its centroid inside. That is the wrong default for
these sheets, and it produced the truncation seen on MagiRed and BoukenRed.

**Three distinct kinds of near-background pixel were reading as sprite content
and bridging one pose to the next:**

| Sheet | Chrome drawn as | Distance from key | Why it slipped through |
|---|---|---|---|
| MagiRed / BoukenRed | grid lines in *lighter magenta* `(244,16,246)` | ~20 | exactly the alpha threshold, so it flickered in and out column by column |
| MagiRed / BoukenRed | row rules in *washed-out pink* `(254,146,253)` | large | not saturated enough to read as magenta, not white enough to read as a pale rule |
| ShiShiRed | move captions in small white type | n/a | inside the sprite area, so it welded onto whatever pose sat under it |

Once chrome is removed properly, none of the per-cell override tables are
needed. Frames requiring hand-substitution went **68/72 → 2** on MagiRed and
**77/77 → 2** on BoukenRed.

### The rule that identifies washed-out chrome
Red and blue stay locked together while green sits well under both. No sprite
colour on these sheets does that — white boots have all three equal, gold has
red over blue. See `lp_prep._strip_gridlines`.

### Which slicer to reach for

- **`lp_seg.runs_grid`** — sheets that draw a real 16-column grid (MagiRed,
  BoukenRed). The grid supplies the candidate cut; the artwork decides exactly
  where it lands, by searching a few px either side for the emptiest column.
  Pure gap segmentation collapses these rows (fire trails run unbroken across
  cells); pure cell slicing clips the walk/run poses, which overhang.
- **`lp_seg.runs_in`** — hand-edited sheets with no usable grid (ShiShiRed,
  LupinRed v1, Patren). Cuts on content gaps only. **`split_wide` defaults to
  False**: the old median-width split assumed evenly-spaced rows and was slicing
  whole supers in half once the sheets were edited by hand.
  - **But LupinRed's rowmap was authored while that split was always on**, so
    its cell indices assume it. `lp_build_lupin.py` therefore passes
    `split_wide=True` explicitly. If a build suddenly reports an empty cell that
    used to exist, this is the first thing to check — the indices shift when the
    splitter's behaviour changes underneath a map.
- **`lp_seg.cell_win`** — explicit pixel windows, for rows where the art
  physically connects pose to pose (Lupin's Magic Hand shaft) or where a colour
  filter has to drop a training dummy.

### A rowmap can be wrong independently of the slicer
BoukenRed's sheet draws its ground normals as **two** rows, `2A BOUKENBO` and
`2B SURVIBLADE`. The old rowmap treated the sheet as 12 rows with both kits in
one, so every Surviblade normal was read out of the Boukenbo row's trailing FX
cells, and everything from `heavy` down was off by one row. Always confirm the
row count against the sheet's own labels before trusting a map.

---

## 2. Roster — now 18

`ryusoul, boon, gozyu, gozyuw, mega, time, racer, geki, magired, boukenred,
gored, hurricane, shinken, deka, shishi, don, lupin, patren`

### LupinRed (Kaitou Boost) — new
Built from **both** v1 sheets: `lupin-red-1.png` as the 62px base, frames from
`lupin-red.png` downscaled 0.795 nearest. `lupinred.png` is v2 and is not used.

- **Kaitou Boost** — 3 slots, independent regen (2.7s/slot vs Patren's 3.3s,
  preserving the sheet's 8:10 ratio). Every directional special spends one.
- **R-Shift = Thief Dash** (sheet `lupin-red-1.png` row 14, 7 frames). He closes
  low and fast and takes it on the way through; `def.steal` fires the mark and
  the robbery on contact. Victim takes the Lupinranger V, their gauge empties,
  their R-Shift goes dead for 7s, Lupin banks 2 slots. The drain clears every
  field a mechanic can bank rather than switching on `c.mech`, so **a fighter
  added later is robbed correctly with no new code**. Marked fighters also bank
  nothing while marked, or the stealing hit immediately refills what it took.
  - Was the Magic Hand claw (sheet A row 10) with the dash only playing as the
    follow-through. Now the move and its payoff are one continuous motion, and
    `stealMechanic` no longer restarts the animation from frame zero if he is
    already dashing. Short startup, long lunge — the dash *is* the commitment,
    so a whiff leaves him past you with recovery to sit through.
- **BACK+X = Itadaki Do-Do-Do Strike, now a command grab.** The Magic Hand claw
  (sheet A row 10 — the only place those frames are used) opens it. Seize on
  contact and the three-copy blast is guaranteed at point blank; whiff and it
  ends early with `STRIKE_WHIFF_REFUND = 2` of the three slots handed back.
  - **Why it changed.** It used to be 20 frames of startup, ground only, all
    three slots — roughly eight seconds of banking — fired as a screen-crossing
    arrow that could miss outright. The riskiest resource spend on the roster,
    settled on a single read. A grab is also the honest shape for a move whose
    name means "I'll take that".
  - The payoff applies damage **directly** rather than through the projectile.
    A projectile spawned at point blank on a victim already in hitstun reads as
    a whiff about half the time; the arrow still spawns, but for show and chip.
  - `A.paid` on the live attack marks a seize that cashed, so the refund branch
    in the phase machine can tell a whiff from a catch.
- **Cyclones follow intent, not the sheet's labels** — the sheet has them
  swapped. `CYCLONE RISE` = airborne (spin sprites), his recovery, multi-hit.
  `CYCLONE FALL` = ground only (column sprites), multi-hit, and the one carrying
  knockback (`fin base 15 / scale 0.16` vs Rise's `7 / 0.03`). Grounded Up+X
  hop-cancels into the Rise so the input is never dead.
- **BACK+X** — new global input branch, ground only, spends all 3 slots.
  Nobody else binds it.
- Neutral heavy launches the 3-frame Dial Fighter. Heavies could not carry
  projectiles before; now one with `def.proj` can.

### Patren1gou (Keisatsu Boost) — new
Mirror of Lupin: slower regen, more damage. `Dame! Zettai Giri` has real super
armour (new engine feature — eats knockback and hitstun, not damage). Splash
Buster applies slow; Crane Hook reuses `role:'ret'` to drag on the return leg.

### ShiShiRed — resliced as a **merge**, not a rebuild
Neither v1 sheet draws a jump row, so `jump/jumpapex/jumpfall/jumpstart/landing`
are carried over pixel-for-pixel from the previous atlas. Normals off
`shishi red.png` (the better draw), everything else off `red2` (the only one
with a dedicated meteor row).

**Meteor colours now encode the star tier** — what falls tells you what you
paid. Tier is captured *before* the spend in `luckyEnhance`:

| Stars | Palette |
|---|---|
| base | red |
| 1 | red / blue / green |
| 2 | + black |
| 3 | all seven cycling |

Locomotion caveat: neither sheet draws a walk or run cycle, so those are stance
poses that read as motion. Replace them the day a real cycle exists.

### MagiRed / BoukenRed — team palette swaps

Both sheets carry a `TEAM PALETTE REFERENCES` row, so the alt skins are
**measured off the sheet's own art** rather than guessed hue rotations. See
`lp_palettes.py`. MagiRed gains GREEN / BLUE / YELLOW / PINK, BoukenRed gains
BLACK / BLUE / YELLOW / PINK.

Two gotchas worth remembering when sampling a palette row:

- **Chroma despill leaves a dark `h≈300` fringe on every outline.** On the
  darker teammates it out-votes the real suit pixels and the measurement comes
  back as magenta. Excluded by dropping `288–312°` at low saturation and
  lightness.
- **The dark teammates hand you the wrong colour twice over** — shadow tones on
  BoukenPink read as gold trim, because her suit is mostly black with pink
  accents. Read the top three hue bins, not just the mode.

Two deliberate departures from the reference art, both recorded in
`palettes.json`:

| | Why |
|---|---|
| MagiPink is synthesised, not sampled | the sheet's fourth reference is a **dark variant, not MagiPink** — no pink exists on that row. Built to match the measured spread of the other three. |
| BoukenPink is lifted well above the reference | the reference is near-black with pink accents; copied literally it is indistinguishable from BLACK in a four-player match. |

BoukenBlack needed a second pass: the first attempt measured a `-0.05` lightness
drop and rendered grey, because the mono-lightness average includes the white
chest and boots. Pushed to `-0.13 / satMul 0.10`, which lands the suit at median
lightness 0.16 against the base's 0.26.

Verified by hashing each recoloured sheet — all five variants per character are
distinct, so the colour picker never offers a choice that does nothing.

### MagiRed / BoukenRed — rowmaps rewritten
Beyond the slicing fix, MagiRed's map was pointing its **specials at plain
standing poses** and its normals at FX fragments between the poses. Rewritten
off the resliced contact sheets: characters only in the anims, effects moved
into the fx block where the engine can scale and tint them separately.
`castneutral` now shows the wand coming out; `castside` is the full Magipunch →
Fire Screw sequence; `castdown` raises the staff over the sigil.

---

## 3. Engine additions this pass

| Feature | Where | Note |
|---|---|---|
| `groundOnly` / `airOnly` / `hopCancel` on special defs | `dirSpecialCore` | generic, available to any fighter |
| `def.armor` super armour | `applyHit` | damage lands, knockback and hitstun do not, swing is not interrupted |
| `pr.def.slow` | projectile hit path | |
| `strike` attack kind + `spCoolK` | `startAttack` | fifth cooldown slot, so the Strike does not share the down special's |
| heavies may carry `proj` | projectile spawn check | only fires if `def.proj` exists |
| `mechStolen` / `stealMechanic` | mechanic block | |
| `METEOR_TIERS` | `spawnMeteors(p, n, tier)` | |

---

## 4. Process notes — two things that cost real work

1. **The workspace resets between sessions.** A completed ShiShi reslice, the
   meteor tiering and the Lupin cyclone rework were all lost because they were
   only synced at the end. **Sync to the mounted folder incrementally**, not as
   a final step.
2. **Delivering as a zip strands the loose sources.** The MagiRed/BoukenRed work
   shipped as `magired-integration.zip` / `boukenred-integration.zip` plus a
   regenerated HTML, but `sentai-smash-current/` was left at 16 fighters — so
   the next session started from a stale tree. Write into the working folder.

Also: **`mcpmarket-me:sprite-processing` (PixelForge `process_sprite`) is still
not connected.** Confirmed again via tool search. The project's own PIL pipeline
is doing this work.

---

## 5. Open

- **FiveRed** — 4 v1 sheets, ~26 rows each, the most ambitious art in the
  project. Pose counts after clean segmentation: v1 = 227, **v1-1 = 239**,
  v1-2 = 176, v1-3 = 193. v1-1 recommended. Kit is subject-themed
  (Science / Math / P.E. / Language / Music); agreed design is a full five-mode
  R-Shift cycle with the sibling assists on side special tied to the current
  mode. Figures are 48–52px against MagiRed's 88 — no cross-sheet borrowing
  without a rescale. **Not yet built.**
- `roster_test.js` takes several minutes at 18 fighters (324 matchups). Run it
  detached, not inline.
- ShiShi walk/run are stance poses, not a drawn cycle.
- BoukenRed `light1` / `blight1` are two-frame; the sheet has little else usable
  in those columns.
