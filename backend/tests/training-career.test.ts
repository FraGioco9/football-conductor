// #1043 — training-only calibration diagnostic. No Sporting XP, database,
// official eligibility, new generator policy, or world activation.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {generateTrialWithCatalog,calculatePositionSuitability,getPositionAttributeProfile} from '../src/players-generator-core.mjs';
import {loadRuntimePlayerCatalog} from '../src/players-catalog.mjs';
import {PROGRESSION_ATTRIBUTES,initializeProgression} from '../src/domain/progression/attribute-xp.ts';
import {createNumericalProgressionRuleset,seasonProgressionBudgets} from '../src/domain/progression/numerical-rules.ts';
import {createPrivateProgressionContext,requirePrivateProgressionContext} from '../src/domain/progression/private-progression-context.ts';
import {prepareCalibratedJointDailyDevelopment} from '../src/domain/progression/daily-allocation.ts';
import {introductionAttributeHash,type NaturalPlayer} from '../src/domain/progression/natural-development.ts';
import type {StoredProgression} from '../src/domain/progression/private-progression-repository.ts';
import {TRAINING_PROGRAMS,GENERAL_TRAINING,provisionalDrillWeights,type TrainingProgram} from '../src/domain/progression/training-catalog.ts';
import {isTrainingDay} from '../src/domain/progression/training-daily.ts';

const roles='GK RB CB LB RWB LWB DM CM AM RM LM RW LW ST'.split(' ');
const generation='00000000-0000-4000-8000-000000000992';
const catalog=loadRuntimePlayerCatalog();
const rules=createNumericalProgressionRuleset();
const sum=(values:Readonly<Record<string,number>>)=>Object.values(values).reduce((a,b)=>a+b,0);
const suit=(p:NaturalPlayer)=>Math.max(1,Math.min(99,calculatePositionSuitability(p.attributes,p.primaryPosition,'70-30')));
const average=(values:readonly number[])=>values.length?values.reduce((a,b)=>a+b,0)/values.length:0;
const rounded=(n:number)=>Number(n.toFixed(5));
function entry(role:string,id:number,s:number,aptitude:number):NaturalPlayer{
 const p=generateTrialWithCatalog({count:1,seed:'training-career:'+id,age:16,primaryNationality:'ITA',primaryPosition:role,goalkeeperSuitability:'70-30',primarySuitability:s,developmentAptitude:aptitude},catalog).candidates[0];
 assert.equal(p.primary_position,role);assert.equal(p.initial_age,16);assert.equal(p.development_aptitude,aptitude);
 return {playerId:id,age:16,careerStatus:'active',primaryPosition:role,secondaryPositions:p.secondary_positions,attributes:p.attributes,developmentAptitude:p.development_aptitude};
}
async function fixtureContext(){
 const key=await crypto.subtle.importKey('raw',new Uint8Array(32).fill(99),{name:'HMAC',hash:'SHA-256'},false,['sign']);
 return createPrivateProgressionContext(rules,'training-career-fixture',key);
}
async function initialState(player:NaturalPlayer,context:Awaited<ReturnType<typeof fixtureContext>>):Promise<StoredProgression>{
 const draw=requirePrivateProgressionContext(context).draw;
 const state=await initializeProgression(player.attributes,{originGeneration:generation,playerId:player.playerId},rules,draw);
 return {state,drawKeyVersion:context.keyVersion,timingQuantilePpb:500000000,initializedAtMs:1800000000000,baseline:{attributeHash:await introductionAttributeHash(player.attributes),generation,revision:0,season:0,day:0}};
}

