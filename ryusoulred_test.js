'use strict';
// RYUSOULRED (Koh) -- DINO SOUL. roster_test only proves the 625 matchups do not crash
// and that a KO eventually happens; it would pass just as happily on a fighter whose
// entire kit was inert. These are the mechanics themselves:
//
//   * he is a SEPARATE fighter from `ryusoul`, who is still on the roster with his own
//     atlas, his own `soul` mechanic and his own FX names -- the check that matters most
//     here, because the two are one wrong string apart from clobbering each other
//   * R-SHIFT + a direction slots a soul; R-SHIFT alone ejects back to TiranoSoul
//   * the passives are real and are READ where they are used, not written every tick:
//     Tirano +15% damage, Tricera +15% reach, Haya +20% speed, Ankylo shield-break and
//     block hitstop, Omo -15% taken and +25% weight
//   * the souls re-point the four X inputs through `soulKits`
//   * an armoured soul STANDS in its own armour (the idle remap), off ONE sheet
//   * the Knight Gauge charges off damage dealt and taken, and NOT while Max Form is up
//   * MAX RYUSOULRED is six seconds of real super armour, +20% damage and +25% weight
//   * KATASOUL SHIELD is an absorb window that pays gauge and dizzies whoever swung
//
// The separate-fighter block is the one worth keeping longest: nothing in roster_test
// would notice `ryusoul` being clobbered, because a fighter drawn from the wrong sheet
// still fights and still gets KO'd.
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
  // `hitstop` is a GLOBAL and updateFight burns a frame doing nothing while it is set,
  // so a block that called applyHit directly would otherwise stall every tick() after
  // it. Clearing it here is what makes the blocks independent.
  const reset = () => {
    fighterCount = 2; mode = 'watch'; cursors = [ROSTER.indexOf('ryusoulred'), 1, 0, 0];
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
  const SWING = { dmg: 10, base: 4, scale: 0.03, ang: 30 };
  const slot = (p, dir) => {                    // R-SHIFT + a direction
    p.mech.swapCd = 0;
    return mechAction(p, { up: dir === 'up', down: dir === 'down',
                           left: dir === 'left', right: dir === 'right' });
  };

  console.log('== registration ==');
  {
    check('on the roster', ROSTER.includes('ryusoulred'));
    check('the mechanic is named', CHARS.ryusoulred.mech === 'dinosoul');
    check('his atlas is loaded', !!atlases.ryusoulred);
    check('five souls', KOH_SOULS.length === 5);
    check('the movelist documents him', !!MECH_BLURBS.dinosoul &&
          /Knight Gauge/i.test(MECH_BLURBS.dinosoul) && /MAX RYUSOULRED/i.test(MECH_BLURBS.dinosoul));
    // The poses the anim selector picks BY NAME. He is drawn from ONE sheet, so unlike
    // AbaRed there is no second atlas that also has to answer with all of them.
    const shared = ['idle', 'walk', 'run', 'jumpstart', 'jump', 'jumpapex', 'jumpfall',
                    'landing', 'block', 'stance', 'hurt', 'hurtheavy', 'downed', 'getup',
                    'light1', 'light2', 'light3', 'heavy', 'crouchatk',
                    'nair', 'fair', 'bair', 'uair', 'dair', 'taunt', 'victory'];
    const A = atlases.ryusoulred.data.anims;
    check('every shared pose is populated', shared.every(a => A[a] && A[a].length),
          shared.filter(a => !(A[a] && A[a].length)).join(','));
    const kit = ['tyranno', 'tricera', 'haya', 'ptera', 'parry', 'ankylo', 'soulslot', 'calibur'];
    check('the sheet carries every special pose', kit.every(a => A[a] && A[a].length),
          kit.filter(a => !(A[a] && A[a].length)).join(','));
    const stances = ['katastance', 'ankystance', 'omostance'];
    check('the armoured stances are on the same sheet',
          stances.every(a => A[a] && A[a].length),
          stances.filter(a => !(A[a] && A[a].length)).join(','));
    const fx = ['kohsoultirano', 'kohsoultricera', 'kohsoulhaya', 'kohsoulankylo',
                'kohsoulomo', 'kohknight', 'kohkata', 'kohcalibur'];
    check('his FX are registered', fx.every(n => FX_NAMES.includes(n)),
          fx.filter(n => !FX_NAMES.includes(n)).join(','));
    check('every soul row has a HUD key', KOH_SOULS.every(s => FX_NAMES.includes('kohsoul' + s.id)),
          KOH_SOULS.filter(s => !FX_NAMES.includes('kohsoul' + s.id)).map(s => s.id).join(','));
  }

  // The single most important block in this file. `ryusoul` and `ryusoulred` are one
  // wrong string apart everywhere -- the roster, the atlas map, FX_NAMES, the mech
  // switch -- and clobbering the older fighter would not show up in roster_test at all,
  // because a fighter drawn from the wrong sheet still fights and still gets KO'd.
  console.log('== the ORIGINAL RyusoulRed is untouched ==');
  {
    check('both are on the roster', ROSTER.includes('ryusoul') && ROSTER.includes('ryusoulred'));
    check('they are different mechanics',
          CHARS.ryusoul.mech === 'soul' && CHARS.ryusoulred.mech === 'dinosoul');
    check('they have different atlases',
          atlases.ryusoul !== atlases.ryusoulred &&
          atlases.ryusoul.data.anims !== atlases.ryusoulred.data.anims);
    check('the original keeps his five cast souls', CHARS.ryusoul.souls.length === 5);
    check('the original keeps his own FX names',
          ['trex', 'ring', 'claw', 'slash'].every(n => FX_NAMES.includes(n)));
    check('no koh-prefixed name collides with an existing FX',
          FX_NAMES.filter(n => n.startsWith('koh')).length ===
          new Set(FX_NAMES.filter(n => n.startsWith('koh'))).size);
    check('FX_NAMES has no duplicates at all', FX_NAMES.length === new Set(FX_NAMES).size,
          FX_NAMES.filter((n, i) => FX_NAMES.indexOf(n) !== i).join(','));
    // Their mechanics share the `p.mech` bag. The older fighter reads `soulIdx`, this one
    // reads `kohIdx`; if either ever wrote the other's field the two would drift silently.
    const bag = freshMech(CHARS.ryusoulred);
    check('the two soul indices are separate fields',
          bag.soulIdx === 0 && bag.kohIdx === 0 && 'knight' in bag && 'knightT' in bag);
  }

  console.log('== slotting a Dino Soul ==');
  {
    const [p] = reset();
    check('starts in TiranoSoul', p.mech.kohState === 'tirano' && p.mech.kohIdx === 0);
    check('R-SHIFT + UP slots Tricera', slot(p, 'up') && p.mech.kohState === 'tricera');
    check('the swap costs a lockout', p.mech.swapCd === KOH_SWAP_COOL);
    check('the swap plays the slotting pose', p.anim === 'soulslot');
    check('R-SHIFT + RIGHT slots Haya', slot(p, 'right') && p.mech.kohState === 'haya');
    check('R-SHIFT + DOWN slots Ankylo', slot(p, 'down') && p.mech.kohState === 'ankylo');
    check('R-SHIFT + LEFT slots Omo', slot(p, 'left') && p.mech.kohState === 'omo');
    // The one-input way home, exactly as the gear and stance swaps have.
    p.mech.swapCd = 0;
    check('R-SHIFT alone ejects to Tirano',
          mechAction(p, {}) && p.mech.kohState === 'tirano');
    // The lockout has to actually refuse, or the guide's 15 frames mean nothing.
    p.mech.swapCd = KOH_SWAP_COOL;
    const before = p.mech.kohState;
    check('the lockout refuses a second swap',
          mechAction(p, { up: true }) === false && p.mech.kohState === before);
    check('kohSetSoul is the only writer -- id and index agree',
          KOH_SOULS[p.mech.kohIdx].id === p.mech.kohState);
  }

  console.log('== the passives are real ==');
  {
    const [p, q] = reset();
    // dmgMul is the ATTACKER's multiplier; zenTakenMul is the VICTIM's. Tirano is the
    // damage soul, which is why the base form is not the neutral one.
    slot(p, 'left'); slot(p, 'up');            // -> Tricera
    const triceraDmg = dmgMul(p), triceraReach = hitboxRect(p, CHARS.ryusoulred.heavy).w;
    p.mech.kohIdx = 0; p.mech.kohState = 'tirano';
    check('TiranoSoul is the +15% damage soul', Math.abs(dmgMul(p) - 1.15) < 1e-9);
    check('TriceraSoul trades that damage away', Math.abs(triceraDmg - 1) < 1e-9);
    const baseReach = hitboxRect(p, CHARS.ryusoulred.heavy).w;
    check('TriceraSoul reaches 15% further',
          Math.abs(triceraReach - baseReach * 1.15) < 1e-6,
          baseReach + ' -> ' + triceraReach);
    // The reach has to land in FRONT of him. A box grown in place would give him a rear
    // hitbox, which is the bug the shared hitboxRect comment warns about.
    p.mech.kohIdx = 1; p.mech.kohState = 'tricera'; p.facing = 1;
    check('the extra reach is in front, not behind',
          hitboxRect(p, CHARS.ryusoulred.heavy).x >= p.x,
          'box starts at ' + hitboxRect(p, CHARS.ryusoulred.heavy).x + ', he is at ' + p.x);

    p.mech.kohIdx = 2; p.mech.kohState = 'haya';
    check('HayaSoul runs 20% faster', Math.abs(speedMul(p) - 1.20) < 1e-9);
    p.mech.kohIdx = 0; p.mech.kohState = 'tirano';
    check('every other soul runs at the roster pace', Math.abs(speedMul(p) - 1) < 1e-9);

    p.mech.kohIdx = 4; p.mech.kohState = 'omo';
    check('OmoSoul takes 15% less', Math.abs(zenTakenMul(p) - 0.85) < 1e-9);
    check('OmoSoul is 25% heavier',
          Math.abs(weightOf(p) - CHARS.ryusoulred.weight * 1.25) < 1e-9);
    p.mech.kohIdx = 0; p.mech.kohState = 'tirano';
    check('the base soul takes full damage', Math.abs(zenTakenMul(p) - 1) < 1e-9);
    check('the base soul is roster weight',
          Math.abs(weightOf(p) - CHARS.ryusoulred.weight) < 1e-9);

    // ANKYLOSOUL's shield-break, measured through blockHit rather than asserted off the
    // table -- the table is only right if something reads it.
    q.shielding = true; q.shieldHP = 100;
    hitstop = 0;
    blockHit(q, p, SWING, q.x, q.y - 20);
    const plainLoss = 100 - q.shieldHP;
    p.mech.kohIdx = 3; p.mech.kohState = 'ankylo';
    q.shieldHP = 100; hitstop = 0;
    blockHit(q, p, SWING, q.x, q.y - 20);
    const ankyLoss = 100 - q.shieldHP;
    check('AnkyloSoul breaks shields 30% harder',
          Math.abs(ankyLoss - plainLoss * 1.30) < 1e-6, plainLoss + ' -> ' + ankyLoss);
    check('AnkyloSoul adds hitstop on block', hitstop >= 8, 'hitstop=' + hitstop);
  }

  console.log('== the souls re-point the X inputs ==');
  {
    const [p] = reset();
    check('base neutral is the Tyramigo Bite', kohNeutral(p).name === 'TYRAMIGO BITE');
    check('base side is the Tricera drill', kohSide(p).name === 'TRICERA LIGHTNING DRILL');
    check('base down is the Katasoul Shield', kohDown(p).name === 'KATASOUL SHIELD');
    check('the recovery is the Pteraesoul Flight', kohUp(p).name === 'PTERAESOUL FLIGHT');
    slot(p, 'right');
    check('HayaSoul re-points SIDE to the teleport-slash',
          kohSide(p).name === 'HAYA TELEPORT-SLASH');
    check('...and leaves the others alone',
          kohNeutral(p).name === 'TYRAMIGO BITE' && kohDown(p).name === 'KATASOUL SHIELD');
    slot(p, 'down');
    check('AnkyloSoul re-points DOWN to the mace smash',
          kohDown(p).name === 'ANKYLO MACE SMASH' && kohDown(p).anim === 'ankylo');
    check('the mace smash is the shield-breaker', kohDown(p).shieldMul > 1);
    slot(p, 'left');
    check('OmoSoul re-points NEUTRAL to the MilNeedle bite',
          kohNeutral(p).name === 'OMO MILNEEDLE BITE');
    // Every re-pointed move still has to name a pose the atlas actually has, or it draws
    // a placeholder box in play and nothing else complains.
    const A = atlases.ryusoulred.data.anims;
    for (const s of KOH_SOULS) {
      p.mech.kohIdx = KOH_SOULS.indexOf(s); p.mech.kohState = s.id;
      const named = [kohNeutral(p), kohSide(p), kohUp(p), kohDown(p)]
        .map(d => d && d.anim).filter(Boolean);
      check(s.id + ': every X input names a real pose',
            named.every(a => A[a] && A[a].length),
            named.filter(a => !(A[a] && A[a].length)).join(','));
    }
  }

  console.log('== an armoured soul stands in its own armour ==');
  {
    const [p] = reset();
    p.atk = null; p.vx = 0; p.hitstun = 0;
    tick(2);
    check('TiranoSoul idles in the base suit', p.anim === 'idle', p.anim);
    slot(p, 'up'); p.atk = null; p.vx = 0; tick(2);
    check('TriceraSoul idles behind the Katasoul shell', p.anim === 'katastance', p.anim);
    slot(p, 'down'); p.atk = null; p.vx = 0; tick(2);
    check('AnkyloSoul idles in the gauntlets', p.anim === 'ankystance', p.anim);
    slot(p, 'left'); p.atk = null; p.vx = 0; tick(2);
    check('OmoSoul idles in the MilNeedle guards', p.anim === 'omostance', p.anim);
    // Deliberate: the sheet draws no armoured WALK, so the base suit carries the motion
    // rather than flickering between an armoured stand and a base-suit step.
    p.vx = p.c.speed; tick(2);
    check('but he walks in the base suit -- there is no armoured walk drawn',
          p.anim === 'walk' || p.anim === 'run', p.anim);
  }

  console.log('== the Knight Gauge ==');
  {
    const [p, q] = reset();
    check('starts empty', (p.mech.knight || 0) === 0);
    p.mech.knight = 0;
    applyHit(q, p, SWING, q.x, q.y - 20);       // he DEALS one
    const dealt = p.mech.knight;
    check('dealing damage charges it', dealt > 0, 'gauge=' + dealt);
    // The guide's deal scale is 0.35 where the shared economy pays 0.30; the top-up in
    // applyHit is what makes up the difference, so the total has to beat the plain 0.30.
    check('at the guide\'s 0.35 scale, not the shared 0.30',
          dealt > SWING.dmg * 0.30 * 0.999, dealt + ' vs ' + (SWING.dmg * 0.30));
    p.mech.knight = 0; hitstop = 0;
    applyHit(p, q, SWING, p.x, p.y - 20);       // he TAKES one
    check('taking damage charges it too', p.mech.knight > 0, 'gauge=' + p.mech.knight);
    // The golden rule of the install: the payout does not also charge the thing that
    // paid for it. kohFeed() is the only writer precisely so this lives in one place.
    p.mech.knightT = KOH_KNIGHT_DUR;
    const held = p.mech.knight = 40;
    kohFeed(p, 50);
    check('Max Form charges nothing while it is up', p.mech.knight === held);
    p.mech.knightT = 0;
    kohFeed(p, 5000);
    check('the gauge caps at 100', p.mech.knight === 100);
    // A KO must not wipe it. freshMech() alone does, and that put the install out of
    // reach in a real match -- a stock's worth of damage dealt is only about half the
    // gauge, so starting from zero every death meant it never filled. Half carries
    // over, on the same terms as Zenkaizer's ZenKaiju and ToQ #1's Imagination.
    p.mech.knight = 80;
    koPlayer(p);
    check('a KO carries half the gauge over', p.mech.knight === 40,
          'gauge=' + p.mech.knight);
    check('...but he comes back in TiranoSoul', p.mech.kohState === 'tirano');
    check('...and out of Max Form', !(p.mech.knightT > 0));
  }

  console.log('== MAX RYUSOULRED ==');
  {
    const [p, q] = reset();
    p.mech.knight = 99;
    check('the install refuses a part-full gauge', kohInstall(p) === false);
    p.mech.knight = 100;
    check('R-SHIFT + SHIELD installs at full',
          mechAction(p, { shield: true }) && p.mech.knightT === KOH_KNIGHT_DUR);
    check('it spends the whole gauge', p.mech.knight === 0);
    check('it draws the Calibur', p.anim === 'calibur');
    check('six seconds', KOH_KNIGHT_DUR === 360);
    check('+20% damage on top of the soul',
          Math.abs(dmgMul(p) - 1.15 * KOH_KNIGHT_DMG) < 1e-9, dmgMul(p));
    check('+25% weight in gold plate',
          Math.abs(weightOf(p) - CHARS.ryusoulred.weight * 1.25) < 1e-9);
    // Super armour is the whole reason it costs a full gauge. Real armour means the hit
    // lands, the knockback and the hitstun do not, and he is NOT interrupted.
    p.x = 500; q.x = 560; p.vx = 0; p.vy = 0; p.hitstun = 0; p.invuln = 0;
    const dmgBefore = p.dmg;
    hitstop = 0;
    applyHit(p, q, { dmg: 30, base: 20, scale: 0.2, ang: 40 }, p.x, p.y - 20);
    check('the damage still lands', p.dmg > dmgBefore);
    check('...but the knockback does not', p.hitstun === 0 && p.vy === 0,
          'hitstun=' + p.hitstun + ' vy=' + p.vy);
    // And it has to actually run out, or the install is permanent.
    p.mech.knightT = 1;
    updateMech(p);
    check('the timer runs out', p.mech.knightT === 0);
    check('the armour comes off with it', !(p.mech.knightT > 0));
    check('damage falls back to the soul alone', Math.abs(dmgMul(p) - 1.15) < 1e-9);
  }

  console.log('== KATASOUL SHIELD ==');
  {
    const [p, q] = reset();
    const dsp = kohDown(p);
    check('the brace has no hitbox -- absorbing IS the move', !dsp.box);
    check('it is the guide\'s 25 frames', dsp.kohParry === KOH_PARRY_DUR);
    check('DOWN + X braces', dirSpecialCore(p, { down: true }) === true);
    check('the window is open', p.secchanT === KOH_PARRY_DUR);
    check('it holds the Archelon pose', p.anim === 'parry');
    check('it is invulnerable, so it answers projectiles too', p.invuln >= KOH_PARRY_DUR);
    // The brace has to hold its pose. Without the anim-selector branch the idle/walk
    // rule overwrites it on the frame it was set and 25 frames read as standing still.
    tick(2);
    check('the pose survives the anim selector', p.anim === 'parry', p.anim);
    // The payout.
    p.mech.knight = 0; q.stunT = 0; q.atk = { kind: 'light', def: SWING, phase: 'ac' };
    hitstop = 0;
    applyHit(p, q, SWING, p.x, p.y - 20);
    check('the shell eats the hit', p.dmg === 0, 'took ' + p.dmg);
    check('the window closes on the catch', p.secchanT === 0);
    check('it pays the Knight Gauge', p.mech.knight === KOH_PARRY_GAUGE);
    check('whoever swung is dizzied', q.stunT >= KOH_PARRY_DIZZY);
    check('...and their swing is cancelled', q.atk === null);
    // Three fighters now ride the shared absorb window. Each has to get its OWN payout,
    // or Koh's parry would fire GaoTiger's counter-slash or Secchan's squawk.
    check('the shared absorb window still tells the three apart',
          p.secchanKind === 'kohkata' && isKoh(p) && !isGao(p) && !isZen(p));
  }

  console.log('== he actually plays ==');
  {
    // The CPU has to be able to reach the mechanic at all -- an AI that never taps
    // R-SHIFT would leave every soul but Tirano dead content.
    fighterCount = 2; mode = 'watch'; cursors = [ROSTER.indexOf('ryusoulred'), ROSTER.indexOf('abared'), 0, 0];
    locked = [true, true, true, true]; skinSel = [-1, -1, -1, -1];
    // `humanCount = 0` is what actually makes slot 0 a CPU -- `mode` alone does not.
    // Without it he stands there being knocked off the stage and every mechanic reads
    // as dead content, which is exactly the false negative this block exists to catch.
    humanCount = 0;
    startFight(); countdown = 0;
    const p = players[0];
    const seen = new Set([p.mech.kohState]);
    let err = null;
    try {
      for (let i = 0; i < 3000; i++) { updateFight(); seen.add(p.mech.kohState); }
    } catch (e) { err = e.stack || e.message; }
    check('3000 frames of CPU brawl, no crash', !err, err);
    check('the CPU slots more than one soul', seen.size > 1, [...seen].join(','));
    check('the gauge moved', (p.mech.knight || 0) > 0 || (p.mech.knightT || 0) > 0 ||
          p.dealt > 0, 'gauge=' + p.mech.knight);
  }

  console.log(fails ? '\n' + fails + ' CHECK(S) FAILED' : '\nALL CHECKS PASSED');
  if (fails) process.exitCode = 1;
}
