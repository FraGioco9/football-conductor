import assert from 'node:assert/strict';
import test from 'node:test';
import {spawnSync} from 'node:child_process';
import {FLARE_DEMONYMS,composeFlarePortraitPrompt,flarePortraitRequest} from '../backend/src/player-portrait-flare.mjs';
import {buildFamilyV42PortraitSnapshotForPlayer} from '../backend/src/player-portrait-family-v42.mjs';
import {buildV43PortraitSnapshotForPlayer,renderV43PortraitPromptFromSnapshot} from '../backend/src/player-portrait-v43.mjs';
import {COUNTRY_NAMES,V4_BODY_ARCHETYPES} from '../backend/src/player-portrait-core.mjs';
import {DIVERSE_V4_TRAIT_OPTIONS} from '../backend/src/player-portrait-diversity-v41.mjs';
import {checkPortraitPhoto,clearInvisibleResidue,encodeRgbaPng,generatePlayerPortrait} from '../tools/player-portrait-generation.mjs';
import {inspectPortraitPng} from '../tools/portrait-png-preflight.mjs';
import {auditV4Png} from '../tools/portrait-v4-qa.mjs';

// Synthetic player; no real D1 row or saved candidate.
const snapshot=await buildFamilyV42PortraitSnapshotForPlayer({id:7,name:'Sample Footballer',nationality:'ITA',
 secondary_nationality:null,initial_verified:true,attributes:{strength:73,speed:69,agility:82,stamina:64},
 name_origins:{first:'primary',last:'primary'}});
const width=768,height=1024;
function photo({residue=0,opaqueCorner=false}={}){
 const pixels=Buffer.alloc(width*height*4,0);
 for(let i=3;i<pixels.length;i+=4)pixels[i]=residue;
 for(let y=14;y<height;y++)for(let x=86;x<=681;x++)pixels.set([150,110,90,255],(y*width+x)*4);
 if(opaqueCorner)pixels[3]=255;
 return encodeRgbaPng({width,height,pixels});
}
function harness({answer,start}={}){
 const calls=[],events=[];
 return {calls,events,
  provider:{generate:async request=>{events.push('provider');calls.push(request);return typeof answer==='function'?answer():answer}},
  progress:{start:async playerId=>{if(start)start();events.push('start '+playerId);return 'key-1'},
   finish:async key=>{events.push('finish '+key)}}};
}
const run=(h,check)=>generatePlayerPortrait({snapshot,provider:h.provider,progress:h.progress,check});
const once=['start 7','provider','finish key-1'];