for(const [target,aptitude] of [[65,47],[85,99]] as const){
 test('training-only career matrix '+target+'/'+aptitude+' (14 roles × 23 programs)',{timeout:240_000},async()=>{
  const context=await fixtureContext();
  async function career(start:NaturalPlayer,initial:StoredProgression,program:TrainingProgram){
   let player=start,stored=initial;
   const baseline=suit(start);
   const support=program===GENERAL_TRAINING?null:Object.keys(provisionalDrillWeights(program,'isolated-test-only'));
   const role=getPositionAttributeProfile(start.primaryPosition);
   const relevant=new Set([...role.essential,...role.support,...(start.primaryPosition==='GK'?[]:role.additional)]);
   const inRole=support!==null&&support.every(a=>relevant.has(a));
   let groupNominal=0,groupEffective=0,groupCredited=0,discarded=0;
   for(let age=16;age<=35;age++){
    player={...player,age};
    const budget=seasonProgressionBudgets(baseline,aptitude,age,player.primaryPosition);
    const beforeYear=player.attributes;
    let natural=0,training=0,sessions=0;
    for(let day=1;day<=56;day++){
     const daily=await prepareCalibratedJointDailyDevelopment(player,baseline,stored,{generation,season:age-15,day},context,{kind:'eligible',program,individual:{mode:'Position',position:player.primaryPosition}});
     natural+=daily.naturalAllocation.grossUnits;training+=daily.nominalTrainingUnits;
     assert.equal(sum(daily.naturalAllocation.allocated)+daily.naturalAllocation.discardedUnits,daily.naturalAllocation.grossUnits);
     if(isTrainingDay(day)){
      sessions++;
      const group=daily.groupAllocation!,individual=daily.individualAllocation!;
      const nominal=Math.floor(daily.nominalTrainingUnits/2);
      assert.equal(individual.grossUnits,daily.nominalTrainingUnits-nominal);
      assert.ok(group.grossUnits>=Math.round(nominal*.65)&&group.grossUnits<=Math.round(nominal*1.5));
      if(program===GENERAL_TRAINING)assert.equal(group.grossUnits,nominal);
      for(const allocation of [group,individual]){
       assert.equal(sum(allocation.allocated)+allocation.discardedUnits,allocation.grossUnits);
       assert.equal(allocation.recoveredUnits+allocation.discardedUnits,allocation.initiallySaturatedUnits);
      }
      if(support)for(const a of PROGRESSION_ATTRIBUTES)if(!support.includes(a))assert.equal(group.allocated[a],0);
      groupNominal+=nominal;groupEffective+=group.grossUnits;groupCredited+=sum(group.allocated);discarded+=group.discardedUnits;
     }else{
      assert.equal(daily.nominalTrainingUnits,0);assert.equal(daily.groupAllocation,null);assert.equal(daily.individualAllocation,null);
     }
     for(const a of PROGRESSION_ATTRIBUTES){
      const n=daily.attributes[a],xp=daily.state.byAttribute[a];
      assert.ok(Number.isInteger(n)&&n>=player.attributes[a]&&n<=99);
      if(n===99)assert.equal(xp,undefined);
      else assert.ok(xp&&xp.residualUnits>=0&&xp.residualUnits<xp.thresholdUnits);
     }
     player={...player,attributes:daily.attributes};stored={...stored,state:daily.state};
    }
    assert.equal(sessions,45);assert.equal(natural,budget.natural);assert.equal(training,budget.training);
    if(age===35){assert.deepEqual(player.attributes,beforeYear);assert.equal(natural+training,0);}
   }
   assert.equal(groupCredited+discarded,groupEffective);
   return {role:start.primaryPosition,program,inRole,initial:baseline,final:suit(player),gain:suit(player)-baseline,attributes:player.attributes,groupNominal,groupEffective,groupCredited};
  }
  const rows:{role:string;program:TrainingProgram;inRole:boolean;gain:number;delta:number;targetDelta:number|null;effectiveRatio:number}[]=[];
  assert.equal(TRAINING_PROGRAMS.length,23);
  for(let i=0;i<roles.length;i++){
   const player=entry(roles[i],target*100+i+1,target,aptitude),state=await initialState(player,context);
   const general=await career(player,state,GENERAL_TRAINING);
   for(const program of TRAINING_PROGRAMS){
    const result=program===GENERAL_TRAINING?general:await career(player,state,program);
    assert.equal(result.initial,general.initial);
    assert.equal(result.groupNominal,general.groupNominal);
    const support=program===GENERAL_TRAINING?null:Object.keys(provisionalDrillWeights(program,'isolated-test-only'));
    rows.push({role:player.primaryPosition,program,inRole:result.inRole,gain:result.gain,delta:result.gain-general.gain,targetDelta:support?average(support.map(a=>result.attributes[a]-general.attributes[a])):null,effectiveRatio:result.groupEffective/result.groupNominal});
   }
  }
  assert.equal(rows.length,322);
  const summarize=(selected:typeof rows)=>({n:selected.length,meanGain:rounded(average(selected.map(r=>r.gain))),meanDelta:rounded(average(selected.map(r=>r.delta))),meanAbsoluteDelta:rounded(average(selected.map(r=>Math.abs(r.delta)))),maxAbsoluteDelta:rounded(Math.max(0,...selected.map(r=>Math.abs(r.delta)))),meanTargetDelta:rounded(average(selected.flatMap(r=>r.targetDelta===null?[]:[r.targetDelta]))),minEffectiveRatio:rounded(Math.min(1,...selected.map(r=>r.effectiveRatio))),maxEffectiveRatio:rounded(Math.max(1,...selected.map(r=>r.effectiveRatio)))});
  console.log('TRAINING_CAREER_DIAGNOSTIC '+JSON.stringify({target,aptitude,profiles:14,careers:322,seasons:6440,scope:'Natural + Group program + primary Position; no Sporting XP; matched entry state; age16–35, no retirement',general:summarize(rows.filter(r=>r.program===GENERAL_TRAINING)),inRole:summarize(rows.filter(r=>r.inRole)),mixedOrOutside:summarize(rows.filter(r=>r.program!==GENERAL_TRAINING&&!r.inRole)),programs:TRAINING_PROGRAMS.map(program=>({program,...summarize(rows.filter(r=>r.program===program))})),largestInRole:rows.filter(r=>r.inRole).sort((a,b)=>Math.abs(b.delta)-Math.abs(a.delta)).slice(0,8)}));
 });
}

