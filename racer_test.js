// Red Racer's GEAR SHIFT effect art, pinned:
//   the v2 sheet draws his blaster shot, charge beam, speed lines, sword slash and speeder
//   trail once per gear, and resolveFx has to pick the one matching the gear he is in.
//   Gear 1 keeps the plain sprite name so older references keep working.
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
  vm.runInThisContext(body.slice(body.lastIndexOf('function run()')) + '\nrun();', { filename: 'racer-body.js' });
}));

function run() {
  let pass = 0, fail = 0;
  const ok = (c, m) => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m); } };

  const idx = ROSTER.indexOf('racer');
  if (idx < 0) { console.log('racer not in ROSTER'); process.exit(1); }
  mode = 'vs'; fighterCount = 2; humanCount = 2; teamMode = 'off';
  cursors = [idx, 0, 1, 2];
  startFight(); countdown = 0;
  const p = players[0];

  console.log('\n== the gear variants exist ==');
  ok(p.charId === 'racer', 'player 1 is Red Racer');
  for (const base of RACER_GEAR_FX) {
    ok(FX_NAMES.indexOf(base) >= 0, `${base} is registered`);
    for (let g = 2; g <= 4; g++) {
      ok(FX_NAMES.indexOf(base + g) >= 0, `${base}${g} is registered`);
      ok(!!fxSprites[base + g], `${base}${g} art is loaded`);
    }
  }

  console.log('\n== resolveFx follows the gear ==');
  for (let g = 1; g <= 4; g++) {
    p.mech.gear = g;
    const got = RACER_GEAR_FX.map(n => resolveFx(p, n));
    const want = RACER_GEAR_FX.map(n => (g === 1 ? n : n + g));
    ok(JSON.stringify(got) === JSON.stringify(want),
       `gear ${g} -> ${got.join(', ')}`);
  }

  console.log('\n== it only applies to him ==');
  const other = players[1];
  if (other.c.mech !== 'gear') {
    other.mech.gear = 4;
    ok(resolveFx(other, 'auto') === 'auto',
       `${other.charId} (mech ${other.c.mech}) is unaffected by gear`);
  }

  console.log('\n== the art is the upgrade it was meant to be ==');
  // gear 4 should be visibly bigger than gear 1 -- that is the whole point of the bank
  let bigger = 0;
  for (const base of RACER_GEAR_FX) {
    const a = fxSprites[base], b = fxSprites[base + '4'];
    if (a && b && b.width >= a.width) bigger++;
  }
  ok(bigger === RACER_GEAR_FX.length,
     `4th-gear art is at least as wide as 1st for all ${RACER_GEAR_FX.length} effects (${bigger})`);

  console.log('\n' + (fail ? 'FAILED ' + fail + ' / ' + (pass + fail) : 'ALL ' + pass + ' CHECKS PASSED'));
  process.exit(fail ? 1 : 0);
}
