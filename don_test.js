'use strict';
const fs=require('fs'),path=require('path'),vm=require('vm');const noop=()=>{};
function mk(){return new Proxy({canvas:{}},{get(t,k){if(k==='createLinearGradient'||k==='createRadialGradient')return()=>({addColorStop:noop});if(k==='measureText')return()=>({width:10});if(k==='getImageData')return(x,y,w,h)=>({data:new Uint8ClampedArray(Math.max(4,w*h*4)),width:w,height:h});if(k in t)return t[k];return noop;},set(t,k,v){t[k]=v;return true;}});}
global.window=global;global.addEventListener=noop;global.removeEventListener=noop;global.requestAnimationFrame=noop;
Object.defineProperty(global,'navigator',{value:{getGamepads:()=>[]},configurable:true});
global.document={getElementById:()=>({getContext:()=>mk(),width:1280,height:720,style:{}}),createElement:()=>({getContext:()=>mk(),width:0,height:0,style:{}}),addEventListener:noop};
global.fetch=()=>Promise.reject(new Error('x'));global.Image=class{constructor(){this.width=64;this.height=64;}set src(v){this._s=v;if(this.onload)setImmediate(()=>this.onload());}get src(){return this._s;}};
vm.runInThisContext(fs.readFileSync('atlases.js','utf8'));vm.runInThisContext(fs.readFileSync('game.js','utf8'));
setImmediate(()=>setImmediate(()=>{
let fails=0;const check=(n,c,x)=>{if(c)console.log('  ok  '+n);else{console.log('  FAIL '+n+(x?' :: '+x:'')); fails++;}};
console.log('== Don forms & atlases ==');
check('don in ROSTER',ROSTER.includes('don'));
check('donr NOT in select roster',!ROSTER.includes('donr'));
check('both atlases loaded',!!atlases['don']&&!!atlases['donr']);
for(const id of ['don','donr']){const A=atlases[id].data.anims;const need=['idle','walk','run','light1','heavy','nair','inu','saru','kiji','oni','block','hurt'];
  check(id+' has required anims',need.every(k=>A[k]&&A[k].length),need.filter(k=>!(A[k]&&A[k].length)).join(','));
  let sl=[];for(const k in A)for(const f of A[k])if(f.w<12||f.h<14)sl.push(k+' '+f.w+'x'+f.h);
  check(id+' no slivers',sl.length===0,sl.slice(0,4).join('|'));}
check('avataro FX loaded',['inushuriken','sarushock','robogear','inudisc','sarushock2','kishin'].every(n=>fxSprites[n]),'missing '+['inushuriken','sarushock','robogear','inudisc','sarushock2','kishin'].filter(n=>!fxSprites[n]).join(','));
function mkMatch(a,b){fighterCount=2;mode='watch';cursors=[ROSTER.indexOf(a),ROSTER.indexOf(b),0,0];locked=[1,1,1,1];skinSel=[-1,-1,-1,-1];startFight();players.forEach(p=>p.cpu=false);}
mkMatch('don','mega');for(let i=0;i<200;i++)updateFight();
let d=players[0];
console.log('== combo + Inubrother projectile ==');
d.atk=null;d.hitstun=0;d.grounded=true;startCombo(d);check('combo starts',d.atk&&d.anim==='light1',d.anim);
d.atk=null;d.spCool=0;d.hitstun=0;d.grounded=true;d.invuln=0;startAttack(d,'special',d.c.neutral);
let saw=false;for(let i=0;i<50;i++){updateFight();if(projectiles.some(pr=>pr.sprite==='inushuriken'))saw=true;}
check('Inubrother Barrage throws shuriken',saw);
console.log('== Avataro Change transform ==');
d=players[0];d.charId='don';d.c=CHARS['don'];d.mech.meter=0;d.mech.cool=0;
feedInstall(d,60);feedInstall(d,60);check('gauge charges to 100',d.mech.meter===100);
check('starts as Momotaro',d.charId==='don'&&d.c.name==='DON MOMOTARO');
d.atk=null;d.hitstun=0;d.dodge=null;d.stunT=0;d.grounded=true;
const t1=mechAction(d);
check('R-SHIFT at full transforms to Robotaro',t1&&d.charId==='donr'&&d.c.name==='DON ROBOTARO',d.charId);
check('gauge reset after change',d.mech.meter===0);
check('renders from donr atlas now',!!atlases[d.charId]);
check('refuse transform under full meter',mechAction(d)===false);
// top form gattai nova
d.mech.meter=100;d.atk=null;d.hitstun=0;d.dodge=null;d.stunT=0;
const t2=mechAction(d);
check('top form full gauge = Gattai nova',t2&&d.charId==='donr'&&d.mech.meter===0);
console.log('== respawn reverts form ==');
d.charId='donr';d.c=CHARS['donr'];respawn(d);
check('respawn reverts to Momotaro',d.charId==='don'&&d.c.name==='DON MOMOTARO');
console.log('== matches to KO ==');
for(const opp of ['mega','deka','shishi']){
  mkMatch('don',opp);players.forEach(p=>p.cpu=true);
  let f=0,err=null;while(winner===-1&&f<25000){try{updateFight();drawFightScreen();}catch(e){err=(e&&e.stack||String(e));break;}f++;}
  check('don vs '+opp+' clean to KO',!err&&winner!==-1,err?err.split('\n')[0]:('f='+f));
}
console.log(fails?('\n'+fails+' FAILED'):'\nALL DON CHECKS PASSED');process.exit(fails?1:0);
}));
