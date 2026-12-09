// #1043 — deterministic career diagnostic on the canonical arithmetic.
// No database, official match evidence, retirement simulation or activation.
// Descriptive sample, not the final world population or a rarity acceptance gate.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {generateTrialWithCatalog,calculatePositionSuitability,getPositionAttributeProfile} from '../src/players-generator-core.mjs';
import {loadRuntimePlayerCatalog} from '../src/players-catalog.mjs';
import {PROGRESSION_ATTRIBUTES,initializeProgression} from '../src/domain/progression/attribute-xp.ts';
import {createNumericalProgressionRuleset,seasonProgressionBudgets} from '../src/domain/progression/numerical-rules.ts';
import {createPrivateProgressionContext,requirePrivateProgressionContext} from '../src/domain/progression/private-progression-context.ts';
import {prepareCalibratedJointDailyDevelopment} from '../src/domain/progression/daily-allocation.ts';
import {prepareSportingExperience} from '../src/domain/progression/sporting-experience.ts';
import {introductionAttributeHash,type NaturalPlayer} from '../src/domain/progression/natural-development.ts';
import type {StoredProgression} from '../src/domain/progression/private-progression-repository.ts';
import type {IndividualTraining} from '../src/domain/progression/training-configuration.ts';
import {GENERAL_TRAINING} from '../src/domain/progression/training-catalog.ts';

