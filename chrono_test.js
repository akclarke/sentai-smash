// Chrono Access rules, pinned:
//   1. blue at rest, red while overclocked -- for the projectile ART, not just the HUD
//   2. a match opens with the watch already cooling, so he cannot freeze the first second
//   3. training is exempt from (2), because it is a lab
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
  createElement: () => ({ getContext: () => makeCtx(), width: 0, height: 0, style: {} }),
  addEventListener: noop,
};
global.fetch = () => Promise.reject(new Error('no fetch'));
class FakeImage {
  constructor() { this.width = 64; this.height = 64; }
  set src(v) { this._src = v; if (this.onload) setImmediate(() => this.onload()); }
  get src() { return this._src; }
}
global.Image = FakeImage;

const vm = require('vm');
vm.runInThisContext(fs.readFileSync(path.join(__dirname, 'atlases.js'), 'utf8'), { filename: 'atlases.js' });
vm.runInThisContext(fs.readFileSync(path.join(__dirname, 'game.js'), 'utf8'), { filename: 'game.js' });

setImmediate(() => setImmediate(() => {
  const body = fs.readFileSync(__filename, 'utf8');
  vm.runInThisContext(body.slice(body.lastIndexOf('function run()')) + '\nrun();', { filename: 'chrono-body.js' });
}));

function run() {
  let pass = 0, fail = 0;
  const ok = (c, m) => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m); } };

  const timeIdx = ROSTER.indexOf('time');
  if (timeIdx < 0) { console.log('time not in ROSTER'); process.exit(1); }

  function startWith(m) {
    mode = m; fighterCount = 2; humanCount = m === 'training' ? 1 : 2; teamMode = 'off';
    cursors = [timeIdx, 0, 1, 2];
    startFight();
    countdown = 0;
    return players[0];
  }

  console.log('\n== opens on cooldown, not ready ==');
  let p = startWith('vs');
  ok(p.charId === 'time', 'player 1 is Time Red');
  ok(p.mech.cool === CHRONO_START, `starts on cooldown (${p.mech.cool} frames)`);
  ok(p.mech.active === 0, 'not already overclocked');
  ok(mechAction(p) === false, 'SHIELD+C is refused on frame 1');

  // and it does become available once the cooldown burns off
  for (let i = 0; i < CHRONO_START + 5; i++) updateFight();
  ok(p.mech.cool === 0, 'cooldown reaches zero after CHRONO_START frames');
  ok(mechAction(p) === true, 'SHIELD+C works once it has cooled');
  ok(p.mech.active === CHRONO_DUR, 'overclock runs for the full duration');

  console.log('\n== training is exempt ==');
  const t = startWith('training');
  ok(t.mech.cool === 0, 'training starts ready (' + t.mech.cool + ')');
  ok(mechAction(t) === true, 'SHIELD+C works immediately in training');

  console.log('\n== blue at rest, red while overclocked ==');
  p = startWith('vs');
  p.mech.cool = 0; p.mech.active = 0;
  const cold = ['volshot', 'vector', 'arrow'].map(n => resolveFx(p, n));
  ok(JSON.stringify(cold) === JSON.stringify(['volblue', 'vecblue', 'arrblue']),
     'at rest resolves to the blue art: ' + cold.join(', '));
  p.mech.active = CHRONO_DUR;
  const hot = ['volshot', 'vector', 'arrow'].map(n => resolveFx(p, n));
  ok(JSON.stringify(hot) === JSON.stringify(['volshot', 'vector', 'arrow']),
     'overclocked resolves to the red art: ' + hot.join(', '));
  ok(fxGlow(p) === CHRONO_HOT, 'effect glow runs hot while overclocked');
  p.mech.active = 0;
  ok(fxGlow(p) === p.pal.fx, 'effect glow returns to his blue at rest');

  console.log('\n== the art really is those colours ==');
  ok(typeof CHRONO_HOT === 'string' && /^#[0-9a-f]{6}$/i.test(CHRONO_HOT), 'CHRONO_HOT is a colour');
  for (const n of ['volblue', 'vecblue', 'arrblue', 'volshot', 'vector', 'arrow']) {
    ok(FX_NAMES.indexOf(n) >= 0, `${n} is a registered FX sprite`);
  }

  console.log('\n' + (fail ? 'FAILED ' + fail + ' / ' + (pass + fail) : 'ALL ' + pass + ' CHECKS PASSED'));
  process.exit(fail ? 1 : 0);
}
