/** Isolated joint Natural + Training planner; NO persistence or calendar hook.
 * F3 persistence must use F2's single event/player receipt, never grant Natural
 * first and Training afterward. F4 establishes authoritative frozen eligibility. */
import {PROGRESSION_ATTRIBUTES} from './attribute-xp.ts';
import {allocateNaturalExperience,allocatePositionExperience,allocateSpecificExperience,validateProgressionAttributes,type SaturationAllocation} from './position-allocation.ts';
import {GENERAL_TRAINING,isTrainingProgram,provisionalDrillWeights,PROVISIONAL_DRILL_VERSION,type TrainingProgram} from './training-catalog.ts';
import type {IndividualTraining} from './training-configuration.ts';
import {affectedWorldUpdates,applyDailyProgressionAllocations,dailyProgressionEventId,naturalFactors,naturalNumericalRulesHash,createNaturalNumericalRules,type NaturalPlayer,type DailyBoundary,type NaturalNumericalRules,type DailySource} from './natural-development.ts';
import {progressionDomainDigest,requirePrivateProgressionContext,type ProgressionContext} from './private-progression-context.ts';
import type {StoredProgression} from './private-progression-repository.ts';
const check=(c:unknown,m:string)=>{if(!c)throw Error(m);};
export function isTrainingDay(day:number){return Number.isSafeInteger(day)&&((day>=8&&day<=31)||(day>=34&&day<=54));}
export type FrozenTrainingInput=Readonly<{kind:'ineligible'}|{kind:'eligible';program:TrainingProgram;individual:IndividualTraining}>;
export type TrainingNumericalRules=Readonly<{version:string;mode:'isolated-test-only';baseDailyUnits:number}>;
function validateTrainingRules(r:TrainingNumericalRules){
 check(r.mode==='isolated-test-only'&&typeof r.version==='string'&&r.version.length>0&&r.version.length<=128&&Number.isSafeInteger(r.baseDailyUnits)&&r.baseDailyUnits>=1&&r.baseDailyUnits<=1_000_000_000_000,'invalid provisional training rules');
 return Object.freeze({...r});
}
function focus(units:number,attributes:NaturalPlayer['attributes'],attribute:string):SaturationAllocation{
 validateProgressionAttributes(attributes);
 check(PROGRESSION_ATTRIBUTES.includes(attribute)&&attributes[attribute]<99,'invalid individual focus');
 return Object.freeze({allocated:Object.freeze(Object.fromEntries(PROGRESSION_ATTRIBUTES.map(a=>[a,a===attribute?units:0]))),grossUnits:units,initiallySaturatedUnits:0,recoveredUnits:0,discardedUnits:0});
}
/** The eligible discriminator is trusted isolated fixture input, never a request
 * permission or evidence of actual contract/active club admission. */
export async function prepareJointDailyDevelopment(player:NaturalPlayer,stored:StoredProgression,boundary:DailyBoundary,context:ProgressionContext,natural:NaturalNumericalRules,training:TrainingNumericalRules,input:FrozenTrainingInput){
 const eventId=dailyProgressionEventId(boundary),n=createNaturalNumericalRules(natural),t=validateTrainingRules(training);
 check(player.careerStatus==='active','ineligible daily player');
 check(input.kind==='eligible'||input.kind==='ineligible','missing training eligibility');
 const factors=naturalFactors(player.age,player.developmentAptitude,stored.timingQuantilePpb,n);
 const naturalAllocation=allocateNaturalExperience(factors.grossUnits,player.attributes,player.primaryPosition,player.secondaryPositions,n.allocation);
 const components:{source:DailySource;allocated:SaturationAllocation['allocated']}[]=[{source:'Natural Development',allocated:naturalAllocation.allocated}];
 let groupAllocation:SaturationAllocation|null=null,individualAllocation:SaturationAllocation|null=null;
 let individual:IndividualTraining|null=null;
 if(input.kind==='eligible'){
  check(isTrainingProgram(input.program),'invalid training program');
  const selected=input.individual;
  if(selected.mode==='Position'){
   check([player.primaryPosition,...player.secondaryPositions].includes(selected.position),'position is not natural');individual=selected;
  }else if(selected.mode==='Focus'){
   check(PROGRESSION_ATTRIBUTES.includes(selected.attribute),'invalid individual focus');
   individual=player.attributes[selected.attribute]===99?{mode:'Position',position:player.primaryPosition}:selected;
  }else throw Error('invalid individual mode');
  if(isTrainingDay(boundary.day)){
   // Apply shared age/aptitude once to total Training, then split. For an odd
   // indivisible unit, Group takes floor and Individual the remainder.
   const gross=naturalFactors(player.age,player.developmentAptitude,stored.timingQuantilePpb,{...n,baseDailyUnits:t.baseDailyUnits}).grossUnits;
   const group=Math.floor(gross/2),individualUnits=gross-group;
   groupAllocation=input.program===GENERAL_TRAINING?allocateNaturalExperience(group,player.attributes,player.primaryPosition,player.secondaryPositions,n.allocation):
    allocateSpecificExperience(group,player.attributes,provisionalDrillWeights(input.program,t.mode));
   individualAllocation=individual.mode==='Position'?allocatePositionExperience(individualUnits,player.attributes,individual.position,n.allocation.weights):focus(individualUnits,player.attributes,individual.attribute);
   components.push({source:'Group Training',allocated:groupAllocation.allocated},{source:'Individual Training',allocated:individualAllocation.allocated});
  }
 }
 const next=await applyDailyProgressionAllocations(player,stored,context,components);
 // System fallback for subsequent events only; never redistribute crossing
 // overflow or change the frozen current component after another source hits 99.
 const nextIndividual=individual?.mode==='Focus'&&next.attributes[individual.attribute]===99?{mode:'Position' as const,position:player.primaryPosition}:individual;
 const rulesHash=await progressionDomainDigest('jointDailyRules',requirePrivateProgressionContext(context).domainVersion,[await naturalNumericalRulesHash(n,requirePrivateProgressionContext(context).domainVersion),t.version,t.mode,t.baseDailyUnits,PROVISIONAL_DRILL_VERSION]);
 return {eventId,playerId:player.playerId,rulesHash,naturalAllocation,groupAllocation,individualAllocation,attributes:next.attributes,state:next.state,changes:next.changes,nextIndividual,worldUpdates:next.changes.length?affectedWorldUpdates(player,next.attributes):null};
}
