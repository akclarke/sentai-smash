# Zenkaizer (Kaito Goshikida) — Implementation Summary

Registered as `CHARS['zenkaiser']`, mechanic `kikai_gear`, 22nd entry on `ROSTER`.
Build and all four suites green: `build.py`, `smoke_test.js`, `roster_test.js`, plus a new
`zenkaiser_test.js` (116 checks) covering the mechanic itself.

---

## 1. Three places the wiring guide does not match the repo

These are stated up front because the guide reads as authoritative and each one would
otherwise look like a defect in this work.

| The guide says | What is actually true |
| :--- | :--- |
| `assets/zenkaiser/sheet.png`, **1024 × 4480**, 16 × 28 uniform 64×160 cells, `#FF00FF` key | No such file existed. The art is `zenkaiser -2.png` in the repo root: **948 × 1659**, **27** rows of **uneven** height (45–70px), 15 header columns, key `rgb(230,9,219)` after lossy compression |
| "Configure the rowmap arrays in `atlases.js`" | `atlases.js` is a **generated** file — `build.py` writes it from `assets/<id>/` + `rowmaps/<id>.json`. Hand-editing it would be overwritten by the next build. The frame map went in `rowmaps/zenkaiser.json` |
| "Assert `ROSTER.length === 20`" | The roster was already **21** before this work (ToQ 1gou was the 20th→21st). With Zenkaizer it is **22**, and `roster_test.js:33` was updated to 22. Asserting 20 would fail on the pre-existing roster, never mind the new fighter |

Two smaller ones, both followed rather than argued with:

* The guide puts the gear **swap** in `dirSpecialCore`. In this engine `R-SHIFT` is routed
  to `mechAction(p, inp)` and `dirSpecialCore` only ever sees `X`. The swap is in
  `mechAction`; `dirSpecialCore` does what the guide's own hook table says it does —
  routes `X` to the slotted gear's specials.
* The guide's signature is `mechHUD(p, ctx, x, y)`. The engine's `mechHUD(p)` returns a
  **descriptor** (`{icon,label,sub,col,meter,ready,…}`) that one shared renderer draws, so
  every fighter's plate stays aligned. Zenkaizer returns a descriptor with a new `buckle`
  flag; `drawBuckleSocket()` is the drawing half.

### Two more spots where the SHEET's own captions are wrong

The frame map follows the **art**, not the caption, and `rowmaps/zenkaiser.json` records
why in `_rowlabels`:

* The band captioned **ROW 14 MAGINE GEAR SPECIALS** draws the **blue Vroon** gear
  normals — engine housings, concrete rubble underfoot. There is no separate Vroon-normals
  band, so row 14 is wired as Vroon's normals.
* Magine's *specials* therefore come off **row 13**, which carries both her cast poses and
  the star-sigil and smoke-puff FX the two moves need.

---

## 2. Grid-slice parameters and frame mappings

### Final parameters (`slice_zenkaiser.py`, measured by `probe_zenkaiser.py`)

```
source        zenkaiser -2.png   948 × 1659
key           rgb(230, 9, 219)   (read off the art, not assumed)
gutter        x   0 ..  99       closed by a full-height vertical rule at x=99
header        y   0 ..  32       underlined at y=31
right edge    x 946              the outer border
row bands     27, listed as explicit (y0,y1) pairs — heights run 45..70px and the
              finisher row is drawn taller, so a uniform division is impossible
indexing      [row, figure] — the Nth content cluster in a row, NOT a grid column
gap           5px default; 3–4 on dense rows (GAP_ROW)
pitch         PITCH_ROW on the seven rows whose poses OVERLAP
despill       RIM ONLY, 2px
```

Unlike ToQ #1's sheet, the rows here separate on **clean magenta gaps** rather than white
rules, so no lattice erasing is needed beyond the gutter, header and border.

**`PITCH_ROW` is the one new idea.** Super Zenkaizer carries the Tenlance horizontally and
it reaches well into the next pose along, so ROW 17 reads as two runs of 273px and 372px —
and `slice_toq1.py`'s median splitter never fires, because it needs three runs to have a
median. Where a pitch is given, any run wider than 1.55× it is cut into `round(w/pitch)`
pieces at its emptiest interior columns regardless of how few runs the row has. Seven rows
use it: 6, 15, 16, 17, 19, 22, 23. Row 23 needed 58 rather than the row's apparent 92 —
at 92 three cells came out holding two figures each (verified by dumping the row).

### Frame map — `rowmaps/zenkaiser.json`

