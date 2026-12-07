// Headless test for the JUMPSQUAT window and the two down-input guards.
//
// UP is both "jump" and the up direction. Before the squat existed the jump resolved on
// the tap frame, p.grounded was already false when the attack block ran, and the grounded
// branch of every up-special was dead code. Ryusoul is the probe: his PTERA WING SLASH
// sets vy -14.5 and leaves usedRecovery alone from the ground, vy -13.5 and burns the
// recovery from the air -- so the launch speed alone says which branch actually ran.
'use strict';
const fs = require('fs');
const path = require('path');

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
      return noop;
    },
    set(t, k, v) { t[k] = v; return true; },
  });
}
const listeners = {};
global.window = global;
global.addEventListener = (ev, fn) => { (listeners[ev] = listeners[ev] || []).push(fn); };
global.removeEventListener = noop;
global.requestAnimationFrame = noop;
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

const vm = require('vm');
const dir = __dirname;
vm.runInThisContext(fs.readFileSync(path.join(dir, 'atlases.js'), 'utf8'), { filename: 'atlases.js' });
vm.runInThisContext(fs.readFileSync(path.join(dir, 'game.js'), 'utf8'), { filename: 'game.js' });
global.__stubs = { listeners };

setImmediate(() => setImmediate(() => {
  const body = fs.readFileSync(__filename, 'utf8');
  const start = body.lastIndexOf('function run()');
  vm.runInThisContext(body.slice(start) + '\nrun();', { filename: 'jumpsquat-body.js' });
}));

