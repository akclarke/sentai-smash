'use strict';
const fs=require('fs'),path=require('path'),vm=require('vm');
const noop=()=>{};
function mk(){return new Proxy({canvas:{}},{get(t,k){
  if(k==='createLinearGradient'||k==='createRadialGradient')return()=>({addColorStop:noop});
  if(k==='measureText')return()=>({width:10});
  if(k==='getImageData')return(x,y,w,h)=>({data:new Uint8ClampedArray(Math.max(4,w*h*4)),width:w,height:h});
  if(k in t)return t[k]; return noop;},set(t,k,v){t[k]=v;return true;}});}
global.window=global; global.addEventListener=noop; global.removeEventListener=noop; global.requestAnimationFrame=noop;
Object.defineProperty(global,'navigator',{value:{getGamepads:()=>[]},configurable:true});
global.document={getElementById:()=>({getContext:()=>mk(),width:1280,height:720,style:{}}),
  createElement:()=>({getContext:()=>mk(),width:0,height:0,style:{}}),addEventListener:noop};
global.fetch=()=>Promise.reject(new Error('no fetch'));
global.Image=class{constructor(){this.width=64;this.height=64;} set src(v){this._s=v; if(this.onload) setImmediate(()=>this.onload());} get src(){return this._s;}};
const dir=__dirname;
vm.runInThisContext(fs.readFileSync(path.join(dir,'atlases.js'),'utf8'),{filename:'atlases.js'});
vm.runInThisContext(fs.readFileSync(path.join(dir,'game.js'),'utf8'),{filename:'game.js'});
setImmediate(()=>setImmediate(()=>{
let fails=0; const check=(n,c,x)=>{ if(c) console.log('  ok  '+n); else {console.log('  FAIL '+n+(x?' :: '+x:'')); fails++;} };
function mkMatch(a,b){ fighterCount=2; mode='watch'; cursors=[ROSTER.indexOf(a),ROSTER.indexOf(b),0,0];
  locked=[true,true,true,true]; skinSel=[-1,-1,-1,-1]; startFight(); players.forEach(p=>p.cpu=false); return players; }
function calm(p){ p.atk=null; p.summon=null; p.hitstun=0; p.stunT=0; p.dodge=null; p.shielding=false;
  p.grounded=true; p.invuln=0; p.vx=0; p.vy=0;
  p.spCool=0; p.spCool2=0; p.spCool3=0; p.spCoolS=0; p.spCoolU=0; p.spCoolK=0; }
// fighters spawn in the air and fall in; a projectile fired before they land leaves
// its muzzle a hundred pixels above the target, which is a harness bug, not a miss
function settle(){ // they spawn flagged grounded, then the ring drops them -- so burn
  // a fixed run first, or the wait-for-grounded loop exits before anyone has fallen
  for(let i=0;i<260;i++) updateFight();
  for(let i=0;i<400 && !players.every(q=>q.grounded); i++) updateFight(); }
const IN=(o)=>Object.assign({left:false,right:false,up:false,down:false},o);

console.log('== sheets ==');
for(const id of ['lupin','patren']){
  check(id+' in ROSTER', ROSTER.includes(id));
  check(id+' atlas loaded', !!atlases[id]);
  const A=atlases[id].data.anims;
  const need=['idle','walk','run','jumpstart','jump','jumpapex','jumpfall','landing',
              'light1','light2','light3','attack','crouchatk','heavy','slash',
              'nair','fair','bair','uair','dair','block','hurt','hurtheavy','grab']
              .concat(id==='lupin' ? ['rise','cyclone','dash','itadaki'] : []);
  check(id+': every engine anim present', need.every(k=>A[k]&&A[k].length),
        need.filter(k=>!(A[k]&&A[k].length)).join(','));
  const sliver=[]; for(const k in A) for(const f of A[k]) if(f.w<12||f.h<14) sliver.push(k+' '+f.w+'x'+f.h);
  check(id+': no sliver frames', sliver.length===0, sliver.slice(0,5).join('|'));
  // the cape is the sheet's documented failure mode: a Lupin frame that lost it comes
  // back noticeably narrower, so guard the widths rather than trusting the eye
  const idleW = A.idle.reduce((m,f)=>Math.max(m,f.w),0);
  // the rising-kick frames legitimately tuck, so they are not part of the guard
  const thin = []; for(const k of ['nair','fair','bair','uair','light1','light2','light3','heavy'])
    if(A[k]) A[k].forEach((f,i)=>{ if(f.w < idleW*0.45) thin.push(k+'['+i+'] '+f.w+'<'+Math.round(idleW*0.45)); });
  check(id+': no collapsed silhouettes in the air/spin frames', thin.length===0, thin.join('|'));
}
check('lupin FX loaded', ['lupboom1','luparrow','lupclone1','lupcyc1','lupmagnum'].every(n=>!!fxSprites[n]));
check('patren FX loaded', ['patwheel1','patfoam1','patlock1','pathook1','patbadge','patblast'].every(n=>!!fxSprites[n]));

console.log('== boost slot economy ==');
let P=mkMatch('lupin','patren'); for(let i=0;i<200;i++) updateFight();
let L=players[0], K=players[1];
check('lupin starts with a full bank', L.mech.slots===BOOST_MAX, 'slots='+L.mech.slots);
check('patren starts with a full bank', K.mech.slots===BOOST_MAX, 'slots='+K.mech.slots);

calm(L); const ok1=dirSpecial(L, IN({}));
check('neutral special casts and costs one slot', ok1 && L.mech.slots===BOOST_MAX-1, 'ok='+ok1+' slots='+L.mech.slots);
calm(L); dirSpecial(L, IN({right:true}));
calm(L); dirSpecial(L, IN({down:true}));
check('side + down specials each cost one', L.mech.slots===BOOST_MAX-3, 'slots='+L.mech.slots);
calm(L); const dry=dirSpecial(L, IN({}));
check('a dry bank refuses the cast', dry===false && L.mech.slots===0, 'dry='+dry+' slots='+L.mech.slots);

console.log('== regen ==');
calm(L); calm(K); L.mech.slots=0; L.mech.prog=0; K.mech.slots=0; K.mech.prog=0;
let lupAt=-1, patAt=-1;
for(let f=0;f<1200;f++){ updateMech(players[0]); updateMech(players[1]);
  if(lupAt<0 && players[0].mech.slots>=1) lupAt=f;
  if(patAt<0 && players[1].mech.slots>=1) patAt=f; }
check('lupin banks a slot in '+lupAt+'f (~2.7s)', Math.abs(lupAt-BOOST_TICK.kaitou*BOOST_FILL)<=2, 'lupAt='+lupAt);
check('patren banks a slot in '+patAt+'f (~3.3s)', Math.abs(patAt-BOOST_TICK.keisatsu*BOOST_FILL)<=2, 'patAt='+patAt);
check('the thief recharges faster than the cop', lupAt < patAt);
for(let f=0;f<4000;f++){ updateMech(players[0]); }
check('regen stops at three slots', players[0].mech.slots===BOOST_MAX, 'slots='+players[0].mech.slots);

console.log('== BACK + X strike ==');
L=players[0]; calm(L); L.mech.slots=BOOST_MAX; L.facing=1;
check('strikeInput reads back, not forward', strikeInput(L,IN({left:true}))===true && strikeInput(L,IN({right:true}))===false);
L.facing=-1;
check('strikeInput flips with facing', strikeInput(L,IN({right:true}))===true && strikeInput(L,IN({left:true}))===false);
L.facing=1; calm(L); L.mech.slots=2;
check('strike refused below three slots', tryStrike(L)===false && !L.atk);
calm(L); L.mech.slots=BOOST_MAX; L.grounded=false;
check('strike refused in the air', tryStrike(L)===false && !L.atk);
calm(L); L.mech.slots=BOOST_MAX;
const st=tryStrike(L);
check('strike fires on the ground at a full bank', st===true && !!L.atk && L.atk.kind==='strike', 'kind='+(L.atk&&L.atk.kind));
check('strike drains the whole bank', L.mech.slots===0, 'slots='+L.mech.slots);
check('strike takes its own cooldown, not the down special', L.spCoolK>0 && L.spCool2===0,
      'K='+L.spCoolK+' 2='+L.spCool2);
check('the Strike opens with the Magic Hand frames', L.anim==='grab', L.anim);
check('the Strike is a seize, not a projectile launch',
      CHARS.lupin.strike.seize===true && CHARS.lupin.strike.melee===true);
check('the Magic Hand reaches further than any of his normals',
      CHARS.lupin.strike.box[2] > CHARS.lupin.combo[2].box[2],
      'seize '+CHARS.lupin.strike.box[2]+' vs jab '+CHARS.lupin.combo[2].box[2]);
// a seize that catches: the payoff must land and it must not be escapable
mkMatch('lupin','deka'); settle();
L=players[0]; const V2=players[1];
L.x = W/2 - 40; V2.x = W/2 + 40; L.y = V2.y = PLATFORMS[0].y;
for(let i=0;i<30;i++) updateFight();
calm(L); calm(V2); L.facing=1; V2.invuln=0; V2.dmg=0; L.mech.slots=BOOST_MAX;
tryStrike(L);
let paid=false, sawMagnumBlast=false;
for(let i=0;i<80;i++){ updateFight();
  if(players[0].atk && players[0].atk.paid) paid=true;
  if(projectiles.some(pr=>pr.sprite==='luparrow')) sawMagnumBlast=true; }
check('a caught seize cashes the Strike', paid, 'paid='+paid);
check('the caught target takes the payoff', players[1].dmg > 25, 'dmg='+players[1].dmg.toFixed(1));
check('the blast still shows on screen', sawMagnumBlast);
check('a caught Strike keeps the whole bank spent', players[0].mech.slots===0,
      'slots='+players[0].mech.slots);
// a seize that catches nothing: most of the bank comes back
mkMatch('lupin','deka'); settle();
L=players[0]; players[1].x = L.x + 600;
calm(L); L.facing=1; L.mech.slots=BOOST_MAX;
tryStrike(L);
check('a whiffing Strike still spends up front', L.mech.slots===0, 'slots='+L.mech.slots);
for(let i=0;i<90 && players[0].atk;i++) updateFight();
check('a whiffed seize refunds two of three slots',
      players[0].mech.slots===STRIKE_WHIFF_REFUND, 'slots='+players[0].mech.slots);
check('a whiff does not refund the whole bank', STRIKE_WHIFF_REFUND < BOOST_MAX);

// the Lupin seize checks above leave a lupin-vs-deka match standing, so Patren
// has to be brought back before his own Strike is tested
mkMatch('lupin','patren'); settle();
K=players[1]; calm(K); K.mech.slots=BOOST_MAX; K.facing=-1;
const st2=tryStrike(K);
check('Ichigeki Strike fires', st2===true && K.atk && K.atk.kind==='strike');
let sawBlast=false;
for(let i=0;i<80;i++){ updateFight(); if(projectiles.some(pr=>pr.sprite==='patblast')) sawBlast=true; }
check('Ichigeki Strike puts the badge blast on screen', sawBlast);

console.log('== back+X leaves everyone else alone ==');
mkMatch('deka','shinken'); for(let i=0;i<200;i++) updateFight();
const D=players[0]; calm(D);
check('a fighter without c.strike has no strike def', !D.c.strike);
const before=D.spCool3;
dirSpecial(D, IN({left:true}));
check('back+X still routes to the side special for deka', D.spCool3!==before || !!D.atk);

console.log('== Kaitou Insight ==');
mkMatch('lupin','patren'); for(let i=0;i<200;i++) updateFight();
L=players[0]; calm(L); L.mech.slots=1; L.mech.cool=0; L.mech.win=0;
const mok=mechAction(L);
check('R-SHIFT opens the Insight read', mok===true && L.mech.win>0 && L.mech.cool===INSIGHT_COOL, 'win='+L.mech.win);
check('the seizing strike plays the Thief Dash frames', L.anim==='dash', L.anim);
feedInstall(L, 5);
check('the next connect hands a slot back', L.mech.slots===2 && L.mech.win===0, 'slots='+L.mech.slots+' win='+L.mech.win);
feedInstall(L, 5);
check('it only pays out once', L.mech.slots===2, 'slots='+L.mech.slots);
calm(L);
check('Insight will not re-open on cooldown', mechAction(L)===false);

console.log('== Detective Scan ==');
K=players[1]; calm(K); K.mech.cool=0; K.mech.win=0;
check('scan dormant = no damage bonus', Math.abs(dmgMul(K)-1)<1e-6, dmgMul(K));
mechAction(K);
check('R-SHIFT opens the Scan read', K.mech.win>0 && K.mech.cool===SCAN_COOL);
check('scan is worth 25% while it is open', Math.abs(dmgMul(K)-1.25)<1e-6, dmgMul(K));
for(let i=0;i<SCAN_DUR+2;i++) updateMech(K);
check('scan closes when the window runs out', K.mech.win===0 && Math.abs(dmgMul(K)-1)<1e-6);

console.log('== Dame! Zettai Giri armour ==');
mkMatch('patren','mega'); for(let i=0;i<200;i++) updateFight();
K=players[0]; const M=players[1];
calm(K); calm(M); K.dmg=0;
startAttack(K,'light',K.c.crouchatk);
check('the sweep is armoured and swinging', !!K.atk && K.atk.def.armor===true);
K.atk.phase='ac';
applyHit(K, M, {dmg:12,base:9,scale:0.14,ang:44}, K.x, K.y-20);
check('armour eats the knockback and the hitstun', K.hitstun===0 && Math.abs(K.vx)<2, 'hitstun='+K.hitstun+' vx='+K.vx);
check('armour does not eat the damage', K.dmg>0, 'dmg='+K.dmg);
check('the swing survives the hit', !!K.atk);
calm(K); K.dmg=0;
applyHit(K, M, {dmg:12,base:9,scale:0.14,ang:44}, K.x, K.y-20);
check('an unarmoured Patren still gets launched', K.hitstun>0, 'hitstun='+K.hitstun);

console.log('== splash slow + crane pullback ==');
mkMatch('patren','mega'); for(let i=0;i<200;i++) updateFight();
K=players[0]; const V=players[1];
// stand them both on the main floor, not the spawn ledges -- shoving the dummy
// 120px sideways off a platform is what made the first pass of this test lie
settle();
K.x = W/2 - 70; V.x = W/2 + 70; K.y = V.y = PLATFORMS[0].y;
for(let i=0;i<30;i++) updateFight();
calm(K); calm(V); K.facing=1; V.invuln=0;
K.mech.slots=BOOST_MAX;
dirSpecial(K, IN({right:true}));
let slowed=false; for(let i=0;i<70;i++){ updateFight(); if(players[1].slowT>0) slowed=true; }
check('Splash Buster foam slows the target', slowed);
mkMatch('patren','mega'); for(let i=0;i<200;i++) updateFight();
K=players[0]; calm(K); K.mech.slots=BOOST_MAX; K.facing=1;
dirSpecial(K, IN({down:true}));
let returned=false; for(let i=0;i<90;i++){ updateFight(); if(projectiles.some(pr=>pr.returning)) returned=true; }
check('Crane Hook reels back toward Patren', returned);

console.log('== ground / air specials ==');
mkMatch('lupin','patren'); settle();
L=players[0]; calm(L); L.mech.slots=BOOST_MAX;
const gr=dirSpecial(L, IN({down:true}));
check('grounded down+X is CYCLONE FALL', gr===true && L.atk && L.atk.def.name==='CYCLONE FALL',
      'def='+(L.atk&&L.atk.def.name));
check('CYCLONE FALL is ground only', L.atk.def.groundOnly===true);
check('CYCLONE FALL carries the knockback finish', L.atk.def.fin.base >= 12, 'fin='+JSON.stringify(L.atk.def.fin));
check('CYCLONE FALL is multi-hit', L.atk.def.rehit > 0);
calm(L); L.mech.slots=BOOST_MAX; L.grounded=false;
check('airborne down+X is refused', dirSpecial(L, IN({down:true}))===false);
calm(L); L.mech.slots=BOOST_MAX; L.grounded=false;
const up=dirSpecial(L, IN({up:true}));
check('airborne up+X is CYCLONE RISE', up===true && L.atk && L.atk.def.name==='CYCLONE RISE',
      'def='+(L.atk&&L.atk.def.name));
check('CYCLONE RISE is air only and multi-hit',
      L.atk.def.airOnly===true && L.atk.def.rehit > 0);
calm(L); L.mech.slots=BOOST_MAX;   // grounded
const hop=dirSpecial(L, IN({up:true}));
check('grounded up+X hop-cancels into the airborne Rise',
      hop===true && L.atk && L.atk.def.name==='CYCLONE RISE' && !L.grounded && L.vy < 0,
      'grounded='+L.grounded+' vy='+L.vy);
check('the two cyclones are different animations',
      CHARS.lupin.upspec.anim !== CHARS.lupin.downspec.anim,
      CHARS.lupin.upspec.anim+' vs '+CHARS.lupin.downspec.anim);

console.log('== Regulus meteor tiers ==');
check('four tiers defined', METEOR_TIERS.length===4);
check('base tier is red only', METEOR_TIERS[0].join()==='meteorred');
check('1 star adds blue and green', METEOR_TIERS[1].length===3 &&
      METEOR_TIERS[1].indexOf('meteorblue')>=0 && METEOR_TIERS[1].indexOf('meteorgreen')>=0);
check('2 stars add black', METEOR_TIERS[2].indexOf('meteorblack')>=0 && METEOR_TIERS[2].length===4);
check('3 stars cycle every colour', METEOR_TIERS[3].length===7);
check('every meteor colour has art', METEOR_TIERS[3].every(n=>!!fxSprites[n]),
      METEOR_TIERS[3].filter(n=>!fxSprites[n]).join(','));
mkMatch('shishi','mega'); settle();
const S=players[0]; calm(S); S.mech.stars=3;
const eDef=luckyEnhance(S,'special',CHARS.shishi.neutral);
check('a 3-star cast records tier 3', eDef.meteorTier===3, 'tier='+eDef.meteorTier);
S.mech.stars=1;
check('a 1-star cast records tier 1',
      luckyEnhance(S,'special',CHARS.shishi.neutral).meteorTier===1);
projectiles=[]; S.mech.stars=3; calm(S);
spawnMeteors(S, 6, 3);
const cols=new Set(projectiles.map(pr=>pr.sprite));
check('a 3-star shower drops more than one colour', cols.size>1, [...cols].join(','));
projectiles=[]; spawnMeteors(S, 6, 0);
check('a base shower is red only', new Set(projectiles.map(pr=>pr.sprite)).size===1);

console.log('== Dial Fighter on the neutral heavy ==');
mkMatch('lupin','patren'); settle();
L=players[0]; calm(L);
startAttack(L,'heavy');
check('neutral heavy plays the gun-mode frames', L.anim==='heavy', L.anim);
let sawPlane=false;
for(let i=0;i<60;i++){ updateFight(); if(projectiles.some(pr=>pr.sprite==='lupplane1')) sawPlane=true; }
check('the heavy launches the animated Dial Fighter', sawPlane);
check('the plane has three frames to cycle',
      CHARS.lupin.heavy.proj.frames.length===3, CHARS.lupin.heavy.proj.frames.join(','));

console.log('== Magic Hand steal ==');
mkMatch('lupin','deka'); settle();
L=players[0]; const D2=players[1];
L.x = W/2 - 70; D2.x = W/2 + 70; L.y = D2.y = PLATFORMS[0].y;
for(let i=0;i<30;i++) updateFight();
calm(L); calm(D2); L.facing=1; D2.invuln=0; L.mech.slots=0; L.mech.cool=0;
D2.mech.meter=100;
check('the mark starts clear', !mechStolen(D2));
check('deka can use his own mechanic before the steal', mechAction(D2)===true);
D2.mech.meter=100; D2.mech.active=0; D2.mech.cool=0; calm(D2);
check('the R-SHIFT move is the Thief Dash and carries def.steal',
      CHARS.lupin.mechmove.steal===true && CHARS.lupin.mechmove.anim==='dash',
      'anim='+CHARS.lupin.mechmove.anim);
check('the dash lunges in rather than reaching', CHARS.lupin.mechmove.lunge > 0);
check('the dash animation came off the sheet, 7 frames',
      atlases['lupin'].data.anims.dash.length===7,
      'frames='+atlases['lupin'].data.anims.dash.length);
applyHit(D2, L, CHARS.lupin.mechmove, D2.x, D2.y-20);
check('landing the dash marks the victim', mechStolen(D2), 'marked='+D2.mech.marked);
check('the victim mechanic is emptied', D2.mech.meter===0 && D2.mech.active===0,
      'meter='+D2.mech.meter);
check('a marked fighter cannot fire their own R-SHIFT', mechAction(D2)===false);
check('Lupin banks what he took', L.mech.slots===STEAL_SLOTS, 'slots='+L.mech.slots);
check('the Thief Dash carries him through', L.anim==='dash' && Math.abs(L.vx)>8,
      'anim='+L.anim+' vx='+L.vx);
D2.dmg=0; feedInstall(D2, 80);
check('a marked fighter banks nothing while the mark is on', D2.mech.meter===0, 'meter='+D2.mech.meter);
for(let i=0;i<STEAL_DUR+4;i++) updateMech(D2);
check('the mark lapses', !mechStolen(D2), 'marked='+D2.mech.marked);
feedInstall(D2, 120); calm(D2);
check('and the mechanic works again once it does', mechAction(D2)===true, 'meter='+D2.mech.meter);
mkMatch('lupin','patren'); settle();
L=players[0]; const P2=players[1]; calm(L); calm(P2); L.mech.slots=0;
applyHit(P2, L, CHARS.lupin.mechmove, P2.x, P2.y-20);
const firstSlots=L.mech.slots;
applyHit(P2, L, CHARS.lupin.mechmove, P2.x, P2.y-20);
check('a fighter already marked cannot be robbed twice', L.mech.slots===firstSlots,
      'slots='+L.mech.slots);

console.log('== full matches ==');
for(const [a,b] of [['lupin','patren'],['lupin','ryusoul'],['patren','gozyuw'],['lupin','don'],['patren','shishi']]){
  mkMatch(a,b); players.forEach(p=>p.cpu=true);
  let f=0,err=null; while(winner===-1&&f<25000){ try{updateFight();drawFightScreen();}catch(e){err=(e&&e.stack||String(e));break;} f++; }
  check(a+' vs '+b+' ran clean to KO', !err && winner!==-1, err?err.split('\n')[0]:('frames='+f));
}
console.log(fails? ('\n'+fails+' CHECK(S) FAILED') : '\nALL BOOST CHECKS PASSED');
process.exit(fails?1:0);
}));