79 animations, 192 frames, `scale 1.6538` → **86.0px drawn idle height**, identical to ToQ
1gou, RyusoulRed, MegaRed, TimeRed and ShinkenRed, and dead centre of the roster's
66–91.8px range.

| Anim | Cells | Anim | Cells |
| :--- | :--- | :--- | :--- |
| `idle` | R0 f0–5 | `block` / `stance` | R5 f1 / f0 |
| `walk` | R0 f6–10 | `hurt` / `hurtheavy` | R5 f2–4 / f4–6 |
| `run` | R1 f0–3,5 | `downed` / `getup` | R5 f7–8 / f9–10 |
| `jumpstart`/`jump`/`jumpapex`/`jumpfall`/`landing` | R1 f6 / f7 / f8 / f9 / f10 | `geartlinger` / `crank` | R6 f0–1 / f4,5,7 |
| `light1`/`light2`/`light3` | R2 f1–2 / f3–4 / f5–6 | `vault` / `secchan` | R7 f0–2 / f3–4 |
| `crouchatk` / `heavy` / `dashatk` / `uptilt` | R2 f8–9 / R3 f0–2 / R3 f4 / R3 f5–7 | `gearswap` + 4 medals | R8 |
| `nair`/`fair`/`bair`/`uair`/`dair` | R4 f0–1 / f2–3 / f7,6 / f5 / f4 | `juranjab` / `juransword` / `juranshield` | R9 / R10 |
| `gaonjab` / `gaonclaw` / `gaonfang` | R11 / R12 | `maginejab` / `fortune` / `illusion` | R13 |
| `vroonjab` / `vroonheavy` | R14 | `pickhammer` / `turbodash` | R15 f2,0 / R14 f7,6 |
| `superup` | R16 f0–8 | `superidle`/`superwalk` | R17 |
| `superrun`/`superjump`/`superfall`/`superland` | R18 | `lance1..3`, `lanceheavy`, `lanceup`, `lancelow` | R19, R20 |
| `supernair`…`superdair` | R20 | `superblock`/`superhurt`/`superdowned`/`supergetup` | R21 |
| `superbuster` / `kaijudrill` | R22 | `superkick` | R23 f0–5,7,10 |

Deliberately unreferenced as fragments a neighbouring prop leaves behind: R1 f4, R13 f6,
R18 f5/f8, R19 f2, R23 f9/f11/f12/f13. `roster_test.js` rejects any atlas frame under
12×14 and reports **no sliver frames anywhere**.

### Rows 24–26 extracted as standalone FX

26 sprites via `extract_zenkaiser_fx.py`, all `zen`-prefixed — `FX_NAMES` is one flat
namespace and `claw`, `ring`, `slash` and `drill` were already GekiViolet's, RyusoulRed's
and MegaRed's art. The one exception is **`zen_bullet`**, which the guide names outright.

```
zen_bullet zenbullet2          Geartlinger rounds            (R24 f0, f2)
zenradar zenradar2             Secchan's radar rings         (R24 f10, f5)
zenslash zenslash2             Juran crescent + burst        (R24 f11, f12)
zenclaw                        Gaon shred bolts              (R24 f13)
zenstar zenstar2               Magine fortune sigils         (R24 f16, f14)
zenrubble                      Pick Hammer floor fracture    (R25 f0)
zendrill zendrill2             Super Buster missiles         (R25 f1, f2)
zenlance zenlance2             Zenkai Tenlance, thrown       (R25 f4, f3)
zenspiral zenspiral2           ZenKaijuDrill spin            (R25 f6, f7)
zengeartlinger                 the blaster                   (R26 f0)
zenbuckle zenbucklelit         the Zenkai Buckle             (R26 f4, f3)
zengear{juran,gaon,magine,vroon}   the four medals           (R26 f6–9)
zenvroon zensmoke zensecchan   locomotive, teleport puff, Secchan   (R15 f5, R13 f10, R7 f6)
```

Each is hard-alpha cut at 128 and rim-repaired, the same treatment `dehalo.py` gives
sheets, so no part-transparent magenta pixel survives onto a bright stage.

**Every `zen*2` sprite is the second frame of something, and all of them are wired.** The
sheet drew each projectile twice — the gear round head-on and edge-on, the Tenlance at
full throw and mid-drill, the star sigil at two radii, the drill bit at two rotations — so
each shot carries a `frames`/`fstep` loop rather than a single still:

