import test from 'node:test';
import assert from 'node:assert/strict';
import {COUNTRIES} from '../../backend/src/players-generator-core.mjs';
import {assignHumanShare,bootstrapClubs,digest,matureReference,prepareNewPlayer,seasonalFactor} from './genesis.mjs';

const C=globalThis.ECOV2,E=globalThis.ECOV2_EXT;
const seed=52841542;
const countries=['IT','ENG','ES','DE','FR','PT','NL','BR'];
const roles={GK:3,RB:1,CB:4,LB:1,RWB:1,LWB:1,DM:2,CM:2,AM:1,RM:1,LM:1,RW:1,LW:1,ST:3};

test('D07/D01A checks all 320 opening ranks, status brackets and active membership',()=>{
 const clubs=bootstrapClubs();
 const byId=new Map(clubs.map(club=>[club.id,club]));
 assert.equal(byId.size,320);
 for(let id=1;id<=40;id++)for(const [index,country] of countries.entries()){
  const club=byId.get(country+'-'+id);
  const rank=(id-1)*countries.length+index+1;
  assert.equal(club.rank,rank);
  assert.equal(club.country,country);
  assert.equal(club.status,[16,48,112,208,320].findIndex(limit=>rank<=limit));
  assert.equal(club.coefficientHistory,undefined);
  if(!club.active)assert.equal(club.cash,0n);
 }
 for(const country of countries){
  const active=clubs.filter(club=>club.active&&club.country===country);
  for(const division of [1,2])assert.equal(active.filter(club=>club.division===division).length,16);
 }
 assert.equal(clubs.reduce((sum,club)=>sum+club.cash,0n),4960000000n);
});

test('D07/D02A-D02D checks all opening role, age and tier quotas',async()=>{
 const clubs=bootstrapClubs(),{slots}=await E.planSlots(seed,clubs);
 assert.equal(slots.length,5888);
 assert.equal(new Set(slots.map(slot=>slot.id)).size,5888);
 const byClub=new Map();
 for(const slot of slots){
  if(!byClub.has(slot.club))byClub.set(slot.club,[]);
  byClub.get(slot.club).push(slot);
 }
 for(const club of clubs){
  const roster=byClub.get(club.id)??[];
  assert.equal(roster.length,club.active?23:0);
  if(club.active)for(const [role,count] of Object.entries(roles)){
   assert.equal(roster.filter(slot=>slot.role===role).length,count,club.id+'/'+role);
  }
 }
 const ages=[236,236,236,235,235,448,448,447,447,447,354,353,353,353,353,151,151,147,140,51,39,21,6,1];
 assert.deepEqual(ages.map((_,i)=>slots.filter(slot=>slot.age===16+i).length),ages);
 const tiers=[[331,37,0,0,0],[22,662,52,0,0],[0,44,1325,103,0],[0,0,66,1987,155],[0,0,0,55,1049]];
 for(const [status,row] of tiers.entries()){
  assert.deepEqual(row.map((_,i)=>slots.filter(slot=>slot.status===status&&slot.tier===i+1).length),row);
 }
});

test('D07/D02B verifies bounded canonical opening samples and provenance for all primary roles',async()=>{
 const nationalityCodes=new Set(COUNTRIES.map(country=>country.code));
 const samples=Object.keys(roles).map((role,index)=>({
  id:'IT-1/'+String(index+1).padStart(3,'0'),club:'IT-1',age:16+index,role,tier:4,
 }));
 for(const [index,slot] of samples.entries()){
  const reference=await matureReference(seed,slot,index+1,65);
  const player=await prepareNewPlayer(seed,slot,index+1,'fixture-s0',reference);
  assert.equal(player.primaryRole,slot.role);
  assert.equal(player.age,slot.age);
  assert.equal(player.developmentAptitude,reference.aptitude);
  assert.equal(player.originTier,4);
  assert.equal(Object.keys(player.attributes).length,20);
  assert.ok(Object.values(player.attributes).every(value=>Number.isInteger(value)&&value>=1&&value<=(slot.age===16?95:99)));
  assert.ok(player.birthplace&&player.formationClubId);
  assert.ok(nationalityCodes.has(player.nationality));
  if(player.secondaryNationality!==null){
   assert.ok(nationalityCodes.has(player.secondaryNationality));
   assert.notEqual(player.secondaryNationality,player.nationality);
  }
  assert.ok(['left','right','both'].includes(player.foot));
  assert.ok(player.secondaryRoles.length<=5&&!player.secondaryRoles.includes(slot.role));
  assert.equal(new Set(player.secondaryRoles).size,player.secondaryRoles.length);
  if(slot.role==='GK')assert.deepEqual(player.secondaryRoles,[]);
  assert.equal(player.identityDigest,await digest(player.identityPayload));
  assert.equal(player.portraitDigest,await digest(player.portraitRef));
  assert.equal(player.provenancePayload.maturationDigest,await digest(reference));
  assert.equal(player.provenanceDigest,await digest(player.provenancePayload));
  assert.deepEqual(player.privateProgression.identity,{originGeneration:'fixture-s0',playerId:index+1});
  if(index===0){
   const same=await prepareNewPlayer(seed,slot,1,'fixture-s0',reference);
   assert.equal(await digest(same),await digest(player));
   await assert.rejects(matureReference(seed,slot,1,86),/age-16 target outside canonical generator domain/);
   await assert.rejects(prepareNewPlayer(seed,slot,1,'fixture-s0',{...reference,age:17}),/conditioned maturation reference/);
  }
 }
});

