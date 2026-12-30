import test from 'node:test';
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {generateTrial,summarize,generateOpeningCandidate} from '../tools/players-generation-trial.mjs';
import {loadPlayerNamePools} from '../tools/players-name-pools.mjs';
import {generateTrialWithCatalog,generateOpeningCandidateWithCatalog,ATTRIBUTE_GROUP_RULES,LINKED_ATTRIBUTES,calculatePositionSuitability,getPositionAttributeProfile,ATTRIBUTES,summarize as summarizeWorker} from '../backend/src/players-generator-core.mjs';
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
  // Opening generation always enables birthplace; compare the same policy on both paths.
  assert.ok(worker.birthplace);
  if(age<=19){
   const options={count:1,age,primaryNationality:'ITA',primaryPosition:'ST',primarySuitability:65,seed:slot.generatorSeed,birthplaceEnabled:true};
   assert.deepEqual(worker,generateTrial(options).candidates[0]);
   assert.deepEqual(worker,generateTrialWithCatalog(options,pools).candidates[0]);
  }
 }
 assert.throws(()=>generateTrialWithCatalog({count:1,age:40},pools));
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

test('The Admin dispersion option keeps the approved role contrast at every level',()=>{
 const pools=loadRuntimePlayerCatalog();
 const {essential,support,additional}=getPositionAttributeProfile('CM');
 const other=ATTRIBUTES.slice(0,16).filter(key=>![...essential,...support,...additional].includes(key));
 const average=(players,keys)=>players.reduce((sum,player)=>
  sum+keys.reduce((acc,key)=>acc+player.attributes[key],0)/keys.length,0)/players.length;
 for(const target of [45,60,75,85,90]){
  const opts={count:100,seed:'c01-marked-curve',primaryPosition:'CM',primarySuitability:target,secondaryPositionPolicy:'c01'};
  const options={...opts,attributeDispersion:'marked'};
  const marked=generateTrialWithCatalog(options,pools);
  assert.deepEqual(marked,generateTrial(options));
  assert.deepEqual(marked.candidates,generateTrialWithCatalog(opts,pools).candidates);
  for(const player of marked.candidates)
   assert.ok(Math.abs(calculatePositionSuitability(player.attributes,'CM')-target)<=.500001);
  const gap=average(marked.candidates,essential)-average(marked.candidates,other);
  assert.ok(gap>=12&&gap<=26,`Unexpected essential-vs-other gap at suitability ${target}: ${gap.toFixed(1)}`);
 }
 // With stamina fixed at 51, CM's 65% core group gives an absolute
 // maximum of 95-(95-51)*.65/4=87.85 under the generation cap.
 const options={count:8,seed:'c01-marked-override',primaryPosition:'CM',
  primarySuitability:85,attributeDispersion:'marked',attributes:{stamina:51}};
 const override=generateTrialWithCatalog(options,pools);
 assert.deepEqual(override,generateTrial(options));
 assert.ok(override.candidates.every(player=>player.attributes.stamina===51&&
  Object.values(player.attributes).every(v=>v>=1&&v<=95)&&
  Math.abs(calculatePositionSuitability(player.attributes,'CM')-85)<=.500001));
 const impossible={...options,primarySuitability:90};
 assert.throws(()=>generateTrialWithCatalog(impossible,pools),/Unattainable primary suitability 90 for CM/);
 assert.throws(()=>generateTrial(impossible),/Unattainable primary suitability 90 for CM/);
 const keeper={count:8,seed:'c01-marked-gk',primaryPosition:'GK',secondaryPositionPolicy:'c01'};
 assert.deepEqual(generateTrialWithCatalog({...keeper,attributeDispersion:'marked'},pools),generateTrialWithCatalog(keeper,pools));
});