| Shot | Frames | `fstep` |
| :--- | :--- | :--- |
| Geartlinger round | `zen_bullet` → `zenbullet2` | 3 |
| Fortune Spell sigil | `zenstar` → `zenstar2` | 7 (a trap, not a tracer) |
| Super Buster missile | `zendrill` → `zendrill2` | 2 |
| Zenkai Tenlance (finisher) | `zenlance` → `zenlance2` | 3 |
| Juran crescent (`arcfx`) | `zenslash` → `zenslash2` | 3 |
| ZenKaijuDrill spiral (`arcfx`) | `zenspiral` → `zenspiral2` | 3 |
| Secchan's radar rings | `zenradar` ⇄ `zenradar2` | 4 |

`zengeartlinger` is now what forms in his hands during the base neutral's wind-up — the
blaster, rather than the round it fires. That leaves **nothing extracted unreferenced**,
and `zenkaiser_test.js` asserts it by walking the whole char def and diffing against the
`zen*` entries in `FX_NAMES`.

**One engine change was needed for this.** `drawProjectile` stretched every frame to the
FIRST frame's `pr.w`/`pr.h`, which is fine for the existing sets (`gwhowl0..3`, `huball*`)
because their frames are the same size — but Kaito's pairs are deliberately different
shapes, and a 25×17 edge-on gear squashed back into a 26×26 box is not a tumble. Each
frame now draws at its own natural size × `pr.sc`, with `grow`'s ratio still applied.
`pr.w`/`pr.h` stay the collision box. For every same-size set this is a no-op, since
`img.width * pr.sc` **is** `pr.w`.

The **rainbow platform is drawn procedurally** rather than cut from the sheet: R7 f2 is
Kaito *plus* his rainbow in one cluster, so shipping it as the platform art would have put
a second Kaito on every vault. `drawRainbows()` paints six pulsing bands instead, which
also gets the "flashing" the guide asks for for free.

---

## 3. The mechanic

`ZEN_GEARS` is a five-row table — the same shape `TOQ_COLOURS` uses, so the HUD, the
passives, the specials and the swap all read one row and cannot disagree.

| Gear | Input | Passive on normals | X-Neutral | X-Side |
| :--- | :--- | :--- | :--- | :--- |
| ⚪ Base | R-SHIFT | — | GEARTLINGER RAPID FIRE (3-round `volley`) | CRANK TACKLE (`armor` startup) |
| 🔴 Juran | ▼ | **+12% melee**, **+4f hitstop** | JURAN SWORD (14 dmg, `shieldMul 1.8`) | JURAN SHIELD (**true super armour**) |
| 🟡 Gaon | ▶ | **multi-hit** (`rehit`), **−2f recovery** | GAON CLAW (5 hits, `shieldMul 2.2`) | GAON FANG (pounce grab) |
| 🌸 Magine | ▲ | **45f low-gravity float** on the victim | FORTUNE SPELL (homing, `wolfhome`) | *(keeps Crank Tackle)* |
| 🔵 Vroon | ◀ | **+30% shield-break**, **+6f block-stun** | PICK HAMMER (buries) | VROON TURBO DASH (`bulldoze`, `drag`) |

Magine is the one gear that redraws **▼+X** instead of the side: MAGINE ILLUSION replaces
SECCHAN ALERT! on the same 20-frame absorb window, and teleports him behind the attacker
rather than dizzying them.

A gear that does not redraw an input **keeps the base form's move** — Gaon has no ▼+X of
its own, so Secchan is still there to answer with.

**SUPER ZENKAIZER** — `R-SHIFT + C` at a full ZenKaiju gauge, or `Z+X` (which also fires
the SUPER ZENKAI SUPER KICK). 360 frames of ×1.25 weight, ×0.75 damage taken, true super
armour on every heavy, and the Zenkai Tenlance in place of his fists. `zenKit()` merges
base → gear → install in that order, so slotting a gear mid-install does **not** put the
fists back.

### Where each hook does its work

| Hook | What Zenkaizer does in it |
| :--- | :--- |
| `initMech` / `freshMech` | `type`, `gearState`, `gearIdx`, `swapCd`, `secchanParry`, `superTimer`, `swordHits`, `zenkaiju` |
| `updateMech` | ticks `swapCd` and `superTimer`, ejects the install and reverts, sheds green/silver sparks while transformed and the gear's own tint otherwise, builds the gauge in neutral |
| `feedInstall` | consumes `applyHit`'s existing 0.30-dealt / 0.22-taken split; stops charging while the install runs |
| `dmgMul` | Juran's +12%, melee only |
| `mechHUD` | the Zenkai Buckle plate: gear medal in a drawn socket, five sockets as pips, plain 0–100 ZenKaiju bar |
| `startAttack` | resolves EVERY normal through `zenKit` (not just heavies), and applies Gaon's `rcCut` |
| `dirSpecialCore` | routes all four X inputs through `zenNeutral/zenSide/zenUp/zenDown` |
| `mechAction` | the gear swap, and the install on `R-SHIFT + C` |

