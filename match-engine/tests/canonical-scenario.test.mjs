import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import * as rapier from '@dimforge/rapier3d-deterministic-compat';
import {initializeRapier} from '../src/core.mjs';
import {MODERN_LAB_GROUPS,MODERN_LAB_SELECTIONS,SCENARIO_DESCRIPTOR_VERSION,
 describeModernScenario,createCanonicalScenarioSession} from '../src/canonical-scenario.mjs';
import {createControlledActionLab,createNativeFullFieldSession,resolveInlineActionLabOptions,carryMovementLabIntent} from '../src/action-labs.mjs';
import {createControlledMovementLab} from '../src/movement-labs.mjs';
import {uniformSoloCarryAttributes} from '../src/solo-carry-attribute-calibration.mjs';

test('SE-03A exact modern catalog and immutable validated inputs; no physics switches',()=>{
 assert.deepEqual(MODERN_LAB_GROUPS.map(([name,items])=>[name,items.length]),[
  ['Movement',6],['Carry phases',8],['Passing',8],['Shooting',14],
  ['Goalkeeping',3],['Dribbling & defending',7],['Collective situations',4]
 ]);
 assert.equal(MODERN_LAB_SELECTIONS.length,50);
 assert.equal(new Set(MODERN_LAB_SELECTIONS).size,50);
 assert.ok(Object.isFrozen(MODERN_LAB_GROUPS)&&Object.isFrozen(MODERN_LAB_GROUPS[0][1][0]));
 for(const key of [...MODERN_LAB_SELECTIONS,'full-field-native']){
  const d=describeModernScenario(key);
  assert.equal(d.schema,SCENARIO_DESCRIPTOR_VERSION,key);
  assert.ok(Object.isFrozen(d)&&Object.isFrozen(d.intent),key);
  assert.equal(d.side,'home');
  assert.equal(d.variantIndex,0);
  assert.ok(!Object.hasOwn(d,'selection')&&!Object.hasOwn(d,'archiveMode'));
 }
 const d=describeModernScenario('action:carry-solo:sprint',{side:'away',variantIndex:29,carryRating:90});
 assert.equal(d.intent.carryPhase,'sprint');
 assert.deepEqual(d.attributes,uniformSoloCarryAttributes(90));
 assert.ok(Object.isFrozen(d.attributes));
 assert.deepEqual(describeModernScenario('action:pass-pair:moving').intent,
  {carryPhase:null,carryMovement:null,shotProfile:null,firstTime:false,movingReceiver:true,defensiveProfile:'mixed'});
 assert.equal(describeModernScenario('action:shot-solo:curled:first-time').intent.firstTime,true);
 assert.equal(describeModernScenario('action:pass-pair:interception').intent.defensiveProfile,'interception');
 assert.equal(describeModernScenario('full-field-native').kind,'full-field');
 for(const key of ['action:control','action:carry-solo','action:shot-solo:power','action:pass-pair:fake','archive','full-field-native:legacy'])
  assert.throws(()=>describeModernScenario(key),RangeError,key);
 for(const key of ['groundLeadEnabled','groundControlMode','historicalCarryPhysics','bodyGuardEnabled','diagnosticGrassRollDecelerationMps2','title','archiveMode','modelVersion'])
  assert.throws(()=>describeModernScenario('action:pass-pair',{[key]:true}),TypeError,key);
 for(const input of [{side:'neutral'},{variantIndex:-1},{variantIndex:30},{variantIndex:1.5},{carryRating:90}])
  assert.throws(()=>describeModernScenario('action:pass-pair',input),RangeError);
 assert.throws(()=>describeModernScenario('movement:running-jog',{variantIndex:1}),RangeError);
 assert.throws(()=>createCanonicalScenarioSession(null,{...d}),TypeError);
});

test('SE-03A visible catalog and launch use the shared descriptor boundary, not the research route',()=>{
 const ui=readFileSync(new URL('../src/lab.mjs',import.meta.url),'utf8');
 assert.ok(ui.includes(']:MODERN_LAB_GROUPS;'));
 assert.ok(ui.includes('const next=!archiveMode?createCanonicalScenarioSession(rapier,'));
 assert.ok(ui.includes('describeModernScenario(activeScene.selection,'));
 const descriptor=readFileSync(new URL('../src/canonical-scenario.mjs',import.meta.url),'utf8');
 assert.doesNotMatch(descriptor,/\.applyImpulse\(|\.setTranslation\(|\.setLinvel\(|\.step\(|createEngine\(/);
});

// Independent baseline of the existing inline options, intentionally not
// generated from the new descriptor. This is construction migration parity,
// not cross-fixture physics equivalence.
function previousInline(R,key,side,variantIndex,carryRating){
 if(key==='full-field-native')return createNativeFullFieldSession(R,{side,variantIndex});
 const [kind,id,profile=null,mode=null]=key.split(':');
 if(kind==='movement')return createControlledMovementLab(R,id,{side});
 const locked=id==='carry-solo'&&['control','moderate','sprint'].includes(profile)?profile:null;
 const exercise=id==='carry-solo'&&['brake','turn','turn-moderate','turn-sprint','change-pace'].includes(profile)?profile:null;
 const defense=id==='defender-1v1'&&profile==='block'?'block':
  id==='pass-pair'&&profile==='interception'?'interception':
  id==='dribble-1v1'?(profile??'mixed'):'mixed';
 return createControlledActionLab(R,id,{
  shotSide:side,variantIndex,shotProfile:id==='shot-solo'?(profile??'power'):'power',
  firstTimeShot:mode==='first-time',movingGroundReceiver:id==='pass-pair'&&profile==='moving',
  ...resolveInlineActionLabOptions(id,{archiveMode:false,duelTackleProfile:defense}),
  carryRunwayStart:id==='carry-solo',bodyRelativeCarryStance:exercise!==null,
  nativeSoleBrakeTrial:exercise==='brake',soloCarryLockedPhase:locked,
  soloCarryPlayerAttributes:locked?uniformSoloCarryAttributes(carryRating??50):null
 });
}
test('SE-03A all 50 modern entries and default 11v11 preserve exact native construction and short traces on both sides',async()=>{
 const R=await initializeRapier(rapier);
 let count=0;
 for(const key of [...MODERN_LAB_SELECTIONS,'full-field-native']){
  for(const side of ['home','away']){
   const variantIndex=key.startsWith('movement:')?0:side==='home'?0:1;
   const locked=/^action:carry-solo:(control|moderate|sprint)$/.test(key);
   const carryRating=locked?(side==='home'?50:90):null;
   const d=describeModernScenario(key,{side,variantIndex,carryRating});
   const old=previousInline(R,key,side,variantIndex,carryRating);
   let current;
   try{
    current=createCanonicalScenarioSession(R,d);
    for(let tick=0;tick<=3;tick++){
     assert.deepEqual(current.snapshot(),old.snapshot(),key+' '+side+' tick '+tick);
     assert.deepEqual(current.canonicalActionJournalSnapshot(),old.canonicalActionJournalSnapshot(),key+' journal '+tick);
     if(tick<3){
      const intent=d.intent.carryMovement===null?null:carryMovementLabIntent(d.intent.carryMovement,side,tick);
      if(intent){current.step(intent);old.step(intent);}
      else{current.step();old.step();}
     }
    }
    count++;
   }finally{current?.dispose();old.dispose();}
  }
 }
 assert.equal(count,102);
});
