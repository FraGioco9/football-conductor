import type {DeterministicDomainVersion} from '../../deterministic-generation-domains.mjs';
/** PRG-01/02/04/05 — isolated Natural Development plan.
 * This module prepares, but NEVER commits a sporting event. F3 combines source
 * allocations on a common pre-event snapshot; F4 owns official admission/barrier.
 * All numerical coefficients here are explicit provisional test inputs. */
import {PROGRESSION_ATTRIBUTES,applyAttributeXP,type PrivateProgression} from './attribute-xp.ts';
import {requirePrivateProgressionContext,progressionDomainDigest,type ProgressionContext} from './private-progression-context.ts';
import type {StoredProgression} from './private-progression-repository.ts';
import {allocateNaturalExperience,createNaturalAllocationRules,validateProgressionAttributes,type NaturalAllocationRules} from './position-allocation.ts';
import {calculatePositionSuitability} from '../../players-generator-core.mjs';
import {calculatePlayerMarketValueBaseCc,rawDestinationSalaryReferenceBaseCc} from '../../player-market-value.mjs';
import {salaryBounds,type Division} from '../../player-contract-policy.ts';
import type {GrowthSlowdownAge} from './numerical-rules.ts';
type Attributes=Readonly<Record<string,number>>;
export type DailyBoundary=Readonly<{generation:string;season:number;day:number}>;
export type NaturalPlayer=Readonly<{
 playerId:number;age:number;careerStatus:string;primaryPosition:string;secondaryPositions:readonly string[];
 attributes:Attributes;developmentAptitude:number;growthSlowdownAge?:GrowthSlowdownAge;
}>;
export type NaturalNumericalRules=Readonly<{
 version:string;mode:'isolated-test-only';baseDailyUnits:number;allocation:NaturalAllocationRules;
 aptitudeScale:number;youthDecay:number;collapseRate:number;
}>;
const check=(condition:unknown,message:string)=>{if(!condition)throw Error(message);};
const integer=(n:number,min:number,max:number)=>Number.isSafeInteger(n)&&n>=min&&n<=max;
const generationPattern=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export function createNaturalNumericalRules(r:NaturalNumericalRules):NaturalNumericalRules{
 check(r.mode==='isolated-test-only'&&typeof r.version==='string'&&r.version.length>0&&r.version.length<=128&&integer(r.baseDailyUnits,1,1_000_000_000_000),'invalid provisional natural rules');
 check(Number.isFinite(r.aptitudeScale)&&r.aptitudeScale>=10&&r.aptitudeScale<=1000&&Number.isFinite(r.youthDecay)&&r.youthDecay>0&&r.youthDecay<=1&&Number.isFinite(r.collapseRate)&&r.collapseRate>0&&r.collapseRate<=2,'invalid provisional development factors');
 return Object.freeze({...r,allocation:createNaturalAllocationRules(r.allocation.weights,r.allocation.secondaryShareBps)});
}
/** An illustrative smooth curve, not a C01/C02-calibrated coefficient set.
 * Same through age 24, onset 26–29, differentiable at onset; always positive.
 * Applies once to NEW accrual, never stored residual XP or thresholds. */
export function naturalFactors(age:number,aptitude:number,timingPpb:number,rules:NaturalNumericalRules){
 const r=createNaturalNumericalRules(rules);
 check(integer(age,16,39)&&integer(aptitude,1,99)&&integer(timingPpb,0,999999999),'invalid private development input');
 const onset=26+3*timingPpb/1_000_000_000;
 const ageFactor=Math.exp(-r.youthDecay*(age-16)-r.collapseRate*Math.max(0,age-onset)**2);
 const aptitudeFactor=Math.exp((aptitude-47)/r.aptitudeScale);
 check(Number.isFinite(ageFactor)&&ageFactor>0&&Number.isFinite(aptitudeFactor)&&aptitudeFactor>0,'unsafe development factors');
 // Quantize once at the gross budget; tiny positive tails may round to zero.
 // C01/C02 must certify the unit scale and no material systematic loss.
 const grossUnits=Math.round(r.baseDailyUnits*ageFactor*aptitudeFactor);
 check(integer(grossUnits,0,Number.MAX_SAFE_INTEGER),'unsafe natural XP budget');
 return {grossUnits,ageFactor,aptitudeFactor};
}
export function dailyProgressionEventId(boundary:DailyBoundary){
 check(generationPattern.test(boundary.generation)&&integer(boundary.season,1,Number.MAX_SAFE_INTEGER)&&integer(boundary.day,1,56),'invalid sporting daily boundary');
 // Natural and Training will share this ID, never a separate source event.
 return JSON.stringify(['progression-daily-v1',boundary.generation,boundary.season,boundary.day]);
}
export type HistoryBaseline=Readonly<{playerId:number;generation:string;season:number;day:number;attributes:Attributes;observedAtMs:number}>;
/** Stable existing digest contract, reused by initialization fixtures.
 * Preserve the persisted domain separator and canonical attribute order. */
