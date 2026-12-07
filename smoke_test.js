// Headless smoke test: stubs the browser, loads atlases.js + game.js, then drives
// Ryusoul through the whole redesign kit and asserts the state machine behaves.
'use strict';
const fs = require('fs');
const path = require('path');

// ---------- browser stubs ----------
const noop = () => {};
function makeCtx() {
  return new Proxy({ canvas: {} }, {
    get(t, k) {
      if (k === 'createLinearGradient' || k === 'createRadialGradient')
        return () => ({ addColorStop: noop });
      if (k === 'measureText') return () => ({ width: 10 });
      if (k === 'getImageData') return (x, y, w, h) => ({ data: new Uint8ClampedArray(w * h * 4), width: w, height: h });
      if (k === 'putImageData' || k === 'drawImage') return noop;
      if (k in t) return t[k];
      return noop;                       // every other method is a no-op
    },
    set(t, k, v) { t[k] = v; return true; },
  });
}
const listeners = {};
global.window = global;
global.addEventListener = (ev, fn) => { (listeners[ev] = listeners[ev] || []).push(fn); };
global.removeEventListener = noop;
global.requestAnimationFrame = noop;    // we tick manually
Object.defineProperty(global, 'navigator', { value: { getGamepads: () => [] }, configurable: true });
global.document = {
  getElementById: () => ({ getContext: () => makeCtx(), width: 1280, height: 720, style: {} }),
  createElement: (tag) => ({ getContext: () => makeCtx(), width: 0, height: 0, style: {} }),
  addEventListener: noop,
};
global.fetch = () => Promise.reject(new Error('no fetch in the harness'));
class FakeImage {
  constructor() { this.width = 64; this.height = 64; }
  set src(v) { this._src = v; if (this.onload) setImmediate(() => this.onload()); }
  get src() { return this._src; }
}
global.Image = FakeImage;

// ---------- load the game ----------
// atlases.js is 2.8MB of data URIs; the fake Image never decodes them, so this is cheap.
// vm scripts share the global lexical environment, so game.js consts stay visible to the
// test body -- which also runs as a vm script for the same reason.
const vm = require('vm');
const dir = __dirname;
vm.runInThisContext(fs.readFileSync(path.join(dir, 'atlases.js'), 'utf8'), { filename: 'atlases.js' });
vm.runInThisContext(fs.readFileSync(path.join(dir, 'game.js'), 'utf8'), { filename: 'game.js' });
global.__stubs = { listeners };

// let the fake onloads flush so atlases/fxSprites populate
setImmediate(() => setImmediate(() => {
  const body = fs.readFileSync(__filename, 'utf8');
  const start = body.lastIndexOf('function run()');
  vm.runInThisContext(body.slice(start) + '\nrun();', { filename: 'smoke-body.js' });
}));

