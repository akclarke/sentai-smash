'use strict';
// Zenkaizer -- KIKAINOID GEAR. roster_test only proves the matchups do not crash and that
// a KO eventually happens; it would pass just as happily on a fighter whose entire kit was
// inert. These are the mechanics themselves:
//
//   * the gear swap picks a Kikainoid by DIRECTION, on a 15-frame cooldown
//   * each gear re-points the NORMALS (damage, hitstop, recovery, float, shield-break)
//     and re-arms X and SIDE+X with that Kikainoid's specials
//   * the ZenKaiju gauge builds in neutral and off combat
//   * R-SHIFT+C at 100% installs Super Zenkaizer: weight, damage taken, armour, Tenlance
//   * the Rainbow Platform Vault puts a real solid on the stage and takes it off again
//   * Secchan Alert absorbs a hit and dizzies the attacker; Magine Illusion teleports
//   * Z+X at 100% is the finisher, and installs the armour with it
//
// The platform check is the one worth keeping longest: the vault mutates the global
// PLATFORMS list, so a leak there would follow the stage into every later match.
const fs = require('fs'), path = require('path'), vm = require('vm');
const noop = () => {};
function mk() {
  return new Proxy({ canvas: {} }, {
    get(t, k) {
      if (k === 'createLinearGradient' || k === 'createRadialGradient') return () => ({ addColorStop: noop });
      if (k === 'measureText') return () => ({ width: 10 });
      if (k === 'getImageData') return (x, y, w, h) => ({ data: new Uint8ClampedArray(Math.max(4, w * h * 4)), width: w, height: h });
      if (k in t) return t[k]; return noop;
    }, set(t, k, v) { t[k] = v; return true; }
  });
}
const listeners = {};
global.window = global;
global.addEventListener = (e, f) => { (listeners[e] = listeners[e] || []).push(f); };
global.removeEventListener = noop; global.requestAnimationFrame = noop;
Object.defineProperty(global, 'navigator', { value: { getGamepads: () => [] }, configurable: true });
global.document = {
  getElementById: () => ({ getContext: () => mk(), width: 1280, height: 720, style: {} }),
  createElement: () => ({ getContext: () => mk(), width: 0, height: 0, style: {} }), addEventListener: noop
};
global.fetch = () => Promise.reject(new Error('no fetch'));
global.Image = class {
  constructor() { this.width = 64; this.height = 64; }
  set src(v) { this._s = v; if (this.onload) setImmediate(() => this.onload()); }
  get src() { return this._s; }
};
const dir = __dirname;
vm.runInThisContext(fs.readFileSync(path.join(dir, 'atlases.js'), 'utf8'), { filename: 'atlases.js' });
vm.runInThisContext(fs.readFileSync(path.join(dir, 'game.js'), 'utf8'), { filename: 'game.js' });
setImmediate(() => setImmediate(() => {
  const b = fs.readFileSync(__filename, 'utf8');
  vm.runInThisContext(b.slice(b.lastIndexOf('function run()')) + '\nrun();', { filename: 'body.js' });
}));

