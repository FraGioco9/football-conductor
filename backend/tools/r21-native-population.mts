import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {generateTrialWithCatalog,calculatePositionSuitability} from '../src/players-generator-core.mjs';
const path=process.argv[2];
if(!path) throw Error('usage: node --experimental-strip-types backend/tools/r21-native-population.mts experiment.json');
const c=JSON.parse(readFileSync(path,'utf8'));
if(c.mode!=='isolated-test-only'||!Number.isSafeInteger(c.seed)||!Number.isInteger(c.perCell)||c.perCell<1||c.perCell>1000) throw Error('invalid experiment');
const bands=c.bands??[[80,84],[74,79],[67,73],[60,66],[52,59],[42,51]];
if(bands.length!==6||bands.some(([lo,hi],i)=>!Number.isInteger(lo)||!Number.isInteger(hi)||lo<1||hi>90||lo>hi||(i>0&&bands[i-1][0]!==hi+1))) throw Error('invalid bands');
const roles=['GK','RB','CB','LB','RWB','LWB','DM','CM','AM','RM','LM','RW','LW','ST'];
const word=(...parts:unknown[])=>createHash('sha256').update(JSON.stringify([c.seed,...parts])).digest().readUInt32BE(0)/2**32;
const players=[];
for(let tier=1;tier<=6;tier++) for(let age=16;age<=19;age++) for(const primary of roles) for(let j=0;j<c.perCell;j++){
 const [lo,hi]=bands[tier-1], n=hi-lo+1;
 let x=word(tier,age,primary,j,'quality')*n*(n+1)/2,target=lo;
 while(target<hi&&x>=hi-target+1){x-=hi-target+1;target++;}
 const id=players.length+1;
 // Manual dummy identity avoids name catalog dependencies; no identity persisted.
 let candidate,best;
 for(let attempt=0;attempt<128;attempt++){
 candidate=generateTrialWithCatalog({count:1,seed:'r21:'+c.seed+':'+id+':'+attempt,age,primaryPosition:primary,primaryNationality:'ITA',firstName:'Synthetic',lastName:'Player',primarySuitability:target},{surnameSource:'temporary-demo-fallback'}).candidates[0];
 best=Math.max(...[primary,...candidate.secondary_positions].map(r=>calculatePositionSuitability(candidate.attributes,r)));
 if(best>=lo&&best<=hi) break;
 candidate=undefined;
 }
 if(!candidate) throw Error('cannot generate in-band synthetic candidate '+id);
 players.push({id,tier,age,endAge:39,primary,secondary:candidate.secondary_positions,attributes:candidate.attributes,aptitude:candidate.development_aptitude,timingPpb:Math.floor(word(id,'timing')*1e9),trainingEligible:(j+tier+age+roles.indexOf(primary))%2===0,target,initialBestSuitability:best});
}
console.log(JSON.stringify({...c,bands,players,populationSource:'synthetic-native-generator-only',sampling:'balanced tier-age-primary strata; rejection on best natural suitability; not world weights'}));