test('every role follows the approved group offsets and all attributes rise with the level',()=>{
 const pools=loadRuntimePlayerCatalog(),mean=values=>values.reduce((a,b)=>a+b)/values.length;
 assert.deepEqual(ATTRIBUTE_GROUP_RULES.additional,ATTRIBUTE_GROUP_RULES.other);
 for(const role of 'RB CB LB RWB LWB DM CM AM RM LM RW LW ST'.split(' ')){
  const profile=getPositionAttributeProfile(role),used=Object.values(profile).flat();
  const groups={...profile,other:ATTRIBUTES.slice(0,16).filter(key=>!used.includes(key))};
  const sample=level=>generateTrialWithCatalog({count:150,seed:'groups-'+role,primaryPosition:role,
   secondaryCount:0,primarySuitability:level},pools).candidates;
  const low=sample(50),high=sample(75);
  const of=(players,keys)=>mean(players.flatMap(player=>keys.map(key=>player.attributes[key])));
  const values=Object.fromEntries(Object.entries(groups).map(([group,keys])=>[group,of(high,keys)]));
  assert.ok(values.essential>values.support&&values.support>values.additional+8,role+' '+JSON.stringify(values));
  assert.ok(Math.abs(values.additional-values.other)<5,role+' '+JSON.stringify(values));
  // No attribute is pinned: each one, relevant to the role or not, is higher in stronger players.
  for(const key of ATTRIBUTES.slice(0,16))
   assert.ok(of(high,[key])-of(low,[key])>12,`${role} ${key} must follow the level`);
  // Attributes outside the role never count toward its level.
  for(const player of high.slice(0,10)){
   const raised={...player.attributes,...Object.fromEntries(groups.other.map(key=>[key,95]))};
   assert.equal(calculatePositionSuitability(raised,role),calculatePositionSuitability(player.attributes,role));
  }
 }
});

test('linked attributes move together, secondary positions raise their attributes and manual values stay locked',()=>{
 const pools=loadRuntimePlayerCatalog(),mean=values=>values.reduce((a,b)=>a+b)/values.length;
 const correlation=(xs,ys)=>{
  const mx=mean(xs),my=mean(ys);let xy=0,xx=0,yy=0;
  xs.forEach((x,i)=>{xy+=(x-mx)*(ys[i]-my);xx+=(x-mx)**2;yy+=(ys[i]-my)**2;});
  return xy/Math.sqrt(xx*yy);
 };
 // The primary role chosen for each pair does not trade one attribute against the other to reach the level.
 for(const [pair,role] of [['speed-agility','CB'],['tackling-marking','ST'],['passing-vision','CB']]){
  const [first,second]=pair.split('-');
  assert.ok(LINKED_ATTRIBUTES.some(([a,b])=>a===first&&b===second));
  const {candidates}=generateTrialWithCatalog({count:600,seed:'linked-'+pair,primaryPosition:role,secondaryCount:0,primarySuitability:65},pools);
  assert.ok(correlation(candidates.map(p=>p.attributes[first]),candidates.map(p=>p.attributes[second]))>.15,pair);
 }
 const base={count:150,seed:'secondary-lift',primaryPosition:'AM',primarySuitability:70};
 const tackling=options=>mean(generateTrialWithCatalog({...base,...options},pools).candidates.map(p=>p.attributes.tackling));
 assert.ok(tackling({secondaryPositions:['DM']})>tackling({secondaryCount:0})+5);
 const manual=generateTrialWithCatalog({count:10,seed:'manual-lock',primaryPosition:'ST',attributes:{tackling:70}},pools);
 assert.ok(manual.candidates.every(player=>player.attributes.tackling===70));
});