Damage **taken** (`zenTakenMul`) and weight (`weightOf`) are deliberately *not* in
`dmgMul` — that is the attacker's multiplier, and folding a victim property into it would
have made Super Zenkaizer hit 25% softer instead of taking 25% less.

---

## 4. Engine additions

Kept minimal and default-inert for everyone else:

* `zenTakenMul(victim)` / `weightOf(p)` — 1.0 and `c.weight` for every other fighter
* `def.bulldoze` / `def.drag` / `def.bury` / `def.fang` / `def.swordHit` / `def.secchan` /
  `def.illusion` / `def.rainbow` — new riders alongside the existing `stuns`, `slow`,
  `burn`, `shieldMul`
* `p.secchanT` / `p.secchanKind` / `p.floatT` — the absorb window and the float status
* `rainbows[]` + `spawnRainbow()` / `updateRainbows()` / `drawRainbows()` — a genuine
  `PLATFORMS` solid, taken off both lists when it expires
* `drawSecchan()` — the radar shield and the cape, drawn in FRONT of the fighter the way
  ToQ's crossing gate is
* `drawBuckleSocket()` — the HUD socket the gear medal drops into
* `ZEN_SUPER_ANIM` — the shared-pose remap (below)

### Three defects found and fixed on the way

1. **The mech state bag was written out three times** — in `initMech`, inline in
   `makePlayer`, and again in `koPlayer` — and they had drifted. The copy that actually
   runs in a match (`makePlayer`'s) and the one a KO rebuilds (`koPlayer`'s) were both
   **missing every IMAGINATION field**, so ToQ 1gou's gauge came up `undefined` and went
   `NaN` on the first tick, in every real match and after every lost stock. All three now
   call one `freshMech(c)`. This was pre-existing and unrelated to Zenkaizer, but his
   fields would have landed in exactly the same hole.
2. **The parry window was not a commitment.** `secchanT` was not in the `free` gate, so he
   could walk and swing during the 20 frames, and the movement code overwrote the brace
   pose with `idle` on the frame it was set. Both fixed, narrowly scoped to `secchanT`.
   (`counterT` and `reflectT` have the same pose-overwrite characteristic; those are
   pre-existing and were left alone.)
3. **The CPU never touched the mechanic.** `cpuThink` has a shared want-list that fires
   `tapMech` for the cycle-style mechanics, plus a bespoke branch for ToQ's Norikae
   Transfer because that one is keyed to a DIRECTION. Zenkaizer is direction-keyed too and
   had **no branch at all**, so a CPU Kaito fought every match in base form, never
   installed, and could never reach a two-button finisher. He now has:
   * a gear read — far → Magine (the spell homes), point-blank → Gaon (fast multi-hit),
     mid-range vs a fresh opponent → Vroon (crush the guard, bury them), mid-range vs a
     softened one → Juran (damage)
   * `R-SHIFT + C` to install at a full gauge, gated so it does not preempt the finisher
   * a `Z+X` branch alongside ToQ's, since every other AI path returns a single button

   Measured over four matchups (vs ShinkenRed, GokaiRed, RyusoulRed, DekaRed):
   **47 gear swaps, all five stances reached, 4 installs, 3 finishers.** The first cut
   gated Vroon on `foe.shielding` alone — the obvious reading of "guard crusher" — and it
   **never fired once**, because a CPU opponent almost never holds shield; the test now
   asserts all four Kikainoids are reached rather than merely that swapping happens.
4. **Super Zenkaizer walked around in the base suit.** His attacks name their own frames
   through `superKit`, but `idle`/`walk`/`run`/the jump arc/`block`/`hurt` are picked by
   NAME in the anim selector, so the `super*` rows I had sliced and mapped were never
   reached. `ZEN_SUPER_ANIM` remaps them while the install is up.

---

## 5. Balanced frame multipliers