export async function introductionAttributeHash(attributes:Attributes,domainVersion:DeterministicDomainVersion=1){
 validateProgressionAttributes(attributes);
 return progressionDomainDigest('baseline',domainVersion,[PROGRESSION_ATTRIBUTES.map(a=>[a,attributes[a]])]);
}
/** Reconstruct only the actual introduction vector when its F1 hash matches.
 * Never use current attributes to fabricate an older baseline after changes. */
export async function verifiedIntroductionBaseline(stored:StoredProgression,attributes:Attributes):Promise<HistoryBaseline>{
 const actual=await introductionAttributeHash(attributes,stored.domainVersion??1);
 check(actual===stored.baseline.attributeHash,'unverified introduction baseline');
 return Object.freeze({playerId:stored.state.identity.playerId,generation:stored.baseline.generation,season:stored.baseline.season,day:stored.baseline.day,attributes:Object.freeze({...attributes}),observedAtMs:stored.initializedAtMs});
}
export type ProposedHistoryChange=Readonly<{attribute:string;before:number;after:number;sources:readonly ['Natural Development']}>;
type DerivedUpdates=Readonly<{
 naturalPositionSuitability:Readonly<Record<string,number>>;marketValueBaseCc:number;
 destinationSalaryReference:ReturnType<typeof salaryBounds>|null;
}>;
/** Only actual public inputs affect valuation/reference. This is a private
 * preview of affected derived values; no wage write, ledger or forecast guess. */
export function affectedWorldUpdates(player:NaturalPlayer,attributes:Attributes,destination?:Readonly<{division:Division;expectedAnnualRewardsBaseCc:number}>):DerivedUpdates{
 const facts={age:player.age,career_status:player.careerStatus,primary_position:player.primaryPosition,secondary_positions:player.secondaryPositions,attributes};
 const marketValueBaseCc=calculatePlayerMarketValueBaseCc(facts);
 check(marketValueBaseCc!==null&&Number.isSafeInteger(marketValueBaseCc),'canonical market value unavailable');
 const naturalPositionSuitability=Object.fromEntries([player.primaryPosition,...player.secondaryPositions].map(p=>[p,calculatePositionSuitability(attributes,p)]));
 let destinationSalaryReference:ReturnType<typeof salaryBounds>|null=null;
 if(destination){
  const raw=rawDestinationSalaryReferenceBaseCc(facts,destination.expectedAnnualRewardsBaseCc);
  if(raw===null)throw Error('canonical salary reference unavailable');
  destinationSalaryReference=salaryBounds(destination.division,raw);
 }
 return {naturalPositionSuitability,marketValueBaseCc:marketValueBaseCc!,destinationSalaryReference};
}
/** Called on trusted frozen fixtures only; active entry admission, event identity
 * persistence, actual commit timestamp and atomic history are not supplied by
 * this pure planner. No callable production adapter is introduced. */
