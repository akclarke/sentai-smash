'use strict';
// BoukenRed -- BOUKEN WEAPON SWAP. V1 and V2 are two complete reference sheets of the
// same fighter: pressing the mech button redraws every animation he has, it is not a
// weapon overlay. roster_test only proves the matchups do not crash, so these are the
// things that design actually rests on:
//
//   * both sheets load, and EVERY anim his kit names is populated on BOTH of them --
//     a gap on one sheet shows up as a placeholder box only after you swap
//   * R-SHIFT alone toggles the sheet; R-SHIFT + C still deploys a Precious, so adding
//     the swap did not cost him the chest mechanic
//   * the tool IS the sheet: swapping changes his Z-chain stats as well as his art,
//     and `tool` / `weaponSheet` can never disagree
//   * Side-X autoswaps the weapon as part of the attack
//   * he cannot swap mid-attack, in hitstun, or through a dodge
//   * he actually fights on V2 -- every move driven on the swapped sheet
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
  const reset = () => {
    fighterCount = 2; mode = 'watch';
    cursors = [ROSTER.indexOf('boukenred'), ROSTER.indexOf('mega'), 0, 0];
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
  const NONE = { left: false, right: false, up: false, down: false, shield: false };
  const SHIELD = Object.assign({}, NONE, { shield: true });

  console.log('== registration ==');
  {
    check('boukenred is on the roster', ROSTER.includes('boukenred'));
    check('the swap sheet ships as an extra atlas', EXTRA_ATLASES.includes('boukenred_v2'));
    check('both sheets loaded', !!atlases.boukenred && !!atlases.boukenred_v2);
    check('boukenred_v2 is NOT a roster slot of its own',
          !ROSTER.includes('boukenred_v2'), 'it would show up as a 26th tile');
    // The whole design rests on this: the anim selector picks BY NAME and the atlas
    // swaps underneath it, so a name missing on either sheet is a placeholder box.
    const named = new Set();
    const walk = o => {
      if (!o || typeof o !== 'object') return;
      if (Array.isArray(o)) return o.forEach(walk);
      if (typeof o.anim === 'string') named.add(o.anim);
      Object.values(o).forEach(walk);
    };
    walk(CHARS.boukenred);
    // plus the state poses the engine drives directly, by name, every frame
    ['idle', 'walk', 'run', 'jumpstart', 'jump', 'jumpapex', 'jumpfall', 'landing',
     'block', 'hurt', 'hurtheavy'].forEach(a => named.add(a));
    const names = [...named].sort();
    check('his kit names ' + names.length + ' distinct poses', names.length >= 25);
    for (const id of ['boukenred', 'boukenred_v2']) {
      const A = atlases[id].data.anims;
      const miss = names.filter(a => !(A[a] && A[a].length));
      check(id + ': every pose his kit names is populated', miss.length === 0, miss.join(','));
    }
    // A sliver frame is what a bad slice looks like from the outside.
    for (const id of ['boukenred', 'boukenred_v2']) {
      const A = atlases[id].data.anims;
      const bad = [];
      for (const n of Object.keys(A)) A[n].forEach((f, i) => {
        if (f.w < 12 || f.h < 12) bad.push(n + '[' + i + ']=' + f.w + 'x' + f.h);
      });
      check(id + ': no sliver frames', bad.length === 0, bad.join(','));
    }
  }

  console.log('== the swap itself ==');
  {
    const [p] = reset();
    check('starts on the Javelin sheet', p.mech.weaponSheet === 1 && p.mech.tool === 'javelin',
          p.mech.tool + '/' + p.mech.weaponSheet);
    check('Javelin draws from the base atlas', atlasIdFor(p) === 'boukenred', atlasIdFor(p));

    check('R-SHIFT alone swaps', mechAction(p, NONE) === true);
    check('...to the Survi-Blade', p.mech.weaponSheet === 2 && p.mech.tool === 'blade',
          p.mech.tool + '/' + p.mech.weaponSheet);
    check('...which draws from the swap atlas', atlasIdFor(p) === 'boukenred_v2', atlasIdFor(p));
    // Not a recolour of one image: two separately-packed sheets with their own
    // geometry. `atlases[id]` is {data,img}, so compare what actually differs.
    check('...and V2 is a genuinely separate sheet',
          atlases.boukenred.img !== atlases.boukenred_v2.img &&
          JSON.stringify(atlases.boukenred.data.anims) !==
          JSON.stringify(atlases.boukenred_v2.data.anims));

    check('R-SHIFT again swaps back', mechAction(p, NONE) === true);
    check('...to the Javelin', p.mech.weaponSheet === 1 && p.mech.tool === 'javelin');
    check('...drawing from the base atlas again', atlasIdFor(p) === 'boukenred');

    check('the swap costs no Endurance', p.mech.endurance === 100, '' + p.mech.endurance);
    check('the swap spends no chest', p.mech.cache === 0, '' + p.mech.cache);
    // the whole point of the coupling: the Z-chain really is a different weapon
    const jav = JSON.stringify(CHARS.boukenred.toolKits.javelin.combo || CHARS.boukenred.combo);
    advSetTool(p, 'blade');
    const bld = JSON.stringify(zKit(p).combo);
    check('the two tools have genuinely different Z-chain stats', jav !== bld);
    check('...and the Blade chains faster than the Javelin',
          zKit(p).combo[0].st < CHARS.boukenred.combo[0].st,
          zKit(p).combo[0].st + ' vs ' + CHARS.boukenred.combo[0].st);
  }

  console.log('== it did not cost him the Precious ==');
  {
    const [p] = reset();
    check('the cycle is the two V3 sheets', ADV_TOOLS.length === 2 &&
          ADV_TOOLS[0] === 'javelin' && ADV_TOOLS[1] === 'blade', ADV_TOOLS.join(','));
    p.mech.cache = 2; p.mech.cool = 0;
    check('R-SHIFT + C deploys a Precious', mechAction(p, SHIELD) === true);
    check('...it spent a chest', p.mech.cache === 1, '' + p.mech.cache);
    check('...it armed a buff', !!p.mech.buffType && p.mech.buffTimer === ADV_BUFF_DUR, p.mech.buffType);
    check('...and it did NOT swap the sheet', p.mech.weaponSheet === 1 && p.mech.tool === 'javelin');

    p.mech.cool = 0; p.mech.cache = 0;
    check('R-SHIFT + C with no chest does nothing', mechAction(p, SHIELD) === false);
    check('...and still does not swap the sheet', p.mech.weaponSheet === 1);
    // the swap must stay free even while the buff path is on cooldown
    p.mech.cool = ADV_BUFF_COOL;
    check('the sheet swap ignores the Precious cooldown', mechAction(p, NONE) === true);
    check('...it swapped', p.mech.weaponSheet === 2);
  }

  console.log('== the effect plates are FX, not frames ==');
  {
    const [p] = reset();
    const C = CHARS.boukenred;
    const withFx = [['neutral', C.neutral], ['side', C.side], ['downspec', C.downspec]];
    // Every plate the defs name has to have been sliced and embedded, or the move
    // silently draws nothing over the fighter.
    const missing = [];
    for (const [label, def] of withFx) {
      for (const f of def.arcfx.frames) if (!fxSprites[f]) missing.push(label + ':' + f);
    }
    check('every effect plate the specials name is loaded', missing.length === 0, missing.join(','));

    // The rubble/flash must NOT also be sitting in his animation list -- that was the
    // bug: frames he is absent from were being played as poses.
    const anims = atlases.boukenred.data.anims;
    const plateNames = withFx.flatMap(([, d]) => d.arcfx.frames);
    check('no effect plate leaked into his frame list',
          !Object.keys(anims).some(a => plateNames.includes(a)));

    // Swapping weapon has to swap the plate too, where the Blade sheet drew its own.
    advSetTool(p, 'javelin');
    const jav = C.neutral.arcfx.frames.map(f => resolveFx(p, f));
    advSetTool(p, 'blade');
    const bld = C.neutral.arcfx.frames.map(f => resolveFx(p, f));
    check('the Blade sheet supplies its own neutral plate',
          jav.join() !== bld.join(), jav[0] + ' vs ' + bld[0]);
    check('...and every resolved plate exists', bld.every(f => !!fxSprites[f]), bld.join(','));
    // Anything the Blade sheet did NOT redraw falls back to the Javelin plate rather
    // than vanishing.
    check('unredrawn plates fall back rather than disappear',
          C.downspec.arcfx.frames.every(f => !!fxSprites[resolveFx(p, f)]));

    // The burst is what hits you, so the box has to span it, not his arm.
    check('the ground burst has a hitbox wider than his reach',
          C.downspec.box[2] >= 150, 'w=' + C.downspec.box[2]);
    check('the neutral blast hits as well as draws', !!C.neutral.box && C.neutral.dmg > 0);
    check('the crescent box is sized to the crescent', C.side.box[2] >= 90, 'w=' + C.side.box[2]);
  }

  console.log('== Side-X autoswaps ==');
  {
    const [p] = reset();
    check('starts on the Javelin', p.mech.tool === 'javelin');
    startAttack(p, 'sspecial', CHARS.boukenred.side);
    check('Side-X swapped him to the Blade', p.mech.tool === 'blade', p.mech.tool);
    check('...and the sheet followed', p.mech.weaponSheet === 2 &&
          atlasIdFor(p) === 'boukenred_v2', atlasIdFor(p));
    p.atk = null; p.spCool = p.spCool2 = p.spCool3 = p.spCoolS = p.spCoolU = 0;
    startAttack(p, 'sspecial', CHARS.boukenred.side);
    check('Side-X again swaps back to the Javelin', p.mech.tool === 'javelin', p.mech.tool);
    check('...and so does the sheet', atlasIdFor(p) === 'boukenred');
    // never let the two views of the same fact drift
    let drift = null;
    for (let i = 0; i < 12; i++) {
      p.atk = null; p.mech.endurance = 100;
      p.spCool = p.spCool2 = p.spCool3 = p.spCoolS = p.spCoolU = 0;
      if (i % 2) mechAction(p, NONE); else startAttack(p, 'sspecial', CHARS.boukenred.side);
      const want = p.mech.tool === 'blade' ? 2 : 1;
      if (p.mech.weaponSheet !== want) drift = 'i=' + i + ' ' + p.mech.tool + '/' + p.mech.weaponSheet;
    }
    check('tool and weaponSheet never disagree across mixed swaps', drift === null, drift);
  }

  console.log('== when he cannot swap ==');
  {
    let [p] = reset();
    startAttack(p, 'heavy', CHARS.boukenred.heavy);
    check('no swap mid-attack', mechAction(p, NONE) === false);
    check('...still on V1', p.mech.weaponSheet === 1);

    [p] = reset();
    p.hitstun = 12;
    check('no swap in hitstun', mechAction(p, NONE) === false);

    [p] = reset();
    p.dodge = 10;
    check('no swap through a dodge', mechAction(p, NONE) === false);
  }

  console.log('== he actually fights on V2 ==');
  {
    const [p] = reset();
    mechAction(p, NONE);
    check('swapped to V2 for the fight', p.mech.weaponSheet === 2);
    // Drive every move his kit can start and confirm the ANIM RESOLVES ON V2 -- if it
    // fell through to a name the swap sheet lacks, drawFighter would draw a placeholder.
    const A = atlases.boukenred_v2.data.anims;
    const bad = [];
    const starts = [
      ['combo0', () => startCombo(p, 0)],
      ['combo1', () => startCombo(p, 1)],
      ['combo2', () => startCombo(p, 2)],
      ['heavy', () => startAttack(p, 'heavy', CHARS.boukenred.heavy)],
      ['crouchatk', () => startAttack(p, 'light', zKit(p).crouchatk)],
      // The real X moves are the directional set. `special`/`special2` on the char are
      // movelist stubs (name + cooldown only), not defs -- driving those would prove
      // nothing about the sheet.
      ['neutral', () => startAttack(p, 'special', CHARS.boukenred.neutral)],
      ['side', () => startAttack(p, 'sspecial', CHARS.boukenred.side)],
      ['upspec', () => startAttack(p, 'strike', CHARS.boukenred.upspec)],
      ['downspec', () => startAttack(p, 'special2', CHARS.boukenred.downspec)],
    ];
    for (const [label, s] of starts) {
      p.atk = null; p.hitstun = 0; p.mech.endurance = 100;
      try { s(); } catch (e) { bad.push(label + ' threw:' + e.message); continue; }
      if (!(A[p.anim] && A[p.anim].length)) bad.push(label + '->' + p.anim);
      tick(6);
    }
    check('every move he starts resolves to a pose that exists on V2', bad.length === 0, bad.join(','));

    // and the airs, which come out of zKit
    const airBad = [];
    for (const [k, def] of Object.entries(zKit(p).airs)) {
      p.atk = null; p.grounded = false;
      startAttack(p, 'air', def);
      if (!(A[p.anim] && A[p.anim].length)) airBad.push(k + '->' + p.anim);
    }
    check('every aerial resolves on V2', airBad.length === 0, airBad.join(','));

    // a real match on the swapped sheet, drawn every frame
    const [r, s2] = reset();
    const swapped = mechAction(r, NONE);
    r.cpu = true; s2.cpu = true;
    let threw = null, flips = 0, drift = null;
    try {
      for (let i = 0; i < 900; i++) {
        const was = r.mech.weaponSheet;
        updateFight(); drawFighter(r);
        if (r.mech.weaponSheet !== was) flips++;
        // the invariant that has to hold every single frame of a live match
        const want = r.mech.tool === 'blade' ? 2 : 1;
        if (drift === null && r.mech.weaponSheet !== want) {
          drift = 'frame ' + i + ': ' + r.mech.tool + '/' + r.mech.weaponSheet;
        }
      }
    } catch (e) { threw = e.message; }
    check('900 frames of CPU brawl on the swap sheet, drawn every frame', threw === null, threw);
    check('  the R-SHIFT swap took', swapped === true);
    // He is EXPECTED to flip during the brawl now -- Side-X autoswaps, so a CPU that
    // uses its side special changes weapon. What must never happen is the two views
    // of that fact disagreeing.
    check('  tool and sheet agreed on every frame of a live match', drift === null, drift);
    console.log('        (he swapped weapons ' + flips + 'x during the brawl)');
  }

  console.log(fails ? '\n' + fails + ' FAILURES' : '\nALL CHECKS PASSED');
  if (fails) process.exitCode = 1;
}
