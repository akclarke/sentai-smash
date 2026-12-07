const fs=require('fs'),path=require('path');
const m=JSON.parse(fs.readFileSync(path.join(__dirname,'animation_refinement_manifest.json'),'utf8'));
const req=['idle','walk','run','jumpstart','jumpapex','jumpfall','landing','light1','light2','light3','attack','crouchatk','heavy','nair','fair','bair','uair','dair','block','hurt','hurtheavy'];
for(const [id,keys] of Object.entries(m.engine_animation_keys)) for(const k of req) if(!keys.includes(k)) throw new Error(`${id}: missing ${k}`);
const g=fs.readFileSync(path.join(__dirname,'game.js'),'utf8');
if(!g.includes('const sideCd = p.c.souls ? p.spCoolS : p.spCool3;')) throw new Error('cooldown routing fix missing');
console.log('ANIMATION REFINEMENT CHECKS PASSED');
