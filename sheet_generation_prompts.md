# SENTAI SMASH — Sprite Sheet Generation Prompts v3

Eight prompts, one per remaining fighter. Each sheet slices with `slice_grid.py` and
maps to the engine's real animation names with no hand-fixing.

**How to send one:** paste **Section A + Section B + the character's block from
Section C**, and attach that character's reference photo. Nothing else is needed.

---

## What changed in v3, and why

### 1. Background is now a magenta chroma key, not black

You suggested white. I measured it against the roster and white is the *worst* of the
three — here is the closest any fighter's own art gets to each candidate background
(lower means the key eats real pixels):

| fighter | black | white | magenta |
|---|---|---|---|
| ryusoul | 21 | 10 | 129 |
| geki | 4 | **0** | 94 |
| mega | 13 | 10 | 131 |
| time | 14 | **0** | 131 |
| racer | 15 | 2 | 133 |
| gored | 20 | 5 | 134 |
| shinken | 53 | **0** | 132 |
| hurricane | **0** | 1 | 130 |

Black collides with outlines and dark armour — that is why GozyuWolf's dark navy
checkerboard survived keying. White collides with gloves, boots and helmet highlights —
that is exactly what produced HurricaneRed's grey fringe. **Magenta never gets closer
than 94**, because no sentai suit contains pure magenta.

So: `#FF00FF` background. The slicer reads the background off the sheet border and keys
against it automatically, so black sheets still work and you can mix formats.

### 2. Effects are baked into the attack frames — with one exception

You are right that this is simpler, and it removes the whole class of bug we just hit
(a caption and a spare fighter baked into `rekkaslash.png`, a missing sprite painting a
red rectangle). So: **slash arcs, flame trails, impact bursts and aura all get drawn
into the character's own frame.**

The exception is **projectiles**, which must stay in their own cells — a fireball leaves
the fighter's hand and travels independently, so the engine has to draw it separately at
its own position. Same for **mechanic auras**, which the engine tints and scales by tier.

The rule in one line: *if it moves with the body, paint it on the body; if it leaves the
body, give it its own cell.*

### 3. Every row is an engine animation name

Rows 0-5 are identical for all eight fighters — that is the shared kit the engine
expects. Rows 6+ are that character's specials. `rowmaps/standard.json` already matches
rows 0-5, so those slice with zero configuration.

---

## Section A — FORMAT SPEC (paste into every prompt)

```
STRICT LAYOUT FORMAT — a slicer reads this sheet, so the geometry is not optional:

- Canvas 1254x1254. Background PURE MAGENTA (#FF00FF) everywhere, including inside
  every cell and behind every figure. No gradients, no vignette, no drop shadows on
  the background, no ground shadows under the feet.
- Exactly 16 COLUMNS of equal width. The column pitch must be identical on every
  row: column 7 on row 0 starts at the same x as column 7 on row 9. Rows that drift
  out of alignment cannot be sliced.
- A thin header strip at the very top numbering the columns 0-15, centred over each
  column, in white. Nothing else in that strip.
- Row labels ONLY in a left margin outside the grid (~125px wide), in white.
  NEVER put text, numbers, captions, arrows or input notation inside the cell area.
- ONE figure per cell. A clear band of pure magenta on all four sides of every
  figure. Figures must never touch, overlap or bleed into a neighbouring cell.
- Effects that belong to a move — slash arcs, flame trails, impact sparks, wind,
  energy wrapping the body — are DRAWN INTO THE SAME CELL as the figure performing
  the move, and must still fit inside that cell with magenta around them.
- Effects that LEAVE the body — projectiles, thrown weapons, summoned vehicles or
  beasts, and mechanic auras — go in their own separate cells where the row says so,
  one per cell, fully inside the cell.
- Consistent floor baseline within each row: feet at the same height in every cell.
- Consistent figure scale across the whole sheet, ~48-55px tall standing.
- PROPORTIONS: an athletic adult build, roughly 6 to 6.5 heads tall. The head is
  about one sixth of the standing height. Long legs, defined torso, adult stance.
  This is NOT chibi, NOT super-deformed, NOT a big-head style. If the head reads as
  a third of the body or the legs look stubby, the proportions are wrong.
- Rows separated by a clear magenta horizontal gap. No boxes, frames, rules or
  divider lines anywhere on the sheet.
- No lying-down poses. No cropped, partial, fragmented or duplicated figures.
- If a row needs fewer than 16 cells, leave the rest pure magenta. Do not stretch
  the content to fill the row.
```

