// #1043 opt-in daily allocation and XP application on trusted fixtures.
// No official admission, persistence, world update, migration or activation.
import {getPositionAttributeProfile,calculatePositionSuitability} from '../../players-generator-core.mjs';
import {PROGRESSION_ATTRIBUTES} from './attribute-xp.ts';
import {allocateNaturalExperience,allocatePositionExperience,allocateSpecificExperience,createNaturalAllocationRules,validateProgressionAttributes,type SaturationAllocation} from './position-allocation.ts';
import {GENERAL_TRAINING,isTrainingProgram,provisionalDrillWeights} from './training-catalog.ts';
import type {IndividualTraining} from './training-configuration.ts';
import {isTrainingDay,type FrozenTrainingInput} from './training-daily.ts';
import {affectedWorldUpdates,verifiedIntroductionBaseline,applyDailyProgressionAllocations,dailyProgressionEventId,type DailyBoundary,type DailySource,type NaturalPlayer} from './natural-development.ts';
import {progressionDigest,requirePrivateProgressionContext,type ProgressionContext} from './private-progression-context.ts';
import type {StoredProgression} from './private-progression-repository.ts';
import {createNumericalProgressionRuleset,seasonProgressionBudgets,PROGRESSION_ROLE_WEIGHTS,PROGRESSION_SECONDARY_SHARE_BPS} from './numerical-rules.ts';

const check=(condition:unknown,message:string)=>{if(!condition)throw Error(message);};
const whole=(n:number)=>Number.isSafeInteger(n)&&n>=0;
// Natural is uniform only within the approved role-type support. Recovery
// uses this same support, so saturation cannot leak into excluded attributes.
const outfieldNatural=Object.freeze(Object.fromEntries(PROGRESSION_ATTRIBUTES.filter(a=>!a.startsWith('gk_')).map(a=>[a,1])));
const keeperProfile=getPositionAttributeProfile('GK');
const goalkeeperNatural=Object.freeze(Object.fromEntries([...new Set([...keeperProfile.essential,...keeperProfile.support,...keeperProfile.additional])].map(a=>[a,1])));
check(Object.keys(outfieldNatural).length===16&&Object.keys(goalkeeperNatural).length===12,'invalid Natural support');
const roleRules=createNaturalAllocationRules(PROGRESSION_ROLE_WEIGHTS,PROGRESSION_SECONDARY_SHARE_BPS);
const rules=createNumericalProgressionRuleset();
type Attributes=NaturalPlayer['attributes'];
type Component=Readonly<{source:DailySource;allocated:SaturationAllocation['allocated']}>;
type Allocator=(amount:number)=>SaturationAllocation;

// Exact cumulative apportionment, independent of execution order or missed
// sessions. A missed session is not reassigned or caught up later.
function share(budget:number,index:number,count:number){
 const b=BigInt(budget),i=BigInt(index),n=BigInt(count);
 return Number(b*i/n-b*(i-1n)/n);
}
function trainingIndex(day:number){
 return day<=31?day-7:day-9;
}
function suitabilityWeights(role:string){
 const {essential,support,additional}=getPositionAttributeProfile(role);
 const weights=role==='GK'?[.70,.30,0]:[.65,.25,.10];
 return Object.fromEntries(PROGRESSION_ATTRIBUTES.map(a=>[
  a,essential.includes(a)?weights[0]/essential.length:support.includes(a)?weights[1]/support.length:additional.includes(a)?weights[2]/additional.length:0
 ]));
}
function normalizeTraining(amount:number,attributes:Attributes,weights:Readonly<Record<string,number>>,reference:Allocator,allocate:Allocator){
 const proposed=allocate(amount);
 const supported=PROGRESSION_ATTRIBUTES.filter(a=>proposed.allocated[a]>0);
 if(!amount||!supported.length||supported.some(a=>weights[a]===0))return proposed;
 const yieldOf=(component:SaturationAllocation)=>PROGRESSION_ATTRIBUTES.reduce((sum,a)=>
  sum+(attributes[a]<99?component.allocated[a]*weights[a]/rules.referenceThresholds[attributes[a]-1]:0),0);
 const expected=yieldOf(proposed);
 if(!expected)return proposed;
 const correction=Math.min(1.5,Math.max(.65,yieldOf(reference(amount))/expected));
 return allocate(Math.round(amount*correction));
}
function focus(amount:number,attributes:Attributes,attribute:string):SaturationAllocation{
 check(whole(amount)&&PROGRESSION_ATTRIBUTES.includes(attribute)&&attributes[attribute]<99,'invalid focus');
 return Object.freeze({allocated:Object.freeze(Object.fromEntries(PROGRESSION_ATTRIBUTES.map(a=>[a,a===attribute?amount:0]))),grossUnits:amount,initiallySaturatedUnits:0,recoveredUnits:0,discardedUnits:0});
}

/** Initial suitability must be the verified immutable career baseline, never
 * reconstructed from today's attributes. The adapter supplying this input is
 * deliberately not part of this source-only slice. All sources share one
 * pre-event attribute snapshot. Nominal vs effective Training XP is explicit. */
