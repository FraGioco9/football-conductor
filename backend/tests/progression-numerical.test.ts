import {it} from 'node:test';
import assert from 'node:assert/strict';
import {XP_UNITS_PER_XP} from '../src/domain/progression/attribute-xp.ts';
import {createNumericalProgressionRuleset,personalAnnualXP,progressionAgeFactor,seasonProgressionBudgets,sportingReferenceFactors,referenceThresholdXP,PROGRESSION_RULESET_VERSION} from '../src/domain/progression/numerical-rules.ts';

it('keeps the approved global convex thresholds and explicit 30% variation',()=>{
 const r=createNumericalProgressionRuleset();
 assert.equal(r.version,PROGRESSION_RULESET_VERSION);
 assert.equal(r.variationBps,3000);
 assert.equal((r.referenceThresholds).length,98);
 assert.equal(r.referenceThresholds[0],500*XP_UNITS_PER_XP);
 assert.equal(r.referenceThresholds[97],10000*XP_UNITS_PER_XP);
 for(let i=2;i<98;i++)assert.ok((r.referenceThresholds[i]-r.referenceThresholds[i-1])>=(r.referenceThresholds[i-1]-r.referenceThresholds[i-2]));
 assert.throws(()=>referenceThresholdXP(99));
});
it('interpolates the personal budget and applies age only once',()=>{
 assert.ok(Math.abs((personalAnnualXP(65,47))-(9340.11))<0.5*10**-8);
 assert.equal(personalAnnualXP(85,99),136041);
 assert.equal(personalAnnualXP(99,99),136041);
 assert.ok(Math.abs((personalAnnualXP(70,47))-((7983+9021)/2*1.1275))<0.5*10**-8);
 assert.equal(progressionAgeFactor(16),1.12);
 assert.ok((progressionAgeFactor(32))>(0));
 assert.equal(progressionAgeFactor(35),0);
 assert.equal(progressionAgeFactor(40),0);
 for(let age=16;age<=40;age++){
  const b=seasonProgressionBudgets(85,99,age);
  assert.equal(b.natural+b.training+b.sporting,b.total);
  assert.equal(Number.isSafeInteger(b.total),true);
  if(age>16)assert.ok((b.total)<=(seasonProgressionBudgets(85,99,age-1).total));
 }
 assert.deepEqual(seasonProgressionBudgets(65,47,35),{total:0,natural:0,training:0,sporting:0});
 assert.throws(()=>personalAnnualXP(65,47.5));
});
it('preserves the neutral sporting split and separates bench attendance from play',()=>{
 const neutral=sportingReferenceFactors(65,65,6,88);
 assert.deepEqual([neutral.attendance,neutral.appearance,neutral.minutes],[.1,.2,.7]);
 const bench=sportingReferenceFactors(85,45,4,0);
 assert.deepEqual([bench.attendance,bench.appearance,bench.minutes],[.1,0,0]);
 const weak=sportingReferenceFactors(85,45,4,88);
 assert.equal(weak.attendance,.1);
 assert.ok((weak.appearance+weak.minutes)<(.9));
 const short=sportingReferenceFactors(65,65,6,10);
 assert.ok((short.minutes)<(neutral.minutes));
 assert.ok((sportingReferenceFactors(65,65,6,120).minutes)>(neutral.minutes));
 assert.throws(()=>sportingReferenceFactors(65,65,6,-1));
});

import {PROGRESSION_ATTRIBUTES,initializeProgression,applyAttributeXP} from '../src/domain/progression/attribute-xp.ts';
import {planDailyProgressionAllocations,prepareCalibratedJointDailyDevelopment} from '../src/domain/progression/daily-allocation.ts';
import {TRAINING_PROGRAMS,GENERAL_TRAINING,provisionalDrillWeights} from '../src/domain/progression/training-catalog.ts';
import {allocateSpecificExperience,allocateNaturalExperience,allocatePositionExperience,createNaturalAllocationRules,type SaturationAllocation} from '../src/domain/progression/position-allocation.ts';
import {PROGRESSION_ROLE_WEIGHTS,PROGRESSION_SECONDARY_SHARE_BPS} from '../src/domain/progression/numerical-rules.ts';
import {createPrivateProgressionContext,requirePrivateProgressionContext,progressionDigest} from '../src/domain/progression/private-progression-context.ts';
import type {StoredProgression} from '../src/domain/progression/private-progression-repository.ts';
import type {NaturalPlayer} from '../src/domain/progression/natural-development.ts';
import type {FrozenTrainingInput} from '../src/domain/progression/training-daily.ts';