## Section B — SHARED ROWS 0-5 (paste into every prompt)

```
ROWS 0-5 are the standard kit and are the same for every fighter.

ROW 0  IDLE & MOVEMENT
  0-5   six-frame idle breathing loop, weapon at rest
  6-9   four-frame walk cycle
  10-15 six-frame run cycle, lower stance, arms driving

ROW 1  JUMPING
  0-2   jump squat, crouching to load
  3-4   leaving the ground
  5-6   apex, legs tucked
  7-9   descending
  10-12 landing, absorbing the impact
  13-15 (magenta)

ROW 2  GROUND CHAIN
  0-1   jab, first hit
  2-3   second hit, stepping in
  4-6   third hit, the finisher of the chain
  7-9   dash attack, a running lunge
  10-11 low sweep from a crouch
  12-15 (magenta)
  Draw each move's arc INTO its own cell, wrapped around the limb or weapon.

ROW 3  HEAVY
  0-4   one big committed swing: wind-up, swing, follow-through
  5-15  (magenta)
  Its impact burst is drawn into the follow-through cells.

ROW 4  AERIAL ATTACKS
  0-1   neutral air
  2-3   forward air
  4-5   back air, facing away
  6-7   upward
  8-9   downward, spiking
  10-15 (magenta)
  Each aerial's arc is drawn into its own cell.

ROW 5  DEFENCE & DAMAGE
  0-1   guard pose
  2-4   light stagger
  5-7   heavy knockback tumble, still upright, never lying down
  8-15  (magenta)
```

---

## Section C — THE EIGHT CHARACTERS

Each block below is: the opening line, the likeness paragraph, and that character's
rows 6+. Attach the reference photo with it.

**Opening line (every character):**

```
Create a 1254x1254 pixel-art sprite sheet for a Super Sentai fighting game character,
in retro 16-bit game style, matching the attached reference photo.
```

**Likeness paragraph (every character):** use the character's own text below. Always
end it with:

```
Same proportions and the same colours sampled from the photo in every single cell.
If a frame could be mistaken for a generic red ranger, it is wrong.
```

---

### 1. RYUSOUL RED — *Soul Swap*

> **LIKENESS:** UNMISTAKABLY RyusoulRed (Koh) from Kishiryu Sentai Ryusoulger: the red
> knight suit with the white armoured chest plate and shoulder guards, the gold trim and
> gold belt buckle, the black visor shaped like a stylised dinosaur eye under a gold
> crest, the white gloves and boots, and the Ryusoul Changer sword.

```
ROW 6  NEUTRAL — DINO SOUL ARTS
  0-5   drawing a soul and slashing, the summoned dino spirit wrapping his blade
  8-15  (projectile cells) the dino spirit head flying forward, four sizes

ROW 7  SIDE — BRACHIO BUSTER
  0-5   shoulder-firing the cannon, muzzle flare drawn on the pose
  8-15  (projectile cells) the energy shot, four stages

ROW 8  UP — PTERA WING SLASH
  0-5   rising corkscrew slash, wing energy drawn wrapping his body
  8-15  (projectile cells) the ptera wing arc alone, three sizes

ROW 9  DOWN — ALL KNIGHT FINISH
  0-7   the joined knight-arm ramp forming and him riding it down the slope
  8-15  (effect cells) the ramp segments alone, and the final burst

ROW 10 SOUL SWAP (mechanic) — effect cells only, no figures
  0-5   the six dino soul heads as glowing icons, one per cell:
        tyranno red, tricera blue, ankylo yellow, ptera pink, brachio green, saber gold
```

