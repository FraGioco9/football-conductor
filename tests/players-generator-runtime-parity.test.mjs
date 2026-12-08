import test from 'node:test';
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {generateTrial,summarize,generateOpeningCandidate} from '../tools/players-generation-trial.mjs';
import {loadPlayerNamePools} from '../tools/players-name-pools.mjs';
import {generateTrialWithCatalog,generateOpeningCandidateWithCatalog,summarize as summarizeWorker} from '../backend/src/players-generator-core.mjs';
import {loadRuntimePlayerCatalog} from '../backend/src/players-catalog.mjs';

test('Worker player engine source is regenerated from the canonical Node generator',()=>{
 const output=execFileSync(process.execPath,['tools/build-players-runtime.mjs','--check'],{encoding:'utf8'});
 assert.match(output,/matches canonical Node generator/);
});
test('Worker and CLI player previews match exactly across countries, options, roles and seeds',()=>{
 const workerPools=loadRuntimePlayerCatalog();
 const localPools=loadPlayerNamePools({expectedCodes:[
  'ESP','ARG','FRA','ENG','POR','BRA','MAR','BEL','NED','MEX','COL','SUI','GER','CRO','ITA','USA','JPN','SEN','NOR','URU','DEN','AUT','IRN','ECU','EGY','AUS','CAN','ALG','CIV','NGA','TUR','KOR','PAR','SWE','RUS','UKR','POL','HUN','WAL','COD','GRE','CMR','SCO','SRB','SVK','PAN','MLI','RSA','VEN','CHI'
 ]});
 assert.equal(workerPools.given.size,50);assert.equal(workerPools.surnames.size,50);
 assert.equal(workerPools.surnameSource,localPools.surnameSource);
 for(const code of workerPools.given.keys()){
  assert.deepEqual(workerPools.given.get(code),localPools.given.get(code),'Given names '+code);
  assert.deepEqual(workerPools.surnames.get(code),localPools.surnames.get(code),'Surnames '+code);
 }
 for(const options of [
  {count:6,seed:'parity-1'},{count:65,seed:'parity-2'},{count:1,seed:'it-striker',primaryNationality:'ITA',primaryPosition:'ST',age:18,primarySuitability:75},
  {count:10,seed:'korean-keeper',primaryNationality:'KOR',primaryPosition:'GK',height:[175,190]},
  {count:12,seed:'manual-names',firstName:'Luigi',lastName:'De Luca',secondaryNationality:'none'},
  {count:4,seed:'french-suitability',primaryNationality:'FRA',preferredFoot:'left',attributes:{shooting:[65,80]},developmentAptitude:[50,90]}
 ]){
  const expected=generateTrial(options),actual=generateTrialWithCatalog(options,workerPools);
  assert.deepEqual(actual,expected,'All generated candidates must match canonical Node output');
  assert.deepEqual(summarizeWorker(actual),summarize(expected));
 }
});

test('internal opening candidates preserve youth replay and generate older ages in canonical and Worker code',()=>{
 const pools=loadRuntimePlayerCatalog();
 for(const age of [16,19,20,32,39]){
  const slot={age,primaryNationality:'ITA',primaryPosition:'ST',primarySuitabilityTarget:65,generatorSeed:'opening-'+age};
  const local=generateOpeningCandidate(slot),worker=generateOpeningCandidateWithCatalog(slot,pools);
  assert.deepEqual(worker,local);assert.equal(worker.initial_age,age);
  if(age<=19)assert.deepEqual(worker,generateTrial({count:1,age,primaryNationality:'ITA',primaryPosition:'ST',primarySuitability:65,seed:slot.generatorSeed}).candidates[0]);
 }
 assert.throws(()=>generateTrialWithCatalog({count:1,age:20},pools));
 assert.throws(()=>generateOpeningCandidateWithCatalog({age:40},pools));
});

test('C01 automatic secondaries respect prerequisites and preferred-foot overrides',()=>{
 const pools=loadRuntimePlayerCatalog();
 const opts={secondaryPositionPolicy:'c01',seed:'c01-roles-01',count:100};
 for(const [role,pairs] of [
  ['RB',[['RM','RWB']]],['LB',[['LM','LWB']]],['CM',[['LWB','LM'],['RWB','RM']]]
 ]){
  const options={...opts,primaryPosition:role,preferredFoot:'both',secondaryCount:5};
  const trial=generateTrialWithCatalog(options,pools);
  assert.deepEqual(trial,generateTrial(options));
  for(const player of trial.candidates){
   assert.equal(player.preferred_foot,'both');
   const positions=player.secondary_positions;
   assert.equal(new Set(positions).size,5);
   assert.ok(!positions.includes('CB')&&!positions.includes('ST'));
   for(const [dependent,required] of pairs)
    if(positions.includes(dependent))assert.ok(positions.indexOf(required)>=0&&positions.indexOf(required)<positions.indexOf(dependent));
  }
 }
 const direct=generateTrialWithCatalog({...opts,primaryPosition:'CM',secondaryCount:1,allowedSecondaries:['LW','LWB']},pools);
 assert.ok(direct.candidates.every(player=>player.secondary_positions.join() === 'LW'));
 assert.throws(()=>generateTrialWithCatalog({...opts,primaryPosition:'CM',secondaryCount:1,allowedSecondaries:['LWB']},pools),/count impossible/);
 const gk=generateTrialWithCatalog({...opts,seed:'c01-gk-feet',count:1000,primaryPosition:'GK'},pools);
 const ambidextrous=gk.candidates.filter(player=>player.preferred_foot==='both').length;
 assert.ok(ambidextrous>=30&&ambidextrous<=70);
 assert.ok(gk.candidates.every(player=>player.secondary_positions.length===0));
});
