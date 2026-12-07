'use strict';
const fs=require('fs'),vm=require('vm');const noop=()=>{};
function mk(){return new Proxy({canvas:{}},{get(t,k){if(k==='createLinearGradient'||k==='createRadialGradient')return()=>({addColorStop:noop});if(k==='measureText')return()=>({width:10});if(k==='getImageData')return(x,y,w,h)=>({data:new Uint8ClampedArray(Math.max(4,w*h*4)),width:w,height:h});if(k in t)return t[k];return noop;},set(t,k,v){t[k]=v;return true;}});}
global.window=global;global.addEventListener=noop;global.removeEventListener=noop;global.requestAnimationFrame=noop;
Object.defineProperty(global,'navigator',{value:{getGamepads:()=>[]},configurable:true});
global.document={getElementById:()=>({getContext:()=>mk(),width:1280,height:720,style:{}}),createElement:()=>({getContext:()=>mk(),width:0,height:0,style:{}}),addEventListener:noop};
global.fetch=()=>Promise.reject(new Error('x'));global.Image=class{constructor(){this.width=64;this.height=64;}set src(v){this._s=v;if(this.onload)setImmediate(()=>this.onload());}get src(){return this._s;}};
vm.runInThisContext(fs.readFileSync('atlases.js','utf8'));vm.runInThisContext(fs.readFileSync('game.js','utf8'));
setImmediate(()=>setImmediate(()=>{
let fails=0;const check=(n,c,x)=>{if(c)console.log('  ok  '+n);else{console.log('  FAIL '+n+(x?' :: '+x:'')); fails++;}};

console.log('== FREEZE FIX: two (and four) Don select ==');
// the original hang was a synchronous infinite loop in assignSkins; a timeout proves termination
function timed(fn,ms){const end=Date.now()+ms;let done=false;fn();done=true;return done && Date.now()<=end+50;}
fighterCount=2;cursors=[ROSTER.indexOf('don'),ROSTER.indexOf('don'),0,0];skinSel=[-1,-1,-1,-1];
check('two Don assignSkins returns (no hang)',timed(()=>assignSkins(),1000));
// by name, not by index -- the roster has grown twice since this was written and slot
// 13 is DekaRed now, which quietly turned three cameo checks into tests of the wrong fighter
const DON=ROSTER.indexOf('don');
fighterCount=4;cursors=[DON,DON,DON,DON];skinSel=[-1,-1,-1,-1];
check('four Don assignSkins returns (no hang)',timed(()=>assignSkins(),1000));
// full match start with two Don CPUs, run frames
fighterCount=2;mode='watch';cursors=[DON,DON,0,0];locked=[1,1,1,1];skinSel=[-1,-1,-1,-1];
let err=null;try{startFight();players.forEach(p=>p.cpu=true);for(let i=0;i<400;i++){updateFight();drawFightScreen();}}catch(e){err=e.stack||String(e);}
check('two-Don CPU match runs 400 frames, no crash',!err,err&&err.split('\n')[0]);

console.log('== COMPANION CAMEOS spawn + draw untinted ==');
check('companion fx frames loaded',['inubro0','inubro1','sarubro0','sarubro3','onisis0','onisis1'].every(n=>fxSprites[n]));
function freshDon(){fighterCount=2;mode='watch';cursors=[DON,ROSTER.indexOf('mega'),0,0];locked=[1,1,1,1];skinSel=[-1,-1,-1,-1];startFight();players.forEach(p=>p.cpu=false);for(let i=0;i<200;i++)updateFight();return players[0];}
// neutral -> inu cameo
let d=freshDon();cameos.length=0;d.atk=null;d.spCool=0;d.hitstun=0;d.grounded=true;d.invuln=0;
startAttack(d,'special',d.c.neutral);
check('neutral special spawns Inu cameo',cameos.length===1&&cameos[0].frames.includes('inubro0'));
// side -> saru cameo
d=freshDon();cameos.length=0;d.atk=null;d.spCool3=0;d.hitstun=0;d.grounded=true;d.invuln=0;
startAttack(d,'sspecial',d.c.side);
check('side special spawns Saru cameo',cameos.length===1&&cameos[0].frames.includes('sarubro0'));
// down -> oni cameo (the previously-missing figure)
d=freshDon();cameos.length=0;d.atk=null;d.spCool2=0;d.hitstun=0;d.grounded=true;d.invuln=0;
startAttack(d,'special2',d.c.downspec);
check('down special spawns Oni Sister cameo',cameos.length===1&&cameos[0].frames.includes('onisis0'));
// cameo expires by itself and can be drawn without throwing
let derr=null;try{for(let i=0;i<60;i++){updateCameos();drawCameos();}}catch(e){derr=e.stack;}
check('cameo updates+draws then clears',!derr&&cameos.length===0,derr&&derr.split('\n')[0]);

console.log('== ROBOTARO cameos: mecha-upgraded, distinct from Momotaro ==');
check('robo companion fx frames loaded',['rinu0','rinu1','rsaru0','rsaru2','roni0','roni1'].every(n=>fxSprites[n]));
function freshRobo(){const p=freshDon();p.charId='donr';p.c=CHARS['donr'];p.pal=skinPal('donr',p.c.pal,p.skin);return p;}
let r=freshRobo();cameos.length=0;r.atk=null;r.spCool=0;r.hitstun=0;r.grounded=true;r.invuln=0;
startAttack(r,'special',r.c.neutral);
check('Robotaro neutral spawns mecha-Inu cameo',cameos.length===1&&cameos[0].frames.includes('rinu0'));
r=freshRobo();cameos.length=0;r.atk=null;r.spCool3=0;r.hitstun=0;r.grounded=true;r.invuln=0;
startAttack(r,'sspecial',r.c.side);
check('Robotaro side spawns mecha-Saru cameo',cameos.length===1&&cameos[0].frames.includes('rsaru0'));
r=freshRobo();cameos.length=0;r.atk=null;r.spCool2=0;r.hitstun=0;r.grounded=true;r.invuln=0;
startAttack(r,'special2',r.c.downspec);
check('Robotaro down spawns mecha-Oni cameo',cameos.length===1&&cameos[0].frames.includes('roni0'));
check('Robotaro cameos differ from Momotaro cameos',CHARS['donr'].neutral.cameo!==CHARS['don'].neutral.cameo);

console.log('== CPU Avataro Change: CPU transforms on its own ==');
// give a CPU Don a full gauge and let cpuThink drive it through mechAction
fighterCount=2;mode='watch';cursors=[DON,ROSTER.indexOf('mega'),0,0];locked=[1,1,1,1];skinSel=[-1,-1,-1,-1];startFight();
players.forEach(p=>p.cpu=true);
for(let i=0;i<200;i++)updateFight();      // settle past countdown
let cd=players[0];cd.charId='don';cd.c=CHARS['don'];cd.mech.meter=100;cd.atk=null;cd.grounded=true;
// place foe in range so grounded/adx conditions in cpuThink are satisfiable
players[1].x=cd.x+120;players[1].y=cd.y;
let transformed=false;for(let i=0;i<600 && !transformed;i++){updateFight();if(players[0].charId==='donr')transformed=true;}
check('CPU Don transforms Momotaro->Robotaro unaided',transformed);
console.log(fails?('\n'+fails+' FAILED'):'\nALL NEW-MECHANIC CHECKS PASSED');process.exit(fails?1:0);
}));
