# SENTAI SMASH — POC

Platform fighter (Smash-style). Roster: Ryusoul Red, Boon Red, GozyuWolf, Mega Red, Time Red, Red Racer, GekiViolet, GO-Red, HurricaneRed, ShinkenRed.

## Play

**Double-click `SENTAI-SMASH.html`.** That one file is the whole game — sprites and engine are inlined, so it runs from anywhere with no server and no loose files.

> If you get a black screen, you opened `index.html` *from inside the zip*. Windows only extracts the file you double-click, so `game.js` and `atlases.js` never load. Extract the folder first, or just use `SENTAI-SMASH.html`.

The multi-file version (`index.html` + `game.js` + `atlases.js`) is still there for editing. Three modes: **1P vs CPU**, **2P versus** (one keyboard), **CPU vs CPU** (watch mode). ▲/▼ + Z or Enter on the mode screen; ESC backs out of menus or quits a match.

**One player only needs the arrow keys + Z/X/C.** P2 exists but is opt-in via 2P mode.

Files: `index.html` (shell) · `game.js` (engine) · `atlases.js` (embedded sprite data) · `assets/` (editable sprite sources).

| | P1 (default) | P2 (2P mode only) |
|---|---|---|
| Move / Jump / Drop | ◄ ► / ▲ / ▼ | A D / W / S |
| Light / Heavy / **Special** | Z / X / **C** | J / K / L |
| Recovery | ▲ + C in air | W + L in air |
| Shield (hold) | R-SHIFT | SPACE |
| Roll / Spot dodge | R-SHIFT + ◄/► · R-SHIFT + ▼ | SPACE + A/D · SPACE + S |
| Air dodge | R-SHIFT in air | SPACE in air |

Shields have HP (bar in the HUD): they drain while held, take chip from blocked hits, and breaking one leaves you dizzy-stunned. Dodges give invincibility frames; one air dodge per airtime.

Percent damage, knockback scaling, 3 stocks, ring-outs, one-way platforms, alt palette when both pick the same hero.

## Specials

Each fighter's special is on **C**. There's no move-name overlay — the summon *is* the
announcement. The sprite materialises in the fighter's hands during the wind-up, then
launches from that exact point, so the attack always visibly comes out of the character.
A cooldown gauge sits under the shield bar in the HUD.

| Hero | Move | Summon sprite | Behaviour |
|---|---|---|---|
| Ryusoul Red | **TIRANOSOUL** | T-Rex Knight Arm | Forms in his hands, he lunges behind it, and it tears straight forward. |
| Boon Red | **BUN BUN CAR** | BoonBoomer | Three cars are called in from his hands. Each arcs out, drops to the floor, then peels off along the stage. |
| GozyuWolf | **HOWL BREAKER** | Flaming wolf head | Builds at his jaws and is howled forward, swelling as it goes. Highest damage, longest cooldown. |

All three summon sprites are lifted straight off the **SPECIAL ATTACKS** panels of the
original character sheets (`ChatGPT Image *.png`) — the Dino Knight Arms, the BoonBoom
cars, and the Howl Breaker wolf. They live in `assets/fx/` and are extracted by
`extract_fx.py`, which keys the backdrop out (border flood-fill for the solid vehicles,
brightness-keyed alpha for the flame).

Projectiles are spawned at `muzzle(p)` — the fighter's hand point — and the car falls
under gravity until it lands rather than teleporting to the floor. That was the old bug
where a projectile appeared somewhere the character wasn't.

## Dropping in real sprites

The game auto-loads `assets/<char>/atlas.json` + `sheet.png` per character (`ryusoul`, `boon`, `gozyu`) and falls back to placeholders when missing. Atlas format:

```json
{
  "image": "sheet.png",
  "fps": { "idle": 8, "walk": 10, "jump": 6, "attack": 14, "hurt": 8 },
  "anims": {
    "idle":   [ { "x": 0, "y": 0, "w": 64, "h": 64 } ],
    "walk":   [], "jump": [], "attack": [], "hurt": []
  }
}
```

Frames are drawn feet-centered, auto-flipped, and scaled by the atlas `scale` field. Your three sheets are already sliced into `assets/` — and base64-embedded into `index.html`, so it works from a double-click (the `assets/` folder is the editable source; external atlases need a local server: `python -m http.server`). Mirror matches hue-shift P2's sprites.

Currently sliced per character: idle, walk, jump, light attack, hurt/knockdown. Plenty more rows on the sheets (run, dash, block, victory, heavy attacks, specials) can be sliced the same way when the engine grows states for them.

## Roadmap: where to go after HTML

