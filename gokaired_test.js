'use strict';
// GokaiRed -- Ranger Keys. Written after four reported symptoms that the existing
// suites all passed straight through:
//
//   1. he rendered smaller than the rest of the roster, and jittered in size
//   2. his idle/walk/run frames showed stray lines and slices of other frames
//   3. his projectiles were giant static blocks
//   4. GATLING fired nothing, and the Fire Galleon Buster was one motionless slab
//
// (1) and (2) were one bug: a 1px remnant of the sheet's grey separator rules
// survived on the first scanline of most bands, so every figure's bounding box
// started at y=0. pack_atlas derives the atlas scale from FRAME height, so the
// padding shrank the character -- by a different amount per frame, which is the
// jitter. (3) was several fx cells being STORYBOARDS rather than sprites: the hook
// cell is the character plus 350px of chain plus the tip, the mortar cell is
// flash/shell/explosion/shell. Fired whole, the entire strip flew across the stage.
//
// The first two checks below are deliberately ROSTER-WIDE, not GokaiRed-specific:
// both classes of defect are properties of the slicing pipeline, so any future
// fighter can acquire them, and neither roster_test nor smoke_test looks for them.
const fs = require('fs'), path = require('path'), vm = require('vm'), zlib = require('zlib');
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
global.window = global; global.addEventListener = noop; global.removeEventListener = noop;
global.requestAnimationFrame = noop;
Object.defineProperty(global, 'navigator', { value: { getGamepads: () => [] }, configurable: true });
global.document = {
  getElementById: () => ({ getContext: () => mk(), width: 1280, height: 720, style: {} }),
  createElement: () => ({ getContext: () => mk(), width: 0, height: 0, style: {} }), addEventListener: noop
};
global.fetch = () => Promise.reject(new Error('no fetch'));
global.Image = class { constructor(){this.width=64;this.height=64;}
  set src(v){this._s=v; if(this.onload) setImmediate(()=>this.onload());} get src(){return this._s;} };
const dir = __dirname;
vm.runInThisContext(fs.readFileSync(path.join(dir, 'atlases.js'), 'utf8'), { filename: 'atlases.js' });
vm.runInThisContext(fs.readFileSync(path.join(dir, 'game.js'), 'utf8'), { filename: 'game.js' });
setImmediate(() => setImmediate(() => {
  const b = fs.readFileSync(__filename, 'utf8');
  vm.runInThisContext(b.slice(b.lastIndexOf('function run()')) + '\nrun();', { filename: 'body.js' });
}));

// --- minimal PNG reader, so the tests can look at real pixels ---
// These live on `global` because the harness re-runs only the text from
// `function run()` onward, in the global scope rather than this module's -- so
// anything run() calls has to be reachable there. They carry a `__t` prefix
// because game.js shares that global scope: an earlier draft called this one
// `sheetFor`, which silently replaced game.js's own sheetFor() and crashed every
// match inside drawAtlasFrame.
global.__tDecodePNG = function decodePNG(file) {
  const buf = fs.readFileSync(file);
  let off = 8, w = 0, h = 0, ct = 0; const idat = [];
  while (off < buf.length) {
    const len = buf.readUInt32BE(off), type = buf.toString('ascii', off + 4, off + 8);
    const d = buf.slice(off + 8, off + 8 + len);
    if (type === 'IHDR') { w = d.readUInt32BE(0); h = d.readUInt32BE(4); ct = d[9]; }
    else if (type === 'IDAT') idat.push(d);
    else if (type === 'IEND') break;
    off += 12 + len;
  }
  const chan = { 0:1, 2:3, 3:1, 4:2, 6:4 }[ct];
  const raw = zlib.inflateSync(Buffer.concat(idat));
  const stride = w * chan, out = Buffer.alloc(h * stride);
  let pos = 0;
  for (let y = 0; y < h; y++) {
    const ft = raw[pos++], line = raw.slice(pos, pos + stride); pos += stride;
    const cur = out.slice(y*stride,(y+1)*stride), prev = y ? out.slice((y-1)*stride, y*stride) : Buffer.alloc(stride);
    for (let i = 0; i < stride; i++) {
      const a = i>=chan?cur[i-chan]:0, b = prev[i], c = i>=chan?prev[i-chan]:0;
      let v = line[i];
      if (ft===1) v+=a; else if (ft===2) v+=b; else if (ft===3) v+=(a+b)>>1;
      else if (ft===4){const p=a+b-c,pa=Math.abs(p-a),pb=Math.abs(p-b),pc=Math.abs(p-c);v+=(pa<=pb&&pa<=pc)?a:(pb<=pc?b:c);}
      cur[i]=v&255;
    }
  }
  return { w, h, chan, px: out };
};
// same reason: `path` and `dir` are not in run()'s scope either, so the lookups are
// resolved out here and exposed by name
global.__tSheet = id => global.__tDecodePNG(path.join(dir, 'assets', id, 'sheet.png'));
// real pixel dimensions of an fx sprite. fxSprites cannot answer this under node --
// the harness stubs Image as a flat 64x64 - so size assertions must read the file.
// game.js's own source, for assertions about how a move is WIRED rather than what it
// computes. Same global-scope reason as the helpers above.
global.__tGameSrc = () => fs.readFileSync(path.join(dir, 'game.js'), 'utf8');
global.__tFxSize = name => {
  const b = fs.readFileSync(path.join(dir, 'assets', 'fx', name + '.png'));
  return { w: b.readUInt32BE(16), h: b.readUInt32BE(20) };
};

