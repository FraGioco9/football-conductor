// #1043 opt-in daily allocation and XP application on trusted fixtures.
// No official admission, persistence, world update, migration or activation.
import {getPositionAttributeProfile,calculatePositionSuitability} from '../../backend/src/players-generator-core.mjs';
import {PROGRESSION_ATTRIBUTES} from '../../backend/src/domain/progression/attribute-xp.ts';
import {allocateNaturalExperience,allocatePositionExperience,allocateSpecificExperience,createNaturalAllocationRules,validateProgressionAttributes,type SaturationAllocation} from '../../backend/src/domain/progression/position-allocation.ts';
import {GENERAL_TRAINING,isTrainingProgram,provisionalDrillWeights} from '../../backend/src/domain/progression/training-catalog.ts';
import type {IndividualTraining} from '../../backend/src/domain/progression/training-configuration.ts';
import type {FrozenTrainingInput} from '../../backend/src/domain/progression/training-daily.ts';
const isTrainingDay=(day:number)=>Number.isSafeInteger(day)&&((day>=8&&day<=31)||(day>=34&&day<=54));
import {createNumericalProgressionRuleset,seasonProgressionBudgets,PROGRESSION_ROLE_WEIGHTS,PROGRESSION_SECONDARY_SHARE_BPS} from '../../backend/src/domain/progression/numerical-rules.ts';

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
type NaturalPlayer={careerStatus:string;playerId:number;attributes:Readonly<Record<string,number>>;primaryPosition:string;secondaryPositions:readonly string[];developmentAptitude:number;age:number};
type Attributes=NaturalPlayer['attributes'];
type DailySource='Natural Development'|'Group Training'|'Individual Training';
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
 check(Number.isInteger(day)&&day>=1&&day<=55,'invalid sporting day');
 validateProgressionAttributes(player.attributes);
 const attrs=player.attributes,primary=player.primaryPosition,secondary=player.secondaryPositions;
 const weights=suitabilityWeights(primary);
 check(Array.isArray(secondary)&&secondary.length<=5&&!secondary.includes(primary)&&new Set(secondary).size===secondary.length,'invalid natural positions');
 for(const role of secondary)getPositionAttributeProfile(role);
 check(input.kind==='eligible'||input.kind==='ineligible','missing training eligibility');
 const budgets=seasonProgressionBudgets(initialSuitability,player.developmentAptitude,player.age,primary);
 const naturalAllocation=allocateSpecificExperience(share(budgets.natural,day,55),attrs,primary==='GK'?goalkeeperNatural:outfieldNatural);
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

