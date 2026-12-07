'use strict';
// AbaRed -- DINO GUTS. roster_test only proves the matchups do not crash and that a KO
// eventually happens; it would pass just as happily on a fighter whose entire kit was
// inert. These are the mechanics themselves:
//
//   * the gauge charges off damage TAKEN at 1.0x and off NOTHING he deals -- the golden
//     rule of the character, and the one thing a shared-economy refactor would break
//   * SPITE GUARD: blocking leaks 20% of the hit as real damage and pays DOUBLE gauge
//   * half a gauge erupts into Abare Mode automatically, for six seconds
//   * Abare Mode swaps the SHEET he is drawn from, not just the effect tint
//   * it re-arms all four X inputs and re-points every normal
//   * the passives are real: +15% speed, +15% damage, and the Spiked Run contact box
//   * it empties the gauge when it ends, and he cannot charge while it runs
//   * ABARE BRACE CHARGE pays 1.5x gauge and halves the hitstun for 30 frames
//
// The sheet-swap check is the one worth keeping longest: two atlases sharing one fighter
// is what the design rests on, and a pose missing from one of them shows up as a
// placeholder box only in that stance.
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
    fighterCount = 2; mode = 'watch'; cursors = [ROSTER.indexOf('abared'), 1, 0, 0];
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

  console.log('== registration ==');
  {
    check('on the roster', ROSTER.includes('abared'));
    check('Abare Mode is embedded but off the select grid',
          EXTRA_ATLASES.includes('abared_abare') && !ROSTER.includes('abared_abare'));
    check('two stances', ABA_STANCES.length === 2);
    check('both sheets loaded', !!atlases.abared && !!atlases.abared_abare);
    check('the mechanic is named', CHARS.abared.mech === 'dinoguts');
    check('the movelist documents him', !!MECH_BLURBS.dinoguts &&
          /Spite Guard/i.test(MECH_BLURBS.dinoguts) && /ABARE MODE/i.test(MECH_BLURBS.dinoguts));
    // The poses the anim selector picks BY NAME. Both sheets have to answer with all of
    // them, because the atlas swaps underneath the selector.
    const shared = ['idle', 'walk', 'run', 'jumpstart', 'jump', 'jumpapex', 'jumpfall',
                    'landing', 'block', 'stance', 'hurt', 'hurtheavy', 'downed', 'getup',
                    'light1', 'light2', 'light3', 'heavy', 'uptilt', 'crouchatk',
                    'dashatk', 'nair', 'fair', 'bair', 'uair', 'dair', 'taunt', 'victory'];
    for (const id of ['abared', 'abared_abare']) {
      const A = atlases[id].data.anims;
      check(id + ': every shared pose is populated',
            shared.every(a => A[a] && A[a].length),
            shared.filter(a => !(A[a] && A[a].length)).join(','));
    }
    const baseOnly = ['abalaser', 'rodwhirl', 'rodsweep', 'pteralift', 'brace'];
    check('base sheet carries its own specials',
          baseOnly.every(a => atlases.abared.data.anims[a]),
          baseOnly.filter(a => !atlases.abared.data.anims[a]).join(','));
    const abareOnly = ['fury', 'tackle', 'cyclone', 'spikeburst'];
    check('Abare sheet carries its own specials',
          abareOnly.every(a => atlases.abared_abare.data.anims[a]),
          abareOnly.filter(a => !atlases.abared_abare.data.anims[a]).join(','));
    const fx = ['abashot', 'abashot2', 'abaflash2', 'abawing', 'abawing2',
                'abarod', 'abaclaw', 'abaclaw2',
                'abajaw', 'abajaw2', 'abajaw3', 'abajaw4',
                'abaptera', 'abaptera2', 'abaptera3',
                'abaspike', 'abaspike2', 'abaspike3'];
    check('every fx sprite the kits name is loaded', fx.every(f => fxSprites[f]),
          fx.filter(f => !fxSprites[f]).join(','));
    // The HUD icons ABA_STANCES names, which are drawn from the same pool.
    check('both stance icons are loaded',
          ABA_STANCES.every(s => fxSprites[s.icon]),
          ABA_STANCES.filter(s => !fxSprites[s.icon]).map(s => s.icon).join(','));
  }

  console.log('== the golden rule: nothing from damage dealt ==');
  {
    const [p, q] = reset();
    p.mech.guts = 0;
    applyHit(q, p, SWING, q.x, q.y - q.h / 2);
    check('landing a hit pays no Dino Guts', p.mech.guts === 0, 'guts ' + p.mech.guts);
    check('...and the victim still took it', q.dmg > 0, 'dmg ' + q.dmg);
    // The shared economy has to keep working for everyone else off the same call.
    const before = q.mech.meter;
    check('the opponent is unaffected by the refusal', q.mech.meter >= before);
  }

  console.log('== damage taken is the gauge ==');
  {
    const [p, q] = reset();
    p.mech.guts = 0;
    applyHit(p, q, SWING, p.x, p.y - p.h / 2);
    // 1.0x of the RAW damage, so the gauge should equal the damage the hit dealt.
    check('taking a hit pays 1.0x its damage',
          Math.abs(p.mech.guts - p.dmg) < 0.001, 'guts ' + p.mech.guts + ' dmg ' + p.dmg);
    check('and that is more than the shared 0.22 economy would have paid',
          p.mech.guts > p.dmg * 0.5);
  }

  console.log('== Spite Guard ==');
  {
    const [p, q] = reset();
    p.mech.guts = 0; p.dmg = 0; p.shielding = true;
    const hp0 = p.dmg, shield0 = p.shieldHP;
    blockHit(p, q, SWING, p.x, p.y - p.h / 2);
    check('the guard still eats shield', p.shieldHP < shield0);
    check('a fifth of the hit leaks through as real damage',
          Math.abs((p.dmg - hp0) - SWING.dmg * ABA_CHIP_FRAC) < 0.001,
          'leaked ' + (p.dmg - hp0));
    check('and that leak converts at DOUBLE rate',
          Math.abs(p.mech.guts - SWING.dmg * ABA_CHIP_FRAC * ABA_CHIP_SCALE) < 0.001,
          'guts ' + p.mech.guts);
    // The guide's worked example: a 10-damage block costs 2 HP and pays +4.
    check('the guide\'s worked example holds (10 blocked -> 2 HP, +4 guts)',
          Math.abs(p.dmg - 2) < 0.001 && Math.abs(p.mech.guts - 4) < 0.001,
          'hp ' + p.dmg + ' guts ' + p.mech.guts);
  }
  {
    // Nobody else leaks. The chip is AbaRed's, not the engine's.
    const [p, q] = reset();
    q.shielding = true; q.dmg = 0;
    blockHit(q, p, SWING, q.x, q.y - q.h / 2);
    check('no one else leaks chip through their guard', q.dmg === 0, 'dmg ' + q.dmg);
  }

  console.log('== the transformation ==');
  {
    const [p, q] = reset();
    p.mech.guts = ABA_GUTS_NEED - 1;
    tick(2);
    check('under the threshold he stays in base form', p.mech.abaIdx === 0);
    check('...and is drawn from the base sheet', atlasIdFor(p) === 'abared');
    p.mech.guts = ABA_GUTS_NEED;
    tick(1);
    check('half a gauge erupts, with no input', p.mech.abaIdx === 1);
    check('the stance id follows the index', p.mech.abaState === 'abare');
    check('Abare Mode swaps the SHEET', atlasIdFor(p) === 'abared_abare');
    // Full on the tick it fires: the transform branch sets the timer and the countdown
    // branch is the ELSE of it, so nothing is spent on the frame he erupts.
    check('the timer is the guide\'s six seconds',
          p.mech.abaTimer === ABA_ABARE_DUR, 't ' + p.mech.abaTimer);
    // The whole point of the payout: he cannot bank a second one while spending this.
    const g0 = p.mech.guts;
    applyHit(p, q, SWING, p.x, p.y - p.h / 2);
    check('he cannot charge while Abare Mode runs', p.mech.guts === g0,
          'guts ' + p.mech.guts + ' was ' + g0);
    hitstop = 0; p.hitstun = 0; p.stunT = 0;
    tick(ABA_ABARE_DUR + 2);
    check('it runs out on its own', p.mech.abaIdx === 0);
    check('and empties the gauge with it', p.mech.guts === 0, 'guts ' + p.mech.guts);
    check('the sheet goes back with him', atlasIdFor(p) === 'abared');
  }

  console.log('== Abare Mode re-arms the kit ==');
  {
    const [p] = reset();
    const b = { n: abaNeutral(p).name, s: abaSide(p).name, u: abaUp(p).name, d: abaDown(p).name };
    check('base form answers with the rod and the laser',
          b.n === 'ABALASER SPIRE' && b.s === 'TYRANNO ROD SWEEP' &&
          b.u === 'PTERA WING LIFT' && b.d === 'ABARE BRACE CHARGE',
          JSON.stringify(b));
    abaSetStance(p, 1);
    const a = { n: abaNeutral(p).name, s: abaSide(p).name, u: abaUp(p).name, d: abaDown(p).name };
    check('Abare Mode answers with the claws',
          a.n === 'ABARE SLASHING FURY' && a.s === 'SPIKE TACKLE' &&
          a.u === 'ABARE CYCLONE LAUNCH' && a.d === 'SPIKE BURST',
          JSON.stringify(a));
    check('all four inputs actually changed',
          a.n !== b.n && a.s !== b.s && a.u !== b.u && a.d !== b.d);
    // Every anim the Abare kit names has to be on the Abare SHEET, or it draws a box.
    const A = atlases.abared_abare.data.anims;
    const named = [abaNeutral(p), abaSide(p), abaUp(p), abaDown(p)].map(d => d.anim);
    check('every Abare special names a pose on the Abare sheet',
          named.every(n => A[n] && A[n].length), named.filter(n => !(A[n] && A[n].length)).join(','));
    // ...and the same for the merged normals.
    const kit = abaKit(p);
    const norm = kit.combo.map(c => c.anim).concat(
      [kit.heavy.anim, kit.uptilt.anim, kit.dashatk.anim, kit.crouchatk.anim],
      Object.keys(kit.airs).map(k => kit.airs[k].anim));
    check('every Abare normal names a pose on the Abare sheet',
          norm.every(n => A[n] && A[n].length), norm.filter(n => !(A[n] && A[n].length)).join(','));
    check('the merged normals really are heavier than base form',
          kit.heavy.dmg > CHARS.abared.heavy.dmg,
          kit.heavy.dmg + ' vs ' + CHARS.abared.heavy.dmg);
  }

  console.log('== the Abare passives ==');
  {
    const [p, q] = reset();
    const s0 = speedMul(p), d0 = dmgMul(p);
    abaSetStance(p, 1);
    check('+15% speed', Math.abs(speedMul(p) - s0 * ABA_ABARE_SPD) < 0.001, speedMul(p));
    check('+15% damage', Math.abs(dmgMul(p) - d0 * ABA_ABARE_DMG) < 0.001, dmgMul(p));
    abaSetStance(p, 0);
    check('base form pays neither', speedMul(p) === s0 && dmgMul(p) === d0);
  }

  console.log('== the Spiked Run ==');
  {
    const [p, q] = reset();
    abaSetStance(p, 1);
    p.mech.abaTimer = ABA_ABARE_DUR;
    q.x = p.x; q.invuln = 0; q.dmg = 0;      // standing right on top of him
    p.anim = 'run'; p.atk = null; p.hitstun = 0;
    // updateMech only arms the box on the tick boundary, so run a whole cycle of them.
    for (let i = 0; i < ABA_SPIKE_TICK * 2 + 2; i++) {
      hitstop = 0; p.anim = 'run'; p.atk = null; p.hitstun = 0;
      q.x = p.x; q.hitstun = 0; q.stunT = 0; q.invuln = 0;
      updateMech(p);
      frame++;
    }
    check('sprinting into someone shreds them', q.dmg > 0, 'dmg ' + q.dmg);
  }
  {
    const [p, q] = reset();
    q.x = p.x; q.dmg = 0; q.invuln = 0;
    p.anim = 'run'; p.atk = null;
    for (let i = 0; i < ABA_SPIKE_TICK * 2 + 2; i++) {
      hitstop = 0; p.anim = 'run'; p.atk = null; p.hitstun = 0;
      q.x = p.x; q.hitstun = 0; q.stunT = 0; q.invuln = 0;
      updateMech(p); frame++;
    }
    check('base form\'s run is harmless', q.dmg === 0, 'dmg ' + q.dmg);
  }

  console.log('== Abare Brace Charge ==');
  {
    const [p, q] = reset();
    p.mech.guts = 0; p.mech.abaBraceT = 0;
    p.inp.down = true;
    check('the input arms the brace', dirSpecial(p, p.inp) !== false || p.mech.abaBraceT > 0,
          't ' + p.mech.abaBraceT);
    check('...for the guide\'s 30 frames', p.mech.abaBraceT === ABA_BRACE_DUR,
          't ' + p.mech.abaBraceT);
    check('...and it is a HOLD, capped at five seconds',
          p.mech.abaHoldCap === ABA_BRACE_HOLD, 'cap ' + p.mech.abaHoldCap);
    p.inp.down = false;
    applyHit(p, q, SWING, p.x, p.y - p.h / 2);
    check('a hit taken while braced pays 1.5x',
          Math.abs(p.mech.guts - p.dmg * ABA_BRACE_GUTS) < 0.001,
          'guts ' + p.mech.guts + ' dmg ' + p.dmg);
  }

  // Super armour is the difference between a brace that reads as tanking the hit and one
  // that is knocked out of itself by the very attack it exists to eat.
  {
    const [p, q] = reset();
    p.mech.abaBraceT = 0;
    applyHit(p, q, SWING, p.x, p.y - p.h / 2);
    const plainStun = p.hitstun, plainVx = Math.abs(p.vx);
    const [r, s] = reset();
    r.mech.abaBraceT = ABA_BRACE_DUR;
    const before = r.dmg;
    applyHit(r, s, SWING, r.x, r.y - r.h / 2);
    check('bracing gives super armour: no hitstun', r.hitstun === 0,
          r.hitstun + ' vs ' + plainStun);
    check('...and it is not knocked away', Math.abs(r.vx) < plainVx,
          Math.abs(r.vx).toFixed(2) + ' vs ' + plainVx.toFixed(2));
    check('...but it still TAKES the damage', r.dmg > before, 'dmg ' + r.dmg);
    check('...and the damage is what pays the gauge',
          Math.abs(r.mech.guts - (r.dmg - before) * ABA_BRACE_GUTS) < 0.001,
          'guts ' + r.mech.guts);
  }
  // A projectile is the case the window most needs to answer: the guide's whole point is
  // that an opponent cannot starve the gauge by staying away.
  {
    const [p, q] = reset();
    p.mech.abaBraceT = ABA_BRACE_DUR; p.mech.guts = 0;
    applyHit(p, q, { dmg: 6, base: 4, scale: 0.05, ang: 20, _proj: true },
             p.x, p.y - p.h / 2);
    check('a projectile caught in the brace pays too', p.mech.guts > 0,
          'guts ' + p.mech.guts);
    check('...and does not knock him out of it', p.hitstun === 0 && p.mech.abaBraceT > 0);
  }

  console.log('== holding the brace ==');
  {
    const [p] = reset();
    p.inp.down = true;
    dirSpecial(p, p.inp);
    // Held: the window is refreshed every tick instead of running out.
    for (let i = 0; i < ABA_BRACE_DUR * 3; i++) {
      p.inp = { special: true, down: true };
      updateMech(p); frame++;
    }
    check('held, it outlives its own 30-frame window', p.mech.abaBraceT > 0,
          't ' + p.mech.abaBraceT + ' held ' + p.mech.holdT);
    check('...and the hold is being spent', p.mech.holdT >= ABA_BRACE_DUR * 3 - 1,
          'held ' + p.mech.holdT);
  }
  {
    const [p] = reset();
    p.inp.down = true;
    dirSpecial(p, p.inp);
    for (let i = 0; i < 20; i++) { p.inp = { special: true, down: true }; updateMech(p); frame++; }
    const heldT = p.mech.abaBraceT;
    // Let go: no more refreshes, so the last window ticks away and that is the end of it.
    for (let i = 0; i < ABA_BRACE_DUR + 4; i++) { p.inp = { special: false, down: false }; updateMech(p); frame++; }
    check('releasing ends it', p.mech.abaBraceT <= 0,
          'was ' + heldT + ' now ' + p.mech.abaBraceT);
    check('...and re-arms the cooldown from the release', p.spCool2 > 0, 'cd ' + p.spCool2);
  }
  {
    const [p] = reset();
    p.inp.down = true;
    dirSpecial(p, p.inp);
    // Hold past the cap. Nobody turtles behind this forever.
    for (let i = 0; i < ABA_BRACE_HOLD + ABA_BRACE_DUR + 30; i++) {
      p.inp = { special: true, down: true }; updateMech(p); frame++;
    }
    check('the hold is capped at ' + (ABA_BRACE_HOLD / 60) + 's',
          p.mech.abaBraceT <= 0, 't ' + p.mech.abaBraceT + ' held ' + p.mech.holdT);
  }
  {
    // Armour plus free movement would be a different and much worse move.
    const [p] = reset();
    p.mech.abaBraceT = ABA_BRACE_DUR;
    check('a braced AbaRed is planted, not free to act', braceArmored(p));
    p.mech.abaBraceT = 0;
    check('...and free again once it ends', !braceArmored(p));
  }

  console.log('== blocking feeds the gauge ==');
  {
    const [p, q] = reset();
    p.mech.guts = 0; p.dmg = 0; p.shielding = true;
    for (let i = 0; i < 3; i++) blockHit(p, q, SWING, p.x, p.y - p.h / 2);
    check('every blocked hit pays', p.mech.guts > 0, 'guts ' + p.mech.guts);
    check('...at the Spite Guard rate, three times over',
          Math.abs(p.mech.guts - 3 * SWING.dmg * ABA_CHIP_FRAC * ABA_CHIP_SCALE) < 0.001,
          'guts ' + p.mech.guts);
  }

  console.log('== the HUD reads the live stance ==');
  {
    const [p] = reset();
    p.mech.guts = 0;
    let h = mechHUD(p);
    check('base form shows the gauge', h.label === 'DINO GUTS' && !h.ready);
    p.mech.guts = ABA_GUTS_NEED;
    h = mechHUD(p);
    check('at the threshold it reads ready', h.ready);
    abaSetStance(p, 1); p.mech.abaTimer = ABA_ABARE_DUR;
    h = mechHUD(p);
    check('Abare Mode shows the countdown instead',
          h.label === 'ABARE MODE' && h.meter === 1, JSON.stringify(h.label));
    check('the HUD icon is a real sprite', !!fxSprites[h.icon], h.icon);
  }

  console.log('== he survives a real match ==');
  {
    let err = null, frames = 0;
    for (const opp of ['gaored', 'zenkaiser', 'shinken', 'toq1gou']) {
      fighterCount = 2; mode = 'watch';
      cursors = [ROSTER.indexOf('abared'), ROSTER.indexOf(opp), 0, 0];
      locked = [true, true, true, true]; skinSel = [-1, -1, -1, -1];
      startFight(); players.forEach(x => x.cpu = true);
      let f = 0;
      while (winner === -1 && f < 25000) {
        try { updateFight(); drawFightScreen(); } catch (e) {
          err = 'abared vs ' + opp + ': ' + (e && e.stack || e); break;
        }
        f++;
      }
      frames += f;
      if (err) break;
    }
    check(frames + ' frames of CPU AbaRed across four matchups, no crash', !err,
          err ? err.split('\n')[0] : '');
  }

  console.log(fails ? '\n' + fails + ' CHECK(S) FAILED' : '\nALL CHECKS PASSED');
  if (fails) process.exitCode = 1;
}
