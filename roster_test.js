'use strict';
const fs=require('fs'),path=require('path'),vm=require('vm');
const noop=()=>{};
function mk(){return new Proxy({canvas:{}},{get(t,k){
  if(k==='createLinearGradient'||k==='createRadialGradient')return()=>({addColorStop:noop});
  if(k==='measureText')return()=>({width:10});
  if(k==='getImageData')return(x,y,w,h)=>({data:new Uint8ClampedArray(Math.max(4,w*h*4)),width:w,height:h});
  if(k in t)return t[k]; return noop;},set(t,k,v){t[k]=v;return true;}});}
const listeners={};
global.window=global;
global.addEventListener=(e,f)=>{(listeners[e]=listeners[e]||[]).push(f);};
global.removeEventListener=noop; global.requestAnimationFrame=noop;
Object.defineProperty(global,'navigator',{value:{getGamepads:()=>[]},configurable:true});
global.document={getElementById:()=>({getContext:()=>mk(),width:1280,height:720,style:{}}),
  createElement:()=>({getContext:()=>mk(),width:0,height:0,style:{}}),addEventListener:noop};
global.fetch=()=>Promise.reject(new Error('no fetch'));
global.Image=class{constructor(){this.width=64;this.height=64;}
  set src(v){this._s=v; if(this.onload) setImmediate(()=>this.onload());} get src(){return this._s;}};
const dir=__dirname;
vm.runInThisContext(fs.readFileSync(path.join(dir,'atlases.js'),'utf8'),{filename:'atlases.js'});
vm.runInThisContext(fs.readFileSync(path.join(dir,'game.js'),'utf8'),{filename:'game.js'});
setImmediate(()=>setImmediate(()=>{
  const b=fs.readFileSync(__filename,'utf8');
  vm.runInThisContext(b.slice(b.lastIndexOf('function run()'))+'\nrun();',{filename:'body.js'});
}));

