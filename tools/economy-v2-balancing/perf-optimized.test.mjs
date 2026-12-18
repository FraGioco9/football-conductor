import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile,mkdtemp,writeFile,rm} from 'node:fs/promises';
import {join} from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {runInNewContext} from 'node:vm';
import {optimize,optimizedFiles,progressionFiles} from './perf-optimized.mjs';
import * as referenceXP from '../../backend/src/domain/progression/attribute-xp.ts';
import * as referenceAllocation from '../../backend/src/domain/progression/position-allocation.ts';
import * as referenceRules from '../../backend/src/domain/progression/numerical-rules.ts';
const tools=fileURLToPath(new URL('../',import.meta.url));
const standalone=join(tools,'economy-v2-standalone');
const progression=fileURLToPath(new URL('../../backend/src/domain/progression/',import.meta.url));
const read=(name)=>readFile(join(progressionFiles.includes(name)?progression:standalone,name),'utf8');

test('OPT transforms exact frozen source and rejects drift',async()=>{
 for(const name of optimizedFiles){
  const source=await read(name);
  assert.notEqual(optimize(name,source),source);
  assert.throws(()=>optimize(name,'no matching source'));
 }
 assert.throws(()=>optimize('unknown',''));
});
test('OPT-06 canonical bytes for numeric keys, BigInt, sparse arrays, undefined and own __proto__',async()=>{
 const source=await read('domain.js');
 const load=s=>{const context={ECOV2:{config:{}}};runInNewContext(s,context);return context.ECOV2_EXT;};
 const ref=load(source),opt=load(optimize('domain.js',source));
 const tricky=JSON.parse('{"__proto__":{"b":1},"10":"ten","2":"two","z":0,"a":1}');
 for(const value of [tricky,{b:2n,a:[undefined,,1n],c:undefined},[null,true,-0,NaN],{x:"\\n☃",y:{b:1,a:2}},undefined])
  assert.equal(opt.serialize(value),ref.serialize(value));
});
test('OPT-07 exact role and saturation allocations, rules, XP and draw sequence',async()=>{
 const root=await mkdtemp(join(tools,'.ecov2-opt-test-'));
 try{
  for(const name of progressionFiles)await writeFile(join(root,name),optimize(name,await read(name)));
  const load=name=>import(pathToFileURL(join(root,name)).href);
  const x=await load('attribute-xp.ts'),a=await load('position-allocation.ts'),r=await load('numerical-rules.ts');
  const weights=referenceRules.PROGRESSION_ROLE_WEIGHTS,shares=referenceRules.PROGRESSION_SECONDARY_SHARE_BPS;
  const rr=referenceAllocation.createNaturalAllocationRules(weights,shares),or=a.createNaturalAllocationRules(weights,shares);
  const normal=Object.fromEntries(referenceXP.PROGRESSION_ATTRIBUTES.map(k=>[k,73]));
  const saturated=Object.fromEntries(referenceXP.PROGRESSION_ATTRIBUTES.map((k,i)=>[k,i%2?99:73]));
  const full=Object.fromEntries(referenceXP.PROGRESSION_ATTRIBUTES.map(k=>[k,99]));
  for(const attributes of [normal,saturated,full])for(const amount of [0,1,7,10000,1000000000]){
   for(const role of ['GK','CB','ST']){
    assert.deepEqual(a.allocatePositionExperience(amount,attributes,role,weights),referenceAllocation.allocatePositionExperience(amount,attributes,role,weights));
    const secondary=role==='GK'?[]:role==='CB'?['LB','RB']:['LW','RW'];
    assert.deepEqual(a.allocateNaturalExperience(amount,attributes,role,secondary,or),referenceAllocation.allocateNaturalExperience(amount,attributes,role,secondary,rr));
   }
   const specific={[referenceXP.PROGRESSION_ATTRIBUTES[0]]:3,[referenceXP.PROGRESSION_ATTRIBUTES[1]]:2};
   assert.deepEqual(a.allocateSpecificExperience(amount,attributes,specific),referenceAllocation.allocateSpecificExperience(amount,attributes,specific));
  }
  assert.throws(()=>a.allocateNaturalExperience(1,normal,'CB',['CB'],or));
  assert.throws(()=>a.allocatePositionExperience(1,normal,'invalid',weights));
  const baselineRules=referenceRules.createNumericalProgressionRuleset(),optimizedRules=r.createNumericalProgressionRuleset();
  assert.deepEqual(optimizedRules,baselineRules);assert.equal(r.createNumericalProgressionRuleset(),optimizedRules);
  const identity={originGeneration:'opt-test',playerId:1},draws=[[],[]];
  const draw=i=>async request=>{draws[i].push(request);return 2147483648;};
  const referenceState=await referenceXP.initializeProgression(normal,identity,baselineRules,draw(0));
  const optimizedState=await x.initializeProgression(normal,identity,optimizedRules,draw(1));
  assert.deepEqual(optimizedState,referenceState);
  const allocation=Object.fromEntries(referenceXP.PROGRESSION_ATTRIBUTES.map(k=>[k,1000000000]));
  assert.deepEqual(await x.applyAttributeXP(normal,optimizedState,allocation,optimizedRules,draw(1)),await referenceXP.applyAttributeXP(normal,referenceState,allocation,baselineRules,draw(0)));
  assert.deepEqual(draws[1],draws[0]);
  await assert.rejects(x.applyAttributeXP(normal,optimizedState,allocation,{...optimizedRules,referenceThresholds:[]},draw(1)));
 }finally{await rm(root,{recursive:true,force:true});}
});
