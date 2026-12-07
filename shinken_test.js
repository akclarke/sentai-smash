// ShinkenRed Mojikara sheet-swap test -- reuses the smoke_test browser stubs.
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
  const check=(n,c,d)=>{ if(c) console.log('  ok  '+n); else {console.log('  FAIL '+n+(d?'  '+d:'')); fails++;} };
  const SI = ROSTER.indexOf('shinken');
  const VAR = ['shinken_thunder','shinken_heart','shinken_warrior'];

  console.log('== Mojikara atlases ==');
  check('shinken in ROSTER', SI >= 0);
  check('base atlas loaded', !!atlases.shinken);
  check('three variant atlases loaded', VAR.every(id=>atlases[id]), VAR.filter(id=>!atlases[id]).join(','));

  // A variant must be able to stand in for the base atlas outright: same animation
  // names, or the fighter falls through to drawPlaceholder the moment a kanji lights.
  const baseAnims = Object.keys(atlases.shinken.data.anims);
  for (const id of VAR) {
    const A = atlases[id].data.anims;
    const missing = baseAnims.filter(a=>!(A[a] && A[a].length));
    check(id+' covers every base animation', missing.length===0, 'missing '+missing.join(','));
    check(id+' frames are all sane', Object.values(A).every(fr=>fr.every(f=>f.w>=10&&f.h>=10)));
    check(id+' anchors are per-frame', Object.values(A).every(fr=>fr.every(f=>typeof f.ax==='number')));
  }
  // Borrowed animations are base-sheet pixels, so they carry a compensating animScale.
  check('borrowed anims are rescaled to the base', VAR.every(id=>{
    const d=atlases[id].data;
    return ['walk','run','jump','jumpfall','block','hurt']
      .every(a=>Math.abs(d.scale*d.animScale[a] - atlases.shinken.data.scale) < 0.01);
  }));

  console.log('== KANJI table ==');
  check('four inscriptions', KANJI.length===4);
  check('fire draws from the base sheet', !KANJI[0].atlas);
  check('the other three name a sheet', KANJI.slice(1).every(k=>VAR.indexOf(k.atlas)>=0));

  console.log('== the tilt kit ==');
  const c = CHARS.shinken;
  check('forward tilt defined', !!c.sidetilt && c.sidetilt.anim === 'sidetilt');
  check('up tilt defined', !!c.uptilt && c.uptilt.anim === 'uptilt');
  check('dash attack defined', !!c.dashatk && c.dashatk.anim === 'dashatk');
  check('up smash defined', !!c.upsmash && c.upsmash.anim === 'upsmash');
  check('forward tilt commits to the forward smash', c.sidetilt.followUp === 'heavy');
  check('up tilt commits to the up smash', c.uptilt.followUp === 'upsmash');
  check('the smashes out-damage their tilts',
        c.heavy.dmg > c.sidetilt.dmg && c.upsmash.dmg > c.uptilt.dmg);
  check('every sheet draws all four', ['shinken'].concat(VAR).every(id=>
        ['sidetilt','uptilt','dashatk','upsmash'].every(a=>{
          const A = atlases[id].data.anims[a]; return A && A.length; })));
  // The tilt-into-smash CHAIN is opt-in and still nobody else's: `sidetilt` committing
  // to `heavy` and `uptilt` committing to `upsmash` is what makes it a kit rather than
  // two extra buttons. `uptilt` and `dashatk` on their own are no longer his alone --
  // ToQ #1, Zenkaizer, GaoRed and AbaRed all shipped with one or both as plain normals,
  // and asserting otherwise made this check fail on every fighter added after him.
  const others = ROSTER.filter(id=>id!=='shinken');
  check('no other fighter gained the tilt-into-smash chain',
        others.every(id=>!CHARS[id].sidetilt && !CHARS[id].upsmash),
        others.filter(id=>CHARS[id].sidetilt||CHARS[id].upsmash).join(','));

  console.log('== elemental FX ==');
  const FXBASE = ['shfire','shflame1','shrekka1','shrekka2','shring1','shring2','shtorn1','shtorn2'];
  for (const k of ['thunder','heart','warrior']) {
    const gone = FXBASE.filter(n=>!fxSprites[n+'_'+k]);
    check(k+' has its own set of eight', gone.length===0, 'missing '+gone.join(','));
  }

  console.log('== the swap ==');
  fighterCount=2; mode='watch'; cursors=[SI,0,0,0]; locked=[true,true,true,true];
  skinSel=[-1,-1,-1,-1]; startFight();
  const sr=players[0];
  players.forEach(p=>p.cpu=true);
  check('shinken spawned', sr.charId==='shinken');
  check('no kanji -> his own atlas', sr.mech.kanji===undefined && atlasIdFor(sr)==='shinken');

  const seen = [];
  for (let i=0;i<4;i++){
    sr.mech.meter = 100;
    check('R-SHIFT inscribes', mechAction(sr)===true);
    seen.push(atlasIdFor(sr));
  }
  check('cycling the kanji walks all four sheets',
        seen.join(',')==='shinken,shinken_thunder,shinken_heart,shinken_warrior',
        seen.join(','));
  check('inscribing costs 50 Mojikara', sr.mech.meter===50);

  // The sheet has to follow him through the things that reset a fighter.
  sr.mech.kanji = 3;
  check('warrior sheet selected', atlasIdFor(sr)==='shinken_warrior');
  const at = atlasOf(sr);
  check('atlasOf returns that atlas', at===atlases.shinken_warrior);
  check('sheetFor draws from it', sheetFor(sr)===atlases.shinken_warrior.img);
  respawn(sr);
  check('the inscription survives a respawn', atlasIdFor(sr)==='shinken_warrior');
  check('his effects follow the sheet', resolveFx(sr,'shrekka1')==='shrekka1_warrior');
  check('the glow follows the sheet', fxGlow(sr)===KANJI[3].col);
  sr.mech.kanji = 0;
  check('fire keeps the original effects', resolveFx(sr,'shrekka1')==='shrekka1');
  check('an effect with no variant falls back', resolveFx(sr,'kfire')==='kfire');

  console.log('== every animation resolves on every sheet ==');
  let bad = [];
  for (let k=0;k<4;k++){
    sr.mech.kanji=k;
    for (const a of baseAnims){
      sr.anim=a; sr.animT=7;
      const A=atlasOf(sr).data.anims[a];
      if(!A||!A.length) bad.push(KANJI[k].id+'/'+a);
    }
  }
  check('no animation falls through on any kanji', bad.length===0, bad.join(','));

  console.log('== the new inputs route ==');
  const tick=(n)=>{ for(let i=0;i<n;i++){ updateFight(); for(const k in pressed) pressed[k]=false; } };
  const reset=()=>{ sr.atk=null; sr.hitstun=0; sr.stunT=0; sr.dodge=null; sr.shielding=false;
                    sr.grounded=true; sr.vx=0; sr.combo=null; sr.anim='idle'; };
  const press=(d)=>{ const i=Object.assign(emptyInput(),d,{tapLight:true});
                     reset(); groundZ(sr,i); return sr.atk && sr.atk.def; };
  // mirror the routing the update loop uses, so this tests the branch order not a copy
  function groundZ(p, inp) {
    if (inp.down) startAttack(p,'light', zKit(p).crouchatk || zKit(p).light);
    else if (inp.up && zKit(p).uptilt) startAttack(p,'heavy', zKit(p).uptilt);
    else if ((inp.left||inp.right) && zKit(p).dashatk && Math.abs(p.vx) > p.c.speed*0.7)
      startAttack(p,'heavy', zKit(p).dashatk);
    else if ((inp.left||inp.right) && zKit(p).sidetilt) startAttack(p,'heavy', zKit(p).sidetilt);
    else if (inp.left||inp.right||inp.up) startAttack(p,'heavy');
    else if (p.c.combo) startCombo(p);
  }
  sr.mech.kanji = undefined;
  for (let i=0;i<180 && !sr.grounded;i++) tick(1);   // the respawn above left him falling
  check('he is on the floor to be tested', sr.grounded);
  check('▼+Z is the low sweep', press({down:true}) === c.crouchatk);
  check('▲+Z is the up tilt', press({up:true}) === c.uptilt);
  check('◀▶+Z standing is the forward tilt', press({right:true}) === c.sidetilt);
  reset(); sr.vx = sr.c.speed;                       // now at a run
  check('◀▶+Z running is the dash attack',
        (Object.assign(sr,{}), groundZ(sr, Object.assign(emptyInput(),{right:true})),
         sr.atk && sr.atk.def) === c.dashatk);
  check('neutral Z still opens the jab chain', press({}) === c.combo[0]);

  // hold the tilt, tap Z inside it, and the smash should come out on its own
  const chainOut = (tilt) => {
    reset(); startAttack(sr,'heavy', tilt);
    sr.atk.queued = true;                       // stand in for the buffered second press
    for (let i=0;i<60;i++) {
      tick(1);
      if (!sr.atk) return null;                 // it ended without committing
      if (sr.atk.def !== tilt) return sr.atk.def;
    }
    return 'never ended';
  };
  check('the forward tilt chains into the forward smash', chainOut(c.sidetilt) === c.heavy);
  check('the up tilt chains into the up smash', chainOut(c.uptilt) === c.upsmash);
  reset(); startAttack(sr,'heavy', c.sidetilt);
  for (let i=0;i<60 && sr.atk;i++) tick(1);          // no second press
  check('an unbuffered tilt just ends', sr.atk === null);

  console.log('== he still fights ==');
  sr.mech.kanji=1;
  let crashed=null;
  try { for(let i=0;i<600;i++){ if(i%90===0){ sr.mech.meter=100; mechAction(sr); } tick(1); } }
  catch(e){ crashed=e; }
  check('600 frames of brawl cycling kanji, no crash', !crashed, crashed&&crashed.message);

  console.log(fails? '\n'+fails+' CHECK(S) FAILED' : '\nALL CHECKS PASSED');
  process.exitCode = fails?1:0;
}
