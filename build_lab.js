'use strict';
// Builds SENTAI-LAB.html -- a single-file roster analyser -- out of game.js + lab.html.
//
//   node build_lab.js
//
// Same idea as build.py: the source of truth is game.js, the shipped thing is one HTML
// file with everything baked in, and you never edit the output by hand. It uses the same
// browser-stub trick as roster_test.js, minus atlases.js -- nothing referenced at load
// time needs the sheets, so this takes about a second.
//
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
global.atlases = {};   // game.js only reads these inside draw calls we never make

const dir = __dirname;
vm.runInThisContext(fs.readFileSync(path.join(dir, 'game.js'), 'utf8'), { filename: 'game.js' });

// ---- shape the export -------------------------------------------------------
// A move is anything carrying frame data. `st/ac/rc` is startup / active / recovery, so
// presence of `ac` or `dmg` is the honest test for "this is a hitbox", not a name
// whitelist -- kits invent their own key names per fighter (souls, gears, convoy...).
const MOVE_KEYS = ['st', 'ac', 'rc', 'dmg', 'base', 'scale', 'ang', 'cool', 'lunge', 'rehit'];
function asMove(name, o) {
  if (!o || typeof o !== 'object') return null;
  if (o.ac === undefined && o.dmg === undefined) return null;
  const m = { key: name };
  for (const k of MOVE_KEYS) if (typeof o[k] === 'number') m[k] = o[k];
  if (o.name) m.label = o.name;
  if (o.proj) m.projectile = true;
  if (o.melee) m.melee = true;
  if (o.around) m.around = true;
  return m;
}

// Walk a fighter's kit two levels deep. Depth 2 catches airs.n/f/b/u/d and the per-soul
// g/a variants without dragging in palettes or the flat stat fields.
function movesOf(c) {
  const out = [];
  for (const [k, v] of Object.entries(c)) {
    if (v === null || typeof v !== 'object') continue;
    if (k === 'pal' || k === 'alt') continue;
    const direct = asMove(k, v);
    if (direct) { out.push(direct); continue; }
    const kids = Array.isArray(v) ? v.map((x, i) => [x.id || String(i), x]) : Object.entries(v);
    for (const [k2, v2] of kids) {
      if (!v2 || typeof v2 !== 'object') continue;
      const m = asMove(k + '.' + k2, v2);
      if (m) { out.push(m); continue; }
      for (const [k3, v3] of Object.entries(v2)) {
        const m3 = asMove(k + '.' + k2 + '.' + k3, v3);
        if (m3) out.push(m3);
      }
    }
  }
  return out;
}

const fighters = ROSTER.map(id => {
  const c = CHARS[id];
  const s = (typeof SERIES !== 'undefined' && SERIES[id]) || null;
  return {
    id,
    name: c.name,
    title: c.title || '',
    mechanic: c.mech || '',
    series: s ? s[0] : '',
    year: s ? s[1] : 0,
    speed: c.speed,
    jump: c.jump,
    weight: c.weight,
    airJumps: c.airjumps === undefined ? 1 : c.airjumps,
    colour: (c.pal && c.pal.main) || '#888888',
    moves: movesOf(c)
  };
});

const data = {
  generated: new Date().toISOString(),
  source: 'game.js',
  fighters
};

// ---- bake it into the page --------------------------------------------------
const TOKEN = '/*__ROSTER_DATA__*/ null';
const template = fs.readFileSync(path.join(dir, 'lab.html'), 'utf8');
if (!template.includes(TOKEN)) {
  console.error('lab.html no longer contains the "' + TOKEN + '" placeholder. Put it back.');
  process.exit(1);
}
// JSON.stringify can emit "</script>" inside a string and end the tag early; and U+2028/9
// are literal newlines to a JS parser. Both are one-liners to get wrong and impossible to
// debug from the rendered page.
const json = JSON.stringify(data)
  .replace(/<\//g, '<\\/')
  .replace(/\u2028/g, '\\u2028')
  .replace(/\u2029/g, '\\u2029');

const out = template.replace(TOKEN, json);
fs.writeFileSync(path.join(dir, 'SENTAI-LAB.html'), out);

const moves = fighters.reduce((n, f) => n + f.moves.length, 0);
console.log('SENTAI-LAB.html  ' + (out.length / 1024).toFixed(0) + 'kb  ' +
            fighters.length + ' fighters, ' + moves + ' moves with frame data');
