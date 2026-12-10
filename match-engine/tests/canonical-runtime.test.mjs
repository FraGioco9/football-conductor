import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import * as rapier from '@dimforge/rapier3d-deterministic-compat';
import {initializeRapier,createEngine} from '../src/core.mjs';
import {createPlayerMovement,INITIAL_PLAYERS} from '../src/player-movement.mjs';
import {smallSidedSetup,SMALL_SIDED_VARIANT_COUNT} from '../src/small-sided-lab-scenarios.mjs';
import {B06_HALF_TICKS} from '../src/basic-match-clock-score-b06.mjs';
import {createCanonicalRuntime} from '../src/canonical-runtime.mjs';
import {createNativeFullFieldSession} from '../src/full-field-session.mjs';
import {createNativeFullFieldSession as compatibilityFullField} from '../src/action-labs.mjs';
import {describeModernScenario,createCanonicalScenarioSession} from '../src/canonical-scenario.mjs';

test('SE-03D one construction owner and one private full-field lifecycle implementation',()=>{
 const read=name=>readFileSync(new URL('../src/'+name,import.meta.url),'utf8');
 const runtime=read('canonical-runtime.mjs'),action=read('action-labs.mjs'),full=read('full-field-session.mjs'),movement=read('movement-labs.mjs');
 assert.equal(compatibilityFullField,createNativeFullFieldSession);
 assert.equal([...runtime.matchAll(/\bcreateEngine\(/g)].length,1);
 assert.equal([...runtime.matchAll(/\bcreatePlayerMovement\(/g)].length,1);
 for(const source of [action,full,movement.slice(movement.indexOf('function createBallFreeMovementLab'))]){
  assert.match(source,/createCanonicalRuntime\(/);
  assert.doesNotMatch(source,/\b(?:createEngine|createPlayerMovement)\(/);
  assert.doesNotMatch(source,/\b(?:engine|mover)\.step\(/);
 }
 assert.match(read('canonical-scenario.mjs'),/import \{createNativeFullFieldSession\} from '\.\/full-field-session\.mjs'/);
 assert.doesNotMatch(full,/from ['"]\.\/action-labs\.mjs/);
 assert.doesNotMatch(runtime,/\.applyImpulse\(|\.setTranslation\(|\.setLinvel\(|new .*World/);
});

test('SE-03D independent worlds, original 60Hz step, and idempotent runtime disposal',async()=>{
 const R=await initializeRapier(rapier),scene={preset:'roll',seed:'se03d-runtime',x:0,y:0,z:0,vx:0,vy:0,vz:0};
 assert.throws(()=>createCanonicalRuntime(R,scene,{},null),TypeError);
 assert.throws(()=>createCanonicalRuntime(R,scene,{},()=>{throw new Error('resolver failure');}),/resolver failure/);
 const a=createCanonicalRuntime(R,scene,{},()=>({})),b=createCanonicalRuntime(R,scene,{},()=>({}));
 try{
  assert.notEqual(a.engine,b.engine);assert.notEqual(a.mover,b.mover);
  assert.notEqual(a.engine.canonicalActionJournalSnapshot().sessionId,b.engine.canonicalActionJournalSnapshot().sessionId);
  const step=a.step(a.engine.snapshot(),{physicalFrame:false});
  assert.equal(step.physics.tick,1);assert.equal(step.frame.tick,1);
  assert.equal(b.engine.snapshot().tick,0);
  a.dispose();a.dispose();
  assert.throws(()=>a.step(step.physics,{physicalFrame:false}),/runtime disposed/);
  assert.equal(b.step(b.engine.snapshot(),{physicalFrame:false}).physics.tick,1);
 }finally{a.dispose();b.dispose();}
});

// Independent pre-SE-03D constructor and direct mover/core/feedback order.
// Keep the original options explicit; do not compare two calls to the new
// factory alone. The 60 cases cover every existing full-field geometry.
function previousRuntime(R,side,variantIndex){
 const id='full-field-native',fixture=smallSidedSetup(id,side,INITIAL_PLAYERS,{variantIndex});
 const engine=createEngine(R,fixture.ball,{
  diagnosticSmallSidedSituation:id,diagnosticSmallSidedSide:side,diagnosticSmallSidedVariantIndex:variantIndex,
  diagnosticPlayerFootContactsEnabled:true,diagnosticAutonomousFixtureActionEnabled:true,
  diagnosticSmallSidedBodyGuardEnabled:true,diagnosticSmallSidedBodyFeedbackEnabled:true,
  diagnosticCollectiveActions:true,diagnosticLatestLabDynamics:true,diagnosticGroundLeadEnabled:false,
  diagnosticGroundControlMode:'legacy',diagnosticNativeHalfTicks:B06_HALF_TICKS,
  diagnosticNativeOpeningRequired:false,diagnosticPeriodAuthority:null
 });
 try{
  const mover=createPlayerMovement({researchSmallSidedSituation:id,researchSmallSidedSide:side,
   researchSmallSidedVariantIndex:variantIndex,researchSmallSidedBodyFeedback:true,researchCollectiveApproaches:true,
   researchNativeFundamentals:engine.nativeFundamentalsSnapshot()});
  return {engine,mover,fixture,step(){
   const prior=engine.snapshot(),control=engine.collectiveControlSnapshot();
   const frame=mover.step(prior.ball.position,null,null,prior.ball.velocity,null,false,false,null,null,null,
    control,null,engine.nativeAttackPolaritySnapshot(),null,null,null,engine.groundLeadDeliverySnapshot());
   engine.step(frame);
   mover.reconcileSmallSidedNativeBodyResponse(engine.smallSidedBodyGuardSnapshot());
   engine.acknowledgeSmallSidedBodyFeedback(mover.snapshot());
  }};
 }catch(error){engine.dispose();throw error;}
}
test('SE-03D all 60 full-field side/variant pairs match the independent original native runtime',async()=>{
 const R=await initializeRapier(rapier),failures=[];let passed=0;
 for(const side of ['home','away'])for(let variantIndex=0;variantIndex<SMALL_SIDED_VARIANT_COUNT;variantIndex++){
  let previous,current;
  try{
   previous=previousRuntime(R,side,variantIndex);
   current=createCanonicalScenarioSession(R,describeModernScenario('full-field-native',{side,variantIndex}));
   const {engine,mover,fixture}=previous;
   for(let tick=0;tick<=3;tick++){
    const s=current.snapshot(),p=engine.snapshot(),m=mover.snapshot(),foot=engine.footContactSnapshot(),raw=engine.uniformAutonomousActionSnapshot();
    assert.equal(s.tick,tick);assert.equal(s.playedTicks,tick);assert.equal(s.clock.originalPhysicsSourceTick,tick);
    assert.deepEqual(s.activeIds,fixture.activeIds);assert.equal(s.activeIds.length,22);
    assert.deepEqual(s.ball,p.ball);assert.deepEqual(s.players,m.players);
    assert.deepEqual(s.starts,foot.started);
    assert.deepEqual(s.action,raw?.tick===tick&&tick>0?raw:null);
    assert.deepEqual(s.body,engine.smallSidedBodyGuardSnapshot());
    assert.deepEqual(s.control,engine.collectiveControlSnapshot());
    assert.deepEqual(s.keepers,engine.nativeKeeperSnapshots());
    assert.deepEqual(s.reception,engine.latestLabReceptionSnapshot());
    assert.deepEqual(s.nativeCarryContactEvents,engine.nativeCarryContactEventsSnapshot());
    assert.deepEqual(s.decisions,m.smallSidedMovementDecisions);
    assert.deepEqual(s.allowedFundamentals,engine.nativeFundamentalsSnapshot());
    assert.equal(s.attackPolarity,engine.nativeAttackPolaritySnapshot());
    assert.equal(s.matchAuthority,false);assert.equal(s.officialMatchResult,null);assert.equal(s.officialPossession,false);
    if(tick>0)assert.deepEqual(s.contactEvidence,{foot,solver:engine.footContactSolverSnapshot()});
    if(tick<3){current.step();previous.step();}
   }
   passed++;console.log('SE_03D_FULL_FIELD_PAIR '+JSON.stringify({side,variantIndex,ticks:4,status:'PASS'}));
  }catch(error){const row={side,variantIndex,error:String(error.message).slice(0,1600)};failures.push(row);console.log('SE_03D_FULL_FIELD_PAIR '+JSON.stringify({...row,status:'FAIL'}));}
  finally{current?.dispose();previous?.engine.dispose();}
 }
 console.log('SE_03D_FULL_FIELD_TOTALS '+JSON.stringify({expected:60,passed,failed:failures.length}));
 assert.deepEqual(failures,[]);assert.equal(passed,60);
});

test('SE-03D full-field lifecycle keeps authenticated opening and restart gates outside the runtime',async()=>{
 const R=await initializeRapier(rapier);
 for(const side of ['home','away']){
  const session=createNativeFullFieldSession(R,{side,researchHalfTicks:120,nativeOpeningRequired:true});
  try{
   assert.equal(session.snapshot().phase,'opening-awaiting-native-placement');
   assert.throws(()=>session.step(),/live play paused/);
   assert.throws(()=>session.placeRestart(),/verified ready boundary ticket/);
   assert.throws(()=>session.advanceRestart(),/placed ready ticket/);
   assert.throws(()=>session.placeSecondHalf(),/exact half-time/);
   const placed=session.placeOpening();
   assert.equal(placed.tick,0);assert.equal(placed.playedTicks,0);
   assert.equal(placed.phase,'dead-ball-placed-awaiting-native-take');
   assert.throws(()=>session.step(),/live play paused/);
   assert.throws(()=>session.placeOpening(),/original tick zero/);
   const first=session.advanceRestart();
   assert.equal(first.tick,1);assert.equal(first.playedTicks,0);
   assert.equal(first.matchAuthority,false);
   assert.equal(first.officialMatchResult,null);
  }finally{session.dispose();}
 }
});