1. **Stay in HTML a bit longer** — cheap iteration while you nail feel: shields/dodges, directional smash attacks, ledge grabs, more stages. The single file is fine up to ~2–3k lines.
2. **Phaser 3 (recommended next)** — same JS skills, real asset pipeline (its atlas format is one step from ours), tilemaps, tweens, scene management, easy web publishing (itch.io). Move here once you have real sprites and >1 stage.
3. **Godot 4 (if it gets serious)** — proper animation state machines, rollback netcode addons, console/desktop export. Port the character data tables (they're engine-agnostic JSON already).
4. **Online multiplayer** — platform fighters need rollback. Options: Phaser + `peerjs` (casual, delay-based), Godot + rollback addon (serious). Keep physics deterministic (fixed timestep, no `Math.random` in gameplay) from now to keep this door open — current code already ticks at fixed 60.


## Known issue: the source sprite sheets are damaged

The generated sheets have a bad third row — the sprite generator produced headless
and recoloured frames there (Ryusoul loses 2, Boon 4, GozyuWolf 6). That row was
originally being sliced straight into the jump animation, which is why heads
vanished mid-air.

`reslice.py` now rebuilds the atlases from the pixels and rejects broken frames
using two tests that actually discriminate on this art:

- **height vs. the idle row** — a decapitated frame is visibly shorter
- **hue histogram vs. the idle row** — catches the frames the generator recoloured (Boon's turn orange)

Surviving frames per character:

| | idle | walk | jump | attack | hurt |
|---|---|---|---|---|---|
| Ryusoul Red | 6 | 7 | 4 | 6 | 1 |
| Boon Red | 6 | 7 | 2 | 4 | 3 |
| GozyuWolf | 6 | 7 | 1 | 4 | 4 |

GozyuWolf's leap row was a total loss, so his jump holds an intact mid-stride pose
instead. **If you can regenerate that third row on the sheets, re-run
`python3 reslice.py` and the jumps get their full animation back.** That's the one
asset fix worth doing before this leaves POC.


## Player count (2-4)

The mode screen now asks two things: **how many FIGHTERS** (2-4) and **how many HUMANS**
(0 = watch mode). Any slot past the human count is a CPU.

One keyboard only seats two people, so the keyboard supplies two seats and every
plugged-in gamepad supplies one more. Which slot gets which device is no longer fixed —
see **Controls: any slot, any device** below. If a slot is bound to a pad that is not
plugged in, the setup screen says so rather than silently giving you a dead slot.

Duplicate picks are handled automatically: the second Ryusoul comes out blue, the third
black, and so on, drawn from the colour skins below.

## Colour skins

The sheets' **PALETTE SWAP** panels are enough -- no extra art needed. But they can't be
used directly: the swap sprites are a different pose from anything in the atlas, and the
sheets are anti-aliased (about 15.6k unique colours across 16k opaque pixels), so neither
a pixel-to-pixel copy nor a colour->colour lookup table is possible.

`extract_palettes.py` instead recovers a *continuous* transform per skin -- rotate the
suit's hue, scale its saturation, shift its lightness -- and the game bakes that onto the
sheet at load time. Trim colours sit outside the hue window and survive untouched, exactly
as they do on the sheet.

| | skins | note |
|---|---|---|
| Ryusoul Red | 6 | blue / black / pink / green / orange / silver |
| Boon Red | 6 | blue / pink / green / orange / silver / black |
| GozyuWolf | 3 | his armour is a continuous gold->red ramp rather than suit-plus-trim, so he simply doesn't swap as cleanly |

The recolour window is per-character and has to be: Ryusoul and Boon have gold/white trim
~40 degrees off their suit hue, so the window stays tight to protect it. GozyuWolf's gold
and red are one costume, so his whole ramp has to move together.

## Second special: DOWN + C

Each fighter now has a melee special to complement their ranged summon, again using art
lifted from the sheets.

| Hero | C (ranged summon) | DOWN+C (melee) |
|---|---|---|
| Ryusoul Red | TIRANOSOUL -- T-Rex arm | **RYUSOUL SWORD SLASH** -- steps in behind a sword crescent |
| Boon Red | BUN BUN CAR -- three-car convoy | **BOONBOOM CIRCLE FINISH** -- detonates around himself, hits both sides |
| GozyuWolf | HOWL BREAKER -- wolf head | **WOLF CLAW SLASH** -- rising claw, anti-air |

Two cooldown gauges sit in each HUD panel (C on the left, DOWN+C on the right). Melee
specials sweep **every** opponent in the box, which matters a lot in a 4-way.


## Gamepad crash (fixed)

`navigator.getGamepads()` does not merely return an empty list when the page is inside a
sandboxed iframe -- the permissions policy makes it **throw**. The mode screen called it
once a frame, so the throw killed the render loop and left a dead menu with a console full
of `SecurityError`. It now probes once, remembers the answer, and treats "no gamepads" as
a normal state: the HUMANS row caps at 2, and a human slot with no pad behind it becomes a
CPU rather than a statue.

## Roster: six fighters

The three new fighters each carry a **state machine** the originals don't have. That layer
-- not their stat lines -- is what makes them play differently.

| Fighter | SHIELD+C mechanic | C (ranged) | DOWN+C (melee) |
|---|---|---|---|
| Ryusoul Red | — | TIRANOSOUL | RYUSOUL SWORD SLASH |
| Boon Red | — | BUN BUN CAR | BOONBOOM CIRCLE FINISH |
| GozyuWolf | — | HOWL BREAKER | WOLF CLAW SLASH |
| **Mega Red** | **DATA INSTALL** | DRILL SNIPER | SCREW DRILL SABER |
| **Time Red** | **CHRONO ACCESS** | VOLBLASTER | DOUBLE VECTOR SLASH |
| **Red Racer** | **GEAR SHIFT** | AUTO BLASTER | TWIN SWORD CRASH |
| **GekiViolet** | **BEAST DRIVE** | BEAST HOWL CANNON | WOLF PACK ASSAULT |
| **GO-Red** | **LIFELINE TETHER** | GO BLASTER HYPER | V-BOOMERANG FIRE SPIN |

GozyuWolf now carries **PREDATOR MARK** (SHIELD+C) and the roster's first **SIDE+C**
special, **WILD RUSH** — see below.

- **Data Install** (Mega Red) — a meter that fills from damage *dealt and taken*. Never
  spent; it tiers up (Lv0-4) and each tier multiplies his damage. Reward for staying in.
  **The sheet's per-level weapon art is now wired in**: Drill Sniper fires a different
  beam at every Install level (BASE spiral → LV1 flame stream → LV2 arrow → LV3 heavy
  beam → FULL INSTALL screen lance, **which pierces**), the Screw Drill Saber cone
  upgrades at LV2, tier-ups flash the sheet's wireframe DATA INSTALL overlay, and
  data-rain rises off him — green through LV3, red at FULL, matching the overlay art.
- **Chrono Access** (Time Red) — a 5-second overclock: +20% speed, 1.5x damage, blue
  afterimages. Then a 10-second lockout. A burst window, not a permanent buff.
  **While overclocked his weapons fire the sheet's blue CHRONO ACCESS ACTIVE art**
  (blue Gunner Shot, blue Twin Vector), activation flashes the panel-11 clock overlay,
  and expiry pops the EXPIRE burst.
- **Gear Shift** (Red Racer) — cycles 1→2→3→4. Gears 2-4 give +20% speed, +15% damage,
  and — per the sheet — **+20% projectile size and speed**;
  **4th gear makes him invincible during his own active frames**. Shifting locks you in
  for 8 seconds *or until a special connects*, exactly as the design notes specify.
  The generic gear sparks are gone in favour of the sheet's **GEAR EFFECT KEYS**:
  engine flames in 2nd, afterimages in 3rd, speed-lines in 4th — and the gear badge
  from the sheet hovers above his head. New: **"1st gear only: Down Special is RANDOM
  SHIFT"** — in 1st, DOWN+C is a gamble that slams a random gear 2-4 with the full
  lockout. Once it lands, DOWN+C is Twin Sword Crash again until lockout drops him back.
- **Beast Drive** (GekiViolet) — the meter builds like Install but is **spent**: the Howl
  Cannon costs 25%, the Wolf Pack Assault costs the full 100%. SHIELD+C is the *Rinki
  Roar* — plant and build +18% on a 3-second cooldown. No damage scaling; the meter is
  the whole economy. His aura particles scale with what's banked, per the sheet's AURA
  OVERLAYS row, and the HUD flips to **PACK READY** at 100%.
- **Soul Swap** (Ryusoul Red) — SHIELD+C cycles the equipped RyuSoul, and the equipped
  soul **is** his C special, straight off the sheet's DINO KNIGHT ARMS panels:
  **TIRANO** tears forward (the original), **TRICERA** is a fast flat piercing lance jab
  (the blue arm art is the weapon he thrusts), **PTERA** lofts an arcing pink wing
  crescent — his anti-air, **ANKYLO** is a slow massive green hammer, **PARA** volleys
  three purple ring shots. Cycling is free (tiny anti-double-tap cooldown), nothing
  about *him* changes — his toolkit does. The HUD names the equipped soul in its color,
  the C gauge tracks the active soul's own cooldown, and the CPU swaps souls to match
  range: melee soul up close, ranged soul at distance. His SIDE+C is **SWORD FINISH**,
  the big lunging finisher off the RYUSOUL SWORD panel.
- **SIDE+C for the whole roster** — the four who were missing side specials got theirs,
  each from their own sheet: Time Red's **ARROW VECTOR** (fast dart, fires the blue row
  art while Chrono Access is live), Red Racer's **DRIVING ATTACK** (the sheet's SIDE
  SPECIAL (TAP) — an engine-flame ram, gear-boosted like everything else), Mega Red's
  **RISER PUNCH** (the side-special panel's BASE (TAP) — a rising drill anti-air), and
  GekiViolet's **FERAL RUSH** (row 7, the 50% tier — costs 50 Beast Drive, completing
  the 25/50/100 meter economy the sheet lays out). Only GO-Red still runs three
  specials; his sheet's side special is the returning V-Boomerang, which wants a
  boomerang-return projectile behavior — noted for a future pass.
