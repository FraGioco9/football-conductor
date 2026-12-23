import assert from 'node:assert/strict';
import test from 'node:test';
import {createHash} from 'node:crypto';
import {spawnSync} from 'node:child_process';
import {FLARE_DEMONYMS,FLARE_PROMPT_VERSION,composeFlarePortraitPrompt,flarePortraitRequest} from '../backend/src/player-portrait-flare.mjs';
import {buildFamilyV42PortraitSnapshotForPlayer} from '../backend/src/player-portrait-family-v42.mjs';
import {COUNTRY_NAMES,V4_BODY_ARCHETYPES} from '../backend/src/player-portrait-core.mjs';
import {DIVERSE_V4_TRAIT_OPTIONS} from '../backend/src/player-portrait-diversity-v41.mjs';
import {checkPortraitPhoto,clearInvisibleResidue,encodeRgbaPng,generatePlayerPortrait} from '../tools/player-portrait-generation.mjs';
import {inspectPortraitPng} from '../tools/portrait-png-preflight.mjs';
import {auditV4Png} from '../tools/portrait-v4-qa.mjs';

const sha=value=>createHash('sha256').update(value).digest('hex');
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
  provider:{name:'fake',generate:async request=>{events.push('provider');calls.push(request);return typeof answer==='function'?answer():answer}},
  log:{start:async entry=>{events.push('start');if(start)start();events.push(entry);return 'key-1'},
   finish:async(key,outcome)=>{events.push('finish');events.push({key,...outcome})}}};
}
const run=(h,check)=>generatePlayerPortrait({snapshot,worldGeneration:3,actorId:'owner',provider:h.provider,log:h.log,check});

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
test('a good photo is logged before the call, requested once and closed as ready',async()=>{
 const png=photo(),webp=Buffer.from('synthetic-webp'),h=harness({answer:{png,billedMicrousd:36000}});
 const result=await run(h,()=>({webp,report:{status:'PASS'}}));
 assert.deepEqual(h.events.filter(x=>typeof x==='string'),['start','provider','finish']);
 assert.equal(h.calls.length,1);
 assert.deepEqual(h.events[1],{worldGeneration:3,playerId:7,provider:'fake',promptVersion:FLARE_PROMPT_VERSION,
  promptSha256:sha(h.calls[0].prompt),actorId:'owner'});
 assert.deepEqual(h.events.at(-1),{key:'key-1',state:'ready',billedMicrousd:36000,sourceSha256:sha(png),webpSha256:sha(webp),reason:null});
 assert.equal(result.webp,webp);
});
test('a photo that fails a check is rejected with its cost, never retried',async()=>{
 const h=harness({answer:{png:photo({opaqueCorner:true}),billedMicrousd:36000}}),result=await run(h);
 assert.equal(h.calls.length,1);
 assert.equal(result.state,'rejected');
 assert.equal(result.billedMicrousd,36000);
 assert.match(result.reason,/nontransparent_corner/);
 assert.equal(result.webp,undefined);
});
test('provider errors and empty answers close as failed with an honest cost',async()=>{
 for(const [answer,reason,cost] of [[()=>{throw new Error('timeout')},/timeout/,null],
  [{billedMicrousd:36000},/no_photo/,36000],[{png:Buffer.alloc(0),billedMicrousd:-1},/no_photo/,null],[undefined,/no_photo/,null]]){
  const h=harness({answer}),result=await run(h);
  assert.equal(h.calls.length,1);
  assert.equal(result.state,'failed');
  assert.equal(result.billedMicrousd,cost);
  assert.match(result.reason,reason);
 }
});
test('no provider call when the log cannot open or the traits are not canonical',async()=>{
 const h=harness({start:()=>{throw new Error('log_unavailable')}});
 await assert.rejects(run(h),/log_unavailable/);
 assert.equal(h.calls.length,0);
 const altered=harness();
 await assert.rejects(generatePlayerPortrait({snapshot:{...snapshot,body_profile:'giant'},worldGeneration:3,actorId:'owner',
  provider:altered.provider,log:altered.log}),TypeError);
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
