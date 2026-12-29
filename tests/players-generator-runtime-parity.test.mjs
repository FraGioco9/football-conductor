import test from 'node:test';
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {generateTrial,summarize,generateOpeningCandidate} from '../tools/players-generation-trial.mjs';
import {loadPlayerNamePools} from '../tools/players-name-pools.mjs';
import {generateTrialWithCatalog,generateOpeningCandidateWithCatalog,getContraryAttributes,CONTRARY_ATTRIBUTE_RANGE,applyAttributeVariety,ATTRIBUTE_VARIETY,calculatePositionSuitability,getPositionAttributeProfile,ATTRIBUTES,summarize as summarizeWorker} from '../backend/src/players-generator-core.mjs';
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

test('The Admin marked curve reduces role-relevant dispersion as suitability rises while keeping non-influential contrast',()=>{
 const pools=loadRuntimePlayerCatalog();
 const cmProfile=getPositionAttributeProfile('CM');
 const roleKeys=[...cmProfile.essential,...cmProfile.support,...cmProfile.additional];
 const otherKeys=ATTRIBUTES.slice(0,16).filter(key=>!roleKeys.includes(key));
 const spread=players=>players.reduce((sum,player)=>{
  const values=roleKeys.map(key=>player.attributes[key]);
  const average=values.reduce((a,b)=>a+b)/values.length;
  return sum+Math.sqrt(values.reduce((acc,value)=>acc+(value-average)**2,0)/values.length);
 },0)/players.length;
 const averageGroup=(players,keys)=>players.reduce((sum,player)=>
  sum+keys.reduce((acc,key)=>acc+player.attributes[key],0)/keys.length,0)/players.length;
 const averageDispersions=[];
 for(const target of [45,60,75,85,90]){
  const opts={count:100,seed:'c01-marked-curve',primaryPosition:'CM',primarySuitability:target,secondaryPositionPolicy:'c01'};
  const base=generateTrialWithCatalog(opts,pools);
  const options={...opts,attributeDispersion:'marked'};
  const marked=generateTrialWithCatalog(options,pools);
  assert.deepEqual(marked,generateTrial(options));
  // At 45 the approved marked and baseline curves both equal 11.2 (ratio 1).
  // Require exact identity at this endpoint and strict reduction above it.
  if(target===45)assert.deepEqual(marked.candidates,base.candidates);
  else assert.ok(spread(marked.candidates)<spread(base.candidates));
  for(const [i,player] of marked.candidates.entries()){
   assert.ok(Math.abs(calculatePositionSuitability(player.attributes,'CM')-calculatePositionSuitability(base.candidates[i].attributes,'CM'))<1e-9);
  }
  if(target>=85){
   const gap=averageGroup(marked.candidates,cmProfile.essential)-averageGroup(marked.candidates,otherKeys);
   assert.ok(gap>=24,`Expected >=24 pt essential-vs-other gap at suitability ${target}, got ${gap.toFixed(1)}`);
  }
  averageDispersions.push(spread(marked.candidates));
 }
 assert.ok(averageDispersions.at(-1)<averageDispersions[0]);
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

test('attributes contrary to the primary role stay low without touching its suitability',()=>{
 const pools=loadRuntimePlayerCatalog(),[lo,hi]=CONTRARY_ATTRIBUTE_RANGE;
 for(const role of 'GK RB CB LB RWB LWB DM CM AM RM LM RW LW ST'.split(' ')){
  const {essential,support,additional}=getPositionAttributeProfile(role),used=[...essential,...support,...additional];
  const contrary=getContraryAttributes(role);
  assert.equal(contrary.length>0,role!=='GK');
  assert.ok(contrary.every(key=>!used.includes(key)),role+' contrary attributes must not influence the role');
  if(role==='GK')continue;
  const means=[45,85].map(target=>{
   const {candidates}=generateTrialWithCatalog({count:150,seed:'contrary-'+role,primaryPosition:role,primarySuitability:target,
    secondaryPositionPolicy:'c01',positionRelationship:'c01',attributeDispersion:'marked'},pools);
   const values=candidates.flatMap(player=>{
    const raised={...player.attributes,...Object.fromEntries(contrary.map(key=>[key,95]))};
    assert.equal(calculatePositionSuitability(raised,role),calculatePositionSuitability(player.attributes,role));
    return getContraryAttributes(role,player.secondary_positions).map(key=>player.attributes[key]);
   });
   assert.ok(values.length&&values.every(value=>value>=lo&&value<=hi));
   return values.reduce((a,b)=>a+b)/values.length;
  });
  assert.ok(means.every(mean=>mean>24&&mean<32)&&Math.abs(means[1]-means[0])<6,role+' '+means);
 }
 // A secondary position that uses the attribute keeps it; manual values stay locked.
 assert.deepEqual(getContraryAttributes('ST',['CM']),['tackling','marking'].filter(key=>
  !Object.values(getPositionAttributeProfile('CM')).flat().includes(key)));
 assert.deepEqual(getContraryAttributes('RW',['RB']),['heading'].filter(key=>
  !Object.values(getPositionAttributeProfile('RB')).flat().includes(key)));
 const manual=generateTrialWithCatalog({count:10,seed:'contrary-manual',primaryPosition:'ST',attributes:{tackling:70}},pools);
 assert.ok(manual.candidates.every(player=>player.attributes.tackling===70&&player.attributes.marking<=hi));
});

test('attribute variety widens each role group without changing primary suitability',()=>{
 const pools=loadRuntimePlayerCatalog(),deviation=values=>{
  const mean=values.reduce((a,b)=>a+b)/values.length;
  return Math.sqrt(values.reduce((sum,value)=>sum+(value-mean)**2,0)/values.length);
 };
 for(const role of 'RB CB LB RWB LWB DM CM AM RM LM RW LW ST'.split(' ')){
  const profile=getPositionAttributeProfile(role),contrary=getContraryAttributes(role);
  const used=[...Object.values(profile).flat(),...contrary];
  const groups={...profile,other:ATTRIBUTES.slice(0,16).filter(key=>!used.includes(key))};
  const flat=Object.fromEntries(ATTRIBUTES.map(key=>[key,profile.essential.includes(key)?78:70]));
  const spreads={};
  for(let i=0;i<200;i++){
   const varied=applyAttributeVariety(flat,role,[],'variety-'+i);
   assert.deepEqual(varied,applyAttributeVariety(flat,role,[],'variety-'+i));
   assert.ok(Math.abs(calculatePositionSuitability(varied,role)-calculatePositionSuitability(flat,role))<1e-9);
   for(const key of [...contrary,...ATTRIBUTES.slice(16)])assert.equal(varied[key],flat[key]);
   for(const [group,keys] of Object.entries(groups))if(keys.length>1)(spreads[group]??=[]).push(deviation(keys.map(key=>varied[key])));
  }
  for(const [group,values] of Object.entries(spreads)){
   const mean=values.reduce((a,b)=>a+b)/values.length;
   assert.ok(mean>ATTRIBUTE_VARIETY[group]*.7&&mean<ATTRIBUTE_VARIETY[group]*1.15,`${role} ${group} ${mean}`);
  }
  // Near the cap the group stays varied and never exceeds it.
  const elite=Object.fromEntries(ATTRIBUTES.map(key=>[key,90]));
  for(let i=0;i<50;i++){
   const varied=applyAttributeVariety(elite,role,[],'elite-'+i);
   assert.ok(Object.values(varied).every(value=>value<=95));
   assert.ok(deviation(profile.essential.map(key=>varied[key]))>0,role+' elite essentials stay flat');
  }
  const locked=applyAttributeVariety(flat,role,[],'locked',{[profile.essential[0]]:78});
  assert.equal(locked[profile.essential[0]],78);
 }
 const keeper=Object.fromEntries(ATTRIBUTES.map(key=>[key,60]));
 assert.deepEqual(applyAttributeVariety(keeper,'GK',[],'keeper'),keeper);
});

test('The Admin GK policy uses 70/30 with no auxiliary contribution',()=>{
 const pools=loadRuntimePlayerCatalog();
 const dispersion=({attributes:a})=>{
  const values=[a.gk_reflexes,a.gk_handling,a.gk_positioning,a.gk_aerial,a.agility,a.positioning,a.decisions,a.composure];
  const center=values.reduce((sum,value)=>sum+value,0)/values.length;
  return Math.sqrt(values.reduce((sum,value)=>sum+(value-center)**2,0)/values.length);
 };
 const opts={count:20,seed:'c01-keeper-70-30',primaryPosition:'GK',
  secondaryPositionPolicy:'c01',attributeDispersion:'marked',goalkeeperSuitability:'70-30'};
 for(const target of [45,60,75,85,90]){
  const options={...opts,primarySuitability:target,attributes:{passing:36}};
  const worker=generateTrialWithCatalog(options,pools);
  assert.deepEqual(worker,generateTrial(options));
  const uncompressed=generateTrialWithCatalog({...options,attributeDispersion:undefined},pools);
  assert.ok(worker.candidates.reduce((sum,player)=>sum+dispersion(player),0)<
   uncompressed.candidates.reduce((sum,player)=>sum+dispersion(player),0));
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

test('The Admin draws attainable position relationships and anchors suitability to the appropriate role',()=>{
 const pools=loadRuntimePlayerCatalog();
 const opts={count:160,seed:'c01-relationship-regression',primarySuitability:75,
  secondaryPositionPolicy:'c01',attributeDispersion:'marked',positionRelationship:'c01'};
 const sample=generateTrialWithCatalog(opts,pools);
 assert.deepEqual(sample,generateTrial(opts));
 const outcomes=new Set();
 for(const player of sample.candidates){
  const fit=role=>calculatePositionSuitability(player.attributes,role);
  const primary=player.primary_position,reference=player.trial_suitability_reference??primary;
  assert.ok(Math.abs(fit(reference)-75)<=.500001);
  if(!player.secondary_positions.length)continue;
  const mode=player.trial_position_relationship;
  outcomes.add(mode);
  const best=Math.max(...player.secondary_positions.map(fit)), gap=best-fit(primary);
  if(mode==='secondary'){
   assert.ok(player.secondary_positions.includes(reference));
   assert.ok(gap>=1-1e-8&&Math.abs(best-fit(reference))<1e-8);
  }else{
   assert.equal(reference,primary);
   assert.ok(mode==='primary'?gap<=-2+1e-8:gap>-2&&gap<1);
  }
  assert.ok(!Object.keys(player).includes('trial_position_relationship'));
 }
 assert.deepEqual(outcomes,new Set(['primary','equivalent','secondary']));
 const mirror=generateTrialWithCatalog({...opts,count:12,primaryPosition:'RB',secondaryPositions:['LB']},pools);
 assert.ok(mirror.candidates.every(player=>player.trial_position_relationship==='equivalent'&&player.trial_suitability_reference==='RB'));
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
    assert.ok(Math.abs(calculatePositionSuitability(p.attributes,p.trial_suitability_reference??role,'70-30')-target)<=.500001);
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
 assert.deepEqual(report.bands,{'1-84':377432,'85-89':4402,'90-94':2080,'95':86,'96-99':0});
 assert.deepEqual(report.tail,[744,531,410,243,152,86,0,0,0,0]);
 assert.equal(report.playersAtLeast[95],73);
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