const roles='GK RB CB LB RWB LWB DM CM AM RM LM RW LW ST'.split(' ');
const generation='00000000-0000-4000-8000-000000001043';
const sum=(values:Readonly<Record<string,number>>)=>Object.values(values).reduce((a,b)=>a+b,0);
const suit=(p:NaturalPlayer)=>Math.max(1,Math.min(99,calculatePositionSuitability(p.attributes,p.primaryPosition,'70-30')));
const fixtures=loadRuntimePlayerCatalog();
const rules=createNumericalProgressionRuleset();
const anchors=[[45,99],[65,47],[85,1],[85,99]] as const;
const grid=([45,55,65,75,85].flatMap(s=>[1,25,47,75,99].map(a=>[s,a] as const))).filter(([s,a])=>!anchors.some(([as,aa])=>as===s&&aa===a));
const keeperNatural='gk_reflexes gk_handling gk_positioning gk_aerial agility positioning decisions composure passing technique vision stamina'.split(' ');
const average=(values:readonly number[])=>values.reduce((a,b)=>a+b,0)/values.length;
const rounded=(n:number)=>Number(n.toFixed(5));
function profile(role:string,id:number,anchor?:readonly [number,number]):NaturalPlayer{
 const candidate=generateTrialWithCatalog({count:1,seed:'progression-career:'+id,age:16,primaryNationality:'ITA',primaryPosition:role,goalkeeperSuitability:'70-30',...(anchor?{primarySuitability:anchor[0],developmentAptitude:anchor[1]}:{})},fixtures).candidates[0];
 assert.equal(candidate.primary_position,role);
 assert.equal(candidate.initial_age,16);
 if(anchor)assert.equal(candidate.development_aptitude,anchor[1]);
 return {playerId:id,age:16,careerStatus:'active',primaryPosition:role,secondaryPositions:candidate.secondary_positions,attributes:candidate.attributes,developmentAptitude:candidate.development_aptitude};
}
type CareerResult={initial:number;final:number;gain:number;aptitude:number;role:string;initialMax:number;finalMax:number;targetGain:number;outfieldGkGain:number|null;outfieldGkFinal:number|null;new99:number;attributes:NaturalPlayer['attributes'];state:StoredProgression['state']};
const maxima=(attributes:NaturalPlayer['attributes'])=>Math.max(...Object.values(attributes));
const gkMean=(attributes:NaturalPlayer['attributes'])=>average(PROGRESSION_ATTRIBUTES.filter(a=>a.startsWith('gk_')).map(a=>attributes[a]));
function assertStep(before:NaturalPlayer['attributes'],after:NaturalPlayer['attributes'],state:StoredProgression['state']){
 for(const a of PROGRESSION_ATTRIBUTES){
  const n=after[a];
  assert.ok(Number.isInteger(n)&&n>=before[a]&&n<=99);
  const x=state.byAttribute[a];
  if(n===99)assert.equal(x,undefined);
  else assert.ok(x&&Number.isSafeInteger(x.residualUnits)&&x.residualUnits>=0&&x.residualUnits<x.thresholdUnits);
 }
}
test('canonical career diagnostic: 14 roles, 25-cell grid and paired General/Focus profiles',{timeout:240_000},async()=>{
 const key=await crypto.subtle.importKey('raw',new Uint8Array(32).fill(43),{name:'HMAC',hash:'SHA-256'},false,['sign']);
 const context=await createPrivateProgressionContext(rules,'progression-career-fixture',key);
 const draw=requirePrivateProgressionContext(context).draw;
 async function career(start:NaturalPlayer,focus:boolean):Promise<CareerResult>{
  const initial=suit(start),target=getPositionAttributeProfile(start.primaryPosition).essential[0];
  const initialState=await initializeProgression(start.attributes,{originGeneration:generation,playerId:start.playerId},rules,draw);
  let stored:StoredProgression={state:initialState,drawKeyVersion:context.keyVersion,timingQuantilePpb:500000000,initializedAtMs:1800000000000,baseline:{attributeHash:await introductionAttributeHash(start.attributes),generation,revision:0,season:0,day:0}};
  let player=start;
  let individual:IndividualTraining=focus&&start.attributes[target]<99?{mode:'Focus',attribute:target}:{mode:'Position',position:start.primaryPosition};
  for(let age=16;age<=35;age++){
   player={...player,age};
   const budget=seasonProgressionBudgets(initial,player.developmentAptitude,age,player.primaryPosition);
   const beforeYear=player.attributes;
   let natural=0,training=0,sporting=0,matches=0;
   for(let day=1;day<=56;day++){
    const daily=await prepareCalibratedJointDailyDevelopment(player,initial,stored,{generation,season:age-15,day},context,{kind:'eligible',program:GENERAL_TRAINING,individual});
    natural+=daily.naturalAllocation.grossUnits;training+=daily.nominalTrainingUnits;
    assert.equal(sum(daily.naturalAllocation.allocated)+daily.naturalAllocation.discardedUnits,daily.naturalAllocation.grossUnits);
    for(const a of PROGRESSION_ATTRIBUTES)if(player.primaryPosition==='GK'?!keeperNatural.includes(a):a.startsWith('gk_'))assert.equal(daily.naturalAllocation.allocated[a],0);
    for(const allocation of [daily.groupAllocation,daily.individualAllocation])if(allocation)assert.equal(sum(allocation.allocated)+allocation.discardedUnits,allocation.grossUnits);
    assertStep(player.attributes,daily.attributes,daily.state);
    player={...player,attributes:daily.attributes};stored={...stored,state:daily.state};
    individual=daily.nextIndividual??individual;
    // 25 neutral 88-minute appearances; synthetic schedule, not official fixtures.
    if(Math.floor(day*25/56)>Math.floor((day-1)*25/56)){
     const match=await prepareSportingExperience(player,initial,stored,context,{kind:'played',position:player.primaryPosition,minutes:88,opponentStartingXISuitability:suit(player),rating:{kind:'rated',value:6}});
     sporting+=match.grossUnits;matches++;
     assert.equal(sum(match.allocated)+match.discardedUnits,match.grossUnits);
     assertStep(player.attributes,match.attributes,match.state);
     player={...player,attributes:match.attributes};stored={...stored,state:match.state};
     if(individual.mode==='Focus'&&player.attributes[individual.attribute]===99)individual={mode:'Position',position:player.primaryPosition};
    }
   }
   assert.equal(matches,25);assert.equal(natural,budget.natural);assert.equal(training,budget.training);
   assert.ok(Math.abs(sporting-budget.sporting)<=38,'neutral sporting quantization');
   if(age===35){assert.deepEqual(player.attributes,beforeYear);assert.equal(natural+training+sporting,0);}
  }
  const final=suit(player);
  return {initial,final,gain:final-initial,aptitude:start.developmentAptitude,role:start.primaryPosition,initialMax:maxima(start.attributes),finalMax:maxima(player.attributes),targetGain:player.attributes[target]-start.attributes[target],outfieldGkGain:start.primaryPosition==='GK'?null:gkMean(player.attributes)-gkMean(start.attributes),outfieldGkFinal:start.primaryPosition==='GK'?null:gkMean(player.attributes),new99:PROGRESSION_ATTRIBUTES.filter(a=>start.attributes[a]<99&&player.attributes[a]===99).length,attributes:player.attributes,state:stored.state};
 }
 const stats=(rows:CareerResult[])=>({n:rows.length,initial:rounded(average(rows.map(r=>r.initial))),aptitude:rounded(average(rows.map(r=>r.aptitude))),meanGain:rounded(average(rows.map(r=>r.gain))),meanFinal:rounded(average(rows.map(r=>r.final))),maxFinal:rounded(Math.max(...rows.map(r=>r.final))),primary99:rows.filter(r=>r.final>=99-1e-9).length,new99Careers:rows.filter(r=>r.new99>0).length,minGain:rounded(Math.min(...rows.map(r=>r.gain))),maxGain:rounded(Math.max(...rows.map(r=>r.gain))),initialAtLeast:Object.fromEntries([90,95,98,99].map(n=>[n,rows.filter(r=>r.initialMax>=n).length])),finalAtLeast:Object.fromEntries([90,95,98,99].map(n=>[n,rows.filter(r=>r.finalMax>=n).length])),meanTargetGain:rounded(average(rows.map(r=>r.targetGain))),meanOutfieldGkGain:rounded(average(rows.flatMap(r=>r.outfieldGkGain===null?[]:[r.outfieldGkGain]))),meanOutfieldGkFinal:rounded(average(rows.flatMap(r=>r.outfieldGkFinal===null?[]:[r.outfieldGkFinal])))});
 let id=1;
 const anchorResults=[];
 for(const anchor of anchors){
  const rows:CareerResult[]=[];
  for(const role of roles)rows.push(await career(profile(role,id++,anchor),false));
  anchorResults.push({suitabilityTarget:anchor[0],aptitudeTarget:anchor[1],...stats(rows)});
 }
 const generalRows:CareerResult[]=[],focusRows:CareerResult[]=[];
 let replay:CareerResult|undefined;
 for(const role of roles)for(let k=0;k<2;k++){
  const p=profile(role,id++);
  const general=await career(p,false),focus=await career(p,true);
  assert.equal(general.initial,focus.initial);assert.equal(general.aptitude,focus.aptitude);
  if(!replay){replay=await career(p,false);assert.deepEqual(replay,general);}
  generalRows.push(general);focusRows.push(focus);
 }
 // Preserve the original four anchor and paired-profile seeds; append the
 // remaining 21 cells for the complete approved table.
 for(const anchor of grid){
  const rows:CareerResult[]=[];
  for(const role of roles)rows.push(await career(profile(role,id++,anchor),false));
  anchorResults.push({suitabilityTarget:anchor[0],aptitudeTarget:anchor[1],...stats(rows)});
 }
 anchorResults.sort((a,b)=>a.suitabilityTarget-b.suitabilityTarget||a.aptitudeTarget-b.aptitudeTarget);
 const differences=generalRows.map((r,i)=>focusRows[i].gain-r.gain);
 const result={schema:'progression-career-diagnostic-1',profiles:378,careers:406,replays:1,simulatedSeasons:8120,ageRange:[16,35],scope:'synthetic full exposure; canonical generated entry; retirement disabled; no official fixtures or world distribution',anchors:anchorResults,general:stats(generalRows),focus:stats(focusRows),paired:{n:differences.length,meanDelta:rounded(average(differences)),meanAbsoluteDelta:rounded(average(differences.map(Math.abs))),maxAbsoluteDelta:rounded(Math.max(...differences.map(Math.abs)))},roles:roles.map(role=>({role,general:rounded(average(generalRows.filter(r=>r.role===role).map(r=>r.gain))),focus:rounded(average(focusRows.filter(r=>r.role===role).map(r=>r.gain)))}))};
 assert.equal(generalRows.length,28);assert.equal(focusRows.length,28);assert.equal(anchorResults.length,25);assert.equal(anchorResults.reduce((n,r)=>n+r.n,0),350);
 // Descriptive results, deliberately no unapproved rarity or mean-gain limits.
 console.log('PROGRESSION_CAREER_DIAGNOSTIC '+JSON.stringify(result));
});