const roles='GK RB CB LB RWB LWB DM CM AM RM LM RW LW ST'.split(' ');
const attrs=(n=65)=>Object.fromEntries(PROGRESSION_ATTRIBUTES.map(a=>[a,n]));
const player=(role='ST',attributes=attrs(),age=16):NaturalPlayer=>({playerId:1,age,careerStatus:'active',primaryPosition:role,secondaryPositions:[],attributes,developmentAptitude:47});
const general=(role='ST'):FrozenTrainingInput=>({kind:'eligible',program:GENERAL_TRAINING,individual:{mode:'Position',position:role}});
const noTraining={kind:'ineligible'} as const;
const sum=(values:Readonly<Record<string,number>>)=>Object.values(values).reduce((a,b)=>a+b,0);
function reconciles(a:SaturationAllocation){
 assert.equal(sum(a.allocated)+a.discardedUnits,a.grossUnits);
 assert.equal(a.recoveredUnits+a.discardedUnits,a.initiallySaturatedUnits);
 assert.equal(Object.values(a.allocated).every(n=>Number.isSafeInteger(n)&&n>=0),true);
}

it('allocates Natural uniformly across all 20 attributes, including outfield GK skills',()=>{
 for(const role of roles){
  const p=planDailyProgressionAllocations(player(role),65,1,noTraining);
  const values=Object.values(p.naturalAllocation.allocated);
  assert.equal((values).length,20);
  assert.ok((Math.max(...values)-Math.min(...values))<=(1));
  assert.ok((p.naturalAllocation.allocated.gk_reflexes)>(0));
  assert.equal((p.components).length,1);
  reconciles(p.naturalAllocation);
 }
 const capped=planDailyProgressionAllocations(player('ST',{...attrs(),shooting:99}),65,1,noTraining).naturalAllocation;
 assert.equal(capped.allocated.shooting,0);
 assert.equal(capped.recoveredUnits,Math.floor(capped.initiallySaturatedUnits/2));
 reconciles(capped);
 const all=planDailyProgressionAllocations(player('ST',attrs(99)),65,1,noTraining).naturalAllocation;
 assert.equal(sum(all.allocated),0);assert.equal(all.discardedUnits,all.grossUnits);
 reconciles(all);
});

it('conserves the 56 Natural and 45 nominal Training shares without catch-up',()=>{
 const budgets=seasonProgressionBudgets(65,47,16);
 let natural=0,training=0,sessions=0;
 for(let day=1;day<=56;day++){
  const p=planDailyProgressionAllocations(player(),65,day,general());
  natural+=p.naturalAllocation.grossUnits;training+=p.nominalTrainingUnits;
  if(p.groupAllocation&&p.individualAllocation){
   sessions++;
   assert.equal(p.groupAllocation.grossUnits,Math.floor(p.nominalTrainingUnits/2));
   assert.equal(p.individualAllocation.grossUnits,p.nominalTrainingUnits-Math.floor(p.nominalTrainingUnits/2));
   assert.equal(p.effectiveTrainingUnits,p.nominalTrainingUnits);
  }else assert.equal(p.nominalTrainingUnits,0);
 }
 assert.deepEqual([natural,training,sessions],[budgets.natural,budgets.training,45]);
 const missed=planDailyProgressionAllocations(player(),65,8,noTraining);
 assert.equal(missed.nominalTrainingUnits,0);
 assert.deepEqual(missed.naturalAllocation,planDailyProgressionAllocations(player(),65,8,general()).naturalAllocation);
 assert.equal(planDailyProgressionAllocations(player('ST',attrs(),35),65,8,general()).effectiveTrainingUnits,0);
 assert.throws(()=>planDailyProgressionAllocations(player(),65,57,general()));
});