---

### 2. GEKIVIOLET — *Beast Drive*

> **LIKENESS:** UNMISTAKABLY GekiViolet (Gou Fukami) from Juken Sentai Gekiranger: the
> violet-purple suit with the black torso panel and white chest banding, the silver
> wolf-head motif on the chest, the black visor in the angular wolf shape with white
> fang markings, and the violet-and-silver gauntlets.

```
ROW 6  NEUTRAL — BEAST HOWL CANNON
  0-5   bracing and firing the howl, the muzzle blast drawn on the pose
  8-15  (projectile cells) the violet wolf-head blast, four sizes

ROW 7  SIDE — FERAL RUSH
  0-5   the low four-limbed charge, motion streaks drawn onto the body
  8-15  (magenta)

ROW 8  UP — WOLF SPIRIT ASCENT
  0-5   rising spinning ascent, the violet wolf spirit spiralling around him
  8-15  (effect cells) the ascent spiral alone, three sizes

ROW 9  DOWN — WOLF PACK ASSAULT
  0-5   the summoning stance, arms wide
  8-15  (projectile cells) the three running violet wolves, and the pounce impact

ROW 10 BEAST DRIVE (mechanic) — effect cells only, no figures
  0-3   the aura at tier 0, 25%, 50%, 100% — a violet flame silhouette, growing
```

---

### 3. BOON RED — *Boonboom Garage*

> **LIKENESS:** UNMISTAKABLY BoonRed (Taiya Hando) from Bakuage Sentai Boonboomger: the
> red racing suit with the white chest and shoulder armour, the gold trim, the black
> visor in the rounded automotive shape, the steering-wheel motif on the chest, and the
> yellow-and-black hazard striping on the boots.

```
ROW 6  NEUTRAL — BUN BUN CAR
  0-5   the summon pose, arm thrown forward
  8-15  (projectile cells) the red BoonBoomer car driving, four stages

ROW 7  SIDE — COMBINATION DASH
  0-5   crouched launch into a shoulder charge, speed lines drawn onto the body
  8-15  (magenta)

ROW 8  UP — rising uppercut with exhaust flare
  0-5   the rising punch, exhaust fire drawn trailing his fist
  8-15  (magenta)

ROW 9  DOWN — BOONBOOM CIRCLE FINISH
  0-5   planting and detonating, the ring blast drawn expanding around him
  8-15  (effect cells) the ring blast alone, three sizes

ROW 10 BOONBOOM GARAGE (mechanic) — effect cells only, no figures
  0-5   the six garage vehicles as small side-on icons, one per cell:
        van, wagon, dump truck, mixer, dozer, patrol car
```

---

### 4. GOZYUWOLF — *Predator Mark*

> **LIKENESS:** UNMISTAKABLY GozyuWolf from No.1 Sentai Gozyuger: the gold and
> black wolf armour with the red chest plate, the sculpted wolf-head helmet with a
> silver muzzle and red eyes, heavy shoulder pauldrons, and the Tegasword gauntlet
> worn on his hand exactly as in the reference photo. Any alternate colour / palette
> swaps should recolour him to match his fellow Gozyuger team members' colours (their
> team ranger hues), not arbitrary tints.

```
ROW 6  NEUTRAL — HOWL BREAKER
  0-5   rearing back and howling, the blast forming at his Tegasword
  8-15  (projectile cells) the burning wolf-head blast, four sizes

ROW 7  SIDE — WILD RUSH
  0-5   the low predatory charge, motion streaks drawn onto the body
  8-15  (magenta)

ROW 8  UP — rising claw
  0-5   the rising anti-air claw, the claw arc drawn sweeping upward
  8-15  (magenta)

ROW 9  DOWN — WOLF CLAW SLASH (a two-hit slash)
  0-2   first hit: a quick dagger slash, the dagger arc drawn on the pose
  3-5   second hit: the Tegasword swung with the wolf claw, claw trail drawn on the pose
  8-15  (effect cells) the dagger arc and the wolf-claw trail, three sizes

ROW 10 PREDATOR MARK (mechanic) — effect cells only, no figures
  0-3   the hunter's mark glyph: a red crosshair-and-fang sigil, four intensities
```