- **Boonboom Garage** (Boon Red) — SHIELD+C dispatches the next car in a fixed,
  visible rotation (VAN → WAGON → DUMP → MIXER → DOZER → PATROL, all six keyed off his
  sheet's car panels) as an autonomous road assist: the **Van** drives out, pulls over,
  and fires two bolts; the **Wagon** lobs in on an arc and drives where it lands; the
  **Dump** is a slow piercing rammer; the **Mixer** dribbles mortar patches that slow
  anyone wading through them; the **Dozer** crawls forward eating enemy projectiles on
  its blade; the **Patrol** is a fast strafing pass. One cooldown, no meter — the skill
  is planning around what's next out of the bay (the HUD shows it). His SIDE+C is
  **COMBINATION DASH** — he rides the Boonboomer straight through you. Cars deploy onto
  the road under him, or drop in on gravity if dispatched over a gap.
- **Predator Mark** (GozyuWolf) — SHIELD+C marks the nearest foe as **prey**: a public
  emblem (his sheet's icon) pulses over their head for 10 seconds. He runs 12% faster
  *only while bearing down on his prey*, and hits **them** 15% harder — bystanders take
  normal damage. KO the marked prey and he surges into **WILD GOZYUWOLF** for 6 seconds:
  the sheet's golden transformation art flashes, he gains +20% damage / +15% speed, and
  the Howl Breaker fires the **ULTIMATE HOWL** blast art. His new SIDE+C is **WILD
  RUSH**, the sheet's dash-through slash — the run-them-down button. The CPU commits to
  the hunt: once marked, it ignores everyone else and chases the prey.
- **SIDE+C specials** (engine) — fighters can now carry a fourth special: C neutral,
  **▶+C side**, ▼+C melee, ▲+C recovery. Side specials can be melee or projectile
  (`def.melee` decides), get their own cooldown gauge in the HUD, their own line on the
  select screen, and CPU usage as a dash-range punish. Fighters without one fall back
  to their neutral special, so nothing changes for the rest of the roster until their
  side specials land.
- **GO-Red's full kit** — his SIDE+C is finally in: **V-BOOMERANG (BASE)**, a thrown
  returning projectile with a new `ret` role — it tags everyone once going out, turns,
  re-arms, and tags them again coming home; return-path hits **drag the victim toward
  GO-Red** (the doc's tether synergy), and he catches it when it gets back. It spins in
  flight. And the ground tether yank now sprays **RESCUE FOAM** at the rescue site —
  the sheet's foam-puddle art dropped as a slowing ground patch (same hazard system as
  the Mixer's mortar; GO-Red himself is immune to his own foam).
- **Lifeline Tether** (GO-Red) — no meter at all. SHIELD+C throws the **V-Lancer** on its
  rescue cable: on the ground it **reels the victim in** (a grab, so it works through
  shields); in the air it **zips GO-Red to whoever it catches**, or **to the stage edge**
  when nobody's in range — a tether recovery that's independent of his jet-boost UP+C,
  exactly as the design doc separates them. Whiffs retract with a short punishable
  cooldown. Passive **EMERGENCY RESPONSE**: 15% less hitstun. The cable and lance are
  drawn from the sheet's EFFECT SPRITES panel; his Hyper beam **pierces**, tagging every
  fighter in the lane once.

Balance check: 30 round-robin CPU matches put every fighter between 4 and 6 wins out of 10.

### Note on Install tuning
Straight from the design doc, Install topped out at 2x damage. In simulation that let Mega
snowball an unloseable lead -- he took the 4-player brawl outright. The curve is flattened
to 1.6x at Lv4 and the meter fills more slowly. It now rewards attrition without deciding
the match.

### Signature recoveries (UP+C)
Every sheet-based fighter now fires their actual recovery art instead of the generic
burst: Mega Red's **CYBERSLIDER LAUNCH** (and holding UP afterwards rides the board
down as a **glider** — the sheet's CYBERSLIDER (GLIDER) FRAMES are appended to his
atlas via `add_glide.py`, so all his color skins ride recolored boards), Time Red's
**VECTOR LAUNCHER** pillar, Red Racer's **RED SPEEDER** launch smoke, GekiViolet's
**WOLF SPIRIT ASCENT** vortex, and GO-Red's **V-MODE BRACE JET** — who also glides
after the boost on boot jets, exactly as his design doc specifies. Gliding is a real
mechanic: hold UP after a spent recovery for capped fall speed and boosted air drift,
on a 90-frame budget that refills on landing. The CPU uses it to stretch recoveries.

## Training mode
The setup screen's new MODE row toggles VERSUS / TRAINING. Training drops you (P1) in
with a dummy on a 0.75s countdown: the dummy stands still, stocks never deplete, no
winner is ever declared, and KOs just respawn at 0%. **R** resets everything —
positions, damage, meters, cooldowns, projectiles, patches. **T** wakes the dummy's
CPU up (and puts it back to sleep). **ESC** exits to character select. A hint line at
the top of the screen shows the bindings and the dummy's AI state.

## Mechanic art completions
- **Beast Drive auras** (GekiViolet) — the sheet's AURA OVERLAYS row (row 9) is now
  drawn pulsing *behind* him: TIER 1 art from 25%, the TIER 3 blaze at 100%. Keyed with
  a high-low glow so the fighter drawn inside the reference cell fades out and only the
  aura survives; his real sprite renders over it.
- **Soul Swap flash** (Ryusoul) — cycling souls now flashes the newly equipped arm's
  own art over him (the same overlay channel as Install tier-ups and the Chrono clock),
  so you can read the swap without checking the HUD.

## Slicing the new sheets

These are *reference* sheets: labelled sub-panels with borders, not clean atlases. Two
observations made them tractable:

- **Label text lives in its own short row band** (~9px) while sprites occupy a tall one
  (~60px). Taking the tallest band inside a crop box drops the labels automatically --
  that's what was baking "HURT" and "WALK FWD (8)" into the frames.
- **Every sheet has a dedicated EFFECTS panel** with the projectiles and slashes drawn in
  isolation. Cropping FX from an action row kept catching the character; the effects panel
  gives them clean.

Known gap: the HURT and SMASH panels sit on a lighter backdrop the keyer can't cut, so
they currently alias to `idle` and `attack`. Frame counts off the reference sheets are also
thin for Mega (idle 2, walk 2) because that's all the sheet actually draws -- Racer, whose
panels show full cycles, gets idle 6 / walk 7 / jump 4.


## Round of fixes

**Crash: `ctx.arc()` negative radius.** Several FX rings converge *inward* (negative growth)
so they collapse onto the fighter's hands -- but nothing stopped them at zero. Chrono Access
starts at r=44 and shrinks 2.4/frame for 22 frames, i.e. **-8.8**, and canvas throws
`IndexSizeError` on a negative radius. The ring now clamps at zero, and the draw skips a
fully collapsed ring. Verified against a canvas stub that throws exactly like the browser:
700k+ arc calls across full 4-player brawls, none negative.

**Character select was dead after a match.** Both exits from a fight reset `locked` but not
`pickIdx`, which is parked at `fighterCount` (everyone locked) once a match starts. The
select screen then computed `s = -1` and swallowed every keypress. Both paths now go through
one `toSelect()` that resets both.

**3-second countdown.** Fighters drop in, land, and settle while a 3..2..1..GO! plays. All
input is frozen (human *and* CPU) and everyone is invulnerable, so nobody eats a hit before
the match starts. Previously the brawl began on frame 1, mid-air.

**GozyuWolf's howl fired backwards.** `drawProjectile` mirrors by `ctx.scale(facing, 1)`, so
a sprite must **face right at rest**. The extracted wolf head faced left, so a right-facing
GozyuWolf launched it jaws-first into his own back. Sprite flipped, and the flag in
`extract_fx.py` corrected so a re-run doesn't reintroduce it.


## Follow-up: the two "known gaps" — one was my mistake

**HURT / SMASH panels: fixed, and my diagnosis was wrong.** I'd said they sat on a lighter
backdrop the keyer couldn't cut. They don't — those panels are actually *darker* than the
movement panels (median luminance 4-10 vs 16). The real cause was my own ordering: I ran
`key_out()` on the **whole sheet**, and it flood-fills dark from the image border then fills
enclosed holes. A panel with a *closed drawn border* cuts its dark interior off from the
image edge, so the fill treats that interior as an enclosed hole and paints it opaque black.
Racer's border has a gap, which is why only his came out clean.

Fix: crop first, then key — the same order the FX sprites already used, which is why *those*
were fine. All three characters now have real `hurt` and `heavy` animations.

**Colour skins for the new three — a gap I hadn't noticed.** Mega, Time and Racer shipped
with *no* skins, so two players picking Mega Red in a 4-way were indistinguishable. Each new
sheet carries its own colour reference, and unlike the originals these are the **same pose
across every colour**:

- Mega Red — `PALETTE SWAPS`, one row per ranger (rows don't auto-separate; boxed explicitly)
- Time Red — `12. ALL RANGERS (IDLE)`
- Red Racer — `12. TEAM PORTRAITS (IDLE)`

Every fighter now has 4-7 colours, and four Mega Reds come out original / blue / orange / red.

## Still open: Mega Red's frame counts

Mega is thin (idle 2, walk 3, attack 1) because that is genuinely all his reference sheet
draws — it samples 2-3 frames per sub-panel rather than showing full cycles. Racer's sheet
*does* show full cycles, and he gets idle 6 / walk 7 / jump 4 / heavy 4.

This is an art problem, not a slicing one. Options, in order of preference:

1. **Regenerate Mega's (and Time's) movement panels with full cycles.** The design doc already
   specifies exact counts — idle 6, walk 8, run 10. This is the real fix and it's one prompt.
2. **Borrow neighbouring sub-panels.** Already done for his walk (WALK FWD + WALK BACK -> 3
   frames). DASH/RUN could be folded in for a longer cycle, at the cost of a slight pose jump.
3. **Accept it.** A 2-frame idle ping-pongs into a passable breathing bob. The weak spot is
   the single-frame jab, which reads stiff next to Racer's 3.


## Sprite sizing fixes

**Mega Red drew as two overlapping copies of himself.** His JAB panel is a single unbroken
80px-wide run -- but a character on that sheet is only ~25px wide. Adjacent frames on these
sheets *touch*, with no gap to split on, so the slicer treated two sprites as one and the
bounding box covered both. `split_wide()` now cuts an over-wide run at its density valleys
(the near-empty column between two bodies). A genuinely wide sprite -- a K.O. pose lying
down -- has no such valley, so it survives intact.

**Fighters ballooned when hurt.** The panels on these sheets are not all drawn at the same
scale: the HURT art is bigger than the movement art on every one of them, and Red Racer's
is **1.8x**. Each animation now carries a scale correction back to the idle character's
size (hurt: x0.75 Mega, x0.73 Time, x0.56 Racer), applied at draw time.

**And the fighters weren't the same size as each other.** Racer's sheet art is much smaller
than Mega's, so he rendered at 56px next to Mega's 78. Every character's base scale is now
derived from their own sheet to land on a common ~86px, matching the original roster.

| | idle | walk | jump | attack | hurt |
|---|---|---|---|---|---|
| Mega Red | 86 | 92 | 77 | 82 | 86 |
| Time Red | 86 | 86 | 88 | 81 | 86 |
| Red Racer | 86 | 86 | 81 | 78 | 86 |

Hurt now matches idle instead of towering over it. 12,170 frames drawn clean across three
four-way brawls, with the hurt animation played 15,314 times.


## Projectiles now draw in front

They were rendered *before* the fighters, so any body standing between you and an incoming
shot hid it completely -- worst exactly when you need to see it coming. Projectiles are now
drawn last, on top of everyone.

(Nothing was actually missing art: all twelve specials have sprites, verified over 5,028
projectile draws with none falling back to a placeholder rectangle. The only things still
drawn procedurally are the **light and heavy attack arcs** -- say the word and those can be
swapped for the sheets' own slash effects too.)

## Animation speed

`ANIM_SPEED` at the top of `game.js` is a single knob for how fast sprite frames flip.
It's set to **0.75** -- 25% slower than authored.

    idle  6 -> 4.5 fps      attack 16 -> 12 fps
    walk 10 -> 7.5 fps      hurt    6 -> 4.5 fps

**Gameplay timing is untouched.** Startup / active / recovery frames, cooldowns and
hitstun all still run at their original speed -- this only changes how quickly the art
cycles, so nothing rebalances. Change the one constant to taste.


---

## HurricaneRed enabled (9th roster slot)

His kit, atlas (25 anims), `ninja` mechanic, fx sprites (`huball`, `huballbig`,
`hufire`, `hulog`, `hulogburst`, `huswirl`) and palette entry were all already
built — he was defined in `CHARS` but absent from `ROSTER`, so nothing loaded him.
Adding him to `ROSTER` and re-running `build.py` is the whole change.

    X            DRY GUN
    SIDE + X     HURRICANE BALL  (at 3 stocks: spends 2, becomes the tornado)
    DOWN + X     HAYATE KAWARIMI (costs 1 stock)
    UP + X       RISING CYCLONE
    SHIELD + C   WIND DASH (Ninja Stocks mechanic)
    Z, Z, Z      jab -> straight -> high kick; the third hit banks a Ninja Stock

`hurricane_test.js` covers the above: asset load, kit routing through
`dirSpecial`, stock banking and spending, all 9 matchups, a 4P free-for-all with
two HurricaneReds, and the select screen now needing three rows (the 9th card
bottoms out at y=702, inside the 720 canvas).

Still defined but not rostered: **shinken** (full 23-anim atlas, `kanji` mech) and
**patrol** (a GO-Red garage vehicle, not a fighter).


## Resliced sheets: HurricaneRed + ShinkenRed

Both were held back by slicing, not by the kits. Old sheets are kept beside the
new ones as `sheet_OLD.png` / `atlas_OLD.json` for comparison.

**HurricaneRed** — resliced from `hurricane red - 1.png`. The old sheet had
clipped frames and leftover grey background boxes baked in (rows 3, 5, 7). The
poster's rows are *not* on a shared column grid, so a fixed-pitch slicer cuts
through sprites; the new pass segments each row independently with a DP that
picks the seven lowest-content cuts nearest even spacing, then flood-fills the
grey checker to transparency from the cell border. 45 frames, all 25 anims.

**ShinkenRed (superseded)** — the notes below describe the salvage pass on the old
`shinken red.png`. He now runs on the new uniform-grid sheet instead; see the section
after this one. Kept for the record.

**ShinkenRed** — resliced from `shinken red.png`. The old atlas was badly broken:
`heavy` 63x10, `hurt` 32x10, `rekka` 32x6, `shotcast` 55x8 (slivers) and
`crouchatk` 248x90 (three poses fused). That sheet is black-background with
irregular panels and long fire trails that bridge neighbouring cells, so the
generic slicer had nothing to lock onto. The new pass declares explicit panel
boxes with a label-band skip and an expected sprite count per panel, keys alpha
off luminance (which preserves the fire glow rather than hard-clipping it), then
splits each panel at the lowest-density columns nearest even spacing.
38 frames, all 23 anims, no slivers.

`roster_test.js` checks the whole roster: no frame smaller than 12x14 anywhere,
all 100 matchups run to a KO, a 4P free-for-all with both new fighters, and the
select screen at 10 cards.


## Sheet pipeline: slice_grid.py + prompts v2

`sheet_generation_prompts.md` replaces `sheet_generation_prompts.txt`. The rewrite
maps every row of a generated sheet to an **exact engine animation name**, so a sheet
that follows the spec slices with no hand-fixing.

`slice_grid.py` is the generic slicer for that format. It finds the grid from the
sheet's own column-number header (more reliable than looking for borders, which not
every sheet draws), bands the rows by content measured inside the grid only, and keys
alpha off luminance so glow effects ramp out instead of hard-clipping.

    python3 slice_grid.py refsheets/NEW.png --probe            # verify the grid
    python3 slice_grid.py refsheets/NEW.png --dump /tmp/out    # every cell + contact.png
    python3 slice_grid.py refsheets/NEW.png --atlas ID --map rowmaps/standard.json

Validated on `refsheets/gekiwolf.png`: 256/256 cells, and a full pipeline run produces
22 anims / 63 frames with no sliver frames.

`rowmaps/standard.json` is the canonical layout from Section B of the prompts doc and
covers the 22-anim core shared by Ryusoul and GekiViolet. Per-character specials go in
rows 6+ and get appended per fighter.

### Roster animation debt

    ryusoul   34   geki  28   hurricane 25   shinken 23     <- full kit
    mega       7   time   6   racer      6   gored    6
    boon       5   gozyu  5                                 <- 16-17 anims short each

The bottom six animate on 5-7 frames while Ryusoul runs on 34. They are the sheets
worth generating first.

(`assets/_pipelinetest/` is leftover from a pipeline validation run and can be deleted;
OneDrive blocked removal here. `build.py` reads the roster from `game.js`, so it is
ignored by the build.)


## ShinkenRed now runs on the new sheet

`refsheets/shinken2.png` (the regenerated uniform-grid sheet) replaced the salvaged
slice. It went through `slice_grid.py` with **no tuning at all** — the grid was
detected correctly on the first probe: 10 rows x 16 columns, 139 non-empty cells,
68px column pitch straight off the header.

    python3 slice_grid.py refsheets/shinken2.png --atlas shinken --map rowmaps/shinken.json

23 anims, 58 frames, scale 1.02. `rowmaps/shinken.json` records which cell feeds which
animation; his row layout puts specials on rows 5-8 rather than the canonical rows 6+,
so he has his own map rather than using `rowmaps/standard.json`.

One cell was dropped by hand: `jump` cell `[1,5]` came through as a 334-pixel fragment
because the figure in cell 4 bleeds slightly past its boundary. That is the one rule in
the prompt spec this sheet doesn't fully honour ("a visible black gap on all four sides
of every figure") — worth watching for on future sheets, but a one-cell fix.

This is the proof the v2 prompt spec works: the old poster needed hand-declared panel
boxes and still produced 32x6px slivers; the new one sliced clean with a generic tool.


## Sprite + UI fix pass

**Frames were being clipped.** `slice_grid.py` derived row bands from the exact
content extent, then inset 2px into them — so every sprite lost 2px off the top and
bottom, and figures that overhang their column lost their edges too. The cell box is
now only a *hint*: the extractor reads a window grown past the box, labels the blobs,
and keeps the ones whose centre of mass lands inside the box. That recovers overhanging
sprites without stealing a neighbour, and never clips. Shinken's idle went 84px -> 88px.
The window is clamped to the grid so cell 0 can't swallow the row labels, and ruler-thin
unsaturated blobs (panel dividers) are dropped.

**HurricaneRed's outlines.** Two things, neither of them an outline: the poster draws a
grey ground shadow under every figure, which was being keyed in as opaque art, and the
flood fill left an anti-aliased grey fringe. The shadow is now stripped (low-saturation
mid-grey in the bottom of the cell, below lum 237 so white boots survive) and the fringe
is eroded over four passes.

**FX cells in Shinken's animations.** `shotcast` was playing a detached hand and the
kanji glyph was inside `inscribe`. Cells are now audited by white-pixel fraction —
characters carry white gloves/helmet highlights at 0.09-0.19, pure fire sits at
0.00-0.07 — plus a fragment check against the median frame area of each animation.
`rowmaps/shinken.json` skips cells `[0,5]` and `[0,6]`, where the sheet's pale
group-divider box overlaps the art.

**Projectiles ignored the palette.** `drawProjectile` drew straight from the shared,
uncoloured `fxSprites`, so a blue HurricaneRed still threw a red Hurricane Ball. Added
`fxTinted(name, charId, skin)`, which runs the sprite through the same transform the
character sheet uses and caches per sprite+skin, plus `fxForOwner` for projectiles that
outlive their thrower. Wired into projectiles, summon wind-up art, and melee special FX.

**Both menus overlapped.** The select screen laid the roster out in fixed 4-wide rows
at a fixed y, so ten fighters made three rows ending at y=702 while the slot strip drew
at 566 and the hints at 648-688 — straight through the third row. It now uses at most
two rows, sizes cards to fit the width, and anchors the bottom panel to the measured
grid bottom, so adding a fighter reflows instead of colliding. The main menu had 82px
row boxes on a 76px pitch, i.e. every box overlapped the next by 6px; rows are now 70px
on an 80px pitch.

`roster_test.js` gained assertions for all of it: no degenerate frames, projectile
tinting wired and producing distinct art per skin, and arithmetic checks that both
screens fit in 720px with no overlap.

(`game.js.bak2` is a pre-change backup; OneDrive blocked deletion.)


## Special-effect fixes (ShinkenRed) + an FX folder audit

Three separate bugs behind "the specials look wrong":

**Side special drew a caption and a second fighter.** `rekkaslash.png` — extracted from
the old poster by an earlier pass — had the panel caption `(MANY FIRES PROFUSION)` and a
whole spare ShinkenRed baked into it. Replaced with `shrekka1/2`, cut from the new
sheet's dedicated effect cells (row 7, cells 14-15 — the frames you pointed at).

**Down special painted a solid red rectangle.** `downspec` carried no `sprite`, so
`drawMeleeFx` fell through to `ctx.fillRect(hitbox)` and filled the whole 116x52 box with
flat colour. Given `shring1/2` (row 8's fire ring). The fallback branch no longer paints
a box either — a missing sprite now sweeps a crescent, so this can't recur silently.

**Up special had no effect art and read as a jump.** `KAEN NO MAI` got `shtorn1/2` (row
5's fire tornado), and the `spiral` animation was remapped from cells 0-4 to 2,3,4,5,7,8:
the first two were crouch/wind-up poses that looked like a jump squat.

**The FX folder had the same rot elsewhere.** An audit found captions baked into all four
Mojikara kanji (`kfire` `kthun` `kheart` `kwar` each carried their input prompt above and
their buff name below) and into Time Red's `chexp` / `clock` ("EXPIRE", "ACTIVATE").
`clean_fx.py` strips them: the effects are strongly coloured while captions and rules are
near-grey, so it keeps the coloured body and drops the rest. GozyuWolf's `preymark` and
`wildform` additionally had a dark checkerboard background keyed in; that is now removed.

    python3 clean_fx.py <name> [<name> ...]

Known cosmetic leftovers: `preymark` and `wildform` still carry a thin pale rule from
their source panel. It is connected to the artwork, so the automatic strip won't take it
without risking the sprite.


## Prompts v3: chroma key + effects on the frame

`sheet_generation_prompts.md` is rewritten as eight self-contained prompts (Ryusoul,
GekiViolet, Boon, GozyuWolf, Mega, Time, Red Racer, GO-Red). Each is Section A +
Section B + that character's block, sent with their reference photo.

**Background is magenta `#FF00FF`, not white.** Measured against the roster, the closest
any fighter's own art gets to each candidate background:

    fighter     black  white  magenta
    geki            4      0       94
    time           14      0      131
    shinken        53      0      132
    hurricane       0      1      130

White is the worst of the three — it collides with gloves, boots and helmet highlights,
which is precisely what produced HurricaneRed's grey fringe. Black collides with
outlines and dark armour, which is how GozyuWolf's navy checkerboard survived keying.
Magenta never gets closer than 94.

`slice_grid.py` now reads the background off the sheet border and keys against distance
from it, so black, white and chroma-key sheets all work and formats can be mixed.
`--probe` reports which it detected.

**Effects are baked into the attack frames**, except projectiles and mechanic auras,
which keep their own cells because the engine draws them at their own position and
tint. The rule: if it moves with the body, paint it on the body; if it leaves the body,
give it its own cell. This removes the failure mode that produced a caption and a spare
fighter inside `rekkaslash.png`.

Rows 0-5 are identical for all eight and already match `rowmaps/standard.json`, so the
shared kit slices with no configuration; only rows 6+ need a per-character map.

Also fixed while validating: the blob-centroid extractor could leave a cell empty when a
sprite straddled a column boundary (the neighbour claimed it). There is now a plain
cell-box fallback, so a straddling sprite no longer costs its neighbour's frame.

(`assets/_v3check/` is a pipeline validation artefact and can be deleted.)


## RyusoulRed: repairing an eroded sheet

His sprites were dissolving into scattered pixels. The cause was not the art — it was
keying. His source sheet (`07bf9b15-...png`, the Ryusoulger poster) is a red figure on a
near-black background, and the sheet was keyed by luminance. Ryusoul's suit carries
large black armour panels, so the key removed *his own armour* along with the
background, leaving only the lit surfaces: about 19% of each frame.

The RGB survives underneath `alpha=0`, so the figure can be rebuilt without the source:
close the bright pixels into a silhouette, fill it, and reinstate the original colours
inside. `repair_alpha.py` does this.

    python3 repair_alpha.py ryusoul --close 5 --dry   # report only
    python3 repair_alpha.py ryusoul --close 5

Opaque pixels went 58,090 -> 114,760 (x1.98); median frame coverage is now 0.38.
The pre-repair sheet is kept as `assets/ryusoul/sheet_BROKEN.png`.

A few frames stay thin (`jumpfall[1]`, `crouchatk[0]`, `draw[1]`) — those are motion
frames drawn as streaks in the source, so there is little solid figure to recover.

**Retro Diffusion could not do this job.** Its `background_remover` rejected a valid
64x64 PNG with `invalid_image` as both raw base64 and a data URL, so the tool never ran.
Even had it worked, the economics do not: the balance is $0.50 and the tool bills $0.01
per image, so 164 frames would cost $1.64. More fundamentally this is an alpha-channel
repair, not an art problem — RD generates and edits pixels, it does not recover a
mis-keyed mask, and the information needed was already sitting in the file.

This is the same root cause as the v3 prompt change: **a black background collides with
dark armour.** Ryusoul measures 21 from black. The magenta chroma key in
`sheet_generation_prompts.md` exists precisely so this cannot happen again.


## Ryusoul, Boon and the garage — fix pass

**Ryusoul's idle.** Frame 0 was 43px tall against 37-38 for the rest, and every frame
was missing its feet. Both had one cause: the original slice derived each frame's
bounding box from the *keyed alpha*, and his black boots had been keyed away as
background, so the box never included them. Panel 1 of his poster was resliced at a low
threshold (`outputs/ry/reslice_ryu.py`): idle/walk/jumpstart/jumpapex/jumpfall/landing
are now full figures with capes and feet, and `scale` is 1.87 so idle lands at exactly
86px, the roster standard. His `run` and `dashatk` rows are motion-blur streaks in the
source that merge into one blob, so those keep their existing frames.

**Ryusoul's hitboxes** were never wrong — his boxes match the roster. The problem was
that his idle flickered between 90px (frame 0) and 80px (the rest) on screen while the
hitbox stayed fixed. Consistent frames fix the apparent misalignment.

**ALL KNIGHT FINISH now launches.** Anyone caught who was already at 100%+ takes a real
launch (base 30, scale 0.46) instead of the standard finish; below 100% the move still
floors them to 100 and hits normally. The threshold reads the damage they were carrying
when the move *first caught them*, not after its own drag chip — otherwise the drag hits
push everyone to 100 and everybody counts as ripe. Measured: entry 99% gives launch
speed 46.6, entry 100% gives 104.1.

**Boon's side special had no art of its own.** COMBINATION DASH was set to
`sprite:'car'` — it was drawing the neutral special's car projectile sprite stretched
over his body, which is why the frames are nowhere on his sheet. It now rides a
`speeder` streak overlay and sends the car ahead as a short lead projectile.

**Boon's up special** (his recovery) had no art at all. It now throws exhaust flames, a
ring and a thrust plume.

**Boonboom Circle Finish** now bursts two garage vehicles out sideways as part of the
detonation, drawn from the same `CAR_DEFS` the mechanic rotates through.

### Garage vehicle art — fixed, and I had this wrong

I first reported that `wagon`, `dump` and `dozer` were "not vehicles" and needed new
art. That was wrong. Boon's sheet is
`ChatGPT Image Jul 13, 2026, 03_30_31 AM.png`, and its SPECIAL MOVES (USING BOONBOOM
CARS) panel lays each row out as: Boon, then **the vehicle**, then that vehicle's
energy effect. Every truck was on the sheet all along — the earlier extraction had
simply grabbed the effect half of the row. The colours gave it away in hindsight: the
"wrong" wagon was the pink wagon's burst, dump the green dump's burst, dozer the orange
dozer's streak.

Re-cut from that panel (blob index 1 in each row, leading motion-lines trimmed):

    wagon   pink station wagon    104x29   (was a pink burst)
    dump    green dump truck      113x36   (was a green burst)
    dozer   orange dozer + blade  102x31   (was an orange streak)
    van     blue van, cleaner cut  70x35   (replaced a cut carrying a panel rule)

`CAR_DEFS` scales were retuned so every vehicle lands near the Boonboomer's ~96px
on-screen length: van 1.30, wagon 0.95, dump 0.95, dozer 1.00. Old sprites kept as
`assets/fx/<name>_OLD.png`.

`car`, `mixer` and `patrol` were correct already.

### Proportion rule added to the prompts

The prompt spec never said how the fighters should be *built*, which is how GO-Red came
out chibi. Section A now specifies an athletic adult build at 6 to 6.5 heads tall, and
Section F lists the regeneration queue: GO-Red (chibi), Ryusoul (dark-on-dark source),
with HurricaneRed as the next candidate if GO-Red's new sheet reads more adult beside him.


## The Boonboom Garage: animation + per-car identity

**Two-frame drive loops.** Every vehicle now animates. Where Boon's sheet actually drew
two variants of a truck they are used as the two frames (van, wagon, dump, mixer); where
it only drew one, frame two is a one-pixel chassis settle so the car still reads as
driving rather than sliding (car, dozer, patrol). Projectiles gained frame support:
a def may carry `frames:[a,b]` plus `fstep`, and `drawProjectile` cycles them off
`pr.age`. Every car is ~15% larger than the first pass.

**Each car now fights differently.**

| car | property | effect |
|---|---|---|
| MIXER | `spill` + `primes` | its mortar patch marks anyone who wades through it; their **next hit lands for 2x** |
| DOZER | `driveBy`, `hits:2` | drives through and the blade **catches twice** per pass |
| DUMP  | `driveBy`, `dmgMul:1.5` | drives through for **1.5x** damage |
| WAGON | `carry` | **scoops the first victim** and drives off with them |
| PATROL | `laser` + `launchStunned` | fires a stunning laser, then the car **launches** anyone it catches still stunned |

The Mixer folds into the existing `patches` hazard rather than adding a second system —
that hazard was already the Mixer's mortar, it just needed the priming flag. A primed
fighter is ringed in pale blue and the 2x is consumed on the hit that cashes it.

### The Wagon's property, as proposed

You asked me to pick one. The Wagon is the family estate of the garage, so it **abducts**:
the first fighter it touches is scooped onto the roof and driven along the rest of the
run, then dropped wherever it expires. It is the only car that moves an opponent rather
than damaging them, which makes it the positioning tool of the set — aim it at the ledge
and it carries someone off the stage. Low damage by design; the value is the relocation.

`car_test.js` covers all of it: frame counts, sprite loading, animation, mortar priming
and its 2x payoff, the dozer double-hit, the dump multiplier, the wagon scoop-and-drag,
and the patrol laser-stun into launch.

**A harness note worth keeping.** Two mechanics looked broken for a long time and were
not: the match opens with a 180-frame countdown during which every fighter holds
i-frames, so fast projectiles (the patrol laser, the arcing wagon) landed while everyone
was invulnerable. The slow trucks arrived after it expired, which is why they "worked"
and the fast ones did not. Tests must settle past frame 180 before measuring. The
headless `Image` stub also reports every sprite as 64x64, so projectile hitboxes in
tests are not the sizes the real game uses.


## COMBINATION DASH rebuilt as a convoy + GO-Red v2

**Boon's side special now matches what his sheet actually draws.** The
SPECIAL ATTACKS (COMBINATION) panel shows COMBINATION DASH as Boon leading the *entire
garage* down the road in a line — not a speed streak. It now spawns the red Boonboomer
followed by all six garage vehicles, one every five frames, each a real projectile that
drives through. Peak seven cars on screen. Damage per car is scaled down since the move
lands six of them.

**GO-Red v2 sliced clean.** `refsheets/gored2.png` came back on the v3 spec and the
slicer detected it with no configuration: magenta background read straight off the
border, 11 rows x 16 columns.

    old:  6 anims,  28 frames, idle 36px @ scale 2.26
    new: 26 anims,  86 frames, idle 94px @ scale 0.91

He went from a 6-animation skeleton to the full kit — jab chain, five aerials, run,
block, crouch attack, jumpstart/apex/fall/landing, plus his four specials. Head-to-body
ratio moved 0.94 -> 0.82 against a roster reference of 0.71-0.73, so the chibi build is
largely gone.

Two slicer fixes came out of processing it, both now general:

- **Tall effects were bridging rows.** His aerial arcs spanned the gap into the row
  below, so two sheet rows banded as one (cells came out 187px tall). `row_bands` now
  splits any band far taller than the median at its emptiest interior row. 10 rows -> 11.
- **Chroma key left a pink fringe.** Anti-aliased edge pixels between sprite and magenta
  carried the key colour, tinting every sprite. Added `despill`: where the two channels
  the key is strong in are *both* lifted above the channel it lacks, they get pulled
  back. A red suit only lifts R, so it is untouched; magenta fringe lifts R and B
  together and is removed.

`rowmaps/gored.json` skips row 4 cell 9 (a stray fragment) and cell 12 (trailing FX);
his aerials sit at 0-1 / 2-4 / 5-6 / 7-8 / 10-11 rather than the standard even pairs.


## Cut-off frames: Hurricane Ball, plus Shinken/GO-Red debris

**Hurricane Ball was mis-sliced.** `huball` had merged a clean spiral with a torn fragment
from the neighbouring frame (125x57, aspect 2.2 for a "ball"), and `huballbig` carried a
panel divider bar on its right edge. Both re-cut from the poster's PROJECTILES row as five
growing spiral frames (`huball0..4`), keyed off distance-from-grey with the horizontal panel
rules and the stray divider stubs removed. The side special now animates through
`huball1 -> huball2 -> huball`; the full-bank tornado through `huball3 -> huball4 -> huballbig`.

**The heads were a false alarm.** An edge-touch scan flagged most idle/attack frames with a
7-8px top contact, but measuring the crown width (6-8px narrowing to 20+ below) confirms a
normal rounded helmet, not a cut. Nothing to fix there.

**Real debris in two Shinken frames.** `bair` was mapped to cell [2,8], which is an FX
fragment, not a pose - remapped to [2,6],[2,7]. And `heavy` carried a detached boot beside
the swing. Added `declutter.py`: per frame it keeps the main blob plus anything large
(>=16% of it) or close (within 10px), and drops the rest. This preserves swords and fire
arcs - which are legitimately separate blobs - while removing stray boots and specks. Ran on
Shinken (33 frames touched, mostly 1-2px specks) and GO-Red (1 frame). Pre-declutter sheet
kept as `sheet_PRECLEAN.png`.

**GO-Red's high-right-edge frames are not cut** - checked visually; those are slash arcs
that reach the cell edge by design, with complete figures. The v3 spec already asks for arcs
to stay inside the cell, so future sheets should not reproduce even that.


## GO-Red rebuilt from figure-segmentation (whole poses)

The attack and special animations looked wrong because GO-Red's poses do not sit on the
16-column grid the slicer assumed. On the ground-chain row a single pose spans columns
1-3 (169px) while others are 57px; fixed-column slicing cut straight through bodies.

`segment_rows.py` slices each row by content gaps into its actual figure clusters, then
splits any blob far wider than its row-median at a real low-density column. `build_gored.py`
maps those clean figures to animation names by index. GO-Red went from column fragments to
26 whole-pose animations (68 frames): 6-frame idle, 5-frame run, a proper 4-frame heavy
wind-up->slash->impact->recovery, clean aerials, and the full blaster / boomer / bracejet /
firespin special poses.

One row genuinely can't be gap-split: the jab chain (row 2) fuses light1/2/3 into one
408px blob because the spark FX between jabs is continuous with no gap. That single blob is
force-split into three even pieces, which lands each jab-plus-spark cleanly since the poses
are evenly spaced within the fusion.

**This is a slicing limitation of the sheet, not the art.** A sheet generated to the v3
spec (one figure per cell, arcs kept inside the cell, clear magenta gaps) would segment
cleanly with no force-split. Shinken and Ryusoul are still on legacy sheets with the same
non-grid layout; if their attack frames read wrong, the same `segment_rows.py` +
per-character build is the fix, or a v3 regeneration.

### A testing note that cost real time

The headless suites are CPU-bound, and I left several background `node` runs orphaned while
polling. They competed for CPU and made every suite crawl, which read as a hang. It was not
one: a per-frame watchdog confirmed all 100 matchups complete in under 36s on a clean
process table. Kill stray `node` processes before timing anything.


## GozyuWolf split into two fighters, FX-only frames removed, Chrono slowdown

**Two GozyuWolfs.** The old skeleton-kit GozyuWolf (5 anims, 'hunt' mech) is renamed
**WILD GOZYUWOLF** and kept as-is. The new v3 sheet (`gozyuwolf.png`, magenta key,
Tegasword gauntlet) becomes **GOZYUWOLF** — a full dirkit fighter (26 anims) with a
jab->straight->Tegasword combo, five aerials, and directional specials: HOWL BREAKER
(wolf-head blast projectile), WILD RUSH, RISING CLAW, and a two-hit WOLF CLAW SLASH
(dagger then Tegasword+claw). Roster is now 11. Palette swaps recolour toward his
Gozyuger teammates (blue/green/pink/silver).

**FX-only frames no longer play as animation frames.** You were right to call this out —
some attack frames were bare effect cells (GO-Red's dash showed only motion streaks, no
body). Both new-sheet builders (`build_gored.py`, `build_gozyu.py`) now run an `is_figure`
filter: a frame is kept only if it has a near-full-height body column, so arcs, streaks
and projectile cells are dropped from the character animation. The wolf-head blast and
claw arcs are pulled out as separate FX sprites (`gwhowl0-3`, `gwclaw0-2`) that the engine
draws at their own position — which is the separate-FX model I should have held to from
the start.

**Chrono Access is now a time-stop.** While Time Red is overclocked the rest of the world
drops to a third speed (everyone but him advances on 1 of every 3 frames) — the frozen
feel you liked from the Wagon carry, moved to where it belongs. He gets a free burst
window until he lands a special: that hit snaps time back and releases as one big impact,
a hard launch, or an outright KO-grade blast if the victim is already at 110%+. Verified:
a foe travels 71px during chrono vs 176px normal, and a special hit ends chrono and
launches.

Old sheets kept as `assets/gored/sheet_PRECLEAN.png` etc. All 121 matchups pass.

## ShinkenRed: one sheet per Mojikara

The three new reference sheets (`shinken red 2 thunder/heart/warrior.png`) draw his whole
attacking kit under each inscription, so the kanji is no longer a stat buff with a tinted
flash — **it swaps the sheet he is drawn from.** R-SHIFT cycles 火 → 雷 → 心 → 武 and the
fighter changes art wholesale on the same frame.

**The fire sheet is re-sliced by the same code**, which is what finally cleared the black
slabs hanging off his raised sword in `fair`, `light1/2`, `run`, `uair`, `rekka` and
`spiral`. `reslice_shinken.py` restored his trousers by filling each column from its
topmost to its bottommost figure pixel, and that also fills the gap between a lifted
blade and the floor. Old art kept as `assets/shinken/sheet_PRESLAB.png`.

**Build:** `mk_seg.py` slices, `mk_build.py` packs all four, then `build.py` as usual.

    & "$env:LOCALAPPDATA\Python\pythoncore-3.14-64\python.exe" mk_build.py
    & "$env:LOCALAPPDATA\Python\pythoncore-3.14-64\python.exe" build.py

Three things about these sheets needed new slicing, and `mk_seg.py` carries all of it:

* **Black trousers on a black background.** The keyer bridges only gaps between two runs
  of suit red in the same column — jacket, trousers, boot — never top-to-bottom, and
  identifies suit red by `|g-b|` (heart's dark magenta and thunder's dark orange both
  pass a naive `r>90,g<80,b<80`). Two guards on top of that: the bridge is opened
  horizontally so a belt stud sitting above a boot in one stray column can't paint a bar
  down the sprite, and anything *unsaturated* above the background floor goes in solid,
  because his trousers and scabbard are neutral grey while every effect is strongly
  coloured even where it is dim. `MAXGAP` is 44 — measured, not guessed; at 32 three of
  his four idle frames came out as a torso with no legs.
* **Effect halos.** Every arc sits in a wide dim glow that is still above any sensible
  black threshold. Alpha is graded across a luminance ramp instead of thresholded, and
  frames are grouped on the solid art only — halos overlap the whole row and would fuse
  every frame into one blob.
* **The artist did not hold to the numbered column grid on every row**, so frames come out
  as connected components sorted left to right, not fixed cells. `python mk_seg.py <sheet>
  <tag>` renders the labelled contact sheets the row maps in `mk_build.py` were read from.

**The variants are complete atlases.** The sheets draw no walk, run, jump, block or hurt,
so those are lifted out of the base fire atlas — which means the engine swaps one atlas
reference (`atlasOf(p)`) rather than resolving each animation against two sheets at draw
time. Two things are matched to the base rather than measured freely: `scale` comes from
the height of the *suit*, not the frame box (the auras overhang, and sizing off the box
shrank him 12% the moment a kanji lit), and a frame's bottom edge is his boots, or aura
drawn under his feet lifts him off the floor. The borrowed frames carry an `animScale`
correction so their pixels are never resampled.

Eight effects come off each sheet too (`shfire`, `shflame1`, `shrekka1/2`, `shring1/2`,
`shtorn1/2`), picked up by `resolveFx()` appending the kanji id — a warrior-blue
ShinkenRed no longer swings an orange fire arc. `fxGlow()` moves the launch flash and
arc glow onto the inscription's colour; for every other fighter it returns `pal.fx`
unchanged. Anything a sheet didn't draw falls back to the fire art.

### The tilts are real moves now

The Mojikara sheets draw a band per move, so the four the engine had no home for are in:

| input | move | was |
|---|---|---|
| ◀▶+Z standing | **FORWARD TILT** — overhead chop | the heavy |
| ◀▶+Z running | **DASH ATTACK** — lunging charge | the heavy |
| ▲+Z | **UP TILT** — rising arc | the heavy |
| ▲+Z, then Z | **UP SMASH** — rising slash | *new* |
| ◀▶+Z, then Z | **FORWARD SMASH** — his old `heavy`, unchanged | ◀▶/▲+Z |
| ▼+Z | DOWN TILT — low sweep (`crouchatk`) | same |

With one melee button and four directions there is no room for a poke *and* a finisher on
the same direction, so both tilts carry a `followUp`: tap Z again inside the tilt's window
and it commits to the smash. That is a new field on a move def, handled next to `combo`'s
existing chain buffer, and the smashes keep their old numbers — the forward smash IS the
`heavy` that used to be on ◀▶+Z, just reached a beat later.

**All four new inputs are opt-in.** The routing checks for `uptilt` / `dashatk` /
`sidetilt` on the def and falls through to the single directional heavy otherwise, so no
other fighter's ground game moved. `shinken_test.js` asserts that.

The fire sheet is laid out by category, not by move — one band of ground attacks for the
whole kit — so its tilts come out of the same seven poses and a couple do double duty
(the up tilt borrows the sword-straight-up aerial pose; the sheet has no ground version).
The three inscriptions are where this kit has its own art.

Covered by `shinken_test.js` (55 checks: atlas coverage, the R-SHIFT cycle across all
four sheets, survival through respawn, FX resolution and fallback, the five ground-Z
branches, both tilt→smash chains, and 600 frames of brawl cycling kanji).


## Controls: any slot, any device

The old rule was hardwired: slots 0/1 read the keyboard, slots 2/3 read gamepad ports
0/1, and nothing else was possible. So a solo player with a pad could not use it, and the
menus were keyboard-only from the title screen to the last lock — a controller player
could not even reach the fight.

Binding is data now. `devices[slot]` holds a device id — `'kb1'`, `'kb2'`, `'pad0'` …
`'pad3'` — and **MATCH SETUP → CONTROLS** (Z on the row) opens the panel that edits it.
▲▼ picks a slot, ◀▶ cycles its device. Cycling onto a device another slot already holds
*swaps* the two rather than skipping past it: "I want the pad P3 has" is the common case
on a couch, and skipping would make the binding you actually want the one you cannot
reach. Two slots never share a device either way — one device on two slots moves both
cursors with one press.

The same panel carries the **live pad test**: every port, the controller's reported id, a
lit pip per button with its index under it, and a centre-anchored bar per axis with the
deadzone drawn in. That is the screen to open when a pad "does nothing" — it separates
*the slot is bound to the wrong port* from *the pad is not reporting at all*, which are
indistinguishable from inside a match. The button indices printed under the pips are the
numbers that go into `PAD_MAP` if a controller reports somewhere unexpected.

Pads drive the menus too. Every screen — match setup, character select, the movelist card,
pause, results — reads through the same device layer, and directions repeat while held
after ~26 frames (menus only; the fight still treats a held direction as "walk", not
"walk again"). 23 fighters is too many to step through one tap at a time.

On the character select, **each seated player now picks on their own device.** P1 still
takes the turn for slots nobody is sitting behind, which is what `pickIdx` walks and is
why one human can still fill a four-way card.

| Action | Keyboard (kb1 / kb2) | Gamepad |
|---|---|---|
| Move / aim | arrows · WASD | d-pad or left stick |
| Light | Z · J | A (0) |
| Special | X · K | X (2) |
| Shield | C · L | LB (5) or RT (7) |
| Mechanic (R-Shift) | R-SHIFT · SPACE | Y (3) |
| Confirm / start | Z or ENTER | A (0) or Start (9) |
| Back out of a menu | ESC | B (1) or Back (8) |
| Quit a match | ESC | Back (8) — **not** B |

B is deliberately menu-only. It cancels a panel, closes the movelist and backs out of the
select screen, but it is not wired to `back`, because `back` quits a match and every
whiffed cancel mid-fight would otherwise drop you to the character select.

**Gamepads stay invisible until you press a button.** That is the browser's
anti-fingerprinting rule, not a bug — a pad shows up in the panel the moment it reports
anything. Ports also reshuffle when a controller sleeps and reconnects, which is the other
half of why the tester exists.

Covered by the `== control devices ==` block in `smoke_test.js`: binding and the swap,
tap/hold/release edges, the stick deadzone, a pad reaching a fighter through `readHuman`,
and the panel being modal.

## Sound: synthesised, no asset files

There was no audio at all before this. There is now, and none of it is a file.

Every sound is built at play time from oscillators and filtered noise — two voices,
`vTone` (a pitch sweep under an AD envelope) and `vNoise` (band- or low-passed white noise
under the same), with the whole sound set defined as numbers on top of them. That is a
deliberate trade rather than a shortcut: `build.py` inlines every asset as base64, so a
folder of wavs would cost megabytes in `SENTAI-SMASH.html` and a rebuild for each tweak,
while a voice written as numbers costs nothing, is retuned by editing the number, and
ships with a new fighter's code instead of waiting on an audio pass.

Hooked up: hits (pitch and weight scale off damage, so the mix tells you how hard
something landed), blocks, shield breaks, jumps and double jumps, air dodges, specials on
their startup frame, KOs, the countdown and GO, the win fanfare, and every menu movement,
lock and cancel.

BGM is a step sequencer, not a score: bass, lead and hat written as semitone offsets, one
menu loop and one battle loop, scheduled a quarter-second ahead of the audio clock rather
than on the frame they are due — `requestAnimationFrame` jitter is audible as a wobbling
beat, and stops dead when the tab is backgrounded.

**MATCH SETUP → AUDIO**: ◀▶ sets volume in fifths, Z toggles music (the same
Z-as-secondary-toggle the TEAMS row already uses).

Two things about `AudioContext` are load-bearing. Browsers refuse to start one before a
real gesture, so the context is built lazily on the first key *or pad button* — a
controller player never touches the keyboard, and without the pad path their audio would
never start at all. And every entry point is inert rather than throwing when there is no
context, which is the same path a machine with no audio device takes and the path the
node test harness takes.

Covered by the `== audio ==` block in `smoke_test.js`.


## Character select: portrait + identity grid

The grid+inspector split solved the *layout* problem — cards no longer shrink as the
roster grows — but it never solved the identity one. Twenty-three red suits at 96x86 are
indistinguishable, so you navigated the grid by reading names rather than by seeing
anyone, and the detail panel down the right side was a tall narrow column that forced
every move's name and its qualifier onto one 12px line.

Three regions now, each with one job:

- **Portrait pane** (`SEL.POR_*`, left). The fighter under the picking slot, drawn at up
  to 2.6x with a backlight disc in their own palette colour behind them, over name,
  series and year, mechanic, colour swatches and the stat bars. The grid can only ever
  say "this one"; something has to say "*THIS* one", and at 102px a tile never will.
- **Roster grid** (`SEL.GRID_*`, right). Pinned to `SEL.ROWS` rows — it widens and
  re-fits the tile width as fighters are added rather than growing a row, because a
  fourth row would run into the movelist. Every tile is washed top-to-bottom in that
  fighter's own palette colour with a colour spine down its left edge, and carries its
  series year top-left. A tile tells you who it is before the sprite resolves.
- **Movelist strip** (`SEL.MOVE_*`, under the grid). Two rows per column, columns absorb
  the roster. Across the full width a move's qualifier gets its own line instead of being
  crushed onto the name's.

`SERIES` maps each fighter to their show and year. **Worth checking** — it was written
from knowledge of the franchise, not from a source in the repo.

### The layout asserts changed shape

`roster_test.js` no longer asks "how many rows fit before the bottom bar" — the grid is
fixed at three rows by construction. It asks whether the roster still fits in
`ROWS x COLS`, whether a row ever appears past `ROWS`, and whether the tile stays wide
enough to see a fighter in (`>= 64px`). The old panel asserts became portrait asserts.

## HUD: angled panels, and a real collision fixed

The classic HUD had a bug, not a preference problem. Its mechanic readout right-aligned
onto the same baseline the gauge captions start from on the left, so a long one --
`PREY: PEGASUS ShiShiRed`, `GALLEON BUSTER`, `COOLDOWN 9s` -- painted straight through the
fighter's name. Lifted 46px clear and bounded with `fitText` so it ellipses instead of
overlapping. `render_hud.py`'s overlap pass now reports **0 overlapping pairs** for both
styles; it was reporting the collision all along.

The default (`zones`) HUD was rebuilt as a leaning panel:

- **The lean is load-bearing.** Four rectangles shoulder to shoulder read as one wall
  across the bottom of the screen; a skewed edge separates them without a gap wide enough
  to notice.
- **A portrait crop, not the whole figure shrunk.** At 40x33 a full body is a smudge; a
  head-and-shoulders crop of the same pixels is recognisably a person, which is the point
  of putting a portrait on a nameplate rather than a name.
- **Tinted toward the fighter, edged in the slot colour.** At four players you need both
  "who is this" and "which controller is that".
- **Cooldowns are named chips, not bars.** The old row stacked a 9px caption under a 6px
  bar and at speed neither was readable. A chip is lit or unlit with the input written
  inside it, and the fill *is* the cooldown clock.
- **78px tall instead of 104** — the chips did the whole job of a bar plus a caption — and
  lifted 18px off the bottom edge.

The shield lost its `SHIELD` label and became a hairline along the top of the bottom band:
it only ever answers "how much is left", and the word was costing 38px of a row with four
other things in it.


## Animation Lab (MATCH SETUP → MODE → ANIM LAB)

The MODE row is a three-way cycle now — VERSUS / TRAINING / **ANIM LAB** — and START on
the lab opens a per-fighter, per-animation inspector instead of a match.

It exists because two animation failures are invisible while the game runs:

1. **A missing animation key.** `drawAtlasFrame` falls back to `idle` for a key the atlas
   does not have, so the fighter just does the wrong thing and nothing errors. The lab
   lists every key the fighter's own definition asks for, marks the absent ones in red,
   and says outright what happens at runtime.
2. **A rect cut through the figure.** Four sensible integers that happen to be cut in the
   wrong place. You can only see it against the sheet, so the lab draws the rect *on the
   pixels it was cut from*.

Three views, stacked, answering three questions:

- **Playback** — does it look right moving? Ground line, centre line, anchor crosshair,
  the frame rect in blue and the ink bounds in green, and the previous frame ghosted
  behind so a frame that jumps out of line with its neighbour is visible rather than
  remembered.
- **Filmstrip** — is every frame the pose it should be, and are there the right number?
- **Sheet view** — yellow is this frame's rect, blue are the other frames of the same
  animation, green is where the ink actually is. A rect that has drifted off its
  neighbours' grid shows up as the one that does not line up.

### The bleed test

The first version flagged any frame whose ink touched the rect edge and lit up **94% of
the roster** — because these atlases are tight-trimmed, so ink touching the edge is what a
*correct* rect looks like. That check was measuring the trim, not the defect.

What actually means "cut through the figure" is ink that **continues past** the edge: a
pixel on the boundary whose neighbour just outside the rect is also ink. A real silhouette
edge has transparency outside it; a severed arm does not. That needs the sheet around the
rect, so the pixel read is padded by 2px and each edge is tested for contiguity. Threshold
is 3px — one or two pixels of anti-aliased fringe crossing the line is normal here, and
flagging it would bury the real cuts. The footer names the offending edge and the depth,
because "it is clipped" is not actionable and "6px runs off the left edge" is.

### Flags

**Hard** (worth acting on): `CUT` the figure carries on past the rect · `AIR` the rect is
mostly empty · `DUPE` identical rect to the previous frame · `EMPTY` fully transparent.
**Soft** (`W?` / `H?`, dim): unusual size for the animation. On a tight-trimmed atlas the
rect follows the pose, so a swing frame is legitimately much wider than an idle one — at a
30% threshold these fired on 168 frames and buried the 17 that were really cut. They sit
at 50% and render as a dim marker.

**ENTER / START sweeps the whole roster** (~2000 frames, a second or two) and puts the
counts in the fighter list: ✖ missing keys, ✂ cut frames. It is on demand rather than on
entry because it is far too much work to do inside a draw call.

### Controls

▲▼ animation · R-SHIFT/Y + ▲▼ fighter · ◀▶ step frame (auto-pauses) · Z/A play-pause ·
C/LB cycle colour skin · X sheet zoom · ENTER/START sweep · ESC/B back.

### What the first sweep found

- **GaoRed: 11 animation keys the engine asks for that the atlas does not have** —
  `bearcharge`, `guardianbarrier`, `guardianfinish`, `musclebomber`, `musclefinish`,
  `muscleimpact`, `peacock`, `rhinokick`, `toppyturtle`, `upsmash`, `wallabyvault`. Every
  one of those silently draws idle in a match.
- **Wild Gozyu: 17 cut frames** across `idle`, `walk`, `jump` and `attack` — essentially
  his whole base set. A slicing problem for that one fighter, not a scattering of bad cells.
- **FiveRed: 5 untrimmed rects** in `jumpstart`, `jumpfall`, `landing`, `hurtheavy`.
- **RyusoulRed: 1**, in `brachio`.
- The other 19 fighters came back clean.

Covered by the `== animation lab ==` block in `smoke_test.js`. The known-gap list there is
deliberately exact: when GaoRed's art lands, that assert fails until the line is deleted.
