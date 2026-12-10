// GEN-01/02 paired-seed numerical audit; no persistence or remote services.
import assert from 'node:assert/strict';
import {COUNTRIES,ATTRIBUTES,generateOpeningCandidateWithCatalog,calculatePositionSuitability} from '../backend/src/players-generator-core.mjs';
import {planApprovedReference} from './world-bootstrap-791/planner.mjs';
import {loadRuntimePlayerCatalog} from '../backend/src/players-catalog.mjs';
const catalog=loadRuntimePlayerCatalog();
const clubs=['BRA','GER','ENG','ESP','FRA','ITA','NED','POR'].flatMap(c=>[1,2].flatMap(d=>Array.from({length:16},(_,i)=>({key:c+'-'+((d-1)*16+i+1),nationality:c,division:d,active:true}))));
const versions={worldGeneration:'audit',worldRevision:0,clubSnapshot:'synthetic-256',generator:'gen1046',catalog:'runtime',policy:'opening-demography-draft-v3'};
assert.equal(COUNTRIES.length,50);
const histogram=Array(100).fill(0),playerMaximum=Array(100).fill(0),roles={GK:{players:0,at95:0},outfield:{players:0,at95:0}};
let count=0,maxError=0;
for(const seed of ['gen1046-a','gen1046-b','gen1046-c']){
 const {slots}=planApprovedReference({seed,versions,clubs});
 assert.equal(slots.length,6400);
 for(const slot of slots){
  // Keep the historical synthetic manifest and its generator seeds unchanged.
  const prefixes={BRA:'BR',GER:'DE',ENG:'ENG',ESP:'ES',FRA:'FR',ITA:'IT',NED:'NL',POR:'PT'};
  const [prefix,number]=slot.clubKey.split('-');
  const formationClubId=prefixes[prefix]+'-'+number;
  const p=generateOpeningCandidateWithCatalog({...slot,clubKey:formationClubId},catalog);
  assert.equal(p.formationClubId,formationClubId);
  const values=ATTRIBUTES.map(k=>p.attributes[k]);
  assert.ok(values.every(v=>Number.isInteger(v)&&v>=1&&v<=95));
  values.forEach(v=>histogram[v]++);
  const maximum=Math.max(...values);
  playerMaximum[maximum]++;
  const role=roles[p.primary_position==='GK'?'GK':'outfield'];
  role.players++;role.at95+=Number(maximum===95);
  maxError=Math.max(maxError,Math.abs(calculatePositionSuitability(p.attributes,p.primary_position)-slot.primarySuitabilityTarget));
  count++;
 }
}
assert.equal(count,19200);
assert.ok(maxError<=.500001);
assert.ok(histogram[95]<histogram[94],'No upper-ceiling pile-up in opening population');
const band=(lo,hi)=>histogram.slice(lo,hi+1).reduce((a,b)=>a+b,0);
console.log(JSON.stringify({count,attributes:count*20,bands:{'1-84':band(1,84),'85-89':band(85,89),'90-94':band(90,94),'95':histogram[95],'96-99':band(96,99)},tail:histogram.slice(90),playersAtLeast:Object.fromEntries([85,90,95,96,99].map(k=>[k,playerMaximum.slice(k).reduce((a,b)=>a+b,0)])),roles,maxError},null,2));
