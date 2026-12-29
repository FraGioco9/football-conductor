// #1043 — deterministic career diagnostic on the canonical arithmetic.
// No database, official match evidence, retirement simulation or activation.
// Descriptive sample, not the final world population or a rarity acceptance gate.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {planApprovedReference,type OpeningClub} from '../../tools/world-bootstrap-791/planner.mjs';
import {generateTrialWithCatalog,generateOpeningCandidateWithCatalog,calculatePositionSuitability,getPositionAttributeProfile} from '../src/players-generator-core.mjs';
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
async function simulateCareer(start:NaturalPlayer,focus:boolean,context:Awaited<ReturnType<typeof createPrivateProgressionContext>>):Promise<CareerResult>{
 const draw=requirePrivateProgressionContext(context).draw;
 const original=structuredClone(start.attributes);
 assert.ok(PROGRESSION_ATTRIBUTES.every(a=>Number.isInteger(start.attributes[a])&&start.attributes[a]>=1&&start.attributes[a]<=95));
 const initial=suit(start),target=getPositionAttributeProfile(start.primaryPosition).essential[0];
 const initialState=await initializeProgression(start.attributes,{originGeneration:generation,playerId:start.playerId},rules,draw);
 let stored:StoredProgression={state:initialState,drawKeyVersion:context.keyVersion,timingQuantilePpb:500000000,initializedAtMs:1800000000000,baseline:{attributeHash:await introductionAttributeHash(start.attributes),generation,revision:0,season:0,day:0}};
 assertStep(start.attributes,start.attributes,initialState);
 let player=start;
 let individual:IndividualTraining=focus&&start.attributes[target]<99?{mode:'Focus',attribute:target}:{mode:'Position',position:start.primaryPosition};
 for(let age=start.age;age<=Math.max(35,start.age);age++){
  player={...player,age};
  const budget=seasonProgressionBudgets(initial,player.developmentAptitude,age,player.primaryPosition);
  const beforeYear=player.attributes;
  let natural=0,training=0,sporting=0,matches=0;
  for(let day=1;day<=56;day++){
   const daily=await prepareCalibratedJointDailyDevelopment(player,initial,stored,{generation,season:age-start.age+1,day},context,{kind:'eligible',program:GENERAL_TRAINING,individual});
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
  if(age>=35){assert.deepEqual(player.attributes,beforeYear);assert.equal(natural+training+sporting,0);}
 }
 assert.deepEqual(start.attributes,original,'entry vector must remain immutable');
 const final=suit(player);
 return {initial,final,gain:final-initial,aptitude:start.developmentAptitude,role:start.primaryPosition,initialMax:maxima(start.attributes),finalMax:maxima(player.attributes),targetGain:player.attributes[target]-start.attributes[target],outfieldGkGain:start.primaryPosition==='GK'?null:gkMean(player.attributes)-gkMean(start.attributes),outfieldGkFinal:start.primaryPosition==='GK'?null:gkMean(player.attributes),new99:PROGRESSION_ATTRIBUTES.filter(a=>start.attributes[a]<99&&player.attributes[a]===99).length,attributes:player.attributes,state:stored.state};
}

test('canonical career diagnostic: 14 roles, 25-cell grid and paired General/Focus profiles',{timeout:240_000},async()=>{
 const key=await crypto.subtle.importKey('raw',new Uint8Array(32).fill(43),{name:'HMAC',hash:'SHA-256'},false,['sign']);
 const context=await createPrivateProgressionContext(rules,'progression-career-fixture',key);
 const career=(start:NaturalPlayer,focus:boolean)=>simulateCareer(start,focus,context);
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

// GEN-03: same three actual Opening World manifests and real catalogue as GEN-02.
// Equal-stratum sample is deliberately descriptive, not population-weighted.
// Keep all cap-edge players as a separate enrichment cohort; no fabricated skills,
// aptitude, age or player positions and no changes to the numerical rules.
test('GEN-03 opening generation to canonical progression, all roles, ages and divisions',{timeout:240_000},async()=>{
 const clubs:OpeningClub[]=['BRA','GER','ENG','ESP','FRA','ITA','NED','POR'].flatMap(c=>([1,2] as const).flatMap(d=>Array.from({length:16},(_,i)=>({key:c+'-'+((d-1)*16+i+1),nationality:c,division:d,active:true}))));
 const versions={worldGeneration:'audit',worldRevision:0,clubSnapshot:'synthetic-256',generator:'gen1046',catalog:'runtime',policy:'opening-demography-draft-v3'};
 const seeds=['gen1046-a','gen1046-b','gen1046-c'];
 const ageBand=(age:number)=>age<=19?'16-19':age<=25?'20-25':age<=34?'26-34':'35-39';
 type Entry={key:string;rank:string;stratum:string;division:number;player:NaturalPlayer;at95:boolean};
 const strata=new Map<string,Entry>(),edge:Entry[]=[];
 const sourceHistogram=Array<number>(100).fill(0);
 let sourceCount=0,maxTargetError=0;
 for(const seed of seeds){
  const manifest=planApprovedReference({seed,versions,clubs});
  assert.equal(manifest.slots.length,6400);
  for(const slot of manifest.slots){
   // Historical audit slots use FIFA-code synthetic IDs to freeze seeds and cohort ranks.
   const prefixes:Record<string,string>={BRA:'BR',GER:'DE',ENG:'ENG',ESP:'ES',FRA:'FR',ITA:'IT',NED:'NL',POR:'PT'};
   const [prefix,number]=slot.clubKey.split('-');
   const formationClubId=prefixes[prefix]+'-'+number;
   const p=generateOpeningCandidateWithCatalog({...slot,clubKey:formationClubId},fixtures);
   assert.equal(p.formationClubId,formationClubId);
   const id=1+sourceCount++;
   const values=PROGRESSION_ATTRIBUTES.map(a=>p.attributes[a]);
   assert.equal(Object.keys(p.attributes).length,20);
   assert.ok(values.every(v=>Number.isInteger(v)&&v>=1&&v<=95));
   values.forEach(v=>sourceHistogram[v]++);
   assert.equal(p.initial_age,slot.age);assert.equal(p.primary_position,slot.primaryPosition);
   assert.equal(p.nationality,slot.primaryNationality);
   assert.ok(Number.isInteger(p.development_aptitude)&&p.development_aptitude>=1&&p.development_aptitude<=99);
   maxTargetError=Math.max(maxTargetError,Math.abs(calculatePositionSuitability(p.attributes,p.primary_position)-slot.primarySuitabilityTarget));
   const key=seed+'/'+slot.slotKey;
   const stratum=[seed,slot.division,p.primary_position,ageBand(p.initial_age)].join('/');
   const rank=createHash('sha256').update('GEN03/selection/'+key).digest('hex');
   const entry:Entry={key,rank,stratum,division:slot.division,at95:values.includes(95),player:{playerId:id,age:p.initial_age,careerStatus:p.career_status,primaryPosition:p.primary_position,secondaryPositions:p.secondary_positions,attributes:p.attributes,developmentAptitude:p.development_aptitude}};
   const prior=strata.get(stratum);
   if(!prior||rank<prior.rank)strata.set(stratum,entry);
   if(entry.at95)edge.push(entry);
  }
 }
 assert.equal(sourceCount,19200);
 assert.deepEqual(sourceHistogram.slice(90),[746,485,404,237,111,13,0,0,0,0]);
 assert.ok(maxTargetError<=.500001);
 assert.equal(strata.size,3*2*14*4);assert.equal(edge.length,10);
 const primary=[...strata.values()].sort((a,b)=>a.key.localeCompare(b.key));
 const selected=new Map(primary.map(e=>[e.key,e]));
 for(const e of edge)selected.set(e.key,e);
 const cohort=[...selected.values()];
 const key=await crypto.subtle.importKey('raw',new Uint8Array(32).fill(43),{name:'HMAC',hash:'SHA-256'},false,['sign']);
 const context=await createPrivateProgressionContext(rules,'progression-career-fixture',key);
 const completed=new Map<string,CareerResult>();
 for(const e of cohort)completed.set(e.key,await simulateCareer(e.player,false,context));
 const replay=await simulateCareer(primary[0].player,false,context);
 assert.deepEqual(replay,completed.get(primary[0].key));
 const summarize=(entries:Entry[])=>{
  const rows=entries.map(e=>completed.get(e.key)!);
  const initial=Array<number>(100).fill(0),final=Array<number>(100).fill(0);
  for(let i=0;i<rows.length;i++)for(const a of PROGRESSION_ATTRIBUTES){initial[entries[i].player.attributes[a]]++;final[rows[i].attributes[a]]++;}
  const seasons=entries.reduce((n,e)=>n+Math.max(1,36-e.player.age),0);
  return {players:rows.length,seasons,simulatedDays:seasons*56,syntheticAppearances:seasons*25,initialAge:[Math.min(...entries.map(e=>e.player.age)),Math.max(...entries.map(e=>e.player.age))],initialMean:rounded(average(rows.map(r=>r.initial))),finalMean:rounded(average(rows.map(r=>r.final))),meanGain:rounded(average(rows.map(r=>r.gain))),maxFinalSuitability:rounded(Math.max(...rows.map(r=>r.final))),initialMax:Math.max(...rows.map(r=>r.initialMax)),finalMax:Math.max(...rows.map(r=>r.finalMax)),initialTail:initial.slice(95),finalTail:final.slice(95),initialPlayers99:rows.filter(r=>r.initialMax===99).length,new99Attributes:rows.reduce((n,r)=>n+r.new99,0),new99Players:rows.filter(r=>r.new99>0).length,age35Plus:entries.filter(e=>e.player.age>=35).length};
 };
 const sample=summarize(primary),capEdge=summarize(edge),unique=summarize(cohort);
 assert.equal(unique.initialPlayers99,0);assert.equal(unique.initialTail.slice(1).reduce((a,b)=>a+b,0),0);
 assert.equal(unique.new99Attributes,unique.finalTail[4]);
 const entryDigest=createHash('sha256').update(JSON.stringify(cohort.map(e=>[e.key,e.player]))).digest('hex');
 console.log('GEN03_OPENING_CAREER_AUDIT '+JSON.stringify({schema:'gen03-opening-career-v1',sourcePlayers:sourceCount,sourceAttributes:sourceCount*20,sourceTail:sourceHistogram.slice(90),strata:strata.size,entryDigest,replays:1,scope:'actual generated attributes, age and aptitude; equal-stratum sample plus all cap-edge entries; synthetic neutral exposure, no retirement or official match evidence; no population incidence inference',sample,capEdge,unique,byAge:['16-19','20-25','26-34','35-39'].map(b=>({ageBand:b,...summarize(primary.filter(e=>ageBand(e.player.age)===b))})),byRole:roles.map(role=>({role,...summarize(primary.filter(e=>e.player.primaryPosition===role))})),byDivision:[1,2].map(division=>({division,...summarize(primary.filter(e=>e.division===division))}))}));
});
