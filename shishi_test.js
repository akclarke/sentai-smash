'use strict';
const fs=require('fs'),path=require('path'),vm=require('vm');const noop=()=>{};
function mk(){return new Proxy({canvas:{}},{get(t,k){if(k==='createLinearGradient'||k==='createRadialGradient')return()=>({addColorStop:noop});if(k==='measureText')return()=>({width:10});if(k==='getImageData')return(x,y,w,h)=>({data:new Uint8ClampedArray(Math.max(4,w*h*4)),width:w,height:h});if(k in t)return t[k];return noop;},set(t,k,v){t[k]=v;return true;}});}
global.window=global;global.addEventListener=noop;global.removeEventListener=noop;global.requestAnimationFrame=noop;
Object.defineProperty(global,'navigator',{value:{getGamepads:()=>[]},configurable:true});
global.document={getElementById:()=>({getContext:()=>mk(),width:1280,height:720,style:{}}),createElement:()=>({getContext:()=>mk(),width:0,height:0,style:{}}),addEventListener:noop};
global.fetch=()=>Promise.reject(new Error('x'));global.Image=class{constructor(){this.width=64;this.height=64;}set src(v){this._s=v;if(this.onload)setImmediate(()=>this.onload());}get src(){return this._s;}};
vm.runInThisContext(fs.readFileSync(''+__dirname+'/atlases.js','utf8'));vm.runInThisContext(fs.readFileSync(''+__dirname+'/game.js','utf8'));
setImmediate(()=>setImmediate(()=>{
let fails=0;const check=(n,c,x)=>{if(c)console.log('  ok  '+n);else{console.log('  FAIL '+n+(x?' :: '+x:''));fails++;}};
console.log('== ShiShiRed kit ==');
check('shishi in ROSTER',ROSTER.includes('shishi'));
check('atlas loaded',!!atlases['shishi']);
const A=atlases['shishi'].data.anims;
const need=['idle','walk','light1','light2','light3','heavy','crush','impact','pegasus','block','hurt','taunt'];
check('required anims present',need.every(k=>A[k]&&A[k].length),need.filter(k=>!(A[k]&&A[k].length)).join(','));
let sl=[];for(const k in A)for(const f of A[k])if(f.w<12||f.h<14)sl.push(k+' '+f.w+'x'+f.h);
check('no sliver frames',sl.length===0,sl.slice(0,5).join('|'));
check('lucky FX loaded',!!fxSprites['reguorb']&&!!fxSprites['starmeteor']);
function mkMatch(a,b){fighterCount=2;mode='watch';cursors=[ROSTER.indexOf(a),ROSTER.indexOf(b),0,0];locked=[1,1,1,1];skinSel=[-1,-1,-1,-1];startFight();players.forEach(p=>p.cpu=false);}
mkMatch('shishi','mega');for(let i=0;i<200;i++)updateFight();
let d=players[0];
console.log('== combo + Regulus Crush ==');
d.atk=null;d.hitstun=0;d.grounded=true;startCombo(d);check('Z combo starts',d.atk&&d.anim==='light1',d.anim);
d.atk=null;d.spCool=0;d.hitstun=0;d.grounded=true;d.invuln=0;startAttack(d,'special',d.c.neutral);
let saw=false;for(let i=0;i<50;i++){updateFight();if(projectiles.some(pr=>pr.sprite==='reguorb'))saw=true;}
check('Regulus Crush fires reguorb',saw);
console.log('== Lucky Star economy (discrete stars) ==');
d=players[0];d.mech.stars=0;d.mech.starProg=0;d.mech.cool=0;
// each star mints every LUCKY_STAR_FILL(9) of feed; 20 feed -> 2 stars + 2 progress
feedInstall(d,20);check('hits bank WHOLE stars',d.mech.stars===2,'stars='+d.mech.stars+' prog='+d.mech.starProg);
check('leftover progress carries',Math.abs(d.mech.starProg-2)<1e-6,'prog='+d.mech.starProg);
check('dmgMul light passive (1.06 at 2*)',Math.abs(dmgMul(d)-1.06)<1e-6,dmgMul(d));
check('stars cap at 4',(feedInstall(d,100),d.mech.stars===4),'stars='+d.mech.stars);
d.atk=null;d.hitstun=0;d.dodge=null;d.stunT=0;d.grounded=true;d.mech.cool=0;d.mech.stars=1;
const t=mechAction(d);check('R-SHIFT taunt tops up a star',t&&d.mech.stars===2,'stars='+d.mech.stars);
// super costs 3 stars
d.mech.stars=2;d.spCool2=0;
check('super refused under 3 stars',dirSpecial(d,{down:true,left:false,right:false,up:false})===false);
d.atk=null;d.mech.stars=4;d.spCool2=0;d.hitstun=0;d.grounded=true;
const su=dirSpecial(d,{down:true,left:false,right:false,up:false});
check('super fires at 3+ stars & spends 3',su&&players[0].mech.stars===1,'stars='+players[0].mech.stars);
console.log('== auto-enhance specials ==');
check('enhanced orb (colour-cycle red->blue) & meteor fx loaded',!!fxSprites.reguorb2a&&!!fxSprites.reguorb2e&&!!fxSprites.meteor);
d=players[0];d.mech.stars=0;d.atk=null;d.spCool=0;d.hitstun=0;d.dodge=null;d.stunT=0;d.grounded=true;d.invuln=0;projectiles=[];
dirSpecial(d,{down:false,left:false,right:false,up:false});
check('no star -> base neutral',!d.atk.def.enhanced);
d.mech.stars=2;d.atk=null;d.spCool=0;d.hitstun=0;d.grounded=true;d.invuln=0;projectiles=[];
dirSpecial(d,{down:false,left:false,right:false,up:false});
check('star -> enhanced neutral, spends 1',d.atk.def.enhanced===true&&d.mech.stars===1,'enh='+(d.atk&&d.atk.def.enhanced)+' stars='+d.mech.stars);
// the shower is colour-tiered now, so a 2-star cast drops the tier-2 palette
// rather than the single legacy 'meteor' sprite
const _isMeteor=(n)=>n==='meteor'||n.indexOf('meteor')===0;
let _m=0,_cols=new Set();
for(let i=0;i<40;i++){updateFight();for(const pr of projectiles)if(_isMeteor(pr.sprite)){_m++;_cols.add(pr.sprite);}}
check('enhanced neutral rains meteors',_m>=3,'meteors='+_m);
check('a 2-star shower uses more than one colour',_cols.size>1,[..._cols].join(','));
console.log('== matches to KO ==');
for(const opp of ['mega','deka','ryusoul']){
  mkMatch('shishi',opp);players.forEach(p=>p.cpu=true);
  let f=0,err=null;while(winner===-1&&f<25000){try{updateFight();drawFightScreen();}catch(e){err=(e&&e.stack||String(e));break;}f++;}
  check('shishi vs '+opp+' clean to KO',!err&&winner!==-1,err?err.split('\n')[0]:('f='+f+' w='+winner));
}
console.log(fails?('\n'+fails+' FAILED'):'\nALL SHISHI CHECKS PASSED');process.exit(fails?1:0);
}));