export function planDailyProgressionAllocations(player:NaturalPlayer,initialSuitability:number,day:number,input:FrozenTrainingInput){
 check(player.careerStatus==='active'&&whole(player.playerId)&&player.playerId>0,'ineligible daily player');
 check(Number.isInteger(day)&&day>=1&&day<=56,'invalid sporting day');
 validateProgressionAttributes(player.attributes);
 const attrs=player.attributes,primary=player.primaryPosition,secondary=player.secondaryPositions;
 const weights=suitabilityWeights(primary);
 check(Array.isArray(secondary)&&secondary.length<=5&&!secondary.includes(primary)&&new Set(secondary).size===secondary.length,'invalid natural positions');
 for(const role of secondary)getPositionAttributeProfile(role);
 check(input.kind==='eligible'||input.kind==='ineligible','missing training eligibility');
 const budgets=seasonProgressionBudgets(initialSuitability,player.developmentAptitude,player.age,primary,player.growthSlowdownAge);
 const naturalAllocation=allocateSpecificExperience(share(budgets.natural,day,56),attrs,primary==='GK'?goalkeeperNatural:outfieldNatural);
 const components:Component[]=[{source:'Natural Development',allocated:naturalAllocation.allocated}];
 let groupAllocation:SaturationAllocation|null=null,individualAllocation:SaturationAllocation|null=null;
 let individual:IndividualTraining|null=null;
 let nominalTrainingUnits=0;
 if(input.kind==='eligible'){
  check(isTrainingProgram(input.program),'invalid training program');
  const selected=input.individual;
  if(selected.mode==='Position'){
   check([primary,...secondary].includes(selected.position),'position is not natural');
   individual=selected;
  }else if(selected.mode==='Focus'){
   check(PROGRESSION_ATTRIBUTES.includes(selected.attribute),'invalid individual focus');
   individual=attrs[selected.attribute]===99?{mode:'Position',position:primary}:selected;
  }else throw Error('invalid individual mode');
  if(isTrainingDay(day)){
   nominalTrainingUnits=share(budgets.training,trainingIndex(day),45);
   const group=Math.floor(nominalTrainingUnits/2),personal=nominalTrainingUnits-group;
   const general:Allocator=amount=>allocateNaturalExperience(amount,attrs,primary,secondary,roleRules);
   const position:Allocator=amount=>allocatePositionExperience(amount,attrs,primary,PROGRESSION_ROLE_WEIGHTS);
   const program=input.program;
   groupAllocation=program===GENERAL_TRAINING?general(group):
    normalizeTraining(group,attrs,weights,general,amount=>allocateSpecificExperience(amount,attrs,provisionalDrillWeights(program,'isolated-test-only')));
   if(individual.mode==='Position'){
    individualAllocation=allocatePositionExperience(personal,attrs,individual.position,PROGRESSION_ROLE_WEIGHTS);
   }else{
    const attribute=individual.attribute;
    individualAllocation=normalizeTraining(personal,attrs,weights,position,amount=>focus(amount,attrs,attribute));
   }
   components.push({source:'Group Training',allocated:groupAllocation.allocated},{source:'Individual Training',allocated:individualAllocation.allocated});
  }
 }
 return {naturalAllocation,groupAllocation,individualAllocation,individual,nominalTrainingUnits,
  effectiveTrainingUnits:(groupAllocation?.grossUnits??0)+(individualAllocation?.grossUnits??0),components:Object.freeze(components)};
}

/** Reuse the canonical one-pass threshold engine; never run Natural and
 * Training separately. No call site in the official event-admission path. */
export async function prepareCalibratedJointDailyDevelopment(player:NaturalPlayer,initialSuitability:number,stored:StoredProgression,boundary:DailyBoundary,context:ProgressionContext,input:FrozenTrainingInput){
 const eventId=dailyProgressionEventId(boundary);
 const bound=requirePrivateProgressionContext(context);
 check(bound.rules.version===rules.version&&bound.rules.variationBps===rules.variationBps&&
  bound.rules.referenceThresholds.length===rules.referenceThresholds.length&&
  bound.rules.referenceThresholds.every((t,i)=>t===rules.referenceThresholds[i]),'ruleset mismatch');
 const plan=planDailyProgressionAllocations(player,initialSuitability,boundary.day,input);
 const next=await applyDailyProgressionAllocations(player,stored,context,plan.components);
 const nextIndividual=plan.individual?.mode==='Focus'&&next.attributes[plan.individual.attribute]===99?
  {mode:'Position' as const,position:player.primaryPosition}:plan.individual;
 return {...plan,...next,eventId,playerId:player.playerId,nextIndividual};
}

/** Daily event adapter: derive the budget from the authenticated introduction
 * vector, never the player's current attributes. The canonical primary natural
 * role is stable; the caller must supply the trusted canonical player snapshot.
 * This only prepares the candidate; the existing repository owns atomic writes. */
export async function prepareCalibratedDailyEvent(player:NaturalPlayer,baselineAttributes:Attributes,stored:StoredProgression,boundary:DailyBoundary,context:ProgressionContext,input:FrozenTrainingInput){
 check(player.playerId===stored.state.identity.playerId,'progression baseline identity mismatch');
 const baseline=await verifiedIntroductionBaseline(stored,baselineAttributes);
 const initialSuitability=Math.max(1,Math.min(99,calculatePositionSuitability(baseline.attributes,player.primaryPosition,'70-30')));
 const plan=await prepareCalibratedJointDailyDevelopment(player,initialSuitability,stored,boundary,context,input);
 return {...plan,worldUpdates:plan.changes.length?affectedWorldUpdates(player,plan.attributes):null};
}

/** The calibrated model is versioned independently of legacy fixture
 * coefficients. Preserve the existing request binding as well, so legacy
 * receipt arguments cannot be changed during retry. */
export async function calibratedDailyRulesHash(context:ProgressionContext,legacyRequestHash:string){
 const bound=requirePrivateProgressionContext(context);
 check(bound.rules.version===rules.version&&bound.rules.variationBps===rules.variationBps&&
  bound.rules.referenceThresholds.length===rules.referenceThresholds.length&&
  bound.rules.referenceThresholds.every((t,i)=>t===rules.referenceThresholds[i]),'ruleset mismatch');
 return progressionDigest(['player-progression-daily-v1',bound.rulesetHash,legacyRequestHash]);
}
