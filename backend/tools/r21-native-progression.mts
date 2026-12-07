import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {PROGRESSION_ATTRIBUTES,createProgressionRuleset,initializeProgression,applyAttributeXP,type DrawWord} from '../src/domain/progression/attribute-xp.ts';
import {createNaturalAllocationRules,allocateNaturalExperience,allocatePositionExperience} from '../src/domain/progression/position-allocation.ts';
import {createNaturalNumericalRules,naturalFactors} from '../src/domain/progression/natural-development.ts';
import {isTrainingDay} from '../src/domain/progression/training-daily.ts';
import {calculatePositionSuitability} from '../src/players-generator-core.mjs';

// Explicit experimental input only. No database, salary or price inputs.
const path=process.argv[2];
if(!path) throw Error('usage: node --experimental-strip-types backend/tools/r21-native-progression.mts config.json');
const raw=readFileSync(path,'utf8'), c=JSON.parse(raw);
if(c.mode!=='isolated-test-only'||!Array.isArray(c.players)||!c.players.length||!Number.isSafeInteger(c.seed)) throw Error('invalid experiment');
const rules=createProgressionRuleset(c.version,c.thresholds,c.variationBps);
const allocation=createNaturalAllocationRules(c.weights,c.secondaryShareBps);
const natural=createNaturalNumericalRules({...c.natural,version:c.version,mode:c.mode,allocation});
const training=createNaturalNumericalRules({...natural,baseDailyUnits:c.trainingDailyUnits});
const draw:DrawWord=async request=>createHash('sha256').update(JSON.stringify([c.seed,request])).digest().readUInt32BE(0);
const seen=new Set<number>();
const output=[];
for(const p of c.players){
 if(!Number.isSafeInteger(p.id)||p.id<1||seen.has(p.id)||!Number.isInteger(p.age)||p.age<16||p.age>39||!Number.isInteger(p.endAge)||p.endAge<p.age||p.endAge>39||typeof p.trainingEligible!=='boolean') throw Error('invalid synthetic player');
 seen.add(p.id);
 let attrs=p.attributes;
 let state=await initializeProgression(attrs,{originGeneration:'r21-offline',playerId:p.id},rules,draw);
 const rows=[];
 const snapshot=(age:number,phase:string)=>({age,phase,attributes:{...attrs},suitability:Math.max(...[p.primary,...p.secondary].map(role=>calculatePositionSuitability(attrs,role)))});
 rows.push(snapshot(p.age,'entry'));
 for(let age=p.age;age<=p.endAge;age++){
  for(let day=1;day<=56;day++){
   const gross=naturalFactors(age,p.aptitude,p.timingPpb,natural).grossUnits;
   const n=allocateNaturalExperience(gross,attrs,p.primary,p.secondary,allocation).allocated;
   const totals={...n};
   if(p.trainingEligible&&isTrainingDay(day)){
    const t=naturalFactors(age,p.aptitude,p.timingPpb,training).grossUnits;
    const g=allocateNaturalExperience(Math.floor(t/2),attrs,p.primary,p.secondary,allocation).allocated;
    const i=allocatePositionExperience(t-Math.floor(t/2),attrs,p.primary,allocation.weights).allocated;
    for(const a of PROGRESSION_ATTRIBUTES) totals[a]+=g[a]+i[a];
   }
   const next=await applyAttributeXP(attrs,state,totals,rules,draw);
   for(const a of PROGRESSION_ATTRIBUTES) if(next.attributes[a]<attrs[a]) throw Error('attribute decline');
   attrs=next.attributes;state=next.state;
  }
  rows.push(snapshot(age,'season-end'));
 }
 output.push({id:p.id,primary:p.primary,secondary:p.secondary,aptitude:p.aptitude,trainingEligible:p.trainingEligible,rows});
}
console.log(JSON.stringify({mode:c.mode,version:c.version,seed:c.seed,inputSha256:createHash('sha256').update(raw).digest('hex'),sources:['natural','general-group','primary-individual'],sportingXP:false,declines:0,players:output}));
