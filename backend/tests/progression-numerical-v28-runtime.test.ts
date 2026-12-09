import {expect,it} from 'vitest';
import {XP_UNITS_PER_XP} from '../src/domain/progression/attribute-xp.ts';
import {createV28Ruleset,v28PersonalAnnualXP,v28AgeFactor,v28SeasonBudgets,v28SportingReferenceFactors,v28ThresholdXP,V28_VERSION} from '../src/domain/progression/numerical-v28.ts';

it('keeps the approved global convex thresholds and explicit 30% variation',()=>{
 const r=createV28Ruleset();
 expect(r.version).toBe(V28_VERSION);
 expect(r.variationBps).toBe(3000);
 expect(r.referenceThresholds).toHaveLength(98);
 expect(r.referenceThresholds[0]).toBe(500*XP_UNITS_PER_XP);
 expect(r.referenceThresholds[97]).toBe(10000*XP_UNITS_PER_XP);
 for(let i=2;i<98;i++)expect(r.referenceThresholds[i]-r.referenceThresholds[i-1]).toBeGreaterThanOrEqual(r.referenceThresholds[i-1]-r.referenceThresholds[i-2]);
 expect(()=>v28ThresholdXP(99)).toThrow();
});
it('interpolates the personal budget and applies age only once',()=>{
 expect(v28PersonalAnnualXP(65,47)).toBeCloseTo(9340.11,8);
 expect(v28PersonalAnnualXP(85,99)).toBe(136041);
 expect(v28PersonalAnnualXP(99,99)).toBe(136041);
 expect(v28PersonalAnnualXP(70,47)).toBeCloseTo((7983+9021)/2*1.1275,8);
 expect(v28AgeFactor(16)).toBe(1.12);
 expect(v28AgeFactor(32)).toBeGreaterThan(0);
 expect(v28AgeFactor(35)).toBe(0);
 expect(v28AgeFactor(40)).toBe(0);
 for(let age=16;age<=40;age++){
  const b=v28SeasonBudgets(85,99,age);
  expect(b.natural+b.training+b.sporting).toBe(b.total);
  expect(Number.isSafeInteger(b.total)).toBe(true);
  if(age>16)expect(b.total).toBeLessThanOrEqual(v28SeasonBudgets(85,99,age-1).total);
 }
 expect(v28SeasonBudgets(65,47,35)).toEqual({total:0,natural:0,training:0,sporting:0});
 expect(()=>v28PersonalAnnualXP(65,47.5)).toThrow();
});
it('preserves the neutral sporting split and separates bench attendance from play',()=>{
 const neutral=v28SportingReferenceFactors(65,65,6,88);
 expect([neutral.attendance,neutral.appearance,neutral.minutes]).toEqual([.1,.2,.7]);
 const bench=v28SportingReferenceFactors(85,45,4,0);
 expect([bench.attendance,bench.appearance,bench.minutes]).toEqual([.1,0,0]);
 const weak=v28SportingReferenceFactors(85,45,4,88);
 expect(weak.attendance).toBe(.1);
 expect(weak.appearance+weak.minutes).toBeLessThan(.9);
 const short=v28SportingReferenceFactors(65,65,6,10);
 expect(short.minutes).toBeLessThan(neutral.minutes);
 expect(v28SportingReferenceFactors(65,65,6,120).minutes).toBeGreaterThan(neutral.minutes);
 expect(()=>v28SportingReferenceFactors(65,65,6,-1)).toThrow();
});

import {PROGRESSION_ATTRIBUTES,initializeProgression,applyAttributeXP} from '../src/domain/progression/attribute-xp.ts';
import {planV28DailyAllocations,prepareV28JointDailyDevelopment} from '../src/domain/progression/daily-allocation-v28.ts';
import {TRAINING_PROGRAMS,GENERAL_TRAINING,provisionalDrillWeights} from '../src/domain/progression/training-catalog.ts';
import {allocateSpecificExperience,allocateNaturalExperience,allocatePositionExperience,createNaturalAllocationRules,type SaturationAllocation} from '../src/domain/progression/position-allocation.ts';
import {V28_ROLE_WEIGHTS,V28_SECONDARY_SHARE_BPS} from '../src/domain/progression/numerical-v28.ts';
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
 expect(sum(a.allocated)+a.discardedUnits).toBe(a.grossUnits);
 expect(a.recoveredUnits+a.discardedUnits).toBe(a.initiallySaturatedUnits);
 expect(Object.values(a.allocated).every(n=>Number.isSafeInteger(n)&&n>=0)).toBe(true);
}