| Constant | Value | Reasoning |
| :--- | :--- | :--- |
| `ZEN_SWAP_COOL` | 15f | per the guide; matches Norikae Transfer's 15f and the other swaps' 20f |
| `ZEN_BUILD` | 0.06/frame | +3.6%/sec in neutral — a full bar in ~28s of pure spacing, so combat is much the faster route. Half ToQ's rate because Kaito's payout is a 6s install, not a 50%-cost projectile |
| `ZEN_SUPER_NEED` / `DUR` | 100 / 360f | the guide's 100% gate and 6-second install |
| `ZEN_SUPER_WEIGHT` / `REDUCE` | 1.25 / 0.75 | the guide's +25% / −25% |
| `ZEN_JURAN_DMG` / `STOP` | 1.12 / 4f | the guide's +12% and 4 frames |
| `ZEN_VROON_SHIELD` / `BLOCK` | 1.30 / 6f | the guide's +30% and 6 frames |
| `ZEN_GAON_RC` | 2f | the guide's 2 frames |
| `ZEN_MAGINE_FLOAT` / `ZEN_FLOAT_GRAV` | 45f / 0.42 | the guide's 45 frames; 0.42 gravity is the share that makes the juggle real without making them hang |
| `ZEN_SECCHAN_WINDOW` / `DIZZY` | 20f / 45f | the guide's 20 and 45 |
| `ZEN_SWORD_CHAIN` | 3 | `swordHits` is the state the guide asks be tracked; three is what it buys |
| `ZEN_RAINBOW_DUR` | 150f | same as the Red Ressha Vault engine — long enough to be a stage tool, short enough not to reshape the stage |

Frame data sits deliberately inside the existing cast's envelope: jab `3/3/5`, third combo
stage `5/5/12`, heavy `11/5/16`, specials 54–100f cooldowns — all within a few frames of
ToQ 1gou's and GokaiRed's, whose kit shapes his most closely resembles. The two deliberate
outliers are the **Vroon Turbo Dash at 16 active frames** (a committed charge, bought with
the slowest 100f cooldown in his kit) and the **finisher at 900f**, matching GokaiRed's
Fire Galleon Buster and ToQ's Hyper Last Train Crash.

---

## 6. Test suite outputs

| Suite | Result |
| :--- | :--- |
| `python build.py` | `atlases.js` 32,119,814 B — **22 fighters**, 370 fx, 7 stages |
| `node smoke_test.js` | **ALL CHECKS PASSED** |
| `node roster_test.js` | **ALL CHECKS PASSED** |
| `node toq1_test.js` | **ALL CHECKS PASSED** (unchanged, and still green after the bag fix) |
| `node zenkaiser_test.js` (new) | **ALL CHECKS PASSED** — 116 checks |

`roster_test.js` runs `ROSTER.length²`, so the sweep is now **484** permutations, not 441.
Its hard-coded `ROSTER.length===21` was updated to 22; that assertion is the only test edit.

* 484 matchups ran clean · every matchup reached a KO
* all atlases loaded · no sliver frames anywhere · no degenerate frames
* select renders 22 tiles · **grid bottom 448 ≤ 720**
* 4P free-for-all, 2v2, 2v2+FF, 3v1 all reach a winner with KOs+SDs balancing falls

### Browser verification (in-app preview, zero game-code console errors)

* 22 fighters and all 26 `zen*` FX sprites load; `atlases.js` and `game.js` both 200
* drawn idle height **86.0px** — dead centre of the roster's 66–91.8 range
* **every gear's four X inputs** fired and drew across a live match — `geartlinger`,
  `crank`, `vault`, `secchan`, `juransword`, `juranshield`, `gaonclaw`, `gaonfang`,
  `fortune`, `illusion`, `pickhammer`, `turbodash` — with **zero** exceptions and **zero**
  animations missing from the atlas
* the install draws its own suit: `superidle`, `superwalk`, `superrun`, `superfall`,
  `superhurt`, `lance1`, `lanceheavy`, `lanceup`, `lancelow`, `supernair`, `superdair`,
  `superbuster`, `kaijudrill`
* the vault platform is a real `PLATFORMS` solid and paints **14 distinct hues** down one
  column — a genuine rainbow, not a flat bar
* the Secchan/cape overlay paints **4,648 / 4,888 changed pixels** in front of him (measured
  by rendering the same frame with the overlay stubbed out and diffing)
* the HUD buckle plate paints ~4,400 lit pixels and reads `SUPER ZENKAIZER · 6s · ●○○○○`
  while installed
* 800 frames of live CPU-vs-CPU (Zenkaizer vs GokaiRed) with both fighters taking damage,
  no exceptions
* the animated rounds really redraw: sampling only the round's own gold in a 48×48 window
  as it flies gives **157 px average on `zen_bullet` vs 90 px on `zenbullet2`** — the gear
  is visibly tumbling between head-on and edge-on, not just cycling a name
