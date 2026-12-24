import test from 'node:test';
import assert from 'node:assert/strict';
import {V43_TRAITS} from '../backend/src/player-portrait-v43-catalog.mjs';
import {buildV43PortraitSnapshotForPlayer,renderV43PortraitPromptFromSnapshot} from '../backend/src/player-portrait-v43.mjs';
import {buildFamilyV42PortraitSnapshotForPlayer,renderFamilyV42PortraitPromptFromSnapshot} from '../backend/src/player-portrait-family-v42.mjs';
import {V44_ORIGIN_WEIGHTS,buildV44PortraitSnapshotForPlayer,originWeightedRows,renderV44PortraitPromptFromSnapshot,
 renderVersionedAppearancePrompt,validateV44PortraitSnapshot} from '../backend/src/player-portrait-v44.mjs';
import {FLARE_DEMONYMS,flarePortraitRequest} from '../backend/src/player-portrait-flare.mjs';

const primary={first:'primary',last:'primary'},secondary={first:'secondary',last:'secondary'};
const player=(id,nationality,extra={})=>({id,nationality,secondary_nationality:null,name_origins:primary,
 attributes:{strength:58,speed:58,stamina:58,agility:58},...extra});
const DARK=new Set(V43_TRAITS.complexion.slice(12).map(row=>row[0]));
const FAIR=new Set(V43_TRAITS.complexion.slice(0,7).map(row=>row[0]));
const LIGHT_EYES=new Set(['green eyes','gray-green eyes','blue-gray eyes','clear blue eyes','slate gray eyes','olive-green eyes']);
const tag=s=>V43_TRAITS.hairTexture.find(row=>row[0]===s.appearance_traits.hairTexture)?.[2];
const SIZE=1500;
async function cohort(nationality,extra){
 const rows=await Promise.all(Array.from({length:SIZE},(_,i)=>buildV44PortraitSnapshotForPlayer(player(10000+i,nationality,extra))));
 const share=check=>rows.filter(check).length/rows.length;
 return {dark:share(s=>DARK.has(s.appearance_traits.complexion)),fair:share(s=>FAIR.has(s.appearance_traits.complexion)),
  lightEyes:share(s=>LIGHT_EYES.has(s.appearance_traits.eyeColor)),coily:share(s=>tag(s)==='coily'),
  complexions:new Set(rows.map(s=>s.appearance_traits.complexion)).size};
}

test('origin weights cover every option, stay positive and keep 5% dyed hair',()=>{
 for(const [region,axes] of Object.entries(V44_ORIGIN_WEIGHTS)){
  assert.deepEqual(Object.keys(axes).sort(),['complexion','eyeColor','hairColor','hairTexture'],region);
  for(const [axis,weights] of Object.entries(axes)){
   const dyed=V43_TRAITS[axis].filter(row=>row[2]==='dyed');
   assert.equal(weights.length,V43_TRAITS[axis].length-dyed.length,region+' '+axis);
   assert.ok(weights.every(weight=>weight>0),region+' '+axis);
   assert.ok(Math.abs(weights.reduce((sum,weight)=>sum+weight,0)-(axis==='hairColor'?95:100))<1e-8,region+' '+axis);
  }
 }
 for(const code of Object.keys(FLARE_DEMONYMS))
  for(const [axis,rows] of Object.entries(originWeightedRows({nationality:code,secondary_nationality:null,family_background:code}))){
   assert.deepEqual(rows.map(row=>row[0]),V43_TRAITS[axis].map(row=>row[0]));
   assert.ok(Math.abs(rows.reduce((sum,row)=>sum+row[1],0)-100)<1e-8,code+' '+axis);
  }
});

