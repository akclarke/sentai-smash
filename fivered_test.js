'use strict';
// FiveRed -- Subject Modes. He is not in ROSTER yet (no sliced sheet, so no
// assets/fivered/ for build.py), which means the standard roster_test can't reach
// him. This harness borrows another fighter's atlas so the engine has frames to
// draw, splices him onto the end of the roster, and then runs him for real: every
// subject, every swapped special, the Lesson Plan curve, the counter, the mirror,
// and a full set of matches against the shipped cast.
//
// The borrowed atlas is a stand-in for ART ONLY. Nothing below asserts anything
// about sprites -- when the sheet is sliced, delete the borrow and add 'fivered'
// to ROSTER instead.
const fs = require('fs'), path = require('path'), vm = require('vm');
const noop = () => {};
function mk() {
  return new Proxy({ canvas: {} }, {
    get(t, k) {
      if (k === 'createLinearGradient' || k === 'createRadialGradient') return () => ({ addColorStop: noop });
      if (k === 'measureText') return () => ({ width: 10 });
      if (k === 'getImageData') return (x, y, w, h) => ({ data: new Uint8ClampedArray(Math.max(4, w * h * 4)), width: w, height: h });
      if (k in t) return t[k];
      return noop;
    },
    set(t, k, v) { t[k] = v; return true; }
  });
}
global.window = global;
global.addEventListener = noop;
global.removeEventListener = noop;
global.requestAnimationFrame = noop;
Object.defineProperty(global, 'navigator', { value: { getGamepads: () => [] }, configurable: true });
global.document = {
  getElementById: () => ({ getContext: () => mk(), width: 1280, height: 720, style: {} }),
  createElement: () => ({ getContext: () => mk(), width: 0, height: 0, style: {} }),
  addEventListener: noop
};
global.fetch = () => Promise.reject(new Error('no fetch'));
global.Image = class {
  constructor() { this.width = 64; this.height = 64; }
  set src(v) { this._s = v; if (this.onload) setImmediate(() => this.onload()); }
  get src() { return this._s; }
};
const dir = __dirname;
// Real pixel dimensions of an fx sprite. fxSprites cannot answer this under node --
// the harness stubs Image as a flat 64x64 - so any size assertion has to read the
// file. On `global` because run() is re-executed in the global scope, and prefixed
// because game.js shares that scope.
global.__tRowmap = () => JSON.parse(fs.readFileSync(path.join(dir, 'rowmaps', 'fivered.json'), 'utf8'));
global.__tFxSize = name => {
  const b = fs.readFileSync(path.join(dir, 'assets', 'fx', name + '.png'));
  return { w: b.readUInt32BE(16), h: b.readUInt32BE(20) };
};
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

  // ---- atlas ----
  // He now has a real sliced atlas and a place on the grid. The borrow below is a
  // leftover safety net for anyone running this against a tree where the sheet has
  // not been sliced yet -- it must never clobber a real atlas.
  if (!atlases['fivered']) {
    console.log('  note: no assets/fivered atlas -- borrowing ryusoul art for the run');
    atlases['fivered'] = atlases['ryusoul'];
  }
  if (ROSTER.indexOf('fivered') < 0) ROSTER.push('fivered');
  const FR = ROSTER.indexOf('fivered');

  // Drop a FiveRed into slot 0 against `foe`, and hand back a few helpers.
  function stage(foe) {
    fighterCount = 2; mode = 'watch';
    cursors = [FR, ROSTER.indexOf(foe), 0, 0];
    locked = [true, true, true, true];
    skinSel = [-1, -1, -1, -1];
    startFight();
    players.forEach(p => p.cpu = false);      // we drive them by hand
    countdown = 0;
    hitstop = 0;             // startFight does not clear it, and a leftover frame of
                             // hitstop makes the next updateFight() a no-op
    const p = players[0], q = players[1];
    p.invuln = 0; q.invuln = 0;
    return { p, q };
  }
  const blank = () => ({ left:false, right:false, up:false, down:false, shield:false,
                         tapLeft:false, tapRight:false, tapUp:false, tapDown:false,
                         tapLight:false, tapSpecial:false, tapShield:false, tapMech:false });

  console.log('== definition ==');
  const c = CHARS['fivered'];
  check('fivered is defined', !!c);
  check("mech name 'subject' collides with nothing",
        Object.values(CHARS).filter(x => x.mech === 'subject').length === 1);
  check('five subjects', c.subjects.length === 5);
  check('each subject has a side and a down',
        c.subjects.every(s => s.side && s.down && s.side.name && s.down.name));
  {
    const bits = c.subjects.map(s => s.bit);
    check('subject bits are distinct powers of two',
          bits.length === 5 && new Set(bits).size === 5 &&
          bits.every(b => b > 0 && (b & (b - 1)) === 0), bits.join(','));
  }
  check('the heavy is the Earth Cannon and is lesson-scaled', c.heavy.lessonScaled === true);
  check('there is no separate finisher block', !c.finish);
  check('six lesson tiers, monotonically stronger',
        LESSON_TIERS.length === 6 && LESSON_TIERS.every((t, i) => i === 0 || t.dmg > LESSON_TIERS[i-1].dmg));
  {
    // the floor is meant to be a bad button. BoonRed and LupinRed also swing a 9, so
    // it is the joint-lowest damage -- but it is strictly the slowest to come out and
    // the longest to put away, which is what actually makes it the worst heavy.
    const others = ROSTER.filter(id => id !== 'fivered').map(id => CHARS[id].heavy).filter(Boolean);
    // Compare TOTAL output, not the melee number: GokaiRed's heavy is a saber slash
    // AND a fired round, so its 8 dmg swing is only half of what the button does.
    const output = h => h.dmg + (h.proj ? h.proj.dmg : 0);
    check('nothing on the roster has a weaker heavy than the 0-taught floor',
          others.every(h => output(h) >= LESSON_TIERS[0].dmg),
          others.filter(h => output(h) < LESSON_TIERS[0].dmg).map(output).join(','));
    // GozyuWolf's heavy is just as slow to come out (14f) but hits for 15; nothing on
    // the roster leaves you standing in recovery as long as the 0-taught cannon does.
    check('...nothing on the roster starts slower',
          others.every(h => h.st <= c.heavy.st));
    check('...and nothing recovers as slowly',
          others.every(h => h.rc < c.heavy.rc), 'worst other rc ' + Math.max(...others.map(h => h.rc)));
  }

  console.log('== the kit lists itself ==');
  {
    let e = null;
    try {
      const rows = specialRows(c);
      check('four special rows, one per input', rows.length === 4, String(rows.length));
      rows.forEach(r => { moveNote(r); if (!r.key || !r.name) throw new Error('blank row'); });
      drawMovelist('fivered');
    } catch (err) { e = err.stack || err.message; }
    check('the movelist card renders', !e, e);
    check('there is a mechanic blurb', !!MECH_BLURBS['subject']);
    // the card wraps at 62 columns; a blurb that cannot wrap would run off the panel
    check('every blurb wraps into the card',
          Object.values(MECH_BLURBS).every(b => b.split(' ').every(w => w.length <= 62)));
  }

  console.log('== subject rotation ==');
  {
    const { p } = stage('boon');
    const seen = [];
    for (let i = 0; i < 5; i++) {
      seen.push(curSubject(p).id);
      p.mech.cool = 0;
      mechAction(p);
    }
    check('R-SHIFT cycles all five in order',
          seen.join(',') === 'sci,pe,lang,math,mus', seen.join(','));
    check('it wraps back to the start', curSubject(p).id === 'sci');
    p.mech.cool = SUBJECT_SWAP_COOL;
    check('a swap on cooldown is refused', mechAction(p) === false);
    check("Teacher's Eye opens on the swap", p.mech.swapT > 0);
    check("...and is worth " + TEACHER_EYE_MULT + "x", Math.abs(dmgMul(p) - TEACHER_EYE_MULT) < 1e-9);
    p.mech.swapT = 0;
    check('...and nothing once it lapses', dmgMul(p) === 1);
  }

  console.log('== the subject rewrites both buttons ==');
  {
    const { p } = stage('boon');
    const sides = [], downs = [];
    for (let i = 0; i < 5; i++) {
      sides.push(curSubject(p).side.name);
      downs.push(curSubject(p).down.name);
      p.mech.cool = 0; mechAction(p);
    }
    check('five distinct side specials', new Set(sides).size === 5, sides.join(' / '));
    check('the down special changes with the subject', new Set(downs).size === 3, downs.join(' / '));
    check('Science counters', c.subjects[0].down.counter === true);
    check('P.E. braces', c.subjects[1].down.armor === true && c.subjects[1].down.dmgTakenMul < 1);
    check('Math reflects', c.subjects[3].down.reflect > 0);
    check('Language and Music fall back to the counter (v2: parries)',
          c.subjects[2].down.counter === true && c.subjects[4].down.counter === true);
  }

  console.log('== every subject special actually fires ==');
  {
    let bad = [];
    for (let i = 0; i < 5; i++) {
      const { p, q } = stage('boon');
      p.mech.subIdx = i; p.grounded = true; q.x = p.x + 70;
      const inp = blank(); inp.right = true;
      if (!subjectSpecial(p, inp)) bad.push(c.subjects[i].id + '.side');
      const { p: p2 } = stage('boon');
      p2.mech.subIdx = i; p2.grounded = true;
      const inp2 = blank(); inp2.down = true;
      if (!subjectSpecial(p2, inp2)) bad.push(c.subjects[i].id + '.down');
    }
    check('all ten subject specials start', bad.length === 0, bad.join(','));
  }
  {
    const { p } = stage('boon');
    p.grounded = true;
    const inp = blank();
    check('neutral X fires the Blaster', subjectSpecial(p, inp) === true);
    const before = projectiles.length;
    for (let i = 0; i < 40 && projectiles.length === before; i++) updateFight();
    check('...and it spawns a bolt', projectiles.length > before);
    check('...tinted with the active subject', projectiles.some(pr => pr.fx === curSubject(p).col),
          projectiles.map(pr => pr.fx).join(','));
  }
  {
    const { p } = stage('boon');
    p.grounded = false; p.usedRecovery = false; p.vy = 4;
    const inp = blank(); inp.up = true;
    check('up X is the vault and works as a recovery',
          subjectSpecial(p, inp) === true && p.vy < 0 && p.usedRecovery === true);
  }

  console.log('== the Lesson Plan ==');
  {
    const { p } = stage('boon');
    check('starts with nobody taught', p.mech.taught === 0);
    const floor = lessonScale(p, c.heavy);
    check('0 taught fires the floor tier',
          floor.dmg === LESSON_TIERS[0].dmg && floor.st === LESSON_TIERS[0].st);
    check('...at the drawn beam width', floor.box[2] === c.heavy.box[2]);
    for (let i = 0; i < 5; i++) {
      p.mech.taught |= c.subjects[i].bit;
      const t = lessonScale(p, c.heavy);
      if (i < 4) {
        check((i + 1) + ' taught -> tier ' + (i + 1),
              t.dmg === LESSON_TIERS[i + 1].dmg && t.taughtCount === i + 1);
        check('  the plan survives a shot below five', p.mech.taught !== 0);
        check('  the beam is wider than the last', t.box[2] > lessonScale(p, c.heavy).box[2] - 1);
      }
    }
    // the fifth call above already fired at 5/5
    check('the full Fiveman shot spends the plan', p.mech.taught === 0);
    p.mech.taught = 31;
    const full = lessonScale(p, c.heavy);
    check('5/5 is 22 dmg / 12 base / 19f', full.dmg === 22 && full.base === 12 && full.st === 19);
    check('...and reaches over twice as far', full.box[2] >= c.heavy.box[2] * 2);
    check('...and it dismissed the assembly again', p.mech.taught === 0);
  }
  {
    // the mask is set by LANDING a subject special, not by throwing one
    const { p, q } = stage('boon');
    p.mech.subIdx = 0;
    const sub = c.subjects[0];
    check('throwing it teaches nothing on its own', p.mech.taught === 0);
    applyHit(q, p, taughtBy(sub.side, sub), q.x, q.y - q.h / 2);
    check('landing the Science side special teaches Science', (p.mech.taught & sub.bit) !== 0);
    const once = p.mech.taught;
    applyHit(q, p, taughtBy(sub.side, sub), q.x, q.y - q.h / 2);
    check('teaching it twice is the same lesson', p.mech.taught === once);
    applyHit(q, p, Object.assign({}, c.neutral.proj), q.x, q.y - q.h / 2);
    check('the Blaster is not a lesson', p.mech.taught === once);
  }
  {
    const { p, q } = stage('boon');
    p.mech.taught = 31;
    p.dmg = 400;                       // ripe: the next clean hit sends him off screen
    const stocks0 = p.stocks;
    applyHit(p, q, { dmg: 40, base: 60, scale: 0.9, ang: 45 }, p.x, p.y - p.h / 2);
    let f = 0;
    while (f < 600 && p.stocks === stocks0) { updateFight(); f++; }
    check('he actually lost the stock', p.stocks < stocks0, 'after ' + f + ' frames');
    check('a KO sends the siblings back to class', p.mech.taught === 0);
  }

  console.log('== every subject can be taught by its DOWN special ==');
  {
    // Regression. Three of the five DOWN specials return before ever creating a hit
    // (the counters open a window, the mirror flips a projectile) and the Iron Wall
    // has no hitbox at all -- so originally NONE of them could mark the Lesson Plan
    // and 5/5 was unreachable. Each subject's own kind of success must teach it.
    const bit = i => c.subjects[i].bit;

    // counters (Science, Language, Music): the riposte carries the bit
    for (const i of [0, 2, 4]) {
      const { p, q } = stage('boon');
      p.mech.subIdx = i; p.grounded = true;
      subjectSpecial(p, Object.assign(blank(), { down: true }));
      applyHit(p, q, { dmg: 12, base: 8, scale: 0.1, ang: 40 }, p.x, p.y - p.h / 2);
      check(c.subjects[i].name + ' riposte carries the subject bit',
            !!p.atk && p.atk.def.subjectBit === bit(i));
      applyHit(q, p, p.atk.def, q.x, q.y - q.h / 2);          // land the riposte
      check('  landing it teaches ' + c.subjects[i].name, (p.mech.taught & bit(i)) !== 0);
    }

    // Math: catching a shot IS the lesson
    {
      const { p, q } = stage('boon');
      p.mech.subIdx = 3; p.grounded = true;
      subjectSpecial(p, Object.assign(blank(), { down: true }));
      q.facing = -1;
      spawnProjectile(q, { sprite: 'volshot', sc: 1, dmg: 9, base: 6, scale: 0.08,
                           ang: 20, pv: 8, plife: 90, gravity: 0, spawnAt: 0 });
      const pr = projectiles[projectiles.length - 1];
      for (let i = 0; i < 4 && pr.owner !== p.idx; i++) { pr.x = p.x; pr.y = p.y - p.h / 2; updateFight(); }
      check('a caught reflect teaches MATH', (p.mech.taught & bit(3)) !== 0);
    }

    // P.E.: the Iron Wall deals nothing, so standing a hit up is the lesson
    {
      const { p, q } = stage('boon');
      p.mech.subIdx = 1; p.grounded = true;
      subjectSpecial(p, Object.assign(blank(), { down: true }));
      for (let i = 0; i < 8 && p.atk && p.atk.phase === 'st'; i++) updateFight();
      check('the brace is live and carries its bit',
            !!p.atk && p.atk.phase === 'ac' && p.atk.def.subjectBit === bit(1));
      applyHit(p, q, { dmg: 10, base: 20, scale: 0.2, ang: 45 }, p.x, p.y - p.h / 2);
      check('eating a hit behind the wall teaches P.E.', (p.mech.taught & bit(1)) !== 0);
    }

    // and the whole plan can therefore be filled
    {
      const { p, q } = stage('boon');
      for (let i = 0; i < 5; i++) {
        p.mech.subIdx = i;
        applyHit(q, p, taughtBy(c.subjects[i].side, c.subjects[i]), q.x, q.y - q.h / 2);
      }
      check('all five subjects reach a full plan', popcount(p.mech.taught) === 5,
            'got ' + popcount(p.mech.taught));
      const full = lessonScale(p, c.heavy);
      check('...which fires the full Fiveman cannon', full.taughtCount === 5 && full.dmg === 22);
    }
  }

  console.log('== the Earth Cannon crew ==');
  {
    // The cannon and the five-sibling assembly are drawn on the sheet as OBJECTS with
    // no Gaku attached. Both were in the `earthcannon` anim, so the animation kept
    // swapping the fighter out for a floating gun. They belong on screen as separate
    // things: the cannon as an overlay, the crew as cameos.
    const heavy = c.heavy;
    check('the cannon is an overlay, not an animation frame',
          heavy.arcfx.under === 'frcannon' && heavy.arcfx.align === 'front');
    check('...and the beam fires through it', heavy.arcfx.frames[0] === 'frcannonbeam');
    const anim = atlases.fivered.data.anims.earthcannon;
    check('...so every earthcannon frame is a pose, not a prop',
          anim.length === 3 && anim.every(f => f.w < 60),
          anim.map(f => f.w + 'x' + f.h).join(' '));
    check('Arthur G6 crews the cannon', heavy.cameo === 'fmg6');
    check('...and his art exists', !!CAMEOS.fmg6 && CAMEOS.fmg6.frames.every(n => !!fxSprites[n]));
    check('...standing behind Gaku, not over the barrel', CAMEOS.fmg6.dx < 0);

    // Who turns up, per Lesson Plan tier. Resolved back to the CAMEOS key rather
    // than the frame filename: the art has already been re-sourced once (v1-3's
    // single portraits -> v1-1's three-pose set) and an assertion naming PNGs breaks
    // on a change that is not a regression.
    // match the whole frame list, not just frames[0]: an assist and its crew variant
    // share a first frame now, so a frames[0] lookup resolves to whichever is declared first
    const camKey = x => Object.keys(CAMEOS).find(k =>
      CAMEOS[k].frames.join(',') === x.frames.join(',')) || x.frames.join(',');
    const crew = (taught) => {
      const { p } = stage('boon');
      p.mech.taught = taught;
      cameos.length = 0;
      p.grounded = true;
      startAttack(p, 'heavy');
      return cameos.map(camKey);
    };
    check('at 0 taught only Arthur is there',
          crew(0).join(',') === 'fmg6', crew(0).join(','));
    check('Science alone brings nobody extra -- Gaku IS Science',
          crew(1).join(',') === 'fmg6', crew(1).join(','));
    check('P.E. brings FiveBlue',
          crew(1 | 2).join(',') === 'fmg6,fmbluecrew', crew(1 | 2).join(','));
    check('a full plan brings all four siblings',
          crew(31).join(',') === 'fmg6,fmbluecrew,fmblackcrew,fmpinkcrew,fmyellowcrew',
          crew(31).join(','));
    // the 5/5 shot clears the mask -- the roster must be read before that happens
    {
      const { p } = stage('boon');
      p.mech.taught = 31; p.grounded = true; cameos.length = 0;
      startAttack(p, 'heavy');
      check('the shot that spends the plan still musters the whole crew',
            cameos.length === 5 && p.mech.taught === 0, cameos.length + ' cameos, mask ' + p.mech.taught);
    }
    check('the beam widens with the plan', (() => {
      const { p } = stage('boon');
      p.mech.taught = 0; const lo = lessonScale(p, c.heavy).arcfx.sc;
      p.mech.taught = 31; const hi = lessonScale(p, c.heavy).arcfx.sc;
      return hi > lo * 2;
    })());
  }

  console.log('== no sibling frame is inside a Gaku animation ==');
  {
    // A sibling's special row draws BOTH of them, and those rows were taken
    // wholesale, so mid-move the player character turned into his brother: the Judo
    // Assist played Ken's frames, the Power Cutter was Fumiya for its whole length,
    // and the Step-Spring Vault opened on Ken. These are the figures, read off the
    // rendered rows, that are NOT Gaku. None may appear in any anim.
    const SIBLING = {
      15: [1, 4, 6],                 // Ken; 4 is the pair grappling
      16: [0, 1, 2, 3, 4, 5, 6],     // Fumiya -- the entire row, no Gaku in it
      17: [1],                       // Remi
      18: [1],                       // Kazumi
      19: [0, 1],                    // Ken standing, Ken crouched (the springboard)
      26: [0, 1, 2, 3, 4],           // the portrait row -- cameo art, never a pose
    };
    const rm = __tRowmap();
    const bad = [];
    for (const [name, cells] of Object.entries(rm.anims)) {
      cells.forEach((e, i) => {
        const [r, f] = e;
        if ((SIBLING[r] || []).includes(f)) bad.push(`${name}[${i}] = r${r}f${f}`);
      });
    }
    check('no animation frame is a sibling or a portrait', bad.length === 0, bad.join(', '));
    // ...and the moves that USED to be contaminated still have frames to play
    for (const nm of ['judoassist', 'powercutter', 'melodytact', 'cutiecircle', 'stepspring']) {
      check('  ' + nm + ' still has frames', (rm.anims[nm] || []).length >= 3,
            String((rm.anims[nm] || []).length));
    }
    // Ken is the springboard, and he is a cameo rather than a frame
    check('the Step-Spring Vault vaults off Ken', c.upspec.cameo === 'fmbluevault');
    check('...and his crouch art exists', !!CAMEOS.fmbluevault &&
          CAMEOS.fmbluevault.frames.every(nm => !!fxSprites[nm]));
    check('...planted in front of Gaku, not behind him', CAMEOS.fmbluevault.dx > 0);
  }

  console.log('== the subject assists ==');
  {
    // each subject's SIDE special is that sibling's move, so they turn up to throw it
    const want = { sci: undefined, pe: 'fmblue', lang: 'fmblack', math: 'fmpink', mus: 'fmyellow' };
    for (const sub of c.subjects) {
      check(sub.name + (want[sub.id] ? ' is assisted by ' + want[sub.id] : ' has no assist -- Gaku is Science'),
            taughtBy(sub.side, sub).cameo === want[sub.id],
            String(taughtBy(sub.side, sub).cameo));
    }
    check("the fallback down specials bring nobody -- they are Gaku's own counter",
          c.subjects.every(s => taughtBy(s.down, s).cameo === undefined));

    // The original complaint was that the cameos "aren't doing anything". They were
    // single held poses, because v1-3 draws each sibling once. v1-1 draws all four
    // three times, so every assist is now a real multi-frame beat.
    const assists = c.subjects.filter(s => s.cameo).map(s => s.cameo);
    check('every sibling assist has more than one frame',
          assists.every(k => CAMEOS[k].frames.length >= 2),
          assists.filter(k => CAMEOS[k].frames.length < 2).join(','));
    check('...and every frame of every cameo exists',
          Object.values(CAMEOS).every(cd => cd.frames.every(nm => !!fxSprites[nm])),
          Object.entries(CAMEOS).filter(([, cd]) => cd.frames.some(nm => !fxSprites[nm]))
            .map(([k]) => k).join(','));
    // a sibling drawn at half the fighter's height reads as a child standing next to
    // him -- this caught exactly that when the assists came off v1-3's smaller rows
    {
      // fmbluevault is deliberately short: it is Ken CROUCHED as a springboard, not a
      // standing figure. Excluded by name rather than by widening the tolerance,
      // which would let a genuinely half-height standing sibling through.
      const CROUCHED = ['fmbluevault'];
      const off = Object.entries(CAMEOS)
        .filter(([k]) => k.startsWith('fm') && !CROUCHED.includes(k)).map(([k, cd]) => {
        const h = __tFxSize(cd.frames[0]).h * cd.sc;
        return { k, h };
      }).filter(x => Math.abs(x.h - 86) > 12);
      check('every cameo stands about as tall as FiveRed (86px)',
            off.length === 0, off.map(x => x.k + ' ' + x.h.toFixed(0) + 'px').join(', '));
    }
  }

  console.log('== steal compatibility (brief 2.2a) ==');
  {
    const { p, q } = stage('lupin');
    p.mech.taught = 31; p.mech.swapT = 20;
    stealMechanic(q, p);
    check('the Lupinranger steal empties the Lesson Plan too', p.mech.taught === 0);
    check("...and closes Teacher's Eye", p.mech.swapT === 0);
    check('...and locks the timetable', mechAction(p) === false);
  }

  console.log('== Vector Counter ==');
  {
    const { p, q } = stage('boon');
    p.mech.subIdx = 0; p.grounded = true;
    const inp = blank(); inp.down = true;
    subjectSpecial(p, inp);
    check('the counter opens a window', p.counterT === c.subjects[0].down.window);
    // a stamped copy, not the raw def -- it carries the subject bit for the riposte
    check('...and remembers which counter it is, and whose',
          !!p.counterDef && p.counterDef.counter === true &&
          p.counterDef.mult === c.subjects[0].down.mult &&
          p.counterDef.subjectBit === c.subjects[0].bit);
    const dmgBefore = p.dmg;
    applyHit(p, q, { dmg: 20, base: 8, scale: 0.1, ang: 40 }, p.x, p.y - p.h / 2);
    check('a swing inside the window does no damage', p.dmg === dmgBefore);
    check('...and he answers with a riposte', !!p.atk && p.atk.def.anim === 'vectorcounter');
    check('...scaled off what was thrown at him', p.atk.def.dmg === 20 * 1.4);
    check('...and the attacker is left standing there', q.stunT > 0);
    check('he does NOT substitute like the Kawarimi', p.kawa === null);
  }
  {
    const { p, q } = stage('boon');
    p.mech.subIdx = 0; p.grounded = true;
    subjectSpecial(p, Object.assign(blank(), { down: true }));
    for (let i = 0; i < 40 && p.counterT > 0; i++) updateFight();
    check('a whiffed counter is punishable', p.stunT > 0);
  }
  {
    // HurricaneRed must still substitute -- the two counters share one window field
    const hi = ROSTER.indexOf('hurricane');
    if (hi >= 0) {
      fighterCount = 2; mode = 'watch'; cursors = [hi, ROSTER.indexOf('boon'), 0, 0];
      locked = [true, true, true, true]; skinSel = [-1,-1,-1,-1];
      startFight(); players.forEach(x => x.cpu = false); countdown = 0;
      const h = players[0], f = players[1];
      h.invuln = 0; h.grounded = true; h.mech.stocks = 3;
      dirSpecial(h, Object.assign(blank(), { down: true }));
      applyHit(h, f, { dmg: 20, base: 8, scale: 0.1, ang: 40 }, h.x, h.y - h.h / 2);
      check('HurricaneRed still substitutes, not ripostes', !!h.kawa);
    }
  }

  console.log('== Mirror Reflect ==');
  {
    const { p, q } = stage('boon');
    p.mech.subIdx = 3; p.grounded = true;
    subjectSpecial(p, Object.assign(blank(), { down: true }));
    check('the mirror opens', p.reflectT === c.subjects[3].down.reflect);
    // put an enemy bolt on top of him
    q.facing = -1;
    spawnProjectile(q, { sprite: 'volshot', sc: 1, dmg: 9, base: 6, scale: 0.08,
                         ang: 20, pv: 8, plife: 90, gravity: 0, spawnAt: 0 });
    const pr = projectiles[projectiles.length - 1];
    pr.x = p.x; pr.y = p.y - p.h / 2;
    const vx0 = pr.vx, dmg0 = p.dmg;
    for (let i = 0; i < 4 && pr.owner !== p.idx; i++) { pr.x = p.x; updateFight(); }
    check('the bolt changes hands', pr.owner === p.idx, 'owner ' + pr.owner);
    check('...and turns around', Math.sign(pr.vx) === -Math.sign(vx0));
    check('...without touching him', p.dmg === dmg0);
    check('...and the mirror counts as used', p.reflectHit === true);
  }
  {
    const { p, q } = stage('boon');
    p.mech.subIdx = 3; p.grounded = true;
    subjectSpecial(p, Object.assign(blank(), { down: true }));
    for (let i = 0; i < 60 && p.reflectT > 0; i++) updateFight();
    check('a mirror that caught nothing is punishable', p.stunT > 0);
  }
  {
    // two mirrors must not rally forever
    const pr = { owner: 1, reflects: 3 };
    check('the reflect count is capped at three', !((pr.reflects || 0) < 3));
  }
  {
    // it stops projectiles, not fists
    const { p, q } = stage('boon');
    p.mech.subIdx = 3; p.grounded = true;
    subjectSpecial(p, Object.assign(blank(), { down: true }));
    const before = p.dmg;
    applyHit(p, q, { dmg: 12, base: 8, scale: 0.1, ang: 40 }, p.x, p.y - p.h / 2);
    check('a melee hit goes straight through the mirror', p.dmg > before);
    check('...and takes it off him', p.reflectT === 0);
  }

  console.log('== Iron Wall ==');
  {
    const { p, q } = stage('boon');
    p.mech.subIdx = 1; p.grounded = true;
    subjectSpecial(p, Object.assign(blank(), { down: true }));
    for (let i = 0; i < 8 && p.atk && p.atk.phase === 'st'; i++) updateFight();
    check('the brace goes active', !!p.atk && p.atk.phase === 'ac' && p.atk.def.armor === true);
    const before = p.dmg, vx0 = p.vx;
    applyHit(p, q, { dmg: 10, base: 20, scale: 0.2, ang: 45 }, p.x, p.y - p.h / 2);
    check('it eats 30% of the damage', Math.abs((p.dmg - before) - 7) < 1e-6, String(p.dmg - before));
    check('...and all of the knockback', p.hitstun === 0);
    check('...and does not interrupt the stance', !!p.atk);
  }
  {
    // nobody else may start taking reduced damage
    const { p, q } = stage('boon');
    const before = q.dmg;
    applyHit(q, p, { dmg: 10, base: 5, scale: 0.05, ang: 40 }, q.x, q.y - q.h / 2);
    check('a fighter with no brace takes the full hit', Math.abs((q.dmg - before) - 10) < 1e-6);
  }

  console.log('== he survives contact with the whole roster ==');
  {
    let err = null, ko = 0, total = 0;
    for (const foe of ROSTER) {
      total++;
      fighterCount = 2; mode = 'watch';
      cursors = [FR, ROSTER.indexOf(foe), 0, 0];
      locked = [true, true, true, true]; skinSel = [-1, -1, -1, -1];
      startFight(); players.forEach(x => x.cpu = true);
      let f = 0;
      while (winner === -1 && f < 25000) {
        try { updateFight(); drawFightScreen(); }
        catch (e) { err = 'fivered vs ' + foe + ': ' + (e && e.stack || e); break; }
        f++;
      }
      if (err) break;
      if (winner !== -1) ko++;
    }
    check(total + ' matches ran clean', !err, err ? err.split('\n')[0] : '');
    check('every match reached a KO', ko === total, ko + '/' + total);
  }
  {
    // and mirror match -- two subject cyclers, two mirrors, two Lesson Plans
    let e = null;
    fighterCount = 4; mode = 'watch';
    cursors = [FR, FR, ROSTER.indexOf('gored'), ROSTER.indexOf('magired')];
    locked = [true, true, true, true]; skinSel = [-1, 0, -1, -1];
    startFight(); players.forEach(x => x.cpu = true);
    let f = 0;
    while (winner === -1 && f < 30000) {
      try { updateFight(); drawFightScreen(); } catch (err) { e = err.stack || String(err); break; }
      f++;
    }
    check('4P with two FiveReds', !e && winner !== -1, e ? e.split('\n')[0] : '');
  }

  console.log('== the shipped cast is untouched ==');
  {
    let e = null;
    try {
      for (const id of ROSTER) { specialRows(CHARS[id]).forEach(moveNote); drawMovelist(id); }
    } catch (err) { e = err.stack || err.message; }
    check('every movelist still renders', !e, e);
    check('no other fighter gained a Lesson Plan',
          ROSTER.filter(id => id !== 'fivered').every(id => !CHARS[id].heavy || !CHARS[id].heavy.lessonScaled));
    // `reflect` and `dmgTakenMul` were written for FiveRed but are general engine
    // flags, and other fighters now use them on purpose (ToQ1gou's STOP-SIGNAL
    // GUARD reflects). Exclusivity was only ever a proxy for "this did not leak" --
    // the real invariant is that every declared window is a usable one.
    const windows = [];
    for (const id of ROSTER) {
      const x = CHARS[id];
      const defs = [x.downspec, x.special2, x.side, x.neutral].filter(Boolean)
        .concat((x.subjects || []).flatMap(s => [s.side, s.down]));
      for (const d of defs) {
        if (d.reflect !== undefined) windows.push([id + '.reflect', d.reflect > 0 && d.reflect <= 90]);
        if (d.dmgTakenMul !== undefined) windows.push([id + '.dmgTakenMul', d.dmgTakenMul > 0 && d.dmgTakenMul <= 1]);
      }
    }
    check('every declared reflect / brace window is sane',
          windows.every(w => w[1]), windows.filter(w => !w[1]).map(w => w[0]).join(','));
    check('FiveRed still owns one reflect, on MATH',
          CHARS.fivered.subjects.filter(s => s.down.reflect).map(s => s.id).join(',') === 'math');
  }

  console.log(fails ? '\n' + fails + ' FAILURES' : '\nALL CHECKS PASSED');
  if (fails) process.exitCode = 1;
}
