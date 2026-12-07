'use strict';
// ============================================================
// SENTAI SMASH — platform fighter POC
// Screens: MODE -> SELECT -> FIGHT -> RESULT
// Modes: 1P vs CPU, 2P versus, CPU vs CPU (watch)
// P1: ◄ ► move, ▲ jump, ▼ drop · Z MELEE (▼+Z crouch, ◄/►+Z heavy, air = directional)
//     X SPECIAL (directional: X / ◄►+X / ▲+X / ▼+X) · C shield (+◄/► roll, +▼ spot dodge)
//     R-SHIFT mechanic · ENTER pause
// P2 (2P mode only): A/D move, W jump, S drop, J melee, K special, L shield, SPACE mechanic
// ============================================================
const W = 1280, H = 720;
const cv = document.getElementById('game'), ctx = cv.getContext('2d');
ctx.imageSmoothingEnabled = false;

// ---------------- CONFIG ----------------
const CFG = {
  gravity: 0.52, maxFall: 13, fastFall: 18,
  groundAccel: 0.9, airAccel: 0.42, groundFric: 0.82, airFric: 0.985,
  stocks: 3,
  blast: { left: -220, right: W + 220, top: -320, bottom: H + 200 },
  hitstopBase: 4,
  shieldMax: 100, shieldDrain: 0.22, shieldRegen: 0.3, shieldDmgMult: 2.4,
  shieldBreakStun: 150,
};
// TRAINING LAB wallsplat: how hard you have to arrive, how much comes back, and the extra
// hitstun the splat is worth. Tuned so a heavy launch splats and a jab-height hit does not.
const WALLSPLAT_MIN = 6, WALLSPLAT_BOUNCE = 0.45, WALLSPLAT_STUN = 14;

// ---------------- STAGES ----------------
// The three SUPER SENTAI WORLD stages come off the design sheets, which are laid out in
// 800x480 space. This canvas is 1280x720, so every x is the sheet value x1.6. Heights are
// deliberately NOT scaled blind: a single jump clears about 160px here (13^2 / 2*0.52),
// and a straight x1.5 would have put Command Base's side ledges 195px up -- double-jump
// only. Ledge gaps are pinned to the arena's play-tested 135-140px instead, so the
// silhouette from the sheet survives but every platform is reachable off one jump.
//
// `plats[0]` used to double as "the whole stage" for the CPU, the tether and ground FX.
// FINAL FRONTIER has no single main platform -- it has a hole where one would be -- so a
// stage can now declare an explicit `main` span, and stageMain() reads that. Stages that
// don't declare one still fall back to plats[0], so arena and lab are unchanged.
const STAGES = {
  // The two originals. Their geometry is untouched -- the arena's float spacing and the
  // lab's clean runway are play-tested and the rest of the game is balanced around them.
  // What changed is the presentation: both were on the old red-checkerboard placeholder
  // background, which looked nothing like the six Super Sentai World stages beside them.
  // Neither carries hazards, by design: the arena is the neutral stage and the lab is a
  // measuring instrument. They are animated, not eventful.
  arena: {
    id: 'arena', name: 'SKY ARENA', theme: 'Super Sentai World',
    hint: 'floats and ledges \u00b7 the classic \u00b7 no hazards',
    plats: [
      { x: 240, y: 560, w: 800, solid: true  },   // main stage
      { x: 380, y: 420, w: 180, solid: false },   // left float
      { x: 720, y: 420, w: 180, solid: false },   // right float
    ],
    edge: '#ff3a4a',
    init: saInit, update: saUpdate, drawBg: saDrawBg, drawFg: saDrawFg,
  },
  lab: {
    id: 'lab', name: 'ANALYSIS LAB', theme: 'Super Sentai World',
    hint: 'flat floor \u00b7 range grid \u00b7 frame data \u00b7 no hazards', lab: true,
    plats: [
      { x: 120, y: 560, w: 1040, solid: true },   // one long runway, nothing in the way
    ],
    edge: '#50c8ff',
    init: alInit, update: alUpdate, drawBg: alDrawBg, drawFg: alDrawFg,
  },

  // ---- STAGE 1: a wide heli-pad with two symmetric outriggers. Grounded and tactical.
  command_base: {
    id: 'command_base', name: 'SENTAI COMMAND BASE', theme: 'Super Sentai World',
    hint: 'heli-pad \u00b7 barrels, sentry lasers, live floor panels',
    plats: [
      { x: 168, y: 540, w: 948, solid: true  },   // heli-pad, standing on the painted front lip
      { x: 70,  y: 432, w: 232, solid: false },   // left outrigger block
      { x: 978, y: 432, w: 244, solid: false },   // right outrigger block
    ],
    spawns: { 2: [[400, 380], [880, 380]], 3: [[340, 380], [640, 300], [940, 380]],
              4: [[300, 380], [520, 300], [760, 300], [980, 380]] },
    init: cbInit, update: cbUpdate, drawBg: cbDrawBg, drawFg: cbDrawFg, hazards: cbHazards,
  },

  // ---- STAGE 2: a fortress broken across five islands over an open chasm. Wide and airy.
  final_frontier: {
    id: 'final_frontier', name: 'SENTAI FINAL FRONTIER', theme: 'Super Sentai World',
    hint: 'floating fortress \u00b7 gravity rift below \u00b7 drifting debris',
    plats: [
      { x: 24,  y: 492, w: 436, solid: true  },   // lower-left island
      { x: 716, y: 492, w: 444, solid: true  },   // lower-right island
      { x: 160, y: 340, w: 290, solid: false },   // left wing deck
      { x: 800, y: 340, w: 260, solid: false },   // right wing deck
      { x: 448, y: 220, w: 306, solid: false },   // top deck
    ],
    // The chasm runs 460..716 between the two lower islands; `main` is the whole lower span
    // so the CPU treats the pit as stage it can cross, not as a blast zone.
    main: { x: 24, y: 492, w: 1136 },
    pit: { x0: 460, x1: 716 },
    spawns: { 2: [[300, 380], [980, 380]], 3: [[240, 380], [600, 140], [1000, 380]],
              4: [[180, 380], [380, 380], [820, 380], [1020, 380]] },
    init: ffInit, update: ffUpdate, drawBg: ffDrawBg, drawFg: ffDrawFg, hazards: ffHazards,
  },

  // ---- STAGE 3: a sealed cage. No side blast zones -- the walls hold you in, so the only
  // way out is straight up. Built for wallsplats, rebounds and close-quarters pressure.
  training_lab: {
    id: 'training_lab', name: 'SENTAI TRAINING LAB', theme: 'Super Sentai World',
    hint: 'walled cage \u00b7 wallsplats \u00b7 targets, laser grid, sparring dummies',
    plats: [
      { x: 48,  y: 558, w: 1184, solid: true  },  // sunken training floor, wall to wall
      { x: 48,  y: 404, w: 250,  solid: false },  // left service walkway
      { x: 982, y: 404, w: 250,  solid: false },  // right service walkway
    ],
    // Blast-zone guards: the room's own steel walls, which is why there are no side KOs here.
    walls: [ { x: 48, y0: 0, y1: 558, side: 'left' }, { x: 1232, y0: 0, y1: 558, side: 'right' } ],
    spawns: { 2: [[420, 420], [860, 420]], 3: [[340, 420], [640, 300], [940, 420]],
              4: [[260, 420], [480, 300], [800, 300], [1020, 420]] },
    init: tlInit, update: tlUpdate, drawBg: tlDrawBg, drawFg: tlDrawFg, hazards: tlHazards,
  },

  // ---- STAGE 4: the flight deck of a carrier in the air. A long runway with the island
  // superstructure to one side -- the widest stage in the set, and the only one that moves.
  sky_carrier: {
    id: 'sky_carrier', name: 'SENTAI SKY CARRIER', theme: 'Super Sentai World',
    hint: 'flight deck at altitude · jet launches, crosswind, arrestor cable',
    // Read off the painted plate, not invented: the runway, the catapult gantry, the island
    // walkway under the banners, and the radar deck up top.
    plats: [
      { x: 40,  y: 498, w: 1200, solid: true  },  // flight deck
      { x: 163, y: 380, w: 262,  solid: false },  // catapult gantry
      { x: 810, y: 382, w: 130,  solid: false },  // island walkway
      { x: 492, y: 247, w: 298,  solid: false },  // radar deck
    ],
    edge: '#ffd040',
    spawns: { 2: [[420, 340], [860, 340]], 3: [[340, 340], [640, 150], [940, 340]],
              4: [[280, 340], [520, 300], [760, 300], [1000, 340]] },
    init: scInit, update: scUpdate, drawBg: scDrawBg, drawFg: scDrawFg, hazards: scHazards,
  },

  // ---- STAGE 5: a reactor gallery over an open lava lake. Two high catwalks and a low
  // central shelf -- the shelf is the good ground, and the lava is what makes it expensive.
  magma_core: {
    id: 'magma_core', name: 'SENTAI MAGMA CORE', theme: 'Super Sentai World',
    hint: 'reactor over lava · surges, ember fall, steam vents',
    // The shelf is inset from the painted crust so its ends are real ledges -- walk off one
    // and you drop past the catwalks into the lava, which is the whole point of the stage.
    plats: [
      { x: 80,  y: 505, w: 1120, solid: true  },  // central rock shelf
      { x: 0,   y: 405, w: 358,  solid: true  },  // left catwalk
      { x: 922, y: 405, w: 358,  solid: true  },  // right catwalk
      { x: 495, y: 232, w: 290,  solid: false },  // core gantry
    ],
    main: { x: 80, y: 505, w: 1120 },
    edge: '#ff9040',
    spawns: { 2: [[420, 340], [860, 340]], 3: [[340, 340], [640, 140], [940, 340]],
              4: [[200, 300], [440, 340], [840, 340], [1080, 300]] },
    init: mcInit, update: mcUpdate, drawBg: mcDrawBg, drawFg: mcDrawFg, hazards: mcHazards,
  },
};
const STAGE_IDS = Object.keys(STAGES);
let stageId = 'arena';
// A COPY of the stage's platform list, not the list itself: the Red Ressha Vault pushes a
// temporary solid onto it, and mutating STAGES[...].plats would leave that engine parked
// on the stage for every match afterwards.
let PLATFORMS = STAGES[stageId].plats.slice();
let WALLS = STAGES[stageId].walls || [];
// Per-match scratch space for background animation and hazard state machines. Wiped and
// re-seeded by initStage() on every startFight, so nothing survives a rematch.
let stageState = {};
let hazardsEnabled = true;      // match-setup toggle; hazards are always off in training
function stageDef() { return STAGES[stageId]; }
// "The stage" for anything that wants one span to reason about: CPU off-stage checks,
// the tether's edge latch, the wind dash clamp.
function stageMain() { return STAGES[stageId].main || PLATFORMS[0]; }

// ---- Zenkaizer: KIKAINOID GEAR SWAP + SUPER ZENKAIZER INSTALL ----
const ZEN_SWAP_COOL = 15;       // Geartlinger swap lockout, per the wiring guide
const ZEN_BUILD = 0.06;         // ZenKaiju gauge per frame in neutral -- a full bar in ~28s
                                // of pure spacing, so combat is much the faster route
const ZEN_SUPER_NEED = 100;     // the guide's "100% gauge" gate on R-SHIFT + C
const ZEN_SUPER_DUR = 360;      // the guide's 6-second install
const ZEN_SUPER_WEIGHT = 1.25;  // +25% weight while the plate armour is on
const ZEN_SUPER_REDUCE = 0.75;  // ...and -25% damage taken
const ZEN_JURAN_DMG = 1.12;     // Juran: +12% on melee normals
const ZEN_JURAN_STOP = 4;       // ...and 4 extra frames of hitstop on contact
const ZEN_VROON_SHIELD = 1.30;  // Vroon: +30% shield-break damage
const ZEN_VROON_BLOCK = 6;      // ...and 6 extra frames of block-stun
const ZEN_GAON_RC = 2;          // Gaon: 2 frames shaved off every normal's recovery
const ZEN_MAGINE_FLOAT = 45;    // Magine: frames of low gravity a connected normal applies
const ZEN_FLOAT_GRAV = 0.42;    // ...and the share of gravity that floater falls at
const ZEN_SECCHAN_WINDOW = 20;  // active frames of the Secchan Alert brace
const ZEN_SECCHAN_DIZZY = 45;   // dizzy the caught attacker eats, same order as ToQ's gate
const ZEN_SWORD_CHAIN = 3;      // Juran Sword hits in a row before the blade rings out
const ZEN_RAINBOW_DUR = 150;    // how long the vault platform stays parked as a solid

// ---- GaoRed: BEAST SOUL + the three Power Animal configurations ----
const GAO_SWAP_COOL = 15;        // the wiring guide's 15-frame configuration lockout
const GAO_BUILD = 0.05;          // Beast Soul per frame in neutral -- a full bar in ~33s of
                                 // pure spacing, so combat is much the faster route
const GAO_AWAKEN_NEED = 100;     // the gate on Z+X
const GAO_AWAKEN_DUR = 420;      // 7 seconds of Beast Awakening after the finisher lands
const GAO_AWAKEN_MULT = 1.20;    // the guide's +20% on every strike while it runs
const GAO_PARRY_WINDOW = 20;     // the guide's "braces for 20 frames"
const GAO_PARRY_DIZZY = 40;      // what the counter leaves the attacker in
const GAO_PARRY_SOUL = 15;       // the guide's "+15 Beast Soul" on a successful parry
const GAO_GUARDIAN_REDUCE = 0.85;  // GaoGuardian takes -15% from everything

// THE THREE CONFIGURATIONS. Held as data rather than three branches so the HUD, the
// movelist, the swap, the passives, the drawn SHEET and the specials all read the same
// row -- the same shape TOQ_COLOURS and ZEN_GEARS use, for the same reason.
//   `atlas`  = the sheet he is DRAWN from while this configuration is up. GaoKing has
//              none because the base atlas IS his GaoKing sheet.
//   `speed` / `weight` / `jump` = the passive stat multipliers off the guide.
//   `dmg`    = passive melee multiplier applied in dmgMul.
//   `taken`  = share of an incoming hit he actually takes.
//   `reach`  = multiplier on a normal's hitbox width (GaoGuardian's +15%).
//   `jewels` = the five Power Animal icons the HUD lights as the Beast Soul fills.
const GAO_STANCES = [
  { id:'king', name:'GAOKING', col:'#ff3a20', icon:'gaomedalred', tint:'#ff8020',
    speed:1.10, weight:1.00, jump:1.05,
    jewels:['gaolion', 'gaoeagle', 'gaoshark', 'gaobison', 'gaotiger'] },
  { id:'muscle', name:'GAOMUSCLE', col:'#3ad04a', icon:'gaomedalgreen', tint:'#8adf60',
    atlas:'gaored_muscle', speed:0.90, weight:1.25, jump:0.85, dmg:1.15,
    jewels:['gaojewelgorilla', 'gaojewelbear', 'gaojewelpolar', 'gaojewelrhino',
            'gaojewelmajiro'] },
  { id:'guardian', name:'GAOGUARDIAN', col:'#c8a038', icon:'gaomedalbronze', tint:'#ffd77a',
    atlas:'gaored_guardian', speed:1.00, weight:1.15, jump:1.00,
    taken:GAO_GUARDIAN_REDUCE, reach:1.15,
    jewels:['gaojewelpeacock', 'gaojewelturtle', 'gaojewelwalrus', 'gaojewelwallaby',
            'gaojoey'] },
];
// R-SHIFT + a direction reconfigures him outright. Indices into GAO_STANCES, so the swap
// is a table lookup rather than a chain of ifs -- and DOWN is the guide's failsafe back
// to GaoKing, which is what keeps a one-input way home.
const GAO_DIRS = { right:0, down:0, left:1, up:2 };

// ---- ABARED: DINO GUTS ----
// A masochist's gauge. It does not charge off damage DEALT at all -- feedInstall's
// shared 30%-on-deal is refused for this mechanic -- so the only ways up are eating a
// hit and blocking one, which is the whole character.
const ABA_GUTS_NEED  = 50;     // Dino Guts at which Abare Mode fires, per the guide
const ABA_TAKE_SCALE = 1.0;    // +1 Dino Guts per point of raw damage taken on hit
// SPITE GUARD. Blocking does not negate the hit outright: a fifth of it leaks through
// the shield as real HP, and the engine converts that leak at DOUBLE rate. Blocking a
// 10-damage swing therefore costs 2 HP and pays +4 Dino Guts, which is what stops an
// opponent from starving the gauge by simply refusing to open him up.
const ABA_CHIP_FRAC  = 0.20;
const ABA_CHIP_SCALE = 2.0;
const ABA_ABARE_DUR  = 360;    // 6 seconds of Abare Mode
const ABA_ABARE_DMG  = 1.15;   // the guide's +15% damage...
const ABA_ABARE_SPD  = 1.15;   // ...and +15% speed
const ABA_SPIKE_TICK = 15;     // Spiked Run re-arms its contact box every 15 frames
const ABA_SPIKE_DMG  = 4;
const ABA_BRACE_DUR  = 30;     // Abare Brace Charge's window if the button is tapped
const ABA_BRACE_HOLD = 300;    // ...and the cap on holding it: 5 seconds
const ABA_BRACE_GUTS = 1.5;    // Dino Guts gain while braced
const ABA_BRACE_STUN = 0.5;    // ...and the hitstun he takes for it

// THE TWO STANCES. Same data shape as GAO_STANCES and ZEN_GEARS, and for the same
// reason: the HUD, the passives, the specials and the drawn SHEET all read one row, so
// they cannot disagree about which AbaRed is on screen.
//   `atlas` = the sheet he is drawn from. Base form has none because the base atlas IS
//             his Tyranno Rod sheet.
const ABA_STANCES = [
  { id:'base', name:'ABARED', col:'#e03028', tint:'#ff8848', icon:'abarod' },
  { id:'abare', name:'ABARE MODE', col:'#ff6018', tint:'#ffd070', icon:'abaspike2',
    atlas:'abared_abare', speed:ABA_ABARE_SPD, dmg:ABA_ABARE_DMG },
];

// ---- DINO SOUL SLOTTING (RyusoulRed / Koh) ------------------------------------
// KNIGHT MODE, the install the gauge pays for. Six seconds of super armour and a
// damage step, on the same shape as Super Zenkaizer's timer.
const KOH_KNIGHT_DUR  = 360;   // 6s at 60fps
const KOH_KNIGHT_DMG  = 1.20;  // the guide's +20% in gold armour
const KOH_DEAL_SCALE  = 0.35;  // gauge fed by damage DEALT...
const KOH_TAKE_SCALE  = 0.22;  // ...and by damage taken
const KOH_PARRY_GAUGE = 14;    // what a clean Katasoul parry is worth
const KOH_PARRY_DUR   = 25;    // the guide's 25-frame invulnerable brace
const KOH_PARRY_DIZZY = 34;    // what whoever swung into the shell eats for it
const KOH_SWAP_COOL   = 15;    // the guide's 15-frame swap lockout, as ZEN_SWAP_COOL is

// THE FIVE SOULS. Same data shape as GAO_STANCES / ABA_STANCES / ZEN_GEARS, and for the
// same reason: the HUD, the passives, the swap, the specials and the pose the fighter
// STANDS in all read one row, so they cannot disagree about which Koh is on screen.
//   `stance`    = the idle/walk pose the slotted soul is drawn in. Every one of these is
//                 on the SAME sheet (band 6 of the v3-1 art), so unlike GaoRed and AbaRed
//                 no soul needs an `atlas` -- atlasIdFor is left alone entirely.
//   `dmg`       = passive melee multiplier applied in dmgMul.
//   `reach`     = multiplier on every melee box's width and reach (disjointed hitboxes).
//   `speed`     = passive run-speed multiplier applied in speedMul.
//   `shieldMul` = multiplier on shield damage dealt by normals.
//   `hitstop`   = extra frames of impact freeze when a normal is BLOCKED.
//   `take`      = multiplier on damage received.
//   `weight`    = knockback resistance multiplier.
const KOH_SOULS = [
  { id:'tirano',  name:'TIRANOSOUL',  col:'#ff3040', tint:'#ff9060', dmg:1.15 },
  { id:'tricera', name:'TRICERASOUL', col:'#3a7fff', tint:'#80c0ff', reach:1.15,
    stance:'katastance' },
  // The guide also gives HayaSoul "no landing recovery frames". This engine has no
  // landing-lag system at all -- there is no per-fighter land timer to zero -- so there
  // is nothing to cancel and the row carries only the speed step it can actually apply.
  { id:'haya',    name:'HAYASOUL',    col:'#40d860', tint:'#a0ffb0', speed:1.20 },
  { id:'ankylo',  name:'ANKYLOSOUL',  col:'#ff69b4', tint:'#ffb0d8', shieldMul:1.30,
    hitstop:8, stance:'ankystance' },
  { id:'omo',     name:'OMOSOUL',     col:'#3a3a44', tint:'#d8b040', take:0.85,
    weight:1.25, stance:'omostance' },
];
// R-SHIFT + direction slots a soul outright; R-SHIFT alone ejects back to TiranoSoul, so
// there is always a one-input way home. Indices into KOH_SOULS, so the swap is a table
// lookup rather than a chain of ifs -- the same shape ZEN_DIRS has.
const KOH_DIRS = { up:1, right:2, down:3, left:4 };
// The poses the anim selector picks BY NAME, remapped to the slotted soul's own stance.
// Without this an armoured soul is invisible in play: the specials name their own frames,
// but idle is chosen by name and nothing else would redirect it.
//
// idle ONLY, deliberately. The v3-1 art draws each soul's armour as three STANDING poses
// (band 6) and nothing else -- there is no armoured walk, run or jump cycle on either
// sheet. Remapping the movement poses too would mean flickering between an armoured
// stand and a base-suit step every time he started walking; remapping just the stand
// shows the armour exactly where it reads, and the base suit carries the motion.
const KOH_STANCE_ANIM = { idle: 1, stance: 1 };

// KIKAINOID GEARS. Five stances, one 15-frame swap cooldown. Held as data rather than
// five branches so the HUD, the movelist, the swap, the passives and the specials all
// read the same row -- the same shape TOQ_COLOURS uses, for the same reason.
//   `icon`      = the gear medal the Zenkai Buckle shows in the HUD.
//   `dmg`       = passive melee multiplier applied in dmgMul.
//   `hitstop`   = extra frames of impact freeze on a connected normal.
//   `shieldMul` = multiplier on shield damage dealt by normals.
//   `blockstun` = extra frames a blocking victim is locked down for.
//   `rcCut`     = frames shaved off every normal's recovery.
//   `float`     = frames of low-gravity float a connected normal applies to the victim.
//   `hits`      = normals become multi-hit (the golden claw-gauntlets).
//   `tint`      = the ambient particle colour the stance sheds while it is slotted.
const ZEN_GEARS = [
  { id:'base', name:'ZENKAIZER', col:'#f2f2f2', icon:'zenbuckle', tint:'#ffffff' },
  { id:'juran', name:'JURAN GEAR', col:'#e60012', icon:'zengearjuran', tint:'#ff5a3c',
    dmg:ZEN_JURAN_DMG, hitstop:ZEN_JURAN_STOP },
  { id:'gaon', name:'GAON GEAR', col:'#ffd700', icon:'zengeargaon', tint:'#ffe066',
    rcCut:ZEN_GAON_RC, hits:2 },
  { id:'magine', name:'MAGINE GEAR', col:'#ff70b0', icon:'zengearmagine', tint:'#ffa8d8',
    float:ZEN_MAGINE_FLOAT },
  { id:'vroon', name:'VROON GEAR', col:'#0068b7', icon:'zengearvroon', tint:'#60a8ff',
    shieldMul:ZEN_VROON_SHIELD, blockstun:ZEN_VROON_BLOCK },
];
// R-SHIFT + direction picks a gear outright; R-SHIFT alone ejects back to base. Indices
// into ZEN_GEARS, so the swap is a table lookup rather than a chain of ifs.
const ZEN_DIRS = { down:1, right:2, up:3, left:4 };
// The shared poses the anim selector picks BY NAME, and what the Super install draws
// instead. His attacks name their own frames through superKit; these are the ones nothing
// else would ever redirect, so the armour would otherwise walk around in the base suit.
const ZEN_SUPER_ANIM = {
  idle:'superidle', stance:'superidle', walk:'superwalk', run:'superrun',
  jump:'superjump', jumpstart:'superjump', jumpapex:'superjump',
  jumpfall:'superfall', landing:'superland',
  block:'superblock', hurt:'superhurt', hurtheavy:'superhurt',
  downed:'superdowned', getup:'supergetup', taunt:'superidle',
};

// ---------------- CHARACTERS ----------------
const CHARS = {
  ryusoul: {
    name: 'RYUSOUL RED', title: 'Soul Swap',
    speed: 4.7, jump: -13, weight: 1.0, airjumps: 1,
    mech: 'soul',
    pal:  { main:'#c81f2e', dark:'#7a0f1a', trim:'#d8d8e0', visor:'#1a1a2a', fx:'#ff3040', crest:'dino' },
    alt:  { main:'#2a5fd0', dark:'#173a80', trim:'#d8d8e0', visor:'#101020', fx:'#3a7fff', crest:'dino' },
    light:  { st:4,  ac:3, rc:6,  dmg:3.5, base:3.5, scale:0.06, ang:35, box:[38,-8,52,36], anim:'light1' },
    heavy:  { st:10, ac:5, rc:15, dmg:12,  base:7.5, scale:0.15, ang:44, box:[46,-14,70,56], anim:'heavy' },
    // Z on the ground chains: slash -> roundhouse -> finisher slash -> iaijutsu draw.
    combo: [
      { st:4, ac:3, rc:6,  dmg:3.5, base:3,   scale:0.05, ang:28, box:[38,-8,52,36],  anim:'light1', chain:16 },
      { st:3, ac:4, rc:7,  dmg:4.5, base:3.5, scale:0.05, ang:34, box:[40,-10,56,40], anim:'light2', chain:16, lunge:2 },
      { st:4, ac:4, rc:8,  dmg:6,   base:4.5, scale:0.07, ang:40, box:[42,-12,62,46], anim:'light3', chain:18, lunge:2.5 },
      { st:6, ac:5, rc:18, dmg:11,  base:9,   scale:0.17, ang:42, box:[48,-16,90,56], anim:'draw',   lunge:5.5 },
    ],
    crouchatk:{ st:5, ac:5, rc:10, dmg:6, base:5, scale:0.08, ang:20, box:[40,-2,72,26], anim:'crouchatk' },
    // directional air normals, straight off the sheet
    airs: {
      n:{ st:5, ac:6, rc:9,  dmg:7,  base:5,   scale:0.08, ang:45,  box:[30,-14,64,50], anim:'nair' },
      f:{ st:6, ac:5, rc:10, dmg:9,  base:7,   scale:0.11, ang:40,  box:[40,-16,66,54], anim:'fair' },
      b:{ st:5, ac:5, rc:9,  dmg:8,  base:7,   scale:0.10, ang:40,  box:[-34,-12,56,44], anim:'bair' },
      u:{ st:5, ac:6, rc:9,  dmg:8,  base:6.5, scale:0.10, ang:80,  box:[6,-52,60,58],  anim:'uair' },
      d:{ st:7, ac:8, rc:12, dmg:10, base:6.5, scale:0.11, ang:-70, box:[14,12,52,56],  anim:'dair' },
    },
    // SHIELD+C cycles the equipped Dino Soul; C fires it. Ground and air variants.
    souls: [
      { id:'tyranno', name:'TYRANNO', col:'#ff3040', head:'tyrhead', cool:110,
        g:{ st:12, ac:8, rc:16, dmg:16, base:10, scale:0.16, ang:40, box:[52,-18,100,64], anim:'tyranno', lunge:3 },
        a:{ st:10, ac:8, rc:14, dmg:14, base:9,  scale:0.14, ang:40, box:[48,-16,92,60],  anim:'airtrex' } },
      { id:'tricera', name:'TRICERA', col:'#3a7fff', head:'trihead', cool:90,
        g:{ st:8, ac:8, rc:12, dmg:12, base:8,   scale:0.11, ang:18, box:[46,-14,92,40], anim:'tricera',    lunge:9 },
        a:{ st:8, ac:8, rc:12, dmg:11, base:7.5, scale:0.10, ang:18, box:[44,-14,86,40], anim:'airtricera', lunge:8 } },
      { id:'ankylo', name:'ANKYLO', col:'#40d860', head:'ankhead', cool:130,
        g:{ st:17, ac:6, rc:18, dmg:18, base:11, scale:0.19, ang:55,  box:[34,-30,74,86], anim:'ankylo', shieldMul:2.6 },
        a:{ st:15, ac:6, rc:16, dmg:16, base:10, scale:0.17, ang:-70, box:[26,0,64,70],   anim:'ankylo', shieldMul:2.6 } },
      { id:'saber', name:'SABER', col:'#ffb020', head:'sabhead', cool:120,
        g:{ st:8, ac:24, rc:14, dmg:3, base:2, scale:0.03, ang:20, box:[42,-12,76,40], anim:'saber',    rehit:5, lunge:1.6, fin:{dmg:7,base:8,ang:38} },
        a:{ st:8, ac:20, rc:12, dmg:3, base:2, scale:0.03, ang:20, box:[40,-12,72,40], anim:'airsaber', rehit:5, lunge:1.4, fin:{dmg:6,base:7,ang:38} } },
      { id:'para', name:'PARA', col:'#c060ff', head:'parahead', cool:100,
        g:{ st:12, ac:6, rc:16, anim:'brachio',
            proj:{ sprite:'parashot', sc:0.55, dmg:10, base:7, scale:0.10, ang:26, pv:12.5, plife:85, gravity:0, spawnAt:0 } } },
    ],
    // <-/-> + C: the Brachio arm fires, and he zips to wherever it lands.
    side: { name:'BRACHIO BUSTER', cool:240, st:12, ac:4, rc:14, anim:'brachio',
            proj:{ sprite:'brahead', sc:0.85, dmg:9, base:2.5, scale:0.04, ang:70, pv:15,
                   plife:34, gravity:0, spawnAt:0, brachio:true, stuns:44 } },
    // ^ + C: Ptera carries him up-forward, launching anyone in the path. His recovery.
    upspec: { name:'PTERA WING SLASH', cool:80, st:8, ac:16, rc:10, anim:'ptera',
              dmg:9, base:7, scale:0.10, ang:84, box:[-8,-34,72,76], around:true },
    // v + C: ALL KNIGHT FINISH -- the joined Dino Knight Arms form a rising ramp.
    finish: { name:'ALL KNIGHT FINISH', cool:900 },
    // legacy hooks so the shared HUD / select screen keep working
    special:  { name:'DINO SOUL ARTS', cool:110 },
    special2: { name:'ALL KNIGHT FINISH', cool:900, melee:true },
    recovery: { dmg:7, base:6, scale:0.08, ang:80, vy:-15, vx:2.5 },
  },
  boon: {
    name: 'BOON RED', title: 'Boonboom Garage',
    speed: 5.8, jump: -12.5, weight: 0.88, airjumps: 1,
    mech: 'garage',
    pal:  { main:'#d42430', dark:'#8a1220', trim:'#f0f0f0', visor:'#151525', fx:'#ff5a30', crest:'star' },
    alt:  { main:'#20242c', dark:'#0c0e14', trim:'#c0c4d0', visor:'#0a0a14', fx:'#8a90ff', crest:'star' },
    light:  { st:3,  ac:3, rc:5,  dmg:3,  base:3,   scale:0.05, ang:30, box:[34,-6,44,32] },
    heavy:  { st:8,  ac:4, rc:12, dmg:9,  base:6,   scale:0.13, ang:38, box:[40,-10,58,46] },
    // BUN BUN CAR SUMMON: he calls the BoonBoomer in, it peels out from his hands.
    special:{ name:'BUN BUN CAR', cool:120, sprite:'car', sc:1.0,
              st:12, ac:26, rc:18,
              proj: { sprite:'car', sc:1.0, dmg:8, base:6, scale:0.10, ang:22,
                      pv:12.5, plife:130, gravity:0.5, drives:true },
              volley: [0, 9, 18] },
    // DOWN+C -- BOONBOOM CIRCLE FINISH: he detonates around himself. Hits both sides.
    special2:{ name:'BOONBOOM CIRCLE FINISH', cool:110, melee:true, sprite:'ring', sc:1.15,
               st:12, ac:7, rc:22, around:true,
               dmg:13, base:9, scale:0.15, ang:58, box:[-70,-58,140,112] },
    // SIDE+C -- COMBINATION DASH: he rides the Boonboomer straight through you.
    // SIDE+C -- COMBINATION DASH: exactly what the sheet draws for it -- Boon leads the
    // whole garage down the road in convoy. Each car is a real projectile, staggered.
    sspecial:{ name:'COMBINATION DASH', cool:110, melee:true, st:10, ac:11, rc:18, lunge:10,
               dmg:12, base:8, scale:0.14, ang:34, box:[24,-18,110,58],
               convoy:['van','wagon','dump','mixer','dozer','patrol'] },
    // UP+C -- BOOST CLIMB: the recovery throws exhaust and a jet plume on the way up.
    recovery:{ dmg:5, base:5, scale:0.07, ang:82, vy:-14, vx:3.5, sprite:'speeder', boost:true },
  },
  gozyu: {
    name: 'WILD GOZYUWOLF', title: 'Predator Mark',
    speed: 3.7, jump: -13.6, weight: 1.28, airjumps: 1,
    mech: 'hunt',
    pal:  { main:'#d9a520', dark:'#8a5f10', trim:'#b32020', visor:'#201010', fx:'#e8e8ff', crest:'wolf' },
    alt:  { main:'#c8ccd8', dark:'#70747f', trim:'#3050b0', visor:'#101018', fx:'#9ad0ff', crest:'wolf' },
    light:  { st:6,  ac:3, rc:9,  dmg:6,  base:4.5, scale:0.07, ang:35, box:[40,-8,56,40] },
    heavy:  { st:14, ac:5, rc:18, dmg:15, base:9,   scale:0.19, ang:45, box:[50,-14,76,58] },
    // HOWL BREAKER: a burning wolf head forms at his jaws and is howled forward.
    special:{ name:'HOWL BREAKER', cool:150, sprite:'wolf', sc:1.3,
              st:20, ac:8, rc:26,
              proj: { sprite:'wolf', sc:1.3, dmg:17, base:11, scale:0.19, ang:38,
                      pv:8, plife:95, gravity:0, spawnAt:0, grow:0.006 } },
    // DOWN+C -- WOLF CLAW SLASH: a rising claw. Hits hard and high; anti-air.
    special2:{ name:'WOLF CLAW SLASH', cool:100, melee:true, sprite:'claw', sc:1.4,
               st:12, ac:6, rc:20, lift:-6,
               dmg:18, base:11, scale:0.20, ang:72, box:[36,-58,84,96] },
    // SIDE+C -- WILD RUSH: the sheet's dash-through slash. His run-them-down button.
    sspecial:{ name:'WILD RUSH', cool:90, melee:true, sprite:'rush', sc:1.25,
               st:9, ac:10, rc:16, lunge:11,
               dmg:14, base:8.5, scale:0.15, ang:28, box:[26,-16,112,58] },
    recovery:{ dmg:10, base:8, scale:0.11, ang:85, vy:-16, vx:1.5 },
  },

  // ---- GOZYUWOLF (No.1 Sentai Gozyuger) -- the full-kit version ------------
  gozyuw: {
    name: 'GOZYUWOLF', title: 'Predator Mark', speed: 4.2, jump: -13.4, weight: 1.18, airjumps: 1,
    mech: 'hunt', dirkit: true,
    pal: { main:'#e0a020', dark:'#8a5f10', trim:'#e8e8e8', visor:'#40b0ff', fx:'#ffb020', crest:'wolf' },
    light:  { st:4, ac:3, rc:6, dmg:4, base:3.5, scale:0.06, ang:33, box:[36,-8,52,36], anim:'light1' },
    heavy:  { st:12, ac:5, rc:16, dmg:14, base:9, scale:0.18, ang:44, box:[46,-14,72,56], anim:'heavy',
              arcfx:{ frames:['gwclaw0','gwclaw1'], sc:1.1, step:3 } },
    // Z: dagger jab -> straight -> Tegasword slash
    combo: [
      { st:4, ac:3, rc:6,  dmg:3.5, base:3,   scale:0.05, ang:28, box:[36,-8,50,36],  anim:'light1', chain:15 },
      { st:3, ac:4, rc:7,  dmg:4.5, base:3.5, scale:0.05, ang:34, box:[38,-10,56,40], anim:'light2', chain:15, lunge:2 },
      { st:5, ac:5, rc:13, dmg:8,   base:7,   scale:0.13, ang:42, box:[42,-12,72,46], anim:'light3', lunge:3 },
    ],
    crouchatk:{ st:5, ac:6, rc:11, dmg:7, base:5.5, scale:0.09, ang:20, box:[42,0,80,26], anim:'crouchatk' },
    airs: {
      n:{ st:4, ac:6, rc:9,  dmg:6, base:5,   scale:0.07, ang:40,  box:[28,-14,60,48], anim:'nair' },
      f:{ st:5, ac:5, rc:10, dmg:9, base:7,   scale:0.11, ang:40,  box:[38,-16,66,50], anim:'fair' },
      b:{ st:5, ac:5, rc:9,  dmg:8, base:7,   scale:0.10, ang:40,  box:[-32,-12,56,44], anim:'bair' },
      u:{ st:5, ac:6, rc:9,  dmg:8, base:6.5, scale:0.10, ang:80,  box:[6,-50,58,56],  anim:'uair' },
      d:{ st:7, ac:8, rc:12, dmg:10, base:6.5, scale:0.11, ang:-70, box:[12,12,52,54], anim:'dair' },
    },
    // X, directional. HOWL BREAKER / WILD RUSH / RISING CLAW / WOLF CLAW SLASH
    neutral:{ name:'HOWL BREAKER', cool:120, sprite:'gwhowl0', sc:1.2, st:16, ac:6, rc:20, anim:'howl',
              proj:{ sprite:'gwhowl0', frames:['gwhowl0','gwhowl1','gwhowl2','gwhowl3'], fstep:5,
                     sc:1.2, dmg:15, base:10, scale:0.16, ang:34, pv:8, plife:90, gravity:0, spawnAt:0, grow:0.004 } },
    side: { name:'WILD RUSH', cool:100, melee:true, st:10, ac:11, rc:18, lunge:11, anim:'rush',
            dmg:13, base:8.5, scale:0.15, ang:28, box:[26,-16,112,58] },
    upspec: { name:'RISING CLAW', cool:85, st:6, ac:14, rc:12, anim:'rising',
              dmg:12, base:8, scale:0.14, ang:80, box:[10,-52,66,74],
              arcfx:{ frames:['gwclaw0','gwclaw1'], sc:1.2, step:4 } },
    downspec:{ name:'WOLF CLAW SLASH', cool:95, melee:true, st:9, ac:8, rc:16, anim:'clawslash',
               dmg:13, base:9, scale:0.15, ang:50, box:[38,-20,90,64], twoHit:true,
               arcfx:{ frames:['gwclaw0','gwclaw1','gwclaw2'], sc:1.15, step:3 } },
    special:  { name:'HOWL BREAKER', cool:120 },
    special2: { name:'WOLF CLAW SLASH', cool:95, melee:true },
    recovery:{ dmg:9, base:8, scale:0.10, ang:84, vy:-15.5, vx:2.4 },
  },

  // ---- MEGA RED (Megaranger) ----------------------------------------------
  // DATA INSTALL: a meter that fills as he deals and takes damage. It is never spent --
  // it tiers up, and each tier makes his specials bigger and meaner.
  mega: {
    name: 'MEGA RED', title: 'Data Install',
    speed: 4.9, jump: -13.2, weight: 1.0, airjumps: 1,
    mech: 'install',
    pal: { main:'#d02028', dark:'#7a1018', trim:'#e8e8e8', visor:'#141420', fx:'#ff4030', crest:'star' },
    light:  { st:4,  ac:3, rc:7,  dmg:4,  base:3.5, scale:0.06, ang:34, box:[38,-8,52,36] },
    heavy:  { st:11, ac:4, rc:15, dmg:12, base:7.5, scale:0.15, ang:42, box:[46,-12,70,52] },
    special:{ name:'DRILL SNIPER', cool:95, sprite:'drill', sc:0.95,
              st:13, ac:6, rc:20,
              proj:{ sprite:'drill', sc:0.95, dmg:11, base:7.5, scale:0.11, ang:26,
                     pv:13, plife:80, gravity:0, spawnAt:0 } },
    special2:{ name:'SCREW DRILL SABER', cool:95, melee:true, sprite:'screw', sc:1.1,
               st:10, ac:8, rc:18, lunge:8.0,
               dmg:14, base:8, scale:0.15, ang:32, box:[40,-20,96,68] },
    // SIDE+C -- RISER PUNCH: the side-special panel's BASE (TAP). Rising drill anti-air.
    sspecial:{ name:'RISER PUNCH', cool:85, melee:true, sprite:'screw', sc:0.75,
               st:8, ac:6, rc:16, lift:-7.5,
               dmg:12, base:8, scale:0.13, ang:76, box:[24,-56,72,88] },
    // CYBERSLIDER LAUNCH: boost on the board, then hold UP to ride it down as a
    // glider -- the sheet has a whole CYBERSLIDER (GLIDER) FRAMES panel for this.
    recovery:{ dmg:7, base:6, scale:0.08, ang:80, vy:-15, vx:2.5, glide:true },
  },

  // ---- TIME RED (Timeranger) -----------------------------------------------
  // CHRONO ACCESS: SHIELD+C overclocks him for 5 seconds -- faster, and everything hits
  // 1.5x -- then a 10-second lockout. A burst window you have to earn a use for.
  time: {
    name: 'TIME RED', title: 'Chrono Access',
    speed: 5.1, jump: -13.4, weight: 0.95, airjumps: 1,
    mech: 'chrono',
    pal: { main:'#cc2030', dark:'#7a1220', trim:'#d8dce8', visor:'#101828', fx:'#40c8ff', crest:'star' },
    light:  { st:3,  ac:3, rc:6,  dmg:4,  base:3.5, scale:0.06, ang:32, box:[36,-8,50,34] },
    heavy:  { st:10, ac:4, rc:14, dmg:11, base:7,   scale:0.14, ang:40, box:[44,-12,66,50] },
    special:{ name:'VOLBLASTER', cool:90, sprite:'volshot', sc:1.5,
              st:12, ac:5, rc:18,
              proj:{ sprite:'volshot', sc:1.5, dmg:10, base:7, scale:0.10, ang:24,
                     pv:14, plife:90, gravity:0, spawnAt:0, _special:true } },
    special2:{ name:'DOUBLE VECTOR SLASH', cool:85, melee:true, _special:true, sprite:'vector', sc:1.3,
               st:9, ac:6, rc:16, lunge:4.5,
               dmg:14, base:9, scale:0.16, ang:44, box:[40,-24,88,76] },
    // SIDE+C -- ARROW VECTOR: fast dart off the weapon-effects panel. Blue when chrono'd.
    sspecial:{ name:'ARROW VECTOR', cool:70, sprite:'arrow', sc:1.3,
               st:9, ac:5, rc:14,
               proj: { sprite:'arrow', sc:1.3, dmg:8, base:6, scale:0.09, ang:26,
                       pv:13.5, plife:75, gravity:0, spawnAt:0, _special:true } },
    recovery:{ dmg:7, base:6, scale:0.09, ang:82, vy:-15.5, vx:2.8, sprite:'vlaunch' },  // VECTOR LAUNCHER
  },

  // ---- RED RACER (Carranger) -----------------------------------------------
  // GEAR SHIFT: SHIELD+C changes gear. Gears 2-4 all give speed and damage; 4th makes
  // him invincible on his active frames. You are locked in until a special connects.
  racer: {
    name: 'RED RACER', title: 'Gear Shift',
    speed: 4.4, jump: -12.8, weight: 1.05, airjumps: 1,
    mech: 'gear',
    pal: { main:'#d82828', dark:'#801418', trim:'#f0f0f0', visor:'#181818', fx:'#ff8020', crest:'star' },
    light:  { st:4,  ac:3, rc:7,  dmg:4,  base:3.5, scale:0.06, ang:34, box:[38,-8,52,36] },
    heavy:  { st:12, ac:4, rc:16, dmg:13, base:8,   scale:0.16, ang:42, box:[48,-12,72,54] },
    special:{ name:'AUTO BLASTER', cool:85, sprite:'auto', sc:1.2,
              st:11, ac:5, rc:17,
              proj:{ sprite:'auto', sc:1.2, dmg:9, base:6.5, scale:0.10, ang:24,
                     pv:13.5, plife:85, gravity:0, spawnAt:0 } },
    special2:{ name:'TWIN SWORD CRASH', cool:100, melee:true, sprite:'twin', sc:1.6,
               st:11, ac:7, rc:19, lunge:6.0,
               dmg:15, base:9.5, scale:0.17, ang:40, box:[42,-22,94,72] },
    // SIDE+C -- DRIVING ATTACK: the sheet's SIDE SPECIAL (TAP). Engine-flame ram.
    sspecial:{ name:'DRIVING ATTACK', cool:85, melee:true, sprite:'gflame', sc:1.3,
               st:8, ac:9, rc:15, lunge:9.5,
               dmg:12, base:8, scale:0.14, ang:30, box:[26,-14,108,52] },
    recovery:{ dmg:8, base:6.5, scale:0.09, ang:80, vy:-15, vx:3.0, sprite:'speeder' },  // RED SPEEDER SUMMON
  },

  // ---- GEKIVIOLET (Gekiranger) ---------------------------------------------
  // BEAST DRIVE: a meter that builds as he deals and takes damage -- and unlike Mega
  // Red's Install, it is SPENT. The Howl Cannon costs 25, the Wolf Pack costs the full
  // 100. SHIELD+C is the Rinki Roar: plant and roar to build meter outside of combat.
  geki: {
    name: 'GEKIVIOLET', title: 'Beast Drive',
    speed: 5.4, jump: -13.4, weight: 0.95, airjumps: 1,
    mech: 'beast', beastkit: true,
    pal: { main:'#8a3fd0', dark:'#4a1f78', trim:'#d8d0e8', visor:'#141020', fx:'#b060ff', crest:'wolf' },
    light:  { st:4,  ac:3, rc:6,  dmg:4,  base:3.5, scale:0.06, ang:33, box:[36,-8,50,36], anim:'light1' },
    heavy:  { st:11, ac:5, rc:15, dmg:12, base:7.5, scale:0.16, ang:44, box:[46,-14,74,56], anim:'finisher',
              arcfx:{ frames:['gkarc1','gkarc2'], sc:1.15 } },
    // Z on the ground chains: jab kick -> mid kick -> high kick -> spinning smash.
    combo: [
      { st:4, ac:3, rc:6,  dmg:3.5, base:3,   scale:0.05, ang:28, box:[36,-8,50,36],  anim:'light1', chain:16 },
      { st:3, ac:4, rc:7,  dmg:4.5, base:3.5, scale:0.05, ang:34, box:[40,-10,56,40], anim:'light2', chain:16, lunge:2 },
      { st:4, ac:4, rc:8,  dmg:6,   base:4.5, scale:0.07, ang:40, box:[42,-12,60,46], anim:'light3', chain:18, lunge:2.5 },
      { st:6, ac:5, rc:17, dmg:11,  base:9,   scale:0.17, ang:44, box:[46,-16,88,58], anim:'finisher', lunge:5,
        arcfx:{ frames:['gkarc1','gkarc2'], sc:1.15 } },
    ],
    crouchatk:{ st:5, ac:5, rc:10, dmg:6, base:5, scale:0.08, ang:20, box:[40,-2,70,26], anim:'crouchatk' },
    airs: {
      n:{ st:5, ac:6, rc:9,  dmg:7,  base:5,   scale:0.08, ang:45,  box:[28,-14,62,50], anim:'nair' },
      f:{ st:6, ac:5, rc:10, dmg:9,  base:7,   scale:0.11, ang:40,  box:[38,-16,64,52], anim:'fair' },
      b:{ st:5, ac:5, rc:9,  dmg:8,  base:7,   scale:0.10, ang:40,  box:[-32,-12,54,44], anim:'bair' },
      u:{ st:5, ac:6, rc:9,  dmg:8,  base:6.5, scale:0.10, ang:80,  box:[6,-50,58,56],  anim:'uair',
          arcfx:{ frames:['gkspin'], sc:1.2 } },
      d:{ st:7, ac:8, rc:12, dmg:10, base:6.5, scale:0.11, ang:-70, box:[12,12,50,54],  anim:'dair' },
    },
    // C routes by direction; every special (except the Ascent) spends Beast Drive.
    // neutral C -- BEAST HOWL CANNON (25%): the growing wolf-head bolt
    neutral:{ name:'BEAST HOWL CANNON', cool:55, sprite:'howl', sc:1.25,
              st:12, ac:6, rc:16, anim:'howlfire',
              proj:{ sprite:'howl', sc:1.25, dmg:13, base:8, scale:0.13, ang:32,
                     pv:11, plife:85, gravity:0, spawnAt:0, grow:0.004 } },
    // <-/-> + C -- FERAL RUSH (50%): a multi-hit dash of strikes, closing with a launcher
    side: { name:'FERAL RUSH', cool:55, melee:true, st:8, ac:20, rc:14,
            dmg:3, base:2, scale:0.03, ang:24, box:[36,-14,84,48], anim:'feralrush',
            rehit:5, lunge:2.2, fin:{ dmg:8, base:9, ang:40 },
            arcfx:{ frames:['gkrush1','gkrush2','gkrush3'], sc:1.1, step:2 } },
    // v + C -- WOLF PACK ASSAULT (100%): three spirit wolves tear across the stage
    burstspec:{ name:'WOLF PACK ASSAULT', cool:120, st:12, ac:20, rc:18, anim:'packcast',
                proj:{ sprite:'pack', sc:1.4, dmg:8, base:6, scale:0.08, ang:38,
                       pv:9.5, plife:110, gravity:0, role:'wolfhome', stuns:30, pounce:true },
                volley:[0, 7, 14] },
    // ^ + C -- WOLF SPIRIT ASCENT: free, always available. His recovery.
    upspec: { name:'WOLF SPIRIT ASCENT', cool:80, st:6, ac:16, rc:10, anim:'ascent',
              dmg:9, base:7, scale:0.10, ang:84, box:[-8,-34,72,76], around:true },
    // legacy hooks so the shared HUD / select screen keep working
    special:  { name:'BEAST HOWL CANNON', cool:55 },
    special2: { name:'WOLF PACK ASSAULT', cool:120, melee:true },
    recovery:{ dmg:8, base:6.5, scale:0.09, ang:84, vy:-15.5, vx:2.2, sprite:'ascent' },
  },

  // ---- BOUKENRED (GoGo Sentai Boukenger) --------------------------------------
  // ENDURANCE (0-100): a pure time-based resource -- unlike Courage/Beast Drive,
  // it does NOT charge off combat. It regenerates ~5/sec whenever he isn't mid-
  // attack, and pays for his three X specials. TOOL-SWAP (Side-X) cycles Bo ->
  // Javelin -> Blade; only the ground Z-chain and crouch attack actually change
  // per tool (the sheet only has separate art for Boukenbo/Survi-Blade normals --
  // Javelin borrows Bo's animations but hits harder/slower via its own stats plus
  // a standing 1.15x multiplier). TREASURE CACHE banks up to 3 chest slots, +1
  // per 4 landed Javelin Crash hits; SHIELD+C cracks the topmost slot for a 4s
  // buff (Salamander Scale=armor+dmg, Compass Board=speed+quicker startup,
  // Precious Box=Endurance refill). ACCELTECTOR triggers off the finisher when
  // Endurance>=70 or he's holding a Precious: 6s of armor + 30% less damage taken.
  boukenred: {
    name: 'BOUKENRED', title: 'Endurance Meter',
    speed: 4.6, jump: -13.0, weight: 1.02, airjumps: 1,
    mech: 'adventurer', dirkit: true,
    pal: { main:'#d81c1c', dark:'#821010', trim:'#f0c020', visor:'#181818', fx:'#ffcc00', crest:'star' },
    alt: { main:'#2050c0', dark:'#12305a', trim:'#f0c020', visor:'#181818', fx:'#60a0ff', crest:'star' },
    // Default (Boukenbo) kit -- also the fallback zKit() returns for heavy/airs,
    // which don't vary by tool.
    combo: [
      { st:4, ac:3, rc:6,  dmg:3.5, base:3,   scale:0.05, ang:26, box:[38,-8,54,34],  anim:'light1', chain:16 },
      { st:3, ac:4, rc:7,  dmg:4,   base:3.5, scale:0.05, ang:30, box:[40,-10,58,38], anim:'light2', chain:16, lunge:2 },
      { st:5, ac:5, rc:13, dmg:7,   base:6.5, scale:0.12, ang:40, box:[42,-14,66,46], anim:'light3', lunge:2 },
    ],
    heavy: { st:10, ac:5, rc:15, dmg:11, base:7, scale:0.15, ang:42, box:[44,-14,78,54], anim:'heavy' },
    crouchatk: { st:5, ac:5, rc:10, dmg:5.5, base:5, scale:0.08, ang:16, box:[38,-2,72,24], anim:'crouchatk' },
    airs: {
      n:{ st:5, ac:6, rc:9,  dmg:6.5, base:5,   scale:0.08, ang:45,  box:[26,-14,60,48], anim:'nair' },
      f:{ st:6, ac:5, rc:10, dmg:8,   base:6.5, scale:0.10, ang:38,  box:[36,-14,64,48], anim:'fair' },
      b:{ st:5, ac:5, rc:9,  dmg:7.5, base:6.5, scale:0.10, ang:38,  box:[-30,-12,54,42], anim:'bair' },
      u:{ st:5, ac:6, rc:9,  dmg:7.5, base:6,   scale:0.10, ang:80,  box:[6,-48,56,54], anim:'uair' },
      d:{ st:8, ac:7, rc:12, dmg:10,  base:6.5, scale:0.11, ang:-70, box:[10,10,52,56], anim:'dair' },
    },
    // Tool-specific overrides. On V3 the two tools are two COMPLETE sheets, so both
    // kits use the same anim names -- `light1` is the Javelin thrust on one sheet and
    // the Survi-Blade slash on the other, and atlasIdFor() picks which. What differs
    // here is only the numbers: the Javelin is the long, slow, heavy-hitting reach
    // weapon; the Survi-Blade is the fast, light, chain-friendly one.
    toolKits: {
      javelin: {},   // the defaults above ARE the Javelin kit
      blade: {
        combo: [
          { st:3, ac:3, rc:5,  dmg:3,   base:2.5, scale:0.04, ang:24, box:[36,-8,52,32],  anim:'light1', chain:18 },
          { st:3, ac:3, rc:6,  dmg:3.2, base:2.8, scale:0.04, ang:28, box:[38,-10,56,36], anim:'light2', chain:18, lunge:2 },
          { st:4, ac:5, rc:11, dmg:6,   base:5.5, scale:0.10, ang:36, box:[40,-14,62,44], anim:'light3', rehit:2, lunge:2 },
        ],
        crouchatk: { st:4, ac:4, rc:8, dmg:4.5, base:4, scale:0.07, ang:16, box:[36,-2,66,22], anim:'crouchatk' },
      },
    },
    // X, directional. Neutral/Side/Down cost Endurance; Up is free, like every
    // other fighter's recovery.
    // <NEUTRAL> JAVELIN CRASH / STAFF GRAPPLE (8 End): thrown javelin, arcs a little.
    // The muzzle flash is FX, not animation -- his cast frames hold him, the plates
    // sweep the blast over them, and `box` is what the blast can actually hit. The
    // javelin itself still leaves as a projectile.
    neutral:{ name:'JAVELIN CRASH / SURVI-BUSTER', cool:60, sprite:'brjavelin', sc:1.1,
              st:12, ac:6, rc:16, anim:'castneutral',
              dmg:6, base:4.5, scale:0.07, ang:18, box:[30,-18,86,38],
              arcfx:{ frames:['brneutral1','brneutral2','brneutral3',
                              'brneutral4','brneutral5','brneutral6'],
                      sc:1.15, step:2 },
              proj:{ sprite:'brjavelin', sc:1.0, dmg:9, base:6.5, scale:0.11, ang:20,
                     pv:10, plife:70, gravity:0.15, spawnAt:0 } },
    // <SIDE> TOOL SWAP & DUAL STRIKE (5 End): cycles Bo -> Javelin -> Blade, hits twice.
    // The crescent sweeps a long way in front of him; the box is sized to the plate
    // so what looks like it connects, connects.
    side: { name:'TOOL SWAP & DUAL STRIKE', cool:45, melee:true, st:8, ac:8, rc:12, anim:'castside',
            dmg:4, base:3.5, scale:0.06, ang:32, box:[28,-20,104,52], rehit:2,
            arcfx:{ frames:['brside1','brside2','brside3','brside4','brside5','brside6'],
                    sc:1.1, step:2 },
            fin:{ dmg:5, base:6, ang:36 } },
    // <UP> STAFF VAULT: free, always available. His recovery.
    upspec: { name:'PLASMA JET / JAVELIN VAULT', cool:70, st:6, ac:14, rc:10, anim:'staffvault',
              dmg:7, base:6, scale:0.09, ang:82, box:[-6,-32,68,70], around:true },
    // <DOWN> ACCELTECTOR DUAL CRASHER (18 End): 5-hit Drill Head crush. Only
    // actually dons the armor if Endurance was >=70 or a Precious was banked.
    // GROUND PIERCE: he drives the weapon down and the floor erupts. The rubble is
    // FX -- he stays drawn through it -- and the box spans the burst rather than his
    // arm, because the rubble is the part that hits you.
    downspec:{ name:'ACCELTECTOR DUAL CRASHER', cool:160, melee:true, st:18, ac:12, rc:28, anim:'castdown',
               dmg:5, base:4, scale:0.06, ang:20, box:[14,-16,180,66], rehit:5,
               fin:{ dmg:9, base:10, ang:44 },
               arcfx:{ frames:['brdown1','brdown2','brdown3','brdown4','brdown5',
                               'brdown6','brdown7','brdown8','brdown9','brdown10'],
                       sc:1.25, step:2 } },
    special:  { name:'JAVELIN CRASH / SURVI-BUSTER', cool:60 },
    special2: { name:'ACCELTECTOR DUAL CRASHER', cool:160, melee:true },
    recovery:{ dmg:7, base:6, scale:0.09, ang:82, vy:-14.5, vx:2.0, sprite:'staffvault' },
  },

  // ---- MAGIRED (Mahou Sentai Magiranger) -------------------------------------
  // COURAGE: builds from dealing and taking damage, same wiring as GekiViolet's
  // Beast Drive above -- but spent on named Spell Codes instead of a beast ladder.
  // Neutral/Side/Down are ALWAYS available, gated only by whether he can afford
  // them right now; there's no discrete "current stance" to dial into first. Up is
  // free, like every other fighter's recovery. At >=60 Courage (the Code 1205
  // threshold) he passively deals +25% and MIRACLE FINISH unlocks -- no manual
  // activation step, no timer. SHIELD+C is COURAGE BURST: a taunt that banks a
  // flat chunk of meter on a cooldown, same shape as Beast Drive's Rinki Roar.
  magired: {
    name: 'MAGIRED', title: 'Courage Meter',
    speed: 4.9, jump: -13.2, weight: 0.98, airjumps: 1,
    mech: 'courage', dirkit: true,
    pal: { main:'#e02020', dark:'#8a1010', trim:'#ffcc00', visor:'#201010', fx:'#ff8020', crest:'star' },
    light:  { st:4, ac:3, rc:6, dmg:4, base:3.5, scale:0.06, ang:33, box:[36,-8,52,36], anim:'light1' },
    heavy:  { st:11, ac:5, rc:16, dmg:12, base:7.5, scale:0.16, ang:42, box:[46,-14,80,58], anim:'heavy' },
    // Z on the ground chains: fire-aura punch -> stepping straight -> rising flame uppercut.
    combo: [
      { st:4, ac:3, rc:6,  dmg:3.5, base:3,   scale:0.05, ang:28, box:[36,-8,50,36],  anim:'light1', chain:16 },
      { st:3, ac:4, rc:7,  dmg:4.5, base:3.5, scale:0.05, ang:34, box:[38,-10,56,40], anim:'light2', chain:16, lunge:2 },
      { st:5, ac:5, rc:14, dmg:8,   base:7,   scale:0.13, ang:46, box:[40,-16,68,50], anim:'light3', lunge:2.5 },
    ],
    crouchatk:{ st:5, ac:5, rc:10, dmg:6, base:5, scale:0.08, ang:18, box:[40,-2,74,26], anim:'crouchatk' },
    airs: {
      n:{ st:5, ac:6, rc:9,  dmg:7,  base:5,   scale:0.08, ang:45,  box:[28,-14,62,50], anim:'nair' },
      f:{ st:6, ac:5, rc:10, dmg:9,  base:7,   scale:0.11, ang:40,  box:[38,-16,66,52], anim:'fair' },
      b:{ st:5, ac:5, rc:9,  dmg:8,  base:7,   scale:0.10, ang:40,  box:[-32,-12,56,44], anim:'bair' },
      u:{ st:5, ac:6, rc:9,  dmg:8,  base:6.5, scale:0.10, ang:80,  box:[6,-50,58,56],  anim:'uair' },
      d:{ st:8, ac:7, rc:12, dmg:11, base:7,   scale:0.12, ang:-72, box:[12,10,54,58],  anim:'dair' },
    },
    // X, directional. All four are always available -- gated purely by Courage on hand.
    // <NEUTRAL> CODE 07 -- RED FIRE SHOOT (5 Courage): a growing fireball.
    neutral:{ name:'RED FIRE SHOOT', cool:50, sprite:'mrfireball', sc:1.2,
              st:10, ac:6, rc:14, anim:'castneutral',
              proj:{ sprite:'mrfireball', sc:1.1, dmg:8, base:6, scale:0.11, ang:28,
                     pv:9.5, plife:80, gravity:0, spawnAt:0, grow:0.004 } },
    // <SIDE> CODE 883 -- FIRE SCREW UPPER (15 Courage): rising multi-hit uppercut.
    side: { name:'FIRE SCREW UPPER', cool:75, melee:true, st:9, ac:16, rc:16, anim:'castside',
            dmg:3, base:2.5, scale:0.04, ang:75, box:[28,-44,62,70],
            rehit:4, lunge:3, fin:{ dmg:7, base:8, ang:78 },
            arcfx:{ frames:['mrscrew'], sc:1.2, step:3 } },
    // <UP> PHOENIX WING FLIGHT: free, always available. His recovery.
    upspec: { name:'PHOENIX WING FLIGHT', cool:80, st:7, ac:16, rc:11, anim:'phoenixrise',
              dmg:9, base:7, scale:0.10, ang:84, box:[-8,-34,72,76], around:true },
    // <DOWN> CODE 1205 -- RED FIRE MIRACLE FINISH (60 Courage): the paralysis sigil.
    // Big, slow, and stuns on hit -- only affordable once he's Phoenix-threshold anyway.
    downspec:{ name:'RED FIRE MIRACLE FINISH', cool:150, melee:true, st:16, ac:10, rc:26, anim:'castdown',
               dmg:20, base:11, scale:0.20, ang:50, box:[20,-30,110,70], stuns:70,
               arcfx:{ frames:['mrsigil'], sc:1.3, step:6 } },
    special:  { name:'RED FIRE SHOOT', cool:50 },
    special2: { name:'RED FIRE MIRACLE FINISH', cool:150, melee:true },
    recovery:{ dmg:9, base:7, scale:0.10, ang:84, vy:-15.5, vx:2.3, sprite:'phoenixrise' },
  },

  // ---- GO-RED (GoGoFive) ----------------------------------------------------
  // LIFELINE TETHER: no meter, no levels, no install. SHIELD+C throws the V-Lancer on
  // its cable -- on the ground it reels the victim IN (a grab, so it works through
  // shields); in the air it pulls GO-RED to whoever it catches, or to the stage edge
  // when it catches nothing (tether recovery, separate from his jet boost).
  // Passive: EMERGENCY RESPONSE -- 15% less hitstun; rescue training gets him back up.
  gored: {
    name: 'GO-RED', title: 'Lifeline Tether',
    speed: 4.8, jump: -13.0, weight: 1.02, airjumps: 1,
    mech: 'tether',
    pal: { main:'#d42430', dark:'#7a1016', trim:'#ececf0', visor:'#181820', fx:'#ff5030', crest:'star' },
    light:  { st:4,  ac:3, rc:7,  dmg:4,  base:3.5, scale:0.06, ang:34, box:[38,-8,52,36] },
    // the F.SMASH art is a V-Lancer thrust with the beam -- so his heavy is long and flat
    heavy:  { st:12, ac:5, rc:16, dmg:13, base:8,   scale:0.16, ang:38, box:[52,-10,86,44] },
    special:{ name:'GO BLASTER HYPER', cool:110, sprite:'hyper', sc:1.15,
              st:16, ac:6, rc:22,
              proj:{ sprite:'hyper', sc:1.15, dmg:14, base:8.5, scale:0.13, ang:24,
                     pv:15, plife:70, gravity:0, spawnAt:0, pierce:true } },
    special2:{ name:'V-BOOMERANG FIRE SPIN', cool:95, melee:true, sprite:'boomer', sc:1.2,
               st:11, ac:8, rc:20, around:true,
               dmg:12, base:8.5, scale:0.14, ang:55, box:[-64,-54,128,104] },
    // SIDE+C -- V-BOOMERANG (BASE): thrown, hits going out, turns, and hits again coming
    // home. On the return path it drags whoever it clips toward GO-Red (doc synergy
    // with the Lifeline Tether). He catches it when it gets back.
    sspecial:{ name:'V-BOOMERANG', cool:100, sprite:'boomer', sc:1.0,
               st:10, ac:5, rc:16,
               proj:{ sprite:'boomer', sc:1.0, dmg:7, base:5.5, scale:0.08, ang:40,
                      pv:9, plife:150, gravity:0, spawnAt:0, pierce:true,
                      role:'ret', retAt:34, spin:true } },
    // V-MODE BRACE BOOST -- and per the design doc, he can glide after it on boot jets
    recovery:{ dmg:7, base:6, scale:0.08, ang:82, vy:-15.5, vx:2.8, sprite:'bracejet', glide:true },
  },
  shinken: {
    name: 'SHINKENRED', title: 'Mojikara',
    speed: 4.9, jump: -13, weight: 1.0, airjumps: 1,
    mech: 'kanji', dirkit: true,
    pal: { main:'#d01818', dark:'#7a0c0c', trim:'#e8e8e8', visor:'#181828', fx:'#ff5020', crest:'kanji' },
    light:  { st:4,  ac:3, rc:6,  dmg:4,  base:3.5, scale:0.06, ang:33, box:[36,-8,52,36], anim:'light1' },
    // The FORWARD SMASH. No longer on an input of its own -- it is what the forward
    // tilt commits to when you press Z again inside the chop's window.
    heavy:  { st:10, ac:5, rc:14, dmg:12, base:7.5, scale:0.16, ang:44, box:[46,-14,72,54], anim:'heavy',
              arcfx:{ frames:['shflame1'], sc:1.2 } },
    // Z chains the jab string: slash -> slash -> fire-infused thrust
    combo: [
      { st:4, ac:3, rc:6,  dmg:3.5, base:3,   scale:0.05, ang:28, box:[38,-8,52,36],  anim:'light1', chain:16 },
      { st:3, ac:4, rc:7,  dmg:4.5, base:3.5, scale:0.05, ang:34, box:[40,-10,56,40], anim:'light2', chain:16, lunge:2 },
      { st:5, ac:5, rc:14, dmg:9,   base:7,   scale:0.13, ang:40, box:[44,-12,74,46], anim:'light3', lunge:4 },
    ],
    // The four ground normals the Mojikara sheets draw a band each for. Both tilts
    // name a `followUp`: tap Z again during the tilt and it commits to the smash --
    // the sheets pair them that way, and with one melee button it is the only way
    // both a poke and a finisher fit on the same direction.
    sidetilt: { st:7, ac:4, rc:11, dmg:8,  base:6, scale:0.09, ang:36, box:[40,-16,64,48],
                anim:'sidetilt', followUp:'heavy' },
    uptilt:   { st:6, ac:5, rc:12, dmg:7,  base:6, scale:0.09, ang:78, box:[10,-56,54,62],
                anim:'uptilt', followUp:'upsmash', arcfx:{ frames:['shflame1'], sc:0.9 } },
    upsmash:  { st:9, ac:6, rc:18, dmg:14, base:9, scale:0.16, ang:85, box:[6,-70,58,80],
                anim:'upsmash', arcfx:{ frames:['shflame1'], sc:1.2 } },
    dashatk:  { st:8, ac:6, rc:16, dmg:10, base:8, scale:0.11, ang:42, box:[36,-14,76,44],
                anim:'dashatk', lunge:6 },
    crouchatk:{ st:5, ac:5, rc:10, dmg:6, base:5, scale:0.08, ang:20, box:[40,-2,72,26], anim:'crouchatk' },
    airs: {
      n:{ st:5, ac:6, rc:9,  dmg:7,  base:5,   scale:0.08, ang:45,  box:[28,-14,62,50], anim:'nair' },
      f:{ st:6, ac:5, rc:10, dmg:9,  base:7,   scale:0.11, ang:40,  box:[38,-16,64,52], anim:'fair' },
      b:{ st:5, ac:5, rc:9,  dmg:8,  base:7,   scale:0.10, ang:40,  box:[-32,-12,54,44], anim:'bair' },
      u:{ st:5, ac:6, rc:9,  dmg:8,  base:6.5, scale:0.10, ang:80,  box:[6,-50,58,56],  anim:'uair' },
      d:{ st:7, ac:8, rc:12, dmg:10, base:6.5, scale:0.11, ang:-70, box:[12,12,50,54],  anim:'dair' },
    },
    // X, directional. ShodoPhone bolt / Rekka Daizantou / Kaen no Mai / Spinning Sheath
    neutral:{ name:'FIRE BLAST', cool:70, sprite:'shfire', sc:0.75, st:14, ac:5, rc:16, anim:'shotcast',
              proj:{ sprite:'shfire', sc:0.75, dmg:12, base:7.5, scale:0.12, ang:34,
                     pv:9, plife:80, gravity:0.08, spawnAt:0, grow:0.003 } },
    side: { name:'REKKA DAIZANTOU', cool:100, melee:true, st:14, ac:7, rc:20,
            dmg:17, base:11, scale:0.19, ang:40, box:[44,-20,116,64], anim:'rekka', lunge:3,
            arcfx:{ frames:['shrekka1','shrekka2'], sc:1.15, step:3 } },
    upspec: { name:'KAEN NO MAI', cool:85, st:6, ac:18, rc:10, anim:'spiral',
              dmg:3, base:2.5, scale:0.03, ang:82, box:[-10,-36,70,78], around:true,
              rehit:5, fin:{ dmg:6, base:7.5, ang:80 },
              arcfx:{ frames:['shtorn1','shtorn2'], sc:1.1, step:4 } },
    downspec:{ name:'SPINNING SHEATH', cool:90, melee:true, st:8, ac:8, rc:16,
               dmg:12, base:9, scale:0.15, ang:48, box:[-58,-16,116,52], anim:'sheath', around:true,
               sprite:'shring2', sc:1.0,
               arcfx:{ frames:['shring1','shring2'], sc:1.15, step:4 } },
    special:  { name:'FIRE BLAST', cool:70 },
    special2: { name:'SPINNING SHEATH', cool:90, melee:true },
    recovery:{ dmg:7, base:6, scale:0.08, ang:82, vy:-15, vx:2.4, sprite:'shfire' },
  },
  hurricane: {
    name: 'HURRICANE RED', title: 'Ninja Stocks',
    speed: 5.6, jump: -13.6, weight: 0.9, airjumps: 1,
    mech: 'ninja', dirkit: true,
    pal: { main:'#e01010', dark:'#900000', trim:'#f0f0f0', visor:'#d0d8e0', fx:'#ff4040', crest:'cyclone' },
    light:  { st:4,  ac:3, rc:6,  dmg:4,  base:3.5, scale:0.06, ang:33, box:[34,-8,50,34], anim:'light1' },
    heavy:  { st:12, ac:5, rc:16, dmg:13, base:8, scale:0.17, ang:-60, box:[42,-16,66,56], anim:'heavy' },
    // Z: jab -> straight -> high kick. The third hit banks a Ninja Stock when it lands.
    combo: [
      { st:3, ac:3, rc:6,  dmg:3.5, base:3,   scale:0.05, ang:28, box:[34,-8,48,34],  anim:'light1', chain:14 },
      { st:3, ac:4, rc:7,  dmg:4.5, base:3.5, scale:0.05, ang:34, box:[38,-10,54,38], anim:'light2', chain:14, lunge:2 },
      { st:4, ac:4, rc:10, dmg:7,   base:6,   scale:0.10, ang:44, box:[40,-14,60,48], anim:'light3', lunge:3 },
    ],
    crouchatk:{ st:5, ac:7, rc:12, dmg:7, base:5.5, scale:0.09, ang:18, box:[42,0,78,24], anim:'crouchatk' },
    airs: {
      n:{ st:4, ac:6, rc:8,  dmg:6,  base:5,   scale:0.07, ang:40,  box:[28,-12,56,44], anim:'nair' },
      f:{ st:5, ac:5, rc:9,  dmg:8,  base:7,   scale:0.10, ang:40,  box:[36,-14,60,48], anim:'fair' },
      b:{ st:5, ac:5, rc:9,  dmg:8,  base:7,   scale:0.10, ang:40,  box:[-30,-12,52,42], anim:'bair' },
      u:{ st:5, ac:6, rc:9,  dmg:8,  base:6.5, scale:0.10, ang:80,  box:[6,-48,54,52],  anim:'uair' },
      d:{ st:8, ac:7, rc:13, dmg:11, base:7,   scale:0.12, ang:-75, box:[10,10,48,52],  anim:'dair' },
    },
    // X: Dry Gun / Hurricane Ball / rising cyclone / Hayate Kawarimi (1 stock)
    neutral:{ name:'DRY GUN', cool:45, sprite:'hufire', sc:0.7, st:10, ac:4, rc:14, anim:'gunfire',
              proj:{ sprite:'hufire', sc:0.7, dmg:8, base:5.5, scale:0.08, ang:26,
                     pv:12.5, plife:70, gravity:0, spawnAt:0 } },
    side: { name:'HURRICANE BALL', cool:95, sprite:'huball', sc:0.8, st:16, ac:6, rc:18, anim:'ballcast',
            proj:{ sprite:'huball', frames:['huball1','huball2','huball'], fstep:5,
                   sc:0.9, dmg:12, base:8, scale:0.13, ang:40,
                   pv:8, plife:95, gravity:0, spawnAt:0, role:'wolfhome', stockOnHit:true } },
    sideBig:{ proj:{ sprite:'huballbig', frames:['huball3','huball4','huballbig'], fstep:5,
                     sc:1.0, dmg:19, base:12, scale:0.19, ang:44,
                     pv:7, plife:110, gravity:0, spawnAt:0, role:'wolfhome', pierce:true } },
    upspec: { name:'RISING CYCLONE', cool:85, st:6, ac:16, rc:10, anim:'spin',
              dmg:3, base:2.5, scale:0.03, ang:82, box:[-10,-34,66,74], around:true,
              rehit:5, fin:{ dmg:6, base:7, ang:80 },
              arcfx:{ frames:['huswirl'], sc:1.3 } },
    downspec:{ name:'HAYATE KAWARIMI', cool:60, counter:true },
    special:  { name:'DRY GUN', cool:45 },
    special2: { name:'HAYATE KAWARIMI', cool:60, melee:true },
    recovery:{ dmg:7, base:6, scale:0.08, ang:82, vy:-15, vx:2.6, sprite:'huswirl' },
  },
  // ---- DEKARED SWAT (Dekaranger) ------------------------------------------
  // JUDGEMENT: landing and eating hits charge the gauge. R-SHIFT at full spends it
  // for a burst window -- weapons hit 1.4x and he moves a step faster.
  deka: {
    name: 'DEKARED SWAT', title: 'Judgement',
    speed: 4.8, jump: -13.2, weight: 1.02, airjumps: 1,
    mech: 'judgement', dirkit: true,
    pal: { main:'#d81f2a', dark:'#7a0f16', trim:'#d8d8e0', visor:'#30d060', fx:'#40c8ff', crest:'star' },
    light:  { st:4, ac:3, rc:6, dmg:4, base:3.5, scale:0.06, ang:33, box:[36,-8,52,36], anim:'light1' },
    heavy:  { st:11, ac:5, rc:16, dmg:13, base:8.5, scale:0.16, ang:44, box:[46,-14,72,56], anim:'heavy' },
    combo: [
      { st:4, ac:3, rc:6,  dmg:3.5, base:3,   scale:0.05, ang:28, box:[36,-8,50,36],  anim:'light1', chain:15 },
      { st:3, ac:4, rc:7,  dmg:4.5, base:3.5, scale:0.05, ang:34, box:[38,-10,56,40], anim:'light2', chain:15, lunge:2 },
      { st:5, ac:5, rc:14, dmg:8,   base:7,   scale:0.13, ang:42, box:[42,-12,72,46], anim:'light3', lunge:3 },
    ],
    crouchatk:{ st:5, ac:6, rc:11, dmg:7, base:5.5, scale:0.09, ang:20, box:[42,0,80,26], anim:'crouchatk' },
    airs: {
      n:{ st:4, ac:6, rc:9,  dmg:6, base:5,   scale:0.07, ang:40,  box:[28,-14,60,48], anim:'nair' },
      f:{ st:5, ac:5, rc:10, dmg:9, base:7,   scale:0.11, ang:40,  box:[38,-16,66,50], anim:'fair' },
      b:{ st:5, ac:5, rc:9,  dmg:8, base:7,   scale:0.10, ang:40,  box:[-32,-12,56,44], anim:'bair' },
      u:{ st:5, ac:6, rc:9,  dmg:8, base:6.5, scale:0.10, ang:80,  box:[6,-50,58,56],  anim:'uair' },
      d:{ st:7, ac:8, rc:12, dmg:10, base:6.5, scale:0.11, ang:-70, box:[12,12,52,54], anim:'dair' },
    },
    neutral:{ name:'D-MAGNUM', cool:70, sprite:'dmagshot', sc:1.0, st:10, ac:5, rc:16, anim:'dmag',
              proj:{ sprite:'dmagshot', sc:1.0, dmg:9, base:6, scale:0.09, ang:22, pv:14, plife:80, gravity:0, spawnAt:0 } },
    side: { name:'D-BAZOOKA', cool:150, sprite:'dbazrocket', sc:1.15, st:15, ac:6, rc:22, anim:'dbaz',
            proj:{ sprite:'dbazrocket', sc:1.2, dmg:15, base:9, scale:0.14, ang:20, pv:11, plife:95, gravity:0.03, spawnAt:0 } },
    upspec: { name:'BATTALIZER', cool:85, st:8, ac:16, rc:12, anim:'battalizer',
              dmg:12, base:8, scale:0.14, ang:82, box:[8,-52,64,74], around:true },
    downspec:{ name:'SWAT DROP', cool:110, melee:true, st:9, ac:8, rc:18, anim:'swatdrop',
               dmg:14, base:9, scale:0.15, ang:50, box:[30,-18,92,62] },
    special:  { name:'D-MAGNUM', cool:70 },
    special2: { name:'SWAT DROP', cool:110, melee:true },
    recovery:{ dmg:8, base:7, scale:0.10, ang:84, vy:-15, vx:2.5 },
  },
  // ---- PEGASUS ShiShiRed (Kyuranger) --------------------------------------
  // LUCKY STAR: hits bank whole stars (4 max). A star enhances the next special (planned);
  // R-SHIFT "Yossha Lucky!" taunt tops one up; 3 stars fuel the All-Star Pegasus Impact.
  // (legacy note) R-SHIFT taunts "Yossha Lucky!" for a star;
  // 3 stars fuel the All-Star Pegasus Impact super on down+X. Stars nudge damage up.
  shishi: {
    name: 'PEGASUS ShiShiRed', title: 'Lucky Star',
    speed: 4.9, jump: -13.4, weight: 0.96, airjumps: 1,
    mech: 'lucky', dirkit: true,
    pal: { main:'#cc0000', dark:'#7a0010', trim:'#ffd700', visor:'#ffffff', fx:'#ffd700', crest:'star' },
    light:  { st:4, ac:3, rc:6, dmg:4, base:3.5, scale:0.06, ang:33, box:[36,-8,52,36], anim:'light1' },
    heavy:  { st:11, ac:5, rc:16, dmg:13, base:8.5, scale:0.16, ang:44, box:[46,-14,74,56], anim:'heavy' },
    combo: [
      { st:4, ac:3, rc:6,  dmg:3.5, base:3,   scale:0.05, ang:28, box:[36,-8,50,36],  anim:'light1', chain:15 },
      { st:3, ac:4, rc:7,  dmg:4.5, base:3.5, scale:0.05, ang:34, box:[38,-10,56,40], anim:'light2', chain:15, lunge:2 },
      { st:5, ac:5, rc:14, dmg:8,   base:7,   scale:0.13, ang:42, box:[42,-12,74,46], anim:'light3', lunge:3 },
    ],
    crouchatk:{ st:5, ac:6, rc:11, dmg:7, base:5.5, scale:0.09, ang:20, box:[42,0,80,26], anim:'crouchatk' },
    airs: {
      n:{ st:4, ac:6, rc:9,  dmg:6, base:5,   scale:0.07, ang:40,  box:[28,-14,60,48], anim:'nair' },
      f:{ st:5, ac:5, rc:10, dmg:9, base:7,   scale:0.11, ang:40,  box:[38,-16,70,50], anim:'fair' },
      b:{ st:5, ac:5, rc:9,  dmg:8, base:7,   scale:0.10, ang:40,  box:[-32,-12,56,44], anim:'bair' },
      u:{ st:5, ac:6, rc:9,  dmg:8, base:6.5, scale:0.10, ang:80,  box:[6,-50,60,56],  anim:'uair' },
      d:{ st:7, ac:8, rc:12, dmg:10, base:6.5, scale:0.11, ang:-70, box:[12,12,52,54], anim:'dair' },
    },
    neutral:{ name:'REGULUS CRUSH', cool:80, sprite:'reguorb', sc:1.4, st:12, ac:5, rc:20, anim:'crush',
              proj:{ sprite:'reguorb', sc:1.5, dmg:10, base:7, scale:0.10, ang:24, pv:13, plife:90, gravity:0, spawnAt:0, grow:0.004 } },
    // The impact streaks used to sit in an `impacte` atlas key nothing requested. They are
    // fx sprites now, swept across the hitbox during the active frames rather than drawn
    // as a pose -- which is where an impact effect belongs, since it should track the box
    // that is actually hitting rather than replace the fighter's body for a frame.
    side: { name:'REGULUS IMPACT', cool:90, melee:true, st:8, ac:6, rc:16, anim:'impact', lunge:3,
            arcfx:{ frames:['shishiimpact1', 'shishiimpact2'], sc:1.15, step:3 },
            dmg:12, base:8, scale:0.14, ang:38, box:[40,-16,86,52] },
    upspec: { name:'PEGASUS RISE', cool:85, st:8, ac:16, rc:12, anim:'pegasus',
              dmg:11, base:8, scale:0.13, ang:82, box:[6,-52,62,72], around:true },
    downspec:{ name:'ALL-STAR PEGASUS IMPACT', cool:200, melee:true, st:14, ac:10, rc:24, anim:'pegasus',
               dmg:26, base:12, scale:0.24, ang:60, box:[20,-42,112,98], starCost:3 },
    special:  { name:'REGULUS CRUSH', cool:80 },
    special2: { name:'ALL-STAR PEGASUS IMPACT', cool:200, melee:true },
    recovery:{ dmg:8, base:7, scale:0.10, ang:84, vy:-15, vx:2.6 },
  },
  // ---- DON MOMOTARO / ROBOTARO (Donbrothers) ------------------------------
  // AVATARO CHANGE: combat charges the gauge. R-SHIFT at full transforms Don to the
  // next form (Momotaro -> Robotaro -> [Onitaijin, planned]); at the top form a full
  // gauge unleashes the Gattai nova. Specials pull a companion in for a tandem beat.
  don: {
    name: 'DON MOMOTARO', title: 'Avataro Change',
    speed: 4.7, jump: -13.2, weight: 1.0, airjumps: 1,
    mech: 'avataro', dirkit: true, avataroNext: 'donr',
    pal: { main:'#e01f2a', dark:'#7a0f16', trim:'#ffd020', visor:'#ff40c0', fx:'#ffd020', crest:'star' },
    light:  { st:4, ac:3, rc:6, dmg:4, base:3.5, scale:0.06, ang:33, box:[36,-8,52,36], anim:'light1' },
    heavy:  { st:12, ac:5, rc:16, dmg:13, base:8.5, scale:0.16, ang:44, box:[46,-14,74,56], anim:'heavy' },
    combo: [
      { st:4, ac:3, rc:6,  dmg:3.5, base:3,   scale:0.05, ang:28, box:[36,-8,50,36],  anim:'light1', chain:15 },
      { st:3, ac:4, rc:7,  dmg:4.5, base:3.5, scale:0.05, ang:34, box:[38,-10,56,40], anim:'light2', chain:15, lunge:2 },
      { st:5, ac:5, rc:14, dmg:8,   base:7,   scale:0.13, ang:42, box:[42,-12,76,46], anim:'light3', lunge:3 },
    ],
    crouchatk:{ st:5, ac:6, rc:11, dmg:7, base:5.5, scale:0.09, ang:20, box:[42,0,80,26], anim:'crouchatk' },
    airs: {
      n:{ st:4, ac:6, rc:9,  dmg:6, base:5,   scale:0.07, ang:40,  box:[28,-14,60,48], anim:'nair' },
      f:{ st:5, ac:5, rc:10, dmg:9, base:7,   scale:0.11, ang:40,  box:[38,-16,70,50], anim:'fair' },
      b:{ st:5, ac:5, rc:9,  dmg:8, base:7,   scale:0.10, ang:40,  box:[-32,-12,56,44], anim:'bair' },
      u:{ st:5, ac:6, rc:9,  dmg:8, base:6.5, scale:0.10, ang:80,  box:[6,-50,60,56],  anim:'uair' },
      d:{ st:7, ac:8, rc:12, dmg:10, base:6.5, scale:0.11, ang:-70, box:[12,12,52,54], anim:'dair' },
    },
    neutral:{ name:"INUBROTHER'S BARRAGE", cool:80, sprite:'inushuriken', sc:1.1, st:12, ac:5, rc:18, anim:'inu', lunge:3, cameo:'inu',
              proj:{ sprite:'inushuriken', sc:1.2, dmg:9, base:6, scale:0.09, ang:20, pv:13, plife:80, gravity:0, spawnAt:0, spin:true } },
    side: { name:"SARUBROTHER'S PUNCH", cool:110, sprite:'sarushock', sc:1.3, st:12, ac:6, rc:20, anim:'saru', cameo:'saru',
            proj:{ sprite:'sarushock', sc:1.4, dmg:13, base:9, scale:0.13, ang:30, pv:10, plife:60, gravity:0, spawnAt:0 } },
    upspec: { name:'KIJIBROTHER ASCENT', cool:85, st:8, ac:16, rc:12, anim:'kiji',
              dmg:10, base:8, scale:0.12, ang:82, box:[6,-52,62,72], around:true },
    downspec:{ name:'ONISISTER SHATTERSHOCK', cool:120, melee:true, st:10, ac:9, rc:20, anim:'oni', around:true, cameo:'oni',
               dmg:15, base:10, scale:0.16, ang:58, box:[-70,-40,140,90] },
    special:  { name:"INUBROTHER'S BARRAGE", cool:80 },
    special2: { name:'ONISISTER SHATTERSHOCK', cool:120, melee:true },
    recovery:{ dmg:8, base:7, scale:0.10, ang:84, vy:-15, vx:2.5 },
  },
  // ---- LUPIN RED (Kaitou Sentai Lupinranger) -------------------------------
  // KAITOU BOOST: three slots that refill on their own. Every directional special
  // spends one. R-SHIFT flips the Lupin Sword to Magic Hand Mode -- the claw leads,
  // and the Insight read it opens hands the slot straight back on the next connect.
  // BACK+X at a full bank splits him three ways for the Itadaki Do-Do-Do Strike.
  lupin: {
    name: 'LUPIN RED', title: 'Kaitou Boost',
    speed: 5.3, jump: -13.7, weight: 0.92, airjumps: 1,
    mech: 'kaitou', dirkit: true,
    pal: { main:'#e0202e', dark:'#1c1c30', trim:'#d8d8e0', visor:'#101018', fx:'#ff40a0', crest:'star' },
    light:  { st:4, ac:3, rc:6, dmg:4, base:3.5, scale:0.06, ang:33, box:[36,-8,54,36], anim:'light1' },
    // NEUTRAL HEAVY -- Lupin Sword in Gun Mode, and the Red Dial Fighter is what
    // comes out of it. A heavy that carries a projectile is new; the spawn check
    // now allows it, and only a heavy with def.proj fires anything.
    heavy:  { st:12, ac:5, rc:17, dmg:9, base:6, scale:0.11, ang:38, box:[46,-12,72,42], anim:'heavy',
              sprite:'lupplane1', sc:1.0,
              proj:{ sprite:'lupplane1', frames:['lupplane1','lupplane2','lupplane3'], fstep:4,
                     sc:1.0, dmg:10, base:6.5, scale:0.10, ang:22, pv:13, plife:88,
                     gravity:0, spawnAt:0 } },
    combo: [
      { st:3, ac:3, rc:6,  dmg:3.5, base:3,   scale:0.05, ang:28, box:[36,-8,52,36],  anim:'light1', chain:15 },
      { st:3, ac:4, rc:7,  dmg:4.5, base:3.5, scale:0.05, ang:34, box:[40,-10,58,40], anim:'light2', chain:15, lunge:2 },
      { st:4, ac:5, rc:13, dmg:7.5, base:6.5, scale:0.12, ang:42, box:[42,-12,76,46], anim:'light3', lunge:3 },
    ],
    // DOWN HEAVY -- Sword Mode, double-ended, hits both sides, long and low
    crouchatk:{ st:6, ac:7, rc:13, dmg:9, base:6.5, scale:0.11, ang:22, box:[-52,-4,104,30], anim:'slash', around:true },
    airs: {
      n:{ st:4, ac:6, rc:8,  dmg:6,  base:5,   scale:0.07, ang:40,  box:[28,-12,58,44], anim:'nair' },
      f:{ st:5, ac:5, rc:9,  dmg:8,  base:7,   scale:0.10, ang:40,  box:[38,-14,64,48], anim:'fair' },
      b:{ st:5, ac:5, rc:9,  dmg:8,  base:7,   scale:0.10, ang:40,  box:[-32,-12,56,44], anim:'bair' },
      u:{ st:5, ac:6, rc:9,  dmg:8,  base:6.5, scale:0.10, ang:80,  box:[6,-50,58,56],  anim:'uair' },
      d:{ st:7, ac:6, rc:11, dmg:9,  base:6,   scale:0.10, ang:-68, box:[14,6,54,52],   anim:'dair' },
    },
    // X -- SCISSORS BOOST: the Blade Boomerang goes out and comes home, two hits
    neutral:{ name:'SCISSORS BOOST', cool:60, sprite:'lupboom1', sc:1.0, st:10, ac:5, rc:16, anim:'scissors',
              proj:{ sprite:'lupboom1', frames:['lupboom1','lupboom2','lupboom3','lupboom4'], fstep:3,
                     sc:1.0, dmg:8, base:5.5, scale:0.08, ang:24, pv:12, plife:64,
                     gravity:0, spawnAt:0, spin:true, role:'ret', retAt:20 } },
    side: { name:'MAGIC ARROW BOOST', cool:80, sprite:'luparrow', sc:1.1, st:14, ac:5, rc:18, anim:'arrow',
            proj:{ sprite:'luparrow', frames:['luparrow','luparrow2','luparrow3'], fstep:4,
                   sc:1.1, dmg:11, base:7, scale:0.11, ang:20, pv:15, plife:90,
                   gravity:0, spawnAt:0, pierce:true } },
    // UP+X -- CYCLONE RISE, airborne only. Multi-hit, and his recovery. On the
    // ground the input hop-cancels into it rather than doing nothing.
    upspec: { name:'CYCLONE RISE', cool:70, airOnly:true, hopCancel:true,
              st:6, ac:16, rc:11, anim:'cyclone',
              dmg:3, base:2.2, scale:0.03, ang:84, box:[-40,-44,86,84], around:true,
              rehit:5, fin:{ dmg:6, base:7, ang:82 } },
    // DOWN+X -- CYCLONE FALL, ground only. Also multi-hit, but it is the one that
    // carries the knockback: a much heavier finishing hit than the Rise.
    downspec:{ name:'CYCLONE FALL', cool:85, melee:true, groundOnly:true,
               st:8, ac:14, rc:16, anim:'rise',
               dmg:3, base:2.5, scale:0.03, ang:60, box:[-24,-58,72,96], around:true,
               rehit:5, fin:{ dmg:11, base:15, scale:0.16, ang:52 } },
    // R-SHIFT -- THIEF DASH, the seizing strike. He closes the gap low and fast and
    // takes it on the way through; def.steal fires the mark and the robbery on
    // contact. Short startup and a long lunge, because the dash IS the commitment
    // -- whiffing it puts him the far side of you with recovery to sit through.
    mechmove:{ name:'THIEF DASH', st:5, ac:8, rc:18, dmg:6, base:4, scale:0.05, ang:20,
               box:[26,-8,104,40], anim:'dash', steal:true, lunge:7 },
    // BACK+X -- ITADAKI DO-DO-DO STRIKE. The Magic Hand opens it: the claw reaches
    // on its shaft (his longest reach in the game), and on contact the three
    // copies slot their VS Changers together and it cannot be escaped. "Itadaki"
    // is "I'll take that", so a grab is the honest shape for it.
    strike: { name:'ITADAKI DO-DO-DO STRIKE', icon:'lupmark', cool:150,
              melee:true, seize:true, st:11, ac:8, rc:24, anim:'grab',
              dmg:4, base:2, scale:0.02, ang:88, box:[46,-8,124,42],
              payoff:{ dmg:30, base:17, scale:0.30, ang:42 },
              proj:{ sprite:'luparrow', frames:['luparrow','luparrow2','luparrow3'], fstep:3,
                     sc:1.9, dmg:12, base:6, scale:0.10, ang:40,
                     pv:17, plife:80, gravity:0, spawnAt:0, pierce:true } },
    special:  { name:'SCISSORS BOOST', cool:60 },
    special2: { name:'CYCLONE FALL', cool:85, melee:true },
    recovery:{ dmg:7, base:6, scale:0.08, ang:82, vy:-15, vx:2.7, sprite:'lupshot' },
  },
  // ---- PATREN 1GOU (Keisatsu Sentai Patranger) -----------------------------
  // KEISATSU BOOST: the same three slots, refilling slower -- and every special pays
  // for that with damage and reach. R-SHIFT collapses the Pat MegaBo to Megaphone Mode
  // and shouts the halt order; the Detective Scan read it opens is worth 25% on the
  // next thing that lands. BACK+X at a full bank is the Ichigeki Strike.
  patren: {
    name: 'PATREN 1GOU', title: 'Keisatsu Boost',
    speed: 4.6, jump: -13.1, weight: 1.06, airjumps: 1,
    mech: 'keisatsu', dirkit: true,
    pal: { main:'#e01f2a', dark:'#8a1018', trim:'#f4f4f8', visor:'#141420', fx:'#ffd040', crest:'star' },
    light:  { st:5, ac:3, rc:7, dmg:4.5, base:3.5, scale:0.06, ang:33, box:[42,-8,64,36], anim:'light1' },
    heavy:  { st:13, ac:5, rc:18, dmg:15, base:9, scale:0.18, ang:42, box:[50,-14,84,50], anim:'heavy' },
    combo: [
      { st:4, ac:3, rc:7,  dmg:4,   base:3.5, scale:0.05, ang:28, box:[42,-8,60,36],  anim:'light1', chain:15 },
      { st:4, ac:4, rc:8,  dmg:5,   base:4,   scale:0.06, ang:34, box:[46,-10,68,40], anim:'light2', chain:15, lunge:2 },
      { st:5, ac:5, rc:15, dmg:9,   base:7.5, scale:0.14, ang:42, box:[48,-12,88,46], anim:'light3', lunge:3 },
    ],
    // DAME! ZETTAI GIRI -- bell-weighted staff sweep, both sides, armour through it
    crouchatk:{ st:8, ac:7, rc:16, dmg:11, base:7.5, scale:0.13, ang:24, box:[-58,-4,116,30],
                anim:'slash', around:true, armor:true },
    airs: {
      n:{ st:5, ac:6, rc:9,  dmg:6.5, base:5,   scale:0.07, ang:40,  box:[30,-14,64,48], anim:'nair' },
      f:{ st:6, ac:5, rc:10, dmg:9,   base:7.5, scale:0.11, ang:40,  box:[42,-14,74,48], anim:'fair' },
      b:{ st:6, ac:5, rc:10, dmg:8.5, base:7.5, scale:0.11, ang:40,  box:[-36,-12,62,44], anim:'bair' },
      u:{ st:6, ac:6, rc:10, dmg:8.5, base:7,   scale:0.11, ang:80,  box:[6,-52,62,58],  anim:'uair' },
      d:{ st:8, ac:8, rc:13, dmg:12,  base:7,   scale:0.12, ang:-72, box:[12,10,56,58],  anim:'dair' },
    },
    neutral:{ name:'BIKER REPULSION', cool:65, sprite:'patwheel1', sc:1.2, st:12, ac:5, rc:18, anim:'biker',
              proj:{ sprite:'patwheel1', frames:['patwheel1','patwheel2','patwheel3','patwheel4'], fstep:4,
                     sc:1.2, dmg:11, base:7, scale:0.11, ang:24, pv:12, plife:80,
                     gravity:0, spawnAt:0, grow:0.004 } },
    side: { name:'SPLASH BUSTER', cool:85, sprite:'patfoam1', sc:1.2, st:13, ac:6, rc:16, anim:'splash',
            proj:{ sprite:'patfoam1', frames:['patfoam1','patfoam2','patfoam3','patfoam4'], fstep:4,
                   sc:1.3, dmg:9, base:5, scale:0.07, ang:16, pv:9, plife:52,
                   gravity:0, spawnAt:0, slow:60 } },
    upspec: { name:'POLICE LOCK-UP', cool:80, st:8, ac:15, rc:12, anim:'lockup',
              dmg:12, base:8.5, scale:0.14, ang:82, box:[6,-52,64,74], around:true,
              arcfx:{ frames:['patlock1','patlock2','patlock3','patlock4'], sc:1.0, step:4 } },
    // CRANE HOOK -- long horizontal reach that drags them back into Dame! Zettai Giri
    downspec:{ name:'CRANE HOOK', cool:95, sprite:'pathook1', sc:1.1, st:12, ac:6, rc:20, anim:'crane',
               proj:{ sprite:'pathook1', frames:['pathook1','pathook2','pathook3','pathook4'], fstep:4,
                      sc:1.1, dmg:12, base:6, scale:0.08, ang:170, pv:13, plife:70,
                      gravity:0, spawnAt:0, role:'ret', retAt:16 } },
    // R-SHIFT: MEGAPHONE MODE -- the order to halt. Ranged, slow, no armour.
    mechmove:{ st:9, ac:7, rc:20, dmg:7, base:4, scale:0.05, ang:16, box:[42,-14,124,44], anim:'grab' },
    strike: { name:'ICHIGEKI STRIKE', icon:'patbadge', cool:150,
              sprite:'patbadge', sc:1.3, st:22, ac:8, rc:28, anim:'ichigeki',
              proj:{ sprite:'patblast', frames:['patblast','patblast2'], fstep:5,
                     sc:1.6, dmg:33, base:18, scale:0.32, ang:44,
                     pv:15, plife:110, gravity:0, spawnAt:0, pierce:true } },
    special:  { name:'BIKER REPULSION', cool:65 },
    special2: { name:'CRANE HOOK', cool:95 },
    recovery:{ dmg:8, base:7, scale:0.10, ang:84, vy:-15, vx:2.4, sprite:'patlock1' },
  },
  // Level 2 form -- reached through Avataro Change, not directly selectable.
  donr: {
    name: 'DON ROBOTARO', title: 'Avataro Change',
    speed: 4.3, jump: -12.8, weight: 1.22, airjumps: 1,
    mech: 'avataro', dirkit: true, avataroTop: true,
    pal: { main:'#d81020', dark:'#6a0810', trim:'#ffd020', visor:'#ff8020', fx:'#ffd020', crest:'star' },
    light:  { st:4, ac:3, rc:7, dmg:5, base:4, scale:0.07, ang:33, box:[38,-8,56,38], anim:'light1' },
    heavy:  { st:13, ac:6, rc:18, dmg:16, base:9.5, scale:0.18, ang:44, box:[48,-16,80,60], anim:'heavy' },
    combo: [
      { st:4, ac:3, rc:6,  dmg:4.5, base:3.5, scale:0.06, ang:28, box:[38,-8,54,38],  anim:'light1', chain:15 },
      { st:3, ac:4, rc:8,  dmg:5.5, base:4,   scale:0.06, ang:34, box:[40,-10,60,42], anim:'light2', chain:15, lunge:2 },
      { st:6, ac:5, rc:15, dmg:10,  base:8,   scale:0.15, ang:42, box:[44,-12,82,48], anim:'light3', lunge:3 },
    ],
    crouchatk:{ st:5, ac:6, rc:12, dmg:8, base:6, scale:0.10, ang:20, box:[44,0,84,28], anim:'crouchatk' },
    airs: {
      n:{ st:4, ac:6, rc:9,  dmg:7, base:5.5, scale:0.08, ang:40,  box:[28,-14,62,48], anim:'nair' },
      f:{ st:5, ac:5, rc:10, dmg:10, base:7.5, scale:0.12, ang:40, box:[40,-16,72,52], anim:'fair' },
      b:{ st:5, ac:5, rc:9,  dmg:9, base:7.5, scale:0.11, ang:40,  box:[-34,-12,58,46], anim:'bair' },
      u:{ st:5, ac:6, rc:9,  dmg:9, base:7,   scale:0.11, ang:80,  box:[6,-52,64,58],  anim:'uair' },
      d:{ st:7, ac:8, rc:12, dmg:12, base:7,  scale:0.12, ang:-70, box:[12,12,56,58],  anim:'dair' },
    },
    neutral:{ name:"INUBROTHER'S BARRAGE", cool:80, sprite:'inudisc', sc:1.2, st:12, ac:5, rc:18, anim:'inu', lunge:3, cameo:'inuR',
              proj:{ sprite:'inudisc', sc:1.3, dmg:11, base:7, scale:0.10, ang:20, pv:12, plife:85, gravity:0, spawnAt:0, spin:true } },
    side: { name:"SARUBROTHER'S PUNCH", cool:110, sprite:'sarushock2', sc:1.4, st:12, ac:6, rc:20, anim:'saru', cameo:'saruR',
            proj:{ sprite:'sarushock2', sc:1.5, dmg:16, base:10, scale:0.15, ang:30, pv:10, plife:62, gravity:0, spawnAt:0 } },
    upspec: { name:'KIJIBROTHER ASCENT', cool:85, st:8, ac:16, rc:12, anim:'kiji',
              dmg:12, base:9, scale:0.13, ang:82, box:[6,-54,66,76], around:true },
    downspec:{ name:'ONISISTER SHATTERSHOCK', cool:120, melee:true, st:11, ac:9, rc:22, anim:'oni', around:true, cameo:'oniR',
               dmg:18, base:11, scale:0.18, ang:58, box:[-76,-44,152,96] },
    special:  { name:"INUBROTHER'S BARRAGE", cool:80 },
    special2: { name:'ONISISTER SHATTERSHOCK', cool:120, melee:true },
    recovery:{ dmg:9, base:8, scale:0.10, ang:84, vy:-15, vx:2.4 },
  },
  // The Hoshikawa siblings all teach: Gaku science, Ken P.E., Fumiya language,
  // Kazumi maths, Remi music. R-SHIFT is which subject is on the timetable, and it
  // rewrites his SIDE and DOWN specials together -- see subjectSpecial().
  //
  // NOTE ON THE SHEET: rows 5-8 are drawn as four directional heavies, but the
  // engine has one flat `heavy` slot. Rather than build directional heavy routing
  // for one fighter, the other three rows are redistributed to slots that already
  // exist -- Row 6 V-Sword to the Science side special, Row 7 Atomic Arc to the
  // combo finisher, Row 8 Tector Slam to the crouch attack. No art goes unused.
  fivered: {
    name: 'FIVERED', title: 'Subject Modes',
    speed: 4.8, jump: -13.1, weight: 1.0, airjumps: 1,
    mech: 'subject', subjectkit: true,
    pal: { main:'#d81c28', dark:'#7e1018', trim:'#f0f0f4', visor:'#181820', fx:'#ffcc40', crest:'star' },
    alt: { main:'#2a6fe0', dark:'#163d80', trim:'#f0f0f4', visor:'#101018', fx:'#60b0ff', crest:'star' },
    light:  { st:4, ac:3, rc:6, dmg:3.5, base:3, scale:0.05, ang:26, box:[36,-8,52,34], anim:'light1' },
    combo: [
      { st:4, ac:3, rc:6,  dmg:3.5, base:3,   scale:0.05, ang:26, box:[36,-8,52,34],  anim:'light1', chain:16 },
      { st:3, ac:4, rc:7,  dmg:4,   base:3.5, scale:0.05, ang:30, box:[38,-10,56,38], anim:'light2', chain:16, lunge:2 },
      // Row 7 art: ATOMIC ARC UPPERCUT. A rising swing is exactly what a chain-ender wants.
      // Row 7 draws the arc in-cell rather than as a detached effect, so this needs
      // no arcfx overlay -- the swing is already in the frames.
      { st:5, ac:5, rc:14, dmg:8,   base:7,   scale:0.13, ang:62, box:[40,-18,66,52], anim:'atomicarc', lunge:2.5 },
    ],
    // FIVEMAN & EARTH CANNON -- Row 5. Always available from frame one; the Lesson
    // Plan decides how many siblings turn up to fire it. These numbers are the
    // 0-taught floor (deliberately the worst heavy on the roster); lessonScale()
    // applies the curve in LESSON_TIERS.
    // The sheet draws the cannon (r5f4) and the five-sibling assembly (r5f1) as
    // OBJECTS, with no Gaku attached. Both were sitting in the anim, so the
    // animation kept replacing the fighter with a floating gun. `earthcannon` is now
    // his poses only; the cannon rides as an `under` overlay so it stays in shot for
    // the whole active window with the beam firing through it, and the siblings
    // arrive as cameos -- see lessonScale(), which picks the ones who have taught.
    heavy: { st:14, ac:6, rc:22, dmg:9, base:6, scale:0.11, ang:18, box:[46,-12,150,40],
             anim:'earthcannon', lessonScaled:true, cameo:'fmg6',
             arcfx:{ frames:['frcannonbeam'], under:'frcannon', sc:1.2, underSc:1.0,
                     step:4, align:'front', dx:-18 } },
    // Row 8 art: FIVE TECTOR GROUND SLAM.
    crouchatk: { st:6, ac:5, rc:12, dmg:6, base:5.5, scale:0.09, ang:14, box:[38,-2,84,26], anim:'tectorslam' },
    airs: {
      n:{ st:5, ac:7, rc:9,  dmg:6.5, base:5,   scale:0.08, ang:45,  box:[28,-14,62,50], anim:'atomicspin' },
      f:{ st:6, ac:5, rc:10, dmg:8.5, base:6.5, scale:0.11, ang:38,  box:[38,-14,66,48], anim:'shuttler' },
      b:{ st:5, ac:5, rc:9,  dmg:8,   base:7,   scale:0.10, ang:40,  box:[-32,-12,56,42], anim:'boosterkick' },
      u:{ st:5, ac:6, rc:9,  dmg:7.5, base:6,   scale:0.10, ang:82,  box:[6,-50,58,56],  anim:'risingvector' },
      d:{ st:8, ac:7, rc:13, dmg:11,  base:7,   scale:0.12, ang:-72, box:[12,10,54,58],  anim:'fivespike' },
    },
    // R-SHIFT cycles these. Same shape as Ryusoul's `souls[]`, and cycled by the same
    // code path -- the difference is that a soul rewrites one button and a subject
    // rewrites two. `bit` is this subject's flag in the Lesson Plan mask.
    subjects: [
      { id:'sci',  name:'SCIENCE',  sib:'GAKU',        col:'#ff4040', icon:'frsci',  bit:1,
        side:{ name:'V-SWORD SPARK LUNGE', cool:70, melee:true, st:10, ac:6, rc:16,
               dmg:9, base:7, scale:0.11, ang:34, box:[44,-14,80,46], anim:'vsword', lunge:4 },
        down:{ name:'VECTOR COUNTER', cool:70, melee:true, counter:true, window:12, mult:1.4,
               st:4, rc:22, anim:'vectorcounter' } },
      { id:'pe',   name:'P.E.',     sib:'FIVEBLUE',    col:'#2a6fe0', icon:'frpe',   bit:2, cameo:'fmblue', crew:'fmbluecrew',
        // Ken throws for him. A real command grab is v2 engine work; until then this
        // is a short-reach launcher at a throw angle, which is what it reads as.
        side:{ name:'JUDO ASSIST', cool:95, melee:true, st:12, ac:4, rc:20,
               dmg:13, base:9, scale:0.14, ang:52, box:[40,-16,64,44], anim:'judoassist' },
        down:{ name:'IRON WALL', cool:70, melee:true, armor:true, dmgTakenMul:0.7,
               st:6, ac:40, rc:18, anim:'ironwall' } },
      { id:'lang', name:'LANGUAGE', sib:'FIVEBLACK',   col:'#202028', icon:'frlang', bit:4, cameo:'fmblack', crew:'fmblackcrew',
        side:{ name:'POWER CUTTER', cool:80, st:12, ac:5, rc:18, anim:'powercutter', sprite:'frkanji', sc:1.0,
               proj:{ sprite:'frkanji', sc:1.0, dmg:10, base:7, scale:0.11, ang:12,
                      pv:11, plife:75, gravity:0, spawnAt:0 } },
        // v2: SILENCE PARRY. Standing in for it until `parry`/`mutes` are written.
        down:{ name:'VECTOR COUNTER', cool:70, melee:true, counter:true, window:12, mult:1.4,
               st:4, rc:22, anim:'vectorcounter' } },
      { id:'math', name:'MATH',     sib:'FIVEPINK',    col:'#f070b0', icon:'frmath', bit:8, cameo:'fmpink', crew:'fmpinkcrew',
        side:{ name:'CUTIE CIRCLE', cool:85, st:14, ac:6, rc:20, anim:'cutiecircle', sprite:'frcircle', sc:1.2,
               proj:{ sprite:'frcircle', sc:1.2, dmg:3, base:2, scale:0.03, ang:20,
                      pv:2.5, plife:70, gravity:0, spawnAt:0, pierce:true, spin:true } },
        down:{ name:'MIRROR REFLECT', cool:75, melee:true, reflect:30, st:5, rc:20, anim:'mirrorreflect' } },
      { id:'mus',  name:'MUSIC',    sib:'FIVEYELLOW',  col:'#f0d020', icon:'frmus',  bit:16, cameo:'fmyellow', crew:'fmyellowcrew',
        // the note wave chases -- `wolfhome` is the engine's generic homing role
        side:{ name:'MELODY TACT', cool:85, st:13, ac:6, rc:18, anim:'melodytact', sprite:'frnote', sc:1.1,
               proj:{ sprite:'frnote', sc:1.1, dmg:6, base:4, scale:0.05, ang:30,
                      pv:5.5, plife:110, gravity:0, spawnAt:0, role:'wolfhome' } },
        // v2: RESONANCE PARRY. Standing in for it until `parry`/`pushBoth` are written.
        down:{ name:'VECTOR COUNTER', cool:70, melee:true, counter:true, window:12, mult:1.4,
               st:4, rc:22, anim:'vectorcounter' } },
    ],
    // FIVE BLASTER -- one gun, five settings. The bolt takes the active subject's colour.
    neutral:{ name:'FIVE BLASTER', cool:45, sprite:'frshot', sc:1.0,
              st:9, ac:4, rc:13, anim:'blaster',
              proj:{ sprite:'frshot', sc:1.0, dmg:7, base:5.5, scale:0.09, ang:22,
                     pv:12, plife:80, gravity:0, spawnAt:0 } },
    // STEP-SPRING VAULT -- FiveBlue launches him. Free, always available, no subject.
    upspec: { name:'STEP-SPRING VAULT', cool:75, st:7, ac:15, rc:11, anim:'stepspring',
              dmg:8, base:6.5, scale:0.10, ang:84, box:[-8,-34,70,74], around:true },
    // No `finish` block: the Earth Cannon lives on `heavy`, so he has no separate
    // finisher. `special2` names whatever the active subject has on DOWN.
    special:  { name:'FIVE BLASTER', cool:45 },
    special2: { name:'SUBJECT DEFENCE', cool:70, melee:true },
    recovery:{ dmg:8, base:6.5, scale:0.10, ang:84, vy:-15.0, vx:2.2, sprite:'stepspring' },
  },
  // GOKAI RED -- RANGER KEYS. The deliberate mirror of FiveRed: FiveRed accumulates by
  // breadth and is rewarded for touching all five subjects, Gokai depletes by spending
  // and is punished for burning all five keys. Same R-SHIFT cycle, opposite pressure.
  // X-Neutral is free and never burns. X-Down fires the key's Galleon Buster mode,
  // which BURNS it (~KEY_RECHARGE frames) and banks one Grand Power.
  gokaired: {
    name: 'GOKAI RED', title: 'Ranger Keys',
    speed: 5.0, jump: -13.2, weight: 0.98, airjumps: 1,
    mech: 'key', keykit: true,
    // 'skull' would need new crest art and a new draw branch in drawCrest; 'star' until then.
    pal: { main:'#d02020', dark:'#7a1014', trim:'#f0d040', visor:'#181820', fx:'#ff6030', crest:'star' },
    alt: { main:'#1c50b0', dark:'#0e2c68', trim:'#f0d040', visor:'#101018', fx:'#50a0ff', crest:'star' },
    light:  { st:3, ac:3, rc:5, dmg:3, base:2.8, scale:0.04, ang:26, box:[36,-8,52,32], anim:'light1' },
    combo: [
      { st:3, ac:3, rc:5,  dmg:3,   base:2.8, scale:0.04, ang:26, box:[36,-8,52,32],  anim:'light1', chain:18 },
      { st:3, ac:3, rc:6,  dmg:3.5, base:3,   scale:0.05, ang:30, box:[38,-10,56,36], anim:'light2', chain:18, lunge:2 },
      // Row 6's side saber pair, per the sheet's redistribute plan -- the engine has one
      // flat `heavy`, so the directional heavies land on the chain and the crouch.
      { st:5, ac:5, rc:12, dmg:7,   base:6.5, scale:0.12, ang:42, box:[42,-14,68,46], anim:'light3', lunge:3 },
    ],
    // GOKAI SLASH & BLAST -- it is two things, and the sheet draws both: the saber arc
    // (rows 5's slash fx) and the energy round he fires at the end of it. That round
    // was drawn INTO the release frame rather than fired, so the move only ever swung.
    // The pose is now cut back to the fighter and the burst goes out as a projectile,
    // so the damage is split -- the slash covers point blank, the blast covers range.
    // A `heavy` carrying `proj` is already allowed by tickSpecial; no engine change.
    heavy: { st:12, ac:5, rc:17, dmg:8, base:6, scale:0.11, ang:36, box:[46,-10,66,42],
             anim:'gokaiblast', sprite:'grgokaiblast', sc:1.0,
             arcfx:{ frames:['grslash','grslash2'], sc:1.0, step:3 },
             proj:{ sprite:'grgokaiblast', sc:1.0, dmg:9, base:7, scale:0.12, ang:30,
                    pv:13, plife:70, gravity:0, spawnAt:2 } },
    crouchatk: { st:4, ac:4, rc:9, dmg:5, base:4.5, scale:0.07, ang:16, box:[38,-2,72,24], anim:'crouchatk' },
    airs: {
      n:{ st:4, ac:6, rc:8,  dmg:6.5, base:5,   scale:0.08, ang:45,  box:[28,-14,60,48], anim:'nair' },
      f:{ st:6, ac:5, rc:10, dmg:9,   base:7,   scale:0.11, ang:38,  box:[40,-14,68,48], anim:'fair' },
      b:{ st:5, ac:5, rc:9,  dmg:8.5, base:7,   scale:0.10, ang:40,  box:[-34,-12,58,42], anim:'bair' },
      u:{ st:5, ac:6, rc:9,  dmg:8,   base:6,   scale:0.10, ang:82,  box:[6,-50,58,56],  anim:'uair' },
      d:{ st:8, ac:7, rc:13, dmg:11,  base:7,   scale:0.12, ang:-74, box:[12,10,54,58],  anim:'dair' },
    },
    // R-SHIFT cycles, skipping dead keys. Same shape as Ryusoul's `souls[]` and FiveRed's
    // `subjects[]`, cycled by the same code path in mechAction().
    //   `shot`   = X-Neutral. Free, repeatable, never burns.
    //   `buster` = X-Down. BURNS the key and banks a Grand Power.
    // The fifth key is PINK because that is what the sheet's own row 18 label says
    // ("DOWN SPECIAL / GALLEON: PINK / (MORTAR)") and the mortar art is drawn. Only the
    // 26x38 HUD icon is missing -- row 23 draws red/blue/green/yellow/SILVER, with no
    // pink face and no pink palette on row 24 -- so `icon` borrows the silver art. The
    // pip colour comes from `col` below, not from that sprite, so the HUD still reads pink.
    keys: [
      { id:'red', name:'RED KEY', col:'#e02828', icon:'grkeyred', cast:'castneutral',
        // scaled up to sit alongside the Gokai Blast round (61x44): at 1.5 the
        // fireball draws 84x26. It stays flatter than the blast because the art is a
        // streak rather than a burst -- matching its mass, not its silhouette.
        shot:{ sprite:'grfire', frames:['grfire','grfire2'], fstep:4, sc:1.5,
               dmg:8, base:6, scale:0.11, ang:28,
               pv:9, plife:80, gravity:0, spawnAt:0, grow:0.004 },
        // `grchest` is the sheet's STORYBOARD of this move: three GokaiReds side by
        // side, each firing a longer beam. Hung on the move as an overlay it drew
        // ~606px wide over a 140px hitbox and painted two ghost copies of him on top
        // of the real one. `grbeam` is the last stage's beam alone, cut clear of every
        // figure, which at sc 1.0 draws 138-178px -- the length of the hitbox it is
        // meant to be showing.
        buster:{ name:'CHEST BLAST', cool:55, melee:true, st:16, ac:8, rc:26,
                 dmg:18, base:10, scale:0.18, ang:26, box:[26,-16,140,44], anim:'chestblast',
                 arcfx:{ frames:['grbeam'], sc:1.0, step:5 } } },
      { id:'blue', name:'BLUE KEY', col:'#2a6fe0', icon:'grkeyblue', cast:'castblue',
        shot:{ sprite:'grwave', frames:['grwave','grwave2'], fstep:3, sc:1.1,
               dmg:4, base:3, scale:0.05, ang:24,
               pv:14, plife:60, gravity:0, spawnAt:0, pierce:true },
        // COMMAND GRAB. `grab` means the shield does not answer it: the claw closes
        // through the block, pops it, and drags them to point blank before the crush
        // lands. That is what the key buys -- an answer to someone who simply turtles
        // against the other four modes, all of which a shield eats.
        // Paid for in frame data: 14 startup and 28 recovery is the longest commitment
        // in the kit, so whiffing it is a full punish on top of the burned key.
        buster:{ name:'COMBAT CLAW', cool:55, melee:true, grab:true, pull:46, shieldPop:26,
                 st:14, ac:6, rc:28,
                 dmg:22, base:12, scale:0.20, ang:48, box:[34,-18,72,50], anim:'combatclaw',
                 arcfx:{ frames:['grwave2'], sc:1.0, step:4 } } },
      { id:'green', name:'GREEN KEY', col:'#30c050', icon:'grkeygreen', cast:'castkeys',
        shot:{ sprite:'grbolt', frames:['grbolt','grbolt2'], fstep:3, sc:1.0,
               dmg:6, base:4, scale:0.07, ang:16,
               pv:16, plife:70, gravity:0, spawnAt:0, pierce:true },
        // GATLING is a gun, so it fires bullets. It used to be a melee box with
        // `rehit`, which read as an invisible sweep rather than gunfire -- the barrel
        // spray was the only thing on screen. `grbullet` is one tracer round cut out
        // of that same spray art, and `volley` walks it out one every three frames
        // across the whole 32f active window. No `box`: every point of damage now
        // comes from a round that is actually drawn.
        // NO arcfx. `grspray` is the sheet's storyboard of the WHOLE hail -- roughly
        // fourteen tracers scattered over 439x42 -- not a muzzle effect. Hung on the
        // move as an overlay it drew ~480px wide centred on the fighter and held for
        // all 32 active frames, which reads as one static frame pasted over him rather
        // than gunfire, and it duplicated the rounds that were already in the air.
        // The hail IS the volley below; `grbullet` is one tracer cut out of that same
        // strip, and spawnProjectile already flashes the barrel on every round.
        buster:{ name:'GATLING', cool:60, st:12, ac:32, rc:24, anim:'gatling',
                 sprite:'grbullet', sc:1.0,
                 proj:{ sprite:'grbullet', sc:1.0, dmg:2.5, base:1.5, scale:0.02,
                        ang:14, pv:17, plife:44, gravity:0 },
                 // one round every 3rd frame, fanned so it reads as spray rather than a
                 // single laser line -- the sheet scatters its tracers over ~3 rows.
                 // gravity is 0, so vy0 is a constant drift: +-1.2 is about +-50px over
                 // a round's 44-frame life, which stays on the same plane as the target.
                 volley:[ { f:0,  vy0:-1.1 }, { f:3,  vy0: 0.5 }, { f:6,  vy0:-0.3 },
                          { f:9,  vy0: 1.2 }, { f:12, vy0:-1.2 }, { f:15, vy0: 0.2 },
                          { f:18, vy0:-0.7 }, { f:21, vy0: 0.9 }, { f:24, vy0:-0.2 },
                          { f:27, vy0: 0.7 }, { f:30, vy0:-1.0 } ] } },
      { id:'yellow', name:'YELLOW KEY', col:'#f0c020', icon:'grkeyyellow', cast:'castkeys',
        // a thrown blade has no second drawn frame, so it spins instead -- `spin` is
        // an existing projectile flag, not new engine work
        shot:{ sprite:'grdart', sc:1.0, dmg:7, base:5, scale:0.08, ang:20,
               pv:12, plife:90, gravity:0.12, spawnAt:0, spin:true },
        // BOOMERANG. The brief calls this a thrown sword that RETURNS, and the engine
        // already has that primitive -- `role:'ret'` + `retAt`, which BoukenRed's
        // javelin, ShinkenRed and DekaRed all throw. Writing a second `boomerang` flag
        // would have been an alias for it, so this uses the real one.
        // Throws the blade drawn on the sheet (`grdart`); `grblade` is a 35x6 sliver
        // that reads as a scratch at speed. Three knives fanned out, each turning at a
        // different range so the return pass arrives staggered rather than as one wall.
        // `hitIds` is cleared on the turn, so a knife that missed going out gets a
        // second chance coming home -- and one that CONNECTED is already spent.
        // gravity 0: a blade that has to arc AND home reads as neither. Damage is per
        // knife, so catching all three going out and back is a read, not the default.
        buster:{ name:'BLADE LAUNCH', cool:50, st:14, ac:6, rc:24, anim:'bladelaunch',
                 sprite:'grdart', sc:1.4,
                 proj:{ sprite:'grdart', sc:1.4, dmg:8, base:6, scale:0.10, ang:32,
                        pv:13, plife:110, gravity:0, spawnAt:0, spin:true, role:'ret' },
                 // vy0 does not decay at gravity 0, so the fan is kept tight -- these
                 // are +-26px of drift over the outbound leg, not an arc.
                 salvo:[ { pv:14, vy0:-1.6, retAt:30 },   // high and long, turns last
                         { pv:13, vy0: 0.0, retAt:24 },   // flat, mid
                         { pv:11, vy0: 1.6, retAt:18 } ] } },   // low, turns first
      { id:'pink', name:'PINK KEY', col:'#f070b0', icon:'grkeysilver', cast:'castkeys',
        // the slow bloom swells as it drifts; `grow` is the same flag GozyuWolf's
        // howl uses, and it is the only shot with no second frame drawn for it
        shot:{ sprite:'grbloom', sc:1.3, dmg:9, base:7, scale:0.11, ang:34,
               pv:5, plife:130, gravity:0, spawnAt:0, grow:0.006 },
        // SPLASH. A mortar that only hurt the body it happened to clip was a mortar in
        // name only -- the whole point of indirect fire is that it threatens the GROUND.
        // `splash: 62` detonates the shell where it is spent (on a body, on the deck
        // after its last bounce, or at end of life) and hits everyone inside the radius
        // who was not already hit directly. The blast is deliberately weaker than a
        // direct hit and launches near-vertically, so it repositions rather than kills.
        // `grmortar` is the whole storyboard for this move -- muzzle flash, shell,
        // explosion, shell -- so firing it as the projectile threw a 186px strip of
        // artwork across the stage. `grshell` is just the shell out of that strip.
        // Three shells lobbed short/mid/long, each bouncing once, so a volley that
        // falls short still leaves live ground behind it. Damage is per shell.
        buster:{ name:'MORTAR', cool:55, st:18, ac:6, rc:26, anim:'mortar',
                 sprite:'grshell', sc:1.3,
                 arcfx:{ frames:['grblast'], sc:1.2, step:4 },
                 proj:{ sprite:'grshell', sc:1.3, dmg:9, base:7, scale:0.11, ang:66,
                        pv:9, plife:120, gravity:0.32, spawnAt:0, spin:true, bounces:1,
                        splash:62, splashDmg:5, splashBase:5, splashAng:78 },
                 // Arcs measured against gravity 0.32: flight time is 2*|vy0|/g, so
                 // range is pv*that. The first pass lobbed everything 340-450px and
                 // the whole salvo sailed clean over anyone standing at mid range.
                 salvo:[ { pv:4.5, vy0:-4.5 },     // ~125px, drops just in front
                         { pv:6.5, vy0:-5.5 },     // ~225px
                         { pv:8.5, vy0:-6.5 } ] } },  // ~345px
    ],
    // GOKAI CHANGE -- X-Neutral. Always available, takes the live key's shot and colour.
    neutral:{ name:'GOKAI CHANGE', cool:50, st:10, ac:5, rc:14, anim:'castneutral' },
    // SABER HOOK -- v1 ships as a plain stunning line. Go-Red's `mech:'tether'` already
    // does reel-in and pull-to-target, but it sits behind a `p.c.mech === 'tether'` check
    // and needs extracting into a shared helper first (brief item 12).
    // `grhook` is the whole 400px cell -- GokaiRed, 350px of chain, and the tip. Fired
    // as the projectile it threw a copy of the character across the screen. The rowmap
    // already warned it is a tiling asset and not a sprite; `grhooktip` is the trident
    // head cut off the end of it, which is the part that actually travels.
    side: { name:'SABER HOOK', cool:130, st:11, ac:5, rc:16, anim:'saberhook',
            sprite:'grhooktip', sc:1.1,
            proj:{ sprite:'grhooktip', sc:1.1, dmg:6, base:2.5, scale:0.04, ang:70,
                   pv:17, plife:36, gravity:0, spawnAt:0, stuns:40 } },
    // GOKAI JET -- free, always available, never burns a key. His recovery.
    upspec: { name:'GOKAI JET', cool:80, st:7, ac:16, rc:11, anim:'gokaijet',
              dmg:9, base:7, scale:0.10, ang:84, box:[-8,-34,74,76], around:true },
    // FIRE GALLEON BUSTER -- gated on GRAND_NEED banked Grand Power. Replaces the X-Down
    // buster while armed, consumes all of it, and does NOT burn a key.
    // FIRE GALLEON BUSTER -- the rowmap says it plainly: "the Rising Strike IS the
    // ship". So the Galleon is the attack and has to leave him. It used to be a melee
    // box with the ship painted over it as an arcfx, which is why it read as an odd
    // overlay and nothing appeared to be fired. It now launches as a real projectile
    // that pierces the whole stage; the ship forms in his hands over the 20f windup
    // (startAttack builds the summon from `sprite`) and is thrown on the active frame.
    // noSummon: row 20's frames already show him shouldering the assembled buster, so
    // the ship does not also need to hover in his hands for the 20-frame wind-up. It
    // appears when it LAUNCHES.
    finish: { name:'FIRE GALLEON BUSTER', cool:900, st:20, ac:10, rc:34, anim:'grfinish',
              sprite:'grgalleon', sc:0.55, noSummon:true,
              proj:{ sprite:'grgalleon', sc:0.55, dmg:40, base:26, scale:0.42, ang:44,
                     pv:14, plife:110, gravity:0, spawnAt:0, pierce:true } },
    special:  { name:'GOKAI CHANGE', cool:50 },
    special2: { name:'GALLEON BUSTER', cool:70, melee:true },
    recovery:{ dmg:9, base:7, scale:0.10, ang:84, vy:-15.5, vx:2.6, sprite:'gokaijet' },
  },
  // ---- ToQ 1gou (Right Suzuki) : IMAGINATION ----
  // He is a dirkit fighter whose whole kit is re-coloured by the Norikae Transfer. The
  // five colours are data (TOQ_COLOURS) rather than five branches: R-SHIFT+direction
  // picks one, and X-Neutral fires that colour's Renketsu Bazooka round. Everything else
  // -- the rail slide, the vault, the crossing gate -- is colour-independent, which is
  // what keeps the transfer a real choice rather than a strictly-better button.
  toq1gou: {
    name: 'ToQ 1GOU', title: 'Imagination',
    speed: 5.1, jump: -13.4, weight: 0.97, airjumps: 1,
    mech: 'imagination', dirkit: true,
    pal: { main:'#e60012', dark:'#7d0a10', trim:'#f2f2f2', visor:'#141418', fx:'#ff5a3c', crest:'star' },
    alt: { main:'#0068b7', dark:'#06315c', trim:'#f2f2f2', visor:'#101018', fx:'#4aa8ff', crest:'star' },
    light: { st:3, ac:3, rc:5, dmg:3, base:2.8, scale:0.04, ang:26, box:[34,-8,50,32], anim:'light1' },
    // RAILSLASHER SWEEP -> STEP KICK -> CRESCENT SLASH. Fast, and the third stage is the
    // one worth landing -- it is also where the Imagination bonus is largest.
    combo: [
      { st:3, ac:3, rc:5,  dmg:3,   base:2.8, scale:0.04, ang:26, box:[34,-8,50,32],  anim:'light1', chain:18 },
      { st:3, ac:4, rc:6,  dmg:3.6, base:3,   scale:0.05, ang:30, box:[36,-10,54,36], anim:'light2', chain:18, lunge:2 },
      { st:5, ac:5, rc:12, dmg:7,   base:6.5, scale:0.12, ang:44, box:[40,-14,66,46], anim:'light3', lunge:3 },
    ],
    heavy:     { st:11, ac:5, rc:16, dmg:9,  base:6.5, scale:0.12, ang:38, box:[44,-12,68,46], anim:'heavy' },
    uptilt:    { st:8,  ac:5, rc:14, dmg:8,  base:6,   scale:0.11, ang:84, box:[8,-58,54,68],  anim:'upsmash' },
    crouchatk: { st:4,  ac:4, rc:9,  dmg:5,  base:4.5, scale:0.07, ang:16, box:[36,-2,70,24],  anim:'crouchatk' },
    airs: {
      n:{ st:4, ac:6, rc:8,  dmg:6.5, base:5, scale:0.08, ang:45,  box:[26,-14,58,48], anim:'nair' },
      f:{ st:6, ac:5, rc:10, dmg:9,   base:7, scale:0.11, ang:38,  box:[38,-14,66,48], anim:'fair' },
      b:{ st:5, ac:5, rc:9,  dmg:8.5, base:7, scale:0.10, ang:40,  box:[-32,-12,56,42], anim:'bair' },
      u:{ st:5, ac:6, rc:9,  dmg:8,   base:6, scale:0.10, ang:82,  box:[6,-48,56,56],  anim:'uair' },
      // DIVE STAB: the tip meteors, which is what the sheet's downward plunge draws
      d:{ st:8, ac:7, rc:13, dmg:11,  base:7, scale:0.12, ang:-74, box:[12,10,52,58],  anim:'dair' },
    },
    // X-Neutral. The def here is the RED round; dirSpecialCore swaps in the loaded
    // colour's round through toqNeutral(). Name and cooldown are shared.
    neutral: { name:'RENKETSU BAZOOKA', cool:52, st:10, ac:5, rc:15, anim:'castred',
               sprite:'toqshotred', sc:1.0 },
    // RAIL SLIDE (Chuh-Chuh!) -- he lays track and RIDES it, so this is a committed
    // charge across the stage rather than a step-in swing. SUPER ARMOUR the whole way
    // (`armor`, the same flag the Iron Wall uses) so a jab cannot stop the train, and
    // `rehit` re-arms the box every 6 frames so he ploughs through everyone standing on
    // the line instead of stopping at the first. Launches near-vertically, per the
    // guide, so a connect sets up the juggle. Works airborne as a flat air-dash.
    side:   { name:'RAIL SLIDE', cool:96, melee:true, st:8, ac:24, rc:18,
              dmg:8, base:9, scale:0.13, ang:82, box:[30,-8,74,46], anim:'railslide',
              armor:true, rehit:6, slide:15, slideAir:13,
              arcfx:{ frames:['toqrail'], sc:1.0, step:4 }, railslide:true },
    // RED RESSHA VAULT -- free recovery. The engine underfoot is a real solid the
    // opponent can be knocked off, spawned by toqVault().
    upspec: { name:'RED RESSHA VAULT', cool:82, st:7, ac:16, rc:12,
              dmg:10, base:8, scale:0.11, ang:80, box:[-6,-30,72,72], around:true,
              anim:'resshavault', ressha:true },
    // STOP-SIGNAL GUARD -- reuses the engine's reflect primitive (MagiRed's mirror).
    // 20 active frames, and a melee attacker who runs into the gate is dizzied.
    downspec:{ name:'STOP-SIGNAL GUARD', cool:88, melee:true, reflect:20,
               st:5, rc:20, anim:'crossgate', gate:true },
    // HYPER LAST TRAIN CRASH -- Z+X at 50% Imagination. Spends the whole gauge, installs
    // the gold armour for TOQ_HYPER_DUR, and steamrolls the stage with the express.
    finish: { name:'HYPER LAST TRAIN CRASH', cool:900, st:20, ac:10, rc:32, anim:'lasttrain',
              sprite:'toqhyper', sc:0.6,
              proj:{ sprite:'toqhyper', sc:0.6, dmg:38, base:25, scale:0.40, ang:42,
                     pv:15, plife:120, gravity:0, spawnAt:0, pierce:true } },
    special:  { name:'RENKETSU BAZOOKA', cool:52 },
    special2: { name:'STOP-SIGNAL GUARD', cool:88, melee:true },
    recovery: { dmg:10, base:8, scale:0.11, ang:80, vy:-15, vx:2.8, sprite:'toqressha' },
  },
  // GAORED (Kakeru Shishi). A triple-stance brawler-summoner. R-SHIFT + a direction
  // reconfigures him into one of three Power Animal combinations, and each one is a
  // different fighter: different passives, a different X column, and a different SHEET.
  //
  // GaoKing is the base entry and `stanceKits` carries the other two; gaoKit() merges the
  // live one over the base exactly the way zenKit() merges a Kikainoid Gear, so every
  // normal answers the active configuration without a branch at each call site. The three
  // sheets are separate atlases (browsers cap a texture at 8192px, and one stacked sheet
  // would clear that), swapped by atlasIdFor() the same way a Mojikara swaps ShinkenRed's.
  gaored: {
    name: 'GAORED', title: 'Beast Soul',
    speed: 5.0, jump: -13.4, weight: 1.02, airjumps: 1,
    mech: 'poweranimal', dirkit: true,
    pal: { main:'#d81c22', dark:'#7a0c12', trim:'#f0f0f0', visor:'#141822', fx:'#ff8020', crest:'star' },
    alt: { main:'#1d7a3a', dark:'#0d3d1e', trim:'#f0f0f0', visor:'#101820', fx:'#40e070', crest:'star' },
    light: { st:3, ac:3, rc:5, dmg:3, base:2.8, scale:0.04, ang:26, box:[34,-8,50,32], anim:'light1' },
    // CLAW SLASH -> CROSS CLAW -> LION FANG. GaoKing's normals have minimal recovery, per
    // the guide -- rc 5/6/11 against the roster's 5/6/12 -- which is what makes the juggle
    // off the third stage his own rather than everybody's.
    combo: [
      { st:3, ac:3, rc:5,  dmg:3,   base:2.8, scale:0.04, ang:26, box:[34,-8,50,32],  anim:'light1', chain:18 },
      { st:3, ac:4, rc:6,  dmg:3.6, base:3,   scale:0.05, ang:30, box:[36,-10,54,36], anim:'light2', chain:18, lunge:2 },
      { st:5, ac:5, rc:11, dmg:7,   base:6.4, scale:0.12, ang:48, box:[40,-14,66,46], anim:'light3', lunge:3 },
    ],
    heavy:     { st:11, ac:5, rc:16, dmg:9,   base:6.5, scale:0.12, ang:38, box:[44,-12,68,46], anim:'heavy' },
    dashatk:   { st:6,  ac:6, rc:14, dmg:7.5, base:5.5, scale:0.10, ang:22, box:[40,-4,72,30],  anim:'dashatk' },
    crouchatk: { st:4,  ac:4, rc:9,  dmg:5,   base:4.5, scale:0.07, ang:16, box:[36,-2,70,24],  anim:'crouchatk' },
    airs: {
      n:{ st:4, ac:6, rc:8,  dmg:6.5, base:5, scale:0.08, ang:45,  box:[26,-14,58,48], anim:'nair' },
      f:{ st:6, ac:5, rc:10, dmg:9,   base:7, scale:0.11, ang:38,  box:[38,-14,66,48], anim:'fair' },
      b:{ st:5, ac:5, rc:9,  dmg:8.5, base:7, scale:0.10, ang:40,  box:[-32,-12,56,42], anim:'bair' },
      u:{ st:5, ac:6, rc:9,  dmg:8,   base:6, scale:0.10, ang:82,  box:[6,-48,56,56],  anim:'uair' },
      d:{ st:8, ac:7, rc:13, dmg:11,  base:7, scale:0.12, ang:-74, box:[12,10,52,58],  anim:'dair' },
    },
    // X-Neutral, GaoKing. GAOLION FIRE-DASH -- the spirit wraps him and he lunges half the
    // screen. `burn` is the engine's existing damage-over-time rider (ToQ's red round), so
    // the 2 seconds the guide asks for cost no new plumbing.
    neutral: { name:'GAOLION FIRE-DASH', cool:78, melee:true, st:9, ac:10, rc:20,
               dmg:12, base:9, scale:0.13, ang:34, box:[42,-12,80,48], anim:'gaolion',
               lunge:12, burn:120, burnDps:2,
               arcfx:{ frames:['gaolion2', 'gaolion'], sc:0.9, step:4 } },
    // X-Side. GAOEAGLE FEATHER PIERCE -- three golden feathers on one trigger. `salvo`
    // gives each its own angle, which is what makes it a fan rather than a gatling.
    side:   { name:'GAOEAGLE FEATHER PIERCE', cool:64, st:8, ac:6, rc:16, anim:'gaoeagle',
              sprite:'gaoeagle', sc:0.7,
              proj:{ sprite:'gaoeagle', frames:['gaoeagle','gaoeagle2'], fstep:3,
                     sc:0.7, dmg:4, base:3, scale:0.04, ang:24,
                     pv:15, plife:80, gravity:0, spawnAt:0, shieldMul:1.4 },
              salvo:[{ vy0:-2.2 }, {}, { vy0:2.2 }] },
    // X-Up. GAOSHARK SPIRAL -- his recovery. `rehit` re-arms the box every 4 frames so the
    // water vortex drags everyone it passes up with him instead of stopping at the first.
    upspec: { name:'GAOSHARK SPIRAL', cool:80, st:6, ac:16, rc:12,
              dmg:4, base:5, scale:0.06, ang:84, box:[-8,-34,72,78], around:true,
              rehit:4, fin:{ dmg:8, base:10, ang:86 }, anim:'gaoshark',
              arcfx:{ frames:['gaoshark2', 'gaosharkfoam'], sc:0.9, step:4 } },
    // X-Down. GAOBISON / GAOTIGER PARRY -- a 20-frame brace on the engine's shared absorb
    // window (the one Secchan Alert runs on). A catch summons GaoTiger behind them.
    downspec:{ name:'GAOBISON / GAOTIGER PARRY', cool:88, melee:true,
               secchan:GAO_PARRY_WINDOW, st:5, rc:20, anim:'gaotiger', gaoparry:true },
    // Z+X at a full Beast Soul. GAOKING -- ANIMAL HEART: the spectral GaoKing forms behind
    // him and fires the chest beam. Installs the Beast Awakening for 7 seconds afterwards.
    finish: { name:'GAOKING \u2014 ANIMAL HEART', cool:900, st:20, ac:10, rc:32, anim:'gattai',
              sprite:'gaoemblem', sc:0.8,
              proj:{ sprite:'gaolionbig', frames:['gaolionbig'], sc:0.75, dmg:46, base:26,
                     scale:0.42, ang:40, pv:16, plife:120, gravity:0, spawnAt:0, pierce:true } },
    special:  { name:'GAOLION FIRE-DASH', cool:78 },
    special2: { name:'GAOBISON / GAOTIGER PARRY', cool:88, melee:true },
    recovery: { dmg:8, base:7, scale:0.10, ang:82, vy:-15, vx:2.8, sprite:'gaofalcon' },

    // ---- the two reconfigurations ----
    // Each entry is merged over the base def by gaoKit(), so anything a configuration does
    // not redraw keeps GaoKing's animation and GaoKing's numbers. Every `anim` named here
    // has to exist on THAT configuration's sheet, because the atlas swaps with it.
    stanceKits: {
      // GAOMUSCLE. Gorilla gauntlets: slower, heavier, +20% raw damage on normals and
      // Super Armour on the heavies, which the guide states outright.
      muscle: {
        combo: [
          { st:4, ac:3, rc:6,  dmg:3.6, base:3.2, scale:0.05, ang:24, box:[36,-8,54,34],  anim:'light1', chain:16, shieldMul:1.3 },
          { st:4, ac:4, rc:7,  dmg:4.3, base:3.5, scale:0.05, ang:28, box:[38,-10,58,38], anim:'light2', chain:16, lunge:2, shieldMul:1.3 },
          { st:6, ac:5, rc:13, dmg:8.4, base:7.2, scale:0.13, ang:42, box:[44,-14,70,48], anim:'light3', lunge:3, shieldMul:1.3 },
        ],
        heavy:   { st:13, ac:5, rc:18, dmg:11,  base:7.4, scale:0.14, ang:36, box:[48,-12,78,48], anim:'heavy',   armor:true },
        uptilt:  { st:10, ac:6, rc:16, dmg:10,  base:7.2, scale:0.13, ang:84, box:[8,-62,58,74],  anim:'upsmash', armor:true },
        dashatk: { st:8,  ac:6, rc:16, dmg:9,   base:6.2, scale:0.11, ang:22, box:[44,-4,80,32],  anim:'dashatk', armor:true },
        // NEUTRAL-X: the three-punch combo ends in a roaring gorilla head, thrown flat.
        neutral: { name:'MUSCLE BOMBER', cool:82, st:12, ac:6, rc:20, anim:'musclebomber',
                   sprite:'gaogorillahead', sc:0.7,
                   proj:{ sprite:'gaogorillahead', frames:['gaogorillahead','gaogorillahead2'],
                          fstep:3, sc:0.75, dmg:14, base:10, scale:0.14, ang:32,
                          pv:12, plife:90, gravity:0, spawnAt:0, hitstunAdd:10 } },
        // SIDE-X: dual bear fists, one burning and one freezing. Both riders land at once,
        // which is the whole point of the move -- `burn` ticks and `slow` sticks.
        side:    { name:'BEAR CHARGE', cool:96, melee:true, st:10, ac:10, rc:22, armor:true,
                   dmg:13, base:10, scale:0.14, ang:34, box:[42,-12,76,48], anim:'bearcharge',
                   lunge:11, burn:110, burnDps:2, slow:70,
                   arcfx:{ frames:['gaobearfire', 'gaobearice'], sc:0.85, step:4 } },
        // UP-X: the rhino-shin bicycle kick, with GaoMajiro bowling out of it. Shield-break
        // is what the guide asks of it, so `shieldMul` carries the weight rather than damage.
        upspec:  { name:'RHINO BICYCLE KICK', cool:86, st:7, ac:16, rc:14,
                   dmg:11, base:8, scale:0.11, ang:80, box:[-6,-32,74,76], around:true,
                   anim:'rhinokick', shieldMul:2.4,
                   arcfx:{ frames:['gaomajiro', 'gaomajiro2', 'gaomajiro3'], sc:0.8, step:4 } },
        // DOWN-X: the dive-bomb. `bury` is the engine's existing hold-in-place primitive
        // (the Pick Hammer's), which is exactly the rock-geyser the guide describes.
        downspec:{ name:'GAOMUSCLE IMPACT', cool:92, melee:true, st:14, ac:8, rc:22,
                   dmg:14, base:6, scale:0.08, ang:72, box:[30,-6,88,50], anim:'muscleimpact',
                   shieldMul:1.6, bury:true,
                   arcfx:{ frames:['gaorubble', 'gaogeyser', 'gaogeyser2'], sc:0.85, step:5 } },
        // Z+X: the wind-up soccer kick that launches GaoMajiro as a flaming ball.
        finish:  { name:'STRONG-SHACK RHINO SHOT', cool:900, st:22, ac:10, rc:34,
                   anim:'musclefinish', sprite:'gaorhino', sc:0.8,
                   proj:{ sprite:'gaomajiro', frames:['gaomajiro','gaomajiro2','gaomajiro3'],
                          fstep:2, sc:0.9, dmg:48, base:28, scale:0.44, ang:42,
                          pv:15, plife:120, gravity:0, spawnAt:0, pierce:true } },
        special:  { name:'MUSCLE BOMBER', cool:82 },
        special2: { name:'GAOMUSCLE IMPACT', cool:92, melee:true },
        recovery: { dmg:9, base:7, scale:0.10, ang:82, vy:-14, vx:2.4, sprite:'gaomajiro' },
      },
      // GAOGUARDIAN. Bronze peacock decals: +15% reach on the normals, -15% damage taken,
      // and an X column that is all zoning and absorption.
      guardian: {
        combo: [
          { st:3, ac:3, rc:6,  dmg:3.1, base:2.8, scale:0.04, ang:26, box:[39,-8,58,32],  anim:'light1', chain:18 },
          { st:3, ac:4, rc:7,  dmg:3.7, base:3,   scale:0.05, ang:30, box:[41,-10,62,36], anim:'light2', chain:18, lunge:2 },
          { st:5, ac:5, rc:12, dmg:7.2, base:6.4, scale:0.12, ang:46, box:[46,-14,76,46], anim:'light3', lunge:3 },
        ],
        heavy:    { st:11, ac:5, rc:16, dmg:9.2, base:6.6, scale:0.12, ang:38, box:[50,-12,78,46], anim:'heavy' },
        dashatk:  { st:6,  ac:6, rc:14, dmg:7.6, base:5.6, scale:0.10, ang:22, box:[46,-4,83,30], anim:'dashatk' },
        crouchatk:{ st:4,  ac:4, rc:9,  dmg:5.1, base:4.6, scale:0.07, ang:16, box:[41,-2,80,24], anim:'crouchatk' },
        // NEUTRAL-X: five bronze feather-blades in a fan. Full-screen zoning, which is why
        // each one is worth so little on its own.
        neutral: { name:'PEACOCK SHIELD-SLASH', cool:70, st:10, ac:6, rc:18, anim:'peacock',
                   sprite:'gaofeather', sc:0.9,
                   proj:{ sprite:'gaofeather', frames:['gaofeather','gaofeather2'], fstep:3,
                          sc:0.9, dmg:5, base:3.4, scale:0.045, ang:28,
                          pv:14, plife:110, gravity:0, spawnAt:0, pierce:true },
                   salvo:[{ vy0:-3.4 }, { vy0:-1.7 }, {}, { vy0:1.7 }, { vy0:3.4 }] },
        // SIDE-X: walrus tusk and sea-turtle shield. `bulldoze` is the engine's eat-shots
        // flag (the Turbo Dash's) -- the shield frame ploughing through incoming fire.
        side:    { name:'TOPPY TURTLE STRIKE', cool:92, melee:true, st:9, ac:12, rc:20,
                   dmg:11, base:9, scale:0.13, ang:32, box:[46,-12,80,48], anim:'toppyturtle',
                   lunge:10, bulldoze:true,
                   arcfx:{ frames:['gaoturtle', 'gaotornado'], sc:0.9, step:4 } },
        // UP-X: the pouch spring-leap, with KoWallaby fired out of the apex.
        upspec:  { name:'WALLABY POCKET VAULT', cool:80, st:6, ac:16, rc:12,
                   dmg:10, base:8, scale:0.11, ang:82, box:[-8,-34,74,80], around:true,
                   anim:'wallabyvault',
                   arcfx:{ frames:['gaojoey', 'gaowallabykick'], sc:0.9, step:5 } },
        // DOWN-X: the feather dome, on the same shared absorb window as GaoKing's parry.
        // A catch blinds rather than counters -- see gaoParryCatch().
        downspec:{ name:'GUARDIAN BARRIER', cool:86, melee:true, secchan:GAO_PARRY_WINDOW,
                   st:4, rc:18, anim:'guardianbarrier', gaoparry:true, gaobarrier:true },
        // Z+X: GaoGuardian itself blasts the lane.
        finish:  { name:'GAOGUARDIAN \u2014 DIVINE BEAM', cool:900, st:20, ac:10, rc:32,
                   anim:'guardianfinish', sprite:'gaobeam', sc:0.8,
                   proj:{ sprite:'gaobeam2', frames:['gaobeam','gaobeam2'], fstep:2,
                          sc:1.4, dmg:45, base:25, scale:0.40, ang:38,
                          pv:17, plife:130, gravity:0, spawnAt:0, pierce:true } },
        special:  { name:'PEACOCK SHIELD-SLASH', cool:70 },
        special2: { name:'GUARDIAN BARRIER', cool:86, melee:true },
        recovery: { dmg:8, base:7, scale:0.10, ang:82, vy:-15, vx:2.8, sprite:'gaojoey' },
      },
    },
  },
  // ABARED (Ryoga Hakua). A masochistic brawler: the Dino Guts gauge charges off damage
  // TAKEN and off chip that leaks through his own guard, never off damage dealt, and at
  // half a gauge it erupts into Abare Mode for six seconds. Base form is the spacing
  // game -- the extendable Tyranno Rod and the AbaLaser sidearm. Abare Mode is the
  // opposite: feral claws, +15% speed and damage, and a run cycle that hurts to touch.
  //
  // The Abare kit lives in `stanceKits.abare` and abaKit() merges it over the base entry
  // exactly the way gaoKit() merges a Power Animal configuration, so every normal answers
  // the live stance without a branch at each call site. Every `anim` named under it has
  // to exist on the ABARE sheet, because the atlas swaps with the stance.
  abared: {
    name: 'ABARED', title: 'Dino Guts',
    speed: 4.9, jump: -13.2, weight: 1.04, airjumps: 1,
    mech: 'dinoguts', dirkit: true,
    pal: { main:'#e03028', dark:'#7c0f12', trim:'#f4f4f4', visor:'#141820', fx:'#ff8030', crest:'star' },
    alt: { main:'#2a52c8', dark:'#101f5e', trim:'#f4f4f4', visor:'#101820', fx:'#60a8ff', crest:'star' },
    light: { st:3, ac:3, rc:5, dmg:3, base:2.8, scale:0.04, ang:26, box:[34,-8,50,32], anim:'light1' },
    // TYRANNO ROD JAB -> BACKHAND -> RISING KICK. Ordinary roster numbers: his gauge, not
    // his normals, is what makes him worth playing.
    combo: [
      { st:3, ac:3, rc:5,  dmg:3,   base:2.8, scale:0.04, ang:26, box:[34,-8,50,32],  anim:'light1', chain:18 },
      { st:3, ac:4, rc:6,  dmg:3.5, base:3,   scale:0.05, ang:30, box:[36,-10,54,36], anim:'light2', chain:18, lunge:2 },
      { st:5, ac:5, rc:12, dmg:6.8, base:6.2, scale:0.12, ang:50, box:[40,-14,64,46], anim:'light3', lunge:3 },
    ],
    // The rod is a pole: every rod-swinging normal reaches further than the roster's.
    heavy:     { st:11, ac:5, rc:16, dmg:9,   base:6.4, scale:0.12, ang:38, box:[52,-12,78,46], anim:'heavy' },
    uptilt:    { st:9,  ac:6, rc:15, dmg:8.5, base:6.8, scale:0.12, ang:84, box:[6,-58,54,70], anim:'uptilt' },
    dashatk:   { st:6,  ac:6, rc:14, dmg:7.5, base:5.5, scale:0.10, ang:22, box:[46,-4,78,30], anim:'dashatk' },
    crouchatk: { st:4,  ac:4, rc:9,  dmg:5,   base:4.5, scale:0.07, ang:16, box:[38,-2,74,24], anim:'crouchatk' },
    airs: {
      n:{ st:4, ac:6, rc:8,  dmg:6.5, base:5, scale:0.08, ang:45,  box:[26,-14,58,48], anim:'nair' },
      f:{ st:6, ac:5, rc:10, dmg:8.5, base:7, scale:0.11, ang:38,  box:[40,-14,70,48], anim:'fair' },
      b:{ st:5, ac:5, rc:9,  dmg:8,   base:7, scale:0.10, ang:40,  box:[-34,-12,58,42], anim:'bair' },
      u:{ st:5, ac:6, rc:9,  dmg:8,   base:6, scale:0.10, ang:82,  box:[6,-50,56,58],  anim:'uair' },
      d:{ st:8, ac:7, rc:13, dmg:10.5,base:7, scale:0.12, ang:-74, box:[12,10,52,58],  anim:'dair' },
    },
    // X-Neutral, base. ABALASER SPIRE -- the guide's 6-damage horizontal plasma bolt.
    neutral: { name:'ABALASER SPIRE', cool:52, st:7, ac:5, rc:14, anim:'abalaser',
               sprite:'abashot', sc:0.8,
               proj:{ sprite:'abashot', frames:['abashot','abashot2'], fstep:3, sc:0.8,
                      dmg:6, base:4, scale:0.05, ang:20,
                      pv:17, plife:90, gravity:0, spawnAt:0 } },
    // X-Side, base. TYRANNO ROD SWEEP -- 8 damage that trips. A trip in this engine is a
    // near-flat angle with almost no base knockback: they go down at his feet rather than
    // away, which is what makes the sweep a starter instead of a spacing tool.
    side:   { name:'TYRANNO ROD SWEEP', cool:60, melee:true, st:8, ac:7, rc:18,
              dmg:8, base:3.2, scale:0.05, ang:6, box:[44,14,96,26], anim:'rodsweep',
              lunge:5, hitstunAdd:14,
              arcfx:{ frames:['abawhirl', 'abawhirl2'], sc:0.8, step:4 } },
    // X-Up, base. PTERA WING LIFT -- his recovery, off the sheet's own wings. (The guide
    // calls this a "Tyranno Tail Vault"; the delivered art draws ptera wings, and the art
    // is what ships.)
    upspec: { name:'PTERA WING LIFT', cool:74, st:6, ac:14, rc:12,
              dmg:7, base:7, scale:0.09, ang:84, box:[-6,-32,68,74], around:true,
              anim:'pteralift',
              arcfx:{ frames:['abawing2', 'abawing'], sc:0.9, step:4 } },
    // X-Down, base. ABARE BRACE CHARGE -- 30 frames of deliberately eating the next hit.
    // `abaBrace` is read by abaGuts() and by applyHit; the move itself has no hitbox,
    // which is the point of it.
    // `hold` is the cap on holding it open; the 30 is what a tap buys. Super armour for
    // the whole window comes from braceArmored(), because a brace with no armour is
    // knocked out of itself by the very hit it exists to eat.
    downspec:{ name:'ABARE BRACE CHARGE', cool:80, melee:true, st:4, rc:24,
               anim:'brace', abaBrace:true, hold:ABA_BRACE_HOLD },
    special:  { name:'ABALASER SPIRE', cool:52 },
    special2: { name:'ABARE BRACE CHARGE', cool:80, melee:true },
    recovery: { dmg:7, base:7, scale:0.09, ang:82, vy:-15, vx:2.6, sprite:'abawing' },

    stanceKits: {
      // ABARE MODE. Bone spikes, claws, +15% on both speed and damage, and the Spiked
      // Run contact box updateMech arms while he sprints.
      abare: {
        combo: [
          { st:3, ac:3, rc:5,  dmg:3.5, base:2.8, scale:0.04, ang:28, box:[32,-8,46,32],  anim:'light1', chain:16 },
          { st:3, ac:3, rc:6,  dmg:4,   base:3,   scale:0.05, ang:32, box:[34,-10,50,36], anim:'light2', chain:16, lunge:2 },
          { st:5, ac:5, rc:11, dmg:7.6, base:6.4, scale:0.13, ang:52, box:[38,-14,58,46], anim:'light3', lunge:4 },
        ],
        // Claws, not a pole: everything hits harder and reaches less far than base form.
        heavy:    { st:10, ac:5, rc:15, dmg:10,  base:6.6, scale:0.13, ang:40, box:[42,-12,62,46], anim:'heavy' },
        uptilt:   { st:8,  ac:6, rc:14, dmg:9.4, base:7,   scale:0.13, ang:86, box:[4,-58,48,70], anim:'uptilt' },
        dashatk:  { st:5,  ac:6, rc:13, dmg:8.4, base:5.8, scale:0.11, ang:24, box:[38,-4,64,30], anim:'dashatk' },
        crouchatk:{ st:4,  ac:4, rc:8,  dmg:5.6, base:4.6, scale:0.08, ang:18, box:[34,-2,62,24], anim:'crouchatk' },
        // NEUTRAL-X: ABARE SLASHING FURY. The guide's six shredding hits on one trigger --
        // `rehit` re-arms the box every 3 frames across an 18-frame active window, so the
        // 12 damage arrives as a shred rather than one big swing.
        neutral: { name:'ABARE SLASHING FURY', cool:70, melee:true, st:6, ac:18, rc:16,
                   dmg:2, base:1.6, scale:0.02, ang:30, box:[38,-12,64,44], anim:'fury',
                   lunge:9, rehit:3, fin:{ dmg:4, base:7, ang:44 },
                   arcfx:{ frames:['abaclaw', 'abaclaw2'], sc:0.85, step:3 } },
        // SIDE-X: SPIKE TACKLE. He lunges, and on contact the spectral Bakuryu
        // Tyrannosaurus jaws snap shut for the guide's 14.
        side:    { name:'SPIKE TACKLE', cool:88, melee:true, st:9, ac:10, rc:20,
                   dmg:14, base:10, scale:0.15, ang:36, box:[44,-12,78,48], anim:'tackle',
                   lunge:12, hitstunAdd:8,
                   arcfx:{ frames:['abajaw','abajaw2','abajaw3','abajaw4'], sc:0.95, step:3 } },
        // UP-X: ABARE CYCLONE LAUNCH. Same recovery slot as the wing lift, drawn as the
        // red spiral, and it drags on the way up -- `rehit` is what makes it a cyclone.
        upspec:  { name:'ABARE CYCLONE LAUNCH', cool:76, st:5, ac:16, rc:11,
                   dmg:4, base:5, scale:0.06, ang:86, box:[-8,-34,72,78], around:true,
                   rehit:4, fin:{ dmg:7, base:9.5, ang:86 }, anim:'cyclone',
                   arcfx:{ frames:['abaptera2', 'abaptera3'], sc:0.9, step:4 } },
        // DOWN-X: SPIKE BURST. The suit spikes come off radially -- 12 damage all round,
        // which is his answer to being surrounded and the only reversal in the kit.
        downspec:{ name:'SPIKE BURST', cool:84, melee:true, st:7, ac:6, rc:20,
                   dmg:12, base:9, scale:0.13, ang:62, box:[-44,-46,88,86], around:true,
                   anim:'spikeburst',
                   arcfx:{ frames:['abaspike','abaspike2','abaspike3'], sc:0.9, step:3 } },
        special:  { name:'ABARE SLASHING FURY', cool:70, melee:true },
        special2: { name:'SPIKE BURST', cool:84, melee:true },
        recovery: { dmg:8, base:7, scale:0.10, ang:84, vy:-15, vx:2.8, sprite:'abaptera' },
      },
    },
  },
  // RYUSOULRED (Koh). The v3 sheets' Koh: a stance-switching duelist who slots one of
  // five Dino Souls into the Ryusoul Ken with R-SHIFT + a direction, and who can spend a
  // full Knight Gauge on six seconds of gold Max Form armour.
  //
  // He is a SEPARATE fighter from `ryusoul`, not a replacement for him. That one is the
  // canon five-soul kit (Tyranno / Tricera / Ankylo / Saber / Para) built on the older
  // sheet, where SHIELD+C cycles the equipped soul and C fires it. This one is the v3
  // art's kit: the souls are passive stances rather than fired attacks, and the four X
  // inputs are re-pointed by whichever is slotted -- the shape ZenKaizer's gearKits and
  // AbaRed's stanceKits use, so `soulKits` merges the live soul over the base entry
  // rather than branching at each call site.
  ryusoulred: {
    name: 'RYUSOUL RED KOH', title: 'Dino Soul',
    speed: 4.8, jump: -13.1, weight: 1.0, airjumps: 1,
    mech: 'dinosoul', dirkit: true,
    pal: { main:'#c81f2e', dark:'#7a0f1a', trim:'#e8e8f0', visor:'#151527', fx:'#ff4030', crest:'dino' },
    alt: { main:'#1f2a6e', dark:'#0d1240', trim:'#e8e8f0', visor:'#101020', fx:'#5a8cff', crest:'dino' },
    light: { st:3, ac:3, rc:5, dmg:3.2, base:2.9, scale:0.05, ang:28, box:[36,-8,52,34], anim:'light1' },
    // KEN THRUST -> BACKHAND -> RISING CUT. A knight's sword chain: a touch longer than
    // the roster's reach, ordinary damage. The souls are what make the kit, not these.
    combo: [
      { st:3, ac:3, rc:5,  dmg:3.2, base:2.9, scale:0.05, ang:28, box:[36,-8,52,34],  anim:'light1', chain:18 },
      { st:3, ac:4, rc:6,  dmg:3.8, base:3.1, scale:0.05, ang:32, box:[38,-10,56,38], anim:'light2', chain:18, lunge:2 },
      { st:5, ac:5, rc:12, dmg:7,   base:6.3, scale:0.12, ang:46, box:[42,-14,66,46], anim:'light3', lunge:3 },
    ],
    heavy:     { st:11, ac:5, rc:16, dmg:9.4, base:6.6, scale:0.13, ang:40, box:[48,-12,74,48], anim:'heavy' },
    uptilt:    { st:8,  ac:6, rc:14, dmg:8.2, base:6.4, scale:0.12, ang:84, box:[6,-56,52,68], anim:'draw' },
    dashatk:   { st:6,  ac:6, rc:14, dmg:7.6, base:5.6, scale:0.10, ang:24, box:[44,-4,74,30], anim:'light3' },
    crouchatk: { st:4,  ac:4, rc:9,  dmg:5.2, base:4.6, scale:0.07, ang:16, box:[40,-2,76,24], anim:'crouchatk' },
    airs: {
      n:{ st:4, ac:6, rc:8,  dmg:6.8, base:5,   scale:0.08, ang:45,  box:[28,-14,60,48], anim:'nair' },
      f:{ st:6, ac:5, rc:10, dmg:8.8, base:7,   scale:0.11, ang:38,  box:[40,-14,68,48], anim:'fair' },
      b:{ st:5, ac:5, rc:9,  dmg:8.2, base:7,   scale:0.10, ang:40,  box:[-34,-12,58,42], anim:'bair' },
      u:{ st:5, ac:6, rc:9,  dmg:8,   base:6.2, scale:0.10, ang:82,  box:[6,-50,56,58],  anim:'uair' },
      d:{ st:8, ac:7, rc:13, dmg:10.6,base:7,   scale:0.12, ang:-74, box:[12,10,52,58],  anim:'dair' },
    },
    // X-NEUTRAL: TYRAMIGO BITE. The sheet's own art -- he swings, and on the active
    // frames a translucent Kishiryu Tyramigo head projects around the blade and snaps
    // shut. The guide's 14 damage and high launch, so it is the KO move of the kit.
    neutral: { name:'TYRAMIGO BITE', cool:96, melee:true, st:9, ac:7, rc:18,
               dmg:14, base:10, scale:0.16, ang:64, box:[46,-22,96,68], anim:'tyranno',
               lunge:3, hitstunAdd:6 },
    // X-SIDE, base. TRICERA LIGHTNING DRILL: a horizontal lunge wrapped in the blue
    // lightning horns. HayaSoul replaces it with the teleport-slash (see soulKits).
    side:    { name:'TRICERA LIGHTNING DRILL', cool:78, melee:true, st:8, ac:9, rc:17,
               dmg:12, base:8, scale:0.12, ang:20, box:[46,-14,96,42], anim:'tricera',
               lunge:11 },
    // X-UP: PTERAESOUL FLIGHT. Golden-and-pink wings, his recovery, and it launches
    // whoever is in the path on the way up.
    upspec:  { name:'PTERAESOUL FLIGHT', cool:80, st:7, ac:15, rc:11,
               dmg:9, base:7.5, scale:0.10, ang:84, box:[-8,-34,72,78], around:true,
               anim:'ptera' },
    // X-DOWN: KATASOUL SHIELD. 25 invulnerable frames behind the silver Archelon shell.
    // Absorbing the hit IS the move, so like the other braces it has no hitbox and does
    // not go through startAttack -- `kohParry` is what mechAction and applyHit read.
    downspec:{ name:'KATASOUL SHIELD', cool:86, melee:true, st:4, rc:22,
               anim:'parry', kohParry:KOH_PARRY_DUR },
    // legacy hooks so the shared HUD / select screen keep working
    special:  { name:'TYRAMIGO BITE', cool:96, melee:true },
    special2: { name:'KATASOUL SHIELD', cool:86, melee:true },
    recovery: { dmg:8, base:7, scale:0.10, ang:82, vy:-15, vx:2.8 },

    soulKits: {
      // TRICERASOUL. Disjointed reach rather than new moves: `reach` in the soul row
      // widens every melee box, so the kit here only re-points the side special's own
      // numbers to match the longer horns.
      tricera: {
        side: { name:'TRICERA LIGHTNING DRILL', cool:74, melee:true, st:7, ac:10, rc:16,
                dmg:13, base:8.5, scale:0.13, ang:18, box:[50,-14,108,42], anim:'tricera',
                lunge:13 },
      },
      // HAYASOUL. SIDE-X becomes the teleport-slash: he vanishes in a green wind flash,
      // leaves three fading silhouettes and strikes from the far side. `crossup` is what
      // puts him THROUGH them rather than into them.
      haya: {
        side: { name:'HAYA TELEPORT-SLASH', cool:82, melee:true, st:6, ac:8, rc:15,
                dmg:11, base:8, scale:0.12, ang:38, box:[40,-16,78,50], anim:'haya',
                lunge:17, crossup:true },
      },
      // ANKYLOSOUL. DOWN-X stops being the brace and becomes the mace: the Archelon
      // shell morphs into the heavy Ankylo head for a crushing ground slam. Hits both
      // sides, and `shieldMul` from the soul row is what makes it a shield-break.
      ankylo: {
        downspec: { name:'ANKYLO MACE SMASH', cool:92, melee:true, st:11, ac:6, rc:22,
                    dmg:16, base:10, scale:0.17, ang:58, box:[-40,-30,86,80],
                    around:true, anim:'ankylo', shieldMul:2.4 },
        special2:  { name:'ANKYLO MACE SMASH', cool:92, melee:true },
      },
      // OMOSOUL. The heavy: -15% taken and +25% weight come off the soul row, and the
      // MilNeedle spikes make the neutral special slower but heavier.
      omo: {
        neutral: { name:'OMO MILNEEDLE BITE', cool:104, melee:true, st:12, ac:7, rc:20,
                   dmg:16, base:11, scale:0.18, ang:60, box:[44,-22,92,68], anim:'tyranno',
                   lunge:2, hitstunAdd:8 },
        special: { name:'OMO MILNEEDLE BITE', cool:104, melee:true },
      },
    },
  },
  // ZENKAIZER (Kaito Goshikida). A balanced brawler whose whole kit is re-pointed by
  // whichever Kikainoid Gear is in the Geartlinger, and who can spend a full ZenKaiju
  // gauge to install the Super Zenkaizer plate armour for six seconds.
  //
  // The four gear kits live in `gearKits` and the install's in `superKit`; zenKit()
  // merges the live one over the base entry the same way BoukenRed's toolKits work, so
  // every normal answers the slotted gear without a branch at each call site.
  zenkaiser: {
    name: 'ZENKAIZER', title: 'Kikainoid Gear',
    speed: 5.0, jump: -13.5, weight: 0.98, airjumps: 1,
    mech: 'kikai_gear', dirkit: true,
    pal: { main:'#f2f2f2', dark:'#b0121c', trim:'#ffd700', visor:'#2a1e52', fx:'#ff4a4a', crest:'gear' },
    alt: { main:'#1a1a20', dark:'#5a5a64', trim:'#ffd700', visor:'#3a2a10', fx:'#ffd040', crest:'gear' },
    light: { st:3, ac:3, rc:5, dmg:3, base:2.8, scale:0.04, ang:26, box:[34,-8,50,32], anim:'light1' },
    // JAB -> HOOK -> SPINNING BACK KICK. The athletic wind-up brawling his base form is
    // built on: fast, and the third stage is the one worth landing.
    combo: [
      { st:3, ac:3, rc:5,  dmg:3,   base:2.8, scale:0.04, ang:26, box:[34,-8,50,32],  anim:'light1', chain:18 },
      { st:3, ac:4, rc:6,  dmg:3.6, base:3,   scale:0.05, ang:30, box:[36,-10,54,36], anim:'light2', chain:18, lunge:2 },
      { st:5, ac:5, rc:12, dmg:7,   base:6.4, scale:0.12, ang:44, box:[40,-14,66,46], anim:'light3', lunge:3 },
    ],
    heavy:     { st:11, ac:5, rc:16, dmg:9,   base:6.5, scale:0.12, ang:38, box:[44,-12,68,46], anim:'heavy' },
    uptilt:    { st:8,  ac:5, rc:14, dmg:8,   base:6,   scale:0.11, ang:84, box:[8,-58,54,68],  anim:'uptilt' },
    dashatk:   { st:6,  ac:6, rc:14, dmg:7.5, base:5.5, scale:0.10, ang:22, box:[40,-4,72,30],  anim:'dashatk' },
    crouchatk: { st:4,  ac:4, rc:9,  dmg:5,   base:4.5, scale:0.07, ang:16, box:[36,-2,70,24],  anim:'crouchatk' },
    airs: {
      n:{ st:4, ac:6, rc:8,  dmg:6.5, base:5, scale:0.08, ang:45,  box:[26,-14,58,48], anim:'nair' },
      f:{ st:6, ac:5, rc:10, dmg:9,   base:7, scale:0.11, ang:38,  box:[38,-14,66,48], anim:'fair' },
      b:{ st:5, ac:5, rc:9,  dmg:8.5, base:7, scale:0.10, ang:40,  box:[-32,-12,56,42], anim:'bair' },
      u:{ st:5, ac:6, rc:9,  dmg:8,   base:6, scale:0.10, ang:82,  box:[6,-48,56,56],  anim:'uair' },
      d:{ st:8, ac:7, rc:13, dmg:11,  base:7, scale:0.12, ang:-74, box:[12,10,52,58],  anim:'dair' },
    },
    // X-Neutral, base form. GEARTLINGER RAPID FIRE: three rainbow gear rounds down one
    // tight line. Low damage and knockback on purpose -- this is the spacing tool.
    neutral: { name:'GEARTLINGER RAPID FIRE', cool:54, st:9, ac:5, rc:15, anim:'geartlinger',
               // the blaster is what forms in his hands during the wind-up; the round is
               // what leaves it. `frames`/`fstep` tumble the gear as it flies -- the sheet
               // drew the round head-on and edge-on, and cycling them is the spin.
               sprite:'zengeartlinger', sc:0.7,
               proj:{ sprite:'zen_bullet', frames:['zen_bullet','zenbullet2'], fstep:3,
                      sc:0.85, dmg:3.2, base:2.4, scale:0.035, ang:18,
                      pv:15, plife:70, gravity:0, spawnAt:0 },
               volley:[0, 4, 8] },
    // X-Side, base form. CRANK TACKLE: he winds the Geartlinger handle and charges. The
    // wind-up carries `armor`, so the startup stands one hit up rather than losing to it.
    side:   { name:'CRANK TACKLE', cool:92, melee:true, st:12, ac:8, rc:20, armor:true,
              dmg:11, base:9.5, scale:0.14, ang:36, box:[40,-12,72,46], anim:'crank', lunge:9 },
    // X-Up. RAINBOW PLATFORM VAULT -- free recovery, and the rainbow he kicks off is a
    // real solid that launches anyone standing where it appears (spawnRainbow()).
    upspec: { name:'RAINBOW PLATFORM VAULT', cool:80, st:7, ac:16, rc:12,
              dmg:10, base:8, scale:0.11, ang:80, box:[-6,-30,72,72], around:true,
              anim:'vault', rainbow:true },
    // X-Down. SECCHAN ALERT -- a 20-frame brace. Absorbing a hit in the window pays out
    // as a screen-shaking squawk that dizzies the attacker; see zenSecchanCatch().
    downspec:{ name:'SECCHAN ALERT!', cool:86, melee:true, secchan:ZEN_SECCHAN_WINDOW,
               st:5, rc:20, anim:'secchan' },
    // Z+X at a full gauge. SUPER ZENKAI SUPER KICK: he spins the Tenlance, throws it
    // skyward, rocket-leaps after it and drop-kicks the hilt straight through them.
    finish: { name:'SUPER ZENKAI SUPER KICK', cool:900, st:22, ac:10, rc:32, anim:'superkick',
              sprite:'zenlance', sc:0.7,
              // the lance drills as it goes: the long throw and the short spin, alternated
              proj:{ sprite:'zenlance', frames:['zenlance','zenlance2'], fstep:3,
                     sc:0.85, dmg:40, base:26, scale:0.42, ang:44,
                     pv:16, plife:120, gravity:0, spawnAt:0, pierce:true } },
    special:  { name:'GEARTLINGER RAPID FIRE', cool:54 },
    special2: { name:'SECCHAN ALERT!', cool:86 },
    recovery: { dmg:10, base:8, scale:0.11, ang:80, vy:-15, vx:3.0, sprite:'zenbuckle' },

    // ---- the four Kikainoid Gears ----
    // Each entry is merged over the base def by zenKit(), so anything a gear does not
    // redraw keeps the base animation and the base numbers.
    gearKits: {
      // JURAN. Flame-tread overlays, heavier hits, and the sword-and-shield specials.
      juran: {
        combo: [
          { st:3, ac:3, rc:5,  dmg:3.2, base:2.8, scale:0.04, ang:26, box:[34,-8,52,32],  anim:'juranjab', chain:18 },
          { st:3, ac:4, rc:6,  dmg:3.8, base:3.1, scale:0.05, ang:30, box:[36,-10,56,36], anim:'juranjab', chain:18, lunge:2 },
          { st:5, ac:5, rc:12, dmg:7.4, base:6.6, scale:0.12, ang:44, box:[42,-14,68,46], anim:'juranheavy', lunge:3 },
        ],
        heavy: { st:11, ac:5, rc:16, dmg:9.5, base:6.8, scale:0.13, ang:38, box:[46,-12,72,46], anim:'juranheavy' },
        // NEUTRAL-X: a wide spectral crescent of fire. High block-stun is the point.
        neutral: { name:'JURAN SWORD', cool:74, melee:true, st:10, ac:7, rc:18,
                   dmg:14, base:10, scale:0.16, ang:40, box:[44,-16,86,54], anim:'juransword',
                   shieldMul:1.8, arcfx:{ frames:['zenslash', 'zenslash2'], sc:0.9, step:3 },
                   swordHit:true },
        // SIDE-X: TRUE SUPER ARMOUR on the lunge -- it eats one hit outright.
        side: { name:'JURAN SHIELD', cool:96, melee:true, st:9, ac:10, rc:20, armor:true,
                dmg:12, base:10, scale:0.14, ang:34, box:[42,-12,74,48], anim:'juranshield', lunge:10 },
      },
      // GAON. Golden claw-gauntlets: faster, multi-hit, and a pouncing command grab.
      gaon: {
        // `rehit` re-arms the hitbox every N active frames -- the engine's multi-hit
        // primitive, and what turns each swipe into the claw-gauntlet's two.
        combo: [
          { st:3, ac:4, rc:4,  dmg:1.7, base:2.2, scale:0.03, ang:24, box:[34,-8,52,32],  anim:'gaonjab', chain:20, rehit:2 },
          { st:3, ac:5, rc:5,  dmg:2.0, base:2.4, scale:0.04, ang:28, box:[36,-10,56,36], anim:'gaonjab', chain:20, lunge:2, rehit:2 },
          { st:4, ac:6, rc:10, dmg:3.4, base:2.8, scale:0.05, ang:34, box:[42,-14,68,46], anim:'gaonheavy', lunge:3,
            rehit:3, fin:{ dmg:6.2, base:5.8, ang:42 } },
        ],
        heavy: { st:10, ac:7, rc:14, dmg:4.6, base:3.2, scale:0.06, ang:30, box:[46,-12,72,46], anim:'gaonheavy',
                 rehit:3, fin:{ dmg:8.4, base:6.2, ang:36 } },
        // NEUTRAL-X: five claw swipes that shred a guard. ac 15 / rehit 3 is the five.
        neutral: { name:'GAON CLAW', cool:70, melee:true, st:7, ac:15, rc:16,
                   dmg:2.6, base:3.4, scale:0.05, ang:26, box:[42,-14,80,46], anim:'gaonclaw',
                   shieldMul:2.2, rehit:3, fin:{ dmg:5, base:7, ang:44 },
                   arcfx:{ frames:['zenclaw'], sc:0.85, step:3 } },
        // SIDE-X: the feral pounce. It pins on contact, tears twice, then flips away.
        side: { name:'GAON FANG', cool:98, melee:true, st:8, ac:9, rc:22,
                dmg:6, base:4, scale:0.06, ang:70, box:[38,-14,68,48], anim:'gaonfang',
                lunge:11, fang:true, stuns:26 },
      },
      // MAGINE. Pink glitter that leaves the victim floating, and the two magic specials.
      magine: {
        combo: [
          { st:3, ac:3, rc:5,  dmg:2.9, base:2.6, scale:0.04, ang:34, box:[34,-8,52,32],  anim:'maginejab', chain:18 },
          { st:3, ac:4, rc:6,  dmg:3.4, base:2.9, scale:0.05, ang:38, box:[36,-10,56,36], anim:'maginejab', chain:18, lunge:2 },
          { st:5, ac:5, rc:12, dmg:6.6, base:5.6, scale:0.10, ang:56, box:[40,-14,66,46], anim:'magineheavy', lunge:3 },
        ],
        heavy: { st:11, ac:5, rc:16, dmg:8.6, base:6.0, scale:0.11, ang:52, box:[44,-12,68,46], anim:'magineheavy' },
        // NEUTRAL-X: the star sigil drifts forward and homes. `wolfhome` is the engine's
        // generic homing role; the slow speed is what makes it a trap rather than a poke.
        neutral: { name:'FORTUNE SPELL', cool:76, st:12, ac:6, rc:18, anim:'fortune',
                   sprite:'zenstar', sc:0.9,
                   // the sigil breathes between its two drawn sizes while it drifts, on a
                   // slower fstep than the bullets -- it is a trap, not a tracer
                   proj:{ sprite:'zenstar', frames:['zenstar','zenstar2'], fstep:7,
                          sc:0.9, dmg:9, base:6.5, scale:0.10, ang:48,
                          pv:4.5, plife:150, gravity:0, spawnAt:0, role:'wolfhome', spin:true } },
        // DOWN-X: the cape parry. On a catch he reappears behind the attacker.
        downspec: { name:'MAGINE ILLUSION', cool:90, melee:true, secchan:ZEN_SECCHAN_WINDOW,
                    st:4, rc:18, anim:'illusion', illusion:true },
      },
      // VROON. Blue engine housings: guard-crushing weight, a burying slam, and a charge
      // that bulldozes shots out of the air.
      vroon: {
        combo: [
          { st:4, ac:3, rc:6,  dmg:3.4, base:3.0, scale:0.05, ang:24, box:[36,-8,54,34],  anim:'vroonjab', chain:16 },
          { st:4, ac:4, rc:7,  dmg:4.0, base:3.3, scale:0.05, ang:28, box:[38,-10,58,38], anim:'vroonjab', chain:16, lunge:2 },
          { st:6, ac:5, rc:13, dmg:7.8, base:7.0, scale:0.13, ang:42, box:[44,-14,70,48], anim:'vroonheavy', lunge:3 },
        ],
        heavy: { st:12, ac:5, rc:17, dmg:10, base:7.2, scale:0.14, ang:36, box:[48,-12,76,48], anim:'vroonheavy' },
        // NEUTRAL-X: leaps and slams. A grounded victim is buried -- held in place by the
        // fractured floor rather than launched, which is what sets up the follow-up.
        neutral: { name:'PICK HAMMER', cool:88, melee:true, st:14, ac:8, rc:22,
                   dmg:13, base:6, scale:0.08, ang:72, box:[30,-6,84,48], anim:'pickhammer',
                   shieldMul:1.6, bury:true, arcfx:{ frames:['zenrubble'], sc:0.8, step:5 } },
        // SIDE-X: the locomotive charge. `bulldoze` eats incoming shots, `drag` carries
        // whoever it catches along with it.
        side: { name:'VROON TURBO DASH', cool:100, melee:true, st:8, ac:16, rc:22,
                dmg:12, base:9, scale:0.13, ang:30, box:[44,-14,86,50], anim:'turbodash',
                lunge:14, bulldoze:true, drag:true,
                arcfx:{ frames:['zenvroon'], sc:0.75, step:5 } },
      },
    },

    // ---- SUPER ZENKAIZER ----
    // The install replaces every normal with the Zenkai Tenlance's disjointed sweeps and
    // hands him True Super Armour on the heavies. Merged by zenKit() ahead of the gear
    // kit, so slotting a gear while transformed does not put the fists back.
    superKit: {
      combo: [
        { st:5, ac:4, rc:7,  dmg:4.2, base:3.4, scale:0.05, ang:26, box:[46,-10,74,34],  anim:'lance1', chain:18 },
        { st:5, ac:5, rc:8,  dmg:5.0, base:3.8, scale:0.06, ang:30, box:[48,-12,80,38],  anim:'lance2', chain:18, lunge:2 },
        { st:7, ac:6, rc:14, dmg:9.5, base:7.4, scale:0.13, ang:44, box:[52,-16,92,50],  anim:'lance3', lunge:3 },
      ],
      heavy:   { st:13, ac:6, rc:18, dmg:12,  base:8.0, scale:0.14, ang:38, box:[56,-14,98,50], anim:'lanceheavy', armor:true },
      uptilt:  { st:10, ac:6, rc:16, dmg:11,  base:7.5, scale:0.13, ang:84, box:[8,-66,60,78],  anim:'lanceup',    armor:true },
      dashatk: { st:8,  ac:6, rc:16, dmg:10,  base:6.5, scale:0.11, ang:22, box:[50,-4,88,32],  anim:'lancelow',   armor:true },
      crouchatk:{ st:5, ac:5, rc:10, dmg:6.5, base:5.0, scale:0.08, ang:16, box:[46,-2,86,26],  anim:'lancelow' },
      airs: {
        n:{ st:5, ac:6, rc:9,  dmg:7.5, base:5.5, scale:0.09, ang:45,  box:[30,-14,70,48],  anim:'supernair' },
        f:{ st:7, ac:6, rc:11, dmg:10.5,base:7.5, scale:0.12, ang:38,  box:[46,-14,86,48],  anim:'superfair' },
        b:{ st:6, ac:5, rc:10, dmg:9.5, base:7.5, scale:0.11, ang:40,  box:[-40,-12,70,42], anim:'superbair' },
        u:{ st:6, ac:6, rc:10, dmg:9.5, base:6.5, scale:0.11, ang:82,  box:[6,-56,62,64],   anim:'superuair' },
        d:{ st:9, ac:7, rc:14, dmg:12.5,base:7.5, scale:0.13, ang:-74, box:[14,10,60,62],   anim:'superdair' },
      },
      // NEUTRAL-X: the green drill-missile bores straight through everyone in its lane.
      neutral: { name:'SUPER BUSTER', cool:66, st:10, ac:5, rc:16, anim:'superbuster',
                 sprite:'zendrill', sc:0.8,
                 // the drill bit turns: two frames of the same missile, cycled fast
                 proj:{ sprite:'zendrill', frames:['zendrill','zendrill2'], fstep:2,
                        sc:0.8, dmg:12, base:8, scale:0.12, ang:26,
                        pv:18, plife:100, gravity:0, spawnAt:0, pierce:true } },
      // UP-X: he becomes the drill and flies. Same recovery slot as the vault.
      // He BECOMES the drill rather than firing one, so the spin rides as an arcfx over
      // the move instead of as a projectile -- two frames of spiral, stepped every 3.
      upspec: { name:'ZENKAIJU DRILL', cool:84, st:6, ac:18, rc:12,
                dmg:13, base:9, scale:0.13, ang:76, box:[-8,-34,80,80], around:true,
                anim:'kaijudrill',
                arcfx:{ frames:['zenspiral', 'zenspiral2'], sc:1.1, step:3 } },
    },
  },
};
// LESSON PLAN: how many Hoshikawas turn up for the Earth Cannon, indexed by how many
// subjects have been taught this stock. 0 is Gaku alone with a pistol beam; 5 is the
// full Fiveman cannon, and firing it at 5 sends them back to class.
// `reach` widens the beam box; the melee hitbox already sweeps everyone standing in
// it, so the full-screen shot needs no separate pierce flag.
const LESSON_TIERS = [
  { dmg: 9,    base: 6.0,  st: 14, reach: 1.00 },
  { dmg: 11,   base: 7.0,  st: 14, reach: 1.10 },
  { dmg: 13,   base: 8.0,  st: 15, reach: 1.25 },
  { dmg: 15.5, base: 9.0,  st: 16, reach: 1.45 },
  { dmg: 18,   base: 10.0, st: 17, reach: 1.70 },
  { dmg: 22,   base: 12.0, st: 19, reach: 2.20 },
];
const TEACHER_EYE = 30;      // frames after a swap that Teacher's Eye pays out
const TEACHER_EYE_MULT = 1.12;
const SUBJECT_SWAP_COOL = 20;   // matches Soul Swap's cycling lockout
// RANGER KEYS. Cycling is free; spending is what costs. A burned key is gone for
// KEY_RECHARGE frames (6s at 60fps) and cannot be cycled to while it is out.
const KEY_RECHARGE = 360;
const KEY_SWAP_COOL = 20;       // same cycling lockout as Soul Swap and Subject Modes
const KEY_ALL = 0b11111;        // all five live
const GRAND_NEED = 3;           // burned keys banked before the Fire Galleon Buster arms
// PIRATE'S NERVE: he gets meaner as he runs out, so the empty phase is a threat window
// rather than dead time. If it ever feels dead instead of dangerous, shorten
// KEY_RECHARGE before raising this -- the multiplier is not the lever.
const NERVE_LIVE = 2;           // at or below this many live keys
const NERVE_MULT = 1.15;
const TOQ_SWAP_COOL = 15;       // Norikae Transfer lockout, per the wiring guide
const TOQ_BUILD = 0.1;          // Imagination per frame in neutral (+6%/sec)
const TOQ_KB_BONUS = 0.25;      // knockback at a full gauge, over the empty-gauge baseline
const TOQ_BURN_DUR = 180;       // 3 seconds of Red Ressha burn
const TOQ_BURN_DPS = 2;         // ...at 2 damage a second
const TOQ_PUNCH_COST = 50;      // Imagination the untransformed punch needs, and spends
const TOQ_HYPER_NEED = 50;      // gauge needed for the Hyper Last Train Crash
const TOQ_HYPER_DUR = 360;      // 6 seconds of gold armour after it fires
const TOQ_HYPER_MULT = 1.3;     // ...and what Hyper ToQ 1gou hits for while it lasts
const TOQ_DEMORPH_DUR = 300;    // how long a shield break leaves him untransformed
const TOQ_RESSHA_DUR = 150;     // how long the vault engine stays parked as a solid
const TOQ_GATE_DIZZY = 45;      // dizzy a melee attacker eats off the crossing gate
// THE IMAGINATION PUNCH. 30f of startup is deliberately awful -- it is a read, not a
// poke -- and `shieldMul` is what makes landing it on a guard worth the commitment.
const TOQ_PUNCH = { name:'IMAGINATION PUNCH', st:30, ac:6, rc:22,
                    dmg:15, base:12, scale:0.18, ang:40, box:[38,-12,64,44],
                    anim:'attack', shieldMul:3.0, imagPunch:true };
// NORIKAE TRANSFER. Five colours, five weapons, one 15-frame swap cooldown. Held as data
// rather than five branches so the HUD, the movelist, the swap and the Bazooka all read
// the same row -- adding a sixth would be one entry, not six edits.
//   `shot`      = the Renketsu Bazooka round X-Neutral fires in this colour.
//   `dmg`       = passive melee multiplier (only the TunnelAx carries one).
//   `blockstun` = multiplier on shield damage dealt by normals.
//   `walk`      = movement multiplier.
const TOQ_COLOURS = [
  { id:'red', name:'RAILSLASHER', col:'#e60012', icon:'toqkeyred', anim:'castred',
    // burns for TOQ_BURN_DUR at TOQ_BURN_DPS -- the only round that keeps working after it lands
    shot:{ sprite:'toqshotred', sc:1.0, dmg:8, base:6, scale:0.10, ang:28,
           pv:12, plife:80, gravity:0, spawnAt:0, burn:TOQ_BURN_DUR } },
  { id:'blue', name:'HOMETRIGGER', col:'#0068b7', icon:'toqkeyblue', anim:'castblue',
    // a rapid 3-shot burst down one tight line: `volley` is the existing gatling plumbing
    shot:{ sprite:'toqshotblue', sc:0.9, dmg:3.5, base:2.6, scale:0.04, ang:20,
           pv:16, plife:64, gravity:0, spawnAt:0, pierce:true },
    volley:[0, 4, 8] },
  { id:'yellow', name:'SHINGOUHAMMER', col:'#fff100', icon:'toqkeyyellow', anim:'castyellow',
    shot:{ sprite:'toqshotyellow', sc:1.05, dmg:7, base:5, scale:0.08, ang:24,
           pv:10, plife:80, gravity:0, spawnAt:0, stuns:45 },
    blockstun:1.4 },
  { id:'green', name:'TUNNELAX', col:'#009944', icon:'toqkeygreen', anim:'castgreen',
    shot:{ sprite:'toqshotgreen', sc:1.15, dmg:10, base:15, scale:0.24, ang:36,
           pv:8, plife:90, gravity:0, spawnAt:0, grow:0.004 },
    dmg:1.15 },
  { id:'pink', name:'TEKKYOUCLAW', col:'#e5007f', icon:'toqkeypink', anim:'castpink',
    shot:{ sprite:'toqshotpink', sc:1.0, dmg:7, base:5, scale:0.08, ang:30,
           pv:11, plife:85, gravity:0, spawnAt:0, hitstunAdd:12 },
    walk:1.15 },
];
const ROSTER = ['ryusoul', 'boon', 'gozyu', 'gozyuw', 'mega', 'time', 'racer', 'geki', 'magired', 'boukenred', 'gored', 'hurricane', 'shinken', 'deka', 'shishi', 'don', 'lupin', 'patren', 'fivered', 'gokaired', 'toq1gou', 'zenkaiser', 'gaored', 'abared', 'ryusoulred'];
// Forms reached through a mechanic (Avataro Change, Mojikara) -- embedded + loaded but
// not on the select grid.
const EXTRA_ATLASES = ['donr', 'shinken_thunder', 'shinken_heart', 'shinken_warrior',
                       'gaored_muscle', 'gaored_guardian', 'abared_abare',
                       'boukenred_v2'];
// benched pending regenerated sheets (defs + engine code stay dormant): 'hurricane'

// ---------------- SPRITE PIPELINE ----------------
const atlases = {};
// Global animation playback rate. 1.0 = as authored; 0.75 runs every character
// animation 25% slower. Gameplay timings (startup/active/recovery frames) are
// untouched -- this is purely how fast the sprite frames flip.
const ANIM_SPEED = 0.75;

const FX_NAMES = ['trex', 'car', 'wolf', 'slash', 'ring', 'claw',
                  'drill', 'screw', 'volshot', 'vector', 'auto', 'twin',
                  'howl', 'pack', 'hyper', 'boomer', 'lancer',
                  'drill1', 'drill2', 'drill3', 'drill4', 'screw2',   // Install levels
                  'ovl1', 'ovl2', 'ovl3', 'ovl4',                     // Install overlays
                  'volblue', 'vecblue', 'clock', 'chexp',             // Chrono Access
                  'gflame', 'glines', 'gearb1', 'gearb2', 'gearb3', 'gearb4',   // Gear Shift
                  // per-gear effect art off the v2 sheet: 2nd/3rd/4th gear versions of
                  // the blaster shot, charge beam, speed lines, sword slash and trail
                  'auto2', 'auto3', 'auto4', 'gflame2', 'gflame3', 'gflame4',
                  'glines2', 'glines3', 'glines4', 'twin2', 'twin3', 'twin4',
                  'speeder2', 'speeder3', 'speeder4',
                  'vlaunch', 'speeder', 'bracejet', 'ascent',           // signature recoveries
                  'rush', 'wildform', 'uhowl', 'preymark',              // Predator Mark
                  'van', 'wagon', 'dump', 'mixer', 'dozer', 'patrol',   // Boonboom Garage
                  'tricera', 'ptera', 'ankylo', 'para',                 // Soul Swap arms
                  'tyrhead', 'trihead', 'ptehead', 'ankhead', 'sabhead', 'parahead',   // Dino Knight Arms
                  'brahead', 'parashot', 'akarms1', 'akarms2',          // Brachio / All Knight
                  'feral', 'arrow', 'arrblue',                          // roster side specials
                  // ABARED. Base sheet: the AbaLaser bolt and its flash, the rod-spin
                  // rings, the ptera wings the recovery rides, the Dino Guts lightning,
                  // and the two weapons.
                  'abaflash', 'abaflash2', 'abashot', 'abashot2',
                  'abawhirl', 'abawhirl2', 'abawing', 'abawing2',
                  'abaguts', 'abagutsfire', 'abarod', 'abalaser',
                  // Abare Mode sheet: the claw blurs, the four frames of the Bakuryu
                  // Tyrannosaurus bite, the cyclone, and the suit spikes it throws.
                  'abaclaw', 'abaclaw2', 'abajaw', 'abajaw2', 'abajaw3', 'abajaw4',
                  'abaptera', 'abaptera2', 'abaptera3',
                  'abaspike', 'abaspike2', 'abaspike3',
                  'aura1', 'aura2', 'aura3', 'foam',                    // beast auras, rescue foam
                  'gkarc1', 'gkarc2', 'gkspin', 'gkrush1', 'gkrush2', 'gkrush3',   // strike-path overlays
                  'shfire', 'rekkaslash', 'shflame1', 'kfire', 'kthun', 'kheart', 'kwar',   // ShinkenRed
                  'hufire', 'huball', 'huballbig', 'huball0', 'huball1', 'huball2', 'huball3', 'huball4',
                  'hulog', 'hulogburst', 'huswirl',
                  'carb', 'vanb', 'wagonb', 'dumpb', 'mixerb', 'dozerb', 'patrolb', 'patrolshot',
                  'gwhowl0', 'gwhowl1', 'gwhowl2', 'gwhowl3', 'gwclaw0', 'gwclaw1', 'gwclaw2',
                  'gwmark0', 'gwmark1', 'gwmark2', 'gwmark3',
                  'shrekka1', 'shrekka2', 'shring1', 'shring2', 'shtorn1', 'shtorn2',
                  // the same eight off each Mojikara sheet -- resolveFx() picks the set
                  'shfire_thunder', 'shflame1_thunder', 'shrekka1_thunder', 'shrekka2_thunder',
                  'shring1_thunder', 'shring2_thunder', 'shtorn1_thunder', 'shtorn2_thunder',
                  'shfire_heart', 'shflame1_heart', 'shrekka1_heart', 'shrekka2_heart',
                  'shring1_heart', 'shring2_heart', 'shtorn1_heart', 'shtorn2_heart',
                  'shfire_warrior', 'shflame1_warrior', 'shrekka1_warrior', 'shrekka2_warrior',
                  'shring1_warrior', 'shring2_warrior', 'shtorn1_warrior', 'shtorn2_warrior',
                  'dmagshot', 'dbazrocket', 'dbazblast', 'swatboom', 'judge', 'judgeaura',
                  'mrfire2', 'mrpillar', 'mrphoenix', 'mrphoenix2', 'mrsigil2', 'mrburst',
                  'brflame', 'brflame2', 'brshot', 'brslash', 'brslash2', 'brspiral',
                  'brspark', 'brboom', 'brchest',
                  'reguorb', 'starmeteor', 'pegwing', 'crashburst', 'meteor',
                  'meteorred', 'meteorred2', 'meteorred3', 'meteororange', 'meteorgold',
                  'meteorgreen', 'meteorgreen2', 'meteorblue', 'meteorblack', 'meteorwhite',
                  'reguorb2a', 'reguorb2b', 'reguorb2c', 'reguorb2d', 'reguorb2e',   // enhanced orb, colour-cycles
                  'inushuriken', 'sarushock', 'onishock', 'robogear',
                  'inudisc', 'sarushock2', 'onishock2', 'kishin',
                  'inubro0', 'inubro1', 'sarubro0', 'sarubro1', 'sarubro2', 'sarubro3',
                  'lupboom1', 'lupboom2', 'lupboom3', 'lupboom4',                 // Scissors Boost
                  'luparrow', 'luparrow2', 'luparrow3',                            // Magic Arrow Boost
                  'lupclone1', 'lupclone2', 'lupclone3',                           // Replica Flash
                  'lupcyc1', 'lupcyc2', 'lupcyc3',                                 // Cyclone Boost
                  'lupsword', 'lupchanger', 'lupbow', 'lupshield', 'lupblade', 'lupmagnum',
                  'lupshot',                                                       // gun-mode muzzle
                  'lupplane1', 'lupplane2', 'lupplane3',                            // Dial Fighter
                  'lupmark',                                                        // Lupinranger V -- the steal mark
                  'patwheel1', 'patwheel2', 'patwheel3', 'patwheel4',              // Biker Repulsion
                  'patfoam1', 'patfoam2', 'patfoam3', 'patfoam4',                  // Splash Buster
                  'patlock1', 'patlock2', 'patlock3', 'patlock4',                  // Police Lock-Up
                  'pathook1', 'pathook2', 'pathook3', 'pathook4',                  // Crane Hook
                  'patbadge', 'patblast', 'patblast2',                             // Ichigeki Strike
                  'patmegabo', 'patmegaphone', 'patchanger', 'patbuster', 'patcrane',
                  'patslot0', 'patslot1', 'patslot2',                              // Keisatsu Boost pips
                  'onisis0', 'onisis1',                                  // Momotaro-form cameos
                  'rinu0', 'rinu1', 'rsaru0', 'rsaru1', 'rsaru2',
                  'roni0', 'roni1',                                      // Robotaro-form (mecha) cameos
                  'mrfireball', 'mrscrew', 'mrsigil', 'mrspell07', 'mrspell1205',   // MagiRed FX/HUD
                  'brjavelin', 'brdrill', 'brtool_bo', 'brtool_javelin', 'brtool_blade', 'brtool_accel',  // BoukenRed FX/HUD
                  // V3 special effects, sliced off the two reference sheets. These are
                  // the frames he is NOT in -- the muzzle flash, the golden crescent,
                  // the ground burst -- so they ride the FX layer over his animation
                  // instead of replacing him in it. The plain names are the Javelin
                  // sheet's; the 'b' suffix is the Survi-Blade's, swapped in by
                  // resolveFx() the same way RedRacer's gear art is.
                  'brneutral1', 'brneutral2', 'brneutral3',
                  'brneutral4', 'brneutral5', 'brneutral6',
                  'brside1', 'brside2', 'brside3', 'brside4', 'brside5', 'brside6',
                  'brdown1', 'brdown2', 'brdown3', 'brdown4', 'brdown5',
                  'brdown6', 'brdown7', 'brdown8', 'brdown9', 'brdown10',
                  'brneutral1b', 'brside1b', 'brside2b', 'brside3b',
                  'frcannonbeam', 'frswordarc', 'frtectorfire',          // FiveRed weapon FX
                  'frshot', 'frkanji', 'frnote', 'frcircle',             // Five Blaster + subject shots
                  'frsci', 'frmath', 'frpe', 'frlang', 'frmus',          // subject HUD icons
                  'frcannon', 'frassembly',                             // the Earth Cannon prop
                  'frblue', 'frblack', 'frpink', 'fryellow', 'frg6',    // v1-3 portraits (unused)
                  'frblueact', 'frblackact', 'frblackact2',              // v1-3 action poses (unused)
                  'fryellowact', 'frpinkact',
                  'frblue0', 'frblue1', 'frblue2',                       // v1-1 row 25: three
                  'frblack0', 'frblack1', 'frblack2',                    // poses per sibling,
                  'frpink0', 'frpink1', 'frpink2',                       // one consistent size
                  'fryellow0', 'fryellow1', 'fryellow2', 'frg6b',
                  'grfire', 'grfire2', 'grwave', 'grwave2',              // GokaiRed key shots,
                  'grbolt', 'grbolt2', 'grdart', 'grbloom',              // two frames each where
                  'grbloom2',                                           // the sheet drew two
                  'grchest', 'grbeam', 'grspray', 'grblade', 'grmortar',   // Galleon Buster modes
                  'grbullet', 'grshell', 'grblast', 'grhooktip',         // cut out of those strips
                  'grslash', 'grslash2', 'grgokaiblast', 'grhook',       // Gokai Slash & Blast
                  'grgalleon',                                          // the finisher, fired whole
                  'grkeyred', 'grkeyblue', 'grkeygreen', 'grkeyyellow', 'grkeysilver',   // key HUD icons
                  // ToQ #1. All `toq`-prefixed: FX_NAMES is one flat namespace and
                  // `hyper` was already GekiViolet's Wolf Pack art.
                  'toqshotred', 'toqshotblue', 'toqshotyellow',          // Renketsu Bazooka rounds
                  'toqshotgreen', 'toqshotpink',
                  'toqgate', 'toqgatehit',                              // Stop-Signal Guard
                  'toqrail', 'toqsteam',                                // Rail Slide bed
                  'toqressha',                                          // Red Ressha Vault platform
                  'toqhyper', 'toqblast', 'toqspark', 'toqdial',        // Hyper Last Train Crash
                  'toqchanger',                                         // ToQChanger HUD plate
                  'toqkeyred', 'toqkeyblue', 'toqkeyyellow',            // the five Ressha keys
                  'toqkeygreen', 'toqkeypink',
                  // Zenkaizer. All `zen`-prefixed for the same reason: `claw`, `ring`,
                  // `slash` and `drill` are already GekiViolet's, RyusoulRed's and
                  // MegaRed's art. `zen_bullet` keeps the underscore the wiring guide
                  // gives it by name.
                  'zen_bullet', 'zenbullet2',                           // Geartlinger rounds
                  'zenradar', 'zenradar2',                              // Secchan Alert rings
                  'zenslash', 'zenslash2',                              // Juran Sword crescent
                  'zenclaw',                                            // Gaon Claw bolts
                  'zenstar', 'zenstar2',                                // Magine Fortune sigils
                  'zensmoke',                                           // Magine Illusion puff
                  'zenrubble',                                          // Vroon Pick Hammer floor
                  'zenvroon',                                           // Vroon Turbo Dash engine
                  'zendrill', 'zendrill2',                              // Super Buster missiles
                  'zenlance', 'zenlance2',                              // Zenkai Tenlance
                  'zenspiral', 'zenspiral2',                            // ZenKaijuDrill spin
                  'zengeartlinger', 'zensecchan',                       // in-hand art
                  'zenbuckle', 'zenbucklelit',                          // the Zenkai Buckle
                  'zengearjuran', 'zengeargaon',                        // the four gear medals
                  'zengearmagine', 'zengearvroon',
                  // GaoRed. All `gao`-prefixed: FX_NAMES is one flat namespace and
                  // `claw`, `ring`, `slash`, `feral` and `pack` are already GekiViolet's,
                  // RyusoulRed's and MegaRed's art.
                  'gaolion', 'gaolion2', 'gaolionbig',                   // GaoLion Fire-Dash
                  'gaoeagle', 'gaoeagle2',                               // Feather Pierce
                  'gaoshark', 'gaoshark2', 'gaosharkfoam',               // GaoShark Spiral
                  'gaobison', 'gaobison2',                               // the parry's charge
                  'gaotiger', 'gaotiger2', 'gaoclawarc',                 // ...and its counter
                  'gaofalcon', 'gaofalcon2', 'gaogorilla', 'gaogorilla2',  // the two summons
                  'gaoemblem', 'gaoemblem2',                             // Hyakujuu Gattai
                  'gaoflame', 'gaoflame2', 'gaospark',                   // loose fire art
                  'gaohit', 'gaohit2', 'gaohit3', 'gaoburst',            // impact effects
                  'gaogorillahead', 'gaogorillahead2',                   // Muscle Bomber
                  'gaobearfire', 'gaobearice', 'gaobearice2',            // Bear Charge
                  'gaomajiro', 'gaomajiro2', 'gaomajiro3', 'gaorhino',   // Majiro / Rhino Shot
                  'gaorubble', 'gaogeyser', 'gaogeyser2',                // GaoMuscle Impact
                  'gaomuscletorso',                                      // the dive-bomb overlay
                  'gaosword', 'gaogauntlet', 'gaoclaws',                 // in-hand art
                  'gaofeather', 'gaofeather2',                           // Peacock Shield-Slash
                  'gaoturtle', 'gaotornado',                             // Toppy Turtle Strike
                  'gaojoey', 'gaowallabykick',                           // Wallaby Pocket Vault
                  'gaobarrierring', 'gaobarrierring2',                   // Guardian Barrier
                  'gaobeam', 'gaobeam2',                                 // the Divine Beam
                  // HUD: the Gao Jewels, one per Power Animal, and the four medals
                  'gaojewelgorilla', 'gaojewelbear', 'gaojewelpolar',
                  'gaojewelrhino', 'gaojewelmajiro',
                  'gaojewelpeacock', 'gaojewelturtle', 'gaojewelwalrus', 'gaojewelwallaby',
                  'gaomedalred', 'gaomedalgreen', 'gaomedalblue', 'gaomedalgold',
                  'gaomedalgreen2', 'gaomedalbronze',
                  // RyusoulRed (Koh), the v3 sheets' fighter. All `koh`-prefixed: the
                  // ORIGINAL RyusoulRed is still on the roster and still owns `trex`,
                  // `ring`, `slash`, `claw` and the `*head` projectile names, and this
                  // one must not tread on them. Cut by extract_ryusoulred_fx.py.
                  'kohsoultirano', 'kohsoultricera', 'kohsoulhaya',      // Dino Soul keys
                  'kohsoulankylo', 'kohsoulomo',
                  'kohknight', 'kohrevert',                             // Max Form armour
                  'kohken', 'kohkencharged', 'kohcalibur',              // the three blades
                  'kohkata',                                            // Archelon shell
                  // ShiShiRed's sheet drew REGULUS IMPACT's streaks as their own cells, which
                  // the slicer parked in an `impacte` animation key the engine never asked
                  // for -- so the art was simply never drawn. Cut out by extract_anim_fx.py
                  // and pull_named.py, and now animated across the hitbox via def.arcfx.
                  'shishiimpact1', 'shishiimpact2'];
const fxSprites = {};   // summon art lifted straight off the character sheets
const skinSheets = {};  // charId -> [base, skin0, skin1, ...] recoloured canvases
if (window.EMBEDDED_FX) {
  for (const [name, src] of Object.entries(window.EMBEDDED_FX)) {
    const img = new Image();
    img.onload = () => { fxSprites[name] = img; };
    img.src = src;
  }
} else {
  for (const name of FX_NAMES) {
    const img = new Image();
    img.onload = () => { fxSprites[name] = img; };
    img.src = 'assets/fx/' + name + '.png';
  }
}
// Stage backdrops, cut out of the two design sheets by slice_stages.py. These are the
// real painted plates -- everything the stage animates (mechas, screens, asteroids, pod
// glow) is drawn as a layer over the top of them, not instead of them.
// Only names with a file in assets/stages/ belong here -- a missing one just 404s and the
// stage falls back to its procedural draw. SKY CARRIER and MAGMA CORE ship procedural; add
// their names once gen_stage_art.py has produced plates for them.
const STAGE_ART_NAMES = ['arena', 'lab', 'command_base', 'final_frontier', 'training_lab',
                         'sky_carrier', 'magma_core'];
const stageArt = {};
if (window.EMBEDDED_STAGES) {
  for (const [name, src] of Object.entries(window.EMBEDDED_STAGES)) {
    const img = new Image();
    img.onload = () => { stageArt[name] = img; };
    img.src = src;
  }
} else {
  for (const name of STAGE_ART_NAMES) {
    const img = new Image();
    img.onload = () => { stageArt[name] = img; };
    img.src = 'assets/stages/' + name + '.png';
  }
}
for (const id of ROSTER.concat(typeof EXTRA_ATLASES !== 'undefined' ? EXTRA_ATLASES : [])) {
  if (window.EMBEDDED_ATLASES && window.EMBEDDED_ATLASES[id]) {
    const e = window.EMBEDDED_ATLASES[id];
    const img = new Image();
    img.onload = () => { atlases[id] = { data: e.data, img }; buildSkins(id, img); };
    img.src = e.src;
    continue;
  }
  fetch('assets/' + id + '/atlas.json')
    .then(r => r.ok ? r.json() : Promise.reject())
    .then(a => { const img = new Image(); img.src = 'assets/' + id + '/' + (a.image || 'sheet.png');
                 img.onload = () => { atlases[id] = { data: a, img }; buildSkins(id, img); }; })
    .catch(() => {});
}

// ---------------- SKINS ----------------
// palettes.json gives a hue/sat/lightness transform per alternate colour, derived from
// the PALETTE SWAP panels on the sheets. We bake each one into an offscreen canvas once,
// so a 4-player match with duplicate picks still reads clearly.
const PALETTES = window.EMBEDDED_PALETTES || {};

// The Mojikara sheets are the same fighter under a different inscription, so they
// recolour off his alternates rather than going uncoloured the moment a kanji lights.
const PALETTE_ALIAS = { shinken_thunder: 'shinken', shinken_heart: 'shinken', shinken_warrior: 'shinken',
                        gaored_muscle: 'gaored', gaored_guardian: 'gaored',
                        abared_abare: 'abared' };
function skinsFor(id) { const a = PALETTE_ALIAS[id] || id; return (PALETTES[a] && PALETTES[a].alts) || []; }
function skinName(id, s) { const a = skinsFor(id); return s < 0 || s >= a.length ? 'ORIGINAL' : a[s].name; }

function rgbToHsl(r, g, b) {
  r /= 255; g /= 255; b /= 255;
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b), d = mx - mn;
  const l = (mx + mn) / 2;
  let h = 0, s = 0;
  if (d > 1e-6) {
    s = d / (1 - Math.abs(2 * l - 1));
    if (mx === r) h = ((g - b) / d) % 6;
    else if (mx === g) h = (b - r) / d + 2;
    else h = (r - g) / d + 4;
    h = (h * 60 + 360) % 360;
  }
  return [h, s, l];
}
function hslToRgb(h, s, l) {
  const c = (1 - Math.abs(2 * l - 1)) * s;
  const x = c * (1 - Math.abs(((h / 60) % 2) - 1));
  const m = l - c / 2;
  let r = 0, g = 0, b = 0;
  const i = Math.floor(h / 60) % 6;
  if (i === 0) { r = c; g = x; } else if (i === 1) { r = x; g = c; }
  else if (i === 2) { g = c; b = x; } else if (i === 3) { g = x; b = c; }
  else if (i === 4) { r = x; b = c; } else { r = c; b = x; }
  return [(r + m) * 255, (g + m) * 255, (b + m) * 255];
}
// same maths the extractor used, so what you saw offline is what renders
function applySkin(h, s, l, t) {
  if (t.hueTo === null || t.hueTo === undefined) {
    if (s < 0.28) return [h, s, l];
    return [h, Math.min(1, s * t.satMul), Math.max(0, Math.min(1, l + t.litAdd))];
  }
  const d = Math.abs(((h - t.hueFrom + 180) % 360 + 360) % 360 - 180);
  if (s < 0.28 || d > t.win) return [h, s, l];
  // normalise the same way the distance test above does -- JS % keeps the sign of the
  // dividend, so a negative hueShift would otherwise hand back a negative hue and the
  // colour would format as garbage ("#c321-9")
  return [((h + t.hueShift) % 360 + 360) % 360, Math.min(1, s * t.satMul),
          Math.max(0, Math.min(1, l + t.litAdd))];
}
function recolourSheet(img, t) {
  const cv = document.createElement('canvas');
  cv.width = img.width; cv.height = img.height;
  const c = cv.getContext('2d');
  c.drawImage(img, 0, 0);
  const d = c.getImageData(0, 0, cv.width, cv.height);
  const px = d.data;
  for (let i = 0; i < px.length; i += 4) {
    if (px[i + 3] < 9) continue;
    const [h, s, l] = rgbToHsl(px[i], px[i + 1], px[i + 2]);
    const [h2, s2, l2] = applySkin(h, s, l, t);
    const [r, gg, b] = hslToRgb(h2, s2, l2);
    px[i] = r; px[i + 1] = gg; px[i + 2] = b;
  }
  c.putImageData(d, 0, 0);
  return cv;
}
function buildSkins(id, img) {
  skinSheets[id] = [img, ...skinsFor(id).map(t => recolourSheet(img, t))];
}

// Projectiles and summon art are drawn from fxSprites, which are shared and
// uncoloured -- so a blue HurricaneRed still threw a red Hurricane Ball. Recolour
// them through the same transform the character sheet uses, cached per sprite+skin.
const fxSkinCache = {};
function fxTinted(name, charId, skin) {
  const base = fxSprites[name];
  if (!base) return null;
  const alts = skinsFor(charId);
  if (skin === undefined || skin === null || skin < 0 || skin >= alts.length) return base;
  const key = name + '|' + charId + '|' + skin;
  let img = fxSkinCache[key];
  if (!img) { img = recolourSheet(base, alts[skin]); fxSkinCache[key] = img; }
  return img;
}
// the fighter a projectile belongs to may already be gone; fall back to the raw art
function fxForOwner(name, ownerIdx) {
  const o = players[ownerIdx];
  return o ? fxTinted(name, o.charId, o.skin) : fxSprites[name];
}
// the HUD / FX colour has to follow the suit, or a green Ryusoul still flashes red
function skinPal(id, basePal, skin) {
  const alts = skinsFor(id);
  if (skin < 0 || skin >= alts.length) return basePal;
  const t = alts[skin];
  const out = {};
  for (const k in basePal) {
    const v = basePal[k];
    if (typeof v !== 'string' || v[0] !== '#') { out[k] = v; continue; }
    const r = parseInt(v.slice(1, 3), 16), gg = parseInt(v.slice(3, 5), 16), b = parseInt(v.slice(5, 7), 16);
    const [h, s, l] = rgbToHsl(r, gg, b);
    const [h2, s2, l2] = applySkin(h, s, l, t);
    const c = hslToRgb(h2, s2, l2).map(x => Math.round(x).toString(16).padStart(2, '0'));
    out[k] = '#' + c.join('');
  }
  return out;
}

// ---------------- INPUT ----------------
const keys = {};
const pressed = {};
addEventListener('keydown', e => {
  audioGesture();               // the browser was waiting for a gesture; this is one
  if (!keys[e.code]) pressed[e.code] = true;
  keys[e.code] = true;
  if (['ArrowUp','ArrowDown','ArrowLeft','ArrowRight','Space'].includes(e.code)) e.preventDefault();
});
addEventListener('keyup', e => { keys[e.code] = false; });
// The eight things a fighter can ask for, plus the two the menus need. Everything
// downstream -- players, menus, the movelist card -- is written against these names, so a
// control device only ever has to answer "is this action down". That is what lets a slot
// be keyboard or pad without anything but the device layer knowing which.
const ACTS = ['left','right','up','down','light','special','mech','shield','start','back','cancel'];
// 'back' is the Select/Back button and nothing else: it quits a match, so B must not
// reach it or every whiffed cancel mid-fight would drop you to the character select.
// 'cancel' is B, and only the menus listen for it.
const PAD_MAP = { left:14, right:15, up:12, down:13, light:0, special:2, mech:3, shield:5, shield2:7, start:9, back:8, cancel:1 };
const PAD_MAX = 4;
const PAD_DEAD_X = 0.4, PAD_DEAD_Y = 0.5;   // the stick has to mean it before it counts as a press
// Gamepads are not always available to us. Inside a sandboxed iframe the permissions
// policy blocks the feature and navigator.getGamepads() *throws* rather than returning
// an empty list -- which, called once a frame from the menu, takes the whole game down.
// So probe once, remember the answer, and treat "no pads" as a normal state.
let padsAllowed = null;
function getPads() {
  if (padsAllowed === false) return [];
  try {
    const pads = navigator.getGamepads ? navigator.getGamepads() : [];
    padsAllowed = true;
    return pads || [];
  } catch (e) {
    padsAllowed = false;      // blocked by permissions policy — keyboard only from here
    return [];
  }
}
function padState(i) {
  const pads = getPads();
  return pads[i] || null;
}
function padCount() {
  let n = 0;
  for (const p of getPads()) if (p) n++;
  return n;
}
function padsBlocked() { return padsAllowed === false; }
const P1K = { left:'ArrowLeft', right:'ArrowRight', up:'ArrowUp', down:'ArrowDown', light:'KeyZ', special:'KeyX', shield:'KeyC', mech:'ShiftRight' };
const P2K = { left:'KeyA', right:'KeyD', up:'KeyW', down:'KeyS', light:'KeyJ', special:'KeyK', shield:'KeyL', mech:'Space' };

// Pad edges are sampled once a frame, centrally, rather than by each reader. Two readers
// on one pad -- a player and a menu, or the tester overlay and the slot it drives -- would
// otherwise each keep their own "previous" snapshot, and whichever ran second would miss
// every press the first one had already consumed.
const padCur = [], padTap = [], padHold = [];
function blankActs() { const o = {}; for (const a of ACTS) o[a] = false; return o; }
function readPadRaw(gp) {
  const b = i => !!(gp.buttons[i] && gp.buttons[i].pressed);
  const ax = gp.axes[0] || 0, ay = gp.axes[1] || 0;
  return {
    left:  b(PAD_MAP.left)  || ax < -PAD_DEAD_X, right: b(PAD_MAP.right) || ax > PAD_DEAD_X,
    up:    b(PAD_MAP.up)    || ay < -PAD_DEAD_Y, down:  b(PAD_MAP.down)  || ay > PAD_DEAD_Y,
    shield: b(PAD_MAP.shield) || b(PAD_MAP.shield2),
    light: b(PAD_MAP.light), special: b(PAD_MAP.special), mech: b(PAD_MAP.mech),
    start: b(PAD_MAP.start), back: b(PAD_MAP.back), cancel: b(PAD_MAP.cancel),
  };
}
function samplePads() {
  const pads = getPads();
  for (let i = 0; i < PAD_MAX; i++) {
    const gp = pads[i];
    const prev = padCur[i] || blankActs();
    const cur = gp ? readPadRaw(gp) : blankActs();
    const tap = {}, hold = padHold[i] || (padHold[i] = {});
    for (const a of ACTS) {
      tap[a] = !!cur[a] && !prev[a];
      hold[a] = cur[a] ? (hold[a] || 0) + 1 : 0;
    }
    padCur[i] = cur; padTap[i] = tap;
  }
}
// The keyboard equivalent of padHold, for the menu key-repeat below. `pressed` is edge
// only and `keys` carries no duration, so the count has to be kept here.
const kbHold = {};
function sampleKeys() { for (const c in keys) kbHold[c] = keys[c] ? (kbHold[c] || 0) + 1 : 0; }

// ---- control devices ----
// A slot's device is a string: 'kb1'/'kb2' are the two keyboard maps, 'pad0'..'pad3' are
// gamepad ports. Slot order no longer implies anything -- P1 can sit on a pad and P4 on
// the keyboard if that is how the room is arranged.
const DEVICES = ['kb1', 'kb2', 'pad0', 'pad1', 'pad2', 'pad3'];
const DEV_KEYMAP = { kb1: P1K, kb2: P2K };
let devices = ['kb1', 'kb2', 'pad0', 'pad1'];
function devPad(d) { return (d && d.slice(0, 3) === 'pad') ? +d.slice(3) : -1; }
function devConnected(d) { const n = devPad(d); return n < 0 ? true : !!padState(n); }
function devShort(d) { return d === 'kb1' ? 'KB1' : d === 'kb2' ? 'KB2' : 'PAD' + (devPad(d) + 1); }
function devLabel(d) {
  if (d === 'kb1') return 'arrows · Z · X · C';
  if (d === 'kb2') return 'WASD · J · K · L';
  const n = devPad(d);
  return 'gamepad ' + (n + 1) + (padState(n) ? '' : ' — not plugged in');
}
// Both keyboard maps share ENTER and ESC: they are the screen's buttons, not a player's.
function kbCode(k, a) { return a === 'start' ? 'Enter' : (a === 'back' || a === 'cancel') ? 'Escape' : k[a]; }
function devHeld(d, a) {
  const k = DEV_KEYMAP[d];
  if (k) return !!keys[kbCode(k, a)];
  const n = devPad(d);
  return n >= 0 && !!(padCur[n] && padCur[n][a]);
}
function devTap(d, a) {
  const k = DEV_KEYMAP[d];
  if (k) return !!pressed[kbCode(k, a)];
  const n = devPad(d);
  return n >= 0 && !!(padTap[n] && padTap[n][a]);
}
function devHoldFrames(d, a) {
  const k = DEV_KEYMAP[d];
  if (k) return kbHold[kbCode(k, a)] || 0;
  const n = devPad(d);
  return (n >= 0 && padHold[n] && padHold[n][a]) || 0;
}
// Menus repeat a held direction; the fight deliberately does not, because a held
// direction there means "walk", not "walk again". 23 fighters is too many to step through
// one tap at a time, and the roster only ever grows.
const DAS = 26, DAS_REP = 5;
function devRepeat(d, a) {
  if (devTap(d, a)) return true;
  const h = devHoldFrames(d, a);
  return h > DAS && (h - DAS) % DAS_REP === 0;
}
// The match-setup screen belongs to whoever is sitting at it, so it listens to every
// device at once rather than to a nominated slot.
function anyTap(a) {
  if (devTap('kb1', a) || devTap('kb2', a)) return true;
  for (let i = 0; i < PAD_MAX; i++) if (padTap[i] && padTap[i][a]) return true;
  return false;
}
function anyRepeat(a) {
  if (devRepeat('kb1', a) || devRepeat('kb2', a)) return true;
  for (let i = 0; i < PAD_MAX; i++) if (devRepeat('pad' + i, a)) return true;
  return false;
}
// Backing out of a menu: ESC, the pad's Back button, or B. In a match only 'back' counts.
function menuBack() { return anyTap('back') || anyTap('cancel'); }
// The keyboard seats two comfortably; every plugged-in pad seats one more.
function seatCount() { return padsBlocked() ? 2 : 2 + padCount(); }
// Cycle a slot's device. If another slot already holds the one being cycled onto, the two
// slots SWAP rather than the cycle skipping past it -- "I want the pad P3 has" is the
// common case at a couch, and skipping would make the device you actually want the one
// binding you cannot reach. Two slots never share a device either way, which matters
// because one device on two slots moves both cursors with one press.
function cycleDevice(slot, d) {
  const n = DEVICES.length;
  const i = (DEVICES.indexOf(devices[slot]) + d + n) % n;
  const cand = DEVICES[i];
  const other = devices.indexOf(cand);
  if (other >= 0 && other !== slot) devices[other] = devices[slot];
  devices[slot] = cand;
}

function emptyInput() {
  // `special` is the X button HELD, as distinct from `tapSpecial` which is the press.
  // Only the held braces read it (see holdBrace) -- everything else fires on the tap.
  return { special:false,
           left:false, right:false, up:false, down:false, shield:false,
           tapUp:false, tapLeft:false, tapRight:false, tapDown:false, tapShield:false,
           tapLight:false, tapSpecial:false, tapMech:false };
}
function readHuman(p) {
  const d = p.dev;
  if (!d) return emptyInput();
  return {
    special: devHeld(d,'special'),
    left: devHeld(d,'left'), right: devHeld(d,'right'), up: devHeld(d,'up'), down: devHeld(d,'down'),
    shield: devHeld(d,'shield'),
    tapUp: devTap(d,'up'), tapLeft: devTap(d,'left'), tapRight: devTap(d,'right'),
    tapDown: devTap(d,'down'), tapShield: devTap(d,'shield'),
    tapLight: devTap(d,'light'), tapSpecial: devTap(d,'special'), tapMech: devTap(d,'mech'),
  };
}

// ---------------- AUDIO ----------------
// Every sound in the game is synthesised from oscillators and filtered noise at the
// moment it plays. That is a deliberate trade rather than a shortcut: build.py inlines
// every asset as base64, so a folder of wavs would cost megabytes in SENTAI-SMASH.html
// and a rebuild for each tweak, while a voice written as numbers costs nothing and is
// retuned by editing the number. It also means a new fighter's sounds ship with their
// code instead of waiting on an art pass.
//
// Browsers refuse to start an AudioContext before a real gesture, so the context is
// built lazily on the first key or pad button and every entry point below is a no-op
// until it exists. Nothing here may throw: a machine with no audio device at all still
// has to run the game.
let AC = null, busMaster = null, busSfx = null, busBgm = null, noiseBuf = null;
let volMaster = 0.7, bgmOn = true, audioOk = true;
const VOL_STEPS = [0, 0.2, 0.4, 0.6, 0.8, 1.0];

function audioInit() {
  if (AC || !audioOk) return AC;
  const Ctor = (typeof AudioContext !== 'undefined') ? AudioContext
             : (typeof webkitAudioContext !== 'undefined') ? webkitAudioContext : null;
  if (!Ctor) { audioOk = false; return null; }
  try { AC = new Ctor(); } catch (e) { audioOk = false; return null; }
  busMaster = AC.createGain(); busMaster.gain.value = volMaster; busMaster.connect(AC.destination);
  busSfx = AC.createGain(); busSfx.gain.value = 0.9; busSfx.connect(busMaster);
  busBgm = AC.createGain(); busBgm.gain.value = bgmOn ? 0.4 : 0; busBgm.connect(busMaster);
  // One second of white noise, made once and reused by every percussive voice. Building a
  // fresh buffer per hit is the obvious way to write this and it allocates garbage on the
  // exact frames the game can least afford it.
  const n = Math.floor(AC.sampleRate);
  noiseBuf = AC.createBuffer(1, n, AC.sampleRate);
  const d = noiseBuf.getChannelData(0);
  for (let i = 0; i < n; i++) d[i] = Math.random() * 2 - 1;
  return AC;
}
// Called from the keydown handler and from the frame loop when any pad button goes down:
// the first one to arrive is the gesture the browser was waiting for.
function audioGesture() {
  if (!audioOk) return;
  if (!AC) audioInit();
  else if (AC.state === 'suspended') { try { AC.resume(); } catch (e) {} }
}
function setMasterVol(v) {
  volMaster = Math.max(0, Math.min(1, v));
  if (busMaster) busMaster.gain.value = volMaster;
}
function setBgmOn(on) {
  bgmOn = !!on;
  if (busBgm) busBgm.gain.value = bgmOn ? 0.4 : 0;
}
function volStepIdx() {
  let best = 0;
  for (let i = 0; i < VOL_STEPS.length; i++) if (Math.abs(VOL_STEPS[i] - volMaster) < Math.abs(VOL_STEPS[best] - volMaster)) best = i;
  return best;
}

// ---- the two voices everything is built from ----
// An exponential ramp cannot touch zero, hence the 0.0001 floor at both ends of every
// envelope; ramping to a true 0 throws in some engines and clicks in the rest.
function vTone(o) {
  if (!AC) return;
  const t = AC.currentTime + (o.at || 0);
  const dur = o.dur || 0.1;
  const osc = AC.createOscillator();
  osc.type = o.type || 'square';
  osc.frequency.setValueAtTime(Math.max(1, o.f0), t);
  if (o.f1 && o.f1 !== o.f0) osc.frequency.exponentialRampToValueAtTime(Math.max(1, o.f1), t + dur);
  const g = AC.createGain();
  const peak = Math.max(0.0002, o.gain === undefined ? 0.3 : o.gain);
  const atk = o.atk === undefined ? 0.005 : o.atk;
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(peak, t + Math.min(atk, dur * 0.5));
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  osc.connect(g); g.connect(o.bus || busSfx);
  osc.start(t); osc.stop(t + dur + 0.02);
}
function vNoise(o) {
  if (!AC || !noiseBuf) return;
  const t = AC.currentTime + (o.at || 0);
  const dur = o.dur || 0.1;
  const src = AC.createBufferSource();
  src.buffer = noiseBuf; src.loop = true;
  const f = AC.createBiquadFilter();
  f.type = o.filter || 'bandpass';
  f.Q.value = o.q === undefined ? 1 : o.q;
  f.frequency.setValueAtTime(Math.max(20, o.f0), t);
  if (o.f1 && o.f1 !== o.f0) f.frequency.exponentialRampToValueAtTime(Math.max(20, o.f1), t + dur);
  const g = AC.createGain();
  const peak = Math.max(0.0002, o.gain === undefined ? 0.3 : o.gain);
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(peak, t + Math.min(0.004, dur * 0.5));
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  src.connect(f); f.connect(g); g.connect(o.bus || busSfx);
  src.start(t); src.stop(t + dur + 0.02);
}

// ---- the sound set ----
// Two rules hold this together. Menus are short and high so they never sit on top of the
// music; the fight is percussive and low so a hit reads as weight rather than as a beep.
// `hit` and `ko` scale off damage so the mix tells you how hard something landed without
// looking at the HUD -- the same job the hitstop and the shake already do.
const SFX = {
  menumove: () => vTone({ type:'square', f0:660, f1:880, dur:0.045, gain:0.09 }),
  menupick: () => { vTone({ type:'square', f0:520, f1:780, dur:0.06, gain:0.13 });
                    vTone({ type:'square', f0:780, f1:1180, dur:0.09, gain:0.09, at:0.05 }); },
  menuback: () => vTone({ type:'square', f0:520, f1:300, dur:0.09, gain:0.11 }),
  lock:     () => { vTone({ type:'sawtooth', f0:190, f1:110, dur:0.11, gain:0.15 });
                    vTone({ type:'square', f0:900, f1:1500, dur:0.10, gain:0.09 }); },
  jump:     () => vTone({ type:'square', f0:280, f1:640, dur:0.085, gain:0.11 }),
  airjump:  () => { vTone({ type:'square', f0:430, f1:920, dur:0.085, gain:0.10 });
                    vNoise({ f0:1800, f1:600, dur:0.07, gain:0.05 }); },
  land:     () => vNoise({ filter:'lowpass', f0:520, f1:170, dur:0.075, gain:0.13, q:0.7 }),
  dodge:    () => vNoise({ f0:500, f1:2600, dur:0.13, gain:0.08, q:2 }),
  shield:   () => vTone({ type:'sine', f0:820, f1:560, dur:0.09, gain:0.09 }),
  block:    () => { vNoise({ f0:2600, f1:900, dur:0.06, gain:0.11, q:3 });
                    vTone({ type:'sine', f0:520, f1:380, dur:0.09, gain:0.09 }); },
  shieldbreak: () => { vNoise({ f0:3200, f1:280, dur:0.40, gain:0.20, q:1 });
                       vTone({ type:'sawtooth', f0:720, f1:65, dur:0.45, gain:0.15 }); },
  special:  () => { vTone({ type:'sawtooth', f0:200, f1:900, dur:0.20, gain:0.12 });
                    vNoise({ f0:400, f1:3000, dur:0.18, gain:0.06, q:1.5 }); },
  mech:     () => vTone({ type:'square', f0:300, f1:1250, dur:0.15, gain:0.11 }),
  count:    () => vTone({ type:'square', f0:660, dur:0.10, gain:0.13 }),
  go:       () => { vTone({ type:'square', f0:880, f1:1320, dur:0.28, gain:0.17 });
                    vTone({ type:'square', f0:1320, dur:0.26, gain:0.09, at:0.06 }); },
  hit: (dmg) => {
    const h = Math.max(0, Math.min(1, ((dmg || 6) - 2) / 24));   // 2 damage -> 0, 26+ -> 1
    vNoise({ f0: 2400 - 1500 * h, f1: 300, dur: 0.055 + 0.10 * h, gain: 0.13 + 0.12 * h, q: 1.2 });
    vTone({ type:'square', f0: 260 - 120 * h, f1: 60, dur: 0.07 + 0.10 * h, gain: 0.11 + 0.10 * h });
    if (h > 0.35) vTone({ type:'sawtooth', f0: 900, f1: 180, dur: 0.16, gain: 0.09, at: 0.012 });
  },
  ko: () => {
    vNoise({ filter:'lowpass', f0:1800, f1:80, dur:0.60, gain:0.26, q:0.8 });
    vTone({ type:'sawtooth', f0:400, f1:38, dur:0.55, gain:0.16 });
    vTone({ type:'square', f0:1200, f1:100, dur:0.34, gain:0.08, at:0.02 });
  },
  win: () => {
    const n = [0, 4, 7, 12];
    n.forEach((s, i) => vTone({ type:'square', f0: 440 * Math.pow(2, s / 12), dur: 0.22, gain: 0.14, at: i * 0.09 }));
  },
};
function sfx(name, arg) {
  if (!AC || !audioOk) return;
  const v = SFX[name];
  if (v) { try { v(arg); } catch (e) { audioOk = false; } }
}

// ---- BGM ----
// A step sequencer, not a score: a bass pulse, a lead line and a hat, written as
// semitone offsets so a track weighs a few hundred bytes and is re-voiced by editing an
// array. Steps are scheduled a quarter-second ahead of the audio clock rather than played
// on the frame they are due -- requestAnimationFrame jitter is audible as a wobbling beat,
// and stops entirely when the tab is backgrounded.
function NOTE(s) { return 55 * Math.pow(2, s / 12); }        // semitones above A1
const _ = null;
const BGM_TRACKS = {
  menu: {
    bpm: 100, hat: 4, lead: 'triangle',
    bass: [12,_,12,_,15,_,12,_,  10,_,10,_,15,_,10,_,
            8,_, 8,_,15,_, 8,_,   7,_, 7,_,10,_,14,_],
    mel:  [ _,_,36,_,39,_,43,_,   _,_,34,_,39,_,41,_,
            _,_,32,_,36,_,39,_,   _,_,31,_,34,_,38,_],
  },
  battle: {
    bpm: 154, hat: 2, lead: 'square',
    bass: [12,12,_,12,15,_,12,_,  12,12,_,12,17,_,15,_,
           10,10,_,10,13,_,10,_,  15,15,_,15,17,_,19,_],
    mel:  [36,_,39,_,43,_,39,_,   36,_,41,_,43,_,46,_,
           34,_,37,_,41,_,37,_,   39,_,43,_,46,_,48,_],
  },
};
let bgmName = null, bgmCur = null, bgmStep = 0, bgmNext = 0;
function bgmPlay(name) {
  if (bgmName === name) return;
  bgmName = name;
  bgmCur = BGM_TRACKS[name] || null;
  bgmStep = 0;
  bgmNext = AC ? AC.currentTime + 0.08 : 0;
}
function bgmStopAll() { bgmName = null; bgmCur = null; }
function bgmStepAt(tr, i, at) {
  const b = tr.bass[i % tr.bass.length];
  if (b !== null && b !== undefined) vTone({ type:'square', f0: NOTE(b), dur: 0.16, gain: 0.20, at, bus: busBgm });
  const m = tr.mel[i % tr.mel.length];
  if (m !== null && m !== undefined) vTone({ type: tr.lead, f0: NOTE(m), dur: 0.19, gain: 0.13, at, bus: busBgm });
  if (tr.hat && i % tr.hat === 0) vNoise({ f0: 7000, f1: 5200, dur: 0.028, gain: 0.045, q: 2, at, bus: busBgm });
}
function bgmTick() {
  if (!AC || !bgmCur || !audioOk || !bgmOn) return;
  const t = AC.currentTime;
  // A backgrounded tab freezes the frame loop but not the audio clock; without this the
  // first frame back would schedule every step it missed, all at once.
  if (bgmNext < t) bgmNext = t + 0.05;
  const step = 60 / bgmCur.bpm / 2;                 // eighth notes
  const len = Math.max(bgmCur.bass.length, bgmCur.mel.length);
  let guard = 0;
  while (bgmNext < t + 0.25 && guard++ < 64) {
    bgmStepAt(bgmCur, bgmStep, bgmNext - t);
    bgmStep = (bgmStep + 1) % len;
    bgmNext += step;
  }
}
// The menu loop covers both setup and select so the music does not restart between them.
function bgmForScreen() {
  if (!audioOk || !bgmOn) { bgmStopAll(); return; }
  bgmPlay(screen === 'fight' ? 'battle' : 'menu');
}

// ---------------- SIGNATURE MECHANICS ----------------
// The three new fighters each carry a state machine that the original three don't have.
// This is the layer that makes them feel different rather than just re-statted.
//
//   install (Mega Red)  -- a meter that fills from damage dealt AND taken. It is never
//                          spent; it tiers up (0/25/50/75/100) and each tier multiplies
//                          his damage. Reward for staying in the fight.
//   chrono  (Time Red)  -- SHIELD+C for a 5s overclock: +20% speed, 1.5x damage. Then a
//                          10s lockout. A burst window, not a permanent buff.
//   gear    (Red Racer) -- SHIELD+C cycles 1->2->3->4. Gears 2-4 give +20% speed and
//                          +15% damage; 4th adds invincibility on his active frames.
//                          Shifting locks you in until a special lands.
//   beast   (GekiViolet)-- a meter that builds from combat and is SPENT: the Howl
//                          Cannon costs 25, the Wolf Pack Assault costs all 100.
//                          SHIELD+C is the Rinki Roar -- build meter on demand, on a
//                          short cooldown. No damage scaling: the meter IS the resource.
//   garage  (Boon Red)  -- SHIELD+C dispatches the next car in a fixed, visible garage
//                          rotation as an autonomous assist: VAN drives out, stops and
//                          fires two bolts; WAGON lobs in an arc and drives on landing;
//                          DUMP is a slow heavy rammer that plows the lane; MIXER drips
//                          slowing mortar patches; DOZER crawls forward eating enemy
//                          projectiles; PATROL is a fast strafing pass. One cooldown,
//                          no meter -- the skill is planning around what's next out.
//   soul    (Ryusoul)   -- SHIELD+C cycles the equipped RyuSoul, and the equipped soul
//                          IS his C special: TIRANO tears forward, TRICERA is a fast
//                          piercing lance jab, PTERA lofts an arcing wing crescent,
//                          ANKYLO is a slow massive hammer, PARA volleys ring shots.
//                          Nothing about HIM changes -- his toolkit does. Free to cycle.
//   hunt    (GozyuWolf) -- SHIELD+C marks the nearest foe as PREY (public mark over
//                          their head, 10s). He runs faster only when moving toward his
//                          prey and hits them 15% harder -- everyone else takes normal
//                          damage. KO the prey and he surges into WILD GOZYUWOLF for 6s
//                          (the sheet's golden form): stronger, faster, and the Howl
//                          Breaker fires the ULTIMATE HOWL art. Pack-hunter fantasy:
//                          pick a target, run them down, feed on the kill.
//   tether  (GO-Red)    -- no meter at all. SHIELD+C throws the V-Lancer rescue cable:
//                          grounded it reels the victim in (through shields, like any
//                          grab); airborne it zips GO-Red to the victim, or to the
//                          stage edge if nobody's in reach. Whiffs are punishable.
const INSTALL_TIERS = [0, 25, 50, 75, 100];
const INSTALL_MULT  = [1.0, 1.1, 1.25, 1.4, 1.6];
const CHRONO_DUR = 300, CHRONO_COOL = 600;   // 5s active, 10s lockout, at 60fps
// A match now opens with the watch already cooling, exactly as if he had just spent it.
// Starting fully charged handed Time Red a free 5 seconds of 1.5x damage and a
// three-quarters-frozen world before either player had earned anything.
const CHRONO_START = CHRONO_COOL;
// Blue is Chrono Access at rest (that is already his pal.fx), red is Chrono Access running.
// The projectile art and every burst the mechanic throws follow that, so the state is
// readable from the effects alone without checking the HUD.
const CHRONO_HOT = '#ff3040';
const JUDGE_DUR = 360, JUDGE_COOL = 240, JUDGE_FULL = 100;  // Dekaranger Judgement burst
const GEAR_LOCK = 480;                       // 8s, or until a special connects
const BEAST_COST = 25, BEAST_SIDE = 50, BEAST_BURST = 100;   // Howl / Feral Rush / Wolf Pack prices
const BEAST_ROAR = 18, BEAST_ROAR_COOL = 180;
const COURAGE_NEUTRAL = 5, COURAGE_SIDE = 15, COURAGE_PHOENIX = 60;  // Code 07 / 883 / 1205 prices
const COURAGE_PHOENIX_MULT = 1.25;                            // passive dmg bonus once Phoenix-ready
const COURAGE_TAUNT = 15, COURAGE_TAUNT_COOL = 900;           // COURAGE BURST taunt: +15, 15s lockout
// BoukenRed -- Endurance costs, Treasure Cache, AccelTector armor window
const ADV_NEUTRAL = 8, ADV_SIDE = 5, ADV_DOWN = 18;            // Javelin Crash / Tool Swap / Dual Crasher
const ADV_ACCEL_THRESH = 70, ADV_ACCEL_DUR = 360;              // armor trigger gate, 6s window
const ADV_ACCEL_REDUCE = 0.7;                                  // victim takes 70% dmg (-30%) in AccelTector
const ADV_CACHE_MAX = 3, ADV_CACHE_HITS = 4;                   // 3 chest slots, +1 per 4 Javelin Crash hits
const ADV_BUFF_DUR = 240, ADV_BUFF_COOL = 720;                 // 4s buff, 12s activation lockout
const ADV_JAVELIN_MULT = 1.15, ADV_SCALE_MULT = 1.20, ADV_COMPASS_MULT = 1.20;
const ADV_COMPASS_STARTUP = 2, ADV_BOX_ENDURANCE = 30;
// V3: the two tools ARE the two reference sheets, so the cycle is two long and
// index+1 here is the weaponSheet id (1 = Javelin, 2 = Survi-Blade).
const ADV_TOOLS = ['javelin', 'blade'];
// `tool` and `weaponSheet` are two views of one fact on V3 -- which reference sheet is
// live. Everything that changes weapons goes through here so they cannot drift apart.
function advOtherTool(p) {
  return ADV_TOOLS[(ADV_TOOLS.indexOf(p.mech.tool) + 1) % ADV_TOOLS.length];
}
function advSetTool(p, tool) {
  const i = ADV_TOOLS.indexOf(tool);
  if (i < 0) return false;
  p.mech.tool = tool;
  p.mech.weaponSheet = i + 1;              // 1 = boukenred (Javelin), 2 = boukenred_v2
  return true;
}
// LUCKY STAR economy: ShiShi banks whole stars (not a bar). starProg accumulates the same
// combat feed every meter uses (0.30x dmg dealt / 0.22x taken); each LUCKY_STAR_FILL of it
// mints one star, up to LUCKY_MAX_STARS. ~STAR_FILL/0.30 damage per star = a decent rate.
const LUCKY_MAX_STARS = 4, LUCKY_STAR_FILL = 9;
// The Regulus meteor row on shishi red2 is drawn in several colours. Which of them
// fall is the clearest read the player has on how many stars just got spent, so the
// palette widens with the tier rather than the meteors merely getting bigger.
const METEOR_TIERS = [
  ['meteorred'],
  ['meteorred', 'meteorblue', 'meteorgreen'],
  ['meteorred', 'meteorblue', 'meteorgreen', 'meteorblack'],
  ['meteorred', 'meteororange', 'meteorgold', 'meteorgreen',
   'meteorblue', 'meteorblack', 'meteorwhite'],
];
// Avataro Change charges slower to pay off than the repeatable meters (Judgement/Beast),
// because the transform is a one-time-per-life power spike -- so it gets a charge boost
// to land Robotaro around 1.5 stocks of offense instead of only at match's end.
const AVATARO_CHARGE = 1.7;
const TETHER_RANGE = 300, TETHER_COOL = 90, TETHER_WHIFF_COOL = 45;
const PREY_TIME = 600, PREY_COOL = 90, PREY_DMG = 1.15, PREY_SPEED = 1.12;
const GARAGE = ['van', 'wagon', 'dump', 'mixer', 'dozer', 'patrol'];
const GARAGE_COOL = 240;
// ALL KNIGHT FINISH timings: charge while the ramp assembles, then the ride.
const AK_CHARGE = 30, AK_SLIDE = 42;
// ShinkenRed's four inscriptions. One active at a time; each costs 50 Mojikara.
// `atlas` is the sheet he is DRAWN from while that kanji burns -- each Mojikara has
// its own reference sheet, so inscribing swaps his art wholesale, not just the FX
// tint. Fire has none because the base atlas is his fire sheet.
const KANJI = [
  { id:'fire',    name:'\u706b FIRE',    col:'#ff5020', fx:'kfire'  },
  { id:'thunder', name:'\u96f7 THUNDER', col:'#ffd020', fx:'kthun',  atlas:'shinken_thunder' },
  { id:'heart',   name:'\u5fc3 HEART',   col:'#ff70b0', fx:'kheart', atlas:'shinken_heart'   },
  { id:'warrior', name:'\u6b66 WARRIOR', col:'#4080ff', fx:'kwar',   atlas:'shinken_warrior' },
];
// What the X-Neutral cooldown gauge is measuring. Only the two fighters whose neutral
// special is re-pointed by their mechanic answer with a real def; everyone else answers
// the bare {name, cool} stub, which is all the gauge needs.
function activeSpecialDef(p) {
  return isToq(p) ? toqNeutral(p) : isZen(p) ? zenNeutral(p)
       : isGao(p) ? gaoNeutral(p) : isAba(p) ? abaNeutral(p)
       : isKoh(p) ? kohNeutral(p) : p.c.special;
}
// X-Neutral built for the loaded colour: the shared Bazooka frame data, plus that
// Ressha's round and its firing pose. Blue carries a `volley`, so the same input fires
// one heavy round in four colours and a 3-shot burst in the fifth.
function toqNeutral(p) {
  const k = toqColour(p);
  const d = Object.assign({}, p.c.neutral, {
    name: 'RENKETSU BAZOOKA · ' + k.name,
    anim: k.anim, sprite: k.shot.sprite, fxcol: k.col,
    proj: Object.assign({ fxcol: k.col }, k.shot),
  });
  if (k.volley) d.volley = k.volley;
  return d;
}
// Each car is a projectile def with a role; roles get their behavior in the update loop.
const CAR_DEFS = {
  // Every vehicle drives a two-frame loop lifted from Boon's own sheet. `sc` values are
  // ~15% up on the first pass so the garage reads as heavy traffic, not toys.
  van:    { name:'VAN',    sprite:'van',    frames:['van','vanb'],       sc:1.50, role:'van',    road:true,
            dmg:6,  base:5,   scale:0.08, ang:35, pv:5.5, plife:200 },
  wagon:  { name:'WAGON',  sprite:'wagon',  frames:['wagon','wagonb'],   sc:1.10, role:'wagon',
            dmg:9,  base:7,   scale:0.11, ang:52, pv:6.5, plife:170, gravity:0.5, vy0:-9, drives:true,
            carry:true },
  dump:   { name:'DUMP',   sprite:'dump',   frames:['dump','dumpb'],     sc:1.10, role:'dump',   road:true, pierce:true,
            dmg:14, base:10,  scale:0.17, ang:42, pv:3.4, plife:280,
            driveBy:true, dmgMul:1.5 },
  mixer:  { name:'MIXER',  sprite:'mixer',  frames:['mixer','mixerb'],   sc:1.15, role:'mixer',  road:true,
            dmg:5,  base:4,   scale:0.06, ang:40, pv:4.0, plife:240,
            spill:true },
  dozer:  { name:'DOZER',  sprite:'dozer',  frames:['dozer','dozerb'],   sc:1.15, role:'dozer',  road:true, pierce:true,
            dmg:8,  base:6.5, scale:0.09, ang:30, pv:3.0, plife:280,
            driveBy:true, hits:2 },
  patrol: { name:'PATROL', sprite:'patrol', frames:['patrol','patrolb'], sc:1.15, role:'patrol', road:true, pierce:true,
            dmg:10, base:7,   scale:0.10, ang:28, pv:11,  plife:120,
            laser:true, launchStunned:true },
};
// MIXER: wading through its mortar also PRIMES you -- the next hit you take lands for
// double. Handled on the existing `patches` hazard rather than a second system.
const PRIMED_LIFE = 240, PRIMED_MUL = 2.0;
const WILD_TIME = 360, WILD_DMG = 1.2, WILD_SPEED = 1.15;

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
// KAITOU STEAL: the Magic Hand catches you, the Thief Dash carries him through, and
// you come out the far side wearing the Lupinranger V. While the mark is on you your
// own mechanic is gone -- the gauge is emptied and R-SHIFT does nothing -- and what he
// took is already sitting in his Boost bank. That is what a kaitou is for.
const STEAL_DUR = 420, STEAL_SLOTS = 2;
// A seize that catches pays out in full; one that grabs air gives most of the
// bank back, because three slots is roughly eight seconds of banking and a whiff
// that erased all of it made the Strike not worth throwing.
const STRIKE_WHIFF_REFUND = 2;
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
}

// The signature-mechanic state bag, in ONE place. makePlayer used to carry its own copy
// of this literal and initMech another, and the two had already drifted -- the copy that
// actually runs in a match (makePlayer's) was missing every IMAGINATION field, so ToQ #1's
// gauge came up `undefined` and went NaN on the first tick. Both now call this.
function freshMech(c) {
  return { meter: 0, tier: 0, active: 0, cool: 0, gear: 1, lock: 0, zip: null, line: null, prey: -1, preyT: 0, surge: 0, next: 0, soulIdx: 0, stocks: 0, kanji: undefined, stars: 0, starProg: 0, slots: BOOST_MAX, prog: 0, win: 0,
           endurance: 100, tool: 'javelin', cache: 0, javelinHits: 0, acceltector: 0, buffTimer: 0, buffType: null,
           // BOUKEN WEAPON SWAP: 1 = the V1 reference sheet, 2 = the V2 one. A whole
           // alternate sheet of the same fighter, so it is an atlas id, not an overlay.
           weaponSheet: 1,
           subIdx: 0, taught: 0, swapT: 0,
           keyIdx: 0, keys: KEY_ALL, recharge: [0, 0, 0, 0, 0], grand: 0,
           // IMAGINATION (ToQ #1). `imagination` is the 0-100 gauge; `colourIdx` indexes
           // TOQ_COLOURS; `demorphed` is the failsafe state a shield break drops him into.
           imagination: 0, colourIdx: 0, swapCd: 0,
           demorphed: false, demorphT: 0, hyperTimer: 0,
           // KIKAINOID GEAR (Zenkaizer). `gearState` is the slotted gear's id and
           // `gearIdx` its row in ZEN_GEARS -- the id is what the wiring guide names and
           // what the movelist reads, the index is what the table lookups use, and
           // zenSetGear() is the only thing that writes either, so they cannot drift.
           // `swapCd` is shared with Norikae Transfer: both are a 15-frame swap lockout
           // and no fighter has both mechanics.
           type: (c && c.mech) || null,
           gearState: 'base', gearIdx: 0,
           secchanParry: false, superTimer: 0, swordHits: 0, zenkaiju: 0,
           // BEAST SOUL (GaoRed). `soul` is the 0-100 gauge; `stanceState` is the live
           // configuration's id and `stanceIdx` its row in GAO_STANCES -- the id is what
           // the wiring guide names and the movelist reads, the index is what the table
           // lookups use, and gaoSetStance() is the only thing that writes either, so
           // they cannot drift. `swapCd` is shared with the other two swap mechanics: all
           // three are a 15-frame lockout and no fighter has more than one of them.
           soul: 0, stanceState: 'king', stanceIdx: 0, awakenTimer: 0,
           // DINO GUTS (AbaRed). `guts` is the 0-100 gauge; `abaState` is the live
           // stance's id and `abaIdx` its row in ABA_STANCES, written only by
           // abaSetStance() for the same reason gaoSetStance() is the only writer of
           // its pair. `abaTimer` runs Abare Mode down; `abaBraceT` is the Abare Brace
           // Charge window, read by abaGuts() and by applyHit.
           // `abaHoldCap` is the brace's `hold` copied off the def at launch and `holdT`
           // is how much of it has been spent -- both read by holdBrace(), which is
           // shared, so `holdT` lives here rather than under a dinoguts-only name.
           guts: 0, abaState: 'base', abaIdx: 0, abaTimer: 0, abaBraceT: 0,
           abaHoldCap: 0, holdT: 0,
           // DINO SOUL (RyusoulRed / Koh). `knight` is the 0-100 gauge and `knightT`
           // runs the Max Form install down; `kohState` is the slotted soul's id and
           // `kohIdx` its row in KOH_SOULS, written only by kohSetSoul() for the same
           // reason gaoSetStance() is the only writer of its pair. `swapCd` is shared
           // with the other swap mechanics: all of them are a 15-frame lockout and no
           // fighter has more than one of them.
           knight: 0, knightT: 0, kohState: 'tirano', kohIdx: 0 };
}
function initMech(p) {
  p.mech = freshMech(p.c);
  mechMatchStart(p);
}
// What a mechanic looks like on the opening frame. Only Chrono Access needs anything:
// every other mechanic starts empty and has to be built up through play, while his was
// simply ready, so he could open a match by freezing it.
//
// TRAINING is exempt on purpose -- it is a lab, and making someone wait out a cooldown to
// practise the mechanic they came to practise helps nobody.
function mechMatchStart(p) {
  if (p.c.mech === 'chrono' && mode !== 'training') p.mech.cool = CHRONO_START;
}
function installTier(p) {
  let t = 0;
  for (let i = 0; i < INSTALL_TIERS.length; i++) if (p.mech.meter >= INSTALL_TIERS[i]) t = i;
  return t;
}
// The sheets draw different WEAPON ART per mechanic state -- Drill Sniper has one beam
// per Install level, and every Time Red special has a blue CHRONO ACCESS ACTIVE variant.
// This resolver swaps the art in at fire time; the damage numbers are handled elsewhere.
const MEGA_DRILL = ['drill', 'drill1', 'drill2', 'drill3', 'drill4'];
// GEAR SHIFT: the v2 sheet draws every one of Red Racer's effects once per gear -- the
// blaster shot, the charge beam, the driving speed lines, the sword slash and the speeder
// trail all grow from a small base in 1st to a full-width burst in 4th. Gear 1 keeps the
// plain sprite name so nothing that already references it had to change.
const RACER_GEAR_FX = ['auto', 'gflame', 'glines', 'twin', 'speeder'];
function resolveFx(p, name) {
  if (p.c.mech === 'install') {
    const t = installTier(p);
    if (name === 'drill') return MEGA_DRILL[t];
    if (name === 'screw' && t >= 2) return 'screw2';
  }
  if (p.c.mech === 'gear') {
    const g = p.mech.gear || 1;
    if (g > 1 && RACER_GEAR_FX.indexOf(name) >= 0 && fxSprites[name + g]) return name + g;
  }
  // CHRONO ACCESS colours the whole kit. Blue is his resting state; the overclock burns it
  // red. Both sets are already drawn on the sheet -- volshot/vector/arrow ARE the red art
  // and volblue/vecblue/arrblue the blue -- so this is a swap, not a tint. (It used to run
  // the other way round, which left the overclock looking cooler than the neutral state.)
  if (p.c.mech === 'chrono' && p.mech.active <= 0) {
    if (name === 'volshot') return 'volblue';
    if (name === 'vector') return 'vecblue';
    if (name === 'arrow') return 'arrblue';
  }
  if (p.c.mech === 'hunt' && p.mech.surge > 0 && name === 'wolf') return 'uhowl';
  // BOUKEN TOOL SWAP: the Survi-Blade sheet drew its own muzzle flash, crescent and
  // jet, and they are named after the Javelin's with a 'b' on the end. Falls through
  // to the Javelin plate for anything that sheet did not draw its own version of.
  if (p.c.mech === 'adventurer' && p.mech.tool === 'blade' && fxSprites[name + 'b']) {
    return name + 'b';
  }
  // MOJIKARA: the arcs, rings, funnel and blast all come off the inscription's own
  // sheet, so a warrior-blue ShinkenRed does not swing an orange fire arc. Falls
  // through to the fire art for anything that sheet didn't draw.
  if (p.c.mech === 'kanji') {
    const K = kanjiOf(p);
    if (K && K.atlas && fxSprites[name + '_' + K.id]) return name + '_' + K.id;
  }
  return name;
}
// The glow behind an effect follows the inscription too -- pal.fx is his fire orange.
function fxGlow(p) {
  const K = kanjiOf(p);
  if (K && K.atlas) return K.col;
  // the glow behind Time Red's effects runs hot with the overclock, same as the art
  if (p.c.mech === 'chrono' && p.mech.active > 0) return CHRONO_HOT;
  return p.pal.fx;
}
// every attack this fighter throws is scaled by their mechanic
function kanjiOf(p) {
  return p.c.mech === 'kanji' && p.mech.kanji !== undefined ? KANJI[p.mech.kanji] : null;
}
// Which atlas a fighter is drawn from THIS frame. Only Mojikara moves it off the
// fighter's own id, and only once that kanji's sheet has finished loading -- the
// variants are complete atlases (the animations their sheets don't draw are carried
// over from the fire sheet), so nothing downstream has to know a swap happened.
function atlasIdFor(p) {
  const K = kanjiOf(p);
  if (K && K.atlas && atlases[K.atlas]) return K.atlas;
  // BEAST SOUL: GaoMuscle and GaoGuardian are complete sheets of their own. GaoKing has
  // no `atlas` because the base one IS his GaoKing sheet, so he falls through here.
  if (isGao(p)) {
    const G = gaoStance(p);
    if (G.atlas && atlases[G.atlas]) return G.atlas;
  }
  // DINO GUTS: Abare Mode is a complete sheet of its own -- a different suit with bone
  // spikes through it, not a recolour. Base form has no `atlas` and falls through here.
  if (isAba(p)) {
    const S = abaStance(p);
    if (S.atlas && atlases[S.atlas]) return S.atlas;
  }
  // BOUKEN WEAPON SWAP: V2 is a complete second sheet of BoukenRed -- every animation
  // redrawn, not a recolour -- so it resolves here alongside the other stance sheets.
  if (p.charId === 'boukenred' && p.mech && p.mech.weaponSheet === 2 && atlases.boukenred_v2) {
    return 'boukenred_v2';
  }
  return p.charId;
}
function atlasOf(p) { return atlases[atlasIdFor(p)]; }
function dmgMul(p) {
  const K = kanjiOf(p);
  if (K) {
    const fam = p.atk && (p.atk.kind === 'special' || p.atk.kind === 'sspecial' || p.atk.kind === 'special2');
    if (K.id === 'fire' && fam) return 1.25;             // \u706b: hotter techniques
    if (K.id === 'warrior' && !fam) return 1.3;          // \u6b66: heavier steel
  }
  if (!p.c.mech) return 1;
  const m = p.mech;
  if (p.c.mech === 'install') return INSTALL_MULT[installTier(p)];
  // DINO SOUL: the slotted soul's passive step, and Max Form's on top of it. TiranoSoul
  // is the +15% row, so the base form is the damage soul and the others trade it away.
  if (p.c.mech === 'dinosoul') return (kohSoul(p).dmg || 1) * (m.knightT > 0 ? KOH_KNIGHT_DMG : 1);
  if (p.c.mech === 'chrono')  return m.active > 0 ? 1.5 : 1;
  if (p.c.mech === 'gear')    return m.gear > 1 ? 1.15 : 1;
  if (p.c.mech === 'hunt')    return m.surge > 0 ? WILD_DMG : 1;
  if (p.c.mech === 'judgement') return m.active > 0 ? 1.4 : 1;
  if (p.c.mech === 'lucky') return 1 + 0.03 * m.stars;   // placeholder passive until auto-enhance lands
  // Detective Scan: the read is worth damage on the very next thing that lands
  if (p.c.mech === 'keisatsu') return m.win > 0 ? 1.25 : 1;
  if (p.c.mech === 'courage') return m.meter >= COURAGE_PHOENIX ? COURAGE_PHOENIX_MULT : 1;
  // TEACHER'S EYE: land it right off the swap and the lesson sticks harder. Small on
  // purpose -- it should reward a deliberate rotation, not mashing R-SHIFT.
  if (p.c.mech === 'subject') return m.swapT > 0 ? TEACHER_EYE_MULT : 1;
  // PIRATE'S NERVE: running low is supposed to be dangerous, not dead. Compensates for
  // losing X-Down entirely once the wheel empties out.
  if (p.c.mech === 'key') return liveKeyCount(p) <= NERVE_LIVE ? NERVE_MULT : 1;
  if (p.c.mech === 'adventurer') {
    let mul = m.tool === 'javelin' ? ADV_JAVELIN_MULT : 1;
    if (m.buffType === 'scale' && m.buffTimer > 0) mul *= ADV_SCALE_MULT;
    return mul;
  }
  // IMAGINATION: the TunnelAx is the only colour that pays flat damage, and it pays it
  // on melee only -- the Bazooka rounds already carry their own numbers per colour, so
  // scaling them here would charge the green shot's knockback twice.
  if (p.c.mech === 'imagination') {
    const melee = !(p.atk && p.atk.def && p.atk.def._proj);
    let mul = (melee && toqColour(p).dmg) ? toqColour(p).dmg : 1;
    if (m.hyperTimer > 0) mul *= TOQ_HYPER_MULT;
    return mul;
  }
  // KIKAINOID GEAR: only Juran pays flat damage, and it pays it on MELEE only -- the
  // Geartlinger rounds and the Fortune Spell carry their own numbers, so scaling them
  // here would charge the projectile twice. Vroon's +30% is shield-break, not damage,
  // and rides `shieldMul` in blockHit; the install's -25% is a property of the fighter
  // being HIT, so it rides zenTakenMul() in applyHit rather than here.
  if (p.c.mech === 'kikai_gear') {
    const melee = !(p.atk && p.atk.def && p.atk.def._proj);
    return (melee && zenGear(p).dmg) ? zenGear(p).dmg : 1;
  }
  // BEAST SOUL: GaoMuscle's gauntlets pay +15% on MELEE only -- the gorilla head and the
  // Majiro ball carry their own numbers, so scaling them here would charge them twice.
  // The Beast Awakening's +20% is on everything, which is what makes the install a real
  // payout rather than a second melee stance.
  if (p.c.mech === 'poweranimal') {
    const melee = !(p.atk && p.atk.def && p.atk.def._proj);
    let mul = (melee && gaoStance(p).dmg) ? gaoStance(p).dmg : 1;
    if (m.awakenTimer > 0) mul *= GAO_AWAKEN_MULT;
    return mul;
  }
  // DINO GUTS: the guide's +15% in Abare Mode is on EVERYTHING, not melee only -- Abare
  // Mode has no projectile of its own, so there is nothing here to charge twice.
  if (p.c.mech === 'dinoguts') return abaStance(p).dmg || 1;
  return 1;
}
// The share of an incoming hit a victim actually takes. Super Zenkaizer's plate armour
// is the only thing that changes it -- everyone else takes all of it. Kept beside
// dmgMul() because the pair is easy to confuse: dmgMul is the ATTACKER's multiplier.
function zenTakenMul(victim) {
  if (!victim) return 1;
  if (isZen(victim) && victim.mech.superTimer > 0) return ZEN_SUPER_REDUCE;
  // GAOGUARDIAN takes -15% from everything. Like the plate armour it is a property of the
  // fighter being HIT rather than of the attack, which is why it lives here and not in
  // dmgMul -- putting it there would have made HIM hit softer.
  if (isGao(victim) && gaoStance(victim).taken) return gaoStance(victim).taken;
  // OMOSOUL takes -15% from everything, for the same reason GaoGuardian's sits here
  // rather than in dmgMul: it is a property of the fighter being HIT, and in dmgMul it
  // would have made him hit softer instead of tougher.
  if (isKoh(victim) && kohSoul(victim).take) return kohSoul(victim).take;
  return 1;
}
// Effective weight. Super Zenkaizer is +25% heavier while the armour is on, which is a
// knockback resistance rather than a damage one -- applyHit divides by it.
function weightOf(p) {
  let w = p.c.weight * (isZen(p) && p.mech.superTimer > 0 ? ZEN_SUPER_WEIGHT : 1);
  // BEAST SOUL: GaoMuscle is +25% heavier and GaoGuardian +15%, which is knockback
  // resistance rather than damage resistance -- applyHit divides by this.
  if (isGao(p)) w *= gaoStance(p).weight || 1;
  // DINO SOUL: OmoSoul's MilNeedle guards are the guide's +25%, and Max Form's gold
  // plate is heavier again -- both knockback resistance rather than damage resistance.
  if (isKoh(p)) w *= (kohSoul(p).weight || 1) * (p.mech.knightT > 0 ? 1.25 : 1);
  return w;
}
// Jump height multiplier. Only the Power Animal configurations move it: GaoKing springs
// 5% higher and GaoMuscle 15% lower, per the wiring guide.
function jumpMul(p) {
  return isGao(p) ? (gaoStance(p).jump || 1) : 1;
}
// Knockback multiplier, applied on top of dmgMul in applyHit. Only Imagination uses it:
// his gauge is supposed to make hits SEND further without making them hurt more, and
// dmgMul cannot express that -- it scales damage and knockback together.
function kbMul(p) {
  if (!p || p.c.mech !== 'imagination') return 1;
  return 1 + TOQ_KB_BONUS * toqCharge(p);
}
// ---- ToQ #1: NORIKAE TRANSFER ----
// One reader for the loaded colour, the way curKey() and curSubject() do it, so the HUD,
// the Bazooka, the damage multiplier and the swap can never disagree about what he is.
function toqColour(p) { return TOQ_COLOURS[p.mech.colourIdx || 0]; }
function isToq(p) { return p.c.mech === 'imagination'; }
// 0 at an empty gauge, 1 at a full one. The spectral engine trail behind his attacks
// grows on this, and so does his knockback.
function toqCharge(p) { return Math.min(1, (p.mech.imagination || 0) / 100); }
// ---- Zenkaizer: KIKAINOID GEAR ----
// One reader for the slotted gear, the way toqColour() and curKey() do it, so the HUD,
// the passives, the specials and the swap can never disagree about what he is wearing.
function isZen(p) { return p.c.mech === 'kikai_gear'; }
function zenGear(p) { return ZEN_GEARS[p.mech.gearIdx || 0]; }
function zenSuper(p) { return isZen(p) && p.mech.superTimer > 0; }
// 0 at an empty ZenKaiju gauge, 1 at a full one.
function zenCharge(p) { return Math.min(1, (p.mech.zenkaiju || 0) / 100); }
// The live Z kit: base, overlaid by the slotted gear, overlaid by the install. The
// install goes on LAST on purpose -- slotting a gear while transformed must not put the
// fists back in place of the Tenlance.
function zenKit(p) {
  const c = p.c;
  if (!c.gearKits) return c;
  const g = zenGear(p);
  let kit = (g.id !== 'base' && c.gearKits[g.id]) ? Object.assign({}, c, c.gearKits[g.id]) : c;
  if (p.mech.superTimer > 0 && c.superKit) kit = Object.assign({}, kit, c.superKit);
  return kit;
}
// The four X inputs, resolved through the same merged kit. Each falls back to the base
// form's move, so a gear that does not redraw an input keeps the one it replaced -- Gaon
// has no Down-X of its own, so Secchan is still there to answer with.
function zenNeutral(p) { return zenKit(p).neutral || p.c.neutral; }
function zenSide(p)    { return zenKit(p).side    || p.c.side; }
function zenUp(p)      { return zenKit(p).upspec  || p.c.upspec; }
function zenDown(p)    { return zenKit(p).downspec|| p.c.downspec; }
// ---- GaoRed: BEAST SOUL ----
// One reader for the live configuration, the way zenGear() and toqColour() do it, so the
// HUD, the passives, the specials, the drawn sheet and the swap can never disagree about
// what he currently is.
function isGao(p) { return p.c.mech === 'poweranimal'; }
function gaoStance(p) { return GAO_STANCES[p.mech.stanceIdx || 0]; }
function gaoAwake(p) { return isGao(p) && p.mech.awakenTimer > 0; }
// 0 at an empty Beast Soul, 1 at a full one.
function gaoCharge(p) { return Math.min(1, (p.mech.soul || 0) / 100); }
// The live kit: GaoKing's entry, overlaid by the active configuration. GaoKing has no
// entry of its own because the base IS GaoKing -- the same shape ZEN_GEARS' 'base' row has.
function gaoKit(p) {
  const c = p.c;
  const g = gaoStance(p);
  return (c.stanceKits && c.stanceKits[g.id]) ? Object.assign({}, c, c.stanceKits[g.id]) : c;
}
// The four X inputs and the finisher, resolved through the same merged kit. Each falls
// back to GaoKing's move, so a configuration that does not redraw an input keeps the one
// it replaced rather than going dead.
function gaoNeutral(p) { return gaoKit(p).neutral  || p.c.neutral; }
function gaoSide(p)    { return gaoKit(p).side     || p.c.side; }
function gaoUp(p)      { return gaoKit(p).upspec   || p.c.upspec; }
function gaoDown(p)    { return gaoKit(p).downspec || p.c.downspec; }
function gaoFinish(p)  { return gaoKit(p).finish   || p.c.finish; }
// The ONLY writer of stanceState/stanceIdx, so the id the movelist reads and the index
// the tables use cannot disagree. Returns false when nothing changed, which is what makes
// re-selecting the configuration he is already in read as "no input" rather than a
// wasted 15 frames.
function gaoSetStance(p, idx, quiet) {
  const m = p.mech;
  if (idx === (m.stanceIdx || 0)) return false;
  m.stanceIdx = idx;
  m.stanceState = GAO_STANCES[idx].id;
  p.summon = null;                  // stale wind-up art from the configuration he left
  if (quiet) return true;
  const g = GAO_STANCES[idx];
  m.swapCd = GAO_SWAP_COOL;
  m.flash = { sprite: g.icon, t: 26, total: 26 };
  ringFx(p.x, p.y - p.h / 2, g.col, 30, -2.4, 20, 4);
  ringFx(p.x, p.y - p.h / 2, '#ffffff', 18, -1.6, 14, 2);
  burst(p.x, p.y - p.h / 2, g.col, 14);
  flash = Math.max(flash, 3);
  return true;
}
// ---- AbaRed: DINO GUTS ----
// One reader for the live stance, the way gaoStance() and zenGear() do it, so the HUD,
// the passives, the specials and the drawn sheet can never disagree about which AbaRed
// is on screen.
function isAba(p) { return p.c.mech === 'dinoguts'; }
function abaStance(p) { return ABA_STANCES[p.mech.abaIdx || 0]; }
function abaMode(p) { return isAba(p) && (p.mech.abaIdx || 0) === 1; }
// The live kit: the base entry, overlaid by Abare Mode. Base form has no entry of its
// own because the base IS base form -- the same shape GAO_STANCES' 'king' row has.
function abaKit(p) {
  const c = p.c;
  const s = abaStance(p);
  return (c.stanceKits && c.stanceKits[s.id]) ? Object.assign({}, c, c.stanceKits[s.id]) : c;
}
// The four X inputs, resolved through the merged kit, each falling back to the base
// form's move so a stance that does not redraw an input keeps the one it replaced.
function abaNeutral(p) { return abaKit(p).neutral  || p.c.neutral; }
function abaSide(p)    { return abaKit(p).side     || p.c.side; }
function abaUp(p)      { return abaKit(p).upspec   || p.c.upspec; }
function abaDown(p)    { return abaKit(p).downspec || p.c.downspec; }
// The ONLY writer of abaIdx/abaState, so the id the movelist reads and the index the
// tables use cannot drift apart.
function abaSetStance(p, idx) {
  const m = p.mech;
  if (idx === (m.abaIdx || 0)) return false;
  const s = ABA_STANCES[idx];
  m.abaIdx = idx;
  m.abaState = s.id;
  p.summon = null;                  // stale wind-up art from the stance he left
  m.flash = { sprite: s.icon, t: 26, total: 26 };
  ringFx(p.x, p.y - p.h / 2, s.col, 34, -2.6, 22, 4);
  ringFx(p.x, p.y - p.h / 2, '#ffffff', 20, -1.8, 16, 2);
  burst(p.x, p.y - p.h / 2, s.tint, 16);
  flash = Math.max(flash, 4);
  return true;
}
// The only writer of the gauge. Everything that charges it goes through here so the
// "zero from damage dealt" rule lives in ONE place, and so the Abare Brace Charge
// bonus cannot be applied twice by two different call sites.
// ---- HELD BRACES ----
// A brace that only lasts its own startup is a read, not a stance: you have to guess the
// exact frame the hit lands on. `hold` turns one into something you can SIT in -- keep the
// special button and the direction down and the window stays open, up to `hold` frames,
// then it expires on its own and pays the usual whiff freeze.
//
// Written against a timer field name rather than against one move so the same primitive
// can carry any of the engine's four defensive windows. To put a move on it, give its def
// a `hold:` (in frames) and call holdBrace() from wherever that window ticks:
//
//   secchanT   the shared absorb window -- Secchan Alert, Magine Illusion, GaoTiger
//              Parry, Guardian Barrier, Katasoul Shield
//   counterT   Vector Counter, Kawarimi
//   reflectT   Mirror Reflect, Stop-Signal Guard
//   abaBraceT  the Abare Brace Charge, which is the one wired up so far
//
// The cap is what keeps it honest: nobody can turtle behind a parry forever, and a CPU --
// which never reports a held button -- simply gets the tapped window.
function holdBrace(p, held, timer, dur, cap) {
  const m = p.mech;
  if (!(m[timer] > 0)) { m.holdT = 0; return false; }
  if (!held || (m.holdT || 0) >= cap) return false;
  m.holdT = (m.holdT || 0) + 1;
  m[timer] = Math.max(m[timer], Math.min(dur, cap - m.holdT + 1));
  return true;
}
// Is the down-special input still down? Both halves have to be, so releasing either the
// button or the stick drops the brace -- which is what makes letting go a real decision
// rather than something that happens by accident.
function holdingDownSpecial(p) { return !!(p.inp && p.inp.special && p.inp.down); }
// Armour that belongs to the fighter being HIT rather than to a swing, so it lives beside
// the other victim-side checks in applyHit. The Abare Brace Charge has no hitbox at all --
// standing the hit up IS the move -- so without this he is knocked out of his own brace on
// the first frame it would have paid for.
function braceArmored(p) { return isAba(p) && p.mech.abaBraceT > 0; }
function abaGuts(p, amount) {
  if (!isAba(p) || amount <= 0) return;
  const m = p.mech;
  if ((m.abaIdx || 0) === 1) return;          // Abare Mode IS the payout: no charging
  if (m.abaBraceT > 0) amount *= ABA_BRACE_GUTS;
  m.guts = Math.min(100, (m.guts || 0) + amount);
}
// ---- DINO SOUL SLOTTING (RyusoulRed / Koh) ------------------------------------
function isKoh(p) { return p.c.mech === 'dinosoul'; }
function kohSoul(p) { return KOH_SOULS[p.mech.kohIdx || 0]; }
function kohKnight(p) { return isKoh(p) && p.mech.knightT > 0; }
// The live kit: the base entry, overlaid by the slotted soul. TiranoSoul has no entry of
// its own because the base IS TiranoSoul -- the same shape ABA_STANCES' 'base' row has.
function kohKit(p) {
  const c = p.c;
  const s = kohSoul(p);
  return (c.soulKits && c.soulKits[s.id]) ? Object.assign({}, c, c.soulKits[s.id]) : c;
}
// The four X inputs, resolved through the merged kit, each falling back to the base
// soul's move so a soul that does not redraw an input keeps the one it replaced.
function kohNeutral(p) { return kohKit(p).neutral  || p.c.neutral; }
function kohSide(p)    { return kohKit(p).side     || p.c.side; }
function kohUp(p)      { return kohKit(p).upspec   || p.c.upspec; }
function kohDown(p)    { return kohKit(p).downspec || p.c.downspec; }
// The ONLY writer of kohIdx/kohState, so the id the movelist reads and the index the
// tables use cannot drift apart.
function kohSetSoul(p, idx) {
  const m = p.mech;
  if (idx === (m.kohIdx || 0)) return false;
  const s = KOH_SOULS[idx];
  m.kohIdx = idx;
  m.kohState = s.id;
  m.swapCd = KOH_SWAP_COOL;
  p.summon = null;                  // stale wind-up art from the soul he left
  // The slotting pose itself, so the swap reads as him keying the soul into the Ken
  // rather than as an instant recolour.
  p.anim = 'soulslot'; p.animT = 0;
  ringFx(p.x, p.y - p.h / 2, s.col, 32, -2.5, 22, 4);
  ringFx(p.x, p.y - p.h / 2, '#ffffff', 18, -1.7, 15, 2);
  burst(p.x, p.y - p.h / 2, s.tint, 16);
  flash = Math.max(flash, 4);
  return true;
}
// The only writer of the Knight Gauge, so the "nothing charges while the install is up"
// rule lives in ONE place -- the same reason abaGuts() is AbaRed's only writer.
function kohFeed(p, amount) {
  if (!isKoh(p) || amount <= 0) return;
  const m = p.mech;
  if (m.knightT > 0) return;                  // Max Form IS the payout: no charging
  m.knight = Math.min(100, (m.knight || 0) + amount);
}
// MAX RYUSOULRED. R-SHIFT + shield at a full gauge: six seconds of gold armour, super
// armour, and the Ryusoul Calibur in place of the Ken.
function kohInstall(p) {
  const m = p.mech;
  if (m.knightT > 0 || (m.knight || 0) < 100) return false;
  m.knight = 0;
  m.knightT = KOH_KNIGHT_DUR;
  m.flash = { sprite: 'kohknight', t: 40, total: 40 };
  p.anim = 'calibur'; p.animT = 0;
  p.invuln = Math.max(p.invuln, 30);
  ringFx(p.x, p.y - p.h / 2, '#ffd700', 46, -2.6, 24, 5);
  ringFx(p.x, p.y - p.h / 2, '#ffffff', 30, -1.8, 17, 3);
  burst(p.x, p.y - p.h / 2, '#ffe680', 22);
  flash = Math.max(flash, 7); shake = Math.max(shake, 8);
  return true;
}
// KATASOUL SHIELD cashing in. Called from applyHit before any damage is worked out,
// because absorbing the hit IS the move -- the same path gaoParryCatch() runs on. The
// Archelon shell throws whoever swung into it back off their own feet.
function kohParryCatch(p, attacker, cx, cy) {
  p.secchanT = 0;
  p.mech.secchanParry = false;
  kohFeed(p, KOH_PARRY_GAUGE);
  attacker.atk = null;
  attacker.stunT = Math.max(attacker.stunT, KOH_PARRY_DIZZY);
  attacker.vx = Math.sign(attacker.x - p.x || p.facing) * 7;
  attacker.vy = Math.min(attacker.vy, -3);
  p.mech.flash = { sprite: 'kohkata', t: 28, total: 28 };
  ringFx(p.x, p.y - p.h / 2, '#d8dce8', 20, 5.0, 28, 4);
  ringFx(p.x, p.y - p.h / 2, '#ffffff', 12, 6.0, 20, 3);
  burst(cx, cy, '#e8f0ff', 18);
  flash = Math.max(flash, 5); shake = Math.max(shake, 6);
}
function speedMul(p) {
  if (!p.c.mech) return 1;
  // DINO SOUL: HayaSoul's +20%; every other soul runs at the roster's pace.
  if (p.c.mech === 'dinosoul') return kohSoul(p).speed || 1;
  // BEAST SOUL: GaoKing runs, GaoMuscle lumbers, GaoGuardian walks at the roster's pace.
  if (p.c.mech === 'poweranimal') return gaoStance(p).speed || 1;
  // DINO GUTS: Abare Mode is the guide's +15%; base form runs at the roster's pace.
  if (p.c.mech === 'dinoguts') return abaStance(p).speed || 1;
  const m = p.mech;
  // TEKKYOUCLAW: the agile close-quarters stance actually moves him faster
  if (p.c.mech === 'imagination') return toqColour(p).walk || 1;
  if (p.c.mech === 'chrono') return m.active > 0 ? 1.2 : 1;
  if (p.c.mech === 'judgement') return m.active > 0 ? 1.12 : 1;
  if (p.c.mech === 'gear')   return m.gear > 1 ? 1.2 : 1;
  if (p.c.mech === 'hunt') {
    let v = m.surge > 0 ? WILD_SPEED : 1;
    // the hunter is faster only when he's bearing down on his prey
    const q = m.prey >= 0 ? players[m.prey] : null;
    if (q && q.stocks > 0 && Math.sign(q.x - p.x) === p.facing) v *= PREY_SPEED;
    return Math.min(1.32, v);
  }
  if (p.c.mech === 'adventurer') return (m.buffType === 'compass' && m.buffTimer > 0) ? ADV_COMPASS_MULT : 1;
  return 1;
}
// Red Racer in 4th gear cannot be hit while his own hitbox is out
function mechInvuln(p) {
  return p.c.mech === 'gear' && p.mech.gear === 4 && p.atk && p.atk.phase === 'ac';
}
function feedInstall(p, amount) {
  if (!p.c.mech) return;
  // a robbed fighter builds nothing while the Lupinranger mark is on them --
  // otherwise the very hit that stole the gauge starts refilling it
  if (mechStolen(p)) return;
  if (p.c.mech === 'install') {
    const before = installTier(p);
    p.mech.meter = Math.min(100, p.mech.meter + amount);
    const t = installTier(p);
    if (t > before) {                                    // tier-up is worth announcing
      p.mech.flash = { sprite: 'ovl' + t, t: 36, total: 36 };   // the sheet's wireframe overlay
      ringFx(p.x, p.y - p.h / 2, t >= 4 ? '#ff5040' : '#40ff80', 30, -1.8, 20, 3);
      burst(p.x, p.y - p.h / 2, t >= 4 ? '#ff5040' : '#40ff80', 14);
      flash = Math.max(flash, 3);
    }
    return;
  }
  // KNIGHT GAUGE. Charged only through kohFeed(), which is where the "Max Form charges
  // nothing while it is up" rule lives. applyHit already feeds damage dealt and damage
  // taken through here, so the guide's two scales are applied to that one amount rather
  // than needing a second call site.
  if (p.c.mech === 'dinosoul') { kohFeed(p, amount); return; }
  if (p.c.mech === 'kanji') {                            // Mojikara builds from battle
    const K = p.mech.kanji !== undefined ? KANJI[p.mech.kanji] : null;
    p.mech.meter = Math.min(100, p.mech.meter + amount * (K && K.id === 'heart' ? 1.5 : 1));
    return;
  }
  if (p.c.mech === 'judgement') {                       // Judgement charges from combat
    if (p.mech.active > 0) return;
    p.mech.meter = Math.min(100, p.mech.meter + amount);
    return;
  }
  // IMAGINATION rides the shared economy: applyHit already feeds 30% of damage dealt and
  // 22% of damage taken through here, which is exactly the split the wiring guide asks
  // for, so the gauge charges off combat without a second call site.
  if (p.c.mech === 'imagination') {
    p.mech.imagination = Math.min(100, p.mech.imagination + amount);
    return;
  }
  // KIKAINOID GEAR rides the same shared economy: applyHit already feeds 30% of damage
  // dealt and 22% of damage taken through here, which is exactly the split the wiring
  // guide asks for, so the ZenKaiju gauge charges off combat with no second call site.
  // It stops charging while the install is running -- the six seconds are the payout.
  if (p.c.mech === 'kikai_gear') {
    if (p.mech.superTimer > 0) return;
    p.mech.zenkaiju = Math.min(100, p.mech.zenkaiju + amount);
    return;
  }
  // BEAST SOUL rides the same shared economy: applyHit already feeds 30% of damage dealt
  // and 22% of damage taken through here, which is exactly the split the wiring guide
  // asks for, so the gauge charges off combat with no second call site. It stops charging
  // while the Beast Awakening runs -- the seven seconds are the payout.
  if (p.c.mech === 'poweranimal') {
    if (p.mech.awakenTimer > 0) return;
    p.mech.soul = Math.min(100, p.mech.soul + amount);
    return;
  }
  // DINO GUTS refuses the shared economy outright. applyHit feeds 30% of damage DEALT
  // through here, and the guide's golden rule is that AbaRed builds none of his gauge
  // that way -- the only ways up are eating a hit and leaking chip through his own
  // guard, both of which call abaGuts() directly. Returning here rather than filtering
  // at the call site keeps the rule where the gauge is.
  if (p.c.mech === 'dinoguts') return;
  if (p.c.mech === 'lucky') {                           // Lucky Stars bank from combat
    const m = p.mech;
    if (m.stars >= LUCKY_MAX_STARS) return;             // full house
    m.starProg += amount;
    while (m.starProg >= LUCKY_STAR_FILL && m.stars < LUCKY_MAX_STARS) {
      m.starProg -= LUCKY_STAR_FILL; m.stars++;
      m.flash = { sprite: 'starmeteor', t: 20, total: 20 };   // "+1 star" pop
      ringFx(p.x, p.y - p.h / 2, '#ffd700', 20, 2.6, 16, 3);
      burst(p.x, p.y - p.h / 2, '#ffd700', 8);
    }
    if (m.stars >= LUCKY_MAX_STARS) m.starProg = 0;
    return;
  }
  if (isBoost(p)) {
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
  if (p.c.mech === 'avataro') {                         // Avataro Change charges from combat
    p.mech.meter = Math.min(100, p.mech.meter + amount * AVATARO_CHARGE);
    return;
  }
  if (p.c.mech === 'beast') {                            // Beast Drive charges the same way
    const before = p.mech.meter;
    p.mech.meter = Math.min(100, p.mech.meter + amount);
    for (const th of [BEAST_COST, BEAST_BURST]) {        // crossing a price point is the news
      if (before < th && p.mech.meter >= th) {
        ringFx(p.x, p.y - p.h / 2, '#b060ff', th === BEAST_BURST ? 40 : 26, -2.0, 20, 3);
        burst(p.x, p.y - p.h / 2, th === BEAST_BURST ? '#d8a0ff' : '#b060ff', th === BEAST_BURST ? 16 : 8);
        if (th === BEAST_BURST) flash = Math.max(flash, 3);
      }
    }
  }
  if (p.c.mech === 'courage') {                          // Courage builds from dealing AND taking hits
    const before = p.mech.meter;
    p.mech.meter = Math.min(100, p.mech.meter + amount);
    if (before < COURAGE_PHOENIX && p.mech.meter >= COURAGE_PHOENIX) {   // crossing into Phoenix range
      ringFx(p.x, p.y - p.h / 2, '#ff8020', 34, -2.0, 20, 3);
      burst(p.x, p.y - p.h / 2, '#ffcc40', 14);
      flash = Math.max(flash, 3);
    }
  }
}
// GO-Red's V-Lancer: the whole Lifeline Tether mechanic lives here.
function fireTether(p) {
  const m = p.mech;
  if (m.cool > 0) return false;
  const mz = muzzle(p);
  // 1) a foe in front of him, roughly on his level: the lance finds them first
  let best = null, bd = Infinity;
  for (const q of players) {
    if (q === p || q.stocks <= 0 || q.invuln > 0 || q.respawnT > 0 || dodgeInv(q) || mechInvuln(q)) continue;
    const dxf = (q.x - p.x) * p.facing;
    if (dxf < 14 || dxf > TETHER_RANGE || Math.abs(q.y - p.y) > 95) continue;
    if (dxf < bd) { bd = dxf; best = q; }
  }
  if (best) {
    m.cool = TETHER_COOL;
    m.line = { x: best.x, y: best.y - best.h * 0.6, t: 14 };
    if (p.grounded) {
      // GROUND: reel the victim in. It's a grab, so it works through shields.
      const siteX = best.x, siteG = groundYAt(siteX);
      if (siteG < H) patches.push({ x: siteX, y: siteG, w: 74, t: 300, owner: p.idx,
                                    color: '#e8e8ec', sprite: 'foam' });   // RESCUE FOAM
      best.x = p.x + p.facing * 56;
      best.vx = 0; best.vy = -2; best.grounded = false;
      best.dmg += 4; best.hitstun = 30;
      best.atk = null; best.shielding = false; best.dodge = null; best.summon = null;
      if (best.c.mech === 'tether') best.mech.zip = null;
      best.anim = 'hurt'; best.animT = 0;
      feedInstall(best, 1);
      hitstop = Math.max(hitstop, 5);
      burst(best.x, best.y - best.h / 2, '#ffd0a0', 8);
    } else {
      // AIR: pull HIMSELF to them -- pursuit tool / recovery off a body
      m.zip = { tx: best.x - p.facing * 30, ty: best.y - 30, t: 11 };
    }
    ringFx(mz.x, mz.y, p.pal.fx, 8, 4, 14, 3);
    streaksFx(mz.x, mz.y, p.facing > 0 ? 0 : Math.PI, 0.3, '#ececf0', 6, 10);
    shake = Math.max(shake, 6);
    return true;
  }
  // 2) airborne with no catch: latch the stage edge instead (tether recovery)
  if (!p.grounded) {
    const st = stageMain();
    const ex = p.x < st.x + st.w / 2 ? st.x : st.x + st.w;
    const d = Math.hypot(ex - p.x, st.y - p.y);
    if (d < TETHER_RANGE + 60 && p.y > st.y - 60) {
      m.cool = TETHER_COOL;
      m.line = { x: ex, y: st.y, t: 14 };
      m.zip = { tx: ex + (p.x < ex ? -8 : 8), ty: st.y - 46, t: 12 };
      ringFx(ex, st.y, '#ececf0', 6, 3, 14, 2);
      streaksFx(mz.x, mz.y, Math.atan2(-(st.y - p.y), ex - p.x), 0.25, '#ececf0', 6, 10);
      return true;
    }
  }
  // 3) whiff: the lance fires, hits nothing, and he has to retract it -- punishable
  m.cool = TETHER_WHIFF_COOL;
  m.line = { x: p.x + p.facing * TETHER_RANGE * 0.6, y: p.y - p.h * 0.6, t: 9 };
  burst(mz.x, mz.y, '#8a8a94', 4);
  return true;
}
function zipping(p) { return p.c.mech === 'tether' && !!p.mech.zip; }
// The Rail Slide outruns the walking clamps for as long as its active frames last.
// Without this it is capped to p.c.speed like any other ground movement, which is
// what made the charge read as a shuffle rather than a train.
function sliding(p) { return (p.slideT || 0) > 0; }
// The claw connected: he has them, so the blast cannot be escaped. Damage is
// applied directly rather than through a projectile -- a projectile spawned at
// point blank on a victim already in hitstun reads as a whiff half the time.
function itadakiPayoff(p, q) {
  const st = p.c.strike;
  p.anim = 'itadaki'; p.animT = 0;
  if (p.atk) { p.atk.paid = true; p.atk.t = Math.max(p.atk.t, 10); }
  q.vx = 0; q.vy = 0;
  applyHit(q, p, st.payoff, q.x, q.y - q.h / 2);
  spawnProjectile(p, Object.assign({}, st.proj, { spawnAt: 0 }));
  p.mech.flash = { sprite: st.icon, t: 44, total: 44 };
  ringFx(q.x, q.y - q.h / 2, p.pal.fx, 56, -2.8, 30, 5);
  ringFx(q.x, q.y - q.h / 2, '#ffffff', 36, -2.2, 22, 4);
  burst(q.x, q.y - q.h / 2, p.pal.fx, 28);
  flash = Math.max(flash, 12); shake = Math.max(shake, 17);
}
// ---- COMMAND GRAB ----
// A grab's defining property is that blocking does not answer it -- that is the whole
// reason grabs exist in a game with a shield button. `grab: true` on a melee def makes
// the hit skip blockHit (see the melee hitbox in updateFight) and run this first, which
// pops the shield and drags the victim to point-blank so the throw lands clean.
//
// Deliberately NOT a hold state. A catch-then-mash grab needs a whole second state
// machine (hold, escape, throw direction) that nothing else in this engine has; the
// reel-in + hit shape below is the same one Go-Red's tether already uses on the ground
// (`zipping`, and the reel-in branch of the tether special), so it reads as an
// established move rather than a new mode.
//
// The cost of beating shields is paid in the frame data: anything carrying `grab`
// should be slow to start and long to recover, because it loses to simply not being
// there. Combat Claw is 14 startup / 28 recovery and burns a Ranger Key.
function seizeVictim(p, q, def) {
  if (q.shielding) {                          // the claw closes on the shield and pops it
    q.shielding = false;
    q.shieldHP = Math.max(0, q.shieldHP - (def.shieldPop || 22));
    ringFx(q.x, q.y - q.h / 2, '#ffffff', 16, 4, 16, 3);
  }
  q.x = p.x + p.facing * (def.pull || 44);
  q.vx = 0; q.vy = 0;
  q.grounded = p.grounded;
  q.atk = null; q.dodge = null; q.summon = null;
  q.anim = 'hurt'; q.animT = 0;
  if (q.c.mech === 'tether') q.mech.zip = null;   // a reeled victim cannot still be reeling
  hitstop = Math.max(hitstop, 4);
  burst(q.x, q.y - q.h / 2, p.pal.fx, 12);
  ringFx(q.x, q.y - q.h / 2, p.pal.fx, 14, 3.0, 16, 3);
  shake = Math.max(shake, 7);
}
// ---- SPLASH ----
// Area damage when a shell is spent, so a mortar threatens the GROUND it lands on and
// not just the body it happens to clip. `splash: <radius>` on a projectile def; the
// blast is a separate weaker hit, so anyone the shell already hit directly is skipped
// via `hitIds` rather than being double-charged.
//
// `splashDmg`/`splashBase`/`splashAng` override the shell's own numbers; unset, the
// blast is SPLASH_FALLOFF of the direct hit -- a shell that lands next to you should
// always be worth less than one that lands on you.
const SPLASH_FALLOFF = 0.55;
function detonate(pr) {
  const r = pr.def.splash;
  if (!r || pr.splashed) return;
  pr.splashed = true;
  // a shell that sailed off the stage is spent, not detonated -- otherwise the screen
  // shakes and flashes for a blast nobody could possibly be standing in
  if (pr.x < -40 || pr.x > W + 40 || pr.y > H + 40) return;
  const owner = players[pr.owner];
  const d = pr.def;
  const blast = { dmg: (d.splashDmg !== undefined ? d.splashDmg : d.dmg * SPLASH_FALLOFF),
                  base: (d.splashBase !== undefined ? d.splashBase : d.base * SPLASH_FALLOFF),
                  scale: d.scale, ang: (d.splashAng !== undefined ? d.splashAng : 74) };
  for (const q of players) {
    if (!q || q.idx === pr.owner || q.stocks <= 0 || q.invuln > 0 || q.respawnT > 0) continue;
    if (dodgeInv(q) || mechInvuln(q)) continue;
    if (pr.hitIds[q.idx]) continue;                  // the shell already got them directly
    const cx = q.x, cy = q.y - q.h / 2;
    if (Math.hypot(cx - pr.x, cy - pr.y) > r) continue;
    if (q.shielding) blockHit(q, owner, blast, cx, cy);
    else applyHit(q, owner, blast, cx, cy);
  }
  ringFx(pr.x, pr.y, pr.fx, r * 0.45, 5, 20, 4);
  ringFx(pr.x, pr.y, '#ffffff', r * 0.28, 4, 14, 3);
  burst(pr.x, pr.y, '#ffd080', 20);
  flash = Math.max(flash, 5); shake = Math.max(shake, 10);
}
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
  m.taught = 0; m.swapT = 0;             // FiveRed's Lesson Plan is banked state too
  // GokaiRed banks Grand Power, so that empties like any other meter. His KEY MASK is
  // inverted state and must NOT be zeroed -- 0 means every key burned, a far harsher
  // punish than any other fighter takes from a steal. It is RESTORED instead. That
  // refunds the cost of his rotation while `grand = 0` removes the payoff, so the steal
  // cancels the rotation rather than amplifying it in either direction.
  m.grand = 0; m.keys = KEY_ALL; m.recharge = [0, 0, 0, 0, 0];
  m.flash = { sprite: 'lupmark', t: 46, total: 46 };
  gainBoost(p, STEAL_SLOTS);
  // he does not stop to admire it -- the dash carries him through and past
  p.atk = null; p.summon = null;
  if (p.anim !== 'dash') { p.anim = 'dash'; p.animT = 0; }
  p.vx = p.facing * 13; p.vy = -2;
  p.invuln = Math.max(p.invuln, 22);
  p.mech.flash = { sprite: 'lupmark', t: 34, total: 34 };
  ringFx(q.x, q.y - q.h / 2, '#ff40a0', 34, -2.2, 20, 4);
  ringFx(p.x, p.y - p.h / 2, '#ffffff', 22, 2.6, 16, 3);
  burst(q.x, q.y - q.h / 2, '#ff40a0', 18);
  flash = Math.max(flash, 7); shake = Math.max(shake, 10);
}
// SHIELD + C fires the mechanic (Chrono Access / Gear Shift). Install has no button.
// `inp` is optional and only Imagination reads it: the Norikae Transfer is the one
// mechanic that picks a target with a DIRECTION rather than cycling, so R-SHIFT+▲ has to
// mean something different from R-SHIFT+▼. Every other branch ignores the argument.
function mechAction(p, inp) {
  const m = p.mech;
  if (mechStolen(p)) return false;          // he has it; you get it back when it lapses
  // NORIKAE TRANSFER CHANGE. Direction picks the colour outright; no direction reverts to
  // the RailSlasher, so there is always a one-input way back to base.
  if (p.c.mech === 'imagination') {
    if (m.swapCd > 0) return false;
    const want = !inp ? 0
      : inp.up ? 1 : inp.left ? 2 : inp.right ? 3 : inp.down ? 4 : 0;
    if (want === (m.colourIdx || 0)) return false;   // already wearing it: not a wasted swap
    m.swapCd = TOQ_SWAP_COOL;
    m.colourIdx = want;
    const k = TOQ_COLOURS[want];
    p.summon = null;                        // stale wind-up art from the old weapon
    m.flash = { sprite: k.icon, t: 26, total: 26 };
    ringFx(p.x, p.y - p.h / 2, k.col, 30, -2.4, 20, 4);
    ringFx(p.x, p.y - p.h / 2, '#ffffff', 18, -1.6, 14, 2);
    burst(p.x, p.y - p.h / 2, k.col, 14);
    flash = Math.max(flash, 3);
    return true;
  }
  // KIKAINOID GEAR SWAP. Direction slots a gear outright; R-SHIFT with no direction
  // ejects back to base, so there is always a one-input way home. R-SHIFT + C at a full
  // ZenKaiju gauge is the Super Zenkaizer install instead, and it is tested first --
  // holding C while tapping R-SHIFT has to install, not eject the gear.
  if (p.c.mech === 'kikai_gear') {
    if (inp && inp.shield) return zenInstall(p);
    if (m.swapCd > 0) return false;
    const want = !inp ? 0
      : inp.down ? ZEN_DIRS.down : inp.right ? ZEN_DIRS.right
      : inp.up ? ZEN_DIRS.up : inp.left ? ZEN_DIRS.left : 0;
    return zenSetGear(p, want);
  }
  // DINO SOUL SLOTTING. Direction slots a soul outright; R-SHIFT with no direction
  // ejects back to TiranoSoul, so there is always a one-input way home. R-SHIFT + shield
  // at a full Knight Gauge is the Max RyusoulRed install instead, and it is tested
  // first -- holding shield while tapping R-SHIFT has to install, not eject the soul.
  if (p.c.mech === 'dinosoul') {
    if (inp && inp.shield) return kohInstall(p);
    if (m.swapCd > 0) return false;
    const want = !inp ? 0
      : inp.up ? KOH_DIRS.up : inp.right ? KOH_DIRS.right
      : inp.down ? KOH_DIRS.down : inp.left ? KOH_DIRS.left : 0;
    return kohSetSoul(p, want);
  }
  // POWER ANIMAL RECONFIGURE. Keyed to a DIRECTION like the other two swaps: UP is
  // GaoGuardian, LEFT is GaoMuscle, and RIGHT -- or DOWN, the guide's failsafe -- is
  // GaoKing, so there is always a one-input way back to base.
  if (p.c.mech === 'poweranimal') {
    if (m.swapCd > 0) return false;
    const want = !inp ? 0
      : inp.up ? GAO_DIRS.up : inp.left ? GAO_DIRS.left
      : inp.right ? GAO_DIRS.right : inp.down ? GAO_DIRS.down : 0;
    return gaoSetStance(p, want);
  }
  if (p.c.mech === 'chrono') {
    if (m.active > 0 || m.cool > 0) return false;
    m.active = CHRONO_DUR;
    m.flash = { sprite: 'clock', t: 30, total: 30 };     // panel 11: ACTIVATE overlay
    // red from the moment it lights, to match the art the overclock swaps his kit to
    ringFx(p.x, p.y - p.h / 2, CHRONO_HOT, 44, -2.4, 22, 4);
    ringFx(p.x, p.y - p.h / 2, '#ffffff', 30, -1.8, 16, 2);
    burst(p.x, p.y - p.h / 2, CHRONO_HOT, 18);
    flash = Math.max(flash, 6);
    return true;
  }
  if (p.c.mech === 'avataro') {                  // AVATARO CHANGE -- transform up a form
    if (m.meter < 100) return false;
    m.meter = 0;
    if (p.c.avataroNext && CHARS[p.c.avataroNext]) {           // Momotaro -> Robotaro
      p.charId = p.c.avataroNext; p.c = CHARS[p.charId];
      p.pal = skinPal(p.charId, p.c.pal, p.skin);
      p.atk = null; p.summon = null; p.anim = 'idle'; p.animT = 0;
      p.invuln = Math.max(p.invuln, 44);
      m.flash = { sprite: 'robogear', t: 40, total: 40 };
      ringFx(p.x, p.y - p.h / 2, '#ffd020', 48, -2.4, 26, 4);
      ringFx(p.x, p.y - p.h / 2, '#ff4040', 32, -1.8, 18, 3);
      burst(p.x, p.y - p.h / 2, '#ffd020', 22);
      flash = Math.max(flash, 9); shake = Math.max(shake, 11);
      return true;
    }
    // top form: GATTAI nova (Onitaijin tease)
    p.invuln = Math.max(p.invuln, 30);
    m.flash = { sprite: 'kishin', t: 44, total: 44 };
    const hb = { x: p.x - 130, y: p.y - p.h - 46, w: 260, h: p.h + 130 };
    for (const q of players) {
      if (q === p || q.stocks <= 0 || q.invuln > 0 || q.respawnT > 0 || dodgeInv(q)) continue;
      if (overlap(hb, hurtboxRect(q))) applyHit(q, p, { dmg: 24, base: 15, scale: 0.24, ang: 54 }, q.x, q.y - q.h / 2);
    }
    ringFx(p.x, p.y - p.h / 2, '#ffd020', 62, -2.6, 32, 5);
    ringFx(p.x, p.y - p.h / 2, '#ffffff', 42, -2.0, 22, 3);
    burst(p.x, p.y - p.h / 2, '#ffd020', 30);
    flash = Math.max(flash, 12); shake = Math.max(shake, 16);
    return true;
  }
  if (p.c.mech === 'lucky') {                    // YOSSHA LUCKY! -- taunt tops up one star
    if (m.cool > 0 || m.stars >= LUCKY_MAX_STARS) return false;
    m.cool = 90;
    m.stars = Math.min(LUCKY_MAX_STARS, m.stars + 1);
    p.anim = 'taunt'; p.animT = 0; p.vx = 0;
    m.flash = { sprite: 'starmeteor', t: 24, total: 24 };
    ringFx(p.x, p.y - p.h / 2, '#ffd700', 22, 3.0, 18, 3);
    burst(p.x, p.y - p.h / 2, '#ffd700', 12);
    flash = Math.max(flash, 3);
    return true;
  }
  if (p.c.mech === 'kaitou') {                   // MAGIC HAND -- seize, then read
    if (m.cool > 0 || p.atk) return false;
    m.cool = INSIGHT_COOL;
    m.win = INSIGHT_DUR;
    m.flash = { sprite: 'lupmark', t: 26, total: 26 };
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
    if (m.active > 0 || m.cool > 0 || m.meter < JUDGE_FULL) return false;
    m.meter = 0;
    m.active = JUDGE_DUR;
    m.flash = { sprite: 'judge', t: 30, total: 30 };
    ringFx(p.x, p.y - p.h / 2, '#40c8ff', 44, -2.4, 22, 4);
    ringFx(p.x, p.y - p.h / 2, '#ff3040', 30, -1.8, 16, 3);
    burst(p.x, p.y - p.h / 2, '#40c8ff', 18);
    flash = Math.max(flash, 6);
    return true;
  }
  if (p.c.mech === 'gear') {
    if (m.lock > 0) return false;
    m.gear = m.gear % 4 + 1;
    if (m.gear > 1) m.lock = GEAR_LOCK;
    const col = ['#888', '#ff8020', '#60a0ff', '#ff3040'][m.gear - 1];
    ringFx(p.x, p.y - p.h / 2, col, 26, -2.0, 18, 3);
    burst(p.x, p.y - p.h / 2, col, 12);
    shake = Math.max(shake, 6);
    return true;
  }
  if (p.c.mech === 'beast') {                  // RINKI ROAR: plant and build Beast Drive
    if (m.cool > 0 || m.meter >= 100) return false;
    m.cool = BEAST_ROAR_COOL;
    feedInstall(p, BEAST_ROAR);
    ringFx(p.x, p.y - p.h / 2, '#b060ff', 18, 2.6, 20, 3);
    burst(p.x, p.y - p.h / 2, '#8a40d0', 10);
    shake = Math.max(shake, 5);
    return true;
  }
  if (p.c.mech === 'courage') {                 // COURAGE BURST: dial the MagiPhone, bank meter
    if (m.cool > 0 || m.meter >= 100) return false;
    m.cool = COURAGE_TAUNT_COOL;
    feedInstall(p, COURAGE_TAUNT);
    p.anim = 'taunt'; p.animT = 0; p.vx = 0;
    ringFx(p.x, p.y - p.h / 2, '#ff8020', 18, 2.6, 20, 3);
    burst(p.x, p.y - p.h / 2, '#ffcc40', 10);
    shake = Math.max(shake, 5);
    return true;
  }
  if (p.c.mech === 'tether') return fireTether(p);   // V-LANCER RESCUE TETHER
  // R-SHIFT + C is PRECIOUS BUFF DEPLOY and R-SHIFT alone is the weapon swap. The
  // shield-held case is tested first for the same reason ZenKaizer's install is:
  // holding C while tapping R-SHIFT has to crack a chest, not swap the sheet.
  if (p.c.mech === 'adventurer') {
    if (inp && inp.shield) {                          // PRECIOUS BUFF DEPLOY
      if (m.cool > 0 || m.cache <= 0) return false;
      m.cool = ADV_BUFF_COOL;
      // whichever chest slot is currently topmost gets cracked open
      m.buffType = ['scale', 'compass', 'box'][m.cache - 1];
      m.buffTimer = ADV_BUFF_DUR;
      m.cache--;
      if (m.buffType === 'box') m.endurance = Math.min(100, m.endurance + ADV_BOX_ENDURANCE);
      ringFx(p.x, p.y - p.h / 2, '#ffd700', 22, 2.4, 18, 3);
      burst(p.x, p.y - p.h / 2, '#ffe066', 12);
      shake = Math.max(shake, 4);
      return true;
    }
    // TOOL SWAP -- Javelin <-> Survi-Blade. On V3 the tool IS the reference sheet, so
    // this swaps his entire animation set AND his Z-chain stats in one action. Free
    // and instant on R-SHIFT; Side-X does the same swap as part of its attack, so
    // there is always a way to change weapons whether or not you want the commitment.
    if (!atlases.boukenred_v2) return false;
    if (p.atk || p.hitstun > 0 || p.dodge) return false;
    advSetTool(p, advOtherTool(p));
    const blade = m.tool === 'blade';
    m.flash = { sprite: blade ? 'brtool_blade' : 'brtool_javelin', t: 24, total: 24 };
    p.anim = 'idle'; p.animT = 0;
    ringFx(p.x, p.y - p.h / 2, blade ? '#40c0ff' : '#ffd040', 22, 2.8, 16, 3);
    burst(p.x, p.y - p.h / 2, blade ? '#40c0ff' : '#ffd040', 10);
    flash = Math.max(flash, 3);
    return true;
  }
  if (p.c.mech === 'kanji') {                         // MOJIKARA RESONANCE
    if (m.meter < 50) return false;
    m.meter -= 50;
    m.kanji = ((m.kanji === undefined ? -1 : m.kanji) + 1) % 4;
    const K = KANJI[m.kanji];
    m.flash = { sprite: K.fx, t: 30, total: 30 };
    ringFx(p.x, p.y - p.h / 2, K.col, 22, 3.0, 18, 3);
    burst(p.x, p.y - p.h / 2, K.col, 12);
    flash = Math.max(flash, 3);
    return true;
  }
  if (p.c.mech === 'ninja') {                         // WIND DASH: reposition, untouchable
    if (m.cool > 0) return false;
    m.cool = 80;
    const st = stageMain();
    p.x = Math.max(st.x - 60, Math.min(st.x + st.w + 60, p.x + p.facing * 115));
    p.invuln = Math.max(p.invuln, 10);
    streaksFx(p.x - p.facing * 40, p.y - 26, p.facing > 0 ? Math.PI : 0, 0.4, '#ff4040', 8, 11);
    burst(p.x, p.y - p.h / 2, '#f0f0f0', 8);
    return true;
  }
  if (p.c.mech === 'soul') {                          // SOUL SWAP
    if (m.cool > 0) return false;
    m.cool = 20;
    m.soulIdx = ((m.soulIdx || 0) + 1) % p.c.souls.length;
    p.summon = null;                                  // stale wind-up art from the old soul
    const s = p.c.souls[m.soulIdx];
    m.flash = { sprite: s.head, t: 26, total: 26 };   // show the new arm
    ringFx(p.x, p.y - p.h / 2, s.col, 20, 3.0, 16, 3);
    burst(p.x, p.y - p.h / 2, s.col, 10);
    flash = Math.max(flash, 3);
    return true;
  }
  if (p.c.mech === 'key') {                           // RANGER KEYS -- spin the Mobirates
    if (m.cool > 0) return false;
    // A dead key cannot be cycled to. With all five burned there is nothing to spin,
    // and the press has to read as "nothing happened" rather than a free swap.
    if (liveKeyCount(p) < 2) return false;
    m.cool = KEY_SWAP_COOL;
    return cycleKey(p, true);
  }
  if (p.c.mech === 'subject') {                       // SUBJECT MODES -- change the timetable
    if (m.cool > 0) return false;
    m.cool = SUBJECT_SWAP_COOL;
    m.subIdx = ((m.subIdx || 0) + 1) % p.c.subjects.length;
    m.swapT = TEACHER_EYE;                            // Teacher's Eye opens here
    p.summon = null;                                  // stale wind-up art from the old subject
    const s = p.c.subjects[m.subIdx];
    m.flash = { sprite: s.icon, t: 26, total: 26 };
    ringFx(p.x, p.y - p.h / 2, s.col, 20, 3.0, 16, 3);
    burst(p.x, p.y - p.h / 2, s.col, 10);
    flash = Math.max(flash, 3);
    return true;
  }
  if (p.c.mech === 'garage') {                        // BOONBOOM GARAGE
    if (m.cool > 0) return false;
    m.cool = GARAGE_COOL;
    const pd = CAR_DEFS[GARAGE[m.next]];
    m.next = (m.next + 1) % GARAGE.length;
    // PATROL: the laser goes out first and stuns; the car follows and launches
    // anyone it catches still stunned.
    if (pd.laser) {
      spawnProjectile(p, { sprite: 'patrolshot', sc: 1.0, dmg: 6, base: 3, scale: 0.03,
                           ang: 12, pv: 20, plife: 40, gravity: 0, spawnAt: 0,
                           pierce: true, stuns: 90 });
      flash = Math.max(flash, 4);
    }
    spawnProjectile(p, pd);
    ringFx(p.x - p.facing * 30, p.y - 20, p.pal.fx, 10, 4, 16, 3);
    shake = Math.max(shake, 6);
    return true;
  }
  if (p.c.mech === 'hunt') {                          // PREDATOR MARK
    if (m.cool > 0) return false;
    let best = null, bd = Infinity;
    for (const q of players) {
      if (q === p || q.stocks <= 0 || q.respawnT > 0) continue;
      const d = Math.abs(q.x - p.x);
      if (d < bd) { bd = d; best = q; }
    }
    if (!best) return false;
    m.cool = PREY_COOL;
    m.prey = best.idx;
    m.preyT = PREY_TIME;
    ringFx(best.x, best.y - best.h - 20, '#ffd040', 14, 2.2, 18, 3);
    burst(best.x, best.y - best.h - 14, '#ffd040', 8);
    streaksFx(p.x, p.y - p.h / 2, Math.atan2(-(best.y - p.y), best.x - p.x), 0.2, '#ffd040', 5, 8);
    return true;
  }
  return false;
}
// The Carranger sheet's gamble: "1ST GEAR ONLY: DOWN SPECIAL IS 'RANDOM SHIFT'."
// He slams the stick and comes up in a random gear 2-4 -- full lockout, no take-backs.
// Once shifted, DOWN+C is Twin Sword Crash again until the lockout drops him to 1st.
function randomShift(p) {
  const m = p.mech;
  m.gear = 2 + Math.floor(Math.random() * 3);
  m.lock = GEAR_LOCK;
  p.atk = { kind: 'shift', def: { st: 8, ac: 2, rc: 14 }, phase: 'st', t: 8, acFrame: 0 };
  p.atkHit = false;
  p.anim = 'attack'; p.animT = 0;
  const col = ['#888', '#ff8020', '#60a0ff', '#ff3040'][m.gear - 1];
  ringFx(p.x, p.y - p.h / 2, '#ffd040', 30, -2.2, 18, 4);
  ringFx(p.x, p.y - p.h / 2, col, 16, 3.5, 20, 3);
  burst(p.x, p.y - p.h / 2, col, 16);
  shake = Math.max(shake, 8); flash = Math.max(flash, 3);
}
function updateMech(p) {
  if (!p.c.mech) return;
  const m = p.mech;
  if (m.flash && --m.flash.t <= 0) m.flash = null;   // sheet-overlay announcements fade here
  if (p.c.mech === 'kanji') {
    const K = kanjiOf(p);
    if (K && K.id === 'heart' && frame % 30 === 0 && p.dmg > 0) p.dmg = Math.max(0, p.dmg - 1);   // \u5fc3 mends
    return;
  }
  // DINO SOUL. The swap lockout and the Max Form timer -- and nothing else, because
  // every other passive is READ live where it is used rather than written here: speed
  // by speedMul(), damage by dmgMul(), weight by weightOf(), the super armour by
  // applyHit's armour branch. The guide's updateMech writes them instead, and doing it
  // that way is what makes its version wrong: `p.velX *= 1.20` every frame compounds
  // 1.2x per tick into an unplayable slide rather than applying a 20% step once.
  if (p.c.mech === 'dinosoul') {
    if (m.swapCd > 0) m.swapCd--;
    if (m.knightT > 0) {
      m.knightT--;
      if (frame % 4 === 0) burst(p.x, p.y - p.h / 2, '#ffd700', 2);
      if (m.knightT === 0) {
        m.flash = { sprite: 'kohrevert', t: 24, total: 24 };
        ringFx(p.x, p.y - p.h / 2, '#ffd700', 26, 3.0, 20, 3);
        burst(p.x, p.y - p.h / 2, '#cfcfcf', 12);
      }
    }
    return;
  }
  if (p.c.mech === 'ninja') { if (m.cool > 0) m.cool--; return; }
  if (p.c.mech === 'chrono') {
    if (m.active > 0) {
      m.active--;
      if (m.active === 0) {
        m.cool = CHRONO_COOL;
        m.flash = { sprite: 'chexp', t: 24, total: 24 };   // panel 11: EXPIRE burst
      }
      if (frame % 3 === 0) {                     // afterimages while overclocked
        p.trail.push({ x: p.x, y: p.y, facing: p.facing, anim: p.anim, animT: p.animT, life: 12 });
        if (p.trail.length > 8) p.trail.shift();
      }
    } else if (m.cool > 0) m.cool--;
  }
  if (p.c.mech === 'judgement') {
    if (m.active > 0) {
      m.active--;
      if (m.active === 0) { m.cool = JUDGE_COOL; m.flash = { sprite: 'judgeaura', t: 24, total: 24 }; }
      if (frame % 4 === 0)
        particles.push({ type: 'spark', x: p.x + (Math.random() - 0.5) * 30, y: p.y - Math.random() * p.h,
          vx: 0, vy: -0.9, life: 14, maxLife: 14, color: Math.random() < 0.5 ? '#40c8ff' : '#ff3040', r: 1.6 });
    } else if (m.cool > 0) m.cool--;
  }
  if (p.c.mech === 'gear') {
    if (m.lock > 0) { m.lock--; if (m.lock === 0 && m.gear > 1) m.gear = 1; }
    // GEAR EFFECT KEYS, straight off the sheet: 2nd = engine flames, 3rd = afterimages,
    // 4th = speed-lines. (The old build showed one generic spark for all three.)
    if (m.gear === 2 && frame % 3 === 0)
      flameFx(p.x - p.facing * 14, p.y - 6, Math.random() < 0.5 ? '#ff8020' : '#ffc040');
    if (m.gear === 3 && frame % 3 === 0) {
      p.trail.push({ x: p.x, y: p.y, facing: p.facing, anim: p.anim, animT: p.animT, life: 12 });
      if (p.trail.length > 8) p.trail.shift();
    }
    if (m.gear === 4 && Math.abs(p.vx) > 1.5 && frame % 2 === 0)
      streaksFx(p.x - p.facing * 20, p.y - 10 - Math.random() * 30,
                p.facing > 0 ? Math.PI : 0, 0.12, '#ffffff', 2, 9);
  }
  if (p.c.mech === 'install') {
    m.tier = installTier(p);
    // ambient data-rain rising off him, denser per tier; red at FULL like the overlay art
    if (m.tier > 0 && frame % (8 - m.tier) === 0) {
      particles.push({ type:'spark', x: p.x + (Math.random() - 0.5) * 30, y: p.y - Math.random() * p.h,
        vx: 0, vy: -0.8, life: 14, maxLife: 14, color: m.tier >= 4 ? '#ff5040' : '#40ff80', r: 1.6 });
    }
  }
  if (p.c.mech === 'beast') {
    if (m.cool > 0) m.cool--;
    m.tier = m.meter >= BEAST_BURST ? 3 : m.meter >= BEAST_SIDE ? 2 : m.meter >= BEAST_COST ? 1 : 0;
    // the aura from the sheet's AURA OVERLAYS row, as particles that scale with meter
    if (m.tier > 0 && frame % (m.tier === 2 ? 3 : 6) === 0) {
      particles.push({ type:'flame', x: p.x + (Math.random() - 0.5) * 26,
        y: p.y - 8 - Math.random() * 40, vx: (Math.random() - 0.5) * 0.8,
        vy: -0.6 - Math.random() * 0.8, life: 12, maxLife: 14,
        color: m.tier === 2 ? '#d8a0ff' : '#8a40d0', r: 2 + Math.random() * 2 });
    }
  }
  // BEAST SOUL. The gauge fills fastest in combat (feedInstall) and trickles in neutral;
  // the Beast Awakening the finisher installs runs itself down from here.
  if (p.c.mech === 'poweranimal') {
    if (m.swapCd > 0) m.swapCd--;
    if (!p.atk && p.hitstun <= 0 && m.soul < 100) m.soul = Math.min(100, m.soul + GAO_BUILD);
    if (m.awakenTimer > 0) {
      m.awakenTimer--;
      if (m.awakenTimer === 0) {
        p.summon = null;
        ringFx(p.x, p.y - p.h / 2, gaoStance(p).col, 40, 2.4, 22, 4);
        burst(p.x, p.y - p.h / 2, '#ffffff', 18);
        flash = Math.max(flash, 5);
      } else if (frame % 4 === 0) {
        // the sheet's POWER STANCES aura, as particles in the live configuration's colour
        particles.push({ type:'flame', x: p.x + (Math.random() - 0.5) * 28,
          y: p.y - 8 - Math.random() * 44, vx: (Math.random() - 0.5) * 0.8,
          vy: -0.6 - Math.random() * 0.8, life: 13, maxLife: 15,
          color: gaoStance(p).tint, r: 2 + Math.random() * 2 });
      }
    }
  }
  // DINO GUTS. The gauge itself is fed from applyHit and blockHit; what runs here is the
  // stance machine it drives and the two things Abare Mode does every frame.
  if (p.c.mech === 'dinoguts') {
    // The brace holds while the input does, then runs out. holdBrace() refreshes the
    // window BEFORE the decrement, so a held brace never dips to 0 and re-triggers the
    // whiff freeze; releasing simply stops the refresh and the last window ticks away.
    if (m.abaBraceT > 0) {
      holdBrace(p, holdingDownSpecial(p), 'abaBraceT', ABA_BRACE_DUR, m.abaHoldCap || 0);
      m.abaBraceT--;
      if (m.abaBraceT <= 0) {
        m.holdT = 0;
        // The cooldown runs from the moment he LETS GO. Started at launch it would tick
        // away underneath a five-second hold and he could brace again immediately.
        p.spCool2 = Math.max(p.spCool2, m.abaHoldCool || 0);
        // Whiffing a brace is punishable, exactly as the other braces are. Held or
        // tapped, the freeze is the same -- the hold buys time, not safety.
        p.stunT = Math.max(p.stunT, 12);
      } else if (frame % 4 === 0) {
        ringFx(p.x, p.y - p.h / 2, '#ff8030', 16, -1.4, 9, 2);
      }
    }
    if ((m.abaIdx || 0) === 0) {
      // Half a gauge erupts, exactly as the guide's updateMech does. It is automatic
      // rather than an input because the whole point of the character is that the
      // OPPONENT decides when he transforms.
      if ((m.guts || 0) >= ABA_GUTS_NEED) {
        abaSetStance(p, 1);
        m.abaTimer = ABA_ABARE_DUR;
        for (let i = 0; i < 10; i++)
          particles.push({ type:'spark', x: p.x + (Math.random() - 0.5) * 34,
            y: p.y - Math.random() * p.h, vx: (Math.random() - 0.5) * 2, vy: -1.6,
            life: 16, maxLife: 16, color: '#fff0c0', r: 2 });
        shake = Math.max(shake, 10);
      }
    } else {
      if (m.abaTimer > 0) m.abaTimer--;
      if (m.abaTimer <= 0) {
        // Spent. The gauge empties with the mode, so he has to earn the next one the
        // same way -- by being hit.
        abaSetStance(p, 0);
        m.guts = 0;
        for (let i = 0; i < 8; i++)
          particles.push({ type:'spark', x: p.x + (Math.random() - 0.5) * 30,
            y: p.y - 6 - Math.random() * 34, vx: 0, vy: -0.7,
            life: 18, maxLife: 18, color: '#9a9aa4', r: 2 });
      } else {
        if (frame % 4 === 0)
          particles.push({ type:'flame', x: p.x + (Math.random() - 0.5) * 28,
            y: p.y - 8 - Math.random() * 44, vx: (Math.random() - 0.5) * 0.9,
            vy: -0.7 - Math.random() * 0.8, life: 13, maxLife: 15,
            color: Math.random() < 0.5 ? '#ff6018' : '#ffd070', r: 2 + Math.random() * 2 });
        // SPIKED RUN. The bone spikes make his sprint a contact hitbox, re-armed every
        // ABA_SPIKE_TICK frames so running THROUGH someone is a shred rather than one
        // hit per pass. Gated on `anim === 'run'` rather than on speed so a knockback
        // slide cannot deal damage he never asked to deal.
        if (p.anim === 'run' && !p.atk && p.hitstun <= 0 && frame % ABA_SPIKE_TICK === 0) {
          const hb = hurtboxRect(p);
          for (const q of players) {
            if (q === p || q.stocks <= 0 || q.invuln > 0 || q.respawnT > 0 || dodgeInv(q)) continue;
            if (!overlap(hb, hurtboxRect(q))) continue;
            applyHit(q, p, { dmg: ABA_SPIKE_DMG, base: 2, scale: 0.02, ang: 45 },
                     q.x, q.y - q.h / 2);
            burst(q.x, q.y - q.h / 2, '#ffffff', 6);
          }
        }
      }
    }
  }
  if (p.c.mech === 'courage') {
    if (m.cool > 0) m.cool--;
    if (frame % 60 === 0) m.meter = Math.min(100, m.meter + 1);   // +1/sec trickle in neutral
    // the flame aura from the sheet's AURA OVERLAYS row, once he's Phoenix-ready
    if (m.meter >= COURAGE_PHOENIX && frame % 5 === 0) {
      particles.push({ type:'flame', x: p.x + (Math.random() - 0.5) * 26,
        y: p.y - 8 - Math.random() * 40, vx: (Math.random() - 0.5) * 0.8,
        vy: -0.6 - Math.random() * 0.8, life: 12, maxLife: 14,
        color: '#ff8020', r: 2 + Math.random() * 2 });
    }
  }
  if (p.c.mech === 'adventurer') {
    if (m.cool > 0) m.cool--;                                 // buff-activation lockout
    if (!p.atk && frame % 12 === 0) m.endurance = Math.min(100, m.endurance + 1);  // ~5/sec in neutral
    if (m.buffTimer > 0) {
      m.buffTimer--;
      if (m.buffTimer === 0) m.buffType = null;
    }
    if (m.acceltector > 0) {
      m.acceltector--;
      if (frame % 4 === 0) {
        particles.push({ type:'flame', x: p.x + (Math.random() - 0.5) * 30,
          y: p.y - 10 - Math.random() * 44, vx: (Math.random() - 0.5) * 0.6,
          vy: -0.5 - Math.random() * 0.7, life: 14, maxLife: 16,
          color: '#ffd700', r: 2 + Math.random() * 2 });
      }
    }
  }
  if (p.c.mech === 'imagination') {
    if (m.swapCd > 0) m.swapCd--;
    // The failsafe wears off on its own -- being stuck untransformed forever would be a
    // death sentence, and the punch is supposed to be the way out of it.
    if (m.demorphT > 0 && --m.demorphT === 0) {
      m.demorphed = false;
      ringFx(p.x, p.y - p.h / 2, toqColour(p).col, 34, -2.2, 20, 4);
      burst(p.x, p.y - p.h / 2, '#ffffff', 14);
    }
    // Imagination builds passively, but only in neutral: standing in an attack or eating
    // hitstun does not count as imagining anything.
    if (!p.atk && p.hitstun <= 0 && p.stunT <= 0 && !m.demorphed)
      m.imagination = Math.min(100, m.imagination + TOQ_BUILD);
    if (m.hyperTimer > 0) {
      m.hyperTimer--;
      // golden star field around the armour, off the sheet's Hyper rows
      if (frame % 3 === 0)
        particles.push({ type:'spark', x: p.x + (Math.random() - 0.5) * 34,
          y: p.y - Math.random() * p.h, vx: (Math.random() - 0.5) * 0.6, vy: -0.9,
          life: 16, maxLife: 16, color: Math.random() < 0.5 ? '#ffd700' : '#fff2a0', r: 2 });
      if (m.hyperTimer === 0) burst(p.x, p.y - p.h / 2, '#ffd700', 16);
    }
    // the spectral engine trail grows with the gauge, so a full meter reads at a glance
    if (m.imagination >= 100 && frame % 6 === 0)
      ringFx(p.x, p.y - p.h / 2, toqColour(p).col, 26, 1.8, 12, 2);
  }
  if (p.c.mech === 'kikai_gear') {
    if (m.swapCd > 0) m.swapCd--;               // the 15f Geartlinger lockout
    // SUPER ZENKAIZER. Six seconds, then the armour ejects on its own and every stat it
    // changed goes back with it -- weightOf(), zenTakenMul() and zenKit() all read the
    // timer live, so clearing it IS the revert.
    if (m.superTimer > 0) {
      m.superTimer--;
      // green-and-silver sparks off the DragonCaesar plate, per the wiring guide
      if (frame % 2 === 0)
        particles.push({ type:'spark', x: p.x + (Math.random() - 0.5) * 36,
          y: p.y - Math.random() * p.h, vx: (Math.random() - 0.5) * 0.7, vy: -0.9,
          life: 16, maxLife: 16, color: Math.random() < 0.5 ? '#40ff70' : '#dfe4ea', r: 2 });
      if (m.superTimer === 0) zenEject(p);
    } else {
      // The ZenKaiju gauge builds passively, but only in neutral: standing in an attack
      // or eating hitstun does not count as building anything.
      if (!p.atk && p.hitstun <= 0 && p.stunT <= 0)
        m.zenkaiju = Math.min(100, m.zenkaiju + ZEN_BUILD);
      // the slotted gear sheds its own colour, so the stance reads without the HUD
      const g = zenGear(p);
      if (g.id !== 'base' && frame % 5 === 0)
        particles.push({ type:'spark', x: p.x + (Math.random() - 0.5) * 30,
          y: p.y - Math.random() * p.h, vx: 0, vy: -0.7, life: 13, maxLife: 13,
          color: g.tint, r: 1.7 });
      if (m.zenkaiju >= ZEN_SUPER_NEED && frame % 6 === 0)
        ringFx(p.x, p.y - p.h / 2, '#40ff70', 26, 1.8, 12, 2);
    }
  }
  if (m.marked > 0) {
    m.marked--;
    if (frame % 18 === 0) ringFx(p.x, p.y - p.h / 2, '#ff40a0', 20, 1.6, 10, 2);
    if (m.marked === 0) burst(p.x, p.y - p.h / 2, '#8a8a94', 8);
  }
  if (isBoost(p)) {
    if (m.cool > 0) m.cool--;
    if (m.win > 0) m.win--;
    if (m.slots < BOOST_MAX) {
      m.prog++;
      if (m.prog >= BOOST_TICK[p.c.mech] * BOOST_FILL) { m.prog = 0; gainBoost(p, 1); }
    } else m.prog = 0;
    return;
  }
  if (p.c.mech === 'lucky' && m.cool > 0) m.cool--;
  if (p.c.mech === 'garage' && m.cool > 0) m.cool--;
  if (p.c.mech === 'soul' && m.cool > 0) m.cool--;
  if (p.c.mech === 'key') {
    if (m.cool > 0) m.cool--;
    for (let i = 0; i < m.recharge.length; i++) {
      if (m.recharge[i] <= 0) continue;
      if (--m.recharge[i] > 0) continue;
      m.keys |= (1 << i);                    // the key comes back live
      const k = p.c.keys[i];
      ringFx(p.x, p.y - p.h / 2, k.col, 14, 2.2, 14, 2);
    }
    // armed and dangerous: the assembled buster shows on him while Grand Power is full
    if (grandArmed(p) && frame % 5 === 0) {
      particles.push({ type:'spark', x: p.x + (Math.random() - 0.5) * 30,
        y: p.y - 10 - Math.random() * 46, vx: 0, vy: -1.0,
        life: 14, maxLife: 14, color: '#ffd040', r: 2.0 });
    }
  }
  if (p.c.mech === 'subject') {
    if (m.cool > 0) m.cool--;
    if (m.swapT > 0) m.swapT--;              // the Teacher's Eye window closing
    // the active subject's colour trails off him so the swap is readable at a glance
    if (m.swapT > 0 && frame % 4 === 0) {
      const s = p.c.subjects[m.subIdx || 0];
      particles.push({ type:'spark', x: p.x + (Math.random() - 0.5) * 28,
        y: p.y - 8 - Math.random() * 42, vx: 0, vy: -0.9,
        life: 12, maxLife: 12, color: s.col, r: 1.8 });
    }
  }
  if (p.c.mech === 'hunt') {
    if (m.cool > 0) m.cool--;
    if (m.surge > 0) {
      m.surge--;
      if (frame % 3 === 0) flameFx(p.x + (Math.random() - 0.5) * 24, p.y - Math.random() * p.h, '#ffd040');
    }
    if (m.preyT > 0) {
      m.preyT--;
      const q = players[m.prey];
      if (m.preyT === 0 || !q || q.stocks <= 0) { m.prey = -1; m.preyT = 0; }
    }
  }
  if (p.c.mech === 'tether') {
    if (m.cool > 0) m.cool--;
    if (m.line && --m.line.t <= 0) m.line = null;
    if (m.zip) {                                 // reeling himself along the cable
      m.zip.t--;
      const dx = m.zip.tx - p.x, dy = m.zip.ty - p.y;
      const tt = Math.max(2, m.zip.t);
      p.vx = Math.max(-26, Math.min(26, dx / tt * 2));
      p.vy = Math.max(-26, Math.min(26, dy / tt * 2));
      if (frame % 2 === 0) flameFx(p.x, p.y - p.h / 2, '#ececf0');
      if (m.zip.t <= 0 || Math.hypot(dx, dy) < 26) m.zip = null;
    }
  }
}

// ---------------- CPU AI ----------------
function nearestFoe(p) {
  let best = null, bd = Infinity;
  for (const q of players) {
    if (q === p || q.stocks <= 0 || q.respawnT > 0) continue;
    // without this a CPU walks up to its own teammate and swings at a body it cannot
    // damage, forever -- team attack being off makes the target permanently "alive"
    if (!friendlyFire && sameTeam(p, q)) continue;
    const d = Math.hypot(q.x - p.x, (q.y - p.y) * 0.6);
    if (d < bd) { bd = d; best = q; }
  }
  return best;
}
function cpuThink(p) {
  const I = emptyInput();
  let foe = nearestFoe(p);
  // a hunter with a live mark ignores everyone else and runs down the prey
  if (p.c.mech === 'hunt' && p.mech.prey >= 0) {
    const q = players[p.mech.prey];
    if (q && q.stocks > 0 && q.respawnT === 0) foe = q;
  }
  if (!foe || foe.stocks <= 0) return I;
  const ai = p.ai;
  const dx = foe.x - p.x, adx = Math.abs(dx), dy = foe.y - p.y;
  const stage = stageMain();
  const offL = p.x < stage.x, offR = p.x > stage.x + stage.w;

  // --- survival first: get back to stage ---
  if ((offL || offR) && !p.grounded) {
    // GO-Red carries a rescue cable for exactly this moment
    if (p.c.mech === 'tether' && p.mech.cool === 0 && !p.mech.zip &&
        p.y > stage.y - 60 && p.y < stage.y + 140) {
      I.shield = true; I.tapSpecial = true;
      return I;
    }
    if (offL) I.right = true; else I.left = true;
    if (p.vy > 2 && p.jumps > 0) I.tapUp = true;
    else if (p.vy > 0 && p.jumps === 0 && !p.usedRecovery && p.y > stage.y - 80) {
      I.up = true; I.tapSpecial = true;
    }
    // glider characters stretch the trip home by riding the board / boot jets
    else if (p.c.recovery.glide && p.usedRecovery && p.vy > 0 && p.glideT > 0) I.up = true;
    return I;
  }
  // committed defense window
  if (ai.shieldT > 0) { ai.shieldT--; I.shield = true; return I; }
  // hesitation windows make it watchable/beatable
  if (ai.wait > 0) { ai.wait--; return I; }
  if (Math.random() < 0.012) { ai.wait = 8 + Math.random() * 22 | 0; return I; }

  // --- react to incoming attacks: shield, roll away, or spot dodge ---
  const threat = foe.atk && foe.atk.phase !== 'rc' && adx < 150 && Math.abs(dy) < 80;
  if (threat && p.grounded && p.shieldHP > 25 && Math.random() < 0.16) {
    const r = Math.random();
    I.shield = true;
    if (r < 0.5) ai.shieldT = 12 + Math.random() * 12 | 0;          // hold shield
    else if (r < 0.8) { if (dx > 0) I.tapLeft = true; else I.tapRight = true; }  // roll away
    else I.tapDown = true;                                          // spot dodge
    return I;
  }

  // --- approach ---
  if (adx > 52) { if (dx > 0) I.right = true; else I.left = true; }
  // in range but facing the wrong way: turn toward the foe
  else if ((dx > 0 && p.facing < 0) || (dx < 0 && p.facing > 0)) {
    if (dx > 0) I.right = true; else I.left = true;
  }
  // don't walk off the stage chasing an offstage foe
  if (p.grounded) {
    if (I.left  && p.x < stage.x + 24 && foe.x < stage.x) I.left = false;
    if (I.right && p.x > stage.x + stage.w - 24 && foe.x > stage.x + stage.w) I.right = false;
  }
  // chase vertically
  if (dy < -80 && p.grounded && Math.random() < 0.07) I.tapUp = true;
  if (dy > 60 && p.grounded && p.y < 500 && Math.random() < 0.06) I.down = true;
  // occasional retreat hop
  if (adx < 60 && Math.random() < 0.008) { I.tapUp = true; if (dx > 0) I.left = true; else I.right = true; }

  // --- signature mechanic: pop it when it's up and a fight is happening ---
  if (p.c.mech && p.grounded && !p.atk && adx < 460) {
    const m = p.mech;
    const wantChrono = p.c.mech === 'chrono' && m.active === 0 && m.cool === 0;
    const wantGear   = p.c.mech === 'gear' && m.lock === 0 && m.gear !== 4;
    // roar when there's breathing room; the meter is worth more than one poke
    const wantBeast  = p.c.mech === 'beast' && m.cool === 0 && m.meter < 100 && adx > 200;
    // no mark out and one off cooldown: pick a victim
    const wantMark   = p.c.mech === 'hunt' && m.cool === 0 && m.prey < 0;
    const wantCar    = p.c.mech === 'garage' && m.cool === 0;
    const wantSoul   = p.c.mech === 'soul' && m.cool === 0 && Math.random() < 0.35;
    const wantKanji  = p.c.mech === 'kanji' && m.meter >= 50;
    const wantDash   = p.c.mech === 'ninja' && m.cool === 0 && adx < 90 && Math.random() < 0.3;
    const wantRead   = isBoost(p) && m.cool === 0 && m.win === 0 && adx < 220;
    // Avataro Change: at a full gauge, transform Momotaro -> Robotaro as soon as it's
    // safe (the stronger form is always worth it); at the top form, only fire the
    // Gattai nova when a foe is close enough to be caught in it.
    const wantAvataro = p.c.mech === 'avataro' && m.meter >= 100 &&
                        (!p.c.avataroTop || adx < 150);
    // transform is a big, reliable payoff -- don't gate it behind the slow 5% roll
    if (wantAvataro && Math.random() < (p.c.avataroTop ? 0.12 : 0.4)) {
      I.tapMech = true;
      return I;
    }
    if ((wantChrono || wantGear || wantBeast || wantMark || wantCar || wantSoul || wantKanji || wantDash || wantRead) && Math.random() < 0.05) {
      I.tapMech = true;                         // the dedicated mechanic key
      return I;
    }
    // the tether yank wants a victim in lance range, facing the right way
    const facingFoeT = (dx > 0 && p.facing > 0) || (dx < 0 && p.facing < 0);
    if (p.c.mech === 'tether' && m.cool === 0 && facingFoeT &&
        adx > 80 && adx < 280 && Math.abs(dy) < 80 && Math.random() < 0.05) {
      I.tapMech = true;
      return I;
    }
    // NORIKAE TRANSFER. This is the one mechanic keyed to a DIRECTION rather than a
    // cycle, so it cannot ride the shared want-list above: that block fires tapMech on
    // whatever direction the approach code already set, which would make every transfer
    // read as green. Pick the colour for the situation, then state the direction outright.
    if (p.c.mech === 'imagination' && m.swapCd <= 0 && !m.demorphed && Math.random() < 0.04) {
      const wantIdx = adx > 300 ? 1              // out of reach -> blue HomeTrigger, zoning
                    : foe.shielding ? 2          // turtling -> yellow ShingouHammer, block-stun
                    : adx < 90 ? 4               // in his face -> pink TekkyouClaw, speed
                    : 3;                         // mid -> green TunnelAx, damage
      if (wantIdx !== (m.colourIdx || 0)) {
        I.left = I.right = I.up = I.down = false;
        if (wantIdx === 1) I.up = true;
        else if (wantIdx === 2) I.left = true;
        else if (wantIdx === 3) I.right = true;
        else if (wantIdx === 4) I.down = true;
        I.tapMech = true;
        return I;
      }
    }
    // POWER ANIMAL RECONFIGURE. Keyed to a DIRECTION like the other two swaps, and it
    // cannot ride the shared want-list above for the same reason: that block fires
    // tapMech on whatever direction the approach code already set, which would make every
    // reconfigure read as GaoKing. Pick the configuration for the situation, then state
    // the direction outright.
    if (p.c.mech === 'poweranimal' && m.swapCd <= 0 && m.awakenTimer <= 0 &&
        Math.random() < 0.04) {
      const wantIdx = adx > 320 ? GAO_DIRS.up          // out of reach -> Guardian zoning
                    : foe.shielding ? GAO_DIRS.left    // turtling -> Muscle, shield-break
                    : foe.dmg > 70 ? GAO_DIRS.left     // softened up -> Muscle, damage
                    : GAO_DIRS.right;                  // otherwise -> King, speed
      if (wantIdx !== (m.stanceIdx || 0)) {
        I.left = I.right = I.up = I.down = false;
        if (wantIdx === GAO_DIRS.up) I.up = true;
        else if (wantIdx === GAO_DIRS.left) I.left = true;
        else I.right = true;
        I.tapMech = true;
        return I;
      }
    }
    // KIKAINOID GEAR. Keyed to a DIRECTION like the Norikae Transfer, and for the same
    // reason it cannot ride the shared want-list above: that block fires tapMech on
    // whatever direction the approach code already set, which would make every swap read
    // as whichever way he happened to be walking. Pick the gear for the situation, then
    // state the direction outright.
    //
    // R-SHIFT + C is the Super install, and it is tested FIRST -- a full gauge is worth
    // more than any gear, and holding C while tapping R-SHIFT has to install rather than
    // swap. It is only worth spending when a foe is close enough to be hit during the six
    // seconds; the finisher branch further down prefers Z+X when he is also lined up.
    if (p.c.mech === 'kikai_gear') {
      const m2 = p.mech;
      // ...but only when the finisher is NOT the better use of the same gauge: this
      // block returns before the attack section runs, so an ungated install would mean
      // the CPU could never reach Z+X at all.
      const linedUp = ((dx > 0 && p.facing > 0) || (dx < 0 && p.facing < 0)) &&
                      Math.abs(dy) < 90 && adx < 560;
      if (m2.superTimer <= 0 && m2.zenkaiju >= ZEN_SUPER_NEED && adx < 320 &&
          (p.spCoolK > 0 || !linedUp) && Math.random() < 0.25) {
        I.left = I.right = I.up = I.down = false;
        I.shield = true;                       // R-SHIFT + C
        I.tapMech = true;
        return I;
      }
      if (m2.superTimer <= 0 && m2.swapCd <= 0 && Math.random() < 0.04) {
        // Read the situation, not just the distance. The middle band splits on the foe's
        // damage because that is where the two heavy gears actually differ: Vroon opens
        // a fresh opponent up by crushing the guard and burying them, Juran finishes a
        // softened one. Gating Vroon on `foe.shielding` alone -- the obvious reading of
        // "guard crusher" -- never fired: a CPU opponent almost never holds shield.
        const wantIdx = adx > 300 ? ZEN_DIRS.up            // out of reach -> Magine homes
                      : adx < 90 ? ZEN_DIRS.right          // in his face -> Gaon, fast multi-hit
                      : (foe.shielding || foe.dmg < 60) ? ZEN_DIRS.left   // fresh -> Vroon
                      : ZEN_DIRS.down;                     // softened up -> Juran, damage
        if (wantIdx !== (m2.gearIdx || 0)) {
          I.left = I.right = I.up = I.down = false;
          if (wantIdx === ZEN_DIRS.down) I.down = true;
          else if (wantIdx === ZEN_DIRS.right) I.right = true;
          else if (wantIdx === ZEN_DIRS.up) I.up = true;
          else if (wantIdx === ZEN_DIRS.left) I.left = true;
          I.tapMech = true;
          return I;
        }
      }
    }
    // DINO SOUL SLOTTING. Keyed to a DIRECTION like the three swaps above, and it cannot
    // ride the shared want-list either, for the same reason: that block fires tapMech on
    // whatever direction the approach code already set, which would make every slot read
    // as whichever way he happened to be walking.
    //
    // R-SHIFT + SHIELD is the Max Form install, tested FIRST -- a full Knight Gauge is
    // worth more than any soul, and holding shield while tapping R-SHIFT has to install
    // rather than eject back to TiranoSoul. Only worth spending with a foe close enough
    // to be hit during the six seconds.
    if (p.c.mech === 'dinosoul') {
      const m3 = p.mech;
      if (m3.knightT <= 0 && (m3.knight || 0) >= 100 && adx < 320 && Math.random() < 0.25) {
        I.left = I.right = I.up = I.down = false;
        I.shield = true;                       // R-SHIFT + SHIELD
        I.tapMech = true;
        return I;
      }
      if (m3.knightT <= 0 && m3.swapCd <= 0 && Math.random() < 0.04) {
        // Read the situation the way the gear block does. OmoSoul answers being worn
        // down rather than any particular range, so it is gated on his OWN damage; the
        // rest split on distance, and the close band splits again on the foe's.
        //
        // AnkyloSoul is NOT gated on `foe.shielding` alone -- the obvious reading of a
        // shield-breaker, and the exact trap the gear block above documents: a CPU
        // opponent almost never holds shield, so that branch never fires and the soul is
        // dead content. Measured over three 9000-frame matchups it was the one soul the
        // CPU never slotted. Gating it on a FRESH opponent as well is what gives it a
        // real window, and it is the right read anyway -- crushing the guard is how you
        // open someone up, not how you finish them.
        const wantIdx = p.dmg > 90 ? KOH_DIRS.left           // hurting -> Omo, -15% taken
                      : adx > 300 ? KOH_DIRS.right           // out of reach -> Haya, speed
                      : adx > 150 ? KOH_DIRS.up              // mid -> Tricera, disjointed reach
                      : (foe.shielding || foe.dmg < 60) ? KOH_DIRS.down   // fresh -> Ankylo
                      : 0;                                   // softened up -> Tirano, damage
        if (wantIdx !== (m3.kohIdx || 0)) {
          I.left = I.right = I.up = I.down = false;
          if (wantIdx === KOH_DIRS.up) I.up = true;
          else if (wantIdx === KOH_DIRS.right) I.right = true;
          else if (wantIdx === KOH_DIRS.down) I.down = true;
          else if (wantIdx === KOH_DIRS.left) I.left = true;
          I.tapMech = true;                    // no direction at all ejects to TiranoSoul
          return I;
        }
      }
    }
  }

  // --- attacks (only when facing the foe) ---
  const facingFoe = (dx > 0 && p.facing > 0) || (dx < 0 && p.facing < 0);
  // HYPER LAST TRAIN CRASH. Z and X on the SAME frame -- every other AI branch returns
  // one button, so without this the CPU can never reach his finisher at all. Fired
  // facing the foe and roughly on his level, since the express travels horizontally.
  if (p.c.mech === 'imagination' && p.spCoolK <= 0 && p.mech.imagination >= TOQ_HYPER_NEED &&
      !p.mech.demorphed && facingFoe && Math.abs(dy) < 90 && adx < 620 && Math.random() < 0.09) {
    I.tapLight = true; I.tapSpecial = true;
    return I;
  }
  // SUPER ZENKAI SUPER KICK. Same two-button problem, same answer: every other AI branch
  // returns one button, so without this the CPU can never reach his finisher. Preferred
  // over the plain R-SHIFT+C install when he is lined up, because it installs the armour
  // AND throws the Tenlance through them.
  if (p.c.mech === 'kikai_gear' && p.spCoolK <= 0 && p.mech.zenkaiju >= ZEN_SUPER_NEED &&
      facingFoe && Math.abs(dy) < 90 && adx < 560 && Math.random() < 0.10) {
    I.tapLight = true; I.tapSpecial = true;
    return I;
  }
  // The Power Animal finisher. Same two-button problem as the other two, same answer:
  // every other AI branch returns one button, so without this the CPU never reaches it.
  // Fired facing the foe and roughly on his level, since all three travel horizontally.
  if (p.c.mech === 'poweranimal' && p.spCoolK <= 0 && p.mech.soul >= GAO_AWAKEN_NEED &&
      facingFoe && Math.abs(dy) < 90 && adx < 600 && Math.random() < 0.10) {
    I.tapLight = true; I.tapSpecial = true;
    return I;
  }
  // Beast Drive specials cost meter -- don't wave an empty wallet around
  const spReady = p.spCool <= 0 && (p.c.mech !== 'beast' || p.mech.meter >= BEAST_COST);
  const sp2Ready = p.spCool2 <= 0 && (p.c.mech !== 'beast' || p.mech.meter >= BEAST_BURST);
  // side specials are dash-range punishes: closing distance, facing the foe
  if (p.c.sspecial && p.spCool3 <= 0 && facingFoe && p.grounded &&
      (p.c.mech !== 'beast' || p.mech.meter >= BEAST_SIDE) &&
      adx > 110 && adx < 300 && Math.abs(dy) < 60 && Math.random() < 0.05) {
    I.tapSpecial = true; I[dx > 0 ? 'right' : 'left'] = true;
    return I;
  }
  // Ryusoul's directional specials each have a job: Brachio at mid-range, the
  // finish on a wounded foe, Ptera as anti-air, the equipped soul everywhere else.
  if (p.c.souls) {
    if (p.spCoolS <= 0 && facingFoe && Math.abs(dy) < 70 && adx > 150 && adx < 470 && Math.random() < 0.05) {
      I.tapSpecial = true; if (dx > 0) I.right = true; else I.left = true; return I;
    }
    if (p.spCool2 <= 0 && facingFoe && foe.dmg > 85 && adx < 140 && Math.abs(dy) < 60 && Math.random() < 0.06) {
      I.tapSpecial = true; I.down = true; return I;
    }
    if (p.spCoolU <= 0 && dy < -70 && adx < 90 && p.grounded && Math.random() < 0.05) {
      I.tapSpecial = true; I.up = true; return I;
    }
    if (spReady && facingFoe && Math.abs(dy) < 75 && adx < 400 && Math.random() < 0.10) {
      I.tapSpecial = true;
      return I;
    }
  }
  // GekiViolet spends the meter where each tier bites: rush at mid-range, the
  // wolves on a wounded foe, the Ascent as anti-air, the cannon with a runway.
  if (p.c.beastkit) {
    const meter = p.mech.meter;
    if (p.spCool3 <= 0 && meter >= BEAST_SIDE && facingFoe && Math.abs(dy) < 70 &&
        adx > 110 && adx < 340 && Math.random() < 0.05) {
      I.tapSpecial = true; if (dx > 0) I.right = true; else I.left = true; return I;
    }
    if (p.spCool2 <= 0 && meter >= BEAST_BURST && facingFoe && foe.dmg > 55 &&
        adx < 420 && Math.abs(dy) < 70 && Math.random() < 0.06) {
      I.tapSpecial = true; I.down = true; return I;
    }
    if (p.spCoolU <= 0 && dy < -70 && adx < 90 && p.grounded && Math.random() < 0.05) {
      I.tapSpecial = true; I.up = true; return I;
    }
    if (p.spCool <= 0 && meter >= BEAST_COST && facingFoe && Math.abs(dy) < 70 &&
        adx > 120 && adx < 560 && Math.random() < 0.09) {
      I.tapSpecial = true; return I;
    }
  }
  if (p.c.strike && p.grounded && boostFull(p) && p.spCoolK <= 0 &&
      facingFoe && adx < 300 && Math.abs(dy) < 80 && Math.random() < 0.09) {
    I.tapSpecial = true;                        // BACK+X: hold away from the target
    if (dx > 0) I.left = true; else I.right = true;
    return I;
  }
  if (p.c.dirkit) {
    const st = p.mech.stocks || 0;
    if (p.c.downspec && p.c.downspec.counter && st > 0 && p.spCool2 <= 0 &&
        foe.atk && adx < 120 && Math.abs(dy) < 60 && Math.random() < 0.10) {
      I.tapSpecial = true; I.down = true; return I;   // Kawarimi reads the swing
    }
    if (p.c.downspec && !p.c.downspec.counter && p.spCool2 <= 0 && adx < 85 &&
        Math.abs(dy) < 60 && Math.random() < 0.08) {
      I.tapSpecial = true; I.down = true; return I;   // the 360 sheath when crowded
    }
    if (p.spCool3 <= 0 && facingFoe && Math.abs(dy) < 70 && adx > 100 && adx < 330 && Math.random() < 0.05) {
      I.tapSpecial = true; if (dx > 0) I.right = true; else I.left = true; return I;
    }
    if (p.spCoolU <= 0 && dy < -70 && adx < 90 && p.grounded && Math.random() < 0.05) {
      I.tapSpecial = true; I.up = true; return I;
    }
    if (p.spCool <= 0 && facingFoe && Math.abs(dy) < 70 && adx > 140 && adx < 600 && Math.random() < 0.08) {
      I.tapSpecial = true; return I;
    }
  }
  // GokaiRed spends. The CPU has to be willing to burn keys or it never reaches a Grand
  // Power, but it must not dump all five instantly either -- so a burn wants the foe
  // actually in range, while the free shot and the hook carry the neutral game.
  if (p.c.keykit) {
    const m = p.mech;
    // cash out the moment the buster is armed and they are anywhere near
    if (grandArmed(p) && p.spCool2 <= 0 && adx < 190 && Math.abs(dy) < 80) {
      I.tapSpecial = true; I.down = true; return I;
    }
    // cycle off a dead key, or shop for a different mode between commitments
    if (m.cool <= 0 && liveKeyCount(p) > 1 && Math.random() < 0.05) {
      I.tapMech = true; return I;
    }
    // burn one only when it will actually connect -- every buster here is close range
    // apart from the blade and the mortar, and the gatling wants to be point blank
    if (p.spCool2 <= 0 && keyLive(p, m.keyIdx || 0) && adx < 150 && Math.abs(dy) < 70 &&
        Math.random() < 0.09) {
      I.tapSpecial = true; I.down = true; return I;
    }
    if (p.spCool3 <= 0 && facingFoe && Math.abs(dy) < 70 && adx > 120 && adx < 400 && Math.random() < 0.06) {
      I.tapSpecial = true; if (dx > 0) I.right = true; else I.left = true; return I;   // SABER HOOK
    }
    if (p.spCoolU <= 0 && dy < -70 && adx < 90 && p.grounded && Math.random() < 0.05) {
      I.tapSpecial = true; I.up = true; return I;
    }
    if (p.spCool <= 0 && facingFoe && Math.abs(dy) < 70 && adx > 140 && adx < 620 && Math.random() < 0.10) {
      I.tapSpecial = true; return I;                        // GOKAI CHANGE shot -- free
    }
  }
  // FiveRed teaches breadth: the CPU rotates the timetable on its own, then leans on
  // whichever tool the current subject handed it. It swaps most eagerly when it still
  // has siblings to get out of the staff room.
  if (p.c.subjectkit) {
    const m = p.mech;
    const cur = curSubject(p);
    const done = (m.taught & cur.bit) !== 0;
    // Rotating at random reaches about 2 of 5 taught and never assembles the full
    // Fiveman shot. Teaching is per-subject, so the CPU has to be deliberate: move
    // off a subject it has already taught, and stay on one it has not until the
    // lesson lands.
    if (m.cool <= 0 && popcount(m.taught) < 5 && Math.random() < (done ? 0.06 : 0.004)) {
      I.tapMech = true; return I;
    }
    const dn = cur.down;
    // an untaught subject is worth pressing for -- both of its specials mark it
    const eager = done ? 1 : 3;
    if (p.spCool2 <= 0 && dn.counter && foe.atk && adx < 120 && Math.abs(dy) < 60 && Math.random() < 0.10 * eager) {
      I.tapSpecial = true; I.down = true; return I;      // the counter reads the swing
    }
    if (p.spCool2 <= 0 && dn.reflect && adx > 150 && Math.abs(dy) < 70 && Math.random() < 0.05 * eager) {
      I.tapSpecial = true; I.down = true; return I;      // the mirror wants range to matter
    }
    if (p.spCool2 <= 0 && dn.armor && adx < 110 && Math.abs(dy) < 60 && Math.random() < 0.06 * eager) {
      I.tapSpecial = true; I.down = true; return I;      // brace when they are on top of him
    }
    if (p.spCool3 <= 0 && facingFoe && Math.abs(dy) < 70 && adx > 100 && adx < 360 && Math.random() < 0.08 * eager) {
      I.tapSpecial = true; if (dx > 0) I.right = true; else I.left = true; return I;
    }
    if (p.spCoolU <= 0 && dy < -70 && adx < 90 && p.grounded && Math.random() < 0.05) {
      I.tapSpecial = true; I.up = true; return I;
    }
    if (p.spCool <= 0 && facingFoe && Math.abs(dy) < 70 && adx > 140 && adx < 620 && Math.random() < 0.08) {
      I.tapSpecial = true; return I;
    }
    // a full assembly is worth walking into range for
    if (popcount(m.taught) >= 4 && facingFoe && adx < 150 && Math.abs(dy) < 75 && Math.random() < 0.10) {
      I.tapLight = true; if (dx > 0) I.right = true; else I.left = true; return I;
    }
  }
  const sp2 = p.c.special2;

  // DOWN+C is the melee special: it wants to be in your face. Boon's Circle Finish
  // hits all round him, so he doesn't need to be facing anyone to throw it.
  if (!p.c.souls && !p.c.beastkit && !p.c.dirkit && !p.c.subjectkit && !p.c.keykit && sp2Ready && Math.abs(dy) < 80 && (facingFoe || sp2.around)) {
    const reach = sp2.around ? 70 : 100;
    if (adx < reach && Math.random() < 0.13) {
      I.tapSpecial = true; I.down = true;      // hold down = melee special
      return I;
    }
  }
  // C is the summon: it wants a runway (Ryusoul handled above, soul by soul)
  if (!p.c.souls && !p.c.beastkit && !p.c.dirkit && !p.c.subjectkit && !p.c.keykit && facingFoe && spReady && Math.abs(dy) < 70 && adx > 90 && adx < 620 && Math.random() < 0.10) {
    I.tapSpecial = true;
    return I;
  }
  if (facingFoe && adx < 95 && Math.abs(dy) < 75) {
    const r = Math.random();
    if (r < 0.09) I.tapLight = true;
    else if (r < 0.14) { I.tapLight = true; if (dx > 0) I.right = true; else I.left = true; }   // the tilt heavy
    else if (r < 0.18 && spReady) I.tapSpecial = true;
  }
  return I;
}

// ---------------- STATE ----------------
// MATCH SETUP rows, addressed by name. CONTROLS opens the device panel rather than
// cycling in place -- per-slot binding plus a live pad readout is more than a row of
// text can carry, and the readout is the only way to check a pad without starting a match.
const SETUP_ROWS = ['mode', 'fighters', 'humans', 'teams', 'stage', 'hazards', 'hud', 'audio', 'controls', 'start'];
// MODE is a three-way cycle rather than a boolean now. It stays one row because the screen
// is already at ten and an eleventh would run into the slot strip -- and because the lab
// really is a mode you start, not a setting you carry into a match.
const SETUP_MODES = ['versus', 'training', 'lab'];
const SETUP_MODE_NAMES = ['VERSUS', 'TRAINING', 'ANIM LAB'];
let setupModeIdx = 0;
// The match-setup row geometry, in one place so the layout assert in roster_test.js
// can read it instead of keeping its own copy -- the previous assert hardcoded a
// different pitch and a 4-row menu, and had stopped describing this screen entirely.
// The pitch tightened again when AUDIO and CONTROLS made it ten rows: 40px boxes on a
// 44px pitch put the last row's foot at 570, still clear of the slot strip at 586.
const MENU = { ROW_TOP: 134, ROW_PITCH: 44, ROW_H: 40, SLOT_STRIP_Y: 586,
               LABEL_DY: 20, HINT_DY: 34 };
let screen = 'mode';
let mode = '1p';
let trainSetup = false;   // MODE row toggle on the setup screen
let showBoxes = false;     // H in training: draw hurt/hit boxes
let trainPause = false;    // ENTER in any fight (or P in training): freeze; O steps one frame
let cursors = [0, 1, 2, 0];
let skinSel = [-1, -1, -1, -1];     // -1 = ORIGINAL; \u25b2/\u25bc cycles the alternates
let locked = [false, false, false, false];
let pickIdx = 0;                    // which slot is currently choosing
let showMoves = false;              // the movelist card (X at select, M in pause)
let movesFor = 0;                   // whose fighter the pause-menu card shows
let players = [], projectiles = [], particles = [], patches = [];
// Red Ressha Vault engines currently parked on the stage. Each one is also pushed onto
// PLATFORMS as a solid, so it has to be taken off both lists when it expires.
let resshas = [];
// Rainbow Platform Vault platforms, on exactly the same terms as the vault engines above.
let rainbows = [];
let hitstop = 0, shake = 0, flash = 0, frame = 0, winner = -1;
let countdown = 0;   // fighters drop in and settle before anyone can swing

// ---------------- TEAMS ----------------
// 'off' is a free-for-all: every fighter is their own team, and sameTeam() is false
// for any two distinct players, so every guard below collapses to the old behaviour.
let teamMode = 'off';                  // 'off' | '2v2' | '3v1'
let friendlyFire = false;              // Smash's default: team attack off, toggleable
const TEAM_MODES = ['off', '2v2', '3v1'];
const TEAM_COLORS = ['#ff4040', '#4080ff'];
const TEAM_NAMES = ['RED', 'BLUE'];
// slot -> team for each format. A slot beyond the current fighterCount is ignored.
const TEAM_LAYOUTS = { '2v2': [0, 1, 0, 1], '3v1': [0, 0, 0, 1] };
// Two fighters are teammates only when a team format is live AND they are not the
// same player -- p is never its own teammate, or self-damage would stop working.
function sameTeam(a, b) {
  return teamMode !== 'off' && a !== b && a.team >= 0 && a.team === b.team;
}
function teamsOn() { return teamMode !== 'off'; }
// what the ring / HUD accent should be: the team colour in team play, else the slot's
function slotColor(i) {
  const p = players[i];
  return (teamsOn() && p && p.team >= 0) ? TEAM_COLORS[p.team] : SLOT_COLORS[i];
}
// A KO is only credited to the last attacker if the hit was recent. Without this,
// getting tapped once and then walking off a ledge a minute later hands someone a KO
// they did not earn -- and every self-destruct would be miscredited.
const KO_CREDIT_FRAMES = 300;          // 5s at 60fps
// Wins / KOs / falls carried across matches until the page reloads, indexed by slot.
let sessionTally = [0, 1, 2, 3].map(() => ({ wins: 0, kos: 0, falls: 0, sds: 0 }));
// Snapshot taken the instant the match ends, so the results panel is not re-reading
// live player state that particles and respawn timers are still mutating underneath it.
let winScreen = null;

// A handful of sheets drew a victory row; most did not. Take the best one available and
// let the caller fall back to a staged idle for the rest of the cast.
//
// "Available" is not the same as "usable". HurricaneRed's `win` is [60x71, 16x38] -- the
// second frame is a slicing fragment, and since the podium holds on the final frame it
// would freeze on the fragment and render him a third the height of his teammate. So a
// candidate is rejected unless its frames are consistent with each other and roughly
// idle-sized. That drops `win` and picks up his `stockpose`, which is a real pose, and
// the rule generalises to whatever the next sheet happens to slice badly.
const WIN_ANIMS = ['victory', 'win', 'taunt', 'stockpose'];
function winAnimFor(id) {
  const at = atlases[id];
  if (!at) return null;
  const idleH = (at.data.anims.idle && at.data.anims.idle.length)
    ? Math.max(...at.data.anims.idle.map(f => f.h)) : 0;
  for (const k of WIN_ANIMS) {
    const fr = at.data.anims[k];
    if (!fr || !fr.length) continue;
    const hi = Math.max(...fr.map(f => f.h));
    if (idleH && hi < idleH * 0.6) continue;         // whole row is undersized
    if (fr.some(f => f.h < hi * 0.55)) continue;     // a fragment snuck into the row
    return k;
  }
  return null;
}
function endMatch() {
  sfx('win');
  const champs = winner < 0 ? []
    : (teamsOn() ? players.filter(p => p.team === players[winner].team) : [players[winner]]);
  for (const p of champs) sessionTally[p.idx].wins++;
  for (const p of players) {
    const t = sessionTally[p.idx];
    t.kos += p.kos; t.falls += p.falls; t.sds += p.sds;
  }
  winScreen = {
    t: 0,
    champs: champs.map(p => p.idx),
    team: champs.length && teamsOn() ? champs[0].team : -1,
    rows: players.map(p => ({
      idx: p.idx, name: p.c.name, charId: p.charId, skin: p.skin,
      kos: p.kos, falls: p.falls, sds: p.sds, dealt: Math.round(p.dealt),
      alive: p.stocks > 0, team: p.team,
    })),
  };
  // one celebratory pop per winner, on the frame the match is decided
  for (const p of champs) {
    ringFx(p.x, p.y - p.h / 2, p.pal.fx, 10, 8, 34, 5);
    burst(p.x, p.y - p.h / 2, '#ffd040', 24);
  }
}
function updateWinScreen() { if (winScreen) winScreen.t++; }

let fighterCount = 2;     // 2-4 on the stage
let humanCount = 1;       // 0 = watch mode; slots 0/1 are keyboard, 2/3 are gamepads

function isCpuSlot(i) { return i >= humanCount; }
function slotLabel(i) { return isCpuSlot(i) ? 'CPU ' + (i + 1) : 'P' + (i + 1); }

// ---------------- PLAYER ----------------
const SPAWNS = {
  2: [[460, 300], [820, 300]],
  3: [[400, 300], [640, 240], [880, 300]],
  4: [[380, 300], [560, 240], [720, 240], [900, 300]],
};
const SLOT_COLORS = ['#ff4040', '#4080ff', '#ffd040', '#40e070'];

function makePlayer(idx, charId, skin, isCpu, dev) {
  const c = CHARS[charId];
  const n = players.length ? players.length : fighterCount;
  // A stage can publish its own spawn pools -- Final Frontier would drop you straight into
  // the chasm on the shared table. Anything it doesn't cover falls back to the defaults.
  const pool = (stageDef().spawns && stageDef().spawns[fighterCount]) || SPAWNS[fighterCount] || SPAWNS[2];
  const sp = pool[idx] || [640, 300];
  return {
    idx, charId, c, skin, pal: skinPal(charId, c.pal, skin), cpu: !!isCpu,
    dev: dev || null,          // control device id, or null for a CPU / the training dummy
    x: sp[0], y: sp[1], vx: 0, vy: 0,
    w: 40, h: 64, facing: sp[0] < 640 ? 1 : -1,
    grounded: false, jumps: c.airjumps, usedRecovery: false, glideT: 0, gliding: false,
    dmg: 0, stocks: CFG.stocks,
    atk: null, atkHit: false,
    hitstun: 0, invuln: 120, respawnT: 0,
    shieldHP: CFG.shieldMax, shielding: false, stunT: 0,
    dodge: null, airDodged: false, trail: [],
    spCool: 0, spCool2: 0, spCool3: 0, spCoolS: 0, spCoolU: 0, spCoolK: 0, summon: null, lastHitBy: -1, slowT: 0,
    burnT: 0, burnBy: -1,          // Red Ressha burn: frames left, and who lit it
    gateT: 0,                      // Stop-Signal Guard: frames the crossing gate is up
    slideT: 0,                     // Rail Slide: frames left of the ride (see sliding())
    // Zenkaizer. `secchanT`/`secchanKind` are the shared absorb window Secchan Alert and
    // the Magine Illusion both run on; `floatT` is the low-gravity status Magine's
    // normals leave on whoever they connect with, and lives on the VICTIM.
    secchanT: 0, secchanKind: 'secchan', secchanAnim: null, floatT: 0,

    // -1 means no team. lastHitT ages the KO credit; see KO_CREDIT_FRAMES.
    team: -1, lastHitT: -99999,
    kos: 0, falls: 0, sds: 0, dealt: 0,
    primed: 0, carried: null, convoy: null,
    zip: null, zipHit: null, ak: null, combo: { stage: -1, win: 0 }, usedSideB: false,
    counterT: 0, kawa: null, counterDef: null, reflectT: 0, reflectHit: false,
    anim: 'idle', animT: 0,
    ai: { wait: 0, shieldT: 0 },
    mech: freshMech(c),
    inp: emptyInput(),
  };
}

// Give duplicate picks different colours automatically, using the skins we pulled off
// the PALETTE SWAP panels. Two Ryusouls should never be the same red.
function assignSkins() {
  const out = [];
  for (let i = 0; i < fighterCount; i++) {
    let s = skinSel[i];
    const nAlts = skinsFor(ROSTER[cursors[i]]).length;
    // identical fighter in an identical colour: bump the later pick to the next alt.
    // only bump when the fighter actually HAS alternates -- a fighter with none
    // (e.g. Don) can't be recoloured, so leave the clash rather than loop forever.
    // the `guard` cap is a hard stop: at most one full cycle through the alts, so
    // the loop can never hang even if every colour is already taken.
    if (nAlts > 0) {
      for (let j = 0; j < i; j++) {
        let guard = 0;
        while (cursors[j] === cursors[i] && out[j] === s && guard++ <= nAlts) {
          s = s >= nAlts - 1 ? -1 : s + 1;
        }
      }
    }
    out.push(s);
  }
  return out;
}

function startFight() {
  PLATFORMS = STAGES[stageId].plats.slice();   // see the declaration: this is mutated in play
  resshas = []; rainbows = [];
  WALLS = STAGES[stageId].walls || [];
  initStage();                          // before makePlayer: spawn pools are read off the stage
  players = [];
  const skins = assignSkins();
  for (let i = 0; i < fighterCount; i++) {
    let isCpu = i >= humanCount;
    let dev = null;
    if (!isCpu) {
      dev = devices[i];
      // a slot bound to a pad nobody plugged in plays itself rather than standing there
      if (!devConnected(dev)) { isCpu = true; dev = null; }
    }
    if (mode === 'training' && i === 1) isCpu = false;   // the dummy: no CPU, no device
    players.push(makePlayer(i, ROSTER[cursors[i]], skins[i], isCpu, dev));
    if (mode === 'training' && i === 1) players[1].dev = null;
  }
  // makePlayer builds its mech state inline, so the opening-frame rules are applied here
  // rather than in initMech (which only runs on a training reset).
  for (const p of players) mechMatchStart(p);
  // Teams are stamped after the roster exists so the layout can be clamped to the
  // slots actually in play. Training is always a free-for-all -- the dummy is a prop.
  const layout = (mode === 'training') ? null : TEAM_LAYOUTS[teamMode];
  for (const p of players) p.team = layout ? layout[p.idx] : -1;
  projectiles = []; particles = []; patches = []; cameos = []; winner = -1; frame = 0; flash = 0;
  // The stage list was copied fresh above, so any engine left parked by the last match is
  // already off PLATFORMS; this drops the bookkeeping that went with it.
  resshas = []; rainbows = [];
  winScreen = null;
  resetCamera();
  countdown = mode === 'training' ? 45 : 180;   // 3s at 60fps; training drops you in fast
  for (const p of players) spawnRing(p);
  screen = 'fight';
}

// ---------------- COMBAT ----------------
// BoukenRed's Tool-Swap: which move-kit is live right now. Only combo/crouchatk
// actually have separate art per tool (Row 2A Boukenbo vs Row 2B Survi-Blade;
// heavy/airs are single unified rows), so this MERGES the active tool's
// overrides onto the base def rather than replacing it outright. Every other
// fighter has no toolKits, so this is a no-op that returns p.c unchanged --
// zero behavior change for the other 17.
function zKit(p) {
  // Zenkaizer's normals are re-pointed by the slotted Kikainoid Gear and again by the
  // Super install, which is the same merge BoukenRed's tool kits do one level deeper.
  if (isZen(p)) return zenKit(p);
  // GaoRed's are re-pointed by the active Power Animal configuration, the same way.
  if (isGao(p)) return gaoKit(p);
  const kit = p.c.toolKits && p.c.toolKits[p.mech.tool];
  return kit ? Object.assign({}, p.c, kit) : p.c;
}
function startAttack(p, kind, defOverride) {
  // Zenkaizer resolves EVERY normal through the merged kit, not just the heavies: the
  // slotted gear and the Super install redraw the whole Z column, so the bare-jab
  // fallback has to answer with the gear's jab too.
  let def = defOverride || ((kind === 'heavy' || isZen(p) || isGao(p)) ? zKit(p)[kind] : p.c[kind]);
  if (!def) return false;
  // GAON GEAR: the golden claw-gauntlets shave ZEN_GAON_RC frames off every normal's
  // recovery, which is what lets the flurries chain. Specials keep their own recovery --
  // the gauntlets speed his hands up, not the Geartlinger.
  if (isZen(p) && (kind === 'light' || kind === 'heavy')) {
    const rcCut = zenGear(p).rcCut;
    if (rcCut && def.rc > rcCut) def = Object.assign({}, def, { rc: def.rc - rcCut });
  }
  // IMAGINATION PUNCH. While the transformation is blown, his Z is not a sword any more --
  // at half a gauge it becomes one slow, hugely committed untransformed running punch that
  // shatters guards. It costs the gauge whether or not it lands, which is what stops it
  // being a free replacement for the jab.
  if (isToq(p) && p.mech.demorphed && kind === 'light' &&
      p.mech.imagination >= TOQ_PUNCH_COST) {
    p.mech.imagination = 0;
    def = TOQ_PUNCH;
    kind = 'heavy';
    p.vx = p.facing * 7;
    flash = Math.max(flash, 6); shake = Math.max(shake, 9);
    ringFx(p.x, p.y - p.h / 2, '#ffffff', 34, -2.4, 22, 4);
    burst(p.x, p.y - p.h / 2, '#ffd040', 18);
  }
  // the Earth Cannon is sized by the Lesson Plan before anything reads its frames
  if (def.lessonScaled) def = lessonScale(p, def);
  if (kind === 'special' || kind === 'special2' || kind === 'sspecial' || kind === 'strike') {
    const cd = kind === 'special' ? 'spCool' : kind === 'special2' ? 'spCool2'
             : kind === 'sspecial' ? 'spCool3' : 'spCoolK';
    if (p[cd] > 0) return false;             // still recharging
    if (p.c.mech === 'beast') {              // Beast Drive is the real price tag
      const cost = kind === 'special' ? BEAST_COST : kind === 'sspecial' ? BEAST_SIDE : BEAST_BURST;
      if (p.mech.meter < cost) return false;
      p.mech.meter -= cost;
    }
    if (p.c.mech === 'courage') {            // Spell Codes are billed straight to Courage
      const cost = kind === 'special' ? COURAGE_NEUTRAL : kind === 'sspecial' ? COURAGE_SIDE : COURAGE_PHOENIX;
      if (p.mech.meter < cost) return false;
      p.mech.meter -= cost;
    }
    if (p.c.mech === 'adventurer') {         // Endurance is the toll for every tool trick
      const cost = kind === 'special' ? ADV_NEUTRAL : kind === 'sspecial' ? ADV_SIDE : ADV_DOWN;
      if (p.mech.endurance < cost) return false;
      // gate checked against endurance BEFORE this move spends it, per the guide
      const armorReady = kind === 'special2' && (p.mech.endurance >= ADV_ACCEL_THRESH || p.mech.cache >= 1);
      p.mech.endurance -= cost;
      // TOOL SWAP: Side-X swaps the weapon mid-move, which on V3 means swapping the
      // whole sheet. advSetTool keeps `tool` and `weaponSheet` from ever disagreeing.
      if (kind === 'sspecial') advSetTool(p, advOtherTool(p));
      if (armorReady) p.mech.acceltector = ADV_ACCEL_DUR;
    }
    p[cd] = def.cool;
    flash = Math.max(flash, 4);
    shake = Math.max(shake, 5);
    const m = muzzle(p);
    // fxGlow, not pal.fx: the launch ring sits right on top of the special's own art,
    // so an inscribed ShinkenRed would fire a blue arc out of a red flash
    ringFx(m.x, m.y, fxGlow(p), 40, -2.0, 16, 4);
    burst(m.x, m.y, fxGlow(p), 12);
    // the ranged specials build their summon in-hand during the wind-up; the melee
    // ones flash their weapon FX on the active frames instead
    // `noSummon` suppresses the in-hand wind-up. Normally showing the round forming
    // is the telegraph, but when the projectile art is huge -- the Gokai Galleon is
    // 508px -- parking it at the muzzle for the whole startup reads as a static frame
    // stuck to the fighter, and the move's own animation is already the telegraph.
    if (!def.melee && !def.noSummon) p.summon = { sprite: resolveFx(p, def.sprite), sc: def.sc, t: 0, total: def.st };
  }
  // COMPASS BOARD: reflexes are quicker for 4 seconds, on anything he throws
  const advQuick = (p.c.mech === 'adventurer' && p.mech.buffType === 'compass' && p.mech.buffTimer > 0)
    ? ADV_COMPASS_STARTUP : 0;
  // Normals get their sound from the hit that lands; specials announce themselves on
  // the startup frame, because a whiffed special is a commitment the room should hear.
  if (kind !== 'light' && kind !== 'heavy' && kind !== 'combo' && kind !== 'crouchatk') sfx('special');
  p.atk = { kind, def, phase: 'st', t: Math.max(1, def.st - advQuick), acFrame: 0 };
  p.atkHit = false;
  const hat = atlasOf(p);
  p.anim = (def.anim && hat && hat.data.anims[def.anim] && hat.data.anims[def.anim].length) ? def.anim
    : (kind === 'heavy' && hat && hat.data.anims.heavy && hat.data.anims.heavy.length) ? 'heavy' : 'attack';
  p.animT = 0;
  if (def.cameo) spawnCameo(p, def.cameo);   // Avataro teammate teleports in for the beat
  // FiveRed's Earth Cannon brings however many siblings have taught this stock, so
  // they arrive as a list and are spaced into a firing line behind him.
  if (def.cameos) def.cameos.forEach((k, i) => spawnCameo(p, k, -64 - i * 24));
  return true;
}
// Ryusoul's ground Z is an auto-combo: each stage buffers into the next.
function startCombo(p, idx) {
  let i = idx;
  const combo = zKit(p).combo;
  if (i === undefined) {
    i = (p.combo && p.combo.win > 0 && p.combo.stage < combo.length - 1) ? p.combo.stage + 1 : 0;
  }
  const def = combo[i];
  if (startAttack(p, 'light', def)) {
    p.atk.comboIdx = i;
    p.combo = { stage: i, win: 0 };
    if (def.lunge) p.vx = p.facing * def.lunge * 0.6;
  }
}
// Directional air normals off the sheet: N/F/B/U/D-air.
function startAir(p, inp, hv) {
  const A = zKit(p).airs;
  const def = inp.down ? A.d : inp.up ? A.u :
    ((inp.left && p.facing > 0) || (inp.right && p.facing < 0)) ? A.b :
    (inp.left || inp.right) ? A.f : (hv ? A.f : A.n);
  startAttack(p, 'light', def);
}
// C routes by direction for Ryusoul: soul art, Brachio zip, Ptera rise, All Knight Finish.
function ryusoulSpecial(p, inp) {
  if (inp.up) {                                        // PTERA WING SLASH
    if (p.spCoolU > 0) return false;
    if (!p.grounded && p.usedRecovery) return false;
    const wasAir = !p.grounded;
    const u = p.c.upspec;
    p.spCoolU = u.cool;
    startAttack(p, 'light', u);
    p.atk.ptera = true;
    p.vy = wasAir ? -13.5 : -14.5;
    p.vx = p.facing * (wasAir ? 7.5 : 5.5);
    p.grounded = false;
    if (wasAir) p.usedRecovery = true;
    streaksFx(p.x, p.y - 20, Math.PI / 2, 0.7, '#ff70b0', 12, 9);
    ringFx(p.x, p.y - 20, '#ff70b0', 10, 4, 18, 3);
    return true;
  }
  if (inp.down) {                                      // ALL KNIGHT FINISH
    if (p.spCool2 > 0) return false;
    p.spCool2 = p.c.finish.cool;
    startAllKnight(p);
    return true;
  }
  if (inp.left || inp.right) {                         // BRACHIO BUSTER zip
    if (p.spCoolS > 0) return false;
    if (!p.grounded && p.usedSideB) return false;
    p.facing = inp.left ? -1 : 1;
    const s = p.c.side;
    p.spCoolS = s.cool;
    if (!p.grounded) p.usedSideB = true;
    startAttack(p, 'light', s);
    p.atk.kind = 'sideb';
    p.summon = { sprite: 'brahead', sc: 0.7, t: 0, total: s.st };
    return true;
  }
  if (p.spCool > 0) return false;                      // equipped Dino Soul
  const soul = p.c.souls[p.mech.soulIdx || 0];
  const sdef = (!p.grounded && soul.a) ? soul.a : soul.g;
  const def = Object.assign({ cool: soul.cool, sc: 0.6 }, sdef);
  def.sprite = soul.head;
  startAttack(p, 'special', def);
  return true;
}
// C routes by direction for GekiViolet. startAttack's beast branch prices each cast:
// special = 25, sspecial = 50, special2 = 100 -- exactly the sheet's meter tiers.
function beastSpecial(p, inp) {
  if (inp.up) {                                        // WOLF SPIRIT ASCENT (free)
    if (p.spCoolU > 0) return false;
    if (!p.grounded && p.usedRecovery) return false;
    const wasAir = !p.grounded;
    const u = p.c.upspec;
    p.spCoolU = u.cool;
    startAttack(p, 'light', u);
    p.atk.ptera = true;                                // same wing-assist float
    p.vy = wasAir ? -13.5 : -15;
    p.vx = p.facing * (wasAir ? 6.5 : 4.5);
    p.grounded = false;
    if (wasAir) p.usedRecovery = true;
    streaksFx(p.x, p.y - 20, Math.PI / 2, 0.7, '#b060ff', 12, 9);
    ringFx(p.x, p.y - 20, '#b060ff', 10, 4, 18, 3);
    return true;
  }
  if (inp.down) return startAttack(p, 'special2', p.c.burstspec);   // WOLF PACK (100%)
  if (inp.left || inp.right) {                          // FERAL RUSH (50%)
    p.facing = inp.left ? -1 : 1;
    return startAttack(p, 'sspecial', p.c.side);
  }
  return startAttack(p, 'special', p.c.neutral);        // HOWL CANNON (25%)
}
// X routes by direction for the dirkit fighters (ShinkenRed, HurricaneRed).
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
function dirSpecialCore(p, inp) {
  if (inp.up) {                                          // the rising recovery special
    if (p.spCoolU > 0) return false;
    if (!p.grounded && p.usedRecovery) return false;
    // Zenkaizer's rising special is the RAINBOW PLATFORM VAULT, or the ZENKAIJU DRILL
    // once the install is on. zenUp() resolves which through the merged kit.
    const upDef = isZen(p) ? zenUp(p) : isGao(p) ? gaoUp(p) : isAba(p) ? abaUp(p)
                : isKoh(p) ? kohUp(p) : p.c.upspec;
    // an airOnly rising special still has to answer on the ground, or the input
    // reads as broken -- so it hops first and performs the move out of the hop
    if (upDef.airOnly && p.grounded) {
      if (!upDef.hopCancel) return false;
      p.grounded = false;
      p.vy = -6.5;
    }
    const wasAir = !p.grounded;
    const u = upDef;
    p.spCoolU = u.cool;
    startAttack(p, 'light', u);
    p.atk.ptera = true;
    p.vy = wasAir ? -13 : -14.5;
    p.vx = p.facing * (wasAir ? 6 : 4);
    p.grounded = false;
    if (wasAir) p.usedRecovery = true;
    // RED RESSHA VAULT: the engine he kicks off is a real solid, not a backdrop
    if (u.ressha) spawnRessha(p);
    // RAINBOW PLATFORM VAULT: the same idea in rainbow -- a flashing solid under his
    // boots that launches whoever is standing where it appears.
    if (u.rainbow) spawnRainbow(p);
    streaksFx(p.x, p.y - 20, Math.PI / 2, 0.7, p.pal.fx, 12, 9);
    ringFx(p.x, p.y - 20, p.pal.fx, 10, 4, 18, 3);
    return true;
  }
  if (inp.down) {
    // the two cyclones are the same input split by where he is standing: the RISE
    // is a grounded anti-air column, the BOOST is the airborne spin
    const dsp = isZen(p) ? zenDown(p) : isGao(p) ? gaoDown(p) : isAba(p) ? abaDown(p)
              : isKoh(p) ? kohDown(p)
              : (!p.grounded && p.c.downAir) ? p.c.downAir : p.c.downspec;
    if (dsp.groundOnly && !p.grounded) return false;
    if (dsp.airOnly && p.grounded) return false;
    // ABARE BRACE CHARGE. Not an absorb window and not a hitbox -- it is 30 frames of
    // standing there WANTING to be hit: Dino Guts pays 1.5x and hitstun is halved (both
    // read off `abaBraceT` in applyHit). It goes through the same no-startAttack path
    // the braces use because there is nothing to swing.
    if (dsp.abaBrace) {
      if (p.spCool2 > 0 || p.mech.abaBraceT > 0) return false;
      p.spCool2 = dsp.cool;
      p.mech.abaBraceT = ABA_BRACE_DUR;
      p.mech.abaHoldCap = dsp.hold || 0;   // 0 = tap only; see holdBrace
      p.mech.abaHoldCool = dsp.cool;       // re-armed when he lets go, not when he starts
      p.mech.holdT = 0;
      p.anim = dsp.anim; p.animT = 0;
      p.vx = 0;
      ringFx(p.x, p.y - p.h / 2, '#ff8030', 18, 3.0, 22, 3);
      burst(p.x, p.y - p.h / 2, '#ffe0a0', 10);
      return true;
    }
    // KATASOUL SHIELD. 25 frames behind the silver Archelon shell -- an absorb window,
    // not a hitbox, so it goes through the same no-startAttack path the other braces
    // use. It rides `secchanT` because that IS the engine's absorb window; `kohParry`
    // on the def and isKoh() at the catch site are what pick the payout apart from
    // Secchan's squawk and GaoTiger's counter-slash.
    if (dsp.kohParry) {
      if (p.spCool2 > 0 || p.secchanT > 0) return false;
      p.spCool2 = dsp.cool;
      p.secchanT = dsp.kohParry;
      p.secchanKind = 'kohkata';
      p.secchanAnim = dsp.anim;
      p.mech.secchanParry = true;
      p.anim = dsp.anim; p.animT = 0;
      p.vx = 0;
      // The guide's "invulnerable parry state": the shell eats projectiles outright
      // rather than only answering melee, which is what makes it worth 25 frames.
      p.invuln = Math.max(p.invuln, dsp.kohParry);
      ringFx(p.x + p.facing * 22, p.y - p.h / 2, '#d8dce8', 16, 3.0, 22, 3);
      burst(p.x + p.facing * 22, p.y - p.h / 2, '#ffffff', 8);
      return true;
    }
    // SECCHAN ALERT! and the MAGINE ILLUSION are the same brace with two payouts:
    // Secchan's squawk dizzies whoever swung, Magine's cape puts Kaito behind them.
    // Both are absorb-windows rather than hitboxes, so neither goes through startAttack.
    if (dsp.secchan) {
      if (p.spCool2 > 0 || p.secchanT > 0) return false;
      p.spCool2 = dsp.cool;
      p.secchanT = dsp.secchan;
      p.secchanKind = dsp.gaobarrier ? 'gaobarrier' : dsp.gaoparry ? 'gaoparry'
                    : dsp.illusion ? 'illusion' : 'secchan';
      p.mech.secchanParry = true;
      // The brace's own pose. Held on the player rather than derived from `secchanKind`,
      // because there are now four of them (Secchan, the Magine cape, GaoTiger and the
      // feather dome) and each is on a different sheet.
      p.secchanAnim = dsp.anim;
      p.anim = dsp.anim; p.animT = 0;
      p.vx = 0;
      const col = dsp.gaobarrier ? '#ffd77a' : dsp.gaoparry ? '#ff8020'
                : dsp.illusion ? '#ff70b0' : '#a86cff';
      ringFx(p.x, p.y - p.h / 2 - 12, col, 16, 3.0, 20, 3);
      burst(p.x, p.y - p.h / 2 - 12, '#ffffff', 8);
      return true;
    }
    // STOP-SIGNAL GUARD: the crossing gate. Reuses the engine's reflect window (the
    // same primitive MagiRed's mirror runs on) and adds the bell-chime dizzy, which is
    // applied to the attacker in applyHit's melee path.
    if (dsp.reflect) {
      if (p.spCool2 > 0 || p.reflectT > 0) return false;
      p.spCool2 = dsp.cool;
      p.reflectT = dsp.reflect;
      p.reflectHit = false;
      p.anim = 'crossgate'; p.animT = 0;
      p.vx = 0;
      p.gateT = dsp.reflect;                 // drives the gate art in drawPlayer
      ringFx(p.x + p.facing * 26, p.y - p.h / 2, '#ffd040', 14, 3.0, 20, 3);
      burst(p.x + p.facing * 26, p.y - p.h / 2, '#ffffff', 8);
      return true;
    }
    if (dsp.starCost) {                                  // ALL-STAR PEGASUS IMPACT: costs stars
      if (p.spCool2 > 0 || p.mech.stars < dsp.starCost) return false;
      p.mech.stars -= dsp.starCost;
      flash = Math.max(flash, 5);
      return startAttack(p, 'special2', dsp);
    }
    if (dsp.counter) {                                   // HAYATE KAWARIMI: costs a stock
      if (p.spCool2 > 0 || p.mech.stocks < 1 || p.counterT > 0) return false;
      p.mech.stocks--;
      p.spCool2 = dsp.cool;
      p.counterT = 26;
      p.anim = 'stance'; p.animT = 0;
      p.vx = 0;
      ringFx(p.x, p.y - p.h / 2, '#60d080', 16, 2.5, 18, 3);
      return true;
    }
    return startAttack(p, 'special2', dsp);
  }
  if (inp.left || inp.right) {
    if (p.spCool3 > 0) return false;
    // an airborne Rail Slide is a real air-dash, so it is spent until he lands
    if (p.c.side && p.c.side.railslide && !p.grounded && p.usedSideB) return false;
    p.facing = inp.left ? -1 : 1;
    let s = isZen(p) ? zenSide(p) : isGao(p) ? gaoSide(p) : isAba(p) ? abaSide(p)
          : isKoh(p) ? kohSide(p) : p.c.side;
    // at a full bank, the Hurricane Ball spends two stocks and becomes the tornado
    if (p.c.sideBig && p.mech.stocks >= 3) {
      p.mech.stocks -= 2;
      s = Object.assign({}, s, p.c.sideBig, { name: s.name });
      flash = Math.max(flash, 3);
    }
    const ok = startAttack(p, 'sspecial', luckyEnhance(p, 'sspecial', s));
    // RAIL SLIDE (Chuh-Chuh!): flag the ride so the movement clamps let it through --
    // without that exemption updatePlayer drags it back to walking speed on the very
    // next frame and the "slide" is a walk with a hitbox. See sliding().
    if (ok && s.railslide) {
      p.slideT = s.st + s.ac;                             // startup rides too, see updatePlayer
      p.vx = p.facing * (p.grounded ? s.slide : s.slideAir);
      if (!p.grounded) { p.vy = 0; p.usedSideB = true; }   // one air ride per airtime
      layRail(p);
    }
    // VROON TURBO DASH: the locomotive charge commits the same way, and its `bulldoze`
    // flag is what lets it steamroll shots out of the air in updateProjectiles.
    if (ok && s.bulldoze) { p.vx = p.facing * 15; p.vy = 0; }
    return ok;
  }
  // X-Neutral is the loaded Ressha's round for ToQ #1, and the plain neutral for everyone
  // else. NOT activeSpecialDef(): that answers p.c.special for the rest of the dirkit,
  // which is the bare {name, cool} stub the cooldown gauge reads and carries no frames or
  // hitbox at all -- firing it makes every dirkit fighter's X do nothing.
  return startAttack(p, 'special', luckyEnhance(p, 'special',
    isToq(p) ? toqNeutral(p) : isZen(p) ? zenNeutral(p)
    : isGao(p) ? gaoNeutral(p) : isAba(p) ? abaNeutral(p)
    : isKoh(p) ? kohNeutral(p) : p.c.neutral));
}
// HYPER LAST TRAIN CRASH. Spends the whole Imagination gauge, dons the gold armour for
// TOQ_HYPER_DUR, and fires the express -- a piercing projectile that crosses the stage.
// The armour is the real prize: the train is one hit, the 6 seconds after it are a round.
function tryLastTrain(p) {
  if (p.spCoolK > 0 || p.mech.imagination < TOQ_HYPER_NEED || p.mech.demorphed) return false;
  if (!startAttack(p, 'strike', p.c.finish)) return false;
  p.mech.imagination = 0;
  p.mech.hyperTimer = TOQ_HYPER_DUR;
  p.mech.flash = { sprite: 'toqdial', t: 44, total: 44 };
  p.vx = 0;
  p.invuln = Math.max(p.invuln, 30);            // the transformation beat is not a free hit
  flash = Math.max(flash, 12); shake = Math.max(shake, 16);
  ringFx(p.x, p.y - p.h / 2, '#ffd700', 58, -2.6, 30, 5);
  ringFx(p.x, p.y - p.h / 2, '#ffffff', 38, -2.0, 20, 3);
  burst(p.x, p.y - p.h / 2, '#ffd700', 28);
  return true;
}
// ---- ToQ #1: the three specials that put something on the stage ----
// RED RESSHA VAULT. The engine is a solid platform for its whole life and launches
// anyone standing where it appears -- it is a recovery AND a stage tool.
function spawnRessha(p) {
  const img = fxSprites.toqressha;
  const w = img ? img.width * 1.1 : 58, h = img ? img.height * 1.1 : 40;
  const r = { x: p.x - w / 2, y: p.y - 6, w, h: 12, solid: true,
              t: TOQ_RESSHA_DUR, owner: p.idx, drawH: h, drawW: w };
  resshas.push(r);
  PLATFORMS.push(r);
  for (const q of players) {
    if (q === p || q.stocks <= 0 || q.invuln > 0 || q.respawnT > 0 || dodgeInv(q)) continue;
    if (overlap({ x: r.x, y: r.y - h, w, h: h + 12 }, hurtboxRect(q)))
      applyHit(q, p, { dmg: 9, base: 11, scale: 0.14, ang: 76 }, q.x, q.y - q.h / 2);
  }
  ringFx(p.x, p.y, '#e60012', 26, -2.2, 18, 3);
  burst(p.x, p.y, '#ff8060', 12);
  shake = Math.max(shake, 7);
}
function updateResshas() {
  for (let i = resshas.length - 1; i >= 0; i--) {
    const r = resshas[i];
    if (--r.t > 0) {
      if (frame % 4 === 0) flameFx(r.x + Math.random() * r.w, r.y + 6, '#ff8040');
      continue;
    }
    resshas.splice(i, 1);
    const j = PLATFORMS.indexOf(r);
    if (j >= 0) PLATFORMS.splice(j, 1);
    burst(r.x + r.w / 2, r.y, '#ff8060', 12);
  }
}
// RAIL SLIDE track bed: cosmetic sleepers laid under him as he goes. Particles rather
// than solids -- the slide is the threat, the track is the tell.
function layRail(p) {
  const gy = groundYAt(p.x);
  const y = gy < H ? gy : p.y;
  for (let i = 0; i < 7; i++) {
    particles.push({ type:'spark', x: p.x - p.facing * i * 16, y: y - 3 - Math.random() * 5,
      vx: -p.facing * 0.4, vy: 0, life: 22 + i * 2, maxLife: 34,
      color: i % 2 ? '#ffd040' : toqColour(p).col, r: 2.4 });
  }
  streaksFx(p.x, y - 8, p.facing > 0 ? Math.PI : 0, 0.25, '#ffffff', 8, 10);
  shake = Math.max(shake, 5);
}

// ---- Zenkaizer: the gear swap, the install, the parries and the stage tool ----

// The ONLY writer of gearState/gearIdx, so the id the movelist reads and the index the
// tables use cannot disagree. Returns false when nothing changed, which is what makes
// re-slotting the gear you are already wearing read as "no input" rather than a wasted
// 15 frames.
function zenSetGear(p, idx, quiet) {
  const m = p.mech;
  if (idx === (m.gearIdx || 0)) return false;
  m.gearIdx = idx;
  m.gearState = ZEN_GEARS[idx].id;
  m.swordHits = 0;                  // a new gear starts the Juran blade's count over
  p.summon = null;                  // stale wind-up art from the ejected gear
  if (quiet) return true;
  const g = ZEN_GEARS[idx];
  m.swapCd = ZEN_SWAP_COOL;
  m.flash = { sprite: g.icon, t: 26, total: 26 };
  ringFx(p.x, p.y - p.h / 2, g.col, 30, -2.4, 20, 4);
  ringFx(p.x, p.y - p.h / 2, '#ffffff', 18, -1.6, 14, 2);
  burst(p.x, p.y - p.h / 2, g.col, 14);
  flash = Math.max(flash, 3);
  return true;
}
// R-SHIFT + C at a full ZenKaiju gauge. Spends the whole gauge and bolts on the plate
// armour for ZEN_SUPER_DUR. The install is not a hitbox -- it is six seconds of being a
// different fighter, so the transformation beat itself is made invulnerable rather than
// damaging, the way the Avataro gattai beat is.
function zenInstall(p) {
  const m = p.mech;
  if (m.superTimer > 0 || m.zenkaiju < ZEN_SUPER_NEED) return false;
  m.zenkaiju = 0;
  m.superTimer = ZEN_SUPER_DUR;
  m.swordHits = 0;
  p.atk = null; p.summon = null;
  p.anim = 'superup'; p.animT = 0;
  p.vx = 0;
  p.invuln = Math.max(p.invuln, 34);
  m.flash = { sprite: 'zenbucklelit', t: 44, total: 44 };
  ringFx(p.x, p.y - p.h / 2, '#40ff70', 58, -2.6, 30, 5);
  ringFx(p.x, p.y - p.h / 2, '#ffffff', 38, -2.0, 20, 3);
  burst(p.x, p.y - p.h / 2, '#40ff70', 28);
  flash = Math.max(flash, 12); shake = Math.max(shake, 16);
  return true;
}
// The install running out. Everything it changed is read live off `superTimer`, so this
// only has to clear the timer and say so -- there is no second copy of his stats to put
// back, which is exactly why the armour was written as a merged kit rather than a patch.
function zenEject(p) {
  p.mech.superTimer = 0;
  p.mech.swordHits = 0;
  p.summon = null;
  ringFx(p.x, p.y - p.h / 2, '#40ff70', 40, 2.4, 22, 4);
  burst(p.x, p.y - p.h / 2, '#ffffff', 18);
  flash = Math.max(flash, 5);
}
// SECCHAN ALERT! and MAGINE ILLUSION cashing in. Called from applyHit before any damage
// is dealt, because absorbing the hit IS the move.
function zenSecchanCatch(p, attacker, cx, cy) {
  const illusion = p.secchanKind === 'illusion';
  p.secchanT = 0;
  p.mech.secchanParry = false;
  if (illusion) {
    // ...in a puff of pink smoke, on the attacker's far side and facing their back
    const side = p.x >= attacker.x ? -1 : 1;
    p.x = attacker.x + side * 44;
    p.y = attacker.y;
    p.facing = -side;
    p.vx = 0; p.vy = Math.min(p.vy, 0);
    p.invuln = Math.max(p.invuln, 16);
    attacker.atk = null;
    attacker.atkHit = true;
    p.mech.flash = { sprite: 'zensmoke', t: 26, total: 26 };   // the puff he leaves behind
    burst(cx, cy, '#ff70b0', 18);
    ringFx(p.x, p.y - p.h / 2, '#ff70b0', 26, 2.6, 20, 4);
    hitstop = Math.max(hitstop, 5);
    flash = Math.max(flash, 4);
    return;
  }
  // "ZENRYOKU ZENKAI!" -- the squawk shakes the screen and leaves them dizzy
  p.mech.flash = { sprite: 'zenradar', t: 30, total: 30 };
  attacker.stunT = Math.max(attacker.stunT, ZEN_SECCHAN_DIZZY);
  attacker.vx *= 0.2; attacker.vy = Math.min(attacker.vy, 0);
  attacker.atk = null;
  hitstop = Math.max(hitstop, 6);
  flash = Math.max(flash, 6); shake = Math.max(shake, 15);
  ringFx(p.x, p.y - p.h / 2 - 10, '#a86cff', 16, 5.0, 26, 4);
  ringFx(p.x, p.y - p.h / 2 - 10, '#ffffff', 10, 6.0, 20, 3);
  burst(cx, cy, '#d8b0ff', 16);
}
// GAOBISON / GAOTIGER PARRY and the GUARDIAN BARRIER cashing in. Called from applyHit
// before any damage is worked out, because absorbing the hit IS the move. Both pay the
// guide's +15 Beast Soul; they differ in what they do to whoever swung.
function gaoParryCatch(p, attacker, cx, cy) {
  const barrier = p.secchanKind === 'gaobarrier';
  p.secchanT = 0;
  p.mech.secchanParry = false;
  p.mech.soul = Math.min(100, p.mech.soul + GAO_PARRY_SOUL);
  attacker.atk = null;
  if (barrier) {
    // GaoPeacock's dome bursts into a blinding radial wave -- everyone nearby is dizzied,
    // not just the attacker, which is what makes it the crowd answer of the two.
    p.mech.flash = { sprite: 'gaobarrierring', t: 30, total: 30 };
    for (const q of players) {
      if (q === p || q.stocks <= 0 || q.respawnT > 0) continue;
      if (Math.abs(q.x - p.x) > 150 || Math.abs(q.y - p.y) > 120) continue;
      q.stunT = Math.max(q.stunT, GAO_PARRY_DIZZY);
      q.vx *= 0.3; q.vy = Math.min(q.vy, 0);
    }
    ringFx(p.x, p.y - p.h / 2, '#ffd77a', 18, 5.4, 30, 4);
    ringFx(p.x, p.y - p.h / 2, '#ffffff', 12, 6.2, 22, 3);
    burst(cx, cy, '#fff0c0', 18);
  } else {
    // GaoTiger comes through from behind them: the counter-slash lands where they are
    // not looking, and it puts him there too, so the punish continues from the far side.
    const side = p.x >= attacker.x ? -1 : 1;
    p.x = attacker.x + side * 46;
    p.facing = -side;
    p.vx = 0; p.vy = Math.min(p.vy, 0);
    p.invuln = Math.max(p.invuln, 16);
    p.mech.flash = { sprite: 'gaotiger', t: 30, total: 30 };
    applyHit(attacker, p, { dmg: 11, base: 10, scale: 0.13, ang: 42 },
             attacker.x, attacker.y - attacker.h / 2);
    ringFx(p.x, p.y - p.h / 2, '#ff8020', 20, 4.2, 24, 4);
    burst(cx, cy, '#ffc060', 16);
  }
  hitstop = Math.max(hitstop, 6);
  flash = Math.max(flash, 6); shake = Math.max(shake, 13);
}
// GAOKING -- ANIMAL HEART / STRONG-SHACK RHINO SHOT / GAOGUARDIAN -- DIVINE BEAM. One
// finisher per configuration, all on Z+X at a full Beast Soul. Spends the whole gauge and
// installs the Beast Awakening for GAO_AWAKEN_DUR: the beam is one hit, the seven seconds
// after it are a round.
function tryGaoFinish(p) {
  if (p.spCoolK > 0 || p.mech.soul < GAO_AWAKEN_NEED) return false;
  if (!startAttack(p, 'strike', gaoFinish(p))) return false;
  p.mech.soul = 0;
  p.mech.awakenTimer = GAO_AWAKEN_DUR;
  p.mech.flash = { sprite: 'gaoemblem2', t: 44, total: 44 };
  p.vx = 0;
  p.invuln = Math.max(p.invuln, 30);          // the summoning beat is not a free hit
  const col = gaoStance(p).col;
  flash = Math.max(flash, 12); shake = Math.max(shake, 16);
  ringFx(p.x, p.y - p.h / 2, col, 58, -2.6, 30, 5);
  ringFx(p.x, p.y - p.h / 2, '#ffffff', 38, -2.0, 20, 3);
  burst(p.x, p.y - p.h / 2, col, 28);
  return true;
}
// The passives that only make sense once a hit has actually landed. Called at the tail
// of applyHit, so `hitstop` has already been set and this can add to it rather than be
// overwritten by it.
function zenOnHit(attacker, victim, def, cx, cy) {
  const g = zenGear(attacker);
  const melee = !def._proj;
  if (melee && g.hitstop) hitstop += g.hitstop;      // JURAN: the flame tread bites in
  if (melee && g.float) {                            // MAGINE: they come off the floor
    victim.floatT = Math.max(victim.floatT || 0, g.float);
    burst(victim.x, victim.y - victim.h / 2, '#ffa8d8', 10);
  }
  // VROON PICK HAMMER buries a grounded victim rather than launching them: the
  // fractured floor holds them where they stand, which is what sets up the follow-up.
  if (def.bury && victim.grounded) {
    victim.stunT = Math.max(victim.stunT, 34);
    victim.vx = 0; victim.vy = 0;
    shake = Math.max(shake, 13);
    for (let i = 0; i < 8; i++)
      particles.push({ type:'spark', x: victim.x + (Math.random() - 0.5) * 40, y: victim.y - 4,
        vx: (Math.random() - 0.5) * 3, vy: -1.5 - Math.random() * 2, life: 20, maxLife: 20,
        color: i % 2 ? '#a89078' : '#60a8ff', r: 2.2 });
  }
  // VROON TURBO DASH drags whoever it catches along in front of the engine.
  if (def.drag) {
    victim.vx = attacker.facing * 13;
    victim.vy = Math.min(victim.vy, -1.5);
    victim.hitstun = Math.max(victim.hitstun, 22);
  }
  // GAON FANG pins on contact, then the two claw tears land as the pounce completes.
  if (def.fang) {
    victim.vx *= 0.25;
    victim.dmg += def.dmg * 0.9;                    // the double tear
    attacker.vx = -attacker.facing * 6;             // ...and he flips away off them
    attacker.vy = -7;
    attacker.grounded = false;
    burst(cx, cy, '#ffe066', 16);
    ringFx(cx, cy, '#ffd700', 20, 3.2, 18, 3);
  }
  // JURAN SWORD rings out after ZEN_SWORD_CHAIN consecutive hits: the third one lands
  // with the blade's full weight. `swordHits` is what the wiring guide asks be tracked.
  if (def.swordHit) {
    attacker.mech.swordHits = (attacker.mech.swordHits || 0) + 1;
    if (attacker.mech.swordHits >= ZEN_SWORD_CHAIN) {
      attacker.mech.swordHits = 0;
      victim.dmg += 4;
      victim.vx *= 1.3; victim.vy *= 1.2;
      flash = Math.max(flash, 7); shake = Math.max(shake, 12);
      ringFx(cx, cy, '#ff3020', 16, 5.5, 24, 4);
      burst(cx, cy, '#ffb060', 20);
    }
  }
}
// RAINBOW PLATFORM VAULT. The rainbow he kicks off is a genuine PLATFORMS solid for its
// whole life and launches anyone standing where it appears -- a recovery AND a stage
// tool, the same shape spawnRessha() has.
function spawnRainbow(p) {
  const w = 92, h = 14;
  const r = { x: p.x - w / 2, y: p.y - 4, w, h, solid: true,
              t: ZEN_RAINBOW_DUR, owner: p.idx, drawH: h, drawW: w };
  rainbows.push(r);
  PLATFORMS.push(r);
  for (const q of players) {
    if (q === p || q.stocks <= 0 || q.invuln > 0 || q.respawnT > 0 || dodgeInv(q)) continue;
    if (overlap({ x: r.x, y: r.y - 30, w, h: h + 34 }, hurtboxRect(q)))
      applyHit(q, p, { dmg: 9, base: 11, scale: 0.14, ang: 78 }, q.x, q.y - q.h / 2);
  }
  ringFx(p.x, p.y, '#ffffff', 26, -2.2, 18, 3);
  burst(p.x, p.y, '#ffd040', 12);
  shake = Math.max(shake, 7);
}
function updateRainbows() {
  for (let i = rainbows.length - 1; i >= 0; i--) {
    const r = rainbows[i];
    if (--r.t > 0) continue;
    rainbows.splice(i, 1);
    const j = PLATFORMS.indexOf(r);
    if (j >= 0) PLATFORMS.splice(j, 1);
    burst(r.x + r.w / 2, r.y, '#ffffff', 12);
  }
}
// The rainbow itself: six bands that pulse, so a live platform reads as "flashing" at a
// glance rather than as scenery. Drawn under the fighters, like the vault engine.
const ZEN_RAINBOW_HUES = ['#e60012', '#ff8a00', '#fff100', '#009944', '#0068b7', '#e5007f'];
function drawRainbows() {
  for (const r of rainbows) {
    const fade = Math.min(1, r.t / 30);
    const pulse = 0.55 + 0.45 * Math.abs(Math.sin(frame * 0.22));
    ctx.save();
    ctx.globalAlpha = fade * pulse;
    for (let i = 0; i < ZEN_RAINBOW_HUES.length; i++) {
      ctx.fillStyle = ZEN_RAINBOW_HUES[i];
      ctx.fillRect(r.x, r.y + i * (r.h / ZEN_RAINBOW_HUES.length),
                   r.w, r.h / ZEN_RAINBOW_HUES.length + 0.5);
    }
    ctx.globalAlpha = fade;
    ctx.strokeStyle = 'rgba(255,255,255,0.9)'; ctx.lineWidth = 1;
    ctx.strokeRect(r.x + 0.5, r.y + 0.5, r.w - 1, r.h - 1);
    ctx.restore();
  }
}
// SUPER ZENKAI SUPER KICK -- Z+X at a full gauge. Spends the gauge, installs the armour
// for the full ZEN_SUPER_DUR, and throws the Tenlance through them. The install is the
// real prize; the lance is one hit, the six seconds after it are a round.
function tryZenkaiKick(p) {
  if (p.spCoolK > 0 || p.mech.zenkaiju < ZEN_SUPER_NEED) return false;
  if (!startAttack(p, 'strike', p.c.finish)) return false;
  p.mech.zenkaiju = 0;
  p.mech.superTimer = ZEN_SUPER_DUR;
  p.mech.swordHits = 0;
  p.mech.flash = { sprite: 'zenbucklelit', t: 44, total: 44 };
  p.vx = 0;
  p.invuln = Math.max(p.invuln, 30);            // the transformation beat is not a free hit
  flash = Math.max(flash, 12); shake = Math.max(shake, 16);
  ringFx(p.x, p.y - p.h / 2, '#40ff70', 58, -2.6, 30, 5);
  ringFx(p.x, p.y - p.h / 2, '#ffffff', 38, -2.0, 20, 3);
  burst(p.x, p.y - p.h / 2, '#40ff70', 28);
  return true;
}
// ---- GokaiRed: RANGER KEYS ----
// The wheel is read in exactly one place, the same way curSubject() reads the timetable.
function curKey(p) { return p.c.keys[p.mech.keyIdx || 0]; }
function keyLive(p, i) { return (p.mech.keys & (1 << i)) !== 0; }
function liveKeyCount(p) { return popcount(p.mech.keys & KEY_ALL); }
// Armed once he has banked GRAND_NEED burned keys. While armed, X-Down is the Fire
// Galleon Buster instead of a key mode -- it spends the bank and burns nothing.
function grandArmed(p) { return (p.mech.grand || 0) >= GRAND_NEED; }
// Spending a key: it goes dark for KEY_RECHARGE and banks one Grand Power. If the
// spent key was the one on the wheel, step off it so the HUD never points at a dead key.
function burnKey(p, i) {
  const m = p.mech;
  m.keys &= ~(1 << i);
  m.recharge[i] = KEY_RECHARGE;
  m.grand = (m.grand || 0) + 1;
  if (m.keyIdx === i) cycleKey(p, false);
  const k = p.c.keys[i];
  ringFx(p.x, p.y - p.h / 2, k.col, 22, 2.8, 18, 3);
  burst(p.x, p.y - p.h / 2, k.col, 12);
}
// Step to the next LIVE key. Returns false if none is live -- with every key burned he
// is a pure normals-and-saber character until they come back, which is the point.
function cycleKey(p, fx) {
  const m = p.mech;
  const n = p.c.keys.length;
  for (let s = 1; s <= n; s++) {
    const i = ((m.keyIdx || 0) + s) % n;
    if (!keyLive(p, i)) continue;
    m.keyIdx = i;
    p.summon = null;                       // stale wind-up art from the old key
    if (fx) {
      const k = p.c.keys[i];
      m.flash = { sprite: k.icon, t: 26, total: 26 };
      ringFx(p.x, p.y - p.h / 2, k.col, 20, 3.0, 16, 3);
      burst(p.x, p.y - p.h / 2, k.col, 10);
      flash = Math.max(flash, 3);
    }
    return true;
  }
  return false;
}
// X routes by direction for GokaiRed. UP and SIDE are free and never touch the wheel;
// NEUTRAL takes the live key's shot without spending it; DOWN is the whole economy.
function keySpecial(p, inp) {
  const m = p.mech;
  if (inp.up) {                                        // GOKAI JET -- free recovery
    if (p.spCoolU > 0) return false;
    if (!p.grounded && p.usedRecovery) return false;
    const wasAir = !p.grounded;
    const u = p.c.upspec;
    p.spCoolU = u.cool;
    startAttack(p, 'light', u);
    p.atk.ptera = true;
    p.vy = wasAir ? -13 : -14.5;
    p.vx = p.facing * (wasAir ? 6 : 4);
    p.grounded = false;
    if (wasAir) p.usedRecovery = true;
    streaksFx(p.x, p.y - 20, Math.PI / 2, 0.7, p.pal.fx, 12, 9);
    ringFx(p.x, p.y - 20, p.pal.fx, 10, 4, 18, 3);
    return true;
  }
  if (inp.down) {
    // FIRE GALLEON BUSTER outranks the key modes while armed: it spends the whole bank
    // and burns nothing, so a full rotation cashes out instead of eating a sixth key.
    if (grandArmed(p)) {
      if (p.spCool2 > 0) return false;
      if (!startAttack(p, 'special2', p.c.finish)) return false;
      m.grand = 0;
      // NO m.flash here. drawMechAura scales a flash sprite by HEIGHT --
      // s = (p.h * 1.5) / img.height -- so a long, short sprite explodes sideways:
      // `grgalleon` is 508x59, which drew ~1085px wide, wider than the whole stage,
      // pinned to the fighter for 44 frames. It also duplicated the ship that the
      // finisher already FIRES as its projectile. The launch reads on its own.
      ringFx(p.x, p.y - p.h / 2, '#ffd040', 52, -2.5, 28, 5);
      ringFx(p.x, p.y - p.h / 2, '#ffffff', 34, -1.9, 20, 3);
      burst(p.x, p.y - p.h / 2, '#ffd040', 26);
      flash = Math.max(flash, 11); shake = Math.max(shake, 15);
      return true;
    }
    // Every key dead = no X-Down at all. Pirate's Nerve is what makes that a threat
    // window instead of dead time.
    const i = m.keyIdx || 0;
    if (!keyLive(p, i)) return false;
    if (p.spCool2 > 0) return false;
    const k = p.c.keys[i];
    if (!startAttack(p, 'special2', keyTinted(k.buster, k))) return false;
    burnKey(p, i);                                     // the key is spent, not cycled
    return true;
  }
  if (inp.left || inp.right) {                         // SABER HOOK -- free, no key cost
    if (p.spCool3 > 0) return false;
    p.facing = inp.left ? -1 : 1;
    return startAttack(p, 'sspecial', p.c.side);
  }
  // GOKAI CHANGE -- always available even with every key burned, because the wheel still
  // points at one; it just cannot fire that key's buster.
  return startAttack(p, 'special', keyShot(p, curKey(p)));
}
// The neutral cast borrows the key's projectile and colour, the way blasterFor() does
// for FiveRed's subjects.
function keyShot(p, k) {
  return Object.assign({}, p.c.neutral, {
    sprite: k.shot.sprite, sc: k.shot.sc, anim: k.cast || 'castneutral',
    proj: Object.assign({}, k.shot, { col: k.col }),
  });
}
// Buster modes carry their key's colour so the hit reads as that key.
function keyTinted(def, k) {
  const out = Object.assign({}, def);
  if (out.proj) out.proj = Object.assign({}, out.proj, { col: k.col });
  return out;
}
// ---- FiveRed: SUBJECT MODES ----
// The timetable is read in exactly one place.
function curSubject(p) { return p.c.subjects[p.mech.subIdx || 0]; }
function popcount(n) { let c = 0; while (n) { n &= n - 1; c++; } return c; }
// Every subject special is stamped with its own bit on the way out, so the Lesson
// Plan can be marked from applyHit without caring whether the thing that landed was
// a swing or a shot. The projectile carries the subject colour too.
function taughtBy(def, sub) {
  // `cameo` rides along so the sibling whose subject this is turns up to throw it.
  // Only the SIDE special carries it: the fallback down specials are Gaku's own
  // Vector Counter, and FiveBlue is already the figure drawn in the Iron Wall row.
  const d = Object.assign({}, def, { subjectBit: sub.bit });
  if (sub.cameo && def === sub.side) d.cameo = sub.cameo;
  if (def.proj) d.proj = Object.assign({}, def.proj, { subjectBit: sub.bit, fxcol: sub.col });
  return d;
}
// The Five Blaster is one gun in five settings: the bolt takes the subject's colour,
// but it is not a lesson, so it never marks the plan.
function blasterFor(p, sub) {
  const n = p.c.neutral;
  return Object.assign({}, n, { proj: Object.assign({}, n.proj, { fxcol: sub.col }) });
}
// FIVEMAN & EARTH CANNON. The heavy is live from frame one; the Lesson Plan decides
// how many siblings turn up to fire it. At a full five the shot SPENDS the plan --
// they go back to class and the curve starts from Gaku alone again.
function lessonScale(p, def) {
  const m = p.mech;
  const n = Math.min(LESSON_TIERS.length - 1, popcount(m.taught || 0));
  const t = LESSON_TIERS[n];
  const box = def.box.slice();
  box[2] = Math.round(box[2] * t.reach);
  const out = Object.assign({}, def, { dmg: t.dmg, base: t.base, st: t.st, box, taughtCount: n });
  // Read the mask BEFORE the 5/5 shot clears it, or the one shot the whole mechanic
  // builds towards would be the one nobody turns up for.
  out.cameos = p.c.subjects.filter(s => (m.taught & s.bit) && s.crew).map(s => s.crew);
  // the beam grows with the plan, so the tier is readable before it lands
  if (def.arcfx) out.arcfx = Object.assign({}, def.arcfx, { sc: (def.arcfx.sc || 1) * t.reach });
  if (n >= LESSON_TIERS.length - 1) {
    m.taught = 0;
    flash = Math.max(flash, 9); shake = Math.max(shake, 12);
    ringFx(p.x, p.y - p.h / 2, '#ffcc40', 46, -2.4, 24, 4);
    for (const s of p.c.subjects) burst(p.x, p.y - p.h / 2, s.col, 5);
  }
  return out;
}
// X routes by direction for FiveRed: ▲ the free vault, ◀▶ and ▼ whatever the active
// subject brought to class, neutral the Blaster in that subject's colour.
function subjectSpecial(p, inp) {
  const sub = curSubject(p);
  if (inp.up) {                                        // STEP-SPRING VAULT (free)
    if (p.spCoolU > 0) return false;
    if (!p.grounded && p.usedRecovery) return false;
    const wasAir = !p.grounded;
    const u = p.c.upspec;
    p.spCoolU = u.cool;
    startAttack(p, 'light', u);
    p.atk.ptera = true;                                // the same assisted float
    p.vy = wasAir ? -13 : -14.5;
    p.vx = p.facing * (wasAir ? 6 : 4);
    p.grounded = false;
    if (wasAir) p.usedRecovery = true;
    streaksFx(p.x, p.y - 20, Math.PI / 2, 0.7, p.pal.fx, 12, 9);
    ringFx(p.x, p.y - 20, p.pal.fx, 10, 4, 18, 3);
    return true;
  }
  if (inp.down) {
    const d = sub.down;
    if (p.spCool2 > 0) return false;
    if (d.counter) {                                   // VECTOR COUNTER: read the swing
      if (p.counterT > 0) return false;
      p.spCool2 = d.cool;
      p.counterT = d.window;
      p.counterDef = taughtBy(d, sub);       // the riposte has to know whose lesson it is
      p.anim = 'stance'; p.animT = 0;
      p.vx = 0;
      ringFx(p.x, p.y - p.h / 2, sub.col, 16, 2.5, 18, 3);
      return true;
    }
    if (d.reflect) {                                   // MIRROR REFLECT: turn fire around
      if (p.reflectT > 0) return false;
      p.spCool2 = d.cool;
      p.reflectT = d.reflect;
      p.reflectHit = false;
      p.anim = 'mirrorreflect'; p.animT = 0;
      p.vx = 0;
      ringFx(p.x + p.facing * 26, p.y - p.h / 2, sub.col, 12, 3.0, 20, 3);
      return true;
    }
    return startAttack(p, 'special2', taughtBy(d, sub));   // IRON WALL and anything else
  }
  if (inp.left || inp.right) {
    if (p.spCool3 > 0) return false;
    p.facing = inp.left ? -1 : 1;
    return startAttack(p, 'sspecial', taughtBy(sub.side, sub));
  }
  return startAttack(p, 'special', blasterFor(p, sub));
}
// BACK + X -- the Itadaki / Ichigeki Strikes. This is a new global input branch:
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
// ALL KNIGHT FINISH: the joined arms build a ramp during the charge, then he rides it.
function startAllKnight(p) {
  p.atk = null; p.summon = null;
  p.ak = { t: 0, dir: p.facing, sx: p.x, sy: p.y, hitset: [], entry: {} };
  p.invuln = Math.max(p.invuln, AK_CHARGE + AK_SLIDE + 10);
  p.anim = 'burst'; p.animT = 0;
  p.vx = 0; p.vy = 0;
  flash = Math.max(flash, 6); shake = Math.max(shake, 8);
  const cols = ['#ff3040', '#3a7fff', '#ff70b0', '#40d860', '#ffb020', '#c060ff'];
  cols.forEach((c, i) => ringFx(p.x, p.y - 30, c, 10 + i * 7, 2.2, 26, 3));
}
function updateAllKnight(p) {
  const a = p.ak;
  a.t++;
  const total = AK_CHARGE + AK_SLIDE;
  if (a.t <= AK_CHARGE) {
    p.anim = 'burst'; p.animT = 0;
    if (a.t % 5 === 0) burst(p.x, p.y - 30, ['#ff3040', '#3a7fff', '#40d860', '#ffb020', '#c060ff'][(a.t / 5 | 0) % 5], 6);
    if (a.t === AK_CHARGE) { flash = Math.max(flash, 8); shake = 12; }
    return;
  }
  const k = (a.t - AK_CHARGE) / AK_SLIDE;
  p.x = a.sx + a.dir * 330 * k;
  p.y = a.sy - 165 * k;
  p.vx = 0; p.vy = 0; p.grounded = false;
  p.anim = 'burst'; p.animT = 61;                  // ride frame
  if (frame % 2 === 0) streaksFx(p.x - a.dir * 20, p.y - 16, a.dir > 0 ? Math.PI : 0, 0.5, '#ff3040', 3, 8);
  const hb = { x: p.x - 40, y: p.y - 70, w: 80, h: 80 };
  for (const q of players) {
    if (q === p || q.stocks <= 0 || q.invuln > 0 || q.respawnT > 0 || dodgeInv(q)) continue;
    if (!overlap(hb, hurtboxRect(q))) continue;
    if (k > 0.82) {
      if (a.hitset.indexOf('F' + q.idx) >= 0) continue;
      a.hitset.push('F' + q.idx);
      if (a.entry[q.idx] === undefined) a.entry[q.idx] = q.dmg;
      // Anyone already at 100%+ when the finish catches them gets launched outright.
      // Below that, the finish still leaves nobody under 100%.
      // judged on the damage they were carrying when the move first caught them,
      // not after its own drag chip pushed them to 100
      const ripe = (a.entry[q.idx] !== undefined ? a.entry[q.idx] : q.dmg) >= 100;
      if (!ripe) q.dmg = 100;
      if (ripe) {
        applyHit(q, p, { dmg: 30, base: 30, scale: 0.46, ang: 42 }, q.x, q.y - q.h / 2);
        flash = Math.max(flash, 10); shake = Math.max(shake, 18);
        ringFx(q.x, q.y - q.h / 2, '#ffffff', 8, 11, 26, 5);
        ringFx(q.x, q.y - q.h / 2, '#ff3040', 14, 9, 30, 4);
        burst(q.x, q.y - q.h / 2, '#fff2a0', 26);
        streaksFx(q.x, q.y - q.h / 2, a.dir > 0 ? 0.7 : Math.PI - 0.7, 0.5, '#ff3040', 14, 13);
      } else {
        applyHit(q, p, { dmg: 30, base: 15, scale: 0.2, ang: 45 }, q.x, q.y - q.h / 2);
      }
    } else {
      if (a.hitset.indexOf(q.idx) >= 0) continue;
      a.hitset.push(q.idx);
      if (a.entry[q.idx] === undefined) a.entry[q.idx] = q.dmg;   // remember what they came in on
      if (q.dmg < 100) { q.dmg = 100; flash = Math.max(flash, 5); }
      applyHit(q, p, { dmg: 4, base: 6, scale: 0.02, ang: 75 }, q.x, q.y - q.h / 2);
    }
  }
  if (a.t >= total) {
    flash = Math.max(flash, 8); shake = 14;
    burst(p.x + a.dir * 30, p.y - 20, '#fff', 18);
    ringFx(p.x + a.dir * 30, p.y - 20, '#ff3040', 12, 8, 26, 5);
    p.ak = null; p.vy = -2; p.vx = a.dir * 2;
    p.anim = 'jumpfall'; p.animT = 0;
  }
}
// the joined-arm clusters from the reference sheet, laid stair-wise under his path
function drawAllKnightRamp(p) {
  const a = p.ak; if (!a) return;
  const img1 = fxSprites['akarms1'], img2 = fxSprites['akarms2'];
  if (!img1 || !img2) return;
  const kAll = Math.min(1, a.t / AK_CHARGE);
  const ang = Math.atan2(-165, 330);
  ctx.save();
  ctx.globalAlpha = 0.92;
  ctx.shadowColor = '#ff3040'; ctx.shadowBlur = 18;
  for (let i = 0; i < 3; i++) {
    const kk = (i + 0.5) / 3;
    if (kk > kAll * 1.4) break;
    const nx = a.sx + a.dir * 330 * kk, ny = a.sy - 165 * kk + 14;
    const img = i % 2 === 0 ? img2 : img1;
    const w = img.width * 0.62, h = img.height * 0.62;
    ctx.save();
    ctx.translate(nx, ny);
    ctx.scale(a.dir, 1);
    ctx.rotate(ang);
    ctx.drawImage(img, -w / 2, -h / 2, w, h);
    ctx.restore();
  }
  ctx.restore();
  ctx.globalAlpha = 1;
}
// Brachio zip: he is reeled to the impact point, shouldering bystanders aside.
function updateBrachioZip(p) {
  const z = p.zip;
  const dx = z.tx - p.x, dy = z.ty - p.y;
  const d = Math.hypot(dx, dy);
  const sp = 26;
  if (frame % 2 === 0) streaksFx(p.x, p.y - 24, Math.atan2(-dy, dx) + Math.PI, 0.3, '#ffd040', 3, 9);
  if (d <= sp) {
    const pounce = z.pounce !== undefined;
    p.x = z.tx; p.y = z.ty;
    p.zip = null;
    p.vx = p.facing * 3; p.vy = -3;
    const hb = { x: p.x - 46, y: p.y - 74, w: 92, h: 88 };
    // the pounce is the Wolf Pack's payoff: a KO-grade strike on the tagged target,
    // a heavy launch on anyone else caught standing next to them
    const HIT_MAIN = pounce ? { dmg: 24, base: 16, scale: 0.22, ang: 48 } : { dmg: 9, base: 10.5, scale: 0.14, ang: 62 };
    const HIT_SIDE = pounce ? { dmg: 10, base: 11, scale: 0.15, ang: 60 } : HIT_MAIN;
    for (const q of players) {
      if (q === p || q.stocks <= 0 || q.respawnT > 0) continue;
      if (overlap(hb, hurtboxRect(q))) {
        q.stunT = 0;                              // the stunned target eats the launch
        const HD = (pounce && q.idx === z.pounce) ? HIT_MAIN : HIT_SIDE;
        applyHit(q, p, HD, q.x, q.y - q.h / 2);
      }
    }
    if (pounce) { p.anim = 'pounce'; p.animT = 0; flash = Math.max(flash, 6); }
    ringFx(p.x, p.y - 30, pounce ? '#b060ff' : '#ffd040', 10, 6, 22, 4);
    burst(p.x, p.y - 30, pounce ? '#d8a0ff' : '#ffd040', 14);
    shake = Math.max(shake, pounce ? 13 : 9);
    return;
  }
  p.x += dx / d * sp; p.y += dy / d * sp;
  p.anim = (z.pounce !== undefined && atlasOf(p).data.anims.pounce) ? 'pounce' : 'run';
  const hb = hurtboxRect(p);
  for (const q of players) {
    if (q === p || q.stocks <= 0 || q.invuln > 0 || q.respawnT > 0 || dodgeInv(q) || q.stunT > 0) continue;
    if (p.zipHit && p.zipHit.indexOf(q.idx) >= 0) continue;
    if (overlap(hb, hurtboxRect(q))) {
      (p.zipHit = p.zipHit || []).push(q.idx);
      applyHit(q, p, { dmg: 3, base: 5.5, scale: 0.03, ang: 80 }, q.x, q.y - q.h / 2);
    }
  }
}
function doRecovery(p) {
  const r = p.c.recovery;
  if (r.boost) {                       // Boon rides the exhaust up
    for (let i = 0; i < 10; i++) flameFx(p.x - p.facing * 6 + (Math.random() - 0.5) * 14, p.y - 4, p.pal.fx);
    ringFx(p.x, p.y - 8, '#ffd080', 8, 5, 18, 3);
    streaksFx(p.x, p.y - 6, -Math.PI / 2, 0.5, '#ffd080', 10, 9);
    shake = Math.max(shake, 5);
  }
  p.vy = r.vy; p.vx = p.facing * r.vx;
  p.usedRecovery = true;
  p.atk = { kind: 'recovery', def: { ...r, st: 2, ac: 10, rc: 10, box: [10, -30, 60, 70] }, phase: 'st', t: 2 };
  p.atkHit = false;
  burst(p.x, p.y - 30, p.pal.fx, 14);
  ringFx(p.x, p.y - 20, p.pal.fx, 8, 4, 20, 3);
  streaksFx(p.x, p.y - 10, Math.PI / 2, 0.6, p.pal.fx, 8, 6);
}
function startDodge(p, type, dir) {
  p.shielding = false;
  if (type === 'roll') {
    p.dodge = { type, dir, t: 22, i0: 6, i1: 18 };
    burst(p.x, p.y - 20, p.pal.trim, 6);
    ringFx(p.x, p.y - 30, p.pal.trim, 8, 2.5, 14, 2);
  } else if (type === 'spot') {
    p.dodge = { type, dir: 0, t: 16, i0: 3, i1: 13 };
    burst(p.x, p.y - 30, p.pal.trim, 5);
  } else { // air
    p.dodge = { type, dir: 0, t: 20, i0: 5, i1: 17 };
    ringFx(p.x, p.y - p.h / 2, p.pal.fx, 10, 3, 16, 2);
  }
}
function dodgeInv(p) {
  const d = p.dodge;
  return d && d.t >= d.i0 && d.t <= d.i1;
}

// ---------------- SPECIALS ----------------
// Every special: the summon sprite materialises in the fighter's hands during
// startup, then launches from that exact point when the move goes active.
function onSpecialActive(p, A) {
  if (A.kind === 'sideb') {
    p.summon = null;                    // the Brachio arm leaves his hands
    return;
  }
  const fam = A.kind === 'special' || A.kind === 'special2' || A.kind === 'sspecial';
  // startAttack builds the in-hand wind-up summon for 'strike' as well, but this release
  // path only ever knew the three special kinds -- so a non-melee Strike left its art
  // welded to the fighter's hands for the rest of the stock. That is Patren 1gou's badge
  // and ToQ 1gou's 213px Hyper express. Only the RELEASE path takes 'strike': routing it
  // through the melee branch below would hand Lupin's Itadaki Strike muzzle FX it has
  // never had, and his is melee so it never builds a summon to begin with.
  const rel = fam || A.kind === 'strike';
  if (fam && A.def.melee) {
    const sp = A.def;
    if (sp.convoy) {                                  // COMBINATION DASH: the whole garage
      p.convoy = { list: sp.convoy.slice(), t: 0, dir: p.facing };
      spawnProjectile(p, { sprite:'car', frames:['car','carb'], fstep:5, sc:0.9,
                           dmg:10, base:7, scale:0.10, ang:32, pv:12, plife:70,
                           gravity:0, spawnAt:0, pierce:true, driveBy:true });
      shake = Math.max(shake, 9); flash = Math.max(flash, 4);
    }
    if (sp.lunge) p.vx = p.facing * sp.lunge;      // Ryusoul steps into the slash
    if (sp.lift) { p.vy = sp.lift; p.grounded = false; }   // Gozyu's claw rises
    if (sp.around) p.vx = 0;                       // Boon plants and detonates
    if (sp.around && p.charId === 'boon') {
      // BOONBOOM CIRCLE FINISH: the whole garage bursts out of the ring, one car
      // each way, drawn from the same defs the mechanic rotates through.
      const pick = GARAGE.slice(0, 2);
      pick.forEach((id, i) => {
        const cd = CAR_DEFS[id];
        const dir = i === 0 ? 1 : -1;
        const saved = p.facing; p.facing = dir;
        spawnProjectile(p, { sprite: cd.sprite, sc: cd.sc * 0.8, dmg: cd.dmg * 0.6,
                             base: cd.base * 0.8, scale: cd.scale, ang: 46,
                             pv: Math.max(5, cd.pv * 0.9), plife: 46, gravity: 0.35,
                             vy0: -6, spawnAt: 0 });
        p.facing = saved;
      });
    }
    const m = muzzle(p);
    ringFx(m.x, m.y, fxGlow(p), 12, 7, 20, 5);
    burst(m.x, m.y, '#fff', 10);
    shake = Math.max(shake, sp.around ? 12 : 8);
    flash = Math.max(flash, sp.around ? 5 : 3);
    return;
  }
  if (!rel || A.def.melee) return;
  const sp = A.def;
  p.summon = null;                       // it's left his hands now
  const m = muzzle(p);
  if (p.charId === 'ryusoul') {
    p.vx = p.facing * (sp.lunge || 0);        // he lunges behind the Dino Knight Arm
    if (!p.grounded && sp.lunge) p.vy = Math.min(p.vy, -2);
  }
  if (p.charId === 'boon') p.vx = -p.facing * 2.2;   // recoil as the car peels out
  if (p.charId === 'gozyu') { p.vx = 0; shake = Math.max(shake, 11); flash = Math.max(flash, 5); }
  ringFx(m.x, m.y, fxGlow(p), 12, 8, 22, 5);
  streaksFx(m.x, m.y, p.facing > 0 ? 0 : Math.PI, 0.7, fxGlow(p), 12, 10);
}

function tickSpecial(p, A) {
  if (A.kind === 'recovery') { flameFx(p.x - p.facing * 8, p.y - 6, p.pal.fx); return; }
  if (A.ptera) {
    p.vy -= CFG.gravity * 0.5;                    // the wings carry him
    if (frame % 2 === 0) streaksFx(p.x - p.facing * 10, p.y - 14, -Math.PI / 2, 0.5, '#ff70b0', 2, 5);
  }
  if (A.def.rehit && A.acFrame > 0 && A.acFrame % A.def.rehit === 0) {
    p.atkHit = false;                             // Saber Strike stabs again...
    if (A.def.lunge) p.vx = p.facing * A.def.lunge * 2;   // ...and steps in with each stab
  }
  // VROON TURBO DASH: the locomotive's plough eats incoming fire, the same way the
  // Dozer's blade does -- but driven off the fighter's own hitbox rather than a
  // projectile's, because the charge IS the fighter. Only ENEMY shots; his own Fortune
  // Spell should not be swallowed by his own charge.
  if (A.def.bulldoze) {
    const hb = hitboxRect(p, A.def);
    for (const o of projectiles) {
      if (o.owner === p.idx || o.life <= 0) continue;
      if (o.x < hb.x || o.x > hb.x + hb.w || o.y < hb.y - 10 || o.y > hb.y + hb.h + 10) continue;
      o.life = 0;
      burst(o.x, o.y, '#60a8ff', 8);
      ringFx(o.x, o.y, '#c8e0ff', 6, 2.5, 12, 2);
    }
    p.vx = p.facing * 15;                          // it does not slow down for anything
  }
  // enhanced Regulus meteor shower fires once on the first active frame, for BOTH the
  // ranged neutral and the melee side special (so it must run before the melee return)
  if (A.def.enhanced && A.def.meteors && !A.metDone && A.acFrame >= 1) { A.metDone = true; spawnMeteors(p, A.def.meteors, A.def.meteorTier || 0); }
  if (A.def.melee || (A.kind !== 'special' && A.kind !== 'sspecial' && A.kind !== 'sideb' &&
                      A.kind !== 'special2' && A.kind !== 'strike' &&
                      !(A.kind === 'heavy' && A.def.proj))) return;
  const sp = A.def, f = A.acFrame;
  if (sp.proj && sp.proj.spawnAt !== undefined && f === sp.proj.spawnAt) {
    // SALVO: several rounds on one trigger, each with its own trajectory. `volley`
    // already fires repeatedly but always down the same line, which is right for a
    // gatling and wrong for a spread -- a mortar wants three different arcs and a
    // knife throw wants three different angles. Each entry overrides fields on the
    // base proj (pv for reach, vy0 for launch angle), so it needs no new plumbing
    // in spawnProjectile.
    if (sp.salvo) { for (const s of sp.salvo) spawnProjectile(p, Object.assign({}, sp.proj, s)); }
    else spawnProjectile(p, sp.proj);
  }
  // VOLLEY: rounds walked out one at a time across the active window. An entry is
  // either a bare frame number, or `{ f, ...overrides }` so a burst can fan -- the same
  // shape `salvo` uses for its simultaneous shots.
  if (sp.volley) {
    for (const v of sp.volley) {
      const at = (typeof v === 'number') ? v : v.f;
      if (at !== f) continue;
      spawnProjectile(p, (typeof v === 'number') ? sp.proj : Object.assign({}, sp.proj, v));
      shake = Math.max(shake, 6);
    }
  }
}

// Charge-up: draw the summon sprite forming in the fighter's hands.
function tickSummon(p) {
  if (!p.summon) return;
  const s = p.summon;
  s.t++;
  if (s.t % 3 === 0) {
    const m = muzzle(p);
    burst(m.x, m.y, p.pal.fx, 2);
  }
}
function drawSummon(p) {
  const s = p.summon;
  if (!s) return;
  const img = fxTinted(s.sprite, p.charId, p.skin);
  if (!img) return;
  const k = Math.min(1, s.t / Math.max(1, s.total));     // 0 -> 1 over the wind-up
  const m = muzzle(p);
  const sc = s.sc * (0.35 + 0.65 * k);
  ctx.save();
  ctx.globalAlpha = 0.35 + 0.65 * k;
  ctx.shadowColor = p.pal.fx;
  ctx.shadowBlur = 30 * (1 - k) + 10;
  ctx.translate(m.x, m.y);
  ctx.scale(p.facing, 1);
  const w = img.width * sc, h = img.height * sc;
  ctx.drawImage(img, -w * 0.3, -h / 2, w, h);
  ctx.restore();
  ctx.globalAlpha = 1;
}
// A melee hit taken during the Kawarimi window triggers the substitution instead.
function triggerKawarimi(victim, attacker) {
  victim.counterT = 0;
  victim.kawa = { t: 0, lx: victim.x, ly: victim.y, target: attacker.idx };
  victim.invuln = Math.max(victim.invuln, 30);
  attacker.stunT = Math.max(attacker.stunT, 22);
  attacker.vx *= 0.2;
  hitstop = Math.max(hitstop, 4);
  flash = Math.max(flash, 4);
}
function updateKawarimi(p) {
  const k = p.kawa;
  k.t++;
  if (k.t === 1) {                                   // vanish; the log takes the hit
    burst(k.lx, k.ly - 30, '#c09060', 10);
  }
  if (k.t === 6) {                                   // the log explodes in leaves
    burst(k.lx, k.ly - 30, '#ff6040', 16);
    ringFx(k.lx, k.ly - 30, '#60d080', 8, 5, 20, 4);
    shake = Math.max(shake, 8);
  }
  if (k.t >= 9) {
    const tgt = players[k.target];
    if (tgt && tgt.stocks > 0 && tgt.respawnT === 0) {
      p.x = tgt.x - tgt.facing * 46;                 // reappear at their back
      p.y = tgt.y;
      p.facing = tgt.x >= p.x ? 1 : -1;
      p.grounded = tgt.grounded;
    }
    p.kawa = null;
    burst(p.x, p.y - 30, '#60d080', 10);
    // the follow-up sweep: knockdown-grade, must be blocked low
    startAttack(p, 'light', { st: 2, ac: 5, rc: 10, dmg: 11, base: 8.5, scale: 0.13,
                              ang: 24, box: [30, -6, 72, 40], anim: 'kstrike' });
  }
}
// LESSON PLAN: mark a sibling as having taught this stock. Every subject special has
// to be able to reach this, and they do not all land the same way -- the side specials
// connect with a hitbox, the Vector Counter answers with a riposte, the Mirror Reflect
// catches a shot, and the Iron Wall succeeds by EATING one rather than dealing any
// damage at all. Routing all four through here is what stops three of the five
// subjects from being impossible to teach.
function teachSubject(p, bit) {
  if (!bit || !p.mech || (p.mech.taught & bit)) return;   // teaching it twice is the same lesson
  p.mech.taught |= bit;
  const sub = p.c.subjects && p.c.subjects.find(s => s.bit === bit);
  ringFx(p.x, p.y - p.h / 2, sub ? sub.col : '#ffcc40', 24, -2.0, 16, 3);
  burst(p.x, p.y - p.h / 2, sub ? sub.col : '#ffcc40', 10);
}
// VECTOR COUNTER: he reads the swing, eats it, and returns it harder from where he
// stands. No teleport, which is why the window is less than half the Kawarimi's --
// the payoff is scaled off whatever was thrown at him, so big commitments hurt most.
function triggerRiposte(victim, attacker, incoming) {
  const mult = victim.counterDef.mult || 1.4;
  const bit = victim.counterDef.subjectBit;      // captured before counterDef is cleared
  victim.counterT = 0;
  victim.counterDef = null;
  victim.invuln = Math.max(victim.invuln, 16);
  victim.facing = attacker.x >= victim.x ? 1 : -1;
  attacker.stunT = Math.max(attacker.stunT, 14);
  hitstop = Math.max(hitstop, 5);
  flash = Math.max(flash, 5);
  ringFx(victim.x, victim.y - victim.h / 2, '#ff4040', 26, -2.4, 16, 4);
  burst(victim.x, victim.y - victim.h / 2, '#ffcc40', 14);
  // the riposte carries the subject's bit, so landing it is what teaches the lesson
  startAttack(victim, 'light', { st: 2, ac: 5, rc: 12,
    dmg: Math.max(6, incoming.dmg * mult), base: 7 + incoming.base * 0.5,
    scale: 0.12, ang: 40, box: [40, -14, 74, 46], anim: 'vectorcounter', subjectBit: bit });
}
function applyHit(victim, attacker, def, cx, cy) {
  // Team attack. Gated here rather than in each of the dozen-plus hit-detection loops
  // because every path -- melee, projectile, summon, patch, riposte -- funnels through
  // applyHit, so one guard covers them all and a new attack kind cannot forget it.
  // A null attacker is stage/self damage and always lands.
  if (attacker && !friendlyFire && sameTeam(attacker, victim)) return;
  // CHRONO ACCESS payoff: if an overclocked Time Red lands a SPECIAL, time snaps back
  // and the stored momentum releases as one big impact -- a launch, or a KO if the
  // victim is already heavy.
  if (attacker && attacker.c && attacker.c.mech === 'chrono' && attacker.mech.active > 0 &&
      def && def._special) {
    attacker.mech.active = 0;
    attacker.mech.cool = CHRONO_COOL;
    const heavy = victim.dmg >= 110;
    // the cash-out happens while he is still overclocked, so it reads hot, not cold
    def = Object.assign({}, def, heavy
      ? { dmg: def.dmg, base: 42, scale: 0.62, ang: 42 }
      : { dmg: def.dmg * 1.3, base: 30, scale: 0.30, ang: 40 });
    flash = Math.max(flash, 10); shake = Math.max(shake, 18);
    ringFx(cx, cy, CHRONO_HOT, 10, 10, 30, 5);
    ringFx(cx, cy, '#ffffff', 6, 12, 24, 4);
    burst(cx, cy, '#ffc0b0', 24);
  }
  // MIXER: a victim who crossed a puddle is primed -- the next hit lands for double
  let primedMul = 1;
  if (victim.primed > 0) {
    primedMul = PRIMED_MUL;
    victim.primed = 0;
    flash = Math.max(flash, 4); shake = Math.max(shake, 8);
    ringFx(cx, cy, '#8ad8ff', 10, 6, 22, 4);
    burst(cx, cy, '#c8f0ff', 18);
  }
  if (primedMul !== 1) def = Object.assign({}, def, {
    dmg: def.dmg * primedMul, base: def.base * 1.35, scale: def.scale * 1.2 });
  // STOP-SIGNAL GUARD, melee half: the mirror only turns shots around, but the crossing
  // gate is a physical barrier -- swing into it and the bells chime and you eat the dizzy.
  // Checked before the counters so the gate cannot be traded into.
  if (victim.reflectT > 0 && !def._proj && isToq(victim) && attacker && attacker.idx !== undefined) {
    victim.reflectHit = true;
    attacker.stunT = Math.max(attacker.stunT, TOQ_GATE_DIZZY);
    attacker.vx *= 0.2; attacker.vy = Math.min(attacker.vy, 0);
    attacker.atk = null;
    hitstop = Math.max(hitstop, 4);
    flash = Math.max(flash, 4);
    ringFx(cx, cy, '#ffd040', 12, 4.5, 20, 3);
    burst(cx, cy, '#fff2a0', 14);
    return;
  }
  // SECCHAN ALERT! / MAGINE ILLUSION. Both are absorb windows, so they are checked before
  // the counters and before any damage is worked out -- taking the hit IS the move. The
  // radar shield answers projectiles too, and the shooter is the one who eats the squawk.
  if (victim.secchanT > 0 && (isZen(victim) || isGao(victim) || isKoh(victim)) && attacker && attacker.idx !== undefined) {
    // KATASOUL SHIELD is the third payout on the same window: the shell throws whoever
    // swung into it off their own feet and pays the Knight Gauge for the read.
    if (isKoh(victim)) { kohParryCatch(victim, attacker, cx, cy); return; }
    if (isGao(victim)) { gaoParryCatch(victim, attacker, cx, cy); return; }
    zenSecchanCatch(victim, attacker, cx, cy);
    return;
  }
  if (victim.counterT > 0 && !def._proj && attacker && attacker.idx !== undefined) {
    // two counters share the window: the Kawarimi substitutes and reappears behind
    // you, the Vector Counter answers from where it stands. `mult` is the tell.
    if (victim.counterDef && victim.counterDef.mult) triggerRiposte(victim, attacker, def);
    else triggerKawarimi(victim, attacker);
    return;
  }
  let mul = attacker ? dmgMul(attacker) : 1;
  // the wolf hits his marked prey harder -- and only his prey
  if (attacker && attacker.c.mech === 'hunt' && attacker.mech.prey === victim.idx) mul *= PREY_DMG;
  if (attacker) { victim.lastHitBy = attacker.idx; victim.lastHitT = frame; }
  if (def.subjectBit && attacker) teachSubject(attacker, def.subjectBit);
  // THIEF DASH -> mark. Only the R-SHIFT dash carries def.steal.
  if (def.steal && attacker && attacker.stocks > 0 && victim.c.mech && !mechStolen(victim)) {
    stealMechanic(attacker, victim);
  }
  // the Magic Hand caught them: cash the Strike
  if (def.seize && attacker && attacker.stocks > 0 && attacker.atk && !attacker.atk.paid) {
    itadakiPayoff(attacker, victim);
  }
  // ACCELTECTOR: the golden armor eats 30% of every hit while it's bolted on
  const advReduced = victim.c.mech === 'adventurer' && victim.mech.acceltector > 0;
  // IRON WALL: FiveBlue braces in front of him. The stance carries `armor` for the
  // knockback below; this is the share of the damage the brace itself eats.
  const braced = (victim.atk && victim.atk.def && victim.atk.def.dmgTakenMul && victim.atk.phase !== 'rc')
    ? victim.atk.def.dmgTakenMul : 1;
  const dmg = def.dmg * mul * (advReduced ? ADV_ACCEL_REDUCE : 1) * braced * zenTakenMul(victim);
  victim.dmg += dmg;
  if (attacker) {
    attacker.dealt += dmg;                      // results-screen stat only
    feedInstall(attacker, dmg * 0.30);          // dealing damage charges the Install
    // KNIGHT GAUGE: the guide's deal-side scale is 0.35, not the shared 0.30, so the
    // difference is topped up here rather than by giving kohFeed() a second call site
    // that would also have to know which direction the damage went.
    if (isKoh(attacker)) kohFeed(attacker, dmg * (KOH_DEAL_SCALE - 0.30));
    // a landed special ends Red Racer's gear lockout, exactly as the design notes say
    if (attacker.c.mech === 'gear' && attacker.atk &&
        (attacker.atk.kind === 'special' || attacker.atk.kind === 'special2')) {
      attacker.mech.lock = 0;
    }
    // JAVELIN CRASH landing chips away at the next Treasure Cache slot
    if (attacker.c.mech === 'adventurer' && attacker.atk && attacker.atk.kind === 'special') {
      const am = attacker.mech;
      am.javelinHits = (am.javelinHits || 0) + 1;
      if (am.javelinHits >= ADV_CACHE_HITS) {
        am.javelinHits = 0;
        if (am.cache < ADV_CACHE_MAX) {
          am.cache++;
          ringFx(attacker.x, attacker.y - attacker.h / 2, '#ffd700', 26, -2.0, 18, 3);
          burst(attacker.x, attacker.y - attacker.h / 2, '#ffe066', 10);
        }
      }
    }
  }
  feedInstall(victim, dmg * 0.22);              // ...and so does eating one
  // DINO GUTS: every point of raw damage taken is a point of gauge, at the guide's 1.0x
  // rather than the shared 0.22 -- feedInstall refuses this mechanic precisely so that
  // this one line is the whole on-hit economy.
  if (isAba(victim)) abaGuts(victim, dmg * ABA_TAKE_SCALE);
  // IMAGINATION scales how far a hit SENDS without changing what it costs, so it rides
  // here rather than in `mul` -- see kbMul().
  const kb = (def.base * mul + victim.dmg * def.scale) / weightOf(victim) * (attacker ? kbMul(attacker) : 1);
  const a = def.ang * Math.PI / 180;
  // Stage hazards have no attacker to stand next to, but a barrel still has to knock you
  // the way it was rolling -- `stageDir` lets them state it outright.
  const dir = def.stageDir !== undefined ? def.stageDir
            : (attacker ? (victim.x >= attacker.x ? 1 : -1) : (victim.facing * -1));
  victim.vx = Math.cos(a) * kb * dir;
  victim.vy = -Math.sin(a) * kb;
  victim.hitstun = Math.floor(kb * 2.1) + 6;
  // TEKKYOUCLAW round: the pink Ressha holds them still a beat longer, which is what
  // makes it the combo-starter of the five rather than the damage one.
  if (def.hitstunAdd) victim.hitstun += def.hitstunAdd;
  // RED RESSHA round: sets them alight for TOQ_BURN_DUR. Tracked on the victim and
  // ticked in updatePlayer, so it keeps burning after the shot itself is gone.
  if (def.burn) {
    victim.burnT = Math.max(victim.burnT || 0, def.burn);
    victim.burnBy = attacker ? attacker.idx : -1;
  }
  // EMERGENCY RESPONSE: GO-Red's rescue training gets him back on his feet faster
  if (victim.c.mech === 'tether') { victim.hitstun = Math.floor(victim.hitstun * 0.85); victim.mech.zip = null; }
  // ABARE BRACE CHARGE: he took that one on purpose. Half the hitstun, and abaGuts() has
  // already paid the 1.5x -- the two halves of the same 30-frame window.
  if (isAba(victim) && victim.mech.abaBraceT > 0) {
    victim.hitstun = Math.floor(victim.hitstun * ABA_BRACE_STUN);
    ringFx(victim.x, victim.y - victim.h / 2, '#ff8030', 18, 2.2, 14, 3);
  }
  // SUPER ARMOUR -- Dame! Zettai Giri plants him. The damage still lands; the
  // knockback and the hitstun do not, and the swing is not interrupted.
  // BoukenRed gets the same treatment while AccelTector is bolted on, or for
  // 4 seconds off a spent Salamander Scale -- neither one is mid-swing-only.
  const advArmored = victim.c.mech === 'adventurer' &&
    (victim.mech.acceltector > 0 || (victim.mech.buffType === 'scale' && victim.mech.buffTimer > 0));
  // MAX RYUSOULRED: the gold plate is complete flinch and knockback immunity for the
  // whole six seconds, not a mid-swing-only armour -- the guide asks for it outright,
  // and it is the entire reason the install is worth a full gauge.
  const kohArmored = isKoh(victim) && victim.mech.knightT > 0;
  if ((victim.atk && victim.atk.def && victim.atk.def.armor && victim.atk.phase !== 'rc') ||
      advArmored || kohArmored || braceArmored(victim)) {
    // the Iron Wall has no hitbox: standing a hit up is the whole move, so that is
    // what teaches P.E. rather than any damage it deals
    if (victim.atk && victim.atk.def && victim.atk.def.subjectBit) {
      teachSubject(victim, victim.atk.def.subjectBit);
    }
    victim.vx *= 0.15; victim.vy = 0; victim.hitstun = 0;
    victim.grounded = victim.grounded;
    burst(cx, cy, '#ffd040', 8);
    ringFx(victim.x, victim.y - victim.h / 2, '#ffd040', 20, 2.2, 12, 3);
    hitstop = CFG.hitstopBase + 2;
    return;
  }
  victim.grounded = false;
  victim.atk = null; victim.shielding = false; victim.dodge = null; victim.summon = null;
  victim.zip = null; victim.zipHit = null;
  victim.reflectT = 0;          // the mirror only stops shots -- a swing takes it off him
  const KA = attacker ? kanjiOf(attacker) : null;
  if (KA && KA.id === 'thunder' && !def._proj && Math.random() < 0.2) {
    victim.stunT = Math.max(victim.stunT, 24);           // \u96f7 bites with lightning
    burst(cx, cy, '#ffd020', 8);
  }
  const KV = kanjiOf(victim);
  if (KV && KV.id === 'warrior') { victim.vx *= 0.85; victim.vy *= 0.85; }   // \u6b66 stands firm
  victim.anim = 'hurt'; victim.animT = 0;
  sfx('hit', def.dmg);
  hitstop = CFG.hitstopBase + Math.floor(def.dmg / 4);
  shake = Math.min(14, 3 + kb);
  const fxc = attacker ? attacker.pal.fx : '#ff8040';
  burst(cx, cy, '#fff2a0', 10);
  burst(cx, cy, fxc, 8);
  ringFx(cx, cy, '#ffffff', 4, 4, 14, 3);
  streaksFx(cx, cy, Math.atan2(-Math.sin(a), Math.cos(a) * dir), 0.4, fxc, 6, 7);
  if (def.dmg >= 11) { flash = Math.max(flash, 4); ringFx(cx, cy, fxc, 10, 6, 20, 4); }
  // KIKAINOID GEAR riders -- the extra hitstop, the float, the bury, the drag, the pounce
  // and the sword chain. Last, so it can ADD to the hitstop the line above just set
  // rather than have its own value overwritten by it.
  if (attacker && isZen(attacker)) zenOnHit(attacker, victim, def, cx, cy);
}
function blockHit(victim, attacker, def, cx, cy) {
  // SHINGOUHAMMER pressures guards rather than breaking them outright; the Imagination
  // Punch is the opposite -- it is built to shatter one.
  let smul = def.shieldMul || 1;
  if (attacker && isToq(attacker) && !def._proj) smul *= (toqColour(attacker).blockstun || 1);
  // VROON: the engine housings crush guards. +30% shield damage on melee, and 6 frames of
  // real block-stun -- `hitstun` is what gates `free` in updatePlayer, so setting it here
  // is what actually locks the blocker down rather than merely chipping the bar.
  if (attacker && isZen(attacker) && !def._proj) {
    const g = zenGear(attacker);
    if (g.shieldMul) smul *= g.shieldMul;
    if (g.blockstun) victim.hitstun = Math.max(victim.hitstun, g.blockstun);
  }
  // ANKYLOSOUL: the guide's +30% shield-break damage and 8 extra frames of hitstop on
  // block. The hitstop is the global impact freeze rather than the victim's hitstun --
  // "extra frames of hitstop on block" is a feel on the exchange, not a lockdown, which
  // is what VROON's `blockstun` above is for.
  if (attacker && isKoh(attacker) && !def._proj) {
    const ks = kohSoul(attacker);
    if (ks.shieldMul) smul *= ks.shieldMul;
    if (ks.hitstop) hitstop = Math.max(hitstop, ks.hitstop);
  }
  victim.shieldHP -= def.dmg * CFG.shieldDmgMult * smul;
  // SPITE GUARD. Ryoga's guard leaks: a fifth of the blocked damage goes through as real
  // HP, and that leak converts at DOUBLE rate. It is what stops an opponent from starving
  // the Dino Guts gauge by never opening him up -- blocking a 10-damage swing costs him
  // 2 HP and pays +4 Dino Guts. The HP goes on before the gauge so a guard that finishes
  // him still pays out, the same order applyHit uses.
  if (isAba(victim)) {
    const leak = def.dmg * ABA_CHIP_FRAC;
    victim.dmg += leak;
    abaGuts(victim, leak * ABA_CHIP_SCALE);
    burst(cx, cy, '#ff6030', 4);
  }
  const dir = victim.x >= attacker.x ? 1 : -1;
  victim.vx += dir * 3;
  hitstop = Math.max(hitstop, 2);
  sfx('block');
  burst(cx, cy, victim.pal.fx, 6);
  ringFx(victim.x, victim.y - victim.h / 2, victim.pal.fx, 30, 3, 12, 3);
  if (victim.shieldHP <= 0) shieldBreak(victim);
}
function shieldBreak(p) {
  sfx('shieldbreak');
  p.shielding = false;
  p.shieldHP = 45;               // partial refill once stun ends
  p.stunT = CFG.shieldBreakStun;
  // IMAGINATION failsafe: a broken guard blows the transformation. He fights on
  // untransformed until it comes back, and the Imagination Punch is his way out.
  if (isToq(p)) {
    p.mech.demorphed = true;
    p.mech.demorphT = TOQ_DEMORPH_DUR;
    burst(p.x, p.y - p.h / 2, '#ffffff', 20);
    ringFx(p.x, p.y - p.h / 2, '#8a8a94', 30, 2.6, 22, 3);
  }
  p.vy = -6; p.grounded = false;
  shake = 14; flash = Math.max(flash, 6);
  ringFx(p.x, p.y - p.h / 2, '#ffffff', 10, 7, 26, 5);
  ringFx(p.x, p.y - p.h / 2, p.pal.fx, 6, 5, 22, 3);
  burst(p.x, p.y - p.h / 2, '#ffe040', 22);
}
function hitboxRect(p, def) {
  if (def.around) {   // a burst centred on the fighter, not swung in front of him
    const [ox, oy, bw, bh] = def.box;
    return { x: p.x + ox, y: p.y - p.h / 2 + oy, w: bw, h: bh };
  }
  const [ox, oy, w0, h] = def.box;
  // GAOGUARDIAN's bronze peacock decals extend every swing by 15%. The box is widened
  // about its own centre and the centre pushed out to match, so the extra reach lands in
  // FRONT of him rather than behind -- growing it in place would give him a rear hitbox.
  // TRICERASOUL does the same for the same reason: the guide's +15% is "disjointed
  // hitboxes", which is reach in FRONT of him, not a box grown in place.
  const r = (isGao(p) && gaoStance(p).reach) || (isKoh(p) && kohSoul(p).reach) || 1;
  const w = w0 * r;
  const cx = p.x + p.facing * ox * r, cy = p.y - p.h / 2 + oy;
  return { x: cx - w / 2, y: cy - h / 2, w, h };
}
function hurtboxRect(p) { return { x: p.x - p.w / 2, y: p.y - p.h, w: p.w, h: p.h }; }
function overlap(a, b) { return a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y; }

// ---------------- PROJECTILES ----------------
// Every special is a summon: the sprite forms in the fighter's hands and is
// launched FROM there. muzzle() is that hand point, so nothing ever appears
// detached from the character who threw it.
function muzzle(p) {
  return { x: p.x + p.facing * 30, y: p.y - p.h * 0.58 };
}
// LUCKY STAR auto-enhance: if ShiShi has a banked star, his next NEUTRAL/SIDE special
// spends one and fires its Enhanced form (bigger Regulus orb + a meteor shower, or a
// harder Regulus Impact). Returns the def to actually run -- enhanced copy, or the base.
function luckyEnhance(p, kind, def) {
  if (p.c.mech !== 'lucky' || (p.mech.stars || 0) <= 0) return def;
  if (kind !== 'special' && kind !== 'sspecial') return def;      // only neutral & side enhance
  const banked = p.mech.stars;            // before the spend -- that is the tier
  p.mech.stars--;
  const e = Object.assign({}, def);
  e.enhanced = true;
  e.meteorTier = Math.max(0, Math.min(3, banked));
  e.meteors = 3;                                                  // rains 3 meteors on the active frame
  e.dmg = def.dmg ? Math.round(def.dmg * 1.4) : def.dmg;         // the melee side hits harder
  if (def.proj) e.proj = Object.assign({}, def.proj, {
    // horizontal orb that colour-shifts red->orange->yellow->green->blue as it travels
    sprite: 'reguorb2a', frames: ['reguorb2a', 'reguorb2b', 'reguorb2c', 'reguorb2d', 'reguorb2e'], fstep: 3,
    sc: (def.proj.sc || 1) * 1.3, spin: false, grow: 0,
    dmg: Math.round(def.proj.dmg * 1.5), base: def.proj.base + 2, scale: def.proj.scale + 0.02 });
  p.mech.flash = { sprite: 'starmeteor', t: 26, total: 26 };      // step-3 slot-machine replaces this
  flash = Math.max(flash, 6); shake = Math.max(shake, 6);
  ringFx(p.x, p.y - p.h / 2, '#ffd700', 30, -2.2, 20, 4);
  return e;
}
// Enhanced Regulus meteor shower: N meteors fall from the sky in front of ShiShi.
function spawnMeteors(p, n, tier) {
  const stage = PLATFORMS[0], dir = p.facing;
  const pal = METEOR_TIERS[Math.max(0, Math.min(METEOR_TIERS.length - 1, tier | 0))];
  for (let i = 0; i < n; i++) {
    const px = p.x + dir * (56 + i * 66) + (Math.random() - 0.5) * 26;
    const py = stage.y - 250 - Math.random() * 40;
    const name = pal[i % pal.length];
    const img = fxSprites[name] || fxSprites['meteor']; const sc = 1.1;
    const w = img ? img.width * sc : 24, h = img ? img.height * sc : 50;
    projectiles.push({ owner: p.idx, def: { dmg: 6, base: 5, scale: 0.08, ang: 72 },
      sprite: fxSprites[name] ? name : 'meteor', sc, frames: null, fstep: 6, x: px, y: py,
      vx: dir * 1.1, vy: 9 + Math.random() * 2, gravity: 0.35, drives: false, grow: 0,
      landed: false, pierce: false, hitIds: {}, role: null, retAt: 0, spin: false, returning: false,
      w, h, baseW: w, baseH: h, life: 72, maxLife: 72, fx: '#ff5020', facing: dir, age: 0 });
  }
  shake = Math.max(shake, 7);
}
function spawnProjectile(p, pd) {
  pd._proj = true;
  const spriteName = resolveFx(p, pd.sprite);      // Install level / Chrono state picks the art
  const img = fxSprites[spriteName];
  const m = muzzle(p);
  let sc = pd.sc || 1, pv = pd.pv;
  // straight off the Carranger sheet: gears 2-4 give +20% projectile size AND speed
  if (p.c.mech === 'gear' && p.mech.gear > 1) { sc *= 1.2; pv *= 1.2; }
  const w = img ? img.width * sc : 70;
  const h = img ? img.height * sc : 40;
  // at FULL INSTALL the Drill Sniper is a screen lance -- it punches through everyone
  const pierce = !!pd.pierce || (pd.sprite === 'drill' && p.c.mech === 'install' && installTier(p) >= 4);
  const pr = {
    owner: p.idx, def: pd, sprite: spriteName, sc,
    frames: pd.frames || null, fstep: pd.fstep || 6,
    x: m.x, y: m.y,
    vx: p.facing * pv, vy: pd.vy0 !== undefined ? pd.vy0 : (pd.gravity ? -2.2 : 0),
    gravity: pd.gravity || 0, drives: !!pd.drives, grow: pd.grow || 0, landed: false,
    bounces: pd.bounces || 0,           // rebounds left off the deck before it settles
    splashed: false,                    // `splash` blast fires once, see detonate()
    pierce, hitIds: {}, role: pd.role || null, retAt: pd.retAt || 0, spin: !!pd.spin, returning: false,
    w, h, baseW: w, baseH: h,
    life: pd.plife, maxLife: pd.plife,
    // FiveRed's Blaster and subject shots carry the active subject's colour instead
    // of his own; everyone else falls through to the fighter's palette.
    fx: pd.fxcol || p.pal.fx, facing: p.facing, age: 0,
  };
  if (pd.road) {                              // garage cars deploy onto the road, not mid-air
    const gy = groundYAt(pr.x);
    if (gy < H) { pr.y = gy - pr.h / 2; pr.landed = true; pr.drives = true; }
    else { pr.gravity = 0.5; pr.drives = true; }     // dispatched over a gap: drop in
  }
  projectiles.push(pr);
  // launch flash, at the hands
  ringFx(m.x, m.y, p.pal.fx, 8, 4, 18, 4);
  streaksFx(m.x, m.y, p.facing > 0 ? 0 : Math.PI, 0.5, p.pal.fx, 8, 9);
  burst(m.x, m.y, '#fff2a0', 6);
  shake = Math.max(shake, 4);
}
// Where ground FX should land under `x`. Solid tops only, lowest one wins -- that is the
// surface you would actually come to rest on. Single-platform stages answer exactly as
// the old plats[0] lookup did; the multi-island stages now answer at all.
function groundYAt(x) {
  let best = H + 100;
  for (const pl of PLATFORMS) {
    if (!pl.solid || x <= pl.x || x >= pl.x + pl.w) continue;
    if (pl.y > best || best === H + 100) best = pl.y;
  }
  return best;
}

// The surface a FALLING body at (x, y) would actually come to rest on: the highest
// solid top that is still at or below it.
//
// groundYAt() answers a deliberately different question -- the LOWEST surface at x --
// which is what road vehicles and ground FX want. For an arcing projectile it is wrong
// wherever two SOLID platforms overlap in x: on SENTAI FINAL FRONTIER the catwalks
// (y 405) sit over the rock shelf (y 505), so a shell falling onto a catwalk ignored it
// and kept going to the shelf. Impact, bounce and splash all fired in the wrong place.
// Soft (pass-through) platforms are correctly still ignored -- a shot should fall past
// those, and does, because they are not `solid`.
function landingYAt(x, y) {
  let best = H + 100;
  for (const pl of PLATFORMS) {
    if (!pl.solid || x <= pl.x || x >= pl.x + pl.w) continue;
    if (pl.y >= y - 2 && pl.y < best) best = pl.y;
  }
  return best;
}

// ---------------- FX / PARTICLES ----------------
function burst(x, y, color, n) {
  for (let i = 0; i < n; i++) {
    const a = Math.random() * Math.PI * 2, s = 1 + Math.random() * 5;
    particles.push({ type:'spark', x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s,
                     life: 14 + Math.random() * 14, maxLife: 28, color, r: 2 + Math.random() * 3 });
  }
}
function flameFx(x, y, color) {
  particles.push({ type:'flame', x, y, vx: (Math.random() - 0.5) * 1.2, vy: -0.5 - Math.random(),
                   life: 10 + Math.random() * 10, maxLife: 20, color, r: 2.5 + Math.random() * 3 });
}
function ringFx(x, y, color, r0, dr, life, lw) {
  particles.push({ type:'ring', x, y, r: r0, dr, life, maxLife: life, color, lw: lw || 3 });
}
function streaksFx(x, y, ang, spread, color, n, speed) {
  for (let i = 0; i < n; i++) {
    const a = ang + (Math.random() - 0.5) * spread * 2;
    const s = speed * (0.6 + Math.random() * 0.8);
    particles.push({ type:'streak', x, y, vx: Math.cos(a) * s, vy: -Math.sin(a) * s,
                     life: 10 + Math.random() * 8, maxLife: 18, color, r: 2 });
  }
}
function spawnRing(p) {
  for (let i = 0; i < 20; i++) {
    const a = (i / 20) * Math.PI * 2;
    particles.push({ type:'spark', x: p.x + Math.cos(a) * 36, y: p.y - 32 + Math.sin(a) * 36,
                     vx: Math.cos(a) * 1.4, vy: Math.sin(a) * 1.4, life: 26, maxLife: 26, color: p.pal.fx, r: 3 });
  }
  ringFx(p.x, p.y - 32, p.pal.fx, 12, 3, 22, 3);
}
function updateParticles() {
  for (let i = particles.length - 1; i >= 0; i--) {
    const pt = particles[i];
    if (pt.type === 'ring') { pt.r = Math.max(0, pt.r + pt.dr); }
    else if (pt.type === 'flame') { pt.x += pt.vx; pt.y += pt.vy; pt.vy -= 0.12; pt.vx *= 0.95; }
    else if (pt.type === 'streak') { pt.x += pt.vx; pt.y += pt.vy; pt.vx *= 0.92; pt.vy *= 0.92; }
    else { pt.x += pt.vx; pt.y += pt.vy; pt.vy += 0.08; }
    pt.life--;
    if (pt.life <= 0) particles.splice(i, 1);
  }
}
function drawParticles() {
  for (const pt of particles) {
    const a = Math.max(0, pt.life / pt.maxLife);
    ctx.globalAlpha = a;
    if (pt.type === 'ring') {
      ctx.strokeStyle = pt.color; ctx.lineWidth = pt.lw * a + 0.5;
      if (pt.r <= 0) continue;                       // a fully collapsed ring has nothing to draw
      ctx.beginPath(); ctx.arc(pt.x, pt.y, pt.r, 0, 7); ctx.stroke();
    } else if (pt.type === 'streak') {
      ctx.strokeStyle = pt.color; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.moveTo(pt.x, pt.y); ctx.lineTo(pt.x - pt.vx * 3, pt.y - pt.vy * 3); ctx.stroke();
    } else {
      ctx.fillStyle = pt.color;
      ctx.beginPath(); ctx.arc(pt.x, pt.y, pt.r * (pt.type === 'flame' ? a : 1), 0, 7); ctx.fill();
    }
  }
  ctx.globalAlpha = 1;
}

// ---------------- COMPANION CAMEOS (Don Momotaro's Avataro team) ----------------
// Each of Don's specials is a two-person beat: a teammate teleports in as their OWN
// figure, does their thing, and teleports back out -- Don keeps fighting throughout.
// The projectile/hitbox is still owned by Don's move; the cameo is the on-screen
// teammate, drawn UNTINTED so Saru stays blue / Oni stays yellow / Inu stays black.
// (Kiji's Up special is a carry, so his wings live on Don's own `kiji` frames instead.)
const CAMEOS = {
  // Momotaro form -- the base DonBrothers team
  inu:  { frames: ['inubro0', 'inubro1'],                     sc: 0.62, fps: 9,  dx: 40, dy: 0,   drop: 0,  smoke: '#12121c' },
  saru: { frames: ['sarubro0', 'sarubro1', 'sarubro2', 'sarubro3'], sc: 0.68, fps: 13, dx: 54, dy: 0,   drop: 0,  smoke: '#2a54ff' },
  oni:  { frames: ['onisis0', 'onisis1'],                     sc: 0.70, fps: 7,  dx: 34, dy: 0,   drop: 96, smoke: '#ffd020' },
  // Robotaro form -- the same team, mecha-upgraded (bigger, so slightly smaller draw scale)
  inuR: { frames: ['rinu0', 'rinu1'],                         sc: 0.58, fps: 9,  dx: 44, dy: 0,   drop: 0,  smoke: '#c0c8d8' },
  saruR:{ frames: ['rsaru0', 'rsaru1', 'rsaru2'],             sc: 0.60, fps: 12, dx: 56, dy: 0,   drop: 0,  smoke: '#2a54ff' },
  oniR: { frames: ['roni0', 'roni1'],                         sc: 0.62, fps: 7,  dx: 36, dy: 0,   drop: 96, smoke: '#ffd020' },
  // The Hoshikawa siblings. One drawn pose each off row 26, and drawCameos() paints
  // them untinted, which is what keeps FiveBlue blue instead of inheriting Gaku's
  // red palette. `dx` here is the side-special assist mark; the Earth Cannon
  // overrides it to line them up.
  // Two sets, because the same sibling is doing two different jobs. The ASSIST
  // cameos are the sibling mid-move, lifted from their own side-special row -- a
  // parade portrait standing next to a judo throw is what made these read as inert
  // cardboard. Only FiveBlack's row draws him twice, so he is the only one who gets
  // a real two-frame beat; drawCameos() plays a frame list once and holds the last,
  // so the others simply hold their single pose.
  // Art off `fivered v1-1.png` row 25, harvested by `--fx-only` -- FiveRed's own
  // atlas stays on v1-3, which draws each sibling exactly ONCE and so could only
  // ever hold a pose. v1-1 draws all four three times, which is a real animation,
  // and at a consistent ~77px: mixing v1-3's 104px portraits with its 50-62px
  // action rows had the assists rendering at roughly half FiveRed's 86px.
  // sc 1.12 = 86/77, so a sibling stands the same height as the fighter.
  // drawCameos() plays a frame list ONCE and holds the last, so this is a beat,
  // not a loop -- they arrive, act, and are gone with the move.
  fmblue:   { frames: ['frblue0', 'frblue1', 'frblue2'],       sc: 1.12, fps: 11, dx: 44, dy: 0, drop: 0, smoke: '#2a6fe0' },
  fmblack:  { frames: ['frblack0', 'frblack1', 'frblack2'],    sc: 1.12, fps: 11, dx: 46, dy: 0, drop: 0, smoke: '#202028' },
  fmpink:   { frames: ['frpink0', 'frpink1', 'frpink2'],       sc: 1.12, fps: 11, dx: 42, dy: 0, drop: 0, smoke: '#f070b0' },
  fmyellow: { frames: ['fryellow0', 'fryellow1', 'fryellow2'], sc: 1.12, fps: 11, dx: 46, dy: 0, drop: 0, smoke: '#f0d020' },
  // The Earth Cannon line holds the FIRST pose of the same set -- ranked behind a
  // tripod-mounted gun they should be braced, not mid-throw, and one shared set of
  // art keeps the whole crew at one scale.
  fmbluecrew:   { frames: ['frblue0'],   sc: 1.12, fps: 6, dx: -64,  dy: 0, drop: 0, smoke: '#2a6fe0' },
  fmblackcrew:  { frames: ['frblack0'],  sc: 1.12, fps: 6, dx: -88,  dy: 0, drop: 0, smoke: '#202028' },
  fmpinkcrew:   { frames: ['frpink0'],   sc: 1.12, fps: 6, dx: -112, dy: 0, drop: 0, smoke: '#f070b0' },
  fmyellowcrew: { frames: ['fryellow0'], sc: 1.12, fps: 6, dx: -136, dy: 0, drop: 0, smoke: '#f0d020' },
  fmg6:     { frames: ['frg6b'],    sc: 1.02, fps: 6, dx: -40, dy: 0, drop: 0, smoke: '#e8e8f0' },
};
let cameos = [];
// `dxOverride` places one cameo somewhere other than its default mark. The Earth
// Cannon spawns up to four of these at once and they have to form a line rather
// than stack on the same spot, while the same sprite used as a side-special assist
// wants its own single position.
function spawnCameo(p, key, dxOverride) {
  const cd = CAMEOS[key];
  if (!cd) return;
  const a = p.atk;
  const total = a ? (a.def.st + a.def.ac + Math.min(a.def.rc || 8, 14)) : 34;
  const x = p.x + p.facing * (dxOverride === undefined ? cd.dx : dxOverride);
  const y = p.y + (cd.dy || 0);
  cameos.push({ frames: cd.frames, sc: cd.sc, fps: cd.fps, x, y0: y, drop: cd.drop || 0,
                facing: p.facing, t: 0, total, smoke: cd.smoke });
  burst(x, y - 26 * cd.sc, cd.smoke, 12);
  ringFx(x, y - 26 * cd.sc, cd.smoke, 14, 2.4, 16, 3);
}
function updateCameos() {
  for (let i = cameos.length - 1; i >= 0; i--) {
    const c = cameos[i];
    c.t++;
    if (c.t >= c.total) {
      burst(c.x, c.y0 - 26 * c.sc, c.smoke, 10);      // teleport-out puff
      cameos.splice(i, 1);
    }
  }
}
function drawCameos() {
  for (const c of cameos) {
    const imgs = c.frames.map(n => fxSprites[n]).filter(Boolean);
    if (!imgs.length) continue;
    const fi = Math.min(imgs.length - 1, Math.floor(c.t * c.fps / 60));
    const img = imgs[fi];
    // drop-in: fall from above onto the mark over the first 8 frames (Oni Sister)
    const dropT = Math.min(1, c.t / 8);
    const y = c.y0 - c.drop * (1 - dropT);
    let alpha = 1;
    if (c.t < 6) alpha = c.t / 6;                       // teleport-in fade
    else if (c.t > c.total - 8) alpha = Math.max(0, (c.total - c.t) / 8);  // teleport-out fade
    const w = img.width * c.sc, h = img.height * c.sc;
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.translate(c.x, y);
    ctx.scale(c.facing, 1);
    ctx.drawImage(img, -w / 2, -h, w, h);              // feet planted at y
    ctx.restore();
  }
  ctx.globalAlpha = 1;
}

// ---------------- UPDATE: FIGHT ----------------
function toSelect() {
  trainPause = false; showMoves = false; movesFor = 0;
  screen = 'select';
  locked = [false, false, false, false];
  pickIdx = 0;                      // without this the select screen ignores all input
}
function updateFight() {
  if (anyTap('back')) { toSelect(); return; }
  if (winner === -1 && (anyTap('start') || (mode === 'training' && pressed['KeyP']))) {
    trainPause = !trainPause;                                       // ENTER (or P in training) = pause
    showMoves = false; movesFor = 0;
  }
  if (trainPause && winner === -1 && pressed['KeyM']) {             // M pages through movelists
    if (!showMoves) { showMoves = true; movesFor = 0; }
    else if (movesFor + 1 < players.length) movesFor++;
    else { showMoves = false; movesFor = 0; }
  }
  if (trainPause && winner === -1 && !pressed['KeyO']) return;      // frozen; O steps a frame
  if (hitstop > 0) { hitstop--; return; }
  frame++;
  const freeze = countdown > 0;      // capture before the tick, so all 180 frames are frozen
  if (countdown > 0) {
    countdown--;
    for (const p of players) p.invuln = Math.max(p.invuln, 2);   // no free hits on the drop-in
    if (countdown > 0 && countdown % 60 === 0) sfx('count');
    if (countdown === 0) { flash = Math.max(flash, 6); shake = Math.max(shake, 5); sfx('go'); }
  }
  if (mode === 'training') {
    if (pressed['KeyT']) {                       // wake the dummy up / put it back to sleep
      const d = players[1];
      d.cpu = !d.cpu;
      burst(d.x, d.y - d.h / 2, d.cpu ? '#ff5050' : '#5a5a66', 8);
    }
    if (pressed['KeyR']) trainingReset();
    if (pressed['KeyH']) showBoxes = !showBoxes;
    if (anyTap('back')) { toSelect(); return; }
  }
  const alive = players.filter(p => p.stocks > 0);
  if (mode !== 'training' && winner < 0) {
    // In team play the match ends when only one TEAM has anyone left standing, not
    // when one player does -- otherwise a 2v2 would end the moment it became a 2v1.
    if (teamsOn()) {
      const teams = new Set(alive.map(p => p.team));
      if (teams.size <= 1) winner = alive.length ? alive[0].idx : -2;
    } else if (alive.length <= 1) {
      winner = alive.length ? alive[0].idx : -2;
    }
    if (winner !== -1) endMatch();
  }
  if (winner !== -1) {
    updateWinScreen();
    if (anyTap('start')) { toSelect(); }
    if (pressed['KeyR'] || anyTap('light')) { startFight(); return; }        // rematch, same fighters
    updateParticles();
    return;
  }

  // CHRONO ACCESS: while Time Red is overclocked the rest of the world drops into slow
  // motion. He moves every frame; everyone else advances on 1 of every 3, so he gets a
  // free burst window until he cashes it out with a special hit.
  const chronoP = players.find(p => p.stocks > 0 && p.c.mech === 'chrono' && p.mech.active > 0);
  const slowFrame = chronoP && (frame % 3 !== 0);

  for (const p of players) {
    if (p.stocks <= 0) continue;
    if (p.respawnT > 0) { p.respawnT--; if (p.respawnT === 0) respawn(p); continue; }
    // slowed world: everyone but the chrono holder is nearly frozen -- keep only the
    // cosmetic invuln blink ticking so hitstun/attacks resolve in Time Red's fast time.
    if (slowFrame && p !== chronoP) {
      if (p.invuln > 0 && frame % 2 === 0) p.invuln--;
      continue;
    }
    if (p.invuln > 0) p.invuln--;
    if (p.slowT > 0) p.slowT--;
    if (p.gateT > 0) p.gateT--;    // the crossing gate lifts when the reflect window ends
    // RAIL SLIDE: hold the speed for the whole committed part of the move -- startup AND
    // active -- rather than setting vx once and letting friction and the walking clamps
    // eat it. Gating this on the active phase alone left the 8f startup falling to
    // gravity at walking pace, so the "charge" travelled 27px. Recovery is not included:
    // that is where he is supposed to slow down. The flag also drops if the move is torn
    // away by a KO or a stage transition, or he would keep uncapped speed for good.
    if (p.slideT > 0) {
      const A = p.atk;
      if (A && A.def && A.def.railslide && A.phase !== 'rc') {
        p.slideT--;
        p.vx = p.facing * (p.grounded ? A.def.slide : A.def.slideAir);
        if (!p.grounded) p.vy = Math.min(p.vy, 0.8);   // rides level, not an arc
        if (p.slideT % 3 === 0) layRail(p);
        streaksFx(p.x - p.facing * 18, p.y - 10 - Math.random() * 26,
                  p.facing > 0 ? Math.PI : 0, 0.18, '#ffffff', 3, 12);
      } else p.slideT = 0;
    }
    // MAGINE FLOAT: the glitter keeps them hanging for ZEN_MAGINE_FLOAT frames, which is
    // what makes a connected Magine normal a juggle starter rather than a poke.
    if (p.floatT > 0) {
      p.floatT--;
      if (!p.grounded && frame % 4 === 0)
        particles.push({ type:'spark', x: p.x + (Math.random() - 0.5) * 28,
          y: p.y - Math.random() * p.h, vx: 0, vy: -0.5, life: 14, maxLife: 14,
          color: '#ffa8d8', r: 1.8 });
    }
    // RED RESSHA BURN: TOQ_BURN_DPS a second while it lasts. Credited to whoever lit it,
    // so a burn that finishes someone is their KO and not a self-destruct.
    if (p.burnT > 0) {
      p.burnT--;
      if (frame % 30 === 0) {
        p.dmg += TOQ_BURN_DPS / 2;
        const lit = p.burnBy >= 0 ? players[p.burnBy] : null;
        if (lit && lit !== p && lit.stocks > 0) { p.lastHitBy = lit.idx; p.lastHitT = frame; }
      }
      if (frame % 6 === 0)
        flameFx(p.x + (Math.random() - 0.5) * p.w, p.y - Math.random() * p.h,
                Math.random() < 0.5 ? '#ff6030' : '#ffb040');
      if (p.burnT === 0) p.burnBy = -1;
    }
    if (p.stunT > 0) { p.stunT--; p.shielding = false; }
    p.animT++;
    if (p.ak) { updateAllKnight(p); continue; }        // scripted while the finish runs
    if (p.zip) { updateBrachioZip(p); continue; }      // being reeled by the Brachio arm
    if (p.kawa) { updateKawarimi(p); continue; }       // mid-substitution

    const inp = (freeze || p.stunT > 0) ? emptyInput() : (p.cpu ? cpuThink(p) : readHuman(p));
    p.inp = inp;

    // --- dodge tick ---
    if (p.dodge) {
      const d = p.dodge;
      d.t--;
      if (d.type === 'roll') { p.vx = d.dir * 7.5; p.facing = d.dir; }
      if (d.t <= 0) p.dodge = null;
    }

    // --- attack state machine ---
    if (p.spCool > 0) p.spCool--;
    if (p.spCool2 > 0) p.spCool2--;
    if (p.primed > 0) p.primed--;
    if (p.convoy) {                                   // COMBINATION DASH: one car every 5 frames
      const cv = p.convoy;
      if (cv.t % 5 === 0 && cv.list.length) {
        const cd = CAR_DEFS[cv.list.shift()];
        const saved = p.facing; p.facing = cv.dir;
        if (cd) spawnProjectile(p, Object.assign({}, cd, {
          sc: cd.sc * 0.82, dmg: cd.dmg * 0.55, base: cd.base * 0.7,
          pv: 9 + Math.random() * 2.5, plife: 70, gravity: 0,
          road: false, drives: false, pierce: true, spawnAt: 0,
          driveBy: true, carry: false, laser: false, spill: false }));
        p.facing = saved;
      }
      cv.t++;
      if (!cv.list.length && cv.t > 40) p.convoy = null;
    }
    if (p.primed > 0) p.primed--;
    if (p.spCool3 > 0) p.spCool3--;
    if (p.spCoolS > 0) p.spCoolS--;
    if (p.spCoolU > 0) p.spCoolU--;
    if (p.spCoolK > 0) p.spCoolK--;
    if (p.counterT > 0) {
      p.counterT--;
      p.anim = 'stance'; p.vx *= 0.7;
      if (frame % 4 === 0) ringFx(p.x, p.y - p.h / 2, '#60d080', 24, -1.2, 10, 2);
      if (p.counterT === 0) { p.stunT = Math.max(p.stunT, 14); p.counterDef = null; }   // whiffed: punishable
    }
    // MIRROR REFLECT holds a mirror out in front of him. It is not an attack, so it
    // has no recovery of its own -- a window that caught nothing pays for itself here.
    if (p.reflectT > 0) {
      p.reflectT--;
      p.anim = 'mirrorreflect'; p.vx *= 0.7;
      if (frame % 3 === 0) ringFx(p.x + p.facing * 26, p.y - p.h / 2, '#f070b0', 20, -1.4, 9, 2);
      if (p.reflectT === 0 && !p.reflectHit) p.stunT = Math.max(p.stunT, 12);
    }
    // SECCHAN ALERT! / MAGINE ILLUSION: the brace holds him still for its window. Whiffing
    // it costs the same short freeze the mirror's whiff does, so the parry is a read.
    if (p.secchanT > 0) {
      p.secchanT--;
      p.anim = p.secchanAnim || (p.secchanKind === 'illusion' ? 'illusion' : 'secchan');
      p.vx *= 0.7;
      if (frame % 3 === 0)
        ringFx(p.x, p.y - p.h / 2 - 12,
               p.secchanKind === 'gaobarrier' ? '#ffd77a' : p.secchanKind === 'gaoparry' ? '#ff8020'
               : p.secchanKind === 'illusion' ? '#ff70b0' : '#a86cff',
               18, -1.4, 9, 2);
      if (p.secchanT === 0) {
        p.mech.secchanParry = false;
        p.stunT = Math.max(p.stunT, 12);
      }
    }
    if (p.combo && p.combo.win > 0) p.combo.win--;
    updateMech(p);
    tickSummon(p);
    if (p.atk) {
      const A = p.atk;
      A.t--;
      if (A.phase === 'ac') A.acFrame++;
      if (inp.tapLight && ((A.comboIdx !== undefined && A.def.chain) || A.def.followUp)) A.queued = true;
      if (A.t <= 0) {
        if (A.phase === 'st') { A.phase = 'ac'; A.t = A.def.ac; A.acFrame = 0; onSpecialActive(p, A); }
        else if (A.phase === 'ac') { A.phase = 'rc'; A.t = A.def.rc; }
        else {
          const fin = A;
          // a seize that never caught anything hands most of the bank back
          if (fin.def.seize && !fin.paid && isBoost(p)) {
            gainBoost(p, STRIKE_WHIFF_REFUND);
            burst(p.x, p.y - p.h / 2, '#8a8a94', 8);
          }
          p.atk = null; p.anim = 'idle'; p.animT = 0;
          p.summon = null;      // no wind-up art may outlive the move that built it
          if (fin.queued && fin.comboIdx !== undefined && p.c.combo &&
              fin.comboIdx < zKit(p).combo.length - 1 && p.grounded) {
            startCombo(p, fin.comboIdx + 1);         // buffered press: the chain flows on
          } else if (fin.queued && fin.def.followUp && zKit(p)[fin.def.followUp] && p.grounded) {
            startAttack(p, 'heavy', zKit(p)[fin.def.followUp]);   // the tilt commits to the smash
          } else if (fin.comboIdx !== undefined && fin.def.chain) {
            p.combo = { stage: fin.comboIdx, win: fin.def.chain };
          }
        }
      }
      // per-frame behaviour while the attack is live
      if (p.atk && A.phase === 'ac') tickSpecial(p, A);
      // active melee hitbox
      if (p.atk && A.phase === 'ac' && !p.atkHit && A.def.box) {
        const HD = (A.def.fin && A.t <= 3) ? Object.assign({}, A.def, A.def.fin) : A.def;
        const hb = hitboxRect(p, HD);
        let connected = false;
        for (const q of players) {
          if (q === p || q.stocks <= 0 || q.invuln > 0 || q.respawnT > 0 || dodgeInv(q) || mechInvuln(q)) continue;
          if (overlap(hb, hurtboxRect(q))) {
            connected = true;                       // with 4 on stage, sweep them all
            // COMMAND GRAB: a grab is the answer to a shield, so it never blocks.
            if (q.shielding && !HD.grab) blockHit(q, p, HD, q.x, q.y - q.h / 2);
            else {
              if (HD.grab) seizeVictim(p, q, HD);
              applyHit(q, p, HD, q.x, q.y - q.h / 2);
            }
          }
        }
        if (connected) {
          p.atkHit = true;
          // HurricaneRed banks a Ninja Stock when the third chain hit lands
          if (p.c.mech === 'ninja' && A.comboIdx === 2 && p.mech.stocks < 3) {
            p.mech.stocks++;
            ringFx(p.x, p.y - p.h / 2, '#ff4040', 14, 2.5, 14, 3);
          }
        }
      }
    }

    // --- shield & dodges ---
    p.shielding = false;
    // The Secchan brace commits him for its 20 frames -- it is a read, and being able to
    // walk or swing out of it would make it a free option rather than a risk.
    // A held brace plants him for the same reason secchanT does. Without this he could
    // walk, jump and swing while wearing the brace's super armour, which is a different
    // and much worse move than the one being asked for.
    const free = !p.atk && p.hitstun <= 0 && !p.dodge && p.stunT <= 0 && p.secchanT <= 0 &&
                 !braceArmored(p);
    // R-SHIFT is the signature mechanic -- a single dedicated key.
    if (free && p.c.mech && inp.tapMech) {
      if (!mechAction(p, inp) && !p.cpu) burst(p.x, p.y - p.h / 2, '#5a5a66', 4);
    }
    if (free && p.grounded && inp.shield) {
      if (inp.tapLeft) startDodge(p, 'roll', -1);
      else if (inp.tapRight) startDodge(p, 'roll', 1);
      else if (inp.tapDown) startDodge(p, 'spot', 0);
      else {
        p.shielding = true;
        p.shieldHP -= CFG.shieldDrain;
        if (p.shieldHP <= 0) shieldBreak(p);
      }
    }
    if (free && !p.grounded && inp.tapShield && !p.airDodged) {
      p.airDodged = true;
      sfx('dodge');
      startDodge(p, 'air', 0);
    }
    if (!p.shielding && p.shieldHP < CFG.shieldMax) p.shieldHP = Math.min(CFG.shieldMax, p.shieldHP + CFG.shieldRegen);

    // --- movement ---
    const canAct = free && !p.shielding;
    if (p.hitstun > 0) p.hitstun--;
    let mx = 0;
    if (canAct || (p.atk && !p.grounded)) {
      if (inp.left) mx = -1;
      if (inp.right) mx = 1;
    }
    if (canAct && mx !== 0) p.facing = mx;
    const accel = p.grounded ? CFG.groundAccel : CFG.airAccel;
    p.vx += mx * accel;
    const cap = p.c.speed * speedMul(p) * (p.slowT > 0 ? 0.6 : 1);
    if (p.hitstun <= 0 && !p.dodge && !zipping(p) && !sliding(p)) p.vx = Math.max(-cap * 1.6, Math.min(cap * 1.6, p.vx));
    if (mx === 0 && !p.dodge && !zipping(p) && !sliding(p)) p.vx *= p.grounded ? CFG.groundFric : CFG.airFric;
    if (p.grounded && !p.dodge && Math.abs(p.vx) > cap && !zipping(p) && !sliding(p)) p.vx = cap * Math.sign(p.vx);

    // jumps
    if (canAct && inp.tapUp) {
      if (p.grounded) { p.vy = p.c.jump * jumpMul(p); p.grounded = false; sfx('jump'); }
      else if (p.jumps > 0) { p.jumps--; p.vy = p.c.jump * jumpMul(p) * 0.92; burst(p.x, p.y, p.pal.trim, 5); sfx('airjump'); }
    }
    // attacks
    if (canAct) {
      // HYPER LAST TRAIN CRASH -- Z and X together at half a gauge. Tested before either
      // button's own branch, because Z alone is the combo and X alone is the Bazooka and
      // whichever ran first would eat the input.
      if (isToq(p) && inp.tapLight && inp.tapSpecial && tryLastTrain(p)) { /* committed */ }
      // SUPER ZENKAI SUPER KICK -- Z and X together at a full ZenKaiju gauge, on the same
      // terms and for the same reason.
      else if (isZen(p) && inp.tapLight && inp.tapSpecial && tryZenkaiKick(p)) { /* committed */ }
      // The active configuration's Power Animal finisher, on the same terms and for the
      // same reason: Z alone is the claw combo and X alone is the Power Animal special.
      else if (isGao(p) && inp.tapLight && inp.tapSpecial && tryGaoFinish(p)) { /* committed */ }
      else if (inp.tapLight) {
        // Z, the melee button. In the air: directional airs (or a heavy on a held
        // direction for fighters without an air kit). On the ground: ▼+Z crouch poke,
        // ◀/▶/▲+Z the heavy (tilt), neutral Z the combo chain / jab.
        if (!p.grounded) {
          if (p.c.airs) startAir(p, inp);
          else startAttack(p, (inp.left || inp.right || inp.up) ? 'heavy' : 'light');
        }
        else if (inp.down) startAttack(p, 'light', zKit(p).crouchatk || zKit(p).light);
        // Tilts and a dash attack, for the fighters whose sheets draw them. Everyone
        // else falls through to the single directional heavy, unchanged.
        else if (inp.up && zKit(p).uptilt) startAttack(p, 'heavy', zKit(p).uptilt);
        else if ((inp.left || inp.right) && zKit(p).dashatk
                 && Math.abs(p.vx) > p.c.speed * 0.7) startAttack(p, 'heavy', zKit(p).dashatk);
        else if ((inp.left || inp.right) && zKit(p).sidetilt) startAttack(p, 'heavy', zKit(p).sidetilt);
        else if (inp.left || inp.right || inp.up) startAttack(p, 'heavy');
        else if (p.c.combo) startCombo(p);
        else startAttack(p, 'light');
      }
      else if (inp.tapSpecial) {
        // X, the special button, directional for everyone.
        // BACK+X first: it has to outrank the side special, which shares the key.
        if (p.c.strike && strikeInput(p, inp) && tryStrike(p)) { /* committed */ }
        else if (p.c.souls) {
          if (!ryusoulSpecial(p, inp) && !p.cpu) burst(p.x, p.y - p.h / 2, '#5a5a66', 4);
        }
        else if (p.c.beastkit) {
          if (!beastSpecial(p, inp) && !p.cpu) burst(p.x, p.y - p.h / 2, '#5a5a66', 4);
        }
        else if (p.c.dirkit) {
          if (!dirSpecial(p, inp) && !p.cpu) burst(p.x, p.y - p.h / 2, '#5a5a66', 4);
        }
        else if (p.c.subjectkit) {
          if (!subjectSpecial(p, inp) && !p.cpu) burst(p.x, p.y - p.h / 2, '#5a5a66', 4);
        }
        else if (p.c.keykit) {
          if (!keySpecial(p, inp) && !p.cpu) burst(p.x, p.y - p.h / 2, '#5a5a66', 4);
        }
        // ▲+X in air = recovery · ▼+X = down special · ◀/▶+X = side special · X = neutral
        else if (inp.up && !p.grounded && !p.usedRecovery) doRecovery(p);
        // Red Racer in 1st gear: ▼+X is the Random Shift gamble, not a swing
        else if (inp.down && p.c.mech === 'gear' && p.mech.gear === 1) randomShift(p);
        else if (!startAttack(p, inp.down ? 'special2'
                                 : ((inp.left || inp.right) && p.c.sspecial) ? 'sspecial'
                                 : 'special')) {
          if (!p.cpu) burst(p.x, p.y - p.h / 2, '#5a5a66', 4);   // still recharging
        }
      }
    }

    // gravity -- reduced while the Magine glitter has them floating
    p.vy += CFG.gravity * (p.floatT > 0 ? ZEN_FLOAT_GRAV : 1);
    // Glider recoveries (Cyberslider / V-Mode Brace): after the boost, hold UP to ride
    // it down -- slow fall with real air control, on a per-airtime budget.
    p.gliding = false;
    if (p.c.recovery.glide && !p.grounded && p.usedRecovery && inp.up && !inp.down &&
        p.vy > 0 && p.glideT > 0 && !p.atk && p.hitstun <= 0 && !p.dodge && !p.shielding) {
      p.gliding = true;
      p.glideT--;
      if (p.vy > 1.8) p.vy = 1.8;
      p.vx += (inp.left ? -0.22 : 0) + (inp.right ? 0.22 : 0);
      if (frame % 3 === 0) flameFx(p.x - p.facing * 6, p.y + 2, p.pal.fx);
    }
    const fmax = (inp.down && !p.grounded && p.vy > 0) ? CFG.fastFall : CFG.maxFall;
    if (p.vy > fmax) p.vy = fmax;

    // integrate
    const prevY = p.y;
    p.x += p.vx; p.y += p.vy;

    // platform collide (one-way tops)
    p.grounded = false;
    for (const pl of PLATFORMS) {
      const dropThrough = !pl.solid && inp.down && p.hitstun <= 0 && !p.shielding;
      if (p.vy >= 0 && prevY <= pl.y + 1 && p.y >= pl.y && p.x > pl.x - 14 && p.x < pl.x + pl.w + 14 && !dropThrough) {
        p.y = pl.y; p.vy = 0; p.grounded = true;
        p.jumps = p.c.airjumps; p.usedRecovery = false; p.airDodged = false; p.glideT = 90; p.usedSideB = false;
      }
    }

    // Walls. Only the TRAINING LAB has them, and they are the whole point of that stage:
    // there is nowhere to be launched sideways to, so a launch becomes a wallsplat instead.
    // Walking into one just stops you; arriving in hitstun above the splat threshold
    // rebounds you off it and adds hitstun, which is the combo extender the cage exists for.
    for (const wl of WALLS) {
      if (p.y < wl.y0 || p.y - p.h > wl.y1) continue;
      const half = p.w / 2;
      const inner = wl.side === 'left' ? wl.x + half : wl.x - half;
      const hitting = wl.side === 'left' ? p.x < inner : p.x > inner;
      if (!hitting) continue;
      p.x = inner;
      const splat = p.hitstun > 0 && Math.abs(p.vx) > WALLSPLAT_MIN;
      if (splat) {
        p.vx = -p.vx * WALLSPLAT_BOUNCE;
        p.vy = Math.min(p.vy, -Math.abs(p.vy) * 0.35 - 2);
        p.hitstun += WALLSPLAT_STUN;
        p.anim = 'hurt'; p.animT = 0;
        hitstop = Math.max(hitstop, 5);
        shake = Math.max(shake, 9);
        burst(inner, p.y - p.h / 2, '#ffe0a0', 12);
        ringFx(inner, p.y - p.h / 2, '#8ad8ff', 6, 5, 18, 3);
      } else if (p.vx) {
        p.vx = 0;
      }
    }

    // afterimage trail
    if ((p.dodge && p.dodge.type !== 'spot') || Math.abs(p.vx) > 7) {
      if (frame % 2 === 0) {
        p.trail.push({ x: p.x, y: p.y, anim: p.anim, animT: p.animT, facing: p.facing, life: 12 });
        if (p.trail.length > 6) p.trail.shift();
      }
    }
    for (let i = p.trail.length - 1; i >= 0; i--) if (--p.trail[i].life <= 0) p.trail.splice(i, 1);

    // anim select
    if (p.stunT > 0) p.anim = 'hurt';
    else if (p.dodge) p.anim = 'jump';
    else if (p.shielding) {
      const at0 = atlasOf(p);
      const an0 = at0 && at0.data.anims;
      p.anim = (an0 && an0.block && an0.block.length) ? 'block' : 'idle';
    }
    else if (p.hitstun > 0) p.anim = 'hurt';
    // the brace holds its own pose: without this the idle/walk branch below overwrites it
    // on the very frame it was set, and a 20-frame parry reads as standing still
    else if (p.secchanT > 0) p.anim = p.secchanAnim || (p.secchanKind === 'illusion' ? 'illusion' : 'secchan');
    // ABARE BRACE CHARGE holds its own pose for the same reason the braces above do:
    // without this the idle/walk branch overwrites it on the frame it was set. Only in
    // base form -- 'brace' is drawn on the base sheet, and Abare Mode's Down-X is the
    // Spike Burst, which is an ordinary attack and holds its pose through p.atk.
    else if (isAba(p) && !abaMode(p) && p.mech.abaBraceT > 0 && !p.atk) { p.anim = 'brace'; }
    else if (!p.atk) {
      const at = atlasOf(p);
      const an = at && at.data.anims;
      if (p.gliding && an && an.glide && an.glide.length) p.anim = 'glide';
      else if (!p.grounded) {
        p.anim = (an && an.jumpfall && an.jumpfall.length && p.vy > 2) ? 'jumpfall'
               : (an && an.jumpstart && an.jumpstart.length && p.vy < -2) ? 'jumpstart'
               : (an && an.jumpapex && an.jumpapex.length) ? 'jumpapex' : 'jump';
      }
      else if (Math.abs(p.vx) > 0.6) {
        p.anim = (an && an.run && an.run.length && Math.abs(p.vx) > p.c.speed * 0.8) ? 'run' : 'walk';
      }
      else p.anim = 'idle';
    }
    // SUPER ZENKAIZER is a different suit, drawn on the same sheet under `super*` names.
    // His attacks name their own frames through superKit, but the SHARED poses -- idle,
    // walk, run, the jump arc, block, hurt, the tumble -- are picked by name above, so
    // without this remap the install walks around and takes hits in the base sprite.
    if (p.mech.superTimer > 0 && isZen(p)) {
      const alt = ZEN_SUPER_ANIM[p.anim];
      const at2 = atlasOf(p);
      if (alt && at2 && at2.data.anims[alt] && at2.data.anims[alt].length) p.anim = alt;
    }
    // DINO SOUL: an armoured soul stands in its own armour. Same remap-by-name idea as
    // Super Zenkaizer's above, but off ONE sheet -- band 6 draws all three armoured
    // stances, so unlike his there is no atlas to swap. TiranoSoul and HayaSoul have no
    // `stance` row and fall through in the base suit, which is what the art draws them as.
    if (isKoh(p) && KOH_STANCE_ANIM[p.anim]) {
      const alt = kohSoul(p).stance;
      const at3 = atlasOf(p);
      if (alt && at3 && at3.data.anims[alt] && at3.data.anims[alt].length) p.anim = alt;
    }

    // blast zones
    if (p.x < CFG.blast.left || p.x > CFG.blast.right || p.y > CFG.blast.bottom || p.y < CFG.blast.top) {
      koPlayer(p);
    }
  }

  // stage tick: background animation always, hazard state machines only if they're live
  updateStage();

  // mortar patches: the Mixer's road hazard -- wading through one is slow going
  for (let i = patches.length - 1; i >= 0; i--) {
    const pa = patches[i];
    pa.t--;
    if (pa.t <= 0) { patches.splice(i, 1); continue; }
    for (const q of players) {
      if (q.idx === pa.owner || q.stocks <= 0 || q.respawnT > 0) continue;
      if (q.grounded && Math.abs(q.x - pa.x) < pa.w / 2 && Math.abs(q.y - pa.y) < 16) {
        q.slowT = 3;
        if (pa.primes) {                       // MIXER mortar marks you for double
          if (q.primed <= 0) {
            ringFx(q.x, q.y - 8, '#8ad8ff', 8, 3, 16, 3);
            burst(q.x, q.y - 6, '#c8f0ff', 6);
          }
          q.primed = PRIMED_LIFE;
        }
      }
    }
  }
  // projectiles
  for (let i = projectiles.length - 1; i >= 0; i--) {
    const pr = projectiles[i];
    pr.age++;
    pr.x += pr.vx;

    if (pr.gravity && !pr.landed) {
      const prevBottom = pr.y + pr.h / 2;          // where it was before this step
      pr.vy += pr.gravity;
      pr.y += pr.vy;
      const surf = landingYAt(pr.x, prevBottom);   // the deck it is actually falling onto
      const gy = surf - pr.h / 2;
      if (pr.y >= gy && surf < H) {                // touched down
        pr.y = gy;
        burst(pr.x, pr.y + pr.h / 2, '#ffd080', 10);
        ringFx(pr.x, pr.y + pr.h / 2, pr.fx, 8, 4, 14, 3);
        shake = Math.max(shake, 5);
        if (pr.bounces > 0) {
          // BOUNCE: a bomb that found nobody kicks back off the deck for another go,
          // and a thrown knife ricochets. Anything that CONNECTS is already dead by
          // the time it gets here, so this only ever rewards a miss.
          pr.bounces--;
          pr.vy = -Math.abs(pr.vy) * 0.55;
          pr.vx *= 0.82;
          pr.hitIds = {};                          // it can catch someone on the way back up
        } else {
          pr.vy = 0; pr.landed = true;
          // only cars keep going after landing; arcing shots (Ptera's crescent) spend
          // themselves on impact instead of scraping along the floor
          if (!pr.drives) { pr.vx = 0; pr.life = Math.min(pr.life, 6); }
        }
      }
    } else if (pr.landed && pr.drives) {
      pr.y = groundYAt(pr.x) - pr.h / 2;           // hug the floor, drive off the edge
      if (groundYAt(pr.x) >= H) { pr.landed = false; pr.vy = 0; }
    }
    if (pr.grow) {                                  // the wolf head swells as it howls onward
      const s = 1 + pr.age * pr.grow;
      pr.w = pr.baseW * s; pr.h = pr.baseH * s;
    }
    // ---- Boonboom Garage car behaviors ----
    if (pr.role === 'van') {
      if (pr.age === 55) pr.vx = 0;                 // pulls over mid-lane...
      if (pr.age === 75 || pr.age === 97) {         // ...and fires two bolts out the window
        projectiles.push({ owner: pr.owner, def: { dmg: 4, base: 3.5, scale: 0.05, ang: 32 },
          sprite: null, sc: 1, x: pr.x + pr.facing * pr.w * 0.4, y: pr.y - 6,
          vx: pr.facing * 10, vy: 0, gravity: 0, drives: false, grow: 0, landed: false,
          pierce: false, hitIds: {}, role: null, w: 18, h: 7, baseW: 18, baseH: 7,
          life: 70, maxLife: 70, fx: '#58b0ff', facing: pr.facing, age: 0 });
        burst(pr.x + pr.facing * pr.w * 0.4, pr.y - 6, '#58b0ff', 5);
      }
      if (pr.age === 120) pr.life = Math.min(pr.life, 14);   // job done, clock out
    }
    if (pr.role === 'mixer' && pr.landed && pr.age % 26 === 0) {
      // dribbles mortar behind it; anyone standing in it wades
      patches.push({ x: pr.x - pr.facing * pr.w * 0.4, y: pr.y + pr.h / 2, w: 62,
                     t: 300, owner: pr.owner, color: '#d8d0a8', primes: true });
    }
    if (pr.role === 'dozer') {
      // the blade eats incoming fire: enemy projectiles die on the plow
      for (const o of projectiles) {
        if (o === pr || o.owner === pr.owner || o.role) continue;
        if (Math.abs(o.x - pr.x) < (pr.w + o.w) * 0.4 && Math.abs(o.y - pr.y) < (pr.h + o.h) * 0.5) {
          o.life = 0;
          burst(o.x, o.y, '#c8c8d0', 8);
          ringFx(pr.x + pr.facing * pr.w * 0.4, pr.y, '#c8c8d0', 6, 2.5, 12, 2);
        }
      }
    }
    if (pr.role === 'ret') {
      if (!pr.returning && pr.age >= pr.retAt) {
        pr.returning = true;
        pr.hitIds = {};                          // it can tag everyone once more on the way home
        pr.vx = -pr.vx * 0.9;
      }
      if (pr.returning) {
        const o = players[pr.owner];
        if (o && o.stocks > 0) {
          const tx = o.x, ty = o.y - o.h * 0.55;
          pr.vx = Math.max(-11, Math.min(11, pr.vx + Math.sign(tx - pr.x) * 0.7));
          pr.vy = Math.max(-6, Math.min(6, (ty - pr.y) * 0.12));
          if (Math.abs(tx - pr.x) < 26 && Math.abs(ty - pr.y) < 42) {   // caught it
            pr.life = 0;
            burst(pr.x, pr.y, pr.fx, 5);
          }
        }
      }
    }
    if (pr.role === 'wolfhome') {
      // the spirit wolf tracks the nearest living foe, ground or air
      let tgt = null, td = 1e9;
      for (const q of players) {
        if (q.idx === pr.owner || q.stocks <= 0 || q.respawnT > 0) continue;
        const d2 = Math.hypot(q.x - pr.x, q.y - 30 - pr.y);
        if (d2 < td) { td = d2; tgt = q; }
      }
      if (tgt) {
        pr.vy = Math.max(-5, Math.min(5, pr.vy + Math.sign(tgt.y - 26 - pr.y) * 0.55));
        pr.vx = Math.max(-11, Math.min(11, pr.vx + Math.sign(tgt.x - pr.x) * 0.35));
        pr.facing = pr.vx >= 0 ? 1 : -1;
      }
      if (frame % 2 === 0) streaksFx(pr.x - pr.facing * pr.w * 0.4, pr.y, pr.facing > 0 ? Math.PI : 0, 0.25, '#b060ff', 2, 8);
    }
    if (pr.role === 'patrol' && frame % 2 === 0) {
      streaksFx(pr.x - pr.facing * pr.w * 0.5, pr.y - 4, pr.facing > 0 ? Math.PI : 0, 0.1, '#ff4040', 2, 10);
      streaksFx(pr.x - pr.facing * pr.w * 0.5, pr.y + 4, pr.facing > 0 ? Math.PI : 0, 0.1, '#58b0ff', 2, 10);
    }
    pr.life--;

    // trail
    if (pr.sprite === 'car') {
      if (pr.landed && frame % 2 === 0) {
        flameFx(pr.x - pr.facing * pr.w / 2, pr.y + pr.h / 2 - 4, pr.fx);
        particles.push({ type:'spark', x: pr.x - pr.facing * pr.w / 3, y: pr.y + pr.h / 2,
          vx: -pr.facing * 0.6, vy: -0.5 - Math.random(), life: 16, maxLife: 16, color:'#8a8a90', r: 3 + Math.random() * 3 });
      }
    } else if (frame % 2 === 0) {
      particles.push({ type:'spark', x: pr.x - pr.facing * pr.w * 0.4, y: pr.y + (Math.random() - 0.5) * pr.h * 0.6,
                       vx: -pr.facing * 1.2, vy: (Math.random() - 0.5) * 1.5, life: 14, maxLife: 14, color: pr.fx, r: 2.5 });
    }

    // WAGON: whoever it scooped rides along until the run ends
    if (pr.carrying !== undefined && pr.carrying !== null) {
      const rider = players[pr.carrying];
      if (!rider || rider.stocks <= 0 || rider.respawnT > 0) pr.carrying = null;
      else {
        rider.x = pr.x; rider.y = pr.y + pr.h * 0.30;
        rider.vx = 0; rider.vy = 0; rider.hitstun = Math.max(rider.hitstun, 4);
        rider.grounded = false;
        if (frame % 4 === 0) burst(rider.x, rider.y - 10, '#ff8ad0', 3);
      }
    }
    let dead = pr.life <= 0 || pr.x < -160 || pr.x > W + 160 || pr.y > H + 120;
    const box = { x: pr.x - pr.w * 0.35, y: pr.y - pr.h * 0.35, w: pr.w * 0.7, h: pr.h * 0.7 };
    for (const q of players) {
      if (q.idx === pr.owner || q.stocks <= 0 || q.invuln > 0 || q.respawnT > 0 || dodgeInv(q) || mechInvuln(q)) continue;
      // MIRROR REFLECT: the mirror turns incoming fire around. Ownership changes
      // hands, so the shot now scores for the reflector -- and by the guard above it
      // can no longer touch them. The cap stops two mirrors rallying forever.
      if (q.reflectT > 0 && (pr.reflects || 0) < 3 && overlap(box, hurtboxRect(q))) {
        pr.owner = q.idx;
        pr.reflects = (pr.reflects || 0) + 1;
        pr.vx = -pr.vx; pr.facing = -pr.facing;
        pr.hitIds = {};
        pr.life = Math.max(pr.life, 40);
        pr.fx = '#f070b0';
        q.reflectHit = true;
        // catching a shot IS the Math lesson -- the mirror never deals a hit of its own
        if (q.c.subjects) teachSubject(q, q.c.subjects[q.mech.subIdx || 0].bit);
        hitstop = Math.max(hitstop, 3);
        flash = Math.max(flash, 4);
        ringFx(pr.x, pr.y, '#f070b0', 10, 5, 18, 3);
        burst(pr.x, pr.y, '#ffffff', 10);
        break;                     // it is not travelling at anyone else this frame
      }
      if (overlap(box, hurtboxRect(q))) {
        if (pr.pierce && pr.hitIds[q.idx]) continue;   // the Hyper beam only tags you once
        pr.hitIds[q.idx] = 1;
        if (q.shielding) blockHit(q, players[pr.owner], pr.def, q.x, q.y - q.h / 2);
        else {
          let hdef = pr.def;
          // DUMP: a drive-by lands for 1.5x
          if (hdef.dmgMul) hdef = Object.assign({}, hdef, { dmg: hdef.dmg * hdef.dmgMul });
          // PATROL: anyone already stunned by its laser gets launched instead of clipped
          const launching = hdef.launchStunned && q.stunT > 0;
          if (launching) {
            hdef = Object.assign({}, hdef, { dmg: hdef.dmg * 1.4, base: 36, scale: 0.52, ang: 40 });
            q.stunT = 0;
            flash = Math.max(flash, 9); shake = Math.max(shake, 16);
            ringFx(q.x, q.y - q.h / 2, '#ffffff', 8, 10, 26, 5);
            streaksFx(q.x, q.y - q.h / 2, pr.vx > 0 ? 0.6 : Math.PI - 0.6, 0.4, '#ff4040', 12, 12);
          }
          applyHit(q, players[pr.owner], hdef, q.x, q.y - q.h / 2);
          // DOZER: the blade catches twice on the way past
          if (hdef.hits && hdef.hits > 1 && !launching) {
            for (let extra = 1; extra < hdef.hits; extra++) {
              q.dmg += hdef.dmg * 0.6;
              burst(q.x, q.y - q.h / 2, '#ffb020', 8);
            }
            shake = Math.max(shake, 7);
          }
          // WAGON: scoop the first thing it hits and drive off with them
          if (hdef.carry && (pr.carrying === undefined || pr.carrying === null)) {
            pr.carrying = q.idx;
            q.hitstun = Math.max(q.hitstun, 40);
            ringFx(q.x, q.y - q.h / 2, '#ff8ad0', 10, 5, 20, 4);
          }
          if (pr.def.slow) {                     // Splash Buster foam: they wade for a second
            q.slowT = Math.max(q.slowT, pr.def.slow);
            burst(q.x, q.y - q.h / 2, '#a8d8ff', 8);
          }
          if (pr.def.stuns) {                    // the Brachio arm / pack wolves pin them
            q.stunT = pr.def.stuns;
            q.vx *= 0.2; q.vy = Math.min(q.vy, 0);
          }
          if (pr.def.stockOnHit) {               // a landed Hurricane Ball banks a stock
            const ow = players[pr.owner];
            if (ow && ow.c.mech === 'ninja' && ow.mech.stocks < 3) {
              ow.mech.stocks++;
              ringFx(ow.x, ow.y - ow.h / 2, '#ff4040', 14, 2.5, 14, 3);
            }
          }
          if (pr.def.pounce) {                   // a wolf connected: GekiViolet leaps in
            const ow = players[pr.owner];
            if (ow && ow.stocks > 0 && ow.hitstun <= 0 && ow.respawnT === 0 && !ow.zip && !ow.ak) {
              ow.zip = { tx: q.x - (q.x >= ow.x ? 1 : -1) * 26, ty: q.y - 16, pounce: q.idx };
              ow.zipHit = [];
              ow.atk = null; ow.summon = null;
              ow.facing = q.x >= ow.x ? 1 : -1;
              streaksFx(ow.x, ow.y - 30, Math.atan2(-(q.y - ow.y), q.x - ow.x), 0.3, '#b060ff', 8, 11);
            }
          }
        }
        if (!pr.pierce && !pr.def.driveBy && !pr.def.carry) dead = true;
        else { burst(q.x, q.y - q.h / 2, pr.fx, 8); }  // it punches straight through
        if (pr.role === 'ret' && pr.returning) {       // homeward clip: reeled toward the thrower
          const o = players[pr.owner];
          if (o) q.vx += Math.sign(o.x - q.x) * 2.5;
        }
      }
    }
    if (dead) {
      if (pr.def.brachio) {                      // the arm bites: reel its owner in
        const ow = players[pr.owner];
        if (ow && ow.stocks > 0 && ow.hitstun <= 0 && ow.respawnT === 0 && !ow.ak) {
          ow.zip = { tx: pr.x, ty: Math.min(pr.y, PLATFORMS[0].y - 10) };
          ow.zipHit = [];
          ow.atk = null; ow.summon = null;
        }
      }
      detonate(pr);                            // `splash` shells go off as they are spent
      burst(pr.x, pr.y, pr.fx, 12);
      ringFx(pr.x, pr.y, pr.fx, 8, 5, 18, 3);
      if (pr.sprite === 'car') { burst(pr.x, pr.y, '#ffd080', 10); flash = Math.max(flash, 2); }
      projectiles.splice(i, 1);
    }
  }
  updateResshas();
  updateRainbows();
  updateParticles();
  updateCameos();
  updateCamera();
  if (shake > 0) shake *= 0.86;
}

// ---------------- CAMERA ----------------
// The game was written with world coordinates == canvas pixels: p.x / p.y are literally
// where a fighter lands on the 1280x720 canvas. This adds a real world->screen transform
// on top of that without touching a single draw call, because drawFightScreen already
// brackets its entire world pass in one save()/restore() with the HUD outside it.
//
// The hard constraint is that zoom NEVER goes below 1. Every stage backdrop, parallax
// layer and gradient is authored to fill exactly 1280x720, so zooming out would show
// their edges and the empty space past the stage. At zoom >= 1, combined with the pan
// clamp below, the visible rect is always a strict subset of that authored area -- so
// the camera can never reveal anything that was not already being drawn. "Zoom out"
// therefore means easing back to the default wide shot, which is the widest view there is.
const CAM = {
  on: true,                 // set false for the old locked-off framing
  x: W / 2, y: H / 2, zoom: 1,          // smoothed, what actually draws
  tx: W / 2, ty: H / 2, tz: 1,          // per-frame target
  kick: 0,                  // brief punch-in on a KO, decays on its own
  MAX_ZOOM: 1.75,
  PAD_X: 420,               // world margin kept around the fighter spread...
  PAD_Y: 300,               // ...so nobody is ever framed against the very edge
  MAX_ZOOM_RATE: 0.035,     // hard cap on zoom change per frame -- a KO or a respawn
                            // changes the fighter bounding box discontinuously, and
                            // without this the easing turns that step into a lurch
  DEADZONE: 0.4,            // ignore sub-pixel target drift rather than chasing it
  EASE_IN: 0.055,           // tightening the shot is slower than loosening it: a sudden
  EASE_OUT: 0.115,          // punish should not shove the camera in your face
  PAN_EASE: 0.075,
};
function resetCamera() {
  CAM.x = CAM.tx = W / 2; CAM.y = CAM.ty = H / 2;
  CAM.zoom = CAM.tz = 1; CAM.kick = 0;
}
// Half-extents of the view in world units at a given zoom.
function camHalf(z) { return { hw: W / (2 * z), hh: H / (2 * z) }; }
function updateCamera() {
  if (CAM.kick > 0) CAM.kick *= 0.90;
  if (!CAM.on || !players.length) { resetCamera(); return; }
  const live = players.filter(p => p.stocks > 0 && p.respawnT === 0);
  if (!live.length) return;                     // hold the last shot through a KO pause

  // bounding box of the action, measured over each fighter's body rather than the
  // single anchor point, so a tall sprite is not framed half out of shot
  let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
  for (const p of live) {
    x0 = Math.min(x0, p.x - p.w); x1 = Math.max(x1, p.x + p.w);
    y0 = Math.min(y0, p.y - p.h - 30); y1 = Math.max(y1, p.y + 20);
  }
  const bw = (x1 - x0) + CAM.PAD_X, bh = (y1 - y0) + CAM.PAD_Y;
  let z = Math.min(W / bw, H / bh);
  z = Math.max(1, Math.min(CAM.MAX_ZOOM, z)) + CAM.kick;
  z = Math.max(1, Math.min(CAM.MAX_ZOOM + 0.25, z));

  // Keep the view inside the authored world rect. At zoom 1 the half-extents are
  // exactly W/2 and H/2, so this pins the camera dead centre and the framing is
  // pixel-identical to the old fixed camera -- which is what makes zoom 1 a safe floor.
  const hw = W / (2 * z), hh = H / (2 * z);
  CAM.tz = z;
  CAM.tx = Math.max(hw, Math.min(W - hw, (x0 + x1) / 2));
  CAM.ty = Math.max(hh, Math.min(H - hh, (y0 + y1) / 2));

  const ez = CAM.tz > CAM.zoom ? CAM.EASE_IN : CAM.EASE_OUT;
  const dz = (CAM.tz - CAM.zoom) * ez;
  CAM.zoom += Math.max(-CAM.MAX_ZOOM_RATE, Math.min(CAM.MAX_ZOOM_RATE, dz));
  const dx = (CAM.tx - CAM.x) * CAM.PAN_EASE, dy = (CAM.ty - CAM.y) * CAM.PAN_EASE;
  if (Math.abs(dx) > CAM.DEADZONE * 0.1) CAM.x += dx;
  if (Math.abs(dy) > CAM.DEADZONE * 0.1) CAM.y += dy;

  // Re-clamp after easing. The eased zoom lags the target, and a centre that was legal
  // for the target zoom can be illegal for the current one -- which shows up as a
  // one-frame slip past the edge of the stage art.
  const h2w = W / (2 * CAM.zoom), h2h = H / (2 * CAM.zoom);
  CAM.x = Math.max(h2w, Math.min(W - h2w, CAM.x));
  CAM.y = Math.max(h2h, Math.min(H - h2h, CAM.y));
}
function applyCamera() {
  if (!CAM.on) return;
  ctx.translate(W / 2, H / 2);
  ctx.scale(CAM.zoom, CAM.zoom);
  ctx.translate(-CAM.x, -CAM.y);
}

function koPlayer(p) {
  sfx('ko');
  p.stocks--;
  if (mode === 'training') p.stocks = Math.max(p.stocks, 3);   // stocks are props here
  // ---- scoring ----
  // Credit the KO only if someone hit them recently enough for it to be the cause;
  // otherwise it is a self-destruct and goes on the victim's own record. A team-kill
  // still counts as a KO for the killer -- it also cost their team a stock, which the
  // results screen shows separately, so there is no need to hide it.
  const credited = p.lastHitBy >= 0 && p.lastHitBy !== p.idx &&
                   (frame - p.lastHitT) <= KO_CREDIT_FRAMES ? players[p.lastHitBy] : null;
  p.falls++;
  if (credited) credited.kos++;
  else p.sds++;
  // did a hunter just take down their marked prey? feed the wolf.
  const hunter = p.lastHitBy >= 0 ? players[p.lastHitBy] : null;
  if (hunter && hunter !== p && hunter.stocks > 0 && hunter.c.mech === 'hunt' &&
      hunter.mech.prey === p.idx) {
    hunter.mech.surge = WILD_TIME;
    hunter.mech.prey = -1; hunter.mech.preyT = 0;
    hunter.mech.flash = { sprite: 'wildform', t: 40, total: 40 };   // the sheet's golden form
    ringFx(hunter.x, hunter.y - hunter.h / 2, '#ffd040', 30, 3.2, 26, 4);
    burst(hunter.x, hunter.y - hunter.h / 2, '#ffd040', 18);
  }
  p.lastHitBy = -1;
  const kx = Math.max(20, Math.min(p.x, W - 20)), ky = Math.max(20, Math.min(p.y, H - 20));
  burst(kx, ky, p.pal.fx, 30);
  burst(kx, ky, '#ffffff', 12);
  ringFx(kx, ky, p.pal.fx, 8, 9, 30, 6);
  ringFx(kx, ky, '#ffffff', 4, 12, 24, 4);
  streaksFx(kx, ky, Math.atan2(H / 2 - ky, W / 2 - kx) + Math.PI, 1.2, p.pal.fx, 14, 12);
  shake = 16; flash = 10;
  CAM.kick = 0.16;          // brief punch-in on the kill, decays in updateCamera
  p.dmg = 0; p.vx = 0; p.vy = 0; p.hitstun = 0; p.atk = null; p.summon = null;
  p.shielding = false; p.dodge = null; p.stunT = 0; p.shieldHP = CFG.shieldMax; p.trail = [];
  p.spCool = 0; p.spCool2 = 0; p.spCool3 = 0; p.spCoolS = 0; p.spCoolU = 0; p.spCoolK = 0;
  p.zip = null; p.zipHit = null; p.ak = null; p.combo = { stage: -1, win: 0 }; p.usedSideB = false;
  p.counterT = 0; p.kawa = null; p.counterDef = null; p.reflectT = 0; p.reflectHit = false;
  p.secchanT = 0; p.floatT = 0;
  // A fresh stock is a fresh mechanic, bar the handful of things that carry over. Built
  // off freshMech() rather than a fourth hand-written copy of the bag -- the copy that
  // used to live here had already fallen behind, and a mechanic whose fields it forgot
  // came back from a KO holding `undefined`.
  const old = p.mech;
  const keepMeter = old ? old.meter * 0.5 : 0;
  const keepStocks = p.c.mech === 'ninja' ? Math.max(0, (old && old.stocks || 0) - 1) : 0;
  const keepKanji = p.c.mech === 'kanji' ? (old && old.kanji) : undefined;
  const keepStars = old ? Math.floor((old.stars || 0) / 2) : 0;
  const keepCache = old ? Math.floor((old.cache || 0) / 2) : 0;
  // the siblings go back to class, the Mobirates re-loads all five keys and drops the
  // Grand Power, and Kaito comes back as base Zenkaizer with half a ZenKaiju gauge
  p.mech = freshMech(p.c);
  p.mech.meter = keepMeter;
  p.mech.stocks = keepStocks;
  p.mech.kanji = keepKanji;
  p.mech.stars = keepStars;
  p.mech.cache = keepCache;
  p.mech.imagination = old ? (old.imagination || 0) * 0.5 : 0;
  p.mech.zenkaiju = old ? (old.zenkaiju || 0) * 0.5 : 0;
  // ...and Koh comes back in TiranoSoul with half a Knight Gauge, on the same terms as
  // the two installs above. Wiping it outright -- which is what freshMech() alone does --
  // put MAX RYUSOULRED out of reach in a real match: a stock's worth of damage dealt is
  // about half the gauge, so losing all of it on a KO meant it never filled.
  p.mech.knight = old ? (old.knight || 0) * 0.5 : 0;
  if (p.stocks > 0) p.respawnT = 60; else { p.x = -9999; p.y = -9999; }
}
function trainingReset() {
  projectiles = []; patches = []; cameos = [];
  for (const p of players) {
    p.dmg = 0; p.hitstun = 0; p.stunT = 0; p.atk = null; p.summon = null;
    p.dodge = null; p.shielding = false; p.shieldHP = CFG.shieldMax;
    p.spCool = 0; p.spCool2 = 0; p.spCool3 = 0; p.spCoolS = 0; p.spCoolU = 0; p.spCoolK = 0; p.slowT = 0;
    p.burnT = 0; p.burnBy = -1;              // a fall puts the Red Ressha fire out
    p.gateT = 0; p.slideT = 0; p.secchanT = 0; p.floatT = 0;
    p.zip = null; p.zipHit = null; p.ak = null; p.combo = { stage: -1, win: 0 }; p.usedSideB = false;
    p.counterT = 0; p.kawa = null; p.counterDef = null; p.reflectT = 0; p.reflectHit = false;
    p.vx = 0; p.vy = 0; p.stocks = 3;
    initMech(p);
    p.x = p.idx === 0 ? W / 2 - 160 : W / 2 + 160;
    p.y = 300; p.grounded = false; p.facing = p.idx === 0 ? 1 : -1;
  }
  flash = Math.max(flash, 4);
}
function respawn(p) {
  if (p.c.mech === 'avataro' && p.charId !== 'don') {   // Avataro Change resets on KO
    p.charId = 'don'; p.c = CHARS['don']; p.pal = skinPal('don', p.c.pal, p.skin);
  }
  p.x = W / 2; p.y = 120; p.vy = 0; p.vx = 0;
  p.invuln = 100; p.jumps = p.c.airjumps; p.usedRecovery = false; p.airDodged = false; p.glideT = 90;
  spawnRing(p);
}

// ---------------- RENDER: FIGHTERS ----------------
function drawGhosts(p) {
  const at = atlasOf(p);
  if (!at) return;
  for (const g of p.trail) {
    const frames = at.data.anims[g.anim] && at.data.anims[g.anim].length ? at.data.anims[g.anim] : at.data.anims.idle;
    if (!frames || !frames.length) continue;
    const fps = ((at.data.fps && at.data.fps[g.anim]) || 10) * ANIM_SPEED;
    const f = frames[Math.floor(g.animT * fps / 60) % frames.length];
    const s = (at.data.scale || 1) * animScale(at, g.anim);
    const gax = (f.ax === undefined ? 0.5 : f.ax);
    ctx.save();
    ctx.globalAlpha = 0.08 + 0.14 * (g.life / 12);
    ctx.translate(g.x, g.y);
    ctx.scale(g.facing, 1);
    ctx.drawImage(sheetFor(p), f.x, f.y, f.w, f.h, -f.w * s * gax, -f.h * s, f.w * s, f.h * s);
    ctx.restore();
  }
  ctx.globalAlpha = 1;
}
function drawFighter(p) {
  const at = atlasOf(p);
  if (p.invuln > 0 && (frame >> 2) % 2 === 0 && p.respawnT === 0) ctx.globalAlpha = 0.45;
  if (p.dodge) ctx.globalAlpha = 0.55;
  if (at && at.data.anims[p.anim] && at.data.anims[p.anim].length) {
    drawAtlasFrame(p, at);
  } else {
    drawPlaceholder(p);
  }
  ctx.globalAlpha = 1;
  // shield bubble
  if (p.shielding) {
    const r = Math.max(1, 44 * (0.55 + 0.45 * p.shieldHP / CFG.shieldMax) + Math.sin(frame * 0.3) * 1.5);
    ctx.save();
    ctx.globalAlpha = 0.3; ctx.fillStyle = p.pal.fx;
    ctx.beginPath(); ctx.arc(p.x, p.y - p.h / 2, r, 0, 7); ctx.fill();
    ctx.globalAlpha = 0.85; ctx.strokeStyle = '#fff'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(p.x, p.y - p.h / 2, r, 0, 7); ctx.stroke();
    ctx.restore();
  }
  // shield-break dizzy stars
  if (p.stunT > 0) {
    ctx.save();
    ctx.fillStyle = '#ffe040';
    for (let i = 0; i < 3; i++) {
      const a = frame * 0.14 + i * 2.1;
      const sx = p.x + Math.cos(a) * 20, sy = p.y - p.h - 12 + Math.sin(a) * 5;
      ctx.beginPath();
      for (let j = 0; j < 5; j++) {
        const sa = -Math.PI / 2 + j * 2.513;
        ctx.lineTo(sx + Math.cos(sa) * 5, sy + Math.sin(sa) * 5);
        ctx.lineTo(sx + Math.cos(sa + 1.257) * 2, sy + Math.sin(sa + 1.257) * 2);
      }
      ctx.closePath(); ctx.fill();
    }
    ctx.restore();
  }
}
// per-animation scale: the reference sheets draw some panels bigger than others
function animScale(at, anim) {
  const m = at.data.animScale;
  return (m && m[anim]) ? m[anim] : 1;
}
function sheetFor(p) {
  const id = atlasIdFor(p);
  const set = skinSheets[id];
  const s = p.skin === undefined ? -1 : p.skin;
  if (set && s >= 0 && set[s + 1]) return set[s + 1];
  return atlases[id].img;
}
function drawAtlasFrame(p, at) {
  const frames = at.data.anims[p.anim];
  const fps = ((at.data.fps && at.data.fps[p.anim]) || 10) * ANIM_SPEED;
  let fi = Math.floor(p.animT * fps / 60);
  if (at.data.holdLast && at.data.holdLast.indexOf(p.anim) >= 0) fi = Math.min(fi, frames.length - 1);
  else fi = fi % frames.length;
  const f = frames[Math.min(fi, frames.length - 1)];
  const s = (at.data.scale || 1) * animScale(at, p.anim);
  const ax = (f.ax === undefined ? 0.5 : f.ax);   // wide effect frames anchor at the fighter
  ctx.save();
  ctx.translate(p.x, p.y);
  ctx.scale(p.facing, 1);
  ctx.drawImage(sheetFor(p), f.x, f.y, f.w, f.h, -f.w * s * ax, -f.h * s, f.w * s, f.h * s);
  ctx.restore();
  drawAttackFx(p);
}
// def.arcfx = { frames:[...], sc } -- the sheet's arc/energy cells, animated over the
// figure during active frames to trace the path of the kick. Not animation frames.
function drawArcOverlay(p, A) {
  const o = A.def.arcfx;
  const img = fxSprites[resolveFx(p, o.frames[Math.min(o.frames.length - 1, Math.floor(A.acFrame / (o.step || 3)))])];
  if (!img) return;
  const hb = A.def.box ? hitboxRect(p, A.def) : { x: p.x - 30, y: p.y - p.h, w: 60, h: p.h };
  const cx = hb.x + hb.w / 2, cy = hb.y + hb.h / 2;
  const k = A.acFrame / Math.max(1, A.def.ac);
  const sc = (o.sc || 1) * (0.85 + 0.25 * k);
  ctx.save();
  ctx.shadowColor = fxGlow(p); ctx.shadowBlur = 20;
  ctx.globalAlpha = Math.min(1, 1.2 - k * 0.5);
  ctx.translate(cx, cy);
  ctx.scale(p.facing, 1);
  // `align:'front'` anchors the NEAR edge instead of the centre, so a barrel or a
  // beam grows away from the fighter rather than half of it appearing behind him.
  // `dx` then walks that anchor back to the muzzle. The context is already flipped
  // by facing, so positive x is always "forward".
  const ox = o.dx || 0;
  const put = (im, s2) => {
    const w = im.width * s2, h = im.height * s2;
    ctx.drawImage(im, o.align === 'front' ? ox : ox - w / 2, -h / 2, w, h);
  };
  // `under` is drawn every active frame beneath the animated frame -- the Earth
  // Cannon has to stay in shot while the beam it is firing plays through.
  if (o.under) {
    const u = fxSprites[resolveFx(p, o.under)];
    if (u) put(u, (o.underSc || o.sc || 1) * (0.9 + 0.1 * k));
  }
  put(img, sc);
  ctx.restore();
  ctx.globalAlpha = 1;
}
function drawAttackFx(p) {
  const A = p.atk;
  if (A && A.phase === 'ac' && A.def.arcfx) { drawArcOverlay(p, A); return; }
  if (p.charId === 'ryusoul' || p.charId === 'ryusoulred' || p.charId === 'geki') return;   // their frames carry the real strike art
  // a projectile special has no box to sweep art across -- Patren's Crane Hook is a
  // ▼+X special that fires rather than swings, so the melee branch has to check
  if (A && A.def.box && (A.kind === 'special2' || ((A.kind === 'special' || A.kind === 'sspecial') && A.def.melee)) && A.phase === 'ac') { drawMeleeFx(p, A); return; }
  if (!A || A.phase !== 'ac' || !A.def.box || A.kind === 'special') return;
  const hb = hitboxRect(p, A.def);
  ctx.save();
  ctx.strokeStyle = fxGlow(p); ctx.lineWidth = 5; ctx.globalAlpha = 0.85;
  ctx.shadowColor = fxGlow(p); ctx.shadowBlur = 16;
  ctx.beginPath();
  ctx.arc(p.x, p.y - p.h / 2, Math.abs(hb.x + (p.facing > 0 ? hb.w : 0) - p.x),
    p.facing > 0 ? -1.2 : Math.PI - 0.4, p.facing > 0 ? 0.4 : Math.PI + 1.2);
  ctx.stroke();
  ctx.restore();
}
// The melee specials draw their real weapon art from the sheets -- Ryusoul's sword
// crescent, GozyuWolf's claw, Boon's Circle Finish blast -- swept across the hitbox.
function drawMeleeFx(p, A) {
  const sp = A.def;
  const img = fxTinted(resolveFx(p, sp.sprite), p.charId, p.skin);
  const k = A.acFrame / Math.max(1, sp.ac);          // 0 -> 1 across the active window
  const hb = hitboxRect(p, sp);
  const cx = hb.x + hb.w / 2, cy = hb.y + hb.h / 2;
  ctx.save();
  ctx.shadowColor = fxGlow(p);
  ctx.shadowBlur = 26;
  ctx.globalAlpha = Math.min(1, 1.25 - k * 0.55);
  if (img) {
    const grow = sp.around ? (0.55 + k * 0.75) : (0.9 + k * 0.25);
    const w = img.width * sp.sc * grow, h = img.height * sp.sc * grow;
    ctx.translate(cx, cy);
    if (!sp.around) ctx.scale(p.facing, 1);
    if (sp.lift) ctx.rotate(-0.5 + k * 0.9);          // the claw swings upward
    ctx.drawImage(img, -w / 2, -h / 2, w, h);
  } else {
    // No art for this special: sweep a crescent rather than paint the raw hitbox.
    // (A missing sprite used to fill the whole box with flat colour.)
    ctx.strokeStyle = fxGlow(p); ctx.lineWidth = 6; ctx.lineCap = 'round';
    ctx.translate(cx, cy);
    if (!sp.around) ctx.scale(p.facing, 1);
    const r = Math.max(hb.w, hb.h) * 0.42 * (sp.around ? 0.6 + k * 0.7 : 1);
    ctx.beginPath();
    if (sp.around) ctx.arc(0, 0, r, 0, Math.PI * 2);
    else ctx.arc(0, 0, r, -1.1 + k * 0.6, 1.1 + k * 0.6);
    ctx.stroke();
  }
  ctx.restore();
  ctx.globalAlpha = 1;
  if (A.acFrame % 2 === 0) burst(cx, cy, fxGlow(p), sp.around ? 4 : 2);
}

function drawPlaceholder(p) {
  const P = p.pal, t = p.animT;
  ctx.save();
  ctx.translate(p.x, p.y);
  ctx.scale(p.facing, 1);
  let bob = 0, lean = 0, legSwing = 0, armPose = 0, tumble = 0;
  if (p.anim === 'idle') bob = Math.sin(t * 0.12) * 2;
  if (p.anim === 'walk') { legSwing = Math.sin(t * 0.35) * 10; bob = Math.abs(Math.sin(t * 0.35)) * -2; }
  if (p.anim === 'jump') { legSwing = 6; bob = -2; }
  if (p.anim === 'attack' && p.atk) {
    armPose = p.atk.phase === 'st' ? -0.5 : p.atk.phase === 'ac' ? 1 : 0.4;
    lean = p.atk.phase === 'ac' ? 6 : 0;
  }
  if (p.anim === 'hurt') tumble = Math.sin(t * 0.4) * 0.5;
  ctx.rotate(tumble);
  ctx.translate(lean, bob);
  ctx.strokeStyle = P.dark; ctx.lineWidth = 8; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(-4, -26); ctx.lineTo(-6 - legSwing * 0.5, -2); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(4, -26); ctx.lineTo(6 + legSwing * 0.5, -2); ctx.stroke();
  ctx.fillStyle = P.main;
  ctx.fillRect(-11, -50, 22, 26);
  ctx.fillStyle = P.trim;
  ctx.fillRect(-11, -38, 22, 4);
  ctx.beginPath(); ctx.moveTo(0, -48); ctx.lineTo(5, -42); ctx.lineTo(0, -40); ctx.lineTo(-5, -42); ctx.closePath(); ctx.fill();
  ctx.strokeStyle = P.dark; ctx.lineWidth = 7;
  ctx.beginPath(); ctx.moveTo(-8, -46); ctx.lineTo(-14, -32 + armPose * 4); ctx.stroke();
  ctx.strokeStyle = P.main;
  const ax = 8 + armPose * 16, ay = -44 + armPose * 8;
  ctx.beginPath(); ctx.moveTo(8, -46); ctx.lineTo(ax, ay); ctx.stroke();
  if (p.anim === 'attack' && p.atk && p.atk.phase !== 'rc') {
    ctx.strokeStyle = P.fx; ctx.lineWidth = 4;
    ctx.beginPath(); ctx.moveTo(ax, ay); ctx.lineTo(ax + 26, ay - 10); ctx.stroke();
  }
  ctx.fillStyle = P.main;
  ctx.beginPath(); ctx.arc(0, -60, 11, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = P.visor;
  ctx.fillRect(1, -64, 11, 7);
  ctx.fillStyle = P.crest === 'wolf' ? P.main : P.trim;
  if (P.crest === 'dino') {
    ctx.beginPath(); ctx.moveTo(-2, -70); ctx.lineTo(4, -76); ctx.lineTo(6, -68); ctx.closePath(); ctx.fill();
  } else if (P.crest === 'star') {
    ctx.beginPath();
    for (let i = 0; i < 5; i++) {
      const a = -Math.PI / 2 + i * 2.513;
      ctx.lineTo(Math.cos(a) * 5, -71 + Math.sin(a) * 5);
      const a2 = a + 1.257;
      ctx.lineTo(Math.cos(a2) * 2, -71 + Math.sin(a2) * 2);
    }
    ctx.closePath(); ctx.fill();
  } else {
    ctx.fillStyle = P.dark;
    ctx.beginPath(); ctx.moveTo(-8, -66); ctx.lineTo(-11, -78); ctx.lineTo(-3, -70); ctx.closePath(); ctx.fill();
    ctx.beginPath(); ctx.moveTo(8, -66); ctx.lineTo(11, -78); ctx.lineTo(3, -70); ctx.closePath(); ctx.fill();
  }
  ctx.restore();
  drawAttackFx(p);
}
function drawProjectile(pr) {
  // a projectile may carry `frames` for a driving/spin loop; `sprite` stays the fallback
  let name = pr.sprite;
  if (pr.frames && pr.frames.length > 1) {
    const step = pr.fstep || 6;
    name = pr.frames[Math.floor(pr.age / step) % pr.frames.length];
  }
  const img = fxForOwner(name, pr.owner);
  ctx.save();
  ctx.translate(pr.x, pr.y);
  ctx.scale(pr.facing, 1);
  if (pr.spin) ctx.rotate(pr.age * 0.4);
  ctx.shadowColor = pr.fx;
  ctx.shadowBlur = 22;
  if (img) {
    // the car bounces a little once it's driving; the others just fly
    const bob = (pr.sprite === 'car' && pr.landed) ? Math.sin(pr.age * 0.4) * 1.5 : 0;
    // Each frame is drawn at ITS OWN size rather than stretched to the first frame's.
    // pr.w/pr.h stay the collision box; they are sized off frame one, and a two-frame
    // spin whose frames differ in shape -- a gear seen head-on and edge-on, the Tenlance
    // at full throw and mid-drill -- would otherwise be squashed back into frame one's
    // aspect every other frame. `grow` still applies, through the ratio it has already
    // put on the box. Single-frame projectiles and same-size sets are unaffected: for
    // them img.width * pr.sc IS pr.w.
    const g = pr.baseW ? pr.w / pr.baseW : 1;
    const dw = img.width * pr.sc * g, dh = img.height * pr.sc * g;
    ctx.drawImage(img, -dw / 2, -dh / 2 + bob, dw, dh);
  } else {
    ctx.fillStyle = pr.fx;
    ctx.fillRect(-pr.w / 2, -pr.h / 2, pr.w, pr.h);
  }
  ctx.restore();
}

// ============================================================
// STAGE SYSTEM -- SUPER SENTAI WORLD
// Background animation, and hazards as explicit state machines:
//   STANDBY -> WARNING -> ACTIVE -> COOLDOWN -> STANDBY
// Every hazard reads its timers out of `stageState`, which is wiped per match. The whole
// hazard layer sits behind one gate (hazardsLive) so training and the setup toggle can
// switch it off without any individual routine having to remember to check.
// ============================================================
const HZ_STANDBY = 0, HZ_WARNING = 1, HZ_ACTIVE = 2, HZ_COOLDOWN = 3;

function initStage() {
  stageState = { tick: 0, id: stageId };
  const s = stageDef();
  if (s.init) s.init(stageState);
}
// Hazards are live only in a real match that has actually started. Training is a lab --
// the dummy is a prop and a stray barrel there is just noise -- and the countdown and the
// win screen are both no-fire windows so nobody eats a hit they could not act on.
function hazardsLive() {
  return hazardsEnabled && mode !== 'training' && winner === -1 && countdown <= 0;
}
function updateStage() {
  const s = stageDef();
  stageState.tick = (stageState.tick || 0) + 1;
  if (s.update) s.update(stageState, players, projectiles, particles);       // background: always
  updateStageHazards(s, stageState, players, projectiles, particles);        // hazards: gated
}
function updateStageHazards(stage, st, ps, projs, parts) {
  if (!stage.hazards) return;
  // Safety guard. Timers are reset rather than paused so switching hazards back on mid
  // session cannot dump a hazard that was already mid-swing before the toggle.
  if (!hazardsLive()) { resetHazardTimers(st); return; }
  if (stage.id === 'command_base')        cbHazards(st, ps, projs, parts);
  else if (stage.id === 'final_frontier') ffHazards(st, ps, projs, parts);
  else if (stage.id === 'training_lab')   tlHazards(st, ps, projs, parts);
  else if (stage.id === 'sky_carrier')    scHazards(st, ps, projs, parts);
  else if (stage.id === 'magma_core')     mcHazards(st, ps, projs, parts);
}
// Put every state machine back on standby and clear anything already in the world. This
// is what makes `hazardsEnabled = false` mean zero damage ticks rather than "no new ones".
function resetHazardTimers(st) {
  if (st.barrel) st.barrel.active = false;
  if (st.laser)  { st.laser.state = HZ_STANDBY; st.laser.t = 0; st.laser.linger = [0, 0]; }
  if (st.panels) for (const pn of st.panels) { pn.state = HZ_STANDBY; pn.t = HZ.panelIdle + ((pn.i * 197) % 400); }
  if (st.alarm)  { st.alarm.state = HZ_STANDBY; st.alarm.t = 0; }
  if (st.debris) st.debris.length = 0;
  if (st.rift)   { st.rift.state = HZ_STANDBY; st.rift.t = 0; }
  if (st.siren !== undefined) st.siren = 0;
  if (st.targets) for (const tg of st.targets) { tg.state = HZ_STANDBY; tg.t = HZ.targetIdle + ((tg.i * 271) % 420); tg.ext = 0; }
  if (st.grid)   { st.grid.state = HZ_STANDBY; st.grid.t = 0; }
  if (st.dummies) st.dummies.length = 0;
  if (st.jet)    { st.jet.state = HZ_STANDBY; st.jet.t = HZ.jetIdle; }
  if (st.wind)   { st.wind.state = HZ_STANDBY; st.wind.t = HZ.windIdle; }
  if (st.cable)  { st.cable.state = HZ_STANDBY; st.cable.t = HZ.cableIdle; }
  if (st.surge)  { st.surge.state = HZ_STANDBY; st.surge.t = HZ.surgeIdle; st.surge.level = 0; }
  if (st.fall)   { st.fall.state = HZ_STANDBY; st.fall.t = HZ.emberIdle; st.fall.rocks.length = 0; st.fall.marks.length = 0; }
  if (st.vents)  for (const v of st.vents) { v.state = HZ_STANDBY; v.t = HZ.ventIdle + v.i * 260; }
  st.barrelT = HZ.barrelIdle + Math.floor(Math.random() * HZ.barrelVary);
  st.debrisT = HZ.debrisIdle;
}
// Hazard pacing, all in one place. The first pass ran far too hot -- three floor panels
// live for 200 frames out of every 600 meant the pad was electrified more often than not,
// and the rift's 300-frame open window turned every off-stage moment into a death sentence.
// These are roughly half the old rate with shorter active windows: a hazard should be an
// event you play around, not weather you stand in.
const HZ = {
  // These were cut hard once on the strength of an idle-fighter measurement, before the
  // real cause of Command Base's damage turned out to be the barrel and laser re-hitting
  // every frame they overlapped you. With that fixed the stage measured 3%/1000f -- its
  // hazards had effectively stopped existing -- so the timers are back to something that
  // reads as a stage that fights you, without the multi-hit that made it unfair.
  barrelIdle: 1000, barrelVary: 700,
  laserLinger: 180, laserCool: 600,         // 180 frames of camping before the sentry locks
  panelIdle: 600,  panelVary: 500, panelActive: 110, panelCool: 500, panelCoolVary: 400,
  panelDotEvery: 18,
  alarmChance: 0.30, alarmCool: 700,        // stun only, no damage
  debrisIdle: 480, debrisVary: 600, debrisMax: 2,    // was 240 + 300, max 3
  riftIdle: 600, riftVary: 600, riftActive: 180, riftCool: 600, riftCoolVary: 400,
  riftDotEvery: 36,                         // was every 24 frames
  targetIdle: 560, targetVary: 500,         // was 260 + 320
  gridIdle: 460, gridVary: 400, gridActive: 80, gridRehit: 45,
  // SKY CARRIER / MAGMA CORE were written to this pacing from the start rather than tuned
  // down to it: long idles, long telegraphs, short active windows.
  jetIdle: 900,  jetVary: 700,
  windIdle: 1100, windVary: 800, windActive: 200,
  cableIdle: 800, cableVary: 700,
  surgeIdle: 1000, surgeVary: 800, surgeActive: 110, surgeCool: 500,
  emberIdle: 420, emberVary: 400,
  ventIdle: 700, ventVary: 500,
};

// ---- shared hazard helpers ----
// Who a hazard is allowed to touch. Invulnerability, dodges and respawn drops all read the
// same here as they do for a fighter's own hitboxes -- a hazard is not a loophole.
function hazardCanHit(p) {
  return p && p.stocks > 0 && p.respawnT === 0 && p.invuln <= 0 && !dodgeInv(p) && !mechInvuln(p);
}
// Land a hazard. Shielding turns it into shield damage instead, which is what makes the
// laser's shield-break property mean something.
function stageStrike(p, def, dir, shieldMul) {
  if (p.shielding && p.shieldHP > 0) {
    p.shieldHP -= def.dmg * CFG.shieldDmgMult * (shieldMul || 1);
    p.vx += (dir || 1) * 2.5;
    burst(p.x, p.y - p.h / 2, p.pal.fx, 6);
    ringFx(p.x, p.y - p.h / 2, p.pal.fx, 28, 3, 12, 3);
    if (p.shieldHP <= 0) shieldBreak(p);
    return 'blocked';
  }
  applyHit(p, null, dir === undefined ? def : Object.assign({}, def, { stageDir: dir }),
           p.x, p.y - p.h / 2);
  return 'hit';
}
function rectHitsPlayer(r, p) { return overlap(r, hurtboxRect(p)); }
function circleHitsPlayer(cx, cy, r, p) {
  const hb = hurtboxRect(p);
  const nx = Math.max(hb.x, Math.min(cx, hb.x + hb.w));
  const ny = Math.max(hb.y, Math.min(cy, hb.y + hb.h));
  return (nx - cx) * (nx - cx) + (ny - cy) * (ny - cy) <= r * r;
}
// Hazard draw hooks. BACK sits between the stage and the fighters (barrels, dummies,
// targets); FRONT sits over them (beams, rift glow, alarm washes).
function drawStageHazardsBack() {
  if (!stageDef().hazards) return;
  if (stageId === 'command_base')        cbDrawHazBack(stageState, ctx);
  else if (stageId === 'final_frontier') ffDrawHazBack(stageState, ctx);
  else if (stageId === 'training_lab')   tlDrawHazBack(stageState, ctx);
}
function drawStageHazardsFront() {
  if (!stageDef().hazards) return;
  if (stageId === 'command_base')        cbDrawHazFront(stageState, ctx);
  else if (stageId === 'final_frontier') ffDrawHazFront(stageState, ctx);
  else if (stageId === 'training_lab')   tlDrawHazFront(stageState, ctx);
}

// Ledges for the three new stages: armoured plate with a hazard-stripe skirt and a lit
// front edge, so a solid platform reads differently from a drop-through at a glance.
function drawStagePlatforms() {
  const st = stageDef();
  // With the painted plate up, the platforms ARE the art -- the collision boxes were
  // derived from the decks in the picture. So all that gets drawn is the standable line
  // itself: a lit edge you can read at a glance, over the deck rather than instead of it.
  if (stageArt[st.id]) {
    const col = st.edge || (st.id === 'final_frontier' ? '#7fd8ff' : '#ff6a5a');
    for (const pl of PLATFORMS) c_edge(pl, col, pl.solid);
    return;
  }
  for (const pl of PLATFORMS) {
    const h = pl.solid ? 90 : 14;
    const g = ctx.createLinearGradient(0, pl.y, 0, pl.y + h);
    g.addColorStop(0, '#8b94a4'); g.addColorStop(0.18, '#5a6474');
    g.addColorStop(0.55, '#333b48'); g.addColorStop(1, '#1a1f28');
    ctx.fillStyle = g; ctx.fillRect(pl.x, pl.y, pl.w, h);
    // hazard stripes along the skirt
    if (pl.solid) {
      ctx.save();
      ctx.beginPath(); ctx.rect(pl.x, pl.y + 10, pl.w, 14); ctx.clip();
      ctx.fillStyle = '#e8b820'; ctx.fillRect(pl.x, pl.y + 10, pl.w, 14);
      ctx.fillStyle = '#1a1a1e';
      for (let sx = -14; sx < pl.w + 14; sx += 22) {
        ctx.beginPath(); ctx.moveTo(pl.x + sx, pl.y + 24); ctx.lineTo(pl.x + sx + 11, pl.y + 24);
        ctx.lineTo(pl.x + sx + 25, pl.y + 10); ctx.lineTo(pl.x + sx + 14, pl.y + 10); ctx.closePath(); ctx.fill();
      }
      ctx.restore();
      // rivet line + service lamps
      ctx.fillStyle = '#242a34';
      for (let sx = 12; sx < pl.w - 8; sx += 46) ctx.fillRect(pl.x + sx, pl.y + 34, 4, 4);
      for (let sx = 30; sx < pl.w - 20; sx += 120) {
        const on = (stageState.tick + sx) % 90 < 55;
        ctx.fillStyle = on ? '#ff4444' : '#5a2222';
        ctx.fillRect(pl.x + sx, pl.y + 4, 5, 4);
      }
    }
    ctx.fillStyle = '#cfd8e6'; ctx.fillRect(pl.x, pl.y, pl.w, 3);
    ctx.fillStyle = st.edge || (st.id === 'final_frontier' ? '#6ad0ff' : '#ff3a4a');
    ctx.fillRect(pl.x, pl.y + 3, pl.w, 2);
  }
  // the lab's cage walls
  for (const wl of WALLS) {
    const g = ctx.createLinearGradient(wl.side === 'left' ? wl.x - 80 : wl.x + 80, 0, wl.x, 0);
    g.addColorStop(0, '#161b22'); g.addColorStop(1, '#39424f');
    ctx.fillStyle = g;
    ctx.fillRect(wl.side === 'left' ? wl.x - 80 : wl.x, wl.y0, 80, wl.y1 - wl.y0);
    ctx.fillStyle = '#4e5a6b';
    ctx.fillRect(wl.side === 'left' ? wl.x - 5 : wl.x, wl.y0, 5, wl.y1 - wl.y0);
    ctx.fillStyle = '#20262f';
    for (let y = wl.y0 + 20; y < wl.y1; y += 64) {
      ctx.fillRect(wl.side === 'left' ? wl.x - 66 : wl.x + 14, y, 52, 44);
    }
  }
}

// One standable edge. Solid ledges get a brighter, warmer line than drop-throughs, and a
// short gradient skirt underneath so the eye reads "you land here" rather than "there is a
// glowing stripe painted on the floor".
function c_edge(pl, col, solid) {
  ctx.save();
  ctx.globalAlpha = solid ? 0.5 : 0.34;
  const g = ctx.createLinearGradient(0, pl.y, 0, pl.y + (solid ? 16 : 9));
  g.addColorStop(0, col); g.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = g; ctx.fillRect(pl.x, pl.y, pl.w, solid ? 16 : 9);
  ctx.globalAlpha = 1;
  ctx.fillStyle = 'rgba(255,255,255,0.72)'; ctx.fillRect(pl.x, pl.y, pl.w, 2);
  ctx.globalAlpha = 0.85; ctx.fillStyle = col; ctx.fillRect(pl.x, pl.y + 2, pl.w, 2);
  // ledge caps: the two points you can grab / fall past
  ctx.globalAlpha = 1; ctx.fillStyle = col;
  ctx.fillRect(pl.x - 2, pl.y, 4, solid ? 12 : 7);
  ctx.fillRect(pl.x + pl.w - 2, pl.y, 4, solid ? 12 : 7);
  ctx.restore();
}

// ============================================================
// STAGE 1 -- SENTAI COMMAND BASE
// ============================================================
function cbInit(st) {
  st.clouds = [];
  for (let i = 0; i < 9; i++) st.clouds.push({ x: (i * 163) % 1400 - 100, y: 60 + (i * 47) % 190,
                                               s: 0.12 + (i % 4) * 0.05, w: 90 + (i % 5) * 34 });
  st.roboPose = 'idle'; st.monsterPose = 'idle'; st.screenPage = 0; st.flagT = 0; st.apex = 0;
  // hazard machines
  st.barrel = { active: false, x: 0, y: 0, vx: 0, r: 19, bounced: 0 };
  st.barrelT = HZ.barrelIdle + Math.floor(Math.random() * HZ.barrelVary);
  st.barrelWarn = 0;
  st.laser = { state: HZ_STANDBY, t: 0, side: 0, linger: [0, 0], beam: 0 };
  // staggered so the three panels never come up together
  st.panels = CB_PANELS.map((p, i) => ({ i, x0: p[0], x1: p[1], state: HZ_STANDBY,
                                         t: HZ.panelIdle + ((i * 197) % 400), dot: 0 }));
  st.alarm = { state: HZ_STANDBY, t: 0 };
}
// The three floor sections that open, straight off the sheet (x1.6 from 180-280 / 350-450 / 520-620).
const CB_PANELS = [[288, 448], [560, 720], [832, 992]];
const CB_FLOOR_Y = 540;
// The two painted red beacons on the outrigger blocks -- the alarm lights up those, not a
// pair of lamps invented somewhere else on the plate.
const CB_ALARMS = [{ x: 200, y: 428 }, { x: 1050, y: 428 }];

// Background loop: the Sentai Robo and the kaiju trade blows on a 240-frame cycle, exactly
// as the sheet's animation panel calls it. `apex` marks the frame the sword lands -- the
// alarm-light hazard hangs off that, so the stage's set piece and its hazard share a beat.
function cbUpdate(st) {
  const f = st.tick % 240;
  if (f < 120)       { st.roboPose = 'idle';  st.monsterPose = 'idle'; }
  else if (f < 150)  { st.roboPose = 'slash'; st.monsterPose = 'stagger'; }
  else if (f < 180)  { st.roboPose = 'idle';  st.monsterPose = 'shoot'; }
  else               { st.roboPose = 'block'; st.monsterPose = 'idle'; }
  if (f === 120) st.apex = 1; else st.apex = 0;
  for (const c of st.clouds) { c.x += c.s; if (c.x > 1340) c.x = -140; }
  if (st.tick % 150 === 0) st.screenPage = (st.screenPage + 1) % 3;
  st.flagT = st.tick * 0.08;
}

function cbHazards(st, ps) {
  cbBarrel(st, ps);
  cbLaser(st, ps);
  cbPanels(st, ps);
  cbAlarm(st, ps);
}

// 1. ROLLING BARREL -- random interval, warns on the command board, then rolls the pad and
// bounces off the far end once before it despawns.
function cbBarrel(st, ps) {
  const b = st.barrel;
  if (!b.active) {
    if (st.barrelWarn > 0) {
      if (--st.barrelWarn === 0) {
        const fromLeft = Math.random() < 0.5;
        b.active = true; b.bounced = 0; b.hit = [];
        b.x = fromLeft ? 168 : 1112;
        b.y = CB_FLOOR_Y - b.r;
        b.vx = fromLeft ? 7.2 : -7.2;         // sheet 4.5 in 800-wide space = 7.2 here
        burst(b.x, b.y, '#ff6030', 10);
      }
    } else if (--st.barrelT <= 0) {
      st.barrelWarn = 90;                     // warning board flashes before it comes out
      st.barrelT = HZ.barrelIdle + Math.floor(Math.random() * HZ.barrelVary);
    }
    return;
  }
  b.x += b.vx;
  b.spin = (b.spin || 0) + b.vx * 0.05;
  if (st.tick % 3 === 0) burst(b.x - Math.sign(b.vx) * b.r, b.y + b.r * 0.6, '#8a5a30', 2);
  for (const p of ps) {
    // One hit per fighter per barrel. Without this the barrel re-hits every frame it
    // overlaps you -- about ten frames at 7.2px/frame, so a single pass was worth well
    // over a hundred damage. This was most of the stage's whole damage output.
    if (!hazardCanHit(p) || b.hit.indexOf(p.idx) >= 0) continue;
    if (!circleHitsPlayer(b.x, b.y, b.r, p)) continue;
    b.hit.push(p.idx);
    stageStrike(p, { dmg: 12, base: 7.5, scale: 0.09, ang: 30 }, Math.sign(b.vx));
    burst(b.x, b.y, '#ffb040', 16);
    ringFx(b.x, b.y, '#ff6030', 8, 5, 18, 3);
    shake = Math.max(shake, 8);
  }
  const main = PLATFORMS[0];
  if (b.x < main.x + 8 || b.x > main.x + main.w - 8) {       // bounce off the outrigger footing
    if (b.bounced < 1) { b.vx = -b.vx; b.bounced++; burst(b.x, b.y, '#c0c8d4', 8); }
  }
  if (b.x < 40 || b.x > W - 40) b.active = false;
}

// 2. LASER CANNON -- a sentry that punishes camping. Loiter on an outrigger for 120 frames
// and the turret paints it, then fires a beam the length of the ledge.
function cbLaser(st, ps) {
  const L = st.laser;
  if (L.state === HZ_STANDBY) {
    for (let side = 0; side < 2; side++) {
      const pl = PLATFORMS[side + 1];
      const camping = ps.some(p => p.stocks > 0 && p.respawnT === 0 && p.grounded &&
                                   p.x > pl.x - 20 && p.x < pl.x + pl.w + 20 && Math.abs(p.y - pl.y) < 12);
      L.linger[side] = camping ? L.linger[side] + 1 : 0;
      if (L.linger[side] >= HZ.laserLinger) { L.state = HZ_WARNING; L.t = 75; L.side = side; L.linger = [0, 0]; }
    }
    return;
  }
  L.t--;
  if (L.state === HZ_WARNING) {
    if (L.t % 12 === 0) {
      const pl = PLATFORMS[L.side + 1];
      burst(pl.x + pl.w / 2, pl.y - 10, '#ff2020', 4);
    }
    if (L.t <= 0) { L.state = HZ_ACTIVE; L.t = 26; L.beam = 0; L.hit = []; flash = Math.max(flash, 3); }
    return;
  }
  if (L.state === HZ_ACTIVE) {
    const pl = PLATFORMS[L.side + 1];
    L.beam = Math.min(1, L.beam + 0.25);
    const y = pl.y - 12;
    const box = { x: pl.x - 30, y: y - 4, w: pl.w + 60, h: 8 };
    for (const p of ps) {
      // One hit per firing. `p.lastLaser === st.tick` only ever blocked a second hit in the
      // SAME frame, so a fighter caught in the beam ate all 26 frames of it.
      if (!hazardCanHit(p) || L.hit.indexOf(p.idx) >= 0) continue;
      if (!rectHitsPlayer(box, p)) continue;
      L.hit.push(p.idx);
      // heavy shield damage if blocked -- the sentry is meant to break a camper's guard
      stageStrike(p, { dmg: 14, base: 8, scale: 0.11, ang: 45 }, p.x < pl.x + pl.w / 2 ? -1 : 1, 2.2);
      burst(p.x, y, '#ff4040', 12);
    }
    if (st.tick % 2 === 0) burst(pl.x + (L.side ? pl.w : 0), y, '#ff6060', 3);
    if (L.t <= 0) { L.state = HZ_COOLDOWN; L.t = HZ.laserCool; }
    return;
  }
  if (L.t <= 0) { L.state = HZ_STANDBY; L.linger = [0, 0]; }
}

// 3. FLOOR PANEL -- three sections of the pad hinge open on live current. Sparks bubble out
// of the seams for 45 frames first, then the panel is a damage-over-time zone that also
// kills your dash, so the pad has moving no-go ground rather than a flat plane.
function cbPanels(st, ps) {
  for (const pn of st.panels) {
    pn.t--;
    if (pn.state === HZ_STANDBY) {
      if (pn.t <= 0) { pn.state = HZ_WARNING; pn.t = 45; }
      continue;
    }
    if (pn.state === HZ_WARNING) {
      if (st.tick % 4 === 0) {
        const sx = pn.x0 + Math.random() * (pn.x1 - pn.x0);
        particles.push({ type: 'spark', x: sx, y: CB_FLOOR_Y - 2, vx: (Math.random() - 0.5) * 1.4,
                         vy: -1.2 - Math.random(), life: 16, maxLife: 16, color: '#7fd8ff', r: 2 });
      }
      if (pn.t <= 0) { pn.state = HZ_ACTIVE; pn.t = HZ.panelActive; pn.dot = 0; }
      continue;
    }
    if (pn.state === HZ_ACTIVE) {
      pn.dot++;
      if (st.tick % 3 === 0) {
        const sx = pn.x0 + Math.random() * (pn.x1 - pn.x0);
        particles.push({ type: 'spark', x: sx, y: CB_FLOOR_Y - 6, vx: (Math.random() - 0.5) * 3,
                         vy: -2 - Math.random() * 2, life: 14, maxLife: 14, color: '#9ae4ff', r: 2 });
      }
      for (const p of ps) {
        if (!hazardCanHit(p) || !p.grounded) continue;
        if (Math.abs(p.y - CB_FLOOR_Y) > 6 || p.x < pn.x0 || p.x > pn.x1) continue;
        p.slowT = 3;                                  // current halts the dash, per the sheet
        if (pn.dot % HZ.panelDotEvery === 0) {        // 2 damage per tick, gently paced
          applyHit(p, null, { dmg: 2, base: 1.2, scale: 0.01, ang: 88 }, p.x, p.y - p.h / 2);
          burst(p.x, p.y - 6, '#9ae4ff', 4);
        }
      }
      if (pn.t <= 0) { pn.state = HZ_COOLDOWN; pn.t = HZ.panelCool + Math.floor(Math.random() * HZ.panelCoolVary); }
      continue;
    }
    if (pn.t <= 0) { pn.state = HZ_STANDBY; pn.t = HZ.panelIdle + Math.floor(Math.random() * HZ.panelVary); }
  }
}

// 4. ALARM LIGHT -- fires off the background set piece rather than a timer: when the Robo's
// sword lands, the hangar goes red. No damage, but anyone caught unshielded in the wash is
// dizzy for 45 frames, which is a free punish for whoever saw it coming.
function cbAlarm(st, ps) {
  const A = st.alarm;
  if (A.state === HZ_STANDBY) {
    if (st.apex && Math.random() < HZ.alarmChance) { A.state = HZ_WARNING; A.t = 90; }
    return;
  }
  A.t--;
  if (A.state === HZ_WARNING) {
    if (A.t <= 0) { A.state = HZ_ACTIVE; A.t = 20; flash = Math.max(flash, 5); shake = Math.max(shake, 4); }
    return;
  }
  if (A.state === HZ_ACTIVE) {
    for (const lt of CB_ALARMS) {
      for (const p of ps) {
        if (!hazardCanHit(p) || p.shielding) continue;
        if (!circleHitsPlayer(lt.x, lt.y, 128, p)) continue;
        p.stunT = Math.max(p.stunT, 45);
        p.atk = null; p.dodge = null;
        burst(p.x, p.y - p.h / 2, '#ff4040', 6);
      }
    }
    if (A.t <= 0) { A.state = HZ_COOLDOWN; A.t = HZ.alarmCool; }
    return;
  }
  if (A.t <= 0) A.state = HZ_STANDBY;
}

// Paint a stage plate across the canvas. The plates are wider than they are tall, so they
// are fitted to the canvas WIDTH and slid down by `dy` to register the painted deck against
// the collision platforms; the row above and below the plate is stretched out of its own
// edge pixels to fill the rest, which is invisible because both edges are flat (sky at the
// top, decking at the bottom). Returns false if the art has not decoded yet, which is the
// signal to fall back to the procedural version.
function drawBackdrop(name, c, dy, bob) {
  const img = stageArt[name];
  if (!img || !img.width) return false;
  const s = W / img.width, h = img.height * s;
  const y = dy + (bob || 0);
  if (y > 0) c.drawImage(img, 0, 0, img.width, 2, 0, 0, W, y + 1);
  c.drawImage(img, 0, y, W, h);
  // Below the plate is the drop under the stage, so it fades to black rather than smearing
  // the plate's bottom row down -- that row is decking and stretching it reads as streaks.
  const bot = y + h;
  if (bot < H) {
    const g = c.createLinearGradient(0, bot - 2, 0, Math.min(H, bot + 120));
    g.addColorStop(0, 'rgba(6,6,10,0)'); g.addColorStop(1, 'rgba(6,6,10,1)');
    c.fillStyle = '#06060a'; c.fillRect(0, bot - 1, W, H - bot + 1);
    c.fillStyle = g; c.fillRect(0, bot - 2, W, Math.min(H - bot + 2, 122));
  }
  return true;
}
// Where each plate sits, and the art->canvas transform that follows from it. Anything drawn
// as an animated layer over a painted feature is positioned through cbArt/ffArt/tlArt so the
// registration is stated once instead of being re-derived at every call site.
const CB_ART = { dy: 44, s: 1280 / 1536 };
const FF_ART = { dy: 109, s: 1280 / 1200 };
const TL_ART = { dy: 105, s: 1280 / 1200 };
function cbArt(x, y) { return [x * CB_ART.s, y * CB_ART.s + CB_ART.dy]; }
function ffArt(x, y) { return [x * FF_ART.s, y * FF_ART.s + FF_ART.dy]; }
function tlArt(x, y) { return [x * TL_ART.s, y * TL_ART.s + TL_ART.dy]; }

function cbDrawBg(st, c) {
  if (!drawBackdrop('command_base', c, CB_ART.dy)) { cbDrawBgProc(st, c); return; }
  cbArtScreen(st, c);
  cbArtBattle(st, c);
}
// The SENTAI NETWORK board is painted into the plate; this animates its face in place --
// cycling pages normally, and the barrel warning when one is queued.
function cbArtScreen(st, c) {
  const [x, y] = cbArt(268, 286), [x1, y1] = cbArt(470, 400);
  const w = x1 - x, h = y1 - y;
  c.save();
  if (st.barrelWarn > 0 && st.tick % 16 < 9) {
    c.fillStyle = 'rgba(150,20,20,0.82)'; c.fillRect(x, y, w, h);
    c.fillStyle = '#ff6060'; c.font = 'bold 13px Courier New'; c.textAlign = 'center';
    c.fillText('⚠ BARREL', x + w / 2, y + h * 0.45);
    c.fillText('DETECTED!', x + w / 2, y + h * 0.45 + 15);
  } else {
    // a scan sweep and a data ripple over the painted roster, so the board reads as live
    c.globalAlpha = 0.30;
    c.fillStyle = '#7fe0ff';
    c.fillRect(x, y + ((st.tick * 1.6) % h), w, 3);
    c.globalAlpha = 0.55;
    for (let i = 0; i < 6; i++) {
      const bh = 3 + ((i * 11 + ((st.tick / 6) | 0) * 5) % 13);
      c.fillRect(x + 6 + i * 9, y + h - 8 - bh, 5, bh);
    }
    c.globalAlpha = 0.16;
    c.fillStyle = st.screenPage === 0 ? '#40a0ff' : st.screenPage === 1 ? '#40ffa0' : '#ffd040';
    c.fillRect(x, y, w, h);
  }
  c.restore();
}
// The Robo and the kaiju are painted into the plate, so the fight is animated by lighting
// them rather than by redrawing them: the sword flares and the monster takes impacts on the
// slash beat, the monster's cannon flashes and throws a fireball on the counter beat, and
// the Robo's guard lights up when it blocks. Same 240-frame cycle cbUpdate already drives.
function cbArtBattle(st, c) {
  const f = st.tick % 240;
  const [rx, ry] = cbArt(995, 205);        // Robo torso
  const [sx, sy] = cbArt(950, 95);         // sword blade
  const [mx, my] = cbArt(1215, 250);       // kaiju
  c.save();
  if (st.roboPose === 'slash') {
    const t = (f - 120) / 30;
    c.globalAlpha = 0.75 * (1 - Math.abs(t - 0.4) * 1.6);
    if (c.globalAlpha > 0) {
      c.strokeStyle = '#ffffff'; c.lineWidth = 7; c.shadowColor = '#bfe8ff'; c.shadowBlur = 22;
      c.beginPath(); c.arc(rx, ry, 150, -1.35 + t * 1.5, -0.85 + t * 1.5); c.stroke();
      c.shadowBlur = 0;
    }
    c.globalAlpha = 0.5 + Math.sin(t * Math.PI) * 0.5;
    c.fillStyle = '#e8f6ff';
    c.beginPath(); c.arc(sx, sy, 13, 0, 7); c.fill();
  }
  if (st.monsterPose === 'stagger') {
    const n = 0.5 + Math.abs(Math.sin(f * 0.6)) * 0.5;
    c.globalAlpha = 0.55 * n;
    c.fillStyle = '#ffb040';
    c.beginPath(); c.arc(mx, my, 34 + n * 12, 0, 7); c.fill();
    c.globalAlpha = 0.85 * n; c.fillStyle = '#fff0c0';
    c.beginPath(); c.arc(mx - 10, my + 6, 13 + n * 6, 0, 7); c.fill();
    if (st.tick % 3 === 0) burst(mx + (Math.random() - 0.5) * 50, my + (Math.random() - 0.5) * 40, '#ffc060', 2);
  }
  if (st.monsterPose === 'shoot') {
    const t = ((f - 150) % 30) / 30;
    c.globalAlpha = 0.9 - t * 0.5;
    const px = mx + (rx - mx) * t, py = my + (ry - my) * t - Math.sin(t * Math.PI) * 26;
    c.fillStyle = '#ff8020'; c.beginPath(); c.arc(px, py, 12 + t * 7, 0, 7); c.fill();
    c.fillStyle = '#ffe880'; c.beginPath(); c.arc(px, py, 6 + t * 3, 0, 7); c.fill();
    if (t < 0.2) { c.globalAlpha = 0.7; c.fillStyle = '#ffd070';
                   c.beginPath(); c.arc(mx - 22, my - 6, 20, 0, 7); c.fill(); }
  }
  if (st.roboPose === 'block') {
    c.globalAlpha = 0.28 + Math.abs(Math.sin(st.tick * 0.25)) * 0.24;
    c.strokeStyle = '#7fd8ff'; c.lineWidth = 5;
    c.beginPath(); c.arc(rx, ry, 84, -1.5, 1.5); c.stroke();
  }
  c.restore();
  c.globalAlpha = 1;
}
function cbDrawBgProc(st, c) {
  // sky
  const g = c.createLinearGradient(0, 0, 0, 520);
  g.addColorStop(0, '#0a2f7a'); g.addColorStop(0.45, '#1e63c8'); g.addColorStop(1, '#7fb4e8');
  c.fillStyle = g; c.fillRect(0, 0, W, 520);
  // clouds
  c.fillStyle = 'rgba(255,255,255,0.82)';
  for (const cl of st.clouds) {
    c.fillRect(cl.x, cl.y, cl.w, 13);
    c.fillRect(cl.x + cl.w * 0.2, cl.y - 9, cl.w * 0.5, 11);
    c.fillRect(cl.x + cl.w * 0.42, cl.y - 16, cl.w * 0.26, 9);
  }
  // far city
  c.fillStyle = '#4a6a96';
  for (let i = 0; i < 22; i++) {
    const bw = 34 + (i * 29) % 46, bh = 70 + (i * 61) % 150;
    c.fillRect(i * 60 - 12, 430 - bh, bw, bh);
  }
  c.fillStyle = '#2f4a70';
  for (let i = 0; i < 16; i++) {
    const bw = 46 + (i * 41) % 60, bh = 100 + (i * 83) % 130;
    c.fillRect(i * 84 + 14, 452 - bh, bw, bh);
  }
  // radio tower + dish, left
  c.strokeStyle = '#c02a2a'; c.lineWidth = 4;
  c.beginPath(); c.moveTo(268, 430); c.lineTo(296, 118); c.lineTo(324, 430); c.stroke();
  c.lineWidth = 2;
  for (let y = 140; y < 430; y += 34) {
    const t = (y - 118) / 312, hw = 6 + t * 22;
    c.beginPath(); c.moveTo(296 - hw, y); c.lineTo(296 + hw, y); c.stroke();
  }
  c.fillStyle = (st.tick % 60 < 30) ? '#ff4040' : '#701818';
  c.fillRect(292, 108, 8, 8);
  c.fillStyle = '#b8c2d0'; c.beginPath(); c.arc(392, 250, 40, 0, 7); c.fill();
  c.fillStyle = '#7f8a99'; c.beginPath(); c.arc(392, 250, 26, 0, 7); c.fill();
  c.fillStyle = '#5a6474'; c.fillRect(386, 250, 12, 74);

  cbDrawBase(st, c);
  cbDrawScreen(st, c);
  cbDrawRobo(st, c, 980, 400, st.roboPose);
  cbDrawMonster(st, c, 1188, 404, st.monsterPose);
  cbDrawFlag(st, c, 1148, 268);

  // tarmac behind the pad
  c.fillStyle = '#3b4250'; c.fillRect(0, 452, W, 120);
  c.fillStyle = '#333a46'; c.fillRect(0, 452, W, 6);
  c.fillStyle = '#5c6472';
  for (let x = 20; x < W; x += 96) c.fillRect(x, 500, 54, 4);
}
// The command base itself: hangar block, the gold V gate, the S crest above it.
function cbDrawBase(st, c) {
  c.fillStyle = '#8a94a4'; c.fillRect(430, 244, 420, 210);
  c.fillStyle = '#6b7484'; c.fillRect(430, 244, 420, 16);
  c.fillStyle = '#c62828'; c.fillRect(430, 260, 420, 12);
  c.fillStyle = '#9aa4b4'; c.fillRect(398, 300, 484, 154);
  c.fillStyle = '#c62828'; c.fillRect(398, 300, 484, 10);
  // towers
  c.fillStyle = '#7e8898';
  c.fillRect(470, 196, 26, 60); c.fillRect(784, 196, 26, 60);
  c.fillStyle = '#c0c8d4'; c.fillRect(478, 140, 6, 58); c.fillRect(792, 140, 6, 58);
  c.fillStyle = (st.tick % 50 < 25) ? '#ff5050' : '#7a2020';
  c.fillRect(476, 132, 10, 8); c.fillRect(790, 132, 10, 8);
  // hangar mouth
  c.fillStyle = '#101319'; c.fillRect(556, 330, 168, 124);
  c.fillStyle = '#e8b820';
  for (let i = 0; i < 6; i++) c.fillRect(556 + i * 30, 428, 16, 26);
  // gold V + crest
  c.strokeStyle = '#f0c020'; c.lineWidth = 12; c.lineCap = 'round';
  c.beginPath(); c.moveTo(596, 348); c.lineTo(640, 400); c.lineTo(684, 348); c.stroke();
  c.lineCap = 'butt';
  cbDrawCrest(c, 640, 286, 26);
  // lit windows
  for (let i = 0; i < 14; i++) {
    const wx = 412 + i * 34;
    if (wx > 546 && wx < 736) continue;
    c.fillStyle = ((st.tick / 30 | 0) + i) % 5 === 0 ? '#ffe27a' : '#2a3a58';
    c.fillRect(wx, 322, 20, 12);
  }
}
// The winged S shield the whole faction is stamped with.
function cbDrawCrest(c, x, y, r) {
  c.fillStyle = '#d8a418';
  c.beginPath(); c.moveTo(x - r * 1.7, y - r * 0.3); c.lineTo(x - r * 0.5, y - r * 0.55);
  c.lineTo(x - r * 0.5, y + r * 0.1); c.closePath(); c.fill();
  c.beginPath(); c.moveTo(x + r * 1.7, y - r * 0.3); c.lineTo(x + r * 0.5, y - r * 0.55);
  c.lineTo(x + r * 0.5, y + r * 0.1); c.closePath(); c.fill();
  c.fillStyle = '#c62828';
  c.beginPath(); c.moveTo(x - r * 0.6, y - r * 0.8); c.lineTo(x + r * 0.6, y - r * 0.8);
  c.lineTo(x + r * 0.6, y + r * 0.35); c.lineTo(x, y + r); c.lineTo(x - r * 0.6, y + r * 0.35);
  c.closePath(); c.fill();
  c.fillStyle = '#f0d060'; c.font = 'bold ' + Math.round(r * 1.1) + 'px Courier New';
  c.textAlign = 'center'; c.fillText('S', x, y + r * 0.35); c.textAlign = 'left';
}
// SENTAI NETWORK board -- cycles map / tower / ranger roster, and doubles as the barrel
// warning board when one is queued.
function cbDrawScreen(st, c) {
  const x = 208, y = 288, w = 176, h = 108;
  c.fillStyle = '#1a2230'; c.fillRect(x - 6, y - 6, w + 12, h + 12);
  c.fillStyle = '#0d2540'; c.fillRect(x, y, w, h);
  if (st.barrelWarn > 0 && (st.tick % 16 < 9)) {
    c.fillStyle = '#5a1010'; c.fillRect(x, y, w, h);
    c.fillStyle = '#ff5050'; c.font = 'bold 15px Courier New'; c.textAlign = 'center';
    c.fillText('⚠ BARREL', x + w / 2, y + 48);
    c.fillText('DETECTED!', x + w / 2, y + 68);
    c.textAlign = 'left';
  } else if (st.screenPage === 0) {
    c.strokeStyle = 'rgba(90,200,255,0.55)'; c.lineWidth = 1;
    for (let i = 1; i < 6; i++) { c.beginPath(); c.moveTo(x + i * 29, y); c.lineTo(x + i * 29, y + h); c.stroke(); }
    for (let i = 1; i < 4; i++) { c.beginPath(); c.moveTo(x, y + i * 27); c.lineTo(x + w, y + i * 27); c.stroke(); }
    c.fillStyle = '#4fd0ff';
    for (let i = 0; i < 5; i++) c.fillRect(x + 14 + ((i * 37 + st.tick / 3) % (w - 28)), y + 20 + i * 17, 9, 6);
  } else if (st.screenPage === 1) {
    c.fillStyle = '#123a5a'; c.fillRect(x, y + 60, w, h - 60);
    c.strokeStyle = '#4fd0ff'; c.lineWidth = 2;
    c.beginPath(); c.moveTo(x + 40, y + 80); c.lineTo(x + 58, y + 18); c.lineTo(x + 76, y + 80); c.stroke();
    c.fillStyle = '#4fd0ff';
    for (let i = 0; i < 4; i++) c.fillRect(x + 100, y + 22 + i * 15, 50 - i * 8, 7);
  } else {
    const cols = ['#e03030', '#3060e0', '#e8c020', '#30c060', '#e060b0'];
    for (let i = 0; i < 5; i++) {
      c.fillStyle = cols[i]; c.fillRect(x + 12 + i * 31, y + 30, 22, 52);
      c.fillStyle = '#101820'; c.fillRect(x + 16 + i * 31, y + 36, 14, 9);
    }
    c.fillStyle = '#4fd0ff'; c.font = '10px Courier New'; c.textAlign = 'center';
    c.fillText('SENTAI NETWORK', x + w / 2, y + 100); c.textAlign = 'left';
  }
  c.strokeStyle = '#4fd0ff'; c.lineWidth = 2; c.strokeRect(x, y, w, h);
  c.fillStyle = '#5a6474'; c.fillRect(x + w / 2 - 5, y + h + 6, 10, 62);
}
// Sentai Robo: a red-and-white mecha in the middle distance running the idle / slash /
// block cycle. Blocky by design -- it reads as 16-bit at this size.
function cbDrawRobo(st, c, x, y, pose) {
  const bob = Math.sin(st.tick * 0.06) * 3;
  c.save(); c.translate(x, y + bob);
  const lean = pose === 'slash' ? 14 : pose === 'block' ? -6 : 0;
  c.translate(lean, 0);
  // legs
  c.fillStyle = '#c62828'; c.fillRect(-30, -66, 22, 66); c.fillRect(10, -66, 22, 66);
  c.fillStyle = '#e0e4ea'; c.fillRect(-32, -8, 26, 10); c.fillRect(8, -8, 26, 10);
  // torso
  c.fillStyle = '#d8dce4'; c.fillRect(-34, -138, 68, 74);
  c.fillStyle = '#c62828'; c.fillRect(-34, -138, 68, 18);
  c.fillStyle = '#1a2030'; c.fillRect(-16, -114, 32, 22);
  cbDrawCrest(c, 0, -100, 12);
  // head
  c.fillStyle = '#d8dce4'; c.fillRect(-17, -172, 34, 34);
  c.fillStyle = '#c62828'; c.fillRect(-17, -172, 34, 9);
  c.fillStyle = '#f0c020'; c.fillRect(-6, -186, 12, 16);
  c.fillStyle = '#20d0f0'; c.fillRect(-12, -157, 9, 7); c.fillRect(3, -157, 9, 7);
  // arms + sword
  c.fillStyle = '#c62828';
  if (pose === 'slash') {
    c.fillRect(28, -140, 20, 54);
    c.save(); c.translate(46, -136); c.rotate(-0.5);
    c.fillStyle = '#e8eef6'; c.fillRect(0, -8, 96, 13);
    c.fillStyle = '#f0c020'; c.fillRect(-8, -13, 12, 23);
    c.restore();
    c.fillStyle = '#fff2a0'; c.globalAlpha = 0.5;
    c.beginPath(); c.arc(46, -136, 104, -1.1, 0.5); c.stroke(); c.globalAlpha = 1;
  } else if (pose === 'block') {
    c.fillRect(26, -150, 20, 46);
    c.fillStyle = '#e8eef6'; c.fillRect(40, -160, 15, 84);
    c.strokeStyle = '#7fd8ff'; c.lineWidth = 3; c.globalAlpha = 0.65;
    c.beginPath(); c.arc(48, -118, 54, -1.3, 1.3); c.stroke(); c.globalAlpha = 1;
  } else {
    c.fillRect(30, -136, 19, 60);
    c.save(); c.translate(40, -150); c.rotate(-0.35);
    c.fillStyle = '#e8eef6'; c.fillRect(0, -80, 12, 88);
    c.restore();
  }
  c.fillStyle = '#c62828'; c.fillRect(-49, -136, 19, 58);
  c.restore();
}
// The kaiju it is fighting: purple, horned, and either reeling or spitting fire.
function cbDrawMonster(st, c, x, y, pose) {
  const rock = pose === 'stagger' ? Math.sin(st.tick * 0.7) * 7 : Math.sin(st.tick * 0.05) * 2;
  c.save(); c.translate(x + rock, y);
  if (pose === 'stagger') c.rotate(0.13);
  c.fillStyle = '#5c3a86'; c.fillRect(-28, -62, 22, 62); c.fillRect(8, -62, 22, 62);
  c.fillStyle = '#7a4fae'; c.fillRect(-36, -132, 68, 72);
  c.fillStyle = '#4a2e6e'; c.fillRect(-36, -132, 68, 12);
  c.fillStyle = '#9a6fce'; c.fillRect(-22, -120, 44, 30);
  c.fillStyle = '#7a4fae'; c.fillRect(-19, -166, 40, 36);
  c.fillStyle = '#c8a020';
  c.beginPath(); c.moveTo(-19, -166); c.lineTo(-30, -192); c.lineTo(-7, -172); c.closePath(); c.fill();
  c.beginPath(); c.moveTo(21, -166); c.lineTo(32, -192); c.lineTo(9, -172); c.closePath(); c.fill();
  c.fillStyle = pose === 'stagger' ? '#ffd040' : '#ff3030';
  c.fillRect(-13, -152, 11, 8); c.fillRect(3, -152, 11, 8);
  c.fillStyle = '#5c3a86'; c.fillRect(-56, -128, 20, 56); c.fillRect(36, -128, 20, 56);
  if (pose === 'shoot') {
    const t = (st.tick % 30) / 30;
    c.fillStyle = '#ff8020'; c.globalAlpha = 0.9;
    c.beginPath(); c.arc(-70 - t * 130, -104, 15 + t * 9, 0, 7); c.fill();
    c.fillStyle = '#ffe060';
    c.beginPath(); c.arc(-70 - t * 130, -104, 8 + t * 4, 0, 7); c.fill();
    c.globalAlpha = 1;
  }
  if (pose === 'stagger' && st.tick % 4 < 2) {
    c.fillStyle = '#ffb040'; c.globalAlpha = 0.85;
    c.beginPath(); c.arc(-10, -110, 26, 0, 7); c.fill(); c.globalAlpha = 1;
  }
  c.restore();
  // smoke off the ruined city behind it
  c.fillStyle = 'rgba(40,40,48,0.5)';
  for (let i = 0; i < 5; i++) {
    const t = (st.tick * 0.4 + i * 44) % 200;
    c.beginPath(); c.arc(x + 40 + i * 9, y - 200 - t, 16 + t * 0.11, 0, 7); c.fill();
  }
}
function cbDrawFlag(st, c, x, y) {
  c.fillStyle = '#8a94a4'; c.fillRect(x - 4, y - 40, 7, 246);
  c.fillStyle = '#f0c020'; c.beginPath(); c.arc(x, y - 44, 6, 0, 7); c.fill();
  c.fillStyle = '#c62828';
  for (let i = 0; i < 12; i++) {
    const wv = Math.sin(st.flagT + i * 0.42) * 6;
    c.fillRect(x + 3 + i * 8, y - 30 + wv, 9, 74);
  }
  cbDrawCrest(c, x + 52 + Math.sin(st.flagT + 3) * 4, y + 8, 17);
}
// Foreground pass: the daylight grade over the pad, plus dust lifting off the tarmac.
function cbDrawFg(st, c) {
  c.fillStyle = 'rgba(255,240,200,0.30)';
  for (let i = 0; i < 14; i++) {
    const t = (st.tick * 0.6 + i * 91) % 700;
    c.fillRect((i * 97 + t * 0.35) % W, 620 - (t % 220), 2, 2);
  }
  const v = c.createRadialGradient(W / 2, 330, 260, W / 2, 330, 760);
  v.addColorStop(0, 'rgba(0,0,0,0)'); v.addColorStop(1, 'rgba(10,6,0,0.26)');
  c.fillStyle = v; c.fillRect(0, 0, W, H);
}
// Barrels and the open floor panels ride between the stage and the fighters.
function cbDrawHazBack(st, c) {
  for (const pn of st.panels) {
    if (pn.state === HZ_STANDBY) continue;
    const w = pn.x1 - pn.x0;
    if (pn.state === HZ_WARNING) {
      c.globalAlpha = 0.35 + Math.sin(st.tick * 0.4) * 0.2;
      c.fillStyle = '#7fd8ff'; c.fillRect(pn.x0, CB_FLOOR_Y, w, 4);
      c.globalAlpha = 1;
      continue;
    }
    // the plate is hinged open: dark cavity with arcing current across it
    c.fillStyle = '#0c1017'; c.fillRect(pn.x0, CB_FLOOR_Y, w, 20);
    if (pn.state === HZ_ACTIVE) {
      c.strokeStyle = '#9ae4ff'; c.lineWidth = 2;
      c.globalAlpha = 0.55 + Math.abs(Math.sin(st.tick * 0.35)) * 0.45;
      for (let k = 0; k < 3; k++) {
        c.beginPath();
        c.moveTo(pn.x0 + 6, CB_FLOOR_Y + 6 + k * 4);
        for (let sx = 12; sx < w - 6; sx += 16) {
          c.lineTo(pn.x0 + sx, CB_FLOOR_Y + 4 + k * 4 + ((sx + st.tick * 3 + k * 7) % 12 > 6 ? 8 : 0));
        }
        c.stroke();
      }
      c.globalAlpha = 1;
      c.fillStyle = '#c0c8d4'; c.fillRect(pn.x0 - 8, CB_FLOOR_Y - 18, 8, 20); c.fillRect(pn.x1, CB_FLOOR_Y - 18, 8, 20);
    }
  }
  const b = st.barrel;
  if (b.active) {
    c.save(); c.translate(b.x, b.y); c.rotate(b.spin || 0);
    c.fillStyle = '#8e1f1f'; c.beginPath(); c.arc(0, 0, b.r, 0, 7); c.fill();
    c.fillStyle = '#c62828'; c.beginPath(); c.arc(0, 0, b.r - 4, 0, 7); c.fill();
    c.fillStyle = '#3a3f4a';
    for (let i = 0; i < 6; i++) {
      const a = i * Math.PI / 3;
      c.fillRect(Math.cos(a) * (b.r - 3) - 3, Math.sin(a) * (b.r - 3) - 3, 6, 6);
    }
    c.fillStyle = '#e8e8f0'; c.fillRect(-b.r, -3, b.r * 2, 5);
    c.restore();
    c.globalAlpha = 0.3; c.fillStyle = '#ff6030';
    c.beginPath(); c.arc(b.x, b.y, b.r + 6, 0, 7); c.fill(); c.globalAlpha = 1;
  }
}
// Beam and alarm wash go over the fighters -- you should see them land on you.
function cbDrawHazFront(st, c) {
  const L = st.laser;
  if (L.state === HZ_WARNING || L.state === HZ_ACTIVE) {
    const pl = PLATFORMS[L.side + 1], y = pl.y - 12;
    // turret body sitting on the outrigger the sentry is painting
    const tx = L.side === 0 ? pl.x - 26 : pl.x + pl.w + 26;
    c.fillStyle = '#7e8898'; c.fillRect(tx - 16, y - 22, 32, 26);
    c.fillStyle = '#4a5260'; c.fillRect(L.side === 0 ? tx + 12 : tx - 32, y - 14, 20, 9);
    if (L.state === HZ_WARNING) {
      c.globalAlpha = 0.35 + (L.t % 12 < 6 ? 0.4 : 0);
      c.strokeStyle = '#ff2020'; c.lineWidth = 2; c.setLineDash([9, 7]);
      c.beginPath(); c.moveTo(pl.x - 30, y); c.lineTo(pl.x + pl.w + 30, y); c.stroke();
      c.setLineDash([]); c.globalAlpha = 1;
      c.fillStyle = '#ff2020';
      c.fillRect(tx - 3, y - 30, 6, 6);
    } else {
      const w = (pl.w + 60) * L.beam;
      const x0 = L.side === 0 ? pl.x - 30 : pl.x + pl.w + 30 - w;
      c.fillStyle = '#ff2828'; c.shadowColor = '#ff2828'; c.shadowBlur = 18;
      c.fillRect(x0, y - 4, w, 8);
      c.fillStyle = '#fff0f0'; c.fillRect(x0, y - 1, w, 3);
      c.shadowBlur = 0;
    }
  }
  const A = st.alarm;
  if (A.state === HZ_WARNING || A.state === HZ_ACTIVE) {
    const pulse = A.state === HZ_ACTIVE ? 1 : (A.t % 20 < 10 ? 0.75 : 0.25);
    for (const lt of CB_ALARMS) {
      c.fillStyle = '#3a4250'; c.fillRect(lt.x - 9, lt.y - 4, 18, 10);
      c.fillStyle = '#ff2020'; c.globalAlpha = 0.5 + pulse * 0.5;
      c.beginPath(); c.arc(lt.x, lt.y - 8, 8, 0, 7); c.fill();
      const gr = c.createRadialGradient(lt.x, lt.y, 8, lt.x, lt.y, 128);
      gr.addColorStop(0, 'rgba(255,40,40,' + (0.32 * pulse).toFixed(3) + ')');
      gr.addColorStop(1, 'rgba(255,40,40,0)');
      c.fillStyle = gr; c.globalAlpha = 1;
      c.beginPath(); c.arc(lt.x, lt.y, 128, 0, 7); c.fill();
    }
    if (A.state === HZ_ACTIVE) {
      c.globalAlpha = 0.16; c.fillStyle = '#ff2020'; c.fillRect(0, 0, W, H); c.globalAlpha = 1;
    }
  }
}

// ============================================================
// STAGE 2 -- SENTAI FINAL FRONTIER
// Three parallax layers, per the sheet: deep space, planet + asteroids, then the fortress
// itself drifting on a slow sine.
// ============================================================
// Pull box over the painted chasm (which runs x 460..716), and the platform line a fighter
// has to have fallen past before the drag can reach them.
const FF_RIFT = { x: 420, y: 470, w: 340, h: 250 };
const FF_PLATLINE = 492, FF_PIT_CX = 588;

function ffInit(st) {
  // Stars are bucketed into four twinkle phases rather than carrying an alpha each. Drawing
  // them bucket by bucket is four fillStyle/globalAlpha changes a frame instead of 150,
  // which is most of what this stage's frame budget was going on.
  st.starBuckets = [[], [], [], []];
  for (let i = 0; i < 150; i++) {
    st.starBuckets[i & 3].push({ x: Math.random() * W, y: Math.random() * H,
                                 r: Math.random() < 0.82 ? 1 : 2 });
  }
  st.rocks = [];
  for (let i = 0; i < 13; i++) {
    st.rocks.push({ x: Math.random() * (W + 200) - 100, y: 40 + Math.random() * 330,
                    r: 9 + Math.random() * 22, sp: 0.18 + Math.random() * 0.34, rot: Math.random() * 6.28 });
  }
  st.skyRot = 0; st.planetRot = 0; st.yOffset = 0;
  st.debris = []; st.debrisT = HZ.debrisIdle;
  st.rift = { state: HZ_STANDBY, t: HZ.riftIdle + Math.floor(Math.random() * HZ.riftVary), dot: 0 };
  st.siren = 0;
}
function ffUpdate(st) {
  st.skyRot += 0.00018;                                  // layer 1: skybox drift
  st.planetRot += 0.0002;                                // layer 2: planet rotation
  for (const r of st.rocks) { r.x -= r.sp; r.rot += 0.004; if (r.x < -60) { r.x = W + 60; r.y = 40 + Math.random() * 330; } }
  st.yOffset = Math.sin(st.tick * 0.005) * 8;            // layer 3: fortress bob
  if (st.siren > 0) st.siren--;
}
function ffHazards(st, ps) {
  ffDebris(st, ps);
  ffRift(st, ps);
}
// 1. DRIFTING DEBRIS -- one to three rocks crossing the play space at a time. They exist to
// make deep recoveries and edgeguards a gamble, so they favour the off-stage lanes.
function ffDebris(st, ps) {
  if (st.debris.length < HZ.debrisMax && --st.debrisT <= 0) {
    const fromLeft = Math.random() < 0.5;
    const lane = Math.random();
    st.debris.push({
      x: fromLeft ? -40 : W + 40,
      y: 120 + lane * 460,
      vx: (fromLeft ? 1 : -1) * (0.9 + Math.random() * 1.1),
      vy: (Math.random() - 0.5) * 0.5,
      r: 15 + Math.random() * 13, rot: 0, hit: [],
    });
    st.debrisT = HZ.debrisIdle + Math.floor(Math.random() * HZ.debrisVary);
    if (st.debris.length >= 2) st.siren = Math.max(st.siren, 90);   // a wave gets the klaxon
  }
  for (let i = st.debris.length - 1; i >= 0; i--) {
    const d = st.debris[i];
    d.x += d.vx; d.y += d.vy; d.rot += 0.02;
    for (const p of ps) {
      if (!hazardCanHit(p) || d.hit.indexOf(p.idx) >= 0) continue;
      if (!circleHitsPlayer(d.x, d.y, d.r, p)) continue;
      d.hit.push(p.idx);
      stageStrike(p, { dmg: 8, base: 4.2, scale: 0.06, ang: 45 }, Math.sign(d.vx) || 1);
      burst(d.x, d.y, '#c8b090', 12);
      shake = Math.max(shake, 5);
    }
    if (d.x < -90 || d.x > W + 90 || d.y > H + 90) st.debris.splice(i, 1);
  }
}
// 2. ENERGY RIFT -- the chasm lights up on its own cycle, and while it is open anything
// below the platform line inside the pull box gets dragged down and chipped. The klaxon
// leads it by 90 frames, which is exactly enough time to give up on a deep recovery.
function ffRift(st, ps) {
  const R = st.rift;
  R.t--;
  if (R.state === HZ_STANDBY) {
    if (R.t <= 0) { R.state = HZ_WARNING; R.t = 90; st.siren = 90; }
    return;
  }
  if (R.state === HZ_WARNING) {
    if (R.t <= 0) { R.state = HZ_ACTIVE; R.t = HZ.riftActive; R.dot = 0; shake = Math.max(shake, 6); }
    return;
  }
  if (R.state === HZ_ACTIVE) {
    R.dot++;
    if (st.tick % 2 === 0) {
      particles.push({ type: 'streak', x: FF_RIFT.x + Math.random() * FF_RIFT.w, y: H,
                       vx: 0, vy: 5 + Math.random() * 4, life: 22, maxLife: 22, color: '#c060ff', r: 2 });
    }
    for (const p of ps) {
      if (p.stocks <= 0 || p.respawnT > 0) continue;
      // the drag reaches anything that has fallen past the platform line inside the box
      if (p.y <= FF_PLATLINE || p.x < FF_RIFT.x || p.x > FF_RIFT.x + FF_RIFT.w) continue;
      p.vy += 0.45;
      p.vx += Math.sign(FF_PIT_CX - p.x) * 0.3;
      if (R.dot % HZ.riftDotEvery === 0 && hazardCanHit(p)) {
        applyHit(p, null, { dmg: 5, base: 1.5, scale: 0.01, ang: -80 }, p.x, p.y - p.h / 2);
        burst(p.x, p.y, '#c060ff', 6);
      }
    }
    if (R.t <= 0) { R.state = HZ_COOLDOWN; R.t = HZ.riftCool + Math.floor(Math.random() * HZ.riftCoolVary); }
    return;
  }
  if (R.t <= 0) { R.state = HZ_STANDBY; R.t = HZ.riftIdle + Math.floor(Math.random() * HZ.riftVary); }
}
function ffDrawBg(st, c) {
  // The fortress plate drifts on the slow sine the sheet calls for -- the whole plate moves,
  // which is what sells it as suspended, and the collision platforms stay put on top of it.
  if (!drawBackdrop('final_frontier', c, FF_ART.dy, st.yOffset * 0.5)) { ffDrawBgProc(st, c); return; }
  // layer 2 over the plate: loose asteroids crossing in front of the painted field
  for (const r of st.rocks) if (r.y < 430) ffDrawRock(c, r.x, r.y, r.r * 0.75, r.rot, 'rgba(74,58,74,0.92)');
  ffArtChasm(st, c);
}
// Animated energy over the painted rift: rising columns and a brightness that tracks the
// hazard state, so an open rift is visibly hotter than the idle chasm.
function ffArtChasm(st, c) {
  const R = st.rift;
  const open = R.state === HZ_ACTIVE ? 1 : R.state === HZ_WARNING ? 0.45 + (R.t % 18 < 9 ? 0.3 : 0) : 0.25;
  const cx = FF_PIT_CX, cy = 470;
  c.save();
  c.globalAlpha = 0.35 * open;
  const g = c.createLinearGradient(0, H, 0, cy);
  g.addColorStop(0, 'rgba(235,170,255,0.95)'); g.addColorStop(1, 'rgba(150,60,230,0)');
  c.fillStyle = g;
  c.beginPath(); c.moveTo(cx - 130, H); c.lineTo(cx - 40, cy); c.lineTo(cx + 40, cy); c.lineTo(cx + 130, H);
  c.closePath(); c.fill();
  c.globalAlpha = 0.4 + open * 0.45;
  c.fillStyle = '#f0c8ff';
  for (let i = 0; i < 11; i++) {
    const t = (st.tick * 2.6 + i * 41) % 320;
    c.fillRect(cx - 104 + i * 21 + Math.sin(st.tick * 0.03 + i) * 6, H - t, 3, 20 + t * 0.09);
  }
  c.restore();
  c.globalAlpha = 1;
}
function ffDrawBgProc(st, c) {
  // --- layer 1: deep space
  const g = c.createLinearGradient(0, 0, W, H);
  g.addColorStop(0, '#160b32'); g.addColorStop(0.45, '#2a1150'); g.addColorStop(1, '#0a0620');
  c.fillStyle = g; c.fillRect(0, 0, W, H);
  c.save(); c.translate(W / 2, H / 2); c.rotate(st.skyRot); c.translate(-W / 2, -H / 2);
  c.fillStyle = '#ffffff';
  for (let b = 0; b < 4; b++) {
    c.globalAlpha = 0.35 + Math.abs(Math.sin(st.tick * 0.03 + b * 1.57)) * 0.65;
    for (const s of st.starBuckets[b]) c.fillRect(s.x, s.y, s.r, s.r);
  }
  c.globalAlpha = 1; c.restore();
  // nebula wash
  const nb = c.createRadialGradient(430, 300, 40, 430, 300, 460);
  nb.addColorStop(0, 'rgba(150,70,220,0.30)'); nb.addColorStop(1, 'rgba(150,70,220,0)');
  c.fillStyle = nb; c.fillRect(0, 0, W, H);

  // --- layer 2: planet + asteroid field
  ffDrawPlanet(st, c, 1080, 168, 132);
  for (const r of st.rocks) ffDrawRock(c, r.x, r.y, r.r, r.rot, '#5a4a58');

  // --- layer 3: the fortress, bobbing
  c.save(); c.translate(0, st.yOffset);
  ffDrawFortress(st, c);
  c.restore();

  // the chasm's standing glow -- always lit, brighter when a rift is up
  ffDrawChasm(st, c);
}
function ffDrawPlanet(st, c, x, y, r) {
  c.save();
  const g = c.createRadialGradient(x - r * 0.35, y - r * 0.35, r * 0.15, x, y, r);
  g.addColorStop(0, '#7fc4f0'); g.addColorStop(0.6, '#2a6fb0'); g.addColorStop(1, '#0d2a52');
  c.fillStyle = g; c.beginPath(); c.arc(x, y, r, 0, 7); c.fill();
  // land masses turn with the planet
  c.beginPath(); c.arc(x, y, r, 0, 7); c.clip();
  c.fillStyle = '#3f8a5a';
  for (let i = 0; i < 5; i++) {
    const a = st.planetRot * 40 + i * 1.25;
    const px = x + Math.sin(a) * r * 0.75, py = y - r * 0.55 + i * r * 0.3;
    c.beginPath(); c.ellipse(px, py, r * 0.3, r * 0.16, i * 0.5, 0, 7); c.fill();
  }
  c.globalAlpha = 0.28; c.fillStyle = '#ffffff';
  for (let i = 0; i < 4; i++) {
    const a = st.planetRot * 55 + i * 1.7;
    c.beginPath(); c.ellipse(x + Math.sin(a) * r * 0.8, y - r * 0.3 + i * r * 0.36, r * 0.34, r * 0.1, 0, 0, 7); c.fill();
  }
  c.globalAlpha = 1;
  c.restore();
  c.strokeStyle = 'rgba(140,200,255,0.35)'; c.lineWidth = 4;
  c.beginPath(); c.arc(x, y, r + 2, 0, 7); c.stroke();
}
function ffDrawRock(c, x, y, r, rot, col) {
  c.save(); c.translate(x, y); c.rotate(rot);
  c.fillStyle = col;
  c.beginPath();
  for (let i = 0; i < 7; i++) {
    const a = i / 7 * Math.PI * 2, rr = r * (0.72 + ((i * 37) % 10) / 32);
    if (i) c.lineTo(Math.cos(a) * rr, Math.sin(a) * rr); else c.moveTo(Math.cos(a) * rr, Math.sin(a) * rr);
  }
  c.closePath(); c.fill();
  c.fillStyle = 'rgba(255,255,255,0.10)';
  c.beginPath(); c.arc(-r * 0.3, -r * 0.3, r * 0.4, 0, 7); c.fill();
  c.fillStyle = 'rgba(0,0,0,0.30)';
  c.beginPath(); c.arc(r * 0.25, r * 0.2, r * 0.28, 0, 7); c.fill();
  c.restore();
}
function ffDrawFortress(st, c) {
  // spires
  c.fillStyle = '#3a4454';
  c.fillRect(430, 120, 12, 120); c.fillRect(660, 120, 12, 120);
  c.fillStyle = (st.tick % 54 < 27) ? '#ff4040' : '#6a2020';
  c.fillRect(428, 108, 16, 12); c.fillRect(658, 108, 16, 12);
  // upper deck
  c.fillStyle = '#5a6474'; c.fillRect(430, 236, 240, 26);
  c.fillStyle = '#39424f'; c.fillRect(430, 262, 240, 10);
  for (let i = 0; i < 7; i++) { c.fillStyle = '#4fd0ff'; c.fillRect(444 + i * 32, 244, 18, 9); }
  // main hull
  c.fillStyle = '#6b7484'; c.fillRect(360, 276, 380, 74);
  c.fillStyle = '#48505e'; c.fillRect(360, 340, 380, 16);
  c.fillStyle = '#8a94a4'; c.fillRect(500, 262, 100, 100);
  c.fillStyle = '#1a2230'; c.fillRect(524, 292, 52, 22);
  cbDrawCrest(c, 550, 336, 22);
  // wings
  c.fillStyle = '#5a6474'; c.fillRect(198, 300, 176, 30); c.fillRect(726, 300, 176, 30);
  c.fillStyle = '#4fd0ff';
  for (let i = 0; i < 5; i++) { c.fillRect(212 + i * 32, 308, 16, 8); c.fillRect(740 + i * 32, 308, 16, 8); }
  // banner columns at the outer edges, with the faction banner hung off each
  for (const bx of [96, 1176]) {
    c.fillStyle = '#4a5260'; c.fillRect(bx - 16, 150, 32, 250);
    c.fillStyle = '#39424f'; c.fillRect(bx - 24, 142, 48, 14);
    c.fillStyle = '#c62828';
    for (let i = 0; i < 9; i++) c.fillRect(bx - 22 + Math.sin(st.tick * 0.05 + i * 0.4) * 3, 172 + i * 12, 44, 12);
    cbDrawCrest(c, bx, 226, 15);
  }
}
function ffDrawChasm(st, c) {
  const R = st.rift;
  const open = R.state === HZ_ACTIVE ? 1 : R.state === HZ_WARNING ? 0.35 + (R.t % 18 < 9 ? 0.25 : 0) : 0.28;
  const cx = 640;
  const g = c.createLinearGradient(0, H, 0, 300);
  g.addColorStop(0, 'rgba(210,120,255,' + (0.85 * open).toFixed(3) + ')');
  g.addColorStop(0.5, 'rgba(150,60,230,' + (0.45 * open).toFixed(3) + ')');
  g.addColorStop(1, 'rgba(120,40,200,0)');
  c.fillStyle = g;
  c.beginPath();
  c.moveTo(cx - 120, H); c.lineTo(cx - 34, 300); c.lineTo(cx + 34, 300); c.lineTo(cx + 120, H);
  c.closePath(); c.fill();
  // rising energy columns
  c.globalAlpha = 0.5 * open + 0.15;
  c.fillStyle = '#e0a0ff';
  for (let i = 0; i < 9; i++) {
    const t = (st.tick * 2.4 + i * 46) % 300;
    const x = cx - 96 + i * 24 + Math.sin(st.tick * 0.03 + i) * 7;
    c.fillRect(x, H - t, 3, 22 + t * 0.1);
  }
  c.globalAlpha = 1;
  // debris tumbling in the updraft
  c.fillStyle = '#6a4a7a';
  for (let i = 0; i < 4; i++) {
    const t = (st.tick * 0.5 + i * 70) % 280;
    ffDrawRock(c, cx - 70 + i * 46, H - 40 - t, 8 + (i % 3) * 4, st.tick * 0.01 + i, '#6a4a7a');
  }
}
// Foreground pass: cosmic grade, a few near-field stars streaking past the camera, and a
// heavy vignette so the chasm stays the brightest thing on screen.
function ffDrawFg(st, c) {
  c.fillStyle = 'rgba(230,220,255,0.55)';
  for (let i = 0; i < 10; i++) {
    const t = (st.tick * 2.2 + i * 128) % 1400;
    c.fillRect(W - t, 70 + i * 63, 3, 2);
  }
  const v = c.createRadialGradient(640, 400, 220, 640, 400, 800);
  v.addColorStop(0, 'rgba(0,0,0,0)'); v.addColorStop(1, 'rgba(6,2,18,0.34)');
  c.fillStyle = v; c.fillRect(0, 0, W, H);
}
function ffDrawHazBack(st, c) {
  for (const d of st.debris) ffDrawRock(c, d.x, d.y, d.r, d.rot, '#7a6a72');
}
function ffDrawHazFront(st, c) {
  const R = st.rift;
  if (R.state === HZ_ACTIVE) {
    c.globalAlpha = 0.22 + Math.abs(Math.sin(st.tick * 0.08)) * 0.14;
    const g = c.createLinearGradient(0, H, 0, FF_RIFT.y);
    g.addColorStop(0, 'rgba(220,130,255,0.9)'); g.addColorStop(1, 'rgba(180,80,255,0)');
    c.fillStyle = g; c.fillRect(FF_RIFT.x, FF_RIFT.y, FF_RIFT.w, FF_RIFT.h);
    c.globalAlpha = 1;
    c.strokeStyle = 'rgba(230,160,255,0.5)'; c.lineWidth = 2;
    c.strokeRect(FF_RIFT.x, FF_RIFT.y, FF_RIFT.w, FF_RIFT.h);
  }
  // 3. WARNING SIREN -- rotating red beacons on both edge columns, up for 90 frames before
  // anything actually opens.
  if (st.siren > 0) {
    const sweep = st.tick * 0.18;
    for (const bx of [96, 1176]) {
      c.fillStyle = '#ff2020'; c.globalAlpha = 0.55 + Math.abs(Math.sin(sweep)) * 0.45;
      c.beginPath(); c.arc(bx, 138, 10, 0, 7); c.fill();
      c.globalAlpha = 0.20;
      c.beginPath(); c.moveTo(bx, 138);
      c.lineTo(bx + Math.cos(sweep) * 260, 138 + Math.sin(sweep) * 260);
      c.lineTo(bx + Math.cos(sweep + 0.5) * 260, 138 + Math.sin(sweep + 0.5) * 260);
      c.closePath(); c.fill();
      c.globalAlpha = 1;
    }
    if (st.tick % 24 < 12) {
      c.globalAlpha = 0.07; c.fillStyle = '#ff2020'; c.fillRect(0, 0, W, H); c.globalAlpha = 1;
    }
  }
}

// ============================================================
// STAGE 3 -- SENTAI TRAINING LAB
// ============================================================
const TL_FLOOR_Y = 558, TL_WALL_L = 48, TL_WALL_R = 1232;
const TL_POD_X = [128, 236, 344, 936, 1044, 1152];
const TL_POD_COL = ['#e03030', '#3060e0', '#e8c020', '#e060b0', '#30a050', '#2a2a34'];

function tlInit(st) {
  st.podGlow = 0; st.holoFrame = 0; st.schematicT = 0;
  st.targets = [0, 1, 2].map(i => ({ i, side: i % 2 ? 'right' : 'left',
                                     y: [TL_FLOOR_Y - 34, TL_FLOOR_Y - 120, TL_FLOOR_Y - 200][i],
                                     w: 150, ext: 0, state: HZ_STANDBY,
                                     t: HZ.targetIdle + ((i * 271) % 420), hit: [] }));
  st.grid = { state: HZ_STANDBY, t: HZ.gridIdle, axis: 'h', lines: [], hitT: {} };
  st.dummies = [];
  st.dummyT = 90;
}
function tlUpdate(st) {
  // one pod at a time pulses hard; the rest idle
  st.podGlow = 0.3 + Math.abs(Math.cos(st.tick * 0.03)) * 0.7;
  if (st.tick % 12 === 0) st.holoFrame = (st.holoFrame + 1) % 8;      // mainframe tick
  st.schematicT = st.tick * 0.01;
}
function tlHazards(st, ps) {
  tlTargets(st, ps);
  tlGrid(st, ps);
  tlDummies(st, ps);
}
// 1. MOVING TARGETS -- padded slabs punch out of the wall panels and retract. They deal
// little damage but a flat 40 frames of hitstun, which in a walled room is a combo starter
// handed to whoever is standing in the right place.
function tlTargets(st, ps) {
  for (const tg of st.targets) {
    tg.t--;
    if (tg.state === HZ_STANDBY) {
      if (tg.t <= 0) { tg.state = HZ_WARNING; tg.t = 40; tg.hit = []; }
      continue;
    }
    if (tg.state === HZ_WARNING) {
      // panel cracks open, steam escapes
      if (st.tick % 5 === 0) {
        const x = tg.side === 'left' ? TL_WALL_L + 8 : TL_WALL_R - 8;
        particles.push({ type: 'flame', x, y: tg.y + 20, vx: (tg.side === 'left' ? 1 : -1) * 1.6,
                         vy: -0.4, life: 18, maxLife: 18, color: '#c8d4e0', r: 4 });
      }
      if (tg.t <= 0) { tg.state = HZ_ACTIVE; tg.t = 60; }
      continue;
    }
    if (tg.state === HZ_ACTIVE) {
      tg.ext = Math.min(1, tg.ext + 0.14);
      const w = tg.w * tg.ext;
      const box = tg.side === 'left' ? { x: TL_WALL_L, y: tg.y, w, h: 48 }
                                     : { x: TL_WALL_R - w, y: tg.y, w, h: 48 };
      for (const p of ps) {
        if (!hazardCanHit(p) || tg.hit.indexOf(p.idx) >= 0) continue;
        if (!rectHitsPlayer(box, p)) continue;
        tg.hit.push(p.idx);
        if (stageStrike(p, { dmg: 10, base: 3.6, scale: 0.03, ang: 20 },
                        tg.side === 'left' ? 1 : -1) === 'hit') {
          p.hitstun = Math.max(p.hitstun, 40);          // the trap: 40 frames, flat
        }
        burst(p.x, p.y - p.h / 2, '#ffd040', 10);
      }
      if (tg.t <= 0) { tg.state = HZ_COOLDOWN; tg.t = 40; }
      continue;
    }
    tg.ext = Math.max(0, tg.ext - 0.12);
    if (tg.t <= 0 && tg.ext <= 0) { tg.state = HZ_STANDBY; tg.t = HZ.targetIdle + Math.floor(Math.random() * HZ.targetVary); }
  }
}
// 2. LASER GRID -- the room scans itself. Faint red guides for 45 frames, then the lines go
// solid. Horizontal and vertical passes alternate so you cannot solve it by standing still.
function tlGrid(st, ps) {
  const G = st.grid;
  G.t--;
  if (G.state === HZ_STANDBY) {
    if (G.t <= 0) {
      G.state = HZ_WARNING; G.t = 45;
      G.axis = G.axis === 'h' ? 'v' : 'h';
      G.lines = G.axis === 'h'
        ? [TL_FLOOR_Y - 40, TL_FLOOR_Y - 130, TL_FLOOR_Y - 230].map(v => v + (Math.random() - 0.5) * 40)
        : [420, 860].map(v => v + (Math.random() - 0.5) * 160);
      G.hitT = {};
    }
    return;
  }
  if (G.state === HZ_WARNING) { if (G.t <= 0) { G.state = HZ_ACTIVE; G.t = HZ.gridActive; } return; }
  if (G.state === HZ_ACTIVE) {
    for (const p of ps) {
      if (!hazardCanHit(p)) continue;
      if ((G.hitT[p.idx] || 0) > st.tick) continue;
      const hb = hurtboxRect(p);
      let cut = false;
      for (const v of G.lines) {
        if (G.axis === 'h') { if (v > hb.y && v < hb.y + hb.h) cut = true; }
        else { if (v > hb.x && v < hb.x + hb.w) cut = true; }
      }
      if (!cut) continue;
      G.hitT[p.idx] = st.tick + HZ.gridRehit;           // one cut per pass, not per frame
      stageStrike(p, { dmg: 9, base: 4, scale: 0.05, ang: G.axis === 'h' ? 55 : 80 },
                  p.x < 640 ? -1 : 1);
      burst(p.x, p.y - p.h / 2, '#ff3030', 12);
    }
    if (G.t <= 0) { G.state = HZ_COOLDOWN; G.t = 60; }
    return;
  }
  if (G.t <= 0) { G.state = HZ_STANDBY; G.t = HZ.gridIdle + Math.floor(Math.random() * HZ.gridVary); }
}
// 3. TEST DUMMIES -- props with physics and 50 HP. They never attack. The point is that they
// are ammunition: knock one hard enough and it becomes a projectile that hits whoever it
// lands on, credited to whoever launched it.
function tlDummies(st, ps) {
  if (st.dummies.length < 2 && --st.dummyT <= 0) {
    const left = Math.random() < 0.5;
    st.dummies.push({ x: left ? 140 : 1140, y: TL_FLOOR_Y, vx: 0, vy: 0, w: 34, h: 56,
                      hp: 50, dir: left ? 1 : -1, grounded: true, launched: false,
                      lastHitBy: -1, hurtT: 0, atkRef: null });
    st.dummyT = 300;
  }
  for (let i = st.dummies.length - 1; i >= 0; i--) {
    const d = st.dummies[i];
    // take hits from any live melee hitbox
    for (const p of ps) {
      if (p.stocks <= 0 || p.respawnT > 0) continue;
      const A = p.atk;
      if (!A || A.phase !== 'ac' || !A.def.box) continue;
      if (d.atkRef === A) continue;
      const hb = hitboxRect(p, A.def);
      if (!overlap(hb, { x: d.x - d.w / 2, y: d.y - d.h, w: d.w, h: d.h })) continue;
      d.atkRef = A;
      d.hp -= A.def.dmg;
      d.hurtT = 12;
      d.lastHitBy = p.idx;
      const kb = (A.def.base + A.def.dmg * 0.4) * 0.55;
      const dir = d.x >= p.x ? 1 : -1;
      const a = A.def.ang * Math.PI / 180;
      d.vx = Math.cos(a) * kb * dir; d.vy = -Math.sin(a) * kb;
      d.grounded = false;
      d.launched = Math.abs(d.vx) > 3;
      burst(d.x, d.y - d.h / 2, '#e0e6ee', 8);
    }
    if (d.hp <= 0) {
      burst(d.x, d.y - d.h / 2, '#e0e6ee', 20);
      ringFx(d.x, d.y - d.h / 2, '#8ad8ff', 8, 5, 20, 3);
      st.dummies.splice(i, 1); st.dummyT = 240;
      continue;
    }
    // physics
    if (d.hurtT > 0) d.hurtT--;
    if (!d.grounded) { d.vy += CFG.gravity; if (d.vy > CFG.maxFall) d.vy = CFG.maxFall; }
    else if (!d.launched) { d.vx = d.dir * 0.8; }
    const prevY = d.y;
    d.x += d.vx; d.y += d.vy;
    d.grounded = false;
    for (const pl of PLATFORMS) {
      if (d.vy >= 0 && prevY <= pl.y + 1 && d.y >= pl.y && d.x > pl.x - 10 && d.x < pl.x + pl.w + 10) {
        d.y = pl.y; d.vy = 0; d.grounded = true;
      }
    }
    if (d.grounded && d.launched) {
      d.vx *= 0.90;
      if (Math.abs(d.vx) < 1.2) { d.launched = false; d.vx = 0; d.lastHitBy = -1; }
    }
    for (const wl of WALLS) {
      const inner = wl.side === 'left' ? wl.x + d.w / 2 : wl.x - d.w / 2;
      if (wl.side === 'left' ? d.x < inner : d.x > inner) {
        d.x = inner;
        if (d.launched) { d.vx = -d.vx * 0.4; burst(d.x, d.y - d.h / 2, '#c8d4e0', 6); }
        d.dir = -d.dir;
      }
    }
    // turn at the floor edge on a normal patrol
    if (!d.launched && d.grounded) {
      const ahead = d.x + d.dir * 24;
      const main = PLATFORMS[0];
      if (ahead < main.x + 8 || ahead > main.x + main.w - 8) d.dir = -d.dir;
    }
    // launched into a fighter: the throw becomes the attack
    if (d.launched && Math.abs(d.vx) > 3) {
      for (const p of ps) {
        if (!hazardCanHit(p) || p.idx === d.lastHitBy) continue;
        if (!overlap({ x: d.x - d.w / 2, y: d.y - d.h, w: d.w, h: d.h }, hurtboxRect(p))) continue;
        const thrower = players[d.lastHitBy];
        applyHit(p, thrower && thrower.stocks > 0 ? thrower : null,
                 { dmg: 15, base: 8, scale: 0.11, ang: 45, stageDir: Math.sign(d.vx) },
                 p.x, p.y - p.h / 2);
        d.launched = false; d.vx *= 0.2; d.lastHitBy = -1;
        burst(p.x, p.y - p.h / 2, '#ffd040', 16);
        shake = Math.max(shake, 9);
      }
    }
    if (d.y > H + 200) { st.dummies.splice(i, 1); st.dummyT = 240; }
  }
}
function tlDrawBg(st, c) {
  if (!drawBackdrop('training_lab', c, TL_ART.dy)) { tlDrawBgProc(st, c); return; }
  tlArtPods(st, c);
  tlArtHolo(st, c);
}
// Six painted holding pods, lit one at a time on the cosine cycle from the sheet.
const TL_ART_PODS = [[42, 180], [130, 180], [220, 180], [912, 180], [1000, 180], [1088, 180]];
function tlArtPods(st, c) {
  const lead = ((st.tick / 90) | 0) % 6;
  c.save();
  for (let i = 0; i < TL_ART_PODS.length; i++) {
    const [px, py] = tlArt(TL_ART_PODS[i][0], TL_ART_PODS[i][1]);
    const a = i === lead ? st.podGlow : 0.16 + Math.abs(Math.cos(st.tick * 0.02 + i)) * 0.10;
    const g = c.createRadialGradient(px, py, 6, px, py, 92);
    g.addColorStop(0, 'rgba(150,220,255,' + (0.34 * a).toFixed(3) + ')');
    g.addColorStop(1, 'rgba(120,200,255,0)');
    c.fillStyle = g; c.beginPath(); c.arc(px, py, 92, 0, 7); c.fill();
    if (i === lead) {
      c.globalAlpha = 0.20 * a; c.fillStyle = '#cfeaff';
      c.fillRect(px - 34, py - 96, 68, 192);
      c.globalAlpha = 1;
    }
  }
  c.restore();
}
// The big holo wall: a scan sweep, a reticking data bar, and a pulse across the painted
// megazord schematic every 12 frames -- the mainframe tick the sheet asks for.
function tlArtHolo(st, c) {
  const [x, y] = tlArt(375, 88), [x1, y1] = tlArt(762, 282);
  const w = x1 - x, h = y1 - y;
  c.save();
  c.globalAlpha = 0.22;
  c.fillStyle = '#8fe0ff';
  c.fillRect(x, y + ((st.tick * 2.2) % h), w, 3);
  c.globalAlpha = 0.10;
  for (let yy = y + (st.tick % 4); yy < y + h; yy += 4) c.fillRect(x, yy, w, 1);
  c.globalAlpha = 0.55;
  for (let i = 0; i < 12; i++) {
    const bh = 3 + ((i * 13 + st.holoFrame * 7) % 22);
    c.fillRect(x + 14 + i * 12, y + h - 10 - bh, 7, bh);
  }
  // schematic pulse
  const [gx, gy] = tlArt(672, 180);
  c.globalAlpha = 0.14 + (st.holoFrame % 4 === 0 ? 0.16 : 0);
  c.fillStyle = '#9fe8ff';
  c.beginPath(); c.arc(gx, gy, 70, 0, 7); c.fill();
  c.restore();
  c.globalAlpha = 1;
}
function tlDrawBgProc(st, c) {
  // room shell
  c.fillStyle = '#1c222c'; c.fillRect(0, 0, W, H);
  const g = c.createLinearGradient(0, 0, 0, TL_FLOOR_Y);
  g.addColorStop(0, '#3b4552'); g.addColorStop(0.6, '#252c37'); g.addColorStop(1, '#161b23');
  c.fillStyle = g; c.fillRect(0, 0, W, TL_FLOOR_Y);
  // ceiling trusses + strip lights
  c.fillStyle = '#39424f'; c.fillRect(0, 0, W, 54);
  for (let x = 60; x < W; x += 150) {
    c.fillStyle = '#0f141b'; c.fillRect(x, 54, 96, 12);
    c.fillStyle = '#cfe6ff'; c.globalAlpha = 0.85; c.fillRect(x + 6, 56, 84, 7); c.globalAlpha = 1;
  }
  cbDrawCrest(c, 640, 86, 30);
  // perspective floor plates receding to the back wall
  c.fillStyle = '#2b323d'; c.fillRect(0, 430, W, TL_FLOOR_Y - 430);
  c.strokeStyle = 'rgba(140,170,210,0.16)'; c.lineWidth = 1;
  for (let i = 0; i <= 10; i++) {
    const x = i / 10;
    c.beginPath(); c.moveTo(340 + x * 600, 430); c.lineTo(x * W, TL_FLOOR_Y); c.stroke();
  }
  for (let i = 1; i < 5; i++) {
    const y = 430 + (TL_FLOOR_Y - 430) * (i / 5) * (i / 5);
    c.beginPath(); c.moveTo(0, y); c.lineTo(W, y); c.stroke();
  }
  tlDrawHolo(st, c);
  for (let i = 0; i < TL_POD_X.length; i++) tlDrawPod(st, c, TL_POD_X[i], 262, i);
  // railings + stairs flanking the pit
  c.fillStyle = '#4a5464';
  c.fillRect(60, 418, 340, 6); c.fillRect(880, 418, 340, 6);
  for (let x = 70; x < 400; x += 52) c.fillRect(x, 418, 5, 34);
  for (let x = 890; x < 1220; x += 52) c.fillRect(x, 418, 5, 34);
  c.fillStyle = '#8e2020';
  for (let i = 0; i < 5; i++) { c.fillRect(404 + i * 12, 424 + i * 12, 60, 7); c.fillRect(816 - i * 12, 424 + i * 12, 60, 7); }
  // S ring inlaid in the floor
  c.strokeStyle = 'rgba(200,220,245,0.22)'; c.lineWidth = 6;
  c.beginPath(); c.ellipse(640, TL_FLOOR_Y + 34, 150, 30, 0, 0, 7); c.stroke();
}
// The big holographic wall: ranger status cards on the left, a rotating megazord wireframe
// on the right, and a data grid that reticks every 12 frames like a live mainframe.
function tlDrawHolo(st, c) {
  const x = 380, y = 176, w = 520, h = 230;
  c.fillStyle = '#0b1a2c'; c.fillRect(x - 8, y - 8, w + 16, h + 16);
  c.fillStyle = 'rgba(20,70,120,0.55)'; c.fillRect(x, y, w, h);
  c.strokeStyle = '#4fd0ff'; c.lineWidth = 2; c.strokeRect(x, y, w, h);
  // ranger cards
  const cols = ['#e03030', '#3060e0', '#e8c020', '#30a050', '#e060b0', '#8a8a94'];
  for (let i = 0; i < 6; i++) {
    const cx = x + 16 + (i % 3) * 58, cy = y + 16 + ((i / 3) | 0) * 74;
    c.fillStyle = cols[i]; c.globalAlpha = 0.85; c.fillRect(cx, cy, 48, 62); c.globalAlpha = 1;
    c.fillStyle = '#0b1a2c'; c.fillRect(cx + 10, cy + 12, 28, 16);
    c.fillStyle = 'rgba(255,255,255,0.5)'; c.fillRect(cx + 6, cy + 40, 36, 4);
  }
  // scrolling system text
  c.fillStyle = '#7fe0a0'; c.font = '11px Courier New';
  const lines = ['-SYSTEM CHECK-', 'ALL SYSTEMS: GREEN', 'TRAINING MODE', 'STANDBY'];
  for (let i = 0; i < lines.length; i++) {
    c.globalAlpha = (st.holoFrame + i) % 8 < 6 ? 0.9 : 0.35;
    c.fillText(lines[i], x + 16, y + 176 + i * 14);
  }
  c.globalAlpha = 1;
  // megazord wireframe, rotating slowly
  c.save();
  c.translate(x + 380, y + 116);
  const sx = Math.cos(st.schematicT) * 0.35 + 0.75;
  c.scale(sx, 1);
  c.strokeStyle = '#8fe0ff'; c.lineWidth = 2; c.globalAlpha = 0.85;
  c.strokeRect(-30, -70, 60, 66);      // torso
  c.strokeRect(-16, -100, 32, 28);     // head
  c.strokeRect(-52, -66, 18, 54); c.strokeRect(34, -66, 18, 54);   // arms
  c.strokeRect(-26, -2, 20, 62); c.strokeRect(6, -2, 20, 62);      // legs
  c.beginPath(); c.moveTo(-30, -40); c.lineTo(30, -40); c.stroke();
  c.globalAlpha = 0.35;
  for (let i = 0; i < 5; i++) {
    const yy = -100 + ((st.tick * 2 + i * 44) % 170);
    c.beginPath(); c.moveTo(-56, yy); c.lineTo(56, yy); c.stroke();
  }
  c.restore();
  c.globalAlpha = 1;
  // data grid ticking
  c.fillStyle = '#4fd0ff'; c.globalAlpha = 0.55;
  for (let i = 0; i < 10; i++) {
    const bh = 4 + ((i * 13 + st.holoFrame * 7) % 26);
    c.fillRect(x + 250 + i * 11, y + 200 - bh, 7, bh);
  }
  c.globalAlpha = 1;
}
// Ranger holding pods. One pulses hard at a time, cycling through the six.
function tlDrawPod(st, c, x, y, i) {
  const active = ((st.tick / 90) | 0) % 6 === i;
  const a = active ? st.podGlow : 0.28;
  c.fillStyle = '#39424f'; c.fillRect(x - 40, y - 6, 80, 12);
  c.fillStyle = '#2b323d'; c.fillRect(x - 40, y + 158, 80, 14);
  c.fillStyle = 'rgba(120,190,240,' + (0.16 + a * 0.20).toFixed(3) + ')';
  c.fillRect(x - 34, y + 6, 68, 152);
  c.strokeStyle = '#5a6d84'; c.lineWidth = 3; c.strokeRect(x - 34, y + 6, 68, 152);
  // the ranger inside
  const col = TL_POD_COL[i];
  c.globalAlpha = 0.45 + a * 0.55;
  c.fillStyle = col; c.fillRect(x - 15, y + 44, 30, 62);
  c.fillRect(x - 22, y + 50, 7, 44); c.fillRect(x + 15, y + 50, 7, 44);
  c.fillRect(x - 13, y + 106, 11, 44); c.fillRect(x + 2, y + 106, 11, 44);
  c.fillRect(x - 12, y + 22, 24, 24);
  c.fillStyle = '#e8eef6'; c.fillRect(x - 8, y + 29, 16, 9);
  c.globalAlpha = 1;
  // label plate
  c.fillStyle = '#0b1a2c'; c.fillRect(x - 30, y + 10, 60, 13);
  c.fillStyle = '#4fd0ff'; c.font = '9px Courier New'; c.textAlign = 'center';
  c.fillText('0' + (i + 1) + ' READY', x, y + 20); c.textAlign = 'left';
  if (active) {
    c.globalAlpha = 0.22 * a; c.fillStyle = '#7fd8ff';
    c.beginPath(); c.arc(x, y + 82, 76, 0, 7); c.fill(); c.globalAlpha = 1;
  }
}
// Foreground pass: the monitor look -- cool grade, scanlines and a soft vignette, so the
// room reads as something being watched through the lab's own cameras.
function tlDrawFg(st, c) {
  c.globalAlpha = 0.035; c.fillStyle = '#000000';
  for (let y = (st.tick % 4); y < H; y += 4) c.fillRect(0, y, W, 2);
  c.globalAlpha = 1;
  const v = c.createRadialGradient(640, 360, 240, 640, 360, 780);
  v.addColorStop(0, 'rgba(0,0,0,0)'); v.addColorStop(1, 'rgba(2,6,12,0.32)');
  c.fillStyle = v; c.fillRect(0, 0, W, H);
}
function tlDrawHazBack(st, c) {
  // wall targets
  for (const tg of st.targets) {
    if (tg.state === HZ_STANDBY && tg.ext <= 0) continue;
    const w = Math.max(4, tg.w * tg.ext);
    const x = tg.side === 'left' ? TL_WALL_L : TL_WALL_R - w;
    if (tg.state === HZ_WARNING) {
      c.fillStyle = '#0d1219';
      c.fillRect(tg.side === 'left' ? TL_WALL_L : TL_WALL_R - 12, tg.y - 4, 12, 56);
      continue;
    }
    c.fillStyle = '#4a5464'; c.fillRect(x, tg.y, w, 48);
    c.fillStyle = '#39424f'; c.fillRect(x, tg.y + 40, w, 8);
    // the padded bullseye on the leading face
    const bx = tg.side === 'left' ? x + w - 20 : x + 20;
    for (let r = 20, k = 0; r > 4; r -= 6, k++) {
      c.fillStyle = k % 2 ? '#e8eef6' : '#c62828';
      c.beginPath(); c.arc(bx, tg.y + 24, r, 0, 7); c.fill();
    }
  }
  // sparring dummies
  for (const d of st.dummies) {
    c.save(); c.translate(d.x, d.y);
    if (d.launched) c.rotate(Math.sin(d.x * 0.05) * 0.5);
    const body = d.hurtT > 0 ? '#ffd0d0' : '#e4e9f0';
    c.fillStyle = '#39424f'; c.fillRect(-16, -6, 32, 6);
    c.fillStyle = body;
    c.fillRect(-13, -44, 26, 40);       // torso
    c.fillRect(-19, -40, 6, 26); c.fillRect(13, -40, 6, 26);   // arms
    c.fillRect(-10, -56, 20, 16);       // head
    c.fillStyle = '#8a94a4'; c.fillRect(-8, -52, 16, 5);
    c.fillStyle = '#c62828'; c.fillRect(-9, -34, 18, 4);
    c.restore();
    // hp pip
    const frac = Math.max(0, d.hp / 50);
    c.fillStyle = 'rgba(0,0,0,0.5)'; c.fillRect(d.x - 18, d.y - 70, 36, 5);
    c.fillStyle = frac > 0.5 ? '#40e070' : frac > 0.25 ? '#ffd040' : '#ff4040';
    c.fillRect(d.x - 18, d.y - 70, 36 * frac, 5);
  }
}
function tlDrawHazFront(st, c) {
  const G = st.grid;
  if (G.state !== HZ_WARNING && G.state !== HZ_ACTIVE) return;
  const live = G.state === HZ_ACTIVE;
  c.save();
  if (live) { c.strokeStyle = '#ff2828'; c.lineWidth = 4; c.shadowColor = '#ff2828'; c.shadowBlur = 14; }
  else { c.strokeStyle = 'rgba(255,60,60,0.35)'; c.lineWidth = 2; c.setLineDash([10, 8]); }
  for (const v of G.lines) {
    c.beginPath();
    if (G.axis === 'h') { c.moveTo(84, v); c.lineTo(1196, v); }
    else { c.moveTo(v, 60); c.lineTo(v, TL_FLOOR_Y); }
    c.stroke();
  }
  c.setLineDash([]); c.shadowBlur = 0;
  if (live) {
    c.strokeStyle = 'rgba(255,255,255,0.85)'; c.lineWidth = 1;
    for (const v of G.lines) {
      c.beginPath();
      if (G.axis === 'h') { c.moveTo(TL_WALL_L + 4, v); c.lineTo(TL_WALL_R - 4, v); }
      else { c.moveTo(v, 60); c.lineTo(v, TL_FLOOR_Y); }
      c.stroke();
    }
  }
  c.restore();
}

// ============================================================
// STAGE 4 -- SENTAI SKY CARRIER
// The one stage built as true parallax rather than a painted plate: five bands, each
// scrolling at its own rate, so the carrier reads as moving even though the camera is
// fixed. Layer speeds are the classic depth ramp -- sky barely moves, the near cloud
// shelf tears past.
// ============================================================
const SC_DECK_Y = 498, SC_DECK_X0 = 40, SC_DECK_X1 = 1240;
// Painted features the animated layers register against: the three lift-fan clusters under
// the hull, and the sky band the escort jets fly through.
const SC_ENGINES = [300, 640, 985], SC_ENGINE_Y = 612;
const SC_LAYERS = [
  { y: 150, h: 110, sp: 0.10, col: '#f0a878', a: 0.34, n: 5, r: 74 },   // far haze bank
  { y: 232, h: 96,  sp: 0.24, col: '#e08a70', a: 0.44, n: 5, r: 62 },
  { y: 320, h: 86,  sp: 0.52, col: '#c2687a', a: 0.52, n: 4, r: 56 },   // mid
  { y: 430, h: 74,  sp: 1.05, col: '#8a4a72', a: 0.58, n: 4, r: 48 },
  { y: 620, h: 90,  sp: 2.10, col: '#5a2f5e', a: 0.66, n: 4, r: 62 },   // near shelf, below deck
];

function scInit(st) {
  st.scroll = SC_LAYERS.map(() => 0);
  st.puffs = SC_LAYERS.map(L => {
    const out = [];
    for (let i = 0; i < L.n; i++) out.push({ x: (i / L.n) * 1600, w: L.r * (0.8 + (i % 3) * 0.35) });
    return out;
  });
  st.escort = [];
  st.escortT = 240;
  st.bank = 0;                                     // how hard the carrier is heeled over
  st.jet = { state: HZ_STANDBY, t: HZ.jetIdle, x: 0, dir: 1, hit: [] };
  st.wind = { state: HZ_STANDBY, t: HZ.windIdle + Math.floor(Math.random() * HZ.windVary), dir: 1 };
  st.cable = { state: HZ_STANDBY, t: HZ.cableIdle, y: SC_DECK_Y - 12, hit: [] };
}
function scUpdate(st) {
  for (let i = 0; i < SC_LAYERS.length; i++) {
    st.scroll[i] = (st.scroll[i] + SC_LAYERS[i].sp) % 1600;
  }
  // escort fighters cross the sky now and then
  if (--st.escortT <= 0) {
    const left = Math.random() < 0.5;
    st.escort.push({ x: left ? -60 : W + 60, y: 110 + Math.random() * 150,
                     vx: (left ? 1 : -1) * (3.2 + Math.random() * 2) });
    st.escortT = 300 + Math.floor(Math.random() * 400);
  }
  for (let i = st.escort.length - 1; i >= 0; i--) {
    const e = st.escort[i]; e.x += e.vx;
    if (e.x < -110 || e.x > W + 110) st.escort.splice(i, 1);
  }
  // the deck heels with the crosswind; drawn as a horizon tilt, not a physics change
  const target = st.wind.state === HZ_ACTIVE ? st.wind.dir * 0.030 : 0;
  st.bank += (target - st.bank) * 0.04;
}
function scHazards(st, ps) {
  scJet(st, ps);
  scWind(st, ps);
  scCable(st, ps);
}
// 1. JET LAUNCH -- deck lights run, steam vents, then a fighter rolls the length of the deck.
// The whole runway is the hitbox, so the answer is to be in the air or on a gantry.
function scJet(st, ps) {
  const J = st.jet;
  J.t--;
  if (J.state === HZ_STANDBY) {
    if (J.t <= 0) { J.state = HZ_WARNING; J.t = 100; J.dir = Math.random() < 0.5 ? 1 : -1; J.hit = []; }
    return;
  }
  if (J.state === HZ_WARNING) {
    if (st.tick % 4 === 0) {
      const x = J.dir > 0 ? SC_DECK_X0 + 30 : SC_DECK_X1 - 30;
      particles.push({ type: 'flame', x: x + (Math.random() - 0.5) * 50, y: SC_DECK_Y - 4,
                       vx: (Math.random() - 0.5) * 1.5, vy: -0.8, life: 22, maxLife: 22,
                       color: '#d8dee8', r: 5 });
    }
    if (J.t <= 0) {
      J.state = HZ_ACTIVE; J.t = 150;
      J.x = J.dir > 0 ? SC_DECK_X0 - 70 : SC_DECK_X1 + 70;
      shake = Math.max(shake, 7);
    }
    return;
  }
  if (J.state === HZ_ACTIVE) {
    J.x += J.dir * 11;
    for (let k = 0; k < 3; k++) {
      flameFx(J.x - J.dir * 40 + (Math.random() - 0.5) * 12, SC_DECK_Y - 22, k ? '#ffb040' : '#7fd8ff');
    }
    const box = { x: J.x - 46, y: SC_DECK_Y - 46, w: 92, h: 46 };
    for (const p of ps) {
      if (!hazardCanHit(p) || J.hit.indexOf(p.idx) >= 0) continue;
      if (!rectHitsPlayer(box, p)) continue;
      J.hit.push(p.idx);
      stageStrike(p, { dmg: 13, base: 8.5, scale: 0.10, ang: 28 }, J.dir);
      burst(p.x, p.y - p.h / 2, '#ffd070', 16);
      shake = Math.max(shake, 10);
    }
    if (J.x < -140 || J.x > W + 140 || J.t <= 0) { J.state = HZ_COOLDOWN; J.t = 260; }
    return;
  }
  if (J.t <= 0) { J.state = HZ_STANDBY; J.t = HZ.jetIdle + Math.floor(Math.random() * HZ.jetVary); }
}
// 2. CROSSWIND -- no damage at all. The carrier banks and everyone drifts, which turns
// recoveries and edgeguards into a different problem for a few seconds.
function scWind(st, ps) {
  const Wd = st.wind;
  Wd.t--;
  if (Wd.state === HZ_STANDBY) {
    if (Wd.t <= 0) { Wd.state = HZ_WARNING; Wd.t = 80; Wd.dir = Math.random() < 0.5 ? 1 : -1; }
    return;
  }
  if (Wd.state === HZ_WARNING) { if (Wd.t <= 0) { Wd.state = HZ_ACTIVE; Wd.t = HZ.windActive; } return; }
  if (Wd.state === HZ_ACTIVE) {
    for (const p of ps) {
      if (p.stocks <= 0 || p.respawnT > 0) continue;
      p.vx += Wd.dir * (p.grounded ? 0.06 : 0.20);      // airborne fighters catch far more of it
    }
    if (st.tick % 3 === 0) {
      particles.push({ type: 'streak', x: Wd.dir > 0 ? -10 : W + 10, y: 120 + Math.random() * 420,
                       vx: Wd.dir * 13, vy: 0, life: 26, maxLife: 26, color: 'rgba(230,220,255,0.7)', r: 2 });
    }
    if (Wd.t <= 0) { Wd.state = HZ_COOLDOWN; Wd.t = 300; }
    return;
  }
  if (Wd.t <= 0) { Wd.state = HZ_STANDBY; Wd.t = HZ.windIdle + Math.floor(Math.random() * HZ.windVary); }
}
// 3. ARRESTOR CABLE -- snaps taut across the deck at shin height. Light damage, but it
// knocks you down, and being on the floor while a jet is queued is the real cost.
function scCable(st, ps) {
  const C = st.cable;
  C.t--;
  if (C.state === HZ_STANDBY) {
    if (C.t <= 0) { C.state = HZ_WARNING; C.t = 50; C.hit = []; }
    return;
  }
  if (C.state === HZ_WARNING) { if (C.t <= 0) { C.state = HZ_ACTIVE; C.t = 30; } return; }
  if (C.state === HZ_ACTIVE) {
    const box = { x: SC_DECK_X0, y: SC_DECK_Y - 20, w: SC_DECK_X1 - SC_DECK_X0, h: 16 };
    for (const p of ps) {
      if (!hazardCanHit(p) || C.hit.indexOf(p.idx) >= 0 || !p.grounded) continue;
      if (!rectHitsPlayer(box, p)) continue;
      C.hit.push(p.idx);
      stageStrike(p, { dmg: 6, base: 5, scale: 0.04, ang: 62 }, p.x < 640 ? -1 : 1);
      burst(p.x, SC_DECK_Y - 10, '#ffe0a0', 10);
    }
    if (C.t <= 0) { C.state = HZ_COOLDOWN; C.t = 200; }
    return;
  }
  if (C.t <= 0) { C.state = HZ_STANDBY; C.t = HZ.cableIdle + Math.floor(Math.random() * HZ.cableVary); }
}
// Registration for a generated plate, if one ever lands. Until then the parallax bands
// below ARE the background -- this stage was written to work without art.
const SC_ART = { dy: 145 }, MC_ART = { dy: 25 };
function scDrawBg(st, c) {
  // The plate is a still, so the motion is layered onto it: the whole ship heels with the
  // crosswind, cloud wisps stream past the painted bank, the lift fans breathe, the deck
  // lights chase, and fresh escort jets cross the sky the painted ones sit in.
  if (stageArt['sky_carrier']) {
    c.save();
    c.translate(640, SC_DECK_Y); c.rotate(st.bank); c.translate(-640, -SC_DECK_Y);
    drawBackdrop('sky_carrier', c, SC_ART.dy);
    scArtClouds(st, c);
    scArtEngines(st, c);
    scArtDeckLights(st, c);
    c.restore();
    scArtEscorts(st, c);
    return;
  }
  const g = c.createLinearGradient(0, 0, 0, H);
  g.addColorStop(0, '#1a2a6c'); g.addColorStop(0.34, '#6a3f8e');
  g.addColorStop(0.6, '#d46a5a'); g.addColorStop(0.82, '#f0a860'); g.addColorStop(1, '#4a2a52');
  c.fillStyle = g; c.fillRect(0, 0, W, H);
  // low sun
  c.save();
  const sun = c.createRadialGradient(980, 452, 10, 980, 452, 190);
  sun.addColorStop(0, 'rgba(255,238,190,0.95)'); sun.addColorStop(0.35, 'rgba(255,180,110,0.55)');
  sun.addColorStop(1, 'rgba(255,150,90,0)');
  c.fillStyle = sun; c.fillRect(700, 240, 560, 420);
  c.fillStyle = 'rgba(255,246,214,0.92)';
  c.beginPath(); c.arc(980, 452, 46, 0, 7); c.fill();
  c.restore();
  // parallax cloud bands, back to front
  for (let i = 0; i < SC_LAYERS.length; i++) {
    const L = SC_LAYERS[i];
    c.save();
    c.globalAlpha = L.a; c.fillStyle = L.col;
    for (const pf of st.puffs[i]) {
      for (let rep = -1; rep <= 1; rep++) {
        const x = ((pf.x - st.scroll[i]) % 1600 + 1600) % 1600 - 320 + rep * 1600;
        if (x < -400 || x > W + 400) continue;
        c.beginPath();
        c.ellipse(x, L.y + L.h / 2, pf.w, L.h * 0.42, 0, 0, 7); c.fill();
        c.beginPath();
        c.ellipse(x + pf.w * 0.6, L.y + L.h * 0.62, pf.w * 0.62, L.h * 0.3, 0, 0, 7); c.fill();
      }
    }
    c.restore();
  }
  // escort fighters
  for (const e of st.escort) {
    c.save(); c.translate(e.x, e.y); c.scale(e.vx > 0 ? 1 : -1, 1);
    c.fillStyle = '#2a3040'; c.fillRect(-20, -3, 42, 7);
    c.fillStyle = '#39424f';
    c.beginPath(); c.moveTo(2, -2); c.lineTo(-14, -16); c.lineTo(-2, -2); c.closePath(); c.fill();
    c.beginPath(); c.moveTo(2, 2); c.lineTo(-14, 16); c.lineTo(-2, 2); c.closePath(); c.fill();
    c.fillStyle = '#ffb050'; c.fillRect(-26, -2, 8, 4);
    c.restore();
  }
  scDrawCarrier(st, c);
}
// The carrier itself: hull under the deck, island superstructure, gantry, radar mast. Heels
// with the crosswind so the horizon and the ship disagree, which is what sells the bank.
function scDrawCarrier(st, c) {
  c.save();
  c.translate(640, SC_DECK_Y); c.rotate(st.bank); c.translate(-640, -SC_DECK_Y);
  // hull
  c.fillStyle = '#39424f';
  c.beginPath();
  c.moveTo(SC_DECK_X0 - 30, SC_DECK_Y); c.lineTo(SC_DECK_X1 + 30, SC_DECK_Y);
  c.lineTo(SC_DECK_X1 - 90, SC_DECK_Y + 128); c.lineTo(SC_DECK_X0 + 90, SC_DECK_Y + 128);
  c.closePath(); c.fill();
  c.fillStyle = '#2a323d'; c.fillRect(SC_DECK_X0 + 60, SC_DECK_Y + 96, 900, 34);
  // lift fans glowing under the hull
  for (let i = 0; i < 5; i++) {
    const fx = SC_DECK_X0 + 130 + i * 200;
    const a = 0.35 + Math.abs(Math.sin(st.tick * 0.06 + i)) * 0.35;
    const gr = c.createRadialGradient(fx, SC_DECK_Y + 132, 6, fx, SC_DECK_Y + 132, 74);
    gr.addColorStop(0, 'rgba(120,200,255,' + a.toFixed(3) + ')');
    gr.addColorStop(1, 'rgba(90,160,255,0)');
    c.fillStyle = gr; c.beginPath(); c.arc(fx, SC_DECK_Y + 132, 74, 0, 7); c.fill();
  }
  // island superstructure, under the right gantry
  c.fillStyle = '#5a6474'; c.fillRect(880, 400, 200, 145);
  c.fillStyle = '#39424f'; c.fillRect(880, 400, 200, 12);
  c.fillStyle = '#0f1620';
  for (let i = 0; i < 4; i++) c.fillRect(898 + i * 46, 432, 32, 20);
  c.fillStyle = '#c62828'; c.fillRect(880, 462, 200, 8);
  cbDrawCrest(c, 980, 502, 20);
  // radar mast under the top platform
  c.fillStyle = '#4a5464'; c.fillRect(642, 288, 14, 118);
  c.strokeStyle = '#8a94a4'; c.lineWidth = 3;
  c.save(); c.translate(650, 282); c.rotate(st.tick * 0.02);
  c.beginPath(); c.ellipse(0, 0, 44, 13, 0, 0, 7); c.stroke(); c.restore();
  // catapult gantry legs
  c.fillStyle = '#4a5464'; c.fillRect(236, 424, 12, 122); c.fillRect(376, 424, 12, 122);
  // deck markings + edge lights
  c.fillStyle = 'rgba(240,246,255,0.30)';
  for (let x = SC_DECK_X0 + 40; x < SC_DECK_X1 - 40; x += 96) c.fillRect(x, SC_DECK_Y + 34, 56, 5);
  c.fillStyle = 'rgba(240,200,60,0.55)';
  c.fillRect(SC_DECK_X0 + 20, SC_DECK_Y + 60, SC_DECK_X1 - SC_DECK_X0 - 40, 4);
  for (let x = SC_DECK_X0; x < SC_DECK_X1; x += 64) {
    const on = (st.tick + x) % 70 < 40;
    c.fillStyle = on ? '#ffd040' : '#6a5520';
    c.fillRect(x, SC_DECK_Y + 8, 6, 5);
  }
  c.restore();
}
// Cloud wisps streaming past the painted bank. Three bands at different speeds, drawn only
// across the band of sky the plate actually paints cloud into.
function scArtClouds(st, c) {
  const BANDS = [{ y: 392, h: 15, sp: 0, a: 0.16 }, { y: 424, h: 19, sp: 1, a: 0.20 },
                 { y: 452, h: 13, sp: 2, a: 0.24 }, { y: 606, h: 22, sp: 4, a: 0.20 }];
  c.save();
  c.fillStyle = '#ffd8c0';
  for (const b of BANDS) {
    c.globalAlpha = b.a;
    const off = st.scroll[b.sp] * 1.6;
    for (let i = 0; i < 7; i++) {
      const x = ((i * 228 - off) % 1600 + 1600) % 1600 - 200;
      if (x > W + 180) continue;
      c.beginPath(); c.ellipse(x, b.y, 94, b.h, 0, 0, 7); c.fill();
      c.beginPath(); c.ellipse(x + 62, b.y + b.h * 0.35, 58, b.h * 0.72, 0, 0, 7); c.fill();
    }
  }
  c.restore();
}
// The lift fans under the hull breathe out of phase with each other.
function scArtEngines(st, c) {
  c.save();
  for (let i = 0; i < SC_ENGINES.length; i++) {
    const x = SC_ENGINES[i];
    const a = 0.30 + Math.abs(Math.sin(st.tick * 0.055 + i * 1.9)) * 0.42;
    const g = c.createRadialGradient(x, SC_ENGINE_Y + 34, 6, x, SC_ENGINE_Y + 34, 96);
    g.addColorStop(0, 'rgba(150,225,255,' + a.toFixed(3) + ')');
    g.addColorStop(0.5, 'rgba(80,170,255,' + (a * 0.45).toFixed(3) + ')');
    g.addColorStop(1, 'rgba(60,140,255,0)');
    c.fillStyle = g; c.beginPath(); c.arc(x, SC_ENGINE_Y + 34, 96, 0, 7); c.fill();
    // exhaust flicker under each nacelle
    c.globalAlpha = a * 0.7; c.fillStyle = '#dff2ff';
    for (let k = -1; k <= 1; k++) {
      const len = 26 + Math.abs(Math.sin(st.tick * 0.24 + k + i)) * 16;
      c.fillRect(x + k * 30 - 3, SC_ENGINE_Y + 30, 6, len);
    }
    c.globalAlpha = 1;
  }
  c.restore();
}
// Deck-edge lights chase along the runway, the way approach lighting does.
function scArtDeckLights(st, c) {
  c.save();
  const head = (st.tick * 5) % (SC_DECK_X1 - SC_DECK_X0 + 400);
  for (let x = SC_DECK_X0; x < SC_DECK_X1; x += 60) {
    const d = Math.abs((x - SC_DECK_X0) - head);
    const lit = d < 120 ? 1 - d / 120 : 0;
    c.globalAlpha = 0.25 + lit * 0.75;
    c.fillStyle = lit > 0.35 ? '#fff0c0' : '#ff5040';
    c.fillRect(x, SC_DECK_Y + 22, 7, 5);
  }
  c.restore();
}
// Extra escort fighters crossing in front of the painted ones.
function scArtEscorts(st, c) {
  for (const e of st.escort) {
    c.save(); c.translate(e.x, e.y); c.scale(e.vx > 0 ? 1 : -1, 1);
    c.fillStyle = '#20202e'; c.fillRect(-17, -3, 36, 6);
    c.beginPath(); c.moveTo(2, -2); c.lineTo(-12, -14); c.lineTo(-2, -2); c.closePath(); c.fill();
    c.beginPath(); c.moveTo(2, 2); c.lineTo(-12, 14); c.lineTo(-2, 2); c.closePath(); c.fill();
    c.globalAlpha = 0.8; c.fillStyle = '#ffc060'; c.fillRect(-24, -2, 8, 4);
    c.restore();
  }
  c.globalAlpha = 1;
}
function scDrawFg(st, c) {
  // the jet, the cable and the wind streaks all read better over the fighters
  const J = st.jet;
  if (J.state === HZ_WARNING && st.tick % 14 < 8) {
    c.save(); c.globalAlpha = 0.55; c.fillStyle = '#ff3030';
    const x = J.dir > 0 ? SC_DECK_X0 : SC_DECK_X1 - 60;
    c.fillRect(x, SC_DECK_Y - 68, 60, 8);
    c.font = 'bold 13px Courier New'; c.textAlign = 'center';
    c.fillText('LAUNCH', x + 30, SC_DECK_Y - 76);
    c.restore();
  }
  if (J.state === HZ_ACTIVE) {
    c.save(); c.translate(J.x, SC_DECK_Y - 22); c.scale(J.dir, 1);
    c.fillStyle = '#c8ced8'; c.fillRect(-44, -12, 86, 18);
    c.fillStyle = '#8a94a4';
    c.beginPath(); c.moveTo(42, -12); c.lineTo(60, -2); c.lineTo(42, 6); c.closePath(); c.fill();
    c.fillStyle = '#39424f';
    c.beginPath(); c.moveTo(8, -12); c.lineTo(-16, -34); c.lineTo(0, -12); c.closePath(); c.fill();
    c.fillStyle = '#1a2230'; c.fillRect(14, -9, 20, 8);
    c.fillStyle = '#c62828'; c.fillRect(-44, -4, 86, 4);
    c.restore();
  }
  const C = st.cable;
  if (C.state === HZ_WARNING || C.state === HZ_ACTIVE) {
    const live = C.state === HZ_ACTIVE;
    c.save();
    c.strokeStyle = live ? '#ffe0a0' : 'rgba(255,220,150,0.35)';
    c.lineWidth = live ? 4 : 2;
    if (!live) c.setLineDash([12, 9]);
    const sag = live ? 0 : 8;
    c.beginPath();
    c.moveTo(SC_DECK_X0, SC_DECK_Y - 12);
    c.quadraticCurveTo(640, SC_DECK_Y - 12 + sag, SC_DECK_X1, SC_DECK_Y - 12);
    c.stroke();
    c.setLineDash([]);
    c.restore();
  }
  if (st.wind.state === HZ_WARNING && st.tick % 18 < 10) {
    c.save(); c.globalAlpha = 0.5; c.fillStyle = '#bfe0ff';
    c.font = 'bold 15px Courier New'; c.textAlign = 'center';
    c.fillText(st.wind.dir > 0 ? 'CROSSWIND ▶' : '◀ CROSSWIND', 640, 120);
    c.restore();
  }
  const v = c.createRadialGradient(640, 380, 250, 640, 380, 780);
  v.addColorStop(0, 'rgba(0,0,0,0)'); v.addColorStop(1, 'rgba(30,10,20,0.22)');
  c.fillStyle = v; c.fillRect(0, 0, W, H);
}

// ============================================================
// STAGE 5 -- SENTAI MAGMA CORE
// ============================================================
const MC_LAVA_Y = 640, MC_SHELF_Y = 505;
// The two painted grates in the catwalk decking, and the reactor ring behind the gantry.
const MC_VENTS = [{ x: 290, y: 405 }, { x: 985, y: 405 }];
const MC_RING = { x: 640, y: 288, r: 116 };

function mcInit(st) {
  st.embers = [];
  st.coreSpin = 0; st.lavaWave = 0;
  st.surge = { state: HZ_STANDBY, t: HZ.surgeIdle, level: 0 };
  st.fall = { state: HZ_STANDBY, t: HZ.emberIdle, marks: [], rocks: [] };
  st.vents = MC_VENTS.map((v, i) => ({ i, x: v.x, y: v.y, state: HZ_STANDBY,
                                       t: HZ.ventIdle + i * 260, hit: [] }));
}
function mcUpdate(st) {
  st.coreSpin += 0.012;
  st.lavaWave = st.tick * 0.03;
  // ambient embers rising off the lake
  if (st.tick % 4 === 0) {
    st.embers.push({ x: Math.random() * W, y: MC_LAVA_Y + 20,
                     vx: (Math.random() - 0.5) * 0.6, vy: -0.7 - Math.random() * 1.1,
                     life: 150 + Math.random() * 90, r: 1 + Math.random() * 2 });
  }
  for (let i = st.embers.length - 1; i >= 0; i--) {
    const e = st.embers[i];
    e.x += e.vx; e.y += e.vy; e.vx += Math.sin(e.y * 0.02) * 0.02;
    if (--e.life <= 0 || e.y < -20) st.embers.splice(i, 1);
  }
}
function mcHazards(st, ps) {
  mcSurge(st, ps);
  mcFall(st, ps);
  mcVents(st, ps);
  mcLavaTouch(st, ps);
}
// Falling off the shelf into the lake burns, but it does NOT push you back out -- a pop-up
// here would remove the bottom blast zone entirely and the stage would never kill anyone.
// It hurts on the way down and lets physics finish the job.
function mcLavaTouch(st, ps) {
  if (st.tick % 12 !== 0) return;
  const lvl = MC_LAVA_Y - (st.surge ? st.surge.level : 0);
  for (const p of ps) {
    if (!hazardCanHit(p) || p.y < lvl) continue;
    applyHit(p, null, { dmg: 4, base: 0.6, scale: 0.005, ang: 88 }, p.x, p.y - p.h / 2);
    for (let k = 0; k < 4; k++) flameFx(p.x + (Math.random() - 0.5) * 24, p.y - 6, '#ff9030');
  }
}
// 1. LAVA SURGE -- the lake climbs over the central shelf. Long, loud telegraph, then the
// good ground is gone for two seconds and everyone has to be on a catwalk.
function mcSurge(st, ps) {
  const S = st.surge;
  S.t--;
  if (S.state === HZ_STANDBY) {
    if (S.t <= 0) { S.state = HZ_WARNING; S.t = 120; }
    return;
  }
  if (S.state === HZ_WARNING) {
    S.level = (1 - S.t / 120) * 40;
    if (st.tick % 3 === 0) {
      particles.push({ type: 'flame', x: 300 + Math.random() * 680, y: MC_LAVA_Y - S.level,
                       vx: (Math.random() - 0.5) * 2, vy: -2 - Math.random() * 2,
                       life: 26, maxLife: 26, color: '#ff8020', r: 4 });
    }
    if (S.t <= 0) { S.state = HZ_ACTIVE; S.t = HZ.surgeActive; shake = Math.max(shake, 12); flash = Math.max(flash, 5); }
    return;
  }
  if (S.state === HZ_ACTIVE) {
    // rises past the shelf, holds, drops back
    const k = 1 - Math.abs(S.t / HZ.surgeActive - 0.5) * 2;
    S.level = 40 + k * 130;
    const top = MC_LAVA_Y - S.level;
    for (const p of ps) {
      // Rate-limited rather than once-only: the surge is meant to keep punishing you for
      // staying in it, but not at 16 damage every single frame you are submerged.
      if (!hazardCanHit(p) || p.y < top) continue;
      if ((S.hitT = S.hitT || {})[p.idx] > st.tick) continue;
      S.hitT[p.idx] = st.tick + 22;
      stageStrike(p, { dmg: 16, base: 11, scale: 0.13, ang: 86 }, p.x < 640 ? -1 : 1);
      for (let k2 = 0; k2 < 6; k2++) flameFx(p.x + (Math.random() - 0.5) * 30, p.y - 10, '#ff9030');
      shake = Math.max(shake, 9);
    }
    if (st.tick % 2 === 0) {
      particles.push({ type: 'flame', x: 280 + Math.random() * 720, y: top,
                       vx: (Math.random() - 0.5) * 3, vy: -3 - Math.random() * 3,
                       life: 30, maxLife: 30, color: '#ffb040', r: 5 });
    }
    if (S.t <= 0) { S.state = HZ_COOLDOWN; S.t = HZ.surgeCool; }
    return;
  }
  S.level = Math.max(0, S.level - 3);
  if (S.t <= 0) { S.state = HZ_STANDBY; S.t = HZ.surgeIdle + Math.floor(Math.random() * HZ.surgeVary); }
}
// 2. EMBER FALL -- marked spots on the ceiling shed burning rock. The marks land first and
// stay up long enough to walk out of.
function mcFall(st, ps) {
  const F = st.fall;
  F.t--;
  if (F.state === HZ_STANDBY) {
    if (F.t <= 0) {
      F.state = HZ_WARNING; F.t = 70;
      F.marks = [];
      const n = 1 + (Math.random() < 0.4 ? 1 : 0);
      for (let i = 0; i < n; i++) F.marks.push(220 + Math.random() * 840);
    }
    return;
  }
  if (F.state === HZ_WARNING) {
    if (F.t <= 0) {
      F.state = HZ_ACTIVE; F.t = 120;
      for (const mx of F.marks) F.rocks.push({ x: mx, y: -30, vy: 3, r: 15, hit: [] });
    }
    return;
  }
  if (F.state === HZ_ACTIVE) {
    for (let i = F.rocks.length - 1; i >= 0; i--) {
      const rk = F.rocks[i];
      rk.vy += 0.34; rk.y += rk.vy;
      if (st.tick % 2 === 0) flameFx(rk.x + (Math.random() - 0.5) * 14, rk.y, '#ff7020');
      for (const p of ps) {
        if (!hazardCanHit(p) || rk.hit.indexOf(p.idx) >= 0) continue;
        if (!circleHitsPlayer(rk.x, rk.y, rk.r, p)) continue;
        rk.hit.push(p.idx);
        stageStrike(p, { dmg: 11, base: 6.5, scale: 0.08, ang: -72 }, p.x < rk.x ? -1 : 1);
        burst(rk.x, rk.y, '#ffa040', 14);
      }
      if (rk.y > MC_LAVA_Y) {
        for (let k = 0; k < 8; k++) flameFx(rk.x + (Math.random() - 0.5) * 26, MC_LAVA_Y, '#ffb040');
        F.rocks.splice(i, 1);
      }
    }
    if (F.t <= 0 && !F.rocks.length) { F.state = HZ_COOLDOWN; F.t = 120; }
    return;
  }
  if (F.t <= 0) { F.state = HZ_STANDBY; F.t = HZ.emberIdle + Math.floor(Math.random() * HZ.emberVary); }
}
// 3. STEAM VENT -- the friendly one. Almost no damage, big vertical launch. Standing on a
// venting grate is a free ride to the gantry if you want it, or a disaster if you don't.
function mcVents(st, ps) {
  for (const v of st.vents) {
    v.t--;
    if (v.state === HZ_STANDBY) {
      if (v.t <= 0) { v.state = HZ_WARNING; v.t = 55; v.hit = []; }
      continue;
    }
    if (v.state === HZ_WARNING) {
      if (st.tick % 4 === 0) {
        particles.push({ type: 'flame', x: v.x + (Math.random() - 0.5) * 22, y: v.y - 4,
                         vx: (Math.random() - 0.5) * 0.8, vy: -0.9, life: 18, maxLife: 18,
                         color: '#d8e4f0', r: 3 });
      }
      if (v.t <= 0) { v.state = HZ_ACTIVE; v.t = 34; }
      continue;
    }
    if (v.state === HZ_ACTIVE) {
      const box = { x: v.x - 30, y: v.y - 150, w: 60, h: 152 };
      for (const p of ps) {
        if (!hazardCanHit(p) || v.hit.indexOf(p.idx) >= 0) continue;
        if (!rectHitsPlayer(box, p)) continue;
        v.hit.push(p.idx);
        stageStrike(p, { dmg: 3, base: 13, scale: 0.05, ang: 90 }, 0);
        burst(p.x, p.y, '#e8f2ff', 12);
      }
      for (let k = 0; k < 3; k++) {
        particles.push({ type: 'flame', x: v.x + (Math.random() - 0.5) * 30, y: v.y - 6,
                         vx: (Math.random() - 0.5) * 1.4, vy: -5 - Math.random() * 3,
                         life: 26, maxLife: 26, color: '#eef4ff', r: 5 });
      }
      if (v.t <= 0) { v.state = HZ_COOLDOWN; v.t = 200; }
      continue;
    }
    if (v.t <= 0) { v.state = HZ_STANDBY; v.t = HZ.ventIdle + Math.floor(Math.random() * HZ.ventVary); }
  }
}
function mcDrawBg(st, c) {
  // Plate first, then the three things that have to move: the reactor ring behind the
  // gantry, the surface of the lava, and the light the lava throws back up into the room.
  if (stageArt['magma_core']) {
    drawBackdrop('magma_core', c, MC_ART.dy);
    mcArtRing(st, c);
    mcArtLava(st, c);
    return;
  }
  const g = c.createLinearGradient(0, 0, 0, H);
  g.addColorStop(0, '#140a0e'); g.addColorStop(0.42, '#2e1418');
  g.addColorStop(0.74, '#5e2416'); g.addColorStop(1, '#b8400c');
  c.fillStyle = g; c.fillRect(0, 0, W, H);
  // cavern walls
  c.fillStyle = '#1c1014';
  for (let i = 0; i < 12; i++) {
    const bw = 70 + (i * 43) % 90, bh = 130 + (i * 71) % 200;
    c.fillRect(i * 112 - 20, 0, bw, bh);
  }
  c.fillStyle = '#241418';
  for (let i = 0; i < 9; i++) {
    const x = i * 150 + 30, hgt = 90 + (i * 57) % 130;
    c.beginPath(); c.moveTo(x, 0); c.lineTo(x + 34, 0); c.lineTo(x + 17, hgt); c.closePath(); c.fill();
  }
  // the reactor core: a slotted ring turning behind the gantry
  c.save();
  c.translate(640, 250);
  const cg = c.createRadialGradient(0, 0, 12, 0, 0, 130);
  cg.addColorStop(0, 'rgba(255,220,140,0.95)'); cg.addColorStop(0.45, 'rgba(255,130,40,0.55)');
  cg.addColorStop(1, 'rgba(255,90,20,0)');
  c.fillStyle = cg; c.beginPath(); c.arc(0, 0, 130, 0, 7); c.fill();
  c.rotate(st.coreSpin);
  c.strokeStyle = '#6a4038'; c.lineWidth = 11;
  c.beginPath(); c.arc(0, 0, 80, 0, 7); c.stroke();
  c.fillStyle = '#2a1a1a';
  for (let i = 0; i < 8; i++) {
    const a = i * Math.PI / 4;
    c.fillRect(Math.cos(a) * 80 - 7, Math.sin(a) * 80 - 7, 14, 14);
  }
  c.restore();
  // hanging industry
  c.fillStyle = '#2a1e20';
  for (const px of [230, 420, 860, 1050]) {
    c.fillRect(px - 8, 0, 16, 150 + (px % 60));
    c.fillRect(px - 34, 140 + (px % 60), 68, 26);
  }
  // the lava lake
  mcDrawLava(st, c);
  // shelf and catwalk substructure
  c.fillStyle = '#241a1c';
  c.fillRect(300, MC_SHELF_Y + 12, 680, 70);
  c.fillRect(60, 442, 260, 24); c.fillRect(960, 442, 260, 24);
  c.fillStyle = '#3a2a28';
  for (let x = 90; x < 300; x += 52) c.fillRect(x, 466, 8, 84);
  for (let x = 990; x < 1200; x += 52) c.fillRect(x, 466, 8, 84);
  // vent grates on the catwalks
  for (const v of st.vents) {
    c.fillStyle = '#4a3630'; c.fillRect(v.x - 26, v.y - 4, 52, 8);
    c.fillStyle = '#120c0e';
    for (let i = 0; i < 5; i++) c.fillRect(v.x - 22 + i * 10, v.y - 2, 5, 5);
  }
}
function mcDrawLava(st, c) {
  const lvl = MC_LAVA_Y - (st.surge ? st.surge.level : 0);
  const g = c.createLinearGradient(0, lvl - 30, 0, H);
  g.addColorStop(0, '#ffd070'); g.addColorStop(0.22, '#ff8020');
  g.addColorStop(0.6, '#d8380c'); g.addColorStop(1, '#7a1a06');
  c.fillStyle = g;
  c.beginPath();
  c.moveTo(0, lvl + Math.sin(st.lavaWave) * 5);
  for (let x = 0; x <= W; x += 40) {
    c.lineTo(x, lvl + Math.sin(st.lavaWave + x * 0.012) * 6 + Math.sin(st.lavaWave * 1.7 + x * 0.03) * 3);
  }
  c.lineTo(W, H); c.lineTo(0, H); c.closePath(); c.fill();
  // crust cracks
  c.strokeStyle = 'rgba(60,16,8,0.55)'; c.lineWidth = 3;
  for (let i = 0; i < 6; i++) {
    const y = lvl + 26 + i * 22;
    c.beginPath();
    c.moveTo(0, y);
    for (let x = 0; x <= W; x += 80) c.lineTo(x, y + Math.sin(st.lavaWave * 0.6 + x * 0.02 + i) * 7);
    c.stroke();
  }
  // glow cast up onto the room
  const up = c.createLinearGradient(0, lvl, 0, lvl - 220);
  up.addColorStop(0, 'rgba(255,130,40,0.42)'); up.addColorStop(1, 'rgba(255,130,40,0)');
  c.fillStyle = up; c.fillRect(0, lvl - 220, W, 220);
}
// The painted reactor ring, lit: a breathing core glow and a bright arc chasing round the
// rim, so the ring reads as spinning without redrawing it.
function mcArtRing(st, c) {
  const R = MC_RING;
  c.save();
  const pulse = 0.55 + Math.abs(Math.sin(st.tick * 0.03)) * 0.45;
  const g = c.createRadialGradient(R.x, R.y, 10, R.x, R.y, R.r * 1.7);
  g.addColorStop(0, 'rgba(255,236,170,' + (0.30 * pulse).toFixed(3) + ')');
  g.addColorStop(0.42, 'rgba(255,150,50,' + (0.22 * pulse).toFixed(3) + ')');
  g.addColorStop(1, 'rgba(255,110,20,0)');
  c.fillStyle = g; c.beginPath(); c.arc(R.x, R.y, R.r * 1.7, 0, 7); c.fill();
  // chasing arc on the rim
  c.globalAlpha = 0.55;
  c.strokeStyle = '#fff2c0'; c.lineWidth = 13;
  c.lineCap = 'round';
  const a0 = st.coreSpin * 2.2;
  for (let k = 0; k < 3; k++) {
    c.globalAlpha = 0.5 - k * 0.14;
    c.beginPath();
    c.arc(R.x, R.y, R.r - 8, a0 + k * 2.1, a0 + k * 2.1 + 0.5);
    c.stroke();
  }
  c.lineCap = 'butt';
  c.restore();
  c.globalAlpha = 1;
}
// The lava: the plate paints a static surface, this animates it. Bright bands roll across
// it, the crust seam shimmers, and during a surge the whole level climbs over the shelf.
function mcArtLava(st, c) {
  const lvl = MC_LAVA_Y - (st.surge ? st.surge.level : 0);
  c.save();
  // rolling brightness on the pool
  c.globalAlpha = 0.32;
  for (let i = 0; i < 5; i++) {
    const y = lvl + 16 + i * 20;
    if (y > H) break;
    c.fillStyle = i % 2 ? '#ffd070' : '#ff9030';
    c.beginPath();
    c.moveTo(0, y);
    for (let x = 0; x <= W; x += 40) {
      c.lineTo(x, y + Math.sin(st.lavaWave * 1.3 + x * 0.014 + i) * 5);
    }
    c.lineTo(W, y + 9); c.lineTo(0, y + 9); c.closePath(); c.fill();
  }
  // the hot seam right at the surface
  c.globalAlpha = 0.55 + Math.abs(Math.sin(st.lavaWave * 2)) * 0.25;
  c.fillStyle = '#fff0b0';
  c.beginPath();
  c.moveTo(0, lvl);
  for (let x = 0; x <= W; x += 30) c.lineTo(x, lvl + Math.sin(st.lavaWave + x * 0.02) * 5);
  c.lineTo(W, lvl + 6); c.lineTo(0, lvl + 6); c.closePath(); c.fill();
  c.restore();
  // uplight thrown onto the room, brighter as the level climbs
  const boost = st.surge ? Math.min(1, st.surge.level / 120) : 0;
  const up = c.createLinearGradient(0, lvl, 0, lvl - 260);
  up.addColorStop(0, 'rgba(255,130,40,' + (0.30 + boost * 0.36).toFixed(3) + ')');
  up.addColorStop(1, 'rgba(255,130,40,0)');
  c.fillStyle = up; c.fillRect(0, lvl - 260, W, 260);
  c.globalAlpha = 1;
}
function mcDrawFg(st, c) {
  // embers drift in front of everything
  c.save();
  for (const e of st.embers) {
    c.globalAlpha = Math.min(0.85, e.life / 90);
    c.fillStyle = e.r > 2 ? '#ffd070' : '#ff8030';
    c.fillRect(e.x, e.y, e.r, e.r);
  }
  c.restore();
  // ember-fall ceiling marks
  const F = st.fall;
  if (F.state === HZ_WARNING || F.state === HZ_ACTIVE) {
    c.save();
    for (const mx of F.marks) {
      const pulse = F.state === HZ_WARNING ? (F.t % 16 < 9 ? 0.75 : 0.3) : 0.35;
      c.globalAlpha = pulse;
      c.strokeStyle = '#ff5020'; c.lineWidth = 3;
      c.beginPath(); c.arc(mx, MC_SHELF_Y - 6, 26, 0, 7); c.stroke();
      c.beginPath(); c.moveTo(mx - 34, MC_SHELF_Y - 6); c.lineTo(mx + 34, MC_SHELF_Y - 6); c.stroke();
      c.globalAlpha = pulse * 0.35;
      c.fillStyle = '#ff5020'; c.fillRect(mx - 22, 0, 44, MC_SHELF_Y - 30);
    }
    c.restore();
  }
  for (const rk of (F.rocks || [])) {
    c.save(); c.translate(rk.x, rk.y);
    c.fillStyle = '#3a1a12'; c.beginPath(); c.arc(0, 0, rk.r, 0, 7); c.fill();
    c.fillStyle = '#ff7020'; c.beginPath(); c.arc(-3, -3, rk.r * 0.55, 0, 7); c.fill();
    c.fillStyle = '#ffd070'; c.beginPath(); c.arc(-4, -4, rk.r * 0.25, 0, 7); c.fill();
    c.restore();
  }
  // surge warning wash
  const S = st.surge;
  if (S.state === HZ_WARNING) {
    c.globalAlpha = 0.10 + (S.t % 20 < 10 ? 0.08 : 0);
    c.fillStyle = '#ff4010'; c.fillRect(0, 0, W, H); c.globalAlpha = 1;
    c.save(); c.globalAlpha = 0.6; c.fillStyle = '#ffb060';
    c.font = 'bold 15px Courier New'; c.textAlign = 'center';
    c.fillText('▲ MAGMA SURGE ▲', 640, 150);
    c.restore();
  }
  const v = c.createRadialGradient(640, 400, 240, 640, 400, 780);
  v.addColorStop(0, 'rgba(0,0,0,0)'); v.addColorStop(1, 'rgba(20,4,0,0.26)');
  c.fillStyle = v; c.fillRect(0, 0, W, H);
}

// ============================================================
// SKY ARENA -- the neutral stage, remade to sit alongside the Super Sentai World set.
// A tournament platform hung in daylight over a cloud sea. No hazards: the whole point of
// this stage is that nothing happens to you that you did not cause.
// ============================================================
// dy registers the painted deck onto the collision main at y=560. That pushes the arena's
// underside past the bottom of the canvas, which is fine -- it reads as the stage
// continuing below the screen, and the thruster glow still spills up from the edge.
const SA_ART = { dy: 170 };
const SA_THRUSTERS = [[390, 690], [640, 700], [890, 690]];
const SA_BANDS = [
  { y: 300, h: 34, sp: 0.06, col: '#cfe4f7', a: 0.40, n: 5, r: 130 },
  { y: 380, h: 44, sp: 0.16, col: '#b8d6ef', a: 0.52, n: 5, r: 150 },
  { y: 468, h: 52, sp: 0.34, col: '#93bade', a: 0.58, n: 4, r: 170 },
  { y: 646, h: 62, sp: 0.70, col: '#6f9cc8', a: 0.62, n: 4, r: 190 },
];
function saInit(st) {
  st.scroll = SA_BANDS.map(() => 0);
  st.puffs = SA_BANDS.map(L => {
    const out = [];
    for (let i = 0; i < L.n; i++) out.push({ x: (i / L.n) * 1700 + (i * 53) % 90, w: L.r * (0.75 + (i % 3) * 0.3) });
    return out;
  });
  st.bob = 0; st.motes = [];
  for (let i = 0; i < 26; i++) {
    st.motes.push({ x: Math.random() * W, y: Math.random() * H,
                    vy: -0.18 - Math.random() * 0.32, vx: 0.12 + Math.random() * 0.3,
                    r: 1 + (i % 3) });
  }
  st.zord = null; st.zordT = 420;
  st.birds = []; st.birdT = 200;
}
function saUpdate(st) {
  for (let i = 0; i < SA_BANDS.length; i++) st.scroll[i] = (st.scroll[i] + SA_BANDS[i].sp) % 1700;
  st.bob = Math.sin(st.tick * 0.006) * 3.5;                 // the arena hangs, so it drifts
  for (const m of st.motes) {
    m.x += m.vx; m.y += m.vy;
    if (m.y < -10) { m.y = H + 10; m.x = Math.random() * W; }
    if (m.x > W + 10) m.x = -10;
  }
  // a zord crosses the far sky now and then -- the only large event on the stage
  if (!st.zord && --st.zordT <= 0) {
    const left = Math.random() < 0.5;
    st.zord = { x: left ? -180 : W + 180, y: 150 + Math.random() * 90, vx: (left ? 1 : -1) * 1.1 };
  }
  if (st.zord) {
    st.zord.x += st.zord.vx;
    if (st.zord.x < -260 || st.zord.x > W + 260) { st.zord = null; st.zordT = 900 + Math.floor(Math.random() * 700); }
  }
  if (--st.birdT <= 0) {
    const left = Math.random() < 0.5;
    st.birds.push({ x: left ? -30 : W + 30, y: 200 + Math.random() * 180,
                    vx: (left ? 1 : -1) * (1.1 + Math.random()), ph: Math.random() * 6 });
    st.birdT = 260 + Math.floor(Math.random() * 320);
  }
  for (let i = st.birds.length - 1; i >= 0; i--) {
    const b = st.birds[i]; b.x += b.vx; b.y += Math.sin(st.tick * 0.05 + b.ph) * 0.3;
    if (b.x < -60 || b.x > W + 60) st.birds.splice(i, 1);
  }
}
function saDrawBg(st, c) {
  // With the plate up, the arena, its banners and its thrusters are all painted -- so the
  // layers here light the painted thrusters, add the two floats the plate does not have in
  // the right place, and let the whole thing drift on the bob.
  if (stageArt['arena']) {
    drawBackdrop('arena', c, SA_ART.dy, st.bob);
    c.save(); c.translate(0, st.bob);
    saArtThrusters(st, c);
    saArtFloats(st, c);
    c.restore();
    return;
  }
  const g = c.createLinearGradient(0, 0, 0, H);
  g.addColorStop(0, '#1d5fae'); g.addColorStop(0.36, '#4e9ad8');
  g.addColorStop(0.66, '#a8d4ee'); g.addColorStop(1, '#dcecf7');
  c.fillStyle = g; c.fillRect(0, 0, W, H);
  // high sun and its bloom
  c.save();
  const sn = c.createRadialGradient(232, 130, 12, 232, 130, 300);
  sn.addColorStop(0, 'rgba(255,252,225,0.95)'); sn.addColorStop(0.3, 'rgba(255,244,190,0.35)');
  sn.addColorStop(1, 'rgba(255,240,180,0)');
  c.fillStyle = sn; c.fillRect(0, 0, 560, 440);
  c.fillStyle = 'rgba(255,253,238,0.95)';
  c.beginPath(); c.arc(232, 130, 40, 0, 7); c.fill();
  c.restore();
  // distant peaks poking through the cloud sea
  c.fillStyle = 'rgba(126,158,196,0.55)';
  for (let i = 0; i < 7; i++) {
    const px = 90 + i * 190 - (st.scroll[0] * 0.5 % 190), pw = 130 + (i * 47) % 90, ph = 90 + (i * 63) % 110;
    c.beginPath(); c.moveTo(px, 500); c.lineTo(px + pw / 2, 500 - ph); c.lineTo(px + pw, 500); c.closePath(); c.fill();
  }
  if (st.zord) saDrawZord(st, c, st.zord.x, st.zord.y, st.zord.vx > 0 ? 1 : -1);
  // parallax cloud sea, back to front
  for (let i = 0; i < SA_BANDS.length; i++) {
    const L = SA_BANDS[i];
    c.save(); c.globalAlpha = L.a; c.fillStyle = L.col;
    for (const pf of st.puffs[i]) {
      for (let rep = -1; rep <= 1; rep++) {
        const x = ((pf.x - st.scroll[i]) % 1700 + 1700) % 1700 - 340 + rep * 1700;
        if (x < -420 || x > W + 420) continue;
        c.beginPath(); c.ellipse(x, L.y + L.h / 2, pf.w, L.h * 0.5, 0, 0, 7); c.fill();
        c.beginPath(); c.ellipse(x + pf.w * 0.55, L.y + L.h * 0.7, pf.w * 0.6, L.h * 0.34, 0, 0, 7); c.fill();
        c.beginPath(); c.ellipse(x - pf.w * 0.5, L.y + L.h * 0.72, pf.w * 0.5, L.h * 0.3, 0, 0, 7); c.fill();
      }
    }
    c.restore();
  }
  for (const b of st.birds) {
    c.save(); c.globalAlpha = 0.5; c.strokeStyle = '#2a3a52'; c.lineWidth = 2;
    const f = Math.sin(st.tick * 0.22 + b.ph) * 5;
    c.beginPath(); c.moveTo(b.x - 8, b.y + f); c.lineTo(b.x, b.y); c.lineTo(b.x + 8, b.y + f); c.stroke();
    c.restore();
  }
  saDrawStructure(st, c);
}
// The painted lift thrusters, breathing out of phase and throwing exhaust into the cloud.
function saArtThrusters(st, c) {
  c.save();
  for (let i = 0; i < SA_THRUSTERS.length; i++) {
    const [x, y] = SA_THRUSTERS[i];
    const a = 0.32 + Math.abs(Math.sin(st.tick * 0.05 + i * 1.7)) * 0.45;
    const g = c.createRadialGradient(x, y + 26, 5, x, y + 26, 88);
    g.addColorStop(0, 'rgba(150,240,255,' + a.toFixed(3) + ')');
    g.addColorStop(0.45, 'rgba(90,200,255,' + (a * 0.4).toFixed(3) + ')');
    g.addColorStop(1, 'rgba(70,180,255,0)');
    c.fillStyle = g; c.beginPath(); c.arc(x, y + 26, 88, 0, 7); c.fill();
    c.globalAlpha = a * 0.75; c.fillStyle = '#e6fbff';
    const len = 30 + Math.abs(Math.sin(st.tick * 0.21 + i)) * 20;
    c.fillRect(x - 5, y + 12, 10, len);
    c.globalAlpha = 1;
  }
  c.restore();
}
// The two side floats. The plate painted its pads at the frame edges at deck height, which
// would have made this a walk-off; those are patched out of the plate and the real ones are
// drawn here, at the collision boxes, in the plate's own stone-and-steel language.
function saArtFloats(st, c) {
  for (let i = 1; i < PLATFORMS.length; i++) {
    const F = PLATFORMS[i];
    const x = F.x, y = F.y, w = F.w;
    c.save();
    // slab
    c.fillStyle = '#cdbfa4'; c.fillRect(x, y, w, 9);
    c.fillStyle = '#a89880'; c.fillRect(x, y + 9, w, 8);
    c.fillStyle = '#8d7d68'; c.fillRect(x + 6, y + 17, w - 12, 9);
    // teal inlay strip, like the painted pads
    c.fillStyle = '#7fd8d0'; c.globalAlpha = 0.75;
    c.fillRect(x + 12, y + 11, w - 24, 3); c.globalAlpha = 1;
    // metal end caps
    c.fillStyle = '#6f6455'; c.fillRect(x - 3, y + 2, 8, 22); c.fillRect(x + w - 5, y + 2, 8, 22);
    // tapered underside
    c.fillStyle = '#7a6c58';
    c.beginPath();
    c.moveTo(x + 16, y + 26); c.lineTo(x + w - 16, y + 26);
    c.lineTo(x + w * 0.62, y + 48); c.lineTo(x + w * 0.38, y + 48);
    c.closePath(); c.fill();
    c.fillStyle = '#5d5245'; c.fillRect(x + w * 0.4, y + 46, w * 0.2, 7);
    // its own little thruster
    const a = 0.30 + Math.abs(Math.sin(st.tick * 0.06 + i * 2.2)) * 0.4;
    const g = c.createRadialGradient(x + w / 2, y + 66, 4, x + w / 2, y + 66, 46);
    g.addColorStop(0, 'rgba(150,240,255,' + a.toFixed(3) + ')');
    g.addColorStop(1, 'rgba(70,180,255,0)');
    c.fillStyle = g; c.beginPath(); c.arc(x + w / 2, y + 66, 46, 0, 7); c.fill();
    c.globalAlpha = a * 0.7; c.fillStyle = '#e6fbff';
    c.fillRect(x + w / 2 - 4, y + 52, 8, 16 + Math.abs(Math.sin(st.tick * 0.22 + i)) * 12);
    c.restore();
    c.globalAlpha = 1;
  }
}
// What the platforms are bolted to: a stone-and-steel arena block under the main stage with
// thrusters holding it up, banner masts at both ends, and a small pod under each float.
function saDrawStructure(st, c) {
  c.save();
  c.translate(0, st.bob);
  const M = PLATFORMS[0];
  // main arena block
  c.fillStyle = '#7d8698'; c.fillRect(M.x - 26, M.y + 88, M.w + 52, 42);
  c.fillStyle = '#5c6474';
  c.beginPath();
  c.moveTo(M.x - 26, M.y + 130); c.lineTo(M.x + M.w + 26, M.y + 130);
  c.lineTo(M.x + M.w - 96, M.y + 206); c.lineTo(M.x + 96, M.y + 206);
  c.closePath(); c.fill();
  c.fillStyle = '#454d5c'; c.fillRect(M.x + 60, M.y + 196, M.w - 120, 26);
  // thrusters
  for (let i = 0; i < 4; i++) {
    const tx = M.x + 150 + i * 176;
    const a = 0.34 + Math.abs(Math.sin(st.tick * 0.05 + i * 1.3)) * 0.4;
    c.fillStyle = '#39424f'; c.fillRect(tx - 24, M.y + 206, 48, 16);
    const gr = c.createRadialGradient(tx, M.y + 232, 5, tx, M.y + 232, 78);
    gr.addColorStop(0, 'rgba(140,215,255,' + a.toFixed(3) + ')');
    gr.addColorStop(1, 'rgba(80,170,255,0)');
    c.fillStyle = gr; c.beginPath(); c.arc(tx, M.y + 232, 78, 0, 7); c.fill();
  }
  // banner masts at the arena ends
  for (const bx of [M.x + 18, M.x + M.w - 18]) {
    c.fillStyle = '#8a94a4'; c.fillRect(bx - 4, M.y - 168, 8, 168);
    c.fillStyle = '#f0c020'; c.beginPath(); c.arc(bx, M.y - 172, 6, 0, 7); c.fill();
    c.fillStyle = '#c62828';
    for (let i = 0; i < 10; i++) {
      const wv = Math.sin(st.tick * 0.07 + i * 0.45) * 5;
      c.fillRect(bx + 3, M.y - 158 + i * 11 + wv * 0.2, 46 + wv, 11);
    }
    cbDrawCrest(c, bx + 26 + Math.sin(st.tick * 0.07 + 3) * 3, M.y - 104, 15);
  }
  // small pods under each float
  for (let i = 1; i < PLATFORMS.length; i++) {
    const F = PLATFORMS[i];
    c.fillStyle = '#5c6474'; c.fillRect(F.x + 10, F.y + 14, F.w - 20, 20);
    c.fillStyle = '#454d5c'; c.fillRect(F.x + 34, F.y + 34, F.w - 68, 12);
    const a = 0.3 + Math.abs(Math.sin(st.tick * 0.06 + i * 2)) * 0.35;
    const gr = c.createRadialGradient(F.x + F.w / 2, F.y + 52, 4, F.x + F.w / 2, F.y + 52, 48);
    gr.addColorStop(0, 'rgba(140,215,255,' + a.toFixed(3) + ')');
    gr.addColorStop(1, 'rgba(80,170,255,0)');
    c.fillStyle = gr; c.beginPath(); c.arc(F.x + F.w / 2, F.y + 52, 48, 0, 7); c.fill();
  }
  // the crest inlaid in the arena floor
  c.globalAlpha = 0.22;
  cbDrawCrest(c, M.x + M.w / 2, M.y + 54, 30);
  c.globalAlpha = 1;
  c.restore();
}
function saDrawZord(st, c, x, y, dir) {
  c.save(); c.translate(x, y); c.scale(dir, 1); c.globalAlpha = 0.42;
  c.fillStyle = '#5a6474'; c.fillRect(-70, -14, 140, 30);
  c.fillStyle = '#c62828'; c.fillRect(-70, -14, 140, 8);
  c.fillStyle = '#4a5464';
  c.beginPath(); c.moveTo(70, -14); c.lineTo(104, 2); c.lineTo(70, 16); c.closePath(); c.fill();
  c.beginPath(); c.moveTo(-24, -14); c.lineTo(-52, -44); c.lineTo(-6, -14); c.closePath(); c.fill();
  c.fillStyle = '#7fd8ff'; c.fillRect(-64, 16, 26, 7); c.fillRect(10, 16, 26, 7);
  c.restore(); c.globalAlpha = 1;
}
function saDrawFg(st, c) {
  c.save();
  c.fillStyle = 'rgba(255,255,255,0.5)';
  for (const m of st.motes) { c.globalAlpha = 0.16 + (m.r % 3) * 0.1; c.fillRect(m.x, m.y, m.r, m.r); }
  c.restore();
  const v = c.createRadialGradient(640, 380, 280, 640, 380, 800);
  v.addColorStop(0, 'rgba(0,0,0,0)'); v.addColorStop(1, 'rgba(20,40,70,0.24)');
  c.fillStyle = v; c.fillRect(0, 0, W, H);
}

// ============================================================
// ANALYSIS LAB -- the measuring stage. Everything here is deliberately low contrast in the
// middle band, because drawLabMarkings() and drawFrameData() have to stay readable on top
// of it. The motion lives at the edges and on the back wall, never across the runway.
// ============================================================
const AL_ART = { dy: 10 };
// The six painted monitors, three each side of the crest, and the ceiling strip lights.
const AL_SCREENS = [[168, 152, 92, 78], [266, 152, 92, 78], [364, 152, 92, 78],
                    [822, 152, 92, 78], [920, 152, 92, 78], [1018, 152, 92, 78]];
const AL_STRIPS = [[104, 30], [396, 30], [654, 30], [800, 30], [1064, 30],
                   [228, 100], [536, 100], [744, 100], [956, 100]];
function alInit(st) {
  st.scan = 0; st.frameTick = 0;
  st.trace = new Array(64).fill(0);
  st.bars = new Array(16).fill(0);
  st.rings = [];
  st.wire = 0;
}
function alUpdate(st) {
  st.scan = (st.scan + 2.2) % (W + 340);
  st.wire += 0.011;
  if (st.tick % 6 === 0) {
    st.frameTick++;
    // oscilloscope trace: shift left, push a new sample
    st.trace.shift();
    st.trace.push(Math.sin(st.tick * 0.09) * 0.55 + Math.sin(st.tick * 0.031) * 0.3
                  + (Math.random() - 0.5) * 0.18);
    for (let i = 0; i < st.bars.length; i++) {
      const t = (st.frameTick + i * 3) % 24;
      st.bars[i] = 0.2 + (t / 24) * 0.8;
    }
  }
  // calibration rings pulse out of the floor centre on a slow beat
  if (st.tick % 150 === 0) st.rings.push({ r: 10, a: 0.5 });
  for (let i = st.rings.length - 1; i >= 0; i--) {
    const rg = st.rings[i]; rg.r += 2.4; rg.a -= 0.005;
    if (rg.a <= 0) st.rings.splice(i, 1);
  }
}
function alDrawBg(st, c) {
  // The plate already paints the monitors, the racks and the crest, so the procedural
  // screens must NOT be drawn over them -- these layers animate what is painted instead.
  if (stageArt['lab']) {
    drawBackdrop('lab', c, AL_ART.dy);
    alArtScreens(st, c);
    alArtLights(st, c);
    return;
  }
  const g = c.createLinearGradient(0, 0, 0, H);
  g.addColorStop(0, '#0f1922'); g.addColorStop(0.5, '#16232e'); g.addColorStop(1, '#0b1319');
  c.fillStyle = g; c.fillRect(0, 0, W, H);
  // ceiling trusses and strip lights
  c.fillStyle = '#1b2a36'; c.fillRect(0, 0, W, 46);
  for (let x = 40; x < W; x += 168) {
    c.fillStyle = '#0a1219'; c.fillRect(x, 46, 108, 11);
    c.fillStyle = '#bfe4ff'; c.globalAlpha = 0.72; c.fillRect(x + 6, 48, 96, 6); c.globalAlpha = 1;
  }
  // back wall panelling, kept dim across the middle so the range grid reads over it
  c.fillStyle = '#16232e';
  for (let x = 0; x < W; x += 132) {
    c.fillRect(x + 6, 70, 120, 470);
    c.fillStyle = '#1d2f3d'; c.fillRect(x + 6, 70, 120, 8); c.fillStyle = '#16232e';
  }
  // equipment racks down both sides, where they cannot fight the grid
  for (const rx of [24, W - 148]) {
    c.fillStyle = '#1e2f3c'; c.fillRect(rx, 150, 124, 380);
    c.fillStyle = '#0d161d'; c.fillRect(rx + 10, 162, 104, 92);
    for (let i = 0; i < 18; i++) {
      const on = (st.frameTick + i * 5) % 11 < 5;
      c.fillStyle = on ? '#4fd0ff' : '#1b3a4a';
      c.fillRect(rx + 14 + (i % 6) * 17, 268 + ((i / 6) | 0) * 15, 11, 7);
    }
    c.fillStyle = '#243c4c'; c.fillRect(rx + 10, 330, 104, 190);
    c.fillStyle = '#4fd0ff'; c.globalAlpha = 0.5;
    for (let i = 0; i < 5; i++) c.fillRect(rx + 18, 344 + i * 18, 40 + ((st.frameTick + i * 7) % 50), 8);
    c.globalAlpha = 1;
  }
  // The range grid and the height ladder have to read over this, and cyan-on-steel is a
  // weaker contrast than cyan-on-near-black was. So the band the grid actually occupies is
  // deliberately the darkest part of the room. Drawn before the screens so the diagnostics
  // above it stay bright; measured at 22.6 peak vs the old background's 21.0.
  c.fillStyle = 'rgba(4,10,15,0.52)';
  c.fillRect(0, 248, W, PLATFORMS[0].y - 248);
  alDrawScreens(st, c);
  cbDrawCrest(c, W / 2, 108, 26);
}
// Animate the six painted monitors in place. Each gets a different job so the wall reads as
// a bank of instruments rather than six copies of one effect: a rolling scan, a live trace
// redrawn over the painted one, and a bar bank that reticks on the 6-frame mainframe beat.
function alArtScreens(st, c) {
  c.save();
  for (let i = 0; i < AL_SCREENS.length; i++) {
    const [x, y, w, h] = AL_SCREENS[i];
    const kind = i % 3;
    if (kind === 0) {
      // waveform: draw a live trace across the painted scope
      c.strokeStyle = '#8ff0e0'; c.lineWidth = 2; c.globalAlpha = 0.85;
      c.beginPath();
      for (let k = 0; k < 24; k++) {
        const t = st.trace[(k + i * 5) % st.trace.length];
        const px = x + 6 + (k / 23) * (w - 12), py = y + h * 0.42 - t * h * 0.26;
        if (k) c.lineTo(px, py); else c.moveTo(px, py);
      }
      c.stroke();
    } else if (kind === 1) {
      // scrolling readout rows
      c.globalAlpha = 0.55; c.fillStyle = '#7fe0ff';
      for (let k = 0; k < 5; k++) {
        const rw = 14 + ((st.frameTick * 3 + k * 19 + i * 7) % (w - 26));
        c.fillRect(x + 8, y + 14 + k * 12, rw, 5);
      }
    } else {
      // bar bank
      c.globalAlpha = 0.8;
      for (let k = 0; k < 7; k++) {
        const bh = 6 + ((st.frameTick * 2 + k * 11 + i * 5) % (h - 22));
        c.fillStyle = bh > h * 0.6 ? '#ffd040' : '#6fe0ff';
        c.fillRect(x + 8 + k * 11, y + h - 10 - bh, 7, bh);
      }
    }
    // a scan line rolling down every screen, and the CRT flicker
    c.globalAlpha = 0.22;
    c.fillStyle = '#cfefff';
    c.fillRect(x + 3, y + ((st.tick * 1.5 + i * 23) % (h - 6)) + 3, w - 6, 2);
    c.globalAlpha = 0.05 + (((st.frameTick + i) % 17 === 0) ? 0.12 : 0);
    c.fillRect(x + 3, y + 3, w - 6, h - 6);
  }
  c.restore();
  c.globalAlpha = 1;
}
// The ceiling strips buzz: mostly steady, with the occasional bad tube stuttering.
function alArtLights(st, c) {
  c.save();
  for (let i = 0; i < AL_STRIPS.length; i++) {
    const [x, y] = AL_STRIPS[i];
    const bad = i === 3 || i === 6;
    const on = bad ? ((st.tick + i * 13) % 90 > 12) : true;
    const a = (on ? 0.16 : 0.02) + Math.abs(Math.sin(st.tick * 0.02 + i)) * 0.05;
    const g = c.createRadialGradient(x + 56, y + 6, 4, x + 56, y + 6, 120);
    g.addColorStop(0, 'rgba(190,235,255,' + a.toFixed(3) + ')');
    g.addColorStop(1, 'rgba(150,210,255,0)');
    c.fillStyle = g; c.beginPath(); c.arc(x + 56, y + 6, 120, 0, 7); c.fill();
    if (!on) { c.globalAlpha = 0.35; c.fillStyle = '#0e1a24'; c.fillRect(x, y - 2, 112, 12); c.globalAlpha = 1; }
  }
  c.restore();
}
// The back-wall diagnostics: a live trace, a bar bank, and a slowly turning wireframe. All
// of it sits above the play area so it never competes with the frame-data readout.
function alDrawScreens(st, c) {
  // oscilloscope
  const ox = 210, oy = 168, ow = 300, oh = 116;
  c.fillStyle = 'rgba(8,22,32,0.9)'; c.fillRect(ox, oy, ow, oh);
  c.strokeStyle = '#2d5a72'; c.lineWidth = 2; c.strokeRect(ox, oy, ow, oh);
  c.strokeStyle = 'rgba(80,200,255,0.16)'; c.lineWidth = 1;
  for (let i = 1; i < 4; i++) { c.beginPath(); c.moveTo(ox, oy + i * oh / 4); c.lineTo(ox + ow, oy + i * oh / 4); c.stroke(); }
  c.strokeStyle = '#5ce8b0'; c.lineWidth = 2;
  c.beginPath();
  for (let i = 0; i < st.trace.length; i++) {
    const x = ox + (i / (st.trace.length - 1)) * ow, y = oy + oh / 2 - st.trace[i] * oh * 0.4;
    if (i) c.lineTo(x, y); else c.moveTo(x, y);
  }
  c.stroke();
  // bar bank
  const bx = 770, by = 168, bw = 300, bh = 116;
  c.fillStyle = 'rgba(8,22,32,0.9)'; c.fillRect(bx, by, bw, bh);
  c.strokeStyle = '#2d5a72'; c.lineWidth = 2; c.strokeRect(bx, by, bw, bh);
  for (let i = 0; i < st.bars.length; i++) {
    const h = st.bars[i] * (bh - 20);
    c.fillStyle = st.bars[i] > 0.8 ? '#ffd040' : '#4fd0ff';
    c.globalAlpha = 0.85;
    c.fillRect(bx + 10 + i * 18, by + bh - 10 - h, 12, h);
  }
  c.globalAlpha = 1;
  // wireframe fighter turning between the two screens
  c.save();
  c.translate(640, 226);
  c.scale(Math.cos(st.wire) * 0.4 + 0.7, 1);
  c.strokeStyle = '#8fe0ff'; c.lineWidth = 2; c.globalAlpha = 0.75;
  c.strokeRect(-22, -48, 44, 48);
  c.strokeRect(-12, -70, 24, 20);
  c.strokeRect(-36, -46, 13, 38); c.strokeRect(23, -46, 13, 38);
  c.strokeRect(-19, 0, 15, 42); c.strokeRect(4, 0, 15, 42);
  c.globalAlpha = 0.3;
  for (let i = 0; i < 4; i++) {
    const yy = -70 + ((st.tick * 1.6 + i * 34) % 120);
    c.beginPath(); c.moveTo(-40, yy); c.lineTo(40, yy); c.stroke();
  }
  c.restore(); c.globalAlpha = 1;
}
function alDrawFg(st, c) {
  const F = PLATFORMS[0];
  // calibration rings pulsing out of the centre of the runway
  c.save();
  for (const rg of st.rings) {
    c.globalAlpha = Math.max(0, rg.a);
    c.strokeStyle = '#4fd0ff'; c.lineWidth = 2;
    c.beginPath(); c.ellipse(F.x + F.w / 2, F.y + 4, rg.r, rg.r * 0.22, 0, 0, 7); c.stroke();
  }
  c.restore();
  // the scanner bar sweeping the hall
  const sx = st.scan - 170;
  if (sx > -60 && sx < W + 60) {
    c.save();
    const g = c.createLinearGradient(sx - 34, 0, sx + 34, 0);
    g.addColorStop(0, 'rgba(80,200,255,0)'); g.addColorStop(0.5, 'rgba(120,225,255,0.16)');
    g.addColorStop(1, 'rgba(80,200,255,0)');
    c.fillStyle = g; c.fillRect(sx - 34, 60, 68, F.y - 60);
    c.globalAlpha = 0.5; c.fillStyle = '#8fe4ff'; c.fillRect(sx - 1, 60, 2, F.y - 60);
    c.restore();
  }
  c.globalAlpha = 1;
  const v = c.createRadialGradient(640, 360, 300, 640, 360, 800);
  v.addColorStop(0, 'rgba(0,0,0,0)'); v.addColorStop(1, 'rgba(2,10,16,0.34)');
  c.fillStyle = v; c.fillRect(0, 0, W, H);
}

// ---------------- RENDER: SCENES ----------------
function drawBG() {
  const g = ctx.createLinearGradient(0, 0, 0, H);
  g.addColorStop(0, '#2a0a18'); g.addColorStop(0.6, '#180410'); g.addColorStop(1, '#0a020a');
  ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  ctx.globalAlpha = 0.05; ctx.fillStyle = '#ff2040';
  for (let y = 0; y < H; y += 64) for (let x = (y / 64 % 2) * 64; x < W; x += 128) ctx.fillRect(x, y, 64, 64);
  ctx.globalAlpha = 1;
  ctx.fillStyle = '#12040e';
  for (let i = 0; i < 16; i++) {
    const bw = 60 + (i * 37) % 70, bh = 90 + (i * 53) % 160;
    ctx.fillRect(i * 84 - 20, H - 60 - bh, bw, bh);
  }
}
function drawStage() {
  if (STAGES[stageId].lab) drawLabMarkings();
  if (stageDef().drawBg) { drawStagePlatforms(); return; }   // the new stages dress their own ledges
  for (const pl of PLATFORMS) {
    ctx.fillStyle = pl.solid ? '#3a1020' : '#55182e';
    ctx.fillRect(pl.x, pl.y, pl.w, pl.solid ? 90 : 12);
    ctx.fillStyle = '#ff3050';
    ctx.fillRect(pl.x, pl.y, pl.w, 4);
    ctx.shadowColor = '#ff3050'; ctx.shadowBlur = 10;
    ctx.fillRect(pl.x, pl.y, pl.w, 2);
    ctx.shadowBlur = 0;
  }
}
// The ANALYSIS LAB: a measured runway. Vertical gridlines every 50px, range ticks
// on the floor, and a height ladder up the left wall -- read your spacing at a glance.
function drawLabMarkings() {
  const st = PLATFORMS[0];
  ctx.save();
  // Opaque on purpose: the per-line globalAlpha below is the real opacity. Carrying a
  // second alpha in the colour multiplied with it and rendered every gridline at ~3.6%,
  // which is why the major/minor distinction the loop computes was invisible.
  ctx.strokeStyle = '#50c8ff'; ctx.lineWidth = 1;
  ctx.font = '10px Courier New'; ctx.textAlign = 'center';
  const cx = st.x + st.w / 2;
  for (let gx = cx; gx <= st.x + st.w; gx += 50) {
    for (const x of (gx === cx ? [gx] : [gx, cx * 2 - gx])) {
      if (x < st.x || x > st.x + st.w) continue;
      const major = Math.round(Math.abs(x - cx)) % 100 === 0;
      ctx.globalAlpha = major ? 0.28 : 0.13;
      ctx.beginPath(); ctx.moveTo(x, st.y - 300); ctx.lineTo(x, st.y); ctx.stroke();
      if (major && x !== cx) {
        ctx.globalAlpha = 0.5; ctx.fillStyle = '#50c8ff';
        ctx.fillText(String(Math.round(Math.abs(x - cx))), x, st.y + 26);
      }
    }
  }
  // centre line
  ctx.globalAlpha = 0.4; ctx.strokeStyle = '#ffd040';
  ctx.beginPath(); ctx.moveTo(cx, st.y - 320); ctx.lineTo(cx, st.y); ctx.stroke();
  // height ladder
  ctx.textAlign = 'left'; ctx.fillStyle = '#50c8ff';
  for (let hy = 50; hy <= 300; hy += 50) {
    ctx.globalAlpha = 0.22;
    ctx.strokeStyle = '#50c8ff';                 // same double-alpha as the gridlines had
    ctx.beginPath(); ctx.moveTo(st.x, st.y - hy); ctx.lineTo(st.x + 14, st.y - hy); ctx.stroke();
    ctx.globalAlpha = 0.5;
    ctx.fillText(String(hy), st.x + 18, st.y - hy + 3);
  }
  ctx.restore();
  ctx.globalAlpha = 1;
}
// ---------------- HUD ----------------
// Two layouts ship. 'zones' (the default) gives each fighter a wider panel cut into
// three banded rows -- identity, damage + signature mechanic, cooldowns -- with a rule
// between each, so nothing shares pixels with anything else. 'classic' is the original
// compact 240x88 stack, kept because it takes the least room. Switch it in MATCH SETUP.
const HUD_STYLES = ['zones', 'classic'];
let hudStyle = 'zones';
try { const s = localStorage.getItem('ss_hudStyle'); if (HUD_STYLES.indexOf(s) >= 0) hudStyle = s; } catch (e) {}
function setHudStyle(s) { hudStyle = s; try { localStorage.setItem('ss_hudStyle', s); } catch (e) {} }

// Courier New is monospace at ~0.6em a glyph, so a character count is an exact width
// budget -- and it avoids measureText, which the headless test canvas doesn't implement.
function fitText(s, size, maxw) {
  const max = Math.max(1, Math.floor(maxw / (size * 0.6)));
  return s.length <= max ? s : s.slice(0, Math.max(1, max - 1)) + '…';
}

// Draw an fx sprite letterboxed into a box. Every icon below is a sprite the engine
// already throws in-match -- the dino heads, the four kanji, the numbered gear badges,
// the clock, the garage cars, the V-Lancer, Don's gear, ShiShi's meteor -- so the HUD
// reads off the same art as the moves. Falls back to a dot while a sheet is decoding.
function drawFxIcon(name, bx, by, bw, bh, col) {
  const img = name && fxSprites[name];
  if (!img || !img.width) {
    ctx.fillStyle = col || '#555';
    ctx.beginPath(); ctx.arc(bx + bw / 2, by + bh / 2, Math.min(bw, bh) * 0.26, 0, 7); ctx.fill();
    return;
  }
  const s = Math.min(bw / img.width, bh / img.height);
  const w = img.width * s, h = img.height * s;
  ctx.drawImage(img, bx + (bw - w) / 2, by + (bh - h) / 2, w, h);
}

// Every signature mechanic collapses to one shape, so the panel draws a single layout
// instead of a fourteen-branch if-chain that used to write over its own text:
//   icon  -- fx sprite name (icons where the state is a thing you can picture)
//   label -- what the mechanic is right now
//   sub   -- the number or the prompt (text where the state is a word)
//   meter -- 0..1 when the mechanic is a gauge, null when it isn't
//   ready -- draws a tinted plate behind the icon: this is spendable NOW
function mechHUD(p) {
  const m = p.mech;
  switch (p.c.mech) {
    case 'install': {
      const t = installTier(p);
      return { icon: t > 0 ? 'drill' + Math.min(4, t) : 'drill', label: 'DATA INSTALL',
               sub: 'Lv' + t, col: t > 0 ? '#40ff80' : '#6e8a78', meter: m.meter / 100,
               mcol: t >= 4 ? '#40ff80' : '#2aa860', ready: t >= 4 };
    }
    case 'chrono':
      if (m.active > 0) return { icon: 'clock', label: 'CHRONO', sub: Math.ceil(m.active / 60) + 's left', col: CHRONO_HOT, ready: true };
      if (m.cool > 0)   return { icon: 'clock', label: 'CHRONO', sub: 'cooldown ' + Math.ceil(m.cool / 60) + 's', col: '#5a6470' };
      return { icon: 'clock', label: 'CHRONO', sub: 'SH+C ready', col: '#e8f4ff', ready: true };
    case 'judgement':
      if (m.active > 0) return { icon: 'judge', label: 'JUDGEMENT', sub: Math.ceil(m.active / 60) + 's left', col: '#40c8ff', ready: true };
      if (m.cool > 0)   return { icon: 'judge', label: 'JUDGEMENT', sub: 'cooldown ' + Math.ceil(m.cool / 60) + 's', col: '#5a6470' };
      return { icon: 'judge', label: 'JUDGEMENT',
               sub: m.meter >= 100 ? 'SH+C ready' : Math.floor(m.meter) + '%',
               col: m.meter >= 100 ? '#40c8ff' : '#6e808c', meter: m.meter / 100,
               mcol: m.meter >= 100 ? '#40c8ff' : '#2a80a8', ready: m.meter >= 100 };
    case 'gear': {
      const col = ['#9a9aa4', '#ff8020', '#60a0ff', '#ff3040'][m.gear - 1] || '#9a9aa4';
      return { icon: 'gearb' + m.gear, label: 'GEAR ' + m.gear,
               sub: m.lock > 0 ? 'locked in' : 'SH+C shift', col, ready: m.gear >= 3 };
    }
    case 'beast':
      return { icon: m.meter >= BEAST_BURST ? 'pack' : 'howl',
               label: m.meter >= BEAST_BURST ? 'WOLF PACK' : 'BEAST DRIVE',
               sub: Math.floor(m.meter) + '%',
               col: m.meter >= BEAST_BURST ? '#d8a0ff' : m.meter >= BEAST_COST ? '#b060ff' : '#7a6a8a',
               meter: m.meter / 100, mcol: m.meter >= BEAST_BURST ? '#d8a0ff' : '#8a40d0',
               ready: m.meter >= BEAST_BURST };
    case 'courage':
      return { icon: m.meter >= COURAGE_PHOENIX ? 'mrspell1205' : 'mrspell07',
               label: m.meter >= COURAGE_PHOENIX ? 'PHOENIX MODE' : 'COURAGE',
               sub: Math.floor(m.meter) + '%',
               col: m.meter >= COURAGE_PHOENIX ? '#ffcc40' : m.meter >= COURAGE_SIDE ? '#ff8020' : '#8a5a40',
               meter: m.meter / 100, mcol: m.meter >= COURAGE_PHOENIX ? '#ffcc40' : '#ff8020',
               ready: m.meter >= COURAGE_PHOENIX };
    case 'adventurer': {
      const toolIcon = { javelin: 'brtool_javelin', blade: 'brtool_blade' }[m.tool];
      const armored = m.acceltector > 0;
      // chest pips ride along in 'sub' -- the generic HUD shape only has one text line
      return { icon: armored ? 'brtool_accel' : toolIcon,
               label: armored ? 'ACCELTECTOR' : (m.tool === 'blade' ? 'SURVI-BLADE' : 'JAVELIN'),
               sub: Math.floor(m.endurance) + '% ' + '\u25cf'.repeat(m.cache) + '\u25cb'.repeat(ADV_CACHE_MAX - m.cache),
               col: armored ? '#ffd700' : m.endurance >= ADV_ACCEL_THRESH ? '#ff9900' : '#8a6a40',
               meter: m.endurance / 100, mcol: armored ? '#ffd700' : '#ff9900',
               ready: m.cache > 0 };
    }
    // IMAGINATION. The icon is the loaded Ressha key, so the colour he is wearing reads
    // without parsing text; `sub` carries the five slots as pips the same way the Lesson
    // Plan and the Ranger Key wheel do, with the live one filled.
    case 'imagination': {
      const k = toqColour(p);
      const pips = TOQ_COLOURS.map((_, i) => (i === (m.colourIdx || 0) ? '●' : '○')).join('');
      const ready = m.imagination >= TOQ_HYPER_NEED;
      if (m.demorphed)
        return { icon: 'toqchanger', label: 'DEMORPHED',
                 sub: m.imagination >= TOQ_PUNCH_COST ? 'Z = IMAGINATION PUNCH'
                                                      : Math.floor(m.imagination) + '%',
                 col: '#8a8a94', meter: m.imagination / 100, mcol: '#c8c8d2',
                 ready: m.imagination >= TOQ_PUNCH_COST };
      if (m.hyperTimer > 0)
        return { icon: 'toqdial', label: 'HYPER ToQ 1GOU',
                 sub: Math.ceil(m.hyperTimer / 60) + 's · ' + pips,
                 col: '#ffd700', meter: m.hyperTimer / TOQ_HYPER_DUR, mcol: '#ffd700', ready: true };
      return { icon: k.icon, label: k.name,
               sub: pips + '  ' + Math.floor(m.imagination) + '%' + (ready ? '  Z+X' : ''),
               col: ready ? '#ffd700' : k.col,
               meter: m.imagination / 100, mcol: k.col, ready, track: true };
    }
    // BEAST SOUL. The icon is the active configuration's medal, so what he is currently
    // built as reads without parsing text; `sub` carries that configuration's five Gao
    // Jewels as pips, filled one per 20 points of Beast Soul, which is the readout the
    // wiring guide draws.
    case 'poweranimal': {
      const g = gaoStance(p);
      const pips = g.jewels.map((_, i) => (m.soul >= (i + 1) * 20 ? '\u25cf' : '\u25cb')).join('');
      const ready = m.soul >= GAO_AWAKEN_NEED;
      if (m.awakenTimer > 0)
        return { icon: 'gaoemblem', label: 'BEAST AWAKENING',
                 sub: Math.ceil(m.awakenTimer / 60) + 's \u00b7 ' + g.name,
                 col: '#ffd700', meter: m.awakenTimer / GAO_AWAKEN_DUR, mcol: '#ffd700',
                 ready: true };
      return { icon: g.icon, label: g.name,
               sub: pips + '  ' + Math.floor(m.soul) + '%' + (ready ? '  Z+X' : ''),
               col: ready ? '#ffd700' : g.col,
               meter: m.soul / 100, mcol: g.col, ready };
    }
    // KIKAINOID GEAR. The icon is the slotted gear's medal seated in the Zenkai Buckle,
    // so what he is wearing reads without parsing text; `sub` carries the five sockets as
    // pips the same way the Ressha wheel and the Ranger Keys do, with the live one
    // filled, and the meter is the plain 0-100 Super ZenKaiju bar the guide asks for.
    // DINO GUTS. The bar is the gauge and the pips are the sheet's own six-segment Dino
    // Guts Gauge decal, so what the HUD shows is what the art draws. While Abare Mode is
    // up the same bar becomes the countdown -- there is no second thing to watch, and a
    // gauge that kept filling would be a lie, since abaGuts() refuses to charge it then.
    case 'dinoguts': {
      const s = abaStance(p);
      if ((m.abaIdx || 0) === 1)
        return { icon: s.icon, label: 'ABARE MODE',
                 sub: Math.ceil((m.abaTimer || 0) / 60) + 's · spiked run',
                 col: '#ff6018', meter: (m.abaTimer || 0) / ABA_ABARE_DUR,
                 mcol: '#ff6018', ready: true };
      const g = m.guts || 0;
      const pips = [0, 1, 2, 3, 4, 5].map(i => (g >= (i + 1) * (100 / 6) ? '●' : '○')).join('');
      const braced = m.abaBraceT > 0;
      // While he is braced the tail of `sub` becomes the hold he has left, so the five
      // seconds are something you can watch rather than something you have to count.
      const left = Math.max(0, (m.abaHoldCap || 0) - (m.holdT || 0));
      return { icon: s.icon, label: braced ? 'BRACE CHARGE' : 'DINO GUTS',
               sub: pips + '  ' + Math.floor(g) + '%' +
                    (braced ? '  hold ' + (left / 60).toFixed(1) + 's'
                            : g >= ABA_GUTS_NEED ? '  ABARE' : ''),
               col: braced ? '#ffd070' : g >= ABA_GUTS_NEED ? '#ff6018' : s.col,
               meter: g / 100, mcol: g >= ABA_GUTS_NEED ? '#ff6018' : s.col,
               ready: g >= ABA_GUTS_NEED };
    }
    case 'dinosoul': {
      const s = kohSoul(p);
      const icon = 'kohsoul' + s.id;
      // Max Form reads as its own state: the bar becomes the install timer running out
      // rather than a gauge filling, exactly as Super Zenkaizer's does above.
      if (m.knightT > 0)
        return { icon: 'kohknight', label: 'MAX RYUSOULRED',
                 sub: Math.ceil(m.knightT / 60) + 's · super armour',
                 col: '#ffd700', meter: m.knightT / KOH_KNIGHT_DUR,
                 mcol: '#ffd700', ready: true };
      const k = m.knight || 0;
      const pips = KOH_SOULS.map((_, i) => (i === (m.kohIdx || 0) ? '●' : '○')).join('');
      const braced = p.secchanT > 0 && p.secchanKind === 'kohkata';
      return { icon: braced ? 'kohkata' : icon,
               label: braced ? 'KATASOUL SHIELD' : s.name,
               sub: pips + '  ' + Math.floor(k) + '%' + (k >= 100 ? '  R-SHIFT+SHIELD' : ''),
               col: braced ? '#d8dce8' : k >= 100 ? '#ffd700' : s.col,
               meter: k / 100, mcol: k >= 100 ? '#ffd700' : s.col,
               ready: k >= 100 };
    }
    case 'kikai_gear': {
      const g = zenGear(p);
      const pips = ZEN_GEARS.map((_, i) => (i === (m.gearIdx || 0) ? '●' : '○')).join('');
      const ready = m.zenkaiju >= ZEN_SUPER_NEED;
      if (m.superTimer > 0)
        return { icon: 'zenbucklelit', label: 'SUPER ZENKAIZER',
                 sub: Math.ceil(m.superTimer / 60) + 's · ' + pips,
                 col: '#40ff70', meter: m.superTimer / ZEN_SUPER_DUR, mcol: '#40ff70',
                 ready: true, buckle: true };
      return { icon: g.icon, label: g.name,
               sub: pips + '  ' + Math.floor(m.zenkaiju) + '%' + (ready ? '  SH+C / Z+X' : ''),
               col: ready ? '#40ff70' : g.col,
               meter: m.zenkaiju / 100, mcol: ready ? '#40ff70' : g.col, ready, buckle: true };
    }
    case 'kanji': {
      const K = kanjiOf(p);
      // before he has written one, the mojikara brush is the honest icon -- and the
      // plate stays off, because 'ready' would be a lie with no kanji to spend on
      return { icon: K ? K.fx : 'shfire', label: K ? K.name : 'NO KANJI',
               sub: Math.floor(m.meter) + '%', col: K ? K.col : '#8a8a94',
               meter: m.meter / 100, mcol: K ? K.col : '#5a5a66', ready: !!K && m.meter >= 50 };
    }
    case 'ninja': {
      const st = m.stocks || 0;
      return { icon: 'huball', label: 'NINJA STOCKS',
               sub: '●'.repeat(st) + '○'.repeat(Math.max(0, 3 - st)),
               col: st >= 2 ? '#ff6040' : '#a06054', ready: st >= 2 };
    }
    case 'soul': {
      const s = p.c.souls[m.soulIdx || 0];
      return { icon: s.head, label: s.name,
               sub: m.cool <= 0 ? 'SH+C swap' : 'swap ' + Math.ceil(m.cool / 60) + 's',
               col: s.col, ready: m.cool <= 0 };
    }
    case 'subject': {
      // the active subject up top, the Lesson Plan as five pips underneath -- one per
      // sibling, lit once they have taught. The pips ride in `sub` the same way the
      // Ninja Stocks and the Treasure Cache do, so this needs no new HUD primitive.
      const s = p.c.subjects[m.subIdx || 0];
      const pips = p.c.subjects.map(x => (m.taught & x.bit) ? '●' : '○').join('');
      const n = popcount(m.taught);
      return { icon: s.icon, label: s.name,
               sub: pips + (n >= 5 ? '  FIVEMAN' : ''),
               col: n >= 5 ? '#ffcc40' : s.col,
               meter: n / 5, mcol: n >= 5 ? '#ffcc40' : s.col,
               ready: m.cool <= 0 };
    }
    // RANGER KEYS: the loaded key up top, the wheel as five pips underneath -- filled
    // for live, hollow for burned, and a half pip for one that is most of the way back.
    // Same `sub` string trick the Lesson Plan and the Ninja Stocks use, so this needs no
    // new HUD primitive; the Grand Power count rides on the end of it.
    case 'key': {
      const k = p.c.keys[m.keyIdx || 0];
      const pips = p.c.keys.map((x, i) => {
        if (m.keys & (1 << i)) return '●';
        return (m.recharge[i] || 0) < KEY_RECHARGE * 0.35 ? '◐' : '○';
      }).join('');
      const live = liveKeyCount(p);
      const armed = grandArmed(p);
      const grand = Math.min(m.grand || 0, GRAND_NEED);
      return { icon: k.icon, label: armed ? 'GALLEON BUSTER' : k.name,
               sub: pips + '  ' + (armed ? 'STANDBY' : 'GP ' + grand + '/' + GRAND_NEED)
                    + (live <= NERVE_LIVE ? '  NERVE' : ''),
               col: armed ? '#ffd040' : k.col,
               meter: grand / GRAND_NEED, mcol: armed ? '#ffd040' : k.col,
               ready: armed || (m.cool <= 0 && live > 1) };
    }
    case 'garage': {
      const car = CAR_DEFS[GARAGE[m.next]];
      if (m.cool > 0) return { icon: car.sprite, label: 'GARAGE', sub: 'ready in ' + Math.ceil(m.cool / 60) + 's', col: '#8a7a4a' };
      return { icon: car.sprite, label: 'NEXT ' + car.name, sub: 'SH+C call', col: '#ffd040', ready: true };
    }
    case 'hunt':
      if (m.surge > 0) return { icon: 'wildform', label: 'WILD FORM', sub: Math.ceil(m.surge / 60) + 's left', col: '#ffd040', ready: true };
      if (m.prey >= 0) return { icon: 'preymark', label: 'PREY MARKED', sub: CHARS[players[m.prey].charId].name, col: '#ffd040', ready: true };
      if (m.cool > 0)  return { icon: 'wolf', label: 'PREDATOR MARK', sub: 'ready in ' + Math.ceil(m.cool / 60) + 's', col: '#6a6a74' };
      return { icon: 'wolf', label: 'PREDATOR MARK', sub: 'SH+C ready', col: '#e8e8f0', ready: true };
    case 'tether':
      if (m.cool > 0) return { icon: 'lancer', label: 'LIFELINE', sub: 'ready in ' + Math.ceil(m.cool / 60) + 's', col: '#5a6470' };
      return { icon: 'lancer', label: 'LIFELINE', sub: 'SH+C ready', col: '#e8e8f0', ready: true };
    case 'lucky': {
      // whole stars (0-4), NO progress bar -- just pips that fill as stars are banked.
      // Super (All-Star) costs 3; a star also enhances the next special.
      const stars = m.stars || 0;
      return { icon: 'starmeteor', label: 'LUCKY STAR',
               sub: '★'.repeat(stars) + '☆'.repeat(Math.max(0, LUCKY_MAX_STARS - stars)),
               col: stars >= 3 ? '#ffd700' : '#a88c30', meter: null,
               mcol: stars >= 3 ? '#ffd700' : '#c8a020', ready: stars >= 1 };
    }
    case 'kaitou':
    case 'keisatsu': {
      const kai = p.c.mech === 'kaitou';
      const sl = m.slots || 0, full = sl >= BOOST_MAX;
      const win = m.win > 0;
      return { icon: full ? (kai ? 'lupmark' : 'patbadge') : (kai ? 'lupchanger' : 'patchanger'),
               label: win ? (kai ? 'KAITOU INSIGHT' : 'DETECTIVE SCAN')
                          : (kai ? 'KAITOU BOOST' : 'KEISATSU BOOST'),
               sub: win ? Math.ceil(m.win / 60) + 's read'
                        : '\u25cf'.repeat(sl) + '\u25cb'.repeat(BOOST_MAX - sl) +
                          (full ? '  \u25c0+X' : ''),
               col: win ? '#40ff90' : full ? (kai ? '#ff40a0' : '#ffd040') : '#7a7a86',
               meter: (sl + (m.prog || 0) / (BOOST_TICK[p.c.mech] * BOOST_FILL)) / BOOST_MAX,
               mcol: kai ? '#ff40a0' : '#ffd040', ready: full };
    }
    case 'avataro': {
      const top = !!p.c.avataroTop;
      const full = m.meter >= 100;
      return { icon: top ? 'onishock' : 'robogear',
               label: full ? (top ? 'GATTAI READY' : 'CHANGE READY') : ('AVATARO Lv' + (top ? 2 : 1)),
               sub: Math.floor(m.meter) + '%',
               col: full ? (top ? '#ff5030' : '#ffd020') : '#8a7c50',
               meter: m.meter / 100, mcol: top ? '#ff5030' : '#ffd020', ready: full };
    }
  }
  return null;
}

// The special-cooldown row, shared by both layouts.
function gaugeDefs(p) {
  const gs = [[p.spCool, activeSpecialDef(p).cool, 'C', p.pal.fx],
              [p.spCool2, p.c.special2.cool, '▼+C', '#fff']];
  if (p.c.sspecial) gs.push([p.spCool3, p.c.sspecial.cool, '▶+C', '#ffd040']);
  if (p.c.side) {
    // Direction-kit and Subject-kit side specials are dispatched through spCool3.
    // RyusoulRed is the deliberate exception: its Soul Swap path owns spCoolS.
    const sideCd = p.c.souls ? p.spCoolS : p.spCool3;
    gs.push([sideCd, p.c.side.cool, '◀▶+C', '#ffd040']);
  }
  if (p.c.upspec)   gs.push([p.spCoolU, p.c.upspec.cool,   '▲+C', '#ff70b0']);
  return gs;
}

// The IMAGINATION GAUGE, drawn as a length of railway track: two rails, sleepers between
// them, and a rainbow that scrolls along the filled section the way the Rainbow Line runs.
// A flat bar could carry the number, but the track is the character -- and the scroll is
// what makes a full gauge read as "moving" rather than just "full".
function drawTrackMeter(x, y, w, h, v) {
  const f = Math.max(0, Math.min(1, v)) * w;
  ctx.save();
  ctx.fillStyle = '#1b1b22';
  ctx.fillRect(x, y, w, h);
  if (f > 0) {
    // the rainbow itself, panned by `frame` so it runs along the rails
    const g = ctx.createLinearGradient(x, y, x + w, y);
    const HUES = ['#e60012', '#ff8a00', '#fff100', '#009944', '#0068b7', '#e5007f'];
    const off = (frame % 120) / 120;
    for (let i = 0; i <= 12; i++) {
      const t = i / 12;
      g.addColorStop(t, HUES[Math.floor((i + off * 6) % HUES.length)]);
    }
    ctx.fillStyle = g;
    ctx.fillRect(x, y, f, h);
    // sleepers, only over the filled run
    ctx.fillStyle = 'rgba(20,16,10,0.55)';
    for (let sx = x + 2 - ((frame * 0.6) % 7); sx < x + f - 1; sx += 7) {
      if (sx >= x) ctx.fillRect(sx, y + 1, 2, h - 2);
    }
  }
  // the two rails, and a cap so the head of the train reads
  ctx.fillStyle = 'rgba(230,230,240,0.85)';
  ctx.fillRect(x, y, w, 1);
  ctx.fillRect(x, y + h - 1, w, 1);
  if (f > 1) { ctx.fillStyle = '#ffffff'; ctx.fillRect(x + f - 1.5, y, 1.5, h); }
  ctx.strokeStyle = 'rgba(255,255,255,0.22)'; ctx.lineWidth = 1;
  ctx.strokeRect(x + 0.5, y + 0.5, w - 1, h - 1);
  ctx.restore();
}
// The Zenkai Buckle socket the gear medal drops into. Drawn behind the icon: a dark
// well, two bezel rings in the gear's colour, and the buckle's V-notch across the base.
// The rings pulse only while a gear is actually slotted, so base form reads as empty.
function drawBuckleSocket(x, y, w, h, col, alpha) {
  const cx = x + w / 2, cy = y + h / 2, r = Math.min(w, h) / 2;
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.fillStyle = 'rgba(10,10,16,0.85)';
  ctx.beginPath(); ctx.arc(cx, cy, r, 0, 7); ctx.fill();
  ctx.strokeStyle = col; ctx.lineWidth = 1.5;
  ctx.globalAlpha = alpha * 0.85;
  ctx.beginPath(); ctx.arc(cx, cy, r - 0.75, 0, 7); ctx.stroke();
  ctx.globalAlpha = alpha * 0.45;
  ctx.lineWidth = 1;
  ctx.beginPath(); ctx.arc(cx, cy, r - 4, 0, 7); ctx.stroke();
  // the buckle's V, seated under the medal
  ctx.globalAlpha = alpha * 0.7;
  ctx.strokeStyle = '#c8c8d2'; ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(cx - r * 0.5, cy + r * 0.18);
  ctx.lineTo(cx, cy + r * 0.72);
  ctx.lineTo(cx + r * 0.5, cy + r * 0.18);
  ctx.stroke();
  ctx.restore();
  ctx.globalAlpha = alpha;
}
function drawHUD() { if (hudStyle === 'classic') drawHUDClassic(); else drawHUDZones(); }

// Three bands, fixed heights, each drawn inside its own rectangle. Because the bands
// come from constants rather than hand-picked offsets off H, adding a fighter can no
// longer land a mechanic readout on top of a cooldown label.
// Panel, identity band, middle band. The panel lost 26px when the cooldown row became
// chips: the old row needed a bar AND a caption stacked under it, the chip is one thing.
const HUD_PH = 78, HUD_IDH = 19, HUD_MIDH = 39;
// A leaning parallelogram rather than a rectangle. The lean is doing real work at four
// players: rectangles sitting shoulder to shoulder read as one continuous wall across the
// bottom of the screen, and a skewed edge separates them without needing a gap wide enough
// to notice. It is also the shape a fighting-game nameplate has worn since the arcade.
const HUD_SKEW = 18;
function hudPanelPath(x, y, w, h) {
  ctx.beginPath();
  ctx.moveTo(x + HUD_SKEW, y);
  ctx.lineTo(x + w, y);
  ctx.lineTo(x + w - HUD_SKEW, y + h);
  ctx.lineTo(x, y + h);
  ctx.closePath();
}
// A head-and-shoulders crop of the fighter's idle frame, scaled up and clipped to the
// cell. Deliberately not the whole figure shrunk to fit: at 44x36 a full body is a smudge,
// while a crop of the same pixels is recognisably a person -- which is the entire point of
// putting a portrait on a nameplate rather than a name.
function drawHudPortrait(p, x, y, w, h) {
  ctx.fillStyle = 'rgba(0,0,0,0.35)';
  ctx.fillRect(x, y, w, h);
  const at = atlases[p.charId];
  const frames = at && at.data.anims.idle;
  if (!frames || !frames.length) return;
  const fps = ((at.data.fps && at.data.fps.idle) || 10) * ANIM_SPEED;
  const f = frames[Math.floor(frame * fps / 60) % frames.length];
  const set = skinSheets[p.charId];
  const img = (set && p.skin >= 0 && set[p.skin + 1]) ? set[p.skin + 1] : at.img;
  if (!img) return;
  // scale so the figure's head fills the cell height, then anchor the crop at the top of
  // the sprite -- the head is at the top of every frame on every sheet
  const s = (h * 2.3) / f.h;
  ctx.save();
  ctx.beginPath(); ctx.rect(x, y, w, h); ctx.clip();
  ctx.drawImage(img, f.x, f.y, f.w, f.h,
                x + w / 2 - f.w * s / 2, y - h * 0.10, f.w * s, f.h * s);
  ctx.restore();
}

function drawHUDZones() {
  const n = players.length;
  const gap = 12;
  const pw = Math.round(Math.min(300, (W - 48) / n - gap));
  const total = n * pw + (n - 1) * gap;
  const x0 = Math.round((W - total) / 2);
  const py = H - HUD_PH - 18;
  for (const p of players) {
    const x = x0 + p.idx * (pw + gap);
    const dead = p.stocks <= 0;
    const ga = dead ? 0.35 : 1;
    ctx.globalAlpha = ga;
    const slot = slotColor(p.idx);

    // the panel is tinted toward the FIGHTER's colour and edged in the SLOT's: at four
    // players you need to answer both "who is this" and "which controller is that"
    hudPanelPath(x, py, pw, HUD_PH);
    ctx.fillStyle = 'rgba(6,6,10,0.80)';
    ctx.fill();
    hudPanelPath(x, py, pw, HUD_PH);
    ctx.fillStyle = hexA(p.pal.main, 0.12);
    ctx.fill();
    hudPanelPath(x, py, pw, HUD_PH);
    ctx.strokeStyle = slot; ctx.lineWidth = 2.5;
    ctx.stroke();

    // ---- band 1: who this is ----
    ctx.fillStyle = slot;
    ctx.fillRect(x + HUD_SKEW + 2, py + 2, 40, HUD_IDH - 4);
    ctx.fillStyle = '#000'; ctx.font = 'bold 11px Courier New'; ctx.textAlign = 'center';
    ctx.fillText(slotLabel(p.idx), x + HUD_SKEW + 22, py + 14);
    ctx.textAlign = 'left';
    for (let s = 0; s < p.stocks; s++) {
      ctx.fillStyle = p.pal.fx;
      ctx.beginPath(); ctx.arc(x + pw - 14 - s * 12, py + 10, 4, 0, 7); ctx.fill();
    }
    const nm = p.c.name.toUpperCase() + (p.skin >= 0 ? ' · ' + skinName(p.charId, p.skin) : '');
    ctx.fillStyle = '#e8e8ee'; ctx.font = 'bold 11px Courier New';
    ctx.fillText(fitText(nm, 11, pw - HUD_SKEW - 60 - p.stocks * 12), x + HUD_SKEW + 48, py + 14);
    ctx.strokeStyle = 'rgba(255,255,255,0.15)'; ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(x + 8, py + HUD_IDH + 0.5); ctx.lineTo(x + pw - 8, py + HUD_IDH + 0.5);
    ctx.stroke();

    // ---- band 2: portrait, damage, then the signature mechanic ----
    const my = py + HUD_IDH;
    drawHudPortrait(p, x + 10, my + 3, 40, 33);
    ctx.strokeStyle = hexA(p.pal.main, 0.55); ctx.lineWidth = 1;
    ctx.strokeRect(x + 9.5, my + 2.5, 41, 34);

    const pct = Math.round(p.dmg);
    const heat = Math.min(1, pct / 150);
    ctx.fillStyle = 'rgb(255,' + Math.round(255 - heat * 210) + ',' + Math.round(255 - heat * 235) + ')';
    ctx.font = 'bold 27px Courier New'; ctx.textAlign = 'right';
    ctx.fillText(pct + '%', x + 128, my + 29);
    ctx.textAlign = 'left';
    ctx.strokeStyle = 'rgba(255,255,255,0.15)'; ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(x + 134.5, my + 4); ctx.lineTo(x + 134.5, my + HUD_MIDH - 4); ctx.stroke();

    const mh = mechHUD(p);
    if (mh) {
      // the icon cell is wider than it is tall: the dino heads and the garage cars are
      // wide sprites, and squaring the cell threw away half their pixels
      const ix = x + 141, iy = my + 5, iw = 34, ih = 29;
      // THE ZENKAI BUCKLE. The gear medal sits in a socket rather than floating in the
      // cell -- two bezel rings and the buckle's own V-notch, drawn in the gear's colour
      // so an empty buckle (white) and a slotted one read apart at a glance.
      if (mh.buckle) drawBuckleSocket(ix, iy, iw, ih, mh.col, ga);
      if (mh.ready && mh.icon) {                       // a quiet plate so live reads at a glance
        ctx.globalAlpha = ga * 0.10;
        ctx.fillStyle = mh.col; ctx.fillRect(ix - 3, iy - 2, iw + 6, ih + 4);
        ctx.globalAlpha = ga * 0.40;
        ctx.strokeStyle = mh.col; ctx.lineWidth = 1;
        ctx.strokeRect(ix - 2.5, iy - 1.5, iw + 5, ih + 3);
        ctx.globalAlpha = ga;
      }
      drawFxIcon(mh.icon, ix, iy, iw, ih, mh.col);
      const tx = ix + iw + 6, tw = Math.max(20, x + pw - 20 - tx);
      ctx.fillStyle = mh.col; ctx.font = 'bold 10px Courier New';
      ctx.fillText(fitText(mh.label, 10, tw), tx, my + 14);
      if (mh.meter != null) {
        if (mh.track) drawTrackMeter(tx, my + 18, tw, 6, mh.meter);
        else {
          ctx.fillStyle = '#26262e'; ctx.fillRect(tx, my + 19, tw, 5);
          ctx.fillStyle = mh.mcol || mh.col;
          ctx.fillRect(tx, my + 19, Math.max(0, Math.min(1, mh.meter)) * tw, 5);
        }
        ctx.fillStyle = '#9a9aa4'; ctx.font = '9px Courier New';
        ctx.fillText(fitText(mh.sub, 9, tw), tx, my + 34);
      } else {
        ctx.fillStyle = '#9a9aa4'; ctx.font = '9px Courier New';
        ctx.fillText(fitText(mh.sub, 9, tw), tx, my + 28);
      }
    } else {
      ctx.fillStyle = '#4a4a54'; ctx.font = '10px Courier New';
      ctx.fillText('NO SIGNATURE', x + 141, my + 24);
    }

    // ---- band 3: shield, then the special cooldowns ----
    const gy = py + HUD_IDH + HUD_MIDH;
    const bx = x + 10, bw = pw - 26;
    // the shield is a hairline along the top of the band rather than a labelled bar: it
    // only ever needs to answer "how much is left", and the word SHIELD was costing 38px
    // of a row that had four other things to fit
    ctx.fillStyle = '#23232b'; ctx.fillRect(bx, gy + 1, bw, 3);
    ctx.fillStyle = p.stunT > 0 ? '#ff4040' : (p.shieldHP > 30 ? '#4fd0ff' : '#ffb040');
    ctx.fillRect(bx, gy + 1, Math.max(0, Math.min(1, p.shieldHP / CFG.shieldMax)) * bw, 3);

    // Named chips instead of four unlabelled bars. The old row put a 9px caption under a
    // 6px bar and at speed neither was readable; a chip that is simply lit or unlit, with
    // the input written inside it, answers "can I press this" without being read at all.
    const gs = gaugeDefs(p);
    const chw = Math.floor((bw - (gs.length - 1) * 4) / gs.length);
    ctx.textAlign = 'center';
    for (let gi = 0; gi < gs.length; gi++) {
      const cd = gs[gi][0], mx = gs[gi][1], lbl = gs[gi][2], col = gs[gi][3];
      const gx = bx + gi * (chw + 4);
      const v = 1 - Math.min(1, cd / Math.max(1, mx));
      const on = v >= 1;
      ctx.fillStyle = 'rgba(255,255,255,0.05)';
      ctx.fillRect(gx, gy + 7, chw, 12);
      ctx.fillStyle = on ? hexA(col, 0.34) : hexA(col, 0.16);
      ctx.fillRect(gx, gy + 7, chw * v, 12);           // the fill IS the cooldown clock
      ctx.strokeStyle = on ? col : 'rgba(255,255,255,0.10)'; ctx.lineWidth = 1;
      ctx.strokeRect(gx + 0.5, gy + 7.5, chw - 1, 11);
      ctx.fillStyle = on ? '#fff' : '#7a7a86'; ctx.font = 'bold 9px Courier New';
      ctx.fillText(fitText(lbl, 9, chw - 4), gx + chw / 2, gy + 16);
    }
    ctx.textAlign = 'left';
    ctx.globalAlpha = 1;
  }
  ctx.textAlign = 'left';
}

// The original compact panel, kept as an option for players who want the stage clear.
function drawHUDClassic() {
  const n = players.length;
  const pw = Math.min(240, (W - 80) / n - 16);
  const total = n * pw + (n - 1) * 16;
  const x0 = (W - total) / 2;
  for (const p of players) {
    const x = x0 + p.idx * (pw + 16);
    const dead = p.stocks <= 0;
    ctx.globalAlpha = dead ? 0.35 : 1;
    ctx.fillStyle = 'rgba(0,0,0,0.55)';
    ctx.fillRect(x, H - 104, pw, 88);
    ctx.strokeStyle = slotColor(p.idx); ctx.lineWidth = 3;
    ctx.strokeRect(x, H - 104, pw, 88);

    // slot tag
    ctx.fillStyle = slotColor(p.idx);
    ctx.fillRect(x, H - 104, 46, 20);
    ctx.fillStyle = '#000'; ctx.font = 'bold 13px Courier New'; ctx.textAlign = 'center';
    ctx.fillText(slotLabel(p.idx), x + 23, H - 90);

    // damage
    ctx.textAlign = 'left';
    const pct = Math.round(p.dmg);
    const heat = Math.min(1, pct / 150);
    ctx.fillStyle = `rgb(${255},${Math.round(255 - heat * 210)},${Math.round(255 - heat * 235)})`;
    ctx.font = 'bold 34px Courier New';
    ctx.fillText(pct + '%', x + 54, H - 78);

    ctx.fillStyle = '#ddd'; ctx.font = 'bold 11px Courier New';
    ctx.fillText(p.c.name, x + 8, H - 56);
    if (p.skin >= 0) {
      ctx.fillStyle = '#888'; ctx.font = '10px Courier New';
      ctx.fillText(skinName(p.charId, p.skin), x + 8, H - 44);
    }

    // stocks
    for (let s = 0; s < p.stocks; s++) {
      ctx.fillStyle = p.pal.fx;
      ctx.beginPath(); ctx.arc(x + pw - 14 - s * 15, H - 92, 5, 0, 7); ctx.fill();
    }
    // shield
    const bw = pw - 16;
    ctx.fillStyle = '#26262e';
    ctx.fillRect(x + 8, H - 36, bw, 5);
    ctx.fillStyle = p.stunT > 0 ? '#ff4040' : (p.shieldHP > 30 ? '#4fd0ff' : '#ffb040');
    ctx.fillRect(x + 8, H - 36, Math.max(0, p.shieldHP / CFG.shieldMax * bw), 5);
    // special gauges: C, ▼+C, and ▶+C when the fighter carries a side special
    const gs = [[p.spCool, activeSpecialDef(p).cool, 'C', p.pal.fx],
                [p.spCool2, p.c.special2.cool, '\u25bc+C', '#fff']];
    if (p.c.sspecial) gs.push([p.spCool3, p.c.sspecial.cool, '\u25b6+C', '#ffd040']);
    if (p.c.side)   gs.push([p.spCoolS, p.c.side.cool,   '\u25c0\u25b6+C', '#ffd040']);
    if (p.c.upspec) gs.push([p.spCoolU, p.c.upspec.cool, '\u25b2+C', '#ff70b0']);
    const gw = (bw - 6 * (gs.length - 1)) / gs.length;
    ctx.font = '9px Courier New';
    for (let gi = 0; gi < gs.length; gi++) {
      const [cd, mx, lbl, col] = gs[gi];
      const gx = x + 8 + gi * (gw + 6);
      const v = 1 - Math.min(1, cd / mx);
      ctx.fillStyle = '#26262e'; ctx.fillRect(gx, H - 27, gw, 5);
      ctx.fillStyle = v >= 1 ? col : '#5a5a66'; ctx.fillRect(gx, H - 27, gw * v, 5);
      ctx.fillStyle = '#777'; ctx.fillText(lbl, gx, H - 18);
    }

    // signature mechanic readout
    // Lifted 46px clear of the cooldown row. This block right-aligns onto the same
    // baseline the gauge captions start from on the left, so a long readout -- PREDATOR
    // MARK, GALLEON BUSTER, COOLDOWN 9s -- ran straight through them on a wide panel.
    // It now sits beside the damage number, where the space was empty anyway.
    if (p.c.mech) {
      const m = p.mech;
      // Every readout below is right-aligned to the panel edge and some of them are long
      // ('PREY: PEGASUS ShiShiRed', 'GALLEON BUSTER'). Bounded to the gap between the
      // damage number and that edge, they get an ellipsis instead of running over the
      // fighter's name -- which is precisely what they were doing before.
      const mechW = pw - 132;
      ctx.textAlign = 'right';
      ctx.font = 'bold 10px Courier New';
      if (p.c.mech === 'install') {
        const t = installTier(p);
        ctx.fillStyle = '#26262e'; ctx.fillRect(x + pw - 76, H - 68, 68, 4);
        ctx.fillStyle = t >= 4 ? '#40ff80' : '#2aa860';
        ctx.fillRect(x + pw - 76, H - 68, 68 * (m.meter / 100), 4);
        ctx.fillStyle = t > 0 ? '#40ff80' : '#666';
        ctx.fillText(fitText('INSTALL Lv' + t, 10, mechW), x + pw - 8, H - 72);
      } else if (p.c.mech === 'chrono') {
        if (m.active > 0) {
          ctx.fillStyle = CHRONO_HOT;          // running hot, same as his projectiles
          ctx.fillText(fitText('CHRONO ' + Math.ceil(m.active / 60) + 's', 10, mechW), x + pw - 8, H - 66);
        } else if (m.cool > 0) {
          ctx.fillStyle = '#555';
          ctx.fillText(fitText('COOLDOWN ' + Math.ceil(m.cool / 60) + 's', 10, mechW), x + pw - 8, H - 66);
        } else {
          ctx.fillStyle = '#fff';
          ctx.fillText(fitText('CHRONO READY', 10, mechW), x + pw - 8, H - 66);
        }
      } else if (p.c.mech === 'lucky') {
        const stars = m.stars || 0;
        ctx.fillStyle = stars >= 3 ? '#ffd700' : '#c8a020';
        ctx.fillText(fitText('\u2605'.repeat(stars) + '\u2606'.repeat(LUCKY_MAX_STARS - stars), 10, mechW), x + pw - 8, H - 66);
      } else if (p.c.mech === 'avataro') {
        const top = !!p.c.avataroTop;
        ctx.fillStyle = '#26262e'; ctx.fillRect(x + pw - 76, H - 68, 68, 4);
        ctx.fillStyle = top ? '#ff5030' : '#ffd020';
        ctx.fillRect(x + pw - 76, H - 68, 68 * (m.meter / 100), 4);
        ctx.fillStyle = m.meter >= 100 ? '#ffd020' : '#888';
        ctx.fillText(fitText(m.meter >= 100 ? (top ? 'GATTAI READY' : 'CHANGE READY') : ('AVATARO Lv' + (top ? 2 : 1)), 10, mechW), x + pw - 8, H - 72);
      } else if (p.c.mech === 'judgement') {
        if (m.active > 0) {
          ctx.fillStyle = '#40c8ff';
          ctx.fillText(fitText('JUDGEMENT ' + Math.ceil(m.active / 60) + 's', 10, mechW), x + pw - 8, H - 66);
        } else if (m.cool > 0) {
          ctx.fillStyle = '#555';
          ctx.fillText(fitText('COOLDOWN ' + Math.ceil(m.cool / 60) + 's', 10, mechW), x + pw - 8, H - 66);
        } else {
          ctx.fillStyle = '#26262e'; ctx.fillRect(x + pw - 76, H - 68, 68, 4);
          ctx.fillStyle = m.meter >= 100 ? '#40c8ff' : '#2a80a8';
          ctx.fillRect(x + pw - 76, H - 68, 68 * (m.meter / 100), 4);
          ctx.fillStyle = m.meter >= 100 ? '#40c8ff' : '#888';
          ctx.fillText(fitText(m.meter >= 100 ? 'JUDGEMENT READY' : 'JUDGE ' + Math.floor(m.meter) + '%', 10, mechW), x + pw - 8, H - 72);
        }
      } else if (p.c.mech === 'gear') {
        const col = ['#888', '#ff8020', '#60a0ff', '#ff3040'][m.gear - 1];
        ctx.fillStyle = col;
        ctx.fillText(fitText('GEAR ' + m.gear + (m.lock > 0 ? ' \u25cf' : ''), 10, mechW), x + pw - 8, H - 66);
      } else if (p.c.mech === 'beast') {
        ctx.fillStyle = '#26262e'; ctx.fillRect(x + pw - 76, H - 68, 68, 4);
        ctx.fillStyle = m.meter >= BEAST_BURST ? '#d8a0ff' : '#8a40d0';
        ctx.fillRect(x + pw - 76, H - 68, 68 * (m.meter / 100), 4);
        ctx.fillStyle = m.meter >= BEAST_BURST ? '#d8a0ff' : m.meter >= BEAST_COST ? '#b060ff' : '#666';
        ctx.fillText(fitText(m.meter >= BEAST_BURST ? 'PACK READY' : 'BEAST ' + Math.floor(m.meter) + '%', 10, mechW), x + pw - 8, H - 72);
      } else if (p.c.mech === 'kanji') {
        const K = kanjiOf(p);
        ctx.fillStyle = K ? K.col : '#888';
        ctx.fillText(fitText((K ? K.name : 'NO KANJI') + ' \u00b7 ' + Math.floor(m.meter) + '%', 10, mechW), x + pw - 8, H - 66);
      } else if (p.c.mech === 'ninja') {
        ctx.fillStyle = '#ff4040';
        ctx.fillText(fitText('STOCKS ' + '\u25cf'.repeat(m.stocks || 0) + '\u25cb'.repeat(3 - (m.stocks || 0)), 10, mechW), x + pw - 8, H - 66);
      } else if (p.c.mech === 'soul') {
        const s = p.c.souls[p.mech.soulIdx || 0];
        ctx.fillStyle = s.col;
        ctx.fillText(fitText('SOUL ' + s.name + (m.cool <= 0 ? ' \u00b7 SH+C' : ''), 10, mechW), x + pw - 8, H - 66);
      } else if (p.c.mech === 'garage') {
        if (m.cool > 0) { ctx.fillStyle = '#555'; ctx.fillText(fitText('GARAGE ' + Math.ceil(m.cool / 60) + 's', 10, mechW), x + pw - 8, H - 66); }
        else { ctx.fillStyle = '#ffd040'; ctx.fillText(fitText('NEXT: ' + CAR_DEFS[GARAGE[m.next]].name, 10, mechW), x + pw - 8, H - 66); }
      } else if (p.c.mech === 'hunt') {
        if (m.surge > 0) { ctx.fillStyle = '#ffd040'; ctx.fillText(fitText('WILD! ' + Math.ceil(m.surge / 60) + 's', 10, mechW), x + pw - 8, H - 66); }
        else if (m.prey >= 0) { ctx.fillStyle = '#ffd040'; ctx.fillText(fitText('PREY: ' + CHARS[players[m.prey].charId].name, 10, mechW), x + pw - 8, H - 66); }
        else if (m.cool > 0) { ctx.fillStyle = '#555'; ctx.fillText(fitText('MARK ' + Math.ceil(m.cool / 60) + 's', 10, mechW), x + pw - 8, H - 66); }
        else { ctx.fillStyle = '#fff'; ctx.fillText(fitText('MARK READY', 10, mechW), x + pw - 8, H - 66); }
      } else if (p.c.mech === 'tether') {
        if (m.cool > 0) {
          ctx.fillStyle = '#555';
          ctx.fillText(fitText('TETHER ' + Math.ceil(m.cool / 60) + 's', 10, mechW), x + pw - 8, H - 66);
        } else {
          ctx.fillStyle = '#fff';
          ctx.fillText(fitText('TETHER READY', 10, mechW), x + pw - 8, H - 66);
        }
      }
      ctx.textAlign = 'left';
    }
    ctx.globalAlpha = 1;
  }
  ctx.textAlign = 'left';
}
// GO-Red's rescue cable: a wire from his hand to whatever the V-Lancer caught,
// with the lance art from the EFFECT SPRITES panel riding the far end.
function drawTether(p) {
  if (p.c.mech !== 'tether' || !p.mech.line) return;
  const ln = p.mech.line;
  const mz = muzzle(p);
  const a = Math.max(0, Math.min(1, ln.t / 14));
  ctx.save();
  ctx.globalAlpha = 0.35 + 0.65 * a;
  ctx.strokeStyle = '#ececf0';
  ctx.lineWidth = 2;
  ctx.shadowColor = p.pal.fx;
  ctx.shadowBlur = 8;
  ctx.beginPath();
  ctx.moveTo(mz.x, mz.y);
  // a touch of sag so it reads as cable, not laser
  ctx.quadraticCurveTo((mz.x + ln.x) / 2, Math.max(mz.y, ln.y) + 10, ln.x, ln.y);
  ctx.stroke();
  const img = fxSprites['lancer'];
  if (img) {
    const s = 0.55;
    ctx.translate(ln.x, ln.y);
    ctx.scale(p.facing, 1);
    ctx.drawImage(img, -img.width * s / 2, -img.height * s / 2, img.width * s, img.height * s);
  }
  ctx.restore();
  ctx.globalAlpha = 1;
}
// Beast Drive's AURA OVERLAYS (geki sheet row 9), pulsing behind him per tier.
function drawKanjiUnder(p) {
  const K = kanjiOf(p);
  if (!K) return;
  const img = fxSprites[K.fx];
  if (!img) return;
  const s = 0.42 + Math.sin(frame * 0.06) * 0.03;
  ctx.save();
  ctx.globalAlpha = 0.5;
  ctx.drawImage(img, p.x - p.facing * 34 - img.width * s / 2, p.y - p.h * 0.9 - img.height * s / 2,
                img.width * s, img.height * s);
  ctx.restore();
  ctx.globalAlpha = 1;
}
function drawAuraUnder(p) {
  if (p.c.mech !== 'beast' || p.mech.tier <= 0) return;
  const img = fxSprites[['aura1', 'aura2', 'aura3'][Math.min(3, p.mech.tier) - 1]];
  if (!img) return;
  const s = (p.h * 1.35) / img.height * (1 + Math.sin(frame * 0.18) * 0.05);
  ctx.save();
  ctx.globalAlpha = [0.3, 0.42, 0.55][Math.min(3, p.mech.tier) - 1] + Math.sin(frame * 0.25) * 0.08;
  ctx.drawImage(img, p.x - img.width * s / 2, p.y + 4 - img.height * s, img.width * s, img.height * s);
  ctx.restore();
  ctx.globalAlpha = 1;
}
// Mechanic-state visuals from the sheets that ride ON the fighter: Install tier-up
// wireframes, the Chrono clock/expire overlays, Racer's hovering gear badge and his
// gear-4 speed-line art.
function drawMechAura(p) {
  if (!p.c.mech) return;
  const m = p.mech;
  if (m.flash) {
    const img = fxSprites[m.flash.sprite];
    if (img) {
      const a = Math.max(0, m.flash.t / (m.flash.total || 30));
      const s = (p.h * 1.5) / img.height * (1.25 - 0.25 * a);
      ctx.save();
      ctx.globalAlpha = a * 0.9;
      ctx.drawImage(img, p.x - img.width * s / 2, p.y - img.height * s, img.width * s, img.height * s);
      ctx.restore();
      ctx.globalAlpha = 1;
    }
  }
  if (p.c.mech === 'hunt' && m.prey >= 0) {
    const q = players[m.prey];
    if (q && q.stocks > 0 && q.respawnT === 0) {   // the mark is public: it hangs over the prey
      const img = fxSprites['preymark'];
      if (img) {
        const bob = Math.sin(frame * 0.15) * 3, ms = 0.38;
        const pulse = 0.75 + Math.sin(frame * 0.3) * 0.15;
        ctx.save();
        ctx.globalAlpha = pulse;
        ctx.drawImage(img, q.x - img.width * ms / 2, q.y - q.h - 34 + bob, img.width * ms, img.height * ms);
        ctx.restore();
        ctx.globalAlpha = 1;
      }
    }
  }
  if (p.c.mech === 'gear') {
    if (m.gear === 4 && Math.abs(p.vx) > 2) {      // SPEED-LINES key art trails him in 4th
      const img = fxSprites['glines'];
      if (img) {
        ctx.save();
        ctx.globalAlpha = 0.55;
        ctx.translate(p.x - p.facing * 34, p.y - p.h * 0.5);
        ctx.scale(p.facing, 1);
        ctx.drawImage(img, -img.width * 0.45, -img.height * 0.45, img.width * 0.9, img.height * 0.9);
        ctx.restore();
        ctx.globalAlpha = 1;
      }
    }
    if (m.gear > 1) {                              // the indicator badge hovers above his head
      const img = fxSprites['gearb' + m.gear];
      if (img) {
        const bob = Math.sin(frame * 0.12) * 2, s = 0.55;
        ctx.drawImage(img, p.x - img.width * s / 2, p.y - p.h - 32 + bob, img.width * s, img.height * s);
      }
    }
  }
}
// Signature recovery art (UP+C): the sheet's launch effect drawn under the fighter
// while the boost is live, then boot jets for glider characters on the way down.
function drawRecoveryFx(p) {
  const r = p.c.recovery;
  if (p.atk && p.atk.kind === 'recovery' && r.sprite) {
    const img = fxSprites[r.sprite];
    if (img) {
      const s = 1.3;
      ctx.save();
      ctx.globalAlpha = 0.9;
      ctx.translate(p.x, p.y + 6);
      ctx.scale(p.facing, 1);
      ctx.shadowColor = p.pal.fx;
      ctx.shadowBlur = 14;
      ctx.drawImage(img, -img.width * s / 2, -img.height * s * 0.25, img.width * s, img.height * s);
      ctx.restore();
      ctx.globalAlpha = 1;
    }
  }
  if (p.gliding && p.charId === 'gored') {
    const img = fxSprites['bracejet'];
    if (img) {
      const s = 0.45 + Math.sin(frame * 0.4) * 0.05;
      ctx.save();
      ctx.globalAlpha = 0.8;
      ctx.translate(p.x, p.y - 4);
      ctx.scale(p.facing, 1);
      ctx.drawImage(img, -img.width * s / 2, 0, img.width * s, img.height * s);
      ctx.restore();
      ctx.globalAlpha = 1;
    }
  }
}
function drawTrainingHint() {
  if (mode !== 'training') return;
  ctx.textAlign = 'center';
  ctx.fillStyle = 'rgba(255,255,255,0.55)';
  ctx.font = '11px Courier New';
  const d = players[1];
  ctx.fillText('TRAINING \u00b7 R RESET \u00b7 T DUMMY ' + (d && d.cpu ? 'AI: ON' : 'AI: OFF') +
               ' \u00b7 H BOXES ' + (showBoxes ? 'ON' : 'OFF') +
               ' \u00b7 P ' + (trainPause ? 'STEP (O)' : 'PAUSE') + ' \u00b7 ESC EXIT', W / 2, 20);
  if (STAGES[stageId].lab) drawFrameData();
}
// The LAB readout: what each fighter is doing, on which frame -- move analysis at 60fps.
function drawFrameData() {
  ctx.font = '11px Courier New';
  for (const p of players) {
    const x = p.idx === 0 ? 14 : W - 14;
    ctx.textAlign = p.idx === 0 ? 'left' : 'right';
    let line1 = p.anim + ' t' + p.animT;
    let line2 = '';
    if (p.atk) {
      const A = p.atk;
      line2 = A.kind + ' \u00b7 ' + A.phase.toUpperCase() + ' ' + A.t +
              (A.phase === 'ac' ? ' (f' + A.acFrame + ')' : '') +
              ' \u00b7 ' + A.def.st + '/' + A.def.ac + '/' + A.def.rc;
    } else if (p.ak) line2 = 'ALL KNIGHT t' + p.ak.t;
    else if (p.zip) line2 = 'BRACHIO ZIP';
    else if (p.hitstun > 0) line2 = 'HITSTUN ' + p.hitstun;
    else if (p.stunT > 0) line2 = 'STUN ' + p.stunT;
    ctx.fillStyle = SLOT_COLORS[p.idx];
    ctx.fillText('P' + (p.idx + 1) + ' ' + line1, x, 44);
    if (line2) { ctx.fillStyle = '#ffd040'; ctx.fillText(line2, x, 58); }
    ctx.fillStyle = '#8ad0ff';
    ctx.fillText('x' + Math.round(p.x) + ' y' + Math.round(p.y) + ' vx' + p.vx.toFixed(1) + ' vy' + p.vy.toFixed(1), x, 72);
  }
  // fighter-to-fighter range along the floor
  if (players.length >= 2) {
    ctx.textAlign = 'center';
    ctx.fillStyle = '#50c8ff';
    ctx.fillText('RANGE ' + Math.round(Math.abs(players[0].x - players[1].x)) + 'px', W / 2, 44);
  }
}
// H overlay: red = hitboxes live this frame, cyan = hurtboxes, grey = shields.
function drawBoxes() {
  if (!showBoxes) return;
  ctx.save();
  ctx.lineWidth = 2;
  for (const p of players) {
    if (p.stocks <= 0 || p.respawnT > 0) continue;
    const hb = hurtboxRect(p);
    ctx.strokeStyle = 'rgba(80,220,255,0.9)';
    ctx.strokeRect(hb.x, hb.y, hb.w, hb.h);
    if (p.atk && p.atk.phase === 'ac' && p.atk.def.box) {
      const HD = (p.atk.def.fin && p.atk.t <= 3) ? Object.assign({}, p.atk.def, p.atk.def.fin) : p.atk.def;
      const b = hitboxRect(p, HD);
      ctx.fillStyle = 'rgba(255,60,60,0.22)';
      ctx.fillRect(b.x, b.y, b.w, b.h);
      ctx.strokeStyle = 'rgba(255,60,60,0.95)';
      ctx.strokeRect(b.x, b.y, b.w, b.h);
    }
    if (p.ak && p.ak.t > AK_CHARGE) {
      ctx.strokeStyle = 'rgba(255,60,60,0.95)';
      ctx.strokeRect(p.x - 40, p.y - 70, 80, 80);
    }
  }
  for (const pr of projectiles) {
    ctx.strokeStyle = 'rgba(255,160,40,0.9)';
    ctx.strokeRect(pr.x - pr.w * 0.35, pr.y - pr.h * 0.35, pr.w * 0.7, pr.h * 0.7);
  }
  ctx.restore();
}
// Red Ressha Vault engines parked on the stage. They are in PLATFORMS, so they have to
// LOOK solid -- drawn on the deck line, blinking out over their last half second so
// nobody is standing on something that vanishes without warning.
function drawResshas() {
  const img = fxSprites.toqressha;
  for (const r of resshas) {
    const fade = r.t < 30 ? 0.35 + 0.65 * Math.abs(Math.sin(r.t * 0.45)) : 1;
    ctx.save();
    ctx.globalAlpha = fade;
    if (img) ctx.drawImage(img, r.x, r.y + r.h - r.drawH, r.drawW, r.drawH);
    else { ctx.fillStyle = '#e60012'; ctx.fillRect(r.x, r.y - 22, r.w, 26); }
    ctx.restore();
    ctx.globalAlpha = 1;
  }
}
// The crossing gate, for as long as the Stop-Signal Guard window is open. Drawn from the
// fighter's own facing so it always stands between him and whatever he is blocking.
function drawGates() {
  const img = fxSprites.toqgate;
  for (const p of players) {
    if (p.stocks <= 0 || p.respawnT > 0 || !isToq(p) || !(p.gateT > 0)) continue;
    const k = 1 - p.gateT / Math.max(1, p.c.downspec.reflect);   // 0 -> 1 as it swings down
    ctx.save();
    ctx.translate(p.x + p.facing * 30, p.y - 4);
    ctx.scale(p.facing, 1);
    ctx.globalAlpha = 0.55 + 0.45 * Math.min(1, k * 3);
    if (img) {
      const s = 1.15, w = img.width * s, h = img.height * s;
      ctx.drawImage(img, -w * 0.35, -h, w, h);
    } else {
      ctx.fillStyle = '#ffd040';
      ctx.fillRect(-4, -54, 8, 54);
    }
    ctx.restore();
    ctx.globalAlpha = 1;
    // the bells: a pulse on the crossbuck while the window is live
    if (frame % 8 < 4)
      ringFx(p.x + p.facing * 30, p.y - 46, '#ffd040', 6, 2.2, 8, 2);
  }
}
// SECCHAN ALERT! -- Secchan perches on Kaito's shoulder for the length of the brace, with
// his radar rings sweeping in front of them both. Drawn in FRONT of the fighter, like the
// crossing gate, because the radar shield is the thing being put between him and the hit.
// The Magine Illusion shares the window but not the bird: it hides behind the cape, so it
// draws its own pink shroud instead.
function drawSecchan() {
  for (const p of players) {
    if (p.stocks <= 0 || p.respawnT > 0 || !(p.secchanT > 0)) continue;
    if (!isZen(p) && !isGao(p)) continue;
    // GaoRed braces on the same shared window: GaoBison plants itself in front of him,
    // and GaoPeacock's dome closes around him. Drawn in front for the same reason the
    // radar shield is -- the thing being put between him and the hit.
    if (isGao(p)) {
      const dspG = gaoDown(p);
      const kG = 1 - p.secchanT / Math.max(1, dspG.secchan);
      const art = p.secchanKind === 'gaobarrier'
        ? (fxSprites[(frame % 8 < 4) ? 'gaobarrierring' : 'gaobarrierring2'] || fxSprites.gaobarrierring)
        : (fxSprites[(frame % 8 < 4) ? 'gaobison' : 'gaobison2'] || fxSprites.gaobison);
      if (art) {
        const sc = (p.secchanKind === 'gaobarrier' ? 1.5 : 0.7) * (0.8 + 0.25 * Math.min(1, kG * 4));
        ctx.save();
        ctx.globalAlpha = 0.55 + 0.4 * Math.min(1, kG * 4);
        ctx.drawImage(art, p.x + (p.secchanKind === 'gaobarrier' ? 0 : p.facing * 22) - art.width * sc / 2,
                      p.y - p.h / 2 - art.height * sc / 2, art.width * sc, art.height * sc);
        ctx.restore();
      }
      continue;
    }
    const dsp = zenDown(p);
    const k = 1 - p.secchanT / Math.max(1, dsp.secchan);     // 0 -> 1 across the window
    ctx.save();
    ctx.globalAlpha = 0.6 + 0.4 * Math.min(1, k * 4);
    if (p.secchanKind === 'illusion') {
      const puff = fxSprites.zensmoke;
      if (puff) {
        const s = 0.5 + 0.25 * Math.sin(frame * 0.3);
        ctx.drawImage(puff, p.x - puff.width * s / 2, p.y - p.h - 6,
                      puff.width * s, puff.height * s);
      } else {
        ctx.fillStyle = 'rgba(255,112,176,0.5)';
        ctx.fillRect(p.x - 22, p.y - p.h - 6, 44, p.h);
      }
    } else {
      // the rings sweep: the sheet drew the pulse at two radii, alternated every 4 frames
      const rad = fxSprites[(frame % 8 < 4) ? 'zenradar' : 'zenradar2'] || fxSprites.zenradar;
      if (rad) {
        const sc = 0.85;
        ctx.drawImage(rad, p.x + p.facing * 18 - rad.width * sc / 2, p.y - p.h - 4,
                      rad.width * sc, rad.height * sc);
      }
      const bird = fxSprites.zensecchan;
      if (bird) {
        const s = 0.42;
        ctx.drawImage(bird, p.x - p.facing * 20 - bird.width * s / 2, p.y - p.h - 16,
                      bird.width * s, bird.height * s);
      } else {
        ringFx(p.x + p.facing * 20, p.y - p.h + 6, '#a86cff', 10, 2.4, 10, 2);
      }
    }
    ctx.restore();
    ctx.globalAlpha = 1;
  }
}
function drawFightScreen() {
  ctx.save();
  if (shake > 0.5) ctx.translate((Math.random() - 0.5) * shake, (Math.random() - 0.5) * shake);
  applyCamera();     // everything below here is world space; the HUD is drawn after restore()
  // A stage with its own vista paints it instead of the default city skyline; everything
  // else about the draw order is unchanged.
  if (stageDef().drawBg) stageDef().drawBg(stageState, ctx); else drawBG();
  drawStage();
  drawStageHazardsBack();
  for (const p of players) if (p.ak) drawAllKnightRamp(p);
  for (const pa of patches) {          // ground gunk: Mixer mortar, GO-Red's Rescue Foam
    const a = Math.min(1, pa.t / 60);
    const img = pa.sprite && fxSprites[pa.sprite];
    if (img) {
      const s2 = pa.w / img.width;
      ctx.save();
      ctx.globalAlpha = 0.85 * a;
      ctx.drawImage(img, pa.x - pa.w / 2, pa.y - img.height * s2 * 0.55, pa.w, img.height * s2 * 0.62);
      ctx.restore();
      ctx.globalAlpha = 1;
      continue;
    }
    ctx.save();
    ctx.globalAlpha = 0.55 * a;
    ctx.fillStyle = pa.color;
    ctx.beginPath();
    ctx.ellipse(pa.x, pa.y - 2, pa.w / 2, 7, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = 0.8 * a;
    for (let k = 0; k < 5; k++) {
      const sx = pa.x + Math.sin(k * 2.1 + pa.x) * pa.w * 0.3;
      ctx.fillRect(sx, pa.y - 5 - (k % 3), 3, 2);
    }
    ctx.restore();
    ctx.globalAlpha = 1;
  }
  drawResshas();     // parked vault engines are scenery you can stand on, so under the cast
  drawRainbows();    // ...and so are the vault rainbows
  for (const p of players) if (p.stocks > 0 && p.respawnT === 0) { drawGhosts(p); drawAuraUnder(p); drawKanjiUnder(p); }
  for (const p of players) if (p.stocks > 0 && p.respawnT === 0) drawFighter(p);
  for (const p of players) if (p.stocks > 0 && p.respawnT === 0) { drawSummon(p); drawTether(p); drawMechAura(p); drawRecoveryFx(p); }
  drawCameos();     // Avataro teammates, drawn over the fighters they teleport beside
  // projectiles go LAST: drawn under the fighters they vanished behind whoever was
  // standing in front of them, which is exactly when you most need to see them coming
  for (const pr of projectiles) drawProjectile(pr);
  drawGates();       // the crossing gate stands in FRONT of him: it is a barrier, not a prop
  drawSecchan();     // ...and so does the radar shield
  drawStageHazardsFront();
  drawParticles();
  if (stageDef().drawFg) stageDef().drawFg(stageState, ctx);
  if (mode === 'training') drawBoxes();
  ctx.restore();
  if (flash > 0) {
    ctx.globalAlpha = Math.min(0.45, flash * 0.05);
    ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, W, H);
    ctx.globalAlpha = 1;
    flash--;
  }
  drawHUD();
  drawTrainingHint();
  if (trainPause && winner === -1) {
    ctx.save();
    ctx.textAlign = 'center';
    ctx.fillStyle = 'rgba(0,0,0,0.45)'; ctx.fillRect(0, H / 2 - 54, W, 96);
    ctx.fillStyle = '#fff'; ctx.font = 'bold 44px Courier New';
    ctx.fillText('PAUSED', W / 2, H / 2);
    ctx.font = '13px Courier New'; ctx.fillStyle = '#bbb';
    ctx.fillText('ENTER resume \u00b7 M movelists \u00b7 O step one frame \u00b7 ESC quit', W / 2, H / 2 + 26);
    ctx.restore();
    if (showMoves && players[movesFor]) drawMovelist(players[movesFor].charId);
  }
  // 3 . . 2 . . 1 . . GO!
  if (winner === -1 && (countdown > 0 || frame < 240)) {
    ctx.save();
    ctx.textAlign = 'center';
    if (countdown > 0) {
      const n = Math.ceil(countdown / 60);              // 3, 2, 1
      const beat = 1 - ((countdown % 60) / 60);         // 0 -> 1 within each second
      const scale = 1 + (1 - beat) * 0.55;
      ctx.globalAlpha = Math.min(1, 0.35 + beat * 1.4);
      ctx.translate(W / 2, 220);
      ctx.scale(scale, scale);
      ctx.fillStyle = '#fff';
      ctx.shadowColor = '#ff3050'; ctx.shadowBlur = 30;
      ctx.font = 'bold 96px Courier New';
      ctx.fillText(String(n), 0, 0);
      ctx.shadowBlur = 0;
      ctx.globalAlpha = 0.8;
      ctx.fillStyle = '#ffd040'; ctx.font = 'bold 20px Courier New';
      ctx.fillText('GET READY', 0, 42);
    } else if (frame < 240) {
      const t = (240 - frame) / 60;                     // fades out over a second
      ctx.globalAlpha = Math.min(1, t);
      ctx.fillStyle = '#ffd040';
      ctx.shadowColor = '#ffd040'; ctx.shadowBlur = 28;
      ctx.font = 'bold 84px Courier New';
      ctx.fillText('GO!!', W / 2, 220);
    }
    ctx.restore();
    ctx.textAlign = 'left';
    ctx.globalAlpha = 1;
  }
  // remind the player the special exists — it's the whole point
  if (frame < 420 && winner === -1 && mode !== 'watch') {
    const a = frame > 360 ? (420 - frame) / 60 : 1;
    ctx.globalAlpha = a;
    ctx.textAlign = 'center';
    ctx.fillStyle = '#ffd040'; ctx.font = 'bold 20px Courier New';
    // This banner had drifted off the actual bindings (it still advertised C as the
    // special and R-SHIFT as the shield, which swapped several sessions ago). It names
    // both devices now, and only names the pad when someone is actually on one --
    // otherwise a solo keyboard player reads half a line that means nothing to them.
    const anyPad = players.some(q => q.dev && devPad(q.dev) >= 0);
    ctx.fillText(anyPad
      ? '\u25c0 \u25b6 move \u00b7 \u25b2 jump \u00b7 Z/A light \u00b7 \u25c0\u25b6+light heavy \u00b7 X/X special (+ direction) \u00b7 C/LB shield \u00b7 R-SHIFT/Y mechanic'
      : '\u25c0 \u25b6 move \u00b7 \u25b2 jump \u00b7 Z light \u00b7 \u25c0\u25b6+Z heavy \u00b7 X special (+ direction) \u00b7 C shield \u00b7 R-SHIFT mechanic',
      W / 2, H - 130);
    ctx.textAlign = 'left';
    ctx.globalAlpha = 1;
  }
  if (winner !== -1) drawResultsScreen();
}

// ---------------- RESULTS ----------------
// Reads winScreen, never the live players -- see endMatch(). The panel fades in and
// the winner rises over the first ~40 frames so the match does not hard-cut to a wall
// of statistics.
function drawResultsScreen() {
  const ws = winScreen;
  if (!ws) return;
  const t = ws.t;
  const soft = 1 - Math.pow(1 - Math.min(1, t / 40), 3);      // ease-out cubic

  ctx.fillStyle = 'rgba(0,0,0,' + (0.62 + 0.24 * soft).toFixed(3) + ')';
  ctx.fillRect(0, 0, W, H);

  const drew = ws.champs.length === 0;
  const accent = drew ? '#888'
    : (ws.team >= 0 ? TEAM_COLORS[ws.team] : SLOT_COLORS[ws.champs[0]]);

  // ---- headline ----
  ctx.textAlign = 'center';
  ctx.fillStyle = accent; ctx.font = 'bold 46px Courier New';
  ctx.shadowColor = accent; ctx.shadowBlur = 20 * soft;
  ctx.fillText(drew ? 'DRAW'
    : (ws.team >= 0 ? TEAM_NAMES[ws.team] + ' TEAM WINS' : slotLabel(ws.champs[0]) + ' WINS'),
    W / 2, 74);
  ctx.shadowBlur = 0;

  // ---- podium: real victory art where a sheet has it, a staged pose where it does
  // not. Only 3 of the cast drew one, so the rise, the ground glow and the pulsing
  // halo are what have to carry the other 17.
  const rise = (1 - soft) * 40;
  ws.champs.forEach((idx, k) => {
    const n = ws.champs.length;
    const cx = n === 1 ? 300 : 190 + k * 230;
    const footY = 512 + rise;
    const maxW = n === 1 ? 300 : 210;
    const maxH = n === 1 ? 320 : 240;
    const id = ws.rows[idx] ? ws.rows[idx].charId : ROSTER[cursors[idx]];
    const pal = CHARS[id].pal;
    const g = ctx.createRadialGradient(cx, footY, 4, cx, footY, maxW * 0.6);
    g.addColorStop(0, pal.fx); g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.save();
    ctx.globalAlpha = 0.35 * soft;
    ctx.fillStyle = g;
    ctx.fillRect(cx - maxW * 0.6, footY - 30, maxW * 1.2, 60);
    ctx.restore();

    const anim = winAnimFor(id);
    ctx.save();
    ctx.globalAlpha = soft;
    drawTileFighter(id, ws.rows[idx] ? ws.rows[idx].skin : -1, cx, footY,
                    maxW, maxH, anim || 'idle', !!anim, true);
    ctx.restore();

    const pr = 62 + Math.sin(t * 0.06 + k) * 6;
    ctx.save();
    ctx.globalAlpha = 0.30 * soft;
    ctx.strokeStyle = pal.fx; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.ellipse(cx, footY, pr, pr * 0.22, 0, 0, 7); ctx.stroke();
    ctx.restore();

    ctx.fillStyle = '#fff'; ctx.font = 'bold 15px Courier New';
    ctx.fillText(CHARS[id].name, cx, footY + 36);
  });

  // ---- results table ----
  const TX = 636, TW = 600, rowH = 46;
  let ty = 150;
  ctx.fillStyle = '#888'; ctx.font = 'bold 11px Courier New';
  ctx.textAlign = 'left';
  ctx.fillText('FIGHTER', TX + 14, ty);
  ctx.textAlign = 'right';
  ctx.fillText('KOs', TX + 356, ty);
  ctx.fillText('FALLS', TX + 432, ty);
  ctx.fillText('SD', TX + 486, ty);
  ctx.fillText('DMG', TX + 574, ty);
  ty += 10;
  ctx.strokeStyle = 'rgba(255,255,255,0.14)'; ctx.lineWidth = 1;
  ctx.beginPath(); ctx.moveTo(TX, ty); ctx.lineTo(TX + TW, ty); ctx.stroke();

  const topKo = Math.max(0, ...ws.rows.map(r => r.kos));
  ws.rows.forEach((r, i) => {
    const y = ty + 16 + i * rowH;
    const won = ws.champs.indexOf(r.idx) >= 0;
    const col = r.team >= 0 ? TEAM_COLORS[r.team] : SLOT_COLORS[r.idx];
    if (won) { ctx.fillStyle = 'rgba(255,208,64,0.10)'; ctx.fillRect(TX, y - 4, TW, rowH - 6); }
    ctx.fillStyle = col; ctx.fillRect(TX, y - 4, 5, rowH - 6);          // slot / team spine

    ctx.textAlign = 'left';
    ctx.fillStyle = col; ctx.font = 'bold 13px Courier New';
    ctx.fillText(slotLabel(r.idx) + (r.team >= 0 ? '  ' + TEAM_NAMES[r.team] : ''), TX + 16, y + 12);
    ctx.fillStyle = won ? '#fff' : '#9aa'; ctx.font = 'bold 14px Courier New';
    ctx.fillText(shortName(r.charId), TX + 130, y + 12);
    ctx.fillStyle = '#666'; ctx.font = '10px Courier New';
    ctx.fillText(skinName(r.charId, r.skin), TX + 130, y + 27);

    ctx.textAlign = 'right';
    ctx.font = 'bold 17px Courier New';
    ctx.fillStyle = (topKo > 0 && r.kos === topKo) ? '#ffd040' : '#ddd';
    ctx.fillText(String(r.kos), TX + 356, y + 16);
    ctx.font = '15px Courier New'; ctx.fillStyle = '#bbb';
    ctx.fillText(String(r.falls), TX + 432, y + 16);
    ctx.fillStyle = r.sds > 0 ? '#ff7070' : '#555';
    ctx.fillText(String(r.sds), TX + 486, y + 16);
    ctx.fillStyle = '#9aa'; ctx.font = '14px Courier New';
    ctx.fillText(r.dealt + '%', TX + 574, y + 16);
  });

  // ---- running session tally ----
  const sy = ty + 16 + ws.rows.length * rowH + 20;
  ctx.strokeStyle = 'rgba(255,255,255,0.10)'; ctx.lineWidth = 1;
  ctx.beginPath(); ctx.moveTo(TX, sy - 14); ctx.lineTo(TX + TW, sy - 14); ctx.stroke();
  ctx.textAlign = 'left';
  ctx.fillStyle = '#777'; ctx.font = 'bold 10px Courier New';
  ctx.fillText('THIS SESSION', TX + 16, sy);
  ctx.fillStyle = '#9aa'; ctx.font = '12px Courier New';
  ctx.fillText(ws.rows.map(r => {
    const s = sessionTally[r.idx];
    return slotLabel(r.idx) + ' ' + s.wins + 'W ' + s.kos + 'K';
  }).join('   ·   '), TX + 130, sy);

  // ---- footer ----
  ctx.textAlign = 'center';
  ctx.fillStyle = '#fff'; ctx.font = 'bold 15px Courier New';
  if (t < 40 || (t >> 4) % 2 === 0) {
    ctx.fillText('ENTER — character select   ·   R — rematch   ·   ESC — quit match',
                 W / 2, H - 26);
  }
  ctx.textAlign = 'left';
}
// ---- MODE SCREEN: fighters, humans, go ----
let setupRow = 0;   // 0 = fighters, 1 = humans, 2 = start

function drawModeScreen() {
  drawBG();
  ctx.textAlign = 'center';
  ctx.fillStyle = '#ff3050'; ctx.font = 'bold 54px Courier New';
  ctx.shadowColor = '#ff3050'; ctx.shadowBlur = 22;
  ctx.fillText('SENTAI SMASH', W / 2, 98);
  ctx.shadowBlur = 0;
  ctx.fillStyle = '#aaa'; ctx.font = '17px Courier New';
  ctx.fillText('MATCH SETUP', W / 2, 132);

  const pads = padCount();
  const seats = seatCount();
  let humanHint;
  if (humanCount <= seats) humanHint = 'the rest are CPU';
  else humanHint = 'ONLY ' + seats + ' SEAT' + (seats === 1 ? '' : 'S') + ' — PLUG IN A GAMEPAD';
  if (padsBlocked() && humanCount >= 2) humanHint = 'gamepads blocked here — 2 humans max';
  // A slot whose pad was unplugged after it was bound would silently become a CPU at
  // startFight(), so say so on the screen where it can still be fixed.
  const unplugged = [];
  for (let i = 0; i < Math.min(humanCount, fighterCount); i++) if (!devConnected(devices[i])) unplugged.push('P' + (i + 1));
  const ctrlSummary = Array.from({ length: fighterCount },
    (_, i) => i < humanCount ? devShort(devices[i]) : 'CPU').join('·');
  const rows = [
    ['MODE', SETUP_MODE_NAMES[setupModeIdx],
      setupModeIdx === 2 ? 'inspect every fighter\u2019s animations frame by frame, against the sheet'
        : trainSetup ? 'you + a dummy \u00b7 R reset \u00b7 T dummy AI' : 'stocks on the line'],
    ['FIGHTERS', trainSetup ? '2' : String(fighterCount), trainSetup ? 'you and the dummy' : 'how many on the stage'],
    ['HUMANS', trainSetup ? '1' : (humanCount === 0 ? 'NONE (WATCH)' : String(humanCount)), trainSetup ? 'dummy stands still until you press T' : humanHint],
    ['TEAMS', trainSetup ? 'OFF' : (teamMode === 'off' ? 'OFF' : teamMode.toUpperCase()),
      trainSetup ? 'no teams in training'
        : (teamMode === 'off' ? 'free-for-all · ◀▶ for 2v2 or 3v1 (forces 4 fighters)'
            : (teamMode === '2v2' ? 'P1+CPU3 vs P2+CPU4' : 'P1+P2+CPU3 vs CPU4')
              + ' · Z: team attack ' + (friendlyFire ? 'ON' : 'OFF'))],
    ['STAGE', STAGES[stageId].name, STAGES[stageId].hint],
    ['HAZARDS', trainSetup ? 'OFF' : (hazardsEnabled ? 'ON' : 'OFF'),
      trainSetup ? 'always off in training'
        : (STAGES[stageId].hazards ? (hazardsEnabled ? 'barrels, lasers, rifts — the stage fights too'
                                                     : 'stage plays it straight')
                                   : 'this stage has none')],
    ['BATTLE HUD', hudStyle === 'zones' ? 'ZONES' : 'CLASSIC',
      hudStyle === 'zones' ? 'name / damage + mechanic / cooldowns, each in its own band'
                           : 'the original compact stack \u2014 smallest footprint'],
    ['AUDIO', volMaster === 0 ? 'OFF' : String(Math.round(volMaster * 100)) + '%',
      volMaster === 0 ? 'silent — ◀▶ to bring it up'
                      : '◀▶ volume · Z: music ' + (bgmOn ? 'ON' : 'OFF') + ' (all sound is synthesised, no files)'],
    ['CONTROLS', ctrlSummary,
      unplugged.length ? unplugged.join('/') + ' BOUND TO A PAD THAT IS NOT THERE \u2014 Z to fix'
                       : 'Z: assign a device to each slot \u00b7 live pad test'],
    ['START', '\u25b6', 'Z or ENTER'],
  ];
  const ROW_TOP = MENU.ROW_TOP, ROW_PITCH = MENU.ROW_PITCH, ROW_H = MENU.ROW_H;
  rows.forEach(([label, val, hint], i) => {
    const top = ROW_TOP + i * ROW_PITCH;
    const y = top + MENU.LABEL_DY;            // label baseline inside the box
    const sel = i === setupRow;
    ctx.fillStyle = sel ? 'rgba(255,48,80,0.18)' : 'rgba(0,0,0,0.45)';
    ctx.fillRect(W / 2 - 300, top, 600, ROW_H);
    if (sel) {
      ctx.strokeStyle = '#ff3050'; ctx.lineWidth = 3;
      ctx.strokeRect(W / 2 - 300, top, 600, ROW_H);
    }
    ctx.textAlign = 'left';
    ctx.fillStyle = sel ? '#fff' : '#999'; ctx.font = 'bold 18px Courier New';
    ctx.fillText(label, W / 2 - 276, y);
    ctx.textAlign = 'right';
    ctx.fillStyle = sel ? '#ffd040' : '#888'; ctx.font = 'bold 19px Courier New';
    // CONTROLS and START are opened, not cycled, so neither wears the \u25c0 \u25b6 affordance.
    const cycles = SETUP_ROWS[i] !== 'controls' && SETUP_ROWS[i] !== 'start';
    if (sel && cycles) ctx.fillText('\u25c0  ' + val + '  \u25b6', W / 2 + 276, y);
    else ctx.fillText(val, W / 2 + 276, y);
    ctx.textAlign = 'left';
    ctx.fillStyle = sel ? '#ffb0b0' : '#666'; ctx.font = '11px Courier New';
    ctx.fillText(hint, W / 2 - 276, top + MENU.HINT_DY);
  });

  // slot preview
  ctx.textAlign = 'center';
  for (let i = 0; i < fighterCount; i++) {
    const x = W / 2 + (i - (fighterCount - 1) / 2) * 130;
    ctx.fillStyle = SLOT_COLORS[i];
    ctx.fillRect(x - 52, 586, 104, 28);
    ctx.fillStyle = '#000'; ctx.font = 'bold 15px Courier New';
    ctx.fillText(i < humanCount ? 'P' + (i + 1) : 'CPU ' + (i + 1), x, 606);
    const bound = i < humanCount ? devices[i] : null;
    ctx.fillStyle = !bound ? '#888' : devConnected(bound) ? '#aaa' : '#ff5050';
    ctx.font = '11px Courier New';
    ctx.fillText(bound ? devLabel(bound) : 'computer', x, 626);
  }

  ctx.fillStyle = '#999'; ctx.font = '14px Courier New';
  ctx.fillText('\u25b2/\u25bc row  \u00b7  \u25c0/\u25b6 change  \u00b7  Z or ENTER confirm', W / 2, 664);
  ctx.textAlign = 'left';
  if (ctrlPanel) drawControlPanel();
}

// ---- CONTROLS panel: who is on what, and what that pad is actually reporting ----
// The binding half and the tester half live together on purpose. "P3 does nothing" has
// two causes -- the slot is bound to the wrong port, or the pad itself is not reporting --
// and split across two screens you cannot tell which one you are looking at.
let ctrlPanel = false, ctrlRow = 0;
const CP = { X: 190, Y: 96, W: 900, H: 528 };
function drawControlPanel() {
  ctx.fillStyle = 'rgba(0,0,0,0.82)';
  ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = 'rgba(10,6,14,0.96)';
  ctx.fillRect(CP.X, CP.Y, CP.W, CP.H);
  ctx.strokeStyle = '#ff3050'; ctx.lineWidth = 3;
  ctx.strokeRect(CP.X + 1.5, CP.Y + 1.5, CP.W - 3, CP.H - 3);

  ctx.textAlign = 'left';
  ctx.fillStyle = '#ff3050'; ctx.font = 'bold 24px Courier New';
  ctx.fillText('CONTROLS', CP.X + 26, CP.Y + 42);
  ctx.fillStyle = '#888'; ctx.font = '12px Courier New';
  ctx.fillText('\u25b2/\u25bc slot   \u25c0/\u25b6 device   Z or ESC close', CP.X + 26, CP.Y + 62);

  // ---- binding rows ----
  for (let i = 0; i < 4; i++) {
    const top = CP.Y + 82 + i * 44;
    const sel = i === ctrlRow;
    const live = i < fighterCount && i < humanCount;
    ctx.fillStyle = sel ? 'rgba(255,48,80,0.18)' : 'rgba(255,255,255,0.04)';
    ctx.fillRect(CP.X + 26, top, CP.W - 52, 38);
    if (sel) { ctx.strokeStyle = '#ff3050'; ctx.lineWidth = 2; ctx.strokeRect(CP.X + 26, top, CP.W - 52, 38); }
    ctx.fillStyle = live ? SLOT_COLORS[i] : '#555';
    ctx.font = 'bold 18px Courier New';
    ctx.fillText('P' + (i + 1), CP.X + 44, top + 25);
    const d = devices[i];
    ctx.fillStyle = !live ? '#666' : devConnected(d) ? '#ffd040' : '#ff5050';
    ctx.font = 'bold 18px Courier New';
    ctx.fillText(sel ? '\u25c0 ' + devShort(d) + ' \u25b6' : devShort(d), CP.X + 110, top + 25);
    ctx.fillStyle = '#999'; ctx.font = '12px Courier New';
    ctx.fillText(live ? devLabel(d) : 'not in this match \u2014 CPU slot', CP.X + 250, top + 25);
  }

  // ---- live pad readout ----
  const ty = CP.Y + 276;
  ctx.fillStyle = '#40ff90'; ctx.font = 'bold 15px Courier New';
  ctx.fillText('LIVE PAD TEST', CP.X + 26, ty);
  ctx.fillStyle = '#777'; ctx.font = '11px Courier New';
  ctx.fillText(padsBlocked() ? 'blocked by this page \u2014 open SENTAI-SMASH.html directly, not in a frame'
                             : 'press buttons and move the sticks; pips and bars answer live',
               CP.X + 190, ty);
  const pads = getPads();
  for (let n = 0; n < PAD_MAX; n++) {
    const top = ty + 18 + n * 56;
    const gp = pads[n];
    ctx.fillStyle = gp ? '#ccc' : '#555'; ctx.font = 'bold 12px Courier New';
    ctx.fillText('PAD' + (n + 1), CP.X + 26, top + 16);
    if (!gp) {
      ctx.fillStyle = '#444'; ctx.font = '12px Courier New';
      ctx.fillText('\u2014 nothing on this port', CP.X + 96, top + 16);
      continue;
    }
    ctx.fillStyle = '#666'; ctx.font = '10px Courier New';
    ctx.fillText(String(gp.id || '').slice(0, 58), CP.X + 96, top + 15);
    // button pips: index under each, so a face button that reports somewhere unexpected
    // can be read off the screen and typed straight into PAD_MAP.
    const nb = Math.min(18, gp.buttons.length);
    for (let b = 0; b < nb; b++) {
      const bx = CP.X + 98 + b * 26, by = top + 22;
      const on = gp.buttons[b] && gp.buttons[b].pressed;
      ctx.fillStyle = on ? '#40ff90' : 'rgba(255,255,255,0.10)';
      ctx.fillRect(bx, by, 20, 14);
      ctx.fillStyle = on ? '#062' : '#777'; ctx.font = '9px Courier New';
      ctx.textAlign = 'center';
      ctx.fillText(String(b), bx + 10, by + 11);
      ctx.textAlign = 'left';
    }
    // axis bars, centre-anchored, with the deadzone drawn in so a drifting stick is visible
    const na = Math.min(4, gp.axes.length);
    for (let a = 0; a < na; a++) {
      const axx = CP.X + 578 + a * 78, axy = top + 22, aw = 70;
      ctx.fillStyle = 'rgba(255,255,255,0.08)';
      ctx.fillRect(axx, axy, aw, 14);
      const dead = (a % 2 === 0 ? PAD_DEAD_X : PAD_DEAD_Y);
      ctx.fillStyle = 'rgba(255,255,255,0.06)';
      ctx.fillRect(axx + aw / 2 - (aw / 2) * dead, axy, aw * dead, 14);
      const v = Math.max(-1, Math.min(1, gp.axes[a] || 0));
      // normalised rather than drawn with a negative width: canvas accepts that, but the
      // offline preview renderer does not, and this bar is the thing you look at when a
      // stick is suspect -- it has to survive being rendered outside the browser.
      const half = (aw / 2) * v;
      ctx.fillStyle = Math.abs(v) > dead ? '#40ff90' : '#7fd8ff';
      ctx.fillRect(axx + aw / 2 + Math.min(0, half), axy + 3, Math.abs(half), 8);
      ctx.fillStyle = 'rgba(255,255,255,0.35)';
      ctx.fillRect(axx + aw / 2 - 0.5, axy, 1, 14);
      ctx.fillStyle = '#777'; ctx.font = '9px Courier New';
      ctx.fillText('ax' + a, axx, axy + 26);
    }
  }
  ctx.textAlign = 'left';
}

function updateMode() {
  frame++;
  // The panel is modal: while it is up it owns every device, so a stray ◀ cannot change
  // the stage behind it.
  if (ctrlPanel) {
    if (menuBack() || anyTap('light') || anyTap('start') || anyTap('shield')) { ctrlPanel = false; sfx('menuback'); return; }
    if (anyRepeat('up'))    { ctrlRow = (ctrlRow + 3) % 4; sfx('menumove'); }
    if (anyRepeat('down'))  { ctrlRow = (ctrlRow + 1) % 4; sfx('menumove'); }
    if (anyRepeat('left'))  { cycleDevice(ctrlRow, -1); sfx('menupick'); }
    if (anyRepeat('right')) { cycleDevice(ctrlRow, 1); sfx('menupick'); }
    return;
  }
  if (anyRepeat('up')) { setupRow = (setupRow + SETUP_ROWS.length - 1) % SETUP_ROWS.length; sfx('menumove'); }
  if (anyRepeat('down')) { setupRow = (setupRow + 1) % SETUP_ROWS.length; sfx('menumove'); }
  const dec = anyRepeat('left');
  const inc = anyRepeat('right');
  if (dec || inc) sfx('menumove');
  const row = SETUP_ROWS[setupRow];
  if (row === 'controls' && (anyTap('light') || anyTap('start'))) { ctrlPanel = true; ctrlRow = 0; sfx('menupick'); return; }
  if (row === 'audio') {
    if (dec || inc) setMasterVol(VOL_STEPS[Math.max(0, Math.min(VOL_STEPS.length - 1, volStepIdx() + (inc ? 1 : -1)))]);
    if (anyTap('light')) { setBgmOn(!bgmOn); sfx('menupick'); return; }   // Z toggles music, as on TEAMS
  }
  if (row === 'mode' && (dec || inc)) {
    setupModeIdx = (setupModeIdx + (inc ? 1 : SETUP_MODES.length - 1)) % SETUP_MODES.length;
    // trainSetup stays the single boolean the rest of this screen reads, so adding a third
    // mode did not have to touch every row that asks "are we in training".
    trainSetup = SETUP_MODES[setupModeIdx] === 'training';
    stageId = trainSetup ? 'lab' : 'arena';   // training wants the runway; versus, the classic
  }
  if (row === 'fighters' && (dec || inc) && !trainSetup) {
    fighterCount = Math.max(2, Math.min(4, fighterCount + (inc ? 1 : -1)));
    humanCount = Math.min(humanCount, fighterCount);
    // Both formats are defined over four slots. Dropping below that would leave a
    // team empty -- or hand someone a walkover -- so teams come off with the fourth.
    if (fighterCount < 4) teamMode = 'off';
  }
  if (row === 'teams' && (dec || inc) && !trainSetup) {
    const ti = (TEAM_MODES.indexOf(teamMode) + (inc ? 1 : TEAM_MODES.length - 1)) % TEAM_MODES.length;
    teamMode = TEAM_MODES[ti];
    if (teamMode !== 'off') {           // a format needs all four slots filled
      fighterCount = 4;
      humanCount = Math.min(humanCount, 4);
    }
  }
  if (row === 'teams' && anyTap('light') && !trainSetup && teamMode !== 'off') {
    friendlyFire = !friendlyFire;
    return;                             // don't let the same Z fall through to START
  }
  if (row === 'humans' && (dec || inc) && !trainSetup) {
    // The cap follows the seats that exist right now: unplug a pad and the count comes
    // down with it rather than promising a fourth human the room cannot supply.
    const cap = Math.min(fighterCount, seatCount());
    humanCount = Math.max(0, Math.min(cap, humanCount + (inc ? 1 : -1)));
  }
  if (row === 'stage' && (dec || inc)) {
    const si = (STAGE_IDS.indexOf(stageId) + (inc ? 1 : STAGE_IDS.length - 1)) % STAGE_IDS.length;
    stageId = STAGE_IDS[si];
  }
  if (row === 'hazards' && (dec || inc) && !trainSetup) hazardsEnabled = !hazardsEnabled;
  if (row === 'hud' && (dec || inc)) setHudStyle(hudStyle === 'zones' ? 'classic' : 'zones');
  if ((anyTap('light') || anyTap('start')) && row === 'start') {
    sfx('menupick');
    if (SETUP_MODES[setupModeIdx] === 'lab') { screen = 'anim'; labPlay = true; labT = 0; return; }
    if (trainSetup) { fighterCount = 2; humanCount = 1; mode = 'training'; teamMode = 'off'; }
    else mode = humanCount === 0 ? 'watch' : (humanCount === 1 ? '1p' : 'vs');
    cursors = [0, 1, 2, 0].slice(0, 4);
    locked = [false, false, false, false];
    pickIdx = 0;
    screen = 'select';
  }
}
// One or two lines on each signature mechanic, for the movelist card.
const MECH_BLURBS = {
  soul:   'R-SHIFT cycles the equipped Dino Soul. C casts it \u2014 each soul is a different art, ground and air.',
  // Koh's Dino Souls are STANCES, not cast arts -- which is what separates this blurb
  // from `soul` above. Both fighters are RyusoulRed; they play nothing alike.
  dinosoul:'R-SHIFT + a direction slots a Dino Soul: \u25b2 Tricera reach, \u25b6 Haya speed, \u25bc Ankylo shield-break, \u25c0 Omo armour. R-SHIFT alone returns to Tirano. Hits charge the Knight Gauge \u2014 R-SHIFT + SHIELD at full is MAX RYUSOULRED.',
  install:'Landing hits installs data tiers. Higher tiers upgrade his arms and arts automatically.',
  chrono: 'R-SHIFT overclocks time for a burst of speed, then locks out while the watch cools.',
  gear:   'R-SHIFT shifts gears: speed, power, or invincible top gear. \u25bc+X in 1st is the Random Shift gamble.',
  beast:  'Hits charge Beast Drive. Specials spend it \u2014 25/50/100% \u2014 and the aura shows the tier.',
  hunt:   'R-SHIFT marks prey. Hunting the mark feeds the pack and wakes the Unleashed Howl.',
  garage: 'R-SHIFT calls the next vehicle out of the garage rotation.',
  tether: 'R-SHIFT fires the tether: reel in, close the gap, keep them on the line.',
  kanji:  'Battle builds Mojikara. 50% inscribes a kanji \u2014 \u706b hotter arts, \u96f7 stunning strikes, \u5fc3 mending, \u6b66 heavier steel.',
  ninja:  'Chain hits and Hurricane Balls bank Ninja Stocks. Stocks buy the Kawarimi counter; R-SHIFT wind-dashes.',
  judgement:'Landing and eating hits charge Judgement. R-SHIFT at full unleashes a burst \u2014 weapons hit harder and he moves faster.',
  lucky:  'Hits bank Lucky Stars (4 max). A star enhances your next special; R-SHIFT taunts to top one up; 3 stars fuel the All-Star Pegasus Impact on \u25bc+X.',
  kaitou: 'Three Kaitou Boost slots refill on their own. Every directional special spends one; R-SHIFT is the Thief Dash: he closes low and fast, and anyone he goes through wears the Lupinranger V \u2014 their mechanic empties, their own R-SHIFT dies for seven seconds, and he banks two slots off it. BACK+X at three slots is the Itadaki Do-Do-Do Strike.',
  keisatsu:'Three Keisatsu Boost slots refill on their own -- slower than Lupin, and his specials hit harder for it. R-SHIFT shouts the halt order; the Detective Scan read that follows is worth 25% damage. BACK+X at three slots is the Ichigeki Strike.',
  avataro:'Combat charges Avataro Change. R-SHIFT at full transforms Momotaro \u2192 Robotaro; at the top form it unleashes the Gattai nova.',
  key:    'R-SHIFT spins the Mobirates through five Ranger Keys. X fires the loaded key’s shot for free, but ▼+X fires its Galleon Buster and BURNS that key — it goes dark for six seconds and cannot be cycled to. Every burn banks a Grand Power; at three the Fire Galleon Buster arms on ▼+X, spending the bank instead of a key. Two keys or fewer left and Pirate’s Nerve pays 15% more damage, so running dry is a threat window, not dead time.',
  imagination:'R-SHIFT plus a DIRECTION is the Norikae Transfer: ▲ blue HomeTrigger, ◀ yellow ShingouHammer, ▶ green TunnelAx, ▼ pink TekkyouClaw, and R-SHIFT alone reverts to the red RailSlasher. The colour re-arms the Renketsu Bazooka on X — red burns, blue fires a 3-shot burst, yellow dizzies, green shoves, pink extends hitstun — and green swings 15% harder, yellow pressures guards, pink walks faster. Imagination builds in neutral and off every hit, and sends your knockback up to 25% further as it fills. Z+X at 50% is the HYPER LAST TRAIN CRASH: the express, and six seconds of gold armour. Break his guard and the transformation blows — then Z at 50% is the untransformed IMAGINATION PUNCH, which shatters shields.',
  kikai_gear:'R-SHIFT plus a DIRECTION slots a Kikainoid Gear into the Geartlinger: ▼ red JURAN, ▶ yellow GAON, ▲ pink MAGINE, ◀ blue VROON, and R-SHIFT alone ejects back to base Zenkaizer. The gear re-points his whole kit — Juran swings 12% harder with 4 extra frames of hitstop, Gaon’s claw-gauntlets make every normal multi-hit and cut 2 frames of recovery, Magine’s glitter leaves them floating for 45 frames, and Vroon crushes guards for 30% more with 6 frames of block-stun — and re-arms X and ◀▶+X with that Kikainoid’s specials. Combat fills the ZenKaiju gauge; at 100% R-SHIFT+C installs SUPER ZENKAIZER for six seconds — +25% weight, −25% damage taken, super armour on every heavy, and the Zenkai Tenlance in place of his fists. Z+X at 100% spends the same gauge on the SUPER ZENKAI SUPER KICK and installs the armour with it.',
  dinoguts:'Dino Guts charges off punishment ONLY — landing hits pays nothing. Every point of damage taken is a point of gauge, and Spite Guard means blocking is not free either: a fifth of a blocked hit leaks through as real damage, and that leak converts at DOUBLE rate. At 50% he erupts into ABARE MODE for six seconds — bone spikes, +15% speed and damage, a sprint that shreds whatever it runs through, and all four X inputs redrawn as claws: ABARE SLASHING FURY, SPIKE TACKLE, ABARE CYCLONE LAUNCH and SPIKE BURST. It empties the gauge when it ends. ▼+X in base form is the ABARE BRACE CHARGE: he plants and takes it on purpose, with super armour so the hit lands on him instead of knocking him out of it — worth 1.5x Dino Guts and half the hitstun, and it answers projectiles as readily as swings. HOLD ▼+X to keep the brace up for as long as five seconds; let go and it ends, and the cooldown starts from the release rather than the press. Blocking feeds the gauge too, through Spite Guard.',
  subject:'R-SHIFT sets the timetable: five subjects, each rewriting his SIDE and DOWN specials and re-tinting the Blaster. Free to rotate, and landing a hit within half a second of a swap is worth 12% more. Landing a SIDE or DOWN special teaches that subject for the stock \u2014 every sibling taught adds a firing line to the Earth Cannon on \u25c0\u25b6+Z, from Gaku alone up to the full Fiveman shot, which spends the plan.',
};
// The cast does not share one kit shape. RyusoulRed carries `souls` (and a `finish`
// instead of a `downspec`); GekiViolet carries `beastkit` (and a `burstspec`);
// LupinRed and Patren1gou carry `strike` on top of the dirkit four; eight fighters
// are plain `dirkit`; the rest only have the legacy `special`/`sspecial`/`special2`.
// The order below is load-bearing -- `strike` has to be tested before `dirkit`,
// because Lupin and Patren are both, and dirkit-first would silently drop their
// BACK+X. Everything that wants to list a fighter's specials reads them through here
// so the movelist card and the select-screen inspector can never disagree.
//   -> [{ key, name, suf, col, def }] in input order. `suf` is the qualifier the
//      movelist card prints inline; `def` is the special def, or null when the input
//      is not one particular move (Ryusoul's X routes through the equipped soul).
function specialRows(c) {
  const r = (key, name, suf, col, def) => ({ key, name, suf, col, def: def || null });
  const X = 'X', SIDE = '◀▶+X', UP = '▲+X', DOWN = '▼+X';
  if (c.souls) return [
    r(X,    'equipped Dino Soul (R-SHIFT to cycle)', '',            '#7fd8ff'),
    r(SIDE, c.side.name,   '',                                     '#ffd040', c.side),
    r(UP,   c.upspec.name, ' (recovery)',                          '#ff70b0', c.upspec),
    r(DOWN, c.finish.name, '',                                     '#ff5050', c.finish),
  ];
  if (c.beastkit) return [
    r(X,    c.neutral.name,   ' · 25%',              '#7fd8ff', c.neutral),
    r(SIDE, c.side.name,      ' · 50%',              '#ffd040', c.side),
    r(UP,   c.upspec.name,    ' · free (recovery)',  '#ff70b0', c.upspec),
    r(DOWN, c.burstspec.name, ' · 100%',             '#ff5050', c.burstspec),
  ];
  if (c.strike) return [
    r(X,    c.neutral.name,  ' · 1 slot',              '#7fd8ff', c.neutral),
    r(SIDE, c.side.name,     ' · 1 slot',              '#ffd040', c.side),
    r(UP,   c.upspec.name,   ' · 1 slot (recovery)',   '#ff70b0', c.upspec),
    r(DOWN, c.downspec.name, ' · 1 slot',              '#ff5050', c.downspec),
    r('◀+X (back)', c.strike.name, ' · all 3, ground only', '#ffffff', c.strike),
  ];
  // ToQ #1's X is not one move -- it is whichever Ressha is loaded, the way Ryusoul's is
  // whichever soul is equipped. His finisher is a two-button input, so it is listed with
  // the input spelled out rather than under one of the four directions.
  if (c.mech === 'imagination') return [
    r(X,    'RENKETSU BAZOOKA · the loaded Ressha (R-SHIFT+dir to transfer)', '', '#7fd8ff'),
    r(SIDE, c.side.name,     '',            '#ffd040', c.side),
    r(UP,   c.upspec.name,   ' (recovery)', '#ff70b0', c.upspec),
    r(DOWN, c.downspec.name, ' · reflects', '#ff5050', c.downspec),
    r('Z+X', c.finish.name,  ' · at 50% Imagination', '#ffd700', c.finish),
  ];
  // Zenkaizer's four X inputs are whichever Kikainoid Gear is slotted, the same way
  // ToQ's X is whichever Ressha is loaded. The names printed are the BASE form's, since
  // that is what an ejected buckle answers with; the gear swaps are in the blurb above.
  if (c.mech === 'kikai_gear') return [
    r(X,    c.neutral.name + ' · re-armed by the slotted gear', '', '#7fd8ff', c.neutral),
    r(SIDE, c.side.name,     ' · armoured startup', '#ffd040', c.side),
    r(UP,   c.upspec.name,   ' (recovery)',         '#ff70b0', c.upspec),
    r(DOWN, c.downspec.name, ' · 20f parry',        '#ff5050', c.downspec),
    r('Z+X', c.finish.name,  ' · at 100% ZenKaiju', '#ffd700', c.finish),
  ];
  if (c.dirkit) return [
    r(X,    c.neutral.name,  '',            '#7fd8ff', c.neutral),
    r(SIDE, c.side.name,     '',            '#ffd040', c.side),
    r(UP,   c.upspec.name,   ' (recovery)', '#ff70b0', c.upspec),
    r(DOWN, c.downspec.name, '',            '#ff5050', c.downspec),
  ];
  // FiveRed's SIDE and DOWN are not one move each -- they are whichever subject is on
  // the timetable, so they are named the way Ryusoul's rotating X is: by the rotation.
  if (c.subjectkit) return [
    r(X,    c.neutral.name, ' · takes the subject colour', '#7fd8ff', c.neutral),
    r(SIDE, "the subject's assist (R-SHIFT to cycle)",  '',     '#ffd040'),
    r(UP,   c.upspec.name,  ' (recovery)',                      '#ff70b0', c.upspec),
    r(DOWN, "the subject's defence (R-SHIFT to cycle)", '',     '#ff5050'),
  ];
  // GokaiRed's DOWN is the whole character, so it is named by what it costs rather than
  // by one move -- it is whichever key is loaded, and firing it burns that key.
  if (c.keykit) return [
    r(X,    c.neutral.name, " · the loaded key's shot · free", '#7fd8ff', c.neutral),
    r(SIDE, c.side.name,    ' · free',                         '#ffd040', c.side),
    r(UP,   c.upspec.name,  ' (recovery) · free',              '#ff70b0', c.upspec),
    r(DOWN, "GALLEON BUSTER · BURNS the key (R-SHIFT to cycle)", '',      '#ff5050'),
    r(DOWN, c.finish.name,  ' · at 3 Grand Power',             '#ffd040', c.finish),
  ];
  const out = [r(X, c.special.name, '', '#7fd8ff', c.special)];
  if (c.sspecial) out.push(r(SIDE, c.sspecial.name, '', '#ffd040', c.sspecial));
  out.push(r(DOWN, c.special2.name, '', '#ffd0a0', c.special2));
  out.push(r(UP, 'recovery (in air)', '', '#ff70b0'));
  return out;
}
function drawMovelist(id) {
  const c = CHARS[id];
  ctx.save();
  ctx.fillStyle = 'rgba(6,6,12,0.93)';
  ctx.fillRect(W / 2 - 330, 90, 660, 560);
  ctx.strokeStyle = c.pal.main; ctx.lineWidth = 3;
  ctx.strokeRect(W / 2 - 330, 90, 660, 560);
  ctx.textAlign = 'left';
  let y = 130; const x = W / 2 - 300;
  const line = (txt, colr, font) => {
    ctx.fillStyle = colr || '#ccc'; ctx.font = font || '13px Courier New';
    ctx.fillText(txt, x, y); y += 20;
  };
  ctx.textAlign = 'center';
  ctx.fillStyle = c.pal.main; ctx.font = 'bold 26px Courier New';
  ctx.fillText(c.name + ' \u2014 ' + c.title.toUpperCase(), W / 2, y); y += 34;
  ctx.textAlign = 'left';
  line('MELEE \u2014 Z', '#fff', 'bold 15px Courier New');
  if (c.combo) line('  Z chain \u00d7' + c.combo.length + '  \u00b7  \u25bc+Z ' + (c.crouchatk ? 'crouch attack' : 'low jab') + '  \u00b7  \u25c0\u25b6+Z ' + (c.sidetilt ? 'forward tilt' : 'heavy'));
  else line('  Z jab  \u00b7  \u25c0\u25b6/\u25b2+Z heavy  \u00b7  \u25bc+Z low jab');
  // the tilt kit is a per-fighter opt-in, so only spell it out for the fighters with one
  if (c.sidetilt || c.uptilt || c.dashatk) {
    line('  \u25b2+Z up tilt  \u00b7  running \u25c0\u25b6+Z dash attack');
    line('  Z again during a tilt \u2192 the smash');
  }
  line(c.airs ? '  AIR: directional \u2014 N/F/B/U/D-air off the stick' : '  AIR: Z aerial \u00b7 direction+Z air heavy');
  y += 6;
  line('SPECIALS \u2014 X', '#fff', 'bold 15px Courier New');
  for (const r of specialRows(c)) line('  ' + r.key + '  ' + r.name + r.suf, r.col);
  y += 6;
  line('DEFENSE \u2014 C', '#fff', 'bold 15px Courier New');
  line('  hold C shield \u00b7 C+\u25c0\u25b6 roll \u00b7 C+\u25bc spot dodge \u00b7 C in air = air dodge');
  y += 6;
  if (c.mech) {
    line('MECHANIC \u2014 R-SHIFT: ' + c.title.toUpperCase(), '#40ff90', 'bold 15px Courier New');
    const blurb = MECH_BLURBS[c.mech] || '';
    // Word wrap at 62 characters. The old version cut once and printed the whole
    // remainder as line two, which ran the longer blurbs (Kaitou, Keisatsu, Subject
    // Modes) straight off the right edge of the card.
    let rest = blurb;
    while (rest.length > 62) {
      let cut = rest.lastIndexOf(' ', 62);
      if (cut <= 0) cut = 62;
      line('  ' + rest.slice(0, cut), '#9fe8c0');
      rest = rest.slice(cut + 1);
    }
    if (rest) line('  ' + rest, '#9fe8c0');
  }
  y += 8;
  line('STATS  SPD ' + c.speed + ' \u00b7 JUMP ' + Math.abs(c.jump) + ' \u00b7 WEIGHT ' + c.weight + ' \u00b7 AIR JUMPS ' + c.airjumps, '#888', '12px Courier New');
  ctx.textAlign = 'center';
  ctx.fillStyle = '#999'; ctx.font = '12px Courier New';
  ctx.fillText('X / ESC to close', W / 2, 632);
  ctx.restore();
}
// ---------------- CHARACTER SELECT ----------------
// Three things fight for this screen and only two of them can win at 1280x720: a grid big
// enough to RECOGNISE a fighter in, a portrait big enough to SELL one, and a full movelist.
// The resolution is that each does one job in its own region. The grid says *which* --
// and never gets taller, because a fourth row would run into the movelist; it widens and
// re-fits the tile instead. The portrait pane sells whichever fighter the picking slot is
// on. The movelist runs as a wide strip under the grid, where it has the horizontal room
// to sit in columns rather than as a tall stack down one side.
//
// The tile identity problem is what actually made the old screen hard to use: twenty-three
// red suits at 96x86 are indistinguishable, so you navigated by reading names rather than
// by seeing anyone. A tile is now washed with that fighter's OWN palette colour and
// carries its series year, so it is telling you who it is before the sprite resolves.
//
// Every number the layout depends on lives in SEL, and roster_test.js asserts against SEL
// rather than re-deriving the formula -- which is how the old asserts came to describe a
// layout the screen had stopped using.
const SEL = {
  HEAD_H: 58,
  POR_X: 24, POR_Y: 66, POR_W: 330, POR_H: 490,
  GRID_X: 370, GRID_Y: 66, GRID_W: 886, ROWS: 3, TILE_H: 118, GAP: 10,
  NAME_H: 16,
  MOVE_Y: 452, MOVE_H: 104,
  BAR_Y: 566, BAR_H: 66, CARD_W: 140, CARD_PITCH: 150,
  READY_W: 300,
  HINT_Y: 648, HINT_PITCH: 17,
};
// Fixed rows, computed columns: the grid grows sideways as fighters are added and the tile
// width absorbs it. A narrower tile costs a few pixels of sprite; a fourth row costs the
// movelist. Derived once at load rather than per frame, so gridStep and the layout asserts
// can read SEL.COLS the way they always have.
SEL.COLS = Math.max(6, Math.ceil(ROSTER.length / SEL.ROWS));
SEL.TILE_W = Math.floor((SEL.GRID_W - (SEL.COLS - 1) * SEL.GAP) / SEL.COLS);
function selRows() { return Math.ceil(ROSTER.length / SEL.COLS); }
function selGridBottom() { return SEL.GRID_Y + selRows() * SEL.TILE_H + (selRows() - 1) * SEL.GAP; }
function selTileRect(i) {
  const col = i % SEL.COLS, row = Math.floor(i / SEL.COLS);
  return { x: SEL.GRID_X + col * (SEL.TILE_W + SEL.GAP),
           y: SEL.GRID_Y + row * (SEL.TILE_H + SEL.GAP),
           w: SEL.TILE_W, h: SEL.TILE_H };
}
// Which show each fighter came out of. The year is the tile's second identity marker --
// the thing that tells two red suits apart at a glance when the silhouettes will not --
// and it is the axis a series filter would sort on if the roster outgrows one screen.
const SERIES = {
  fivered:  ['FIVEMAN', 1990],       racer:     ['CARRANGER', 1996],
  mega:     ['MEGARANGER', 1997],    gored:     ['GOGOFIVE', 1999],
  time:     ['TIMERANGER', 2000],    gaored:    ['GAORANGER', 2001],
  hurricane:['HURRICANEGER', 2002],  abared:    ['ABARANGER', 2003],
  deka:     ['DEKARANGER', 2004],
  magired:  ['MAGIRANGER', 2005],    boukenred: ['BOUKENGER', 2006],
  geki:     ['GEKIRANGER', 2007],    shinken:   ['SHINKENGER', 2009],
  gokaired: ['GOKAIGER', 2011],      toq1gou:   ['TOQGER', 2014],
  shishi:   ['KYURANGER', 2017],     lupin:     ['LUPINRANGER', 2018],
  patren:   ['PATRANGER', 2018],     ryusoul:   ['RYUSOULGER', 2019],
  ryusoulred: ['RYUSOULGER', 2019],
  zenkaiser:['ZENKAIGER', 2021],     don:       ['DONBROTHERS', 2022],
  boon:     ['BOONBOOMGER', 2024],   gozyu:     ['GOZYUGER', 2025],
  gozyuw:   ['GOZYUGER', 2025],
};
function seriesOf(id) { return SERIES[id] || ['—', 0]; }
// '#rrggbb' -> 'rgba(r,g,b,a)'. The tile wash and the portrait backlight both need a
// fighter's colour at low alpha, and canvas gradient stops take no separate alpha.
function hexA(hex, a) {
  let h = String(hex || '#ffffff').replace('#', '');
  if (h.length === 3) h = h[0] + h[0] + h[1] + h[1] + h[2] + h[2];
  const n = parseInt(h, 16) || 0;
  return 'rgba(' + ((n >> 16) & 255) + ',' + ((n >> 8) & 255) + ',' + (n & 255) + ',' + a + ')';
}

// A tile has room for about 13 characters at 11px Courier; the full names run to 17.
// Trimming generically collides -- WILD GOZYUWOLF and GOZYUWOLF share their long word --
// so the short forms are named. The fallback keeps a newly added fighter renderable.
const SHORT_NAMES = {
  ryusoul: 'RYUSOUL', ryusoulred: 'KOH', boon: 'BOON RED', gozyu: 'WILD GOZYU', gozyuw: 'GOZYUWOLF',
  mega: 'MEGA RED', time: 'TIME RED', racer: 'RED RACER', geki: 'GEKIVIOLET',
  magired: 'MAGIRED', boukenred: 'BOUKENRED', gored: 'GO-RED', hurricane: 'HURRICANE',
  shinken: 'SHINKENRED', deka: 'DEKARED', shishi: 'SHISHIRED', don: 'DON MOMO',
  lupin: 'LUPIN RED', patren: 'PATREN 1', gokaired: 'GOKAI RED', toq1gou: 'ToQ 1GOU',
  zenkaiser: 'ZENKAIZER', fivered: 'FIVE RED', gaored: 'GAORED', abared: 'ABARED',
};
function shortName(id) {
  return SHORT_NAMES[id] || (CHARS[id] ? CHARS[id].name.toUpperCase().slice(0, 13) : id.toUpperCase());
}
// A stat bar only says something if it is drawn against the rest of the cast: the
// fastest fighter should fill it and the slowest should not. Ranges are read off
// ROSTER once, so adding a fighter re-scales every bar instead of going off the end.
const STAT_AXES = [
  { key: 'SPD', get: c => c.speed,  fmt: v => v.toFixed(1) },
  { key: 'WGT', get: c => c.weight, fmt: v => v.toFixed(2) },
  { key: 'JMP', get: c => -c.jump,  fmt: v => v.toFixed(1) },
];
for (const a of STAT_AXES) {
  const vals = ROSTER.map(id => a.get(CHARS[id]));
  a.lo = Math.min(...vals); a.hi = Math.max(...vals);
}
// The movelist card prints a special's qualifier inline (' · 1 slot', ' (recovery)').
// The inspector gives it its own dim column instead, with the ground/air restriction
// off the def folded in -- and not doubled up when the qualifier already says it.
function moveNote(r) {
  let n = r.suf.replace(/^\s*·\s*/, '').replace(/^\s+/, '');
  const m = /^\((.*)\)$/.exec(n);
  if (m) n = m[1];
  const d = r.def;
  if (d && d.groundOnly && !/ground/i.test(n)) n += (n ? ' · ' : '') + 'ground only';
  if (d && d.airOnly && !/air/i.test(n)) n += (n ? ' · ' : '') + 'air only';
  return n;
}
// The idle frame at its own atlas scale, shrunk only if it would overflow the tile.
// Deliberately not drawFighter(): that translates and scales the context to place a
// fighter on the stage, and a tile wants a plain destination rect it can clip to.
// `anim` defaults to the idle the select grid wants; the results screen passes a
// victory anim and a much larger box, but the fit-scaling maths is identical.
// `fill` lets the frame scale UP to the box as well as down. The select grid must not
// do that -- a tile should never blow a sprite past its native size -- but the results
// podium must, or a fighter whose victory frame is small on its sheet (HurricaneRed's
// `win` is a fraction of ShiShiRed's `taunt`) stands there as a thumbnail next to a
// full-height teammate. Capped so a tiny source cannot turn into a blurry wall.
function drawTileFighter(id, skin, cx, footY, maxW, maxH, anim, hold, fill) {
  const at = atlases[id];
  const key = (anim && at && at.data.anims[anim] && at.data.anims[anim].length) ? anim : 'idle';
  const frames = at && at.data.anims[key];
  if (!frames || !frames.length) return;
  const fps = ((at.data.fps && at.data.fps[key]) || 10) * ANIM_SPEED;
  // `hold` freezes on the final frame instead of looping -- a two-frame victory pose
  // read as a twitch when it cycled
  const raw = Math.floor(frame * fps / 60);
  const f = frames[hold ? Math.min(raw, frames.length - 1) : raw % frames.length];
  const s0 = (at.data.scale || 1) * animScale(at, key);
  const fit = Math.min(maxW / (f.w * s0), maxH / (f.h * s0));
  const s = s0 * (fill ? Math.min(fit, 2.6) : Math.min(1, fit));
  const set = skinSheets[id];
  const img = (set && skin >= 0 && set[skin + 1]) ? set[skin + 1] : at.img;
  if (!img) return;
  const ax = (f.ax === undefined ? 0.5 : f.ax);
  ctx.drawImage(img, f.x, f.y, f.w, f.h, cx - f.w * s * ax, footY - f.h * s, f.w * s, f.h * s);
}

function drawSelectScreen() {
  drawBG();
  const done = locked.slice(0, fighterCount).every(Boolean);
  // The portrait and the movelist follow whichever slot is picking -- derived exactly the
  // way updateSelect() derives the slot it hands the keys to, so they can never end up
  // describing a fighter a different slot's cursor is on. Once everyone is locked it holds
  // on the last slot rather than blanking out.
  let focus = pickIdx;
  while (focus < fighterCount && locked[focus]) focus++;
  if (focus >= fighterCount) focus = Math.max(0, fighterCount - 1);
  const focusId = ROSTER[cursors[focus]];
  const fc = CHARS[focusId];
  const fSkin = skinSel[focus];
  const fPal = skinPal(focusId, fc.pal, fSkin);

  // ---- header ----
  ctx.textAlign = 'left';
  ctx.fillStyle = '#ff3050'; ctx.font = 'bold 26px Courier New';
  ctx.shadowColor = '#ff3050'; ctx.shadowBlur = 16;
  ctx.fillText('SENTAI SMASH', SEL.POR_X, 40);
  ctx.shadowBlur = 0;
  ctx.textAlign = 'right';
  ctx.fillStyle = done ? '#40ff90' : SLOT_COLORS[focus];
  ctx.font = 'bold 16px Courier New';
  ctx.fillText(done ? 'ALL SET' : slotLabel(focus) + ' — CHOOSE YOUR FIGHTER', W - SEL.POR_X, 40);
  ctx.strokeStyle = 'rgba(255,255,255,0.14)'; ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(SEL.POR_X, SEL.HEAD_H); ctx.lineTo(W - SEL.POR_X, SEL.HEAD_H);
  ctx.stroke();

  drawSelPortrait(focusId, fc, fPal, fSkin);
  drawSelGrid();
  drawSelMoves(fc, fPal);

  // ---- bottom bar: one card per slot, then the ready box ----
  for (let sl = 0; sl < fighterCount; sl++) {
    const x = SEL.POR_X + sl * SEL.CARD_PITCH, y = SEL.BAR_Y;
    const id = ROSTER[cursors[sl]];
    const cp = skinPal(id, CHARS[id].pal, skinSel[sl]);
    // the card carries the fighter's colour as well as the slot's: the slot colour says
    // whose card it is, the fighter's says who is in it, and at four slots you need both
    ctx.fillStyle = locked[sl] ? hexA(cp.main, 0.18) : 'rgba(0,0,0,0.45)';
    ctx.fillRect(x, y, SEL.CARD_W, SEL.BAR_H);
    ctx.globalAlpha = locked[sl] ? 1 : 0.5;
    ctx.fillStyle = SLOT_COLORS[sl];
    ctx.fillRect(x, y, SEL.CARD_W, 20);
    ctx.globalAlpha = 1;
    ctx.strokeStyle = SLOT_COLORS[sl];
    ctx.lineWidth = (sl === focus && !done) ? 2 : 1;
    ctx.strokeRect(x, y, SEL.CARD_W, SEL.BAR_H);
    ctx.textAlign = 'center';
    ctx.fillStyle = '#000'; ctx.font = 'bold 12px Courier New';
    ctx.fillText(slotLabel(sl) + (locked[sl] ? '  ✔' : ''), x + SEL.CARD_W / 2, y + 15);
    ctx.fillStyle = locked[sl] ? '#fff' : '#777'; ctx.font = 'bold 12px Courier New';
    ctx.fillText(shortName(id), x + SEL.CARD_W / 2, y + 40);
    ctx.fillStyle = locked[sl] ? '#ffd040' : '#665533'; ctx.font = '10px Courier New';
    ctx.fillText(skinName(id, skinSel[sl]), x + SEL.CARD_W / 2, y + 56);
  }
  const rx = W - SEL.POR_X - SEL.READY_W;
  if (done && (frame >> 4) % 2 === 0) {
    ctx.fillStyle = 'rgba(255,208,64,0.18)';
    ctx.fillRect(rx, SEL.BAR_Y, SEL.READY_W, SEL.BAR_H);
  }
  ctx.strokeStyle = done ? '#ffd040' : '#555'; ctx.lineWidth = 2;
  ctx.strokeRect(rx, SEL.BAR_Y, SEL.READY_W, SEL.BAR_H);
  ctx.textAlign = 'center';
  ctx.fillStyle = done ? '#ffd040' : '#555'; ctx.font = 'bold 18px Courier New';
  ctx.fillText('READY TO FIGHT', rx + SEL.READY_W / 2, SEL.BAR_Y + 30);
  ctx.fillStyle = done ? '#fff' : '#555'; ctx.font = '11px Courier New';
  ctx.fillText(done ? 'PRESS ENTER  or  START' : 'lock every slot first', rx + SEL.READY_W / 2, SEL.BAR_Y + 50);

  // ---- hints ----
  // Both button names, every time. A pad player reading "press Z" has no way to work out
  // that Z is A, and the setup screen is the last place that was spelled out for them.
  ctx.fillStyle = '#888'; ctx.font = '12px Courier New';
  let hy = SEL.HINT_Y;
  ctx.fillText('◀▶▲▼ pick · R-SHIFT/Y colour (hold + ▲▼ to step) · Z/A lock · C/LB unlock · X/X movelist · ESC/B back', W / 2, hy);
  hy += SEL.HINT_PITCH;
  if (humanCount > 1) {
    // Who is on what, and the fact that they no longer wait their turn -- the old screen
    // handed every pick to P1's keys, so "just press your own button" needs saying.
    const seats = [];
    for (let i = 0; i < Math.min(humanCount, fighterCount); i++) seats.push('P' + (i + 1) + ' ' + devShort(devices[i]));
    ctx.fillText(seats.join('  ·  ') + '   — every seat picks on its own device', W / 2, hy);
    hy += SEL.HINT_PITCH;
  }

  if (showMoves) drawMovelist(ROSTER[cursors[Math.max(0, movesFor)]]);
  ctx.textAlign = 'left';
}

// The cinematic half. One fighter, as large as the pane allows, lit from behind in their
// own colour. The grid can only ever say "this one"; something on the screen has to say
// "THIS one", and at 102px a tile never will.
function drawSelPortrait(id, c, pal, skin) {
  const x = SEL.POR_X, y = SEL.POR_Y, w = SEL.POR_W, h = SEL.POR_H;
  const cx = x + w / 2, footY = y + 250;
  ctx.fillStyle = 'rgba(6,6,12,0.86)';
  ctx.fillRect(x, y, w, h);
  // backlight: a disc of the fighter's colour behind where they stand, so the silhouette
  // separates from the panel instead of sinking into it
  const g = ctx.createRadialGradient(cx, footY - 86, 8, cx, footY - 86, 156);
  g.addColorStop(0, hexA(pal.main, 0.40));
  g.addColorStop(1, hexA(pal.main, 0));
  ctx.fillStyle = g;
  ctx.fillRect(x + 1, y + 1, w - 2, 262);
  // a stack of flattened bars for a ground shadow -- deliberately not ctx.ellipse(), which
  // the offline preview renderer does not record
  ctx.fillStyle = 'rgba(0,0,0,0.40)';
  ctx.fillRect(cx - 66, footY - 1, 132, 5);
  ctx.fillRect(cx - 50, footY - 4, 100, 11);
  drawTileFighter(id, skin, cx, footY, w - 44, 232, 'idle', false, true);

  const rule = (ry) => {
    ctx.strokeStyle = 'rgba(255,255,255,0.12)'; ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(x + 18, ry); ctx.lineTo(x + w - 18, ry); ctx.stroke();
  };
  const ix = x + 18, iw = w - 36;
  rule(y + 266);
  ctx.textAlign = 'left';
  ctx.fillStyle = pal.main; ctx.font = 'bold 24px Courier New';
  ctx.fillText(c.name.toUpperCase(), ix, y + 292);
  const [sname, syear] = seriesOf(id);
  ctx.fillStyle = '#6f7686'; ctx.font = '11px Courier New';
  ctx.fillText(sname + (syear ? '  ·  ' + syear : ''), ix, y + 310);
  ctx.fillStyle = c.mech ? '#40ff90' : '#bbb'; ctx.font = 'bold 14px Courier New';
  ctx.fillText(c.title.toUpperCase(), ix, y + 332);

  // palette swatches -- one chip per alt plus the original, current one outlined
  rule(y + 344);
  ctx.fillStyle = '#777'; ctx.font = '10px Courier New';
  ctx.fillText('COLOUR', ix, y + 362);
  const alts = skinsFor(id), CHIP = 22, CGAP = 5;
  for (let s = -1; s < alts.length; s++) {
    const chx = ix + (s + 1) * (CHIP + CGAP), chy = y + 370;
    const p = skinPal(id, c.pal, s);
    ctx.fillStyle = p.dark || p.main; ctx.fillRect(chx, chy, CHIP, CHIP);
    ctx.fillStyle = p.main; ctx.fillRect(chx, chy, CHIP, CHIP - 7);
    ctx.fillStyle = p.trim || '#fff'; ctx.fillRect(chx, chy + CHIP - 4, CHIP, 3);
    if (s === skin) { ctx.strokeStyle = '#fff'; ctx.lineWidth = 2; ctx.strokeRect(chx - 2, chy - 2, CHIP + 4, CHIP + 4); }
    else { ctx.strokeStyle = 'rgba(0,0,0,0.65)'; ctx.lineWidth = 1; ctx.strokeRect(chx, chy, CHIP, CHIP); }
  }
  ctx.fillStyle = '#ffd040'; ctx.font = 'bold 12px Courier New';
  ctx.fillText('R-SHIFT · ▲▼   ' + skinName(id, skin), ix, y + 410);

  // stat bars, normalised across the roster, with the cast's range printed once so a
  // number like 0.95 has something to mean
  rule(y + 420);
  let sy = y + 438;
  for (const a of STAT_AXES) {
    const v = a.get(c);
    const k = a.hi > a.lo ? (v - a.lo) / (a.hi - a.lo) : 1;
    const bx = ix + 40, bw = iw - 40 - 46;
    ctx.fillStyle = '#888'; ctx.font = 'bold 11px Courier New';
    ctx.fillText(a.key, ix, sy + 9);
    ctx.fillStyle = 'rgba(255,255,255,0.10)'; ctx.fillRect(bx, sy, bw, 10);
    ctx.fillStyle = pal.main; ctx.fillRect(bx, sy, bw * (0.08 + 0.92 * k), 10);
    // a tick at the roster median, so the bar reads as "faster than most" rather than
    // just "quite long"
    ctx.fillStyle = 'rgba(255,255,255,0.35)';
    ctx.fillRect(bx + bw * 0.5, sy - 2, 1, 14);
    ctx.fillStyle = '#aaa'; ctx.font = '11px Courier New';
    ctx.fillText(a.fmt(v), bx + bw + 8, sy + 9);
    sy += 20;
  }
  ctx.strokeStyle = pal.main; ctx.lineWidth = 2;
  ctx.strokeRect(x, y, w, h);
}

// The grid says WHICH. Every tile is washed in that fighter's own palette so the roster
// stops reading as one red block, and carries its series year as a second marker.
function drawSelGrid() {
  ROSTER.forEach((id, i) => {
    const r = selTileRect(i);
    const c = CHARS[id];
    const on = [];
    for (let sl = 0; sl < fighterCount; sl++) if (cursors[sl] === i) on.push(sl);
    const pal = skinPal(id, c.pal, on.length ? skinSel[on[0]] : -1);
    const g = ctx.createLinearGradient(0, r.y, 0, r.y + r.h);
    g.addColorStop(0, hexA(pal.main, on.length ? 0.46 : 0.26));
    g.addColorStop(1, on.length ? 'rgba(16,16,26,0.94)' : 'rgba(8,8,14,0.90)');
    ctx.fillStyle = g;
    ctx.fillRect(r.x, r.y, r.w, r.h);
    ctx.fillStyle = pal.main;                       // colour spine down the left edge
    ctx.fillRect(r.x, r.y, 3, r.h);
    ctx.strokeStyle = 'rgba(255,255,255,0.09)'; ctx.lineWidth = 1;
    ctx.strokeRect(r.x + 0.5, r.y + 0.5, r.w - 1, r.h - 1);   // the grid has to read as a grid

    const footY = r.y + r.h - SEL.NAME_H - 4;
    // the preview wears the colour the earliest hovering slot has dialled in
    drawTileFighter(id, on.length ? skinSel[on[0]] : -1, r.x + r.w / 2, footY,
                    r.w - 12, r.h - SEL.NAME_H - 14);
    // The year sits top-LEFT, against the colour spine. Top-right is where a locked slot
    // stamps its tag, and the two were landing on each other the moment anyone locked in --
    // caught by render_hud.py's overlap pass, not by looking at it.
    const yr = seriesOf(id)[1];
    if (yr) {
      ctx.textAlign = 'left';
      ctx.fillStyle = on.length ? 'rgba(255,255,255,0.72)' : 'rgba(255,255,255,0.34)';
      ctx.font = '9px Courier New';
      ctx.fillText("'" + String(yr).slice(2), r.x + 7, r.y + 12);
    }
    ctx.textAlign = 'center';
    ctx.fillStyle = on.length ? '#fff' : '#98a0b0';
    ctx.font = 'bold 11px Courier New';
    ctx.fillText(shortName(id), r.x + r.w / 2, r.y + r.h - 5);
    // one 2px ring per hovering slot, inset so two slots on one fighter both read
    on.forEach((sl, k) => {
      ctx.strokeStyle = SLOT_COLORS[sl];
      ctx.globalAlpha = locked[sl] ? 1 : 0.7;
      ctx.lineWidth = 2;
      ctx.strokeRect(r.x + 1 + k * 3, r.y + 1 + k * 3, r.w - 2 - k * 6, r.h - 2 - k * 6);
      ctx.globalAlpha = 1;
      if (locked[sl]) {                       // filled corner tag: a lock is unmistakable
        const tw = 30, tx = r.x + r.w - tw - k * (tw + 2);
        ctx.fillStyle = SLOT_COLORS[sl];
        ctx.fillRect(tx, r.y, tw, 14);
        ctx.fillStyle = '#000'; ctx.font = 'bold 10px Courier New';
        ctx.fillText(slotLabel(sl).replace('CPU ', 'C'), tx + tw / 2, r.y + 11);
      }
    });
  });
}

// The movelist as a wide strip rather than a tall stack. Six moves down one narrow column
// forced the name and its qualifier onto the same 12px line; across the full width they
// each get a column and the qualifier stops being an afterthought.
function drawSelMoves(c, pal) {
  const x = SEL.GRID_X, y = SEL.MOVE_Y, w = SEL.GRID_W, h = SEL.MOVE_H;
  ctx.fillStyle = 'rgba(6,6,12,0.86)';
  ctx.fillRect(x, y, w, h);
  ctx.strokeStyle = pal.main; ctx.lineWidth = 2;
  ctx.strokeRect(x, y, w, h);
  ctx.textAlign = 'left';
  ctx.fillStyle = '#fff'; ctx.font = 'bold 12px Courier New';
  ctx.fillText('SPECIALS — X', x + 18, y + 22);
  ctx.textAlign = 'right';
  ctx.fillStyle = '#666'; ctx.font = '10px Courier New';
  ctx.fillText('X opens the full movelist · Z locks this fighter in', x + w - 18, y + 22);
  ctx.strokeStyle = 'rgba(255,255,255,0.12)'; ctx.lineWidth = 1;
  ctx.beginPath(); ctx.moveTo(x + 18, y + 30); ctx.lineTo(x + w - 18, y + 30); ctx.stroke();

  // The mechanic is a move like any other on this strip, so it joins the list rather than
  // being appended under it -- the branching that builds the rows is specialRows()', not
  // reimplemented here, because the non-dirkit cast expose different keys.
  const rows = specialRows(c).slice();
  if (c.mech) rows.push({ key: 'R-SHIFT', name: c.title.toUpperCase(), col: '#40ff90', suf: '' });
  // Two rows per column, always: the strip is 104px tall and a name plus its qualifier is
  // a 24px pair, so a third row would put the last qualifier outside the panel -- which is
  // exactly what it did. Columns absorb the roster instead, the way the grid does.
  const perCol = 2;
  const cols = Math.max(2, Math.ceil(rows.length / perCol));
  const colW = Math.floor((w - 36) / cols);
  const keyOff = colW > 250 ? 74 : 62;
  ctx.textAlign = 'left';
  rows.forEach((r, i) => {
    const cx = x + 18 + Math.floor(i / perCol) * colW;
    const ry = y + 50 + (i % perCol) * 26;
    ctx.fillStyle = r.col;
    ctx.font = 'bold 12px Courier New'; ctx.fillText(fitText(r.key, 12, keyOff - 6), cx, ry);
    ctx.font = '12px Courier New'; ctx.fillText(fitText(r.name, 12, colW - keyOff - 10), cx + keyOff, ry);
    const note = moveNote(r);
    if (note) {
      ctx.fillStyle = '#7a7a88'; ctx.font = '10px Courier New';
      ctx.fillText(fitText(note, 10, colW - keyOff - 10), cx + keyOff, ry + 12);
    }
  });
}

// Step the cursor through the tile grid rather than along the flat roster: ◀▶ wraps
// inside its own row, ▲▼ wraps down its own column and steps past a ragged last row
// instead of landing on a tile that is not drawn.
function gridStep(i, dx, dy) {
  const n = ROSTER.length, cols = SEL.COLS, rows = Math.ceil(n / cols);
  let r = Math.floor(i / cols);
  let c = i % cols;
  if (dx) { const len = Math.min(cols, n - r * cols); c = (c + dx + len) % len; }
  if (dy) { for (let k = 0; k < rows; k++) { r = (r + dy + rows) % rows; if (r * cols + c < n) break; } }
  return Math.min(n - 1, r * cols + c);
}

function updateSelect() {
  frame++;
  if (showMoves) {                          // the movelist card swallows input until closed
    if (menuBack() || anyTap('special') || anyTap('light')) showMoves = false;
    return;
  }
  if (menuBack()) { screen = 'mode'; locked = [false, false, false, false]; pickIdx = 0; sfx('menuback'); return; }

  // slots take turns on P1's keys; P2 can drive their own slot directly
  while (pickIdx < fighterCount && locked[pickIdx]) pickIdx++;
  const s = pickIdx < fighterCount ? pickIdx : -1;
  const cyc = (i, d) => { const n = skinsFor(ROSTER[cursors[i]]).length; skinSel[i] = ((skinSel[i] + 1 + d) % (n + 1) + (n + 1)) % (n + 1) - 1; };
  // ▲▼ is the grid's vertical axis now, so the colour cycle moves onto the mechanic key:
  // tap it to step forward, hold it and use ▲▼ to step either way. Keeping the cycle on
  // the ▲▼ axis matters because the swatch strip is a readout, not a control -- there is
  // no pointer in this game, so a colour still has to be reachable from the stick.
  const drive = (i, d) => {
    const pal = devHeld(d, 'mech');
    const move = (dx, dy) => { const was = cursors[i]; cursors[i] = gridStep(cursors[i], dx, dy); skinSel[i] = -1; if (cursors[i] !== was) sfx('menumove'); };
    if (devRepeat(d, 'left'))  { if (pal) cyc(i, -1); else move(-1, 0); }
    if (devRepeat(d, 'right')) { if (pal) cyc(i, 1);  else move(1, 0); }
    if (devRepeat(d, 'up'))    { if (pal) cyc(i, 1);  else move(0, -1); }
    if (devRepeat(d, 'down'))  { if (pal) cyc(i, -1); else move(0, 1); }
    // a bare tap steps forward -- but not on the frame it is taken as the modifier
    if (devTap(d, 'mech') && !devTap(d,'up') && !devTap(d,'down') && !devTap(d,'left') && !devTap(d,'right')) cyc(i, 1);
  };
  // Every human slot picks for itself, on its own device -- a pad player no longer waits
  // for P1 to hand the turn over. P1 still takes the turn for the slots nobody is sitting
  // behind, which is what pickIdx walks, and is why one human can still fill a 4-way card.
  for (let i = 1; i < fighterCount; i++) {
    if (locked[i] || i >= humanCount) continue;
    const d = devices[i];
    drive(i, d);
    if (devTap(d, 'light')) { locked[i] = true; sfx('lock'); }
    if (devTap(d, 'special')) { showMoves = true; movesFor = i; sfx('menupick'); return; }
  }
  const d0 = devices[0];
  if (s >= 0 && (s === 0 || s >= humanCount)) {
    drive(s, d0);
    if (devTap(d0, 'light')) { locked[s] = true; sfx('lock'); }
    if (devTap(d0, 'special')) { showMoves = true; movesFor = s; sfx('menupick'); return; }
  } else if (s < 0 && devTap(d0, 'special')) { showMoves = true; movesFor = 0; return; }
  // Any seated player can back the last lock out, so a pad player is not stuck waiting
  // for whoever is on the keyboard to undo it for them.
  let unlock = false;
  for (let i = 0; i < Math.max(1, Math.min(humanCount, fighterCount)); i++) if (devTap(devices[i], 'shield')) unlock = true;
  if (unlock) {
    for (let i = fighterCount - 1; i >= 0; i--) {
      if (locked[i]) { locked[i] = false; pickIdx = i; sfx('menuback'); break; }
    }
  }
  if (locked.slice(0, fighterCount).every(Boolean) && anyTap('start')) { sfx('menupick'); startFight(); }
}

// ---------------- ANIMATION LAB ----------------
// A per-fighter, per-animation inspector. The two failures it exists to catch are the two
// the offline scripts cannot show you: an animation key the engine asks for that the atlas
// does not have (which silently falls back to idle at runtime, so the WRONG animation
// plays and nothing errors), and a frame whose atlas rect is cut in the wrong place (which
// is four perfectly valid integers -- you can only see it against the sheet).
//
// So the lab has three views stacked on one screen, and they answer three questions:
//   playback  -- does it look right moving?
//   filmstrip -- is every frame the pose it should be, and are there the right number?
//   sheet     -- is this rect cutting the figure, or catching the cell next door?
// The sheet view is the one that finds bad slices. Nothing else in the project shows the
// rect and the pixels it was cut from in the same picture.

let labChar = 0, labAnim = 0, labFrame = 0, labPlay = true, labT = 0;
let labSkin = -1, labZoom = 2, labAnimTop = 0;
const LAB = {
  CHAR_X: 16, CHAR_W: 158, LIST_Y: 74, CHAR_PITCH: 22,
  ANIM_X: 182, ANIM_W: 178, ANIM_PITCH: 20, ANIM_ROWS: 26,
  VIEW_X: 368, VIEW_W: 896,
  PLAY_Y: 56, PLAY_H: 248,
  STRIP_Y: 312, STRIP_H: 120,
  SHEET_Y: 440, SHEET_H: 200,
  FOOT_Y: 652,
};

// Which animation names does this fighter's own definition ask for? drawAtlasFrame falls
// back to 'idle' for a key the atlas lacks, so a missing key is invisible in play -- the
// fighter just does the wrong thing. Walking the char def is how check_anims.py finds
// these offline; doing it at runtime means the list cannot drift from the code.
function labWantedAnims(id) {
  const out = new Set(), seen = new Set();
  (function walk(o, depth) {
    if (!o || typeof o !== 'object' || depth > 6 || seen.has(o)) return;
    seen.add(o);
    for (const k in o) {
      const v = o[k];
      if (k === 'anim' && typeof v === 'string') out.add(v);
      else if (v && typeof v === 'object') walk(v, depth + 1);
    }
  })(CHARS[id], 0);
  return out;
}
// Every animation this fighter has or is asked for, in one list. Atlas keys first in their
// own order, then anything the engine wants that is missing -- those sort to the bottom
// where they read as the exception they are.
function labAnimList(id) {
  const at = atlases[id];
  const have = at ? Object.keys(at.data.anims) : [];
  const want = labWantedAnims(id);
  const missing = [];
  want.forEach(a => { if (have.indexOf(a) < 0) missing.push(a); });
  return { have, missing, all: have.concat(missing.sort()) };
}
function labCurAnim() {
  const id = ROSTER[labChar];
  const l = labAnimList(id);
  return l.all[Math.min(labAnim, l.all.length - 1)] || 'idle';
}
function labFrames() {
  const at = atlases[ROSTER[labChar]];
  const a = labCurAnim();
  return (at && at.data.anims[a]) || [];
}

// Measure a frame against the sheet it was cut from. The first version of this flagged
// any frame whose ink touched the rect edge and lit up 94% of the roster -- because these
// atlases are TIGHT-TRIMMED, so ink touching the edge is what a correct rect looks like.
//
// The signal that actually means "cut through the figure" is ink that CONTINUES past the
// edge: a pixel on the frame's boundary whose neighbour just outside the rect is also ink.
// A real silhouette edge has transparency outside it; a severed arm does not. That test
// needs the sheet around the rect, not just the rect, so the read is padded.
const labBounds = {};
let labCv = null, labCx = null;
const LAB_PAD = 2;
function frameBounds(id, anim, i) {
  const key = id + '|' + anim + '|' + i;
  if (labBounds[key]) return labBounds[key];
  const at = atlases[id];
  const f = at && at.data.anims[anim] && at.data.anims[anim][i];
  if (!f || !at.img) return null;
  let r = null;
  try {
    if (!labCv) { labCv = document.createElement('canvas'); labCx = labCv.getContext('2d', { willReadFrequently: true }); }
    const rx = Math.max(0, f.x - LAB_PAD), ry = Math.max(0, f.y - LAB_PAD);
    const rw = Math.min(at.img.width, f.x + f.w + LAB_PAD) - rx;
    const rh = Math.min(at.img.height, f.y + f.h + LAB_PAD) - ry;
    const ox = f.x - rx, oy = f.y - ry;          // where the rect sits inside the padded read
    labCv.width = rw; labCv.height = rh;
    labCx.clearRect(0, 0, rw, rh);
    labCx.drawImage(at.img, rx, ry, rw, rh, 0, 0, rw, rh);
    const d = labCx.getImageData(0, 0, rw, rh).data;
    const A = (x, y) => (x < 0 || y < 0 || x >= rw || y >= rh) ? 0 : d[(y * rw + x) * 4 + 3];
    let x0 = f.w, y0 = f.h, x1 = -1, y1 = -1, ink = 0;
    for (let y = 0; y < f.h; y++) {
      for (let x = 0; x < f.w; x++) {
        if (A(ox + x, oy + y) > 16) {
          ink++;
          if (x < x0) x0 = x;
          if (x > x1) x1 = x;
          if (y < y0) y0 = y;
          if (y > y1) y1 = y;
        }
      }
    }
    // how many pixels of the figure run straight off each edge
    let cutL = 0, cutR = 0, cutT = 0, cutB = 0;
    for (let y = 0; y < f.h; y++) {
      if (A(ox, oy + y) > 16 && A(ox - 1, oy + y) > 16) cutL++;
      if (A(ox + f.w - 1, oy + y) > 16 && A(ox + f.w, oy + y) > 16) cutR++;
    }
    for (let x = 0; x < f.w; x++) {
      if (A(ox + x, oy) > 16 && A(ox + x, oy - 1) > 16) cutT++;
      if (A(ox + x, oy + f.h - 1) > 16 && A(ox + x, oy + f.h) > 16) cutB++;
    }
    r = (x1 < 0)
      ? { empty: true, l: 0, rr: 0, t: 0, b: 0, w: 0, h: 0, ink: 0, cut: 0, cutL: 0, cutR: 0, cutT: 0, cutB: 0 }
      : { empty: false, l: x0, rr: f.w - 1 - x1, t: y0, b: f.h - 1 - y1,
          w: x1 - x0 + 1, h: y1 - y0 + 1, ink: ink,
          cutL: cutL, cutR: cutR, cutT: cutT, cutB: cutB,
          cut: Math.max(cutL, cutR, cutT, cutB) };
  } catch (e) { r = { err: true }; }
  labBounds[key] = r;
  return r;
}
// Which edge is doing the cutting, for the footer -- "it is clipped" is not actionable,
// "six pixels run off the right edge" tells you which way to widen the cell.
function labCutSide(b) {
  if (!b || b.err || b.empty) return '';
  const m = b.cut;
  if (b.cutR === m) return 'right';
  if (b.cutL === m) return 'left';
  if (b.cutT === m) return 'top';
  return 'bottom';
}
// Rect-only checks -- no pixels, so these are cheap enough to run for every animation in
// the list on every frame. `dupe` is the one that catches a slice script emitting the same
// cell twice; `outlier` catches a rect that grabbed a neighbouring cell's worth of width.
// W?/H? are SOFT: on a tight-trimmed atlas the rect follows the pose, so a swing frame is
// legitimately much wider than an idle one. At a 30% threshold they fired on 168 frames and
// buried the 17 that were actually cut, so they sit at 50% and render as a dim marker
// rather than a warning. LAB_HARD is the set worth acting on.
const LAB_HARD = { CUT: 1, AIR: 1, DUPE: 1, EMPTY: 1 };
function labRectFlags(frames) {
  const flags = frames.map(() => '');
  if (!frames.length) return flags;
  const ws = frames.map(f => f.w).slice().sort((a, b) => a - b);
  const hs = frames.map(f => f.h).slice().sort((a, b) => a - b);
  const mw = ws[ws.length >> 1], mh = hs[hs.length >> 1];
  frames.forEach((f, i) => {
    const p = frames[i - 1];
    if (p && p.x === f.x && p.y === f.y && p.w === f.w && p.h === f.h) flags[i] = 'DUPE';
    else if (mw && Math.abs(f.w - mw) / mw > 0.5) flags[i] = 'W?';
    else if (mh && Math.abs(f.h - mh) / mh > 0.5) flags[i] = 'H?';
  });
  return flags;
}
// How many frames of one animation carry a flag worth acting on. Reads through the bounds
// cache, so the first look at a fighter pays for the pixels once and every frame after is
// a map lookup.
function labHardCount(id, anim) {
  const at = atlases[id];
  const fr = at && at.data.anims[anim];
  if (!fr) return 0;
  const rf = labRectFlags(fr), pf = labPixFlags(id, anim, fr);
  let n = 0;
  for (let i = 0; i < fr.length; i++) if (LAB_HARD[pf[i] || rf[i]]) n++;
  return n;
}
// The whole-roster pass, run on demand rather than on entry: every fighter's every frame is
// ~2000 getImageData calls and a second or two of work, which is fine to wait for once and
// not fine to do inside a draw. Results land in the fighter list as counts.
let labSweep = null;
function labRunSweep() {
  const out = {};
  for (const id of ROSTER) {
    const at = atlases[id];
    if (!at) { out[id] = { hard: 0, miss: 0, anims: [] }; continue; }
    const list = labAnimList(id);
    let hard = 0;
    const anims = [];
    for (const a of list.have) {
      const n = labHardCount(id, a);
      if (n) { hard += n; anims.push(a); }
    }
    out[id] = { hard: hard, miss: list.missing.length, anims: anims };
  }
  labSweep = out;
}
// The pixel checks, for the animation on screen only. CUT is the one that matters: the
// figure carries on past the rect, so the cell was cut through it. The threshold is 3
// rather than 1 because a pixel or two of anti-aliased fringe crossing the line is normal
// on these sheets and flagging it would bury the real cuts.
const LAB_CUT_MIN = 3;
function labPixFlags(id, anim, frames) {
  return frames.map((f, i) => {
    const b = frameBounds(id, anim, i);
    if (!b || b.err) return '';
    if (b.empty) return 'EMPTY';
    if (b.cut >= LAB_CUT_MIN) return 'CUT';
    if (b.l + b.rr > f.w * 0.45 || b.t + b.b > f.h * 0.45) return 'AIR';
    return '';
  });
}

function updateAnimLab() {
  frame++;
  if (menuBack()) { screen = 'mode'; return; }
  const id = ROSTER[labChar];
  const list = labAnimList(id);
  const holdMech = devHeld('kb1', 'mech') || devHeld('kb2', 'mech') ||
                   (padCur[0] && padCur[0].mech) || (padCur[1] && padCur[1].mech);
  if (holdMech) {
    // the mechanic key is the shift: hold it and ▲▼ walks the roster instead
    if (anyRepeat('up'))   { labChar = (labChar + ROSTER.length - 1) % ROSTER.length; labAnim = 0; labFrame = 0; labAnimTop = 0; sfx('menumove'); }
    if (anyRepeat('down')) { labChar = (labChar + 1) % ROSTER.length; labAnim = 0; labFrame = 0; labAnimTop = 0; sfx('menumove'); }
  } else {
    if (anyRepeat('up'))   { labAnim = (labAnim + list.all.length - 1) % list.all.length; labFrame = 0; sfx('menumove'); }
    if (anyRepeat('down')) { labAnim = (labAnim + 1) % list.all.length; labFrame = 0; sfx('menumove'); }
  }
  const frames = labFrames();
  if (anyRepeat('left'))  { labPlay = false; labFrame = (labFrame + Math.max(1, frames.length) - 1) % Math.max(1, frames.length); sfx('menumove'); }
  if (anyRepeat('right')) { labPlay = false; labFrame = (labFrame + 1) % Math.max(1, frames.length); sfx('menumove'); }
  if (anyTap('light'))   { labPlay = !labPlay; sfx('menupick'); }
  if (anyTap('shield'))  { const n = skinsFor(ROSTER[labChar]).length; labSkin = ((labSkin + 2) % (n + 1) + (n + 1)) % (n + 1) - 1; sfx('menupick'); }
  if (anyTap('special')) { labZoom = labZoom >= 6 ? 1 : labZoom + 1; sfx('menupick'); }
  if (anyTap('start'))   { labRunSweep(); sfx('lock'); }

  // keep the animation list scrolled to the cursor
  if (labAnim < labAnimTop) labAnimTop = labAnim;
  if (labAnim >= labAnimTop + LAB.ANIM_ROWS) labAnimTop = labAnim - LAB.ANIM_ROWS + 1;

  if (labPlay && frames.length) {
    const at = atlases[ROSTER[labChar]];
    const fps = ((at && at.data.fps && at.data.fps[labCurAnim()]) || 10) * ANIM_SPEED;
    labT++;
    labFrame = Math.floor(labT * fps / 60) % frames.length;
  } else {
    labT = 0;
  }
  if (labFrame >= frames.length) labFrame = 0;
}

function drawAnimLab() {
  ctx.fillStyle = '#0b0b12';
  ctx.fillRect(0, 0, W, H);
  const id = ROSTER[labChar];
  const c = CHARS[id];
  const at = atlases[id];
  const list = labAnimList(id);
  const anim = labCurAnim();
  const missing = list.missing.indexOf(anim) >= 0;
  const frames = labFrames();
  const pal = skinPal(id, c.pal, labSkin);
  const img = (skinSheets[id] && labSkin >= 0 && skinSheets[id][labSkin + 1]) ? skinSheets[id][labSkin + 1] : (at && at.img);

  // ---- header ----
  ctx.textAlign = 'left';
  ctx.fillStyle = '#40ff90'; ctx.font = 'bold 20px Courier New';
  ctx.fillText('ANIMATION LAB', LAB.CHAR_X, 32);
  ctx.textAlign = 'right';
  ctx.fillStyle = pal.main; ctx.font = 'bold 18px Courier New';
  ctx.fillText(c.name.toUpperCase() + '  ·  ' + anim + (missing ? '  (MISSING)' : ''), W - 16, 32);
  ctx.textAlign = 'left';
  ctx.strokeStyle = 'rgba(255,255,255,0.14)'; ctx.lineWidth = 1;
  ctx.beginPath(); ctx.moveTo(16, 44); ctx.lineTo(W - 16, 44); ctx.stroke();

  // ---- fighter list ----
  ctx.fillStyle = 'rgba(255,255,255,0.03)';
  ctx.fillRect(LAB.CHAR_X, LAB.LIST_Y - 16, LAB.CHAR_W, ROSTER.length * LAB.CHAR_PITCH + 20);
  // the two column headers sit 8px apart, so they carry a word each and the key hints
  // live in the footer legend -- spelled out here they ran straight into one another
  ctx.fillStyle = '#666'; ctx.font = '10px Courier New';
  ctx.fillText('FIGHTER', LAB.CHAR_X + 4, LAB.LIST_Y - 4);
  if (labSweep) {
    ctx.textAlign = 'right';
    ctx.fillStyle = '#8a6a4a';
    ctx.fillText('✖keys ✂cuts', LAB.CHAR_X + LAB.CHAR_W - 4, LAB.LIST_Y - 4);
    ctx.textAlign = 'left';
  }
  ROSTER.forEach((cid, i) => {
    const y = LAB.LIST_Y + 8 + i * LAB.CHAR_PITCH;
    const on = i === labChar;
    if (on) { ctx.fillStyle = hexA(pal.main, 0.28); ctx.fillRect(LAB.CHAR_X, y - 12, LAB.CHAR_W, LAB.CHAR_PITCH - 2); }
    // a fighter with any animation the engine wants but the atlas lacks is flagged in the
    // roster list, so you do not have to open all 23 to find the broken one
    const miss = labAnimList(cid).missing.length;
    const swept = labSweep && labSweep[cid];
    const bad = miss || (swept && swept.hard);
    ctx.fillStyle = on ? '#fff' : (bad ? '#ff7070' : '#8a8a98');
    ctx.font = (on ? 'bold ' : '') + '12px Courier New';
    ctx.fillText(shortName(cid), LAB.CHAR_X + 6, y + 2);
    if (bad) {
      ctx.textAlign = 'right';
      ctx.fillStyle = '#ff5050'; ctx.font = 'bold 10px Courier New';
      // "missing keys / cut frames" -- the second number only exists once you have swept
      ctx.fillText((miss ? '\u2716' + miss : '') + (swept && swept.hard ? ' \u2702' + swept.hard : ''),
                   LAB.CHAR_X + LAB.CHAR_W - 5, y + 2);
      ctx.textAlign = 'left';
    }
  });

  // ---- animation list ----
  ctx.fillStyle = 'rgba(255,255,255,0.03)';
  ctx.fillRect(LAB.ANIM_X, LAB.LIST_Y - 16, LAB.ANIM_W, LAB.ANIM_ROWS * LAB.ANIM_PITCH + 20);
  ctx.fillStyle = '#666'; ctx.font = '10px Courier New';
  ctx.fillText('ANIMATION', LAB.ANIM_X + 4, LAB.LIST_Y - 4);
  ctx.textAlign = 'right';
  ctx.fillText(list.all.length + ' keys', LAB.ANIM_X + LAB.ANIM_W - 4, LAB.LIST_Y - 4);
  ctx.textAlign = 'left';
  for (let k = 0; k < LAB.ANIM_ROWS; k++) {
    const i = labAnimTop + k;
    if (i >= list.all.length) break;
    const a = list.all[i];
    const y = LAB.LIST_Y + 8 + k * LAB.ANIM_PITCH;
    const on = i === labAnim;
    const gone = list.missing.indexOf(a) >= 0;
    if (on) { ctx.fillStyle = hexA(pal.main, 0.28); ctx.fillRect(LAB.ANIM_X, y - 11, LAB.ANIM_W, LAB.ANIM_PITCH - 2); }
    ctx.fillStyle = gone ? '#ff6060' : on ? '#fff' : '#8a8a98';
    ctx.font = (on ? 'bold ' : '') + '12px Courier New';
    ctx.fillText(a, LAB.ANIM_X + 6, y + 2);
    ctx.textAlign = 'right';
    if (gone) {
      ctx.fillStyle = '#ff5050'; ctx.font = 'bold 10px Courier New';
      ctx.fillText('none', LAB.ANIM_X + LAB.ANIM_W - 5, y + 2);
    } else {
      const fr = at.data.anims[a];
      const hard = labHardCount(id, a);
      ctx.fillStyle = hard ? '#ff8040' : '#55555f'; ctx.font = '10px Courier New';
      ctx.fillText((hard ? '\u2702' + hard + '  ' : '') + fr.length + 'f', LAB.ANIM_X + LAB.ANIM_W - 5, y + 2);
    }
    ctx.textAlign = 'left';
  }

  const vx = LAB.VIEW_X, vw = LAB.VIEW_W;
  if (missing || !frames.length || !img) {
    ctx.fillStyle = 'rgba(255,60,60,0.10)';
    ctx.fillRect(vx, LAB.PLAY_Y, vw, LAB.PLAY_H);
    ctx.strokeStyle = '#ff5050'; ctx.lineWidth = 2;
    ctx.strokeRect(vx, LAB.PLAY_Y, vw, LAB.PLAY_H);
    ctx.textAlign = 'center';
    ctx.fillStyle = '#ff6060'; ctx.font = 'bold 20px Courier New';
    ctx.fillText(missing ? 'NO SUCH ANIMATION IN THE ATLAS' : 'NO FRAMES', vx + vw / 2, LAB.PLAY_Y + 110);
    ctx.fillStyle = '#c88'; ctx.font = '12px Courier New';
    ctx.fillText(missing ? "the engine asks " + c.name + " for '" + anim + "' — at runtime this silently draws idle instead"
                         : 'the atlas lists this key with an empty frame array',
                 vx + vw / 2, LAB.PLAY_Y + 136);
    ctx.textAlign = 'left';
    drawAnimLabFooter(id, anim, frames, missing);
    return;
  }

  const f = frames[Math.min(labFrame, frames.length - 1)];
  const rectFlags = labRectFlags(frames);
  const pixFlags = labPixFlags(id, anim, frames);
  const b = frameBounds(id, anim, labFrame);

  // ---- playback ----
  ctx.fillStyle = 'rgba(255,255,255,0.03)';
  ctx.fillRect(vx, LAB.PLAY_Y, vw, LAB.PLAY_H);
  const groundY = LAB.PLAY_Y + LAB.PLAY_H - 26;
  const cx = vx + vw / 2;
  ctx.strokeStyle = 'rgba(255,255,255,0.18)'; ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(vx + 8, groundY + 0.5); ctx.lineTo(vx + vw - 8, groundY + 0.5);
  ctx.moveTo(cx + 0.5, LAB.PLAY_Y + 6); ctx.lineTo(cx + 0.5, groundY);
  ctx.stroke();
  const s0 = (at.data.scale || 1) * animScale(at, anim);
  const fit = Math.min((LAB.PLAY_H - 44) / (f.h * s0), 3);
  const s = s0 * Math.max(1, fit);
  const ax = (f.ax === undefined ? 0.5 : f.ax);
  const dx = cx - f.w * s * ax, dy = groundY - f.h * s;
  // the previous frame, ghosted: a frame that jumps out of line with the one before it is
  // far easier to see against it than by remembering what it looked like
  if (frames.length > 1) {
    const pf = frames[(labFrame + frames.length - 1) % frames.length];
    const pax = (pf.ax === undefined ? 0.5 : pf.ax);
    ctx.globalAlpha = 0.22;
    ctx.drawImage(img, pf.x, pf.y, pf.w, pf.h, cx - pf.w * s * pax, groundY - pf.h * s, pf.w * s, pf.h * s);
    ctx.globalAlpha = 1;
  }
  ctx.drawImage(img, f.x, f.y, f.w, f.h, dx, dy, f.w * s, f.h * s);
  ctx.strokeStyle = 'rgba(90,200,255,0.55)'; ctx.lineWidth = 1;
  ctx.strokeRect(dx + 0.5, dy + 0.5, f.w * s - 1, f.h * s - 1);       // the rect
  if (b && !b.empty && !b.err) {                                      // where the ink is
    ctx.strokeStyle = (pixFlags[labFrame] === 'CUT') ? '#ff4040' : '#40ff90';
    ctx.strokeRect(dx + b.l * s + 0.5, dy + b.t * s + 0.5, b.w * s - 1, b.h * s - 1);
  }
  ctx.fillStyle = '#ffd040';
  ctx.fillRect(cx - 4, groundY - 1, 9, 3);
  ctx.fillRect(cx - 1, groundY - 5, 3, 11);
  ctx.fillStyle = '#777'; ctx.font = '10px Courier New';
  ctx.fillText(labPlay ? '▶ playing — Z/A pause' : '❚❚ paused — ◀▶ step, Z/A play', vx + 8, LAB.PLAY_Y + 16);
  ctx.textAlign = 'right';
  ctx.fillText('scale ×' + s.toFixed(2) + '   skin ' + skinName(id, labSkin) + ' (C/LB)', vx + vw - 8, LAB.PLAY_Y + 16);
  ctx.textAlign = 'left';

  // ---- filmstrip ----
  ctx.fillStyle = 'rgba(255,255,255,0.03)';
  ctx.fillRect(vx, LAB.STRIP_Y, vw, LAB.STRIP_H);
  const cellW = Math.min(96, Math.floor((vw - 8) / Math.max(1, frames.length)) - 4);
  const cellH = LAB.STRIP_H - 30;
  frames.forEach((fr, i) => {
    const bx = vx + 6 + i * (cellW + 4), by = LAB.STRIP_Y + 6;
    if (bx + cellW > vx + vw - 4) return;
    const on = i === labFrame;
    const flag = pixFlags[i] || rectFlags[i];
    const isHard = !!LAB_HARD[flag];
    ctx.fillStyle = on ? hexA(pal.main, 0.26) : 'rgba(0,0,0,0.30)';
    ctx.fillRect(bx, by, cellW, cellH);
    const fs = Math.min(cellW / fr.w, (cellH - 12) / fr.h);
    ctx.drawImage(img, fr.x, fr.y, fr.w, fr.h,
                  bx + cellW / 2 - fr.w * fs / 2, by + cellH - 12 - fr.h * fs, fr.w * fs, fr.h * fs);
    ctx.strokeStyle = isHard ? '#ff8040' : on ? pal.main : 'rgba(255,255,255,0.10)';
    ctx.lineWidth = on ? 2 : 1;
    ctx.strokeRect(bx + 0.5, by + 0.5, cellW - 1, cellH - 1);
    ctx.textAlign = 'center';
    ctx.fillStyle = on ? '#fff' : '#7a7a86'; ctx.font = 'bold 10px Courier New';
    ctx.fillText(String(i), bx + cellW / 2, by + cellH - 2);
    if (flag) {
      ctx.fillStyle = isHard ? '#ff8040' : '#55555f';
      ctx.font = (isHard ? 'bold ' : '') + '9px Courier New';
      ctx.fillText(flag, bx + cellW / 2, by + 10);
    }
    ctx.textAlign = 'left';
  });
  ctx.fillStyle = '#666'; ctx.font = '10px Courier New';
  ctx.fillText('FRAMES ' + frames.length + '   ·   fps ' + ((at.data.fps && at.data.fps[anim]) || 10) +
               '   ·   CUT = the figure carries on past the rect   AIR = rect is mostly empty   DUPE = same rect as the frame before',
               vx + 6, LAB.STRIP_Y + LAB.STRIP_H - 6);

  // ---- sheet view: the rect, on the pixels it was cut from ----
  ctx.fillStyle = 'rgba(0,0,0,0.45)';
  ctx.fillRect(vx, LAB.SHEET_Y, vw, LAB.SHEET_H);
  // the caption had been painting on top of the sheet, which is the one place on this
  // screen where every pixel is evidence -- it gets its own strip and the image starts below
  const capH = 16;
  const imgY = LAB.SHEET_Y + capH, imgH = LAB.SHEET_H - capH;
  const z = labZoom;
  const sw = vw / z, sh = imgH / z;
  let sx = f.x + f.w / 2 - sw / 2, sy = f.y + f.h / 2 - sh / 2;
  sx = Math.max(0, Math.min(img.width - sw, sx));
  sy = Math.max(0, Math.min(img.height - sh, sy));
  const smooth = ctx.imageSmoothingEnabled;
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(img, sx, sy, sw, sh, vx, imgY, vw, imgH);
  ctx.imageSmoothingEnabled = smooth;
  const toX = px => vx + (px - sx) * z, toY = py => imgY + (py - sy) * z;
  // every other frame of this animation that falls in view, so a rect that has drifted off
  // its neighbours' grid shows up as the one that does not line up
  ctx.lineWidth = 1;
  frames.forEach((fr, i) => {
    if (i === labFrame) return;
    ctx.strokeStyle = 'rgba(90,200,255,0.30)';
    ctx.strokeRect(toX(fr.x) + 0.5, toY(fr.y) + 0.5, fr.w * z, fr.h * z);
  });
  ctx.strokeStyle = '#ffd040'; ctx.lineWidth = 2;
  ctx.strokeRect(toX(f.x), toY(f.y), f.w * z, f.h * z);
  if (b && !b.empty && !b.err) {
    ctx.strokeStyle = (pixFlags[labFrame] === 'CUT') ? '#ff4040' : 'rgba(64,255,144,0.75)';
    ctx.lineWidth = 1;
    ctx.strokeRect(toX(f.x + b.l) + 0.5, toY(f.y + b.t) + 0.5, b.w * z, b.h * z);
  }
  ctx.fillStyle = 'rgba(0,0,0,0.75)';
  ctx.fillRect(vx, LAB.SHEET_Y, vw, capH);
  ctx.fillStyle = '#8a8a98'; ctx.font = '10px Courier New';
  ctx.fillText('SHEET  ' + img.width + '×' + img.height + '   zoom ×' + z + ' (X)   yellow = this frame\'s rect · blue = the other frames of this animation · green = the ink',
               vx + 6, LAB.SHEET_Y + 11);

  drawAnimLabFooter(id, anim, frames, false, f, b, pixFlags[labFrame] || rectFlags[labFrame]);
}

function drawAnimLabFooter(id, anim, frames, missing, f, b, flag) {
  const y = LAB.FOOT_Y;
  ctx.strokeStyle = 'rgba(255,255,255,0.14)'; ctx.lineWidth = 1;
  ctx.beginPath(); ctx.moveTo(16, y - 10); ctx.lineTo(W - 16, y - 10); ctx.stroke();
  ctx.textAlign = 'left';
  ctx.font = '11px Courier New';
  if (f) {
    ctx.fillStyle = '#9a9aa8';
    ctx.fillText('FRAME ' + labFrame + '/' + (frames.length - 1) +
                 '    rect x' + f.x + ' y' + f.y + ' w' + f.w + ' h' + f.h +
                 '    ax ' + (f.ax === undefined ? '0.50 (default)' : f.ax.toFixed(3)), 16, y + 4);
    if (b && !b.err && !b.empty) {
      ctx.fillStyle = flag === 'CUT' ? '#ff6060' : flag === 'AIR' ? '#ffb040' : '#6a9a7a';
      ctx.fillText('INK ' + b.w + '×' + b.h + '   margins  L' + b.l + ' R' + b.rr + ' T' + b.t + ' B' + b.b +
                   '   bleed  L' + b.cutL + ' R' + b.cutR + ' T' + b.cutT + ' B' + b.cutB +
                   (flag ? '    ← ' + (flag === 'CUT' ? b.cut + 'px of the figure runs off the ' + labCutSide(b) + ' edge — widen this cell'
                                     : flag === 'AIR' ? 'rect is mostly empty — the cut is off-centre or too big'
                                     : flag === 'DUPE' ? 'identical rect to the previous frame'
                                     : 'unusual size for this animation') : ''), 16, y + 20);
    } else if (b && b.empty) {
      ctx.fillStyle = '#ff6060';
      ctx.fillText('INK none — this rect is entirely transparent', 16, y + 20);
    }
  }
  ctx.fillStyle = '#5a5a66'; ctx.font = '10px Courier New';
  ctx.fillText('▲▼ animation  ·  R-SHIFT/Y + ▲▼ fighter  ·  ◀▶ step frame  ·  Z/A play-pause  ·  C/LB skin  ·  X sheet zoom  ·  ENTER/START sweep the roster  ·  ESC/B back',
               16, y + 38);
}

// ---------------- MAIN LOOP ----------------
function loop() {
  // Sample every device once, before anything reads one. Pad edges are computed here
  // rather than by each reader, and the hold counters the menu key-repeat runs off are
  // advanced here too -- so the same frame means the same thing to everyone looking at it.
  samplePads();
  sampleKeys();
  // A pad press is a gesture too, and for a controller player it is the ONLY one they
  // will ever make -- without this the audio context never starts for them.
  for (let i = 0; i < PAD_MAX; i++) if (padTap[i] && (padTap[i].light || padTap[i].start)) { audioGesture(); break; }
  bgmForScreen();
  bgmTick();
  if (screen === 'mode') { updateMode(); drawModeScreen(); }
  else if (screen === 'anim') { updateAnimLab(); drawAnimLab(); }
  else if (screen === 'select') { updateSelect(); drawSelectScreen(); }
  else { updateFight(); drawFightScreen(); }
  for (const k in pressed) pressed[k] = false;
  requestAnimationFrame(loop);
}
loop();
