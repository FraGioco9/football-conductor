import test from 'node:test';
import assert from 'node:assert/strict';
import {ATTRIBUTES,COUNTRIES} from '../../backend/src/players-generator-core.mjs';
import {seasonProgressionBudgets,createNumericalProgressionRuleset} from '../../backend/src/domain/progression/numerical-rules.ts';
import {TRAINING_PROGRAMS} from '../../backend/src/domain/progression/training-catalog.ts';
import {applyAttributeXP} from '../../backend/src/domain/progression/attribute-xp.ts';
import {planDailyProgressionAllocations} from './daily-adapter.ts';
import {dailySynthetic,initializeSynthetic,ordinarySporting,syntheticDraw} from './canonical-adapters.mjs';
import {assignHumanShare,bootstrapClubs,digest,matureReference,prepareNewPlayer,seasonalFactor,verifyPopulationBindings} from './genesis.mjs';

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
 assert.equal(clubs.reduce((sum,club)=>sum+club.cash,0n),0n);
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
 const ages=[90,195,255,301,301,301,301,301,301,301,301,300,300,300,300,300,300,294,280,246,185,102,30,3];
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
 assert.equal(reference.target,99);
 assert.equal(Math.round(player.initialSuitability),99);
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
 for(const [index,annual] of [17750n,18750n,19500n].entries()){
  const term=index+1;
  assert.equal(C.salaryRequest({suitability:'45',factor:'1',kind:'genesis',term}),annual);
  assert.deepEqual(globalThis.ECOV2_WORLD.contract(annual,{season:1,day:1},term),
   {annual,startSeason:1,startDay:1,endSeason:term,term,relegationClause:false});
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


test('D07/D02F readback binds empirical profiles and preserves every retained career field',async()=>{
 const slot={id:'IT-1/001',club:'IT-1',age:16,role:'GK',tier:4};
 const [lo,hi]=C.config.economy.tierBounds[3],n=hi-lo+1;let draw=await C.bounded(seed,'genesis-tier-target',[slot.id],0,n*(n+1)/2),target=lo;
 while(draw>=hi-target+1){draw-=hi-target+1;target++;}
 const ref=await matureReference(seed,slot,1,target),p=await prepareNewPlayer(seed,slot,1,'fixture-s0',ref);
 const empty={scope:p.scope,kind:'synthetic-retained-inventory',complete:true,players:[],inventoryDigest:await digest([])};
 const binding={id:slot.id,source:'new',playerId:p.id,referenceDigest:await digest(ref)};
 const evidence=await verifyPopulationBindings(seed,[slot],[ref],empty,[p],[binding]);
 assert.equal(evidence.observations,1);
 const forged=structuredClone(p);const key=Object.keys(forged.attributes)[0];forged.attributes[key]=forged.attributes[key]===95?94:forged.attributes[key]+1;
 await assert.rejects(verifyPopulationBindings(seed,[slot],[ref],empty,[forged],[binding]),/profile assignment authority|maturation profile authority/);
 const r={...structuredClone(p),id:'retained:1',management:'AI',boundHistory:false,verified:true,rights:[],originTier:null,nationality:ref.nationality,secondaryNationality:ref.secondaryNationality};
 r.identityPayload={...r.identityPayload,nationality:r.nationality,secondaryNationality:r.secondaryNationality};r.identityDigest=await digest(r.identityPayload);
 const inventory={...empty,players:[r],inventoryDigest:await digest([r])};
 const bound={...structuredClone(r),owner:slot.club,sportingClub:slot.club,everContract:true,registered:true};
 const retained={...binding,source:'retained',playerId:r.id};
 assert.equal((await verifyPopulationBindings(seed,[slot],[ref],inventory,[bound],[retained])).observations,1);
 await assert.rejects(verifyPopulationBindings(seed,[slot],[ref],inventory,[p],[binding]),/population pairing authority/);
 const altered=structuredClone(bound);altered.initialSuitability+=0.1;
 await assert.rejects(verifyPopulationBindings(seed,[slot],[ref],inventory,[altered],[retained]),/retained immutable career authority/);
});


test('D07/D07D verifies 55 Natural and 45 Training allocations across all roles without an A3 fallback',async()=>{
 const attrs=Object.fromEntries(ATTRIBUTES.map(key=>[key,50]));
 const sum=values=>Object.values(values).reduce((n,x)=>n+x,0);
 const share=(budget,i,n)=>Number(BigInt(budget)*BigInt(i)/BigInt(n)-BigInt(budget)*BigInt(i-1)/BigInt(n));
 const days=Array.from({length:55},(_,i)=>i+1),trainingDays=days.filter(d=>d>=8&&d<=31||d>=34&&d<=54);
 assert.equal(trainingDays.length,45);assert.equal(TRAINING_PROGRAMS.length,23);
 for(const [index,role] of Object.keys(roles).entries()){
  const p={playerId:index+1,careerStatus:'active',age:16,primaryPosition:role,secondaryPositions:[],developmentAptitude:47,attributes:attrs};
  const budget=seasonProgressionBudgets(50,47,16,role),eligible={kind:'eligible',program:'General Training',individual:{mode:'Position',position:role}};
  let natural=0,training=0;
  for(const day of days){
   const plan=planDailyProgressionAllocations(p,50,day,eligible),expectedNatural=share(budget.natural,day,55);
   const expectedTraining=trainingDays.includes(day)?share(budget.training,trainingDays.indexOf(day)+1,45):0;
   assert.equal(sum(plan.naturalAllocation.allocated),expectedNatural,role+'/'+day);
   assert.equal(plan.nominalTrainingUnits,expectedTraining,role+'/'+day);
   assert.equal(plan.effectiveTrainingUnits,expectedTraining,role+'/'+day);
   const absent=planDailyProgressionAllocations(p,50,day,{kind:'ineligible'});
   assert.deepEqual(absent.naturalAllocation,plan.naturalAllocation);assert.equal(absent.nominalTrainingUnits,0);
   natural+=expectedNatural;training+=expectedTraining;
  }
  assert.equal(natural,budget.natural);assert.equal(training,budget.training);
  const privateState=await initializeSynthetic(p,{originGeneration:'fixture-d07',playerId:p.playerId},seed);
  for(const program of TRAINING_PROGRAMS){
   const input={...eligible,program},planned=planDailyProgressionAllocations(p,50,8,input);
   const amounts=Object.fromEntries(ATTRIBUTES.map(key=>[key,planned.components.reduce((n,c)=>n+c.allocated[key],0)]));
   const expected=await applyAttributeXP(attrs,privateState,amounts,createNumericalProgressionRuleset(),syntheticDraw(seed,'progression-state'));
   const actual=await dailySynthetic(p,50,privateState,8,input,seed);
   assert.deepEqual(actual.result,expected,role+'/'+program);
   assert.ok(ATTRIBUTES.every(key=>actual.result.attributes[key]>=attrs[key]&&actual.result.attributes[key]<=99));
  }
  assert.equal((await dailySynthetic(p,50,privateState,56,eligible,seed)).status,'BLOCKED');
 }
 assert.equal(ordinarySporting().status,'BLOCKED');
});