it('keeps all 23 programs and 14 positions reconciled, with bounded normalization only for in-role drills',()=>{
 for(const role of roles)for(const program of TRAINING_PROGRAMS){
  const p=planDailyProgressionAllocations(player(role),65,8,{kind:'eligible',program,individual:{mode:'Position',position:role}});
  const group=p.groupAllocation!,individual=p.individualAllocation!;
  const nominal=Math.floor(p.nominalTrainingUnits/2);
  reconciles(group);reconciles(individual);
  assert.ok((group.grossUnits)>=(Math.round(nominal*.65)));
  assert.ok((group.grossUnits)<=(Math.round(nominal*1.5)));
  assert.equal(individual.grossUnits,p.nominalTrainingUnits-nominal);
  if(program!==GENERAL_TRAINING){
   const weights=provisionalDrillWeights(program,'isolated-test-only');
   for(const a of PROGRESSION_ATTRIBUTES)if(!Object.hasOwn(weights,a))assert.equal(group.allocated[a],0);
  }
 }
 const ref=planDailyProgressionAllocations(player(),65,8,general());
 const nominal=Math.floor(ref.nominalTrainingUnits/2);
 const mix=createNaturalAllocationRules(PROGRESSION_ROLE_WEIGHTS,PROGRESSION_SECONDARY_SHARE_BPS);
 assert.deepEqual(ref.groupAllocation,allocateNaturalExperience(nominal,attrs(),'ST',[],mix));
 const outside=planDailyProgressionAllocations(player(),65,8,{kind:'eligible',program:'Goalkeeping',individual:{mode:'Position',position:'ST'}});
 assert.deepEqual(outside.groupAllocation,allocateSpecificExperience(nominal,attrs(),provisionalDrillWeights('Goalkeeping','isolated-test-only')));
 const inRole=planDailyProgressionAllocations(player(),65,8,{kind:'eligible',program:'Finishing',individual:{mode:'Position',position:'ST'}});
 assert.notEqual(inRole.groupAllocation!.grossUnits,nominal);
 const secondary={...player(),secondaryPositions:['RW']};
 const trained=planDailyProgressionAllocations(secondary,65,8,{kind:'eligible',program:GENERAL_TRAINING,individual:{mode:'Position',position:'RW'}});
 assert.deepEqual(trained.individualAllocation,allocatePositionExperience(trained.nominalTrainingUnits-Math.floor(trained.nominalTrainingUnits/2),secondary.attributes,'RW',PROGRESSION_ROLE_WEIGHTS));
 assert.throws(()=>planDailyProgressionAllocations(player(),65,8,{kind:'eligible',program:GENERAL_TRAINING,individual:{mode:'Position',position:'GK'}}));
});

it('concentrates Focus with no recovery and falls back on a completed target',()=>{
 const input={kind:'eligible',program:GENERAL_TRAINING,individual:{mode:'Focus',attribute:'shooting'}} as const;
 const p=planDailyProgressionAllocations(player(),65,8,input);
 assert.equal(p.individualAllocation!.allocated.shooting,p.individualAllocation!.grossUnits);
 assert.equal(p.individualAllocation!.recoveredUnits,0);
 const outside=planDailyProgressionAllocations(player(),65,8,{...input,individual:{mode:'Focus',attribute:'gk_reflexes'}});
 assert.equal(outside.individualAllocation!.grossUnits,outside.nominalTrainingUnits-Math.floor(outside.nominalTrainingUnits/2));
 const completed=player('ST',{...attrs(),shooting:99});
 const fallback=planDailyProgressionAllocations(completed,65,8,input);
 assert.deepEqual(fallback.individual,{mode:'Position',position:'ST'});
 assert.deepEqual(fallback.individualAllocation,planDailyProgressionAllocations(completed,65,8,general()).individualAllocation);
 assert.equal(fallback.individualAllocation!.allocated.shooting,0);
});

it('applies all daily sources once on the same immutable snapshot, with deterministic replay',async()=>{
 const p=player(),generation='00000000-0000-4000-8000-000000000001';
 const rules=createNumericalProgressionRuleset();
 const key=await crypto.subtle.importKey('raw',new Uint8Array(32).fill(17),{name:'HMAC',hash:'SHA-256'},false,['sign']);
 const context=await createPrivateProgressionContext(rules,'progression-fixture-key',key);
 const draw=requirePrivateProgressionContext(context).draw;
 const state=await initializeProgression(p.attributes,{originGeneration:generation,playerId:p.playerId},rules,draw);
 const stored:StoredProgression={state,drawKeyVersion:'progression-fixture-key',timingQuantilePpb:500000000,initializedAtMs:1800000000000,baseline:{attributeHash:await progressionDigest(['fa-progression-baseline-v1',PROGRESSION_ATTRIBUTES.map(a=>[a,p.attributes[a]])]),generation,revision:0,season:0,day:0}};
 const before=JSON.stringify({p,stored});
 const input={kind:'eligible',program:'Finishing',individual:{mode:'Focus',attribute:'shooting'}} as const;
 const boundary={generation,season:1,day:8};
 const result=await prepareCalibratedJointDailyDevelopment(p,65,stored,boundary,context,input);
 const totals=Object.fromEntries(PROGRESSION_ATTRIBUTES.map(a=>[a,result.components.reduce((s,c)=>s+c.allocated[a],0)]));
 const expected=await applyAttributeXP(p.attributes,state,totals,rules,draw);
 assert.deepEqual(result.attributes,expected.attributes);assert.deepEqual(result.state,expected.state);
 assert.deepEqual(await prepareCalibratedJointDailyDevelopment(p,65,stored,boundary,context,input),result);
 assert.equal(JSON.stringify({p,stored}),before);
});