test('Focus completion at 99 returns to primary Position without redirecting excess XP',async()=>{
 const context=await fixtureContext();
 const p=entry('ST',99901,85,99);
 const player={...p,attributes:{...p.attributes,shooting:98}};
 const stored=await initialState(player,context);
 const xp=stored.state.byAttribute.shooting;
 assert.ok(xp);
 const ready:StoredProgression={...stored,state:{...stored.state,byAttribute:{...stored.state.byAttribute,shooting:{...xp,residualUnits:xp.thresholdUnits-1}}}};
 const boundary={generation,season:1,day:8};
 const input={kind:'eligible',program:GENERAL_TRAINING,individual:{mode:'Focus',attribute:'shooting'}} as const;
 const result=await prepareCalibratedJointDailyDevelopment(player,suit(player),ready,boundary,context,input);
 assert.equal(result.attributes.shooting,99);assert.equal(result.state.byAttribute.shooting,undefined);
 assert.ok(result.individualAllocation!.allocated.shooting>0);
 assert.equal(sum(result.individualAllocation!.allocated),result.individualAllocation!.allocated.shooting);
 assert.equal(result.individualAllocation!.recoveredUnits,0);
 assert.deepEqual(result.nextIndividual,{mode:'Position',position:'ST'});
 assert.deepEqual(await prepareCalibratedJointDailyDevelopment(player,suit(player),ready,boundary,context,input),result);
 const next=await prepareCalibratedJointDailyDevelopment({...player,attributes:result.attributes},suit(player),{...ready,state:result.state},{...boundary,day:9},context,{kind:'eligible',program:GENERAL_TRAINING,individual:result.nextIndividual!});
 assert.equal(next.individualAllocation!.allocated.shooting,0);
 assert.deepEqual(next.individual,{mode:'Position',position:'ST'});
});