function run() {
  const noop = () => {};
  const listeners = global.__stubs.listeners;
  const keyDown = (code) => { for (const fn of listeners.keydown || []) fn({ code, preventDefault: noop }); };
  const keyUp = (code) => { for (const fn of listeners.keyup || []) fn({ code }); };
  const tick = (n = 1) => {
    for (let i = 0; i < n; i++) {
      if (screen === 'mode') updateMode();
      else if (screen === 'select') updateSelect();
      else if (screen === 'fight') updateFight();
      for (const k in pressed) pressed[k] = false;
    }
  };
  const tap = (code) => { keyDown(code); tick(); keyUp(code); };
  let failures = 0;
  const check = (name, cond, extra) => {
    if (cond) console.log('  ok  ' + name);
    else { console.log('  FAIL ' + name + (extra ? '  -- ' + extra : '')); failures++; }
  };

  // ---- boot straight into training on the lab, P1 = ryusoul ----
  tap('ArrowRight');                                        // MODE -> training
  while (SETUP_ROWS[setupRow] !== 'start') tap('ArrowDown');
  tap('Enter');
  tap('KeyZ'); tap('KeyZ');                                 // lock P1 + dummy
  tap('Enter');
  tick(60);                                                 // countdown out
  const p = players[0];
  check('P1 is ryusoul, grounded, countdown done',
        p.charId === 'ryusoul' && p.grounded && countdown === 0);
  check('JUMPSQUAT is 3 frames', JUMPSQUAT === 3);
  // PTERA WING SLASH launches at -14.5 from the ground and -13.5 from the air; one frame of
  // gravity lands on top of that before we get to read it back.
  const GROUND_VY = -14.5 + CFG.gravity, AIR_VY = -13.5 + CFG.gravity;
  const near = (a, b) => Math.abs(a - b) < 1e-9;

  // reset to a clean grounded, cooldown-free state between cases
  const reset = () => {
    keyUp('ArrowUp'); keyUp('ArrowDown'); keyUp('KeyX'); keyUp('KeyZ');
    p.atk = null; p.vy = 0; p.vx = 0; p.jumpSquat = 0;
    p.spCoolU = 0; p.spCool = 0; p.usedRecovery = false; p.jumps = p.c.airjumps;
    p.y = PLATFORMS[0].y; p.grounded = true; p.hitstun = 0;
  };

  console.log('\n== JUMPSQUAT: the up-special window ==');

  // 1. UP and X on the same frame -- the frame-perfect case that used to give the AIR move
  reset();
  keyDown('ArrowUp'); keyDown('KeyX'); tick(); keyUp('ArrowUp'); keyUp('KeyX');
  // the frame's gravity has already been added by the time we look, hence GROUND_VY
  check('same-frame up+X = GROUNDED ptera (vy -14.5, recovery intact)',
        p.atk && p.atk.ptera === true && near(p.vy, GROUND_VY) && p.usedRecovery === false,
        `vy=${p.vy} want=${GROUND_VY} usedRecovery=${p.usedRecovery} atk=${p.atk && p.atk.def.name}`);

  // 2. X arriving late, still inside the squat
  for (const delay of [1, 2]) {
    reset();
    keyDown('ArrowUp'); tick(delay);
    keyDown('KeyX'); tick(); keyUp('ArrowUp'); keyUp('KeyX');
    check(`up then X ${delay} frame(s) later = still GROUNDED ptera`,
          p.atk && near(p.vy, GROUND_VY) && p.usedRecovery === false,
          `vy=${p.vy} usedRecovery=${p.usedRecovery}`);
  }

  // 3. X after the squat has released -- correctly the AIR version, recovery spent
  reset();
  keyDown('ArrowUp'); tick(4);
  check('up alone leaves the ground after the squat', !p.grounded && p.vy < 0);
  keyDown('KeyX'); tick(); keyUp('ArrowUp'); keyUp('KeyX');
  check('up then X after the squat = AIR ptera (vy -13.5, recovery spent)',
        p.atk && near(p.vy, AIR_VY) && p.usedRecovery === true,
        `vy=${p.vy} usedRecovery=${p.usedRecovery}`);

  console.log('\n== JUMPSQUAT: a plain jump still jumps ==');

  // 4. the squat must not eat an ordinary jump, and must not stall it by more than 3 frames
  reset();
  keyDown('ArrowUp');
  tick(); check('frame 1 of the squat: still on the floor', p.grounded && p.jumpSquat === 2);
  tick(); check('frame 2 of the squat: still on the floor', p.grounded && p.jumpSquat === 1);
  tick(); check('frame 3: airborne, at full jump speed',
                !p.grounded && p.vy < 0 && p.jumpSquat === 0, `vy=${p.vy}`);
  keyUp('ArrowUp');

  // 5. an air jump is untouched by any of this -- it fires on the tap frame, no squat
  const jumpsBefore = p.jumps;
  keyDown('ArrowUp'); tick(); keyUp('ArrowUp');
  check('double jump is still instant (no squat in the air)',
        p.jumps === jumpsBefore - 1 && p.jumpSquat === 0 && !p.grounded,
        `jumps ${jumpsBefore}->${p.jumps} squat=${p.jumpSquat}`);

  // 6. a fizzled special (on cooldown) must NOT swallow the jump
  reset();
  p.spCoolU = 60;                                           // ptera unavailable
  keyDown('ArrowUp'); keyDown('KeyX'); tick(); keyUp('KeyX');
  tick(3); keyUp('ArrowUp');
  check('up+X on cooldown still produces the jump (input not eaten)',
        !p.grounded && p.vy < 0, `grounded=${p.grounded} vy=${p.vy}`);

  console.log('\n== up+Z reaches the up-tilt ==');

  // 7. same story for the melee button, on a fighter whose sheet draws an up-tilt
  // an up-tilt lives straight on the character, so swap P1 onto one that draws one --
  // the same live re-point the Avataro Change already does.
  const utId = ROSTER.find(id => CHARS[id] && CHARS[id].uptilt);
  if (!utId) { console.log('  --  no fighter in the roster defines an uptilt; skipped'); }
  else {
    reset();
    p.charId = utId; p.c = CHARS[utId]; p.atk = null; p.jumpSquat = 0;
    p.y = PLATFORMS[0].y; p.grounded = true;
    keyDown('ArrowUp'); keyDown('KeyZ'); tick(); keyUp('ArrowUp'); keyUp('KeyZ');
    check(`${utId}: same-frame up+Z = the up-tilt, not an aerial`,
          p.atk && p.atk.def === zKit(p).uptilt && p.grounded,
          `atk=${p.atk && (p.atk.def.anim || p.atk.def.name)} grounded=${p.grounded}`);
    p.charId = 'ryusoul'; p.c = CHARS['ryusoul']; p.atk = null;
  }

  console.log('\n== down-input guards ==');

  // 8. fast fall must not fire during an attack: holding down for a down-air used to snap
  //    the fall speed to 18 and dive the fighter straight past whatever it was aimed at
  reset();
  p.grounded = false; p.y = PLATFORMS[0].y - 300; p.vy = 12;
  p.atk = null;
  keyDown('ArrowDown'); tick(3);           // needs a frame or two to climb past maxFall
  check('holding down with no attack out DOES fast fall', p.vy > CFG.maxFall, `vy=${p.vy}`);
  p.vy = 12; p.y = PLATFORMS[0].y - 300;
  keyDown('KeyZ'); tick(); keyUp('KeyZ');                   // down-air
  check('a down-air is running', !!p.atk);
  const vyDuringAir = [];
  for (let i = 0; i < 6; i++) { p.y = PLATFORMS[0].y - 300; tick(); vyDuringAir.push(p.vy); }
  check('down during the attack does NOT fast fall',
        vyDuringAir.every(v => v <= CFG.maxFall), `vy=${vyDuringAir.join(',')}`);
  keyUp('ArrowDown');

  // 9. an attack must not drop the fighter through a soft platform mid-move
  reset();
  const soft = { x: 300, y: PLATFORMS[0].y - 200, w: 300, solid: false };
  PLATFORMS.push(soft);
  const landOn = (withAttack) => {
    p.atk = null; p.grounded = false; p.hitstun = 0; p.shielding = false;
    if (withAttack) startAttack(p, 'light', zKit(p).airs.d);   // a real down-air, not a stub
    // start just above the soft top and moving fast enough to cross it inside one frame
    p.x = soft.x + 100; p.y = soft.y - 3; p.vy = 8;
    keyDown('ArrowDown'); tick(); keyUp('ArrowDown');
    return p.grounded;
  };
  check('down with no attack still drops through a soft platform', landOn(false) === false);
  check('down during an attack LANDS on the soft platform instead', landOn(true) === true);
  PLATFORMS.pop();

  console.log('\n== nothing else broke ==');
  reset();
  players[0].cpu = true; players[1].cpu = true;
  let threw = null;
  try { tick(900); } catch (e) { threw = e; }
  check('900 frames of CPU brawl, no crash', threw === null);
  if (threw) console.log(threw.stack);

  console.log(failures === 0 ? '\nALL CHECKS PASSED' : `\n${failures} FAILURES`);
  process.exit(failures === 0 ? 0 : 1);
}