import {planSportingExperience,prepareSportingExperience,type MatchExposure} from '../src/domain/progression/sporting-experience.ts';

const played=(position='ST',minutes=88,opponent=65,rating=6):MatchExposure=>({kind:'played',position,minutes,opponentStartingXISuitability:opponent,rating:{kind:'rated',value:rating}});

it('Sporting distinguishes nonselection, bench and a full neutral appearance',()=>{
 const p={...player(),secondaryPositions:['RW']};
 const reference=seasonProgressionBudgets(65,47,16).sporting/25;
 const no=planSportingExperience(p,65,{kind:'not-selected'});
 assert.equal(no.grossUnits,0);assert.equal(sum(no.allocated),0);
 const bench=planSportingExperience(p,65,{kind:'bench'});
 assert.equal(bench.grossUnits,Math.round(reference*.1));
 assert.equal(bench.appearance,null);assert.equal(bench.time,null);
 const full=planSportingExperience(p,65,played());
 assert.deepEqual(full.attendance,bench.attendance);
 assert.equal(full.appearance!.grossUnits,Math.round(reference*.2));
 assert.equal(full.time!.grossUnits,Math.round(reference*.7));
 assert.ok(Math.abs(full.grossUnits-reference)<=1.5);
 assert.equal(sum(full.allocated)+full.discardedUnits,full.grossUnits);
 assert.ok(Math.abs(full.grossUnits*25-seasonProgressionBudgets(65,47,16).sporting)<=38);
 assert.ok(full.grossUnits*43>seasonProgressionBudgets(65,47,16).sporting);
 const short=planSportingExperience(p,65,played('ST',1));
 assert.deepEqual(short.appearance,full.appearance);
 assert.ok(short.time!.grossUnits<full.time!.grossUnits);
 assert.ok(planSportingExperience(p,65,played('ST',120)).grossUnits>full.grossUnits);
});
it('Sporting uses only one supplied played position, even outside natural roles',()=>{
 const p={...player(),secondaryPositions:['RW']};
 const baseline=planSportingExperience(p,65,played());
 for(const role of roles){
  const result=planSportingExperience(p,65,played(role));
  assert.equal(result.grossUnits,baseline.grossUnits);
  assert.deepEqual(result.attendance,baseline.attendance);
  assert.deepEqual(result.appearance,allocatePositionExperience(result.appearance!.grossUnits,p.attributes,role,PROGRESSION_ROLE_WEIGHTS));
  assert.deepEqual(result.time,allocatePositionExperience(result.time!.grossUnits,p.attributes,role,PROGRESSION_ROLE_WEIGHTS));
 }
 assert.notDeepEqual(planSportingExperience(p,65,played('GK')).allocated,baseline.allocated);
 assert.throws(()=>planSportingExperience(p,65,played('unknown')));
 assert.throws(()=>planSportingExperience(p,65,played('ST',0)));
 assert.throws(()=>planSportingExperience(p,65,played('ST',-1)));
 assert.throws(()=>planSportingExperience(p,65,played('ST',NaN)));
});
it('Sporting modifies only appearance and time; explicit unrated is neutral',()=>{
 const p=player(),base=planSportingExperience(p,65,played());
 const weak=planSportingExperience(p,65,played('ST',88,45,4));
 const strong=planSportingExperience(p,65,played('ST',88,85,8));
 assert.deepEqual(weak.attendance,base.attendance);assert.deepEqual(strong.attendance,base.attendance);
 assert.ok(weak.grossUnits<base.grossUnits);assert.ok(strong.grossUnits>base.grossUnits);
 assert.deepEqual(planSportingExperience(p,65,{kind:'played',position:'ST',minutes:88,opponentStartingXISuitability:65,rating:{kind:'unrated'}}),base);
 assert.throws(()=>planSportingExperience(p,65,played('ST',88,65,0)));
 assert.throws(()=>planSportingExperience(p,65,played('ST',88,100,6)));
 assert.equal(planSportingExperience(player('ST',attrs(),35),65,played()).grossUnits,0);
});
it('Sporting reconciles saturation per component without crossing redistribution',()=>{
 const p=player('ST',{...attrs(),shooting:99});
 const result=planSportingExperience(p,65,played('CM'));
 for(const component of [result.attendance,result.appearance!,result.time!]){
  reconciles(component);assert.equal(component.allocated.shooting,0);
 }
 assert.equal(sum(result.allocated)+result.discardedUnits,result.grossUnits);
 const all=planSportingExperience(player('ST',attrs(99)),65,played());
 assert.equal(sum(all.allocated),0);assert.equal(all.discardedUnits,all.grossUnits);
});
it('Sporting applies the summed allocation once and is deterministic on the same input',async()=>{
 const p=player(),generation='00000000-0000-4000-8000-000000000001';
 const rules=createNumericalProgressionRuleset();
 const key=await crypto.subtle.importKey('raw',new Uint8Array(32).fill(17),{name:'HMAC',hash:'SHA-256'},false,['sign']);
 const context=await createPrivateProgressionContext(rules,'progression-fixture-key',key);
 const draw=requirePrivateProgressionContext(context).draw;
 const state=await initializeProgression(p.attributes,{originGeneration:generation,playerId:p.playerId},rules,draw);
 const stored:StoredProgression={state,drawKeyVersion:'progression-fixture-key',timingQuantilePpb:500000000,initializedAtMs:1800000000000,baseline:{attributeHash:await progressionDigest(['fa-progression-baseline-v1',PROGRESSION_ATTRIBUTES.map(a=>[a,p.attributes[a]])]),generation,revision:0,season:0,day:0}};
 const before=JSON.stringify({p,stored});
 const input=played('CM',88);
 const result=await prepareSportingExperience(p,65,stored,context,input);
 const expected=await applyAttributeXP(p.attributes,state,result.allocated,rules,draw);
 assert.deepEqual(result.attributes,expected.attributes);assert.deepEqual(result.state,expected.state);
 assert.deepEqual(result.changes,expected.changes.map(c=>({...c,sources:['Sporting Experience']})));
 assert.deepEqual(await prepareSportingExperience(p,65,stored,context,input),result);
 assert.equal(JSON.stringify({p,stored}),before);
 await assert.rejects(prepareSportingExperience({...p,playerId:2},65,stored,context,input));
});