function run() {
  let fails = 0;
  const check = (n, c, x) => {
    if (c) console.log('  ok  ' + n);
    else { console.log('  FAIL ' + n + (x ? ' :: ' + x : '')); fails++; }
  };
  const tick = (n = 1) => { for (let i = 0; i < n; i++) updateFight(); };
  // Put him on the deck, idle, with everything off cooldown.
  // `hitstop` is a GLOBAL and updateFight burns a frame doing nothing while it is set,
  // so a block that called applyHit directly would otherwise stall every tick() in the
  // block after it. Clearing it here is what makes the blocks independent.
  const reset = () => {
    fighterCount = 2; mode = 'watch'; cursors = [ROSTER.indexOf('zenkaiser'), 1, 0, 0];
    locked = [true, true, true, true]; skinSel = [-1, -1, -1, -1];
    startFight();
    countdown = 0; hitstop = 0; shake = 0;
    const p = players[0], q = players[1];
    for (const x of [p, q]) {
      x.cpu = false; x.atk = null; x.hitstun = 0; x.stunT = 0; x.invuln = 0;
      x.y = PLATFORMS[0].y; x.grounded = true; x.vy = 0; x.vx = 0;
      x.spCool = x.spCool2 = x.spCool3 = x.spCoolU = x.spCoolK = 0;
    }
    p.x = 500; q.x = 620; p.facing = 1; q.facing = -1;
    return [p, q];
  };
  const gearIdx = id => ZEN_GEARS.findIndex(g => g.id === id);

  console.log('== registration ==');
  {
    check('on the roster', ROSTER.includes('zenkaiser'));
    // 25 since the v3 sheets' RyusoulRed (Koh) joined as a fighter of his own -- he was
    // ADDED beside `ryusoul` rather than replacing him, so the roster grew by one.
    check('roster is 25 with him on it', ROSTER.length === 25, 'len ' + ROSTER.length);
    check('atlas loaded', !!atlases.zenkaiser);
    const A = atlases.zenkaiser.data.anims;
    const need = ['idle', 'walk', 'run', 'light1', 'light2', 'light3', 'heavy', 'uptilt',
                  'nair', 'fair', 'bair', 'uair', 'dair', 'block', 'hurt', 'downed', 'getup',
                  'geartlinger', 'crank', 'vault', 'secchan',
                  'juranjab', 'juransword', 'juranshield',
                  'gaonjab', 'gaonclaw', 'gaonfang',
                  'maginejab', 'fortune', 'illusion',
                  'vroonjab', 'pickhammer', 'turbodash',
                  'superup', 'superidle', 'superrun', 'lance1', 'lance2', 'lance3',
                  'lanceheavy', 'superblock', 'superhurt', 'superbuster', 'kaijudrill',
                  'superkick'];
    check('every kit anim is populated', need.every(a => A[a] && A[a].length),
          need.filter(a => !(A[a] && A[a].length)).join(','));
    const fx = ['zen_bullet', 'zenradar', 'zenslash', 'zenclaw', 'zenstar', 'zensmoke',
                'zenrubble', 'zenvroon', 'zendrill', 'zenlance', 'zenspiral',
                'zenbuckle', 'zenbucklelit',
                'zengearjuran', 'zengeargaon', 'zengearmagine', 'zengearvroon'];
    check('every fx sprite is loaded', fx.every(n => fxSprites[n]),
          fx.filter(n => !fxSprites[n]).join(','));
    check('five Kikainoid gears', ZEN_GEARS.length === 5);
    check('the state bag carries every field the guide names', (() => {
      const [p] = reset();
      const m = p.mech;
      return m.type === 'kikai_gear' && m.gearState === 'base' && m.swapCd === 0 &&
             m.secchanParry === false && m.superTimer === 0 && m.swordHits === 0;
    })());
  }

  console.log('== Kikainoid Gear swap ==');
  {
    const [p] = reset();
    const dirs = [
      [{}, 'base'], [{ down: true }, 'juran'], [{ right: true }, 'gaon'],
      [{ up: true }, 'magine'], [{ left: true }, 'vroon'],
    ];
    let allOk = true; const seen = [];
    for (const [inp, id] of dirs) {
      p.mech.swapCd = 0;
      // never already wearing the target, so every swap is a real one
      p.mech.gearIdx = id === 'base' ? 1 : 0;
      p.mech.gearState = ZEN_GEARS[p.mech.gearIdx].id;
      mechAction(p, inp);
      seen.push(p.mech.gearState);
      if (p.mech.gearState !== id) allOk = false;
    }
    check('R-SHIFT+direction slots each gear', allOk, seen.join(','));
    check('gearState and gearIdx never disagree',
          ZEN_GEARS[p.mech.gearIdx].id === p.mech.gearState);
    p.mech.swapCd = 0; zenSetGear(p, 0, true);
    mechAction(p, { down: true });
    check('a swap sets the 15f cooldown', p.mech.swapCd === ZEN_SWAP_COOL, 'cd ' + p.mech.swapCd);
    const before = p.mech.gearIdx;
    check('a swap on cooldown is refused', mechAction(p, { up: true }) === false &&
          p.mech.gearIdx === before);
    p.mech.swapCd = 0;
    check('slotting the gear already worn is refused', mechAction(p, { down: true }) === false);
    p.mech.swapCd = 0;
    check('R-SHIFT alone ejects back to base',
          mechAction(p, {}) === true && p.mech.gearState === 'base');
    p.mech.swapCd = 0;
    tick(ZEN_SWAP_COOL + 2);
    check('the cooldown ticks itself back down', p.mech.swapCd === 0, 'cd ' + p.mech.swapCd);
  }

  console.log('== the gears re-point the normals ==');
  {
    const [p] = reset();
    // JURAN: +12% melee and 4 extra frames of hitstop
    zenSetGear(p, gearIdx('juran'), true);
    p.atk = { kind: 'light', def: CHARS.zenkaiser.combo[0] };
    check('Juran swings 12% harder in melee', Math.abs(dmgMul(p) - ZEN_JURAN_DMG) < 1e-9,
          'mul ' + dmgMul(p));
    p.atk = { kind: 'special', def: Object.assign({ _proj: true }, CHARS.zenkaiser.neutral) };
    check('...but not on the Geartlinger rounds', Math.abs(dmgMul(p) - 1) < 1e-9);
    p.atk = null;
    check('Juran adds hitstop on contact', (() => {
      const [a, b] = reset();
      zenSetGear(a, gearIdx('juran'), true);
      hitstop = 0;
      applyHit(b, a, { dmg: 6, base: 5, scale: 0.08, ang: 30 }, b.x, b.y - 20);
      const withGear = hitstop;
      const [c, d] = reset();
      zenSetGear(c, 0, true);
      hitstop = 0;
      applyHit(d, c, { dmg: 6, base: 5, scale: 0.08, ang: 30 }, d.x, d.y - 20);
      return withGear === hitstop + ZEN_JURAN_STOP;
    })(), 'expected +' + ZEN_JURAN_STOP);

    // GAON: multi-hit normals, 2 frames off recovery
    const [g] = reset();
    zenSetGear(g, gearIdx('gaon'), true);
    check('Gaon normals are multi-hit', zKit(g).combo.every(s => s.rehit > 0));
    startAttack(g, 'heavy');
    check('Gaon shaves 2 frames of recovery',
          g.atk.def.rc === CHARS.zenkaiser.gearKits.gaon.heavy.rc - ZEN_GAON_RC,
          'rc ' + g.atk.def.rc);
    const [g2] = reset();
    zenSetGear(g2, 0, true);
    startAttack(g2, 'heavy');
    check('...and base form does not', g2.atk.def.rc === CHARS.zenkaiser.heavy.rc,
          'rc ' + g2.atk.def.rc);

    // MAGINE: a connected normal floats the victim
    const [m, mv] = reset();
    zenSetGear(m, gearIdx('magine'), true);
    mv.floatT = 0;
    applyHit(mv, m, { dmg: 5, base: 4, scale: 0.06, ang: 40 }, mv.x, mv.y - 20);
    check('Magine floats whoever it connects with', mv.floatT === ZEN_MAGINE_FLOAT,
          'float ' + mv.floatT);
    check('...and low gravity actually applies', (() => {
      const [, f] = reset();
      const fall = () => {
        f.y = 200; f.grounded = false; f.vy = 0; f.hitstun = 0; f.atk = null; f.dodge = null;
        hitstop = 0;
        tick(1);
        return f.vy;
      };
      f.floatT = 0;
      const normal = fall();
      f.floatT = 60;
      const floated = fall();
      return floated > 0 && floated < normal - 1e-9;
    })());

    // VROON: +30% shield damage and 6 frames of block-stun
    const [v, vv] = reset();
    zenSetGear(v, gearIdx('vroon'), true);
    vv.shieldHP = CFG.shieldMax; vv.hitstun = 0;
    blockHit(vv, v, { dmg: 10, base: 5, scale: 0.05, ang: 30 }, vv.x, vv.y - 20);
    const vroonChip = CFG.shieldMax - vv.shieldHP;
    check('Vroon locks a blocker down for 6 frames', vv.hitstun === ZEN_VROON_BLOCK,
          'stun ' + vv.hitstun);
    const [b, bv] = reset();
    zenSetGear(b, 0, true);
    bv.shieldHP = CFG.shieldMax; bv.hitstun = 0;
    blockHit(bv, b, { dmg: 10, base: 5, scale: 0.05, ang: 30 }, bv.x, bv.y - 20);
    const baseChip = CFG.shieldMax - bv.shieldHP;
    check('Vroon breaks shields 30% faster',
          Math.abs(vroonChip - baseChip * ZEN_VROON_SHIELD) < 1e-6,
          vroonChip + ' vs ' + baseChip);
    check('...and base form does not lock the blocker', bv.hitstun === 0);
  }

  console.log('== the gears re-arm the specials ==');
  {
    const want = {
      base:   ['GEARTLINGER RAPID FIRE', 'CRANK TACKLE', 'RAINBOW PLATFORM VAULT', 'SECCHAN ALERT!'],
      juran:  ['JURAN SWORD', 'JURAN SHIELD', 'RAINBOW PLATFORM VAULT', 'SECCHAN ALERT!'],
      gaon:   ['GAON CLAW', 'GAON FANG', 'RAINBOW PLATFORM VAULT', 'SECCHAN ALERT!'],
      magine: ['FORTUNE SPELL', 'CRANK TACKLE', 'RAINBOW PLATFORM VAULT', 'MAGINE ILLUSION'],
      vroon:  ['PICK HAMMER', 'VROON TURBO DASH', 'RAINBOW PLATFORM VAULT', 'SECCHAN ALERT!'],
    };
    const got = {};
    let ok = true;
    for (const id in want) {
      const [p] = reset();
      zenSetGear(p, gearIdx(id), true);
      const row = [zenNeutral(p).name, zenSide(p).name, zenUp(p).name, zenDown(p).name];
      got[id] = row;
      if (row.join('|') !== want[id].join('|')) ok = false;
    }
    check('every gear answers the four X inputs', ok, JSON.stringify(got));
    check('a gear with no move of its own keeps the base one',
          got.gaon[3] === 'SECCHAN ALERT!' && got.juran[0] === 'JURAN SWORD');

    // and the neutral actually fires what the gear says
    const [p] = reset();
    zenSetGear(p, gearIdx('magine'), true);
    projectiles.length = 0;
    dirSpecialCore(p, {});
    for (let f = 0; f < 40 && !projectiles.length; f++) tick();
    check('the Fortune Spell leaves the barrel', projectiles.length > 0);
    check('...and it homes', projectiles.length && projectiles[0].role === 'wolfhome',
          projectiles.length ? String(projectiles[0].role) : 'none');

    // Count the rounds as they LEAVE, not what is still on screen at the end: pv 15 over
    // 30 frames puts the first one off the stage before the last one has been fired.
    const [q] = reset();
    zenSetGear(q, 0, true);
    projectiles.length = 0;
    let fired = 0, sprite = 'none';
    const seen = new Set();
    dirSpecialCore(q, {});
    for (let f = 0; f < 40; f++) {
      tick();
      for (const pr of projectiles) {
        if (seen.has(pr)) continue;
        seen.add(pr); fired++; sprite = pr.sprite;
      }
    }
    check('base X is a 3-round Geartlinger burst', fired >= 3, fired + ' rounds');
    check('...firing the zen_bullet the guide names', sprite === 'zen_bullet', sprite);

    check('the Juran Shield carries true super armour',
          CHARS.zenkaiser.gearKits.juran.side.armor === true);
    check('the Crank Tackle carries armour on startup',
          CHARS.zenkaiser.side.armor === true);
    check('the Gaon Claw is a 5-hit flurry',
          Math.floor(CHARS.zenkaiser.gearKits.gaon.neutral.ac /
                     CHARS.zenkaiser.gearKits.gaon.neutral.rehit) === 5);
    check('the Turbo Dash bulldozes and drags',
          CHARS.zenkaiser.gearKits.vroon.side.bulldoze === true &&
          CHARS.zenkaiser.gearKits.vroon.side.drag === true);
  }

  console.log('== the projectiles animate ==');
  {
    // Every `zen*2` sprite the sheet drew is a SECOND frame of something. Assert each
    // shot carries its pair, that the pair actually cycles in flight, and that no
    // second-frame sprite is left orphaned in FX_NAMES.
    const Z = CHARS.zenkaiser;
    const shots = {
      'GEARTLINGER RAPID FIRE': Z.neutral.proj,
      'FORTUNE SPELL':          Z.gearKits.magine.neutral.proj,
      'SUPER BUSTER':           Z.superKit.neutral.proj,
      'SUPER ZENKAI SUPER KICK': Z.finish.proj,
    };
    const noFrames = Object.keys(shots).filter(k => !(shots[k].frames && shots[k].frames.length > 1));
    check('every projectile carries a two-frame loop', noFrames.length === 0, noFrames.join(','));
    const badFx = [];
    for (const k in shots) for (const n of shots[k].frames) if (!fxSprites[n]) badFx.push(k + ':' + n);
    check('...and every frame of it is a loaded sprite', badFx.length === 0, badFx.join(','));

    // the loop really advances in flight: sample the drawn frame across the shot's life
    const [p] = reset();
    projectiles.length = 0;
    dirSpecialCore(p, {});
    for (let f = 0; f < 40 && !projectiles.length; f++) tick();
    check('a round is in the air', projectiles.length > 0);
    const pr = projectiles[0];
    const drawn = new Set();
    for (let f = 0; f < 12; f++) {
      drawn.add(pr.frames[Math.floor(pr.age / pr.fstep) % pr.frames.length]);
      hitstop = 0; tick();
    }
    check('the round cycles both frames as it flies', drawn.size === 2,
          [...drawn].join(','));

    // the drill and the spiral, which ride as an arcfx rather than a projectile
    check('the ZenKaijuDrill spins on a two-frame arcfx',
          Z.superKit.upspec.arcfx && Z.superKit.upspec.arcfx.frames.length === 2);
    check('the Juran crescent does too', Z.gearKits.juran.neutral.arcfx.frames.length === 2);
    check('the Geartlinger itself is what forms in his hands',
          Z.neutral.sprite === 'zengeartlinger');

    // nothing extracted is left unused
    const zenFx = FX_NAMES.filter(n => n.startsWith('zen'));
    const used = new Set();
    const walk = o => {
      if (!o || typeof o !== 'object') return;
      for (const k in o) {
        const v = o[k];
        if (typeof v === 'string' && v.startsWith('zen')) used.add(v);
        else if (Array.isArray(v)) v.forEach(x => typeof x === 'string' ? used.add(x) : walk(x));
        else if (typeof v === 'object') walk(v);
      }
    };
    walk(Z);
    ZEN_GEARS.forEach(g => used.add(g.icon));
    // these four are referenced from engine code, not from the char def
    ['zenradar', 'zenradar2', 'zensmoke', 'zensecchan', 'zenbucklelit'].forEach(n => used.add(n));
    const orphans = zenFx.filter(n => !used.has(n));
    check('no extracted sprite is left unreferenced', orphans.length === 0, orphans.join(','));
  }

  console.log('== the CPU actually uses the mechanic ==');
  {
    // Without a `kikai_gear` branch in cpuThink the AI never touches R-SHIFT, so a CPU
    // Kaito would fight the whole match in base form with a full gauge. This is the
    // regression guard for that: run real CPU-vs-CPU matches and watch what he does.
    //
    // SAMPLE SIZE. The Z+X check below was flaky at the original four matchups -- the AI
    // branch that reaches the finisher is gated on `Math.random() < 0.10` on top of a full
    // gauge and a facing/distance test, so a run could legitimately see zero. Measured
    // over 30 matches per opponent, the share of matches that fire it at least once is:
    //
    //     shinken 70%   gokaired 60%   ryusoul 70%   deka 53%
    //
    // No opponent is systematically zero, so the reps are independent and the chance of a
    // whole block seeing none is the product of (1 - p) over every match. At REPS = 4
    // (16 matches) that is 8e-8 -- about one false failure in twelve million runs. Twelve
    // trials of the block at this size saw finisher counts of 6-13, never 0.
    //
    // The four matchups cost ~0.25s, so REPS = 4 costs ~1s. Raise REPS, do not lower the
    // threshold: `finishers > 0` is the whole point of the check.
    const REPS = 4;
    const gears = new Set();
    let installed = false, finishers = 0, maxGauge = 0, swaps = 0, matches = 0;
    for (let rep = 0; rep < REPS; rep++)
    for (const opp of ['shinken', 'gokaired', 'ryusoul', 'deka']) {
      fighterCount = 2; mode = 'watch';
      cursors = [ROSTER.indexOf('zenkaiser'), ROSTER.indexOf(opp), 0, 0];
      locked = [true, true, true, true]; skinSel = [-1, -1, -1, -1];
      startFight(); countdown = 0; hitstop = 0;
      players.forEach(x => x.cpu = true);
      const p = players[0];
      let prevGear = p.mech.gearState, prevK = 0;
      gears.add(prevGear);
      matches++;
      for (let f = 0; f < 9000 && winner === -1; f++) {
        updateFight();
        if (p.mech.gearState !== prevGear) { swaps++; prevGear = p.mech.gearState; }
        gears.add(p.mech.gearState);
        if (p.mech.superTimer > 0) installed = true;
        if (p.spCoolK > prevK + 1) finishers++;
        prevK = p.spCoolK;
        maxGauge = Math.max(maxGauge, p.mech.zenkaiju);
      }
    }
    // Scaled with REPS so it keeps the per-match meaning it had at four matchups (2 swaps
    // a match). Measured worst case over twelve trials was 172 swaps in 16 matches, so
    // this is a floor against "never swaps", not a tuned number.
    check('the CPU swaps gears in a real match', swaps >= 2 * matches, swaps + ' swaps');
    // all four Kikainoids, not just whichever the first branch happens to reach: gating
    // Vroon on `foe.shielding` alone passed a "swaps at all" check while never once
    // slotting the blue gear, because a CPU opponent almost never holds shield.
    check('...reaching all four Kikainoid gears over a few matchups',
          ['juran', 'gaon', 'magine', 'vroon'].every(g => gears.has(g)),
          'saw ' + [...gears].join(','));
    check('the CPU banks a full ZenKaiju gauge', maxGauge >= ZEN_SUPER_NEED,
          'peak ' + maxGauge.toFixed(0) + '%');
    check('and spends it on the install', installed);
    check('...and reaches the Z+X finisher too', finishers > 0,
          finishers + ' fired over ' + matches + ' matches');
  }

  console.log('== Vroon Turbo Dash eats incoming fire ==');
  {
    const [p, q] = reset();
    zenSetGear(p, gearIdx('vroon'), true);
    projectiles.length = 0;
    // an enemy round parked right on top of him
    projectiles.push({ owner: q.idx, def: { dmg: 5, base: 4, scale: 0.05, ang: 20 },
      sprite: null, sc: 1, x: p.x + 40, y: p.y - 20, vx: -8, vy: 0, gravity: 0,
      drives: false, grow: 0, landed: false, pierce: false, hitIds: {}, role: null,
      w: 16, h: 8, baseW: 16, baseH: 8, life: 90, maxLife: 90, fx: '#fff',
      facing: -1, age: 0 });
    dirSpecialCore(p, { right: true });
    for (let f = 0; f < 30 && projectiles.length; f++) tick();
    check('the plough clears the shot', projectiles.length === 0,
          projectiles.length + ' left');
  }

  console.log('== ZenKaiju gauge ==');
  {
    const [p, q] = reset();
    p.mech.zenkaiju = 0;
    tick(20);
    check('builds passively in neutral', p.mech.zenkaiju > 0, 'gauge ' + p.mech.zenkaiju);
    const before = p.mech.zenkaiju;
    applyHit(q, p, { dmg: 20, base: 4, scale: 0.04, ang: 30 }, q.x, q.y - 20);
    check('dealing damage charges it faster', p.mech.zenkaiju > before + 20 * 0.30 - 1e-6,
          before + ' -> ' + p.mech.zenkaiju);
    // and the victim charges too, at the guide's 0.22 rather than the dealer's 0.30
    const [z, zq] = reset();
    cursors = [ROSTER.indexOf('zenkaiser'), ROSTER.indexOf('zenkaiser'), 0, 0];
    startFight(); countdown = 0; hitstop = 0;
    const dealer = players[1], eater = players[0];
    dealer.mech.zenkaiju = 0; eater.mech.zenkaiju = 0;
    eater.invuln = 0; eater.dmg = 0;
    applyHit(eater, dealer, { dmg: 20, base: 0.1, scale: 0.001, ang: 30 }, eater.x, eater.y - 20);
    check('taking a hit charges it at 0.22 of the damage',
          Math.abs(eater.mech.zenkaiju - eater.dmg * 0.22) < 1e-6,
          eater.mech.zenkaiju + ' for ' + eater.dmg + ' damage');
    check('dealing it charges at 0.30',
          Math.abs(dealer.mech.zenkaiju - eater.dmg * 0.30) < 1e-6,
          String(dealer.mech.zenkaiju));
    void z; void zq;
    p.mech.zenkaiju = 50; p.mech.superTimer = 30;
    feedInstall(p, 20);
    check('it stops charging while the install runs', p.mech.zenkaiju === 50,
          'gauge ' + p.mech.zenkaiju);
    p.mech.superTimer = 0;
    check('the gauge is never NaN', !Number.isNaN(p.mech.zenkaiju));
  }

  console.log('== Super Zenkaizer install ==');
  {
    const [p] = reset();
    p.mech.zenkaiju = 99;
    check('R-SHIFT+C is refused below 100%', mechAction(p, { shield: true }) === false);
    p.mech.zenkaiju = 100;
    check('R-SHIFT+C installs at 100%', mechAction(p, { shield: true }) === true);
    check('it spends the whole gauge', p.mech.zenkaiju === 0);
    check('for 6 seconds', p.mech.superTimer === ZEN_SUPER_DUR, 't ' + p.mech.superTimer);
    check('the plate armour is +25% weight',
          Math.abs(weightOf(p) - CHARS.zenkaiser.weight * ZEN_SUPER_WEIGHT) < 1e-9);
    check('...and -25% damage taken', Math.abs(zenTakenMul(p) - ZEN_SUPER_REDUCE) < 1e-9);
    check('the Tenlance replaces his fists',
          zKit(p).combo[0].anim === 'lance1' && zKit(p).heavy.anim === 'lanceheavy');
    check('every heavy has true super armour',
          zKit(p).heavy.armor === true && zKit(p).uptilt.armor === true &&
          zKit(p).dashatk.armor === true);
    check('X becomes the Super Buster', zenNeutral(p).name === 'SUPER BUSTER');
    check('▲+X becomes the ZenKaijuDrill', zenUp(p).name === 'ZENKAIJU DRILL');
    // a gear slotted mid-install must not put the fists back
    p.mech.swapCd = 0;
    zenSetGear(p, gearIdx('juran'), true);
    check('slotting a gear mid-install keeps the Tenlance',
          zKit(p).combo[0].anim === 'lance1');
    check('a second install is refused while one is running',
          (p.mech.zenkaiju = 100, mechAction(p, { shield: true }) === false));
    p.mech.zenkaiju = 0;
    // run it out
    p.mech.superTimer = 2;
    tick(4);
    check('it ejects when the timer runs out', p.mech.superTimer === 0);
    check('and every stat goes back with it',
          Math.abs(weightOf(p) - CHARS.zenkaiser.weight) < 1e-9 &&
          Math.abs(zenTakenMul(p) - 1) < 1e-9 &&
          zKit(p).combo[0].anim === 'juranjab');

    // The shared poses have to swap to the armoured suit too. His attacks name their own
    // frames, but idle/run/hurt are picked by NAME, so without the remap the install
    // walks around and takes hits in the base sprite. (Last in this block: it rebuilds
    // `players`, so anything above that still holds `p` has to run first.)
    const seen = {};
    {
      const [s] = reset();
      s.mech.zenkaiju = 100; s.mech.swapCd = 0;
      mechAction(s, { shield: true });
      const cases = [['idle', () => { s.vx = 0; }],
                     ['run', () => { s.vx = s.c.speed; }],
                     ['hurt', () => { s.vx = 0; s.hitstun = 5; }]];
      for (const [key, set] of cases) {
        s.atk = null; s.grounded = true; s.y = PLATFORMS[0].y;
        s.hitstun = 0; s.stunT = 0; hitstop = 0;
        set(); tick(1); seen[key] = s.anim;
      }
    }
    check('the install redraws idle, run and hurt in the armoured suit',
          seen.idle === 'superidle' && seen.run === 'superrun' && seen.hurt === 'superhurt',
          JSON.stringify(seen));
  }

  console.log('== Rainbow Platform Vault ==');
  {
    const [p] = reset();
    const platsBefore = PLATFORMS.length;
    const stageDefPlats = STAGES[stageId].plats.length;
    dirSpecialCore(p, { up: true });
    check('the vault parks a solid on the stage', PLATFORMS.length === platsBefore + 1,
          PLATFORMS.length + ' vs ' + platsBefore);
    check('it is tracked for cleanup', rainbows.length === 1);
    check('the stage definition is NOT mutated',
          STAGES[stageId].plats.length === stageDefPlats);
    tick(ZEN_RAINBOW_DUR + 4);
    check('it comes off both lists when it expires',
          rainbows.length === 0 && PLATFORMS.length === platsBefore,
          rainbows.length + ' / ' + PLATFORMS.length);
    // and it launches whoever is standing where it appears
    const [a, b] = reset();
    b.x = a.x; b.y = a.y; b.invuln = 0; b.dmg = 0;
    dirSpecialCore(a, { up: true });
    check('and launches anyone caught underneath', b.dmg > 0, 'dmg ' + b.dmg);
  }

  console.log('== Secchan Alert! and the Magine Illusion ==');
  {
    const [p, q] = reset();
    zenSetGear(p, 0, true);
    check('▼+X opens the brace', dirSpecialCore(p, { down: true }) === true);
    check('for 20 frames', p.secchanT === ZEN_SECCHAN_WINDOW, 't ' + p.secchanT);
    check('the state bag says the parry is live', p.mech.secchanParry === true);
    const dmgBefore = p.dmg;
    q.stunT = 0;
    applyHit(p, q, { dmg: 12, base: 8, scale: 0.10, ang: 40 }, p.x, p.y - 20);
    check('a caught hit deals no damage', p.dmg === dmgBefore, 'dmg ' + p.dmg);
    check('and dizzies the attacker for 45f', q.stunT === ZEN_SECCHAN_DIZZY, 'stun ' + q.stunT);
    check('the window closes on the catch', p.secchanT === 0 && p.mech.secchanParry === false);

    // the brace is a COMMITMENT: it holds its own pose and he cannot act out of it.
    // Driven through the real input path -- the gate lives in updateFight, not in
    // startAttack, so poking startAttack directly would prove nothing.
    const [c] = reset();
    c.dev = 'kb1'; c.cpu = false;
    dirSpecialCore(c, { down: true });
    tick(3);
    check('the brace holds its own pose', c.anim === 'secchan', 'anim ' + c.anim);
    pressed[P1K.light] = true; keys[P1K.right] = true;
    const xBefore = c.x;
    tick(1);
    delete pressed[P1K.light]; delete keys[P1K.right];
    check('and he cannot swing or walk out of it',
          !c.atk && Math.abs(c.x - xBefore) < 1e-6,
          'atk ' + !!c.atk + ' moved ' + (c.x - xBefore).toFixed(2));

    // Secchan and the cape are drawn in FRONT of him, like ToQ's crossing gate. The
    // harness's canvas is a stub, so this proves the overlay runs and picks the right
    // art, not that it paints -- the pixel count is checked in the browser.
    {
      const [s] = reset();
      dirSpecialCore(s, { down: true });
      let threw = null;
      try { drawSecchan(); } catch (e) { threw = e.message; }
      check('the radar shield overlay draws without throwing', !threw, threw);
      check('...off the sprites the sheet drew',
            !!fxSprites.zensecchan && !!fxSprites.zenradar && !!fxSprites.zensmoke);
    }

    // whiffing it costs him
    const [w] = reset();
    dirSpecialCore(w, { down: true });
    tick(ZEN_SECCHAN_WINDOW + 2);
    check('whiffing the brace costs recovery', w.stunT > 0, 'stun ' + w.stunT);

    // the Magine version teleports instead
    const [m, mq] = reset();
    zenSetGear(m, gearIdx('magine'), true);
    dirSpecialCore(m, { down: true });
    check('Magine slots the Illusion in its place', m.secchanKind === 'illusion');
    mq.x = m.x + 60; mq.facing = -1;
    const sideBefore = Math.sign(m.x - mq.x);          // he starts on the attacker's left
    applyHit(m, mq, { dmg: 12, base: 8, scale: 0.10, ang: 40 }, m.x, m.y - 20);
    check('a caught hit teleports him to the attacker\'s far side',
          Math.sign(m.x - mq.x) === -sideBefore,
          'kaito ' + Math.round(m.x) + ' vs ' + Math.round(mq.x));
    check('...turned to face their back', m.facing === Math.sign(mq.x - m.x),
          'facing ' + m.facing);
    check('and it still deals no damage', m.dmg === 0, 'dmg ' + m.dmg);
  }

  console.log('== Juran sword chain ==');
  {
    const [p, q] = reset();
    zenSetGear(p, gearIdx('juran'), true);
    p.mech.swordHits = 0;
    const def = CHARS.zenkaiser.gearKits.juran.neutral;
    applyHit(q, p, def, q.x, q.y - 20);
    check('the first sword hit is counted', p.mech.swordHits === 1, 'n ' + p.mech.swordHits);
    applyHit(q, p, def, q.x, q.y - 20);
    const twoDmg = q.dmg;
    applyHit(q, p, def, q.x, q.y - 20);
    check('the third rings out and resets the count', p.mech.swordHits === 0);
    check('...and lands for more than a plain hit',
          q.dmg - twoDmg > (twoDmg / 2) + 1e-6,
          'third ' + (q.dmg - twoDmg).toFixed(1) + ' vs plain ' + (twoDmg / 2).toFixed(1));
    p.mech.swordHits = 2;
    zenSetGear(p, gearIdx('gaon'), true);
    check('a gear swap starts the count over', p.mech.swordHits === 0);
  }

  console.log('== Super Zenkai Super Kick ==');
  {
    const [p] = reset();
    p.mech.zenkaiju = 99;
    check('Z+X is refused below a full gauge', tryZenkaiKick(p) === false);
    p.mech.zenkaiju = 100;
    check('Z+X fires at 100%', tryZenkaiKick(p) === true);
    check('it spends the gauge', p.mech.zenkaiju === 0);
    check('and installs the armour with it', p.mech.superTimer === ZEN_SUPER_DUR);
    check('the lance goes out as a piercing projectile',
          CHARS.zenkaiser.finish.proj.pierce === true &&
          CHARS.zenkaiser.finish.proj.sprite === 'zenlance');
  }

  console.log('== a lost stock resets him ==');
  {
    const [p] = reset();
    zenSetGear(p, gearIdx('vroon'), true);
    p.mech.superTimer = 200; p.mech.zenkaiju = 80; p.mech.swordHits = 2;
    p.secchanT = 10; p.floatT = 10;
    p.stocks = 2;
    koPlayer(p);           // the KO handler -- respawn() is the putting-him-back half
    check('the gear ejects', p.mech.gearState === 'base' && p.mech.gearIdx === 0);
    check('the install is gone', p.mech.superTimer === 0);
    check('half the gauge carries over', Math.abs(p.mech.zenkaiju - 40) < 1e-9,
          'gauge ' + p.mech.zenkaiju);
    check('the brace and the float are cleared', p.secchanT === 0 && p.floatT === 0);
    check('the bag is rebuilt, not left undefined',
          p.mech.type === 'kikai_gear' && p.mech.swordHits === 0 &&
          p.mech.secchanParry === false);
    // the shared-bag fix this file also covers: ToQ used to come back holding undefined
    fighterCount = 2; mode = 'watch'; cursors = [ROSTER.indexOf('toq1gou'), 1, 0, 0];
    locked = [true, true, true, true]; skinSel = [-1, -1, -1, -1];
    startFight();
    check('every mechanic starts a MATCH with a full bag (not just a training reset)',
          typeof players[0].mech.imagination === 'number' &&
          typeof players[0].mech.zenkaiju === 'number');
  }

  console.log('== HUD and movelist ==');
  {
    const [p] = reset();
    zenSetGear(p, gearIdx('gaon'), true);
    p.mech.zenkaiju = 60; p.mech.superTimer = 0;
    const h = mechHUD(p);
    check('the plate names the slotted gear', h.label === 'GAON GEAR', h.label);
    check('it shows that gear medal', h.icon === 'zengeargaon', h.icon);
    check('the buckle socket is drawn', h.buckle === true);
    check('the gauge is a plain 0-100 bar', h.track !== true && Math.abs(h.meter - 0.6) < 1e-9);
    check('it is not ready below 100%', h.ready === false);
    p.mech.zenkaiju = 100;
    check('...and ready at 100%', mechHUD(p).ready === true);
    p.mech.superTimer = 120;
    check('the install takes over the plate', mechHUD(p).label === 'SUPER ZENKAIZER');
    check('the movelist documents him', !!MECH_BLURBS.kikai_gear &&
          specialRows(CHARS.zenkaiser).length === 5);
    check('and names the finisher input',
          specialRows(CHARS.zenkaiser).some(r => r.key === 'Z+X'));
  }

  console.log('== he still fights ==');
  {
    fighterCount = 2; mode = 'watch';
    cursors = [ROSTER.indexOf('zenkaiser'), ROSTER.indexOf('zenkaiser'), 0, 0];
    locked = [true, true, true, true]; skinSel = [-1, -1, -1, -1];
    startFight();
    players.forEach(x => x.cpu = true);
    let err = null;
    for (let f = 0; f < 3000 && winner === -1; f++) {
      try { updateFight(); drawFightScreen(); } catch (e) { err = e && e.stack || String(e); break; }
    }
    check('3000 frames of Zenkaizer mirror match, no crash', !err, err ? err.split('\n')[0] : '');
    check('somebody took damage', players.some(x => x.dmg > 0 || x.stocks < 3));
  }

  console.log(fails ? '\n' + fails + ' FAILURES' : '\nALL CHECKS PASSED');
  process.exit(fails ? 1 : 0);
}