test('The Admin GK policy uses 70/30 with no auxiliary contribution',()=>{
 const pools=loadRuntimePlayerCatalog();
 const opts={count:20,seed:'c01-keeper-70-30',primaryPosition:'GK',
  secondaryPositionPolicy:'c01',attributeDispersion:'marked',goalkeeperSuitability:'70-30'};
 for(const target of [45,60,75,85,90]){
  const options={...opts,primarySuitability:target,attributes:{passing:36}};
  const worker=generateTrialWithCatalog(options,pools);
  assert.deepEqual(worker,generateTrial(options));
  for(const player of worker.candidates){
   const attrs=player.attributes;
   assert.equal(attrs.passing,36);
   const essential=(attrs.gk_reflexes+attrs.gk_handling+attrs.gk_positioning+attrs.gk_aerial)/4;
   const support=(attrs.agility+attrs.positioning+attrs.decisions+attrs.composure)/4;
   const score=calculatePositionSuitability(attrs,'GK','70-30');
   assert.ok(Math.abs(score-(.70*essential+.30*support))<1e-9);
   assert.ok(Math.abs(score-target)<=.500001);
   assert.equal(score,calculatePositionSuitability({...attrs,passing:99,technique:99,vision:99,stamina:99},'GK','70-30'));
  }
 }
 const field={...opts,primaryPosition:'CM',primarySuitability:75};
 const {goalkeeperSuitability,...withoutPolicy}=field;
 assert.deepEqual(generateTrialWithCatalog(field,pools),generateTrialWithCatalog(withoutPolicy,pools));
});

test('The Admin draws attainable position relationships and always anchors suitability to the primary role',()=>{
 const pools=loadRuntimePlayerCatalog();
 const opts={count:300,seed:'c01-relationship-regression',primarySuitability:75,
  secondaryPositionPolicy:'c01',attributeDispersion:'marked',positionRelationship:'c01'};
 const sample=generateTrialWithCatalog(opts,pools);
 assert.deepEqual(sample,generateTrial(opts));
 const outcomes={primary:0,equivalent:0,secondary:0};
 for(const player of sample.candidates){
  const fit=role=>calculatePositionSuitability(player.attributes,role);
  assert.ok(Math.abs(fit(player.primary_position)-75)<=.500001);
  assert.ok(!Object.keys(player).some(key=>key.startsWith('trial_')));
  if(!player.secondary_positions.length)continue;
  const gap=Math.max(...player.secondary_positions.map(fit))-fit(player.primary_position);
  outcomes[gap>=3?'secondary':gap<=-3?'primary':'equivalent']++;
 }
 assert.ok(outcomes.primary>outcomes.equivalent&&outcomes.equivalent>outcomes.secondary&&outcomes.secondary>0,JSON.stringify(outcomes));
 const mirror=generateTrialWithCatalog({...opts,count:12,primaryPosition:'RB',secondaryPositions:['LB']},pools);
 assert.ok(mirror.candidates.every(player=>
  Math.abs(calculatePositionSuitability(player.attributes,'LB')-calculatePositionSuitability(player.attributes,'RB'))<1e-9));
});