export async function prepareNaturalDevelopment(player:NaturalPlayer,stored:StoredProgression,boundary:DailyBoundary,context:ProgressionContext,rules:NaturalNumericalRules,destination?:Readonly<{division:Division;expectedAnnualRewardsBaseCc:number}>){
 const eventId=dailyProgressionEventId(boundary),r=createNaturalNumericalRules(rules);
 const bound=requirePrivateProgressionContext(context);
 check(player.careerStatus==='active'&&integer(player.playerId,1,Number.MAX_SAFE_INTEGER)&&player.playerId===stored.state.identity.playerId&&stored.drawKeyVersion===bound.keyVersion&&stored.state.rulesetVersion===bound.rules.version&&(stored.domainVersion??1)===bound.domainVersion,'ineligible or mismatched natural player');
 const allocation=allocateNaturalExperience(naturalFactors(player.age,player.developmentAptitude,stored.timingQuantilePpb,r).grossUnits,player.attributes,player.primaryPosition,player.secondaryPositions,r.allocation);
 const next=await applyDailyProgressionAllocations(player,stored,context,[{source:'Natural Development',allocated:allocation.allocated}]);
 const changes:ProposedHistoryChange[]=next.changes.map(c=>({...c,sources:['Natural Development']}));
 const naturalRulesHash=await naturalNumericalRulesHash(r,bound.domainVersion);
 // No committed timestamp or receipt fabricated. Only a proposed mutation.
 return {eventId,playerId:player.playerId,boundary:{...boundary},naturalRulesHash,allocation,attributes:next.attributes,state:next.state as PrivateProgression,changes,worldUpdates:changes.length?affectedWorldUpdates(player,next.attributes,destination):null};
}

/** Stable fingerprint of the complete provisional rules, independent of object key order. */
export async function naturalNumericalRulesHash(rules:NaturalNumericalRules,domainVersion:DeterministicDomainVersion=1){
 const r=createNaturalNumericalRules(rules);
 return progressionDomainDigest('naturalRules',domainVersion,[r.version,r.mode,r.baseDailyUnits,r.aptitudeScale,r.youthDecay,r.collapseRate,r.allocation.secondaryShareBps,[r.allocation.weights.essential,r.allocation.weights.support,r.allocation.weights.additional,r.allocation.weights.other,r.allocation.weights.outfieldKeeper]]);
}

export type DailySource='Natural Development'|'Group Training'|'Individual Training';
/** ONE application of F1 thresholds to the sum of all independently allocated
 * components. Source labels are effective positive NEW allocations, not old XP.
 * No event admission or persistence authority here. */
export async function applyDailyProgressionAllocations(player:NaturalPlayer,stored:StoredProgression,context:ProgressionContext,components:readonly Readonly<{source:DailySource;allocated:Readonly<Record<string,number>>}>[]){
 const bound=requirePrivateProgressionContext(context);
 check(player.careerStatus==='active'&&integer(player.playerId,1,Number.MAX_SAFE_INTEGER)&&player.playerId===stored.state.identity.playerId&&stored.drawKeyVersion===bound.keyVersion&&stored.state.rulesetVersion===bound.rules.version&&(stored.domainVersion??1)===bound.domainVersion,'ineligible or mismatched daily player');
 const order:readonly DailySource[]=['Natural Development','Group Training','Individual Training'];
 const seen=new Set<DailySource>();
 for(const c of components){
  check(order.includes(c.source)&&!seen.has(c.source),'invalid or duplicate daily source');seen.add(c.source);
  check(Object.entries(c.allocated).every(([a,n])=>PROGRESSION_ATTRIBUTES.includes(a)&&integer(n,0,Number.MAX_SAFE_INTEGER)&&(!n||player.attributes[a]<99)),'invalid daily source allocation');
 }
 check(seen.has('Natural Development')&&seen.has('Group Training')===seen.has('Individual Training'),'incomplete daily allocation');
 const totals=Object.fromEntries(PROGRESSION_ATTRIBUTES.map(a=>[a,components.reduce((s,c)=>{
  const n=s+(c.allocated[a]??0);check(Number.isSafeInteger(n),'unsafe combined XP budget');return n;
 },0)]));
 const next=await applyAttributeXP(player.attributes,stored.state,totals,bound.rules,bound.draw);
 const changes=next.changes.map(c=>{
  const sources=order.filter(source=>components.some(x=>x.source===source&&(x.allocated[c.attribute]??0)>0));
  check(sources.length>0,'history without effective allocation');return {...c,sources};
 });
 return {...next,changes};
}
