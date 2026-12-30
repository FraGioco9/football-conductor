import test from 'node:test';
import assert from 'node:assert/strict';
import {getPositionAttributeProfile,calculatePositionSuitability} from '../src/players-generator-core.mjs';
import {PROGRESSION_ATTRIBUTES,createProgressionRuleset,initializeProgression} from '../src/domain/progression/attribute-xp.ts';
import {createPrivateProgressionContext,requirePrivateProgressionContext,progressionDigest} from '../src/domain/progression/private-progression-context.ts';
import {createNaturalAllocationRules,roleAllocationWeights,allocateNaturalExperience,allocatePositionExperience} from '../src/domain/progression/position-allocation.ts';
import {createNaturalNumericalRules,naturalFactors,dailyProgressionEventId,verifiedIntroductionBaseline,prepareNaturalDevelopment} from '../src/domain/progression/natural-development.ts';
import type {StoredProgression} from '../src/domain/progression/private-progression-repository.ts';

const positions='GK RB CB LB RWB LWB DM CM AM RM LM RW LW ST'.split(' ');
const weights={essential:150,support:100,additional:40,other:40,outfieldKeeper:3};
const allocation=createNaturalAllocationRules(weights,[0,1500,2500,3200,3600,3800]);
const rules=createNaturalNumericalRules({version:'isolated-natural-v1',mode:'isolated-test-only',baseDailyUnits:1_000_000,allocation,aptitudeScale:40,youthDecay:.025,collapseRate:.55});
const attrs=(n=60)=>Object.fromEntries(PROGRESSION_ATTRIBUTES.map(a=>[a,n]));
const boundary={generation:'00000000-0000-4000-8000-000000000001',season:1,day:8};
const sum=(values:Readonly<Record<string,number>>)=>Object.values(values).reduce((a,b)=>a+b,0);
async function fixture(a=attrs()){
 const coreRules=createProgressionRuleset('isolated-xp-v1',Array.from({length:98},(_,i)=>100+(i+1)**2),0);
 const key=await crypto.subtle.importKey('raw',new Uint8Array(32).fill(17),{name:'HMAC',hash:'SHA-256'},false,['sign']);
 const context=await createPrivateProgressionContext(coreRules,'isolated-key',key);
 const state=await initializeProgression(a,{originGeneration:boundary.generation,playerId:42},coreRules,requirePrivateProgressionContext(context).draw);
 const stored:StoredProgression={state,drawKeyVersion:'isolated-key',timingQuantilePpb:500000000,initializedAtMs:1800000000000,baseline:{attributeHash:await progressionDigest(['fa-progression-baseline-v1',PROGRESSION_ATTRIBUTES.map(k=>[k,a[k]])]),generation:boundary.generation,revision:0,season:0,day:0}};
 const player={playerId:42,age:19,careerStatus:'active',primaryPosition:'ST',secondaryPositions:['RW'],attributes:a,developmentAptitude:60};
 return {context,stored,player};
}
test('all 14 canonical profiles retain exact suitability semantics and strict XP hierarchy',()=>{
 for(const position of positions){
  const p=getPositionAttributeProfile(position),w=roleAllocationWeights(position,weights);
  assert.equal(new Set([...p.essential,...p.support,...p.additional]).size,12);
  for(const a of p.essential)assert.equal(w[a],weights.essential);
  for(const a of p.support)assert.equal(w[a],weights.support);
  for(const a of p.additional)assert.equal(w[a],weights.additional);
  assert.equal(Object.keys(w).length,20);assert.ok(Object.values(w).every(n=>n>0));
  const a=Object.fromEntries(PROGRESSION_ATTRIBUTES.map((k,i)=>[k,i+40]));
  const average=(ks:string[])=>ks.reduce((s,k)=>s+a[k],0)/ks.length;
  assert.equal(calculatePositionSuitability(a,position),.65*average(p.essential)+.25*average(p.support)+.10*average(p.additional));
  if(position!=='GK')for(const key of PROGRESSION_ATTRIBUTES.filter(k=>k.startsWith('gk_')))assert.equal(w[key],weights.outfieldKeeper);
 }
 assert.equal(roleAllocationWeights('GK',weights).gk_reflexes,weights.essential);
 assert.ok(roleAllocationWeights('GK',weights).shooting>0);
});
test('single primary and equal-secondary mixtures conserve gross XP and ignore role order',()=>{
 const a=attrs(),gross=9876543;
 assert.deepEqual(allocateNaturalExperience(gross,a,'ST',[],allocation),allocatePositionExperience(gross,a,'ST',weights));
 const first=allocateNaturalExperience(gross,a,'ST',['RW','CM','AM','CB','DM'],allocation);
 const reverse=allocateNaturalExperience(gross,a,'ST',['DM','CB','AM','CM','RW'],allocation);
 assert.deepEqual(first,reverse);assert.equal(sum(first.allocated),gross);
 assert.equal(first.discardedUnits,0);
 const mixed=allocateNaturalExperience(gross,a,'ST',['CM'],allocation).allocated;
 const st=roleAllocationWeights('ST',weights),cm=roleAllocationWeights('CM',weights);
 for(const k of PROGRESSION_ATTRIBUTES)assert.ok(Math.abs(mixed[k]-gross*(.85*st[k]/sum(st)+.15*cm[k]/sum(cm)))<1);
});
test('integer remainder is deterministic and conservative even at maximum safe gross budget',()=>{
 for(const gross of [0,1,19,21,Number.MAX_SAFE_INTEGER]){
  const result=allocateNaturalExperience(gross,attrs(),'GK',[],allocation);
  assert.equal(sum(result.allocated),gross);
  assert.ok(Object.values(result.allocated).every(Number.isSafeInteger));
 }
});
test('50% of new XP at already saturated attributes is recovered once across original support',()=>{
 const a=attrs(),gross=1000000,raw=allocateNaturalExperience(gross,a,'ST',['CM'],allocation);
 a.shooting=99;a.passing=99;
 const result=allocateNaturalExperience(gross,a,'ST',['CM'],allocation);
 const lost=raw.allocated.shooting+raw.allocated.passing;
 assert.equal(result.initiallySaturatedUnits,lost);assert.equal(result.recoveredUnits,Math.floor(lost/2));
 assert.equal(result.allocated.shooting,0);assert.equal(result.allocated.passing,0);
 assert.equal(sum(result.allocated)+result.discardedUnits,gross);
 const all=allocateNaturalExperience(gross,attrs(99),'ST',[],allocation);
 assert.equal(sum(all.allocated),0);assert.equal(all.discardedUnits,gross);assert.equal(all.recoveredUnits,0);
 const only=attrs(99);only.speed=98;
 const one=allocateNaturalExperience(gross,only,'ST',[],allocation);
 assert.equal(one.allocated.speed,gross-one.discardedUnits);
});
test('invalid profile weights, roles, shares, attributes and unsafe budgets fail closed',()=>{
 assert.throws(()=>createNaturalAllocationRules(weights,[0,1500,3000,3500,4000,4500]));
 assert.throws(()=>createNaturalAllocationRules(weights,[0,2000,3500,4500,4900,5000]));
 assert.throws(()=>createNaturalAllocationRules({...weights,other:weights.additional+1},allocation.secondaryShareBps));
 assert.throws(()=>createNaturalAllocationRules({...weights,outfieldKeeper:weights.other},allocation.secondaryShareBps));
 assert.throws(()=>allocateNaturalExperience(1,attrs(),'ST',['ST'],allocation));
 assert.throws(()=>allocateNaturalExperience(1,attrs(),'ST',['CM','CM'],allocation));
 assert.throws(()=>allocateNaturalExperience(1,attrs(),'NO',[],allocation));
 assert.throws(()=>allocateNaturalExperience(1,{...attrs(),speed:100},'ST',[],allocation));
 assert.throws(()=>allocateNaturalExperience(-1,attrs(),'ST',[],allocation));
});
test('provisional individual multipliers affect new gross once; timing is shared through youth',()=>{
 for(let age=16;age<=24;age++)assert.equal(naturalFactors(age,47,0,rules).grossUnits,naturalFactors(age,47,999999999,rules).grossUnits);
 assert.ok(naturalFactors(29,47,0,rules).ageFactor<naturalFactors(29,47,999999999,rules).ageFactor);
 for(let age=16;age<=39;age++){
  const low=naturalFactors(age,1,500000000,rules),high=naturalFactors(age,99,500000000,rules);
  assert.ok(low.ageFactor>0&&low.aptitudeFactor>0&&high.aptitudeFactor>low.aptitudeFactor);
  assert.equal(high.grossUnits,Math.round(rules.baseDailyUnits*high.ageFactor*high.aptitudeFactor));
 }
 assert.throws(()=>naturalFactors(15,47,0,rules));assert.throws(()=>naturalFactors(19,100,0,rules));
 assert.throws(()=>createNaturalNumericalRules({...rules,mode:'live'} as any));
});
test('daily event identity is source-neutral, excludes Season 0 and transition',()=>{
 assert.equal(dailyProgressionEventId(boundary),JSON.stringify(['progression-daily-v1',boundary.generation,1,8]));
 assert.notEqual(dailyProgressionEventId(boundary),dailyProgressionEventId({...boundary,day:9}));
 for(const b of [{...boundary,day:0},{...boundary,day:57},{...boundary,season:0},{...boundary,generation:'debug'}])assert.throws(()=>dailyProgressionEventId(b));
});
test('introduction uses verified actual vector, not invented history',async()=>{
 const {stored,player}=await fixture();
 const b=await verifiedIntroductionBaseline(stored,player.attributes);
 assert.equal(b.observedAtMs,stored.initializedAtMs);assert.equal(b.season,0);
 assert.deepEqual(b.attributes,player.attributes);
 assert.deepEqual(Object.keys(b).sort(),['attributes','day','generation','observedAtMs','playerId','season'].sort());
 await assert.rejects(verifiedIntroductionBaseline(stored,{...player.attributes,shooting:61}),/unverified/);
});
test('natural plan reuses F1 arithmetic and produces real proposed increments only; derived outputs private',async()=>{
 const {stored,player,context}=await fixture();
 const original=structuredClone(stored);
 const plan=await prepareNaturalDevelopment(player,stored,boundary,context,rules,{division:1,expectedAnnualRewardsBaseCc:10000});
 assert.ok(plan.changes.length>0);
 assert.deepEqual(stored,original);assert.equal(player.attributes.shooting,60);
 for(const c of plan.changes){
  assert.ok(c.after>c.before&&c.after<=99&&plan.allocation.allocated[c.attribute]>0);
  assert.deepEqual(c.sources,['Natural Development']);
  assert.deepEqual(Object.keys(c).sort(),['after','attribute','before','sources'].sort());
 }
 assert.ok(plan.worldUpdates&&plan.worldUpdates.marketValueBaseCc>=0&&plan.worldUpdates.destinationSalaryReference);
 assert.deepEqual(plan,await prepareNaturalDevelopment(player,stored,boundary,context,rules,{division:1,expectedAnnualRewardsBaseCc:10000}));
 assert.equal(Object.hasOwn(plan,'committedAt'),false);
});
test('no change means no history or derived recalculation; retired players rejected',async()=>{
 const {stored,player,context}=await fixture(attrs(99));
 const plan=await prepareNaturalDevelopment(player,stored,boundary,context,rules);
 assert.deepEqual(plan.changes,[]);assert.equal(plan.worldUpdates,null);
 assert.equal(plan.allocation.discardedUnits,plan.allocation.grossUnits);
 await assert.rejects(prepareNaturalDevelopment({...player,careerStatus:'retired'},stored,boundary,context,rules),/ineligible/);
 await assert.rejects(prepareNaturalDevelopment({...player,playerId:43},stored,boundary,context,rules),/mismatched/);
});
