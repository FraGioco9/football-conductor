import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import * as rapier from '@dimforge/rapier3d-deterministic-compat';
import {initializeRapier} from '../src/core.mjs';
import {MODERN_LAB_SELECTIONS,describeModernScenario,describeModernInlineScene,createCanonicalScenarioSession} from '../src/canonical-scenario.mjs';
import {ARCHIVE_LAB_GROUPS,describeArchiveInlineScene,createArchiveInlineSession} from '../src/archive-lab-ui.mjs';
import {createControlledActionLab,resolveInlineActionLabOptions} from '../src/action-labs.mjs';
import {uniformSoloCarryAttributes} from '../src/solo-carry-attribute-calibration.mjs';
import {carryPaceExerciseFinished,keeperSingleShotFinished,carryMovementLabIntent} from '../src/lab-exercise-policy.mjs';

test('SE-03C modern selection is projected only from validated scenario intent; Archive explicitly fenced',()=>{
 const keys=ARCHIVE_LAB_GROUPS.flatMap(([,items])=>items.map(([key])=>key));
 assert.equal(keys.length,20);
 assert.equal(new Set(keys).size,20);
 for(const key of MODERN_LAB_SELECTIONS){
  const scene=describeModernInlineScene(key),d=describeModernScenario(key);
  assert.ok(Object.isFrozen(scene));
  assert.deepEqual([scene.kind,scene.id,scene.soloCarryLockedPhase,scene.carryMovementLab,
   scene.shotProfile,scene.firstTimeShot,scene.duelTackleProfile,scene.movingGroundReceiver],
   [d.kind,d.fixtureId,d.intent.carryPhase,d.intent.carryMovement,d.intent.shotProfile,
    d.intent.firstTime,d.intent.defensiveProfile,d.intent.movingReceiver]);
  if(!keys.includes(key))assert.throws(()=>describeArchiveInlineScene(key),RangeError,key);
 }
 assert.throws(()=>describeModernInlineScene('full-field-native'),RangeError);
 const archived=describeArchiveInlineScene('action:keeper-1v1');
 assert.throws(()=>createCanonicalScenarioSession(null,archived),TypeError);
 assert.throws(()=>createArchiveInlineSession(null,describeModernInlineScene('action:keeper-1v1')),TypeError);
 assert.throws(()=>createArchiveInlineSession(null,{...archived}),TypeError);
});

test('SE-03C presentation and archived dialogs are not imported by runtime or modern scenario modules',()=>{
 const read=name=>readFileSync(new URL('../src/'+name,import.meta.url),'utf8');
 for(const name of ['core.mjs','player-movement.mjs','canonical-tick.mjs','canonical-runtime.mjs','full-field-session.mjs','canonical-scenario.mjs','action-labs.mjs','movement-labs.mjs']){
  const source=read(name);
  assert.doesNotMatch(source,/['"](?:\.\/|\/__fc_match_engine__\/)archive-lab-ui\.mjs['"]/);
  assert.doesNotMatch(source,/\bdocument\.getElementById\(|\brequestAnimationFrame\(|\.showModal\(/);
 }
 const ui=read('lab.mjs'),archive=read('archive-lab-ui.mjs');
 assert.match(ui,/createArchiveInlineSession\(rapier,activeScene,/);
 assert.match(ui,/describeArchiveInlineScene\(value\):describeModernInlineScene\(value\)/);
 assert.match(archive,/export function mountControlledActionLabs/);
 assert.match(archive,/export function mountControlledMovementLabs/);
 for(const name of ['lab-exercise-policy.mjs','lab-observation.mjs']){
  assert.doesNotMatch(read(name),/\.applyImpulse\(|\.setTranslation\(|\.setLinvel\(|\.step\(|createEngine\(/);
 }
});

test('SE-03C observation-only stop boundaries preserve existing thresholds and never mutate input',()=>{
 const frame=Object.freeze({physicsTick:239,blockAudit:Object.freeze({shotTick:0})});
 const modern={archiveMode:false,fixtureId:'defender-1v1'};
 assert.equal(keeperSingleShotFinished(frame,modern),false);
 assert.equal(keeperSingleShotFinished({...frame,physicsTick:240},modern),true);
 assert.equal(keeperSingleShotFinished({...frame,physicsTick:240},{archiveMode:true,fixtureId:'defender-1v1'}),false);
 const keeper={archiveMode:false,fixtureId:'keeper-1v1'},rebound={physicsTick:43,keeperShotAudit:{shotTick:1,reboundTick:20}};
 assert.equal(keeperSingleShotFinished(rebound,keeper),false);
 assert.equal(keeperSingleShotFinished({...rebound,physicsTick:44},keeper),true);
 assert.equal(carryPaceExerciseFinished({physicsTick:899},'change-pace'),false);
 assert.equal(carryPaceExerciseFinished({physicsTick:900},'change-pace'),true);
 assert.equal(carryPaceExerciseFinished({physicsTick:900},'brake'),false);
 assert.equal(carryMovementLabIntent('brake','home',179).stop,false);
 assert.equal(carryMovementLabIntent('brake','home',180).stop,true);
 assert.equal(frame.physicsTick,239);
});

test('SE-03C all twenty Archive inline choices preserve previous construction and native short traces',async()=>{
 const R=await initializeRapier(rapier);let count=0;const failures=[];
 for(const key of ARCHIVE_LAB_GROUPS.flatMap(([,entries])=>entries.map(([key])=>key))){
  for(const side of ['home','away']){
   const [,id,profile=null,mode=null]=key.split(':');
   const phase=id==='carry-solo'?profile:null;
   const variantIndex=side==='home'?0:1,carryRating=side==='home'?50:90;
   let old,current;
   try{
    old=createControlledActionLab(R,id,{shotSide:side,variantIndex,
     shotProfile:id==='shot-solo'?(profile??'power'):'power',firstTimeShot:mode==='first-time',movingGroundReceiver:false,
     ...resolveInlineActionLabOptions(id,{archiveMode:true,duelTackleProfile:'mixed'}),
     carryRunwayStart:id==='carry-solo',bodyRelativeCarryStance:false,nativeSoleBrakeTrial:false,
     soloCarryLockedPhase:phase,soloCarryPlayerAttributes:phase?uniformSoloCarryAttributes(carryRating):null});
    current=createArchiveInlineSession(R,describeArchiveInlineScene(key),{side,variantIndex,carryRating});
    for(let tick=0;tick<=3;tick++){
     assert.deepEqual(current.snapshot(),old.snapshot(),key+' '+side+' tick '+tick);
     if(tick<3){current.step();old.step();}
    }
    count++;console.log('SE_03C_ARCHIVE_PAIR '+JSON.stringify({key,side,ticks:4,status:'PASS'}));
   }catch(error){const row={key,side,error:String(error.message).slice(0,1200)};failures.push(row);console.log('SE_03C_ARCHIVE_PAIR '+JSON.stringify({...row,status:'FAIL'}));}
   finally{current?.dispose();old?.dispose();}
  }
 }
 console.log('SE_03C_ARCHIVE_TOTALS '+JSON.stringify({expected:40,passed:count,failed:failures.length}));
 assert.deepEqual(failures,[]);assert.equal(count,40);
});
