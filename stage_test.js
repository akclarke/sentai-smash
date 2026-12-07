// Headless stage test: loads the game with stubbed browser APIs, then runs each of the
// three SUPER SENTAI WORLD stages through long simulations to check
//   1. geometry -- fighters come to rest ON the platforms, not through them
//   2. hazards ON  -- every hazard state machine actually reaches ACTIVE and deals damage
//   3. hazards OFF -- zero damage ticks over a 10,000-frame cycle (the spec's check)
//   4. the walls    -- TRAINING LAB holds fighters inside the cage
//   5. rendering    -- drawFightScreen() runs clean on every stage in every hazard state
'use strict';
const fs = require('fs');
const path = require('path');

// ---------- browser stubs (same shape as smoke_test.js) ----------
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

setImmediate(() => setImmediate(() => {
  const body = fs.readFileSync(__filename, 'utf8');
  const start = body.lastIndexOf('function run()');
  vm.runInThisContext(body.slice(start) + '\nrun();', { filename: 'stage-body.js' });
}));

function run() {
  // Hazard timers are all Math.random(), so an unseeded run gives a different pacing number
  // every time -- Command Base measured 14% one run and 37% the next, which would make the
  // budget check flaky rather than informative. Pin the stream to a small LCG so the numbers
  // below mean the same thing on every run and a regression is a real regression.
  let _seed = 0x2545F491;
  Math.random = () => {
    _seed = (_seed * 1664525 + 1013904223) >>> 0;
    return _seed / 4294967296;
  };
  let pass = 0, fail = 0;
  const ok = (cond, msg) => { if (cond) { pass++; console.log('  ok   ' + msg); }
                              else { fail++; console.log('  FAIL ' + msg); } };

  // Two modes of fighter:
  //   'cpu'  -- real CPU players. They move, jump between platforms, get launched and
  //            wander into hazards, so the stage is exercised the way it is in a match.
  //            This is the default; idle fighters were flattering the hazard numbers and
  //            never touched platform-to-platform traversal at all.
  //   'idle' -- human slots with nobody at the keys, so they fall once and stay put.
  //            Used only where a fighter has to hold still to be measured (resting
  //            geometry, and the wall tests that set velocities by hand).
  function begin(id, hazards, kind) {
    stageId = id;
    hazardsEnabled = hazards;
    teamMode = 'off'; fighterCount = 2; cursors = [0, 1, 2, 0];
    if (kind === 'idle') { mode = 'vs'; humanCount = 2; }
    else { mode = 'watch'; humanCount = 0; }
    startFight();
    countdown = 0;                                   // skip the drop-in freeze
    for (const p of players) p.invuln = 0;
  }
  // Tick, keeping the fighters alive so the sim can run the full window.
  //
  // Damage is counted at applyHit with a null attacker -- that is the stage's own
  // signature. With CPU players swinging at each other a raw p.dmg delta would be mostly
  // fighter damage, which is not what any of this is measuring.
  function sim(frames, opts) {
    opts = opts || {};
    let dealt = 0;
    const seen = {};
    const realApplyHit = globalThis.applyHit;
    const byDmg = {};
    globalThis.applyHit = function (victim, attacker, def) {
      if (attacker == null && def) {
        dealt += def.dmg;
        byDmg[def.dmg] = (byDmg[def.dmg] || 0) + def.dmg;   // per-hazard, keyed by its damage
      }
      return realApplyHit.apply(this, arguments);
    };
    try {
    for (let i = 0; i < frames; i++) {
      updateFight();
      // keep them pinned alive and near-zero damage so nothing gets launched off-screen
      for (const p of players) {
        p.dmg = 0; p.stocks = 3;
        if (p.respawnT > 0) { p.respawnT = 0; respawn(p); p.invuln = 0; }
      }
      const st = stageState;
      if (st.barrel && st.barrel.active) seen.barrel = true;
      if (st.laser && st.laser.state === 2) seen.laser = true;
      if (st.panels && st.panels.some(pn => pn.state === 2)) seen.panel = true;
      if (st.alarm && st.alarm.state === 2) seen.alarm = true;
      if (st.debris && st.debris.length) seen.debris = true;
      if (st.rift && st.rift.state === 2) seen.rift = true;
      if (st.siren > 0) seen.siren = true;
      if (st.targets && st.targets.some(t => t.state === 2)) seen.target = true;
      if (st.grid && st.grid.state === 2) seen.grid = true;
      if (st.dummies && st.dummies.length) seen.dummy = true;
      if (st.jet && st.jet.state === 2) seen.jet = true;
      if (st.wind && st.wind.state === 2) seen.wind = true;
      if (st.cable && st.cable.state === 2) seen.cable = true;
      if (st.surge && st.surge.state === 2) seen.surge = true;
      if (st.fall && st.fall.state === 2) seen.fall = true;
      if (st.vents && st.vents.some(v => v.state === 2)) seen.vent = true;
      if (opts.draw && i % 250 === 0) drawFightScreen();
    }
    } finally { globalThis.applyHit = realApplyHit; }
    return { dealt, seen, byDmg };
  }
  // Which hazard is doing the damage. Each hazard on a stage has a distinct per-hit damage
  // value, so bucketing by it attributes the total without threading a label through
  // applyHit. Keeps a pressure regression diagnosable instead of just visible.
  const HAZARD_BY_DMG = {
    command_base: { 12: 'barrel', 14: 'laser', 2: 'floor panel' },
    final_frontier: { 8: 'debris', 5: 'rift' },
    training_lab: { 10: 'target', 9: 'laser grid', 15: 'dummy' },
    sky_carrier: { 13: 'jet', 6: 'cable' },
    magma_core: { 16: 'surge', 11: 'ember', 3: 'vent', 4: 'lava' },
  };
  function attribute(id, byDmg, total) {
    const names = HAZARD_BY_DMG[id] || {};
    return Object.keys(byDmg).sort((a, b) => byDmg[b] - byDmg[a])
      .map(k => `${names[k] || 'dmg' + k} ${(byDmg[k] / total * 100).toFixed(0)}%`).join(', ');
  }

  const NEW = ['command_base', 'final_frontier', 'training_lab', 'sky_carrier', 'magma_core'];

  console.log('\n== geometry ==');
  for (const id of NEW) {
    begin(id, false, 'idle');                        // has to hold still to measure "at rest"
    sim(120);
    const s = STAGES[id];
    for (const p of players) {
      const on = s.plats.some(pl => Math.abs(p.y - pl.y) < 1.5 && p.x > pl.x - 14 && p.x < pl.x + pl.w + 14);
      ok(on, id + ': P' + (p.idx + 1) + ' rests on a platform (y=' + p.y.toFixed(1) + ' x=' + p.x.toFixed(0) + ')');
    }
    ok(stageMain().w > 0, id + ': stageMain() resolves');
    ok(groundYAt(players[0].x) < H, id + ': groundYAt finds a surface under P1');
  }

  console.log('\n== spawns are over solid ground ==');
  for (const id of NEW) {
    const s = STAGES[id];
    for (const n of [2, 3, 4]) {
      const pool = s.spawns[n];
      const allOver = pool.every(([sx]) => s.plats.some(pl => sx > pl.x && sx < pl.x + pl.w));
      ok(allOver, id + ': all ' + n + '-player spawns sit over a platform');
    }
  }

  console.log('\n== hazards OFF: zero damage over 10,000 frames ==');
  for (const id of NEW) {
    begin(id, false);
    const r = sim(10000);
    ok(r.dealt === 0, id + ': 0 damage ticks (got ' + r.dealt.toFixed(1) + ')');
    ok(Object.keys(r.seen).length === 0,
       id + ': no hazard reached ACTIVE (' + (Object.keys(r.seen).join(',') || 'none') + ')');
  }

  console.log('\n== hazards OFF in training mode, even with the toggle on ==');
  for (const id of NEW) {
    stageId = id; hazardsEnabled = true;
    mode = 'training'; fighterCount = 2; humanCount = 1; teamMode = 'off';
    cursors = [0, 1, 2, 0];
    startFight(); countdown = 0;
    const r = sim(3000);
    ok(r.dealt === 0, id + ': training suppresses hazard damage (got ' + r.dealt.toFixed(1) + ')');
  }

  console.log('\n== hazards ON: every machine reaches ACTIVE ==');
  const WANT = {
    command_base:   ['barrel', 'laser', 'panel', 'alarm'],
    final_frontier: ['debris', 'rift', 'siren'],
    training_lab:   ['target', 'grid', 'dummy'],
    sky_carrier:    ['jet', 'wind', 'cable'],
    magma_core:     ['surge', 'fall', 'vent'],
  };
  // Reaching ACTIVE is about the state machines, so this half runs idle fighters: the
  // Command Base sentry only fires at someone who loiters on an outrigger, and a CPU
  // never loiters anywhere.
  for (const id of NEW) {
    begin(id, true, 'idle');
    if (id === 'command_base') { players[0].x = 200; players[1].x = 1100; }
    const r = sim(9000, { draw: true });
    for (const key of WANT[id]) ok(r.seen[key], id + ': ' + key + ' reached ACTIVE');
  }

  console.log('\n== hazard pressure, with the CPU actually playing ==');
  for (const id of NEW) {
    begin(id, true);                                 // CPU players: they move, so they dodge
    const FR = 9000;
    const r = sim(FR, { draw: true });
    ok(r.dealt > 0, id + ': hazards still connect (' + r.dealt.toFixed(1) + ')');
    // Stage damage only -- fighter-on-fighter is excluded by the null-attacker filter.
    // 40%/1000f over two fighters is roughly a stock's worth of chip every 20 seconds,
    // which is the point past which the stage is playing the match instead of them.
    const per1k = r.dealt / (FR / 1000);
    ok(per1k < 40, id + ': hazard pressure ' + per1k.toFixed(1) + '%/1000f (target <40)');
    console.log('       from: ' + attribute(id, r.byDmg, r.dealt));
  }

  console.log('\n== training lab walls hold ==');
  begin('training_lab', false, 'idle');              // velocities are set by hand below
  players[0].x = 200; players[0].vx = -40;
  players[1].x = 1100; players[1].vx = 40;
  sim(60);
  ok(players[0].x >= 48, 'left wall holds (x=' + players[0].x.toFixed(1) + ')');
  ok(players[1].x <= 1232, 'right wall holds (x=' + players[1].x.toFixed(1) + ')');
  // and a launch into the wall rebounds rather than passing through
  begin('training_lab', false, 'idle');
  const p0 = players[0];
  p0.x = 110; p0.vx = -14; p0.vy = -2; p0.hitstun = 20; p0.grounded = false;
  const stunBefore = p0.hitstun;
  sim(6);
  ok(p0.vx > 0, 'wallsplat rebounds off the left wall (vx=' + p0.vx.toFixed(2) + ')');
  ok(p0.hitstun > stunBefore - 6, 'wallsplat added hitstun (' + p0.hitstun + ')');

  console.log('\n== the two original stages are unchanged ==');
  for (const id of ['arena', 'lab']) {
    begin(id, true);
    const r = sim(1200, { draw: true });
    ok(r.dealt === 0, id + ': still hazard-free');
    // PLATFORMS is a working COPY of the stage's table now, because fighters add and
    // remove platforms during a match (a rail gets pushed in, then spliced out again).
    // Identity is therefore the wrong assertion; what matters is that a stage with no
    // such fighter in play still ends the round holding exactly its own platforms.
    ok(PLATFORMS.length === STAGES[id].plats.length &&
       PLATFORMS.every((p, i) => p === STAGES[id].plats[i]),
       id + ': platform table matches the stage definition');
    ok(WALLS.length === 0, id + ': no walls');
    // Remade to match the Super Sentai World set: they carry no hazards but they must
    // still be alive. Sample the animation state twice and require it to have moved.
    ok(typeof STAGES[id].drawBg === 'function', id + ': has its own backdrop');
    const before = JSON.stringify(animProbe(id));
    sim(90);
    ok(JSON.stringify(animProbe(id)) !== before, id + ': background animates');
  }
  function animProbe(id) {
    const st = stageState;
    if (id === 'arena') return [st.scroll && st.scroll.map(v => v.toFixed(2)),
                                st.bob.toFixed(3), st.motes[0].y.toFixed(2)];
    return [st.scan.toFixed(2), st.wire.toFixed(3), st.frameTick, st.trace[63].toFixed(3)];
  }

  console.log('\n== menu renders with the new row ==');
  screen = 'mode';
  drawModeScreen();
  ok(SETUP_ROWS.indexOf('hazards') >= 0, 'HAZARDS row present');
  ok(MENU.ROW_TOP + (SETUP_ROWS.length - 1) * MENU.ROW_PITCH + MENU.ROW_H <= MENU.SLOT_STRIP_Y,
     'all ' + SETUP_ROWS.length + ' rows clear the slot strip');
  ok(STAGE_IDS.length === 7, 'stage list is 7 long: ' + STAGE_IDS.join(', '));

  console.log('\n' + (fail ? 'FAILED ' + fail + ' / ' + (pass + fail) : 'ALL ' + pass + ' CHECKS PASSED'));
  process.exit(fail ? 1 : 0);
}