test('D07/D02E admits a mature profile above both age-16 generation limits',async()=>{
 const seed=1100082976, slot={id:'BR-2/003',club:'BR-2',age:30,role:'GK',tier:1};
 const initial=await matureReference(seed,{...slot,age:16},256,85);
 const reference=await matureReference(seed,slot,256,85);
 const starter=await prepareNewPlayer(seed,{...slot,age:16},256,'fixture-starter',initial);
 const player=await prepareNewPlayer(seed,slot,256,'fixture-mature',reference);
 assert.equal(reference.target,97);
 assert.equal(Math.round(player.initialSuitability),97);
 assert.ok(Object.values(player.attributes).some(value=>value>95));
 assert.ok(Object.entries(player.attributes).every(([key,value])=>value>=starter.attributes[key]&&value<=99));
 assert.deepEqual(player.privateProgression.identity,{originGeneration:'fixture-mature',playerId:256});
 assert.equal(player.provenancePayload.maturationDigest,await digest(reference));
 await assert.rejects(prepareNewPlayer(seed,slot,256,'fixture-mature',{...reference}),/conditioned maturation reference/);
});

test('D07/D02G checks opening contract durations and unsponsored salary anchors',async()=>{
 const {slots}=await E.planSlots(seed,bootstrapClubs());
 const bands=[
  [16,18,[0,0,100]],[19,20,[0,40,60]],[21,25,[20,40,40]],
  [26,30,[30,45,25]],[31,34,[65,30,5]],[35,39,[100,0,0]],
 ];
 for(const [min,max,weights] of bands){
  const group=slots.filter(slot=>slot.age>=min&&slot.age<=max);
  const shares=weights.map((weight,index)=>({index,whole:Math.floor(group.length*weight/100),rest:group.length*weight%100}));
  let remaining=group.length-shares.reduce((sum,share)=>sum+share.whole,0);
  for(const share of [...shares].sort((a,b)=>b.rest-a.rest||a.index-b.index)){
   if(remaining>0){share.whole++;remaining--;}
  }
  assert.deepEqual(shares.map(({index})=>group.filter(slot=>slot.term===index+1).length),shares.map(share=>share.whole));
 }
 for(const [index,annual] of [20000n,21000n,22000n].entries()){
  const term=index+1;
  assert.equal(C.salaryRequest({suitability:'45',factor:'1',kind:'genesis',term}),annual);
  assert.deepEqual(globalThis.ECOV2_WORLD.contract(annual,{season:1,day:1},term),
   {annual,startSeason:1,startDay:1,endSeason:term,term});
 }
 const f=await seasonalFactor(seed,'fixture-player',1);
 assert.ok(Number(f)>=0.85&&Number(f)<=1.15);
 assert.equal(await seasonalFactor(seed,'fixture-player',1),f);
});


test('D07/D07F assigns nested human proxy cohorts without changing opening economics or inactive clubs',async()=>{
 const clubs=bootstrapClubs();let previous=new Set();
 for(const share of [0,25,50,100]){
  const assigned=await assignHumanShare(seed,clubs,share),selected=new Set(assigned.filter(c=>c.management==='HUMAN').map(c=>c.id));
  assert.equal(selected.size,256*share/100);assert.ok([...previous].every(id=>selected.has(id)));
  assert.ok(assigned.filter(c=>!c.active).every(c=>c.management==='AI'&&c.cash===0n));
  assert.deepEqual(assigned.map(({management,...c})=>c),clubs.map(({management,...c})=>c));
  const reordered=await assignHumanShare(seed,[...clubs].reverse(),share);
  assert.deepEqual(reordered.filter(c=>c.management==='HUMAN').map(c=>c.id).sort(),[...selected].sort());
  previous=selected;
 }
});
