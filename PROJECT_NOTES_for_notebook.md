# Sentai Smash — Project Notes

A browser-based Super Sentai platform fighter (Smash-style), built in vanilla
JavaScript on the HTML5 Canvas, single self-contained `SENTAI-SMASH.html` build.
This document captures the architecture, the sprite pipeline, per-character kits and
mechanics, and the hard-won lessons, so the whole project can be reasoned about from one
source.

## Build & structure

- **Source files:** `game.js` (engine, ~3500 lines), `atlases.js` (base64-embedded
  sprite atlases + fx + palettes), `index.html`. `build.py` inlines all three into the
  single-file `SENTAI-SMASH.html` that runs from a double-click.
- **Always run `build.py` after any asset or `game.js` change** — the single-file build
  goes stale otherwise, which caused repeated "why isn't my change showing" confusion.
- **Tests:** `smoke_test.js` (kit state machine), `car_test.js` (Boon's garage), and
  `roster_test.js` (every matchup KOs, no sliver/degenerate frames, HUD/select layout
  math). All headless via a stubbed canvas.

## Roster (11 fighters)

Full-kit fighters (idle/walk/run, jab chain, 5 aerials, jump arc, 4 directional
specials): **RyusoulRed** (Soul Swap), **GekiViolet** (Beast Drive), **HurricaneRed**
(Ninja Stocks), **ShinkenRed** (Mojikara), **GO-Red** (Lifeline Tether), **GOZYUWOLF**
(Predator Mark, new v3 sheet).

Skeleton-kit fighters (5–7 anims, being upgraded from v2 ChatGPT sheets): **BoonRed**
(Boonboom Garage), **WILD GOZYUWOLF** (the original Gozyu), **MegaRed** (Data Install),
**TimeRed** (Chrono Access), **RedRacer** (Gear Shift).

## Signature mechanics

- **Data Install (Mega):** a meter that fills from damage dealt AND taken; never spent,
  tiers up 0/25/50/75/100 and multiplies his damage.
- **Chrono Access (Time):** SHIELD+C drops the world into slow motion (everyone but Time
  Red advances on 1 of every 3 frames). He gets a free burst window until he lands a
  special — that hit snaps time back into one big impact: a hard launch, or a KO-grade
  blast if the victim is at 110%+.
- **Gear Shift (Racer):** SHIELD+C cycles gears 1→4; higher gears give speed and damage,
  4th adds i-frames on active frames; locked in until a special connects.
- **Ninja Stocks (Hurricane):** the third jab hit banks a stock; SIDE+X Hurricane Ball
  spends 2 stocks at a full bank to become a tornado; SHIELD+C Wind Dash.
- **Predator Mark (Gozyu):** SHIELD+C marks the nearest foe; the new GozyuWolf carries
  the Tegasword and a two-hit WOLF CLAW SLASH (dagger, then Tegasword+claw).
- **Soul Swap (Ryusoul):** cycles dino souls, each changing his special art/stats.
- **Lifeline Tether (GO-Red):** rescue-line specials.

## Boon's Boonboom Garage — per-car identity

- **MIXER:** its mortar patch primes anyone who wades through it; their next hit lands
  for 2×.
- **DOZER:** drives through, blade catches twice per pass.
- **DUMP:** drives through for 1.5×.
- **WAGON:** scoops the first victim and drives off with them (a relocation tool, low
  damage — aim it at the ledge).
- **PATROL:** fires a stunning laser, then the car launches anyone still stunned.
- COMBINATION DASH (SIDE+C) is a convoy: Boon leads all six garage vehicles down the
  road, one every five frames.

## Sprite pipeline (the core of the work)

- **Sheet format spec** lives in `sheet_generation_prompts.md`: 1254×1254, **magenta
  #FF00FF chroma-key background**, 16 equal columns, numbered header, labels in the left
  margin, one figure per cell, effects that leave the body (projectiles, auras) in their
  own cells. Magenta was chosen after measuring that black collides with dark armour and
  white collides with gloves/helmets; magenta never gets within 94 of any suit colour.
- **`slice_grid.py`** slices grid-format sheets: detects background from the border,
  reads columns from the header, bands rows by content, keys alpha off distance-from-bg,
  splits rows bridged by tall FX, and despills the chroma fringe.
- **`segment_rows.py`** handles sheets whose attack/special poses don't align to the
  column grid: it segments each row into actual figure clusters by content gaps, then
  splits over-wide blobs. `split_bodies` splits a cell holding two figures.
- **`build_gored.py` / `build_gozyu.py`** map segmented figures to engine animation
  names, run an `is_figure` filter (keep only frames with a full-height body so bare
  arcs/streaks/projectiles are dropped), and route effect cells to separate FX sprites.
- **`repair_alpha.py`** rebuilds figures eroded by over-aggressive keying (Ryusoul, dark
  suit on black). **`declutter.py`** drops detached debris blobs. **`clean_fx.py`**
  strips captions and dividers baked into fx sprites.

## Battle HUD

Two layouts, chosen on the **BATTLE HUD** row of MATCH SETUP and remembered in
`localStorage` (`ss_hudStyle`):

- **ZONES (default)** — a 324px-max panel per fighter, cut into three bands with a rule
  between each: *identity* (slot tag, name + skin, stock pips), *damage + signature
  mechanic*, *shield + special cooldowns*. Band heights are constants
  (`HUD_PH/HUD_IDH/HUD_MIDH`), so a new fighter can't land its readout on top of a
  cooldown label the way the old layout did.
- **CLASSIC** — the original compact 240×88 stack, kept for players who want the stage
  clear. `drawHUDClassic()`.

`mechHUD(p)` collapses every signature mechanic to one shape — `{icon, label, sub,
meter, mcol, ready}` — so the panel draws a single layout instead of a fourteen-branch
if-chain. `icon` names a sprite that is already in `FX_NAMES`, so the HUD reads off the
same art the moves throw: dino heads for Soul Swap, 火/雷/心/武 for Mojikara, the
numbered gear badges for Gear Shift, the clock for Chrono, the garage cars for Boon,
the V-Lancer for GO-Red, `robogear`/`onishock` for Avataro Change, `starmeteor` for
Lucky Star. Icons carry the mechanic's identity; text carries the state words
(`SH+C ready`, `cooldown 2s`). A `ready` mechanic gets a faint tinted plate behind its
icon. The icon cell is 40×33, not square — dino heads and cars are wide sprites.

**Verifying the HUD headlessly:** `hud_preview.js` loads the real `game.js` behind a
recording canvas and dumps every primitive to JSON; `render_hud.py` paints that JSON to
a PNG *and reports any two text runs whose boxes intersect*. The old layout reports 4
overlapping pairs at 4 players; the new one reports 0. Set `HUD_TARGET=mode` to shoot
the MATCH SETUP screen instead.

    node hud_preview.js ryusoul,geki,boon,racer zones /tmp/h.json
    python3 render_hud.py /tmp/h.json out.png

**`apply_hud_patch.py`** re-applies the whole HUD change to a fresh `game.js`. It is
idempotent and asserts every anchor appears exactly once — written because `game.js` is
edited from more than one place and the HUD work was clobbered once mid-change.

TODO: a **CONTROLS** row next to BATTLE HUD in MATCH SETUP — gamepad detection and
button rebinding, so pad users aren't stuck on the keyboard map. `SETUP_ROWS` is
addressed by name specifically so adding it can't shift the other rows' indices.

## Hard-won lessons

- **A black background collides with dark armour; white with gloves/boots. Magenta is
  the only safe chroma key** for a red-ranger roster — this is why so many early sheets
  keyed badly.
- **Effects belong on separate cells, drawn by the engine at their own position** —
  baking arcs into pose frames created bugs (a caption and a spare fighter inside one fx
  sprite; a missing sprite painting a solid rectangle; bare-FX cells playing as animation
  frames). Sprite frames should be figures only.
- **Sheets whose poses don't sit on the column grid need content-segmentation, not
  fixed columns** — fixed slicing cuts through bodies.
- **The match opens with a 180-frame invulnerability countdown**; headless tests must
  settle past it before measuring hits.
- **Kill stray background `node` processes before timing anything** — orphaned test runs
  competing for CPU made suites look hung when they weren't.
- **Version control by hand is error-prone here:** the current tree is
  `toku/sentai-smash-current/`; older `sentai-smash/` and `sentai-smash-v2/` are dead.
