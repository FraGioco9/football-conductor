import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import {V43_TRAITS,V43_STYLES,V43_STYLE_COUNT,V43_OPTION_COUNT,V43_BALD,V43_BODY_VARIANTS,V43_TRAIT_KEYS} from '../backend/src/player-portrait-v43-catalog.mjs';
import {buildV43PortraitSnapshotForPlayer,renderV43PortraitPromptFromSnapshot,
 renderVersionedAppearancePrompt,compatibleV43Styles,compatibleV43Jaw,compatibleV43Chin,
 validateV43PortraitSnapshot,V43_SCHEMA_VERSION,V43_PROMPT_VERSION} from '../backend/src/player-portrait-v43.mjs';
import {buildFamilyV42PortraitSnapshotForPlayer,renderFamilyV42PortraitPromptFromSnapshot} from '../backend/src/player-portrait-family-v42.mjs';
import {approvedDevPortraitSha256} from '../tools/approved-dev-portraits.mjs';

const counts={face:20,cheekFullness:10,complexion:16,eyeColor:12,eyeShape:14,eyeSpacing:7,
 eyebrows:16,noseBridge:12,noseTip:12,jaw:12,chin:10,forehead:10,mouth:10,lips:10,ears:12,
 hairLength:5,hairTexture:12,hairColor:18,hairDensity:8,hairline:10,facialHair:22,skinTexture:10,skinMark:18};
const tags=(axis,value)=>V43_TRAITS[axis].find(row=>row[0]===value)?.[2];
const player=(id,extra={})=>({id,nationality:'ITA',secondary_nationality:null,
 name_origins:{first:'unknown',last:'unknown'},attributes:{strength:58,speed:58,stamina:58,agility:58},...extra});
const add=(map,value)=>map.set(value,(map.get(value)??0)+1);
function histogram(axis,distribution,total,tolerance=2){
 for(const [key,expected] of Object.entries(distribution)){
  const observed=100*(axis.get(key)??0)/total;
  assert.ok(Math.abs(observed-expected)<=tolerance,key+': '+observed+'% vs '+expected+'%');
 }
}

test('complete V4.3 catalog: positive weights, 376 distinct options and all compatible style pools',()=>{
 assert.equal(V43_TRAIT_KEYS.length,24);
 assert.equal(V43_STYLE_COUNT,90);
 assert.equal(V43_OPTION_COUNT,376);
 assert.deepEqual(Object.keys(V43_TRAITS),Object.keys(counts));
 for(const [key,rows] of Object.entries(V43_TRAITS)){
  assert.equal(rows.length,counts[key],key);
  assert.equal(new Set(rows.map(r=>r[0])).size,rows.length,key);
  assert.ok(rows.every(r=>typeof r[0]==='string'&&Number.isFinite(r[1])&&r[1]>0),key);
  assert.ok(Math.abs(rows.reduce((n,r)=>n+r[1],0)-100)<1e-8,key);
  assert.ok(Object.isFrozen(rows)&&rows.every(Object.isFrozen),key);
 }
 const styles=Object.values(V43_STYLES).flatMap(Object.values).flat();
 assert.equal(new Set([...styles,V43_BALD.hairStyle]).size,90);
 for(const length of Object.keys(V43_STYLES))
  for(const [texture] of V43_TRAITS.hairTexture)
   for(const [density] of V43_TRAITS.hairDensity)
    assert.ok(compatibleV43Styles(length,texture,density).length>0);
 for(const [face] of V43_TRAITS.face){
  const jaws=V43_TRAITS.jaw.filter(([jaw])=>compatibleV43Jaw(face,jaw));
  assert.ok(jaws.length>=3,face);
  for(const [jaw] of jaws)assert.ok(V43_TRAITS.chin.filter(([chin])=>compatibleV43Chin(face,jaw,chin)).length>=3);
 }
 assert.equal(compatibleV43Jaw('heart-shaped face','wide square jaw'),false);
 assert.equal(compatibleV43Chin('broad square face','wide square jaw','narrow tapered chin'),false);
 assert.ok(!compatibleV43Styles('medium','dense coils','sparse crown').some(x=>/afro|braids|cornrows|twists|high-top/.test(x)));
 assert.equal(V43_TRAITS.hairColor.filter(r=>r[2]==='dyed').reduce((n,r)=>n+r[1],0),5);
 assert.equal(Object.keys(V43_BODY_VARIANTS).length,5);
 assert.ok(Object.values(V43_BODY_VARIANTS).every(rows=>rows.length===4));
});

