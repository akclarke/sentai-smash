// Headless HUD preview: loads the real game.js, drives drawHUD() through a recording
// canvas, and dumps every primitive as JSON so it can be rendered (and overlap-checked)
// outside the browser. Usage: node hud_preview.js <ryusoul,geki,...> <style> <out.json>
'use strict';
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const ops = [];
const noop = () => {};
function makeCtx(recording) {
  const state = { fillStyle: '#000', strokeStyle: '#000', lineWidth: 1, font: '10px sans-serif',
                  textAlign: 'left', globalAlpha: 1, canvas: {}, _path: [] };
  const handler = {
    get(t, k) {
      if (!recording) {
        if (k === 'createLinearGradient' || k === 'createRadialGradient') return () => ({ addColorStop: noop });
        if (k === 'measureText') return () => ({ width: 10 });
        if (k === 'getImageData') return (x, y, w, h) => ({ data: new Uint8ClampedArray(w * h * 4), width: w, height: h });
        if (k in t) return t[k];
        return noop;
      }
      switch (k) {
        case 'createLinearGradient': case 'createRadialGradient': return () => ({ addColorStop: noop });
        case 'measureText': return (s) => ({ width: s.length * 6 });
        case 'getImageData': return (x, y, w, h) => ({ data: new Uint8ClampedArray(w * h * 4), width: w, height: h });
        case 'fillRect': return (x, y, w, h) =>
          ops.push({ op: 'rect', x, y, w, h, fill: t.fillStyle, a: t.globalAlpha });
        case 'strokeRect': return (x, y, w, h) =>
          ops.push({ op: 'srect', x, y, w, h, stroke: t.strokeStyle, lw: t.lineWidth, a: t.globalAlpha });
        case 'fillText': return (s, x, y) =>
          ops.push({ op: 'text', s: String(s), x, y, fill: t.fillStyle, font: t.font, align: t.textAlign, a: t.globalAlpha });
        // the 9-arg form is a source rect followed by the destination rect, and the
        // select screen blits idle frames out of an atlas that way -- recording the
        // first four arguments put every tile sprite at its source coordinates
        case 'drawImage': return (img, a1, a2, a3, a4, a5, a6, a7, a8) => {
          const d = a5 === undefined ? { x: a1, y: a2, w: a3, h: a4 }
                                     : { x: a5, y: a6, w: a7, h: a8 };
          if (d.w === undefined) { d.w = img && img.width; d.h = img && img.height; }
          ops.push({ op: 'img', src: img && img.__name, x: d.x, y: d.y, w: d.w, h: d.h, a: t.globalAlpha });
        };
        case 'beginPath': return () => { t._path = []; };
        case 'moveTo': return (x, y) => t._path.push(['m', x, y]);
        case 'lineTo': return (x, y) => t._path.push(['l', x, y]);
        case 'arc': return (x, y, r) => t._path.push(['a', x, y, r]);
        case 'stroke': return () => ops.push({ op: 'path', pts: t._path.slice(), stroke: t.strokeStyle, lw: t.lineWidth, a: t.globalAlpha });
        case 'fill': return () => ops.push({ op: 'pathfill', pts: t._path.slice(), fill: t.fillStyle, a: t.globalAlpha });
        case 'save': case 'restore': case 'clip': case 'closePath': case 'translate':
        case 'scale': case 'rotate': case 'setTransform': case 'putImageData': return noop;
        default:
          if (k in t) return t[k];
          return noop;
      }
    },
    set(t, k, v) { t[k] = v; return true; },
  };
  return new Proxy(state, handler);
}

let recording = false;
const realCtx = makeCtx(false);
const recCtxHolder = {};