it('allocates Natural uniformly across all 20 attributes, including outfield GK skills',()=>{
 for(const role of roles){
  const p=planV28DailyAllocations(player(role),65,1,noTraining);
  const values=Object.values(p.naturalAllocation.allocated);
  expect(values).toHaveLength(20);
  expect(Math.max(...values)-Math.min(...values)).toBeLessThanOrEqual(1);
  expect(p.naturalAllocation.allocated.gk_reflexes).toBeGreaterThan(0);
  expect(p.components).toHaveLength(1);
  reconciles(p.naturalAllocation);
 }
 const capped=planV28DailyAllocations(player('ST',{...attrs(),shooting:99}),65,1,noTraining).naturalAllocation;
 expect(capped.allocated.shooting).toBe(0);
 expect(capped.recoveredUnits).toBe(Math.floor(capped.initiallySaturatedUnits/2));
 reconciles(capped);
 const all=planV28DailyAllocations(player('ST',attrs(99)),65,1,noTraining).naturalAllocation;
 expect(sum(all.allocated)).toBe(0);expect(all.discardedUnits).toBe(all.grossUnits);
 reconciles(all);
});

it('conserves the 56 Natural and 45 nominal Training shares without catch-up',()=>{
 const budgets=v28SeasonBudgets(65,47,16);
 let natural=0,training=0,sessions=0;
 for(let day=1;day<=56;day++){
  const p=planV28DailyAllocations(player(),65,day,general());
  natural+=p.naturalAllocation.grossUnits;training+=p.nominalTrainingUnits;
  if(p.groupAllocation&&p.individualAllocation){
   sessions++;
   expect(p.groupAllocation.grossUnits).toBe(Math.floor(p.nominalTrainingUnits/2));
   expect(p.individualAllocation.grossUnits).toBe(p.nominalTrainingUnits-Math.floor(p.nominalTrainingUnits/2));
   expect(p.effectiveTrainingUnits).toBe(p.nominalTrainingUnits);
  }else expect(p.nominalTrainingUnits).toBe(0);
 }
 expect([natural,training,sessions]).toEqual([budgets.natural,budgets.training,45]);
 const missed=planV28DailyAllocations(player(),65,8,noTraining);
 expect(missed.nominalTrainingUnits).toBe(0);
 expect(missed.naturalAllocation).toEqual(planV28DailyAllocations(player(),65,8,general()).naturalAllocation);
 expect(planV28DailyAllocations(player('ST',attrs(),35),65,8,general()).effectiveTrainingUnits).toBe(0);
 expect(()=>planV28DailyAllocations(player(),65,57,general())).toThrow();
});

it('keeps all 23 programs and 14 positions reconciled, with bounded normalization only for in-role drills',()=>{
 for(const role of roles)for(const program of TRAINING_PROGRAMS){
  const p=planV28DailyAllocations(player(role),65,8,{kind:'eligible',program,individual:{mode:'Position',position:role}});
  const group=p.groupAllocation!,individual=p.individualAllocation!;
  const nominal=Math.floor(p.nominalTrainingUnits/2);
  reconciles(group);reconciles(individual);
  expect(group.grossUnits).toBeGreaterThanOrEqual(Math.round(nominal*.65));
  expect(group.grossUnits).toBeLessThanOrEqual(Math.round(nominal*1.5));
  expect(individual.grossUnits).toBe(p.nominalTrainingUnits-nominal);
  if(program!==GENERAL_TRAINING){
   const weights=provisionalDrillWeights(program,'isolated-test-only');
   for(const a of PROGRESSION_ATTRIBUTES)if(!Object.hasOwn(weights,a))expect(group.allocated[a]).toBe(0);
  }
 }
 const ref=planV28DailyAllocations(player(),65,8,general());
 const nominal=Math.floor(ref.nominalTrainingUnits/2);
 const mix=createNaturalAllocationRules(V28_ROLE_WEIGHTS,V28_SECONDARY_SHARE_BPS);
 expect(ref.groupAllocation).toEqual(allocateNaturalExperience(nominal,attrs(),'ST',[],mix));
 const outside=planV28DailyAllocations(player(),65,8,{kind:'eligible',program:'Goalkeeping',individual:{mode:'Position',position:'ST'}});
 expect(outside.groupAllocation).toEqual(allocateSpecificExperience(nominal,attrs(),provisionalDrillWeights('Goalkeeping','isolated-test-only')));
 const inRole=planV28DailyAllocations(player(),65,8,{kind:'eligible',program:'Finishing',individual:{mode:'Position',position:'ST'}});
 expect(inRole.groupAllocation!.grossUnits).not.toBe(nominal);
 const secondary={...player(),secondaryPositions:['RW']};
 const trained=planV28DailyAllocations(secondary,65,8,{kind:'eligible',program:GENERAL_TRAINING,individual:{mode:'Position',position:'RW'}});
 expect(trained.individualAllocation).toEqual(allocatePositionExperience(trained.nominalTrainingUnits-Math.floor(trained.nominalTrainingUnits/2),secondary.attributes,'RW',V28_ROLE_WEIGHTS));
 expect(()=>planV28DailyAllocations(player(),65,8,{kind:'eligible',program:GENERAL_TRAINING,individual:{mode:'Position',position:'GK'}})).toThrow();
});

