import {calculatePositionSuitability,seededRandom,type TrialResult} from './players-generator-core.mjs';
import {applyAttributeXP,initializeProgression,PROGRESSION_ATTRIBUTES} from './domain/progression/attribute-xp.ts';
import {allocateNaturalDevelopment,allocateNaturalExperience,allocatePositionExperience,createNaturalAllocationRules} from './domain/progression/position-allocation.ts';
import {createNumericalProgressionRuleset,seasonProgressionBudgets,selectGrowthSlowdownAge,PROGRESSION_ROLE_WEIGHTS,PROGRESSION_SECONDARY_SHARE_BPS} from './domain/progression/numerical-rules.ts';

const rules=createNumericalProgressionRuleset();
const roleRules=createNaturalAllocationRules(PROGRESSION_ROLE_WEIGHTS,PROGRESSION_SECONDARY_SHARE_BPS);

/** Apply neutral seasonal XP to the age-16 draw before the player enters the world. */
export async function applyGenerationProgression(trial:TrialResult){
 return Promise.all(trial.candidates.map(async (candidate,index)=>{
  if(candidate.initial_age===16)return {candidate};
  const {primary_position:primary,secondary_positions:secondary,development_aptitude:aptitude}=candidate;
  const seed=JSON.stringify(['generation-progression-v1',trial.seed,index]);
  const growthSlowdownAge=selectGrowthSlowdownAge(seededRandom(seed+':slowdown')());
  const random=seededRandom(seed+':xp');
  const draw=async()=>Math.floor(random()*2**32);
  let attributes=candidate.attributes;
  const initialSuitability=Math.max(1,Math.min(99,calculatePositionSuitability(attributes,primary,'70-30')));
  let state=await initializeProgression(attributes,{originGeneration:'generation-progression-v1',playerId:index+1},rules,draw);
  for(let age=16;age<candidate.initial_age;age++){
   const {natural,training,sporting}=seasonProgressionBudgets(initialSuitability,aptitude,age,primary,growthSlowdownAge);
   if(natural+training+sporting===0)break;
   // General group training, individual training in the primary role, and
   // neutral match exposure. Accumulate each source on the same season baseline.
   const group=Math.floor(training/2),attendance=Math.round(sporting/10);
   const naturalXP=allocateNaturalDevelopment(natural,attributes,primary,secondary,roleRules).allocated;
   const generalXP=allocateNaturalExperience(group+attendance,attributes,primary,secondary,roleRules).allocated;
   const primaryXP=allocatePositionExperience(training-group+sporting-attendance,attributes,primary,PROGRESSION_ROLE_WEIGHTS).allocated;
   const allocated=Object.fromEntries(PROGRESSION_ATTRIBUTES.map(key=>[key,naturalXP[key]+generalXP[key]+primaryXP[key]]));
   ({attributes,state}=await applyAttributeXP(attributes,state,allocated,rules,draw));
  }
  return {candidate:{...candidate,attributes},growthSlowdownAge};
 }));
}