test('GEN-02 limits new sporting attributes to 95 without limiting aptitude or the score function',()=>{
 const pools=loadRuntimePlayerCatalog();
 const opts={secondaryPositionPolicy:'c01',attributeDispersion:'marked',goalkeeperSuitability:'70-30',positionRelationship:'c01'};
 for(const role of 'GK RB CB LB RWB LWB DM CM AM RM LM RW LW ST'.split(' ')){
  for(const target of [45,85,90]){
   const options={...opts,count:12,seed:'gen1046-grid-'+role+'-'+target,primaryPosition:role,primarySuitability:target,developmentAptitude:99};
   const actual=generateTrialWithCatalog(options,pools);
   assert.deepEqual(actual,generateTrial(options));
   for(const p of actual.candidates){
    assert.ok(Object.values(p.attributes).every(v=>Number.isInteger(v)&&v>=1&&v<=95));
    assert.equal(p.development_aptitude,99);
    assert.ok(Math.abs(calculatePositionSuitability(p.attributes,role,'70-30')-target)<=.500001);
   }
  }
  const slot={age:27,primaryNationality:'ITA',primaryPosition:role,primarySuitabilityTarget:90,generatorSeed:'gen1046-opening-'+role};
  const p=generateOpeningCandidateWithCatalog(slot,pools);
  assert.deepEqual(p,generateOpeningCandidate(slot));
  assert.ok(Object.values(p.attributes).every(v=>Number.isInteger(v)&&v>=1&&v<=95));
  assert.ok(Math.abs(calculatePositionSuitability(p.attributes,role)-90)<=.500001);
 }
 for(const spec of [96,97,98,99,[95,96],[1,99]]){
  const options={count:1,primaryPosition:'CM',attributes:{speed:spec}};
  assert.throws(()=>generateTrial(options),/Invalid fixed value/);
  assert.throws(()=>generateTrialWithCatalog(options,pools),/Invalid fixed value/);
 }
 const manual=generateTrialWithCatalog({count:1,primaryPosition:'CM',attributes:{speed:95},developmentAptitude:99},pools).candidates[0];
 assert.equal(manual.attributes.speed,95);
 assert.equal(manual.development_aptitude,99);
 assert.ok(Math.abs(calculatePositionSuitability(Object.fromEntries(Object.keys(manual.attributes).map(k=>[k,99])),'CM')-99)<1e-9);
});

test('GEN-02 opening population audit uses real catalogues and matches the 19,200-player reference', {timeout:180000},()=>{
 const output=execFileSync(process.execPath,['tools/players-generation-tail-audit.mjs'],{encoding:'utf8',timeout:170000});
 const report=JSON.parse(output);
 console.log('GEN02_OPENING_AUDIT '+JSON.stringify(report));
 assert.equal(report.count,19200);
 assert.equal(report.attributes,384000);
 assert.deepEqual(report.bands,{'1-84':380016,'85-89':2985,'90-94':912,'95':87,'96-99':0});
 assert.deepEqual(report.tail,[285,213,178,132,104,87,0,0,0,0]);
 assert.equal(report.playersAtLeast[95],74);
 assert.equal(report.playersAtLeast[96],0);
 assert.ok(report.maxError<=.500001);
});

 test('GEN-04 formation club is identical in canonical and Worker generation; opening destination wins',()=>{
 const pools=loadRuntimePlayerCatalog();
 const options={count:3,seed:'formation-club-qa',primaryNationality:'ITA',primaryPosition:'ST',club:{countryId:'BR',clubId:40}};
 const trial=generateTrialWithCatalog(options,pools);
 assert.deepEqual(trial,generateTrial(options));
 assert.ok(trial.candidates.every(p=>p.formationClubId==='BR-40'));
 const slot={slotKey:'ENG-32/001',clubKey:'ENG-32',age:19,primaryNationality:'ITA',primaryPosition:'ST',primarySuitabilityTarget:65,generatorSeed:'formation-opening-qa'};
 const opening=generateOpeningCandidateWithCatalog(slot,pools);
 assert.deepEqual(opening,generateOpeningCandidate(slot));
 assert.equal(opening.formationClubId,'ENG-32');
 });

test('LEG-02 canonical default seed and explicit historical seeds replay identically across Node and Worker',()=>{
 const pools=loadRuntimePlayerCatalog(),options={count:3,primaryNationality:'ITA',primaryPosition:'ST',birthplaceEnabled:true};
 const current=generateTrial(options);
 assert.equal(current.seed,'fc-players-02');
 assert.deepEqual(current,generateTrial({...options,seed:'fc-players-02'}));
 assert.deepEqual(current,generateTrialWithCatalog(options,pools));
 for(const seed of ['fa-players-01','fa-official-trial-01','fc-official-trial-02']){
  const pinned={...options,seed},local=generateTrial(pinned);
  assert.equal(local.seed,seed);
  assert.deepEqual(local,generateTrial(pinned));
  assert.deepEqual(local,generateTrialWithCatalog(pinned,pools));
 }
});
