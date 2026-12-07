# Stage background prompts — SKY CARRIER & MAGMA CORE

Prompts for generating the two stages that currently draw procedurally. The other three
(Command Base, Final Frontier, Training Lab) already use the plates cut from your design
sheets by `slice_stages.py` and don't need these.

---

## Before you paste: two things that matter more than the wording

**1. Attach a reference image.** Upload `assets/stages/command_base.png` (or
`final_frontier.png`) with the prompt and add:

> Match the art style, line weight, colour saturation and level of detail of the attached
> reference image exactly. This is a new stage for the same game.

This is the single biggest lever on whether the new stages look like they belong next to
the three you already have. Without it you'll get a generically "pixel art" image that
sits wrong beside them.

**2. Ask for landscape.** Request the widest format offered (1536×1024). The plate gets
fitted to 1280px wide in-engine, so width is what counts; I crop and register vertically.

The layout percentages below are what make the image usable — the collision boxes are
already fixed in `game.js`, so the painted decks have to land near them. They don't have to
be pixel-exact; `preview_stages.py` shows the mismatch and the `dy` value absorbs the rest.

---

## STAGE 4 — SENTAI SKY CARRIER

```
A 16-bit SNES-era pixel art background for a 2D side-scrolling fighting game stage.

SCENE: the flight deck of a colossal flying aircraft carrier, seen from the side at
sunset, cruising high above an ocean of clouds.

COMPOSITION — strictly side-on, eye level, level horizon, no perspective tilt, no
vanishing point. Wide cinematic framing. Everything reads as flat parallax layers.

LAYOUT (percentages are of the full image):
- A single unbroken flat runway deck running left to right across the frame, its top
  surface at about 76% down from the top, spanning from 11% to 89% of the width.
- A tall island superstructure with radar masts and lit bridge windows on the RIGHT,
  its walkable roof deck at about 56% down, spanning 67% to 86% of the width.
- A steel catapult gantry on the LEFT, its walkable top at about 56% down, spanning
  16% to 33% of the width.
- A slim radar mast platform at the TOP CENTRE, about 38% down, spanning 44% to 58%.
- Below the deck: the carrier's hull underside with rows of glowing blue lift-fan
  engines, then open sky. The bottom 12% should be dark and uncluttered.

DETAIL: deck edge lights, painted runway centreline markings, yellow and black hazard
chevrons along the deck edges, red heraldic banners with a winged shield emblem,
antenna arrays, riveted armour plating, a few escort jets as small distant silhouettes.

PALETTE: sunset — deep indigo at the top through violet and rose to burnt orange at the
horizon. Cool steel greys and gunmetal on the ship, warm rim light along every top edge
facing the low sun. Accent colours: crimson red, gold, and cyan engine glow.

STRICTLY EXCLUDE: no characters, no people, no robots, no text, no lettering, no logos,
no title cards, no captions, no UI, no HUD, no health bars, no borders, no framing
panels, no watermark, no signature. Background plate only.
```

---

## STAGE 5 — SENTAI MAGMA CORE

```
A 16-bit SNES-era pixel art background for a 2D side-scrolling fighting game stage.

SCENE: a vast underground volcanic reactor chamber carved into black basalt, built over
an open lake of molten lava.

COMPOSITION — strictly side-on, eye level, level horizon, no perspective tilt, no
vanishing point. Wide cinematic framing. Everything reads as flat parallax layers.

LAYOUT (percentages are of the full image):
- A broad flat rock shelf across the CENTRE, its top surface at about 75% down,
  spanning 23% to 77% of the width. This is the main ground.
- A steel catwalk with red safety railings on the LEFT, walkable surface at about 60%
  down, spanning 5% to 25% of the width.
- A matching catwalk on the RIGHT at the same height, spanning 75% to 95%.
- A narrow suspended gantry at TOP CENTRE, about 40% down, spanning 42% to 58%.
- Below everything: an open lava lake filling the bottom 11% of the frame, its surface
  bright and molten, throwing orange light upward onto the undersides of the platforms.

DETAIL: a huge glowing segmented reactor ring mounted on the back wall behind the centre
gantry; stalactites and hanging industrial machinery from the ceiling; heavy pipework
and support struts; grated steam vents set into the catwalk floors; cracked cooling
crust on the lava surface; embers drifting upward.

PALETTE: dark and warm. Near-black basalt and deep maroon shadows in the upper two
thirds, rising through rust and ember orange, to blinding yellow-white at the lava
surface. Cold steel grey on the catwalks so they read against the heat. Every downward
facing surface lit from below.

STRICTLY EXCLUDE: no characters, no people, no robots, no text, no lettering, no logos,
no title cards, no captions, no UI, no HUD, no health bars, no borders, no framing
panels, no watermark, no signature. Background plate only.
```

---

## After you have the images

```bash
python preview_stages.py sky_carrier magma_core
```

1. Save them as `assets/stages/sky_carrier.png` and `assets/stages/magma_core.png`.
2. Run the command above — it composites each plate with the real collision boxes drawn
   on top, so you can see whether the painted decks line up with where fighters stand.
3. If a deck sits high or low, change that stage's `dy` in `game.js` (`SC_ART` / `MC_ART`)
   and in `preview_stages.py`, then re-run. Positive `dy` pushes the plate down.
4. Add `'sky_carrier'` and `'magma_core'` to `STAGE_ART_NAMES` in `game.js`.
5. `python build.py`

