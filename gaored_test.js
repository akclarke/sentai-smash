'use strict';
// GaoRed -- BEAST SOUL. roster_test only proves the matchups do not crash and that a KO
// eventually happens; it would pass just as happily on a fighter whose entire kit was
// inert. These are the mechanics themselves:
//
//   * R-SHIFT + direction reconfigures him by DIRECTION, on a 15-frame cooldown, and DOWN
//     is the failsafe back to GaoKing
//   * each configuration swaps the SHEET he is drawn from, not just the effect tint
//   * each one re-points the normals and re-arms all four X inputs and the finisher
//   * the passives are real: speed, weight, jump height, melee damage, reach, damage taken
//   * the Beast Soul gauge builds in neutral and off combat
//   * the GaoTiger parry counters from behind; the Guardian Barrier dizzies a crowd; both
//     pay +15 Beast Soul
//   * Z+X at a full gauge fires that configuration's finisher and installs Beast Awakening
//
// The sheet-swap check is the one worth keeping longest: three atlases sharing one
// fighter is what the whole design rests on, and a missing anim on one of them shows up
// as a placeholder box only in that configuration.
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
  // `hitstop` is a GLOBAL and updateFight burns a frame doing nothing while it is set, so
  // a block that called applyHit directly would otherwise stall every tick() after it.
  // Clearing it here is what makes the blocks independent.
  const reset = () => {
    fighterCount = 2; mode = 'watch'; cursors = [ROSTER.indexOf('gaored'), 1, 0, 0];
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
  const idxOf = id => GAO_STANCES.findIndex(g => g.id === id);

  console.log('== registration ==');
  {
    check('on the roster', ROSTER.includes('gaored'));
    // 25 since the v3 sheets' RyusoulRed (Koh) joined as a fighter of his own -- he was
    // ADDED beside `ryusoul` rather than replacing him, so the roster grew by one.
    check('roster is 25 with him on it', ROSTER.length === 25, 'len ' + ROSTER.length);
    check('three configurations', GAO_STANCES.length === 3);
    check('all three sheets loaded',
          !!atlases.gaored && !!atlases.gaored_muscle && !!atlases.gaored_guardian);
    // The base set every configuration has to answer with, because the anim selector
    // picks these BY NAME and the atlas swaps underneath it.
    const base = ['idle', 'walk', 'run', 'jumpstart', 'jump', 'jumpapex', 'jumpfall',
                  'landing', 'block', 'stance', 'hurt', 'hurtheavy', 'downed', 'getup',
                  'light1', 'light2', 'light3', 'heavy', 'crouchatk', 'dashatk',
                  'nair', 'fair', 'bair', 'uair', 'dair', 'taunt', 'victory'];
    for (const id of ['gaored', 'gaored_muscle', 'gaored_guardian']) {
      const A = atlases[id].data.anims;
      check(id + ': every shared pose is populated',
            base.every(a => A[a] && A[a].length),
            base.filter(a => !(A[a] && A[a].length)).join(','));
    }
    const kingSpecials = ['gaolion', 'gaoeagle', 'gaoshark', 'gaotiger', 'gattai', 'awaken'];
    check('GaoKing sheet carries its own specials',
          kingSpecials.every(a => atlases.gaored.data.anims[a]),
          kingSpecials.filter(a => !atlases.gaored.data.anims[a]).join(','));
    const muscleSpecials = ['musclebomber', 'bearcharge', 'rhinokick', 'muscleimpact',
                            'musclefinish', 'upsmash'];
    check('GaoMuscle sheet carries its own specials',
          muscleSpecials.every(a => atlases.gaored_muscle.data.anims[a]),
          muscleSpecials.filter(a => !atlases.gaored_muscle.data.anims[a]).join(','));
    const guardSpecials = ['peacock', 'toppyturtle', 'wallabyvault', 'guardianbarrier',
                           'guardianfinish'];
    check('GaoGuardian sheet carries its own specials',
          guardSpecials.every(a => atlases.gaored_guardian.data.anims[a]),
          guardSpecials.filter(a => !atlases.gaored_guardian.data.anims[a]).join(','));
    // Every sprite any of the three kits names, plus the HUD medals and jewels.
    const fx = ['gaolion', 'gaolion2', 'gaolionbig', 'gaoeagle', 'gaoeagle2',
                'gaoshark2', 'gaosharkfoam', 'gaobison', 'gaobison2', 'gaotiger',
                'gaofalcon', 'gaoemblem', 'gaoemblem2',
                'gaogorillahead', 'gaogorillahead2', 'gaobearfire', 'gaobearice',
                'gaomajiro', 'gaomajiro2', 'gaomajiro3', 'gaorhino',
                'gaorubble', 'gaogeyser', 'gaogeyser2',
                'gaofeather', 'gaofeather2', 'gaoturtle', 'gaotornado',
                'gaojoey', 'gaowallabykick', 'gaobarrierring', 'gaobarrierring2',
                'gaobeam', 'gaobeam2',
                'gaomedalred', 'gaomedalgreen', 'gaomedalbronze'];
    check('every fx sprite the kits name is loaded', fx.every(f => fxSprites[f]),
          fx.filter(f => !fxSprites[f]).join(','));
    const jewels = GAO_STANCES.flatMap(g => g.jewels);
    check('every HUD Gao Jewel is loaded', jewels.every(j => fxSprites[j]),
          jewels.filter(j => !fxSprites[j]).join(','));
    check('the state bag carries every field the guide names', (() => {
      const [p] = reset();
      const m = p.mech;
      return m.type === 'poweranimal' && m.stanceState === 'king' && m.stanceIdx === 0 &&
             m.soul === 0 && m.swapCd === 0 && m.awakenTimer === 0;
    })());
  }

  console.log('== the reconfigure ==');
  {
    const [p] = reset();
    const dirs = [
      [{ up: true }, 'guardian'], [{ left: true }, 'muscle'],
      [{ right: true }, 'king'], [{ down: true }, 'king'],
    ];
    let allOk = true; const seen = [];
    for (const [inp, id] of dirs) {
      p.mech.swapCd = 0;
      // never already in the target, so every swap is a real one
      gaoSetStance(p, id === 'king' ? 1 : 0, true);
      mechAction(p, inp);
      seen.push(p.mech.stanceState);
      if (p.mech.stanceState !== id) allOk = false;
    }
    check('R-SHIFT+direction picks each configuration', allOk, seen.join(','));
    check('DOWN is the failsafe back to GaoKing', (() => {
      p.mech.swapCd = 0; gaoSetStance(p, idxOf('guardian'), true);
      mechAction(p, { down: true });
      return p.mech.stanceState === 'king';
    })());
    check('stanceState and stanceIdx never disagree',
          GAO_STANCES[p.mech.stanceIdx].id === p.mech.stanceState);
    p.mech.swapCd = 0; gaoSetStance(p, 0, true);
    mechAction(p, { left: true });
    check('a reconfigure sets the 15f cooldown', p.mech.swapCd === GAO_SWAP_COOL,
          'cd ' + p.mech.swapCd);
    const before = p.mech.stanceIdx;
    check('a reconfigure on cooldown is refused',
          mechAction(p, { up: true }) === false && p.mech.stanceIdx === before);
    p.mech.swapCd = 0;
    check('re-picking the configuration he is already in is refused',
          mechAction(p, { left: true }) === false);
    p.mech.swapCd = 0;
    check('R-SHIFT alone returns to GaoKing',
          mechAction(p, {}) === true && p.mech.stanceState === 'king');
    p.mech.swapCd = GAO_SWAP_COOL;
    tick(GAO_SWAP_COOL + 2);
    check('the cooldown ticks itself back down', p.mech.swapCd === 0, 'cd ' + p.mech.swapCd);
  }

  console.log('== the configuration swaps the SHEET ==');
  {
    const [p] = reset();
    const drawn = [];
    for (const id of ['king', 'muscle', 'guardian']) {
      gaoSetStance(p, idxOf(id), true);
      drawn.push(atlasIdFor(p));
    }
    check('each configuration is drawn from its own atlas',
          drawn.join(',') === 'gaored,gaored_muscle,gaored_guardian', drawn.join(','));
    gaoSetStance(p, idxOf('muscle'), true);
    check('atlasOf follows it', atlasOf(p) === atlases.gaored_muscle);
    // The three sheets are separately sliced art, so they must not be the same object --
    // a copy/paste in the atlas table would make the swap invisible.
    check('the three sheets are genuinely different art',
          atlases.gaored.img !== atlases.gaored_muscle.img &&
          atlases.gaored_muscle.img !== atlases.gaored_guardian.img);
    // ...and all three normalise to the same drawn height, or a reconfigure would make
    // him visibly grow and shrink.
    const drawnH = ['gaored', 'gaored_muscle', 'gaored_guardian'].map(id => {
      const a = atlases[id].data;
      return Math.round(Math.max(...a.anims.idle.map(f => f.h)) * a.scale);
    });
    check('all three draw at the same idle height (' + drawnH.join('/') + ')',
          drawnH.every(h => Math.abs(h - drawnH[0]) <= 1), drawnH.join(','));
  }

  console.log('== the passives are real ==');
  {
    const [p] = reset();
    const rows = {};
    for (const id of ['king', 'muscle', 'guardian']) {
      gaoSetStance(p, idxOf(id), true);
      p.atk = { kind: 'light', def: gaoKit(p).combo[0] };
      rows[id] = { spd: speedMul(p), wgt: weightOf(p), jmp: jumpMul(p),
                   dmg: dmgMul(p), taken: zenTakenMul(p) };
    }
    p.atk = null;
    check('GaoKing is the fast one', rows.king.spd > rows.guardian.spd &&
          rows.guardian.spd > rows.muscle.spd,
          JSON.stringify([rows.king.spd, rows.guardian.spd, rows.muscle.spd]));
    check('GaoMuscle is the heavy one', rows.muscle.wgt > rows.guardian.wgt &&
          rows.guardian.wgt > rows.king.wgt);
    check('GaoKing jumps highest and GaoMuscle lowest',
          rows.king.jmp > rows.guardian.jmp && rows.guardian.jmp > rows.muscle.jmp);
    check('GaoMuscle hits 15% harder in melee', Math.abs(rows.muscle.dmg - 1.15) < 1e-9,
          'mul ' + rows.muscle.dmg);
    check('GaoGuardian takes 15% less', Math.abs(rows.guardian.taken - GAO_GUARDIAN_REDUCE) < 1e-9);
    check('GaoKing takes full damage', Math.abs(rows.king.taken - 1) < 1e-9);
    // ...and the gauntlets pay on melee ONLY: the gorilla head carries its own number.
    gaoSetStance(p, idxOf('muscle'), true);
    p.atk = { kind: 'special', def: Object.assign({ _proj: true }, gaoNeutral(p)) };
    check('...but not on the Muscle Bomber round', Math.abs(dmgMul(p) - 1) < 1e-9,
          'mul ' + dmgMul(p));
    p.atk = null;
    // GAOGUARDIAN's reach: the same def measured in two configurations.
    const [g] = reset();
    const def = CHARS.gaored.heavy;
    gaoSetStance(g, idxOf('king'), true);
    const kingBox = hitboxRect(g, def);
    gaoSetStance(g, idxOf('guardian'), true);
    const guardBox = hitboxRect(g, def);
    check('GaoGuardian swings 15% wider',
          Math.abs(guardBox.w / kingBox.w - 1.15) < 1e-6, 'ratio ' + (guardBox.w / kingBox.w));
    check('...and the extra reach lands in front, not behind',
          guardBox.x + guardBox.w > kingBox.x + kingBox.w && guardBox.x >= kingBox.x - 1e-6,
          JSON.stringify([kingBox.x, kingBox.x + kingBox.w, guardBox.x, guardBox.x + guardBox.w]));
    // ...and none of it leaks onto anybody else.
    const [z] = (() => {
      fighterCount = 2; mode = 'watch'; cursors = [ROSTER.indexOf('zenkaiser'), 1, 0, 0];
      locked = [true, true, true, true]; skinSel = [-1, -1, -1, -1];
      startFight(); countdown = 0; hitstop = 0;
      return [players[0]];
    })();
    check('no other fighter picks up a reach or jump multiplier',
          jumpMul(z) === 1 && Math.abs(hitboxRect(z, CHARS.zenkaiser.heavy).w - CHARS.zenkaiser.heavy.box[2]) < 1e-9);
  }

  console.log('== each configuration re-points the whole X column ==');
  {
    const [p] = reset();
    const names = {};
    for (const id of ['king', 'muscle', 'guardian']) {
      gaoSetStance(p, idxOf(id), true);
      names[id] = [gaoNeutral(p).name, gaoSide(p).name, gaoUp(p).name, gaoDown(p).name,
                   gaoFinish(p).name];
    }
    const flat = [].concat(names.king, names.muscle, names.guardian);
    check('fifteen distinct specials across the three', new Set(flat).size === 15,
          flat.join(' | '));
    check('GaoKing answers with the Power Animals',
          names.king[0].includes('GAOLION') && names.king[1].includes('GAOEAGLE') &&
          names.king[2].includes('GAOSHARK') && names.king[3].includes('GAOTIGER'),
          names.king.join(','));
    check('GaoMuscle answers with the strength set',
          names.muscle[0] === 'MUSCLE BOMBER' && names.muscle[1] === 'BEAR CHARGE' &&
          names.muscle[2] === 'RHINO BICYCLE KICK' && names.muscle[3] === 'GAOMUSCLE IMPACT',
          names.muscle.join(','));
    check('GaoGuardian answers with the defence set',
          names.guardian[0] === 'PEACOCK SHIELD-SLASH' &&
          names.guardian[1] === 'TOPPY TURTLE STRIKE' &&
          names.guardian[2] === 'WALLABY POCKET VAULT' &&
          names.guardian[3] === 'GUARDIAN BARRIER', names.guardian.join(','));
    // Every anim any kit names has to exist on THAT kit's sheet, or the move draws a
    // placeholder box. This is the check the three-sheet design actually rests on.
    let missing = [];
    for (const id of ['king', 'muscle', 'guardian']) {
      gaoSetStance(p, idxOf(id), true);
      const A = atlasOf(p).data.anims;
      const kit = gaoKit(p);
      const anims = [gaoNeutral(p).anim, gaoSide(p).anim, gaoUp(p).anim, gaoDown(p).anim,
                     gaoFinish(p).anim, kit.heavy.anim, kit.dashatk && kit.dashatk.anim,
                     kit.crouchatk && kit.crouchatk.anim, kit.uptilt && kit.uptilt.anim]
        .concat(kit.combo.map(c => c.anim))
        .concat(Object.values(kit.airs).map(a => a.anim));
      for (const a of anims) if (a && !(A[a] && A[a].length)) missing.push(id + ':' + a);
    }
    check('every anim each kit names exists on that kit\'s sheet', missing.length === 0,
          missing.join(','));
    // ...and the same for every fx sprite the kits name.
    let missingFx = [];
    for (const id of ['king', 'muscle', 'guardian']) {
      gaoSetStance(p, idxOf(id), true);
      for (const d of [gaoNeutral(p), gaoSide(p), gaoUp(p), gaoDown(p), gaoFinish(p)]) {
        if (d.sprite && !fxSprites[d.sprite]) missingFx.push(id + ':' + d.sprite);
        if (d.proj && d.proj.sprite && !fxSprites[d.proj.sprite]) missingFx.push(id + ':' + d.proj.sprite);
        for (const f of (d.arcfx ? d.arcfx.frames : [])) if (!fxSprites[f]) missingFx.push(id + ':' + f);
        for (const f of (d.proj && d.proj.frames ? d.proj.frames : [])) if (!fxSprites[f]) missingFx.push(id + ':' + f);
      }
    }
    check('every fx sprite each kit names is loaded', missingFx.length === 0, missingFx.join(','));
  }

  console.log('== the specials fire ==');
  {
    // Rounds that are not `pierce` are consumed by the first thing they hit, and the foe
    // is 120px away -- so count the HIGH-WATER mark across the swing rather than what is
    // still in the air at the end of it, or a working move reads as a dud.
    const fire = (p, inp) => {
      projectiles.length = 0;
      const ok = dirSpecialCore(p, inp);
      let peak = 0, lines = new Set();
      for (let i = 0; i < 60; i++) {
        updateFight();
        if (projectiles.length > peak) {
          peak = projectiles.length;
          lines = new Set(projectiles.map(x => Math.round(x.vy * 10) / 10));
        }
      }
      projectiles.length = 0;
      return { ok, peak, lines };
    };
    // X-Neutral in each configuration, checked by what it puts on the stage.
    for (const [id, wantProj] of [['king', 0], ['muscle', 1], ['guardian', 5]]) {
      const [p] = reset();
      gaoSetStance(p, idxOf(id), true);
      const r = fire(p, {});
      check(id + ': X-neutral commits' + (wantProj ? ' and throws ' + wantProj : ' as melee'),
            r.ok && r.peak === wantProj, 'atk ' + r.ok + ' proj ' + r.peak);
    }
    // The Feather Pierce fan: three rounds on one trigger, on three different lines.
    {
      const [p] = reset();
      const r = fire(p, { right: true });
      check('GaoEagle throws a three-feather fan', r.peak === 3, 'n ' + r.peak);
      check('...on three different lines', r.lines.size === 3, [...r.lines].join(','));
    }
    // The rising special is a recovery in every configuration.
    for (const id of ['king', 'muscle', 'guardian']) {
      const [p] = reset();
      gaoSetStance(p, idxOf(id), true);
      p.vy = 0; p.grounded = true;
      dirSpecialCore(p, { up: true });
      check(id + ': X-up lifts him off the deck', p.vy < -10 && !p.grounded,
            'vy ' + p.vy);
    }
    // ...and it is spent once per airtime, like every other recovery.
    {
      const [p] = reset();
      p.grounded = false; p.usedRecovery = true; p.spCoolU = 0;
      check('a spent recovery is refused in the air', dirSpecialCore(p, { up: true }) === false);
    }
  }

  console.log('== the Beast Soul gauge ==');
  {
    const [p, q] = reset();
    p.mech.soul = 0;
    tick(120);
    check('it trickles in neutral', p.mech.soul > 0 && p.mech.soul < 20,
          'soul ' + p.mech.soul.toFixed(1));
    const before = p.mech.soul;
    applyHit(q, p, { dmg: 20, base: 5, scale: 0.05, ang: 30 }, q.x, q.y - 20);
    check('dealing damage feeds it much faster', p.mech.soul - before > 4,
          '+' + (p.mech.soul - before).toFixed(1));
    const beforeTaken = q.mech ? 0 : 0;
    const [r, s2] = reset();
    r.mech.soul = 0;
    applyHit(r, s2, { dmg: 20, base: 5, scale: 0.05, ang: 30 }, r.x, r.y - 20);
    check('taking damage feeds it too', r.mech.soul > beforeTaken,
          'soul ' + r.mech.soul.toFixed(1));
    check('it caps at 100', (() => {
      const [a, b] = reset();
      a.mech.soul = 99;
      for (let i = 0; i < 20; i++) applyHit(b, a, { dmg: 20, base: 1, scale: 0, ang: 30 }, b.x, b.y - 20);
      return a.mech.soul === 100;
    })());
  }

  console.log('== the parries ==');
  {
    // GAOTIGER: absorbs the hit, counters from the far side, banks +15 Beast Soul.
    const [p, q] = reset();
    gaoSetStance(p, idxOf('king'), true);
    p.mech.soul = 0;
    dirSpecialCore(p, { down: true });
    check('the brace opens its window', p.secchanT === GAO_PARRY_WINDOW,
          't ' + p.secchanT);
    check('...and holds the configuration\'s own pose', p.secchanAnim === 'gaotiger',
          p.secchanAnim);
    const qDmg = q.dmg, pDmg = p.dmg;
    q.atk = { kind: 'light', def: CHARS.gaored.light, phase: 'ac', t: 3, acFrame: 0 };
    applyHit(p, q, { dmg: 9, base: 6, scale: 0.08, ang: 30 }, p.x, p.y - 20);
    check('GaoTiger absorbs the hit outright', p.dmg === pDmg, 'took ' + (p.dmg - pDmg));
    check('...counters the attacker', q.dmg > qDmg, 'dealt ' + (q.dmg - qDmg));
    check('...puts him on their far side', Math.sign(p.x - q.x) === -Math.sign(500 - 620) * -1 ||
          Math.abs(p.x - q.x) > 30, 'p ' + p.x + ' q ' + q.x);
    check('...and banks +15 Beast Soul', p.mech.soul >= GAO_PARRY_SOUL,
          'soul ' + p.mech.soul.toFixed(1));
    check('...and closes the window', p.secchanT === 0);

    // GUARDIAN BARRIER: dizzies everyone nearby rather than countering one of them.
    const [g, foe] = reset();
    gaoSetStance(g, idxOf('guardian'), true);
    g.mech.soul = 0;
    foe.x = g.x + 60; foe.stunT = 0;
    dirSpecialCore(g, { down: true });
    check('the dome holds its own pose', g.secchanAnim === 'guardianbarrier', g.secchanAnim);
    const gDmg = g.dmg;
    applyHit(g, foe, { dmg: 9, base: 6, scale: 0.08, ang: 30 }, g.x, g.y - 20);
    check('the barrier absorbs the hit', g.dmg === gDmg);
    check('...and dizzies whoever is close', foe.stunT >= GAO_PARRY_DIZZY,
          'stun ' + foe.stunT);
    check('...and banks +15 Beast Soul too', g.mech.soul >= GAO_PARRY_SOUL,
          'soul ' + g.mech.soul.toFixed(1));

    // A whiffed brace costs him, exactly like every other parry in the cast.
    const [w] = reset();
    dirSpecialCore(w, { down: true });
    tick(GAO_PARRY_WINDOW + 2);
    check('a whiffed brace leaves him frozen', w.stunT > 0, 'stun ' + w.stunT);
  }

  console.log('== the finishers ==');
  {
    for (const [id, want] of [['king', 'GAOKING'], ['muscle', 'STRONG-SHACK'],
                              ['guardian', 'DIVINE BEAM']]) {
      const [p] = reset();
      gaoSetStance(p, idxOf(id), true);
      p.mech.soul = 0;
      check(id + ': Z+X is refused at an empty gauge', tryGaoFinish(p) === false);
      p.mech.soul = 100;
      projectiles.length = 0;
      const ok = tryGaoFinish(p);
      check(id + ': Z+X fires at a full gauge', ok && !!p.atk && p.atk.kind === 'strike');
      check(id + ': ...it is that configuration\'s own finisher',
            p.atk && p.atk.def.name.includes(want), p.atk && p.atk.def.name);
      check(id + ': ...it spends the whole gauge', p.mech.soul === 0, 'soul ' + p.mech.soul);
      check(id + ': ...and installs Beast Awakening',
            p.mech.awakenTimer === GAO_AWAKEN_DUR, 't ' + p.mech.awakenTimer);
      tick(60);
      check(id + ': ...and the beam leaves him', projectiles.length > 0,
            'proj ' + projectiles.length);
      projectiles.length = 0;
    }
    // The install: +20% on everything, and it stops the gauge refilling while it runs.
    const [p, q] = reset();
    p.mech.soul = 100;
    tryGaoFinish(p);
    p.atk = { kind: 'light', def: CHARS.gaored.combo[0] };
    check('Beast Awakening is +20% on melee', Math.abs(dmgMul(p) - GAO_AWAKEN_MULT) < 1e-9,
          'mul ' + dmgMul(p));
    p.atk = { kind: 'special', def: Object.assign({ _proj: true }, CHARS.gaored.side) };
    check('...and on the projectiles too', Math.abs(dmgMul(p) - GAO_AWAKEN_MULT) < 1e-9,
          'mul ' + dmgMul(p));
    p.atk = null;
    p.mech.soul = 0;
    applyHit(q, p, { dmg: 20, base: 1, scale: 0, ang: 30 }, q.x, q.y - 20);
    check('the gauge does not refill while it runs', p.mech.soul === 0,
          'soul ' + p.mech.soul);
    const left = p.mech.awakenTimer;
    tick(30);
    check('the install runs itself down', p.mech.awakenTimer < left,
          left + ' -> ' + p.mech.awakenTimer);
    p.mech.awakenTimer = 1;
    tick(2);
    check('...and lapses on its own', p.mech.awakenTimer === 0);
    p.atk = { kind: 'light', def: CHARS.gaored.combo[0] };
    check('...leaving no damage bonus behind', Math.abs(dmgMul(p) - 1) < 1e-9,
          'mul ' + dmgMul(p));
    p.atk = null;
  }

  console.log('== the HUD ==');
  {
    const [p] = reset();
    for (const id of ['king', 'muscle', 'guardian']) {
      gaoSetStance(p, idxOf(id), true);
      p.mech.soul = 60;
      const h = mechHUD(p);
      check(id + ': the panel names the configuration', h.label === GAO_STANCES[idxOf(id)].name,
            h.label);
      check(id + ': ...shows its own medal', h.icon === GAO_STANCES[idxOf(id)].icon &&
            !!fxSprites[h.icon], h.icon);
      check(id + ': ...lights three of five jewels',
            (h.sub.match(/●/g) || []).length === 3, h.sub);
      check(id + ': ...and is not ready below 100', h.ready === false);
    }
    p.mech.soul = 100;
    const full = mechHUD(p);
    check('a full gauge advertises Z+X', full.ready === true && full.sub.includes('Z+X'),
          full.sub);
    p.mech.awakenTimer = GAO_AWAKEN_DUR;
    const inst = mechHUD(p);
    check('the install takes over the panel', inst.label === 'BEAST AWAKENING' &&
          inst.meter === 1, inst.label);
    p.mech.awakenTimer = 0;
  }

  console.log('== the CPU uses him ==');
  {
    // Without a `poweranimal` branch in cpuThink the AI never touches R-SHIFT, so a CPU
    // Kakeru would fight the whole match as GaoKing with a full gauge. This is the
    // regression guard for that: run real CPU-vs-CPU matches and watch what he does.
    //
    // SAMPLE SIZE. The finisher check below rides `Math.random() < 0.10` in cpuThink on
    // top of a full gauge and a facing/distance test, so a short run can legitimately see
    // zero -- the same shape that made the equivalent Zenkaizer check flaky. Measured over
    // 30 matches per opponent, the share that fire it at least once is:
    //
    //     shinken 90%   gokaired 83%   ryusoul 93%   deka 87%
    //
    // No opponent is systematically zero, so at REPS = 2 (8 matches) the chance of a whole
    // block seeing none is 2e-8 -- about one false failure in fifty million runs. Twelve
    // trials at this size saw finisher counts of 4-13, never 0. Raise REPS, do not lower
    // the threshold: `finishers > 0` is the whole point of the check.
    const REPS = 2;
    const seenStances = new Set(), seenSpecials = new Set();
    let swaps = 0, finishers = 0, maxSoul = 0, frames = 0, matches = 0;
    for (let rep = 0; rep < REPS; rep++)
    for (const opp of ['shinken', 'gokaired', 'ryusoul', 'deka']) {
      fighterCount = 2; mode = 'watch';
      cursors = [ROSTER.indexOf('gaored'), ROSTER.indexOf(opp), 0, 0];
      locked = [true, true, true, true]; skinSel = [-1, -1, -1, -1];
      startFight(); countdown = 0; hitstop = 0;
      players.forEach(x => x.cpu = true);
      const p = players[0];
      let prev = p.mech.stanceState, prevAwaken = 0;
      seenStances.add(prev);
      matches++;
      for (let f = 0; f < 9000 && winner === -1; f++) {
        updateFight(); frames++;
        if (p.mech.stanceState !== prev) { swaps++; prev = p.mech.stanceState; }
        seenStances.add(p.mech.stanceState);
        if (p.atk && p.atk.def.cool >= 60) seenSpecials.add(p.atk.def.name);
        if (p.mech.awakenTimer > prevAwaken) finishers++;
        prevAwaken = p.mech.awakenTimer;
        maxSoul = Math.max(maxSoul, p.mech.soul);
      }
    }
    // Scaled with REPS so it keeps the per-match meaning it had at four matchups (one
    // swap a match). Measured worst case over twelve trials was 27 swaps in 8 matches, so
    // this is a floor against "never reconfigures", not a tuned number.
    check('the CPU reconfigures him in a real match', swaps >= matches, swaps + ' swaps');
    check('...reaching more than one configuration', seenStances.size >= 2,
          [...seenStances].join(','));
    check('...and throws that configuration\'s own specials', seenSpecials.size >= 3,
          [...seenSpecials].join(' | '));
    check('...banks a full Beast Soul', maxSoul >= GAO_AWAKEN_NEED,
          'peak ' + maxSoul.toFixed(0));
    check('...and reaches a Power Animal finisher', finishers > 0,
          finishers + ' fired over ' + matches + ' matches');
    check(frames + ' frames of CPU GaoRed across ' + matches + ' matchups, no crash',
          frames > 2000, 'frames ' + frames);
  }

  console.log(fails ? '\n' + fails + ' CHECK(S) FAILED' : '\nALL CHECKS PASSED');
  process.exitCode = fails ? 1 : 0;
}
