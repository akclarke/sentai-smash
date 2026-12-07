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
console.log('== DekaRed kit ==');
check('deka in ROSTER', ROSTER.includes('deka'));
check('deka atlas loaded', !!atlases['deka'], 'missing');
const A=atlases['deka'].data.anims;
const need=['idle','walk','run','light1','light2','light3','crouchatk','heavy','nair','fair','bair','uair','dair','block','hurt','dmag','dbaz','battalizer','swatdrop'];
check('all required anims present', need.every(k=>A[k]&&A[k].length), need.filter(k=>!(A[k]&&A[k].length)).join(','));
let sliver=[]; for(const k in A) for(const f of A[k]) if(f.w<12||f.h<14) sliver.push(k+' '+f.w+'x'+f.h);
check('no sliver frames', sliver.length===0, sliver.slice(0,5).join('|'));
check('judgement FX loaded', !!fxSprites['dmagshot']&&!!fxSprites['dbazrocket']&&!!fxSprites['judge']);

// set up a deka vs mega match
function mkMatch(a,b){ fighterCount=2; mode='watch'; cursors=[ROSTER.indexOf(a),ROSTER.indexOf(b),0,0];
  locked=[true,true,true,true]; skinSel=[-1,-1,-1,-1]; startFight(); players.forEach(p=>p.cpu=false); return players; }
let P=mkMatch('deka','mega'); let d=P[0];
// wait out invuln
for(let i=0;i<200;i++) updateFight();

console.log('== combo & specials ==');
d=players[0]; d.atk=null; d.hitstun=0; d.grounded=true;
startCombo(d); check('Z combo starts (light1)', d.atk&&d.anim==='light1', d.anim);

// D-MAGNUM projectile
d.atk=null; d.spCool=0; d.hitstun=0; d.grounded=true; d.invuln=0;
startAttack(d,'special',d.c.neutral);
let sawProj=false, sawDmag=false;
for(let i=0;i<50;i++){ updateFight(); if(projectiles.length){ sawProj=true; if(projectiles.some(pr=>pr.sprite==='dmagshot')) sawDmag=true; } }
check('D-Magnum fired a dmagshot projectile', sawProj && sawDmag, 'sawProj='+sawProj+' sawDmag='+sawDmag);

console.log('== Judgement mechanic ==');
d=players[0]; d.mech.meter=0; d.mech.active=0; d.mech.cool=0;
feedInstall(d, 60); feedInstall(d, 60);
check('meter charges from hits (caps 100)', d.mech.meter===100, 'meter='+d.mech.meter);
check('dmgMul is 1.0 before activation', Math.abs(dmgMul(d)-1)<1e-6, dmgMul(d));
d.atk=null; d.hitstun=0; d.dodge=null; d.stunT=0;
const ok=mechAction(d);
check('R-SHIFT activates Judgement at full', ok && d.mech.active>0, 'active='+d.mech.active);
check('meter spent on activation', d.mech.meter===0, 'meter='+d.mech.meter);
check('dmgMul is 1.4 during Judgement', Math.abs(dmgMul(d)-1.4)<1e-6, dmgMul(d));
check('cannot re-activate mid-burst', mechAction(d)===false);
// tick out
for(let i=0;i<JUDGE_DUR+2;i++) updateFight();
check('Judgement expires into cooldown', players[0].mech.active===0 && players[0].mech.cool>0, 'cool='+players[0].mech.cool);

console.log('== full matches to KO ==');
for(const opp of ['mega','ryusoul','gozyuw']){
  mkMatch('deka',opp); players.forEach(p=>p.cpu=true);
  let f=0,err=null; while(winner===-1&&f<25000){ try{updateFight();drawFightScreen();}catch(e){err=(e&&e.stack||String(e));break;} f++; }
  check('deka vs '+opp+' ran clean to KO', !err && winner!==-1, err?err.split('\n')[0]:('frames='+f+' winner='+winner));
}
console.log(fails? ('\n'+fails+' CHECK(S) FAILED') : '\nALL DEKA CHECKS PASSED');
process.exit(fails?1:0);
}));