import {prepareCalibratedDailyEvent,calibratedDailyRulesHash} from '../src/domain/progression/daily-allocation.ts';

it('derives daily budget from authenticated introduction attributes rather than current suitability',async()=>{
 const p=player(),generation='00000000-0000-4000-8000-000000000001';
 const rules=createNumericalProgressionRuleset();
 const key=await crypto.subtle.importKey('raw',new Uint8Array(32).fill(17),{name:'HMAC',hash:'SHA-256'},false,['sign']);
 const context=await createPrivateProgressionContext(rules,'progression-fixture-key',key);
 const draw=requirePrivateProgressionContext(context).draw;
 const baseline=attrs(45);
 const state=await initializeProgression(p.attributes,{originGeneration:generation,playerId:p.playerId},rules,draw);
 const stored:StoredProgression={state,drawKeyVersion:'progression-fixture-key',timingQuantilePpb:500000000,initializedAtMs:1800000000000,baseline:{attributeHash:await progressionDigest(['fa-progression-baseline-v1',PROGRESSION_ATTRIBUTES.map(a=>[a,baseline[a]])]),generation,revision:0,season:0,day:0}};
 const boundary={generation,season:1,day:8};
 const result=await prepareCalibratedDailyEvent(p,baseline,stored,boundary,context,general());
 const reference=planDailyProgressionAllocations(p,45,8,general());
 assert.deepEqual(result.naturalAllocation,reference.naturalAllocation);
 assert.deepEqual(result.groupAllocation,reference.groupAllocation);
 assert.notEqual(result.naturalAllocation.grossUnits,planDailyProgressionAllocations(p,65,8,general()).naturalAllocation.grossUnits);
 await assert.rejects(prepareCalibratedDailyEvent(p,p.attributes,stored,boundary,context,general()),/unverified introduction baseline/);
 await assert.rejects(prepareCalibratedDailyEvent({...p,playerId:2},baseline,stored,boundary,context,general()),/baseline identity mismatch/);
 assert.equal(await calibratedDailyRulesHash(context,'legacy-fixture'),await calibratedDailyRulesHash(context,'legacy-fixture'));
 assert.notEqual(await calibratedDailyRulesHash(context,'legacy-fixture'),await calibratedDailyRulesHash(context,'other-fixture'));
});