global.window = global;
global.addEventListener = noop;
global.removeEventListener = noop;
global.requestAnimationFrame = noop;
global.localStorage = { getItem: () => null, setItem: noop };
Object.defineProperty(global, 'navigator', { value: { getGamepads: () => [] }, configurable: true });
const mainCtx = makeCtx(true);
global.document = {
  getElementById: () => ({ getContext: () => mainCtx, width: 1280, height: 720, style: {} }),
  createElement: () => ({ getContext: () => makeCtx(false), width: 0, height: 0, style: {} }),
  addEventListener: noop,
};
global.fetch = () => Promise.reject(new Error('no fetch'));

// Real pixel sizes for the fx sprites, so the icon letterboxing math is exercised for
// real rather than against a square stub.
const fxDims = JSON.parse(fs.readFileSync(path.join(__dirname, 'fx_dims.json'), 'utf8'));
class FakeImage {
  constructor() { this.width = 64; this.height = 64; }
  set src(v) {
    this._src = v;
    const m = /assets\/fx\/([\w-]+)\.png/.exec(v || '');
    if (m) { this.__name = m[1]; if (fxDims[m[1]]) { this.width = fxDims[m[1]][0]; this.height = fxDims[m[1]][1]; } }
    if (this.onload) setImmediate(() => this.onload());
  }
  get src() { return this._src; }
}
global.Image = FakeImage;

const dir = __dirname;
// The select screen draws idle frames out of the atlases, so that target needs the
// generated blob loaded first. The HUD targets do not, and it is 14 MB to parse.
if (['select', 'results'].indexOf(process.env.HUD_TARGET) >= 0 && fs.existsSync(path.join(dir, 'atlases.js')))
  vm.runInThisContext(fs.readFileSync(path.join(dir, 'atlases.js'), 'utf8'), { filename: 'atlases.js' });
vm.runInThisContext(fs.readFileSync(path.join(dir, 'game.js'), 'utf8'), { filename: 'game.js' });