it('concentrates Focus with no recovery and falls back on a completed target',()=>{
 const input={kind:'eligible',program:GENERAL_TRAINING,individual:{mode:'Focus',attribute:'shooting'}} as const;
 const p=planV28DailyAllocations(player(),65,8,input);
 expect(p.individualAllocation!.allocated.shooting).toBe(p.individualAllocation!.grossUnits);
 expect(p.individualAllocation!.recoveredUnits).toBe(0);
 const outside=planV28DailyAllocations(player(),65,8,{...input,individual:{mode:'Focus',attribute:'gk_reflexes'}});
 expect(outside.individualAllocation!.grossUnits).toBe(outside.nominalTrainingUnits-Math.floor(outside.nominalTrainingUnits/2));
 const completed=player('ST',{...attrs(),shooting:99});
 const fallback=planV28DailyAllocations(completed,65,8,input);
 expect(fallback.individual).toEqual({mode:'Position',position:'ST'});
 expect(fallback.individualAllocation).toEqual(planV28DailyAllocations(completed,65,8,general()).individualAllocation);
 expect(fallback.individualAllocation!.allocated.shooting).toBe(0);
});

it('applies all V28 daily sources once on the same immutable snapshot, with deterministic replay',async()=>{
 const p=player(),generation='00000000-0000-4000-8000-000000000001';
 const rules=createV28Ruleset();
 const key=await crypto.subtle.importKey('raw',new Uint8Array(32).fill(17),{name:'HMAC',hash:'SHA-256'},false,['sign']);
 const context=await createPrivateProgressionContext(rules,'v28-fixture-key',key);
 const draw=requirePrivateProgressionContext(context).draw;
 const state=await initializeProgression(p.attributes,{originGeneration:generation,playerId:p.playerId},rules,draw);
 const stored:StoredProgression={state,drawKeyVersion:'v28-fixture-key',timingQuantilePpb:500000000,initializedAtMs:1800000000000,baseline:{attributeHash:await progressionDigest(['fa-progression-baseline-v1',PROGRESSION_ATTRIBUTES.map(a=>[a,p.attributes[a]])]),generation,revision:0,season:0,day:0}};
 const before=JSON.stringify({p,stored});
 const input={kind:'eligible',program:'Finishing',individual:{mode:'Focus',attribute:'shooting'}} as const;
 const boundary={generation,season:1,day:8};
 const result=await prepareV28JointDailyDevelopment(p,65,stored,boundary,context,input);
 const totals=Object.fromEntries(PROGRESSION_ATTRIBUTES.map(a=>[a,result.components.reduce((s,c)=>s+c.allocated[a],0)]));
 const expected=await applyAttributeXP(p.attributes,state,totals,rules,draw);
 expect(result.attributes).toEqual(expected.attributes);expect(result.state).toEqual(expected.state);
 expect(await prepareV28JointDailyDevelopment(p,65,stored,boundary,context,input)).toEqual(result);
 expect(JSON.stringify({p,stored})).toBe(before);
});
