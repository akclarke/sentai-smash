// HurricaneRed integration test -- reuses the smoke_test browser stubs.
'use strict';
const fs=require('fs'), path=require('path'), vm=require('vm');
const noop=()=>{};
function makeCtx(){return new Proxy({canvas:{}},{get(t,k){
  if(k==='createLinearGradient'||k==='createRadialGradient')return()=>({addColorStop:noop});
  if(k==='measureText')return()=>({width:10});
  if(k==='getImageData')return(x,y,w,h)=>({data:new Uint8ClampedArray(Math.max(4,w*h*4)),width:w,height:h});
  if(k in t)return t[k]; return noop;},set(t,k,v){t[k]=v;return true;}});}
const listeners={};
global.window=global;
global.addEventListener=(e,f)=>{(listeners[e]=listeners[e]||[]).push(f);};
global.removeEventListener=noop; global.requestAnimationFrame=noop;
Object.defineProperty(global,'navigator',{value:{getGamepads:()=>[]},configurable:true});
global.document={getElementById:()=>({getContext:()=>makeCtx(),width:1280,height:720,style:{}}),
  createElement:()=>({getContext:()=>makeCtx(),width:0,height:0,style:{}}),addEventListener:noop};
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
  const check=(n,c)=>{ if(c) console.log('  ok  '+n); else {console.log('  FAIL '+n); fails++;} };
  const HI = ROSTER.indexOf('hurricane');

  console.log('== assets ==');
  check('hurricane in ROSTER', HI >= 0);
  check('atlas loaded', !!atlases.hurricane);
  const need=['idle','walk','run','jump','light1','light2','light3','heavy','crouchatk',
              'nair','fair','bair','uair','dair','ballcast','gunfire','kstrike','spin',
              'stance','stockpose','block','hurt','win'];
  check('all 23 kit anims sliced', need.every(a=>atlases.hurricane.data.anims[a] && atlases.hurricane.data.anims[a].length));
  check('ninja fx loaded', ['huball','huballbig','hufire','hulog','hulogburst','huswirl'].every(n=>fxSprites[n]));
  check('palette skins present', skinsFor('hurricane').length > 0);

  console.log('== kit wiring ==');
  const c = CHARS.hurricane;
  check('mech is ninja', c.mech === 'ninja');
  check('dirkit routing enabled', c.dirkit === true);
  check('SIDE+X is Hurricane Ball', c.side.name === 'HURRICANE BALL');
  check('full-bank upgrade exists', !!c.sideBig);
  check('X is Dry Gun', c.neutral.name === 'DRY GUN');
  check('DOWN+X is Kawarimi', c.downspec.name === 'HAYATE KAWARIMI' && c.downspec.counter === true);
  check('UP+X is Rising Cyclone', c.upspec.name === 'RISING CYCLONE');
  check('has 3-hit combo', Array.isArray(c.combo) && c.combo.length === 3);
  check('has full air kit', ['n','f','b','u','d'].every(k=>c.airs[k]));

  console.log('== in-match behaviour ==');
  fighterCount=2; mode='watch'; cursors=[HI,0,0,0]; locked=[true,true,true,true];
  skinSel=[-1,-1,-1,-1]; startFight();
  const hr=players[0];
  players.forEach(p=>p.cpu=true);
  check('hurricane spawned', hr.charId==='hurricane');
  check('starts at 0 stocks', (hr.mech.stocks||0)===0);

  const dirInp=(d)=>Object.assign(emptyInput(), d);
  const reset=()=>{ hr.atk=null; hr.hitstun=0; hr.dodge=null; hr.stunT=0; hr.counterT=0;
                    hr.spCool=0; hr.spCool2=0; hr.spCool3=0; hr.spCoolU=0; hr.grounded=true; };

  // SHIELD+C wind dash
  hr.invuln=0; hr.mech.cool=0; reset();
  const x0=hr.x; const dashed=mechAction(hr);
  check('wind dash moves him', dashed && Math.abs(hr.x-x0)>60);
  check('wind dash grants i-frames', hr.invuln>0);

  // DOWN+X kawarimi spends a stock
  reset(); hr.mech.stocks=2;
  const okKawa = dirSpecial(hr, dirInp({down:true}));
  check('kawarimi consumes a stock', okKawa && hr.mech.stocks===1 && hr.counterT>0);
  reset(); hr.mech.stocks=0;
  check('kawarimi refused at 0 stocks', dirSpecial(hr, dirInp({down:true}))===false);

  // SIDE+X hurricane ball, and the 3-stock tornado upgrade
  reset(); hr.mech.stocks=0;
  check('hurricane ball fires at 0 stocks', dirSpecial(hr, dirInp({right:true}))===true);
  reset(); hr.mech.stocks=3;
  const big = dirSpecial(hr, dirInp({right:true}));
  check('full bank spends 2 for the tornado', big && hr.mech.stocks===1);

  // X dry gun, UP+X rising cyclone
  reset();
  check('dry gun fires', dirSpecial(hr, dirInp({}))===true);
  reset();
  check('rising cyclone fires', dirSpecial(hr, dirInp({up:true}))===true);

  console.log('== brawls ==');
  let err=null, kos=0;
  for(let opp=0; opp<ROSTER.length && !err; opp++){
    fighterCount=2; mode='watch'; cursors=[HI,opp,0,0]; locked=[true,true,true,true];
    startFight(); players.forEach(p=>p.cpu=true);
    let f=0;
    while(winner===-1 && f<25000){
      try{ updateFight(); drawFightScreen(); }catch(e){ err=ROSTER[opp]+': '+(e&&e.stack||e); break; }
      f++;
    }
    if(winner!==-1) kos++;
  }
  check('all 9 matchups ran clean', !err, err);
  if(err) console.log('     '+err.split('\n')[0]);
  check('all 9 matchups reached a KO', kos===ROSTER.length);

  // 4-player free-for-all
  let err4=null;
  fighterCount=4; mode='watch'; cursors=[HI,1,HI,4]; locked=[true,true,true,true];
  startFight(); players.forEach(p=>p.cpu=true);
  let f4=0;
  while(winner===-1 && f4<30000){
    try{ updateFight(); drawFightScreen(); }catch(e){ err4=(e&&e.stack||String(e)); break; }
    f4++;
  }
  check('4P free-for-all with 2 hurricanes', !err4 && winner!==-1);
  if(err4) console.log('     '+err4.split('\n')[0]);

  console.log('== screens ==');
  let errS=null;
  try{ screen='select'; for(const m of ['1p','2p','watch']){ mode=m; drawSelectScreen(); } }
  catch(e){ errS=e.message; }
  check('select screen renders '+ROSTER.length+' tiles', !errS, errS);
  // This was a second copy of the select layout formula, pinned to 4 columns and a
  // 9-fighter roster, and it had been failing unnoticed since the roster outgrew it.
  // Read the screen's own layout instead of re-deriving it.
  const bottom=selGridBottom();
  check('the last tile fits on screen (bottom '+bottom+' <= 720)', bottom<=720);
  check('the grid clears the bottom bar', bottom < SEL.BAR_Y);

  console.log(fails ? '\n'+fails+' FAILURES' : '\nALL CHECKS PASSED');
}