---

### 5. MEGA RED — *Data Install*

> **LIKENESS:** UNMISTAKABLY MegaRed (Kenta Date) from Denji Sentai Megaranger: the red
> suit with the black chest panel and silver digital trim, the visor shaped like a
> stylised M, the white gloves and boots, and the Digitizer sidearm.

```
ROW 6  NEUTRAL — DRILL SNIPER
  0-5   shouldering and firing the drill rifle, muzzle flare on the pose
  8-15  (projectile cells) the spinning drill bolt, four sizes

ROW 7  SIDE — RISER PUNCH
  0-5   the lunging data-charged punch, energy drawn around the fist
  8-15  (magenta)

ROW 8  UP — GLIDE + rising kick
  0-2   rising kick
  3-5   the glide pose: forward-leaning airborne hover, arms back
  8-15  (magenta)

ROW 9  DOWN — SCREW DRILL SABER
  0-5   the spiral drill thrust, the drill spiral drawn wrapping the blade
  8-15  (effect cells) the drill spiral alone, three sizes

ROW 10 DATA INSTALL (mechanic) — effect cells only, no figures
  0-4   the install aura at 0%, 25%, 50%, 75%, 100% — a green digital wireframe
        silhouette, denser each step
```

---

### 6. TIME RED — *Chrono Access*

> **LIKENESS:** UNMISTAKABLY TimeRed (Tatsuya Asami) from Mirai Sentai Timeranger: the
> white suit with the red chest and shoulder blocks, the black visor in the angular V
> shape, the gold buckle, white gloves and boots, and the Double Vector blade.

```
ROW 6  NEUTRAL — VOLBLASTER
  0-5   two-handed aim and fire, muzzle flare on the pose
  8-15  (projectile cells) the blue energy bolt, four sizes

ROW 7  SIDE — ARROW VECTOR
  0-5   drawing the vector like a bow, energy gathering at the string
  8-15  (projectile cells) the blue arrow, three stages

ROW 8  UP — rising vector spin
  0-5   the rising twin-blade spin, blue arcs drawn spiralling around him
  8-15  (magenta)

ROW 9  DOWN — DOUBLE VECTOR SLASH
  0-5   the twin-blade cross slash, the blue X drawn across the pose
  8-15  (effect cells) the crossed slash arc alone, three sizes

ROW 10 CHRONO ACCESS (mechanic) — effect cells only, no figures
  0-3   a blue clock-face sigil and a blue speed-aura silhouette, activating
        and expiring — NO text of any kind in these cells
```

---

### 7. RED RACER — *Gear Shift*

> **LIKENESS:** UNMISTAKABLY RedRacer (Kyousuke Jinnai) from Gekisou Sentai Carranger:
> the red suit with the white chest and a black racing stripe, the visor shaped like a
> car windshield, the chequered-flag motif, and yellow gloves and boots.

```
ROW 6  NEUTRAL — AUTO BLASTER
  0-5   aim and fire, muzzle flare on the pose
  8-15  (projectile cells) the shot, three stages

ROW 7  SIDE — DRIVING ATTACK
  0-5   the revving shoulder charge, tyre smoke drawn at his feet
  8-15  (magenta)

ROW 8  UP — rising spin kick
  0-5   the rising kick, an orange flame arc drawn trailing the boot
  8-15  (magenta)

ROW 9  DOWN — TWIN SWORD CRASH
  0-5   the dual-blade cross slash, the crossed arc drawn on the pose
  8-15  (effect cells) the crossed blade arc alone, three sizes

ROW 10 GEAR SHIFT (mechanic) — effect cells only, no figures
  0-3   four gear indicators as glowing numerals inside a gear ring:
        1 grey, 2 orange, 3 blue, 4 red — the numeral only, no other text
```