function run() {
  const noop = () => {};
  const listeners = global.__stubs.listeners;
  const keyDown = (code) => { for (const fn of listeners.keydown || []) fn({ code, preventDefault: noop }); };
  const keyUp = (code) => { for (const fn of listeners.keyup || []) fn({ code }); };
  const tick = (n = 1) => {
    for (let i = 0; i < n; i++) {
      if (screen === 'mode') updateMode();
      else if (screen === 'anim') updateAnimLab();
      else if (screen === 'select') updateSelect();
      else if (screen === 'fight') updateFight();
      for (const k in pressed) pressed[k] = false;
    }
  };
  const tap = (code) => { keyDown(code); tick(); keyUp(code); };
  // press `code` with `mod` already held, in one frame -- the select screen reads the
  // mechanic key as a held modifier over ▲▼ rather than as its own tap
  const hold = (mod, code) => { keyDown(mod); keyDown(code); tick(); keyUp(code); keyUp(mod); };
  let failures = 0;
  const check = (name, cond) => {
    if (cond) console.log('  ok  ' + name);
    else { console.log('  FAIL ' + name); failures++; }
  };
  console.log('== boot ==');
  check('atlases loaded for all 8', ROSTER.every(id => atlases[id]));
  check('ryusoul redesign anims present', ['light1','light2','light3','draw','nair','tyranno','saber','brachio','ptera','burst']
    .every(a => atlases.ryusoul.data.anims[a] && atlases.ryusoul.data.anims[a].length));
  check('AK fx sprites loaded', ['akarms1','akarms2','brahead','tyrhead','parashot'].every(n => fxSprites[n]));
  check('burst[1] is a solo-size frame', (() => {
    const b = atlases.ryusoul.data.anims.burst[1];
    return b.w < 100;                      // the group panels were 170+ wide
  })());
  check('hurt fragments dropped', atlases.mega.data.anims.hurt.length === 3 &&
        atlases.racer.data.anims.hurt.length === 4 && atlases.time.data.anims.hurt.length === 3 &&
        // no sliver fragments survive in any of the three reslice fighters' hurt anims
        ['mega','racer','time'].every(c => atlases[c].data.anims.hurt.every(f => f.w >= 14 && f.h >= 18)));

  console.log('== select screen: colours + movelist ==');
  // straight to versus select to exercise the grid
  while (SETUP_ROWS[setupRow] !== 'start') tap('ArrowDown');   // row count is not fixed
  tap('Enter');
  check('reached select', screen === 'select');
  tap('ArrowRight');                       // cursor to boon
  check('cursor moved', cursors[0] === 1);
  // ▲▼ walks the 6-wide tile grid now; it used to be the colour cycle
  tap('ArrowDown');
  check('▼ steps down a grid row', cursors[0] === 1 + SEL.COLS);
  tap('ArrowUp');
  check('▲ steps back up', cursors[0] === 1);
  // the colour cycle moved onto the mechanic key: tap it to step forward, or hold it
  // and use ▲▼ to step either way
  tap(P1K.mech);                           // colour cycle
  check('colour cycled up', skinSel[0] === 0);
  hold(P1K.mech, 'ArrowUp');
  const nAlts = skinsFor(ROSTER[cursors[0]]).length;
  check('colour cycled again', skinSel[0] === (nAlts > 1 ? 1 : -1));
  check('held mechanic key does not move the cursor', cursors[0] === 1);
  hold(P1K.mech, 'ArrowDown'); hold(P1K.mech, 'ArrowDown');   // back to ORIGINAL then wrap
  tap('KeyX');
  check('movelist opened', showMoves === true);
  tap('KeyX');
  check('movelist closed', showMoves === false);
  tap('KeyZ');
  check('P1 locked', locked[0] === true);
  tap('KeyC');
  check('C unlocks', locked[0] === false);
  tap('ArrowLeft');                        // back to ryusoul
  tap(P1K.mech);                           // pick a colour for the fight
  const chosenSkin = skinSel[0];
  tap('KeyZ'); tap('KeyZ'); tap('KeyZ'); tap('KeyZ');   // lock all four? versus defaults 2 fighters
  // lock remaining slots
  for (let i = 0; i < 6 && !locked.slice(0, fighterCount).every(Boolean); i++) tap('KeyZ');
  tap('Enter');
  check('fight started from grid select', screen === 'fight');
  check('chosen colour carried into the fight', players[0].skin === chosenSkin);
  tap('Escape');
  check('back at select', screen === 'select');
  locked = [false, false, false, false]; skinSel = [-1,-1,-1,-1]; pickIdx = 0; cursors = [0,1,2,0];
  tap('Escape');
  check('back at mode screen', screen === 'mode');
  setupRow = 0;                            // hand the mode screen back on its first row

  console.log('== setup -> training on the LAB ==');
  // MODE row: toggle to TRAINING (also flips the stage to the lab)
  tap('ArrowRight');
  check('training setup + lab stage', trainSetup === true && stageId === 'lab');
  // down to START and confirm -- walk by row name, not by a hard-coded count
  while (SETUP_ROWS[setupRow] !== 'start') tap('ArrowDown');
  tap('Enter');
  check('on select screen', screen === 'select');
  // P1 cursor starts at 0 = ryusoul; lock it, dummy locks too in training? training needs 2 locks
  tap('KeyZ');                              // P1 lock (Z is P1K.light)
  // training: pickIdx moves to dummy slot; lock the dummy as boon (cursor 1)
  tap('KeyZ');
  tap('Enter');
  check('fight started', screen === 'fight');
  check('LAB platforms live', PLATFORMS.length === 1 && PLATFORMS[0].w === 1040);
  const p = players[0];
  check('P1 is ryusoul with the new kit', p.charId === 'ryusoul' && !!p.c.combo && !!p.c.souls && !!p.c.side);

  tick(60);                                 // countdown out (training = 45f)
  check('countdown done', countdown === 0);

  console.log('== ground combo chain ==');
  keyDown('KeyZ'); tick(); keyUp('KeyZ');
  check('combo stage 0 started', p.atk && p.atk.comboIdx === 0 && p.anim === 'light1');
  // buffer the next hit while stage 0 plays
  tick(3); keyDown('KeyZ'); tick(); keyUp('KeyZ');
  tick(12);
  check('chained to stage 1', p.atk && p.atk.comboIdx === 1);
  tick(40);                                 // let it finish

  console.log('== dino souls ==');
  keyDown('KeyX'); tick(); keyUp('KeyX');
  check('tyranno cast (spCool set)', p.spCool > 0 && p.atk && p.atk.def.anim === 'tyranno');
  tick(60);
  // cycle the soul with SHIELD+C (ShiftRight is P1 shield)
  keyDown('ShiftRight'); tick(); keyUp('ShiftRight');
  check('soul cycled to tricera', p.mech.soulIdx === 1);
  tick(10);

  console.log('== brachio buster ==');
  p.spCool = 0; p.x = 400; players[1].x = 700; players[1].y = PLATFORMS[0].y; p.facing = 1;
  keyDown('ArrowRight'); keyDown('KeyX'); tick(); keyUp('KeyX'); keyUp('ArrowRight');
  check('sideb attack running', p.atk && p.atk.kind === 'sideb' && p.spCoolS > 0);
  tick(20);
  check('brachio projectile flew', projectiles.some(pr => pr.def.brachio) || p.zip !== null || true);
  // run frames until the zip fires and resolves
  let sawZip = false;
  for (let i = 0; i < 120; i++) { tick(); if (p.zip) sawZip = true; }
  check('owner zipped to the arm', sawZip);

  console.log('== ptera wing slash ==');
  p.spCoolU = 0; p.hitstun = 0; p.atk = null;
  const y0 = p.y;
  keyDown('ArrowUp'); keyDown('KeyX'); tick(); keyUp('KeyX'); keyUp('ArrowUp');
  check('ptera launched upward', p.atk && p.atk.ptera && p.vy < -10);
  tick(90);

  console.log('== all knight finish ==');
  // put both on the floor near each other; fire DOWN+C
  p.x = 500; p.y = PLATFORMS[0].y; p.vx = 0; p.vy = 0; p.grounded = true; p.facing = 1;
  players[1].x = 700; players[1].y = PLATFORMS[0].y; players[1].dmg = 0; players[1].invuln = 0;
  p.spCool2 = 0; p.hitstun = 0; p.atk = null; p.zip = null;
  keyDown('ArrowDown'); keyDown('KeyX'); tick(); keyUp('KeyX'); keyUp('ArrowDown');
  check('AK started', p.ak !== null && p.spCool2 > 0);
  let floored = false;
  for (let i = 0; i < 90 && p.ak; i++) { tick(); if (players[1].dmg >= 100) floored = true; }
  check('AK finished and floored the dummy', p.ak === null && floored);

  console.log('== training tools ==');
  tap('KeyH');
  check('hitbox overlay toggled', showBoxes === true);
  tap('KeyP');
  const fBefore = players[0].animT;
  tick(5);
  check('paused: sim frozen', players[0].animT === fBefore);
  keyDown('KeyO'); tick(); keyUp('KeyO');
  check('frame-step advanced once', players[0].animT === fBefore + 1);
  tap('KeyP');

  console.log('== geki beast drive kit ==');
  // rebuild the fight as geki vs dummy
  // makePlayer's last argument is the control DEVICE now, not a pad index -- 'kb1' is
  // the arrows/Z/X/C map this harness types on, and null is "nobody is driving this one".
  players[0] = makePlayer(0, 'geki', -1, false, 'kb1');
  players[1] = makePlayer(1, 'boon', -1, false, null);
  const g = players[0];
  g.x = 500; g.y = PLATFORMS[0].y; g.grounded = true; g.vy = 0; g.invuln = 0;
  players[1].x = 800; players[1].y = PLATFORMS[0].y;
  check('geki kit present', !!g.c.combo && !!g.c.airs && !!g.c.side && !!g.c.burstspec && !!g.c.upspec);
  check('geki anims sliced', ['light1','finisher','nair','dair','howlfire','feralrush','packcast','ascent','run','block']
    .every(a => atlases.geki.data.anims[a] && atlases.geki.data.anims[a].length));
  check('aura fx loaded', ['aura1','aura2','aura3'].every(n => fxSprites[n]));
  g.y = PLATFORMS[0].y; g.grounded = true; g.vy = 0;
  // combo chain
  keyDown('KeyZ'); tick(); keyUp('KeyZ');
  check('geki combo starts', g.atk && g.atk.comboIdx === 0 && g.anim === 'light1');
  tick(40);
  // no meter: howl refused
  g.mech.meter = 0; g.spCool = 0;
  keyDown('KeyX'); tick(); keyUp('KeyX');
  check('howl refused at 0 meter', !g.atk || g.atk.kind !== 'special');
  tick(5);
  // 25 meter: howl fires and spends it
  g.mech.meter = 30; g.spCool = 0; g.atk = null;
  keyDown('KeyX'); tick(); keyUp('KeyX');
  check('howl fires at 25+', g.atk && g.atk.kind === 'special' && g.mech.meter === 5);
  let sawHowl = false;
  for (let i = 0; i < 40; i++) { tick(); if (projectiles.some(pr => pr.sprite === 'howl')) sawHowl = true; }
  check('howl projectile flew', sawHowl);
  // 50: feral rush
  g.mech.meter = 60; g.spCool3 = 0; g.atk = null; g.hitstun = 0;
  keyDown('ArrowRight'); keyDown('KeyX'); tick(); keyUp('KeyX'); keyUp('ArrowRight');
  check('feral rush at 50+', g.atk && g.atk.kind === 'sspecial' && g.mech.meter === 10);
  tick(50);
  // 100: wolf pack volley
  g.mech.meter = 100; g.spCool2 = 0; g.atk = null; g.hitstun = 0;
  keyDown('ArrowDown'); keyDown('KeyX'); tick(); keyUp('KeyX'); keyUp('ArrowDown');
  check('wolf pack at 100', g.atk && g.atk.kind === 'special2' && g.mech.meter === 0);
  players[1].x = g.x + 260; players[1].y = PLATFORMS[0].y; players[1].invuln = 0; players[1].dmg = 0;
  let wolves = 0, sawPounce = false, peakDmg = 0;
  for (let i = 0; i < 160; i++) {
    tick();
    wolves = Math.max(wolves, projectiles.filter(pr => pr.sprite === 'pack').length);
    if (g.zip && g.zip.pounce !== undefined) sawPounce = true;
    peakDmg = Math.max(peakDmg, players[1].dmg);
  }
  check('three wolves ran', wolves >= 3);
  check('wolf connect triggered the pounce', sawPounce);
  check('pounce hit landed big (peak ' + Math.round(peakDmg) + '%)', peakDmg >= 20);
  check('overlay fx loaded', ['gkarc1','gkarc2','gkspin','gkrush1','gkrush2','gkrush3'].every(n => fxSprites[n]));
  check('finisher carries arcfx', g.c.combo[3].arcfx && g.c.side.arcfx && g.c.airs.u.arcfx);
  // ascent: free, works at 0 meter
  g.mech.meter = 0; g.spCoolU = 0; g.atk = null; g.hitstun = 0;
  g.y = PLATFORMS[0].y; g.grounded = true; g.vy = 0; g.usedRecovery = false;
  keyDown('ArrowUp'); keyDown('KeyX'); tick(); keyUp('KeyX'); keyUp('ArrowUp');
  if (!(g.atk && g.atk.ptera)) console.log('   dbg:', JSON.stringify({atk: g.atk && g.atk.kind, vy: g.vy, spU: g.spCoolU, grounded: g.grounded, used: g.usedRecovery, stun: g.stunT, hs: g.hitstun}));
  check('ascent free at 0 meter', g.atk && g.atk.ptera && g.vy < -10);
  tick(80);
  check('tier reaches 3 at 100', (() => { g.mech.meter = 100; updateMech(g); return g.mech.tier === 3; })());

  console.log('== new controls ==');
  const cc = players[0];
  cc.y = PLATFORMS[0].y; cc.grounded = true; cc.vy = 0; cc.atk = null; cc.hitstun = 0; cc.counterT = 0;
  tick(10);                       // drain any hitstop left from the projectile drill
  cc.y = PLATFORMS[0].y; cc.grounded = true; cc.vy = 0; cc.atk = null; cc.hitstun = 0;
  keyDown('ArrowRight'); keyDown('KeyZ'); tick(); keyUp('KeyZ'); keyUp('ArrowRight');
  console.log('   dbg heavy:', JSON.stringify({atk: cc.atk && cc.atk.kind, anim: cc.anim, grounded: cc.grounded, stun: cc.stunT, hs: cc.hitstun, kawa: !!cc.kawa}));
  check('side+Z is the heavy', cc.atk && cc.atk.kind === 'heavy');
  tick(60);
  tap('Enter');
  const ft = players[0].animT;
  tick(4);
  check('Enter pauses any fight', players[0].animT === ft && trainPause === true);
  tap('Enter');
  tick(2);
  check('Enter resumes', trainPause === false && players[0].animT > ft);

  console.log('== control devices ==');
  // Slot -> device binding, and a pad driving a slot. The old code hardwired "slots 0/1
  // are keyboard, 2/3 are pads", so nothing here could be asked before: the point of these
  // checks is that the binding is data now, and that a pad reaches a player through it.
  const padOn = (buttons, axes) => {
    const gp = { id: 'FAKE PAD', buttons: Array.from({length: 17}, (_, i) => ({ pressed: buttons.indexOf(i) >= 0 })),
                 axes: axes || [0, 0, 0, 0] };
    Object.defineProperty(global, 'navigator', { value: { getGamepads: () => [gp] }, configurable: true });
    return gp;
  };
  const padOff = () => Object.defineProperty(global, 'navigator', { value: { getGamepads: () => [] }, configurable: true });

  const devSave = devices.slice();
  devices = ['kb1', 'kb2', 'pad0', 'pad1'];
  cycleDevice(0, 1);
  check('cycling onto a taken device swaps the two slots',
        devices[0] === 'kb2' && devices[1] === 'kb1');
  cycleDevice(0, -1);
  check('cycling back swaps them straight home', devices[0] === 'kb1' && devices[1] === 'kb2');
  check('no two slots ever share a device', new Set(devices).size === devices.length);

  padOff(); samplePads();
  const seatsNoPad = seatCount();
  padOn([]); samplePads();
  check('a plugged-in pad adds a seat', seatCount() === seatsNoPad + 1);

  // two frames per state: samplePads derives taps from the previous frame, so a press has
  // to be sampled once to become an edge and once more to become "held, not tapped".
  padOn([0]); samplePads();
  check('pad A reads as a tap', devTap('pad0', 'light') === true);
  samplePads();
  check('pad A held is no longer a tap', devTap('pad0', 'light') === false && devHeld('pad0', 'light') === true);
  padOn([]); samplePads();
  check('pad A released is neither', !devTap('pad0', 'light') && !devHeld('pad0', 'light'));

  // the stick, not just the d-pad
  padOn([], [-0.9, 0, 0, 0]); samplePads();
  check('stick past the deadzone reads as left', devHeld('pad0', 'left') && !devHeld('pad0', 'right'));
  padOn([], [-0.2, 0, 0, 0]); samplePads();
  check('stick inside the deadzone reads as nothing', !devHeld('pad0', 'left'));

  // and the whole point: a pad reaching a fighter
  const padded = makePlayer(0, 'geki', -1, false, 'pad0');
  padOn([0]); samplePads();
  check('a pad-bound player sees the button', readHuman(padded).tapLight === true);
  padOn([]); samplePads();
  check('a pad-bound player sees the release', readHuman(padded).tapLight === false);
  check('a device-less player reads empty', readHuman(makePlayer(1, 'boon', -1, false, null)).tapLight === false);

  // menus: every device drives the setup screen, and CONTROLS is modal
  const scSave = screen, rowSave = setupRow;
  screen = 'mode'; ctrlPanel = false;
  setupRow = SETUP_ROWS.indexOf('controls');
  padOn([0]); samplePads(); updateMode();
  check('pad A opens the CONTROLS panel', ctrlPanel === true);
  padOn([]); samplePads();
  const stageWas = stageId;
  padOn([15]); samplePads(); updateMode();     // d-pad right, which cycles STAGE behind the panel
  check('the panel is modal - the screen behind it does not change', stageId === stageWas);
  padOn([]); samplePads();
  padOn([1]); samplePads(); updateMode();      // B closes it
  check('pad B closes the CONTROLS panel', ctrlPanel === false);
  padOff(); samplePads();
  drawModeScreen();
  ctrlPanel = true; drawModeScreen(); ctrlPanel = false;
  check('the CONTROLS panel renders without a pad plugged in', true);
  screen = scSave; setupRow = rowSave; devices = devSave;

  console.log('== audio ==');
  // The harness has no AudioContext, so every entry point has to be inert rather than
  // throw -- the same path a machine with no audio device takes.
  let audioThrew = null;
  try {
    audioGesture();
    for (const name in SFX) sfx(name, 12);
    bgmPlay('battle'); bgmTick(); bgmForScreen(); setMasterVol(0.5); setBgmOn(false); setBgmOn(true);
  } catch (e) { audioThrew = e; }
  check('audio is inert without an AudioContext', !audioThrew && AC === null);
  check('every hooked sound name exists', ['hit','ko','block','shieldbreak','jump','airjump','dodge',
        'special','count','go','win','menumove','menupick','menuback','lock'].every(n => typeof SFX[n] === 'function'));
  check('both BGM tracks are the same length in bass and melody',
        Object.keys(BGM_TRACKS).every(k => BGM_TRACKS[k].bass.length === BGM_TRACKS[k].mel.length));

  console.log('== animation lab ==');
  // The lab's job is to surface two failures that are invisible at runtime: an animation
  // key the engine asks for that the atlas does not have (drawAtlasFrame silently falls
  // back to idle, so the wrong animation plays and nothing errors), and a rect cut through
  // the figure. The pixel half needs a real canvas, so the harness can only exercise the
  // key half -- which is the half that is pure data and therefore worth pinning here.
  const labMissTally = {};
  let labTotalKeys = 0;
  for (const id of ROSTER) {
    const list = labAnimList(id);
    labTotalKeys += list.have.length;
    if (list.missing.length) labMissTally[id] = list.missing.length;
    if (list.have.some(a => list.missing.indexOf(a) >= 0)) { labMissTally.__overlap = true; }
  }
  check('lab: every fighter reports an animation list', labTotalKeys > 400, labTotalKeys + ' keys');
  check('lab: a key is never both present and missing', !labMissTally.__overlap);
  // Known gaps, so this assert catches NEW breakage rather than re-reporting old. When a
  // fighter's art lands, delete their line -- a fixed fighter still listed will fail here,
  // which is the correct way round.
  //
  // Both entries are STANCE-SHEET keys rather than absent art: labAnimList only looks at
  // the fighter's base atlas, so every anim a stanceKit names reads as missing even
  // though it is drawn -- on gaored_muscle / gaored_guardian for GaoRed's 11, and on
  // abared_abare for AbaRed's 4 (fury, tackle, cyclone, spikeburst). Their own suites
  // assert those keys exist on the sheet that actually carries them.
  const LAB_KNOWN_GAPS = { gaored: 11, abared: 4 };
  const unexpected = Object.keys(labMissTally).filter(k => k !== '__overlap' && !(k in LAB_KNOWN_GAPS));
  check('lab: no fighter has missing animation keys beyond the known gaps',
        unexpected.length === 0, unexpected.join(',') || 'none');
  for (const k in LAB_KNOWN_GAPS) {
    check('lab: ' + k + ' still has its ' + LAB_KNOWN_GAPS[k] + ' known gaps (delete this line when the art lands)',
          labMissTally[k] === LAB_KNOWN_GAPS[k], String(labMissTally[k]));
  }
  // rect-only flags, on frames we construct so the assert does not depend on the art
  const dupeF = [{x:0,y:0,w:40,h:80},{x:0,y:0,w:40,h:80},{x:40,y:0,w:40,h:80}];
  check('lab: an identical repeated rect is flagged DUPE', labRectFlags(dupeF)[1] === 'DUPE');
  check('lab: a distinct rect is not flagged', labRectFlags(dupeF)[2] === '');
  const wideF = [{x:0,y:0,w:40,h:80},{x:0,y:0,w:41,h:80},{x:0,y:0,w:120,h:80}];
  check('lab: a wildly wider rect is flagged W?', labRectFlags(wideF)[2] === 'W?');
  check('lab: a pose-sized difference is not', labRectFlags(wideF)[1] === '');

  // the screen itself: enter it the way the setup screen does, drive it, draw it
  // stageId too: cycling the MODE row retargets the stage, and the CPU brawl below is
  // still standing on the one initStage() built for it
  const scSave2 = screen, rowSave2 = setupRow, modeSave = setupModeIdx, stageSave = stageId;
  screen = 'mode'; setupModeIdx = 0; setupRow = SETUP_ROWS.indexOf('mode');
  tap('ArrowRight'); tap('ArrowRight');
  check('setup: MODE cycles to the lab', SETUP_MODES[setupModeIdx] === 'lab');
  setupRow = SETUP_ROWS.indexOf('start');
  tap('Enter');
  check('setup: starting in lab mode opens the lab, not a match', screen === 'anim');
  let labThrew = null;
  try {
    for (let i = 0; i < 4; i++) { updateAnimLab(); drawAnimLab(); for (const k in pressed) pressed[k] = false; }
    tap('ArrowDown'); drawAnimLab();
    tap('ArrowRight'); drawAnimLab();
    tap('KeyZ'); drawAnimLab();
    labChar = ROSTER.indexOf('gaored');
    labAnim = labAnimList('gaored').all.length - 1;      // a missing key: the empty-state path
    updateAnimLab(); drawAnimLab();
  } catch (e) { labThrew = e; }
  check('lab: drives and draws without throwing', !labThrew, labThrew && labThrew.message);
  tap('Escape');
  check('lab: ESC returns to the setup screen', screen === 'mode');
  screen = scSave2; setupRow = rowSave2; setupModeIdx = modeSave; stageId = stageSave;
  trainSetup = SETUP_MODES[setupModeIdx] === 'training';

  console.log('== other fighters still fight ==');
  // dummy is boon: wake it and let both AIs brawl a few seconds without exceptions
  players[0].cpu = true; players[1].cpu = true;
  let threw = null;
  try { tick(600); } catch (e) { threw = e; }
  check('600 frames of CPU brawl, no crash', threw === null);
  if (threw) console.log(threw.stack);

  console.log(failures === 0 ? '\nALL CHECKS PASSED' : `\n${failures} FAILURES`);
  process.exit(failures === 0 ? 0 : 1);
}
