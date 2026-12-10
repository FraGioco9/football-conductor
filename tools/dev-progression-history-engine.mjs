// #1053 — deterministic synthetic profile; exact #1043 arithmetic.
// No event admission, persistence, official player identity, live keys or data reads.
import assert from 'node:assert/strict';
import {generateTrialWithCatalog,calculatePositionSuitability} from '../backend/src/players-generator-core.mjs';
import {loadRuntimePlayerCatalog} from '../backend/src/players-catalog.mjs';
import {PROGRESSION_ATTRIBUTES,initializeProgression} from '../backend/src/domain/progression/attribute-xp.ts';
import {createNumericalProgressionRuleset,seasonProgressionBudgets} from '../backend/src/domain/progression/numerical-rules.ts';
import {createPrivateProgressionContext,requirePrivateProgressionContext} from '../backend/src/domain/progression/private-progression-context.ts';
import {prepareCalibratedJointDailyDevelopment} from '../backend/src/domain/progression/daily-allocation.ts';
import {prepareSportingExperience} from '../backend/src/domain/progression/sporting-experience.ts';
import {introductionAttributeHash} from '../backend/src/domain/progression/natural-development.ts';
import {GENERAL_TRAINING} from '../backend/src/domain/progression/training-catalog.ts';
import {DEBUG_CONTROL_LIMITS} from './dev-debug-config.mjs';

const target=47,aptitude=65,age=16,primaryPosition='ST',playerId=1053;
const generation='00000000-0000-4000-8000-000000001053';
const maxSeason=DEBUG_CONTROL_LIMITS.season.max;
const candidate=generateTrialWithCatalog({count:1,seed:'debug-progression-1053-v1',age,primaryNationality:'ITA',primaryPosition,primarySuitability:target,developmentAptitude:aptitude,goalkeeperSuitability:'70-30'},loadRuntimePlayerCatalog()).candidates[0];
assert.equal(candidate.primary_position,primaryPosition);
assert.equal(candidate.initial_age,age);
assert.equal(candidate.development_aptitude,aptitude);
let player={playerId,age,careerStatus:'active',primaryPosition,secondaryPositions:candidate.secondary_positions,attributes:candidate.attributes,developmentAptitude:aptitude};
const suitability=p=>Math.max(1,Math.min(99,calculatePositionSuitability(p.attributes,p.primaryPosition,'70-30')));
const initialSuitability=suitability(player),initialAttributes={...player.attributes};
assert.ok(Math.abs(initialSuitability-target)<=.500001,'generated suitability target');
assert.ok(PROGRESSION_ATTRIBUTES.every(a=>Number.isInteger(initialAttributes[a])&&initialAttributes[a]>=1&&initialAttributes[a]<=95));
const rules=createNumericalProgressionRuleset();
// Fixed fixture-only bytes, not a credential and not a production draw key.
const key=await crypto.subtle.importKey('raw',new Uint8Array(32).fill(53),{name:'HMAC',hash:'SHA-256'},false,['sign']);
const context=await createPrivateProgressionContext(rules,'debug-progression-fixture',key);
const state=await initializeProgression(initialAttributes,{originGeneration:generation,playerId},rules,requirePrivateProgressionContext(context).draw);
let stored={state,drawKeyVersion:context.keyVersion,timingQuantilePpb:500000000,initializedAtMs:1800000000000,baseline:{attributeHash:await introductionAttributeHash(initialAttributes),generation,revision:0,season:0,day:0}};
const sources={'Natural Development':'natural_development','Group Training':'group_training','Individual Training':'individual_training','Sporting Experience':'sporting_experience'};
const events=[],seasonEnds=[];
function advance(next,tick,phase){
 const changes=next.changes.map(c=>{
  assert.equal(c.before,player.attributes[c.attribute]);
  assert.equal(c.after,next.attributes[c.attribute]);
  assert.ok(c.after>c.before&&c.after<=99);
  const mapped=c.sources.map(s=>sources[s]);
  assert.ok(mapped.length&&mapped.every(Boolean));
  return {attribute:c.attribute,before:c.before,after:c.after,delta:c.after-c.before,sources:mapped};
 });
 assert.equal(new Set(changes.map(c=>c.attribute)).size,changes.length);
 for(const a of PROGRESSION_ATTRIBUTES){
  assert.equal(next.attributes[a],changes.find(c=>c.attribute===a)?.after??player.attributes[a]);
  const x=next.state.byAttribute[a];
  if(next.attributes[a]===99)assert.equal(x,undefined);
  else assert.ok(x&&Number.isSafeInteger(x.residualUnits)&&x.residualUnits>=0&&x.residualUnits<x.thresholdUnits);
 }
 if(changes.length)events.push({tick,phase,changes});
 player={...player,attributes:next.attributes};stored={...stored,state:next.state};
}
for(let season=1;season<=maxSeason;season++){
 player={...player,age:age+season-1};
 const budget=seasonProgressionBudgets(initialSuitability,aptitude,player.age,primaryPosition);
 let natural=0,training=0,sporting=0,appearances=0;
 for(let day=1;day<=56;day++){
  const tick=(season-1)*56+day;
  const daily=await prepareCalibratedJointDailyDevelopment(player,initialSuitability,stored,{generation,season,day},context,{kind:'eligible',program:GENERAL_TRAINING,individual:{mode:'Position',position:primaryPosition}});
  natural+=daily.naturalAllocation.grossUnits;training+=daily.nominalTrainingUnits;
  advance(daily,tick,'daily');
  if(Math.floor(day*25/56)>Math.floor((day-1)*25/56)){
   const match=await prepareSportingExperience(player,initialSuitability,stored,context,{kind:'played',position:primaryPosition,minutes:88,opponentStartingXISuitability:suitability(player),rating:{kind:'rated',value:6}});
   sporting+=match.grossUnits;appearances++;
   advance(match,tick,'sporting');
  }
 }
 assert.equal(natural,budget.natural);assert.equal(training,budget.training);
 assert.equal(appearances,25);assert.ok(Math.abs(sporting-budget.sporting)<=38);
 seasonEnds.push({season,age:player.age,attributes:{...player.attributes},suitability:suitability(player),appearances});
}
// Only synthetic display evidence leaves this process, never XP state or key.
console.log(JSON.stringify({version:rules.version,initialSuitability,target,aptitude,age,primaryPosition,maxSeason,initialAttributes,events,seasonEnds}));