---

### 8. GO-RED — *Lifeline Tether*

> **REGENERATE — the current sheet is chibi.** His existing idle is 20x36px with a
> head roughly a third of his height. Emphasise the proportion rule above: 6 to 6.5
> heads tall, long legs, adult build.


> **LIKENESS:** UNMISTAKABLY GoRed (Matoi Tatsumi) from Kyuukyuu Sentai GoGoFive: the red
> rescue suit with the white chest harness and reflective silver banding, the black
> visor in the rounded rescue-helmet shape, the utility belt, and the V-Boomerang.

```
ROW 6  NEUTRAL — GO BLASTER HYPER
  0-5   braced two-handed shot, muzzle flare on the pose
  8-15  (projectile cells) the hyper shot, four sizes

ROW 7  SIDE — V-BOOMERANG
  0-5   the throwing pose
  8-15  (projectile cells) the spinning V-boomerang, three angles

ROW 8  UP — BRACE JET rising
  0-5   the jet-assisted rise, exhaust flame drawn under his boots
  8-15  (magenta)

ROW 9  DOWN — V-BOOMERANG FIRE SPIN
  0-5   the spinning flame throw, fire drawn wrapping the boomerang
  8-15  (projectile cells) the flaming spinning boomerang, three stages

ROW 10 LIFELINE TETHER (mechanic) — effect cells only, no figures
  0-3   the rescue line: a hook, a taut rope segment, a coil, and the anchor flash
```

---

## Section D — FOLLOW-UP (paste if the first result breaks rules)

```
Fix the following without changing the art style or the character design:
- Every column must line up across all rows: the same column index starts at the
  same x on every row. Re-align any row that has drifted.
- Background pure magenta #FF00FF in every cell, including behind every figure.
  Remove any ground shadows, gradients or panel fills.
- Remove all text, numbers, labels, captions and input notation from inside the
  cell area. Text belongs only in the left margin and the top header.
- Remove every box, frame, rule and divider line.
- One figure per cell with clear magenta on all four sides. Separate any figures
  that touch or overlap.
- A move's own arc stays inside that move's cell. Projectile and aura cells hold
  one effect each, fully inside the cell, with no figure.
- Feet on a single consistent baseline within each row.
- No lying-down poses, no cropped or half figures, no duplicated cells.
```

## Section E — SLICING A FINISHED SHEET

```bash
python3 slice_grid.py refsheets/NEW.png --probe          # confirm bg + grid
python3 slice_grid.py refsheets/NEW.png --dump /tmp/out  # every cell + contact.png
python3 slice_grid.py refsheets/NEW.png --atlas ID --map rowmaps/ID.json
python3 build.py && node smoke_test.js && node roster_test.js
```

`--probe` prints the detected background and grid first — check that line before
anything else. Rows 0-5 match `rowmaps/standard.json`; copy it and append the
character's special rows.


---

## Section F — REGENERATION QUEUE

Two fighters on the current roster need new sheets rather than better slicing:

**GO-RED** — built chibi. Head reads as about a third of standing height against a
roster that averages a sixth. Use his block in Section C with the proportion rule.

**RYUSOUL RED** — his source poster is a dark red figure with a dark cape on a
near-black background, the lowest-contrast combination possible. His armour keys away
as background no matter how the slicer is tuned; `repair_alpha.py` rebuilds the
silhouette but cannot invent detail that keying destroyed. His movement rows have been
resliced from the poster and are correct, but the attack and special panels still carry
frames whose boxes were derived from the eroded mask. A magenta-key regeneration fixes
this at the source.

**HURRICANE RED** is also chibi (JUS-style poster) but currently reads as intentional.
If GO-Red's regenerated sheet looks noticeably more adult beside him, he is the next
candidate.