// name the fx images the embedded path never touches (we load from assets/, no atlases.js)
setImmediate(() => setImmediate(() => {
  const picks = (process.argv[2] || 'ryusoul,geki,boon,racer').split(',');
  const style = process.argv[3] || 'zones';
  const out = process.argv[4] || '/tmp/hud_ops.json';
  const target = process.env.HUD_TARGET || 'hud';

  // The results screen needs a finished match behind it. Play one out headlessly rather
  // than hand-building a winScreen, so what renders is a real snapshot with real stats.
  // HUD_TEAMS=2v2|3v1 exercises the team podium and the team-coloured table spines.
  if (target === 'results') {
    teamMode = process.env.HUD_TEAMS || 'off';
    friendlyFire = process.env.HUD_FF === '1';
    fighterCount = teamMode === 'off' ? Math.min(4, picks.length) : 4;
    humanCount = Math.min(2, fighterCount);
    mode = 'vs';
    cursors = [0, 1, 2, 3].map((_, i) => Math.max(0, ROSTER.indexOf(picks[i % picks.length])));
    locked = [true, true, true, true];
    skinSel = [-1, 0, -1, 1];
    startFight();
    players.forEach(p => { p.cpu = true; });
    let f = 0;
    while (winner === -1 && f < 40000) { updateFight(); f++; }
    if (winner === -1) { console.error('no winner after ' + f + ' frames'); process.exit(1); }
    winScreen.t = 200;                       // past the fade-in, so the panel is settled
    ops.length = 0;
    drawResultsScreen();
    fs.writeFileSync(out, JSON.stringify({ W, H, style, picks, ops }, null, 0));
    console.log('recorded ' + ops.length + ' ops for the results screen [' +
                teamMode + (friendlyFire ? '+FF' : '') + '] after ' + f + ' frames');
    process.exit(0);
  }

  // The character select never starts a fight, so it gets its own short path: put one
  // slot locked and one still picking, and give two slots an alternate colour, so the
  // ring, the corner tag and the swatch outline are all exercised in the one frame.
  if (target === 'select') {
    fighterCount = Math.max(2, Math.min(4, picks.length));
    humanCount = Math.min(2, fighterCount);
    mode = humanCount > 1 ? 'vs' : '1p';
    cursors = [0, 1, 2, 3].map((_, i) => Math.max(0, ROSTER.indexOf(picks[i % picks.length])));
    skinSel = [-1, 0, -1, 1];
    // HUD_SELECT=ready lights the ready box and puts a corner tag on every tile
    const ready = process.env.HUD_SELECT === 'ready';
    locked = ready ? [true, true, true, true] : [true, false, false, false];
    pickIdx = ready ? fighterCount : 1;
    screen = 'select'; showMoves = false;
    ops.length = 0;
    drawSelectScreen();
    fs.writeFileSync(out, JSON.stringify({ W, H, style, picks, ops }, null, 0));
    console.log('recorded ' + ops.length + ' ops for the select screen [' + picks.join(',') + ']');
    process.exit(0);
  }

  fighterCount = picks.length;
  humanCount = Math.min(2, picks.length);
  mode = picks.length === 2 ? 'vs' : 'vs';
  cursors = picks.map(id => ROSTER.indexOf(id));
  stageId = 'arena';
  startFight();

  // put every panel in a different, interesting state so nothing is measured empty
  const states = [
    { dmg: 0,   stocks: 3, shieldHP: CFG.shieldMax },
    { dmg: 87,  stocks: 2, shieldHP: CFG.shieldMax * 0.55 },
    { dmg: 154, stocks: 1, shieldHP: CFG.shieldMax * 0.2 },
    { dmg: 42,  stocks: 3, shieldHP: CFG.shieldMax * 0.8 },
  ];
  players.forEach((p, i) => {
    Object.assign(p, states[i % states.length]);
    p.skin = i % 2 === 0 ? -1 : 0;
    p.spCool = 0; p.spCool2 = Math.round((p.c.special2.cool || 60) * 0.6);
    p.spCool3 = 0; p.spCoolS = 20; p.spCoolU = 0;
    p.mech.meter = [0, 62, 100, 30][i % 4];
    p.mech.gear = (i % 4) + 1;
    p.mech.stocks = i % 4;
    p.mech.soulIdx = i % (p.c.souls ? p.c.souls.length : 1);
    p.mech.next = i % GARAGE.length;
    p.mech.cool = i === 1 ? 120 : 0;
    p.mech.prey = i === 2 && players.length > 1 ? (i + 1) % players.length : -1;
  });

  setHudStyle(style);
  ops.length = 0;
  if (process.env.HUD_TARGET === 'controls') {
    // A fake pad on port 0 with a few buttons down and the sticks off-centre, so the live
    // readout draws something -- an empty panel would not show whether the pips fit.
    const gp = { id: 'Xbox Wireless Controller (STANDARD GAMEPAD)',
                 buttons: Array.from({ length: 17 }, (_, i) => ({ pressed: i === 0 || i === 5 || i === 14 })),
                 axes: [-0.72, 0.31, 0.05, -0.9] };
    Object.defineProperty(global, 'navigator', { value: { getGamepads: () => [gp, null, null, null] }, configurable: true });
    samplePads();
    screen = 'mode'; setupRow = SETUP_ROWS.indexOf('controls'); ctrlPanel = true; ctrlRow = 2;
    drawModeScreen();
  }
  else if (process.env.HUD_TARGET === 'select') {
    screen = 'select';
    fighterCount = 4; humanCount = 2; mode = 'vs';
    cursors = [0, 7, 14, 3]; skinSel = [-1, 1, -1, -1];
    locked = [true, false, false, false]; pickIdx = 1;
    drawSelectScreen();
  }
  else if (process.env.HUD_TARGET === 'mode') { screen = 'mode'; setupRow = 4; drawModeScreen(); }
  else drawHUD();
  fs.writeFileSync(out, JSON.stringify({ W, H, style, picks, ops }, null, 0));
  console.log('recorded ' + ops.length + ' ops for ' + picks.join(',') + ' [' + style + ']');
  process.exit(0);
}));