test('wording reuses the saved traits and covers every country, body and trait option',()=>{
 assert.deepEqual(Object.keys(FLARE_DEMONYMS).sort(),Object.keys(COUNTRY_NAMES).sort());
 const seen=override=>composeFlarePortraitPrompt({...snapshot,...override});
 for(const family_background of Object.keys(COUNTRY_NAMES))
  assert.ok(seen({family_background}).includes(`of ${FLARE_DEMONYMS[family_background]} family background`));
 for(const body_profile of V4_BODY_ARCHETYPES)assert.doesNotMatch(seen({body_profile}),/undefined/);
 for(const [trait,options] of Object.entries(DIVERSE_V4_TRAIT_OPTIONS)){
  const texts=new Set(options.map(value=>{
   const text=seen({appearance_traits:{...snapshot.appearance_traits,[trait]:value}});
   assert.doesNotMatch(text,/undefined|null|\[object/,trait+': '+value);
   return text;
  }));
  assert.equal(texts.size,new Set(options).size,trait+' options must stay distinguishable');
 }
});
test('wording special cases: bald, clean shaven, unmarked skin and the stocky body detail',()=>{
 const traits=changes=>composeFlarePortraitPrompt({...snapshot,appearance_traits:{...snapshot.appearance_traits,...changes}});
 assert.match(traits({hairLength:'bald'}),/Hair: none, a naturally bald scalp/);
 assert.match(traits({facialHair:'clean shaven'}),/He is clean shaven with smooth bare skin\./);
 assert.match(traits({facialHair:'short goatee'}),/He is not clean shaven: he has a short goatee\./);
 assert.doesNotMatch(traits({skinMark:'no conspicuous facial mark'}),/conspicuous|, \./);
 const stocky={...snapshot,body_profile:'sturdy',body_variation:'a broader, naturally stocky torso with a softly rounded waist'};
 assert.doesNotMatch(composeFlarePortraitPrompt(stocky),/Body detail/);
 assert.match(composeFlarePortraitPrompt({...stocky,body_variation:'long arms'}),/Body detail: long arms\./);
 assert.throws(()=>composeFlarePortraitPrompt({...snapshot,family_background:'XXX'}),/unsupported_flare_portrait_background/);
});
test('the request is fixed, repeatable and refuses altered traits',async()=>{
 const request=await flarePortraitRequest(snapshot);
 assert.deepEqual(request,await flarePortraitRequest(snapshot));
 assert.deepEqual({...request,prompt:''},{prompt:'',image_size:{width:768,height:1024},quality:'medium',
  background:'transparent',num_images:1,output_format:'png',sync_mode:true});
 assert.equal(request.prompt,composeFlarePortraitPrompt(snapshot));
 assert.match(request.prompt,/early twenties/);
 const other=DIVERSE_V4_TRAIT_OPTIONS.eyeColor.find(x=>x!==snapshot.appearance_traits.eyeColor);
 await assert.rejects(flarePortraitRequest({...snapshot,appearance_traits:{...snapshot.appearance_traits,eyeColor:other}}),TypeError);
});
test('only invisible residue is emptied; visible pixels stay as generated',()=>{
 assert.equal(auditV4Png(photo({residue:1})).status,'FAIL');
 assert.equal(auditV4Png(clearInvisibleResidue(photo({residue:2}))).status,'PASS');
 const read=png=>inspectPortraitPng(png,{includePixels:true}).pixels;
 assert.deepEqual(read(clearInvisibleResidue(photo())),read(photo()));
 assert.deepEqual(read(clearInvisibleResidue(photo({residue:3}))),read(photo({residue:3})));
});
test('a good photo is marked in progress, requested once and then released',async()=>{
 const webp=Buffer.from('synthetic-webp'),h=harness({answer:{png:photo()}});
 assert.deepEqual(await run(h,()=>({webp,report:{status:'PASS'}})),{state:'ready',reason:null,webp,report:{status:'PASS'}});
 assert.deepEqual(h.events,once);
});
test('a photo that fails a check is rejected, never retried',async()=>{
 const h=harness({answer:{png:photo({opaqueCorner:true})}}),result=await run(h);
 assert.deepEqual(h.events,once);
 assert.equal(result.state,'rejected');
 assert.match(result.reason,/nontransparent_corner/);
 assert.equal(result.webp,undefined);
});
test('provider errors and empty answers fail and release the player',async()=>{
 for(const [answer,reason] of [[()=>{throw new Error('timeout')},/timeout/],[{},/no_photo/],
  [{png:Buffer.alloc(0)},/no_photo/],[undefined,/no_photo/]]){
  const h=harness({answer}),result=await run(h);
  assert.deepEqual(h.events,once);
  assert.equal(result.state,'failed');
  assert.match(result.reason,reason);
 }
});
test('no provider call when a photo is already in progress or the traits are not canonical',async()=>{
 const h=harness({start:()=>{throw new Error('already_in_progress')}});
 await assert.rejects(run(h),/already_in_progress/);
 assert.deepEqual(h.events,[]);
 const altered=harness();
 await assert.rejects(generatePlayerPortrait({snapshot:{...snapshot,body_profile:'giant'},
  provider:altered.provider,progress:altered.progress}),TypeError);
 assert.deepEqual(altered.events,[]);
});
test('the shirt check refuses photos whose shirt cannot be recoloured',()=>{
 const convert=()=>({webp:Buffer.from('x'),report:{status:'PASS'}});
 assert.equal(checkPortraitPhoto(photo(),{convert,garment:()=>({ok:true})}).report.status,'PASS');
 assert.throws(()=>checkPortraitPhoto(photo(),{convert,garment:()=>({ok:false,problems:['no skin found']})}),/portrait_shirt_not_editable: no skin found/);
});
test('real FFmpeg conversion works from the cleaned photo',t=>{
 if(spawnSync('ffmpeg',['-version'],{stdio:'ignore'}).error?.code==='ENOENT'){t.skip('FFmpeg unavailable');return;}
 const {webp,report}=checkPortraitPhoto(photo({residue:1}),{garment:()=>({ok:true})});
 assert.equal(report.status,'PASS');
 assert.equal(webp.readUInt32LE(4)+8,webp.length);
});

test('V4.3 reuses the existing provider-neutral request envelope, with its exact canonical prompt',async()=>{
 const newSnapshot=await buildV43PortraitSnapshotForPlayer({id:6445,nationality:'ITA',attributes:{strength:73,speed:69,agility:82,stamina:64},name_origins:{first:'primary',last:'primary'}});
 const req=await flarePortraitRequest(newSnapshot);
 assert.equal(req.prompt,await renderV43PortraitPromptFromSnapshot(newSnapshot));
 assert.deepEqual({...req,prompt:''},{...await flarePortraitRequest(snapshot),prompt:''});
 assert.doesNotMatch(req.prompt,/undefined|null|\[object/);
 for(const invalid of [{...newSnapshot,prompt_version:'player-portrait-v4.2'},
  {...newSnapshot,appearance_fingerprint:'0000000000000000'},
  {...newSnapshot,appearance_traits:{...newSnapshot.appearance_traits,face:'forged'}}])
  await assert.rejects(flarePortraitRequest(invalid),TypeError);
});