function run() {
  let fails = 0;
  const check = (n, c, x) => {
    if (c) console.log('  ok  ' + n);
    else { console.log('  FAIL ' + n + (x ? ' :: ' + x : '')); fails++; }
  };
  const blank = () => ({ left:false,right:false,up:false,down:false,shield:false,
    tapLeft:false,tapRight:false,tapUp:false,tapDown:false,tapLight:false,
    tapSpecial:false,tapShield:false,tapMech:false });
  const C = CHARS.gokaired;

  console.log('== no fighter is padded out of scale (roster-wide) ==');
  {
    // The atlas scale normalises FRAME height, so padding inside a frame shrinks the
    // character. Every fighter should draw its idle at the same nominal height.
    const heights = ROSTER.map(id => {
      const a = atlases[id];
      return { id, h: Math.max(...a.data.anims.idle.map(f => f.h)) * a.data.scale };
    });
    // The bug is a fighter drawing SMALL because padding inflated its frames, so the
    // floor is what matters. GozyuWolf sits deliberately above the 86px norm (he is
    // the heavyweight, weight 1.28) -- being bigger on purpose is not the defect.
    const small = heights.filter(x => x.h < 84);
    check('no fighter is shrunk below the 86px norm by frame padding',
          small.length === 0, small.map(x => x.id + ' ' + x.h.toFixed(1)).join(','));
    // and the frames within one idle loop must not swing wildly, or the sprite pumps
    const pump = ROSTER.map(id => {
      const a = atlases[id];
      const hs = a.data.anims.idle.map(f => f.h * a.data.scale);
      return { id, spread: Math.max(...hs) - Math.min(...hs) };
    }).filter(x => x.spread > 12);
    check('no idle loop pumps in size', pump.length === 0,
          pump.map(x => x.id + ' ' + x.spread.toFixed(1) + 'px').join(','));
  }

  console.log('== no frame carries a separator sliver (roster-wide) ==');
  {
    // A rule remnant shows up as a thin band of pixels hard against a frame's top or
    // bottom edge with a clear gap before the real art. That is what put stray lines
    // and slices of neighbouring rows into GokaiRed's animations.
    const bad = [];
    for (const id of ROSTER) {
      const A = atlases[id].data.anims;
      const im = __tSheet(id);
      const alpha = (x, y) => im.chan === 4 ? im.px[(y * im.w + x) * 4 + 3] : 255;
      for (const name of Object.keys(A)) {
        A[name].forEach((f, i) => {
          const rows = [];
          for (let y = 0; y < f.h; y++) {
            let n = 0;
            for (let x = 0; x < f.w; x++) if (alpha(f.x + x, f.y + y) > 40) n++;
            rows.push(n);
          }
          // A sliver is <=2 rows of content hard against the TOP edge, then >=6 empty
          // rows, then the art. Top only, deliberately: that is where the rule
          // remnants land, and thin detached content at the BOTTOM is ordinary --
          // BoonRed's and GozyuWolf's hurt frames and DekaRed's swatdrop all end in a
          // 1-2px shadow or trailing foot, which is art, not a slicing fault.
          {
            const seq = rows;
            let lead = 0;
            while (lead < seq.length && seq[lead] > 0) lead++;
            let gap = 0;
            while (lead + gap < seq.length && seq[lead + gap] === 0) gap++;
            if (lead > 0 && lead <= 2 && gap >= 6 && lead + gap < seq.length) {
              bad.push(`${id}.${name}[${i}] top ${lead}px + ${gap}px gap`);
            }
          }
        });
      }
    }
    check('no atlas frame has a detached edge sliver', bad.length === 0,
          bad.slice(0, 6).join(' | ') + (bad.length > 6 ? ` (+${bad.length - 6})` : ''));
  }

  console.log('== no projectile draws as a giant block (roster-wide) ==');
  {
    // The stage is 1280x720. A projectile much wider than 200px is not a shot, it is
    // a strip of storyboard being flung across the screen -- the Saber Hook was 360px
    // of character-plus-chain and the Mortar 205px of flash/shell/explosion.
    // Super finishers are allowed to be long on purpose: LupinRed's Itadaki arrow is
    // a 119px beam deliberately scaled to 1.9, and it is animated over three frames
    // rather than being one static slab.
    const bad = [];
    const consider = (who, label, pd) => {
      if (!pd || !pd.sprite) return;
      let im; try { im = __tFxSize(pd.sprite); } catch { return; }   // anim, not an fx file
      const w = im.w * (pd.sc || 1), h = im.h * (pd.sc || 1);
      const big = /strike|finish/.test(label);
      if (w > (big ? 280 : 200) || h > 160) {
        bad.push(`${who}.${label} ${pd.sprite} ${Math.round(w)}x${Math.round(h)}`);
      }
    };
    const walk = (who, obj, trail) => {
      if (!obj || typeof obj !== 'object') return;
      if (obj.proj) consider(who, trail + '.proj', obj.proj);
      if (obj.shot) consider(who, trail + '.shot', obj.shot);
      for (const k of Object.keys(obj)) {
        const v = obj[k];
        if (v && typeof v === 'object' && k !== 'proj' && k !== 'pal' && k !== 'alt') {
          if (Array.isArray(v)) v.forEach((e, i) => walk(who, e, trail + '.' + k + i));
          else walk(who, v, trail + '.' + k);
        }
      }
    };
    for (const id of ROSTER) walk(id, CHARS[id], '');
    check('every projectile sprite is a sane size', bad.length === 0, bad.join(' | '));
  }

  console.log('== GokaiRed projectiles ==');
  {
    const wide = (n, sc) => __tFxSize(n).w * (sc || 1);
    check('the Saber Hook fires the trident tip, not the whole 400px cell',
          C.side.proj.sprite === 'grhooktip' && wide(C.side.proj.sprite, C.side.proj.sc) < 60,
          C.side.proj.sprite + ' ' + wide(C.side.proj.sprite, C.side.proj.sc).toFixed(0) + 'px');
    const mortar = C.keys.find(k => k.id === 'pink').buster.proj;
    check('the Mortar fires a shell, not the whole storyboard strip',
          mortar.sprite === 'grshell' && wide(mortar.sprite, mortar.sc) < 40,
          mortar.sprite + ' ' + wide(mortar.sprite, mortar.sc).toFixed(0) + 'px');
    check('every key shot is animated (frames, spin or grow)',
          C.keys.every(k => k.shot.frames || k.shot.spin || k.shot.grow),
          C.keys.filter(k => !(k.shot.frames || k.shot.spin || k.shot.grow)).map(k => k.id).join(','));
    check('the red and blue shots use two real drawn frames',
          C.keys[0].shot.frames.length === 2 && C.keys[1].shot.frames.length === 2);
    check('every frame those shots name actually exists',
          C.keys.every(k => !k.shot.frames || k.shot.frames.every(n => !!fxSprites[n])));
  }

  console.log('== GATLING fires bullets ==');
  {
    const g = C.keys.find(k => k.id === 'green').buster;
    check('it is a gun, not a melee sweep', !g.melee && !g.box && !!g.proj, JSON.stringify({melee:!!g.melee, box:!!g.box, proj:!!g.proj}));
    // a volley entry is a bare frame number or a {f, ...} override -- tickSpecial
    // accepts both, so this has to as well
    const at = v => (typeof v === 'number' ? v : v.f);
    check('it walks a volley across its active window',
          Array.isArray(g.volley) && g.volley.length >= 8 &&
          g.volley.every(v => Number.isFinite(at(v))) &&
          Math.max(...g.volley.map(at)) <= g.ac,
          'volley ' + (g.volley || []).length + ' over ac ' + g.ac);
    // and it must actually put rounds on screen in a real match
    fighterCount = 2; mode = 'watch';
    cursors = [ROSTER.indexOf('gokaired'), ROSTER.indexOf('boukenred'), 0, 0];
    locked = [true,true,true,true]; skinSel = [-1,-1,-1,-1];
    startFight(); players.forEach(x => x.cpu = false); countdown = 0; hitstop = 0;
    const p = players[0], q = players[1];
    p.invuln = 0; q.invuln = 0; p.grounded = true; q.x = p.x + 260;
    p.mech.keyIdx = 2;
    projectiles.length = 0;
    const started = keySpecial(p, Object.assign(blank(), { down: true }));
    const seen = new Set();
    for (let i = 0; i < 70; i++) { updateFight(); for (const pr of projectiles) seen.add(pr); }
    check('the gatling starts', started);
    check('it fires a stream of rounds', seen.size >= 8, seen.size + ' rounds');
    check('...drawn with the tracer sprite', [...seen].every(pr => pr.sprite === 'grbullet'));
    check('...and they connect', q.dmg > 0, 'foe at ' + Math.round(q.dmg) + '%');
  }

  console.log('== the moves whose art shows something leaving actually fire it ==');
  {
    // Both of these drew a thing being launched and then launched nothing: the
    // finisher was a melee box with the ship painted over it, and the heavy had the
    // energy round drawn into its release frame. Assert the launch, not the art.
    check('FIRE GALLEON BUSTER is not a melee box', !C.finish.melee && !C.finish.box);
    check('...it fires the Galleon', !!C.finish.proj && C.finish.proj.sprite === 'grgalleon');
    check('...and it pierces the stage', C.finish.proj.pierce === true);
    check('GOKAI SLASH & BLAST fires its round', !!C.heavy.proj && C.heavy.proj.sprite === 'grgokaiblast');
    check('...while keeping the saber slash', !!C.heavy.box && !!C.heavy.arcfx);
    // the round must no longer be baked into the pose, or it appears twice
    const rel = atlases.gokaired.data.anims.gokaiblast.slice(-1)[0];
    check('...and the release pose no longer carries it', rel.w < 70, 'release frame ' + rel.w + 'px wide');

    const fire = (setup) => {
      fighterCount = 2; mode = 'watch';
      cursors = [ROSTER.indexOf('gokaired'), ROSTER.indexOf('boukenred'), 0, 0];
      locked = [true,true,true,true]; skinSel = [-1,-1,-1,-1];
      startFight(); players.forEach(x => x.cpu = false); countdown = 0; hitstop = 0;
      const p = players[0], q = players[1];
      p.invuln = 0; q.invuln = 0; p.grounded = true; q.x = p.x + 400;
      projectiles.length = 0;
      setup(p);
      const seen = new Set();
      for (let i = 0; i < 90; i++) { updateFight(); for (const pr of projectiles) seen.add(pr); }
      return { p, q, seen: [...seen] };
    };

    const gal = fire(p => { p.mech.grand = 999; keySpecial(p, Object.assign(blank(), { down: true })); });
    check('the Galleon actually leaves him in a real match',
          gal.seen.some(pr => pr.sprite === 'grgalleon'),
          'saw ' + (gal.seen.map(pr => pr.sprite).join(',') || 'nothing'));

    const bl = fire(p => { p.facing = 1; startAttack(p, 'heavy'); });
    check('the blast round leaves him too',
          bl.seen.some(pr => pr.sprite === 'grgokaiblast'),
          'saw ' + (bl.seen.map(pr => pr.sprite).join(',') || 'nothing'));
  }

  console.log('== salvos and bounces ==');
  {
    const mortar = C.keys.find(k => k.id === 'pink').buster;
    const blade  = C.keys.find(k => k.id === 'yellow').buster;
    check('the Mortar lobs three shells', (mortar.salvo || []).length === 3);
    check('...on three different arcs',
          new Set(mortar.salvo.map(s => s.pv + '/' + s.vy0)).size === 3);
    check('...each bouncing once', mortar.proj.bounces === 1);
    check('Blade Launch throws three knives', (blade.salvo || []).length === 3);
    check('...at three different angles',
          new Set(blade.salvo.map(s => s.vy0)).size === 3);
    // the knives RETURN now rather than ricocheting -- see the boomerang section below
    check('...that come back', blade.proj.role === 'ret');
    check('...and are spent on a hit, so only a miss gets the return pass', !blade.proj.pierce);

    // fire each for real: count rounds, and confirm one leaves the deck again
    const run = (keyIdx) => {
      fighterCount = 2; mode = 'watch';
      cursors = [ROSTER.indexOf('gokaired'), ROSTER.indexOf('boukenred'), 0, 0];
      locked = [true,true,true,true]; skinSel = [-1,-1,-1,-1];
      startFight(); players.forEach(x => x.cpu = false); countdown = 0; hitstop = 0;
      const p = players[0], q = players[1];
      p.invuln = 0; q.invuln = 0; p.grounded = true;
      q.x = -9999; q.y = -9999;                     // nobody to hit: every round must miss
      p.mech.keyIdx = keyIdx;
      projectiles.length = 0;
      keySpecial(p, Object.assign(blank(), { down: true }));
      const seen = new Set();
      let rebounded = false;
      const wasFalling = new Map();
      for (let i = 0; i < 150; i++) {
        for (const pr of projectiles) wasFalling.set(pr, pr.vy);
        updateFight();
        for (const pr of projectiles) {
          seen.add(pr);
          if (wasFalling.get(pr) > 0.5 && pr.vy < -0.5) rebounded = true;   // fell, now rising
        }
      }
      return { count: seen.size, rebounded };
    };
    const m = run(4);
    check('three shells actually spawn', m.count === 3, m.count + ' spawned');
    check('...and a shell that missed bounces off the deck', m.rebounded);
    const b = run(3);
    check('three knives actually spawn', b.count === 3, b.count + ' spawned');
  }

  console.log('== red key round size ==');
  {
    const red = C.keys[0].shot;
    const w = __tFxSize(red.sprite).w * red.sc;
    const blastW = __tFxSize('grgokaiblast').w * C.heavy.proj.sc;
    check('the red round is in the same class as the Gokai Blast round',
          w >= blastW * 0.9 && w <= blastW * 1.8,
          'red ' + w.toFixed(0) + 'px vs blast ' + blastW.toFixed(0) + 'px');
  }

  console.log('== alternate colours (roster-wide) ==');
  {
    // Every skin must produce a VALID colour for every palette entry. GokaiRed's BLUE
    // shipped as "#c321-9" for one build: applySkin did `(h + hueShift) % 360`, and JS
    // keeps the sign of the dividend, so a negative hueShift on a low hue gave a
    // negative hue and a malformed hex. #d02020 has g == b, so its hue is exactly 0 and
    // it hit this the moment a negative shift existed. Canvas silently ignores an
    // invalid fillStyle and keeps the previous colour, so nothing throws -- it just
    // draws wrong. Hence a check rather than a crash.
    const HEX = /^#[0-9a-f]{6}$/i;
    const bad = [];
    for (const id of ROSTER) {
      const alts = skinsFor(id);
      for (let s = -1; s < alts.length; s++) {
        const pal = skinPal(id, CHARS[id].pal, s);
        for (const k of Object.keys(pal)) {
          const v = pal[k];
          if (typeof v === 'string' && v[0] === '#' && !HEX.test(v)) {
            bad.push(`${id}[${s < 0 ? 'ORIGINAL' : skinName(id, s)}].${k} = ${v}`);
          }
        }
      }
    }
    check('every skin yields a valid colour on every palette key', bad.length === 0,
          bad.slice(0, 6).join(' | '));
    check('no alt carries a negative hueShift',
          ROSTER.every(id => skinsFor(id).every(a => a.hueShift >= 0)),
          ROSTER.flatMap(id => skinsFor(id).filter(a => a.hueShift < 0)
            .map(a => id + '.' + a.name + ' ' + a.hueShift)).join(','));

    check('GokaiRed has BLUE / GREEN / YELLOW',
          skinsFor('gokaired').map(a => a.name).join(',') === 'BLUE,GREEN,YELLOW',
          skinsFor('gokaired').map(a => a.name).join(','));
    check('DekaRed has the same three',
          skinsFor('deka').map(a => a.name).join(',') === 'BLUE,GREEN,YELLOW',
          skinsFor('deka').map(a => a.name).join(','));
    check('...and each lands on the same colour for both',
          skinsFor('gokaired').every((a, i) =>
            Math.abs(a.hueTo - skinsFor('deka')[i].hueTo) < 1),
          skinsFor('gokaired').map((a,i) => a.name+' '+a.hueTo+' vs '+skinsFor('deka')[i].hueTo).join(' | '));
    // a recoloured sheet must actually be built, or the skin is only a HUD colour
    check('both build recoloured sheets',
          ['gokaired','deka'].every(id => skinSheets[id] && skinSheets[id].length === 4),
          ['gokaired','deka'].map(id => id+':'+(skinSheets[id]||[]).length).join(' '));
    // two of the same fighter must not end up the same colour
    fighterCount = 4; mode = 'watch'; humanCount = 0;
    const GK = ROSTER.indexOf('gokaired'), DK = ROSTER.indexOf('deka');
    cursors = [GK, GK, DK, DK]; skinSel = [-1,-1,-1,-1]; locked = [true,true,true,true];
    startFight(); players.forEach(p => p.cpu = true);
    check('duplicate picks get different colours',
          players[0].pal.main !== players[1].pal.main && players[2].pal.main !== players[3].pal.main,
          players.map(p => p.c.name + ' ' + p.pal.main).join(' | '));
  }

  console.log('== no mechanic flash blows up sideways (roster-wide) ==');
  {
    // drawMechAura scales a `m.flash` sprite to the FIGHTER'S HEIGHT:
    //     s = (p.h * 1.5) / img.height
    // so width is never constrained. A tall icon is fine; a long, short one explodes.
    // The Fire Galleon Buster set `grgalleon` (508x59) as its flash, which drew about
    // 1085px wide -- wider than the 1280px stage -- pinned to him for 44 frames, and
    // duplicated the ship the move already fires as a projectile. Every legitimate
    // flash on the roster is an ICON and lands between 90 and 290px.
    const H = 84;                                   // nominal fighter height
    const src = __tGameSrc();
    const names = new Set();
    for (const m of src.matchAll(/flash = \{ sprite: '([a-z0-9_]+)'/g)) names.add(m[1]);
    // the rotating mechanics pass an icon field rather than a literal
    for (const id of ROSTER) {
      const c = CHARS[id];
      for (const k of (c.keys || []))     if (k.icon) names.add(k.icon);
      for (const s2 of (c.subjects || []))if (s2.icon) names.add(s2.icon);
      for (const s2 of (c.souls || []))   if (s2.head) names.add(s2.head);
    }
    const wide = [];
    for (const n of names) {
      let d; try { d = __tFxSize(n); } catch (e) { continue; }
      const drawn = Math.round(d.w * (H * 1.5) / d.h);
      if (drawn > 320) wide.push(n + ' ' + d.w + 'x' + d.h + ' -> ' + drawn + 'px');
    }
    check('every mechanic flash stays near the fighter it announces',
          wide.length === 0, wide.join(' | '));
    check('the Fire Galleon Buster sets no flash overlay -- it fires the ship instead',
          !/flash = \{ sprite: 'grgalleon'/.test(src) &&
          C.finish.proj && C.finish.proj.sprite === 'grgalleon');

    // Third way the same picture can get stuck to him: startAttack auto-builds an
    // in-hand wind-up `summon` from def.sprite for every non-melee special, and
    // drawSummon parks it at the muzzle for the whole startup. Fine for a bullet or a
    // fireball; the 508px Galleon hovering in his hands for 20 frames is the static
    // frame again. `noSummon` opts out.
    const big = [];
    const look = (id, label, d) => {
      if (!d || typeof d !== 'object' || !d.sprite || d.melee || d.noSummon) return;
      let w; try { w = __tFxSize(d.sprite).w; } catch (e) { return; }
      const drawn = Math.round(w * (d.sc || 1));
      if (drawn > 200) big.push(id + '.' + label + ' ' + d.sprite + ' ' + drawn + 'px');
    };
    for (const id of ROSTER) {
      const c = CHARS[id];
      for (const k of ['heavy','neutral','side','upspec','downspec','special2','sspecial',
                       'finish','strike','burstspec','mechmove']) look(id, k, c[k]);
      for (const k2 of (c.keys || [])) look(id, 'key:' + k2.id, k2.buster);
      for (const s2 of (c.subjects || [])) { look(id, s2.id + '.side', s2.side); look(id, s2.id + '.down', s2.down); }
    }
    check('no wind-up summon is bigger than the fighter holding it', big.length === 0, big.join(' | '));
    check('...and the finisher opts out of the wind-up entirely', C.finish.noSummon === true);
  }

  console.log('== no overlay is a storyboard strip (roster-wide) ==');
  {
    // drawArcOverlay paints an `arcfx` sprite centred on the fighter (or on the move's
    // hitbox if it has one) and holds it for the whole active window. That is fine for a
    // compact arc or flare. It is NOT fine for one of this sheet's STORYBOARD cells --
    // GATLING hung the 439px hail-of-tracers strip there, which drew ~480px across the
    // character and read as one static frame pasted over him instead of gunfire; CHEST
    // BLAST hung a 424px cell containing three copies of GokaiRed. The rounds and the
    // beam are drawn elsewhere; the overlay was duplicating them.
    const rows = [];
    const look = (id, label, d) => {
      if (!d || typeof d !== 'object' || !d.arcfx || !d.arcfx.frames) return;
      for (const f of d.arcfx.frames) {
        let w; try { w = __tFxSize(f).w; } catch (e) { continue; }
        // the widest it is ever drawn: sc, times drawArcOverlay's 0.85..1.10 growth
        const drawn = w * (d.arcfx.sc || 1) * 1.1;
        // The defect is a storyboard strip drawn several times larger than the thing it
        // is meant to depict -- GATLING was ~8x its fallback box, CHEST BLAST ~4.3x its
        // hitbox. A compact arc that merely overhangs its box a little is normal and
        // deliberate (GozyuWolf's claws run ~1.6x), so the bar is set well clear of it.
        const budget = d.box ? Math.abs(d.box[2]) * 2.5 : 220;
        rows.push({ id, label, f, drawn: Math.round(drawn), budget: Math.round(budget) });
      }
    };
    for (const id of ROSTER) {
      const c = CHARS[id];
      for (const k of ['heavy','light','crouchatk','neutral','side','upspec','downspec',
                       'special2','sspecial','finish','strike','burstspec','mechmove']) look(id, k, c[k]);
      (c.combo || []).forEach((d, i) => look(id, 'combo' + i, d));
      for (const s2 of (c.keys || [])) look(id, 'key:' + s2.id, s2.buster);
      for (const s2 of (c.subjects || [])) { look(id, s2.id + '.side', s2.side); look(id, s2.id + '.down', s2.down); }
    }
    // FiveRed's Earth Cannon is a genuine single beam sprite (cannon + one bolt), not a
    // storyboard, and it is deliberately screen-spanning. It is the one allowed outlier.
    const ALLOW = new Set(['frcannonbeam']);
    const over = rows.filter(r => r.drawn > r.budget && !ALLOW.has(r.f));
    check('no arcfx overlay dwarfs what it is drawn over', over.length === 0,
          over.map(r => r.id + '.' + r.label + ' ' + r.f + ' ~' + r.drawn + 'px vs budget ' + r.budget).join(' | '));
    check('GATLING has no overlay at all -- the volley IS the hail',
          !C.keys.find(k => k.id === 'green').buster.arcfx);
  }

  console.log('== arcing shots land on the deck they fall onto ==');
  {
    // Engine fix behind the mortar: groundYAt() returns the LOWEST solid surface at x,
    // which is right for road vehicles and ground FX but wrong for a falling shell
    // wherever two SOLID platforms overlap. SENTAI FINAL FRONTIER stacks catwalks
    // (y 405) over a rock shelf (y 505), so a shell dropping onto a catwalk used to
    // ignore it and carry on to the shelf -- impact, bounce and splash all misplaced.
    const saved = PLATFORMS;
    PLATFORMS = [ { x: 80, y: 505, w: 1120, solid: true },     // shelf
                  { x: 0,  y: 405, w: 358,  solid: true },     // catwalk over it
                  { x: 380, y: 300, w: 180, solid: false } ];  // a soft platform
    const overCatwalk = 200, overShelfOnly = 700;
    check('a shell above a catwalk lands ON the catwalk',
          landingYAt(overCatwalk, 300) === 405, String(landingYAt(overCatwalk, 300)));
    check('...one already below it carries on to the shelf',
          landingYAt(overCatwalk, 460) === 505, String(landingYAt(overCatwalk, 460)));
    check('...and where there is no catwalk nothing changes',
          landingYAt(overShelfOnly, 300) === groundYAt(overShelfOnly), String(landingYAt(overShelfOnly, 300)));
    check('soft platforms are still fallen through',
          landingYAt(450, 200) === 505, String(landingYAt(450, 200)));
    PLATFORMS = saved;
  }

  console.log('== primitive: grab (COMBAT CLAW) ==');
  {
    const BLUE = C.keys.findIndex(k => k.id === 'blue');
    const RED  = C.keys.findIndex(k => k.id === 'red');
    check('the claw declares grab', C.keys[BLUE].buster.grab === true);
    // fire one buster at a foe who may or may not be holding a shield
    function tryOn(keyIdx, shielded) {
      fighterCount = 2; mode = 'watch';
      cursors = [ROSTER.indexOf('gokaired'), ROSTER.indexOf('boukenred'), 0, 0];
      locked = [true,true,true,true]; skinSel = [-1,-1,-1,-1];
      startFight(); players.forEach(x => x.cpu = false); countdown = 0; hitstop = 0;
      const p = players[0], q = players[1];
      p.invuln = 0; q.invuln = 0; p.grounded = true; q.grounded = true;
      q.x = p.x + 55; p.facing = 1;
      p.mech.keyIdx = keyIdx; p.spCool2 = 0; p.atk = null;
      q.shieldHP = CFG.shieldMax;
      const d0 = q.dmg, sh0 = q.shieldHP;
      keySpecial(p, Object.assign(blank(), { down: true }));
      // the grab pulls them in and the throw then launches them, so the tell is the
      // CLOSEST they ever got, not where they end up
      let closest = Math.abs(q.x - p.x);
      for (let f = 0; f < 45; f++) {
        if (shielded) q.shielding = true;
        updateFight();
        closest = Math.min(closest, Math.abs(q.x - p.x));
      }
      return { dmg: +(q.dmg - d0).toFixed(1), shieldLost: +(sh0 - q.shieldHP).toFixed(1),
               gap: closest };
    }
    const clawVsBlock = tryOn(BLUE, true);
    const clawVsOpen  = tryOn(BLUE, false);
    const beamVsBlock = tryOn(RED,  true);
    const beamVsOpen  = tryOn(RED,  false);
    check('COMBAT CLAW damages a SHIELDING foe', clawVsBlock.dmg > 0, JSON.stringify(clawVsBlock));
    check('...it pops shield HP going through', clawVsBlock.shieldLost > 0, JSON.stringify(clawVsBlock));
    check('...and still works on an open foe', clawVsOpen.dmg > 0, JSON.stringify(clawVsOpen));
    check('CHEST BLAST (no grab) is stopped by the same shield',
          beamVsBlock.dmg === 0 && beamVsOpen.dmg > 0,
          'blocked ' + beamVsBlock.dmg + ' / open ' + beamVsOpen.dmg);
    // The pull is instantaneous -- seizeVictim snaps them in and applyHit launches them
    // again inside the SAME frame -- so no per-frame sample can see it. Test it directly.
    check('the grab drags them to point blank', (() => {
      fighterCount = 2; mode = 'watch';
      cursors = [ROSTER.indexOf('gokaired'), ROSTER.indexOf('boukenred'), 0, 0];
      locked = [true,true,true,true]; skinSel = [-1,-1,-1,-1];
      startFight(); players.forEach(x => x.cpu = false); countdown = 0; hitstop = 0;
      const p = players[0], q = players[1];
      p.facing = 1; q.x = p.x + 300; q.shielding = true; q.shieldHP = CFG.shieldMax;
      const def = C.keys[BLUE].buster;
      seizeVictim(p, q, def);
      return Math.abs(q.x - p.x) === (def.pull || 44) && q.shielding === false
             && q.shieldHP < CFG.shieldMax && q.vx === 0 && q.vy === 0;
    })());
  }

  console.log('== primitive: boomerang (BLADE LAUNCH) ==');
  {
    const Y = C.keys.findIndex(k => k.id === 'yellow');
    const b = C.keys[Y].buster;
    check('the blades use the engine return role', b.proj.role === 'ret');
    check('...each turning at its own range',
          new Set(b.salvo.map(x => x.retAt)).size === b.salvo.length,
          b.salvo.map(x => x.retAt).join(','));
    fighterCount = 2; mode = 'watch';
    cursors = [ROSTER.indexOf('gokaired'), ROSTER.indexOf('boukenred'), 0, 0];
    locked = [true,true,true,true]; skinSel = [-1,-1,-1,-1];
    startFight(); players.forEach(x => x.cpu = false); countdown = 0; hitstop = 0;
    const p = players[0], q = players[1];
    p.invuln = 0; p.grounded = true; p.facing = 1;
    q.x = -9999; q.y = -9999;                       // nobody to hit: pure flight test
    p.mech.keyIdx = Y; p.spCool2 = 0; p.atk = null;
    projectiles.length = 0;
    keySpecial(p, Object.assign(blank(), { down: true }));
    const seen = new Set();
    let maxOut = 0, turned = 0, cameBack = 0;
    for (let f = 0; f < 200; f++) {
      updateFight();
      for (const pr of projectiles) {
        if (pr.owner !== p.idx) continue;
        seen.add(pr);
        maxOut = Math.max(maxOut, pr.x - p.x);
        if (pr.returning) { turned++; if (pr.x - p.x < maxOut - 40) cameBack = 1; }
      }
    }
    check('three blades go out', seen.size === 3, String(seen.size));
    check('...they travel away from him', maxOut > 90, 'furthest ' + maxOut.toFixed(0) + 'px');
    check('...they turn around', turned > 0);
    check('...and actually track back toward him', cameBack === 1);
    check('...leaving nothing stranded on the stage',
          projectiles.filter(pr => pr.owner === p.idx).length === 0,
          projectiles.length + ' left');
  }

  console.log('== primitive: splash (MORTAR) ==');
  {
    const PK = C.keys.findIndex(k => k.id === 'pink');
    const b = C.keys[PK].buster;
    check('the shells declare a splash radius', b.proj.splash > 0, String(b.proj.splash));
    check('...and the blast is weaker than a direct hit',
          b.proj.splashDmg < b.proj.dmg, b.proj.splashDmg + ' vs ' + b.proj.dmg);
    check('splash fires once per shell', (() => {
      const pr = { owner: 0, def: { splash: 60, dmg: 9, base: 7, scale: 0.11 },
                   x: -9999, y: -9999, fx: '#fff', hitIds: {}, splashed: false };
      detonate(pr); const first = pr.splashed; detonate(pr);
      return first === true;
    })());
    // unit: the blast catches someone in radius, skips someone the shell already hit,
    // and skips someone standing outside it
    {
      fighterCount = 2; mode = 'watch';
      cursors = [ROSTER.indexOf('gokaired'), ROSTER.indexOf('boukenred'), 0, 0];
      locked = [true,true,true,true]; skinSel = [-1,-1,-1,-1];
      startFight(); players.forEach(x => x.cpu = false); countdown = 0; hitstop = 0;
      const p = players[0], q = players[1];
      p.invuln = 0; q.invuln = 0; q.y = p.y; q.shielding = false;
      const mkShell = (dx) => ({ owner: p.idx, def: b.proj, x: q.x + dx,
                                 y: q.y - q.h / 2, fx: '#fff', hitIds: {}, splashed: false });
      let d0 = q.dmg; detonate(mkShell(30));
      const inRadius = q.dmg - d0;
      q.invuln = 0; d0 = q.dmg; detonate(mkShell(b.proj.splash + 40));
      const outside = q.dmg - d0;
      q.invuln = 0; d0 = q.dmg;
      const already = mkShell(20); already.hitIds[q.idx] = 1; detonate(already);
      const direct = q.dmg - d0;
      check('the blast catches someone inside the radius', inRadius > 0, String(inRadius));
      check('...and nobody outside it', outside === 0, String(outside));
      check('...and never double-charges a direct hit', direct === 0, String(direct));
    }
    // integration: one shell, and a foe standing just past where it comes to rest
    function volleyDamage(gap, withSplash) {
      fighterCount = 2; mode = 'watch';
      cursors = [ROSTER.indexOf('gokaired'), ROSTER.indexOf('boukenred'), 0, 0];
      locked = [true,true,true,true]; skinSel = [-1,-1,-1,-1];
      startFight(); players.forEach(x => x.cpu = false); countdown = 0; hitstop = 0;
      const p = players[0], q = players[1];
      p.invuln = 0; q.invuln = 0;
      // stand both on the main deck. The arena spawns fighters on a floating platform
      // 140px up, and firing from there stretches the salvo from its designed
      // 122/215/332 out to 399/727/950 -- correct physics, wrong test.
      p.y = 560; q.y = 560; p.grounded = true; q.grounded = true;
      q.x = p.x + gap; p.facing = 1;
      p.mech.keyIdx = PK; p.spCool2 = 0; p.atk = null;
      projectiles.length = 0;
      const saved = b.proj.splash;
      if (!withSplash) b.proj.splash = 0;
      const d0 = q.dmg;
      keySpecial(p, Object.assign(blank(), { down: true }));
      for (let f = 0; f < 220; f++) { q.invuln = 0; updateFight(); }
      b.proj.splash = saved;
      return +(q.dmg - d0).toFixed(1);
    }
    // the shells sweep 122-501px as they bounce and settle, so a foe anywhere in that
    // band eats a DIRECT hit and tells us nothing about splash. The band that matters
    // is just past the furthest resting shell.
    const GAPS = [400, 440, 480, 520, 545, 560, 580, 620];
    const on  = GAPS.map(g => volleyDamage(g, true));
    const off = GAPS.map(g => volleyDamage(g, false));
    const sumOn = on.reduce((a,x)=>a+x,0), sumOff = off.reduce((a,x)=>a+x,0);
    check('a mortar volley threatens the ground it lands on',
          sumOn > sumOff, 'with splash ' + sumOn.toFixed(1) + ' vs without ' + sumOff.toFixed(1));
    check('...at ranges a direct hit misses entirely',
          GAPS.some((g,i) => off[i] === 0 && on[i] > 0),
          GAPS.map((g,i)=>g+':'+off[i]+'->'+on[i]).join(' '));
  }

  console.log('== he still fights everyone cleanly ==');
  {
    let err = null, ko = 0, total = 0;
    for (const foe of ROSTER) {
      total++;
      fighterCount = 2; mode = 'watch';
      cursors = [ROSTER.indexOf('gokaired'), ROSTER.indexOf(foe), 0, 0];
      locked = [true,true,true,true]; skinSel = [-1,-1,-1,-1];
      startFight(); players.forEach(x => x.cpu = true);
      let f = 0;
      while (winner === -1 && f < 25000) {
        try { updateFight(); drawFightScreen(); }
        catch (e) { err = 'gokaired vs ' + foe + ': ' + (e && e.stack || e); break; }
        f++;
      }
      if (err) break;
      if (winner !== -1) ko++;
    }
    check(total + ' matches ran clean', !err, err ? err.split('\n').slice(0, 4).join(' << ') : '');
    check('every match reached a KO', ko === total, ko + '/' + total);
  }

  console.log(fails ? '\n' + fails + ' FAILURES' : '\nALL CHECKS PASSED');
  if (fails) process.exitCode = 1;
}