test('visible features follow the nationality without making every player alike',async()=>{
 const [greek,nigerian,swedish,japanese]=await Promise.all(['GRE','NGA','SWE','JPN'].map(code=>cohort(code)));
 assert.ok(greek.dark<.06&&greek.coily<.04,JSON.stringify(greek));
 assert.ok(nigerian.dark>.75&&nigerian.fair<.06&&nigerian.coily>.7,JSON.stringify(nigerian));
 assert.ok(swedish.fair>.7&&swedish.lightEyes>.35,JSON.stringify(swedish));
 assert.ok(japanese.dark<.03&&japanese.lightEyes<.04&&japanese.coily<.03,JSON.stringify(japanese));
 for(const group of [greek,nigerian,swedish])assert.ok(group.complexions>=12,JSON.stringify(group));
});

test('the second nationality changes the features, more when the names come from it',async()=>{
 const [alone,minor,main]=await Promise.all([cohort('GRE'),
  cohort('GRE',{secondary_nationality:'NGA'}),cohort('GRE',{secondary_nationality:'NGA',name_origins:secondary})]);
 assert.ok(minor.dark>alone.dark+.1,JSON.stringify([alone,minor]));
 assert.ok(main.dark>minor.dark+.2,JSON.stringify([minor,main]));
 const base={nationality:'GRE',secondary_nationality:'NGA',family_background:'GRE'};
 const mixed=originWeightedRows(base).complexion,{mediterranean,westCentralAfrica}=V44_ORIGIN_WEIGHTS;
 mixed.forEach((row,i)=>assert.ok(Math.abs(row[1]-(.85*mediterranean.complexion[i]+.15*westCentralAfrica.complexion[i]))<1e-9));
});

test('V4.4 is frozen, names the background and rejects forged snapshots',async()=>{
 const source=player(7398,'GRE',{secondary_nationality:'NGA'}),snapshot=await buildV44PortraitSnapshotForPlayer(source);
 assert.deepEqual(await buildV44PortraitSnapshotForPlayer(source),snapshot);
 assert.deepEqual((await buildV44PortraitSnapshotForPlayer({...source,attributes:{strength:90,speed:50,stamina:50,agility:50}})).appearance_traits,snapshot.appearance_traits);
 assert.deepEqual([snapshot.schema_version,snapshot.prompt_version,snapshot.identity_version],['player-portraits-v7','player-portrait-v4.4',4]);
 const stored=JSON.parse(JSON.stringify(snapshot)),prompt=await renderV44PortraitPromptFromSnapshot(stored);
 const other=snapshot.family_background==='GRE'?'NGA':'GRE';
 assert.ok(prompt.includes(`of ${FLARE_DEMONYMS[snapshot.family_background]} family background with some ${FLARE_DEMONYMS[other]} heritage.`));
 assert.doesNotMatch(prompt,/do not infer|undefined|null|\[object/i);
 for(const key of ['complexion','eyeColor'])assert.ok(prompt.includes(snapshot.appearance_traits[key]));
 assert.equal((await flarePortraitRequest(stored)).prompt,prompt);
 const single=await renderV44PortraitPromptFromSnapshot(await buildV44PortraitSnapshotForPlayer(player(7398,'GRE')));
 assert.match(single,/of Greek family background\. /);
 for(const change of [{nationality:'SWE'},{secondary_nationality:null},{family_background:other},{identity_version:3},
  {prompt_version:'player-portrait-v4.3'},{appearance_fingerprint:'0000000000000000'},{extra:true},
  {appearance_traits:{...snapshot.appearance_traits,complexion:'forged'}}])
  await assert.rejects(validateV44PortraitSnapshot({...stored,...change}),TypeError,JSON.stringify(change));
});

test('earlier versions keep their own prompts',async()=>{
 const source=player(6445,'ITA'),v42=await buildFamilyV42PortraitSnapshotForPlayer(source,2),v43=await buildV43PortraitSnapshotForPlayer(source);
 assert.equal(await renderVersionedAppearancePrompt(v42),await renderFamilyV42PortraitPromptFromSnapshot(v42));
 assert.equal(await renderVersionedAppearancePrompt(v43),await renderV43PortraitPromptFromSnapshot(v43));
 await assert.rejects(renderVersionedAppearancePrompt({...v43,schema_version:'player-portraits-v7'}),TypeError);
});
