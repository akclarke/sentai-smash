'use strict';
// ToQ 1gou -- IMAGINATION. roster_test only proves the matchups do not crash and that a
// KO eventually happens; it would pass just as happily on a fighter whose entire kit was
// inert. These are the mechanics themselves:
//
//   * the Norikae Transfer picks a colour by DIRECTION, on a 15-frame cooldown
//   * the Renketsu Bazooka fires the LOADED colour's round, with its own status
//   * Imagination builds in neutral and off combat, and scales knockback not damage
//   * the Red Ressha Vault puts a real solid on the stage and takes it off again
//   * the Stop-Signal Guard reflects shots and dizzies a melee attacker
//   * Z+X at 50% is the finisher; a broken guard demorphs him and re-arms Z as the punch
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
  const reset = () => {
    fighterCount = 2; mode = 'watch'; cursors = [ROSTER.indexOf('toq1gou'), 1, 0, 0];
    locked = [true, true, true, true]; skinSel = [-1, -1, -1, -1];
    startFight();
    countdown = 0;
    const p = players[0], q = players[1];
    for (const x of [p, q]) {
      x.cpu = false; x.atk = null; x.hitstun = 0; x.stunT = 0; x.invuln = 0;
      x.y = PLATFORMS[0].y; x.grounded = true; x.vy = 0; x.vx = 0;
      x.spCool = x.spCool2 = x.spCool3 = x.spCoolU = x.spCoolK = 0;
    }
    p.x = 500; q.x = 620; p.facing = 1; q.facing = -1;
    return [p, q];
  };

  console.log('== registration ==');
  {
    check('on the roster', ROSTER.includes('toq1gou'));
    check('atlas loaded', !!atlases.toq1gou);
    const A = atlases.toq1gou.data.anims;
    const need = ['idle', 'walk', 'run', 'light1', 'light2', 'light3', 'heavy', 'nair', 'dair',
                  'block', 'hurt', 'castred', 'castblue', 'castyellow', 'castgreen', 'castpink',
                  'railslide', 'resshavault', 'crossgate', 'lasttrain'];
    check('every kit anim is populated', need.every(a => A[a] && A[a].length),
          need.filter(a => !(A[a] && A[a].length)).join(','));
    const fx = ['toqshotred', 'toqshotblue', 'toqshotyellow', 'toqshotgreen', 'toqshotpink',
                'toqgate', 'toqressha', 'toqhyper', 'toqchanger',
                'toqkeyred', 'toqkeyblue', 'toqkeyyellow', 'toqkeygreen', 'toqkeypink'];
    check('every fx sprite is loaded', fx.every(n => fxSprites[n]),
          fx.filter(n => !fxSprites[n]).join(','));
    check('five Norikae colours', TOQ_COLOURS.length === 5);
  }

  console.log('== Norikae Transfer ==');
  {
    const [p] = reset();
    const dirs = [
      [{}, 0, 'red'], [{ up: true }, 1, 'blue'], [{ left: true }, 2, 'yellow'],
      [{ right: true }, 3, 'green'], [{ down: true }, 4, 'pink'],
    ];
    let allOk = true, seen = [];
    for (const [inp, idx, id] of dirs) {
      p.mech.swapCd = 0;
      p.mech.colourIdx = idx === 0 ? 1 : 0;      // never already wearing the target
      mechAction(p, inp);
      seen.push(TOQ_COLOURS[p.mech.colourIdx].id);
      if (p.mech.colourIdx !== idx || TOQ_COLOURS[idx].id !== id) allOk = false;
    }
    check('R-SHIFT+direction picks each colour', allOk, seen.join(','));
    p.mech.swapCd = 0; p.mech.colourIdx = 0;
    mechAction(p, { up: true });
    check('a swap sets the 15f cooldown', p.mech.swapCd === TOQ_SWAP_COOL, 'cd ' + p.mech.swapCd);
    const before = p.mech.colourIdx;
    check('a swap on cooldown is refused', mechAction(p, { down: true }) === false &&
          p.mech.colourIdx === before);
    p.mech.swapCd = 0;
    check('swapping to the colour already worn is refused',
          mechAction(p, { up: true }) === false);
  }

  console.log('== Renketsu Bazooka takes the loaded colour ==');
  {
    const shots = {};
    for (let i = 0; i < TOQ_COLOURS.length; i++) {
      const [p] = reset();
      p.mech.colourIdx = i;
      projectiles.length = 0;
      dirSpecialCore(p, {});
      for (let f = 0; f < 40 && !projectiles.length; f++) tick();
      shots[TOQ_COLOURS[i].id] = projectiles.length ? projectiles[0].sprite : 'NONE';
    }
    check('each colour fires its own round',
          TOQ_COLOURS.every(k => shots[k.id] === k.shot.sprite), JSON.stringify(shots));
    // the four status riders that make the colours mean something
    const byId = id => TOQ_COLOURS.find(k => k.id === id);
    check('red burns for 3s', byId('red').shot.burn === TOQ_BURN_DUR);
    check('blue fires a 3-shot burst', byId('blue').volley && byId('blue').volley.length === 3);
    check('yellow dizzies for 45f', byId('yellow').shot.stuns === 45);
    check('green shoves hardest', byId('green').shot.base > byId('red').shot.base * 2);
    check('pink extends hitstun by 12f', byId('pink').shot.hitstunAdd === 12);
    check('green swings 15% harder in melee', (() => {
      const [p] = reset();
      p.mech.colourIdx = 3; p.mech.hyperTimer = 0;
      return Math.abs(dmgMul(p) - 1.15) < 1e-9;
    })());
  }

  console.log('== Imagination gauge ==');
  {
    const [p, q] = reset();
    p.mech.imagination = 0;
    tick(20);
    check('builds passively in neutral', p.mech.imagination > 0, 'gauge ' + p.mech.imagination);
    p.mech.imagination = 0;
    feedInstall(p, 10);
    check('charges off combat', Math.abs(p.mech.imagination - 10) < 1e-9);
    p.mech.imagination = 100;
    feedInstall(p, 50);
    check('caps at 100', p.mech.imagination === 100);
    // knockback scales, damage does not
    p.mech.imagination = 0; p.mech.colourIdx = 0; p.mech.hyperTimer = 0;
    const dmgEmpty = dmgMul(p), kbEmpty = kbMul(p);
    p.mech.imagination = 100;
    const dmgFull = dmgMul(p), kbFull = kbMul(p);
    check('a full gauge does not change damage', Math.abs(dmgFull - dmgEmpty) < 1e-9);
    check('a full gauge sends 25% further',
          Math.abs(kbEmpty - 1) < 1e-9 && Math.abs(kbFull - 1.25) < 1e-9, kbEmpty + ' -> ' + kbFull);
    check('nobody else is affected by kbMul', Math.abs(kbMul(q) - 1) < 1e-9);
  }

  console.log('== Red Ressha Vault ==');
  {
    const [p] = reset();
    const base = PLATFORMS.length;
    p.spCoolU = 0; p.usedRecovery = false;
    dirSpecialCore(p, { up: true });
    check('the vault launches him', p.vy < -10, 'vy ' + p.vy);
    check('the engine becomes a solid platform', PLATFORMS.length === base + 1 && resshas.length === 1);
    check('the engine is standable', PLATFORMS[PLATFORMS.length - 1].solid === true);
    tick(TOQ_RESSHA_DUR + 4);
    check('and is cleaned off both lists when it expires',
          PLATFORMS.length === base && resshas.length === 0,
          'plats ' + PLATFORMS.length + '/' + base + ' resshas ' + resshas.length);
    // the leak that would matter: the stage's own list must never have grown
    check('the stage definition was not mutated',
          STAGES[stageId].plats.length === base, 'stage plats ' + STAGES[stageId].plats.length);
  }

  console.log('== Stop-Signal Guard ==');
  {
    const [p, q] = reset();
    p.spCool2 = 0;
    dirSpecialCore(p, { down: true });
    check('the gate opens a reflect window', p.reflectT > 0 && p.gateT > 0);
    // a shot fired into it changes hands and turns around
    projectiles.length = 0;
    q.facing = -1;
    spawnProjectile(q, { sprite: 'toqshotred', sc: 1, dmg: 5, base: 4, scale: 0.05, ang: 20,
                         pv: 10, plife: 60, gravity: 0 });
    const pr = projectiles[0];
    pr.x = p.x; pr.y = p.y - p.h / 2;
    const vx0 = pr.vx;
    tick();
    check('it reflects a shot back', pr.owner === p.idx && Math.sign(pr.vx) === -Math.sign(vx0),
          'owner ' + pr.owner + ' vx ' + vx0 + '->' + pr.vx);
    // a swing into it chimes the bells instead of connecting
    const [p2, q2] = reset();
    p2.spCool2 = 0;
    dirSpecialCore(p2, { down: true });
    const dmg0 = p2.dmg;
    applyHit(p2, q2, { dmg: 12, base: 8, scale: 0.1, ang: 30 }, p2.x, p2.y - p2.h / 2);
    check('a melee attacker is dizzied by the gate', q2.stunT >= TOQ_GATE_DIZZY, 'stun ' + q2.stunT);
    check('and the gate takes no damage', p2.dmg === dmg0);
  }

  console.log('== Rail Slide ==');
  {
    const [p, q] = reset();
    p.spCool3 = 0;
    const n0 = particles.length, x0 = p.x;
    dirSpecialCore(p, { right: true });
    check('slides forward fast', p.vx >= 15, 'vx ' + p.vx);
    check('lays track under him', particles.length > n0);
    // the whole point: the ride must OUTRUN the walking clamps, which used to drag it
    // back to p.c.speed on the very next frame
    q.x = 4000;                       // out of the way for the distance measurement
    let peak = 0;
    for (let i = 0; i < 20; i++) { tick(); peak = Math.max(peak, Math.abs(p.vx)); }
    check('holds speed through the ride (peak ' + peak.toFixed(1) + ' vs walk ' + p.c.speed + ')',
          peak > p.c.speed * 2);
    check('and actually travels (' + Math.round(p.x - x0) + 'px)', p.x - x0 > 150);
    // ...and drops the exemption when the ride ends, or he keeps uncapped speed for good
    for (let i = 0; i < 80; i++) tick();
    check('the exemption lifts when the ride ends', p.slideT === 0 && !sliding(p));
    check('and he returns to walking speed', Math.abs(p.vx) <= p.c.speed * 1.7, 'vx ' + p.vx);
  }

  console.log('== Rail Slide: armour and multi-hit ==');
  {
    const [p, q] = reset();
    check('the ride carries super armour', p.c.side.armor === true);
    check('and re-arms its hitbox', p.c.side.rehit > 0);
    // armour: a hit taken mid-ride must not stop him
    p.spCool3 = 0;
    dirSpecialCore(p, { right: true });
    for (let i = 0; i < 10; i++) tick();
    const atkBefore = !!p.atk, vxBefore = p.vx;
    q.x = p.x + 40; q.invuln = 0;
    applyHit(p, q, { dmg: 12, base: 9, scale: 0.12, ang: 30 }, p.x, p.y - p.h / 2);
    check('a hit does not interrupt the ride', !!p.atk === atkBefore && p.atk !== null);
    check('and it costs him no hitstun', p.hitstun === 0, 'hitstun ' + p.hitstun);
    // Armour leaves a 15% nudge in the push direction -- that is the engine's shared
    // behaviour for every armoured move, not something specific to him. What matters is
    // that the ride reasserts itself on the very next frame instead of being shoved out.
    tick(CFG.hitstopBase + 4);          // applyHit sets hitstop, which freezes the whole sim
    check('and the ride reasserts itself', Math.sign(p.vx) === Math.sign(vxBefore) &&
          Math.abs(p.vx) >= p.c.side.slide - 0.01, 'vx ' + p.vx);
    check('the damage still lands', p.dmg > 0);
  }

  console.log('== Rail Slide: airborne ==');
  {
    const [p, q] = reset();
    q.x = 4000;
    p.spCool3 = 0; p.grounded = false; p.usedSideB = false; p.y -= 120; p.vy = 3;
    const x0 = p.x;
    dirSpecialCore(p, { right: true });
    check('rides in the air too', Math.abs(p.vx) >= 12, 'vx ' + p.vx);
    let maxFall = -99;
    for (let i = 0; i < 16; i++) { tick(); maxFall = Math.max(maxFall, p.vy); }
    check('and holds a flat line rather than dropping out of it', maxFall < 2.0, 'vy ' + maxFall);
    check('it covers ground in the air (' + Math.round(p.x - x0) + 'px)', p.x - x0 > 120);
    check('a second air ride is refused until he lands',
          dirSpecialCore(p, { right: true }) === false || p.spCool3 > 0);
  }

  console.log('== Hyper Last Train Crash ==');
  {
    const [p] = reset();
    p.mech.imagination = TOQ_HYPER_NEED - 1;
    check('refused under 50%', tryLastTrain(p) === false);
    p.mech.imagination = TOQ_HYPER_NEED;
    check('fires at 50%', tryLastTrain(p) === true);
    check('spends the whole gauge', p.mech.imagination === 0);
    check('installs the gold armour', p.mech.hyperTimer === TOQ_HYPER_DUR);
    check('Hyper hits harder', dmgMul(p) >= TOQ_HYPER_MULT, 'mul ' + dmgMul(p));
    projectiles.length = 0;
    for (let f = 0; f < 60 && !projectiles.length; f++) tick();
    check('the express leaves the barrel',
          projectiles.some(x => x.sprite === 'toqhyper'),
          projectiles.map(x => x.sprite).join(','));
    p.mech.hyperTimer = 1; tick(2);
    check('the armour times out', p.mech.hyperTimer === 0);
  }

  console.log('== demorph failsafe & Imagination Punch ==');
  {
    const [p, q] = reset();
    p.shieldHP = 0;
    shieldBreak(p);
    check('a broken guard demorphs him', p.mech.demorphed === true && p.mech.demorphT > 0);
    p.stunT = 0; p.hitstun = 0; p.atk = null;
    p.mech.imagination = TOQ_PUNCH_COST;
    startAttack(p, 'light');
    check('Z becomes the Imagination Punch at 50%',
          !!p.atk && p.atk.def.imagPunch === true, p.atk && p.atk.def.name);
    check('with 30f of startup and 15 damage',
          p.atk.def.st === 30 && p.atk.def.dmg === 15);
    check('and it spends the gauge', p.mech.imagination === 0);
    check('it breaks shields 3x as fast', p.atk.def.shieldMul === 3.0);
    // under the threshold it is the ordinary jab again
    p.atk = null; p.mech.imagination = 10;
    startAttack(p, 'light');
    check('under 50% he throws the normal jab', !!p.atk && !p.atk.def.imagPunch);
    // and the failsafe lifts on its own
    p.mech.demorphT = 1;
    updateMech(p);
    check('the transformation comes back', p.mech.demorphed === false);
  }

  console.log('== Red Ressha burn ==');
  {
    const [p, q] = reset();
    q.dmg = 0; q.burnT = 0;
    applyHit(q, p, { dmg: 5, base: 4, scale: 0.05, ang: 20, burn: TOQ_BURN_DUR }, q.x, q.y);
    check('the red round sets them alight', q.burnT === TOQ_BURN_DUR && q.burnBy === p.idx);
    const d0 = q.dmg;
    q.hitstun = 0; q.stunT = 0;
    tick(62);
    check('burning ticks damage', q.dmg > d0, d0 + ' -> ' + q.dmg);
    check('and it is credited to whoever lit it', q.lastHitBy === p.idx);
    q.burnT = 1; tick(2);
    check('the fire goes out', q.burnT === 0 && q.burnBy === -1);
  }

  console.log('== wind-up art is released, not welded on ==');
  {
    // Deliberately ROSTER-WIDE rather than ToQ-specific, like the sheet checks in
    // gokaired_test.js: the cause was an engine mismatch, not one character's kit.
    // startAttack builds the in-hand summon for kind 'strike' as well as the three
    // special kinds, but onSpecialActive only ever released the specials -- so any
    // NON-MELEE strike left its wind-up sprite stuck to the fighter for the rest of the
    // stock. That was ToQ 1gou's 213px Hyper express and Patren 1gou's badge; Lupin was
    // spared only because his Itadaki Strike is melee and never builds one.
    const stuck = [];
    for (const id of ROSTER) {
      const c = CHARS[id];
      const isToq = c.mech === 'imagination';
      if (!c.strike && !isToq) continue;
      fighterCount = 2; mode = 'watch';
      cursors = [ROSTER.indexOf(id), ROSTER.indexOf('deka'), 0, 0];
      locked = [true,true,true,true]; skinSel = [-1,-1,-1,-1];
      startFight(); countdown = 0;
      const a = players[0], b = players[1];
      a.cpu = false; b.cpu = false; a.invuln = 0; b.invuln = 0;
      a.x = 300; b.x = 900; a.facing = 1; a.y = PLATFORMS[0].y; a.grounded = true;
      if (isToq) { a.mech.imagination = 100; a.spCoolK = 0; tryLastTrain(a); }
      else { a.mech.slots = BOOST_MAX; a.spCoolK = 0; tryStrike(a); }
      let sawWindup = false;
      for (let f = 0; f < 200; f++) { updateFight(); if (a.summon) sawWindup = true; }
      if (a.summon) stuck.push(id + ':' + a.summon.sprite);
      // the summon must still APPEAR during the wind-up -- clearing it early would be
      // the opposite bug, a finisher that forms nothing in his hands
      if (!c.strike || !c.strike.melee) {
        check(id + ': the wind-up art forms in his hands', sawWindup);
      }
    }
    check('no fighter is left holding its wind-up art', stuck.length === 0, stuck.join(','));
  }

  console.log('== the CPU actually uses the mechanic ==');
  {
    // Before this, nothing in the AI ever set tapMech for him and nothing ever pressed
    // Z+X together, so a CPU ToQ 1gou fought the whole match in base red with no
    // finisher -- the kit was there and simply never fired.
    fighterCount = 2; mode = 'watch';
    cursors = [ROSTER.indexOf('toq1gou'), ROSTER.indexOf('shinken'), 0, 0];
    locked = [true, true, true, true]; skinSel = [-1, -1, -1, -1];
    startFight(); players.forEach(x => x.cpu = true);
    const me = players[0];
    const seen = new Set([me.mech.colourIdx]);
    let hyper = 0, punches = 0, slides = 0;
    for (let f = 0; f < 9000 && winner === -1; f++) {
      updateFight();
      seen.add(me.mech.colourIdx);
      if (me.mech.hyperTimer > 0) hyper++;
      if (me.atk && me.atk.def && me.atk.def.imagPunch) punches++;
      if (me.slideT > 0) slides++;
    }
    check('it transfers between Norikae colours (' + seen.size + ' of 5 seen)', seen.size >= 3,
          [...seen].join(','));
    check('it reaches the Hyper Last Train Crash', hyper > 0, 'hyper frames ' + hyper);
    check('and it rides the Rail Slide', slides > 0, 'slide frames ' + slides);
  }

  console.log('== HUD ==');
  {
    const [p] = reset();
    p.mech.colourIdx = 2; p.mech.imagination = 60; p.mech.demorphed = false; p.mech.hyperTimer = 0;
    const h = mechHUD(p);
    check('the plate names the loaded weapon', h.label === 'SHINGOUHAMMER', h.label);
    check('it shows the Ressha key icon', h.icon === 'toqkeyyellow', h.icon);
    check('the gauge is the railway track', h.track === true);
    check('it reads ready at 50%+', h.ready === true);
    p.mech.hyperTimer = 120;
    check('Hyper takes over the plate', mechHUD(p).label === 'HYPER ToQ 1GOU');
    p.mech.hyperTimer = 0; p.mech.demorphed = true;
    check('and demorphed says so', mechHUD(p).label === 'DEMORPHED');
    check('the movelist documents him', !!MECH_BLURBS.imagination &&
          specialRows(CHARS.toq1gou).length === 5);
  }

  console.log(fails ? '\n' + fails + ' FAILURES' : '\nALL CHECKS PASSED');
  process.exit(fails ? 1 : 0);
}