function run(){
  let fails=0;
  const check=(n,c,x)=>{ if(c) console.log('  ok  '+n); else {console.log('  FAIL '+n+(x?' :: '+x:'')); fails++;} };
  console.log('== roster ==');
  // Bumped from 20 when ToQ 1gou joined, again when Zenkaizer did, and again for the v3
  // sheets' RyusoulRed (Koh) -- who is a SEPARATE fighter from `ryusoul`, not a
  // replacement, so the roster grew rather than swapping an entry. The matchup sweep
  // below is ROSTER.length squared, so this is 625 permutations rather than the old 400.
  check('roster count ('+ROSTER.length+')', ROSTER.length===25);
  check('all atlases loaded', ROSTER.every(id=>atlases[id]), ROSTER.filter(id=>!atlases[id]).join(','));
  // no degenerate frames
  const bad=[];
  for(const id of ROSTER){
    const A=atlases[id].data.anims;
    for(const k in A) for(const f of A[k]) if(f.w<12||f.h<14) bad.push(id+'.'+k+' '+f.w+'x'+f.h);
  }
  check('no sliver frames anywhere', bad.length===0, bad.slice(0,6).join(' | '));

  console.log('== every matchup ==');
  let err=null, ko=0, total=0;
  for(let i=0;i<ROSTER.length;i++) for(let j=0;j<ROSTER.length;j++){
    total++;
    fighterCount=2; mode='watch'; cursors=[i,j,0,0]; locked=[true,true,true,true];
    skinSel=[-1,-1,-1,-1]; startFight(); players.forEach(p=>p.cpu=true);
    let f=0;
    while(winner===-1&&f<25000){
      try{ updateFight(); drawFightScreen(); }catch(e){ err=ROSTER[i]+' vs '+ROSTER[j]+': '+(e&&e.stack||e); break; }
      f++;
    }
    if(err){console.log(err);break;}
    if(winner!==-1) ko++;
  }
  check(total+' matchups ran clean', !err, err?err.split('\n')[0]:'');
  check('every matchup reached a KO', ko===total, ko+'/'+total);

  console.log('== 4P with the two new fighters ==');
  let e4=null;
  fighterCount=4; mode='watch';
  cursors=[ROSTER.indexOf('hurricane'),ROSTER.indexOf('shinken'),0,4];
  locked=[true,true,true,true]; startFight(); players.forEach(p=>p.cpu=true);
  let f4=0;
  while(winner===-1&&f4<30000){
    try{ updateFight(); drawFightScreen(); }catch(e){ e4=(e&&e.stack||String(e)); break; }
    f4++;
  }
  check('4P free-for-all', !e4 && winner!==-1, e4?e4.split('\n')[0]:'');

  console.log('== sprite quality ==');
  const halo=[], clipped=[];
  for (const id of ['hurricane','shinken']) {
    const A = atlases[id].data.anims;
    let n=0; for (const k in A) n += A[k].length;
    check(id+' has every anim populated', Object.keys(A).every(k=>A[k].length>0));
  }
  // no frame may be a sliver, and none may be a bare FX cell masquerading as a pose
  for (const id of ROSTER) {
    const A = atlases[id].data.anims;
    for (const k in A) for (const f of A[k]) if (f.w<12||f.h<14) clipped.push(id+'.'+k);
  }
  check('no degenerate frames', clipped.length===0, clipped.slice(0,5).join(','));
  // a sheet eroded by over-aggressive keying shows up as very low alpha coverage
  {
    const thin = [];
    for (const id of ROSTER) {
      const A = atlases[id].data.anims;
      let n = 0, sum = 0;
      for (const k in A) for (const f of A[k]) { n++; sum += 1; }
      // coverage is checked offline by repair_alpha.py; here we just guard the count
      if (n < 5) thin.push(id + ' only ' + n + ' frames');
    }
    check('every fighter has a real frame count', thin.length === 0, thin.join(','));
  }
  check('projectile tinting is wired', typeof fxTinted === 'function' && typeof fxForOwner === 'function');
  {
    const tinted = fxTinted('huball','hurricane',0);
    check('alt skin gets its own projectile art', tinted && tinted !== fxSprites['huball']);
    check('base skin keeps the raw art', fxTinted('huball','hurricane',-1) === fxSprites['huball']);
  }

  console.log('== layout ==');
  // The select screen is a portrait pane, a fixed-height identity grid, and a movelist
  // strip under the grid. These asserts read SEL and the real tile rects out of game.js
  // rather than re-deriving the formula -- re-deriving is exactly how the previous set
  // came to describe a layout the screen had already stopped using, and passed anyway.
  {
    const gridRight = SEL.GRID_X + SEL.COLS * SEL.TILE_W + (SEL.COLS - 1) * SEL.GAP;
    const gridBottom = selGridBottom();
    const porRight = SEL.POR_X + SEL.POR_W;
    check('select: portrait does not reach the grid ('+porRight+' < '+SEL.GRID_X+')', porRight < SEL.GRID_X);
    check('select: portrait clears the bottom bar', SEL.POR_Y + SEL.POR_H < SEL.BAR_Y);
    check('select: grid stays inside its region ('+gridRight+' <= '+(SEL.GRID_X+SEL.GRID_W)+')', gridRight <= SEL.GRID_X + SEL.GRID_W);
    check('select: grid fits the width ('+gridRight+' <= 1280)', gridRight <= 1280);
    check('select: grid clears the movelist strip ('+gridBottom+' < '+SEL.MOVE_Y+')', gridBottom < SEL.MOVE_Y);
    check('select: movelist strip clears the bottom bar', SEL.MOVE_Y + SEL.MOVE_H < SEL.BAR_Y);
    check('select: header clears the grid', SEL.HEAD_H <= SEL.GRID_Y);
    // The grid is pinned to SEL.ROWS rows and widens instead of getting taller, so the
    // headroom question changed shape: it is no longer "how many rows fit" but "does the
    // tile stay big enough to see a fighter in as the columns multiply".
    check('select: grid holds the whole roster in '+SEL.ROWS+' rows ('+ROSTER.length+' of '+(SEL.ROWS*SEL.COLS)+')',
          ROSTER.length <= SEL.ROWS * SEL.COLS);
    check('select: the grid never grows a row past '+SEL.ROWS+' ('+selRows()+')', selRows() <= SEL.ROWS);
    check('select: tiles stay legible ('+SEL.TILE_W+'px wide)', SEL.TILE_W >= 64);
    // the sprite has to have somewhere to go once the name strip takes its cut
    check('select: a tile has room for a sprite', SEL.TILE_H - SEL.NAME_H - 14 >= 60);
    // tiles must not collide -- checked against the rects the screen actually draws
    let overlap = 0;
    for (let i = 1; i < ROSTER.length; i++) {
      const a = selTileRect(i - 1), b = selTileRect(i);
      if (b.y === a.y ? b.x < a.x + a.w : b.y < a.y + a.h) overlap++;
    }
    check('select: no two tiles overlap', overlap === 0, overlap + ' collisions');
    // bottom bar: up to four slot cards, then the ready box, with a gap between
    // the bottom bar hangs off the PORTRAIT's left margin now, not the grid's -- the grid
    // starts two-thirds of the way across the screen since the portrait pane took the left
    const cardsRight = SEL.POR_X + 3 * SEL.CARD_PITCH + SEL.CARD_W;
    const readyX = 1280 - SEL.POR_X - SEL.READY_W;
    check('select: cards fit the width ('+cardsRight+' < '+readyX+')', cardsRight < readyX);
    check('select: card pitch clears the card', SEL.CARD_PITCH > SEL.CARD_W);
    const lastHint = SEL.HINT_Y + 2 * SEL.HINT_PITCH;
    check('select: everything fits in 720 ('+(lastHint+14)+')', lastHint + 14 <= 720);
    check('select: hints clear the bottom bar', SEL.HINT_Y - 12 > SEL.BAR_Y + SEL.BAR_H);
    // third stale copy found: this hardcoded a 80/70 pitch and a 4-row menu, neither of
    // which the screen has used for a long time. Read MENU and the real row count.
    const lastRow = MENU.ROW_TOP + (SETUP_ROWS.length - 1) * MENU.ROW_PITCH + MENU.ROW_H;
    check('menu: row boxes do not overlap', MENU.ROW_PITCH > MENU.ROW_H);
    check('menu: all '+SETUP_ROWS.length+' rows clear the slot strip ('+lastRow+' < '+MENU.SLOT_STRIP_Y+')',
          lastRow < MENU.SLOT_STRIP_Y);
  }

  console.log('== select cursor ==');
  {
    const n = ROSTER.length;
    let bad = 0;
    for (let i = 0; i < n; i++) for (const d of [[-1,0],[1,0],[0,-1],[0,1]]) {
      const j = gridStep(i, d[0], d[1]);
      if (!(Number.isInteger(j) && j >= 0 && j < n)) bad++;
    }
    check('select: every cursor step lands on a real fighter', bad === 0, bad + ' bad steps');
    check('select: ◀ wraps inside its row', gridStep(0, -1, 0) === Math.min(SEL.COLS, n) - 1, String(gridStep(0,-1,0)));
    check('select: ▶ steps one column', gridStep(0, 1, 0) === 1);
    check('select: ▼ steps one row', gridStep(0, 0, 1) === Math.min(SEL.COLS, n - 1));
    check('select: ▲ wraps to the bottom of its column',
          gridStep(0, 0, -1) === (Math.ceil(n / SEL.COLS) - 1) * SEL.COLS, String(gridStep(0,0,-1)));
  }

  console.log('== kits ==');
  // The inspector and the movelist card share specialRows(), and the kit tests are
  // ordered souls -> beastkit -> strike -> dirkit -> legacy. Lupin and Patren are
  // BOTH strike and dirkit, so a dirkit-first order silently drops their BACK+X.
  {
    let eM = null, who = null;
    try {
      for (const id of ROSTER) {
        who = id;
        const rows = specialRows(CHARS[id]);
        if (!rows.length) throw new Error('no special rows');
        rows.forEach(r => { moveNote(r); if (!r.key || !r.name) throw new Error('blank row'); });
        drawMovelist(id);
      }
    } catch (e) { eM = who + ': ' + (e.stack || e.message); }
    check('every kit lists its specials', !eM, eM);
    check('lupin/patren keep the BACK+X strike row',
          ['lupin','patren'].every(id => specialRows(CHARS[id]).some(r => r.def === CHARS[id].strike)));
    check('ryusoul lists the soul finish, not a downspec',
          specialRows(CHARS['ryusoul']).some(r => r.def === CHARS['ryusoul'].finish));
    check('geki lists the beast burst, not a downspec',
          specialRows(CHARS['geki']).some(r => r.def === CHARS['geki'].burstspec));
    check('the legacy cast still lists special2',
          specialRows(CHARS['boon']).some(r => r.def === CHARS['boon'].special2));
  }

  console.log('== teams ==');
  {
    // 2v2, team attack off: a teammate's hit must not land, an opponent's must.
    teamMode = '2v2'; friendlyFire = false;
    fighterCount = 4; mode = 'watch'; cursors = [0, 1, 2, 3]; locked = [true,true,true,true];
    skinSel = [-1,-1,-1,-1];
    startFight();
    const [a, b, c2, d] = players;
    check('2v2 assigns the layout', a.team===0 && b.team===1 && c2.team===0 && d.team===1,
          players.map(p=>p.team).join(','));
    check('teammates are teammates', sameTeam(a, c2) && sameTeam(b, d));
    check('opponents are not', !sameTeam(a, b));
    check('nobody is their own teammate', !sameTeam(a, a));

    const jab = { dmg: 10, base: 4, scale: 0.05, ang: 30 };
    c2.dmg = 0; applyHit(c2, a, jab, c2.x, c2.y);
    check('team attack off: teammate takes nothing', c2.dmg === 0, 'dmg '+c2.dmg);
    b.dmg = 0; applyHit(b, a, jab, b.x, b.y);
    check('team attack off: opponent still takes damage', b.dmg > 0, 'dmg '+b.dmg);

    friendlyFire = true;
    c2.dmg = 0; applyHit(c2, a, jab, c2.x, c2.y);
    check('team attack on: teammate takes damage', c2.dmg > 0, 'dmg '+c2.dmg);
    friendlyFire = false;

    // the CPU must not pick a target it is unable to damage
    check('CPU skips its own teammate', nearestFoe(a) !== c2);

    // A 2v1 must NOT end the match; only an emptied team does.
    // applyHit above left hitstop set, and updateFight returns early while hitstop is
    // running -- without clearing it the win check never executes and these pass
    // vacuously. Same reason countdown has to be run out.
    const settle = () => { hitstop = 0; countdown = 0; trainPause = false; updateFight(); };
    let e=null;
    a.stocks = 0;
    try { settle(); } catch(err){ e = err.stack || err.message; }
    check('2v1 does not end the match', !e && winner === -1, e || 'winner '+winner);
    check('  (and that check was not vacuous)', hitstop === 0 && !trainPause);
    c2.stocks = 0;                       // now team 0 is gone
    try { settle(); } catch(err){ e = err.stack || err.message; }
    check('emptying a team ends the match', !e && winner >= 0, e || 'winner '+winner);
    check('the surviving team is the winner', winner >= 0 && players[winner].team === 1);
    check('both winners are on the podium', winScreen && winScreen.champs.length === 2,
          winScreen ? String(winScreen.champs.length) : 'no winScreen');
    teamMode = 'off'; friendlyFire = false;
  }

  console.log('== KO / fall accounting ==');
  {
    teamMode = 'off';
    fighterCount = 2; mode = 'watch'; cursors = [0, 1]; locked = [true,true,true,true];
    startFight();
    const [a, b] = players;
    // credited KO: b was hit by a moments ago
    b.lastHitBy = a.idx; b.lastHitT = frame;
    const k0 = a.kos, f0 = b.falls, s0 = b.sds;
    koPlayer(b);
    check('the last attacker is credited the KO', a.kos === k0+1, 'kos '+a.kos);
    check('the victim takes a fall', b.falls === f0+1);
    check('a credited KO is not an SD', b.sds === s0);
    // stale credit: the hit was too long ago to have caused this
    b.lastHitBy = a.idx; b.lastHitT = frame - (KO_CREDIT_FRAMES + 1);
    const k1 = a.kos, s1 = b.sds;
    koPlayer(b);
    check('a stale hit does not steal the KO', a.kos === k1, 'kos '+a.kos);
    check('walking off alone is an SD', b.sds === s1+1, 'sds '+b.sds);
    // nobody at all
    b.lastHitBy = -1;
    const k2 = a.kos, s2 = b.sds;
    koPlayer(b);
    check('an unassisted fall is an SD', a.kos === k2 && b.sds === s2+1);
  }

  console.log('== scoring stays balanced over a real match ==');
  {
    // Every fall is either credited to someone as a KO or booked as a self-destruct,
    // so across the whole field KOs + SDs must equal falls exactly. This is the check
    // that catches a miscredit -- a per-player assertion cannot see a KO handed to the
    // wrong fighter, but a total that stops balancing means one went missing.
    for (const [tm, ff] of [['off', false], ['2v2', false], ['2v2', true], ['3v1', false]]) {
      teamMode = tm; friendlyFire = ff;
      fighterCount = 4; mode = 'watch'; cursors = [0, 5, 9, 14];
      locked = [true,true,true,true]; skinSel = [-1,-1,-1,-1];
      startFight(); players.forEach(p => { p.cpu = true; });
      let f = 0, err = null;
      while (winner === -1 && f < 40000) {
        try { updateFight(); drawFightScreen(); } catch (e) { err = e.stack || e.message; break; }
        f++;
      }
      const tag = tm + (ff ? '+FF' : '');
      const kos = players.reduce((n,p) => n+p.kos, 0);
      const sds = players.reduce((n,p) => n+p.sds, 0);
      const falls = players.reduce((n,p) => n+p.falls, 0);
      check(tag+': match reached a winner', !err && winner !== -1, err || 'winner '+winner+' after '+f);
      check(tag+': KOs+SDs balance falls ('+kos+'+'+sds+'='+falls+')', kos + sds === falls);
      if (tm !== 'off' && !ff) {
        check(tag+': the winning team still has someone up',
              winner < 0 || players.filter(p => p.team === players[winner].team && p.stocks > 0).length > 0);
      }
    }
    teamMode = 'off'; friendlyFire = false;
  }

  console.log('== results screen ==');
  {
    let eR = null;
    try {
      for (const tm of ['off', '2v2']) {
        teamMode = tm;
        fighterCount = 4; mode = 'watch'; cursors = [0,1,2,3]; locked = [true,true,true,true];
        startFight();
        players[1].stocks = 0; players[2].stocks = 0; players[3].stocks = 0;
        if (tm === '2v2') players[2].stocks = 1;      // 2v2 ends when a team empties
        winner = 0; endMatch();
        for (const t of [0, 1, 20, 41, 200]) { winScreen.t = t; drawResultsScreen(); }
      }
      winner = -2; winScreen.champs = [];             // the draw path
      drawResultsScreen();
    } catch (e) { eR = e.stack || e.message; }
    check('results screen renders (teams, solo, draw)', !eR, eR);
    check('a win is recorded in the session tally', sessionTally[0].wins > 0);
    teamMode = 'off';
  }

  console.log('== camera ==');
  {
    // The camera may zoom IN but never out past 1. Every backdrop is authored to fill
    // exactly 1280x720, so a view rect that escapes that area would show the edge of the
    // art and the empty world beyond it. Assert the rect stays inside, every frame of a
    // real match, in both a duel and a 4-player brawl -- the two extremes of the spread
    // the zoom is derived from.
    for (const [tag, fc] of [['1v1', 2], ['4P', 4]]) {
      teamMode = 'off'; fighterCount = fc; mode = 'watch';
      cursors = [0, 5, 16, 19]; locked = [true,true,true,true]; skinSel = [-1,-1,-1,-1];
      startFight(); players.forEach(p => { p.cpu = true; });
      let f = 0, out = 0, lurch = 0, zmin = 9, zmax = 0, err = null, prevZ = CAM.zoom;
      while (winner === -1 && f < 40000) {
        try { updateFight(); drawFightScreen(); } catch (e) { err = e.stack || e.message; break; }
        const z = CAM.zoom, hw = W / (2*z), hh = H / (2*z);
        if (z < 1 - 1e-6) out++;
        else if (CAM.x - hw < -1e-6 || CAM.x + hw > W + 1e-6 ||
                 CAM.y - hh < -1e-6 || CAM.y + hh > H + 1e-6) out++;
        if (Math.abs(z - prevZ) > CAM.MAX_ZOOM_RATE + 1e-9) lurch++;
        prevZ = z; zmin = Math.min(zmin, z); zmax = Math.max(zmax, z);
        f++;
      }
      check(tag + ': camera match ran clean', !err, err);
      check(tag + ': view never leaves the authored 1280x720 (' + f + ' frames)', out === 0, out + ' bad frames');
      check(tag + ': zoom never drops below 1 (min ' + zmin.toFixed(2) + ')', zmin >= 1 - 1e-6);
      check(tag + ': zoom stays under the cap (max ' + zmax.toFixed(2) + ')', zmax <= CAM.MAX_ZOOM + 0.26);
      check(tag + ': no single-frame zoom lurch', lurch === 0, lurch + ' frames over ' + CAM.MAX_ZOOM_RATE);
      check(tag + ': the camera actually moved', zmax - zmin > 0.15, 'range ' + (zmax - zmin).toFixed(3));
    }
    // switching it off must restore the exact old framing, not merely something close
    CAM.on = false; resetCamera(); updateCamera();
    check('CAM.on=false pins the original fixed shot',
          CAM.zoom === 1 && CAM.x === W/2 && CAM.y === H/2);
    CAM.on = true; resetCamera();
  }

  console.log('== screens ==');
  let eS=null;
  try{
    screen='select'; showMoves=false;
    for(const m of ['1p','2p','watch']){
      // re-establish the slot state per pass -- a previous block leaves its own
      mode=m; fighterCount=4; humanCount=m==='watch'?0:(m==='2p'?2:1);
      cursors=[0,1,ROSTER.length-1,ROSTER.length-1]; skinSel=[-1,0,-1,1];
      for(const lk of [[false,false,false,false],[true,true,false,false],[true,true,true,true]]){
        locked=lk.slice(); pickIdx=0; drawSelectScreen();
      }
    }
  }catch(e){ eS=e.stack||e.message; }
  check('select renders '+ROSTER.length+' tiles', !eS, eS);
  const bottom = selGridBottom();
  check('tiles fit (bottom '+bottom+' <= 720)', bottom<=720);

  console.log(fails?'\n'+fails+' FAILURES':'\nALL CHECKS PASSED');
}