test('V4.3 freezes canonical traits independently of passport, names and changing gameplay attributes',async()=>{
 const p=player(6445),a=await buildV43PortraitSnapshotForPlayer(p),b=await buildV43PortraitSnapshotForPlayer(p);
 assert.deepEqual(a,b);
 assert.equal(a.schema_version,V43_SCHEMA_VERSION);assert.equal(a.prompt_version,V43_PROMPT_VERSION);
 assert.equal(a.identity_version,3);
 const other=await buildV43PortraitSnapshotForPlayer(player(6445,{nationality:'BRA',secondary_nationality:'NGA',
  name_origins:{first:'secondary',last:'primary'},attributes:{strength:88,speed:60,stamina:99,agility:60},age:38,club:'fake-club'}));
 assert.deepEqual(a.appearance_traits,other.appearance_traits);
 assert.equal(a.appearance_fingerprint,other.appearance_fingerprint);
 assert.equal(a.body_profile,'average-fit');assert.equal(other.body_profile,'muscular');
 const prompt=await renderV43PortraitPromptFromSnapshot(a);
 assert.equal(prompt,await renderVersionedAppearancePrompt(a));
 assert.match(prompt,/dark charcoal \(\#333333\)/);
 assert.match(prompt,/early twenties/);assert.match(prompt,/upper-mid thigh/);assert.match(prompt,/3:4 PNG/);
 for(const x of Object.values(a.appearance_traits))
  if(a.appearance_traits.hairLength!=='bald'||!x.startsWith('no '))assert.ok(prompt.toLowerCase().includes(x.toLowerCase())||x==='naturally bald scalp',x);
 for(const bad of [
  {...a,appearance_fingerprint:'0000000000000000'},
  {...a,appearance_traits:{...a.appearance_traits,face:'invented face'}},
  {...a,body_variation:'wrong body detail'},
  {...a,family_background:'ENG'},
  {...a,identity_version:2},
  {...a,prompt_version:'player-portrait-v4.2'},
  {...a,unknown:true}
 ])await assert.rejects(()=>validateV43PortraitSnapshot(bad),/invalid_v43_snapshot|noncanonical_v43_snapshot/);
 await assert.rejects(()=>renderVersionedAppearancePrompt({schema_version:'forged',prompt_version:'forged'}),/unsupported_appearance_snapshot_version/);
});

test('5,622 isolated new-ID profiles have deterministic, compatible and visibly diverse descriptions',async()=>{
 const n=5622,full=new Set(),fingerprints=new Set(),salient=new Map(),lengths=new Map(),beards=new Map(),faceGroups=new Map();
 const observed=Object.fromEntries(Object.keys(V43_TRAITS).map(key=>[key,new Set()]));
 const styleSet=new Set();
 let dyed=0,nonbald=0;
 // Chunked concurrency avoids launching tens of thousands of promises at once.
 for(let start=6445;start<6445+n;start+=48){
  const batch=await Promise.all(Array.from({length:Math.min(48,6445+n-start)},(_,i)=>
   buildV43PortraitSnapshotForPlayer(player(start+i))));
  for(const s of batch){
   const t=s.appearance_traits;
   assert.deepEqual(Object.keys(t),V43_TRAIT_KEYS);
   assert.ok(compatibleV43Jaw(t.face,t.jaw)&&compatibleV43Chin(t.face,t.jaw,t.chin));
   add(lengths,t.hairLength);add(beards,tags('facialHair',t.facialHair));add(faceGroups,tags('face',t.face));
   for(const key of Object.keys(V43_TRAITS))observed[key].add(t[key]);
   if(t.hairLength==='bald'){
    for(const [key,value] of Object.entries(V43_BALD))assert.equal(t[key],value);
   }else{
    nonbald++;if(tags('hairColor',t.hairColor)==='dyed')dyed++;
    assert.ok(compatibleV43Styles(t.hairLength,t.hairTexture,t.hairDensity).includes(t.hairStyle));
   }
   styleSet.add(t.hairStyle);
   full.add(JSON.stringify(t));fingerprints.add(s.appearance_fingerprint);
   // Deliberately omit player ID, hash, and subtle details (pores, small scars,
   // etc.); uniqueness must hold in visually prominent feature descriptions.
   add(salient,JSON.stringify([t.face,t.complexion,t.eyeShape,t.hairLength,t.hairStyle,t.hairColor,t.facialHair]));
   if((s.player_id-6445)%127===0){
    assert.deepEqual(s,await buildV43PortraitSnapshotForPlayer(player(s.player_id)));
    await validateV43PortraitSnapshot(s);
   }
  }
 }
 assert.equal(full.size,n);assert.equal(fingerprints.size,n);
 assert.ok(salient.size/n>=.98,'salient trait combinations too concentrated');
 assert.ok(Math.max(...salient.values())<=4,'repeated salient cluster');
 histogram(lengths,{bald:4,'very short':18,short:36,medium:29,longer:13},n,2);
 histogram(beards,{shaven:30,light:25,short:24,long:9,moustache:6,other:6},n,2);
 histogram(faceGroups,{oval:32,round:18,square:17,rect:15,diamond:7,heart:6,pear:3,trap:2},n,2);
 assert.ok(Math.abs(100*dyed/nonbald-5)<=1.5,'dyed hair rate');
 for(const [key,rows] of Object.entries(V43_TRAITS)){
  for(const [value] of rows)assert.ok(observed[key].has(value),key+' option not represented: '+value);
 }
 assert.ok(styleSet.size>=85,'style diversity');
 console.log('V43_DIVERSITY_PASS '+JSON.stringify({players:n,distinctVisibleProfiles:full.size,
  distinctFingerprints:fingerprints.size,salientSignatures:salient.size,maxSalientCluster:Math.max(...salient.values()),
  styles:styleSet.size,hairLengths:Object.fromEntries(lengths),facialHair:Object.fromEntries(beards),
  faceGroups:Object.fromEntries(faceGroups),dyedNonbald:dyed,nonbald}));
});

test('historical V4.2 dispatch and all approved portrait assets remain compatible and byte-locked',async()=>{
 const entries=Object.entries(approvedDevPortraitSha256);
 assert.ok(entries.length>=266);
 for(const [id,expected] of entries){
  const bytes=await readFile(new URL('../assets/players/portraits/'+id+'.webp',import.meta.url));
  assert.equal(createHash('sha256').update(bytes).digest('hex'),expected,id);
  // Synthetic fixtures at the protected IDs, NOT claimed actual DEV snapshots.
  for(const version of [1,2]){
   const old=await buildFamilyV42PortraitSnapshotForPlayer(player(Number(id)),version);
   const frozen=JSON.stringify(old);
   assert.equal(await renderVersionedAppearancePrompt(old),await renderFamilyV42PortraitPromptFromSnapshot(old));
   assert.equal(JSON.stringify(old),frozen);
  }
 }
 console.log('V43_PROTECTED_ASSETS_PASS '+JSON.stringify({approvedAssets:entries.length,legacyVersions:[1,2]}));
});