Nothing breaks at any point in this sequence — until a name is in `STAGE_ART_NAMES` and
the file exists, the stage just keeps drawing procedurally.

---

## STAGE 6 — SKY ARENA (the neutral stage)

Note the layout here is unusually strict: this is the game's default stage and its float
spacing is balanced, so the platforms cannot move to suit the picture.

```
A 16-bit SNES-era pixel art background for a 2D side-scrolling fighting game stage.

SCENE: a floating tournament arena — a single great stone-and-steel platform suspended in
bright daylight high above an endless sea of clouds.

COMPOSITION — strictly side-on, eye level, level horizon, no perspective tilt, no
vanishing point. Wide cinematic framing. Everything reads as flat parallax layers.

LAYOUT (percentages are of the full image):
- One broad flat arena platform across the CENTRE, its top surface at about 72% down,
  spanning 19% to 81% of the width. Beneath it, a tapering stone-and-steel underside with
  glowing blue thrusters holding the whole thing aloft.
- Two smaller floating pads, one on each side, tops at about 55% down: the left spanning
  30% to 44% of the width, the right spanning 56% to 70%. Each has its own small thruster
  pod underneath. They float free — nothing connects them to the main platform.
- Tall banner masts rising from both ends of the main arena, flying long crimson pennants
  with a gold winged shield emblem.
- Layered banks of white and pale blue cloud filling the lower third and the far distance,
  with a few distant mountain peaks breaking through them.

DETAIL: a large faded emblem inlaid into the arena floor; carved stone edging with metal
reinforcement; running lights along the platform rims; a bright high sun in the upper left
with visible bloom.

PALETTE: clean and bright — deep azure at the top through pale cyan to near-white at the
horizon. Warm sunlit grey stone, steel and gold trim, crimson banners, cyan thruster glow.
This is the friendliest, most open stage in the set; it should feel airy, not moody.

STRICTLY EXCLUDE: no characters, no people, no robots, no text, no lettering, no logos,
no title cards, no captions, no UI, no HUD, no health bars, no borders, no framing
panels, no watermark, no signature. Background plate only.
```

---

## STAGE 7 — ANALYSIS LAB (the training stage)

This one has a hard functional constraint the others don't: the game draws a cyan range
grid, a height ladder and a live frame-data readout **on top** of the middle of this stage.
If that band is busy or bright, the measuring tools stop being readable. The prompt asks
for a dark, quiet centre on purpose — that is a feature, not an oversight.

```
A 16-bit SNES-era pixel art background for a 2D side-scrolling fighting game stage.

SCENE: a long, clean underground testing hall — a combat analysis laboratory with a
polished floor running the full width of the room.

COMPOSITION — strictly side-on, eye level, level horizon, no perspective tilt, no
vanishing point. Wide cinematic framing. Everything reads as flat parallax layers.

LAYOUT (percentages are of the full image):
- A single unbroken flat floor across the bottom, its top surface at about 72% down,
  spanning 9% to 91% of the width. No steps, no obstacles, nothing on it.
- The MIDDLE BAND of the image, from roughly 35% to 72% down, must be DARK, PLAIN and
  LOW CONTRAST — a deep unlit steel back wall with only faint panel seams. Keep it almost
  empty. Do not put bright screens, lights or machinery in this band.
- All the visual interest belongs ABOVE 35%: a row of large glowing diagnostic monitors
  showing waveforms and bar charts, ceiling light strips, overhead trusses and cabling.
- Tall equipment racks with small blinking indicator lights stand against the far LEFT and
  far RIGHT edges only, outside 10% and 90% of the width.

DETAIL: brushed steel wall panels with rivets and seams; a large faded winged shield
emblem high on the back wall; calibration stripes painted on the floor; heavy cable
conduits running along the ceiling.

PALETTE: cool and dim — gunmetal, slate blue and near-black, lit by cyan and pale blue
instrument light. Deliberately darker and flatter than the other stages, especially
through the centre of the frame.

STRICTLY EXCLUDE: no characters, no people, no robots, no text, no lettering, no logos,
no title cards, no captions, no UI, no HUD, no health bars, no borders, no framing
panels, no watermark, no signature. Background plate only.
```

### Importing these two

Same flow as before, but the letterbox trimmer already knows about them. Save the files
next to the project folder as `stage 6 - sky_arena.jpg` and `stage 7 - analysis_lab.jpg`,
then:

```bash
python slice_stages4_5.py
```

It trims the black bars, writes `assets/stages/arena.png` and `assets/stages/lab.png`, and
prints the art→canvas transform. Then `python preview_stages.py arena lab` to check the
decks line up, adjust `SA_ART.dy` (currently 60) or `AL_ART.dy` (40) if they don't, add
`'arena'` and `'lab'` to `STAGE_ART_NAMES`, and `python build.py`.

Both stages already call `drawBackdrop()` first and fall back to their procedural art, so
nothing breaks at any point — and their animated layers (clouds, thrusters, banners; the
scope, bar bank and scanner) draw over a plate exactly as they do over the procedural
version.

## If a plate comes back with a caption bar or border

`slice_stages.py` has a `patch()` helper that covers a rectangle with a mirrored donor
region from elsewhere in the same image — that's how the title plates and the hazards
sidebar were removed from the original sheets. Same trick works here.
